/**
 * Factorio-style gap-encoded O(1) TransportLine lane simulation for Capytorio belts.
 *
 * Each contiguous 1-to-1 belt chain maintains two lane queues (`lane 0` left, `lane 1` right)
 * ordered front-to-back in meters-from-line-exit (`s = 0` at exit of `tiles[0]`).
 *
 * - `gapsM[0]` stores the front item's distance `s_0` to the line exit.
 * - `gapsM[i]` (`i >= 1`) stores the free compressible gap `(s_i - s_{i-1}) - spacingM >= 0`.
 *
 * Advancing a moving lane subtracts `stepM` from `gapsM[0]` in O(1); advancing a fully
 * compressed backed-up lane checks `firstPosGapIdx >= count` in O(1) with zero per-item work.
 *
 * Keeps `tile.beltItems` seamlessly synchronized for serialization (`CapytorioSaveEnvelope v1`),
 * inserters, drills, splitters, spoilage freshness, quality items, blueprints, and direct readers,
 * and exposes `gpuUploadRev` + per-item velocity metadata for GPU-driven belt item animation.
 */

import {
  CAPYTORIO_TILE_SIZE,
  type CapytorioDirection,
} from '../core/CapytorioData';
import { CAPYTORIO_BELT_ITEMS_PER_LANE } from '../core/CapytorioSimConstants';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import type {
  CapytorioBeltCurveShape,
  CapytorioBeltItem,
  CapytorioMachine,
} from './CapytorioFactoryEngine';

function isBeltLineFeederType(type: string): boolean {
  return type === 'belt' || type === 'splitter' || type === 'tunnel';
}

/**
 * Factorio-accurate orthogonal belt neighbor evaluation:
 * - A transport belt curves 90° ONLY when fed from a single perpendicular side (left OR right)
 *   AND not fed straight from behind (`!backFeed && (leftFeed !== rightFeed)`).
 * - Adding a straight back belt or an opposite side belt dynamically straightens it into a T-merge.
 */
export function getBeltCurveShape(
  machines: ReadonlyMap<string, CapytorioMachine>,
  m: CapytorioMachine
): CapytorioBeltCurveShape {
  if (m.type !== 'belt') return 'straight';
  const fwdDx = CAPYTORIO_DIR_DX[m.dir];
  const fwdDz = CAPYTORIO_DIR_DZ[m.dir];
  const rightDx = -fwdDz;
  const rightDz = fwdDx;

  const backNb = machines.get(`${m.gx - fwdDx},${m.gz - fwdDz}`);
  const backFeed = Boolean(
    backNb &&
      isBeltLineFeederType(backNb.type) &&
      CAPYTORIO_DIR_DX[backNb.dir] === fwdDx &&
      CAPYTORIO_DIR_DZ[backNb.dir] === fwdDz
  );
  if (backFeed) return 'straight';

  const leftNb = machines.get(`${m.gx - rightDx},${m.gz - rightDz}`);
  const leftFeed = Boolean(
    leftNb &&
      isBeltLineFeederType(leftNb.type) &&
      CAPYTORIO_DIR_DX[leftNb.dir] === rightDx &&
      CAPYTORIO_DIR_DZ[leftNb.dir] === rightDz
  );

  const rightNb = machines.get(`${m.gx + rightDx},${m.gz + rightDz}`);
  const rightFeed = Boolean(
    rightNb &&
      isBeltLineFeederType(rightNb.type) &&
      CAPYTORIO_DIR_DX[rightNb.dir] === -rightDx &&
      CAPYTORIO_DIR_DZ[rightNb.dir] === -rightDz
  );

  if (leftFeed && !rightFeed) return 'curve_from_left';
  if (rightFeed && !leftFeed) return 'curve_from_right';
  return 'straight';
}

export const BELT_LANE_OFFSET_M = 0.49;
export const BELT_SIDE_GLIDE_SEAM_DIST_M = CAPYTORIO_TILE_SIZE * 0.5 - BELT_LANE_OFFSET_M; // 0.76m
export const BELT_CURVE_INNER_RADIUS_M = CAPYTORIO_TILE_SIZE * 0.5 - BELT_LANE_OFFSET_M; // 0.76m
export const BELT_CURVE_OUTER_RADIUS_M = CAPYTORIO_TILE_SIZE * 0.5 + BELT_LANE_OFFSET_M; // 1.74m
export const BELT_CURVE_INNER_ARC_M = Math.PI * 0.5 * BELT_CURVE_INNER_RADIUS_M;
export const BELT_CURVE_OUTER_ARC_M = Math.PI * 0.5 * BELT_CURVE_OUTER_RADIUS_M;
export const CAPYTORIO_BELT_ITEM_SPACING_M = CAPYTORIO_TILE_SIZE / CAPYTORIO_BELT_ITEMS_PER_LANE;
export const CAPYTORIO_BELT_HALF_ITEM_M = CAPYTORIO_BELT_ITEM_SPACING_M * 0.5;

export function getBeltLaneArcMeters(curve: CapytorioBeltCurveShape, lane: 0 | 1): number {
  if (curve === 'curve_from_left') {
    return lane === 0 ? BELT_CURVE_INNER_ARC_M : BELT_CURVE_OUTER_ARC_M;
  }
  if (curve === 'curve_from_right') {
    return lane === 0 ? BELT_CURVE_OUTER_ARC_M : BELT_CURVE_INNER_ARC_M;
  }
  return CAPYTORIO_TILE_SIZE;
}

export function getBeltLaneCapacity(curve: CapytorioBeltCurveShape, lane: 0 | 1): number {
  const arcMeters = getBeltLaneArcMeters(curve, lane);
  return Math.max(2, Math.floor(arcMeters / CAPYTORIO_BELT_ITEM_SPACING_M + 0.15));
}

export function evalBeltItemLocalPose(
  curve: CapytorioBeltCurveShape,
  lane: 0 | 1,
  progress: number,
  outPose: [number, number, number]
): void {
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;

  if (curve === 'straight') {
    outPose[0] = lane === 1 ? BELT_LANE_OFFSET_M : -BELT_LANE_OFFSET_M;
    outPose[1] = (0.5 - p) * CAPYTORIO_TILE_SIZE;
    outPose[2] = 0;
    return;
  }

  const theta = (1 - p) * (Math.PI * 0.5);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  if (curve === 'curve_from_left') {
    const r = lane === 0 ? BELT_CURVE_INNER_RADIUS_M : BELT_CURVE_OUTER_RADIUS_M;
    outPose[0] = -halfTile + r * cosT;
    outPose[1] = -halfTile + r * sinT;
    outPose[2] = -theta;
    return;
  }

  const r = lane === 0 ? BELT_CURVE_OUTER_RADIUS_M : BELT_CURVE_INNER_RADIUS_M;
  outPose[0] = halfTile - r * cosT;
  outPose[1] = -halfTile + r * sinT;
  outPose[2] = theta;
}

export function applyBeltItemSideGlideToPose(
  bItem: CapytorioBeltItem,
  outPose: [number, number, number]
): number {
  const gx = bItem.sideGlideX;
  if (gx === undefined || (gx <= 1e-4 && gx >= -1e-4)) {
    return 0;
  }
  outPose[0] += gx;
  if (bItem.sideGlideZ !== undefined) {
    outPose[1] += bItem.sideGlideZ;
  }
  const absX = gx < 0 ? -gx : gx;
  const turnT = absX >= BELT_SIDE_GLIDE_SEAM_DIST_M ? 1 : absX / BELT_SIDE_GLIDE_SEAM_DIST_M;
  const smoothTurn = turnT * turnT * (3 - 2 * turnT);
  const feederYaw = gx < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
  outPose[2] += feederYaw * smoothTurn;
  return smoothTurn;
}

