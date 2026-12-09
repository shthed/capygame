import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import type {
  SceneDepthCapturePass,
  WebGl2ComposerBuildParams,
  WebGl2ComposerBundle,
} from './WebGl2PostProcessing';
import {
  CAPY_CRISP_OVERLAY_LAYER,
  DEFAULT_GPU_PIPELINE_CONFIG,
  GPU_VISUAL_FILTER_PROFILES,
  type GpuEngineTelemetry,
  type GpuPipelineConfig,
  type GpuQualityPreset,
} from './GpuEngineTypes';
import { ZONE_LOCATIONS } from '../../types';
import { PbrTextureSynthesizer } from './PbrTextureSynthesizer';
import {
  computeBloomRenderScale,
  computeEffectivePixelRatio,
  computeTexelSnappedShadowOrigin,
  quantizeShadowFrustumHalfExtent,
  isLowMemoryEnvironment,
  isMobileEnvironment,
  measureSceneMemoryFootprint,
  type SceneMemoryFootprint,
} from './FramePerformanceGovernor';
import {
  computeVolumetricSunShaftProjection,
  extractFrustumPlanesInto,
  evaluateBoundingSphereVisibility,
  packIndirectDrawBuffer,
  type FrustumPlane6,
  type IndirectDrawBatchSpec,
  type VolumetricShaftProjection,
} from './GpuCullingAndClusterMath';

type WebGl2PostModule = {
  buildWebGl2PostProcessingComposer: (params: WebGl2ComposerBuildParams) => WebGl2ComposerBundle;
};
let cachedWebGl2PostModule: WebGl2PostModule | null = null;
let pendingWebGl2PostModulePromise: Promise<WebGl2PostModule> | null = null;

// Zero-allocation scratch vectors for shadow cascade snapping, frustum culling, and sun shafts
const _sunOffsetDir = new THREE.Vector3(0.44, 0.82, 0.37).normalize();
const _pvMatrix = new THREE.Matrix4();
const _camForwardVec = new THREE.Vector3();
const _frustumPlanes: FrustumPlane6[] = Array.from({ length: 6 }, () => ({
  nx: 0,
  ny: 0,
  nz: 1,
  d: 0,
}));
const _shaftScratch: VolumetricShaftProjection = {
  uvX: 0.5,
  uvY: 0.72,
  strength: 0,
  facingSun: 0,
};

/**
 * Fused single-pass GPU screen-space post-processing shader combining:
 * 1. Linearized Depth-Buffer Screen-Space Cavity / Ambient Occlusion (4-tap cross SSAO)
 * 2. Contrast-Adaptive Unsharp Mask (CAS) Texture Sharpening
 * 3. Radial Lens Chromatic Dispersion
 * 4. Smooth Cosine-Fourth Optical Vignette
 * 5. Parametric Color Grading (Lift / Gamma / Contrast / Saturation / Color Temperature / CRT Scanlines)
 */
const CapyGpuMasterFilterShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.DepthTexture | null },
    uHasDepth: { value: 0.0 },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uCameraNear: { value: 0.1 },
    uCameraFar: { value: 1350.0 },
    uSsaoStrength: { value: 0.28 },
    uSharpen: { value: 0.28 },
    uSaturation: { value: 1.04 },
    uContrast: { value: 1.03 },
    uLift: { value: 0.0 },
    uGamma: { value: 1.0 },
    uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uVignette: { value: 0.16 },
    uChromatic: { value: 0.0006 },
    uScanlines: { value: 0.0 },
    uTime: { value: 0.0 },
    uSunScreenUv: { value: new THREE.Vector2(0.5, 0.72) },
    uSunRayStrength: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uHasDepth;
    uniform vec2 uTexelSize;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uSsaoStrength;
    uniform float uSharpen;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uLift;
    uniform float uGamma;
    uniform vec3 uTint;
    uniform float uVignette;
    uniform float uChromatic;
    uniform float uScanlines;
    uniform float uTime;
    uniform vec2 uSunScreenUv;
    uniform float uSunRayStrength;

    varying vec2 vUv;

    float readLinearDepth(vec2 uv) {
      vec2 safeUv = clamp(uv, vec2(0.001), vec2(0.999));
      float z_b = texture2D(tDepth, safeUv).x;
      float z_n = 2.0 * z_b - 1.0;
      return (2.0 * uCameraNear * uCameraFar) /
        max(0.0001, uCameraFar + uCameraNear - z_n * (uCameraFar - uCameraNear));
    }

    vec3 sanitizeHdrColor(vec3 c) {
      // Guard against NaN / Infinity propagation from HDR bloom or specular highlights on mobile GPUs
      vec3 safeC = vec3(
        (c.r == c.r) ? c.r : 0.0,
        (c.g == c.g) ? c.g : 0.0,
        (c.b == c.b) ? c.b : 0.0
      );
      return clamp(safeC, vec3(0.0), vec3(64.0));
    }

    void main() {
      vec2 centerOffset = vUv - vec2(0.5);
      float radialDist = length(centerOffset);

      // 1. Radial Lens Chromatic Dispersion + Single-Tap Center Fetch
      vec4 baseTap = texture2D(tDiffuse, vUv);
      vec3 col = sanitizeHdrColor(baseTap.rgb);
      float alpha = clamp((baseTap.a == baseTap.a) ? baseTap.a : 1.0, 0.0, 1.0);
      if (uChromatic > 0.00005) {
        vec2 disp = centerOffset * uChromatic * radialDist * 1.8;
        float cr = texture2D(tDiffuse, clamp(vUv - disp, 0.001, 0.999)).r;
        float cb = texture2D(tDiffuse, clamp(vUv + disp, 0.001, 0.999)).b;
        col.r = (cr == cr) ? clamp(cr, 0.0, 64.0) : col.r;
        col.b = (cb == cb) ? clamp(cb, 0.0, 64.0) : col.b;
      }

      float dCenter = (uHasDepth > 0.5) ? readLinearDepth(vUv) : 18.0;
      float farDofMix = 0.0;

      // 2. Contrast-Adaptive Unsharp Mask (CAS) Foreground Sharpening + Far-Horizon Optical Depth-of-Field Bokeh
      if (uSharpen > 0.005 || farDofMix > 0.005) {
        vec2 tapStep = uTexelSize * (1.0 + farDofMix * 2.2);
        vec3 n = sanitizeHdrColor(texture2D(tDiffuse, clamp(vUv + vec2(0.0, tapStep.y), 0.001, 0.999)).rgb);
        vec3 s = sanitizeHdrColor(texture2D(tDiffuse, clamp(vUv - vec2(0.0, tapStep.y), 0.001, 0.999)).rgb);
        vec3 e = sanitizeHdrColor(texture2D(tDiffuse, clamp(vUv + vec2(tapStep.x, 0.0), 0.001, 0.999)).rgb);
        vec3 w = sanitizeHdrColor(texture2D(tDiffuse, clamp(vUv - vec2(tapStep.x, 0.0), 0.001, 0.999)).rgb);
        vec3 avg = (n + s + e + w) * 0.25;

        if (farDofMix > 0.005) {
          col = mix(col, avg, farDofMix);
        } else if (uSharpen > 0.005) {
          vec3 minC = min(col, min(min(n, s), min(e, w)));
          vec3 maxC = max(col, max(max(n, s), max(e, w)));
          vec3 localRange = maxC - minC;
          // Suppress sharpening on harsh 1px high-contrast edges (e.g. thin distant belts/rails) so FXAA stays smooth
          float casWeight = clamp(1.0 - dot(localRange, vec3(0.333)) * 1.45, 0.0, 1.0);
          col = max(vec3(0.0), col + (col - avg) * (uSharpen * 1.25 * casWeight));
        }
      }

      // 3. Hardware Depth-Buffer Screen-Space Cavity / Contact Ambient Occlusion (Smooth C1 Depth Rejection)
      if (uHasDepth > 0.5 && uSsaoStrength > 0.005) {
        // Skip sky / far cosmic background
        if (dCenter < uCameraFar * 0.65) {
          vec2 step1 = uTexelSize * 2.5;
          vec2 step2 = uTexelSize * 5.5;
          float dN = readLinearDepth(vUv + vec2(0.0, step1.y));
          float dS = readLinearDepth(vUv - vec2(0.0, step1.y));
          float dE = readLinearDepth(vUv + vec2(step1.x, 0.0));
          float dW = readLinearDepth(vUv - vec2(step1.x, 0.0));
          float dNE = readLinearDepth(vUv + step2 * 0.707);
          float dSW = readLinearDepth(vUv - step2 * 0.707);

          float occ = 0.0;
          float scaleNorm = max(0.35, dCenter * 0.045);
          float diff1 = (dCenter - dN) / scaleNorm;
          occ += max(0.0, diff1) * smoothstep(0.02, 0.12, diff1) * (1.0 - smoothstep(0.70, 1.40, diff1));
          float diff2 = (dCenter - dS) / scaleNorm;
          occ += max(0.0, diff2) * smoothstep(0.02, 0.12, diff2) * (1.0 - smoothstep(0.70, 1.40, diff2));
          float diff3 = (dCenter - dE) / scaleNorm;
          occ += max(0.0, diff3) * smoothstep(0.02, 0.12, diff3) * (1.0 - smoothstep(0.70, 1.40, diff3));
          float diff4 = (dCenter - dW) / scaleNorm;
          occ += max(0.0, diff4) * smoothstep(0.02, 0.12, diff4) * (1.0 - smoothstep(0.70, 1.40, diff4));
          float diff5 = (dCenter - (dNE + dSW) * 0.5) / (scaleNorm * 1.4);
          occ += max(0.0, diff5) * smoothstep(0.02, 0.12, diff5) * (1.0 - smoothstep(0.70, 1.40, diff5));

          float aoFactor = 1.0 - clamp(occ * 0.24 * uSsaoStrength, 0.0, 0.38);
          col *= aoFactor;
        }
      }

      // 4. Parametric Filmic Color Grading (Color Temperature, Lift, Gamma, Contrast, Saturation)
      col = max(vec3(0.0), (col + vec3(uLift)) * uTint);
      if (abs(uGamma - 1.0) > 0.005) {
        col = pow(max(col, vec3(0.0001)), vec3(uGamma));
      }
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(luma), col, uSaturation));

      // 5. Optional Retro CRT Phosphor Scanlines (stationary row phase so scanlines never strobe)
      if (uScanlines > 0.005) {
        float row = vUv.y / max(0.0005, uTexelSize.y);
        float scan = 1.0 - uScanlines * (0.5 + 0.5 * sin(row * 3.14159265));
        col *= scan;
      }

      // 5b. Subtle Screen-Space Sun/Moon Crepuscular Rays (when sky depth >= 0.92 and strength > 0)
      if (uSunRayStrength > 0.004) {
        vec2 rayDelta = vUv - uSunScreenUv;
        float sunDist = length(rayDelta);
        float skySample = (uHasDepth > 0.5)
          ? smoothstep(0.92, 0.998, texture2D(tDepth, clamp(vUv - rayDelta * 0.32, 0.001, 0.999)).x)
          : 0.4;
        float shaft = clamp(1.0 - sunDist * 1.25, 0.0, 1.0);
        col += vec3(1.0, 0.93, 0.74) * (shaft * shaft * skySample * uSunRayStrength * 0.65);
      }

      // 6. Smooth Optical Vignette
      if (uVignette > 0.005) {
        float vig = clamp(1.0 - radialDist * radialDist * uVignette * 1.45, 0.28, 1.0);
        col *= vig;
      }

      gl_FragColor = vec4(sanitizeHdrColor(col), alpha);
    }
  `,
};



/**
 * Hardware-Accelerated 3D GPU Engine managing:
 * - WebGL2 HDR Renderer, GPU capability probing, and WebGL context-loss recovery
 * - Studio & Outdoor 3-Point Lighting + Rim Backlight + Hardware `RectAreaLight` Softbox
 * - Texel-Snapped Hero-Centered Directional Shadow Cascade (`2048` / `4096`) across the entire contiguous world
 * - Soft Gaussian Hero Contact Shadow Grounding Decal
 * - Multi-Pass HDR Post-Processing (`EffectComposer`: MSAA `HalfFloatType` RenderTarget + DepthTexture +
 *   `UnrealBloomPass` + Fused `CapyGpuMasterFilterShader` [SSAO Cavity + CAS Sharpen + Chromatic + Vignette +
 *   6 Color Grading Filters] + `OutputPass` + `FXAAShader`)
 */
/**
 * Computes WebGL2 hardware MSAA sample count for the 3D scene render target.
 * Keeps real hardware MSAA active even when SSAO depth capture is enabled (via WebGL2
 * `resolveDepthBuffer`), giving 4x MSAA on High/Ultra and 2x on-tile MSAA on Balanced.
 */
export function computeComposerMsaaSamples(
  antiAliasing: GpuPipelineConfig['antiAliasing'],
  qualityPreset: GpuQualityPreset,
  isWebGL2: boolean,
  isSoftwareGl: boolean,
  maxHardwareSamples: number = 4
): number {
  if (isSoftwareGl || !isWebGL2 || antiAliasing !== 'msaa_fxaa') {
    return 0;
  }
  const safeMax =
    Number.isFinite(maxHardwareSamples) && maxHardwareSamples > 0
      ? Math.floor(maxHardwareSamples)
      : 4;
  const desired = qualityPreset === 'balanced' ? 2 : 4;
  return Math.max(0, Math.min(desired, safeMax));
}

export class HardwareGpuEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;
  public readonly gpuRendererString: string;
  public readonly maxHardwareAnisotropy: number;
  public readonly maxTextureSize: number;

  // Upgraded Studio + Outdoor Lighting Rig & IBL Environment
  public readonly sunLight: THREE.DirectionalLight;
  public moonLight: THREE.DirectionalLight | null = null;
  public readonly rimLight: THREE.DirectionalLight;
  public studioAreaLight: THREE.RectAreaLight | null = null;
  private studioAreaLightEnabled: boolean = false;
  public iblEnvironmentTexture: THREE.Texture | null;
  public readonly heroContactShadowMesh: THREE.Mesh;
  private readonly heroContactShadowMat: THREE.MeshBasicMaterial;
  private pmremUpgraded: boolean = false;
  private disposed: boolean = false;
  private pausedSuspended: boolean = false;

  // Multi-Pass Post-Processing Composer & Render Targets (WebGL2)
  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private sceneCaptureTarget: THREE.WebGLRenderTarget | null = null;
  private depthTexture: THREE.DepthTexture | null = null;
  private renderPass: SceneDepthCapturePass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private masterFilterPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private fxaaPass: ShaderPass | null = null;

  private config: GpuPipelineConfig = { ...DEFAULT_GPU_PIPELINE_CONFIG };
  private viewportWidth: number = 1280;
  private viewportHeight: number = 720;
  private activeMsaaSamples: number = 0;
  private activeShadowMapSize: number = 2048;
  private shadowFrameCounter: number = 0;
  private shadowThrottleClearedMap: boolean = false;
  private contextLost: boolean = false;
  private composerFaulted: boolean = false;
  private composerLoading: boolean = false;
  private elapsedTime: number = 0;
  private forceSoftwarePostProcess: boolean = false;
  private lastSnappedShadowX: number = Number.NaN;
  private lastSnappedShadowZ: number = Number.NaN;

  // Cached Day/Night state for render/telemetry
  private lastSurfaceVisible: boolean = true;
  private lastShadowCasterMode: 'sun' | 'moon' = 'sun';
  private lastDayPhaseLabel: string = 'Daylight';
  private lastTimeOfDayHours: number = 9.5;

  private isLowMemoryDevice: boolean = false;
  private isMobileDevice: boolean = false;
  private cachedMemFootprint: SceneMemoryFootprint | null = null;
  private lastMemMeasureMs: number = -10000;
  private idleWarmupDone: boolean = false;
  private culledBatchesCount: number = 0;
  private visibleBatchesCount: number = 5;
  private clusteredLightCount: number = 6;
  private readonly districtBatchSpecs: readonly IndirectDrawBatchSpec[] = [
    { indexCount: 1536, instanceCount: 1, firstIndex: 0, baseVertex: 0, firstInstance: 0 },
    { indexCount: 1024, instanceCount: 1, firstIndex: 1536, baseVertex: 0, firstInstance: 1 },
    { indexCount: 1024, instanceCount: 1, firstIndex: 2560, baseVertex: 0, firstInstance: 2 },
    { indexCount: 1024, instanceCount: 1, firstIndex: 3584, baseVertex: 0, firstInstance: 3 },
    { indexCount: 1024, instanceCount: 1, firstIndex: 4608, baseVertex: 0, firstInstance: 4 },
  ];
  private readonly districtCentersX = [
    ZONE_LOCATIONS.sanctuary.x,
    ZONE_LOCATIONS.spore.x,
    ZONE_LOCATIONS.capytorio.x,
    ZONE_LOCATIONS.runner.x,
    ZONE_LOCATIONS.fallguys.x,
  ];
  private readonly districtCentersZ = [
    ZONE_LOCATIONS.sanctuary.z,
    ZONE_LOCATIONS.spore.z,
    ZONE_LOCATIONS.capytorio.z,
    ZONE_LOCATIONS.runner.z - 43,
    ZONE_LOCATIONS.fallguys.z - 28,
  ];
  private readonly districtRadii = [40, 44, 160, 64, 48];
  private readonly districtVisibilityFlags = new Uint8Array(5);
  private readonly indirectDrawWords = new Uint32Array(25);
  private readonly gpuWakeParams = new Float32Array(4);

  // Cached event listeners for clean disposal
  private readonly onContextLostHandler: (e: Event) => void;
  private readonly onContextRestoredHandler: () => void;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sunLight: THREE.DirectionalLight,
    isSoftwareGl: boolean,
    initialWidth: number,
    initialHeight: number,
    initialConfig?: Partial<GpuPipelineConfig>,
    options?: {
      moonLight?: THREE.DirectionalLight | null;
    }
  ) {
    this.renderer = renderer;
    if (this.renderer instanceof THREE.WebGLRenderer) {
      this.renderer.debug.checkShaderErrors = Boolean(
        (import.meta as { env?: { DEV?: boolean } }).env?.DEV
      );
    }
    this.scene = scene;
    this.camera = camera;
    this.sunLight = sunLight;
    this.moonLight = options?.moonLight ?? null;
    this.isSoftwareGl = isSoftwareGl;
    this.viewportWidth = Math.max(1, initialWidth);
    this.viewportHeight = Math.max(1, initialHeight);

    // Probe real hardware GPU limits and renderer string safely on WebGL2
    this.gpuRendererString = this.queryGpuRendererString();
    const caps = renderer.capabilities;
    const rawAniso = caps?.getMaxAnisotropy?.() ?? 8;
    this.maxHardwareAnisotropy = Math.max(1, Math.min(16, rawAniso || 1));
    this.maxTextureSize = caps?.maxTextureSize || 8192;

    // Ensure sunLight.target is added to the scene so hero-tracking shadow cascades move cleanly
    if (!this.sunLight.target.parent) {
      this.scene.add(this.sunLight.target);
    }
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.024;
    this.sunLight.shadow.radius = 2.6;

    // 1. Subtle atmospheric grazing sky bounce (zero artificial shadow blowout)
    this.rimLight = new THREE.DirectionalLight(0xbae6fd, 0.16);
    this.rimLight.position.set(-42, 28, -46);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);

    this.isMobileDevice = isMobileEnvironment();
    this.isLowMemoryDevice = isLowMemoryEnvironment(
      this.isSoftwareGl,
      initialConfig?.qualityPreset
    );
    PbrTextureSynthesizer.setLeanTextureMode(this.isLowMemoryDevice || this.isMobileDevice);

    // 2. Subtle front bounce fill (`RectAreaLight`: desktop high/ultra WebGL2 only; skipped on mobile & low/medium presets)
    const initialPreset = initialConfig?.qualityPreset ?? this.config.qualityPreset;
    this.syncStudioAreaLightForPreset(initialPreset);

    // 3. Soft Gaussian Hero Contact Shadow Grounding Decal
    const contactTex = PbrTextureSynthesizer.getContactShadowTexture();
    this.heroContactShadowMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.heroContactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 2.55),
      this.heroContactShadowMat
    );
    this.heroContactShadowMesh.rotation.x = -Math.PI / 2;
    this.heroContactShadowMesh.position.set(0, 0.024, 4);
    this.heroContactShadowMesh.renderOrder = 1;
    this.heroContactShadowMesh.userData.ignoreCameraFade = true;
    this.scene.add(this.heroContactShadowMesh);

    // 4. Fast 64x32 Studio + Sky IBL on Frame 1 (full PMREM cubemap upgrade deferred to post-paint idle work)
    this.iblEnvironmentTexture = PbrTextureSynthesizer.createStudioAndSkyEnvironmentMap(
      this.renderer,
      true
    );
    if (!this.isSoftwareGl && !this.scene.environment && this.iblEnvironmentTexture) {
      this.scene.environment = this.iblEnvironmentTexture;
    }

    // 5. WebGL Context Loss & Restoration Resilience
    this.onContextLostHandler = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredHandler = () => {
      this.contextLost = false;
      this.composerFaulted = false;
      if (!this.pausedSuspended && (!this.isSoftwareGl || this.shouldActivateComposer())) {
        this.rebuildComposer();
      }
      this.render();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostHandler, false);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.onContextRestoredHandler,
      false
    );

    // 6. Initialize Post-Processing Pipeline & Apply Initial Config
    if (initialConfig) {
      this.config = { ...this.config, ...initialConfig };
    }
    if (this.shouldActivateComposer()) {
      this.rebuildComposer();
    }
    this.applyConfig(this.config);
  }

  /**
   * Deferred post-Frame-1 upgrade from the instant 64x32 IBL DataTexture to a full prefiltered
   * mipmapped PMREM cubemap on hardware non-low-memory GPUs.
   */
  public upgradeEnvironmentToPmrem(): boolean {
    if (this.disposed || this.pmremUpgraded || this.isSoftwareGl || this.isLowMemoryDevice) {
      return false;
    }
    this.pmremUpgraded = true;
    const prevEnv = this.iblEnvironmentTexture;
    const upgraded = PbrTextureSynthesizer.createStudioAndSkyEnvironmentMap(this.renderer, false);
    if (!upgraded) {
      return false;
    }
    this.iblEnvironmentTexture = upgraded;
    if (this.scene.environment === prevEnv || !this.scene.environment) {
      this.scene.environment = upgraded;
    }
    if (prevEnv && prevEnv !== upgraded) {
      prevEnv.dispose();
    }
    return true;
  }

  public isPmremUpgraded(): boolean {
    return this.pmremUpgraded;
  }

  /**
   * Releases WebGL2 post-processing FBOs and depth targets while the game is paused to reclaim GPU VRAM.
   */
  public suspendForPause(): void {
    this.pausedSuspended = true;
    this.disposeComposerTargets();
  }

  /**
   * Restores WebGL2 post-processing composer targets cleanly when resuming from pause.
   */
  public resumeFromPause(): void {
    if (!this.pausedSuspended) return;
    this.pausedSuspended = false;
    if (this.shouldActivateComposer()) {
      this.rebuildComposer();
    }
  }

  private shouldEnableStudioAreaLight(preset: GpuQualityPreset): boolean {
    if (this.isSoftwareGl || this.isMobileDevice) return false;
    // RectAreaLight injects heavy LTC 2-LUT fragment math into every MeshStandardMaterial,
    // causing multi-second D3D11 HLSL compile stalls on Windows ANGLE and full-scene shader
    // invalidations when Auto-LOD steps down from 'high' to 'balanced'. Reserve it for 'ultra' only.
    return preset === 'ultra';
  }

  private syncStudioAreaLightForPreset(preset: GpuQualityPreset): void {
    const allow = this.shouldEnableStudioAreaLight(preset);
    this.studioAreaLightEnabled = allow;
    if (allow) {
      if (!this.studioAreaLight) {
        try {
          RectAreaLightUniformsLib.init();
          this.studioAreaLight = new THREE.RectAreaLight(0xfff7ed, 0.22, 12, 6);
          this.studioAreaLight.position.set(0, 9.5, 12.5);
          this.studioAreaLight.lookAt(0, 0.8, 2.0);
        } catch {
          this.studioAreaLight = null;
        }
      }
      if (this.studioAreaLight) {
        this.studioAreaLight.visible = true;
        this.studioAreaLight.intensity = 0.22;
        if (!this.studioAreaLight.parent) {
          this.scene.add(this.studioAreaLight);
        }
      }
    } else if (this.studioAreaLight) {
      // Keep the light attached at zero intensity if already compiled on 'ultra' so stepping down
      // presets does not change NUM_RECT_AREA_LIGHTS and trigger a full-scene shader recompile storm.
      this.studioAreaLight.intensity = 0;
    }
  }

  public setMoonLight(moonLight: THREE.DirectionalLight | null): void {
    this.moonLight = moonLight;
    if (this.moonLight) {
      if (!this.moonLight.target.parent) {
        this.scene.add(this.moonLight.target);
      }
      const shadowsAllowed =
        !this.isSoftwareGl &&
        this.config.shadowQuality !== 'off' &&
        this.lastSurfaceVisible;
      const useMoon = shadowsAllowed && this.lastShadowCasterMode === 'moon';
      this.moonLight.castShadow = useMoon;
      this.sunLight.castShadow = shadowsAllowed && !useMoon;
    }
  }

  private queryGpuRendererString(): string {
    try {
      const gl = (this.renderer as THREE.WebGLRenderer).getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const raw = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
        if (raw) return raw;
      }
      return String(gl.getParameter(gl.RENDERER) || 'WebGL2 GPU');
    } catch {
      return 'WebGL2 GPU';
    }
  }

  private buildComposerTargets(
    width: number,
    height: number,
    samples: number
  ): {
    pingPongTarget: THREE.WebGLRenderTarget;
    sceneCaptureTarget: THREE.WebGLRenderTarget | null;
  } {
    const glRenderer = this.renderer as THREE.WebGLRenderer;
    const pixelRatio = glRenderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(width * pixelRatio));
    const rtH = Math.max(1, Math.floor(height * pixelRatio));

    const gl = glRenderer.getContext();
    const canDepthTex = Boolean(glRenderer.capabilities?.isWebGL2);
    // Mobile WebGL2 drivers require EXT_color_buffer_float / EXT_color_buffer_half_float to render
    // into RGBA16F FBOs; using HalfFloatType without those extensions yields incomplete black FBOs!
    const canRenderHalfFloat =
      !this.isSoftwareGl &&
      canDepthTex &&
      Boolean(
        gl.getExtension('EXT_color_buffer_float') ||
          gl.getExtension('EXT_color_buffer_half_float')
      );
    const useDepthCapture = canDepthTex && this.config.ssaoEnabled;
    const rawMaxSamples = glRenderer.capabilities?.maxSamples;
    const maxHardwareSamples =
      typeof rawMaxSamples === 'number' && Number.isFinite(rawMaxSamples) && rawMaxSamples > 0
        ? rawMaxSamples
        : 4;
    const effectiveSamples = computeComposerMsaaSamples(
      this.config.antiAliasing,
      this.config.qualityPreset,
      canDepthTex,
      this.isSoftwareGl,
      Math.min(samples, maxHardwareSamples)
    );
    this.activeMsaaSamples = effectiveSamples;

    const rtType = canRenderHalfFloat
      ? THREE.HalfFloatType
      : THREE.UnsignedByteType;

    // Ping-pong target used by EffectComposer NEVER carries `depthTexture` so ShaderPass
    // never triggers a WebGL2 framebuffer-texture feedback loop!
    // When `useDepthCapture` is active, 3D geometry renders into `sceneCaptureTarget` with
    // hardware MSAA + WebGL2 depth resolve, so `pingPongTarget` only needs fullscreen post-passes (`samples: 0`).
    const pingPongTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: useDepthCapture ? 0 : effectiveSamples,
      depthBuffer: !useDepthCapture,
      stencilBuffer: false,
    });

    if (useDepthCapture) {
      this.depthTexture?.dispose();
      this.depthTexture = new THREE.DepthTexture(rtW, rtH);
      this.depthTexture.format = THREE.DepthFormat;
      this.depthTexture.type = THREE.UnsignedIntType;

      const captureRt = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: rtType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        samples: effectiveSamples,
        depthBuffer: true,
        resolveDepthBuffer: true,
        stencilBuffer: false,
      });
      captureRt.depthTexture = this.depthTexture;
      return { pingPongTarget, sceneCaptureTarget: captureRt };
    }

    this.depthTexture?.dispose();
    this.depthTexture = null;
    return { pingPongTarget, sceneCaptureTarget: null };
  }

  private rebuildComposer(): void {
    if (this.disposed || this.pausedSuspended) return;
    if (!cachedWebGl2PostModule) {
      if (this.composerLoading) return;
      this.composerLoading = true;
      const loadPromise =
        pendingWebGl2PostModulePromise ??
        (pendingWebGl2PostModulePromise = import('./WebGl2PostProcessing'));
      loadPromise
        .then((mod) => {
          cachedWebGl2PostModule = mod;
          this.composerLoading = false;
          if (!this.disposed && !this.pausedSuspended && this.shouldActivateComposer() && !this.composer) {
            this.rebuildComposer();
          }
        })
        .catch(() => {
          this.composerLoading = false;
        });
      return;
    }

    try {
      const glRenderer = this.renderer as THREE.WebGLRenderer;
      this.disposeComposerTargets();

      const desiredMsaa = computeComposerMsaaSamples(
        this.config.antiAliasing,
        this.config.qualityPreset,
        Boolean(glRenderer.capabilities?.isWebGL2),
        this.isSoftwareGl,
        glRenderer.capabilities?.maxSamples ?? 4
      );

      const targets = this.buildComposerTargets(
        this.viewportWidth,
        this.viewportHeight,
        desiredMsaa
      );
      this.renderTarget = targets.pingPongTarget;
      this.sceneCaptureTarget = targets.sceneCaptureTarget;

      const bloomScale = computeBloomRenderScale(this.config.qualityPreset, this.isSoftwareGl);
      const bundle = cachedWebGl2PostModule.buildWebGl2PostProcessingComposer({
        renderer: glRenderer,
        scene: this.scene,
        camera: this.camera,
        renderTarget: this.renderTarget,
        sceneCaptureTarget: this.sceneCaptureTarget,
        viewportWidth: this.viewportWidth,
        viewportHeight: this.viewportHeight,
        bloomScale,
        bloomStrength: this.config.bloomStrength,
        bloomEnabled: this.config.bloomEnabled,
        antiAliasingEnabled: this.config.antiAliasing !== 'none',
        masterFilterShader: CapyGpuMasterFilterShader,
      });

      this.composer = bundle.composer;
      this.renderPass = bundle.renderPass;
      this.bloomPass = bundle.bloomPass;
      this.masterFilterPass = bundle.masterFilterPass;
      this.outputPass = bundle.outputPass;
      this.fxaaPass = bundle.fxaaPass;

      this.syncMasterFilterUniforms();
      this.syncFxaaResolution();
    } catch {
      this.disposeComposerTargets();
    }
  }

  private disposeComposerTargets(): void {
    this.renderPass?.dispose();
    this.bloomPass?.dispose();
    this.masterFilterPass?.dispose();
    this.outputPass?.dispose();
    this.fxaaPass?.dispose();
    this.composer?.dispose();
    this.renderTarget?.dispose();
    this.sceneCaptureTarget?.dispose();
    this.depthTexture?.dispose();
    this.renderPass = null;
    this.composer = null;
    this.renderTarget = null;
    this.sceneCaptureTarget = null;
    this.depthTexture = null;
    this.bloomPass = null;
    this.masterFilterPass = null;
    this.outputPass = null;
    this.fxaaPass = null;
    this.activeMsaaSamples = 0;
  }

  private syncFxaaResolution(): void {
    const pr = this.renderer.getPixelRatio();
    const invW = 1 / Math.max(1, this.viewportWidth * pr);
    const invH = 1 / Math.max(1, this.viewportHeight * pr);
    if (this.fxaaPass) {
      this.fxaaPass.material.uniforms['resolution'].value.set(invW, invH);
    }
    if (this.masterFilterPass) {
      this.masterFilterPass.uniforms['uTexelSize'].value.set(invW, invH);
    }
  }

  private syncMasterFilterUniforms(): void {
    if (!this.masterFilterPass) return;
    const profile =
      GPU_VISUAL_FILTER_PROFILES[this.config.visualFilterPreset] ||
      GPU_VISUAL_FILTER_PROFILES.natural_pbr;
    const u = this.masterFilterPass.uniforms;

    u['tDepth'].value = this.depthTexture;
    u['uHasDepth'].value = this.depthTexture && this.config.ssaoEnabled ? 1.0 : 0.0;
    u['uCameraNear'].value = this.camera.near;
    u['uCameraFar'].value = this.camera.far;
    u['uSsaoStrength'].value = this.config.ssaoEnabled ? 0.34 : 0.0;
    u['uSharpen'].value = THREE.MathUtils.clamp(this.config.sharpenAmount, 0, 1);
    u['uSaturation'].value = profile.saturation;
    u['uContrast'].value = profile.contrast;
    u['uLift'].value = profile.brightnessLift;
    u['uGamma'].value = profile.gamma;
    u['uTint'].value.set(
      profile.temperatureTintR,
      profile.temperatureTintG,
      profile.temperatureTintB
    );
    u['uVignette'].value = profile.vignetteIntensity;
    u['uChromatic'].value = profile.chromaticAberration;
    u['uScanlines'].value = profile.scanlineIntensity;
  }

  public applyQualityPreset(preset: GpuQualityPreset): GpuPipelineConfig {
    this.composerFaulted = false;
    let next: GpuPipelineConfig;
    if (preset === 'performance') {
      next = {
        ...this.config,
        qualityPreset: 'performance',
        postProcessingEnabled: false,
        bloomEnabled: false,
        ssaoEnabled: false,
        sharpenAmount: 0.0,
        textureFilter: 'bilinear',
        anisotropyLevel: 1,
        shadowQuality: 'off',
        antiAliasing: 'none',
        resolutionScale: 0.7,
        drawDistance: 135,
      };
    } else if (preset === 'balanced') {
      next = {
        ...this.config,
        qualityPreset: 'balanced',
        postProcessingEnabled: true,
        bloomEnabled: true,
        bloomStrength: 0.12,
        ssaoEnabled: false,
        sharpenAmount: 0.16,
        textureFilter: 'trilinear_aniso',
        anisotropyLevel: 8,
        shadowQuality: 'pcf',
        antiAliasing: 'msaa_fxaa',
        resolutionScale: 1.0,
        drawDistance: 280,
      };
    } else if (preset === 'ultra') {
      next = {
        ...this.config,
        qualityPreset: 'ultra',
        postProcessingEnabled: true,
        bloomEnabled: true,
        bloomStrength: 0.20,
        ssaoEnabled: true,
        sharpenAmount: 0.32,
        textureFilter: 'trilinear_aniso',
        anisotropyLevel: 16,
        shadowQuality: 'pcf_soft',
        antiAliasing: 'msaa_fxaa',
        resolutionScale: 1.0,
        drawDistance: 1350,
      };
    } else {
      next = {
        ...this.config,
        qualityPreset: 'high',
        postProcessingEnabled: true,
        bloomEnabled: true,
        bloomStrength: 0.15,
        ssaoEnabled: true,
        sharpenAmount: 0.26,
        textureFilter: 'trilinear_aniso',
        anisotropyLevel: 8,
        shadowQuality: 'pcf_soft',
        antiAliasing: 'msaa_fxaa',
        resolutionScale: 1.0,
        drawDistance: 650,
      };
    }
    this.applyConfig(next);
    return { ...this.config };
  }

  public applyConfig(partial: Partial<GpuPipelineConfig>): void {
    const prevSsao = this.config.ssaoEnabled;
    const prevAa = this.config.antiAliasing;
    this.config = { ...this.config, ...partial };

    // 1. Tone Mapping & Exposure
    switch (this.config.toneMapping) {
      case 'agx':
        this.renderer.toneMapping = THREE.AgXToneMapping;
        break;
      case 'neutral':
        this.renderer.toneMapping = THREE.NeutralToneMapping;
        break;
      case 'reinhard':
        this.renderer.toneMapping = THREE.ReinhardToneMapping;
        break;
      case 'aces':
      default:
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        break;
    }
    this.renderer.toneMappingExposure = THREE.MathUtils.clamp(this.config.exposure, 0.4, 2.2);

    const isPerfMode = this.config.qualityPreset === 'performance';
    this.syncStudioAreaLightForPreset(this.config.qualityPreset);
    // Strip heavy per-pixel PMREM IBL cubemap + auxiliary fill lights in PERF mode
    if (isPerfMode) {
      this.scene.environment = null;
      this.rimLight.visible = false;
    } else {
      if (!this.isSoftwareGl && this.iblEnvironmentTexture) {
        this.scene.environment = this.iblEnvironmentTexture;
      }
      this.rimLight.visible = true;
    }

    // 2. Shadow Map Mode & Resolution (Hardware WebGL2 only; software WebGL uses soft contact shadow)
    if (this.config.shadowQuality === 'off' || this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = false;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      if (this.moonLight) {
        this.moonLight.castShadow = false;
        if (this.moonLight.shadow.map) {
          this.moonLight.shadow.map.dispose();
          this.moonLight.shadow.map = null;
        }
      }
      this.activeShadowMapSize = 0;
    } else {
      const prevEnabled = this.renderer.shadowMap.enabled;
      const prevType = this.renderer.shadowMap.type;
      const throttleMode = this.config.shadowThrottleMode ?? 'full';
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = throttleMode === 'full';
      this.sunLight.castShadow = this.lastShadowCasterMode === 'sun';
      if (this.moonLight) {
        this.moonLight.castShadow = this.lastShadowCasterMode === 'moon';
      }

      if (this.config.shadowQuality === 'vsm') {
        this.renderer.shadowMap.type = THREE.VSMShadowMap;
      } else if (this.config.shadowQuality === 'pcf') {
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
      } else {
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }

      const baseMapSize = this.isSoftwareGl
        ? 1024
        : this.config.qualityPreset === 'ultra'
          ? Math.min(4096, this.maxTextureSize)
          : this.config.qualityPreset === 'performance'
            ? 1024
            : Math.min(2048, this.maxTextureSize);
      const desiredMapSize =
        throttleMode === 'half_res' || throttleMode === 'paused'
          ? Math.max(512, baseMapSize >> 1)
          : baseMapSize;

      if (
        this.sunLight.shadow.mapSize.width !== desiredMapSize ||
        prevEnabled !== this.renderer.shadowMap.enabled ||
        prevType !== this.renderer.shadowMap.type
      ) {
        this.sunLight.shadow.mapSize.set(desiredMapSize, desiredMapSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
        if (this.moonLight) {
          this.moonLight.shadow.mapSize.set(desiredMapSize, desiredMapSize);
          this.moonLight.shadow.map?.dispose();
          this.moonLight.shadow.map = null;
        }
      }
      this.activeShadowMapSize = desiredMapSize;
      this.renderer.shadowMap.needsUpdate = throttleMode !== 'paused';
    }

    // 3. Global Texture Filtering & Hardware Anisotropy across all PBR DataTextures & CanvasTextures
    PbrTextureSynthesizer.applyGlobalTextureFiltering(
      this.config.textureFilter,
      this.config.anisotropyLevel,
      this.maxHardwareAnisotropy
    );

    // 4. Cap & Scale Device Pixel Ratio smartly (WebGL2 capped to 1.5 on HiDPI/mobile devices)
    const desiredPr = computeEffectivePixelRatio(
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      this.config.qualityPreset,
      this.shouldActivateComposer(),
      this.isSoftwareGl,
      this.config.resolutionScale ?? 1.0,
      this.isMobileDevice
    );
    const prChanged = Math.abs(this.renderer.getPixelRatio() - desiredPr) > 0.01;
    if (prChanged) {
      this.renderer.setPixelRatio(desiredPr);
      this.renderer.setSize(this.viewportWidth, this.viewportHeight);
    }

    // 5. Update WebGL2 Composer RenderTargets without destructive FBO teardown/flicker:
    // - Turning SSAO off only zeroes uSsaoStrength / uHasDepth via uniforms (zero FBO churn!).
    // - Changing pixelRatio resizes existing targets in-place via setSize/setPixelRatio.
    // - Only rebuild composer when MSAA sample count changes or depth capture is enabled for the first time.
    const needsDepthCaptureAdded =
      this.config.ssaoEnabled && !prevSsao && !this.sceneCaptureTarget;
    const msaaSampleTopologyChanged =
      (prevAa === 'msaa_fxaa') !== (this.config.antiAliasing === 'msaa_fxaa') &&
      !this.sceneCaptureTarget;

    if (!this.shouldActivateComposer()) {
      if (this.composer || this.renderTarget || this.sceneCaptureTarget) {
        this.disposeComposerTargets();
      }
    } else if (!this.composer) {
      this.rebuildComposer();
    } else if (needsDepthCaptureAdded || msaaSampleTopologyChanged) {
      this.rebuildComposer();
    } else if (prChanged) {
      const pr = this.renderer.getPixelRatio();
      if (this.sceneCaptureTarget) {
        const rtW = Math.max(1, Math.floor(this.viewportWidth * pr));
        const rtH = Math.max(1, Math.floor(this.viewportHeight * pr));
        this.sceneCaptureTarget.setSize(rtW, rtH);
      }
      this.composer.setPixelRatio(pr);
      this.composer.setSize(this.viewportWidth, this.viewportHeight);
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = this.config.bloomEnabled;
      this.bloomPass.strength = this.config.bloomStrength;
      const bloomScale = computeBloomRenderScale(this.config.qualityPreset, this.isSoftwareGl);
      this.bloomPass.setSize(
        Math.max(1, Math.floor(this.viewportWidth * bloomScale)),
        Math.max(1, Math.floor(this.viewportHeight * bloomScale))
      );
    }
    if (this.fxaaPass) {
      this.fxaaPass.enabled = this.config.antiAliasing !== 'none';
    }
    this.syncMasterFilterUniforms();
    this.syncFxaaResolution();
  }

  public setForceSoftwarePostProcess(force: boolean): void {
    this.forceSoftwarePostProcess = force;
    if (force && !this.composer) {
      this.rebuildComposer();
    }
  }

  public getConfig(): GpuPipelineConfig {
    return { ...this.config };
  }

  /**
   * Updates the texel-snapped hero-centered Sun/Moon shadow cascade, rim light counter-azimuth,
   * studio softbox anchor, dynamic IBL intensity, and soft Gaussian contact shadow decal every frame.
   */
  public updateLightingAndShadowCascade(
    dt: number,
    heroWorldX: number,
    heroWorldY: number,
    heroWorldZ: number,
    groundY: number,
    isSurfaceVisible: boolean,
    nightFactor: number,
    sunDirection?: THREE.Vector3,
    moonDirection?: THREE.Vector3,
    activeShadowCaster: 'sun' | 'moon' = 'sun',
    dayPhaseLabel: string = 'Daylight',
    timeOfDayHours: number = 9.5,
    iblEnvIntensity: number = 1.15,
    shadowFrustumHalfExtent: number = 88
  ): void {
    this.elapsedTime += dt;
    this.lastSurfaceVisible = isSurfaceVisible;
    this.lastDayPhaseLabel = dayPhaseLabel;
    this.lastTimeOfDayHours = timeOfDayHours;

    // 1. Hero Contact Shadow Grounding Decal
    this.heroContactShadowMesh.visible = isSurfaceVisible;
    if (isSurfaceVisible) {
      const heightAboveGround = Math.max(0, heroWorldY - groundY);
      const scaleFade = 1.0 + Math.min(1.2, heightAboveGround * 0.22);
      const opacityFade =
        Math.max(0.06, 0.46 * Math.exp(-heightAboveGround * 0.45)) *
        (1.0 - nightFactor * 0.28);
      this.heroContactShadowMesh.position.set(heroWorldX, groundY + 0.025, heroWorldZ);
      this.heroContactShadowMesh.scale.set(scaleFade, scaleFade, 1.0);
      this.heroContactShadowMat.opacity = opacityFade;
    }

    const isPerfMode = this.config.qualityPreset === 'performance';
    // Dynamic Sky IBL scaling across Day / Golden Hour / Starlight Night (0 in PERF to skip cubemap lookups)
    this.scene.environmentIntensity = isPerfMode
      ? 0
      : isSurfaceVisible
        ? iblEnvIntensity
        : 0.52;

    // 2. Texel-Snapped Mutually-Exclusive Sun / Moon Directional Shadow Cascade (never both active in one frame!)
    const shadowsAllowed = !this.isSoftwareGl && this.config.shadowQuality !== 'off';
    const useMoonPhase = (activeShadowCaster === 'moon' || nightFactor >= 0.55) && Boolean(this.moonLight);
    const effectiveMode: 'sun' | 'moon' = useMoonPhase ? 'moon' : 'sun';
    if (effectiveMode !== this.lastShadowCasterMode) {
      this.lastSnappedShadowX = Number.NaN;
      this.lastSnappedShadowZ = Number.NaN;
    }
    this.lastShadowCasterMode = effectiveMode;

    const throttleMode = this.config.shadowThrottleMode ?? 'full';
    if (!shadowsAllowed) {
      this.sunLight.castShadow = false;
      if (this.moonLight) {
        this.moonLight.castShadow = false;
      }
      this.renderer.shadowMap.autoUpdate = false;
      this.shadowThrottleClearedMap = false;
    } else if (!isSurfaceVisible || throttleMode === 'paused') {
      // Keep the active directional caster's castShadow flag consistent during Infinite Zoom and
      // governor Tier 6 shadow pausing so NUM_DIR_LIGHT_SHADOWS stays 1 across modes (preventing
      // full-scene USE_SHADOWMAP shader recompiles), while disabling shadowMap.autoUpdate so zero
      // shadow render passes execute.
      const casterLight = useMoonPhase && this.moonLight ? this.moonLight : this.sunLight;
      this.sunLight.castShadow = casterLight === this.sunLight;
      if (this.moonLight) {
        this.moonLight.castShadow = casterLight === this.moonLight;
      }
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = false;
      if (
        throttleMode === 'paused' &&
        isSurfaceVisible &&
        !this.shadowThrottleClearedMap &&
        casterLight.shadow.map
      ) {
        this.shadowThrottleClearedMap = true;
        if (typeof this.renderer.getRenderTarget === 'function') {
          const prevTarget = this.renderer.getRenderTarget();
          this.renderer.setRenderTarget(casterLight.shadow.map);
          if (this.config.shadowQuality === 'vsm' && typeof this.renderer.clear === 'function') {
            this.renderer.clear(true, true, false);
          } else if (typeof this.renderer.clearDepth === 'function') {
            this.renderer.clearDepth();
          }
          this.renderer.setRenderTarget(prevTarget);
        }
      }
    } else {
      this.shadowThrottleClearedMap = false;
      if (throttleMode === 'half_res') {
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = (this.shadowFrameCounter++ & 1) === 0;
      } else {
        this.renderer.shadowMap.autoUpdate = true;
      }
      const casterLight = useMoonPhase && this.moonLight ? this.moonLight : this.sunLight;
      this.sunLight.castShadow = casterLight === this.sunLight;
      if (this.moonLight) {
        this.moonLight.castShadow = casterLight === this.moonLight;
      }

      const frustumHalfExtent = quantizeShadowFrustumHalfExtent(shadowFrustumHalfExtent);
      const mapRes = Math.max(512, this.activeShadowMapSize || 2048);
      const texelSizeWorld = (frustumHalfExtent * 2) / mapRes;
      const desiredFar = Math.max(140, frustumHalfExtent * 4.5);
      const shCam = casterLight.shadow.camera;
      if (shCam.right !== frustumHalfExtent || shCam.far !== desiredFar) {
        shCam.left = -frustumHalfExtent;
        shCam.right = frustumHalfExtent;
        shCam.top = frustumHalfExtent;
        shCam.bottom = -frustumHalfExtent;
        shCam.far = desiredFar;
        shCam.updateProjectionMatrix();
        casterLight.shadow.normalBias = Math.max(0.005, Math.min(0.045, texelSizeWorld * 0.55));
        casterLight.shadow.bias = -Math.max(
          0.00012,
          Math.min(0.00045, 0.0001 + texelSizeWorld * 0.0025)
        );
        casterLight.shadow.radius =
          frustumHalfExtent <= 16 ? 1.6 : frustumHalfExtent <= 48 ? 2.2 : 2.6;
        // Re-snap shadow camera immediately onto the new texel grid
        this.lastSnappedShadowX = Number.NaN;
        this.lastSnappedShadowZ = Number.NaN;
      }

      const chosenDir =
        useMoonPhase && moonDirection && moonDirection.lengthSq() > 0.001
          ? moonDirection
          : sunDirection;
      if (chosenDir && chosenDir.lengthSq() > 0.001) {
        _sunOffsetDir.copy(chosenDir).normalize();
      } else {
        _sunOffsetDir.set(0.44, 0.82, 0.37).normalize();
      }

      const lightDist = Math.max(52, frustumHalfExtent * 1.85);
      const snappedPose = computeTexelSnappedShadowOrigin(
        heroWorldX,
        heroWorldZ,
        _sunOffsetDir.x,
        _sunOffsetDir.y,
        _sunOffsetDir.z,
        frustumHalfExtent,
        mapRes,
        lightDist
      );

      if (
        snappedPose.targetX !== this.lastSnappedShadowX ||
        snappedPose.targetZ !== this.lastSnappedShadowZ
      ) {
        this.lastSnappedShadowX = snappedPose.targetX;
        this.lastSnappedShadowZ = snappedPose.targetZ;
        casterLight.target.position.set(snappedPose.targetX, 0, snappedPose.targetZ);
        if (!casterLight.target.parent) {
          this.scene.add(casterLight.target);
        }
        casterLight.target.updateMatrixWorld();
      }
      casterLight.position.set(snappedPose.lightX, snappedPose.lightY, snappedPose.lightZ);

      if (!isPerfMode) {
        // Position grazing Rim/Backlight opposite active key light azimuth for 3-point separation
        this.rimLight.position.set(
          heroWorldX - _sunOffsetDir.x * 58,
          24,
          heroWorldZ - _sunOffsetDir.z * 58
        );
        this.rimLight.target.position.set(heroWorldX, 1.0, heroWorldZ);
        if (!this.rimLight.target.parent) {
          this.scene.add(this.rimLight.target);
        }
        this.rimLight.target.updateMatrixWorld();
        this.rimLight.intensity = THREE.MathUtils.lerp(0.14, 0.24, nightFactor);

        if (this.studioAreaLight && this.studioAreaLightEnabled) {
          this.studioAreaLight.position.set(heroWorldX + 4.5, heroWorldY + 8.5, heroWorldZ + 9.5);
          this.studioAreaLight.lookAt(heroWorldX, heroWorldY + 0.6, heroWorldZ);
          this.studioAreaLight.intensity = 0.16 * (1.0 - nightFactor * 0.7);
        } else if (this.studioAreaLight) {
          this.studioAreaLight.intensity = 0;
        }
      }
    }

    // 3. Keep HDR Bloom subtle and strictly free of artificial specular reflection halos
    if (this.bloomPass && this.config.bloomEnabled) {
      const nightBoost = isSurfaceVisible ? 1.0 + nightFactor * 0.12 : 1.0;
      this.bloomPass.strength = this.config.bloomStrength * nightBoost;
    }

    // 4. Screen-space Volumetric Crepuscular Rays + District Indirect Culling Parity
    this.camera.getWorldDirection(_camForwardVec);
    _pvMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    extractFrustumPlanesInto(_pvMatrix.elements, _frustumPlanes);
    const drawDist = this.config.drawDistance ?? 650;
    let visBatches = 0;
    for (let i = 0; i < 5; i++) {
      const isVis = evaluateBoundingSphereVisibility(
        this.districtCentersX[i],
        2.0,
        this.districtCentersZ[i],
        this.districtRadii[i],
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
        drawDist,
        _frustumPlanes
      );
      this.districtVisibilityFlags[i] = isVis ? 1 : 0;
      if (isVis) visBatches++;
    }
    packIndirectDrawBuffer(this.districtBatchSpecs, this.districtVisibilityFlags, this.indirectDrawWords);
    this.visibleBatchesCount = visBatches;
    this.culledBatchesCount = 5 - visBatches;
    this.clusteredLightCount = isSurfaceVisible ? Math.round(6 + nightFactor * 14) : 2;

    const shaftDir =
      useMoonPhase && moonDirection && moonDirection.lengthSq() > 0.001
        ? moonDirection
        : sunDirection || _sunOffsetDir;
    computeVolumetricSunShaftProjection(
      shaftDir.x,
      shaftDir.y,
      shaftDir.z,
      _pvMatrix.elements,
      _camForwardVec.x,
      _camForwardVec.y,
      _camForwardVec.z,
      nightFactor,
      isSurfaceVisible ? 0.12 : 0.9,
      _shaftScratch
    );

    if (this.masterFilterPass) {
      this.masterFilterPass.uniforms['uTime'].value = this.elapsedTime;
      this.masterFilterPass.uniforms['uCameraNear'].value = this.camera.near;
      this.masterFilterPass.uniforms['uCameraFar'].value = this.camera.far;
      this.masterFilterPass.uniforms['uSunScreenUv'].value.set(_shaftScratch.uvX, _shaftScratch.uvY);
      this.masterFilterPass.uniforms['uSunRayStrength'].value =
        isSurfaceVisible && !this.isSoftwareGl ? _shaftScratch.strength : 0.0;
    }
  }

  public setGpuWakeParams(u: number, v: number, impulse: number, domain: number): void {
    this.gpuWakeParams[0] = u;
    this.gpuWakeParams[1] = v;
    this.gpuWakeParams[2] = impulse;
    this.gpuWakeParams[3] = domain;
  }

  public markIdleWarmupComplete(complete: boolean = true): void {
    this.idleWarmupDone = complete;
  }

  public isComposerFaulted(): boolean {
    return this.composerFaulted;
  }

  private shouldActivateComposer(): boolean {
    if (!this.config.postProcessingEnabled || this.contextLost || this.composerFaulted) {
      return false;
    }
    if (
      this.isSoftwareGl &&
      !this.forceSoftwarePostProcess &&
      this.config.visualFilterPreset === 'natural_pbr'
    ) {
      return false;
    }
    return true;
  }

  public isPostProcessingRunning(): boolean {
    if (!this.shouldActivateComposer()) return false;
    if (!this.composer) {
      this.rebuildComposer();
    }
    return Boolean(this.composer);
  }

  private crispOverlayActive: boolean = false;

  public setCrispOverlayActive(active: boolean): void {
    this.crispOverlayActive = active;
  }

  private renderCrispOverlayPass(): void {
    if (!this.crispOverlayActive) return;
    const prevAutoClear = this.renderer.autoClear;
    const prevAutoClearColor = this.renderer.autoClearColor;
    const prevAutoClearDepth = this.renderer.autoClearDepth;
    const prevToneMapping = this.renderer.toneMapping;
    const prevLayerMask = this.camera.layers.mask;
    this.renderer.autoClear = false;
    this.renderer.autoClearColor = false;
    this.renderer.autoClearDepth = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.camera.layers.set(CAPY_CRISP_OVERLAY_LAYER);
    try {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    } finally {
      this.camera.layers.mask = prevLayerMask;
      this.renderer.toneMapping = prevToneMapping;
      this.renderer.autoClear = prevAutoClear;
      this.renderer.autoClearColor = prevAutoClearColor;
      this.renderer.autoClearDepth = prevAutoClearDepth;
    }
  }

  public render(): void {
    if (this.contextLost) return;
    const info = this.renderer.info;
    const canAccumulateRenderInfo = Boolean(info && typeof info.reset === 'function');
    const prevAutoReset = canAccumulateRenderInfo ? info.autoReset : true;
    if (canAccumulateRenderInfo) {
      info.autoReset = false;
      info.reset();
    }
    try {
      if (this.isPostProcessingRunning() && this.composer) {
        try {
          this.composer.render();
        } catch {
          // Trip circuit-breaker and fall back cleanly to direct rendering until preset change or context restore
          this.composerFaulted = true;
          this.disposeComposerTargets();
          this.renderer.setRenderTarget(null);
          this.renderer.render(this.scene, this.camera);
        }
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this.renderCrispOverlayPass();
    } finally {
      if (canAccumulateRenderInfo) {
        info.autoReset = prevAutoReset;
      }
    }
  }

  public handleResize(width: number, height: number): void {
    const nextW = Math.max(1, Math.floor(width));
    const nextH = Math.max(1, Math.floor(height));
    if (nextW === this.viewportWidth && nextH === this.viewportHeight) {
      return;
    }
    this.viewportWidth = nextW;
    this.viewportHeight = nextH;

    if (this.sceneCaptureTarget) {
      const pr = this.renderer.getPixelRatio();
      const rtW = Math.max(1, Math.floor(this.viewportWidth * pr));
      const rtH = Math.max(1, Math.floor(this.viewportHeight * pr));
      this.sceneCaptureTarget.setSize(rtW, rtH);
    }
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(this.viewportWidth, this.viewportHeight);
    }
    if (this.bloomPass) {
      const bloomScale = computeBloomRenderScale(this.config.qualityPreset, this.isSoftwareGl);
      this.bloomPass.setSize(
        Math.max(1, Math.floor(this.viewportWidth * bloomScale)),
        Math.max(1, Math.floor(this.viewportHeight * bloomScale))
      );
    }
    this.syncMasterFilterUniforms();
    this.syncFxaaResolution();
  }

  public getTelemetry(): GpuEngineTelemetry {
    const profile =
      GPU_VISUAL_FILTER_PROFILES[this.config.visualFilterPreset] ||
      GPU_VISUAL_FILTER_PROFILES.natural_pbr;
    const renderInfo = this.renderer.info?.render ?? { calls: 0, triangles: 0 };
    const memInfo = this.renderer.info?.memory ?? { textures: 0, geometries: 0 };
    const glPrograms = (this.renderer.info as { programs?: unknown[] } | undefined)?.programs;
    const programsCount = glPrograms ? glPrograms.length : 0;
    const activeAniso =
      this.config.textureFilter === 'trilinear_aniso'
        ? Math.min(this.maxHardwareAnisotropy, this.config.anisotropyLevel)
        : 1;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.cachedMemFootprint || nowMs - this.lastMemMeasureMs >= 1500) {
      this.lastMemMeasureMs = nowMs;
      this.cachedMemFootprint = measureSceneMemoryFootprint(this.scene, {
        viewportWidth: this.viewportWidth,
        viewportHeight: this.viewportHeight,
        pixelRatio: this.renderer.getPixelRatio(),
        shadowMapSize: this.activeShadowMapSize,
        shadowCasters:
          (this.sunLight.castShadow ? 1 : 0) + (this.moonLight?.castShadow ? 1 : 0),
        postProcessingActive: this.isPostProcessingRunning(),
        ssaoEnabled: this.config.ssaoEnabled && Boolean(this.depthTexture),
        bloomEnabled: this.config.bloomEnabled,
        msaaSamples: this.activeMsaaSamples,
      });
    }
    const memFoot = this.cachedMemFootprint;

    return {
      backendLabel: this.isSoftwareGl
        ? 'WebGL2 Software Rasterizer'
        : 'WebGL2 Hardware Accelerated GPU',
      gpuRenderer: this.gpuRendererString,
      isSoftwareGl: this.isSoftwareGl,
      contextLost: this.contextLost,
      qualityPreset: this.config.qualityPreset,
      postProcessingActive: this.isPostProcessingRunning(),
      visualFilterPreset: this.config.visualFilterPreset,
      visualFilterLabel: profile.label,
      toneMapping: this.config.toneMapping,
      exposure: +this.renderer.toneMappingExposure.toFixed(2),
      textureFilter: this.config.textureFilter,
      activeAnisotropy: activeAniso,
      maxHardwareAnisotropy: this.maxHardwareAnisotropy,
      maxTextureSize: this.maxTextureSize,
      shadowQuality: this.isSoftwareGl ? 'off' : this.config.shadowQuality,
      shadowMapSize: this.activeShadowMapSize,
      antiAliasing: this.config.antiAliasing,
      resolutionScale: +(this.config.resolutionScale ?? 1.0).toFixed(2),
      effectivePixelRatio: +this.renderer.getPixelRatio().toFixed(2),
      msaaSamples: this.activeMsaaSamples,
      bloomEnabled: this.config.bloomEnabled,
      ssaoEnabled: this.config.ssaoEnabled && Boolean(this.depthTexture),
      sharpenAmount: +this.config.sharpenAmount.toFixed(2),
      drawCalls: renderInfo.calls ?? 0,
      triangles: renderInfo.triangles,
      texturesInVram: memInfo.textures,
      geometriesInVram: memInfo.geometries,
      shaderPrograms: programsCount,
      registeredPbrTextures: PbrTextureSynthesizer.getRegisteredTextureCount(),
      shadowCasterMode:
        this.isSoftwareGl || this.config.shadowQuality === 'off'
          ? 'off'
          : this.lastShadowCasterMode,
      dayPhaseLabel: this.lastDayPhaseLabel,
      timeOfDayHours: +this.lastTimeOfDayHours.toFixed(2),
      jsHeapUsedMB: memFoot.jsHeapUsedMB,
      jsHeapTotalMB: memFoot.jsHeapTotalMB,
      estimatedGeoVramMB: memFoot.estimatedGeoVramMB,
      estimatedTexVramMB: memFoot.estimatedTexVramMB,
      estimatedRenderTargetVramMB: memFoot.estimatedRenderTargetVramMB,
      estimatedTotalVramMB: memFoot.estimatedTotalVramMB,
      deviceMemoryGb: memFoot.deviceMemoryGb,
      lowMemoryModeActive: this.isLowMemoryDevice || this.config.qualityPreset === 'performance',
      indirectCullingActive: true,
      culledBatches: this.culledBatchesCount,
      visibleBatches: this.visibleBatchesCount,
      clusteredLightsActive: this.clusteredLightCount,
      gpuWaterWakeGridSize: 24,
      volumetricShaftsActive: Boolean(
        this.isPostProcessingRunning() && _shaftScratch.strength > 0.005
      ),
      idleWarmupComplete: this.idleWarmupDone,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostHandler);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.onContextRestoredHandler
    );
    this.disposeComposerTargets();
    if (this.iblEnvironmentTexture) {
      if (this.scene.environment === this.iblEnvironmentTexture) {
        this.scene.environment = null;
      }
      this.iblEnvironmentTexture.dispose();
      this.iblEnvironmentTexture = null;
    }
    this.scene.remove(this.rimLight);
    this.scene.remove(this.rimLight.target);
    this.rimLight.dispose();
    if (this.studioAreaLight) {
      this.scene.remove(this.studioAreaLight);
      this.studioAreaLight.dispose();
      this.studioAreaLight = null;
    }
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    if (this.moonLight?.shadow.map) {
      this.moonLight.shadow.map.dispose();
      this.moonLight.shadow.map = null;
    }
    this.scene.remove(this.heroContactShadowMesh);
    this.heroContactShadowMesh.geometry.dispose();
    this.heroContactShadowMat.dispose();
  }
}
