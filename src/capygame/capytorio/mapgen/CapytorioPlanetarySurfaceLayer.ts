/**
 * Multi-scale 5-ring GPU clipmap + live factory pixel rasterizer + dual-stratum GLSL patchy
 * clouds for Capytorio's continuous zoom from ground level (10 m) through high orbit (234 km+).
 *
 * - Zero per-frame heap allocations in sync()
 * - Hardware-mipmapped SRGB DataTextures with smooth circular edge feathering
 * - Frame-budgeted incremental chunk baking from genuine factorio-mapgen (scales 1..256)
 * - Live factory footprint rasterization so every machine and belt shrinks naturally to 1 px
 * - World-anchored drifting patchy clouds with smooth camera-altitude lens fade
 */

import * as THREE from 'three';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../core/CapytorioData';
import {
  CAPYTORIO_CLIPMAP_RINGS,
  CAPYTORIO_CLOUD_LOWER_Y,
  CAPYTORIO_CLOUD_UPPER_Y,
  computeContiguousBakedRadiusUv,
  evaluateClipmapRingAlpha,
  getCapytorioMachineProxyColorHex,
  resolveCapytorioClipmapRings,
  type CapytorioAltitudeLodState,
  type CapytorioClipmapRingConfig,
  type ResolvedCapytorioTerrainQuality,
} from './CapytorioOrbitalLodMath';
import {
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  getCapytorioMapGenRevision,
  getOrBakeCapytorioClipmapChunkRGBA,
} from './CapytorioTerrainGen';
import {
  getCapytorioPlanetOrbitSpec,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';
import {
  CapytorioTerrainWorkerBridge,
  DEFAULT_CAPYS_WORLD_PLANET_MAP_HEIGHT,
  DEFAULT_CAPYS_WORLD_PLANET_MAP_WIDTH,
  registerSharedCapytorioTerrainBridge,
  type BakedCapysWorldPlanetSurfaceMap,
} from './CapytorioTerrainWorkerBridge';
import { CAPYTORIO_TILE_OVERLAY_SPECS } from '../networks/CapytorioSurfaceTileLayer';

const CHUNK_SIZE = 32;
const MAX_TILE_OVERLAY_DECALS = 4096;
const MAX_TILE_OVERLAY_HAZARDS = 1024;
const _tileOverlayDummy = new THREE.Object3D();
const _tileOverlayColor = new THREE.Color();

/** Neutral earth-meadow RGB with alpha=0 so unbaked pixels never bleed pure black `(0,0,0)` on mip/linear taps. */
function fillUnbakedPixelsNeutral(buf: Uint8Array): void {
  for (let p = 0; p < buf.length; p += 4) {
    buf[p] = 112;
    buf[p + 1] = 134;
    buf[p + 2] = 88;
    buf[p + 3] = 0;
  }
}

interface CenterOutwardSlot {
  readonly sx: number;
  readonly sy: number;
  readonly idx: number;
}

const _centerOutwardSlotCache = new Map<number, readonly CenterOutwardSlot[]>();

function getCenterOutwardSlots(chunksPerAxis: number): readonly CenterOutwardSlot[] {
  const existing = _centerOutwardSlotCache.get(chunksPerAxis);
  if (existing) return existing;
  const list: Array<{ sx: number; sy: number; idx: number; dist: number }> = [];
  const half = (chunksPerAxis - 1) * 0.5;
  for (let sy = 0; sy < chunksPerAxis; sy++) {
    for (let sx = 0; sx < chunksPerAxis; sx++) {
      const dx = sx - half;
      const dy = sy - half;
      list.push({ sx, sy, idx: sy * chunksPerAxis + sx, dist: dx * dx + dy * dy });
    }
  }
  list.sort((a, b) => a.dist - b.dist);
  const built = list.map(({ sx, sy, idx }) => ({ sx, sy, idx }));
  _centerOutwardSlotCache.set(chunksPerAxis, built);
  return built;
}

interface ClipmapShaderUniforms {
  uRingAlpha: { value: number };
  uFeatherInner: { value: number };
  uFeatherOuter: { value: number };
  uBakedRadiusUv: { value: number };
  uHazeStrength: { value: number };
  uHazeColor: { value: THREE.Color };
  uWorldSpanM: { value: number };
  uRingOriginXZ: { value: THREE.Vector2 };
  uMicroGrainStrength: { value: number };
}

interface ClipmapRingRuntime {
  config: CapytorioClipmapRingConfig;
  chunksPerAxis: number;
  totalChunks: number;
  slots: readonly CenterOutwardSlot[];
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  texture: THREE.DataTexture | null;
  terrainPixels: Uint8Array | null;
  displayPixels: Uint8Array | null;
  scratchShiftPixels: Uint8Array | null;
  chunkBaked: Uint8Array;
  scratchShiftBaked: Uint8Array;
  readonly uniforms: ClipmapShaderUniforms;
  targetBakedRadiusUv: number;
  originCx: number;
  originCy: number;
  initialized: boolean;
  dirtyChunkCount: number;
  factoryDirty: boolean;
  pendingUploadCount: number;
  lastUploadTimeSec: number;
  lastMapGenRev: number;
  lastTopoRev: number;
}

const CLOUD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec2 vWorldXZ;
uniform vec2 uCenterXZ;
uniform float uPlaneSpan;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldXZ = worldPos.xz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec2 vWorldXZ;

uniform float uTime;
uniform float uOpacity;
uniform float uWorldScale;
uniform vec2 uWindVelocity;
uniform float uCoverageMin;
uniform float uCoverageMax;
uniform vec3 uSunColor;
uniform vec3 uShadowColor;
uniform float uWarmTint;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm3(vec2 p) {
  float v = 0.0;
  float amp = 0.54;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += amp * valueNoise(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    amp *= 0.48;
  }
  return v;
}

void main() {
  if (uOpacity <= 0.004) discard;

  // Smooth radial disk fade so cloud plane edges never show against the horizon
  float radial = length((vUv - vec2(0.5)) * 2.0);
  float rimFade = 1.0 - smoothstep(0.58, 0.98, radial);
  if (rimFade <= 0.003) discard;

  vec2 p = vWorldXZ * uWorldScale + uWindVelocity * uTime;
  float nBase = fbm3(p);
  // Early-out over open sky gaps (~60% of pixels skip detail and self-shadow octaves)
  if (nBase < uCoverageMin - 0.14) discard;

  float nDetail = valueNoise(p * 3.1 + vec2(nBase * 1.3, -nBase * 1.0) + uWindVelocity * (uTime * 0.4));
  float density = nBase * 0.74 + nDetail * 0.26;

  float cloudMask = smoothstep(uCoverageMin, uCoverageMax, density);
  if (cloudMask <= 0.004) discard;

  // Lightweight directional self-shadowing (sunlight from +X, +Z upper-left)
  float nSun = valueNoise(p * 1.4 + vec2(0.24, -0.18));
  float lit = clamp((density - nSun * 0.85) * 2.4 + 0.58, 0.0, 1.0);

  vec3 col = mix(uShadowColor, uSunColor, lit);
  col = mix(col, vec3(0.96, 0.98, 1.0), uWarmTint * lit * 0.25);

  float alpha = cloudMask * rimFade * uOpacity;
  gl_FragColor = vec4(col, alpha);
}
`;

export class CapytorioPlanetarySurfaceLayer {
  public readonly root: THREE.Group;

  private readonly rings: ClipmapRingRuntime[] = [];
  private readonly sharedPlaneGeo: THREE.PlaneGeometry;
  private readonly cloudLowerMesh: THREE.Mesh;
  private readonly cloudUpperMesh: THREE.Mesh;
  private readonly cloudLowerMat: THREE.ShaderMaterial;
  private readonly cloudUpperMat: THREE.ShaderMaterial;
  private readonly cloudPlaneGeo: THREE.PlaneGeometry;
  private readonly hazeColorDay = new THREE.Color(0x88c9f2);
  private readonly hazeColorHigh = new THREE.Color(0x4682c8);
  private readonly hazeColorScratch = new THREE.Color();
  private readonly terrainWorker = new CapytorioTerrainWorkerBridge();
  private readonly tileOverlayDecalGeo: THREE.PlaneGeometry;
  private readonly tileOverlayDecalMat: THREE.MeshStandardMaterial;
  private readonly tileOverlayDecalInstanced: THREE.InstancedMesh;
  private readonly tileOverlayHazardGeo: THREE.PlaneGeometry;
  private readonly tileOverlayHazardMat: THREE.MeshStandardMaterial;
  private readonly tileOverlayHazardInstanced: THREE.InstancedMesh;
  private lastSyncedTileOverlayRev = -1;
  private lastSyncedTileOverlaySurface = '';
  private hasCompletedInitialWarmup = false;
  private terrainQualityMode: ResolvedCapytorioTerrainQuality = 'standard';
  private readonly ringAlphaScratch = new Float32Array(CAPYTORIO_CLIPMAP_RINGS.length);
  private readonly ringOrderScratch = new Int32Array(CAPYTORIO_CLIPMAP_RINGS.length);

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'CapytorioPlanetarySurfaceLayer';

    // Unit 1x1 horizontal plane with V=0 at North (-Z) and V=1 at South (+Z) matching DataTexture rows
    this.sharedPlaneGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    this.sharedPlaneGeo.rotateX(-Math.PI * 0.5);
    const uvAttr = this.sharedPlaneGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setY(i, 1.0 - uvAttr.getY(i));
    }
    uvAttr.needsUpdate = true;

    const initialMapGenRev = getCapytorioMapGenRevision();
    registerSharedCapytorioTerrainBridge(this.terrainWorker);
    this.terrainWorker.syncConfig(initialMapGenRev, getActiveCapytorioMapGen(), true);

    const initialConfigs = resolveCapytorioClipmapRings(this.terrainQualityMode);
    for (let i = 0; i < initialConfigs.length; i++) {
      const cfg = initialConfigs[i];
      const ring = this.createRingRuntime(cfg, initialConfigs.length, initialMapGenRev);
      this.rings.push(ring);
    }

    // Two drifting patchy procedural cloud strata (lower cumulus & upper wispy stratocumulus)
    this.cloudPlaneGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    this.cloudPlaneGeo.rotateX(-Math.PI * 0.5);

    this.cloudLowerMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uCenterXZ: { value: new THREE.Vector2(0, 0) },
        uPlaneSpan: { value: 180_000 },
        uWorldScale: { value: 0.00052 },
        uWindVelocity: { value: new THREE.Vector2(0.011, 0.0045) },
        uCoverageMin: { value: 0.52 },
        uCoverageMax: { value: 0.79 },
        uSunColor: { value: new THREE.Color(0xf8fbff) },
        uShadowColor: { value: new THREE.Color(0xb6cce2) },
        uWarmTint: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.cloudLowerMesh = new THREE.Mesh(this.cloudPlaneGeo, this.cloudLowerMat);
    this.cloudLowerMesh.scale.set(180_000, 1, 180_000);
    this.cloudLowerMesh.position.set(
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_CLOUD_LOWER_Y,
      CAPYTORIO_WORLD_ORIGIN_Z
    );
    this.cloudLowerMesh.renderOrder = 14;
    this.cloudLowerMesh.frustumCulled = false;
    this.cloudLowerMesh.visible = false;
    this.cloudLowerMesh.userData.ignoreCameraFade = true;
    this.root.add(this.cloudLowerMesh);

    this.cloudUpperMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uCenterXZ: { value: new THREE.Vector2(0, 0) },
        uPlaneSpan: { value: 280_000 },
        uWorldScale: { value: 0.00020 },
        uWindVelocity: { value: new THREE.Vector2(-0.0075, 0.0062) },
        uCoverageMin: { value: 0.51 },
        uCoverageMax: { value: 0.82 },
        uSunColor: { value: new THREE.Color(0xffffff) },
        uShadowColor: { value: new THREE.Color(0xc5d8eb) },
        uWarmTint: { value: 0.65 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.cloudUpperMesh = new THREE.Mesh(this.cloudPlaneGeo, this.cloudUpperMat);
    this.cloudUpperMesh.scale.set(280_000, 1, 280_000);
    this.cloudUpperMesh.position.set(
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_CLOUD_UPPER_Y,
      CAPYTORIO_WORLD_ORIGIN_Z
    );
    this.cloudUpperMesh.renderOrder = 15;
    this.cloudUpperMesh.frustumCulled = false;
    this.cloudUpperMesh.visible = false;
    this.cloudUpperMesh.userData.ignoreCameraFade = true;
    this.root.add(this.cloudUpperMesh);

    // Zero-allocation 3D painted surface tile decal layer (stone brick, concrete, hazard stripes, landfill, ice, Swamp World soils)
    this.tileOverlayDecalGeo = new THREE.PlaneGeometry(
      CAPYTORIO_TILE_SIZE * 0.99,
      CAPYTORIO_TILE_SIZE * 0.99
    );
    this.tileOverlayDecalGeo.rotateX(-Math.PI * 0.5);
    this.tileOverlayDecalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.tileOverlayDecalInstanced = new THREE.InstancedMesh(
      this.tileOverlayDecalGeo,
      this.tileOverlayDecalMat,
      MAX_TILE_OVERLAY_DECALS
    );
    this.tileOverlayDecalInstanced.frustumCulled = false;
    this.tileOverlayDecalInstanced.count = 0;
    this.tileOverlayDecalInstanced.receiveShadow = true;
    this.tileOverlayDecalInstanced.renderOrder = -6;
    this.tileOverlayDecalInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.tileOverlayDecalInstanced);

    this.tileOverlayHazardGeo = new THREE.PlaneGeometry(
      CAPYTORIO_TILE_SIZE * 0.86,
      CAPYTORIO_TILE_SIZE * 0.24
    );
    this.tileOverlayHazardGeo.rotateX(-Math.PI * 0.5);
    this.tileOverlayHazardMat = new THREE.MeshStandardMaterial({
      color: 0x1e2229,
      roughness: 0.82,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.tileOverlayHazardInstanced = new THREE.InstancedMesh(
      this.tileOverlayHazardGeo,
      this.tileOverlayHazardMat,
      MAX_TILE_OVERLAY_HAZARDS
    );
    this.tileOverlayHazardInstanced.frustumCulled = false;
    this.tileOverlayHazardInstanced.count = 0;
    this.tileOverlayHazardInstanced.receiveShadow = true;
    this.tileOverlayHazardInstanced.renderOrder = -5;
    this.tileOverlayHazardInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.tileOverlayHazardInstanced);
  }

  private syncTileOverlayDecals(
    engine: CapytorioFactoryEngine,
    altitudeRadius: number
  ): void {
    const isSpacePlatform = engine.surfaceId.startsWith('space_platform');
    const showDecals = !isSpacePlatform && altitudeRadius < 420 && engine.surfaceTileOverlays.size > 0;
    this.tileOverlayDecalInstanced.visible = showDecals;
    this.tileOverlayHazardInstanced.visible = showDecals;
    if (!showDecals) return;

    const rev = engine.surfaceTileOverlays.revision * 1009 + engine.groundHeightRevision;
    if (
      rev === this.lastSyncedTileOverlayRev &&
      engine.surfaceId === this.lastSyncedTileOverlaySurface
    ) {
      return;
    }
    this.lastSyncedTileOverlayRev = rev;
    this.lastSyncedTileOverlaySurface = engine.surfaceId;

    let decalCount = 0;
    let hazardCount = 0;
    engine.surfaceTileOverlays.forEachTile((gx, gz, kind) => {
      if (decalCount >= MAX_TILE_OVERLAY_DECALS) return;
      const spec = CAPYTORIO_TILE_OVERLAY_SPECS[kind];
      const wx = CAPYTORIO_WORLD_ORIGIN_X + gx * CAPYTORIO_TILE_SIZE;
      const wz = CAPYTORIO_WORLD_ORIGIN_Z + gz * CAPYTORIO_TILE_SIZE;
      const groundY = engine.getTileGroundHeightAt(gx, gz);
      _tileOverlayDummy.position.set(wx, groundY + 0.022, wz);
      _tileOverlayDummy.rotation.set(0, 0, 0);
      _tileOverlayDummy.scale.set(1, 1, 1);
      _tileOverlayDummy.updateMatrix();
      this.tileOverlayDecalInstanced.setMatrixAt(decalCount, _tileOverlayDummy.matrix);
      _tileOverlayColor.setHex(spec.colorHex);
      this.tileOverlayDecalInstanced.setColorAt(decalCount, _tileOverlayColor);
      decalCount++;

      if (
        (kind === 'hazard_concrete' || kind === 'refined_hazard_concrete') &&
        hazardCount + 2 <= MAX_TILE_OVERLAY_HAZARDS
      ) {
        _tileOverlayDummy.position.set(wx - 0.32, groundY + 0.028, wz - 0.32);
        _tileOverlayDummy.rotation.set(0, Math.PI * 0.25, 0);
        _tileOverlayDummy.scale.set(1, 1, 1);
        _tileOverlayDummy.updateMatrix();
        this.tileOverlayHazardInstanced.setMatrixAt(hazardCount++, _tileOverlayDummy.matrix);

        _tileOverlayDummy.position.set(wx + 0.32, groundY + 0.028, wz + 0.32);
        _tileOverlayDummy.rotation.set(0, Math.PI * 0.25, 0);
        _tileOverlayDummy.updateMatrix();
        this.tileOverlayHazardInstanced.setMatrixAt(hazardCount++, _tileOverlayDummy.matrix);
      }
    });

    this.tileOverlayDecalInstanced.count = decalCount;
    this.tileOverlayDecalInstanced.instanceMatrix.needsUpdate = true;
    if (this.tileOverlayDecalInstanced.instanceColor) {
      this.tileOverlayDecalInstanced.instanceColor.needsUpdate = true;
    }
    this.tileOverlayHazardInstanced.count = hazardCount;
    this.tileOverlayHazardInstanced.instanceMatrix.needsUpdate = true;
  }

  private createRingRuntime(
    cfg: CapytorioClipmapRingConfig,
    totalRings: number,
    initialMapGenRev: number
  ): ClipmapRingRuntime {
    const uniforms: ClipmapShaderUniforms = {
      uRingAlpha: { value: 1.0 },
      uFeatherInner: { value: cfg.index === totalRings - 1 ? 0.78 : 0.84 },
      uFeatherOuter: { value: 0.99 },
      uBakedRadiusUv: { value: 0.0 },
      uHazeStrength: { value: 0.0 },
      uHazeColor: { value: new THREE.Color(0x88c9f2) },
      uWorldSpanM: { value: cfg.worldSpanMeters },
      uRingOriginXZ: { value: new THREE.Vector2(0, 0) },
      uMicroGrainStrength: { value: 0.0 },
    };

    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: null,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.36,
      fog: false,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
    });

    material.customProgramCacheKey = () => 'capytorio-clipmap-ring-v2';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uRingAlpha = uniforms.uRingAlpha;
      shader.uniforms.uFeatherInner = uniforms.uFeatherInner;
      shader.uniforms.uFeatherOuter = uniforms.uFeatherOuter;
      shader.uniforms.uBakedRadiusUv = uniforms.uBakedRadiusUv;
      shader.uniforms.uHazeStrength = uniforms.uHazeStrength;
      shader.uniforms.uHazeColor = uniforms.uHazeColor;
      shader.uniforms.uWorldSpanM = uniforms.uWorldSpanM;
      shader.uniforms.uRingOriginXZ = uniforms.uRingOriginXZ;
      shader.uniforms.uMicroGrainStrength = uniforms.uMicroGrainStrength;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uRingAlpha;
uniform float uFeatherInner;
uniform float uFeatherOuter;
uniform float uBakedRadiusUv;
uniform float uHazeStrength;
uniform vec3 uHazeColor;
uniform float uWorldSpanM;
uniform vec2 uRingOriginXZ;
uniform float uMicroGrainStrength;`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `#ifdef USE_MAP
  float capyEdgeDist = length((vMapUv - vec2(0.5)) * 2.0);
  float capyEffOuter = min(uFeatherOuter, uBakedRadiusUv);
  float capyFeatherBand = min(0.16, capyEffOuter * 0.35);
  float capyEffInner = min(uFeatherInner, max(0.0, capyEffOuter - capyFeatherBand));
  float capyFeather = (capyEffOuter <= 0.005)
    ? 0.0
    : (1.0 - smoothstep(capyEffInner, capyEffOuter, capyEdgeDist));
  if (uMicroGrainStrength > 0.002) {
    vec2 capyWp = uRingOriginXZ + vMapUv * uWorldSpanM;
    float gHi = sin(capyWp.x * 0.37 + 0.5) * cos(capyWp.y * 0.33 - 0.8);
    float gMid = sin((capyWp.x + capyWp.y) * 0.13 + 1.2) * cos((capyWp.x - capyWp.y) * 0.11 - 0.4);
    float grain = (gHi * 0.55 + gMid * 0.45) * uMicroGrainStrength;
    float maxC = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
    float minC = min(gl_FragColor.r, min(gl_FragColor.g, gl_FragColor.b));
    float sat = (maxC > 0.001) ? ((maxC - minC) / maxC) : 0.0;
    float landMask = 1.0 - smoothstep(0.42, 0.72, sat);
    gl_FragColor.rgb = max(vec3(0.0), gl_FragColor.rgb * (1.0 + grain * landMask));
  }
  float capyHaze = clamp(uHazeStrength * (0.78 + 0.40 * capyEdgeDist), 0.0, 0.72);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, capyHaze);
  gl_FragColor.a *= uRingAlpha * capyFeather;
#else
  gl_FragColor.a = 0.0;
#endif
#include <tonemapping_fragment>`
        );
    };

    const chunksPerAxis = Math.max(1, Math.floor(cfg.texSize / CHUNK_SIZE));
    const totalChunks = chunksPerAxis * chunksPerAxis;
    const slots = getCenterOutwardSlots(chunksPerAxis);

    const mesh = new THREE.Mesh(this.sharedPlaneGeo, material);
    mesh.scale.set(cfg.worldSpanMeters, 1, cfg.worldSpanMeters);
    mesh.position.set(CAPYTORIO_WORLD_ORIGIN_X, cfg.yOffset, CAPYTORIO_WORLD_ORIGIN_Z);
    mesh.renderOrder = cfg.renderOrder;
    mesh.receiveShadow = cfg.index === 0;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.userData.ignoreCameraFade = true;
    this.root.add(mesh);

    return {
      config: cfg,
      chunksPerAxis,
      totalChunks,
      slots,
      mesh,
      material,
      texture: null,
      terrainPixels: null,
      displayPixels: null,
      scratchShiftPixels: null,
      chunkBaked: new Uint8Array(totalChunks),
      scratchShiftBaked: new Uint8Array(totalChunks),
      uniforms,
      targetBakedRadiusUv: 0,
      originCx: 0,
      originCy: 0,
      initialized: false,
      dirtyChunkCount: totalChunks,
      factoryDirty: true,
      pendingUploadCount: 0,
      lastUploadTimeSec: -1,
      lastMapGenRev: initialMapGenRev,
      lastTopoRev: -1,
    };
  }

  private ensureRingAllocated(ring: ClipmapRingRuntime): void {
    if (ring.texture && ring.terrainPixels && ring.displayPixels && ring.scratchShiftPixels) {
      return;
    }
    const cfg = ring.config;
    const pixelBytes = cfg.texSize * cfg.texSize * 4;
    const terrainPixels = new Uint8Array(pixelBytes);
    const displayPixels = new Uint8Array(pixelBytes);
    const scratchShiftPixels = new Uint8Array(pixelBytes);
    fillUnbakedPixelsNeutral(terrainPixels);
    displayPixels.set(terrainPixels);
    fillUnbakedPixelsNeutral(scratchShiftPixels);

    const texture = new THREE.DataTexture(
      displayPixels,
      cfg.texSize,
      cfg.texSize,
      THREE.RGBAFormat
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 8;
    texture.needsUpdate = true;

    ring.terrainPixels = terrainPixels;
    ring.displayPixels = displayPixels;
    ring.scratchShiftPixels = scratchShiftPixels;
    ring.texture = texture;
    ring.material.map = texture;
    ring.material.needsUpdate = true;
  }

  public getTerrainQualityMode(): ResolvedCapytorioTerrainQuality {
    return this.terrainQualityMode;
  }

  /**
   * Switches active clipmap inner ring resolution (`standard` 512px vs `ultra` 1024px on Rings 0..3).
   * Disposes and reallocates only rings whose `texSize` changed so switching in Settings is glitch-free.
   */
  public setTerrainQualityMode(mode: ResolvedCapytorioTerrainQuality): boolean {
    if (mode === this.terrainQualityMode) return false;
    this.terrainQualityMode = mode;
    const nextConfigs = resolveCapytorioClipmapRings(mode);
    const curRev = getCapytorioMapGenRevision();
    for (let i = 0; i < nextConfigs.length && i < this.rings.length; i++) {
      const ring = this.rings[i];
      const nextCfg = nextConfigs[i];
      const sizeChanged = ring.config.texSize !== nextCfg.texSize;
      ring.config = nextCfg;
      ring.uniforms.uWorldSpanM.value = nextCfg.worldSpanMeters;
      ring.mesh.scale.set(nextCfg.worldSpanMeters, 1, nextCfg.worldSpanMeters);
      ring.mesh.renderOrder = nextCfg.renderOrder;
      if (sizeChanged) {
        ring.mesh.visible = false;
        if (ring.texture) {
          ring.texture.dispose();
          ring.texture = null;
          ring.material.map = null;
          ring.material.needsUpdate = true;
        }
        ring.terrainPixels = null;
        ring.displayPixels = null;
        ring.scratchShiftPixels = null;
        ring.chunksPerAxis = Math.max(1, Math.floor(nextCfg.texSize / CHUNK_SIZE));
        ring.totalChunks = ring.chunksPerAxis * ring.chunksPerAxis;
        ring.slots = getCenterOutwardSlots(ring.chunksPerAxis);
        ring.chunkBaked = new Uint8Array(ring.totalChunks);
        ring.scratchShiftBaked = new Uint8Array(ring.totalChunks);
        ring.initialized = false;
        ring.dirtyChunkCount = ring.totalChunks;
        ring.factoryDirty = true;
        ring.pendingUploadCount = 0;
        ring.lastUploadTimeSec = -1;
        ring.lastMapGenRev = curRev;
        ring.targetBakedRadiusUv = 0;
        ring.uniforms.uBakedRadiusUv.value = 0;
      }
    }
    return true;
  }

  /**
   * Synchronizes all 10 dyadic clipmap rings, live factory pixels, 3D painted tile decals,
   * frustum gameplay/cliff prefetching, and drifting patchy clouds with zero per-frame heap allocations.
   */
  public sync(
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    timeSec: number,
    altitudeRadius: number,
    lod: CapytorioAltitudeLodState,
    fpsHealthy: boolean = true,
    cliffPrefetchBounds?: {
      minGx: number;
      maxGx: number;
      minGz: number;
      maxGz: number;
      centerGx?: number;
      centerGz?: number;
      velDirX?: number;
      velDirZ?: number;
      leadChunksX?: number;
      leadChunksZ?: number;
    } | null
  ): void {
    this.syncTileOverlayDecals(engine, altitudeRadius);
    const camTileX = (camX - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE;
    const camTileZ = (camZ - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE;
    const curMapGenRev = getCapytorioMapGenRevision();
    const curPlanetId = getActiveCapytorioPlanet();
    const curTopoRev = engine.topologyRevision;

    this.terrainWorker.syncConfig(curMapGenRev, getActiveCapytorioMapGen(), true, curPlanetId);
    if (altitudeRadius < 250) {
      this.terrainWorker.prefetchGameplayChunksAround(camTileX, camTileZ, 2);
    }
    if (cliffPrefetchBounds) {
      const prefCenterX =
        typeof cliffPrefetchBounds.centerGx === 'number'
          ? cliffPrefetchBounds.centerGx
          : camTileX;
      const prefCenterZ =
        typeof cliffPrefetchBounds.centerGz === 'number'
          ? cliffPrefetchBounds.centerGz
          : camTileZ;
      const leadX = cliffPrefetchBounds.leadChunksX ?? 0;
      const leadZ = cliffPrefetchBounds.leadChunksZ ?? 0;
      const centerCx = Math.floor(prefCenterX / CHUNK_SIZE);
      const centerCz = Math.floor(prefCenterZ / CHUNK_SIZE);
      const minCx = Math.floor(cliffPrefetchBounds.minGx / CHUNK_SIZE) - 1 + Math.min(0, leadX);
      const maxCx = Math.floor(cliffPrefetchBounds.maxGx / CHUNK_SIZE) + 1 + Math.max(0, leadX);
      const minCz = Math.floor(cliffPrefetchBounds.minGz / CHUNK_SIZE) - 1 + Math.min(0, leadZ);
      const maxCz = Math.floor(cliffPrefetchBounds.maxGz / CHUNK_SIZE) + 1 + Math.max(0, leadZ);
      this.terrainWorker.prefetchGameplayChunksInBounds(
        minCx,
        maxCx,
        minCz,
        maxCz,
        centerCx,
        centerCz,
        cliffPrefetchBounds.velDirX ?? 0,
        cliffPrefetchBounds.velDirZ ?? 0
      );
    }

    // Sync planet-specific atmospheric haze & cloud deck tints with zero allocations
    const pSpec = getCapytorioPlanetOrbitSpec(curPlanetId);
    this.hazeColorDay.setHex(pSpec.hazeDayHex);
    this.hazeColorHigh.setHex(pSpec.hazeHighHex);
    (this.cloudLowerMat.uniforms.uSunColor.value as THREE.Color).setRGB(
      pSpec.cloudSunRgb[0],
      pSpec.cloudSunRgb[1],
      pSpec.cloudSunRgb[2]
    );
    (this.cloudLowerMat.uniforms.uShadowColor.value as THREE.Color).setRGB(
      pSpec.cloudShadowRgb[0],
      pSpec.cloudShadowRgb[1],
      pSpec.cloudShadowRgb[2]
    );
    (this.cloudUpperMat.uniforms.uSunColor.value as THREE.Color).setRGB(
      pSpec.cloudSunRgb[0],
      pSpec.cloudSunRgb[1],
      pSpec.cloudSunRgb[2]
    );
    (this.cloudUpperMat.uniforms.uShadowColor.value as THREE.Color).setRGB(
      pSpec.cloudShadowRgb[0],
      pSpec.cloudShadowRgb[1],
      pSpec.cloudShadowRgb[2]
    );

    // Smooth atmospheric haze tint shift from lower atmosphere to stratospheric altitude
    const highAtmoMix = Math.max(0, Math.min(1, (lod.logAlt - 3.9) / 1.1));
    this.hazeColorScratch.copy(this.hazeColorDay).lerp(this.hazeColorHigh, highAtmoMix);

    const frameStartMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const bakeBudgetMs = !this.hasCompletedInitialWarmup
      ? fpsHealthy
        ? 4.0
        : 2.0
      : fpsHealthy
        ? 3.5
        : 1.5;
    let totalChunksBakedThisFrame = 0;
    const workerAvailable = this.terrainWorker.isWorkerActive();
    const groundDeckCoversCenter = lod.groundDeckAlpha >= 0.95;
    // Never dissolve outer clipmap rings into a transparent void before the baked planet globe map is ready!
    const activePlanetMapReady = this.terrainWorker.getBakedPlanetMap(curPlanetId) !== null;
    const effectiveClipmapOpacity = activePlanetMapReady ? lod.clipmapOpacity : 1.0;

    // 1. Evaluate visibility for all 10 rings and prioritize primary active rings (alpha >= 0.25) first
    const ringCount = this.rings.length;
    let visibleCount = 0;
    let finestPrimaryRingIdx = -1;
    for (let i = 0; i < ringCount; i++) {
      const ring = this.rings[i];
      const ringAlpha = evaluateClipmapRingAlpha(
        ring.config,
        altitudeRadius,
        effectiveClipmapOpacity
      );
      this.ringAlphaScratch[i] = ringAlpha;
      const isVisible = ringAlpha > 0.004;
      ring.mesh.visible = isVisible;
      if (isVisible && ringAlpha >= 0.25) {
        if (finestPrimaryRingIdx < 0) finestPrimaryRingIdx = i;
        this.ringOrderScratch[visibleCount++] = i;
      }
    }
    for (let i = 0; i < ringCount; i++) {
      const a = this.ringAlphaScratch[i];
      if (a > 0.004 && a < 0.25) {
        if (finestPrimaryRingIdx < 0) finestPrimaryRingIdx = i;
        this.ringOrderScratch[visibleCount++] = i;
      }
    }

    // Subtle world-space surface micro-grain keeps 0.25–6 km terrain crisp without aliasing or shimmer
    const microGrainAltFade =
      lod.logAlt <= 2.35
        ? 1.0
        : lod.logAlt >= 3.95
          ? 0.0
          : 1.0 - (lod.logAlt - 2.35) / (3.95 - 2.35);

    for (let vi = 0; vi < visibleCount; vi++) {
      const i = this.ringOrderScratch[vi];
      const ring = this.rings[i];
      const cfg = ring.config;
      const ringAlpha = this.ringAlphaScratch[i];
      this.ensureRingAllocated(ring);

      // Keep shadow reception on Ring 0 ONLY near ground level so zooming out never darkens
      // Ring 0 into a contrasting circular disc over Ring 1.
      const wantShadow = i === 0 && altitudeRadius <= 220;
      if (ring.mesh.receiveShadow !== wantShadow) {
        ring.mesh.receiveShadow = wantShadow;
      }

      if (!ring.material.depthTest) {
        ring.material.depthTest = true;
      }
      ring.mesh.renderOrder = cfg.renderOrder;

      ring.uniforms.uRingAlpha.value = ringAlpha;
      ring.uniforms.uHazeStrength.value = lod.hazeStrength;
      ring.uniforms.uHazeColor.value.copy(this.hazeColorScratch);
      ring.uniforms.uMicroGrainStrength.value =
        cfg.scale <= 8 ? 0.032 * microGrainAltFade : 0.0;

      let bakedMaskChanged = false;
      if (ring.lastMapGenRev !== curMapGenRev) {
        ring.lastMapGenRev = curMapGenRev;
        ring.chunkBaked.fill(0);
        if (ring.terrainPixels) fillUnbakedPixelsNeutral(ring.terrainPixels);
        ring.dirtyChunkCount = ring.totalChunks;
        ring.factoryDirty = true;
        ring.pendingUploadCount = 0;
        ring.targetBakedRadiusUv = 0;
        ring.uniforms.uBakedRadiusUv.value = 0;
        bakedMaskChanged = true;
      }

      if (ring.lastTopoRev !== curTopoRev) {
        ring.lastTopoRev = curTopoRev;
        ring.factoryDirty = true;
      }

      const chunkTileSpan = CHUNK_SIZE * cfg.scale;
      const desiredOriginCx = Math.floor(camTileX / chunkTileSpan) - ring.chunksPerAxis / 2;
      const desiredOriginCy = Math.floor(camTileZ / chunkTileSpan) - ring.chunksPerAxis / 2;

      if (!ring.initialized || desiredOriginCx !== ring.originCx || desiredOriginCy !== ring.originCy) {
        this.recenterRing(ring, desiredOriginCx, desiredOriginCy);
        bakedMaskChanged = true;
      }

      // Position ring plane cleanly aligned to chunk boundaries
      const startTileX = ring.originCx * chunkTileSpan;
      const startTileZ = ring.originCy * chunkTileSpan;
      const centerTileX = startTileX + (cfg.texSize * cfg.scale) * 0.5 - 0.5;
      const centerTileZ = startTileZ + (cfg.texSize * cfg.scale) * 0.5 - 0.5;
      const worldCenterX = CAPYTORIO_WORLD_ORIGIN_X + centerTileX * CAPYTORIO_TILE_SIZE;
      const worldCenterZ = CAPYTORIO_WORLD_ORIGIN_Z + centerTileZ * CAPYTORIO_TILE_SIZE;
      ring.mesh.position.set(worldCenterX, cfg.yOffset, worldCenterZ);
      ring.uniforms.uRingOriginXZ.value.set(
        worldCenterX - cfg.worldSpanMeters * 0.5,
        worldCenterZ - cfg.worldSpanMeters * 0.5
      );

      // Incrementally bake dirty 32x32 chunks outward from ring center off-thread (or within strict frame budget).
      let bakedInnerChunk = false;
      const isPrimarySyncRing = i === finestPrimaryRingIdx;
      if (ring.dirtyChunkCount > 0) {
        const useWorkerForRing = workerAvailable;
        const slots = ring.slots;
        for (let s = 0; s < slots.length; s++) {
          const slot = slots[s];
          if (ring.chunkBaked[slot.idx] === 1) continue;

          if (useWorkerForRing) {
            // Only synchronously fall back on the 4 innermost chunks of the primary active ring when
            // groundDeck isn't already covering the center AND we still have main-thread budget left.
            const canSyncBakeInner =
              isPrimarySyncRing &&
              !groundDeckCoversCenter &&
              s < 4 &&
              totalChunksBakedThisFrame < 1 &&
              (typeof performance === 'undefined' ||
                performance.now() - frameStartMs < bakeBudgetMs);
            const readyRgba = canSyncBakeInner
              ? this.terrainWorker.getCachedMacroChunk(
                  cfg.scale,
                  ring.originCx + slot.sx,
                  ring.originCy + slot.sy
                )
              : this.terrainWorker.getOrQueueMacroChunk(
                  cfg.scale,
                  ring.originCx + slot.sx,
                  ring.originCy + slot.sy
                );
            if (readyRgba) {
              this.blitChunkToRing(ring, slot.sx, slot.sy, readyRgba);
              ring.chunkBaked[slot.idx] = 1;
              ring.dirtyChunkCount--;
              ring.pendingUploadCount++;
              bakedMaskChanged = true;
              if (s < 16) bakedInnerChunk = true;
              continue;
            }
            if (canSyncBakeInner) {
              const syncRgba = this.terrainWorker.bakeMacroChunkSync(
                cfg.scale,
                ring.originCx + slot.sx,
                ring.originCy + slot.sy
              );
              if (syncRgba) {
                this.blitChunkToRing(ring, slot.sx, slot.sy, syncRgba);
                ring.chunkBaked[slot.idx] = 1;
                ring.dirtyChunkCount--;
                ring.pendingUploadCount++;
                bakedMaskChanged = true;
                bakedInnerChunk = true;
                totalChunksBakedThisFrame++;
              }
            }
            continue;
          }

          if (
            totalChunksBakedThisFrame >= 1 &&
            typeof performance !== 'undefined' &&
            performance.now() - frameStartMs >= bakeBudgetMs
          ) {
            break;
          }

          const chunkRgba = getOrBakeCapytorioClipmapChunkRGBA(
            cfg.scale,
            ring.originCx + slot.sx,
            ring.originCy + slot.sy
          );
          this.blitChunkToRing(ring, slot.sx, slot.sy, chunkRgba);
          ring.chunkBaked[slot.idx] = 1;
          ring.dirtyChunkCount--;
          ring.pendingUploadCount++;
          bakedMaskChanged = true;
          if (s < 16) bakedInnerChunk = true;
          totalChunksBakedThisFrame++;
        }
      }

      if (bakedMaskChanged) {
        ring.targetBakedRadiusUv = computeContiguousBakedRadiusUv(
          ring.chunkBaked,
          ring.chunksPerAxis,
          cfg.texSize,
          4.0
        );
      }
      // Glide circular reveal smoothly outward while snapping down immediately if recenter shrank it
      const curRadius = ring.uniforms.uBakedRadiusUv.value;
      const targetRadius = ring.targetBakedRadiusUv;
      if (targetRadius < curRadius || targetRadius - curRadius < 0.008) {
        ring.uniforms.uBakedRadiusUv.value = targetRadius;
      } else {
        ring.uniforms.uBakedRadiusUv.value = curRadius + (targetRadius - curRadius) * 0.35;
      }

      const shouldUploadTexture =
        ring.factoryDirty ||
        (ring.pendingUploadCount > 0 &&
          (ring.dirtyChunkCount === 0 ||
            bakedInnerChunk ||
            ring.pendingUploadCount >= 16 ||
            ring.lastUploadTimeSec < 0 ||
            timeSec - ring.lastUploadTimeSec >= 0.14));

      if (shouldUploadTexture && ring.texture) {
        this.compositeFactoryIntoRing(ring, engine);
        ring.factoryDirty = false;
        ring.pendingUploadCount = 0;
        ring.lastUploadTimeSec = timeSec;
        ring.texture.needsUpdate = true;
      }
    }

    if (totalChunksBakedThisFrame === 0) {
      this.hasCompletedInitialWarmup = true;
    }

    // Cloud strata are disabled so land stays clearly visible from all high altitudes
    this.cloudLowerMesh.visible = false;
    this.cloudUpperMesh.visible = false;
  }

  /**
   * Forces synchronous baking of all currently active visible chunks (used in tests or instant snaps).
   */
  public flushVisibleRings(engine: CapytorioFactoryEngine): void {
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      if (!ring.mesh.visible) continue;
      this.ensureRingAllocated(ring);
      let changed = ring.pendingUploadCount > 0;
      const slots = ring.slots;
      for (let s = 0; s < slots.length; s++) {
        const slot = slots[s];
        if (ring.chunkBaked[slot.idx] === 1) continue;
        const chunkRgba = getOrBakeCapytorioClipmapChunkRGBA(
          ring.config.scale,
          ring.originCx + slot.sx,
          ring.originCy + slot.sy
        );
        this.blitChunkToRing(ring, slot.sx, slot.sy, chunkRgba);
        ring.chunkBaked[slot.idx] = 1;
        ring.dirtyChunkCount--;
        changed = true;
      }
      ring.targetBakedRadiusUv = 1.0;
      ring.uniforms.uBakedRadiusUv.value = 1.0;
      if ((changed || ring.factoryDirty) && ring.texture) {
        this.compositeFactoryIntoRing(ring, engine);
        ring.factoryDirty = false;
        ring.pendingUploadCount = 0;
        ring.texture.needsUpdate = true;
      }
    }
  }

  private recenterRing(ring: ClipmapRingRuntime, newOriginCx: number, newOriginCy: number): void {
    this.ensureRingAllocated(ring);
    const terrainPixels = ring.terrainPixels!;
    const dst = ring.scratchShiftPixels!;
    const texSize = ring.config.texSize;
    const chunksPerAxis = ring.chunksPerAxis;
    const totalChunks = ring.totalChunks;
    if (!ring.initialized) {
      ring.originCx = newOriginCx;
      ring.originCy = newOriginCy;
      ring.initialized = true;
      ring.chunkBaked.fill(0);
      fillUnbakedPixelsNeutral(terrainPixels);
      ring.dirtyChunkCount = totalChunks;
      ring.factoryDirty = true;
      ring.targetBakedRadiusUv = 0;
      ring.uniforms.uBakedRadiusUv.value = 0;
      return;
    }

    const dxChunks = newOriginCx - ring.originCx;
    const dyChunks = newOriginCy - ring.originCy;
    ring.originCx = newOriginCx;
    ring.originCy = newOriginCy;

    if (Math.abs(dxChunks) >= chunksPerAxis || Math.abs(dyChunks) >= chunksPerAxis) {
      ring.chunkBaked.fill(0);
      fillUnbakedPixelsNeutral(terrainPixels);
      ring.dirtyChunkCount = totalChunks;
      ring.factoryDirty = true;
      ring.targetBakedRadiusUv = 0;
      ring.uniforms.uBakedRadiusUv.value = 0;
      return;
    }

    // Copy overlapping chunks into neutral-filled scratch buffers so panning reuses baked terrain
    // with zero WASM cost and NEVER leaves `(0,0,0,0)` pure-black borders!
    ring.scratchShiftBaked.fill(0);
    fillUnbakedPixelsNeutral(dst);
    let keptCount = 0;

    for (let sy = 0; sy < chunksPerAxis; sy++) {
      const oldSy = sy + dyChunks;
      for (let sx = 0; sx < chunksPerAxis; sx++) {
        const oldSx = sx + dxChunks;
        const newSlot = sy * chunksPerAxis + sx;
        if (
          oldSx >= 0 &&
          oldSx < chunksPerAxis &&
          oldSy >= 0 &&
          oldSy < chunksPerAxis &&
          ring.chunkBaked[oldSy * chunksPerAxis + oldSx] === 1
        ) {
          ring.scratchShiftBaked[newSlot] = 1;
          keptCount++;
          const srcX0 = oldSx * CHUNK_SIZE;
          const srcY0 = oldSy * CHUNK_SIZE;
          const dstX0 = sx * CHUNK_SIZE;
          const dstY0 = sy * CHUNK_SIZE;
          for (let row = 0; row < CHUNK_SIZE; row++) {
            const sOff = ((srcY0 + row) * texSize + srcX0) * 4;
            const dOff = ((dstY0 + row) * texSize + dstX0) * 4;
            dst.set(terrainPixels.subarray(sOff, sOff + CHUNK_SIZE * 4), dOff);
          }
        }
      }
    }

    terrainPixels.set(dst);
    ring.chunkBaked.set(ring.scratchShiftBaked);
    ring.dirtyChunkCount = totalChunks - keptCount;
    ring.factoryDirty = true;
    ring.targetBakedRadiusUv = computeContiguousBakedRadiusUv(
      ring.chunkBaked,
      chunksPerAxis,
      texSize,
      4.0
    );
    ring.uniforms.uBakedRadiusUv.value = Math.min(
      ring.uniforms.uBakedRadiusUv.value,
      ring.targetBakedRadiusUv
    );
  }

  private blitChunkToRing(
    ring: ClipmapRingRuntime,
    slotX: number,
    slotY: number,
    chunkRgba: Uint8Array
  ): void {
    const dst = ring.terrainPixels;
    if (!dst) return;
    const texSize = ring.config.texSize;
    const dstX0 = slotX * CHUNK_SIZE;
    const dstY0 = slotY * CHUNK_SIZE;
    const rowBytes = CHUNK_SIZE * 4;

    for (let row = 0; row < CHUNK_SIZE; row++) {
      const sOff = row * rowBytes;
      const dOff = ((dstY0 + row) * texSize + dstX0) * 4;
      dst.set(chunkRgba.subarray(sOff, sOff + rowBytes), dOff);
    }
  }

  /**
   * Copies pure baked Capys World terrain into the GPU texture buffer and stamps every live built
   * machine & transport belt footprint so the player's factory shrinks naturally down to 1 pixel.
   */
  private compositeFactoryIntoRing(ring: ClipmapRingRuntime, engine: CapytorioFactoryEngine): void {
    const display = ring.displayPixels;
    const terrain = ring.terrainPixels;
    if (!display || !terrain) return;
    display.set(terrain);

    if (engine.machines.size === 0 && engine.surfaceTileOverlays.size === 0) return;

    const cfg = ring.config;
    const texSize = cfg.texSize;
    const scale = cfg.scale;
    const originTileX = ring.originCx * CHUNK_SIZE * scale;
    const originTileZ = ring.originCy * CHUNK_SIZE * scale;
    const maxTileX = originTileX + texSize * scale;
    const maxTileZ = originTileZ + texSize * scale;

    // 1. Stamp painted surface tiles (landfill, concrete, hazard stripes, Swamp World soils, etc.) first
    if (engine.surfaceTileOverlays.size > 0) {
      engine.surfaceTileOverlays.forEachTile((gx, gz, kind) => {
        if (gx < originTileX || gx >= maxTileX || gz < originTileZ || gz >= maxTileZ) {
          return;
        }
        const px = Math.floor((gx - originTileX) / scale);
        const py = Math.floor((gz - originTileZ) / scale);
        if (px < 0 || px >= texSize || py < 0 || py >= texSize) return;
        const hex = CAPYTORIO_TILE_OVERLAY_SPECS[kind].colorHex;
        const off = (py * texSize + px) * 4;
        display[off] = (hex >> 16) & 0xff;
        display[off + 1] = (hex >> 8) & 0xff;
        display[off + 2] = hex & 0xff;
        display[off + 3] = 255;
      });
    }

    if (engine.machines.size === 0) return;

    for (const m of engine.machines.values()) {
      const fp = engine.getMachineFootprint(m);
      const gx0 = m.gx;
      const gz0 = m.gz;
      const gx1 = gx0 + fp.width - 1;
      const gz1 = gz0 + fp.height - 1;

      if (gx1 < originTileX || gx0 >= maxTileX || gz1 < originTileZ || gz0 >= maxTileZ) {
        continue;
      }

      const hex = getCapytorioMachineProxyColorHex(m.type, m.variantItemId);
      const cr = (hex >> 16) & 0xff;
      const cg = (hex >> 8) & 0xff;
      const cb = hex & 0xff;

      const px0 = Math.max(0, Math.floor((gx0 - originTileX) / scale));
      const px1 = Math.min(texSize - 1, Math.floor((gx1 - originTileX) / scale));
      const pz0 = Math.max(0, Math.floor((gz0 - originTileZ) / scale));
      const pz1 = Math.min(texSize - 1, Math.floor((gz1 - originTileZ) / scale));

      // Subtle 3D roof highlight on Ring 0/1, crisp industrial beacon weight at orbital Ring 2..8
      const blend =
        scale === 1
          ? 0.96
          : scale <= 4
            ? 0.92
            : scale <= 16
              ? 0.88
              : 0.84;
      const invBlend = 1.0 - blend;

      for (let py = pz0; py <= pz1; py++) {
        const isSouthRim = scale === 1 && py === pz1 && pz1 > pz0;
        const rowOff = py * texSize;
        for (let px = px0; px <= px1; px++) {
          const isEastRim = scale === 1 && px === px1 && px1 > px0;
          const shade = isSouthRim || isEastRim ? 0.72 : 1.04;
          const idx = (rowOff + px) * 4;
          display[idx] = Math.min(255, Math.round(display[idx] * invBlend + cr * shade * blend));
          display[idx + 1] = Math.min(255, Math.round(display[idx + 1] * invBlend + cg * shade * blend));
          display[idx + 2] = Math.min(255, Math.round(display[idx + 2] * invBlend + cb * shade * blend));
          display[idx + 3] = 255;
        }
      }
    }
  }

  /** Returns the latest off-thread baked equirectangular planet map if ready. */
  public getBakedPlanetMap(planetId: CapytorioPlanetId = getActiveCapytorioPlanet()): BakedCapysWorldPlanetSurfaceMap | null {
    return this.terrainWorker.getBakedPlanetMap(planetId);
  }

  /** Requests an off-thread bake (full 4-tier pyramid or overview) for any Space Age planet. */
  public requestPlanetMapForPlanet(
    planetId: CapytorioPlanetId,
    includePyramid: boolean = true,
    allowSyncFallback: boolean = false
  ): BakedCapysWorldPlanetSurfaceMap | null {
    const rev = getCapytorioMapGenRevision();
    this.terrainWorker.syncConfig(rev, getActiveCapytorioMapGen(), false, getActiveCapytorioPlanet());
    return this.terrainWorker.requestPlanetMapForPlanet(
      planetId,
      DEFAULT_CAPYS_WORLD_PLANET_MAP_WIDTH,
      DEFAULT_CAPYS_WORLD_PLANET_MAP_HEIGHT,
      includePyramid,
      allowSyncFallback
    );
  }

  /** Queues background equirectangular overview maps for the other CapySol planets when entering orbit. */
  public requestSolarSystemOverviewPlanetMaps(): void {
    const rev = getCapytorioMapGenRevision();
    this.terrainWorker.syncConfig(rev, getActiveCapytorioMapGen(), false, getActiveCapytorioPlanet());
    this.terrainWorker.requestSolarSystemOverviewPlanetMaps();
  }

  /**
   * Returns the baked planet map for the active revision, synchronously baking a fallback
   * if Web Workers are unavailable (e.g. Node.js tests or immediate orbital jump before worker finishes).
   */
  public ensurePlanetMapBakedSync(
    width: number = DEFAULT_CAPYS_WORLD_PLANET_MAP_WIDTH,
    height: number = DEFAULT_CAPYS_WORLD_PLANET_MAP_HEIGHT,
    planetId: CapytorioPlanetId = getActiveCapytorioPlanet()
  ): BakedCapysWorldPlanetSurfaceMap | null {
    const rev = getCapytorioMapGenRevision();
    this.terrainWorker.syncConfig(rev, getActiveCapytorioMapGen(), false, planetId);
    return this.terrainWorker.requestPlanetMapForPlanet(planetId, width, height, width >= 256, true);
  }

  public onPlanetMapReady(
    listener: (map: BakedCapysWorldPlanetSurfaceMap) => void
  ): () => void {
    return this.terrainWorker.onPlanetMapReady(listener);
  }

  private readonly outerRingProjectionScratch = {
    texture: null as THREE.DataTexture | null,
    centerTileX: 0,
    centerTileZ: 0,
    spanTiles: 0,
    readyFraction: 0,
  };

  /**
   * Returns a zero-allocation view of the outermost clipmap ring (Ring 9, 327.68 km) so
   * `SeamlessUniverseSimulator` can project the exact live terrain + factory pixels onto the
   * curved planet sphere at 1:1 physical scale with zero seam or scale jump.
   */
  public getOuterRingProjectionInfo(): {
    texture: THREE.DataTexture | null;
    centerTileX: number;
    centerTileZ: number;
    spanTiles: number;
    readyFraction: number;
  } {
    const ring = this.rings[this.rings.length - 1];
    if (!ring || !ring.initialized || !ring.texture) {
      this.outerRingProjectionScratch.texture = null;
      this.outerRingProjectionScratch.readyFraction = 0;
      return this.outerRingProjectionScratch;
    }
    const spanTiles = ring.config.texSize * ring.config.scale;
    const originTileX = ring.originCx * CHUNK_SIZE * ring.config.scale;
    const originTileZ = ring.originCy * CHUNK_SIZE * ring.config.scale;
    this.outerRingProjectionScratch.texture = ring.texture;
    this.outerRingProjectionScratch.centerTileX = originTileX + spanTiles * 0.5;
    this.outerRingProjectionScratch.centerTileZ = originTileZ + spanTiles * 0.5;
    this.outerRingProjectionScratch.spanTiles = spanTiles;
    this.outerRingProjectionScratch.readyFraction =
      (ring.totalChunks - ring.dirtyChunkCount) / ring.totalChunks;
    return this.outerRingProjectionScratch;
  }

  /** Diagnostic helper for unit tests verifying live factory rasterization and ring state */
  public getRingDebugInfo(index: number): {
    visible: boolean;
    scale: number;
    texSize: number;
    worldSpanMeters: number;
    displayPixels: Uint8Array;
    originTileX: number;
    originTileZ: number;
    bakedRadiusUv: number;
  } | null {
    const ring = this.rings[index];
    if (!ring) return null;
    this.ensureRingAllocated(ring);
    return {
      visible: ring.mesh.visible,
      scale: ring.config.scale,
      texSize: ring.config.texSize,
      worldSpanMeters: ring.config.worldSpanMeters,
      displayPixels: ring.displayPixels!,
      originTileX: ring.originCx * CHUNK_SIZE * ring.config.scale,
      originTileZ: ring.originCy * CHUNK_SIZE * ring.config.scale,
      bakedRadiusUv: ring.uniforms.uBakedRadiusUv.value,
    };
  }

  public dispose(): void {
    this.terrainWorker.dispose();
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      ring.texture?.dispose();
      ring.material.dispose();
    }
    this.rings.length = 0;
    this.sharedPlaneGeo.dispose();
    this.tileOverlayDecalInstanced.dispose();
    this.tileOverlayDecalGeo.dispose();
    this.tileOverlayDecalMat.dispose();
    this.tileOverlayHazardInstanced.dispose();
    this.tileOverlayHazardGeo.dispose();
    this.tileOverlayHazardMat.dispose();
    this.cloudLowerMat.dispose();
    this.cloudUpperMat.dispose();
    this.cloudPlaneGeo.dispose();
    this.root.clear();
  }
}
