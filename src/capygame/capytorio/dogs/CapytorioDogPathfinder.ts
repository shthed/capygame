/**
 * Pure, zero-Three.js, zero-allocation weighted 8-directional A* grid pathfinder
 * for Capytorio Meadow Sausage Dogs.
 *
 * - Reuses module-scoped typed arrays with a monotonic search stamp so each query
 *   allocates zero heap objects and executes in < 0.25 ms.
 * - Uses a 3-tier tile classification:
 *   - `0` (`DOG_PATH_TILE_OPEN`): open dry ground / belts / splitters / tunnels (cost 1.0)
 *   - `1` (`DOG_PATH_TILE_SEAM_FALLBACK`): tight building seam or tree (high penalty, fallback only)
 *   - `2` (`DOG_PATH_TILE_BLOCKED`): water, stone walls, gates, kennels, interior solid blocks
 * - Greedy supercover line-of-sight smoothing only collapses spans across strictly open (`0`) tiles
 *   so smoothed paths never graze building corners, walls, or water.
 */

export const DOG_PATH_TILE_SIZE = 2.5;
export const DOG_PATH_MAX_WAYPOINTS = 64;

export const DOG_PATH_TILE_OPEN = 0;
export const DOG_PATH_TILE_SEAM_FALLBACK = 1;
export const DOG_PATH_TILE_BLOCKED = 2;

export type DogPathTileClass = 0 | 1 | 2;

const GRID_HALF_SPAN = 48;
const GRID_SIDE = GRID_HALF_SPAN * 2 + 1; // 97x97 local window (242.5m x 242.5m)
const GRID_CELLS = GRID_SIDE * GRID_SIDE;
const MAX_ASTAR_EXPANSIONS = 2200;
const SEAM_STEP_PENALTY = 14.0;

const DIAG_COST = Math.SQRT2;
const DIRS_X = new Int8Array([1, -1, 0, 0, 1, 1, -1, -1]);
const DIRS_Z = new Int8Array([0, 0, 1, -1, 1, -1, 1, -1]);
const DIRS_COST = new Float32Array([1, 1, 1, 1, DIAG_COST, DIAG_COST, DIAG_COST, DIAG_COST]);

// Module-scoped reusable A* scratch buffers (zero per-query allocations)
let _searchStamp = 1;
const _seenStamp = new Uint32Array(GRID_CELLS);
const _closedStamp = new Uint32Array(GRID_CELLS);
const _tileCacheStamp = new Uint32Array(GRID_CELLS);
const _tileCacheClass = new Uint8Array(GRID_CELLS);
const _gScore = new Float32Array(GRID_CELLS);
const _fScore = new Float32Array(GRID_CELLS);
const _parentCell = new Int32Array(GRID_CELLS);
const _heapCell = new Int32Array(GRID_CELLS + 1);
const _heapPos = new Int32Array(GRID_CELLS);
const _rawGx = new Int32Array(GRID_CELLS);
const _rawGz = new Int32Array(GRID_CELLS);
const _rawClass = new Uint8Array(GRID_CELLS);
const _smoothIdx = new Int32Array(DOG_PATH_MAX_WAYPOINTS);

export interface DogPathQueryResult {
  waypointCount: number;
  reachedGoal: boolean;
  usedFallbackSeam: boolean;
  remainingGoalDistTiles: number;
}

export function createDogPathQueryResult(): DogPathQueryResult {
  return {
    waypointCount: 0,
    reachedGoal: false,
    usedFallbackSeam: false,
    remainingGoalDistTiles: 0,
  };
}

function nextSearchStamp(): number {
  _searchStamp += 1;
  if (_searchStamp >= 0x7ffffffe) {
    _seenStamp.fill(0);
    _closedStamp.fill(0);
    _tileCacheStamp.fill(0);
    _searchStamp = 1;
  }
  return _searchStamp;
}

function octileHeuristic(dx: number, dz: number): number {
  const ax = dx < 0 ? -dx : dx;
  const az = dz < 0 ? -dz : dz;
  const minD = ax < az ? ax : az;
  const maxD = ax > az ? ax : az;
  return maxD + (DIAG_COST - 1) * minD;
}

function heapSwap(a: number, b: number): void {
  const cellA = _heapCell[a];
  const cellB = _heapCell[b];
  _heapCell[a] = cellB;
  _heapCell[b] = cellA;
  _heapPos[cellB] = a;
  _heapPos[cellA] = b;
}

