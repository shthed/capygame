/**
 * GPU-driven vertex-shader belt item renderer for Capytorio steady straight transport lines.
 *
 * Steady straight-belt items (no curves, no side-glides, no splitter lane swaps, no tunnel ramps,
 * no open-end edge spill) are uploaded once per discrete line event (`line.gap.gpuUploadRev`) with
 * per-instance attributes `aBeltMotion` and `aBeltPhaseBounds`. Between discrete events, the
 * patched `onBeforeCompile` vertex shader smoothly advances items along each belt's forward &
 * slope vector via a single shared `uBeltTimeSec` float uniform — zero CPU matrix writes and zero
 * `gl.bufferSubData` uploads on steady frames.
 */

import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
  type CapytorioItemShape,
} from '../core/CapytorioData';
import {
  DIR_DX,
  DIR_DZ,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  type CapytorioBeltTransportLine,
  type CapytorioFactoryEngine,
  type CapytorioMachine,
} from '../sim/CapytorioFactoryEngine';
import { createMultiToneInstancedItemMaterial } from './CapytorioItemModelBuilder';

const BELT_LANE_OFFSET_M = 0.49;
const BELT_SURFACE_Y = 0.145;
const INITIAL_GPU_ITEM_CAPACITY = 64;
const MAX_GPU_ITEM_CAPACITY = 32768;

const DIR_COS_Y: readonly number[] = [1, 0, -1, 0];
const DIR_SIN_Y: readonly number[] = [0, -1, 0, 1];

interface CachedGpuItemColor {
  shape: CapytorioItemShape;
  r: number;
  g: number;
  b: number;
}

const _colorScratch = new THREE.Color();
const _itemColorCache = new Map<string, CachedGpuItemColor>();

function getGpuItemRenderInfo(itemId: string): CachedGpuItemColor {
  let cached = _itemColorCache.get(itemId);
  if (!cached) {
    const meta = getCapytorioItemMeta(itemId);
    const shape = meta.shape ?? resolveCapytorioItemShape(itemId, meta.category);
    _colorScratch.setHex(meta.colorHex);
    cached = {
      shape,
      r: _colorScratch.r,
      g: _colorScratch.g,
      b: _colorScratch.b,
    };
    _itemColorCache.set(itemId, cached);
  }
  return cached;
}

interface GpuBeltShapePool {
  readonly shape: CapytorioItemShape;
  readonly baseGeo: THREE.BufferGeometry;
  readonly material: THREE.MeshStandardMaterial;
  readonly depthMaterial: THREE.MeshDepthMaterial;
  geo: THREE.BufferGeometry;
  mesh: THREE.InstancedMesh;
  capacity: number;
  count: number;
  matArr: Float32Array;
  colArr: Float32Array;
  motionAttr: THREE.InstancedBufferAttribute;
  motionArr: Float32Array;
  phaseAttr: THREE.InstancedBufferAttribute;
  phaseArr: Float32Array;
  readonly matRange: { start: number; count: number };
  readonly colorRange: { start: number; count: number };
  readonly motionRange: { start: number; count: number };
  readonly phaseRange: { start: number; count: number };
}

export interface CapytorioGpuBeltStats {
  readonly activeItemCount: number;
  readonly activePoolCount: number;
  readonly uploadCount: number;
  readonly skippedUploadFrames: number;
  readonly uniformTimeSec: number;
}

