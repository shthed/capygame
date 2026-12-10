import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { ChronoVesselRig } from '../ChronoVesselRig';
import {
  SPECULAR_SAFE_BLOOM_MAX_RADIANCE,
  SPECULAR_SAFE_BLOOM_THRESHOLD,
  evaluateSpecularSafeBloomGain,
} from './WebGl2PostProcessing';
import {
  collectUniqueMaterialRenderables,
  collectUniqueProgramRenderables,
  compileSingleObjectSafe,
  scheduleSafeAsyncShaderCompile,
} from './SafeShaderCompile';
import {
  GPU_WATER_CELL_COUNT,
  GPU_WATER_GRID_SIZE,
  TOTAL_FRUSTUM_CLUSTERS,
  binLightsIntoFrustumClusters,
  computeClusterDepthSlice,
  computeVolumetricSunShaftProjection,
  evaluateBoundingSphereVisibility,
  extractFrustumPlanesInto,
  packIndirectDrawBuffer,
  type ClusteredLightEmitter,
  type FrustumPlane6,
  type IndirectDrawBatchSpec,
  type VolumetricShaftProjection,
} from './GpuCullingAndClusterMath';
import { DEFAULT_GPU_PIPELINE_CONFIG } from './GpuEngineTypes';
import { HardwareGpuEngine, computeComposerMsaaSamples } from './HardwareGpuEngine';
import {
  bakePbrSpecialPixels,
  bakePbrSurfacePixels,
  createPlaceholderPbrNormalPixels,
  createPlaceholderPbrSurfacePixels,
  type PbrSpecialTextureKind,
  type PbrSurfaceMaterialKind,
} from './PbrTextureBakeKernel';
import {
  MIN_GPU_PROMOTION_LEVEL,
  PerformanceLogTracker,
  computeAdaptiveGpuMitigation,
  computeEffectivePixelRatio,
  findNextEffectiveMitigationLevel,
  findNextEffectivePromotionLevel,
  type AdaptiveGpuMitigationResult,
} from './FramePerformanceGovernor';
import { PerformanceProfiler } from './PerformanceProfiler';
import { AaaWorldVfxEngine } from './AaaWorldVfxEngine';
import {
  PbrTextureSynthesizer,
  STUDIO_IBL_PMREM_SIGMA_RADIANS,
} from './PbrTextureSynthesizer';
import { disposeObject3DTree } from './ThreeDisposal';
import { createSpacetimeManifoldMaterial } from '@universe/UniverseShaders';
import {
  RealisticWorldEnvironment,
  installSightlineEdgeFadeShader,
} from '../RealisticWorldEnvironment';
import { ShallowWaterFluidSolver } from '../physics/ContiguousWorldTopology';

test('GPU Indirect Culling, 16x9x24 Clustered Forward+ binning & 128x128 Wake params stay zero-error', () => {
  assert.equal(GPU_WATER_GRID_SIZE, 128);
  assert.equal(GPU_WATER_CELL_COUNT, 16384);
  assert.equal(TOTAL_FRUSTUM_CLUSTERS, 16 * 9 * 24);

  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 500);
  camera.position.set(0, 5, 25);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const pvMatrix = new THREE.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse
  );

  const planes: FrustumPlane6[] = Array.from({ length: 6 }, () => ({
    nx: 0,
    ny: 0,
    nz: 0,
    d: 0,
  }));
  extractFrustumPlanesInto(pvMatrix.elements, planes);

  assert.equal(
    evaluateBoundingSphereVisibility(0, 0, 0, 2.0, 0, 5, 25, 500, planes),
    true
  );
  assert.equal(
    evaluateBoundingSphereVisibility(0, 0, 100, 1.0, 0, 5, 25, 500, planes),
    false
  );

  const batches: IndirectDrawBatchSpec[] = [
    { indexCount: 36, instanceCount: 4, firstIndex: 0, baseVertex: 0, firstInstance: 0 },
    { indexCount: 48, instanceCount: 2, firstIndex: 36, baseVertex: 12, firstInstance: 4 },
  ];
  const indirect = new Uint32Array(10);
  const visibility = new Uint8Array([1, 0]);
  const visibleCount = packIndirectDrawBuffer(batches, visibility, indirect);
  assert.equal(visibleCount, 1);
  assert.equal(indirect[1], 4);
  assert.equal(indirect[6], 0);

  assert.equal(computeClusterDepthSlice(0.5, 0.5, 500), 0);
  assert.equal(computeClusterDepthSlice(499.9, 0.5, 500), 23);

  const emitters: ClusteredLightEmitter[] = [
    { wx: 0, wy: 1, wz: 0, radius: 12, r: 1, g: 0.75, b: 0.25, intensity: 2.0 },
    { wx: 0, wy: 2, wz: 150, radius: 4, r: 0.2, g: 0.7, b: 1, intensity: 1.5 }, // behind camera (+z)
  ];
  const counts = new Uint32Array(TOTAL_FRUSTUM_CLUSTERS);
  const assignments = binLightsIntoFrustumClusters(
    emitters,
    camera.matrixWorldInverse.elements,
    60,
    16 / 9,
    0.5,
    500,
    counts
  );
  assert.ok(assignments > 0);

  const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const shaftOut: VolumetricShaftProjection = { uvX: 0.5, uvY: 0.5, strength: 0, facingSun: 0 };
  computeVolumetricSunShaftProjection(
    0,
    0.35,
    -1.0,
    pvMatrix.elements,
    camForward.x,
    camForward.y,
    camForward.z,
    0,
    0.1,
    shaftOut
  );
  assert.ok(shaftOut.uvX > 0.3 && shaftOut.uvX < 0.7);
  assert.ok(shaftOut.strength > 0);

  const solver = new ShallowWaterFluidSolver();
  const wakeOut = new Float32Array(4);
  const active = solver.writeGpuWakeParams(-8.8, 3.0, 4.5, wakeOut);
  assert.equal(active, true);
  assert.ok(wakeOut[0] > 0.1 && wakeOut[0] < 0.9);
  assert.ok(wakeOut[2] > 0.01 && wakeOut[2] <= 0.16);
  assert.equal(wakeOut[3], 1.0);
});

test('HardwareGpuEngine composerFaulted circuit-breaker falls back cleanly and resets only on preset change or context restore', () => {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  let directRenderCount = 0;
  let pixelRatio = 1;
  const mockRenderer = {
    domElement: {
      addEventListener: (ev: string, fn: (e: Event) => void) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: (e: Event) => void) => {
        listeners.get(ev)?.delete(fn);
      },
    },
    capabilities: { isWebGL2: true, maxTextureSize: 4096, getMaxAnisotropy: () => 8 },
    getContext: () => ({
      RENDERER: 0x1f01,
      getExtension: () => null,
      getParameter: () => 'Mock Software GL',
    }),
    getPixelRatio: () => pixelRatio,
    setPixelRatio: (pr: number) => {
      pixelRatio = pr;
    },
    setSize: () => {},
    setRenderTarget: () => {},
    render: () => {
      directRenderCount++;
    },
    shadowMap: { enabled: false, autoUpdate: false, type: THREE.PCFSoftShadowMap, needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.0,
    info: { render: { calls: 0, triangles: 0 }, memory: { textures: 0, geometries: 0 } },
  } as unknown as THREE.WebGLRenderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);

  const engine = new HardwareGpuEngine(
    mockRenderer,
    scene,
    camera,
    sunLight,
    true, // isSoftwareGl=true keeps PMREM pure CPU DataTexture with no real GL context
    1280,
    720,
    { postProcessingEnabled: true, visualFilterPreset: 'cinema_filmic' }
  );

  // Inject a failing mock composer & passes to exercise the circuit-breaker deterministically
  let composerRenderAttempts = 0;
  let bloomDisposed = 0;
  let masterDisposed = 0;
  let outputDisposed = 0;
  let fxaaDisposed = 0;
  const enginePriv = engine as unknown as Record<string, unknown>;
  enginePriv.composer = {
    render: () => {
      composerRenderAttempts++;
      throw new Error('Simulated mobile FBO incomplete error');
    },
    dispose: () => {},
    setPixelRatio: () => {},
    setSize: () => {},
  };
  enginePriv.bloomPass = { dispose: () => { bloomDisposed++; }, enabled: true, strength: 0.24, resolution: new THREE.Vector2(640, 360) };
  enginePriv.masterFilterPass = { dispose: () => { masterDisposed++; }, uniforms: {} };
  enginePriv.outputPass = { dispose: () => { outputDisposed++; } };
  enginePriv.fxaaPass = { dispose: () => { fxaaDisposed++; }, enabled: true, material: { uniforms: { resolution: { value: new THREE.Vector2() } } } };

  let rebuildCalls = 0;
  let healthyComposerRenders = 0;
  enginePriv.rebuildComposer = () => {
    rebuildCalls++;
    enginePriv.composer = {
      render: () => {
        healthyComposerRenders++;
      },
      dispose: () => {},
      setPixelRatio: () => {},
      setSize: () => {},
    };
  };

  assert.equal(engine.isComposerFaulted(), false);

  // Frame 1: composer throws -> circuit-breaker trips, passes disposed, falls back to direct render
  engine.render();
  assert.equal(composerRenderAttempts, 1);
  assert.equal(engine.isComposerFaulted(), true);
  assert.equal(directRenderCount, 1);
  assert.equal(bloomDisposed, 1);
  assert.equal(masterDisposed, 1);
  assert.equal(outputDisposed, 1);
  assert.equal(fxaaDisposed, 1);

  // Frames 2..5: stays in clean direct-render fallback with ZERO composer rebuild attempts
  const rebuildsAfterFault = rebuildCalls;
  engine.render();
  engine.render();
  engine.render();
  assert.equal(composerRenderAttempts, 1);
  assert.equal(rebuildCalls, rebuildsAfterFault);
  assert.equal(directRenderCount, 4);

  // Generic applyConfig does NOT clear composerFaulted
  engine.applyConfig({ bloomStrength: 0.3 });
  assert.equal(engine.isComposerFaulted(), true);

  // Explicit graphics preset change resets composerFaulted and rebuilds composer
  engine.applyQualityPreset('balanced');
  assert.equal(engine.isComposerFaulted(), false);
  assert.equal(rebuildCalls, rebuildsAfterFault + 1);

  // Trip again and verify webglcontextrestored resets composerFaulted and renders via restored composer
  enginePriv.composerFaulted = true;
  assert.equal(engine.isComposerFaulted(), true);
  const restoredHandlers = listeners.get('webglcontextrestored');
  assert.ok(restoredHandlers && restoredHandlers.size === 1);
  for (const h of restoredHandlers) h(new Event('webglcontextrestored'));
  assert.equal(engine.isComposerFaulted(), false);
  assert.ok(healthyComposerRenders >= 1);

  engine.dispose();
});

