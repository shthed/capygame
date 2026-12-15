/**
 * Hardware-accelerated Three.js renderer for Capytorio Space Platforms.
 * Isolated inside the lazy `feature-capytorio-space` Rollup chunk.
 *
 * Renders with zero per-frame allocations:
 * - Instanced `space_platform_foundation` metallic beveled deck tiles + structural under-deck keel (capacity 2048)
 * - Kinetic parallax space-dust & velocity-reactive transit streaks (`MAX_SPACE_STREAKS = 140`)
 * - Instanced drifting asteroid chunks (`MAX_ASTEROID_CHUNKS = 64`) tinted by kind
 * - Dual-layer animated ion/plasma thruster plumes (`plumeMesh` outer cone + `plumeCoreMesh` incandescent core)
 *
 * Deep space, Milky Way starfield, sweeping curved orbital planet limbs, and the live 3D CapySol
 * solar system transit ecliptic are rendered behind the platform by `SeamlessUniverseSimulator`.
 */

import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE } from '../core/CapytorioData';
import {
  DIR_DX,
  DIR_DZ,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  capytorioMachineCenterWorldX,
  capytorioMachineCenterWorldZ,
  type CapytorioFactoryEngine,
} from '../sim/CapytorioFactoryEngine';
import type {
  CapytorioSpacePlatformEngineHandle,
  CapytorioSpacePlatformRendererHandle,
} from './CapytorioSpaceContracts';
import { MAX_ASTEROID_CHUNKS } from './CapytorioSpacePlatformEngine';

const MAX_FOUNDATION_TILES = 2048;
const MAX_THRUSTER_PLUMES = 32;
const MAX_SPACE_STREAKS = 140;
const STREAK_FIELD_HALF_X = 135;
const STREAK_FIELD_HALF_Z = 145;

// Module-scoped zero-alloc scratch objects
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

const ASTEROID_COLORS = [
  0x94a3b8, // Metallic
  0x475569, // Carbonic
  0x7dd3fc, // Oxide
  0xf43f5e, // Promethium
] as const;

const ASTEROID_TIER_SCALES = [0.65, 1.0, 1.45, 2.05] as const;

export class CapytorioSpacePlatformRenderer implements CapytorioSpacePlatformRendererHandle {
  public readonly root: THREE.Group;

  private readonly streakMesh: THREE.InstancedMesh;
  private readonly streakBaseX: Float32Array;
  private readonly streakBaseY: Float32Array;
  private readonly streakBaseZ: Float32Array;
  private readonly streakSpeed: Float32Array;
  private readonly streakWidth: Float32Array;
  private readonly foundationMesh: THREE.InstancedMesh;
  private readonly foundationFrameMesh: THREE.InstancedMesh;
  private readonly foundationUnderSkirtMesh: THREE.InstancedMesh;
  private readonly asteroidMesh: THREE.InstancedMesh;
  private readonly plumeMesh: THREE.InstancedMesh;
  private readonly plumeCoreMesh: THREE.InstancedMesh;

  private lastSurfaceId = '';
  private lastFoundationRevision = -1;
  private streakScrollZ = 0;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'CapytorioSpacePlatformRenderer';
    this.root.visible = false;

