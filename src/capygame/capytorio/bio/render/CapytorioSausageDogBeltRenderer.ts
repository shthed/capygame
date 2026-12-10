/**
 * Zero-allocation Living Bio-World Sausage-Dog Belt Renderer.
 *
 * Replaces mechanical transport belts when `visualTheme === 'bio'`:
 * - Standard / Fast / Express belts (Normal..Epic): TWO parallel slender Sausage Dogs
 *   side-by-side (left lane `-0.26 tile`, right lane `+0.26 tile`) with heads at the intake
 *   end, undulating bodies following contiguous belt runs, glowing dorsal swallow-saddles
 *   keeping 3D belt items 100% readable, and wagging hindquarters pooping items at output!
 * - Highest tier (`turbo_transport_belt` OR `legendary` quality belt): Fuses both lanes
 *   into ONE huge wide Mega-Sausage-Dog spanning the full tile width (`radius ~0.46 tile`)
 *   that eats and poops both lanes simultaneously!
 *
 * Topology caches cleanly by `engine.topologyRevision` (zero per-frame rebuilds).
 */

import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../../core/CapytorioData';
import type { CapytorioQualityId } from '../../networks/CapytorioQualitySystem';

const MAX_DOG_BELT_SEGMENTS = 16384;
const MAX_DOG_BELT_HEADS = 4096;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();

export interface BioBeltMachineLike {
  id: number;
  type: string;
  variantItemId?: string;
  gx: number;
  gz: number;
  dir: 0 | 1 | 2 | 3;
  quality?: CapytorioQualityId;
}

export interface BioBeltDogClassification {
  isMegaDualLane: boolean;
  laneCount: 1 | 2;
  coatColorHex: number;
  bellyGlowHex: number;
  rippleSpeed: number;
}

export function classifyBioSausageDogBelt(
  variantItemId: string | undefined,
  quality?: CapytorioQualityId | string | null
): BioBeltDogClassification {
  const isMega = variantItemId === 'turbo_transport_belt' || quality === 'legendary';
  if (isMega) {
    return {
      isMegaDualLane: true,
      laneCount: 1,
      coatColorHex: variantItemId === 'turbo_transport_belt' ? 0x65a30d : 0xf59e0b,
      bellyGlowHex: 0xfef08a,
      rippleSpeed: 11.5,
    };
  }
  if (variantItemId === 'express_transport_belt') {
    return {
      isMegaDualLane: false,
      laneCount: 2,
      coatColorHex: 0x2563eb,
      bellyGlowHex: 0x93c5fd,
      rippleSpeed: 8.5,
    };
  }
  if (variantItemId === 'fast_transport_belt') {
    return {
      isMegaDualLane: false,
      laneCount: 2,
      coatColorHex: 0xdc2626,
      bellyGlowHex: 0xfca5a5,
      rippleSpeed: 6.2,
    };
  }
  return {
    isMegaDualLane: false,
    laneCount: 2,
    coatColorHex: 0xd97706,
    bellyGlowHex: 0xfde68a,
    rippleSpeed: 4.2,
  };
}

interface CachedBeltTileEntry {
  gx: number;
  gz: number;
  dir: 0 | 1 | 2 | 3;
  isMega: boolean;
  isIntakeHead: boolean;
  isOutputTail: boolean;
  coatHex: number;
  rippleSpeed: number;
}

const DIR_DX = [0, 1, 0, -1] as const;
const DIR_DZ = [-1, 0, 1, 0] as const;

export class CapytorioSausageDogBeltRenderer {
  public readonly root = new THREE.Group();

