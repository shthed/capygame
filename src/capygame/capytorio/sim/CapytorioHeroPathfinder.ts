/**
 * Pure, zero-Three.js A* grid pathfinder and zero-allocation movement stepper
 * for Capybara right-click path-and-run navigation in Capytorio.
 *
 * Reuses module-scoped typed arrays with a monotonic search stamp so each
 * right-click path query runs in < 0.2 ms with zero per-frame allocations.
 */

export const HERO_PATH_TILE_SIZE = 2.5;
export const HERO_PATH_MAX_WAYPOINTS = 256;
export const HERO_PATH_ARRIVAL_RADIUS_M = 0.28;

const GRID_HALF_SPAN = 64;
const GRID_SIDE = GRID_HALF_SPAN * 2 + 1; // 129x129 local fine window (322.5m x 322.5m)
const GRID_CELLS = GRID_SIDE * GRID_SIDE;
const MAX_ASTAR_EXPANSIONS = 7500;
const FINE_DIRECT_MAX_TILES = 54;

// Level-2 coarse macro-grid A* buffers for long-distance routing (400+ tiles across cliffs/lakes)
const MACRO_SIDE = 97;
const MACRO_HALF = (MACRO_SIDE - 1) >> 1;
const MACRO_CELLS = MACRO_SIDE * MACRO_SIDE;
const MAX_MACRO_EXPANSIONS = 6000;

const DIAG_COST = Math.SQRT2;
const DIRS_X = new Int8Array([1, -1, 0, 0, 1, 1, -1, -1]);
const DIRS_Z = new Int8Array([0, 0, 1, -1, 1, -1, 1, -1]);
const DIRS_COST = new Float32Array([1, 1, 1, 1, DIAG_COST, DIAG_COST, DIAG_COST, DIAG_COST]);

// Reusable fine A* scratch buffers (zero per-query typed-array allocations)
let _searchStamp = 1;
const _seenStamp = new Uint32Array(GRID_CELLS);
const _closedStamp = new Uint32Array(GRID_CELLS);
const _gScore = new Float32Array(GRID_CELLS);
const _fScore = new Float32Array(GRID_CELLS);
const _parentCell = new Int32Array(GRID_CELLS);
const _heapCell = new Int32Array(GRID_CELLS + 1);
const _heapPos = new Int32Array(GRID_CELLS);
const _rawGx = new Int32Array(GRID_CELLS);
const _rawGz = new Int32Array(GRID_CELLS);
const _smoothIdx = new Int32Array(HERO_PATH_MAX_WAYPOINTS);

// Reusable macro A* scratch buffers
let _macroStamp = 1;
const _macroSeenStamp = new Uint32Array(MACRO_CELLS);
const _macroClosedStamp = new Uint32Array(MACRO_CELLS);
const _macroEvalStamp = new Uint32Array(MACRO_CELLS);
const _macroPassable = new Uint8Array(MACRO_CELLS);
const _macroAnchorGx = new Int32Array(MACRO_CELLS);
const _macroAnchorGz = new Int32Array(MACRO_CELLS);
const _macroGScore = new Float32Array(MACRO_CELLS);
const _macroFScore = new Float32Array(MACRO_CELLS);
const _macroParentCell = new Int32Array(MACRO_CELLS);
const _macroHeapCell = new Int32Array(MACRO_CELLS + 1);
const _macroHeapPos = new Int32Array(MACRO_CELLS);
const _macroPathGx = new Int32Array(MACRO_CELLS);
const _macroPathGz = new Int32Array(MACRO_CELLS);

export interface HeroPathQueryMeta {
  reachedUltimateGoal: boolean;
  hasMoreLegs: boolean;
  legGoalGx: number;
  legGoalGz: number;
}

function nextSearchStamp(): number {
  _searchStamp += 1;
  if (_searchStamp >= 0x7ffffffe) {
    _seenStamp.fill(0);
    _closedStamp.fill(0);
    _searchStamp = 1;
  }
  return _searchStamp;
}

function nextMacroStamp(): number {
  _macroStamp += 1;
  if (_macroStamp >= 0x7ffffffe) {
    _macroSeenStamp.fill(0);
    _macroClosedStamp.fill(0);
    _macroEvalStamp.fill(0);
    _macroStamp = 1;
  }
  return _macroStamp;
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

function macroHeapSwap(a: number, b: number): void {
  const cellA = _macroHeapCell[a];
  const cellB = _macroHeapCell[b];
  _macroHeapCell[a] = cellB;
  _macroHeapCell[b] = cellA;
  _macroHeapPos[cellB] = a;
  _macroHeapPos[cellA] = b;
}

function macroHeapSiftUp(pos: number): void {
  let i = pos;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (_macroFScore[_macroHeapCell[i]] < _macroFScore[_macroHeapCell[parent]]) {
      macroHeapSwap(i, parent);
      i = parent;
    } else {
      break;
    }
  }
}

