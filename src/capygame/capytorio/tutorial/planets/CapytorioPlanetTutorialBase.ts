// Shared Reusable Base & Pure Planetary Search / Tech-Gate Helpers for Space Age Planet Tutorials
// Routed into `feature-capytorio-tutorial-core` (pure DAG leaf: ZERO runtime imports from
// `planets/`, `space/`, `rail/`, or `three`).

import {
  CAPYTORIO_ENTITY_CATALOG,
  TECH_BY_ID,
  type CapytorioDirection,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import {
  findNearestCapytorioResourceTiles,
  isCapytorioWaterTerrain,
  sampleCapytorioBaseResource,
  sampleCapytorioCliffAt,
  sampleCapytorioTerrainDetail,
} from '../../mapgen/CapytorioTerrainGen';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
} from '../../sim/CapytorioFactoryEngine';
import {
  TutorialHeroNavigator,
  TutorialUndoJournal,
  computeTutorialActionCooldownDt,
  computeTutorialReadingHoldSec,
  formatTutorialResearchTrigger,
  isComplexTutorialMachineType,
  isValidStarterTutorialSpeed,
  placePlannedMachineOnEngine,
  syncTutorialAutopilotEngineState,
  type CapytorioAutopilotRunner,
  type CapytorioPlanetAutopilotTutorialKind,
  type PlanetTutorialHost,
  type StarterTutorialHost,
  type StarterTutorialPlanetTelemetry,
  type StarterTutorialSciencePrereqItem,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
  type TutorialBuildFootprint,
} from '../CapytorioTutorialRunnerCore';
import {
  canPlaceDryRect,
  computeMachineSizeForDir,
  isRectAvailable,
  tileKey,
  withTutorialFreeBuild,
  type GridCoord,
  type PlannedMachineBuild,
} from '../CapytorioTutorialSpatialCore';
import { isCapytorioMachineSolid } from '../../../engine/SurfaceCollisionMath';
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';
import type {
  PlanetCircuitLinkSpec,
  PlanetInitialStockSpec,
  PlanetInserterConfigSpec,
} from './CapytorioPlanetBuildHelpers';

// ============================================================================
// Pure Tech-Gate Helpers (reusable by Planet & Space Ship Tutorial Runners)
// ============================================================================

export { formatTutorialResearchTrigger };

export function resolveNextPrereqResearchSkippingTriggers(
  engine: CapytorioFactoryEngine,
  targetTechIds: readonly string[]
): {
  researchableTechId: string | null;
  triggerBlockedTechId: string | null;
} {
  const visited = new Set<string>();
  let triggerBlockedTechId: string | null = null;

  const findResearchable = (techId: string): string | null => {
    if (visited.has(techId)) return null;
    visited.add(techId);
    if (engine.unlockedTechs.has(techId)) return null;
    const tech = TECH_BY_ID.get(techId);
    if (!tech) return null;

    let hasUnmetPrereq = false;
    for (const prereq of tech.prerequisites) {
      if (!engine.unlockedTechs.has(prereq)) {
        hasUnmetPrereq = true;
        const deeper = findResearchable(prereq);
        if (deeper) return deeper;
      }
    }

    if (hasUnmetPrereq) {
      return null;
    }

    if (tech.researchTrigger) {
      if (!triggerBlockedTechId) {
        triggerBlockedTechId = techId;
      }
      return null;
    }

    return techId;
  };

  for (let i = 0; i < targetTechIds.length; i++) {
    const next = findResearchable(targetTechIds[i]);
    if (next) {
      return { researchableTechId: next, triggerBlockedTechId };
    }
  }
  return { researchableTechId: null, triggerBlockedTechId };
}

export function buildTutorialPrereqItems(
  engine: CapytorioFactoryEngine,
  requiredTechs: readonly string[]
): StarterTutorialSciencePrereqItem[] {
  const activeTechId = engine.getActiveTechId();
  return requiredTechs.map((techId) => ({
    techId,
    label: TECH_BY_ID.get(techId)?.name ?? techId.replace(/_/g, ' '),
    unlocked: engine.freeBuildMode || engine.unlockedTechs.has(techId),
    active: activeTechId === techId,
  }));
}

export interface QueueTutorialPrereqState {
  autoQueuePrereqsActive: boolean;
  actionDetail: string;
  actionThought: string;
}

export function queueTutorialPrereqResearch(
  engine: CapytorioFactoryEngine,
  requiredTechs: readonly string[],
  techGateTitle: string,
  state: QueueTutorialPrereqState
): { queued: boolean; changed: boolean } {
  const prevAutoQueue = state.autoQueuePrereqsActive;
  const prevDetail = state.actionDetail;
  const prevThought = state.actionThought;
  const prevActiveTech = engine.getActiveTechId();
  const prevQueueLen = engine.researchQueue.length;

  const didChange = (): boolean =>
    state.autoQueuePrereqsActive !== prevAutoQueue ||
    state.actionDetail !== prevDetail ||
    state.actionThought !== prevThought ||
    engine.getActiveTechId() !== prevActiveTech ||
    engine.researchQueue.length !== prevQueueLen;

  const missing: string[] = [];
  if (!engine.freeBuildMode) {
    for (let i = 0; i < requiredTechs.length; i++) {
      if (!engine.unlockedTechs.has(requiredTechs[i])) {
        missing.push(requiredTechs[i]);
      }
    }
  }
  if (missing.length === 0) {
    state.autoQueuePrereqsActive = false;
    return { queued: false, changed: didChange() };
  }

  state.autoQueuePrereqsActive = true;
  const { researchableTechId, triggerBlockedTechId } = resolveNextPrereqResearchSkippingTriggers(
    engine,
    missing
  );

  if (researchableTechId) {
    const curActive = engine.getActiveTechId();
    if (curActive === researchableTechId) {
      state.autoQueuePrereqsActive = true;
      return { queued: true, changed: didChange() };
    }
    const res = engine.enqueueResearch(researchableTechId);
    if (res?.ok) {
      state.autoQueuePrereqsActive = true;
      const label = TECH_BY_ID.get(researchableTechId)?.name ?? researchableTechId;
      state.actionDetail = `Researching ${label} (${techGateTitle} prerequisite)...`;
      state.actionThought = `Your Labs are researching ${label} so we can unlock ${techGateTitle}.`;
      return { queued: true, changed: didChange() };
    }
    state.autoQueuePrereqsActive = false;
    if (res?.reason) {
      const label = TECH_BY_ID.get(researchableTechId)?.name ?? researchableTechId;
      state.actionDetail = `Cannot queue ${label}: ${res.reason}.`;
    }
    return { queued: false, changed: didChange() };
  }

  state.autoQueuePrereqsActive = false;
  if (triggerBlockedTechId) {
    const trigTech = TECH_BY_ID.get(triggerBlockedTechId);
    const reqText = trigTech?.researchTrigger
      ? formatTutorialResearchTrigger(trigTech.researchTrigger)
      : 'Complete trigger milestone';
    state.actionDetail = `${trigTech?.name ?? triggerBlockedTechId}: ${reqText}`;
    state.actionThought = `${trigTech?.name ?? triggerBlockedTechId} unlocks by gameplay action (${reqText}) rather than Science packs.`;
    return { queued: false, changed: didChange() };
  }

  return { queued: false, changed: didChange() };
}

