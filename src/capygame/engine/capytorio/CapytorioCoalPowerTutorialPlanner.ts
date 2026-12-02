// Pure Deterministic Capytorio Coal Power Plant (Autopilot) Spatial Planner
// Zero Three.js dependencies — 100% unit-testable via node:test across any Nauvis map seed.
//
// Capabilities:
// 1. Detects existing Coal Power Stations (Boiler / Steam engine clusters) and repairs broken ones
//    in-place instead of duplicating them.
// 2. Adopts existing starter-lake Water pipe networks / Offshore pumps with spare capacity before
//    ever placing a new Offshore pump.
// 3. Plans an infinitely expandable 4-orientation rotatable 6x15 (1 Offshore pump -> 2 Boilers ->
//    4 Steam engines, 3.6 MW head unit) with a central in-line Steam-pipe & Small-electric-pole bus,
//    head-only Water & Coal intake, an open expansion runway sized toward full 1:20:40 (36 MW)
//    capacity and beyond, a 6-drill dual-lane opposing Coal mining site, and a single zero-backtrack
//    walking circuit (UFO -> Coal Mine -> Power Row -> Shoreline -> Main Grid).

import {
  CAPYTORIO_BURNER_POWER_MW,
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_FUEL_ENERGY_MJ,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  isCapytorioElectricPoleVariant,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
} from '../CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../CapytorioFactoryEngine';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from './CapytorioElectricNetwork';
import {
  getMachineFluidBoxTemplates,
  isValidOffshorePumpShoreline,
  oppositeFluidDir,
  resolveOffshorePumpAutoDir,
} from './CapytorioFluidNetwork';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTile,
} from './CapytorioLogisticsMath';
import {
  isCapytorioWaterTerrain,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
} from './CapytorioTerrainGen';
import {
  routeBeltWithTunnels,
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedCollectUfo,
  type PlannedFuelGenerator,
  type PlannedHandMine,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
} from './CapytorioStarterTutorialPlanner';
import {
  createTutorialPoleBudget,
  formatTutorialPoleDisplayName,
  getTutorialPoleCenter,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPolePlacement,
  type PlannedPowerNode,
  type TutorialElectricPoleId,
  type TutorialPoleBudget,
} from './CapytorioTutorialPowerRouter';

export const COAL_POWER_UNDERGROUND_PIPE_MAX_SPAN = 10;
export const COAL_POWER_SMALL_POLE_WIRE_REACH =
  CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole?.maxWireDistance ?? 7.5;
export const COAL_POWER_SMALL_POLE_SUPPLY =
  CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole?.supplyAreaDistance ?? 2.5;
export const COAL_POWER_BLOCK_W = 6;
export const COAL_POWER_BLOCK_H = 15;
export const COAL_POWER_EXPANSION_COLUMN_W = 3;
export const COAL_POWER_TARGET_TOTAL_BOILERS = 20;
export const COAL_POWER_YELLOW_BELT_COAL_PER_SEC = 15.0;
export const COAL_POWER_COAL_ENERGY_MJ = CAPYTORIO_FUEL_ENERGY_MJ.coal ?? 4.0;
export const COAL_POWER_BOILER_COAL_PER_SEC =
  (CAPYTORIO_BURNER_POWER_MW.boiler ?? 1.8) / COAL_POWER_COAL_ENERGY_MJ;
export const COAL_POWER_INSERTER_COAL_PER_SEC = 0.015;
export const COAL_POWER_BURNER_DRILL_GROSS_COAL_PER_SEC =
  (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE.burner_mining_drill?.tierMult ?? 0.75) / 2.2;
export const COAL_POWER_BURNER_DRILL_SELF_COAL_PER_SEC =
  (CAPYTORIO_BURNER_POWER_MW.burner_mining_drill ?? 0.15) / COAL_POWER_COAL_ENERGY_MJ + 0.004;
export const COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC =
  COAL_POWER_BURNER_DRILL_GROSS_COAL_PER_SEC - COAL_POWER_BURNER_DRILL_SELF_COAL_PER_SEC;
export const COAL_POWER_ELECTRIC_DRILL_COAL_PER_SEC =
  (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE.electric_mining_drill?.tierMult ?? 1.25) / 2.2;

export interface CoalPowerFuelBudget {
  /** Full-load Boiler + Burner inserter Coal consumption (coal/s). */
  boilerCoalDemandPerSec: number;
  /** Existing net Coal supply from live drills on the Coal patch (coal/s). */
  existingCoalSupplyPerSec: number;
  /** Minimum additional Burner mining drills needed to meet 100% full Boiler load. */
  minAdditionalBurnerDrills: number;
  /** Target additional Burner mining drills (balanced even pairs with headroom + doubling on expansion). */
  targetAdditionalBurnerDrills: number;
  /** Projected total net Coal supply after adding targetAdditionalBurnerDrills (coal/s). */
  projectedTotalCoalSupplyPerSec: number;
}

/**
 * Calculates exact full-load Boiler Coal consumption (`0.45 coal/s` per Boiler + `0.015 coal/s`
 * per Burner inserter) vs live net Burner/Electric drill Coal output (`0.3034 coal/s` net per
 * Burner mining drill after self-fueling) and returns how many additional Burner mining drills
 * are needed to fully supply the expanded Boiler array on a single Yellow transport belt.
 */
export function computeCoalPowerFuelBudget(
  totalBoilers: number,
  existingBurnerDrills: number,
  existingElectricDrills: number = 0,
  doubleExistingMining: boolean = true
): CoalPowerFuelBudget {
  const safeBoilers = Math.max(1, totalBoilers);
  const safeBurner = Math.max(0, existingBurnerDrills);
  const safeElectric = Math.max(0, existingElectricDrills);

  const boilerCoalDemandPerSec =
    safeBoilers * (COAL_POWER_BOILER_COAL_PER_SEC + COAL_POWER_INSERTER_COAL_PER_SEC);
  const existingCoalSupplyPerSec =
    safeBurner * COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC +
    safeElectric * COAL_POWER_ELECTRIC_DRILL_COAL_PER_SEC;

  const minDeficitPerSec = Math.max(0, boilerCoalDemandPerSec - existingCoalSupplyPerSec);
  const minAdditionalBurnerDrills = Math.ceil(
    minDeficitPerSec / COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC
  );

  // Target 1.25x full-load headroom (or at least 2x existing drills when expanding) capped cleanly
  // inside single Yellow belt throughput (15 coal/s -> <= 36 practical burner drills).
  const headroomSupplyPerSec = Math.min(
    COAL_POWER_YELLOW_BELT_COAL_PER_SEC * 0.92,
    boilerCoalDemandPerSec * 1.25
  );
  const headroomAdd = Math.max(
    minAdditionalBurnerDrills,
    Math.ceil(
      Math.max(0, headroomSupplyPerSec - existingCoalSupplyPerSec) /
        COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC
    )
  );
  const doubleAdd = doubleExistingMining ? Math.min(safeBurner, 12) : 0;
  const maxByBelt = Math.max(
    0,
    Math.floor(
      Math.max(0, COAL_POWER_YELLOW_BELT_COAL_PER_SEC * 0.92 - existingCoalSupplyPerSec) /
        COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC
    )
  );
  const maxPracticalAdd = Math.min(maxByBelt, Math.max(0, 36 - safeBurner));
  const rawTarget = Math.min(maxPracticalAdd, Math.max(headroomAdd, doubleAdd));
  // Round up to an even pair when headroom permits so both belt lanes stay evenly balanced
  const targetAdditionalBurnerDrills =
    rawTarget > 0 && rawTarget % 2 === 1 && rawTarget + 1 <= maxPracticalAdd
      ? rawTarget + 1
      : rawTarget;

  const projectedTotalCoalSupplyPerSec =
    existingCoalSupplyPerSec +
    targetAdditionalBurnerDrills * COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC;

  return {
    boilerCoalDemandPerSec,
    existingCoalSupplyPerSec,
    minAdditionalBurnerDrills,
    targetAdditionalBurnerDrills,
    projectedTotalCoalSupplyPerSec,
  };
}

export interface PlannedPipeDrag {
  kind: 'drag_pipe_line';
  label: string;
  thought?: string;
  /** Ordered surface tiles to connect with Pipe (tunnel entry/exit tiles included; buried spans omitted). */
  path: GridCoord[];
  /** Underground Pipe-to-ground jump pairs embedded along `path`. */
  tunnels: PlannedTunnelPair[];
}

export interface PlannedPoleRelay {
  kind: 'place_pole_relay';
  label: string;
  thought?: string;
  poles: Array<GridCoord & { toolId?: TutorialElectricPoleId }>;
}

export interface PlannedVerifyColdStart {
  kind: 'verify_cold_start';
  label: string;
  thought?: string;
  standTile: GridCoord;
  boilerTiles: GridCoord[];
  steamEngineTiles: GridCoord[];
  coalDrillTiles: GridCoord[];
}

export interface PlannedVerifyCoalPowerGrid {
  kind: 'verify_coal_power_grid';
  label: string;
  thought?: string;
  standTile: GridCoord;
  boilerTiles: GridCoord[];
  steamEngineTiles: GridCoord[];
  coalDrillTiles: GridCoord[];
  requireMainGridLink: boolean;
}

export interface PlannedSurveyNote {
  kind: 'survey_note';
  label: string;
  thought?: string;
  targetTile: GridCoord;
}

export type CoalPowerTutorialAction =
  | PlannedCollectUfo
  | PlannedSurveyNote
  | PlannedMachineBuild
  | PlannedPipeDrag
  | PlannedBeltDrag
  | PlannedPoleRelay
  | PlannedHandMine
  | PlannedFuelGenerator
  | PlannedVerifyColdStart
  | PlannedVerifyCoalPowerGrid;

export interface CoalPowerTutorialPhase {
  id: string;
  title: string;
  summary: string;
  actions: CoalPowerTutorialAction[];
}

export type CoalPowerPlanMode =
  | 'build_new'
  | 'expand_existing'
  | 'repair_existing'
  | 'already_healthy';

export type CoalPowerHeadSide = 'west' | 'east';

export interface CoalPowerExpansionMeta {
  originGx: number;
  originGz: number;
  blockDir: CapytorioDirection;
  headSide: CoalPowerHeadSide;
  /** Consecutive unobstructed 3x15 Boiler + 2xSteamEngine expansion columns open off the expansion end. */
  expansionColumns: number;
  /** Corridor steam pipes coupling Front Steam Engines to Back Steam Engines along local lz=5. */
  steamCorridorPipeTiles: GridCoord[];
  /** Central in-line Small electric pole inside local lz=5 (tiles every 6 tiles along expansion axis). */
  centralPoleTile: GridCoord;
}

export interface CoalPowerTutorialPlan {
  mode: CoalPowerPlanMode;
  adoptedWaterNetwork: boolean;
  adoptedExistingStation: boolean;
  repairSummary: string[];
  waterTapTile: GridCoord;
  offshorePumpTile: GridCoord | null;
  offshorePumpDir: CapytorioDirection | null;
  boilerTiles: GridCoord[];
  steamEngineTiles: GridCoord[];
  coalDrillTiles: GridCoord[];
  standTile: GridCoord;
  expansionMeta?: CoalPowerExpansionMeta;
  phases: CoalPowerTutorialPhase[];
}

export type CoalPowerTutorialPlanResult =
  | { ok: true; plan: CoalPowerTutorialPlan }
  | { ok: false; reason: string };

interface RotatedSubRect {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  width: number;
  height: number;
}

const BLOCK_W = COAL_POWER_BLOCK_W;
const BLOCK_H = COAL_POWER_BLOCK_H;

/**
 * Rigidly rotates a sub-rectangle `(lx, lz, bw, bh, localDir)` inside a `BLOCK_W x BLOCK_H`
 * (6x15) expandable power-block frame to world coordinates at `(originGx, originGz)` with orientation `blockDir`.
 * Supports negative or >= BLOCK_W `lx` coordinates seamlessly for expansion columns along the row axis.
 * Matches `CapytorioFluidNetwork.rotateLocalPort` clockwise 90-degree convention exactly.
 */
export function transformBlockSubRect(
  originGx: number,
  originGz: number,
  blockDir: CapytorioDirection,
  lx: number,
  lz: number,
  bw: number,
  bh: number,
  localDir: CapytorioDirection
): RotatedSubRect {
  const dir = ((localDir + blockDir) & 3) as CapytorioDirection;
  if (blockDir === 0) {
    return { gx: originGx + lx, gz: originGz + lz, dir, width: bw, height: bh };
  }
  if (blockDir === 1) {
    return {
      gx: originGx + (BLOCK_H - lz - bh),
      gz: originGz + lx,
      dir,
      width: bh,
      height: bw,
    };
  }
  if (blockDir === 2) {
    return {
      gx: originGx + (BLOCK_W - lx - bw),
      gz: originGz + (BLOCK_H - lz - bh),
      dir,
      width: bw,
      height: bh,
    };
  }
  return {
    gx: originGx + lz,
    gz: originGz + (BLOCK_W - lx - bw),
    dir,
    width: bh,
    height: bw,
  };
}

export function transformBlockTile(
  originGx: number,
  originGz: number,
  blockDir: CapytorioDirection,
  lx: number,
  lz: number
): GridCoord {
  if (blockDir === 0) {
    return { gx: originGx + lx, gz: originGz + lz };
  }
  if (blockDir === 1) {
    return { gx: originGx + (BLOCK_H - 1 - lz), gz: originGz + lx };
  }
  if (blockDir === 2) {
    return { gx: originGx + (BLOCK_W - 1 - lx), gz: originGz + (BLOCK_H - 1 - lz) };
  }
  return { gx: originGx + lz, gz: originGz + (BLOCK_W - 1 - lx) };
}

function manhattan(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.gx - b.gx) + Math.abs(a.gz - b.gz);
}

function euclid(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function isTileInsideLandingPad(gx: number, gz: number): boolean {
  return (
    gx >= CAPYTORIO_LANDING_PAD_GX - 1 &&
    gx <= CAPYTORIO_LANDING_PAD_GX + 1 &&
    gz >= CAPYTORIO_LANDING_PAD_GZ - 1 &&
    gz <= CAPYTORIO_LANDING_PAD_GZ + 1
  );
}

function canPlaceDryRect(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>
): boolean {
  // O(1) landing pad 3x3 bounding-box overlap rejection
  if (
    gx <= CAPYTORIO_LANDING_PAD_GX + 1 &&
    gx + width - 1 >= CAPYTORIO_LANDING_PAD_GX - 1 &&
    gz <= CAPYTORIO_LANDING_PAD_GZ + 1 &&
    gz + height - 1 >= CAPYTORIO_LANDING_PAD_GZ - 1
  ) {
    return false;
  }
  if (reserved.size > 0) {
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        if (reserved.has(tileKey(gx + dx, gz + dz))) return false;
      }
    }
  }
  // `canFootprintFit(..., allowWater = false)` checks both machine occupancy and water terrain
  return engine.canFootprintFit(gx, gz, width, height, undefined, false, false);
}

function markRectReserved(
  reserved: Set<string>,
  gx: number,
  gz: number,
  width: number,
  height: number
): void {
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      reserved.add(tileKey(gx + dx, gz + dz));
    }
  }
}

function countOreTilesInRect(gx: number, gz: number, width: number, height: number): number {
  let count = 0;
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      if (sampleCapytorioBaseResource(gx + dx, gz + dz) !== null) count++;
    }
  }
  return count;
}

function isWaterFn(gx: number, gz: number): boolean {
  return isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
}

function getMachineVariant(m: CapytorioMachine): CapytorioItemId {
  return m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
}

function getBoilerWaterAdjacentTiles(boiler: CapytorioMachine): GridCoord[] {
  const templates = getMachineFluidBoxTemplates(
    boiler.type,
    boiler.variantItemId,
    boiler.gx,
    boiler.gz,
    boiler.dir,
    boiler.recipeId
  );
  const waterBox = templates[0];
  if (!waterBox) return [];
  const out: GridCoord[] = [];
  for (const port of waterBox.ports) {
    out.push({
      gx: port.gx + CAPYTORIO_DIR_DX[port.outDir],
      gz: port.gz + CAPYTORIO_DIR_DZ[port.outDir],
    });
  }
  return out;
}

function getBoilerSteamOutputPort(boiler: CapytorioMachine): {
  gx: number;
  gz: number;
  outDir: CapytorioDirection;
} | null {
  const templates = getMachineFluidBoxTemplates(
    boiler.type,
    boiler.variantItemId,
    boiler.gx,
    boiler.gz,
    boiler.dir,
    boiler.recipeId
  );
  const steamBox = templates[1];
  if (!steamBox || steamBox.ports.length === 0) return null;
  return steamBox.ports[0];
}

export interface ExistingWaterTapCandidate {
  /** Empty dry land tile adjacent to an existing water pipe/pump where our new pipe starts. */
  tapTile: GridCoord;
  /** The existing water entity providing water (pipe, pipe_to_ground, tank, or offshore_pump). */
  sourceMachineId: number;
  sourceTile: GridCoord;
  boilersOnSegment: number;
}

/**
 * Checks whether the map already has an active starter-lake water network (`offshore_pump` or
 * water-carrying pipe/tank fed by an `offshore_pump` with spare capacity for 2+ more boilers).
 */
export function findExistingStarterWaterTaps(
  engine: CapytorioFactoryEngine,
  maxRadiusFromOrigin: number = 96
): ExistingWaterTapCandidate[] {
  engine.ensureFluidNetworkSynced();

  // Count how many boilers are on each fluid segment and whether an offshore_pump feeds it
  const segmentHasPump = new Set<number>();
  const segmentBoilerCount = new Map<number, number>();

  for (const m of engine.machines.values()) {
    const v = getMachineVariant(m);
    if (v === 'offshore_pump') {
      const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
      if (seg) segmentHasPump.add(seg.segmentId);
    } else if (v === 'boiler') {
      const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
      if (seg) {
        segmentBoilerCount.set(seg.segmentId, (segmentBoilerCount.get(seg.segmentId) ?? 0) + 1);
      }
    }
  }

  if (segmentHasPump.size === 0) return [];

  const seenTapKeys = new Set<string>();
  const candidates: ExistingWaterTapCandidate[] = [];

  for (const m of engine.machines.values()) {
    const distOrigin = Math.hypot(m.gx - CAPYTORIO_LANDING_PAD_GX, m.gz - CAPYTORIO_LANDING_PAD_GZ);
    if (distOrigin > maxRadiusFromOrigin) continue;

    const v = getMachineVariant(m);
    if (
      v !== 'offshore_pump' &&
      v !== 'pipe' &&
      v !== 'pipe_to_ground' &&
      v !== 'storage_tank'
    ) {
      continue;
    }

    const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
    if (!seg || !segmentHasPump.has(seg.segmentId)) continue;
    if (seg.fluidId !== null && seg.fluidId !== 'water') continue;

    const boilersOnSegment = segmentBoilerCount.get(seg.segmentId) ?? 0;
    // 1 Offshore pump = 1200/s water = 200 Boilers at 6/s each (1:10 ratio); keep 2-boiler margin
    if (boilersOnSegment >= 198) continue;

    const templates = getMachineFluidBoxTemplates(m.type, m.variantItemId, m.gx, m.gz, m.dir, m.recipeId);
    const box0 = templates[0];
    if (!box0) continue;

    for (const port of box0.ports) {
      const nx = port.gx + CAPYTORIO_DIR_DX[port.outDir];
      const nz = port.gz + CAPYTORIO_DIR_DZ[port.outDir];
      const key = tileKey(nx, nz);
      if (seenTapKeys.has(key)) continue;
      if (isTileInsideLandingPad(nx, nz)) continue;
      if (!engine.canFootprintFit(nx, nz, 1, 1, undefined, false, false)) continue;
      if (isWaterFn(nx, nz)) continue;

      const mix = engine.fluidNetwork.checkFluidMixingForPlacement('chest', 'pipe', nx, nz, 0);
      if (!mix.ok) continue;

      seenTapKeys.add(key);
      candidates.push({
        tapTile: { gx: nx, gz: nz },
        sourceMachineId: m.id,
        sourceTile: { gx: port.gx, gz: port.gz },
        boilersOnSegment,
      });
    }
  }

  return candidates;
}

export interface CoalDrillCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  /** True when the 2x2 Burner mining drill is flipped horizontally to output from its Right front side. */
  flipped?: boolean;
  ejectTile: GridCoord;
  /** Optional 1-tile spur belt feeding mined Coal onto the central collector belt upstream of `fuelInserter`. */
  spurBelt?: { gx: number; gz: number; dir: CapytorioDirection };
  /** Optional self-fueling Burner inserter picking Coal off the central collector belt downstream to refuel this drill forever. */
  fuelInserter?: { gx: number; gz: number; dir: CapytorioDirection };
  coalTile: GridCoord;
  coalTileCount: number;
}

interface SelfPoweringCoalDrillSlot {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  flipped: boolean;
  spurBelt: { gx: number; gz: number; dir: CapytorioDirection };
  fuelInserter: { gx: number; gz: number; dir: CapytorioDirection };
}

/**
 * Computes the two opposing self-powering `Burner mining drill` + 1-tile spur belt + `Burner inserter`
 * slots straddling a 2-tile central collector belt segment `(tx, tz) [upstream] -> (tx + fdx, tz + fdz) [downstream]`.
 *
 * Works identically across ALL 4 cardinal belt directions (`0..3`) by flipping one opposing row so
 * EVERY drill's one-sided chute aligns onto its upstream spur belt while its `Burner inserter` picks
 * Coal off the downstream central belt tile—guaranteeing 100% perpetual self-fueling (even the tail drills!).
 */
function getSelfPoweringCoalDrillSlots(
  tx: number,
  tz: number,
  beltDir: CapytorioDirection
): [SelfPoweringCoalDrillSlot, SelfPoweringCoalDrillSlot] {
  if (beltDir === 1) {
    // East (+X): upstream (tx, tz) -> downstream (tx + 1, tz)
    return [
      {
        // North side facing South (dir=2), flipped=true -> Right side = West (tx)
        gx: tx,
        gz: tz - 3,
        dir: 2,
        flipped: true,
        spurBelt: { gx: tx, gz: tz - 1, dir: 2 },
        fuelInserter: { gx: tx + 1, gz: tz - 1, dir: 0 },
      },
      {
        // South side facing North (dir=0), flipped=false -> Left side = West (tx)
        gx: tx,
        gz: tz + 2,
        dir: 0,
        flipped: false,
        spurBelt: { gx: tx, gz: tz + 1, dir: 0 },
        fuelInserter: { gx: tx + 1, gz: tz + 1, dir: 2 },
      },
    ];
  }
  if (beltDir === 3) {
    // West (-X): upstream (tx, tz) -> downstream (tx - 1, tz)
    return [
      {
        // North side facing South (dir=2), flipped=false -> Left side = East (tx)
        gx: tx - 1,
        gz: tz - 3,
        dir: 2,
        flipped: false,
        spurBelt: { gx: tx, gz: tz - 1, dir: 2 },
        fuelInserter: { gx: tx - 1, gz: tz - 1, dir: 0 },
      },
      {
        // South side facing North (dir=0), flipped=true -> Right side = East (tx)
        gx: tx - 1,
        gz: tz + 2,
        dir: 0,
        flipped: true,
        spurBelt: { gx: tx, gz: tz + 1, dir: 0 },
        fuelInserter: { gx: tx - 1, gz: tz + 1, dir: 2 },
      },
    ];
  }
  if (beltDir === 2) {
    // South (+Z): upstream (tx, tz) -> downstream (tx, tz + 1)
    return [
      {
        // West side facing East (dir=1), flipped=false -> Left side = North (tz)
        gx: tx - 3,
        gz: tz,
        dir: 1,
        flipped: false,
        spurBelt: { gx: tx - 1, gz: tz, dir: 1 },
        fuelInserter: { gx: tx - 1, gz: tz + 1, dir: 3 },
      },
      {
        // East side facing West (dir=3), flipped=true -> Right side = North (tz)
        gx: tx + 2,
        gz: tz,
        dir: 3,
        flipped: true,
        spurBelt: { gx: tx + 1, gz: tz, dir: 3 },
        fuelInserter: { gx: tx + 1, gz: tz + 1, dir: 1 },
      },
    ];
  }
  // North (-Z, beltDir === 0): upstream (tx, tz) -> downstream (tx, tz - 1)
  return [
    {
      // West side facing East (dir=1), flipped=true -> Right side = South (tz)
      gx: tx - 3,
      gz: tz - 1,
      dir: 1,
      flipped: true,
      spurBelt: { gx: tx - 1, gz: tz, dir: 1 },
      fuelInserter: { gx: tx - 1, gz: tz - 1, dir: 3 },
    },
    {
      // East side facing West (dir=3), flipped=false -> Left side = South (tz)
      gx: tx + 2,
      gz: tz - 1,
      dir: 3,
      flipped: false,
      spurBelt: { gx: tx + 1, gz: tz, dir: 3 },
      fuelInserter: { gx: tx + 1, gz: tz - 1, dir: 1 },
    },
  ];
}

function reserveCoalDrillCandidate(reserved: Set<string>, cand: CoalDrillCandidate): void {
  markRectReserved(reserved, cand.gx, cand.gz, 2, 2);
  if (cand.spurBelt) reserved.add(tileKey(cand.spurBelt.gx, cand.spurBelt.gz));
  if (cand.fuelInserter) reserved.add(tileKey(cand.fuelInserter.gx, cand.fuelInserter.gz));
}

export interface CoalMiningArrayPlan {
  /** Ordered 2x2 Burner mining drills arranged in two opposing self-powering rows straddling the central collector belt. */
  drills: CoalDrillCandidate[];
  /** Central collector belt tiles inside the mining array (flowing in `beltDir`). */
  collectorBeltTiles: GridCoord[];
  /** First clear belt tile right outside the exit of the mining array (start of transport belt A*). */
  exitTile: GridCoord;
  /** Direction the central collector belt flows toward the power plant. */
  beltDir: CapytorioDirection;
  /** Center tile of the mining array (for survey & proximity scoring). */
  centerTile: GridCoord;
  /** Walkable Coal tile right beside the mining array for optional starter hand-mining. */
  handMineTile: GridCoord;
  /** Number of extra Coal ore tiles available behind/beside the array for easy mining expansion. */
  expandableCoalTiles: number;
  /** Intrinsic patch-quality score (higher is better). */
  qualityScore: number;
}

