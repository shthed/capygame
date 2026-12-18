// Live Factory Inspection, Power Headroom & Lab Port Detection for the Science Tutorial
// Extracted from CapytorioTutorialSciencePlanner.ts to keep spatial routing separate from live audits.
// Routed to `feature-capytorio-tutorial-science` via Vite prefix match.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_LANDING_PAD_POWER_MW,
  getCapytorioFootprint,
  getCapytorioSmeltSpec,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioTechId,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { sampleCapytorioBaseResource } from '../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import { solveProductionDag } from './CapytorioRecipeDagSolver';
import {
  inferStaticBeltItemTopology,
  tileKey,
  type GridCoord,
} from './CapytorioTutorialSpatialCore';
import type { ResolvedStampPort } from './CapytorioTutorialStampEngine';

export const MILITARY_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'stone_wall',
  'military',
  'steel_processing',
  'military_2',
  'military_science_pack',
] as const;

export const BLUE_OIL_GATHERING_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'automation_2',
  'engine',
  'fluid_handling',
  'oil_gathering',
] as const;

export const BLUE_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'oil_processing',
  'sulfur_processing',
  'plastics',
  'advanced_circuit',
  'chemical_science_pack',
] as const;

export const PURPLE_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'railway',
  'advanced_material_processing_2',
  'productivity_module',
  'production_science_pack',
] as const;

export const YELLOW_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'advanced_oil_processing',
  'lubricant',
  'battery',
  'electric_engine',
  'robotics',
  'processing_unit',
  'low_density_structure',
  'utility_science_pack',
] as const;

export const SPACE_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'rocket_fuel',
  'rocket_silo',
] as const;

export const SCIENCE_LAB_TARGET_COUNT = 4;

export interface ScienceFactoryReadiness {
  hasIronPlates: boolean;
  hasCopperPlates: boolean;
  hasStoneBricks: boolean;
  hasGears: boolean;
  hasBelts: boolean;
  hasInserters: boolean;
  hasCoalSupply: boolean;
  starterReady: boolean;
  existingLabCount: number;
  existingRedAssemblerCount: number;
  existingGreenAssemblerCount: number;
  existingMilitaryAssemblerCount: number;
  existingBlueAssemblerCount: number;
  existingPurpleAssemblerCount?: number;
  existingYellowAssemblerCount?: number;
  existingRocketSiloCount?: number;
  existingCargoLandingPadCount?: number;
  existingPumpjackCount: number;
  existingRefineryCount: number;
  missingMilitaryTechs: CapytorioTechId[];
  militaryTechReady: boolean;
  missingOilGatheringTechs: CapytorioTechId[];
  oilGatheringTechReady: boolean;
  oilProcessingUnlocked: boolean;
  missingBlueScienceTechs: CapytorioTechId[];
  blueScienceTechReady: boolean;
  missingPurpleScienceTechs?: CapytorioTechId[];
  purpleScienceTechReady?: boolean;
  missingYellowScienceTechs?: CapytorioTechId[];
  yellowScienceTechReady?: boolean;
  missingSpaceScienceTechs?: CapytorioTechId[];
  spaceScienceTechReady?: boolean;
  factoryCenter: GridCoord;
}

export interface SciencePowerHeadroomAudit {
  needsPowerExpansion: boolean;
  satisfaction01: number;
  maxCapacityMw: number;
  totalDemandMw: number;
  headroomMw: number;
  utilization01: number;
  reason: string;
}

export function getMachineFootprintRect(m: CapytorioMachine): { gx: number; gz: number; w: number; h: number } {
  const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
  return {
    gx: m.gx,
    gz: m.gz,
    w: fp.width,
    h: fp.height,
  };
}

