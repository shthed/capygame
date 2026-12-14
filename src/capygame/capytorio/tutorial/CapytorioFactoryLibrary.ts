// Unified Modular Capytorio Factory Library — Zero-Duplication Expandable Layout Engine
// Implements the core factory design philosophy shared across all Capytorio tutorials:
//   1. Adopt & Tap Existing Surplus (never duplicate an already-running production line!)
//   2. Expand In-Place Along Reserved Outward Runway (splice extension slices onto live bay tails)
//   3. Synthesize New Spine Bay Only If Absent (with automatic DAG pruning of live surplus intermediates)
// Pure deterministic TypeScript (zero Three.js / DOM dependencies — portable to Factorio mods).

import {
  ALL_RECIPE_BY_ID,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  RECIPE_BY_ID,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioRecipeId,
  type CapytorioRecipeSpec,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  analyzeDagLayoutAffinities,
  solveProductionDag,
  type ProductionTarget,
} from './CapytorioRecipeDagSolver';
import {
  resolveBayGenerationPolicy,
  synthesizeBaysFromDag,
  synthesizeDualRowMirroredBay,
  synthesizeFluidChemBay,
  synthesizeLabArrayBay,
  synthesizeSingleRowMultiInputBay,
  type BayGenerationPolicy,
  type SynthesizedBayPlan,
} from './CapytorioTutorialBayGenerator';
import {
  canPlaceDryRect,
  manhattan,
  reserveRect,
  tileKey,
  type GridCoord,
  type WorldRect,
} from './CapytorioTutorialSpatialCore';
import {
  instantiateTutorialStamp,
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  DEFAULT_SPINE_CORRIDOR_WIDTH,
  planDualSidedSpineLayout,
  resolveOrSelectRootSpineSegment,
  type FactorySpinePlan,
  type PlacedSpineBay,
  type SpineSegment,
} from './CapytorioTutorialSpinePlanner';
import {
  rectsOverlap,
  type FactoryZoneMap,
} from './CapytorioTutorialZonePlanner';
import {
  estimateElectricPowerMw,
  estimateRecipeOutputRatePerSec,
  findBestSupplyTapTile,
  inspectLiveFactorySupply,
  type LiveFactorySupplySnapshot,
  type LiveProductionBaySummary,
} from './CapytorioFactorySupplyRegistry';

export type SupplyResolutionStrategy =
  | 'adopt_tap'
  | 'expand_in_place'
  | 'synthesize_new_bay';

export interface SupplyRequest {
  itemId: CapytorioItemId;
  /** Optional explicit recipe override; inferred from `itemId` if omitted. */
  recipeId?: CapytorioRecipeId;
  /** Required additional throughput in items/sec (or L/sec for fluids). */
  targetRatePerSec: number;
  /** Optional minimum total machines desired for this recipe (e.g. Science bay ratios). */
  minMachineCount?: number;
  /** Preferred consumer world coordinate for picking the closest tap or spine bay slot. */
  consumerCoord?: GridCoord;
  /** Allow adopting chest-fed Starter Mall assemblers (defaults to `false` so spine buses stay belt-fed). */
  allowMallAdoption?: boolean;
  /** Force synthesizing a new spine bay even if a live bay exists (defaults to `false`). */
  forceNewBay?: boolean;
  /** When true, provisions bus capacity for downstream consumers in the same batch without consuming it immediately. */
  sharedSupplier?: boolean;
  /** External/raw items treated as DAG leaves when synthesizing a new bay. */
  rawResources?: ReadonlySet<string>;
  /** Place newly synthesized bays immediately onto the spine (defaults to `true`). */
  placeOnSpine?: boolean;
  /** Optional overrides to bay generation policy (pole tier, assembler tier, belt tier). */
  policyOverrides?: Partial<BayGenerationPolicy>;
}

export interface SupplyResolutionResult {
  itemId: CapytorioItemId;
  recipeId: CapytorioRecipeId | null;
  strategy: SupplyResolutionStrategy;
  targetRatePerSec: number;
  existingRatePerSec: number;
  existingSurplusRatePerSec: number;
  deficitRatePerSec: number;
  adoptedBay: LiveProductionBaySummary | null;
  tapCoord: GridCoord | null;
  /** Instantiated world extension stamp(s) when `strategy === 'expand_in_place'`. */
  expansionStamps: InstantiatedTutorialStamp[];
  /** Number of new production machines added by in-place tail expansion. */
  expansionMachinesAdded: number;
  /** Newly synthesized bay plan(s) when `strategy === 'synthesize_new_bay'`. */
  synthesizedBays: SynthesizedBayPlan[];
  /** Spine placement(s) for newly synthesized bays (when `placeOnSpine !== false` and spine exists). */
  placedSpineBays: PlacedSpineBay[];
  /** Upstream intermediate recipes automatically skipped because the live factory already has surplus. */
  skippedUpstreamRecipes: CapytorioRecipeId[];
  /** True when the live electric network has enough headroom for the added machines. */
  powerHeadroomOk: boolean;
  /** Estimated additional MW draw for newly added/synthesized machines. */
  additionalPowerMw: number;
  reason: string;
}

export type LabArrayResolutionStrategy =
  | 'adopt_existing'
  | 'expand_in_place'
  | 'synthesize_new_bay';

