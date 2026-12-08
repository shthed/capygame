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

const GRID_HALF_SPAN = 40;
const GRID_SIDE = GRID_HALF_SPAN * 2 + 1; // 81x81 local window (162m x 162m)
const GRID_CELLS = GRID_SIDE * GRID_SIDE;
const MAX_ASTAR_EXPANSIONS = 1800;

const DIAG_COST = Math.SQRT2;
const DIRS_X = new Int8Array([1, -1, 0, 0, 1, 1, -1, -1]);
const DIRS_Z = new Int8Array([0, 0, 1, -1, 1, -1, 1, -1]);
const DIRS_COST = new Float32Array([1, 1, 1, 1, DIAG_COST, DIAG_COST, DIAG_COST, DIAG_COST]);

// Reusable A* scratch buffers (zero per-query typed-array allocations)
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

function nextSearchStamp(): number {
  _searchStamp += 1;
  if (_searchStamp >= 0x7ffffffe) {
    _seenStamp.fill(0);
    _closedStamp.fill(0);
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
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const fx = x0 + dx * t;
    const fz = z0 + dz * t;
    const gx = Math.round(fx);
    const gz = Math.round(fz);
    if (isTileBlocked(gx, gz)) return false;
    // Check both cardinal AND diagonal sub-tile clearance corners so smoothing never grazes a building corner
    const gxMin = Math.round(fx - pad);
    const gxMax = Math.round(fx + pad);
    const gzMin = Math.round(fz - pad);
    const gzMax = Math.round(fz + pad);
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
  }
  return true;
}

/**
 * Computes a smoothed 8-directional A* path in Capytorio local meters from
 * `(startLocalX, startLocalZ)` to `(goalLocalX, goalLocalZ)` around blocked tiles.
 *
 * Writes waypoint X/Z coordinates into `outX` and `outZ` and returns the waypoint count
 * (`0` if already at the destination or completely boxed in).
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
  tileSize: number = HERO_PATH_TILE_SIZE
): number {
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
    return 0;
  }

  const startFx = startLocalX / tileSize;
  const startFz = startLocalZ / tileSize;
  let startGx = Math.round(startFx);
  let startGz = Math.round(startFz);
  let startWasBlocked = false;

  // When squeezed tightly against a solid building (e.g. ±0.46 tiles from building center),
  // Math.round can place startGx/startGz inside the building's own tile. Snap cleanly to the
  // closest unblocked neighbor on the hero's actual side so A* starts in open space immediately.
  if (isTileBlocked(startGx, startGz)) {
    startWasBlocked = true;
    let foundStart = false;
    let bestStartScore = Infinity;
    let bestStartGx = startGx;
    let bestStartGz = startGz;
    for (let radius = 1; radius <= 3 && !foundStart; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
          const candGx = startGx + dx;
          const candGz = startGz + dz;
          if (isTileBlocked(candGx, candGz)) continue;
          const dSq = (candGx - startFx) ** 2 + (candGz - startFz) ** 2;
          if (dSq < bestStartScore) {
            bestStartScore = dSq;
            bestStartGx = candGx;
            bestStartGz = candGz;
            foundStart = true;
          }
        }
      }
    }
    if (!foundStart) {
      return 0;
    }
    startGx = bestStartGx;
    startGz = bestStartGz;
  }

  // Clamp very distant clicks onto the local A* window perimeter along the ray to the goal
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

  // If the clicked tile itself is blocked (e.g., water, cliff, solid machine),
  // snap to the closest unblocked neighboring tile so the Capybara runs right up beside it.
  let exactGoalWalkable = !goalClamped && !isTileBlocked(goalGx, goalGz);
  if (isTileBlocked(goalGx, goalGz)) {
    let found = false;
    let bestDistSq = Infinity;
    let bestGx = goalGx;
    let bestGz = goalGz;
    for (let radius = 1; radius <= 5 && !found; radius++) {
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
          if (isTileBlocked(candGx, candGz)) continue;
          const dSq =
            (candGx * tileSize - goalLocalX) ** 2 + (candGz * tileSize - goalLocalZ) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestGx = candGx;
            bestGz = candGz;
            found = true;
          }
        }
      }
    }
    if (!found) {
      return 0;
    }
    goalGx = bestGx;
    goalGz = bestGz;
    targetLocalX = goalGx * tileSize;
    targetLocalZ = goalGz * tileSize;
    exactGoalWalkable = false;
  }

  // Fast path: clear continuous sub-tile straight line-of-sight across open ground
  const directTargetX = exactGoalWalkable ? goalLocalX : targetLocalX;
  const directTargetZ = exactGoalWalkable ? goalLocalZ : targetLocalZ;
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
    if (Math.hypot(directTargetX - startLocalX, directTargetZ - startLocalZ) <= HERO_PATH_ARRIVAL_RADIUS_M) {
      return 0;
    }
    outX[0] = directTargetX;
    outZ[0] = directTargetZ;
    return 1;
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
    return 0;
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
  // Reverse in place so index 0 is start and rawLen - 1 is destination
  for (let i = 0, j = rawLen - 1; i < j; i++, j--) {
    const tmpX = _rawGx[i];
    const tmpZ = _rawGz[i];
    _rawGx[i] = _rawGx[j];
    _rawGz[i] = _rawGz[j];
    _rawGx[j] = tmpX;
    _rawGz[j] = tmpZ;
  }

  if (rawLen <= 1) {
    return 0;
  }

  // Line-of-sight greedy smoothing so open spans become crisp straight runs
  const cap = Math.min(maxWaypoints, outX.length, outZ.length, HERO_PATH_MAX_WAYPOINTS);
  let smoothCount = 0;
  let anchor = 0;
  while (anchor < rawLen - 1 && smoothCount < cap) {
    let furthest = anchor + 1;
    for (let probe = rawLen - 1; probe > anchor + 1; probe--) {
      if (
        isGridLineWalkable(
          _rawGx[anchor],
          _rawGz[anchor],
          _rawGx[probe],
          _rawGz[probe],
          isTileBlocked
        )
      ) {
        furthest = probe;
        break;
      }
    }
    _smoothIdx[smoothCount] = furthest;
    smoothCount += 1;
    anchor = furthest;
  }

  let outCount = 0;
  // If start was snapped out of a blocked tile or the hero's exact sub-tile start doesn't have
  // clean LOS to the first smoothed waypoint, prepend the snapped open start tile center so the
  // Capybara immediately clears any adjacent building corner before angling around it.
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

  // Use the exact sub-tile clicked coordinate for the final waypoint only when the final float
  // approach segment is completely clear of adjacent building corners.
  if (reachedGoal && exactGoalWalkable && outCount > 0) {
    const prevFx = outCount >= 2 ? outX[outCount - 2] / tileSize : startFx;
    const prevFz = outCount >= 2 ? outZ[outCount - 2] / tileSize : startFz;
    if (isGridLineWalkable(prevFx, prevFz, goalLocalX / tileSize, goalLocalZ / tileSize, isTileBlocked)) {
      outX[outCount - 1] = goalLocalX;
      outZ[outCount - 1] = goalLocalZ;
    }
  }

  return outCount;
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
