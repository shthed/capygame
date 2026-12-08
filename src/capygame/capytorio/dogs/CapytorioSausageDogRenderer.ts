/**
 * Pooled, zero-per-frame-allocation Three.js renderer for Capytorio Milestone 2
 * Non-Lethal Sausage Dogs, Permanent 4x4 Kennels, and Turret/Boop VFX.
 *
 * - Renders elongated Sausage Dog torsos as seamless, C1-continuous cubic Hermite
 *   tubular meshes joining concentric spherical chest and rump hubs (PR #70).
 * - Reuses `CapytorioSharedItemPoolWriter` for all stolen items carried along dog spines
 *   (zero duplicate item geometries or extra draw calls).
 * - Positions `this.root` at `(0, 0, 0)` and applies `DOG_WORLD_ORIGIN_X` (`1200`) /
 *   `DOG_WORLD_ORIGIN_Z` (`0`) consistently across all meshes and pushed items.
 * - Chunk target: `feature-capytorio-dogs`.
 */

import * as THREE from 'three';
import type {
  CapytorioSausageDogEvolutionTier,
  CapytorioSausageDogRendererHandle,
  CapytorioSausageDogState,
  CapytorioSausageDogSystemHandle,
  CapytorioSharedItemPoolWriter,
} from './CapytorioDogContracts';
import {
  evaluateRealisticLimbPose,
  type RealisticLimbPose,
  SANE_CABOOSE_LINK_DIST,
  SANE_HERO_LINK_DIST,
  SANE_SEGMENT_SPACING,
} from '../../engine/physics/QuadrupedGaitSolver';
import {
  computeKennelVisualScale,
  DOG_WORLD_ORIGIN_X,
  DOG_WORLD_ORIGIN_Z,
  getKennelStoredItemTotal,
  isKennelChestFullByCount,
  SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT,
} from './CapytorioTurretCombatMath';
import {
  type CapytorioDogSpineView,
  type CapytorioDogVfxEvent,
  kennelCenterLocal,
  MAX_SAUSAGE_DOGS,
  MAX_SAUSAGE_DOG_KENNELS,
  MAX_SAUSAGE_DOG_VFX_EVENTS,
  MAX_SPINE_NODES,
  SAUSAGE_DOG_VISUAL_SCALE,
} from './CapytorioSausageDogSystem';
import {
  CLOUD_CODE_SLOWDOWN_MIST,
  DRONE_CODE_DESTROYER,
  DRONE_CODE_DISTRACTOR,
  MAX_COMBAT_CLOUDS,
  MAX_COMBAT_PROJECTILES,
  MAX_ESCORT_DRONES,
  PROJ_CODE_ATOMIC_BOMB,
  PROJ_CODE_CLUSTER_GRENADE,
  PROJ_CODE_CLUSTER_SUB,
  PROJ_CODE_DEFENDER_CAPSULE,
  PROJ_CODE_DESTROYER_CAPSULE,
  PROJ_CODE_DISTRACTOR_CAPSULE,
  PROJ_CODE_EXPLOSIVE_ROCKET,
  PROJ_CODE_POISON_CAPSULE,
  PROJ_CODE_ROCKET,
  PROJ_CODE_SLOWDOWN_CAPSULE,
} from './CapytorioCombatProjectilePool';

const MAX_BODY_TUBE_SLOTS = MAX_SAUSAGE_DOGS * 2;
const MAX_END_HUB_INSTANCES = MAX_SAUSAGE_DOGS * 2;
const MAX_EAR_INSTANCES = MAX_SAUSAGE_DOGS * 2;
const MAX_LEG_INSTANCES = MAX_SAUSAGE_DOGS * 4;
const MAX_SEGMENT_LEGS = MAX_SAUSAGE_DOGS * MAX_SPINE_NODES * 2;
const MAX_ZZZ_INSTANCES = MAX_SAUSAGE_DOG_KENNELS * 3;
const MAX_CULL_DIST_METERS = 1800;
const SUBMERGED_Y_THRESHOLD = -0.35;

/** Local unscaled torso tube radius matching the concentric chest and rump spheres for C1 seamless joins. */
export const SAUSAGE_DOG_BODY_TUBE_RADIUS = 0.245;
/** Local unscaled torso centerline height above ground matching chest and rump sphere centers. */
export const SAUSAGE_DOG_BODY_CENTER_Y = 0.36;
/** Local unscaled hip socket lateral offset tucked smoothly inside the sausage torso flank. */
export const SAUSAGE_DOG_LEG_HIP_X = 0.215;
/** Local unscaled hip socket height above ground (scaled 1.85x = ~0.49m, matching Forest Sanctuary Capybara mid-legs). */
export const SAUSAGE_DOG_LEG_HIP_Y = 0.265;
/** Local unscaled upper thigh length from hip socket to knee joint. */
export const SAUSAGE_DOG_UPPER_LEG_LEN = 0.130;
/** Local unscaled lower shin length from knee joint to ankle/paw center. */
export const SAUSAGE_DOG_LOWER_LEG_LEN = 0.112;
/** Gentle outward hip splay (radians) so every body segment's paws remain clearly visible from overhead Capytorio cameras. */
export const SAUSAGE_DOG_LEG_SPLAY_RAD = 0.30;
/** Hip stride swing amplitude (radians) for 2-joint metachronal millipede walking animation. */
export const SAUSAGE_DOG_LEG_HIP_AMP = 0.44;
/** Traveling gait phase lag per spine node (radians), matching Forest Sanctuary Capybara Dachshund segments. */
export const SAUSAGE_DOG_MILLIPEDE_PHASE_STEP = 0.92;
/** Cubic Hermite subdivisions per spine span for silky-smooth curvature around tight turns. */
export const SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN = 4;
/** Circular cross-section radial segments around the sausage body tube. */
export const SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS = 12;
export const SAUSAGE_DOG_TUBE_RING_VERTS = SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS + 1;
export const SAUSAGE_DOG_TUBE_MAX_SPANS = MAX_SPINE_NODES - 1;
export const SAUSAGE_DOG_TUBE_MAX_RINGS =
  SAUSAGE_DOG_TUBE_MAX_SPANS * SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN + 1;
export const SAUSAGE_DOG_TUBE_MAX_VERTS =
  SAUSAGE_DOG_TUBE_MAX_RINGS * SAUSAGE_DOG_TUBE_RING_VERTS;
export const SAUSAGE_DOG_TUBE_MAX_INDICES =
  SAUSAGE_DOG_TUBE_MAX_SPANS *
  SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN *
  SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS *
  6;

/**
 * Computes the traveling metachronal (millipede-style) gait phase for any spine node
 * (`0` = head front legs, `1..lastNode-1` = body segment legs, `lastNode` = caboose rear legs)
 * and lateral side (`-1` = left, `+1` = right).
 */
export function computeSausageDogSegmentLegPhase(
  gaitPhase: number,
  nodeIndex: number,
  side: -1 | 1
): number {
  return gaitPhase - nodeIndex * SAUSAGE_DOG_MILLIPEDE_PHASE_STEP + (side > 0 ? Math.PI : 0);
}

// Precomputed ring trig table and module-scoped scratch arrays (zero per-frame heap allocations)
const _ringCos = new Float32Array(SAUSAGE_DOG_TUBE_RING_VERTS);
const _ringSin = new Float32Array(SAUSAGE_DOG_TUBE_RING_VERTS);
for (let s = 0; s < SAUSAGE_DOG_TUBE_RING_VERTS; s++) {
  const phi = (s / SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS) * Math.PI * 2;
  _ringCos[s] = Math.cos(phi);
  _ringSin[s] = Math.sin(phi);
}

const _chordUx = new Float32Array(MAX_SPINE_NODES);
const _chordUz = new Float32Array(MAX_SPINE_NODES);
const _chordLen = new Float32Array(MAX_SPINE_NODES);
const _tanX = new Float32Array(MAX_SPINE_NODES);
const _tanY = new Float32Array(MAX_SPINE_NODES);
const _tanZ = new Float32Array(MAX_SPINE_NODES);
const _nodeTanXScratch = new Float32Array(MAX_SPINE_NODES);
const _nodeTanZScratch = new Float32Array(MAX_SPINE_NODES);

// Scratch arrays for filtering partially submerged spines during underground-belt transit
const _visX = new Float32Array(MAX_SPINE_NODES);
const _visY = new Float32Array(MAX_SPINE_NODES);
const _visZ = new Float32Array(MAX_SPINE_NODES);
const _visYaw = new Float32Array(MAX_SPINE_NODES);

export interface SausageDogTubeResult {
  ringCount: number;
  indexCount: number;
  headForwardYaw: number;
  tailForwardYaw: number;
}

const _tubeResultScratch: SausageDogTubeResult = {
  ringCount: 0,
  indexCount: 0,
  headForwardYaw: 0,
  tailForwardYaw: 0,
};

/**
 * Builds the fixed triangle index buffer for a pooled Sausage Dog body tube once at construction.
 * Winding is verified outward for the right-handed frame `(right, up, forward)` along head -> tail.
 */
export function buildSausageDogTubeIndices(): Uint16Array {
  const indices = new Uint16Array(SAUSAGE_DOG_TUBE_MAX_INDICES);
  const ringVerts = SAUSAGE_DOG_TUBE_RING_VERTS;
  const maxSegs = SAUSAGE_DOG_TUBE_MAX_SPANS * SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN;
  let ptr = 0;
  for (let r = 0; r < maxSegs; r++) {
    const row0 = r * ringVerts;
    const row1 = (r + 1) * ringVerts;
    for (let s = 0; s < SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS; s++) {
      const a = row0 + s;
      const b = row1 + s;
      const c = row1 + s + 1;
      const d = row0 + s + 1;
      indices[ptr++] = a;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = c;
      indices[ptr++] = b;
    }
  }
  return indices;
}

/**
 * Computes the smooth vertical walking ripple along the sausage body centerline,
 * tapering to exactly `0` at both ends (`uTotal = 0` at chest, `uTotal = 1` at rump)
 * so the tube stays flush with both spherical end hubs.
 */
export function evaluateSausageBodyBobY(
  gaitPhase: number,
  spanPos: number,
  totalSpans: number,
  dogScale: number
): number {
  if (totalSpans <= 0) return 0;
  const uTotal = spanPos / totalSpans;
  const endFade = Math.sin(uTotal * Math.PI);
  return Math.sin(gaitPhase - spanPos * 0.55) * 0.032 * dogScale * endFade;
}