/**
 * Scans expanding rings around the UFO Landing Pad for the nearest starter Coal patch, then
 * flood-fills the full connected dry Coal patch (up to 420 tiles) so the mining-array planner
 * can site a full 6-drill dual-lane self-powering Coal mining site cleanly inside the patch.
 */
export function scanStarterCoalTiles(maxRadius: number = 150): GridCoord[] {
  let firstCoal: GridCoord | null = null;
  for (let r = 2; r <= maxRadius && !firstCoal; r++) {
    const step = r > 14 ? 2 : 1;
    for (let dx = -r; dx <= r && !firstCoal; dx += step) {
      for (const dz of [-r, r]) {
        const gx = CAPYTORIO_LANDING_PAD_GX + dx;
        const gz = CAPYTORIO_LANDING_PAD_GZ + dz;
        if (sampleCapytorioBaseResource(gx, gz)?.resource === 'coal' && !isWaterFn(gx, gz)) {
          firstCoal = { gx, gz };
          break;
        }
      }
    }
    for (let dz = -r + step; dz <= r - step && !firstCoal; dz += step) {
      for (const dx of [-r, r]) {
        const gx = CAPYTORIO_LANDING_PAD_GX + dx;
        const gz = CAPYTORIO_LANDING_PAD_GZ + dz;
        if (sampleCapytorioBaseResource(gx, gz)?.resource === 'coal' && !isWaterFn(gx, gz)) {
          firstCoal = { gx, gz };
          break;
        }
      }
    }
  }
  if (!firstCoal) return [];

  // Flood-fill the full connected starter Coal patch (plus 1-tile diagonal bridge tolerance via 8-neighbor)
  const coalTiles: GridCoord[] = [firstCoal];
  const seen = new Set<number>([(firstCoal.gx + 32768) * 65536 + (firstCoal.gz + 32768)]);
  let head = 0;
  const maxPatchTiles = 420;
  while (head < coalTiles.length && coalTiles.length < maxPatchTiles) {
    const cur = coalTiles[head++];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const nx = cur.gx + dx;
        const nz = cur.gz + dz;
        const k = (nx + 32768) * 65536 + (nz + 32768);
        if (seen.has(k)) continue;
        if (sampleCapytorioBaseResource(nx, nz)?.resource === 'coal' && !isWaterFn(nx, nz)) {
          seen.add(k);
          coalTiles.push({ gx: nx, gz: nz });
          if (coalTiles.length >= maxPatchTiles) break;
        }
      }
      if (coalTiles.length >= maxPatchTiles) break;
    }
  }
  return coalTiles;
}

/**
 * Evaluates a structured 2-row x `cols`-column self-powering Burner mining drill array straddling
 * a single shared central collector belt flowing in `beltDir`, starting at `(bx, bz)`.
 * Every drill drops Coal off its one-sided chute onto a 1-tile spur belt feeding the central belt
 * upstream of its paired self-fueling `Burner inserter`, guaranteeing perpetual blackout-proof
 * operation on BOTH belt lanes with room to extend further into the Coal patch.
 */
function evaluateCoalMiningArrayCandidate(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  bx: number,
  bz: number,
  beltDir: CapytorioDirection,
  cols: number,
  coalTiles: readonly GridCoord[]
): CoalMiningArrayPlan | null {
  const fdx = CAPYTORIO_DIR_DX[beltDir];
  const fdz = CAPYTORIO_DIR_DZ[beltDir];
  const beltLen = cols * 2;

  // Verify the entire central collector belt + 1-tile straight exit are clear dry tiles
  const rawBelt: GridCoord[] = [];
  for (let k = 0; k < beltLen; k++) {
    const tx = bx + fdx * k;
    const tz = bz + fdz * k;
    if (!canPlaceDryRect(engine, tx, tz, 1, 1, reserved)) return null;
    rawBelt.push({ gx: tx, gz: tz });
  }
  const exitTile: GridCoord = { gx: bx + fdx * beltLen, gz: bz + fdz * beltLen };
  if (!canPlaceDryRect(engine, exitTile.gx, exitTile.gz, 1, 1, reserved)) return null;

  const drills: CoalDrillCandidate[] = [];
  let totalCoalTiles = 0;
  let totalOtherOre = 0;
  let sideACount = 0;
  let sideBCount = 0;
  let earliestActiveBeltIdx = beltLen;

  for (let c = 0; c < cols; c++) {
    const upstreamX = bx + fdx * (2 * c);
    const upstreamZ = bz + fdz * (2 * c);
    const [slotA, slotB] = getSelfPoweringCoalDrillSlots(upstreamX, upstreamZ, beltDir);
    const slots: Array<{ slot: SelfPoweringCoalDrillSlot; isSideA: boolean }> = [
      { slot: slotA, isSideA: true },
      { slot: slotB, isSideA: false },
    ];
    for (const { slot, isSideA } of slots) {
      if (!canPlaceDryRect(engine, slot.gx, slot.gz, 2, 2, reserved)) continue;
      if (!canPlaceDryRect(engine, slot.spurBelt.gx, slot.spurBelt.gz, 1, 1, reserved)) continue;
      if (!canPlaceDryRect(engine, slot.fuelInserter.gx, slot.fuelInserter.gz, 1, 1, reserved)) {
        continue;
      }
      let coalCount = 0;
      let otherOre = 0;
      let firstCoalTile: GridCoord | null = null;
      for (let dx = 0; dx < 2; dx++) {
        for (let dz = 0; dz < 2; dz++) {
          const tx = slot.gx + dx;
          const tz = slot.gz + dz;
          const res = sampleCapytorioBaseResource(tx, tz)?.resource ?? null;
          if (res === 'coal') {
            coalCount++;
            if (!firstCoalTile) firstCoalTile = { gx: tx, gz: tz };
          } else if (res !== null) {
            otherOre++;
          }
        }
      }
      if (coalCount === 0 || !firstCoalTile) continue;
      // Reject heavily mixed drills when we have plenty of pure coal
      if (otherOre >= 2 && coalCount <= 1) continue;

      const eject = computeMachineFrontEjectTile(slot.gx, slot.gz, 2, 2, slot.dir, slot.flipped);
      drills.push({
        gx: slot.gx,
        gz: slot.gz,
        dir: slot.dir,
        flipped: slot.flipped || undefined,
        ejectTile: { gx: eject.targetGx, gz: eject.targetGz },
        spurBelt: { ...slot.spurBelt },
        fuelInserter: { ...slot.fuelInserter },
        coalTile: firstCoalTile,
        coalTileCount: coalCount,
      });
      totalCoalTiles += coalCount;
      totalOtherOre += otherOre;
      if (isSideA) sideACount++;
      else sideBCount++;
      if (2 * c < earliestActiveBeltIdx) earliestActiveBeltIdx = 2 * c;
    }
  }

  if (drills.length < 2) return null;

  const collectorBeltTiles = rawBelt.slice(Math.min(earliestActiveBeltIdx, rawBelt.length - 1));
  if (collectorBeltTiles.length === 0) return null;

  // Count extra pure Coal tiles behind the tail of the collector belt (6 tiles = +6 drills inline)
  // and on immediate parallel flanks (7-tile width pitch: perp = +-7 columns) so Run #2 cleanly doubles mining in-place
  let tailExpandCoalTiles = 0;
  for (let back = 1; back <= 6; back++) {
    for (let perp = -3; perp <= 3; perp++) {
      const tx = bx - fdx * back + -fdz * perp;
      const tz = bz - fdz * back + fdx * perp;
      if (sampleCapytorioBaseResource(tx, tz)?.resource === 'coal' && !isWaterFn(tx, tz)) {
        tailExpandCoalTiles++;
      }
    }
  }
  let flankExpandCoalTiles = 0;
  for (let along = 0; along < beltLen; along += 2) {
    for (const perp of [-7, -6, 6, 7]) {
      const tx = bx + fdx * along + -fdz * perp;
      const tz = bz + fdz * along + fdx * perp;
      if (sampleCapytorioBaseResource(tx, tz)?.resource === 'coal' && !isWaterFn(tx, tz)) {
        flankExpandCoalTiles++;
      }
    }
  }
  const expandableCoalTiles = tailExpandCoalTiles + flankExpandCoalTiles;

  const used = new Set<string>(reserved);
  for (const d of drills) reserveCoalDrillCandidate(used, d);
  for (const b of collectorBeltTiles) used.add(tileKey(b.gx, b.gz));
  used.add(tileKey(exitTile.gx, exitTile.gz));

  const centerTile = collectorBeltTiles[Math.floor(collectorBeltTiles.length * 0.5)];

  // Pick a walkable coal tile right next to the array center so hand-mining requires zero extra walk
  let handMineTile: GridCoord = drills[0].coalTile;
  let bestMineDist = Infinity;
  for (let i = 0; i < coalTiles.length; i++) {
    const ct = coalTiles[i];
    if (used.has(tileKey(ct.gx, ct.gz))) continue;
    const d = manhattan(ct, centerTile);
    if (d < bestMineDist && engine.canFootprintFit(ct.gx, ct.gz, 1, 1)) {
      bestMineDist = d;
      handMineTile = ct;
      if (d <= 2) break;
    }
  }

  const balancedBonus = Math.min(sideACount, sideBCount) * 18;
  const qualityScore =
    drills.length * 100 +
    balancedBonus +
    totalCoalTiles * 6 +
    tailExpandCoalTiles * 2.4 +
    flankExpandCoalTiles * 1.1 -
    totalOtherOre * 90;

  return {
    drills,
    collectorBeltTiles,
    exitTile,
    beltDir,
    centerTile,
    handMineTile,
    expandableCoalTiles,
    qualityScore,
  };
}

/**
 * Precomputes the top structured 6-drill (2x3 dual-lane self-powering) Coal Mining Arrays across
 * all 4 collector belt orientations ONCE per map seed so candidate power-plant sites can select
 * the cleanest non-overlapping Coal mining site in O(1) time.
 */
export function precomputeCoalMiningArrays(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  cachedCoalTiles: readonly GridCoord[],
  targetCols: number = 3
): CoalMiningArrayPlan[] {
  if (cachedCoalTiles.length === 0) return [];

  // Sample evenly across the patch so large patches stay fast while covering the whole footprint
  const stride = cachedCoalTiles.length > 120 ? 2 : 1;
  const bestByDir: Array<CoalMiningArrayPlan[]> = [[], [], [], []];
  const seenAnchors = new Set<number>();

  for (let i = 0; i < cachedCoalTiles.length; i += stride) {
    const ct = cachedCoalTiles[i];
    const aKey = (ct.gx + 32768) * 65536 + (ct.gz + 32768);
    if (seenAnchors.has(aKey)) continue;
    seenAnchors.add(aKey);

    for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
      const cand = evaluateCoalMiningArrayCandidate(
        engine,
        reserved,
        ct.gx,
        ct.gz,
        dir,
        targetCols,
        cachedCoalTiles
      );
      if (!cand) continue;
      const bucket = bestByDir[dir];
      bucket.push(cand);
      if (bucket.length > 16) {
        bucket.sort((a, b) => b.qualityScore - a.qualityScore);
        bucket.length = 6;
      }
    }
  }

  const results: CoalMiningArrayPlan[] = [];
  for (let dir = 0; dir < 4; dir++) {
    const bucket = bestByDir[dir];
    bucket.sort((a, b) => b.qualityScore - a.qualityScore);
    for (let j = 0; j < Math.min(bucket.length, 3); j++) {
      results.push(bucket[j]);
    }
  }
  results.sort((a, b) => b.qualityScore - a.qualityScore);
  return results;
}

/**
 * Picks the best precomputed Coal Mining Array that avoids `blockedTiles` and points cleanly toward
 * `preferNear`, falling back to live array search or `findCoalDrillPlacements` on tiny custom patches.
 */
export function selectBestCoalMiningArrayForTarget(
  engine: CapytorioFactoryEngine,
  precomputed: readonly CoalMiningArrayPlan[],
  blockedTiles: ReadonlySet<string>,
  preferNear: GridCoord,
  cachedCoalTiles: readonly GridCoord[]
): CoalMiningArrayPlan | null {
  const fitsWithoutCollision = (arr: CoalMiningArrayPlan): boolean => {
    if (blockedTiles.has(tileKey(arr.exitTile.gx, arr.exitTile.gz))) return false;
    for (const b of arr.collectorBeltTiles) {
      if (blockedTiles.has(tileKey(b.gx, b.gz))) return false;
    }
    for (const d of arr.drills) {
      for (let dx = 0; dx < 2; dx++) {
        for (let dz = 0; dz < 2; dz++) {
          if (blockedTiles.has(tileKey(d.gx + dx, d.gz + dz))) return false;
        }
      }
      if (d.spurBelt && blockedTiles.has(tileKey(d.spurBelt.gx, d.spurBelt.gz))) return false;
      if (d.fuelInserter && blockedTiles.has(tileKey(d.fuelInserter.gx, d.fuelInserter.gz))) {
        return false;
      }
    }
    return true;
  };

  let best: CoalMiningArrayPlan | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < precomputed.length; i++) {
    const arr = precomputed[i];
    if (!fitsWithoutCollision(arr)) continue;
    const distToTarget = manhattan(arr.exitTile, preferNear);
    // Small bonus when collector belt already faces toward the power plant (fewer belt turns!)
    const vx = preferNear.gx - arr.centerTile.gx;
    const vz = preferNear.gz - arr.centerTile.gz;
    const alignDot = vx * CAPYTORIO_DIR_DX[arr.beltDir] + vz * CAPYTORIO_DIR_DZ[arr.beltDir];
    const alignBonus = alignDot > 0 ? 12 : alignDot < 0 ? -6 : 0;
    const score = arr.qualityScore - distToTarget * 1.4 + alignBonus;
    if (score > bestScore) {
      bestScore = score;
      best = arr;
    }
  }
  if (best) return best;

  // Fallback for cramped/tiny Coal patches: try 2-column array, then greedy 1-2 drill fallback
  const fallbackArrays = precomputeCoalMiningArrays(engine, blockedTiles, cachedCoalTiles, 2);
  if (fallbackArrays.length > 0) return fallbackArrays[0];

  const greedy = findCoalDrillPlacements(engine, blockedTiles, preferNear, 150, cachedCoalTiles);
  if (!greedy || greedy.drills.length === 0) return null;
  const d0 = greedy.drills[0];
  return {
    drills: [d0],
    collectorBeltTiles: [],
    exitTile: d0.ejectTile,
    beltDir: d0.dir,
    centerTile: { gx: d0.gx + 1, gz: d0.gz + 1 },
    handMineTile: greedy.handMineTile,
    expandableCoalTiles: 0,
    qualityScore: d0.coalTileCount * 10,
  };
}

/**
 * Finds the best Coal patch near the starter area (and optionally near `preferNear`), returning
 * 1-2 non-overlapping blackout-proof `Burner mining drill` (2x2) placements plus a hand-mineable Coal tile.
 * Used as a fallback for repair mode and ultra-small custom Coal patches.
 */
export function findCoalDrillPlacements(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  preferNear?: GridCoord,
  maxRadius: number = 150,
  cachedCoalTiles?: readonly GridCoord[]
): { drills: CoalDrillCandidate[]; handMineTile: GridCoord } | null {
  // 1. Reuse cached Coal tiles if provided, otherwise scan once around origin
  const coalTiles: GridCoord[] = cachedCoalTiles
    ? cachedCoalTiles.slice()
    : scanStarterCoalTiles(maxRadius);

  if (coalTiles.length === 0) return null;

  // Sort Coal tiles closest to target (or Landing Pad)
  const anchor = preferNear ?? { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ };
  coalTiles.sort((a, b) => manhattan(a, anchor) - manhattan(b, anchor));

  // Score candidate 2x2 Burner mining drill footprints over Coal tiles
  const triedAnchors = new Set<number>();
  const scored: Array<{ cand: CoalDrillCandidate; score: number }> = [];

  const maxSeedTiles = Math.min(coalTiles.length, 48);
  for (let i = 0; i < maxSeedTiles; i++) {
    const ct = coalTiles[i];
    for (let ox = -1; ox <= 0; ox++) {
      for (let oz = -1; oz <= 0; oz++) {
        const gx = ct.gx + ox;
        const gz = ct.gz + oz;
        const aKey = (gx + 32768) * 65536 + (gz + 32768);
        if (triedAnchors.has(aKey)) continue;
        triedAnchors.add(aKey);

        if (!canPlaceDryRect(engine, gx, gz, 2, 2, reserved)) continue;

        // Ensure footprint contains coal and NO other ore types if avoidable
        let coalCount = 0;
        let otherOre = 0;
        for (let dx = 0; dx < 2; dx++) {
          for (let dz = 0; dz < 2; dz++) {
            const res = sampleCapytorioBaseResource(gx + dx, gz + dz)?.resource ?? null;
            if (res === 'coal') coalCount++;
            else if (res !== null) otherOre++;
          }
        }
        if (coalCount === 0) continue;

        // Pick best eject direction pointing toward anchor with clear dry eject tile
        let bestDir: CapytorioDirection | null = null;
        let bestEject: GridCoord | null = null;
        let bestDirScore = Infinity;
        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const ej = computeMachineFrontEjectTile(gx, gz, 2, 2, d);
          const ejCoord: GridCoord = { gx: ej.targetGx, gz: ej.targetGz };
          if (!canPlaceDryRect(engine, ejCoord.gx, ejCoord.gz, 1, 1, reserved)) continue;
          const dist = manhattan(ejCoord, anchor);
          if (dist < bestDirScore) {
            bestDirScore = dist;
            bestDir = d;
            bestEject = ejCoord;
          }
        }
        if (bestDir === null || !bestEject) continue;

        const score =
          bestDirScore +
          otherOre * 45 -
          Math.min(coalCount, 4) * 2.5 +
          manhattan({ gx: gx + 1, gz: gz + 1 }, { gx: 0, gz: 0 }) * 0.2;
        scored.push({
          cand: {
            gx,
            gz,
            dir: bestDir,
            ejectTile: bestEject,
            coalTile: ct,
            coalTileCount: coalCount,
          },
          score,
        });
      }
    }
  }

  if (scored.length === 0) {
    return null;
  }

  scored.sort((a, b) => a.score - b.score);

  const selected: CoalDrillCandidate[] = [];
  const used = new Set<string>(reserved);

  for (const { cand } of scored) {
    if (selected.length >= 2) break;
    // Ensure non-overlapping with previously picked 2x2 drill + its eject tile
    let overlaps = false;
    for (let dx = 0; dx < 2 && !overlaps; dx++) {
      for (let dz = 0; dz < 2; dz++) {
        if (used.has(tileKey(cand.gx + dx, cand.gz + dz))) {
          overlaps = true;
          break;
        }
      }
    }
    if (overlaps || used.has(tileKey(cand.ejectTile.gx, cand.ejectTile.gz))) continue;

    // Prefer 2nd drill within 14 tiles of 1st drill so both share one short Coal belt
    if (selected.length === 1 && manhattan({ gx: cand.gx, gz: cand.gz }, { gx: selected[0].gx, gz: selected[0].gz }) > 16) {
      continue;
    }

    selected.push(cand);
    markRectReserved(used, cand.gx, cand.gz, 2, 2);
    used.add(tileKey(cand.ejectTile.gx, cand.ejectTile.gz));
  }

  if (selected.length === 0) return null;

  // Pick a walkable coal tile for hand-mining kick-start Coal
  const handMineTile =
    coalTiles.find((t) => !used.has(tileKey(t.gx, t.gz)) && engine.canFootprintFit(t.gx, t.gz, 1, 1)) ??
    selected[0].coalTile;

  return { drills: selected, handMineTile };
}

interface ShorelineCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  outTile: GridCoord;
}

/**
 * Finds valid dry shoreline tiles adjacent to water (suitable for an `Offshore pump`)
 * within `maxRadius` of the Landing Pad.
 */
export function findShorelinePumpCandidates(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  maxRadius: number = 96
): ShorelineCandidate[] {
  const results: ShorelineCandidate[] = [];

  for (let r = 3; r <= maxRadius; r++) {
    const checkTile = (gx: number, gz: number): void => {
      // Fast water pre-rejection before string key allocation or footprint checks
      if (isWaterFn(gx, gz)) return;
      if (isTileInsideLandingPad(gx, gz)) return;
      if (reserved.size > 0 && reserved.has(tileKey(gx, gz))) return;
      if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) return;

      const autoDir = resolveOffshorePumpAutoDir(gx, gz, 0, isWaterFn);
      if (autoDir === null) return;
      const outGx = gx + CAPYTORIO_DIR_DX[autoDir];
      const outGz = gz + CAPYTORIO_DIR_DZ[autoDir];
      if (isWaterFn(outGx, outGz)) return;
      if (!engine.canFootprintFit(outGx, outGz, 1, 1, undefined, false, false)) return;

      results.push({
        gx,
        gz,
        dir: autoDir,
        outTile: { gx: outGx, gz: outGz },
      });
    };

    for (let dx = -r; dx <= r; dx++) {
      checkTile(CAPYTORIO_LANDING_PAD_GX + dx, CAPYTORIO_LANDING_PAD_GZ - r);
      checkTile(CAPYTORIO_LANDING_PAD_GX + dx, CAPYTORIO_LANDING_PAD_GZ + r);
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      checkTile(CAPYTORIO_LANDING_PAD_GX - r, CAPYTORIO_LANDING_PAD_GZ + dz);
      checkTile(CAPYTORIO_LANDING_PAD_GX + r, CAPYTORIO_LANDING_PAD_GZ + dz);
    }

    if (results.length >= 64 && r >= 52) break;
  }

  return results;
}

export interface PipeRouteWithUndergroundsResult {
  path: GridCoord[];
  tunnels: PlannedTunnelPair[];
}

interface PipeAStarNode {
  gx: number;
  gz: number;
  dir: number; // -1 for start, 0..3 for arrival dir
  g: number;
  f: number;
  parent: PipeAStarNode | null;
  tunnelFrom: GridCoord | null;
  tunnelDir: CapytorioDirection | null;
}

function pipeHeapPush(heap: PipeAStarNode[], node: PipeAStarNode): void {
  heap.push(node);
  let idx = heap.length - 1;
  while (idx > 0) {
    const p = (idx - 1) >> 1;
    if (heap[p].f <= heap[idx].f) break;
    const tmp = heap[p];
    heap[p] = heap[idx];
    heap[idx] = tmp;
    idx = p;
  }
}

function pipeHeapPop(heap: PipeAStarNode[]): PipeAStarNode {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let idx = 0;
    const len = heap.length;
    while (true) {
      const l = (idx << 1) + 1;
      const r = l + 1;
      let smallest = idx;
      if (l < len && heap[l].f < heap[smallest].f) smallest = l;
      if (r < len && heap[r].f < heap[smallest].f) smallest = r;
      if (smallest === idx) break;
      const tmp = heap[idx];
      heap[idx] = heap[smallest];
      heap[smallest] = tmp;
      idx = smallest;
    }
  }
  return top;
}

/**
 * Deterministic A* pipe router supporting surface `Pipe` segments AND `Pipe to ground` underground
 * jumps (span 2..10 tiles center-to-center) over belts, machines, water inlets, or reserved areas.
 * Automatically rejects tiles that would cause fluid mixing with non-water fluid entities.
 */