export interface LabArrayResolutionResult {
  strategy: LabArrayResolutionStrategy;
  existingLabCount: number;
  targetLabCount: number;
  addedLabCount: number;
  adoptedLabBay: LiveProductionBaySummary | null;
  expansionStamps: InstantiatedTutorialStamp[];
  synthesizedBay: SynthesizedBayPlan | null;
  placedSpineBay: PlacedSpineBay | null;
  powerHeadroomOk: boolean;
  additionalPowerMw: number;
  reason: string;
}

export interface FactoryLibraryContext {
  supply: LiveFactorySupplySnapshot;
  inferredSpine: import('./CapytorioTutorialSpinePlanner').InferredLiveSpine;
  rootSegment: SpineSegment | null;
  reservedTiles: Set<string>;
  /** Tracks surplus consumed by earlier `resolveOrExpandSupply` calls within the same planning batch. */
  committedDemandByItem: Map<CapytorioItemId, number>;
  /** Tracks newly planned production rates added by earlier calls in the same planning batch. */
  plannedAdditionalRateByItem: Map<CapytorioItemId, number>;
  /** Tracks newly planned machine counts per recipe in the same planning batch. */
  plannedAdditionalMachinesByRecipe: Map<CapytorioRecipeId, number>;
  /** Tracks newly planned bays so subsequent batch requests can reuse them instead of duplicating. */
  plannedBaysByItem: Map<CapytorioItemId, { bay: SynthesizedBayPlan; placed: PlacedSpineBay | null }>;
  /** Accumulated spine bays placed during this session. */
  placedSpineBays: PlacedSpineBay[];
  /** Optional conditional landfill tiles required to pave water pockets inside the chosen spine corridor. */
  landfillTiles?: GridCoord[];
  /** Bay generation policy resolved from the live engine. */
  policy: BayGenerationPolicy;
}

export interface CreateFactoryLibraryContextOptions {
  searchCenter?: GridCoord;
  feederTargets?: readonly GridCoord[];
  corridorWidth?: number;
  initialReserved?: ReadonlySet<string>;
  policyOverrides?: Partial<BayGenerationPolicy>;
}

const DEFAULT_BUS_RAW_RESOURCES: ReadonlySet<string> = new Set([
  'iron_plate',
  'copper_plate',
  'steel_plate',
  'coal',
  'stone',
  'stone_brick',
  'water',
  'crude_oil',
  'petroleum_gas',
  'heavy_oil',
  'light_oil',
  'lubricant',
  'sulfuric_acid',
]);

function resolvePrimaryRecipeForItem(
  itemId: CapytorioItemId,
  override?: CapytorioRecipeId
): CapytorioRecipeSpec | null {
  if (override) {
    return RECIPE_BY_ID.get(override) ?? ALL_RECIPE_BY_ID.get(override) ?? null;
  }
  const direct = RECIPE_BY_ID.get(itemId as CapytorioRecipeId) ?? ALL_RECIPE_BY_ID.get(itemId as CapytorioRecipeId);
  if (direct && direct.result === itemId) return direct;
  for (const rec of RECIPE_BY_ID.values()) {
    if (rec.result === itemId) return rec;
  }
  for (const rec of ALL_RECIPE_BY_ID.values()) {
    if (rec.result === itemId) return rec;
  }
  return null;
}

/**
 * Maps a live bay's outward `expandDir` (`0=N, 1=E, 2=S, 3=W`) to the canonical `instantiateTutorialStamp`
 * rotation `rot` so that canonical `+lx` points directly along `expandDir`.
 */
function expandDirToStampRotation(expandDir: CapytorioDirection): CapytorioDirection {
  if (expandDir === 1) return 0; // +lx -> +X (East)
  if (expandDir === 2) return 1; // +lx -> +Z (South)
  if (expandDir === 3) return 2; // +lx -> -X (West)
  return 3; // +lx -> -Z (North)
}

/**
 * Computes the world origin `(originGx, originGz)` to splice `extensionStamp` directly onto
 * the outward tail of `bayBounds` along `expandDir`, aligning the cross-axis with `crossOffset`
 * (e.g. `crossOffset = 3` for Lab arrays where Labs sit at `lz = 3..5` inside a 9-tile tall stamp).
 */
function computeTailSpliceOrigin(
  bayBounds: WorldRect,
  expandDir: CapytorioDirection,
  extensionStamp: TutorialStampSpec,
  stepIndex: number,
  crossOffset: number
): GridCoord {
  const w = extensionStamp.width;
  if (expandDir === 1) {
    return {
      gx: bayBounds.gx + bayBounds.width + stepIndex * w,
      gz: bayBounds.gz - crossOffset,
    };
  }
  if (expandDir === 3) {
    return {
      gx: bayBounds.gx - (stepIndex + 1) * w,
      gz: bayBounds.gz - crossOffset,
    };
  }
  if (expandDir === 2) {
    return {
      gx: bayBounds.gx - crossOffset,
      gz: bayBounds.gz + bayBounds.height + stepIndex * w,
    };
  }
  // expandDir === 0 (North)
  return {
    gx: bayBounds.gx - crossOffset,
    gz: bayBounds.gz - (stepIndex + 1) * w,
  };
}

