// Pure Deterministic Spatial Primitives, Action Types & Coordinate Transforms
// Shared across all Capytorio autopilot tutorial planners and parametric blueprint stamps.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  RECIPE_BY_ID,
  getCapytorioFootprint,
  getCapytorioSmeltSpec,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import {
  scanCollinearTunnelParity,
  type TunnelParityScanResult,
} from '../sim/CapytorioBeltTopologyManager';
import {
  isCapytorioWaterTerrain,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
} from '../mapgen/CapytorioTerrainGen';
import type { TutorialElectricPoleId } from './CapytorioTutorialPowerRouter';

/**
 * Runs a tutorial placement or priming callback with `engine.freeBuildMode = true` scoped
 * strictly to that call, preserving the player's own survival/Free Build setting afterward.
 */
export function withTutorialFreeBuild<T>(engine: CapytorioFactoryEngine, fn: () => T): T {
  const prev = engine.freeBuildMode;
  engine.freeBuildMode = true;
  engine.tutorialFreeBuildDepth = (engine.tutorialFreeBuildDepth ?? 0) + 1;
  try {
    return fn();
  } finally {
    engine.tutorialFreeBuildDepth = Math.max(0, (engine.tutorialFreeBuildDepth ?? 1) - 1);
    engine.freeBuildMode = prev;
  }
}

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
  /** Optional Factorio-style chest slot cap applied when placing a chest */
  chestSlotLimit?: number;
  /** Optional Factorio 2.0+ inserter whitelist filters applied when placing an inserter */
  inserterFilters?: CapytorioItemId[];
  /** Optional Factorio splitter priority/filter configuration applied when placing a splitter */
  splitterConfig?: {
    inputPriority?: 'left' | 'none' | 'right';
    outputPriority?: 'left' | 'none' | 'right';
    filterItem?: CapytorioItemId | null;
  };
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

export interface PlannedCopyPasteStampTarget {
  label: string;
  thought?: string;
  /** World-tile translation offset from the copied source module anchor to the paste destination anchor */
  offsetGx: number;
  offsetGz: number;
  /** Running total count of main buildings after this stamp (e.g. 8, 12, 16) */
  totalBuildingCount: number;
  /** Exact planned buildings, belts, inserters, and poles placed by this paste stamp */
  machines: PlannedMachineBuild[];
}

