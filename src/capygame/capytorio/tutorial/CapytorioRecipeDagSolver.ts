// Data-Driven Production DAG & Ratio Solver + Live Factory Bottleneck Auditor
// Reads live CapytorioData recipes, machine specs, and fuel energies to compute exact
// machine counts, belt lanes, fluid rates, raw resource demands, and power budgets for any
// production target (Starter -> Booped Planet), and audits live CapytorioFactoryEngine states.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  ALL_RECIPE_BY_ID,
  CAPYTORIO_BURNER_POWER_MW,
  CAPYTORIO_MACHINE_SPECS,
  RECIPE_BY_ID,
  doesCapytorioMachineRequireElectricPower,
  isCapytorioFluidId,
  type CapytorioItemId,
  type CapytorioRecipeId,
  type CapytorioRecipeSpec,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import { getMachineVariant } from './CapytorioTutorialSpatialCore';

export type BeltTierId =
  | 'transport_belt'
  | 'fast_transport_belt'
  | 'express_transport_belt'
  | 'turbo_transport_belt';

export const BELT_ITEMS_PER_SEC: Readonly<Record<BeltTierId, number>> = {
  transport_belt: 15,
  fast_transport_belt: 30,
  express_transport_belt: 45,
  turbo_transport_belt: 60,
};

export const CRAFTING_SPEED_BY_VARIANT: Readonly<Record<string, number>> = {
  stone_furnace: 1.0,
  steel_furnace: 2.0,
  electric_furnace: 2.0,
  assembling_machine_1: 0.5,
  assembling_machine_2: 0.75,
  assembling_machine_3: 1.25,
  chemical_plant: 1.0,
  oil_refinery: 1.0,
  centrifuge: 1.0,
  foundry: 4.0,
  electromagnetic_plant: 2.0,
  biochamber: 2.0,
  cryogenic_plant: 2.0,
  crusher: 1.0,
  recycler: 0.5,
};

export const ELECTRIC_DRAW_MW_BY_VARIANT: Readonly<Record<string, number>> = {
  electric_mining_drill: 0.09,
  big_mining_drill: 0.3,
  pumpjack: 0.09,
  electric_furnace: 0.18,
  assembling_machine_1: 0.075,
  assembling_machine_2: 0.15,
  assembling_machine_3: 0.375,
  chemical_plant: 0.21,
  oil_refinery: 0.42,
  centrifuge: 0.35,
  lab: 0.06,
  foundry: 2.5,
  electromagnetic_plant: 2.0,
  cryogenic_plant: 1.5,
  recycler: 0.18,
};

/** Default raw extractables treated as DAG leaf resources rather than crafted recipes. */
export const DEFAULT_RAW_RESOURCES: ReadonlySet<string> = new Set([
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
  'uranium_ore',
  'tungsten_ore',
  'calcite',
  'scrap',
  'holmium_ore',
  'wood',
  'water',
  'crude_oil',
  'lava',
  'heavy_oil',
  'ammoniacal_solution',
  'lithium_brine',
  'fluorine',
  'spoilage',
  'yuzu_melon',
  'lotus_nut',
]);

export interface ProductionTarget {
  itemId: CapytorioItemId;
  ratePerSec: number;
}

export interface ProductionDagSolverOptions {
  /** Preferred assembler variant (defaults to `'assembling_machine_2'`) */
  assemblerVariant?: CapytorioItemId;
  /** Preferred furnace variant (defaults to `'electric_furnace'`) */
  furnaceVariant?: CapytorioItemId;
  /** Preferred mining drill variant (defaults to `'electric_mining_drill'`) */
  drillVariant?: CapytorioItemId;
  /** Belt tier used to calculate belt lane counts (defaults to `'transport_belt'`) */
  beltTier?: BeltTierId;
  /** Global productivity multiplier bonus (e.g., `0.2` for +20% on eligible recipes) */
  productivityBonus?: number;
  /** Explicit recipe overrides per output item (e.g. `{ petroleum_gas: 'advanced_oil_processing' }`) */
  recipeOverrides?: Readonly<Record<CapytorioItemId, CapytorioRecipeId>>;
  /** Additional items treated as external/raw leaf inputs */
  rawResources?: ReadonlySet<string>;
  /** Include upcoming Space Age recipes from `ALL_RECIPE_BY_ID` (defaults to `true`) */
  includeUpcomingRecipes?: boolean;
  /** Maximum recursion depth for cycle safety (defaults to 24) */
  maxDepth?: number;
}

