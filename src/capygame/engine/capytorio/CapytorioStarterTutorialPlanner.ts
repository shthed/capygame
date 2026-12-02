// Pure Deterministic Capytorio Smart Starter-Factory Spatial Planner
// Zero Three.js dependencies — 100% unit-testable via node:test across any Nauvis map seed.

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  doesCapytorioMachineRequireElectricPower,
  getCapytorioFootprint,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../CapytorioFactoryEngine';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from './CapytorioElectricNetwork';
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
import { isCapytorioMachineSolid } from '../SurfaceCollisionMath';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  formatTutorialPoleDisplayName,
  getTutorialPoleCenter,
  pickBestCoveragePole,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPowerNode,
  type TutorialElectricPoleId,
} from './CapytorioTutorialPowerRouter';

export type StarterResourceType = 'iron_ore' | 'copper_ore' | 'coal' | 'stone';

export const STARTER_RESOURCE_TYPES: readonly StarterResourceType[] = [
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
];

export interface GridCoord {
  gx: number;
  gz: number;
}

export interface PlannedTunnelPair {
  entry: GridCoord;
  exit: GridCoord;
  dir: CapytorioDirection;
}

export interface PlannedCollectUfo {
  kind: 'collect_ufo';
  label: string;
  thought?: string;
}

export interface PlannedAdoptExisting {
  kind: 'adopt_existing';
  label: string;
  thought?: string;
  targetTile: GridCoord;
}

export interface PlannedMachineBuild {
  kind: 'place_machine';
  label: string;
  thought?: string;
  machineType: CapytorioMachineType;
  /** Canonical Factorio 2.1 placeable item ID (defaults to CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType]) */
  toolId?: CapytorioItemId;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  flipped?: boolean;
  recipeId?: CapytorioRecipeId;
  /** Optional Factorio-style chest slot cap (1 slot = 10 items) applied when placing an Iron chest */
  chestSlotLimit?: number;
}

export interface PlannedBeltDrag {
  kind: 'drag_belt_line';
  label: string;
  thought?: string;
  /** Ordered surface tiles to construct (entry & exit tiles of underground belts are included; underground spans are omitted) */
  path: GridCoord[];
  /** Optional underground belt pairs embedded along `path` */
  tunnels?: PlannedTunnelPair[];
  /** Optional override direction for the final tile (e.g. dead-end turn into an inserter) */
  finalDirOverride?: CapytorioDirection;
}

export interface PlannedHandMine {
  kind: 'hand_mine';
  label: string;
  thought?: string;
  resource: StarterResourceType;
  tile: GridCoord;
  amount: number;
}

export interface PlannedFuelGenerator {
  kind: 'fuel_generator';
  label: string;
  thought?: string;
  gx: number;
  gz: number;
  amount: number;
}

export interface PlannedVerifyOutput {
  kind: 'verify_output';
  label: string;
  thought?: string;
  standTile: GridCoord;
  chestTiles: {
    ironGear: GridCoord;
    transportBelt: GridCoord;
    inserter: GridCoord;
    stoneBrick: GridCoord;
  };
}

export type StarterTutorialAction =
  | PlannedCollectUfo
  | PlannedAdoptExisting
  | PlannedMachineBuild
  | PlannedBeltDrag
  | PlannedHandMine
  | PlannedFuelGenerator
  | PlannedVerifyOutput;

export interface StarterTutorialPhase {
  id: string;
  title: string;
  summary: string;
  actions: StarterTutorialAction[];
}

export interface StarterPatchDiscovery {
  resource: StarterResourceType;
  mineTile: GridCoord;
  drillGx: number;
  drillGz: number;
  drillDir: CapytorioDirection;
  ejectTile: GridCoord;
}

export interface DirectSmelterPairPlan {
  drillGx: number;
  drillGz: number;
  furnaceGx: number;
  furnaceGz: number;
  furnaceWidth?: number;
  furnaceHeight?: number;
  dir: CapytorioDirection;
  ejectTile: GridCoord;
  adopted?: boolean;
}

export interface BeltRouteWithTunnelsResult {
  path: GridCoord[];
  tunnels: PlannedTunnelPair[];
}

export interface StoneBootstrapDrillPlan {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
}

export interface IronMiningDrillPlan {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  ejectTile: GridCoord;
  side: 'left' | 'right';
}

export interface OffPatchIronSmelterOreBeltPlan {
  label: string;
  thought: string;
  path: GridCoord[];
  finalDir: CapytorioDirection;
}

export interface OffPatchIronSmelterArrayPlan {
  layout: 'double_row' | 'single_row';
  originGx: number;
  originGz: number;
  boxW: number;
  boxH: number;
  flowDir: CapytorioDirection;
  oreOverlap: number;
  intakeTile: GridCoord;
  intakeDir: CapytorioDirection;
  splitter?: PlannedMachineBuild;
  oreBelts: OffPatchIronSmelterOreBeltPlan[];
  inputInserters: PlannedMachineBuild[];
  furnaces: PlannedMachineBuild[];
  outputInserters: PlannedMachineBuild[];
  plateBelt: GridCoord[];
  exitTile: GridCoord;
  plateDir: CapytorioDirection;
}

export interface StarterTutorialPlan {
  patches: Record<StarterResourceType, StarterPatchDiscovery>;
  hubOrigin: GridCoord;
  hubRotation: CapytorioDirection;
  hubMirrored: boolean;
  splitHub: boolean;
  stoneBootstrapDrills: StoneBootstrapDrillPlan[];
  /** Scalable on-patch Iron mining drills feeding a shared Iron ore belt (no furnaces on Iron ore) */
  ironMiningDrills: IronMiningDrillPlan[];
  /** Full Iron ore transport belt path from the Iron mining array to the off-patch Iron smelting array */
  ironOreBeltPath: GridCoord[];
  ironOreBeltTunnels: PlannedTunnelPair[];
  /** Separate scalable off-patch Iron smelting array (null only when adopting pre-existing player direct smelters) */
  ironSmelterArray: OffPatchIronSmelterArrayPlan | null;
  ironSmelterPairs: DirectSmelterPairPlan[];
  copperSmelterPairs: DirectSmelterPairPlan[];
  ironFurnaceTiles: GridCoord[];
  copperFurnaceTile: GridCoord;
  coalGeneratorTile: GridCoord;
  stoneFurnaceTile: GridCoord;
  /** Dedicated intermediate Iron chests (single Stone chest, single Iron plate chest, single Copper plate chest) */
  supplyChests: {
    stone: GridCoord;
    ironPlate: GridCoord;
    copperPlate: GridCoord;
  };
  outputChests: {
    ironGear: GridCoord;
    transportBelt: GridCoord;
    inserter: GridCoord;
    stoneBrick: GridCoord;
  };
  assemblerTiles: {
    ironGear: GridCoord[];
    transportBelt: GridCoord;
    inserter: GridCoord;
  };
  ironBeltPath: GridCoord[];
  ironBeltTunnels: PlannedTunnelPair[];
  copperBeltPath: GridCoord[];
  copperBeltTunnels: PlannedTunnelPair[];
  /** Upstream machine & belt links tracked for empty-chest stall diagnosis and self-repair */
  upstreamIronBuilds: PlannedMachineBuild[];
  upstreamCopperBuilds: PlannedMachineBuild[];
  coalOutpostBuilds: PlannedMachineBuild[];
  coalPatchTiles: GridCoord[];
  adoptedPlayerMachines: number;
  adoptedCoalPower: boolean;
  adoptedStoneOutpost: boolean;
  phases: StarterTutorialPhase[];
}

export interface StarterTutorialPlanResult {
  ok: boolean;
  plan?: StarterTutorialPlan;
  reason?: string;
  missingResources?: StarterResourceType[];
}

const UNIFIED_HUB_W = 16;
const UNIFIED_HUB_H = 15;
const SPLIT_BLOCK_A_W = 16;
const SPLIT_BLOCK_A_H = 9;
const SPLIT_BLOCK_B_W = 16;
const SPLIT_BLOCK_B_H = 7;
const DEFAULT_SCAN_RADIUS = 148;

export function tileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function isLandingPadCenter(gx: number, gz: number): boolean {
  return (
    Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= 1 &&
    Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= 1
  );
}

function isLandingPadApron(gx: number, gz: number): boolean {
  return (
    Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= 2 &&
    Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= 2
  );
}

function isDryTile(gx: number, gz: number): boolean {
  return !isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
}

function isTileAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number
): boolean {
  if (isLandingPadApron(gx, gz)) return false;
  if (!isDryTile(gx, gz)) return false;
  if (reserved.has(tileKey(gx, gz))) return false;
  if (engine.getMachineAt(gx, gz)) return false;
  return true;
}

function isRectAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number,
  width: number,
  height: number
): boolean {
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      if (!isTileAvailable(engine, reserved, gx + dx, gz + dz)) {
        return false;
      }
    }
  }
  return true;
}

function reserveRect(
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

export function computeMachineSizeForDir(
  machineType: CapytorioMachineType,
  dir: CapytorioDirection
): { w: number; h: number } {
  if (
    machineType === 'drill' ||
    machineType === 'furnace' ||
    machineType === 'assembler' ||
    machineType === 'generator' ||
    machineType === 'lab'
  ) {
    return { w: 3, h: 3 };
  }
  if (machineType === 'splitter') {
    return dir === 0 || dir === 2 ? { w: 2, h: 1 } : { w: 1, h: 2 };
  }
  return { w: 1, h: 1 };
}

/**
 * Computes exact transformed grid coordinates, dimensions, and facing directions across all
 * 8 planar symmetries (4 clockwise rotations × 2 horizontal mirror states) for a canonical box `[W × H]`.
 */
export interface HubSymmetryTransform {
  originGx: number;
  originGz: number;
  canonW: number;
  canonH: number;
  rot: CapytorioDirection;
  mirrorX: boolean;
  boxW: number;
  boxH: number;
}

export function createHubSymmetry(
  originGx: number,
  originGz: number,
  canonW: number,
  canonH: number,
  rot: CapytorioDirection,
  mirrorX: boolean
): HubSymmetryTransform {
  const oddRot = rot === 1 || rot === 3;
  return {
    originGx,
    originGz,
    canonW,
    canonH,
    rot,
    mirrorX,
    boxW: oddRot ? canonH : canonW,
    boxH: oddRot ? canonW : canonH,
  };
}

export function transformHubDir(
  dir: CapytorioDirection,
  rot: CapytorioDirection,
  mirrorX: boolean
): CapytorioDirection {
  let d: number = dir;
  if (mirrorX) {
    if (d === 1) d = 3;
    else if (d === 3) d = 1;
  }
  return ((d + rot) % 4) as CapytorioDirection;
}

export function transformHubPoint(
  t: HubSymmetryTransform,
  lx: number,
  lz: number
): GridCoord {
  const mx = t.mirrorX ? t.canonW - 1 - lx : lx;
  const mz = lz;
  let rx = mx;
  let rz = mz;
  if (t.rot === 1) {
    rx = t.canonH - 1 - mz;
    rz = mx;
  } else if (t.rot === 2) {
    rx = t.canonW - 1 - mx;
    rz = t.canonH - 1 - mz;
  } else if (t.rot === 3) {
    rx = mz;
    rz = t.canonW - 1 - mx;
  }
  return { gx: t.originGx + rx, gz: t.originGz + rz };
}

export function transformHubMachine(
  t: HubSymmetryTransform,
  machineType: CapytorioMachineType,
  lx: number,
  lz: number,
  dir: CapytorioDirection,
  label: string,
  recipeId?: CapytorioRecipeId,
  chestSlotLimit?: number,
  thought?: string
): PlannedMachineBuild {
  const { w, h } = computeMachineSizeForDir(machineType, dir);
  const a = transformHubPoint(t, lx, lz);
  const b = transformHubPoint(t, lx + w - 1, lz + h - 1);
  const build: PlannedMachineBuild = {
    kind: 'place_machine',
    label,
    machineType,
    toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType],
    gx: Math.min(a.gx, b.gx),
    gz: Math.min(a.gz, b.gz),
    dir: transformHubDir(dir, t.rot, t.mirrorX),
  };
  if (recipeId) build.recipeId = recipeId;
  if (chestSlotLimit !== undefined) build.chestSlotLimit = chestSlotLimit;
  if (thought) build.thought = thought;
  return build;
}

/**
 * Checks whether a 3x3 drill placed at (gx, gz) will extract `targetResource` first
 * (matching CapytorioFactoryEngine.findFirstOreInFootprint scan order) and counts matching ore tiles.
 */
function evaluateDrillOreMatch(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  targetResource: StarterResourceType
): { valid: boolean; matchingTiles: number; totalRichness: number } {
  const firstSolid = engine.findFirstOreInFootprint(gx, gz, 3, 3, 'solid')?.resource ?? null;
  if (firstSolid !== targetResource) {
    return { valid: false, matchingTiles: 0, totalRichness: 0 };
  }
  let matchingTiles = 0;
  let otherSolidTiles = 0;
  let totalRichness = 0;
  for (let dx = 0; dx < 3; dx++) {
    for (let dz = 0; dz < 3; dz++) {
      const res = engine.getResourceAt(gx + dx, gz + dz);
      if (!res || res.resource === 'crude_oil') continue;
      if (res.resource === targetResource) {
        matchingTiles++;
        totalRichness += res.richness;
      } else {
        otherSolidTiles++;
      }
    }
  }
  return {
    valid: matchingTiles > 0,
    matchingTiles: Math.max(1, matchingTiles - otherSolidTiles * 3),
    totalRichness,
  };
}

/**
 * Exact direct-insertion Electric furnace (3x3) anchor fed directly by a 3x3 Electric mining drill at
 * `(drillGx, drillGz, dir)`, plus the furnace's center-row plate eject tile (zero belts and zero
 * inserters between drill and furnace).
 */
export function computeDirectInsertionFoundryForDrill(
  drillGx: number,
  drillGz: number,
  dir: CapytorioDirection
): { furnaceGx: number; furnaceGz: number; ejectTile: GridCoord } {
  let furnaceGx = drillGx;
  let furnaceGz = drillGz;
  if (dir === 0) {
    furnaceGx = drillGx;
    furnaceGz = drillGz - 3;
  } else if (dir === 1) {
    furnaceGx = drillGx + 3;
    furnaceGz = drillGz;
  } else if (dir === 2) {
    furnaceGx = drillGx;
    furnaceGz = drillGz + 3;
  } else {
    furnaceGx = drillGx - 3;
    furnaceGz = drillGz;
  }
  const fEject = computeMachineFrontEjectTile(furnaceGx, furnaceGz, 3, 3, dir);
  return {
    furnaceGx,
    furnaceGz,
    ejectTile: { gx: fEject.targetGx, gz: fEject.targetGz },
  };
}

function computeGeneratorAnchorForDrop(
  dropGx: number,
  dropGz: number,
  dir: CapytorioDirection
): GridCoord {
  if (dir === 0) return { gx: dropGx - 1, gz: dropGz - 2 };
  if (dir === 1) return { gx: dropGx, gz: dropGz - 1 };
  if (dir === 2) return { gx: dropGx - 1, gz: dropGz };
  return { gx: dropGx - 2, gz: dropGz - 1 };
}

function findNearestOreTiles(
  engine: CapytorioFactoryEngine,
  scanRadius: number
): Record<StarterResourceType, GridCoord[]> {
  const buckets: Record<StarterResourceType, Array<{ gx: number; gz: number; distSq: number }>> = {
    iron_ore: [],
    copper_ore: [],
    coal: [],
    stone: [],
  };
  const firstFoundRing: Record<StarterResourceType, number> = {
    iron_ore: -1,
    copper_ore: -1,
    coal: -1,
    stone: -1,
  };
  const done: Record<StarterResourceType, boolean> = {
    iron_ore: false,
    copper_ore: false,
    coal: false,
    stone: false,
  };
  const PATCH_MARGIN_RINGS = 14;
  const MIN_TILES_PER_PATCH = 64;

  const visitTile = (gx: number, gz: number, ring: number): void => {
    const distSq = gx * gx + gz * gz;
    if (distSq > scanRadius * scanRadius) return;
    if (isLandingPadApron(gx, gz)) return;
    if (!isDryTile(gx, gz)) return;
    const base = sampleCapytorioBaseResource(gx, gz);
    if (!base) return;
    const resType = base.resource as StarterResourceType;
    if (
      resType !== 'iron_ore' &&
      resType !== 'copper_ore' &&
      resType !== 'coal' &&
      resType !== 'stone'
    ) {
      return;
    }
    if (done[resType]) return;
    const live = engine.getResourceAt(gx, gz);
    if (!live || live.richness < 20) return;
    if (firstFoundRing[resType] < 0) {
      firstFoundRing[resType] = ring;
    }
    buckets[resType].push({ gx, gz, distSq });
  };

  for (let r = 1; r <= scanRadius; r++) {
    for (let gx = -r; gx <= r; gx++) {
      visitTile(gx, -r, r);
      visitTile(gx, r, r);
    }
    for (let gz = -r + 1; gz <= r - 1; gz++) {
      visitTile(-r, gz, r);
      visitTile(r, gz, r);
    }

    let allDone = true;
    for (let i = 0; i < STARTER_RESOURCE_TYPES.length; i++) {
      const res = STARTER_RESOURCE_TYPES[i];
      if (!done[res]) {
        const firstR = firstFoundRing[res];
        if (
          firstR >= 0 &&
          (buckets[res].length >= MIN_TILES_PER_PATCH || r >= firstR + PATCH_MARGIN_RINGS)
        ) {
          done[res] = true;
        } else {
          allDone = false;
        }
      }
    }
    if (allDone) break;
  }

  const out: Record<StarterResourceType, GridCoord[]> = {
    iron_ore: [],
    copper_ore: [],
    coal: [],
    stone: [],
  };
  for (let i = 0; i < STARTER_RESOURCE_TYPES.length; i++) {
    const r = STARTER_RESOURCE_TYPES[i];
    buckets[r].sort((a, b) => a.distSq - b.distSq || a.gx - b.gx || a.gz - b.gz);
    out[r] = buckets[r].map((t) => ({ gx: t.gx, gz: t.gz }));
  }
  return out;
}

function pickHandMineTile(
  engine: CapytorioFactoryEngine,
  tiles: readonly GridCoord[],
  reserved: ReadonlySet<string>
): GridCoord | null {
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (engine.getMachineAt(t.gx, t.gz)) continue;
    if (reserved.has(tileKey(t.gx, t.gz))) continue;
    for (let d = 0; d < 4; d++) {
      if (isDryTile(t.gx + CAPYTORIO_DIR_DX[d], t.gz + CAPYTORIO_DIR_DZ[d])) {
        return t;
      }
    }
  }
  return tiles.length > 0 ? tiles[0] : null;
}

interface DrillCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  eject: GridCoord;
  score: number;
}

interface CoalOutpostPlacement {
  drillGx: number;
  drillGz: number;
  dir: CapytorioDirection;
  belt: GridCoord;
  inserter: GridCoord;
  generator: GridCoord;
  score: number;
}

interface DirectStoneOutpostPlacement {
  drillGx: number;
  drillGz: number;
  dir: CapytorioDirection;
  furnace: GridCoord;
  chest: GridCoord;
  score: number;
  adopted?: boolean;
}

interface StoneBootstrapOutpostPlacement {
  drills: StoneBootstrapDrillPlan[];
  belt: GridCoord[];
  beltDir: CapytorioDirection;
  inserter: GridCoord;
  chest: GridCoord;
  foundryInserter: GridCoord;
  foundryDir: CapytorioDirection;
  furnace: GridCoord;
  brickBelt: GridCoord[];
  brickInserter: GridCoord;
  brickChest: GridCoord;
  score: number;
  adopted?: boolean;
}

interface IronSmelterPickupPlacement {
  spineEndIdx: number;
  inserter: GridCoord;
  chest: GridCoord;
  dir: CapytorioDirection;
}

interface DirectSmelterArrayCandidate {
  pairs: DirectSmelterPairPlan[];
  plateBelt: GridCoord[];
  exitTile: GridCoord;
  beltDir: CapytorioDirection;
  symmetric: boolean;
  score: number;
}

interface ScalableIronMiningArrayCandidate {
  drills: IronMiningDrillPlan[];
  oreBelt: GridCoord[];
  exitTile: GridCoord;
  beltDir: CapytorioDirection;
  symmetric: boolean;
  score: number;
}