/**
 * Creates a reusable `FactoryLibraryContext` from the current live `CapytorioFactoryEngine` state.
 * Callers planning multiple tutorials/stages in one pass should share a single context so earlier
 * resolutions reserve tiles, commit surplus, and prevent cross-request duplication.
 */
export function createFactoryLibraryContext(
  engine: CapytorioFactoryEngine,
  options: CreateFactoryLibraryContextOptions = {}
): FactoryLibraryContext {
  const searchCenter = options.searchCenter ?? {
    gx: CAPYTORIO_LANDING_PAD_GX,
    gz: CAPYTORIO_LANDING_PAD_GZ,
  };
  const { inferred, zoneMap, rootSegment, landfillTiles } = resolveOrSelectRootSpineSegment(
    engine,
    searchCenter,
    options.feederTargets,
    options.corridorWidth ?? DEFAULT_SPINE_CORRIDOR_WIDTH
  );
  const supply = inspectLiveFactorySupply(engine, {
    inferredSpine: inferred,
    zoneMap,
  });
  const reservedTiles = new Set<string>(zoneMap.hardReservedRunways);
  if (options.initialReserved) {
    for (const key of options.initialReserved) {
      reservedTiles.add(key);
    }
  }
  const policy = resolveBayGenerationPolicy(engine, options.policyOverrides);

  return {
    supply,
    inferredSpine: inferred,
    rootSegment: rootSegment ? { ...rootSegment } : null,
    reservedTiles,
    committedDemandByItem: new Map(),
    plannedAdditionalRateByItem: new Map(),
    plannedAdditionalMachinesByRecipe: new Map(),
    plannedBaysByItem: new Map(),
    placedSpineBays: [],
    landfillTiles: landfillTiles && landfillTiles.length > 0 ? landfillTiles : undefined,
    policy,
  };
}

/**
 * Synthesizes a matching extension template for an existing live bay and splices `sliceCount`
 * repeatable slices onto its open outward tail (`bay.expandDir`).
 * Returns `null` if terrain/water/cliffs/reserved tiles block the tail splice.
 */