function macroHeapSiftDown(pos: number, size: number): void {
  let i = pos;
  while (true) {
    const left = (i << 1) + 1;
    if (left >= size) break;
    const right = left + 1;
    let smallest = left;
    if (right < size && _macroFScore[_macroHeapCell[right]] < _macroFScore[_macroHeapCell[left]]) {
      smallest = right;
    }
    if (_macroFScore[_macroHeapCell[smallest]] < _macroFScore[_macroHeapCell[i]]) {
      macroHeapSwap(i, smallest);
      i = smallest;
    } else {
      break;
    }
  }
}

/**
 * Evaluates a coarse macro cell `(mx, mz)` of width `stride` tiles by probing interior sub-tiles.
 * Caches result and best walkable anchor tile `(anchorGx, anchorGz)` per macro search stamp.
 */
function evalMacroCell(
  cellIdx: number,
  worldMinGx: number,
  worldMinGz: number,
  stride: number,
  stamp: number,
  isTileBlocked: (gx: number, gz: number) => boolean
): boolean {
  if (_macroEvalStamp[cellIdx] === stamp) {
    return _macroPassable[cellIdx] === 1;
  }
  _macroEvalStamp[cellIdx] = stamp;

  const half = (stride - 1) * 0.5;
  const probes = stride <= 4 ? stride : 4;
  let bestDistSq = Infinity;
  let bestGx = worldMinGx;
  let bestGz = worldMinGz;
  let found = false;

  for (let pz = 0; pz < probes; pz++) {
    const oz =
      probes === stride
        ? pz
        : Math.min(stride - 1, Math.floor(((pz + 0.5) * stride) / probes));
    const gz = worldMinGz + oz;
    for (let px = 0; px < probes; px++) {
      const ox =
        probes === stride
          ? px
          : Math.min(stride - 1, Math.floor(((px + 0.5) * stride) / probes));
      const gx = worldMinGx + ox;
      if (isTileBlocked(gx, gz)) continue;
      const dSq = (ox - half) * (ox - half) + (oz - half) * (oz - half);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestGx = gx;
        bestGz = gz;
        found = true;
      }
    }
  }

  _macroPassable[cellIdx] = found ? 1 : 0;
  _macroAnchorGx[cellIdx] = bestGx;
  _macroAnchorGz[cellIdx] = bestGz;
  return found;
}

/**
 * Checks whether the shared border between two adjacent macro cells has at least one walkable gap
 * so macro A* never jumps straight over a solid 1-to-2 tile thick cliff ridge or shoreline.
 */
function isMacroBorderPassable(
  curWorldMinGx: number,
  curWorldMinGz: number,
  dx: number,
  dz: number,
  stride: number,
  isTileBlocked: (gx: number, gz: number) => boolean
): boolean {
  const sampleCount = Math.min(stride, 6);
  if (dx !== 0 && dz === 0) {
    const borderGxA = dx > 0 ? curWorldMinGx + stride - 1 : curWorldMinGx;
    const borderGxB = borderGxA + dx;
    for (let i = 0; i < sampleCount; i++) {
      const oz =
        sampleCount === stride
          ? i
          : Math.min(stride - 1, Math.floor(((i + 0.5) * stride) / sampleCount));
      const gz = curWorldMinGz + oz;
      if (!isTileBlocked(borderGxA, gz) && !isTileBlocked(borderGxB, gz)) {
        return true;
      }
    }
    return false;
  }
  if (dz !== 0 && dx === 0) {
    const borderGzA = dz > 0 ? curWorldMinGz + stride - 1 : curWorldMinGz;
    const borderGzB = borderGzA + dz;
    for (let i = 0; i < sampleCount; i++) {
      const ox =
        sampleCount === stride
          ? i
          : Math.min(stride - 1, Math.floor(((i + 0.5) * stride) / sampleCount));
      const gx = curWorldMinGx + ox;
      if (!isTileBlocked(gx, borderGzA) && !isTileBlocked(gx, borderGzB)) {
        return true;
      }
    }
    return false;
  }
  // Diagonal transition requires both cardinal neighbors to be open (checked by caller)
  return true;
}

/**
 * Runs Level-2 coarse macro-grid A* from `(startGx, startGz)` to `(goalGx, goalGz)` across
 * arbitrarily long map distances (e.g. 400+ tiles back to Home around giant cliff ranges & lakes).
 * Writes intermediate anchor tile coordinates into `_macroPathGx/_macroPathGz` and returns length.
 */