export interface PlannedCopyPasteModule {
  kind: 'copy_paste_module';
  label: string;
  thought?: string;
  /** Inclusive world-tile rectangle enclosing the already-built first 4-building module (with belts, inserters & power poles) */
  sourceRect: { minGx: number; minGz: number; maxGx: number; maxGz: number };
  /** Ordered rapid Paste (Ctrl+V) stamps expanding the factory line (4 -> 8 -> 12 -> 16) */
  stamps: PlannedCopyPasteStampTarget[];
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

export interface PlannedSurveyNote {
  kind: 'survey_note';
  label: string;
  thought?: string;
  targetTile: GridCoord;
}

export type TutorialPaveTileId = 'landfill' | 'foundation' | 'ice_platform' | 'concrete';

export interface PlannedTilePave {
  kind: 'pave_tiles';
  label: string;
  thought?: string;
  tileId: TutorialPaveTileId;
  tiles: GridCoord[];
}

export interface TutorialLandfillOptions {
  /** Allow paving eligible water/marsh tiles when dry space or tunnels are constrained. */
  enabled: boolean;
  /** Surface tile overlay to lay (`'landfill'` on Capys World/Swamp, `'foundation'` on Lava/Zappy). */
  tileId?: TutorialPaveTileId;
  /** Water tiles that MUST remain unfilled (e.g., >= 2-tile apron around existing Offshore pumps). */
  protectedWaterTiles?: ReadonlySet<string>;
  /** Extra A* step cost per filled water tile so dry land and tunnels are strongly preferred first. */
  tileCost?: number;
  /** Maximum number of water tiles a single route or pad may fill. */
  maxTiles?: number;
}

const SOLID_ORE_FLUID_VENT_EXCLUSIONS: ReadonlySet<string> = new Set([
  'crude_oil',
  'sulfuric_acid',
  'lithium_brine',
  'fluorine',
]);

/**
 * Returns true when `(gx, gz)` contains a solid minable ore deposit (Iron, Copper, Coal, Stone,
 * Uranium, Tungsten, Calcite, Scrap, etc.) — excluding liquid/gas fluid vents extracted by pumpjacks.
 */
export function isSolidOreTile(gx: number, gz: number): boolean {
  const res = sampleCapytorioBaseResource(gx, gz);
  return Boolean(res && !SOLID_ORE_FLUID_VENT_EXCLUSIONS.has(res.resource));
}

/**
 * Computes the minimal whitelisted set of solid-ore tiles permitted for a mining module's
 * ore-output belt exiting from `start` off its own contiguous ore patch.
 * - If `start` is NOT on solid ore, returns an empty set (zero ore tiles permitted).
 * - If `start` IS on solid ore of resource `R`, finds the shortest straight cardinal exit ray
 *   out of patch `R` onto non-ore dry land (preferring `preferredDir` on ties) — plus a small
 *   same-patch BFS fallback only if drills/obstacles block all 4 straight rays — so ore exits
 *   straight off its own patch and NEVER crosses any foreign ore patch.
 */
export function computeAllowedOreExitTiles(
  start: GridCoord,
  preferredDir?: CapytorioDirection,
  maxSteps: number = 24,
  engine?: CapytorioFactoryEngine,
  blocked?: ReadonlySet<string>
): ReadonlySet<string> {
  const allowed = new Set<string>();
  const originRes = sampleCapytorioBaseResource(start.gx, start.gz);
  if (!originRes || SOLID_ORE_FLUID_VENT_EXCLUSIONS.has(originRes.resource)) {
    return allowed;
  }
  const targetResource = originRes.resource;
  allowed.add(tileKey(start.gx, start.gz));

  const dirDx = [0, 1, 0, -1];
  const dirDz = [-1, 0, 1, 0];
  const dirs: CapytorioDirection[] =
    preferredDir !== undefined
      ? [
          preferredDir,
          ((preferredDir + 1) & 3) as CapytorioDirection,
          ((preferredDir + 3) & 3) as CapytorioDirection,
          ((preferredDir + 2) & 3) as CapytorioDirection,
        ]
      : [0, 1, 2, 3];

  const isPassableExitStep = (gx: number, gz: number): boolean => {
    if (blocked && blocked.has(tileKey(gx, gz))) return false;
    if (engine && !engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) return false;
    return true;
  };

  // Verify a non-ore landing tile connects to open exterior land rather than an enclosed
  // ore-ringed "donut-hole" grass pocket (which would trap routeBeltWithTunnels with zero escape).
  const reachesOpenNonOreExterior = (exitGx: number, exitGz: number): boolean => {
    const extVisited = new Set<string>([tileKey(exitGx, exitGz)]);
    const extQueue: GridCoord[] = [{ gx: exitGx, gz: exitGz }];
    let extHead = 0;
    while (extHead < extQueue.length) {
      const cur = extQueue[extHead++];
      if (Math.abs(cur.gx - exitGx) + Math.abs(cur.gz - exitGz) >= 8 || extVisited.size >= 28) {
        return true;
      }
      for (let d = 0; d < 4; d++) {
        const nx = cur.gx + dirDx[d];
        const nz = cur.gz + dirDz[d];
        const nk = tileKey(nx, nz);
        if (extVisited.has(nk)) continue;
        if (!isPassableExitStep(nx, nz)) continue;
        const nr = sampleCapytorioBaseResource(nx, nz);
        if (nr && !SOLID_ORE_FLUID_VENT_EXCLUSIONS.has(nr.resource)) continue;
        extVisited.add(nk);
        extQueue.push({ gx: nx, gz: nz });
      }
    }
    return false;
  };

  let anyCleanRay = false;
  for (let di = 0; di < dirs.length; di++) {
    const d = dirs[di];
    const dx = dirDx[d];
    const dz = dirDz[d];
    const ray: GridCoord[] = [];
    let exitedCleanly = false;
    for (let step = 1; step <= maxSteps; step++) {
      const gx = start.gx + dx * step;
      const gz = start.gz + dz * step;
      if (!isPassableExitStep(gx, gz)) break;
      const r = sampleCapytorioBaseResource(gx, gz);
      if (!r || SOLID_ORE_FLUID_VENT_EXCLUSIONS.has(r.resource)) {
        if (reachesOpenNonOreExterior(gx, gz)) {
          exitedCleanly = true;
        }
        break;
      }
      if (r.resource !== targetResource) {
        // Never cross into a foreign ore patch!
        break;
      }
      ray.push({ gx, gz });
    }
    if (exitedCleanly) {
      anyCleanRay = true;
      for (let i = 0; i < ray.length; i++) {
        allowed.add(tileKey(ray[i].gx, ray[i].gz));
      }
    }
  }

  if (anyCleanRay) {
    return allowed;
  }

  // Fallback: shortest BFS strictly within `targetResource` to reach any clear open exterior edge tile
  interface BfsNode {
    gx: number;
    gz: number;
    dist: number;
    parent: BfsNode | null;
  }
  const visited = new Set<string>([tileKey(start.gx, start.gz)]);
  const queue: BfsNode[] = [{ gx: start.gx, gz: start.gz, dist: 0, parent: null }];
  let qHead = 0;
  let foundNode: BfsNode | null = null;
  let fallbackEnclosedNode: BfsNode | null = null;

  while (qHead < queue.length && qHead < 512) {
    const cur = queue[qHead++];
    if (cur.dist >= maxSteps) continue;
    for (let di = 0; di < dirs.length; di++) {
      const d = dirs[di];
      const nx = cur.gx + dirDx[d];
      const nz = cur.gz + dirDz[d];
      const nk = tileKey(nx, nz);
      if (visited.has(nk)) continue;
      if (!isPassableExitStep(nx, nz)) continue;
      const r = sampleCapytorioBaseResource(nx, nz);
      if (!r || SOLID_ORE_FLUID_VENT_EXCLUSIONS.has(r.resource)) {
        if (reachesOpenNonOreExterior(nx, nz)) {
          foundNode = cur;
          break;
        }
        if (!fallbackEnclosedNode) fallbackEnclosedNode = cur;
        continue;
      }
      if (r.resource !== targetResource) continue;
      visited.add(nk);
      queue.push({ gx: nx, gz: nz, dist: cur.dist + 1, parent: cur });
    }
    if (foundNode) break;
  }

  const chosenNode = foundNode ?? fallbackEnclosedNode;
  if (chosenNode) {
    let cur: BfsNode | null = chosenNode;
    while (cur) {
      allowed.add(tileKey(cur.gx, cur.gz));
      cur = cur.parent;
    }
  }

  return allowed;
}

/**
 * Returns true when tutorial planners may selectively use `landfill` (or planetary `foundation`)
 * to bridge water/lake pockets that obstruct a clean factory corridor or build pad.
 */
export function canUseTutorialLandfill(
  engine: CapytorioFactoryEngine,
  tileId: TutorialPaveTileId = 'landfill'
): boolean {
  if (engine.freeBuildMode) return true;
  if (engine.getPocketItemCount(tileId) > 0) return true;
  const ui = engine.getUiSnapshot();
  if (tileId === 'landfill' && ui.unlockedTechs.includes('landfill')) return true;
  if (tileId === 'foundation' && ui.unlockedTechs.includes('foundation')) return true;
  return false;
}

/**
 * Collects a `>= 2`-tile water protection apron around every existing `offshore_pump` on `engine`
 * so conditional landfill never fills in a pump's lake intake.
 */
export function collectProtectedShorelineWaterTiles(
  engine: CapytorioFactoryEngine,
  apronRadius: number = 3
): Set<string> {
  const protectedTiles = new Set<string>();
  for (const m of engine.machines.values()) {
    const variant = getMachineVariant(m);
    if (variant !== 'offshore_pump') continue;
    for (let dx = -apronRadius; dx <= apronRadius; dx++) {
      for (let dz = -apronRadius; dz <= apronRadius; dz++) {
        const gx = m.gx + dx;
        const gz = m.gz + dz;
        if (isWaterTile(gx, gz)) {
          protectedTiles.add(tileKey(gx, gz));
        }
      }
    }
  }
  return protectedTiles;
}

export function tileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function manhattan(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.gx - b.gx) + Math.abs(a.gz - b.gz);
}