test('disposeObject3DTree disposes cloned __occMaterial and __origMaterial, and installSightlineEdgeFadeShader chains onBeforeCompile', () => {
  const root = new THREE.Group();
  const origMat = new THREE.MeshStandardMaterial();
  const occMat = origMat.clone();
  let origDisposed = 0;
  let occDisposed = 0;
  origMat.dispose = () => { origDisposed++; };
  occMat.dispose = () => { occDisposed++; };

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), origMat);
  mesh.userData.__origMaterial = origMat;
  mesh.userData.__occMaterial = occMat;
  root.add(mesh);

  disposeObject3DTree(root);
  assert.equal(origDisposed, 1);
  assert.equal(occDisposed, 1);
  assert.equal(mesh.userData.__origMaterial, undefined);
  assert.equal(mesh.userData.__occMaterial, undefined);

  // Verify installSightlineEdgeFadeShader chains pre-existing onBeforeCompile
  const chainedMat = new THREE.MeshStandardMaterial();
  let prevCalled = false;
  chainedMat.onBeforeCompile = (shader) => {
    prevCalled = true;
    shader.fragmentShader = '// PREV_HOOK\n' + shader.fragmentShader;
  };
  installSightlineEdgeFadeShader(chainedMat);
  const mockShader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: '',
    fragmentShader: '#include <clipping_planes_fragment>\nvoid main() {}',
  };
  chainedMat.onBeforeCompile(mockShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.equal(prevCalled, true);
  assert.ok(mockShader.fragmentShader.includes('// PREV_HOOK'));
  assert.ok(mockShader.fragmentShader.includes('capyComputeThirdPersonOccDensity'));
});

test('HardwareGpuEngine enforces mutually exclusive sun/moon shadows, skips RectAreaLight on low/medium presets, and caps WebGL2 DPR to 1.5', () => {
  // 1. DPR cap: WebGL2 & mobile cap at 1.5 on 3x HiDPI displays
  assert.equal(computeEffectivePixelRatio(3.0, 'ultra', true, false, 1.0, false), 1.5);
  assert.equal(computeEffectivePixelRatio(3.0, 'high', true, false, 1.0, false), 1.5);
  assert.equal(computeEffectivePixelRatio(3.0, 'balanced', true, false, 1.0, false), 1.35);
  assert.equal(computeEffectivePixelRatio(3.0, 'performance', true, false, 1.0, false), 1.0);
  assert.equal(computeEffectivePixelRatio(3.0, 'ultra', true, false, 1.0, true), 1.5);
  assert.equal(computeEffectivePixelRatio(2.0, 'ultra', true, false, 1.25, false), 1.88);

  // 2. Mutually exclusive sunLight.castShadow & moonLight.castShadow + RectAreaLight preset gating
  let pixelRatio = 1;
  const mockRenderer = {
    domElement: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    capabilities: { isWebGL2: true, maxTextureSize: 4096, getMaxAnisotropy: () => 8 },
    getContext: () => ({
      RENDERER: 0x1f01,
      getExtension: () => null,
      getParameter: () => 'Mock Hardware GL',
    }),
    getPixelRatio: () => pixelRatio,
    setPixelRatio: (pr: number) => {
      pixelRatio = pr;
    },
    setSize: () => {},
    setRenderTarget: () => {},
    render: () => {},
    shadowMap: { enabled: false, autoUpdate: false, type: THREE.PCFSoftShadowMap, needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.0,
    info: { render: { calls: 0, triangles: 0 }, memory: { textures: 0, geometries: 0 } },
  } as unknown as THREE.WebGLRenderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  const moonLight = new THREE.DirectionalLight(0xaaccff, 0.5);
  scene.add(sunLight, moonLight);

  const engine = new HardwareGpuEngine(mockRenderer, scene, camera, sunLight, true, 1280, 720, {
    qualityPreset: 'balanced',
    shadowQuality: 'pcf_soft',
    postProcessingEnabled: false,
  });
  engine.setMoonLight(moonLight);

  const enginePriv = engine as unknown as {
    isSoftwareGl: boolean;
    studioAreaLight: THREE.RectAreaLight | null;
    shouldEnableStudioAreaLight: (preset: 'performance' | 'balanced' | 'high' | 'ultra') => boolean;
  };
  assert.equal(enginePriv.studioAreaLight, null, 'RectAreaLight skipped on balanced/software preset');
  assert.equal(enginePriv.shouldEnableStudioAreaLight('performance'), false);
  assert.equal(enginePriv.shouldEnableStudioAreaLight('balanced'), false);

  // Switch off software-GL guard after PMREM init so hardware shadow exclusivity executes deterministically
  enginePriv.isSoftwareGl = false;
  mockRenderer.shadowMap.enabled = true;
  const sunDir = new THREE.Vector3(0.4, 0.85, 0.3).normalize();
  const moonDir = new THREE.Vector3(-0.35, 0.78, -0.45).normalize();

  // Daytime (nightFactor = 0.0) -> sun casts shadow, moon does NOT
  engine.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.0, sunDir, moonDir, 'sun');
  assert.equal(sunLight.castShadow, true, 'Sun casts shadow during day');
  assert.equal(moonLight.castShadow, false, 'Moon never casts shadow during day');
  assert.equal(engine.getTelemetry().shadowCasterMode, 'sun');

  // Nighttime (nightFactor = 0.9) -> moon casts shadow, sun does NOT
  engine.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.9, sunDir, moonDir, 'moon');
  assert.equal(sunLight.castShadow, false, 'Sun never casts shadow during deep night');
  assert.equal(moonLight.castShadow, true, 'Moon casts shadow during night');
  assert.equal(engine.getTelemetry().shadowCasterMode, 'moon');

  // Even if caller passes 'sun' during deep night (nightFactor >= 0.55), only one casts shadow
  engine.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.8, sunDir, moonDir, 'sun');
  assert.notEqual(sunLight.castShadow, moonLight.castShadow, 'Sun and moon never cast shadows in the same frame');

  // Surface hidden (space/orbit) with shadows enabled -> keep active caster castShadow=true to avoid
  // USE_SHADOWMAP shader recompiles while disabling shadowMap.autoUpdate to skip the shadow render pass
  engine.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, false, 0.0, sunDir, moonDir, 'sun');
  assert.equal(sunLight.castShadow, true, 'Sun keeps castShadow=true in space so Three.js does not recompile shaders');
  assert.equal(moonLight.castShadow, false);
  assert.equal(mockRenderer.shadowMap.autoUpdate, false, 'Shadow map render pass is skipped while surface is hidden');

  engine.dispose();
});

test('PbrTextureSynthesizer packs roughness (G) and AO (R/B) into one shared ORM DataTexture and uses 64/128 resolutions', () => {
  PbrTextureSynthesizer.clearSurfaceCache();
  try {
    // Lean / mobile mode -> 64x64 packed ORM + 64x64 normal maps
    PbrTextureSynthesizer.setLeanTextureMode(true);
    assert.equal(PbrTextureSynthesizer.getSurfaceMapResolution(), 64);

    const leanMaps = PbrTextureSynthesizer.getSurfaceMaps('grass');
    assert.equal(leanMaps.normal.image.width, 64);
    assert.equal(leanMaps.normal.image.height, 64);
    assert.equal(leanMaps.orm.image.width, 64);
    assert.equal(leanMaps.orm.image.height, 64);
    assert.equal(leanMaps.roughness, leanMaps.orm, 'roughness shares single ORM DataTexture');
    assert.equal(leanMaps.ao, leanMaps.orm, 'ao shares single ORM DataTexture');

    const leanWater = PbrTextureSynthesizer.getWaterNormalMaps();
    assert.equal(leanWater.primary.image.width, 64);
    assert.equal(leanWater.secondary.image.width, 64);
    assert.equal(PbrTextureSynthesizer.getCapyFurNormalMap().image.width, 64);
    assert.equal(PbrTextureSynthesizer.getCitrusPeelNormalMap().image.width, 64);

    const data = leanMaps.orm.image.data as Uint8Array;
    assert.equal(data.length, 64 * 64 * 4);
    // Verify R === B (AO channel parity), G > 0 (roughness packed), A === 255
    for (let i = 0; i < 64; i++) {
      const idx = i * 4;
      assert.equal(data[idx], data[idx + 2], 'ORM R and B channels carry matching AO values');
      assert.ok(data[idx + 1] > 0, 'ORM G channel carries roughness');
      assert.equal(data[idx + 3], 255);
    }

    // Desktop mode -> 128x128 packed ORM + 128x128 water/fur/citrus normal maps
    PbrTextureSynthesizer.setLeanTextureMode(false);
    PbrTextureSynthesizer.clearSurfaceCache();
    assert.equal(PbrTextureSynthesizer.getSurfaceMapResolution(), 128);
    const deskMaps = PbrTextureSynthesizer.getSurfaceMaps('cobble');
    assert.equal(deskMaps.orm.image.width, 128);
    assert.equal(deskMaps.roughness, deskMaps.ao);

    const deskWater = PbrTextureSynthesizer.getWaterNormalMaps();
    assert.equal(deskWater.primary.image.width, 128);
    assert.equal(deskWater.secondary.image.width, 128);
    assert.equal(PbrTextureSynthesizer.getCapyFurNormalMap().image.width, 128);
    assert.equal(PbrTextureSynthesizer.getCitrusPeelNormalMap().image.width, 128);
  } finally {
    PbrTextureSynthesizer.setLeanTextureMode(false);
    PbrTextureSynthesizer.clearSurfaceCache();
  }
});

test('PbrTextureSynthesizer Studio+Sky PMREM sigma stays within Three.js 20-sample Gaussian blur limit', () => {
  // Matches Three.js PMREMGenerator._blur() at default 256px face size (MAX_SAMPLES=20, STANDARD_DEVIATIONS=3)
  const defaultFaceSize = 256;
  const maxSamples = 20;
  const standardDeviations = 3;
  const radiansPerPixel = Math.PI / (2 * (defaultFaceSize - 1));
  const requestedSamples =
    1 + Math.floor(standardDeviations * (STUDIO_IBL_PMREM_SIGMA_RADIANS / radiansPerPixel));

  assert.ok(STUDIO_IBL_PMREM_SIGMA_RADIANS > 0, 'PMREM sigma should remain positive for soft studio fill');
  assert.ok(
    requestedSamples <= maxSamples,
    `Expected STUDIO_IBL_PMREM_SIGMA_RADIANS (${STUDIO_IBL_PMREM_SIGMA_RADIANS}) to require <= ${maxSamples} samples, got ${requestedSamples}`
  );

  // Verify createStudioAndSkyEnvironmentMap passes STUDIO_IBL_PMREM_SIGMA_RADIANS to PMREMGenerator.fromScene
  const origFromScene = THREE.PMREMGenerator.prototype.fromScene;
  const origDispose = THREE.PMREMGenerator.prototype.dispose;
  let capturedSigma: number | undefined;
  let disposed = false;
  const fakeTexture = new THREE.Texture();

  THREE.PMREMGenerator.prototype.fromScene = function (_scene, sigma = 0) {
    capturedSigma = sigma;
    return { texture: fakeTexture } as unknown as THREE.WebGLRenderTarget;
  };
  THREE.PMREMGenerator.prototype.dispose = function () {
    disposed = true;
  };

  try {
    const tex = PbrTextureSynthesizer.createStudioAndSkyEnvironmentMap(
      {} as THREE.WebGLRenderer,
      false
    );
    assert.equal(tex, fakeTexture);
    assert.equal(capturedSigma, STUDIO_IBL_PMREM_SIGMA_RADIANS);
    assert.equal(disposed, true, 'PMREMGenerator must be disposed after environment synthesis');
  } finally {
    THREE.PMREMGenerator.prototype.fromScene = origFromScene;
    THREE.PMREMGenerator.prototype.dispose = origDispose;
    fakeTexture.dispose();
  }
});