export interface GapBeltLineTileInfo {
  readonly tile: CapytorioMachine;
  readonly curve: CapytorioBeltCurveShape;
  readonly arc0: number;
  readonly arc1: number;
  readonly startM0: number;
  readonly startM1: number;
  readonly endM0: number;
  readonly endM1: number;
}

export interface GapBeltHeadTransferHooks {
  simTickCounter: number;
  beltEndSpillEnabled: boolean;
  hasCircuitWires?: boolean;
  wakeCacheEpoch?: number;
  beltTransportLines?: readonly { sleeping: boolean; idleTicks: number }[];
  beltSlopeRev?: number;
  readonly getFrontTarget: (headTile: CapytorioMachine) => CapytorioMachine | undefined;
  readonly isContinuousFront: (headTile: CapytorioMachine) => boolean;
  readonly getFrontCurve: (headTile: CapytorioMachine) => CapytorioBeltCurveShape;
  readonly getFrontSplitterSide: (headTile: CapytorioMachine) => 0 | 1;
  readonly computeSideLoadFeederLaneMax: (
    frontTarget: CapytorioMachine,
    fromGx: number,
    fromGz: number,
    lane: 0 | 1,
    arcMeters: number,
    endFlush: number
  ) => number;
  readonly tryAcceptItemIntoTarget: (
    target: CapytorioMachine,
    item: CapytorioBeltItem['item'],
    fromGx: number,
    fromGz: number,
    lane: 0 | 1,
    carryoverProg: number | undefined,
    fromInserter: boolean,
    stackCount: number | undefined,
    spoilage01: number | undefined,
    sideRemainM?: number
  ) => boolean;
  readonly wakeNeighborsAroundTile: (gx: number, gz: number, radius: number) => void;
  readonly wakeMachineAndNeighbors: (m: CapytorioMachine) => void;
  readonly allocBeltItemUid: () => number;
  readonly onSpillHeadItem?: (
    headTile: CapytorioMachine,
    curve: CapytorioBeltCurveShape,
    lane: 0 | 1,
    item: CapytorioBeltItem,
    tileBeltRate: number,
    pushedFromBehind: boolean
  ) => void;
}

export interface GapBeltStepResult {
  handled: boolean;
  lineActive: boolean;
  awakeBeltTiles: number;
}

export class GapBeltLaneQueue {
  public capacity = 16;
  public count = 0;
  public items: (CapytorioBeltItem | null)[] = new Array(16).fill(null);
  public gapsM = new Float64Array(16);
  public tileIdx = new Int32Array(16);
  /** 1 if item moved on the most recent tick, 0 if stalled/compressed. */
  public movingFlag = new Uint8Array(16);
  /** Index >= 1 of the first item behind index 0 with gapsM[idx] > EPS, or `count` if compressed. */
  public firstPosGapIdx = 0;
  /** Number of items that were moving on the previous tick (for GPU upload change detection). */
  public lastMovingCount = -1;
  /** Previous stoppedPrefixEnd to avoid redundant movingFlag rewrites on partially-backed-up lanes. */
  public lastStoppedPrefixEnd = -1;
  /** Cumulative meters advanced since last GPU anchor upload. */
  public gpuAnchorSimTimeSec = 0;
  /** Exact cumulative arc position (m) of the last item (`items[count - 1]`), or 0 when empty. */
  public tailS = 0;

  public ensureCapacity(needed: number): void {
    if (needed <= this.capacity) return;
    let next = this.capacity;
    while (next < needed) next *= 2;
    const nextItems = new Array<CapytorioBeltItem | null>(next).fill(null);
    const nextGaps = new Float64Array(next);
    const nextTileIdx = new Int32Array(next);
    const nextMoving = new Uint8Array(next);
    for (let i = 0; i < this.count; i++) {
      nextItems[i] = this.items[i];
      nextGaps[i] = this.gapsM[i];
      nextTileIdx[i] = this.tileIdx[i];
      nextMoving[i] = this.movingFlag[i];
    }
    this.items = nextItems;
    this.gapsM = nextGaps;
    this.tileIdx = nextTileIdx;
    this.movingFlag = nextMoving;
    this.capacity = next;
  }

  public clear(): void {
    for (let i = 0; i < this.count; i++) {
      this.items[i] = null;
    }
    this.count = 0;
    this.firstPosGapIdx = 0;
    this.lastMovingCount = -1;
    this.lastStoppedPrefixEnd = -1;
    this.tailS = 0;
  }

  public recomputeFirstPosGap(): void {
    let idx = 1;
    while (idx < this.count && this.gapsM[idx] <= 1e-7) {
      idx++;
    }
    this.firstPosGapIdx = idx;
  }
}

export class GapTransportLineState {
  public readonly tiles: CapytorioMachine[];
  public readonly lane0 = new GapBeltLaneQueue();
  public readonly lane1 = new GapBeltLaneQueue();

  public tileCurves: CapytorioBeltCurveShape[] = [];
  public tileDirs: Uint8Array;
  public tileArc0: Float64Array;
  public tileArc1: Float64Array;
  public tileInvArc0: Float64Array;
  public tileInvArc1: Float64Array;
  public tileStart0: Float64Array;
  public tileStart1: Float64Array;
  public tileEnd0: Float64Array;
  public tileEnd1: Float64Array;
  public totalArc0 = 0;
  public totalArc1 = 0;

  /** True when the entire line is flat straight belts sharing one direction & uniform tierMult. */
  public isUniformStraight = false;
  /** Direction (0..3) when uniform straight, or -1 for curved/multi-direction lines (NEW-4). */
  public uniformDir: CapytorioDirection | -1 = -1;
  public uniformTierMult = 1.0;
  public lastStepBeltRateTilesPerSec = 0;
  public lastSimTimeSec = 0;

  /** Incremented whenever items enter/leave/stall/unstall so GPU belt shader only uploads on discrete events. */
  public gpuUploadRev = 1;
  public syncedItemTotal = -1;
  public syncedUidSum = 0;
  public syncedUidXor = 0;
  public dirtyFromExternal = true;
  public initialized = false;

  constructor(tiles: CapytorioMachine[]) {
    this.tiles = tiles;
    const n = tiles.length;
    this.tileDirs = new Uint8Array(n);
    this.tileArc0 = new Float64Array(n);
    this.tileArc1 = new Float64Array(n);
    this.tileInvArc0 = new Float64Array(n);
    this.tileInvArc1 = new Float64Array(n);
    this.tileStart0 = new Float64Array(n);
    this.tileStart1 = new Float64Array(n);
    this.tileEnd0 = new Float64Array(n);
    this.tileEnd1 = new Float64Array(n);
  }

  public markExternalMutation(): void {
    this.dirtyFromExternal = true;
    this.gpuUploadRev = (this.gpuUploadRev + 1) | 0;
  }