function patchBeltMotionVertexShader(
  shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string },
  uBeltTimeSec: { value: number }
): void {
  shader.uniforms.uBeltTimeSec = uBeltTimeSec;
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
uniform float uBeltTimeSec;
attribute vec4 aBeltMotion;
attribute vec2 aBeltPhaseBounds;`
    )
    .replace(
      '#include <project_vertex>',
      `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  float dtBelt = clamp( uBeltTimeSec - aBeltPhaseBounds.x, 0.0, aBeltPhaseBounds.y );
  mvPosition.xyz += vec3( aBeltMotion.x, aBeltMotion.z, aBeltMotion.y ) * ( aBeltMotion.w * dtBelt );
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`
    );
}

/**
 * Wraps `createMultiToneInstancedItemMaterial` with GPU belt-motion vertex shader patching
 * (`uBeltTimeSec`, `aBeltMotion`, `aBeltPhaseBounds`), preserving multi-tone `aTintMask` shading.
 */
export function createGpuBeltItemMaterial(
  shape: CapytorioItemShape,
  uBeltTimeSec: { value: number }
): THREE.MeshStandardMaterial {
  const mat = createMultiToneInstancedItemMaterial(shape);
  const prevCompile = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => 'capy-gpu-belt-item-v1';
  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);
    patchBeltMotionVertexShader(shader, uBeltTimeSec);
  };
  return mat;
}

/**
 * Matching depth material for directional shadow maps so GPU-animated belt items cast moving
 * shadows aligned with their live shader position rather than freezing at upload anchors.
 */
function createGpuBeltDepthMaterial(uBeltTimeSec: { value: number }): THREE.MeshDepthMaterial {
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });
  depthMat.customProgramCacheKey = () => 'capy-gpu-belt-depth-v1';
  depthMat.onBeforeCompile = (shader) => {
    patchBeltMotionVertexShader(shader, uBeltTimeSec);
  };
  return depthMat;
}

function createShallowInstancedGeometry(
  baseGeo: THREE.BufferGeometry,
  motionAttr: THREE.InstancedBufferAttribute,
  phaseAttr: THREE.InstancedBufferAttribute
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const srcAttrs = baseGeo.attributes;
  for (const key of Object.keys(srcAttrs)) {
    geo.setAttribute(key, srcAttrs[key]);
  }
  if (baseGeo.index) {
    geo.setIndex(baseGeo.index);
  }
  geo.setAttribute('aBeltMotion', motionAttr);
  geo.setAttribute('aBeltPhaseBounds', phaseAttr);
  if (baseGeo.boundingSphere) {
    geo.boundingSphere = baseGeo.boundingSphere.clone();
  }
  if (baseGeo.boundingBox) {
    geo.boundingBox = baseGeo.boundingBox.clone();
  }
  return geo;
}

/**
 * Safely disposes a shallow-wrapped geometry without deleting shared `baseGeo` WebGL VBOs
 * (only disposes the owned per-instance `aBeltMotion` and `aBeltPhaseBounds` buffers).
 */
function disposeShallowInstancedGeometry(geo: THREE.BufferGeometry): void {
  geo.setIndex(null);
  const attrNames = Object.keys(geo.attributes);
  for (let i = 0; i < attrNames.length; i++) {
    const key = attrNames[i];
    if (key !== 'aBeltMotion' && key !== 'aBeltPhaseBounds') {
      geo.deleteAttribute(key);
    }
  }
  geo.dispose();
}

export class CapytorioGpuBeltItemRenderer {
  public readonly root = new THREE.Group();
  public readonly uBeltTimeSec: { value: number } = { value: 0 };

  private readonly baseGeosByShape: Record<CapytorioItemShape, THREE.BufferGeometry>;
  private readonly poolsByShape = new Map<CapytorioItemShape, GpuBeltShapePool>();
  private readonly poolList: GpuBeltShapePool[] = [];
  private readonly handledLineIndices = new Set<number>();

  private lastEngine: CapytorioFactoryEngine | null = null;
  private lastTopoRev = -1;
  private lastGroundRev = -1;
  private lastScaleQ = -1;
  private lastItemLiftQ = 0;
  private lastSigCount = -1;
  private lastSigHashA = 0;
  private lastSigHashB = 0;
  private lastActiveItemCount = 0;
  private uploadCount = 0;
  private skippedUploadFrames = 0;

  constructor(baseGeosByShape: Record<CapytorioItemShape, THREE.BufferGeometry>) {
    this.baseGeosByShape = baseGeosByShape;
    this.root.name = 'CapytorioGpuBeltItemRoot';
    this.root.userData.ignoreCameraFade = true;
  }

  /**
   * Returns true if `line` is eligible for GPU-driven straight-belt item rendering
   * (uniform flat straight line, gap state synced, no side-glides/spill/terrain elevation drift).
   */
  public static isLineEligibleForGpu(
    engine: CapytorioFactoryEngine,
    line: CapytorioBeltTransportLine
  ): boolean {
    const gap = line.gap;
    if (!gap.initialized || !gap.isUniformStraight || gap.dirtyFromExternal) return false;
    if (gap.lane0.count === 0 && gap.lane1.count === 0) return false;
    const tiles = line.tiles;
    const headTile = tiles[0];
    if (!headTile) return false;
    if (engine.beltEndSpillEnabled && !headTile._cachedFrontTarget) return false;
    const slopeMult = headTile._cachedBeltSlopeSpeedMult ?? 1.0;
    if (slopeMult < 0.999) return false;
    // Gently sloped straight belts (elevation spread >= 0.02m) route to CPU slope interpolation
    // so items never float above valleys or clip into hills while gliding across multiple tiles.
    if (tiles.length > 1) {
      const y0 = engine.getTileGroundHeightAt(headTile.gx, headTile.gz);
      for (let i = 1; i < tiles.length; i++) {
        const ti = tiles[i];
        if (Math.abs(engine.getTileGroundHeightAt(ti.gx, ti.gz) - y0) >= 0.02) {
          return false;
        }
      }
    }
    return true;
  }

  private getOrCreatePool(shape: CapytorioItemShape): GpuBeltShapePool {
    let pool = this.poolsByShape.get(shape);
    if (pool) return pool;

    const baseGeo = this.baseGeosByShape[shape];
    const material = createGpuBeltItemMaterial(shape, this.uBeltTimeSec);
    const depthMaterial = createGpuBeltDepthMaterial(this.uBeltTimeSec);
    const cap = INITIAL_GPU_ITEM_CAPACITY;
    const motionArr = new Float32Array(cap * 4);
    const phaseArr = new Float32Array(cap * 2);
    const motionAttr = new THREE.InstancedBufferAttribute(motionArr, 4);
    const phaseAttr = new THREE.InstancedBufferAttribute(phaseArr, 2);
    const geo = createShallowInstancedGeometry(baseGeo, motionAttr, phaseAttr);

    const mesh = new THREE.InstancedMesh(geo, material, cap);
    mesh.customDepthMaterial = depthMaterial;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = true;
    mesh.userData.ignoreCameraFade = true;

    const colArr = new Float32Array(cap * 3);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colArr, 3);
    this.root.add(mesh);

    pool = {
      shape,
      baseGeo,
      material,
      depthMaterial,
      geo,
      mesh,
      capacity: cap,
      count: 0,
      matArr: mesh.instanceMatrix.array as Float32Array,
      colArr,
      motionAttr,
      motionArr,
      phaseAttr,
      phaseArr,
      matRange: { start: 0, count: 0 },
      colorRange: { start: 0, count: 0 },
      motionRange: { start: 0, count: 0 },
      phaseRange: { start: 0, count: 0 },
    };
    this.poolsByShape.set(shape, pool);
    this.poolList.push(pool);
    return pool;
  }

  private growPool(pool: GpuBeltShapePool, needed: number): void {
    if (needed <= pool.capacity || pool.capacity >= MAX_GPU_ITEM_CAPACITY) return;
    let nextCap = pool.capacity;
    while (nextCap < needed && nextCap < MAX_GPU_ITEM_CAPACITY) {
      nextCap = Math.min(MAX_GPU_ITEM_CAPACITY, nextCap * 2);
    }

    const nextMotionArr = new Float32Array(nextCap * 4);
    if (pool.count > 0) nextMotionArr.set(pool.motionArr.subarray(0, pool.count * 4));
    const nextPhaseArr = new Float32Array(nextCap * 2);
    if (pool.count > 0) nextPhaseArr.set(pool.phaseArr.subarray(0, pool.count * 2));
    const nextMotionAttr = new THREE.InstancedBufferAttribute(nextMotionArr, 4);
    const nextPhaseAttr = new THREE.InstancedBufferAttribute(nextPhaseArr, 2);
    const nextGeo = createShallowInstancedGeometry(pool.baseGeo, nextMotionAttr, nextPhaseAttr);

    const oldMesh = pool.mesh;
    const oldGeo = pool.geo;
    const nextMesh = new THREE.InstancedMesh(nextGeo, pool.material, nextCap);
    nextMesh.customDepthMaterial = pool.depthMaterial;
    nextMesh.frustumCulled = false;
    nextMesh.castShadow = true;
    nextMesh.userData.ignoreCameraFade = true;
    nextMesh.visible = oldMesh.visible;
    nextMesh.count = pool.count;

    const nextMatArr = nextMesh.instanceMatrix.array as Float32Array;
    if (pool.count > 0) nextMatArr.set(pool.matArr.subarray(0, pool.count * 16));
    const nextColArr = new Float32Array(nextCap * 3);
    if (pool.count > 0) nextColArr.set(pool.colArr.subarray(0, pool.count * 3));
    nextMesh.instanceColor = new THREE.InstancedBufferAttribute(nextColArr, 3);

    this.root.remove(oldMesh);
    this.root.add(nextMesh);
    oldMesh.dispose();
    disposeShallowInstancedGeometry(oldGeo);

    pool.geo = nextGeo;
    pool.mesh = nextMesh;
    pool.capacity = nextCap;
    pool.matArr = nextMatArr;
    pool.colArr = nextColArr;
    pool.motionAttr = nextMotionAttr;
    pool.motionArr = nextMotionArr;
    pool.phaseAttr = nextPhaseAttr;
    pool.phaseArr = nextPhaseArr;
  }

  private emitGpuBeltItem(
    pool: GpuBeltShapePool,
    worldX: number,
    worldY: number,
    worldZ: number,
    cosY: number,
    sinY: number,
    scale: number,
    r: number,
    g: number,
    b: number,
    velX: number,
    velZ: number,
    velY: number,
    speedTilesPerSec: number,
    anchorTimeSec: number,
    maxAdvanceSec: number
  ): void {
    const idx = pool.count;
    if (idx >= MAX_GPU_ITEM_CAPACITY) return;
    if (idx >= pool.capacity) {
      this.growPool(pool, idx + 1);
    }
    const matArr = pool.matArr;
    const mOff = idx << 4;
    matArr[mOff] = cosY * scale;
    matArr[mOff + 1] = 0;
    matArr[mOff + 2] = -sinY * scale;
    matArr[mOff + 3] = 0;
    matArr[mOff + 4] = 0;
    matArr[mOff + 5] = scale;
    matArr[mOff + 6] = 0;
    matArr[mOff + 7] = 0;
    matArr[mOff + 8] = sinY * scale;
    matArr[mOff + 9] = 0;
    matArr[mOff + 10] = cosY * scale;
    matArr[mOff + 11] = 0;
    matArr[mOff + 12] = worldX;
    matArr[mOff + 13] = worldY;
    matArr[mOff + 14] = worldZ;
    matArr[mOff + 15] = 1;

    const cOff = idx * 3;
    pool.colArr[cOff] = r;
    pool.colArr[cOff + 1] = g;
    pool.colArr[cOff + 2] = b;

    const moOff = idx * 4;
    pool.motionArr[moOff] = velX;
    pool.motionArr[moOff + 1] = velZ;
    pool.motionArr[moOff + 2] = velY;
    pool.motionArr[moOff + 3] = speedTilesPerSec;

    const pOff = idx * 2;
    pool.phaseArr[pOff] = anchorTimeSec;
    pool.phaseArr[pOff + 1] = maxAdvanceSec;

    pool.count = idx + 1;
  }

  /**
   * Synchronizes steady straight-belt items onto GPU-animated pools.
   * Populates `this.handledLineIndices` so the caller skips CPU belt-item emission for those lines.
   * On steady frames where no visible line changed `gpuUploadRev`, updates ONLY `uBeltTimeSec`
   * with zero CPU matrix writes and zero GPU buffer uploads.
   */
  public sync(
    engine: CapytorioFactoryEngine,
    enabled: boolean,
    itemScale: number,
    frustum: THREE.Frustum | null,
    itemLiftY: number = 0
  ): Set<number> {
    this.uBeltTimeSec.value = engine.simElapsedSec;
    this.handledLineIndices.clear();

    if (!enabled) {
      if (this.lastActiveItemCount > 0) {
        this.hideAll();
      }
      return this.handledLineIndices;
    }

    const lines = engine.getBeltTransportLines();
    const safeLiftY = Number.isFinite(itemLiftY) ? itemLiftY : 0;
    const scaleQ = Math.round(itemScale * 200);
    const liftQ = Math.round(safeLiftY * 1000);
    let sigCount = 0;
    let sigHashA = 2166136261 >>> 0;
    let sigHashB = 0x9e3779b9 >>> 0;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (!CapytorioGpuBeltItemRenderer.isLineEligibleForGpu(engine, line)) continue;

      if (frustum !== null) {
        // Quick line bounding-sphere frustum test (head & tail midpoint)
        const tiles = line.tiles;
        const head = tiles[0];
        const tail = tiles[tiles.length - 1];
        const midX = (capytorioGridToWorldX(head.gx) + capytorioGridToWorldX(tail.gx)) * 0.5;
        const midZ = (capytorioGridToWorldZ(head.gz) + capytorioGridToWorldZ(tail.gz)) * 0.5;
        const midY = engine.getTileGroundHeightAt(head.gx, head.gz) + 0.5 + safeLiftY;
        const halfLen = tiles.length * CAPYTORIO_TILE_SIZE * 0.5 + 4.5;
        _cullSphere.center.set(midX, midY, midZ);
        _cullSphere.radius = halfLen;
        if (!frustum.intersectsSphere(_cullSphere)) continue;
      }

      this.handledLineIndices.add(li);
      sigCount++;
      const rev = line.gap.gpuUploadRev;
      sigHashA = Math.imul(sigHashA ^ (li + 1), 16777619) >>> 0;
      sigHashA = Math.imul(sigHashA ^ rev, 16777619) >>> 0;
      sigHashB = ((sigHashB + Math.imul(rev + 7, li + 13)) ^ (rev >>> 3)) >>> 0;
    }

    if (
      engine === this.lastEngine &&
      engine.topologyRevision === this.lastTopoRev &&
      engine.groundHeightRevision === this.lastGroundRev &&
      scaleQ === this.lastScaleQ &&
      liftQ === this.lastItemLiftQ &&
      sigCount === this.lastSigCount &&
      sigHashA === this.lastSigHashA &&
      sigHashB === this.lastSigHashB
    ) {
      this.skippedUploadFrames++;
      return this.handledLineIndices;
    }

    this.lastEngine = engine;
    this.lastTopoRev = engine.topologyRevision;
    this.lastGroundRev = engine.groundHeightRevision;
    this.lastScaleQ = scaleQ;
    this.lastItemLiftQ = liftQ;
    this.lastSigCount = sigCount;
    this.lastSigHashA = sigHashA;
    this.lastSigHashB = sigHashB;
    this.uploadCount++;

    for (let i = 0; i < this.poolList.length; i++) {
      this.poolList[i].count = 0;
    }

    const simTimeSec = engine.simElapsedSec;
    let totalEmitted = 0;

    for (const li of this.handledLineIndices) {
      const line = lines[li];
      const gap = line.gap;
      const tiles = line.tiles;
      const dir = gap.uniformDir;
      if (dir === -1) continue;
      const fwdDx = DIR_DX[dir];
      const fwdDz = DIR_DZ[dir];
      const rightDx = -fwdDz;
      const rightDz = fwdDx;
      const cosY = DIR_COS_Y[dir];
      const sinY = DIR_SIN_Y[dir];
      const velX = fwdDx * CAPYTORIO_TILE_SIZE;
      const velZ = fwdDz * CAPYTORIO_TILE_SIZE;
      const rateTilesPerSec = gap.lastStepBeltRateTilesPerSec;

      for (let laneIdx = 0; laneIdx < 2; laneIdx++) {
        const q = laneIdx === 0 ? gap.lane0 : gap.lane1;
        const count = q.count;
        if (count === 0) continue;
        const laneOffX = laneIdx === 1 ? BELT_LANE_OFFSET_M : -BELT_LANE_OFFSET_M;

        let freeAheadM = q.movingFlag[0] === 1 ? q.gapsM[0] : 0;
        for (let i = 0; i < count; i++) {
          if (i > 0) {
            freeAheadM += q.gapsM[i];
          }
          const bItem = q.items[i];
          if (!bItem) continue;
          const ti = q.tileIdx[i];
          const m: CapytorioMachine = tiles[ti];
          const wx = capytorioGridToWorldX(m.gx);
          const wz = capytorioGridToWorldZ(m.gz);
          const localZ = (0.5 - bItem.progress) * CAPYTORIO_TILE_SIZE;
          const worldX = wx + rightDx * laneOffX - fwdDx * localZ;
          const worldZ = wz + rightDz * laneOffX - fwdDz * localZ;
          const groundY = engine.getTileGroundHeightAt(m.gx, m.gz);
          const baseWorldY = groundY + BELT_SURFACE_Y + safeLiftY;
          const isMoving = q.movingFlag[i] === 1 && rateTilesPerSec > 1e-4;
          const speed = isMoving ? rateTilesPerSec : 0.0;
          const maxAdvanceSec =
            isMoving && speed > 1e-4
              ? Math.max(0.05, freeAheadM / (speed * CAPYTORIO_TILE_SIZE))
              : 0.0;

          const info = getGpuItemRenderInfo(bItem.item);
          const pool = this.getOrCreatePool(info.shape);
          const stackH =
            bItem.stackCount && bItem.stackCount > 1 ? Math.min(4, bItem.stackCount) : 1;
          for (let sk = 0; sk < stackH; sk++) {
            this.emitGpuBeltItem(
              pool,
              worldX,
              baseWorldY + sk * 0.14,
              worldZ,
              cosY,
              sinY,
              itemScale,
              info.r,
              info.g,
              info.b,
              velX,
              velZ,
              0,
              speed,
              simTimeSec,
              maxAdvanceSec
            );
            totalEmitted++;
          }
        }
      }
    }

    this.lastActiveItemCount = totalEmitted;
    for (let i = 0; i < this.poolList.length; i++) {
      const pool = this.poolList[i];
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

      if (mesh.instanceColor) {
        pool.colorRange.count = count * 3;
        mesh.instanceColor.updateRanges.length = 0;
        mesh.instanceColor.updateRanges.push(pool.colorRange);
        mesh.instanceColor.needsUpdate = true;
      }

      pool.motionRange.count = count * 4;
      pool.motionAttr.updateRanges.length = 0;
      pool.motionAttr.updateRanges.push(pool.motionRange);
      pool.motionAttr.needsUpdate = true;

      pool.phaseRange.count = count * 2;
      pool.phaseAttr.updateRanges.length = 0;
      pool.phaseAttr.updateRanges.push(pool.phaseRange);
      pool.phaseAttr.needsUpdate = true;
    }

    return this.handledLineIndices;
  }

  public hideAll(): void {
    for (let i = 0; i < this.poolList.length; i++) {
      const mesh = this.poolList[i].mesh;
      if (mesh.count !== 0 || mesh.visible) {
        mesh.count = 0;
        mesh.visible = false;
      }
    }
    this.lastActiveItemCount = 0;
    this.lastSigCount = -1;
  }

  public getStats(): CapytorioGpuBeltStats {
    let activePoolCount = 0;
    for (let i = 0; i < this.poolList.length; i++) {
      if (this.poolList[i].mesh.visible && this.poolList[i].mesh.count > 0) {
        activePoolCount++;
      }
    }
    return {
      activeItemCount: this.lastActiveItemCount,
      activePoolCount,
      uploadCount: this.uploadCount,
      skippedUploadFrames: this.skippedUploadFrames,
      uniformTimeSec: this.uBeltTimeSec.value,
    };
  }

  public getMaterials(): THREE.MeshStandardMaterial[] {
    const out: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < this.poolList.length; i++) {
      out.push(this.poolList[i].material);
    }
    return out;
  }

  public dispose(): void {
    for (let i = 0; i < this.poolList.length; i++) {
      const pool = this.poolList[i];
      this.root.remove(pool.mesh);
      pool.mesh.dispose();
      disposeShallowInstancedGeometry(pool.geo);
      pool.material.dispose();
      pool.depthMaterial.dispose();
    }
    this.poolList.length = 0;
    this.poolsByShape.clear();
    this.handledLineIndices.clear();
    this.lastEngine = null;
  }
}

const _cullSphere = new THREE.Sphere();
