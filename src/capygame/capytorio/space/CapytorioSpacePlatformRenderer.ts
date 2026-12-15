/**
 * Hardware-accelerated Three.js renderer for Capytorio Space Platforms.
 * Isolated inside the lazy `feature-capytorio-space` Rollup chunk.
 *
 * Renders with zero per-frame allocations:
 * - Instanced `space_platform_foundation` industrial titanium PBR deck tiles (4x4 procedural
 *   albedo/Sobel-normal/roughness/metalness atlas with coherent 2x2 macro hull modules,
 *   perforated sub-deck conduit gratings, bolted hatches, X-truss frames, and ribbed armor)
 * - Topology-aware 3D perimeter hull bulkheads, raised edge ribs, corner gussets, and
 *   exposed underside space-frame girders rebuilt strictly on foundation topology revisions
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
import {
  createSpacePlatformDeckPbrMaps,
  selectSpacePlatformDeckTile,
  type SpacePlatformDeckPbrMaps,
  type SpacePlatformDeckTileSelection,
} from './SpacePlatformDeckPbr';

const MAX_FOUNDATION_TILES = 2048;
const MAX_PERIMETER_EDGES = 4096;
const MAX_PERIMETER_CORNERS = 1024;
const MAX_THRUSTER_PLUMES = 32;
const MAX_SPACE_STREAKS = 140;
const STREAK_FIELD_HALF_X = 135;
const STREAK_FIELD_HALF_Z = 145;

// Module-scoped zero-alloc scratch objects
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _tileSel: SpacePlatformDeckTileSelection = {
  col: 0,
  row: 0,
  cosRot: 1,
  sinRot: 0,
  tintShade: 1,
  accentKind: 0,
};

const ASTEROID_COLORS = [
  0x94a3b8, // Metallic
  0x475569, // Carbonic
  0x7dd3fc, // Oxide
  0xf43f5e, // Promethium
] as const;

const ASTEROID_TIER_SCALES = [0.65, 1.0, 1.45, 2.05] as const;

function packGridKey(gx: number, gz: number): number {
  return (gx + 32768) * 65536 + (gz + 32768);
}

export class CapytorioSpacePlatformRenderer implements CapytorioSpacePlatformRendererHandle {
  public readonly root: THREE.Group;

  private readonly deckPbr: SpacePlatformDeckPbrMaps;
  private readonly tileUvXformArray: Float32Array;
  private readonly tileUvXformAttr: THREE.InstancedBufferAttribute;
  private readonly tileOccupancySet: Set<number> = new Set();

  private readonly streakMesh: THREE.InstancedMesh;
  private readonly streakBaseX: Float32Array;
  private readonly streakBaseY: Float32Array;
  private readonly streakBaseZ: Float32Array;
  private readonly streakSpeed: Float32Array;
  private readonly streakWidth: Float32Array;

  private readonly foundationMesh: THREE.InstancedMesh;
  private readonly foundationFrameMesh: THREE.InstancedMesh;
  private readonly foundationUnderSkirtMesh: THREE.InstancedMesh;
  private readonly edgeBulkheadMesh: THREE.InstancedMesh;
  private readonly edgeRibMesh: THREE.InstancedMesh;
  private readonly edgeTrussMesh: THREE.InstancedMesh;
  private readonly edgeCornerMesh: THREE.InstancedMesh;

  private readonly asteroidMesh: THREE.InstancedMesh;
  private readonly plumeMesh: THREE.InstancedMesh;
  private readonly plumeCoreMesh: THREE.InstancedMesh;

  private lastSurfaceId = '';
  private lastFoundationRevision = -1;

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

    // 2. High-detail 4x4 procedural PBR spacecraft hull deck plates (single instanced draw call!)
    this.deckPbr = createSpacePlatformDeckPbrMaps();
    this.tileUvXformArray = new Float32Array(MAX_FOUNDATION_TILES * 4);
    for (let i = 0; i < MAX_FOUNDATION_TILES; i++) {
      this.tileUvXformArray[i * 4 + 2] = 1; // cosRot = 1
    }
    this.tileUvXformAttr = new THREE.InstancedBufferAttribute(this.tileUvXformArray, 4);

    const plateGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.992,
      0.28,
      CAPYTORIO_TILE_SIZE * 0.992
    );
    plateGeo.setAttribute('aTileUvXform', this.tileUvXformAttr);

    const plateMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.deckPbr.albedoMap,
      normalMap: this.deckPbr.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: this.deckPbr.roughnessMap,
      metalnessMap: this.deckPbr.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    });
    plateMat.customProgramCacheKey = () => 'capy_space_platform_deck_pbr_v1';
    plateMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <uv_pars_vertex>',
          `attribute vec4 aTileUvXform;\n#include <uv_pars_vertex>`
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          vec2 capyDeckLocalUv = uv - 0.5;
          vec2 capyDeckRotUv = vec2(
            capyDeckLocalUv.x * aTileUvXform.z - capyDeckLocalUv.y * aTileUvXform.w,
            capyDeckLocalUv.x * aTileUvXform.w + capyDeckLocalUv.y * aTileUvXform.z
          ) + 0.5;
          vec2 capyDeckAtlasUv = aTileUvXform.xy + (0.012 + capyDeckRotUv * 0.976) * 0.25;
          #ifdef USE_MAP
            vMapUv = capyDeckAtlasUv;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = capyDeckAtlasUv;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv = capyDeckAtlasUv;
          #endif
          #ifdef USE_METALNESSMAP
            vMetalnessMapUv = capyDeckAtlasUv;
          #endif`
        );
    };

    this.foundationMesh = new THREE.InstancedMesh(plateGeo, plateMat, MAX_FOUNDATION_TILES);
    this.foundationMesh.count = 0;
    this.foundationMesh.receiveShadow = true;
    this.foundationMesh.castShadow = true;
    this.foundationMesh.frustumCulled = false;
    // Pre-initialize instanceColor buffer so setColorAt never allocates during rebuilds
    _color.setRGB(1, 1, 1);
    for (let i = 0; i < MAX_FOUNDATION_TILES; i++) {
      this.foundationMesh.setColorAt(i, _color);
    }
    if (this.foundationMesh.instanceColor) {
      this.foundationMesh.instanceColor.needsUpdate = true;
    }
    this.root.add(this.foundationMesh);

    // 2b. Subtle 3D physical micro-hardware accents (conduit clamps & tie-down brackets on select tiles)
    const accentGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.28,
      0.045,
      CAPYTORIO_TILE_SIZE * 0.09
    );
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.86,
      roughness: 0.28,
    });
    this.foundationFrameMesh = new THREE.InstancedMesh(accentGeo, accentMat, MAX_FOUNDATION_TILES);
    this.foundationFrameMesh.count = 0;
    this.foundationFrameMesh.receiveShadow = true;
    this.foundationFrameMesh.frustumCulled = false;
    this.root.add(this.foundationFrameMesh);

    // 2c. Structural dark-titanium under-deck hull keel giving solid 3D spacecraft depth
    const underSkirtGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.9,
      0.26,
      CAPYTORIO_TILE_SIZE * 0.9
    );
    const underSkirtMat = new THREE.MeshStandardMaterial({
      color: 0x161c24,
      metalness: 0.84,
      roughness: 0.46,
    });
    this.foundationUnderSkirtMesh = new THREE.InstancedMesh(
      underSkirtGeo,
      underSkirtMat,
      MAX_FOUNDATION_TILES
    );
    this.foundationUnderSkirtMesh.count = 0;
    this.foundationUnderSkirtMesh.frustumCulled = false;
    this.root.add(this.foundationUnderSkirtMesh);

    // 2d. Topology-aware 3D perimeter hull bulkheads, raised edge ribs, corner gussets & underside trusses
    const bulkheadGeo = new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 1.02, 0.34, 0.24);
    const bulkheadMat = new THREE.MeshStandardMaterial({
      color: 0x2a313c,
      metalness: 0.84,
      roughness: 0.34,
    });
    this.edgeBulkheadMesh = new THREE.InstancedMesh(bulkheadGeo, bulkheadMat, MAX_PERIMETER_EDGES);
    this.edgeBulkheadMesh.count = 0;
    this.edgeBulkheadMesh.castShadow = true;
    this.edgeBulkheadMesh.receiveShadow = true;
    this.edgeBulkheadMesh.frustumCulled = false;
    this.root.add(this.edgeBulkheadMesh);

    const edgeRibGeo = new THREE.BoxGeometry(0.28, 0.40, 0.30);
    const edgeRibMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.88,
      roughness: 0.26,
    });
    this.edgeRibMesh = new THREE.InstancedMesh(edgeRibGeo, edgeRibMat, MAX_PERIMETER_EDGES);
    this.edgeRibMesh.count = 0;
    this.edgeRibMesh.castShadow = true;
    this.edgeRibMesh.receiveShadow = true;
    this.edgeRibMesh.frustumCulled = false;
    this.root.add(this.edgeRibMesh);

    const edgeTrussGeo = new THREE.BoxGeometry(0.22, 0.72, 0.20);
    const edgeTrussMat = new THREE.MeshStandardMaterial({
      color: 0x1d2530,
      metalness: 0.82,
      roughness: 0.48,
    });
    this.edgeTrussMesh = new THREE.InstancedMesh(edgeTrussGeo, edgeTrussMat, MAX_PERIMETER_EDGES);
    this.edgeTrussMesh.count = 0;
    this.edgeTrussMesh.frustumCulled = false;
    this.root.add(this.edgeTrussMesh);

    const cornerGeo = new THREE.BoxGeometry(0.38, 0.40, 0.38);
    const cornerMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.86,
      roughness: 0.30,
    });
    this.edgeCornerMesh = new THREE.InstancedMesh(cornerGeo, cornerMat, MAX_PERIMETER_CORNERS);
    this.edgeCornerMesh.count = 0;
    this.edgeCornerMesh.castShadow = true;
    this.edgeCornerMesh.receiveShadow = true;
    this.edgeCornerMesh.frustumCulled = false;
    this.root.add(this.edgeCornerMesh);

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
    const stepZ = (2.8 + speedKmS * 0.42) * safeDt;
    const spanZ = STREAK_FIELD_HALF_Z * 2;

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
      let relZ = this.streakBaseZ[i] + stepZ * sp;
      if (relZ > STREAK_FIELD_HALF_Z) {
        relZ -= spanZ * Math.floor((relZ + STREAK_FIELD_HALF_Z) / spanZ);
      }
      this.streakBaseZ[i] = relZ;
      const w = this.streakWidth[i] * (1.0 - speedRatio * 0.35);
      const len = baseStreakLen * (0.65 + sp * 0.55);
      _dummy.position.set(camX + this.streakBaseX[i], this.streakBaseY[i], camZ + relZ);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(w, 1, len);
      _dummy.updateMatrix();
      this.streakMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.streakMesh.instanceMatrix.needsUpdate = true;

    // 2. Rebuild foundation PBR tiles, structural keel & 3D perimeter hull only when topology changes
    if (this.lastSurfaceId !== surfaceId || this.lastFoundationRevision !== view.foundationRevision) {
      this.lastSurfaceId = surfaceId;
      this.lastFoundationRevision = view.foundationRevision;
      const count = Math.min(MAX_FOUNDATION_TILES, view.foundationTileCount);
      const coords = view.foundationCoords;

      // Populate reused tile occupancy set for O(1) perimeter neighbor lookup
      this.tileOccupancySet.clear();
      for (let i = 0; i < count; i++) {
        this.tileOccupancySet.add(packGridKey(coords[i * 2], coords[i * 2 + 1]));
      }

      let accentCount = 0;
      let edgeCount = 0;
      let cornerCount = 0;
      const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
      const edgeOffset = halfTile + 0.08;

      const emitPerimeterEdge = (
        ex: number,
        ez: number,
        rotY: number,
        tiltX: number,
        tiltZ: number
      ) => {
        if (edgeCount >= MAX_PERIMETER_EDGES) return;
        _dummy.position.set(ex, -0.14, ez);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.edgeBulkheadMesh.setMatrixAt(edgeCount, _dummy.matrix);

        _dummy.position.set(ex, -0.11, ez);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.edgeRibMesh.setMatrixAt(edgeCount, _dummy.matrix);

        // Angled structural space-frame girder strut descending inward under the outer bulkhead into the keel
        _dummy.position.set(ex + tiltZ * 0.24, -0.56, ez + tiltX * 0.24);
        _dummy.rotation.set(-tiltX * 0.42, 0, tiltZ * 0.42);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.edgeTrussMesh.setMatrixAt(edgeCount, _dummy.matrix);

        edgeCount++;
      };

      const emitCorner = (cx: number, cz: number) => {
        if (cornerCount >= MAX_PERIMETER_CORNERS) return;
        _dummy.position.set(cx, -0.12, cz);
        _dummy.rotation.set(0, Math.PI * 0.25, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.edgeCornerMesh.setMatrixAt(cornerCount, _dummy.matrix);
        cornerCount++;
      };

      for (let i = 0; i < count; i++) {
        const gx = coords[i * 2];
        const gz = coords[i * 2 + 1];
        const wx = capytorioGridToWorldX(gx);
        const wz = capytorioGridToWorldZ(gz);

        selectSpacePlatformDeckTile(gx, gz, _tileSel);
        this.tileUvXformArray[i * 4] = _tileSel.col * 0.25;
        this.tileUvXformArray[i * 4 + 1] = _tileSel.row * 0.25;
        this.tileUvXformArray[i * 4 + 2] = _tileSel.cosRot;
        this.tileUvXformArray[i * 4 + 3] = _tileSel.sinRot;

        const shade = _tileSel.tintShade;
        _color.setRGB(shade, shade * 1.005, shade * 1.015);
        this.foundationMesh.setColorAt(i, _color);

        _dummy.position.set(wx, -0.14, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.foundationMesh.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(wx, -0.40, wz);
        _dummy.updateMatrix();
        this.foundationUnderSkirtMesh.setMatrixAt(i, _dummy.matrix);

        if (_tileSel.accentKind > 0 && accentCount < MAX_FOUNDATION_TILES) {
          const rotY = Math.atan2(_tileSel.sinRot, _tileSel.cosRot);
          _dummy.position.set(wx, 0.015, wz);
          _dummy.rotation.set(0, rotY, 0);
          _dummy.scale.set(_tileSel.accentKind === 1 ? 1.0 : 0.72, 1, 1);
          _dummy.updateMatrix();
          this.foundationFrameMesh.setMatrixAt(accentCount++, _dummy.matrix);
        }

        // Emit 3D outer hull bulkheads, ribs, underside trusses & corner gussets on exposed edges
        const hasN = this.tileOccupancySet.has(packGridKey(gx, gz - 1));
        const hasS = this.tileOccupancySet.has(packGridKey(gx, gz + 1));
        const hasW = this.tileOccupancySet.has(packGridKey(gx - 1, gz));
        const hasE = this.tileOccupancySet.has(packGridKey(gx + 1, gz));

        if (!hasN) emitPerimeterEdge(wx, wz - edgeOffset, 0, 1, 0);
        if (!hasS) emitPerimeterEdge(wx, wz + edgeOffset, 0, -1, 0);
        if (!hasW) emitPerimeterEdge(wx - edgeOffset, wz, Math.PI * 0.5, 0, 1);
        if (!hasE) emitPerimeterEdge(wx + edgeOffset, wz, Math.PI * 0.5, 0, -1);

        if (!hasN && !hasW) emitCorner(wx - edgeOffset, wz - edgeOffset);
        if (!hasN && !hasE) emitCorner(wx + edgeOffset, wz - edgeOffset);
        if (!hasS && !hasW) emitCorner(wx - edgeOffset, wz + edgeOffset);
        if (!hasS && !hasE) emitCorner(wx + edgeOffset, wz + edgeOffset);
      }

      this.tileUvXformAttr.needsUpdate = true;
      this.foundationMesh.count = count;
      this.foundationMesh.instanceMatrix.needsUpdate = true;
      if (this.foundationMesh.instanceColor) {
        this.foundationMesh.instanceColor.needsUpdate = true;
      }
      this.foundationFrameMesh.count = accentCount;
      this.foundationFrameMesh.visible = accentCount > 0;
      this.foundationFrameMesh.instanceMatrix.needsUpdate = true;
      this.foundationUnderSkirtMesh.count = count;
      this.foundationUnderSkirtMesh.instanceMatrix.needsUpdate = true;

      this.edgeBulkheadMesh.count = edgeCount;
      this.edgeBulkheadMesh.visible = edgeCount > 0;
      this.edgeBulkheadMesh.instanceMatrix.needsUpdate = true;
      this.edgeRibMesh.count = edgeCount;
      this.edgeRibMesh.visible = edgeCount > 0;
      this.edgeRibMesh.instanceMatrix.needsUpdate = true;
      this.edgeTrussMesh.count = edgeCount;
      this.edgeTrussMesh.visible = edgeCount > 0;
      this.edgeTrussMesh.instanceMatrix.needsUpdate = true;
      this.edgeCornerMesh.count = cornerCount;
      this.edgeCornerMesh.visible = cornerCount > 0;
      this.edgeCornerMesh.instanceMatrix.needsUpdate = true;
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
    this.tileOccupancySet.clear();
    this.deckPbr.dispose();
    this.streakMesh.dispose();
    this.foundationMesh.dispose();
    this.foundationFrameMesh.dispose();
    this.foundationUnderSkirtMesh.dispose();
    this.edgeBulkheadMesh.dispose();
    this.edgeRibMesh.dispose();
    this.edgeTrussMesh.dispose();
    this.edgeCornerMesh.dispose();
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
    this.edgeBulkheadMesh.geometry.dispose();
    (this.edgeBulkheadMesh.material as THREE.Material).dispose();
    this.edgeRibMesh.geometry.dispose();
    (this.edgeRibMesh.material as THREE.Material).dispose();
    this.edgeTrussMesh.geometry.dispose();
    (this.edgeTrussMesh.material as THREE.Material).dispose();
    this.edgeCornerMesh.geometry.dispose();
    (this.edgeCornerMesh.material as THREE.Material).dispose();
    this.asteroidMesh.geometry.dispose();
    (this.asteroidMesh.material as THREE.Material).dispose();
    this.plumeMesh.geometry.dispose();
    (this.plumeMesh.material as THREE.Material).dispose();
    this.plumeCoreMesh.geometry.dispose();
    (this.plumeCoreMesh.material as THREE.Material).dispose();
  }
}