  public configureGeometry(
    getCurve: (m: CapytorioMachine) => CapytorioBeltCurveShape
  ): void {
    const tiles = this.tiles;
    const n = tiles.length;
    const prevInitialized = this.initialized;
    let changed = !prevInitialized || this.tileCurves.length !== n;
    if (this.tileArc0.length !== n) {
      this.tileDirs = new Uint8Array(n);
      this.tileArc0 = new Float64Array(n);
      this.tileArc1 = new Float64Array(n);
      this.tileInvArc0 = new Float64Array(n);
      this.tileInvArc1 = new Float64Array(n);
      this.tileStart0 = new Float64Array(n);
      this.tileStart1 = new Float64Array(n);
      this.tileEnd0 = new Float64Array(n);
      this.tileEnd1 = new Float64Array(n);
      changed = true;
    }
    this.tileCurves.length = n;
    let s0 = 0;
    let s1 = 0;
    let uniformStraight = n > 0;
    const dir0: CapytorioDirection = n > 0 ? tiles[0].dir : 0;
    const tier0 = n > 0 ? (tiles[0].tierMult ?? 1.0) : 1.0;

    for (let i = 0; i < n; i++) {
      const m = tiles[i];
      const curve = getCurve(m);
      if (this.tileCurves[i] !== curve || this.tileDirs[i] !== m.dir) {
        changed = true;
      }
      this.tileCurves[i] = curve;
      this.tileDirs[i] = m.dir;
      const a0 = getBeltLaneArcMeters(curve, 0);
      const a1 = getBeltLaneArcMeters(curve, 1);
      if (Math.abs(this.tileArc0[i] - a0) > 1e-6 || Math.abs(this.tileArc1[i] - a1) > 1e-6) {
        changed = true;
      }
      this.tileArc0[i] = a0;
      this.tileArc1[i] = a1;
      this.tileInvArc0[i] = 1.0 / a0;
      this.tileInvArc1[i] = 1.0 / a1;
      this.tileStart0[i] = s0;
      this.tileStart1[i] = s1;
      s0 += a0;
      s1 += a1;
      this.tileEnd0[i] = s0;
      this.tileEnd1[i] = s1;
      if (
        curve !== 'straight' ||
        m.dir !== dir0 ||
        Math.abs((m.tierMult ?? 1.0) - tier0) > 1e-4
      ) {
        uniformStraight = false;
      }
    }
    const nextUniformDir: CapytorioDirection | -1 = uniformStraight ? dir0 : -1;
    if (
      this.isUniformStraight !== uniformStraight ||
      this.uniformDir !== nextUniformDir ||
      Math.abs(this.uniformTierMult - tier0) > 1e-4
    ) {
      changed = true;
    }
    this.totalArc0 = s0;
    this.totalArc1 = s1;
    this.isUniformStraight = uniformStraight;
    this.uniformDir = nextUniformDir;
    this.uniformTierMult = tier0;
    this.initialized = true;
    if (changed) {
      this.dirtyFromExternal = true;
      this.gpuUploadRev = (this.gpuUploadRev + 1) | 0;
    }
  }

  /**
   * Detects external mutations (inserter pickup/drop, drill deposit, splitter push, direct test edits)
   * by fingerprinting live `tile.beltItems` counts and UID sum/XOR with zero allocations.
   */
  public hasExternalMutation(): boolean {
    if (this.dirtyFromExternal) return true;
    let total = 0;
    let uidSum = 0;
    let uidXor = 0;
    const tiles = this.tiles;
    for (let i = 0; i < tiles.length; i++) {
      const items = tiles[i].beltItems;
      const len = items.length;
      total += len;
      for (let k = 0; k < len; k++) {
        const u = items[k].uid;
        if (u === undefined) return true;
        uidSum = (uidSum + u) | 0;
        uidXor ^= u;
      }
    }
    return total !== this.syncedItemTotal || uidSum !== this.syncedUidSum || uidXor !== this.syncedUidXor;
  }

  /**
   * Ingests all items from `tiles[0..N-1].beltItems` into the gap-encoded lane queues.
   * Returns `false` if any item requires the per-tile legacy path (active sideGlide or non-head edgeProgress).
   */
  public ingestFromTiles(allocUid: () => number, allowHeadSpill = false): boolean {
    const tiles = this.tiles;
    const n = tiles.length;
    this.lane0.clear();
    this.lane1.clear();

    let totalItems = 0;
    let uidSum = 0;
    let uidXor = 0;
    for (let ti = 0; ti < n; ti++) {
      const m = tiles[ti];
      const items = m.beltItems;
      const len = items.length;
      if (len === 0) continue;
      totalItems += len;
      for (let bi = 0; bi < len; bi++) {
        const it = items[bi];
        if (it.sideGlideX !== undefined || it.sideGlideZ !== undefined) {
          this.dirtyFromExternal = true;
          return false;
        }
        if ((it.edgeProgress ?? 0) > 1e-5 && !(allowHeadSpill && ti === 0)) {
          this.dirtyFromExternal = true;
          return false;
        }
        if (it.uid === undefined) it.uid = allocUid();
        const u = it.uid;
        uidSum = (uidSum + u) | 0;
        uidXor ^= u;
      }
      // Ensure each tile's items are sorted highest-progress first (<= 8 items, insertion sort)
      for (let a = 1; a < len; a++) {
        const cur = items[a];
        let b = a - 1;
        while (b >= 0 && items[b].progress < cur.progress) {
          items[b + 1] = items[b];
          b--;
        }
        items[b + 1] = cur;
      }
    }

    if (totalItems === 0) {
      this.syncedItemTotal = 0;
      this.syncedUidSum = 0;
      this.syncedUidXor = 0;
      this.dirtyFromExternal = false;
      return true;
    }

    this.lane0.ensureCapacity(totalItems);
    this.lane1.ensureCapacity(totalItems);

    let prevS0 = 0;
    let prevS1 = 0;
    for (let ti = 0; ti < n; ti++) {
      const m = tiles[ti];
      const items = m.beltItems;
      const len = items.length;
      if (len === 0) continue;
      const a0 = this.tileArc0[ti];
      const a1 = this.tileArc1[ti];
      const st0 = this.tileStart0[ti];
      const st1 = this.tileStart1[ti];

      for (let bi = 0; bi < len; bi++) {
        const it = items[bi];
        const lane: 0 | 1 = it.lane === 1 ? 1 : 0;
        if (lane === 0) {
          const s = st0 + (1.0 - it.progress) * a0;
          const idx = this.lane0.count++;
          this.lane0.items[idx] = it;
          this.lane0.tileIdx[idx] = ti;
          this.lane0.movingFlag[idx] = 0;
          if (idx === 0) {
            this.lane0.gapsM[0] = Math.max(0, s);
            prevS0 = this.lane0.gapsM[0];
          } else {
            const minNextS = prevS0 + CAPYTORIO_BELT_ITEM_SPACING_M;
            const gap = s > minNextS ? s - minNextS : 0;
            this.lane0.gapsM[idx] = gap;
            prevS0 = minNextS + gap;
          }
        } else {
          const s = st1 + (1.0 - it.progress) * a1;
          const idx = this.lane1.count++;
          this.lane1.items[idx] = it;
          this.lane1.tileIdx[idx] = ti;
          this.lane1.movingFlag[idx] = 0;
          if (idx === 0) {
            this.lane1.gapsM[0] = Math.max(0, s);
            prevS1 = this.lane1.gapsM[0];
          } else {
            const minNextS = prevS1 + CAPYTORIO_BELT_ITEM_SPACING_M;
            const gap = s > minNextS ? s - minNextS : 0;
            this.lane1.gapsM[idx] = gap;
            prevS1 = minNextS + gap;
          }
        }
      }
    }

    this.lane0.tailS = prevS0;
    this.lane1.tailS = prevS1;
    this.lane0.recomputeFirstPosGap();
    this.lane1.recomputeFirstPosGap();
    this.syncedItemTotal = totalItems;
    this.syncedUidSum = uidSum;
    this.syncedUidXor = uidXor;
    this.dirtyFromExternal = false;
    return true;
  }