export function planInPlaceBayTailExtension(
  engine: CapytorioFactoryEngine,
  bay: LiveProductionBaySummary,
  additionalMachines: number,
  policy: BayGenerationPolicy,
  reservedTiles?: Set<string>,
  zoneMap?: FactoryZoneMap
): { instances: InstantiatedTutorialStamp[]; addedMachines: number } | null {
  if (additionalMachines <= 0) return { instances: [], addedMachines: 0 };

  let extensionStamp: TutorialStampSpec | null = null;
  let machinesPerSlice = 2;
  let crossOffset = 0;

  if (bay.recipeId === 'lab') {
    const labPlan = synthesizeLabArrayBay(4, policy);
    extensionStamp = labPlan.extensionStamp;
    machinesPerSlice = 2;
    // Live Lab bounds cover the 3x3 Labs; the 9-tile Lab stamp puts Labs at lz = 3..5
    crossOffset = 3;
  } else {
    const rec = ALL_RECIPE_BY_ID.get(bay.recipeId) ?? RECIPE_BY_ID.get(bay.recipeId);
    if (!rec) return null;
    const solidInputs = rec.ingredients.map((ing) => ({
      itemId: ing.item,
      ratePerSec: estimateRecipeOutputRatePerSec(bay.recipeId as CapytorioRecipeId, bay.machineVariant, 2),
    }));
    const fluidInputs = (rec.fluidIngredients ?? []).map((fi) => ({
      itemId: fi.fluid,
      ratePerSec: 1,
    }));
    const isFluidOut = Boolean(rec.fluidResults && rec.fluidResults.length > 0);
    const sampleRate = Math.max(
      0.5,
      estimateRecipeOutputRatePerSec(bay.recipeId as CapytorioRecipeId, bay.machineVariant, 2)
    );

    let bayPlan: SynthesizedBayPlan;
    if (fluidInputs.length > 0 || isFluidOut) {
      bayPlan = synthesizeFluidChemBay({
        recipeId: bay.recipeId,
        outputItemId: rec.result,
        machineVariant:
          bay.machineVariant === 'chemical_plant' ? 'chemical_plant' : 'assembling_machine_2',
        solidInputs,
        fluidInputs,
        outputRatePerSec: sampleRate,
        isFluidOutput: isFluidOut,
        machineCount: 2,
        policy,
      });
      machinesPerSlice = 2;
    } else if (solidInputs.length <= 2) {
      bayPlan = synthesizeDualRowMirroredBay({
        recipeId: bay.recipeId,
        outputItemId: rec.result,
        solidInputs,
        outputRatePerSec: sampleRate,
        machineCount: 2,
        policy,
      });
      machinesPerSlice = 2;
    } else {
      bayPlan = synthesizeSingleRowMultiInputBay({
        recipeId: bay.recipeId,
        outputItemId: rec.result,
        solidInputs,
        outputRatePerSec: sampleRate,
        machineCount: 2,
        policy,
      });
      machinesPerSlice = 2;
    }

    extensionStamp = bayPlan.extensionStamp;
    // Align cross-axis if live machine bounds are narrower than the full stamp height
    const liveCrossSpan =
      bay.expandDir === 1 || bay.expandDir === 3 ? bay.bounds.height : bay.bounds.width;
    if (extensionStamp && extensionStamp.height > liveCrossSpan) {
      crossOffset = Math.floor((extensionStamp.height - liveCrossSpan) / 2);
    }
  }

  if (!extensionStamp) return null;

  const slicesNeeded = Math.max(1, Math.ceil(additionalMachines / machinesPerSlice));
  const requiredTailDepth = slicesNeeded * extensionStamp.width;
  if (bay.openTailTiles < requiredTailDepth) {
    return null;
  }

  const rot = expandDirToStampRotation(bay.expandDir);
  const expandDx = CAPYTORIO_DIR_DX[bay.expandDir];
  const expandDz = CAPYTORIO_DIR_DZ[bay.expandDir];

  // Auto-detect whether the live bay was placed mirrored by scoring belt continuity across the splice seam
  let chosenMirror = false;
  let bestSeamScore = -Infinity;
  const firstOrigin = computeTailSpliceOrigin(bay.bounds, bay.expandDir, extensionStamp, 0, crossOffset);
  for (const candMirror of [false, true]) {
    if (candMirror && !extensionStamp.allowMirror) continue;
    const probe = instantiateTutorialStamp(extensionStamp, firstOrigin.gx, firstOrigin.gz, rot, candMirror);
    let seamScore = 0;
    for (let mi = 0; mi < probe.machines.length; mi++) {
      const pm = probe.machines[mi];
      if (pm.machineType !== 'belt' && pm.machineType !== 'tunnel') continue;
      const nb = engine.getMachineAt(pm.gx - expandDx, pm.gz - expandDz);
      if (!nb || (nb.type !== 'belt' && nb.type !== 'tunnel' && nb.type !== 'splitter')) continue;
      if (nb.dir === pm.dir) {
        seamScore += 10;
      } else if (nb.dir === ((pm.dir + 2) & 3)) {
        seamScore -= 100;
      }
    }
    if (seamScore > bestSeamScore) {
      bestSeamScore = seamScore;
      chosenMirror = candMirror;
    }
  }
  if (bestSeamScore < 0) {
    return null;
  }

  const instances: InstantiatedTutorialStamp[] = [];
  const tempReserved = new Set<string>(reservedTiles);

  // Allow a live bay to expand into its OWN reserved expansion runway while still protecting foreign runways
  if (zoneMap) {
    for (let z = 0; z < zoneMap.zones.length; z++) {
      const zone = zoneMap.zones[z];
      if (!zone.expansionRunway) continue;
      if (rectsOverlap(zone.bounds, bay.bounds)) {
        const rw = zone.expansionRunway;
        for (let dx = 0; dx < rw.width; dx++) {
          for (let dz = 0; dz < rw.height; dz++) {
            tempReserved.delete(tileKey(rw.gx + dx, rw.gz + dz));
          }
        }
      }
    }
  }

  for (let s = 0; s < slicesNeeded; s++) {
    const origin = computeTailSpliceOrigin(bay.bounds, bay.expandDir, extensionStamp, s, crossOffset);
    const inst = instantiateTutorialStamp(extensionStamp, origin.gx, origin.gz, rot, chosenMirror);
    if (
      !canPlaceDryRect(
        engine,
        inst.bounds.gx,
        inst.bounds.gz,
        inst.bounds.width,
        inst.bounds.height,
        tempReserved,
        false
      )
    ) {
      return null;
    }
    reserveRect(
      tempReserved,
      inst.bounds.gx,
      inst.bounds.gz,
      inst.bounds.width,
      inst.bounds.height
    );
    instances.push(inst);
  }

  // Commit reservations back to caller's set only once all slices succeeded
  if (reservedTiles) {
    for (let i = 0; i < instances.length; i++) {
      reserveInstantiatedStamp(reservedTiles, instances[i], false);
    }
  }

  return {
    instances,
    addedMachines: slicesNeeded * machinesPerSlice,
  };
}

/**
 * Picks the best live bay producing `itemId` (preferring non-mall bays, then highest open tail
 * runway, then closest to `consumerCoord`).
 */
function pickBestLiveBayForItem(
  supply: LiveFactorySupplySnapshot,
  itemId: CapytorioItemId,
  recipeId: CapytorioRecipeId | null,
  allowMallAdoption: boolean,
  consumerCoord?: GridCoord
): LiveProductionBaySummary | null {
  const candidates: LiveProductionBaySummary[] = [];
  const itemSummary = supply.items.get(itemId);
  if (itemSummary) {
    for (let i = 0; i < itemSummary.producerBays.length; i++) {
      const bay = itemSummary.producerBays[i];
      if (!allowMallAdoption && bay.isMallChestFed) continue;
      if (recipeId && bay.recipeId !== recipeId) continue;
      candidates.push(bay);
    }
  }
  if (candidates.length === 0 && recipeId) {
    const byRecipe = supply.baysByRecipe.get(recipeId) ?? [];
    for (let i = 0; i < byRecipe.length; i++) {
      const bay = byRecipe[i];
      if (!allowMallAdoption && bay.isMallChestFed) continue;
      candidates.push(bay);
    }
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    // Prefer bays with more open tail runway for future growth
    if (b.openTailTiles !== a.openTailTiles) return b.openTailTiles - a.openTailTiles;
    // Then more existing machines
    if (b.machineCount !== a.machineCount) return b.machineCount - a.machineCount;
    // Then closer to consumer
    if (consumerCoord) {
      return manhattan(a.headCoord, consumerCoord) - manhattan(b.headCoord, consumerCoord);
    }
    return 0;
  });
  return candidates[0];
}

