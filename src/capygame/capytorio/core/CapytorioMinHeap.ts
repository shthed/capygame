/**
 * Shared zero-allocation binary min-heap primitives for Capytorio pathfinders
 * (Belt Planner, Hero Pathfinder, Sausage Dog Pathfinder, Rail Network, and Rail Planner).
 *
 * Pure leaf module with zero runtime imports so it lives cleanly inside
 * `feature-capytorio-networks` / `worker-capytorio-networks` with zero chunk cycles.
 */

/**
 * Dynamic-grow primitive `(id, score)` min-heap backed by parallel typed arrays.
 * Designed for A* searches using packed integer state IDs and lazy duplicate skipping.
 */
export class NumericMinHeap {
  private ids: Int32Array;
  private scores: Float64Array;
  private _size = 0;

  constructor(initialCapacity = 256) {
    const cap = Math.max(16, initialCapacity | 0);
    this.ids = new Int32Array(cap);
    this.scores = new Float64Array(cap);
  }

  public get size(): number {
    return this._size;
  }

  /** Zero-allocation reset for module-scoped scratch reuse across pathfinding queries. */
  public reset(): void {
    this._size = 0;
  }

  public push(id: number, score: number): void {
    let i = this._size;
    if (i >= this.ids.length) {
      const nextCap = this.ids.length * 2;
      const nextIds = new Int32Array(nextCap);
      const nextScores = new Float64Array(nextCap);
      nextIds.set(this.ids);
      nextScores.set(this.scores);
      this.ids = nextIds;
      this.scores = nextScores;
    }
    const ids = this.ids;
    const scores = this.scores;
    this._size = i + 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (scores[parent] <= score) break;
      ids[i] = ids[parent];
      scores[i] = scores[parent];
      i = parent;
    }
    ids[i] = id;
    scores[i] = score;
  }

  public pop(): number {
    const n = this._size;
    if (n === 0) return -1;
    const ids = this.ids;
    const scores = this.scores;
    const topId = ids[0];
    const nextSize = n - 1;
    this._size = nextSize;
    if (nextSize === 0) return topId;

    const lastId = ids[nextSize];
    const lastScore = scores[nextSize];
    let i = 0;
    const half = nextSize >> 1;
    while (i < half) {
      let child = (i << 1) + 1;
      const right = child + 1;
      if (right < nextSize && scores[right] < scores[child]) {
        child = right;
      }
      if (lastScore <= scores[child]) break;
      ids[i] = ids[child];
      scores[i] = scores[child];
      i = child;
    }
    ids[i] = lastId;
    scores[i] = lastScore;
    return topId;
  }
}

/**
 * Fixed-capacity indexed binary min-heap supporting O(log n) in-place decrease-key
 * over caller-owned score buffers (`Float32Array` or `Float64Array`).
 * Used by grid A* pathfinders (`CapytorioHeroPathfinder`, `CapytorioDogPathfinder`).
 */
export class IndexedMinHeap {
  public readonly heapCell: Int32Array;
  public readonly heapPos: Int32Array;
  public readonly scores: Float32Array | Float64Array;
  private _size = 0;

  constructor(capacity: number, scores?: Float32Array | Float64Array) {
    const cap = Math.max(1, capacity | 0);
    this.heapCell = new Int32Array(cap);
    this.heapPos = new Int32Array(cap);
    this.scores = scores ?? new Float32Array(cap);
  }

  public get size(): number {
    return this._size;
  }

  public reset(): void {
    this._size = 0;
  }

  public push(cellId: number, score?: number): void {
    if (score !== undefined) {
      this.scores[cellId] = score;
    }
    const idx = this._size++;
    this.heapCell[idx] = cellId;
    this.heapPos[cellId] = idx;
    this.siftUp(idx);
  }

  public decreaseKey(cellId: number, score?: number): void {
    if (score !== undefined) {
      this.scores[cellId] = score;
    }
    this.siftUp(this.heapPos[cellId]);
  }