test('HardwareGpuEngine boots with fast IBL, defers PMREM upgrade, and frees composer FBOs on pause', () => {
  let pixelRatio = 1;
  const mockRenderer = {
    domElement: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    capabilities: { isWebGL2: true, maxTextureSize: 4096, getMaxAnisotropy: () => 8 },
    getContext: () => ({
      RENDERER: 0x1f01,
      getExtension: () => null,
      getParameter: () => 'Mock Hardware GL',
    }),
    getPixelRatio: () => pixelRatio,
    setPixelRatio: (pr: number) => {
      pixelRatio = pr;
    },
    setSize: () => {},
    setRenderTarget: () => {},
    render: () => {},
    shadowMap: { enabled: false, autoUpdate: false, type: THREE.PCFSoftShadowMap, needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.0,
    info: { render: { calls: 0, triangles: 0 }, memory: { textures: 0, geometries: 0 } },
  } as unknown as THREE.WebGLRenderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1.5);
  scene.add(sunLight);

  const engine = new HardwareGpuEngine(mockRenderer, scene, camera, sunLight, false, 1280, 720, {
    qualityPreset: 'balanced',
    postProcessingEnabled: false,
  });

  // Boots with fast 64x32 IBL (not full PMREM cubemap)
  assert.equal(engine.isPmremUpgraded(), false);
  assert.ok(scene.environment !== null, 'Fast boot IBL environment is populated immediately');
  assert.equal(
    (scene.environment as THREE.DataTexture).image.width,
    64,
    'Fast boot IBL uses instant 64x32 DataTexture before deferred PMREM upgrade'
  );

  // Attach a fake composer and verify suspendForPause() disposes it cleanly
  let composerDisposed = false;
  const enginePriv = engine as unknown as {
    composer: { dispose: () => void; render: () => void } | null;
  };
  enginePriv.composer = {
    dispose: () => {
      composerDisposed = true;
    },
    render: () => {},
  };

  engine.suspendForPause();
  assert.equal(composerDisposed, true, 'Composer FBOs disposed on pause to release VRAM');
  assert.equal(enginePriv.composer, null);

  engine.resumeFromPause();
  engine.dispose();
});

test('Phase 1 P0 Disposal: disposeObject3DTree preserves sharedAsset, disposes renderable root, InstancedMesh, extended PBR maps & ShaderMaterial uniforms', () => {
  // 1. Shared geometry, material, and texture must NOT be disposed
  const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
  sharedGeo.userData.sharedAsset = true;
  let sharedGeoDisposed = 0;
  sharedGeo.dispose = () => { sharedGeoDisposed++; };

  const sharedTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  sharedTex.userData.sharedAsset = true;
  let sharedTexDisposed = 0;
  sharedTex.dispose = () => { sharedTexDisposed++; };

  const sharedMat = new THREE.MeshStandardMaterial({ map: sharedTex });
  sharedMat.userData.sharedAsset = true;
  let sharedMatDisposed = 0;
  sharedMat.dispose = () => { sharedMatDisposed++; };

  const sharedMesh = new THREE.Mesh(sharedGeo, sharedMat);
  disposeObject3DTree(sharedMesh);
  assert.equal(sharedGeoDisposed, 0, 'shared geometry must survive disposal');
  assert.equal(sharedMatDisposed, 0, 'shared material must survive disposal');
  assert.equal(sharedTexDisposed, 0, 'shared texture must survive disposal');

  // 2. Renderable root Mesh/InstancedMesh itself MUST be disposed, including extended PBR maps & ShaderMaterial uniform textures
  const envTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const lightTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const dispTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const uniformTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  let envDisposed = 0;
  let lightDisposed = 0;
  let dispDisposed = 0;
  let uniformDisposed = 0;
  envTex.dispose = () => { envDisposed++; };
  lightTex.dispose = () => { lightDisposed++; };
  dispTex.dispose = () => { dispDisposed++; };
  uniformTex.dispose = () => { uniformDisposed++; };

  const pbrMat = new THREE.MeshStandardMaterial({
    envMap: envTex,
    lightMap: lightTex,
    displacementMap: dispTex,
  });
  const instGeo = new THREE.BoxGeometry(1, 1, 1);
  let instGeoDisposed = 0;
  instGeo.dispose = () => { instGeoDisposed++; };
  let instMeshDisposed = 0;
  const instMesh = new THREE.InstancedMesh(instGeo, pbrMat, 4);
  instMesh.dispose = () => { instMeshDisposed++; return instMesh; };

  const shaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uCustomMap: { value: uniformTex },
      uSharedMap: { value: sharedTex },
    },
  });
  const shaderMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shaderMat);
  instMesh.add(shaderMesh);

  disposeObject3DTree(instMesh);
  assert.equal(instMeshDisposed, 1, 'InstancedMesh root itself is disposed');
  assert.equal(instGeoDisposed, 1, 'InstancedMesh geometry is disposed');
  assert.equal(envDisposed, 1, 'envMap is disposed');
  assert.equal(lightDisposed, 1, 'lightMap is disposed');
  assert.equal(dispDisposed, 1, 'displacementMap is disposed');
  assert.equal(uniformDisposed, 1, 'unshared ShaderMaterial uniform texture is disposed');
  assert.equal(sharedTexDisposed, 0, 'shared ShaderMaterial uniform texture is preserved');
});

test('Phase 1 P0 Geometry Winding: ribbed fruit has outward normals & positive signed volume; alpine mountains face upward (+Y)', () => {
  const fruitGeo = RealisticWorldEnvironment.getUnitRibbedFruitGeometry();
  assert.equal(fruitGeo.userData.sharedAsset, true, 'Unit ribbed fruit geometry is marked sharedAsset');

  const pos = fruitGeo.getAttribute('position') as THREE.BufferAttribute;
  const norm = fruitGeo.getAttribute('normal') as THREE.BufferAttribute;
  const idx = fruitGeo.getIndex()!;

  // Compute signed volume = sum(v0 · (v1 x v2)) / 6; outward CCW winding => positive signed volume
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let signedVol6 = 0;
  for (let i = 0; i < idx.count; i += 3) {
    v0.fromBufferAttribute(pos, idx.getX(i));
    v1.fromBufferAttribute(pos, idx.getX(i + 1));
    v2.fromBufferAttribute(pos, idx.getX(i + 2));
    cross.crossVectors(v1, v2);
    signedVol6 += v0.dot(cross);
  }
  assert.ok(signedVol6 / 6 > 1.0, `Expected positive outward signed volume for ribbed fruit, got ${(signedVol6 / 6).toFixed(4)}`);

  // Verify vertex normals point outward from origin
  let outwardCount = 0;
  for (let i = 0; i < pos.count; i++) {
    const dot =
      pos.getX(i) * norm.getX(i) +
      pos.getY(i) * norm.getY(i) +
      pos.getZ(i) * norm.getZ(i);
    if (dot > 0) outwardCount++;
  }
  assert.ok(outwardCount / pos.count > 0.95, `Expected outward vertex normals on ribbed fruit (${outwardCount}/${pos.count})`);

  // Alpine mountain ring must have upward-facing (+Y) normals so inner slopes are not backface-culled
  const mtnGeo = RealisticWorldEnvironment.buildAlpineMountainGeometry(24);
  const mtnNorm = mtnGeo.getAttribute('normal') as THREE.BufferAttribute;
  let sumNy = 0;
  for (let i = 0; i < mtnNorm.count; i++) {
    sumNy += mtnNorm.getY(i);
  }
  assert.ok(sumNy / mtnNorm.count > 0.3, `Expected upward (+Y) average normal on alpine mountain ring, got ${(sumNy / mtnNorm.count).toFixed(4)}`);
  mtnGeo.dispose();
});

test('Phase 3: PerformanceLogTracker.recordFrame and computeAdaptiveGpuMitigation reuse scratch buffers with zero per-frame allocation', () => {
  const tracker = new PerformanceLogTracker(1000);
  const firstRef = tracker.recordFrame(8, 16.6, false, 'Sanctuary', 1016);
  const secondRef = tracker.recordFrame(9, 16.6, false, 'Sanctuary', 1032);
  // Drain warmup (4 frames) and verify steady-state call returns identical object reference
  tracker.recordFrame(9, 16.6, false, 'Sanctuary', 1048);
  tracker.recordFrame(9, 16.6, false, 'Sanctuary', 1064);
  const steadyRef = tracker.recordFrame(12, 16.6, false, 'Sanctuary', 1080);
  assert.strictEqual(firstRef, secondRef, 'Warmup recordFrame reuses scratch object');
  assert.strictEqual(firstRef, steadyRef, 'Steady-state recordFrame reuses exact same scratch object');

  const out: AdaptiveGpuMitigationResult = {
    level: 0,
    postProcessingEnabled: true,
    ssaoEnabled: true,
    bloomEnabled: true,
    shadowQuality: 'pcf_soft',
    antiAliasing: 'msaa_fxaa',
    resolutionScale: 1,
    maxCapyLodTier: 3,
    disabledFeatures: [],
  };
  const featuresArrRef = out.disabledFeatures;
  const res1 = computeAdaptiveGpuMitigation(DEFAULT_GPU_PIPELINE_CONFIG, true, 3, 4, out);
  assert.strictEqual(res1, out);
  assert.strictEqual(res1.disabledFeatures, featuresArrRef, 'Reuses out.disabledFeatures array');
  assert.ok(res1.disabledFeatures.length > 0);
  computeAdaptiveGpuMitigation(DEFAULT_GPU_PIPELINE_CONFIG, true, 3, 0, out);
  assert.strictEqual(out.disabledFeatures, featuresArrRef, 'Resets and reuses out.disabledFeatures at tier 0');
  assert.equal(out.disabledFeatures.length, 0);
});

