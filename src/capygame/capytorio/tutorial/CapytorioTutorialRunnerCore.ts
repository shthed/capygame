// Shared Runtime Core for All Capytorio Autopilot Tutorials (Starter, Coal Power, Science, & Future Stages)
// Pure TypeScript (zero Three.js dependencies) — centralizes runner contracts, child-friendly pacing,
// sausage-dog pause synchronization, LOS-memoized octile hero navigation, unified step undo/resume,
// footprint tree-clearing, and real SmartBeltDragSession / SmartPipeDragSession execution.

import {
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
  type CapytorioResearchTrigger,
} from '../core/CapytorioData';
import {
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  worldToCapytorioGridX,
  worldToCapytorioGridZ,
  type CapytorioFactoryEngine,
  type SmartBeltDragSession,
} from '../sim/CapytorioFactoryEngine';
import type { SmartPipeDragSession } from '../core/CapytorioSmartDragPlanner';
import type {
  CapytorioRailNetworkHandle,
  CapytorioRailPlannerHandle,
} from '../rail/CapytorioRailContracts';
import type { CapytorioTileOverlayKind } from '../planets/CapytorioPlanetContracts';
import type {
  CapytorioOrbitalRequest,
  CapytorioSpaceLocationId,
  CapytorioSpacePlatformSnapshot,
  CapytorioSpaceRouteStop,
} from '../space/CapytorioSpaceContracts';
import {
  computeMachineSizeForDir,
  tileKey,
  withTutorialFreeBuild,
  computeAllowedOreExitTiles,
  isSolidOreTile,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
  type PlannedTilePave,
  type PlannedTunnelPair,
} from './CapytorioTutorialSpatialCore';
import { isCapytorioMachineSolid } from '../../engine/SurfaceCollisionMath';
import {
  findNearestWalkableHeroTile,
  findSafeTutorialStandTile,
  hasClearHeroLineOfSight,
  isHeroInFootprintOrPlannedSolid,
  routeBeltWithTunnels,
  routeWalkableHeroPath,
} from './CapytorioTutorialRouters';

/**
 * Populates `outSet` with tile keys of upcoming solid `place_machine` actions starting at
 * `fromIdx` (skipping `fromIdx` itself if `excludeCurrent` is true) so tutorial runners keep
 * the Capybara standing out of the way of future buildings.
 */
export function collectUpcomingPlannedSolidKeys(
  actions: readonly {
    kind: string;
    gx?: number;
    gz?: number;
    machineType?: CapytorioMachineType;
    toolId?: CapytorioItemId;
    dir?: CapytorioDirection;
    stamps?: ReadonlyArray<{
      machines: ReadonlyArray<{
        gx: number;
        gz: number;
        machineType: CapytorioMachineType;
        toolId?: CapytorioItemId;
        dir: CapytorioDirection;
      }>;
    }>;
  }[],
  fromIdx: number,
  outSet: Set<string>,
  maxLookaheadActions: number = 64
): Set<string> {
  outSet.clear();
  const end = Math.min(actions.length, fromIdx + maxLookaheadActions);
  const addSolid = (
    gx: number,
    gz: number,
    machineType: CapytorioMachineType,
    toolId: CapytorioItemId | undefined,
    dir: CapytorioDirection
  ): void => {
    const resolvedTool = toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType];
    if (!isCapytorioMachineSolid(machineType, resolvedTool)) return;
    const fp = computeMachineSizeForDir(machineType, dir, resolvedTool);
    for (let dz = 0; dz < fp.h; dz++) {
      for (let dx = 0; dx < fp.w; dx++) {
        outSet.add(tileKey(gx + dx, gz + dz));
      }
    }
  };
  for (let i = Math.max(0, fromIdx); i < end; i++) {
    const a = actions[i];
    if (a.kind === 'place_machine' && a.gx !== undefined && a.gz !== undefined && a.machineType) {
      addSolid(a.gx, a.gz, a.machineType, a.toolId, a.dir ?? 0);
    } else if (a.kind === 'copy_paste_module' && a.stamps) {
      for (let si = 0; si < a.stamps.length; si++) {
        const ms = a.stamps[si].machines;
        for (let mi = 0; mi < ms.length; mi++) {
          const m = ms[mi];
          addSolid(m.gx, m.gz, m.machineType, m.toolId, m.dir);
        }
      }
    }
  }
  return outSet;
}

export type StarterTutorialSpeed = 0.1 | 0.5 | 1 | 2 | 4;

export const STARTER_TUTORIAL_SPEEDS: readonly StarterTutorialSpeed[] = [0.1, 0.5, 1, 2, 4];

export function isValidStarterTutorialSpeed(speed: number): speed is StarterTutorialSpeed {
  return speed === 0.1 || speed === 0.5 || speed === 1 || speed === 2 || speed === 4;
}

export {
  computeTutorialAutopilotWalkSpeed,
  TUTORIAL_BUILD_ZOOM_MAX_DIST,
  TUTORIAL_BUILD_ZOOM_MIN_DIST,
  TUTORIAL_TRAVEL_ZOOM_MAX_DIST,
  TUTORIAL_TRAVEL_ZOOM_TRIGGER_M,
  TUTORIAL_PROXIMITY_PAUSE_DIST_M,
  TUTORIAL_PROXIMITY_RESUME_DIST_M,
  TUTORIAL_IDLE_RESUME_DELAY_SEC,
  TUTORIAL_NEARBY_IDLE_HANDOFF_SEC,
  createTutorialInteractiveProximityState,
  resetTutorialInteractiveProximityState,
  stepTutorialInteractiveProximity,
  stepTutorialTravelZoomAndWalkSpeed,
  type TutorialInteractiveProximityState,
  type TutorialInteractiveStepAction,
  type TutorialTravelZoomResult,
} from '../../engine/UfoFlightSequence';

let tutorialTestFastBuildMode = false;

/**
 * Opt-in test-only accelerator that zeroes artificial visual pacing cooldowns
 * (`actionCooldown`, reading holds, and belt-drag step delays) so non-pacing unit
 * tests do not burn hundreds of ticks waiting on UI animation timers.
 * Always restore via `withTutorialTestFastBuildMode(...)` or `finally`.
 */
export function setTutorialTestFastBuildMode(enabled: boolean): void {
  tutorialTestFastBuildMode = Boolean(enabled);
}

export function isTutorialTestFastBuildMode(): boolean {
  return tutorialTestFastBuildMode;
}

export function withTutorialTestFastBuildMode<T>(fn: () => T): T {
  const prev = tutorialTestFastBuildMode;
  tutorialTestFastBuildMode = true;
  try {
    return fn();
  } finally {
    tutorialTestFastBuildMode = prev;
  }
}

/**
 * Computes effective cooldown delta-time so `1x` places buildings slowly and carefully at a
 * child-friendly learning pace (~5x gentler than rapid bursts), `0.5x` and `0.1x` provide
 * extra-slow study speeds, and `4x` stays full speed for quick runs & automated soak tests.
 */
export function computeTutorialActionCooldownDt(
  dtSec: number,
  speed: StarterTutorialSpeed
): number {
  if (tutorialTestFastBuildMode) return 10.0;
  const safeDt = Math.max(0.001, Math.min(0.25, dtSec));
  if (speed >= 4) return safeDt * speed;
  if (speed >= 2) return (safeDt * speed) / 2.2;
  return (safeDt * speed) / 5.0;
}

/**
 * Computes an automatic reading-pause duration (seconds) before starting a new tutorial phase
 * or a major building/routing step so players can read the goal, design thought, and spot the target beacon.
 * Compresses to 0 at 4x fast-forward so rapid runs and soak tests stay brisk.
 */
export function computeTutorialReadingHoldSec(
  kind: 'new_phase' | 'complex_step',
  speed: StarterTutorialSpeed
): number {
  if (tutorialTestFastBuildMode || speed >= 4) return 0;
  const baseHold = kind === 'new_phase' ? 3.2 : 1.5;
  return speed >= 2 ? baseHold * 0.56 : baseHold;
}

/**
 * Returns the ending index of the consecutive straight orthogonal surface-belt run starting at
 * `startIdx` along `path` (stopping before any 90-degree turn, gap, or tunnel tile). Zero allocations.
 */
export function findStraightBeltRunEndIndex(
  path: readonly GridCoord[],
  startIdx: number,
  tunnelTileLookup?: { has(key: string): boolean } | null
): number {
  const len = path.length;
  if (startIdx < 0 || startIdx >= len) return startIdx;
  const cur = path[startIdx];
  if (tunnelTileLookup && tunnelTileLookup.has(tileKey(cur.gx, cur.gz))) {
    return startIdx;
  }
  if (startIdx + 1 >= len) return startIdx;
  const next = path[startIdx + 1];
  const dx = next.gx - cur.gx;
  const dz = next.gz - cur.gz;
  if (Math.abs(dx) + Math.abs(dz) !== 1) return startIdx;
  if (tunnelTileLookup && tunnelTileLookup.has(tileKey(next.gx, next.gz))) {
    return startIdx;
  }
  let endIdx = startIdx + 1;
  while (endIdx + 1 < len) {
    const a = path[endIdx];
    const b = path[endIdx + 1];
    if (b.gx - a.gx !== dx || b.gz - a.gz !== dz) break;
    if (tunnelTileLookup && tunnelTileLookup.has(tileKey(b.gx, b.gz))) break;
    endIdx++;
  }
  return endIdx;
}

/**
 * Returns true when `cursorIdx` is part of a straight orthogonal surface-belt run (either continuing
 * forward straight ahead or finishing a straight segment in the same direction as the previous step).
 */
export function isStraightBeltDragStep(
  path: readonly GridCoord[],
  cursorIdx: number,
  straightEndIdx: number,
  tunnelTileLookup?: { has(key: string): boolean } | null
): boolean {
  if (straightEndIdx > cursorIdx) return true;
  if (cursorIdx < 2 || cursorIdx >= path.length) return false;
  const p0 = path[cursorIdx - 2];
  const p1 = path[cursorIdx - 1];
  const p2 = path[cursorIdx];
  if (
    tunnelTileLookup &&
    (tunnelTileLookup.has(tileKey(p1.gx, p1.gz)) || tunnelTileLookup.has(tileKey(p2.gx, p2.gz)))
  ) {
    return false;
  }
  const dx1 = p1.gx - p0.gx;
  const dz1 = p1.gz - p0.gz;
  const dx2 = p2.gx - p1.gx;
  const dz2 = p2.gz - p1.gz;
  return Math.abs(dx1) + Math.abs(dz1) === 1 && dx1 === dx2 && dz1 === dz2;
}

/**
 * Computes per-tile cooldown for tutorial surface belt placement.
 * Along straight belt lines, uses a minimal cooldown (~0.04s real time at 1x = 25 belts/s) so
 * belts place continuously as fast as the Capybara runs; corners and isolated tiles use a snappy
 * ~0.18s beat at 1x while still honoring 0.1x/0.5x study speeds and 2x/4x fast-forward.
 */
export function computeTutorialBeltStepCooldownSec(
  isStraightRun: boolean,
  speed: StarterTutorialSpeed
): number {
  if (tutorialTestFastBuildMode) return 0;
  if (isStraightRun) {
    return speed >= 4 ? 0.004 : 0.008;
  }
  return speed >= 4 ? 0.02 : 0.036;
}