export interface ProductionDagNode {
  recipeId: CapytorioRecipeId;
  outputItemId: CapytorioItemId;
  machineVariant: CapytorioItemId;
  station: 'furnace' | 'assembler';
  craftingSpeed: number;
  productivityMult: number;
  /** Target output rate in items/sec (or L/sec for fluids) */
  outputRatePerSec: number;
  /** Exact fractional machines needed */
  exactMachines: number;
  /** Rounded-up integer machines needed */
  machineCount: number;
  /** Required solid belt lanes (0 for fluid-only outputs) */
  beltLanes: number;
  /** Estimated electric power demand in MW for `machineCount` */
  electricPowerMw: number;
  /** Estimated burner fuel power demand in MW for `machineCount` */
  burnerPowerMw: number;
  inputs: Array<{ itemId: CapytorioItemId; ratePerSec: number; isFluid: boolean }>;
  outputs: Array<{ itemId: CapytorioItemId; ratePerSec: number; isFluid: boolean }>;
  /** Topological stage depth (0 = raw-fed leaf crafting, higher = downstream assemblies) */
  depth: number;
}

export interface RawResourceDemand {
  itemId: CapytorioItemId;
  ratePerSec: number;
  isFluid: boolean;
  /** Estimated extractor machines (`electric_mining_drill`, `burner_mining_drill`, `offshore_pump`, or `pumpjack`) */
  extractorVariant: CapytorioItemId;
  extractorCount: number;
  beltLanes: number;
  electricPowerMw: number;
}

export interface ProductionDagPlan {
  targets: ProductionTarget[];
  /** Topologically sorted nodes: upstream inputs/smelters first, final targets last */
  nodes: ProductionDagNode[];
  rawResources: RawResourceDemand[];
  totalMachines: number;
  totalElectricPowerMw: number;
  totalBurnerPowerMw: number;
  beltTier: BeltTierId;
  beltCapacityPerSec: number;
  unresolvedItems: CapytorioItemId[];
}

function selectMachineVariantForRecipe(
  recipe: CapytorioRecipeSpec,
  options: ProductionDagSolverOptions
): CapytorioItemId {
  const cat = (recipe.craftingCategory ?? '').toLowerCase();
  if (cat === 'oil-processing') return 'oil_refinery';
  if (cat === 'chemistry' || cat === 'chemistry-or-cryogenics' || cat === 'organic-or-chemistry') {
    return 'chemical_plant';
  }
  if (cat === 'centrifuging') return 'centrifuge';
  if (cat === 'metallurgy') return 'foundry';
  if (cat === 'electromagnetics') return 'electromagnetic_plant';
  if (cat === 'organic') return 'biochamber';
  if (cat === 'cryogenics') return 'cryogenic_plant';
  if (cat === 'crushing') return 'crusher';
  if (cat === 'recycling') return 'recycler';
  if (recipe.station === 'furnace' || cat === 'smelting') {
    return options.furnaceVariant ?? 'electric_furnace';
  }
  const hasFluid =
    (recipe.fluidIngredients && recipe.fluidIngredients.length > 0) ||
    (recipe.fluidResults && recipe.fluidResults.length > 0);
  const preferred = options.assemblerVariant ?? 'assembling_machine_2';
  if (hasFluid && preferred === 'assembling_machine_1') {
    return 'assembling_machine_2';
  }
  return preferred;
}

function findPrimaryRecipeForItem(
  itemId: CapytorioItemId,
  options: ProductionDagSolverOptions
): CapytorioRecipeSpec | null {
  const includeUpcoming = options.includeUpcomingRecipes !== false;
  const pool = includeUpcoming ? ALL_RECIPE_BY_ID : RECIPE_BY_ID;

  const overrideId = options.recipeOverrides?.[itemId];
  if (overrideId) {
    const overridden = pool.get(overrideId) ?? RECIPE_BY_ID.get(overrideId);
    if (overridden) return overridden;
  }

  // Exact recipe ID match (e.g., `iron_plate`, `electronic_circuit`, `automation_science_pack`)
  const direct = pool.get(itemId);
  if (direct && !direct.synthesizedKind) {
    return direct;
  }

  // Fallback scan: prefer non-synthesized recipes whose primary `result` or `fluidResults` matches
  let fallback: CapytorioRecipeSpec | null = null;
  for (const recipe of pool.values()) {
    if (recipe.synthesizedKind) continue;
    if (recipe.result === itemId && recipe.resultCount > 0) {
      if (recipe.status !== 'upcoming') return recipe;
      if (!fallback) fallback = recipe;
    }
    if (recipe.fluidResults) {
      for (let i = 0; i < recipe.fluidResults.length; i++) {
        if (recipe.fluidResults[i].fluid === itemId && recipe.fluidResults[i].amount > 0) {
          if (recipe.status !== 'upcoming' && !fallback) fallback = recipe;
          else if (!fallback) fallback = recipe;
        }
      }
    }
  }
  return fallback;
}