function computeMacroRoute(
  startGx: number,
  startGz: number,
  goalGx: number,
  goalGz: number,
  isTileBlocked: (gx: number, gz: number) => boolean,
  strideOverride?: number
): number {
  const spanX = Math.abs(goalGx - startGx);
  const spanZ = Math.abs(goalGz - startGz);
  const maxSpan = Math.max(spanX, spanZ);
  const stride = Math.max(
    3,
    strideOverride ?? Math.ceil((Math.max(maxSpan, 110) + 56) / 68)
  );

  const midGx = Math.round((startGx + goalGx) * 0.5);
  const midGz = Math.round((startGz + goalGz) * 0.5);
  const originMacroX = Math.floor(midGx / stride) - MACRO_HALF;
  const originMacroZ = Math.floor(midGz / stride) - MACRO_HALF;

  const startMx = Math.floor(startGx / stride) - originMacroX;
  const startMz = Math.floor(startGz / stride) - originMacroZ;
  let goalMx = Math.floor(goalGx / stride) - originMacroX;
  let goalMz = Math.floor(goalGz / stride) - originMacroZ;

  if (
    startMx < 0 ||
    startMx >= MACRO_SIDE ||
    startMz < 0 ||
    startMz >= MACRO_SIDE
  ) {
    return 0;
  }
  goalMx = Math.max(0, Math.min(MACRO_SIDE - 1, goalMx));
  goalMz = Math.max(0, Math.min(MACRO_SIDE - 1, goalMz));

  const startCell = startMz * MACRO_SIDE + startMx;
  const goalCell = goalMz * MACRO_SIDE + goalMx;
  if (startCell === goalCell) return 0;

  const stamp = nextMacroStamp();
  _macroEvalStamp[startCell] = stamp;
  _macroPassable[startCell] = 1;
  _macroAnchorGx[startCell] = startGx;
  _macroAnchorGz[startCell] = startGz;

  _macroSeenStamp[startCell] = stamp;
  _macroGScore[startCell] = 0;
  _macroFScore[startCell] = octileHeuristic(goalMx - startMx, goalMz - startMz);
  _macroParentCell[startCell] = -1;
  _macroHeapCell[0] = startCell;
  _macroHeapPos[startCell] = 0;
  let heapSize = 1;

  let bestCell = startCell;
  let bestH = _macroFScore[startCell];
  let expansions = 0;

  while (heapSize > 0 && expansions < MAX_MACRO_EXPANSIONS) {
    const current = _macroHeapCell[0];
    heapSize -= 1;
    if (heapSize > 0) {
      const last = _macroHeapCell[heapSize];
      _macroHeapCell[0] = last;
      _macroHeapPos[last] = 0;
      macroHeapSiftDown(0, heapSize);
    }
    _macroClosedStamp[current] = stamp;

    if (current === goalCell) {
      bestCell = current;
      break;
    }

    expansions += 1;
    const curMz = Math.floor(current / MACRO_SIDE);
    const curMx = current - curMz * MACRO_SIDE;
    const curG = _macroGScore[current];
    const curWorldMinGx = (originMacroX + curMx) * stride;
    const curWorldMinGz = (originMacroZ + curMz) * stride;

    for (let d = 0; d < 8; d++) {
      const dx = DIRS_X[d];
      const dz = DIRS_Z[d];
      const nMx = curMx + dx;
      const nMz = curMz + dz;
      if (nMx < 0 || nMx >= MACRO_SIDE || nMz < 0 || nMz >= MACRO_SIDE) continue;

      const nCell = nMz * MACRO_SIDE + nMx;
      if (_macroClosedStamp[nCell] === stamp) continue;

      const nWorldMinGx = (originMacroX + nMx) * stride;
      const nWorldMinGz = (originMacroZ + nMz) * stride;
      if (!evalMacroCell(nCell, nWorldMinGx, nWorldMinGz, stride, stamp, isTileBlocked)) {
        continue;
      }

      if (dx !== 0 && dz !== 0) {
        const adjCellX = curMz * MACRO_SIDE + nMx;
        const adjCellZ = nMz * MACRO_SIDE + curMx;
        if (
          !evalMacroCell(adjCellX, nWorldMinGx, curWorldMinGz, stride, stamp, isTileBlocked) ||
          !evalMacroCell(adjCellZ, curWorldMinGx, nWorldMinGz, stride, stamp, isTileBlocked)
        ) {
          continue;
        }
        if (
          !isMacroBorderPassable(curWorldMinGx, curWorldMinGz, dx, 0, stride, isTileBlocked) ||
          !isMacroBorderPassable(curWorldMinGx, curWorldMinGz, 0, dz, stride, isTileBlocked)
        ) {
          continue;
        }
      } else {
        if (!isMacroBorderPassable(curWorldMinGx, curWorldMinGz, dx, dz, stride, isTileBlocked)) {
          continue;
        }
      }

      const tentativeG = curG + DIRS_COST[d];
      const isSeen = _macroSeenStamp[nCell] === stamp;
      if (!isSeen || tentativeG < _macroGScore[nCell]) {
        const h = octileHeuristic(goalMx - nMx, goalMz - nMz);
        _macroSeenStamp[nCell] = stamp;
        _macroParentCell[nCell] = current;
        _macroGScore[nCell] = tentativeG;
        _macroFScore[nCell] = tentativeG + h;
        if (h < bestH) {
          bestH = h;
          bestCell = nCell;
        }
        if (!isSeen) {
          _macroHeapCell[heapSize] = nCell;
          _macroHeapPos[nCell] = heapSize;
          macroHeapSiftUp(heapSize);
          heapSize += 1;
        } else {
          macroHeapSiftUp(_macroHeapPos[nCell]);
        }
      }
    }
  }

  if (bestCell === startCell) return 0;

  let len = 0;
  let trace = bestCell;
  while (trace !== -1 && len < MACRO_CELLS) {
    _macroPathGx[len] = _macroAnchorGx[trace];
    _macroPathGz[len] = _macroAnchorGz[trace];
    len += 1;
    trace = _macroParentCell[trace];
  }
  for (let i = 0, j = len - 1; i < j; i++, j--) {
    const tx = _macroPathGx[i];
    const tz = _macroPathGz[i];
    _macroPathGx[i] = _macroPathGx[j];
    _macroPathGz[i] = _macroPathGz[j];
    _macroPathGx[j] = tx;
    _macroPathGz[j] = tz;
  }
  return len;
}