// ============================================================================
// Pure Planetary Resource, Shoreline, Build-Pad & Adoption Helpers
// ============================================================================

export interface PlanetaryResourceClusterResult {
  resourceId: CapytorioItemId;
  anchorGx: number;
  anchorGz: number;
  tiles: Array<{ gx: number; gz: number; amount: number }>;
  distanceTiles: number;
}

/**
 * Expanding-radius chunk-indexed search for the nearest resource cluster matching `resourceId`.
 * Works across all 5 planets (e.g., `tungsten_ore` at `R >= 260` on Lava World, off-island
 * `scrap` on Zappy World, `lithium_brine`/`fluorine` on Penguin World, `calcite`/`sulfuric_acid`).
 */
export function findNearestPlanetaryResourceCluster(
  resourceId: CapytorioItemId,
  centerGx: number = 0,
  centerGz: number = 0,
  minRadius: number = 0,
  maxRadius: number = 420,
  minTiles: number = 1,
  clusterRadius: number = 18
): PlanetaryResourceClusterResult | null {
  const safeMinR = Math.max(0, Number.isFinite(minRadius) ? minRadius : 0);
  const safeMaxR = Math.min(640, Number.isFinite(maxRadius) ? maxRadius : 0);
  if (safeMaxR < 0 || safeMinR > safeMaxR) return null;
  const safeMinTiles = Math.max(1, Number.isFinite(minTiles) ? Math.floor(minTiles) : 1);
  const minDistSq = safeMinR * safeMinR;
  const maxSearchTiles = isCapytorioPlanetaryFluidVent(resourceId)
    ? Math.max(4, safeMinTiles * 2)
    : Math.max(24, safeMinTiles * 8);
  const raw = findNearestCapytorioResourceTiles(
    resourceId,
    centerGx,
    centerGz,
    safeMaxR,
    maxSearchTiles,
    safeMinR
  );
  if (raw.length < safeMinTiles) return null;

  const filtered = raw.filter((t) => t.distSq >= minDistSq);
  if (filtered.length < safeMinTiles) return null;

  const seed = filtered[0];
  const clusterRadiusSq = clusterRadius * clusterRadius;
  const tiles: Array<{ gx: number; gz: number; amount: number }> = [];
  let sumX = 0;
  let sumZ = 0;
  for (let i = 0; i < filtered.length; i++) {
    const t = filtered[i];
    const dx = t.gx - seed.gx;
    const dz = t.gz - seed.gz;
    if (dx * dx + dz * dz <= clusterRadiusSq) {
      tiles.push({ gx: t.gx, gz: t.gz, amount: t.amount });
      sumX += t.gx;
      sumZ += t.gz;
    }
  }
  if (tiles.length < safeMinTiles) return null;

  const avgX = sumX / tiles.length;
  const avgZ = sumZ / tiles.length;
  // Snap anchor to the cluster tile closest to the centroid so miners always land on ore
  let bestTile = tiles[0];
  let bestCentDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const d2 = (t.gx - avgX) * (t.gx - avgX) + (t.gz - avgZ) * (t.gz - avgZ);
    if (d2 < bestCentDistSq) {
      bestCentDistSq = d2;
      bestTile = t;
    }
  }

  return {
    resourceId,
    anchorGx: bestTile.gx,
    anchorGz: bestTile.gz,
    tiles,
    distanceTiles: Math.hypot(bestTile.gx - centerGx, bestTile.gz - centerGz),
  };
}

export interface PlanetaryShorelineSite {
  pumpGx: number;
  pumpGz: number;
  liquidGx: number;
  liquidGz: number;
  /** Direction pointing from liquid tile toward dry back-tile (pump output direction). */
  pumpDir: CapytorioDirection;
  liquidTerrain: string;
  distanceTiles: number;
}

const CARDINAL_STEPS: ReadonlyArray<{ dx: number; dz: number; outDir: CapytorioDirection }> = [
  { dx: 0, dz: -1, outDir: 2 }, // liquid north -> output south
  { dx: 1, dz: 0, outDir: 3 },  // liquid east -> output west
  { dx: 0, dz: 1, outDir: 0 },  // liquid south -> output north
  { dx: -1, dz: 0, outDir: 1 }, // liquid west -> output east
];

const EMPTY_RESERVED_SET: ReadonlySet<string> = new Set();

/**
 * Expanding-ring shoreline search for an `offshore_pump` anchor sitting on dry cliff-free land
 * immediately adjacent to a target liquid terrain (`lava`/`lava-hot`, `oil-ocean-*`,
 * `ammoniacal-ocean*`, or marsh `water`/`deepwater`).
 */
