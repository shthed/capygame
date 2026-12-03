/**
 * Pooled, zero-per-frame-allocation Three.js renderer for Capytorio Milestone 2
 * Non-Lethal Sausage Dogs, Permanent 4x4 Kennels, and Turret/Boop VFX.
 *
 * - Reuses `CapytorioSharedItemPoolWriter` for all stolen items carried along dog spines
 *   (zero duplicate item geometries or extra draw calls).
 * - Positions `this.root` at `(0, 0, 0)` and applies `DOG_WORLD_ORIGIN_X` (`1200`) /
 *   `DOG_WORLD_ORIGIN_Z` (`0`) consistently across all instanced meshes and pushed items.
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
} from '../physics/QuadrupedGaitSolver';
import {
  DOG_WORLD_ORIGIN_X,
  DOG_WORLD_ORIGIN_Z,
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

const MAX_TORSO_INSTANCES = MAX_SAUSAGE_DOGS * 32;
const MAX_EAR_INSTANCES = MAX_SAUSAGE_DOGS * 2;
const MAX_LEG_INSTANCES = MAX_SAUSAGE_DOGS * 4;
const MAX_ZZZ_INSTANCES = MAX_SAUSAGE_DOG_KENNELS * 3;
const MAX_CULL_DIST_METERS = 340;
const MAX_CULL_DIST_SQ = MAX_CULL_DIST_METERS * MAX_CULL_DIST_METERS;
const SUBMERGED_Y_THRESHOLD = -0.35;

// Module-scoped zero-alloc scratch objects
const _dummy = new THREE.Object3D();
_dummy.rotation.order = 'YXZ';
const _color = new THREE.Color();
const _limbPose: RealisticLimbPose = {
  hipPitch: 0,
  kneePitch: 0,
  anklePitch: 0,
  hipDropFactor: 1,
  suspensionBounce: 0,
  pelvicRoll: 0,
};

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
  private readonly earMesh: THREE.InstancedMesh;
  private readonly torsoMesh: THREE.InstancedMesh;
  private readonly legMesh: THREE.InstancedMesh;
  private readonly tailMesh: THREE.InstancedMesh;

  private readonly kennelBaseMesh: THREE.InstancedMesh;
  private readonly kennelRoofMesh: THREE.InstancedMesh;
  private readonly kennelDoorMesh: THREE.InstancedMesh;
  private readonly kennelZzzMesh: THREE.InstancedMesh;

  private readonly muzzleMesh: THREE.InstancedMesh;
  private readonly flameMesh: THREE.InstancedMesh;
  private readonly boopRingMesh: THREE.InstancedMesh;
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

    // --- Sausage Dog Geometries & Materials ---
    const headGeo = new THREE.BoxGeometry(0.56, 0.44, 0.62);
    const snoutGeo = new THREE.BoxGeometry(0.32, 0.24, 0.46);
    const earGeo = new THREE.BoxGeometry(0.14, 0.36, 0.24);
    const torsoGeo = new THREE.CapsuleGeometry(0.30, 0.60, 4, 8);
    torsoGeo.rotateX(Math.PI * 0.5);
    const legGeo = new THREE.BoxGeometry(0.15, 0.34, 0.17);
    const tailGeo = new THREE.BoxGeometry(0.12, 0.12, 0.46);

    const coatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
    });
    const darkFurMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      roughness: 0.78,
      metalness: 0.02,
    });

    this.headMesh = this.makeInstanced(headGeo, coatMat, MAX_SAUSAGE_DOGS, 'SausageDogHeads', true);
    this.snoutMesh = this.makeInstanced(snoutGeo, darkFurMat, MAX_SAUSAGE_DOGS, 'SausageDogSnouts');
    this.earMesh = this.makeInstanced(earGeo, darkFurMat, MAX_EAR_INSTANCES, 'SausageDogEars');
    this.torsoMesh = this.makeInstanced(torsoGeo, coatMat, MAX_TORSO_INSTANCES, 'SausageDogTorsoSegments', true);
    this.legMesh = this.makeInstanced(legGeo, darkFurMat, MAX_LEG_INSTANCES, 'SausageDogLegs');
    this.tailMesh = this.makeInstanced(tailGeo, coatMat, MAX_SAUSAGE_DOGS, 'SausageDogTails', true);

    // --- Cozy 4x4 Kennel Geometries & Materials ---
    const kennelBaseGeo = new THREE.BoxGeometry(6.8, 2.8, 6.8);
    const kennelRoofGeo = new THREE.ConeGeometry(5.6, 2.4, 4);
    kennelRoofGeo.rotateY(Math.PI * 0.25);
    const kennelDoorGeo = new THREE.BoxGeometry(2.1, 1.9, 0.36);
    const zzzGeo = new THREE.SphereGeometry(0.38, 8, 6);

    const kennelWallMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      roughness: 0.85,
      metalness: 0.04,
    });
    const kennelRoofMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.75,
      metalness: 0.06,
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

    this.kennelBaseMesh = this.makeInstanced(kennelBaseGeo, kennelWallMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelBases');
    this.kennelRoofMesh = this.makeInstanced(kennelRoofGeo, kennelRoofMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelRoofs');
    this.kennelDoorMesh = this.makeInstanced(kennelDoorGeo, kennelDoorMat, MAX_SAUSAGE_DOG_KENNELS, 'SausageDogKennelDoors');
    this.kennelZzzMesh = this.makeInstanced(zzzGeo, zzzMat, MAX_ZZZ_INSTANCES, 'SausageDogKennelZzz');

    // --- Pooled Turret & Boop VFX ---
    const muzzleGeo = new THREE.SphereGeometry(0.34, 8, 6);
    const flameGeo = new THREE.ConeGeometry(0.9, 3.4, 8);
    flameGeo.rotateX(Math.PI * 0.5);
    const boopRingGeo = new THREE.TorusGeometry(0.68, 0.11, 6, 16);
    boopRingGeo.rotateX(Math.PI * 0.5);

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

    this.muzzleMesh = this.makeInstanced(muzzleGeo, muzzleMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'TurretMuzzleVfx');
    this.flameMesh = this.makeInstanced(flameGeo, flameMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'TurretFlameVfx');
    this.boopRingMesh = this.makeInstanced(boopRingGeo, boopMat, MAX_SAUSAGE_DOG_VFX_EVENTS, 'DogBoopVfx', true);

    this.laserPosArray = new Float32Array(MAX_SAUSAGE_DOG_VFX_EVENTS * 2 * 3);
    this.laserPosAttr = new THREE.BufferAttribute(this.laserPosArray, 3);
    this.laserPosAttr.setUsage(THREE.DynamicDrawUsage);
    const laserGeo = new THREE.BufferGeometry();
    laserGeo.setAttribute('position', this.laserPosAttr);
    laserGeo.setDrawRange(0, 0);
    const laserMat = new THREE.LineBasicMaterial({ color: 0xff3b30 });
    this.laserLines = new THREE.LineSegments(laserGeo, laserMat);
    this.laserLines.name = 'TurretLaserBeams';
    this.laserLines.frustumCulled = false;
    this.root.add(this.laserLines);

    this.allInstancedMeshes = [
      this.headMesh,
      this.snoutMesh,
      this.earMesh,
      this.torsoMesh,
      this.legMesh,
      this.tailMesh,
      this.kennelBaseMesh,
      this.kennelRoofMesh,
      this.kennelDoorMesh,
      this.kennelZzzMesh,
      this.muzzleMesh,
      this.flameMesh,
      this.boopRingMesh,
    ];

    this.allGeometries = [
      headGeo,
      snoutGeo,
      earGeo,
      torsoGeo,
      legGeo,
      tailGeo,
      kennelBaseGeo,
      kennelRoofGeo,
      kennelDoorGeo,
      zzzGeo,
      muzzleGeo,
      flameGeo,
      boopRingGeo,
      laserGeo,
    ];

    this.allMaterials = [
      coatMat,
      darkFurMat,
      kennelWallMat,
      kennelRoofMat,
      kennelDoorMat,
      zzzMat,
      muzzleMat,
      flameMat,
      boopMat,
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
    altitudeRadius: number
  ): void {
    if (this.disposed) return;

    const showRoot = visible && altitudeRadius <= 420 && dogSystem !== null;
    this.root.visible = showRoot;
    if (!showRoot || !dogSystem) {
      this.zeroAllCounts();
      return;
    }

    const sys = dogSystem as DogSystemWithInternals;
    const camLx = camX - DOG_WORLD_ORIGIN_X;
    const camLz = camZ - DOG_WORLD_ORIGIN_Z;
    const renderItemsAtScale = altitudeRadius <= 260;

    let headCount = 0;
    let snoutCount = 0;
    let earCount = 0;
    let torsoCount = 0;
    let legCount = 0;
    let tailCount = 0;

    const dogs = dogSystem.getActiveDogs();
    for (let di = 0; di < dogs.length; di++) {
      const dog = dogs[di];
      if (dog.state === 'sleeping') continue;

      const ddx = dog.lx - camLx;
      const ddz = dog.lz - camLz;
      if (ddx * ddx + ddz * ddz > MAX_CULL_DIST_SQ) continue;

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
      const dogScale = SAUSAGE_DOG_VISUAL_SCALE;

      // Head, snout, floppy ears & front legs (hidden while submerged in Underground Belt)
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

        // Head (~1.48 m top height matching Capybara player scale)
        _dummy.position.set(hx, hy + 0.58 * dogScale + headBob, hz);
        _dummy.rotation.set(0, hyaw, _limbPose.pelvicRoll * 0.5);
        _dummy.scale.set(dogScale, dogScale, dogScale);
        _dummy.updateMatrix();
        this.headMesh.setMatrixAt(headCount, _dummy.matrix);
        this.headMesh.setColorAt(headCount, _color);
        headCount++;

        // Snout
        if (snoutCount < MAX_SAUSAGE_DOGS) {
          _dummy.position.set(
            hx + sinY * 0.42 * dogScale,
            hy + 0.52 * dogScale + headBob,
            hz + cosY * 0.42 * dogScale
          );
          _dummy.rotation.set(0, hyaw, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.snoutMesh.setMatrixAt(snoutCount, _dummy.matrix);
          snoutCount++;
        }

        // Floppy ears (left & right)
        const earBounce = Math.sin(dog.gaitPhase * 2.0) * 0.18;
        for (let side = -1; side <= 1; side += 2) {
          if (earCount >= MAX_EAR_INSTANCES) break;
          _dummy.position.set(
            hx + rightX * side * 0.24 * dogScale - sinY * 0.08 * dogScale,
            hy + 0.54 * dogScale + headBob,
            hz + rightZ * side * 0.24 * dogScale - cosY * 0.08 * dogScale
          );
          _dummy.rotation.set(0, hyaw, side * (0.28 + earBounce));
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.earMesh.setMatrixAt(earCount, _dummy.matrix);
          earCount++;
        }

        // Front 2 legs (feet sit flush at y = 0 on meadow ground)
        for (let li = 0; li < 2; li++) {
          if (legCount >= MAX_LEG_INSTANCES) break;
          evaluateRealisticLimbPose(dog.gaitPhase + LEG_PHASE_OFFSETS[li], 1, 0.42, 1.0, _limbPose);
          const side = LEG_SIDE_SIGNS[li];
          _dummy.position.set(
            hx + rightX * side * 0.24 * dogScale - sinY * 0.16 * dogScale,
            hy + 0.21 * dogScale * _limbPose.hipDropFactor,
            hz + rightZ * side * 0.24 * dogScale - cosY * 0.16 * dogScale
          );
          _dummy.rotation.set(_limbPose.hipPitch, hyaw, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.legMesh.setMatrixAt(legCount, _dummy.matrix);
          legCount++;
        }
      }

      // Elongated PBD spine torso segments
      for (let i = 1; i < nodeCount; i++) {
        if (sY[i] <= SUBMERGED_Y_THRESHOLD) continue;
        if (torsoCount >= MAX_TORSO_INSTANCES) break;
        const sx = DOG_WORLD_ORIGIN_X + sX[i];
        const sy = sY[i];
        const sz = DOG_WORLD_ORIGIN_Z + sZ[i];
        const syaw = sYaw[i];
        _dummy.position.set(sx, sy + 0.44 * dogScale, sz);
        _dummy.rotation.set(0, syaw, 0);
        _dummy.scale.set(dogScale, dogScale, dogScale);
        _dummy.updateMatrix();
        this.torsoMesh.setMatrixAt(torsoCount, _dummy.matrix);
        this.torsoMesh.setColorAt(torsoCount, _color);
        torsoCount++;
      }

      // Rear 2 legs & wagging tail at caboose node
      const tailIdx = nodeCount - 1;
      if (sY[tailIdx] > SUBMERGED_Y_THRESHOLD) {
        const tx = DOG_WORLD_ORIGIN_X + sX[tailIdx];
        const ty = sY[tailIdx];
        const tz = DOG_WORLD_ORIGIN_Z + sZ[tailIdx];
        const tyaw = sYaw[tailIdx];
        const sinT = Math.sin(tyaw);
        const cosT = Math.cos(tyaw);
        const rightX = cosT;
        const rightZ = -sinT;

        for (let li = 2; li < 4; li++) {
          if (legCount >= MAX_LEG_INSTANCES) break;
          evaluateRealisticLimbPose(dog.gaitPhase + LEG_PHASE_OFFSETS[li], 1, 0.42, 1.0, _limbPose);
          const side = LEG_SIDE_SIGNS[li];
          _dummy.position.set(
            tx + rightX * side * 0.24 * dogScale,
            ty + 0.21 * dogScale * _limbPose.hipDropFactor,
            tz + rightZ * side * 0.24 * dogScale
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
            tx - sinT * 0.42 * dogScale,
            ty + 0.54 * dogScale,
            tz - cosT * 0.42 * dogScale
          );
          _dummy.rotation.set(0.55, tyaw + wag, 0);
          _dummy.scale.set(dogScale, dogScale, dogScale);
          _dummy.updateMatrix();
          this.tailMesh.setMatrixAt(tailCount, _dummy.matrix);
          this.tailMesh.setColorAt(tailCount, _color);
          tailCount++;
        }
      }

      // Shared Item Pool Reuse: place every stolen item visibly atop its spine segment
      if (renderItemsAtScale && dog.stolenItems.length > 0) {
        for (let j = 0; j < dog.stolenItems.length; j++) {
          const segIdx = Math.min(nodeCount - 1, j + 1);
          if (sY[segIdx] <= SUBMERGED_Y_THRESHOLD) continue;
          const worldX = DOG_WORLD_ORIGIN_X + sX[segIdx];
          const worldY = sY[segIdx] + 0.78 * dogScale + Math.sin(timeSec * 6.0 + j * 0.7) * 0.03;
          const worldZ = DOG_WORLD_ORIGIN_Z + sZ[segIdx];
          itemPoolWriter.pushItemInstance(
            dog.stolenItems[j],
            worldX,
            worldY,
            worldZ,
            0,
            sYaw[segIdx],
            0,
            0.78
          );
        }
      }
    }

    // --- Cozy 4x4 Sausage Dog Kennels ---
    let kennelCount = 0;
    let zzzCount = 0;
    const kennels = dogSystem.getKennels();
    for (let ki = 0; ki < kennels.length; ki++) {
      if (kennelCount >= MAX_SAUSAGE_DOG_KENNELS) break;
      const k = kennels[ki];
      const klx = kennelCenterLocal(k.gx);
      const klz = kennelCenterLocal(k.gz);
      const kdx = klx - camLx;
      const kdz = klz - camLz;
      if (kdx * kdx + kdz * kdz > MAX_CULL_DIST_SQ) continue;

      const kwx = DOG_WORLD_ORIGIN_X + klx;
      const kwz = DOG_WORLD_ORIGIN_Z + klz;

      _dummy.position.set(kwx, 1.4, kwz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.kennelBaseMesh.setMatrixAt(kennelCount, _dummy.matrix);

      _dummy.position.set(kwx, 4.0, kwz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.kennelRoofMesh.setMatrixAt(kennelCount, _dummy.matrix);

      _dummy.position.set(kwx, 0.98, kwz + 3.35);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.kennelDoorMesh.setMatrixAt(kennelCount, _dummy.matrix);

      kennelCount++;

      // Sleepy "Zzz" floating puffs when kennel is snoozing or on cooldown
      if (k.sleeping || k.cooldownSec > 0) {
        for (let zi = 0; zi < 3; zi++) {
          if (zzzCount >= MAX_ZZZ_INSTANCES) break;
          const phase = (timeSec * 0.75 + zi * 0.33 + k.id * 0.19) % 1;
          const s = 0.45 + phase * 0.55;
          _dummy.position.set(
            kwx + Math.sin(phase * Math.PI * 2) * 0.55,
            5.2 + phase * 2.4,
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
        }
      }
    }

    // Flush counts and GPU buffers
    this.flushMesh(this.headMesh, headCount, true);
    this.flushMesh(this.snoutMesh, snoutCount, false);
    this.flushMesh(this.earMesh, earCount, false);
    this.flushMesh(this.torsoMesh, torsoCount, true);
    this.flushMesh(this.legMesh, legCount, false);
    this.flushMesh(this.tailMesh, tailCount, true);

    this.flushMesh(this.kennelBaseMesh, kennelCount, false);
    this.flushMesh(this.kennelRoofMesh, kennelCount, false);
    this.flushMesh(this.kennelDoorMesh, kennelCount, false);
    this.flushMesh(this.kennelZzzMesh, zzzCount, false);

    this.flushMesh(this.muzzleMesh, muzzleCount, false);
    this.flushMesh(this.flameMesh, flameCount, false);
    this.flushMesh(this.boopRingMesh, boopCount, true);

    this.laserLines.geometry.setDrawRange(0, laserVerts);
    if (laserVerts > 0) {
      this.laserPosAttr.needsUpdate = true;
    }
  }

  private flushMesh(mesh: THREE.InstancedMesh, count: number, hasColor: boolean): void {
    mesh.count = count;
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
    }
    this.laserLines.geometry.setDrawRange(0, 0);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.allInstancedMeshes.length; i++) {
      this.allInstancedMeshes[i].dispose();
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
