/**
 * Template-driven zero-allocation `THREE.InstancedMesh` batcher for Capytorio composite machines.
 *
 * Extracts geometries, materials, shadow flags, render orders, and local transforms directly from
 * `createCompositeMachineMesh` templates once per `meshKey`, collapsing thousands of individual
 * `THREE.Group` / `THREE.Mesh` draw calls and scene-graph transform nodes into a small fixed set
 * of GPU-instanced draw calls while preserving 100% identical silhouettes, PBR materials, accent
 * tinting, 2-bone analytical inserter IK, pneumatic jaws, animated gears/presses/augers/rotors,
 * and depth-punched underground belt shafts.
 */

import * as THREE from 'three';
import {
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_TILE_SIZE,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
  type CapytorioItemShape,
  type CapytorioMachineType,
} from '../core/CapytorioData';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import {
  resolveCapytorioPlaceableSpec,
  type CapytorioFactoryEngine,
  type CapytorioMachine,
} from '../sim/CapytorioFactoryEngine';

import {
  INSERTER_FOREARM_LEN,
  INSERTER_UPPER_ARM_LEN,
  LONG_INSERTER_REACH_SCALE,
} from './CapytorioProceduralGeometry';

const INITIAL_POOL_CAPACITY = 32;
const MAX_BATCH_CAPACITY = 32768;

// Reusable module-scoped scratch math objects (strictly zero per-frame heap allocations)
const _mBase = new THREE.Matrix4();
const _mWorld = new THREE.Matrix4();
const _mTurret = new THREE.Matrix4();
const _mShoulder = new THREE.Matrix4();
const _mElbow = new THREE.Matrix4();
const _mWrist = new THREE.Matrix4();
const _mPart = new THREE.Matrix4();
const _mLocal = new THREE.Matrix4();
const _solarEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _solarQuat = new THREE.Quaternion();
const _solarScale = new THREE.Vector3(1, 1, 1);
const _colorScratch = new THREE.Color();
const _WHITE_RGB: readonly [number, number, number] = [1, 1, 1];

export interface CapytorioInstancedBatchMaterials {
  readonly instancedAccent: THREE.MeshStandardMaterial;
  readonly statusLampOn: THREE.Material;
  readonly statusLampIdle: THREE.Material;
  readonly furnaceHearthActive: THREE.Material;
  readonly furnaceHearthIdle: THREE.Material;
  readonly beltDeckMats: readonly THREE.Material[];
}

export interface CapytorioInstancedBatchHost {
  readonly root: THREE.Group;
  readonly materials: CapytorioInstancedBatchMaterials;
  createTemplate: (
    type: CapytorioMachineType,
    variantItemId?: string,
    quality?: CapytorioQualityId
  ) => THREE.Group;
  disposeTemplate?: (template: THREE.Group) => void;
  emitHeldItem: (
    shape: CapytorioItemShape,
    worldMatrix: THREE.Matrix4,
    colorHex: number
  ) => void;
}

export interface CapytorioInstancedMachineDebugState {
  readonly mode: BatchMode;
  readonly meshKey: string;
  readonly gearARotY?: number;
  readonly pressY?: number;
  readonly statusActive?: boolean;
  readonly hearthActive?: boolean;
  readonly augerRotY?: number;
  readonly jawOffset?: number;
  readonly jawClamped?: boolean;
  readonly tunnelRole?: 'input' | 'output';
  readonly splitSpin?: number;
  readonly solarTiltX?: number;
}

type BatchMode =
  | 'fallback'
  | 'static'
  | 'inserter'
  | 'assembler'
  | 'drill'
  | 'furnace'
  | 'splitter'
  | 'tunnel'
  | 'solar'
  | 'sway';

interface InstancedPartPool {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly localMatrix: THREE.Matrix4;
  readonly isIdentity: boolean;
  readonly isAccent: boolean;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
  readonly renderOrder: number;
  readonly isStaticPool: boolean;
  mesh: THREE.InstancedMesh;
  capacity: number;
  matArr: Float32Array;
  colArr: Float32Array | null;
  count: number;
  readonly matRange: { start: number; count: number };
  readonly colorRange: { start: number; count: number };
}

interface StaticTemplateEntry {
  readonly mode: 'static';
  readonly parts: InstancedPartPool[];
}

interface InserterTemplateEntry {
  readonly mode: 'inserter';
  readonly baseParts: InstancedPartPool[];
  readonly turretParts: InstancedPartPool[];
  readonly shoulderParts: InstancedPartPool[];
  readonly elbowParts: InstancedPartPool[];
  readonly wristParts: InstancedPartPool[];
  readonly jawLPart: InstancedPartPool;
  readonly jawRPart: InstancedPartPool;
  readonly turretOffsetY: number;
  readonly shoulderOffsetY: number;
  readonly elbowOffsetY: number;
  readonly wristOffsetZ: number;
  readonly jawOffsetY: number;
  readonly heldOffsetY: number;
}

interface AssemblerTemplateEntry {
  readonly mode: 'assembler';
  readonly staticParts: InstancedPartPool[];
  readonly gearAPool: InstancedPartPool;
  readonly gearALocalPos: THREE.Vector3;
  readonly gearBPool: InstancedPartPool;
  readonly gearBLocalPos: THREE.Vector3;
  readonly pressPool: InstancedPartPool;
  readonly pressLocalPos: THREE.Vector3;
  readonly lampOnPool: InstancedPartPool;
  readonly lampIdlePool: InstancedPartPool;
  readonly lampLocalPos: THREE.Vector3;
}

interface DrillTemplateEntry {
  readonly mode: 'drill';
  readonly staticParts: InstancedPartPool[];
  readonly augerPool: InstancedPartPool;
  readonly augerPools: InstancedPartPool[];
  readonly augerLocalPos: THREE.Vector3;
  readonly lampOnPool: InstancedPartPool;
  readonly lampIdlePool: InstancedPartPool;
  readonly lampLocalPos: THREE.Vector3;
}

interface FurnaceTemplateEntry {
  readonly mode: 'furnace';
  readonly staticParts: InstancedPartPool[];
  readonly hearthActivePool: InstancedPartPool;
  readonly hearthIdlePool: InstancedPartPool;
}

interface SplitterTemplateEntry {
  readonly mode: 'splitter';
  readonly staticParts: InstancedPartPool[];
  readonly beltDeckPools: InstancedPartPool[];
  readonly rotorPool: InstancedPartPool;
  readonly rotorLLocalPos: THREE.Vector3;
  readonly rotorRLocalPos: THREE.Vector3;
}

interface TunnelRoleParts {
  readonly staticParts: InstancedPartPool[];
  readonly deckPartsByTier: InstancedPartPool[][];
}

interface TunnelTemplateEntry {
  readonly mode: 'tunnel';
  readonly input: TunnelRoleParts;
  readonly output: TunnelRoleParts;
}

interface SolarHeadEntry {
  readonly parentMatrix: THREE.Matrix4;
  readonly pos: THREE.Vector3;
  readonly parts: InstancedPartPool[];
}

interface SolarTemplateEntry {
  readonly mode: 'solar';
  readonly staticParts: InstancedPartPool[];
  readonly heads: SolarHeadEntry[];
}

interface SwayPivotEntry {
  readonly pos: THREE.Vector3;
  readonly parts: InstancedPartPool[];
}

interface SwayTemplateEntry {
  readonly mode: 'sway';
  readonly staticParts: InstancedPartPool[];
  readonly pivots: SwayPivotEntry[];
}

interface FallbackTemplateEntry {
  readonly mode: 'fallback';
}

type BatchTemplateEntry =
  | FallbackTemplateEntry
  | StaticTemplateEntry
  | InserterTemplateEntry
  | AssemblerTemplateEntry
  | DrillTemplateEntry
  | FurnaceTemplateEntry
  | SplitterTemplateEntry
  | TunnelTemplateEntry
  | SolarTemplateEntry
  | SwayTemplateEntry;

interface InserterAnimState {
  lastPlayful: boolean;
  lastPhase: string;
  lastSwing: number;
  lastExtend: number;
  lastReach: number;
  lastPx: number;
  lastPz: number;
  lastDx: number;
  lastDz: number;
  turretYaw: number;
  sRotX: number;
  eRotX: number;
  wRotX: number;
  jawOffset: number;
  jawRotZ: number;
  jawClamped: boolean;
  seenFrame: number;
}

interface AssemblerAnimState {
  gearAngle: number;
  pressPhase: number;
  pressY: number;
  isWorking: boolean;
  seenFrame: number;
}

interface DrillAnimState {
  augerAngle: number;
  isWorking: boolean;
  seenFrame: number;
}

interface MachineAnimDebugRecord {
  mode: BatchMode;
  meshKey: string;
  seenFrame: number;
  gearARotY?: number;
  pressY?: number;
  statusActive?: boolean;
  hearthActive?: boolean;
  augerRotY?: number;
  jawOffset?: number;
  jawClamped?: boolean;
  tunnelRole?: 'input' | 'output';
  splitSpin?: number;
  solarTiltX?: number;
}

const DYNAMIC_USERDATA_KEYS: readonly string[] = [
  'spinPart',
  'turret',
  'gateLeaf',
  'roboDrones',
  'labRingA',
  'labRingB',
  'gearA',
  'gearB',
  'pressHead',
  'flywheel',
  'nuclearCore',
  'fireboxMesh',
  'hearthMesh',
  'statusLamp',
  'labCoreMesh',
  'splitRotorL',
  'splitRotorR',
  'tunnelInputRoot',
  'tunnelOutputRoot',
  'beltDeckMeshes',
  'asymmetricChute',
  'asymmetricMirrorPart',
  'asymmetricLeftPart',
  'asymmetricRightPart',
  'isPumpImpeller',
  'isSentryTurret',
  'isRadarDish',
  'isBeaconAntennas',
  'isRocketSilo',
  'siloRocketGroup',
  'isRefinery',
  'isChemPlant',
  'heatGlowMat',
  'lampBulbMat',
  'powerSwitchLedMat',
  'switchBlade',
  'speakerBeaconMat',
  'solarTiltHeads',
  'accumulatorGlowMat',
  'ladleTrolley',
  'thrusterPlume',
  'steamPuffs',
  'fireflyMotes',
  'refineryFlare',
  'chemVatMatL',
  'chemVatMatR',
];

function createMirroredXGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const dst = src.clone();
  const pos = dst.attributes.position as THREE.BufferAttribute | undefined;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      pos.setX(i, -pos.getX(i));
    }
    pos.needsUpdate = true;
  }
  const norm = dst.attributes.normal as THREE.BufferAttribute | undefined;
  if (norm) {
    for (let i = 0; i < norm.count; i++) {
      norm.setX(i, -norm.getX(i));
    }
    norm.needsUpdate = true;
  }
  const index = dst.index;
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) {
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      index.setX(i + 1, c);
      index.setX(i + 2, b);
    }
    index.needsUpdate = true;
  } else if (pos) {
    // Flip non-indexed triangles by swapping vertices (i+1, i+2) across all attributes
    for (const attrName of Object.keys(dst.attributes)) {
      const attr = dst.attributes[attrName] as THREE.BufferAttribute;
      const itemSize = attr.itemSize;
      for (let i = 0; i + 2 < attr.count; i += 3) {
        const i1 = (i + 1) * itemSize;
        const i2 = (i + 2) * itemSize;
        for (let c = 0; c < itemSize; c++) {
          const tmp = attr.array[i1 + c];
          attr.array[i1 + c] = attr.array[i2 + c];
          attr.array[i2 + c] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
  }
  dst.computeBoundingSphere();
  return dst;
}

function isMatrixIdentity(m: THREE.Matrix4): boolean {
  const e = m.elements;
  return (
    Math.abs(e[0] - 1) < 1e-6 &&
    Math.abs(e[1]) < 1e-6 &&
    Math.abs(e[2]) < 1e-6 &&
    Math.abs(e[3]) < 1e-6 &&
    Math.abs(e[4]) < 1e-6 &&
    Math.abs(e[5] - 1) < 1e-6 &&
    Math.abs(e[6]) < 1e-6 &&
    Math.abs(e[7]) < 1e-6 &&
    Math.abs(e[8]) < 1e-6 &&
    Math.abs(e[9]) < 1e-6 &&
    Math.abs(e[10] - 1) < 1e-6 &&
    Math.abs(e[11]) < 1e-6 &&
    Math.abs(e[12]) < 1e-6 &&
    Math.abs(e[13]) < 1e-6 &&
    Math.abs(e[14]) < 1e-6 &&
    Math.abs(e[15] - 1) < 1e-6
  );
}

/** Column-major T(wx, wy, wz) * Ry(rotY) * S(sx, sy, sz) without Quaternion overhead. */
function setBaseTRS_Y(
  wx: number,
  wy: number,
  wz: number,
  rotY: number,
  sx: number,
  sy: number,
  sz: number,
  out: THREE.Matrix4
): void {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const e = out.elements;
  e[0] = c * sx;
  e[1] = 0;
  e[2] = -s * sx;
  e[3] = 0;
  e[4] = 0;
  e[5] = sy;
  e[6] = 0;
  e[7] = 0;
  e[8] = s * sz;
  e[9] = 0;
  e[10] = c * sz;
  e[11] = 0;
  e[12] = wx;
  e[13] = wy;
  e[14] = wz;
  e[15] = 1;
}

/** Column-major T(tx, ty, tz) * Rx(rotX). */
function setLocalTR_X(
  tx: number,
  ty: number,
  tz: number,
  rotX: number,
  out: THREE.Matrix4
): void {
  const c = Math.cos(rotX);
  const s = Math.sin(rotX);
  const e = out.elements;
  e[0] = 1;
  e[1] = 0;
  e[2] = 0;
  e[3] = 0;
  e[4] = 0;
  e[5] = c;
  e[6] = s;
  e[7] = 0;
  e[8] = 0;
  e[9] = -s;
  e[10] = c;
  e[11] = 0;
  e[12] = tx;
  e[13] = ty;
  e[14] = tz;
  e[15] = 1;
}

/** Column-major T(tx, ty, tz) * Rz(rotZ). */
function setLocalTR_Z(
  tx: number,
  ty: number,
  tz: number,
  rotZ: number,
  out: THREE.Matrix4
): void {
  const c = Math.cos(rotZ);
  const s = Math.sin(rotZ);
  const e = out.elements;
  e[0] = c;
  e[1] = s;
  e[2] = 0;
  e[3] = 0;
  e[4] = -s;
  e[5] = c;
  e[6] = 0;
  e[7] = 0;
  e[8] = 0;
  e[9] = 0;
  e[10] = 1;
  e[11] = 0;
  e[12] = tx;
  e[13] = ty;
  e[14] = tz;
  e[15] = 1;
}

/** Column-major T(tx, ty, tz) * S(s, s, s). */
function setLocalTS(
  tx: number,
  ty: number,
  tz: number,
  s: number,
  out: THREE.Matrix4
): void {
  const e = out.elements;
  e[0] = s;
  e[1] = 0;
  e[2] = 0;
  e[3] = 0;
  e[4] = 0;
  e[5] = s;
  e[6] = 0;
  e[7] = 0;
  e[8] = 0;
  e[9] = 0;
  e[10] = s;
  e[11] = 0;
  e[12] = tx;
  e[13] = ty;
  e[14] = tz;
  e[15] = 1;
}

/** Column-major T(tx, ty, tz) * S(sx, sy, sz) for axis-aligned contact shadow AO decals. */
function setLocalTS3(
  tx: number,
  ty: number,
  tz: number,
  sx: number,
  sy: number,
  sz: number,
  out: THREE.Matrix4
): void {
  const e = out.elements;
  e[0] = sx;
  e[1] = 0;
  e[2] = 0;
  e[3] = 0;
  e[4] = 0;
  e[5] = sy;
  e[6] = 0;
  e[7] = 0;
  e[8] = 0;
  e[9] = 0;
  e[10] = sz;
  e[11] = 0;
  e[12] = tx;
  e[13] = ty;
  e[14] = tz;
  e[15] = 1;
}

interface RawSubMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
  isAccent: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
}

const _vPosScratch = new THREE.Vector3();
const _vNormScratch = new THREE.Vector3();
const _normMatScratch = new THREE.Matrix3();

function isOpaqueVertexColorMergeableMat(mat: THREE.Material): mat is THREE.MeshStandardMaterial {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial) return false;
  if (std.transparent || std.colorWrite === false) return false;
  if (std.flatShading || std.wireframe || std.polygonOffset) return false;
  if (
    std.map !== null ||
    std.alphaMap !== null ||
    std.roughnessMap !== null ||
    std.metalnessMap !== null ||
    std.normalMap !== null ||
    std.emissiveMap !== null
  ) {
    return false;
  }
  if (std.side !== THREE.FrontSide) return false;
  if (
    std.emissiveIntensity > 0 &&
    (std.emissive.r > 1e-4 || std.emissive.g > 1e-4 || std.emissive.b > 1e-4)
  ) {
    return false;
  }
  if (std.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    return false;
  }
  return true;
}

function mergeBakedSubGeometries(
  items: readonly RawSubMeshPart[],
  bakeVertexColors: boolean
): THREE.BufferGeometry | null {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < items.length; i++) {
    const pos = items[i].geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos || pos.count <= 0) continue;
    totalVerts += pos.count;
    const idx = items[i].geometry.index;
    totalIndices += idx ? idx.count : pos.count;
  }
  if (totalVerts <= 0 || totalIndices <= 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = bakeVertexColors ? new Float32Array(totalVerts * 3) : null;
  const indices =
    totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const geo = item.geometry;
    const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
    if (!posAttr || posAttr.count <= 0) continue;
    let normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
    let tempGeo: THREE.BufferGeometry | null = null;
    if (!normAttr) {
      tempGeo = geo.clone();
      tempGeo.computeVertexNormals();
      normAttr = tempGeo.attributes.normal as THREE.BufferAttribute | undefined;
    }
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
    const srcColorAttr = geo.attributes.color as THREE.BufferAttribute | undefined;

    const matColor = (item.material as THREE.MeshStandardMaterial).color;
    const mr = matColor ? matColor.r : 1;
    const mg = matColor ? matColor.g : 1;
    const mb = matColor ? matColor.b : 1;

    _normMatScratch.getNormalMatrix(item.localMatrix);
    const vCount = posAttr.count;
    for (let v = 0; v < vCount; v++) {
      const dst3 = (vOffset + v) * 3;
      const dst2 = (vOffset + v) * 2;
      _vPosScratch.set(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v));
      _vPosScratch.applyMatrix4(item.localMatrix);
      positions[dst3] = _vPosScratch.x;
      positions[dst3 + 1] = _vPosScratch.y;
      positions[dst3 + 2] = _vPosScratch.z;

      if (normAttr) {
        _vNormScratch.set(normAttr.getX(v), normAttr.getY(v), normAttr.getZ(v));
        _vNormScratch.applyMatrix3(_normMatScratch).normalize();
        normals[dst3] = _vNormScratch.x;
        normals[dst3 + 1] = _vNormScratch.y;
        normals[dst3 + 2] = _vNormScratch.z;
      } else {
        normals[dst3] = 0;
        normals[dst3 + 1] = 1;
        normals[dst3 + 2] = 0;
      }

      if (uvAttr) {
        uvs[dst2] = uvAttr.getX(v);
        uvs[dst2 + 1] = uvAttr.getY(v);
      }

      if (colors !== null) {
        if (srcColorAttr) {
          colors[dst3] = srcColorAttr.getX(v) * mr;
          colors[dst3 + 1] = srcColorAttr.getY(v) * mg;
          colors[dst3 + 2] = srcColorAttr.getZ(v) * mb;
        } else {
          colors[dst3] = mr;
          colors[dst3 + 1] = mg;
          colors[dst3 + 2] = mb;
        }
      }
    }

    const srcIdx = geo.index;
    if (srcIdx) {
      const cnt = srcIdx.count;
      for (let k = 0; k < cnt; k++) {
        indices[iOffset++] = srcIdx.getX(k) + vOffset;
      }
    } else {
      for (let k = 0; k < vCount; k++) {
        indices[iOffset++] = vOffset + k;
      }
    }

    tempGeo?.dispose();
    vOffset += vCount;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors !== null) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Generates a 64x64 procedural soft rounded-rectangle contact shadow / ambient occlusion decal texture.
 * Uses pure DataTexture so both WebGL2 browsers and headless Node.js unit tests produce identical output.
 */
function createContactShadowAoTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ny = ((y + 0.5) / size) * 2 - 1; // [-1, 1]
    for (let x = 0; x < size; x++) {
      const nx = ((x + 0.5) / size) * 2 - 1; // [-1, 1]
      // Signed distance to a rounded square (half-extent 0.62, corner radius 0.22)
      const qx = Math.abs(nx) - 0.56;
      const qy = Math.abs(ny) - 0.56;
      const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const inDist = Math.min(Math.max(qx, qy), 0);
      const sd = outDist + inDist - 0.16; // <= 0 inside machine base footprint, > 0 outside
      // Soft ambient occlusion falloff from dense core under plinth to 0 at edge
      const t = Math.max(0, Math.min(1, 1 - (sd + 0.08) / 0.36));
      const smooth = t * t * (3 - 2 * t);
      const alpha = Math.round(smooth * 255);
      const off = (y * size + x) * 4;
      data[off] = 255;
      data[off + 1] = 255;
      data[off + 2] = 255;
      data[off + 3] = alpha;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export class CapytorioInstancedMachineBatcher {
  private readonly host: CapytorioInstancedBatchHost;
  private readonly templates = new Map<string, BatchTemplateEntry>();
  private readonly allPools: InstancedPartPool[] = [];
  private readonly staticPools: InstancedPartPool[] = [];
  private readonly dynamicPools: InstancedPartPool[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly mergedVcMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly contactShadowPool: InstancedPartPool;
  private readonly activeKeys = new Set<string>();
  private readonly debugStateByKey = new Map<string, MachineAnimDebugRecord>();
  private readonly tintRgbCache = new Map<string, readonly [number, number, number]>();

  private readonly inserterAnimById = new Map<number, InserterAnimState>();
  private readonly assemblerAnimById = new Map<number, AssemblerAnimState>();
  private readonly drillAnimById = new Map<number, DrillAnimState>();

  private frameCounter = 0;
  private lastFullStaticFrame = -1;
  private skipStaticEmit = false;
  private activeMachineCount = 0;

  constructor(host: CapytorioInstancedBatchHost) {
    this.host = host;

    // Single shared static baked contact shadow / AO decal pool (1 draw call for all batched machines)
    const aoGeo = new THREE.PlaneGeometry(1, 1);
    aoGeo.rotateX(-Math.PI * 0.5);
    const aoTex = createContactShadowAoTexture();
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      color: 0x050912,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.ownedGeometries.push(aoGeo);
    this.ownedTextures.push(aoTex);
    this.ownedMaterials.push(aoMat);
    this.contactShadowPool = this.createPool(
      aoGeo,
      aoMat,
      new THREE.Matrix4(),
      false,
      false,
      false,
      1,
      true
    );
  }

  private resolveTintRgb(
    type: CapytorioMachineType,
    variantItemId?: string
  ): readonly [number, number, number] {
    const cacheKey = variantItemId ?? type;
    let rgb = this.tintRgbCache.get(cacheKey);
    if (!rgb) {
      const hex = variantItemId
        ? resolveCapytorioPlaceableSpec(variantItemId)?.tintHex ??
          CAPYTORIO_MACHINE_SPECS[type].colorHex
        : CAPYTORIO_MACHINE_SPECS[type].colorHex;
      _colorScratch.setHex(hex);
      rgb = [_colorScratch.r, _colorScratch.g, _colorScratch.b];
      this.tintRgbCache.set(cacheKey, rgb);
    }
    return rgb;
  }

  private createPool(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    localMatrix: THREE.Matrix4,
    isAccent: boolean,
    castShadow: boolean,
    receiveShadow: boolean,
    renderOrder: number,
    isStaticPool: boolean = false
  ): InstancedPartPool {
    const matToUse = isAccent ? this.host.materials.instancedAccent : material;
    const mesh = new THREE.InstancedMesh(geometry, matToUse, INITIAL_POOL_CAPACITY);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.renderOrder = renderOrder;
    mesh.userData.ignoreCameraFade = true;
    let colArr: Float32Array | null = null;
    if (isAccent) {
      colArr = new Float32Array(INITIAL_POOL_CAPACITY * 3);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colArr, 3);
    }
    this.host.root.add(mesh);

    const cloned = localMatrix.clone();
    const pool: InstancedPartPool = {
      geometry,
      material: matToUse,
      localMatrix: cloned,
      isIdentity: isMatrixIdentity(cloned),
      isAccent,
      castShadow,
      receiveShadow,
      renderOrder,
      isStaticPool,
      mesh,
      capacity: INITIAL_POOL_CAPACITY,
      matArr: mesh.instanceMatrix.array as Float32Array,
      colArr,
      count: 0,
      matRange: { start: 0, count: 0 },
      colorRange: { start: 0, count: 0 },
    };
    this.allPools.push(pool);
    if (isStaticPool) {
      this.staticPools.push(pool);
    } else {
      this.dynamicPools.push(pool);
    }
    return pool;
  }

  private growPool(pool: InstancedPartPool, needed: number): void {
    const curCap = pool.capacity;
    if (needed <= curCap || curCap >= MAX_BATCH_CAPACITY) return;
    let nextCap = Math.max(INITIAL_POOL_CAPACITY, curCap);
    while (nextCap < needed && nextCap < MAX_BATCH_CAPACITY) {
      nextCap = Math.min(MAX_BATCH_CAPACITY, nextCap * 2);
    }
    const oldMesh = pool.mesh;
    const nextMesh = new THREE.InstancedMesh(pool.geometry, pool.material, nextCap);
    nextMesh.frustumCulled = false;
    nextMesh.castShadow = pool.castShadow;
    nextMesh.receiveShadow = pool.receiveShadow;
    nextMesh.renderOrder = pool.renderOrder;
    nextMesh.userData.ignoreCameraFade = true;
    nextMesh.visible = oldMesh.visible;
    nextMesh.count = pool.count;

    const nextMatArr = nextMesh.instanceMatrix.array as Float32Array;
    if (pool.count > 0) {
      nextMatArr.set(pool.matArr.subarray(0, pool.count * 16));
    }
    let nextColArr: Float32Array | null = null;
    if (pool.isAccent) {
      nextColArr = new Float32Array(nextCap * 3);
      if (pool.count > 0 && pool.colArr) {
        nextColArr.set(pool.colArr.subarray(0, pool.count * 3));
      }
      nextMesh.instanceColor = new THREE.InstancedBufferAttribute(nextColArr, 3);
    }
    this.host.root.remove(oldMesh);
    this.host.root.add(nextMesh);
    oldMesh.dispose();
    pool.mesh = nextMesh;
    pool.capacity = nextCap;
    pool.matArr = nextMatArr;
    pool.colArr = nextColArr;
  }

  private emitPart(
    pool: InstancedPartPool,
    matrix: THREE.Matrix4,
    rgb: readonly [number, number, number]
  ): void {
    const idx = pool.count;
    if (idx >= MAX_BATCH_CAPACITY) return;
    if (idx >= pool.capacity) {
      this.growPool(pool, idx + 1);
    }
    const e = matrix.elements;
    const arr = pool.matArr;
    const off = idx << 4;
    arr[off] = e[0];
    arr[off + 1] = e[1];
    arr[off + 2] = e[2];
    arr[off + 3] = e[3];
    arr[off + 4] = e[4];
    arr[off + 5] = e[5];
    arr[off + 6] = e[6];
    arr[off + 7] = e[7];
    arr[off + 8] = e[8];
    arr[off + 9] = e[9];
    arr[off + 10] = e[10];
    arr[off + 11] = e[11];
    arr[off + 12] = e[12];
    arr[off + 13] = e[13];
    arr[off + 14] = e[14];
    arr[off + 15] = e[15];
    if (pool.colArr !== null) {
      const coff = idx * 3;
      pool.colArr[coff] = rgb[0];
      pool.colArr[coff + 1] = rgb[1];
      pool.colArr[coff + 2] = rgb[2];
    }
    pool.count = idx + 1;
  }

  /**
   * Specialized column-major `B * L` where `B = T(wx, wy, wz) * Ry(rotY) * S(sx, sy, sz)`
   * (zeros in b1,b3,b4,b6,b7,b9,b11; 1 in b15) written directly into `pool.matArr`.
   */
  private emitPartMulBaseY(
    pool: InstancedPartPool,
    baseMatrix: THREE.Matrix4,
    rgb: readonly [number, number, number]
  ): void {
    const idx = pool.count;
    if (idx >= MAX_BATCH_CAPACITY) return;
    if (idx >= pool.capacity) {
      this.growPool(pool, idx + 1);
    }
    const b = baseMatrix.elements;
    const l = pool.localMatrix.elements;
    const b0 = b[0];
    const b2 = b[2];
    const b5 = b[5];
    const b8 = b[8];
    const b10 = b[10];
    const b12 = b[12];
    const b13 = b[13];
    const b14 = b[14];
    const arr = pool.matArr;
    const off = idx << 4;
    const l0 = l[0], l1 = l[1], l2 = l[2];
    const l4 = l[4], l5 = l[5], l6 = l[6];
    const l8 = l[8], l9 = l[9], l10 = l[10];
    const l12 = l[12], l13 = l[13], l14 = l[14];
    arr[off] = b0 * l0 + b8 * l2;
    arr[off + 1] = b5 * l1;
    arr[off + 2] = b2 * l0 + b10 * l2;
    arr[off + 3] = 0;
    arr[off + 4] = b0 * l4 + b8 * l6;
    arr[off + 5] = b5 * l5;
    arr[off + 6] = b2 * l4 + b10 * l6;
    arr[off + 7] = 0;
    arr[off + 8] = b0 * l8 + b8 * l10;
    arr[off + 9] = b5 * l9;
    arr[off + 10] = b2 * l8 + b10 * l10;
    arr[off + 11] = 0;
    arr[off + 12] = b0 * l12 + b8 * l14 + b12;
    arr[off + 13] = b5 * l13 + b13;
    arr[off + 14] = b2 * l12 + b10 * l14 + b14;
    arr[off + 15] = 1;
    if (pool.colArr !== null) {
      const coff = idx * 3;
      pool.colArr[coff] = rgb[0];
      pool.colArr[coff + 1] = rgb[1];
      pool.colArr[coff + 2] = rgb[2];
    }
    pool.count = idx + 1;
  }

  private emitStaticParts(
    parts: readonly InstancedPartPool[],
    baseMatrix: THREE.Matrix4,
    rgb: readonly [number, number, number]
  ): void {
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.isIdentity) {
        this.emitPart(part, baseMatrix, rgb);
      } else if (baseMatrix === _mBase) {
        this.emitPartMulBaseY(part, baseMatrix, rgb);
      } else {
        _mPart.multiplyMatrices(baseMatrix, part.localMatrix);
        this.emitPart(part, _mPart, rgb);
      }
    }
  }

  private getOrBuildTemplate(
    meshKey: string,
    type: CapytorioMachineType,
    variantItemId?: string,
    quality?: CapytorioQualityId
  ): BatchTemplateEntry {
    const cached = this.templates.get(meshKey);
    if (cached) return cached;

    const template = this.host.createTemplate(type, variantItemId, quality);
    template.updateMatrixWorld(true);
    const accentSet = new Set<THREE.Mesh>(
      (template.userData.accentMeshes as THREE.Mesh[] | undefined) ?? []
    );

    const entry = this.buildTemplateEntry(meshKey, type, template, accentSet);
    this.host.disposeTemplate?.(template);
    this.templates.set(meshKey, entry);
    return entry;
  }

  private getOrCreateMergedVertexColorMat(
    sampleMat: THREE.MeshStandardMaterial,
    avgRoughness: number,
    avgMetalness: number
  ): THREE.MeshStandardMaterial {
    const rQ = Math.round(avgRoughness * 20);
    const mQ = Math.round(avgMetalness * 20);
    const bumpUuid = sampleMat.bumpMap ? sampleMat.bumpMap.uuid : 'none';
    const key = `${bumpUuid}|${rQ}|${mQ}`;
    let mat = this.mergedVcMatCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        bumpMap: sampleMat.bumpMap,
        bumpScale: sampleMat.bumpScale,
        roughness: rQ / 20,
        metalness: mQ / 20,
        envMapIntensity: sampleMat.envMapIntensity ?? 0.45,
      });
      this.mergedVcMatCache.set(key, mat);
      this.ownedMaterials.push(mat);
    }
    return mat;
  }

  private buildMergedPoolsFromRawParts(
    rawParts: readonly RawSubMeshPart[],
    isStaticPool: boolean
  ): InstancedPartPool[] {
    if (rawParts.length === 0) return [];
    const buckets = new Map<string, { bakeVertexColors: boolean; items: RawSubMeshPart[] }>();

    for (let i = 0; i < rawParts.length; i++) {
      const part = rawParts[i];
      let bucketKey: string;
      let bakeVertexColors = false;
      if (part.isAccent) {
        bucketKey = `accent|${part.renderOrder}`;
      } else if (isOpaqueVertexColorMergeableMat(part.material)) {
        const bumpUuid = part.material.bumpMap ? part.material.bumpMap.uuid : 'none';
        bucketKey = `vc_std|${part.renderOrder}|${bumpUuid}`;
        bakeVertexColors = true;
      } else {
        bucketKey = `mat|${part.material.uuid}|${part.renderOrder}|${part.castShadow ? 1 : 0}|${part.receiveShadow ? 1 : 0}`;
      }
      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = { bakeVertexColors, items: [] };
        buckets.set(bucketKey, bucket);
      }
      bucket.items.push(part);
    }

    const pools: InstancedPartPool[] = [];
    const identity = new THREE.Matrix4();

    for (const bucket of buckets.values()) {
      const items = bucket.items;
      if (items.length === 1) {
        const p = items[0];
        pools.push(
          this.createPool(
            p.geometry,
            p.material,
            p.localMatrix,
            p.isAccent,
            p.castShadow,
            p.receiveShadow,
            p.renderOrder,
            isStaticPool
          )
        );
        continue;
      }

      const mergedGeo = mergeBakedSubGeometries(items, bucket.bakeVertexColors);
      if (!mergedGeo) {
        for (let i = 0; i < items.length; i++) {
          const p = items[i];
          pools.push(
            this.createPool(
              p.geometry,
              p.material,
              p.localMatrix,
              p.isAccent,
              p.castShadow,
              p.receiveShadow,
              p.renderOrder,
              isStaticPool
            )
          );
        }
        continue;
      }
      this.ownedGeometries.push(mergedGeo);

      let anyCast = false;
      let anyReceive = false;
      let roughSum = 0;
      let metalSum = 0;
      let matWeight = 0;
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        if (p.castShadow) anyCast = true;
        if (p.receiveShadow) anyReceive = true;
        if (bucket.bakeVertexColors) {
          const std = p.material as THREE.MeshStandardMaterial;
          const vCount =
            (p.geometry.attributes.position as THREE.BufferAttribute | undefined)?.count ?? 1;
          roughSum += std.roughness * vCount;
          metalSum += std.metalness * vCount;
          matWeight += vCount;
        }
      }

      const first = items[0];
      const finalMat = bucket.bakeVertexColors
        ? this.getOrCreateMergedVertexColorMat(
            first.material as THREE.MeshStandardMaterial,
            matWeight > 0 ? roughSum / matWeight : 0.6,
            matWeight > 0 ? metalSum / matWeight : 0.4
          )
        : first.material;

      pools.push(
        this.createPool(
          mergedGeo,
          finalMat,
          identity,
          first.isAccent,
          anyCast,
          anyReceive,
          first.renderOrder,
          isStaticPool
        )
      );
    }

    return pools;
  }

  private collectDirectMeshPools(
    node: THREE.Object3D,
    accentSet: Set<THREE.Mesh>,
    exclude: Set<THREE.Object3D>,
    isStaticPool: boolean = false
  ): InstancedPartPool[] | null {
    const rawParts: RawSubMeshPart[] = [];
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      if (exclude.has(child)) continue;
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.updateMatrix();
        if (Array.isArray(m.material) || m.matrix.determinant() <= 0) {
          return null;
        }
        rawParts.push({
          geometry: m.geometry,
          material: m.material,
          localMatrix: m.matrix.clone(),
          isAccent: accentSet.has(m),
          castShadow: m.castShadow,
          receiveShadow: m.receiveShadow,
          renderOrder: m.renderOrder,
        });
      }
    }
    return this.buildMergedPoolsFromRawParts(rawParts, isStaticPool);
  }

  private collectSubtreeMeshPools(
    root: THREE.Object3D,
    accentSet: Set<THREE.Mesh>,
    exclude: Set<THREE.Object3D>
  ): InstancedPartPool[] | null {
    root.updateMatrixWorld(true);
    const invRoot = _mLocal.copy(root.matrixWorld).invert();
    const rawParts: RawSubMeshPart[] = [];
    let valid = true;

    const walk = (node: THREE.Object3D): void => {
      if (!valid || exclude.has(node)) return;
      if ((node as THREE.Mesh).isMesh) {
        const m = node as THREE.Mesh;
        if (Array.isArray(m.material)) {
          valid = false;
          return;
        }
        _mPart.multiplyMatrices(invRoot, m.matrixWorld);
        if (_mPart.determinant() <= 0) {
          valid = false;
          return;
        }
        rawParts.push({
          geometry: m.geometry,
          material: m.material,
          localMatrix: _mPart.clone(),
          isAccent: accentSet.has(m),
          castShadow: m.castShadow,
          receiveShadow: m.receiveShadow,
          renderOrder: m.renderOrder,
        });
      }
      for (let i = 0; i < node.children.length; i++) {
        walk(node.children[i]);
      }
    };

    for (let i = 0; i < root.children.length; i++) {
      walk(root.children[i]);
    }
    if (!valid) {
      return null;
    }
    return this.buildMergedPoolsFromRawParts(rawParts, true);
  }

  private disposeSinglePool(pool: InstancedPartPool): void {
    this.host.root.remove(pool.mesh);
    pool.mesh.dispose();
    const idx = this.allPools.indexOf(pool);
    if (idx >= 0) this.allPools.splice(idx, 1);
    const list = pool.isStaticPool ? this.staticPools : this.dynamicPools;
    const sIdx = list.indexOf(pool);
    if (sIdx >= 0) list.splice(sIdx, 1);
  }

  private buildTemplateEntry(
    meshKey: string,
    type: CapytorioMachineType,
    template: THREE.Group,
    accentSet: Set<THREE.Mesh>
  ): BatchTemplateEntry {
    const ud = template.userData;

    // 1. Inserters (all tiers share the articulated 2-bone IK rig)
    if (
      type === 'inserter' &&
      ud.turret &&
      ud.shoulderPivot &&
      ud.elbowPivot &&
      ud.wristPivot &&
      ud.jawL &&
      ud.jawR
    ) {
      const turret = ud.turret as THREE.Object3D;
      const shoulderPivot = ud.shoulderPivot as THREE.Object3D;
      const elbowPivot = ud.elbowPivot as THREE.Object3D;
      const wristPivot = ud.wristPivot as THREE.Object3D;
      const jawL = ud.jawL as THREE.Mesh;
      const jawR = ud.jawR as THREE.Mesh;
      const heldMount = ud.heldMount as THREE.Object3D | undefined;

      const baseExcl = new Set<THREE.Object3D>([turret]);
      const turretExcl = new Set<THREE.Object3D>([shoulderPivot]);
      const shoulderExcl = new Set<THREE.Object3D>([elbowPivot]);
      const elbowExcl = new Set<THREE.Object3D>([wristPivot]);
      const wristExcl = new Set<THREE.Object3D>([jawL, jawR]);
      if (heldMount) wristExcl.add(heldMount);

      const baseParts = this.collectDirectMeshPools(template, accentSet, baseExcl, true);
      const turretParts = this.collectDirectMeshPools(turret, accentSet, turretExcl);
      const shoulderParts = this.collectDirectMeshPools(shoulderPivot, accentSet, shoulderExcl);
      const elbowParts = this.collectDirectMeshPools(elbowPivot, accentSet, elbowExcl);
      const wristParts = this.collectDirectMeshPools(wristPivot, accentSet, wristExcl);

      if (
        baseParts &&
        turretParts &&
        shoulderParts &&
        elbowParts &&
        wristParts &&
        !Array.isArray(jawL.material)
      ) {
        const jawRGeo = createMirroredXGeometry(jawL.geometry);
        this.ownedGeometries.push(jawRGeo);
        const identity = new THREE.Matrix4();
        const jawLPart = this.createPool(
          jawL.geometry,
          jawL.material,
          identity,
          false,
          jawL.castShadow,
          jawL.receiveShadow,
          jawL.renderOrder
        );
        const jawRPart = this.createPool(
          jawRGeo,
          jawL.material,
          identity,
          false,
          jawR.castShadow,
          jawR.receiveShadow,
          jawR.renderOrder
        );

        return {
          mode: 'inserter',
          baseParts,
          turretParts,
          shoulderParts,
          elbowParts,
          wristParts,
          jawLPart,
          jawRPart,
          turretOffsetY: turret.position.y,
          shoulderOffsetY: shoulderPivot.position.y,
          elbowOffsetY: elbowPivot.position.y,
          wristOffsetZ: wristPivot.position.z,
          jawOffsetY: jawL.position.y,
          heldOffsetY: heldMount ? heldMount.position.y : -0.28,
        };
      }
      return { mode: 'fallback' };
    }

    // 2. Core Assemblers (assembling_machine_1/2/3 in Classic or Bio theme)
    if (
      type === 'assembler' &&
      (meshKey === 'assembler' ||
        meshKey === 'assembling_machine_1' ||
        meshKey === 'assembling_machine_2' ||
        meshKey === 'assembling_machine_3') &&
      ud.gearA &&
      ud.gearB &&
      ud.pressHead &&
      ud.statusLamp
    ) {
      const gearA = ud.gearA as THREE.Mesh;
      const gearB = ud.gearB as THREE.Mesh;
      const pressHead = ud.pressHead as THREE.Mesh;
      const statusLamp = ud.statusLamp as THREE.Mesh;
      const excl = new Set<THREE.Object3D>([gearA, gearB, pressHead, statusLamp]);
      const staticParts = this.collectSubtreeMeshPools(template, accentSet, excl);
      if (
        staticParts &&
        !Array.isArray(gearA.material) &&
        !Array.isArray(gearB.material) &&
        !Array.isArray(pressHead.material)
      ) {
        const identity = new THREE.Matrix4();
        return {
          mode: 'assembler',
          staticParts,
          gearAPool: this.createPool(
            gearA.geometry,
            gearA.material,
            identity,
            false,
            gearA.castShadow,
            gearA.receiveShadow,
            gearA.renderOrder
          ),
          gearALocalPos: gearA.position.clone(),
          gearBPool: this.createPool(
            gearB.geometry,
            gearB.material,
            identity,
            false,
            gearB.castShadow,
            gearB.receiveShadow,
            gearB.renderOrder
          ),
          gearBLocalPos: gearB.position.clone(),
          pressPool: this.createPool(
            pressHead.geometry,
            pressHead.material,
            identity,
            false,
            pressHead.castShadow,
            pressHead.receiveShadow,
            pressHead.renderOrder
          ),
          pressLocalPos: pressHead.position.clone(),
          lampOnPool: this.createPool(
            statusLamp.geometry,
            this.host.materials.statusLampOn,
            identity,
            false,
            false,
            false,
            statusLamp.renderOrder
          ),
          lampIdlePool: this.createPool(
            statusLamp.geometry,
            this.host.materials.statusLampIdle,
            identity,
            false,
            false,
            false,
            statusLamp.renderOrder
          ),
          lampLocalPos: statusLamp.position.clone(),
        };
      }
      return { mode: 'fallback' };
    }

    // 3. Electric & Big Mining Drills (meshKey === 'drill' | 'big_mining_drill')
    if (
      type === 'drill' &&
      (meshKey === 'drill' || meshKey === 'big_mining_drill') &&
      ud.spinPart &&
      ud.statusLamp
    ) {
      const augerGroup = ud.spinPart as THREE.Object3D;
      const statusLamp = ud.statusLamp as THREE.Mesh;
      const augerMeshes: THREE.Mesh[] = [];
      augerGroup.traverse((n) => {
        if ((n as THREE.Mesh).isMesh && !Array.isArray((n as THREE.Mesh).material)) {
          augerMeshes.push(n as THREE.Mesh);
        }
      });
      if (augerMeshes.length > 0) {
        const excl = new Set<THREE.Object3D>([augerGroup, statusLamp]);
        const staticParts = this.collectSubtreeMeshPools(template, accentSet, excl);
        if (staticParts) {
          augerGroup.updateMatrixWorld(true);
          const invAuger = new THREE.Matrix4().copy(augerGroup.matrixWorld).invert();
          const augerPools: InstancedPartPool[] = [];
          for (const am of augerMeshes) {
            const localMat = new THREE.Matrix4().multiplyMatrices(invAuger, am.matrixWorld);
            augerPools.push(
              this.createPool(
                am.geometry,
                am.material as THREE.Material,
                localMat,
                false,
                am.castShadow,
                am.receiveShadow,
                am.renderOrder,
                false
              )
            );
          }
          const identity = new THREE.Matrix4();
          return {
            mode: 'drill',
            staticParts,
            augerPool: augerPools[0],
            augerPools,
            augerLocalPos: new THREE.Vector3(
              augerGroup.position.x,
              (ud.spinBaseY as number | undefined) ?? augerGroup.position.y,
              augerGroup.position.z
            ),
            lampOnPool: this.createPool(
              statusLamp.geometry,
              this.host.materials.statusLampOn,
              identity,
              false,
              false,
              false,
              statusLamp.renderOrder
            ),
            lampIdlePool: this.createPool(
              statusLamp.geometry,
              this.host.materials.statusLampIdle,
              identity,
              false,
              false,
              false,
              statusLamp.renderOrder
            ),
            lampLocalPos: statusLamp.position.clone(),
          };
        }
      }
      return { mode: 'fallback' };
    }

    // 4. Furnaces (stone_furnace, steel_furnace, electric_furnace, default furnace)
    if (type === 'furnace' && ud.hearthMesh) {
      const hearth = ud.hearthMesh as THREE.Mesh;
      const excl = new Set<THREE.Object3D>([hearth]);
      const staticParts = this.collectSubtreeMeshPools(template, accentSet, excl);
      if (staticParts) {
        hearth.updateMatrixWorld(true);
        const hearthLocal = new THREE.Matrix4()
          .copy(template.matrixWorld)
          .invert()
          .multiply(hearth.matrixWorld);
        return {
          mode: 'furnace',
          staticParts,
          hearthActivePool: this.createPool(
            hearth.geometry,
            this.host.materials.furnaceHearthActive,
            hearthLocal,
            false,
            hearth.castShadow,
            hearth.receiveShadow,
            hearth.renderOrder
          ),
          hearthIdlePool: this.createPool(
            hearth.geometry,
            this.host.materials.furnaceHearthIdle,
            hearthLocal,
            false,
            hearth.castShadow,
            hearth.receiveShadow,
            hearth.renderOrder
          ),
        };
      }
      return { mode: 'fallback' };
    }

    // 5. Splitters (splitter, fast_splitter, express_splitter)
    if (
      type === 'splitter' &&
      meshKey === 'splitter' &&
      ud.splitRotorL &&
      ud.splitRotorR &&
      Array.isArray(ud.beltDeckMeshes) &&
      (ud.beltDeckMeshes as THREE.Mesh[]).length === 1
    ) {
      const rotorL = ud.splitRotorL as THREE.Mesh;
      const rotorR = ud.splitRotorR as THREE.Mesh;
      const deckMesh = (ud.beltDeckMeshes as THREE.Mesh[])[0];
      const excl = new Set<THREE.Object3D>([rotorL, rotorR, deckMesh]);
      const staticParts = this.collectSubtreeMeshPools(template, accentSet, excl);
      if (staticParts && !Array.isArray(rotorL.material)) {
        const identity = new THREE.Matrix4();
        deckMesh.updateMatrix();
        const beltDeckPools: InstancedPartPool[] = [];
        const deckMats = this.host.materials.beltDeckMats;
        for (let ti = 0; ti < Math.max(1, deckMats.length); ti++) {
          const mat = deckMats[ti] ?? (deckMesh.material as THREE.Material);
          beltDeckPools.push(
            this.createPool(
              deckMesh.geometry,
              mat,
              deckMesh.matrix,
              false,
              deckMesh.castShadow,
              deckMesh.receiveShadow,
              deckMesh.renderOrder,
              true
            )
          );
        }
        return {
          mode: 'splitter',
          staticParts,
          beltDeckPools,
          rotorPool: this.createPool(
            rotorL.geometry,
            rotorL.material,
            identity,
            false,
            rotorL.castShadow,
            rotorL.receiveShadow,
            rotorL.renderOrder
          ),
          rotorLLocalPos: rotorL.position.clone(),
          rotorRLocalPos: rotorR.position.clone(),
        };
      }
      return { mode: 'fallback' };
    }

    // 6. Underground Belts / Tunnels (input & output roles, preserving depth-punch renderOrder -4/-3)
    if (
      type === 'tunnel' &&
      meshKey === 'tunnel' &&
      ud.tunnelInputRoot &&
      ud.tunnelOutputRoot &&
      Array.isArray(ud.beltDeckMeshes)
    ) {
      const inputRoot = ud.tunnelInputRoot as THREE.Group;
      const outputRoot = ud.tunnelOutputRoot as THREE.Group;
      const deckSet = new Set<THREE.Mesh>(ud.beltDeckMeshes as THREE.Mesh[]);

      const extractRole = (roleRoot: THREE.Group): TunnelRoleParts | null => {
        const staticParts = this.collectSubtreeMeshPools(roleRoot, accentSet, deckSet);
        if (!staticParts) return null;
        const deckMeshesInRole: THREE.Mesh[] = [];
        roleRoot.traverse((n) => {
          if ((n as THREE.Mesh).isMesh && deckSet.has(n as THREE.Mesh)) {
            deckMeshesInRole.push(n as THREE.Mesh);
          }
        });
        const deckMats = this.host.materials.beltDeckMats;
        const tierCount = Math.max(1, deckMats.length);
        const deckPartsByTier: InstancedPartPool[][] = [];
        for (let ti = 0; ti < tierCount; ti++) {
          const tierPools: InstancedPartPool[] = [];
          for (let di = 0; di < deckMeshesInRole.length; di++) {
            const dm = deckMeshesInRole[di];
            dm.updateMatrix();
            const mat = deckMats[ti] ?? (dm.material as THREE.Material);
            tierPools.push(
              this.createPool(
                dm.geometry,
                mat,
                dm.matrix,
                false,
                dm.castShadow,
                dm.receiveShadow,
                dm.renderOrder,
                true
              )
            );
          }
          deckPartsByTier.push(tierPools);
        }
        return { staticParts, deckPartsByTier };
      };

      // Temporarily ensure both role roots have valid world matrices for extraction
      inputRoot.visible = true;
      outputRoot.visible = true;
      template.updateMatrixWorld(true);
      const input = extractRole(inputRoot);
      const output = extractRole(outputRoot);
      if (input && output) {
        return { mode: 'tunnel', input, output };
      }
      return { mode: 'fallback' };
    }

    // 6b. GPU-Instanced Sun-Tracking Heliotrope Sunflowers (`solarTiltHeads`)
    const solarTiltHeads = ud.solarTiltHeads as THREE.Object3D[] | undefined;
    if (Array.isArray(solarTiltHeads) && solarTiltHeads.length > 0) {
      let hasHeadMesh = false;
      for (let hi = 0; hi < solarTiltHeads.length && !hasHeadMesh; hi++) {
        const head = solarTiltHeads[hi];
        for (let ci = 0; ci < head.children.length; ci++) {
          const child = head.children[ci];
          if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
            hasHeadMesh = true;
            break;
          }
        }
      }
      if (!hasHeadMesh) {
        return { mode: 'fallback' };
      }
      template.updateMatrixWorld(true);
      const excludeHeads = new Set<THREE.Object3D>();
      for (let hi = 0; hi < solarTiltHeads.length; hi++) {
        solarTiltHeads[hi].traverse((n) => excludeHeads.add(n));
      }
      const staticParts = this.collectSubtreeMeshPools(template, accentSet, excludeHeads);
      if (!staticParts) {
        return { mode: 'fallback' };
      }
      const heads: SolarHeadEntry[] = [];
      for (let hi = 0; hi < solarTiltHeads.length; hi++) {
        const head = solarTiltHeads[hi];
        const parentMat = (head.parent ?? template).matrixWorld.clone();
        const pos = head.position.clone();
        const parts: InstancedPartPool[] = [];
        for (let ci = 0; ci < head.children.length; ci++) {
          const child = head.children[ci];
          if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue;
          child.updateMatrix();
          parts.push(
            this.createPool(
              child.geometry,
              child.material as THREE.Material,
              child.matrix,
              accentSet.has(child),
              child.castShadow,
              child.receiveShadow,
              child.renderOrder,
              false
            )
          );
        }
        if (parts.length > 0) {
          heads.push({ parentMatrix: parentMat, pos, parts });
        }
      }
      if (heads.length > 0) {
        return { mode: 'solar', staticParts, heads };
      }
      for (let i = 0; i < staticParts.length; i++) {
        this.disposeSinglePool(staticParts[i]);
      }
      return { mode: 'fallback' };
    }

    // 6c. Swaying Pennant / Flag Buildings (e.g. Bio splitters with `spinSway` + mast-centered child pivots)
    if (ud.spinSway && ud.spinPart) {
      const swayRoot = ud.spinPart as THREE.Object3D;
      const excl = new Set<THREE.Object3D>();
      swayRoot.traverse((n) => excl.add(n));
      const staticParts = this.collectSubtreeMeshPools(template, accentSet, excl);
      if (!staticParts) return { mode: 'fallback' };
      const pivots: SwayPivotEntry[] = [];
      for (let ci = 0; ci < swayRoot.children.length; ci++) {
        const pivot = swayRoot.children[ci];
        const parts: InstancedPartPool[] = [];
        for (let k = 0; k < pivot.children.length; k++) {
          const child = pivot.children[k];
          if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue;
          child.updateMatrix();
          parts.push(
            this.createPool(
              child.geometry,
              child.material as THREE.Material,
              child.matrix,
              accentSet.has(child),
              child.castShadow,
              child.receiveShadow,
              child.renderOrder
            )
          );
        }
        if (parts.length > 0) {
          pivots.push({
            pos: new THREE.Vector3(
              swayRoot.position.x + pivot.position.x,
              swayRoot.position.y + pivot.position.y,
              swayRoot.position.z + pivot.position.z
            ),
            parts,
          });
        }
      }
      if (pivots.length > 0) {
        return { mode: 'sway', staticParts, pivots };
      }
      for (let i = 0; i < staticParts.length; i++) {
        this.disposeSinglePool(staticParts[i]);
      }
      return { mode: 'fallback' };
    }

    // 7. Auto-detected 100% Static Buildings (poles, substations, chests, walls, solar, accumulators, etc.)
    for (let i = 0; i < DYNAMIC_USERDATA_KEYS.length; i++) {
      if (ud[DYNAMIC_USERDATA_KEYS[i]] !== undefined) {
        return { mode: 'fallback' };
      }
    }
    const staticParts = this.collectSubtreeMeshPools(template, accentSet, new Set());
    if (!staticParts || staticParts.length === 0) {
      return { mode: 'fallback' };
    }
    return { mode: 'static', parts: staticParts };
  }

  private getDebugRecord(
    key: string,
    mode: BatchMode,
    meshKey: string
  ): MachineAnimDebugRecord {
    let rec = this.debugStateByKey.get(key);
    if (!rec) {
      rec = { mode, meshKey, seenFrame: this.frameCounter };
      this.debugStateByKey.set(key, rec);
    } else {
      rec.mode = mode;
      rec.meshKey = meshKey;
      rec.seenFrame = this.frameCounter;
    }
    return rec;
  }

  public beginFrame(skipStaticEmit: boolean = false): void {
    this.frameCounter++;
    this.skipStaticEmit = skipStaticEmit && this.lastFullStaticFrame >= 0;
    if (!this.skipStaticEmit) {
      this.lastFullStaticFrame = this.frameCounter;
      this.activeMachineCount = 0;
      this.activeKeys.clear();
      for (let i = 0; i < this.allPools.length; i++) {
        this.allPools[i].count = 0;
      }
    } else {
      for (let i = 0; i < this.dynamicPools.length; i++) {
        this.dynamicPools[i].count = 0;
      }
    }
  }

  /**
   * Emits a soft radial ground contact-shadow / AO decal for a non-batched composite
   * machine (megastructures, fluid refineries, animated turrets, etc.) on static-emit frames.
   */
  public emitExternalContactShadow(
    wx: number,
    groundY: number,
    wz: number,
    fpW: number,
    fpH: number
  ): void {
    if (this.skipStaticEmit) return;
    if (!Number.isFinite(wx) || !Number.isFinite(groundY) || !Number.isFinite(wz)) return;
    const w = Math.max(1, Number.isFinite(fpW) ? fpW : 1);
    const h = Math.max(1, Number.isFinite(fpH) ? fpH : 1);
    setLocalTS3(
      wx,
      groundY + 0.025,
      wz,
      w * CAPYTORIO_TILE_SIZE * 1.12,
      1,
      h * CAPYTORIO_TILE_SIZE * 1.12,
      _mLocal
    );
    this.emitPart(this.contactShadowPool, _mLocal, _WHITE_RGB);
  }

  public getContactShadowCountForTest(): number {
    return this.contactShadowPool.count;
  }

  /**
   * Attempts to render `m` via GPU instancing. Returns `true` if handled (caller skips
   * `activeMachineGroups`), or `false` if this machine should fall back to `activeMachineGroups`.
   */
  public pushMachine(
    key: string,
    meshKey: string,
    m: CapytorioMachine,
    engine: CapytorioFactoryEngine,
    wx: number,
    groundY: number,
    wz: number,
    rotY: number,
    sx: number,
    sy: number,
    sz: number,
    dt: number,
    timeSec: number,
    lastBeltScrollPhase: number,
    fpW?: number,
    fpH?: number
  ): boolean {
    // Negative-scale flipped buildings (e.g. mirrored fluid refineries) stay on THREE.Group so
    // WebGL flips frontFace cleanly per mesh instead of inverting winding in an InstancedMesh.
    if (sx <= 0 || sy <= 0 || sz <= 0) {
      return false;
    }

    const entry = this.getOrBuildTemplate(meshKey, m.type, m.variantItemId, m.quality);
    if (entry.mode === 'fallback') {
      return false;
    }

    if (this.skipStaticEmit) {
      if (entry.mode === 'static' || entry.mode === 'tunnel') {
        return true;
      }
    } else {
      this.activeKeys.add(key);
      this.activeMachineCount++;
      let wTiles = fpW;
      let hTiles = fpH;
      if (wTiles === undefined || hTiles === undefined) {
        const fp = engine.getMachineFootprint(m);
        wTiles = fp.width;
        hTiles = fp.height;
      }
      setLocalTS3(
        wx,
        groundY + 0.025,
        wz,
        wTiles * CAPYTORIO_TILE_SIZE * 1.12,
        1,
        hTiles * CAPYTORIO_TILE_SIZE * 1.12,
        _mLocal
      );
      this.emitPart(this.contactShadowPool, _mLocal, _WHITE_RGB);
    }

    const rgb = this.resolveTintRgb(m.type, m.variantItemId);
    const safeTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
    setBaseTRS_Y(wx, groundY, wz, rotY, sx, sy, sz, _mBase);

    if (entry.mode === 'static') {
      this.emitStaticParts(entry.parts, _mBase, rgb);
      this.getDebugRecord(key, 'static', meshKey);
      return true;
    }

    if (entry.mode === 'solar') {
      if (!this.skipStaticEmit) {
        this.emitStaticParts(entry.staticParts, _mBase, rgb);
      }
      const rawSun = engine.solarOutput01;
      const sun01 =
        typeof rawSun === 'number' && Number.isFinite(rawSun)
          ? Math.max(0, Math.min(1, rawSun))
          : 1;
      const baseTiltX = 0.68 - sun01 * 0.53;
      const heads = entry.heads;
      for (let hi = 0; hi < heads.length; hi++) {
        const head = heads[hi];
        _mWorld.multiplyMatrices(_mBase, head.parentMatrix);
        _solarEuler.set(
          baseTiltX + Math.sin(safeTimeSec * 1.35 + m.id + hi * 0.9) * 0.045,
          hi * 0.4 + Math.sin(safeTimeSec * 0.75 + m.id * 0.5 + hi) * 0.08,
          0,
          'YXZ'
        );
        _solarQuat.setFromEuler(_solarEuler);
        _mLocal.compose(head.pos, _solarQuat, _solarScale);
        _mTurret.multiplyMatrices(_mWorld, _mLocal);
        const parts = head.parts;
        for (let pi = 0; pi < parts.length; pi++) {
          const p = parts[pi];
          _mPart.multiplyMatrices(_mTurret, p.localMatrix);
          this.emitPart(p, _mPart, rgb);
        }
      }
      const rec = this.getDebugRecord(key, 'solar', meshKey);
      rec.solarTiltX = baseTiltX;
      return true;
    }

    if (entry.mode === 'sway') {
      if (!this.skipStaticEmit) {
        this.emitStaticParts(entry.staticParts, _mBase, rgb);
      }
      const pivots = entry.pivots;
      for (let pi = 0; pi < pivots.length; pi++) {
        const pv = pivots[pi];
        const swayYaw = Math.sin(safeTimeSec * 3.4 + m.id * 1.13 + pi * 0.85) * 0.28;
        setBaseTRS_Y(pv.pos.x, pv.pos.y, pv.pos.z, swayYaw, 1, 1, 1, _mLocal);
        _mTurret.multiplyMatrices(_mBase, _mLocal);
        const parts = pv.parts;
        for (let k = 0; k < parts.length; k++) {
          const p = parts[k];
          _mPart.multiplyMatrices(_mTurret, p.localMatrix);
          this.emitPart(p, _mPart, rgb);
        }
      }
      this.getDebugRecord(key, 'sway', meshKey);
      return true;
    }

    if (entry.mode === 'inserter') {
      this.pushInserter(key, meshKey, entry, m, engine, _mBase, rgb);
      return true;
    }

    if (entry.mode === 'assembler') {
      this.pushAssembler(key, meshKey, entry, m, engine, _mBase, rgb, dt);
      return true;
    }

    if (entry.mode === 'drill') {
      this.pushDrill(key, meshKey, entry, m, engine, _mBase, rgb, dt, safeTimeSec);
      return true;
    }

    if (entry.mode === 'furnace') {
      if (!this.skipStaticEmit) {
        this.emitStaticParts(entry.staticParts, _mBase, rgb);
      }
      const active = m.craftProgress > 0.01;
      const hearthPool = active ? entry.hearthActivePool : entry.hearthIdlePool;
      if (hearthPool.isIdentity) {
        this.emitPart(hearthPool, _mBase, rgb);
      } else {
        this.emitPartMulBaseY(hearthPool, _mBase, rgb);
      }
      const rec = this.getDebugRecord(key, 'furnace', meshKey);
      rec.hearthActive = active;
      return true;
    }

    if (entry.mode === 'splitter') {
      if (!this.skipStaticEmit) {
        this.emitStaticParts(entry.staticParts, _mBase, rgb);
        const tierMult = m.tierMult ?? 1.0;
        const tierIdx = tierMult >= 3.8 ? 3 : tierMult >= 2.8 ? 2 : tierMult >= 1.8 ? 1 : 0;
        const deckPool =
          entry.beltDeckPools[tierIdx] ?? entry.beltDeckPools[0];
        if (deckPool) {
          if (deckPool.isIdentity) {
            this.emitPart(deckPool, _mBase, rgb);
          } else {
            this.emitPartMulBaseY(deckPool, _mBase, rgb);
          }
        }
      }
      const splitSpin = lastBeltScrollPhase * Math.PI * 2;
      setBaseTRS_Y(
        entry.rotorLLocalPos.x,
        entry.rotorLLocalPos.y,
        entry.rotorLLocalPos.z,
        splitSpin,
        1,
        1,
        1,
        _mLocal
      );
      _mPart.multiplyMatrices(_mBase, _mLocal);
      this.emitPart(entry.rotorPool, _mPart, rgb);

      setBaseTRS_Y(
        entry.rotorRLocalPos.x,
        entry.rotorRLocalPos.y,
        entry.rotorRLocalPos.z,
        -splitSpin,
        1,
        1,
        1,
        _mLocal
      );
      _mPart.multiplyMatrices(_mBase, _mLocal);
      this.emitPart(entry.rotorPool, _mPart, rgb);

      const rec = this.getDebugRecord(key, 'splitter', meshKey);
      rec.splitSpin = splitSpin;
      return true;
    }

    // entry.mode === 'tunnel'
    const role = engine.getTunnelRole(m);
    const roleParts = role === 'output' ? entry.output : entry.input;
    this.emitStaticParts(roleParts.staticParts, _mBase, rgb);
    const tierMult = m.tierMult ?? 1.0;
    const tierIdx = tierMult >= 3.8 ? 3 : tierMult >= 2.8 ? 2 : tierMult >= 1.8 ? 1 : 0;
    const deckTierPools =
      roleParts.deckPartsByTier[tierIdx] ?? roleParts.deckPartsByTier[0];
    if (deckTierPools) {
      this.emitStaticParts(deckTierPools, _mBase, rgb);
    }
    const rec = this.getDebugRecord(key, 'tunnel', meshKey);
    rec.tunnelRole = role;
    return true;
  }

  private pushInserter(
    key: string,
    meshKey: string,
    entry: InserterTemplateEntry,
    m: CapytorioMachine,
    engine: CapytorioFactoryEngine,
    baseMatrix: THREE.Matrix4,
    rgb: readonly [number, number, number]
  ): void {
    if (!this.skipStaticEmit) {
      this.emitStaticParts(entry.baseParts, baseMatrix, rgb);
    }

    const reachTiles = getCapytorioInserterReach(m.variantItemId);
    const reachScale = reachTiles === 2 ? LONG_INSERTER_REACH_SCALE : 1.0;
    const playfulHeroPose =
      engine.heroPlayfulInserterPose.active &&
      engine.heroPlayfulInserterPose.inserterId === m.id
        ? engine.heroPlayfulInserterPose
        : null;

    const phase =
      m.inserterPhase ??
      (m.holdingItem ? 'carrying' : m.armSwing > 0.01 ? 'returning' : 'idle_pickup');
    const defaultDist = reachTiles * CAPYTORIO_TILE_SIZE - 0.15;
    const idleDist = 1.45 * reachScale;
    const px = m.pickupLocalX ?? 0;
    const pz = m.pickupLocalZ ?? defaultDist;
    const dx = m.dropLocalX ?? 0;
    const dz = m.dropLocalZ ?? -defaultDist;
    const curArmSwing = m.armSwing ?? 0;
    const curArmExtend = m.armExtend ?? 0;

    let st = this.inserterAnimById.get(m.id);
    if (!st) {
      st = {
        lastPlayful: false,
        lastPhase: '',
        lastSwing: Number.NaN,
        lastExtend: Number.NaN,
        lastReach: Number.NaN,
        lastPx: Number.NaN,
        lastPz: Number.NaN,
        lastDx: Number.NaN,
        lastDz: Number.NaN,
        turretYaw: 0,
        sRotX: 0,
        eRotX: 0,
        wRotX: 0,
        jawOffset: 0.165,
        jawRotZ: -0.12,
        jawClamped: false,
        seenFrame: this.frameCounter,
      };
      this.inserterAnimById.set(m.id, st);
    }
    st.seenFrame = this.frameCounter;

    const ikUnchanged =
      !playfulHeroPose &&
      !st.lastPlayful &&
      st.lastPhase === phase &&
      st.lastSwing === curArmSwing &&
      st.lastExtend === curArmExtend &&
      st.lastReach === reachScale &&
      st.lastPx === px &&
      st.lastPz === pz &&
      st.lastDx === dx &&
      st.lastDz === dz;

    if (!ikUnchanged) {
      st.lastPlayful = Boolean(playfulHeroPose);
      st.lastPhase = phase;
      st.lastSwing = curArmSwing;
      st.lastExtend = curArmExtend;
      st.lastReach = reachScale;
      st.lastPx = px;
      st.lastPz = pz;
      st.lastDx = dx;
      st.lastDz = dz;

      let tgtX = 0;
      let tgtZ = idleDist;
      let yWrist = 0.96 + (reachScale - 1.0) * 0.45;

      if (playfulHeroPose) {
        tgtX = playfulHeroPose.armLocalX;
        yWrist = playfulHeroPose.armLocalY;
        tgtZ = playfulHeroPose.armLocalZ;
      } else if (phase === 'idle_pickup') {
        const relax = 1.0 - curArmExtend;
        tgtX = px * (1 - relax);
        tgtZ = idleDist + (pz - idleDist) * (1 - relax);
        yWrist = 0.96 + (reachScale - 1.0) * 0.45 - (1 - relax) * 0.54;
      } else if (phase === 'reaching') {
        const eRaw = curArmExtend;
        const e = eRaw * eRaw * (3 - 2 * eRaw);
        tgtX = px * e;
        tgtZ = idleDist + (pz - idleDist) * e;
        yWrist =
          0.96 +
          (reachScale - 1.0) * 0.45 +
          (0.4 - (0.96 + (reachScale - 1.0) * 0.45)) * e;
      } else if (phase === 'carrying') {
        const s = curArmSwing < 0 ? 0 : curArmSwing > 1 ? 1 : curArmSwing;
        const aStart = Math.atan2(-px, -pz);
        const aEnd = Math.atan2(-dx, -dz);
        let da = aEnd - aStart;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const rStart = Math.hypot(px, pz);
        const rEnd = Math.hypot(dx, dz);
        const curAng = aStart + da * s;
        const curRad = rStart + (rEnd - rStart) * s;
        tgtX = -Math.sin(curAng) * curRad;
        tgtZ = -Math.cos(curAng) * curRad;
        yWrist = 0.4 + Math.sin(s * Math.PI) * (0.72 * reachScale);
      } else {
        const s = curArmSwing < 0 ? 0 : curArmSwing > 1 ? 1 : curArmSwing;
        const aStart = Math.atan2(0, -idleDist);
        const aEnd = Math.atan2(-dx, -dz);
        let da = aEnd - aStart;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const rStart = idleDist;
        const rEnd = Math.hypot(dx, dz);
        const curAng = aStart + da * s;
        const curRad = rStart + (rEnd - rStart) * s;
        tgtX = -Math.sin(curAng) * curRad;
        tgtZ = -Math.cos(curAng) * curRad;
        yWrist = 0.4 + Math.sin(s * Math.PI) * (0.48 * reachScale) + (1 - s) * 0.56;
      }

      st.turretYaw = Math.atan2(-tgtX, -tgtZ);

      const shoulderWorldY = 0.38 + 0.22 * reachScale;
      const rTarget = Math.max(0.45, Math.min(3.26, Math.hypot(tgtX, tgtZ) / reachScale));
      const dy = (yWrist - shoulderWorldY) / reachScale;
      const dist = Math.min(3.28, Math.max(0.35, Math.hypot(rTarget, dy)));
      const l1 = INSERTER_UPPER_ARM_LEN;
      const l2 = INSERTER_FOREARM_LEN;
      const alpha = Math.atan2(dy, rTarget);
      const cosBeta = Math.max(
        -0.98,
        Math.min(0.98, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))
      );
      const beta = Math.acos(cosBeta);
      const phi1 = alpha + beta;

      const sRotX = phi1 - Math.PI * 0.5;
      const endR = l1 * Math.cos(phi1);
      const endY = l1 * Math.sin(phi1);
      const phi2 = Math.atan2(dy - endY, rTarget - endR);

      st.sRotX = sRotX;
      st.eRotX = phi2 - sRotX;
      st.wRotX = -phi2;
    }

    const clampingHero = Boolean(playfulHeroPose?.jawClamped);
    const clamped = clampingHero || m.holdingItem !== null;
    st.jawOffset = clampingHero ? 0.145 : clamped ? 0.115 : 0.165;
    st.jawRotZ = clamped ? 0.18 : -0.12;
    st.jawClamped = clamped;

    // Turret matrix: base * T(0, turretOffsetY, 0) * Ry(turretYaw) * S(reachScale)
    setBaseTRS_Y(0, entry.turretOffsetY, 0, st.turretYaw, reachScale, reachScale, reachScale, _mLocal);
    _mTurret.multiplyMatrices(baseMatrix, _mLocal);
    this.emitStaticParts(entry.turretParts, _mTurret, rgb);

    // Shoulder matrix: turret * T(0, shoulderOffsetY, 0) * Rx(sRotX)
    setLocalTR_X(0, entry.shoulderOffsetY, 0, st.sRotX, _mLocal);
    _mShoulder.multiplyMatrices(_mTurret, _mLocal);
    this.emitStaticParts(entry.shoulderParts, _mShoulder, rgb);

    // Elbow matrix: shoulder * T(0, elbowOffsetY, 0) * Rx(eRotX)
    setLocalTR_X(0, entry.elbowOffsetY, 0, st.eRotX, _mLocal);
    _mElbow.multiplyMatrices(_mShoulder, _mLocal);
    this.emitStaticParts(entry.elbowParts, _mElbow, rgb);

    // Wrist matrix: elbow * T(0, 0, wristOffsetZ) * Rx(wRotX)
    setLocalTR_X(0, 0, entry.wristOffsetZ, st.wRotX, _mLocal);
    _mWrist.multiplyMatrices(_mElbow, _mLocal);
    this.emitStaticParts(entry.wristParts, _mWrist, rgb);

    // Pneumatic pincer jaws (left + winding-safe mirrored right)
    setLocalTR_Z(-st.jawOffset, entry.jawOffsetY, 0, st.jawRotZ, _mLocal);
    _mPart.multiplyMatrices(_mWrist, _mLocal);
    this.emitPart(entry.jawLPart, _mPart, rgb);

    setLocalTR_Z(st.jawOffset, entry.jawOffsetY, 0, -st.jawRotZ, _mLocal);
    _mPart.multiplyMatrices(_mWrist, _mLocal);
    this.emitPart(entry.jawRPart, _mPart, rgb);

    // Held item routed directly into the shared instanced item pools (zero extra draw calls!)
    if (m.holdingItem && !playfulHeroPose) {
      const meta = getCapytorioItemMeta(m.holdingItem);
      const shape = meta.shape ?? resolveCapytorioItemShape(m.holdingItem, meta.category);
      setLocalTS(0, entry.heldOffsetY, 0, 1.0 / reachScale, _mLocal);
      _mWorld.multiplyMatrices(_mWrist, _mLocal);
      this.host.emitHeldItem(shape, _mWorld, meta.colorHex);
    }

    const rec = this.getDebugRecord(key, 'inserter', meshKey);
    rec.jawOffset = st.jawOffset;
    rec.jawClamped = st.jawClamped;
  }

  private pushAssembler(
    key: string,
    meshKey: string,
    entry: AssemblerTemplateEntry,
    m: CapytorioMachine,
    engine: CapytorioFactoryEngine,
    baseMatrix: THREE.Matrix4,
    rgb: readonly [number, number, number],
    dt: number
  ): void {
    if (!this.skipStaticEmit) {
      this.emitStaticParts(entry.staticParts, baseMatrix, rgb);
    }

    const animDt = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
    const speedMult = engine.getCraftSpeedMultiplier() * engine.powerEfficiency;
    const isWorking = m.craftProgress > 0.005 && speedMult > 0.05;

    let st = this.assemblerAnimById.get(m.id);
    if (!st) {
      st = { gearAngle: 0, pressPhase: 0, pressY: 1.66, isWorking: false, seenFrame: this.frameCounter };
      this.assemblerAnimById.set(m.id, st);
    }
    st.seenFrame = this.frameCounter;
    st.isWorking = isWorking;

    if (isWorking) {
      st.gearAngle += animDt * 3.2 * speedMult;
      st.pressPhase += animDt * 5.2 * speedMult;
      const s = Math.max(0, Math.sin(st.pressPhase));
      st.pressY = 1.66 - s * s * 0.16;
    } else {
      st.pressY = 1.66;
    }

    // Gear A
    setBaseTRS_Y(
      entry.gearALocalPos.x,
      entry.gearALocalPos.y,
      entry.gearALocalPos.z,
      st.gearAngle,
      1,
      1,
      1,
      _mLocal
    );
    _mPart.multiplyMatrices(baseMatrix, _mLocal);
    this.emitPart(entry.gearAPool, _mPart, rgb);

    // Gear B (exact 10:8 tooth meshing ratio)
    setBaseTRS_Y(
      entry.gearBLocalPos.x,
      entry.gearBLocalPos.y,
      entry.gearBLocalPos.z,
      -st.gearAngle * 1.25 + 0.24,
      1,
      1,
      1,
      _mLocal
    );
    _mPart.multiplyMatrices(baseMatrix, _mLocal);
    this.emitPart(entry.gearBPool, _mPart, rgb);

    // Reciprocating stamping press head
    setLocalTS(entry.pressLocalPos.x, st.pressY, entry.pressLocalPos.z, 1, _mLocal);
    _mPart.multiplyMatrices(baseMatrix, _mLocal);
    this.emitPart(entry.pressPool, _mPart, rgb);

    // Status lamp (On vs Idle pool)
    setLocalTS(entry.lampLocalPos.x, entry.lampLocalPos.y, entry.lampLocalPos.z, 1, _mLocal);
    _mPart.multiplyMatrices(baseMatrix, _mLocal);
    this.emitPart(isWorking ? entry.lampOnPool : entry.lampIdlePool, _mPart, rgb);

    const rec = this.getDebugRecord(key, 'assembler', meshKey);
    rec.gearARotY = st.gearAngle;
    rec.pressY = st.pressY;
    rec.statusActive = isWorking;
  }

  private pushDrill(
    key: string,
    meshKey: string,
    entry: DrillTemplateEntry,
    m: CapytorioMachine,
    engine: CapytorioFactoryEngine,
    baseMatrix: THREE.Matrix4,
    rgb: readonly [number, number, number],
    dt: number,
    timeSec: number
  ): void {
    if (!this.skipStaticEmit) {
      this.emitStaticParts(entry.staticParts, baseMatrix, rgb);
    }

    const animDt = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
    const isBurnerDrill = m.variantItemId === 'burner_mining_drill';
    const drillEnergy = isBurnerDrill
      ? m.fuelTimer > 0
        ? 1.0
        : 0.0
      : (m.powerSatisfaction01 ?? engine.powerEfficiency);
    const drillWorking = m.craftProgress > 0.005 && drillEnergy > 0.05;

    let st = this.drillAnimById.get(m.id);
    if (!st) {
      st = { augerAngle: 0, isWorking: false, seenFrame: this.frameCounter };
      this.drillAnimById.set(m.id, st);
    }
    st.seenFrame = this.frameCounter;
    st.isWorking = drillWorking;

    let augerY = entry.augerLocalPos.y;
    if (drillWorking) {
      const safeTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
      st.augerAngle += animDt * 5.8 * drillEnergy;
      augerY = entry.augerLocalPos.y + Math.sin(safeTimeSec * 14.0) * 0.045 * drillEnergy;
    }

    setBaseTRS_Y(
      entry.augerLocalPos.x,
      augerY,
      entry.augerLocalPos.z,
      st.augerAngle,
      1,
      1,
      1,
      _mLocal
    );
    _mPart.multiplyMatrices(baseMatrix, _mLocal);
    const augerPools = entry.augerPools;
    for (let i = 0; i < augerPools.length; i++) {
      const pool = augerPools[i];
      _mLocal.multiplyMatrices(_mPart, pool.localMatrix);
      this.emitPart(pool, _mLocal, rgb);
    }

    setLocalTS(entry.lampLocalPos.x, entry.lampLocalPos.y, entry.lampLocalPos.z, 1, _mLocal);
    _mPart.multiplyMatrices(baseMatrix, _mLocal);
    this.emitPart(drillWorking ? entry.lampOnPool : entry.lampIdlePool, _mPart, rgb);

    const rec = this.getDebugRecord(key, 'drill', meshKey);
    rec.augerRotY = st.augerAngle;
    rec.statusActive = drillWorking;
  }

  public endFrame(): void {
    const poolsToFlush = this.skipStaticEmit ? this.dynamicPools : this.allPools;
    for (let i = 0; i < poolsToFlush.length; i++) {
      const pool = poolsToFlush[i];
      const count = pool.count;
      const mesh = pool.mesh;
      if (count === 0) {
        if (mesh.count !== 0 || mesh.visible) {
          mesh.count = 0;
          mesh.visible = false;
        }
        continue;
      }
      mesh.count = count;
      mesh.visible = true;
      pool.matRange.count = count * 16;
      mesh.instanceMatrix.updateRanges.length = 0;
      mesh.instanceMatrix.updateRanges.push(pool.matRange);
      mesh.instanceMatrix.needsUpdate = true;

      if (pool.isAccent && mesh.instanceColor) {
        pool.colorRange.count = count * 3;
        mesh.instanceColor.updateRanges.length = 0;
        mesh.instanceColor.updateRanges.push(pool.colorRange);
        mesh.instanceColor.needsUpdate = true;
      }
    }

    // Periodically prune animation & debug caches for demolished / culled machines
    if ((this.frameCounter & 127) === 0 && !this.skipStaticEmit) {
      const cutoff = this.frameCounter - 120;
      for (const [id, st] of this.inserterAnimById) {
        if (st.seenFrame < cutoff) this.inserterAnimById.delete(id);
      }
      for (const [id, st] of this.assemblerAnimById) {
        if (st.seenFrame < cutoff) this.assemblerAnimById.delete(id);
      }
      for (const [id, st] of this.drillAnimById) {
        if (st.seenFrame < cutoff) this.drillAnimById.delete(id);
      }
      for (const [k, rec] of this.debugStateByKey) {
        if (rec.seenFrame < cutoff) this.debugStateByKey.delete(k);
      }
    }
  }

  public hasMachine(key: string): boolean {
    return this.activeKeys.has(key);
  }

  public getActiveCount(): number {
    return this.activeMachineCount;
  }

  public getMachineDebugState(key: string): CapytorioInstancedMachineDebugState | undefined {
    const rec = this.debugStateByKey.get(key);
    if (!rec) return undefined;
    if (rec.seenFrame === this.frameCounter) return rec;
    if (this.skipStaticEmit && rec.seenFrame === this.lastFullStaticFrame) return rec;
    return undefined;
  }

  public getInstancedMeshes(): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = [];
    for (let i = 0; i < this.allPools.length; i++) {
      out.push(this.allPools[i].mesh);
    }
    return out;
  }

  public getActiveDrawCallCount(): number {
    let draws = 0;
    for (let i = 0; i < this.allPools.length; i++) {
      if (this.allPools[i].mesh.visible && this.allPools[i].mesh.count > 0) {
        draws++;
      }
    }
    return draws;
  }

  public getContactShadowCount(): number {
    return this.contactShadowPool.mesh.count;
  }

  public getContactShadowMesh(): THREE.InstancedMesh {
    return this.contactShadowPool.mesh;
  }

  /**
   * Clears and disposes all theme-specific machine templates and pools for a live
   * `'bio' <-> 'classic'` visual theme swap while keeping `contactShadowPool` and its
   * shared AO geometry/material/texture intact and registered in `allPools`/`staticPools`.
   */
  public resetTemplatesForThemeSwap(): void {
    const shadowPool = this.contactShadowPool;
    for (let i = 0; i < this.allPools.length; i++) {
      const pool = this.allPools[i];
      if (pool === shadowPool) {
        pool.count = 0;
        pool.mesh.count = 0;
        pool.mesh.visible = false;
        continue;
      }
      this.host.root.remove(pool.mesh);
      pool.mesh.dispose();
    }
    this.allPools.length = 0;
    this.staticPools.length = 0;
    this.dynamicPools.length = 0;
    this.allPools.push(shadowPool);
    this.staticPools.push(shadowPool);
    this.lastFullStaticFrame = -1;
    this.skipStaticEmit = false;
    this.activeMachineCount = 0;

    const shadowGeo = shadowPool.geometry;
    for (let i = 0; i < this.ownedGeometries.length; i++) {
      const geo = this.ownedGeometries[i];
      if (geo !== shadowGeo) {
        geo.dispose();
      }
    }
    this.ownedGeometries.length = 0;
    this.ownedGeometries.push(shadowGeo);

    const shadowMat = shadowPool.material;
    for (let i = 0; i < this.ownedMaterials.length; i++) {
      const mat = this.ownedMaterials[i];
      if (mat !== shadowMat) {
        mat.dispose();
      }
    }
    this.ownedMaterials.length = 0;
    this.ownedMaterials.push(shadowMat);

    // Note: ownedTextures holds only contactShadowPool's AO texture, so preserve it for dispose().
    this.mergedVcMatCache.clear();
    this.templates.clear();
    this.activeKeys.clear();
    this.debugStateByKey.clear();
    this.tintRgbCache.clear();
    this.inserterAnimById.clear();
    this.assemblerAnimById.clear();
    this.drillAnimById.clear();
  }

  public dispose(): void {
    for (let i = 0; i < this.allPools.length; i++) {
      const pool = this.allPools[i];
      this.host.root.remove(pool.mesh);
      pool.mesh.dispose();
    }
    this.allPools.length = 0;
    this.staticPools.length = 0;
    this.dynamicPools.length = 0;
    this.lastFullStaticFrame = -1;
    this.skipStaticEmit = false;
    for (let i = 0; i < this.ownedGeometries.length; i++) {
      this.ownedGeometries[i].dispose();
    }
    this.ownedGeometries.length = 0;
    for (let i = 0; i < this.ownedMaterials.length; i++) {
      this.ownedMaterials[i].dispose();
    }
    this.ownedMaterials.length = 0;
    for (let i = 0; i < this.ownedTextures.length; i++) {
      this.ownedTextures[i].dispose();
    }
    this.ownedTextures.length = 0;
    this.mergedVcMatCache.clear();
    this.templates.clear();
    this.activeKeys.clear();
    this.debugStateByKey.clear();
    this.tintRgbCache.clear();
    this.inserterAnimById.clear();
    this.assemblerAnimById.clear();
    this.drillAnimById.clear();
  }
}
