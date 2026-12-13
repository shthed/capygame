/**
 * Pure, zero-Three.js, zero-allocation numeric kernel for off-thread Capytorio Sausage Dog
 * elastic PBD spine solving and 3-pass AABB-pruned dog-vs-dog circle separation.
 *
 * Shared between `capytorioDogPhysics.worker.ts` and unit tests so numerical parity with
 * main-thread `QuadrupedGaitSolver` + dog-vs-dog collision passes is strictly guaranteed.
 */

import {
  SANE_CABOOSE_LINK_DIST,
  SANE_HERO_LINK_DIST,
  SANE_SEGMENT_SPACING,
  solveBidirectionalSpinePass,
  solveSpineVerticalCoupling,
} from '../../engine/physics/QuadrupedGaitSolver';

export const DOG_PHYS_MAX_DOGS = 48;
export const DOG_PHYS_MAX_NODES = 64;

// Header layout (8 floats)
export const DOG_PHYS_HDR_GENERATION = 0;
export const DOG_PHYS_HDR_COUNT = 1;
export const DOG_PHYS_HDR_DT = 2;
export const DOG_PHYS_HDR_FLAGS = 3;
export const DOG_PHYS_HDR_OUT_PAIR_SEPS = 4;
export const DOG_PHYS_HEADER_FLOATS = 8;

// Header flags
export const DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP = 1 << 0;

// Per-dog record layout (8 metadata floats + 5 * 64 node floats = 328 floats)
export const DOG_PHYS_REC_DOG_ID = 0;
export const DOG_PHYS_REC_SLOT = 1;
export const DOG_PHYS_REC_NODE_COUNT = 2;
export const DOG_PHYS_REC_FLAGS = 3;
export const DOG_PHYS_REC_STEP_DT = 4;
export const DOG_PHYS_REC_MAX_BEND_RAD = 5;
export const DOG_PHYS_REC_ELASTIC_COMPLIANCE = 6;
export const DOG_PHYS_REC_OUT_MOVED = 7;

export const DOG_PHYS_REC_META_FLOATS = 8;
export const DOG_PHYS_REC_X_OFF = DOG_PHYS_REC_META_FLOATS;
export const DOG_PHYS_REC_Y_OFF = DOG_PHYS_REC_X_OFF + DOG_PHYS_MAX_NODES;
export const DOG_PHYS_REC_Z_OFF = DOG_PHYS_REC_Y_OFF + DOG_PHYS_MAX_NODES;
export const DOG_PHYS_REC_YAW_OFF = DOG_PHYS_REC_Z_OFF + DOG_PHYS_MAX_NODES;
export const DOG_PHYS_REC_SUPPORT_Y_OFF = DOG_PHYS_REC_YAW_OFF + DOG_PHYS_MAX_NODES;
export const DOG_PHYS_RECORD_FLOATS = DOG_PHYS_REC_SUPPORT_Y_OFF + DOG_PHYS_MAX_NODES;

export const DOG_PHYS_BUFFER_FLOATS =
  DOG_PHYS_HEADER_FLOATS + DOG_PHYS_MAX_DOGS * DOG_PHYS_RECORD_FLOATS;

// Per-dog flags
export const DOG_PHYS_FLAG_REVERSING = 1 << 0;
export const DOG_PHYS_FLAG_FAR_LOD = 1 << 1;
export const DOG_PHYS_FLAG_RUN_SPINE = 1 << 2;

// Elastic PBD constants matching CapytorioSausageDogSystem
export const DOG_PHYS_HEAD_RADIUS_M = 0.54;
export const DOG_PHYS_BODY_RADIUS_M = 0.44;
export const DOG_PHYS_CLIMB_CLEARANCE_H = 0.78;
export const DOG_PHYS_MIN_COMPRESSION_RATIO = 0.88;
export const DOG_PHYS_MAX_STRETCH_RATIO = 1.06;
export const DOG_PHYS_MAX_ANGLE_PULL_M = 0.24;