const COMPLEX_TUTORIAL_MACHINES: ReadonlySet<string> = new Set([
  // Machine archetypes (used by PlannedMachineBuild.machineType)
  'drill',
  'furnace',
  'assembler',
  'generator',
  'boiler',
  'splitter',
  'tunnel',
  // Canonical placeable tool IDs (used by PlannedMachineBuild.toolId)
  'offshore_pump',
  'steam_engine',
  'steam_turbine',
  'assembling_machine_1',
  'assembling_machine_2',
  'assembling_machine_3',
  'electric_mining_drill',
  'burner_mining_drill',
  'stone_furnace',
  'steel_furnace',
  'electric_furnace',
  'lab',
  'underground_belt',
  'fast_underground_belt',
  'express_underground_belt',
  'pipe_to_ground',
  'oil_refinery',
  'chemical_plant',
  'pumpjack',
  'beeport',
  'train_stop',
  'locomotive',
  'cargo_wagon',
  'nuclear_reactor',
  'heat_exchanger',
  'centrifuge',
  'foundry',
  'big_mining_drill',
  'recycler',
  'electromagnetic_plant',
  'lightning_rod',
  'lightning_collector',
  'agricultural_tower',
  'biochamber',
  'heating_tower',
  'cryogenic_plant',
  'fusion_reactor',
  'fusion_generator',
  'asteroid_collector',
  'crusher',
  'thruster',
  'cargo_bay',
  'rocket_silo',
  'cargo_landing_pad',
]);

export function isComplexTutorialMachineType(machineType: string): boolean {
  return COMPLEX_TUTORIAL_MACHINES.has(machineType);
}

export type StarterTutorialStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'paused_by_input'
  | 'paused_by_distance'
  | 'completed'
  | 'blocked';

export type StarterTutorialBeaconKind = 'mine' | 'build' | 'smelt' | 'pad' | 'view';

export interface StarterTutorialTargetBeacon {
  gx: number;
  gz: number;
  kind: StarterTutorialBeaconKind;
}

export interface StarterTutorialProductionCounts {
  ironGear: number;
  transportBelt: number;
  inserter: number;
  stoneBrick: number;
}

export type CapytorioPlanetAutopilotTutorialKind =
  | 'lava_world'
  | 'zappy_world'
  | 'swamp_world'
  | 'penguin_world';

export type CapytorioSpaceShipAutopilotTutorialKind = 'space_ship' | 'booped_planet';

export type CapytorioAdvancedAutopilotTutorialKind =
  | 'circuits_lab'
  | 'defense_vehicles'
  | 'quality_beacons'
  | 'advanced_rail'
  | 'blueprints_planning';

export type CapytorioAutopilotTutorialKind =
  | 'starter_factory'
  | 'coal_power'
  | 'science_factory'
  | 'red_science'
  | 'green_science'
  | 'military_science'
  | 'blue_science'
  | 'purple_science'
  | 'yellow_science'
  | 'space_science'
  | 'logistics_network'
  | 'rail_network'
  | 'nuclear_power'
  | CapytorioAdvancedAutopilotTutorialKind
  | CapytorioPlanetAutopilotTutorialKind
  | CapytorioSpaceShipAutopilotTutorialKind
  | 'bio_world';

export type CapytorioSystemsAutopilotTutorialKind =
  | 'logistics_network'
  | 'rail_network'
  | 'nuclear_power';

const VALID_AUTOPILOT_TUTORIAL_KINDS: ReadonlySet<string> = new Set<CapytorioAutopilotTutorialKind>([
  'starter_factory',
  'coal_power',
  'science_factory',
  'red_science',
  'green_science',
  'military_science',
  'blue_science',
  'purple_science',
  'yellow_science',
  'space_science',
  'logistics_network',
  'rail_network',
  'nuclear_power',
  'circuits_lab',
  'defense_vehicles',
  'quality_beacons',
  'advanced_rail',
  'blueprints_planning',
  'lava_world',
  'zappy_world',
  'swamp_world',
  'penguin_world',
  'space_ship',
  'booped_planet',
  'bio_world',
]);

/** Returns true when `value` is a recognized Capytorio Autopilot tutorial kind. */
export function isValidCapytorioAutopilotTutorialKind(
  value: unknown
): value is CapytorioAutopilotTutorialKind {
  return typeof value === 'string' && VALID_AUTOPILOT_TUTORIAL_KINDS.has(value);
}

/** Returns true for the full Science Spine and all 7 focused per-pack Science autopilot tutorials. */
export function isScienceAutopilotTutorialId(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): boolean {
  return (
    tutorialId === 'science_factory' ||
    tutorialId === 'red_science' ||
    tutorialId === 'green_science' ||
    tutorialId === 'military_science' ||
    tutorialId === 'blue_science' ||
    tutorialId === 'purple_science' ||
    tutorialId === 'yellow_science' ||
    tutorialId === 'space_science'
  );
}

/** Returns true for the 3 dedicated Systems autopilot tutorials (Beeport Logistics, Trains & Rail, Nuclear Power). */
export function isSystemsAutopilotTutorialId(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): tutorialId is CapytorioSystemsAutopilotTutorialKind {
  return (
    tutorialId === 'logistics_network' ||
    tutorialId === 'rail_network' ||
    tutorialId === 'nuclear_power'
  );
}

/** Returns true for the 5 Wave C Advanced Mastery & Tooling autopilot tutorials. */
export function isAdvancedAutopilotTutorialId(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): tutorialId is CapytorioAdvancedAutopilotTutorialKind {
  return (
    tutorialId === 'circuits_lab' ||
    tutorialId === 'defense_vehicles' ||
    tutorialId === 'quality_beacons' ||
    tutorialId === 'advanced_rail' ||
    tutorialId === 'blueprints_planning'
  );
}

/** Returns true for the 4 Space Age outer-planet autopilot tutorials (Lava, Zappy, Swamp, Penguin World). */
export function isPlanetAutopilotTutorialId(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): tutorialId is CapytorioPlanetAutopilotTutorialKind {
  return (
    tutorialId === 'lava_world' ||
    tutorialId === 'zappy_world' ||
    tutorialId === 'swamp_world' ||
    tutorialId === 'penguin_world'
  );
}

/** Returns true for the Interplanetary Space Platform Transport Ship & Booped Planet endgame tutorials. */
export function isSpaceShipAutopilotTutorialId(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): tutorialId is CapytorioSpaceShipAutopilotTutorialKind {
  return tutorialId === 'space_ship' || tutorialId === 'booped_planet';
}

/** Returns true for the 4-phase Living Bio-World autopilot tutorial. */
export function isBioWorldAutopilotTutorialId(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): tutorialId is 'bio_world' {
  return tutorialId === 'bio_world';
}

/**
 * Type-only orbital callback bridge so the Science tutorial chunk never statically imports
 * `feature-capytorio-space` (keeping cold-boot lazy chunks strictly <= 500 KB).
 */
export interface ScienceTutorialOrbitalHost {
  launchStarterPlatformRocket?: (
    gx: number,
    gz: number
  ) =>
    | Promise<{ ok: boolean; platformId?: string; reason?: string; error?: string }>
    | { ok: boolean; platformId?: string; reason?: string; error?: string };
  getSpacePlatformEngine?: (platformId: string) => CapytorioFactoryEngine | null;
  placePlatformFoundation?: (platformId: string, gx: number, gz: number) => boolean;
  setLandingPadOrbitalRequests?: (
    gx: number,
    gz: number,
    requests: ReadonlyArray<{ itemId: CapytorioItemId; minCount: number }>
  ) => boolean;
}

/**
 * Type-only rail callback bridge so `feature-capytorio-tutorial-systems` never statically
 * imports `feature-capytorio-rails` (keeping cold-boot lazy chunks strictly <= 500 KB).
 */
export interface SystemsTutorialRailHost {
  ensureRailsTierAttached?: () => Promise<void> | void;
  getRailNetwork?: () => CapytorioRailNetworkHandle | null;
  getRailPlanner?: () => CapytorioRailPlannerHandle | null;
}

/**
 * Type-only planet callback bridge so lazy `feature-capytorio-tutorial-planet-*` chunks never
 * statically import `feature-capytorio-planet-*` runtime kernels.
 */
export interface PlanetTutorialHost {
  readonly planetId: CapytorioPlanetAutopilotTutorialKind;
  getActivePlanetId?(): string;
  ensurePlanetTierAttached?(): Promise<void> | void;
  placeOverlayTile?(gx: number, gz: number, tileId: CapytorioTileOverlayKind | string): boolean;
  isTileLightningProtected?(gx: number, gz: number): boolean;
  getStormPhase?(): {
    stormActive: boolean;
    stormTimeSec: number;
    totalEnergyHarvestedMj: number;
  } | null;
  getFrozenMachineCount?(): number;
  seedStarterImportItems?(items: Partial<Record<CapytorioItemId, number>>): void;
}

/**
 * Type-only Space Ship callback bridge so `feature-capytorio-tutorial-spaceship` and
 * `feature-capytorio-tutorial-endgame` never statically import `feature-capytorio-space`.
 */
export interface SpaceShipTutorialHost {
  ensureSpaceTierAttached?(): Promise<void> | void;
  ensurePenguinTierAttached?(): Promise<void> | void;
  listPlatforms?(): CapytorioSpacePlatformSnapshot[];
  ensureOrCreateTransportPlatform(
    name: string,
    options?: { preferExactName?: boolean }
  ): { surfaceId: string; engine: CapytorioFactoryEngine } | null;
  renamePlatform?(surfaceId: string, name: string): boolean;
  hasFoundationAt?(
    surfaceId: string,
    gx: number,
    gz: number,
    width?: number,
    height?: number
  ): boolean;
  placeFoundationTile(surfaceId: string, gx: number, gz: number): boolean;
  setPlatformOrbitalRequests(
    surfaceId: string,
    requests: ReadonlyArray<CapytorioOrbitalRequest>
  ): boolean;
  setLandingPadOrbitalRequests(
    requests: ReadonlyArray<CapytorioOrbitalRequest>,
    padGx?: number,
    padGz?: number
  ): boolean;
  launchSiloCargo(siloGx: number, siloGz: number, targetPlatformId?: string): boolean;
  setPlatformDestination(
    surfaceId: string,
    destPlanetId: CapytorioSpaceLocationId | null
  ): boolean;
  setPlatformSchedule(
    surfaceId: string,
    stops: ReadonlyArray<CapytorioSpaceRouteStop>,
    paused?: boolean,
    tutorialScheduleBypass?: boolean
  ): boolean;
  getPlatformSnapshot(surfaceId: string): CapytorioSpacePlatformSnapshot | null;
  openRemoteViewSurface?(surfaceId: string): boolean;
  closeRemoteViewSurface?(): boolean;
}

export interface StarterTutorialCoalPowerTelemetry {
  mode: 'build_new' | 'expand_existing' | 'repair_existing' | 'already_healthy';
  waterFlowPerSec: number;
  steamTempC: number;
  steamPowerKw: number;
  steamCapacityKw: number;
  coalDrillsActive: number;
  coalDrillsTotal: number;
  gridLinked: boolean;
  adoptedWaterNetwork: boolean;
}

export interface StarterTutorialSciencePrereqItem {
  techId: string;
  label: string;
  unlocked: boolean;
  active: boolean;
}

export interface StarterTutorialScienceTelemetry {
  stage:
    | 'bootstrap_starter'
    | 'bootstrap_power'
    | 'red_green_labs'
    | 'await_military_tech'
    | 'military_wing'
    | 'await_oil_gathering_tech'
    | 'oil_gathering_pumpjack'
    | 'await_blue_science_tech'
    | 'blue_science_wing'
    | 'await_purple_science_tech'
    | 'purple_science_wing'
    | 'await_yellow_science_tech'
    | 'yellow_science_wing'
    | 'await_space_science_tech'
    | 'space_science_wing'
    | 'expand_in_place'
    | 'complete';
  adoptedStarter: boolean;
  redInLabs: number;
  greenInLabs: number;
  militaryInLabs: number;
  blueInLabs?: number;
  purpleInLabs?: number;
  yellowInLabs?: number;
  spaceInLabs?: number;
  poweredLabs: number;
  totalLabs: number;
  awaitingMilitaryTech: boolean;
  activeTechGateStage?:
    | 'none'
    | 'military'
    | 'oil_gathering'
    | 'chemical_science'
    | 'production_science'
    | 'utility_science'
    | 'space_science';
  activeTechGateTitle?: string;
  autoQueuePrereqsActive: boolean;
  militaryPrereqs: StarterTutorialSciencePrereqItem[];
  pendingPrereqs?: StarterTutorialSciencePrereqItem[];
}