  /**
   * Incremental insertion when an item is dropped anywhere along a clean gap-encoded lane
   * (tail feed from upstream belt/splitter/tunnel, OR mid-line / head drop from drills, furnaces,
   * and inserters) without re-scanning or re-sorting every tile on the line.
   * Returns `false` if the line is dirty/uninitialized or the item overlaps an adjacent item
   * within spacing tolerance (caller falls back to `markExternalMutation()`).
   */
  public tryInsertItemIncremental(
    tileIdx: number,
    item: CapytorioBeltItem
  ): boolean {
    if (!this.initialized || this.dirtyFromExternal) return false;
    if (tileIdx < 0 || tileIdx >= this.tiles.length) return false;
    if (item.sideGlideX !== undefined || item.sideGlideZ !== undefined) return false;
    if ((item.edgeProgress ?? 0) > 1e-5) return false;
    if (item.uid === undefined) return false;

    const lane: 0 | 1 = item.lane === 1 ? 1 : 0;
    const q = lane === 0 ? this.lane0 : this.lane1;
    const arc = lane === 0 ? this.tileArc0[tileIdx] : this.tileArc1[tileIdx];
    const start = lane === 0 ? this.tileStart0[tileIdx] : this.tileStart1[tileIdx];
    const s = Math.max(0, start + (1.0 - item.progress) * arc);
    const count = q.count;

    if (count === 0) {
      q.ensureCapacity(1);
      q.items[0] = item;
      q.gapsM[0] = s;
      q.tileIdx[0] = tileIdx;
      q.movingFlag[0] = 0;
      q.count = 1;
      q.firstPosGapIdx = 1;
      q.tailS = s;
    } else {
      const minTailS = q.tailS + CAPYTORIO_BELT_ITEM_SPACING_M;
      if (s >= minTailS - 1e-4) {
        // O(1) tail append fast path
        const gap = s > minTailS ? s - minTailS : 0;
        q.ensureCapacity(count + 1);
        q.items[count] = item;
        q.gapsM[count] = gap;
        q.tileIdx[count] = tileIdx;
        q.movingFlag[count] = 0;
        q.count = count + 1;
        if (q.firstPosGapIdx >= count && gap <= 1e-7) {
          q.firstPosGapIdx = count + 1;
        }
        q.tailS = minTailS + gap;
      } else {
        // Locate exact insertion index `insertIdx` in cumulative-s order
        let curS = q.gapsM[0];
        let prevS = -Infinity;
        let insertIdx = count;
        for (let k = 0; k < count; k++) {
          if (k > 0) {
            prevS = curS;
            curS = prevS + CAPYTORIO_BELT_ITEM_SPACING_M + q.gapsM[k];
          }
          if (s < curS) {
            insertIdx = k;
            break;
          }
        }

        if (insertIdx === count) {
          // s was between tailS and tailS + SPACING - 1e-4 (overlap) -> fall back
          return false;
        }

        if (insertIdx === 0) {
          // Insert ahead of current head item
          const spaceAhead = curS - s;
          if (spaceAhead < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4) {
            return false;
          }
          const gapAfter = Math.max(0, spaceAhead - CAPYTORIO_BELT_ITEM_SPACING_M);
          q.ensureCapacity(count + 1);
          for (let i = count; i > 0; i--) {
            q.items[i] = q.items[i - 1];
            q.tileIdx[i] = q.tileIdx[i - 1];
            q.movingFlag[i] = q.movingFlag[i - 1];
            q.gapsM[i] = q.gapsM[i - 1];
          }
          q.items[0] = item;
          q.tileIdx[0] = tileIdx;
          q.movingFlag[0] = 0;
          q.gapsM[0] = s;
          q.gapsM[1] = gapAfter;
          q.count = count + 1;
          q.recomputeFirstPosGap();
        } else {
          // Insert strictly between `insertIdx - 1` (at prevS) and `insertIdx` (at curS)
          const minAllowedS = prevS + CAPYTORIO_BELT_ITEM_SPACING_M;
          if (s < minAllowedS - 1e-4) {
            return false;
          }
          const gapBefore = s > minAllowedS ? s - minAllowedS : 0;
          const placedS = minAllowedS + gapBefore;
          const spaceAfter = curS - placedS;
          if (spaceAfter < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4) {
            return false;
          }
          const gapAfter = Math.max(0, spaceAfter - CAPYTORIO_BELT_ITEM_SPACING_M);
          q.ensureCapacity(count + 1);
          for (let i = count; i > insertIdx; i--) {
            q.items[i] = q.items[i - 1];
            q.tileIdx[i] = q.tileIdx[i - 1];
            q.movingFlag[i] = q.movingFlag[i - 1];
            q.gapsM[i] = q.gapsM[i - 1];
          }
          q.items[insertIdx] = item;
          q.tileIdx[insertIdx] = tileIdx;
          q.movingFlag[insertIdx] = 0;
          q.gapsM[insertIdx] = gapBefore;
          q.gapsM[insertIdx + 1] = gapAfter;
          q.count = count + 1;
          q.recomputeFirstPosGap();
        }
      }
    }

    q.lastStoppedPrefixEnd = -1;
    this.syncedItemTotal++;
    this.syncedUidSum = (this.syncedUidSum + item.uid) | 0;
    this.syncedUidXor ^= item.uid;
    this.gpuUploadRev = (this.gpuUploadRev + 1) | 0;
    return true;
  }

  public tryAppendItemIncremental(
    tileIdx: number,
    item: CapytorioBeltItem
  ): boolean {
    return this.tryInsertItemIncremental(tileIdx, item);
  }

  /**
   * Incremental removal when an inserter picks up a single item from a clean gap-encoded lane,
   * preserving exact cumulative gaps without re-ingesting all tiles on the line.
   */
  public tryRemoveItemIncremental(item: CapytorioBeltItem): boolean {
    if (!this.initialized || this.dirtyFromExternal) return false;
    if (item.uid === undefined) return false;

    const lane: 0 | 1 = item.lane === 1 ? 1 : 0;
    const q = lane === 0 ? this.lane0 : this.lane1;
    const count = q.count;
    let found = -1;
    for (let i = 0; i < count; i++) {
      if (q.items[i] === item) {
        found = i;
        break;
      }
    }
    if (found < 0) return false;

    const newCount = count - 1;
    if (newCount === 0) {
      q.items[0] = null;
      q.count = 0;
      q.firstPosGapIdx = 0;
      q.lastMovingCount = 0;
      q.lastStoppedPrefixEnd = -1;
      q.tailS = 0;
    } else if (found === newCount) {
      // Removed tail item: shrink tailS by its spacing + gap
      q.tailS = Math.max(0, q.tailS - (CAPYTORIO_BELT_ITEM_SPACING_M + q.gapsM[found]));
      q.items[newCount] = null;
      q.count = newCount;
      if (q.firstPosGapIdx > newCount) q.firstPosGapIdx = newCount;
      q.lastStoppedPrefixEnd = -1;
    } else {
      // Absorb removed item's spacing + gap into the next trailing item's gap
      const mergedGap =
        found === 0
          ? q.gapsM[0] + CAPYTORIO_BELT_ITEM_SPACING_M + q.gapsM[1]
          : q.gapsM[found] + CAPYTORIO_BELT_ITEM_SPACING_M + q.gapsM[found + 1];
      for (let i = found; i < newCount; i++) {
        q.items[i] = q.items[i + 1];
        q.tileIdx[i] = q.tileIdx[i + 1];
        q.movingFlag[i] = q.movingFlag[i + 1];
        q.gapsM[i] = i === found ? mergedGap : q.gapsM[i + 1];
      }
      q.items[newCount] = null;
      q.count = newCount;
      q.recomputeFirstPosGap();
      q.lastStoppedPrefixEnd = -1;
    }

    this.syncedItemTotal = Math.max(0, this.syncedItemTotal - 1);
    this.syncedUidSum = (this.syncedUidSum - item.uid) | 0;
    this.syncedUidXor ^= item.uid;
    this.gpuUploadRev = (this.gpuUploadRev + 1) | 0;
    return true;
  }
}