export function routePipeWithUndergrounds(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blockedTiles: ReadonlySet<string>,
  maxSteps: number = 9000
): PipeRouteWithUndergroundsResult | null {
  const minGx = Math.min(start.gx, goal.gx) - 24;
  const maxGx = Math.max(start.gx, goal.gx) + 24;
  const minGz = Math.min(start.gz, goal.gz) - 24;
  const maxGz = Math.max(start.gz, goal.gz) + 24;
  const spanX = maxGx - minGx + 1;
  const spanZ = maxGz - minGz + 1;
  const totalCells = spanX * spanZ;

  // Flat typed-array cache for surface pipe passability: 0 = uncomputed, 1 = ok, 2 = blocked
  const surfaceOk = new Int8Array(totalCells);

  const canPlaceSurfacePipe = (gx: number, gz: number): boolean => {
    const inBounds = gx >= minGx && gx <= maxGx && gz >= minGz && gz <= maxGz;
    const cellIdx = inBounds ? (gz - minGz) * spanX + (gx - minGx) : -1;
    if (cellIdx >= 0) {
      const cached = surfaceOk[cellIdx];
      if (cached !== 0) return cached === 1;
    }

    let ok = true;
    const isEndpoint =
      (gx === start.gx && gz === start.gz) || (gx === goal.gx && gz === goal.gz);
    if (isTileInsideLandingPad(gx, gz) || isWaterFn(gx, gz)) {
      ok = false;
    } else if (!isEndpoint && blockedTiles.has(tileKey(gx, gz))) {
      ok = false;
    } else if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
      ok = false;
    } else if (!engine.fluidNetwork.checkFluidMixingForPlacement('chest', 'pipe', gx, gz, 0).ok) {
      ok = false;
    }

    if (cellIdx >= 0) {
      surfaceOk[cellIdx] = ok ? 1 : 2;
    }
    return ok;
  };

  if (!canPlaceSurfacePipe(start.gx, start.gz) || !canPlaceSurfacePipe(goal.gx, goal.gz)) {
    return null;
  }

  if (start.gx === goal.gx && start.gz === goal.gz) {
    return { path: [start], tunnels: [] };
  }

  // Flat typed-array bestG indexed by cellIdx * 5 + (dir + 1)
  const bestG = new Float32Array(totalCells * 5);
  bestG.fill(Infinity);

  const startCellIdx = (start.gz - minGz) * spanX + (start.gx - minGx);
  bestG[startCellIdx * 5] = 0;

  const open: PipeAStarNode[] = [];
  pipeHeapPush(open, {
    gx: start.gx,
    gz: start.gz,
    dir: -1,
    g: 0,
    f: Math.abs(start.gx - goal.gx) + Math.abs(start.gz - goal.gz),
    parent: null,
    tunnelFrom: null,
    tunnelDir: null,
  });

  let expanded = 0;
  let goalNode: PipeAStarNode | null = null;

  while (open.length > 0 && expanded < maxSteps) {
    const cur = pipeHeapPop(open);
    expanded++;

    if (cur.gx === goal.gx && cur.gz === goal.gz) {
      goalNode = cur;
      break;
    }

    const curStateIdx = ((cur.gz - minGz) * spanX + (cur.gx - minGx)) * 5 + (cur.dir + 1);
    if (cur.g > bestG[curStateIdx] + 1e-4) continue;

    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      if (cur.dir !== -1 && d === oppositeFluidDir(cur.dir as CapytorioDirection)) continue;
      const dx = CAPYTORIO_DIR_DX[d];
      const dz = CAPYTORIO_DIR_DZ[d];
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;

      const turnPenalty = cur.dir !== -1 && cur.dir !== d ? 0.35 : 0;

      // 1. Standard adjacent surface pipe step
      if (canPlaceSurfacePipe(nx, nz)) {
        const ng = cur.g + 1 + turnPenalty;
        const nStateIdx = ((nz - minGz) * spanX + (nx - minGx)) * 5 + (d + 1);
        if (ng < bestG[nStateIdx]) {
          bestG[nStateIdx] = ng;
          pipeHeapPush(open, {
            gx: nx,
            gz: nz,
            dir: d,
            g: ng,
            f: ng + Math.abs(nx - goal.gx) + Math.abs(nz - goal.gz),
            parent: cur,
            tunnelFrom: null,
            tunnelDir: null,
          });
        }
        continue;
      }

      // 2. Underground Pipe-to-ground jump over obstacle(s) (span 2..10 tiles center-to-center)
      // Entry tile `cur` must NOT itself be an underground exit of a perpendicular tunnel or same tile
      if (cur.tunnelFrom !== null) continue;
      // Ensure entry can accept a `pipe_to_ground` oriented in `d`
      const entryMix = engine.fluidNetwork.checkFluidMixingForPlacement(
        'chest',
        'pipe_to_ground',
        cur.gx,
        cur.gz,
        d
      );
      if (!entryMix.ok) continue;

      for (let span = 2; span <= COAL_POWER_UNDERGROUND_PIPE_MAX_SPAN; span++) {
        const ex = cur.gx + dx * span;
        const ez = cur.gz + dz * span;
        if (ex < minGx || ex > maxGx || ez < minGz || ez > maxGz) break;
        if (!canPlaceSurfacePipe(ex, ez)) continue;

        const exitDir = oppositeFluidDir(d);
        const exitMix = engine.fluidNetwork.checkFluidMixingForPlacement(
          'chest',
          'pipe_to_ground',
          ex,
          ez,
          exitDir
        );
        if (!exitMix.ok) continue;

        // Don't jump through another existing pipe_to_ground of the same axis along the buried span
        let blockedByOtherUnderground = false;
        for (let s = 1; s < span; s++) {
          const mx = cur.gx + dx * s;
          const mz = cur.gz + dz * s;
          const existing = engine.getMachineAt(mx, mz);
          if (existing && getMachineVariant(existing) === 'pipe_to_ground') {
            blockedByOtherUnderground = true;
            break;
          }
        }
        if (blockedByOtherUnderground) break;

        // Slight cost preference for shorter tunnels while still strongly enabling obstacle jumps
        const ng = cur.g + span + 2.2 + turnPenalty;
        const nStateIdx = ((ez - minGz) * spanX + (ex - minGx)) * 5 + (d + 1);
        if (ng < bestG[nStateIdx]) {
          bestG[nStateIdx] = ng;
          pipeHeapPush(open, {
            gx: ex,
            gz: ez,
            dir: d,
            g: ng,
            f: ng + Math.abs(ex - goal.gx) + Math.abs(ez - goal.gz),
            parent: cur,
            tunnelFrom: { gx: cur.gx, gz: cur.gz },
            tunnelDir: d,
          });
        }
        break; // First clear exit tile past the obstacle
      }
    }
  }

  if (!goalNode) return null;

  const revPath: GridCoord[] = [];
  const revTunnels: PlannedTunnelPair[] = [];
  let cursor: PipeAStarNode | null = goalNode;
  while (cursor) {
    revPath.push({ gx: cursor.gx, gz: cursor.gz });
    if (cursor.tunnelFrom && cursor.tunnelDir !== null) {
      revTunnels.push({
        entry: cursor.tunnelFrom,
        exit: { gx: cursor.gx, gz: cursor.gz },
        dir: cursor.tunnelDir,
      });
    }
    cursor = cursor.parent;
  }

  revPath.reverse();
  revTunnels.reverse();
  return { path: revPath, tunnels: revTunnels };
}

/**
 * Finds a clear, dry tile for a `Small electric pole` that overlaps a target machine's footprint
 * (within `5x5` supply area) while avoiding `reserved` tiles and existing machines.
 */
export function findCoveringPoleTile(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>,
  preferNear?: GridCoord
): GridCoord | null {
  const boundsScratch: PoleSupplyBounds = {
    cx: 0,
    cz: 0,
    minGx: 0,
    maxGx: 0,
    minGz: 0,
    maxGz: 0,
  };
  let best: GridCoord | null = null;
  let bestScore = Infinity;
  const anchor = preferNear ?? { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ };

  for (let px = gx - 2; px <= gx + width + 1; px++) {
    for (let pz = gz - 2; pz <= gz + height + 1; pz++) {
      if (!canPlaceDryRect(engine, px, pz, 1, 1, reserved)) continue;
      computePoleSupplyBounds(px, pz, 1, 1, COAL_POWER_SMALL_POLE_SUPPLY, boundsScratch);
      if (
        !doesFootprintOverlapSupplyBounds(
          gx,
          gz,
          width,
          height,
          boundsScratch.minGx,
          boundsScratch.maxGx,
          boundsScratch.minGz,
          boundsScratch.maxGz
        )
      ) {
        continue;
      }
      const dist = manhattan({ gx: px, gz: pz }, anchor);
      if (dist < bestScore) {
        bestScore = dist;
        best = { gx: px, gz: pz };
      }
    }
  }
  return best;
}

export type PoleRelayTargetNode =
  | PlannedPowerNode
  | {
      cx: number;
      cz: number;
      maxWireDistance: number;
      isHub?: boolean;
      toolId?: TutorialElectricPoleId;
    };

function normalizeRelayTargetNodes(
  targetNodes: ReadonlyArray<PoleRelayTargetNode>
): PlannedPowerNode[] {
  const out: PlannedPowerNode[] = [];
  for (let i = 0; i < targetNodes.length; i++) {
    const t = targetNodes[i];
    if ('wireReach' in t) {
      out.push(t);
    } else {
      out.push({
        cx: t.cx,
        cz: t.cz,
        minGx: Math.floor(t.cx),
        maxGx: Math.ceil(t.cx),
        minGz: Math.floor(t.cz),
        maxGz: Math.ceil(t.cz),
        wireReach: t.maxWireDistance,
        isHub: Boolean(t.isHub),
        toolId: t.toolId,
      });
    }
  }
  return out;
}

/**
 * Multi-tier pole relay planner returning `[]` when `fromPole` is already within wire reach of
 * `targetNodes`, an ordered chain of `PlannedPolePlacement` from `fromPole` toward `targetNodes`,
 * or `null` if no valid path exists (allowing candidate-site rejection).
 */
export function planMultiTierPoleRelayOrNull(
  engine: CapytorioFactoryEngine,
  fromPole: GridCoord & { toolId?: TutorialElectricPoleId },
  targetNodes: ReadonlyArray<PoleRelayTargetNode>,
  reserved: ReadonlySet<string>,
  existingPlannedPoles: ReadonlyArray<GridCoord & { toolId?: TutorialElectricPoleId }> = [],
  budget?: TutorialPoleBudget
): PlannedPolePlacement[] | null {
  if (targetNodes.length === 0) return [];

  const fromToolId: TutorialElectricPoleId = fromPole.toolId ?? 'small_electric_pole';
  const fromCenter = getTutorialPoleCenter(fromPole.gx, fromPole.gz, fromToolId);
  const fromWireReach = CAPYTORIO_ELECTRIC_POLE_SPECS[fromToolId].maxWireDistance;

  const occupiedKeys = new Set<string>(reserved);
  reservePoleFootprint(occupiedKeys, fromPole.gx, fromPole.gz, fromToolId);
  for (let i = 0; i < existingPlannedPoles.length; i++) {
    const p = existingPlannedPoles[i];
    reservePoleFootprint(occupiedKeys, p.gx, p.gz, p.toolId ?? 'small_electric_pole');
  }

  const poweredTargets = normalizeRelayTargetNodes(targetNodes);
  const poleBudget = budget ?? createTutorialPoleBudget(engine);

  const bridge = planMultiTierPoleBridge(
    engine,
    poweredTargets,
    fromCenter.cx,
    fromCenter.cz,
    fromWireReach,
    occupiedKeys,
    poleBudget,
    false
  );
  if (bridge === null) return null;
  // Reverse so the hero walks smoothly from the power station anchor pole toward the Main Grid
  bridge.reverse();
  return bridge;
}

/**
 * Plans a multi-tier relay chain (`small_electric_pole`, `medium_electric_pole`, `big_electric_pole`,
 * or fallback `substation`) bridging from `fromPole` to any target node in `targetNodes`.
 */
export function planPoleRelayChain(
  engine: CapytorioFactoryEngine,
  fromPole: GridCoord & { toolId?: TutorialElectricPoleId },
  targetNodes: ReadonlyArray<PoleRelayTargetNode>,
  reserved: ReadonlySet<string>,
  existingPlannedPoles: ReadonlyArray<GridCoord & { toolId?: TutorialElectricPoleId }> = [],
  budget?: TutorialPoleBudget
): PlannedPolePlacement[] {
  return (
    planMultiTierPoleRelayOrNull(
      engine,
      fromPole,
      targetNodes,
      reserved,
      existingPlannedPoles,
      budget
    ) ?? []
  );
}

function getMainGridNodes(engine: CapytorioFactoryEngine): PlannedPowerNode[] {
  engine.getElectricNetworkSnapshot(1);
  const out: PlannedPowerNode[] = [];
  for (const node of engine.electricNetwork.nodes) {
    if (node.networkId === 1) {
      out.push({
        cx: node.cx,
        cz: node.cz,
        minGx: node.minSupplyGx,
        maxGx: node.maxSupplyGx,
        minGz: node.minSupplyGz,
        maxGz: node.maxSupplyGz,
        wireReach: node.maxWireDistance,
        isHub: node.nodeId < 0,
        toolId: isCapytorioElectricPoleVariant(node.variantId)
          ? (node.variantId as TutorialElectricPoleId)
          : undefined,
      });
    }
  }
  if (out.length === 0) {
    out.push({
      cx: CAPYTORIO_LANDING_PAD_GX,
      cz: CAPYTORIO_LANDING_PAD_GZ,
      minGx: CAPYTORIO_LANDING_PAD_GX - 8,
      maxGx: CAPYTORIO_LANDING_PAD_GX + 8,
      minGz: CAPYTORIO_LANDING_PAD_GZ - 8,
      maxGz: CAPYTORIO_LANDING_PAD_GZ + 8,
      wireReach: 18,
      isHub: true,
    });
  }
  return out;
}

function formatPoleRelayLabel(poles: readonly PlannedPolePlacement[], fallbackPrefix: string): string {
  if (poles.length === 0) return fallbackPrefix;
  const firstTier = poles[0].toolId;
  const allSame = poles.every((p) => p.toolId === firstTier);
  const tierName = allSame ? formatTutorialPoleDisplayName(firstTier) : 'power pole';
  return `${fallbackPrefix} (${poles.length} ${tierName}${poles.length === 1 ? '' : 's'})`;
}

function doesInserterFeedMachine(ins: CapytorioMachine, target: CapytorioMachine): boolean {
  if (ins.type !== 'inserter') return false;
  const reach = getMachineVariant(ins) === 'long_handed_inserter' ? 2 : 1;
  const dropGx = ins.gx + CAPYTORIO_DIR_DX[ins.dir] * reach;
  const dropGz = ins.gz + CAPYTORIO_DIR_DZ[ins.dir] * reach;
  const fp = getCapytorioFootprint(target.type, target.variantItemId, target.dir);
  return (
    dropGx >= target.gx &&
    dropGx < target.gx + fp.width &&
    dropGz >= target.gz &&
    dropGz < target.gz + fp.height
  );
}

interface DetectedPowerRow {
  originGx: number;
  originGz: number;
  blockDir: CapytorioDirection;
  headSide: CoalPowerHeadSide;
  expandSign: 1 | -1;
  beltDir: CapytorioDirection;
  boilers: CapytorioMachine[];
  usesCentralCorridor: boolean;
  stationNetId: number;
  stationPoles: GridCoord[];
}

function computeFrameOriginFromAnchorBoiler(b: CapytorioMachine): { originGx: number; originGz: number } {
  if (b.dir === 0) return { originGx: b.gx, originGz: b.gz - 11 };
  if (b.dir === 1) return { originGx: b.gx - 2, originGz: b.gz };
  if (b.dir === 2) return { originGx: b.gx - 3, originGz: b.gz - 2 };
  return { originGx: b.gx - 11, originGz: b.gz - 3 };
}

function isWaterConnectorMachine(m: CapytorioMachine | null | undefined): boolean {
  if (!m) return false;
  const v = getMachineVariant(m);
  return (
    v === 'pipe' ||
    v === 'pipe_to_ground' ||
    v === 'offshore_pump' ||
    v === 'pump' ||
    v === 'storage_tank'
  );
}

/**
 * Reconstructs the live geometry of an existing contiguous Boiler / Steam-engine power row
 * directly from world machines (zero persisted state required, works across all 4 orientations
 * and both headSide directions even after save/reload).
 */
function detectExistingPowerRow(
  engine: CapytorioFactoryEngine,
  existingBoilers: readonly CapytorioMachine[],
  existingEngines: readonly CapytorioMachine[]
): DetectedPowerRow | null {
  if (existingBoilers.length === 0) return null;

  // Group boilers by (dir, orthogonal lineCoord) and sort along local +X axis
  const groups = new Map<string, CapytorioMachine[]>();
  for (const b of existingBoilers) {
    const lineCoord = b.dir === 0 || b.dir === 2 ? b.gz : b.gx;
    const key = `${b.dir}:${lineCoord}`;
    const arr = groups.get(key);
    if (arr) arr.push(b);
    else groups.set(key, [b]);
  }

  const getLocalXCoord = (b: CapytorioMachine): number => {
    if (b.dir === 0) return b.gx;
    if (b.dir === 1) return b.gz;
    if (b.dir === 2) return -b.gx;
    return -b.gz;
  };

  let bestRun: CapytorioMachine[] = [];
  for (const arr of groups.values()) {
    arr.sort((a, b) => getLocalXCoord(a) - getLocalXCoord(b));
    let curRun: CapytorioMachine[] = [arr[0]];
    for (let i = 1; i < arr.length; i++) {
      const prev = curRun[curRun.length - 1];
      const next = arr[i];
      const delta = getLocalXCoord(next) - getLocalXCoord(prev);
      const prevSeg = engine.fluidNetwork.getMachineBoxSegment(prev.id, 0)?.segmentId;
      const nextSeg = engine.fluidNetwork.getMachineBoxSegment(next.id, 0)?.segmentId;
      if (delta === COAL_POWER_EXPANSION_COLUMN_W && prevSeg !== undefined && prevSeg === nextSeg) {
        curRun.push(next);
      } else {
        if (curRun.length > bestRun.length) bestRun = curRun;
        curRun = [next];
      }
    }
    if (curRun.length > bestRun.length) bestRun = curRun;
  }

  if (bestRun.length === 0) return null;

  const anchor = bestRun[0];
  const blockDir = anchor.dir;
  const { originGx, originGz } = computeFrameOriginFromAnchorBoiler(anchor);
  const rowCount = bestRun.length;

  // Detect whether the row uses our 6x15 central corridor (corridor pipe at lz=5, Back SE at lz=0..4)
  let corridorPipeHits = 0;
  let directBackSeHits = 0;
  for (let k = 0; k < rowCount; k++) {
    const lx = k * COAL_POWER_EXPANSION_COLUMN_W;
    const cp = transformBlockTile(originGx, originGz, blockDir, lx + 1, 5);
    const mAt5 = engine.getMachineAt(cp.gx, cp.gz);
    if (mAt5 && getMachineVariant(mAt5) === 'pipe') {
      corridorPipeHits++;
    } else if (mAt5 && getMachineVariant(mAt5) === 'steam_engine') {
      directBackSeHits++;
    }
  }
  const usesCentralCorridor = corridorPipeHits > 0 || directBackSeHits === 0;

  // Determine headSide ('west' => expand +X, 'east' => expand -X) from head Water pipe, Coal belt flow, and open space
  const westWaterOut = transformBlockTile(originGx, originGz, blockDir, -1, 12);
  const eastWaterOut = transformBlockTile(originGx, originGz, blockDir, rowCount * 3, 12);
  const westHasWaterPipe = isWaterConnectorMachine(engine.getMachineAt(westWaterOut.gx, westWaterOut.gz));
  const eastHasWaterPipe = isWaterConnectorMachine(engine.getMachineAt(eastWaterOut.gx, eastWaterOut.gz));

  const plusXDir = ((1 + blockDir) & 3) as CapytorioDirection;
  const minusXDir = ((3 + blockDir) & 3) as CapytorioDirection;
  let beltPlusCount = 0;
  let beltMinusCount = 0;
  for (let lx = 0; lx < rowCount * 3; lx++) {
    const bt = transformBlockTile(originGx, originGz, blockDir, lx, 14);
    const bm = engine.getMachineAt(bt.gx, bt.gz);
    if (bm && bm.type === 'belt') {
      if (bm.dir === plusXDir) beltPlusCount++;
      else if (bm.dir === minusXDir) beltMinusCount++;
    }
  }

  let headSide: CoalPowerHeadSide;
  if (westHasWaterPipe && !eastHasWaterPipe) {
    headSide = 'west';
  } else if (eastHasWaterPipe && !westHasWaterPipe) {
    headSide = 'east';
  } else if (beltPlusCount > beltMinusCount) {
    headSide = 'west';
  } else if (beltMinusCount > beltPlusCount) {
    headSide = 'east';
  } else {
    // Tie-breaker: check immediate 3x15 open space on +X vs -X
    const emptySet = new Set<string>();
    const plusRect = transformBlockSubRect(originGx, originGz, blockDir, rowCount * 3, 0, 3, BLOCK_H, 0);
    const minusRect = transformBlockSubRect(originGx, originGz, blockDir, -3, 0, 3, BLOCK_H, 0);
    const plusOk = canPlaceDryRect(engine, plusRect.gx, plusRect.gz, plusRect.width, plusRect.height, emptySet);
    const minusOk = canPlaceDryRect(engine, minusRect.gx, minusRect.gz, minusRect.width, minusRect.height, emptySet);
    headSide = plusOk || !minusOk ? 'west' : 'east';
  }

  const expandSign: 1 | -1 = headSide === 'west' ? 1 : -1;
  const beltDir: CapytorioDirection = expandSign === 1 ? plusXDir : minusXDir;

  // Identify station electric network and existing station poles
  let stationNetId = 0;
  for (const se of existingEngines) {
    if ((se.powerNetworkId ?? 0) > 0) {
      stationNetId = se.powerNetworkId!;
      break;
    }
  }
  const stationPoles: GridCoord[] = [];
  for (const node of engine.electricNetwork.nodes) {
    if (stationNetId > 0 && node.networkId !== stationNetId) continue;
    if (node.nodeId < 0) continue;
    // Include poles within 24 tiles of the existing boiler row
    if (bestRun.some((b) => manhattan({ gx: node.gx, gz: node.gz }, { gx: b.gx, gz: b.gz }) <= 28)) {
      stationPoles.push({ gx: node.gx, gz: node.gz });
    }
  }

  return {
    originGx,
    originGz,
    blockDir,
    headSide,
    expandSign,
    beltDir,
    boilers: bestRun,
    usesCentralCorridor,
    stationNetId,
    stationPoles,
  };
}

interface ExistingCollectorSpine {
  beltDir: CapytorioDirection;
  tailTile: GridCoord;
  headTile: GridCoord;
  spineTiles: GridCoord[];
  drillCount: number;
}

interface ExistingCoalMiningSite {
  existingBurnerDrills: CapytorioMachine[];
  existingElectricDrills: CapytorioMachine[];
  spines: ExistingCollectorSpine[];
  /** Existing Coal transport_belt tiles right at the Coal patch (local merge targets only). */
  mineBeltTiles: CapytorioMachine[];
  coalPatchTiles: GridCoord[];
  centerTile: GridCoord;
}

function getOpposingDrillSlotsForBeltTile(
  tx: number,
  tz: number,
  beltDir: CapytorioDirection
): [
  { gx: number; gz: number; dir: CapytorioDirection; flipped: boolean },
  { gx: number; gz: number; dir: CapytorioDirection; flipped: boolean },
] {
  if (beltDir === 1 || beltDir === 3) {
    return [
      { gx: tx, gz: tz - 2, dir: 2, flipped: true },
      { gx: tx, gz: tz + 1, dir: 0, flipped: false },
    ];
  }
  return [
    { gx: tx - 2, gz: tz, dir: 1, flipped: false },
    { gx: tx + 1, gz: tz, dir: 3, flipped: true },
  ];
}

function evaluateCoalDrillSlot(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number,
  dir: CapytorioDirection,
  flipped: boolean = false
): CoalDrillCandidate | null {
  if (!canPlaceDryRect(engine, gx, gz, 2, 2, reserved)) return null;
  let coalCount = 0;
  let otherOre = 0;
  let firstCoalTile: GridCoord | null = null;
  for (let dx = 0; dx < 2; dx++) {
    for (let dz = 0; dz < 2; dz++) {
      const rx = gx + dx;
      const rz = gz + dz;
      const res = sampleCapytorioBaseResource(rx, rz)?.resource ?? null;
      if (res === 'coal') {
        coalCount++;
        if (!firstCoalTile) firstCoalTile = { gx: rx, gz: rz };
      } else if (res !== null) {
        otherOre++;
      }
    }
  }
  if (coalCount === 0 || !firstCoalTile) return null;
  if (otherOre >= 2 && coalCount <= 1) return null;
  const eject = computeMachineFrontEjectTile(gx, gz, 2, 2, dir, flipped);
  return {
    gx,
    gz,
    dir,
    flipped: flipped || undefined,
    ejectTile: { gx: eject.targetGx, gz: eject.targetGz },
    coalTile: firstCoalTile,
    coalTileCount: coalCount,
  };
}

function evaluateSelfPoweringCoalDrillSlot(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  slot: SelfPoweringCoalDrillSlot
): CoalDrillCandidate | null {
  if (!canPlaceDryRect(engine, slot.gx, slot.gz, 2, 2, reserved)) return null;
  if (!canPlaceDryRect(engine, slot.spurBelt.gx, slot.spurBelt.gz, 1, 1, reserved)) return null;
  if (!canPlaceDryRect(engine, slot.fuelInserter.gx, slot.fuelInserter.gz, 1, 1, reserved)) {
    return null;
  }
  const base = evaluateCoalDrillSlot(engine, reserved, slot.gx, slot.gz, slot.dir, slot.flipped);
  if (!base) return null;
  return {
    ...base,
    spurBelt: { ...slot.spurBelt },
    fuelInserter: { ...slot.fuelInserter },
  };
}

function dirBetweenAdjacentTiles(from: GridCoord, to: GridCoord): CapytorioDirection | null {
  const dx = to.gx - from.gx;
  const dz = to.gz - from.gz;
  if (dx === 0 && dz === -1) return 0;
  if (dx === 1 && dz === 0) return 1;
  if (dx === 0 && dz === 1) return 2;
  if (dx === -1 && dz === 0) return 3;
  return null;
}

/**
 * Inspects live Coal drills and their shared collector belt spine(s) at the Coal patch so
 * re-run expansions can extend the existing Coal mine in-place without building a new trunk belt.
 */
