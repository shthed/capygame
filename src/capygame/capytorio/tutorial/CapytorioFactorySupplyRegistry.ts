// Pure Live Factory Supply Registry for Capytorio Autopilot Tutorials
// Inspects a live `CapytorioFactoryEngine` in a single pass to compute per-item production,
// consumption, surplus, tappable belt/pipe ports, expandable bay tails, lab counts, and power
// headroom — with zero Three.js/DOM dependencies so the same core logic is portable to Factorio mods.

import {
  ALL_RECIPE_BY_ID,
  RECIPE_BY_ID,
  isCapytorioFluidId,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioRecipeId,
  type CapytorioRecipeSpec,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import {
  CRAFTING_SPEED_BY_VARIANT,
  ELECTRIC_DRAW_MW_BY_VARIANT,
} from './CapytorioRecipeDagSolver';
import {
  computeMachineSizeForDir,
  getMachineVariant,
  inferStaticBeltItemTopology,
  manhattan,
  tileKey,
  type GridCoord,
  type WorldRect,
} from './CapytorioTutorialSpatialCore';
import {
  attachLiveSpineExclusionsToZoneMap,
  inferLiveSpineFromEngine,
  type InferredLiveBay,
  type InferredLiveSpine,
} from './CapytorioTutorialSpinePlanner';
import {
  detectLiveFactoryZones,
  type FactoryZoneMap,
} from './CapytorioTutorialZonePlanner';

export interface LiveProductionBaySummary {
  id: string;
  recipeId: CapytorioRecipeId | 'lab';
  outputItemIds: CapytorioItemId[];
  machineCount: number;
  machineVariant: string;
  /** Aggregate nominal output rate across all machines in this bay for its primary output (items/s or L/s). */
  productionRatePerSec: number;
  bounds: WorldRect;
  expandDir: CapytorioDirection;
  headCoord: GridCoord;
  openTailTiles: number;
  /** Nearby belt tiles carrying or draining this bay's output item. */
  beltTapTiles: GridCoord[];
  /** Nearby pipe tiles carrying this bay's fluid output (if any). */
  fluidPipeTapTiles: GridCoord[];
  /** True when machines output into mall chests with no outgoing belt line (not a shared bus/spine bay). */
  isMallChestFed: boolean;
  machines: CapytorioMachine[];
}

export interface LiveItemSupplySummary {
  itemId: CapytorioItemId;
  isFluid: boolean;
  /** Total nominal output rate across all live machines producing `itemId` (excluding mall-chest-only bays when `excludeMallFromBus` is inspected). */
  producedRatePerSec: number;
  /** Portion of `producedRatePerSec` coming from belt/pipe-fed (non-mall) bays. */
  busProducedRatePerSec: number;
  /** Total nominal consumption rate across all live machines consuming `itemId`. */
  consumedRatePerSec: number;
  /** Net surplus (`producedRatePerSec - consumedRatePerSec`, clamped >= 0 for allocation). */
  surplusRatePerSec: number;
  /** Net bus-fed surplus (`busProducedRatePerSec - consumedRatePerSec`). */
  busSurplusRatePerSec: number;
  producerMachineCount: number;
  busProducerMachineCount: number;
  consumerMachineCount: number;
  producerBays: LiveProductionBaySummary[];
  beltTapTiles: GridCoord[];
  fluidPipeTapTiles: GridCoord[];
}

export interface LivePowerSummary {
  networkId: number;
  maxCapacityMw: number;
  totalDemandMw: number;
  headroomMw: number;
  satisfaction01: number;
  poleCount: number;
  generatorMaxMw: number;
  solarMaxMw: number;
}

export interface LiveFactorySupplySnapshot {
  surfaceId: string;
  items: Map<CapytorioItemId, LiveItemSupplySummary>;
  bays: LiveProductionBaySummary[];
  baysByRecipe: Map<CapytorioRecipeId | 'lab', LiveProductionBaySummary[]>;
  labBays: LiveProductionBaySummary[];
  liveLabCount: number;
  spine: InferredLiveSpine;
  zoneMap: FactoryZoneMap;
  power: LivePowerSummary;
  adoptedMachineCounts: Map<CapytorioRecipeId, number>;
}

export interface InspectLiveFactorySupplyOptions {
  /** Optional precomputed `InferredLiveSpine` to avoid re-scanning if caller already computed it. */
  inferredSpine?: InferredLiveSpine;
  /** Optional precomputed `FactoryZoneMap` to avoid re-scanning if caller already computed it. */
  zoneMap?: FactoryZoneMap;
}

function lookupRecipe(recipeId: CapytorioRecipeId): CapytorioRecipeSpec | undefined {
  return RECIPE_BY_ID.get(recipeId) ?? ALL_RECIPE_BY_ID.get(recipeId);
}

/**
 * Computes nominal output rate (items/sec or L/sec) for `machineCount` machines of `machineVariant`
 * running `recipeId`. Returns primary output rate unless `outputItemId` is specified.
 */
export function estimateRecipeOutputRatePerSec(
  recipeId: CapytorioRecipeId,
  machineVariant: string,
  machineCount: number = 1,
  outputItemId?: CapytorioItemId
): number {
  const recipe = lookupRecipe(recipeId);
  if (!recipe || machineCount <= 0) return 0;
  const craftTime = Math.max(0.05, recipe.craftTimeSec || 0.5);
  const speed = CRAFTING_SPEED_BY_VARIANT[machineVariant] ?? 0.5;
  const craftsPerSec = (speed / craftTime) * machineCount;

  if (outputItemId) {
    if (recipe.result === outputItemId) {
      return craftsPerSec * Math.max(1, recipe.resultCount || 1);
    }
    if (recipe.solidResults) {
      const match = recipe.solidResults.find((r) => r.item === outputItemId);
      if (match) return craftsPerSec * match.count;
    }
    if (recipe.fluidResults) {
      const fMatch = recipe.fluidResults.find((r) => r.fluid === outputItemId);
      if (fMatch) return craftsPerSec * fMatch.amount;
    }
    return 0;
  }

  if (recipe.resultCount > 0) {
    return craftsPerSec * recipe.resultCount;
  }
  if (recipe.fluidResults && recipe.fluidResults.length > 0) {
    return craftsPerSec * recipe.fluidResults[0].amount;
  }
  return craftsPerSec;
}

/**
 * Computes nominal input consumption rate (items/sec or L/sec) of `inputItemId`
 * for `machineCount` machines running `recipeId`.
 */
export function estimateRecipeInputRatePerSec(
  recipeId: CapytorioRecipeId,
  inputItemId: CapytorioItemId,
  machineVariant: string,
  machineCount: number = 1
): number {
  const recipe = lookupRecipe(recipeId);
  if (!recipe || machineCount <= 0) return 0;
  const craftTime = Math.max(0.05, recipe.craftTimeSec || 0.5);
  const speed = CRAFTING_SPEED_BY_VARIANT[machineVariant] ?? 0.5;
  const craftsPerSec = (speed / craftTime) * machineCount;

  for (let i = 0; i < recipe.ingredients.length; i++) {
    const ing = recipe.ingredients[i];
    if (ing.item === inputItemId) {
      return craftsPerSec * ing.count;
    }
  }
  if (recipe.fluidIngredients) {
    for (let i = 0; i < recipe.fluidIngredients.length; i++) {
      const fing = recipe.fluidIngredients[i];
      if (fing.fluid === inputItemId) {
        return craftsPerSec * fing.amount;
      }
    }
  }
  return 0;
}

/** Estimates electric power draw in MW for `machineCount` machines of `machineVariant`. */
export function estimateElectricPowerMw(machineVariant: string, machineCount: number): number {
  if (machineCount <= 0) return 0;
  return (ELECTRIC_DRAW_MW_BY_VARIANT[machineVariant] ?? 0.15) * machineCount;
}

function getRecipeOutputItemIds(recipe: CapytorioRecipeSpec): CapytorioItemId[] {
  const out: CapytorioItemId[] = [];
  if (recipe.result) out.push(recipe.result);
  if (recipe.solidResults) {
    for (let i = 0; i < recipe.solidResults.length; i++) {
      const it = recipe.solidResults[i].item;
      if (!out.includes(it)) out.push(it);
    }
  }
  if (recipe.fluidResults) {
    for (let i = 0; i < recipe.fluidResults.length; i++) {
      const fl = recipe.fluidResults[i].fluid;
      if (!out.includes(fl)) out.push(fl);
    }
  }
  return out;
}

function isPipeMachine(m: CapytorioMachine): boolean {
  if (m.type !== 'chest') return false;
  const v = getMachineVariant(m);
  return v === 'pipe' || v === 'pipe_to_ground';
}

function isInserterDroppingIntoTarget(
  inserter: CapytorioMachine,
  targetRect: WorldRect
): boolean {
  const reach = getMachineVariant(inserter) === 'long_handed_inserter' ? 2 : 1;
  const dropGx = inserter.gx + CAPYTORIO_DIR_DX[inserter.dir] * reach;
  const dropGz = inserter.gz + CAPYTORIO_DIR_DZ[inserter.dir] * reach;
  return (
    dropGx >= targetRect.gx &&
    dropGx < targetRect.gx + targetRect.width &&
    dropGz >= targetRect.gz &&
    dropGz < targetRect.gz + targetRect.height
  );
}

function isInserterPickingFromTarget(
  inserter: CapytorioMachine,
  targetRect: WorldRect
): boolean {
  const reach = getMachineVariant(inserter) === 'long_handed_inserter' ? 2 : 1;
  const pickGx = inserter.gx - CAPYTORIO_DIR_DX[inserter.dir] * reach;
  const pickGz = inserter.gz - CAPYTORIO_DIR_DZ[inserter.dir] * reach;
  return (
    pickGx >= targetRect.gx &&
    pickGx < targetRect.gx + targetRect.width &&
    pickGz >= targetRect.gz &&
    pickGz < targetRect.gz + targetRect.height
  );
}

/**
 * Inspects tiles adjacent to an `InferredLiveBay` to locate outgoing belt/pipe taps and
 * classify whether the bay dumps strictly into mall chests vs. onto shared belts/pipes.
 */
function analyzeBayOutputs(
  engine: CapytorioFactoryEngine,
  bay: InferredLiveBay,
  outputItemIds: readonly CapytorioItemId[]
): {
  beltTapTiles: GridCoord[];
  fluidPipeTapTiles: GridCoord[];
  isMallChestFed: boolean;
} {
  const beltTapTiles: GridCoord[] = [];
  const fluidPipeTapTiles: GridCoord[] = [];
  const seenBelt = new Set<string>();
  const seenPipe = new Set<string>();
  const outputSet = new Set<CapytorioItemId>(outputItemIds);

  let chestDropCount = 0;
  let beltDropCount = 0;
  let pipeOutputCount = 0;

  // Inspect inserters around each machine in the bay to see where outputs go
  for (let i = 0; i < bay.machines.length; i++) {
    const m = bay.machines[i];
    const { w, h } = computeMachineSizeForDir(m.type, m.dir, getMachineVariant(m));
    const mRect: WorldRect = { gx: m.gx, gz: m.gz, width: w, height: h };

    for (let gz = m.gz - 2; gz <= m.gz + h + 1; gz++) {
      for (let gx = m.gx - 2; gx <= m.gx + w + 1; gx++) {
        const adj = engine.getMachineAt(gx, gz);
        if (!adj) continue;

        if (adj.type === 'inserter' && isInserterPickingFromTarget(adj, mRect)) {
          const reach = getMachineVariant(adj) === 'long_handed_inserter' ? 2 : 1;
          const dropGx = adj.gx + CAPYTORIO_DIR_DX[adj.dir] * reach;
          const dropGz = adj.gz + CAPYTORIO_DIR_DZ[adj.dir] * reach;
          const dropTarget = engine.getMachineAt(dropGx, dropGz);
          if (!dropTarget) continue;

          if (dropTarget.type === 'chest' && !isPipeMachine(dropTarget)) {
            chestDropCount++;
          } else if (
            dropTarget.type === 'belt' ||
            dropTarget.type === 'tunnel' ||
            dropTarget.type === 'splitter'
          ) {
            beltDropCount++;
            const k = `${dropTarget.gx},${dropTarget.gz}`;
            if (!seenBelt.has(k)) {
              seenBelt.add(k);
              beltTapTiles.push({ gx: dropTarget.gx, gz: dropTarget.gz });
            }
          }
        } else if (
          isPipeMachine(adj) &&
          outputItemIds.some((id) => isCapytorioFluidId(id))
        ) {
          const snaps = engine.fluidNetwork.getMachineFluidSnapshots(adj.id);
          const fl = snaps.length > 0 ? snaps[0].fluidId : null;
          if (!fl || outputSet.has(fl)) {
            pipeOutputCount++;
            const k = `${adj.gx},${adj.gz}`;
            if (!seenPipe.has(k)) {
              seenPipe.add(k);
              fluidPipeTapTiles.push({ gx: adj.gx, gz: adj.gz });
            }
          }
        }
      }
    }
  }

  // Also check belts inside/bordering the bay bounds that already carry one of the bay's output items
  const b = bay.bounds;
  for (let gz = b.gz - 2; gz <= b.gz + b.height + 1; gz++) {
    for (let gx = b.gx - 2; gx <= b.gx + b.width + 1; gx++) {
      const m = engine.getMachineAt(gx, gz);
      if (!m || m.type !== 'belt') continue;
      let carriesOutput = false;
      for (let k = 0; k < m.beltItems.length; k++) {
        if (outputSet.has(m.beltItems[k].item)) {
          carriesOutput = true;
          break;
        }
      }
      if (carriesOutput) {
        beltDropCount++;
        const key = `${m.gx},${m.gz}`;
        if (!seenBelt.has(key)) {
          seenBelt.add(key);
          beltTapTiles.push({ gx: m.gx, gz: m.gz });
        }
      }
    }
  }

  // Prefer tap tiles closest to the bay's corridor head (`bay.headCoord`)
  beltTapTiles.sort(
    (a, c) => manhattan(a, bay.headCoord) - manhattan(c, bay.headCoord)
  );
  fluidPipeTapTiles.sort(
    (a, c) => manhattan(a, bay.headCoord) - manhattan(c, bay.headCoord)
  );

  // If the bay only drops into chests (zero belt/pipe outputs),
  // classify it as a Starter Mall / chest-fed bay rather than a shared bus/spine producer.
  const isMallChestFed =
    bay.recipeId !== 'lab' &&
    chestDropCount > 0 &&
    beltDropCount === 0 &&
    pipeOutputCount === 0;

  return { beltTapTiles, fluidPipeTapTiles, isMallChestFed };
}

function getOrCreateItemSummary(
  items: Map<CapytorioItemId, LiveItemSupplySummary>,
  itemId: CapytorioItemId
): LiveItemSupplySummary {
  let entry = items.get(itemId);
  if (!entry) {
    entry = {
      itemId,
      isFluid: isCapytorioFluidId(itemId),
      producedRatePerSec: 0,
      busProducedRatePerSec: 0,
      consumedRatePerSec: 0,
      surplusRatePerSec: 0,
      busSurplusRatePerSec: 0,
      producerMachineCount: 0,
      busProducerMachineCount: 0,
      consumerMachineCount: 0,
      producerBays: [],
      beltTapTiles: [],
      fluidPipeTapTiles: [],
    };
    items.set(itemId, entry);
  }
  return entry;
}

/**
 * Inspects the active surface of `engine` in one deterministic pass and produces a
 * `LiveFactorySupplySnapshot` describing all live production bays, item supply/demand/surplus,
 * belt & pipe tap points, lab counts, inferred spine, zone map, and electric power headroom.
 */
export function inspectLiveFactorySupply(
  engine: CapytorioFactoryEngine,
  options: InspectLiveFactorySupplyOptions = {}
): LiveFactorySupplySnapshot {
  const zoneMap = options.zoneMap ?? detectLiveFactoryZones(engine);
  const spine = options.inferredSpine ?? inferLiveSpineFromEngine(engine);
  attachLiveSpineExclusionsToZoneMap(engine, zoneMap, spine);

  const items = new Map<CapytorioItemId, LiveItemSupplySummary>();
  const bays: LiveProductionBaySummary[] = [];
  const baysByRecipe = new Map<CapytorioRecipeId | 'lab', LiveProductionBaySummary[]>();
  const labBays: LiveProductionBaySummary[] = [];

  // Map machine ID -> whether it belongs to a mall-chest-fed or Starter Mall (`starter_hub` with mall chests) bay
  const mallMachineIds = new Set<number>();
  const starterHubZones = zoneMap.zones.filter((z) => z.kind === 'starter_hub');
  const rectOverlapsZone = (r: WorldRect, b: WorldRect): boolean =>
    r.gx < b.gx + b.width + 2 &&
    r.gx + r.width + 2 > b.gx &&
    r.gz < b.gz + b.height + 2 &&
    r.gz + r.height + 2 > b.gz;

  // First pass: analyze direct chest-vs-belt outputs for every inferred live bay
  const analyzedBays = spine.bays.map((rawBay) => {
    const recipe = rawBay.recipeId === 'lab' ? undefined : lookupRecipe(rawBay.recipeId);
    const outputItemIds = recipe ? getRecipeOutputItemIds(recipe) : [];
    const analysis = analyzeBayOutputs(engine, rawBay, outputItemIds);
    return { rawBay, outputItemIds, analysis };
  });

  // Identify starter_hub zones that actually contain chest-fed mall production (true Starter Mall),
  // distinguishing them from a standalone belt-fed intermediate bus bay on an otherwise empty map.
  const activeStarterMallZones: WorldRect[] = [];
  for (let z = 0; z < starterHubZones.length; z++) {
    const zb = starterHubZones[z].bounds;
    let hasChestMallBay = false;
    for (let i = 0; i < analyzedBays.length; i++) {
      const ab = analyzedBays[i];
      if (ab.rawBay.recipeId !== 'lab' && ab.analysis.isMallChestFed && rectOverlapsZone(ab.rawBay.bounds, zb)) {
        hasChestMallBay = true;
        break;
      }
    }
    if (hasChestMallBay) activeStarterMallZones.push(zb);
  }
  const overlapsActiveStarterMall = (r: WorldRect): boolean => {
    for (let z = 0; z < activeStarterMallZones.length; z++) {
      if (rectOverlapsZone(r, activeStarterMallZones[z])) return true;
    }
    return false;
  };

  // 1. Summarize every inferred live bay (assemblers & labs)
  for (let i = 0; i < analyzedBays.length; i++) {
    const { rawBay, outputItemIds, analysis } = analyzedBays[i];
    const firstVariant =
      rawBay.machines.length > 0 ? getMachineVariant(rawBay.machines[0]) : 'assembling_machine_1';
    const { beltTapTiles, fluidPipeTapTiles, isMallChestFed: analyzedMallChestFed } = analysis;
    const isMallChestFed =
      analyzedMallChestFed || (rawBay.recipeId !== 'lab' && overlapsActiveStarterMall(rawBay.bounds));

    let prodRate = 0;
    if (rawBay.recipeId !== 'lab') {
      for (let j = 0; j < rawBay.machines.length; j++) {
        const m = rawBay.machines[j];
        prodRate += estimateRecipeOutputRatePerSec(rawBay.recipeId, getMachineVariant(m), 1);
        if (isMallChestFed) mallMachineIds.add(m.id);
      }
    }

    const summary: LiveProductionBaySummary = {
      id: rawBay.id,
      recipeId: rawBay.recipeId,
      outputItemIds,
      machineCount: rawBay.machineCount,
      machineVariant: firstVariant,
      productionRatePerSec: prodRate,
      bounds: rawBay.bounds,
      expandDir: rawBay.expandDir,
      headCoord: rawBay.headCoord,
      openTailTiles: rawBay.openTailTiles,
      beltTapTiles,
      fluidPipeTapTiles,
      isMallChestFed,
      machines: rawBay.machines,
    };

    bays.push(summary);
    let recipeList = baysByRecipe.get(summary.recipeId);
    if (!recipeList) {
      recipeList = [];
      baysByRecipe.set(summary.recipeId, recipeList);
    }
    recipeList.push(summary);

    if (summary.recipeId === 'lab') {
      labBays.push(summary);
    } else {
      for (let o = 0; o < outputItemIds.length; o++) {
        const outId = outputItemIds[o];
        const entry = getOrCreateItemSummary(items, outId);
        entry.producerBays.push(summary);
        for (let t = 0; t < beltTapTiles.length && entry.beltTapTiles.length < 32; t++) {
          entry.beltTapTiles.push(beltTapTiles[t]);
        }
        for (let t = 0; t < fluidPipeTapTiles.length && entry.fluidPipeTapTiles.length < 32; t++) {
          entry.fluidPipeTapTiles.push(fluidPipeTapTiles[t]);
        }
      }
    }
  }

  // 2. Single pass over all live machines to tally exact supply & demand (including furnaces, drills, belts, pipes)
  const seenGlobalBelt = new Map<CapytorioItemId, Set<string>>();
  const seenGlobalPipe = new Map<CapytorioItemId, Set<string>>();

  const addBeltTap = (itemId: CapytorioItemId, gx: number, gz: number): void => {
    const entry = getOrCreateItemSummary(items, itemId);
    let seen = seenGlobalBelt.get(itemId);
    if (!seen) {
      seen = new Set<string>();
      for (let i = 0; i < entry.beltTapTiles.length; i++) {
        seen.add(`${entry.beltTapTiles[i].gx},${entry.beltTapTiles[i].gz}`);
      }
      seenGlobalBelt.set(itemId, seen);
    }
    const key = `${gx},${gz}`;
    if (!seen.has(key) && entry.beltTapTiles.length < 48) {
      seen.add(key);
      entry.beltTapTiles.push({ gx, gz });
    }
  };

  const addPipeTap = (itemId: CapytorioItemId, gx: number, gz: number): void => {
    const entry = getOrCreateItemSummary(items, itemId);
    let seen = seenGlobalPipe.get(itemId);
    if (!seen) {
      seen = new Set<string>();
      for (let i = 0; i < entry.fluidPipeTapTiles.length; i++) {
        seen.add(`${entry.fluidPipeTapTiles[i].gx},${entry.fluidPipeTapTiles[i].gz}`);
      }
      seenGlobalPipe.set(itemId, seen);
    }
    const key = `${gx},${gz}`;
    if (!seen.has(key) && entry.fluidPipeTapTiles.length < 48) {
      seen.add(key);
      entry.fluidPipeTapTiles.push({ gx, gz });
    }
  };

  for (const m of engine.machines.values()) {
    const variant = getMachineVariant(m);
    const isMall = mallMachineIds.has(m.id);

    if (m.type === 'assembler' && m.recipeId) {
      const rec = lookupRecipe(m.recipeId);
      if (rec) {
        const outIds = getRecipeOutputItemIds(rec);
        for (let i = 0; i < outIds.length; i++) {
          const outId = outIds[i];
          const rate = estimateRecipeOutputRatePerSec(m.recipeId, variant, 1, outId);
          const entry = getOrCreateItemSummary(items, outId);
          entry.producedRatePerSec += rate;
          entry.producerMachineCount += 1;
          if (!isMall) {
            entry.busProducedRatePerSec += rate;
            entry.busProducerMachineCount += 1;
          }
        }
        for (let i = 0; i < rec.ingredients.length; i++) {
          const ing = rec.ingredients[i];
          const rate = estimateRecipeInputRatePerSec(m.recipeId, ing.item, variant, 1);
          const entry = getOrCreateItemSummary(items, ing.item);
          entry.consumedRatePerSec += rate;
          entry.consumerMachineCount += 1;
        }
        if (rec.fluidIngredients) {
          for (let i = 0; i < rec.fluidIngredients.length; i++) {
            const fing = rec.fluidIngredients[i];
            const rate = estimateRecipeInputRatePerSec(m.recipeId, fing.fluid, variant, 1);
            const entry = getOrCreateItemSummary(items, fing.fluid);
            entry.consumedRatePerSec += rate;
            entry.consumerMachineCount += 1;
          }
        }
      }
    } else if (m.type === 'furnace') {
      // Infer furnace recipe from active recipeId, outputBuffer, or inputBuffer
      const furnaceRecipeId: CapytorioRecipeId | null =
        m.recipeId ??
        ((m.outputBuffer.iron_plate ?? 0) > 0 || (m.inputBuffer.iron_ore ?? 0) > 0
          ? 'iron_plate'
          : (m.outputBuffer.copper_plate ?? 0) > 0 || (m.inputBuffer.copper_ore ?? 0) > 0
            ? 'copper_plate'
            : (m.outputBuffer.steel_plate ?? 0) > 0 || (m.inputBuffer.iron_plate ?? 0) > 0
              ? 'steel_plate'
              : (m.outputBuffer.stone_brick ?? 0) > 0 || (m.inputBuffer.stone ?? 0) > 0
                ? 'stone_brick'
                : null);
      if (furnaceRecipeId) {
        const rec = lookupRecipe(furnaceRecipeId);
        if (rec) {
          const outRate = estimateRecipeOutputRatePerSec(furnaceRecipeId, variant, 1, rec.result);
          const outEntry = getOrCreateItemSummary(items, rec.result);
          outEntry.producedRatePerSec += outRate;
          outEntry.busProducedRatePerSec += outRate;
          outEntry.producerMachineCount += 1;
          outEntry.busProducerMachineCount += 1;

          for (let i = 0; i < rec.ingredients.length; i++) {
            const ing = rec.ingredients[i];
            const inRate = estimateRecipeInputRatePerSec(furnaceRecipeId, ing.item, variant, 1);
            const inEntry = getOrCreateItemSummary(items, ing.item);
            inEntry.consumedRatePerSec += inRate;
            inEntry.consumerMachineCount += 1;
          }
        }
      }
    } else if (m.type === 'belt') {
      if (m.beltItems.length > 0) {
        for (let i = 0; i < m.beltItems.length; i++) {
          addBeltTap(m.beltItems[i].item, m.gx, m.gz);
        }
      } else {
        const inferred = inferStaticBeltItemTopology(engine).beltItemsByTile.get(tileKey(m.gx, m.gz));
        if (inferred && inferred.size === 1) {
          addBeltTap(inferred.values().next().value!, m.gx, m.gz);
        }
      }
    } else if (isPipeMachine(m)) {
      const snaps = engine.fluidNetwork.getMachineFluidSnapshots(m.id);
      for (let i = 0; i < snaps.length; i++) {
        const fid = snaps[i].fluidId;
        if (fid && snaps[i].amount > 0.1) {
          addPipeTap(fid, m.gx, m.gz);
        }
      }
    }
  }

  // Merge belt taps inferred by SpinePlanner as well
  for (const [itemId, coords] of spine.intermediateBeltTaps.entries()) {
    for (let i = 0; i < coords.length; i++) {
      addBeltTap(itemId, coords[i].gx, coords[i].gz);
    }
  }

  // Finalize net surplus per item
  for (const entry of items.values()) {
    entry.surplusRatePerSec = entry.producedRatePerSec - entry.consumedRatePerSec;
    entry.busSurplusRatePerSec = entry.busProducedRatePerSec - entry.consumedRatePerSec;
  }

  // 3. Read electric network power summary
  const net = engine.getElectricNetworkSnapshot(1);
  const power: LivePowerSummary = net
    ? {
        networkId: net.networkId,
        maxCapacityMw: net.maxCapacityMw,
        totalDemandMw: net.totalDemandMw,
        headroomMw: net.maxCapacityMw - net.totalDemandMw,
        satisfaction01: net.satisfaction01,
        poleCount: net.poleCount,
        generatorMaxMw: net.generatorMaxMw,
        solarMaxMw: net.solarMaxMw,
      }
    : {
        networkId: 1,
        maxCapacityMw: 0,
        totalDemandMw: 0,
        headroomMw: 0,
        satisfaction01: 1,
        poleCount: 0,
        generatorMaxMw: 0,
        solarMaxMw: 0,
      };

  return {
    surfaceId: engine.surfaceId,
    items,
    bays,
    baysByRecipe,
    labBays,
    liveLabCount: spine.liveLabCount,
    spine,
    zoneMap,
    power,
    adoptedMachineCounts: spine.adoptedMachineCounts,
  };
}

/**
 * Picks the closest live belt or fluid pipe tile carrying `itemId` to `consumerCoord`
 * (or the first available corridor-head tap when `consumerCoord` is omitted).
 */
export function findBestSupplyTapTile(
  supply: LiveFactorySupplySnapshot,
  itemId: CapytorioItemId,
  consumerCoord?: GridCoord,
  options: { preferBelt?: boolean } = {}
): GridCoord | null {
  const entry = supply.items.get(itemId);
  if (!entry) return null;

  const isFluid = isCapytorioFluidId(itemId);
  const candidates =
    isFluid && !options.preferBelt ? entry.fluidPipeTapTiles : entry.beltTapTiles;

  if (candidates.length === 0) {
    // Fallback to producer bay headCoord if a live non-mall bay exists even before items hit belts
    for (let i = 0; i < entry.producerBays.length; i++) {
      const bay = entry.producerBays[i];
      if (!bay.isMallChestFed) {
        return bay.headCoord;
      }
    }
    return null;
  }

  if (!consumerCoord) return candidates[0];

  let best = candidates[0];
  let bestDist = manhattan(best, consumerCoord);
  for (let i = 1; i < candidates.length; i++) {
    const d = manhattan(candidates[i], consumerCoord);
    if (d < bestDist) {
      bestDist = d;
      best = candidates[i];
    }
  }
  return best;
}

/** Utility exported for tests & callers checking whether an inserter feeds a machine rect. */
export { isInserterDroppingIntoTarget, isInserterPickingFromTarget };