const _stepResultScratch: GapBeltStepResult = {
  handled: false,
  lineActive: false,
  awakeBeltTiles: 0,
};

function removeBeltItemFromTile(tile: CapytorioMachine, target: CapytorioBeltItem): void {
  const arr = tile.beltItems;
  const len = arr.length;
  if (len === 1 && arr[0] === target) {
    arr.length = 0;
    return;
  }
  for (let i = 0; i < len; i++) {
    if (arr[i] === target) {
      for (let j = i; j < len - 1; j++) {
        arr[j] = arr[j + 1];
      }
      arr.length = len - 1;
      return;
    }
  }
}

function findTileIndexForS(
  s: number,
  tileEnd: Float64Array,
  n: number,
  hintIdx: number
): number {
  let idx = hintIdx < 0 ? 0 : hintIdx >= n ? n - 1 : hintIdx;
  while (idx > 0 && s < tileEnd[idx - 1]) {
    idx--;
  }
  while (idx < n - 1 && s >= tileEnd[idx]) {
    idx++;
  }
  return idx;
}

function computeHeadLaneLimits(
  headTile: CapytorioMachine,
  headArc0: number,
  headArc1: number,
  hooks: GapBeltHeadTransferHooks,
  outLimits: Float64Array
): void {
  const frontTarget = headTile._cachedFrontTarget ?? undefined;
  const isContinuous = Boolean(headTile._cachedIsContinuousBeltFront);
  const frontCurve = headTile._cachedFrontCurve ?? 'straight';
  const endFlush0 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / headArc0);
  const endFlush1 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / headArc1);

  let lane0Max: number;
  let lane1Max: number;

  if (isContinuous && frontTarget) {
    const isSplitterFront = frontTarget.type === 'splitter';
    const targetSplitSide = headTile._cachedFrontSplitterSide === 1 ? 1 : 0;
    const frontArc0 = isSplitterFront ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(frontCurve, 0);
    const frontArc1 = isSplitterFront ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(frontCurve, 1);
    const frontCap0 = isSplitterFront
      ? CAPYTORIO_BELT_ITEMS_PER_LANE
      : getBeltLaneCapacity(frontCurve, 0);
    const frontCap1 = isSplitterFront
      ? CAPYTORIO_BELT_ITEMS_PER_LANE
      : getBeltLaneCapacity(frontCurve, 1);

    let minFront0 = Infinity;
    let minFront1 = Infinity;
    let countFront0 = 0;
    let countFront1 = 0;
    const fItems = frontTarget.beltItems;
    for (let fi = 0; fi < fItems.length; fi++) {
      const fb = fItems[fi];
      if (isSplitterFront) {
        const fbSide: 0 | 1 =
          fb.splitterSide !== undefined ? fb.splitterSide : fb.lane === 1 ? 1 : 0;
        if (fbSide !== targetSplitSide) continue;
      }
      if ((fb.lane ?? 0) === 0) {
        countFront0++;
        if (fb.progress < minFront0) minFront0 = fb.progress;
      } else {
        countFront1++;
        if (fb.progress < minFront1) minFront1 = fb.progress;
      }
    }
    const tailM0 = minFront0 < Infinity ? minFront0 * frontArc0 : Infinity;
    const tailM1 = minFront1 < Infinity ? minFront1 * frontArc1 : Infinity;
    lane0Max =
      tailM0 < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront0 >= frontCap0
        ? Math.max(
            0,
            1.0 -
              Math.max(
                0,
                CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM0, CAPYTORIO_BELT_ITEM_SPACING_M)
              ) /
                headArc0
          )
        : 1.0;
    lane1Max =
      tailM1 < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront1 >= frontCap1
        ? Math.max(
            0,
            1.0 -
              Math.max(
                0,
                CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM1, CAPYTORIO_BELT_ITEM_SPACING_M)
              ) /
                headArc1
          )
        : 1.0;
  } else if (frontTarget) {
    lane0Max = hooks.computeSideLoadFeederLaneMax(
      frontTarget,
      headTile.gx,
      headTile.gz,
      0,
      headArc0,
      endFlush0
    );
    lane1Max = hooks.computeSideLoadFeederLaneMax(
      frontTarget,
      headTile.gx,
      headTile.gz,
      1,
      headArc1,
      endFlush1
    );
  } else {
    lane0Max = hooks.beltEndSpillEnabled ? 1.0 : endFlush0;
    lane1Max = hooks.beltEndSpillEnabled ? 1.0 : endFlush1;
  }

  outLimits[0] = lane0Max;
  outLimits[1] = lane1Max;
  outLimits[2] = endFlush0;
  outLimits[3] = endFlush1;
}

const _headLimitsScratch = new Float64Array(4);
const _afterHeadLimitsScratch = new Float64Array(4);
const _laneStepScratch = { moved: false, transferredOut: false, gpuDirty: false };