export function doesMachineProduceItem(engine: CapytorioFactoryEngine, m: CapytorioMachine, itemId: CapytorioItemId): boolean {
  if (m.type === 'assembler' && m.recipeId === itemId) return true;
  if (m.type === 'drill') {
    const fp = getMachineFootprintRect(m);
    for (let dx = 0; dx < fp.w; dx++) {
      for (let dz = 0; dz < fp.h; dz++) {
        const res = sampleCapytorioBaseResource(fp.gx + dx, fp.gz + dz);
        if (res?.resource === itemId) return true;
      }
    }
    if ((m.outputBuffer[itemId] ?? 0) > 0) return true;
  }
  if (m.type === 'furnace') {
    if ((m.outputBuffer[itemId] ?? 0) > 0) return true;
    const staticOut = inferStaticBeltItemTopology(engine).furnaceOutputByKey.get(tileKey(m.gx, m.gz));
    if (staticOut) return staticOut === itemId;
    // If the furnace already outputs a different item, it is definitively smelting that item, not itemId
    for (const k in m.outputBuffer) {
      if (k !== itemId && (m.outputBuffer[k as CapytorioItemId] ?? 0) > 0) return false;
    }
    let hasOtherSmeltInput = false;
    for (const k in m.inputBuffer) {
      if ((m.inputBuffer[k as CapytorioItemId] ?? 0) <= 0) continue;
      const spec = getCapytorioSmeltSpec(k as CapytorioItemId);
      if (spec) {
        if (spec.result === itemId) return true;
        hasOtherSmeltInput = true;
      }
    }
    if (hasOtherSmeltInput) return false;
    // Also detect furnace fed by an inserter that actually deposits ore/plates smelting to itemId INTO this furnace
    const fp = getMachineFootprintRect(m);
    for (let dx = -2; dx <= fp.w + 1; dx++) {
      for (let dz = -2; dz <= fp.h + 1; dz++) {
        if (dx >= 0 && dx < fp.w && dz >= 0 && dz < fp.h) continue;
        const nb = engine.getMachineAt(fp.gx + dx, fp.gz + dz);
        if (!nb || nb.type !== 'inserter') continue;
        const reach = nb.variantItemId === 'long_handed_inserter' ? 2 : 1;
        const dropGx = nb.gx + CAPYTORIO_DIR_DX[nb.dir] * reach;
        const dropGz = nb.gz + CAPYTORIO_DIR_DZ[nb.dir] * reach;
        if (dropGx < fp.gx || dropGx >= fp.gx + fp.w || dropGz < fp.gz || dropGz >= fp.gz + fp.h) {
          continue;
        }
        const srcGx = nb.gx - CAPYTORIO_DIR_DX[nb.dir] * reach;
        const srcGz = nb.gz - CAPYTORIO_DIR_DZ[nb.dir] * reach;
        const srcM = engine.getMachineAt(srcGx, srcGz);
        if (!srcM) continue;
        if (srcM.type === 'belt' || srcM.type === 'tunnel' || srcM.type === 'splitter') {
          for (let bi = 0; bi < srcM.beltItems.length; bi++) {
            const spec = getCapytorioSmeltSpec(srcM.beltItems[bi].item);
            if (spec && spec.result === itemId) return true;
          }
        }
      }
    }
  }
  if (isCapytorioStorageChest(m)) {
    if ((m.outputBuffer[itemId] ?? 0) > 0) return true;
    const staticTopo = inferStaticBeltItemTopology(engine);
    // Check if an adjacent inserter deposits from a producer of itemId into this chest
    for (let dir = 0; dir < 4; dir++) {
      const ix = m.gx - CAPYTORIO_DIR_DX[dir];
      const iz = m.gz - CAPYTORIO_DIR_DZ[dir];
      const ins = engine.getMachineAt(ix, iz);
      if (!ins || ins.type !== 'inserter' || ins.dir !== dir) continue;
      const sx = ix - CAPYTORIO_DIR_DX[dir];
      const sz = iz - CAPYTORIO_DIR_DZ[dir];
      const srcM = engine.getMachineAt(sx, sz);
      if (!srcM) continue;
      if (srcM.type === 'assembler' && srcM.recipeId === itemId) return true;
      if (srcM.type === 'furnace') {
        if ((srcM.outputBuffer[itemId] ?? 0) > 0) return true;
        if (staticTopo.furnaceOutputByKey.get(tileKey(srcM.gx, srcM.gz)) === itemId) return true;
        for (const k in srcM.inputBuffer) {
          if ((srcM.inputBuffer[k as CapytorioItemId] ?? 0) <= 0) continue;
          const spec = getCapytorioSmeltSpec(k as CapytorioItemId);
          if (spec && spec.result === itemId) return true;
        }
      }
      if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
        for (let bi = 0; bi < srcM.beltItems.length; bi++) {
          if (srcM.beltItems[bi].item === itemId) return true;
        }
        const inf = staticTopo.beltItemsByTile.get(tileKey(sx, sz));
        if (inf && inf.size === 1 && inf.has(itemId)) return true;
      }
    }
  }
  return false;
}