export function euclid(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

export function isLandingPadCenter(gx: number, gz: number): boolean {
  return (
    Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= 1 &&
    Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= 1
  );
}

export function isLandingPadApron(gx: number, gz: number): boolean {
  return (
    Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= 2 &&
    Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= 2
  );
}

export function isDryTile(gx: number, gz: number): boolean {
  return !isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
}

export function isWaterTile(gx: number, gz: number): boolean {
  return isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
}

export interface WorldRect {
  gx: number;
  gz: number;
  width: number;
  height: number;
}

export function isTileAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number,
  strictApron: boolean = true
): boolean {
  if (strictApron ? isLandingPadApron(gx, gz) : isLandingPadCenter(gx, gz)) return false;
  if (reserved.size > 0 && reserved.has(tileKey(gx, gz))) return false;
  return engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false);
}

export function isRectAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number,
  width: number,
  height: number,
  strictApron: boolean = true
): boolean {
  const padHalf = strictApron ? 2 : 1;
  if (
    gx <= CAPYTORIO_LANDING_PAD_GX + padHalf &&
    gx + width - 1 >= CAPYTORIO_LANDING_PAD_GX - padHalf &&
    gz <= CAPYTORIO_LANDING_PAD_GZ + padHalf &&
    gz + height - 1 >= CAPYTORIO_LANDING_PAD_GZ - padHalf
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
  return engine.canFootprintFit(gx, gz, width, height, undefined, false, false);
}

export function canPlaceDryRect(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>,
  strictApron: boolean = false
): boolean {
  const padHalf = strictApron ? 2 : 1;
  // O(1) landing pad bounding-box overlap rejection
  if (
    gx <= CAPYTORIO_LANDING_PAD_GX + padHalf &&
    gx + width - 1 >= CAPYTORIO_LANDING_PAD_GX - padHalf &&
    gz <= CAPYTORIO_LANDING_PAD_GZ + padHalf &&
    gz + height - 1 >= CAPYTORIO_LANDING_PAD_GZ - padHalf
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
  // `canFootprintFit(..., allowWater = false)` checks machine occupancy, water/landfill, cliffs, and nests
  return engine.canFootprintFit(gx, gz, width, height, undefined, false, false);
}

export function reserveRect(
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

export function countOreTilesInRect(
  gx: number,
  gz: number,
  width: number,
  height: number
): number {
  let count = 0;
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      if (sampleCapytorioBaseResource(gx + dx, gz + dz) !== null) count++;
    }
  }
  return count;
}

export function getMachineVariant(m: CapytorioMachine): CapytorioItemId {
  return m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
}

export function dirBetweenAdjacentTiles(
  from: GridCoord,
  to: GridCoord
): CapytorioDirection | null {
  const dx = to.gx - from.gx;
  const dz = to.gz - from.gz;
  if (dx === 0 && dz === -1) return 0;
  if (dx === 1 && dz === 0) return 1;
  if (dx === 0 && dz === 1) return 2;
  if (dx === -1 && dz === 0) return 3;
  return null;
}

export function computeMachineSizeForDir(
  machineType: CapytorioMachineType,
  dir: CapytorioDirection,
  toolId?: CapytorioItemId
): { w: number; h: number } {
  if (toolId) {
    const fp = getCapytorioFootprint(machineType, toolId, dir);
    return { w: fp.width, h: fp.height };
  }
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
 * 8 planar symmetries (4 clockwise rotations x 2 horizontal mirror states) for a canonical box `[W x H]`.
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
  thought?: string,
  toolId?: CapytorioItemId
): PlannedMachineBuild {
  const { w, h } = computeMachineSizeForDir(machineType, dir, toolId);
  const a = transformHubPoint(t, lx, lz);
  const b = transformHubPoint(t, lx + w - 1, lz + h - 1);
  const build: PlannedMachineBuild = {
    kind: 'place_machine',
    label,
    machineType,
    toolId: toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType],
    gx: Math.min(a.gx, b.gx),
    gz: Math.min(a.gz, b.gz),
    dir: transformHubDir(dir, t.rot, t.mirrorX),
  };
  if (recipeId) build.recipeId = recipeId;
  if (chestSlotLimit !== undefined) build.chestSlotLimit = chestSlotLimit;
  if (thought) build.thought = thought;
  return build;
}