function stepSingleGapLane(
  state: GapTransportLineState,
  lane: 0 | 1,
  stepM: number,
  clampedDt: number,
  effectiveRate: number,
  headMaxAllow: number,
  endFlush: number,
  simTimeSec: number,
  frontTarget: CapytorioMachine | undefined,
  isContinuous: boolean,
  frontCurve: CapytorioBeltCurveShape,
  hooks: GapBeltHeadTransferHooks
): { moved: boolean; transferredOut: boolean; gpuDirty: boolean } {
  const q = lane === 0 ? state.lane0 : state.lane1;
  const count = q.count;
  if (count === 0) {
    _laneStepScratch.moved = false;
    _laneStepScratch.transferredOut = false;
    _laneStepScratch.gpuDirty = false;
    return _laneStepScratch;
  }

  const tiles = state.tiles;
  const n = tiles.length;
  const headTile = tiles[0];
  const tileArc = lane === 0 ? state.tileArc0 : state.tileArc1;
  const tileInvArc = lane === 0 ? state.tileInvArc0 : state.tileInvArc1;
  const tileStart = lane === 0 ? state.tileStart0 : state.tileStart1;
  const tileEnd = lane === 0 ? state.tileEnd0 : state.tileEnd1;
  const headArc = tileArc[0];
  const headInvArc = tileInvArc[0];
  const headMinS = Math.max(0, (1.0 - headMaxAllow) * headArc);

  const canHeadSpill =
    frontTarget === undefined &&
    hooks.beltEndSpillEnabled &&
    hooks.onSpillHeadItem !== undefined;

  // O(1) Fast Exit for completely backed-up / compressed lanes!
  const headItem = q.items[0]!;
  const headHasEdge = (headItem.edgeProgress ?? 0) > 1e-5;
  const headCanTryTransfer =
    (frontTarget !== undefined &&
      (isContinuous
        ? headMaxAllow >= 0.999 && q.gapsM[0] - stepM <= 0.005 * headArc
        : headMaxAllow >= endFlush - 0.005 && q.gapsM[0] - stepM <= (1.0 - (endFlush - 0.005)) * headArc)) ||
    (canHeadSpill && q.gapsM[0] - stepM <= 0.015 * headArc) ||
    headHasEdge;

  if (q.gapsM[0] <= headMinS + 1e-7 && q.firstPosGapIdx >= count && !headCanTryTransfer) {
    let gpuDirty = false;
    if (q.lastMovingCount !== 0) {
      for (let i = 0; i < count; i++) q.movingFlag[i] = 0;
      q.lastMovingCount = 0;
      q.lastStoppedPrefixEnd = count;
      q.gpuAnchorSimTimeSec = simTimeSec;
      gpuDirty = true;
    }
    _laneStepScratch.moved = false;
    _laneStepScratch.transferredOut = false;
    _laneStepScratch.gpuDirty = gpuDirty;
    return _laneStepScratch;
  }

  // Gap-encoded O(1) advancement!
  let moved = false;
  let gpuDirty = false;
  let transferredOut = false;

  const sameTickHead = headItem.sideGlideTick === hooks.simTickCounter;
  const effectiveHeadStep = sameTickHead ? 0 : stepM;
  const rawNextS0 = q.gapsM[0] - effectiveHeadStep;

  // 1. Advance head item up to headMinS (recording headAdvanceM)
  let remM = 0;
  let headAdvanceM = 0;
  let movedFromIdx = count;
  if (q.gapsM[0] > headMinS + 1e-7 && effectiveHeadStep > 0) {
    const avail = q.gapsM[0] - headMinS;
    if (effectiveHeadStep <= avail) {
      q.gapsM[0] -= effectiveHeadStep;
      headAdvanceM = effectiveHeadStep;
      moved = true;
      movedFromIdx = 0;
      remM = 0;
    } else {
      q.gapsM[0] = headMinS;
      headAdvanceM = avail;
      moved = true;
      movedFromIdx = 0;
      remM = effectiveHeadStep - avail;
    }
  } else {
    // Head is already clamped at headMinS
    remM = stepM;
    movedFromIdx = q.firstPosGapIdx;
  }

  // 2. Attempt head transfer out of tiles[0] into frontTarget OR open-ended spill BEFORE trailing gap compression
  //    so newly promoted trailing items advance cleanly by at most `stepM` with zero double-advance.
  let activeCount = count;
  let accepted = false;
  if (frontTarget) {
    if (headHasEdge) {
      headItem.edgeProgress = Math.max(0, (headItem.edgeProgress ?? 0) - clampedDt * 6.0);
      moved = true;
    }
    const curProg0 = 1.0 - q.gapsM[0] * headInvArc;
    const rawNextProg0 = 1.0 - rawNextS0 * headInvArc;
    if (isContinuous) {
      if (headMaxAllow >= 0.999 && (rawNextProg0 >= 1.0 || curProg0 >= 0.995)) {
        const frontArcMeters = getBeltLaneArcMeters(frontCurve, lane);
        const carryoverProg = Math.max(0.002, (rawNextProg0 - 1.0) * (headArc / frontArcMeters));
        accepted = hooks.tryAcceptItemIntoTarget(
          frontTarget,
          headItem.item,
          headTile.gx,
          headTile.gz,
          lane,
          carryoverProg,
          false,
          headItem.stackCount,
          headItem.spoilage01
        );
      }
    } else if (
      headMaxAllow >= endFlush - 0.005 &&
      (rawNextProg0 >= endFlush - 0.005 || curProg0 >= endFlush - 0.005)
    ) {
      const sideRemainM = (1.0 - rawNextProg0) * headArc;
      accepted = hooks.tryAcceptItemIntoTarget(
        frontTarget,
        headItem.item,
        headTile.gx,
        headTile.gz,
        lane,
        undefined,
        false,
        headItem.stackCount,
        headItem.spoilage01,
        sideRemainM
      );
    }
  } else if (canHeadSpill) {
    const curProg0 = 1.0 - q.gapsM[0] * headInvArc;
    if (curProg0 >= 0.99) {
      const pushedFromBehind =
        count > 1 &&
        q.tileIdx[1] === 0 &&
        1.0 - (q.gapsM[0] + CAPYTORIO_BELT_ITEM_SPACING_M + q.gapsM[1]) * headInvArc >= 0.65;
      const edgeRate = effectiveRate * (pushedFromBehind ? 3.2 : 2.1);
      const nextEdge = (headItem.edgeProgress ?? 0) + clampedDt * edgeRate;
      headItem.edgeProgress = nextEdge;
      headItem.squish = 0;
      moved = true;
      gpuDirty = true;
      if (nextEdge >= 1.0) {
        hooks.onSpillHeadItem!(
          headTile,
          state.tileCurves[0] ?? 'straight',
          lane,
          headItem,
          effectiveRate,
          pushedFromBehind
        );
        accepted = true;
      }
    } else if (headHasEdge) {
      headItem.edgeProgress = Math.max(0, (headItem.edgeProgress ?? 0) - clampedDt * 6.0);
      moved = true;
    }
  } else if (headHasEdge) {
    headItem.edgeProgress = Math.max(0, (headItem.edgeProgress ?? 0) - clampedDt * 6.0);
    moved = true;
  }

  if (accepted) {
    // Remove head item from its tile & pop from lane queue
    const oldHeadTileIdx = q.tileIdx[0];
    removeBeltItemFromTile(tiles[oldHeadTileIdx], headItem);
    const poppedUid = headItem.uid ?? 0;
    state.syncedUidSum = (state.syncedUidSum - poppedUid) | 0;
    state.syncedUidXor ^= poppedUid;
    const poppedS0 = q.gapsM[0];
    const newCount = count - 1;
    activeCount = newCount;
    if (newCount > 0) {
      const newHeadS = poppedS0 + CAPYTORIO_BELT_ITEM_SPACING_M + q.gapsM[1];
      const qItems = q.items;
      for (let i = 0; i < newCount; i++) {
        qItems[i] = qItems[i + 1];
      }
      qItems[newCount] = null;
      q.tileIdx.copyWithin(0, 1, count);
      q.movingFlag.copyWithin(0, 1, count);
      q.gapsM.copyWithin(0, 1, count);
      q.gapsM[0] = newHeadS;
      q.count = newCount;
      if (q.firstPosGapIdx > 1) {
        q.firstPosGapIdx--;
      } else {
        q.recomputeFirstPosGap();
      }

      // Advance newly promoted head item by the remaining unspent stepM into the freed space
      const remHeadStep = stepM - headAdvanceM;
      if (remHeadStep > 1e-7) {
        let afterMinS = headMinS;
        if (frontTarget) {
          if (!isContinuous) {
            const afterMax = hooks.computeSideLoadFeederLaneMax(
              frontTarget,
              headTile.gx,
              headTile.gz,
              lane,
              headArc,
              endFlush
            );
            afterMinS = Math.max(0, (1.0 - afterMax) * headArc);
          } else {
            computeHeadLaneLimits(
              headTile,
              state.tileArc0[0],
              state.tileArc1[0],
              hooks,
              _afterHeadLimitsScratch
            );
            const afterMax = lane === 0 ? _afterHeadLimitsScratch[0] : _afterHeadLimitsScratch[1];
            afterMinS = Math.max(0, (1.0 - afterMax) * headArc);
          }
        }
        const availAfter = Math.max(0, q.gapsM[0] - afterMinS);
        const extraAdv = remHeadStep <= availAfter ? remHeadStep : availAfter;
        q.gapsM[0] -= extraAdv;
        remM = remHeadStep - extraAdv;
        movedFromIdx = 0;
      } else {
        remM = 0;
      }
    } else {
      q.items[0] = null;
      q.count = 0;
      q.firstPosGapIdx = 0;
      q.lastMovingCount = 0;
      q.lastStoppedPrefixEnd = -1;
      q.tailS = 0;
      remM = 0;
    }
    // If frontTarget is in the same line (closed loop!), force re-ingest next tick so wrapped item joins tail
    if (
      frontTarget &&
      frontTarget._simBeltLineIdx !== undefined &&
      frontTarget._simBeltLineIdx === headTile._simBeltLineIdx
    ) {
      state.dirtyFromExternal = true;
    }
    transferredOut = true;
    moved = true;
    gpuDirty = true;
    q.gpuAnchorSimTimeSec = simTimeSec;
    if (headTile._lastWokeNeighborsTick !== hooks.simTickCounter || hooks.simTickCounter === 0) {
      wakeBeltTileNeighborsFast(headTile, hooks);
    }
  }

  // 3. Compress trailing positive gaps once with remaining `remM` (O(1) stops at first absorbing gap!)
  let stoppedPrefixEnd = remM > 1e-7 ? 1 : 0;
  if (remM > 1e-7 && activeCount > 1) {
    let idx = q.firstPosGapIdx < 1 ? 1 : q.firstPosGapIdx;
    while (idx < activeCount && remM > 1e-7) {
      const g = q.gapsM[idx];
      if (g > 1e-7) {
        if (g >= remM) {
          q.gapsM[idx] = g - remM;
          remM = 0;
          moved = true;
          stoppedPrefixEnd = idx;
          break;
        } else {
          remM -= g;
          q.gapsM[idx] = 0;
          moved = true;
          stoppedPrefixEnd = idx + 1;
        }
      } else {
        stoppedPrefixEnd = idx + 1;
      }
      idx++;
    }
    q.recomputeFirstPosGap();
    if (movedFromIdx > stoppedPrefixEnd) {
      movedFromIdx = stoppedPrefixEnd;
    }
  }

  // 4. Update moving flags & detect stall/unstall transitions for GPU shader
  if (activeCount > 0) {
    const nextMovingCount =
      !moved
        ? 0
        : stoppedPrefixEnd === 0
          ? activeCount
          : Math.max(0, activeCount - stoppedPrefixEnd);
    const movingCountChanged = nextMovingCount !== q.lastMovingCount;
    if (movingCountChanged) {
      q.lastMovingCount = nextMovingCount;
      q.gpuAnchorSimTimeSec = simTimeSec;
      gpuDirty = true;
    }
    const effectiveStoppedEnd = moved ? stoppedPrefixEnd : activeCount;
    if (movingCountChanged || transferredOut || effectiveStoppedEnd !== q.lastStoppedPrefixEnd) {
      const mFlag = q.movingFlag;
      for (let i = 0; i < activeCount; i++) {
        mFlag[i] = i >= effectiveStoppedEnd ? 1 : 0;
      }
      q.lastStoppedPrefixEnd = effectiveStoppedEnd;
    }
  }

  // Sync updated `progress` and tile membership ONLY for items that moved (or all when movedFromIdx === 0)
  const finalCount = q.count;
  if (moved && finalCount > 0) {
    const qGaps = q.gapsM;
    const qItems = q.items;
    const qTileIdx = q.tileIdx;
    let s = qGaps[0];
    const startSync = transferredOut ? 0 : movedFromIdx;
    const tickNow = hooks.simTickCounter;
    let loopStart = startSync;
    if (startSync === 0) {
      const item = qItems[0]!;
      const oldTi = qTileIdx[0];
      const oldSt = tileStart[oldTi];
      if (s >= oldSt) {
        const rawProg = 1.0 - (s - oldSt) * tileInvArc[oldTi];
        item.progress = rawProg <= 0 ? 0 : rawProg >= 1 ? 1 : rawProg;
        if (item.squish !== 0) item.squish = 0;
      } else {
        const newTi =
          oldTi > 0 && s >= tileStart[oldTi - 1]
            ? oldTi - 1
            : findTileIndexForS(s, tileEnd, n, oldTi);
        const rawProg = 1.0 - (s - tileStart[newTi]) * tileInvArc[newTi];
        item.progress = rawProg <= 0 ? 0 : rawProg >= 1 ? 1 : rawProg;
        if (item.squish !== 0) item.squish = 0;
        if (newTi !== oldTi) {
          const oldTile = tiles[oldTi];
          const newTile = tiles[newTi];
          removeBeltItemFromTile(oldTile, item);
          newTile.beltItems.push(item);
          qTileIdx[0] = newTi;
          if (newTile._lastWokeNeighborsTick !== tickNow || tickNow === 0) {
            wakeBeltTileNeighborsFast(newTile, hooks);
          }
          if (oldTile._lastWokeNeighborsTick !== tickNow || tickNow === 0) {
            wakeBeltTileNeighborsFast(oldTile, hooks);
          }
        }
      }
      loopStart = 1;
    } else {
      // Fast-forward cumulative `s` up to `startSync`
      for (let i = 1; i < startSync && i < finalCount; i++) {
        s += CAPYTORIO_BELT_ITEM_SPACING_M + qGaps[i];
      }
    }
    for (let i = loopStart; i < finalCount; i++) {
      s += CAPYTORIO_BELT_ITEM_SPACING_M + qGaps[i];
      const item = qItems[i]!;
      const oldTi = qTileIdx[i];
      const oldSt = tileStart[oldTi];
      if (s >= oldSt) {
        const rawProg = 1.0 - (s - oldSt) * tileInvArc[oldTi];
        item.progress = rawProg <= 0 ? 0 : rawProg >= 1 ? 1 : rawProg;
        if (item.squish !== 0) item.squish = 0;
      } else {
        const newTi =
          oldTi > 0 && s >= tileStart[oldTi - 1]
            ? oldTi - 1
            : findTileIndexForS(s, tileEnd, n, oldTi);
        const rawProg = 1.0 - (s - tileStart[newTi]) * tileInvArc[newTi];
        item.progress = rawProg <= 0 ? 0 : rawProg >= 1 ? 1 : rawProg;
        if (item.squish !== 0) item.squish = 0;
        if (newTi !== oldTi) {
          const oldTile = tiles[oldTi];
          const newTile = tiles[newTi];
          removeBeltItemFromTile(oldTile, item);
          newTile.beltItems.push(item);
          qTileIdx[i] = newTi;
          // Wake O(1) cached neighbors (including radius-2 long-handed inserters) on both entered & vacated tiles
          if (newTile._lastWokeNeighborsTick !== tickNow || tickNow === 0) {
            wakeBeltTileNeighborsFast(newTile, hooks);
          }
          if (oldTile._lastWokeNeighborsTick !== tickNow || tickNow === 0) {
            wakeBeltTileNeighborsFast(oldTile, hooks);
          }
        }
      }
    }
    q.tailS = s;
  }

  _laneStepScratch.moved = moved;
  _laneStepScratch.transferredOut = transferredOut;
  _laneStepScratch.gpuDirty = gpuDirty;
  return _laneStepScratch;
}