/**
 * Writes a continuous, twist-free, C1-smooth cubic Hermite tubular Sausage Dog body
 * directly into pre-allocated `positions` and `normals` Float32Arrays (zero heap allocations).
 *
 * Also fills `outNodeTanX` / `outNodeTanZ` (optional) with each spine node's
 * unit head->tail tangent so carried items and tail align identically with the body.
 */
export function updateSmoothSausageBodyTube(
  spineX: Float32Array,
  spineZ: Float32Array,
  spineYaw: Float32Array,
  nodeCount: number,
  worldOriginX: number,
  worldOriginZ: number,
  baseCenterY: number,
  tubeRadius: number,
  gaitPhase: number,
  dogScale: number,
  positions: Float32Array,
  normals: Float32Array,
  outNodeTanX?: Float32Array,
  outNodeTanZ?: Float32Array,
  outResult: SausageDogTubeResult = _tubeResultScratch,
  spineY?: Float32Array
): SausageDogTubeResult {
  const safeNodes = Math.min(MAX_SPINE_NODES, Math.max(0, nodeCount));
  if (safeNodes < 2 || tubeRadius <= 1e-5) {
    outResult.ringCount = 0;
    outResult.indexCount = 0;
    outResult.headForwardYaw = safeNodes > 0 ? spineYaw[0] : 0;
    outResult.tailForwardYaw = safeNodes > 0 ? spineYaw[safeNodes - 1] : 0;
    return outResult;
  }

  const spans = safeNodes - 1;
  const fallbackHeadX = -Math.sin(spineYaw[0]);
  const fallbackHeadZ = -Math.cos(spineYaw[0]);

  // 1. Compute unit chord directions (head -> tail) and lengths across every spine span
  for (let k = 0; k < spans; k++) {
    const dx = spineX[k + 1] - spineX[k];
    const dz = spineZ[k + 1] - spineZ[k];
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) {
      _chordUx[k] = dx / len;
      _chordUz[k] = dz / len;
      _chordLen[k] = len;
    } else if (k > 0) {
      _chordUx[k] = _chordUx[k - 1];
      _chordUz[k] = _chordUz[k - 1];
      _chordLen[k] = 0;
    } else {
      _chordUx[k] = fallbackHeadX;
      _chordUz[k] = fallbackHeadZ;
      _chordLen[k] = 0;
    }
  }

  // 2. Angle-bisector interior tangents (exact circumcircle tangent for uniform arcs)
  for (let k = 1; k < spans; k++) {
    const tx = _chordUx[k - 1] + _chordUx[k];
    const tz = _chordUz[k - 1] + _chordUz[k];
    const tLen = Math.hypot(tx, tz);
    if (tLen > 1e-4) {
      _tanX[k] = tx / tLen;
      _tanZ[k] = tz / tLen;
    } else {
      _tanX[k] = _chordUx[k];
      _tanZ[k] = _chordUz[k];
    }
  }

  // Natural circular-arc boundary tangents at chest (node 0) and rump (node spans)
  if (spans === 1) {
    _tanX[0] = _chordUx[0];
    _tanZ[0] = _chordUz[0];
    _tanX[1] = _chordUx[0];
    _tanZ[1] = _chordUz[0];
  } else {
    const sx0 = 2 * _chordUx[0] - _tanX[1];
    const sz0 = 2 * _chordUz[0] - _tanZ[1];
    const sLen0 = Math.hypot(sx0, sz0);
    if (sLen0 > 1e-4 && (sx0 * _chordUx[0] + sz0 * _chordUz[0]) / sLen0 > 0.25) {
      _tanX[0] = sx0 / sLen0;
      _tanZ[0] = sz0 / sLen0;
    } else {
      _tanX[0] = _chordUx[0];
      _tanZ[0] = _chordUz[0];
    }

    const lastSpan = spans - 1;
    const sxE = 2 * _chordUx[lastSpan] - _tanX[lastSpan];
    const szE = 2 * _chordUz[lastSpan] - _tanZ[lastSpan];
    const sLenE = Math.hypot(sxE, szE);
    if (sLenE > 1e-4 && (sxE * _chordUx[lastSpan] + szE * _chordUz[lastSpan]) / sLenE > 0.25) {
      _tanX[spans] = sxE / sLenE;
      _tanZ[spans] = szE / sLenE;
    } else {
      _tanX[spans] = _chordUx[lastSpan];
      _tanZ[spans] = _chordUz[lastSpan];
    }
  }

  // Smooth vertical (Y) Catmull-Rom tangents for 3D climbing arches
  if (spineY) {
    for (let k = 0; k < safeNodes; k++) {
      const yPrev = Math.max(0, spineY[Math.max(0, k - 1)]);
      const yCurr = Math.max(0, spineY[k]);
      const yNext = Math.max(0, spineY[Math.min(spans, k + 1)]);
      if (k === 0) {
        _tanY[0] = yNext - yCurr;
      } else if (k === spans) {
        _tanY[spans] = yCurr - yPrev;
      } else {
        _tanY[k] = 0.5 * (yNext - yPrev);
      }
    }
  } else {
    for (let k = 0; k < safeNodes; k++) {
      _tanY[k] = 0;
    }
  }

  if (outNodeTanX && outNodeTanZ) {
    for (let k = 0; k < safeNodes; k++) {
      outNodeTanX[k] = _tanX[k];
      outNodeTanZ[k] = _tanZ[k];
    }
  }

  // 3. Evaluate subdivided 3D cubic Hermite rings and write positions + outward normals in-place
  const subdivs = SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN;
  const ringVerts = SAUSAGE_DOG_TUBE_RING_VERTS;
  const totalRings = spans * subdivs + 1;
  const bobScale = 0.032 * dogScale;
  const piOverSpans = Math.PI / spans;

  let ringIdx = 0;
  for (let k = 0; k < spans; k++) {
    const p0x = worldOriginX + spineX[k];
    const p0z = worldOriginZ + spineZ[k];
    const p1x = worldOriginX + spineX[k + 1];
    const p1z = worldOriginZ + spineZ[k + 1];
    const p0y = baseCenterY + (spineY ? Math.max(0, spineY[k]) : 0);
    const p1y = baseCenterY + (spineY ? Math.max(0, spineY[k + 1]) : 0);
    const segLen = _chordLen[k];
    // Gently shorten Hermite tangents on sharp corners so 55-65 deg bends stay round with zero pinching
    const dot0 = Math.max(0.2, _tanX[k] * _chordUx[k] + _tanZ[k] * _chordUz[k]);
    const dot1 = Math.max(0.2, _tanX[k + 1] * _chordUx[k] + _tanZ[k + 1] * _chordUz[k]);
    const mScale0 = segLen * (0.55 + 0.45 * dot0);
    const mScale1 = segLen * (0.55 + 0.45 * dot1);
    const m0x = _tanX[k] * mScale0;
    const m0z = _tanZ[k] * mScale0;
    const m1x = _tanX[k + 1] * mScale1;
    const m1z = _tanZ[k + 1] * mScale1;
    const m0y = _tanY[k];
    const m1y = _tanY[k + 1];

    const subEnd = k === spans - 1 ? subdivs : subdivs - 1;
    for (let sub = 0; sub <= subEnd; sub++) {
      const u = sub / subdivs;
      const u2 = u * u;
      const u3 = u2 * u;

      // 3D Cubic Hermite position along (X, Y, Z) centerline
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      const cx = h00 * p0x + h10 * m0x + h01 * p1x + h11 * m1x;
      const cz = h00 * p0z + h10 * m0z + h01 * p1z + h11 * m1z;
      const hermiteY = h00 * p0y + h10 * m0y + h01 * p1y + h11 * m1y;

      // Smooth vertical walking ripple and its analytical derivative wrt span parameter
      const spanPos = k + u;
      const phaseAngle = gaitPhase - spanPos * 0.55;
      const fadeAngle = spanPos * piOverSpans;
      const sinFade = Math.sin(fadeAngle);
      const cosFade = Math.cos(fadeAngle);
      const sinWave = Math.sin(phaseAngle);
      const cosWave = Math.cos(phaseAngle);
      const cy = hermiteY + sinWave * bobScale * sinFade;
      const dBobDu =
        bobScale * (-0.55 * cosWave * sinFade + sinWave * piOverSpans * cosFade);

      // Analytical Hermite tangent in XZ + Y
      const dh00 = 6 * u2 - 6 * u;
      const dh10 = 3 * u2 - 4 * u + 1;
      const dh01 = -6 * u2 + 6 * u;
      const dh11 = 3 * u2 - 2 * u;
      let fx = dh00 * p0x + dh10 * m0x + dh01 * p1x + dh11 * m1x;
      let fz = dh00 * p0z + dh10 * m0z + dh01 * p1z + dh11 * m1z;
      let fy = dh00 * p0y + dh10 * m0y + dh01 * p1y + dh11 * m1y + dBobDu;

      const xzLen = Math.hypot(fx, fz);
      if (xzLen < 1e-4) {
        fx = _tanX[k];
        fz = _tanZ[k];
        fy = 0;
      }

      const fLen = Math.hypot(fx, fy, fz);
      fx /= fLen;
      fy /= fLen;
      fz /= fLen;

      // Twist-free world-up orthonormal frame: right = normalize(worldUp x forward) = normalize(fz, 0, -fx)
      let rx = fz;
      let rz = -fx;
      const rLen = Math.hypot(rx, rz);
      if (rLen > 1e-5) {
        rx /= rLen;
        rz /= rLen;
      } else {
        rx = 1;
        rz = 0;
      }

      // up = forward x right (since ry = 0: up = (fy*rz, fz*rx - fx*rz, -fy*rx))
      const ux = fy * rz;
      const uy = fz * rx - fx * rz;
      const uz = -fy * rx;

      const baseFloat = ringIdx * ringVerts * 3;
      for (let s = 0; s < ringVerts; s++) {
        const c = _ringCos[s];
        const sn = _ringSin[s];
        const nx = rx * c + ux * sn;
        const ny = uy * sn;
        const nz = rz * c + uz * sn;
        const vOff = baseFloat + s * 3;
        normals[vOff + 0] = nx;
        normals[vOff + 1] = ny;
        normals[vOff + 2] = nz;
        positions[vOff + 0] = cx + nx * tubeRadius;
        positions[vOff + 1] = cy + ny * tubeRadius;
        positions[vOff + 2] = cz + nz * tubeRadius;
      }

      ringIdx++;
    }
  }

  outResult.ringCount = totalRings;
  outResult.indexCount = spans * subdivs * SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS * 6;
  outResult.headForwardYaw = Math.atan2(-_tanX[0], -_tanZ[0]);
  outResult.tailForwardYaw = Math.atan2(-_tanX[spans], -_tanZ[spans]);
  return outResult;
}