export interface RotatedSubRect {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  width: number;
  height: number;
}

/**
 * Rigidly rotates a sub-rectangle `(lx, lz, bw, bh, localDir)` inside a `frameW x frameH`
 * block frame to world coordinates at `(originGx, originGz)` with orientation `blockDir`.
 * Supports negative or >= frameW `lx` coordinates seamlessly for expansion columns along the row axis.
 */
export function transformFrameSubRect(
  frameW: number,
  frameH: number,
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
      gx: originGx + (frameH - lz - bh),
      gz: originGz + lx,
      dir,
      width: bh,
      height: bw,
    };
  }
  if (blockDir === 2) {
    return {
      gx: originGx + (frameW - lx - bw),
      gz: originGz + (frameH - lz - bh),
      dir,
      width: bw,
      height: bh,
    };
  }
  return {
    gx: originGx + lz,
    gz: originGz + (frameW - lx - bw),
    dir,
    width: bh,
    height: bw,
  };
}

export function transformFrameTile(
  frameW: number,
  frameH: number,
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
    return { gx: originGx + (frameH - 1 - lz), gz: originGz + lx };
  }
  if (blockDir === 2) {
    return { gx: originGx + (frameW - 1 - lx), gz: originGz + (frameH - 1 - lz) };
  }
  return { gx: originGx + lz, gz: originGz + (frameW - 1 - lx) };
}