test('Phase 3: PerformanceProfiler O(1) phase lookup and WebGLQuery dispose()', () => {
  const profiler = new PerformanceProfiler(1000);
  profiler.setEnabled(true);
  const deletedQueries: unknown[] = [];
  const fakeActive = { id: 'qActive' };
  const fakePending = { id: 'qPending' };
  const pPriv = profiler as unknown as {
    glContext: { deleteQuery: (q: unknown) => void } | null;
    queryActive: unknown;
    queryPending: unknown;
  };
  pPriv.glContext = { deleteQuery: (q: unknown) => deletedQueries.push(q) };
  pPriv.queryActive = fakeActive;
  pPriv.queryPending = fakePending;

  profiler.beginFrame();
  profiler.startPhase('gpu_render_submit');
  profiler.endPhase('gpu_render_submit');
  profiler.endFrame();
  const snap = profiler.getTelemetrySnapshot();
  assert.ok(snap.modules.some((m) => m.id === 'gpu_render_submit'));

  profiler.dispose();
  assert.deepEqual(deletedQueries, [fakeActive, fakePending], 'dispose() deletes active and pending WebGLQuery handles');
  assert.equal(pPriv.glContext, null);
  assert.equal(pPriv.queryActive, null);
  assert.equal(pPriv.queryPending, null);
});

test('Phase 3: HardwareGpuEngine updates uTexelSize without FXAA, resizes bloom via setSize, preserves camera layers, and cleans up scene on dispose', () => {
  const mockInfo = {
    autoReset: true,
    render: { calls: 0, triangles: 0, frame: 0, lines: 0, points: 0 },
    memory: { textures: 0, geometries: 0 },
    reset: () => {
      mockInfo.render.calls = 0;
      mockInfo.render.triangles = 0;
    },
  };
  let mockRenderPassIndex = 0;
  const mockRenderer = {
    domElement: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    capabilities: { isWebGL2: true, maxTextureSize: 4096, getMaxAnisotropy: () => 8 },
    getContext: () => ({
      RENDERER: 0x1f01,
      getExtension: () => null,
      getParameter: () => 'Mock Hardware GL',
    }),
    getPixelRatio: () => 2,
    setPixelRatio: () => {},
    setSize: () => {},
    setRenderTarget: () => {},
    render: () => {
      if (mockInfo.autoReset) {
        mockInfo.reset();
      }
      mockRenderPassIndex++;
      // Simulate main pass (40 calls, 5000 tris) followed by crisp overlay pass (10 calls, 200 tris)
      if (mockRenderPassIndex % 2 === 1) {
        mockInfo.render.calls += 40;
        mockInfo.render.triangles += 5000;
      } else {
        mockInfo.render.calls += 10;
        mockInfo.render.triangles += 200;
      }
    },
    shadowMap: { enabled: false, autoUpdate: false, type: THREE.PCFSoftShadowMap, needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.0,
    autoClear: true,
    autoClearColor: true,
    autoClearDepth: true,
    info: mockInfo,
  } as unknown as THREE.WebGLRenderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.layers.enable(1); // Non-default mask (layers 0 + 1)
  const expectedMask = camera.layers.mask;
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  let shadowMapDisposed = 0;
  sunLight.shadow.map = { dispose: () => { shadowMapDisposed++; } } as unknown as THREE.WebGLRenderTarget;
  scene.add(sunLight);

  const engine = new HardwareGpuEngine(mockRenderer, scene, camera, sunLight, true, 1000, 500, {
    qualityPreset: 'balanced',
    postProcessingEnabled: false,
  });

  const priv = engine as unknown as {
    fxaaPass: null;
    masterFilterPass: { uniforms: Record<string, { value: THREE.Vector2 }> } | null;
    bloomPass: { setSize: (w: number, h: number) => void } | null;
    rimLight: THREE.DirectionalLight;
    heroContactShadowMesh: THREE.Mesh;
  };

  let bloomSetSizeArgs: [number, number] | null = null;
  const texelVec = new THREE.Vector2(0, 0);
  priv.fxaaPass = null;
  priv.masterFilterPass = {
    uniforms: {
      tDepth: { value: null },
      uHasDepth: { value: 0 },
      uCameraNear: { value: 0.1 },
      uCameraFar: { value: 1000 },
      uSsaoStrength: { value: 0 },
      uSharpen: { value: 0 },
      uSaturation: { value: 1 },
      uContrast: { value: 1 },
      uLift: { value: 0 },
      uGamma: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uVignette: { value: 0 },
      uChromatic: { value: 0 },
      uScanlines: { value: 0 },
      uTexelSize: { value: texelVec },
    } as unknown as Record<string, { value: THREE.Vector2 }>,
  };
  priv.bloomPass = { setSize: (w: number, h: number) => { bloomSetSizeArgs = [w, h]; } };

  engine.handleResize(800, 400);
  assert.ok(bloomSetSizeArgs !== null, 'handleResize invokes bloomPass.setSize(...)');
  assert.ok(Math.abs(texelVec.x - 1 / 1600) < 1e-6, 'uTexelSize updated even when fxaaPass is null');
  assert.ok(Math.abs(texelVec.y - 1 / 800) < 1e-6);

  // Crisp overlay pass preserves arbitrary camera layer masks AND accumulates multi-pass draw-call/triangle telemetry
  mockRenderPassIndex = 0;
  engine.setCrispOverlayActive(true);
  engine.render();
  assert.equal(camera.layers.mask, expectedMask, 'renderCrispOverlayPass restores prior camera.layers.mask');
  assert.equal(mockInfo.autoReset, true, 'render() restores renderer.info.autoReset after frame');
  assert.equal(
    mockInfo.render.calls,
    50,
    'render() accumulates draw calls across main pass + crisp overlay pass instead of overwriting with overlay count'
  );
  assert.equal(
    mockInfo.render.triangles,
    5200,
    'render() accumulates triangles across main pass + crisp overlay pass'
  );

  // Clear mock passes before dispose so dispose() doesn't call .dispose() on mock objects
  priv.masterFilterPass = null;
  priv.bloomPass = null;
  engine.dispose();
  assert.equal(shadowMapDisposed, 1, 'dispose() frees sunLight.shadow.map');
  assert.equal(priv.rimLight.parent, null, 'dispose() removes rimLight from scene');
  assert.equal(priv.heroContactShadowMesh.parent, null, 'dispose() removes heroContactShadowMesh from scene');
});

test('Phase 3: AaaWorldVfxEngine preserves disabled motes visibility and omits player-following god-ray cones; shaders and __sourceGeometry dispose safely', () => {
  const vfxScene = new THREE.Scene();
  const vfx = new AaaWorldVfxEngine(vfxScene, false, 1);
  const vfxPriv = vfx as unknown as {
    motesPoints: THREE.Points;
  };
  assert.equal(vfxPriv.motesPoints.visible, false);
  assert.equal(
    vfx.rootGroup.getObjectByName('CrepuscularGodRays'),
    undefined,
    'AaaWorldVfxEngine must not spawn player-following sky god-ray cones'
  );
  vfx.update(0.016, 1.0, 0, 1, 0, new THREE.Vector3(0, 0, 0), 0, 0, true, false);
  assert.equal(vfxPriv.motesPoints.visible, false, 'update() never re-enables disabled motesPoints');
  vfx.dispose();

  const manifoldMat = createSpacetimeManifoldMaterial();
  assert.ok(manifoldMat.fragmentShader.includes('max(fwidth('), 'Spacetime manifold guards fwidth against zero division');
  assert.ok(manifoldMat.fragmentShader.includes('x = max(x, vec3(0.0))'), 'acesToneMap clamps negative HDR inputs');
  manifoldMat.dispose();

  // Verify __sourceGeometry cleanup in disposeObject3DTree
  const group = new THREE.Group();
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
  const srcGeo = new THREE.BufferGeometry();
  let srcGeoDisposed = 0;
  srcGeo.dispose = () => { srcGeoDisposed++; };
  sprite.userData.__sourceGeometry = srcGeo;
  group.add(sprite);
  disposeObject3DTree(group);
  assert.equal(srcGeoDisposed, 1, 'disposeObject3DTree disposes unshared __sourceGeometry');
});

test('Specular-Safe Bloom & Realistic Glossy Finishes: rejects white/warm specular reflection spikes and removes Chrono-Vessel clearcoat glare', () => {
  assert.ok(
    SPECULAR_SAFE_BLOOM_THRESHOLD >= 1.8,
    `Expected high bloom threshold (>=1.8) to prevent PBR specular bloom, got ${SPECULAR_SAFE_BLOOM_THRESHOLD}`
  );

  // Normal bright surfaces and bright white/warm sunlight specular reflections must produce ZERO bloom
  assert.equal(evaluateSpecularSafeBloomGain(1.5, 1.5, 1.5), 0);
  assert.equal(evaluateSpecularSafeBloomGain(12.0, 12.0, 12.0), 0, 'Pure white specular highlight must not bloom');
  assert.equal(evaluateSpecularSafeBloomGain(24.0, 23.2, 21.5), 0, 'Warm sunlight specular highlight must not bloom');
  assert.equal(evaluateSpecularSafeBloomGain(Number.NaN, 10, 10), 0, 'NaN specular channel safely yields 0');

  // Vibrant colored HDR emissives (e.g. cyan plasma / nebula core) still get subtle bounded bloom
  const cyanGain = evaluateSpecularSafeBloomGain(0.4, 3.6, 4.8);
  assert.ok(cyanGain > 0, 'Vibrant HDR emissives retain subtle bloom');
  const outLuma = (0.4 * 0.2126 + 3.6 * 0.7152 + 4.8 * 0.0722) * cyanGain;
  assert.ok(
    outLuma <= SPECULAR_SAFE_BLOOM_MAX_RADIANCE + 1e-6,
    `Expected bounded bloom output <= ${SPECULAR_SAFE_BLOOM_MAX_RADIANCE}, got ${outLuma}`
  );

  // ChronoVesselRig hull/canopy/brass must not use mirror clearcoat spikes or inflated envMapIntensity
  const rig = new ChronoVesselRig();
  rig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mat = (obj as THREE.Mesh).material;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        if (m instanceof THREE.MeshPhysicalMaterial) {
          assert.equal(m.clearcoat, 0, 'ChronoVesselRig must not use mirror clearcoat specular spikes');
          assert.ok(m.roughness >= 0.2, `ChronoVesselRig physical roughness too mirror-like: ${m.roughness}`);
          assert.ok(m.envMapIntensity <= 0.7, `ChronoVesselRig envMapIntensity too high: ${m.envMapIntensity}`);
        }
      }
    }
  });
  rig.dispose();
});

