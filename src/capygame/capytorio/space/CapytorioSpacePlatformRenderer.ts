/**
 * Hardware-accelerated Three.js renderer for Capytorio Space Platforms.
 * Isolated inside the lazy `feature-capytorio-space` Rollup chunk.
 *
 * Renders with zero per-frame allocations:
 * - Deep-space orbital starfield backdrop dome tracking the camera
 * - Instanced `space_platform_foundation` metallic beveled deck tiles (capacity 2048)
 * - Instanced drifting asteroid chunks (`MAX_ASTEROID_CHUNKS = 64`) tinted by kind
 * - Pooled animated thruster exhaust plumes (`MAX_THRUSTER_PLUMES = 32`)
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
const STAR_COUNT = 900;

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

  private readonly voidPlane: THREE.Mesh;
  private readonly starPoints: THREE.Points;
  private readonly foundationMesh: THREE.InstancedMesh;
  private readonly foundationFrameMesh: THREE.InstancedMesh;
  private readonly asteroidMesh: THREE.InstancedMesh;
  private readonly plumeMesh: THREE.InstancedMesh;

  private lastSurfaceId = '';
  private lastFoundationRevision = -1;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'CapytorioSpacePlatformRenderer';
    this.root.visible = false;

    // 1. Deep-space backdrop disc below the platform deck so orbital darkness frames the factory cleanly
    const voidGeo = new THREE.CircleGeometry(360, 48);
    voidGeo.rotateX(-Math.PI / 2);
    const voidMat = new THREE.MeshBasicMaterial({
      color: 0x030712,
      depthWrite: false,
    });
    this.voidPlane = new THREE.Mesh(voidGeo, voidMat);
    this.voidPlane.position.y = -14;
    this.voidPlane.renderOrder = -20;
    this.root.add(this.voidPlane);

    // 2. Deterministic orbital starfield below & around the Space Platform
    const starPositions = new Float32Array(STAR_COUNT * 3);
    const starColors = new Float32Array(STAR_COUNT * 3);
    let seed = 0x2468ace1;
    const nextRand = (): number => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    for (let i = 0; i < STAR_COUNT; i++) {
      const ang = nextRand() * Math.PI * 2;
      const rad = 18 + Math.pow(nextRand(), 0.55) * 260;
      starPositions[i * 3] = Math.cos(ang) * rad;
      starPositions[i * 3 + 1] = -12.5 + nextRand() * 8.5;
      starPositions[i * 3 + 2] = Math.sin(ang) * rad;
      const tint = nextRand();
      if (tint < 0.25) {
        starColors[i * 3] = 0.72;
        starColors[i * 3 + 1] = 0.88;
        starColors[i * 3 + 2] = 1.0;
      } else if (tint < 0.45) {
        starColors[i * 3] = 1.0;
        starColors[i * 3 + 1] = 0.93;
        starColors[i * 3 + 2] = 0.78;
      } else {
        starColors[i * 3] = 0.92;
        starColors[i * 3 + 1] = 0.96;
        starColors[i * 3 + 2] = 1.0;
      }
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 1.35,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      sizeAttenuation: true,
      depthWrite: false,
    });
    this.starPoints = new THREE.Points(starGeo, starMat);
    this.starPoints.frustumCulled = false;
    this.root.add(this.starPoints);

    // 3. Instanced `space_platform_foundation` metallic hull plates + subtle recessed edge trim
    const plateGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.96,
      0.24,
      CAPYTORIO_TILE_SIZE * 0.96
    );
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.65,
      roughness: 0.38,
    });
    this.foundationMesh = new THREE.InstancedMesh(plateGeo, plateMat, MAX_FOUNDATION_TILES);
    this.foundationMesh.count = 0;
    this.foundationMesh.receiveShadow = true;
    this.foundationMesh.frustumCulled = false;
    this.root.add(this.foundationMesh);

    const frameGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.76,
      0.06,
      CAPYTORIO_TILE_SIZE * 0.76
    );
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.72,
      roughness: 0.32,
    });
    this.foundationFrameMesh = new THREE.InstancedMesh(frameGeo, frameMat, MAX_FOUNDATION_TILES);
    this.foundationFrameMesh.count = 0;
    this.foundationFrameMesh.receiveShadow = true;
    this.foundationFrameMesh.frustumCulled = false;
    this.root.add(this.foundationFrameMesh);

    // 4. Instanced drifting asteroid chunks (zero-alloc SoA sync)
    const asteroidGeo = new THREE.DodecahedronGeometry(0.95, 0);
    const asteroidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.35,
      roughness: 0.75,
    });
    this.asteroidMesh = new THREE.InstancedMesh(asteroidGeo, asteroidMat, MAX_ASTEROID_CHUNKS);
    this.asteroidMesh.count = 0;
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

    // 5. Pooled animated thruster exhaust plumes
    const plumeGeo = new THREE.ConeGeometry(1.1, 6.2, 10, 1, true);
    plumeGeo.rotateX(Math.PI / 2); // Point cone tip toward +Z (aft)
    const plumeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, MAX_THRUSTER_PLUMES);
    this.plumeMesh.count = 0;
    this.plumeMesh.frustumCulled = false;
    this.root.add(this.plumeMesh);
  }

  public sync(
    surfaceId: string,
    spaceEngine: CapytorioSpacePlatformEngineHandle | null,
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    _dt: number,
    timeSec: number,
    visible: boolean
  ): void {
    const view = visible && spaceEngine ? spaceEngine.getRenderView(surfaceId) : null;
    if (!visible || !view) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    // Keep orbital starfield & deep-space backdrop centered beneath camera
    this.voidPlane.position.set(camX, -14, camZ);
    this.starPoints.position.set(camX, 0, camZ);

    // 1. Rebuild foundation tile instances only when topology or active platform changes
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
      }
      this.foundationMesh.count = count;
      this.foundationMesh.instanceMatrix.needsUpdate = true;
      this.foundationFrameMesh.count = count;
      this.foundationFrameMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Sync drifting asteroid chunks from SoA typed arrays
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

    // 3. Sync animated thruster exhaust plumes when platform thrusters are firing
    let plumeCount = 0;
    const thrustActive = view.thrustMn > 0.1 || view.velocityKmPerSec > 0.5;
    if (thrustActive) {
      const thrustScale = Math.min(2.2, 0.65 + view.thrustMn / 120);
      const machines = engine.getMachineListReadonly();
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (m.variantItemId !== 'thruster' || plumeCount >= MAX_THRUSTER_PLUMES) continue;
        const fp = engine.getMachineFootprint(m);
        const cx = capytorioMachineCenterWorldX(m.gx, fp.width);
        const cz = capytorioMachineCenterWorldZ(m.gz, fp.height);
        const aftDx = -DIR_DX[m.dir];
        const aftDz = -DIR_DZ[m.dir];
        const flicker = 0.88 + 0.18 * Math.sin(timeSec * 28 + m.id * 1.7);
        const plumeLenScale = thrustScale * flicker;
        const aftOffset = 5.4 + 3.1 * plumeLenScale;
        _dummy.position.set(cx + aftDx * aftOffset, 1.85, cz + aftDz * aftOffset);
        _dummy.rotation.set(0, -m.dir * (Math.PI * 0.5), 0);
        _dummy.scale.set(0.95, 0.95, plumeLenScale);
        _dummy.updateMatrix();
        this.plumeMesh.setMatrixAt(plumeCount, _dummy.matrix);
        plumeCount++;
      }
    }
    this.plumeMesh.count = plumeCount;
    this.plumeMesh.visible = plumeCount > 0;
    if (plumeCount > 0) {
      this.plumeMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.foundationMesh.dispose();
    this.foundationFrameMesh.dispose();
    this.asteroidMesh.dispose();
    this.plumeMesh.dispose();
    this.voidPlane.geometry.dispose();
    (this.voidPlane.material as THREE.Material).dispose();
    this.starPoints.geometry.dispose();
    (this.starPoints.material as THREE.Material).dispose();
    this.foundationMesh.geometry.dispose();
    (this.foundationMesh.material as THREE.Material).dispose();
    this.foundationFrameMesh.geometry.dispose();
    (this.foundationFrameMesh.material as THREE.Material).dispose();
    this.asteroidMesh.geometry.dispose();
    (this.asteroidMesh.material as THREE.Material).dispose();
    this.plumeMesh.geometry.dispose();
    (this.plumeMesh.material as THREE.Material).dispose();
  }
}
