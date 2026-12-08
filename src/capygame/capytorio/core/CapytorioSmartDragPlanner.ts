/**
 * Shared Smart Drag Planner for BOTH Capytorio Pipelines (`Pipe` -> `Pipe to ground`)
 * and Belt Lines (`Transport belt` / `Fast` / `Express` -> matching `Underground belt`).
 *
 * Pure TypeScript (zero Three.js imports):
 * - Axis-locked 4-connected orthogonal L-paths built on `computeSmartBeltDragSteps`.
 * - Automatic Underground Obstacle Jumping:
 *   When dragging along a straight axis (`dx` or `dz`) and hitting an obstacle (building,
 *   belt, perpendicular pipe carrying another fluid, or water), scans ahead up to the
 *   authentic Factorio underground span limit (`10` tiles center-to-center for
 *   `pipe_to_ground`, `5 / 7 / 9` tiles for `underground_belt` / `fast_underground_belt` /
 *   `express_underground_belt`). When a clear landing tile is reached AND `>= 2` matching
 *   underground pieces are available, automatically converts the pre-obstacle tile to an
 *   entry underground piece and places the matching exit underground piece on the clear tile!
 */

import {
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  type CapytorioDirection,
  type CapytorioItemId,
} from './CapytorioData';
import {
  computeSmartBeltDragSteps,
  isCapytorioBeltToolId,
  oppositeCapytorioDir,
  type CapytorioGridDir,
} from './CapytorioLogisticsMath';

export interface SmartDragUndergroundMapping {
  kind: 'pipe' | 'belt';
  straightToolId: CapytorioItemId;
  undergroundToolId: CapytorioItemId;
  maxCenterSpan: number; // max center-to-center distance (10 for pipe, 5/7/9 for belts)
}

export interface SmartDragPlannedPlacement {
  gx: number;
  gz: number;
  toolId: CapytorioItemId;
  dir: CapytorioDirection;
  isUndergroundJump: boolean;
  replacesPrevTile?: boolean;
}

export interface SmartDragObstacleJumpCandidate {
  entryGx: number;
  entryGz: number;
  entryDir: CapytorioDirection;
  exitGx: number;
  exitGz: number;
  exitDir: CapytorioDirection;
  undergroundToolId: CapytorioItemId;
  spanTiles: number;
}

export interface SmartPipeDragSession {
  toolId: CapytorioItemId;
  undergroundToolId: CapytorioItemId | null;
  lastGx: number;
  lastGz: number;
  lastPlacedGx: number | null;
  lastPlacedGz: number | null;
  lastPlacedWasThisDrag: boolean;
  preferredAxisDir: CapytorioGridDir | null;
  pendingObstacleStartGx: number | null;
  pendingObstacleStartGz: number | null;
  pendingObstacleDir: CapytorioGridDir | null;
  pendingObstacleLength: number;
  placedCount: number;
  jumpedCount: number;
  placedTileKeys: Set<string>;
}

const DIR_DX = [0, 1, 0, -1] as const;
const DIR_DZ = [-1, 0, 1, 0] as const;

export function resolveSmartDragUndergroundMapping(
  toolId: string
): SmartDragUndergroundMapping | null {
  if (toolId === 'pipe') {
    return {
      kind: 'pipe',
      straightToolId: 'pipe',
      undergroundToolId: 'pipe_to_ground',
      maxCenterSpan: CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
    };
  }
  if (toolId === 'belt' || toolId === 'transport_belt') {
    return {
      kind: 'belt',
      straightToolId: 'transport_belt',
      undergroundToolId: 'underground_belt',
      maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.underground_belt,
    };
  }
  if (toolId === 'fast_transport_belt') {
    return {
      kind: 'belt',
      straightToolId: 'fast_transport_belt',
      undergroundToolId: 'fast_underground_belt',
      maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.fast_underground_belt,
    };
  }
  if (toolId === 'express_transport_belt') {
    return {
      kind: 'belt',
      straightToolId: 'express_transport_belt',
      undergroundToolId: 'express_underground_belt',
      maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.express_underground_belt,
    };
  }
  if (toolId === 'turbo_transport_belt') {
    return {
      kind: 'belt',
      straightToolId: 'turbo_transport_belt',
      undergroundToolId: 'turbo_underground_belt',
      maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.turbo_underground_belt,
    };
  }
  return null;
}

export function isSmartUndergroundJumpCapableTool(toolId: string): boolean {
  return toolId === 'pipe' || isCapytorioBeltToolId(toolId);
}

/**
 * Evaluates whether an underground obstacle jump is legal from `(entryGx, entryGz)` across one or
 * more obstacle tiles to `(exitGx, exitGz)` along `travelDir`.
 *
 * - For `pipe_to_ground`: entry faces `travelDir` (tunnel shoots forward, surface connects back),
 *   exit faces `opposite(travelDir)` (tunnel receives from back, surface connects forward).
 * - For `underground_belt`: BOTH entry and exit face `travelDir` (Factorio underground belt convention).
 */