function collectDrillCandidates(
  engine: CapytorioFactoryEngine,
  oreTiles: readonly GridCoord[],
  targetResource: StarterResourceType,
  reserved: ReadonlySet<string>,
  maxCandidates: number
): DrillCandidate[] {
  const seenAnchors = new Set<string>();
  const candidates: DrillCandidate[] = [];
  const sampleLimit = Math.min(oreTiles.length, 180);

  for (let i = 0; i < sampleLimit; i++) {
    const ore = oreTiles[i];
    for (let ox = -2; ox <= 0; ox++) {
      for (let oz = -2; oz <= 0; oz++) {
        const gx = ore.gx + ox;
        const gz = ore.gz + oz;
        const aKey = tileKey(gx, gz);
        if (seenAnchors.has(aKey)) continue;
        seenAnchors.add(aKey);

        if (!isRectAvailable(engine, reserved, gx, gz, 3, 3)) continue;
        const match = evaluateDrillOreMatch(engine, gx, gz, targetResource);
        if (!match.valid) continue;

        const centerDist = Math.hypot(gx + 1, gz + 1);
        for (let d = 0; d < 4; d++) {
          const dir = d as CapytorioDirection;
          const eject = computeMachineFrontEjectTile(gx, gz, 3, 3, dir);
          if (!isTileAvailable(engine, reserved, eject.targetGx, eject.targetGz)) continue;
          const ejectIsOre = sampleCapytorioBaseResource(eject.targetGx, eject.targetGz) !== null;
          const perimeterBonus = ejectIsOre ? 0 : 8;
          const score = match.matchingTiles * 12 + perimeterBonus - centerDist * 1.1;
          candidates.push({
            gx,
            gz,
            dir,
            eject: { gx: eject.targetGx, gz: eject.targetGz },
            score,
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, maxCandidates);
}

/**
 * Detects already-working player machines near the starter patches so the tutorial adopts and
 * builds around existing player infrastructure instead of constructing redundant duplicates.
 */
interface AdoptedPlayerFactory {
  coalGenerator: CapytorioMachine | null;
  stoneBootstrap: StoneBootstrapOutpostPlacement | null;
  stoneOutpost: DirectStoneOutpostPlacement | null;
  ironDirectPairs: DirectSmelterPairPlan[];
  copperDirectPairs: DirectSmelterPairPlan[];
  adoptedCount: number;
}

function detectExistingPlayerFactory(
  engine: CapytorioFactoryEngine,
  oreTiles: Record<StarterResourceType, GridCoord[]>
): AdoptedPlayerFactory {
  let coalGenerator: CapytorioMachine | null = null;
  let stoneBootstrap: StoneBootstrapOutpostPlacement | null = null;
  let stoneOutpost: DirectStoneOutpostPlacement | null = null;
  const stoneBootstrapByChest = new Map<string, { chest: GridCoord; drills: StoneBootstrapDrillPlan[] }>();
  const ironDirectPairs: DirectSmelterPairPlan[] = [];
  const copperDirectPairs: DirectSmelterPairPlan[] = [];
  let adoptedCount = 0;

  const coalAnchor = oreTiles.coal[0];
  const stoneAnchor = oreTiles.stone[0];

  for (const m of engine.machines.values()) {
    // 1. Adopt an already-working player Steam engine (actively burning or fed near Coal)
    if (m.type === 'generator' && !coalGenerator) {
      const nearCoal =
        coalAnchor && Math.hypot(m.gx - coalAnchor.gx, m.gz - coalAnchor.gz) <= 28;
      if (m.fuelTimer > 0 || (nearCoal && (m.inputBuffer.coal ?? 0) > 0)) {
        coalGenerator = m;
        adoptedCount++;
      } else if (nearCoal) {
        // Also adopt if an inserter is already pointing into this generator
        let hasFeeder = false;
        for (const other of engine.machines.values()) {
          if (other.type !== 'inserter') continue;
          const dropGx = other.gx + CAPYTORIO_DIR_DX[other.dir];
          const dropGz = other.gz + CAPYTORIO_DIR_DZ[other.dir];
          if (
            dropGx >= m.gx &&
            dropGx < m.gx + 3 &&
            dropGz >= m.gz &&
            dropGz < m.gz + 3
          ) {
            hasFeeder = true;
            break;
          }
        }
        if (hasFeeder) {
          coalGenerator = m;
          adoptedCount++;
        }
      }
    }

    // 2. Adopt existing direct-insertion Drill -> Electric furnace pairs on Iron, Copper, or Stone
    if (m.type === 'drill') {
      const eject = computeMachineFrontEjectTile(m.gx, m.gz, 3, 3, m.dir);
      const target = engine.getMachineAt(eject.targetGx, eject.targetGz);
      if (target && target.type === 'furnace') {
        const targetFp = engine.getMachineFootprint(target);
        const fEject = computeMachineFrontEjectTile(
          target.gx,
          target.gz,
          targetFp.width,
          targetFp.height,
          target.dir
        );
        const feMatch = evaluateDrillOreMatch(engine, m.gx, m.gz, 'iron_ore');
        const cuMatch = evaluateDrillOreMatch(engine, m.gx, m.gz, 'copper_ore');
        const stMatch = evaluateDrillOreMatch(engine, m.gx, m.gz, 'stone');

        if (feMatch.valid) {
          ironDirectPairs.push({
            drillGx: m.gx,
            drillGz: m.gz,
            furnaceGx: target.gx,
            furnaceGz: target.gz,
            furnaceWidth: targetFp.width,
            furnaceHeight: targetFp.height,
            dir: m.dir,
            ejectTile: { gx: fEject.targetGx, gz: fEject.targetGz },
            adopted: true,
          });
          adoptedCount += 2;
        } else if (cuMatch.valid) {
          copperDirectPairs.push({
            drillGx: m.gx,
            drillGz: m.gz,
            furnaceGx: target.gx,
            furnaceGz: target.gz,
            furnaceWidth: targetFp.width,
            furnaceHeight: targetFp.height,
            dir: m.dir,
            ejectTile: { gx: fEject.targetGx, gz: fEject.targetGz },
            adopted: true,
          });
          adoptedCount += 2;
        } else if (stMatch.valid && !stoneOutpost) {
          const chest = engine.getMachineAt(fEject.targetGx, fEject.targetGz);
          if (chest && chest.type === 'chest') {
            stoneOutpost = {
              drillGx: m.gx,
              drillGz: m.gz,
              dir: m.dir,
              furnace: { gx: target.gx, gz: target.gz },
              chest: { gx: chest.gx, gz: chest.gz },
              score: 999,
              adopted: true,
            };
            adoptedCount += 3;
          }
        }
      } else if (target && target.type === 'chest') {
        const stMatch = evaluateDrillOreMatch(engine, m.gx, m.gz, 'stone');
        if (stMatch.valid) {
          const ck = tileKey(target.gx, target.gz);
          let entry = stoneBootstrapByChest.get(ck);
          if (!entry) {
            entry = { chest: { gx: target.gx, gz: target.gz }, drills: [] };
            stoneBootstrapByChest.set(ck, entry);
          }
          entry.drills.push({ gx: m.gx, gz: m.gz, dir: m.dir });
        }
      }
    }
  }

  for (const entry of stoneBootstrapByChest.values()) {
    if (!stoneBootstrap || entry.drills.length > stoneBootstrap.drills.length) {
      stoneBootstrap = {
        drills: entry.drills.slice(0, 2),
        belt: [],
        beltDir: 0,
        inserter: entry.chest,
        chest: entry.chest,
        foundryInserter: entry.chest,
        foundryDir: 0,
        furnace: stoneOutpost ? stoneOutpost.furnace : entry.chest,
        brickBelt: [],
        brickInserter: entry.chest,
        brickChest: stoneOutpost ? stoneOutpost.chest : entry.chest,
        score: 999,
        adopted: true,
      };
    }
  }
  if (stoneBootstrap) {
    adoptedCount += stoneBootstrap.drills.length + 1;
  }

  // Also detect a player-built belt/inserter Stone brick furnace+chest near Stone patch
  if (!stoneOutpost && stoneAnchor) {
    for (const m of engine.machines.values()) {
      if (m.type !== 'furnace') continue;
      if (Math.hypot(m.gx - stoneAnchor.gx, m.gz - stoneAnchor.gz) > 20) continue;
      const mFp = engine.getMachineFootprint(m);
      const fEject = computeMachineFrontEjectTile(m.gx, m.gz, mFp.width, mFp.height, m.dir);
      const chest = engine.getMachineAt(fEject.targetGx, fEject.targetGz);
      if (
        chest &&
        chest.type === 'chest' &&
        ((m.inputBuffer.stone ?? 0) > 0 ||
          (m.outputBuffer.stone_brick ?? 0) > 0 ||
          (chest.outputBuffer.stone_brick ?? 0) > 0)
      ) {
        stoneOutpost = {
          drillGx: stoneAnchor.gx,
          drillGz: stoneAnchor.gz,
          dir: m.dir,
          furnace: { gx: m.gx, gz: m.gz },
          chest: { gx: chest.gx, gz: chest.gz },
          score: 950,
          adopted: true,
        };
        adoptedCount += 2;
        break;
      }
    }
  }

  return {
    coalGenerator,
    stoneBootstrap,
    stoneOutpost,
    ironDirectPairs,
    copperDirectPairs,
    adoptedCount,
  };
}

/**
 * Helper: attaches a Stone brick Electric furnace -> Brick output belt -> Inserter ->
 * Iron chest perpendicular to a Stone belt tap tile `tapTile` (testing both sides
 * and 2-tile or 1-tile brick output belts so it fits cleanly on any terrain).
 */
function findStoneBrickBranchFromBelt(
  engine: CapytorioFactoryEngine,
  localReserved: ReadonlySet<string>,
  tapTile: GridCoord,
  stoneBeltDir: CapytorioDirection
): {
  foundryInserter: GridCoord;
  foundryDir: CapytorioDirection;
  furnace: GridCoord;
  brickBelt: GridCoord[];
  brickInserter: GridCoord;
  brickChest: GridCoord;
} | null {
  const sideDirs: CapytorioDirection[] =
    stoneBeltDir === 0 || stoneBeltDir === 2 ? [1, 3] : [2, 0];

  for (const brickBeltLen of [2, 1]) {
    for (let si = 0; si < sideDirs.length; si++) {
      const sideDir = sideDirs[si];
      const px = CAPYTORIO_DIR_DX[sideDir];
      const pz = CAPYTORIO_DIR_DZ[sideDir];

      const foundryInserter: GridCoord = { gx: tapTile.gx + px, gz: tapTile.gz + pz };
      if (!isTileAvailable(engine, localReserved, foundryInserter.gx, foundryInserter.gz)) continue;

      // 3x3 Electric furnace anchor centered (-1 perpendicular) so `foundryInserter` drops cleanly
      // into its center tile and `computeMachineFrontEjectTile(fx, fz, 3, 3, sideDir)` aligns directly with `px, pz`!
      let fx = tapTile.gx;
      let fz = tapTile.gz;
      if (sideDir === 1) {
        fx = tapTile.gx + 2;
        fz = tapTile.gz - 1;
      } else if (sideDir === 3) {
        fx = tapTile.gx - 4;
        fz = tapTile.gz - 1;
      } else if (sideDir === 2) {
        fx = tapTile.gx - 1;
        fz = tapTile.gz + 2;
      } else {
        fx = tapTile.gx - 1;
        fz = tapTile.gz - 4;
      }
      if (!isRectAvailable(engine, localReserved, fx, fz, 3, 3)) continue;

      const fEject = computeMachineFrontEjectTile(fx, fz, 3, 3, sideDir);
      const brickBelt: GridCoord[] = [];
      let beltOk = true;
      for (let bi = 0; bi < brickBeltLen; bi++) {
        const pt = { gx: fEject.targetGx + px * bi, gz: fEject.targetGz + pz * bi };
        if (!isTileAvailable(engine, localReserved, pt.gx, pt.gz)) {
          beltOk = false;
          break;
        }
        brickBelt.push(pt);
      }
      if (!beltOk) continue;

      const lastBrickBelt = brickBelt[brickBelt.length - 1];
      const brickInserter: GridCoord = {
        gx: lastBrickBelt.gx + px,
        gz: lastBrickBelt.gz + pz,
      };
      const brickChest: GridCoord = {
        gx: lastBrickBelt.gx + px * 2,
        gz: lastBrickBelt.gz + pz * 2,
      };
      if (!isTileAvailable(engine, localReserved, brickInserter.gx, brickInserter.gz)) continue;
      if (!isTileAvailable(engine, localReserved, brickChest.gx, brickChest.gz)) continue;

      return {
        foundryInserter,
        foundryDir: sideDir,
        furnace: { gx: fx, gz: fz },
        brickBelt,
        brickInserter,
        brickChest,
      };
    }
  }
  return null;
}

/**
 * Unified Stone Mining + Stone Storage + Stone brick Smelter Outpost (built once in Phase 1!):
 * - Tier 1a (Preferred): 2 opposing Stone Electric mining drills -> 4-tile Stone belt (clears 3x3 Electric furnace) ->
 *     (a) straight Inserter -> Raw Stone Iron chest (cap 50), AND
 *     (b) side Inserter -> Electric furnace -> Stone brick belt -> Brick Inserter -> Stone brick Iron chest.
 * - Tier 1b (Narrow-patch fallback): 2 side-by-side Stone Electric mining drills -> 5-tile Stone belt -> same dual branch.
 * - Tier 2 (Tiny-patch fallback): 1 Stone Electric mining drill -> 2-tile Stone belt -> same dual branch.
 */
function findBestStoneBootstrapOutpost(
  engine: CapytorioFactoryEngine,
  stoneTiles: readonly GridCoord[],
  reserved: ReadonlySet<string>,
  preferTwoDrills: boolean = true
): StoneBootstrapOutpostPlacement | null {
  if (stoneTiles.length === 0) return null;

  const tryFinalizeWithBrickBranch = (
    drills: StoneBootstrapDrillPlan[],
    belt: GridCoord[],
    beltDir: CapytorioDirection,
    inserter: GridCoord,
    chest: GridCoord,
    baseScore: number
  ): StoneBootstrapOutpostPlacement | null => {
    const localRes = new Set<string>(reserved);
    for (let i = 0; i < drills.length; i++) {
      reserveRect(localRes, drills[i].gx, drills[i].gz, 3, 3);
    }
    for (let i = 0; i < belt.length; i++) {
      localRes.add(tileKey(belt[i].gx, belt[i].gz));
    }
    localRes.add(tileKey(inserter.gx, inserter.gz));
    localRes.add(tileKey(chest.gx, chest.gz));

    // Try tapping the end belt tile first (clears all drills for 3x3 Electric furnace), then second-to-last if needed
    for (let ti = belt.length - 1; ti >= Math.max(0, belt.length - 2); ti--) {
      const branch = findStoneBrickBranchFromBelt(engine, localRes, belt[ti], beltDir);
      if (branch) {
        return {
          drills,
          belt,
          beltDir,
          inserter,
          chest,
          foundryInserter: branch.foundryInserter,
          foundryDir: branch.foundryDir,
          furnace: branch.furnace,
          brickBelt: branch.brickBelt,
          brickInserter: branch.brickInserter,
          brickChest: branch.brickChest,
          score: baseScore,
        };
      }
    }
    return null;
  };

  if (preferTwoDrills) {
    const seenOrigins = new Set<string>();
    let bestPair: StoneBootstrapOutpostPlacement | null = null;
    const sampleLimit = Math.min(stoneTiles.length, 160);

    const tryOpposingBeltOutpost = (
      bx: number,
      bz: number,
      d1x: number,
      d1z: number,
      d1Dir: CapytorioDirection,
      d2x: number,
      d2z: number,
      d2Dir: CapytorioDirection,
      exitDirs: readonly CapytorioDirection[]
    ): void => {
      if (!isRectAvailable(engine, reserved, d1x, d1z, 3, 3)) return;
      if (!isRectAvailable(engine, reserved, d2x, d2z, 3, 3)) return;
      const m1 = evaluateDrillOreMatch(engine, d1x, d1z, 'stone');
      if (!m1.valid) return;
      const m2 = evaluateDrillOreMatch(engine, d2x, d2z, 'stone');
      if (!m2.valid) return;

      for (let ei = 0; ei < exitDirs.length; ei++) {
        const beltDir = exitDirs[ei];
        const dx = CAPYTORIO_DIR_DX[beltDir];
        const dz = CAPYTORIO_DIR_DZ[beltDir];
        const b0 = { gx: bx, gz: bz };
        const b1 = { gx: bx + dx, gz: bz + dz };
        const b2 = { gx: bx + dx * 2, gz: bz + dz * 2 };
        const b3 = { gx: bx + dx * 3, gz: bz + dz * 3 };
        const ins = { gx: bx + dx * 4, gz: bz + dz * 4 };
        const chest = { gx: bx + dx * 5, gz: bz + dz * 5 };
        if (!isTileAvailable(engine, reserved, b0.gx, b0.gz)) continue;
        if (!isTileAvailable(engine, reserved, b1.gx, b1.gz)) continue;
        if (!isTileAvailable(engine, reserved, b2.gx, b2.gz)) continue;
        if (!isTileAvailable(engine, reserved, b3.gx, b3.gz)) continue;
        if (!isTileAvailable(engine, reserved, ins.gx, ins.gz)) continue;
        if (!isTileAvailable(engine, reserved, chest.gx, chest.gz)) continue;

        const chestOnOre = sampleCapytorioBaseResource(chest.gx, chest.gz) !== null;
        const centerDist = Math.hypot(chest.gx, chest.gz);
        const score =
          (m1.matchingTiles + m2.matchingTiles) * 14 + (chestOnOre ? 0 : 8) - centerDist * 1.1;
        if (bestPair && score <= bestPair.score) continue;

        const candidate = tryFinalizeWithBrickBranch(
          [
            { gx: d1x, gz: d1z, dir: d1Dir },
            { gx: d2x, gz: d2z, dir: d2Dir },
          ],
          [b0, b1, b2, b3],
          beltDir,
          ins,
          chest,
          score
        );
        if (candidate) {
          bestPair = candidate;
        }
      }
    };

    for (let i = 0; i < sampleLimit; i++) {
      const ore = stoneTiles[i];
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bx = ore.gx + ox;
          const bz = ore.gz + oz;
          const bk = tileKey(bx, bz);
          if (seenOrigins.has(bk)) continue;
          seenOrigins.add(bk);
          if (!isTileAvailable(engine, reserved, bx, bz)) continue;

          // East-West opposing drills ejecting onto (bx, bz) with South/North belt exit
          tryOpposingBeltOutpost(bx, bz, bx - 3, bz - 1, 1, bx + 1, bz - 1, 3, [2, 0]);
          // North-South opposing drills ejecting onto (bx, bz) with East/West belt exit
          tryOpposingBeltOutpost(bx, bz, bx - 1, bz - 3, 2, bx - 1, bz + 1, 0, [1, 3]);
        }
      }
    }

    if (bestPair) return bestPair;

    // Tier 1b: 2 side-by-side Stone Electric mining drills feeding a shared 5-tile belt -> dual Stone Chest + Brick Electric furnace
    const drills = collectDrillCandidates(engine, stoneTiles, 'stone', reserved, 48);
    for (let i = 0; i < drills.length; i++) {
      const d1 = drills[i];
      const perpDirs: CapytorioDirection[] =
        d1.dir === 1 || d1.dir === 3 ? [2, 0] : [1, 3];
      for (let pi = 0; pi < perpDirs.length; pi++) {
        const beltDir = perpDirs[pi];
        const dx = CAPYTORIO_DIR_DX[beltDir];
        const dz = CAPYTORIO_DIR_DZ[beltDir];
        const d2x = d1.gx + dx * 3;
        const d2z = d1.gz + dz * 3;
        if (!isRectAvailable(engine, reserved, d2x, d2z, 3, 3)) continue;
        const m2 = evaluateDrillOreMatch(engine, d2x, d2z, 'stone');
        if (!m2.valid) continue;

        const belt: GridCoord[] = [
          { gx: d1.eject.gx, gz: d1.eject.gz },
          { gx: d1.eject.gx + dx, gz: d1.eject.gz + dz },
          { gx: d1.eject.gx + dx * 2, gz: d1.eject.gz + dz * 2 },
          { gx: d1.eject.gx + dx * 3, gz: d1.eject.gz + dz * 3 },
          { gx: d1.eject.gx + dx * 4, gz: d1.eject.gz + dz * 4 },
        ];
        const ins = { gx: d1.eject.gx + dx * 5, gz: d1.eject.gz + dz * 5 };
        const chest = { gx: d1.eject.gx + dx * 6, gz: d1.eject.gz + dz * 6 };
        if (
          belt.every((pt) => isTileAvailable(engine, reserved, pt.gx, pt.gz)) &&
          isTileAvailable(engine, reserved, ins.gx, ins.gz) &&
          isTileAvailable(engine, reserved, chest.gx, chest.gz)
        ) {
          const candidate = tryFinalizeWithBrickBranch(
            [
              { gx: d1.gx, gz: d1.gz, dir: d1.dir },
              { gx: d2x, gz: d2z, dir: d1.dir },
            ],
            belt,
            beltDir,
            ins,
            chest,
            d1.score + m2.matchingTiles * 12
          );
          if (candidate) return candidate;
        }
      }
    }
  }

  // Tier 2 fallback for ultra-cramped Stone patches: 1 Stone Electric mining drill -> 2-tile belt -> dual Stone Chest + Brick Electric furnace
  const drills = collectDrillCandidates(engine, stoneTiles, 'stone', reserved, 64);
  for (let i = 0; i < drills.length; i++) {
    const d = drills[i];
    const dx = CAPYTORIO_DIR_DX[d.dir];
    const dz = CAPYTORIO_DIR_DZ[d.dir];
    const b0 = d.eject;
    const b1 = { gx: b0.gx + dx, gz: b0.gz + dz };
    const ins = { gx: b0.gx + dx * 2, gz: b0.gz + dz * 2 };
    const chest = { gx: b0.gx + dx * 3, gz: b0.gz + dz * 3 };
    if (
      isTileAvailable(engine, reserved, b0.gx, b0.gz) &&
      isTileAvailable(engine, reserved, b1.gx, b1.gz) &&
      isTileAvailable(engine, reserved, ins.gx, ins.gz) &&
      isTileAvailable(engine, reserved, chest.gx, chest.gz)
    ) {
      const candidate = tryFinalizeWithBrickBranch(
        [{ gx: d.gx, gz: d.gz, dir: d.dir }],
        [b0, b1],
        d.dir,
        ins,
        chest,
        d.score
      );
      if (candidate) return candidate;
    }
  }
  return null;
}

/**
 * Picks the earliest unobstructed Inserter + Iron chest side-tap off the 4-pair Iron Smelter
 * output belt so the tutorial uses a SINGLE Iron plate Iron chest right at the initial Iron
 * mining site (never building a duplicate second Iron plate chest at the Starter Hub).
 */
function findIronSmelterPickupChestSite(
  engine: CapytorioFactoryEngine,
  fullIronPlateBelt: readonly GridCoord[],
  tunnels: readonly PlannedTunnelPair[],
  allReserved: ReadonlySet<string>,
  smelterSpineLen: number
): IronSmelterPickupPlacement | null {
  const tunnelTiles = new Set<string>();
  for (let i = 0; i < tunnels.length; i++) {
    tunnelTiles.add(tileKey(tunnels[i].entry.gx, tunnels[i].entry.gz));
    tunnelTiles.add(tileKey(tunnels[i].exit.gx, tunnels[i].exit.gz));
  }

  const startIdx = Math.max(0, smelterSpineLen - 1);
  const maxIdx = Math.max(startIdx, fullIronPlateBelt.length - 2);
  for (let bi = startIdx; bi <= maxIdx; bi++) {
    const bt = fullIronPlateBelt[bi];
    if (!bt || tunnelTiles.has(tileKey(bt.gx, bt.gz))) continue;

    for (let d = 0; d < 4; d++) {
      const dir = d as CapytorioDirection;
      const dx = CAPYTORIO_DIR_DX[dir];
      const dz = CAPYTORIO_DIR_DZ[dir];
      const ins = { gx: bt.gx + dx, gz: bt.gz + dz };
      const chest = { gx: bt.gx + dx * 2, gz: bt.gz + dz * 2 };
      if (!isTileAvailable(engine, allReserved, ins.gx, ins.gz)) continue;
      if (!isTileAvailable(engine, allReserved, chest.gx, chest.gz)) continue;
      return {
        spineEndIdx: bi,
        inserter: ins,
        chest,
        dir,
      };
    }
  }
  return null;
}

/**
 * Finds candidate direct-insertion `Electric mining drill -> Electric furnace -> Central plate belt` arrays
 * directly on an Iron or Copper patch.
 *
 * Tier 1 (Preferred for Iron): Exact symmetric 2-sided 2+2 array facing a central Plate Belt
 * (matching the player's direct-insertion blueprint), rotatable across N / E / S / W.
 * Tier 2 (Adaptive fallback): Mixed-side or single-side array of up to `targetPairs` direct-insertion
 * pairs along a straight shared plate belt, guaranteeing clean plans even on narrow or lakeside patches.
 */
function findDirectSmelterArrayCandidates(
  engine: CapytorioFactoryEngine,
  oreTiles: readonly GridCoord[],
  targetResource: 'iron_ore' | 'copper_ore',
  reserved: ReadonlySet<string>,
  targetPairs: number,
  minPairs: number,
  maxCandidates: number
): DirectSmelterArrayCandidate[] {
  if (oreTiles.length === 0) return [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const sampleLim = Math.min(oreTiles.length, 160);
  for (let i = 0; i < sampleLim; i++) {
    const t = oreTiles[i];
    if (t.gx < minX) minX = t.gx;
    if (t.gx > maxX) maxX = t.gx;
    if (t.gz < minZ) minZ = t.gz;
    if (t.gz > maxZ) maxZ = t.gz;
  }

  const results: DirectSmelterArrayCandidate[] = [];
  const seenKeys = new Set<string>();

  const validateSinglePair = (
    drillGx: number,
    drillGz: number,
    dir: CapytorioDirection,
    localReserved: ReadonlySet<string>
  ): { pair: DirectSmelterPairPlan; matchTiles: number } | null => {
    if (!isRectAvailable(engine, localReserved, drillGx, drillGz, 3, 3)) return null;
    const match = evaluateDrillOreMatch(engine, drillGx, drillGz, targetResource);
    if (!match.valid) return null;
    const direct = computeDirectInsertionFoundryForDrill(drillGx, drillGz, dir);
    if (!isRectAvailable(engine, localReserved, direct.furnaceGx, direct.furnaceGz, 3, 3)) {
      return null;
    }
    return {
      pair: {
        drillGx,
        drillGz,
        furnaceGx: direct.furnaceGx,
        furnaceGz: direct.furnaceGz,
        furnaceWidth: 3,
        furnaceHeight: 3,
        dir,
        ejectTile: direct.ejectTile,
      },
      matchTiles: match.matchingTiles,
    };
  };

  // --- Tier 1: Exact symmetric 2-sided 2+2 direct-insertion 3x3 array (for targetPairs >= 4) ---
  if (targetPairs >= 4) {
    // Vertical central belt (x = beltX, z = z0+1..z0+4, exiting South z0+5 or North z0)
    for (let beltX = minX - 3; beltX <= maxX + 3; beltX++) {
      for (let z0 = minZ - 3; z0 <= maxZ; z0++) {
        // Check 4 symmetric pairs: L1, R1, L2, R2
        const localRes = new Set(reserved);
        const l1 = validateSinglePair(beltX - 6, z0, 1, localRes);
        if (!l1) continue;
        reserveRect(localRes, l1.pair.drillGx, l1.pair.drillGz, 3, 3);
        reserveRect(localRes, l1.pair.furnaceGx, l1.pair.furnaceGz, 3, 3);

        const r1 = validateSinglePair(beltX + 4, z0, 3, localRes);
        if (!r1) continue;
        reserveRect(localRes, r1.pair.drillGx, r1.pair.drillGz, 3, 3);
        reserveRect(localRes, r1.pair.furnaceGx, r1.pair.furnaceGz, 3, 3);

        const l2 = validateSinglePair(beltX - 6, z0 + 3, 1, localRes);
        if (!l2) continue;
        reserveRect(localRes, l2.pair.drillGx, l2.pair.drillGz, 3, 3);
        reserveRect(localRes, l2.pair.furnaceGx, l2.pair.furnaceGz, 3, 3);

        const r2 = validateSinglePair(beltX + 4, z0 + 3, 3, localRes);
        if (!r2) continue;
        reserveRect(localRes, r2.pair.drillGx, r2.pair.drillGz, 3, 3);
        reserveRect(localRes, r2.pair.furnaceGx, r2.pair.furnaceGz, 3, 3);

        // Verify shared spine (z0+1..z0+4) is dry & open
        let spineOk = true;
        for (let z = z0 + 1; z <= z0 + 4; z++) {
          if (!isTileAvailable(engine, localRes, beltX, z)) {
            spineOk = false;
            break;
          }
        }
        if (!spineOk) continue;

        const matchSum = l1.matchTiles + r1.matchTiles + l2.matchTiles + r2.matchTiles;
        const centerDist = Math.hypot(beltX, z0 + 2.5);

        // Exit South (dir = 2)
        if (isTileAvailable(engine, localRes, beltX, z0 + 5)) {
          const belt: GridCoord[] = [
            { gx: beltX, gz: z0 + 1 },
            { gx: beltX, gz: z0 + 2 },
            { gx: beltX, gz: z0 + 3 },
            { gx: beltX, gz: z0 + 4 },
            { gx: beltX, gz: z0 + 5 },
          ];
          const k = `V-S:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              pairs: [l1.pair, r1.pair, l2.pair, r2.pair],
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 2,
              symmetric: true,
              score: 600 + matchSum * 10 - centerDist * 1.2,
            });
          }
        }
        // Exit North (dir = 0)
        if (isTileAvailable(engine, localRes, beltX, z0)) {
          const belt: GridCoord[] = [
            { gx: beltX, gz: z0 + 4 },
            { gx: beltX, gz: z0 + 3 },
            { gx: beltX, gz: z0 + 2 },
            { gx: beltX, gz: z0 + 1 },
            { gx: beltX, gz: z0 },
          ];
          const k = `V-N:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              pairs: [l2.pair, r2.pair, l1.pair, r1.pair],
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 0,
              symmetric: true,
              score: 600 + matchSum * 10 - centerDist * 1.2,
            });
          }
        }
      }
    }

    // Horizontal central belt (z = beltZ, x = x0+1..x0+4, exiting East x0+5 or West x0)
    for (let beltZ = minZ - 3; beltZ <= maxZ + 3; beltZ++) {
      for (let x0 = minX - 3; x0 <= maxX; x0++) {
        const localRes = new Set(reserved);
        const t1 = validateSinglePair(x0, beltZ - 6, 2, localRes);
        if (!t1) continue;
        reserveRect(localRes, t1.pair.drillGx, t1.pair.drillGz, 3, 3);
        reserveRect(localRes, t1.pair.furnaceGx, t1.pair.furnaceGz, 3, 3);

        const b1 = validateSinglePair(x0, beltZ + 4, 0, localRes);
        if (!b1) continue;
        reserveRect(localRes, b1.pair.drillGx, b1.pair.drillGz, 3, 3);
        reserveRect(localRes, b1.pair.furnaceGx, b1.pair.furnaceGz, 3, 3);

        const t2 = validateSinglePair(x0 + 3, beltZ - 6, 2, localRes);
        if (!t2) continue;
        reserveRect(localRes, t2.pair.drillGx, t2.pair.drillGz, 3, 3);
        reserveRect(localRes, t2.pair.furnaceGx, t2.pair.furnaceGz, 3, 3);

        const b2 = validateSinglePair(x0 + 3, beltZ + 4, 0, localRes);
        if (!b2) continue;
        reserveRect(localRes, b2.pair.drillGx, b2.pair.drillGz, 3, 3);
        reserveRect(localRes, b2.pair.furnaceGx, b2.pair.furnaceGz, 3, 3);

        let spineOk = true;
        for (let x = x0 + 1; x <= x0 + 4; x++) {
          if (!isTileAvailable(engine, localRes, x, beltZ)) {
            spineOk = false;
            break;
          }
        }
        if (!spineOk) continue;

        const matchSum = t1.matchTiles + b1.matchTiles + t2.matchTiles + b2.matchTiles;
        const centerDist = Math.hypot(x0 + 2.5, beltZ);

        // Exit East (dir = 1)
        if (isTileAvailable(engine, localRes, x0 + 5, beltZ)) {
          const belt: GridCoord[] = [
            { gx: x0 + 1, gz: beltZ },
            { gx: x0 + 2, gz: beltZ },
            { gx: x0 + 3, gz: beltZ },
            { gx: x0 + 4, gz: beltZ },
            { gx: x0 + 5, gz: beltZ },
          ];
          const k = `H-E:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              pairs: [t1.pair, b1.pair, t2.pair, b2.pair],
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 1,
              symmetric: true,
              score: 600 + matchSum * 10 - centerDist * 1.2,
            });
          }
        }
        // Exit West (dir = 3)
        if (isTileAvailable(engine, localRes, x0, beltZ)) {
          const belt: GridCoord[] = [
            { gx: x0 + 4, gz: beltZ },
            { gx: x0 + 3, gz: beltZ },
            { gx: x0 + 2, gz: beltZ },
            { gx: x0 + 1, gz: beltZ },
            { gx: x0, gz: beltZ },
          ];
          const k = `H-W:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              pairs: [t2.pair, b2.pair, t1.pair, b1.pair],
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 3,
              symmetric: true,
              score: 600 + matchSum * 10 - centerDist * 1.2,
            });
          }
        }
      }
    }
  }

  // --- Tier 2: Adaptive line-packed direct-insertion 3x3 pairs along straight N/E/S/W belts ---
  // Always generated for Copper (targetPairs=2) and as fallback for cramped Iron patches.
  if (results.length < 8) {
    // Vertical belt lines x = beltX (loop variable z is the exact 3x3 center-row eject tile)
    for (let beltX = minX - 6; beltX <= maxX + 6; beltX++) {
      const localRes = new Set(reserved);
      const picked: Array<{ pair: DirectSmelterPairPlan; z: number; matchTiles: number }> = [];
      let lastLeftZ = -999999;
      let lastRightZ = -999999;

      for (let z = minZ - 2; z <= maxZ + 2 && picked.length < targetPairs; z++) {
        if (!isTileAvailable(engine, localRes, beltX, z)) continue;
        if (z - lastLeftZ >= 3 && picked.length < targetPairs) {
          const left = validateSinglePair(beltX - 6, z - 1, 1, localRes);
          if (left) {
            reserveRect(localRes, left.pair.drillGx, left.pair.drillGz, 3, 3);
            reserveRect(localRes, left.pair.furnaceGx, left.pair.furnaceGz, 3, 3);
            picked.push({ pair: left.pair, z, matchTiles: left.matchTiles });
            lastLeftZ = z;
          }
        }
        if (z - lastRightZ >= 3 && picked.length < targetPairs) {
          const right = validateSinglePair(beltX + 4, z - 1, 3, localRes);
          if (right) {
            reserveRect(localRes, right.pair.drillGx, right.pair.drillGz, 3, 3);
            reserveRect(localRes, right.pair.furnaceGx, right.pair.furnaceGz, 3, 3);
            picked.push({ pair: right.pair, z, matchTiles: right.matchTiles });
            lastRightZ = z;
          }
        }
      }

      if (picked.length >= minPairs) {
        const zStart = picked[0].z;
        const zEnd = picked[picked.length - 1].z;
        let spanOk = true;
        for (let z = zStart; z <= zEnd; z++) {
          if (!isTileAvailable(engine, localRes, beltX, z)) {
            spanOk = false;
            break;
          }
        }
        if (spanOk) {
          const matchSum = picked.reduce((s, p) => s + p.matchTiles, 0);
          const centerDist = Math.hypot(beltX, (zStart + zEnd) * 0.5);
          const baseScore = picked.length * 120 + matchSum * 8 - (zEnd - zStart) * 3 - centerDist;

          // Exit South
          if (isTileAvailable(engine, localRes, beltX, zEnd + 1)) {
            const belt: GridCoord[] = [];
            for (let z = zStart; z <= zEnd + 1; z++) belt.push({ gx: beltX, gz: z });
            results.push({
              pairs: picked.map((p) => p.pair),
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 2,
              symmetric: false,
              score: baseScore,
            });
          }
          // Exit North
          if (isTileAvailable(engine, localRes, beltX, zStart - 1)) {
            const belt: GridCoord[] = [];
            for (let z = zEnd; z >= zStart - 1; z--) belt.push({ gx: beltX, gz: z });
            results.push({
              pairs: [...picked].reverse().map((p) => p.pair),
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 0,
              symmetric: false,
              score: baseScore,
            });
          }
        }
      }
    }

    // Horizontal belt lines z = beltZ (loop variable x is the exact 3x3 center-column eject tile)
    for (let beltZ = minZ - 6; beltZ <= maxZ + 6; beltZ++) {
      const localRes = new Set(reserved);
      const picked: Array<{ pair: DirectSmelterPairPlan; x: number; matchTiles: number }> = [];
      let lastTopX = -999999;
      let lastBotX = -999999;

      for (let x = minX - 2; x <= maxX + 2 && picked.length < targetPairs; x++) {
        if (!isTileAvailable(engine, localRes, x, beltZ)) continue;
        if (x - lastTopX >= 3 && picked.length < targetPairs) {
          const top = validateSinglePair(x - 1, beltZ - 6, 2, localRes);
          if (top) {
            reserveRect(localRes, top.pair.drillGx, top.pair.drillGz, 3, 3);
            reserveRect(localRes, top.pair.furnaceGx, top.pair.furnaceGz, 3, 3);
            picked.push({ pair: top.pair, x, matchTiles: top.matchTiles });
            lastTopX = x;
          }
        }
        if (x - lastBotX >= 3 && picked.length < targetPairs) {
          const bot = validateSinglePair(x - 1, beltZ + 4, 0, localRes);
          if (bot) {
            reserveRect(localRes, bot.pair.drillGx, bot.pair.drillGz, 3, 3);
            reserveRect(localRes, bot.pair.furnaceGx, bot.pair.furnaceGz, 3, 3);
            picked.push({ pair: bot.pair, x, matchTiles: bot.matchTiles });
            lastBotX = x;
          }
        }
      }

      if (picked.length >= minPairs) {
        const xStart = picked[0].x;
        const xEnd = picked[picked.length - 1].x;
        let spanOk = true;
        for (let x = xStart; x <= xEnd; x++) {
          if (!isTileAvailable(engine, localRes, x, beltZ)) {
            spanOk = false;
            break;
          }
        }
        if (spanOk) {
          const matchSum = picked.reduce((s, p) => s + p.matchTiles, 0);
          const centerDist = Math.hypot((xStart + xEnd) * 0.5, beltZ);
          const baseScore = picked.length * 120 + matchSum * 8 - (xEnd - xStart) * 3 - centerDist;

          // Exit East
          if (isTileAvailable(engine, localRes, xEnd + 1, beltZ)) {
            const belt: GridCoord[] = [];
            for (let x = xStart; x <= xEnd + 1; x++) belt.push({ gx: x, gz: beltZ });
            results.push({
              pairs: picked.map((p) => p.pair),
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 1,
              symmetric: false,
              score: baseScore,
            });
          }
          // Exit West
          if (isTileAvailable(engine, localRes, xStart - 1, beltZ)) {
            const belt: GridCoord[] = [];
            for (let x = xEnd; x >= xStart - 1; x--) belt.push({ gx: x, gz: beltZ });
            results.push({
              pairs: [...picked].reverse().map((p) => p.pair),
              plateBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 3,
              symmetric: false,
              score: baseScore,
            });
          }
        }
      }
    }
  }

  results.sort((a, b) => b.score - a.score);

  // Preserve directional diversity across all 4 belt exit directions so rotatable hubs connect cleanly
  const diverse: DirectSmelterArrayCandidate[] = [];
  const dirCounts = [0, 0, 0, 0];
  const quota = Math.max(3, Math.floor(maxCandidates / 4));
  const used = new Set<number>();

  for (let i = 0; i < results.length && diverse.length < maxCandidates; i++) {
    const r = results[i];
    if (dirCounts[r.beltDir] >= quota) continue;
    dirCounts[r.beltDir]++;
    used.add(i);
    diverse.push(r);
  }
  for (let i = 0; i < results.length && diverse.length < maxCandidates; i++) {
    if (used.has(i)) continue;
    diverse.push(results[i]);
  }
  return diverse;
}