/**
 * Supercover continuous line-of-sight check between two grid-space coordinates (integer or float).
 * Ensures every tile touched by the straight segment — including cardinal and diagonal clearance
 * corners — is walkable so line smoothing never clips into solid machines, water, or cliffs.
 */
function isGridLineWalkable(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  isTileBlocked: (gx: number, gz: number) => boolean
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist * 5));
  const pad = 0.42;
  let prevGx = Math.round(x0);
  let prevGz = Math.round(z0);
  let lastGx = 0x7fffffff;
  let lastGz = 0x7fffffff;
  let lastGxMin = 0x7fffffff;
  let lastGxMax = 0x7fffffff;
  let lastGzMin = 0x7fffffff;
  let lastGzMax = 0x7fffffff;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const fx = x0 + dx * t;
    const fz = z0 + dz * t;
    const gx = Math.round(fx);
    const gz = Math.round(fz);
    // Check both cardinal AND diagonal sub-tile clearance corners so smoothing never grazes a building or cliff corner
    const gxMin = Math.round(fx - pad);
    const gxMax = Math.round(fx + pad);
    const gzMin = Math.round(fz - pad);
    const gzMax = Math.round(fz + pad);
    if (
      gx === lastGx &&
      gz === lastGz &&
      gxMin === lastGxMin &&
      gxMax === lastGxMax &&
      gzMin === lastGzMin &&
      gzMax === lastGzMax
    ) {
      continue;
    }
    if (isTileBlocked(gx, gz)) return false;
    if (
      (gxMin !== gx && isTileBlocked(gxMin, gz)) ||
      (gxMax !== gx && isTileBlocked(gxMax, gz)) ||
      (gzMin !== gz && isTileBlocked(gx, gzMin)) ||
      (gzMax !== gz && isTileBlocked(gx, gzMax)) ||
      ((gxMin !== gx || gzMin !== gz) && isTileBlocked(gxMin, gzMin)) ||
      ((gxMin !== gx || gzMax !== gz) && isTileBlocked(gxMin, gzMax)) ||
      ((gxMax !== gx || gzMin !== gz) && isTileBlocked(gxMax, gzMin)) ||
      ((gxMax !== gx || gzMax !== gz) && isTileBlocked(gxMax, gzMax))
    ) {
      return false;
    }
    if (gx !== prevGx && gz !== prevGz) {
      if (isTileBlocked(gx, prevGz) || isTileBlocked(prevGx, gz)) {
        return false;
      }
    }
    prevGx = gx;
    prevGz = gz;
    lastGx = gx;
    lastGz = gz;
    lastGxMin = gxMin;
    lastGxMax = gxMax;
    lastGzMin = gzMin;
    lastGzMax = gzMax;
  }
  return true;
}

function findNearestUnblockedTile(
  baseGx: number,
  baseGz: number,
  refFx: number,
  refFz: number,
  maxRadius: number,
  startGx: number,
  startGz: number,
  enforceFineWindow: boolean,
  isTileBlocked: (gx: number, gz: number) => boolean,
  out: { gx: number; gz: number }
): boolean {
  let found = false;
  let bestDistSq = Infinity;
  let bestGx = baseGx;
  let bestGz = baseGz;
  for (let radius = 1; radius <= maxRadius && !found; radius++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        const candGx = baseGx + dx;
        const candGz = baseGz + dz;
        if (
          enforceFineWindow &&
          (Math.abs(candGx - startGx) > GRID_HALF_SPAN ||
            Math.abs(candGz - startGz) > GRID_HALF_SPAN)
        ) {
          continue;
        }
        if (isTileBlocked(candGx, candGz)) continue;
        const dSq = (candGx - refFx) ** 2 + (candGz - refFz) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestGx = candGx;
          bestGz = candGz;
          found = true;
        }
      }
    }
  }
  if (!found) return false;
  out.gx = bestGx;
  out.gz = bestGz;
  return true;
}