  public pushOrDecrease(cellId: number, alreadyInHeap: boolean, score?: number): void {
    if (alreadyInHeap) {
      this.decreaseKey(cellId, score);
    } else {
      this.push(cellId, score);
    }
  }

  public pop(): number {
    const n = this._size;
    if (n === 0) return -1;
    const cells = this.heapCell;
    const pos = this.heapPos;
    const topCell = cells[0];
    const nextSize = n - 1;
    this._size = nextSize;
    if (nextSize > 0) {
      const movedCell = cells[nextSize];
      cells[0] = movedCell;
      pos[movedCell] = 0;
      this.siftDown(0);
    }
    return topCell;
  }

  private siftUp(idx: number): void {
    const cells = this.heapCell;
    const pos = this.heapPos;
    const scores = this.scores;
    const cell = cells[idx];
    const score = scores[cell];
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      const parentCell = cells[parent];
      if (score >= scores[parentCell]) break;
      cells[idx] = parentCell;
      pos[parentCell] = idx;
      idx = parent;
    }
    cells[idx] = cell;
    pos[cell] = idx;
  }

  private siftDown(idx: number): void {
    const cells = this.heapCell;
    const pos = this.heapPos;
    const scores = this.scores;
    const n = this._size;
    const cell = cells[idx];
    const score = scores[cell];
    const half = n >> 1;
    while (idx < half) {
      let child = (idx << 1) + 1;
      let childCell = cells[child];
      let childScore = scores[childCell];
      const right = child + 1;
      if (right < n) {
        const rightCell = cells[right];
        const rightScore = scores[rightCell];
        if (rightScore < childScore) {
          child = right;
          childCell = rightCell;
          childScore = rightScore;
        }
      }
      if (score <= childScore) break;
      cells[idx] = childCell;
      pos[childCell] = idx;
      idx = child;
    }
    cells[idx] = cell;
    pos[cell] = idx;
  }
}

/**
 * Reusable generic object min-heap keyed by numeric `score`.
 * Null-clears slots on `pop()` and `reset()` so scratch instances never retain stale objects.
 */
export class ObjectMinHeap<T> {
  private readonly items: (T | undefined)[] = [];
  private scores: Float64Array;
  private _size = 0;

  constructor(initialCapacity = 128) {
    this.scores = new Float64Array(Math.max(16, initialCapacity | 0));
  }

  public get size(): number {
    return this._size;
  }

  public reset(): void {
    const items = this.items;
    for (let i = 0; i < this._size; i++) {
      items[i] = undefined;
    }
    this._size = 0;
  }

  public push(item: T, score: number): void {
    let i = this._size;
    if (i >= this.scores.length) {
      const nextScores = new Float64Array(this.scores.length * 2);
      nextScores.set(this.scores);
      this.scores = nextScores;
    }
    const items = this.items;
    const scores = this.scores;
    this._size = i + 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (scores[parent] <= score) break;
      items[i] = items[parent];
      scores[i] = scores[parent];
      i = parent;
    }
    items[i] = item;
    scores[i] = score;
  }

  public pop(): T | undefined {
    const n = this._size;
    if (n === 0) return undefined;
    const items = this.items;
    const scores = this.scores;
    const top = items[0];
    const nextSize = n - 1;
    this._size = nextSize;
    if (nextSize === 0) {
      items[0] = undefined;
      return top;
    }

    const lastItem = items[nextSize];
    const lastScore = scores[nextSize];
    items[nextSize] = undefined;
    let i = 0;
    const half = nextSize >> 1;
    while (i < half) {
      let child = (i << 1) + 1;
      const right = child + 1;
      if (right < nextSize && scores[right] < scores[child]) {
        child = right;
      }
      if (lastScore <= scores[child]) break;
      items[i] = items[child];
      scores[i] = scores[child];
      i = child;
    }
    items[i] = lastItem;
    scores[i] = lastScore;
    return top;
  }
}