function getRecipePrimaryOutputAmount(
  recipe: CapytorioRecipeSpec,
  itemId: CapytorioItemId
): number {
  if (recipe.result === itemId && recipe.resultCount > 0) {
    return recipe.resultCount;
  }
  if (recipe.solidResults) {
    let total = 0;
    for (let i = 0; i < recipe.solidResults.length; i++) {
      const r = recipe.solidResults[i];
      if (r.item === itemId) {
        total += r.count * (r.probability ?? 1);
      }
    }
    if (total > 0) return total;
  }
  if (recipe.fluidResults) {
    let total = 0;
    for (let i = 0; i < recipe.fluidResults.length; i++) {
      const f = recipe.fluidResults[i];
      if (f.fluid === itemId) {
        total += f.amount;
      }
    }
    if (total > 0) return total;
  }
  return Math.max(1, recipe.resultCount || 1);
}

/**
 * Solves a full topologically-sorted Production DAG for one or more target item/fluid rates.
 * Handles multi-stage intermediate sharing (aggregating demand across shared sub-components),
 * crafting speed scaling, productivity bonuses, belt lane budgets, and raw extractor counts.
 */
export function solveProductionDag(
  targets: readonly ProductionTarget[],
  options: ProductionDagSolverOptions = {}
): ProductionDagPlan {
  const beltTier: BeltTierId = options.beltTier ?? 'transport_belt';
  const beltCapacityPerSec = BELT_ITEMS_PER_SEC[beltTier];
  const rawSet = options.rawResources ?? DEFAULT_RAW_RESOURCES;
  const maxDepth = options.maxDepth ?? 24;
  const prodBonus = Math.max(0, options.productivityBonus ?? 0);

  const recipeRates = new Map<CapytorioRecipeId, { recipe: CapytorioRecipeSpec; outputItemId: CapytorioItemId; craftsPerSec: number; maxDistFromTarget: number }>();
  const rawTotals = new Map<CapytorioItemId, number>();
  const unresolvedSet = new Set<CapytorioItemId>();

  const expandItem = (
    itemId: CapytorioItemId,
    ratePerSec: number,
    visiting: Set<CapytorioItemId>,
    distFromTarget: number
  ): void => {
    if (ratePerSec <= 1e-9) return;

    if (rawSet.has(itemId) || visiting.has(itemId) || distFromTarget >= maxDepth) {
      rawTotals.set(itemId, (rawTotals.get(itemId) ?? 0) + ratePerSec);
      return;
    }

    const recipe = findPrimaryRecipeForItem(itemId, options);
    if (!recipe) {
      if (isCapytorioFluidId(itemId)) {
        rawTotals.set(itemId, (rawTotals.get(itemId) ?? 0) + ratePerSec);
      } else {
        unresolvedSet.add(itemId);
        rawTotals.set(itemId, (rawTotals.get(itemId) ?? 0) + ratePerSec);
      }
      return;
    }

    const prodMult = recipe.allowProductivity === false ? 1.0 : 1.0 + prodBonus;
    const outputPerCraft = getRecipePrimaryOutputAmount(recipe, itemId) * prodMult;
    const craftsPerSec = ratePerSec / Math.max(1e-6, outputPerCraft);

    const existing = recipeRates.get(recipe.id);
    if (existing) {
      existing.craftsPerSec += craftsPerSec;
      if (distFromTarget > existing.maxDistFromTarget) {
        existing.maxDistFromTarget = distFromTarget;
      }
    } else {
      recipeRates.set(recipe.id, {
        recipe,
        outputItemId: itemId,
        craftsPerSec,
        maxDistFromTarget: distFromTarget,
      });
    }

    visiting.add(itemId);
    for (let i = 0; i < recipe.ingredients.length; i++) {
      const ing = recipe.ingredients[i];
      expandItem(ing.item, ing.count * craftsPerSec, visiting, distFromTarget + 1);
    }
    if (recipe.fluidIngredients) {
      for (let i = 0; i < recipe.fluidIngredients.length; i++) {
        const fing = recipe.fluidIngredients[i];
        expandItem(fing.fluid, fing.amount * craftsPerSec, visiting, distFromTarget + 1);
      }
    }
    visiting.delete(itemId);
  };

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (t.ratePerSec > 0) {
      expandItem(t.itemId, t.ratePerSec, new Set<CapytorioItemId>(), 0);
    }
  }

  // Sort upstream-first (highest distance from final target first)
  const entries = Array.from(recipeRates.values()).sort((a, b) => {
    if (b.maxDistFromTarget !== a.maxDistFromTarget) {
      return b.maxDistFromTarget - a.maxDistFromTarget;
    }
    return a.recipe.id.localeCompare(b.recipe.id);
  });

  const maxDist = entries.reduce((acc, e) => Math.max(acc, e.maxDistFromTarget), 0);
  const nodes: ProductionDagNode[] = [];
  let totalMachines = 0;
  let totalElectricPowerMw = 0;
  let totalBurnerPowerMw = 0;

  for (let i = 0; i < entries.length; i++) {
    const { recipe, outputItemId, craftsPerSec, maxDistFromTarget } = entries[i];
    const machineVariant = selectMachineVariantForRecipe(recipe, options);
    const craftingSpeed = CRAFTING_SPEED_BY_VARIANT[machineVariant] ?? 1.0;
    const prodMult = recipe.allowProductivity === false ? 1.0 : 1.0 + prodBonus;
    const craftTimeSec = Math.max(0.05, recipe.craftTimeSec || 0.5);
    const exactMachines = (craftsPerSec * craftTimeSec) / craftingSpeed;
    const machineCount = Math.max(1, Math.ceil(exactMachines - 1e-9));

    const outputRatePerSec =
      getRecipePrimaryOutputAmount(recipe, outputItemId) * prodMult * craftsPerSec;
    const isFluidOutput = isCapytorioFluidId(outputItemId);
    const beltLanes = isFluidOutput ? 0 : Math.ceil(outputRatePerSec / beltCapacityPerSec - 1e-9);

    const perMachineBurnerMw = CAPYTORIO_BURNER_POWER_MW[machineVariant] ?? 0;
    const perMachineElectricMw =
      perMachineBurnerMw > 0
        ? 0
        : ELECTRIC_DRAW_MW_BY_VARIANT[machineVariant] ??
          CAPYTORIO_MACHINE_SPECS[recipe.station].powerDemandMw;

    const electricPowerMw = perMachineElectricMw * machineCount;
    const burnerPowerMw = perMachineBurnerMw * machineCount;

    totalMachines += machineCount;
    totalElectricPowerMw += electricPowerMw;
    totalBurnerPowerMw += burnerPowerMw;

    const inputs: ProductionDagNode['inputs'] = [];
    for (let j = 0; j < recipe.ingredients.length; j++) {
      const ing = recipe.ingredients[j];
      inputs.push({
        itemId: ing.item,
        ratePerSec: ing.count * craftsPerSec,
        isFluid: false,
      });
    }
    if (recipe.fluidIngredients) {
      for (let j = 0; j < recipe.fluidIngredients.length; j++) {
        const fing = recipe.fluidIngredients[j];
        inputs.push({
          itemId: fing.fluid,
          ratePerSec: fing.amount * craftsPerSec,
          isFluid: true,
        });
      }
    }

    const outputs: ProductionDagNode['outputs'] = [];
    if (recipe.solidResults && recipe.solidResults.length > 0) {
      for (let j = 0; j < recipe.solidResults.length; j++) {
        const sr = recipe.solidResults[j];
        outputs.push({
          itemId: sr.item,
          ratePerSec: sr.count * (sr.probability ?? 1) * prodMult * craftsPerSec,
          isFluid: false,
        });
      }
    } else if (recipe.resultCount > 0 && !isCapytorioFluidId(recipe.result)) {
      outputs.push({
        itemId: recipe.result,
        ratePerSec: recipe.resultCount * prodMult * craftsPerSec,
        isFluid: false,
      });
    }
    if (recipe.fluidResults) {
      for (let j = 0; j < recipe.fluidResults.length; j++) {
        const fr = recipe.fluidResults[j];
        outputs.push({
          itemId: fr.fluid,
          ratePerSec: fr.amount * prodMult * craftsPerSec,
          isFluid: true,
        });
      }
    }

    nodes.push({
      recipeId: recipe.id,
      outputItemId,
      machineVariant,
      station: recipe.station,
      craftingSpeed,
      productivityMult: prodMult,
      outputRatePerSec,
      exactMachines,
      machineCount,
      beltLanes,
      electricPowerMw,
      burnerPowerMw,
      inputs,
      outputs,
      depth: maxDist - maxDistFromTarget,
    });
  }

  // Raw extractors
  const drillVariant = options.drillVariant ?? 'electric_mining_drill';
  const drillRatePerSec =
    drillVariant === 'burner_mining_drill'
      ? 0.25
      : drillVariant === 'big_mining_drill'
        ? 2.5
        : 0.5;
  const rawResources: RawResourceDemand[] = [];

  for (const [itemId, ratePerSec] of rawTotals.entries()) {
    const isFluid = isCapytorioFluidId(itemId);
    let extractorVariant: CapytorioItemId = drillVariant;
    let extractorRate = drillRatePerSec;
    if (itemId === 'water') {
      extractorVariant = 'offshore_pump';
      extractorRate = 1200;
    } else if (isFluid) {
      extractorVariant = 'pumpjack';
      extractorRate = 10;
    }
    const extractorCount = Math.max(1, Math.ceil(ratePerSec / extractorRate - 1e-9));
    const perExtractorElectricMw = ELECTRIC_DRAW_MW_BY_VARIANT[extractorVariant] ?? 0;
    const electricPowerMw = perExtractorElectricMw * extractorCount;
    totalMachines += extractorCount;
    totalElectricPowerMw += electricPowerMw;

    rawResources.push({
      itemId,
      ratePerSec,
      isFluid,
      extractorVariant,
      extractorCount,
      beltLanes: isFluid ? 0 : Math.ceil(ratePerSec / beltCapacityPerSec - 1e-9),
      electricPowerMw,
    });
  }
  rawResources.sort((a, b) => b.ratePerSec - a.ratePerSec);

  return {
    targets: [...targets],
    nodes,
    rawResources,
    totalMachines,
    totalElectricPowerMw,
    totalBurnerPowerMw,
    beltTier,
    beltCapacityPerSec,
    unresolvedItems: Array.from(unresolvedSet).sort(),
  };
}

