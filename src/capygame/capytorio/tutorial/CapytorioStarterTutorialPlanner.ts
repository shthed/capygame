// Pure Deterministic Capytorio Smart Starter-Factory Spatial Planner
// Zero Three.js dependencies — 100% unit-testable via node:test across any Capys World map seed.

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  doesCapytorioMachineRequireElectricPower,
  getCapytorioFootprint,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from '../networks/CapytorioElectricNetwork';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTile,
} from '../core/CapytorioLogisticsMath';
import {
  sampleCapytorioBaseResource,
} from '../mapgen/CapytorioTerrainGen';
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
import {
  STARTER_RESOURCE_TYPES,
  computeMachineSizeForDir,
  createHubSymmetry,
  isDryTile,
  isLandingPadApron,
  isLandingPadCenter,
  isRectAvailable,
  isTileAvailable,
  manhattan,
  reserveRect,
  tileKey,
  transformHubDir,
  transformHubMachine,
  transformHubPoint,
  type GridCoord,
  type HubSymmetryTransform,
  type PlannedAdoptExisting,
  type PlannedBeltDrag,
  type PlannedCollectUfo,
  type PlannedCopyPasteModule,
  type PlannedCopyPasteStampTarget,
  type PlannedFuelGenerator,
  computeAllowedOreExitTiles,
  type PlannedHandMine,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
  type PlannedVerifyOutput,
  type StarterResourceType,
} from './CapytorioTutorialSpatialCore';
import {
  DEFAULT_MODULE_CLEARANCE_TILES,
  computeRectGap,
  detectLiveFactoryZones,
} from './CapytorioTutorialZonePlanner';
import type { WorldRect } from './CapytorioTutorialSpatialCore';
import {
  findNearestWalkableHeroTile,
  hasClearHeroLineOfSight,
  isHeroWalkTileSolid,
  routeBeltWithTunnels,
  routeOrthogonalBeltPath,
  routeWalkableHeroPath,
  type BeltRouteWithTunnelsResult,
} from './CapytorioTutorialRouters';

export {
  STARTER_RESOURCE_TYPES,
  computeMachineSizeForDir,
  createHubSymmetry,
  findNearestWalkableHeroTile,
  hasClearHeroLineOfSight,
  isHeroWalkTileSolid,
  routeBeltWithTunnels,
  routeOrthogonalBeltPath,
  routeWalkableHeroPath,
  tileKey,
  transformHubDir,
  transformHubMachine,
  transformHubPoint,
  type BeltRouteWithTunnelsResult,
  type GridCoord,
  type HubSymmetryTransform,
  type PlannedAdoptExisting,
  type PlannedBeltDrag,
  type PlannedCollectUfo,
  type PlannedCopyPasteModule,
  type PlannedCopyPasteStampTarget,
  type PlannedFuelGenerator,
  type PlannedHandMine,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
  type PlannedVerifyOutput,
  type StarterResourceType,
};

/** Yellow transport belt capacity: 1.65 tiles/s × 8 items/tile = 13.2 items/s. */
export const STARTER_FULL_BELT_ITEMS_PER_SEC = 13.2;
/** Electric mining drill output rate (~0.55 ore/s); 24 drills saturate one full yellow belt. */
export const STARTER_ELECTRIC_DRILL_ORE_PER_SEC = 0.55;
export const STARTER_FULL_BELT_TARGET_DRILLS = 24;
/** Electric furnace plate throughput (craftingSpeed 2.0 / 3.2s craft time = 0.625 plates/s). */
export const STARTER_ELECTRIC_FURNACE_PLATES_PER_SEC = 0.625;

/**
 * Computes an even double-row Electric furnace count that processes the full ore output of
 * `drillCount` Electric mining drills (capped at 24 furnaces = 12 pairs for a full yellow belt).
 */
export function computeMatchedSmelterFurnaceCount(drillCount: number): number {
  const needed =
    (Math.max(1, drillCount) * STARTER_ELECTRIC_DRILL_ORE_PER_SEC) /
    STARTER_ELECTRIC_FURNACE_PLATES_PER_SEC;
  const evenCount = Math.ceil(needed / 2) * 2;
  return Math.min(24, Math.max(4, evenCount));
}

export type StarterTutorialAction =
  | PlannedCollectUfo
  | PlannedAdoptExisting
  | PlannedMachineBuild
  | PlannedBeltDrag
  | PlannedCopyPasteModule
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

export interface OffPatchIronSmelterCopyPastePlan {
  firstModuleOreBelts: OffPatchIronSmelterOreBeltPlan[];
  firstModulePlateBelt: GridCoord[];
  firstModulePoles: PlannedMachineBuild[];
  copyPasteAction: PlannedCopyPasteModule;
  trailingFurnaceIndices: number[];
  trailingOreBelts: OffPatchIronSmelterOreBeltPlan[];
  trailingPlateBelt: GridCoord[];
}

export interface OffPatchIronSmelterArrayPlan {
  resource: 'iron_ore' | 'copper_ore';
  layout: 'double_row' | 'single_row';
  originGx: number;
  originGz: number;
  boxW: number;
  boxH: number;
  flowDir: CapytorioDirection;
  mirrored: boolean;
  oreOverlap: number;
  intakeTile: GridCoord;
  intakeDir: CapytorioDirection;
  splitter?: PlannedMachineBuild;
  oreBelts: OffPatchIronSmelterOreBeltPlan[];
  inputInserters: PlannedMachineBuild[];
  furnaces: PlannedMachineBuild[];
  outputInserters: PlannedMachineBuild[];
  plateBelt: GridCoord[];
  plateBeltTunnels: PlannedTunnelPair[];
  bufferInserter?: PlannedMachineBuild;
  bufferChest?: PlannedMachineBuild;
  exitTile: GridCoord;
  plateDir: CapytorioDirection;
  /** Open direction along which players can stamp more furnace rows without moving belts or chests */
  expansionDir: CapytorioDirection;
  /** Open tiles beyond the expandable end reserved softly so power poles stay to the sides */
  expansionClearanceTiles: GridCoord[];
  /** First tile on the open expansion front (`lx = 0, lz = bottomZ + 1`) for zero-allocation corridor checks */
  expansionFrontStart: GridCoord;
  /** Perpendicular unit step along the open expansion front (`+lx` in world coordinates) */
  expansionFrontPerpDx: number;
  expansionFrontPerpDz: number;
  /** Width of the smelting column across the open expansion front (`13` for double_row, `7` for single_row) */
  expansionFrontWidth: number;
  /** Matching mining exit tileKey when aligned straight-ahead of the mining array */
  alignedExitKey?: string;
  /** Normalized radial dot product of `expansionDir` vs `(headCenter - landingPad)` (> 0 = outward away from factory core) */
  outwardAlignment?: number;
  /** Optional Copy (Ctrl+C) & Paste (Ctrl+V) expansion blueprint plan for double-row 8+ furnace arrays */
  copyPasteBuild?: OffPatchIronSmelterCopyPastePlan;
}

export type OffPatchSmelterArrayPlan = OffPatchIronSmelterArrayPlan;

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
  /** Scalable on-patch Copper mining drills feeding a shared Copper ore belt (no furnaces on Copper ore) */
  copperMiningDrills: IronMiningDrillPlan[];
  /** Full Copper ore transport belt path from the Copper mining array to the off-patch Copper smelting array */
  copperOreBeltPath: GridCoord[];
  copperOreBeltTunnels: PlannedTunnelPair[];
  /** Separate scalable off-patch Copper smelting array (null only when adopting pre-existing player direct smelters) */
  copperSmelterArray: OffPatchIronSmelterArrayPlan | null;
  ironSmelterPairs: DirectSmelterPairPlan[];
  copperSmelterPairs: DirectSmelterPairPlan[];
  ironFurnaceTiles: GridCoord[];
  copperFurnaceTiles: GridCoord[];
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
    assemblingMachine1?: GridCoord;
    electricMiningDrill?: GridCoord;
  };
  assemblerTiles: {
    ironGear: GridCoord[];
    transportBelt: GridCoord;
    inserter: GridCoord;
    assemblingMachine1?: GridCoord;
    electricMiningDrill?: GridCoord;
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

const UNIFIED_HUB_W = 17;
const UNIFIED_HUB_H = 20;
const SPLIT_BLOCK_A_W = 17;
const SPLIT_BLOCK_A_H = 9;
const SPLIT_BLOCK_B_W = 17;
const SPLIT_BLOCK_B_H = 7;
const DEFAULT_SCAN_RADIUS = 148;


/**
 * Checks whether a 3x3 drill placed at (gx, gz) will extract `targetResource` first
 * (matching CapytorioFactoryEngine.findFirstOreInFootprint scan order) and counts matching ore tiles.
 */
function evaluateDrillOreMatch(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  targetResource: StarterResourceType,
  allowMixed: boolean = false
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
    valid: matchingTiles > 0 && (allowMixed || otherSolidTiles === 0),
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
  existingMining?: ExistingMiningLine | null;
  existingSmelting?: ExistingSmeltingLine | null;
}

interface ScalableIronMiningArrayCandidate {
  drills: IronMiningDrillPlan[];
  oreBelt: GridCoord[];
  /** Parallel auxiliary mining-column belts that side-load cleanly onto the primary `oreBelt` */
  auxBelts?: Array<{ path: GridCoord[]; finalDir: CapytorioDirection }>;
  exitTile: GridCoord;
  beltDir: CapytorioDirection;
  symmetric: boolean;
  score: number;
  expansionClearanceTiles: GridCoord[];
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
 * expands existing infrastructure instead of constructing redundant duplicates.
 */
interface ExistingMiningLine {
  resource: 'iron_ore' | 'copper_ore';
  drills: IronMiningDrillPlan[];
  axis: 'vertical' | 'horizontal';
  spineCoord: number;
  beltDir: CapytorioDirection;
  minAnchor: number;
  maxAnchor: number;
  beltMinCoord: number;
  beltMaxCoord: number;
  exitTile: GridCoord;
}

interface ExistingSmeltingLine {
  resource: 'iron_ore' | 'copper_ore';
  layout: 'double_row' | 'single_row';
  plateAxis: 'vertical' | 'horizontal';
  plateCoord: number;
  plateDir: CapytorioDirection;
  expDir: CapytorioDirection;
  hasNegSide: boolean;
  hasPosSide: boolean;
  furnaces: GridCoord[];
  lastRowAnchor: number;
  negOreCoord: number;
  posOreCoord: number;
  negOreTailCoord: number;
  posOreTailCoord: number;
  plateTailCoord: number;
  bufferChest: GridCoord | null;
  bufferInserter: GridCoord | null;
  exitTile: GridCoord;
}

interface ExistingStarterHub {
  gearAssemblers: GridCoord[];
  gearChest: GridCoord;
  beltAssembler: GridCoord;
  beltChest: GridCoord;
  inserterAssembler: GridCoord;
  inserterChest: GridCoord;
}

interface MiningLineExpansionPlan {
  newDrills: IronMiningDrillPlan[];
  extensionBelt: GridCoord[];
  beltDir: CapytorioDirection;
  expansionClearanceTiles: GridCoord[];
}

interface SmeltingLineExpansionPlan {
  oreBelts: OffPatchIronSmelterOreBeltPlan[];
  inputInserters: PlannedMachineBuild[];
  furnaces: PlannedMachineBuild[];
  outputInserters: PlannedMachineBuild[];
  plateBeltExtension: GridCoord[];
  plateDir: CapytorioDirection;
  expansionClearanceTiles: GridCoord[];
}

interface AdoptedPlayerFactory {
  coalGenerator: CapytorioMachine | null;
  stoneBootstrap: StoneBootstrapOutpostPlacement | null;
  stoneOutpost: DirectStoneOutpostPlacement | null;
  ironDirectPairs: DirectSmelterPairPlan[];
  copperDirectPairs: DirectSmelterPairPlan[];
  ironMiningLine: ExistingMiningLine | null;
  copperMiningLine: ExistingMiningLine | null;
  ironSmeltingLine: ExistingSmeltingLine | null;
  copperSmeltingLine: ExistingSmeltingLine | null;
  starterHub: ExistingStarterHub | null;
  adoptedCount: number;
}

function getSplitterOutputTiles(m: CapytorioMachine): [GridCoord, GridCoord] {
  const dx = CAPYTORIO_DIR_DX[m.dir];
  const dz = CAPYTORIO_DIR_DZ[m.dir];
  if (m.dir === 0 || m.dir === 2) {
    return [
      { gx: m.gx + dx, gz: m.gz + dz },
      { gx: m.gx + 1 + dx, gz: m.gz + dz },
    ];
  }
  return [
    { gx: m.gx + dx, gz: m.gz + dz },
    { gx: m.gx + dx, gz: m.gz + 1 + dz },
  ];
}

function getSplitterInputTiles(m: CapytorioMachine): [GridCoord, GridCoord] {
  const dx = CAPYTORIO_DIR_DX[m.dir];
  const dz = CAPYTORIO_DIR_DZ[m.dir];
  if (m.dir === 0 || m.dir === 2) {
    return [
      { gx: m.gx - dx, gz: m.gz - dz },
      { gx: m.gx + 1 - dx, gz: m.gz - dz },
    ];
  }
  return [
    { gx: m.gx - dx, gz: m.gz - dz },
    { gx: m.gx - dx, gz: m.gz + 1 - dz },
  ];
}

function findMatchingExitTunnel(
  engine: CapytorioFactoryEngine,
  entry: CapytorioMachine
): CapytorioMachine | null {
  const dx = CAPYTORIO_DIR_DX[entry.dir];
  const dz = CAPYTORIO_DIR_DZ[entry.dir];
  for (let dist = 1; dist <= 6; dist++) {
    const cand = engine.getMachineAt(entry.gx + dx * dist, entry.gz + dz * dist);
    if (cand && cand.type === 'tunnel' && cand.dir === entry.dir) {
      return cand;
    }
  }
  return null;
}

function findMatchingEntryTunnel(
  engine: CapytorioFactoryEngine,
  exit: CapytorioMachine
): CapytorioMachine | null {
  const dx = CAPYTORIO_DIR_DX[exit.dir];
  const dz = CAPYTORIO_DIR_DZ[exit.dir];
  for (let dist = 1; dist <= 6; dist++) {
    const cand = engine.getMachineAt(exit.gx - dx * dist, exit.gz - dz * dist);
    if (cand && cand.type === 'tunnel' && cand.dir === exit.dir) {
      return cand;
    }
  }
  return null;
}

function traceBeltForwardChestsAndFurnaces(
  engine: CapytorioFactoryEngine,
  startTiles: readonly GridCoord[],
  maxSteps: number = 40
): {
  chests: CapytorioMachine[];
  furnaces: CapytorioMachine[];
  chestInserters: Map<number, CapytorioMachine>;
  lastBeltTile: GridCoord | null;
} {
  const visited = new Set<string>();
  const queue: GridCoord[] = [];
  const chests: CapytorioMachine[] = [];
  const furnaces: CapytorioMachine[] = [];
  const seenChests = new Set<number>();
  const seenFurnaces = new Set<number>();
  const chestInserters = new Map<number, CapytorioMachine>();
  let lastBeltTile: GridCoord | null = null;

  const enqueue = (gx: number, gz: number): void => {
    const k = tileKey(gx, gz);
    if (visited.has(k)) return;
    visited.add(k);
    queue.push({ gx, gz });
  };

  for (let i = 0; i < startTiles.length; i++) {
    enqueue(startTiles[i].gx, startTiles[i].gz);
  }

  let steps = 0;
  while (queue.length > 0 && steps < maxSteps) {
    const cur = queue.shift()!;
    steps++;
    const m = engine.getMachineAt(cur.gx, cur.gz);
    if (!m) continue;

    if (isCapytorioStorageChest(m)) {
      if (!seenChests.has(m.id)) {
        seenChests.add(m.id);
        chests.push(m);
      }
      continue;
    }
    if (m.type === 'furnace') {
      if (!seenFurnaces.has(m.id)) {
        seenFurnaces.add(m.id);
        furnaces.push(m);
      }
      continue;
    }

    if (m.type === 'belt' || m.type === 'splitter' || m.type === 'tunnel') {
      lastBeltTile = { gx: cur.gx, gz: cur.gz };
      // Check orthogonal neighbors for inserters picking from this tile
      for (let d = 0; d < 4; d++) {
        const ix = cur.gx + CAPYTORIO_DIR_DX[d];
        const iz = cur.gz + CAPYTORIO_DIR_DZ[d];
        const ins = engine.getMachineAt(ix, iz);
        if (!ins || ins.type !== 'inserter') continue;
        const pickGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir];
        const pickGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir];
        if (pickGx === cur.gx && pickGz === cur.gz) {
          const dropGx = ins.gx + CAPYTORIO_DIR_DX[ins.dir];
          const dropGz = ins.gz + CAPYTORIO_DIR_DZ[ins.dir];
          const dropM = engine.getMachineAt(dropGx, dropGz);
          if (dropM && isCapytorioStorageChest(dropM)) {
            if (!seenChests.has(dropM.id)) {
              seenChests.add(dropM.id);
              chests.push(dropM);
              chestInserters.set(dropM.id, ins);
            }
          } else if (dropM && dropM.type === 'furnace') {
            if (!seenFurnaces.has(dropM.id)) {
              seenFurnaces.add(dropM.id);
              furnaces.push(dropM);
            }
          } else if (dropM && (dropM.type === 'belt' || dropM.type === 'splitter' || dropM.type === 'tunnel')) {
            enqueue(dropGx, dropGz);
          }
        }
      }

      if (m.type === 'belt') {
        enqueue(cur.gx + CAPYTORIO_DIR_DX[m.dir], cur.gz + CAPYTORIO_DIR_DZ[m.dir]);
      } else if (m.type === 'splitter') {
        const [o1, o2] = getSplitterOutputTiles(m);
        enqueue(o1.gx, o1.gz);
        enqueue(o2.gx, o2.gz);
      } else if (m.type === 'tunnel') {
        const exitT = findMatchingExitTunnel(engine, m);
        if (exitT) {
          enqueue(exitT.gx + CAPYTORIO_DIR_DX[exitT.dir], exitT.gz + CAPYTORIO_DIR_DZ[exitT.dir]);
        } else {
          enqueue(cur.gx + CAPYTORIO_DIR_DX[m.dir], cur.gz + CAPYTORIO_DIR_DZ[m.dir]);
        }
      }
    }
  }

  return { chests, furnaces, chestInserters, lastBeltTile };
}

function traceBeltBackwardForOreResource(
  engine: CapytorioFactoryEngine,
  startTile: GridCoord,
  maxSteps: number = 80
): 'iron_ore' | 'copper_ore' | null {
  const visited = new Set<string>();
  const queue: GridCoord[] = [startTile];
  visited.add(tileKey(startTile.gx, startTile.gz));

  let steps = 0;
  while (queue.length > 0 && steps < maxSteps) {
    const cur = queue.shift()!;
    steps++;
    const m = engine.getMachineAt(cur.gx, cur.gz);
    if (!m) continue;

    if (m.beltItems.some((bi) => bi.item === 'iron_ore')) return 'iron_ore';
    if (m.beltItems.some((bi) => bi.item === 'copper_ore')) return 'copper_ore';

    // Check adjacent drills, feeder belts, splitters, and tunnel exits feeding cur
    for (let d = 0; d < 4; d++) {
      const nx = cur.gx + CAPYTORIO_DIR_DX[d];
      const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
      const nm = engine.getMachineAt(nx, nz);
      if (!nm) continue;

      if (nm.type === 'drill') {
        const eject = computeMachineFrontEjectTile(nm.gx, nm.gz, 3, 3, nm.dir);
        if (eject.targetGx === cur.gx && eject.targetGz === cur.gz) {
          if (evaluateDrillOreMatch(engine, nm.gx, nm.gz, 'iron_ore').valid) return 'iron_ore';
          if (evaluateDrillOreMatch(engine, nm.gx, nm.gz, 'copper_ore').valid) return 'copper_ore';
        }
      } else if (nm.type === 'belt') {
        if (nm.gx + CAPYTORIO_DIR_DX[nm.dir] === cur.gx && nm.gz + CAPYTORIO_DIR_DZ[nm.dir] === cur.gz) {
          const k = tileKey(nm.gx, nm.gz);
          if (!visited.has(k)) {
            visited.add(k);
            queue.push({ gx: nm.gx, gz: nm.gz });
          }
        }
      } else if (nm.type === 'splitter') {
        const [o1, o2] = getSplitterOutputTiles(nm);
        if (
          (o1.gx === cur.gx && o1.gz === cur.gz) ||
          (o2.gx === cur.gx && o2.gz === cur.gz)
        ) {
          const [i1, i2] = getSplitterInputTiles(nm);
          for (const inp of [i1, i2]) {
            const k = tileKey(inp.gx, inp.gz);
            if (!visited.has(k)) {
              visited.add(k);
              queue.push(inp);
            }
          }
        }
      } else if (nm.type === 'tunnel') {
        if (nm.gx + CAPYTORIO_DIR_DX[nm.dir] === cur.gx && nm.gz + CAPYTORIO_DIR_DZ[nm.dir] === cur.gz) {
          const entryT = findMatchingEntryTunnel(engine, nm);
          if (entryT) {
            const beforeEntry = {
              gx: entryT.gx - CAPYTORIO_DIR_DX[entryT.dir],
              gz: entryT.gz - CAPYTORIO_DIR_DZ[entryT.dir],
            };
            const k = tileKey(beforeEntry.gx, beforeEntry.gz);
            if (!visited.has(k)) {
              visited.add(k);
              queue.push(beforeEntry);
            }
          }
        }
      }
    }
  }
  return null;
}

function detectExistingMiningLine(
  engine: CapytorioFactoryEngine,
  targetResource: 'iron_ore' | 'copper_ore'
): ExistingMiningLine | null {
  interface Group {
    axis: 'vertical' | 'horizontal';
    spineCoord: number;
    beltDir: CapytorioDirection;
    drills: IronMiningDrillPlan[];
  }
  const groups = new Map<string, Group>();

  for (const m of engine.machines.values()) {
    if (m.type !== 'drill') continue;
    if (!evaluateDrillOreMatch(engine, m.gx, m.gz, targetResource).valid) continue;
    const eject = computeMachineFrontEjectTile(m.gx, m.gz, 3, 3, m.dir);
    const target = engine.getMachineAt(eject.targetGx, eject.targetGz);
    if (!target || target.type !== 'belt') continue;

    // Drill facing perpendicular to the center belt (opposing-column layout)
    const isVertBelt = target.dir === 0 || target.dir === 2;
    const isPerp = isVertBelt ? m.dir === 1 || m.dir === 3 : m.dir === 0 || m.dir === 2;
    if (!isPerp) continue;

    const axis: 'vertical' | 'horizontal' = isVertBelt ? 'vertical' : 'horizontal';
    const spineCoord = isVertBelt ? eject.targetGx : eject.targetGz;
    const key = `${axis}:${spineCoord}:${target.dir}`;
    let g = groups.get(key);
    if (!g) {
      g = { axis, spineCoord, beltDir: target.dir, drills: [] };
      groups.set(key, g);
    }
    const side: 'left' | 'right' = isVertBelt
      ? m.dir === 1
        ? 'left'
        : 'right'
      : m.dir === 2
        ? 'left'
        : 'right';
    g.drills.push({
      gx: m.gx,
      gz: m.gz,
      dir: m.dir,
      ejectTile: { gx: eject.targetGx, gz: eject.targetGz },
      side,
    });
  }

  let best: Group | null = null;
  for (const g of groups.values()) {
    if (!best || g.drills.length > best.drills.length) {
      best = g;
    }
  }
  if (!best || best.drills.length === 0) return null;

  let minAnchor = Infinity;
  let maxAnchor = -Infinity;
  let beltMinCoord = Infinity;
  let beltMaxCoord = -Infinity;
  for (let i = 0; i < best.drills.length; i++) {
    const d = best.drills[i];
    const anc = best.axis === 'vertical' ? d.gz : d.gx;
    const ej = best.axis === 'vertical' ? d.ejectTile.gz : d.ejectTile.gx;
    if (anc < minAnchor) minAnchor = anc;
    if (anc > maxAnchor) maxAnchor = anc;
    if (ej < beltMinCoord) beltMinCoord = ej;
    if (ej > beltMaxCoord) beltMaxCoord = ej;
  }

  // Scan along the spine belt in both directions to find existing belt bounds & downstream exit
  if (best.axis === 'vertical') {
    while (engine.getMachineAt(best.spineCoord, beltMinCoord - 1)?.type === 'belt') {
      const bm = engine.getMachineAt(best.spineCoord, beltMinCoord - 1)!;
      if (bm.dir !== best.beltDir) break;
      beltMinCoord--;
    }
    while (engine.getMachineAt(best.spineCoord, beltMaxCoord + 1)?.type === 'belt') {
      const bm = engine.getMachineAt(best.spineCoord, beltMaxCoord + 1)!;
      if (bm.dir !== best.beltDir) break;
      beltMaxCoord++;
    }
  } else {
    while (engine.getMachineAt(beltMinCoord - 1, best.spineCoord)?.type === 'belt') {
      const bm = engine.getMachineAt(beltMinCoord - 1, best.spineCoord)!;
      if (bm.dir !== best.beltDir) break;
      beltMinCoord--;
    }
    while (engine.getMachineAt(beltMaxCoord + 1, best.spineCoord)?.type === 'belt') {
      const bm = engine.getMachineAt(beltMaxCoord + 1, best.spineCoord)!;
      if (bm.dir !== best.beltDir) break;
      beltMaxCoord++;
    }
  }

  const exitCoord = best.beltDir === 2 || best.beltDir === 1 ? beltMaxCoord : beltMinCoord;
  const exitTile: GridCoord =
    best.axis === 'vertical'
      ? { gx: best.spineCoord, gz: exitCoord }
      : { gx: exitCoord, gz: best.spineCoord };

  return {
    resource: targetResource,
    drills: best.drills,
    axis: best.axis,
    spineCoord: best.spineCoord,
    beltDir: best.beltDir,
    minAnchor,
    maxAnchor,
    beltMinCoord,
    beltMaxCoord,
    exitTile,
  };
}

function planMiningLineExpansion(
  engine: CapytorioFactoryEngine,
  existing: ExistingMiningLine,
  reserved: ReadonlySet<string>
): MiningLineExpansionPlan {
  const empty: MiningLineExpansionPlan = {
    newDrills: [],
    extensionBelt: [],
    beltDir: existing.beltDir,
    expansionClearanceTiles: [],
  };
  const localRes = new Set(reserved);
  const newDrills: IronMiningDrillPlan[] = [];

  if (existing.axis === 'vertical') {
    const beltX = existing.spineCoord;
    const candZ = existing.beltDir === 2 ? existing.minAnchor - 3 : existing.maxAnchor + 3;
    const ejectZ = candZ + 1;

    // Check left and right opposing drills at candZ
    const leftOk =
      isRectAvailable(engine, localRes, beltX - 3, candZ, 3, 3) &&
      evaluateDrillOreMatch(engine, beltX - 3, candZ, existing.resource).valid;
    if (leftOk) {
      reserveRect(localRes, beltX - 3, candZ, 3, 3);
      newDrills.push({
        gx: beltX - 3,
        gz: candZ,
        dir: 1,
        ejectTile: { gx: beltX, gz: ejectZ },
        side: 'left',
      });
    }
    const rightOk =
      isRectAvailable(engine, localRes, beltX + 1, candZ, 3, 3) &&
      evaluateDrillOreMatch(engine, beltX + 1, candZ, existing.resource).valid;
    if (rightOk) {
      reserveRect(localRes, beltX + 1, candZ, 3, 3);
      newDrills.push({
        gx: beltX + 1,
        gz: candZ,
        dir: 3,
        ejectTile: { gx: beltX, gz: ejectZ },
        side: 'right',
      });
    }
    if (newDrills.length === 0) return empty;

    // Build center belt extension from ejectZ -> existing spine end in beltDir
    const extBelt: GridCoord[] = [];
    const stepZ = existing.beltDir === 2 ? 1 : -1;
    const spliceZ = existing.beltDir === 2 ? existing.beltMinCoord : existing.beltMaxCoord;
    for (let z = ejectZ; stepZ > 0 ? z <= spliceZ : z >= spliceZ; z += stepZ) {
      const m = engine.getMachineAt(beltX, z);
      if (m && m.type !== 'belt') return empty;
      if (!m && !isTileAvailable(engine, localRes, beltX, z)) return empty;
      extBelt.push({ gx: beltX, gz: z });
    }

    const newMinZ = Math.min(existing.minAnchor, candZ);
    const newMaxZ = Math.max(existing.maxAnchor, candZ) + 2;
    return {
      newDrills,
      extensionBelt: extBelt,
      beltDir: existing.beltDir,
      expansionClearanceTiles: computeMiningTailClearance(
        beltX - 3,
        beltX + 3,
        newMinZ,
        newMaxZ,
        existing.beltDir
      ),
    };
  }

  // Horizontal spine belt
  const beltZ = existing.spineCoord;
  const candX = existing.beltDir === 1 ? existing.minAnchor - 3 : existing.maxAnchor + 3;
  const ejectX = candX + 1;

  const topOk =
    isRectAvailable(engine, localRes, candX, beltZ - 3, 3, 3) &&
    evaluateDrillOreMatch(engine, candX, beltZ - 3, existing.resource).valid;
  if (topOk) {
    reserveRect(localRes, candX, beltZ - 3, 3, 3);
    newDrills.push({
      gx: candX,
      gz: beltZ - 3,
      dir: 2,
      ejectTile: { gx: ejectX, gz: beltZ },
      side: 'left',
    });
  }
  const botOk =
    isRectAvailable(engine, localRes, candX, beltZ + 1, 3, 3) &&
    evaluateDrillOreMatch(engine, candX, beltZ + 1, existing.resource).valid;
  if (botOk) {
    reserveRect(localRes, candX, beltZ + 1, 3, 3);
    newDrills.push({
      gx: candX,
      gz: beltZ + 1,
      dir: 0,
      ejectTile: { gx: ejectX, gz: beltZ },
      side: 'right',
    });
  }
  if (newDrills.length === 0) return empty;

  const extBelt: GridCoord[] = [];
  const stepX = existing.beltDir === 1 ? 1 : -1;
  const spliceX = existing.beltDir === 1 ? existing.beltMinCoord : existing.beltMaxCoord;
  for (let x = ejectX; stepX > 0 ? x <= spliceX : x >= spliceX; x += stepX) {
    const m = engine.getMachineAt(x, beltZ);
    if (m && m.type !== 'belt') return empty;
    if (!m && !isTileAvailable(engine, localRes, x, beltZ)) return empty;
    extBelt.push({ gx: x, gz: beltZ });
  }

  const newMinX = Math.min(existing.minAnchor, candX);
  const newMaxX = Math.max(existing.maxAnchor, candX) + 2;
  return {
    newDrills,
    extensionBelt: extBelt,
    beltDir: existing.beltDir,
    expansionClearanceTiles: computeMiningTailClearance(
      newMinX,
      newMaxX,
      beltZ - 3,
      beltZ + 3,
      existing.beltDir
    ),
  };
}

function detectExistingSmeltingLine(
  engine: CapytorioFactoryEngine,
  targetResource: 'iron_ore' | 'copper_ore'
): ExistingSmeltingLine | null {
  const targetPlate = targetResource === 'iron_ore' ? 'iron_plate' : 'copper_plate';

  interface FurnaceRec {
    furnace: CapytorioMachine;
    inBelt: CapytorioMachine;
    outBelt: CapytorioMachine;
    side: 'neg' | 'pos';
    plateAxis: 'vertical' | 'horizontal';
    plateCoord: number;
    plateDir: CapytorioDirection;
    oreDir: CapytorioDirection;
    oreCoord: number;
  }

  const groups = new Map<string, FurnaceRec[]>();

  for (const m of engine.machines.values()) {
    if (m.type !== 'furnace') continue;
    const fp = engine.getMachineFootprint(m);
    if (fp.width !== 3 || fp.height !== 3) continue;

    let inBelt: CapytorioMachine | null = null;
    let outBelt: CapytorioMachine | null = null;

    // Scan perimeter for input inserter (belt -> furnace) and output inserter (furnace -> belt)
    for (let dx = -1; dx <= 3; dx++) {
      for (let dz = -1; dz <= 3; dz++) {
        const onEdge = (dx === -1 || dx === 3) !== (dz === -1 || dz === 3);
        if (!onEdge) continue;
        const ins = engine.getMachineAt(m.gx + dx, m.gz + dz);
        if (!ins || ins.type !== 'inserter') continue;
        const pickGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir];
        const pickGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir];
        const dropGx = ins.gx + CAPYTORIO_DIR_DX[ins.dir];
        const dropGz = ins.gz + CAPYTORIO_DIR_DZ[ins.dir];
        const pickInFurn =
          pickGx >= m.gx && pickGx < m.gx + 3 && pickGz >= m.gz && pickGz < m.gz + 3;
        const dropInFurn =
          dropGx >= m.gx && dropGx < m.gx + 3 && dropGz >= m.gz && dropGz < m.gz + 3;

        if (dropInFurn && !pickInFurn && !inBelt) {
          const src = engine.getMachineAt(pickGx, pickGz);
          if (src && src.type === 'belt') inBelt = src;
        } else if (pickInFurn && !dropInFurn && !outBelt) {
          const dst = engine.getMachineAt(dropGx, dropGz);
          if (dst && dst.type === 'belt') outBelt = dst;
        }
      }
    }
    if (!inBelt || !outBelt) continue;

    // Classify resource: check furnace buffers, output belt items, or trace input ore belt backward
    let res: 'iron_ore' | 'copper_ore' | null = null;
    if ((m.inputBuffer.iron_ore ?? 0) > 0 || (m.outputBuffer.iron_plate ?? 0) > 0) {
      res = 'iron_ore';
    } else if ((m.inputBuffer.copper_ore ?? 0) > 0 || (m.outputBuffer.copper_plate ?? 0) > 0) {
      res = 'copper_ore';
    } else if (outBelt.beltItems.some((bi) => bi.item === 'iron_plate')) {
      res = 'iron_ore';
    } else if (outBelt.beltItems.some((bi) => bi.item === 'copper_plate')) {
      res = 'copper_ore';
    } else {
      res = traceBeltBackwardForOreResource(engine, { gx: inBelt.gx, gz: inBelt.gz }, 80);
    }
    if (res !== targetResource) continue;

    const plateVert = outBelt.dir === 0 || outBelt.dir === 2;
    const plateAxis: 'vertical' | 'horizontal' = plateVert ? 'vertical' : 'horizontal';
    const plateCoord = plateVert ? outBelt.gx : outBelt.gz;
    const oreCoord = plateVert ? inBelt.gx : inBelt.gz;
    // Only group parallel smelting columns (ore belt parallel to plate belt)
    const oreParallel = plateVert
      ? inBelt.dir === 0 || inBelt.dir === 2
      : inBelt.dir === 1 || inBelt.dir === 3;
    if (!oreParallel) continue;

    const side: 'neg' | 'pos' = oreCoord < plateCoord ? 'neg' : 'pos';
    const key = `${plateAxis}:${plateCoord}:${outBelt.dir}:${inBelt.dir}`;
    let arr = groups.get(key);
    if (!arr) {
      arr = [];
      groups.set(key, arr);
    }
    arr.push({
      furnace: m,
      inBelt,
      outBelt,
      side,
      plateAxis,
      plateCoord,
      plateDir: outBelt.dir,
      oreDir: inBelt.dir,
      oreCoord,
    });
  }

  let bestGroup: FurnaceRec[] | null = null;
  for (const arr of groups.values()) {
    if (!bestGroup || arr.length > bestGroup.length) {
      bestGroup = arr;
    }
  }
  if (!bestGroup || bestGroup.length === 0) return null;

  const first = bestGroup[0];
  const plateAxis = first.plateAxis;
  const plateCoord = first.plateCoord;
  const plateDir = first.plateDir;
  const expDir = first.oreDir;
  const expPos = expDir === 2 || expDir === 1;

  let hasNegSide = false;
  let hasPosSide = false;
  let lastRowAnchor = expPos ? -Infinity : Infinity;
  let negOreCoord = plateCoord - 6;
  let posOreCoord = plateCoord + 6;
  const furnaces: GridCoord[] = [];

  for (let i = 0; i < bestGroup.length; i++) {
    const r = bestGroup[i];
    furnaces.push({ gx: r.furnace.gx, gz: r.furnace.gz });
    if (r.side === 'neg') {
      hasNegSide = true;
      negOreCoord = r.oreCoord;
    } else {
      hasPosSide = true;
      posOreCoord = r.oreCoord;
    }
    const anc = plateAxis === 'vertical' ? r.furnace.gz : r.furnace.gx;
    if (expPos ? anc > lastRowAnchor : anc < lastRowAnchor) {
      lastRowAnchor = anc;
    }
  }

  const scanBeltExtent = (crossCoord: number, startAlong: number, stepDir: 1 | -1): number => {
    let cur = startAlong;
    for (let guard = 0; guard < 20; guard++) {
      const nx = plateAxis === 'vertical' ? crossCoord : cur + stepDir;
      const nz = plateAxis === 'vertical' ? cur + stepDir : crossCoord;
      if (engine.getMachineAt(nx, nz)?.type === 'belt') {
        cur += stepDir;
      } else {
        break;
      }
    }
    return cur;
  };

  const stepAlong: 1 | -1 = expPos ? 1 : -1;
  const startRef = lastRowAnchor + 1;
  const negOreTailCoord = hasNegSide ? scanBeltExtent(negOreCoord, startRef, stepAlong) : startRef;
  const posOreTailCoord = hasPosSide ? scanBeltExtent(posOreCoord, startRef, stepAlong) : startRef;
  const plateTailCoord = scanBeltExtent(plateCoord, startRef, stepAlong);

  // Trace plate belt forward to find existing buffer chest & downstream exit tile
  const plateStartTile: GridCoord =
    plateAxis === 'vertical'
      ? { gx: plateCoord, gz: startRef }
      : { gx: startRef, gz: plateCoord };
  const traced = traceBeltForwardChestsAndFurnaces(engine, [plateStartTile], 48);
  let bufferChest: GridCoord | null = null;
  let bufferInserter: GridCoord | null = null;
  for (let i = 0; i < traced.chests.length; i++) {
    const c = traced.chests[i];
    if (
      (c.outputBuffer[targetPlate] ?? 0) > 0 ||
      Math.hypot(c.gx - plateStartTile.gx, c.gz - plateStartTile.gz) <= 18
    ) {
      bufferChest = { gx: c.gx, gz: c.gz };
      const ins = traced.chestInserters.get(c.id);
      if (ins) bufferInserter = { gx: ins.gx, gz: ins.gz };
      break;
    }
  }

  return {
    resource: targetResource,
    layout: hasNegSide && hasPosSide ? 'double_row' : 'single_row',
    plateAxis,
    plateCoord,
    plateDir,
    expDir,
    hasNegSide,
    hasPosSide,
    furnaces,
    lastRowAnchor,
    negOreCoord,
    posOreCoord,
    negOreTailCoord,
    posOreTailCoord,
    plateTailCoord,
    bufferChest,
    bufferInserter,
    exitTile: traced.lastBeltTile ?? plateStartTile,
  };
}