export function findNearestPlanetaryShorelineSite(
  engine: CapytorioFactoryEngine,
  options: {
    centerGx?: number;
    centerGz?: number;
    maxRadius?: number;
    liquidTerrains?: ReadonlySet<string>;
    reservedKeys?: ReadonlySet<string>;
  } = {}
): PlanetaryShorelineSite | null {
  const cx = Math.floor(options.centerGx ?? 0);
  const cz = Math.floor(options.centerGz ?? 0);
  const maxR = Math.max(4, Math.min(240, Math.floor(options.maxRadius ?? 120)));
  const liquidSet = options.liquidTerrains;
  const reserved = options.reservedKeys ?? EMPTY_RESERVED_SET;

  const isTargetLiquid = (detail: ReturnType<typeof sampleCapytorioTerrainDetail>): boolean => {
    if (liquidSet) {
      return (
        (detail.factorioTileName ? liquidSet.has(detail.factorioTileName) : false) ||
        (detail.liquidKind ? liquidSet.has(detail.liquidKind) : false) ||
        liquidSet.has(detail.type)
      );
    }
    return detail.isWater || isCapytorioWaterTerrain(detail.type);
  };

  let best: PlanetaryShorelineSite | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  const checkShoreTile = (dx: number, dz: number): void => {
    const d2 = dx * dx + dz * dz;
    if (d2 >= bestDistSq) return;
    const gx = cx + dx;
    const gz = cz + dz;
    const detail = sampleCapytorioTerrainDetail(gx, gz);
    if (detail.isWater || isCapytorioWaterTerrain(detail.type) || isTargetLiquid(detail)) return;
    if (sampleCapytorioCliffAt(gx, gz) > 0) return;
    if (reserved.has(tileKey(gx, gz))) return;
    if (!isRectAvailable(engine, reserved, gx, gz, 1, 1, false)) return;

    for (let d = 0; d < CARDINAL_STEPS.length; d++) {
      const step = CARDINAL_STEPS[d];
      const lGx = gx + step.dx;
      const lGz = gz + step.dz;
      const lDetail = sampleCapytorioTerrainDetail(lGx, lGz);
      if (!isTargetLiquid(lDetail)) continue;
      bestDistSq = d2;
      best = {
        pumpGx: gx,
        pumpGz: gz,
        liquidGx: lGx,
        liquidGz: lGz,
        pumpDir: step.outDir,
        liquidTerrain: lDetail.factorioTileName ?? lDetail.liquidKind ?? lDetail.type,
        distanceTiles: Math.sqrt(d2),
      };
      break;
    }
  };

  for (let r = 1; r <= maxR; r++) {
    if (best && r * r > bestDistSq) break;
    for (let dx = -r; dx <= r; dx++) {
      checkShoreTile(dx, -r);
      checkShoreTile(dx, r);
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      checkShoreTile(-r, dz);
      checkShoreTile(r, dz);
    }
  }
  return best;
}

/**
 * Counts solid-ore tiles inside `[gx..gx+w-1] x [gz..gz+h-1]`, exempting all planetary fluid vents
 * (`crude_oil`, `sulfuric_acid`, `lithium_brine`, `fluorine`) via `isCapytorioPlanetaryFluidVent`.
 */
export function countSolidOreTilesInPlanetaryRect(
  gx: number,
  gz: number,
  width: number,
  height: number
): number {
  let solidCount = 0;
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      const sample = sampleCapytorioBaseResource(gx + dx, gz + dz);
      if (sample && sample.initialAmount > 0 && !isCapytorioPlanetaryFluidVent(sample.resource)) {
        solidCount++;
      }
    }
  }
  return solidCount;
}

/**
 * Expanding-spiral search for a dry, cliff-free, non-overlapping build pad.
 * When `avoidSolidOres` is true (default), solid ore patches are avoided while planetary
 * fluid vents (`crude_oil`, `sulfuric_acid`, `lithium_brine`, `fluorine`) are exempted.
 */
export function findClearDryBuildPad(
  engine: CapytorioFactoryEngine,
  width: number,
  height: number,
  centerGx: number = 0,
  centerGz: number = 0,
  maxRadius: number = 96,
  options: {
    avoidSolidOres?: boolean;
    reservedKeys?: ReadonlySet<string>;
    step?: number;
  } = {}
): GridCoord | null {
  const cx = Math.floor(centerGx);
  const cz = Math.floor(centerGz);
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const maxR = Math.max(1, Math.min(240, Math.floor(maxRadius)));
  const step = Math.max(1, Math.floor(options.step ?? 1));
  const avoidSolidOres = options.avoidSolidOres !== false;
  const reserved = options.reservedKeys ?? EMPTY_RESERVED_SET;

  const isValidPad = (gx: number, gz: number): boolean => {
    if (!canPlaceDryRect(engine, gx, gz, w, h, reserved, false)) return false;
    for (let dx = 0; dx < w; dx++) {
      for (let dz = 0; dz < h; dz++) {
        if (sampleCapytorioCliffAt(gx + dx, gz + dz) > 0) return false;
      }
    }
    if (avoidSolidOres && countSolidOreTilesInPlanetaryRect(gx, gz, w, h) > 0) {
      return false;
    }
    return true;
  };

  if (isValidPad(cx, cz)) return { gx: cx, gz: cz };

  for (let r = step; r <= maxR; r += step) {
    for (let dx = -r; dx <= r; dx += step) {
      if (isValidPad(cx + dx, cz - r)) return { gx: cx + dx, gz: cz - r };
      if (isValidPad(cx + dx, cz + r)) return { gx: cx + dx, gz: cz + r };
    }
    for (let dz = -r + step; dz <= r - step; dz += step) {
      if (isValidPad(cx - r, cz + dz)) return { gx: cx - r, gz: cz + dz };
      if (isValidPad(cx + r, cz + dz)) return { gx: cx + r, gz: cz + dz };
    }
  }
  return null;
}

/**
 * Finds a clear `(width x height)` build pad, preferring 100% naturally dry ground first and
 * falling back to minimal conditional `landfill` / `foundation` paving over water/marsh tiles
 * when dry land is space-constrained (never overlapping solid ores, cliffs, or protected pump aprons).
 */