// Module-scoped zero-alloc scratch objects
const _dummy = new THREE.Object3D();
_dummy.rotation.order = 'YXZ';
const _beamDir = new THREE.Vector3();
const _beamUp = new THREE.Vector3(0, 1, 0);
const _beamQuat = new THREE.Quaternion();
const _color = new THREE.Color();
const _limbPose: RealisticLimbPose = {
  hipPitch: 0,
  kneePitch: 0,
  anklePitch: 0,
  hipDropFactor: 1,
  suspensionBounce: 0,
  pelvicRoll: 0,
};

const _segMat = new THREE.Matrix4();
const _hipLocalMat = new THREE.Matrix4();
const _kneeLocalMat = new THREE.Matrix4();
const _pawLocalMat = new THREE.Matrix4();
const _upperWorldMat = new THREE.Matrix4();
const _lowerWorldMat = new THREE.Matrix4();
const _pawWorldMat = new THREE.Matrix4();
const _scratchPos = new THREE.Vector3();
const _scratchQuat = new THREE.Quaternion();
const _scratchScale = new THREE.Vector3();
const _unitScale = new THREE.Vector3(1, 1, 1);
const _scratchEuler = new THREE.Euler(0, 0, 0, 'XYZ');

// Scratch fallback spine arrays if a custom mock handle without `getDogSpineViews` is passed
const _fallbackX = new Float32Array(MAX_SPINE_NODES);
const _fallbackY = new Float32Array(MAX_SPINE_NODES);
const _fallbackZ = new Float32Array(MAX_SPINE_NODES);
const _fallbackYaw = new Float32Array(MAX_SPINE_NODES);

const LEG_PHASE_OFFSETS: readonly [number, number, number, number] = [0, Math.PI, Math.PI, 0];
const LEG_SIDE_SIGNS: readonly [number, number, number, number] = [-1, 1, -1, 1];

interface DogSystemWithInternals extends CapytorioSausageDogSystemHandle {
  getDogSpineViews?: (dogId: number) => Readonly<CapytorioDogSpineView> | null;
  getVfxPool?: () => readonly CapytorioDogVfxEvent[];
}

interface PooledDogBodyTube {
  bodyMesh: THREE.Mesh;
  bodyPositions: Float32Array;
  bodyNormals: Float32Array;
  bodyPosAttr: THREE.BufferAttribute;
  bodyNormAttr: THREE.BufferAttribute;
  lastTailYaw: number;
}

function getTierCoatColorHex(tier: CapytorioSausageDogEvolutionTier): number {
  if (tier === 'behemoth') return 0xb91c1c;
  if (tier === 'big') return 0x9a3412;
  if (tier === 'medium') return 0xc2410c;
  return 0xd97706;
}

function fillFallbackSpine(dog: CapytorioSausageDogState): number {
  const nodeCount = Math.min(MAX_SPINE_NODES, Math.max(2, dog.bodySegments + 1));
  if (Array.isArray(dog.spineCoords) && dog.spineCoords.length >= 4) {
    const pairs = Math.min(nodeCount, Math.floor(dog.spineCoords.length / 2));
    for (let i = 0; i < pairs; i++) {
      _fallbackX[i] = dog.spineCoords[i * 2];
      _fallbackZ[i] = dog.spineCoords[i * 2 + 1];
      _fallbackY[i] = dog.ly;
      _fallbackYaw[i] = dog.yaw;
    }
    for (let i = pairs; i < nodeCount; i++) {
      const len = i === 1 ? SANE_HERO_LINK_DIST : i === nodeCount - 1 ? SANE_CABOOSE_LINK_DIST : SANE_SEGMENT_SPACING;
      _fallbackX[i] = _fallbackX[i - 1] - Math.sin(dog.yaw) * len;
      _fallbackZ[i] = _fallbackZ[i - 1] - Math.cos(dog.yaw) * len;
      _fallbackY[i] = dog.ly;
      _fallbackYaw[i] = dog.yaw;
    }
    return nodeCount;
  }

  const fx = Math.sin(dog.yaw);
  const fz = Math.cos(dog.yaw);
  let dist = 0;
  for (let i = 0; i < nodeCount; i++) {
    if (i > 0) {
      dist += i === 1 ? SANE_HERO_LINK_DIST : i === nodeCount - 1 ? SANE_CABOOSE_LINK_DIST : SANE_SEGMENT_SPACING;
    }
    _fallbackX[i] = dog.lx - fx * dist;
    _fallbackY[i] = dog.ly;
    _fallbackZ[i] = dog.lz - fz * dist;
    _fallbackYaw[i] = dog.yaw;
  }
  return nodeCount;
}

export class CapytorioSausageDogRenderer implements CapytorioSausageDogRendererHandle {
  public readonly root = new THREE.Group();

  private readonly headMesh: THREE.InstancedMesh;
  private readonly snoutMesh: THREE.InstancedMesh;
  private readonly noseMesh: THREE.InstancedMesh;
  private readonly eyeMesh: THREE.InstancedMesh;
  private readonly collarMesh: THREE.InstancedMesh;
  private readonly earMesh: THREE.InstancedMesh;
  private readonly endHubMesh: THREE.InstancedMesh;
  private readonly legMesh: THREE.InstancedMesh;
  private readonly segmentUpperLegInstanced: THREE.InstancedMesh;
  private readonly segmentLowerLegInstanced: THREE.InstancedMesh;
  private readonly segmentPawInstanced: THREE.InstancedMesh;
  private readonly tailMesh: THREE.InstancedMesh;

  private readonly bodyPool: PooledDogBodyTube[];
  private readonly tierCoatMaterials: Record<CapytorioSausageDogEvolutionTier, THREE.MeshStandardMaterial>;

  private readonly kennelBaseMesh: THREE.InstancedMesh;
  private readonly kennelRoofMesh: THREE.InstancedMesh;
  private readonly kennelDoorMesh: THREE.InstancedMesh;
  private readonly kennelZzzMesh: THREE.InstancedMesh;
  private readonly kennelFullRingMesh: THREE.InstancedMesh;
  private readonly kennelFullMarkerStemMesh: THREE.InstancedMesh;
  private readonly kennelFullMarkerDotMesh: THREE.InstancedMesh;

  private readonly muzzleMesh: THREE.InstancedMesh;
  private readonly flameMesh: THREE.InstancedMesh;
  private readonly boopRingMesh: THREE.InstancedMesh;
  private readonly laserBeamMesh: THREE.InstancedMesh;
  private readonly laserImpactMesh: THREE.InstancedMesh;
  private readonly combatProjectileMesh: THREE.InstancedMesh;
  private readonly combatCloudMesh: THREE.InstancedMesh;
  private readonly escortDroneMesh: THREE.InstancedMesh;
  private readonly laserLines: THREE.LineSegments;
  private readonly laserPosArray: Float32Array;
  private readonly laserPosAttr: THREE.BufferAttribute;

  private readonly allInstancedMeshes: THREE.InstancedMesh[];
  private readonly allGeometries: THREE.BufferGeometry[];
  private readonly allMaterials: THREE.Material[];
  private disposed = false;