export function evaluateUndergroundObstacleJump(params: {
  mapping: SmartDragUndergroundMapping;
  entryGx: number;
  entryGz: number;
  exitGx: number;
  exitGz: number;
  travelDir: CapytorioGridDir;
  undergroundAvailableCount: number;
  canPlaceEntry: (gx: number, gz: number, dir: CapytorioDirection) => boolean;
  canPlaceExit: (gx: number, gz: number, dir: CapytorioDirection) => boolean;
}): SmartDragObstacleJumpCandidate | null {
  const {
    mapping,
    entryGx,
    entryGz,
    exitGx,
    exitGz,
    travelDir,
    undergroundAvailableCount,
    canPlaceEntry,
    canPlaceExit,
  } = params;

  if (undergroundAvailableCount < 2) return null;

  const dx = exitGx - entryGx;
  const dz = exitGz - entryGz;
  const stepX = DIR_DX[travelDir];
  const stepZ = DIR_DZ[travelDir];

  // Must be strictly collinear along travelDir with at least 1 obstacle tile in between (`span >= 2`)
  let span = 0;
  if (stepX !== 0) {
    if (dz !== 0 || Math.sign(dx) !== Math.sign(stepX)) return null;
    span = Math.abs(dx);
  } else {
    if (dx !== 0 || Math.sign(dz) !== Math.sign(stepZ)) return null;
    span = Math.abs(dz);
  }

  if (span < 2 || span > mapping.maxCenterSpan) return null;

  const entryDir = travelDir as CapytorioDirection;
  const exitDir: CapytorioDirection =
    mapping.kind === 'pipe' ? oppositeCapytorioDir(travelDir) : (travelDir as CapytorioDirection);

  if (!canPlaceEntry(entryGx, entryGz, entryDir)) return null;
  if (!canPlaceExit(exitGx, exitGz, exitDir)) return null;

  return {
    entryGx,
    entryGz,
    entryDir,
    exitGx,
    exitGz,
    exitDir,
    undergroundToolId: mapping.undergroundToolId,
    spanTiles: span,
  };
}

/**
 * Pure helper computing orthogonal drag steps along a smart pipe/belt drag path.
 * Re-exports `computeSmartBeltDragSteps` semantics under the unified drag planner.
 */
export function computeSmartLineDragSteps(
  fromGx: number,
  fromGz: number,
  toGx: number,
  toGz: number,
  preferredAxisDir: CapytorioGridDir | null = null,
  maxSteps: number = 64
) {
  return computeSmartBeltDragSteps(fromGx, fromGz, toGx, toGz, preferredAxisDir, maxSteps);
}

export interface LinearBuildingDragResult {
  axis: 'x' | 'z' | null;
  tiles: Array<{ gx: number; gz: number }>;
}

/**
 * Pure Factorio-style axis-locked footprint-spaced line planner for dragging buildings
 * (`Inserter`, `Assembler`, `Furnace`, `Solar panel`, `Accumulator`, `Wall`, etc.).
 * Locks cleanly to horizontal (`x`) or vertical (`z`) once the cursor moves off the anchor
 * and steps by `footprintW` or `footprintH` so placed machines align flush with zero overlap.
 */
export function computeLinearBuildingDragSteps(
  originGx: number,
  originGz: number,
  cursorGx: number,
  cursorGz: number,
  footprintW: number,
  footprintH: number,
  lockedAxis: 'x' | 'z' | null = null,
  maxSteps: number = 48
): LinearBuildingDragResult {
  const stepW = Math.max(1, Math.trunc(footprintW));
  const stepH = Math.max(1, Math.trunc(footprintH));
  const dx = Math.trunc(cursorGx) - Math.trunc(originGx);
  const dz = Math.trunc(cursorGz) - Math.trunc(originGz);

  if (dx === 0 && dz === 0) {
    return { axis: lockedAxis, tiles: [{ gx: Math.trunc(originGx), gz: Math.trunc(originGz) }] };
  }

  const axis: 'x' | 'z' =
    lockedAxis ?? (Math.abs(dx) >= Math.abs(dz) ? 'x' : 'z');
  const tiles: Array<{ gx: number; gz: number }> = [];
  const ox = Math.trunc(originGx);
  const oz = Math.trunc(originGz);

  if (axis === 'x') {
    const dir = dx >= 0 ? 1 : -1;
    const count = Math.min(maxSteps, Math.floor(Math.abs(dx) / stepW));
    for (let i = 0; i <= count; i++) {
      tiles.push({ gx: ox + dir * i * stepW, gz: oz });
    }
  } else {
    const dir = dz >= 0 ? 1 : -1;
    const count = Math.min(maxSteps, Math.floor(Math.abs(dz) / stepH));
    for (let i = 0; i <= count; i++) {
      tiles.push({ gx: ox, gz: oz + dir * i * stepH });
    }
  }

  return { axis, tiles };
}

/**
 * Pure Bresenham continuous path interpolator for freehand surface tile painting
 * (`Landfill`, `Concrete`, `Stone brick`, `Hazard concrete`, `Refined concrete`) so fast
 * mouse or touch drag strokes never leave gaps.
 */
export function computeFreehandTilePaintSteps(
  fromGx: number,
  fromGz: number,
  toGx: number,
  toGz: number,
  maxSteps: number = 64
): Array<{ gx: number; gz: number }> {
  let x0 = Math.trunc(fromGx);
  let z0 = Math.trunc(fromGz);
  const x1 = Math.trunc(toGx);
  const z1 = Math.trunc(toGz);
  const tiles: Array<{ gx: number; gz: number }> = [{ gx: x0, gz: z0 }];
  const dx = Math.abs(x1 - x0);
  const dz = Math.abs(z1 - z0);
  const sx = x0 < x1 ? 1 : -1;
  const sz = z0 < z1 ? 1 : -1;
  let err = dx - dz;
  let steps = 0;
  while ((x0 !== x1 || z0 !== z1) && steps < maxSteps) {
    const e2 = err * 2;
    if (e2 > -dz) {
      err -= dz;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      z0 += sz;
    }
    tiles.push({ gx: x0, gz: z0 });
    steps++;
  }
  return tiles;
}
