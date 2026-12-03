/**
 * Pooled, zero-allocation 3D renderer for Capytorio Meadow Sausage Dogs,
 * wild Sausage Dog Kennels, carried fallen oranges, and non-lethal turret tracers.
 *
 * Routed into the lazy `feature-capytorio-dogs` bundle chunk in `vite.config.ts`.
 */
import * as THREE from 'three';
import {
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../CapytorioData';
import {
  MAX_ACTIVE_SAUSAGE_DOGS,
  MAX_SAUSAGE_DOG_KENNELS,
  MAX_SAUSAGE_DOG_SPINE_NODES,
  SAUSAGE_DOG_HEAD_LINK_M,
  SAUSAGE_DOG_KENNEL_SCALE,
  SAUSAGE_DOG_MAX_SEGMENTS,
  SAUSAGE_DOG_TAIL_LINK_M,
  SAUSAGE_DOG_VISUAL_SCALE,
  type CapytorioSausageDogSystem,
} from './CapytorioSausageDogSystem';
import {
  computeTerrainPitchAngle,
  evaluateRealisticLimbPose,
  type RealisticLimbPose,
} from '../physics/QuadrupedGaitSolver';

const MAX_CARRIED_ORANGES = MAX_ACTIVE_SAUSAGE_DOGS * SAUSAGE_DOG_MAX_SEGMENTS;
const MAX_SEGMENT_LEGS = MAX_ACTIVE_SAUSAGE_DOGS * SAUSAGE_DOG_MAX_SEGMENTS * 2;
const MAX_TURRET_TRACERS = 24;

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
export const SAUSAGE_DOG_TUBE_MAX_SPANS = MAX_SAUSAGE_DOG_SPINE_NODES - 1;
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

const _chordUx = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
const _chordUz = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
const _chordLen = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
const _tanX = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
const _tanY = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
const _tanZ = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);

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
 * Writes a continuous, twist-free, C1-smooth 3D cubic Hermite tubular Sausage Dog body
 * directly into pre-allocated `positions` and `normals` Float32Arrays (zero heap allocations).
 *
 * Supports sharp elastic bends and 3D vertical climbing arches (`spineY`), and fills
 * `outNodeTangentsX` / `outNodeTangentsZ` (optional) with each spine node's unit head->tail
 * tangent so carried oranges, millipede legs, and caboose align identically with the body.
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
  const safeNodes = Math.min(MAX_SAUSAGE_DOG_SPINE_NODES, Math.max(0, nodeCount));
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
      if (k === 0) {
        _tanY[0] = spineY[1] - spineY[0];
      } else if (k === spans) {
        _tanY[spans] = spineY[spans] - spineY[spans - 1];
      } else {
        _tanY[k] = 0.5 * (spineY[k + 1] - spineY[k - 1]);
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
    const p0y = baseCenterY + (spineY ? spineY[k] : 0);
    const p1y = baseCenterY + (spineY ? spineY[k + 1] : 0);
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

      // Analytical 3D Hermite tangent in (X, Y, Z)
      const dh00 = 6 * u2 - 6 * u;
      const dh10 = 3 * u2 - 4 * u + 1;
      const dh01 = -6 * u2 + 6 * u;
      const dh11 = 3 * u2 - 2 * u;
      let fx = dh00 * p0x + dh10 * m0x + dh01 * p1x + dh11 * m1x;
      let fz = dh00 * p0z + dh10 * m0z + dh01 * p1z + dh11 * m1z;
      const dHermiteYDu = dh00 * p0y + dh10 * m0y + dh01 * p1y + dh11 * m1y;
      let fy =
        dHermiteYDu +
        bobScale * (-0.55 * cosWave * sinFade + sinWave * piOverSpans * cosFade);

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

interface ArticulatedDogLimb {
  hipGroup: THREE.Group;
  kneeGroup: THREE.Group;
  pawGroup: THREE.Group;
}

interface PooledDogVisual {
  headGroup: THREE.Group;
  earLeft: THREE.Mesh;
  earRight: THREE.Mesh;
  frontLegLeft: ArticulatedDogLimb;
  frontLegRight: ArticulatedDogLimb;
  alertHalo: THREE.Mesh;
  bodyMesh: THREE.Mesh;
  bodyPositions: Float32Array;
  bodyNormals: Float32Array;
  bodyPosAttr: THREE.BufferAttribute;
  bodyNormAttr: THREE.BufferAttribute;
  cabooseGroup: THREE.Group;
  rearLegLeft: ArticulatedDogLimb;
  rearLegRight: ArticulatedDogLimb;
  tailPivot: THREE.Group;
}

const _dummy = new THREE.Object3D();
const _nodeTanXScratch = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
const _nodeTanZScratch = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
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
const _limbPoseScratch: RealisticLimbPose = {
  hipPitch: 0,
  kneePitch: 0,
  anklePitch: 0,
  hipDropFactor: 1,
  suspensionBounce: 0,
  pelvicRoll: 0,
};

function buildArticulatedDogLimb(
  side: -1 | 1,
  upperGeo: THREE.BufferGeometry,
  lowerGeo: THREE.BufferGeometry,
  pawGeo: THREE.BufferGeometry,
  legMat: THREE.Material,
  pawMat: THREE.Material
): ArticulatedDogLimb {
  const hipGroup = new THREE.Group();
  hipGroup.rotation.order = 'XYZ';
  hipGroup.rotation.z = side * SAUSAGE_DOG_LEG_SPLAY_RAD;

  const upperMesh = new THREE.Mesh(upperGeo, legMat);
  upperMesh.castShadow = true;
  hipGroup.add(upperMesh);

  const kneeGroup = new THREE.Group();
  kneeGroup.position.set(0, -SAUSAGE_DOG_UPPER_LEG_LEN, 0);
  kneeGroup.rotation.order = 'XYZ';
  kneeGroup.rotation.z = -side * SAUSAGE_DOG_LEG_SPLAY_RAD * 0.35;
  hipGroup.add(kneeGroup);

  const lowerMesh = new THREE.Mesh(lowerGeo, legMat);
  lowerMesh.castShadow = true;
  kneeGroup.add(lowerMesh);

  const pawGroup = new THREE.Group();
  pawGroup.position.set(0, -SAUSAGE_DOG_LOWER_LEG_LEN, 0);
  pawGroup.rotation.order = 'XYZ';
  pawGroup.rotation.z = -side * SAUSAGE_DOG_LEG_SPLAY_RAD * 0.65;
  kneeGroup.add(pawGroup);

  const pawMesh = new THREE.Mesh(pawGeo, pawMat);
  pawMesh.castShadow = true;
  pawGroup.add(pawMesh);

  return { hipGroup, kneeGroup, pawGroup };
}

function applyArticulatedDogLimbPose(
  limb: ArticulatedDogLimb,
  gaitPhase: number,
  nodeIndex: number,
  side: -1 | 1,
  walkDir: 1 | -1,
  strideScale: number,
  isAtRest: boolean
): void {
  if (isAtRest) {
    limb.hipGroup.rotation.x = 0;
    limb.kneeGroup.rotation.x = 0;
    limb.pawGroup.rotation.x = 0;
    return;
  }
  const phase = computeSausageDogSegmentLegPhase(gaitPhase, nodeIndex, side);
  const pose = evaluateRealisticLimbPose(
    phase,
    walkDir,
    SAUSAGE_DOG_LEG_HIP_AMP,
    strideScale,
    _limbPoseScratch
  );
  limb.hipGroup.rotation.x = pose.hipPitch;
  limb.kneeGroup.rotation.x = pose.kneePitch;
  limb.pawGroup.rotation.x = pose.anklePitch;
}

export class CapytorioSausageDogRenderer {
  public readonly root = new THREE.Group();

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly kennelPool: THREE.Group[] = [];
  private readonly dogPool: PooledDogVisual[] = [];
  private readonly segmentUpperLegInstanced: THREE.InstancedMesh;
  private readonly segmentLowerLegInstanced: THREE.InstancedMesh;
  private readonly segmentPawInstanced: THREE.InstancedMesh;
  private readonly carriedOrangeInstanced: THREE.InstancedMesh;
  private readonly carriedLeafInstanced: THREE.InstancedMesh;
  private readonly tracerLine: THREE.LineSegments;
  private readonly tracerPositions: Float32Array;
  private readonly tracerColors: Float32Array;

  constructor() {
    this.root.name = 'CapytorioSausageDogRoot';

    // Shared PBR materials
    const furMat = new THREE.MeshStandardMaterial({
      color: 0xc26d1f,
      roughness: 0.72,
      metalness: 0.04,
    });
    const darkFurMat = new THREE.MeshStandardMaterial({
      color: 0x5c2c0c,
      roughness: 0.78,
      metalness: 0.04,
    });
    const pawMat = new THREE.MeshStandardMaterial({
      color: 0x3b1a07,
      roughness: 0.84,
      metalness: 0.03,
    });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: 0xe7a258,
      roughness: 0.76,
      metalness: 0.02,
    });
    const noseEyeMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.25,
      metalness: 0.12,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.45,
      metalness: 0.15,
    });
    const alertMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xfb923c,
      emissiveIntensity: 1.3,
      roughness: 0.25,
      metalness: 0.08,
    });
    const orangeMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.26,
      roughness: 0.36,
      metalness: 0.06,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.6,
      metalness: 0.04,
    });
    const kennelWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8b5a2b,
      roughness: 0.86,
      metalness: 0.04,
    });
    const kennelRoofMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.74,
      metalness: 0.08,
    });
    const kennelDoorMat = new THREE.MeshStandardMaterial({
      color: 0x1c140e,
      roughness: 0.95,
      metalness: 0.02,
    });
    const tracerMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
    });

    this.sharedMats.push(
      furMat,
      darkFurMat,
      pawMat,
      bellyMat,
      noseEyeMat,
      collarMat,
      alertMat,
      orangeMat,
      leafMat,
      kennelWoodMat,
      kennelRoofMat,
      kennelDoorMat,
      tracerMat
    );

    // Shared geometries for Sausage Dog heads, 2-joint millipede limbs, concentric chest/rump hubs, oranges, and Kennels
    const headGeo = new THREE.SphereGeometry(0.28, 10, 8);
    headGeo.scale(0.92, 0.92, 1.12);
    const snoutGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.38, 8);
    snoutGeo.rotateX(Math.PI * 0.5);
    const noseGeo = new THREE.SphereGeometry(0.068, 7, 6);
    const eyeGeo = new THREE.SphereGeometry(0.045, 6, 5);
    const earGeo = new THREE.BoxGeometry(0.09, 0.32, 0.2);
    const collarGeo = new THREE.TorusGeometry(0.24, 0.048, 6, 12);

    // Hip-pivoted upper thigh, knee-pivoted lower shin, and flat-soled forward-pointing paw
    const upperLegGeo = new THREE.CapsuleGeometry(0.058, 0.072, 4, 6);
    upperLegGeo.translate(0, -0.065, 0);
    const lowerLegGeo = new THREE.CapsuleGeometry(0.050, 0.062, 4, 6);
    lowerLegGeo.translate(0, -0.056, 0);
    const pawGeo = new THREE.SphereGeometry(0.068, 7, 6);
    pawGeo.scale(1.05, 0.52, 1.38);
    pawGeo.translate(0, 0, 0.028);

    // Concentric chest & rump spheres match SAUSAGE_DOG_BODY_TUBE_RADIUS (0.245) for exact C1 joins
    const endHubGeo = new THREE.SphereGeometry(SAUSAGE_DOG_BODY_TUBE_RADIUS, 12, 10);
    const alertGeo = new THREE.OctahedronGeometry(0.14, 0);
    const tailGeo = new THREE.CapsuleGeometry(0.045, 0.24, 4, 6);

    const orangeGeo = new THREE.SphereGeometry(0.22, 8, 6);
    orangeGeo.scale(1.04, 0.92, 1.02);
    const leafGeo = new THREE.BoxGeometry(0.12, 0.04, 0.07);

    // Kennel geometries
    const kBaseGeo = new THREE.BoxGeometry(2.6, 1.45, 2.5);
    const kRoofGeo = new THREE.ConeGeometry(2.25, 1.15, 4);
    kRoofGeo.rotateY(Math.PI * 0.25);
    const kDoorGeo = new THREE.BoxGeometry(1.05, 0.98, 0.22);
    const kCrestGeo = new THREE.SphereGeometry(0.24, 8, 6);

    this.sharedGeos.push(
      headGeo,
      snoutGeo,
      noseGeo,
      eyeGeo,
      earGeo,
      collarGeo,
      upperLegGeo,
      lowerLegGeo,
      pawGeo,
      endHubGeo,
      alertGeo,
      tailGeo,
      orangeGeo,
      leafGeo,
      kBaseGeo,
      kRoofGeo,
      kDoorGeo,
      kCrestGeo
    );

    // Shared static index buffer reused across all pooled continuous Sausage Dog tube geometries
    const sharedTubeIndexAttr = new THREE.BufferAttribute(buildSausageDogTubeIndices(), 1);

    // Instanced 2-joint millipede legs for EVERY active Sausage Dog body segment (nodes 1..lastNode-1)
    this.segmentUpperLegInstanced = new THREE.InstancedMesh(
      upperLegGeo,
      darkFurMat,
      MAX_SEGMENT_LEGS
    );
    this.segmentUpperLegInstanced.frustumCulled = false;
    this.segmentUpperLegInstanced.count = 0;
    this.segmentUpperLegInstanced.castShadow = true;
    this.segmentUpperLegInstanced.receiveShadow = true;
    this.segmentUpperLegInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.segmentUpperLegInstanced);

    this.segmentLowerLegInstanced = new THREE.InstancedMesh(
      lowerLegGeo,
      darkFurMat,
      MAX_SEGMENT_LEGS
    );
    this.segmentLowerLegInstanced.frustumCulled = false;
    this.segmentLowerLegInstanced.count = 0;
    this.segmentLowerLegInstanced.castShadow = true;
    this.segmentLowerLegInstanced.receiveShadow = true;
    this.segmentLowerLegInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.segmentLowerLegInstanced);

    this.segmentPawInstanced = new THREE.InstancedMesh(pawGeo, pawMat, MAX_SEGMENT_LEGS);
    this.segmentPawInstanced.frustumCulled = false;
    this.segmentPawInstanced.count = 0;
    this.segmentPawInstanced.castShadow = true;
    this.segmentPawInstanced.receiveShadow = true;
    this.segmentPawInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.segmentPawInstanced);

    // Instanced carried oranges perched smoothly along Sausage Dog backs
    this.carriedOrangeInstanced = new THREE.InstancedMesh(
      orangeGeo,
      orangeMat,
      MAX_CARRIED_ORANGES
    );
    this.carriedOrangeInstanced.frustumCulled = false;
    this.carriedOrangeInstanced.count = 0;
    this.carriedOrangeInstanced.castShadow = true;
    this.carriedOrangeInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.carriedOrangeInstanced);

    this.carriedLeafInstanced = new THREE.InstancedMesh(leafGeo, leafMat, MAX_CARRIED_ORANGES);
    this.carriedLeafInstanced.frustumCulled = false;
    this.carriedLeafInstanced.count = 0;
    this.carriedLeafInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.carriedLeafInstanced);

    // Pool Kennels
    for (let i = 0; i < MAX_SAUSAGE_DOG_KENNELS; i++) {
      const g = new THREE.Group();
      g.visible = false;
      g.userData.ignoreCameraFade = true;

      const body = new THREE.Mesh(kBaseGeo, kennelWoodMat);
      body.position.y = 0.725;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const roof = new THREE.Mesh(kRoofGeo, kennelRoofMat);
      roof.position.y = 1.92;
      roof.castShadow = true;
      g.add(roof);

      const door = new THREE.Mesh(kDoorGeo, kennelDoorMat);
      door.position.set(0, 0.5, 1.2);
      g.add(door);

      const crest = new THREE.Mesh(kCrestGeo, orangeMat);
      crest.position.set(0, 1.24, 1.28);
      g.add(crest);

      this.root.add(g);
      this.kennelPool.push(g);
    }

    // Pool Sausage Dog heads, continuous smooth tubular bodies, and cabooses
    for (let i = 0; i < MAX_ACTIVE_SAUSAGE_DOGS; i++) {
      const headGroup = new THREE.Group();
      headGroup.visible = false;
      headGroup.userData.ignoreCameraFade = true;

      // Spherical chest hub centered right on spine[0] so head rotation never detaches the torso
      const chest = new THREE.Mesh(endHubGeo, furMat);
      chest.position.set(0, SAUSAGE_DOG_BODY_CENTER_Y, 0);
      chest.castShadow = true;
      chest.receiveShadow = true;
      headGroup.add(chest);

      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.set(0, 0.42, 0.14);
      headGroup.add(collar);

      const skull = new THREE.Mesh(headGeo, furMat);
      skull.position.set(0, 0.56, 0.28);
      skull.castShadow = true;
      headGroup.add(skull);

      const snout = new THREE.Mesh(snoutGeo, bellyMat);
      snout.position.set(0, 0.51, 0.56);
      headGroup.add(snout);

      const nose = new THREE.Mesh(noseGeo, noseEyeMat);
      nose.position.set(0, 0.54, 0.76);
      headGroup.add(nose);

      const eyeL = new THREE.Mesh(eyeGeo, noseEyeMat);
      eyeL.position.set(-0.14, 0.62, 0.48);
      headGroup.add(eyeL);
      const eyeR = new THREE.Mesh(eyeGeo, noseEyeMat);
      eyeR.position.set(0.14, 0.62, 0.48);
      headGroup.add(eyeR);

      const earLeft = new THREE.Mesh(earGeo, darkFurMat);
      earLeft.position.set(-0.24, 0.48, 0.24);
      earLeft.rotation.z = 0.28;
      headGroup.add(earLeft);

      const earRight = new THREE.Mesh(earGeo, darkFurMat);
      earRight.position.set(0.24, 0.48, 0.24);
      earRight.rotation.z = -0.28;
      headGroup.add(earRight);

      const frontLegLeft = buildArticulatedDogLimb(
        -1,
        upperLegGeo,
        lowerLegGeo,
        pawGeo,
        darkFurMat,
        pawMat
      );
      frontLegLeft.hipGroup.position.set(-SAUSAGE_DOG_LEG_HIP_X, SAUSAGE_DOG_LEG_HIP_Y, 0.08);
      headGroup.add(frontLegLeft.hipGroup);

      const frontLegRight = buildArticulatedDogLimb(
        1,
        upperLegGeo,
        lowerLegGeo,
        pawGeo,
        darkFurMat,
        pawMat
      );
      frontLegRight.hipGroup.position.set(SAUSAGE_DOG_LEG_HIP_X, SAUSAGE_DOG_LEG_HIP_Y, 0.08);
      headGroup.add(frontLegRight.hipGroup);

      const alertHalo = new THREE.Mesh(alertGeo, alertMat);
      alertHalo.position.set(0, 1.08, 0.35);
      alertHalo.visible = false;
      headGroup.add(alertHalo);

      this.root.add(headGroup);

      // Continuous smooth tubular sausage body mesh (pre-allocated dynamic Float32Arrays)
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
      this.sharedGeos.push(bodyGeo);

      const bodyMesh = new THREE.Mesh(bodyGeo, furMat);
      bodyMesh.visible = false;
      bodyMesh.frustumCulled = false;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyMesh.userData.ignoreCameraFade = true;
      this.root.add(bodyMesh);

      // Caboose / concentric spherical rump / rear legs / wagging tail
      const cabooseGroup = new THREE.Group();
      cabooseGroup.visible = false;
      cabooseGroup.userData.ignoreCameraFade = true;

      const rump = new THREE.Mesh(endHubGeo, furMat);
      rump.position.set(0, SAUSAGE_DOG_BODY_CENTER_Y, 0);
      rump.castShadow = true;
      rump.receiveShadow = true;
      cabooseGroup.add(rump);

      const rearLegLeft = buildArticulatedDogLimb(
        -1,
        upperLegGeo,
        lowerLegGeo,
        pawGeo,
        darkFurMat,
        pawMat
      );
      rearLegLeft.hipGroup.position.set(-SAUSAGE_DOG_LEG_HIP_X, SAUSAGE_DOG_LEG_HIP_Y, -0.04);
      cabooseGroup.add(rearLegLeft.hipGroup);

      const rearLegRight = buildArticulatedDogLimb(
        1,
        upperLegGeo,
        lowerLegGeo,
        pawGeo,
        darkFurMat,
        pawMat
      );
      rearLegRight.hipGroup.position.set(SAUSAGE_DOG_LEG_HIP_X, SAUSAGE_DOG_LEG_HIP_Y, -0.04);
      cabooseGroup.add(rearLegRight.hipGroup);

      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.44, -0.24);
      const tailMesh = new THREE.Mesh(tailGeo, darkFurMat);
      tailMesh.position.set(0, 0.11, -0.08);
      tailMesh.rotation.x = -0.7;
      tailPivot.add(tailMesh);
      cabooseGroup.add(tailPivot);

      this.root.add(cabooseGroup);

      this.dogPool.push({
        headGroup,
        earLeft,
        earRight,
        frontLegLeft,
        frontLegRight,
        alertHalo,
        bodyMesh,
        bodyPositions,
        bodyNormals,
        bodyPosAttr,
        bodyNormAttr,
        cabooseGroup,
        rearLegLeft,
        rearLegRight,
        tailPivot,
      });
    }

    // Non-lethal turret pop beam tracers
    this.tracerPositions = new Float32Array(MAX_TURRET_TRACERS * 2 * 3);
    this.tracerColors = new Float32Array(MAX_TURRET_TRACERS * 2 * 3);
    const tracerGeo = new THREE.BufferGeometry();
    tracerGeo.setAttribute('position', new THREE.BufferAttribute(this.tracerPositions, 3));
    tracerGeo.setAttribute('color', new THREE.BufferAttribute(this.tracerColors, 3));
    tracerGeo.setDrawRange(0, 0);
    this.sharedGeos.push(tracerGeo);
    this.tracerLine = new THREE.LineSegments(tracerGeo, tracerMat);
    this.tracerLine.frustumCulled = false;
    this.root.add(this.tracerLine);
  }

  public sync(
    system: CapytorioSausageDogSystem,
    camX: number,
    camZ: number,
    timeSec: number,
    visible: boolean,
    subPixelShrink: number = 1.0
  ): void {
    this.root.visible = visible;
    if (!visible) return;

    const maxVisDist = 180;
    const camLocalX = camX - CAPYTORIO_WORLD_ORIGIN_X;
    const camLocalZ = camZ - CAPYTORIO_WORLD_ORIGIN_Z;

    const dogScale = SAUSAGE_DOG_VISUAL_SCALE * subPixelShrink;
    const kennelScale = SAUSAGE_DOG_KENNEL_SCALE * subPixelShrink;
    const carriedOrangeScale = 1.15 * subPixelShrink;
    const bodyTubeRadius = SAUSAGE_DOG_BODY_TUBE_RADIUS * dogScale;

    // 1. Sync pooled Kennels
    let kennelVisIdx = 0;
    for (let i = 0; i < system.kennels.length && kennelVisIdx < this.kennelPool.length; i++) {
      const k = system.kennels[i];
      if (
        Math.abs(k.lx - camLocalX) > maxVisDist ||
        Math.abs(k.lz - camLocalZ) > maxVisDist
      ) {
        continue;
      }
      const mesh = this.kennelPool[kennelVisIdx++];
      mesh.visible = true;
      mesh.position.set(
        CAPYTORIO_WORLD_ORIGIN_X + k.lx,
        0,
        CAPYTORIO_WORLD_ORIGIN_Z + k.lz
      );
      mesh.rotation.set(0, k.yaw, 0);
      mesh.scale.setScalar(kennelScale);
    }
    for (let i = kennelVisIdx; i < this.kennelPool.length; i++) {
      this.kennelPool[i].visible = false;
    }

    // 2. Sync pooled Meadow Sausage Dogs + continuous smooth tubular bodies + per-segment millipede legs + carried oranges
    let dogVisIdx = 0;
    let segLegCount = 0;
    let orangeCount = 0;

    for (let i = 0; i < system.dogs.length && dogVisIdx < this.dogPool.length; i++) {
      const dog = system.dogs[i];
      if (
        Math.abs(dog.lx - camLocalX) > maxVisDist ||
        Math.abs(dog.lz - camLocalZ) > maxVisDist
      ) {
        continue;
      }

      const vis = this.dogPool[dogVisIdx++];
      const nodeCount = dog.activeSpineNodes;
      const lastNode = nodeCount - 1;
      const walkDir: 1 | -1 = dog.walkDir < 0 ? -1 : 1;
      const headY = dog.spineY[0] !== 0 ? dog.spineY[0] : dog.hopHeight;
      const baseCenterY = SAUSAGE_DOG_BODY_CENTER_Y * dogScale;
      const speedSq = dog.vx * dog.vx + dog.vz * dog.vz;
      const isAtRest =
        Math.abs(dog.gaitPhase) < 1e-4 && speedSq < 0.0025 && headY < 0.04;
      const strideScale = isAtRest
        ? 0
        : speedSq > 0.01
          ? Math.min(1.15, Math.max(0.65, Math.sqrt(speedSq) / 3.8))
          : 0.95;

      // Update continuous smooth 3D Hermite tubular sausage body mesh from chest to rump
      const tubeRes = updateSmoothSausageBodyTube(
        dog.spineX,
        dog.spineZ,
        dog.spineYaw,
        nodeCount,
        CAPYTORIO_WORLD_ORIGIN_X,
        CAPYTORIO_WORLD_ORIGIN_Z,
        baseCenterY,
        bodyTubeRadius,
        dog.gaitPhase,
        dogScale,
        vis.bodyPositions,
        vis.bodyNormals,
        _nodeTanXScratch,
        _nodeTanZScratch,
        _tubeResultScratch,
        dog.spineY
      );

      if (tubeRes.indexCount > 0) {
        vis.bodyMesh.visible = true;
        vis.bodyPosAttr.needsUpdate = true;
        vis.bodyNormAttr.needsUpdate = true;
        vis.bodyMesh.geometry.setDrawRange(0, tubeRes.indexCount);
      } else {
        vis.bodyMesh.visible = false;
        vis.bodyMesh.geometry.setDrawRange(0, 0);
      }

      // Head & front legs (concentric chest sphere matches 3D tube front ring seamlessly)
      vis.headGroup.visible = true;
      vis.headGroup.position.set(
        CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[0],
        headY,
        CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[0]
      );
      const headSlopePitch =
        nodeCount >= 2
          ? computeTerrainPitchAngle(headY, dog.spineY[1], SAUSAGE_DOG_HEAD_LINK_M, 0.52)
          : 0;
      const jumpPitch =
        Math.abs(dog.hopVel) > 0.25
          ? -Math.max(-0.28, Math.min(0.32, dog.hopVel * 0.055))
          : 0;
      const nibblePitch =
        dog.state === 'nibbling_orange' ? Math.sin(timeSec * 22 + dog.uid) * 0.22 : 0;
      vis.headGroup.rotation.order = 'YXZ';
      vis.headGroup.rotation.set(headSlopePitch + jumpPitch + nibblePitch, dog.spineYaw[0], 0);
      vis.headGroup.scale.setScalar(dogScale);
      applyArticulatedDogLimbPose(
        vis.frontLegLeft,
        dog.gaitPhase,
        0,
        -1,
        walkDir,
        strideScale,
        isAtRest
      );
      applyArticulatedDogLimbPose(
        vis.frontLegRight,
        dog.gaitPhase,
        0,
        1,
        walkDir,
        strideScale,
        isAtRest
      );

      const earBounce =
        Math.abs(Math.sin(dog.gaitPhase)) * 0.22 + dog.orangeAlert01 * 0.28;
      vis.earLeft.rotation.z = 0.28 + earBounce;
      vis.earRight.rotation.z = -0.28 - earBounce;

      // Alert indicator bobbing brightly when locked onto fallen oranges or rolling orange trees
      if (dog.orangeAlert01 > 0.25) {
        vis.alertHalo.visible = true;
        vis.alertHalo.position.y = 1.04 + Math.sin(timeSec * 9.5 + dog.uid) * 0.08;
        vis.alertHalo.rotation.y = timeSec * 4.5;
        vis.alertHalo.scale.setScalar((0.65 + dog.orangeAlert01 * 0.45) * 0.62);
      } else {
        vis.alertHalo.visible = false;
      }

      // Render every body segment's own articulated millipede leg pair (left & right) + carried orange along the 3D spine
      const totalSpans = Math.max(1, lastNode);
      const maxCarryNodes = Math.min(dog.carriedItems.length, Math.max(0, lastNode - 1));
      _scratchScale.setScalar(dogScale);
      for (let n = 1; n < lastNode; n++) {
        const sx = CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[n];
        const sy = dog.spineY[n];
        const sz = CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[n];
        const segBobY = evaluateSausageBodyBobY(dog.gaitPhase, n, totalSpans, dogScale);
        const syaw = Math.atan2(-_nodeTanXScratch[n], -_nodeTanZScratch[n]);
        const spanHoriz = Math.max(
          0.45,
          Math.hypot(
            dog.spineX[n - 1] - dog.spineX[n + 1],
            dog.spineZ[n - 1] - dog.spineZ[n + 1]
          )
        );
        const segPitch = computeTerrainPitchAngle(
          dog.spineY[n - 1],
          dog.spineY[n + 1],
          spanHoriz,
          0.52
        );

        // Segment 3D world transform anchored to the undulating & climbing smooth sausage body
        _scratchPos.set(sx, sy + segBobY, sz);
        _scratchEuler.set(segPitch, syaw, 0, 'YXZ');
        _scratchQuat.setFromEuler(_scratchEuler);
        _segMat.compose(_scratchPos, _scratchQuat, _scratchScale);

        // Emit articulated left (-1) and right (+1) 2-joint legs for this body segment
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
              walkDir,
              SAUSAGE_DOG_LEG_HIP_AMP,
              strideScale,
              _limbPoseScratch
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

        // Render carried fallen orange perched cleanly on top of this 3D body segment
        const carriedIdx = n - 1;
        if (carriedIdx < maxCarryNodes && orangeCount < MAX_CARRIED_ORANGES) {
          const backTopY = baseCenterY + sy + segBobY + bodyTubeRadius;

          _dummy.position.set(sx, backTopY + 0.17 * subPixelShrink, sz);
          _dummy.rotation.set(0, syaw + carriedIdx * 0.7, 0);
          _dummy.scale.setScalar(carriedOrangeScale);
          _dummy.updateMatrix();
          this.carriedOrangeInstanced.setMatrixAt(orangeCount, _dummy.matrix);

          _dummy.position.set(sx, backTopY + 0.40 * subPixelShrink, sz);
          _dummy.rotation.set(0.15, syaw + 0.6, 0.2);
          _dummy.scale.setScalar(carriedOrangeScale);
          _dummy.updateMatrix();
          this.carriedLeafInstanced.setMatrixAt(orangeCount, _dummy.matrix);
          orangeCount++;
        }
      }

      // Caboose / concentric spherical rump / rear legs / wagging tail aligned to exact 3D tail tangent
      const tailY = dog.spineY[lastNode];
      vis.cabooseGroup.visible = true;
      vis.cabooseGroup.position.set(
        CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[lastNode],
        tailY,
        CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[lastNode]
      );
      const tailSlopePitch =
        lastNode >= 1
          ? computeTerrainPitchAngle(
              dog.spineY[lastNode - 1],
              tailY,
              SAUSAGE_DOG_TAIL_LINK_M,
              0.52
            )
          : 0;
      vis.cabooseGroup.rotation.order = 'YXZ';
      vis.cabooseGroup.rotation.set(tailSlopePitch, tubeRes.tailForwardYaw, 0);
      vis.cabooseGroup.scale.setScalar(dogScale);
      applyArticulatedDogLimbPose(
        vis.rearLegLeft,
        dog.gaitPhase,
        lastNode,
        -1,
        walkDir,
        strideScale,
        isAtRest
      );
      applyArticulatedDogLimbPose(
        vis.rearLegRight,
        dog.gaitPhase,
        lastNode,
        1,
        walkDir,
        strideScale,
        isAtRest
      );
      const wagSpeed = dog.orangeAlert01 > 0.3 ? 16.0 : 8.5;
      vis.tailPivot.rotation.y = Math.sin(timeSec * wagSpeed + dog.uid * 1.9) * 0.62;
    }

    for (let i = dogVisIdx; i < this.dogPool.length; i++) {
      this.dogPool[i].headGroup.visible = false;
      this.dogPool[i].bodyMesh.visible = false;
      this.dogPool[i].cabooseGroup.visible = false;
    }

    this.segmentUpperLegInstanced.count = segLegCount;
    this.segmentUpperLegInstanced.instanceMatrix.needsUpdate = true;
    this.segmentLowerLegInstanced.count = segLegCount;
    this.segmentLowerLegInstanced.instanceMatrix.needsUpdate = true;
    this.segmentPawInstanced.count = segLegCount;
    this.segmentPawInstanced.instanceMatrix.needsUpdate = true;

    this.carriedOrangeInstanced.count = orangeCount;
    this.carriedOrangeInstanced.instanceMatrix.needsUpdate = true;
    this.carriedLeafInstanced.count = orangeCount;
    this.carriedLeafInstanced.instanceMatrix.needsUpdate = true;

    // 3. Sync turret tracer lines
    const shotCount = Math.min(MAX_TURRET_TRACERS, system.turretShots.length);
    for (let i = 0; i < shotCount; i++) {
      const s = system.turretShots[i];
      const base = i * 6;
      this.tracerPositions[base + 0] = CAPYTORIO_WORLD_ORIGIN_X + s.fromLx;
      this.tracerPositions[base + 1] = 1.45;
      this.tracerPositions[base + 2] = CAPYTORIO_WORLD_ORIGIN_Z + s.fromLz;
      this.tracerPositions[base + 3] = CAPYTORIO_WORLD_ORIGIN_X + s.toLx;
      this.tracerPositions[base + 4] = 0.55 * SAUSAGE_DOG_VISUAL_SCALE;
      this.tracerPositions[base + 5] = CAPYTORIO_WORLD_ORIGIN_Z + s.toLz;

      const r = 1.0;
      const g = s.kind === 'laser' ? 0.25 : s.kind === 'flame' ? 0.45 : 0.78;
      const b = s.kind === 'laser' ? 0.3 : s.kind === 'flame' ? 0.08 : 0.24;
      this.tracerColors[base + 0] = r;
      this.tracerColors[base + 1] = g;
      this.tracerColors[base + 2] = b;
      this.tracerColors[base + 3] = r;
      this.tracerColors[base + 4] = g;
      this.tracerColors[base + 5] = b;
    }
    const posAttr = this.tracerLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.tracerLine.geometry.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.tracerLine.geometry.setDrawRange(0, shotCount * 2);
  }

  public dispose(): void {
    for (let i = 0; i < this.sharedGeos.length; i++) {
      this.sharedGeos[i].dispose();
    }
    for (let i = 0; i < this.sharedMats.length; i++) {
      this.sharedMats[i].dispose();
    }
  }
}
