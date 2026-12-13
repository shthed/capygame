// Pure Deterministic Spatial Primitives, Action Types & Coordinate Transforms
// Shared across all Capytorio autopilot tutorial planners and parametric blueprint stamps.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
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