export function inspectScienceFactoryReadiness(engine: CapytorioFactoryEngine): ScienceFactoryReadiness {
  const machines = Array.from(engine.machines.values());
  let hasIronPlates = false;
  let hasCopperPlates = false;
  let hasStoneBricks = false;
  let hasGears = false;
  let hasBelts = false;
  let hasInserters = false;
  let hasCoalSupply = false;
  let existingLabCount = 0;
  let existingRedAssemblerCount = 0;
  let existingGreenAssemblerCount = 0;
  let existingMilitaryAssemblerCount = 0;
  let existingBlueAssemblerCount = 0;
  let existingPurpleAssemblerCount = 0;
  let existingYellowAssemblerCount = 0;
  let existingRocketSiloCount = 0;
  let existingCargoLandingPadCount = 0;
  let existingPumpjackCount = 0;
  let existingRefineryCount = 0;

  let sumX = 0;
  let sumZ = 0;
  let countCenter = 0;

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
      existingLabCount++;
    }
    if (m.variantItemId === 'rocket_silo') existingRocketSiloCount++;
    if (m.variantItemId === 'cargo_landing_pad') existingCargoLandingPadCount++;
    if (m.type === 'assembler') {
      if (m.variantItemId === 'oil_refinery') existingRefineryCount++;
      if (m.recipeId === 'automation_science_pack') existingRedAssemblerCount++;
      if (m.recipeId === 'logistic_science_pack') existingGreenAssemblerCount++;
      if (m.recipeId === 'military_science_pack') existingMilitaryAssemblerCount++;
      if (m.recipeId === 'chemical_science_pack') existingBlueAssemblerCount++;
      if (m.recipeId === 'production_science_pack') existingPurpleAssemblerCount++;
      if (m.recipeId === 'utility_science_pack') existingYellowAssemblerCount++;
      if (m.recipeId === 'iron_gear_wheel') hasGears = true;
      if (m.recipeId === 'transport_belt') hasBelts = true;
      if (m.recipeId === 'inserter') hasInserters = true;
      sumX += m.gx;
      sumZ += m.gz;
      countCenter++;
    }
    if (m.type === 'furnace') {
      if (doesMachineProduceItem(engine, m, 'iron_plate')) hasIronPlates = true;
      if (doesMachineProduceItem(engine, m, 'copper_plate')) hasCopperPlates = true;
      if (doesMachineProduceItem(engine, m, 'stone_brick')) hasStoneBricks = true;
      sumX += m.gx;
      sumZ += m.gz;
      countCenter++;
    }
    if (isCapytorioStorageChest(m)) {
      if (doesMachineProduceItem(engine, m, 'iron_plate')) hasIronPlates = true;
      if (doesMachineProduceItem(engine, m, 'copper_plate')) hasCopperPlates = true;
      if (doesMachineProduceItem(engine, m, 'stone_brick')) hasStoneBricks = true;
      if (doesMachineProduceItem(engine, m, 'iron_gear_wheel')) hasGears = true;
      if (doesMachineProduceItem(engine, m, 'transport_belt')) hasBelts = true;
      if (doesMachineProduceItem(engine, m, 'inserter')) hasInserters = true;
      if (doesMachineProduceItem(engine, m, 'coal')) hasCoalSupply = true;
    }
    if (m.type === 'drill') {
      if (m.variantItemId === 'pumpjack') existingPumpjackCount++;
      if (doesMachineProduceItem(engine, m, 'coal')) {
        hasCoalSupply = true;
      }
    }
  }

  // Also allow checking items flowing on belts if furnaces were momentarily empty
  if (!hasIronPlates || !hasCopperPlates || !hasStoneBricks) {
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.type !== 'belt' && m.type !== 'splitter' && m.type !== 'tunnel') continue;
      for (let j = 0; j < m.beltItems.length; j++) {
        const it = m.beltItems[j].item;
        if (it === 'iron_plate') hasIronPlates = true;
        if (it === 'copper_plate') hasCopperPlates = true;
        if (it === 'stone_brick') hasStoneBricks = true;
      }
    }
  }

  const unlockedSet = new Set(engine.getUiSnapshot().unlockedTechs);
  const missingMilitaryTechs: CapytorioTechId[] = [];
  for (let i = 0; i < MILITARY_SCIENCE_PREREQ_TECHS.length; i++) {
    const tid = MILITARY_SCIENCE_PREREQ_TECHS[i];
    if (!unlockedSet.has(tid)) {
      missingMilitaryTechs.push(tid);
    }
  }

  const militaryTechReady =
    engine.isRecipeUnlocked('military_science_pack') &&
    engine.isRecipeUnlocked('piercing_rounds_magazine') &&
    engine.isRecipeUnlocked('grenade') &&
    engine.isRecipeUnlocked('stone_wall') &&
    engine.isRecipeUnlocked('steel_plate');

  const missingOilGatheringTechs: CapytorioTechId[] = [];
  for (let i = 0; i < BLUE_OIL_GATHERING_PREREQ_TECHS.length; i++) {
    const tid = BLUE_OIL_GATHERING_PREREQ_TECHS[i];
    if (!unlockedSet.has(tid)) {
      missingOilGatheringTechs.push(tid);
    }
  }

  const oilGatheringTechReady =
    unlockedSet.has('oil_gathering') && engine.isRecipeUnlocked('pumpjack');
  const oilProcessingUnlocked =
    unlockedSet.has('oil_processing') && engine.isRecipeUnlocked('oil_refinery');

  const missingBlueScienceTechs: CapytorioTechId[] = [];
  for (let i = 0; i < BLUE_SCIENCE_PREREQ_TECHS.length; i++) {
    const tid = BLUE_SCIENCE_PREREQ_TECHS[i];
    if (!unlockedSet.has(tid)) {
      missingBlueScienceTechs.push(tid);
    }
  }

  const blueScienceTechReady =
    oilProcessingUnlocked &&
    engine.isRecipeUnlocked('chemical_plant') &&
    engine.isRecipeUnlocked('basic_oil_processing') &&
    engine.isRecipeUnlocked('sulfur') &&
    engine.isRecipeUnlocked('plastic_bar') &&
    engine.isRecipeUnlocked('advanced_circuit') &&
    engine.isRecipeUnlocked('engine_unit') &&
    engine.isRecipeUnlocked('chemical_science_pack');

  const missingPurpleScienceTechs = PURPLE_SCIENCE_PREREQ_TECHS.filter((tid) => !unlockedSet.has(tid));
  const purpleScienceTechReady =
    engine.isRecipeUnlocked('production_science_pack') &&
    engine.isRecipeUnlocked('rail') &&
    engine.isRecipeUnlocked('electric_furnace') &&
    engine.isRecipeUnlocked('productivity_module');

  const missingYellowScienceTechs = YELLOW_SCIENCE_PREREQ_TECHS.filter((tid) => !unlockedSet.has(tid));
  const yellowScienceTechReady =
    engine.isRecipeUnlocked('utility_science_pack') &&
    engine.isRecipeUnlocked('processing_unit') &&
    engine.isRecipeUnlocked('low_density_structure') &&
    engine.isRecipeUnlocked('bee_frame') &&
    engine.isRecipeUnlocked('electric_engine_unit') &&
    engine.isRecipeUnlocked('battery') &&
    engine.isRecipeUnlocked('lubricant') &&
    engine.isRecipeUnlocked('sulfuric_acid');

  const missingSpaceScienceTechs = SPACE_SCIENCE_PREREQ_TECHS.filter((tid) => !unlockedSet.has(tid));
  const spaceScienceTechReady =
    engine.isRecipeUnlocked('rocket_silo') &&
    engine.isRecipeUnlocked('rocket_fuel') &&
    engine.isRecipeUnlocked('cargo_landing_pad');

  const factoryCenter: GridCoord =
    countCenter > 0
      ? { gx: Math.round(sumX / countCenter), gz: Math.round(sumZ / countCenter) }
      : { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ };

  return {
    hasIronPlates,
    hasCopperPlates,
    hasStoneBricks,
    hasGears,
    hasBelts,
    hasInserters,
    hasCoalSupply,
    starterReady:
      hasIronPlates &&
      hasCopperPlates &&
      hasStoneBricks &&
      hasGears &&
      hasBelts &&
      hasInserters,
    existingLabCount,
    existingRedAssemblerCount,
    existingGreenAssemblerCount,
    existingMilitaryAssemblerCount,
    existingBlueAssemblerCount,
    existingPurpleAssemblerCount,
    existingYellowAssemblerCount,
    existingRocketSiloCount,
    existingCargoLandingPadCount,
    existingPumpjackCount,
    existingRefineryCount,
    missingMilitaryTechs,
    militaryTechReady,
    missingOilGatheringTechs,
    oilGatheringTechReady,
    oilProcessingUnlocked,
    missingBlueScienceTechs,
    blueScienceTechReady,
    missingPurpleScienceTechs,
    purpleScienceTechReady,
    missingYellowScienceTechs,
    yellowScienceTechReady,
    missingSpaceScienceTechs,
    spaceScienceTechReady,
    factoryCenter,
  };
}