/**
 * Finds scalable on-patch Iron ore mining arrays (`Electric mining drill`s facing a shared central
 * Iron ore belt with ZERO furnaces on the ore patch).
 *
 * Tier 1 (Preferred): Symmetric 2x2 opposing drill columns (`3` left + `1` center ore belt + `3` right,
 * `3`-tile pitch) so both lanes of the ore belt fill evenly and players can easily stamp more drill pairs
 * down the open tail end or tile parallel `7`-tile columns across the entire Iron ore patch.
 * Tier 2 (Fallback): Adaptive line-packed `2..4` drills (min `1` on ultra-tiny patches) along a straight
 * ore spine belt across `N / E / S / W`.
 */
function findScalableIronMiningArrayCandidates(
  engine: CapytorioFactoryEngine,
  oreTiles: readonly GridCoord[],
  reserved: ReadonlySet<string>,
  targetDrills: number,
  minDrills: number,
  maxCandidates: number
): ScalableIronMiningArrayCandidate[] {
  if (oreTiles.length === 0) return [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const sampleLim = Math.min(oreTiles.length, 200);
  for (let i = 0; i < sampleLim; i++) {
    const t = oreTiles[i];
    if (t.gx < minX) minX = t.gx;
    if (t.gx > maxX) maxX = t.gx;
    if (t.gz < minZ) minZ = t.gz;
    if (t.gz > maxZ) maxZ = t.gz;
  }

  const results: ScalableIronMiningArrayCandidate[] = [];
  const seenKeys = new Set<string>();

  const validateDrill = (
    gx: number,
    gz: number,
    dir: CapytorioDirection,
    side: 'left' | 'right',
    localReserved: ReadonlySet<string>
  ): { drill: IronMiningDrillPlan; matchTiles: number } | null => {
    if (!isRectAvailable(engine, localReserved, gx, gz, 3, 3)) return null;
    const match = evaluateDrillOreMatch(engine, gx, gz, 'iron_ore');
    if (!match.valid) return null;
    const eject = computeMachineFrontEjectTile(gx, gz, 3, 3, dir);
    return {
      drill: {
        gx,
        gz,
        dir,
        ejectTile: { gx: eject.targetGx, gz: eject.targetGz },
        side,
      },
      matchTiles: match.matchingTiles,
    };
  };

  // --- Tier 1: Symmetric 2x2 opposing drills facing a shared 1-tile Iron ore spine belt ---
  if (targetDrills >= 4) {
    // Vertical center ore belt at x = beltX, drills at [beltX-3..beltX-1] (East) and [beltX+1..beltX+3] (West)
    for (let beltX = minX - 1; beltX <= maxX + 1; beltX++) {
      for (let z0 = minZ - 2; z0 <= maxZ - 1; z0++) {
        const localRes = new Set(reserved);
        const l1 = validateDrill(beltX - 3, z0, 1, 'left', localRes);
        if (!l1) continue;
        reserveRect(localRes, l1.drill.gx, l1.drill.gz, 3, 3);

        const r1 = validateDrill(beltX + 1, z0, 3, 'right', localRes);
        if (!r1) continue;
        reserveRect(localRes, r1.drill.gx, r1.drill.gz, 3, 3);

        const l2 = validateDrill(beltX - 3, z0 + 3, 1, 'left', localRes);
        if (!l2) continue;
        reserveRect(localRes, l2.drill.gx, l2.drill.gz, 3, 3);

        const r2 = validateDrill(beltX + 1, z0 + 3, 3, 'right', localRes);
        if (!r2) continue;
        reserveRect(localRes, r2.drill.gx, r2.drill.gz, 3, 3);

        let spineOk = true;
        for (let z = z0 + 1; z <= z0 + 4; z++) {
          if (!isTileAvailable(engine, localRes, beltX, z)) {
            spineOk = false;
            break;
          }
        }
        if (!spineOk) continue;

        const matchSum = l1.matchTiles + r1.matchTiles + l2.matchTiles + r2.matchTiles;
        const centerDist = Math.hypot(beltX, z0 + 2.5);

        // Exit South (dir = 2): belt runs z0+1 .. z0+6 (tail open North at z0-1 for easy patch extension!)
        if (
          isTileAvailable(engine, localRes, beltX, z0 + 5) &&
          isTileAvailable(engine, localRes, beltX, z0 + 6)
        ) {
          const belt: GridCoord[] = [
            { gx: beltX, gz: z0 + 1 },
            { gx: beltX, gz: z0 + 2 },
            { gx: beltX, gz: z0 + 3 },
            { gx: beltX, gz: z0 + 4 },
            { gx: beltX, gz: z0 + 5 },
            { gx: beltX, gz: z0 + 6 },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(beltX, z0 + 6)?.resource !== 'iron_ore' ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(beltX - 2, z0 - 2)?.resource === 'iron_ore' ||
            sampleCapytorioBaseResource(beltX + 2, z0 - 2)?.resource === 'iron_ore'
              ? 14
              : 0;
          const k = `MV-S:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [l1.drill, r1.drill, l2.drill, r2.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 2,
              symmetric: true,
              score: 700 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
            });
          }
        }

        // Exit North (dir = 0): belt runs z0+4 .. z0-1 (tail open South at z0+6 for easy patch extension!)
        if (
          isTileAvailable(engine, localRes, beltX, z0) &&
          isTileAvailable(engine, localRes, beltX, z0 - 1)
        ) {
          const belt: GridCoord[] = [
            { gx: beltX, gz: z0 + 4 },
            { gx: beltX, gz: z0 + 3 },
            { gx: beltX, gz: z0 + 2 },
            { gx: beltX, gz: z0 + 1 },
            { gx: beltX, gz: z0 },
            { gx: beltX, gz: z0 - 1 },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(beltX, z0 - 1)?.resource !== 'iron_ore' ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(beltX - 2, z0 + 7)?.resource === 'iron_ore' ||
            sampleCapytorioBaseResource(beltX + 2, z0 + 7)?.resource === 'iron_ore'
              ? 14
              : 0;
          const k = `MV-N:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [l2.drill, r2.drill, l1.drill, r1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 0,
              symmetric: true,
              score: 700 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
            });
          }
        }
      }
    }

    // Horizontal center ore belt at z = beltZ, drills at [beltZ-3..beltZ-1] (South) and [beltZ+1..beltZ+3] (North)
    for (let beltZ = minZ - 1; beltZ <= maxZ + 1; beltZ++) {
      for (let x0 = minX - 2; x0 <= maxX - 1; x0++) {
        const localRes = new Set(reserved);
        const t1 = validateDrill(x0, beltZ - 3, 2, 'left', localRes);
        if (!t1) continue;
        reserveRect(localRes, t1.drill.gx, t1.drill.gz, 3, 3);

        const b1 = validateDrill(x0, beltZ + 1, 0, 'right', localRes);
        if (!b1) continue;
        reserveRect(localRes, b1.drill.gx, b1.drill.gz, 3, 3);

        const t2 = validateDrill(x0 + 3, beltZ - 3, 2, 'left', localRes);
        if (!t2) continue;
        reserveRect(localRes, t2.drill.gx, t2.drill.gz, 3, 3);

        const b2 = validateDrill(x0 + 3, beltZ + 1, 0, 'right', localRes);
        if (!b2) continue;
        reserveRect(localRes, b2.drill.gx, b2.drill.gz, 3, 3);

        let spineOk = true;
        for (let x = x0 + 1; x <= x0 + 4; x++) {
          if (!isTileAvailable(engine, localRes, x, beltZ)) {
            spineOk = false;
            break;
          }
        }
        if (!spineOk) continue;

        const matchSum = t1.matchTiles + b1.matchTiles + t2.matchTiles + b2.matchTiles;
        const centerDist = Math.hypot(x0 + 2.5, beltZ);

        // Exit East (dir = 1)
        if (
          isTileAvailable(engine, localRes, x0 + 5, beltZ) &&
          isTileAvailable(engine, localRes, x0 + 6, beltZ)
        ) {
          const belt: GridCoord[] = [
            { gx: x0 + 1, gz: beltZ },
            { gx: x0 + 2, gz: beltZ },
            { gx: x0 + 3, gz: beltZ },
            { gx: x0 + 4, gz: beltZ },
            { gx: x0 + 5, gz: beltZ },
            { gx: x0 + 6, gz: beltZ },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(x0 + 6, beltZ)?.resource !== 'iron_ore' ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(x0 - 2, beltZ - 2)?.resource === 'iron_ore' ||
            sampleCapytorioBaseResource(x0 - 2, beltZ + 2)?.resource === 'iron_ore'
              ? 14
              : 0;
          const k = `MH-E:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [t1.drill, b1.drill, t2.drill, b2.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 1,
              symmetric: true,
              score: 700 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
            });
          }
        }

        // Exit West (dir = 3)
        if (
          isTileAvailable(engine, localRes, x0, beltZ) &&
          isTileAvailable(engine, localRes, x0 - 1, beltZ)
        ) {
          const belt: GridCoord[] = [
            { gx: x0 + 4, gz: beltZ },
            { gx: x0 + 3, gz: beltZ },
            { gx: x0 + 2, gz: beltZ },
            { gx: x0 + 1, gz: beltZ },
            { gx: x0, gz: beltZ },
            { gx: x0 - 1, gz: beltZ },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(x0 - 1, beltZ)?.resource !== 'iron_ore' ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(x0 + 7, beltZ - 2)?.resource === 'iron_ore' ||
            sampleCapytorioBaseResource(x0 + 7, beltZ + 2)?.resource === 'iron_ore'
              ? 14
              : 0;
          const k = `MH-W:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [t2.drill, b2.drill, t1.drill, b1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 3,
              symmetric: true,
              score: 700 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
            });
          }
        }
      }
    }
  }

  // --- Tier 2: Adaptive line-packed drills along straight N/E/S/W Iron ore belts (fallback for small/narrow patches) ---
  if (results.length < 8) {
    for (let beltX = minX - 2; beltX <= maxX + 2; beltX++) {
      const localRes = new Set(reserved);
      const picked: Array<{ drill: IronMiningDrillPlan; z: number; matchTiles: number }> = [];
      let lastLeftZ = -999999;
      let lastRightZ = -999999;

      for (let z = minZ - 1; z <= maxZ + 1 && picked.length < targetDrills; z++) {
        if (!isTileAvailable(engine, localRes, beltX, z)) continue;
        if (z - lastLeftZ >= 3 && picked.length < targetDrills) {
          const left = validateDrill(beltX - 3, z - 1, 1, 'left', localRes);
          if (left) {
            reserveRect(localRes, left.drill.gx, left.drill.gz, 3, 3);
            picked.push({ drill: left.drill, z, matchTiles: left.matchTiles });
            lastLeftZ = z;
          }
        }
        if (z - lastRightZ >= 3 && picked.length < targetDrills) {
          const right = validateDrill(beltX + 1, z - 1, 3, 'right', localRes);
          if (right) {
            reserveRect(localRes, right.drill.gx, right.drill.gz, 3, 3);
            picked.push({ drill: right.drill, z, matchTiles: right.matchTiles });
            lastRightZ = z;
          }
        }
      }

      if (picked.length >= minDrills) {
        const zStart = picked[0].z;
        const zEnd = picked[picked.length - 1].z;
        let spanOk = true;
        for (let z = zStart; z <= zEnd; z++) {
          if (!isTileAvailable(engine, localRes, beltX, z)) {
            spanOk = false;
            break;
          }
        }
        if (spanOk) {
          const matchSum = picked.reduce((s, p) => s + p.matchTiles, 0);
          const centerDist = Math.hypot(beltX, (zStart + zEnd) * 0.5);
          const baseScore = picked.length * 130 + matchSum * 8 - (zEnd - zStart) * 3 - centerDist;

          if (isTileAvailable(engine, localRes, beltX, zEnd + 1)) {
            const belt: GridCoord[] = [];
            for (let z = zStart; z <= zEnd + 1; z++) belt.push({ gx: beltX, gz: z });
            results.push({
              drills: picked.map((p) => p.drill),
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 2,
              symmetric: false,
              score: baseScore,
            });
          }
          if (isTileAvailable(engine, localRes, beltX, zStart - 1)) {
            const belt: GridCoord[] = [];
            for (let z = zEnd; z >= zStart - 1; z--) belt.push({ gx: beltX, gz: z });
            results.push({
              drills: [...picked].reverse().map((p) => p.drill),
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 0,
              symmetric: false,
              score: baseScore,
            });
          }
        }
      }
    }

    for (let beltZ = minZ - 2; beltZ <= maxZ + 2; beltZ++) {
      const localRes = new Set(reserved);
      const picked: Array<{ drill: IronMiningDrillPlan; x: number; matchTiles: number }> = [];
      let lastTopX = -999999;
      let lastBotX = -999999;

      for (let x = minX - 1; x <= maxX + 1 && picked.length < targetDrills; x++) {
        if (!isTileAvailable(engine, localRes, x, beltZ)) continue;
        if (x - lastTopX >= 3 && picked.length < targetDrills) {
          const top = validateDrill(x - 1, beltZ - 3, 2, 'left', localRes);
          if (top) {
            reserveRect(localRes, top.drill.gx, top.drill.gz, 3, 3);
            picked.push({ drill: top.drill, x, matchTiles: top.matchTiles });
            lastTopX = x;
          }
        }
        if (x - lastBotX >= 3 && picked.length < targetDrills) {
          const bot = validateDrill(x - 1, beltZ + 1, 0, 'right', localRes);
          if (bot) {
            reserveRect(localRes, bot.drill.gx, bot.drill.gz, 3, 3);
            picked.push({ drill: bot.drill, x, matchTiles: bot.matchTiles });
            lastBotX = x;
          }
        }
      }

      if (picked.length >= minDrills) {
        const xStart = picked[0].x;
        const xEnd = picked[picked.length - 1].x;
        let spanOk = true;
        for (let x = xStart; x <= xEnd; x++) {
          if (!isTileAvailable(engine, localRes, x, beltZ)) {
            spanOk = false;
            break;
          }
        }
        if (spanOk) {
          const matchSum = picked.reduce((s, p) => s + p.matchTiles, 0);
          const centerDist = Math.hypot((xStart + xEnd) * 0.5, beltZ);
          const baseScore = picked.length * 130 + matchSum * 8 - (xEnd - xStart) * 3 - centerDist;

          if (isTileAvailable(engine, localRes, xEnd + 1, beltZ)) {
            const belt: GridCoord[] = [];
            for (let x = xStart; x <= xEnd + 1; x++) belt.push({ gx: x, gz: beltZ });
            results.push({
              drills: picked.map((p) => p.drill),
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 1,
              symmetric: false,
              score: baseScore,
            });
          }
          if (isTileAvailable(engine, localRes, xStart - 1, beltZ)) {
            const belt: GridCoord[] = [];
            for (let x = xEnd; x >= xStart - 1; x--) belt.push({ gx: x, gz: beltZ });
            results.push({
              drills: [...picked].reverse().map((p) => p.drill),
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 3,
              symmetric: false,
              score: baseScore,
            });
          }
        }
      }
    }
  }

  results.sort((a, b) => b.score - a.score);

  const diverse: ScalableIronMiningArrayCandidate[] = [];
  const dirCounts = [0, 0, 0, 0];
  const quota = Math.max(3, Math.floor(maxCandidates / 4));
  const used = new Set<number>();

  for (let i = 0; i < results.length && diverse.length < maxCandidates; i++) {
    const r = results[i];
    if (dirCounts[r.beltDir] >= quota) continue;
    dirCounts[r.beltDir]++;
    used.add(i);
    diverse.push(r);
  }
  for (let i = 0; i < results.length && diverse.length < maxCandidates; i++) {
    if (used.has(i)) continue;
    diverse.push(results[i]);
  }
  return diverse;
}

/**
 * Instantiates a canonical off-patch scalable Electric smelting column transformed by `sym`.
 *
 * - `double_row` (`13 x 10`, 4 Electric furnaces): Intake belt `(6, 0)` -> Splitter `(5..6, 1)` ->
 *   two parallel outer Iron ore belts (`lx=0` and `lx=12`) -> 4 input Inserters -> 2 opposing rows
 *   of 2 Electric furnaces (`lx=2..4` and `lx=8..10`) -> 4 output Inserters -> balanced dual-lane
 *   center Iron plate belt (`lx=6`, exiting at `(6, 9)`).
 * - `single_row` (`7 x (N*3+1)`, `N=4` or `2` Electric furnaces): Compact fallback for cramped/island
 *   terrain with 1 straight ore input belt (`lx=0`) -> `N` input Inserters -> `N` Electric furnaces ->
 *   `N` output Inserters -> 1 straight plate output belt (`lx=6`).
 */