function heapSiftUp(pos: number): void {
  let i = pos;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (_fScore[_heapCell[i]] < _fScore[_heapCell[parent]]) {
      heapSwap(i, parent);
      i = parent;
    } else {
      break;
    }
  }
}

function heapSiftDown(pos: number, size: number): void {
  let i = pos;
  while (true) {
    const left = (i << 1) + 1;
    if (left >= size) break;
    const right = left + 1;
    let smallest = left;
    if (right < size && _fScore[_heapCell[right]] < _fScore[_heapCell[left]]) {
      smallest = right;
    }
    if (_fScore[_heapCell[smallest]] < _fScore[_heapCell[i]]) {
      heapSwap(i, smallest);
      i = smallest;
    } else {
      break;
    }
  }
}

function getCachedTileClass(
  gx: number,
  gz: number,
  originGx: number,
  originGz: number,
  stamp: number,
  classifyTile: (gx: number, gz: number) => DogPathTileClass
): DogPathTileClass {
  const lx = gx - originGx;
  const lz = gz - originGz;
  if (lx >= 0 && lx < GRID_SIDE && lz >= 0 && lz < GRID_SIDE) {
    const cell = lz * GRID_SIDE + lx;
    if (_tileCacheStamp[cell] === stamp) {
      return _tileCacheClass[cell] as DogPathTileClass;
    }
    const cls = classifyTile(gx, gz);
    _tileCacheStamp[cell] = stamp;
    _tileCacheClass[cell] = cls;
    return cls;
  }
  return classifyTile(gx, gz);
}

/**
 * Supercover grid line-of-sight check requiring every touched tile (and sub-tile clearance
 * pad of 0.38 tiles) to be strictly `DOG_PATH_TILE_OPEN` (`0`).
 * Never collapses across seam-fallback (`1`) or blocked (`2`) tiles.
 */
function isOpenLineWalkable(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  originGx: number,
  originGz: number,
  stamp: number,
  classifyTile: (gx: number, gz: number) => DogPathTileClass
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const steps = Math.max(Math.abs(dx), Math.abs(dz)) * 4;
  if (steps === 0) return true;
  const pad = 0.38;
  let prevGx = x0;
  let prevGz = z0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const fx = x0 + dx * t;
    const fz = z0 + dz * t;
    const gx = Math.round(fx);
    const gz = Math.round(fz);
    if (getCachedTileClass(gx, gz, originGx, originGz, stamp, classifyTile) !== DOG_PATH_TILE_OPEN) {
      return false;
    }
    const gxMin = Math.round(fx - pad);
    const gxMax = Math.round(fx + pad);
    const gzMin = Math.round(fz - pad);
    const gzMax = Math.round(fz + pad);
    if (
      (gxMin !== gx &&
        getCachedTileClass(gxMin, gz, originGx, originGz, stamp, classifyTile) !==
          DOG_PATH_TILE_OPEN) ||
      (gxMax !== gx &&
        getCachedTileClass(gxMax, gz, originGx, originGz, stamp, classifyTile) !==
          DOG_PATH_TILE_OPEN) ||
      (gzMin !== gz &&
        getCachedTileClass(gx, gzMin, originGx, originGz, stamp, classifyTile) !==
          DOG_PATH_TILE_OPEN) ||
      (gzMax !== gz &&
        getCachedTileClass(gx, gzMax, originGx, originGz, stamp, classifyTile) !==
          DOG_PATH_TILE_OPEN)
    ) {
      return false;
    }
    if (gx !== prevGx && gz !== prevGz) {
      if (
        getCachedTileClass(gx, prevGz, originGx, originGz, stamp, classifyTile) !==
          DOG_PATH_TILE_OPEN ||
        getCachedTileClass(prevGx, gz, originGx, originGz, stamp, classifyTile) !==
          DOG_PATH_TILE_OPEN
      ) {
        return false;
      }
    }
    prevGx = gx;
    prevGz = gz;
  }
  return true;
}

/**
 * Computes a smoothed 8-directional weighted A* path in Capytorio local meters for a Sausage Dog.
 * Writes waypoints directly into `outX[outOffset .. outOffset + count - 1]` and
 * `outZ[outOffset .. outOffset + count - 1]` with zero heap allocations.
 */