/**
 * Core zero-duplication supply resolver:
 * 1. **Adopt & Tap** if live factory (or earlier batch plan) already provides sufficient belt/pipe surplus
 *    (and satisfies `minMachineCount`).
 * 2. **Expand In-Place** along the live bay's reserved outward tail if an existing bay produces `itemId`
 *    with open runway tiles.
 * 3. **Synthesize New Spine Bay** ONLY if no expandable live bay exists — automatically passing
 *    `skipRecipes` for any upstream intermediates that already have surplus in the live factory!
 */
export function resolveOrExpandSupply(
  engine: CapytorioFactoryEngine,
  request: SupplyRequest,
  ctx?: FactoryLibraryContext
): SupplyResolutionResult {
  const activeCtx = ctx ?? createFactoryLibraryContext(engine, {
    policyOverrides: request.policyOverrides,
  });
  const policy = request.policyOverrides
    ? resolveBayGenerationPolicy(engine, request.policyOverrides)
    : activeCtx.policy;

  const recipe = resolvePrimaryRecipeForItem(request.itemId, request.recipeId);
  const recipeId = recipe?.id ?? request.recipeId ?? null;
  const allowMall = request.allowMallAdoption === true;

  const itemSummary = activeCtx.supply.items.get(request.itemId);
  const committedSoFar = activeCtx.committedDemandByItem.get(request.itemId) ?? 0;
  const plannedBonusRate = activeCtx.plannedAdditionalRateByItem.get(request.itemId) ?? 0;
  const plannedBonusMachines = recipeId
    ? (activeCtx.plannedAdditionalMachinesByRecipe.get(recipeId) ?? 0)
    : 0;

  const liveProdRate = itemSummary
    ? (allowMall ? itemSummary.producedRatePerSec : itemSummary.busProducedRatePerSec)
    : 0;
  const liveSurplus = itemSummary
    ? (allowMall ? itemSummary.surplusRatePerSec : itemSummary.busSurplusRatePerSec)
    : 0;
  const effectiveSurplus = liveSurplus + plannedBonusRate - committedSoFar;
  const existingMachineCount =
    (itemSummary
      ? (allowMall ? itemSummary.producerMachineCount : itemSummary.busProducerMachineCount)
      : 0) + plannedBonusMachines;

  const deficitRate = Math.max(0, request.targetRatePerSec - Math.max(0, effectiveSurplus));
  const minMachinesDeficit =
    request.minMachineCount !== undefined
      ? Math.max(0, request.minMachineCount - existingMachineCount)
      : 0;

  const liveBay = request.forceNewBay
    ? null
    : pickBestLiveBayForItem(
        activeCtx.supply,
        request.itemId,
        recipeId,
        allowMall,
        request.consumerCoord
      );
  const tapCoord =
    findBestSupplyTapTile(activeCtx.supply, request.itemId, request.consumerCoord) ??
    liveBay?.headCoord ??
    null;

  // Step 1: Adopt & Tap if existing production (or an earlier batch bay) already satisfies the demand!
  const alreadyPlannedBay = activeCtx.plannedBaysByItem.get(request.itemId);
  if (
    !request.forceNewBay &&
    deficitRate <= 1e-4 &&
    minMachinesDeficit <= 0 &&
    (liveBay !== null ||
      (itemSummary && (allowMall ? itemSummary.producerMachineCount : itemSummary.busProducerMachineCount) > 0) ||
      alreadyPlannedBay !== undefined)
  ) {
    if (!request.sharedSupplier) {
      activeCtx.committedDemandByItem.set(request.itemId, committedSoFar + request.targetRatePerSec);
    }
    return {
      itemId: request.itemId,
      recipeId,
      strategy: 'adopt_tap',
      targetRatePerSec: request.targetRatePerSec,
      existingRatePerSec: liveProdRate + plannedBonusRate,
      existingSurplusRatePerSec: effectiveSurplus,
      deficitRatePerSec: 0,
      adoptedBay: liveBay,
      tapCoord:
        tapCoord ??
        alreadyPlannedBay?.placed?.instance.ports.find((p) => p.flow === 'output') ??
        null,
      expansionStamps: [],
      expansionMachinesAdded: 0,
      synthesizedBays: [],
      placedSpineBays: [],
      skippedUpstreamRecipes: [],
      powerHeadroomOk: true,
      additionalPowerMw: 0,
      reason: `Adopted existing ${request.itemId} supply (${(liveProdRate + plannedBonusRate).toFixed(2)}/s, surplus ${effectiveSurplus.toFixed(2)}/s) — zero duplicate bay built.`,
    };
  }

  // Step 2: Expand In-Place along the live bay's reserved outward runway if a live bay exists!
  if (!request.forceNewBay && liveBay && recipeId) {
    const ratePerMachine = Math.max(
      0.01,
      estimateRecipeOutputRatePerSec(recipeId, liveBay.machineVariant, 1, request.itemId)
    );
    const machinesForRate = deficitRate > 1e-4 ? Math.ceil(deficitRate / ratePerMachine) : 0;
    const additionalMachines = Math.max(machinesForRate, minMachinesDeficit);

    if (additionalMachines > 0) {
      const expansion = planInPlaceBayTailExtension(
        engine,
        liveBay,
        additionalMachines,
        policy,
        activeCtx.reservedTiles,
        activeCtx.supply.zoneMap
      );
      if (expansion && expansion.instances.length > 0) {
        const addedRate = expansion.addedMachines * ratePerMachine;
        const addedMw = estimateElectricPowerMw(liveBay.machineVariant, expansion.addedMachines);
        if (!request.sharedSupplier) {
          activeCtx.committedDemandByItem.set(request.itemId, committedSoFar + request.targetRatePerSec);
        }
        activeCtx.plannedAdditionalRateByItem.set(request.itemId, plannedBonusRate + addedRate);
        activeCtx.plannedAdditionalMachinesByRecipe.set(
          recipeId,
          plannedBonusMachines + expansion.addedMachines
        );
        return {
          itemId: request.itemId,
          recipeId,
          strategy: 'expand_in_place',
          targetRatePerSec: request.targetRatePerSec,
          existingRatePerSec: liveProdRate + plannedBonusRate,
          existingSurplusRatePerSec: effectiveSurplus,
          deficitRatePerSec: deficitRate,
          adoptedBay: liveBay,
          tapCoord,
          expansionStamps: expansion.instances,
          expansionMachinesAdded: expansion.addedMachines,
          synthesizedBays: [],
          placedSpineBays: [],
          skippedUpstreamRecipes: [],
          powerHeadroomOk: activeCtx.supply.power.headroomMw >= addedMw,
          additionalPowerMw: addedMw,
          reason: `Expanded live ${liveBay.id} in-place by +${expansion.addedMachines} machines (+${addedRate.toFixed(2)}/s) along open tail runway (dir=${liveBay.expandDir}).`,
        };
      }
    }
  }

  // Step 3: Synthesize New Spine Bay Only If Absent (or tail blocked), pruning upstream recipes that already have live surplus!
  const effectiveRaw = new Set<string>(request.rawResources ?? DEFAULT_BUS_RAW_RESOURCES);
  const skippedUpstreamRecipes: CapytorioRecipeId[] = [];
  const skipRecipeSet = new Set<CapytorioRecipeId>();

  const solveTargetRate = Math.max(
    0.1,
    deficitRate > 1e-4 ? deficitRate : request.targetRatePerSec
  );
  const dag = solveProductionDag(
    [{ itemId: request.itemId, ratePerSec: solveTargetRate }],
    {
      assemblerVariant: policy.assemblerTier,
      beltTier: policy.beltTier,
      rawResources: effectiveRaw,
      recipeOverrides: recipeId ? { [request.itemId]: recipeId } : undefined,
    }
  );

  // Check every upstream node in the DAG: if the live factory ALREADY has sufficient belt-fed surplus
  // for that upstream intermediate, skip synthesizing a duplicate upstream bay!
  for (let i = 0; i < dag.nodes.length; i++) {
    const node = dag.nodes[i];
    if (node.outputItemId === request.itemId) continue;
    const upSummary = activeCtx.supply.items.get(node.outputItemId);
    const upCommitted = activeCtx.committedDemandByItem.get(node.outputItemId) ?? 0;
    const upBonus = activeCtx.plannedAdditionalRateByItem.get(node.outputItemId) ?? 0;
    const upSurplus = (upSummary ? upSummary.busSurplusRatePerSec : 0) + upBonus - upCommitted;
    if (upSurplus >= node.outputRatePerSec - 1e-4) {
      skipRecipeSet.add(node.recipeId);
      skippedUpstreamRecipes.push(node.recipeId);
      activeCtx.committedDemandByItem.set(node.outputItemId, upCommitted + node.outputRatePerSec);
    }
  }

  // Respect `minMachineCount` override on the primary target node if caller specified one
  if (request.minMachineCount !== undefined && recipeId) {
    const targetNode = dag.nodes.find((n) => n.recipeId === recipeId);
    const needed = Math.max(0, request.minMachineCount - existingMachineCount);
    if (targetNode && needed > targetNode.machineCount) {
      targetNode.machineCount = needed;
    }
  }

  const synthesizedBays = synthesizeBaysFromDag(dag, {
    policy,
    skipRecipes: skipRecipeSet,
  });

  // Optionally place the newly synthesized bays onto the active spine segment
  let placedSpineBays: PlacedSpineBay[] = [];
  if (request.placeOnSpine !== false && synthesizedBays.length > 0 && activeCtx.rootSegment) {
    const affinities = analyzeDagLayoutAffinities(dag);
    const spinePlan = planDualSidedSpineLayout(
      engine,
      synthesizedBays,
      affinities.edges,
      activeCtx.rootSegment,
      activeCtx.supply.zoneMap,
      activeCtx.reservedTiles
    );
    placedSpineBays = spinePlan.bays;
    // Update mutable context spine extents & reservations so subsequent requests pack neatly without overlap
    if (spinePlan.segments.length > 0) {
      activeCtx.rootSegment = { ...spinePlan.segments[0] };
    }
    for (const key of spinePlan.reservedTiles) {
      activeCtx.reservedTiles.add(key);
    }
    for (let i = 0; i < placedSpineBays.length; i++) {
      activeCtx.placedSpineBays.push(placedSpineBays[i]);
    }
  }

  let addedMw = 0;
  let totalAddedTargetRate = 0;
  let totalAddedTargetMachines = 0;
  for (let i = 0; i < synthesizedBays.length; i++) {
    const sb = synthesizedBays[i];
    addedMw += estimateElectricPowerMw(policy.assemblerTier, sb.machineCount);
    const placed = placedSpineBays.find((p) => p.bay.id === sb.id) ?? null;
    for (let o = 0; o < sb.outputItems.length; o++) {
      const outId = sb.outputItems[o];
      activeCtx.plannedBaysByItem.set(outId, { bay: sb, placed });
      const outStream = sb.outputs.find((s) => s.itemId === outId);
      const bayRecipe = sb.recipes[o] ?? sb.recipes[0];
      const nominalCapacity = bayRecipe
        ? estimateRecipeOutputRatePerSec(bayRecipe, policy.assemblerTier, sb.machineCount, outId)
        : 0;
      const addedRate = Math.max(outStream?.ratePerSec ?? solveTargetRate, nominalCapacity);
      if (outId === request.itemId) {
        totalAddedTargetRate += addedRate;
        totalAddedTargetMachines += sb.machineCount;
      } else {
        activeCtx.plannedAdditionalRateByItem.set(
          outId,
          (activeCtx.plannedAdditionalRateByItem.get(outId) ?? 0) + addedRate
        );
      }
    }
  }

  if (!request.sharedSupplier) {
    activeCtx.committedDemandByItem.set(request.itemId, committedSoFar + request.targetRatePerSec);
  }
  activeCtx.plannedAdditionalRateByItem.set(
    request.itemId,
    plannedBonusRate + Math.max(solveTargetRate, totalAddedTargetRate)
  );
  if (recipeId && totalAddedTargetMachines > 0) {
    activeCtx.plannedAdditionalMachinesByRecipe.set(
      recipeId,
      plannedBonusMachines + totalAddedTargetMachines
    );
  }

  const primaryPlaced = placedSpineBays.find((p) => p.bay.outputItems.includes(request.itemId));
  const outPort = primaryPlaced?.instance.ports.find((p) => p.flow === 'output') ?? null;

  return {
    itemId: request.itemId,
    recipeId,
    strategy: 'synthesize_new_bay',
    targetRatePerSec: request.targetRatePerSec,
    existingRatePerSec: liveProdRate + plannedBonusRate,
    existingSurplusRatePerSec: effectiveSurplus,
    deficitRatePerSec: deficitRate,
    adoptedBay: null,
    tapCoord: outPort ? { gx: outPort.gx, gz: outPort.gz } : null,
    expansionStamps: [],
    expansionMachinesAdded: 0,
    synthesizedBays,
    placedSpineBays,
    skippedUpstreamRecipes,
    powerHeadroomOk: activeCtx.supply.power.headroomMw >= addedMw,
    additionalPowerMw: addedMw,
    reason: `Synthesized ${synthesizedBays.length} new spine bay(s) for ${request.itemId} (${solveTargetRate.toFixed(2)}/s)${skippedUpstreamRecipes.length > 0 ? `; reused live upstream: ${skippedUpstreamRecipes.join(', ')}` : ''}.`,
  };
}