test('SafeShaderCompile deduplicates materials, cancels cleanly on dispose/context-loss, and PlayStyleManager never calls Three.js r182 compileAsync', () => {
  const matA = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const matB = new THREE.MeshStandardMaterial({ color: 0xffaa00 });
  const matHidden = new THREE.MeshStandardMaterial({ color: 0x00ff00, visible: false });
  const geo = new THREE.BoxGeometry(1, 1, 1);

  const root = new THREE.Group();
  const m1 = new THREE.Mesh(geo, matA);
  const m2 = new THREE.Mesh(geo, matA); // duplicate material
  const m3 = new THREE.Mesh(geo, matB);
  const m4 = new THREE.Mesh(geo, matHidden); // invisible material skipped
  root.add(m1, m2, m3, m4);

  const unique = collectUniqueMaterialRenderables([root]);
  assert.equal(unique.length, 2, 'Should deduplicate identical materials and skip invisible materials');
  assert.equal(unique[0], m1);
  assert.equal(unique[1], m3);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  let disposed = false;
  let contextLost = false;
  const compiled: THREE.Object3D[] = [];
  const fakeRenderer = {
    compile: (obj: THREE.Object3D) => {
      compiled.push(obj);
    },
    getContext: () => ({
      isContextLost: () => contextLost,
    }) as unknown as WebGL2RenderingContext,
  };

  // Context-lost guard skips compile safely
  contextLost = true;
  assert.equal(compileSingleObjectSafe(fakeRenderer, m1, camera, scene, () => disposed), false);
  assert.equal(compiled.length, 0);
  contextLost = false;

  // Incremental frame-by-frame scheduling compiles 1 unique material per frame and cancels cleanly
  const scheduled = new Map<number, () => void>();
  let nextId = 1;
  let completedCount = 0;
  const cancel = scheduleSafeAsyncShaderCompile({
    renderer: fakeRenderer,
    targets: [root],
    camera,
    targetScene: scene,
    isDisposed: () => disposed,
    onComplete: () => {
      completedCount++;
    },
    scheduleFrame: (cb) => {
      const id = nextId++;
      scheduled.set(id, cb);
      return id;
    },
    cancelFrame: (id) => {
      scheduled.delete(id);
    },
  });

  assert.equal(scheduled.size, 1);
  const [firstId, firstCb] = Array.from(scheduled.entries())[0];
  scheduled.delete(firstId);
  firstCb();
  assert.equal(compiled.length, 1);
  assert.equal(compiled[0], m1);
  assert.equal(scheduled.size, 1);

  // Cancel before frame 2 (simulating PlayStyleManager.dispose during unmount)
  disposed = true;
  cancel();
  assert.equal(scheduled.size, 0, 'Cancel must remove pending frame handle');
  assert.equal(completedCount, 1, 'onComplete should fire once on cancel');
  assert.equal(compiled.length, 1, 'Cancelled compile must not touch remaining materials');

  // Regression guard: PlayStyleManager must not call Three.js r182 compileAsync (checkMaterialsReady crash)
  const managerPath = path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts');
  const managerSrc = fs.readFileSync(managerPath, 'utf8');
  assert.equal(
    /\.compileAsync\s*\(/.test(managerSrc),
    false,
    'PlayStyleManager must use SafeShaderCompile instead of WebGLRenderer.compileAsync'
  );

  geo.dispose();
  matA.dispose();
  matB.dispose();
  matHidden.dispose();
});

test('Zoom-adaptive directional shadows tighten frustum down to 6m on close zoom and use 2048px maps on balanced/high defaults', async () => {
  const {
    computeZoomAdaptiveShadowHalfExtent,
    quantizeShadowFrustumHalfExtent,
  } = await import('./FramePerformanceGovernor.ts');

  // Stepped quantization spans 6..220m smoothly without jitter
  assert.equal(quantizeShadowFrustumHalfExtent(2), 6);
  assert.equal(quantizeShadowFrustumHalfExtent(6), 6);
  assert.equal(quantizeShadowFrustumHalfExtent(11.3), 12);
  assert.equal(quantizeShadowFrustumHalfExtent(29), 28);
  assert.equal(quantizeShadowFrustumHalfExtent(88), 88);
  assert.equal(quantizeShadowFrustumHalfExtent(300), 220);

  // Close zoom on Capybara tightens shadow frustum drastically vs overview altitude
  const macroExtent = computeZoomAdaptiveShadowHalfExtent(2.5, true);
  const closeExtent = computeZoomAdaptiveShadowHalfExtent(5.5, true);
  const defaultCapytorioExtent = computeZoomAdaptiveShadowHalfExtent(26, true);
  const aerialExtent = computeZoomAdaptiveShadowHalfExtent(150, true);
  assert.equal(macroExtent, 6, 'Macro close-up zoom must tighten shadow frustum to 6m');
  assert.ok(closeExtent <= 10, `Close Capybara zoom should tighten to <= 10m, got ${closeExtent}`);
  assert.ok(defaultCapytorioExtent < 48, `Default Capytorio zoom should tighten below 48m, got ${defaultCapytorioExtent}`);
  assert.equal(aerialExtent, 220);

  // HardwareGpuEngine applies 2048px map size on balanced preset and tightens shadow camera/bias on zoom
  const mockRenderer = {
    domElement: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    capabilities: { isWebGL2: true, maxTextureSize: 4096, getMaxAnisotropy: () => 8 },
    getPixelRatio: () => 1,
    setPixelRatio: () => {},
    setSize: () => {},
    setRenderTarget: () => {},
    render: () => {},
    shadowMap: { enabled: false, autoUpdate: false, type: THREE.PCFSoftShadowMap, needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.0,
    info: { render: { calls: 0, triangles: 0 }, memory: { textures: 0, geometries: 0 } },
  } as unknown as THREE.WebGLRenderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  scene.add(sunLight);

  const gpu = new HardwareGpuEngine(mockRenderer, scene, camera, sunLight, true, 1280, 720, {
    qualityPreset: 'balanced',
    shadowQuality: 'pcf_soft',
    postProcessingEnabled: false,
  });
  try {
    // Switch off software-GL guard after PMREM init so hardware shadow sizing & cascade run deterministically
    (gpu as unknown as { isSoftwareGl: boolean }).isSoftwareGl = false;
    gpu.applyConfig({ qualityPreset: 'balanced', shadowQuality: 'pcf_soft', postProcessingEnabled: false });
    assert.equal(gpu.getTelemetry().shadowMapSize, 2048, 'Balanced preset must default to crisp 2048px shadows');
    const sunDir = new THREE.Vector3(0.4, 0.85, 0.3).normalize();

    gpu.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.0, sunDir, undefined, 'sun', 'Daylight', 10, 1.15, 88);
    const wideNormalBias = sunLight.shadow.normalBias;
    const wideRadius = sunLight.shadow.radius;
    assert.equal(sunLight.shadow.camera.right, 88);

    gpu.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.0, sunDir, undefined, 'sun', 'Daylight', 10, 1.15, 6);
    assert.equal(sunLight.shadow.camera.right, 6, 'Zooming in must tighten shadow camera half-extent to 6m');
    assert.ok(sunLight.shadow.normalBias < wideNormalBias, 'Close-zoom normalBias must scale down to avoid peter-panning');
    assert.ok(sunLight.shadow.radius < wideRadius, 'Close-zoom PCF radius must tighten for sharper shadows');
  } finally {
    gpu.dispose();
  }
});