export function computeCapytorioDogPath(
  startLocalX: number,
  startLocalZ: number,
  goalLocalX: number,
  goalLocalZ: number,
  classifyTile: (gx: number, gz: number) => DogPathTileClass,
  outX: Float32Array,
  outZ: Float32Array,
  outOffset: number,
  maxWaypoints: number,
  outResult: DogPathQueryResult,
  tileSize: number = DOG_PATH_TILE_SIZE
): DogPathQueryResult {
  outResult.waypointCount = 0;
  outResult.reachedGoal = false;
  outResult.usedFallbackSeam = false;
  outResult.remainingGoalDistTiles = 0;

  if (
    !Number.isFinite(startLocalX) ||
    !Number.isFinite(startLocalZ) ||
    !Number.isFinite(goalLocalX) ||
    !Number.isFinite(goalLocalZ)
  ) {
    return outResult;
  }

  const cap = Math.min(
    maxWaypoints,
    DOG_PATH_MAX_WAYPOINTS,
    Math.max(0, outX.length - outOffset),
    Math.max(0, outZ.length - outOffset)
  );
  if (cap <= 0) return outResult;

  const distDirect = Math.hypot(goalLocalX - startLocalX, goalLocalZ - startLocalZ);
  if (distDirect <= 0.35) {
    outResult.reachedGoal = true;
    return outResult;
  }

  const startGx = Math.round(startLocalX / tileSize);
  const startGz = Math.round(startLocalZ / tileSize);
  const originGx = startGx - GRID_HALF_SPAN;
  const originGz = startGz - GRID_HALF_SPAN;
  const stamp = nextSearchStamp();

  let targetLocalX = goalLocalX;
  let targetLocalZ = goalLocalZ;
  let goalGx = Math.round(goalLocalX / tileSize);
  let goalGz = Math.round(goalLocalZ / tileSize);
  let goalClamped = false;

  const relGoalX = goalGx - startGx;
  const relGoalZ = goalGz - startGz;
  const maxRel = Math.max(Math.abs(relGoalX), Math.abs(relGoalZ));
  if (maxRel > GRID_HALF_SPAN - 2) {
    const scale = (GRID_HALF_SPAN - 2) / maxRel;
    goalGx = startGx + Math.round(relGoalX * scale);
    goalGz = startGz + Math.round(relGoalZ * scale);
    targetLocalX = goalGx * tileSize;
    targetLocalZ = goalGz * tileSize;
    goalClamped = true;
  }

  const origGoalGx = goalGx;
  const origGoalGz = goalGz;
  const goalClass = getCachedTileClass(goalGx, goalGz, originGx, originGz, stamp, classifyTile);
  let exactGoalOpen = !goalClamped && goalClass === DOG_PATH_TILE_OPEN;

  // If the goal tile itself is hard-blocked (e.g. kennel center or water edge),
  // snap to the closest open (or seam fallback) tile within radius 1..3.
  if (goalClass === DOG_PATH_TILE_BLOCKED) {
    let foundOpen = false;
    let foundSeam = false;
    let bestDistSq = Infinity;
    let bestGx = goalGx;
    let bestGz = goalGz;
    for (let radius = 1; radius <= 3 && !foundOpen; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
          const candGx = goalGx + dx;
          const candGz = goalGz + dz;
          if (
            Math.abs(candGx - startGx) > GRID_HALF_SPAN ||
            Math.abs(candGz - startGz) > GRID_HALF_SPAN
          ) {
            continue;
          }
          const candCls = getCachedTileClass(candGx, candGz, originGx, originGz, stamp, classifyTile);
          if (candCls === DOG_PATH_TILE_BLOCKED) continue;
          if (candCls === DOG_PATH_TILE_SEAM_FALLBACK && foundOpen) continue;
          const dSq =
            (candGx * tileSize - goalLocalX) ** 2 + (candGz * tileSize - goalLocalZ) ** 2;
          if (
            (candCls === DOG_PATH_TILE_OPEN && !foundOpen) ||
            dSq < bestDistSq
          ) {
            bestDistSq = dSq;
            bestGx = candGx;
            bestGz = candGz;
            if (candCls === DOG_PATH_TILE_OPEN) foundOpen = true;
            else foundSeam = true;
          }
        }
      }
    }
    if (!foundOpen && !foundSeam) {
      outResult.remainingGoalDistTiles = Math.hypot(origGoalGx - startGx, origGoalGz - startGz);
      return outResult;
    }
    goalGx = bestGx;
    goalGz = bestGz;
    targetLocalX = goalGx * tileSize;
    targetLocalZ = goalGz * tileSize;
    exactGoalOpen = false;
  }

  // Fast path: unobstructed open line-of-sight straight to goal
  const startClass = getCachedTileClass(startGx, startGz, originGx, originGz, stamp, classifyTile);
  if (
    startClass === DOG_PATH_TILE_OPEN &&
    isOpenLineWalkable(startGx, startGz, goalGx, goalGz, originGx, originGz, stamp, classifyTile)
  ) {
    const finalX = exactGoalOpen ? goalLocalX : targetLocalX;
    const finalZ = exactGoalOpen ? goalLocalZ : targetLocalZ;
    outX[outOffset] = finalX;
    outZ[outOffset] = finalZ;
    outResult.waypointCount = 1;
    outResult.reachedGoal = !goalClamped;
    outResult.usedFallbackSeam = false;
    outResult.remainingGoalDistTiles = goalClamped
      ? Math.hypot(goalLocalX / tileSize - goalGx, goalLocalZ / tileSize - goalGz)
      : 0;
    return outResult;
  }

  const startCell = GRID_HALF_SPAN * GRID_SIDE + GRID_HALF_SPAN;
  const goalCell = (goalGz - originGz) * GRID_SIDE + (goalGx - originGx);

  _seenStamp[startCell] = stamp;
  _gScore[startCell] = 0;
  const startH = octileHeuristic(goalGx - startGx, goalGz - startGz);
  _fScore[startCell] = startH;
  _parentCell[startCell] = -1;
  _heapCell[0] = startCell;
  _heapPos[startCell] = 0;
  let heapSize = 1;

  let bestCell = startCell;
  let bestH = startH;
  let reachedGoal = false;
  let expansions = 0;

  while (heapSize > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
    const current = _heapCell[0];
    heapSize -= 1;
    if (heapSize > 0) {
      const last = _heapCell[heapSize];
      _heapCell[0] = last;
      _heapPos[last] = 0;
      heapSiftDown(0, heapSize);
    }
    _closedStamp[current] = stamp;

    if (current === goalCell) {
      bestCell = current;
      bestH = 0;
      reachedGoal = true;
      break;
    }

    expansions += 1;
    const curLz = Math.floor(current / GRID_SIDE);
    const curLx = current - curLz * GRID_SIDE;
    const curGx = originGx + curLx;
    const curGz = originGz + curLz;
    const curG = _gScore[current];

    for (let d = 0; d < 8; d++) {
      const dx = DIRS_X[d];
      const dz = DIRS_Z[d];
      const nx = curLx + dx;
      const nz = curLz + dz;
      if (nx < 0 || nx >= GRID_SIDE || nz < 0 || nz >= GRID_SIDE) continue;

      const nCell = nz * GRID_SIDE + nx;
      if (_closedStamp[nCell] === stamp) continue;

      const nGx = originGx + nx;
      const nGz = originGz + nz;
      const nClass = getCachedTileClass(nGx, nGz, originGx, originGz, stamp, classifyTile);
      if (nClass === DOG_PATH_TILE_BLOCKED) continue;

      // Prevent diagonal corner-cutting around solid buildings, walls, trees, or water
      if (dx !== 0 && dz !== 0) {
        const c1 = getCachedTileClass(curGx + dx, curGz, originGx, originGz, stamp, classifyTile);
        const c2 = getCachedTileClass(curGx, curGz + dz, originGx, originGz, stamp, classifyTile);
        if (c1 !== DOG_PATH_TILE_OPEN || c2 !== DOG_PATH_TILE_OPEN) {
          continue;
        }
      }

      const stepCost =
        DIRS_COST[d] + (nClass === DOG_PATH_TILE_SEAM_FALLBACK ? SEAM_STEP_PENALTY : 0);
      const tentativeG = curG + stepCost;
      const isSeen = _seenStamp[nCell] === stamp;
      if (!isSeen || tentativeG < _gScore[nCell]) {
        const h = octileHeuristic(goalGx - nGx, goalGz - nGz);
        _seenStamp[nCell] = stamp;
        _parentCell[nCell] = current;
        _gScore[nCell] = tentativeG;
        // Slight tie-breaker toward lower h keeps open-field paths straight with fewer expansions
        _fScore[nCell] = tentativeG + h * 1.001;
        if (h < bestH && (nClass === DOG_PATH_TILE_OPEN || bestCell === startCell)) {
          bestH = h;
          bestCell = nCell;
        }
        if (!isSeen) {
          _heapCell[heapSize] = nCell;
          _heapPos[nCell] = heapSize;
          heapSiftUp(heapSize);
          heapSize += 1;
        } else {
          heapSiftUp(_heapPos[nCell]);
        }
      }
    }
  }

  if (bestCell === startCell) {
    outResult.remainingGoalDistTiles = Math.hypot(origGoalGx - startGx, origGoalGz - startGz);
    return outResult;
  }

  // Reconstruct tile path from start -> bestCell
  let rawLen = 0;
  let trace = bestCell;
  let usedFallbackSeam = false;
  while (trace !== -1 && rawLen < GRID_CELLS) {
    const tz = Math.floor(trace / GRID_SIDE);
    const tx = trace - tz * GRID_SIDE;
    const gx = originGx + tx;
    const gz = originGz + tz;
    const cls = getCachedTileClass(gx, gz, originGx, originGz, stamp, classifyTile);
    if (trace !== startCell && cls === DOG_PATH_TILE_SEAM_FALLBACK) {
      usedFallbackSeam = true;
    }
    _rawGx[rawLen] = gx;
    _rawGz[rawLen] = gz;
    _rawClass[rawLen] = cls;
    rawLen += 1;
    trace = _parentCell[trace];
  }

  // Reverse in place so index 0 is start and rawLen - 1 is destination
  for (let i = 0, j = rawLen - 1; i < j; i++, j--) {
    const tmpX = _rawGx[i];
    const tmpZ = _rawGz[i];
    const tmpC = _rawClass[i];
    _rawGx[i] = _rawGx[j];
    _rawGz[i] = _rawGz[j];
    _rawClass[i] = _rawClass[j];
    _rawGx[j] = tmpX;
    _rawGz[j] = tmpZ;
    _rawClass[j] = tmpC;
  }

  if (rawLen <= 1) {
    outResult.remainingGoalDistTiles = Math.hypot(origGoalGx - startGx, origGoalGz - startGz);
    return outResult;
  }

  // Greedy LOS smoothing strictly across open tiles; seam-fallback nodes are preserved explicitly
  let smoothCount = 0;
  let anchor = 0;
  while (anchor < rawLen - 1 && smoothCount < cap) {
    let furthest = anchor + 1;
    if (_rawClass[anchor] === DOG_PATH_TILE_OPEN) {
      for (let probe = rawLen - 1; probe > anchor + 1; probe--) {
        if (_rawClass[probe] !== DOG_PATH_TILE_OPEN) continue;
        if (
          isOpenLineWalkable(
            _rawGx[anchor],
            _rawGz[anchor],
            _rawGx[probe],
            _rawGz[probe],
            originGx,
            originGz,
            stamp,
            classifyTile
          )
        ) {
          furthest = probe;
          break;
        }
      }
    }
    _smoothIdx[smoothCount] = furthest;
    smoothCount += 1;
    anchor = furthest;
  }

  for (let i = 0; i < smoothCount; i++) {
    const rawI = _smoothIdx[i];
    outX[outOffset + i] = _rawGx[rawI] * tileSize;
    outZ[outOffset + i] = _rawGz[rawI] * tileSize;
  }

  if (reachedGoal && exactGoalOpen && smoothCount > 0 && _smoothIdx[smoothCount - 1] === rawLen - 1) {
    outX[outOffset + smoothCount - 1] = goalLocalX;
    outZ[outOffset + smoothCount - 1] = goalLocalZ;
  }

  const endGx = _rawGx[rawLen - 1];
  const endGz = _rawGz[rawLen - 1];
  outResult.waypointCount = smoothCount;
  outResult.reachedGoal = reachedGoal && !goalClamped;
  outResult.usedFallbackSeam = usedFallbackSeam;
  outResult.remainingGoalDistTiles =
    reachedGoal && !goalClamped
      ? 0
      : Math.hypot(goalLocalX / tileSize - endGx, goalLocalZ / tileSize - endGz);
  return outResult;
}