// ---------------------------------------------------------------------------
// Live Factory Bottleneck Auditor
// ---------------------------------------------------------------------------

export type FactoryBottleneckKind =
  | 'power_brownout'
  | 'power_headroom_low'
  | 'unpowered_machines'
  | 'starved_fuel'
  | 'missing_producer'
  | 'under_provisioned_stage';

export type FactoryBottleneckSeverity = 'critical' | 'warning' | 'info';

export interface FactoryBottleneckFinding {
  kind: FactoryBottleneckKind;
  severity: FactoryBottleneckSeverity;
  summary: string;
  recommendation: string;
  recipeId?: CapytorioRecipeId;
  itemId?: CapytorioItemId;
  requiredCount?: number;
  actualCount?: number;
  sampleTiles?: Array<{ gx: number; gz: number }>;
}

export interface FactoryBottleneckAudit {
  dag: ProductionDagPlan;
  findings: FactoryBottleneckFinding[];
  totalPlacedMachines: number;
  unpoweredMachineCount: number;
  starvedBurnerCount: number;
  powerSatisfaction01: number;
}

const SEVERITY_RANK: Readonly<Record<FactoryBottleneckSeverity, number>> = {
  critical: 0,
  warning: 1,
  info: 2,
};

/**
 * Audits a live `CapytorioFactoryEngine` factory against one or more desired production targets,
 * returning prioritized actionable bottlenecks (brownouts, unpowered machines, empty burners,
 * missing production lines, and under-provisioned crafting stages) so the Tutorial Agent can
 * explain and fix real player factories.
 */