function wakeBeltTileNeighborsFast(tile: CapytorioMachine, hooks: GapBeltHeadTransferHooks): void {
  const tickNow = hooks.simTickCounter;
  const wakeRev = hooks.wakeCacheEpoch;
  if (wakeRev !== undefined) {
    if (tile._noWakeNeighborsTopoRev === wakeRev) {
      tile._lastWokeNeighborsTick = tickNow;
      if (tile._simAwake === false) {
        tile._simAwake = true;
        tile._simIdleTicks = 0;
      }
      return;
    }
    if (tile._lastWokeNeighborsTopoRev === wakeRev && tile._cachedWakeNeighbors) {
      tile._lastWokeNeighborsTick = tickNow;
      if (tile._simAwake === false) {
        tile._simAwake = true;
        tile._simIdleTicks = 0;
      }
      const neighbors = tile._cachedWakeNeighbors;
      const selfBeltLineIdx = tile._simBeltLineIdx;
      const lines = hooks.beltTransportLines;
      for (let i = 0; i < neighbors.length; i++) {
        const nb = neighbors[i];
        if (
          selfBeltLineIdx !== undefined &&
          selfBeltLineIdx >= 0 &&
          nb.type === 'belt' &&
          nb._simBeltLineIdx === selfBeltLineIdx
        ) {
          continue;
        }
        if (nb._simAwake === false) {
          nb._simAwake = true;
          nb._simIdleTicks = 0;
        }
        if (nb.type === 'belt' && nb._simBeltLineIdx !== undefined && lines) {
          const line = lines[nb._simBeltLineIdx];
          if (line && line.sleeping) {
            line.sleeping = false;
            line.idleTicks = 0;
          }
        }
      }
      return;
    }
  }
  hooks.wakeMachineAndNeighbors(tile);
}