function detectExistingCoalMiningSite(engine: CapytorioFactoryEngine): ExistingCoalMiningSite | null {
  const existingBurnerDrills: CapytorioMachine[] = [];
  const existingElectricDrills: CapytorioMachine[] = [];

  for (const m of engine.machines.values()) {
    const v = getMachineVariant(m);
    if (m.type !== 'drill' || v === 'offshore_pump' || v === 'pumpjack') continue;
    const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
    let hasCoal = false;
    for (let dx = 0; dx < fp.width && !hasCoal; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        if (sampleCapytorioBaseResource(m.gx + dx, m.gz + dz)?.resource === 'coal') {
          hasCoal = true;
          break;
        }
      }
    }
    if (!hasCoal) continue;
    if (v === 'burner_mining_drill') existingBurnerDrills.push(m);
    else existingElectricDrills.push(m);
  }

  const allDrills = [...existingBurnerDrills, ...existingElectricDrills];
  if (allDrills.length === 0) return null;

  // Flood-fill the connected Coal patch around the first existing Coal drill
  const coalPatchTiles: GridCoord[] = [];
  const visitedCoal = new Set<string>();
  const seedQueue: GridCoord[] = [];
  for (const d of allDrills) {
    const fp = getCapytorioFootprint(d.type, d.variantItemId, d.dir);
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const tx = d.gx + dx;
        const tz = d.gz + dz;
        const k = tileKey(tx, tz);
        if (!visitedCoal.has(k) && sampleCapytorioBaseResource(tx, tz)?.resource === 'coal') {
          visitedCoal.add(k);
          seedQueue.push({ gx: tx, gz: tz });
        }
      }
    }
  }
  let qHead = 0;
  while (qHead < seedQueue.length && coalPatchTiles.length < 520) {
    const cur = seedQueue[qHead++];
    coalPatchTiles.push(cur);
    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      const nx = cur.gx + CAPYTORIO_DIR_DX[d];
      const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
      const k = tileKey(nx, nz);
      if (visitedCoal.has(k) || isWaterFn(nx, nz)) continue;
      if (sampleCapytorioBaseResource(nx, nz)?.resource === 'coal') {
        visitedCoal.add(k);
        seedQueue.push({ gx: nx, gz: nz });
      }
    }
  }

  // Compute Coal patch bounding box for strict local-belt filtering (never touch distant trunk belts!)
  let minCoalX = Infinity;
  let maxCoalX = -Infinity;
  let minCoalZ = Infinity;
  let maxCoalZ = -Infinity;
  for (const ct of coalPatchTiles) {
    if (ct.gx < minCoalX) minCoalX = ct.gx;
    if (ct.gx > maxCoalX) maxCoalX = ct.gx;
    if (ct.gz < minCoalZ) minCoalZ = ct.gz;
    if (ct.gz > maxCoalZ) maxCoalZ = ct.gz;
  }
  const isNearCoalPatch = (gx: number, gz: number, margin: number): boolean =>
    gx >= minCoalX - margin &&
    gx <= maxCoalX + margin &&
    gz >= minCoalZ - margin &&
    gz <= maxCoalZ + margin;

  // Helper: resolve the central collector spine belt fed by a drill (handles 1-tile spur belt OR direct eject)
  const resolveDrillCollectorBelt = (d: CapytorioMachine): CapytorioMachine | null => {
    const fp = getCapytorioFootprint(d.type, d.variantItemId, d.dir);
    const ej = computeMachineFrontEjectTile(d.gx, d.gz, fp.width, fp.height, d.dir, Boolean(d.flipped));
    const m1 = engine.getMachineAt(ej.targetGx, ej.targetGz);
    if (!m1 || m1.type !== 'belt') return null;
    if (m1.dir === d.dir) {
      const m2 = engine.getMachineAt(
        m1.gx + CAPYTORIO_DIR_DX[m1.dir],
        m1.gz + CAPYTORIO_DIR_DZ[m1.dir]
      );
      if (m2 && m2.type === 'belt' && m2.dir !== m1.dir) {
        return m2;
      }
    }
    return m1;
  };

  // Trace straight collector belt spines fed by existing Coal drills
  const spines: ExistingCollectorSpine[] = [];
  const claimedSpineBelts = new Set<string>();
  const mineBeltMap = new Map<string, CapytorioMachine>();

  for (const d of allDrills) {
    const beltM = resolveDrillCollectorBelt(d);
    if (!beltM) continue;
    const bKey = tileKey(beltM.gx, beltM.gz);
    if (claimedSpineBelts.has(bKey)) continue;

    const beltDir = beltM.dir;
    const fdx = CAPYTORIO_DIR_DX[beltDir];
    const fdz = CAPYTORIO_DIR_DZ[beltDir];

    // Walk backward to the exact tail of this straight collector spine
    let tx = beltM.gx;
    let tz = beltM.gz;
    for (let step = 0; step < 32; step++) {
      const prevM = engine.getMachineAt(tx - fdx, tz - fdz);
      if (prevM && prevM.type === 'belt' && prevM.dir === beltDir) {
        tx -= fdx;
        tz -= fdz;
      } else {
        break;
      }
    }
    const tailTile: GridCoord = { gx: tx, gz: tz };

    // Walk forward along this straight collector spine while within Coal patch margin
    const spineTiles: GridCoord[] = [];
    let hx = tx;
    let hz = tz;
    for (let step = 0; step < 48; step++) {
      const curM = engine.getMachineAt(hx, hz);
      if (!curM || curM.type !== 'belt' || curM.dir !== beltDir) break;
      if (step > 0 && !isNearCoalPatch(hx, hz, 8)) break;
      const ck = tileKey(hx, hz);
      claimedSpineBelts.add(ck);
      mineBeltMap.set(ck, curM);
      spineTiles.push({ gx: hx, gz: hz });
      hx += fdx;
      hz += fdz;
    }

    if (spineTiles.length === 0) continue;
    const spineSet = new Set(spineTiles.map((p) => tileKey(p.gx, p.gz)));
    let drillCount = 0;
    for (const od of allDrills) {
      const cb = resolveDrillCollectorBelt(od);
      if (cb && spineSet.has(tileKey(cb.gx, cb.gz))) drillCount++;
    }
    spines.push({
      beltDir,
      tailTile,
      headTile: spineTiles[spineTiles.length - 1],
      spineTiles,
      drillCount,
    });
  }

  // Also trace connected transport_belt tiles downstream from each spine head ONLY while within 10 tiles of Coal patch
  for (const sp of spines) {
    let curM: CapytorioMachine | null | undefined = engine.getMachineAt(sp.headTile.gx, sp.headTile.gz);
    for (let step = 0; step < 16 && curM && curM.type === 'belt'; step++) {
      if (!isNearCoalPatch(curM.gx, curM.gz, 10)) break;
      mineBeltMap.set(tileKey(curM.gx, curM.gz), curM);
      const nx = curM.gx + CAPYTORIO_DIR_DX[curM.dir];
      const nz = curM.gz + CAPYTORIO_DIR_DZ[curM.dir];
      curM = engine.getMachineAt(nx, nz);
    }
  }

  spines.sort((a, b) => b.drillCount - a.drillCount || b.spineTiles.length - a.spineTiles.length);
  const centerTile =
    spines[0]?.spineTiles[Math.floor(spines[0].spineTiles.length * 0.5)] ?? {
      gx: allDrills[0].gx,
      gz: allDrills[0].gz,
    };

  return {
    existingBurnerDrills,
    existingElectricDrills,
    spines,
    mineBeltTiles: Array.from(mineBeltMap.values()),
    coalPatchTiles,
    centerTile,
  };
}

interface CoalMiningExpansionPlan {
  newDrills: CoalDrillCandidate[];
  beltActions: PlannedBeltDrag[];
  handMineTile: GridCoord;
  centerTile: GridCoord;
  fuelBudget: CoalPowerFuelBudget;
  existingBurnerCount: number;
  existingElectricCount: number;
  existingDrillTiles: GridCoord[];
}

/**
 * Expands the existing Coal mining site IN-PLACE onto the existing collector belt so total Coal
 * production meets or exceeds the calculated Boiler consumption rate (and doubles Run #1's
 * 6-drill mine to 12 drills on Run #2) — NEVER building a new belt from Coal to the Boiler array.
 */
function planInPlaceCoalMiningExpansion(
  engine: CapytorioFactoryEngine,
  blockedTiles: ReadonlySet<string>,
  targetTotalBoilers: number
): CoalMiningExpansionPlan | null {
  const site = detectExistingCoalMiningSite(engine);
  if (!site || site.spines.length === 0) return null;

  const fuelBudget = computeCoalPowerFuelBudget(
    targetTotalBoilers,
    site.existingBurnerDrills.length,
    site.existingElectricDrills.length,
    true
  );
  const targetNewDrills = fuelBudget.targetAdditionalBurnerDrills;
  const existingDrillTiles: GridCoord[] = [
    ...site.existingBurnerDrills,
    ...site.existingElectricDrills,
  ].map((d) => ({ gx: d.gx, gz: d.gz }));

  const reserved = new Set<string>(blockedTiles);
  const newDrills: CoalDrillCandidate[] = [];
  const beltActions: PlannedBeltDrag[] = [];
  const activeMineBelts: Array<{ gx: number; gz: number; dir: CapytorioDirection }> =
    site.mineBeltTiles.map((b) => ({ gx: b.gx, gz: b.gz, dir: b.dir }));

  // Tier 1: Fill any open self-powering 2x2 Coal drill + spur + Burner inserter slots along existing spine(s) (0 extra spine belts!)
  for (const sp of site.spines) {
    if (newDrills.length >= targetNewDrills) break;
    const fdx = CAPYTORIO_DIR_DX[sp.beltDir];
    const fdz = CAPYTORIO_DIR_DZ[sp.beltDir];
    const spineSet = new Set(sp.spineTiles.map((p) => tileKey(p.gx, p.gz)));
    for (const bt of sp.spineTiles) {
      if (newDrills.length >= targetNewDrills) break;
      if (!spineSet.has(tileKey(bt.gx + fdx, bt.gz + fdz))) continue;
      const [slotA, slotB] = getSelfPoweringCoalDrillSlots(bt.gx, bt.gz, sp.beltDir);
      for (const slot of [slotA, slotB]) {
        if (newDrills.length >= targetNewDrills) break;
        const cand = evaluateSelfPoweringCoalDrillSlot(engine, reserved, slot);
        if (!cand) continue;
        newDrills.push(cand);
        reserveCoalDrillCandidate(reserved, cand);
      }
    }
  }

  // Tier 2: Extend existing collector belt tail(s) straight backward deeper into the Coal patch with self-powering pairs!
  for (const sp of site.spines) {
    if (newDrills.length >= targetNewDrills) break;
    const fdx = CAPYTORIO_DIR_DX[sp.beltDir];
    const fdz = CAPYTORIO_DIR_DZ[sp.beltDir];
    const stepTiles: GridCoord[] = [];
    const addedForSpine: CoalDrillCandidate[] = [];
    let furthestUsedStep = -1;
    let emptySteps = 0;

    for (let step = 1; step <= 18 && newDrills.length + addedForSpine.length < targetNewDrills; step++) {
      const tx = sp.tailTile.gx - fdx * step;
      const tz = sp.tailTile.gz - fdz * step;
      if (!canPlaceDryRect(engine, tx, tz, 1, 1, reserved)) break;
      stepTiles.push({ gx: tx, gz: tz });

      // Upstream = (tx, tz), downstream = (tx + fdx, tz + fdz) which is step-1 (on the extended/existing spine!)
      const [slotA, slotB] = getSelfPoweringCoalDrillSlots(tx, tz, sp.beltDir);
      let placedHere = 0;
      for (const slot of [slotA, slotB]) {
        if (newDrills.length + addedForSpine.length >= targetNewDrills) break;
        const beltProbeReserved = new Set<string>(reserved);
        for (const p of stepTiles) beltProbeReserved.add(tileKey(p.gx, p.gz));
        for (const d of addedForSpine) reserveCoalDrillCandidate(beltProbeReserved, d);

        const cand = evaluateSelfPoweringCoalDrillSlot(engine, beltProbeReserved, slot);
        if (!cand) continue;
        addedForSpine.push(cand);
        placedHere++;
        furthestUsedStep = step - 1;
      }

      if (placedHere > 0) {
        emptySteps = 0;
      } else {
        emptySteps++;
        if (emptySteps >= 4) break;
      }
    }

    if (addedForSpine.length > 0 && furthestUsedStep >= 0) {
      // Belt flows FROM furthest new tail tile -> STRAIGHT into the back of existing sp.tailTile!
      const tailExtPath = stepTiles.slice(0, furthestUsedStep + 1).reverse();
      for (const d of addedForSpine) {
        newDrills.push(d);
        reserveCoalDrillCandidate(reserved, d);
      }
      for (const p of tailExtPath) {
        reserved.add(tileKey(p.gx, p.gz));
        activeMineBelts.push({ gx: p.gx, gz: p.gz, dir: sp.beltDir });
      }
      beltActions.push({
        kind: 'drag_belt_line',
        label: `Extend existing Coal collector belt tail (+${addedForSpine.length} self-powering Burner drills)`,
        path: tailExtPath,
        tunnels: [],
        finalDirOverride: sp.beltDir,
      });
    }
  }

  // Tier 3: Add parallel self-powering mining column(s) (7-tile width pitch: perp = +-7, +-14) merging via
  // a short local T-merge belt (<= 14 tiles) straight into the existing Coal collector belt — NEVER a new trunk belt!
  if (newDrills.length < targetNewDrills) {
    const primary = site.spines[0];
    const fdx = CAPYTORIO_DIR_DX[primary.beltDir];
    const fdz = CAPYTORIO_DIR_DZ[primary.beltDir];
    const px = -fdz;
    const pz = fdx;
    const parallelOffsets = [7, -7, 14, -14];

    for (const perpOff of parallelOffsets) {
      if (newDrills.length >= targetNewDrills) break;
      const remainingNeed = targetNewDrills - newDrills.length;

      interface ParallelCandidate {
        drills: CoalDrillCandidate[];
        beltPath: GridCoord[];
        tunnels: PlannedTunnelPair[];
        finalDir: CapytorioDirection;
        score: number;
      }
      let bestParallel: ParallelCandidate | null = null;

      const candidateDirs: CapytorioDirection[] = [
        primary.beltDir,
        oppositeFluidDir(primary.beltDir),
      ];

      for (const pDir of candidateDirs) {
        const pFdx = CAPYTORIO_DIR_DX[pDir];
        const pFdz = CAPYTORIO_DIR_DZ[pDir];
        const baseGx = primary.tailTile.gx + px * perpOff;
        const baseGz = primary.tailTile.gz + pz * perpOff;

        const segments: Array<GridCoord[]> = [];
        let curSeg: GridCoord[] = [];
        for (let along = -8; along <= 14; along++) {
          const tx = baseGx + pFdx * along;
          const tz = baseGz + pFdz * along;
          if (canPlaceDryRect(engine, tx, tz, 1, 1, reserved)) {
            curSeg.push({ gx: tx, gz: tz });
          } else {
            if (curSeg.length >= 2) segments.push(curSeg);
            curSeg = [];
          }
        }
        if (curSeg.length >= 2) segments.push(curSeg);

        for (const seg of segments) {
          const segReserved = new Set<string>(reserved);
          for (const p of seg) segReserved.add(tileKey(p.gx, p.gz));
          const segDrills: CoalDrillCandidate[] = [];
          let firstActiveIdx = seg.length;
          let lastActiveIdx = -1;

          // Step up to seg.length - 2 so both seg[i] (upstream) and seg[i+1] (downstream for Burner inserter) exist
          for (let i = 0; i < seg.length - 1 && segDrills.length < remainingNeed; i++) {
            const bt = seg[i];
            const [slotA, slotB] = getSelfPoweringCoalDrillSlots(bt.gx, bt.gz, pDir);
            for (const slot of [slotA, slotB]) {
              if (segDrills.length >= remainingNeed) break;
              const cand = evaluateSelfPoweringCoalDrillSlot(engine, segReserved, slot);
              if (!cand) continue;
              segDrills.push(cand);
              reserveCoalDrillCandidate(segReserved, cand);
              if (i < firstActiveIdx) firstActiveIdx = i;
              if (i + 1 > lastActiveIdx) lastActiveIdx = i + 1;
            }
          }

          if (segDrills.length < 2 || lastActiveIdx < firstActiveIdx) continue;
          const collectorSlice = seg.slice(firstActiveIdx, lastActiveIdx + 1);
          const lastBelt = collectorSlice[collectorSlice.length - 1];
          const exitTile: GridCoord = { gx: lastBelt.gx + pFdx, gz: lastBelt.gz + pFdz };
          if (!canPlaceDryRect(engine, exitTile.gx, exitTile.gz, 1, 1, reserved)) continue;

          // Find shortest local T-merge into ANY existing Coal belt tile right at the Coal patch (<= 14 tiles!)
          const mergeBlocked = new Set<string>(reserved);
          for (const d of segDrills) reserveCoalDrillCandidate(mergeBlocked, d);
          for (const bt of collectorSlice) mergeBlocked.add(tileKey(bt.gx, bt.gz));

          const mergeTargets: Array<{ adj: GridCoord; dirIntoBelt: CapytorioDirection; dist: number }> = [];
          const seenAdj = new Set<string>();
          for (const eb of activeMineBelts) {
            const frontDir = eb.dir;
            for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
              if (d === frontDir) continue;
              const adj: GridCoord = {
                gx: eb.gx + CAPYTORIO_DIR_DX[d],
                gz: eb.gz + CAPYTORIO_DIR_DZ[d],
              };
              const ak = tileKey(adj.gx, adj.gz);
              if (seenAdj.has(ak)) continue;
              if (!canPlaceDryRect(engine, adj.gx, adj.gz, 1, 1, mergeBlocked)) continue;
              const dirIntoBelt = dirBetweenAdjacentTiles(adj, eb);
              if (dirIntoBelt === null) continue;
              const dist = manhattan(exitTile, adj);
              if (dist > 14) continue;
              seenAdj.add(ak);
              mergeTargets.push({ adj, dirIntoBelt, dist });
            }
          }
          mergeTargets.sort((a, b) => a.dist - b.dist);

          for (const mt of mergeTargets.slice(0, 8)) {
            const route =
              exitTile.gx === mt.adj.gx && exitTile.gz === mt.adj.gz
                ? { path: [exitTile], tunnels: [] as PlannedTunnelPair[] }
                : routeBeltWithTunnels(engine, exitTile, mt.adj, mergeBlocked, true, 1600);
            if (!route || route.path.length === 0 || route.path.length > 14) continue;

            const combinedPath: GridCoord[] = [...collectorSlice];
            for (const pt of route.path) {
              const prev = combinedPath[combinedPath.length - 1];
              if (!prev || prev.gx !== pt.gx || prev.gz !== pt.gz) {
                combinedPath.push(pt);
              }
            }
            const score = segDrills.length * 100 - route.path.length * 4 - route.tunnels.length * 8;
            if (!bestParallel || score > bestParallel.score) {
              bestParallel = {
                drills: segDrills,
                beltPath: combinedPath,
                tunnels: route.tunnels,
                finalDir: mt.dirIntoBelt,
                score,
              };
            }
            break;
          }
        }
      }

      if (bestParallel) {
        for (const d of bestParallel.drills) {
          newDrills.push(d);
          reserveCoalDrillCandidate(reserved, d);
        }
        for (const p of bestParallel.beltPath) {
          reserved.add(tileKey(p.gx, p.gz));
        }
        beltActions.push({
          kind: 'drag_belt_line',
          label: `Merge parallel self-powering Coal mining row (+${bestParallel.drills.length} drills) into existing Coal belt`,
          path: bestParallel.beltPath,
          tunnels: bestParallel.tunnels,
          finalDirOverride: bestParallel.finalDir,
        });
      }
    }
  }

  // Tier 4: Opportunistically attach any remaining single drills directly ejecting onto existing Coal belt tiles (0 extra belts!)
  if (newDrills.length < targetNewDrills) {
    for (const eb of activeMineBelts) {
      if (newDrills.length >= targetNewDrills) break;
      const [slotA, slotB] = getOpposingDrillSlotsForBeltTile(eb.gx, eb.gz, eb.dir);
      for (const slot of [slotA, slotB]) {
        if (newDrills.length >= targetNewDrills) break;
        const cand = evaluateCoalDrillSlot(engine, reserved, slot.gx, slot.gz, slot.dir, slot.flipped);
        if (!cand) continue;
        newDrills.push(cand);
        reserveCoalDrillCandidate(reserved, cand);
      }
    }
  }

  // Pick a walkable Coal tile right beside the expanded Coal mine for starter-fuel top-up
  let handMineTile: GridCoord = newDrills[0]?.coalTile ?? site.centerTile;
  let bestDist = Infinity;
  for (const ct of site.coalPatchTiles) {
    if (reserved.has(tileKey(ct.gx, ct.gz))) continue;
    if (!engine.canFootprintFit(ct.gx, ct.gz, 1, 1)) continue;
    const d = manhattan(ct, site.centerTile);
    if (d < bestDist) {
      bestDist = d;
      handMineTile = ct;
      if (d <= 3) break;
    }
  }

  return {
    newDrills,
    beltActions,
    handMineTile,
    centerTile: site.centerTile,
    fuelBudget,
    existingBurnerCount: site.existingBurnerDrills.length,
    existingElectricCount: site.existingElectricDrills.length,
    existingDrillTiles,
  };
}

/**
 * Finds the nearest dry, walkable Stone tile to `preferNear` so Run #2 can batch-mine any Stone
 * shortfall in ONE single stop on the way to the Coal patch (zero backtracking!).
 */
function findNearestWalkableStoneTile(
  engine: CapytorioFactoryEngine,
  preferNear: GridCoord,
  maxRadius: number = 150
): GridCoord | null {
  for (let r = 2; r <= maxRadius; r += r > 24 ? 2 : 1) {
    const check = (gx: number, gz: number): GridCoord | null => {
      if (isWaterFn(gx, gz)) return null;
      const live = engine.getResourceAt(gx, gz);
      if (!live || live.resource !== 'stone' || live.richness <= 0) return null;
      if (!engine.canFootprintFit(gx, gz, 1, 1)) return null;
      return { gx, gz };
    };
    for (let dx = -r; dx <= r; dx += r > 24 ? 2 : 1) {
      const a = check(preferNear.gx + dx, preferNear.gz - r);
      if (a) return a;
      const b = check(preferNear.gx + dx, preferNear.gz + r);
      if (b) return b;
    }
    for (let dz = -r + 1; dz <= r - 1; dz += r > 24 ? 2 : 1) {
      const c = check(preferNear.gx - r, preferNear.gz + dz);
      if (c) return c;
      const d = check(preferNear.gx + r, preferNear.gz + dz);
      if (d) return d;
    }
  }
  return null;
}

/**
 * Expands a healthy existing Coal Power Station IN-PLACE on subsequent tutorial runs:
 * - Doubles the existing Boiler / Steam-engine row along its open expansion end (e.g. 2->4 Boilers,
 *   4->8 Steam engines = 7.2 MW on Run #2, scaling up to 1:20:40 = 36 MW across runs).
 * - Calculates exact full-load Boiler Coal consumption and expands the existing Coal mining site
 *   IN-PLACE onto the existing collector belt (never running a new belt from Coal to Boilers!).
 * - Extends the existing Coal belt straight forward along the new Boilers and wires new Steam
 *   engines into the existing station electric network via inline central Small electric poles.
 * Returns `null` when already at full 20-boiler capacity or no unobstructed expansion column fits.
 */