export function auditFactoryBottlenecks(
  engine: CapytorioFactoryEngine,
  targets: readonly ProductionTarget[],
  options: ProductionDagSolverOptions = {}
): FactoryBottleneckAudit {
  const dag = solveProductionDag(targets, options);
  const findings: FactoryBottleneckFinding[] = [];

  const unpoweredTiles: Array<{ gx: number; gz: number }> = [];
  const starvedBurnerTiles: Array<{ gx: number; gz: number }> = [];
  const placedCountByRecipe = new Map<CapytorioRecipeId, number>();

  let totalPlacedMachines = 0;

  for (const m of engine.machines.values()) {
    totalPlacedMachines++;
    const variant = getMachineVariant(m);

    if (doesCapytorioMachineRequireElectricPower(m)) {
      const sat = m.powerSatisfaction01 ?? 0;
      if (!m.powerNetworkId || sat < 0.5) {
        unpoweredTiles.push({ gx: m.gx, gz: m.gz });
      }
    }

    const burnerMw = CAPYTORIO_BURNER_POWER_MW[variant] ?? 0;
    if (burnerMw > 0) {
      const hasFuelInBuffer =
        (m.inputBuffer.coal ?? 0) > 0 ||
        (m.inputBuffer.wood ?? 0) > 0 ||
        (m.inputBuffer.solid_fuel ?? 0) > 0 ||
        (m.inputBuffer.rocket_fuel ?? 0) > 0 ||
        (m.inputBuffer.nuclear_fuel ?? 0) > 0;
      if (m.fuelTimer <= 0.01 && !hasFuelInBuffer) {
        starvedBurnerTiles.push({ gx: m.gx, gz: m.gz });
      }
    }

    if (m.recipeId) {
      placedCountByRecipe.set(m.recipeId, (placedCountByRecipe.get(m.recipeId) ?? 0) + 1);
    } else if (m.type === 'furnace') {
      // Furnaces auto-select smelting recipes from their input or output buffers
      const inferred = inferFurnaceRecipe(m);
      if (inferred) {
        placedCountByRecipe.set(inferred, (placedCountByRecipe.get(inferred) ?? 0) + 1);
      }
    }
  }

  const netSnap = engine.getElectricNetworkSnapshot(1);
  const powerSatisfaction01 = netSnap ? netSnap.satisfaction01 : 1;

  if (netSnap && netSnap.totalDemandMw > 0.01) {
    if (netSnap.satisfaction01 < 0.95) {
      findings.push({
        kind: 'power_brownout',
        severity: 'critical',
        summary: `Main electric grid is browning out at ${Math.round(netSnap.satisfaction01 * 100)}% satisfaction (${netSnap.totalSupplyMw.toFixed(2)} MW supply vs ${netSnap.totalDemandMw.toFixed(2)} MW demand).`,
        recommendation:
          'Expand your Coal Power Plant (Boilers + Steam engines), Solar/Accumulators, or Nuclear Reactor loop before adding more consumers.',
      });
    } else if (netSnap.maxCapacityMw > 0 && netSnap.totalDemandMw / netSnap.maxCapacityMw > 0.85) {
      findings.push({
        kind: 'power_headroom_low',
        severity: 'warning',
        summary: `Electric grid load is at ${Math.round((netSnap.totalDemandMw / netSnap.maxCapacityMw) * 100)}% of maximum capacity (${netSnap.totalDemandMw.toFixed(2)} / ${netSnap.maxCapacityMw.toFixed(2)} MW).`,
        recommendation:
          'Add additional generation capacity now so expanding downstream stages will not trigger a brownout.',
      });
    }
  }

  if (unpoweredTiles.length > 0) {
    findings.push({
      kind: 'unpowered_machines',
      severity: 'critical',
      summary: `${unpoweredTiles.length} electric machine${unpoweredTiles.length === 1 ? '' : 's'} lack electric pole coverage or sufficient grid power.`,
      recommendation:
        'Connect the unpowered area to the Main Grid with Small, Medium, or Big electric poles (or a Substation).',
      actualCount: unpoweredTiles.length,
      sampleTiles: unpoweredTiles.slice(0, 6),
    });
  }

  if (starvedBurnerTiles.length > 0) {
    findings.push({
      kind: 'starved_fuel',
      severity: 'warning',
      summary: `${starvedBurnerTiles.length} burner machine${starvedBurnerTiles.length === 1 ? '' : 's'} have run out of chemical fuel.`,
      recommendation:
        'Belt Coal or Solid fuel to burner drills, furnaces, and boilers with Burner inserters so fuel feeds automatically.',
      actualCount: starvedBurnerTiles.length,
      sampleTiles: starvedBurnerTiles.slice(0, 6),
    });
  }

  for (let i = 0; i < dag.nodes.length; i++) {
    const node = dag.nodes[i];
    const actual = placedCountByRecipe.get(node.recipeId) ?? 0;
    if (actual === 0) {
      findings.push({
        kind: 'missing_producer',
        severity: 'critical',
        summary: `No machines are producing ${node.outputItemId} (${node.recipeId}); target needs ${node.machineCount}x ${node.machineVariant}.`,
        recommendation: `Build ${node.machineCount}x ${node.machineVariant} set to ${node.recipeId} (${node.outputRatePerSec.toFixed(2)}/s).`,
        recipeId: node.recipeId,
        itemId: node.outputItemId,
        requiredCount: node.machineCount,
        actualCount: 0,
      });
    } else if (actual < node.machineCount) {
      findings.push({
        kind: 'under_provisioned_stage',
        severity: 'warning',
        summary: `${node.outputItemId} (${node.recipeId}) has ${actual}/${node.machineCount} machines needed for ${node.outputRatePerSec.toFixed(2)}/s.`,
        recommendation: `Expand ${node.recipeId} by +${node.machineCount - actual}x ${node.machineVariant} to remove this throughput bottleneck.`,
        recipeId: node.recipeId,
        itemId: node.outputItemId,
        requiredCount: node.machineCount,
        actualCount: actual,
      });
    }
  }

  findings.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

  return {
    dag,
    findings,
    totalPlacedMachines,
    unpoweredMachineCount: unpoweredTiles.length,
    starvedBurnerCount: starvedBurnerTiles.length,
    powerSatisfaction01,
  };
}