export interface StarterTutorialSystemsTelemetry {
  kind: CapytorioSystemsAutopilotTutorialKind;
  awaitingTech: boolean;
  techGateTitle?: string;
  autoQueuePrereqsActive?: boolean;
  pendingPrereqs?: StarterTutorialSciencePrereqItem[];
  beeportCount?: number;
  foragerBees?: number;
  workerBees?: number;
  deliveredItems?: number;
  railSegmentCount?: number;
  signalBlockCount?: number;
  trainCount?: number;
  unloadedOre?: number;
  reactorCount?: number;
  maxNeighborBonus?: number;
  reactorTempC?: number;
  turbinePowerMw?: number;
}

export interface StarterTutorialPlanetTelemetry {
  planetId: CapytorioPlanetAutopilotTutorialKind;
  awaitingTech: boolean;
  techGateTitle?: string;
  autoQueuePrereqsActive?: boolean;
  pendingPrereqs?: StarterTutorialSciencePrereqItem[];
  sciencePackLabel: string;
  sciencePackCount: number;
  solarPct?: number;
  powerEfficiencyPct?: number;
  foundryCount?: number;
  lightningProtectedPct?: number;
  stormActive?: boolean;
  biochamberCount?: number;
  spoilagePurgedCount?: number;
  frozenMachineCount?: number;
  fusionOutputMw?: number;
  /** Optional record of starter items granted via `seed_imports` during this planet tutorial run. */
  seededImports?: Readonly<Partial<Record<CapytorioItemId, number>>>;
}

export interface StarterTutorialSpaceShipTelemetry {
  awaitingTech: boolean;
  techGateTitle?: string;
  autoQueuePrereqsActive?: boolean;
  pendingPrereqs?: StarterTutorialSciencePrereqItem[];
  platformId?: string | null;
  platformName?: string;
  foundationCount: number;
  solarPowerPct: number;
  thrusterCount: number;
  turretCount: number;
  locationLabel: string;
  destinationLabel?: string | null;
  inTransit: boolean;
  transitProgressPct: number;
  velocityKmPerSec: number;
  scheduleStops: number;
}

export interface StarterTutorialBioWorldTelemetry {
  beeJobsCompleted: number;
  staffedWorkshops: number;
  workshopProducedGears: number;
  hiveHoneyLevel: number;
  pollinatedFruitCount: number;
  tetheredMiners: number;
  beltOreDelivered: number;
}

export interface StarterTutorialTransitTelemetry {
  targetPlanetId: CapytorioPlanetAutopilotTutorialKind;
  targetPlanetName: string;
  stage: 'walking_to_ufo' | 'flying_to_planet';
}

export interface StarterTutorialAdvancedTelemetry {
  kind: CapytorioAdvancedAutopilotTutorialKind;
  badges: ReadonlyArray<{ label: string; value: string; tone?: 'emerald' | 'amber' | 'sky' | 'violet' }>;
}

export interface StarterTutorialSnapshot {
  tutorialId?: CapytorioAutopilotTutorialKind;
  status: StarterTutorialStatus;
  speed: StarterTutorialSpeed;
  phaseIndex: number;
  phaseCount: number;
  phaseTitle: string;
  phaseSummary: string;
  phaseTitles: string[];
  actionDetail: string;
  /** Friendly, educational design rationale explaining WHY the current action/goal is designed this way */
  actionThought: string;
  progress01: number;
  targetBeacon: StarterTutorialTargetBeacon | null;
  machinesCrafted: number;
  machinesFromUfo: number;
  machinesPlaced: number;
  oreHandMined: number;
  production: StarterTutorialProductionCounts;
  coalPower?: StarterTutorialCoalPowerTelemetry | null;
  science?: StarterTutorialScienceTelemetry | null;
  systems?: StarterTutorialSystemsTelemetry | null;
  advanced?: StarterTutorialAdvancedTelemetry | null;
  planet?: StarterTutorialPlanetTelemetry | null;
  spaceShip?: StarterTutorialSpaceShipTelemetry | null;
  bioWorld?: StarterTutorialBioWorldTelemetry | null;
  transit?: StarterTutorialTransitTelemetry | null;
  blockedReason: string | null;
  canUndoStep?: boolean;
  nextUndoStepLabel?: string | null;
}

export interface StarterTutorialWalkTarget {
  localX: number;
  localZ: number;
  arriveRadius: number;
  /** Total remaining walk distance (meters) along all active waypoints to the final destination. */
  remainingMeters?: number;
}

export interface StarterTutorialHost {
  getHeroLocalPos(out: { x: number; z: number }): void;
  setSelectedTool?(toolId: string): void;
  onHandMineStrike?(gx: number, gz: number, resource: CapytorioItemId): void;
  onMachinePlaced?(gx: number, gz: number, machineType: CapytorioMachineType): void;
  onBlueprintAction?(mode: 'copy' | 'paste', gx: number, gz: number): void;
  onPhaseAdvanced?(phaseIndex: number, phaseTitle: string): void;
  onSnapshotChanged?(snapshot: StarterTutorialSnapshot): void;
  onCompleted?(snapshot: StarterTutorialSnapshot): void;
}

export type TutorialZoneOverlayKind =
  | 'main_bus'
  | 'beeport_setback'
  | 'fluid_chase'
  | 'behind_module_runway';

export interface TutorialZoneOverlayRect {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  kind: TutorialZoneOverlayKind;
}

export interface CapytorioAutopilotRunner {
  start(): StarterTutorialSnapshot;
  tick(dtSeconds: number): StarterTutorialSnapshot | void;
  pause(): void;
  pauseByManualInput(): void;
  pauseByDistance(): void;
  resume(): void;
  setSpeed(speed: StarterTutorialSpeed): void;
  stop(): void;
  takeOver?(): void;
  getStatus(): StarterTutorialStatus;
  isRunning(): boolean;
  getSpeed(): StarterTutorialSpeed;
  getTargetBeacon(): StarterTutorialTargetBeacon | null;
  getArchitecturalZoneOverlay?(): readonly TutorialZoneOverlayRect[] | null;
  getSnapshot(): StarterTutorialSnapshot;
  getWalkTarget(): StarterTutorialWalkTarget | null;
  canUndoStep(): boolean;
  getNextUndoStepLabel(): string | null;
  undoLastStep(): { ok: boolean; label: string; changedCount: number };
  queueMilitaryPrereqs?(): boolean;
  queueSciencePrereqs?(): boolean;
}

export interface RawMaterialRequirement {
  iron_plate: number;
  copper_plate: number;
  stone: number;
  wood: number;
}

export function resolveTutorialToolId(
  machineType: CapytorioMachineType,
  explicitToolId?: CapytorioItemId
): CapytorioItemId {
  return explicitToolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType];
}

export function findPocketCraftRecipe(itemId: CapytorioItemId): CapytorioRecipeId | null {
  const direct = RECIPE_BY_ID.get(itemId);
  if (direct && direct.result === itemId && direct.pocketCraftable) {
    return direct.id;
  }
  for (const rec of RECIPE_BY_ID.values()) {
    if (rec.result === itemId && rec.pocketCraftable) return rec.id;
  }
  return null;
}

/**
 * Expands the exact raw materials (`iron_plate`, `copper_plate`, `stone`, `wood`) needed to pocket-craft
 * `count` units of `itemId` recursively from Factorio 2.1.26 `RECIPE_BY_ID`, honoring exact batch
 * outputs (`transport_belt` x2, `underground_belt` x2, `copper_cable` x2 surplus, `iron_gear_wheel` 2:1).
 */
export function computeRawMaterialsForItem(
  itemId: CapytorioItemId,
  count: number = 1
): RawMaterialRequirement {
  const req: RawMaterialRequirement = { iron_plate: 0, copper_plate: 0, stone: 0, wood: 0 };
  if (count <= 0) return req;
  const surplus = new Map<CapytorioItemId, number>();
  const visiting = new Set<CapytorioItemId>();

  const expand = (id: CapytorioItemId, qty: number): void => {
    if (qty <= 0) return;
    let needed = qty;
    const availSurplus = surplus.get(id) ?? 0;
    if (availSurplus > 0) {
      const take = Math.min(availSurplus, needed);
      surplus.set(id, availSurplus - take);
      needed -= take;
    }
    if (needed <= 0) return;

    if (id === 'iron_plate') {
      req.iron_plate += needed;
      return;
    }
    if (id === 'copper_plate') {
      req.copper_plate += needed;
      return;
    }
    if (id === 'stone') {
      req.stone += needed;
      return;
    }
    if (id === 'wood') {
      req.wood += needed;
      return;
    }

    if (visiting.has(id)) return;
    const rec = RECIPE_BY_ID.get(id);
    if (!rec || !rec.pocketCraftable) return;
    const resultCount = Math.max(1, rec.resultCount);
    const batches = Math.ceil(needed / resultCount);
    const produced = batches * resultCount;
    if (produced > needed) {
      surplus.set(id, (surplus.get(id) ?? 0) + (produced - needed));
    }
    visiting.add(id);
    for (let i = 0; i < rec.ingredients.length; i++) {
      const ing = rec.ingredients[i];
      expand(ing.item, ing.count * batches);
    }
    visiting.delete(id);
  };

  expand(itemId, count);
  return req;
}

export function gridToHeroLocalX(gx: number): number {
  return capytorioGridToWorldX(gx) - CAPYTORIO_WORLD_ORIGIN_X;
}

export function gridToHeroLocalZ(gz: number): number {
  return capytorioGridToWorldZ(gz) - CAPYTORIO_WORLD_ORIGIN_Z;
}

/**
 * Synchronizes both `engine.tutorialSausageDogPause` and `sausageDogSystem.setAutopilotTutorialActive`
 * cleanly on every status transition (`running`, `paused`, `paused_by_input`, `paused_by_distance`,
 * `completed`, `blocked`, `idle`) so Sausage Dogs consistently recall during active autopilot and
 * resume whenever the player pauses or completes a tutorial.
 */
export function syncTutorialAutopilotEngineState(
  engine: CapytorioFactoryEngine,
  active: boolean
): void {
  engine.tutorialSausageDogPause = active;
  engine.sausageDogSystem?.setAutopilotTutorialActive(active);
}

function humanizeTutorialTriggerTarget(raw: string | undefined): string {
  if (!raw) return 'target';
  const clean = raw.replace(/[_-]+/g, ' ').trim();
  return clean.length > 0 ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'target';
}