test('HardwareGpuEngine MSAA: keeps 4x MSAA on high/ultra and 2x on balanced even when SSAO depth capture is enabled', () => {
  assert.equal(computeComposerMsaaSamples('msaa_fxaa', 'ultra', true, false, 4), 4);
  assert.equal(computeComposerMsaaSamples('msaa_fxaa', 'high', true, false, 4), 4);
  assert.equal(computeComposerMsaaSamples('msaa_fxaa', 'balanced', true, false, 4), 2);
  assert.equal(computeComposerMsaaSamples('msaa_fxaa', 'high', true, false, 2), 2);
  assert.equal(computeComposerMsaaSamples('fxaa', 'high', true, false, 4), 0);
  assert.equal(computeComposerMsaaSamples('none', 'ultra', true, false, 4), 0);
  assert.equal(computeComposerMsaaSamples('msaa_fxaa', 'ultra', false, false, 4), 0);
  assert.equal(computeComposerMsaaSamples('msaa_fxaa', 'ultra', true, true, 4), 0);

  const mockRenderer = {
    domElement: { addEventListener: () => {}, removeEventListener: () => {} },
    capabilities: { isWebGL2: true, maxSamples: 4, getMaxAnisotropy: () => 16 },
    getContext: () => ({
      getExtension: () => ({}),
    }),
    getPixelRatio: () => 1,
    setPixelRatio: () => {},
    setSize: () => {},
    setRenderTarget: () => {},
    render: () => {},
    shadowMap: { enabled: false, autoUpdate: false, type: THREE.PCFSoftShadowMap, needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.0,
    info: { render: { calls: 0, triangles: 0 }, memory: { textures: 0, geometries: 0 } },
  } as unknown as THREE.WebGLRenderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  const gpu = new HardwareGpuEngine(mockRenderer, scene, camera, sunLight, true, 1280, 720, {
    qualityPreset: 'high',
    ssaoEnabled: true,
    antiAliasing: 'msaa_fxaa',
    postProcessingEnabled: false,
  });
  try {
    (gpu as unknown as { isSoftwareGl: boolean }).isSoftwareGl = false;
    const targets = (
      gpu as unknown as {
        buildComposerTargets: (
          w: number,
          h: number,
          s: number
        ) => { pingPongTarget: THREE.WebGLRenderTarget; sceneCaptureTarget: THREE.WebGLRenderTarget | null };
      }
    ).buildComposerTargets(1280, 720, 4);
    assert.ok(targets.sceneCaptureTarget !== null, 'SSAO creates sceneCaptureTarget');
    assert.equal(
      targets.sceneCaptureTarget?.samples,
      4,
      'sceneCaptureTarget must retain 4x WebGL2 MSAA even when SSAO depth capture is enabled'
    );
    assert.equal(
      targets.sceneCaptureTarget?.resolveDepthBuffer,
      true,
      'sceneCaptureTarget must resolve depth buffer for SSAO sampling'
    );
    assert.equal(
      targets.pingPongTarget.samples,
      0,
      'pingPongTarget skips redundant MSAA when sceneCaptureTarget already handles 3D geometry'
    );
    assert.equal(gpu.getTelemetry().msaaSamples, 4);
    targets.pingPongTarget.dispose();
    targets.sceneCaptureTarget?.dispose();
  } finally {
    gpu.dispose();
  }
});

test('PbrTextureBakeKernel: pure worker kernel bakes all 8 surfaces + 4 specials deterministically and swaps DataTexture in-place', () => {
  const surfaceKinds: PbrSurfaceMaterialKind[] = [
    'grass',
    'sand',
    'mountain',
    'bark',
    'foliage',
    'basalt',
    'timber',
    'cobble',
  ];
  for (const kind of surfaceKinds) {
    const placeholder = createPlaceholderPbrSurfacePixels(kind);
    assert.equal(placeholder.size, 2);
    assert.equal(placeholder.normalBytes.length, 2 * 2 * 4);
    assert.ok(placeholder.ormBytes !== null);
    assert.equal(placeholder.ormBytes.length, 2 * 2 * 4);
    if (kind === 'cobble') {
      assert.ok(placeholder.albedoBytes !== null);
      assert.equal(placeholder.albedoBytes.length, 2 * 2 * 4);
    } else {
      assert.equal(placeholder.albedoBytes, null);
    }

    const bakedA = bakePbrSurfacePixels(kind, 32);
    const bakedB = bakePbrSurfacePixels(kind, 32);
    assert.equal(bakedA.size, 32);
    assert.deepEqual(bakedA.normalBytes, bakedB.normalBytes, `${kind} normal map must be deterministic`);
    assert.ok(bakedA.ormBytes !== null && bakedB.ormBytes !== null);
    assert.deepEqual(bakedA.ormBytes, bakedB.ormBytes, `${kind} ORM map must be deterministic`);
    assert.deepEqual(bakedA.albedoBytes, bakedB.albedoBytes, `${kind} albedo map must be deterministic`);
    // ORM channel contract: R === B (AO), G > 0 (roughness), A === 255
    for (let i = 0; i < 32 * 32; i += 17) {
      const idx = i * 4;
      assert.equal(bakedA.ormBytes[idx], bakedA.ormBytes[idx + 2], `${kind} ORM R/B AO parity`);
      assert.ok(bakedA.ormBytes[idx + 1] > 0, `${kind} ORM G roughness > 0`);
      assert.equal(bakedA.ormBytes[idx + 3], 255, `${kind} ORM alpha = 255`);
    }
  }

  const specialKinds: PbrSpecialTextureKind[] = ['water_primary', 'water_secondary', 'fur', 'citrus'];
  for (const kind of specialKinds) {
    const placeholder = createPlaceholderPbrNormalPixels();
    assert.equal(placeholder.normalBytes.length, 2 * 2 * 4);
    const baked = bakePbrSpecialPixels(kind, 32);
    assert.equal(baked.size, 32);
    assert.equal(baked.normalBytes.length, 32 * 32 * 4);
    // Tangent-space normal Z channel stays positive (+Z upward)
    assert.ok(baked.normalBytes[2] >= 128, `${kind} tangent-space normal Z must point outward`);
  }

  // Verify zero-rebind in-place DataTexture upgrade preserves object identity and colorSpace
  const phCobble = createPlaceholderPbrSurfacePixels('cobble');
  const normalTex = new THREE.DataTexture(phCobble.normalBytes, phCobble.size, phCobble.size, THREE.RGBAFormat);
  normalTex.colorSpace = THREE.NoColorSpace;
  const ormTex = new THREE.DataTexture(phCobble.ormBytes!, phCobble.size, phCobble.size, THREE.RGBAFormat);
  ormTex.colorSpace = THREE.NoColorSpace;
  const albedoTex = new THREE.DataTexture(phCobble.albedoBytes!, phCobble.size, phCobble.size, THREE.RGBAFormat);
  albedoTex.colorSpace = THREE.SRGBColorSpace;

  const fullCobble = bakePbrSurfacePixels('cobble', 32);
  PbrTextureSynthesizer.applyBakedPixelsInPlace(
    { normal: normalTex, orm: ormTex, albedo: albedoTex },
    fullCobble
  );
  assert.equal(normalTex.image.width, 32);
  assert.equal(normalTex.colorSpace, THREE.NoColorSpace);
  assert.equal(ormTex.image.width, 32);
  assert.equal(ormTex.colorSpace, THREE.NoColorSpace);
  assert.equal(albedoTex.image.width, 32);
  assert.equal(albedoTex.image.height, 32);
  assert.equal(albedoTex.colorSpace, THREE.SRGBColorSpace);
  assert.equal((albedoTex.image.data as Uint8Array).length, 32 * 32 * 4);

  normalTex.dispose();
  ormTex.dispose();
  albedoTex.dispose();
  PbrTextureSynthesizer.clearSurfaceCache();
});

test('Regression: PerformanceProfiler preserves pipelined WebGL2 GPU queries & dedicated gpuWriteIdx, and no-timer governor classifies render-submit stalls as GPU-bound', async () => {
  const { PerformanceProfiler } = await import('./PerformanceProfiler.ts');
  const { classifyGovernorBottleneck } = await import('./FramePerformanceGovernor.ts');

  // 1. Dedicated gpuWriteIdx averages samples accurately even when frames skip GPU query resolution
  const profiler = new PerformanceProfiler();
  profiler.setEnabled(true);
  // Advance CPU writeIdx across several frames with no GPU samples
  for (let i = 0; i < 5; i++) {
    profiler.beginFrame();
    profiler.endFrame();
  }
  const freshProfiler = new PerformanceProfiler();
  freshProfiler.setEnabled(true);
  // Inject mock WebGL2 context where query takes 2 frames to become available
  let createdQueries = 0;
  let deletedQueries = 0;
  let queryReady = false;
  const mockExt = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
  const mockGl = {
    QUERY_RESULT_AVAILABLE: 0x8867,
    QUERY_RESULT: 0x8866,
    createQuery: () => ({ id: ++createdQueries }),
    beginQuery: () => {},
    endQuery: () => {},
    deleteQuery: () => {
      deletedQueries++;
    },
    getQueryParameter: (_q: unknown, pname: number) =>
      pname === 0x8867 ? queryReady : 14_500_000, // 14.5 ms
    getParameter: () => false,
  };
  (freshProfiler as unknown as { glContext: unknown; timerExt: unknown; timerAvailable: boolean }).glContext = mockGl;
  (freshProfiler as unknown as { glContext: unknown; timerExt: unknown; timerAvailable: boolean }).timerExt = mockExt;
  (freshProfiler as unknown as { glContext: unknown; timerExt: unknown; timerAvailable: boolean }).timerAvailable = true;

  // Frame 0: starts query #1, still pending (must NOT record Frame 0 CPU submit fallback or delete query #1)
  freshProfiler.beginFrame();
  freshProfiler.beginGpuRender();
  freshProfiler.endGpuRender();
  freshProfiler.endFrame();
  assert.equal(createdQueries, 1);
  assert.equal(deletedQueries, 0);
  assert.equal(freshProfiler.getAvgGpuExecutionMs(), 0, 'Unresolved Frame 0 must not poison gpuHistory with CPU fallback');

  // Frame 1: query #1 still pending -> must NOT create query #2 or delete query #1
  freshProfiler.beginFrame();
  freshProfiler.beginGpuRender();
  freshProfiler.endGpuRender();
  freshProfiler.endFrame();
  assert.equal(createdQueries, 1, 'Must keep pending pipelined query alive instead of deleting it');
  assert.equal(deletedQueries, 0);

  // Frame 2: query #1 becomes available (14.5 ms) -> resolves and averages cleanly at 14.5 ms (no zero-holes)
  queryReady = true;
  freshProfiler.beginFrame();
  assert.equal(deletedQueries, 1);
  assert.equal(freshProfiler.getAvgGpuExecutionMs(), 14.5, 'Resolved hardware GPU sample must be exact with zero index holes');
  freshProfiler.dispose();
  profiler.dispose();

  // 2. No-timer governor must classify gpu_render_submit-dominated frames as GPU-bound, not cpu_gpu_headroom
  const submitBound = classifyGovernorBottleneck(
    16.67, // budgetMs (60 FPS)
    28.0, // workMs (includes 24ms render submit + 4ms logic)
    0, // gpuTimerMs = 0 (no HW timer)
    28.0, // cpuMs
    30.0, // avgFrameMs
    24.0 // gpuSubmitMs (86% of frame stalled in WebGL submission)
  );
  assert.equal(
    submitBound,
    'gpu',
    `Expected WebGL render-submit backpressure stall to classify as 'gpu', got '${submitBound}'`
  );

  // Pure CPU-bound frame with tiny render submit still classifies as cpu_gpu_headroom
  const pureCpu = classifyGovernorBottleneck(16.67, 26.0, 0, 26.0, 27.0, 1.5);
  assert.equal(pureCpu, 'cpu_gpu_headroom');
});

test('Chrome GPU & memory optimization invariants: WebGL2 DataTexture resize disposes 2x2 storage, RectAreaLight stays ultra-only, and program deduplication collapses uniform-only variants', () => {
  // 1. PbrTextureSynthesizer.applyBakedPixelsInPlace must dispose 2x2 placeholder storage before resizing to avoid GL_INVALID_VALUE
  const tex = new THREE.DataTexture(new Uint8Array(16), 2, 2, THREE.RGBAFormat);
  let disposeCount = 0;
  const origDispose = tex.dispose.bind(tex);
  tex.dispose = () => {
    disposeCount++;
    origDispose();
  };
  PbrTextureSynthesizer.applyBakedPixelsInPlace(
    { normal: tex, orm: null, albedo: null },
    {
      size: 64,
      normalBytes: new Uint8Array(64 * 64 * 4),
      ormBytes: null,
      albedoBytes: null,
    }
  );
  assert.equal(disposeCount, 1, 'Resizing DataTexture from 2x2 to 64x64 must dispose old immutable WebGL2 storage');
  assert.equal(tex.image.width, 64);
  assert.equal(tex.image.height, 64);

  // Same-size update should NOT dispose again
  PbrTextureSynthesizer.applyBakedPixelsInPlace(
    { normal: tex, orm: null, albedo: null },
    {
      size: 64,
      normalBytes: new Uint8Array(64 * 64 * 4),
      ormBytes: null,
      albedoBytes: null,
    }
  );
  assert.equal(disposeCount, 1, 'Same-size DataTexture update should reuse existing GPU storage');
  tex.dispose();

  // 2. collectUniqueProgramRenderables collapses color-only MeshStandardMaterial variants into 1 compile call
  const matRed = new THREE.MeshStandardMaterial({ color: 0xff0000, roughness: 0.4 });
  const matBlue = new THREE.MeshStandardMaterial({ color: 0x0000ff, roughness: 0.9 });
  const matTrans = new THREE.MeshStandardMaterial({ color: 0x00ff00, transparent: true, opacity: 0.5 });
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(geo, matRed), new THREE.Mesh(geo, matBlue), new THREE.Mesh(geo, matTrans));
  const byProg = collectUniqueProgramRenderables([grp]);
  assert.equal(byProg.length, 2, 'Color/roughness-only variants must collapse to 1 program while transparent stays distinct');
  geo.dispose();
  matRed.dispose();
  matBlue.dispose();
  matTrans.dispose();

  // 3. HardwareGpuEngine reserves RectAreaLight for ultra preset only (avoids high-preset D3D11 LTC compile storms)
  const hwSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/gpu/HardwareGpuEngine.ts'),
    'utf8'
  );
  assert.match(
    hwSrc,
    /shouldEnableStudioAreaLight[\s\S]{0,450}return preset === 'ultra';/,
    'RectAreaLight must be restricted to ultra preset only'
  );
});