function tryPlanExistingStationExpansion(
  engine: CapytorioFactoryEngine,
  existingBoilers: readonly CapytorioMachine[],
  existingEngines: readonly CapytorioMachine[],
  alreadyConnectedToGrid: boolean,
  waterTapTile: GridCoord
): CoalPowerTutorialPlanResult | null {
  const row = detectExistingPowerRow(engine, existingBoilers, existingEngines);
  if (!row) return null;

  const existingRowBoilers = row.boilers.length;
  if (existingRowBoilers >= COAL_POWER_TARGET_TOTAL_BOILERS) {
    return null;
  }

  // Double the existing power generation row (2->4, 4->8, 8->16, 16->20 Boilers), clamped by open runway
  const desiredAddCols = Math.min(
    Math.max(1, existingRowBoilers),
    COAL_POWER_TARGET_TOTAL_BOILERS - existingRowBoilers
  );

  const expansionReserved = new Set<string>();
  const columnHeight = row.usesCentralCorridor ? BLOCK_H : BLOCK_H - 1;
  const columnStartLz = row.usesCentralCorridor ? 0 : 1;

  const addedColumns: Array<{
    lx: number;
    boiler: RotatedSubRect;
    seFront: RotatedSubRect;
    seBack: RotatedSubRect;
    corridorPipe: GridCoord | null;
    inserter: RotatedSubRect;
    beltTiles: GridCoord[];
  }> = [];

  for (let col = 0; col < desiredAddCols; col++) {
    const lx =
      row.expandSign === 1
        ? existingRowBoilers * COAL_POWER_EXPANSION_COLUMN_W + col * COAL_POWER_EXPANSION_COLUMN_W
        : -(col + 1) * COAL_POWER_EXPANSION_COLUMN_W;
    const colRect = transformBlockSubRect(
      row.originGx,
      row.originGz,
      row.blockDir,
      lx,
      columnStartLz,
      COAL_POWER_EXPANSION_COLUMN_W,
      columnHeight,
      0
    );
    if (
      !canPlaceDryRect(
        engine,
        colRect.gx,
        colRect.gz,
        colRect.width,
        colRect.height,
        expansionReserved
      )
    ) {
      break;
    }

    const boiler = transformBlockSubRect(row.originGx, row.originGz, row.blockDir, lx, 11, 3, 2, 0);
    const seFront = transformBlockSubRect(row.originGx, row.originGz, row.blockDir, lx, 6, 3, 5, 0);
    const seBack = transformBlockSubRect(
      row.originGx,
      row.originGz,
      row.blockDir,
      lx,
      row.usesCentralCorridor ? 0 : 1,
      3,
      5,
      0
    );
    const corridorPipe = row.usesCentralCorridor
      ? transformBlockTile(row.originGx, row.originGz, row.blockDir, lx + 1, 5)
      : null;
    const inserter = transformBlockSubRect(
      row.originGx,
      row.originGz,
      row.blockDir,
      lx + 1,
      13,
      1,
      1,
      0
    );

    const beltTiles: GridCoord[] = [];
    if (row.expandSign === 1) {
      for (let bx = 0; bx < COAL_POWER_EXPANSION_COLUMN_W; bx++) {
        beltTiles.push(transformBlockTile(row.originGx, row.originGz, row.blockDir, lx + bx, 14));
      }
    } else {
      for (let bx = COAL_POWER_EXPANSION_COLUMN_W - 1; bx >= 0; bx--) {
        beltTiles.push(transformBlockTile(row.originGx, row.originGz, row.blockDir, lx + bx, 14));
      }
    }

    markRectReserved(expansionReserved, colRect.gx, colRect.gz, colRect.width, colRect.height);
    addedColumns.push({ lx, boiler, seFront, seBack, corridorPipe, inserter, beltTiles });
  }

  if (addedColumns.length === 0) {
    return null;
  }

  // Plan inline Small electric pole(s) covering every newly added Steam engine & auto-wiring to existing station poles
  const addedPoles: PlannedPolePlacement[] = [];
  const knownPoles: GridCoord[] = [...row.stationPoles];
  const boundsScratch: PoleSupplyBounds = { cx: 0, cz: 0, minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 };

  const doesPoleReachKnown = (pt: GridCoord): boolean =>
    knownPoles.length === 0 ||
    knownPoles.some((kp) => euclid(kp.gx, kp.gz, pt.gx, pt.gz) <= COAL_POWER_SMALL_POLE_WIRE_REACH);

  for (let c = 0; c < addedColumns.length; c += 2) {
    const firstCol = addedColumns[c];
    const secondCol = addedColumns[c + 1] ?? null;
    const poleLz = row.usesCentralCorridor ? 5 : 0;
    const preferredLx = row.expandSign === 1 ? firstCol.lx + 2 : firstCol.lx;
    const candidateLxs =
      row.expandSign === 1
        ? [preferredLx, firstCol.lx, firstCol.lx + 1]
        : [preferredLx, firstCol.lx + 2, firstCol.lx + 1];

    let chosenPole: GridCoord | null = null;
    for (const plx of candidateLxs) {
      const pt = transformBlockTile(row.originGx, row.originGz, row.blockDir, plx, poleLz);
      // Avoid overwriting corridor pipe at (lx+1, 5)
      if (row.usesCentralCorridor && plx === firstCol.lx + 1) continue;
      if (
        !canPlaceDryRect(engine, pt.gx, pt.gz, 1, 1, new Set<string>()) ||
        (firstCol.corridorPipe && pt.gx === firstCol.corridorPipe.gx && pt.gz === firstCol.corridorPipe.gz)
      ) {
        continue;
      }
      computePoleSupplyBounds(pt.gx, pt.gz, 1, 1, COAL_POWER_SMALL_POLE_SUPPLY, boundsScratch);
      const coversFirst =
        doesFootprintOverlapSupplyBounds(
          firstCol.seFront.gx,
          firstCol.seFront.gz,
          firstCol.seFront.width,
          firstCol.seFront.height,
          boundsScratch.minGx,
          boundsScratch.maxGx,
          boundsScratch.minGz,
          boundsScratch.maxGz
        ) &&
        doesFootprintOverlapSupplyBounds(
          firstCol.seBack.gx,
          firstCol.seBack.gz,
          firstCol.seBack.width,
          firstCol.seBack.height,
          boundsScratch.minGx,
          boundsScratch.maxGx,
          boundsScratch.minGz,
          boundsScratch.maxGz
        );
      if (!coversFirst) continue;
      if (secondCol) {
        const coversSecond =
          doesFootprintOverlapSupplyBounds(
            secondCol.seFront.gx,
            secondCol.seFront.gz,
            secondCol.seFront.width,
            secondCol.seFront.height,
            boundsScratch.minGx,
            boundsScratch.maxGx,
            boundsScratch.minGz,
            boundsScratch.maxGz
          ) &&
          doesFootprintOverlapSupplyBounds(
            secondCol.seBack.gx,
            secondCol.seBack.gz,
            secondCol.seBack.width,
            secondCol.seBack.height,
            boundsScratch.minGx,
            boundsScratch.maxGx,
            boundsScratch.minGz,
            boundsScratch.maxGz
          );
        if (!coversSecond && plx === preferredLx) continue;
      }
      if (doesPoleReachKnown(pt) || chosenPole === null) {
        chosenPole = pt;
        if (doesPoleReachKnown(pt)) break;
      }
    }

    if (chosenPole) {
      // If existing station pole was shifted slightly out of 7.5 reach, bridge cleanly along the lz=5 corridor!
      if (!doesPoleReachKnown(chosenPole) && knownPoles.length > 0 && row.usesCentralCorridor) {
        const bridgeLx = row.expandSign === 1 ? firstCol.lx - 1 : firstCol.lx + 3;
        const bridgePt = transformBlockTile(row.originGx, row.originGz, row.blockDir, bridgeLx, 5);
        if (
          canPlaceDryRect(engine, bridgePt.gx, bridgePt.gz, 1, 1, new Set<string>()) &&
          doesPoleReachKnown(bridgePt) &&
          euclid(bridgePt.gx, bridgePt.gz, chosenPole.gx, chosenPole.gz) <=
            COAL_POWER_SMALL_POLE_WIRE_REACH
        ) {
          addedPoles.push({ gx: bridgePt.gx, gz: bridgePt.gz, toolId: 'small_electric_pole' });
          knownPoles.push(bridgePt);
          expansionReserved.add(tileKey(bridgePt.gx, bridgePt.gz));
        }
      }
      addedPoles.push({ gx: chosenPole.gx, gz: chosenPole.gz, toolId: 'small_electric_pole' });
      knownPoles.push(chosenPole);
      expansionReserved.add(tileKey(chosenPole.gx, chosenPole.gz));
    }
  }

  // Build straight Coal belt extension along lz = 14 (extending existing belt — zero new trunk belt!)
  const rowBeltExtensionPath: GridCoord[] = [];
  // Check for any small gap between the last existing belt tile under the existing boilers and the new columns
  if (row.expandSign === 1) {
    let lastBeltLx = existingRowBoilers * 3 - 1;
    while (lastBeltLx >= 0) {
      const t = transformBlockTile(row.originGx, row.originGz, row.blockDir, lastBeltLx, 14);
      const m = engine.getMachineAt(t.gx, t.gz);
      if (m && m.type === 'belt') {
        if (m.dir !== row.beltDir) {
          rowBeltExtensionPath.push(t);
        }
        break;
      }
      lastBeltLx--;
    }
    for (let lx = Math.max(0, lastBeltLx + 1); lx < existingRowBoilers * 3; lx++) {
      rowBeltExtensionPath.push(transformBlockTile(row.originGx, row.originGz, row.blockDir, lx, 14));
    }
  } else {
    let lastBeltLx = 0;
    while (lastBeltLx < existingRowBoilers * 3) {
      const t = transformBlockTile(row.originGx, row.originGz, row.blockDir, lastBeltLx, 14);
      const m = engine.getMachineAt(t.gx, t.gz);
      if (m && m.type === 'belt') {
        if (m.dir !== row.beltDir) {
          rowBeltExtensionPath.push(t);
        }
        break;
      }
      lastBeltLx++;
    }
    for (let lx = Math.min(existingRowBoilers * 3 - 1, lastBeltLx - 1); lx >= 0; lx--) {
      rowBeltExtensionPath.push(transformBlockTile(row.originGx, row.originGz, row.blockDir, lx, 14));
    }
  }
  for (const col of addedColumns) {
    for (const bt of col.beltTiles) {
      rowBeltExtensionPath.push(bt);
    }
  }

  // Calculate exact Boiler Coal consumption and expand existing Coal mining site IN-PLACE onto existing belt!
  const newTotalBoilers = existingRowBoilers + addedColumns.length;
  const newTotalEngines = existingEngines.length + addedColumns.length * 2;
  const newTotalMw = (newTotalEngines * 0.9).toFixed(1);
  const coalExpansion = planInPlaceCoalMiningExpansion(engine, expansionReserved, newTotalBoilers);
  const newCoalDrills = coalExpansion?.newDrills ?? [];
  const totalCoalDrillsAfter =
    (coalExpansion?.existingBurnerCount ?? 0) +
    (coalExpansion?.existingElectricCount ?? 0) +
    newCoalDrills.length;

  // Measure remaining open expansion columns AFTER this expansion for expansionMeta telemetry
  let remainingRunwayCols = 0;
  for (let extra = 1; extra <= MAX_EXPANSION_RUNWAY_SCAN_COLS; extra++) {
    const lx =
      row.expandSign === 1
        ? newTotalBoilers * COAL_POWER_EXPANSION_COLUMN_W + (extra - 1) * COAL_POWER_EXPANSION_COLUMN_W
        : -(addedColumns.length + extra) * COAL_POWER_EXPANSION_COLUMN_W;
    const rect = transformBlockSubRect(
      row.originGx,
      row.originGz,
      row.blockDir,
      lx,
      columnStartLz,
      COAL_POWER_EXPANSION_COLUMN_W,
      columnHeight,
      0
    );
    if (!isDryRectFast(engine, rect.gx, rect.gz, rect.width, rect.height, expansionReserved)) break;
    remainingRunwayCols++;
  }

  const allBoilerTiles: GridCoord[] = [
    ...existingBoilers.map((b) => ({ gx: b.gx, gz: b.gz })),
    ...addedColumns.map((c) => ({ gx: c.boiler.gx, gz: c.boiler.gz })),
  ];
  const allSteamEngineTiles: GridCoord[] = [
    ...existingEngines.map((e) => ({ gx: e.gx, gz: e.gz })),
    ...addedColumns.flatMap((c) => [
      { gx: c.seFront.gx, gz: c.seFront.gz },
      { gx: c.seBack.gx, gz: c.seBack.gz },
    ]),
  ];
  const allCoalDrillTiles: GridCoord[] = [
    ...(coalExpansion?.existingDrillTiles ?? []),
    ...newCoalDrills.map((d) => ({ gx: d.gx, gz: d.gz })),
  ];
  const standTile: GridCoord = {
    gx: addedColumns[0].inserter.gx,
    gz: addedColumns[0].inserter.gz,
  };

  // Phase 1: Collect any remaining UFO/chest supplies + ONE-STOP Stone batch if needed (zero backtracking!)
  const stoneNeededForExpansion = newCoalDrills.length * 5 + addedColumns.length * 5;
  const availableStone =
    engine.getPocketItemCount('stone') + engine.getLandingPadItemCount('stone');
  const stoneTile =
    !engine.freeBuildMode && availableStone < stoneNeededForExpansion
      ? findNearestWalkableStoneTile(engine, {
          gx: Math.round(((coalExpansion?.centerTile.gx ?? 0) + CAPYTORIO_LANDING_PAD_GX) * 0.5),
          gz: Math.round(((coalExpansion?.centerTile.gz ?? 0) + CAPYTORIO_LANDING_PAD_GZ) * 0.5),
        })
      : null;

  const phase1Actions: CoalPowerTutorialAction[] = [
    {
      kind: 'collect_ufo',
      label: 'Collect available plates, gears, Stone & poles from UFO Landing Pad & chests',
    },
    ...(stoneTile
      ? [
          {
            kind: 'hand_mine' as const,
            label: `Mine ${stoneNeededForExpansion} Stone in one stop for +${newCoalDrills.length} drills & +${addedColumns.length} Boilers`,
            resource: 'stone' as const,
            tile: stoneTile,
            amount: stoneNeededForExpansion,
          },
        ]
      : []),
    {
      kind: 'survey_note',
      label:
        newCoalDrills.length > 0
          ? `Expanding Coal mine (+${newCoalDrills.length} drills) & Power Row (${existingRowBoilers} -> ${newTotalBoilers} Boilers · ${newTotalMw} MW)`
          : `Extending Power Row in-place (${existingRowBoilers} -> ${newTotalBoilers} Boilers · ${newTotalMw} MW)`,
      targetTile: coalExpansion && newCoalDrills.length > 0 ? coalExpansion.centerTile : standTile,
    },
  ];

  const phases: CoalPowerTutorialPhase[] = [
    {
      id: 'expand_gather_and_survey',
      title: 'Gather Expansion Supplies',
      summary: `Preparing in-place expansion from ${existingRowBoilers} to ${newTotalBoilers} Boilers (${newTotalMw} MW) on the existing water & Coal lines.`,
      actions: phase1Actions,
    },
  ];

  // Phase 2: Expand existing Coal Mining Site IN-PLACE onto existing collector belt (zero new trunk belt!)
  if (coalExpansion && newCoalDrills.length > 0) {
    const demandStr = coalExpansion.fuelBudget.boilerCoalDemandPerSec.toFixed(1);
    const supplyStr = (
      coalExpansion.fuelBudget.existingCoalSupplyPerSec +
      newCoalDrills.length * COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC
    ).toFixed(1);
    const seedCoalPerDrill = 4;
    const starterCoalNeeded = newCoalDrills.length * seedCoalPerDrill + addedColumns.length * 4;
    const phase2Actions: CoalPowerTutorialAction[] = [
      {
        kind: 'hand_mine',
        label: `Top up Coal on patch to seed +${newCoalDrills.length} new drills & +${addedColumns.length} Boilers`,
        resource: 'coal',
        tile: coalExpansion.handMineTile,
        amount: starterCoalNeeded,
      },
      ...newCoalDrills.flatMap((d, idx): PlannedMachineBuild[] => {
        const items: PlannedMachineBuild[] = [
          {
            kind: 'place_machine',
            label: `Place Burner mining drill #${idx + 1}/${newCoalDrills.length} expanding self-powering Coal mine`,
            thought:
              idx === 0
                ? 'Adding more self-powering Burner drills straight onto our existing Coal collector belt scales fuel supply without building a second trunk belt.'
                : 'Matching the same flipped side-chute + Burner inserter pattern keeps every new drill perpetually self-fueled.',
            machineType: 'drill',
            toolId: 'burner_mining_drill',
            gx: d.gx,
            gz: d.gz,
            dir: d.dir,
            flipped: d.flipped,
          },
        ];
        if (d.spurBelt) {
          items.push({
            kind: 'place_machine',
            label: `Place Coal output spur belt for expanded drill #${idx + 1}/${newCoalDrills.length}`,
            machineType: 'belt',
            toolId: 'transport_belt',
            gx: d.spurBelt.gx,
            gz: d.spurBelt.gz,
            dir: d.spurBelt.dir,
          });
        }
        if (d.fuelInserter) {
          items.push({
            kind: 'place_machine',
            label: `Place self-fueling Burner inserter for expanded drill #${idx + 1}/${newCoalDrills.length}`,
            machineType: 'inserter',
            toolId: 'burner_inserter',
            gx: d.fuelInserter.gx,
            gz: d.fuelInserter.gz,
            dir: d.fuelInserter.dir,
          });
        }
        return items;
      }),
      ...[...newCoalDrills].reverse().map(
        (d, revIdx): CoalPowerTutorialAction => ({
          kind: 'fuel_generator',
          label: `Seed expanded Burner mining drill #${newCoalDrills.length - revIdx} with Coal`,
          gx: d.gx,
          gz: d.gz,
          amount: seedCoalPerDrill,
        })
      ),
      ...coalExpansion.beltActions,
    ];

    phases.push({
      id: 'expand_coal_mining_site',
      title: `Expand Coal Mine (+${newCoalDrills.length} -> ${totalCoalDrillsAfter} Drills)`,
      summary: `Expanding existing Coal mining array onto the same collector belt (${supplyStr} coal/s net supply vs ${demandStr} coal/s full ${newTotalBoilers}-boiler load).`,
      actions: phase2Actions,
    });
  }

  // Phase 3: Extend the existing Power Generation Row straight off its open expansion end!
  const phase3Actions: CoalPowerTutorialAction[] = [
    ...(rowBeltExtensionPath.length > 0
      ? [
          {
            kind: 'drag_belt_line' as const,
            label: `Extend existing Coal belt straight across +${addedColumns.length} new Boiler${addedColumns.length === 1 ? '' : 's'}`,
            path: rowBeltExtensionPath,
            tunnels: [],
            finalDirOverride: row.beltDir,
          },
        ]
      : []),
  ];

  for (let i = 0; i < addedColumns.length; i++) {
    const col = addedColumns[i];
    const boilerNum = existingRowBoilers + i + 1;
    phase3Actions.push(
      {
        kind: 'place_machine',
        label: `Place Burner inserter #${boilerNum} along existing Coal belt`,
        machineType: 'inserter',
        toolId: 'burner_inserter',
        gx: col.inserter.gx,
        gz: col.inserter.gz,
        dir: col.inserter.dir,
      },
      {
        kind: 'place_machine',
        label: `Extend Boiler #${boilerNum} (direct Water passthrough from Boiler #${boilerNum - 1})`,
        machineType: 'boiler',
        toolId: 'boiler',
        gx: col.boiler.gx,
        gz: col.boiler.gz,
        dir: col.boiler.dir,
      },
      {
        kind: 'fuel_generator',
        label: `Pre-fuel Boiler #${boilerNum} with Coal for immediate 165°C Steam`,
        gx: col.boiler.gx,
        gz: col.boiler.gz,
        amount: 4,
      },
      {
        kind: 'place_machine',
        label: `Place Front Steam engine for Boiler #${boilerNum} (+0.9 MW)`,
        machineType: 'generator',
        toolId: 'steam_engine',
        gx: col.seFront.gx,
        gz: col.seFront.gz,
        dir: col.seFront.dir,
      },
      ...(col.corridorPipe
        ? [
            {
              kind: 'place_machine' as const,
              label: `Place Steam corridor pipe #${boilerNum}`,
              machineType: 'chest' as const,
              toolId: 'pipe' as const,
              gx: col.corridorPipe.gx,
              gz: col.corridorPipe.gz,
              dir: 0 as CapytorioDirection,
            },
          ]
        : []),
      {
        kind: 'place_machine',
        label: `Place Back Steam engine for Boiler #${boilerNum} (+0.9 MW)`,
        machineType: 'generator',
        toolId: 'steam_engine',
        gx: col.seBack.gx,
        gz: col.seBack.gz,
        dir: col.seBack.dir,
      }
    );
  }

  if (addedPoles.length > 0) {
    phase3Actions.push({
      kind: 'place_pole_relay',
      label: formatPoleRelayLabel(
        addedPoles,
        'Place inline central Small electric pole(s) auto-wiring to existing station'
      ),
      poles: addedPoles,
    });
  }

  phase3Actions.push({
    kind: 'verify_coal_power_grid',
    label: `Confirm ${newTotalBoilers} Boilers & ${newTotalEngines} Steam engines (${newTotalMw} MW) online`,
    standTile,
    boilerTiles: allBoilerTiles,
    steamEngineTiles: allSteamEngineTiles,
    coalDrillTiles: allCoalDrillTiles,
    requireMainGridLink: !alreadyConnectedToGrid,
  });

  phases.push({
    id: 'expand_power_row',
    title: `Extend Power Row (${newTotalBoilers} Boilers · ${newTotalMw} MW)`,
    summary: `Adding +${addedColumns.length} direct-coupled Boiler columns (+${addedColumns.length * 2} Steam engines) onto the existing water line, Coal belt & station grid.`,
    actions: phase3Actions,
  });

  return {
    ok: true,
    plan: {
      mode: 'expand_existing',
      adoptedWaterNetwork: true,
      adoptedExistingStation: true,
      repairSummary: [],
      waterTapTile,
      offshorePumpTile: null,
      offshorePumpDir: null,
      boilerTiles: allBoilerTiles,
      steamEngineTiles: allSteamEngineTiles,
      coalDrillTiles: allCoalDrillTiles,
      standTile,
      expansionMeta: {
        originGx: row.originGx,
        originGz: row.originGz,
        blockDir: row.blockDir,
        headSide: row.headSide,
        expansionColumns: remainingRunwayCols,
        steamCorridorPipeTiles: addedColumns
          .map((c) => c.corridorPipe)
          .filter((p): p is GridCoord => p !== null),
        centralPoleTile: addedPoles[0] ?? row.stationPoles[0] ?? standTile,
      },
      phases,
    },
  };
}

/**
 * Inspects whether the current map already has an existing Coal Power Station (`boiler` / `steam_engine`).
 * If found and broken/incomplete, returns a targeted repair plan fixing only missing links.
 * If found and healthy, expands the existing Coal mining site & Power Row in-place before falling
 * back to `already_healthy` once full 1:20:40 capacity or runway limit is reached.
 */