function inferFurnaceRecipe(m: CapytorioMachine): CapytorioRecipeId | null {
  if ((m.inputBuffer.iron_ore ?? 0) > 0 || (m.outputBuffer.iron_plate ?? 0) > 0) {
    return 'iron_plate';
  }
  if ((m.inputBuffer.copper_ore ?? 0) > 0 || (m.outputBuffer.copper_plate ?? 0) > 0) {
    return 'copper_plate';
  }
  if ((m.inputBuffer.stone ?? 0) > 0 || (m.outputBuffer.stone_brick ?? 0) > 0) {
    return 'stone_brick';
  }
  if ((m.inputBuffer.iron_plate ?? 0) > 0 || (m.outputBuffer.steel_plate ?? 0) > 0) {
    return 'steel_plate';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Layout Affinity & Grouping Analyzer (for Parametric Bay & Spine Synthesis)
// ---------------------------------------------------------------------------

export interface DagLayoutAffinityEdge {
  producerRecipeId: CapytorioRecipeId;
  consumerRecipeId: CapytorioRecipeId;
  itemId: CapytorioItemId;
  ratePerSec: number;
  isFluid: boolean;
  /** True when solid stream rate fits within a single belt half-lane (<= 50% belt capacity). */
  canShareHalfBelt: boolean;
}

export interface DagDirectInsertionPair {
  producerRecipeId: CapytorioRecipeId;
  consumerRecipeId: CapytorioRecipeId;
  itemId: CapytorioItemId;
  /** Reduced small-integer ratio of producer machines per tileable block (e.g. 3 for copper_cable). */
  producerPerTile: number;
  /** Reduced small-integer ratio of consumer machines per tileable block (e.g. 2 for electronic_circuit). */
  consumerPerTile: number;
  /** Number of tileable ratio blocks needed to satisfy the DAG machine counts. */
  tileCount: number;
}

export interface DagSharedInputPair {
  recipeA: CapytorioRecipeId;
  recipeB: CapytorioRecipeId;
  sharedSolidInputs: CapytorioItemId[];
}

export interface DagLayoutAffinities {
  edges: DagLayoutAffinityEdge[];
  directInsertionPairs: DagDirectInsertionPair[];
  sharedInputPairs: DagSharedInputPair[];
  /** Per-recipe map of solid input itemIds that fit within half a belt (<= 50% belt capacity). */
  halfBeltEligibleInputsByRecipe: Map<CapytorioRecipeId, Set<CapytorioItemId>>;
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

/**
 * Known high-volume / compact direct-insertion intermediate items that strongly benefit from
 * direct machine-to-machine inserter handoff instead of belting (Factorio best practice).
 */
const DIRECT_INSERTION_PREFERRED_ITEMS: ReadonlySet<string> = new Set([
  'copper_cable',
  'iron_stick',
  'firearm_magazine',
  'pipe',
]);

/**
 * Analyzes a solved `ProductionDagPlan` to extract spatial layout affinities:
 * - Producer -> Consumer dependency edges (for proximity-driven dual-sided corridor placement)
 * - Direct-insertion ratio pairs (e.g. 3:2 copper_cable -> electronic_circuit, 1:1 iron_stick -> rail)
 * - Paired shared-input recipes (e.g. transport_belt + inserter sharing iron_plate + iron_gear_wheel)
 * - Half-belt lane-sharing eligibility (<= 50% belt capacity per solid input)
 */
export function analyzeDagLayoutAffinities(plan: ProductionDagPlan): DagLayoutAffinities {
  const halfBeltCap = Math.max(1, plan.beltCapacityPerSec * 0.5);
  const producerByItem = new Map<CapytorioItemId, ProductionDagNode>();
  const nodeByRecipe = new Map<CapytorioRecipeId, ProductionDagNode>();

  for (let i = 0; i < plan.nodes.length; i++) {
    const node = plan.nodes[i];
    nodeByRecipe.set(node.recipeId, node);
    for (let j = 0; j < node.outputs.length; j++) {
      const out = node.outputs[j];
      if (!producerByItem.has(out.itemId)) {
        producerByItem.set(out.itemId, node);
      }
    }
  }

  const edges: DagLayoutAffinityEdge[] = [];
  const consumersByProducer = new Map<CapytorioRecipeId, DagLayoutAffinityEdge[]>();
  const halfBeltEligibleInputsByRecipe = new Map<CapytorioRecipeId, Set<CapytorioItemId>>();

  for (let i = 0; i < plan.nodes.length; i++) {
    const consumer = plan.nodes[i];
    const halfSet = new Set<CapytorioItemId>();
    halfBeltEligibleInputsByRecipe.set(consumer.recipeId, halfSet);

    for (let j = 0; j < consumer.inputs.length; j++) {
      const inp = consumer.inputs[j];
      const canShareHalfBelt = !inp.isFluid && inp.ratePerSec <= halfBeltCap + 1e-6;
      if (canShareHalfBelt) {
        halfSet.add(inp.itemId);
      }
      const producer = producerByItem.get(inp.itemId);
      if (!producer || producer.recipeId === consumer.recipeId) continue;

      const edge: DagLayoutAffinityEdge = {
        producerRecipeId: producer.recipeId,
        consumerRecipeId: consumer.recipeId,
        itemId: inp.itemId,
        ratePerSec: inp.ratePerSec,
        isFluid: inp.isFluid,
        canShareHalfBelt,
      };
      edges.push(edge);
      const list = consumersByProducer.get(producer.recipeId);
      if (list) list.push(edge);
      else consumersByProducer.set(producer.recipeId, [edge]);
    }
  }

  // Detect direct-insertion pairs: single solid consumer, preferred high-volume/compact item,
  // both assembler-sized (3x3), and a clean small integer ratio (e.g. 3:2, 2:1, 1:1).
  const directInsertionPairs: DagDirectInsertionPair[] = [];
  const pairedRecipeIds = new Set<CapytorioRecipeId>();

  for (const [producerRecipeId, outEdges] of consumersByProducer.entries()) {
    if (outEdges.length !== 1) continue;
    const edge = outEdges[0];
    if (edge.isFluid) continue;
    if (!DIRECT_INSERTION_PREFERRED_ITEMS.has(edge.itemId)) continue;

    const prod = nodeByRecipe.get(producerRecipeId);
    const cons = nodeByRecipe.get(edge.consumerRecipeId);
    if (!prod || !cons) continue;
    if (prod.station !== 'assembler' || cons.station !== 'assembler') continue;
    if (pairedRecipeIds.has(prod.recipeId) || pairedRecipeIds.has(cons.recipeId)) continue;

    // Only direct-insert pure solid single-input producers so top row stays compact & tileable
    const prodSolidInputs = prod.inputs.filter((i) => !i.isFluid);
    const prodFluidInputs = prod.inputs.filter((i) => i.isFluid);
    if (prodFluidInputs.length > 0 || prodSolidInputs.length !== 1) continue;

    // Derive canonical small-integer ratio from exactMachines (e.g. 3:2 for copper_cable -> electronic_circuit)
    let pTile = 1;
    let cTile = 1;
    const ratio = prod.exactMachines / Math.max(1e-6, cons.exactMachines);
    if (Math.abs(ratio - 1.5) <= 0.12) {
      pTile = 3;
      cTile = 2;
    } else if (Math.abs(ratio - 2.0) <= 0.15) {
      pTile = 2;
      cTile = 1;
    } else if (Math.abs(ratio - 1.0) <= 0.15) {
      pTile = 1;
      cTile = 1;
    } else if (Math.abs(ratio - 0.5) <= 0.12) {
      pTile = 1;
      cTile = 2;
    } else {
      const g = gcdInt(prod.machineCount, cons.machineCount);
      const rp = Math.max(1, Math.round(prod.machineCount / g));
      const rc = Math.max(1, Math.round(cons.machineCount / g));
      if (rp <= 3 && rc <= 2) {
        pTile = rp;
        cTile = rc;
      } else {
        continue;
      }
    }

    const tileCount = Math.max(
      1,
      Math.ceil(prod.machineCount / pTile),
      Math.ceil(cons.machineCount / cTile)
    );
    directInsertionPairs.push({
      producerRecipeId: prod.recipeId,
      consumerRecipeId: cons.recipeId,
      itemId: edge.itemId,
      producerPerTile: pTile,
      consumerPerTile: cTile,
      tileCount,
    });
    pairedRecipeIds.add(prod.recipeId);
    pairedRecipeIds.add(cons.recipeId);
  }

  // Detect paired shared-input assembler recipes (2+ shared solid inputs, neither already direct-inserted
  // and neither a science pack or fluid recipe — e.g. transport_belt + inserter sharing iron_plate + iron_gear_wheel).
  const sharedInputPairs: DagSharedInputPair[] = [];
  const candidates = plan.nodes.filter((n) => {
    if (pairedRecipeIds.has(n.recipeId)) return false;
    if (n.station !== 'assembler') return false;
    if (n.outputItemId.endsWith('_science_pack')) return false;
    if (n.inputs.some((i) => i.isFluid) || n.outputs.some((o) => o.isFluid)) return false;
    const solidCount = n.inputs.length;
    return solidCount >= 2 && solidCount <= 3;
  });

  const usedInSharedPair = new Set<CapytorioRecipeId>();
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    if (usedInSharedPair.has(a.recipeId)) continue;
    const aSet = new Set(a.inputs.map((x) => x.itemId));

    let bestB: ProductionDagNode | null = null;
    let bestShared: CapytorioItemId[] = [];
    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j];
      if (usedInSharedPair.has(b.recipeId)) continue;
      // Avoid pairing a direct producer with its own consumer
      const isDirectLink = edges.some(
        (e) =>
          (e.producerRecipeId === a.recipeId && e.consumerRecipeId === b.recipeId) ||
          (e.producerRecipeId === b.recipeId && e.consumerRecipeId === a.recipeId)
      );
      if (isDirectLink) continue;

      const shared = b.inputs.map((x) => x.itemId).filter((id) => aSet.has(id));
      if (shared.length >= 2 && shared.length > bestShared.length) {
        bestShared = shared;
        bestB = b;
      }
    }

    if (bestB && bestShared.length >= 2) {
      sharedInputPairs.push({
        recipeA: a.recipeId,
        recipeB: bestB.recipeId,
        sharedSolidInputs: bestShared,
      });
      usedInSharedPair.add(a.recipeId);
      usedInSharedPair.add(bestB.recipeId);
    }
  }

  return {
    edges,
    directInsertionPairs,
    sharedInputPairs,
    halfBeltEligibleInputsByRecipe,
  };
}