export function formatTutorialResearchTrigger(trigger: CapytorioResearchTrigger): string {
  const count = Math.max(1, Math.floor(trigger.count ?? 1));
  switch (trigger.type) {
    case 'mine-entity':
      return `Mine ${count} ${humanizeTutorialTriggerTarget(trigger.entity)}`;
    case 'craft-item':
      return `Craft ${count} ${humanizeTutorialTriggerTarget(trigger.item)}`;
    case 'build-entity':
      return count > 1
        ? `Build ${count} ${humanizeTutorialTriggerTarget(trigger.entity)}`
        : `Build ${humanizeTutorialTriggerTarget(trigger.entity)}`;
    case 'craft-fluid':
      return `Craft ${count} ${humanizeTutorialTriggerTarget(trigger.fluid)}`;
    case 'capture-spawner':
      return count > 1
        ? `Capture ${count} ${humanizeTutorialTriggerTarget(trigger.entity || 'spawner')}`
        : `Capture ${humanizeTutorialTriggerTarget(trigger.entity || 'spawner')}`;
    case 'send-item-to-orbit':
      return `Send ${count} ${humanizeTutorialTriggerTarget(trigger.item)} to orbit`;
    case 'create-space-platform':
      return 'Launch a Space platform starter pack';
    default:
      return `${humanizeTutorialTriggerTarget(trigger.type)} (${count})`;
  }
}

/**
 * Harvests any trees overlapping a `[gx..gx+w-1, gz..gz+h-1]` footprint right before machine/belt/pipe
 * placement so builders never fail on forest tiles.
 */
export function clearTreesForFootprint(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number
): void {
  const fastBuild = isTutorialTestFastBuildMode();
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      if (engine.hasTreeAt(gx + dx, gz + dz)) {
        const prevFallen = fastBuild ? engine.fallenTrees.length : 0;
        const prevSpilled = fastBuild ? engine.spilledItems.length : 0;
        engine.harvestTreeAt(gx + dx, gz + dz);
        if (fastBuild) {
          if (engine.fallenTrees.length > prevFallen) {
            engine.fallenTrees.length = prevFallen;
          }
          if (engine.spilledItems.length > prevSpilled) {
            engine.spilledItems.length = prevSpilled;
          }
        }
      }
    }
  }
}

/**
 * Places a planned machine using exact `computeMachineSizeForDir` footprints, clears overlapping trees,
 * applies optional `recipeId` and `chestSlotLimit`, and returns the engine placement result.
 */
export function placePlannedMachineOnEngine(
  engine: CapytorioFactoryEngine,
  build: PlannedMachineBuild,
  host?: StarterTutorialHost
): { ok: boolean; alreadyMatched: boolean; reason?: string } {
  const toolId = resolveTutorialToolId(build.machineType, build.toolId);
  const { w, h } = computeMachineSizeForDir(build.machineType, build.dir, toolId);
  clearTreesForFootprint(engine, build.gx, build.gz, w, h);

  const existing = engine.getMachineAt(build.gx, build.gz);
  if (
    existing &&
    existing.gx === build.gx &&
    existing.gz === build.gz &&
    existing.type === build.machineType &&
    (existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type]) === toolId
  ) {
    existing.tutorialRecipeBypass = true;
    if (build.recipeId && existing.type === 'assembler' && existing.recipeId !== build.recipeId) {
      withTutorialFreeBuild(engine, () =>
        engine.setAssemblerRecipeAt(build.gx, build.gz, build.recipeId!)
      );
    }
    if (
      build.chestSlotLimit !== undefined &&
      isCapytorioStorageChest(existing)
    ) {
      engine.setChestSlotLimitAt(build.gx, build.gz, build.chestSlotLimit);
    }
    if (
      build.inserterFilters &&
      build.inserterFilters.length > 0 &&
      existing.type === 'inserter'
    ) {
      engine.setInserterConfigAt(build.gx, build.gz, {
        filterMode: 'whitelist',
        filters: build.inserterFilters,
      });
    }
    if (build.splitterConfig && existing.type === 'splitter') {
      engine.setSplitterConfigAt(build.gx, build.gz, build.splitterConfig);
    }
    return { ok: true, alreadyMatched: true };
  }

  host?.setSelectedTool?.(toolId);
  const res = withTutorialFreeBuild(engine, () =>
    engine.placeMachine(
      toolId,
      build.gx,
      build.gz,
      build.dir,
      build.recipeId,
      Boolean(build.flipped)
    )
  );
  if (!res.ok) {
    return { ok: false, alreadyMatched: false, reason: res.reason };
  }
  const placed = res.machine ?? engine.getMachineAt(build.gx, build.gz);
  if (placed) {
    placed.tutorialRecipeBypass = true;
    if (build.recipeId && placed.type === 'assembler' && placed.recipeId !== build.recipeId) {
      withTutorialFreeBuild(engine, () =>
        engine.setAssemblerRecipeAt(build.gx, build.gz, build.recipeId!)
      );
    }
    if (
      build.chestSlotLimit !== undefined &&
      isCapytorioStorageChest(placed)
    ) {
      engine.setChestSlotLimitAt(build.gx, build.gz, build.chestSlotLimit);
    }
    if (
      build.inserterFilters &&
      build.inserterFilters.length > 0 &&
      placed.type === 'inserter'
    ) {
      engine.setInserterConfigAt(build.gx, build.gz, {
        filterMode: 'whitelist',
        filters: build.inserterFilters,
      });
    }
    if (build.splitterConfig && placed.type === 'splitter') {
      engine.setSplitterConfigAt(build.gx, build.gz, build.splitterConfig);
    }
  }
  host?.onMachinePlaced?.(build.gx, build.gz, build.machineType);
  return { ok: true, alreadyMatched: false };
}

// ============================================================================
// Shared LOS-Memoized Octile Hero Navigator (zero per-frame allocations)
// ============================================================================

export interface TutorialBuildFootprint {
  gx: number;
  gz: number;
  w: number;
  h: number;
  isSolid?: boolean;
}

export class TutorialHeroNavigator {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;

  private readonly heroPosScratch = { x: 0, z: 0 };
  private readonly heroGridScratch = { gx: 0, gz: 0, floatGx: 0, floatGz: 0 };
  private readonly startFloatScratch = { x: 0, z: 0 };
  private readonly walkTargetScratch: StarterTutorialWalkTarget = {
    localX: 0,
    localZ: 0,
    arriveRadius: 1.0,
    remainingMeters: 0,
  };

  private walkWaypoints: GridCoord[] = [];
  private walkWaypointIdx: number = 0;
  private walkGoalTile: GridCoord | null = null;
  private walkPathTopoRev: number = -1;
  private activeBuildGoalGx: number = Number.NaN;
  private activeBuildGoalGz: number = Number.NaN;
  private settledBuildGoalGx: number = Number.NaN;
  private settledBuildGoalGz: number = Number.NaN;
  private stuckCheckCalls: number = 0;
  private lastProgressX: number = Number.NaN;
  private lastProgressZ: number = Number.NaN;
  private losMemoGoalGx: number = Number.NaN;
  private losMemoGoalGz: number = Number.NaN;
  private losMemoHeroGx: number = Number.NaN;
  private losMemoHeroGz: number = Number.NaN;
  private losMemoTopoRev: number = -1;
  private losMemoResult: boolean = false;

  constructor(engine: CapytorioFactoryEngine, host: StarterTutorialHost) {
    this.engine = engine;
    this.host = host;
  }

  public reset(): void {
    this.walkWaypoints = [];
    this.walkWaypointIdx = 0;
    this.walkGoalTile = null;
    this.walkPathTopoRev = -1;
    this.activeBuildGoalGx = Number.NaN;
    this.activeBuildGoalGz = Number.NaN;
    this.settledBuildGoalGx = Number.NaN;
    this.settledBuildGoalGz = Number.NaN;
    this.stuckCheckCalls = 0;
    this.lastProgressX = Number.NaN;
    this.lastProgressZ = Number.NaN;
    this.invalidateLosMemo();
  }

  public invalidateLosMemo(): void {
    this.losMemoGoalGx = Number.NaN;
    this.losMemoGoalGz = Number.NaN;
    this.losMemoHeroGx = Number.NaN;
    this.losMemoHeroGz = Number.NaN;
    this.losMemoTopoRev = -1;
    this.losMemoResult = false;
  }

  public getHeroGrid(): { gx: number; gz: number; floatGx: number; floatGz: number } {
    this.host.getHeroLocalPos(this.heroPosScratch);
    // True continuous grid coordinates (without premature integer rounding)
    const floatGx = this.heroPosScratch.x / CAPYTORIO_TILE_SIZE;
    const floatGz = this.heroPosScratch.z / CAPYTORIO_TILE_SIZE;
    this.heroGridScratch.gx = Math.round(floatGx);
    this.heroGridScratch.gz = Math.round(floatGz);
    this.heroGridScratch.floatGx = floatGx;
    this.heroGridScratch.floatGz = floatGz;
    return this.heroGridScratch;
  }

  public distHeroToTile(gx: number, gz: number): number {
    const h = this.getHeroGrid();
    return Math.hypot(h.floatGx - gx, h.floatGz - gz);
  }