export function findClearBuildPadWithLandfill(
  engine: CapytorioFactoryEngine,
  width: number,
  height: number,
  centerGx: number = 0,
  centerGz: number = 0,
  maxRadius: number = 96,
  options: {
    avoidSolidOres?: boolean;
    reservedKeys?: ReadonlySet<string>;
    step?: number;
    maxLandfillTiles?: number;
    protectedWaterTiles?: ReadonlySet<string>;
  } = {}
): { gx: number; gz: number; paveTiles: GridCoord[] } | null {
  const dry = findClearDryBuildPad(engine, width, height, centerGx, centerGz, maxRadius, options);
  if (dry) return { gx: dry.gx, gz: dry.gz, paveTiles: [] };

  const maxFill = Math.max(1, options.maxLandfillTiles ?? 64);
  const cx = Math.floor(centerGx);
  const cz = Math.floor(centerGz);
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const maxR = Math.max(1, Math.min(240, Math.floor(maxRadius)));
  const step = Math.max(1, Math.floor(options.step ?? 2));
  const avoidSolidOres = options.avoidSolidOres !== false;
  const reserved = options.reservedKeys ?? EMPTY_RESERVED_SET;
  const protectedWater = options.protectedWaterTiles;

  type PadCandidate = { gx: number; gz: number; paveTiles: GridCoord[]; score: number };
  const bestHolder: { val: PadCandidate | null } = { val: null };

  const evaluateCandidate = (gx: number, gz: number): void => {
    if (!engine.canFootprintFit(gx, gz, w, h, undefined, true, false)) return;
    if (avoidSolidOres && countSolidOreTilesInPlanetaryRect(gx, gz, w, h) > 0) return;

    const paveTiles: GridCoord[] = [];
    for (let dx = 0; dx < w; dx++) {
      for (let dz = 0; dz < h; dz++) {
        const tx = gx + dx;
        const tz = gz + dz;
        const tk = tileKey(tx, tz);
        if (reserved.has(tk)) return;
        if (sampleCapytorioCliffAt(tx, tz) > 0) return;
        if (!engine.canFootprintFit(tx, tz, 1, 1, undefined, false, false)) {
          if (protectedWater && protectedWater.has(tk)) return;
          paveTiles.push({ gx: tx, gz: tz });
          if (paveTiles.length > maxFill) return;
        }
      }
    }
    const dist = Math.hypot(gx - cx, gz - cz);
    const score = dist + paveTiles.length * 6;
    if (!bestHolder.val || score < bestHolder.val.score) {
      bestHolder.val = { gx, gz, paveTiles, score };
    }
  };

  evaluateCandidate(cx, cz);
  for (let r = step; r <= maxR; r += step) {
    if (bestHolder.val && r > bestHolder.val.score) break;
    for (let dx = -r; dx <= r; dx += step) {
      evaluateCandidate(cx + dx, cz - r);
      evaluateCandidate(cx + dx, cz + r);
    }
    for (let dz = -r + step; dz <= r - step; dz += step) {
      evaluateCandidate(cx - r, cz + dz);
      evaluateCandidate(cx + r, cz + dz);
    }
  }
  return bestHolder.val
    ? { gx: bestHolder.val.gx, gz: bestHolder.val.gz, paveTiles: bestHolder.val.paveTiles }
    : null;
}

/**
 * Idempotent adoption helper: checks exact tile first, then searches nearest existing machine
 * matching `variantItemId` within `searchRadius` tiles so re-running a planet tutorial creates
 * zero duplicate machines.
 */
export function adoptExistingMachineByVariant(
  engine: CapytorioFactoryEngine,
  variantItemId: CapytorioItemId,
  gx: number,
  gz: number,
  searchRadius: number = 0
): CapytorioMachine | null {
  const exact = engine.getMachineAt(gx, gz);
  if (exact && (exact.variantItemId ?? '') === variantItemId) {
    return exact;
  }
  if (searchRadius <= 0) return null;
  const maxDistSq = searchRadius * searchRadius;
  let best: CapytorioMachine | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;
  const machines = engine.getMachineListReadonly();
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if ((m.variantItemId ?? '') !== variantItemId) continue;
    const dx = m.gx - gx;
    const dz = m.gz - gz;
    const d2 = dx * dx + dz * dz;
    if (d2 <= maxDistSq && d2 < bestDistSq) {
      bestDistSq = d2;
      best = m;
    }
  }
  return best;
}

// ============================================================================
// Reusable Planet Tutorial Step Actions & Abstract Base Runner
// ============================================================================

export interface PlanetTutorialStepAction {
  kind: 'place_machine' | 'place_overlay' | 'seed_imports' | 'custom';
  phaseIndex: number;
  label: string;
  thought: string;
  gx?: number;
  gz?: number;
  build?: PlannedMachineBuild;
  overlayTileId?: string;
  importItems?: Partial<Record<CapytorioItemId, number>>;
  customTag?: string;
}

/**
 * Pure DAG-safe helper parsing pinned entity `heatingEnergy` strings (`"100kW"`, `"50kW"`, `"0kW"`)
 * into numeric kW without importing `planets/penguin/CapytorioPenguinWorldKernel.ts`.
 */
export function parseTutorialEntityHeatingEnergyKw(variantItemId: string | undefined): number {
  if (!variantItemId) return 0;
  const spec = CAPYTORIO_ENTITY_CATALOG[variantItemId];
  const raw = spec?.heatingEnergy;
  if (!raw || typeof raw !== 'string') return 0;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '0' || trimmed === '0w' || trimmed === '0kw' || trimmed === '0mw') return 0;
  const num = Number.parseFloat(trimmed);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (trimmed.endsWith('mw')) return num * 1000;
  if (trimmed.endsWith('kw')) return num;
  if (trimmed.endsWith('w')) return num / 1000;
  return num;
}

/**
 * Pure idempotency predicate for `place_overlay` tutorial actions: returns `true` when the tile
 * already carries `requestedOv` or a strictly higher paving tier (`concrete`/`refined_concrete`/`foundation`).
 */
export function isPlanetaryOverlaySatisfied(
  existingOv: string | null | undefined,
  requestedOv: string
): boolean {
  if (!existingOv) return false;
  if (existingOv === requestedOv) return true;
  if (
    requestedOv === 'ice_platform' &&
    (existingOv === 'concrete' ||
      existingOv === 'hazard_concrete' ||
      existingOv === 'refined_concrete' ||
      existingOv === 'refined_hazard_concrete' ||
      existingOv === 'foundation')
  ) {
    return true;
  }
  if (
    requestedOv === 'concrete' &&
    (existingOv === 'hazard_concrete' ||
      existingOv === 'refined_concrete' ||
      existingOv === 'refined_hazard_concrete' ||
      existingOv === 'foundation')
  ) {
    return true;
  }
  return false;
}

const PLANET_DISPLAY_NAMES: Readonly<Record<CapytorioPlanetAutopilotTutorialKind, string>> = {
  lava_world: 'Lava World',
  zappy_world: 'Zappy World',
  swamp_world: 'Swamp World',
  penguin_world: 'Penguin World',
};

const DEFAULT_VERIFY_POLL_INTERVAL_SEC = 0.25;

export abstract class CapytorioPlanetTutorialBase implements CapytorioAutopilotRunner {
  protected readonly engine: CapytorioFactoryEngine;
  protected readonly host: StarterTutorialHost;
  protected readonly planetHost: PlanetTutorialHost;
  protected readonly navigator: TutorialHeroNavigator;
  protected readonly undoJournal: TutorialUndoJournal;

  protected status: StarterTutorialStatus = 'idle';
  protected speed: StarterTutorialSpeed = 1;
  protected phaseIndex = 0;
  protected actionIndex = 0;
  protected actionCooldownSec = 0;
  protected verifyElapsedSec = 0;
  protected actionDetail = '';
  protected actionThought = '';
  protected blockedReason: string | null = null;
  protected targetBeacon: StarterTutorialTargetBeacon | null = null;
  protected machinesPlaced = 0;