function buildOffPatchIronSmelterTemplate(
  sym: HubSymmetryTransform,
  layout: 'double_row' | 'single_row',
  furnaceCount: number,
  oreOverlap: number
): OffPatchIronSmelterArrayPlan {
  const flowDir = transformHubDir(2, sym.rot, sym.mirrorX);

  if (layout === 'double_row') {
    const intakeTile = transformHubPoint(sym, 6, 0);
    const splitter = transformHubMachine(
      sym,
      'splitter',
      5,
      1,
      2,
      'Placing Iron smelter ore intake Splitter',
      undefined,
      undefined,
      'Splitting the incoming Iron ore belt evenly onto two outer lanes feeds both rows of our off-patch smelting stack at once.'
    );
    const westOrePts: Array<[number, number]> = [
      [5, 2],
      [4, 2],
      [3, 2],
      [2, 2],
      [1, 2],
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
      [0, 6],
      [0, 7],
      [0, 8],
    ];
    const eastOrePts: Array<[number, number]> = [
      [6, 2],
      [7, 2],
      [8, 2],
      [9, 2],
      [10, 2],
      [11, 2],
      [12, 2],
      [12, 3],
      [12, 4],
      [12, 5],
      [12, 6],
      [12, 7],
      [12, 8],
    ];
    const oreBelts: OffPatchIronSmelterOreBeltPlan[] = [
      {
        label: 'Laying left Iron ore smelter input belt',
        thought:
          'Running the outer Iron ore belt down the left side keeps its far end open so you can extend the smelting column whenever you add more miners.',
        path: buildStraightTransformedBelt(sym, westOrePts),
        finalDir: flowDir,
      },
      {
        label: 'Laying right Iron ore smelter input belt',
        thought:
          'Mirroring a matching Iron ore belt down the right side turns this into a classic Factorio double-sided smelting stack.',
        path: buildStraightTransformedBelt(sym, eastOrePts),
        finalDir: flowDir,
      },
    ];

    const stationDefs: Array<{
      inPos: [number, number];
      inDir: CapytorioDirection;
      furnPos: [number, number];
      furnDir: CapytorioDirection;
      outPos: [number, number];
      outDir: CapytorioDirection;
      sideLabel: string;
    }> = [
      {
        inPos: [1, 4],
        inDir: 1,
        furnPos: [2, 3],
        furnDir: 1,
        outPos: [5, 4],
        outDir: 1,
        sideLabel: 'left row',
      },
      {
        inPos: [11, 4],
        inDir: 3,
        furnPos: [8, 3],
        furnDir: 3,
        outPos: [7, 4],
        outDir: 3,
        sideLabel: 'right row',
      },
      {
        inPos: [1, 7],
        inDir: 1,
        furnPos: [2, 6],
        furnDir: 1,
        outPos: [5, 7],
        outDir: 1,
        sideLabel: 'left row',
      },
      {
        inPos: [11, 7],
        inDir: 3,
        furnPos: [8, 6],
        furnDir: 3,
        outPos: [7, 7],
        outDir: 3,
        sideLabel: 'right row',
      },
    ];

    const inputInserters: PlannedMachineBuild[] = [];
    const furnaces: PlannedMachineBuild[] = [];
    const outputInserters: PlannedMachineBuild[] = [];

    for (let i = 0; i < stationDefs.length; i++) {
      const st = stationDefs[i];
      const num = i + 1;
      inputInserters.push(
        transformHubMachine(
          sym,
          'inserter',
          st.inPos[0],
          st.inPos[1],
          st.inDir,
          `Placing Iron ore input Inserter #${num}`,
          undefined,
          undefined,
          i === 0
            ? 'Instead of direct insertion on the ore patch, this input Inserter feeds raw Iron ore from our outer belt into Electric furnace #1—leaving room for electric poles right beside it.'
            : `Repeating the same outer-belt input Inserter for furnace #${num} keeps the ${st.sideLabel} modular and easy to extend.`
        )
      );
      furnaces.push(
        transformHubMachine(
          sym,
          'furnace',
          st.furnPos[0],
          st.furnPos[1],
          st.furnDir,
          `Placing off-patch Iron Electric furnace #${num}`,
          undefined,
          undefined,
          i === 0
            ? 'Building Electric furnaces OFF the Iron ore patch leaves 100% of the ore patch free for more miners and gives us clean open ground for a scalable smelting column.'
            : i === 1
              ? 'Placing Electric furnace #2 across the center aisle mirrors the first furnace so both sides load the same central Iron plate belt.'
              : `Adding Electric furnace #${num} down the smelting column shows how easy it is to keep extending this stack as your mining drills grow.`
        )
      );
      outputInserters.push(
        transformHubMachine(
          sym,
          'inserter',
          st.outPos[0],
          st.outPos[1],
          st.outDir,
          `Placing Iron plate output Inserter #${num}`,
          undefined,
          undefined,
          i === 0
            ? 'This output Inserter lifts freshly smelted Iron plates onto the shared center plate belt.'
            : i === 1
              ? 'Because this inserter drops from the opposite side, left furnaces fill one lane of the center belt and right furnaces fill the other lane!'
              : `Unloads finished Iron plates from furnace #${num} straight onto the shared center Iron plate belt.`
        )
      );
    }

    const plateBelt = buildStraightTransformedBelt(sym, [
      [6, 4],
      [6, 5],
      [6, 6],
      [6, 7],
      [6, 8],
      [6, 9],
    ]);

    return {
      layout: 'double_row',
      originGx: sym.originGx,
      originGz: sym.originGz,
      boxW: sym.boxW,
      boxH: sym.boxH,
      flowDir,
      oreOverlap,
      intakeTile,
      intakeDir: flowDir,
      splitter,
      oreBelts,
      inputInserters,
      furnaces,
      outputInserters,
      plateBelt,
      exitTile: plateBelt[plateBelt.length - 1],
      plateDir: flowDir,
    };
  }

  // Compact extendable single-row off-patch smelting line (`7 x (furnaceCount * 3 + 1)`)
  const intakeTile = transformHubPoint(sym, 0, 0);
  const orePts: Array<[number, number]> = [];
  for (let z = 1; z <= furnaceCount * 3 - 1; z++) {
    orePts.push([0, z]);
  }
  const oreBelts: OffPatchIronSmelterOreBeltPlan[] = [
    {
      label: 'Laying off-patch Iron ore smelter input belt',
      thought:
        'A straight Iron ore input belt runs along the off-patch smelting row with its far end open so you can extend the line and add more Electric furnaces anytime.',
      path: buildStraightTransformedBelt(sym, orePts),
      finalDir: flowDir,
    },
  ];
  const inputInserters: PlannedMachineBuild[] = [];
  const furnaces: PlannedMachineBuild[] = [];
  const outputInserters: PlannedMachineBuild[] = [];
  for (let i = 0; i < furnaceCount; i++) {
    const num = i + 1;
    const zBase = i * 3;
    inputInserters.push(
      transformHubMachine(
        sym,
        'inserter',
        1,
        zBase + 1,
        1,
        `Placing Iron ore input Inserter #${num}`,
        undefined,
        undefined,
        i === 0
          ? 'Loads raw Iron ore from the input belt into Electric furnace #1—no direct insertion on the ore patch, keeping mining and smelting cleanly separated.'
          : `Feeds Iron ore from the shared input belt into Electric furnace #${num} along the extendable smelting row.`
      )
    );
    furnaces.push(
      transformHubMachine(
        sym,
        'furnace',
        2,
        zBase,
        1,
        `Placing off-patch Iron Electric furnace #${num}`,
        undefined,
        undefined,
        i === 0
          ? 'Placing Electric furnaces on clear dry ground OFF the Iron patch leaves the entire ore patch open so you can scale up miners freely.'
          : `Repeating Electric furnace #${num} in a clean straight line lets you extend both parallel belts and stamp more furnaces anytime.`
      )
    );
    outputInserters.push(
      transformHubMachine(
        sym,
        'inserter',
        5,
        zBase + 1,
        1,
        `Placing Iron plate output Inserter #${num}`,
        undefined,
        undefined,
        i === 0
          ? 'Swings smelted Iron plates onto the parallel output belt heading toward our pickup chest and Starter Hub.'
          : `Drops finished Iron plates from furnace #${num} onto the shared output belt.`
      )
    );
  }
  const platePts: Array<[number, number]> = [];
  for (let z = 1; z <= furnaceCount * 3; z++) {
    platePts.push([6, z]);
  }
  const plateBelt = buildStraightTransformedBelt(sym, platePts);

  return {
    layout: 'single_row',
    originGx: sym.originGx,
    originGz: sym.originGz,
    boxW: sym.boxW,
    boxH: sym.boxH,
    flowDir,
    oreOverlap,
    intakeTile,
    intakeDir: flowDir,
    oreBelts,
    inputInserters,
    furnaces,
    outputInserters,
    plateBelt,
    exitTile: plateBelt[plateBelt.length - 1],
    plateDir: flowDir,
  };
}

/**
 * Searches clear dry ground OFF the Iron ore patch for a separate scalable Electric smelting array.
 * Strictly forbids placing any Iron Electric furnace tile on `iron_ore`, strongly prefers `0` ore
 * overlap across the entire smelting footprint, and prefers the classic 2-sided `13 x 10` double-row
 * smelting column with automatic compact `7 x 13` / `7 x 7` single-row fallbacks for tight terrain.
 */
function findOffPatchIronSmeltingArrayCandidates(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  miningAnchor: GridCoord,
  hubHint: GridCoord,
  maxCandidates: number
): OffPatchIronSmelterArrayPlan[] {
  const candidates: Array<{ plan: OffPatchIronSmelterArrayPlan; score: number }> = [];
  const seenBuckets = new Set<string>();

  const midAnchor: GridCoord = {
    gx: Math.round((miningAnchor.gx + hubHint.gx) * 0.5),
    gz: Math.round((miningAnchor.gz + hubHint.gz) * 0.5),
  };
  const searchCenters: GridCoord[] = [miningAnchor, midAnchor, { gx: 0, gz: 0 }];

  const isFurnaceOffIronOre = (
    sym: HubSymmetryTransform,
    furnaceCoords: ReadonlyArray<[number, number]>
  ): boolean => {
    for (let i = 0; i < furnaceCoords.length; i++) {
      const a = transformHubPoint(sym, furnaceCoords[i][0], furnaceCoords[i][1]);
      const b = transformHubPoint(sym, furnaceCoords[i][0] + 2, furnaceCoords[i][1] + 2);
      const minGx = Math.min(a.gx, b.gx);
      const minGz = Math.min(a.gz, b.gz);
      for (let dx = 0; dx < 3; dx++) {
        for (let dz = 0; dz < 3; dz++) {
          const tx = minGx + dx;
          const tz = minGz + dz;
          if (sampleCapytorioBaseResource(tx, tz)?.resource === 'iron_ore') return false;
          if (engine.getResourceAt(tx, tz)?.resource === 'iron_ore') return false;
        }
      }
    }
    return true;
  };

  const evaluateTemplateSpec = (
    layout: 'double_row' | 'single_row',
    canonW: number,
    canonH: number,
    furnaceCount: number,
    furnaceLocalOrigins: ReadonlyArray<[number, number]>,
    intakeLocal: [number, number],
    exitLocal: [number, number],
    allowMirror: boolean,
    layoutBonus: number
  ): void => {
    const mirrorValues = allowMirror ? [false, true] : [false];

    for (let ci = 0; ci < searchCenters.length; ci++) {
      const center = searchCenters[ci];
      const maxR = ci === 0 ? 42 : 34;

      for (let r = 0; r <= maxR; r += r < 14 ? 2 : 3) {
        const step = r <= 12 ? 2 : 3;
        for (let ox = -r; ox <= r; ox += step) {
          for (let oz = -r; oz <= r; oz += step) {
            if (r > 0 && Math.max(Math.abs(ox), Math.abs(oz)) < r - step + 1) continue;

            for (let rot = 0; rot < 4; rot++) {
              const dirRot = rot as CapytorioDirection;
              for (let mi = 0; mi < mirrorValues.length; mi++) {
                const mirrorX = mirrorValues[mi];
                const oddRot = dirRot === 1 || dirRot === 3;
                const boxW = oddRot ? canonH : canonW;
                const boxH = oddRot ? canonW : canonH;
                const gx = center.gx + ox - Math.floor(boxW * 0.5);
                const gz = center.gz + oz - Math.floor(boxH * 0.5);

                const bucketKey = `${layout}:${furnaceCount}:${dirRot}:${mirrorX ? 1 : 0}:${Math.floor(gx / 3)},${Math.floor(gz / 3)}`;
                if (seenBuckets.has(bucketKey)) continue;

                // Fast corner & center rejection before full footprint scan
                if (
                  !isTileAvailable(engine, reserved, gx, gz) ||
                  !isTileAvailable(engine, reserved, gx + boxW - 1, gz) ||
                  !isTileAvailable(engine, reserved, gx, gz + boxH - 1) ||
                  !isTileAvailable(engine, reserved, gx + boxW - 1, gz + boxH - 1) ||
                  !isTileAvailable(engine, reserved, gx + (boxW >> 1), gz + (boxH >> 1))
                ) {
                  continue;
                }
                if (!isRectAvailable(engine, reserved, gx, gz, boxW, boxH)) continue;

                const sym = createHubSymmetry(gx, gz, canonW, canonH, dirRot, mirrorX);
                if (!isFurnaceOffIronOre(sym, furnaceLocalOrigins)) continue;

                let ironOreTiles = 0;
                let anyOreTiles = 0;
                for (let dx = 0; dx < boxW; dx++) {
                  for (let dz = 0; dz < boxH; dz++) {
                    const baseRes = sampleCapytorioBaseResource(gx + dx, gz + dz);
                    if (baseRes !== null) {
                      anyOreTiles++;
                      if (baseRes.resource === 'iron_ore') ironOreTiles++;
                    }
                  }
                }

                seenBuckets.add(bucketKey);
                const intakePt = transformHubPoint(sym, intakeLocal[0], intakeLocal[1]);
                const exitPt = transformHubPoint(sym, exitLocal[0], exitLocal[1]);

                const distMining = Math.hypot(
                  intakePt.gx - miningAnchor.gx,
                  intakePt.gz - miningAnchor.gz
                );
                const distHub = Math.hypot(exitPt.gx - hubHint.gx, exitPt.gz - hubHint.gz);
                const distOrigin = Math.hypot(gx + boxW * 0.5, gz + boxH * 0.5);

                const score =
                  layoutBonus -
                  ironOreTiles * 220 -
                  anyOreTiles * 55 -
                  distMining * 2.2 -
                  distHub * 1.4 -
                  distOrigin * 0.25;

                candidates.push({
                  plan: buildOffPatchIronSmelterTemplate(sym, layout, furnaceCount, anyOreTiles),
                  score,
                });
              }
            }
          }
        }
      }
    }
  };

  // Tier 1: Classic Factorio 2-sided 4-furnace Electric smelting column (13 x 10)
  evaluateTemplateSpec(
    'double_row',
    13,
    10,
    4,
    [
      [2, 3],
      [8, 3],
      [2, 6],
      [8, 6],
    ],
    [6, 0],
    [6, 9],
    false,
    900
  );

  // Tier 2: Compact single-row 4-furnace extendable Electric smelting line (7 x 13)
  const hasCleanDoubleRow = candidates.some((c) => c.plan.layout === 'double_row' && c.plan.oreOverlap === 0);
  if (!hasCleanDoubleRow || candidates.length < 16) {
    evaluateTemplateSpec(
      'single_row',
      7,
      13,
      4,
      [
        [2, 0],
        [2, 3],
        [2, 6],
        [2, 9],
      ],
      [0, 0],
      [6, 12],
      true,
      620
    );
  }

  // Tier 3: Ultra-compact single-row 2-furnace fallback (7 x 7) for severely cramped/watery island seeds
  if (candidates.length < 8) {
    evaluateTemplateSpec(
      'single_row',
      7,
      7,
      2,
      [
        [2, 0],
        [2, 3],
      ],
      [0, 0],
      [6, 6],
      true,
      420
    );
  }

  candidates.sort((a, b) => b.score - a.score);

  // Preserve orientation diversity across all 4 flow directions
  const diverse: OffPatchIronSmelterArrayPlan[] = [];
  const dirCounts = [0, 0, 0, 0];
  const quota = Math.max(4, Math.floor(maxCandidates / 4));
  const used = new Set<number>();

  for (let i = 0; i < candidates.length && diverse.length < maxCandidates; i++) {
    const c = candidates[i];
    if (dirCounts[c.plan.flowDir] >= quota) continue;
    dirCounts[c.plan.flowDir]++;
    used.add(i);
    diverse.push(c.plan);
  }
  for (let i = 0; i < candidates.length && diverse.length < maxCandidates; i++) {
    if (used.has(i)) continue;
    diverse.push(candidates[i].plan);
  }
  return diverse;
}

interface AStarNode {
  gx: number;
  gz: number;
  dir: number; // -1 at start, 0..3 otherwise
  g: number;
  f: number;
  parent: AStarNode | null;
  tunnelFrom?: PlannedTunnelPair;
}

function isTileOnAncestorChain(node: AStarNode | null, gx: number, gz: number): boolean {
  let cur: AStarNode | null = node;
  while (cur) {
    if (cur.gx === gx && cur.gz === gz) return true;
    const tf = cur.tunnelFrom;
    if (tf && tf.exit.gx === gx && tf.exit.gz === gz) return true;
    cur = cur.parent;
  }
  return false;
}