  /**
   * Ensures the hero is within `reachTiles` of `(gx, gz)` AND standing cleanly outside the
   * current building footprint (plus upcoming planned solid footprints when a clear exterior tile exists).
   * Returns `true` when already in a safe build position, or queues an obstacle-avoiding octile
   * path and returns `false` while walking.
   */
  public ensureHeroNear(
    gx: number,
    gz: number,
    reachTiles: number,
    standTargetOverride?: GridCoord | null,
    buildFootprint?: TutorialBuildFootprint | null,
    upcomingSolidKeys?: ReadonlySet<string>
  ): boolean {
    const h = this.getHeroGrid();
    const fpGx = buildFootprint ? buildFootprint.gx : gx;
    const fpGz = buildFootprint ? buildFootprint.gz : gz;
    const fpW = buildFootprint ? buildFootprint.w : 1;
    const fpH = buildFootprint ? buildFootprint.h : 1;
    const isSolidBuild = buildFootprint ? buildFootprint.isSolid !== false : false;
    const targetCx = fpGx + (fpW - 1) * 0.5;
    const targetCz = fpGz + (fpH - 1) * 0.5;
    const dist = Math.hypot(h.floatGx - targetCx, h.floatGz - targetCz);

    const inCurrentFootprint =
      buildFootprint != null &&
      isSolidBuild &&
      isHeroInFootprintOrPlannedSolid(h.floatGx, h.floatGz, fpGx, fpGz, fpW, fpH, 0.55);
    const inUpcomingSolid =
      !inCurrentFootprint &&
      buildFootprint != null &&
      isSolidBuild &&
      upcomingSolidKeys != null &&
      upcomingSolidKeys.size > 0 &&
      isHeroInFootprintOrPlannedSolid(
        h.floatGx,
        h.floatGz,
        fpGx,
        fpGz,
        fpW,
        fpH,
        0.55,
        upcomingSolidKeys
      );

    const sameBuildTarget = this.activeBuildGoalGx === gx && this.activeBuildGoalGz === gz;
    const atChosenStand =
      sameBuildTarget &&
      this.walkGoalTile != null &&
      Math.hypot(h.floatGx - this.walkGoalTile.gx, h.floatGz - this.walkGoalTile.gz) <= 0.5;

    // If hero is in reach, outside the current building footprint, and either outside upcoming
    // planned solids OR already standing at the best available exterior stand tile -> ready to place!
    if (dist <= reachTiles && !inCurrentFootprint && (!inUpcomingSolid || atChosenStand)) {
      if (this.settledBuildGoalGx !== gx || this.settledBuildGoalGz !== gz) {
        this.walkWaypoints = [];
        this.walkWaypointIdx = 0;
        this.walkGoalTile = null;
        this.activeBuildGoalGx = Number.NaN;
        this.activeBuildGoalGz = Number.NaN;
        this.settledBuildGoalGx = gx;
        this.settledBuildGoalGz = gz;
        this.stuckCheckCalls = 0;
      }
      return true;
    }

    this.settledBuildGoalGx = Number.NaN;
    this.settledBuildGoalGz = Number.NaN;

    const topoRev = this.engine.topologyRevision;

    // Detect stall against an obstacle and force an immediate A* replan
    let stalled = false;
    if (sameBuildTarget && this.walkWaypointIdx < this.walkWaypoints.length) {
      if (!Number.isFinite(this.lastProgressX)) {
        this.lastProgressX = this.heroPosScratch.x;
        this.lastProgressZ = this.heroPosScratch.z;
        this.stuckCheckCalls = 0;
      } else {
        this.stuckCheckCalls++;
        if (this.stuckCheckCalls >= 12) {
          const movedM = Math.hypot(
            this.heroPosScratch.x - this.lastProgressX,
            this.heroPosScratch.z - this.lastProgressZ
          );
          this.lastProgressX = this.heroPosScratch.x;
          this.lastProgressZ = this.heroPosScratch.z;
          this.stuckCheckCalls = 0;
          if (movedM < 0.18) {
            stalled = true;
          }
        }
      }
    }

    // Fast path: already walking on a valid path for this exact build target (zero per-tick recomputation!)
    if (
      !stalled &&
      sameBuildTarget &&
      this.walkPathTopoRev === topoRev &&
      this.walkGoalTile != null &&
      this.walkWaypointIdx < this.walkWaypoints.length
    ) {
      this.advanceWalkProgress();
      return false;
    }

    let safeStand: GridCoord | null = standTargetOverride ?? null;
    if (!safeStand && (buildFootprint != null || (upcomingSolidKeys && upcomingSolidKeys.size > 0))) {
      safeStand = findSafeTutorialStandTile(
        this.engine,
        fpGx,
        fpGz,
        fpW,
        fpH,
        h.floatGx,
        h.floatGz,
        reachTiles,
        upcomingSolidKeys,
        isSolidBuild
      );
    }

    const targetStandGx = safeStand ? safeStand.gx : gx;
    const targetStandGz = safeStand ? safeStand.gz : gz;

    const goal =
      safeStand ??
      findNearestWalkableHeroTile(
        this.engine,
        targetStandGx,
        targetStandGz,
        h.gx - targetStandGx,
        h.gz - targetStandGz,
        10
      ) ?? { gx: targetStandGx, gz: targetStandGz };
    this.walkGoalTile = goal;
    this.activeBuildGoalGx = gx;
    this.activeBuildGoalGz = gz;
    this.walkPathTopoRev = topoRev;
    this.lastProgressX = this.heroPosScratch.x;
    this.lastProgressZ = this.heroPosScratch.z;
    this.stuckCheckCalls = 0;

    // If the best exterior stand tile is already where the hero stands and hero is in reach & outside current footprint, allow immediately
    if (
      dist <= reachTiles &&
      !inCurrentFootprint &&
      Math.hypot(h.floatGx - goal.gx, h.floatGz - goal.gz) <= 0.5
    ) {
      this.walkWaypoints = [];
      this.walkWaypointIdx = 0;
      this.walkGoalTile = null;
      this.activeBuildGoalGx = Number.NaN;
      this.activeBuildGoalGz = Number.NaN;
      return true;
    }

    let clearLos: boolean;
    if (
      !stalled &&
      this.losMemoTopoRev === topoRev &&
      this.losMemoHeroGx === h.gx &&
      this.losMemoHeroGz === h.gz &&
      this.losMemoGoalGx === goal.gx &&
      this.losMemoGoalGz === goal.gz
    ) {
      clearLos = this.losMemoResult;
    } else {
      clearLos =
        !stalled &&
        hasClearHeroLineOfSight(this.engine, h.floatGx, h.floatGz, goal.gx, goal.gz, 0.44);
      this.losMemoHeroGx = h.gx;
      this.losMemoHeroGz = h.gz;
      this.losMemoGoalGx = goal.gx;
      this.losMemoGoalGz = goal.gz;
      this.losMemoTopoRev = topoRev;
      this.losMemoResult = clearLos;
    }

    if (clearLos) {
      this.walkWaypoints = [goal];
      this.walkWaypointIdx = 0;
    } else {
      this.startFloatScratch.x = h.floatGx;
      this.startFloatScratch.z = h.floatGz;
      const route = routeWalkableHeroPath(
        this.engine,
        { gx: h.gx, gz: h.gz },
        goal,
        safeStand ? 0 : 1,
        6500,
        this.startFloatScratch
      );
      this.walkWaypoints = route && route.length > 0 ? route : [goal];
      this.walkWaypointIdx = 0;
    }
    this.advanceWalkProgress();
    return false;
  }

  /**
   * Queues a continuous lookahead walk target ahead along a straight belt/pipe run without
   * clearing in-reach placement flow.
   */
  public setLookaheadTarget(targetTile: GridCoord, upcomingSolidKeys?: ReadonlySet<string>): void {
    const h = this.getHeroGrid();
    if (Math.hypot(h.floatGx - targetTile.gx, h.floatGz - targetTile.gz) <= 1.2) {
      return;
    }
    const topoRev = this.engine.topologyRevision;
    const preferred =
      upcomingSolidKeys && upcomingSolidKeys.has(tileKey(targetTile.gx, targetTile.gz))
        ? findSafeTutorialStandTile(
            this.engine,
            targetTile.gx,
            targetTile.gz,
            1,
            1,
            h.floatGx,
            h.floatGz,
            5,
            upcomingSolidKeys,
            false
          ) ?? targetTile
        : targetTile;
    if (
      this.walkPathTopoRev === topoRev &&
      this.walkGoalTile &&
      this.walkGoalTile.gx === preferred.gx &&
      this.walkGoalTile.gz === preferred.gz &&
      this.walkWaypointIdx < this.walkWaypoints.length
    ) {
      this.advanceWalkProgress();
      return;
    }
    const goal =
      findNearestWalkableHeroTile(
        this.engine,
        preferred.gx,
        preferred.gz,
        h.gx - preferred.gx,
        h.gz - preferred.gz,
        6
      ) ?? preferred;
    this.walkGoalTile = goal;
    this.walkPathTopoRev = topoRev;
    if (hasClearHeroLineOfSight(this.engine, h.floatGx, h.floatGz, goal.gx, goal.gz, 0.44)) {
      this.walkWaypoints = [goal];
      this.walkWaypointIdx = 0;
    } else {
      this.startFloatScratch.x = h.floatGx;
      this.startFloatScratch.z = h.floatGz;
      const route = routeWalkableHeroPath(
        this.engine,
        { gx: h.gx, gz: h.gz },
        goal,
        1,
        6500,
        this.startFloatScratch
      );
      this.walkWaypoints = route && route.length > 0 ? route : [goal];
      this.walkWaypointIdx = 0;
    }
    this.advanceWalkProgress();
  }

  public advanceWalkProgress(): void {
    if (this.walkWaypointIdx >= this.walkWaypoints.length) return;
    const h = this.getHeroGrid();
    while (this.walkWaypointIdx < this.walkWaypoints.length) {
      const wp = this.walkWaypoints[this.walkWaypointIdx];
      const d = Math.hypot(h.floatGx - wp.gx, h.floatGz - wp.gz);
      const isLast = this.walkWaypointIdx === this.walkWaypoints.length - 1;
      if (d <= (isLast ? 0.32 : 1.05)) {
        this.walkWaypointIdx++;
      } else {
        break;
      }
    }
  }

  public getWalkTarget(isRunning: boolean): StarterTutorialWalkTarget | null {
    if (!isRunning || this.walkWaypointIdx >= this.walkWaypoints.length) return null;
    this.advanceWalkProgress();
    if (this.walkWaypointIdx >= this.walkWaypoints.length) return null;

    const wp = this.walkWaypoints[this.walkWaypointIdx];
    const h = this.getHeroGrid();
    let remTiles = Math.hypot(wp.gx - h.floatGx, wp.gz - h.floatGz);
    for (let i = this.walkWaypointIdx; i + 1 < this.walkWaypoints.length; i++) {
      const a = this.walkWaypoints[i];
      const b = this.walkWaypoints[i + 1];
      remTiles += Math.hypot(b.gx - a.gx, b.gz - a.gz);
    }

    this.walkTargetScratch.localX = gridToHeroLocalX(wp.gx);
    this.walkTargetScratch.localZ = gridToHeroLocalZ(wp.gz);
    this.walkTargetScratch.arriveRadius =
      this.walkWaypointIdx === this.walkWaypoints.length - 1 ? 0.7 : 0.95;
    this.walkTargetScratch.remainingMeters = remTiles * CAPYTORIO_TILE_SIZE;
    return this.walkTargetScratch;
  }
}

// ============================================================================
// Shared Step Undo / Resume Checkpoint Journal
// ============================================================================

export interface ExecutedTutorialStepRecord {
  phaseIndex: number;
  actionIndex: number;
  label: string;
  historyCountBefore: number;
}

export class TutorialUndoJournal {
  private readonly engine: CapytorioFactoryEngine;
  private steps: ExecutedTutorialStepRecord[] = [];
  private activeActionHistoryStart: number | null = null;

  constructor(engine: CapytorioFactoryEngine) {
    this.engine = engine;
  }

  public reset(): void {
    this.steps = [];
    this.activeActionHistoryStart = null;
  }

  public beginActionBatch(): void {
    if (this.activeActionHistoryStart === null) {
      this.activeActionHistoryStart = this.engine.getUndoCount();
    }
  }

  public clearActiveActionBatch(): void {
    this.activeActionHistoryStart = null;
  }

  public commitCompletedStep(phaseIndex: number, actionIndex: number, label: string): void {
    const startCount = this.activeActionHistoryStart ?? this.engine.getUndoCount();
    this.steps.push({
      phaseIndex,
      actionIndex,
      label,
      historyCountBefore: startCount,
    });
    this.activeActionHistoryStart = null;
  }

  public canUndoStep(): boolean {
    if (this.activeActionHistoryStart !== null) {
      if (this.engine.getUndoCount() > this.activeActionHistoryStart) {
        return true;
      }
    }
    return this.steps.length > 0;
  }

  public getNextUndoStepLabel(currentActionLabel?: string | null): string | null {
    if (
      this.activeActionHistoryStart !== null &&
      this.engine.getUndoCount() > this.activeActionHistoryStart &&
      currentActionLabel
    ) {
      return currentActionLabel;
    }
    if (this.steps.length === 0) return null;
    return this.steps[this.steps.length - 1].label;
  }

  /**
   * Rolls back either the in-progress partial action (if it already mutated engine history) OR
   * the most recently completed step, returning the `(phaseIndex, actionIndex)` cursor to restore.
   */
  public undoLastStep(
    currentPhaseIndex: number,
    currentActionIndex: number,
    currentActionLabel?: string | null
  ): {
    ok: boolean;
    label: string;
    changedCount: number;
    restorePhaseIndex: number;
    restoreActionIndex: number;
  } {
    // 1. If the currently executing action already placed buildings/belts, roll it back cleanly first
    if (
      this.activeActionHistoryStart !== null &&
      this.engine.getUndoCount() > this.activeActionHistoryStart
    ) {
      const targetUndo = this.activeActionHistoryStart;
      let changedCount = 0;
      let guard = 0;
      while (this.engine.getUndoCount() > targetUndo && guard < 256) {
        const res = this.engine.undoLastAction();
        if (!res.ok) break;
        changedCount += Math.max(1, res.changedCount);
        guard++;
      }
      this.activeActionHistoryStart = null;
      return {
        ok: true,
        label: currentActionLabel ?? 'Current step',
        changedCount,
        restorePhaseIndex: currentPhaseIndex,
        restoreActionIndex: currentActionIndex,
      };
    }

    // 2. Otherwise roll back the last completed step
    const rec = this.steps.pop();
    if (!rec) {
      return {
        ok: false,
        label: '',
        changedCount: 0,
        restorePhaseIndex: currentPhaseIndex,
        restoreActionIndex: currentActionIndex,
      };
    }

    let changedCount = 0;
    let guard = 0;
    while (this.engine.getUndoCount() > rec.historyCountBefore && guard < 512) {
      const res = this.engine.undoLastAction();
      if (!res.ok) break;
      changedCount += Math.max(1, res.changedCount);
      guard++;
    }
    this.activeActionHistoryStart = null;
    return {
      ok: true,
      label: rec.label,
      changedCount,
      restorePhaseIndex: rec.phaseIndex,
      restoreActionIndex: rec.actionIndex,
    };
  }
}