    // 1. Kinetic parallax space-dust & velocity-reactive transit streaks (zero per-frame allocs)
    this.streakBaseX = new Float32Array(MAX_SPACE_STREAKS);
    this.streakBaseY = new Float32Array(MAX_SPACE_STREAKS);
    this.streakBaseZ = new Float32Array(MAX_SPACE_STREAKS);
    this.streakSpeed = new Float32Array(MAX_SPACE_STREAKS);
    this.streakWidth = new Float32Array(MAX_SPACE_STREAKS);
    let seed = 0x2468ace1;
    const nextRand = (): number => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    for (let i = 0; i < MAX_SPACE_STREAKS; i++) {
      this.streakBaseX[i] = (nextRand() - 0.5) * STREAK_FIELD_HALF_X * 2;
      this.streakBaseY[i] = -18 + nextRand() * 14.5;
      this.streakBaseZ[i] = (nextRand() - 0.5) * STREAK_FIELD_HALF_Z * 2;
      this.streakSpeed[i] = 0.65 + nextRand() * 1.15;
      this.streakWidth[i] = 0.08 + nextRand() * 0.14;
    }
    const streakGeo = new THREE.PlaneGeometry(1.0, 1.0);
    streakGeo.rotateX(-Math.PI / 2);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, MAX_SPACE_STREAKS);
    this.streakMesh.count = MAX_SPACE_STREAKS;
    this.streakMesh.frustumCulled = false;
    this.streakMesh.renderOrder = -6;
    this.root.add(this.streakMesh);

    // 2. Instanced `space_platform_foundation` metallic hull plates, inset trim & structural under-deck keel
    const plateGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.96,
      0.24,
      CAPYTORIO_TILE_SIZE * 0.96
    );
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      metalness: 0.72,
      roughness: 0.34,
    });
    this.foundationMesh = new THREE.InstancedMesh(plateGeo, plateMat, MAX_FOUNDATION_TILES);
    this.foundationMesh.count = 0;
    this.foundationMesh.receiveShadow = true;
    this.foundationMesh.castShadow = true;
    this.foundationMesh.frustumCulled = false;
    this.root.add(this.foundationMesh);

    const frameGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.76,
      0.06,
      CAPYTORIO_TILE_SIZE * 0.76
    );
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.78,
      roughness: 0.28,
    });
    this.foundationFrameMesh = new THREE.InstancedMesh(frameGeo, frameMat, MAX_FOUNDATION_TILES);
    this.foundationFrameMesh.count = 0;
    this.foundationFrameMesh.receiveShadow = true;
    this.foundationFrameMesh.frustumCulled = false;
    this.root.add(this.foundationFrameMesh);

    const underSkirtGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.86,
      0.22,
      CAPYTORIO_TILE_SIZE * 0.86
    );
    const underSkirtMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.82,
      roughness: 0.44,
    });
    this.foundationUnderSkirtMesh = new THREE.InstancedMesh(
      underSkirtGeo,
      underSkirtMat,
      MAX_FOUNDATION_TILES
    );
    this.foundationUnderSkirtMesh.count = 0;
    this.foundationUnderSkirtMesh.frustumCulled = false;
    this.root.add(this.foundationUnderSkirtMesh);

    // 3. Instanced drifting asteroid chunks (zero-alloc SoA sync)
    const asteroidGeo = new THREE.DodecahedronGeometry(0.95, 0);
    const asteroidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.42,
      roughness: 0.68,
    });
    this.asteroidMesh = new THREE.InstancedMesh(asteroidGeo, asteroidMat, MAX_ASTEROID_CHUNKS);
    this.asteroidMesh.count = 0;
    this.asteroidMesh.castShadow = true;
    this.asteroidMesh.receiveShadow = true;
    this.asteroidMesh.frustumCulled = false;
    // Pre-initialize instanceColor buffer so setColorAt never allocates during frames
    _color.setHex(ASTEROID_COLORS[0]);
    for (let i = 0; i < MAX_ASTEROID_CHUNKS; i++) {
      this.asteroidMesh.setColorAt(i, _color);
    }
    if (this.asteroidMesh.instanceColor) {
      this.asteroidMesh.instanceColor.needsUpdate = true;
    }
    this.root.add(this.asteroidMesh);

    // 4. Dual-layer pooled animated ion/plasma thruster plumes (outer sheath + hot incandescent core)
    const plumeGeo = new THREE.ConeGeometry(1.15, 6.4, 12, 1, true);
    plumeGeo.rotateX(Math.PI / 2); // Point cone tip toward +Z (aft)
    const plumeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.76,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, MAX_THRUSTER_PLUMES);
    this.plumeMesh.count = 0;
    this.plumeMesh.frustumCulled = false;
    this.root.add(this.plumeMesh);

    const plumeCoreGeo = new THREE.ConeGeometry(0.56, 4.4, 10, 1, true);
    plumeCoreGeo.rotateX(Math.PI / 2);
    const plumeCoreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.plumeCoreMesh = new THREE.InstancedMesh(plumeCoreGeo, plumeCoreMat, MAX_THRUSTER_PLUMES);
    this.plumeCoreMesh.count = 0;
    this.plumeCoreMesh.frustumCulled = false;
    this.root.add(this.plumeCoreMesh);
  }

  public sync(
    surfaceId: string,
    spaceEngine: CapytorioSpacePlatformEngineHandle | null,
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    dt: number,
    timeSec: number,
    visible: boolean
  ): void {
    const view = visible && spaceEngine ? spaceEngine.getRenderView(surfaceId) : null;
    if (!visible || !view) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    // 1. Update kinetic parallax space-dust & velocity-reactive transit streaks (zero allocations)
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0.016;
    const speedKmS = Math.max(0, view.velocityKmPerSec);
    const speedRatio = Math.min(1, speedKmS / 350);
    const scrollRate = 2.8 + speedKmS * 0.42;
    const spanZ = STREAK_FIELD_HALF_Z * 2;
    this.streakScrollZ = (this.streakScrollZ + scrollRate * safeDt) % spanZ;

    const streakMat = this.streakMesh.material as THREE.MeshBasicMaterial;
    const regionLoc = view.destinationPlanetId ?? view.locationPlanetId;
    if (regionLoc === 'lava_world') {
      _color.setHex(0xfde68a);
    } else if (regionLoc === 'booped_planet') {
      _color.setHex(0xfda4af);
    } else if (regionLoc === 'solar_system_edge' || regionLoc === 'penguin_world') {
      _color.setHex(0xbae6fd);
    } else {
      _color.setHex(0xe2e8f0);
    }
    streakMat.color.copy(_color);
    streakMat.opacity = 0.24 + speedRatio * 0.46;

    const baseStreakLen = 0.28 + speedRatio * 10.5;
    for (let i = 0; i < MAX_SPACE_STREAKS; i++) {
      const sp = this.streakSpeed[i];
      let relZ = this.streakBaseZ[i] + this.streakScrollZ * sp;
      if (relZ > STREAK_FIELD_HALF_Z) {
        relZ -= spanZ * Math.floor((relZ + STREAK_FIELD_HALF_Z) / spanZ);
      }
      const w = this.streakWidth[i] * (1.0 - speedRatio * 0.35);
      const len = baseStreakLen * (0.65 + sp * 0.55);
      _dummy.position.set(camX + this.streakBaseX[i], this.streakBaseY[i], camZ + relZ);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(w, 1, len);
      _dummy.updateMatrix();
      this.streakMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.streakMesh.instanceMatrix.needsUpdate = true;

    // 2. Rebuild foundation tile instances + under-deck structural keel only when topology changes
    if (this.lastSurfaceId !== surfaceId || this.lastFoundationRevision !== view.foundationRevision) {
      this.lastSurfaceId = surfaceId;
      this.lastFoundationRevision = view.foundationRevision;
      const count = Math.min(MAX_FOUNDATION_TILES, view.foundationTileCount);
      const coords = view.foundationCoords;
      for (let i = 0; i < count; i++) {
        const gx = coords[i * 2];
        const gz = coords[i * 2 + 1];
        const wx = capytorioGridToWorldX(gx);
        const wz = capytorioGridToWorldZ(gz);

        _dummy.position.set(wx, -0.14, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.foundationMesh.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(wx, -0.01, wz);
        _dummy.updateMatrix();
        this.foundationFrameMesh.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(wx, -0.35, wz);
        _dummy.updateMatrix();
        this.foundationUnderSkirtMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.foundationMesh.count = count;
      this.foundationMesh.instanceMatrix.needsUpdate = true;
      this.foundationFrameMesh.count = count;
      this.foundationFrameMesh.instanceMatrix.needsUpdate = true;
      this.foundationUnderSkirtMesh.count = count;
      this.foundationUnderSkirtMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Sync drifting asteroid chunks from SoA typed arrays
    let chunkDrawCount = 0;
    for (let i = 0; i < view.maxChunks; i++) {
      if (view.chunkActive[i] === 0) continue;
      const wx = capytorioGridToWorldX(view.chunkX[i]);
      const wz = capytorioGridToWorldZ(view.chunkZ[i]);
      const tumble = timeSec * (0.7 + (i % 5) * 0.18) + i * 1.1;
      const tierScale = ASTEROID_TIER_SCALES[view.chunkTier[i]] ?? ASTEROID_TIER_SCALES[0];
      const sc = (0.85 + (i % 3) * 0.25) * tierScale;
      _dummy.position.set(wx, 0.95 + Math.sin(tumble) * 0.25, wz);
      _dummy.rotation.set(tumble * 0.8, tumble, tumble * 0.5);
      _dummy.scale.set(sc, sc * 0.82, sc);
      _dummy.updateMatrix();
      this.asteroidMesh.setMatrixAt(chunkDrawCount, _dummy.matrix);
      _color.setHex(ASTEROID_COLORS[view.chunkKind[i]] ?? ASTEROID_COLORS[0]);
      this.asteroidMesh.setColorAt(chunkDrawCount, _color);
      chunkDrawCount++;
    }
    this.asteroidMesh.count = chunkDrawCount;
    this.asteroidMesh.instanceMatrix.needsUpdate = true;
    if (this.asteroidMesh.instanceColor) {
      this.asteroidMesh.instanceColor.needsUpdate = true;
    }

    // 4. Sync dual-layer animated thruster exhaust plumes when platform thrusters are firing
    let plumeCount = 0;
    const thrustActive = view.thrustMn > 0.1 || view.velocityKmPerSec > 0.5;
    if (thrustActive) {
      const thrustScale = Math.min(2.35, 0.68 + view.thrustMn / 115 + speedRatio * 0.35);
      const machines = engine.getMachineListReadonly();
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (m.variantItemId !== 'thruster' || plumeCount >= MAX_THRUSTER_PLUMES) continue;
        const fp = engine.getMachineFootprint(m);
        const cx = capytorioMachineCenterWorldX(m.gx, fp.width);
        const cz = capytorioMachineCenterWorldZ(m.gz, fp.height);
        const aftDx = -DIR_DX[m.dir];
        const aftDz = -DIR_DZ[m.dir];
        const rotY = -m.dir * (Math.PI * 0.5);

        const flicker = 0.88 + 0.18 * Math.sin(timeSec * 28 + m.id * 1.7);
        const plumeLenScale = thrustScale * flicker;
        const aftOffset = 5.4 + 3.1 * plumeLenScale;
        _dummy.position.set(cx + aftDx * aftOffset, 1.85, cz + aftDz * aftOffset);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.set(0.98, 0.98, plumeLenScale);
        _dummy.updateMatrix();
        this.plumeMesh.setMatrixAt(plumeCount, _dummy.matrix);

        const coreFlicker = 0.84 + 0.22 * Math.sin(timeSec * 46 + m.id * 2.9);
        const coreLenScale = thrustScale * coreFlicker * 0.88;
        const coreAftOffset = 5.15 + 2.15 * coreLenScale;
        _dummy.position.set(cx + aftDx * coreAftOffset, 1.85, cz + aftDz * coreAftOffset);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.set(0.9, 0.9, coreLenScale);
        _dummy.updateMatrix();
        this.plumeCoreMesh.setMatrixAt(plumeCount, _dummy.matrix);

        plumeCount++;
      }
    }
    this.plumeMesh.count = plumeCount;
    this.plumeMesh.visible = plumeCount > 0;
    this.plumeCoreMesh.count = plumeCount;
    this.plumeCoreMesh.visible = plumeCount > 0;
    if (plumeCount > 0) {
      this.plumeMesh.instanceMatrix.needsUpdate = true;
      this.plumeCoreMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.streakMesh.dispose();
    this.foundationMesh.dispose();
    this.foundationFrameMesh.dispose();
    this.foundationUnderSkirtMesh.dispose();
    this.asteroidMesh.dispose();
    this.plumeMesh.dispose();
    this.plumeCoreMesh.dispose();
    this.streakMesh.geometry.dispose();
    (this.streakMesh.material as THREE.Material).dispose();
    this.foundationMesh.geometry.dispose();
    (this.foundationMesh.material as THREE.Material).dispose();
    this.foundationFrameMesh.geometry.dispose();
    (this.foundationFrameMesh.material as THREE.Material).dispose();
    this.foundationUnderSkirtMesh.geometry.dispose();
    (this.foundationUnderSkirtMesh.material as THREE.Material).dispose();
    this.asteroidMesh.geometry.dispose();
    (this.asteroidMesh.material as THREE.Material).dispose();
    this.plumeMesh.geometry.dispose();
    (this.plumeMesh.material as THREE.Material).dispose();
    this.plumeCoreMesh.geometry.dispose();
    (this.plumeCoreMesh.material as THREE.Material).dispose();
  }
}