export function computeScienceTargetRates(): {
  red: number;
  green: number;
  military: number;
  blue: number;
} {
  const redDag = solveProductionDag(
    [{ itemId: 'automation_science_pack', ratePerSec: 1.8 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const greenDag = solveProductionDag(
    [{ itemId: 'logistic_science_pack', ratePerSec: 1.8 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const milDag = solveProductionDag(
    [{ itemId: 'military_science_pack', ratePerSec: 0.2 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const blueDag = solveProductionDag(
    [{ itemId: 'chemical_science_pack', ratePerSec: 0.083 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  return {
    red: Math.round((redDag.targets[0]?.ratePerSec ?? 1.8) * 60),
    green: Math.round((greenDag.targets[0]?.ratePerSec ?? 1.8) * 60),
    military: Math.round((milDag.targets[0]?.ratePerSec ?? 0.2) * 60),
    blue: Math.round((blueDag.targets[0]?.ratePerSec ?? 0.083) * 60),
  };
}

/**
 * Evaluates live main-grid electric capacity against `projectedAddedMw` so Science can lazily
 * invoke Coal Power bootstrap or in-place Boiler doubling whenever power headroom is tight.
 */
export function evaluateSciencePowerHeadroom(
  engine: CapytorioFactoryEngine,
  projectedAddedMw: number = 1.6,
  excludeDockedUfoMw: boolean = false
): SciencePowerHeadroomAudit {
  const net = engine.getElectricNetworkSnapshot(1);
  if (!net) {
    return {
      needsPowerExpansion: true,
      satisfaction01: 0,
      maxCapacityMw: 0,
      totalDemandMw: 0,
      headroomMw: 0,
      utilization01: 1,
      reason: 'No active main electric network detected; bootstrapping Coal Power first.',
    };
  }
  const ufoBonusMw =
    excludeDockedUfoMw && engine.ufoDockedOnLandingPad ? CAPYTORIO_LANDING_PAD_POWER_MW : 0;
  const effectiveCapacityMw = Math.max(0, net.maxCapacityMw - ufoBonusMw);
  const headroomMw = Math.max(0, effectiveCapacityMw - net.totalDemandMw);
  const utilization01 = effectiveCapacityMw > 1e-4 ? net.totalDemandMw / effectiveCapacityMw : 1;
  const requiredHeadroomMw = projectedAddedMw * 1.35;
  const needsPowerExpansion =
    net.satisfaction01 < 0.95 ||
    headroomMw < requiredHeadroomMw ||
    utilization01 > 0.78;
  const reason = !needsPowerExpansion
    ? `Electric grid healthy (${headroomMw.toFixed(1)} MW headroom at ${Math.round(utilization01 * 100)}% load).`
    : net.satisfaction01 < 0.95
      ? `Electric satisfaction dropped to ${Math.round(net.satisfaction01 * 100)}% — expanding Coal Power before continuing Science.`
      : ufoBonusMw > 0
        ? `Surface generator headroom (${headroomMw.toFixed(1)} MW excluding docked UFO) is below ${requiredHeadroomMw.toFixed(1)} MW — building self-sufficient ground power before launching off-world.`
        : `Electric headroom (${headroomMw.toFixed(1)} MW) is below ${requiredHeadroomMw.toFixed(1)} MW needed for the next Science stage — expanding Coal Power first.`;
  return {
    needsPowerExpansion,
    satisfaction01: net.satisfaction01,
    maxCapacityMw: effectiveCapacityMw,
    totalDemandMw: net.totalDemandMw,
    headroomMw,
    utilization01,
    reason,
  };
}

export interface DetectedLabArrayPorts {
  redPort: ResolvedStampPort | null;
  greenPort: ResolvedStampPort | null;
  militaryPort: ResolvedStampPort | null;
  bluePort: ResolvedStampPort | null;
  purpleYellowPort: ResolvedStampPort | null;
  flowDir: CapytorioDirection;
  southOutwardDir: CapytorioDirection | null;
}

/**
 * Orientation-agnostic detector for all 4 belt inputs (`red_in`, `green_in`, `military_in`, `blue_in`,
 * plus North Outer `purple_yellow_in` on 8-pack Lab arrays) across all 8 rotations/mirrors.
 */
export function detectLabArrayPortsFromEngine(
  engine: CapytorioFactoryEngine,
  labAnchors: readonly GridCoord[]
): DetectedLabArrayPorts {
  const empty: DetectedLabArrayPorts = {
    redPort: null,
    greenPort: null,
    militaryPort: null,
    bluePort: null,
    purpleYellowPort: null,
    flowDir: 1,
    southOutwardDir: null,
  };
  if (labAnchors.length === 0) return empty;

  const isLabTile = (gx: number, gz: number): boolean => {
    const m = engine.getMachineAt(gx, gz);
    return Boolean(m && m.type === 'lab');
  };

  const traceHead = (startBelt: CapytorioMachine): CapytorioMachine => {
    let head = startBelt;
    for (let step = 0; step < 32; step++) {
      const prevGx = head.gx - CAPYTORIO_DIR_DX[head.dir];
      const prevGz = head.gz - CAPYTORIO_DIR_DZ[head.dir];
      const prev = engine.getMachineAt(prevGx, prevGz);
      if (prev && prev.type === 'belt' && prev.dir === head.dir) {
        head = prev;
      } else {
        break;
      }
    }
    return head;
  };

  const hasExternalFeederAtHead = (head: CapytorioMachine): boolean => {
    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      const nx = head.gx - CAPYTORIO_DIR_DX[d];
      const nz = head.gz - CAPYTORIO_DIR_DZ[d];
      const nb = engine.getMachineAt(nx, nz);
      if (!nb) continue;
      if ((nb.type === 'belt' || nb.type === 'tunnel' || nb.type === 'splitter') && nb.dir === d) {
        return true;
      }
      if (nb.type === 'inserter' && nb.dir === d) {
        return true;
      }
    }
    return false;
  };

  const scanBeltPackFlags = (
    belt: CapytorioMachine
  ): { hasRed: boolean; hasGreen: boolean; hasMil: boolean; hasBlue: boolean } => {
    let hasRed = false;
    let hasGreen = false;
    let hasMil = false;
    let hasBlue = false;
    const visit = (b: CapytorioMachine): void => {
      for (let i = 0; i < b.beltItems.length; i++) {
        const it = b.beltItems[i]?.item;
        if (it === 'automation_science_pack') hasRed = true;
        else if (it === 'logistic_science_pack') hasGreen = true;
        else if (it === 'military_science_pack') hasMil = true;
        else if (it === 'chemical_science_pack') hasBlue = true;
      }
    };
    visit(belt);
    for (let step = -12; step <= 12; step++) {
      if (step === 0) continue;
      const probe = engine.getMachineAt(
        belt.gx + CAPYTORIO_DIR_DX[belt.dir] * step,
        belt.gz + CAPYTORIO_DIR_DZ[belt.dir] * step
      );
      if (probe && probe.type === 'belt' && probe.dir === belt.dir) {
        visit(probe);
      }
    }
    return { hasRed, hasGreen, hasMil, hasBlue };
  };

  // Group standard-inserter inner belts by their inserter facing direction (2 opposite sides of the Lab row)
  interface CorridorSide {
    inserterDir: CapytorioDirection; // points FROM belt INTO lab
    innerHead: CapytorioMachine;
    outerHead: CapytorioMachine | null;
    innerHasRedOrGreen: boolean;
    outerHasRedOrGreen: boolean;
    innerHasMilOrBlue: boolean;
    outerHasMilOrBlue: boolean;
    innerFedExternally: boolean;
    outerFedExternally: boolean;
    hasOuterLongInserter: boolean;
  }

  const sidesByDir = new Map<CapytorioDirection, CorridorSide>();

  for (const m of engine.machines.values()) {
    if (m.type !== 'inserter' || m.variantItemId === 'long_handed_inserter') continue;
    const dropGx = m.gx + CAPYTORIO_DIR_DX[m.dir];
    const dropGz = m.gz + CAPYTORIO_DIR_DZ[m.dir];
    if (!isLabTile(dropGx, dropGz)) continue;

    const pickGx = m.gx - CAPYTORIO_DIR_DX[m.dir];
    const pickGz = m.gz - CAPYTORIO_DIR_DZ[m.dir];
    const innerBelt = engine.getMachineAt(pickGx, pickGz);
    if (!innerBelt || innerBelt.type !== 'belt') continue;
    if (sidesByDir.has(m.dir)) continue;

    const innerHead = traceHead(innerBelt);
    const outerBeltGx = pickGx - CAPYTORIO_DIR_DX[m.dir];
    const outerBeltGz = pickGz - CAPYTORIO_DIR_DZ[m.dir];
    const outerProbe = engine.getMachineAt(outerBeltGx, outerBeltGz);
    const outerHead =
      outerProbe && outerProbe.type === 'belt' && outerProbe.dir === innerBelt.dir
        ? traceHead(outerProbe)
        : null;

    const leftDir = ((m.dir + 3) & 3) as CapytorioDirection;
    const rightDir = ((m.dir + 1) & 3) as CapytorioDirection;
    const nL = engine.getMachineAt(
      m.gx + CAPYTORIO_DIR_DX[leftDir],
      m.gz + CAPYTORIO_DIR_DZ[leftDir]
    );
    const nR = engine.getMachineAt(
      m.gx + CAPYTORIO_DIR_DX[rightDir],
      m.gz + CAPYTORIO_DIR_DZ[rightDir]
    );
    const hasOuterLongInserter = Boolean(
      (nL && nL.type === 'inserter' && nL.variantItemId === 'long_handed_inserter' && nL.dir === m.dir) ||
        (nR && nR.type === 'inserter' && nR.variantItemId === 'long_handed_inserter' && nR.dir === m.dir)
    );

    const innerFlags = scanBeltPackFlags(innerBelt);
    const outerFlags = outerHead
      ? scanBeltPackFlags(outerHead)
      : { hasRed: false, hasGreen: false, hasMil: false, hasBlue: false };

    sidesByDir.set(m.dir, {
      inserterDir: m.dir,
      innerHead,
      outerHead,
      innerHasRedOrGreen: innerFlags.hasRed || innerFlags.hasGreen,
      outerHasRedOrGreen: outerFlags.hasRed || outerFlags.hasGreen,
      innerHasMilOrBlue: innerFlags.hasMil || innerFlags.hasBlue,
      outerHasMilOrBlue: outerFlags.hasMil || outerFlags.hasBlue,
      innerFedExternally: hasExternalFeederAtHead(innerHead),
      outerFedExternally: outerHead ? hasExternalFeederAtHead(outerHead) : false,
      hasOuterLongInserter,
    });
  }

  const sides = Array.from(sidesByDir.values());
  if (sides.length === 0) {
    // Fallback for custom player Lab layouts without standard inserters
    const firstLab = labAnchors[0];
    const beltsNearLab = Array.from(engine.machines.values()).filter(
      (m) =>
        m.type === 'belt' &&
        Math.abs(m.gx - firstLab.gx) <= 6 &&
        Math.abs(m.gz - firstLab.gz) <= 6
    );
    if (beltsNearLab.length > 0) {
      beltsNearLab.sort((a, b) => b.gz - a.gz);
      const head = traceHead(beltsNearLab[0]);
      return {
        ...empty,
        militaryPort: {
          id: 'military_in',
          kind: 'belt',
          flow: 'input',
          gx: head.gx,
          gz: head.gz,
          dir: head.dir,
          resourceTag: 'military_science_pack',
        },
        flowDir: head.dir,
      };
    }
    return empty;
  }

  // Score each side: lowest score = Military/Blue ("south") side, highest score = Red/Green ("north") side
  const northLikelihood = (s: CorridorSide): number => {
    let score = 0;
    if (s.innerHasRedOrGreen) score += 200;
    if (s.outerHasRedOrGreen) score += 200;
    if (s.innerHasMilOrBlue) score -= 200;
    if (s.outerHasMilOrBlue) score -= 200;
    if (s.innerFedExternally && s.outerFedExternally) score += 80;
    else if (s.innerFedExternally) score += 30;
    else if (s.outerFedExternally) score += 30;
    // Current 14x9 Lab array has 1 combined Red+Green belt on North and 2 belts (Military + Blue) on South
    if (!s.outerHead && !s.hasOuterLongInserter) score += 40;
    else if (s.outerHead && s.hasOuterLongInserter) score -= 20;
    // Canonical tie-breaker when neither side has items or feeders yet: dir 2 (South-facing inserter = North side)
    if (s.inserterDir === 2) score += 2;
    else if (s.inserterDir === 0) score -= 2;
    return score;
  };

  sides.sort((a, b) => northLikelihood(a) - northLikelihood(b));
  const southSide = sides[0];
  const northSide = sides.length >= 2 ? sides[sides.length - 1] : null;

  const makePort = (
    id: string,
    head: CapytorioMachine | null,
    resourceTag: CapytorioItemId
  ): ResolvedStampPort | null =>
    head
      ? {
          id,
          kind: 'belt',
          flow: 'input',
          gx: head.gx,
          gz: head.gz,
          dir: head.dir,
          resourceTag,
        }
      : null;

  const northRedHead =
    northSide && (northSide.innerHasRedOrGreen || northSide.innerFedExternally)
      ? northSide.innerHead
      : northSide?.outerHead ?? northSide?.innerHead ?? null;
  return {
    redPort: makePort('red_in', northRedHead, 'automation_science_pack'),
    greenPort: northSide ? makePort('green_in', northSide.innerHead, 'logistic_science_pack') : null,
    militaryPort: makePort('military_in', southSide.innerHead, 'military_science_pack'),
    bluePort: makePort('blue_in', southSide.outerHead, 'chemical_science_pack'),
    purpleYellowPort: northSide
      ? makePort('purple_yellow_in', northSide.outerHead, 'production_science_pack')
      : null,
    flowDir: southSide.innerHead.dir,
    southOutwardDir: (((southSide.inserterDir + 2) & 3) as CapytorioDirection),
  };
}

/**
 * Orientation-agnostic detector for the Lab array's dedicated Military Science input belt.
 */
export function detectLabMilitaryPortFromEngine(
  engine: CapytorioFactoryEngine,
  labAnchors: readonly GridCoord[]
): ResolvedStampPort | null {
  return detectLabArrayPortsFromEngine(engine, labAnchors).militaryPort;
}

/**
 * Orientation-agnostic detector for the Lab array's dedicated Chemical (Blue) Science input belt.
 */
export function detectLabBluePortFromEngine(
  engine: CapytorioFactoryEngine,
  labAnchors: readonly GridCoord[]
): ResolvedStampPort | null {
  return detectLabArrayPortsFromEngine(engine, labAnchors).bluePort;
}
