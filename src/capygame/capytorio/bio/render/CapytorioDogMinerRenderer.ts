/**
 * Zero-allocation 3D renderer for Living Bio-World Dog Workforce & Tethered Sausage-Dog Miners:
 * - Physical catenary rope leash between Capybara and player-leashed Sausage Dog
 * - Golden nectar-silk leashes for single & multi-bee (2–3 bee) Mega-Dog herding
 * - Tethered Sausage-Dog Miners with animated tubular dorsal ripple waves & hitch collars
 * - Coiled wagging excess-length tail spirals behind Assemblers/Furnaces for ultra-long dogs
 * - Riding dorsal ripple ore chunks pushed via existing `CapytorioSharedItemPoolWriter`
 * - Floating "Needs Rested Dog" paw badges & belly-rub joy sparkles
 */

import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../../core/CapytorioData';
import type { CapytorioSharedItemPoolWriter } from '../../dogs/CapytorioDogContracts';
import {
  MAX_RIPPLE_ORE_CHUNKS,
  RIPPLE_ORE_ITEM_LIST,
  type BioDogWorkMachineLike,
  type CapytorioDogMinerSystem,
} from '../CapytorioDogMinerSystem';
import {
  getBioCrewProfileForSurface,
  isCapytorioDogPoweredVariant,
} from '../CapytorioBioContracts';
import {
  buildPenguinBeakGeometry,
  buildPenguinDarkFeaturesGeometry,
  buildPenguinHeadGeometry,
  buildPlanetCrewAccessoryGeometry,
  createPlanetCrewAccessoryMaterial,
  resolveBioPlanetAccessoryKind,
} from './CapytorioBioCrewGear';

const MAX_LEASH_SEGMENTS = 96;
const LEASH_SUBDIVS = 6;
const MAX_LEASH_VERTS = MAX_LEASH_SEGMENTS * LEASH_SUBDIVS * 2;
const MAX_MINER_DOG_SPINE_CAPSULES = 1024;
const MAX_VACANT_BADGES = 256;
const MAX_COIL_SEGMENTS = 512;
const MAX_MINER_HELMETS = 64;
const MAX_SCULPTED_DOGS = 128;
const MAX_JOY_SPARKLES = 256;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _euler = new THREE.Euler();

function mergeMinerParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (let i = 0; i < parts.length; i++) {
    const pos = parts[i].getAttribute('position');
    const idx = parts[i].getIndex();
    totalVerts += pos.count;
    totalIdx += idx ? idx.count : pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    const pos = g.getAttribute('position');
    let norm = g.getAttribute('normal');
    if (!norm) {
      g.computeVertexNormals();
      norm = g.getAttribute('normal');
    }
    for (let v = 0; v < pos.count; v++) {
      const dst = (vOff + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      normals[dst] = norm.getX(v);
      normals[dst + 1] = norm.getY(v);
      normals[dst + 2] = norm.getZ(v);
    }
    const idx = g.getIndex();
    if (idx) {
      for (let k = 0; k < idx.count; k++) indices[iOff + k] = vOff + idx.getX(k);
      iOff += idx.count;
    } else {
      for (let k = 0; k < pos.count; k++) indices[iOff + k] = vOff + k;
      iOff += pos.count;
    }
    vOff += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/** Builds a sculpted 3D floating paw silhouette (main palm pad + 4 toe beans) for vacant dog stations. */
function buildPawBadgeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const palm = new THREE.SphereGeometry(0.24, 9, 7);
  palm.scale(1.18, 0.92, 0.42);
  palm.translate(0, -0.06, 0);
  parts.push(palm);
  const toes: readonly [number, number][] = [
    [-0.24, 0.16],
    [-0.09, 0.27],
    [0.09, 0.27],
    [0.24, 0.16],
  ];
  for (const [tx, ty] of toes) {
    const toe = new THREE.SphereGeometry(0.095, 7, 5);
    toe.scale(0.95, 1.15, 0.45);
    toe.translate(tx, ty, 0);
    parts.push(toe);
  }
  return mergeMinerParts(parts);
}

/** Builds a sculpted dachshund snout + head silhouette matching wild Meadow Sausage Dogs. */
function buildSculptedDogHeadGeometry(): THREE.BufferGeometry {
  const cranium = new THREE.SphereGeometry(0.38, 10, 8);
  cranium.scale(0.92, 0.88, 1.1);
  const snout = new THREE.CylinderGeometry(0.13, 0.21, 0.42, 8);
  snout.rotateX(Math.PI * 0.5);
  snout.translate(0, -0.08, 0.36);
  return mergeMinerParts([cranium, snout]);
}

/** Builds paired floppy ears + glossy nose + eyes accent geometry in head-local space. */
function buildSculptedDogDarkFeaturesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const nose = new THREE.SphereGeometry(0.085, 7, 6);
  nose.translate(0, -0.05, 0.58);
  parts.push(nose);
  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.058, 6, 5);
    eye.translate(side * 0.18, 0.08, 0.26);
    parts.push(eye);
    const ear = new THREE.CapsuleGeometry(0.082, 0.22, 4, 6);
    ear.scale(0.55, 1.15, 1.12);
    ear.rotateZ(side * 0.32);
    ear.translate(side * 0.34, -0.08, -0.04);
    parts.push(ear);
  }
  return mergeMinerParts(parts);
}