function tryPlanExistingStationAdoptionOrRepair(
  engine: CapytorioFactoryEngine
): CoalPowerTutorialPlanResult | null {
  const existingBoilers: CapytorioMachine[] = [];
  const existingEngines: CapytorioMachine[] = [];

  for (const m of engine.machines.values()) {
    const v = getMachineVariant(m);
    if (v === 'boiler') existingBoilers.push(m);
    else if (v === 'steam_engine') existingEngines.push(m);
  }

  if (existingBoilers.length === 0 && existingEngines.length === 0) {
    return null;
  }

  engine.ensureFluidNetworkSynced();
  engine.electricNetwork.markDirty();
  engine.getElectricNetworkSnapshot(1);

  const reserved = new Set<string>();
  const repairSummary: string[] = [];
  const repairWaterActions: CoalPowerTutorialAction[] = [];
  const repairMachineActions: CoalPowerTutorialAction[] = [];
  const repairFuelActions: CoalPowerTutorialAction[] = [];
  const repairLocalPoleActions: CoalPowerTutorialAction[] = [];
  const repairGridPoleActions: CoalPowerTutorialAction[] = [];

  // Track which segments have an offshore pump
  const segmentsWithPump = new Set<number>();
  for (const m of engine.machines.values()) {
    if (getMachineVariant(m) === 'offshore_pump') {
      const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
      if (seg) segmentsWithPump.add(seg.segmentId);
    }
  }

  const boilerTiles: GridCoord[] = existingBoilers.map((b) => ({ gx: b.gx, gz: b.gz }));
  const steamEngineTiles: GridCoord[] = existingEngines.map((e) => ({ gx: e.gx, gz: e.gz }));
  const coalDrillTiles: GridCoord[] = [];
  let adoptedWaterNetwork = false;
  let waterTapTile: GridCoord = existingBoilers[0]
    ? { gx: existingBoilers[0].gx, gz: existingBoilers[0].gz }
    : { gx: existingEngines[0].gx, gz: existingEngines[0].gz };
  let offshorePumpTile: GridCoord | null = null;
  let offshorePumpDir: CapytorioDirection | null = null;

  const stationCenter = boilerTiles[0] ?? steamEngineTiles[0];
  // Record existing electric Coal drills near the station (skip burner_mining_drill which needs no electricity)
  for (const m of engine.machines.values()) {
    const variant = getMachineVariant(m);
    if (
      m.type === 'drill' &&
      variant !== 'offshore_pump' &&
      variant !== 'pumpjack' &&
      variant !== 'burner_mining_drill'
    ) {
      if (stationCenter && manhattan({ gx: m.gx, gz: m.gz }, stationCenter) > 48) continue;
      const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
      let hasCoal = false;
      for (let dx = 0; dx < fp.width && !hasCoal; dx++) {
        for (let dz = 0; dz < fp.height; dz++) {
          if (sampleCapytorioBaseResource(m.gx + dx, m.gz + dz)?.resource === 'coal') {
            hasCoal = true;
            break;
          }
        }
      }
      if (hasCoal) coalDrillTiles.push({ gx: m.gx, gz: m.gz });
    }
  }

  // Case 0: Orphaned steam engines with ZERO boilers — attach a Boiler directly to the first engine
  if (existingBoilers.length === 0 && existingEngines.length > 0) {
    const se = existingEngines[0];
    const templates = getMachineFluidBoxTemplates(se.type, se.variantItemId, se.gx, se.gz, se.dir, se.recipeId);
    const ports = templates[0]?.ports ?? [];
    let placedBoiler: { gx: number; gz: number; dir: CapytorioDirection } | null = null;
    for (const p of ports) {
      const wantBoilerDir = oppositeFluidDir(p.outDir);
      const bFp = getCapytorioFootprint('boiler', 'boiler', wantBoilerDir);
      // Try aligning Boiler's steam port directly against `p`
      const probeTemplates = getMachineFluidBoxTemplates('boiler', 'boiler', 0, 0, wantBoilerDir);
      const bSteam = probeTemplates[1]?.ports[0];
      if (!bSteam) continue;
      const targetPortGx = p.gx + CAPYTORIO_DIR_DX[p.outDir];
      const targetPortGz = p.gz + CAPYTORIO_DIR_DZ[p.outDir];
      const bgx = targetPortGx - bSteam.gx;
      const bgz = targetPortGz - bSteam.gz;
      if (canPlaceDryRect(engine, bgx, bgz, bFp.width, bFp.height, reserved)) {
        placedBoiler = { gx: bgx, gz: bgz, dir: wantBoilerDir };
        markRectReserved(reserved, bgx, bgz, bFp.width, bFp.height);
        break;
      }
    }
    if (placedBoiler) {
      repairSummary.push('Attach missing Boiler to existing Steam engine');
      repairMachineActions.push({
        kind: 'place_machine',
        label: 'Attach Boiler to existing Steam engine',
        thought:
          'A Steam engine cannot produce electricity without 165°C Steam. Connecting a Boiler directly to its Steam input port completes the loop.',
        machineType: 'boiler',
        toolId: 'boiler',
        gx: placedBoiler.gx,
        gz: placedBoiler.gz,
        dir: placedBoiler.dir,
      });
      boilerTiles.push({ gx: placedBoiler.gx, gz: placedBoiler.gz });
    }
  }

  // Diagnosis 1: Water supply to existing Boilers
  const boilersNeedingWater: CapytorioMachine[] = [];
  for (const b of existingBoilers) {
    const seg = engine.fluidNetwork.getMachineBoxSegment(b.id, 0);
    const hasWater = Boolean(
      (seg && (segmentsWithPump.has(seg.segmentId) || (seg.fluidId === 'water' && seg.amount > 0.05))) ||
        (b.fluidBoxes?.[0]?.fluidId === 'water' && (b.fluidBoxes[0].amount ?? 0) > 0.05)
    );
    if (!hasWater) boilersNeedingWater.push(b);
  }

  if (boilersNeedingWater.length > 0 || (existingBoilers.length === 0 && boilerTiles.length > 0)) {
    // Collect open adjacent water port tiles on the boilers needing water
    const targetWaterPorts: GridCoord[] = [];
    if (boilersNeedingWater.length > 0) {
      for (const b of boilersNeedingWater) {
        for (const adj of getBoilerWaterAdjacentTiles(b)) {
          if (canPlaceDryRect(engine, adj.gx, adj.gz, 1, 1, reserved)) {
            targetWaterPorts.push(adj);
          }
        }
      }
    } else if (boilerTiles.length > 0 && repairMachineActions[0]?.kind === 'place_machine') {
      const bm = repairMachineActions[0];
      const probe = getMachineFluidBoxTemplates('boiler', 'boiler', bm.gx, bm.gz, bm.dir);
      for (const p of probe[0]?.ports ?? []) {
        const adj = { gx: p.gx + CAPYTORIO_DIR_DX[p.outDir], gz: p.gz + CAPYTORIO_DIR_DZ[p.outDir] };
        if (canPlaceDryRect(engine, adj.gx, adj.gz, 1, 1, reserved)) {
          targetWaterPorts.push(adj);
        }
      }
    }

    if (targetWaterPorts.length > 0) {
      // Try existing starter water network first, else nearest shoreline Offshore pump
      const existingTaps = findExistingStarterWaterTaps(engine);
      let connected = false;

      if (existingTaps.length > 0) {
        existingTaps.sort(
          (a, b) => manhattan(a.tapTile, targetWaterPorts[0]) - manhattan(b.tapTile, targetWaterPorts[0])
        );
        for (const tap of existingTaps.slice(0, 6)) {
          for (const portTile of targetWaterPorts) {
            const route = routePipeWithUndergrounds(engine, tap.tapTile, portTile, reserved);
            if (route) {
              adoptedWaterNetwork = true;
              waterTapTile = tap.tapTile;
              repairSummary.push('Connect existing Boiler to starter water pipeline');
              repairWaterActions.push({
                kind: 'drag_pipe_line',
                label: 'Connect existing water pipeline to Boiler',
                thought:
                  'One Offshore pump supplies up to 1,200 Water/sec (enough for 20 Boilers!), so tapping your existing water pipe feeds this Boiler without adding another pump.',
                path: route.path,
                tunnels: route.tunnels,
              });
              for (const pt of route.path) reserved.add(tileKey(pt.gx, pt.gz));
              connected = true;
              break;
            }
          }
          if (connected) break;
        }
      }

      if (!connected) {
        const shores = findShorelinePumpCandidates(engine, reserved);
        shores.sort(
          (a, b) => manhattan(a.outTile, targetWaterPorts[0]) - manhattan(b.outTile, targetWaterPorts[0])
        );
        for (const shore of shores.slice(0, 12)) {
          for (const portTile of targetWaterPorts) {
            const route = routePipeWithUndergrounds(engine, shore.outTile, portTile, reserved);
            if (route) {
              offshorePumpTile = { gx: shore.gx, gz: shore.gz };
              offshorePumpDir = shore.dir;
              waterTapTile = shore.outTile;
              repairSummary.push('Build Offshore pump & water pipeline for existing Boiler');
              repairWaterActions.push({
                kind: 'place_machine',
                label: 'Place Offshore pump on shoreline',
                thought:
                  'Offshore pumps pull Water from the lake for free with zero electricity—the essential first piece of any Steam power station.',
                machineType: 'drill',
                toolId: 'offshore_pump',
                gx: shore.gx,
                gz: shore.gz,
                dir: shore.dir,
              });
              reserved.add(tileKey(shore.gx, shore.gz));
              repairWaterActions.push({
                kind: 'drag_pipe_line',
                label: 'Route Water pipeline to existing Boiler',
                thought:
                  'Piping shoreline Water into the Boiler side port gives it cold Water to boil into 165°C Steam.',
                path: route.path,
                tunnels: route.tunnels,
              });
              for (const pt of route.path) reserved.add(tileKey(pt.gx, pt.gz));
              connected = true;
              break;
            }
          }
          if (connected) break;
        }
      }

      if (!connected) {
        return {
          ok: false,
          reason:
            'Coal Power Tutorial could not repair existing Boiler: no reachable shoreline water found on this map.',
        };
      }
    }
  } else {
    adoptedWaterNetwork = true;
  }

  // Diagnosis 2: Steam engines attached to existing Boilers
  for (const b of existingBoilers) {
    const steamSeg = engine.fluidNetwork.getMachineBoxSegment(b.id, 1);
    const hasEngine = Boolean(
      steamSeg &&
        existingEngines.some(
          (se) => engine.fluidNetwork.getMachineBoxSegment(se.id, 0)?.segmentId === steamSeg.segmentId
        )
    );
    if (!hasEngine) {
      const sPort = getBoilerSteamOutputPort(b);
      if (sPort) {
        const seDir = b.dir;
        const seFp = getCapytorioFootprint('generator', 'steam_engine', seDir);
        const seProbe = getMachineFluidBoxTemplates('generator', 'steam_engine', 0, 0, seDir);
        const wantPortDir = oppositeFluidDir(sPort.outDir);
        const matchPort = seProbe[0]?.ports.find((p) => p.outDir === wantPortDir);
        if (matchPort) {
          const targetGx = sPort.gx + CAPYTORIO_DIR_DX[sPort.outDir];
          const targetGz = sPort.gz + CAPYTORIO_DIR_DZ[sPort.outDir];
          const seGx = targetGx - matchPort.gx;
          const seGz = targetGz - matchPort.gz;
          if (canPlaceDryRect(engine, seGx, seGz, seFp.width, seFp.height, reserved)) {
            repairSummary.push('Attach Steam engine to existing Boiler');
            repairMachineActions.push({
              kind: 'place_machine',
              label: 'Attach Steam engine to existing Boiler',
              thought:
                'Direct-coupling a Steam engine to the Boiler’s Steam outlet turns 165°C Steam straight into 900 kW of clean electricity without extra pipes.',
              machineType: 'generator',
              toolId: 'steam_engine',
              gx: seGx,
              gz: seGz,
              dir: seDir,
            });
            markRectReserved(reserved, seGx, seGz, seFp.width, seFp.height);
            steamEngineTiles.push({ gx: seGx, gz: seGz });
          }
        }
      }
    }
  }

  // Diagnosis 3: Automated Coal Feed & Cold-Start Fueling
  const boilersMissingInserter: CapytorioMachine[] = [];
  for (const b of existingBoilers) {
    let hasInserter = false;
    for (const m of engine.machines.values()) {
      if (doesInserterFeedMachine(m, b)) {
        hasInserter = true;
        break;
      }
    }
    if (!hasInserter) boilersMissingInserter.push(b);
  }

  let kickStartCoalHandMineTile: GridCoord | null = null;

  if (boilersMissingInserter.length > 0) {
    const anchorBoiler = boilersMissingInserter[0];
    const coalFound = findCoalDrillPlacements(engine, reserved, {
      gx: anchorBoiler.gx,
      gz: anchorBoiler.gz,
    });
    if (!coalFound) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not repair Coal supply: no reachable Coal patch found on this map.',
      };
    }
    kickStartCoalHandMineTile = coalFound.handMineTile;

    // Place Burner inserter + belt feed for each unfed boiler
    const beltDropTargets: GridCoord[] = [];
    for (const b of boilersMissingInserter) {
      const bFp = getCapytorioFootprint(b.type, b.variantItemId, b.dir);
      // Prefer placing Burner inserter on the rear/fuel side opposite boiler Steam output
      const fuelSideDir = oppositeFluidDir(b.dir);
      const tryDirs: CapytorioDirection[] = [
        fuelSideDir,
        ((b.dir + 1) & 3) as CapytorioDirection,
        ((b.dir + 3) & 3) as CapytorioDirection,
      ];
      let placedIns: { gx: number; gz: number; dir: CapytorioDirection; pickup: GridCoord } | null = null;
      for (const side of tryDirs) {
        const insDir = oppositeFluidDir(side);
        const candidates: GridCoord[] = [];
        if (side === 2) {
          for (let dx = 0; dx < bFp.width; dx++) candidates.push({ gx: b.gx + dx, gz: b.gz + bFp.height });
        } else if (side === 0) {
          for (let dx = 0; dx < bFp.width; dx++) candidates.push({ gx: b.gx + dx, gz: b.gz - 1 });
        } else if (side === 1) {
          for (let dz = 0; dz < bFp.height; dz++) candidates.push({ gx: b.gx + bFp.width, gz: b.gz + dz });
        } else {
          for (let dz = 0; dz < bFp.height; dz++) candidates.push({ gx: b.gx - 1, gz: b.gz + dz });
        }
        for (const c of candidates) {
          const pickup = {
            gx: c.gx - CAPYTORIO_DIR_DX[insDir],
            gz: c.gz - CAPYTORIO_DIR_DZ[insDir],
          };
          if (
            canPlaceDryRect(engine, c.gx, c.gz, 1, 1, reserved) &&
            canPlaceDryRect(engine, pickup.gx, pickup.gz, 1, 1, reserved)
          ) {
            placedIns = { gx: c.gx, gz: c.gz, dir: insDir, pickup };
            break;
          }
        }
        if (placedIns) break;
      }

      if (placedIns) {
        repairFuelActions.push({
          kind: 'place_machine',
          label: 'Place Burner inserter to feed Boiler',
          thought:
            'Burner inserters run on Coal instead of electricity. Even during a complete factory blackout, they keep feeding the Boiler so power recovers automatically!',
          machineType: 'inserter',
          toolId: 'burner_inserter',
          gx: placedIns.gx,
          gz: placedIns.gz,
          dir: placedIns.dir,
        });
        reserved.add(tileKey(placedIns.gx, placedIns.gz));
        beltDropTargets.push(placedIns.pickup);
      }
    }

    if (beltDropTargets.length > 0) {
      const drill = coalFound.drills[0];
      coalDrillTiles.push({ gx: drill.gx, gz: drill.gz });
      markRectReserved(reserved, drill.gx, drill.gz, 2, 2);
      repairSummary.push('Automate Burner mining drill, Coal belt & Burner inserter for existing Boiler');
      repairFuelActions.unshift({
        kind: 'place_machine',
        label: 'Place Burner mining drill on Coal patch',
        thought:
          'A Burner mining drill fuels itself with Coal, making the Coal supply 100% blackout-proof—it will never stop mining during a power brownout.',
        machineType: 'drill',
        toolId: 'burner_mining_drill',
        gx: drill.gx,
        gz: drill.gz,
        dir: drill.dir,
      });

      const beltRoute = routeBeltWithTunnels(engine, drill.ejectTile, beltDropTargets[0], reserved);
      if (beltRoute && beltRoute.path.length > 0) {
        repairFuelActions.push({
          kind: 'drag_belt_line',
          label: 'Drag Coal belt to Boiler Burner inserter',
          thought:
            'Transport belts use zero electricity, so carrying Coal on a belt from the Burner drill straight to the Boiler keeps fuel flowing no matter what.',
          path: beltRoute.path,
          tunnels: beltRoute.tunnels,
        });
        for (const pt of beltRoute.path) reserved.add(tileKey(pt.gx, pt.gz));
      }
      // Extend belt to any additional unfed boilers
      for (let i = 1; i < beltDropTargets.length; i++) {
        const extRoute = routeBeltWithTunnels(engine, beltDropTargets[i - 1], beltDropTargets[i], reserved);
        if (extRoute && extRoute.path.length > 0) {
          repairFuelActions.push({
            kind: 'drag_belt_line',
            label: 'Extend Coal belt to next Boiler',
            thought:
              'Extending the same Coal belt lets one continuous line fuel every Boiler in the station.',
            path: extRoute.path,
            tunnels: extRoute.tunnels,
          });
          for (const pt of extRoute.path) reserved.add(tileKey(pt.gx, pt.gz));
        }
      }
    }
  }

  // Diagnosis 4: Cold-start if all boilers have 0 fuel, 0 fuelTimer, and no active 165°C Steam
  const anyBoilerFueled = existingBoilers.some((b) => {
    if (b.fuelTimer > 0.25) return true;
    const buf = b.inputBuffer;
    if (
      (buf.coal ?? 0) > 0 ||
      (buf.wood ?? 0) > 0 ||
      (buf.solid_fuel ?? 0) > 0 ||
      (buf.rocket_fuel ?? 0) > 0 ||
      (buf.nuclear_fuel ?? 0) > 0
    ) {
      return true;
    }
    const steamSeg = engine.fluidNetwork.getMachineBoxSegment(b.id, 1);
    return Boolean(steamSeg && steamSeg.fluidId === 'steam' && steamSeg.amount > 0.1 && steamSeg.temperature >= 160);
  });
  if (!anyBoilerFueled && boilerTiles.length > 0) {
    if (!kickStartCoalHandMineTile) {
      const coalFound = findCoalDrillPlacements(engine, reserved, boilerTiles[0]);
      kickStartCoalHandMineTile = coalFound?.handMineTile ?? null;
    }
    repairSummary.push('Kick-start stalled Boiler with starter Coal');
    if (kickStartCoalHandMineTile) {
      repairFuelActions.push({
        kind: 'hand_mine',
        label: 'Hand-mine starter Coal to kick-start Boiler',
        thought:
          'A tiny scoop of hand-mined Coal lets us wake up the Boiler immediately while the automated Coal line fills up.',
        resource: 'coal',
        tile: kickStartCoalHandMineTile,
        amount: 6,
      });
    }
    repairFuelActions.push({
      kind: 'fuel_generator',
      label: 'Kick-start Boiler with Coal',
      thought:
        'Dropping Coal straight into the Boiler starts boiling Water into 165°C Steam right away.',
      gx: boilerTiles[0].gx,
      gz: boilerTiles[0].gz,
      amount: 5,
    });
  }

  // Diagnosis 5: Electric poles covering Steam engines and linking ONLY if the station is disconnected.
  // Never try to reconnect an existing Coal Power Plant that is already connected to Main Grid (network 1)
  // or to an active consumer electric network!
  const isNetworkAlreadyServingGrid = (netId: number): boolean => {
    if (netId <= 0) return false;
    if (netId === 1) return true;
    const rt = engine.electricNetwork.getNetworkById(netId);
    if (!rt) return false;
    return (
      rt.hasLandingPad ||
      rt.totalDemandMw > 0.001 ||
      rt.connectedMachineCount > rt.generatorMachines.length
    );
  };

  const findNearestPoleOnNetwork = (
    netId: number,
    nearGx: number,
    nearGz: number
  ): PlannedPolePlacement | null => {
    let best: PlannedPolePlacement | null = null;
    let bestDist = Infinity;
    for (const node of engine.electricNetwork.nodes) {
      if (node.networkId !== netId) continue;
      const d = euclid(node.cx, node.cz, nearGx, nearGz);
      if (d < bestDist) {
        bestDist = d;
        const toolId: TutorialElectricPoleId = isCapytorioElectricPoleVariant(node.variantId)
          ? (node.variantId as TutorialElectricPoleId)
          : 'small_electric_pole';
        best = { gx: node.gx, gz: node.gz, toolId };
      }
    }
    return best;
  };

  const alreadyConnectedToGrid = existingEngines.some((se) =>
    isNetworkAlreadyServingGrid(se.powerNetworkId ?? 0)
  );

  const repairPoleBudget = createTutorialPoleBudget(engine);
  const plannedPoles: PlannedPolePlacement[] = [];
  const stationAnchorPoles: PlannedPolePlacement[] = [];

  for (const se of existingEngines) {
    if ((se.powerNetworkId ?? 0) > 0) {
      const nearest = findNearestPoleOnNetwork(se.powerNetworkId!, se.gx, se.gz);
      if (nearest) stationAnchorPoles.push(nearest);
    }
  }

  for (const se of existingEngines) {
    if ((se.powerNetworkId ?? 0) === 0) {
      const fp = getCapytorioFootprint(se.type, se.variantItemId, se.dir);
      const pole = findCoveringPoleTile(
        engine,
        se.gx,
        se.gz,
        fp.width,
        fp.height,
        reserved,
        stationAnchorPoles[0]
      );
      if (pole) {
        const placed: PlannedPolePlacement = { gx: pole.gx, gz: pole.gz, toolId: 'small_electric_pole' };
        plannedPoles.push(placed);
        stationAnchorPoles.push(placed);
        reserved.add(tileKey(pole.gx, pole.gz));
      }
    }
  }

  // Cover any newly placed steam engines in repair mode
  for (const act of repairMachineActions) {
    if (act.kind === 'place_machine' && act.toolId === 'steam_engine') {
      const fp = getCapytorioFootprint('generator', 'steam_engine', act.dir);
      const pole = findCoveringPoleTile(
        engine,
        act.gx,
        act.gz,
        fp.width,
        fp.height,
        reserved,
        stationAnchorPoles[0]
      );
      if (pole) {
        const placed: PlannedPolePlacement = { gx: pole.gx, gz: pole.gz, toolId: 'small_electric_pole' };
        plannedPoles.push(placed);
        stationAnchorPoles.push(placed);
        reserved.add(tileKey(pole.gx, pole.gz));
      }
    }
  }

  // Only cover existing unpowered electric Coal drills (Burner mining drills need zero electricity!)
  const drillPoles: PlannedPolePlacement[] = [];
  for (const dt of coalDrillTiles) {
    const dm = engine.getMachineAt(dt.gx, dt.gz);
    if (dm && getMachineVariant(dm) !== 'burner_mining_drill' && (dm.powerNetworkId ?? 0) === 0) {
      const fp = getCapytorioFootprint(dm.type, dm.variantItemId, dm.dir);
      const pole = findCoveringPoleTile(
        engine,
        dm.gx,
        dm.gz,
        fp.width,
        fp.height,
        reserved,
        stationAnchorPoles[0] ?? boilerTiles[0]
      );
      if (pole) {
        const placed: PlannedPolePlacement = { gx: pole.gx, gz: pole.gz, toolId: 'small_electric_pole' };
        plannedPoles.push(placed);
        drillPoles.push(placed);
        reserved.add(tileKey(pole.gx, pole.gz));
      }
    }
  }

  if (stationAnchorPoles.length > 0 && drillPoles.length > 0) {
    const bridge = planMultiTierPoleRelayOrNull(
      engine,
      stationAnchorPoles[0],
      drillPoles.map((p) => ({
        cx: p.gx,
        cz: p.gz,
        maxWireDistance: CAPYTORIO_ELECTRIC_POLE_SPECS[p.toolId].maxWireDistance,
        toolId: p.toolId,
      })),
      reserved,
      plannedPoles,
      repairPoleBudget
    );
    if (bridge === null) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not connect the existing electric Coal drill to the Coal Power Station: no reachable electric pole path found.',
      };
    }
    for (const bp of bridge) {
      plannedPoles.push(bp);
      reservePoleFootprint(reserved, bp.gx, bp.gz, bp.toolId);
      if (Number.isFinite(repairPoleBudget[bp.toolId])) {
        repairPoleBudget[bp.toolId] = Math.max(0, repairPoleBudget[bp.toolId] - 1);
      }
    }
  }

  if (plannedPoles.length > 0) {
    repairSummary.push('Wire uncovered Steam engines with electric poles');
    repairLocalPoleActions.push({
      kind: 'place_pole_relay',
      label: formatPoleRelayLabel(plannedPoles, 'Wire uncovered Steam engines'),
      thought:
        'A Steam engine must sit inside an electric pole’s blue supply square to export its generated electricity onto the copper wire grid.',
      poles: plannedPoles,
    });
  }

  // Only plan a main-grid pole relay if the existing Coal Power Station is NOT already connected!
  if (!alreadyConnectedToGrid) {
    if (stationAnchorPoles.length === 0) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not link the existing Coal Power Station to the Main Grid: no clear tile for a station power pole.',
      };
    }
    const mainNodes = getMainGridNodes(engine);
    // Start from the station anchor pole closest to the main grid
    let bestAnchor = stationAnchorPoles[0];
    let bestDist = Infinity;
    for (const ap of stationAnchorPoles) {
      for (const mn of mainNodes) {
        const d = euclid(ap.gx, ap.gz, mn.cx, mn.cz);
        if (d < bestDist) {
          bestDist = d;
          bestAnchor = ap;
        }
      }
    }
    const relay = planMultiTierPoleRelayOrNull(
      engine,
      bestAnchor,
      mainNodes,
      reserved,
      plannedPoles,
      repairPoleBudget
    );
    if (relay === null) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not link the existing Coal Power Station to the Main Grid: no reachable electric pole path found.',
      };
    }
    if (relay.length > 0) {
      repairSummary.push('Link Coal Power Station to Main Factory / UFO Grid');
      repairGridPoleActions.push({
        kind: 'place_pole_relay',
        label: formatPoleRelayLabel(relay, 'Run pole relay to Main Grid'),
        thought:
          'Chaining electric poles bridges the power plant to your main UFO factory grid so every machine can share the Steam power.',
        poles: relay,
      });
    }
  }

  const standTile = boilerTiles[0] ?? steamEngineTiles[0] ?? { gx: 0, gz: 4 };

  // If ZERO repairs were needed, the existing Coal Power Station is healthy & connected!
  // On re-run, ALWAYS try to expand existing Coal mining & Power Row structures in-place
  // (e.g. 2->4 Boilers, 4->8 Steam engines = 7.2 MW, 6->12 Coal drills on the SAME Coal belt)
  // before falling back to `already_healthy` once full capacity or runway limit is reached.
  if (repairSummary.length === 0) {
    const expansionPlan = tryPlanExistingStationExpansion(
      engine,
      existingBoilers,
      existingEngines,
      alreadyConnectedToGrid,
      waterTapTile
    );
    if (expansionPlan) {
      return expansionPlan;
    }

    return {
      ok: true,
      plan: {
        mode: 'already_healthy',
        adoptedWaterNetwork: true,
        adoptedExistingStation: true,
        repairSummary: [],
        waterTapTile,
        offshorePumpTile: null,
        offshorePumpDir: null,
        boilerTiles,
        steamEngineTiles,
        coalDrillTiles,
        standTile,
        phases: [
          {
            id: 'verify_existing',
            title: 'Existing Coal Power Station Online',
            summary:
              'Goal: Your existing Coal Power Station is already healthy and at expansion capacity—we will inspect it and confirm output without duplicating or rewiring.',
            actions: [
              {
                kind: 'survey_note',
                label: 'Inspecting existing Coal Power Station...',
                thought:
                  'Great news—you already built a working Coal Power Station here! Let us inspect its water, steam temperature, and power wires.',
                targetTile: standTile,
              },
              {
                kind: 'verify_coal_power_grid',
                label: 'Verifying existing Coal Power Station output',
                thought:
                  'Checking that 165°C Steam is flowing cleanly and electricity is synced with your active factory grid.',
                standTile,
                boilerTiles,
                steamEngineTiles,
                coalDrillTiles,
                requireMainGridLink: false,
              },
            ],
          },
        ],
      },
    };
  }

  // Assemble targeted repair phases (collect UFO supplies BEFORE walking out to inspect station!)
  const phases: CoalPowerTutorialPhase[] = [
    {
      id: 'diagnose_existing',
      title: 'Inspect Existing Coal Power Station',
      summary: `Goal: Preserve your existing Coal Power Station and fix only what is missing (${repairSummary.join('; ')}).`,
      actions: [
        {
          kind: 'collect_ufo',
          label: 'Collect supplies from UFO Landing Pad & chests if needed',
          thought:
            'Grabbing spare pipes, poles, and plates from the UFO Landing Pad and nearby chests first saves extra trips and hand-crafting.',
        },
        {
          kind: 'survey_note',
          label: `Inspecting existing station (${repairSummary[0]})`,
          thought:
            'Instead of building a duplicate plant, we diagnose why the existing station is stalled and repair only the missing links.',
          targetTile: standTile,
        },
      ],
    },
  ];

  if (repairWaterActions.length > 0) {
    phases.push({
      id: 'repair_water',
      title: 'Repair Water Supply',
      summary: adoptedWaterNetwork
        ? 'Goal: Tap your existing starter water network into the Boiler so cold Water flows steadily without adding a second pump.'
        : 'Goal: Place a zero-electricity shoreline Offshore pump and pipe Water straight to the Boiler.',
      actions: repairWaterActions,
    });
  }
  if (repairMachineActions.length > 0) {
    phases.push({
      id: 'repair_generators',
      title: 'Repair Boilers & Steam Engines',
      summary:
        'Goal: Direct-couple any missing Boiler or Steam engine so heated 165°C Steam converts immediately into electricity.',
      actions: repairMachineActions,
    });
  }
  if (repairFuelActions.length > 0 || repairLocalPoleActions.length > 0) {
    phases.push({
      id: 'repair_fuel_and_cold_start',
      title: 'Repair Coal Feed & Cold-Start',
      summary:
        'Goal: Wire blackout-proof Burner drills and Burner inserters so Coal feeds itself even at 0% power, then kick-start 165°C Steam.',
      actions: [
        ...repairLocalPoleActions,
        ...repairFuelActions,
        {
          kind: 'verify_cold_start',
          label: 'Verify 165°C Steam & active Coal feed',
          thought:
            'Watching the Boiler warm Water to 165°C Steam and checking that Coal is feeding smoothly before we connect the main factory load.',
          standTile,
          boilerTiles,
          steamEngineTiles,
          coalDrillTiles,
        },
      ],
    });
  }
  phases.push({
    id: 'repair_grid_link',
    title:
      repairGridPoleActions.length > 0
        ? 'Link Main Grid & Verify Power'
        : 'Verify Repaired Coal Power Station',
    summary:
      repairGridPoleActions.length > 0
        ? 'Goal: Bridge the repaired Coal Power Station into the main factory electric grid with Small electric poles.'
        : 'Goal: Confirm the repaired station is producing steady 165°C Steam and powering your existing grid.',
    actions: [
      ...repairGridPoleActions,
      {
        kind: 'verify_coal_power_grid',
        label:
          repairGridPoleActions.length > 0
            ? 'Verify repaired Coal Power Station is online & linked'
            : 'Verify repaired Coal Power Station output',
        thought:
          'Confirming steady Steam generation and electric grid sync so your whole factory runs smoothly.',
        standTile,
        boilerTiles,
        steamEngineTiles,
        coalDrillTiles,
        requireMainGridLink: !alreadyConnectedToGrid,
      },
    ],
  });

  return {
    ok: true,
    plan: {
      mode: 'repair_existing',
      adoptedWaterNetwork,
      adoptedExistingStation: true,
      repairSummary,
      waterTapTile,
      offshorePumpTile,
      offshorePumpDir,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
      standTile,
      phases,
    },
  };
}