function planSmeltingLineExpansion(
  engine: CapytorioFactoryEngine,
  existing: ExistingSmeltingLine,
  reserved: ReadonlySet<string>
): SmeltingLineExpansionPlan {
  const empty: SmeltingLineExpansionPlan = {
    oreBelts: [],
    inputInserters: [],
    furnaces: [],
    outputInserters: [],
    plateBeltExtension: [],
    plateDir: existing.plateDir,
    expansionClearanceTiles: [],
  };

  const isIron = existing.resource === 'iron_ore';
  const resName = isIron ? 'Iron' : 'Copper';
  const oreName = isIron ? 'Iron ore' : 'Copper ore';
  const plateName = isIron ? 'Iron plate' : 'Copper plate';

  const expPos = existing.expDir === 2 || existing.expDir === 1;
  const step: 1 | -1 = expPos ? 1 : -1;
  const nextAnchor = existing.lastRowAnchor + step * 3;
  const midAlong = nextAnchor + 1;
  const farEdgeAlong = expPos ? nextAnchor + 2 : nextAnchor;

  const localRes = new Set(reserved);

  const isFurnaceRectOffTargetOre = (fx: number, fz: number): boolean => {
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        if (sampleCapytorioBaseResource(fx + dx, fz + dz)?.resource === existing.resource) {
          return false;
        }
        if (engine.getResourceAt(fx + dx, fz + dz)?.resource === existing.resource) {
          return false;
        }
      }
    }
    return true;
  };

  const buildStraightSegment = (
    cross: number,
    fromAlong: number,
    toAlong: number
  ): GridCoord[] | null => {
    const dirStep = toAlong >= fromAlong ? 1 : -1;
    const path: GridCoord[] = [];
    for (let a = fromAlong; dirStep > 0 ? a <= toAlong : a >= toAlong; a += dirStep) {
      const gx = existing.plateAxis === 'vertical' ? cross : a;
      const gz = existing.plateAxis === 'vertical' ? a : cross;
      const m = engine.getMachineAt(gx, gz);
      if (m && m.type !== 'belt') return null;
      if (!m && !isTileAvailable(engine, localRes, gx, gz)) return null;
      path.push({ gx, gz });
    }
    return path;
  };

  const oreBelts: OffPatchIronSmelterOreBeltPlan[] = [];
  const inputInserters: PlannedMachineBuild[] = [];
  const furnaces: PlannedMachineBuild[] = [];
  const outputInserters: PlannedMachineBuild[] = [];

  const tryAddSide = (side: 'neg' | 'pos'): boolean => {
    const oreCross = side === 'neg' ? existing.negOreCoord : existing.posOreCoord;
    const oreTail = side === 'neg' ? existing.negOreTailCoord : existing.posOreTailCoord;
    const inCross = side === 'neg' ? oreCross + 1 : oreCross - 1;
    const furnCross = side === 'neg' ? oreCross + 2 : existing.plateCoord + 2;
    const outCross = side === 'neg' ? existing.plateCoord - 1 : existing.plateCoord + 1;

    // Verify expected 6-tile spacing between outer ore belt and center plate belt
    if (Math.abs(existing.plateCoord - oreCross) !== 6) return false;

    const furnGx = existing.plateAxis === 'vertical' ? furnCross : nextAnchor;
    const furnGz = existing.plateAxis === 'vertical' ? nextAnchor : furnCross;
    const inGx = existing.plateAxis === 'vertical' ? inCross : midAlong;
    const inGz = existing.plateAxis === 'vertical' ? midAlong : inCross;
    const outGx = existing.plateAxis === 'vertical' ? outCross : midAlong;
    const outGz = existing.plateAxis === 'vertical' ? midAlong : outCross;
    const stationDir: CapytorioDirection =
      existing.plateAxis === 'vertical' ? (side === 'neg' ? 1 : 3) : side === 'neg' ? 2 : 0;

    if (!isRectAvailable(engine, localRes, furnGx, furnGz, 3, 3)) return false;
    if (!isFurnaceRectOffTargetOre(furnGx, furnGz)) return false;
    if (!isTileAvailable(engine, localRes, inGx, inGz)) return false;
    if (!isTileAvailable(engine, localRes, outGx, outGz)) return false;

    const oreSeg = buildStraightSegment(oreCross, oreTail, farEdgeAlong);
    if (!oreSeg || oreSeg.length < 2) return false;

    reserveRect(localRes, furnGx, furnGz, 3, 3);
    localRes.add(tileKey(inGx, inGz));
    localRes.add(tileKey(outGx, outGz));
    for (let i = 0; i < oreSeg.length; i++) localRes.add(tileKey(oreSeg[i].gx, oreSeg[i].gz));

    const num = existing.furnaces.length + furnaces.length + 1;
    oreBelts.push({
      label: `Extending ${side === 'neg' ? 'left' : 'right'} ${oreName} smelter belt`,
      thought: `Because we left the far end of the ${resName} smelting column completely open, expanding capacity is as simple as extending the outer ${oreName} belt by 3 tiles!`,
      path: oreSeg,
      finalDir: existing.expDir,
    });
    inputInserters.push({
      kind: 'place_machine',
      label: `Placing expanded ${oreName} input Inserter #${num}`,
      thought: `Feeds raw ${oreName} from the newly extended outer belt straight into our new Electric furnace.`,
      machineType: 'inserter',
      toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
      gx: inGx,
      gz: inGz,
      dir: stationDir,
    });
    furnaces.push({
      kind: 'place_machine',
      label: `Expanding ${resName} smelting line · Electric furnace #${num}`,
      thought: `Stamping another off-patch Electric furnace flush onto the open end of the column scales ${plateName} output without moving a single existing belt or chest!`,
      machineType: 'furnace',
      toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.furnace,
      gx: furnGx,
      gz: furnGz,
      dir: stationDir,
    });
    outputInserters.push({
      kind: 'place_machine',
      label: `Placing expanded ${plateName} output Inserter #${num}`,
      thought: `Unloads newly smelted ${plateName}s straight onto the extended center output belt.`,
      machineType: 'inserter',
      toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
      gx: outGx,
      gz: outGz,
      dir: stationDir,
    });
    return true;
  };

  if (existing.hasNegSide) tryAddSide('neg');
  if (existing.hasPosSide) tryAddSide('pos');
  if (furnaces.length === 0) return empty;

  // Build center plate belt extension connecting the new output inserter tile seamlessly with the existing plate belt
  const plateFlowSameAsExp = existing.plateDir === existing.expDir;
  const plateSeg = plateFlowSameAsExp
    ? buildStraightSegment(existing.plateCoord, existing.plateTailCoord, midAlong)
    : buildStraightSegment(existing.plateCoord, midAlong, existing.plateTailCoord);
  if (!plateSeg || plateSeg.length < 2) return empty;

  const clearance: GridCoord[] = [];
  const minCross = existing.hasNegSide ? existing.negOreCoord : existing.plateCoord;
  const maxCross = existing.hasPosSide ? existing.posOreCoord : existing.plateCoord;
  for (let d = 1; d <= 3; d++) {
    const a = farEdgeAlong + step * d;
    for (let c = minCross; c <= maxCross; c++) {
      clearance.push(
        existing.plateAxis === 'vertical' ? { gx: c, gz: a } : { gx: a, gz: c }
      );
    }
  }

  return {
    oreBelts,
    inputInserters,
    furnaces,
    outputInserters,
    plateBeltExtension: plateSeg,
    plateDir: existing.plateDir,
    expansionClearanceTiles: clearance,
  };
}

function detectExistingStarterHub(engine: CapytorioFactoryEngine): ExistingStarterHub | null {
  const gearAssemblers: CapytorioMachine[] = [];
  let beltAssembler: CapytorioMachine | null = null;
  let inserterAssembler: CapytorioMachine | null = null;

  for (const m of engine.machines.values()) {
    if (m.type !== 'assembler') continue;
    if (m.recipeId === 'iron_gear_wheel') gearAssemblers.push(m);
    else if (m.recipeId === 'transport_belt' && !beltAssembler) beltAssembler = m;
    else if (m.recipeId === 'inserter' && !inserterAssembler) inserterAssembler = m;
  }
  if (gearAssemblers.length === 0 || !beltAssembler || !inserterAssembler) return null;

  const findOutputChestForAssembler = (
    asm: CapytorioMachine,
    itemId: CapytorioItemId
  ): GridCoord | null => {
    // 1. Perimeter output inserter -> chest / belt -> chest (assemblers never auto-eject directly)
    const starts: GridCoord[] = [];
    for (let dx = -1; dx <= 3; dx++) {
      for (let dz = -1; dz <= 3; dz++) {
        const onEdge = (dx === -1 || dx === 3) !== (dz === -1 || dz === 3);
        if (!onEdge) continue;
        const ins = engine.getMachineAt(asm.gx + dx, asm.gz + dz);
        if (!ins || ins.type !== 'inserter') continue;
        const pickGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir];
        const pickGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir];
        if (pickGx >= asm.gx && pickGx < asm.gx + 3 && pickGz >= asm.gz && pickGz < asm.gz + 3) {
          starts.push({
            gx: ins.gx + CAPYTORIO_DIR_DX[ins.dir],
            gz: ins.gz + CAPYTORIO_DIR_DZ[ins.dir],
          });
        }
      }
    }
    const traced = traceBeltForwardChestsAndFurnaces(engine, starts, 36);
    for (let i = 0; i < traced.chests.length; i++) {
      const c = traced.chests[i];
      if ((c.outputBuffer[itemId] ?? 0) > 0) return { gx: c.gx, gz: c.gz };
    }
    if (traced.chests.length > 0) {
      return { gx: traced.chests[0].gx, gz: traced.chests[0].gz };
    }

    // 2. Nearby storage chest already holding itemId
    let bestChest: GridCoord | null = null;
    let bestDist = Infinity;
    for (const c of engine.machines.values()) {
      if (!isCapytorioStorageChest(c)) continue;
      if ((c.outputBuffer[itemId] ?? 0) <= 0) continue;
      const dist = Math.hypot(c.gx - asm.gx, c.gz - asm.gz);
      if (dist <= 18 && dist < bestDist) {
        bestDist = dist;
        bestChest = { gx: c.gx, gz: c.gz };
      }
    }
    return bestChest;
  };

  let gearChest: GridCoord | null = null;
  for (let i = 0; i < gearAssemblers.length && !gearChest; i++) {
    gearChest = findOutputChestForAssembler(gearAssemblers[i], 'iron_gear_wheel');
  }
  const beltChest = findOutputChestForAssembler(beltAssembler, 'transport_belt');
  const inserterChest = findOutputChestForAssembler(inserterAssembler, 'inserter');
  if (!gearChest || !beltChest || !inserterChest) return null;

  return {
    gearAssemblers: gearAssemblers.map((a) => ({ gx: a.gx, gz: a.gz })),
    gearChest,
    beltAssembler: { gx: beltAssembler.gx, gz: beltAssembler.gz },
    beltChest,
    inserterAssembler: { gx: inserterAssembler.gx, gz: inserterAssembler.gz },
    inserterChest,
  };
}

function detectExistingPlayerFactory(
  engine: CapytorioFactoryEngine,
  oreTiles: Record<StarterResourceType, GridCoord[]>
): AdoptedPlayerFactory {
  let coalGenerator: CapytorioMachine | null = null;
  let stoneBootstrap: StoneBootstrapOutpostPlacement | null = null;
  let stoneOutpost: DirectStoneOutpostPlacement | null = null;
  const stoneBootstrapByChest = new Map<string, { chest: GridCoord; drills: StoneBootstrapDrillPlan[] }>();
  const allStoneDrills: StoneBootstrapDrillPlan[] = [];
  const stoneDrillEjectTiles: GridCoord[] = [];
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

    // 2. Adopt existing drills on Iron, Copper, or Stone
    if (m.type === 'drill') {
      const eject = computeMachineFrontEjectTile(m.gx, m.gz, 3, 3, m.dir);
      const target = engine.getMachineAt(eject.targetGx, eject.targetGz);
      const stMatch = evaluateDrillOreMatch(engine, m.gx, m.gz, 'stone');
      if (stMatch.valid) {
        allStoneDrills.push({ gx: m.gx, gz: m.gz, dir: m.dir });
        stoneDrillEjectTiles.push({ gx: eject.targetGx, gz: eject.targetGz });
      }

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
          if (chest && isCapytorioStorageChest(chest)) {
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
      } else if (target && isCapytorioStorageChest(target) && stMatch.valid) {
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

  // 3. Detect ANY existing belt-fed or direct Stone mining + Stone brick setup so it is NEVER recreated!
  if (allStoneDrills.length > 0) {
    const traced = traceBeltForwardChestsAndFurnaces(engine, stoneDrillEjectTiles, 40);
    let rawStoneChest: GridCoord | null = null;
    let brickFurnace: CapytorioMachine | null = traced.furnaces[0] ?? null;
    let brickChest: GridCoord | null = null;

    for (let i = 0; i < traced.chests.length; i++) {
      const c = traced.chests[i];
      if (!rawStoneChest) rawStoneChest = { gx: c.gx, gz: c.gz };
    }

    // Fallback: detect Stone chest or Stone brick furnace near the Stone patch even if belt-disconnected
    if ((!rawStoneChest || !brickFurnace) && stoneAnchor) {
      for (const m of engine.machines.values()) {
        if (Math.hypot(m.gx - stoneAnchor.gx, m.gz - stoneAnchor.gz) > 24) continue;
        if (!rawStoneChest && isCapytorioStorageChest(m) && (m.outputBuffer.stone ?? 0) > 0) {
          rawStoneChest = { gx: m.gx, gz: m.gz };
        } else if (
          !brickFurnace &&
          m.type === 'furnace' &&
          ((m.inputBuffer.stone ?? 0) > 0 || (m.outputBuffer.stone_brick ?? 0) > 0)
        ) {
          brickFurnace = m;
        }
      }
    }

    if (brickFurnace) {
      const fp = engine.getMachineFootprint(brickFurnace);
      const fEject = computeMachineFrontEjectTile(
        brickFurnace.gx,
        brickFurnace.gz,
        fp.width,
        fp.height,
        brickFurnace.dir
      );
      const furnStarts: GridCoord[] = [{ gx: fEject.targetGx, gz: fEject.targetGz }];
      for (let dx = -1; dx <= fp.width; dx++) {
        for (let dz = -1; dz <= fp.height; dz++) {
          const onEdge = (dx === -1 || dx === fp.width) !== (dz === -1 || dz === fp.height);
          if (!onEdge) continue;
          const ins = engine.getMachineAt(brickFurnace.gx + dx, brickFurnace.gz + dz);
          if (!ins || ins.type !== 'inserter') continue;
          const pickGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir];
          const pickGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir];
          if (
            pickGx >= brickFurnace.gx &&
            pickGx < brickFurnace.gx + fp.width &&
            pickGz >= brickFurnace.gz &&
            pickGz < brickFurnace.gz + fp.height
          ) {
            furnStarts.push({
              gx: ins.gx + CAPYTORIO_DIR_DX[ins.dir],
              gz: ins.gz + CAPYTORIO_DIR_DZ[ins.dir],
            });
          }
        }
      }
      const furnTraced = traceBeltForwardChestsAndFurnaces(engine, furnStarts, 24);
      if (furnTraced.chests.length > 0) {
        brickChest = { gx: furnTraced.chests[0].gx, gz: furnTraced.chests[0].gz };
      }
    }

    if (rawStoneChest || brickFurnace || brickChest) {
      const firstDrill = allStoneDrills[0];
      const resolvedStoneChest = rawStoneChest ?? brickChest ?? { gx: firstDrill.gx, gz: firstDrill.gz };
      const resolvedFurnace = brickFurnace
        ? { gx: brickFurnace.gx, gz: brickFurnace.gz }
        : { gx: firstDrill.gx, gz: firstDrill.gz };
      const resolvedBrickChest = brickChest ?? rawStoneChest ?? { gx: firstDrill.gx, gz: firstDrill.gz };
      stoneBootstrap = {
        drills: allStoneDrills,
        belt: [],
        beltDir: firstDrill.dir,
        inserter: resolvedStoneChest,
        chest: resolvedStoneChest,
        foundryInserter: resolvedFurnace,
        foundryDir: brickFurnace?.dir ?? firstDrill.dir,
        furnace: resolvedFurnace,
        brickBelt: [],
        brickInserter: resolvedBrickChest,
        brickChest: resolvedBrickChest,
        score: 999,
        adopted: true,
      };
      if (!stoneOutpost) {
        stoneOutpost = {
          drillGx: firstDrill.gx,
          drillGz: firstDrill.gz,
          dir: brickFurnace?.dir ?? firstDrill.dir,
          furnace: resolvedFurnace,
          chest: resolvedBrickChest,
          score: 999,
          adopted: true,
        };
      }
      adoptedCount += allStoneDrills.length + (brickFurnace ? 2 : 1);
    }
  }

  if (!stoneBootstrap) {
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
  }

  // Also detect a standalone player-built Stone brick furnace+chest near Stone patch
  if (!stoneOutpost && stoneAnchor) {
    for (const m of engine.machines.values()) {
      if (m.type !== 'furnace') continue;
      if (Math.hypot(m.gx - stoneAnchor.gx, m.gz - stoneAnchor.gz) > 20) continue;
      const mFp = engine.getMachineFootprint(m);
      const fEject = computeMachineFrontEjectTile(m.gx, m.gz, mFp.width, mFp.height, m.dir);
      const chest = engine.getMachineAt(fEject.targetGx, fEject.targetGz);
      if (
        chest &&
        isCapytorioStorageChest(chest) &&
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

  // 4. Detect existing scalable Iron/Copper mining lines, off-patch smelting lines, and Starter Hub
  const ironMiningLine = detectExistingMiningLine(engine, 'iron_ore');
  const copperMiningLine = detectExistingMiningLine(engine, 'copper_ore');
  const ironSmeltingLine = detectExistingSmeltingLine(engine, 'iron_ore');
  const copperSmeltingLine = detectExistingSmeltingLine(engine, 'copper_ore');
  const starterHub = detectExistingStarterHub(engine);

  if (ironMiningLine) adoptedCount += ironMiningLine.drills.length;
  if (copperMiningLine) adoptedCount += copperMiningLine.drills.length;
  if (ironSmeltingLine) adoptedCount += ironSmeltingLine.furnaces.length;
  if (copperSmeltingLine) adoptedCount += copperSmeltingLine.furnaces.length;
  if (starterHub) adoptedCount += starterHub.gearAssemblers.length + 5;

  return {
    coalGenerator,
    stoneBootstrap,
    stoneOutpost,
    ironDirectPairs,
    copperDirectPairs,
    ironMiningLine,
    copperMiningLine,
    ironSmeltingLine,
    copperSmeltingLine,
    starterHub,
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
 * Finds scalable on-patch ore mining arrays (`Electric mining drill`s facing a shared central
 * ore belt with ZERO furnaces on the ore patch) for both Iron and Copper.
 *
 * Tier 1 (Preferred): Symmetric opposing drill columns (`3` left + `1` center ore belt + `3` right,
 * `3`-tile pitch) so both lanes of the ore belt fill evenly and players can easily stamp more drill pairs
 * down the open tail end or tile parallel `7`-tile columns across the entire ore patch.
 * Tier 2 (Fallback): Adaptive line-packed drills along a straight ore spine belt across `N / E / S / W`.
 */
function computeMiningTailClearance(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  beltDir: CapytorioDirection
): GridCoord[] {
  const tiles: GridCoord[] = [];
  if (beltDir === 2) {
    // Exits South -> open expansion tail is North (z < minZ)
    for (let z = minZ - 3; z < minZ; z++) {
      for (let x = minX; x <= maxX; x++) tiles.push({ gx: x, gz: z });
    }
  } else if (beltDir === 0) {
    // Exits North -> open expansion tail is South (z > maxZ)
    for (let z = maxZ + 1; z <= maxZ + 3; z++) {
      for (let x = minX; x <= maxX; x++) tiles.push({ gx: x, gz: z });
    }
  } else if (beltDir === 1) {
    // Exits East -> open expansion tail is West (x < minX)
    for (let x = minX - 3; x < minX; x++) {
      for (let z = minZ; z <= maxZ; z++) tiles.push({ gx: x, gz: z });
    }
  } else {
    // Exits West -> open expansion tail is East (x > maxX)
    for (let x = maxX + 1; x <= maxX + 3; x++) {
      for (let z = minZ; z <= maxZ; z++) tiles.push({ gx: x, gz: z });
    }
  }
  return tiles;
}

/**
 * Given a single-spine mining drill array and a chosen smelting array intake `target`,
 * flips the center ore belt direction (`beltDir -> opposite`) whenever the opposite exit tile
 * is clear and strictly closer to `target`—eliminating U-turn belts looping back across the drills.
 */
export function orientMiningArrayTowardTarget(
  engine: CapytorioFactoryEngine,
  mine: ScalableIronMiningArrayCandidate,
  reserved: ReadonlySet<string>,
  target: GridCoord
): ScalableIronMiningArrayCandidate {
  if ((mine.auxBelts && mine.auxBelts.length > 0) || mine.oreBelt.length < 2) {
    return mine;
  }
  const revDir = ((mine.beltDir + 2) & 3) as CapytorioDirection;
  const revDx = CAPYTORIO_DIR_DX[revDir];
  const revDz = CAPYTORIO_DIR_DZ[revDir];
  const backTile = mine.oreBelt[0];
  const revExit: GridCoord = { gx: backTile.gx + revDx, gz: backTile.gz + revDz };

  const curDist = manhattan(mine.exitTile, target);
  const revDist = manhattan(revExit, target);
  if (revDist >= curDist) {
    return mine;
  }

  // Ensure the new opposite exit tile is clear and does not overlap any drill in this array
  if (!isTileAvailable(engine, reserved, revExit.gx, revExit.gz)) {
    return mine;
  }
  let minX = revExit.gx;
  let maxX = revExit.gx;
  let minZ = revExit.gz;
  let maxZ = revExit.gz;
  const oldExit = mine.oreBelt[mine.oreBelt.length - 1];
  let oldExitIsEjectTile = false;
  for (let i = 0; i < mine.drills.length; i++) {
    const d = mine.drills[i];
    if (revExit.gx >= d.gx && revExit.gx <= d.gx + 2 && revExit.gz >= d.gz && revExit.gz <= d.gz + 2) {
      return mine;
    }
    if (d.ejectTile.gx === oldExit.gx && d.ejectTile.gz === oldExit.gz) {
      oldExitIsEjectTile = true;
    }
    if (d.gx < minX) minX = d.gx;
    if (d.gx + 2 > maxX) maxX = d.gx + 2;
    if (d.gz < minZ) minZ = d.gz;
    if (d.gz + 2 > maxZ) maxZ = d.gz + 2;
  }

  // Drop the old 1-tile exit stub (unless a drill directly ejects onto it) and append the new exit stub
  const coreEnd = oldExitIsEjectTile ? mine.oreBelt.length : mine.oreBelt.length - 1;
  const newBelt: GridCoord[] = [];
  for (let i = coreEnd - 1; i >= 0; i--) {
    const pt = mine.oreBelt[i];
    newBelt.push(pt);
    if (pt.gx < minX) minX = pt.gx;
    if (pt.gx > maxX) maxX = pt.gx;
    if (pt.gz < minZ) minZ = pt.gz;
    if (pt.gz > maxZ) maxZ = pt.gz;
  }
  newBelt.push(revExit);

  return {
    ...mine,
    drills: mine.drills.slice().reverse(),
    oreBelt: newBelt,
    exitTile: revExit,
    beltDir: revDir,
    expansionClearanceTiles: computeMiningTailClearance(minX, maxX, minZ, maxZ, revDir),
  };
}

function findScalableMiningArrayCandidates(
  engine: CapytorioFactoryEngine,
  oreTiles: readonly GridCoord[],
  targetResource: 'iron_ore' | 'copper_ore',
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
    const match = evaluateDrillOreMatch(engine, gx, gz, targetResource);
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

  // --- Tier 1a: Symmetric 2x2 opposing drills facing a shared 1-tile ore spine belt (4 drills) ---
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
            sampleCapytorioBaseResource(beltX, z0 + 6)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(beltX - 2, z0 - 2)?.resource === targetResource ||
            sampleCapytorioBaseResource(beltX + 2, z0 - 2)?.resource === targetResource
              ? 14
              : 0;
          const k = `MV4-S:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [l1.drill, r1.drill, l2.drill, r2.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 2,
              symmetric: true,
              score: 760 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                beltX - 3,
                beltX + 3,
                z0,
                z0 + 5,
                2
              ),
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
            sampleCapytorioBaseResource(beltX, z0 - 1)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(beltX - 2, z0 + 7)?.resource === targetResource ||
            sampleCapytorioBaseResource(beltX + 2, z0 + 7)?.resource === targetResource
              ? 14
              : 0;
          const k = `MV4-N:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [l2.drill, r2.drill, l1.drill, r1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 0,
              symmetric: true,
              score: 760 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                beltX - 3,
                beltX + 3,
                z0,
                z0 + 5,
                0
              ),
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
            sampleCapytorioBaseResource(x0 + 6, beltZ)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(x0 - 2, beltZ - 2)?.resource === targetResource ||
            sampleCapytorioBaseResource(x0 - 2, beltZ + 2)?.resource === targetResource
              ? 14
              : 0;
          const k = `MH4-E:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [t1.drill, b1.drill, t2.drill, b2.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 1,
              symmetric: true,
              score: 760 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                x0,
                x0 + 5,
                beltZ - 3,
                beltZ + 3,
                1
              ),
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
            sampleCapytorioBaseResource(x0 - 1, beltZ)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(x0 + 7, beltZ - 2)?.resource === targetResource ||
            sampleCapytorioBaseResource(x0 + 7, beltZ + 2)?.resource === targetResource
              ? 14
              : 0;
          const k = `MH4-W:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [t2.drill, b2.drill, t1.drill, b1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 3,
              symmetric: true,
              score: 760 + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                x0,
                x0 + 5,
                beltZ - 3,
                beltZ + 3,
                3
              ),
            });
          }
        }
      }
    }
  }

  // --- Tier 1b: Symmetric 1x2 opposing drills facing a shared 1-tile ore spine belt (2 drills) ---
  if (targetDrills === 2 || (targetDrills >= 4 && results.length < 6)) {
    const tierScore = targetDrills === 2 ? 720 : 540;
    for (let beltX = minX - 1; beltX <= maxX + 1; beltX++) {
      for (let z0 = minZ - 2; z0 <= maxZ + 1; z0++) {
        const localRes = new Set(reserved);
        const l1 = validateDrill(beltX - 3, z0, 1, 'left', localRes);
        if (!l1) continue;
        reserveRect(localRes, l1.drill.gx, l1.drill.gz, 3, 3);

        const r1 = validateDrill(beltX + 1, z0, 3, 'right', localRes);
        if (!r1) continue;
        reserveRect(localRes, r1.drill.gx, r1.drill.gz, 3, 3);

        if (!isTileAvailable(engine, localRes, beltX, z0 + 1)) continue;

        const matchSum = l1.matchTiles + r1.matchTiles;
        const centerDist = Math.hypot(beltX, z0 + 1);

        // Exit South (dir = 2): belt runs z0+1 .. z0+3 (tail open North at z0-1)
        if (
          isTileAvailable(engine, localRes, beltX, z0 + 2) &&
          isTileAvailable(engine, localRes, beltX, z0 + 3)
        ) {
          const belt: GridCoord[] = [
            { gx: beltX, gz: z0 + 1 },
            { gx: beltX, gz: z0 + 2 },
            { gx: beltX, gz: z0 + 3 },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(beltX, z0 + 3)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(beltX - 2, z0 - 2)?.resource === targetResource ||
            sampleCapytorioBaseResource(beltX + 2, z0 - 2)?.resource === targetResource
              ? 14
              : 0;
          const k = `MV2-S:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [l1.drill, r1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 2,
              symmetric: true,
              score: tierScore + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                beltX - 3,
                beltX + 3,
                z0,
                z0 + 2,
                2
              ),
            });
          }
        }

        // Exit North (dir = 0): belt runs z0+1 .. z0-1 (tail open South at z0+3)
        if (
          isTileAvailable(engine, localRes, beltX, z0) &&
          isTileAvailable(engine, localRes, beltX, z0 - 1)
        ) {
          const belt: GridCoord[] = [
            { gx: beltX, gz: z0 + 1 },
            { gx: beltX, gz: z0 },
            { gx: beltX, gz: z0 - 1 },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(beltX, z0 - 1)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(beltX - 2, z0 + 4)?.resource === targetResource ||
            sampleCapytorioBaseResource(beltX + 2, z0 + 4)?.resource === targetResource
              ? 14
              : 0;
          const k = `MV2-N:${beltX},${z0}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [l1.drill, r1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 0,
              symmetric: true,
              score: tierScore + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                beltX - 3,
                beltX + 3,
                z0,
                z0 + 2,
                0
              ),
            });
          }
        }
      }
    }

    for (let beltZ = minZ - 1; beltZ <= maxZ + 1; beltZ++) {
      for (let x0 = minX - 2; x0 <= maxX + 1; x0++) {
        const localRes = new Set(reserved);
        const t1 = validateDrill(x0, beltZ - 3, 2, 'left', localRes);
        if (!t1) continue;
        reserveRect(localRes, t1.drill.gx, t1.drill.gz, 3, 3);

        const b1 = validateDrill(x0, beltZ + 1, 0, 'right', localRes);
        if (!b1) continue;
        reserveRect(localRes, b1.drill.gx, b1.drill.gz, 3, 3);

        if (!isTileAvailable(engine, localRes, x0 + 1, beltZ)) continue;

        const matchSum = t1.matchTiles + b1.matchTiles;
        const centerDist = Math.hypot(x0 + 1, beltZ);

        // Exit East (dir = 1)
        if (
          isTileAvailable(engine, localRes, x0 + 2, beltZ) &&
          isTileAvailable(engine, localRes, x0 + 3, beltZ)
        ) {
          const belt: GridCoord[] = [
            { gx: x0 + 1, gz: beltZ },
            { gx: x0 + 2, gz: beltZ },
            { gx: x0 + 3, gz: beltZ },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(x0 + 3, beltZ)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(x0 - 2, beltZ - 2)?.resource === targetResource ||
            sampleCapytorioBaseResource(x0 - 2, beltZ + 2)?.resource === targetResource
              ? 14
              : 0;
          const k = `MH2-E:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [t1.drill, b1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 1,
              symmetric: true,
              score: tierScore + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                x0,
                x0 + 2,
                beltZ - 3,
                beltZ + 3,
                1
              ),
            });
          }
        }

        // Exit West (dir = 3)
        if (
          isTileAvailable(engine, localRes, x0, beltZ) &&
          isTileAvailable(engine, localRes, x0 - 1, beltZ)
        ) {
          const belt: GridCoord[] = [
            { gx: x0 + 1, gz: beltZ },
            { gx: x0, gz: beltZ },
            { gx: x0 - 1, gz: beltZ },
          ];
          const exitOffOre =
            sampleCapytorioBaseResource(x0 - 1, beltZ)?.resource !== targetResource ? 18 : 0;
          const tailHasOre =
            sampleCapytorioBaseResource(x0 + 4, beltZ - 2)?.resource === targetResource ||
            sampleCapytorioBaseResource(x0 + 4, beltZ + 2)?.resource === targetResource
              ? 14
              : 0;
          const k = `MH2-W:${x0},${beltZ}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            results.push({
              drills: [t1.drill, b1.drill],
              oreBelt: belt,
              exitTile: belt[belt.length - 1],
              beltDir: 3,
              symmetric: true,
              score: tierScore + matchSum * 10 + exitOffOre + tailHasOre - centerDist * 1.1,
              expansionClearanceTiles: computeMiningTailClearance(
                x0,
                x0 + 2,
                beltZ - 3,
                beltZ + 3,
                3
              ),
            });
          }
        }
      }
    }
  }

  // --- Tier 2: Adaptive line-packed drills along straight N/E/S/W ore belts (fallback for small/narrow patches) ---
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
              expansionClearanceTiles: computeMiningTailClearance(
                beltX - 3,
                beltX + 3,
                zStart - 1,
                zEnd + 1,
                2
              ),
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
              expansionClearanceTiles: computeMiningTailClearance(
                beltX - 3,
                beltX + 3,
                zStart - 1,
                zEnd + 1,
                0
              ),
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
              expansionClearanceTiles: computeMiningTailClearance(
                xStart - 1,
                xEnd + 1,
                beltZ - 3,
                beltZ + 3,
                1
              ),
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
              expansionClearanceTiles: computeMiningTailClearance(
                xStart - 1,
                xEnd + 1,
                beltZ - 3,
                beltZ + 3,
                3
              ),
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
  if (targetDrills <= 4 || diverse.length === 0) {
    return diverse;
  }

  // Expand each diverse mining seed across the primary opposing column AND parallel adjacent
  // opposing columns (8-tile lateral spacing: 3-tile drill + 1-tile belt + 3-tile drill + 1-tile pole/walk strip)
  // until we reach `targetDrills` (24 drills = full yellow belt) or saturate the ore patch.
  const expanded = diverse.map((cand) =>
    expandMiningArrayToFullBelt(engine, cand, oreTiles, targetResource, reserved, targetDrills)
  );
  expanded.sort((a, b) => {
    if (b.drills.length !== a.drills.length) return b.drills.length - a.drills.length;
    return b.score - a.score;
  });
  return expanded;
}