const _snapTileScratch = { gx: 0, gz: 0 };
const _fineLegResultScratch: { count: number; reachedGoal: boolean } = {
  count: 0,
  reachedGoal: false,
};

function setFineLegResult(
  count: number,
  reachedGoal: boolean
): { count: number; reachedGoal: boolean } {
  _fineLegResultScratch.count = count;
  _fineLegResultScratch.reachedGoal = reachedGoal;
  return _fineLegResultScratch;
}

function runFineAStarLeg(
  startLocalX: number,
  startLocalZ: number,
  startFx: number,
  startFz: number,
  startGx: number,
  startGz: number,
  startWasBlocked: boolean,
  goalLocalX: number,
  goalLocalZ: number,
  goalGx: number,
  goalGz: number,
  exactGoalWalkable: boolean,
  isTileBlocked: (gx: number, gz: number) => boolean,
  outX: Float32Array,
  outZ: Float32Array,
  maxWaypoints: number,
  tileSize: number
): { count: number; reachedGoal: boolean } {
  const directTargetX = exactGoalWalkable ? goalLocalX : goalGx * tileSize;
  const directTargetZ = exactGoalWalkable ? goalLocalZ : goalGz * tileSize;
  if (
    !startWasBlocked &&
    isGridLineWalkable(
      startFx,
      startFz,
      directTargetX / tileSize,
      directTargetZ / tileSize,
      isTileBlocked
    )
  ) {
    if (
      Math.hypot(directTargetX - startLocalX, directTargetZ - startLocalZ) <=
      HERO_PATH_ARRIVAL_RADIUS_M
    ) {
      return setFineLegResult(0, true);
    }
    outX[0] = directTargetX;
    outZ[0] = directTargetZ;
    return setFineLegResult(1, true);
  }

  const originGx = startGx - GRID_HALF_SPAN;
  const originGz = startGz - GRID_HALF_SPAN;
  const startCell = GRID_HALF_SPAN * GRID_SIDE + GRID_HALF_SPAN;
  const goalCell = (goalGz - originGz) * GRID_SIDE + (goalGx - originGx);

  const stamp = nextSearchStamp();
  let heapSize = 0;

  _seenStamp[startCell] = stamp;
  _gScore[startCell] = 0;
  _fScore[startCell] = octileHeuristic(goalGx - startGx, goalGz - startGz);
  _parentCell[startCell] = -1;
  _heapCell[0] = startCell;
  _heapPos[startCell] = 0;
  heapSize = 1;

  let bestCell = startCell;
  let bestH = _fScore[startCell];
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
      if (isTileBlocked(nGx, nGz)) continue;

      // Prevent diagonal corner-cutting around solid machines/water/cliffs
      if (dx !== 0 && dz !== 0) {
        if (isTileBlocked(curGx + dx, curGz) || isTileBlocked(curGx, curGz + dz)) {
          continue;
        }
      }

      const tentativeG = curG + DIRS_COST[d];
      const isSeen = _seenStamp[nCell] === stamp;
      if (!isSeen || tentativeG < _gScore[nCell]) {
        const h = octileHeuristic(goalGx - nGx, goalGz - nGz);
        _seenStamp[nCell] = stamp;
        _parentCell[nCell] = current;
        _gScore[nCell] = tentativeG;
        _fScore[nCell] = tentativeG + h;
        if (h < bestH) {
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
    return setFineLegResult(0, false);
  }

  // Reconstruct tile path from start -> bestCell
  let rawLen = 0;
  let trace = bestCell;
  while (trace !== -1 && rawLen < GRID_CELLS) {
    const tz = Math.floor(trace / GRID_SIDE);
    const tx = trace - tz * GRID_SIDE;
    _rawGx[rawLen] = originGx + tx;
    _rawGz[rawLen] = originGz + tz;
    rawLen += 1;
    trace = _parentCell[trace];
  }
  for (let i = 0, j = rawLen - 1; i < j; i++, j--) {
    const tmpX = _rawGx[i];
    const tmpZ = _rawGz[i];
    _rawGx[i] = _rawGx[j];
    _rawGz[i] = _rawGz[j];
    _rawGx[j] = tmpX;
    _rawGz[j] = tmpZ;
  }

  if (rawLen <= 1) {
    return setFineLegResult(0, reachedGoal);
  }

  // Line-of-sight greedy smoothing so open spans become crisp straight runs (S-15: O(N log N) gallop + binary search)
  const cap = Math.min(maxWaypoints, outX.length, outZ.length, HERO_PATH_MAX_WAYPOINTS);
  let smoothCount = 0;
  let anchor = 0;
  while (anchor < rawLen - 1 && smoothCount < cap) {
    let furthest = anchor + 1;
    const ax = _rawGx[anchor];
    const az = _rawGz[anchor];
    if (
      rawLen - 1 > anchor + 1 &&
      isGridLineWalkable(ax, az, _rawGx[rawLen - 1], _rawGz[rawLen - 1], isTileBlocked)
    ) {
      furthest = rawLen - 1;
    } else if (anchor + 2 < rawLen) {
      // Exponential gallop forward to bracket the furthest directly visible waypoint
      let lo = anchor + 1;
      let step = 1;
      while (lo + step < rawLen) {
        const probe = lo + step;
        if (isGridLineWalkable(ax, az, _rawGx[probe], _rawGz[probe], isTileBlocked)) {
          lo = probe;
          step <<= 1;
        } else {
          break;
        }
      }
      let hi = Math.min(rawLen - 1, lo + step);
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (isGridLineWalkable(ax, az, _rawGx[mid], _rawGz[mid], isTileBlocked)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      furthest = lo;
    }
    _smoothIdx[smoothCount] = furthest;
    smoothCount += 1;
    anchor = furthest;
  }

  let outCount = 0;
  if (smoothCount > 0) {
    const firstGx = _rawGx[_smoothIdx[0]];
    const firstGz = _rawGz[_smoothIdx[0]];
    const needStartPivot =
      (startWasBlocked || !isGridLineWalkable(startFx, startFz, firstGx, firstGz, isTileBlocked)) &&
      Math.hypot(startGx * tileSize - startLocalX, startGz * tileSize - startLocalZ) > 0.15;
    if (needStartPivot && outCount < cap) {
      outX[outCount] = startGx * tileSize;
      outZ[outCount] = startGz * tileSize;
      outCount += 1;
    }
  }

  for (let i = 0; i < smoothCount && outCount < cap; i++) {
    const rawI = _smoothIdx[i];
    outX[outCount] = _rawGx[rawI] * tileSize;
    outZ[outCount] = _rawGz[rawI] * tileSize;
    outCount += 1;
  }

  if (reachedGoal && exactGoalWalkable && outCount > 0) {
    const prevFx = outCount >= 2 ? outX[outCount - 2] / tileSize : startFx;
    const prevFz = outCount >= 2 ? outZ[outCount - 2] / tileSize : startFz;
    if (
      isGridLineWalkable(prevFx, prevFz, goalLocalX / tileSize, goalLocalZ / tileSize, isTileBlocked)
    ) {
      outX[outCount - 1] = goalLocalX;
      outZ[outCount - 1] = goalLocalZ;
    }
  }

  return setFineLegResult(outCount, reachedGoal);
}

/**
 * Computes a smoothed 8-directional hierarchical A* path in Capytorio local meters from
 * `(startLocalX, startLocalZ)` to `(goalLocalX, goalLocalZ)` around blocked tiles (cliffs, water,
 * solid machines). Automatically escalates to Level-2 coarse macro-grid A* for long-distance
 * trips (400+ tiles to Home) or massive curved cliff ranges, populating `outMeta` when more legs
 * remain to reach the ultimate destination.
 */
export function computeCapytorioHeroPath(
  startLocalX: number,
  startLocalZ: number,
  goalLocalX: number,
  goalLocalZ: number,
  isTileBlocked: (gx: number, gz: number) => boolean,
  outX: Float32Array,
  outZ: Float32Array,
  maxWaypoints: number = HERO_PATH_MAX_WAYPOINTS,
  tileSize: number = HERO_PATH_TILE_SIZE,
  outMeta?: HeroPathQueryMeta
): number {
  if (outMeta) {
    outMeta.reachedUltimateGoal = false;
    outMeta.hasMoreLegs = false;
    outMeta.legGoalGx = 0;
    outMeta.legGoalGz = 0;
  }
  if (
    !Number.isFinite(startLocalX) ||
    !Number.isFinite(startLocalZ) ||
    !Number.isFinite(goalLocalX) ||
    !Number.isFinite(goalLocalZ)
  ) {
    return 0;
  }

  const distDirect = Math.hypot(goalLocalX - startLocalX, goalLocalZ - startLocalZ);
  if (distDirect <= HERO_PATH_ARRIVAL_RADIUS_M) {
    if (outMeta) outMeta.reachedUltimateGoal = true;
    return 0;
  }

  const startFx = startLocalX / tileSize;
  const startFz = startLocalZ / tileSize;
  let startGx = Math.round(startFx);
  let startGz = Math.round(startFz);
  let startWasBlocked = false;

  if (isTileBlocked(startGx, startGz)) {
    startWasBlocked = true;
    if (
      !findNearestUnblockedTile(
        startGx,
        startGz,
        startFx,
        startFz,
        4,
        startGx,
        startGz,
        false,
        isTileBlocked,
        _snapTileScratch
      )
    ) {
      return 0;
    }
    startGx = _snapTileScratch.gx;
    startGz = _snapTileScratch.gz;
  }

  const rawGoalFx = goalLocalX / tileSize;
  const rawGoalFz = goalLocalZ / tileSize;
  let ultimateGoalGx = Math.round(rawGoalFx);
  let ultimateGoalGz = Math.round(rawGoalFz);
  let exactUltimateWalkable = !isTileBlocked(ultimateGoalGx, ultimateGoalGz);
  if (!exactUltimateWalkable) {
    if (
      findNearestUnblockedTile(
        ultimateGoalGx,
        ultimateGoalGz,
        rawGoalFx,
        rawGoalFz,
        6,
        startGx,
        startGz,
        false,
        isTileBlocked,
        _snapTileScratch
      )
    ) {
      ultimateGoalGx = _snapTileScratch.gx;
      ultimateGoalGz = _snapTileScratch.gz;
    }
  }

  const relGoalX = ultimateGoalGx - startGx;
  const relGoalZ = ultimateGoalGz - startGz;
  const maxRel = Math.max(Math.abs(relGoalX), Math.abs(relGoalZ));

  // Case 1: Destination lies inside the local 129x129 fine A* window -> try exact fine A* first!
  if (maxRel <= FINE_DIRECT_MAX_TILES) {
    const fine = runFineAStarLeg(
      startLocalX,
      startLocalZ,
      startFx,
      startFz,
      startGx,
      startGz,
      startWasBlocked,
      goalLocalX,
      goalLocalZ,
      ultimateGoalGx,
      ultimateGoalGz,
      exactUltimateWalkable,
      isTileBlocked,
      outX,
      outZ,
      maxWaypoints,
      tileSize
    );
    if (fine.reachedGoal) {
      if (outMeta) {
        outMeta.reachedUltimateGoal = true;
        outMeta.hasMoreLegs = false;
        outMeta.legGoalGx = ultimateGoalGx;
        outMeta.legGoalGz = ultimateGoalGz;
      }
      return fine.count;
    }
    // Fine A* hit a huge curved cliff wall or lake extending beyond the 129x129 window -> fall through to Level-2 Macro A*!
  }

  // Case 2: Long-distance trip (> 54 tiles, e.g. 400+ tiles Home) or giant curved obstacle ->
  // run Level-2 coarse macro-grid A* to plan a globally optimal detour around cliffs & lakes!
  const macroLen = computeMacroRoute(
    startGx,
    startGz,
    ultimateGoalGx,
    ultimateGoalGz,
    isTileBlocked
  );
  if (macroLen >= 2) {
    // Pick the farthest macro waypoint that lies cleanly inside our Level-1 fine A* window (<= 56 tiles)
    let chosenIdx = 1;
    for (let i = 1; i < macroLen; i++) {
      const dMax = Math.max(
        Math.abs(_macroPathGx[i] - startGx),
        Math.abs(_macroPathGz[i] - startGz)
      );
      if (dMax <= GRID_HALF_SPAN - 6) {
        chosenIdx = i;
      } else {
        break;
      }
    }

    // Try fine A* to chosen macro waypoint, stepping closer along the macro route if needed
    for (let idx = chosenIdx; idx >= 1; idx--) {
      let legGx = _macroPathGx[idx];
      let legGz = _macroPathGz[idx];
      if (Math.abs(legGx - startGx) > GRID_HALF_SPAN - 2 || Math.abs(legGz - startGz) > GRID_HALF_SPAN - 2) {
        continue;
      }
      if (isTileBlocked(legGx, legGz)) {
        if (
          !findNearestUnblockedTile(
            legGx,
            legGz,
            legGx,
            legGz,
            4,
            startGx,
            startGz,
            true,
            isTileBlocked,
            _snapTileScratch
          )
        ) {
          continue;
        }
        legGx = _snapTileScratch.gx;
        legGz = _snapTileScratch.gz;
      }
      const legIsUltimate =
        idx === macroLen - 1 &&
        Math.abs(legGx - ultimateGoalGx) <= 2 &&
        Math.abs(legGz - ultimateGoalGz) <= 2;
      const leg = runFineAStarLeg(
        startLocalX,
        startLocalZ,
        startFx,
        startFz,
        startGx,
        startGz,
        startWasBlocked,
        legIsUltimate ? goalLocalX : legGx * tileSize,
        legIsUltimate ? goalLocalZ : legGz * tileSize,
        legIsUltimate ? ultimateGoalGx : legGx,
        legIsUltimate ? ultimateGoalGz : legGz,
        legIsUltimate && exactUltimateWalkable,
        isTileBlocked,
        outX,
        outZ,
        maxWaypoints,
        tileSize
      );
      if (leg.count > 0 && (leg.reachedGoal || idx === 1)) {
        if (outMeta) {
          outMeta.reachedUltimateGoal = legIsUltimate && leg.reachedGoal;
          outMeta.hasMoreLegs = !outMeta.reachedUltimateGoal;
          outMeta.legGoalGx = legGx;
          outMeta.legGoalGz = legGz;
        }
        return leg.count;
      }
    }
  }

  // Fallback: clamp onto fine window perimeter and run fine A* as far as reachable
  let fallbackGx = ultimateGoalGx;
  let fallbackGz = ultimateGoalGz;
  if (maxRel > GRID_HALF_SPAN - 2) {
    const scale = (GRID_HALF_SPAN - 2) / maxRel;
    fallbackGx = startGx + Math.round(relGoalX * scale);
    fallbackGz = startGz + Math.round(relGoalZ * scale);
  }
  if (isTileBlocked(fallbackGx, fallbackGz)) {
    if (
      !findNearestUnblockedTile(
        fallbackGx,
        fallbackGz,
        fallbackGx,
        fallbackGz,
        6,
        startGx,
        startGz,
        true,
        isTileBlocked,
        _snapTileScratch
      )
    ) {
      return 0;
    }
    fallbackGx = _snapTileScratch.gx;
    fallbackGz = _snapTileScratch.gz;
  }
  const fallback = runFineAStarLeg(
    startLocalX,
    startLocalZ,
    startFx,
    startFz,
    startGx,
    startGz,
    startWasBlocked,
    fallbackGx * tileSize,
    fallbackGz * tileSize,
    fallbackGx,
    fallbackGz,
    false,
    isTileBlocked,
    outX,
    outZ,
    maxWaypoints,
    tileSize
  );
  if (outMeta) {
    outMeta.reachedUltimateGoal = maxRel <= FINE_DIRECT_MAX_TILES && fallback.reachedGoal;
    outMeta.hasMoreLegs = !outMeta.reachedUltimateGoal && fallback.count > 0;
    outMeta.legGoalGx = fallbackGx;
    outMeta.legGoalGz = fallbackGz;
  }
  return fallback.count;
}

export interface HeroPathStepScratch {
  nextX: number;
  nextZ: number;
  yaw: number;
  moved: boolean;
  arrived: boolean;
  nextIndex: number;
}

export function createHeroPathStepScratch(): HeroPathStepScratch {
  return {
    nextX: 0,
    nextZ: 0,
    yaw: 0,
    moved: false,
    arrived: false,
    nextIndex: 0,
  };
}

/**
 * Zero-allocation stepper that advances `(heroX, heroZ)` along a precomputed waypoint buffer.
 */
export function stepHeroPathMovement(
  heroX: number,
  heroZ: number,
  currentYaw: number,
  pathX: Float32Array,
  pathZ: Float32Array,
  pathLen: number,
  pathIndex: number,
  speedMetersPerSec: number,
  dt: number,
  out: HeroPathStepScratch,
  arrivalRadiusM: number = HERO_PATH_ARRIVAL_RADIUS_M
): HeroPathStepScratch {
  out.nextX = heroX;
  out.nextZ = heroZ;
  out.yaw = currentYaw;
  out.moved = false;
  out.arrived = false;
  out.nextIndex = pathIndex;

  if (pathLen <= 0 || pathIndex >= pathLen || !Number.isFinite(dt) || dt <= 0) {
    out.arrived = pathIndex >= pathLen || pathLen <= 0;
    return out;
  }

  let curX = heroX;
  let curZ = heroZ;
  let idx = pathIndex;
  let remainingStep = Math.max(0, speedMetersPerSec * dt);
  let lastYaw = currentYaw;
  let moved = false;

  while (idx < pathLen && remainingStep > 1e-5) {
    const wx = pathX[idx];
    const wz = pathZ[idx];
    const dx = wx - curX;
    const dz = wz - curZ;
    const dist = Math.hypot(dx, dz);
    const isFinal = idx === pathLen - 1;
    const stopDist = isFinal ? arrivalRadiusM : 0.2;

    if (dist <= stopDist) {
      idx += 1;
      if (isFinal) {
        out.arrived = true;
        break;
      }
      continue;
    }

    lastYaw = Math.atan2(dx, dz);
    if (remainingStep >= dist) {
      curX = wx;
      curZ = wz;
      remainingStep -= dist;
      moved = true;
      idx += 1;
      if (isFinal) {
        out.arrived = true;
        break;
      }
    } else {
      curX += (dx / dist) * remainingStep;
      curZ += (dz / dist) * remainingStep;
      remainingStep = 0;
      moved = true;
    }
  }

  if (idx >= pathLen) {
    out.arrived = true;
  }

  out.nextX = curX;
  out.nextZ = curZ;
  out.yaw = lastYaw;
  out.moved = moved;
  out.nextIndex = idx;
  return out;
}