export class CapytorioDogMinerRenderer {
  public readonly root = new THREE.Group();

  // Player rope leash + golden silk bee-herding leashes
  private readonly leashPositions = new Float32Array(MAX_LEASH_VERTS * 3);
  private readonly leashColors = new Float32Array(MAX_LEASH_VERTS * 3);
  private readonly leashGeo = new THREE.BufferGeometry();
  private readonly leashMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
  });
  private readonly leashLines: THREE.LineSegments;

  // Instanced tubular segments for tethered Sausage-Dog Miners + player-leashed dog + coiled tails
  private readonly segGeo = new THREE.SphereGeometry(0.42, 10, 8);
  private readonly segMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.06,
  });
  private readonly segMesh: THREE.InstancedMesh;

  // Sculpted dachshund head+snout & dark floppy-ear/nose/eye accents for leashed & tethered dogs
  private readonly headGeo = buildSculptedDogHeadGeometry();
  private readonly headMesh: THREE.InstancedMesh;
  private readonly darkFeatGeo = buildSculptedDogDarkFeaturesGeometry();
  private readonly darkFeatMat = new THREE.MeshStandardMaterial({
    color: 0x2c1608,
    roughness: 0.55,
    metalness: 0.08,
  });
  private readonly darkFeatMesh: THREE.InstancedMesh;
  private readonly pawGeo = new THREE.SphereGeometry(0.11, 6, 5);
  private readonly pawMesh: THREE.InstancedMesh;

  // Coiled excess-length tail rings behind Assemblers & Furnaces for ultra-long dogs!
  private readonly coilMesh: THREE.InstancedMesh;

  // Floating amber paw badges above vacant dog-powered machines needing a rested dog
  private readonly badgeGeo = buildPawBadgeGeometry();
  private readonly badgeMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.9,
  });
  private readonly badgeMesh: THREE.InstancedMesh;

  // Warm golden joy sparkles orbiting belly-rubbed / honey-glazed working dogs
  private readonly sparkleGeo = new THREE.OctahedronGeometry(0.13, 0);
  private readonly sparkleMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.9,
  });
  private readonly sparkleMesh: THREE.InstancedMesh;

  // Translucent cyan glass EVA space helmets for orbital space_platform crews
  private readonly helmetGeo = new THREE.SphereGeometry(0.62, 10, 8);
  private readonly helmetMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  private readonly helmetMesh: THREE.InstancedMesh;

  // Penguin World tuxedo head/flippers/orange beak/snowy belly + Lava/Swamp/Zappy planet headwear
  private readonly penguinHeadGeo = buildPenguinHeadGeometry();
  private readonly penguinDarkFeatGeo = buildPenguinDarkFeaturesGeometry();
  private readonly penguinBeakGeo = buildPenguinBeakGeometry();
  private readonly penguinBeakMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.42,
    metalness: 0.08,
  });
  private readonly penguinBeakMesh: THREE.InstancedMesh;
  private readonly penguinBellyGeo = new THREE.SphereGeometry(0.32, 10, 8);
  private readonly penguinBellyMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.65,
    metalness: 0.02,
  });
  private readonly penguinBellyMesh: THREE.InstancedMesh;
  private readonly pawMat = new THREE.MeshStandardMaterial({
    color: 0x2c1608,
    roughness: 0.65,
    metalness: 0.05,
  });
  private readonly lavaGearGeo = buildPlanetCrewAccessoryGeometry('lava');
  private readonly swampGearGeo = buildPlanetCrewAccessoryGeometry('swamp');
  private readonly zappyGearGeo = buildPlanetCrewAccessoryGeometry('zappy');
  private readonly lavaGearMat = createPlanetCrewAccessoryMaterial('lava');
  private readonly swampGearMat = createPlanetCrewAccessoryMaterial('swamp');
  private readonly zappyGearMat = createPlanetCrewAccessoryMaterial('zappy');
  private readonly planetGearMesh: THREE.InstancedMesh;

  private readonly centerScratch = { x: 0, y: 0, z: 0 };
  private lastAppliedSurfaceId = '';
  private disposed = false;

  public lastRenderedHelmetCount = 0;
  public lastRenderedPenguinBellyCount = 0;
  public lastRenderedPlanetGearCount = 0;

  constructor() {
    this.root.name = 'CapytorioDogMinerRenderer';
    this.segGeo.scale(0.95, 0.84, 1.32);
    this.pawGeo.scale(1.0, 0.55, 1.35);
    this.penguinBellyGeo.scale(0.86, 1.14, 0.72);

    this.leashGeo.setAttribute('position', new THREE.BufferAttribute(this.leashPositions, 3));
    this.leashGeo.setAttribute('color', new THREE.BufferAttribute(this.leashColors, 3));
    this.leashGeo.setDrawRange(0, 0);
    this.leashLines = new THREE.LineSegments(this.leashGeo, this.leashMat);
    this.leashLines.frustumCulled = false;
    this.root.add(this.leashLines);

    this.segMesh = new THREE.InstancedMesh(
      this.segGeo,
      this.segMat,
      MAX_MINER_DOG_SPINE_CAPSULES
    );
    this.segMesh.frustumCulled = false;
    this.segMesh.count = 0;
    this.segMesh.castShadow = true;
    this.segMesh.receiveShadow = true;
    this.root.add(this.segMesh);

    this.headMesh = new THREE.InstancedMesh(this.headGeo, this.segMat, MAX_SCULPTED_DOGS);
    this.headMesh.frustumCulled = false;
    this.headMesh.count = 0;
    this.headMesh.castShadow = true;
    this.headMesh.receiveShadow = true;
    this.root.add(this.headMesh);

    this.darkFeatMesh = new THREE.InstancedMesh(this.darkFeatGeo, this.darkFeatMat, MAX_SCULPTED_DOGS);
    this.darkFeatMesh.frustumCulled = false;
    this.darkFeatMesh.count = 0;
    this.root.add(this.darkFeatMesh);

    this.pawMesh = new THREE.InstancedMesh(this.pawGeo, this.pawMat, MAX_SCULPTED_DOGS * 4);
    this.pawMesh.frustumCulled = false;
    this.pawMesh.count = 0;
    this.root.add(this.pawMesh);

    this.coilMesh = new THREE.InstancedMesh(this.segGeo, this.segMat, MAX_COIL_SEGMENTS);
    this.coilMesh.frustumCulled = false;
    this.coilMesh.count = 0;
    this.coilMesh.castShadow = true;
    this.root.add(this.coilMesh);

    this.badgeMesh = new THREE.InstancedMesh(this.badgeGeo, this.badgeMat, MAX_VACANT_BADGES);
    this.badgeMesh.frustumCulled = false;
    this.badgeMesh.count = 0;
    this.root.add(this.badgeMesh);

    this.sparkleMesh = new THREE.InstancedMesh(this.sparkleGeo, this.sparkleMat, MAX_JOY_SPARKLES);
    this.sparkleMesh.frustumCulled = false;
    this.sparkleMesh.count = 0;
    this.root.add(this.sparkleMesh);

    this.helmetMesh = new THREE.InstancedMesh(this.helmetGeo, this.helmetMat, MAX_MINER_HELMETS);
    this.helmetMesh.frustumCulled = false;
    this.helmetMesh.count = 0;
    this.helmetMesh.visible = false;
    this.helmetMesh.castShadow = false;
    this.helmetMesh.receiveShadow = false;
    this.helmetMesh.renderOrder = 3;
    this.root.add(this.helmetMesh);

    this.penguinBeakMesh = new THREE.InstancedMesh(
      this.penguinBeakGeo,
      this.penguinBeakMat,
      MAX_SCULPTED_DOGS
    );
    this.penguinBeakMesh.frustumCulled = false;
    this.penguinBeakMesh.count = 0;
    this.penguinBeakMesh.visible = false;
    this.root.add(this.penguinBeakMesh);

    this.penguinBellyMesh = new THREE.InstancedMesh(
      this.penguinBellyGeo,
      this.penguinBellyMat,
      MAX_SCULPTED_DOGS
    );
    this.penguinBellyMesh.frustumCulled = false;
    this.penguinBellyMesh.count = 0;
    this.penguinBellyMesh.visible = false;
    this.root.add(this.penguinBellyMesh);

    this.planetGearMesh = new THREE.InstancedMesh(
      this.lavaGearGeo,
      this.lavaGearMat,
      MAX_SCULPTED_DOGS
    );
    this.planetGearMesh.frustumCulled = false;
    this.planetGearMesh.count = 0;
    this.planetGearMesh.visible = false;
    this.root.add(this.planetGearMesh);
  }

  private writeLeashCurve(
    vertIdx: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    r: number,
    g: number,
    b: number
  ): number {
    if (vertIdx + LEASH_SUBDIVS * 2 > MAX_LEASH_VERTS) return vertIdx;
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const sag = Math.min(0.65, Math.hypot(dx, dz) * 0.14 + 0.08);
    for (let s = 0; s < LEASH_SUBDIVS; s++) {
      const t0 = s / LEASH_SUBDIVS;
      const t1 = (s + 1) / LEASH_SUBDIVS;
      const sag0 = 4 * t0 * (1 - t0) * sag;
      const sag1 = 4 * t1 * (1 - t1) * sag;
      const o = vertIdx * 3;
      this.leashPositions[o] = ax + dx * t0;
      this.leashPositions[o + 1] = ay + dy * t0 - sag0;
      this.leashPositions[o + 2] = az + dz * t0;
      this.leashPositions[o + 3] = ax + dx * t1;
      this.leashPositions[o + 4] = ay + dy * t1 - sag1;
      this.leashPositions[o + 5] = az + dz * t1;
      this.leashColors[o] = r;
      this.leashColors[o + 1] = g;
      this.leashColors[o + 2] = b;
      this.leashColors[o + 3] = r;
      this.leashColors[o + 4] = g;
      this.leashColors[o + 5] = b;
      vertIdx += 2;
    }
    return vertIdx;
  }

  public sync(params: {
    system: CapytorioDogMinerSystem;
    machines: Iterable<BioDogWorkMachineLike & { type?: string }>;
    heroLx: number;
    heroLy: number;
    heroLz: number;
    timeSec: number;
    dogWorkShiftsEnabled: boolean;
    hasNativeKennels: boolean;
    getMachineCenterWorld: (m: BioDogWorkMachineLike, out: { x: number; y: number; z: number }) => void;
    getTerrainYAtLocal: (lx: number, lz: number) => number;
    itemPoolWriter?: CapytorioSharedItemPoolWriter | null;
    surfaceId?: string;
  }): void {
    if (this.disposed) return;

    const {
      system,
      machines,
      heroLx,
      heroLy,
      heroLz,
      timeSec,
      dogWorkShiftsEnabled,
      hasNativeKennels,
      getMachineCenterWorld,
      getTerrainYAtLocal,
      itemPoolWriter,
    } = params;

    const safeTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
    const resolvedSurfaceId = params.surfaceId ?? 'capys_world';
    const profile = getBioCrewProfileForSurface(resolvedSurfaceId);
    const isPenguinWorld = profile.isPenguinBody;
    const planetAccKind = resolveBioPlanetAccessoryKind(resolvedSurfaceId);
    if (resolvedSurfaceId !== this.lastAppliedSurfaceId) {
      this.lastAppliedSurfaceId = resolvedSurfaceId;
      this.segMat.emissive.setHex(profile.stripeEmissiveHex);
      this.segMat.emissiveIntensity = profile.emissiveIntensity;
      this.pawMat.color.setHex(profile.pawHex);
      this.headMesh.geometry = isPenguinWorld ? this.penguinHeadGeo : this.headGeo;
      this.darkFeatMesh.geometry = isPenguinWorld ? this.penguinDarkFeatGeo : this.darkFeatGeo;
      if (planetAccKind === 'lava') {
        this.planetGearMesh.geometry = this.lavaGearGeo;
        this.planetGearMesh.material = this.lavaGearMat;
      } else if (planetAccKind === 'swamp') {
        this.planetGearMesh.geometry = this.swampGearGeo;
        this.planetGearMesh.material = this.swampGearMat;
      } else if (planetAccKind === 'zappy') {
        this.planetGearMesh.geometry = this.zappyGearGeo;
        this.planetGearMesh.material = this.zappyGearMat;
      }
    }

    let leashVertIdx = 0;
    let segIdx = 0;
    let headIdx = 0;
    let pawIdx = 0;
    let coilIdx = 0;
    let badgeIdx = 0;
    let sparkleIdx = 0;
    let helmetIdx = 0;
    let penguinBeakIdx = 0;
    let penguinBellyIdx = 0;
    let planetGearIdx = 0;

    // 1. Player physical rope leash + trailing sculpted Sausage Dog (or waddling Penguin on Penguin World)!
    if (system.heroLeashedDog) {
      const ld = system.heroLeashedDog;
      const hx = CAPYTORIO_WORLD_ORIGIN_X + heroLx;
      const hz = CAPYTORIO_WORLD_ORIGIN_Z + heroLz;
      const dx = CAPYTORIO_WORLD_ORIGIN_X + ld.lx;
      const dz = CAPYTORIO_WORLD_ORIGIN_Z + ld.lz;
      const hy = heroLy + 0.95;
      const dy = ld.ly + 0.45;
      leashVertIdx = this.writeLeashCurve(leashVertIdx, hx, hy, hz, dx, dy, dz, 0.95, 0.72, 0.22);

      // Draw trailing sausage dog segments + colored bandana collar + sculpted head/ears/paws
      const visSegs = Math.min(24, Math.max(3, ld.bodySegments + 2));
      const sinY = Math.sin(ld.yaw);
      const cosY = Math.cos(ld.yaw);
      const rightX = cosY;
      const rightZ = -sinY;
      for (let s = 0; s < visSegs && segIdx < MAX_MINER_DOG_SPINE_CAPSULES; s++) {
        const backDist = s * 0.52;
        const sx = ld.lx - sinY * backDist;
        const sz = ld.lz - cosY * backDist;
        const groundY = getTerrainYAtLocal(sx, sz);
        const sy = groundY + 0.42 + Math.abs(Math.sin(safeTimeSec * 8 + s * 0.6)) * 0.08;
        _pos.set(CAPYTORIO_WORLD_ORIGIN_X + sx, sy, CAPYTORIO_WORLD_ORIGIN_Z + sz);
        _euler.set(0, ld.yaw, 0);
        _quat.setFromEuler(_euler);
        if (s === 0 && headIdx < MAX_SCULPTED_DOGS) {
          _pos.y = sy + (isPenguinWorld ? 0.34 : 0.1);
          _scale.set(1.06, 1.04, 1.06);
          _mat4.compose(_pos, _quat, _scale);
          this.headMesh.setMatrixAt(headIdx, _mat4);
          _color.setHex(profile.coatHex);
          this.headMesh.setColorAt(headIdx, _color);
          this.darkFeatMesh.setMatrixAt(headIdx, _mat4);
          headIdx++;
          if (profile.wearsSpaceHelmet && helmetIdx < MAX_MINER_HELMETS) {
            _scale.set(1.05, 1.05, 1.05);
            _mat4.compose(_pos, _quat, _scale);
            this.helmetMesh.setMatrixAt(helmetIdx++, _mat4);
          } else if (planetAccKind && planetGearIdx < MAX_SCULPTED_DOGS) {
            _scale.set(1.38, 1.38, 1.38);
            _mat4.compose(_pos, _quat, _scale);
            this.planetGearMesh.setMatrixAt(planetGearIdx++, _mat4);
          }
          if (isPenguinWorld && penguinBeakIdx < MAX_SCULPTED_DOGS) {
            _pos.set(
              CAPYTORIO_WORLD_ORIGIN_X + sx + sinY * 0.34,
              sy + 0.28,
              CAPYTORIO_WORLD_ORIGIN_Z + sz + cosY * 0.34
            );
            _scale.set(1.22, 1.05, 1.25);
            _mat4.compose(_pos, _quat, _scale);
            this.penguinBeakMesh.setMatrixAt(penguinBeakIdx++, _mat4);
            if (penguinBellyIdx < MAX_SCULPTED_DOGS) {
              _pos.set(
                CAPYTORIO_WORLD_ORIGIN_X + sx + sinY * 0.16,
                sy - 0.04,
                CAPYTORIO_WORLD_ORIGIN_Z + sz + cosY * 0.16
              );
              _scale.set(1.02, 1.05, 0.96);
              _mat4.compose(_pos, _quat, _scale);
              this.penguinBellyMesh.setMatrixAt(penguinBellyIdx++, _mat4);
            }
          }
          continue;
        }
        const sc = s === 1 ? 1.05 : 0.96;
        _scale.set(sc, sc, sc);
        _mat4.compose(_pos, _quat, _scale);
        this.segMesh.setMatrixAt(segIdx, _mat4);
        _color.setHex(s === 1 ? ld.bandanaColorHex : profile.coatHex);
        this.segMesh.setColorAt(segIdx, _color);
        segIdx++;
        if ((s === 1 || s === visSegs - 1) && pawIdx + 2 <= MAX_SCULPTED_DOGS * 4) {
          for (let side = -1; side <= 1; side += 2) {
            const trot = Math.sin(safeTimeSec * 9 + s + side) * 0.09;
            _pos.set(
              CAPYTORIO_WORLD_ORIGIN_X + sx + rightX * side * 0.28 + sinY * trot,
              groundY + 0.07,
              CAPYTORIO_WORLD_ORIGIN_Z + sz + rightZ * side * 0.28 + cosY * trot
            );
            _scale.set(1, 1, 1);
            _mat4.compose(_pos, _quat, _scale);
            this.pawMesh.setMatrixAt(pawIdx++, _mat4);
          }
        }
      }
    }

    // 2. Golden nectar-silk Bee Dog-Herding leashes (including 2–3 bee mega-dog teams!)
    for (let i = 0; i < system.beeHerdingTethers.length; i++) {
      const t = system.beeHerdingTethers[i];
      if (!t.active) continue;
      for (let b = 0; b < t.beeCount; b++) {
        const spread = (b - (t.beeCount - 1) * 0.5) * 0.55;
        leashVertIdx = this.writeLeashCurve(
          leashVertIdx,
          CAPYTORIO_WORLD_ORIGIN_X + t.beeLx + spread,
          t.beeLy,
          CAPYTORIO_WORLD_ORIGIN_Z + t.beeLz,
          CAPYTORIO_WORLD_ORIGIN_X + t.dogLx,
          t.dogLy + 0.4,
          CAPYTORIO_WORLD_ORIGIN_Z + t.dogLz,
          0.98,
          0.86,
          0.25
        );
      }
    }

    // 3. Tethered Sausage-Dog Miners (rippling tubular backs!), Coiled Ultra-Long Workshop Tails,
    //    Belly-Rub Joy Sparkles, and Vacant "Needs Rested Dog" Paw Badges!
    for (const m of machines) {
      const a = system.getAssignment(m.id);
      if (!a) {
        if (
          dogWorkShiftsEnabled &&
          hasNativeKennels &&
          isCapytorioDogPoweredVariant(m.variantItemId, m.quality) &&
          badgeIdx < MAX_VACANT_BADGES
        ) {
          getMachineCenterWorld(m, this.centerScratch);
          const bob = Math.sin(safeTimeSec * 3.8 + m.id) * 0.22;
          _pos.set(
            CAPYTORIO_WORLD_ORIGIN_X + this.centerScratch.x,
            this.centerScratch.y + 3.25 + bob,
            CAPYTORIO_WORLD_ORIGIN_Z + this.centerScratch.z
          );
          _euler.set(0, safeTimeSec * 1.4 + m.id, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1.15, 1.15, 1.15);
          _mat4.compose(_pos, _quat, _scale);
          this.badgeMesh.setMatrixAt(badgeIdx++, _mat4);
        }
        continue;
      }

      getMachineCenterWorld(m, this.centerScratch);
      const buttLx = this.centerScratch.x;
      const buttLz = this.centerScratch.z;

      // Subtle orbiting golden belly-rub / honey-glaze joy sparkles above boosted dogs
      if (a.honeyGlazeSec > 0 && sparkleIdx + 3 <= MAX_JOY_SPARKLES) {
        for (let sp = 0; sp < 3; sp++) {
          const ang = safeTimeSec * 2.8 + m.id * 1.3 + (sp * Math.PI * 2) / 3;
          const rise = ((safeTimeSec * 0.75 + sp * 0.33 + m.id * 0.17) % 1) * 1.15;
          _pos.set(
            CAPYTORIO_WORLD_ORIGIN_X + buttLx + Math.cos(ang) * 0.95,
            this.centerScratch.y + 1.15 + rise,
            CAPYTORIO_WORLD_ORIGIN_Z + buttLz + Math.sin(ang) * 0.95
          );
          _euler.set(ang, ang * 1.4, 0);
          _quat.setFromEuler(_euler);
          const sc = 0.75 + Math.sin(rise * Math.PI) * 0.55;
          _scale.set(sc, sc, sc);
          _mat4.compose(_pos, _quat, _scale);
          this.sparkleMesh.setMatrixAt(sparkleIdx++, _mat4);
        }
      }

      const isDrillMachine =
        m.variantItemId !== 'offshore_pump' &&
        m.variantItemId !== 'pumpjack' &&
        (m.type === 'drill' ||
          m.variantItemId === 'burner_mining_drill' ||
          m.variantItemId === 'electric_mining_drill' ||
          m.variantItemId === 'big_mining_drill');

      if (a.isMiner && !isDrillMachine) {
        // Draw articulated stretching Sausage-Dog Miner from sculpted head to butt hitch post with dorsal ripples!
        const nodeCount = Math.min(28, Math.max(10, a.bodySegments + 6));
        const perpX = -(buttLz - a.minerHeadLz);
        const perpZ = buttLx - a.minerHeadLx;
        const spanLen = Math.max(0.5, Math.hypot(perpX, perpZ));
        const nPerpX = perpX / spanLen;
        const nPerpZ = perpZ / spanLen;
        const bendAmp = Math.sin(a.minerWavePhase * 0.35 + m.id) * 0.72;
        const coatHex =
          a.honeyGlazeSec > 0
            ? 0xf59e0b
            : a.dogQuality === 'legendary'
              ? 0xfbbf24
              : a.dogQuality === 'epic'
                ? 0xc084fc
                : a.dogQuality === 'rare'
                  ? 0x60a5fa
                  : a.dogQuality === 'uncommon'
                    ? 0x4ade80
                    : profile.coatHex;

        for (let ni = 0; ni < nodeCount && segIdx < MAX_MINER_DOG_SPINE_CAPSULES; ni++) {
          const s = ni / (nodeCount - 1);
          const invS = 1 - s;
          const arch = 4 * s * invS * bendAmp;
          const lx = a.minerHeadLx * invS + buttLx * s + nPerpX * arch;
          const lz = a.minerHeadLz * invS + buttLz * s + nPerpZ * arch;
          const rippleWave = 0.24 * Math.sin(s * 14.0 - a.minerWavePhase * 2.2);
          const groundY = getTerrainYAtLocal(lx, lz);
          const ly = groundY + 0.44 + Math.max(0, rippleWave);
          const yaw = Math.atan2(buttLx - a.minerHeadLx, buttLz - a.minerHeadLz);

          _pos.set(CAPYTORIO_WORLD_ORIGIN_X + lx, ly, CAPYTORIO_WORLD_ORIGIN_Z + lz);
          if (ni === 0 && headIdx < MAX_SCULPTED_DOGS) {
            const headYaw = yaw + Math.PI;
            const sinH = Math.sin(headYaw);
            const cosH = Math.cos(headYaw);
            _euler.set(0.12, headYaw, 0);
            _quat.setFromEuler(_euler);
            _pos.y = ly + (isPenguinWorld ? 0.36 : 0.1);
            _scale.set(1.18, 1.12, 1.18);
            _mat4.compose(_pos, _quat, _scale);
            this.headMesh.setMatrixAt(headIdx, _mat4);
            _color.setHex(coatHex);
            this.headMesh.setColorAt(headIdx, _color);
            this.darkFeatMesh.setMatrixAt(headIdx, _mat4);
            headIdx++;
            if (profile.wearsSpaceHelmet && helmetIdx < MAX_MINER_HELMETS) {
              _scale.set(1.18, 1.18, 1.18);
              _mat4.compose(_pos, _quat, _scale);
              this.helmetMesh.setMatrixAt(helmetIdx++, _mat4);
            } else if (planetAccKind && planetGearIdx < MAX_SCULPTED_DOGS) {
              _scale.set(1.52, 1.52, 1.52);
              _mat4.compose(_pos, _quat, _scale);
              this.planetGearMesh.setMatrixAt(planetGearIdx++, _mat4);
            }
            if (isPenguinWorld && penguinBeakIdx < MAX_SCULPTED_DOGS) {
              _pos.set(
                CAPYTORIO_WORLD_ORIGIN_X + lx + sinH * 0.38,
                ly + 0.30,
                CAPYTORIO_WORLD_ORIGIN_Z + lz + cosH * 0.38
              );
              _scale.set(1.32, 1.12, 1.35);
              _mat4.compose(_pos, _quat, _scale);
              this.penguinBeakMesh.setMatrixAt(penguinBeakIdx++, _mat4);
              if (penguinBellyIdx < MAX_SCULPTED_DOGS) {
                _pos.set(
                  CAPYTORIO_WORLD_ORIGIN_X + lx + sinH * 0.18,
                  ly - 0.04,
                  CAPYTORIO_WORLD_ORIGIN_Z + lz + cosH * 0.18
                );
                _scale.set(1.12, 1.12, 1.05);
                _mat4.compose(_pos, _quat, _scale);
                this.penguinBellyMesh.setMatrixAt(penguinBellyIdx++, _mat4);
              }
            }
            continue;
          }
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          const bulge = 1.0 + Math.max(0, rippleWave) * 1.1;
          const radScale = ni === nodeCount - 1 ? 1.1 : bulge;
          _scale.set(radScale, radScale, 1.15);
          _mat4.compose(_pos, _quat, _scale);
          this.segMesh.setMatrixAt(segIdx, _mat4);
          _color.setHex(ni === 1 || ni === nodeCount - 1 ? a.bandanaColorHex : coatHex);
          this.segMesh.setColorAt(segIdx, _color);
          segIdx++;
          if ((ni === 2 || ni === nodeCount - 2) && pawIdx + 2 <= MAX_SCULPTED_DOGS * 4) {
            for (let side = -1; side <= 1; side += 2) {
              _pos.set(
                CAPYTORIO_WORLD_ORIGIN_X + lx + nPerpX * side * 0.3,
                groundY + 0.07,
                CAPYTORIO_WORLD_ORIGIN_Z + lz + nPerpZ * side * 0.3
              );
              _scale.set(1.05, 1.05, 1.05);
              _mat4.compose(_pos, _quat, _scale);
              this.pawMesh.setMatrixAt(pawIdx++, _mat4);
            }
          }
        }
      } else if (!a.isMiner && !isDrillMachine && a.bodySegments >= 6) {
        // Cozy coiled wagging tail spiral behind Assemblers/Furnaces for long marathon-shift dogs!
        const extraSegs = Math.min(20, Math.floor((a.bodySegments - 4) * 0.5));
        for (let c = 0; c < extraSegs && coilIdx < MAX_COIL_SEGMENTS; c++) {
          const t = c / Math.max(1, extraSegs);
          const ang = t * Math.PI * 3.5 + safeTimeSec * 0.5;
          const rad = 0.55 + t * 0.95;
          const cx = buttLx + Math.cos(ang) * rad;
          const cz = buttLz - 1.25 + Math.sin(ang) * rad;
          const cy = getTerrainYAtLocal(cx, cz) + 0.34 + t * 0.14;
          _pos.set(CAPYTORIO_WORLD_ORIGIN_X + cx, cy, CAPYTORIO_WORLD_ORIGIN_Z + cz);
          _euler.set(0, -ang, 0);
          _quat.setFromEuler(_euler);
          _scale.set(0.75, 0.65, 0.95);
          _mat4.compose(_pos, _quat, _scale);
          this.coilMesh.setMatrixAt(coilIdx, _mat4);
          _color.setHex(c === 0 ? a.bandanaColorHex : profile.coatHex);
          this.coilMesh.setColorAt(coilIdx, _color);
          coilIdx++;
        }
      }
    }

    // 4. Push riding dorsal ripple ore chunks into the shared zero-draw-call 3D item pool!
    if (itemPoolWriter && system.activeRippleChunkCount > 0) {
      for (let i = 0; i < MAX_RIPPLE_ORE_CHUNKS; i++) {
        if (system.chunkActive[i] === 0) continue;
        const itemId = RIPPLE_ORE_ITEM_LIST[system.chunkItemIdx[i]] ?? 'iron_ore';
        itemPoolWriter.pushItemInstance(
          itemId,
          CAPYTORIO_WORLD_ORIGIN_X + system.chunkWorldX[i],
          system.chunkWorldY[i],
          CAPYTORIO_WORLD_ORIGIN_Z + system.chunkWorldZ[i],
          0.18 * Math.sin(safeTimeSec * 5 + i),
          safeTimeSec * 1.4 + i,
          0,
          0.95
        );
      }
    }

    this.leashGeo.setDrawRange(0, leashVertIdx);
    this.leashLines.visible = leashVertIdx > 0;
    if (leashVertIdx > 0) {
      (this.leashGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.leashGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }

    this.segMesh.count = segIdx;
    this.segMesh.visible = segIdx > 0;
    if (segIdx > 0) {
      this.segMesh.instanceMatrix.needsUpdate = true;
      if (this.segMesh.instanceColor) this.segMesh.instanceColor.needsUpdate = true;
    }

    this.headMesh.count = headIdx;
    this.headMesh.visible = headIdx > 0;
    if (headIdx > 0) {
      this.headMesh.instanceMatrix.needsUpdate = true;
      if (this.headMesh.instanceColor) this.headMesh.instanceColor.needsUpdate = true;
    }

    this.darkFeatMesh.count = headIdx;
    this.darkFeatMesh.visible = headIdx > 0;
    if (headIdx > 0) this.darkFeatMesh.instanceMatrix.needsUpdate = true;

    this.pawMesh.count = pawIdx;
    this.pawMesh.visible = pawIdx > 0;
    if (pawIdx > 0) this.pawMesh.instanceMatrix.needsUpdate = true;

    this.coilMesh.count = coilIdx;
    this.coilMesh.visible = coilIdx > 0;
    if (coilIdx > 0) {
      this.coilMesh.instanceMatrix.needsUpdate = true;
      if (this.coilMesh.instanceColor) this.coilMesh.instanceColor.needsUpdate = true;
    }

    this.badgeMesh.count = badgeIdx;
    this.badgeMesh.visible = badgeIdx > 0;
    if (badgeIdx > 0) this.badgeMesh.instanceMatrix.needsUpdate = true;

    this.sparkleMesh.count = sparkleIdx;
    this.sparkleMesh.visible = sparkleIdx > 0;
    if (sparkleIdx > 0) this.sparkleMesh.instanceMatrix.needsUpdate = true;

    this.lastRenderedHelmetCount = helmetIdx;
    this.helmetMesh.count = helmetIdx;
    this.helmetMesh.visible = helmetIdx > 0;
    if (helmetIdx > 0) this.helmetMesh.instanceMatrix.needsUpdate = true;

    this.penguinBeakMesh.count = penguinBeakIdx;
    this.penguinBeakMesh.visible = penguinBeakIdx > 0;
    if (penguinBeakIdx > 0) this.penguinBeakMesh.instanceMatrix.needsUpdate = true;

    this.lastRenderedPenguinBellyCount = penguinBellyIdx;
    this.penguinBellyMesh.count = penguinBellyIdx;
    this.penguinBellyMesh.visible = penguinBellyIdx > 0;
    if (penguinBellyIdx > 0) this.penguinBellyMesh.instanceMatrix.needsUpdate = true;

    this.lastRenderedPlanetGearCount = planetGearIdx;
    this.planetGearMesh.count = planetGearIdx;
    this.planetGearMesh.visible = planetGearIdx > 0;
    if (planetGearIdx > 0) this.planetGearMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.leashGeo.dispose();
    this.leashMat.dispose();
    this.segGeo.dispose();
    this.segMat.dispose();
    this.segMesh.dispose();
    this.headGeo.dispose();
    this.penguinHeadGeo.dispose();
    this.headMesh.dispose();
    this.darkFeatGeo.dispose();
    this.penguinDarkFeatGeo.dispose();
    this.darkFeatMat.dispose();
    this.darkFeatMesh.dispose();
    this.pawGeo.dispose();
    this.pawMat.dispose();
    this.pawMesh.dispose();
    this.coilMesh.dispose();
    this.badgeGeo.dispose();
    this.badgeMat.dispose();
    this.badgeMesh.dispose();
    this.sparkleGeo.dispose();
    this.sparkleMat.dispose();
    this.sparkleMesh.dispose();
    this.helmetGeo.dispose();
    this.helmetMat.dispose();
    this.helmetMesh.dispose();
    this.penguinBeakGeo.dispose();
    this.penguinBeakMat.dispose();
    this.penguinBeakMesh.dispose();
    this.penguinBellyGeo.dispose();
    this.penguinBellyMat.dispose();
    this.penguinBellyMesh.dispose();
    this.lavaGearGeo.dispose();
    this.swampGearGeo.dispose();
    this.zappyGearGeo.dispose();
    this.lavaGearMat.dispose();
    this.swampGearMat.dispose();
    this.zappyGearMat.dispose();
    this.planetGearMesh.dispose();
  }
}