test('Phase 2 perf invariants: zero Forest PointLights and rigid Capybara child matrix freeze', async () => {
  // 1. ChronoVesselRig and RealisticWorldEnvironment must not instantiate THREE.PointLight
  //    (prevents NUM_POINT_LIGHTS 0 -> 2 shader recompile storms when entering Forest Games)
  const vesselSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/ChronoVesselRig.ts'),
    'utf8'
  );
  const worldEnvSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/RealisticWorldEnvironment.ts'),
    'utf8'
  );
  assert.equal(
    /new\s+THREE\.PointLight\b/.test(vesselSrc),
    false,
    'ChronoVesselRig must use emissive glow meshes instead of THREE.PointLight'
  );
  assert.equal(
    /new\s+THREE\.PointLight\b/.test(worldEnvSrc),
    false,
    'RealisticWorldEnvironment must use emissive lantern glow meshes instead of THREE.PointLight'
  );

  // 2. CapyModelGenerator freezes rigid decorative sub-meshes (matrixAutoUpdate = false)
  //    while keeping dynamic skeletal/IK pivots (legFL/FR/BL/BR, headGroup, bodyGroup) animated
  const { CapyModelGenerator } = await import('../CapyModelGenerator.ts');
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
        fillRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        quadraticCurveTo: () => {},
        arc: () => {},
        ellipse: () => {},
        stroke: () => {},
        fill: () => {},
        save: () => {},
        restore: () => {},
        translate: () => {},
        rotate: () => {},
        scale: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(64 * 64 * 4) }),
        putImageData: () => {},
      }),
    }),
  };
  try {
    const capy = CapyModelGenerator.createCapybara('none', 1.0, 'classic', [], 2, 0xf97316, false);
    let frozenRigidCount = 0;
    capy.traverse((obj) => {
      if (obj !== capy && obj.matrixAutoUpdate === false) frozenRigidCount++;
    });
    assert.ok(
      frozenRigidCount >= 15,
      `Expected >= 15 rigid decorative Capybara children with matrixAutoUpdate=false, got ${frozenRigidCount}`
    );
    assert.equal(capy.matrixAutoUpdate, true, 'Capybara root must remain dynamic');
    assert.equal(capy.userData.head.matrixAutoUpdate, true, 'head pivot must remain dynamic');
    for (const leg of [
      capy.userData.legFL,
      capy.userData.legFR,
      capy.userData.legBL,
      capy.userData.legBR,
    ]) {
      assert.equal(leg.matrixAutoUpdate, true, 'leg pivots must remain dynamic');
      if (leg.userData?.toeGroup) {
        assert.equal(
          (leg.userData.toeGroup as THREE.Object3D).matrixAutoUpdate,
          true,
          'toeGroup pivots must remain dynamic for skeletal toe flexion'
        );
      }
    }
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Phase 3 perf invariants: zero-recompile governor shadow throttling and empty dog-VFX culling', () => {
  // 1. Adaptive governor Tiers 5 & 6 must keep shadowQuality constant (zero USE_SHADOWMAP / PCF type recompiles)
  const baseCfg = { ...DEFAULT_GPU_PIPELINE_CONFIG, shadowQuality: 'pcf_soft' as const };
  const tier5 = computeAdaptiveGpuMitigation(baseCfg, true, 3, 5);
  assert.equal(tier5.shadowQuality, 'pcf_soft', 'Tier 5 must not mutate shadowQuality');
  assert.equal(tier5.shadowThrottleMode, 'half_res', 'Tier 5 throttles shadow map to half_res');
  assert.ok(tier5.disabledFeatures.includes('Shadows Half-Res'));

  const tier6 = computeAdaptiveGpuMitigation(baseCfg, true, 3, 6);
  assert.equal(tier6.shadowQuality, 'pcf_soft', 'Tier 6 must not mutate shadowQuality');
  assert.equal(tier6.shadowThrottleMode, 'paused', 'Tier 6 pauses shadow rendering without recompiling shaders');
  assert.ok(tier6.disabledFeatures.includes('Shadows Paused'));

  // 2. HardwareGpuEngine applies half_res (halved map size + 2-frame update stride) and paused (castShadow stays true, autoUpdate=false)
  let pixelRatio = 1;
  const mockRenderer = {
    domElement: { addEventListener: () => {}, removeEventListener: () => {} },
    capabilities: { isWebGL2: true, maxTextureSize: 4096, getMaxAnisotropy: () => 8 },
    getContext: () => ({
      RENDERER: 0x1f01,
      getExtension: () => null,
      getParameter: () => 'Mock Hardware GL',
    }),
    getPixelRatio: () => pixelRatio,
    setPixelRatio: (pr: number) => {
      pixelRatio = pr;
    },
    setSize: () => {},
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    clearDepth: () => {},
    render: () => {},
    shadowMap: { enabled: true, autoUpdate: true, type: THREE.PCFSoftShadowMap, needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.0,
    info: { render: { calls: 0, triangles: 0 }, memory: { textures: 0, geometries: 0 } },
  } as unknown as THREE.WebGLRenderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  scene.add(sunLight);

  const engine = new HardwareGpuEngine(mockRenderer, scene, camera, sunLight, true, 1280, 720, {
    qualityPreset: 'high',
    shadowQuality: 'pcf_soft',
    postProcessingEnabled: false,
  });
  (engine as unknown as { isSoftwareGl: boolean }).isSoftwareGl = false;

  engine.applyConfig({ shadowQuality: 'pcf_soft', shadowThrottleMode: 'half_res' });
  assert.equal(mockRenderer.shadowMap.type, THREE.PCFSoftShadowMap, 'half_res preserves PCFSoftShadowMap');
  assert.equal(mockRenderer.shadowMap.enabled, true, 'half_res keeps shadowMap.enabled true');
  assert.equal(sunLight.shadow.mapSize.width, 1024, 'half_res halves 2048px shadow map to 1024px');

  const sunDir = new THREE.Vector3(0.4, 0.85, 0.3).normalize();
  engine.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.0, sunDir, undefined, 'sun');
  assert.equal(mockRenderer.shadowMap.autoUpdate, false);
  const firstNeedsUpdate = mockRenderer.shadowMap.needsUpdate;
  engine.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.0, sunDir, undefined, 'sun');
  assert.notEqual(mockRenderer.shadowMap.needsUpdate, firstNeedsUpdate, 'half_res updates shadow map every 2nd frame');

  engine.applyConfig({ shadowQuality: 'pcf_soft', shadowThrottleMode: 'paused' });
  assert.equal(sunLight.shadow.mapSize.width, 1024, 'paused must not upsize shadow map back to 2048px from half_res');
  assert.equal(mockRenderer.shadowMap.autoUpdate, false, 'paused applyConfig keeps shadowMap.autoUpdate false');
  assert.equal(mockRenderer.shadowMap.needsUpdate, false, 'paused applyConfig keeps shadowMap.needsUpdate false');
  engine.updateLightingAndShadowCascade(0.016, 0, 1, 0, 0, true, 0.0, sunDir, undefined, 'sun');
  assert.equal(mockRenderer.shadowMap.type, THREE.PCFSoftShadowMap, 'paused preserves PCFSoftShadowMap');
  assert.equal(mockRenderer.shadowMap.enabled, true, 'paused keeps shadowMap.enabled true');
  assert.equal(sunLight.castShadow, true, 'paused keeps castShadow true so Three.js does not recompile shaders');
  assert.equal(mockRenderer.shadowMap.autoUpdate, false, 'paused disables shadowMap.autoUpdate');
  assert.equal(mockRenderer.shadowMap.needsUpdate, false, 'paused keeps shadowMap.needsUpdate false so zero shadow passes execute');

  // Restoring full shadow throttle restores full 2048px map and autoUpdate=true without changing shadowMap.type
  engine.applyConfig({ shadowQuality: 'pcf_soft', shadowThrottleMode: 'full' });
  assert.equal(sunLight.shadow.mapSize.width, 2048, 'full throttle restores 2048px shadow map');
  assert.equal(mockRenderer.shadowMap.autoUpdate, true, 'full throttle restores shadowMap.autoUpdate');
  engine.dispose();
});