/**
 * Resolves a Research Lab array to at least `targetLabCount` labs without ever creating a duplicate
 * Lab wing:
 * 1. **Adopt Existing** if `liveLabCount >= targetLabCount`.
 * 2. **Expand In-Place** along the live Lab bay's outward tail if `0 < liveLabCount < targetLabCount`
 *    and open runway exists.
 * 3. **Synthesize New Bay** only if zero Labs exist (or existing Lab tail is completely blocked).
 */
export function resolveOrExpandLabArray(
  engine: CapytorioFactoryEngine,
  targetLabCount: number,
  ctx?: FactoryLibraryContext
): LabArrayResolutionResult {
  const activeCtx = ctx ?? createFactoryLibraryContext(engine);
  const existingLabs = activeCtx.supply.liveLabCount;
  const target = Math.max(2, Math.trunc(targetLabCount));
  const primaryLabBay = activeCtx.supply.labBays[0] ?? null;

  if (existingLabs >= target) {
    return {
      strategy: 'adopt_existing',
      existingLabCount: existingLabs,
      targetLabCount: target,
      addedLabCount: 0,
      adoptedLabBay: primaryLabBay,
      expansionStamps: [],
      synthesizedBay: null,
      placedSpineBay: null,
      powerHeadroomOk: true,
      additionalPowerMw: 0,
      reason: `Adopted existing ${existingLabs}-Lab research array (target ${target}).`,
    };
  }

  const deficitLabs = target - existingLabs;
  if (primaryLabBay && existingLabs > 0) {
    const ext = planInPlaceBayTailExtension(
      engine,
      primaryLabBay,
      deficitLabs,
      activeCtx.policy,
      activeCtx.reservedTiles,
      activeCtx.supply.zoneMap
    );
    if (ext && ext.instances.length > 0) {
      const addedMw = estimateElectricPowerMw('lab', ext.addedMachines);
      return {
        strategy: 'expand_in_place',
        existingLabCount: existingLabs,
        targetLabCount: target,
        addedLabCount: ext.addedMachines,
        adoptedLabBay: primaryLabBay,
        expansionStamps: ext.instances,
        synthesizedBay: null,
        placedSpineBay: null,
        powerHeadroomOk: activeCtx.supply.power.headroomMw >= addedMw,
        additionalPowerMw: addedMw,
        reason: `Expanded live Lab array in-place from ${existingLabs} to ${existingLabs + ext.addedMachines} Labs along open tail (dir=${primaryLabBay.expandDir}).`,
      };
    }
  }

  const bay = synthesizeLabArrayBay(target, activeCtx.policy);
  let placedSpineBay: PlacedSpineBay | null = null;
  if (activeCtx.rootSegment) {
    const plan = planDualSidedSpineLayout(
      engine,
      [bay],
      [],
      activeCtx.rootSegment,
      activeCtx.supply.zoneMap,
      activeCtx.reservedTiles
    );
    placedSpineBay = plan.bays[0] ?? null;
    if (plan.segments.length > 0) {
      activeCtx.rootSegment = { ...plan.segments[0] };
    }
    for (const k of plan.reservedTiles) {
      activeCtx.reservedTiles.add(k);
    }
    if (placedSpineBay) activeCtx.placedSpineBays.push(placedSpineBay);
  }

  const addedMw = estimateElectricPowerMw('lab', bay.machineCount);
  return {
    strategy: 'synthesize_new_bay',
    existingLabCount: existingLabs,
    targetLabCount: target,
    addedLabCount: bay.machineCount,
    adoptedLabBay: null,
    expansionStamps: [],
    synthesizedBay: bay,
    placedSpineBay,
    powerHeadroomOk: activeCtx.supply.power.headroomMw >= addedMw,
    additionalPowerMw: addedMw,
    reason: `Synthesized new ${bay.machineCount}-Lab 8-pack expandable research bay on the factory spine.`,
  };
}