// ============================================================================
// Shared Smart Belt & Pipe Drag Executors (real SmartBeltDragSession + lookahead)
// ============================================================================

export interface BeltDragStepCallbacks {
  ensurePocketItem(itemId: CapytorioItemId): boolean;
  onPlacedCount(delta: number): void;
  onBeacon(gx: number, gz: number, kind: StarterTutorialBeaconKind): void;
  onActionDetail(detail: string): void;
  softAvoidRunways?: ReadonlySet<string>;
  longitudinalAvoidDir?: CapytorioDirection;
}

/**
 * Stateful executor for `PlannedBeltDrag` actions using `CapytorioFactoryEngine`'s real
 * `createSmartBeltDragSession` / `stepSmartBeltDrag` pipeline, straight-run lookahead hero
 * walking, underground belt pairs, and dynamic re-routing when obstacles appear.
 */
export class TutorialSmartBeltExecutor {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;
  private readonly nav: TutorialHeroNavigator;

  private activeAction: PlannedBeltDrag | null = null;
  private activePath: GridCoord[] = [];
  private activeTunnels: PlannedTunnelPair[] = [];
  private tunnelEntryByKey = new Map<string, PlannedTunnelPair>();
  private tunnelExitByKey = new Map<string, PlannedTunnelPair>();
  private tunnelTileKeys = new Set<string>();
  private cursor: number = 0;
  private dragSession: SmartBeltDragSession | null = null;
  private rerouteCount: number = 0;

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    nav: TutorialHeroNavigator
  ) {
    this.engine = engine;
    this.host = host;
    this.nav = nav;
  }

  public reset(): void {
    this.dragSession = null;
    this.activeAction = null;
    this.activePath = [];
    this.activeTunnels = [];
    this.tunnelEntryByKey.clear();
    this.tunnelExitByKey.clear();
    this.tunnelTileKeys.clear();
    this.cursor = 0;
    this.rerouteCount = 0;
  }

  public isActiveFor(action: PlannedBeltDrag): boolean {
    return this.activeAction === action;
  }

  private initAction(action: PlannedBeltDrag): void {
    this.reset();
    this.activeAction = action;
    this.activePath = action.path.map((p) => ({ gx: p.gx, gz: p.gz }));
    this.activeTunnels = action.tunnels ? [...action.tunnels] : [];
    this.rebuildTunnelLookups();
    this.cursor = 0;
  }

  private rebuildTunnelLookups(): void {
    this.tunnelEntryByKey.clear();
    this.tunnelExitByKey.clear();
    this.tunnelTileKeys.clear();
    for (let i = 0; i < this.activeTunnels.length; i++) {
      const t = this.activeTunnels[i];
      const ek = tileKey(t.entry.gx, t.entry.gz);
      const xk = tileKey(t.exit.gx, t.exit.gz);
      this.tunnelEntryByKey.set(ek, t);
      this.tunnelExitByKey.set(xk, t);
      this.tunnelTileKeys.add(ek);
      this.tunnelTileKeys.add(xk);
    }
  }

  private computeTileDirection(
    index: number,
    finalDirOverride?: CapytorioDirection
  ): CapytorioDirection {
    const path = this.activePath;
    if (index < path.length - 1) {
      const a = path[index];
      const b = path[index + 1];
      const dx = b.gx - a.gx;
      const dz = b.gz - a.gz;
      if (dx > 0) return 1;
      if (dx < 0) return 3;
      if (dz > 0) return 2;
      if (dz < 0) return 0;
    }
    if (finalDirOverride !== undefined) return finalDirOverride;
    if (index > 0) {
      const a = path[index - 1];
      const b = path[index];
      const dx = b.gx - a.gx;
      const dz = b.gz - a.gz;
      if (dx > 0) return 1;
      if (dx < 0) return 3;
      if (dz > 0) return 2;
      if (dz < 0) return 0;
    }
    return 1;
  }

  /**
   * Advances one step of `action` (or up to 4 consecutive in-reach straight surface belt tiles
   * per tick at `4x` fast-forward so long trunk runs match true 4x speed).
   * Returns `{ done, cooldownSec, blockedReason? }`.
   */
  public step(
    action: PlannedBeltDrag,
    speed: StarterTutorialSpeed,
    reachTiles: number,
    callbacks: BeltDragStepCallbacks
  ): { done: boolean; cooldownSec: number; blockedReason?: string } {
    const first = this.stepOnce(action, speed, reachTiles, callbacks);
    if (first.done || !first.placedStraightSurface || speed < 4) {
      return { done: first.done, cooldownSec: first.cooldownSec, blockedReason: first.blockedReason };
    }
    let last = first;
    for (let burst = 0; burst < 5; burst++) {
      if (this.cursor >= this.activePath.length - 1) break;
      const nextTile = this.activePath[this.cursor];
      const nextKey = tileKey(nextTile.gx, nextTile.gz);
      if (this.tunnelTileKeys.has(nextKey)) break;
      const nextStraightEnd = findStraightBeltRunEndIndex(
        this.activePath,
        this.cursor,
        this.tunnelTileKeys
      );
      if (
        this.cursor >= nextStraightEnd ||
        !isStraightBeltDragStep(this.activePath, this.cursor, nextStraightEnd, this.tunnelTileKeys)
      ) {
        break;
      }
      if (!this.nav.ensureHeroNear(nextTile.gx, nextTile.gz, reachTiles)) {
        break;
      }
      const nextExisting = this.engine.getMachineAt(nextTile.gx, nextTile.gz);
      if (nextExisting && nextExisting.type !== 'belt') {
        break;
      }
      last = this.stepOnce(action, speed, reachTiles, callbacks);
      if (last.done || !last.placedStraightSurface) {
        break;
      }
    }
    return { done: last.done, cooldownSec: last.cooldownSec, blockedReason: last.blockedReason };
  }

  private stepOnce(
    action: PlannedBeltDrag,
    speed: StarterTutorialSpeed,
    reachTiles: number,
    callbacks: BeltDragStepCallbacks
  ): { done: boolean; cooldownSec: number; blockedReason?: string; placedStraightSurface: boolean } {
    if (this.activeAction !== action) {
      this.initAction(action);
    }

    if (this.cursor >= this.activePath.length) {
      this.reset();
      return { done: true, cooldownSec: 0, placedStraightSurface: false };
    }

    const tile = this.activePath[this.cursor];
    const k = tileKey(tile.gx, tile.gz);
    const tEntry = this.tunnelEntryByKey.get(k);
    const tExit = this.tunnelExitByKey.get(k);
    const isTunnel = Boolean(tEntry || tExit);

    callbacks.onBeacon(tile.gx, tile.gz, 'build');
    callbacks.onActionDetail(`${action.label} (${this.cursor + 1}/${this.activePath.length})`);

    // Lookahead walking along straight belt runs so the Capybara glides smoothly while placing
    const straightEnd = findStraightBeltRunEndIndex(
      this.activePath,
      this.cursor,
      this.tunnelTileKeys
    );
    const isStraight =
      !isTunnel &&
      isStraightBeltDragStep(this.activePath, this.cursor, straightEnd, this.tunnelTileKeys);

    if (!this.nav.ensureHeroNear(tile.gx, tile.gz, reachTiles)) {
      return { done: false, cooldownSec: 0, placedStraightSurface: false };
    }
    if (isStraight && straightEnd > this.cursor + 2) {
      const lookIdx = Math.min(straightEnd, this.cursor + 5);
      this.nav.setLookaheadTarget(this.activePath[lookIdx]);
    }

    // Ensure required item (underground_belt for tunnels, transport_belt for surface tiles)
    const neededTool: CapytorioItemId = isTunnel ? 'underground_belt' : 'transport_belt';
    if (!callbacks.ensurePocketItem(neededTool)) {
      return { done: false, cooldownSec: 0, placedStraightSurface: false };
    }

    clearTreesForFootprint(this.engine, tile.gx, tile.gz, 1, 1);

    if (isTunnel) {
      this.dragSession = null;
      const tunnelPair = tEntry ?? tExit!;
      // Only orient the preceding belt into a tunnel entry when the approach is strictly inline
      // (never rotate a perpendicular belt into the side of an underground hood!)
      if (tEntry && this.cursor > 0) {
        const prev = this.activePath[this.cursor - 1];
        const prevM = this.engine.getMachineAt(prev.gx, prev.gz);
        if (prevM && prevM.type === 'belt') {
          const dx = tile.gx - prev.gx;
          const dz = tile.gz - prev.gz;
          if (Math.abs(dx) + Math.abs(dz) === 1) {
            const stepDir: CapytorioDirection = dx > 0 ? 1 : dx < 0 ? 3 : dz > 0 ? 2 : 0;
            if (stepDir === tunnelPair.dir) {
              prevM.dir = stepDir;
            }
          }
        }
      }
      const existing = this.engine.getMachineAt(tile.gx, tile.gz);
      if (existing && existing.type === 'tunnel' && existing.dir === tunnelPair.dir) {
        this.cursor++;
        if (this.cursor >= this.activePath.length) {
          this.reset();
          return { done: true, cooldownSec: computeTutorialBeltStepCooldownSec(false, speed), placedStraightSurface: false };
        }
        return { done: false, cooldownSec: computeTutorialBeltStepCooldownSec(false, speed), placedStraightSurface: false };
      }
      this.host.setSelectedTool?.('underground_belt');
      const res = withTutorialFreeBuild(this.engine, () =>
        this.engine.placeMachine('underground_belt', tile.gx, tile.gz, tunnelPair.dir)
      );
      if (res.ok) {
        callbacks.onPlacedCount(1);
        this.host.onMachinePlaced?.(tile.gx, tile.gz, 'tunnel');
      }
      this.cursor++;
      if (this.cursor >= this.activePath.length) {
        this.reset();
        return { done: true, cooldownSec: computeTutorialBeltStepCooldownSec(false, speed), placedStraightSurface: false };
      }
      return { done: false, cooldownSec: computeTutorialBeltStepCooldownSec(false, speed), placedStraightSurface: false };
    }

    // Surface transport belt tile: drive real SmartBeltDragSession and enforce exact planned dir!
    const dir = this.computeTileDirection(this.cursor, action.finalDirOverride);
    const existing = this.engine.getMachineAt(tile.gx, tile.gz);
    let existingIsForeignCrossingBelt = false;
    if (existing && existing.type === 'belt' && existing.dir !== dir && this.cursor > 0) {
      const prevTile = this.activePath[this.cursor - 1];
      const exDx = existing.dir === 1 ? 1 : existing.dir === 3 ? -1 : 0;
      const exDz = existing.dir === 2 ? 1 : existing.dir === 0 ? -1 : 0;
      const backGx = tile.gx - exDx;
      const backGz = tile.gz - exDz;
      const backM = this.engine.getMachineAt(backGx, backGz);
      const fedFromForeignBack =
        Boolean(
          backM &&
            (backM.type === 'belt' || backM.type === 'tunnel' || backM.type === 'splitter') &&
            backM.dir === existing.dir &&
            (backGx !== prevTile.gx || backGz !== prevTile.gz)
        );
      if (fedFromForeignBack || existing.beltItems.length > 0) {
        existingIsForeignCrossingBelt = true;
      }
    }
    if (existing && existing.type === 'belt' && !existingIsForeignCrossingBelt) {
      existing.dir = dir;
      this.dragSession = this.engine.createSmartBeltDragSession(
        'transport_belt',
        tile.gx,
        tile.gz,
        true,
        false,
        false
      );
      this.cursor++;
      if (this.cursor >= this.activePath.length) {
        this.reset();
        return { done: true, cooldownSec: computeTutorialBeltStepCooldownSec(isStraight, speed), placedStraightSurface: isStraight };
      }
      return { done: false, cooldownSec: computeTutorialBeltStepCooldownSec(isStraight, speed), placedStraightSurface: isStraight };
    }

    if (existing && (existing.type !== 'belt' || existingIsForeignCrossingBelt)) {
      // Obstacle (or live foreign crossing belt) appeared mid-drag — dynamically re-route remaining path once or twice
      if (this.rerouteCount < 2 && this.cursor > 0 && this.cursor < this.activePath.length - 1) {
        this.rerouteCount++;
        this.dragSession = null;
        const prevTile = this.activePath[this.cursor - 1];
        const prevM = this.engine.getMachineAt(prevTile.gx, prevTile.gz);
        // Never start a reroute turning off a tunnel exit — step 1 tile straight ahead of the tunnel first
        const fromTile: GridCoord =
          prevM && prevM.type === 'tunnel'
            ? {
                gx: prevTile.gx + (prevM.dir === 1 ? 1 : prevM.dir === 3 ? -1 : 0),
                gz: prevTile.gz + (prevM.dir === 2 ? 1 : prevM.dir === 0 ? -1 : 0),
              }
            : prevTile;
        const goalTile = this.activePath[this.activePath.length - 1];
        const rerouteOreAllow = isSolidOreTile(fromTile.gx, fromTile.gz)
          ? computeAllowedOreExitTiles(fromTile, undefined, 24, this.engine)
          : undefined;
        const rerouted = routeBeltWithTunnels(
          this.engine,
          fromTile,
          goalTile,
          new Set<string>(),
          true,
          30000,
          4,
          callbacks.softAvoidRunways,
          callbacks.longitudinalAvoidDir !== undefined ? 36 : 14,
          rerouteOreAllow,
          undefined,
          undefined,
          callbacks.longitudinalAvoidDir
        );
        if (rerouted && rerouted.path.length > 1) {
          if (prevM && prevM.type === 'belt' && fromTile === prevTile) {
            const nextStep = rerouted.path[1];
            const ndx = nextStep.gx - prevTile.gx;
            const ndz = nextStep.gz - prevTile.gz;
            if (Math.abs(ndx) + Math.abs(ndz) === 1) {
              const nextDir: CapytorioDirection = ndx > 0 ? 1 : ndx < 0 ? 3 : ndz > 0 ? 2 : 0;
              const nextIsPerpTunnel = rerouted.tunnels.some(
                (t) =>
                  t.entry.gx === nextStep.gx &&
                  t.entry.gz === nextStep.gz &&
                  t.dir !== nextDir
              );
              if (!nextIsPerpTunnel) {
                prevM.dir = nextDir;
              }
            }
          }
          this.activePath =
            prevM && prevM.type === 'tunnel' ? rerouted.path : rerouted.path.slice(1);
          this.activeTunnels = rerouted.tunnels;
          this.rebuildTunnelLookups();
          this.cursor = 0;
          return { done: false, cooldownSec: 0, placedStraightSurface: false };
        }
      }
      this.cursor++;
      if (this.cursor >= this.activePath.length) {
        this.reset();
        return { done: true, cooldownSec: 0, placedStraightSurface: false };
      }
      return { done: false, cooldownSec: computeTutorialBeltStepCooldownSec(false, speed), placedStraightSurface: false };
    }

    this.host.setSelectedTool?.('transport_belt');
    let placedOk = false;
    withTutorialFreeBuild(this.engine, () => {
      if (!this.dragSession) {
        const direct = this.engine.placeMachine('transport_belt', tile.gx, tile.gz, dir);
        placedOk = direct.ok;
        if (placedOk) {
          this.dragSession = this.engine.createSmartBeltDragSession(
            'transport_belt',
            tile.gx,
            tile.gz,
            true,
            false,
            false
          );
        }
      } else {
        const stepRes = this.engine.stepSmartBeltDrag(this.dragSession, tile.gx, tile.gz);
        placedOk = stepRes.placedDelta > 0 || Boolean(this.engine.getMachineAt(tile.gx, tile.gz));
        if (!placedOk) {
          this.dragSession = null;
        }
      }

      // Fallback direct placement if drag step didn't reach an isolated/post-tunnel tile
      if (!placedOk) {
        const direct = this.engine.placeMachine('transport_belt', tile.gx, tile.gz, dir);
        placedOk = direct.ok;
        if (placedOk) {
          this.dragSession = this.engine.createSmartBeltDragSession(
            'transport_belt',
            tile.gx,
            tile.gz,
            true,
            false,
            false
          );
        }
      }
    });

    // Always align placed surface belt to exact planned outgoing direction (handles corners, pre-tunnels, and finalDirOverride)
    const placedBelt = this.engine.getMachineAt(tile.gx, tile.gz);
    if (placedBelt && placedBelt.type === 'belt') {
      placedBelt.dir = dir;
    }

    if (placedOk) {
      callbacks.onPlacedCount(1);
      this.host.onMachinePlaced?.(tile.gx, tile.gz, 'belt');
    }

    this.cursor++;
    if (this.cursor >= this.activePath.length) {
      this.reset();
      return { done: true, cooldownSec: computeTutorialBeltStepCooldownSec(isStraight, speed), placedStraightSurface: isStraight };
    }
    return { done: false, cooldownSec: computeTutorialBeltStepCooldownSec(isStraight, speed), placedStraightSurface: isStraight };
  }
}

