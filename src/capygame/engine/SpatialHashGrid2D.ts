/**
 * Zero-allocation 2D uniform spatial hash grid & packed numeric tile coordinate helpers.
 *
 * Designed for 60 FPS hot paths across Forest Games (`PhysicsWorldBridge` static circles/OBBs)
 * and Capytorio (spilled items, Sausage Dogs, fallen trees, hero/vehicle broadphases).
 *
 * - O(1) `clear()` via monotonic stamp bump (zero `.fill()` work on sparse frames).
 * - Built-in deduplication via per-query stamp so multi-cell AABBs are visited at most once.
 * - Zero heap allocations after warmup; typed arrays grow on demand if capacity expands.
 */

export const PACKED_TILE_COORD_BIAS = 32768;
export const PACKED_TILE_COORD_STRIDE = 65536;

/**
 * Packs integer tile coordinates `(gx, gz)` in `[-32768, 32767]` into a single exact JS number,
 * eliminating per-lookup `${gx},${gz}` template-string allocations in simulation & collision loops.
 */
export function packNumericTileKey(gx: number, gz: number): number {
  return (gx + PACKED_TILE_COORD_BIAS) * PACKED_TILE_COORD_STRIDE + (gz + PACKED_TILE_COORD_BIAS);
}

export class SpatialHashGrid2D {
  private readonly invCellSize: number;
  private readonly bucketMask: number;
  private readonly bucketHead: Int32Array;
  private readonly bucketStamp: Uint32Array;
  private curClearStamp = 1;

  // Flat intrusive linked-list node pool (each insertion consumes 1 node)
  private nodeItemIdx: Int32Array;
  private nodeNext: Int32Array;
  private nodeCount = 0;

  // Per-item query deduplication stamp
  private itemVisitStamp: Uint32Array;
  private curQueryStamp = 1;

  public constructor(
    cellSize: number = 8.0,
    bucketCountPowerOfTwo: number = 1024,
    initialNodeCapacity: number = 256,
    initialItemCapacity: number = 256
  ) {
    const safeCell = Number.isFinite(cellSize) && cellSize > 0.1 ? cellSize : 8.0;
    this.invCellSize = 1 / safeCell;
    // Clamp to power of two
    let buckets = 64;
    while (buckets < bucketCountPowerOfTwo && buckets < 16384) buckets <<= 1;
    this.bucketMask = buckets - 1;
    this.bucketHead = new Int32Array(buckets).fill(-1);
    this.bucketStamp = new Uint32Array(buckets);

    const safeNodes = Math.max(64, initialNodeCapacity);
    this.nodeItemIdx = new Int32Array(safeNodes);
    this.nodeNext = new Int32Array(safeNodes);

    const safeItems = Math.max(64, initialItemCapacity);
    this.itemVisitStamp = new Uint32Array(safeItems);
  }

  public getEntryCount(): number {
    return this.nodeCount;
  }

  /**
   * O(1) reset between rebuilds using a monotonic generation stamp.
   */
  public clear(): void {
    this.nodeCount = 0;
    this.curClearStamp = (this.curClearStamp + 1) >>> 0;
    if (this.curClearStamp === 0) {
      this.bucketStamp.fill(0);
      this.curClearStamp = 1;
    }
  }