interface PowerBlockLayout {
  originGx: number;
  originGz: number;
  dir: CapytorioDirection;
  headSide: CoalPowerHeadSide;
  boilers: [RotatedSubRect, RotatedSubRect];
  steamEngines: [RotatedSubRect, RotatedSubRect, RotatedSubRect, RotatedSubRect];
  steamCorridorPipes: [GridCoord, GridCoord];
  centralPole: GridCoord;
  burnerInserters: [RotatedSubRect, RotatedSubRect];
  /** Ordered from Head end -> Expansion end so the belt flows straight down the open expansion lane. */
  coalBeltTiles: GridCoord[];
  coalBeltEntry: GridCoord;
  /** Single head-end Water intake tile (never placed on the expansion end!). */
  waterIntakeHead: GridCoord;
  /** Number of consecutive unobstructed 3x15 Boiler + 2xSteamEngine expansion columns past the expansion end. */
  expansionColumns: number;
  /** Number of expansion columns that overlap ore tiles (tie-breaker to prefer clear plains). */
  expansionOreColumns: number;
  oreOverlap: number;
}

const MAX_EXPANSION_RUNWAY_SCAN_COLS = 22;
const FULL_PUMP_EXTRA_BOILER_COLS = COAL_POWER_TARGET_TOTAL_BOILERS - 2; // 18 more boilers => 20 total (36 MW)

function isDryRectFast(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>
): boolean {
  // Fast 5-point corner + center water/pad pre-rejection before full tile scan
  const maxX = gx + width - 1;
  const maxZ = gz + height - 1;
  const midX = gx + (width >> 1);
  const midZ = gz + (height >> 1);
  if (
    isWaterFn(gx, gz) ||
    isWaterFn(maxX, gz) ||
    isWaterFn(gx, maxZ) ||
    isWaterFn(maxX, maxZ) ||
    isWaterFn(midX, midZ) ||
    isTileInsideLandingPad(midX, midZ)
  ) {
    return false;
  }
  return canPlaceDryRect(engine, gx, gz, width, height, reserved);
}

/**
 * Counts how many consecutive `3x15` Boiler + 2xSteamEngine expansion columns extend unobstructed
 * off the open expansion end of a `6x15` head block (up to `maxCols`, where `18` reaches full
 * `1:20:40` = 36 MW offshore pump capacity and `22+` verifies room to scale indefinitely).
 * Accepts optional per-seed column dry+ore caches (`0 = blocked, 1 = clear, 2 = clear+ore`) so
 * overlapping candidate origins share column evaluations in O(1).
 */
function measureExpansionRunway(
  originGx: number,
  originGz: number,
  blockDir: CapytorioDirection,
  headSide: CoalPowerHeadSide,
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  maxCols: number = MAX_EXPANSION_RUNWAY_SCAN_COLS,
  colCache3x15?: Map<number, number>,
  colCache15x3?: Map<number, number>,
  pumpTile?: GridCoord | null
): { clearColumns: number; oreColumns: number } {
  const isVertical = blockDir === 0 || blockDir === 2;
  const colCache = isVertical ? colCache3x15 : colCache15x3;
  let clearColumns = 0;
  let oreColumns = 0;
  for (let col = 1; col <= maxCols; col++) {
    const lx =
      headSide === 'west'
        ? BLOCK_W + (col - 1) * COAL_POWER_EXPANSION_COLUMN_W
        : -col * COAL_POWER_EXPANSION_COLUMN_W;
    const rect = transformBlockSubRect(
      originGx,
      originGz,
      blockDir,
      lx,
      0,
      COAL_POWER_EXPANSION_COLUMN_W,
      BLOCK_H,
      0
    );
    if (
      pumpTile &&
      pumpTile.gx >= rect.gx &&
      pumpTile.gx < rect.gx + rect.width &&
      pumpTile.gz >= rect.gz &&
      pumpTile.gz < rect.gz + rect.height
    ) {
      break;
    }

    let state: number;
    if (colCache) {
      const cKey = (rect.gx + 32768) * 65536 + (rect.gz + 32768);
      const cached = colCache.get(cKey);
      if (cached !== undefined) {
        state = cached;
      } else {
        if (!isDryRectFast(engine, rect.gx, rect.gz, rect.width, rect.height, reserved)) {
          state = 0;
        } else {
          const midX = rect.gx + (rect.width >> 1);
          const midZ = rect.gz + (rect.height >> 1);
          state = sampleCapytorioBaseResource(midX, midZ) !== null ? 2 : 1;
        }
        colCache.set(cKey, state);
      }
    } else {
      if (!isDryRectFast(engine, rect.gx, rect.gz, rect.width, rect.height, reserved)) {
        state = 0;
      } else {
        const midX = rect.gx + (rect.width >> 1);
        const midZ = rect.gz + (rect.height >> 1);
        state = sampleCapytorioBaseResource(midX, midZ) !== null ? 2 : 1;
      }
    }

    if (state === 0) break;
    clearColumns++;
    if (state === 2) oreColumns++;
  }
  return { clearColumns, oreColumns };
}

/**
 * Marks `colCount` consecutive `3x15` expansion columns off the open expansion end as reserved
 * so water pipes, coal belts, coal drills, and pole relays never block future power-row scaling.
 */
function markExpansionRunwayReserved(
  reserved: Set<string>,
  layout: PowerBlockLayout,
  colCount: number
): void {
  const count = Math.min(colCount, layout.expansionColumns);
  for (let col = 1; col <= count; col++) {
    const lx =
      layout.headSide === 'west'
        ? BLOCK_W + (col - 1) * COAL_POWER_EXPANSION_COLUMN_W
        : -col * COAL_POWER_EXPANSION_COLUMN_W;
    const rect = transformBlockSubRect(
      layout.originGx,
      layout.originGz,
      layout.dir,
      lx,
      0,
      COAL_POWER_EXPANSION_COLUMN_W,
      BLOCK_H,
      0
    );
    markRectReserved(reserved, rect.gx, rect.gz, rect.width, rect.height);
  }
}

/**
 * Reverses a routed pipe path and its embedded `Pipe to ground` pairs so the hero can drag the
 * pipeline smoothly in one direction (e.g. Boiler head intake -> Shoreline) with identical
 * entity placements and orientations.
 */
function reversePipeRoute(route: PipeRouteWithUndergroundsResult): PipeRouteWithUndergroundsResult {
  const revPath = [...route.path].reverse();
  const revTunnels: PlannedTunnelPair[] = [];
  for (let i = route.tunnels.length - 1; i >= 0; i--) {
    const t = route.tunnels[i];
    revTunnels.push({
      entry: t.exit,
      exit: t.entry,
      dir: oppositeFluidDir(t.dir),
    });
  }
  return { path: revPath, tunnels: revTunnels };
}

function buildPowerBlockLayout(
  originGx: number,
  originGz: number,
  blockDir: CapytorioDirection,
  headSide: CoalPowerHeadSide,
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  skipDryRectCheck: boolean = false,
  getOreOverlap?: () => number,
  colCache3x15?: Map<number, number>,
  colCache15x3?: Map<number, number>,
  pumpTile?: GridCoord | null,
  baseReservedForCache?: ReadonlySet<string>
): PowerBlockLayout | null {
  const blockW = blockDir === 0 || blockDir === 2 ? BLOCK_W : BLOCK_H;
  const blockH = blockDir === 0 || blockDir === 2 ? BLOCK_H : BLOCK_W;

  // Check full 6x15 rotated bounding box BEFORE allocating sub-rects
  if (!skipDryRectCheck && !isDryRectFast(engine, originGx, originGz, blockW, blockH, reserved)) {
    return null;
  }

  // Head-only Water intake approach tile: West (-1, 12) when expanding East, East (6, 12) when expanding West
  const waterIntakeHead = transformBlockTile(
    originGx,
    originGz,
    blockDir,
    headSide === 'west' ? -1 : BLOCK_W,
    12
  );
  if (!canPlaceDryRect(engine, waterIntakeHead.gx, waterIntakeHead.gz, 1, 1, reserved)) {
    return null;
  }

  // Measure consecutive open 3x15 expansion columns extending off the open expansion end
  const runway = measureExpansionRunway(
    originGx,
    originGz,
    blockDir,
    headSide,
    engine,
    baseReservedForCache ?? reserved,
    MAX_EXPANSION_RUNWAY_SCAN_COLS,
    colCache3x15,
    colCache15x3,
    pumpTile
  );

  // Build the 6x15 expandable head unit:
  // lz 0..4  : Steam Engine Rank 2 (Back)  — se2 (0,0), se4 (3,0)
  // lz 5     : Central Steam-Pipe & Pole Bus — pipe (1,5), Small pole (2,5 or 3,5), pipe (4,5)
  // lz 6..10 : Steam Engine Rank 1 (Front) — se1 (0,6), se3 (3,6)
  // lz 11..12: Boiler Row                  — b1 (0,11), b2 (3,11) (direct water passthrough)
  // lz 13    : Burner Inserter Row         — ins1 (1,13), ins2 (4,13)
  // lz 14    : Coal Belt Row               — (0..5, 14) flowing Head -> Expansion end
  const b1 = transformBlockSubRect(originGx, originGz, blockDir, 0, 11, 3, 2, 0);
  const b2 = transformBlockSubRect(originGx, originGz, blockDir, 3, 11, 3, 2, 0);
  const se1 = transformBlockSubRect(originGx, originGz, blockDir, 0, 6, 3, 5, 0);
  const se2 = transformBlockSubRect(originGx, originGz, blockDir, 0, 0, 3, 5, 0);
  const se3 = transformBlockSubRect(originGx, originGz, blockDir, 3, 6, 3, 5, 0);
  const se4 = transformBlockSubRect(originGx, originGz, blockDir, 3, 0, 3, 5, 0);
  const pipe1 = transformBlockTile(originGx, originGz, blockDir, 1, 5);
  const pipe2 = transformBlockTile(originGx, originGz, blockDir, 4, 5);
  // Single central Small electric pole at (2,5) or (3,5) covers all 4 Steam engines & tiles every 6 tiles (<= 7.5 reach)
  const centralPole = transformBlockTile(
    originGx,
    originGz,
    blockDir,
    headSide === 'west' ? 2 : 3,
    5
  );
  const ins1 = transformBlockSubRect(originGx, originGz, blockDir, 1, 13, 1, 1, 0);
  const ins2 = transformBlockSubRect(originGx, originGz, blockDir, 4, 13, 1, 1, 0);

  // Order Coal belt row from Head end -> Expansion end so extending the row is a single straight belt drag
  const coalBeltTiles: GridCoord[] = [];
  if (headSide === 'west') {
    for (let lx = 0; lx < BLOCK_W; lx++) {
      coalBeltTiles.push(transformBlockTile(originGx, originGz, blockDir, lx, 14));
    }
  } else {
    for (let lx = BLOCK_W - 1; lx >= 0; lx--) {
      coalBeltTiles.push(transformBlockTile(originGx, originGz, blockDir, lx, 14));
    }
  }

  const oreOverlap = getOreOverlap
    ? getOreOverlap()
    : countOreTilesInRect(originGx, originGz, blockW, blockH);

  return {
    originGx,
    originGz,
    dir: blockDir,
    headSide,
    boilers: headSide === 'west' ? [b1, b2] : [b2, b1],
    steamEngines: headSide === 'west' ? [se1, se2, se3, se4] : [se3, se4, se1, se2],
    steamCorridorPipes: headSide === 'west' ? [pipe1, pipe2] : [pipe2, pipe1],
    centralPole,
    burnerInserters: headSide === 'west' ? [ins1, ins2] : [ins2, ins1],
    coalBeltTiles,
    coalBeltEntry: coalBeltTiles[0],
    waterIntakeHead,
    expansionColumns: runway.clearColumns,
    expansionOreColumns: runway.oreColumns,
    oreOverlap,
  };
}

/**
 * Pure deterministic planner for the Stage 3 Coal Power Plant (Autopilot) Tutorial.
 *
 * Order of precedence:
 * 1. Check for an existing Coal Power Station (`boiler` / `steam_engine`): adopt if healthy, or
 *    repair broken water/steam/coal/pole links without duplicating the station.
 * 2. Otherwise survey Coal + Water (adopting any existing starter-lake water network before placing
 *    a new `Offshore pump`), precompute structured 6-drill dual-lane Coal mining arrays, site a
 *    4-orientation `6x15` expandable `1:2:4` (3.6 MW) head unit with a wide-open expansion runway
 *    toward full `1:20:40` (36 MW) capacity and beyond, route head-only Coal belt & Water pipe
 *    without crossing the expansion runway, and build in one zero-backtracking circuit
 *    (`UFO -> Coal Mine -> Power Row -> Shoreline -> Main Grid`).
 * 3. If Water or Coal is missing/unreachable on a custom World Gen map, returns `{ ok: false, reason }`.
 */