/**
 * Stateful executor for `PlannedPipeDrag` actions supporting both surface `pipe` segments
 * and `pipe_to_ground` underground jumps via `SmartPipeDragSession`.
 */
export class TutorialSmartPipeExecutor {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;
  private readonly nav: TutorialHeroNavigator;

  private activeAction: PlannedPipeDrag | null = null;
  private tunnelEntryByKey = new Map<string, PlannedTunnelPair>();
  private tunnelExitByKey = new Map<string, PlannedTunnelPair>();
  private cursor: number = 0;
  private dragSession: SmartPipeDragSession | null = null;

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    nav: TutorialHeroNavigator
  ) {
    this.engine = engine;
    this.host = host;
    this.nav = nav;
  }

  public reset(): void {
    this.dragSession = null;
    this.activeAction = null;
    this.tunnelEntryByKey.clear();
    this.tunnelExitByKey.clear();
    this.cursor = 0;
  }

  private initAction(action: PlannedPipeDrag): void {
    this.reset();
    this.activeAction = action;
    for (let i = 0; i < action.tunnels.length; i++) {
      const t = action.tunnels[i];
      this.tunnelEntryByKey.set(tileKey(t.entry.gx, t.entry.gz), t);
      this.tunnelExitByKey.set(tileKey(t.exit.gx, t.exit.gz), t);
    }
    this.cursor = 0;
  }

  public step(
    action: PlannedPipeDrag,
    speed: StarterTutorialSpeed,
    reachTiles: number,
    callbacks: BeltDragStepCallbacks
  ): { done: boolean; cooldownSec: number } {
    if (this.activeAction !== action) {
      this.initAction(action);
    }
    if (this.cursor >= action.path.length) {
      this.reset();
      return { done: true, cooldownSec: 0 };
    }

    const tile = action.path[this.cursor];
    const k = tileKey(tile.gx, tile.gz);
    const tEntry = this.tunnelEntryByKey.get(k);
    const tExit = this.tunnelExitByKey.get(k);
    const isUnderground = Boolean(tEntry || tExit);

    callbacks.onBeacon(tile.gx, tile.gz, 'build');
    callbacks.onActionDetail(`${action.label} (${this.cursor + 1}/${action.path.length})`);

    if (!this.nav.ensureHeroNear(tile.gx, tile.gz, reachTiles)) {
      return { done: false, cooldownSec: 0 };
    }

    const toolId: CapytorioItemId = isUnderground ? 'pipe_to_ground' : 'pipe';
    if (!callbacks.ensurePocketItem(toolId)) {
      return { done: false, cooldownSec: 0 };
    }

    clearTreesForFootprint(this.engine, tile.gx, tile.gz, 1, 1);

    if (isUnderground) {
      this.dragSession = null;
      const pair = tEntry ?? tExit!;
      const dir: CapytorioDirection = tEntry ? pair.dir : (((pair.dir + 2) & 3) as CapytorioDirection);
      this.host.setSelectedTool?.('pipe_to_ground');
      const res = withTutorialFreeBuild(this.engine, () =>
        this.engine.placeMachine('pipe_to_ground', tile.gx, tile.gz, dir)
      );
      if (res.ok) {
        callbacks.onPlacedCount(1);
        this.host.onMachinePlaced?.(tile.gx, tile.gz, 'chest');
      }
      this.cursor++;
      if (this.cursor >= action.path.length) {
        this.reset();
        return { done: true, cooldownSec: computeTutorialBeltStepCooldownSec(false, speed) };
      }
      return { done: false, cooldownSec: computeTutorialBeltStepCooldownSec(false, speed) };
    }

    const existing = this.engine.getMachineAt(tile.gx, tile.gz);
    if (!existing) {
      this.host.setSelectedTool?.('pipe');
      let placedOk = false;
      withTutorialFreeBuild(this.engine, () => {
        if (!this.dragSession) {
          this.dragSession = this.engine.createSmartPipeDragSession('pipe', tile.gx, tile.gz);
          placedOk = Boolean(this.engine.getMachineAt(tile.gx, tile.gz));
        } else {
          const stepRes = this.engine.stepSmartPipeDrag(this.dragSession, tile.gx, tile.gz);
          placedOk = stepRes.placedDelta > 0 || Boolean(this.engine.getMachineAt(tile.gx, tile.gz));
          if (!placedOk) {
            this.dragSession = null;
          }
        }
        if (!placedOk) {
          const direct = this.engine.placeMachine('pipe', tile.gx, tile.gz, 0);
          placedOk = direct.ok;
        }
      });
      if (placedOk) {
        callbacks.onPlacedCount(1);
        this.host.onMachinePlaced?.(tile.gx, tile.gz, 'chest');
      }
    }

    this.cursor++;
    if (this.cursor >= action.path.length) {
      this.reset();
      return { done: true, cooldownSec: computeTutorialBeltStepCooldownSec(true, speed) };
    }
    return { done: false, cooldownSec: computeTutorialBeltStepCooldownSec(true, speed) };
  }
}

// ============================================================================
// Shared Smart Belt Orange Cleaner (prevents fallen tree fruit from jamming belts)
// ============================================================================

/**
 * Scoops stray `'orange'` items (dropped by felled trees) off conveyor belts, tunnels, and splitters
 * within `reachTiles` of `(heroGx, heroGz)` into the player's pocket, plus any loose `'orange'`
 * spilled items sitting directly over a belt within reach. Returns the count of oranges cleared.
 */