  private hashCell(cx: number, cz: number): number {
    return ((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0) & this.bucketMask;
  }

  private ensureNodeCapacity(needed: number): void {
    if (needed <= this.nodeItemIdx.length) return;
    let nextCap = this.nodeItemIdx.length;
    while (nextCap < needed) nextCap <<= 1;
    const nextItems = new Int32Array(nextCap);
    nextItems.set(this.nodeItemIdx);
    const nextLinks = new Int32Array(nextCap);
    nextLinks.set(this.nodeNext);
    this.nodeItemIdx = nextItems;
    this.nodeNext = nextLinks;
  }

  private ensureItemCapacity(itemIdx: number): void {
    if (itemIdx < this.itemVisitStamp.length) return;
    let nextCap = this.itemVisitStamp.length;
    while (nextCap <= itemIdx) nextCap <<= 1;
    const nextStamps = new Uint32Array(nextCap);
    nextStamps.set(this.itemVisitStamp);
    this.itemVisitStamp = nextStamps;
  }

  private insertIntoCell(itemIdx: number, cx: number, cz: number): void {
    const b = this.hashCell(cx, cz);
    const nodeIdx = this.nodeCount++;
    if (nodeIdx >= this.nodeItemIdx.length) {
      this.ensureNodeCapacity(nodeIdx + 1);
    }
    const prevHead = this.bucketStamp[b] === this.curClearStamp ? this.bucketHead[b] : -1;
    this.nodeItemIdx[nodeIdx] = itemIdx;
    this.nodeNext[nodeIdx] = prevHead;
    this.bucketHead[b] = nodeIdx;
    this.bucketStamp[b] = this.curClearStamp;
  }

  public insertPoint(itemIdx: number, x: number, z: number): void {
    this.ensureItemCapacity(itemIdx);
    const cx = Math.floor(x * this.invCellSize);
    const cz = Math.floor(z * this.invCellSize);
    this.insertIntoCell(itemIdx, cx, cz);
  }

  public insertAabb(
    itemIdx: number,
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number
  ): void {
    this.ensureItemCapacity(itemIdx);
    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCz = Math.floor(minZ * this.invCellSize);
    const maxCz = Math.floor(maxZ * this.invCellSize);
    // Guard against pathological huge AABBs spanning thousands of cells
    const spanX = maxCx - minCx + 1;
    const spanZ = maxCz - minCz + 1;
    if (spanX * spanZ > 256) {
      // Clamp to 16x16 centered around midpoint so degenerate coords never blow memory
      const midCx = (minCx + maxCx) >> 1;
      const midCz = (minCz + maxCz) >> 1;
      for (let cz = midCz - 7; cz <= midCz + 8; cz++) {
        for (let cx = midCx - 7; cx <= midCx + 8; cx++) {
          this.insertIntoCell(itemIdx, cx, cz);
        }
      }
      return;
    }
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        this.insertIntoCell(itemIdx, cx, cz);
      }
    }
  }

  /**
   * Queries all unique `itemIdx` entries overlapping `[minX..maxX] x [minZ..maxZ]`.
   * If `visitor` returns `false`, iteration stops immediately (early-out).
   */
  public queryRect(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    visitor: (itemIdx: number) => boolean | void
  ): void {
    if (this.nodeCount === 0) return;
    this.curQueryStamp = (this.curQueryStamp + 1) >>> 0;
    if (this.curQueryStamp === 0) {
      this.itemVisitStamp.fill(0);
      this.curQueryStamp = 1;
    }
    const qStamp = this.curQueryStamp;
    const clearStamp = this.curClearStamp;
    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCz = Math.floor(minZ * this.invCellSize);
    const maxCz = Math.floor(maxZ * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const b = this.hashCell(cx, cz);
        if (this.bucketStamp[b] !== clearStamp) continue;
        let nodeIdx = this.bucketHead[b];
        while (nodeIdx !== -1) {
          const itemIdx = this.nodeItemIdx[nodeIdx];
          if (this.itemVisitStamp[itemIdx] !== qStamp) {
            this.itemVisitStamp[itemIdx] = qStamp;
            if (visitor(itemIdx) === false) return;
          }
          nodeIdx = this.nodeNext[nodeIdx];
        }
      }
    }
  }

  /**
   * Appends all unique `itemIdx` entries overlapping `[minX..maxX] x [minZ..maxZ]` into `outIndices`
   * without requiring a per-call closure allocation! Returns the number of matches written.
   */
  public queryRectInto(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    outIndices: number[]
  ): number {
    outIndices.length = 0;
    if (this.nodeCount === 0) return 0;
    this.curQueryStamp = (this.curQueryStamp + 1) >>> 0;
    if (this.curQueryStamp === 0) {
      this.itemVisitStamp.fill(0);
      this.curQueryStamp = 1;
    }
    const qStamp = this.curQueryStamp;
    const clearStamp = this.curClearStamp;
    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCz = Math.floor(minZ * this.invCellSize);
    const maxCz = Math.floor(maxZ * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const b = this.hashCell(cx, cz);
        if (this.bucketStamp[b] !== clearStamp) continue;
        let nodeIdx = this.bucketHead[b];
        while (nodeIdx !== -1) {
          const itemIdx = this.nodeItemIdx[nodeIdx];
          if (this.itemVisitStamp[itemIdx] !== qStamp) {
            this.itemVisitStamp[itemIdx] = qStamp;
            outIndices.push(itemIdx);
          }
          nodeIdx = this.nodeNext[nodeIdx];
        }
      }
    }
    return outIndices.length;
  }
}