  protected awaitingTech = false;
  protected autoQueuePrereqsActive = false;
  protected actions: PlanetTutorialStepAction[] = [];
  protected batches = new Map<string, PlannedMachineBuild[]>();
  protected seededImports: Partial<Record<CapytorioItemId, number>> | null = null;
  private seededImportActionIndices: number[] = [];

  private lastEmitKey = '';
  private stepUndoEntries: number[] = [];
  private lastStructuralTopoRev = -1;
  private structuralCacheDirty = true;
  private verifyCheckAccumSec = 0;
  private verifyCheckPending = true;
  private lastVerifyTopologyRevision = -1;
  private readonly buildFootprintScratch: TutorialBuildFootprint = {
    gx: 0,
    gz: 0,
    w: 1,
    h: 1,
    isSolid: false,
  };

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    planetHost: PlanetTutorialHost
  ) {
    this.engine = engine;
    this.host = host;
    this.planetHost = planetHost;
    this.navigator = new TutorialHeroNavigator(engine, host);
    this.undoJournal = new TutorialUndoJournal(engine);
  }

  protected abstract getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind;
  protected abstract getPhaseTitles(): readonly string[];
  protected abstract getPhaseSummaries(): readonly string[];
  protected abstract getRequiredTechIds(): readonly string[];
  protected abstract getTechGateTitle(): string;
  protected abstract buildPlanAndActions(): {
    ok: boolean;
    actions: PlanetTutorialStepAction[];
    blockedReason?: string;
  };
  protected abstract checkVerificationComplete(): {
    complete: boolean;
    detail?: string;
    thought?: string;
  };
  protected abstract buildPlanetTelemetry(): StarterTutorialPlanetTelemetry;

  /**
   * Default custom-action executor for planet tutorial runners: executes any planned build batch
   * registered in `this.batches` under `action.customTag`. Subclasses with custom tags (e.g.
   * circuit controls, modules, or ocean paving) handle their tags and delegate to `super`.
   */
  protected executeCustomAction(action: PlanetTutorialStepAction): {
    ok: boolean;
    reason?: string;
  } {
    if (!action.customTag) return { ok: true };
    const builds = this.batches.get(action.customTag);
    if (!builds || builds.length === 0) return { ok: true };

    for (let i = 0; i < builds.length; i++) {
      const b = builds[i];
      const res = placePlannedMachineOnEngine(this.engine, b, this.host);
      if (!res.ok) {
        return {
          ok: false,
          reason: res.reason ?? `Failed placing ${b.toolId ?? b.machineType} at (${b.gx},${b.gz})`,
        };
      }
      if (!res.alreadyMatched) {
        this.machinesPlaced++;
      }
    }
    return { ok: true };
  }

  /**
   * Shared helper applying inserter filters/spoilage priority, red-wire circuit links, and
   * one-time initial starter machine stocks (used by Swamp World and Penguin World runners).
   */
  protected applyPlanetControlSpecs(
    inserterConfigs: readonly PlanetInserterConfigSpec[],
    circuitLinks: readonly PlanetCircuitLinkSpec[],
    initialStocks: readonly PlanetInitialStockSpec[]
  ): void {
    withTutorialFreeBuild(this.engine, () => {
      for (let i = 0; i < inserterConfigs.length; i++) {
        const cfg = inserterConfigs[i];
        this.engine.setInserterConfigAt(cfg.gx, cfg.gz, {
          filterMode: cfg.filterMode === 'none' ? undefined : (cfg.filterMode ?? 'whitelist'),
          filters: cfg.filters,
          ...(cfg.spoilPriority !== undefined ? { spoilPriority: cfg.spoilPriority } : {}),
        });
      }
      for (let i = 0; i < circuitLinks.length; i++) {
        const link = circuitLinks[i];
        this.engine.connectCircuitWireAt(
          link.sourceGx,
          link.sourceGz,
          link.targetGx,
          link.targetGz,
          'red'
        );
        this.engine.setMachineCircuitConfigAt(link.sourceGx, link.sourceGz, {
          circuitBehavior: { readContents: true },
        });
        this.engine.setMachineCircuitConfigAt(link.targetGx, link.targetGz, {
          circuitBehavior: {
            enableDisable: true,
            condition: {
              leftSignal: link.signal,
              comparator: link.comparator,
              rightConstant: link.constant,
            },
          },
        });
      }
      for (let i = 0; i < initialStocks.length; i++) {
        const st = initialStocks[i];
        const m = this.engine.getMachineAt(st.gx, st.gz);
        if (!m) continue;
        const targetBuf = st.buffer === 'input' ? m.inputBuffer : m.outputBuffer;
        for (const [k, qty] of Object.entries(st.items)) {
          if (typeof qty !== 'number' || qty <= 0) continue;
          const itemId = k as CapytorioItemId;
          const cur = targetBuf[itemId] ?? 0;
          if (cur < qty) {
            targetBuf[itemId] = qty;
          }
        }
      }
    });
  }

  /** Places a planetary tile overlay (ice_platform, concrete, artificial soil) if not already satisfied. */
  protected placePlanetaryOverlayTile(
    gx: number,
    gz: number,
    tileId: 'artificial_yuzu_soil' | 'artificial_lotus_soil' | 'ice_platform' | 'concrete'
  ): boolean {
    const existing = this.engine.getTileOverlayAt(gx, gz);
    if (isPlanetaryOverlaySatisfied(existing, tileId)) return true;
    if (this.planetHost.placeOverlayTile) {
      return this.planetHost.placeOverlayTile(gx, gz, tileId);
    }
    return this.engine.placeTileOverlay(tileId, gx, gz, { freeBuild: true }).ok;
  }

  protected getMissingRequiredTechs(): string[] {
    if (this.engine.freeBuildMode) return [];
    const reqs = this.getRequiredTechIds();
    const missing: string[] = [];
    for (let i = 0; i < reqs.length; i++) {
      if (!this.engine.unlockedTechs.has(reqs[i])) {
        missing.push(reqs[i]);
      }
    }
    return missing;
  }

  protected buildPrereqItems(): StarterTutorialSciencePrereqItem[] {
    return buildTutorialPrereqItems(this.engine, this.getRequiredTechIds());
  }

  protected getVerifyPollIntervalSec(): number {
    return DEFAULT_VERIFY_POLL_INTERVAL_SEC;
  }

  protected invalidateStatusCache(): void {
    this.structuralCacheDirty = true;
    this.lastStructuralTopoRev = -1;
    this.verifyCheckPending = true;
    this.lastVerifyTopologyRevision = -1;
    this.verifyCheckAccumSec = 0;
  }

  protected ensureStructuralCacheSynced(): void {
    const topoRev = this.engine.topologyRevision;
    if (!this.structuralCacheDirty && this.lastStructuralTopoRev === topoRev) return;
    this.lastStructuralTopoRev = topoRev;
    this.structuralCacheDirty = false;
    this.onTopologyChanged(topoRev);
  }

  protected onTopologyChanged(_topoRev: number): void {}

  protected emitSnapshot(force: boolean = false): StarterTutorialSnapshot {
    const snap = this.getSnapshot();
    const key = `${snap.status}|${snap.phaseIndex}|${snap.actionDetail}|${snap.actionThought}|${snap.planet?.awaitingTech ?? false}|${Math.round(snap.progress01 * 100)}`;
    if (force || key !== this.lastEmitKey) {
      this.lastEmitKey = key;
      this.host.onSnapshotChanged?.(snap);
    }
    return snap;
  }

  public start(): StarterTutorialSnapshot {
    const expectedPlanet = this.getExpectedPlanetId();
    const planetName = PLANET_DISPLAY_NAMES[expectedPlanet];

    this.undoJournal.reset();
    this.navigator.reset();
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.actionCooldownSec = 0;
    this.verifyElapsedSec = 0;
    this.machinesPlaced = 0;
    this.blockedReason = null;
    this.targetBeacon = null;
    this.awaitingTech = false;
    this.autoQueuePrereqsActive = false;
    this.actions = [];
    this.batches.clear();
    this.seededImports = null;
    this.seededImportActionIndices = [];
    this.lastEmitKey = '';
    this.stepUndoEntries = [];
    this.invalidateStatusCache();

    // Wrong-surface guard BEFORE any planning or engine mutation
    if (this.engine.surfaceId !== expectedPlanet) {
      this.status = 'blocked';
      this.blockedReason = `This tutorial requires ${planetName} (${expectedPlanet}), but active surface is ${this.engine.surfaceId}.`;
      this.actionDetail = this.blockedReason;
      this.actionThought = `Travel or switch surface to ${planetName} before launching its autopilot tutorial.`;
      syncTutorialAutopilotEngineState(this.engine, false);
      return this.emitSnapshot(true);
    }

    // Tutorials build unrestricted without requiring tech unlocks or mutating unlockedTechs.
    return this.planAndBeginRunning();
  }

  private planAndBeginRunning(): StarterTutorialSnapshot {
    const expectedPlanet = this.getExpectedPlanetId();
    const planetName = PLANET_DISPLAY_NAMES[expectedPlanet];
    const plan = this.buildPlanAndActions();
    this.invalidateStatusCache();
    if (!plan.ok) {
      this.status = 'blocked';
      this.blockedReason =
        plan.blockedReason ?? `Unable to find a valid build layout on ${planetName}.`;
      this.actionDetail = this.blockedReason;
      this.actionThought = `Try clearing space or adjusting map generation for ${planetName}.`;
      syncTutorialAutopilotEngineState(this.engine, false);
      return this.emitSnapshot(true);
    }

    this.actions = plan.actions;
    this.actionIndex = 0;
    this.phaseIndex = this.actions.length > 0 ? this.actions[0].phaseIndex : 0;
    this.status = 'running';
    this.awaitingTech = false;
    this.actionDetail =
      this.actions.length > 0
        ? this.actions[0].label
        : `Verifying live ${planetName} production...`;
    this.actionThought =
      this.actions.length > 0
        ? this.actions[0].thought
        : `All planned ${planetName} structures are already in place — checking live output.`;
    syncTutorialAutopilotEngineState(this.engine, true);
    return this.emitSnapshot(true);
  }

  public tick(dtSeconds: number): StarterTutorialSnapshot | void {
    if (this.status !== 'running') return;
    const safeDt = Number.isFinite(dtSeconds) ? Math.max(0, Math.min(0.25, dtSeconds)) : 0;
    if (safeDt <= 0) return;

    // 1. Execute planned build actions with hero walking & reading holds
    if (this.actionIndex < this.actions.length) {
      if (this.actionCooldownSec > 0) {
        this.actionCooldownSec -= computeTutorialActionCooldownDt(safeDt, this.speed);
        if (this.actionCooldownSec > 0) return;
      }

      const act = this.actions[this.actionIndex];
      if (act.phaseIndex !== this.phaseIndex) {
        this.phaseIndex = act.phaseIndex;
        const titles = this.getPhaseTitles();
        this.host.onPhaseAdvanced?.(
          this.phaseIndex,
          titles[this.phaseIndex] ?? `Phase ${this.phaseIndex + 1}`
        );
        const phaseHold = computeTutorialReadingHoldSec('new_phase', this.speed);
        if (phaseHold > 0) {
          this.actionCooldownSec = phaseHold;
          this.actionDetail = act.label;
          this.actionThought = act.thought;
          return this.emitSnapshot(false);
        }
      }

      this.actionDetail = act.label;
      this.actionThought = act.thought;
      const targetGx = act.build ? act.build.gx : act.gx;
      const targetGz = act.build ? act.build.gz : act.gz;
      if (typeof targetGx === 'number' && typeof targetGz === 'number') {
        this.targetBeacon = { gx: targetGx, gz: targetGz, kind: 'build' };
        // Walk the Capybara physically to each outer-planet build site (fast-paths at 4x speed)
        if (this.speed < 4 && (act.kind === 'place_machine' || act.kind === 'place_overlay')) {
          let fp: TutorialBuildFootprint | null = null;
          if (act.kind === 'place_machine' && act.build) {
            const size = computeMachineSizeForDir(
              act.build.machineType,
              act.build.dir,
              act.build.toolId
            );
            this.buildFootprintScratch.gx = act.build.gx;
            this.buildFootprintScratch.gz = act.build.gz;
            this.buildFootprintScratch.w = size.w;
            this.buildFootprintScratch.h = size.h;
            this.buildFootprintScratch.isSolid = isCapytorioMachineSolid(
              act.build.machineType,
              act.build.toolId
            );
            fp = this.buildFootprintScratch;
          }
          const near = this.navigator.ensureHeroNear(targetGx, targetGz, 10, undefined, fp);
          if (!near) {
            return this.emitSnapshot(false);
          }
        }
      }

      this.undoJournal.beginActionBatch();
      const batchLabel = `Tutorial: ${act.label}`;
      const undoSeqBefore = this.engine.getUndoHistorySeq();
      const machinesPlacedBefore = this.machinesPlaced;
      const startedHistoryBatch = !this.engine.isInHistoryBatch();
      if (startedHistoryBatch) {
        this.engine.beginHistoryBatch(batchLabel);
      }
      let stepOk = true;
      let stepReason: string | undefined;
      let complexHold = false;
      let stepCommitted = false;

      try {
        if (act.kind === 'place_machine' && act.build) {
          const res = placePlannedMachineOnEngine(this.engine, act.build, this.host);
          stepOk = res.ok;
          stepReason = res.reason;
          if (res.ok && !res.alreadyMatched) {
            this.machinesPlaced++;
            complexHold = isComplexTutorialMachineType(act.build.toolId ?? act.build.machineType);
          }
        } else if (
          act.kind === 'place_overlay' &&
          typeof act.gx === 'number' &&
          typeof act.gz === 'number' &&
          act.overlayTileId
        ) {
          const existingOv = this.engine.getTileOverlayAt(act.gx, act.gz);
          if (isPlanetaryOverlaySatisfied(existingOv, act.overlayTileId)) {
            stepOk = true;
          } else if (this.planetHost.placeOverlayTile) {
            stepOk = this.planetHost.placeOverlayTile(act.gx, act.gz, act.overlayTileId);
          } else {
            const res = this.engine.placeTileOverlay(act.overlayTileId, act.gx, act.gz, {
              freeBuild: true,
            });
            stepOk = res.ok;
            stepReason = res.reason;
          }
        } else if (act.kind === 'seed_imports' && act.importItems) {
          if (this.planetHost.seedStarterImportItems) {
            this.planetHost.seedStarterImportItems(act.importItems);
          } else {
            for (const [itemId, qty] of Object.entries(act.importItems)) {
              if (typeof qty === 'number' && qty > 0) {
                this.engine.addPocketItem(itemId as CapytorioItemId, Math.floor(qty));
              }
            }
          }
          const nextSeeded: Partial<Record<CapytorioItemId, number>> = this.seededImports
            ? { ...this.seededImports }
            : {};
          let grantedAny = false;
          for (const [itemId, qty] of Object.entries(act.importItems)) {
            if (typeof qty === 'number' && qty > 0) {
              const id = itemId as CapytorioItemId;
              nextSeeded[id] = (nextSeeded[id] ?? 0) + Math.floor(qty);
              grantedAny = true;
            }
          }
          if (grantedAny) {
            this.seededImports = nextSeeded;
            this.seededImportActionIndices.push(this.actionIndex);
          }
        } else if (act.kind === 'custom') {
          const res = this.executeCustomAction(act);
          stepOk = res.ok;
          stepReason = res.reason;
        }
        if (stepOk) {
          stepCommitted = true;
        }
      } finally {
        if (startedHistoryBatch) {
          this.engine.commitHistoryBatch(batchLabel);
        }
        if (!stepCommitted) {
          const partialEntries = Math.max(0, this.engine.getUndoHistorySeq() - undoSeqBefore);
          for (let i = 0; i < partialEntries; i++) {
            const rb = this.engine.undoLastAction();
            if (!rb.ok) break;
          }
          this.machinesPlaced = machinesPlacedBefore;
          this.undoJournal.clearActiveActionBatch();
        }
        this.invalidateStatusCache();
      }

      if (!stepOk) {
        this.status = 'blocked';
        this.blockedReason = stepReason ?? `Step failed: ${act.label}`;
        this.actionDetail = this.blockedReason;
        syncTutorialAutopilotEngineState(this.engine, false);
        return this.emitSnapshot(true);
      }

      const pushedEntries = Math.max(0, this.engine.getUndoHistorySeq() - undoSeqBefore);
      this.stepUndoEntries.push(pushedEntries);
      this.undoJournal.commitCompletedStep(act.phaseIndex, this.actionIndex, act.label);
      this.actionIndex++;
      this.actionCooldownSec = complexHold
        ? computeTutorialReadingHoldSec('complex_step', this.speed)
        : this.speed >= 4
          ? 0
          : 0.25;
      return this.emitSnapshot(false);
    }

    // 3. Final wrap-up step (no waiting for items to arrive; brief reading hold only at <4x speed)
    this.verifyElapsedSec += safeDt;
    const titles = this.getPhaseTitles();
    const lastPhaseIdx = Math.max(0, titles.length - 1);
    if (this.phaseIndex < lastPhaseIdx) {
      this.phaseIndex = lastPhaseIdx;
      this.verifyCheckPending = true;
      this.host.onPhaseAdvanced?.(
        this.phaseIndex,
        titles[this.phaseIndex] ?? `Phase ${this.phaseIndex + 1}`
      );
    }

    const topoChanged = this.engine.topologyRevision !== this.lastVerifyTopologyRevision;
    if (this.verifyCheckPending || topoChanged) {
      this.verifyCheckPending = false;
      this.lastVerifyTopologyRevision = this.engine.topologyRevision;
      this.engine.ensureFluidNetworkSynced();
      this.engine.getElectricNetworkSnapshot(1);
      this.ensureStructuralCacheSynced();
      const check = this.checkVerificationComplete();
      if (check.detail) this.actionDetail = check.detail;
      if (check.thought) this.actionThought = check.thought;
    }

    const holdSec = computeTutorialReadingHoldSec('complex_step', this.speed);
    if (this.verifyElapsedSec >= holdSec) {
      this.status = 'completed';
      this.targetBeacon = null;
      this.navigator.reset();
      syncTutorialAutopilotEngineState(this.engine, false);
      const snap = this.emitSnapshot(true);
      this.host.onCompleted?.(snap);
      return snap;
    }

    this.emitSnapshot(false);
  }

  public pause(): void {
    if (this.status !== 'running') return;
    this.status = 'paused';
    this.navigator.reset();
    this.invalidateStatusCache();
    syncTutorialAutopilotEngineState(this.engine, false);
    this.emitSnapshot(true);
  }

  public pauseByManualInput(): void {
    if (this.status !== 'running') return;
    this.status = 'paused_by_input';
    this.navigator.reset();
    this.invalidateStatusCache();
    syncTutorialAutopilotEngineState(this.engine, false);
    this.emitSnapshot(true);
  }

  public pauseByDistance(): void {
    if (this.status !== 'running') return;
    this.status = 'paused_by_distance';
    this.navigator.reset();
    this.invalidateStatusCache();
    syncTutorialAutopilotEngineState(this.engine, false);
    this.emitSnapshot(true);
  }

  public resume(): void {
    if (
      this.status !== 'paused' &&
      this.status !== 'paused_by_input' &&
      this.status !== 'paused_by_distance'
    ) {
      return;
    }
    this.status = 'running';
    this.invalidateStatusCache();
    syncTutorialAutopilotEngineState(this.engine, true);
    this.emitSnapshot(true);
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    if (!isValidStarterTutorialSpeed(speed)) return;
    this.speed = speed;
    this.invalidateStatusCache();
    this.emitSnapshot(true);
  }

  public stop(): void {
    this.status = 'idle';
    this.targetBeacon = null;
    this.blockedReason = null;
    this.awaitingTech = false;
    this.autoQueuePrereqsActive = false;
    this.seededImports = null;
    this.seededImportActionIndices = [];
    this.navigator.reset();
    this.invalidateStatusCache();
    syncTutorialAutopilotEngineState(this.engine, false);
    this.emitSnapshot(true);
  }

  public takeOver(): void {
    this.stop();
  }

  public getStatus(): StarterTutorialStatus {
    return this.status;
  }

  public isRunning(): boolean {
    return this.status === 'running';
  }

  public getSpeed(): StarterTutorialSpeed {
    return this.speed;
  }

  public isAwaitingLiveSimulation(): boolean {
    return this.status !== 'running';
  }

  public getTargetBeacon(): StarterTutorialTargetBeacon | null {
    return this.targetBeacon;
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    return this.navigator.getWalkTarget(this.status === 'running');
  }

  public canUndoStep(): boolean {
    return this.undoJournal.canUndoStep();
  }

  public getNextUndoStepLabel(): string | null {
    const curLabel =
      this.actionIndex < this.actions.length ? this.actions[this.actionIndex].label : null;
    return this.undoJournal.getNextUndoStepLabel(curLabel);
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    const curLabel =
      this.actionIndex < this.actions.length ? this.actions[this.actionIndex].label : null;
    const undoCountBefore = this.engine.getUndoCount();
    const prevActionIndex = this.actionIndex;
    const res = this.undoJournal.undoLastStep(this.phaseIndex, this.actionIndex, curLabel);
    if (!res.ok) {
      return { ok: false, label: res.label, changedCount: 0 };
    }
    const undidCompletedStep = res.restoreActionIndex < prevActionIndex;
    const expectedEntries =
      undidCompletedStep && this.stepUndoEntries.length > 0 ? this.stepUndoEntries.pop()! : 0;
    let changedCount = res.changedCount;
    const poppedByJournal = Math.max(0, undoCountBefore - this.engine.getUndoCount());
    let remaining = expectedEntries - poppedByJournal;
    while (remaining > 0 && this.engine.getUndoCount() > 0) {
      const extra = this.engine.undoLastAction();
      if (!extra.ok) break;
      changedCount += Math.max(1, extra.changedCount);
      remaining--;
    }
    this.phaseIndex = res.restorePhaseIndex;
    this.actionIndex = Math.max(0, Math.min(this.actions.length, res.restoreActionIndex));
    if (this.seededImportActionIndices.length > 0) {
      let pruned = false;
      while (
        this.seededImportActionIndices.length > 0 &&
        this.seededImportActionIndices[this.seededImportActionIndices.length - 1] >= this.actionIndex
      ) {
        this.seededImportActionIndices.pop();
        pruned = true;
      }
      if (pruned) {
        if (this.seededImportActionIndices.length === 0) {
          this.seededImports = null;
        } else {
          const rebuilt: Partial<Record<CapytorioItemId, number>> = {};
          for (let i = 0; i < this.seededImportActionIndices.length; i++) {
            const act = this.actions[this.seededImportActionIndices[i]];
            if (act?.kind === 'seed_imports' && act.importItems) {
              for (const [itemId, qty] of Object.entries(act.importItems)) {
                if (typeof qty === 'number' && qty > 0) {
                  const id = itemId as CapytorioItemId;
                  rebuilt[id] = (rebuilt[id] ?? 0) + Math.floor(qty);
                }
              }
            }
          }
          this.seededImports = Object.keys(rebuilt).length > 0 ? rebuilt : null;
        }
      }
    }
    this.actionCooldownSec = 0;
    if (this.status === 'completed' || this.status === 'blocked') {
      this.status = 'paused';
    }
    this.invalidateStatusCache();
    this.emitSnapshot(true);
    return { ok: true, label: res.label, changedCount };
  }

  public queueSciencePrereqs(): boolean {
    const state: QueueTutorialPrereqState = {
      autoQueuePrereqsActive: this.autoQueuePrereqsActive,
      actionDetail: this.actionDetail,
      actionThought: this.actionThought,
    };
    const res = queueTutorialPrereqResearch(
      this.engine,
      this.getRequiredTechIds(),
      this.getTechGateTitle(),
      state
    );
    this.autoQueuePrereqsActive = state.autoQueuePrereqsActive;
    this.actionDetail = state.actionDetail;
    this.actionThought = state.actionThought;
    if (res.changed) {
      this.emitSnapshot(true);
    }
    return res.queued;
  }

  public queueMilitaryPrereqs(): boolean {
    return this.queueSciencePrereqs();
  }

  public getSnapshot(): StarterTutorialSnapshot {
    this.ensureStructuralCacheSynced();
    const titles = this.getPhaseTitles();
    const summaries = this.getPhaseSummaries();
    const clampedPhase = Math.max(0, Math.min(Math.max(0, titles.length - 1), this.phaseIndex));
    const totalActions = this.actions.length;
    const progress01 =
      this.status === 'completed'
        ? 1
        : this.awaitingTech
          ? 0.02
          : totalActions > 0
            ? Math.min(0.95, this.actionIndex / totalActions)
            : 0.9;
    const planetTelemetry = this.buildPlanetTelemetry();
    const planet: StarterTutorialPlanetTelemetry = this.seededImports
      ? { ...planetTelemetry, seededImports: { ...this.seededImports } }
      : planetTelemetry;

    return {
      tutorialId: this.getExpectedPlanetId(),
      status: this.status,
      speed: this.speed,
      phaseIndex: clampedPhase,
      phaseCount: Math.max(1, titles.length),
      phaseTitle: titles[clampedPhase] ?? 'Planet Tutorial',
      phaseSummary: summaries[clampedPhase] ?? '',
      phaseTitles: [...titles],
      actionDetail: this.actionDetail,
      actionThought: this.actionThought,
      progress01,
      targetBeacon: this.targetBeacon ? { ...this.targetBeacon } : null,
      machinesCrafted: 0,
      machinesFromUfo: 0,
      machinesPlaced: this.machinesPlaced,
      oreHandMined: 0,
      production: {
        ironGear: 0,
        transportBelt: 0,
        inserter: 0,
        stoneBrick: 0,
      },
      planet,
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }
}