function hasSameDirAncestorTunnelHood(
  node: AStarNode | null,
  gx: number,
  gz: number,
  dir: number
): boolean {
  let cur: AStarNode | null = node;
  while (cur) {
    const tf = cur.tunnelFrom;
    if (
      tf &&
      tf.dir === dir &&
      ((tf.entry.gx === gx && tf.entry.gz === gz) ||
        (tf.exit.gx === gx && tf.exit.gz === gz))
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function heapPush(heap: AStarNode[], node: AStarNode): void {
  heap.push(node);
  let idx = heap.length - 1;
  while (idx > 0) {
    const parent = (idx - 1) >> 1;
    if (heap[parent].f <= heap[idx].f) break;
    const tmp = heap[parent];
    heap[parent] = heap[idx];
    heap[idx] = tmp;
    idx = parent;
  }
}

function heapPop(heap: AStarNode[]): AStarNode {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let idx = 0;
    const len = heap.length;
    while (true) {
      const left = (idx << 1) + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < len && heap[left].f < heap[smallest].f) smallest = left;
      if (right < len && heap[right].f < heap[smallest].f) smallest = right;
      if (smallest === idx) break;
      const tmp = heap[idx];
      heap[idx] = heap[smallest];
      heap[smallest] = tmp;
      idx = smallest;
    }
  }
  return top;
}

function isSurfaceTileClearForBelt(
  engine: CapytorioFactoryEngine,
  blocked: ReadonlySet<string>,
  gx: number,
  gz: number
): boolean {
  const k = tileKey(gx, gz);
  if (blocked.has(k)) return false;
  if (isLandingPadApron(gx, gz)) return false;
  if (!isDryTile(gx, gz)) return false;
  if (engine.getMachineAt(gx, gz)) return false;
  return true;
}

/**
 * Deterministic binary-heap A* orthogonal belt router with Underground belt (`underground_belt`) support!
 * Automatically weaves Underground belt pairs (spanning 1..4 skipped tiles) cleanly under
 * narrow 1-4 tile water channels or existing perpendicular belts whenever a clean surface path
 * is blocked or significantly longer.
 */
export function routeBeltWithTunnels(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blocked: ReadonlySet<string>,
  allowTunnels: boolean = true,
  maxExpansions: number = 44000
): BeltRouteWithTunnelsResult | null {
  if (start.gx === goal.gx && start.gz === goal.gz) {
    return { path: [{ gx: start.gx, gz: start.gz }], tunnels: [] };
  }

  const minGx = Math.min(start.gx, goal.gx) - 48;
  const maxGx = Math.max(start.gx, goal.gx) + 48;
  const minGz = Math.min(start.gz, goal.gz) - 48;
  const maxGz = Math.max(start.gz, goal.gz) + 48;
  const spanX = maxGx - minGx + 1;
  const spanZ = maxGz - minGz + 1;
  const totalCells = spanX * spanZ;

  // Flat typed arrays eliminate per-step string tileKey allocations & Map hashing inside A*,
  // while indexing 5 directional states per cell (dir in -1..3 -> offset dir + 1) so
  // directional (gx, gz, dir) turn/tunnel entries never prune better-aligned arrivals.
  const bestG = new Float64Array(totalCells * 5);
  bestG.fill(Infinity);
  // 0 = uncomputed, 1 = clear, 2 = blocked
  const clearCache = new Int8Array(totalCells);

  const cellIdx = (gx: number, gz: number): number => (gz - minGz) * spanX + (gx - minGx);
  const stateIdx = (idx: number, dir: number): number => idx * 5 + (dir + 1);
  const isClearCached = (gx: number, gz: number, idx: number): boolean => {
    const cached = clearCache[idx];
    if (cached !== 0) return cached === 1;
    const ok = isSurfaceTileClearForBelt(engine, blocked, gx, gz);
    clearCache[idx] = ok ? 1 : 2;
    return ok;
  };

  const startIdx = cellIdx(start.gx, start.gz);
  const goalIdx = cellIdx(goal.gx, goal.gz);

  const open: AStarNode[] = [];
  heapPush(open, {
    gx: start.gx,
    gz: start.gz,
    dir: -1,
    g: 0,
    f: Math.abs(goal.gx - start.gx) + Math.abs(goal.gz - start.gz),
    parent: null,
  });
  bestG[stateIdx(startIdx, -1)] = 0;

  let expansions = 0;
  while (open.length > 0 && expansions < maxExpansions) {
    const cur = heapPop(open);
    const curIdx = cellIdx(cur.gx, cur.gz);
    if (cur.g > bestG[stateIdx(curIdx, cur.dir)] + 1e-6) continue;
    expansions++;

    if (curIdx === goalIdx) {
      const reversedNodes: AStarNode[] = [];
      let n: AStarNode | null = cur;
      while (n) {
        reversedNodes.push(n);
        n = n.parent;
      }
      reversedNodes.reverse();

      const path: GridCoord[] = [];
      const tunnels: PlannedTunnelPair[] = [];
      for (let i = 0; i < reversedNodes.length; i++) {
        const node = reversedNodes[i];
        if (node.tunnelFrom) {
          // `path` already ends at `node.tunnelFrom.entry`; append `exit`, then `afterExit` (`node`)
          tunnels.push(node.tunnelFrom);
          path.push({ gx: node.tunnelFrom.exit.gx, gz: node.tunnelFrom.exit.gz });
        }
        path.push({ gx: node.gx, gz: node.gz });
      }
      return { path, tunnels };
    }

    for (let d = 0; d < 4; d++) {
      // Never allow a 180-degree U-turn back onto the predecessor tile (especially reversing from
      // a tunnel's `afterExit` straight back into its own `exit` hood, which halts the belt!).
      if (cur.dir !== -1 && d === ((cur.dir + 2) & 3)) continue;

      const dx = CAPYTORIO_DIR_DX[d];
      const dz = CAPYTORIO_DIR_DZ[d];
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;
      const nIdx = cellIdx(nx, nz);

      // 1. Standard surface step
      const canSurface = nIdx === goalIdx || isClearCached(nx, nz, nIdx);
      if (canSurface) {
        if (!isTileOnAncestorChain(cur, nx, nz)) {
          const turnCost = cur.dir !== -1 && cur.dir !== d ? 0.35 : 0;
          const ng = cur.g + 1 + turnCost;
          const nState = stateIdx(nIdx, d);
          if (ng < bestG[nState] - 1e-6) {
            bestG[nState] = ng;
            const h = Math.abs(goal.gx - nx) + Math.abs(goal.gz - nz);
            heapPush(open, { gx: nx, gz: nz, dir: d, g: ng, f: ng + h, parent: cur });
          }
        }
      }

      // 2. Underground belt jump over 1..4 blocked/water tiles (entry at `cur`, exit at `cur + (gap+1)*dir`,
      //    surface continuation at `afterExit = cur + (gap+2)*dir`).
      //    Never place a tunnel entry directly on `start` or immediately on `afterExit` of a prior tunnel
      //    (keeps start belts & tunnel pairing 100% unambiguous).
      if (
        allowTunnels &&
        cur.parent !== null &&
        !cur.tunnelFrom &&
        !canSurface
      ) {
        for (let gap = 1; gap <= 4; gap++) {
          let spanValid = true;
          let hasObstacle = false;
          for (let step = 1; step <= gap; step++) {
            const sx = cur.gx + dx * step;
            const sz = cur.gz + dz * step;
            if ((sx === goal.gx && sz === goal.gz) || isLandingPadCenter(sx, sz)) {
              spanValid = false;
              break;
            }
            const existing = engine.getMachineAt(sx, sz);
            // Never tunnel across another tunnel facing the same direction (would steal pairing)
            if (
              (existing && existing.type === 'tunnel' && existing.dir === d) ||
              hasSameDirAncestorTunnelHood(cur, sx, sz, d)
            ) {
              spanValid = false;
              break;
            }
            const inBounds = sx >= minGx && sx <= maxGx && sz >= minGz && sz <= maxGz;
            const clear = inBounds
              ? isClearCached(sx, sz, cellIdx(sx, sz))
              : isSurfaceTileClearForBelt(engine, blocked, sx, sz);
            if (!clear) {
              hasObstacle = true;
            }
          }
          if (!spanValid || !hasObstacle) continue;

          const exitGx = cur.gx + dx * (gap + 1);
          const exitGz = cur.gz + dz * (gap + 1);
          const afterGx = cur.gx + dx * (gap + 2);
          const afterGz = cur.gz + dz * (gap + 2);
          if (
            exitGx < minGx ||
            exitGx > maxGx ||
            exitGz < minGz ||
            exitGz > maxGz ||
            afterGx < minGx ||
            afterGx > maxGx ||
            afterGz < minGz ||
            afterGz > maxGz
          ) {
            continue;
          }

          // Exit hood must sit on a clean dry tile (never on goal itself because tunnel teleports past exit)
          const exitIdx = cellIdx(exitGx, exitGz);
          if (exitIdx === goalIdx || !isClearCached(exitGx, exitGz, exitIdx)) continue;
          const afterIdx = cellIdx(afterGx, afterGz);
          if (afterIdx !== goalIdx && !isClearCached(afterGx, afterGz, afterIdx)) {
            continue;
          }
          // Never land tunnel exit or post-exit continuation on an ancestor tile or earlier tunnel exit
          if (
            isTileOnAncestorChain(cur, exitGx, exitGz) ||
            isTileOnAncestorChain(cur, afterGx, afterGz)
          ) {
            continue;
          }

          // Mild tunnel preference penalty (cheaper than huge detours, pricier than trivial 1-2 tile detours)
          const turnCost = cur.dir !== -1 && cur.dir !== d ? 0.5 : 0;
          const ng = cur.g + gap + 2 + 4.5 + turnCost;
          const afterState = stateIdx(afterIdx, d);
          if (ng >= bestG[afterState] - 1e-6) continue;
          bestG[afterState] = ng;

          const h = Math.abs(goal.gx - afterGx) + Math.abs(goal.gz - afterGz);
          heapPush(open, {
            gx: afterGx,
            gz: afterGz,
            dir: d,
            g: ng,
            f: ng + h,
            parent: cur,
            tunnelFrom: {
              entry: { gx: cur.gx, gz: cur.gz },
              exit: { gx: exitGx, gz: exitGz },
              dir: d as CapytorioDirection,
            },
          });
        }
      }
    }
  }

  return null;
}

/**
 * Backwards-compatible surface-only orthogonal belt router.
 */
export function routeOrthogonalBeltPath(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blocked: ReadonlySet<string>,
  maxExpansions: number = 44000
): GridCoord[] | null {
  const res = routeBeltWithTunnels(engine, start, goal, blocked, false, maxExpansions);
  return res ? res.path : null;
}

const HERO_DIR_DX = [0, 1, 0, -1, 1, 1, -1, -1] as const;
const HERO_DIR_DZ = [-1, 0, 1, 0, -1, 1, 1, -1] as const;
const HERO_DIR_COST = [
  1,
  1,
  1,
  1,
  Math.SQRT2,
  Math.SQRT2,
  Math.SQRT2,
  Math.SQRT2,
] as const;

export function isHeroWalkTileSolid(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number
): boolean {
  if (!isDryTile(gx, gz)) return true;
  if (isLandingPadCenter(gx, gz)) {
    return true;
  }
  const m = engine.getMachineAt(gx, gz);
  if (!m) return false;
  return isCapytorioMachineSolid(m.type, m.variantItemId);
}

/**
 * Checks whether a straight line-of-sight corridor between two grid coordinates
 * stays clear of water, solid factory machinery, and the parked UFO hull with
 * lateral body clearance matching the Capybara's physical collision radius.
 */
export function hasClearHeroLineOfSight(
  engine: CapytorioFactoryEngine,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  clearanceTiles: number = 0.42
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return true;

  const nx = -dz / dist;
  const nz = dx / dist;
  const steps = Math.max(2, Math.ceil(dist * 4));
  const checkRails = clearanceTiles > 0.05;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + dx * t;
    const pz = z0 + dz * t;
    const cgx = Math.round(px);
    const cgz = Math.round(pz);
    if (isHeroWalkTileSolid(engine, cgx, cgz)) {
      return false;
    }
    if (checkRails && i < steps) {
      const lx = Math.round(px + nx * clearanceTiles);
      const lz = Math.round(pz + nz * clearanceTiles);
      if ((lx !== cgx || lz !== cgz) && isHeroWalkTileSolid(engine, lx, lz)) {
        return false;
      }
      const rx = Math.round(px - nx * clearanceTiles);
      const rz = Math.round(pz - nz * clearanceTiles);
      if ((rx !== cgx || rz !== cgz) && isHeroWalkTileSolid(engine, rx, rz)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Finds the nearest dry, non-solid tile around `(originGx, originGz)`, preferring tiles
 * with open neighboring clearance so a wedged hero can cleanly step out of tight corners.
 */
export function findNearestWalkableHeroTile(
  engine: CapytorioFactoryEngine,
  originGx: number,
  originGz: number,
  preferredDx: number = 0,
  preferredDz: number = 0,
  maxRadius: number = 4
): GridCoord | null {
  let best: GridCoord | null = null;
  let bestScore = Infinity;
  const prefLen = Math.hypot(preferredDx, preferredDz);
  const pnx = prefLen > 1e-4 ? preferredDx / prefLen : 0;
  const pnz = prefLen > 1e-4 ? preferredDz / prefLen : 0;

  for (let r = 1; r <= maxRadius; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const gx = originGx + dx;
        const gz = originGz + dz;
        if (isHeroWalkTileSolid(engine, gx, gz)) continue;
        let solidNeighbors = 0;
        for (let d = 0; d < 4; d++) {
          if (isHeroWalkTileSolid(engine, gx + CAPYTORIO_DIR_DX[d], gz + CAPYTORIO_DIR_DZ[d])) {
            solidNeighbors++;
          }
        }
        const dist = Math.hypot(dx, dz);
        const alignBonus = prefLen > 1e-4 ? -0.45 * ((dx / dist) * pnx + (dz / dist) * pnz) : 0;
        const score = dist + solidNeighbors * 0.4 + alignBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { gx, gz };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * Computes an any-angle, obstacle-avoiding waypoint path for the autopilot Capybara using
 * 8-directional Octile A* (no corner-cutting, wall-clearance preference) followed by thick-ray
 * line-of-sight string-pulling so it walks directly toward destinations and curves cleanly
 * around water, the parked UFO hull, and placed solid buildings without getting stuck.
 */
export function routeWalkableHeroPath(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  arriveTileRadius: number = 1,
  maxExpansions: number = 6500
): GridCoord[] {
  const startEuclid = Math.hypot(goal.gx - start.gx, goal.gz - start.gz);
  const goalIsSolid = isHeroWalkTileSolid(engine, goal.gx, goal.gz);

  if (startEuclid <= arriveTileRadius && (!goalIsSolid || arriveTileRadius > 0)) {
    return goalIsSolid ? [{ gx: start.gx, gz: start.gz }] : [{ gx: goal.gx, gz: goal.gz }];
  }

  // Fast-path: walk in a single direct any-angle straight line whenever line-of-sight is clear
  if (
    !goalIsSolid &&
    hasClearHeroLineOfSight(engine, start.gx, start.gz, goal.gx, goal.gz, 0.42)
  ) {
    return [{ gx: goal.gx, gz: goal.gz }];
  }

  const minGx = Math.min(start.gx, goal.gx) - 36;
  const maxGx = Math.max(start.gx, goal.gx) + 36;
  const minGz = Math.min(start.gz, goal.gz) - 36;
  const maxGz = Math.max(start.gz, goal.gz) + 36;

  const open: AStarNode[] = [];
  heapPush(open, {
    gx: start.gx,
    gz: start.gz,
    dir: -1,
    g: 0,
    f: startEuclid,
    parent: null,
  });
  const bestG = new Map<string, number>();
  bestG.set(tileKey(start.gx, start.gz), 0);

  let bestReached: AStarNode = open[0];
  let bestReachedDist = startEuclid;
  let expansions = 0;
  const stopRadius = Math.max(0.5, arriveTileRadius);

  while (open.length > 0 && expansions < maxExpansions) {
    const cur = heapPop(open);
    expansions++;

    const distToGoal = Math.hypot(goal.gx - cur.gx, goal.gz - cur.gz);
    const curIsStart = cur.gx === start.gx && cur.gz === start.gz;
    if ((!curIsStart || !isHeroWalkTileSolid(engine, cur.gx, cur.gz)) && distToGoal < bestReachedDist) {
      bestReachedDist = distToGoal;
      bestReached = cur;
    }
    if (!curIsStart && distToGoal <= stopRadius && (!isHeroWalkTileSolid(engine, cur.gx, cur.gz) || (cur.gx === goal.gx && cur.gz === goal.gz))) {
      bestReached = cur;
      break;
    }

    for (let d = 0; d < 8; d++) {
      const stepDx = HERO_DIR_DX[d];
      const stepDz = HERO_DIR_DZ[d];
      const nx = cur.gx + stepDx;
      const nz = cur.gz + stepDz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;

      const isExactGoal = nx === goal.gx && nz === goal.gz;
      const targetSolid = isHeroWalkTileSolid(engine, nx, nz);
      if (targetSolid && !(isExactGoal && arriveTileRadius === 0 && !goalIsSolid)) continue;

      // Prevent diagonal corner-cutting across solid buildings, water edges, or the UFO hull
      if (d >= 4) {
        if (
          isHeroWalkTileSolid(engine, cur.gx + stepDx, cur.gz) ||
          isHeroWalkTileSolid(engine, cur.gx, cur.gz + stepDz)
        ) {
          continue;
        }
      }

      // Soft wall-clearance preference so the hero naturally gives obstacles comfortable room
      let clearancePenalty = 0;
      if (!isExactGoal) {
        for (let c = 0; c < 4; c++) {
          if (isHeroWalkTileSolid(engine, nx + CAPYTORIO_DIR_DX[c], nz + CAPYTORIO_DIR_DZ[c])) {
            clearancePenalty = 0.22;
            break;
          }
        }
      }

      const ng = cur.g + HERO_DIR_COST[d] + clearancePenalty;
      const nKey = tileKey(nx, nz);
      const prevBest = bestG.get(nKey);
      if (prevBest !== undefined && ng >= prevBest - 1e-6) continue;
      bestG.set(nKey, ng);

      const adx = Math.abs(goal.gx - nx);
      const adz = Math.abs(goal.gz - nz);
      const h = Math.max(adx, adz) + (Math.SQRT2 - 1) * Math.min(adx, adz);
      heapPush(open, { gx: nx, gz: nz, dir: d, g: ng, f: ng + h, parent: cur });
    }
  }

  const raw: GridCoord[] = [];
  let n: AStarNode | null = bestReached;
  while (n) {
    raw.push({ gx: n.gx, gz: n.gz });
    n = n.parent;
  }
  raw.reverse();
  if (raw.length <= 1) {
    if (goalIsSolid) {
      const safe = findNearestWalkableHeroTile(engine, start.gx, start.gz, goal.gx - start.gx, goal.gz - start.gz, 4);
      return safe ? [safe] : [{ gx: goal.gx, gz: goal.gz }];
    }
    return [{ gx: goal.gx, gz: goal.gz }];
  }

  // Thick-ray line-of-sight string-pulling: replace stair-steps with direct any-angle tangents
  const smoothed: GridCoord[] = [];
  let anchorIdx = 0;
  while (anchorIdx < raw.length - 1) {
    let nextIdx = anchorIdx + 1;
    const anchor = raw[anchorIdx];
    for (let j = raw.length - 1; j > anchorIdx + 1; j--) {
      if (hasClearHeroLineOfSight(engine, anchor.gx, anchor.gz, raw[j].gx, raw[j].gz, 0.42)) {
        nextIdx = j;
        break;
      }
    }
    smoothed.push(raw[nextIdx]);
    anchorIdx = nextIdx;
  }

  return smoothed.length > 0 ? smoothed : [raw[raw.length - 1]];
}

function findDryStandTileNear(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  preferredGx: number,
  preferredGz: number
): GridCoord {
  for (let r = 0; r <= 10; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const gx = preferredGx + dx;
        const gz = preferredGz + dz;
        if (isDryTile(gx, gz) && !reserved.has(tileKey(gx, gz)) && !engine.getMachineAt(gx, gz)) {
          return { gx, gz };
        }
      }
    }
  }
  return { gx: preferredGx, gz: preferredGz };
}

function reserveDirectSmelterArray(
  reserved: Set<string>,
  arr: DirectSmelterArrayCandidate
): void {
  for (let i = 0; i < arr.pairs.length; i++) {
    const p = arr.pairs[i];
    reserveRect(reserved, p.drillGx, p.drillGz, 3, 3);
    reserveRect(reserved, p.furnaceGx, p.furnaceGz, p.furnaceWidth ?? 3, p.furnaceHeight ?? 3);
  }
  for (let i = 0; i < arr.plateBelt.length; i++) {
    reserved.add(tileKey(arr.plateBelt[i].gx, arr.plateBelt[i].gz));
  }
}

function isDirectSmelterArrayAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  arr: DirectSmelterArrayCandidate
): boolean {
  for (let i = 0; i < arr.pairs.length; i++) {
    const p = arr.pairs[i];
    if (!p.adopted) {
      if (!isRectAvailable(engine, reserved, p.drillGx, p.drillGz, 3, 3)) return false;
      if (
        !isRectAvailable(
          engine,
          reserved,
          p.furnaceGx,
          p.furnaceGz,
          p.furnaceWidth ?? 3,
          p.furnaceHeight ?? 3
        )
      ) {
        return false;
      }
    }
  }
  for (let i = 0; i < arr.plateBelt.length; i++) {
    const pt = arr.plateBelt[i];
    const existing = engine.getMachineAt(pt.gx, pt.gz);
    if (reserved.has(tileKey(pt.gx, pt.gz))) return false;
    if (!isDryTile(pt.gx, pt.gz) || isLandingPadApron(pt.gx, pt.gz)) return false;
    if (existing && existing.type !== 'belt') return false;
  }
  return true;
}

function reserveIronMiningArray(
  reserved: Set<string>,
  arr: ScalableIronMiningArrayCandidate
): void {
  for (let i = 0; i < arr.drills.length; i++) {
    reserveRect(reserved, arr.drills[i].gx, arr.drills[i].gz, 3, 3);
  }
  for (let i = 0; i < arr.oreBelt.length; i++) {
    reserved.add(tileKey(arr.oreBelt[i].gx, arr.oreBelt[i].gz));
  }
}

function isIronMiningArrayAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  arr: ScalableIronMiningArrayCandidate
): boolean {
  for (let i = 0; i < arr.drills.length; i++) {
    if (!isRectAvailable(engine, reserved, arr.drills[i].gx, arr.drills[i].gz, 3, 3)) {
      return false;
    }
  }
  for (let i = 0; i < arr.oreBelt.length; i++) {
    const pt = arr.oreBelt[i];
    if (!isTileAvailable(engine, reserved, pt.gx, pt.gz)) return false;
  }
  return true;
}

function reserveOffPatchSmelterArray(
  reserved: Set<string>,
  arr: OffPatchIronSmelterArrayPlan
): void {
  reserveRect(reserved, arr.originGx, arr.originGz, arr.boxW, arr.boxH);
}

function isOffPatchSmelterArrayAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  arr: OffPatchIronSmelterArrayPlan
): boolean {
  return isRectAvailable(engine, reserved, arr.originGx, arr.originGz, arr.boxW, arr.boxH);
}

function concatBeltPaths(
  first: readonly GridCoord[],
  second: readonly GridCoord[]
): GridCoord[] {
  if (first.length === 0) return [...second];
  if (second.length === 0) return [...first];
  const lastFirst = first[first.length - 1];
  const firstSecond = second[0];
  if (lastFirst.gx === firstSecond.gx && lastFirst.gz === firstSecond.gz) {
    return [...first, ...second.slice(1)];
  }
  return [...first, ...second];
}

function buildStraightTransformedBelt(
  t: HubSymmetryTransform,
  points: ReadonlyArray<[number, number]>
): GridCoord[] {
  const out: GridCoord[] = [];
  for (let i = 0; i < points.length; i++) {
    out.push(transformHubPoint(t, points[i][0], points[i][1]));
  }
  return out;
}

interface HubSiteCandidate {
  sym: HubSymmetryTransform;
  oreOverlap: number;
  priority: number;
}

function searchBoxSymmetrySites(
  engine: CapytorioFactoryEngine,
  baseReserved: ReadonlySet<string>,
  canonW: number,
  canonH: number,
  ironIntakeCanon: [number, number],
  copperIntakeCanon: [number, number],
  ironAnchor: GridCoord,
  copperAnchor: GridCoord,
  centers: readonly GridCoord[]
): HubSiteCandidate[] {
  const candidates: HubSiteCandidate[] = [];
  const seenPos = new Set<string>();

  const evalSite = (hx: number, hz: number): void => {
    const key = tileKey(hx, hz);
    if (seenPos.has(key)) return;
    seenPos.add(key);

    // Check normal (canonW x canonH) and 90-deg rotated (canonH x canonW) footprints once
    const fitsNormal = isRectAvailable(engine, baseReserved, hx, hz, canonW, canonH);
    const fitsRotated = isRectAvailable(engine, baseReserved, hx, hz, canonH, canonW);
    if (!fitsNormal && !fitsRotated) return;

    const countOre = (w: number, h: number): number => {
      let overlap = 0;
      for (let ix = 0; ix < w; ix += 2) {
        for (let iz = 0; iz < h; iz += 2) {
          if (sampleCapytorioBaseResource(hx + ix, hz + iz)) overlap++;
        }
      }
      return overlap;
    };

    const oreNormal = fitsNormal ? countOre(canonW, canonH) : 999;
    const oreRotated = fitsRotated ? countOre(canonH, canonW) : 999;

    let bestSym: HubSymmetryTransform | null = null;
    let bestScore = Infinity;
    let bestOre = 0;

    for (let rot = 0; rot < 4; rot++) {
      const odd = rot === 1 || rot === 3;
      if (odd && !fitsRotated) continue;
      if (!odd && !fitsNormal) continue;
      const oreOv = odd ? oreRotated : oreNormal;

      for (let mi = 0; mi < 2; mi++) {
        const mirrorX = mi === 1;
        const sym = createHubSymmetry(
          hx,
          hz,
          canonW,
          canonH,
          rot as CapytorioDirection,
          mirrorX
        );
        const fePt = transformHubPoint(sym, ironIntakeCanon[0], ironIntakeCanon[1]);
        const cuPt = transformHubPoint(sym, copperIntakeCanon[0], copperIntakeCanon[1]);
        const dFe = Math.hypot(fePt.gx - ironAnchor.gx, fePt.gz - ironAnchor.gz);
        const dCu = Math.hypot(cuPt.gx - copperAnchor.gx, cuPt.gz - copperAnchor.gz);
        const dOrg = Math.hypot(hx + sym.boxW * 0.5, hz + sym.boxH * 0.5);
        const score = dFe + dCu + dOrg * 0.08 + oreOv * 26;
        if (score < bestScore) {
          bestScore = score;
          bestSym = sym;
          bestOre = oreOv;
        }
      }
    }

    if (bestSym) {
      candidates.push({ sym: bestSym, oreOverlap: bestOre, priority: bestScore });
    }
  };

  for (let ci = 0; ci < centers.length; ci++) {
    const c = centers[ci];
    const maxR = ci === 0 ? 52 : 38;
    const step = ci === 0 ? 2 : 3;
    let cleanCount = 0;
    for (let r = 0; r <= maxR; r += step) {
      for (let dz = -r; dz <= r; dz += step) {
        for (let dx = -r; dx <= r; dx += step) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const prevLen = candidates.length;
          evalSite(
            c.gx + dx - Math.floor(canonW * 0.5),
            c.gz + dz - Math.floor(canonH * 0.5)
          );
          if (candidates.length > prevLen && candidates[candidates.length - 1].oreOverlap === 0) {
            cleanCount++;
          }
        }
      }
      if (ci === 0 && cleanCount >= 28 && candidates.length >= 44) break;
      if (ci > 0 && candidates.length >= 90) break;
    }
  }

  if (candidates.length === 0) {
    for (let r = 3; r <= 44 && candidates.length < 24; r++) {
      for (let dz = -r; dz <= r && candidates.length < 24; dz++) {
        for (let dx = -r; dx <= r && candidates.length < 24; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          evalSite(dx - Math.floor(canonW * 0.5), dz - Math.floor(canonH * 0.5));
        }
      }
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

/**
 * Dynamically scans the live Capytorio Nauvis terrain around (0, 0) to discover starter patches
 * of iron_ore, copper_ore, coal, and stone, adopts already-working player machines when present,
 * and computes a collision-free starter factory plan featuring:
 *  - UFO starter salvage collection first
 *  - Direct-insertion Electric mining drill -> Electric furnace (3x3) arrays for Iron (4 pairs), Copper (1-2 pairs), and Stone
 *  - Rotatable & mirrorable (8-symmetry) Starter Production Hub with an extendable 3-Assembler Iron gear wheel line
 *    branched off the Main Iron Plate Bus via a Splitter (plus automatic 2-block split fallback on cramped seeds)
 *  - Underground belt-capable A* belt routing and spatial column-sweep build order
 */
export function planStarterFactoryForEngine(
  engine: CapytorioFactoryEngine,
  scanRadius: number = DEFAULT_SCAN_RADIUS
): StarterTutorialPlanResult {
  const oreTiles = findNearestOreTiles(engine, scanRadius);
  const requiredStarterResources: readonly StarterResourceType[] = ['iron_ore', 'copper_ore', 'stone'];
  const missing: StarterResourceType[] = [];
  for (let i = 0; i < requiredStarterResources.length; i++) {
    const r = requiredStarterResources[i];
    if (oreTiles[r].length === 0) missing.push(r);
  }
  if (missing.length > 0) {
    return {
      ok: false,
      missingResources: missing,
      reason: `Could not find nearby ${missing.map((m) => m.replace('_', ' ')).join(', ')} patches within ${scanRadius} tiles of the Landing Pad. Enable Iron, Copper, and Stone in World Gen to run the Starter Factory tutorial.`,
    };
  }

  const adopted = detectExistingPlayerFactory(engine, oreTiles);
  const baseReserved = new Set<string>();

  // 1. Starter Power comes directly from the UFO Landing Pad (40 MW) — tutorial skips Coal Power completely
  const coalGeneratorTile: GridCoord = {
    gx: CAPYTORIO_LANDING_PAD_GX,
    gz: CAPYTORIO_LANDING_PAD_GZ,
  };
  const adoptedCoalPower = adopted.coalGenerator !== null;

  // 2. Unified Stone Mining + Stone Storage + Stone brick Outpost (built once in Phase 1 — never returns for a 2nd Stone miner!)
  const adoptedStoneOutpost = adopted.stoneBootstrap !== null && adopted.stoneOutpost !== null;
  const stoneBootstrapOutpost =
    (adopted.stoneBootstrap && adopted.stoneOutpost ? adopted.stoneBootstrap : null) ??
    findBestStoneBootstrapOutpost(engine, oreTiles.stone, baseReserved, true) ??
    findBestStoneBootstrapOutpost(engine, oreTiles.stone, baseReserved, false);
  if (!stoneBootstrapOutpost) {
    return {
      ok: false,
      reason:
        'Could not find a dry, unobstructed build site next to the Stone patch for the Stone drills, Stone iron chest, and Stone brick electric furnace.',
    };
  }
  if (!stoneBootstrapOutpost.adopted) {
    for (let i = 0; i < stoneBootstrapOutpost.drills.length; i++) {
      reserveRect(baseReserved, stoneBootstrapOutpost.drills[i].gx, stoneBootstrapOutpost.drills[i].gz, 3, 3);
    }
    for (let i = 0; i < stoneBootstrapOutpost.belt.length; i++) {
      baseReserved.add(tileKey(stoneBootstrapOutpost.belt[i].gx, stoneBootstrapOutpost.belt[i].gz));
    }
    baseReserved.add(tileKey(stoneBootstrapOutpost.inserter.gx, stoneBootstrapOutpost.inserter.gz));
    baseReserved.add(tileKey(stoneBootstrapOutpost.chest.gx, stoneBootstrapOutpost.chest.gz));
    baseReserved.add(
      tileKey(stoneBootstrapOutpost.foundryInserter.gx, stoneBootstrapOutpost.foundryInserter.gz)
    );
    reserveRect(baseReserved, stoneBootstrapOutpost.furnace.gx, stoneBootstrapOutpost.furnace.gz, 3, 3);
    for (let i = 0; i < stoneBootstrapOutpost.brickBelt.length; i++) {
      baseReserved.add(
        tileKey(stoneBootstrapOutpost.brickBelt[i].gx, stoneBootstrapOutpost.brickBelt[i].gz)
      );
    }
    baseReserved.add(
      tileKey(stoneBootstrapOutpost.brickInserter.gx, stoneBootstrapOutpost.brickInserter.gz)
    );
    baseReserved.add(
      tileKey(stoneBootstrapOutpost.brickChest.gx, stoneBootstrapOutpost.brickChest.gz)
    );
  }

  // 3. Scalable on-patch Iron mining array + separate off-patch Iron smelting array (zero direct insertion
  //    on Iron!), plus Copper direct-insertion smelters. If the player already built direct-insertion Iron
  //    smelters beforehand, adopt them gracefully without tearing them down.
  let adoptedIronDirectArr: DirectSmelterArrayCandidate | null = null;
  if (adopted.ironDirectPairs.length > 0) {
    const first = adopted.ironDirectPairs[0];
    if (isDryTile(first.ejectTile.gx, first.ejectTile.gz)) {
      adoptedIronDirectArr = {
        pairs: adopted.ironDirectPairs.slice(0, 4),
        plateBelt: [first.ejectTile],
        exitTile: first.ejectTile,
        beltDir: first.dir,
        symmetric: false,
        score: 9999,
      };
    }
  }

  let ironMiningArrays: ScalableIronMiningArrayCandidate[] = [];
  if (!adoptedIronDirectArr) {
    ironMiningArrays = findScalableIronMiningArrayCandidates(
      engine,
      oreTiles.iron_ore,
      baseReserved,
      4,
      2,
      24
    );
    if (ironMiningArrays.length === 0) {
      ironMiningArrays = findScalableIronMiningArrayCandidates(
        engine,
        oreTiles.iron_ore,
        baseReserved,
        4,
        1,
        16
      );
    }
  }

  const copperArrays = findDirectSmelterArrayCandidates(
    engine,
    oreTiles.copper_ore,
    'copper_ore',
    baseReserved,
    2,
    1,
    24
  );
  if (adopted.copperDirectPairs.length > 0) {
    const first = adopted.copperDirectPairs[0];
    if (isDryTile(first.ejectTile.gx, first.ejectTile.gz)) {
      copperArrays.unshift({
        pairs: adopted.copperDirectPairs.slice(0, 2),
        plateBelt: [first.ejectTile],
        exitTile: first.ejectTile,
        beltDir: first.dir,
        symmetric: false,
        score: 9999,
      });
    }
  }

  if ((!adoptedIronDirectArr && ironMiningArrays.length === 0) || copperArrays.length === 0) {
    return {
      ok: false,
      reason:
        'Could not find clear Electric mining drill sites on both the Iron and Copper starter patches.',
    };
  }

  const ironAnchor = adoptedIronDirectArr
    ? adoptedIronDirectArr.exitTile
    : ironMiningArrays[0].exitTile;
  const copperAnchor = copperArrays[0].exitTile;
  const midpoint: GridCoord = {
    gx: Math.round((ironAnchor.gx + copperAnchor.gx) * 0.5),
    gz: Math.round((ironAnchor.gz + copperAnchor.gz) * 0.5),
  };

  // Precompute diverse off-patch Iron smelting array candidates on dry ground off the Iron ore patch
  const offPatchIronSmelters = adoptedIronDirectArr
    ? []
    : findOffPatchIronSmeltingArrayCandidates(engine, baseReserved, ironAnchor, midpoint, 48);

  if (!adoptedIronDirectArr && offPatchIronSmelters.length === 0) {
    return {
      ok: false,
      reason:
        'Could not find a clear dry off-patch area near the Iron ore patch for the separate Iron smelting array.',
    };
  }

  // 4. Evaluate 8-symmetry (4 rotations x 2 mirrors) Unified 16x15 Hub sites
  const unifiedSites = searchBoxSymmetrySites(
    engine,
    baseReserved,
    UNIFIED_HUB_W,
    UNIFIED_HUB_H,
    [15, 0],
    [0, 14],
    ironAnchor,
    copperAnchor,
    [midpoint, { gx: 0, gz: 0 }, ironAnchor, copperAnchor]
  );

  let chosenUnifiedSym: HubSymmetryTransform | null = null;
  let chosenSplitSymA: HubSymmetryTransform | null = null;
  let chosenSplitSymB: HubSymmetryTransform | null = null;
  let chosenAdoptedIronArr: DirectSmelterArrayCandidate | null = null;
  let chosenIronMiningArr: ScalableIronMiningArrayCandidate | null = null;
  let chosenIronSmelterArr: OffPatchIronSmelterArrayPlan | null = null;
  let chosenIronOreRoute: BeltRouteWithTunnelsResult | null = null;
  let chosenCopperArr: DirectSmelterArrayCandidate | null = null;
  let chosenIronRoute: BeltRouteWithTunnelsResult | null = null;
  let chosenCopperRoute: BeltRouteWithTunnelsResult | null = null;
  let chosenSplitIronLink: BeltRouteWithTunnelsResult | null = null;
  let chosenSplitGearLink: BeltRouteWithTunnelsResult | null = null;
  let bestLayoutCost = Infinity;

  const tryRouteTwoInputs = (
    hubReserved: ReadonlySet<string>,
    feArr: DirectSmelterArrayCandidate,
    cuArr: DirectSmelterArrayCandidate,
    ironGoal: GridCoord,
    copperGoal: GridCoord,
    allowTunnels: boolean
  ): { fe: BeltRouteWithTunnelsResult; cu: BeltRouteWithTunnelsResult } | null => {
    const blockedAll = new Set(hubReserved);
    reserveDirectSmelterArray(blockedAll, feArr);
    reserveDirectSmelterArray(blockedAll, cuArr);

    const bFeFirst = new Set(blockedAll);
    bFeFirst.delete(tileKey(feArr.exitTile.gx, feArr.exitTile.gz));
    const fe1 = routeBeltWithTunnels(engine, feArr.exitTile, ironGoal, bFeFirst, allowTunnels);
    if (fe1) {
      const blockedAfterFe = new Set(blockedAll);
      for (let i = 0; i < fe1.path.length; i++) {
        blockedAfterFe.add(tileKey(fe1.path[i].gx, fe1.path[i].gz));
      }
      blockedAfterFe.delete(tileKey(cuArr.exitTile.gx, cuArr.exitTile.gz));
      const cu1 = routeBeltWithTunnels(engine, cuArr.exitTile, copperGoal, blockedAfterFe, allowTunnels);
      if (cu1) return { fe: fe1, cu: cu1 };
    }

    // Try Copper-first in case Iron belt wrapped around Copper's exit
    const bCuFirst = new Set(blockedAll);
    bCuFirst.delete(tileKey(cuArr.exitTile.gx, cuArr.exitTile.gz));
    const cu2 = routeBeltWithTunnels(engine, cuArr.exitTile, copperGoal, bCuFirst, allowTunnels);
    if (cu2) {
      const blockedAfterCu = new Set(blockedAll);
      for (let i = 0; i < cu2.path.length; i++) {
        blockedAfterCu.add(tileKey(cu2.path[i].gx, cu2.path[i].gz));
      }
      blockedAfterCu.delete(tileKey(feArr.exitTile.gx, feArr.exitTile.gz));
      const fe2 = routeBeltWithTunnels(engine, feArr.exitTile, ironGoal, blockedAfterCu, allowTunnels);
      if (fe2) return { fe: fe2, cu: cu2 };
    }
    return null;
  };

  const tryRouteScalableIronAndCopper = (
    hubReserved: ReadonlySet<string>,
    feMine: ScalableIronMiningArrayCandidate,
    feSmelt: OffPatchIronSmelterArrayPlan,
    cuArr: DirectSmelterArrayCandidate,
    ironGoal: GridCoord,
    copperGoal: GridCoord,
    allowTunnels: boolean
  ): {
    feOre: BeltRouteWithTunnelsResult;
    fePlate: BeltRouteWithTunnelsResult;
    cu: BeltRouteWithTunnelsResult;
  } | null => {
    const blockedBase = new Set(hubReserved);
    reserveIronMiningArray(blockedBase, feMine);
    reserveOffPatchSmelterArray(blockedBase, feSmelt);
    reserveDirectSmelterArray(blockedBase, cuArr);

    const routeOrder = (
      first: 'ore' | 'plate'
    ): {
      feOre: BeltRouteWithTunnelsResult;
      fePlate: BeltRouteWithTunnelsResult;
      cu: BeltRouteWithTunnelsResult;
    } | null => {
      const blocked = new Set(blockedBase);
      let feOre: BeltRouteWithTunnelsResult | null = null;
      let fePlate: BeltRouteWithTunnelsResult | null = null;

      if (first === 'ore') {
        const b1 = new Set(blocked);
        b1.delete(tileKey(feMine.exitTile.gx, feMine.exitTile.gz));
        b1.delete(tileKey(feSmelt.intakeTile.gx, feSmelt.intakeTile.gz));
        feOre = routeBeltWithTunnels(engine, feMine.exitTile, feSmelt.intakeTile, b1, allowTunnels);
        if (!feOre) return null;
        for (let i = 0; i < feOre.path.length; i++) {
          blocked.add(tileKey(feOre.path[i].gx, feOre.path[i].gz));
        }

        const b2 = new Set(blocked);
        b2.delete(tileKey(feSmelt.exitTile.gx, feSmelt.exitTile.gz));
        fePlate = routeBeltWithTunnels(engine, feSmelt.exitTile, ironGoal, b2, allowTunnels);
        if (!fePlate) return null;
        for (let i = 0; i < fePlate.path.length; i++) {
          blocked.add(tileKey(fePlate.path[i].gx, fePlate.path[i].gz));
        }
      } else {
        const b1 = new Set(blocked);
        b1.delete(tileKey(feSmelt.exitTile.gx, feSmelt.exitTile.gz));
        fePlate = routeBeltWithTunnels(engine, feSmelt.exitTile, ironGoal, b1, allowTunnels);
        if (!fePlate) return null;
        for (let i = 0; i < fePlate.path.length; i++) {
          blocked.add(tileKey(fePlate.path[i].gx, fePlate.path[i].gz));
        }

        const b2 = new Set(blocked);
        b2.delete(tileKey(feMine.exitTile.gx, feMine.exitTile.gz));
        b2.delete(tileKey(feSmelt.intakeTile.gx, feSmelt.intakeTile.gz));
        feOre = routeBeltWithTunnels(engine, feMine.exitTile, feSmelt.intakeTile, b2, allowTunnels);
        if (!feOre) return null;
        for (let i = 0; i < feOre.path.length; i++) {
          blocked.add(tileKey(feOre.path[i].gx, feOre.path[i].gz));
        }
      }

      const b3 = new Set(blocked);
      b3.delete(tileKey(cuArr.exitTile.gx, cuArr.exitTile.gz));
      const cu = routeBeltWithTunnels(engine, cuArr.exitTile, copperGoal, b3, allowTunnels);
      if (!cu) return null;
      return { feOre, fePlate, cu };
    };

    return routeOrder('ore') ?? routeOrder('plate');
  };

  const pickBestSmeltersForHub = (
    reservedSoFar: ReadonlySet<string>,
    mineExit: GridCoord,
    ironGoal: GridCoord,
    limit: number
  ): OffPatchIronSmelterArrayPlan[] => {
    let pool = offPatchIronSmelters.filter((s) =>
      isOffPatchSmelterArrayAvailable(engine, reservedSoFar, s)
    );
    if (pool.length === 0) {
      pool = findOffPatchIronSmeltingArrayCandidates(engine, reservedSoFar, mineExit, ironGoal, 8);
    }
    return pool
      .sort((a, b) => {
        const doubleDiff = (b.layout === 'double_row' ? 1 : 0) - (a.layout === 'double_row' ? 1 : 0);
        if (doubleDiff !== 0) return doubleDiff;
        const furnDiff = b.furnaces.length - a.furnaces.length;
        if (furnDiff !== 0) return furnDiff;
        const oreDiff = a.oreOverlap - b.oreOverlap;
        if (oreDiff !== 0) return oreDiff;
        const distA =
          Math.hypot(a.intakeTile.gx - mineExit.gx, a.intakeTile.gz - mineExit.gz) +
          Math.hypot(a.exitTile.gx - ironGoal.gx, a.exitTile.gz - ironGoal.gz);
        const distB =
          Math.hypot(b.intakeTile.gx - mineExit.gx, b.intakeTile.gz - mineExit.gz) +
          Math.hypot(b.exitTile.gx - ironGoal.gx, b.exitTile.gz - ironGoal.gz);
        return distA - distB;
      })
      .slice(0, limit);
  };

  const sitesToTest = unifiedSites.slice(0, 32);
  for (let si = 0; si < sitesToTest.length; si++) {
    const site = sitesToTest[si];
    const sym = site.sym;
    const hubReserved = new Set(baseReserved);
    reserveRect(hubReserved, sym.originGx, sym.originGz, sym.boxW, sym.boxH);

    const ironGoal = transformHubPoint(sym, 15, 0);
    const copperGoal = transformHubPoint(sym, 0, 14);

    if (adoptedIronDirectArr) {
      if (!isDirectSmelterArrayAvailable(engine, hubReserved, adoptedIronDirectArr)) continue;
      const withFe = new Set(hubReserved);
      reserveDirectSmelterArray(withFe, adoptedIronDirectArr);

      const cuCands = copperArrays
        .filter((a) => isDirectSmelterArrayAvailable(engine, withFe, a))
        .sort((a, b) => {
          const pairDiff = b.pairs.length - a.pairs.length;
          if (pairDiff !== 0) return pairDiff;
          return (
            Math.hypot(a.exitTile.gx - copperGoal.gx, a.exitTile.gz - copperGoal.gz) -
            Math.hypot(b.exitTile.gx - copperGoal.gx, b.exitTile.gz - copperGoal.gz)
          );
        })
        .slice(0, 2);

      for (let ci = 0; ci < cuCands.length; ci++) {
        const cuArr = cuCands[ci];
        const routed = tryRouteTwoInputs(
          hubReserved,
          adoptedIronDirectArr,
          cuArr,
          ironGoal,
          copperGoal,
          true
        );
        if (!routed) continue;

        const tunnelPenalty = (routed.fe.tunnels.length + routed.cu.tunnels.length) * 6;
        const totalCost =
          routed.fe.path.length +
          routed.cu.path.length +
          tunnelPenalty +
          site.oreOverlap * 24 +
          Math.hypot(sym.originGx + sym.boxW * 0.5, sym.originGz + sym.boxH * 0.5) * 0.2;

        if (totalCost < bestLayoutCost) {
          bestLayoutCost = totalCost;
          chosenUnifiedSym = sym;
          chosenAdoptedIronArr = adoptedIronDirectArr;
          chosenCopperArr = cuArr;
          chosenIronRoute = routed.fe;
          chosenCopperRoute = routed.cu;
        }
        break;
      }
      if (chosenUnifiedSym && bestLayoutCost < 55) break;
      continue;
    }

    // Standard scalable path: pick top 2 compatible on-patch Iron mining arrays
    const feMineCands = ironMiningArrays
      .filter((a) => isIronMiningArrayAvailable(engine, hubReserved, a))
      .sort((a, b) => {
        const drillDiff = b.drills.length - a.drills.length;
        if (drillDiff !== 0) return drillDiff;
        const symDiff = (b.symmetric ? 1 : 0) - (a.symmetric ? 1 : 0);
        if (symDiff !== 0) return symDiff;
        return (
          Math.hypot(a.exitTile.gx - ironGoal.gx, a.exitTile.gz - ironGoal.gz) -
          Math.hypot(b.exitTile.gx - ironGoal.gx, b.exitTile.gz - ironGoal.gz)
        );
      })
      .slice(0, 2);
    if (feMineCands.length === 0) continue;

    let siteMatched = false;
    for (let fi = 0; fi < feMineCands.length && !siteMatched; fi++) {
      const feMine = feMineCands[fi];
      const withMine = new Set(hubReserved);
      reserveIronMiningArray(withMine, feMine);

      const smeltCands = pickBestSmeltersForHub(withMine, feMine.exitTile, ironGoal, 2);
      for (let smi = 0; smi < smeltCands.length && !siteMatched; smi++) {
        const feSmelt = smeltCands[smi];
        const withFe = new Set(withMine);
        reserveOffPatchSmelterArray(withFe, feSmelt);

        const cuCands = copperArrays
          .filter((a) => isDirectSmelterArrayAvailable(engine, withFe, a))
          .sort((a, b) => {
            const pairDiff = b.pairs.length - a.pairs.length;
            if (pairDiff !== 0) return pairDiff;
            return (
              Math.hypot(a.exitTile.gx - copperGoal.gx, a.exitTile.gz - copperGoal.gz) -
              Math.hypot(b.exitTile.gx - copperGoal.gx, b.exitTile.gz - copperGoal.gz)
            );
          })
          .slice(0, 2);

        for (let ci = 0; ci < cuCands.length && !siteMatched; ci++) {
          const cuArr = cuCands[ci];
          const routed = tryRouteScalableIronAndCopper(
            hubReserved,
            feMine,
            feSmelt,
            cuArr,
            ironGoal,
            copperGoal,
            true
          );
          if (!routed) continue;

          const tunnelPenalty =
            (routed.feOre.tunnels.length +
              routed.fePlate.tunnels.length +
              routed.cu.tunnels.length) *
            6;
          const symmetricBonus = (feMine.symmetric ? -18 : 0) + (feSmelt.layout === 'double_row' ? -28 : 0);
          const totalCost =
            routed.feOre.path.length +
            routed.fePlate.path.length +
            routed.cu.path.length +
            tunnelPenalty +
            site.oreOverlap * 24 +
            feSmelt.oreOverlap * 40 +
            Math.hypot(sym.originGx + sym.boxW * 0.5, sym.originGz + sym.boxH * 0.5) * 0.2 +
            symmetricBonus;

          if (totalCost < bestLayoutCost) {
            bestLayoutCost = totalCost;
            chosenUnifiedSym = sym;
            chosenIronMiningArr = feMine;
            chosenIronSmelterArr = feSmelt;
            chosenIronOreRoute = routed.feOre;
            chosenCopperArr = cuArr;
            chosenIronRoute = routed.fePlate;
            chosenCopperRoute = routed.cu;
          }
          siteMatched = true;
        }
      }
    }
    if (chosenUnifiedSym && bestLayoutCost < 75) break;
  }

  // 5. Automatic 2-Block Split Hub Fallback on cramped/watery seeds:
  //    Block A (16x9): Iron Intake + Splitter + Iron Chest + 3-Assembler Extendable Gear Line + Gear Splitter & Chest
  //    Block B (16x7): Mall (Cable, Circuit, Inserter, Belt Assemblers) + Copper Intake & Chest
  if (!chosenUnifiedSym) {
    const sitesA = searchBoxSymmetrySites(
      engine,
      baseReserved,
      SPLIT_BLOCK_A_W,
      SPLIT_BLOCK_A_H,
      [15, 0],
      [12, 8],
      ironAnchor,
      copperAnchor,
      [ironAnchor, midpoint, { gx: 0, gz: 0 }]
    ).slice(0, 14);

    for (let ai = 0; ai < sitesA.length && !chosenSplitSymA; ai++) {
      const symA = sitesA[ai].sym;
      const resA = new Set(baseReserved);
      reserveRect(resA, symA.originGx, symA.originGz, symA.boxW, symA.boxH);

      const ironGoalA = transformHubPoint(symA, 15, 0);
      let feMine: ScalableIronMiningArrayCandidate | null = null;
      let feSmelt: OffPatchIronSmelterArrayPlan | null = null;

      if (adoptedIronDirectArr) {
        if (!isDirectSmelterArrayAvailable(engine, resA, adoptedIronDirectArr)) continue;
        reserveDirectSmelterArray(resA, adoptedIronDirectArr);
      } else {
        feMine = ironMiningArrays.find((a) => isIronMiningArrayAvailable(engine, resA, a)) ?? null;
        if (!feMine) continue;
        reserveIronMiningArray(resA, feMine);
        feSmelt = pickBestSmeltersForHub(resA, feMine.exitTile, ironGoalA, 1)[0] ?? null;
        if (!feSmelt) continue;
        reserveOffPatchSmelterArray(resA, feSmelt);
      }

      const sitesB = searchBoxSymmetrySites(
        engine,
        resA,
        SPLIT_BLOCK_B_W,
        SPLIT_BLOCK_B_H,
        [15, 6],
        [0, 6],
        transformHubPoint(symA, 15, 8),
        copperAnchor,
        [midpoint, copperAnchor, { gx: 0, gz: 0 }]
      ).slice(0, 12);

      for (let bi = 0; bi < sitesB.length && !chosenSplitSymA; bi++) {
        const symB = sitesB[bi].sym;
        const resAB = new Set(resA);
        reserveRect(resAB, symB.originGx, symB.originGz, symB.boxW, symB.boxH);

        const cuArr = copperArrays.find((a) => isDirectSmelterArrayAvailable(engine, resAB, a));
        if (!cuArr) continue;
        reserveDirectSmelterArray(resAB, cuArr);

        const copperGoalB = transformHubPoint(symB, 0, 6);
        const ironOutA = transformHubPoint(symA, 15, 8);
        const gearOutA = transformHubPoint(symA, 12, 8);
        const ironInB = transformHubPoint(symB, 15, 6);
        const gearInB = transformHubPoint(symB, 8, 0);

        const blockForRoutes = new Set(resAB);
        let feOreRoute: BeltRouteWithTunnelsResult | null = null;
        let feRoute: BeltRouteWithTunnelsResult | null = null;

        if (adoptedIronDirectArr) {
          const bFe = new Set(blockForRoutes);
          bFe.delete(tileKey(adoptedIronDirectArr.exitTile.gx, adoptedIronDirectArr.exitTile.gz));
          feRoute = routeBeltWithTunnels(
            engine,
            adoptedIronDirectArr.exitTile,
            ironGoalA,
            bFe,
            true
          );
          if (!feRoute) continue;
          for (const p of feRoute.path) blockForRoutes.add(tileKey(p.gx, p.gz));
        } else if (feMine && feSmelt) {
          const bOre = new Set(blockForRoutes);
          bOre.delete(tileKey(feMine.exitTile.gx, feMine.exitTile.gz));
          bOre.delete(tileKey(feSmelt.intakeTile.gx, feSmelt.intakeTile.gz));
          feOreRoute = routeBeltWithTunnels(engine, feMine.exitTile, feSmelt.intakeTile, bOre, true);
          if (!feOreRoute) continue;
          for (const p of feOreRoute.path) blockForRoutes.add(tileKey(p.gx, p.gz));

          const bPlate = new Set(blockForRoutes);
          bPlate.delete(tileKey(feSmelt.exitTile.gx, feSmelt.exitTile.gz));
          feRoute = routeBeltWithTunnels(engine, feSmelt.exitTile, ironGoalA, bPlate, true);
          if (!feRoute) continue;
          for (const p of feRoute.path) blockForRoutes.add(tileKey(p.gx, p.gz));
        } else {
          continue;
        }

        const bCu = new Set(blockForRoutes);
        bCu.delete(tileKey(cuArr.exitTile.gx, cuArr.exitTile.gz));
        const cuRoute = routeBeltWithTunnels(engine, cuArr.exitTile, copperGoalB, bCu, true);
        if (!cuRoute) continue;
        for (const p of cuRoute.path) blockForRoutes.add(tileKey(p.gx, p.gz));

        const bIronLink = new Set(blockForRoutes);
        bIronLink.delete(tileKey(ironOutA.gx, ironOutA.gz));
        const ironLink = routeBeltWithTunnels(engine, ironOutA, ironInB, bIronLink, true);
        if (!ironLink) continue;
        for (const p of ironLink.path) blockForRoutes.add(tileKey(p.gx, p.gz));

        const bGearLink = new Set(blockForRoutes);
        bGearLink.delete(tileKey(gearOutA.gx, gearOutA.gz));
        const gearLink = routeBeltWithTunnels(engine, gearOutA, gearInB, bGearLink, true);
        if (!gearLink) continue;

        chosenSplitSymA = symA;
        chosenSplitSymB = symB;
        chosenAdoptedIronArr = adoptedIronDirectArr;
        chosenIronMiningArr = feMine;
        chosenIronSmelterArr = feSmelt;
        chosenIronOreRoute = feOreRoute;
        chosenCopperArr = cuArr;
        chosenIronRoute = feRoute;
        chosenCopperRoute = cuRoute;
        chosenSplitIronLink = ironLink;
        chosenSplitGearLink = gearLink;
      }
    }
  }

  const isSplitHub = chosenUnifiedSym === null;
  const symA = chosenUnifiedSym ?? chosenSplitSymA;
  const symB = chosenUnifiedSym ?? chosenSplitSymB;
  const hasScalableIron =
    chosenIronMiningArr !== null &&
    chosenIronSmelterArr !== null &&
    chosenIronOreRoute !== null;

  if (
    !symA ||
    !symB ||
    (!hasScalableIron && !chosenAdoptedIronArr) ||
    !chosenCopperArr ||
    !chosenIronRoute ||
    !chosenCopperRoute
  ) {
    return {
      ok: false,
      reason:
        'Could not find a clear dry area near the Iron and Copper patches to place the off-patch Iron smelting array, route starter belts, and build the Starter Production Hub.',
    };
  }

  // Reserve full final layout for clean hand-mining & observation stand tile selection
  const allReserved = new Set(baseReserved);
  reserveRect(allReserved, symA.originGx, symA.originGz, symA.boxW, symA.boxH);
  if (isSplitHub) {
    reserveRect(allReserved, symB.originGx, symB.originGz, symB.boxW, symB.boxH);
  }
  if (chosenAdoptedIronArr) {
    reserveDirectSmelterArray(allReserved, chosenAdoptedIronArr);
  } else if (chosenIronMiningArr && chosenIronSmelterArr && chosenIronOreRoute) {
    reserveIronMiningArray(allReserved, chosenIronMiningArr);
    reserveOffPatchSmelterArray(allReserved, chosenIronSmelterArr);
    for (const p of chosenIronOreRoute.path) allReserved.add(tileKey(p.gx, p.gz));
  }
  reserveDirectSmelterArray(allReserved, chosenCopperArr);
  for (const p of chosenIronRoute.path) allReserved.add(tileKey(p.gx, p.gz));
  for (const p of chosenCopperRoute.path) allReserved.add(tileKey(p.gx, p.gz));
  if (chosenSplitIronLink) {
    for (const p of chosenSplitIronLink.path) allReserved.add(tileKey(p.gx, p.gz));
  }
  if (chosenSplitGearLink) {
    for (const p of chosenSplitGearLink.path) allReserved.add(tileKey(p.gx, p.gz));
  }

  // Row offset for Mall block (rows 8..14 in Unified Hub become rows 0..6 in Split Block B)
  const mallRowOffset = isSplitHub ? -8 : 0;
  const mallPt = (lx: number, unifiedLz: number): GridCoord =>
    transformHubPoint(symB, lx, unifiedLz + mallRowOffset);
  const mallMachine = (
    type: CapytorioMachineType,
    lx: number,
    unifiedLz: number,
    dir: CapytorioDirection,
    label: string,
    recipeId?: CapytorioRecipeId,
    chestSlotLimit?: number,
    thought?: string
  ): PlannedMachineBuild =>
    transformHubMachine(symB, type, lx, unifiedLz + mallRowOffset, dir, label, recipeId, chestSlotLimit, thought);

  // --- Transform key Hub machines ---
  const ironSplitterBuild = transformHubMachine(
    symA,
    'splitter',
    14,
    1,
    2,
    'Placing Iron plate bus Splitter',
    undefined,
    undefined,
    'A Splitter divides our Iron plate belt evenly into two lanes: one feeds the Iron gear wheel row, while the other continues to the Starter Mall.'
  );

  // Extendable 3-Assembler Iron gear wheel production line (spatial sweep East -> West from Splitter)
  const gearCol1In = transformHubMachine(
    symA,
    'inserter',
    9,
    3,
    2,
    'Placing Gear input Inserter #1',
    undefined,
    undefined,
    'This inserter grabs Iron plates off the top input belt and loads them into Gear Assembling machine #1.'
  );
  const gearCol1Asm = transformHubMachine(
    symA,
    'assembler',
    8,
    4,
    2,
    'Placing Iron gear wheel Assembling machine #1',
    'iron_gear_wheel',
    undefined,
    'Iron gear wheels take 2 Iron plates each and are used in almost every machine. Automating them first speeds up our whole factory.'
  );
  const gearCol1Out = transformHubMachine(
    symA,
    'inserter',
    9,
    7,
    2,
    'Placing Gear output Inserter #1',
    undefined,
    undefined,
    'This output inserter places finished Iron gear wheels onto the bottom output belt so they flow toward storage and the Mall.'
  );

  const gearCol2In = transformHubMachine(
    symA,
    'inserter',
    5,
    3,
    2,
    'Placing Gear input Inserter #2',
    undefined,
    undefined,
    'Repeating the exact same input-assembler-output pattern lets us double Gear production cleanly along the same parallel belts.'
  );
  const gearCol2Asm = transformHubMachine(
    symA,
    'assembler',
    4,
    4,
    2,
    'Placing Iron gear wheel Assembling machine #2',
    'iron_gear_wheel',
    undefined,
    'Two assemblers in a row share one input belt and one output belt—a repeatable modular pattern you can extend anytime.'
  );
  const gearCol2Out = transformHubMachine(
    symA,
    'inserter',
    5,
    7,
    2,
    'Placing Gear output Inserter #2',
    undefined,
    undefined,
    'Adding finished gears from Assembler #2 onto the same shared output belt keeps our layout neat and compact.'
  );

  const gearCol3In = transformHubMachine(
    symA,
    'inserter',
    1,
    3,
    2,
    'Placing Gear input Inserter #3',
    undefined,
    undefined,
    'Column #3 taps the far end of our input belt; leaving the end open means you can keep adding more Gear assemblers later.'
  );
  const gearCol3Asm = transformHubMachine(
    symA,
    'assembler',
    0,
    4,
    2,
    'Placing Iron gear wheel Assembling machine #3',
    'iron_gear_wheel',
    undefined,
    'Three Gear assemblers working together produce plenty of Iron gear wheels to feed both Transport belts and Inserters simultaneously.'
  );
  const gearCol3Out = transformHubMachine(
    symA,
    'inserter',
    1,
    7,
    2,
    'Placing Gear output Inserter #3',
    undefined,
    undefined,
    'Completing the 3rd column sends all three assemblers’ output down one unified Gear belt.'
  );

  // 50/50 Gear Bus Splitter at (11, 7..8) facing East (dir=1) in both Unified Hub and Split Hub Block A:
  //   - North output (12, 7) -> Gear chest Inserter (13, 7) -> Iron gear wheel Iron chest (14, 7)
  //   - South output (12, 8) -> gearToBeltArm (12, 9) in Unified Hub, or Split Gear Link -> Block B in Split Hub
  // Eliminates shared-tile contention and guarantees zero starvation in either direction.
  const gearBusSplitterBuild = transformHubMachine(
    symA,
    'splitter',
    11,
    7,
    1,
    'Placing Iron gear wheel bus Splitter',
    undefined,
    undefined,
    'Splitting the Gear belt 50/50 sends half to a grab-and-go Iron chest and half down to the Mall so neither side ever starves.'
  );
  const gearChestBranchBeltBuild = transformHubMachine(
    symA,
    'belt',
    12,
    7,
    1,
    'Placing Gear chest branch belt',
    undefined,
    undefined,
    'This short belt stub guides the upper Splitter lane straight to the Gear storage chest inserter.'
  );
  const gearBeltBranchBuild = transformHubMachine(
    symA,
    'belt',
    12,
    8,
    1,
    'Placing Gear -> Belt feed belt',
    undefined,
    undefined,
    'This lower Splitter lane delivers Iron gear wheels directly beside the Transport belt and Inserter assemblers.'
  );
  const gearChestInsBuild = transformHubMachine(
    symA,
    'inserter',
    13,
    7,
    1,
    'Placing Gear chest Inserter',
    undefined,
    undefined,
    'Loads finished Iron gear wheels from the branch belt into our pickup chest automatically.'
  );
  const gearSupplyChestBuild = transformHubMachine(
    symA,
    'chest',
    14,
    7,
    1,
    'Placing Iron gear wheel Iron chest',
    undefined,
    undefined,
    'Stores ready-to-grab Iron gear wheels so you can top up your pocket anytime without hand-crafting.'
  );

  // Copper Intake & Priority Iron chest (inside Mall block)
  const copperIntakeInternalBelt = buildStraightTransformedBelt(symB, [
    [0, 14 + mallRowOffset],
    [1, 14 + mallRowOffset],
    [2, 14 + mallRowOffset],
    [3, 14 + mallRowOffset],
  ]);
  const copperCableInsBuild = mallMachine(
    'inserter',
    1,
    13,
    0,
    'Placing Copper plate -> Cable Inserter',
    undefined,
    undefined,
    'Pulls Copper plates off the incoming Copper belt into our Copper cable assembler.'
  );
  const copperChestInsBuild = mallMachine(
    'inserter',
    3,
    13,
    0,
    'Placing Copper plate chest Inserter',
    undefined,
    undefined,
    'Taps extra Copper plates into a small buffer chest so you always have Copper ready for poles and circuits.'
  );
  const copperSupplyChestBuild = mallMachine(
    'chest',
    3,
    12,
    0,
    'Placing Copper plate Iron chest',
    undefined,
    2,
    'Capping this Copper chest to 2 slots gives us a handy personal supply without draining the belt meant for Electronic circuits.'
  );

  // Starter Mall Row (Copper cable -> Electronic circuit -> Inserter -> Transport belt)
  const cableAsmBuild = mallMachine(
    'assembler',
    0,
    10,
    1,
    'Placing Copper cable Assembling machine',
    'copper_cable',
    undefined,
    'One Copper plate turns into 2 Copper cables. Keeping this assembler right next to the Circuit assembler lets us pass cables directly!'
  );
  const cableToCircuitIns = mallMachine(
    'inserter',
    3,
    11,
    1,
    'Placing Copper cable -> Circuit direct Inserter',
    undefined,
    undefined,
    'Direct insertion passes Copper cables straight from one assembler to the next—preventing bulky cables from clogging a belt.'
  );
  const circuitAsmBuild = mallMachine(
    'assembler',
    4,
    10,
    1,
    'Placing Electronic circuit Assembling machine',
    'electronic_circuit',
    undefined,
    'Electronic circuits combine Copper cables and Iron plates. They are the brains inside Inserters, Drills, and advanced machines.'
  );
  const ironToCircuitIns = mallMachine(
    'inserter',
    5,
    13,
    0,
    'Placing Iron plate -> Circuit Inserter',
    undefined,
    undefined,
    'Reaches down to the Main Iron bus so our Electronic circuit assembler gets its Iron plates right alongside its Copper cables.'
  );
  const circuitToInsArm = mallMachine(
    'inserter',
    7,
    11,
    1,
    'Placing Circuit -> Inserter direct Inserter',
    undefined,
    undefined,
    'Another clean direct-insertion handoff: fresh Electronic circuits swing straight into the Inserter assembler with zero extra belts.'
  );
  const inserterAsmBuild = mallMachine(
    'assembler',
    8,
    10,
    0,
    'Placing Inserter Assembling machine',
    'inserter',
    undefined,
    'Inserters need Electronic circuits, Iron gears, and Iron plates—all three now meet right here at our Starter Mall!'
  );
  const gearToInsArm = mallMachine(
    'inserter',
    8,
    9,
    2,
    'Placing Iron gear wheel -> Inserter arm',
    undefined,
    undefined,
    'Grabs Iron gear wheels from the Gear bus above and feeds them into the Inserter assembling machine.'
  );
  const ironToInsArm = mallMachine(
    'inserter',
    9,
    13,
    0,
    'Placing Iron plate -> Inserter arm',
    undefined,
    undefined,
    'Feeds Iron plates from the bottom Main Iron bus straight into the Inserter assembling machine.'
  );
  const inserterChestBuild = mallMachine(
    'chest',
    9,
    9,
    0,
    'Placing Inserter Iron chest',
    undefined,
    undefined,
    'Collects automated Inserters right beside the assembler so expanding your factory later is effortless.'
  );

  const beltAsmBuild = mallMachine(
    'assembler',
    12,
    10,
    3,
    'Placing Transport belt Assembling machine',
    'transport_belt',
    undefined,
    'Transport belts are the roads of every factory. Automating them in the Mall means you will never run out while expanding!'
  );
  const gearToBeltArm = mallMachine(
    'inserter',
    12,
    9,
    2,
    'Placing Iron gear wheel -> Belt Inserter',
    undefined,
    undefined,
    'Pulls Iron gear wheels from the top Gear lane directly into the Transport belt assembler.'
  );
  const ironToBeltArm = mallMachine(
    'inserter',
    13,
    13,
    0,
    'Placing Iron plate -> Belt Inserter',
    undefined,
    undefined,
    'Pulls Iron plates from the bottom Main Iron bus to pair with Gears inside the Transport belt assembler.'
  );
  const beltChestBuild = mallMachine(
    'chest',
    11,
    11,
    3,
    'Placing Transport belt Iron chest',
    undefined,
    1,
    'Capping this chest to 1 slot (100 belts) keeps a fresh stack ready without over-consuming Iron before Inserters get going.'
  );

  // --- Assemble Belt Lines ---
  // 1. Scalable Iron Ore Belt (Mining Array -> Off-Patch Smelting Array) & Iron Plate Belt (-> Hub Intake (15, 0))
  const fullIronOreBelt: GridCoord[] =
    chosenIronMiningArr && chosenIronOreRoute
      ? concatBeltPaths(chosenIronMiningArr.oreBelt, chosenIronOreRoute.path)
      : [];
  const ironOreBeltTunnels: PlannedTunnelPair[] = chosenIronOreRoute?.tunnels ?? [];

  const ironSmelterPlateSpine: GridCoord[] = chosenAdoptedIronArr
    ? chosenAdoptedIronArr.plateBelt
    : chosenIronSmelterArr!.plateBelt;
  const ironSmelterSpineDir: CapytorioDirection = chosenAdoptedIronArr
    ? chosenAdoptedIronArr.beltDir
    : chosenIronSmelterArr!.plateDir;
  const fullIronPlateBelt = concatBeltPaths(ironSmelterPlateSpine, chosenIronRoute.path);
  const ironIntakeFinalDir = transformHubDir(2, symA.rot, symA.mirrorX);

  // Side-tap Inserter + Iron plate Iron chest right at the smelting array exit so plates
  // accumulate into a chest immediately after building the off-patch Iron smelting stack!
  const ironSmelterPickup = findIronSmelterPickupChestSite(
    engine,
    fullIronPlateBelt,
    chosenIronRoute.tunnels,
    allReserved,
    ironSmelterPlateSpine.length
  );
  let ironSmelterInsBuild: PlannedMachineBuild | null = null;
  let ironSmelterChestBuild: PlannedMachineBuild | null = null;
  let smelterSpineBelt: GridCoord[] = [];
  let smelterSpineTunnels: PlannedTunnelPair[] = [];
  let smelterSpineFinalDir: CapytorioDirection = ironSmelterSpineDir;
  let ironToHubBelt: GridCoord[] = fullIronPlateBelt;
  let ironToHubTunnels: PlannedTunnelPair[] = chosenIronRoute.tunnels;

  if (ironSmelterPickup) {
    allReserved.add(tileKey(ironSmelterPickup.inserter.gx, ironSmelterPickup.inserter.gz));
    allReserved.add(tileKey(ironSmelterPickup.chest.gx, ironSmelterPickup.chest.gz));
    ironSmelterInsBuild = {
      kind: 'place_machine',
      label: 'Placing Iron plate buffer Inserter',
      thought:
        'Side-tapping the smelting array output belt lets an inserter fill a buffer chest right away while still allowing the rest of the plates to flow downstream.',
      machineType: 'inserter',
      toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
      gx: ironSmelterPickup.inserter.gx,
      gz: ironSmelterPickup.inserter.gz,
      dir: ironSmelterPickup.dir,
    };
    ironSmelterChestBuild = {
      kind: 'place_machine',
      label: 'Placing Iron plate Iron chest (smelter buffer)',
      thought:
        'Capping this buffer chest to 5 slots gives us plenty of Iron plates to pocket-craft machines while letting overflow plates continue straight to the Hub.',
      machineType: 'chest',
      toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.chest,
      gx: ironSmelterPickup.chest.gx,
      gz: ironSmelterPickup.chest.gz,
      dir: ironSmelterPickup.dir,
      chestSlotLimit: 5,
    };
    smelterSpineBelt = fullIronPlateBelt.slice(0, ironSmelterPickup.spineEndIdx + 1);
    ironToHubBelt = fullIronPlateBelt.slice(ironSmelterPickup.spineEndIdx);
    const spineEndPt = fullIronPlateBelt[ironSmelterPickup.spineEndIdx];
    const afterSpinePt = fullIronPlateBelt[ironSmelterPickup.spineEndIdx + 1];
    if (spineEndPt && afterSpinePt) {
      const dx = afterSpinePt.gx - spineEndPt.gx;
      const dz = afterSpinePt.gz - spineEndPt.gz;
      if (Math.abs(dx) + Math.abs(dz) === 1) {
        smelterSpineFinalDir = dx > 0 ? 1 : dx < 0 ? 3 : dz > 0 ? 2 : 0;
      }
    }
    const spineKeys = new Set(smelterSpineBelt.map((p) => tileKey(p.gx, p.gz)));
    smelterSpineTunnels = chosenIronRoute.tunnels.filter(
      (t) => spineKeys.has(tileKey(t.entry.gx, t.entry.gz)) && spineKeys.has(tileKey(t.exit.gx, t.exit.gz))
    );
    ironToHubTunnels = chosenIronRoute.tunnels.filter(
      (t) => !(spineKeys.has(tileKey(t.entry.gx, t.entry.gz)) && spineKeys.has(tileKey(t.exit.gx, t.exit.gz)))
    );
  }

  // 2. Extendable Gear Line Input Belt directly off Splitter right-out (14, 2) -> (1, 2) (open at lx=0 for infinite extension!)
  const gearInputBeltPoints: Array<[number, number]> = [];
  for (let x = 14; x >= 1; x--) gearInputBeltPoints.push([x, 2]);
  const gearInputBelt = buildStraightTransformedBelt(symA, gearInputBeltPoints);
  const gearInputFinalDir = transformHubDir(3, symA.rot, symA.mirrorX);

  // 3. Extendable Gear Line Output Belt (1, 8) -> (10, 8) into 50/50 Gear Bus Splitter at (11, 7..8).
  //    Splitter South output (12, 8) feeds Transport belt assembler (Unified) or Block B gear bus (Split);
  //    Splitter North output (12, 7) feeds Iron gear wheel Iron chest (14, 7).
  const gearOutputPts: Array<[number, number]> = [];
  for (let x = 1; x <= 10; x++) gearOutputPts.push([x, 8]);
  const gearOutputBelt = buildStraightTransformedBelt(symA, gearOutputPts);
  const gearOutputFinalDir = transformHubDir(1, symA.rot, symA.mirrorX);
  let gearSplitBranchBelt: GridCoord[] | null = null;
  let gearSplitBranchTunnels: PlannedTunnelPair[] = [];
  let gearSplitBranchFinalDir = transformHubDir(1, symB.rot, symB.mirrorX);
  if (isSplitHub && chosenSplitGearLink) {
    const blockBGearBus = buildStraightTransformedBelt(symB, [
      [8, 0],
      [9, 0],
      [10, 0],
      [11, 0],
      [12, 0],
    ]);
    gearSplitBranchBelt = concatBeltPaths(chosenSplitGearLink.path, blockBGearBus);
    gearSplitBranchTunnels = chosenSplitGearLink.tunnels;
    gearSplitBranchFinalDir = transformHubDir(1, symB.rot, symB.mirrorX);
  }

  // 4. Main Iron Plate Bus: (15, 2) -> (15, 14) -> (5, 14) (or Block A -> link -> Block B)
  let mainIronBusPath: GridCoord[];
  let mainIronBusTunnels: PlannedTunnelPair[] = [];
  const mainIronBusFinalDir = transformHubDir(0, symB.rot, symB.mirrorX);
  if (!isSplitHub) {
    const pts: Array<[number, number]> = [];
    for (let z = 2; z <= 14; z++) pts.push([15, z]);
    for (let x = 14; x >= 5; x--) pts.push([x, 14]);
    mainIronBusPath = buildStraightTransformedBelt(symA, pts);
  } else {
    const legA: Array<[number, number]> = [];
    for (let z = 2; z <= 8; z++) legA.push([15, z]);
    const legB: Array<[number, number]> = [];
    for (let x = 15; x >= 5; x--) legB.push([x, 6]);
    mainIronBusPath = concatBeltPaths(
      concatBeltPaths(buildStraightTransformedBelt(symA, legA), chosenSplitIronLink!.path),
      buildStraightTransformedBelt(symB, legB)
    );
    mainIronBusTunnels = chosenSplitIronLink!.tunnels;
  }

  // 5. Copper Plate Direct-Insertion Output -> Hub Copper Intake (0, 14) -> (3, 14)
  const fullCopperPlateBelt = concatBeltPaths(
    concatBeltPaths(chosenCopperArr.plateBelt, chosenCopperRoute.path),
    copperIntakeInternalBelt
  );
  const copperFinalDir = transformHubDir(0, symB.rot, symB.mirrorX);

  // Fallback Hub Iron plate Iron chest ONLY if the entire Iron belt was completely walled-in with zero side-tap
  const fallbackHubIronInsBuild = transformHubMachine(
    symA,
    'inserter',
    13,
    1,
    0,
    'Placing Iron plate chest Inserter',
    undefined,
    undefined,
    'Taps Iron plates off the Hub entrance into a handy pickup chest so we always have plates for crafting.'
  );
  const fallbackHubIronChestBuild = transformHubMachine(
    symA,
    'chest',
    13,
    0,
    0,
    'Placing Iron plate Iron chest',
    undefined,
    5,
    'Capping this Iron chest to 5 slots saves plates for hand-crafting while keeping the main bus moving.'
  );
  const canonicalIronInsBuild = ironSmelterInsBuild ?? fallbackHubIronInsBuild;
  const canonicalIronChestBuild = ironSmelterChestBuild ?? fallbackHubIronChestBuild;

  // --- Upstream repair manifests for Runner empty-chest self-repair ---
  // Last two entries are ALWAYS the canonical Iron plate chest's Inserter and Iron chest!
  const upstreamIronBuilds: PlannedMachineBuild[] = [];
  if (chosenAdoptedIronArr) {
    for (let i = 0; i < chosenAdoptedIronArr.pairs.length; i++) {
      const p = chosenAdoptedIronArr.pairs[i];
      upstreamIronBuilds.push(
        {
          kind: 'place_machine',
          label: `Iron Electric mining drill #${i + 1}`,
          machineType: 'drill',
          toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
          gx: p.drillGx,
          gz: p.drillGz,
          dir: p.dir,
        },
        {
          kind: 'place_machine',
          label: `Iron Electric furnace #${i + 1}`,
          machineType: 'furnace',
          toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.furnace,
          gx: p.furnaceGx,
          gz: p.furnaceGz,
          dir: p.dir,
        }
      );
    }
  } else if (chosenIronMiningArr && chosenIronSmelterArr) {
    for (let i = 0; i < chosenIronMiningArr.drills.length; i++) {
      const d = chosenIronMiningArr.drills[i];
      upstreamIronBuilds.push({
        kind: 'place_machine',
        label: `Iron Electric mining drill #${i + 1}`,
        machineType: 'drill',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
        gx: d.gx,
        gz: d.gz,
        dir: d.dir,
      });
    }
    if (chosenIronSmelterArr.splitter) {
      upstreamIronBuilds.push(chosenIronSmelterArr.splitter);
    }
    for (let i = 0; i < chosenIronSmelterArr.furnaces.length; i++) {
      upstreamIronBuilds.push(
        chosenIronSmelterArr.inputInserters[i],
        chosenIronSmelterArr.furnaces[i],
        chosenIronSmelterArr.outputInserters[i]
      );
    }
  }
  upstreamIronBuilds.push(canonicalIronInsBuild, canonicalIronChestBuild);

  const upstreamCopperBuilds: PlannedMachineBuild[] = [];
  for (let i = 0; i < chosenCopperArr.pairs.length; i++) {
    const p = chosenCopperArr.pairs[i];
    upstreamCopperBuilds.push(
      {
        kind: 'place_machine',
        label: `Copper Electric mining drill #${i + 1}`,
        machineType: 'drill',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
        gx: p.drillGx,
        gz: p.drillGz,
        dir: p.dir,
      },
      {
        kind: 'place_machine',
        label: `Copper Electric furnace #${i + 1}`,
        machineType: 'furnace',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.furnace,
        gx: p.furnaceGx,
        gz: p.furnaceGz,
        dir: p.dir,
      }
    );
  }
  upstreamCopperBuilds.push(copperChestInsBuild, copperSupplyChestBuild);

  const coalOutpostBuilds: PlannedMachineBuild[] = [];

  // --- Patch metadata ---
  const firstFeDrill = chosenAdoptedIronArr
    ? {
        gx: chosenAdoptedIronArr.pairs[0].drillGx,
        gz: chosenAdoptedIronArr.pairs[0].drillGz,
        dir: chosenAdoptedIronArr.pairs[0].dir,
        ejectTile: chosenAdoptedIronArr.pairs[0].ejectTile,
      }
    : chosenIronMiningArr!.drills[0];
  const firstCu = chosenCopperArr.pairs[0];
  const firstStoneDrill = stoneBootstrapOutpost.drills[0] ?? {
    gx: stoneBootstrapOutpost.chest.gx,
    gz: stoneBootstrapOutpost.chest.gz,
    dir: 2 as CapytorioDirection,
  };
  const coalFallbackTile: GridCoord = oreTiles.coal[0] ?? {
    gx: CAPYTORIO_LANDING_PAD_GX,
    gz: CAPYTORIO_LANDING_PAD_GZ,
  };
  const patches: Record<StarterResourceType, StarterPatchDiscovery> = {
    iron_ore: {
      resource: 'iron_ore',
      mineTile: pickHandMineTile(engine, oreTiles.iron_ore, allReserved) ?? oreTiles.iron_ore[0],
      drillGx: firstFeDrill.gx,
      drillGz: firstFeDrill.gz,
      drillDir: firstFeDrill.dir,
      ejectTile: firstFeDrill.ejectTile,
    },
    copper_ore: {
      resource: 'copper_ore',
      mineTile: pickHandMineTile(engine, oreTiles.copper_ore, allReserved) ?? oreTiles.copper_ore[0],
      drillGx: firstCu.drillGx,
      drillGz: firstCu.drillGz,
      drillDir: firstCu.dir,
      ejectTile: firstCu.ejectTile,
    },
    coal: {
      resource: 'coal',
      mineTile: pickHandMineTile(engine, oreTiles.coal, allReserved) ?? coalFallbackTile,
      drillGx: coalFallbackTile.gx,
      drillGz: coalFallbackTile.gz,
      drillDir: 2,
      ejectTile: coalFallbackTile,
    },
    stone: {
      resource: 'stone',
      mineTile: pickHandMineTile(engine, oreTiles.stone, allReserved) ?? oreTiles.stone[0],
      drillGx: firstStoneDrill.gx,
      drillGz: firstStoneDrill.gz,
      drillDir: firstStoneDrill.dir,
      ejectTile: stoneBootstrapOutpost.chest,
    },
  };

  const supplyChests = {
    stone: { gx: stoneBootstrapOutpost.chest.gx, gz: stoneBootstrapOutpost.chest.gz },
    ironPlate: { gx: canonicalIronChestBuild.gx, gz: canonicalIronChestBuild.gz },
    copperPlate: { gx: copperSupplyChestBuild.gx, gz: copperSupplyChestBuild.gz },
  };
  const outputChests = {
    ironGear: { gx: gearSupplyChestBuild.gx, gz: gearSupplyChestBuild.gz },
    transportBelt: { gx: beltChestBuild.gx, gz: beltChestBuild.gz },
    inserter: { gx: inserterChestBuild.gx, gz: inserterChestBuild.gz },
    stoneBrick: { gx: stoneBootstrapOutpost.brickChest.gx, gz: stoneBootstrapOutpost.brickChest.gz },
  };
  const assemblerTiles = {
    ironGear: [
      { gx: gearCol1Asm.gx, gz: gearCol1Asm.gz },
      { gx: gearCol2Asm.gx, gz: gearCol2Asm.gz },
      { gx: gearCol3Asm.gx, gz: gearCol3Asm.gz },
    ],
    transportBelt: { gx: beltAsmBuild.gx, gz: beltAsmBuild.gz },
    inserter: { gx: inserterAsmBuild.gx, gz: inserterAsmBuild.gz },
  };

  const standAnchor = mallPt(7, 14);
  const standTile = findDryStandTileNear(
    engine,
    allReserved,
    standAnchor.gx + CAPYTORIO_DIR_DX[transformHubDir(2, symB.rot, symB.mirrorX)] * 3,
    standAnchor.gz + CAPYTORIO_DIR_DZ[transformHubDir(2, symB.rot, symB.mirrorX)] * 3
  );

  // --- Phase 1: Collect UFO salvage -> Unified Stone Mining, Raw Stone Chest & Stone brick Smelter (Single Visit!) ---
  const phase1Actions: StarterTutorialAction[] = [
    {
      kind: 'collect_ufo',
      label: 'Collecting all starter items from UFO Landing Pad',
      thought:
        'First, let us gather the drills, electric furnaces, belts, inserters, and poles stowed in the UFO Landing Pad so we can start building right away without hand-crafting everything from scratch.',
    },
  ];
  if (stoneBootstrapOutpost.adopted) {
    phase1Actions.push({
      kind: 'adopt_existing',
      label: 'Adopting your existing Stone mining & Stone brick outpost',
      thought:
        'You already built a working Stone outpost here! Good factory builders reuse working infrastructure instead of tearing it down.',
      targetTile: stoneBootstrapOutpost.chest,
    });
  } else {
    for (let si = 0; si < stoneBootstrapOutpost.drills.length; si++) {
      const sd = stoneBootstrapOutpost.drills[si];
      phase1Actions.push({
        kind: 'place_machine',
        label: `Placing Stone Electric mining drill #${si + 1} (to belt)`,
        thought:
          si === 0
            ? 'Electric mining drills dig up Stone automatically using clean UFO power. Pointing the chute outward drops ore straight onto our upcoming belt.'
            : 'Adding a second Stone drill doubles our supply so we can stockpile raw Stone and bake Stone bricks at the exact same time.',
        machineType: 'drill',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
        gx: sd.gx,
        gz: sd.gz,
        dir: sd.dir,
      });
    }
    phase1Actions.push(
      {
        kind: 'drag_belt_line',
        label: 'Laying Stone output belt from drills',
        thought:
          'One shared belt collects Stone from both drills and carries it past our raw Stone chest straight to the Electric furnace.',
        path: stoneBootstrapOutpost.belt,
        finalDirOverride: stoneBootstrapOutpost.beltDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone chest Inserter',
        thought:
          'This inserter scoops raw Stone off the belt into a storage chest while letting the rest pass along to the brick furnace.',
        machineType: 'inserter',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
        gx: stoneBootstrapOutpost.inserter.gx,
        gz: stoneBootstrapOutpost.inserter.gz,
        dir: stoneBootstrapOutpost.beltDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone Iron chest (collects Stone)',
        thought:
          'Capping this chest to 5 slots keeps plenty of raw Stone ready for crafting furnaces and rails without draining the entire patch.',
        machineType: 'chest',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.chest,
        gx: stoneBootstrapOutpost.chest.gx,
        gz: stoneBootstrapOutpost.chest.gz,
        dir: stoneBootstrapOutpost.beltDir,
        chestSlotLimit: 5,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone -> Electric furnace Inserter',
        thought:
          'Feeds Stone from the belt into our Electric furnace so Stone bricks smelt automatically without any manual loading.',
        machineType: 'inserter',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
        gx: stoneBootstrapOutpost.foundryInserter.gx,
        gz: stoneBootstrapOutpost.foundryInserter.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone brick Electric furnace',
        thought:
          'Electric furnaces bake 2 Stone into 1 Stone brick using UFO electricity—no Coal fuel belts needed!',
        machineType: 'furnace',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.furnace,
        gx: stoneBootstrapOutpost.furnace.gx,
        gz: stoneBootstrapOutpost.furnace.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'drag_belt_line',
        label: 'Laying Stone brick output belt',
        thought:
          'Carries freshly baked Stone bricks out of the furnace mouth so they never back up inside the furnace.',
        path: stoneBootstrapOutpost.brickBelt,
        finalDirOverride: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone brick chest Inserter',
        thought:
          'Loads finished Stone bricks from the output belt into a dedicated storage chest.',
        machineType: 'inserter',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
        gx: stoneBootstrapOutpost.brickInserter.gx,
        gz: stoneBootstrapOutpost.brickInserter.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone brick Iron chest',
        thought:
          'Collects ready-to-use Stone bricks for paving factory paths and building mid-game structures.',
        machineType: 'chest',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.chest,
        gx: stoneBootstrapOutpost.brickChest.gx,
        gz: stoneBootstrapOutpost.brickChest.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      }
    );
  }

  // --- Phase 2: Scalable On-Patch Iron Mining Array -> Off-Patch Iron Smelting Array -> Plate Chest & Hub Bus ---
  const phase2Actions: StarterTutorialAction[] = [];
  if (chosenAdoptedIronArr) {
    for (let pi = 0; pi < chosenAdoptedIronArr.pairs.length; pi++) {
      const p = chosenAdoptedIronArr.pairs[pi];
      phase2Actions.push({
        kind: 'adopt_existing',
        label: `Adopting your existing Iron Smelter #${pi + 1}`,
        thought:
          'Your existing Iron smelter is already built here, so we will connect to it instead of tearing it down.',
        targetTile: { gx: p.furnaceGx, gz: p.furnaceGz },
      });
    }
  } else if (chosenIronMiningArr && chosenIronSmelterArr && chosenIronOreRoute) {
    // 2a. Scalable on-patch Iron mining column(s) — ZERO furnaces on the ore patch!
    for (let di = 0; di < chosenIronMiningArr.drills.length; di++) {
      const d = chosenIronMiningArr.drills[di];
      const num = di + 1;
      phase2Actions.push({
        kind: 'place_machine',
        label: `Placing Iron Electric mining drill #${num} (scalable mining row)`,
        thought:
          di === 0
            ? 'First, we place Electric mining drills on the Iron ore patch—and keep Electric furnaces OFF the ore! Leaving the patch clear of furnaces lets you add more miners across the entire patch later.'
            : di === 1
              ? 'Facing drill #2 across a 1-tile center belt fills both lanes of our Iron ore belt while packing drills tightly with zero wasted ore.'
              : `Repeating drill #${num} every 3 tiles down the shared belt shows how easily you can extend this column (or stamp parallel 7-tile rows) to cover 100% of the Iron patch.`,
        machineType: 'drill',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
        gx: d.gx,
        gz: d.gz,
        dir: d.dir,
      });
    }
    phase2Actions.push({
      kind: 'drag_belt_line',
      label: 'Dragging Iron ore belt to off-patch smelting array',
      thought:
        'One shared Iron ore belt gathers ore from both rows of drills and carries it cleanly off the ore patch to our dedicated smelting area, leaving the tail open for future drills.',
      path: fullIronOreBelt,
      tunnels: ironOreBeltTunnels.length > 0 ? ironOreBeltTunnels : undefined,
      finalDirOverride: chosenIronSmelterArr.intakeDir,
    });

    // 2b. Separate off-patch scalable Electric smelting column
    if (chosenIronSmelterArr.splitter) {
      phase2Actions.push(chosenIronSmelterArr.splitter);
    }
    for (let bi = 0; bi < chosenIronSmelterArr.oreBelts.length; bi++) {
      const ob = chosenIronSmelterArr.oreBelts[bi];
      phase2Actions.push({
        kind: 'drag_belt_line',
        label: ob.label,
        thought: ob.thought,
        path: ob.path,
        finalDirOverride: ob.finalDir,
      });
    }
    for (let fi = 0; fi < chosenIronSmelterArr.furnaces.length; fi++) {
      phase2Actions.push(
        chosenIronSmelterArr.inputInserters[fi],
        chosenIronSmelterArr.furnaces[fi],
        chosenIronSmelterArr.outputInserters[fi]
      );
    }
  }
  if (ironSmelterInsBuild && ironSmelterChestBuild && smelterSpineBelt.length > 0) {
    phase2Actions.push(
      {
        kind: 'drag_belt_line',
        label: 'Laying Iron smelting array plate output belt',
        thought:
          chosenIronSmelterArr?.layout === 'double_row'
            ? 'A shared center output belt collects hot Iron plates from both furnace rows—left furnaces fill one lane and right furnaces fill the other!'
            : 'A clean parallel output belt collects hot Iron plates from every off-patch Electric furnace in our extendable smelting row.',
        path: smelterSpineBelt,
        tunnels: smelterSpineTunnels.length > 0 ? smelterSpineTunnels : undefined,
        finalDirOverride: smelterSpineFinalDir,
      },
      ironSmelterInsBuild,
      ironSmelterChestBuild,
      {
        kind: 'drag_belt_line',
        label: 'Dragging Iron plate output belt to Starter Hub',
        thought:
          'This main Iron plate bus carries smelted plates from our off-patch smelting array straight into the Starter Hub Splitter, using Underground belts if anything stands in the way.',
        path: ironToHubBelt,
        tunnels: ironToHubTunnels.length > 0 ? ironToHubTunnels : undefined,
        finalDirOverride: ironIntakeFinalDir,
      },
      ironSplitterBuild
    );
  } else {
    phase2Actions.push(
      {
        kind: 'drag_belt_line',
        label: 'Dragging Iron plate output belt to Starter Hub',
        thought:
          'This main Iron plate bus carries smelted plates from our off-patch smelting array straight into the Starter Hub Splitter.',
        path: fullIronPlateBelt,
        tunnels: chosenIronRoute.tunnels.length > 0 ? chosenIronRoute.tunnels : undefined,
        finalDirOverride: ironIntakeFinalDir,
      },
      ironSplitterBuild,
      {
        kind: 'drag_belt_line',
        label: 'Connecting Splitter branch to Iron plate Iron chest',
        thought:
          'Routes one branch of the Iron Splitter past a pickup chest so plates stay handy for pocket-crafting.',
        path: buildStraightTransformedBelt(symA, [
          [14, 2],
          [13, 2],
        ]),
        finalDirOverride: gearInputFinalDir,
      },
      fallbackHubIronInsBuild,
      fallbackHubIronChestBuild
    );
  }

  // --- Phase 3: Direct-Insertion Copper Smelting & Iron chest ---
  const phase3Actions: StarterTutorialAction[] = [];
  for (let pi = 0; pi < chosenCopperArr.pairs.length; pi++) {
    const p = chosenCopperArr.pairs[pi];
    if (p.adopted) {
      phase3Actions.push({
        kind: 'adopt_existing',
        label: `Adopting your existing Copper direct smelter #${pi + 1}`,
        thought:
          'Reusing your existing Copper smelter keeps your layout intact while feeding our upcoming Electronic circuit line.',
        targetTile: { gx: p.furnaceGx, gz: p.furnaceGz },
      });
    } else {
      phase3Actions.push(
        {
          kind: 'place_machine',
          label: `Placing Copper Electric mining drill #${pi + 1} (direct insertion)`,
          thought:
            'Copper is essential for Copper cables, Electronic circuits, and Electric poles. Because we only need a smaller starter Copper trickle right now, we keep this compact with direct insertion.',
          machineType: 'drill',
          toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
          gx: p.drillGx,
          gz: p.drillGz,
          dir: p.dir,
        },
        {
          kind: 'place_machine',
          label: `Placing Copper Electric furnace #${pi + 1} (direct insertion)`,
          thought:
            'Direct insertion turns raw Copper ore straight into Copper plates with zero extra moving parts between drill and furnace.',
          machineType: 'furnace',
          toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.furnace,
          gx: p.furnaceGx,
          gz: p.furnaceGz,
          dir: p.dir,
        }
      );
    }
  }
  phase3Actions.push(
    {
      kind: 'drag_belt_line',
      label: 'Dragging Copper plate belt to Starter Hub',
      thought:
        'Bringing Copper plates directly to the Mall entrance lets us craft Copper cables and Electronic circuits right next to the Main Iron bus.',
      path: fullCopperPlateBelt,
      tunnels: chosenCopperRoute.tunnels.length > 0 ? chosenCopperRoute.tunnels : undefined,
      finalDirOverride: copperFinalDir,
    },
    copperChestInsBuild,
    copperSupplyChestBuild
  );

  // --- Phase 4: Extendable 3-Assembler Iron gear wheel production line (spatial column sweep!) ---
  const phase4Actions: StarterTutorialAction[] = [
    {
      kind: 'drag_belt_line',
      label: 'Dragging extendable Iron gear wheel input belt',
      thought:
        'Running one straight Iron input belt along the top of our Gear row lets every assembler sip plates from the same line—and you can extend this belt further later!',
      path: gearInputBelt,
      finalDirOverride: gearInputFinalDir,
    },
    // Column 1 sweep (Input Inserter -> Gear Assembler -> Output Inserter)
    gearCol1In,
    gearCol1Asm,
    gearCol1Out,
    // Column 2 sweep
    gearCol2In,
    gearCol2Asm,
    gearCol2Out,
    // Column 3 sweep
    gearCol3In,
    gearCol3Asm,
    gearCol3Out,
    {
      kind: 'drag_belt_line',
      label: 'Dragging extendable Iron gear wheel output belt',
      thought:
        'A parallel output belt catches finished Iron gear wheels from all 3 assemblers and routes them into our 50/50 Gear Splitter.',
      path: gearOutputBelt,
      finalDirOverride: gearOutputFinalDir,
    },
    gearBusSplitterBuild,
    gearChestBranchBeltBuild,
    gearChestInsBuild,
    gearSupplyChestBuild,
    ...(gearSplitBranchBelt
      ? [
          {
            kind: 'drag_belt_line' as const,
            label: 'Dragging Iron gear wheel bus to Starter Mall',
            thought:
              'Carries our second Gear lane cleanly over to the Starter Mall where Transport belts and Inserters both need Iron gear wheels.',
            path: gearSplitBranchBelt,
            tunnels: gearSplitBranchTunnels.length > 0 ? gearSplitBranchTunnels : undefined,
            finalDirOverride: gearSplitBranchFinalDir,
          },
        ]
      : [gearBeltBranchBuild]),
  ];

  // --- Phase 5: Main Iron Plate Bus & Automate Transport belts ---
  const phase5Actions: StarterTutorialAction[] = [
    {
      kind: 'drag_belt_line',
      label: 'Dragging Main Iron plate bus to Starter Mall',
      thought:
        'A clean straight Iron plate bus along the bottom of the Mall supplies Electronic circuits, Inserters, and Transport belts all from one easy-to-follow line.',
      path: mainIronBusPath,
      tunnels: mainIronBusTunnels.length > 0 ? mainIronBusTunnels : undefined,
      finalDirOverride: mainIronBusFinalDir,
    },
    beltAsmBuild,
    gearToBeltArm,
    ironToBeltArm,
    beltChestBuild,
  ];

  // --- Phase 6: Automate Copper cables, Electronic circuits & Inserters (spatial West-to-East sweep) ---
  const phase6Actions: StarterTutorialAction[] = [
    // Station 1: Copper cable
    copperCableInsBuild,
    cableAsmBuild,
    cableToCircuitIns,
    // Station 2: Electronic circuits
    ironToCircuitIns,
    circuitAsmBuild,
    circuitToInsArm,
    // Station 3: Inserters + Iron chest
    gearToInsArm,
    ironToInsArm,
    inserterAsmBuild,
    inserterChestBuild,
  ];

  // --- Automatic Outpost Power-Line Planning (Small electric poles wired to UFO Landing Pad hub) ---
  // Reserve ONLY actual placed machine footprints, belt/tunnel tiles, and standTile (not coarse Hub bounding boxes)
  // so Small electric poles fit cleanly into open 1x1 lanes inside the Starter Hub without ever blocking belts/machines.
  const poleOccupiedKeys = new Set<string>();
  poleOccupiedKeys.add(tileKey(standTile.gx, standTile.gz));
  const reserveActionTiles = (actions: readonly StarterTutorialAction[]): void => {
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (a.kind === 'place_machine') {
        const fp = getCapytorioFootprint(a.machineType, a.toolId, a.dir);
        reserveRect(poleOccupiedKeys, a.gx, a.gz, fp.width, fp.height);
      } else if (a.kind === 'drag_belt_line') {
        for (let k = 0; k < a.path.length; k++) {
          poleOccupiedKeys.add(tileKey(a.path[k].gx, a.path[k].gz));
        }
        if (a.tunnels) {
          for (let k = 0; k < a.tunnels.length; k++) {
            poleOccupiedKeys.add(tileKey(a.tunnels[k].entry.gx, a.tunnels[k].entry.gz));
            poleOccupiedKeys.add(tileKey(a.tunnels[k].exit.gx, a.tunnels[k].exit.gz));
          }
        }
      }
    }
  };
  const allPhaseActionLists: Array<{ list: StarterTutorialAction[]; label: string }> = [
    { list: phase1Actions, label: 'Stone outpost' },
    { list: phase2Actions, label: 'Iron smelter' },
    { list: phase3Actions, label: 'Copper smelter' },
    { list: phase4Actions, label: 'Gear line' },
    { list: phase5Actions, label: 'Belt mall' },
    { list: phase6Actions, label: 'Circuit & Inserter mall' },
  ];
  for (let i = 0; i < allPhaseActionLists.length; i++) {
    reserveActionTiles(allPhaseActionLists[i].list);
  }

  const hubSpec = CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC;
  const tmpPoleBounds: PoleSupplyBounds = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0, cx: 0, cz: 0 };
  computePoleSupplyBounds(
    CAPYTORIO_LANDING_PAD_GX - 1,
    CAPYTORIO_LANDING_PAD_GZ - 1,
    3,
    3,
    hubSpec.supplyAreaDistance + 0.5,
    tmpPoleBounds
  );
  const poweredNodes: PlannedPowerNode[] = [
    {
      cx: CAPYTORIO_LANDING_PAD_GX,
      cz: CAPYTORIO_LANDING_PAD_GZ,
      minGx: tmpPoleBounds.minGx,
      maxGx: tmpPoleBounds.maxGx,
      minGz: tmpPoleBounds.minGz,
      maxGz: tmpPoleBounds.maxGz,
      wireReach: hubSpec.maxWireDistance,
      isHub: true,
    },
  ];
  // Seed any already-placed electric poles on network 1 (UFO Landing Pad network)
  for (let i = 0; i < engine.electricNetwork.nodes.length; i++) {
    const existingNode = engine.electricNetwork.nodes[i];
    if (existingNode.networkId !== 1 || existingNode.nodeId < 0) continue;
    poweredNodes.push({
      cx: existingNode.cx,
      cz: existingNode.cz,
      minGx: existingNode.minSupplyGx,
      maxGx: existingNode.maxSupplyGx,
      minGz: existingNode.minSupplyGz,
      maxGz: existingNode.maxSupplyGz,
      wireReach: existingNode.maxWireDistance,
      isHub: false,
      toolId: (existingNode.variantId as TutorialElectricPoleId) ?? 'small_electric_pole',
    });
  }

  const poleBudget = createTutorialPoleBudget(engine);

  const isMachineCoveredByNodes = (gx: number, gz: number, w: number, h: number): boolean => {
    for (let i = 0; i < poweredNodes.length; i++) {
      const pn = poweredNodes[i];
      if (doesFootprintOverlapSupplyBounds(gx, gz, w, h, pn.minGx, pn.maxGx, pn.minGz, pn.maxGz)) {
        return true;
      }
    }
    return false;
  };

  const addPlannedPole = (
    targetList: StarterTutorialAction[],
    gx: number,
    gz: number,
    toolId: TutorialElectricPoleId,
    label: string,
    thought: string
  ): PlannedPowerNode => {
    reservePoleFootprint(poleOccupiedKeys, gx, gz, toolId);
    if (Number.isFinite(poleBudget[toolId])) {
      poleBudget[toolId] = Math.max(0, poleBudget[toolId] - 1);
    }
    const node = createPlannedPowerNode(gx, gz, toolId);
    poweredNodes.push(node);
    targetList.push({
      kind: 'place_machine',
      label,
      thought,
      machineType: 'chest',
      toolId,
      gx,
      gz,
      dir: 0,
    });
    return node;
  };

  for (let pIdx = 0; pIdx < allPhaseActionLists.length; pIdx++) {
    const { list, label: phaseLabel } = allPhaseActionLists[pIdx];
    const electricBuildings: Array<{ gx: number; gz: number; w: number; h: number }> = [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.kind !== 'place_machine') continue;
      if (!doesCapytorioMachineRequireElectricPower({ type: a.machineType, variantItemId: a.toolId })) {
        continue;
      }
      const fp = getCapytorioFootprint(a.machineType, a.toolId, a.dir);
      electricBuildings.push({ gx: a.gx, gz: a.gz, w: fp.width, h: fp.height });
    }
    // Also ensure adopted Stone/Iron/Copper outposts have power coverage
    if (pIdx === 0 && stoneBootstrapOutpost.adopted) {
      for (let i = 0; i < stoneBootstrapOutpost.drills.length; i++) {
        electricBuildings.push({ gx: stoneBootstrapOutpost.drills[i].gx, gz: stoneBootstrapOutpost.drills[i].gz, w: 3, h: 3 });
      }
      electricBuildings.push({ gx: stoneBootstrapOutpost.furnace.gx, gz: stoneBootstrapOutpost.furnace.gz, w: 3, h: 3 });
    } else if (pIdx === 1 && chosenAdoptedIronArr) {
      for (let i = 0; i < chosenAdoptedIronArr.pairs.length; i++) {
        const p = chosenAdoptedIronArr.pairs[i];
        if (!p.adopted) continue;
        electricBuildings.push({ gx: p.drillGx, gz: p.drillGz, w: 3, h: 3 });
        electricBuildings.push({
          gx: p.furnaceGx,
          gz: p.furnaceGz,
          w: p.furnaceWidth ?? 3,
          h: p.furnaceHeight ?? 3,
        });
      }
    } else if (pIdx === 2) {
      for (let i = 0; i < chosenCopperArr.pairs.length; i++) {
        const p = chosenCopperArr.pairs[i];
        if (!p.adopted) continue;
        electricBuildings.push({ gx: p.drillGx, gz: p.drillGz, w: 3, h: 3 });
        electricBuildings.push({
          gx: p.furnaceGx,
          gz: p.furnaceGz,
          w: p.furnaceWidth ?? 3,
          h: p.furnaceHeight ?? 3,
        });
      }
    }

    for (let guard = 0; guard < 24; guard++) {
      const uncovered = electricBuildings.filter((b) => !isMachineCoveredByNodes(b.gx, b.gz, b.w, b.h));
      if (uncovered.length === 0) break;

      const bestPole = pickBestCoveragePole(
        engine,
        uncovered,
        poweredNodes,
        poleOccupiedKeys,
        poleBudget
      );
      if (!bestPole) break;

      const destCenter = getTutorialPoleCenter(bestPole.gx, bestPole.gz, bestPole.toolId);
      const destSpec = CAPYTORIO_ELECTRIC_POLE_SPECS[bestPole.toolId];
      // Temporarily reserve destination pole footprint & decrement its budget so bridge never overlaps or overspends it
      const bridgeOccupied = new Set(poleOccupiedKeys);
      reservePoleFootprint(bridgeOccupied, bestPole.gx, bestPole.gz, bestPole.toolId);
      const bridgeBudget = {
        ...poleBudget,
        [bestPole.toolId]: Number.isFinite(poleBudget[bestPole.toolId])
          ? Math.max(0, poleBudget[bestPole.toolId] - 1)
          : Infinity,
      };
      const bridge = planMultiTierPoleBridge(
        engine,
        poweredNodes,
        destCenter.cx,
        destCenter.cz,
        destSpec.maxWireDistance,
        bridgeOccupied,
        bridgeBudget
      );
      if (bridge === null) {
        // Reserve failed tile so next iteration can pick an alternate connected pole site
        poleOccupiedKeys.add(tileKey(bestPole.gx, bestPole.gz));
        continue;
      }
      for (let bi = 0; bi < bridge.length; bi++) {
        const bp = bridge[bi];
        const poleName = formatTutorialPoleDisplayName(bp.toolId);
        addPlannedPole(
          list,
          bp.gx,
          bp.gz,
          bp.toolId,
          `Wiring ${poleName} to ${phaseLabel}`,
          `Placing a ${poleName} extends copper wire from the UFO Landing Pad hub toward our ${phaseLabel} so clean power reaches every outpost.`
        );
      }
      const coverPoleName = formatTutorialPoleDisplayName(bestPole.toolId);
      addPlannedPole(
        list,
        bestPole.gx,
        bestPole.gz,
        bestPole.toolId,
        `Placing ${coverPoleName} (${phaseLabel})`,
        `Placing a ${coverPoleName} right beside these ${phaseLabel} machines blankets them inside its blue power supply area so everything switches on.`
      );
    }
  }

  const phases: StarterTutorialPhase[] = [
    {
      id: 'ufo_salvage_and_stone_outpost',
      title: 'Salvage UFO, Stone chest & Brick smelter',
      summary:
        'Goal: Gather starter gear from the UFO Landing Pad, then automate Stone and Stone bricks in one trip so raw building materials stockpile while we build the rest of the base.',
      actions: phase1Actions,
    },
    {
      id: 'iron_mining_and_smelting',
      title: 'Scalable Iron mining & off-patch smelting',
      summary:
        'Goal: Keep Electric furnaces OFF the Iron ore patch! Build a scalable mining row on the ore patch so you can easily add miners to cover the whole patch, belt raw Iron ore to a separate off-patch Electric smelting array, fill a buffer chest, and route plates to our Hub Splitter.',
      actions: phase2Actions,
    },
    {
      id: 'copper_direct_smelting',
      title: 'Direct-insertion Copper smelting & chest',
      summary:
        'Goal: Set up compact direct-insertion Copper smelters and route Copper plates straight to the Mall so Copper cables and Electronic circuits have a dedicated, unblocked supply.',
      actions: phase3Actions,
    },
    {
      id: 'extendable_gear_line',
      title: 'Extendable Iron gear wheel production line',
      summary:
        'Goal: Turn half of our Iron bus into Iron gear wheels using a neat 3-assembler modular row. Because input and output belts run parallel, you can extend this row anytime as your factory grows.',
      actions: phase4Actions,
    },
    {
      id: 'automate_belts',
      title: 'Main Iron bus & Transport belts',
      summary:
        'Goal: Run a straight Main Iron plate bus along the bottom of the Starter Mall so Transport belts craft automatically from Iron plates and Gears into a capped Iron chest.',
      actions: phase5Actions,
    },
    {
      id: 'automate_inserters',
      title: 'Automate Electronic circuits & Inserters',
      summary:
        'Goal: Chain Copper cables -> Electronic circuits -> Inserters using direct insertion between assemblers, keeping bulky Copper cables off the belts and automating Inserters for expansion.',
      actions: phase6Actions,
    },
    {
      id: 'verify_live_factory',
      title: 'Starter Factory Online',
      summary:
        'Goal: Step back, watch ore smelt and flow down the belts, and confirm Iron gear wheels, Transport belts, Inserters, and Stone bricks all reach their chests cleanly.',
      actions: [
        {
          kind: 'verify_output',
          label: 'Waiting for Iron gear wheels, Transport belts & Inserters to reach Iron chests',
          thought:
            'Every machine is wired and running! Let us stand back and watch the full chain—from ore drills to off-patch smelters to assemblers—deliver finished parts into our pickup chests.',
          standTile,
          chestTiles: outputChests,
        },
      ],
    },
  ];

  const ironFurnaceTiles: GridCoord[] = chosenAdoptedIronArr
    ? chosenAdoptedIronArr.pairs.map((p) => ({ gx: p.furnaceGx, gz: p.furnaceGz }))
    : chosenIronSmelterArr!.furnaces.map((f) => ({ gx: f.gx, gz: f.gz }));

  return {
    ok: true,
    plan: {
      patches,
      hubOrigin: { gx: symA.originGx, gz: symA.originGz },
      hubRotation: symA.rot,
      hubMirrored: symA.mirrorX,
      splitHub: isSplitHub,
      stoneBootstrapDrills: stoneBootstrapOutpost.drills,
      ironMiningDrills: chosenIronMiningArr ? chosenIronMiningArr.drills : [],
      ironOreBeltPath: fullIronOreBelt,
      ironOreBeltTunnels,
      ironSmelterArray: chosenIronSmelterArr,
      ironSmelterPairs: chosenAdoptedIronArr ? chosenAdoptedIronArr.pairs : [],
      copperSmelterPairs: chosenCopperArr.pairs,
      ironFurnaceTiles,
      copperFurnaceTile: { gx: firstCu.furnaceGx, gz: firstCu.furnaceGz },
      coalGeneratorTile,
      stoneFurnaceTile: stoneBootstrapOutpost.furnace,
      supplyChests,
      outputChests,
      assemblerTiles,
      ironBeltPath: fullIronPlateBelt,
      ironBeltTunnels: chosenIronRoute.tunnels,
      copperBeltPath: fullCopperPlateBelt,
      copperBeltTunnels: chosenCopperRoute.tunnels,
      upstreamIronBuilds,
      upstreamCopperBuilds,
      coalOutpostBuilds,
      coalPatchTiles: oreTiles.coal.slice(0, 64),
      adoptedPlayerMachines: adopted.adoptedCount,
      adoptedCoalPower,
      adoptedStoneOutpost,
      phases,
    },
  };
}