test('Phase 4 perf invariants: static Forest caboose/ChronoPad matrix freeze, AudioService idle cleanup, and zero-count Capytorio pool culling', async () => {
  // 1. SanctuaryChronoPad freezes all static children (update() only animates emissive/opacity)
  const { createSanctuaryChronoPad } = await import('../ChronoVesselRig.ts');
  const pad = createSanctuaryChronoPad(0, 0);
  let padAutoCount = 0;
  pad.group.traverse((n) => {
    if (n.matrixAutoUpdate) padAutoCount++;
  });
  assert.equal(padAutoCount, 0, 'SanctuaryChronoPad must freeze all static child matrices');
  pad.dispose();

  // 2. CapyModelGenerator.createDachshundCaboose freezes rigid children while keeping leg/tail/toe pivots dynamic
  const { CapyModelGenerator } = await import('../CapyModelGenerator.ts');
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
        fillRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        quadraticCurveTo: () => {},
        arc: () => {},
        ellipse: () => {},
        stroke: () => {},
        fill: () => {},
        save: () => {},
        restore: () => {},
        translate: () => {},
        rotate: () => {},
        scale: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(64 * 64 * 4) }),
        putImageData: () => {},
      }),
    }),
  };
  try {
    const caboose = CapyModelGenerator.createDachshundCaboose('classic', 2);
    let frozenCabooseCount = 0;
    caboose.traverse((n) => {
      if (n !== caboose && n.matrixAutoUpdate === false) frozenCabooseCount++;
    });
    assert.ok(
      frozenCabooseCount >= 8,
      `Expected >= 8 frozen rigid caboose children, got ${frozenCabooseCount}`
    );
    assert.equal(caboose.userData.tailGroup.matrixAutoUpdate, true);
    assert.equal(caboose.userData.legBL.matrixAutoUpdate, true);
    assert.equal(caboose.userData.legBR.matrixAutoUpdate, true);
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }

  // 3. AudioService uses requestIdleCallback with cancelIdleCallback cleanup in dispose()
  const audioSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/services/AudioService.ts'),
    'utf8'
  );
  assert.ok(audioSrc.includes('requestIdleCallback'), 'AudioService must defer AudioContext via requestIdleCallback');
  assert.ok(audioSrc.includes('cancelIdleCallback'), 'AudioService.dispose must cancel pending idle callbacks');

  // 4. CapytorioMeshBuilder auto-culls zero-count InstancedMeshes and uses 8-tile terrain deck snap hysteresis
  const meshBuilderSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/render/CapytorioMeshBuilder.ts'),
    'utf8'
  );
  assert.ok(
    meshBuilderSrc.includes('syncAutoCulledInstancedVisibility()'),
    'CapytorioMeshBuilder.sync must invoke syncAutoCulledInstancedVisibility()'
  );
  assert.ok(
    meshBuilderSrc.includes('Math.max(8, 8 * lodStep)'),
    'CapytorioMeshBuilder terrain deck must use 8-tile snap hysteresis during panning'
  );
  assert.ok(
    meshBuilderSrc.includes('!isSpacePlatform && lod.showDetailedTrees && this.treeTrunkInstanced.count > 0'),
    'CapytorioMeshBuilder must gate treeTrunkInstanced.visible on both altitude LOD and non-zero count'
  );
  assert.equal(
    meshBuilderSrc.includes('__capyHiddenByZeroCount'),
    false,
    'CapytorioMeshBuilder must not blindly traverse root meshes into autoCullInstancedMeshes'
  );

  // 4b. CapytorioPowerWireRenderer must keep supplyMesh hidden when showSupply is false even after nodes populate supplyMesh.count > 0
  const { CapytorioFactoryEngine } = await import('@capytorio/sim/CapytorioFactoryEngine.ts');
  const { CapytorioPowerWireRenderer } = await import('@capytorio/render/CapytorioPowerWireRenderer.ts');
  const testEngine = new CapytorioFactoryEngine();
  testEngine.selectedTool = 'none';
  testEngine.inspectedKey = null;
  testEngine.hoveredGx = 9999;
  testEngine.hoveredGz = 9999;
  const powerRenderer = new CapytorioPowerWireRenderer();
  powerRenderer.sync(testEngine, 0.016);
  const supplyMesh = (powerRenderer as unknown as { supplyMesh: THREE.InstancedMesh }).supplyMesh;
  const noPowerMesh = (powerRenderer as unknown as { noPowerMesh: THREE.InstancedMesh }).noPowerMesh;
  assert.ok(
    supplyMesh.count >= 1,
    `Expected Landing Pad power node to populate supplyMesh.count >= 1, got ${supplyMesh.count}`
  );
  assert.equal(
    supplyMesh.visible,
    false,
    'supplyMesh must stay hidden when showSupply is false even with count >= 1'
  );
  assert.equal(
    noPowerMesh.visible,
    noPowerMesh.count > 0,
    'noPowerMesh.visible must match noPowerMesh.count > 0'
  );
  powerRenderer.dispose();

  // 5. SafeShaderCompile supports stepDelayMs pacing and cancels pending delay timers cleanly
  const { scheduleSafeAsyncShaderCompile } = await import('./SafeShaderCompile.ts');
  const compiledDelayed: THREE.Object3D[] = [];
  const delayGeo = new THREE.BoxGeometry(1, 1, 1);
  const delayMatA = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  const delayMatB = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
  const delayMeshA = new THREE.Mesh(delayGeo, delayMatA);
  const delayMeshB = new THREE.Mesh(delayGeo, delayMatB);
  const delayCam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  let delayCompleteCount = 0;
  let scheduledFrames = 0;
  const cancelDelayed = scheduleSafeAsyncShaderCompile({
    renderer: {
      compile: (obj) => {
        compiledDelayed.push(obj);
      },
    },
    targets: [delayMeshA, delayMeshB],
    camera: delayCam,
    isDisposed: () => false,
    stepDelayMs: 25,
    scheduleFrame: (cb) => {
      scheduledFrames++;
      cb();
      return scheduledFrames;
    },
    cancelFrame: () => {},
    onComplete: () => {
      delayCompleteCount++;
    },
  });
  assert.equal(scheduledFrames, 0, 'stepDelayMs must delay scheduling before compiling step 0');
  cancelDelayed();
  assert.equal(delayCompleteCount, 1, 'Cancelling a delayed compile must invoke onComplete once');
  assert.equal(compiledDelayed.length, 0, 'Cancelled delayed compile must not compile any materials');
  delayGeo.dispose();
  delayMatA.dispose();
  delayMatB.dispose();
});

test('Smart Auto-Opt Headroom Promotion (-1..-3): promotes scale, FXAA+Bloom, and desktop soft shadows cleanly with zero allocations and strict Auto-Opt OFF lock', () => {
  assert.equal(MIN_GPU_PROMOTION_LEVEL, -3);

  const perfBase = {
    ...DEFAULT_GPU_PIPELINE_CONFIG,
    qualityPreset: 'performance' as const,
    resolutionScale: 0.7,
    antiAliasing: 'none' as const,
    postProcessingEnabled: false,
    bloomEnabled: false,
    bloomStrength: 0.12,
    ssaoEnabled: false,
    shadowQuality: 'off' as const,
  };

  // 1. Default allowHeadroomPromotion = false (Auto-Opt OFF / legacy contract) clamps negative levels strictly to 0
  const locked = computeAdaptiveGpuMitigation(perfBase, true, 3, -3);
  assert.equal(locked.level, 0);
  assert.equal(locked.resolutionScale, 0.7);
  assert.equal(locked.antiAliasing, 'none');
  assert.equal(locked.bloomEnabled, false);
  assert.equal(locked.shadowQuality, 'off');

  // 2. Level -1 promotes resolutionScale smoothly (0.7 -> 0.85) with zero shader recompile
  const out: AdaptiveGpuMitigationResult = {
    level: 0,
    postProcessingEnabled: false,
    ssaoEnabled: false,
    bloomEnabled: false,
    bloomStrength: 0.12,
    shadowQuality: 'off',
    antiAliasing: 'none',
    resolutionScale: 0.7,
    maxCapyLodTier: 3,
    disabledFeatures: [],
    promotedFeatures: [],
  };
  const prevDisabledRef = out.disabledFeatures;
  const prevPromotedRef = out.promotedFeatures;

  const p1 = computeAdaptiveGpuMitigation(perfBase, true, 3, -1, out, true, false);
  assert.equal(p1, out, 'Must reuse caller out struct with zero allocations');
  assert.equal(p1.disabledFeatures, prevDisabledRef, 'Must reuse disabledFeatures array');
  assert.equal(p1.promotedFeatures, prevPromotedRef, 'Must reuse promotedFeatures array');
  assert.equal(p1.level, -1);
  assert.equal(p1.resolutionScale, 0.85);
  assert.equal(p1.antiAliasing, 'none');
  assert.equal(p1.bloomEnabled, false);
  assert.equal(p1.shadowQuality, 'off');
  assert.ok(p1.promotedFeatures!.some((f) => f.includes('0.85x')));

  // 3. Level -2 promotes to 1.0x + FXAA + selective half-res bloom (bloomStrength >= 0.22), still keeping shadows off
  const p2 = computeAdaptiveGpuMitigation(perfBase, true, 3, -2, out, true, false);
  assert.equal(p2.level, -2);
  assert.equal(p2.resolutionScale, 1.0);
  assert.equal(p2.antiAliasing, 'fxaa');
  assert.equal(p2.postProcessingEnabled, true);
  assert.equal(p2.bloomEnabled, true);
  assert.ok((p2.bloomStrength ?? 0) >= 0.22);
  assert.equal(p2.shadowQuality, 'off');
  assert.ok(p2.promotedFeatures!.includes('FXAA'));
  assert.ok(p2.promotedFeatures!.includes('Bloom'));

  // 4. Level -3 clamps to -2 when allowShadowPromotion = false (mobile / locked out), unlocks pcf shadows when true
  const p3Blocked = computeAdaptiveGpuMitigation(perfBase, true, 3, -3, out, true, false);
  assert.equal(p3Blocked.level, -2);
  assert.equal(p3Blocked.shadowQuality, 'off');

  const p3Desktop = computeAdaptiveGpuMitigation(perfBase, true, 3, -3, out, true, true);
  assert.equal(p3Desktop.level, -3);
  assert.equal(p3Desktop.shadowQuality, 'pcf');
  assert.ok(p3Desktop.promotedFeatures!.includes('Soft Shadows'));

  // 5. Progressive promotion and immediate step-down sequence (-3 -> -2 -> -1 -> 0)
  assert.equal(findNextEffectivePromotionLevel(0, perfBase, true, 3, true), -1);
  assert.equal(findNextEffectivePromotionLevel(-1, perfBase, true, 3, true), -2);
  assert.equal(findNextEffectivePromotionLevel(-2, perfBase, true, 3, true), -3);
  assert.equal(findNextEffectivePromotionLevel(-3, perfBase, true, 3, true), -3);
  assert.equal(findNextEffectiveMitigationLevel(-3, perfBase, true, 3, true, true), -2);
  assert.equal(findNextEffectiveMitigationLevel(-2, perfBase, true, 3, true, true), -1);
  assert.equal(findNextEffectiveMitigationLevel(-1, perfBase, true, 3, true, true), 0);

  // Stepping down from -3 when baseConfig already has 1.0x + FXAA + Bloom (so -2 and -1 are no-ops) must jump straight to 0
  const balancedNoShadows = {
    ...DEFAULT_GPU_PIPELINE_CONFIG,
    qualityPreset: 'balanced' as const,
    resolutionScale: 1.0,
    antiAliasing: 'fxaa' as const,
    postProcessingEnabled: true,
    bloomEnabled: true,
    shadowQuality: 'off' as const,
  };
  assert.equal(
    findNextEffectivePromotionLevel(0, balancedNoShadows, true, 3, true),
    -3,
    'Balanced config with 1.0x/FXAA/Bloom already enabled promotes directly to -3 soft shadows'
  );
  assert.equal(
    findNextEffectiveMitigationLevel(-3, balancedNoShadows, true, 3, true, true),
    0,
    'Stepping down from -3 must skip no-op -2/-1 tiers and return directly to base level 0'
  );

  // PerformanceLogTracker.getP95WorkMs() isolates actual CPU+GL work time from 60Hz vsync wallIntervalMs (~16.67ms)
  const tracker = new PerformanceLogTracker();
  tracker.notifyTransitionWarmup(0);
  for (let i = 0; i < 20; i++) {
    tracker.recordFrame(4.2 + (i % 3) * 0.4, 16.67, false, 'capytorio', 1000 + i * 16.67);
  }
  assert.ok(tracker.getP95FrameMs() >= 16.0, '60Hz vsync wallIntervalMs remains ~16.67ms');
  assert.ok(
    tracker.getP95WorkMs() > 4.0 && tracker.getP95WorkMs() < 6.0,
    `getP95WorkMs() must reflect actual work time (<6ms) on 60Hz displays (got ${tracker.getP95WorkMs()})`
  );
});