/**
 * Steps a contiguous `GapTransportLineState` using Factorio-style gap-encoded O(1) advancement.
 * Falls back cleanly (`handled: false`) for ticks with active dog jams, circuit-disabled tiles,
 * uphill slope speed mismatches, open-end spill-off, or in-progress side-load glides.
 */
export function stepGapEncodedTransportLine(
  state: GapTransportLineState,
  clampedDt: number,
  beltRate: number,
  simTimeSec: number,
  hasActiveDogs: boolean,
  isTileJammed: (m: CapytorioMachine) => boolean,
  getSlopeSpeedMult: (m: CapytorioMachine) => number,
  getCurve: (m: CapytorioMachine) => CapytorioBeltCurveShape,
  hooks: GapBeltHeadTransferHooks
): GapBeltStepResult {
  const tiles = state.tiles;
  const n = tiles.length;
  if (n === 0) {
    _stepResultScratch.handled = true;
    _stepResultScratch.lineActive = false;
    _stepResultScratch.awakeBeltTiles = 0;
    return _stepResultScratch;
  }

  if (!state.initialized) {
    state.configureGeometry(getCurve);
  }

  // Fast pre-check: ensureBeltTransportLines already guarantees uniform tierMult & slopeSpeedMult per line.
  // Reject ticks with circuit disable, active dog jams, or unhandled open-end spill in an O(tiles) pass (S-5, S-17).
  const headTile = tiles[0];
  const headTier = headTile.tierMult ?? 1.0;
  const headSlope =
    hooks.beltSlopeRev !== undefined && headTile._cachedBeltSlopeRev === hooks.beltSlopeRev
      ? (headTile._cachedBeltSlopeSpeedMult ?? 1.0)
      : getSlopeSpeedMult(headTile);
  const frontTarget = headTile._cachedFrontTarget ?? undefined;
  const allowHeadSpill = !frontTarget && hooks.beltEndSpillEnabled && hooks.onSpillHeadItem !== undefined;
  if (hooks.beltEndSpillEnabled && !frontTarget && !hooks.onSpillHeadItem) {
    state.markExternalMutation();
    _stepResultScratch.handled = false;
    return _stepResultScratch;
  }

  let totalTileItems = 0;
  if (!hasActiveDogs && hooks.hasCircuitWires === false) {
    for (let i = 0; i < n; i++) {
      totalTileItems += tiles[i].beltItems.length;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const m = tiles[i];
      if (m.circuitEnabled === false) {
        state.markExternalMutation();
        _stepResultScratch.handled = false;
        return _stepResultScratch;
      }
      if (hasActiveDogs && isTileJammed(m)) {
        state.markExternalMutation();
        _stepResultScratch.handled = false;
        return _stepResultScratch;
      }
      totalTileItems += m.beltItems.length;
    }
    if (hasActiveDogs && frontTarget && isTileJammed(frontTarget)) {
      state.markExternalMutation();
      _stepResultScratch.handled = false;
      return _stepResultScratch;
    }
  }

  // O(1) empty-line fast exit (zero ingest/lane work)
  if (totalTileItems === 0 && !state.dirtyFromExternal && state.syncedItemTotal === 0) {
    state.lastStepBeltRateTilesPerSec = beltRate * headTier * headSlope;
    state.lastSimTimeSec = simTimeSec;
    _stepResultScratch.handled = true;
    _stepResultScratch.lineActive = false;
    _stepResultScratch.awakeBeltTiles = 0;
    return _stepResultScratch;
  }

  // Re-ingest only when explicitly marked externally mutated or tile item count changed (S-5)
  const needsIngest = state.dirtyFromExternal || totalTileItems !== state.syncedItemTotal;
  if (needsIngest) {
    if (!state.ingestFromTiles(hooks.allocBeltItemUid, allowHeadSpill)) {
      _stepResultScratch.handled = false;
      return _stepResultScratch;
    }
    state.gpuUploadRev = (state.gpuUploadRev + 1) | 0;
  }

  const hasLane0 = state.lane0.count > 0;
  const hasLane1 = state.lane1.count > 0;
  if (!hasLane0 && !hasLane1) {
    state.lastStepBeltRateTilesPerSec = beltRate * headTier * headSlope;
    state.lastSimTimeSec = simTimeSec;
    _stepResultScratch.handled = true;
    _stepResultScratch.lineActive = false;
    _stepResultScratch.awakeBeltTiles = 0;
    return _stepResultScratch;
  }

  const effectiveRate = beltRate * headTier * headSlope;
  if (Math.abs(effectiveRate - state.lastStepBeltRateTilesPerSec) > 1e-4) {
    state.lastStepBeltRateTilesPerSec = effectiveRate;
    state.gpuUploadRev = (state.gpuUploadRev + 1) | 0;
  }
  state.lastSimTimeSec = simTimeSec;

  const stepM = clampedDt * effectiveRate * CAPYTORIO_TILE_SIZE;
  let lim0: number;
  let lim1: number;
  let flush0: number;
  let flush1: number;
  let isContinuous = false;
  let frontCurve: CapytorioBeltCurveShape = 'straight';
  if (frontTarget !== undefined) {
    computeHeadLaneLimits(headTile, state.tileArc0[0], state.tileArc1[0], hooks, _headLimitsScratch);
    lim0 = _headLimitsScratch[0];
    lim1 = _headLimitsScratch[1];
    flush0 = _headLimitsScratch[2];
    flush1 = _headLimitsScratch[3];
    isContinuous = Boolean(headTile._cachedIsContinuousBeltFront);
    if (isContinuous) {
      frontCurve = headTile._cachedFrontCurve ?? 'straight';
    }
  } else {
    flush0 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M * state.tileInvArc0[0]);
    flush1 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M * state.tileInvArc1[0]);
    lim0 = hooks.beltEndSpillEnabled ? 1.0 : flush0;
    lim1 = hooks.beltEndSpillEnabled ? 1.0 : flush1;
  }

  let r0Moved = false;
  let r0Transferred = false;
  let r0GpuDirty = false;
  if (hasLane0) {
    const r0 = stepSingleGapLane(
      state,
      0,
      stepM,
      clampedDt,
      effectiveRate,
      lim0,
      flush0,
      simTimeSec,
      frontTarget,
      isContinuous,
      frontCurve,
      hooks
    );
    r0Moved = r0.moved;
    r0Transferred = r0.transferredOut;
    r0GpuDirty = r0.gpuDirty;
  }

  let r1Moved = false;
  let r1Transferred = false;
  let r1GpuDirty = false;
  if (hasLane1) {
    const r1 = stepSingleGapLane(
      state,
      1,
      stepM,
      clampedDt,
      effectiveRate,
      lim1,
      flush1,
      simTimeSec,
      frontTarget,
      isContinuous,
      frontCurve,
      hooks
    );
    r1Moved = r1.moved;
    r1Transferred = r1.transferredOut;
    r1GpuDirty = r1.gpuDirty;
  }

  if (r0GpuDirty || r1GpuDirty) {
    state.gpuUploadRev = (state.gpuUploadRev + 1) | 0;
  }

  const totalRemaining = state.lane0.count + state.lane1.count;
  state.syncedItemTotal = totalRemaining;

  _stepResultScratch.handled = true;
  _stepResultScratch.lineActive = r0Moved || r1Moved || r0Transferred || r1Transferred;
  _stepResultScratch.awakeBeltTiles = totalRemaining > 0 ? n : 0;
  return _stepResultScratch;
}