function expandMiningArrayToFullBelt(
  engine: CapytorioFactoryEngine,
  base: ScalableIronMiningArrayCandidate,
  oreTiles: readonly GridCoord[],
  targetResource: 'iron_ore' | 'copper_ore',
  reserved: ReadonlySet<string>,
  targetDrills: number
): ScalableIronMiningArrayCandidate {
  if (base.drills.length === 0 || base.oreBelt.length === 0 || base.drills.length >= targetDrills) {
    return base;
  }

  const isVert = base.beltDir === 0 || base.beltDir === 2;
  const fwd: 1 | -1 = base.beltDir === 2 || base.beltDir === 1 ? 1 : -1;
  const primaryCross = isVert ? base.exitTile.gx : base.exitTile.gz;
  const toWorld = (along: number, cross: number): GridCoord =>
    isVert ? { gx: cross, gz: along } : { gx: along, gz: cross };
  const leftDir: CapytorioDirection = isVert ? 1 : 2;
  const rightDir: CapytorioDirection = isVert ? 3 : 0;

  // Full patch bounds across all ore tiles (no 200-tile cap) so large starter patches pack completely
  let patchMinAlong = Infinity;
  let patchMaxAlong = -Infinity;
  let patchMinCross = Infinity;
  let patchMaxCross = -Infinity;
  for (let i = 0; i < oreTiles.length; i++) {
    const t = oreTiles[i];
    const a = isVert ? t.gz : t.gx;
    const c = isVert ? t.gx : t.gz;
    if (a < patchMinAlong) patchMinAlong = a;
    if (a > patchMaxAlong) patchMaxAlong = a;
    if (c < patchMinCross) patchMinCross = c;
    if (c > patchMaxCross) patchMaxCross = c;
  }

  const localRes = new Set<string>(reserved);
  const drills: IronMiningDrillPlan[] = base.drills.slice();
  const oreBelt: GridCoord[] = base.oreBelt.slice();
  const auxBelts: Array<{ path: GridCoord[]; finalDir: CapytorioDirection }> = [];

  for (let i = 0; i < drills.length; i++) {
    reserveRect(localRes, drills[i].gx, drills[i].gz, 3, 3);
  }
  for (let i = 0; i < oreBelt.length; i++) {
    localRes.add(tileKey(oreBelt[i].gx, oreBelt[i].gz));
  }

  let minDrillAlong = Infinity;
  let maxDrillAlong = -Infinity;
  for (let i = 0; i < drills.length; i++) {
    const a = isVert ? drills[i].gz : drills[i].gx;
    if (a < minDrillAlong) minDrillAlong = a;
    if (a > maxDrillAlong) maxDrillAlong = a;
  }
  const rowPhase = ((minDrillAlong % 3) + 3) % 3;

  let beltStartAlong = isVert ? oreBelt[0].gz : oreBelt[0].gx;
  let beltEndAlong = isVert ? oreBelt[oreBelt.length - 1].gz : oreBelt[oreBelt.length - 1].gx;

  const tryDrillAt = (
    rowAlong: number,
    colCross: number,
    side: 'left' | 'right',
    resSet: ReadonlySet<string>
  ): IronMiningDrillPlan | null => {
    const origin = toWorld(rowAlong, side === 'left' ? colCross - 3 : colCross + 1);
    if (!isRectAvailable(engine, resSet, origin.gx, origin.gz, 3, 3)) return null;
    if (!evaluateDrillOreMatch(engine, origin.gx, origin.gz, targetResource).valid) return null;
    return {
      gx: origin.gx,
      gz: origin.gz,
      dir: side === 'left' ? leftDir : rightDir,
      ejectTile: toWorld(rowAlong + 1, colCross),
      side,
    };
  };

  // Step 1: Extend primary opposing column backward along -fwd (step = 3)
  let backRow = fwd > 0 ? minDrillAlong - 3 : maxDrillAlong + 3;
  for (let stepIdx = 0; stepIdx < 14 && drills.length < targetDrills; stepIdx++) {
    if (backRow < patchMinAlong - 2 || backRow > patchMaxAlong) break;
    const candLeft = tryDrillAt(backRow, primaryCross, 'left', localRes);
    const candRight = tryDrillAt(backRow, primaryCross, 'right', localRes);
    if (candLeft || candRight) {
      const ejectAlong = backRow + 1;
      const prepend: GridCoord[] = [];
      let beltOk = true;
      for (let a = ejectAlong; a !== beltStartAlong; a += fwd) {
        const pt = toWorld(a, primaryCross);
        if (!isTileAvailable(engine, localRes, pt.gx, pt.gz)) {
          beltOk = false;
          break;
        }
        prepend.push(pt);
      }
      if (beltOk) {
        if (candLeft && drills.length < targetDrills) {
          drills.push(candLeft);
          reserveRect(localRes, candLeft.gx, candLeft.gz, 3, 3);
        }
        if (candRight && drills.length < targetDrills) {
          drills.push(candRight);
          reserveRect(localRes, candRight.gx, candRight.gz, 3, 3);
        }
        if (prepend.length > 0) {
          for (let i = 0; i < prepend.length; i++) {
            localRes.add(tileKey(prepend[i].gx, prepend[i].gz));
          }
          oreBelt.unshift(...prepend);
          beltStartAlong = ejectAlong;
        }
        if (backRow < minDrillAlong) minDrillAlong = backRow;
        if (backRow > maxDrillAlong) maxDrillAlong = backRow;
      }
    }
    backRow -= fwd * 3;
  }

  // Step 2: Extend primary opposing column forward along +fwd (step = 3)
  let fwdRow = fwd > 0 ? maxDrillAlong + 3 : minDrillAlong - 3;
  for (let stepIdx = 0; stepIdx < 14 && drills.length < targetDrills; stepIdx++) {
    if (fwdRow < patchMinAlong - 2 || fwdRow > patchMaxAlong) break;
    const candLeft = tryDrillAt(fwdRow, primaryCross, 'left', localRes);
    const candRight = tryDrillAt(fwdRow, primaryCross, 'right', localRes);
    if (candLeft || candRight) {
      const needFront = fwd > 0 ? Math.max(beltEndAlong, fwdRow + 3) : Math.min(beltEndAlong, fwdRow - 1);
      const append: GridCoord[] = [];
      let beltOk = true;
      for (let a = beltEndAlong + fwd; fwd > 0 ? a <= needFront : a >= needFront; a += fwd) {
        const pt = toWorld(a, primaryCross);
        if (!isTileAvailable(engine, localRes, pt.gx, pt.gz)) {
          beltOk = false;
          break;
        }
        append.push(pt);
      }
      if (beltOk) {
        if (candLeft && drills.length < targetDrills) {
          drills.push(candLeft);
          reserveRect(localRes, candLeft.gx, candLeft.gz, 3, 3);
        }
        if (candRight && drills.length < targetDrills) {
          drills.push(candRight);
          reserveRect(localRes, candRight.gx, candRight.gz, 3, 3);
        }
        if (append.length > 0) {
          for (let i = 0; i < append.length; i++) {
            localRes.add(tileKey(append[i].gx, append[i].gz));
          }
          oreBelt.push(...append);
          beltEndAlong = needFront;
        }
        if (fwdRow < minDrillAlong) minDrillAlong = fwdRow;
        if (fwdRow > maxDrillAlong) maxDrillAlong = fwdRow;
      }
    }
    fwdRow += fwd * 3;
  }

  // Track frontmost occupied drill edge along +fwd so auxiliary lateral merge belts never collide with drills
  let frontMostDrillEdge = fwd > 0 ? maxDrillAlong + 2 : minDrillAlong;

  // Step 3: Pack parallel adjacent opposing columns (+/-8, +/-16, +/-24 tiles laterally)
  // and side-load their center belts cleanly into the primary ore belt just ahead of the drills.
  const colOffsets = [8, -8, 16, -16, 24, -24];
  const alignStart = (() => {
    const raw = patchMinAlong - 2;
    const rem = ((raw % 3) + 3) % 3;
    const delta = (rowPhase - rem + 3) % 3;
    return raw + delta;
  })();

  for (let oi = 0; oi < colOffsets.length && drills.length < targetDrills; oi++) {
    const colOffset = colOffsets[oi];
    const auxCross = primaryCross + colOffset;
    if (auxCross + 3 < patchMinCross || auxCross - 3 > patchMaxCross) continue;

    const colRes = new Set<string>(localRes);
    const colDrills: IronMiningDrillPlan[] = [];
    const remainingBudget = targetDrills - drills.length;

    for (let r = alignStart; r <= patchMaxAlong && colDrills.length < remainingBudget; r += 3) {
      const l = tryDrillAt(r, auxCross, 'left', colRes);
      if (l && colDrills.length < remainingBudget) {
        colDrills.push(l);
        reserveRect(colRes, l.gx, l.gz, 3, 3);
      }
      const rt = tryDrillAt(r, auxCross, 'right', colRes);
      if (rt && colDrills.length < remainingBudget) {
        colDrills.push(rt);
        reserveRect(colRes, rt.gx, rt.gz, 3, 3);
      }
    }
    if (colDrills.length === 0) continue;

    let auxBackEject = fwd > 0 ? Infinity : -Infinity;
    let auxFrontEdge = fwd > 0 ? -Infinity : Infinity;
    for (let i = 0; i < colDrills.length; i++) {
      const a = isVert ? colDrills[i].gz : colDrills[i].gx;
      const ejectA = a + 1;
      const edgeA = fwd > 0 ? a + 2 : a;
      if (fwd > 0) {
        if (ejectA < auxBackEject) auxBackEject = ejectA;
        if (edgeA > auxFrontEdge) auxFrontEdge = edgeA;
      } else {
        if (ejectA > auxBackEject) auxBackEject = ejectA;
        if (edgeA < auxFrontEdge) auxFrontEdge = edgeA;
      }
    }

    const combinedFrontEdge =
      fwd > 0
        ? Math.max(frontMostDrillEdge, auxFrontEdge)
        : Math.min(frontMostDrillEdge, auxFrontEdge);
    const crossStep = colOffset > 0 ? -1 : 1;
    const turnDir: CapytorioDirection = isVert
      ? crossStep < 0
        ? 3
        : 1
      : crossStep < 0
        ? 0
        : 2;

    let merged = false;
    for (let ahead = 1; ahead <= 5 && !merged; ahead++) {
      const mergeAlong = combinedFrontEdge + fwd * ahead;
      const needPrimaryFront =
        fwd > 0
          ? Math.max(beltEndAlong, mergeAlong + fwd)
          : Math.min(beltEndAlong, mergeAlong + fwd);

      const primaryExt: GridCoord[] = [];
      let ok = true;
      for (let a = beltEndAlong + fwd; fwd > 0 ? a <= needPrimaryFront : a >= needPrimaryFront; a += fwd) {
        const pt = toWorld(a, primaryCross);
        if (!isTileAvailable(engine, colRes, pt.gx, pt.gz)) {
          ok = false;
          break;
        }
        primaryExt.push(pt);
      }
      if (!ok) continue;

      const auxPath: GridCoord[] = [];
      for (let a = auxBackEject; fwd > 0 ? a <= mergeAlong : a >= mergeAlong; a += fwd) {
        const pt = toWorld(a, auxCross);
        if (!isTileAvailable(engine, colRes, pt.gx, pt.gz)) {
          ok = false;
          break;
        }
        auxPath.push(pt);
      }
      if (!ok) continue;

      for (let c = auxCross + crossStep; c !== primaryCross; c += crossStep) {
        const pt = toWorld(mergeAlong, c);
        if (!isTileAvailable(engine, colRes, pt.gx, pt.gz)) {
          ok = false;
          break;
        }
        auxPath.push(pt);
      }
      if (!ok || auxPath.length < 2) continue;

      // Commit auxiliary column drills + primary belt extension + side-loading merge belt
      for (let i = 0; i < colDrills.length; i++) {
        drills.push(colDrills[i]);
        reserveRect(localRes, colDrills[i].gx, colDrills[i].gz, 3, 3);
      }
      for (let i = 0; i < primaryExt.length; i++) {
        oreBelt.push(primaryExt[i]);
        localRes.add(tileKey(primaryExt[i].gx, primaryExt[i].gz));
      }
      for (let i = 0; i < auxPath.length; i++) {
        localRes.add(tileKey(auxPath[i].gx, auxPath[i].gz));
      }
      auxBelts.push({ path: auxPath, finalDir: turnDir });
      beltEndAlong = needPrimaryFront;
      frontMostDrillEdge = combinedFrontEdge;
      merged = true;
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < drills.length; i++) {
    const d = drills[i];
    if (d.gx < minX) minX = d.gx;
    if (d.gx + 2 > maxX) maxX = d.gx + 2;
    if (d.gz < minZ) minZ = d.gz;
    if (d.gz + 2 > maxZ) maxZ = d.gz + 2;
  }

  return {
    drills,
    oreBelt,
    auxBelts: auxBelts.length > 0 ? auxBelts : undefined,
    exitTile: oreBelt[oreBelt.length - 1],
    beltDir: base.beltDir,
    symmetric: base.symmetric,
    score: base.score + (drills.length - base.drills.length) * 140,
    expansionClearanceTiles: computeMiningTailClearance(minX, maxX, minZ, maxZ, base.beltDir),
  };
}

/**
 * Instantiates a canonical off-patch counter-flow expandable Electric smelting column transformed
 * by `sym` (across all 8 planar symmetries: 4 rotations x 2 horizontal mirrors).
 *
 * - `double_row` (`15 x (6 + rows*3)`, `rows = 2` -> `15 x 12` for 4 furnaces, `rows = 1` -> `15 x 9`
 *   for 2 furnaces):
 *   - Ore enters at `(0, 0)` straight into a left-aligned Splitter at `(0..1, 1)` facing South (`dir=2`).
 *   - Outer-left ore belt continues straight South down `lx = 0`; outer-right ore belt crosses `lz = 2`
 *     to `lx = 12` and runs South down `lx = 12`.
 *   - Opposing 3x3 Electric furnace columns sit at `lx = 2..4` and `lx = 8..10` starting at `lz = 6`,
 *     with input Inserters at `lx = 1` / `lx = 11` and output Inserters at `lx = 5` / `lx = 7`.
 *   - The shared center plate output belt at `lx = 6` flows COUNTER-FLOW (North, back toward the top!),
 *     feeds an inline buffer Inserter `(7, 5)` -> Iron chest `(8, 5)`, turns East along `lz = 4`,
 *     dives beneath the outer-right ore belt `(12, 4)` via an Underground belt `(11, 4) -> (13, 4)`,
 *     and exits cleanly at `(14, 4)`.
 *   - The entire far end (`lz >= 6 + rows*3`) stays 100% open so players can extend the 3 vertical
 *     belts and stamp additional furnace pairs downward without relocating any belt, chest, or splitter!
 * - `single_row` (`7 x (2 + N*3)`): Compact counter-flow fallback for cramped/island terrain with
 *   ore flowing South on `lx = 0`, plates returning North on `lx = 6`, inline buffer chest at `(4, 1)`,
 *   and an open bottom end for downward expansion.
 */
function buildOffPatchSmelterTemplate(
  sym: HubSymmetryTransform,
  resource: 'iron_ore' | 'copper_ore',
  layout: 'double_row' | 'single_row',
  furnaceCount: number,
  oreOverlap: number,
  alignedExitKey?: string,
  outwardAlignment?: number
): OffPatchIronSmelterArrayPlan {
  const isIron = resource === 'iron_ore';
  const resName = isIron ? 'Iron' : 'Copper';
  const oreName = isIron ? 'Iron ore' : 'Copper ore';
  const plateName = isIron ? 'Iron plate' : 'Copper plate';
  const chestSlotLimit = 2;
  const flowDir = transformHubDir(2, sym.rot, sym.mirrorX);
  const counterDir = transformHubDir(0, sym.rot, sym.mirrorX);
  const exitSideDir = transformHubDir(1, sym.rot, sym.mirrorX);

  if (layout === 'double_row') {
    const rows = Math.max(1, Math.floor(furnaceCount / 2));
    const bottomZ = 6 + rows * 3 - 1;
    const lastInserterZ = 7 + (rows - 1) * 3;

    const intakeTile = transformHubPoint(sym, 0, 0);
    const splitter = transformHubMachine(
      sym,
      'splitter',
      0,
      1,
      2,
      `Placing ${resName} smelter ore intake Splitter`,
      undefined,
      undefined,
      `Aligning the Splitter straight with the incoming ${oreName} belt splits ore evenly onto both outer lanes with zero detours.`
    );

    const leftOrePts: Array<[number, number]> = [];
    for (let z = 2; z <= bottomZ; z++) leftOrePts.push([0, z]);

    const rightOrePts: Array<[number, number]> = [];
    for (let x = 1; x <= 12; x++) rightOrePts.push([x, 2]);
    for (let z = 3; z <= bottomZ; z++) rightOrePts.push([12, z]);

    const oreBelts: OffPatchIronSmelterOreBeltPlan[] = [
      {
        label: `Laying outer left ${oreName} smelter input belt`,
        thought: `Running the outer ${oreName} belt straight down from the Splitter leaves its far end completely open so you can extend the smelting stack anytime.`,
        path: buildStraightTransformedBelt(sym, leftOrePts),
        finalDir: flowDir,
      },
      {
        label: `Laying outer right ${oreName} smelter input belt`,
        thought: `Bridging the second Splitter lane across the top and down the opposite flank creates a symmetric, infinitely extendable double-row ${resName} smelting column.`,
        path: buildStraightTransformedBelt(sym, rightOrePts),
        finalDir: flowDir,
      },
    ];

    const inputInserters: PlannedMachineBuild[] = [];
    const furnaces: PlannedMachineBuild[] = [];
    const outputInserters: PlannedMachineBuild[] = [];

    for (let r = 0; r < rows; r++) {
      const zBase = 6 + r * 3;
      const zMid = zBase + 1;
      const leftNum = r * 2 + 1;
      const rightNum = r * 2 + 2;

      inputInserters.push(
        transformHubMachine(
          sym,
          'inserter',
          1,
          zMid,
          1,
          `Placing ${oreName} input Inserter #${leftNum}`,
          undefined,
          undefined,
          r === 0
            ? `Feeds raw ${oreName} from the outer input belt into Electric furnace #1—keeping furnaces off the ore patch so both mining and smelting scale cleanly.`
            : `Repeating the same outer-belt input Inserter for row #${r + 1} shows how fast it is to stamp extra smelting pairs downward.`
        ),
        transformHubMachine(
          sym,
          'inserter',
          11,
          zMid,
          3,
          `Placing ${oreName} input Inserter #${rightNum}`,
          undefined,
          undefined,
          `Mirrors the outer-belt input Inserter on the opposite column so both rows of Electric furnaces stay evenly fed.`
        )
      );

      furnaces.push(
        transformHubMachine(
          sym,
          'furnace',
          2,
          zBase,
          1,
          `Placing off-patch ${resName} Electric furnace #${leftNum}`,
          undefined,
          undefined,
          r === 0
            ? `Building ${resName} Electric furnaces OFF the ore patch leaves 100% of the ore free for more miners and gives us clean room to expand this column.`
            : `Adding Electric furnace #${leftNum} directly flush below row #${r} leaves zero wasted tiles and keeps the far end open for more rows.`
        ),
        transformHubMachine(
          sym,
          'furnace',
          8,
          zBase,
          3,
          `Placing off-patch ${resName} Electric furnace #${rightNum}`,
          undefined,
          undefined,
          r === 0
            ? `Mirroring Electric furnace #2 across the center aisle fills both lanes of our central ${plateName} belt at once.`
            : `Completing row #${r + 1} on the right side mirrors the left column—just keep dragging the 3 belts and stamping pairs whenever you need more plates!`
        )
      );

      outputInserters.push(
        transformHubMachine(
          sym,
          'inserter',
          5,
          zMid,
          1,
          `Placing ${plateName} output Inserter #${leftNum}`,
          undefined,
          undefined,
          r === 0
            ? `Unloads freshly smelted ${plateName}s onto one lane of the shared center belt flowing back toward the top exit.`
            : `Drops finished ${plateName}s from furnace #${leftNum} onto the shared counter-flow center belt.`
        ),
        transformHubMachine(
          sym,
          'inserter',
          7,
          zMid,
          3,
          `Placing ${plateName} output Inserter #${rightNum}`,
          undefined,
          undefined,
          r === 0
            ? `Unloading from the opposite side fills the second lane of the center ${plateName} belt automatically.`
            : `Drops finished ${plateName}s from furnace #${rightNum} onto the opposite lane of the center belt.`
        )
      );
    }

    // Counter-flow center plate belt: runs North from lastInserterZ -> 4, turns East 6..11,
    // dives under outer-right ore belt at (12, 4) via Underground belt (11, 4) -> (13, 4), exits at (14, 4).
    const platePts: Array<[number, number]> = [];
    for (let z = lastInserterZ; z >= 4; z--) platePts.push([6, z]);
    for (let x = 7; x <= 11; x++) platePts.push([x, 4]);
    platePts.push([13, 4], [14, 4]);

    const plateBelt = buildStraightTransformedBelt(sym, platePts);
    const plateBeltTunnels: PlannedTunnelPair[] = [
      {
        entry: transformHubPoint(sym, 11, 4),
        exit: transformHubPoint(sym, 13, 4),
        dir: exitSideDir,
      },
    ];

    const bufferInserter = transformHubMachine(
      sym,
      'inserter',
      7,
      5,
      1,
      `Placing ${plateName} buffer Inserter`,
      undefined,
      undefined,
      `Tucking a side-tap Inserter right beside the top of the counter-flow ${plateName} belt keeps a buffer chest handy without blocking future furnace rows below.`
    );
    const bufferChest = transformHubMachine(
      sym,
      'chest',
      8,
      5,
      1,
      `Placing ${plateName} Iron chest (smelter buffer)`,
      undefined,
      chestSlotLimit,
      `Capping this ${plateName} buffer chest to ${chestSlotLimit} slots gives us quick crafting plates while overflow flows straight under the ore belt to our Hub.`
    );

    const expansionClearanceTiles: GridCoord[] = [];
    for (let z = bottomZ + 1; z <= bottomZ + 24; z++) {
      for (let x = 0; x <= 12; x++) {
        expansionClearanceTiles.push(transformHubPoint(sym, x, z));
      }
    }
    const front0 = transformHubPoint(sym, 0, bottomZ + 1);
    const front1 = transformHubPoint(sym, 1, bottomZ + 1);

    let copyPasteBuild: OffPatchIronSmelterCopyPastePlan | undefined;
    if (rows >= 4) {
      const fullBlockCount = Math.floor(rows / 2); // Each tileable block = 2 rows = 4 Electric furnaces (6 tiles tall)
      const firstModuleBottomZ = 11; // z = 6..11 covers rows 0..1 (4 furnaces)
      const firstLeftOrePts: Array<[number, number]> = [];
      for (let z = 2; z <= firstModuleBottomZ; z++) firstLeftOrePts.push([0, z]);
      const firstRightOrePts: Array<[number, number]> = [];
      for (let x = 1; x <= 12; x++) firstRightOrePts.push([x, 2]);
      for (let z = 3; z <= firstModuleBottomZ; z++) firstRightOrePts.push([12, z]);

      const firstModuleOreBelts: OffPatchIronSmelterOreBeltPlan[] = [
        {
          label: `Laying outer left ${oreName} belt for starter 4-furnace block`,
          thought: `We only lay the first 4 furnaces by hand (2 pairs + power poles), then use Copy (Ctrl+C) and Paste (Ctrl+V) to rapidly expand to ${fullBlockCount * 4} furnaces!`,
          path: buildStraightTransformedBelt(sym, firstLeftOrePts),
          finalDir: flowDir,
        },
        {
          label: `Laying outer right ${oreName} belt for starter 4-furnace block`,
          thought: `Completing the first repeatable 4-furnace block with symmetric outer ${oreName} lanes so it copies and pastes cleanly down the column.`,
          path: buildStraightTransformedBelt(sym, firstRightOrePts),
          finalDir: flowDir,
        },
      ];

      // Include z=11..4 on center plate belt so pasting another 6-tile slice at z=12..17 connects with zero gap!
      const firstPlatePts: Array<[number, number]> = [];
      for (let z = firstModuleBottomZ; z >= 4; z--) firstPlatePts.push([6, z]);
      for (let x = 7; x <= 11; x++) firstPlatePts.push([x, 4]);
      firstPlatePts.push([13, 4], [14, 4]);
      const firstModulePlateBelt = buildStraightTransformedBelt(sym, firstPlatePts);

      // 3 Small electric poles at (1,8), (5,8), (11,8) sit inside the 13x6 block, power all 4 furnaces & 8 inserters,
      // and automatically wire-link (6 tiles <= 7.5 reach) every time the 4-furnace block is pasted!
      const firstModulePoles: PlannedMachineBuild[] = [
        transformHubMachine(
          sym,
          'chest',
          1,
          8,
          0,
          `Placing tileable ${resName} smelter power pole #1 (left flank)`,
          undefined,
          undefined,
          `Placing Small electric poles right inside our 4-furnace block means Copy (Ctrl+C) and Paste (Ctrl+V) will auto-wire power every 6 tiles!`
        ),
        transformHubMachine(
          sym,
          'chest',
          5,
          8,
          0,
          `Placing tileable ${resName} smelter power pole #2 (center aisle)`,
          undefined,
          undefined,
          `Covers the center output inserters and bridges power across to the opposite furnace column.`
        ),
        transformHubMachine(
          sym,
          'chest',
          11,
          8,
          0,
          `Placing tileable ${resName} smelter power pole #3 (right flank)`,
          undefined,
          undefined,
          `Completes power for our first 4-furnace block—now it is 100% ready to Copy (Ctrl+C) and Paste (Ctrl+V)!`
        ),
      ];
      for (let pi = 0; pi < firstModulePoles.length; pi++) {
        firstModulePoles[pi].toolId = 'small_electric_pole';
      }

      const srcCornerA = transformHubPoint(sym, 0, 6);
      const srcCornerB = transformHubPoint(sym, 12, 11);
      const sourceRect = {
        minGx: Math.min(srcCornerA.gx, srcCornerB.gx),
        maxGx: Math.max(srcCornerA.gx, srcCornerB.gx),
        minGz: Math.min(srcCornerA.gz, srcCornerB.gz),
        maxGz: Math.max(srcCornerA.gz, srcCornerB.gz),
      };

      const baseOriginWorld = transformHubPoint(sym, 0, 6);
      const stamps: PlannedCopyPasteStampTarget[] = [];
      for (let b = 1; b < fullBlockCount; b++) {
        const blockStartRow = b * 2;
        const blockZ0 = 6 + blockStartRow * 3;
        const shiftedWorld = transformHubPoint(sym, 0, blockZ0);
        const offsetGx = shiftedWorld.gx - baseOriginWorld.gx;
        const offsetGz = shiftedWorld.gz - baseOriginWorld.gz;
        const totalFurnaces = (b + 1) * 4;
        const sliceMachines: PlannedMachineBuild[] = [];

        // Belts in this 6-tile slice (left ore, right ore, center plate)
        for (let dz = 0; dz < 6; dz++) {
          const lz = blockZ0 + dz;
          const pLeft = transformHubPoint(sym, 0, lz);
          const pRight = transformHubPoint(sym, 12, lz);
          const pMid = transformHubPoint(sym, 6, lz);
          sliceMachines.push(
            {
              kind: 'place_machine',
              label: `${resName} pasted left ore belt`,
              machineType: 'belt',
              toolId: 'transport_belt',
              gx: pLeft.gx,
              gz: pLeft.gz,
              dir: flowDir,
            },
            {
              kind: 'place_machine',
              label: `${resName} pasted right ore belt`,
              machineType: 'belt',
              toolId: 'transport_belt',
              gx: pRight.gx,
              gz: pRight.gz,
              dir: flowDir,
            },
            {
              kind: 'place_machine',
              label: `${resName} pasted center plate belt`,
              machineType: 'belt',
              toolId: 'transport_belt',
              gx: pMid.gx,
              gz: pMid.gz,
              dir: counterDir,
            }
          );
        }
        // 4 furnaces + 4 input inserters + 4 output inserters in this block
        for (let fi = blockStartRow * 2; fi < blockStartRow * 2 + 4; fi++) {
          sliceMachines.push(inputInserters[fi], furnaces[fi], outputInserters[fi]);
        }
        // 3 tileable Small electric poles in this block
        for (const poleLx of [1, 5, 11]) {
          const poleBuild = transformHubMachine(
            sym,
            'chest',
            poleLx,
            blockZ0 + 2,
            0,
            `${resName} pasted smelter power pole`
          );
          poleBuild.toolId = 'small_electric_pole';
          sliceMachines.push(poleBuild);
        }

        const prevCount = b * 4;
        stamps.push({
          label: `Paste (Ctrl+V): Stamping ${resName} smelters ${prevCount} -> ${totalFurnaces}`,
          thought:
            b === 1
              ? `One Paste (Ctrl+V) click doubles our ${resName} smelting line from 4 to 8 Electric furnaces—belts, inserters, and power poles all stamped together!`
              : `Another quick Paste (Ctrl+V) scales ${resName} smelting from ${prevCount} to ${totalFurnaces} Electric furnaces in seconds!`,
          offsetGx,
          offsetGz,
          totalBuildingCount: totalFurnaces,
          machines: sliceMachines,
        });
      }

      const coveredFurnaces = fullBlockCount * 4;
      const trailingFurnaceIndices: number[] = [];
      for (let fi = coveredFurnaces; fi < furnaces.length; fi++) {
        trailingFurnaceIndices.push(fi);
      }
      const trailingOreBelts: OffPatchIronSmelterOreBeltPlan[] = [];
      const trailingPlateBelt: GridCoord[] = [];
      if (trailingFurnaceIndices.length > 0) {
        const trailZ0 = 6 + fullBlockCount * 6;
        const leftTrailPts: Array<[number, number]> = [];
        const rightTrailPts: Array<[number, number]> = [];
        const plateTrailPts: Array<[number, number]> = [];
        for (let z = trailZ0; z <= bottomZ; z++) {
          leftTrailPts.push([0, z]);
          rightTrailPts.push([12, z]);
        }
        for (let z = lastInserterZ; z >= trailZ0; z--) {
          plateTrailPts.push([6, z]);
        }
        if (leftTrailPts.length > 0) {
          trailingOreBelts.push({
            label: `Extending left ${oreName} belt for final furnace pair`,
            thought: `Extending the outer ${oreName} belt for the final matched furnace pair.`,
            path: buildStraightTransformedBelt(sym, leftTrailPts),
            finalDir: flowDir,
          });
        }
        if (rightTrailPts.length > 0) {
          trailingOreBelts.push({
            label: `Extending right ${oreName} belt for final furnace pair`,
            thought: `Extending the opposite ${oreName} belt for the final matched furnace pair.`,
            path: buildStraightTransformedBelt(sym, rightTrailPts),
            finalDir: flowDir,
          });
        }
        if (plateTrailPts.length > 0) {
          trailingPlateBelt.push(...buildStraightTransformedBelt(sym, plateTrailPts));
        }
      }

      const targetSeries = stamps.map((s) => s.totalBuildingCount).join(' -> ');
      copyPasteBuild = {
        firstModuleOreBelts,
        firstModulePlateBelt,
        firstModulePoles,
        copyPasteAction: {
          kind: 'copy_paste_module',
          label: `Copy (Ctrl+C) & Paste (Ctrl+V): Extending ${resName} smelters (4 -> ${targetSeries})`,
          thought: `Pro Tip: Build one power-tiled 4-furnace block first, press Ctrl+C (Copy) to select it, then press Ctrl+V (Paste) to rapidly expand 4 -> ${targetSeries} Electric furnaces!`,
          sourceRect,
          stamps,
        },
        trailingFurnaceIndices,
        trailingOreBelts,
        trailingPlateBelt,
      };
    }

    return {
      resource,
      layout: 'double_row',
      originGx: sym.originGx,
      originGz: sym.originGz,
      boxW: sym.boxW,
      boxH: sym.boxH,
      flowDir,
      mirrored: sym.mirrorX,
      oreOverlap,
      intakeTile,
      intakeDir: flowDir,
      splitter,
      oreBelts,
      inputInserters,
      furnaces,
      outputInserters,
      plateBelt,
      plateBeltTunnels,
      bufferInserter,
      bufferChest,
      exitTile: plateBelt[plateBelt.length - 1],
      plateDir: exitSideDir,
      expansionDir: flowDir,
      expansionClearanceTiles,
      expansionFrontStart: front0,
      expansionFrontPerpDx: front1.gx - front0.gx,
      expansionFrontPerpDz: front1.gz - front0.gz,
      expansionFrontWidth: 13,
      alignedExitKey,
      outwardAlignment,
      ...(copyPasteBuild ? { copyPasteBuild } : {}),
    };
  }

  // Compact counter-flow single-row off-patch smelting line (`7 x (2 + furnaceCount * 3)`):
  // Ore flows South on lx=0, plates return North on lx=6, inline buffer chest at (4, 1), far end 100% open!
  const bottomZ = 2 + furnaceCount * 3 - 1;
  const lastInserterZ = 2 + (furnaceCount - 1) * 3 + 1;
  const intakeTile = transformHubPoint(sym, 0, 0);
  const orePts: Array<[number, number]> = [];
  for (let z = 1; z <= bottomZ; z++) {
    orePts.push([0, z]);
  }
  const oreBelts: OffPatchIronSmelterOreBeltPlan[] = [
    {
      label: `Laying off-patch ${oreName} smelter input belt`,
      thought: `A straight ${oreName} input belt runs down our off-patch smelting row with its far end open so you can extend the line and add more Electric furnaces anytime.`,
      path: buildStraightTransformedBelt(sym, orePts),
      finalDir: flowDir,
    },
  ];
  const inputInserters: PlannedMachineBuild[] = [];
  const furnaces: PlannedMachineBuild[] = [];
  const outputInserters: PlannedMachineBuild[] = [];
  for (let i = 0; i < furnaceCount; i++) {
    const num = i + 1;
    const zBase = 2 + i * 3;
    inputInserters.push(
      transformHubMachine(
        sym,
        'inserter',
        1,
        zBase + 1,
        1,
        `Placing ${oreName} input Inserter #${num}`,
        undefined,
        undefined,
        i === 0
          ? `Loads raw ${oreName} from the input belt into Electric furnace #1—keeping mining and smelting cleanly separated.`
          : `Feeds ${oreName} from the shared input belt into Electric furnace #${num} along the extendable smelting row.`
      )
    );
    furnaces.push(
      transformHubMachine(
        sym,
        'furnace',
        2,
        zBase,
        1,
        `Placing off-patch ${resName} Electric furnace #${num}`,
        undefined,
        undefined,
        i === 0
          ? `Placing Electric furnaces on clear dry ground OFF the ${resName} patch leaves the entire ore patch open so you can scale up miners freely.`
          : `Repeating Electric furnace #${num} in a clean straight line lets you extend both parallel belts downward and stamp more furnaces anytime.`
      )
    );
    outputInserters.push(
      transformHubMachine(
        sym,
        'inserter',
        5,
        zBase + 1,
        1,
        `Placing ${plateName} output Inserter #${num}`,
        undefined,
        undefined,
        i === 0
          ? `Swings smelted ${plateName}s onto the counter-flow output belt heading back out the top so the bottom end stays free to expand.`
          : `Drops finished ${plateName}s from furnace #${num} onto the shared counter-flow output belt.`
      )
    );
  }
  const platePts: Array<[number, number]> = [];
  for (let z = lastInserterZ; z >= 0; z--) {
    platePts.push([6, z]);
  }
  const plateBelt = buildStraightTransformedBelt(sym, platePts);
  const bufferInserter = transformHubMachine(
    sym,
    'inserter',
    5,
    1,
    3,
    `Placing ${plateName} buffer Inserter`,
    undefined,
    undefined,
    `Side-taps ${plateName}s at the top of the counter-flow output belt into a buffer chest without blocking downward expansion.`
  );
  const bufferChest = transformHubMachine(
    sym,
    'chest',
    4,
    1,
    3,
    `Placing ${plateName} Iron chest (smelter buffer)`,
    undefined,
    chestSlotLimit,
    `Capping this ${plateName} buffer chest to ${chestSlotLimit} slots keeps crafting plates handy while overflow continues straight to the Hub.`
  );

  const expansionClearanceTiles: GridCoord[] = [];
  for (let z = bottomZ + 1; z <= bottomZ + 24; z++) {
    for (let x = 0; x <= 6; x++) {
      expansionClearanceTiles.push(transformHubPoint(sym, x, z));
    }
  }
  const front0 = transformHubPoint(sym, 0, bottomZ + 1);
  const front1 = transformHubPoint(sym, 1, bottomZ + 1);

  return {
    resource,
    layout: 'single_row',
    originGx: sym.originGx,
    originGz: sym.originGz,
    boxW: sym.boxW,
    boxH: sym.boxH,
    flowDir,
    mirrored: sym.mirrorX,
    oreOverlap,
    intakeTile,
    intakeDir: flowDir,
    oreBelts,
    inputInserters,
    furnaces,
    outputInserters,
    plateBelt,
    plateBeltTunnels: [],
    bufferInserter,
    bufferChest,
    exitTile: plateBelt[plateBelt.length - 1],
    plateDir: counterDir,
    expansionDir: flowDir,
    expansionClearanceTiles,
    expansionFrontStart: front0,
    expansionFrontPerpDx: front1.gx - front0.gx,
    expansionFrontPerpDz: front1.gz - front0.gz,
    expansionFrontWidth: 7,
    alignedExitKey,
    outwardAlignment,
  };
}

/**
 * Computes `(originGx, originGz)` such that `transformHubPoint(sym, 0, 0) === { gx: tx, gz: tz }`
 * for a box `[canonW x canonH]` under `(rot, mirrorX)`.
 */
function computeOriginForCanonicalZeroZero(
  tx: number,
  tz: number,
  canonW: number,
  canonH: number,
  rot: CapytorioDirection,
  mirrorX: boolean
): GridCoord {
  const mx = mirrorX ? canonW - 1 : 0;
  let rx = mx;
  let rz = 0;
  if (rot === 1) {
    rx = canonH - 1;
    rz = mx;
  } else if (rot === 2) {
    rx = canonW - 1 - mx;
    rz = canonH - 1;
  } else if (rot === 3) {
    rx = 0;
    rz = canonW - 1 - mx;
  }
  return { gx: tx - rx, gz: tz - rz };
}

/**
 * Searches clear dry ground OFF the target ore patch for a separate expandable counter-flow Electric
 * smelting array (matching the reference screenshot layout).
 *
 * 1. Actively probes straight-ahead aligned sites directly off each mining array's ore belt so the
 *    mining column feeds in a single straight line into the left-aligned Splitter (with both mirror
 *    orientations checked so the underground plate exit points toward the Starter Hub!).
 * 2. Also runs an 8-symmetry spiral search across clean off-patch terrain with automatic fallback
 *    tiers (`double_row` 4 -> `double_row` 2 -> `single_row` 4 -> `single_row` 2) for island seeds.
 */
function findOffPatchSmeltingArrayCandidates(
  engine: CapytorioFactoryEngine,
  targetResource: 'iron_ore' | 'copper_ore',
  reserved: ReadonlySet<string>,
  miningExits: ReadonlyArray<{ exitTile: GridCoord; beltDir: CapytorioDirection }>,
  hubHint: GridCoord,
  targetFurnaces: number,
  maxCandidates: number
): OffPatchIronSmelterArrayPlan[] {
  interface RawSmelterCandidate {
    sym: HubSymmetryTransform;
    layout: 'double_row' | 'single_row';
    furnaceCount: number;
    anyOreTiles: number;
    alignedExitKey?: string;
    flowDir: CapytorioDirection;
    outwardAlignment: number;
    isOutward: boolean;
    score: number;
  }

  const normalizedTarget = Math.max(2, Math.min(24, Math.floor(targetFurnaces / 2) * 2));
  const candidates: RawSmelterCandidate[] = [];
  const seenBuckets = new Set<string>();
  const miningAnchor = miningExits[0]?.exitTile ?? { gx: 0, gz: 0 };

  const midAnchor: GridCoord = {
    gx: Math.round((miningAnchor.gx + hubHint.gx) * 0.5),
    gz: Math.round((miningAnchor.gz + hubHint.gz) * 0.5),
  };
  const searchCenters: GridCoord[] = [miningAnchor, midAnchor, { gx: 0, gz: 0 }];

  // Precompute a compact local grid + 2D prefix sums covering the candidate search window
  // so O(W*H) rect availability, ore overlap, and furnace off-ore checks execute in O(1)
  // without allocating millions of tileKey strings per plan.
  const probeCount = Math.min(miningExits.length, 14);
  let minGx = Infinity;
  let maxGx = -Infinity;
  let minGz = Infinity;
  let maxGz = -Infinity;
  const expandBounds = (cx: number, cz: number, pad: number): void => {
    if (cx - pad < minGx) minGx = cx - pad;
    if (cx + pad > maxGx) maxGx = cx + pad;
    if (cz - pad < minGz) minGz = cz - pad;
    if (cz + pad > maxGz) maxGz = cz + pad;
  };
  const maxDimPad = Math.max(76, 56 + Math.floor(normalizedTarget / 2) * 3 + 24);
  expandBounds(searchCenters[0].gx, searchCenters[0].gz, maxDimPad);
  expandBounds(searchCenters[1].gx, searchCenters[1].gz, Math.max(68, maxDimPad - 10));
  expandBounds(searchCenters[2].gx, searchCenters[2].gz, Math.max(68, maxDimPad - 10));
  for (let mi = 0; mi < probeCount; mi++) {
    expandBounds(miningExits[mi].exitTile.gx, miningExits[mi].exitTile.gz, Math.max(58, maxDimPad - 20));
  }

  const gridW = maxGx - minGx + 1;
  const gridH = maxGz - minGz + 1;
  const usePrefixCache = gridW > 0 && gridH > 0 && gridW * gridH <= 560_000;
  const stride = gridW + 1;
  const blockedGrid = usePrefixCache ? new Uint8Array(gridW * gridH) : null;
  const anyOreGrid = usePrefixCache ? new Uint8Array(gridW * gridH) : null;
  const blockedSum = usePrefixCache ? new Int32Array((gridW + 1) * (gridH + 1)) : null;
  const anyOreSum = usePrefixCache ? new Int32Array((gridW + 1) * (gridH + 1)) : null;
  const targetBaseOreSum = usePrefixCache ? new Int32Array((gridW + 1) * (gridH + 1)) : null;
  const targetAnyOreSum = usePrefixCache ? new Int32Array((gridW + 1) * (gridH + 1)) : null;

  if (
    usePrefixCache &&
    blockedGrid &&
    anyOreGrid &&
    blockedSum &&
    anyOreSum &&
    targetBaseOreSum &&
    targetAnyOreSum
  ) {
    // Pre-mark reserved tiles in O(reserved.size) instead of allocating tileKey strings per grid cell
    if (reserved.size > 0) {
      for (const key of reserved) {
        const comma = key.indexOf(',');
        if (comma <= 0) continue;
        const rx = Number(key.slice(0, comma));
        const rz = Number(key.slice(comma + 1));
        if (rx >= minGx && rx <= maxGx && rz >= minGz && rz <= maxGz) {
          blockedGrid[(rz - minGz) * gridW + (rx - minGx)] = 1;
        }
      }
    }
    const hasDemoOreOverrides = engine.getDemoOreOverridesSnapshot().length > 0;
    for (let iz = 0; iz < gridH; iz++) {
      const gz = minGz + iz;
      const rowOffset = iz * gridW;
      const sumRowOffset = (iz + 1) * stride;
      const prevSumRowOffset = iz * stride;
      const inPadZ = Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= 2;
      let rowBlocked = 0;
      let rowAnyOre = 0;
      let rowTargetBase = 0;
      let rowTargetAny = 0;
      for (let ix = 0; ix < gridW; ix++) {
        const gx = minGx + ix;
        const cellIdx = rowOffset + ix;
        let isBlocked = blockedGrid[cellIdx];
        if (isBlocked === 0) {
          if (inPadZ && Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= 2) {
            isBlocked = 1;
          } else if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
            isBlocked = 1;
          }
          blockedGrid[cellIdx] = isBlocked;
        }
        const baseRes = sampleCapytorioBaseResource(gx, gz);
        const hasAnyOre = baseRes !== null ? 1 : 0;
        const isTargetBase = baseRes !== null && baseRes.resource === targetResource ? 1 : 0;
        const isTargetAny =
          isTargetBase === 1
            ? 1
            : hasDemoOreOverrides && baseRes === null && engine.getResourceAt(gx, gz)?.resource === targetResource
              ? 1
              : 0;

        anyOreGrid[cellIdx] = hasAnyOre;
        rowBlocked += isBlocked;
        rowAnyOre += hasAnyOre;
        rowTargetBase += isTargetBase;
        rowTargetAny += isTargetAny;

        const sumIdx = sumRowOffset + ix + 1;
        const aboveIdx = prevSumRowOffset + ix + 1;
        blockedSum[sumIdx] = blockedSum[aboveIdx] + rowBlocked;
        anyOreSum[sumIdx] = anyOreSum[aboveIdx] + rowAnyOre;
        targetBaseOreSum[sumIdx] = targetBaseOreSum[aboveIdx] + rowTargetBase;
        targetAnyOreSum[sumIdx] = targetAnyOreSum[aboveIdx] + rowTargetAny;
      }
    }
  }

  const inCacheRect = (gx: number, gz: number, w: number, h: number): boolean =>
    usePrefixCache &&
    gx >= minGx &&
    gz >= minGz &&
    gx + w - 1 <= maxGx &&
    gz + h - 1 <= maxGz;

  const rectPrefixSum = (sum: Int32Array, gx: number, gz: number, w: number, h: number): number => {
    const x0 = gx - minGx;
    const z0 = gz - minGz;
    const x1 = x0 + w;
    const z1 = z0 + h;
    return (
      sum[z1 * stride + x1] -
      sum[z0 * stride + x1] -
      sum[z1 * stride + x0] +
      sum[z0 * stride + x0]
    );
  };

  const isTileClearCached = (gx: number, gz: number): boolean => {
    if (blockedGrid && gx >= minGx && gx <= maxGx && gz >= minGz && gz <= maxGz) {
      return blockedGrid[(gz - minGz) * gridW + (gx - minGx)] === 0;
    }
    return isTileAvailable(engine, reserved, gx, gz);
  };

  const isRectClearCached = (gx: number, gz: number, w: number, h: number): boolean => {
    if (blockedSum && inCacheRect(gx, gz, w, h)) {
      return rectPrefixSum(blockedSum, gx, gz, w, h) === 0;
    }
    return isRectAvailable(engine, reserved, gx, gz, w, h);
  };

  const isFurnaceOffTargetOre = (
    sym: HubSymmetryTransform,
    furnaceCoords: ReadonlyArray<[number, number]>
  ): boolean => {
    const { originGx, originGz, canonW, canonH, rot, mirrorX } = sym;
    for (let i = 0; i < furnaceCoords.length; i++) {
      const fx0 = furnaceCoords[i][0];
      const fz0 = furnaceCoords[i][1];
      const mx0 = mirrorX ? canonW - 1 - fx0 : fx0;
      const mx1 = mirrorX ? canonW - 3 - fx0 : fx0 + 2;
      const mz1 = fz0 + 2;
      let ax: number;
      let az: number;
      let bx: number;
      let bz: number;
      if (rot === 0) {
        ax = originGx + mx0;
        az = originGz + fz0;
        bx = originGx + mx1;
        bz = originGz + mz1;
      } else if (rot === 1) {
        ax = originGx + (canonH - 1 - fz0);
        az = originGz + mx0;
        bx = originGx + (canonH - 1 - mz1);
        bz = originGz + mx1;
      } else if (rot === 2) {
        ax = originGx + (canonW - 1 - mx0);
        az = originGz + (canonH - 1 - fz0);
        bx = originGx + (canonW - 1 - mx1);
        bz = originGz + (canonH - 1 - mz1);
      } else {
        ax = originGx + fz0;
        az = originGz + (canonW - 1 - mx0);
        bx = originGx + mz1;
        bz = originGz + (canonW - 1 - mx1);
      }
      const fMinGx = ax < bx ? ax : bx;
      const fMinGz = az < bz ? az : bz;
      if (targetAnyOreSum && inCacheRect(fMinGx, fMinGz, 3, 3)) {
        if (rectPrefixSum(targetAnyOreSum, fMinGx, fMinGz, 3, 3) > 0) return false;
      } else {
        for (let dx = 0; dx < 3; dx++) {
          for (let dz = 0; dz < 3; dz++) {
            const tx = fMinGx + dx;
            const tz = fMinGz + dz;
            if (sampleCapytorioBaseResource(tx, tz)?.resource === targetResource) return false;
            if (engine.getResourceAt(tx, tz)?.resource === targetResource) return false;
          }
        }
      }
    }
    return true;
  };

  const countExpansionClearanceBonus = (
    sym: HubSymmetryTransform,
    canonW: number,
    canonH: number
  ): number => {
    const checkW = canonW >= 13 ? 13 : canonW;
    const { originGx, originGz, rot, mirrorX } = sym;
    // Inline affine step vectors for (lx, canonH + dz) -> (wx, wz) with zero object allocations
    let baseWx: number;
    let baseWz: number;
    let stepLxX: number;
    let stepLxZ: number;
    let stepDzX: number;
    let stepDzZ: number;
    const m0 = mirrorX ? canonW - 1 : 0;
    const dm = mirrorX ? -1 : 1;
    if (rot === 0) {
      baseWx = originGx + m0;
      baseWz = originGz + canonH;
      stepLxX = dm;
      stepLxZ = 0;
      stepDzX = 0;
      stepDzZ = 1;
    } else if (rot === 1) {
      baseWx = originGx - 1;
      baseWz = originGz + m0;
      stepLxX = 0;
      stepLxZ = dm;
      stepDzX = -1;
      stepDzZ = 0;
    } else if (rot === 2) {
      baseWx = originGx + (canonW - 1 - m0);
      baseWz = originGz - 1;
      stepLxX = -dm;
      stepLxZ = 0;
      stepDzX = 0;
      stepDzZ = -1;
    } else {
      baseWx = originGx + canonH;
      baseWz = originGz + (canonW - 1 - m0);
      stepLxX = 0;
      stepLxZ = -dm;
      stepDzX = 1;
      stepDzZ = 0;
    }
    const step2LxX = stepLxX * 2;
    const step2LxZ = stepLxZ * 2;

    let clear3 = 0;
    let total3 = 0;
    let clear12 = 0;
    let total12 = 0;
    let clear24 = 0;
    let total24 = 0;
    for (let dz = 0; dz < 24; dz++) {
      let wx = baseWx + dz * stepDzX;
      let wz = baseWz + dz * stepDzZ;
      for (let lx = 0; lx < checkW; lx += 2) {
        total24++;
        if (dz < 12) total12++;
        if (dz < 3) total3++;
        let clearAndOffOre: boolean;
        if (
          blockedGrid &&
          anyOreGrid &&
          wx >= minGx &&
          wx <= maxGx &&
          wz >= minGz &&
          wz <= maxGz
        ) {
          const idx = (wz - minGz) * gridW + (wx - minGx);
          clearAndOffOre = blockedGrid[idx] === 0 && anyOreGrid[idx] === 0;
        } else {
          clearAndOffOre =
            isTileAvailable(engine, reserved, wx, wz) &&
            sampleCapytorioBaseResource(wx, wz) === null;
        }
        if (clearAndOffOre) {
          clear24++;
          if (dz < 12) clear12++;
          if (dz < 3) clear3++;
        }
        wx += step2LxX;
        wz += step2LxZ;
      }
    }
    let bonus = 0;
    if (total3 > 0 && clear3 >= total3 * 0.75) bonus += 40;
    if (total12 > 0 && clear12 >= total12 * 0.85) bonus += 80;
    else if (total12 > 0 && clear12 >= total12 * 0.6) bonus += 40;
    if (total24 > 0 && clear24 >= total24 * 0.8) bonus += 120;
    else if (total24 > 0 && clear24 >= total24 * 0.55) bonus += 60;
    return bonus;
  };

  const evaluateCandidateSym = (
    sym: HubSymmetryTransform,
    layout: 'double_row' | 'single_row',
    furnaceCount: number,
    furnaceLocalOrigins: ReadonlyArray<[number, number]>,
    intakeLocal: [number, number],
    exitLocal: [number, number],
    layoutBonus: number,
    alignAnchor: GridCoord,
    alignedExitKey?: string,
    rectAlreadyClear: boolean = false
  ): void => {
    const { originGx: gx, originGz: gz, boxW, boxH, rot: dirRot, mirrorX } = sym;
    const bucketKey = alignedExitKey
      ? `AL:${alignedExitKey}:${layout}:${furnaceCount}:${dirRot}:${mirrorX ? 1 : 0}:${gx},${gz}`
      : `${layout}:${furnaceCount}:${dirRot}:${mirrorX ? 1 : 0}:${Math.floor(gx / 3)},${Math.floor(gz / 3)}`;
    if (seenBuckets.has(bucketKey)) return;

    if (!rectAlreadyClear && !isRectClearCached(gx, gz, boxW, boxH)) return;
    if (!isFurnaceOffTargetOre(sym, furnaceLocalOrigins)) return;

    let targetOreTiles = 0;
    let anyOreTiles = 0;
    if (anyOreSum && targetBaseOreSum && inCacheRect(gx, gz, boxW, boxH)) {
      anyOreTiles = rectPrefixSum(anyOreSum, gx, gz, boxW, boxH);
      targetOreTiles = rectPrefixSum(targetBaseOreSum, gx, gz, boxW, boxH);
    } else {
      for (let dx = 0; dx < boxW; dx++) {
        for (let dz = 0; dz < boxH; dz++) {
          const baseRes = sampleCapytorioBaseResource(gx + dx, gz + dz);
          if (baseRes !== null) {
            anyOreTiles++;
            if (baseRes.resource === targetResource) targetOreTiles++;
          }
        }
      }
    }

    seenBuckets.add(bucketKey);
    const intakePt = transformHubPoint(sym, intakeLocal[0], intakeLocal[1]);
    const exitPt = transformHubPoint(sym, exitLocal[0], exitLocal[1]);
    const flowDir = transformHubDir(2, sym.rot, sym.mirrorX);

    // Outward radial alignment away from the factory core (Landing Pad):
    // Head sits near the factory core/bus while expansion tail grows radially outward to infinity.
    const headCenter = transformHubPoint(sym, Math.floor(sym.canonW * 0.5), 3);
    const rx = headCenter.gx - CAPYTORIO_LANDING_PAD_GX;
    const rz = headCenter.gz - CAPYTORIO_LANDING_PAD_GZ;
    const rLen = Math.hypot(rx, rz);
    const fx = CAPYTORIO_DIR_DX[flowDir];
    const fz = CAPYTORIO_DIR_DZ[flowDir];
    const outwardAlignment = rLen > 0.5 ? (rx * fx + rz * fz) / rLen : 1;
    const isOutward = outwardAlignment > 0.15;

    const distMining = Math.hypot(intakePt.gx - alignAnchor.gx, intakePt.gz - alignAnchor.gz);
    const distHub = Math.hypot(exitPt.gx - hubHint.gx, exitPt.gz - hubHint.gz);
    const distOrigin = Math.hypot(gx + boxW * 0.5, gz + boxH * 0.5);
    const alignBonus = alignedExitKey ? 260 : 0;
    const expBonus = countExpansionClearanceBonus(sym, sym.canonW, sym.canonH);
    const outwardScore = isOutward
      ? 1800 + outwardAlignment * 320
      : outwardAlignment * 700;

    const score =
      layoutBonus +
      alignBonus +
      expBonus +
      outwardScore -
      targetOreTiles * 220 -
      anyOreTiles * 55 -
      distMining * 2.2 -
      distHub * 1.4 -
      distOrigin * 0.25;

    candidates.push({
      sym,
      layout,
      furnaceCount,
      anyOreTiles,
      alignedExitKey,
      flowDir,
      outwardAlignment,
      isOutward,
      score,
    });
  };

  const makeDoubleFurnaceOrigins = (rows: number): Array<[number, number]> => {
    const origins: Array<[number, number]> = [];
    for (let r = 0; r < rows; r++) {
      origins.push([2, 6 + r * 3], [8, 6 + r * 3]);
    }
    return origins;
  };

  // --- Step 1: Straight-line aligned probe directly off each mining array's ore belt ---
  const primaryRows = Math.max(1, Math.floor(normalizedTarget / 2));
  const doubleCanonW = 15;
  const doubleCanonH = 6 + primaryRows * 3;
  const doubleFurnaceOrigins = makeDoubleFurnaceOrigins(primaryRows);

  for (let mi = 0; mi < probeCount; mi++) {
    const me = miningExits[mi];
    // Canonical flowDir is South (2); compute rot such that transformHubDir(2, rot, false) === me.beltDir
    const rot = ((me.beltDir + 2) % 4) as CapytorioDirection;
    const dx = CAPYTORIO_DIR_DX[me.beltDir];
    const dz = CAPYTORIO_DIR_DZ[me.beltDir];
    const exitKey = tileKey(me.exitTile.gx, me.exitTile.gz);

    let corridorClear = true;
    for (let gap = 1; gap <= 22; gap++) {
      const tx = me.exitTile.gx + dx * gap;
      const tz = me.exitTile.gz + dz * gap;
      if (!isTileClearCached(tx, tz)) {
        corridorClear = false;
        break;
      }
      if (!corridorClear) break;

      for (const mirrorX of [false, true]) {
        const origin = computeOriginForCanonicalZeroZero(
          tx,
          tz,
          doubleCanonW,
          doubleCanonH,
          rot,
          mirrorX
        );
        const sym = createHubSymmetry(
          origin.gx,
          origin.gz,
          doubleCanonW,
          doubleCanonH,
          rot,
          mirrorX
        );
        evaluateCandidateSym(
          sym,
          'double_row',
          normalizedTarget,
          doubleFurnaceOrigins,
          [0, 0],
          [14, 4],
          900 + normalizedTarget * 24,
          me.exitTile,
          exitKey
        );
      }
    }
  }

  // --- Step 2: General 8-symmetry spiral search across clean off-patch terrain ---
  const evaluateTemplateSpec = (
    layout: 'double_row' | 'single_row',
    canonW: number,
    canonH: number,
    furnaceCount: number,
    furnaceLocalOrigins: ReadonlyArray<[number, number]>,
    intakeLocal: [number, number],
    exitLocal: [number, number],
    layoutBonus: number
  ): void => {
    for (let ci = 0; ci < searchCenters.length; ci++) {
      const center = searchCenters[ci];
      const maxR = ci === 0 ? 52 : 42;

      for (let r = 0; r <= maxR; r += r < 14 ? 2 : 3) {
        const step = r <= 12 ? 2 : 3;
        for (let ox = -r; ox <= r; ox += step) {
          for (let oz = -r; oz <= r; oz += step) {
            if (r > 0 && Math.max(Math.abs(ox), Math.abs(oz)) < r - step + 1) continue;

            // Check normal (rot 0/2) and rotated (rot 1/3) bounding boxes once per site
            const normGx = center.gx + ox - Math.floor(canonW * 0.5);
            const normGz = center.gz + oz - Math.floor(canonH * 0.5);
            const normFits = isRectClearCached(normGx, normGz, canonW, canonH);
            const rotGx = center.gx + ox - Math.floor(canonH * 0.5);
            const rotGz = center.gz + oz - Math.floor(canonW * 0.5);
            const rotFits = isRectClearCached(rotGx, rotGz, canonH, canonW);
            if (!normFits && !rotFits) continue;

            for (let rot = 0; rot < 4; rot++) {
              const oddRot = rot === 1 || rot === 3;
              if (oddRot ? !rotFits : !normFits) continue;
              const dirRot = rot as CapytorioDirection;
              const gx = oddRot ? rotGx : normGx;
              const gz = oddRot ? rotGz : normGz;
              for (let mi = 0; mi < 2; mi++) {
                const mirrorX = mi === 1;
                const sym = createHubSymmetry(gx, gz, canonW, canonH, dirRot, mirrorX);
                evaluateCandidateSym(
                  sym,
                  layout,
                  furnaceCount,
                  furnaceLocalOrigins,
                  intakeLocal,
                  exitLocal,
                  layoutBonus,
                  miningAnchor,
                  undefined,
                  true
                );
              }
            }
          }
        }
      }
    }
  };

  // Tier 1: Classic Factorio 2-sided counter-flow Electric smelting column scaled to match mining drills,
  // stepping down gracefully only if water/cliffs prevent placing the full length on cramped seeds.
  const doubleTiers: number[] = [];
  const pushTier = (n: number): void => {
    const even = Math.max(2, Math.min(24, Math.floor(n / 2) * 2));
    if (!doubleTiers.includes(even)) doubleTiers.push(even);
  };
  pushTier(normalizedTarget);
  if (normalizedTarget > 12) pushTier(normalizedTarget - 4);
  if (normalizedTarget > 8) pushTier(Math.max(8, Math.floor(normalizedTarget / 4) * 2));
  if (normalizedTarget > 6) pushTier(8);
  if (normalizedTarget > 4) pushTier(4);
  if (normalizedTarget > 2) pushTier(2);

  for (let ti = 0; ti < doubleTiers.length; ti++) {
    const fCount = doubleTiers[ti];
    const rows = Math.max(1, Math.floor(fCount / 2));
    const tCanonH = 6 + rows * 3;
    const tOrigins = makeDoubleFurnaceOrigins(rows);
    evaluateTemplateSpec(
      'double_row',
      15,
      tCanonH,
      fCount,
      tOrigins,
      [0, 0],
      [14, 4],
      900 + fCount * 24
    );

    const cleanOutwardDouble = candidates.filter(
      (c) => c.layout === 'double_row' && c.anyOreTiles === 0 && c.isOutward
    ).length;
    if (cleanOutwardDouble >= 12) break;
  }

  // Tier 2: Compact counter-flow single-row extendable Electric smelting line for cramped/island seeds
  const hasCleanDoubleRow = candidates.some(
    (c) => c.layout === 'double_row' && c.anyOreTiles === 0
  );
  if (!hasCleanDoubleRow || candidates.length < 12) {
    const singleCount = Math.min(normalizedTarget, 8);
    const singleH = 2 + singleCount * 3;
    const singleOrigins: Array<[number, number]> = [];
    for (let i = 0; i < singleCount; i++) singleOrigins.push([2, 2 + i * 3]);
    evaluateTemplateSpec(
      'single_row',
      7,
      singleH,
      singleCount,
      singleOrigins,
      [0, 0],
      [6, 0],
      620 + singleCount * 12
    );
  }

  // Tier 3: Ultra-compact single-row 2-furnace fallback (7 x 8) for severely cramped/watery island seeds
  if (candidates.length < 8) {
    evaluateTemplateSpec(
      'single_row',
      7,
      8,
      2,
      [
        [2, 2],
        [2, 5],
      ],
      [0, 0],
      [6, 0],
      420
    );
  }

  candidates.sort((a, b) => b.score - a.score);

  // Preserve top outward-facing candidates first (aligned + diverse flow directions), only falling back
  // to non-outward candidates if terrain prevents enough outward options.
  const diverseRaw: RawSmelterCandidate[] = [];
  const used = new Set<number>();

  let alignedPicked = 0;
  const alignedCap = Math.max(8, Math.floor(maxCandidates * 0.4));
  for (let i = 0; i < candidates.length && alignedPicked < alignedCap && diverseRaw.length < maxCandidates; i++) {
    if (!candidates[i].alignedExitKey || !candidates[i].isOutward) continue;
    used.add(i);
    diverseRaw.push(candidates[i]);
    alignedPicked++;
  }

  const dirCounts = [0, 0, 0, 0];
  const quota = Math.max(4, Math.floor(maxCandidates / 4));
  for (let i = 0; i < candidates.length && diverseRaw.length < maxCandidates; i++) {
    if (used.has(i)) continue;
    const c = candidates[i];
    if (!c.isOutward) continue;
    if (dirCounts[c.flowDir] >= quota) continue;
    dirCounts[c.flowDir]++;
    used.add(i);
    diverseRaw.push(c);
  }
  for (let i = 0; i < candidates.length && diverseRaw.length < maxCandidates; i++) {
    if (used.has(i)) continue;
    if (!candidates[i].isOutward) continue;
    used.add(i);
    diverseRaw.push(candidates[i]);
  }
  for (let i = 0; i < candidates.length && diverseRaw.length < maxCandidates; i++) {
    if (used.has(i)) continue;
    diverseRaw.push(candidates[i]);
  }

  // Materialize full smelter templates only for the selected top candidates
  return diverseRaw.map((c) =>
    buildOffPatchSmelterTemplate(
      c.sym,
      targetResource,
      c.layout,
      c.furnaceCount,
      c.anyOreTiles,
      c.alignedExitKey,
      c.outwardAlignment
    )
  );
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
  if (arr.auxBelts) {
    for (let bi = 0; bi < arr.auxBelts.length; bi++) {
      const path = arr.auxBelts[bi].path;
      for (let i = 0; i < path.length; i++) {
        reserved.add(tileKey(path[i].gx, path[i].gz));
      }
    }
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
  if (arr.auxBelts) {
    for (let bi = 0; bi < arr.auxBelts.length; bi++) {
      const path = arr.auxBelts[bi].path;
      for (let i = 0; i < path.length; i++) {
        if (!isTileAvailable(engine, reserved, path[i].gx, path[i].gz)) return false;
      }
    }
  }
  return true;
}

function reserveOffPatchSmelterArray(
  reserved: Set<string>,
  arr: OffPatchIronSmelterArrayPlan
): void {
  reserveRect(reserved, arr.originGx, arr.originGz, arr.boxW, arr.boxH);
  // Reserve 1 tile directly ahead of every dead-end outer ore belt tail so no routed plate belt
  // can ever pass directly in front of an ore belt tip and suffer raw-ore side-loading.
  for (let i = 0; i < arr.oreBelts.length; i++) {
    const ob = arr.oreBelts[i];
    if (ob.path.length === 0) continue;
    const tail = ob.path[ob.path.length - 1];
    reserved.add(
      tileKey(
        tail.gx + CAPYTORIO_DIR_DX[ob.finalDir],
        tail.gz + CAPYTORIO_DIR_DZ[ob.finalDir]
      )
    );
  }
}

/**
 * Iterates every tile in the open expansion corridor straight ahead of an off-patch smelting array
 * (`depth` tiles deep along `arr.expansionDir`, spanning the full smelting column width: 13 tiles
 * for `double_row` and 7 tiles for `single_row`). Zero allocations.
 */
export function forEachSmelterExpansionCorridorTile(
  arr: OffPatchIronSmelterArrayPlan,
  depth: number,
  fn: (gx: number, gz: number) => void
): void {
  if (depth <= 0) return;
  const expDx = CAPYTORIO_DIR_DX[arr.expansionDir];
  const expDz = CAPYTORIO_DIR_DZ[arr.expansionDir];
  const { gx: baseGx, gz: baseGz } = arr.expansionFrontStart;
  const pDx = arr.expansionFrontPerpDx;
  const pDz = arr.expansionFrontPerpDz;
  const width = arr.expansionFrontWidth;
  for (let step = 0; step < depth; step++) {
    const stepGx = baseGx + expDx * step;
    const stepGz = baseGz + expDz * step;
    for (let w = 0; w < width; w++) {
      fn(stepGx + pDx * w, stepGz + pDz * w);
    }
  }
}

function reserveSmelterExpansionCorridor(
  reserved: Set<string>,
  arr: OffPatchIronSmelterArrayPlan | null,
  depth: number
): void {
  if (!arr || depth <= 0) return;
  forEachSmelterExpansionCorridorTile(arr, depth, (gx, gz) => {
    reserved.add(tileKey(gx, gz));
  });
}

function doesSmelterExpansionCorridorOverlapReserved(
  reserved: ReadonlySet<string>,
  arr: OffPatchIronSmelterArrayPlan | null,
  depth: number
): boolean {
  if (!arr || depth <= 0) return false;
  const expDx = CAPYTORIO_DIR_DX[arr.expansionDir];
  const expDz = CAPYTORIO_DIR_DZ[arr.expansionDir];
  const { gx: baseGx, gz: baseGz } = arr.expansionFrontStart;
  const pDx = arr.expansionFrontPerpDx;
  const pDz = arr.expansionFrontPerpDz;
  const width = arr.expansionFrontWidth;
  for (let step = 0; step < depth; step++) {
    const stepGx = baseGx + expDx * step;
    const stepGz = baseGz + expDz * step;
    for (let w = 0; w < width; w++) {
      if (reserved.has(tileKey(stepGx + pDx * w, stepGz + pDz * w))) {
        return true;
      }
    }
  }
  return false;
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
  minSectionGap: number;
  bufferPenalty: number;
  priority: number;
}

function computeStarterSectionBufferPenalty(
  minGap: number,
  preferredBuffer: number = DEFAULT_MODULE_CLEARANCE_TILES
): number {
  if (minGap >= preferredBuffer) return 0;
  if (minGap >= 8) return (preferredBuffer - minGap) * 18;
  if (minGap >= 4) return 120 + (8 - minGap) * 55;
  return 1200 + Math.max(0, 4 - minGap) * 400;
}

function computeMinRectGapToZones(rect: WorldRect, zones: readonly WorldRect[]): number {
  let minGap = Infinity;
  for (let i = 0; i < zones.length; i++) {
    const gap = computeRectGap(rect, zones[i]);
    if (gap < minGap) {
      minGap = gap;
      if (minGap < 0) return -1;
    }
  }
  return minGap;
}

const EMPTY_STARTER_RESERVED: ReadonlySet<string> = new Set<string>();

function searchBoxSymmetrySites(
  engine: CapytorioFactoryEngine,
  baseReserved: ReadonlySet<string>,
  canonW: number,
  canonH: number,
  ironIntakeCanon: [number, number],
  copperIntakeCanon: [number, number],
  ironAnchor: GridCoord,
  copperAnchor: GridCoord,
  centers: readonly GridCoord[],
  sectionZones: readonly WorldRect[] = [],
  preferredBufferTiles: number = DEFAULT_MODULE_CLEARANCE_TILES
): HubSiteCandidate[] {
  const candidates: HubSiteCandidate[] = [];
  const seenPosOverflow = new Set<string>();

  // Compute tight bounding box covering all spiral centers + fallback (0,0) window and build
  // one 2D summed-area table (blockedSum + oreSum) so every footprint & ore check is O(1)!
  const maxDim = Math.max(canonW, canonH);
  const halfW = Math.floor(canonW * 0.5);
  const halfH = Math.floor(canonH * 0.5);
  let minGx = -62 - halfW;
  let maxGx = 62 - halfW + maxDim;
  let minGz = -62 - halfH;
  let maxGz = 62 - halfH + maxDim;
  for (let ci = 0; ci < centers.length; ci++) {
    const c = centers[ci];
    const r = ci === 0 ? 72 : 52;
    if (c.gx - r - halfW < minGx) minGx = c.gx - r - halfW;
    if (c.gx + r - halfW + maxDim > maxGx) maxGx = c.gx + r - halfW + maxDim;
    if (c.gz - r - halfH < minGz) minGz = c.gz - r - halfH;
    if (c.gz + r - halfH + maxDim > maxGz) maxGz = c.gz + r - halfH + maxDim;
  }
  const gridW = maxGx - minGx + 1;
  const gridH = maxGz - minGz + 1;
  const stride = gridW + 1;
  const seenGrid = new Uint8Array(gridW * gridH);
  const blockedSum = new Int32Array(stride * (gridH + 1));
  const oreSum = new Int32Array(stride * (gridH + 1));
  const reservedGrid = baseReserved.size > 0 ? new Uint8Array(gridW * gridH) : null;
  if (reservedGrid) {
    for (const key of baseReserved) {
      const comma = key.indexOf(',');
      if (comma <= 0) continue;
      const rx = Number(key.slice(0, comma));
      const rz = Number(key.slice(comma + 1));
      if (rx >= minGx && rx <= maxGx && rz >= minGz && rz <= maxGz) {
        reservedGrid[(rz - minGz) * gridW + (rx - minGx)] = 1;
      }
    }
  }
  for (let dz = 0; dz < gridH; dz++) {
    const gz = minGz + dz;
    const rowOff = (dz + 1) * stride;
    const prevRowOff = dz * stride;
    const resRowOff = dz * gridW;
    const inPadZ = Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= 2;
    let rowBlocked = 0;
    let rowOre = 0;
    for (let dx = 0; dx < gridW; dx++) {
      const gx = minGx + dx;
      const isBlocked =
        (reservedGrid !== null && reservedGrid[resRowOff + dx] === 1) ||
        (inPadZ && Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= 2) ||
        !engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false);
      if (isBlocked) rowBlocked++;
      blockedSum[rowOff + dx + 1] = blockedSum[prevRowOff + dx + 1] + rowBlocked;
      if (sampleCapytorioBaseResource(gx, gz) !== null) rowOre++;
      oreSum[rowOff + dx + 1] = oreSum[prevRowOff + dx + 1] + rowOre;
    }
  }
  const queryGridSum = (sum: Int32Array, gx: number, gz: number, w: number, h: number): number => {
    const x0 = gx - minGx;
    const z0 = gz - minGz;
    const x1 = x0 + w;
    const z1 = z0 + h;
    return sum[z1 * stride + x1] - sum[z0 * stride + x1] - sum[z1 * stride + x0] + sum[z0 * stride + x0];
  };
  const fastRectFits = (gx: number, gz: number, w: number, h: number): boolean => {
    if (gx >= minGx && gz >= minGz && gx + w <= minGx + gridW && gz + h <= minGz + gridH) {
      return queryGridSum(blockedSum, gx, gz, w, h) === 0;
    }
    return isRectAvailable(engine, baseReserved, gx, gz, w, h);
  };
  const fastRectOre = (gx: number, gz: number, w: number, h: number): number => {
    if (gx >= minGx && gz >= minGz && gx + w <= minGx + gridW && gz + h <= minGz + gridH) {
      return queryGridSum(oreSum, gx, gz, w, h);
    }
    let overlap = 0;
    for (let ix = 0; ix < w; ix++) {
      for (let iz = 0; iz < h; iz++) {
        if (sampleCapytorioBaseResource(gx + ix, gz + iz)) overlap++;
      }
    }
    return overlap;
  };

  const evalSite = (hx: number, hz: number): void => {
    if (hx >= minGx && hx <= maxGx && hz >= minGz && hz <= maxGz) {
      const sIdx = (hz - minGz) * gridW + (hx - minGx);
      if (seenGrid[sIdx] === 1) return;
      seenGrid[sIdx] = 1;
    } else {
      const key = tileKey(hx, hz);
      if (seenPosOverflow.has(key)) return;
      seenPosOverflow.add(key);
    }

    // Check normal (canonW x canonH) and 90-deg rotated (canonH x canonW) footprints in O(1)
    const fitsNormal = fastRectFits(hx, hz, canonW, canonH);
    const fitsRotated = fastRectFits(hx, hz, canonH, canonW);
    if (!fitsNormal && !fitsRotated) return;

    const gapNormal = fitsNormal
      ? computeMinRectGapToZones({ gx: hx, gz: hz, width: canonW, height: canonH }, sectionZones)
      : -1;
    const gapRotated = fitsRotated
      ? computeMinRectGapToZones({ gx: hx, gz: hz, width: canonH, height: canonW }, sectionZones)
      : -1;

    const oreNormal = fitsNormal ? fastRectOre(hx, hz, canonW, canonH) : 999;
    const oreRotated = fitsRotated ? fastRectOre(hx, hz, canonH, canonW) : 999;

    let bestSym: HubSymmetryTransform | null = null;
    let bestScore = Infinity;
    let bestOre = 0;
    let bestGap = -1;
    let bestBufPen = 0;

    for (let rot = 0; rot < 4; rot++) {
      const odd = rot === 1 || rot === 3;
      if (odd && !fitsRotated) continue;
      if (!odd && !fitsNormal) continue;
      const oreOv = odd ? oreRotated : oreNormal;
      const secGap = odd ? gapRotated : gapNormal;
      const bufPen = computeStarterSectionBufferPenalty(secGap, preferredBufferTiles);
      const orePen = oreOv > 0 ? 20000 + oreOv * 200 : 0;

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
        const score = dFe + dCu + dOrg * 0.08 + orePen + bufPen;
        if (score < bestScore) {
          bestScore = score;
          bestSym = sym;
          bestOre = oreOv;
          bestGap = secGap;
          bestBufPen = bufPen;
        }
      }
    }

    if (bestSym) {
      candidates.push({
        sym: bestSym,
        oreOverlap: bestOre,
        minSectionGap: bestGap,
        bufferPenalty: bestBufPen,
        priority: bestScore,
      });
    }
  };

  let totalBufferedClean = 0;
  for (let ci = 0; ci < centers.length; ci++) {
    if (ci >= 2 && totalBufferedClean >= 16) break;
    const c = centers[ci];
    const maxR = ci === 0 ? 69 : 48;
    const step = ci === 0 ? 3 : 4;
    let bufferedCleanCount = 0;
    for (let r = 0; r <= maxR; r += step) {
      for (let dz = -r; dz <= r; dz += step) {
        for (let dx = -r; dx <= r; dx += step) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const prevLen = candidates.length;
          evalSite(
            c.gx + dx - Math.floor(canonW * 0.5),
            c.gz + dz - Math.floor(canonH * 0.5)
          );
          if (candidates.length > prevLen) {
            const added = candidates[candidates.length - 1];
            if (added.oreOverlap === 0 && added.minSectionGap >= preferredBufferTiles) {
              bufferedCleanCount++;
              totalBufferedClean++;
            }
          }
        }
      }
      if (ci === 0 && bufferedCleanCount >= 18) break;
      if (ci > 0 && (bufferedCleanCount >= 8 || candidates.length >= 72)) break;
    }
  }

  if (candidates.length === 0) {
    for (let r = 3; r <= 60 && candidates.length < 24; r += 2) {
      for (let dz = -r; dz <= r && candidates.length < 24; dz += 2) {
        for (let dx = -r; dx <= r && candidates.length < 24; dx += 2) {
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
 * Builds an expansion-focused 7-phase plan when the player re-runs the Smart Starter Factory tutorial
 * on an already-built Starter Factory:
 *  - Adopts existing Stone mining & Stone brick outpost (never recreates Stone!)
 *  - Attempts to expand existing Iron & Copper opposing mining columns (open tail end) and
 *    off-patch counter-flow smelting columns (open far end)
 *  - Adopts the existing Starter Production Hub (never builds a duplicate Hub!)
 *  - Wires multi-tier electric poles to power all newly expanded machines while keeping expansion ends clear
 */
function buildExpansionModeStarterPlan(
  engine: CapytorioFactoryEngine,
  oreTiles: Record<StarterResourceType, GridCoord[]>,
  adopted: AdoptedPlayerFactory,
  stoneBootstrapOutpost: StoneBootstrapOutpostPlacement,
  baseReserved: Set<string>,
  coalGeneratorTile: GridCoord,
  adoptedCoalPower: boolean,
  adoptedStoneOutpost: boolean
): StarterTutorialPlanResult {
  const hub = adopted.starterHub!;
  const expandReserved = new Set<string>(baseReserved);
  const softClearanceTiles: GridCoord[] = [];

  // Phase 1: Adopt (or build if missing) Stone outpost — tutorials run in scoped Free Build Mode with zero UFO salvage
  const phase1Actions: StarterTutorialAction[] = [];
  if (stoneBootstrapOutpost.adopted) {
    phase1Actions.push({
      kind: 'adopt_existing',
      label: 'Adopting your existing Stone mining & Stone brick outpost',
      thought:
        'Your Stone mining and Stone brick setup is already running cleanly here—no need to rebuild it!',
      targetTile: stoneBootstrapOutpost.chest,
    });
  } else {
    for (let si = 0; si < stoneBootstrapOutpost.drills.length; si++) {
      const sd = stoneBootstrapOutpost.drills[si];
      phase1Actions.push({
        kind: 'place_machine',
        label: `Placing Stone Electric mining drill #${si + 1} (to belt)`,
        thought:
          'Adding Stone mining drills so Stone and Stone bricks stockpile automatically.',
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
        path: stoneBootstrapOutpost.belt,
        finalDirOverride: stoneBootstrapOutpost.beltDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone chest Inserter',
        machineType: 'inserter',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
        gx: stoneBootstrapOutpost.inserter.gx,
        gz: stoneBootstrapOutpost.inserter.gz,
        dir: stoneBootstrapOutpost.beltDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone Iron chest (collects Stone)',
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
        machineType: 'inserter',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
        gx: stoneBootstrapOutpost.foundryInserter.gx,
        gz: stoneBootstrapOutpost.foundryInserter.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone brick Electric furnace',
        machineType: 'furnace',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.furnace,
        gx: stoneBootstrapOutpost.furnace.gx,
        gz: stoneBootstrapOutpost.furnace.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'drag_belt_line',
        label: 'Laying Stone brick output belt',
        path: stoneBootstrapOutpost.brickBelt,
        finalDirOverride: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone brick chest Inserter',
        machineType: 'inserter',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.inserter,
        gx: stoneBootstrapOutpost.brickInserter.gx,
        gz: stoneBootstrapOutpost.brickInserter.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      },
      {
        kind: 'place_machine',
        label: 'Placing Stone brick Iron chest',
        machineType: 'chest',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.chest,
        gx: stoneBootstrapOutpost.brickChest.gx,
        gz: stoneBootstrapOutpost.brickChest.gz,
        dir: stoneBootstrapOutpost.foundryDir,
      }
    );
  }

  const buildResourceExpansionPhase = (
    resource: 'iron_ore' | 'copper_ore',
    miningLine: ExistingMiningLine | null,
    smeltingLine: ExistingSmeltingLine | null,
    directPairs: readonly DirectSmelterPairPlan[]
  ): {
    actions: StarterTutorialAction[];
    allDrills: IronMiningDrillPlan[];
    allFurnaces: GridCoord[];
    upstreamBuilds: PlannedMachineBuild[];
    oreExtBelt: GridCoord[];
    plateExtBelt: GridCoord[];
  } => {
    const isIron = resource === 'iron_ore';
    const resName = isIron ? 'Iron' : 'Copper';
    const oreName = isIron ? 'Iron ore' : 'Copper ore';
    const actions: StarterTutorialAction[] = [];
    const allDrills: IronMiningDrillPlan[] = miningLine ? [...miningLine.drills] : [];
    const allFurnaces: GridCoord[] = smeltingLine ? [...smeltingLine.furnaces] : [];
    const upstreamBuilds: PlannedMachineBuild[] = [];
    let oreExtBelt: GridCoord[] = [];
    let plateExtBelt: GridCoord[] = [];

    if (miningLine) {
      const mExp = planMiningLineExpansion(engine, miningLine, expandReserved);
      if (mExp.newDrills.length > 0) {
        for (let i = 0; i < mExp.newDrills.length; i++) {
          const d = mExp.newDrills[i];
          const num = miningLine.drills.length + i + 1;
          reserveRect(expandReserved, d.gx, d.gz, 3, 3);
          allDrills.push(d);
          const build: PlannedMachineBuild = {
            kind: 'place_machine',
            label: `Expanding ${resName} mining line · Electric mining drill #${num}`,
            thought: `Adding another ${resName} Electric mining drill onto the open tail of our existing opposing drill columns boosts ${oreName} supply with zero rebuilds!`,
            machineType: 'drill',
            toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
            gx: d.gx,
            gz: d.gz,
            dir: d.dir,
          };
          actions.push(build);
          upstreamBuilds.push(build);
        }
        if (mExp.extensionBelt.length >= 2) {
          for (let i = 0; i < mExp.extensionBelt.length; i++) {
            expandReserved.add(tileKey(mExp.extensionBelt[i].gx, mExp.extensionBelt[i].gz));
          }
          oreExtBelt = mExp.extensionBelt;
          actions.push({
            kind: 'drag_belt_line',
            label: `Extending ${oreName} center mining belt`,
            thought: `Connects our newly added ${resName} drill(s) seamlessly into the existing center ${oreName} spine belt.`,
            path: mExp.extensionBelt,
            finalDirOverride: mExp.beltDir,
          });
        }
        for (let i = 0; i < mExp.expansionClearanceTiles.length; i++) {
          softClearanceTiles.push(mExp.expansionClearanceTiles[i]);
        }
      } else {
        actions.push({
          kind: 'adopt_existing',
          label: `Keeping existing ${resName} mining line (${miningLine.drills.length} drills)`,
          thought: `Your existing ${resName} mining column already reaches the edge of this ore strip, so we keep it running untouched.`,
          targetTile: { gx: miningLine.drills[0].gx, gz: miningLine.drills[0].gz },
        });
      }
    }

    if (smeltingLine) {
      const sExp = planSmeltingLineExpansion(engine, smeltingLine, expandReserved);
      if (sExp.furnaces.length > 0) {
        for (let bi = 0; bi < sExp.oreBelts.length; bi++) {
          const ob = sExp.oreBelts[bi];
          for (let k = 0; k < ob.path.length; k++) {
            expandReserved.add(tileKey(ob.path[k].gx, ob.path[k].gz));
          }
          actions.push({
            kind: 'drag_belt_line',
            label: ob.label,
            thought: ob.thought,
            path: ob.path,
            finalDirOverride: ob.finalDir,
          });
        }
        for (let fi = 0; fi < sExp.furnaces.length; fi++) {
          const inp = sExp.inputInserters[fi];
          const furn = sExp.furnaces[fi];
          const out = sExp.outputInserters[fi];
          expandReserved.add(tileKey(inp.gx, inp.gz));
          reserveRect(expandReserved, furn.gx, furn.gz, 3, 3);
          expandReserved.add(tileKey(out.gx, out.gz));
          allFurnaces.push({ gx: furn.gx, gz: furn.gz });
          actions.push(inp, furn, out);
          upstreamBuilds.push(inp, furn, out);
        }
        if (sExp.plateBeltExtension.length >= 2) {
          for (let i = 0; i < sExp.plateBeltExtension.length; i++) {
            expandReserved.add(
              tileKey(sExp.plateBeltExtension[i].gx, sExp.plateBeltExtension[i].gz)
            );
          }
          plateExtBelt = sExp.plateBeltExtension;
          actions.push({
            kind: 'drag_belt_line',
            label: `Extending counter-flow ${resName} plate center belt`,
            thought: `Extends the shared center ${resName} plate belt right into our existing counter-flow output line—zero chests or splitters had to move!`,
            path: sExp.plateBeltExtension,
            finalDirOverride: sExp.plateDir,
          });
        }
        for (let i = 0; i < sExp.expansionClearanceTiles.length; i++) {
          softClearanceTiles.push(sExp.expansionClearanceTiles[i]);
        }
      } else {
        actions.push({
          kind: 'adopt_existing',
          label: `Keeping existing ${resName} smelting array (${smeltingLine.furnaces.length} furnaces)`,
          thought: `Your existing off-patch ${resName} smelting column has no unobstructed room straight ahead, so we keep it running untouched.`,
          targetTile: smeltingLine.furnaces[0],
        });
      }
    }

    if (actions.length === 0) {
      const anchorTile =
        directPairs.length > 0
          ? { gx: directPairs[0].furnaceGx, gz: directPairs[0].furnaceGz }
          : oreTiles[resource][0];
      actions.push({
        kind: 'adopt_existing',
        label: `Adopting your existing ${resName} smelting setup`,
        thought: `Your ${resName} production is already wired into the Starter Hub.`,
        targetTile: anchorTile,
      });
      for (let i = 0; i < directPairs.length; i++) {
        allFurnaces.push({ gx: directPairs[i].furnaceGx, gz: directPairs[i].furnaceGz });
      }
    }

    return { actions, allDrills, allFurnaces, upstreamBuilds, oreExtBelt, plateExtBelt };
  };

  const ironExp = buildResourceExpansionPhase(
    'iron_ore',
    adopted.ironMiningLine,
    adopted.ironSmeltingLine,
    adopted.ironDirectPairs
  );
  const copperExp = buildResourceExpansionPhase(
    'copper_ore',
    adopted.copperMiningLine,
    adopted.copperSmeltingLine,
    adopted.copperDirectPairs
  );

  const phase2Actions = ironExp.actions;
  const phase3Actions = copperExp.actions;
  const phase4Actions: StarterTutorialAction[] = [
    {
      kind: 'adopt_existing',
      label: `Adopting existing Iron gear wheel line (${hub.gearAssemblers.length} assemblers)`,
      thought:
        'Your Starter Hub Gear line is already built and running, so we keep it intact and let the expanded Iron smelting column feed it faster.',
      targetTile: hub.gearAssemblers[0],
    },
  ];
  const phase5Actions: StarterTutorialAction[] = [
    {
      kind: 'adopt_existing',
      label: 'Adopting existing Transport belt Mall station',
      thought:
        'Your Transport belt assembler and storage chest are already running inside the Starter Mall.',
      targetTile: hub.beltAssembler,
    },
  ];
  const phase6Actions: StarterTutorialAction[] = [
    {
      kind: 'adopt_existing',
      label: 'Adopting existing Electronic circuit & Inserter Mall',
      thought:
        'Your Electronic circuit and Inserter assemblers are already running—no duplicate Mall needed!',
      targetTile: hub.inserterAssembler,
    },
  ];

  const standTile = findDryStandTileNear(
    engine,
    expandReserved,
    hub.inserterChest.gx + 2,
    hub.inserterChest.gz + 2
  );

  // Wire power poles to every newly added expansion machine (and any unpowered existing machine)
  const poleOccupiedKeys = new Set<string>();
  poleOccupiedKeys.add(tileKey(standTile.gx, standTile.gz));
  const allPhaseActionLists: Array<{ list: StarterTutorialAction[]; label: string }> = [
    { list: phase1Actions, label: 'Stone outpost' },
    { list: phase2Actions, label: 'Iron expansion' },
    { list: phase3Actions, label: 'Copper expansion' },
    { list: phase4Actions, label: 'Gear line' },
    { list: phase5Actions, label: 'Belt mall' },
    { list: phase6Actions, label: 'Circuit & Inserter mall' },
  ];
  for (let i = 0; i < allPhaseActionLists.length; i++) {
    const acts = allPhaseActionLists[i].list;
    for (let j = 0; j < acts.length; j++) {
      const a = acts[j];
      if (a.kind === 'place_machine') {
        const fp = getCapytorioFootprint(a.machineType, a.toolId, a.dir);
        reserveRect(poleOccupiedKeys, a.gx, a.gz, fp.width, fp.height);
      } else if (a.kind === 'drag_belt_line') {
        for (let k = 0; k < a.path.length; k++) {
          poleOccupiedKeys.add(tileKey(a.path[k].gx, a.path[k].gz));
        }
      }
    }
  }
  const poleOccupiedWithClearance = new Set<string>(poleOccupiedKeys);
  for (let i = 0; i < softClearanceTiles.length; i++) {
    poleOccupiedWithClearance.add(tileKey(softClearanceTiles[i].gx, softClearanceTiles[i].gz));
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
  ): void => {
    reservePoleFootprint(poleOccupiedKeys, gx, gz, toolId);
    reservePoleFootprint(poleOccupiedWithClearance, gx, gz, toolId);
    if (Number.isFinite(poleBudget[toolId])) {
      poleBudget[toolId] = Math.max(0, poleBudget[toolId] - 1);
    }
    poweredNodes.push(createPlannedPowerNode(gx, gz, toolId));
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
  };

  for (let pIdx = 0; pIdx < 3; pIdx++) {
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
    for (let guard = 0; guard < 16; guard++) {
      const uncovered = electricBuildings.filter((b) => !isMachineCoveredByNodes(b.gx, b.gz, b.w, b.h));
      if (uncovered.length === 0) break;
      const tryPickAndBridge = (
        occSet: Set<string>
      ): { bestPole: NonNullable<ReturnType<typeof pickBestCoveragePole>>; bridge: NonNullable<ReturnType<typeof planMultiTierPoleBridge>> } | null => {
        const bestPole = pickBestCoveragePole(engine, uncovered, poweredNodes, occSet, poleBudget);
        if (!bestPole) return null;
        const destCenter = getTutorialPoleCenter(bestPole.gx, bestPole.gz, bestPole.toolId);
        const destSpec = CAPYTORIO_ELECTRIC_POLE_SPECS[bestPole.toolId];
        const bridgeOccupied = new Set(occSet);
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
          occSet.add(tileKey(bestPole.gx, bestPole.gz));
          return null;
        }
        return { bestPole, bridge };
      };
      const picked =
        tryPickAndBridge(poleOccupiedWithClearance) ?? tryPickAndBridge(poleOccupiedKeys);
      if (!picked) break;
      for (let bi = 0; bi < picked.bridge.length; bi++) {
        const bp = picked.bridge[bi];
        const poleName = formatTutorialPoleDisplayName(bp.toolId);
        addPlannedPole(
          list,
          bp.gx,
          bp.gz,
          bp.toolId,
          `Wiring ${poleName} to ${phaseLabel}`,
          `Extends copper power wire cleanly toward our expanded ${phaseLabel} row.`
        );
      }
      const coverPoleName = formatTutorialPoleDisplayName(picked.bestPole.toolId);
      addPlannedPole(
        list,
        picked.bestPole.gx,
        picked.bestPole.gz,
        picked.bestPole.toolId,
        `Placing ${coverPoleName} (${phaseLabel})`,
        `Powers our newly added ${phaseLabel} machines from the flank while keeping the open expansion end unobstructed.`
      );
    }
  }

  const ironBufferChest =
    adopted.ironSmeltingLine?.bufferChest ?? hub.gearChest;
  const copperBufferChest =
    adopted.copperSmeltingLine?.bufferChest ?? hub.inserterChest;
  const supplyChests = {
    stone: { gx: stoneBootstrapOutpost.chest.gx, gz: stoneBootstrapOutpost.chest.gz },
    ironPlate: ironBufferChest,
    copperPlate: copperBufferChest,
  };
  const outputChests = {
    ironGear: hub.gearChest,
    transportBelt: hub.beltChest,
    inserter: hub.inserterChest,
    stoneBrick: { gx: stoneBootstrapOutpost.brickChest.gx, gz: stoneBootstrapOutpost.brickChest.gz },
  };
  const assemblerTiles = {
    ironGear: hub.gearAssemblers,
    transportBelt: hub.beltAssembler,
    inserter: hub.inserterAssembler,
  };

  const firstFeDrill = ironExp.allDrills[0] ?? {
    gx: oreTiles.iron_ore[0].gx,
    gz: oreTiles.iron_ore[0].gz,
    dir: 2 as CapytorioDirection,
    ejectTile: oreTiles.iron_ore[0],
  };
  const firstCuDrill = copperExp.allDrills[0] ?? {
    gx: oreTiles.copper_ore[0].gx,
    gz: oreTiles.copper_ore[0].gz,
    dir: 2 as CapytorioDirection,
    ejectTile: oreTiles.copper_ore[0],
  };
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
      mineTile: pickHandMineTile(engine, oreTiles.iron_ore, expandReserved) ?? oreTiles.iron_ore[0],
      drillGx: firstFeDrill.gx,
      drillGz: firstFeDrill.gz,
      drillDir: firstFeDrill.dir,
      ejectTile: firstFeDrill.ejectTile,
    },
    copper_ore: {
      resource: 'copper_ore',
      mineTile: pickHandMineTile(engine, oreTiles.copper_ore, expandReserved) ?? oreTiles.copper_ore[0],
      drillGx: firstCuDrill.gx,
      drillGz: firstCuDrill.gz,
      drillDir: firstCuDrill.dir,
      ejectTile: firstCuDrill.ejectTile,
    },
    coal: {
      resource: 'coal',
      mineTile: pickHandMineTile(engine, oreTiles.coal, expandReserved) ?? coalFallbackTile,
      drillGx: coalFallbackTile.gx,
      drillGz: coalFallbackTile.gz,
      drillDir: 2,
      ejectTile: coalFallbackTile,
    },
    stone: {
      resource: 'stone',
      mineTile: pickHandMineTile(engine, oreTiles.stone, expandReserved) ?? oreTiles.stone[0],
      drillGx: firstStoneDrill.gx,
      drillGz: firstStoneDrill.gz,
      drillDir: firstStoneDrill.dir,
      ejectTile: stoneBootstrapOutpost.chest,
    },
  };

  const phases: StarterTutorialPhase[] = [
    {
      id: 'ufo_salvage_and_stone_outpost',
      title: adoptedStoneOutpost ? 'Adopt existing Stone outpost' : 'Salvage UFO, Stone chest & Brick smelter',
      summary: adoptedStoneOutpost
        ? 'Goal: Keep your existing Stone mining and Stone brick outpost intact without building duplicates.'
        : 'Goal: Gather starter gear and automate Stone and Stone bricks.',
      actions: phase1Actions,
    },
    {
      id: 'iron_mining_and_smelting',
      title: 'Expand Iron mining & smelting array',
      summary:
        'Goal: Extend your existing opposing Iron mining column and off-patch counter-flow Iron smelting array along their open ends without moving any existing belts or chests.',
      actions: phase2Actions,
    },
    {
      id: 'copper_mining_and_smelting',
      title: 'Expand Copper mining & smelting array',
      summary:
        'Goal: Extend your existing opposing Copper mining column and off-patch counter-flow Copper smelting array along their open ends.',
      actions: phase3Actions,
    },
    {
      id: 'extendable_gear_line',
      title: 'Adopt existing Iron gear wheel line',
      summary:
        'Goal: Keep your existing Gear assembling line running cleanly with boosted Iron plate throughput.',
      actions: phase4Actions,
    },
    {
      id: 'automate_belts',
      title: 'Adopt existing Transport belt Mall',
      summary: 'Goal: Keep your existing Transport belt assembler running without duplicating the Mall.',
      actions: phase5Actions,
    },
    {
      id: 'automate_inserters',
      title: 'Adopt existing Circuit & Inserter Mall',
      summary: 'Goal: Keep your existing Electronic circuit and Inserter assemblers running cleanly.',
      actions: phase6Actions,
    },
    {
      id: 'verify_live_factory',
      title: 'Expanded Factory Online',
      summary:
        'Goal: Confirm your expanded mining & smelting lines are powered and all 4 Starter Mall output chests are running live.',
      actions: [
        {
          kind: 'verify_output',
          label: 'Verifying expanded Iron & Copper arrays and Starter Mall output chests',
          thought:
            'Every expanded drill and furnace is wired into your existing lines! Let us verify all 4 output chests are stocked and running smoothly.',
          standTile,
          chestTiles: outputChests,
        },
      ],
    },
  ];

  const ironFurnaceTiles =
    ironExp.allFurnaces.length > 0 ? ironExp.allFurnaces : [hub.gearAssemblers[0]];
  const copperFurnaceTiles =
    copperExp.allFurnaces.length > 0 ? copperExp.allFurnaces : [hub.inserterAssembler];

  return {
    ok: true,
    plan: {
      patches,
      hubOrigin: hub.gearAssemblers[0],
      hubRotation: 0,
      hubMirrored: false,
      splitHub: false,
      stoneBootstrapDrills: stoneBootstrapOutpost.drills,
      ironMiningDrills: ironExp.allDrills,
      ironOreBeltPath: ironExp.oreExtBelt,
      ironOreBeltTunnels: [],
      ironSmelterArray: null,
      copperMiningDrills: copperExp.allDrills,
      copperOreBeltPath: copperExp.oreExtBelt,
      copperOreBeltTunnels: [],
      copperSmelterArray: null,
      ironSmelterPairs: adopted.ironDirectPairs,
      copperSmelterPairs: adopted.copperDirectPairs,
      ironFurnaceTiles,
      copperFurnaceTiles,
      copperFurnaceTile: copperFurnaceTiles[0],
      coalGeneratorTile,
      stoneFurnaceTile: stoneBootstrapOutpost.furnace,
      supplyChests,
      outputChests,
      assemblerTiles,
      ironBeltPath: ironExp.plateExtBelt,
      ironBeltTunnels: [],
      copperBeltPath: copperExp.plateExtBelt,
      copperBeltTunnels: [],
      upstreamIronBuilds: ironExp.upstreamBuilds,
      upstreamCopperBuilds: copperExp.upstreamBuilds,
      coalOutpostBuilds: [],
      coalPatchTiles: oreTiles.coal.slice(0, 64),
      adoptedPlayerMachines: adopted.adoptedCount,
      adoptedCoalPower,
      adoptedStoneOutpost,
      phases,
    },
  };
}

/**
 * Dynamically scans the live Capytorio Capys World terrain around (0, 0) to discover starter patches
 * of iron_ore, copper_ore, coal, and stone, adopts already-working player machines when present,
 * and computes a collision-free starter factory plan featuring:
 *  - UFO starter salvage collection first + unified Stone & Stone brick outpost (never duplicated!)
 *  - Expandable opposing-column on-patch mining arrays + aligned off-patch counter-flow smelting
 *    arrays for both Iron and Copper (or in-place line expansion when re-run on an existing factory!)
 *  - Rotatable & mirrorable (8-symmetry) Starter Production Hub with an extendable 3-Assembler Iron gear wheel line
 *    branched off the Main Iron Plate Bus via a Splitter (plus automatic 2-block split fallback on cramped seeds)
 *  - Underground belt-capable A* belt routing and spatial column-sweep build order
 */
interface StarterPlanPrecomputed {
  oreTiles: ReturnType<typeof findNearestOreTiles>;
  adopted: ReturnType<typeof detectExistingPlayerFactory>;
  liveZones: ReturnType<typeof detectLiveFactoryZones>;
}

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
  const precomputed: StarterPlanPrecomputed = {
    oreTiles,
    adopted: detectExistingPlayerFactory(engine, oreTiles),
    liveZones: detectLiveFactoryZones(engine),
  };

  const full = planStarterFactoryForEngineWithCaps(
    engine,
    scanRadius,
    STARTER_FULL_BELT_TARGET_DRILLS,
    24,
    precomputed
  );
  if (full.ok || (full.missingResources && full.missingResources.length > 0)) {
    return full;
  }
  const medium = planStarterFactoryForEngineWithCaps(engine, scanRadius, 8, 8, precomputed);
  if (medium.ok) return medium;
  return planStarterFactoryForEngineWithCaps(engine, scanRadius, 4, 4, precomputed);
}

function planStarterFactoryForEngineWithCaps(
  engine: CapytorioFactoryEngine,
  scanRadius: number,
  maxDrillCap: number,
  maxFurnaceCap: number,
  precomputed?: StarterPlanPrecomputed
): StarterTutorialPlanResult {
  const oreTiles = precomputed?.oreTiles ?? findNearestOreTiles(engine, scanRadius);
  if (!precomputed) {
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
  }

  const adopted = precomputed?.adopted ?? detectExistingPlayerFactory(engine, oreTiles);
  const baseReserved = new Set<string>();
  const liveZones = precomputed?.liveZones ?? detectLiveFactoryZones(engine);
  for (let zi = 0; zi < liveZones.zones.length; zi++) {
    const z = liveZones.zones[zi];
    if (
      z.expansionRunway &&
      (z.kind === 'coal_power_plant' ||
        z.kind === 'science_labs' ||
        z.kind === 'science_wing' ||
        z.kind === 'oil_refinery')
    ) {
      reserveRect(
        baseReserved,
        z.expansionRunway.gx,
        z.expansionRunway.gz,
        z.expansionRunway.width,
        z.expansionRunway.height
      );
    }
  }

  // 1. Starter Power comes directly from the UFO Landing Pad (40 MW) — tutorial skips Coal Power completely
  const coalGeneratorTile: GridCoord = {
    gx: CAPYTORIO_LANDING_PAD_GX,
    gz: CAPYTORIO_LANDING_PAD_GZ,
  };
  const adoptedCoalPower = adopted.coalGenerator !== null;

  // 2. Unified Stone Mining + Stone Storage + Stone brick Outpost (built once in Phase 1 — never recreated if it already exists!)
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

  // Re-run Expansion Mode: if the Starter Hub already exists, adopt Stone & Hub and expand existing mining/smelting lines!
  if (adopted.starterHub !== null) {
    return buildExpansionModeStarterPlan(
      engine,
      oreTiles,
      adopted,
      stoneBootstrapOutpost,
      baseReserved,
      coalGeneratorTile,
      adoptedCoalPower,
      adoptedStoneOutpost
    );
  }

  // 3. Scalable opposing-column on-patch mining arrays + separate aligned off-patch counter-flow
  //    smelting arrays for BOTH Iron and Copper (zero direct insertion on fresh maps!). If the player
  //    already built direct-insertion Iron or Copper smelters beforehand, adopt them gracefully.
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
  } else if (
    adopted.ironSmeltingLine &&
    isDryTile(adopted.ironSmeltingLine.exitTile.gx, adopted.ironSmeltingLine.exitTile.gz)
  ) {
    adoptedIronDirectArr = {
      pairs: [],
      plateBelt: [adopted.ironSmeltingLine.exitTile],
      exitTile: adopted.ironSmeltingLine.exitTile,
      beltDir: adopted.ironSmeltingLine.plateDir,
      symmetric: false,
      score: 9999,
      existingMining: adopted.ironMiningLine,
      existingSmelting: adopted.ironSmeltingLine,
    };
  }

  let adoptedCopperDirectArr: DirectSmelterArrayCandidate | null = null;
  if (adopted.copperDirectPairs.length > 0) {
    const first = adopted.copperDirectPairs[0];
    if (isDryTile(first.ejectTile.gx, first.ejectTile.gz)) {
      adoptedCopperDirectArr = {
        pairs: adopted.copperDirectPairs.slice(0, 2),
        plateBelt: [first.ejectTile],
        exitTile: first.ejectTile,
        beltDir: first.dir,
        symmetric: false,
        score: 9999,
      };
    }
  } else if (
    adopted.copperSmeltingLine &&
    isDryTile(adopted.copperSmeltingLine.exitTile.gx, adopted.copperSmeltingLine.exitTile.gz)
  ) {
    adoptedCopperDirectArr = {
      pairs: [],
      plateBelt: [adopted.copperSmeltingLine.exitTile],
      exitTile: adopted.copperSmeltingLine.exitTile,
      beltDir: adopted.copperSmeltingLine.plateDir,
      symmetric: false,
      score: 9999,
      existingMining: adopted.copperMiningLine,
      existingSmelting: adopted.copperSmeltingLine,
    };
  }

  let ironMiningArrays: ScalableIronMiningArrayCandidate[] = [];
  if (!adoptedIronDirectArr) {
    ironMiningArrays = findScalableMiningArrayCandidates(
      engine,
      oreTiles.iron_ore,
      'iron_ore',
      baseReserved,
      maxDrillCap,
      2,
      24
    );
    if (ironMiningArrays.length === 0) {
      ironMiningArrays = findScalableMiningArrayCandidates(
        engine,
        oreTiles.iron_ore,
        'iron_ore',
        baseReserved,
        maxDrillCap,
        1,
        16
      );
    }
  }

  let copperMiningArrays: ScalableIronMiningArrayCandidate[] = [];
  if (!adoptedCopperDirectArr) {
    copperMiningArrays = findScalableMiningArrayCandidates(
      engine,
      oreTiles.copper_ore,
      'copper_ore',
      baseReserved,
      maxDrillCap,
      2,
      24
    );
    if (copperMiningArrays.length === 0) {
      copperMiningArrays = findScalableMiningArrayCandidates(
        engine,
        oreTiles.copper_ore,
        'copper_ore',
        baseReserved,
        maxDrillCap,
        1,
        16
      );
    }
  }

  if (
    (!adoptedIronDirectArr && ironMiningArrays.length === 0) ||
    (!adoptedCopperDirectArr && copperMiningArrays.length === 0)
  ) {
    return {
      ok: false,
      reason:
        'Could not find clear Electric mining drill sites on both the Iron and Copper starter patches.',
    };
  }

  const rawIronAnchor = adoptedIronDirectArr
    ? adoptedIronDirectArr.exitTile
    : ironMiningArrays[0].exitTile;
  const rawCopperAnchor = adoptedCopperDirectArr
    ? adoptedCopperDirectArr.exitTile
    : copperMiningArrays[0].exitTile;
  const rawMidpoint: GridCoord = {
    gx: Math.round((rawIronAnchor.gx + rawCopperAnchor.gx) * 0.5),
    gz: Math.round((rawIronAnchor.gz + rawCopperAnchor.gz) * 0.5),
  };

  // Size each off-patch counter-flow smelting array to match the full-belt mining output (up to maxFurnaceCap),
  // orienting every smelting tail radially outward away from the factory core for infinite outward expansion.
  const ironTargetFurnaces = adoptedIronDirectArr
    ? 4
    : Math.min(maxFurnaceCap, computeMatchedSmelterFurnaceCount(ironMiningArrays[0].drills.length));
  const copperTargetFurnaces = adoptedCopperDirectArr
    ? 4
    : Math.min(maxFurnaceCap, computeMatchedSmelterFurnaceCount(copperMiningArrays[0].drills.length));

  // Precompute diverse off-patch counter-flow smelting array candidates (with straight-ahead alignment probes!)
  const offPatchIronSmelters = adoptedIronDirectArr
    ? []
    : findOffPatchSmeltingArrayCandidates(
        engine,
        'iron_ore',
        baseReserved,
        ironMiningArrays.map((a) => ({ exitTile: a.exitTile, beltDir: a.beltDir })),
        rawMidpoint,
        ironTargetFurnaces,
        48
      );
  const offPatchCopperSmelters = adoptedCopperDirectArr
    ? []
    : findOffPatchSmeltingArrayCandidates(
        engine,
        'copper_ore',
        baseReserved,
        copperMiningArrays.map((a) => ({ exitTile: a.exitTile, beltDir: a.beltDir })),
        rawMidpoint,
        copperTargetFurnaces,
        48
      );

  if (!adoptedIronDirectArr && offPatchIronSmelters.length === 0) {
    return {
      ok: false,
      reason:
        'Could not find a clear dry off-patch area near the Iron ore patch for the separate Iron smelting array.',
    };
  }
  if (!adoptedCopperDirectArr && offPatchCopperSmelters.length === 0) {
    return {
      ok: false,
      reason:
        'Could not find a clear dry off-patch area near the Copper ore patch for the separate Copper smelting array.',
    };
  }

  const ironAnchor = adoptedIronDirectArr
    ? adoptedIronDirectArr.exitTile
    : (offPatchIronSmelters[0]?.exitTile ?? rawIronAnchor);
  const copperAnchor = adoptedCopperDirectArr
    ? adoptedCopperDirectArr.exitTile
    : (offPatchCopperSmelters[0]?.exitTile ?? rawCopperAnchor);
  const midpoint: GridCoord = {
    gx: Math.round((ironAnchor.gx + copperAnchor.gx) * 0.5),
    gz: Math.round((ironAnchor.gz + copperAnchor.gz) * 0.5),
  };

  // Build inter-section exclusion rects (all ore patches, landing pad, existing factory zones,
  // and the Stone outpost) so the Starter Mall enforces the canonical >= 12-tile section buffer.
  const hubSectionZones: WorldRect[] = [];
  for (let zi = 0; zi < liveZones.zones.length; zi++) {
    hubSectionZones.push(liveZones.zones[zi].bounds);
  }
  {
    let sMinX = Infinity;
    let sMinZ = Infinity;
    let sMaxX = -Infinity;
    let sMaxZ = -Infinity;
    for (let i = 0; i < stoneBootstrapOutpost.drills.length; i++) {
      const d = stoneBootstrapOutpost.drills[i];
      if (d.gx < sMinX) sMinX = d.gx;
      if (d.gz < sMinZ) sMinZ = d.gz;
      if (d.gx + 2 > sMaxX) sMaxX = d.gx + 2;
      if (d.gz + 2 > sMaxZ) sMaxZ = d.gz + 2;
    }
    const stonePts = [
      stoneBootstrapOutpost.chest,
      stoneBootstrapOutpost.furnace,
      { gx: stoneBootstrapOutpost.furnace.gx + 2, gz: stoneBootstrapOutpost.furnace.gz + 2 },
      stoneBootstrapOutpost.brickChest,
    ];
    for (let i = 0; i < stonePts.length; i++) {
      const p = stonePts[i];
      if (p.gx < sMinX) sMinX = p.gx;
      if (p.gz < sMinZ) sMinZ = p.gz;
      if (p.gx > sMaxX) sMaxX = p.gx;
      if (p.gz > sMaxZ) sMaxZ = p.gz;
    }
    if (Number.isFinite(sMinX)) {
      hubSectionZones.push({
        gx: sMinX,
        gz: sMinZ,
        width: sMaxX - sMinX + 1,
        height: sMaxZ - sMinZ + 1,
      });
    }
  }

  // 4. Evaluate 8-symmetry (4 rotations x 2 mirrors) Unified 17x20 Hub sites with >= 12-tile section buffer
  const unifiedSites = searchBoxSymmetrySites(
    engine,
    baseReserved,
    UNIFIED_HUB_W,
    UNIFIED_HUB_H,
    [16, 0],
    [0, 14],
    ironAnchor,
    copperAnchor,
    [midpoint, { gx: 0, gz: 0 }, ironAnchor, copperAnchor],
    hubSectionZones,
    DEFAULT_MODULE_CLEARANCE_TILES
  );

  let chosenUnifiedSym: HubSymmetryTransform | null = null;
  let chosenSplitSymA: HubSymmetryTransform | null = null;
  let chosenSplitSymB: HubSymmetryTransform | null = null;
  let chosenAdoptedIronArr: DirectSmelterArrayCandidate | null = null;
  let chosenIronMiningArr: ScalableIronMiningArrayCandidate | null = null;
  let chosenIronSmelterArr: OffPatchIronSmelterArrayPlan | null = null;
  let chosenIronOreRoute: BeltRouteWithTunnelsResult | null = null;
  let chosenAdoptedCopperArr: DirectSmelterArrayCandidate | null = null;
  let chosenCopperMiningArr: ScalableIronMiningArrayCandidate | null = null;
  let chosenCopperSmelterArr: OffPatchIronSmelterArrayPlan | null = null;
  let chosenCopperOreRoute: BeltRouteWithTunnelsResult | null = null;
  let chosenIronRoute: BeltRouteWithTunnelsResult | null = null;
  let chosenCopperRoute: BeltRouteWithTunnelsResult | null = null;
  let chosenSplitIronLink: BeltRouteWithTunnelsResult | null = null;
  let chosenSplitGearLink: BeltRouteWithTunnelsResult | null = null;
  let bestLayoutCost = Infinity;

  interface SelectedPipeline {
    adopted: DirectSmelterArrayCandidate | null;
    mine: ScalableIronMiningArrayCandidate | null;
    smelt: OffPatchIronSmelterArrayPlan | null;
  }

  const reserveSelectedPipeline = (blocked: Set<string>, pipe: SelectedPipeline): void => {
    if (pipe.adopted) {
      reserveDirectSmelterArray(blocked, pipe.adopted);
    } else if (pipe.mine && pipe.smelt) {
      reserveIronMiningArray(blocked, pipe.mine);
      reserveOffPatchSmelterArray(blocked, pipe.smelt);
    }
  };

  const failedStandaloneOreKeys = new Set<string>();
  const makeOreRouteKey = (pipe: SelectedPipeline): string | null =>
    pipe.mine && pipe.smelt
      ? `${pipe.mine.exitTile.gx},${pipe.mine.exitTile.gz}->${pipe.smelt.intakeTile.gx},${pipe.smelt.intakeTile.gz}`
      : null;

  const isRouteClearOfBlocked = (
    route: BeltRouteWithTunnelsResult | null,
    blockedSet: ReadonlySet<string>,
    ignoreStartKey?: string,
    ignoreGoalKey?: string
  ): boolean => {
    if (!route) return true;
    for (let i = 0; i < route.path.length; i++) {
      const k = tileKey(route.path[i].gx, route.path[i].gz);
      if (k === ignoreStartKey || k === ignoreGoalKey) continue;
      if (blockedSet.has(k)) return false;
    }
    for (let i = 0; i < route.tunnels.length; i++) {
      const t = route.tunnels[i];
      const ek = tileKey(t.entry.gx, t.entry.gz);
      const xk = tileKey(t.exit.gx, t.exit.gz);
      if (ek !== ignoreStartKey && ek !== ignoreGoalKey && blockedSet.has(ek)) return false;
      if (xk !== ignoreStartKey && xk !== ignoreGoalKey && blockedSet.has(xk)) return false;
    }
    return true;
  };

  interface PreRoutedPipeline {
    ore: BeltRouteWithTunnelsResult | null;
    plate: BeltRouteWithTunnelsResult;
  }

  const routeSinglePipelineWithBlocked = (
    blockedIn: ReadonlySet<string>,
    pipe: SelectedPipeline,
    goal: GridCoord,
    allowTunnels: boolean,
    maxExpansions: number = 14000,
    mutBlockedOut?: Set<string>
  ): PreRoutedPipeline | null => {
    const blocked = mutBlockedOut ?? new Set(blockedIn);
    if (pipe.adopted) {
      const b = new Set(blocked);
      b.delete(tileKey(pipe.adopted.exitTile.gx, pipe.adopted.exitTile.gz));
      const adoptedOreAllow = computeAllowedOreExitTiles(
        pipe.adopted.exitTile,
        undefined,
        24,
        engine,
        b
      );
      const plate = routeBeltWithTunnels(
        engine,
        pipe.adopted.exitTile,
        goal,
        b,
        allowTunnels,
        maxExpansions,
        4,
        undefined,
        14,
        adoptedOreAllow
      );
      if (!plate) return null;
      for (let i = 0; i < plate.path.length; i++) {
        blocked.add(tileKey(plate.path[i].gx, plate.path[i].gz));
      }
      return { ore: null, plate };
    }
    if (!pipe.mine || !pipe.smelt) return null;
    const oreKey = makeOreRouteKey(pipe);
    if (oreKey && failedStandaloneOreKeys.has(oreKey)) return null;

    const bOre = new Set(blocked);
    bOre.delete(tileKey(pipe.mine.exitTile.gx, pipe.mine.exitTile.gz));
    bOre.delete(tileKey(pipe.smelt.intakeTile.gx, pipe.smelt.intakeTile.gz));
    const oreExitAllow = computeAllowedOreExitTiles(
      pipe.mine.exitTile,
      undefined,
      24,
      engine,
      bOre
    );
    const ore = routeBeltWithTunnels(
      engine,
      pipe.mine.exitTile,
      pipe.smelt.intakeTile,
      bOre,
      allowTunnels,
      maxExpansions,
      4,
      undefined,
      14,
      oreExitAllow
    );
    if (!ore) return null;
    for (let i = 0; i < ore.path.length; i++) {
      blocked.add(tileKey(ore.path[i].gx, ore.path[i].gz));
    }

    const bPlate = new Set(blocked);
    bPlate.delete(tileKey(pipe.smelt.exitTile.gx, pipe.smelt.exitTile.gz));
    const plate = routeBeltWithTunnels(
      engine,
      pipe.smelt.exitTile,
      goal,
      bPlate,
      allowTunnels,
      maxExpansions
    );
    if (!plate) return null;
    for (let i = 0; i < plate.path.length; i++) {
      blocked.add(tileKey(plate.path[i].gx, plate.path[i].gz));
    }
    return { ore, plate };
  };

  const tryRouteBothPipelines = (
    hubReserved: ReadonlySet<string>,
    fePipe: SelectedPipeline,
    cuPipe: SelectedPipeline,
    ironGoal: GridCoord,
    copperGoal: GridCoord,
    allowTunnels: boolean,
    preFe15?: PreRoutedPipeline | null,
    preFe0?: PreRoutedPipeline | null
  ): {
    feOre: BeltRouteWithTunnelsResult | null;
    fePlate: BeltRouteWithTunnelsResult;
    cuOre: BeltRouteWithTunnelsResult | null;
    cuPlate: BeltRouteWithTunnelsResult;
    corridorDepth: number;
  } | null => {
    const blockedBase = new Set(hubReserved);
    reserveSelectedPipeline(blockedBase, fePipe);
    reserveSelectedPipeline(blockedBase, cuPipe);

    const STARTER_ROUTE_MAX_EXPANSIONS = 14000;
    const feStartOreKey = fePipe.mine ? tileKey(fePipe.mine.exitTile.gx, fePipe.mine.exitTile.gz) : undefined;
    const feGoalOreKey = fePipe.smelt ? tileKey(fePipe.smelt.intakeTile.gx, fePipe.smelt.intakeTile.gz) : undefined;
    const feStartPlateKey = fePipe.adopted
      ? tileKey(fePipe.adopted.exitTile.gx, fePipe.adopted.exitTile.gz)
      : fePipe.smelt
        ? tileKey(fePipe.smelt.exitTile.gx, fePipe.smelt.exitTile.gz)
        : undefined;
    const feGoalPlateKey = tileKey(ironGoal.gx, ironGoal.gz);

    const routeOneOrder = (
      baseWithCorridor: ReadonlySet<string>,
      ironFirst: boolean,
      preFeCandidate?: PreRoutedPipeline | null
    ): {
      feOre: BeltRouteWithTunnelsResult | null;
      fePlate: BeltRouteWithTunnelsResult;
      cuOre: BeltRouteWithTunnelsResult | null;
      cuPlate: BeltRouteWithTunnelsResult;
      failedFirst?: boolean;
    } | null => {
      const blocked = new Set(baseWithCorridor);
      const routePipeline = (
        pipe: SelectedPipeline,
        goal: GridCoord
      ): PreRoutedPipeline | null =>
        routeSinglePipelineWithBlocked(
          blocked,
          pipe,
          goal,
          allowTunnels,
          STARTER_ROUTE_MAX_EXPANSIONS,
          blocked
        );

      if (ironFirst) {
        let fe: PreRoutedPipeline | null = null;
        if (
          preFeCandidate &&
          isRouteClearOfBlocked(preFeCandidate.ore, blocked, feStartOreKey, feGoalOreKey) &&
          isRouteClearOfBlocked(preFeCandidate.plate, blocked, feStartPlateKey, feGoalPlateKey)
        ) {
          fe = preFeCandidate;
          if (fe.ore) {
            for (let i = 0; i < fe.ore.path.length; i++) {
              blocked.add(tileKey(fe.ore.path[i].gx, fe.ore.path[i].gz));
            }
          }
          for (let i = 0; i < fe.plate.path.length; i++) {
            blocked.add(tileKey(fe.plate.path[i].gx, fe.plate.path[i].gz));
          }
        } else {
          fe = routePipeline(fePipe, ironGoal);
        }
        if (!fe) return { feOre: null, fePlate: null as unknown as BeltRouteWithTunnelsResult, cuOre: null, cuPlate: null as unknown as BeltRouteWithTunnelsResult, failedFirst: true };
        const cu = routePipeline(cuPipe, copperGoal);
        if (!cu) return null;
        return { feOre: fe.ore, fePlate: fe.plate, cuOre: cu.ore, cuPlate: cu.plate };
      } else {
        const cu = routePipeline(cuPipe, copperGoal);
        if (!cu) return null;
        const fe = routePipeline(fePipe, ironGoal);
        if (!fe) return null;
        return { feOre: fe.ore, fePlate: fe.plate, cuOre: cu.ore, cuPlate: cu.plate };
      }
    };

    const tryDepth = (depth: number) => {
      const baseWithCorridor = depth > 0 ? new Set(blockedBase) : blockedBase;
      if (depth > 0) {
        reserveSmelterExpansionCorridor(baseWithCorridor, fePipe.smelt, depth);
        reserveSmelterExpansionCorridor(baseWithCorridor, cuPipe.smelt, depth);
      }
      const preFeForDepth = depth >= 15 ? preFe15 : depth === 0 ? preFe0 : undefined;
      const first = routeOneOrder(baseWithCorridor, true, preFeForDepth);
      if (first && !first.failedFirst) return first;
      // If Iron itself cannot route with zero Copper belts placed yet, reversing order cannot fix Iron
      if (first?.failedFirst) return null;
      return routeOneOrder(baseWithCorridor, false);
    };

    // Protect the full open expansion corridor straight ahead of BOTH off-patch smelting arrays
    // (15 tiles = 5 full furnace rows). If depth=15 fails, verify depth=0 next so unroutable
    // pairs fail fast instead of burning 4x A* expansions on impossible intermediate depths (9, 6).
    if (fePipe.smelt || cuPipe.smelt) {
      const full = tryDepth(15);
      if (full) return { ...full, corridorDepth: 15 };
      const relaxed = tryDepth(0);
      if (!relaxed) return null;
      const d9 = tryDepth(9);
      if (d9) return { ...d9, corridorDepth: 9 };
      const d6 = tryDepth(6);
      if (d6) return { ...d6, corridorDepth: 6 };
      return { ...relaxed, corridorDepth: 0 };
    }
    const base = tryDepth(0);
    return base ? { ...base, corridorDepth: 0 } : null;
  };

  const computePatchCenter = (tiles: readonly GridCoord[], fallback: GridCoord): GridCoord => {
    if (tiles.length === 0) return fallback;
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < tiles.length; i++) {
      sx += tiles[i].gx;
      sz += tiles[i].gz;
    }
    return { gx: Math.round(sx / tiles.length), gz: Math.round(sz / tiles.length) };
  };
  const ironPatchCenter = computePatchCenter(oreTiles.iron_ore, rawIronAnchor);
  const copperPatchCenter = computePatchCenter(oreTiles.copper_ore, rawCopperAnchor);

  const pickBestSmeltersFirst = (
    resource: 'iron_ore' | 'copper_ore',
    reservedSoFar: ReadonlySet<string>,
    patchCenter: GridCoord,
    miningPool: readonly ScalableIronMiningArrayCandidate[],
    hubGoal: GridCoord,
    limit: number
  ): OffPatchIronSmelterArrayPlan[] => {
    const precomputed = resource === 'iron_ore' ? offPatchIronSmelters : offPatchCopperSmelters;
    let pool = precomputed.filter((s) =>
      isOffPatchSmelterArrayAvailable(engine, reservedSoFar, s)
    );
    if (pool.length === 0 && miningPool.length > 0) {
      pool = findOffPatchSmeltingArrayCandidates(
        engine,
        resource,
        reservedSoFar,
        miningPool.slice(0, 6).map((m) => ({ exitTile: m.exitTile, beltDir: m.beltDir })),
        hubGoal,
        Math.min(maxFurnaceCap, computeMatchedSmelterFurnaceCount(miningPool[0].drills.length)),
        8
      );
    }
    const scoreSmelter = (s: OffPatchIronSmelterArrayPlan): number => {
      const dist =
        Math.hypot(s.intakeTile.gx - patchCenter.gx, s.intakeTile.gz - patchCenter.gz) +
        Math.hypot(s.exitTile.gx - hubGoal.gx, s.exitTile.gz - hubGoal.gz);
      const outwardBonus = (s.outwardAlignment ?? 0) > 0.15 ? -22 : 0;
      const corridorBonus = doesSmelterExpansionCorridorOverlapReserved(reservedSoFar, s, 15)
        ? 0
        : -26;
      const doubleBonus = s.layout === 'double_row' ? -22 : 0;
      const furnBonus = -s.furnaces.length * 4;
      const orePen = s.oreOverlap * 45;
      return dist + outwardBonus + corridorBonus + doubleBonus + furnBonus + orePen;
    };
    const scoredSmelters = pool.map((s) => ({ s, score: scoreSmelter(s) }));
    scoredSmelters.sort((a, b) => a.score - b.score);
    return scoredSmelters.slice(0, limit).map((x) => x.s);
  };

  const pickBestMiningForSmelter = (
    arrays: readonly ScalableIronMiningArrayCandidate[],
    reservedWithSmelter: ReadonlySet<string>,
    smelt: OffPatchIronSmelterArrayPlan,
    limit: number
  ): ScalableIronMiningArrayCandidate[] => {
    const candidates: ScalableIronMiningArrayCandidate[] = [];
    const seenSigs = new Set<string>();
    for (let i = 0; i < arrays.length; i++) {
      const raw = arrays[i];
      if (!isIronMiningArrayAvailable(engine, reservedWithSmelter, raw)) continue;
      // Orient single-spine belt output toward the ALREADY-CHOSEN smelter intake!
      const oriented = orientMiningArrayTowardTarget(
        engine,
        raw,
        reservedWithSmelter,
        smelt.intakeTile
      );
      const sig = `${oriented.exitTile.gx},${oriented.exitTile.gz},${oriented.beltDir},${oriented.drills.length}`;
      if (!seenSigs.has(sig)) {
        seenSigs.add(sig);
        candidates.push(oriented);
      }
    }

    const scoreMineForSmelt = (m: ScalableIronMiningArrayCandidate): number => {
      let cx = 0;
      let cz = 0;
      for (let i = 0; i < m.drills.length; i++) {
        cx += m.drills[i].gx + 1;
        cz += m.drills[i].gz + 1;
      }
      if (m.drills.length > 0) {
        cx /= m.drills.length;
        cz /= m.drills.length;
      }
      const matchedFurnaces = Math.min(
        maxFurnaceCap,
        computeMatchedSmelterFurnaceCount(m.drills.length)
      );
      const furnaceMismatchPenalty =
        smelt.layout === 'double_row' && matchedFurnaces !== smelt.furnaces.length
          ? 1200 + Math.abs(matchedFurnaces - smelt.furnaces.length) * 100
          : 0;
      const toSmeltX = smelt.intakeTile.gx - cx;
      const toSmeltZ = smelt.intakeTile.gz - cz;
      const dirDot =
        toSmeltX * CAPYTORIO_DIR_DX[m.beltDir] + toSmeltZ * CAPYTORIO_DIR_DZ[m.beltDir];
      // Heavily penalize belt directions pointing AWAY from the smelting array (prevents long U-turns!)
      const wrongWayPenalty = dirDot < -2 ? 64 + Math.abs(dirDot) * 2.5 : 0;
      const oreDist = manhattan(m.exitTile, smelt.intakeTile) * 2.2;
      const alignedBonus =
        smelt.alignedExitKey === tileKey(m.exitTile.gx, m.exitTile.gz) && smelt.oreOverlap === 0
          ? -32
          : 0;
      const drillBonus = -m.drills.length * 4 - (m.symmetric ? 12 : 0);
      return furnaceMismatchPenalty + oreDist + wrongWayPenalty + alignedBonus + drillBonus;
    };

    const scoredMines = candidates.map((m) => ({ m, score: scoreMineForSmelt(m) }));
    scoredMines.sort((a, b) => a.score - b.score);
    return scoredMines.slice(0, limit).map((x) => x.m);
  };

  const computePipelineBounds = (pipe: SelectedPipeline): WorldRect[] => {
    const rects: WorldRect[] = [];
    if (pipe.mine && pipe.mine.drills.length > 0) {
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < pipe.mine.drills.length; i++) {
        const d = pipe.mine.drills[i];
        if (d.gx < minX) minX = d.gx;
        if (d.gz < minZ) minZ = d.gz;
        if (d.gx + 2 > maxX) maxX = d.gx + 2;
        if (d.gz + 2 > maxZ) maxZ = d.gz + 2;
      }
      rects.push({ gx: minX, gz: minZ, width: maxX - minX + 1, height: maxZ - minZ + 1 });
    }
    if (pipe.smelt && pipe.smelt.furnaces.length > 0) {
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < pipe.smelt.furnaces.length; i++) {
        const f = pipe.smelt.furnaces[i];
        if (f.gx < minX) minX = f.gx;
        if (f.gz < minZ) minZ = f.gz;
        if (f.gx + 2 > maxX) maxX = f.gx + 2;
        if (f.gz + 2 > maxZ) maxZ = f.gz + 2;
      }
      rects.push({ gx: minX, gz: minZ, width: maxX - minX + 1, height: maxZ - minZ + 1 });
    }
    return rects;
  };

  const sitesToTest = unifiedSites.slice(0, 14);
  let cleanMatchedSites = 0;
  for (let si = 0; si < sitesToTest.length; si++) {
    const site = sitesToTest[si];
    const sym = site.sym;
    const hubRect: WorldRect = {
      gx: sym.originGx,
      gz: sym.originGz,
      width: sym.boxW,
      height: sym.boxH,
    };
    const hubReserved = new Set(baseReserved);
    reserveRect(hubReserved, sym.originGx, sym.originGz, sym.boxW, sym.boxH);

    const ironGoal = transformHubPoint(sym, 16, 0);
    const copperGoal = transformHubPoint(sym, 0, 14);

    // Decide Iron smelting array placement FIRST, then select & orient the mining drill belt toward it
    const fePipelines: SelectedPipeline[] = [];
    if (adoptedIronDirectArr) {
      if (isDirectSmelterArrayAvailable(engine, hubReserved, adoptedIronDirectArr)) {
        fePipelines.push({ adopted: adoptedIronDirectArr, mine: null, smelt: null });
      }
    } else {
      const feSmelts = pickBestSmeltersFirst(
        'iron_ore',
        hubReserved,
        ironPatchCenter,
        ironMiningArrays,
        ironGoal,
        3
      );
      for (let smi = 0; smi < feSmelts.length; smi++) {
        const feSmelt = feSmelts[smi];
        const withSmelt = new Set(hubReserved);
        reserveOffPatchSmelterArray(withSmelt, feSmelt);
        const feMines = pickBestMiningForSmelter(ironMiningArrays, withSmelt, feSmelt, 2);
        for (let fi = 0; fi < feMines.length; fi++) {
          fePipelines.push({ adopted: null, mine: feMines[fi], smelt: feSmelt });
        }
      }
    }
    if (fePipelines.length === 0) continue;

    let siteMatched = false;
    for (let fpi = 0; fpi < fePipelines.length && !siteMatched; fpi++) {
      const fePipe = fePipelines[fpi];
      const feBounds = computePipelineBounds(fePipe);
      const withFe = new Set(hubReserved);
      reserveSelectedPipeline(withFe, fePipe);

      // Pre-validate & cache Iron pipeline ONCE per (hub, fePipe) before looping over Copper candidates:
      // if Iron cannot reach ironGoal with zero Copper obstacles, skip all 6 Copper pairs immediately!
      let preFe15: PreRoutedPipeline | null = null;
      let preFe0: PreRoutedPipeline | null = null;
      if (fePipe.smelt) {
        const withFe15 = new Set(withFe);
        reserveSmelterExpansionCorridor(withFe15, fePipe.smelt, 15);
        preFe15 = routeSinglePipelineWithBlocked(withFe15, fePipe, ironGoal, true, 14000);
      }
      if (preFe15) {
        preFe0 = preFe15;
      } else {
        preFe0 = routeSinglePipelineWithBlocked(withFe, fePipe, ironGoal, true, 14000);
        if (!preFe0) {
          // Check if the mine->smelt ore span itself is impossible even on open baseReserved
          const oreKey = makeOreRouteKey(fePipe);
          if (oreKey && fePipe.mine && fePipe.smelt && !failedStandaloneOreKeys.has(oreKey)) {
            const bAlone = new Set(baseReserved);
            reserveSelectedPipeline(bAlone, fePipe);
            bAlone.delete(tileKey(fePipe.mine.exitTile.gx, fePipe.mine.exitTile.gz));
            bAlone.delete(tileKey(fePipe.smelt.intakeTile.gx, fePipe.smelt.intakeTile.gz));
            const oreAllow = computeAllowedOreExitTiles(fePipe.mine.exitTile, undefined, 24, engine, bAlone);
            const aloneOre = routeBeltWithTunnels(
              engine,
              fePipe.mine.exitTile,
              fePipe.smelt.intakeTile,
              bAlone,
              true,
              14000,
              4,
              undefined,
              14,
              oreAllow
            );
            if (!aloneOre) failedStandaloneOreKeys.add(oreKey);
          }
          continue;
        }
      }

      const cuPipelines: SelectedPipeline[] = [];
      if (adoptedCopperDirectArr) {
        if (isDirectSmelterArrayAvailable(engine, withFe, adoptedCopperDirectArr)) {
          cuPipelines.push({ adopted: adoptedCopperDirectArr, mine: null, smelt: null });
        }
      } else {
        const cuSmelts = pickBestSmeltersFirst(
          'copper_ore',
          withFe,
          copperPatchCenter,
          copperMiningArrays,
          copperGoal,
          3
        );
        for (let smi = 0; smi < cuSmelts.length; smi++) {
          const cuSmelt = cuSmelts[smi];
          const withCuSmelt = new Set(withFe);
          reserveOffPatchSmelterArray(withCuSmelt, cuSmelt);
          const cuMines = pickBestMiningForSmelter(copperMiningArrays, withCuSmelt, cuSmelt, 2);
          for (let ci = 0; ci < cuMines.length; ci++) {
            cuPipelines.push({ adopted: null, mine: cuMines[ci], smelt: cuSmelt });
          }
        }
      }

      for (let cpi = 0; cpi < cuPipelines.length && !siteMatched; cpi++) {
        const cuPipe = cuPipelines[cpi];
        const cuOreKey = makeOreRouteKey(cuPipe);
        if (cuOreKey && failedStandaloneOreKeys.has(cuOreKey)) continue;
        const cuBounds = computePipelineBounds(cuPipe);
        const routed = tryRouteBothPipelines(
          hubReserved,
          fePipe,
          cuPipe,
          ironGoal,
          copperGoal,
          true,
          preFe15,
          preFe0
        );
        if (!routed) continue;

        const feOreLen = routed.feOre?.path.length ?? 0;
        const cuOreLen = routed.cuOre?.path.length ?? 0;
        const tunnelPenalty =
          ((routed.feOre?.tunnels.length ?? 0) +
            routed.fePlate.tunnels.length +
            (routed.cuOre?.tunnels.length ?? 0) +
            routed.cuPlate.tunnels.length) *
          6;
        const corridorFallbackPenalty =
          !fePipe.smelt && !cuPipe.smelt
            ? 0
            : routed.corridorDepth >= 15
              ? 0
              : routed.corridorDepth >= 9
                ? 120
                : routed.corridorDepth >= 6
                  ? 320
                  : 1200;
        const withCu = new Set(hubReserved);
        reserveSelectedPipeline(withCu, cuPipe);
        const feCorridorBlocked = doesSmelterExpansionCorridorOverlapReserved(
          withCu,
          fePipe.smelt,
          12
        );
        const cuCorridorBlocked = doesSmelterExpansionCorridorOverlapReserved(
          withFe,
          cuPipe.smelt,
          12
        );
        const hubCorridorPenalty = (feCorridorBlocked ? 450 : 0) + (cuCorridorBlocked ? 450 : 0);
        const minPipelineGap = Math.min(
          computeMinRectGapToZones(hubRect, feBounds),
          computeMinRectGapToZones(hubRect, cuBounds)
        );
        const pipelineBufferPenalty = computeStarterSectionBufferPenalty(
          minPipelineGap,
          DEFAULT_MODULE_CLEARANCE_TILES
        );
        const feAlignedBonus =
          fePipe.mine &&
          fePipe.smelt &&
          fePipe.smelt.alignedExitKey === tileKey(fePipe.mine.exitTile.gx, fePipe.mine.exitTile.gz)
            ? -36
            : 0;
        const cuAlignedBonus =
          cuPipe.mine &&
          cuPipe.smelt &&
          cuPipe.smelt.alignedExitKey === tileKey(cuPipe.mine.exitTile.gx, cuPipe.mine.exitTile.gz)
            ? -36
            : 0;
        const layoutBonus =
          (fePipe.mine?.symmetric ? -18 : 0) +
          (fePipe.smelt?.layout === 'double_row' ? -28 : 0) +
          (cuPipe.mine?.symmetric ? -14 : 0) +
          (cuPipe.smelt?.layout === 'double_row' ? -24 : 0) +
          feAlignedBonus +
          cuAlignedBonus;
        const totalCost =
          feOreLen +
          routed.fePlate.path.length +
          cuOreLen +
          routed.cuPlate.path.length +
          tunnelPenalty +
          corridorFallbackPenalty +
          hubCorridorPenalty +
          site.bufferPenalty +
          pipelineBufferPenalty +
          (site.oreOverlap > 0 ? 20000 + site.oreOverlap * 200 : 0) +
          (fePipe.smelt?.oreOverlap ?? 0) * 40 +
          (cuPipe.smelt?.oreOverlap ?? 0) * 40 +
          Math.hypot(sym.originGx + sym.boxW * 0.5, sym.originGz + sym.boxH * 0.5) * 0.2 +
          layoutBonus;

        if (totalCost < bestLayoutCost) {
          bestLayoutCost = totalCost;
          chosenUnifiedSym = sym;
          chosenAdoptedIronArr = fePipe.adopted;
          chosenIronMiningArr = fePipe.mine;
          chosenIronSmelterArr = fePipe.smelt;
          chosenIronOreRoute = routed.feOre;
          chosenAdoptedCopperArr = cuPipe.adopted;
          chosenCopperMiningArr = cuPipe.mine;
          chosenCopperSmelterArr = cuPipe.smelt;
          chosenCopperOreRoute = routed.cuOre;
          chosenIronRoute = routed.fePlate;
          chosenCopperRoute = routed.cuPlate;
        }
        if (
          corridorFallbackPenalty === 0 &&
          hubCorridorPenalty === 0 &&
          site.oreOverlap === 0 &&
          site.bufferPenalty === 0 &&
          pipelineBufferPenalty === 0
        ) {
          siteMatched = true;
          cleanMatchedSites++;
        }
      }
    }
    if (chosenUnifiedSym && (bestLayoutCost < 25 || cleanMatchedSites >= 2)) break;
  }

  // 5. Automatic 2-Block Split Hub Fallback on cramped/watery seeds:
  //    Block A (17x9): Iron Intake + Splitter + 3-Assembler Extendable Gear Line + Gear Splitter & Chest
  //    Block B (17x12): Expanded Base-Expansion Mall (Cable, Circuit, Inserter, Belt, Asm1, Drill) + Copper Intake
  if (!chosenUnifiedSym) {
    const sitesA = searchBoxSymmetrySites(
      engine,
      baseReserved,
      SPLIT_BLOCK_A_W,
      SPLIT_BLOCK_A_H,
      [16, 0],
      [12, 8],
      ironAnchor,
      copperAnchor,
      [ironAnchor, midpoint, { gx: 0, gz: 0 }],
      hubSectionZones,
      DEFAULT_MODULE_CLEARANCE_TILES
    ).slice(0, 14);

    for (let ai = 0; ai < sitesA.length && !chosenSplitSymA; ai++) {
      const symA = sitesA[ai].sym;
      const resA = new Set(baseReserved);
      reserveRect(resA, symA.originGx, symA.originGz, symA.boxW, symA.boxH);

      const ironGoalA = transformHubPoint(symA, 16, 0);
      let fePipe: SelectedPipeline | null = null;
      if (adoptedIronDirectArr) {
        if (!isDirectSmelterArrayAvailable(engine, resA, adoptedIronDirectArr)) continue;
        fePipe = { adopted: adoptedIronDirectArr, mine: null, smelt: null };
      } else {
        const feSmelt =
          pickBestSmeltersFirst('iron_ore', resA, ironPatchCenter, ironMiningArrays, ironGoalA, 1)[0] ??
          null;
        if (!feSmelt) continue;
        const withSmelt = new Set(resA);
        reserveOffPatchSmelterArray(withSmelt, feSmelt);
        const feMine = pickBestMiningForSmelter(ironMiningArrays, withSmelt, feSmelt, 1)[0] ?? null;
        if (!feMine) continue;
        fePipe = { adopted: null, mine: feMine, smelt: feSmelt };
      }
      reserveSelectedPipeline(resA, fePipe);

      const splitBZones: WorldRect[] = [
        ...hubSectionZones,
        { gx: symA.originGx, gz: symA.originGz, width: symA.boxW, height: symA.boxH },
        ...computePipelineBounds(fePipe),
      ];
      const sitesB = searchBoxSymmetrySites(
        engine,
        resA,
        SPLIT_BLOCK_B_W,
        SPLIT_BLOCK_B_H,
        [16, 6],
        [0, 6],
        transformHubPoint(symA, 16, 8),
        copperAnchor,
        [midpoint, copperAnchor, { gx: 0, gz: 0 }],
        splitBZones,
        DEFAULT_MODULE_CLEARANCE_TILES
      ).slice(0, 12);

      for (let bi = 0; bi < sitesB.length && !chosenSplitSymA; bi++) {
        const symB = sitesB[bi].sym;
        const resAB = new Set(resA);
        reserveRect(resAB, symB.originGx, symB.originGz, symB.boxW, symB.boxH);

        const copperGoalB = transformHubPoint(symB, 0, 6);
        let cuPipe: SelectedPipeline | null = null;
        if (adoptedCopperDirectArr) {
          if (!isDirectSmelterArrayAvailable(engine, resAB, adoptedCopperDirectArr)) continue;
          cuPipe = { adopted: adoptedCopperDirectArr, mine: null, smelt: null };
        } else {
          const cuSmelt =
            pickBestSmeltersFirst(
              'copper_ore',
              resAB,
              copperPatchCenter,
              copperMiningArrays,
              copperGoalB,
              1
            )[0] ?? null;
          if (!cuSmelt) continue;
          const withCuSmelt = new Set(resAB);
          reserveOffPatchSmelterArray(withCuSmelt, cuSmelt);
          const cuMine =
            pickBestMiningForSmelter(copperMiningArrays, withCuSmelt, cuSmelt, 1)[0] ?? null;
          if (!cuMine) continue;
          cuPipe = { adopted: null, mine: cuMine, smelt: cuSmelt };
        }
        reserveSelectedPipeline(resAB, cuPipe);

        const ironOutA = transformHubPoint(symA, 16, 8);
        const gearOutA = transformHubPoint(symA, 12, 8);
        const ironInB = transformHubPoint(symB, 16, 6);
        const gearInB = transformHubPoint(symB, 8, 0);

        const blockForRoutes = new Set(resAB);
        const routed = tryRouteBothPipelines(
          resAB,
          fePipe,
          cuPipe,
          ironGoalA,
          copperGoalB,
          true
        );
        if (!routed) continue;
        if (routed.feOre) {
          for (const p of routed.feOre.path) blockForRoutes.add(tileKey(p.gx, p.gz));
        }
        for (const p of routed.fePlate.path) blockForRoutes.add(tileKey(p.gx, p.gz));
        if (routed.cuOre) {
          for (const p of routed.cuOre.path) blockForRoutes.add(tileKey(p.gx, p.gz));
        }
        for (const p of routed.cuPlate.path) blockForRoutes.add(tileKey(p.gx, p.gz));

        const routeLinkWithCorridorProtection = (
          startPt: GridCoord,
          endPt: GridCoord,
          baseBlocked: ReadonlySet<string>
        ): BeltRouteWithTunnelsResult | null => {
          const linkDepths = fePipe.smelt || cuPipe.smelt ? [15, 9, 6, 0] : [0];
          for (let di = 0; di < linkDepths.length; di++) {
            const d = linkDepths[di];
            const b = new Set(baseBlocked);
            if (d > 0) {
              reserveSmelterExpansionCorridor(b, fePipe.smelt, d);
              reserveSmelterExpansionCorridor(b, cuPipe.smelt, d);
            }
            b.delete(tileKey(startPt.gx, startPt.gz));
            const res = routeBeltWithTunnels(engine, startPt, endPt, b, true);
            if (res) return res;
          }
          return null;
        };

        const ironLink = routeLinkWithCorridorProtection(ironOutA, ironInB, blockForRoutes);
        if (!ironLink) continue;
        for (const p of ironLink.path) blockForRoutes.add(tileKey(p.gx, p.gz));

        const gearLink = routeLinkWithCorridorProtection(gearOutA, gearInB, blockForRoutes);
        if (!gearLink) continue;

        chosenSplitSymA = symA;
        chosenSplitSymB = symB;
        chosenAdoptedIronArr = fePipe.adopted;
        chosenIronMiningArr = fePipe.mine;
        chosenIronSmelterArr = fePipe.smelt;
        chosenIronOreRoute = routed.feOre;
        chosenAdoptedCopperArr = cuPipe.adopted;
        chosenCopperMiningArr = cuPipe.mine;
        chosenCopperSmelterArr = cuPipe.smelt;
        chosenCopperOreRoute = routed.cuOre;
        chosenIronRoute = routed.fePlate;
        chosenCopperRoute = routed.cuPlate;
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
  const hasScalableCopper =
    chosenCopperMiningArr !== null &&
    chosenCopperSmelterArr !== null &&
    chosenCopperOreRoute !== null;

  if (
    !symA ||
    !symB ||
    (!hasScalableIron && !chosenAdoptedIronArr) ||
    (!hasScalableCopper && !chosenAdoptedCopperArr) ||
    !chosenIronRoute ||
    !chosenCopperRoute
  ) {
    return {
      ok: false,
      reason:
        'Could not find a clear dry area near the Iron and Copper patches to place the off-patch smelting arrays, route starter belts, and build the Starter Production Hub.',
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
  if (chosenAdoptedCopperArr) {
    reserveDirectSmelterArray(allReserved, chosenAdoptedCopperArr);
  } else if (chosenCopperMiningArr && chosenCopperSmelterArr && chosenCopperOreRoute) {
    reserveIronMiningArray(allReserved, chosenCopperMiningArr);
    reserveOffPatchSmelterArray(allReserved, chosenCopperSmelterArr);
    for (const p of chosenCopperOreRoute.path) allReserved.add(tileKey(p.gx, p.gz));
  }
  for (const p of chosenIronRoute.path) allReserved.add(tileKey(p.gx, p.gz));
  for (const p of chosenCopperRoute.path) allReserved.add(tileKey(p.gx, p.gz));
  if (chosenSplitIronLink) {
    for (const p of chosenSplitIronLink.path) allReserved.add(tileKey(p.gx, p.gz));
  }
  if (chosenSplitGearLink) {
    for (const p of chosenSplitGearLink.path) allReserved.add(tileKey(p.gx, p.gz));
  }

  // Row offset for Mall block (rows 8..19 in Unified Hub become rows 0..11 in Split Block B)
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
    thought?: string,
    toolId?: CapytorioItemId
  ): PlannedMachineBuild =>
    transformHubMachine(
      symB,
      type,
      lx,
      unifiedLz + mallRowOffset,
      dir,
      label,
      recipeId,
      chestSlotLimit,
      thought,
      toolId
    );

  // --- Transform key Hub machines ---
  const ironSplitterBuild = transformHubMachine(
    symA,
    'splitter',
    15,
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
  const gearBeltBranchExtBuild = transformHubMachine(
    symA,
    'belt',
    13,
    8,
    2,
    'Extending Gear -> Belt feed belt',
    undefined,
    undefined,
    'Carries Iron gear wheels one tile farther East so the Transport belt input inserter grabs cleanly while leaving room for the Inserter output chest.'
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
    2,
    'Stores ready-to-grab Iron gear wheels (capped to 2 slots) so you can top up your pocket anytime without draining Iron from the rest of the base.'
  );

  // Copper Intake & fallback Mall Copper chest (inline smelter buffer chest is canonical on fresh maps)
  const copperUsesInlineSmelterChest = Boolean(
    chosenCopperSmelterArr?.bufferInserter && chosenCopperSmelterArr?.bufferChest
  );
  const copperIntakeInternalBelt = buildStraightTransformedBelt(
    symB,
    !isSplitHub || copperUsesInlineSmelterChest
      ? [
          [0, 14 + mallRowOffset],
          [1, 14 + mallRowOffset],
        ]
      : [
          [0, 14 + mallRowOffset],
          [1, 14 + mallRowOffset],
          [2, 14 + mallRowOffset],
          [3, 14 + mallRowOffset],
        ]
  );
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
    isSplitHub ? 3 : 0,
    isSplitHub ? 13 : 15,
    isSplitHub ? 0 : 2,
    'Placing Copper plate chest Inserter',
    undefined,
    undefined,
    'Taps extra Copper plates into a small buffer chest so you always have Copper ready for poles and circuits.'
  );
  const copperSupplyChestBuild = mallMachine(
    'chest',
    isSplitHub ? 3 : 0,
    isSplitHub ? 12 : 16,
    isSplitHub ? 0 : 2,
    'Placing Copper plate Iron chest',
    undefined,
    2,
    'Capping this Copper chest to 2 slots gives us a handy personal supply without draining the belt meant for Electronic circuits.'
  );

  // Starter Mall Row 1 (Copper cable -> Electronic circuit -> Inserter -> Transport belt)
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
  const cableToCircuitInsTop = mallMachine(
    'inserter',
    3,
    10,
    1,
    'Placing Copper cable -> Circuit direct Inserter #1',
    undefined,
    undefined,
    'Parallel direct-insertion arms keep Electronic circuits running at full speed without putting bulky cables onto belts.'
  );
  const cableToCircuitIns = mallMachine(
    'inserter',
    3,
    11,
    1,
    'Placing Copper cable -> Circuit direct Inserter #2',
    undefined,
    undefined,
    'Direct insertion passes Copper cables straight from one assembler to the next—preventing bulky cables from clogging a belt.'
  );
  const cableToCircuitInsBot = mallMachine(
    'inserter',
    3,
    12,
    1,
    'Placing Copper cable -> Circuit direct Inserter #3',
    undefined,
    undefined,
    'A third direct-insertion arm matches the 3:1 Cable-to-Circuit recipe ratio for steady Mall throughput.'
  );
  const circuitAsmBuild = mallMachine(
    'assembler',
    4,
    10,
    1,
    'Placing Electronic circuit Assembling machine',
    'electronic_circuit',
    undefined,
    'Electronic circuits combine Copper cables and Iron plates. They are the brains inside Inserters, Assemblers, and Electric mining drills.'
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
  // On Unified Hub, Electronic circuits ride Row 15 (`mallGearCircuitBus`) with Inserter FIRST at (8,15)
  // so Inserters never starve while overflow feeds Assembling machine 1 (9,15) and Electric mining drill (13,15).
  // On compact Split Hub Block B (17x7), direct insertion at (7,11) feeds Inserter directly.
  const circuitToInsArm = isSplitHub
    ? mallMachine(
        'inserter',
        7,
        11,
        1,
        'Placing Circuit -> Inserter direct Inserter',
        undefined,
        undefined,
        'Clean direct-insertion handoff: fresh Electronic circuits swing straight into the Inserter assembler with zero extra belts.'
      )
    : mallMachine(
        'inserter',
        8,
        13,
        0,
        'Placing Expansion Bus -> Inserter Long-handed inserter',
        undefined,
        undefined,
        'Inserters sit first along our Gear+Circuit Mall bus so they always receive Electronic circuits first before overflow stocks Assemblers and Drills.',
        'long_handed_inserter'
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
    'Feeds Iron plates from the central Main Iron bus straight into the Inserter assembling machine.'
  );
  const inserterOutInsBuild = mallMachine(
    'inserter',
    11,
    11,
    1,
    'Placing Inserter output arm',
    undefined,
    undefined,
    'Assembling machines hold finished items inside their output buffer until an Inserter extracts them into a storage or provider chest.'
  );
  const inserterChestBuild = mallMachine(
    'chest',
    12,
    11,
    1,
    'Placing Inserter Iron chest',
    undefined,
    1,
    'Collects automated Inserters (capped to 1 slot = 50 inserters) so expanding your base later is effortless without starving other mall machines.'
  );

  const beltAsmBuild = mallMachine(
    'assembler',
    13,
    10,
    0,
    'Placing Transport belt Assembling machine',
    'transport_belt',
    undefined,
    'Transport belts are the roads of every factory. Automating them in the Starter Mall means you will never run out while expanding!'
  );
  const gearToBeltArm = mallMachine(
    'inserter',
    13,
    9,
    2,
    'Placing Iron gear wheel -> Belt Inserter',
    undefined,
    undefined,
    'Pulls Iron gear wheels from the top Gear lane directly into the Transport belt assembler.'
  );
  const ironToBeltArm = mallMachine(
    'inserter',
    14,
    13,
    0,
    'Placing Iron plate -> Belt Inserter',
    undefined,
    undefined,
    'Pulls Iron plates from the central Main Iron bus to pair with Gears inside the Transport belt assembler.'
  );
  const beltOutInsBuild = mallMachine(
    'inserter',
    15,
    9,
    0,
    'Placing Transport belt output Inserter',
    undefined,
    undefined,
    'Extracts finished Transport belts from the assembling machine output buffer and drops them cleanly into our pickup chest.'
  );
  const beltChestBuild = mallMachine(
    'chest',
    15,
    8,
    0,
    'Placing Transport belt Iron chest',
    undefined,
    1,
    'Capping this chest to 1 slot (100 belts) keeps a fresh stack ready for base expansion without over-consuming Iron.'
  );

  // Starter Mall Row 2 (Unified Hub Base-Expansion Buildings: Assembling Machine 1 & Electric Mining Drill)
  // Row 15 carries a clean 2-lane belt: Lane 0 = Iron Gears (from south mallGearAsm), Lane 1 = Circuits (from north circuitAsmBuild).
  // Consumer order along Row 15 East: (8,15) Inserter FIRST -> (9,15) Assembling machine 1 -> (13,15) Electric mining drill!
  const mallGearCircuitBusPts: Array<[number, number]> = [];
  for (let x = 3; x <= 14; x++) mallGearCircuitBusPts.push([x, 15 + mallRowOffset]);
  const mallGearCircuitBus = buildStraightTransformedBelt(symB, mallGearCircuitBusPts);
  const mallGearCircuitBusFinalDir = transformHubDir(1, symB.rot, symB.mirrorX);

  const circuitToMallBusIns = mallMachine(
    'inserter',
    4,
    13,
    2,
    'Placing Circuit -> Expansion Mall Long-handed inserter',
    undefined,
    undefined,
    'Reaches across the Main Iron bus to drop Electronic circuits onto the far lane of our Expansion Mall belt.',
    'long_handed_inserter'
  );
  const mallGearAsm = mallMachine(
    'assembler',
    2,
    17,
    0,
    'Placing Expansion Mall Iron gear wheel Assembler',
    'iron_gear_wheel',
    undefined,
    'A dedicated Gear assembler feeds Iron gear wheels onto the opposite lane of the Expansion Mall belt so Assemblers and Drills never compete with Belts.'
  );
  const ironToMallGearIns = mallMachine(
    'inserter',
    4,
    16,
    2,
    'Placing Iron -> Expansion Mall Gear Long-handed inserter',
    undefined,
    undefined,
    'Grabs Iron plates across the Gear+Circuit belt into our dedicated Expansion Mall Gear assembler.',
    'long_handed_inserter'
  );
  const mallGearOutIns = mallMachine(
    'inserter',
    3,
    16,
    0,
    'Placing Expansion Mall Gear -> Bus Inserter',
    undefined,
    undefined,
    'Places finished Iron gear wheels onto the near lane opposite Electronic circuits so both ingredients ride one clean belt.'
  );
  const asm1MallAsm = mallMachine(
    'assembler',
    7,
    17,
    0,
    'Placing Assembling machine 1 Mall Assembler',
    'assembling_machine_1',
    undefined,
    'Automates Assembling machine 1s from Iron plates, Gears, and Circuits so you always have fresh assemblers ready for scaling up Science and smelting!'
  );
  const ironToAsm1Ins = mallMachine(
    'inserter',
    7,
    16,
    2,
    'Placing Iron -> Assembling machine 1 Long-handed inserter',
    undefined,
    undefined,
    'Reaches across to the Main Iron bus to supply Iron plates to our Assembling machine 1 mall station.',
    'long_handed_inserter'
  );
  const gearCircuitToAsm1Ins = mallMachine(
    'inserter',
    9,
    16,
    2,
    'Placing Gear & Circuit -> Assembling machine 1 Inserter',
    undefined,
    undefined,
    'Pulls both Iron gears and Electronic circuits from the shared 2-lane Expansion Mall belt.'
  );
  const asm1OutIns = mallMachine(
    'inserter',
    10,
    18,
    1,
    'Placing Assembling machine 1 output Inserter',
    undefined,
    undefined,
    'Unloads completed Assembling machine 1s straight into a capped grab-and-go chest.'
  );
  const asm1ChestBuild = mallMachine(
    'chest',
    11,
    18,
    1,
    'Placing Assembling machine 1 Iron chest',
    undefined,
    1,
    'Capped to 1 slot (50 Assembling machine 1s) — plenty of buildings for expanding your base while keeping our Starter Mall completely separate from Science!'
  );
  const drillMallAsm = mallMachine(
    'assembler',
    12,
    17,
    0,
    'Placing Electric mining drill Mall Assembler',
    'electric_mining_drill',
    undefined,
    'Automates Electric mining drills from the exact same Iron + Gear + Circuit bus so opening new ore patches is effortless.'
  );
  const ironToDrillIns = mallMachine(
    'inserter',
    12,
    16,
    2,
    'Placing Iron -> Electric mining drill Long-handed inserter',
    undefined,
    undefined,
    'Supplies Iron plates from the Main Iron bus to our Electric mining drill mall station.',
    'long_handed_inserter'
  );
  const gearCircuitToDrillIns = mallMachine(
    'inserter',
    13,
    16,
    2,
    'Placing Gear & Circuit -> Electric mining drill Inserter',
    undefined,
    undefined,
    'Feeds both Iron gears and Electronic circuits into the Electric mining drill assembler.'
  );
  const drillOutIns = mallMachine(
    'inserter',
    15,
    18,
    1,
    'Placing Electric mining drill output Inserter',
    undefined,
    undefined,
    'Extracts finished Electric mining drills into our expansion chest.'
  );
  const drillChestBuild = mallMachine(
    'chest',
    16,
    18,
    1,
    'Placing Electric mining drill Iron chest',
    undefined,
    1,
    'Capped to 1 slot (50 Electric mining drills) so you can always grab drills for new Iron, Copper, Coal, or Stone outposts.'
  );

  // --- Assemble Belt Lines ---
  // 1. Scalable Iron Ore Belt (Mining Array -> Off-Patch Smelting Array) & Counter-Flow Iron Plate Belt (-> Hub Intake (15, 0))
  const fullIronOreBelt: GridCoord[] =
    chosenIronMiningArr && chosenIronOreRoute
      ? concatBeltPaths(chosenIronMiningArr.oreBelt, chosenIronOreRoute.path)
      : [];
  const ironOreBeltTunnels: PlannedTunnelPair[] = chosenIronOreRoute?.tunnels ?? [];

  const ironSmelterPlateSpine: GridCoord[] = chosenAdoptedIronArr
    ? chosenAdoptedIronArr.plateBelt
    : chosenIronSmelterArr!.plateBelt;
  const ironSmelterSpineTunnels: PlannedTunnelPair[] = chosenAdoptedIronArr
    ? []
    : chosenIronSmelterArr!.plateBeltTunnels;
  const ironSmelterSpineDir: CapytorioDirection = chosenAdoptedIronArr
    ? chosenAdoptedIronArr.beltDir
    : chosenIronSmelterArr!.plateDir;
  const fullIronPlateBelt = concatBeltPaths(ironSmelterPlateSpine, chosenIronRoute.path);
  const fullIronPlateTunnels: PlannedTunnelPair[] = [
    ...ironSmelterSpineTunnels,
    ...chosenIronRoute.tunnels,
  ];
  const ironIntakeFinalDir = transformHubDir(2, symA.rot, symA.mirrorX);

  let ironSmelterInsBuild: PlannedMachineBuild | null = null;
  let ironSmelterChestBuild: PlannedMachineBuild | null = null;
  let smelterSpineBelt: GridCoord[] = [];
  let smelterSpineTunnels: PlannedTunnelPair[] = [];
  let smelterSpineFinalDir: CapytorioDirection = ironSmelterSpineDir;
  let ironToHubBelt: GridCoord[] = fullIronPlateBelt;
  let ironToHubTunnels: PlannedTunnelPair[] = fullIronPlateTunnels;

  if (chosenIronSmelterArr?.bufferInserter && chosenIronSmelterArr?.bufferChest) {
    ironSmelterInsBuild = chosenIronSmelterArr.bufferInserter;
    ironSmelterChestBuild = chosenIronSmelterArr.bufferChest;
    smelterSpineBelt = chosenIronSmelterArr.plateBelt;
    smelterSpineTunnels = chosenIronSmelterArr.plateBeltTunnels;
    ironToHubBelt = chosenIronRoute.path;
    ironToHubTunnels = chosenIronRoute.tunnels;
    if (chosenIronRoute.path.length >= 2) {
      const a0 = chosenIronRoute.path[0];
      const a1 = chosenIronRoute.path[1];
      const dx = a1.gx - a0.gx;
      const dz = a1.gz - a0.gz;
      if (Math.abs(dx) + Math.abs(dz) === 1) {
        smelterSpineFinalDir = dx > 0 ? 1 : dx < 0 ? 3 : dz > 0 ? 2 : 0;
      }
    }
  } else {
    // Fallback side-tap for adopted pre-existing player direct-insertion Iron smelters
    const ironSmelterPickup = findIronSmelterPickupChestSite(
      engine,
      fullIronPlateBelt,
      fullIronPlateTunnels,
      allReserved,
      ironSmelterPlateSpine.length
    );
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
      smelterSpineTunnels = fullIronPlateTunnels.filter(
        (t) => spineKeys.has(tileKey(t.entry.gx, t.entry.gz)) && spineKeys.has(tileKey(t.exit.gx, t.exit.gz))
      );
      ironToHubTunnels = fullIronPlateTunnels.filter(
        (t) => !(spineKeys.has(tileKey(t.entry.gx, t.entry.gz)) && spineKeys.has(tileKey(t.exit.gx, t.exit.gz)))
      );
    }
  }

  // 2. Extendable Gear Line Input Belt directly off Splitter right-out (15, 2) -> (1, 2) (open at lx=0 for infinite extension!)
  const gearInputBeltPoints: Array<[number, number]> = [];
  for (let x = 15; x >= 1; x--) gearInputBeltPoints.push([x, 2]);
  const gearInputBelt = buildStraightTransformedBelt(symA, gearInputBeltPoints);
  const gearInputFinalDir = transformHubDir(3, symA.rot, symA.mirrorX);

  // 3. Extendable Gear Line Output Belt (1, 8) -> (10, 8) into 50/50 Gear Bus Splitter at (11, 7..8).
  //    Splitter South output (12, 8) -> (13, 8) feeds Transport belt assembler (Unified) or Block B gear bus (Split);
  //    Splitter North output (12, 7) feeds Iron gear wheel Iron chest (14, 7).
  const gearOutputPts: Array<[number, number]> = [];
  for (let x = 1; x <= 10; x++) gearOutputPts.push([x, 8]);
  const gearOutputBelt = buildStraightTransformedBelt(symA, gearOutputPts);
  const gearOutputFinalDir = transformHubDir(1, symA.rot, symA.mirrorX);
  let gearSplitBranchBelt: GridCoord[] | null = null;
  let gearSplitBranchTunnels: PlannedTunnelPair[] = [];
  let gearSplitBranchFinalDir = transformHubDir(2, symB.rot, symB.mirrorX);
  if (isSplitHub && chosenSplitGearLink) {
    const blockBGearBus = buildStraightTransformedBelt(symB, [
      [8, 0],
      [9, 0],
      [10, 0],
      [11, 0],
      [12, 0],
      [13, 0],
    ]);
    gearSplitBranchBelt = concatBeltPaths(chosenSplitGearLink.path, blockBGearBus);
    gearSplitBranchTunnels = chosenSplitGearLink.tunnels;
    gearSplitBranchFinalDir = transformHubDir(2, symB.rot, symB.mirrorX);
  }

  // 4. Main Iron Plate Bus: (16, 2) -> (16, 14) -> (3, 14) (or Block A -> link -> Block B)
  let mainIronBusPath: GridCoord[];
  let mainIronBusTunnels: PlannedTunnelPair[] = [];
  const mainIronBusFinalDir = transformHubDir(3, symB.rot, symB.mirrorX);
  if (!isSplitHub) {
    const pts: Array<[number, number]> = [];
    for (let z = 2; z <= 14; z++) pts.push([16, z]);
    for (let x = 15; x >= 3; x--) pts.push([x, 14]);
    mainIronBusPath = buildStraightTransformedBelt(symA, pts);
  } else {
    const legA: Array<[number, number]> = [];
    for (let z = 2; z <= 8; z++) legA.push([16, z]);
    const legB: Array<[number, number]> = [];
    for (let x = 16; x >= 5; x--) legB.push([x, 6]);
    mainIronBusPath = concatBeltPaths(
      concatBeltPaths(buildStraightTransformedBelt(symA, legA), chosenSplitIronLink!.path),
      buildStraightTransformedBelt(symB, legB)
    );
    mainIronBusTunnels = chosenSplitIronLink!.tunnels;
  }

  // 5. Scalable Copper Ore Belt (Mining Array -> Off-Patch Smelting Array) & Counter-Flow Copper Plate Belt (-> Hub Mall Intake)
  const fullCopperOreBelt: GridCoord[] =
    chosenCopperMiningArr && chosenCopperOreRoute
      ? concatBeltPaths(chosenCopperMiningArr.oreBelt, chosenCopperOreRoute.path)
      : [];
  const copperOreBeltTunnels: PlannedTunnelPair[] = chosenCopperOreRoute?.tunnels ?? [];

  const copperSmelterPlateSpine: GridCoord[] = chosenAdoptedCopperArr
    ? chosenAdoptedCopperArr.plateBelt
    : chosenCopperSmelterArr!.plateBelt;
  const copperSmelterSpineTunnels: PlannedTunnelPair[] = chosenAdoptedCopperArr
    ? []
    : chosenCopperSmelterArr!.plateBeltTunnels;
  let copperSmelterSpineFinalDir: CapytorioDirection = chosenAdoptedCopperArr
    ? chosenAdoptedCopperArr.beltDir
    : chosenCopperSmelterArr!.plateDir;
  if (chosenCopperSmelterArr && chosenCopperRoute.path.length >= 2) {
    const c0 = chosenCopperRoute.path[0];
    const c1 = chosenCopperRoute.path[1];
    const dx = c1.gx - c0.gx;
    const dz = c1.gz - c0.gz;
    if (Math.abs(dx) + Math.abs(dz) === 1) {
      copperSmelterSpineFinalDir = dx > 0 ? 1 : dx < 0 ? 3 : dz > 0 ? 2 : 0;
    }
  }
  const copperToHubBelt = concatBeltPaths(chosenCopperRoute.path, copperIntakeInternalBelt);
  const copperToHubTunnels: PlannedTunnelPair[] = chosenCopperRoute.tunnels;
  const fullCopperPlateBelt = concatBeltPaths(copperSmelterPlateSpine, copperToHubBelt);
  const fullCopperPlateTunnels: PlannedTunnelPair[] = [
    ...copperSmelterSpineTunnels,
    ...chosenCopperRoute.tunnels,
  ];
  const copperFinalDir = transformHubDir(copperUsesInlineSmelterChest ? 1 : 0, symB.rot, symB.mirrorX);

  // Fallback Hub Iron plate Iron chest ONLY if adopted Iron belt was completely walled-in with zero side-tap
  const fallbackHubIronInsBuild = transformHubMachine(
    symA,
    'inserter',
    14,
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
    14,
    0,
    0,
    'Placing Iron plate Iron chest',
    undefined,
    5,
    'Capping this Iron chest to 5 slots saves plates for hand-crafting while keeping the main bus moving.'
  );
  const canonicalIronInsBuild = ironSmelterInsBuild ?? fallbackHubIronInsBuild;
  const canonicalIronChestBuild = ironSmelterChestBuild ?? fallbackHubIronChestBuild;

  const canonicalCopperInsBuild =
    chosenCopperSmelterArr?.bufferInserter ?? copperChestInsBuild;
  const canonicalCopperChestBuild =
    chosenCopperSmelterArr?.bufferChest ?? copperSupplyChestBuild;

  // --- Upstream repair manifests for Runner empty-chest self-repair ---
  // Last two entries are ALWAYS the canonical plate chest's Inserter and Iron chest!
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
  if (chosenAdoptedCopperArr) {
    for (let i = 0; i < chosenAdoptedCopperArr.pairs.length; i++) {
      const p = chosenAdoptedCopperArr.pairs[i];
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
  } else if (chosenCopperMiningArr && chosenCopperSmelterArr) {
    for (let i = 0; i < chosenCopperMiningArr.drills.length; i++) {
      const d = chosenCopperMiningArr.drills[i];
      upstreamCopperBuilds.push({
        kind: 'place_machine',
        label: `Copper Electric mining drill #${i + 1}`,
        machineType: 'drill',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
        gx: d.gx,
        gz: d.gz,
        dir: d.dir,
      });
    }
    if (chosenCopperSmelterArr.splitter) {
      upstreamCopperBuilds.push(chosenCopperSmelterArr.splitter);
    }
    for (let i = 0; i < chosenCopperSmelterArr.furnaces.length; i++) {
      upstreamCopperBuilds.push(
        chosenCopperSmelterArr.inputInserters[i],
        chosenCopperSmelterArr.furnaces[i],
        chosenCopperSmelterArr.outputInserters[i]
      );
    }
  }
  upstreamCopperBuilds.push(canonicalCopperInsBuild, canonicalCopperChestBuild);

  const coalOutpostBuilds: PlannedMachineBuild[] = [];

  // --- Patch metadata ---
  const firstFeDrill = chosenAdoptedIronArr
    ? chosenAdoptedIronArr.pairs.length > 0
      ? {
          gx: chosenAdoptedIronArr.pairs[0].drillGx,
          gz: chosenAdoptedIronArr.pairs[0].drillGz,
          dir: chosenAdoptedIronArr.pairs[0].dir,
          ejectTile: chosenAdoptedIronArr.pairs[0].ejectTile,
        }
      : chosenAdoptedIronArr.existingMining && chosenAdoptedIronArr.existingMining.drills.length > 0
        ? chosenAdoptedIronArr.existingMining.drills[0]
        : {
            gx: chosenAdoptedIronArr.exitTile.gx,
            gz: chosenAdoptedIronArr.exitTile.gz,
            dir: chosenAdoptedIronArr.beltDir,
            ejectTile: chosenAdoptedIronArr.exitTile,
          }
    : chosenIronMiningArr!.drills[0];
  const firstCuDrill = chosenAdoptedCopperArr
    ? chosenAdoptedCopperArr.pairs.length > 0
      ? {
          gx: chosenAdoptedCopperArr.pairs[0].drillGx,
          gz: chosenAdoptedCopperArr.pairs[0].drillGz,
          dir: chosenAdoptedCopperArr.pairs[0].dir,
          ejectTile: chosenAdoptedCopperArr.pairs[0].ejectTile,
        }
      : chosenAdoptedCopperArr.existingMining && chosenAdoptedCopperArr.existingMining.drills.length > 0
        ? chosenAdoptedCopperArr.existingMining.drills[0]
        : {
            gx: chosenAdoptedCopperArr.exitTile.gx,
            gz: chosenAdoptedCopperArr.exitTile.gz,
            dir: chosenAdoptedCopperArr.beltDir,
            ejectTile: chosenAdoptedCopperArr.exitTile,
          }
    : chosenCopperMiningArr!.drills[0];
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
      drillGx: firstCuDrill.gx,
      drillGz: firstCuDrill.gz,
      drillDir: firstCuDrill.dir,
      ejectTile: firstCuDrill.ejectTile,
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
    copperPlate: { gx: canonicalCopperChestBuild.gx, gz: canonicalCopperChestBuild.gz },
  };
  const outputChests = {
    ironGear: { gx: gearSupplyChestBuild.gx, gz: gearSupplyChestBuild.gz },
    transportBelt: { gx: beltChestBuild.gx, gz: beltChestBuild.gz },
    inserter: { gx: inserterChestBuild.gx, gz: inserterChestBuild.gz },
    stoneBrick: { gx: stoneBootstrapOutpost.brickChest.gx, gz: stoneBootstrapOutpost.brickChest.gz },
    ...(!isSplitHub
      ? {
          assemblingMachine1: { gx: asm1ChestBuild.gx, gz: asm1ChestBuild.gz },
          electricMiningDrill: { gx: drillChestBuild.gx, gz: drillChestBuild.gz },
        }
      : {}),
  };
  const assemblerTiles = {
    ironGear: [
      { gx: gearCol1Asm.gx, gz: gearCol1Asm.gz },
      { gx: gearCol2Asm.gx, gz: gearCol2Asm.gz },
      { gx: gearCol3Asm.gx, gz: gearCol3Asm.gz },
    ],
    transportBelt: { gx: beltAsmBuild.gx, gz: beltAsmBuild.gz },
    inserter: { gx: inserterAsmBuild.gx, gz: inserterAsmBuild.gz },
    ...(!isSplitHub
      ? {
          assemblingMachine1: { gx: asm1MallAsm.gx, gz: asm1MallAsm.gz },
          electricMiningDrill: { gx: drillMallAsm.gx, gz: drillMallAsm.gz },
        }
      : {}),
  };

  const standAnchor = mallPt(7, isSplitHub ? 14 : 19);
  const standTile = findDryStandTileNear(
    engine,
    allReserved,
    standAnchor.gx + CAPYTORIO_DIR_DX[transformHubDir(2, symB.rot, symB.mirrorX)] * 3,
    standAnchor.gz + CAPYTORIO_DIR_DZ[transformHubDir(2, symB.rot, symB.mirrorX)] * 3
  );

  // --- Phase 1: Unified Stone Mining, Raw Stone Chest & Stone brick Smelter (Scoped Tutorial Free Build Mode) ---
  const phase1Actions: StarterTutorialAction[] = [];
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

  const emitPartialLineExpansion = (
    targetList: StarterTutorialAction[],
    resource: 'iron_ore' | 'copper_ore',
    adoptedArr: DirectSmelterArrayCandidate
  ): void => {
    const isIron = resource === 'iron_ore';
    const resName = isIron ? 'Iron' : 'Copper';
    const oreName = isIron ? 'Iron ore' : 'Copper ore';
    let expandedAny = false;
    if (adoptedArr.existingMining) {
      const mExp = planMiningLineExpansion(engine, adoptedArr.existingMining, allReserved);
      if (mExp.newDrills.length > 0) {
        expandedAny = true;
        for (let i = 0; i < mExp.newDrills.length; i++) {
          const d = mExp.newDrills[i];
          reserveRect(allReserved, d.gx, d.gz, 3, 3);
          targetList.push({
            kind: 'place_machine',
            label: `Expanding ${resName} mining line · Electric mining drill #${adoptedArr.existingMining.drills.length + i + 1}`,
            thought: `Adding another ${resName} drill onto the open tail of your existing mining column boosts ${oreName} supply without rebuilding.`,
            machineType: 'drill',
            toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
            gx: d.gx,
            gz: d.gz,
            dir: d.dir,
          });
        }
        if (mExp.extensionBelt.length >= 2) {
          for (let i = 0; i < mExp.extensionBelt.length; i++) {
            allReserved.add(tileKey(mExp.extensionBelt[i].gx, mExp.extensionBelt[i].gz));
          }
          targetList.push({
            kind: 'drag_belt_line',
            label: `Extending ${oreName} center mining belt`,
            path: mExp.extensionBelt,
            finalDirOverride: mExp.beltDir,
          });
        }
      }
    }
    if (adoptedArr.existingSmelting) {
      const sExp = planSmeltingLineExpansion(engine, adoptedArr.existingSmelting, allReserved);
      if (sExp.furnaces.length > 0) {
        expandedAny = true;
        for (let bi = 0; bi < sExp.oreBelts.length; bi++) {
          const ob = sExp.oreBelts[bi];
          for (let k = 0; k < ob.path.length; k++) {
            allReserved.add(tileKey(ob.path[k].gx, ob.path[k].gz));
          }
          targetList.push({
            kind: 'drag_belt_line',
            label: ob.label,
            thought: ob.thought,
            path: ob.path,
            finalDirOverride: ob.finalDir,
          });
        }
        for (let fi = 0; fi < sExp.furnaces.length; fi++) {
          const inp = sExp.inputInserters[fi];
          const furn = sExp.furnaces[fi];
          const out = sExp.outputInserters[fi];
          allReserved.add(tileKey(inp.gx, inp.gz));
          reserveRect(allReserved, furn.gx, furn.gz, 3, 3);
          allReserved.add(tileKey(out.gx, out.gz));
          targetList.push(inp, furn, out);
        }
        if (sExp.plateBeltExtension.length >= 2) {
          for (let i = 0; i < sExp.plateBeltExtension.length; i++) {
            allReserved.add(tileKey(sExp.plateBeltExtension[i].gx, sExp.plateBeltExtension[i].gz));
          }
          targetList.push({
            kind: 'drag_belt_line',
            label: `Extending counter-flow ${resName} plate center belt`,
            path: sExp.plateBeltExtension,
            finalDirOverride: sExp.plateDir,
          });
        }
      }
    }
    if (!expandedAny && adoptedArr.existingSmelting) {
      targetList.push({
        kind: 'adopt_existing',
        label: `Adopting your existing ${resName} smelting line (${adoptedArr.existingSmelting.furnaces.length} furnaces)`,
        thought: `Your existing off-patch ${resName} smelting array is already running cleanly, so we wire straight from its exit to the new Starter Hub.`,
        targetTile: adoptedArr.existingSmelting.furnaces[0],
      });
    }
  };

  // --- Phase 2: Expandable On-Patch Iron Mining Columns -> Off-Patch Counter-Flow Iron Smelting Array ---
  const phase2Actions: StarterTutorialAction[] = [];
  if (chosenAdoptedIronArr) {
    if (chosenAdoptedIronArr.existingSmelting) {
      emitPartialLineExpansion(phase2Actions, 'iron_ore', chosenAdoptedIronArr);
    } else {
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
            ? 'First, we place Electric mining drills on the Iron ore patch—and keep Electric furnaces OFF the ore! Leaving the patch clear lets you extend this column across the entire ore patch later.'
            : di === 1
              ? 'Facing drill #2 across a 1-tile center belt fills both lanes of our Iron ore belt while packing drills tightly with zero wasted ore.'
              : `Repeating drill #${num} every 3 tiles along the shared center belt leaves the far end wide open to keep adding drill pairs whenever you want more ore.`,
        machineType: 'drill',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
        gx: d.gx,
        gz: d.gz,
        dir: d.dir,
      });
    }
    if (chosenIronMiningArr.auxBelts) {
      for (let abi = 0; abi < chosenIronMiningArr.auxBelts.length; abi++) {
        const ab = chosenIronMiningArr.auxBelts[abi];
        phase2Actions.push({
          kind: 'drag_belt_line',
          label: `Merging parallel Iron mining column #${abi + 2} onto main Iron ore belt`,
          thought:
            'Side-loading parallel opposing drill columns onto the main ore spine fills both lanes to a full yellow belt without wasting patch space.',
          path: ab.path,
          finalDirOverride: ab.finalDir,
        });
      }
    }
    phase2Actions.push({
      kind: 'drag_belt_line',
      label: 'Dragging Iron ore belt to off-patch smelting array',
      thought:
        'One straight center belt gathers Iron ore from both drill columns and feeds directly into the outer edge of our off-patch smelting Splitter.',
      path: fullIronOreBelt,
      tunnels: ironOreBeltTunnels.length > 0 ? ironOreBeltTunnels : undefined,
      finalDirOverride: chosenIronSmelterArr.intakeDir,
    });

    // 2b. Separate off-patch expandable counter-flow Electric smelting column
    if (chosenIronSmelterArr.splitter) {
      phase2Actions.push(chosenIronSmelterArr.splitter);
    }
    const ironCp = chosenIronSmelterArr.copyPasteBuild;
    if (ironCp && ironSmelterInsBuild && ironSmelterChestBuild && smelterSpineBelt.length > 0) {
      for (let bi = 0; bi < ironCp.firstModuleOreBelts.length; bi++) {
        const ob = ironCp.firstModuleOreBelts[bi];
        phase2Actions.push({
          kind: 'drag_belt_line',
          label: ob.label,
          thought: ob.thought,
          path: ob.path,
          finalDirOverride: ob.finalDir,
        });
      }
      for (let fi = 0; fi < Math.min(4, chosenIronSmelterArr.furnaces.length); fi++) {
        phase2Actions.push(
          chosenIronSmelterArr.inputInserters[fi],
          chosenIronSmelterArr.furnaces[fi],
          chosenIronSmelterArr.outputInserters[fi]
        );
      }
      for (let pi = 0; pi < ironCp.firstModulePoles.length; pi++) {
        phase2Actions.push(ironCp.firstModulePoles[pi]);
      }
      phase2Actions.push(
        {
          kind: 'drag_belt_line',
          label: 'Laying counter-flow Iron plate output belt (starter 4-furnace block)',
          thought:
            'Running the shared center Iron plate belt BACK toward the top and jumping under the outer ore belt with an Underground belt completes our repeatable 4-furnace module—leaving the bottom end 100% open to Copy & Paste!',
          path: ironCp.firstModulePlateBelt,
          tunnels: smelterSpineTunnels.length > 0 ? smelterSpineTunnels : undefined,
          finalDirOverride: smelterSpineFinalDir,
        },
        ironSmelterInsBuild,
        ironSmelterChestBuild,
        ironCp.copyPasteAction
      );
      for (let bi = 0; bi < ironCp.trailingOreBelts.length; bi++) {
        const ob = ironCp.trailingOreBelts[bi];
        phase2Actions.push({
          kind: 'drag_belt_line',
          label: ob.label,
          thought: ob.thought,
          path: ob.path,
          finalDirOverride: ob.finalDir,
        });
      }
      for (let ti = 0; ti < ironCp.trailingFurnaceIndices.length; ti++) {
        const fi = ironCp.trailingFurnaceIndices[ti];
        phase2Actions.push(
          chosenIronSmelterArr.inputInserters[fi],
          chosenIronSmelterArr.furnaces[fi],
          chosenIronSmelterArr.outputInserters[fi]
        );
      }
      if (ironCp.trailingPlateBelt.length > 0) {
        phase2Actions.push({
          kind: 'drag_belt_line',
          label: 'Extending center Iron plate belt for final furnace pair',
          thought: 'Connecting the final matched Iron furnace pair into the center counter-flow plate belt.',
          path: ironCp.trailingPlateBelt,
          finalDirOverride: ((chosenIronSmelterArr.flowDir + 2) & 3) as CapytorioDirection,
        });
      }
    } else {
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
  }
  const ironUsedCopyPaste = Boolean(
    chosenIronSmelterArr?.copyPasteBuild &&
      ironSmelterInsBuild &&
      ironSmelterChestBuild &&
      smelterSpineBelt.length > 0
  );
  if (ironUsedCopyPaste) {
    phase2Actions.push(
      {
        kind: 'drag_belt_line',
        label: 'Dragging Iron plate output belt to Starter Hub',
        thought:
          'This main Iron plate bus carries smelted plates from our smelting array exit straight into the Starter Hub Splitter, using Underground belts if anything stands in the way.',
        path: ironToHubBelt,
        tunnels: ironToHubTunnels.length > 0 ? ironToHubTunnels : undefined,
        finalDirOverride: ironIntakeFinalDir,
      },
      ironSplitterBuild
    );
  } else if (ironSmelterInsBuild && ironSmelterChestBuild && smelterSpineBelt.length > 0) {
    phase2Actions.push(
      {
        kind: 'drag_belt_line',
        label: 'Laying counter-flow Iron plate output belt',
        thought:
          chosenIronSmelterArr?.layout === 'double_row'
            ? 'Running the shared center Iron plate belt BACK toward the top and jumping under the outer ore belt with an Underground belt keeps the bottom end 100% open to stamp more furnaces anytime!'
            : 'Running the Iron plate output belt back out the top keeps the far end of our smelting row completely open for future furnaces.',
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
          'This main Iron plate bus carries smelted plates from our smelting array exit straight into the Starter Hub Splitter, using Underground belts if anything stands in the way.',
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
        tunnels: fullIronPlateTunnels.length > 0 ? fullIronPlateTunnels : undefined,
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

  // --- Phase 3: Expandable On-Patch Copper Mining Columns -> Off-Patch Counter-Flow Copper Smelting Array ---
  const phase3Actions: StarterTutorialAction[] = [];
  if (chosenAdoptedCopperArr) {
    if (chosenAdoptedCopperArr.existingSmelting) {
      emitPartialLineExpansion(phase3Actions, 'copper_ore', chosenAdoptedCopperArr);
    } else {
      for (let pi = 0; pi < chosenAdoptedCopperArr.pairs.length; pi++) {
        const p = chosenAdoptedCopperArr.pairs[pi];
        phase3Actions.push({
          kind: 'adopt_existing',
          label: `Adopting your existing Copper direct smelter #${pi + 1}`,
          thought:
            'Reusing your existing Copper smelter keeps your layout intact while feeding our upcoming Electronic circuit line.',
          targetTile: { gx: p.furnaceGx, gz: p.furnaceGz },
        });
      }
    }
    phase3Actions.push(
      {
        kind: 'drag_belt_line',
        label: 'Dragging Copper plate belt to Starter Hub',
        thought:
          'Bringing Copper plates directly to the Mall entrance lets us craft Copper cables and Electronic circuits right next to the Main Iron bus.',
        path: fullCopperPlateBelt,
        tunnels: fullCopperPlateTunnels.length > 0 ? fullCopperPlateTunnels : undefined,
        finalDirOverride: copperFinalDir,
      },
      copperChestInsBuild,
      copperSupplyChestBuild
    );
  } else if (chosenCopperMiningArr && chosenCopperSmelterArr && chosenCopperOreRoute) {
    for (let di = 0; di < chosenCopperMiningArr.drills.length; di++) {
      const d = chosenCopperMiningArr.drills[di];
      const num = di + 1;
      phase3Actions.push({
        kind: 'place_machine',
        label: `Placing Copper Electric mining drill #${num} (scalable mining row)`,
        thought:
          di === 0
            ? 'Just like Iron, we place Copper drills facing a shared center belt on the ore patch and keep furnaces off the ore so you can easily add more drills later.'
            : 'Facing Copper drill #2 across the shared center ore belt fills both lanes cleanly and leaves the far end open for expansion.',
        machineType: 'drill',
        toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.drill,
        gx: d.gx,
        gz: d.gz,
        dir: d.dir,
      });
    }
    if (chosenCopperMiningArr.auxBelts) {
      for (let abi = 0; abi < chosenCopperMiningArr.auxBelts.length; abi++) {
        const ab = chosenCopperMiningArr.auxBelts[abi];
        phase3Actions.push({
          kind: 'drag_belt_line',
          label: `Merging parallel Copper mining column #${abi + 2} onto main Copper ore belt`,
          thought:
            'Side-loading parallel Copper drill columns onto the main ore spine saturates a full yellow Copper belt cleanly.',
          path: ab.path,
          finalDirOverride: ab.finalDir,
        });
      }
    }
    phase3Actions.push({
      kind: 'drag_belt_line',
      label: 'Dragging Copper ore belt to off-patch smelting array',
      thought:
        'Carries raw Copper ore cleanly off the ore patch straight into our expandable off-patch Copper smelting Splitter.',
      path: fullCopperOreBelt,
      tunnels: copperOreBeltTunnels.length > 0 ? copperOreBeltTunnels : undefined,
      finalDirOverride: chosenCopperSmelterArr.intakeDir,
    });
    if (chosenCopperSmelterArr.splitter) {
      phase3Actions.push(chosenCopperSmelterArr.splitter);
    }
    const copperCp = chosenCopperSmelterArr.copyPasteBuild;
    if (copperCp) {
      for (let bi = 0; bi < copperCp.firstModuleOreBelts.length; bi++) {
        const ob = copperCp.firstModuleOreBelts[bi];
        phase3Actions.push({
          kind: 'drag_belt_line',
          label: ob.label,
          thought: ob.thought,
          path: ob.path,
          finalDirOverride: ob.finalDir,
        });
      }
      for (let fi = 0; fi < Math.min(4, chosenCopperSmelterArr.furnaces.length); fi++) {
        phase3Actions.push(
          chosenCopperSmelterArr.inputInserters[fi],
          chosenCopperSmelterArr.furnaces[fi],
          chosenCopperSmelterArr.outputInserters[fi]
        );
      }
      for (let pi = 0; pi < copperCp.firstModulePoles.length; pi++) {
        phase3Actions.push(copperCp.firstModulePoles[pi]);
      }
      phase3Actions.push({
        kind: 'drag_belt_line',
        label: 'Laying counter-flow Copper plate output belt (starter 4-furnace block)',
        thought:
          'Completing the counter-flow Copper plate output belt on our first 4-furnace block so Copy (Ctrl+C) & Paste (Ctrl+V) can stamp the rest of the column in seconds!',
        path: copperCp.firstModulePlateBelt,
        tunnels: copperSmelterSpineTunnels.length > 0 ? copperSmelterSpineTunnels : undefined,
        finalDirOverride: copperSmelterSpineFinalDir,
      });
      if (chosenCopperSmelterArr.bufferInserter && chosenCopperSmelterArr.bufferChest) {
        phase3Actions.push(
          chosenCopperSmelterArr.bufferInserter,
          chosenCopperSmelterArr.bufferChest
        );
      }
      phase3Actions.push(copperCp.copyPasteAction);
      for (let bi = 0; bi < copperCp.trailingOreBelts.length; bi++) {
        const ob = copperCp.trailingOreBelts[bi];
        phase3Actions.push({
          kind: 'drag_belt_line',
          label: ob.label,
          thought: ob.thought,
          path: ob.path,
          finalDirOverride: ob.finalDir,
        });
      }
      for (let ti = 0; ti < copperCp.trailingFurnaceIndices.length; ti++) {
        const fi = copperCp.trailingFurnaceIndices[ti];
        phase3Actions.push(
          chosenCopperSmelterArr.inputInserters[fi],
          chosenCopperSmelterArr.furnaces[fi],
          chosenCopperSmelterArr.outputInserters[fi]
        );
      }
      if (copperCp.trailingPlateBelt.length > 0) {
        phase3Actions.push({
          kind: 'drag_belt_line',
          label: 'Extending center Copper plate belt for final furnace pair',
          thought: 'Connecting the final matched Copper furnace pair into the center counter-flow plate belt.',
          path: copperCp.trailingPlateBelt,
          finalDirOverride: ((chosenCopperSmelterArr.flowDir + 2) & 3) as CapytorioDirection,
        });
      }
    } else {
      for (let bi = 0; bi < chosenCopperSmelterArr.oreBelts.length; bi++) {
        const ob = chosenCopperSmelterArr.oreBelts[bi];
        phase3Actions.push({
          kind: 'drag_belt_line',
          label: ob.label,
          thought: ob.thought,
          path: ob.path,
          finalDirOverride: ob.finalDir,
        });
      }
      for (let fi = 0; fi < chosenCopperSmelterArr.furnaces.length; fi++) {
        phase3Actions.push(
          chosenCopperSmelterArr.inputInserters[fi],
          chosenCopperSmelterArr.furnaces[fi],
          chosenCopperSmelterArr.outputInserters[fi]
        );
      }
      phase3Actions.push({
        kind: 'drag_belt_line',
        label: 'Laying counter-flow Copper plate output belt',
        thought:
          chosenCopperSmelterArr.layout === 'double_row'
            ? 'Using the same counter-flow layout on Copper sends plates back out the top via an Underground belt—so you can stamp extra Copper furnace rows downward anytime!'
            : 'Sending Copper plates back out the top of our smelting row leaves the bottom end wide open for expansion.',
        path: copperSmelterPlateSpine,
        tunnels: copperSmelterSpineTunnels.length > 0 ? copperSmelterSpineTunnels : undefined,
        finalDirOverride: copperSmelterSpineFinalDir,
      });
      if (chosenCopperSmelterArr.bufferInserter && chosenCopperSmelterArr.bufferChest) {
        phase3Actions.push(
          chosenCopperSmelterArr.bufferInserter,
          chosenCopperSmelterArr.bufferChest
        );
      }
    }
    phase3Actions.push({
      kind: 'drag_belt_line',
      label: 'Dragging Copper plate belt to Starter Hub',
      thought:
        'Routes freshly smelted Copper plates from our smelting array exit straight into the Starter Mall for Copper cables and Electronic circuits.',
      path: copperToHubBelt,
      tunnels: copperToHubTunnels.length > 0 ? copperToHubTunnels : undefined,
      finalDirOverride: copperFinalDir,
    });
    if (!copperUsesInlineSmelterChest) {
      phase3Actions.push(copperChestInsBuild, copperSupplyChestBuild);
    }
  }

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
      : [gearBeltBranchBuild, gearBeltBranchExtBuild]),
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
    beltOutInsBuild,
    beltChestBuild,
  ];

  // --- Phase 6: Automate Electronic circuits, Inserters, Assembling machine 1s & Electric mining drills ---
  const phase6Actions: StarterTutorialAction[] = [
    // Station 1: Copper cable (3 parallel direct inserters matching the 3:1 Cable-to-Circuit ratio)
    copperCableInsBuild,
    cableAsmBuild,
    cableToCircuitInsTop,
    cableToCircuitIns,
    ...(!isSplitHub || copperUsesInlineSmelterChest ? [cableToCircuitInsBot] : []),
    // Station 2: Electronic circuits
    ironToCircuitIns,
    circuitAsmBuild,
    // Station 3: Expansion Mall Gear + Circuit 2-lane bus (Unified Hub: Inserter sits FIRST at (8,15)!)
    ...(!isSplitHub
      ? [
          {
            kind: 'drag_belt_line' as const,
            label: 'Dragging Expansion Mall Gear & Circuit bus',
            thought:
              'A dedicated 2-lane belt carries Iron gears on one lane and Electronic circuits on the other so our Starter Mall automates base-expansion buildings cleanly without sharing lines with Science.',
            path: mallGearCircuitBus,
            finalDirOverride: mallGearCircuitBusFinalDir,
          },
          circuitToMallBusIns,
        ]
      : []),
    // Station 4: Inserters + output Inserter + Iron chest (first consumer on Row 15!)
    circuitToInsArm,
    gearToInsArm,
    ironToInsArm,
    inserterAsmBuild,
    inserterOutInsBuild,
    inserterChestBuild,
    ...(!isSplitHub
      ? [
          // Station 5: Dedicated Expansion Mall Gear assembler
          ironToMallGearIns,
          mallGearAsm,
          mallGearOutIns,
          // Station 6: Assembling machine 1
          ironToAsm1Ins,
          gearCircuitToAsm1Ins,
          asm1MallAsm,
          asm1OutIns,
          asm1ChestBuild,
          // Station 7: Electric mining drill
          ironToDrillIns,
          gearCircuitToDrillIns,
          drillMallAsm,
          drillOutIns,
          drillChestBuild,
        ]
      : []),
  ];

  // --- Automatic Outpost Power-Line Planning (Multi-tier poles wired to UFO Landing Pad hub) ---
  // Reserve ONLY actual placed machine footprints, belt/tunnel tiles, and standTile (not coarse Hub bounding boxes)
  // so poles fit cleanly beside arrays & inside the Starter Hub. Also keep a soft expansion-clearance set
  // beyond the open ends of mining and smelting arrays so poles sit neatly along the flanks instead of blocking expansion!
  const poleOccupiedKeys = new Set<string>();
  poleOccupiedKeys.add(tileKey(standTile.gx, standTile.gz));
  const reserveActionTiles = (actions: readonly StarterTutorialAction[]): void => {
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (a.kind === 'place_machine') {
        const fp = getCapytorioFootprint(a.machineType, a.toolId, a.dir);
        reserveRect(poleOccupiedKeys, a.gx, a.gz, fp.width, fp.height);
      } else if (a.kind === 'copy_paste_module') {
        for (let si = 0; si < a.stamps.length; si++) {
          const ms = a.stamps[si].machines;
          for (let mi = 0; mi < ms.length; mi++) {
            const m = ms[mi];
            const fp = getCapytorioFootprint(m.machineType, m.toolId, m.dir);
            reserveRect(poleOccupiedKeys, m.gx, m.gz, fp.width, fp.height);
          }
        }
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
    { list: phase2Actions, label: 'Iron mining & smelting' },
    { list: phase3Actions, label: 'Copper mining & smelting' },
    { list: phase4Actions, label: 'Gear line' },
    { list: phase5Actions, label: 'Belt mall' },
    { list: phase6Actions, label: 'Circuit & Inserter mall' },
  ];
  for (let i = 0; i < allPhaseActionLists.length; i++) {
    reserveActionTiles(allPhaseActionLists[i].list);
  }

  const poleOccupiedWithClearance = new Set<string>(poleOccupiedKeys);
  const addSoftClearance = (tiles: readonly GridCoord[] | undefined): void => {
    if (!tiles) return;
    for (let i = 0; i < tiles.length; i++) {
      poleOccupiedWithClearance.add(tileKey(tiles[i].gx, tiles[i].gz));
    }
  };
  addSoftClearance(chosenIronMiningArr?.expansionClearanceTiles);
  addSoftClearance(chosenIronSmelterArr?.expansionClearanceTiles);
  addSoftClearance(chosenCopperMiningArr?.expansionClearanceTiles);
  addSoftClearance(chosenCopperSmelterArr?.expansionClearanceTiles);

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
    reservePoleFootprint(poleOccupiedWithClearance, gx, gz, toolId);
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

  const canNodesWireLink = (a: PlannedPowerNode, b: PlannedPowerNode): boolean => {
    const reach = Math.min(a.wireReach, b.wireReach);
    const dx = a.cx - b.cx;
    const dz = a.cz - b.cz;
    return dx * dx + dz * dz <= reach * reach + 1e-6;
  };

  for (let pIdx = 0; pIdx < allPhaseActionLists.length; pIdx++) {
    const { list, label: phaseLabel } = allPhaseActionLists[pIdx];
    const electricBuildings: Array<{ gx: number; gz: number; w: number; h: number }> = [];
    const prePlannedPoles: PlannedPowerNode[] = [];
    const registerMachineForPower = (m: PlannedMachineBuild): void => {
      if (m.toolId && m.toolId in CAPYTORIO_ELECTRIC_POLE_SPECS) {
        const poleTool = m.toolId as TutorialElectricPoleId;
        if (Number.isFinite(poleBudget[poleTool])) {
          poleBudget[poleTool] = Math.max(0, poleBudget[poleTool] - 1);
        }
        prePlannedPoles.push(createPlannedPowerNode(m.gx, m.gz, poleTool));
        return;
      }
      if (!doesCapytorioMachineRequireElectricPower({ type: m.machineType, variantItemId: m.toolId })) {
        return;
      }
      const fp = getCapytorioFootprint(m.machineType, m.toolId, m.dir);
      electricBuildings.push({ gx: m.gx, gz: m.gz, w: fp.width, h: fp.height });
    };
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.kind === 'place_machine') {
        registerMachineForPower(a);
      } else if (a.kind === 'copy_paste_module') {
        for (let si = 0; si < a.stamps.length; si++) {
          const ms = a.stamps[si].machines;
          for (let mi = 0; mi < ms.length; mi++) {
            registerMachineForPower(ms[mi]);
          }
        }
      }
    }
    if (prePlannedPoles.length > 0) {
      const connected = new Uint8Array(prePlannedPoles.length);
      const propagatePrePlanned = (): void => {
        let progressed = true;
        while (progressed) {
          progressed = false;
          for (let i = 0; i < prePlannedPoles.length; i++) {
            if (connected[i]) continue;
            const p = prePlannedPoles[i];
            for (let j = 0; j < poweredNodes.length; j++) {
              if (canNodesWireLink(p, poweredNodes[j])) {
                connected[i] = 1;
                poweredNodes.push(p);
                progressed = true;
                break;
              }
            }
          }
        }
      };
      propagatePrePlanned();
      for (let bridgeGuard = 0; bridgeGuard < 8; bridgeGuard++) {
        let bestIdx = -1;
        let bestDistSq = Infinity;
        for (let i = 0; i < prePlannedPoles.length; i++) {
          if (connected[i]) continue;
          const p = prePlannedPoles[i];
          for (let j = 0; j < poweredNodes.length; j++) {
            const dx = p.cx - poweredNodes[j].cx;
            const dz = p.cz - poweredNodes[j].cz;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestIdx = i;
            }
          }
        }
        if (bestIdx < 0) break;
        const targetPole = prePlannedPoles[bestIdx];
        const bridge =
          planMultiTierPoleBridge(
            engine,
            poweredNodes,
            targetPole.cx,
            targetPole.cz,
            targetPole.wireReach,
            poleOccupiedWithClearance,
            poleBudget
          ) ??
          planMultiTierPoleBridge(
            engine,
            poweredNodes,
            targetPole.cx,
            targetPole.cz,
            targetPole.wireReach,
            poleOccupiedKeys,
            poleBudget
          );
        if (bridge === null) break;
        for (let bi = 0; bi < bridge.length; bi++) {
          const bp = bridge[bi];
          const poleName = formatTutorialPoleDisplayName(bp.toolId);
          addPlannedPole(
            list,
            bp.gx,
            bp.gz,
            bp.toolId,
            `Wiring ${poleName} to ${phaseLabel}`,
            `Placing a ${poleName} links the UFO Landing Pad grid straight into our tileable ${phaseLabel} power poles.`
          );
        }
        connected[bestIdx] = 1;
        poweredNodes.push(targetPole);
        propagatePrePlanned();
      }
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
      if (chosenAdoptedIronArr.existingMining) {
        for (let i = 0; i < chosenAdoptedIronArr.existingMining.drills.length; i++) {
          const d = chosenAdoptedIronArr.existingMining.drills[i];
          electricBuildings.push({ gx: d.gx, gz: d.gz, w: 3, h: 3 });
        }
      }
      if (chosenAdoptedIronArr.existingSmelting) {
        for (let i = 0; i < chosenAdoptedIronArr.existingSmelting.furnaces.length; i++) {
          const f = chosenAdoptedIronArr.existingSmelting.furnaces[i];
          electricBuildings.push({ gx: f.gx, gz: f.gz, w: 3, h: 3 });
        }
      }
    } else if (pIdx === 2 && chosenAdoptedCopperArr) {
      for (let i = 0; i < chosenAdoptedCopperArr.pairs.length; i++) {
        const p = chosenAdoptedCopperArr.pairs[i];
        if (!p.adopted) continue;
        electricBuildings.push({ gx: p.drillGx, gz: p.drillGz, w: 3, h: 3 });
        electricBuildings.push({
          gx: p.furnaceGx,
          gz: p.furnaceGz,
          w: p.furnaceWidth ?? 3,
          h: p.furnaceHeight ?? 3,
        });
      }
      if (chosenAdoptedCopperArr.existingMining) {
        for (let i = 0; i < chosenAdoptedCopperArr.existingMining.drills.length; i++) {
          const d = chosenAdoptedCopperArr.existingMining.drills[i];
          electricBuildings.push({ gx: d.gx, gz: d.gz, w: 3, h: 3 });
        }
      }
      if (chosenAdoptedCopperArr.existingSmelting) {
        for (let i = 0; i < chosenAdoptedCopperArr.existingSmelting.furnaces.length; i++) {
          const f = chosenAdoptedCopperArr.existingSmelting.furnaces[i];
          electricBuildings.push({ gx: f.gx, gz: f.gz, w: 3, h: 3 });
        }
      }
    }

    for (let guard = 0; guard < 24; guard++) {
      const uncovered = electricBuildings.filter((b) => !isMachineCoveredByNodes(b.gx, b.gz, b.w, b.h));
      if (uncovered.length === 0) break;

      // Prefer keeping poles out of open expansion corridors; fall back to hard occupancy if cramped
      const tryPickAndBridge = (
        occSet: Set<string>
      ): { bestPole: NonNullable<ReturnType<typeof pickBestCoveragePole>>; bridge: NonNullable<ReturnType<typeof planMultiTierPoleBridge>> } | null => {
        const bestPole = pickBestCoveragePole(engine, uncovered, poweredNodes, occSet, poleBudget);
        if (!bestPole) return null;

        const destCenter = getTutorialPoleCenter(bestPole.gx, bestPole.gz, bestPole.toolId);
        const destSpec = CAPYTORIO_ELECTRIC_POLE_SPECS[bestPole.toolId];
        const bridgeOccupied = new Set(occSet);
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
          occSet.add(tileKey(bestPole.gx, bestPole.gz));
          return null;
        }
        return { bestPole, bridge };
      };

      const picked =
        tryPickAndBridge(poleOccupiedWithClearance) ?? tryPickAndBridge(poleOccupiedKeys);
      if (!picked) {
        if (!pickBestCoveragePole(engine, uncovered, poweredNodes, poleOccupiedKeys, poleBudget)) {
          break;
        }
        continue;
      }

      const { bestPole, bridge } = picked;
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
        `Placing a ${coverPoleName} alongside these ${phaseLabel} machines blankets them inside its blue power supply area while keeping expansion ends clear.`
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
      title: 'Expandable Iron mining & smelting array',
      summary:
        'Goal: Build opposing Iron mining columns on the ore patch feeding straight into a separate off-patch smelting array whose center plate belt returns out the top via an Underground belt—leaving both ends 100% open to expand anytime.',
      actions: phase2Actions,
    },
    {
      id: 'copper_mining_and_smelting',
      title: 'Expandable Copper mining & smelting array',
      summary:
        'Goal: Repeat the same clean opposing-column mining and counter-flow off-patch smelting layout on Copper so both ores scale effortlessly while feeding the Starter Mall.',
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
      title: 'Starter Mall: Circuits, Inserters, Assemblers & Drills',
      summary:
        'Goal: Chain Copper cables -> Electronic circuits -> Inserters, then feed a shared Gear+Circuit bus into Assembling machine 1 and Electric mining drill stations so your Starter Mall supplies base-expansion buildings separately from Science.',
      actions: phase6Actions,
    },
    {
      id: 'verify_live_factory',
      title: 'Starter Factory Online',
      summary:
        'Goal: Step back, watch ore smelt and flow down the belts, and confirm Iron gear wheels, Transport belts, Inserters, Assembling machine 1s, Electric mining drills, and Stone bricks all reach their chests cleanly.',
      actions: [
        {
          kind: 'verify_output',
          label: 'Waiting for Starter Mall buildings (Belts, Inserters, Assemblers, Drills) & Gears to reach chests',
          thought:
            'Every machine is wired and running! Let us stand back and watch the Starter Mall stockpile base-expansion buildings cleanly away from our ore patches and smelting lines.',
          standTile,
          chestTiles: outputChests,
        },
      ],
    },
  ];

  const ironFurnaceTiles: GridCoord[] = chosenAdoptedIronArr
    ? chosenAdoptedIronArr.existingSmelting
      ? [...chosenAdoptedIronArr.existingSmelting.furnaces]
      : chosenAdoptedIronArr.pairs.map((p) => ({ gx: p.furnaceGx, gz: p.furnaceGz }))
    : chosenIronSmelterArr!.furnaces.map((f) => ({ gx: f.gx, gz: f.gz }));
  const copperFurnaceTiles: GridCoord[] = chosenAdoptedCopperArr
    ? chosenAdoptedCopperArr.existingSmelting
      ? [...chosenAdoptedCopperArr.existingSmelting.furnaces]
      : chosenAdoptedCopperArr.pairs.map((p) => ({ gx: p.furnaceGx, gz: p.furnaceGz }))
    : chosenCopperSmelterArr!.furnaces.map((f) => ({ gx: f.gx, gz: f.gz }));

  return {
    ok: true,
    plan: {
      patches,
      hubOrigin: { gx: symA.originGx, gz: symA.originGz },
      hubRotation: symA.rot,
      hubMirrored: symA.mirrorX,
      splitHub: isSplitHub,
      stoneBootstrapDrills: stoneBootstrapOutpost.drills,
      ironMiningDrills: chosenIronMiningArr
        ? chosenIronMiningArr.drills
        : (chosenAdoptedIronArr?.existingMining?.drills ?? []),
      ironOreBeltPath: fullIronOreBelt,
      ironOreBeltTunnels,
      ironSmelterArray: chosenIronSmelterArr,
      copperMiningDrills: chosenCopperMiningArr
        ? chosenCopperMiningArr.drills
        : (chosenAdoptedCopperArr?.existingMining?.drills ?? []),
      copperOreBeltPath: fullCopperOreBelt,
      copperOreBeltTunnels,
      copperSmelterArray: chosenCopperSmelterArr,
      ironSmelterPairs: chosenAdoptedIronArr ? chosenAdoptedIronArr.pairs : [],
      copperSmelterPairs: chosenAdoptedCopperArr ? chosenAdoptedCopperArr.pairs : [],
      ironFurnaceTiles,
      copperFurnaceTiles,
      copperFurnaceTile: copperFurnaceTiles[0],
      coalGeneratorTile,
      stoneFurnaceTile: stoneBootstrapOutpost.furnace,
      supplyChests,
      outputChests,
      assemblerTiles,
      ironBeltPath: fullIronPlateBelt,
      ironBeltTunnels: fullIronPlateTunnels,
      copperBeltPath: fullCopperPlateBelt,
      copperBeltTunnels: fullCopperPlateTunnels,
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