  constructor() {
    this.root.name = 'CapytorioSausageDogRendererRoot';
    this.root.position.set(0, 0, 0);

    // --- Sculpted Organic Dachshund Geometries & Materials (PR #70 + PR #76) ---
    const headGeo = new THREE.SphereGeometry(0.275, 12, 10);
    headGeo.scale(0.90, 0.88, 1.10);
    const snoutGeo = new THREE.CylinderGeometry(0.095, 0.148, 0.34, 10);
    snoutGeo.rotateX(Math.PI * 0.5);
    const noseGeo = new THREE.SphereGeometry(0.062, 8, 6);
    const eyeGeo = new THREE.SphereGeometry(0.044, 8, 6);
    const collarGeo = new THREE.TorusGeometry(0.235, 0.046, 8, 14);
    const earGeo = new THREE.CapsuleGeometry(0.065, 0.16, 4, 8);
    earGeo.scale(0.55, 1.15, 1.15);
    const endHubGeo = new THREE.SphereGeometry(SAUSAGE_DOG_BODY_TUBE_RADIUS, 12, 10);
    const legGeo = new THREE.CapsuleGeometry(0.062, 0.20, 4, 8);
    const tailGeo = new THREE.CapsuleGeometry(0.044, 0.24, 4, 8);
    tailGeo.rotateX(Math.PI * 0.5);

    // Hip-pivoted upper thigh, knee-pivoted lower shin, and flat-soled forward-pointing paw (PR #76)
    const upperLegGeo = new THREE.CapsuleGeometry(0.058, 0.072, 4, 6);
    upperLegGeo.translate(0, -0.065, 0);
    const lowerLegGeo = new THREE.CapsuleGeometry(0.050, 0.062, 4, 6);
    lowerLegGeo.translate(0, -0.056, 0);
    const pawGeo = new THREE.SphereGeometry(0.068, 7, 6);
    pawGeo.scale(1.05, 0.52, 1.38);
    pawGeo.translate(0, 0, 0.028);

    const coatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
    });
    const darkFurMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      roughness: 0.78,
      metalness: 0.04,
    });
    const pawMat = new THREE.MeshStandardMaterial({
      color: 0x3b1a07,
      roughness: 0.84,
      metalness: 0.03,
    });
    const noseEyeMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.22,
      metalness: 0.15,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.45,
      metalness: 0.1,
    });

    // 4 shared tier coat materials for continuous tubular bodies (zero per-frame material allocation)
    this.tierCoatMaterials = {
      small: new THREE.MeshStandardMaterial({
        color: getTierCoatColorHex('small'),
        roughness: 0.72,
        metalness: 0.04,
      }),
      medium: new THREE.MeshStandardMaterial({
        color: getTierCoatColorHex('medium'),
        roughness: 0.72,
        metalness: 0.04,
      }),
      big: new THREE.MeshStandardMaterial({
        color: getTierCoatColorHex('big'),
        roughness: 0.72,
        metalness: 0.04,
      }),
      behemoth: new THREE.MeshStandardMaterial({
        color: getTierCoatColorHex('behemoth'),
        roughness: 0.72,
        metalness: 0.04,
      }),
    };

    this.headMesh = this.makeInstanced(headGeo, coatMat, MAX_SAUSAGE_DOGS, 'SausageDogHeads', true);
    this.snoutMesh = this.makeInstanced(snoutGeo, coatMat, MAX_SAUSAGE_DOGS, 'SausageDogSnouts', true);
    this.noseMesh = this.makeInstanced(noseGeo, noseEyeMat, MAX_SAUSAGE_DOGS, 'SausageDogNoses');
    this.eyeMesh = this.makeInstanced(eyeGeo, noseEyeMat, MAX_EAR_INSTANCES, 'SausageDogEyes');
    this.collarMesh = this.makeInstanced(collarGeo, collarMat, MAX_SAUSAGE_DOGS, 'SausageDogCollars');
    this.earMesh = this.makeInstanced(earGeo, darkFurMat, MAX_EAR_INSTANCES, 'SausageDogEars');
    this.endHubMesh = this.makeInstanced(endHubGeo, coatMat, MAX_END_HUB_INSTANCES, 'SausageDogEndHubs', true);
    this.legMesh = this.makeInstanced(legGeo, darkFurMat, MAX_LEG_INSTANCES, 'SausageDogLegs');
    this.segmentUpperLegInstanced = this.makeInstanced(
      upperLegGeo,
      darkFurMat,
      MAX_SEGMENT_LEGS,
      'SausageDogSegmentUpperLegs'
    );
    this.segmentLowerLegInstanced = this.makeInstanced(
      lowerLegGeo,
      darkFurMat,
      MAX_SEGMENT_LEGS,
      'SausageDogSegmentLowerLegs'
    );
    this.segmentPawInstanced = this.makeInstanced(
      pawGeo,
      pawMat,
      MAX_SEGMENT_LEGS,
      'SausageDogSegmentPaws'
    );
    this.tailMesh = this.makeInstanced(tailGeo, coatMat, MAX_SAUSAGE_DOGS, 'SausageDogTails', true);

    // Pre-allocated smooth C1 cubic Hermite tubular body mesh pool (zero per-frame heap allocations;
    // 2x slots allow split head + tail visible runs during underground-belt submersion without bridging gaps)
    const sharedTubeIndexAttr = new THREE.BufferAttribute(buildSausageDogTubeIndices(), 1);
    this.bodyPool = [];
    const bodyGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < MAX_BODY_TUBE_SLOTS; i++) {
      const bodyPositions = new Float32Array(SAUSAGE_DOG_TUBE_MAX_VERTS * 3);
      const bodyNormals = new Float32Array(SAUSAGE_DOG_TUBE_MAX_VERTS * 3);
      const bodyPosAttr = new THREE.BufferAttribute(bodyPositions, 3);
      bodyPosAttr.setUsage(THREE.DynamicDrawUsage);
      const bodyNormAttr = new THREE.BufferAttribute(bodyNormals, 3);
      bodyNormAttr.setUsage(THREE.DynamicDrawUsage);

      const bodyGeo = new THREE.BufferGeometry();
      bodyGeo.setAttribute('position', bodyPosAttr);
      bodyGeo.setAttribute('normal', bodyNormAttr);
      bodyGeo.setIndex(sharedTubeIndexAttr);
      bodyGeo.setDrawRange(0, 0);
      bodyGeos.push(bodyGeo);

      const bodyMesh = new THREE.Mesh(bodyGeo, this.tierCoatMaterials.small);
      bodyMesh.name = `SausageDogBodyTube_${i}`;
      bodyMesh.visible = false;
      bodyMesh.frustumCulled = false;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyMesh.userData.ignoreCameraFade = true;
      this.root.add(bodyMesh);

      this.bodyPool.push({
        bodyMesh,
        bodyPositions,
        bodyNormals,
        bodyPosAttr,
        bodyNormAttr,
        lastTailYaw: 0,
      });
    }

    // --- Cozy 4x4 Kennel Geometries & Materials ---
    const kennelBaseGeo = new THREE.BoxGeometry(6.8, 2.8, 6.8);
    const kennelRoofGeo = new THREE.ConeGeometry(5.6, 2.4, 4);
    kennelRoofGeo.rotateY(Math.PI * 0.25);
    const kennelDoorGeo = new THREE.BoxGeometry(2.1, 1.9, 0.36);
    const zzzGeo = new THREE.SphereGeometry(0.38, 8, 6);
    const kennelFullRingGeo = new THREE.TorusGeometry(4.6, 0.24, 8, 28);
    kennelFullRingGeo.rotateX(Math.PI * 0.5);
    const kennelFullStemGeo = new THREE.CapsuleGeometry(0.34, 1.35, 6, 10);
    const kennelFullDotGeo = new THREE.SphereGeometry(0.38, 10, 8);

    const kennelWallMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      roughness: 0.85,
      metalness: 0.04,
    });
    const kennelRoofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.08,
    });
    const kennelDoorMat = new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.95,
      metalness: 0.0,
    });
    const zzzMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.85,
    });
    const kennelFullRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.86,
    });
    const kennelFullMarkerMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.28,
      metalness: 0.2,
    });

    this.kennelBaseMesh = this.makeInstanced(kennelBaseGeo, kennelWallMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelBases');
    this.kennelRoofMesh = this.makeInstanced(kennelRoofGeo, kennelRoofMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelRoofs', true);
    this.kennelDoorMesh = this.makeInstanced(kennelDoorGeo, kennelDoorMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelDoors');
    this.kennelZzzMesh = this.makeInstanced(zzzGeo, zzzMat, MAX_ZZZ_INSTANCES, 'SausageDogKennelZzz');
    this.kennelFullRingMesh = this.makeInstanced(kennelFullRingGeo, kennelFullRingMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelFullRings');
    this.kennelFullMarkerStemMesh = this.makeInstanced(kennelFullStemGeo, kennelFullMarkerMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelFullStems');
    this.kennelFullMarkerDotMesh = this.makeInstanced(kennelFullDotGeo, kennelFullMarkerMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelFullDots');

    // --- Pooled Turret & Boop VFX ---
    const muzzleGeo = new THREE.SphereGeometry(0.34, 8, 6);
    const flameGeo = new THREE.ConeGeometry(0.9, 3.4, 8);
    flameGeo.rotateX(Math.PI * 0.5);
    const boopRingGeo = new THREE.TorusGeometry(0.68, 0.11, 6, 16);
    boopRingGeo.rotateX(Math.PI * 0.5);
    const laserBeamGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.0, 6, 1, true);
    const laserImpactGeo = new THREE.SphereGeometry(0.24, 8, 6);

    const muzzleMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.72,
    });
    const boopMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
    });
    const laserBeamMat = new THREE.MeshBasicMaterial({
      color: 0xff2a55,
      transparent: true,
      opacity: 0.9,
    });
    const laserImpactMat = new THREE.MeshBasicMaterial({
      color: 0xff94a8,
      transparent: true,
      opacity: 0.92,
    });

    this.muzzleMesh = this.makeInstanced(muzzleGeo, muzzleMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'TurretMuzzleVfx');
    this.flameMesh = this.makeInstanced(flameGeo, flameMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'TurretFlameVfx');
    this.boopRingMesh = this.makeInstanced(boopRingGeo, boopMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'DogBoopVfx', true);
    this.laserBeamMesh = this.makeInstanced(laserBeamGeo, laserBeamMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'TurretLaserBeamCylinders');
    this.laserImpactMesh = this.makeInstanced(laserImpactGeo, laserImpactMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'TurretLaserImpacts');

    // --- Pooled Combat Projectiles, Lingering Clouds & Escort Drones (PR 3B) ---
    const combatProjGeo = new THREE.SphereGeometry(0.28, 8, 6);
    const combatCloudGeo = new THREE.CylinderGeometry(1.0, 1.0, 0.35, 18, 1, false);
    const escortDroneGeo = new THREE.OctahedronGeometry(0.42, 0);
    const combatProjMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const combatCloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const escortDroneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.55,
      emissive: 0x1e293b,
      emissiveIntensity: 0.35,
    });
    this.combatProjectileMesh = this.makeInstanced(
      combatProjGeo,
      combatProjMat,
      MAX_COMBAT_PROJECTILES,
      'CombatProjectiles',
      true
    );
    this.combatCloudMesh = this.makeInstanced(
      combatCloudGeo,
      combatCloudMat,
      MAX_COMBAT_CLOUDS,
      'CombatStatusClouds',
      true
    );
    this.escortDroneMesh = this.makeInstanced(
      escortDroneGeo,
      escortDroneMat,
      MAX_ESCORT_DRONES,
      'CombatEscortDrones',
      true
    );

    this.laserPosArray = new Float32Array(MAX_SAUSAGE_DOG_VFX_EVENTS * 2 * 3);
    this.laserPosAttr = new THREE.BufferAttribute(this.laserPosArray, 3);
    this.laserPosAttr.setUsage(THREE.DynamicDrawUsage);
    const laserGeo = new THREE.BufferGeometry();
    laserGeo.setAttribute('position', this.laserPosAttr);
    laserGeo.setDrawRange(0, 0);
    const laserMat = new THREE.LineBasicMaterial({ color: 0xff3b30 });
    this.laserLines = new THREE.LineSegments(laserGeo, laserMat);
    this.laserLines.name = 'TurretLaserBeams';
    this.laserLines.visible = false;
    this.laserLines.frustumCulled = false;
    this.root.add(this.laserLines);

    this.allInstancedMeshes = [
      this.headMesh,
      this.snoutMesh,
      this.noseMesh,
      this.eyeMesh,
      this.collarMesh,
      this.earMesh,
      this.endHubMesh,
      this.legMesh,
      this.segmentUpperLegInstanced,
      this.segmentLowerLegInstanced,
      this.segmentPawInstanced,
      this.tailMesh,
      this.kennelBaseMesh,
      this.kennelRoofMesh,
      this.kennelDoorMesh,
      this.kennelZzzMesh,
      this.kennelFullRingMesh,
      this.kennelFullMarkerStemMesh,
      this.kennelFullMarkerDotMesh,
      this.muzzleMesh,
      this.flameMesh,
      this.boopRingMesh,
      this.laserBeamMesh,
      this.laserImpactMesh,
      this.combatProjectileMesh,
      this.combatCloudMesh,
      this.escortDroneMesh,
    ];

    this.allGeometries = [
      headGeo,
      snoutGeo,
      noseGeo,
      eyeGeo,
      collarGeo,
      earGeo,
      endHubGeo,
      legGeo,
      upperLegGeo,
      lowerLegGeo,
      pawGeo,
      tailGeo,
      kennelBaseGeo,
      kennelRoofGeo,
      kennelDoorGeo,
      zzzGeo,
      kennelFullRingGeo,
      kennelFullStemGeo,
      kennelFullDotGeo,
      muzzleGeo,
      flameGeo,
      boopRingGeo,
      laserBeamGeo,
      laserImpactGeo,
      combatProjGeo,
      combatCloudGeo,
      escortDroneGeo,
      laserGeo,
      ...bodyGeos,
    ];

    this.allMaterials = [
      coatMat,
      darkFurMat,
      pawMat,
      noseEyeMat,
      collarMat,
      this.tierCoatMaterials.small,
      this.tierCoatMaterials.medium,
      this.tierCoatMaterials.big,
      this.tierCoatMaterials.behemoth,
      kennelWallMat,
      kennelRoofMat,
      kennelDoorMat,
      zzzMat,
      kennelFullRingMat,
      kennelFullMarkerMat,
      muzzleMat,
      flameMat,
      boopMat,
      laserBeamMat,
      laserImpactMat,
      combatProjMat,
      combatCloudMat,
      escortDroneMat,
      laserMat,
    ];
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number,
    name: string,
    hasInstanceColor: boolean = false
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (hasInstanceColor) {
      _color.setHex(0xffffff);
      mesh.setColorAt(0, _color);
      mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    }
    this.root.add(mesh);
    return mesh;
  }

  public sync(
    dogSystem: CapytorioSausageDogSystemHandle | null,
    itemPoolWriter: CapytorioSharedItemPoolWriter,
    camX: number,
    camZ: number,
    _dt: number,
    timeSec: number,
    visible: boolean,
    altitudeRadius: number,
    maxViewRadiusMeters?: number,
    showDogsOverride?: boolean,
    renderItemsOverride?: boolean,
    showIntermediatePaws: boolean = true
  ): void {
    if (this.disposed) return;

    const dogsVisibleAtAlt = showDogsOverride ?? altitudeRadius <= 420;
    const showRoot = visible && dogsVisibleAtAlt && dogSystem !== null;
    this.root.visible = showRoot;
    if (!showRoot || !dogSystem) {
      this.zeroAllCounts();
      return;
    }

    const sys = dogSystem as DogSystemWithInternals;
    const camLx = camX - DOG_WORLD_ORIGIN_X;
    const camLz = camZ - DOG_WORLD_ORIGIN_Z;
    const renderItemsAtScale = renderItemsOverride ?? altitudeRadius <= 260;
    const effectiveCullDist =
      maxViewRadiusMeters !== undefined && Number.isFinite(maxViewRadiusMeters)
        ? Math.min(MAX_CULL_DIST_METERS, Math.max(55, maxViewRadiusMeters))
        : MAX_CULL_DIST_METERS;
    const effectiveCullDistSq = effectiveCullDist * effectiveCullDist;
    // Scale intermediate paw visibility generously when FPS is healthy, and trim back to 75 m under load
    const segLegMaxDist = showIntermediatePaws ? Math.min(240, effectiveCullDist * 0.55) : 75;
    const segLegMaxDistSq = segLegMaxDist * segLegMaxDist;

    let headCount = 0;
    let snoutCount = 0;
    let noseCount = 0;
    let eyeCount = 0;
    let collarCount = 0;
    let earCount = 0;
    let endHubCount = 0;
    let legCount = 0;
    let segLegCount = 0;
    let tailCount = 0;
    let bodyVisIdx = 0;

    const dogs = dogSystem.getActiveDogs();
    const dogScale = SAUSAGE_DOG_VISUAL_SCALE;
    const bodyTubeRadius = SAUSAGE_DOG_BODY_TUBE_RADIUS * dogScale;

    for (let di = 0; di < dogs.length; di++) {
      const dog = dogs[di];
      if (dog.state === 'sleeping') continue;

      const ddx = dog.lx - camLx;
      const ddz = dog.lz - camLz;
      const distSq = ddx * ddx + ddz * ddz;
      if (distSq > effectiveCullDistSq) continue;

      const spineView = sys.getDogSpineViews ? sys.getDogSpineViews(dog.id) : null;
      let sX: Float32Array;
      let sY: Float32Array;
      let sZ: Float32Array;
      let sYaw: Float32Array;
      let nodeCount: number;

      if (spineView) {
        sX = spineView.x;
        sY = spineView.y;
        sZ = spineView.z;
        sYaw = spineView.yaw;
        nodeCount = Math.min(MAX_SPINE_NODES, Math.max(2, spineView.nodeCount));
      } else {
        nodeCount = fillFallbackSpine(dog);
        sX = _fallbackX;
        sY = _fallbackY;
        sZ = _fallbackZ;
        sYaw = _fallbackYaw;
      }

      const coatHex = getTierCoatColorHex(dog.tier);
      _color.setHex(coatHex);

      // Update continuous C1 cubic Hermite tubular body (splitting contiguous above-ground runs
      // during underground-belt transit so tubes never bridge across submerged tunnel gaps)
      let anySubmerged = false;
      for (let i = 0; i < nodeCount; i++) {
        if (sY[i] <= SUBMERGED_Y_THRESHOLD) {
          anySubmerged = true;
          break;
        }
      }

      let resolvedTailYaw = sYaw[nodeCount - 1];
      let hasTubeTangents = false;
      const tierMat = this.tierCoatMaterials[dog.tier] ?? this.tierCoatMaterials.small;

      if (!anySubmerged) {
        if (bodyVisIdx < this.bodyPool.length) {
          const bodySlot = this.bodyPool[bodyVisIdx];
          bodySlot.bodyMesh.material = tierMat;
          const baseCenterY = SAUSAGE_DOG_BODY_CENTER_Y * dogScale;
          if (nodeCount >= 2) {
            const tubeRes = updateSmoothSausageBodyTube(
              sX,
              sZ,
              sYaw,
              nodeCount,
              DOG_WORLD_ORIGIN_X,
              DOG_WORLD_ORIGIN_Z,
              baseCenterY,
              bodyTubeRadius,
              dog.gaitPhase,
              dogScale,
              bodySlot.bodyPositions,
              bodySlot.bodyNormals,
              _nodeTanXScratch,
              _nodeTanZScratch,
              _tubeResultScratch,
              sY
            );
            if (tubeRes.indexCount > 0) {
              bodySlot.bodyMesh.visible = true;
              bodySlot.bodyPosAttr.needsUpdate = true;
              bodySlot.bodyNormAttr.needsUpdate = true;
              bodySlot.bodyMesh.geometry.setDrawRange(0, tubeRes.indexCount);
              resolvedTailYaw = tubeRes.tailForwardYaw;
              bodySlot.lastTailYaw = tubeRes.tailForwardYaw;
              hasTubeTangents = true;
            } else {
              bodySlot.bodyMesh.visible = false;
              bodySlot.bodyMesh.geometry.setDrawRange(0, 0);
            }
          } else {
            bodySlot.bodyMesh.visible = false;
            bodySlot.bodyMesh.geometry.setDrawRange(0, 0);
          }
          bodyVisIdx++;
        }
      } else {
        let runIdx = 0;
        while (runIdx < nodeCount) {
          while (runIdx < nodeCount && sY[runIdx] <= SUBMERGED_Y_THRESHOLD) {
            runIdx++;
          }
          if (runIdx >= nodeCount) break;
          let runLen = 0;
          while (runIdx < nodeCount && sY[runIdx] > SUBMERGED_Y_THRESHOLD) {
            _visX[runLen] = sX[runIdx];
            _visY[runLen] = Math.max(0, sY[runIdx]);
            _visZ[runLen] = sZ[runIdx];
            _visYaw[runLen] = sYaw[runIdx];
            runLen++;
            runIdx++;
          }
          const runEnd = runIdx - 1;
          if (runLen >= 2 && bodyVisIdx < this.bodyPool.length) {
            const bodySlot = this.bodyPool[bodyVisIdx];
            bodySlot.bodyMesh.material = tierMat;
            const runCenterY = SAUSAGE_DOG_BODY_CENTER_Y * dogScale;
            const tubeRes = updateSmoothSausageBodyTube(
              _visX,
              _visZ,
              _visYaw,
              runLen,
              DOG_WORLD_ORIGIN_X,
              DOG_WORLD_ORIGIN_Z,
              runCenterY,
              bodyTubeRadius,
              dog.gaitPhase,
              dogScale,
              bodySlot.bodyPositions,
              bodySlot.bodyNormals,
              undefined,
              undefined,
              _tubeResultScratch,
              _visY
            );
            if (tubeRes.indexCount > 0) {
              bodySlot.bodyMesh.visible = true;
              bodySlot.bodyPosAttr.needsUpdate = true;
              bodySlot.bodyNormAttr.needsUpdate = true;
              bodySlot.bodyMesh.geometry.setDrawRange(0, tubeRes.indexCount);
              if (runEnd === nodeCount - 1) {
                resolvedTailYaw = tubeRes.tailForwardYaw;
                bodySlot.lastTailYaw = tubeRes.tailForwardYaw;
              }
              bodyVisIdx++;
            } else {
              bodySlot.bodyMesh.visible = false;
              bodySlot.bodyMesh.geometry.setDrawRange(0, 0);
            }
          }
        }
      }

      // Head, snout, nose, eyes, collar, floppy ears, concentric chest hub & front legs (hidden while submerged)
      const totalSpans = Math.max(1, nodeCount - 1);
      const isAtRest = Math.abs(dog.gaitPhase) < 1e-4 && Math.max(0, sY[0]) < 0.04;
      const strideScale = isAtRest ? 0 : 0.95;

      if (sY[0] > SUBMERGED_Y_THRESHOLD && headCount < MAX_SAUSAGE_DOGS) {
        const hx = DOG_WORLD_ORIGIN_X + sX[0];
        const hy = sY[0];
        const hz = DOG_WORLD_ORIGIN_Z + sZ[0];
        const hyaw = sYaw[0];
        const sinY = Math.sin(hyaw);
        const cosY = Math.cos(hyaw);
        const rightX = cosY;
        const rightZ = -sinY;

        evaluateRealisticLimbPose(dog.gaitPhase, 1, 0.42, 1.0, _limbPose);
        const headBob = _limbPose.suspensionBounce * dogScale;

        // Concentric spherical chest hub matching the front ring of the tubular body seamlessly
        if (endHubCount < MAX_END_HUB_INSTANCES) {
          _dummy.position.set(hx, hy + SAUSAGE_DOG_BODY_CENTER_Y * dogScale, hz);
          _dummy.rotation.set(0, hyaw, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.endHubMesh.setMatrixAt(endHubCount, _dummy.matrix);
          this.endHubMesh.setColorAt(endHubCount, _color);
          endHubCount++;
        }

        // Red dog collar snugly joining chest and neck
        if (collarCount < MAX_SAUSAGE_DOGS) {
          _dummy.position.set(
            hx + sinY * 0.14 * dogScale,
            hy + 0.43 * dogScale + headBob * 0.5,
            hz + cosY * 0.14 * dogScale
          );
          _dummy.rotation.set(0.35, hyaw, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.collarMesh.setMatrixAt(collarCount, _dummy.matrix);
          collarCount++;
        }

        // 3D climb pitch derived from head-to-neck slope when arching over another dog or obstacle
        const headPitch =
          nodeCount >= 2
            ? Math.max(
                -0.65,
                Math.min(
                  0.65,
                  -Math.atan2(
                    Math.max(0, sY[0]) - Math.max(0, sY[1]),
                    Math.hypot(sX[0] - sX[1], sZ[0] - sZ[1]) || 1
                  )
                )
              )
            : 0;
        const walkDirSign = dog.walkDir === -1 ? -1 : 1;
        const stunRemaining = dog.stunSec ?? 0;
        const stunAmp = stunRemaining > 0 ? Math.min(1, stunRemaining / 0.35) : 0;
        const stunPhase = stunAmp > 0 ? timeSec * 22 + dog.id * 1.7 : 0;
        const stunYaw = stunAmp > 0 ? Math.sin(stunPhase) * 0.14 * stunAmp : 0;
        const stunRoll = stunAmp > 0 ? Math.cos(stunPhase * 0.75) * 0.22 * stunAmp : 0;
        const effHeadPitch = headPitch - 0.1 * stunAmp;
        const effHeadYaw = hyaw + stunYaw;
        const headSinY = stunAmp > 0 ? Math.sin(effHeadYaw) : sinY;
        const headCosY = stunAmp > 0 ? Math.cos(effHeadYaw) : cosY;
        const headRightX = headCosY;
        const headRightZ = -headSinY;

        // Rounded organic dachshund head perched forward of the collar
        _dummy.position.set(
          hx + sinY * 0.28 * dogScale,
          hy + 0.56 * dogScale + headBob,
          hz + cosY * 0.28 * dogScale
        );
        _dummy.rotation.set(effHeadPitch, effHeadYaw, _limbPose.pelvicRoll * 0.5 + stunRoll);
        _dummy.scale.set(dogScale, dogScale, dogScale);
        _dummy.updateMatrix();
        this.headMesh.setMatrixAt(headCount, _dummy.matrix);
        this.headMesh.setColorAt(headCount, _color);
        headCount++;

        // Tapered warm cylindrical snout
        if (snoutCount < MAX_SAUSAGE_DOGS) {
          _dummy.position.set(
            hx + sinY * 0.28 * dogScale + headSinY * 0.24 * dogScale,
            hy + 0.50 * dogScale + headBob,
            hz + cosY * 0.28 * dogScale + headCosY * 0.24 * dogScale
          );
          _dummy.rotation.set(effHeadPitch, effHeadYaw, stunRoll);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.snoutMesh.setMatrixAt(snoutCount, _dummy.matrix);
          this.snoutMesh.setColorAt(snoutCount, _color);
          snoutCount++;
        }

        // Shiny dark button nose at tip of snout
        if (noseCount < MAX_SAUSAGE_DOGS) {
          _dummy.position.set(
            hx + sinY * 0.28 * dogScale + headSinY * 0.42 * dogScale,
            hy + 0.52 * dogScale + headBob,
            hz + cosY * 0.28 * dogScale + headCosY * 0.42 * dogScale
          );
          _dummy.rotation.set(effHeadPitch, effHeadYaw, stunRoll);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.noseMesh.setMatrixAt(noseCount, _dummy.matrix);
          noseCount++;
        }

        // Expressive glossy dark eyes (left & right)
        for (let side = -1; side <= 1; side += 2) {
          if (eyeCount >= MAX_EAR_INSTANCES) break;
          _dummy.position.set(
            hx + sinY * 0.28 * dogScale + headRightX * side * 0.14 * dogScale + headSinY * 0.17 * dogScale,
            hy + 0.62 * dogScale + headBob,
            hz + cosY * 0.28 * dogScale + headRightZ * side * 0.14 * dogScale + headCosY * 0.17 * dogScale
          );
          _dummy.rotation.set(effHeadPitch, effHeadYaw, stunRoll);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.eyeMesh.setMatrixAt(eyeCount, _dummy.matrix);
          eyeCount++;
        }

        // Soft rounded floppy dachshund ears (left & right)
        const earBounce = Math.sin(dog.gaitPhase * 2.0) * 0.18 + (stunAmp > 0 ? Math.sin(stunPhase * 1.4) * 0.24 * stunAmp : 0);
        for (let side = -1; side <= 1; side += 2) {
          if (earCount >= MAX_EAR_INSTANCES) break;
          _dummy.position.set(
            hx + headRightX * side * 0.26 * dogScale + sinY * 0.22 * dogScale,
            hy + 0.50 * dogScale + headBob,
            hz + headRightZ * side * 0.26 * dogScale + cosY * 0.22 * dogScale
          );
          _dummy.rotation.set(headPitch, hyaw, side * (0.28 + earBounce));
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.earMesh.setMatrixAt(earCount, _dummy.matrix);
          earCount++;
        }

        // Front 2 rounded legs (feet sit flush at y = 0 on meadow ground)
        for (let li = 0; li < 2; li++) {
          if (legCount >= MAX_LEG_INSTANCES) break;
          evaluateRealisticLimbPose(
            dog.gaitPhase + LEG_PHASE_OFFSETS[li],
            walkDirSign,
            0.42,
            1.0,
            _limbPose
          );
          const side = LEG_SIDE_SIGNS[li];
          _dummy.position.set(
            hx + rightX * side * SAUSAGE_DOG_LEG_HIP_X * dogScale + sinY * 0.06 * dogScale,
            hy + 0.20 * dogScale * _limbPose.hipDropFactor,
            hz + rightZ * side * SAUSAGE_DOG_LEG_HIP_X * dogScale + cosY * 0.06 * dogScale
          );
          _dummy.rotation.set(_limbPose.hipPitch, hyaw, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.legMesh.setMatrixAt(legCount, _dummy.matrix);
          legCount++;
        }
      }

      // Articulated 2-joint millipede legs for EVERY visible intermediate body segment (nodes 1..nodeCount-2, PR #76 & #78)
      const segWalkDirSign: 1 | -1 = dog.walkDir === -1 ? -1 : 1;
      if (distSq <= segLegMaxDistSq) {
      _scratchScale.setScalar(dogScale);
      for (let n = 1; n < nodeCount - 1; n++) {
        if (sY[n] <= SUBMERGED_Y_THRESHOLD) continue;
        const sx = DOG_WORLD_ORIGIN_X + sX[n];
        const sz = DOG_WORLD_ORIGIN_Z + sZ[n];
        const segBobY = evaluateSausageBodyBobY(dog.gaitPhase, n, totalSpans, dogScale);
        const syaw = hasTubeTangents
          ? Math.atan2(-_nodeTanXScratch[n], -_nodeTanZScratch[n])
          : sYaw[n];
        const prevSurfY = Math.max(0, sY[n - 1]);
        const nextSurfY = Math.max(0, sY[n + 1]);
        const segSpanXz = Math.hypot(sX[n - 1] - sX[n + 1], sZ[n - 1] - sZ[n + 1]) || 1;
        const segPitch = Math.max(-0.55, Math.min(0.55, -Math.atan2(prevSurfY - nextSurfY, segSpanXz)));

        _scratchPos.set(sx, Math.max(0, sY[n]) + segBobY, sz);
        _scratchEuler.set(segPitch, syaw, 0, 'YXZ');
        _scratchQuat.setFromEuler(_scratchEuler);
        _segMat.compose(_scratchPos, _scratchQuat, _scratchScale);

        for (let sIdx = 0; sIdx < 2; sIdx++) {
          if (segLegCount >= MAX_SEGMENT_LEGS) break;
          const side: -1 | 1 = sIdx === 0 ? -1 : 1;
          let hipPitch = 0;
          let kneePitch = 0;
          let anklePitch = 0;
          if (!isAtRest) {
            const segPhase = computeSausageDogSegmentLegPhase(dog.gaitPhase, n, side);
            const pose = evaluateRealisticLimbPose(
              segPhase,
              segWalkDirSign,
              SAUSAGE_DOG_LEG_HIP_AMP,
              strideScale,
              _limbPose
            );
            hipPitch = pose.hipPitch;
            kneePitch = pose.kneePitch;
            anklePitch = pose.anklePitch;
          }

          // Upper thigh matrix (hip-pivoted in segment frame)
          _scratchPos.set(side * SAUSAGE_DOG_LEG_HIP_X, SAUSAGE_DOG_LEG_HIP_Y, 0);
          _scratchEuler.set(hipPitch, 0, side * SAUSAGE_DOG_LEG_SPLAY_RAD, 'XYZ');
          _scratchQuat.setFromEuler(_scratchEuler);
          _hipLocalMat.compose(_scratchPos, _scratchQuat, _unitScale);
          _upperWorldMat.multiplyMatrices(_segMat, _hipLocalMat);
          this.segmentUpperLegInstanced.setMatrixAt(segLegCount, _upperWorldMat);

          // Lower shin matrix (knee-pivoted beneath upper thigh)
          _scratchPos.set(0, -SAUSAGE_DOG_UPPER_LEG_LEN, 0);
          _scratchEuler.set(kneePitch, 0, -side * SAUSAGE_DOG_LEG_SPLAY_RAD * 0.35, 'XYZ');
          _scratchQuat.setFromEuler(_scratchEuler);
          _kneeLocalMat.compose(_scratchPos, _scratchQuat, _unitScale);
          _lowerWorldMat.multiplyMatrices(_upperWorldMat, _kneeLocalMat);
          this.segmentLowerLegInstanced.setMatrixAt(segLegCount, _lowerWorldMat);

          // Ground-leveled paw pad matrix (ankle-pivoted beneath lower shin)
          _scratchPos.set(0, -SAUSAGE_DOG_LOWER_LEG_LEN, 0);
          _scratchEuler.set(anklePitch, 0, -side * SAUSAGE_DOG_LEG_SPLAY_RAD * 0.65, 'XYZ');
          _scratchQuat.setFromEuler(_scratchEuler);
          _pawLocalMat.compose(_scratchPos, _scratchQuat, _unitScale);
          _pawWorldMat.multiplyMatrices(_lowerWorldMat, _pawLocalMat);
          this.segmentPawInstanced.setMatrixAt(segLegCount, _pawWorldMat);

          segLegCount++;
        }
      }
      }

      // Concentric rump hub, rear 2 rounded legs & tapered wagging tail aligned to the tail tangent of the tube
      const tailIdx = nodeCount - 1;
      if (sY[tailIdx] > SUBMERGED_Y_THRESHOLD) {
        const tx = DOG_WORLD_ORIGIN_X + sX[tailIdx];
        const ty = sY[tailIdx];
        const tz = DOG_WORLD_ORIGIN_Z + sZ[tailIdx];
        const tyaw = resolvedTailYaw;
        const sinT = Math.sin(tyaw);
        const cosT = Math.cos(tyaw);
        const rightX = cosT;
        const rightZ = -sinT;

        if (endHubCount < MAX_END_HUB_INSTANCES) {
          _dummy.position.set(tx, ty + SAUSAGE_DOG_BODY_CENTER_Y * dogScale, tz);
          _dummy.rotation.set(0, tyaw, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.endHubMesh.setMatrixAt(endHubCount, _dummy.matrix);
          this.endHubMesh.setColorAt(endHubCount, _color);
          endHubCount++;
        }

        for (let li = 2; li < 4; li++) {
          if (legCount >= MAX_LEG_INSTANCES) break;
          evaluateRealisticLimbPose(
            dog.gaitPhase + LEG_PHASE_OFFSETS[li],
            segWalkDirSign,
            0.42,
            1.0,
            _limbPose
          );
          const side = LEG_SIDE_SIGNS[li];
          _dummy.position.set(
            tx + rightX * side * SAUSAGE_DOG_LEG_HIP_X * dogScale,
            ty + 0.20 * dogScale * _limbPose.hipDropFactor,
            tz + rightZ * side * SAUSAGE_DOG_LEG_HIP_X * dogScale
          );
          _dummy.rotation.set(_limbPose.hipPitch, tyaw, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.legMesh.setMatrixAt(legCount, _dummy.matrix);
          legCount++;
        }

        if (tailCount < MAX_SAUSAGE_DOGS) {
          const wag = Math.sin(timeSec * 12 + dog.id * 1.7) * 0.45;
          _dummy.position.set(
            tx - sinT * 0.28 * dogScale,
            ty + 0.50 * dogScale,
            tz - cosT * 0.28 * dogScale
          );
          _dummy.rotation.set(0.65, tyaw + wag, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.tailMesh.setMatrixAt(tailCount, _dummy.matrix);
          this.tailMesh.setColorAt(tailCount, _color);
          tailCount++;
        }
      }

      // Shared Item Pool Reuse: place every stolen item centered atop the smooth sausage back spine
      if (renderItemsAtScale && dog.stolenItems.length > 0) {
        for (let j = 0; j < dog.stolenItems.length; j++) {
          const segIdx = Math.min(nodeCount - 1, j + 1);
          if (sY[segIdx] <= SUBMERGED_Y_THRESHOLD) continue;
          const worldX = DOG_WORLD_ORIGIN_X + sX[segIdx];
          const segBobY = evaluateSausageBodyBobY(dog.gaitPhase, segIdx, totalSpans, dogScale);
          const worldY =
            Math.max(0, sY[segIdx]) +
            SAUSAGE_DOG_BODY_CENTER_Y * dogScale +
            segBobY +
            bodyTubeRadius +
            0.17;
          const worldZ = DOG_WORLD_ORIGIN_Z + sZ[segIdx];
          const itemYaw = hasTubeTangents
            ? Math.atan2(-_nodeTanXScratch[segIdx], -_nodeTanZScratch[segIdx])
            : sYaw[segIdx];
          itemPoolWriter.pushItemInstance(
            dog.stolenItems[j],
            worldX,
            worldY,
            worldZ,
            0,
            itemYaw,
            0,
            0.78
          );
        }
      }
    }

    // Hide any unused pooled body tubes
    for (let bi = bodyVisIdx; bi < this.bodyPool.length; bi++) {
      const slot = this.bodyPool[bi];
      slot.bodyMesh.visible = false;
      slot.bodyMesh.geometry.setDrawRange(0, 0);
    }

    // --- Cozy 4x4 Sausage Dog Kennels (scale proportionally with chest fullness) ---
    let kennelCount = 0;
    let zzzCount = 0;
    let fullBeaconCount = 0;
    const kennels = dogSystem.getKennels();
    for (let ki = 0; ki < kennels.length; ki++) {
      if (kennelCount >= MAX_SAUSAGE_DOG_KENNELS) break;
      const k = kennels[ki];
      const klx = kennelCenterLocal(k.gx);
      const klz = kennelCenterLocal(k.gz);
      const kdx = klx - camLx;
      const kdz = klz - camLz;
      if (kdx * kdx + kdz * kdz > effectiveCullDistSq) continue;

      const kwx = DOG_WORLD_ORIGIN_X + klx;
      const kwz = DOG_WORLD_ORIGIN_Z + klz;
      const storedTotal = getKennelStoredItemTotal(k.storage);
      const isFull = isKennelChestFullByCount(storedTotal);
      const fill01 = Math.max(0, Math.min(1, storedTotal / SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT));
      const baseScale = computeKennelVisualScale(storedTotal);
      const pulse = isFull ? 1 + Math.sin(timeSec * 3.8 + k.id * 0.7) * 0.035 : 1;
      const kScale = baseScale * pulse;

      _dummy.position.set(kwx, 1.4 * kScale, kwz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(kScale, kScale, kScale);
      _dummy.updateMatrix();
      this.kennelBaseMesh.setMatrixAt(kennelCount, _dummy.matrix);

      _dummy.position.set(kwx, 4.0 * kScale, kwz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(kScale, kScale, kScale);
      _dummy.updateMatrix();
      this.kennelRoofMesh.setMatrixAt(kennelCount, _dummy.matrix);
      // Warm terracotta roof (0xb45309) transitions smoothly to gleaming treasure gold (0xfbbf24) as chest fills
      _color.setRGB(
        0.706 + fill01 * (0.984 - 0.706),
        0.325 + fill01 * (0.749 - 0.325),
        0.035 + fill01 * (0.141 - 0.035)
      );
      this.kennelRoofMesh.setColorAt(kennelCount, _color);

      _dummy.position.set(kwx, 0.98 * kScale, kwz + 3.35 * kScale);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(kScale, kScale, kScale);
      _dummy.updateMatrix();
      this.kennelDoorMesh.setMatrixAt(kennelCount, _dummy.matrix);

      kennelCount++;

      if (isFull) {
        // Prominent pulsing golden ring + floating "!" beacon indicating kennel chest is full & ready to collect
        if (fullBeaconCount < MAX_SAUSAGE_DOG_KENNELS) {
          const ringPulse = 1.0 + Math.sin(timeSec * 4.2 + k.id) * 0.08;
          _dummy.position.set(kwx, 0.28, kwz);
          _dummy.rotation.set(0, timeSec * 0.7 + k.id, 0);
          _dummy.scale.set(baseScale * ringPulse, 1, baseScale * ringPulse);
          _dummy.updateMatrix();
          this.kennelFullRingMesh.setMatrixAt(fullBeaconCount, _dummy.matrix);

          const bob = Math.sin(timeSec * 4.5 + k.id * 1.3) * 0.45;
          const markerBaseY = 5.7 * kScale + bob;
          const markerScale = Math.max(1.0, baseScale * 0.85);
          _dummy.position.set(kwx, markerBaseY + 1.45 * markerScale, kwz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(markerScale, markerScale, markerScale);
          _dummy.updateMatrix();
          this.kennelFullMarkerStemMesh.setMatrixAt(fullBeaconCount, _dummy.matrix);

          _dummy.position.set(kwx, markerBaseY, kwz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(markerScale, markerScale, markerScale);
          _dummy.updateMatrix();
          this.kennelFullMarkerDotMesh.setMatrixAt(fullBeaconCount, _dummy.matrix);

          fullBeaconCount++;
        }
      } else if (k.sleeping || k.cooldownSec > 0) {
        // Sleepy "Zzz" floating puffs when non-full kennel is snoozing or on cooldown
        for (let zi = 0; zi < 3; zi++) {
          if (zzzCount >= MAX_ZZZ_INSTANCES) break;
          const phase = (timeSec * 0.75 + zi * 0.33 + k.id * 0.19) % 1;
          const s = 0.45 + phase * 0.55;
          _dummy.position.set(
            kwx + Math.sin(phase * Math.PI * 2) * 0.55,
            5.2 * kScale + phase * 2.4,
            kwz + 0.6
          );
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          this.kennelZzzMesh.setMatrixAt(zzzCount, _dummy.matrix);
          zzzCount++;
        }
      }
    }

    // --- Pooled Turret & Boop VFX ---
    let muzzleCount = 0;
    let flameCount = 0;
    let boopCount = 0;
    let laserBeamCount = 0;
    let laserVerts = 0;

    const vfxPool = sys.getVfxPool ? sys.getVfxPool() : null;
    if (vfxPool) {
      for (let vi = 0; vi < vfxPool.length; vi++) {
        const ev = vfxPool[vi];
        if (!ev.active) continue;
        const progress = Math.max(0, Math.min(1, ev.ageSec / Math.max(0.05, ev.durationSec)));
        const wx0 = DOG_WORLD_ORIGIN_X + ev.x0;
        const wz0 = DOG_WORLD_ORIGIN_Z + ev.z0;
        const wx1 = DOG_WORLD_ORIGIN_X + ev.x1;
        const wz1 = DOG_WORLD_ORIGIN_Z + ev.z1;

        if (ev.kind === 'muzzle' && muzzleCount < MAX_SAUSAGE_DOG_VFX_EVENTS) {
          const s = ev.scale * (1.2 - progress * 0.8);
          _dummy.position.set(wx0, ev.y0, wz0);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          this.muzzleMesh.setMatrixAt(muzzleCount, _dummy.matrix);
          muzzleCount++;
        } else if (ev.kind === 'flame' && flameCount < MAX_SAUSAGE_DOG_VFX_EVENTS) {
          const dx = wx1 - wx0;
          const dz = wz1 - wz0;
          const yaw = Math.atan2(dx, dz);
          const s = ev.scale * (0.65 + progress * 0.7);
          _dummy.position.set((wx0 + wx1) * 0.5, ev.y0, (wz0 + wz1) * 0.5);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          this.flameMesh.setMatrixAt(flameCount, _dummy.matrix);
          flameCount++;
        } else if (ev.kind === 'boop' && boopCount < MAX_SAUSAGE_DOG_VFX_EVENTS) {
          const s = ev.scale * (0.55 + progress * 1.45);
          _dummy.position.set(wx0, ev.y0 + progress * 0.75, wz0);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          this.boopRingMesh.setMatrixAt(boopCount, _dummy.matrix);
          _color.setHex(ev.colorHex);
          this.boopRingMesh.setColorAt(boopCount, _color);
          boopCount++;
        } else if (ev.kind === 'laser' && laserVerts + 2 <= MAX_SAUSAGE_DOG_VFX_EVENTS * 2) {
          const base = laserVerts * 3;
          this.laserPosArray[base] = wx0;
          this.laserPosArray[base + 1] = ev.y0;
          this.laserPosArray[base + 2] = wz0;
          this.laserPosArray[base + 3] = wx1;
          this.laserPosArray[base + 4] = ev.y1;
          this.laserPosArray[base + 5] = wz1;
          laserVerts += 2;
          if (laserBeamCount < MAX_SAUSAGE_DOG_VFX_EVENTS) {
            _beamDir.set(wx1 - wx0, ev.y1 - ev.y0, wz1 - wz0);
            const len = _beamDir.length();
            if (len > 0.05) {
              _beamDir.multiplyScalar(1 / len);
              _beamQuat.setFromUnitVectors(_beamUp, _beamDir);
              const pulse = 0.85 + 0.28 * Math.sin(timeSec * 36 + vi * 1.7);
              _dummy.position.set((wx0 + wx1) * 0.5, (ev.y0 + ev.y1) * 0.5, (wz0 + wz1) * 0.5);
              _dummy.quaternion.copy(_beamQuat);
              _dummy.scale.set(pulse, len, pulse);
              _dummy.updateMatrix();
              this.laserBeamMesh.setMatrixAt(laserBeamCount, _dummy.matrix);

              _dummy.position.set(wx1, ev.y1, wz1);
              _dummy.quaternion.identity();
              const impScale = 0.85 + 0.35 * Math.sin(timeSec * 42 + vi * 2.1);
              _dummy.scale.set(impScale, impScale, impScale);
              _dummy.updateMatrix();
              this.laserImpactMesh.setMatrixAt(laserBeamCount, _dummy.matrix);
              laserBeamCount++;
            }
          }
        }
      }
    }

    // --- Pooled Combat Projectiles, Lingering Clouds & Escort Drones (PR 3B) ---
    let combatProjCount = 0;
    let combatCloudCount = 0;
    let escortDroneCount = 0;
    const combatPool = sys.getCombatPool ? sys.getCombatPool() : null;
    if (combatPool) {
      const view = combatPool.getRenderView();
      if (combatPool.getActiveProjectileCount() > 0) {
        for (let pi = 0; pi < MAX_COMBAT_PROJECTILES && combatProjCount < MAX_COMBAT_PROJECTILES; pi++) {
          if (view.projActive[pi] === 0) continue;
          const kind = view.projKind[pi];
          let hex = 0x65a30d; // grenade olive
          let scale = 1.0;
          if (kind === PROJ_CODE_CLUSTER_GRENADE || kind === PROJ_CODE_CLUSTER_SUB) {
            hex = 0xef4444;
            scale = kind === PROJ_CODE_CLUSTER_GRENADE ? 1.15 : 0.72;
          } else if (kind === PROJ_CODE_POISON_CAPSULE) {
            hex = 0xa3e635;
          } else if (kind === PROJ_CODE_SLOWDOWN_CAPSULE) {
            hex = 0x38bdf8;
          } else if (kind === PROJ_CODE_ROCKET || kind === PROJ_CODE_EXPLOSIVE_ROCKET) {
            hex = kind === PROJ_CODE_EXPLOSIVE_ROCKET ? 0xef4444 : 0xf97316;
            scale = 1.1;
          } else if (kind === PROJ_CODE_ATOMIC_BOMB) {
            hex = 0x4ade80;
            scale = 1.55;
          } else if (
            kind === PROJ_CODE_DEFENDER_CAPSULE ||
            kind === PROJ_CODE_DISTRACTOR_CAPSULE ||
            kind === PROJ_CODE_DESTROYER_CAPSULE
          ) {
            hex =
              kind === PROJ_CODE_DESTROYER_CAPSULE
                ? 0x38bdf8
                : kind === PROJ_CODE_DISTRACTOR_CAPSULE
                  ? 0xf59e0b
                  : 0x22c55e;
            scale = 1.05;
          }
          _dummy.position.set(
            DOG_WORLD_ORIGIN_X + view.projX[pi],
            view.projY[pi],
            DOG_WORLD_ORIGIN_Z + view.projZ[pi]
          );
          _dummy.rotation.set(timeSec * 4.5, timeSec * 3.1, 0);
          _dummy.scale.set(scale, scale, scale);
          _dummy.updateMatrix();
          this.combatProjectileMesh.setMatrixAt(combatProjCount, _dummy.matrix);
          _color.setHex(hex);
          this.combatProjectileMesh.setColorAt(combatProjCount, _color);
          combatProjCount++;
        }
      }
      if (combatPool.getActiveCloudCount() > 0) {
        for (let ci = 0; ci < MAX_COMBAT_CLOUDS && combatCloudCount < MAX_COMBAT_CLOUDS; ci++) {
          if (view.cloudActive[ci] === 0) continue;
          const dur = Math.max(0.5, view.cloudDuration[ci]);
          const fade = Math.max(0.25, 1.0 - (view.cloudAge[ci] / dur) * 0.65);
          const pulse = (0.94 + 0.06 * Math.sin(timeSec * 3.2 + ci)) * fade;
          const rad = view.cloudRadius[ci] * pulse;
          _dummy.position.set(
            DOG_WORLD_ORIGIN_X + view.cloudX[ci],
            0.35,
            DOG_WORLD_ORIGIN_Z + view.cloudZ[ci]
          );
          _dummy.rotation.set(0, timeSec * 0.25 + ci, 0);
          _dummy.scale.set(rad, 1.0, rad);
          _dummy.updateMatrix();
          this.combatCloudMesh.setMatrixAt(combatCloudCount, _dummy.matrix);
          _color.setHex(view.cloudKind[ci] === CLOUD_CODE_SLOWDOWN_MIST ? 0x38bdf8 : 0xa3e635);
          this.combatCloudMesh.setColorAt(combatCloudCount, _color);
          combatCloudCount++;
        }
      }
      if (combatPool.getActiveDroneCount() > 0) {
        for (let di = 0; di < MAX_ESCORT_DRONES && escortDroneCount < MAX_ESCORT_DRONES; di++) {
          if (view.droneActive[di] === 0) continue;
          const kind = view.droneKind[di];
          const hex =
            kind === DRONE_CODE_DESTROYER
              ? 0x38bdf8
              : kind === DRONE_CODE_DISTRACTOR
                ? 0xf59e0b
                : 0x22c55e;
          const scale = kind === DRONE_CODE_DESTROYER ? 1.2 : kind === DRONE_CODE_DISTRACTOR ? 1.05 : 0.9;
          _dummy.position.set(
            DOG_WORLD_ORIGIN_X + view.droneX[di],
            view.droneY[di],
            DOG_WORLD_ORIGIN_Z + view.droneZ[di]
          );
          _dummy.rotation.set(0, view.droneYaw[di] + timeSec * 1.4, 0);
          _dummy.scale.set(scale, scale * 0.65, scale);
          _dummy.updateMatrix();
          this.escortDroneMesh.setMatrixAt(escortDroneCount, _dummy.matrix);
          _color.setHex(hex);
          this.escortDroneMesh.setColorAt(escortDroneCount, _color);
          escortDroneCount++;
        }
      }
    }

    // Flush counts and GPU buffers
    this.flushMesh(this.headMesh, headCount, true);
    this.flushMesh(this.snoutMesh, snoutCount, true);
    this.flushMesh(this.noseMesh, noseCount, false);
    this.flushMesh(this.eyeMesh, eyeCount, false);
    this.flushMesh(this.collarMesh, collarCount, false);
    this.flushMesh(this.earMesh, earCount, false);
    this.flushMesh(this.endHubMesh, endHubCount, true);
    this.flushMesh(this.legMesh, legCount, false);
    this.flushMesh(this.segmentUpperLegInstanced, segLegCount, false);
    this.flushMesh(this.segmentLowerLegInstanced, segLegCount, false);
    this.flushMesh(this.segmentPawInstanced, segLegCount, false);
    this.flushMesh(this.tailMesh, tailCount, true);

    this.flushMesh(this.kennelBaseMesh, kennelCount, false);
    this.flushMesh(this.kennelRoofMesh, kennelCount, true);
    this.flushMesh(this.kennelDoorMesh, kennelCount, false);
    this.flushMesh(this.kennelZzzMesh, zzzCount, false);
    this.flushMesh(this.kennelFullRingMesh, fullBeaconCount, false);
    this.flushMesh(this.kennelFullMarkerStemMesh, fullBeaconCount, false);
    this.flushMesh(this.kennelFullMarkerDotMesh, fullBeaconCount, false);

    this.flushMesh(this.muzzleMesh, muzzleCount, false);
    this.flushMesh(this.flameMesh, flameCount, false);
    this.flushMesh(this.boopRingMesh, boopCount, true);
    this.flushMesh(this.laserBeamMesh, laserBeamCount, false);
    this.flushMesh(this.laserImpactMesh, laserBeamCount, false);
    this.flushMesh(this.combatProjectileMesh, combatProjCount, true);
    this.flushMesh(this.combatCloudMesh, combatCloudCount, true);
    this.flushMesh(this.escortDroneMesh, escortDroneCount, true);

    this.laserLines.geometry.setDrawRange(0, laserVerts);
    this.laserLines.visible = laserVerts > 0;
    if (laserVerts > 0) {
      this.laserPosAttr.needsUpdate = true;
    }
  }

  private flushMesh(mesh: THREE.InstancedMesh, count: number, hasColor: boolean): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (hasColor && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private zeroAllCounts(): void {
    for (let i = 0; i < this.allInstancedMeshes.length; i++) {
      this.allInstancedMeshes[i].count = 0;
      this.allInstancedMeshes[i].visible = false;
    }
    for (let i = 0; i < this.bodyPool.length; i++) {
      const slot = this.bodyPool[i];
      slot.bodyMesh.visible = false;
      slot.bodyMesh.geometry.setDrawRange(0, 0);
    }
    this.laserLines.geometry.setDrawRange(0, 0);
    this.laserLines.visible = false;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    // Capytorio3DRenderer.dispose() traverses its root to dispose child InstancedMesh
    // instances (but not external geometries/materials) before invoking sausageDogRenderer.dispose().
    const attachedTo3DRoot = this.root.parent?.name === 'Capytorio3DRendererRoot';
    if (!attachedTo3DRoot) {
      for (let i = 0; i < this.allInstancedMeshes.length; i++) {
        this.allInstancedMeshes[i].dispose();
      }
    }
    for (let i = 0; i < this.allGeometries.length; i++) {
      this.allGeometries[i].dispose();
    }
    for (let i = 0; i < this.allMaterials.length; i++) {
      this.allMaterials[i].dispose();
    }
    this.root.clear();
  }
}