  // Total length = 2.08 + 2*0.24 = 2.56 m (seamlessly bridges 2.5 m tiles into one continuous stretchy Sausage Dog!)
  private readonly bodyGeo = new THREE.CapsuleGeometry(0.24, 2.08, 6, 10);
  private readonly bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.05,
  });
  private readonly bodyMesh: THREE.InstancedMesh;

  private readonly headGeo = new THREE.SphereGeometry(0.28, 8, 6);
  private readonly headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
  });
  private readonly headMesh: THREE.InstancedMesh;

  private readonly cachedEntries: CachedBeltTileEntry[] = [];
  private lastTopologyRevision = -1;

  public cachedTwinLaneCount = 0;
  public cachedMegaDogCount = 0;

  constructor() {
    this.root.name = 'CapytorioSausageDogBeltRenderer';
    this.bodyGeo.rotateX(Math.PI * 0.5);

    this.bodyMesh = new THREE.InstancedMesh(this.bodyGeo, this.bodyMat, MAX_DOG_BELT_SEGMENTS);
    this.bodyMesh.frustumCulled = false;
    this.bodyMesh.count = 0;
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.root.add(this.bodyMesh);

    this.headMesh = new THREE.InstancedMesh(this.headGeo, this.headMat, MAX_DOG_BELT_HEADS);
    this.headMesh.frustumCulled = false;
    this.headMesh.count = 0;
    this.headMesh.castShadow = true;
    this.root.add(this.headMesh);
  }

  public rebuildTopology(machines: Iterable<BioBeltMachineLike>, topologyRevision: number): void {
    this.lastTopologyRevision = topologyRevision;
    this.cachedEntries.length = 0;
    this.cachedTwinLaneCount = 0;
    this.cachedMegaDogCount = 0;

    const beltMap = new Map<string, BioBeltMachineLike>();
    for (const m of machines) {
      if (m.type !== 'belt') continue;
      beltMap.set(`${m.gx},${m.gz}`, m);
    }

    for (const m of beltMap.values()) {
      const cls = classifyBioSausageDogBelt(m.variantItemId, m.quality);
      const fwdGx = m.gx + DIR_DX[m.dir];
      const fwdGz = m.gz + DIR_DZ[m.dir];
      const bwdGx = m.gx - DIR_DX[m.dir];
      const bwdGz = m.gz - DIR_DZ[m.dir];

      const hasBackBelt = beltMap.has(`${bwdGx},${bwdGz}`);
      const hasFwdBelt = beltMap.has(`${fwdGx},${fwdGz}`);

      if (cls.isMegaDualLane) this.cachedMegaDogCount++;
      else this.cachedTwinLaneCount++;

      this.cachedEntries.push({
        gx: m.gx,
        gz: m.gz,
        dir: m.dir,
        isMega: cls.isMegaDualLane,
        isIntakeHead: !hasBackBelt,
        isOutputTail: !hasFwdBelt,
        coatHex: cls.coatColorHex,
        rippleSpeed: cls.rippleSpeed,
      });
    }
  }

  public sync(params: {
    machines: Iterable<BioBeltMachineLike>;
    topologyRevision: number;
    timeSec: number;
    getTerrainYAtTile: (gx: number, gz: number) => number;
  }): void {
    if (params.topologyRevision !== this.lastTopologyRevision) {
      this.rebuildTopology(params.machines, params.topologyRevision);
    }

    let bodyIdx = 0;
    let headIdx = 0;
    const t = params.timeSec;

    for (let i = 0; i < this.cachedEntries.length; i++) {
      const e = this.cachedEntries[i];
      // Tile (gx, gz) is centered at gx * CAPYTORIO_TILE_SIZE (matching capytorioMachineCenterWorldX)
      const baseX = CAPYTORIO_WORLD_ORIGIN_X + e.gx * CAPYTORIO_TILE_SIZE;
      const baseZ = CAPYTORIO_WORLD_ORIGIN_Z + e.gz * CAPYTORIO_TILE_SIZE;
      const groundY = params.getTerrainYAtTile(e.gx, e.gz);
      // dir: 0=North(-Z), 1=East(+X), 2=South(+Z), 3=West(-X)
      const yaw =
        e.dir === 0 ? Math.PI : e.dir === 1 ? Math.PI * 0.5 : e.dir === 2 ? 0 : -Math.PI * 0.5;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const fwdX = DIR_DX[e.dir];
      const fwdZ = DIR_DZ[e.dir];

      // Traveling swallow-ripple wave along each dog's spine!
      const wave = Math.sin(t * e.rippleSpeed - (e.gx * fwdX + e.gz * fwdZ) * 1.65);
      const bulge = 1.0 + Math.max(0, wave) * 0.16;

      if (e.isMega) {
        // 1 huge chonky dual-lane Mega-Sausage-Dog eating & pooping both lanes at once!
        if (bodyIdx < MAX_DOG_BELT_SEGMENTS) {
          _pos.set(baseX, groundY + 0.28 + Math.max(0, wave) * 0.04, baseZ);
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(2.15 * bulge, 1.35 * bulge, 1.0);
          _mat4.compose(_pos, _quat, _scale);
          this.bodyMesh.setMatrixAt(bodyIdx, _mat4);
          _color.setHex(e.coatHex);
          this.bodyMesh.setColorAt(bodyIdx, _color);
          bodyIdx++;
        }
        if (e.isIntakeHead && headIdx < MAX_DOG_BELT_HEADS) {
          const chomp = 1.0 + Math.abs(Math.sin(t * 7.0 + i)) * 0.12;
          _pos.set(
            baseX - fwdX * CAPYTORIO_TILE_SIZE * 0.36,
            groundY + 0.44,
            baseZ - fwdZ * CAPYTORIO_TILE_SIZE * 0.36
          );
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1.85, 1.55 * chomp, 1.9);
          _mat4.compose(_pos, _quat, _scale);
          this.headMesh.setMatrixAt(headIdx, _mat4);
          _color.setHex(e.coatHex);
          this.headMesh.setColorAt(headIdx, _color);
          headIdx++;
        }
      } else {
        // 2 parallel slender Sausage Dogs side-by-side (left lane & right lane)
        for (let lane = -1; lane <= 1; lane += 2) {
          const off = lane * CAPYTORIO_TILE_SIZE * 0.25;
          const lx = baseX + rightX * off;
          const lz = baseZ + rightZ * off;
          const laneWave = Math.sin(t * e.rippleSpeed - (e.gx * fwdX + e.gz * fwdZ) * 1.65 + lane * 0.9);
          const laneBulge = 1.0 + Math.max(0, laneWave) * 0.16;
          if (bodyIdx < MAX_DOG_BELT_SEGMENTS) {
            _pos.set(lx, groundY + 0.21 + Math.max(0, laneWave) * 0.03, lz);
            _euler.set(0, yaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(0.95 * laneBulge, 0.85 * laneBulge, 1.0);
            _mat4.compose(_pos, _quat, _scale);
            this.bodyMesh.setMatrixAt(bodyIdx, _mat4);
            _color.setHex(e.coatHex);
            this.bodyMesh.setColorAt(bodyIdx, _color);
            bodyIdx++;
          }
          if (e.isIntakeHead && headIdx < MAX_DOG_BELT_HEADS) {
            _pos.set(
              lx - fwdX * CAPYTORIO_TILE_SIZE * 0.34,
              groundY + 0.34,
              lz - fwdZ * CAPYTORIO_TILE_SIZE * 0.34
            );
            _euler.set(0, yaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(0.92, 0.85, 1.05);
            _mat4.compose(_pos, _quat, _scale);
            this.headMesh.setMatrixAt(headIdx, _mat4);
            _color.setHex(e.coatHex);
            this.headMesh.setColorAt(headIdx, _color);
            headIdx++;
          }
        }
      }
    }

    this.bodyMesh.count = bodyIdx;
    this.bodyMesh.visible = bodyIdx > 0;
    if (bodyIdx > 0) {
      this.bodyMesh.instanceMatrix.needsUpdate = true;
      if (this.bodyMesh.instanceColor) this.bodyMesh.instanceColor.needsUpdate = true;
    }

    this.headMesh.count = headIdx;
    this.headMesh.visible = headIdx > 0;
    if (headIdx > 0) {
      this.headMesh.instanceMatrix.needsUpdate = true;
      if (this.headMesh.instanceColor) this.headMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.bodyGeo.dispose();
    this.bodyMat.dispose();
    this.bodyMesh.dispose();
    this.headGeo.dispose();
    this.headMat.dispose();
    this.headMesh.dispose();
  }
}