export function planCoalPowerTutorialForEngine(
  engine: CapytorioFactoryEngine
): CoalPowerTutorialPlanResult {
  // 1. Check for existing Coal Power Station first — never duplicate!
  const existingPlan = tryPlanExistingStationAdoptionOrRepair(engine);
  if (existingPlan !== null) {
    return existingPlan;
  }

  // 2. Survey full starter Coal patch + Water ONCE and precompute structured 6-drill Coal Mining Arrays
  const baseReserved = new Set<string>();
  const cachedCoalTiles = scanStarterCoalTiles(150);
  if (cachedCoalTiles.length === 0) {
    return {
      ok: false,
      reason:
        'Coal Power Tutorial unavailable on this map: no reachable Coal patch found in the starter area.',
    };
  }

  const precomputedCoalArrays = precomputeCoalMiningArrays(engine, baseReserved, cachedCoalTiles, 3);
  const initialCoalArray = selectBestCoalMiningArrayForTarget(
    engine,
    precomputedCoalArrays,
    baseReserved,
    { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ },
    cachedCoalTiles
  );
  if (!initialCoalArray) {
    return {
      ok: false,
      reason:
        'Coal Power Tutorial unavailable on this map: no reachable Coal patch found in the starter area.',
    };
  }

  const existingWaterTaps = findExistingStarterWaterTaps(engine);
  const shorelineCandidates =
    existingWaterTaps.length > 0 ? [] : findShorelinePumpCandidates(engine, baseReserved);

  const allWaterSources: Array<{
    adopted: boolean;
    tapTile: GridCoord;
    pumpTile: GridCoord | null;
    pumpDir: CapytorioDirection | null;
  }> = [];

  for (const tap of existingWaterTaps) {
    allWaterSources.push({
      adopted: true,
      tapTile: tap.tapTile,
      pumpTile: null,
      pumpDir: null,
    });
  }
  if (allWaterSources.length === 0) {
    for (const s of shorelineCandidates) {
      allWaterSources.push({
        adopted: false,
        tapTile: s.outTile,
        pumpTile: { gx: s.gx, gz: s.gz },
        pumpDir: s.dir,
      });
    }
  }

  if (allWaterSources.length === 0) {
    return {
      ok: false,
      reason:
        'Coal Power Tutorial unavailable on this map: no reachable shoreline water or water pipeline found in the starter area.',
    };
  }

  // Score water sources by proximity to BOTH Coal mining site and Landing Pad
  const coalCenter: GridCoord = initialCoalArray.centerTile;
  allWaterSources.sort((a, b) => {
    const scoreA =
      (a.adopted ? -18 : 0) +
      manhattan(a.tapTile, coalCenter) * 1.15 +
      manhattan(a.tapTile, { gx: 0, gz: 0 }) * 0.65;
    const scoreB =
      (b.adopted ? -18 : 0) +
      manhattan(b.tapTile, coalCenter) * 1.15 +
      manhattan(b.tapTile, { gx: 0, gz: 0 }) * 0.65;
    return scoreA - scoreB;
  });

  // 3. Search for the cleanest infinitely-expandable 6x15 power block near the top water sources
  interface ChosenSite {
    waterSource: (typeof allWaterSources)[number];
    layout: PowerBlockLayout;
    waterTargetPort: GridCoord;
    pipeRouteFromBoilerToShore: PipeRouteWithUndergroundsResult;
    coalArray: CoalMiningArrayPlan;
    coalBeltActions: PlannedBeltDrag[];
    localPoles: PlannedPolePlacement[];
    mainGridRelayPoles: PlannedPolePlacement[];
    score: number;
  }

  const mainNodes = getMainGridNodes(engine);
  const basePoleBudget = createTutorialPoleBudget(engine);

  // Cache dry-rect, ore-overlap, and 3x15/15x3 expansion-column checks across all water sources
  const dryCache6x15 = new Map<number, boolean>();
  const dryCache15x6 = new Map<number, boolean>();
  const oreCache6x15 = new Map<number, number>();
  const oreCache15x6 = new Map<number, number>();
  const colCache3x15 = new Map<number, number>();
  const colCache15x3 = new Map<number, number>();

  const checkCachedDry = (
    cache: Map<number, boolean>,
    ox: number,
    oz: number,
    w: number,
    h: number,
    pumpTile: GridCoord | null
  ): boolean => {
    if (
      pumpTile &&
      pumpTile.gx >= ox &&
      pumpTile.gx < ox + w &&
      pumpTile.gz >= oz &&
      pumpTile.gz < oz + h
    ) {
      return false;
    }
    const key = (ox + 32768) * 65536 + (oz + 32768);
    let ok = cache.get(key);
    if (ok === undefined) {
      ok = isDryRectFast(engine, ox, oz, w, h, baseReserved);
      cache.set(key, ok);
    }
    return ok;
  };

  const getCachedOre = (
    cache: Map<number, number>,
    ox: number,
    oz: number,
    w: number,
    h: number
  ): number => {
    const key = (ox + 32768) * 65536 + (oz + 32768);
    let val = cache.get(key);
    if (val === undefined) {
      // Stride-3 sample (10 points instead of 90) detects any starter ore patch ~9x faster
      let sampled = 0;
      for (let dx = 1; dx < w; dx += 3) {
        for (let dz = 1; dz < h; dz += 3) {
          if (sampleCapytorioBaseResource(ox + dx, oz + dz) !== null) sampled += 3;
        }
      }
      val = sampled;
      cache.set(key, val);
    }
    return val;
  };

  let bestSite: ChosenSite | null = null;
  const maxWaterToTry = Math.min(allWaterSources.length, 10);

  const scoreBlockCandidate = (
    wsTap: GridCoord,
    midpoint: GridCoord,
    layout: PowerBlockLayout
  ): number => {
    const distWater = manhattan(wsTap, layout.waterIntakeHead);
    const distCoal = manhattan(layout.coalBeltEntry, coalCenter);
    const balanceImbalance = Math.abs(distWater - distCoal);
    const distMidpoint = manhattan(layout.centralPole, midpoint);
    const distBase = manhattan(layout.centralPole, { gx: 0, gz: 0 });
    // Strongly prioritize wide-open expansion runways capable of reaching full 1:20:40 (36 MW) capacity
    // and scaling indefinitely beyond (strictly >= 0 so exact branch-and-bound stays sound!)
    const runwayDeficitToFull = Math.max(0, FULL_PUMP_EXTRA_BOILER_COLS - layout.expansionColumns);
    const infiniteTailDeficit = Math.max(0, MAX_EXPANSION_RUNWAY_SCAN_COLS - layout.expansionColumns);
    const runwayPenalty =
      runwayDeficitToFull * 6.5 + infiniteTailDeficit * 1.5 + layout.expansionOreColumns * 1.2;
    return (
      distWater * 1.15 +
      distCoal * 1.15 +
      balanceImbalance * 0.65 +
      distMidpoint * 0.45 +
      distBase * 0.25 +
      layout.oreOverlap * 18 +
      runwayPenalty
    );
  };

  for (let wi = 0; wi < maxWaterToTry; wi++) {
    const ws = allWaterSources[wi];
    const searchReserved = new Set<string>(baseReserved);
    if (ws.pumpTile) searchReserved.add(tileKey(ws.pumpTile.gx, ws.pumpTile.gz));

    const midpoint: GridCoord = {
      gx: Math.round((ws.tapTile.gx + coalCenter.gx) * 0.5),
      gz: Math.round((ws.tapTile.gz + coalCenter.gz) * 0.5),
    };
    const waterToCoalDist = manhattan(ws.tapTile, coalCenter);

    // Stage 1: Collect dry block positions centered neatly halfway between Water and Coal
    // (plus a compact shoreline fallback window on wide/island maps), using pure O(1) lower bounds!
    const rawBlockSeeds: Array<{
      ox: number;
      oz: number;
      dir: CapytorioDirection;
      headSide: CoalPowerHeadSide;
      lowerBound: number;
      getOre: () => number;
    }> = [];
    const seenOrigins = new Set<number>();

    const evalOriginCandidate = (ox: number, oz: number): void => {
      const oKey = (ox + 32768) * 65536 + (oz + 32768);
      if (seenOrigins.has(oKey)) return;
      seenOrigins.add(oKey);

      if (checkCachedDry(dryCache6x15, ox, oz, BLOCK_W, BLOCK_H, ws.pumpTile)) {
        const getOre6x15 = (): number => getCachedOre(oreCache6x15, ox, oz, BLOCK_W, BLOCK_H);
        for (const dir of [0, 2] as const) {
          for (const headSide of ['west', 'east'] as const) {
            const intake = transformBlockTile(ox, oz, dir, headSide === 'west' ? -1 : BLOCK_W, 12);
            const entry = transformBlockTile(ox, oz, dir, headSide === 'west' ? 0 : BLOCK_W - 1, 14);
            const pole = transformBlockTile(ox, oz, dir, headSide === 'west' ? 2 : 3, 5);
            const dW = manhattan(ws.tapTile, intake);
            const dC = manhattan(entry, coalCenter);
            const lowerBound =
              dW * 1.15 +
              dC * 1.15 +
              Math.abs(dW - dC) * 0.65 +
              manhattan(pole, midpoint) * 0.45 +
              manhattan(pole, { gx: 0, gz: 0 }) * 0.25;
            rawBlockSeeds.push({ ox, oz, dir, headSide, lowerBound, getOre: getOre6x15 });
          }
        }
      }

      if (checkCachedDry(dryCache15x6, ox, oz, BLOCK_H, BLOCK_W, ws.pumpTile)) {
        const getOre15x6 = (): number => getCachedOre(oreCache15x6, ox, oz, BLOCK_H, BLOCK_W);
        for (const dir of [1, 3] as const) {
          for (const headSide of ['west', 'east'] as const) {
            const intake = transformBlockTile(ox, oz, dir, headSide === 'west' ? -1 : BLOCK_W, 12);
            const entry = transformBlockTile(ox, oz, dir, headSide === 'west' ? 0 : BLOCK_W - 1, 14);
            const pole = transformBlockTile(ox, oz, dir, headSide === 'west' ? 2 : 3, 5);
            const dW = manhattan(ws.tapTile, intake);
            const dC = manhattan(entry, coalCenter);
            const lowerBound =
              dW * 1.15 +
              dC * 1.15 +
              Math.abs(dW - dC) * 0.65 +
              manhattan(pole, midpoint) * 0.45 +
              manhattan(pole, { gx: 0, gz: 0 }) * 0.25;
            rawBlockSeeds.push({ ox, oz, dir, headSide, lowerBound, getOre: getOre15x6 });
          }
        }
      }
    };

    // Primary window centered neatly at the Water-to-Coal midpoint
    for (let dx = -22; dx <= 22; dx += 2) {
      for (let dz = -22; dz <= 22; dz += 2) {
        evalOriginCandidate(midpoint.gx + dx, midpoint.gz + dz);
      }
    }
    // Secondary shoreline window when Water & Coal are far apart or midpoint sits over water/ore
    if (waterToCoalDist > 24 || rawBlockSeeds.length < 16) {
      for (let dx = -16; dx <= 16; dx += 2) {
        for (let dz = -16; dz <= 16; dz += 2) {
          evalOriginCandidate(ws.tapTile.gx + dx, ws.tapTile.gz + dz);
        }
      }
    }

    // Stage 2: Sort by fast lower bound and evaluate cached 22-column runways only for top candidates!
    rawBlockSeeds.sort((a, b) => a.lowerBound - b.lowerBound);
    const blockCandidates: Array<{ layout: PowerBlockLayout; distScore: number }> = [];
    let bestLocalDistScore = Infinity;
    const maxRunwayEvals = Math.min(rawBlockSeeds.length, 44);
    for (let si = 0; si < maxRunwayEvals; si++) {
      const seed = rawBlockSeeds[si];
      if (blockCandidates.length >= 6 && seed.lowerBound >= bestLocalDistScore + 20) break;
      const layout = buildPowerBlockLayout(
        seed.ox,
        seed.oz,
        seed.dir,
        seed.headSide,
        engine,
        searchReserved,
        true,
        seed.getOre,
        colCache3x15,
        colCache15x3,
        ws.pumpTile,
        baseReserved
      );
      if (!layout) continue;
      const distScore = scoreBlockCandidate(ws.tapTile, midpoint, layout);
      blockCandidates.push({ layout, distScore });
      if (distScore < bestLocalDistScore) bestLocalDistScore = distScore;
    }

    blockCandidates.sort((a, b) => a.distScore - b.distScore);

    const maxBlocksPerSource = Math.min(blockCandidates.length, 4);
    const adoptedBonus = ws.adopted ? -15 : 0;
    for (let bi = 0; bi < maxBlocksPerSource; bi++) {
      const { layout, distScore } = blockCandidates[bi];
      // Exact branch-and-bound: all subsequent routing costs are non-negative
      if (bestSite && distScore + adoptedBonus >= bestSite.score) break;

      const blockReserved = new Set<string>(searchReserved);
      const bW = layout.dir === 0 || layout.dir === 2 ? BLOCK_W : BLOCK_H;
      const bH = layout.dir === 0 || layout.dir === 2 ? BLOCK_H : BLOCK_W;
      markRectReserved(blockReserved, layout.originGx, layout.originGz, bW, bH);

      // Protect the open expansion runway so Coal mines, pipes, belts, and poles never cut across it!
      const runwayProtected = new Set<string>(blockReserved);
      markExpansionRunwayReserved(runwayProtected, layout, FULL_PUMP_EXTRA_BOILER_COLS);

      // Select cleanest 6-drill Coal Mining Array avoiding both the power block and its open expansion runway
      const coalArray =
        selectBestCoalMiningArrayForTarget(
          engine,
          precomputedCoalArrays,
          runwayProtected,
          layout.coalBeltEntry,
          cachedCoalTiles
        ) ??
        selectBestCoalMiningArrayForTarget(
          engine,
          precomputedCoalArrays,
          blockReserved,
          layout.coalBeltEntry,
          cachedCoalTiles
        );
      if (!coalArray) continue;

      const routeReserved = new Set<string>(runwayProtected);
      const relaxedRouteReserved = new Set<string>(blockReserved);
      for (const d of coalArray.drills) {
        markRectReserved(routeReserved, d.gx, d.gz, 2, 2);
        markRectReserved(relaxedRouteReserved, d.gx, d.gz, 2, 2);
        if (d.spurBelt) {
          routeReserved.add(tileKey(d.spurBelt.gx, d.spurBelt.gz));
          relaxedRouteReserved.add(tileKey(d.spurBelt.gx, d.spurBelt.gz));
        }
        if (d.fuelInserter) {
          routeReserved.add(tileKey(d.fuelInserter.gx, d.fuelInserter.gz));
          relaxedRouteReserved.add(tileKey(d.fuelInserter.gx, d.fuelInserter.gz));
        }
      }
      for (const b of coalArray.collectorBeltTiles) {
        routeReserved.add(tileKey(b.gx, b.gz));
        relaxedRouteReserved.add(tileKey(b.gx, b.gz));
      }

      // Route Water pipe strictly to the HEAD intake (never blocking the expansion end!), avoiding the runway
      const chosenWaterPort = layout.waterIntakeHead;
      if (!canPlaceDryRect(engine, chosenWaterPort.gx, chosenWaterPort.gz, 1, 1, relaxedRouteReserved)) {
        continue;
      }
      const pipeProbeSteps = Math.min(12000, Math.max(3200, manhattan(ws.tapTile, chosenWaterPort) * 60));
      let pipeRoute = routePipeWithUndergrounds(engine, ws.tapTile, chosenWaterPort, routeReserved, pipeProbeSteps);
      if (!pipeRoute) {
        // Fallback: keep first 6 expansion columns protected, relax far tail only if needed
        const partialRunway = new Set<string>(relaxedRouteReserved);
        markExpansionRunwayReserved(partialRunway, layout, 6);
        pipeRoute =
          routePipeWithUndergrounds(engine, ws.tapTile, chosenWaterPort, partialRunway, pipeProbeSteps) ??
          routePipeWithUndergrounds(engine, ws.tapTile, chosenWaterPort, relaxedRouteReserved, 12000);
      }
      if (!pipeRoute) continue;

      const scoreAfterPipe =
        distScore + pipeRoute.path.length * 0.95 + pipeRoute.tunnels.length * 4 + adoptedBonus;

      const orderedRow = layout.coalBeltTiles;
      const rowEntry = orderedRow[0];

      const beltDist = manhattan(coalArray.exitTile, rowEntry);
      const minBeltLen = 1 + Math.ceil(beltDist / 3);
      if (bestSite && scoreAfterPipe + minBeltLen * 0.95 >= bestSite.score) continue;

      // Reserve pipe path tiles before routing Coal belt (belt can tunnel under pipes!)
      const beltBlocked = new Set<string>(routeReserved);
      const relaxedBeltBlocked = new Set<string>(relaxedRouteReserved);
      for (const pt of pipeRoute.path) {
        beltBlocked.add(tileKey(pt.gx, pt.gz));
        relaxedBeltBlocked.add(tileKey(pt.gx, pt.gz));
      }
      beltBlocked.delete(tileKey(rowEntry.gx, rowEntry.gz));
      beltBlocked.delete(tileKey(coalArray.exitTile.gx, coalArray.exitTile.gz));
      relaxedBeltBlocked.delete(tileKey(rowEntry.gx, rowEntry.gz));
      relaxedBeltBlocked.delete(tileKey(coalArray.exitTile.gx, coalArray.exitTile.gz));

      const beltProbeSteps = Math.min(22000, Math.max(3600, beltDist * 55));
      let mainBelt = routeBeltWithTunnels(engine, coalArray.exitTile, rowEntry, beltBlocked, true, beltProbeSteps);
      if (!mainBelt || mainBelt.path.length === 0) {
        const partialBeltBlocked = new Set<string>(relaxedBeltBlocked);
        markExpansionRunwayReserved(partialBeltBlocked, layout, 6);
        partialBeltBlocked.delete(tileKey(rowEntry.gx, rowEntry.gz));
        partialBeltBlocked.delete(tileKey(coalArray.exitTile.gx, coalArray.exitTile.gz));
        mainBelt =
          routeBeltWithTunnels(engine, coalArray.exitTile, rowEntry, partialBeltBlocked, true, beltProbeSteps) ??
          routeBeltWithTunnels(engine, coalArray.exitTile, rowEntry, relaxedBeltBlocked, true, 22000);
      }
      if (!mainBelt || mainBelt.path.length === 0) continue;

      const scoreAfterBelt = scoreAfterPipe + mainBelt.path.length * 0.95;
      if (bestSite && scoreAfterBelt >= bestSite.score) continue;

      // Combine Mining Array collector belt + transport belt + Boiler row into ONE seamless drag!
      const combinedPath: GridCoord[] = [];
      for (let i = 0; i < coalArray.collectorBeltTiles.length; i++) {
        combinedPath.push(coalArray.collectorBeltTiles[i]);
      }
      for (let i = 0; i < mainBelt.path.length; i++) {
        const pt = mainBelt.path[i];
        const prev = combinedPath[combinedPath.length - 1];
        if (!prev || prev.gx !== pt.gx || prev.gz !== pt.gz) {
          combinedPath.push(pt);
        }
      }
      for (let i = 1; i < orderedRow.length; i++) {
        combinedPath.push(orderedRow[i]);
      }
      const coalBeltActions: PlannedBeltDrag[] = [
        {
          kind: 'drag_belt_line',
          label: `Drag Coal belt from ${coalArray.drills.length}-drill Coal mine across both Boilers`,
          thought:
            'Transport belts move Coal with zero electricity. Running one continuous belt from the shared collector spine past both Boilers feeds our Burner inserters cleanly.',
          path: combinedPath,
          tunnels: mainBelt.tunnels,
        },
      ];

      // Single Central In-Line Small Electric Pole inside lz=5 covers all 4 Steam engines without blocking expansion!
      const poleReserved = new Set<string>(beltBlocked);
      const relaxedPoleReserved = new Set<string>(relaxedBeltBlocked);
      for (const act of coalBeltActions) {
        for (const p of act.path) {
          poleReserved.add(tileKey(p.gx, p.gz));
          relaxedPoleReserved.add(tileKey(p.gx, p.gz));
        }
      }
      const localPoles: PlannedPolePlacement[] = [
        { gx: layout.centralPole.gx, gz: layout.centralPole.gz, toolId: 'small_electric_pole' },
      ];

      // Route Main-Grid Pole Relay out of the central pole WITHOUT crossing the open expansion runway
      let mainGridRelayPoles = planMultiTierPoleRelayOrNull(
        engine,
        localPoles[0],
        mainNodes,
        poleReserved,
        localPoles,
        { ...basePoleBudget }
      );
      if (mainGridRelayPoles === null) {
        mainGridRelayPoles = planMultiTierPoleRelayOrNull(
          engine,
          localPoles[0],
          mainNodes,
          relaxedPoleReserved,
          localPoles,
          { ...basePoleBudget }
        );
      }
      if (mainGridRelayPoles === null) continue;

      const totalScore =
        distScore +
        pipeRoute.path.length * 0.95 +
        pipeRoute.tunnels.length * 4 +
        mainBelt.path.length * 0.95 +
        mainGridRelayPoles.length * 3 +
        (ws.adopted ? -15 : 0);

      if (!bestSite || totalScore < bestSite.score) {
        bestSite = {
          waterSource: ws,
          layout,
          waterTargetPort: chosenWaterPort,
          pipeRouteFromBoilerToShore: reversePipeRoute(pipeRoute),
          coalArray,
          coalBeltActions,
          localPoles,
          mainGridRelayPoles,
          score: totalScore,
        };
      }
    }

    if (
      bestSite &&
      bestSite.layout.expansionColumns >= FULL_PUMP_EXTRA_BOILER_COLS &&
      (bestSite.score < 140 || wi >= 3)
    ) {
      break;
    }
  }

  if (!bestSite) {
    return {
      ok: false,
      reason:
        'Coal Power Tutorial unavailable on this map: could not find clear inland space near shoreline Water and Coal for the expandable 2-Boiler, 4-Steam-Engine plant.',
    };
  }

  // 4. Build the 5 zero-backtracking single-circuit autopilot phases:
  //    UFO -> Coal Mining Site -> Coal Belt -> Expandable Power Row -> Water Pipeline -> Main Grid
  const {
    layout,
    waterSource,
    pipeRouteFromBoilerToShore,
    coalArray,
    coalBeltActions,
    localPoles,
    mainGridRelayPoles,
  } = bestSite;

  const coalDrills = coalArray.drills;
  const boilerTiles: GridCoord[] = layout.boilers.map((b) => ({ gx: b.gx, gz: b.gz }));
  const steamEngineTiles: GridCoord[] = layout.steamEngines.map((se) => ({ gx: se.gx, gz: se.gz }));
  const coalDrillTiles: GridCoord[] = coalDrills.map((d) => ({ gx: d.gx, gz: d.gz }));
  const standTile: GridCoord = {
    gx: layout.burnerInserters[0].gx,
    gz: layout.burnerInserters[0].gz,
  };
  const totalExpandedBoilers = 2 + layout.expansionColumns;
  const totalExpandedMw = ((totalExpandedBoilers * 2 * 0.9)).toFixed(1);

  // Phase 1: Gather supplies right at the UFO Landing Pad FIRST (zero boomerang!)
  const phase1Actions: CoalPowerTutorialAction[] = [
    {
      kind: 'collect_ufo',
      label: 'Collect Iron plates, gears, Stone, Coal & poles from UFO Landing Pad & chests',
      thought:
        'Checking the UFO Landing Pad and chests first saves time—we reuse plates, gears, stone, and poles already on hand before walking out.',
    },
    {
      kind: 'survey_note',
      label: `Heading to Coal patch (${coalDrills.length}-drill site -> expandable ${totalExpandedBoilers}-boiler / ${totalExpandedMw} MW power row)`,
      thought:
        'Placing the Steam plant neatly halfway between Water and Coal keeps both pipelines short, with a wide-open expansion runway to scale up to 20+ Boilers.',
      targetTile: coalArray.centerTile,
    },
  ];

  // Phase 2: ONE single visit to the Coal Patch — mine any Coal shortfall, place all 6 drills, seed them, and drag the Coal belt to the Power Row!
  const seedCoalPerDrill = 4;
  const totalStarterCoalNeeded = coalDrills.length * seedCoalPerDrill + 8;
  const phase2Actions: CoalPowerTutorialAction[] = [
    {
      kind: 'hand_mine',
      label: `Top up starter Coal right on the patch for ${coalDrills.length} drills & Boiler #1`,
      thought:
        'Burner drills and Boilers need a small starter scoop of Coal to wake up before the self-powering fuel loop takes over.',
      resource: 'coal',
      tile: coalArray.handMineTile,
      amount: totalStarterCoalNeeded,
    },
    ...coalDrills.flatMap((d, idx): PlannedMachineBuild[] => {
      const items: PlannedMachineBuild[] = [
        {
          kind: 'place_machine',
          label: `Place Burner mining drill #${idx + 1}/${coalDrills.length} on self-powering Coal array`,
          thought:
            idx === 0
              ? 'Burner mining drills drop ore off one front side—flipping opposing rows aligns every chute onto its upstream spur belt while its Burner inserter refuels it downstream!'
              : 'Opposing self-powering Burner drills saturate both lanes of the central Coal belt with zero electricity required.',
          machineType: 'drill',
          toolId: 'burner_mining_drill',
          gx: d.gx,
          gz: d.gz,
          dir: d.dir,
          flipped: d.flipped,
        },
      ];
      if (d.spurBelt) {
        items.push({
          kind: 'place_machine',
          label: `Place Coal output spur belt for drill #${idx + 1}/${coalDrills.length}`,
          thought:
            'A 1-tile spur belt channels mined Coal onto the central belt right upstream of this drill’s self-fueling Burner inserter.',
          machineType: 'belt',
          toolId: 'transport_belt',
          gx: d.spurBelt.gx,
          gz: d.spurBelt.gz,
          dir: d.spurBelt.dir,
        });
      }
      if (d.fuelInserter) {
        items.push({
          kind: 'place_machine',
          label: `Place self-fueling Burner inserter for drill #${idx + 1}/${coalDrills.length}`,
          thought:
            'This Burner inserter grabs passing Coal off the central belt to refuel both itself and its Burner drill forever—100% blackout-proof!',
          machineType: 'inserter',
          toolId: 'burner_inserter',
          gx: d.fuelInserter.gx,
          gz: d.fuelInserter.gz,
          dir: d.fuelInserter.dir,
        });
      }
      return items;
    }),
    // Seed in reverse order so the hero finishes back at the collector belt entry ready to drag forward!
    ...[...coalDrills].reverse().map(
      (d, revIdx): CoalPowerTutorialAction => ({
        kind: 'fuel_generator',
        label: `Seed Burner mining drill #${coalDrills.length - revIdx} with Coal (blackout-proof mining)`,
        thought:
          'Dropping starter Coal into each Burner drill starts it digging immediately so Coal streams down our belt toward the Boilers.',
        gx: d.gx,
        gz: d.gz,
        amount: seedCoalPerDrill,
      })
    ),
    ...coalBeltActions,
  ];

  // Phase 3: Build the entire expandable 6x15 Power Row in one local front-to-back sweep right where the Coal belt ends!
  const phase3Actions: CoalPowerTutorialAction[] = [
    // Inserters right beside the Coal belt (expansion-side first since belt ended there, then head-side)
    {
      kind: 'place_machine',
      label: 'Place Burner inserter #2 (blackout-proof Boiler feeder)',
      thought:
        'Burner inserters run on Coal instead of electricity—they never slow down or stall during a factory power brownout.',
      machineType: 'inserter',
      toolId: 'burner_inserter',
      gx: layout.burnerInserters[1].gx,
      gz: layout.burnerInserters[1].gz,
      dir: layout.burnerInserters[1].dir,
    },
    {
      kind: 'place_machine',
      label: 'Place Burner inserter #1 (blackout-proof Boiler feeder)',
      thought:
        'Each Boiler gets its own Burner inserter grabbing Coal straight off the passing feed belt.',
      machineType: 'inserter',
      toolId: 'burner_inserter',
      gx: layout.burnerInserters[0].gx,
      gz: layout.burnerInserters[0].gz,
      dir: layout.burnerInserters[0].dir,
    },
    // Boilers directly side-by-side with direct Water passthrough & open expansion end
    {
      kind: 'place_machine',
      label: 'Place Boiler #1 at Head end (6/s Water -> 60/s 165°C Steam)',
      thought:
        'A Boiler burns Coal to boil 6/s of Water into 60/s of hot 165°C Steam (1:10 ratio). Its side ports pass extra Water straight through to neighboring Boilers.',
      machineType: 'boiler',
      toolId: 'boiler',
      gx: layout.boilers[0].gx,
      gz: layout.boilers[0].gz,
      dir: layout.boilers[0].dir,
    },
    {
      kind: 'place_machine',
      label: 'Place Boiler #2 side-by-side (open Water port ready to extend to 20+ Boilers)',
      thought:
        'Snapping Boiler #2 directly beside Boiler #1 connects their side Water ports automatically—leaving the outer port wide open to extend the row indefinitely!',
      machineType: 'boiler',
      toolId: 'boiler',
      gx: layout.boilers[1].gx,
      gz: layout.boilers[1].gz,
      dir: layout.boilers[1].dir,
    },
    // Pre-fuel BOTH Boilers right now (active-only burners hold Coal cleanly until water arrives so all 4 Steam engines ignite simultaneously!)
    {
      kind: 'fuel_generator',
      label: 'Load starter Coal into Boiler #1 for instant Steam ignition',
      thought:
        'Pre-loading Coal into both Boilers ignites 165°C Steam the instant Water arrives while Burner inserters take over continuous fueling.',
      gx: layout.boilers[0].gx,
      gz: layout.boilers[0].gz,
      amount: 4,
    },
    {
      kind: 'fuel_generator',
      label: 'Load starter Coal into Boiler #2 so all 4 Steam engines (3.6 MW) ignite together',
      thought:
        'Pre-loading Coal into Boiler #2 too ensures all 4 Steam engines ignite simultaneously the moment Water reaches the row.',
      gx: layout.boilers[1].gx,
      gz: layout.boilers[1].gz,
      amount: 4,
    },
    // Front Steam Engines directly coupled to Boilers #1 & #2
    {
      kind: 'place_machine',
      label: 'Place Steam engine #1 (900 kW, direct Steam from Boiler #1)',
      thought:
        'Each Boiler makes 60/s of 165°C Steam—exactly enough to drive 2 Steam engines (30/s each = 900 kW × 2 = 1.8 MW per Boiler).',
      machineType: 'generator',
      toolId: 'steam_engine',
      gx: layout.steamEngines[0].gx,
      gz: layout.steamEngines[0].gz,
      dir: layout.steamEngines[0].dir,
    },
    {
      kind: 'place_machine',
      label: 'Place Steam engine #3 (900 kW, direct Steam from Boiler #2)',
      thought:
        'Directly coupling Steam engine #3 to Boiler #2’s Steam output keeps the blueprint compact and infinitely tileable.',
      machineType: 'generator',
      toolId: 'steam_engine',
      gx: layout.steamEngines[2].gx,
      gz: layout.steamEngines[2].gz,
      dir: layout.steamEngines[2].dir,
    },
    // Central Steam-Pipe & In-Line Pole Corridor (zero flank poles blocking row expansion!)
    {
      kind: 'place_machine',
      label: 'Place Steam corridor pipe #1 (leaves center aisle open for inline power poles)',
      thought:
        'A 1-tile Steam pipe bridge between Rank-1 and Rank-2 Steam engines opens an inline corridor for power poles without ever blocking future Boiler columns.',
      machineType: 'chest',
      toolId: 'pipe',
      gx: layout.steamCorridorPipes[0].gx,
      gz: layout.steamCorridorPipes[0].gz,
      dir: 0,
    },
    {
      kind: 'place_machine',
      label: 'Place Steam corridor pipe #2 (tiles cleanly every 3 tiles down the row)',
      thought:
        'Repeating the 1-tile Steam bridge on every Boiler column lets this power row expand seamlessly up to 20 Boilers and 40 Steam engines (36 MW).',
      machineType: 'chest',
      toolId: 'pipe',
      gx: layout.steamCorridorPipes[1].gx,
      gz: layout.steamCorridorPipes[1].gz,
      dir: 0,
    },
    {
      kind: 'place_pole_relay',
      label: 'Place Central Small electric pole (powers all 4 Steam engines & tiles every 6 tiles)',
      thought:
        'Tucking a single Small electric pole inside the central corridor covers all 4 Steam engines cleanly and repeats every 2 Boiler columns.',
      poles: localPoles,
    },
    // Back Steam Engines coupled across the central Steam/Pole bus
    {
      kind: 'place_machine',
      label: 'Place Steam engine #2 (900 kW, Rank 2 Steam passthrough)',
      thought:
        'Steam flows straight through Steam engine #1 and the corridor pipe into Steam engine #2, capturing the full 60/s output of Boiler #1.',
      machineType: 'generator',
      toolId: 'steam_engine',
      gx: layout.steamEngines[1].gx,
      gz: layout.steamEngines[1].gz,
      dir: layout.steamEngines[1].dir,
    },
    {
      kind: 'place_machine',
      label: 'Place Steam engine #4 (900 kW, Rank 2 Steam passthrough)',
      thought:
        'Steam engine #4 completes the classic Factorio 1:2:4 starter block—delivering 3.6 MW with an open runway to double on your next run.',
      machineType: 'generator',
      toolId: 'steam_engine',
      gx: layout.steamEngines[3].gx,
      gz: layout.steamEngines[3].gz,
      dir: layout.steamEngines[3].dir,
    },
  ];

  // Phase 4: Drag Water pipeline ONE-WAY from Boiler head intake -> Shoreline, place Offshore pump, and verify 165°C Steam!
  const phase4Actions: CoalPowerTutorialAction[] = [
    {
      kind: 'drag_pipe_line',
      label:
        pipeRouteFromBoilerToShore.tunnels.length > 0
          ? `Smart-drag Head Water pipeline to shoreline (${pipeRouteFromBoilerToShore.tunnels.length} underground jump${pipeRouteFromBoilerToShore.tunnels.length > 1 ? 's' : ''})`
          : 'Smart-drag Head Water pipeline from Boiler #1 to shoreline',
      thought:
        'Piping Water into Boiler #1’s head port feeds the whole Boiler row while keeping the opposite expansion end completely unobstructed.',
      path: pipeRouteFromBoilerToShore.path,
      tunnels: pipeRouteFromBoilerToShore.tunnels,
    },
    ...(!waterSource.adopted && waterSource.pumpTile && waterSource.pumpDir !== null
      ? [
          {
            kind: 'place_machine' as const,
            label: 'Place Offshore pump on dry shoreline (1200/s Water — feeds up to 20 Boilers / 36 MW)',
            thought:
              'An Offshore pump runs on zero electricity and pumps 1,200/s of Water—enough to supply up to 20 Boilers and 40 Steam engines (36 MW)!',
            machineType: 'drill' as const,
            toolId: 'offshore_pump' as const,
            gx: waterSource.pumpTile.gx,
            gz: waterSource.pumpTile.gz,
            dir: waterSource.pumpDir,
          },
        ]
      : [
          {
            kind: 'survey_note' as const,
            label: 'Connected to existing starter-lake water network (no duplicate pump needed)',
            thought:
              'Tapping directly into the existing 1,200/s Offshore pump pipeline saves shoreline space and feeds up to 20 Boilers from one pump.',
            targetTile: waterSource.tapTile,
          },
        ]),
    {
      kind: 'verify_cold_start',
      label: 'Verify 165°C Steam ignition & 6-drill Coal feed',
      thought:
        'Always verify a power plant before plugging it into a hungry factory: we check that Water flows, Steam hits 165°C, and Burner drills are mining steadily.',
      standTile,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
    },
  ];

  // Phase 5: Walk ONE-WAY placing pole relay back to Main Grid & verify in place (zero walk back!)
  const phase5Actions: CoalPowerTutorialAction[] = [
    ...(mainGridRelayPoles.length > 0
      ? [
          {
            kind: 'place_pole_relay' as const,
            label: formatPoleRelayLabel(mainGridRelayPoles, 'Link pole relay to Main Factory Grid'),
            thought:
              'Stretching electric poles across the gap bridges our new 3.6 MW Steam plant straight into your main factory & UFO power grid.',
            poles: mainGridRelayPoles,
          },
        ]
      : []),
    {
      kind: 'verify_coal_power_grid',
      label: 'Confirm 3.6 MW Steam power online & synced with Main Grid',
      thought:
        'Checking that all 4 Steam engines are synced onto the Main Grid and ready to carry your growing factory!',
      standTile,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
      requireMainGridLink: true,
    },
  ];

  const phases: CoalPowerTutorialPhase[] = [
    {
      id: 'gather_and_survey',
      title: 'Gather Supplies & Survey Coal Site',
      summary: `Goal: Salvage UFO supplies at start and plan a single no-backtrack circuit neatly halfway between Water and Coal with room to extend up to ${totalExpandedBoilers} Boilers (${totalExpandedMw} MW).`,
      actions: phase1Actions,
    },
    {
      id: 'coal_mining_site',
      title: `Build ${coalDrills.length}-Drill Self-Powering Coal Mine`,
      summary: `Goal: Build a dual-lane ${coalDrills.length}-drill self-powering Burner Coal array with Burner inserters, seed drills in place, and drag one continuous Coal belt to the Power Row.`,
      actions: phase2Actions,
    },
    {
      id: 'power_generation_row',
      title: 'Build Expandable 1:2:4 Power Row (3.6 MW)',
      summary: `Goal: Direct-couple 2 Boilers & 4 Steam engines with an in-line central pole bus and open runway for ${layout.expansionColumns}+ more Boiler columns.`,
      actions: phase3Actions,
    },
    {
      id: 'water_and_ignition',
      title: 'Water Pipeline & 165°C Steam Ignition',
      summary: waterSource.adopted
        ? 'Goal: Connect Head Water pipe to the existing starter water network to ignite 165°C Steam.'
        : 'Goal: Drag Head Water pipe to the shoreline and place the 1,200/s Offshore pump to ignite 165°C Steam.',
      actions: phase4Actions,
    },
    {
      id: 'grid_relay',
      title: 'Link Main Grid (+3.6 MW)',
      summary: 'Goal: Run a one-way multi-tier electric pole relay to the main factory / UFO grid without crossing the expansion runway.',
      actions: phase5Actions,
    },
  ];

  return {
    ok: true,
    plan: {
      mode: 'build_new',
      adoptedWaterNetwork: waterSource.adopted,
      adoptedExistingStation: false,
      repairSummary: [],
      waterTapTile: waterSource.tapTile,
      offshorePumpTile: waterSource.pumpTile,
      offshorePumpDir: waterSource.pumpDir,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
      standTile,
      expansionMeta: {
        originGx: layout.originGx,
        originGz: layout.originGz,
        blockDir: layout.dir,
        headSide: layout.headSide,
        expansionColumns: layout.expansionColumns,
        steamCorridorPipeTiles: [...layout.steamCorridorPipes],
        centralPoleTile: layout.centralPole,
      },
      phases,
    },
  };
}

/**
 * Helper to check if a placed machine is an electric pole (for runner/test telemetry).
 */
export function isCoalTutorialPole(m: CapytorioMachine): boolean {
  return isCapytorioElectricPoleVariant(getMachineVariant(m));
}