// Module-scoped zero-allocation scratch buffers used inside stepDogPhysicsBuffer
const _scratchX = new Float32Array(DOG_PHYS_MAX_NODES);
const _scratchY = new Float32Array(DOG_PHYS_MAX_NODES);
const _scratchZ = new Float32Array(DOG_PHYS_MAX_NODES);
const _scratchYaw = new Float32Array(DOG_PHYS_MAX_NODES);
const _scratchSupportY = new Float32Array(DOG_PHYS_MAX_NODES);

const _pairBounds = new Float64Array(DOG_PHYS_MAX_DOGS * 4);
const _pairBoundsDirty = new Uint8Array(DOG_PHYS_MAX_DOGS);
const _activeInPass = new Uint8Array(DOG_PHYS_MAX_DOGS);
const _movedNextPass = new Uint8Array(DOG_PHYS_MAX_DOGS);
const _dogRecordOffsets = new Int32Array(DOG_PHYS_MAX_DOGS);
const _dogNodeCounts = new Int32Array(DOG_PHYS_MAX_DOGS);
const _dogIsFar = new Uint8Array(DOG_PHYS_MAX_DOGS);

export function createDogPhysicsBuffer(): Float32Array {
  return new Float32Array(DOG_PHYS_BUFFER_FLOATS);
}

export function dogPhysicsRecordOffset(index: number): number {
  return DOG_PHYS_HEADER_FLOATS + index * DOG_PHYS_RECORD_FLOATS;
}

function refreshWorkerDogBounds(
  dogIdx: number,
  buf: Float32Array,
  recOff: number,
  nodeCount: number
): void {
  const xOff = recOff + DOG_PHYS_REC_X_OFF;
  const zOff = recOff + DOG_PHYS_REC_Z_OFF;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let n = 0; n < nodeCount; n++) {
    const x = buf[xOff + n];
    const z = buf[zOff + n];
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const bo = dogIdx * 4;
  _pairBounds[bo] = minX;
  _pairBounds[bo + 1] = maxX;
  _pairBounds[bo + 2] = minZ;
  _pairBounds[bo + 3] = maxZ;
  _pairBoundsDirty[dogIdx] = 0;
}

/**
 * Executes elastic PBD spine solving + vertical coupling + 3-pass AABB-pruned
 * dog-vs-dog circle separation in-place on `buf` with zero heap allocations.
 */