export function clearFallenOrangesOnBeltsInReach(
  engine: CapytorioFactoryEngine,
  heroGx: number,
  heroGz: number,
  reachTiles: number,
  skipBeltScan: boolean = false
): number {
  let cleared = 0;
  const maxDistSq = reachTiles * reachTiles;

  if (!skipBeltScan) {
    const belts = engine.getBeltLikeMachines();
    for (let bi = 0; bi < belts.length; bi++) {
      const m = belts[bi];
      const items = m.beltItems;
      if (!items || items.length === 0) continue;
      const dx = m.gx - heroGx;
      const dz = m.gz - heroGz;
      if (dx * dx + dz * dz > maxDistSq) continue;

      let removedOnTile = 0;
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].item === 'orange') {
          removedOnTile += items[i].stackCount ?? 1;
          items.splice(i, 1);
        }
      }
      if (removedOnTile > 0) {
        cleared += removedOnTile;
        engine.beltOrangeCount = Math.max(0, engine.beltOrangeCount - removedOnTile);
        engine.wakeBeltAreaAt(m.gx, m.gz);
      }
    }
  }

  // Also tidy loose fallen oranges currently resting directly on top of a belt tile within reach
  const spilled = engine.spilledItems;
  if (spilled && spilled.length > 0) {
    const maxMetersSq = reachTiles * CAPYTORIO_TILE_SIZE * (reachTiles * CAPYTORIO_TILE_SIZE);
    const heroLx = heroGx * CAPYTORIO_TILE_SIZE;
    const heroLz = heroGz * CAPYTORIO_TILE_SIZE;
    for (let i = spilled.length - 1; i >= 0; i--) {
      const sp = spilled[i];
      if (sp.item !== 'orange') continue;
      const dlx = sp.lx - heroLx;
      const dlz = sp.lz - heroLz;
      if (dlx * dlx + dlz * dlz > maxMetersSq) continue;
      const gx = Math.round(sp.lx / CAPYTORIO_TILE_SIZE);
      const gz = Math.round(sp.lz / CAPYTORIO_TILE_SIZE);
      const m = engine.getMachineAt(gx, gz);
      if (m && (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter')) {
        if (engine.removeSpilledItemAt(i)) {
          cleared++;
        }
      }
    }
  }

  if (cleared > 0) {
    engine.addPocketItem('orange', cleared);
  }
  return cleared;
}

/**
 * Finds the nearest conveyor belt, tunnel, or splitter carrying one or more fallen `'orange'` items
 * within `maxRangeTiles` of `(nearGx, nearGz)`. Returns `null` when all belts are clear.
 */
export function findNearestBeltWithFallenOrange(
  engine: CapytorioFactoryEngine,
  nearGx: number,
  nearGz: number,
  maxRangeTiles: number = 140,
  skipTileKeys?: ReadonlyMap<string, number>
): GridCoord | null {
  let bestGx = 0;
  let bestGz = 0;
  let bestDistSq = maxRangeTiles * maxRangeTiles;
  let found = false;

  const belts = engine.getBeltLikeMachines();
  for (let bi = 0; bi < belts.length; bi++) {
    const m = belts[bi];
    const items = m.beltItems;
    if (!items || items.length === 0) continue;
    let hasOrange = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].item === 'orange') {
        hasOrange = true;
        break;
      }
    }
    if (!hasOrange) continue;
    if (skipTileKeys && skipTileKeys.has(tileKey(m.gx, m.gz))) continue;
    const dx = m.gx - nearGx;
    const dz = m.gz - nearGz;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      bestGx = m.gx;
      bestGz = m.gz;
      found = true;
    }
  }

  return found ? { gx: bestGx, gz: bestGz } : null;
}

export interface BeltOrangeCleanerCallbacks {
  ensureHeroNear(gx: number, gz: number, reachTiles: number): boolean;
  onBeacon?(gx: number, gz: number, kind: StarterTutorialBeaconKind): void;
  onDetail?(detail: string): void;
}

/**
 * Stateful shared helper that keeps tutorial factories free of fallen-tree orange belt jams:
 * - Opportunistically scoops any belt oranges within hero reach as the Capybara builds & walks.
 * - Periodically scans the factory for distant belts jammed by fallen oranges, walks over to
 *   pick them up into the player's pocket, and immediately hands control back to the tutorial.
 * - Fast-skips full `engine.machines` scans in O(1) once a baseline scan confirms zero oranges
 *   and `engine.beltOrangeCount === 0 && spilledItems.length === 0 && fallenTrees.length === 0`.
 */
export class TutorialBeltOrangeCleaner {
  private readonly engine: CapytorioFactoryEngine;
  private nearSweepTimerSec = 0;
  private globalScanTimerSec = 0;
  private detourCooldownSec = 0;
  private activeTarget: GridCoord | null = null;
  private detourElapsedSec = 0;
  private hasCompletedZeroOrangeBaselineScan = false;
  private readonly skippedTileCooldowns = new Map<string, number>();

  constructor(engine: CapytorioFactoryEngine) {
    this.engine = engine;
  }

  public reset(): void {
    this.nearSweepTimerSec = 0;
    this.globalScanTimerSec = 0;
    this.detourCooldownSec = 0;
    this.activeTarget = null;
    this.detourElapsedSec = 0;
    this.hasCompletedZeroOrangeBaselineScan = false;
    this.skippedTileCooldowns.clear();
  }

  public isDetourActive(): boolean {
    return this.activeTarget !== null;
  }

  /**
   * Advances belt-orange hygiene. Returns `true` when the Capybara is actively detouring to
   * clear a clogged belt (caller should pause its primary action until this returns `false`).
   *
   * `maxDetourRangeTiles` defaults to `36` so active construction only detours for nearby
   * jams rather than abandoning a wing to chase a moving orange 100+ tiles across the map;
   * idle verification phases can pass `140` for a full-factory sweep.
   */
  public step(
    heroGx: number,
    heroGz: number,
    reachTiles: number,
    effDt: number,
    allowDetour: boolean,
    callbacks: BeltOrangeCleanerCallbacks,
    maxDetourRangeTiles: number = 36
  ): boolean {
    if (this.detourCooldownSec > 0) {
      this.detourCooldownSec = Math.max(0, this.detourCooldownSec - effDt);
    }
    if (this.skippedTileCooldowns.size > 0) {
      for (const [k, rem] of this.skippedTileCooldowns.entries()) {
        const next = rem - effDt;
        if (next <= 0) this.skippedTileCooldowns.delete(k);
        else this.skippedTileCooldowns.set(k, next);
      }
    }

    const hasBeltOranges = this.engine.beltOrangeCount > 0;
    if (hasBeltOranges) {
      this.hasCompletedZeroOrangeBaselineScan = false;
    } else if (
      this.hasCompletedZeroOrangeBaselineScan &&
      !this.activeTarget &&
      this.engine.spilledItems.length === 0
    ) {
      // O(1) fast-skip: zero oranges on belts and zero spilled items
      return false;
    }

    // 1. Fast opportunistic sweep of any belt oranges already within reach
    this.nearSweepTimerSec += effDt;
    if (this.activeTarget !== null || this.nearSweepTimerSec >= 0.25) {
      this.nearSweepTimerSec = 0;
      if (hasBeltOranges || !this.hasCompletedZeroOrangeBaselineScan || this.engine.spilledItems.length > 0) {
        clearFallenOrangesOnBeltsInReach(
          this.engine,
          heroGx,
          heroGz,
          reachTiles + 2.0,
          !hasBeltOranges && this.hasCompletedZeroOrangeBaselineScan
        );
      }
    }

    // 2. If currently detouring to a clogged belt, validate it still has an orange — and if
    //    the belt carried the orange onto an adjacent tile while the hero was walking, follow
    //    it smoothly instead of aborting and ping-ponging back and forth.
    if (this.activeTarget) {
      const m = this.engine.getMachineAt(this.activeTarget.gx, this.activeTarget.gz);
      const stillHasOrange = Boolean(
        m &&
          (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter') &&
          m.beltItems?.some((it) => it.item === 'orange')
      );
      if (!stillHasOrange) {
        const movedTarget = findNearestBeltWithFallenOrange(
          this.engine,
          this.activeTarget.gx,
          this.activeTarget.gz,
          4,
          this.skippedTileCooldowns
        );
        if (
          movedTarget &&
          Math.hypot(movedTarget.gx - heroGx, movedTarget.gz - heroGz) <= maxDetourRangeTiles + 8
        ) {
          this.activeTarget = movedTarget;
        } else {
          this.activeTarget = null;
          this.detourElapsedSec = 0;
        }
      }
    }

    // 3. Periodically scan within detour range for belts jammed with fallen oranges
    if (
      !this.activeTarget &&
      allowDetour &&
      this.detourCooldownSec <= 0 &&
      (hasBeltOranges || !this.hasCompletedZeroOrangeBaselineScan)
    ) {
      this.globalScanTimerSec += effDt;
      if (this.globalScanTimerSec >= 0.65) {
        this.globalScanTimerSec = 0;
        const found = findNearestBeltWithFallenOrange(
          this.engine,
          heroGx,
          heroGz,
          maxDetourRangeTiles,
          this.skippedTileCooldowns
        );
        if (found) {
          this.activeTarget = found;
          this.detourElapsedSec = 0;
        } else if (this.skippedTileCooldowns.size === 0) {
          // Verify globally once before healing beltOrangeCount to 0 and enabling O(1) belt-scan fast-skip
          // (any future orange landing on a belt re-increments engine.beltOrangeCount immediately).
          const anyGlobal = findNearestBeltWithFallenOrange(this.engine, heroGx, heroGz, 10000);
          if (!anyGlobal) {
            this.engine.beltOrangeCount = 0;
            this.hasCompletedZeroOrangeBaselineScan = true;
          }
        }
      }
    }

    if (!this.activeTarget) {
      return false;
    }

    // 4. Walk to the clogged belt and scoop all oranges within reach into pocket
    this.detourElapsedSec += effDt;
    if (this.detourElapsedSec > 12) {
      this.skippedTileCooldowns.set(tileKey(this.activeTarget.gx, this.activeTarget.gz), 20);
      this.activeTarget = null;
      this.detourElapsedSec = 0;
      this.detourCooldownSec = 10;
      return false;
    }

    const target = this.activeTarget;
    callbacks.onBeacon?.(target.gx, target.gz, 'mine');
    callbacks.onDetail?.('Clearing fallen oranges off belt to prevent a jam...');
    if (!callbacks.ensureHeroNear(target.gx, target.gz, reachTiles)) {
      return true;
    }

    clearFallenOrangesOnBeltsInReach(this.engine, heroGx, heroGz, reachTiles + 2.5);
    this.activeTarget = null;
    this.detourElapsedSec = 0;
    this.detourCooldownSec = 2.0;
    return false;
  }
}

/**
 * Places planned terrain/foundation overlay tiles (`landfill`, `foundation`, `ice_platform`,
 * `concrete`) cleanly via `engine.placeTileOverlay` in scoped tutorial Free Build mode.
 * Returns the number of newly paved tiles (skipping tiles that already satisfy the overlay).
 */
export function executePlannedTilePave(
  engine: CapytorioFactoryEngine,
  action: PlannedTilePave
): { pavedCount: number; ok: boolean; failedTile?: GridCoord } {
  let pavedCount = 0;
  let failedTile: GridCoord | undefined;
  withTutorialFreeBuild(engine, () => {
    for (let i = 0; i < action.tiles.length; i++) {
      const pt = action.tiles[i];
      const existing = engine.getTileOverlayAt(pt.gx, pt.gz);
      if (existing === action.tileId || existing === 'foundation') {
        continue;
      }
      const res = engine.placeTileOverlay(action.tileId, pt.gx, pt.gz, { freeBuild: true });
      if (res.ok) {
        pavedCount++;
      } else if (!failedTile) {
        failedTile = pt;
      }
    }
  });
  return { pavedCount, ok: !failedTile, failedTile };
}