/**
 * Resolves an ordered batch of supply requests using a shared `FactoryLibraryContext`,
 * guaranteeing zero duplicate bays across all requests in the batch and laying out any
 * newly synthesized bays together on the spine with proximity awareness.
 */
export function resolveSupplyBatch(
  engine: CapytorioFactoryEngine,
  requests: readonly SupplyRequest[],
  ctx?: FactoryLibraryContext
): {
  ctx: FactoryLibraryContext;
  results: SupplyResolutionResult[];
  allSynthesizedBays: SynthesizedBayPlan[];
  allExpansionStamps: InstantiatedTutorialStamp[];
  spinePlan: FactorySpinePlan | null;
} {
  const activeCtx = ctx ?? createFactoryLibraryContext(engine);
  const results: SupplyResolutionResult[] = [];
  const allSynthesizedBays: SynthesizedBayPlan[] = [];
  const allExpansionStamps: InstantiatedTutorialStamp[] = [];

  for (let i = 0; i < requests.length; i++) {
    const res = resolveOrExpandSupply(
      engine,
      { ...requests[i], placeOnSpine: false },
      activeCtx
    );
    results.push(res);
    for (let b = 0; b < res.synthesizedBays.length; b++) {
      allSynthesizedBays.push(res.synthesizedBays[b]);
    }
    for (let e = 0; e < res.expansionStamps.length; e++) {
      allExpansionStamps.push(res.expansionStamps[e]);
    }
  }

  let spinePlan: FactorySpinePlan | null = null;
  if (allSynthesizedBays.length > 0 && activeCtx.rootSegment) {
    const dagTargets: ProductionTarget[] = requests.map((r) => ({
      itemId: r.itemId,
      ratePerSec: Math.max(0.1, r.targetRatePerSec),
    }));
    const dag = solveProductionDag(dagTargets, {
      assemblerVariant: activeCtx.policy.assemblerTier,
      beltTier: activeCtx.policy.beltTier,
      rawResources: DEFAULT_BUS_RAW_RESOURCES,
    });
    const affinities = analyzeDagLayoutAffinities(dag);

    spinePlan = planDualSidedSpineLayout(
      engine,
      allSynthesizedBays,
      affinities.edges,
      activeCtx.rootSegment,
      activeCtx.supply.zoneMap,
      activeCtx.reservedTiles
    );
    if (spinePlan.segments.length > 0) {
      activeCtx.rootSegment = { ...spinePlan.segments[0] };
    }
    for (const k of spinePlan.reservedTiles) {
      activeCtx.reservedTiles.add(k);
    }
    for (let i = 0; i < spinePlan.bays.length; i++) {
      const placed = spinePlan.bays[i];
      activeCtx.placedSpineBays.push(placed);
      // Attach placed bays back onto matching results
      for (let r = 0; r < results.length; r++) {
        if (results[r].synthesizedBays.some((sb) => sb.id === placed.bay.id)) {
          results[r].placedSpineBays.push(placed);
          if (!results[r].tapCoord) {
            const outPort = placed.instance.ports.find((p) => p.flow === 'output');
            if (outPort) results[r].tapCoord = { gx: outPort.gx, gz: outPort.gz };
          }
        }
      }
    }
  }

  return {
    ctx: activeCtx,
    results,
    allSynthesizedBays,
    allExpansionStamps,
    spinePlan,
  };
}