export interface StaticBeltItemTopology {
  /** All items statically expected (or live) on each belt/tunnel/splitter tile key (`gx,gz`). */
  beltItemsByTile: Map<string, Set<CapytorioItemId>>;
  /** Inferred smelted output item per furnace origin key (`gx,gz`). */
  furnaceOutputByKey: Map<string, CapytorioItemId>;
}

const staticBeltTopologyCache = new WeakMap<
  CapytorioFactoryEngine,
  { topoRev: number; result: StaticBeltItemTopology }
>();

/**
 * Infers expected item types across every connected belt/tunnel/splitter and furnace in `engine`
 * strictly from machine topology (drills -> ore belts -> furnaces -> plate/steel belts -> assemblers)
 * combined with any live `beltItems`. Cached per `engine.topologyRevision` so chaining tutorials
 * works immediately at t=0 without waiting for items to physically travel down belts.
 */
export function inferStaticBeltItemTopology(
  engine: CapytorioFactoryEngine
): StaticBeltItemTopology {
  const cached = staticBeltTopologyCache.get(engine);
  if (cached && cached.topoRev === engine.topologyRevision) {
    return cached.result;
  }

  const beltItemsByTile = new Map<string, Set<CapytorioItemId>>();
  const furnaceOutputByKey = new Map<string, CapytorioItemId>();

  const addBeltItem = (key: string, itemId: CapytorioItemId): boolean => {
    let set = beltItemsByTile.get(key);
    if (!set) {
      set = new Set<CapytorioItemId>();
      beltItemsByTile.set(key, set);
    }
    if (set.has(itemId)) return false;
    set.add(itemId);
    return true;
  };

  const machines = Array.from(engine.machines.values());
  const furnaces: CapytorioMachine[] = [];
  const assemblers: CapytorioMachine[] = [];
  const inserters: CapytorioMachine[] = [];
  const storageChests: CapytorioMachine[] = [];

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.type === 'furnace') {
      furnaces.push(m);
    } else if (m.type === 'assembler') {
      assemblers.push(m);
    } else if (m.type === 'inserter') {
      inserters.push(m);
    } else if (m.type === 'chest') {
      const v = getMachineVariant(m);
      if (
        v === 'wooden_chest' ||
        v === 'iron_chest' ||
        v === 'steel_chest' ||
        v === 'passive_provider_chest' ||
        v === 'active_provider_chest' ||
        v === 'storage_chest' ||
        v === 'buffer_chest' ||
        v === 'requester_chest'
      ) {
        storageChests.push(m);
      }
    }
  }

  // Index inserters by source machine, target machine, and belt-to-belt tap links for O(1) lookups
  const insertersPickingFrom = new Map<number, CapytorioMachine[]>();
  const insertersDroppingInto = new Map<number, CapytorioMachine[]>();
  const beltToBeltInserters = new Map<string, Array<{ gx: number; gz: number }>>();
  for (let i = 0; i < inserters.length; i++) {
    const ins = inserters[i];
    const reach = getMachineVariant(ins) === 'long_handed_inserter' ? 2 : 1;
    const dx = CAPYTORIO_DIR_DX[ins.dir] * reach;
    const dz = CAPYTORIO_DIR_DZ[ins.dir] * reach;
    const srcGx = ins.gx - dx;
    const srcGz = ins.gz - dz;
    const dstGx = ins.gx + dx;
    const dstGz = ins.gz + dz;
    const srcM = engine.getMachineAt(srcGx, srcGz);
    const dstM = engine.getMachineAt(dstGx, dstGz);
    if (srcM) {
      let arr = insertersPickingFrom.get(srcM.id);
      if (!arr) {
        arr = [];
        insertersPickingFrom.set(srcM.id, arr);
      }
      arr.push(ins);
    }
    if (dstM) {
      let arr = insertersDroppingInto.get(dstM.id);
      if (!arr) {
        arr = [];
        insertersDroppingInto.set(dstM.id, arr);
      }
      arr.push(ins);
    }
    if (
      srcM &&
      dstM &&
      (srcM.type === 'belt' || srcM.type === 'tunnel' || srcM.type === 'splitter') &&
      (dstM.type === 'belt' || dstM.type === 'tunnel' || dstM.type === 'splitter')
    ) {
      const sk = tileKey(srcGx, srcGz);
      let drops = beltToBeltInserters.get(sk);
      if (!drops) {
        drops = [];
        beltToBeltInserters.set(sk, drops);
      }
      drops.push({ gx: dstGx, gz: dstGz });
    }
  }

  const getMachineAt = (gx: number, gz: number): CapytorioMachine | undefined =>
    engine.getMachineAt(gx, gz);
  const parityScratch: TunnelParityScanResult = { role: 'input', partner: null };

  const propagateFrom = (startGx: number, startGz: number, itemId: CapytorioItemId): void => {
    const startM = engine.getMachineAt(startGx, startGz);
    if (
      !startM ||
      (startM.type !== 'belt' && startM.type !== 'tunnel' && startM.type !== 'splitter')
    ) {
      return;
    }
    const startKey = tileKey(startGx, startGz);
    if (!addBeltItem(startKey, itemId)) return;

    const queue: Array<{ gx: number; gz: number }> = [{ gx: startGx, gz: startGz }];
    for (let head = 0; head < queue.length && head < 4096; head++) {
      const cur = queue[head];
      const m = engine.getMachineAt(cur.gx, cur.gz);
      if (!m) continue;
      const dx = CAPYTORIO_DIR_DX[m.dir];
      const dz = CAPYTORIO_DIR_DZ[m.dir];

      const enqueueTile = (
        nx: number,
        nz: number,
        fromDir?: CapytorioDirection
      ): void => {
        const nm = engine.getMachineAt(nx, nz);
        if (!nm || (nm.type !== 'belt' && nm.type !== 'tunnel' && nm.type !== 'splitter')) return;
        // A belt facing inline into the hooded back of a paired output tunnel cannot enter it
        if (fromDir !== undefined && nm.type === 'tunnel' && nm.dir === fromDir) {
          const scan = scanCollinearTunnelParity(
            getMachineAt,
            nm.gx,
            nm.gz,
            nm.dir,
            getMachineVariant(nm) as CapytorioItemId,
            parityScratch
          );
          if (scan.role === 'output' && scan.partner) {
            return;
          }
        }
        const nk = tileKey(nx, nz);
        if (addBeltItem(nk, itemId)) {
          queue.push({ gx: nx, gz: nz });
        }
      };

      const curKey = tileKey(cur.gx, cur.gz);
      const tapDrops = beltToBeltInserters.get(curKey);
      if (tapDrops) {
        for (let t = 0; t < tapDrops.length; t++) {
          enqueueTile(tapDrops[t].gx, tapDrops[t].gz);
        }
      }

      if (m.type === 'belt') {
        enqueueTile(cur.gx + dx, cur.gz + dz, m.dir);
      } else if (m.type === 'splitter') {
        // Propagate from both lanes of the 2x1 splitter
        const isVert = m.dir === 0 || m.dir === 2;
        const lane2Gx = isVert ? m.gx + 1 : m.gx;
        const lane2Gz = isVert ? m.gz : m.gz + 1;
        const k1 = tileKey(m.gx, m.gz);
        const k2 = tileKey(lane2Gx, lane2Gz);
        addBeltItem(k1, itemId);
        addBeltItem(k2, itemId);
        const drops1 = beltToBeltInserters.get(k1);
        if (drops1) {
          for (let t = 0; t < drops1.length; t++) enqueueTile(drops1[t].gx, drops1[t].gz);
        }
        const drops2 = beltToBeltInserters.get(k2);
        if (drops2) {
          for (let t = 0; t < drops2.length; t++) enqueueTile(drops2[t].gx, drops2[t].gz);
        }
        enqueueTile(m.gx + dx, m.gz + dz, m.dir);
        enqueueTile(lane2Gx + dx, lane2Gz + dz, m.dir);
      } else if (m.type === 'tunnel') {
        const scan = scanCollinearTunnelParity(
          getMachineAt,
          m.gx,
          m.gz,
          m.dir,
          getMachineVariant(m) as CapytorioItemId,
          parityScratch
        );
        if (scan.role === 'input' && scan.partner) {
          const ek = tileKey(scan.partner.gx, scan.partner.gz);
          if (addBeltItem(ek, itemId)) {
            queue.push({ gx: scan.partner.gx, gz: scan.partner.gz });
          }
        } else {
          // Paired output tunnel (or unpaired tunnel) ejects onto the tile directly ahead
          enqueueTile(m.gx + dx, m.gz + dz, m.dir);
        }
      }
    }
  };

  // Pass 0: Live belt items + Drills -> Ore/Coal/Stone belts
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter') {
      for (let bi = 0; bi < m.beltItems.length; bi++) {
        propagateFrom(m.gx, m.gz, m.beltItems[bi].item);
      }
    } else if (m.type === 'drill' && getMachineVariant(m) !== 'pumpjack') {
      const fp = computeMachineSizeForDir('drill', m.dir, getMachineVariant(m));
      let minedItem: CapytorioItemId | null = null;
      outerRes: for (let ox = 0; ox < fp.w; ox++) {
        for (let oz = 0; oz < fp.h; oz++) {
          const r = sampleCapytorioBaseResource(m.gx + ox, m.gz + oz);
          if (r) {
            minedItem = r.resource;
            break outerRes;
          }
        }
      }
      if (!minedItem) continue;
      // Check all tiles along the drill's output face
      if (m.dir === 0) {
        for (let ox = 0; ox < fp.w; ox++) propagateFrom(m.gx + ox, m.gz - 1, minedItem);
      } else if (m.dir === 2) {
        for (let ox = 0; ox < fp.w; ox++) propagateFrom(m.gx + ox, m.gz + fp.h, minedItem);
      } else if (m.dir === 1) {
        for (let oz = 0; oz < fp.h; oz++) propagateFrom(m.gx + fp.w, m.gz + oz, minedItem);
      } else {
        for (let oz = 0; oz < fp.h; oz++) propagateFrom(m.gx - 1, m.gz + oz, minedItem);
      }
    }
  }

  const propagateMachineOutput = (m: CapytorioMachine, outItem: CapytorioItemId): void => {
    if (m.type === 'furnace') {
      const fp = computeMachineSizeForDir('furnace', m.dir, getMachineVariant(m));
      if (m.dir === 0) {
        for (let ox = 0; ox < fp.w; ox++) propagateFrom(m.gx + ox, m.gz - 1, outItem);
      } else if (m.dir === 2) {
        for (let ox = 0; ox < fp.w; ox++) propagateFrom(m.gx + ox, m.gz + fp.h, outItem);
      } else if (m.dir === 1) {
        for (let oz = 0; oz < fp.h; oz++) propagateFrom(m.gx + fp.w, m.gz + oz, outItem);
      } else {
        for (let oz = 0; oz < fp.h; oz++) propagateFrom(m.gx - 1, m.gz + oz, outItem);
      }
    }
    const outs = insertersPickingFrom.get(m.id);
    if (!outs) return;
    for (let j = 0; j < outs.length; j++) {
      const ins = outs[j];
      const reach = getMachineVariant(ins) === 'long_handed_inserter' ? 2 : 1;
      const dropGx = ins.gx + CAPYTORIO_DIR_DX[ins.dir] * reach;
      const dropGz = ins.gz + CAPYTORIO_DIR_DZ[ins.dir] * reach;
      propagateFrom(dropGx, dropGz, outItem);
    }
  };

  // Pass 1: Assemblers -> output belts
  for (let i = 0; i < assemblers.length; i++) {
    const asm = assemblers[i];
    if (!asm.recipeId) continue;
    const spec = RECIPE_BY_ID.get(asm.recipeId);
    const outItem = spec?.result ?? (asm.recipeId as CapytorioItemId);
    propagateMachineOutput(asm, outItem);
  }

  // Pass 2+: Fixed-point over Furnaces and pure single-item buffer chests so multi-hop chains
  // (e.g. Ore -> Iron Furnace -> Iron Chest -> Belt -> Steel Furnace -> Steel Main Bus) resolve at t=0
  const resolvedChests = new Set<number>();
  for (let pass = 0; pass < 4; pass++) {
    let progressed = false;

    for (let i = 0; i < furnaces.length; i++) {
      const f = furnaces[i];
      const fKey = tileKey(f.gx, f.gz);
      if (furnaceOutputByKey.has(fKey)) continue;

      let outItem: CapytorioItemId | null = null;
      for (const k in f.outputBuffer) {
        if ((f.outputBuffer[k as CapytorioItemId] ?? 0) > 0) {
          outItem = k as CapytorioItemId;
          break;
        }
      }
      if (!outItem) {
        for (const k in f.inputBuffer) {
          if ((f.inputBuffer[k as CapytorioItemId] ?? 0) <= 0) continue;
          const sp = getCapytorioSmeltSpec(k as CapytorioItemId);
          if (sp) {
            outItem = sp.result;
            break;
          }
        }
      }
      if (!outItem) {
        const insList = insertersDroppingInto.get(f.id);
        if (insList) {
          for (let j = 0; j < insList.length && !outItem; j++) {
            const ins = insList[j];
            const reach = getMachineVariant(ins) === 'long_handed_inserter' ? 2 : 1;
            const srcGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir] * reach;
            const srcGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir] * reach;
            const srcM = engine.getMachineAt(srcGx, srcGz);
            if (!srcM) continue;
            if (srcM.type === 'belt' || srcM.type === 'tunnel' || srcM.type === 'splitter') {
              const itemsHere = beltItemsByTile.get(tileKey(srcGx, srcGz));
              if (itemsHere) {
                for (const it of itemsHere) {
                  const sp = getCapytorioSmeltSpec(it);
                  if (sp) {
                    outItem = sp.result;
                    break;
                  }
                }
              }
            } else if (srcM.type === 'furnace') {
              const prevOut = furnaceOutputByKey.get(tileKey(srcM.gx, srcM.gz));
              if (prevOut) {
                const sp = getCapytorioSmeltSpec(prevOut);
                if (sp) outItem = sp.result;
              }
            }
          }
        }
      }

      if (outItem) {
        furnaceOutputByKey.set(fKey, outItem);
        propagateMachineOutput(f, outItem);
        progressed = true;
      }
    }

    for (let i = 0; i < storageChests.length; i++) {
      const m = storageChests[i];
      if (resolvedChests.has(m.id)) continue;
      const chestItems = new Set<CapytorioItemId>();
      for (const k in m.outputBuffer) {
        if ((m.outputBuffer[k as CapytorioItemId] ?? 0) > 0) {
          chestItems.add(k as CapytorioItemId);
        }
      }
      const insIn = insertersDroppingInto.get(m.id);
      if (insIn) {
        for (let j = 0; j < insIn.length; j++) {
          const ins = insIn[j];
          const reach = getMachineVariant(ins) === 'long_handed_inserter' ? 2 : 1;
          const srcGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir] * reach;
          const srcGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir] * reach;
          const srcM = engine.getMachineAt(srcGx, srcGz);
          if (!srcM) continue;
          if (srcM.type === 'belt' || srcM.type === 'tunnel' || srcM.type === 'splitter') {
            const itemsHere = beltItemsByTile.get(tileKey(srcGx, srcGz));
            if (itemsHere) {
              for (const it of itemsHere) chestItems.add(it);
            }
          } else if (srcM.type === 'furnace') {
            const fOut = furnaceOutputByKey.get(tileKey(srcM.gx, srcM.gz));
            if (fOut) chestItems.add(fOut);
          } else if (srcM.type === 'assembler' && srcM.recipeId) {
            const sp = RECIPE_BY_ID.get(srcM.recipeId);
            chestItems.add(sp?.result ?? (srcM.recipeId as CapytorioItemId));
          }
        }
      }
      if (chestItems.size === 1) {
        const onlyItem = chestItems.values().next().value!;
        resolvedChests.add(m.id);
        propagateMachineOutput(m, onlyItem);
        progressed = true;
      }
    }

    if (!progressed) break;
  }

  const result: StaticBeltItemTopology = { beltItemsByTile, furnaceOutputByKey };
  staticBeltTopologyCache.set(engine, { topoRev: engine.topologyRevision, result });
  return result;
}