export function stepDogPhysicsBuffer(buf: Float32Array): number {
  const rawCount = buf[DOG_PHYS_HDR_COUNT] | 0;
  const dogCount = Math.max(0, Math.min(DOG_PHYS_MAX_DOGS, rawCount));
  const hdrFlags = buf[DOG_PHYS_HDR_FLAGS] | 0;
  const fallbackDt = Number.isFinite(buf[DOG_PHYS_HDR_DT]) ? Math.max(0, buf[DOG_PHYS_HDR_DT]) : 0;

  // Pass A: Elastic bidirectional PBD spine + vertical coupling per eligible dog
  for (let i = 0; i < dogCount; i++) {
    const recOff = dogPhysicsRecordOffset(i);
    _dogRecordOffsets[i] = recOff;
    const nodeCount = Math.max(2, Math.min(DOG_PHYS_MAX_NODES, buf[recOff + DOG_PHYS_REC_NODE_COUNT] | 0));
    _dogNodeCounts[i] = nodeCount;
    const recFlags = buf[recOff + DOG_PHYS_REC_FLAGS] | 0;
    _dogIsFar[i] = (recFlags & DOG_PHYS_FLAG_FAR_LOD) !== 0 ? 1 : 0;
    buf[recOff + DOG_PHYS_REC_OUT_MOVED] = 0;

    if ((recFlags & DOG_PHYS_FLAG_RUN_SPINE) === 0) {
      continue;
    }

    const isReversing = (recFlags & DOG_PHYS_FLAG_REVERSING) !== 0;
    const stepDt =
      Number.isFinite(buf[recOff + DOG_PHYS_REC_STEP_DT]) && buf[recOff + DOG_PHYS_REC_STEP_DT] >= 0
        ? buf[recOff + DOG_PHYS_REC_STEP_DT]
        : fallbackDt;
    const maxBendRad =
      Number.isFinite(buf[recOff + DOG_PHYS_REC_MAX_BEND_RAD]) &&
      buf[recOff + DOG_PHYS_REC_MAX_BEND_RAD] > 0
        ? buf[recOff + DOG_PHYS_REC_MAX_BEND_RAD]
        : 1.08;
    const compliance =
      Number.isFinite(buf[recOff + DOG_PHYS_REC_ELASTIC_COMPLIANCE]) &&
      buf[recOff + DOG_PHYS_REC_ELASTIC_COMPLIANCE] >= 0
        ? buf[recOff + DOG_PHYS_REC_ELASTIC_COMPLIANCE]
        : 0.22;

    const xOff = recOff + DOG_PHYS_REC_X_OFF;
    const yOff = recOff + DOG_PHYS_REC_Y_OFF;
    const zOff = recOff + DOG_PHYS_REC_Z_OFF;
    const yawOff = recOff + DOG_PHYS_REC_YAW_OFF;
    const supOff = recOff + DOG_PHYS_REC_SUPPORT_Y_OFF;

    for (let n = 0; n < nodeCount; n++) {
      _scratchX[n] = buf[xOff + n];
      _scratchY[n] = buf[yOff + n];
      _scratchZ[n] = buf[zOff + n];
      _scratchYaw[n] = buf[yawOff + n];
      _scratchSupportY[n] = buf[supOff + n];
    }

    solveBidirectionalSpinePass(
      _scratchX,
      _scratchZ,
      _scratchYaw,
      nodeCount,
      isReversing,
      SANE_SEGMENT_SPACING,
      SANE_HERO_LINK_DIST,
      SANE_CABOOSE_LINK_DIST,
      maxBendRad,
      !isReversing,
      compliance,
      DOG_PHYS_MIN_COMPRESSION_RATIO,
      DOG_PHYS_MAX_STRETCH_RATIO,
      DOG_PHYS_MAX_ANGLE_PULL_M
    );

    solveSpineVerticalCoupling(
      _scratchX,
      _scratchY,
      _scratchZ,
      _scratchSupportY,
      nodeCount,
      isReversing,
      stepDt,
      SANE_SEGMENT_SPACING,
      SANE_HERO_LINK_DIST,
      SANE_CABOOSE_LINK_DIST
    );

    for (let n = 0; n < nodeCount; n++) {
      buf[xOff + n] = _scratchX[n];
      buf[yOff + n] = _scratchY[n];
      buf[zOff + n] = _scratchZ[n];
      buf[yawOff + n] = _scratchYaw[n];
    }
    buf[recOff + DOG_PHYS_REC_OUT_MOVED] = 1;
  }

  let totalPairSeparations = 0;

  // Pass B: 3-pass AABB-pruned dog-vs-dog circle separation
  if ((hdrFlags & DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP) !== 0 && dogCount >= 2) {
    const pairPad = 2 * Math.max(DOG_PHYS_HEAD_RADIUS_M, DOG_PHYS_BODY_RADIUS_M);
    _pairBoundsDirty.fill(1, 0, dogCount);
    _activeInPass.fill(1, 0, dogCount);

    for (let pass = 0; pass < 3; pass++) {
      _movedNextPass.fill(0, 0, dogCount);
      let anyMovedThisPass = false;

      for (let ia = 0; ia < dogCount; ia++) {
        if (_dogIsFar[ia] === 1) continue;
        const recA = _dogRecordOffsets[ia];
        const countA = _dogNodeCounts[ia];
        const activeA = pass === 0 || _activeInPass[ia] !== 0;

        for (let ib = ia + 1; ib < dogCount; ib++) {
          if (_dogIsFar[ib] === 1) continue;
          if (!activeA && _activeInPass[ib] === 0) continue;
          const recB = _dogRecordOffsets[ib];
          const countB = _dogNodeCounts[ib];

          if (_pairBoundsDirty[ia] === 1) {
            refreshWorkerDogBounds(ia, buf, recA, countA);
          }
          if (_pairBoundsDirty[ib] === 1) {
            refreshWorkerDogBounds(ib, buf, recB, countB);
          }

          const ao = ia * 4;
          const bo = ib * 4;
          if (
            !Number.isFinite(_pairBounds[ao]) ||
            !Number.isFinite(_pairBounds[bo]) ||
            _pairBounds[bo] - _pairBounds[ao + 1] >= pairPad ||
            _pairBounds[ao] - _pairBounds[bo + 1] >= pairPad ||
            _pairBounds[bo + 2] - _pairBounds[ao + 3] >= pairPad ||
            _pairBounds[ao + 2] - _pairBounds[bo + 3] >= pairPad
          ) {
            continue;
          }

          const axOff = recA + DOG_PHYS_REC_X_OFF;
          const ayOff = recA + DOG_PHYS_REC_Y_OFF;
          const azOff = recA + DOG_PHYS_REC_Z_OFF;
          const bxOff = recB + DOG_PHYS_REC_X_OFF;
          const byOff = recB + DOG_PHYS_REC_Y_OFF;
          const bzOff = recB + DOG_PHYS_REC_Z_OFF;

          for (let na = 0; na < countA; na++) {
            const ax = buf[axOff + na];
            const az = buf[azOff + na];
            const ay = buf[ayOff + na];
            if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(ay)) continue;
            const rA = na === 0 ? DOG_PHYS_HEAD_RADIUS_M : DOG_PHYS_BODY_RADIUS_M;
            const aMinY = Math.max(0, ay);
            const aMaxY = aMinY + DOG_PHYS_CLIMB_CLEARANCE_H;
            for (let nb = 0; nb < countB; nb++) {
              const bx = buf[bxOff + nb];
              const bz = buf[bzOff + nb];
              const by = buf[byOff + nb];
              if (!Number.isFinite(bx) || !Number.isFinite(bz) || !Number.isFinite(by)) continue;
              const bMinY = Math.max(0, by);
              const bMaxY = bMinY + DOG_PHYS_CLIMB_CLEARANCE_H;
              if (aMinY >= bMaxY || bMinY >= aMaxY) continue;
              const rB = nb === 0 ? DOG_PHYS_HEAD_RADIUS_M : DOG_PHYS_BODY_RADIUS_M;
              const minD = rA + rB;
              const dx = buf[axOff + na] - bx;
              const dz = buf[azOff + na] - bz;
              const distSq = dx * dx + dz * dz;
              if (!Number.isFinite(distSq) || distSq >= minD * minD) continue;
              let nx = 1;
              let nz = 0;
              let dist = 0;
              if (distSq > 1e-8) {
                dist = Math.sqrt(distSq);
                nx = dx / dist;
                nz = dz / dist;
              }
              const halfPush = (minD - dist) * 0.52;
              buf[axOff + na] += nx * halfPush;
              buf[azOff + na] += nz * halfPush;
              buf[bxOff + nb] -= nx * halfPush;
              buf[bzOff + nb] -= nz * halfPush;
              _pairBoundsDirty[ia] = 1;
              _pairBoundsDirty[ib] = 1;
              _activeInPass[ia] = 1;
              _activeInPass[ib] = 1;
              _movedNextPass[ia] = 1;
              _movedNextPass[ib] = 1;
              buf[recA + DOG_PHYS_REC_OUT_MOVED] = 1;
              buf[recB + DOG_PHYS_REC_OUT_MOVED] = 1;
              anyMovedThisPass = true;
              totalPairSeparations++;
            }
          }
        }
      }

      if (!anyMovedThisPass) break;
      for (let i = 0; i < dogCount; i++) {
        _activeInPass[i] = _movedNextPass[i];
      }
    }
  }

  buf[DOG_PHYS_HDR_OUT_PAIR_SEPS] = totalPairSeparations;
  return totalPairSeparations;
}
