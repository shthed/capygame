export const CAPY_CRISP_OVERLAY_LAYER = 2;

import type { CapyGameSettings } from '../../types';

export type GpuQualityPreset = 'performance' | 'balanced' | 'high' | 'ultra';

export type GpuToneMappingMode = 'agx' | 'aces' | 'neutral' | 'reinhard';

export type GpuTextureFilterMode = 'trilinear_aniso' | 'bilinear' | 'nearest_retro';

export type GpuShadowQualityMode = 'pcf_soft' | 'pcf' | 'vsm' | 'off';

export type GpuShadowThrottleMode = 'full' | 'half_res' | 'paused';

export type GpuVisualFilterPreset =
  | 'natural_pbr'
  | 'cinema_filmic'
  | 'vibrant_hdr'
  | 'golden_hour'
  | 'noir_contrast'
  | 'retro_crt';

export type GpuAntiAliasingMode = 'msaa_fxaa' | 'fxaa' | 'none';

export interface GpuFilterUniformProfile {
  id: GpuVisualFilterPreset;
  label: string;
  saturation: number;
  contrast: number;
  brightnessLift: number;
  gamma: number;
  temperatureTintR: number;
  temperatureTintG: number;
  temperatureTintB: number;
  vignetteIntensity: number;
  chromaticAberration: number;
  scanlineIntensity: number;
}

export const GPU_VISUAL_FILTER_PROFILES: Record<
  GpuVisualFilterPreset,
  GpuFilterUniformProfile
> = {
  natural_pbr: {
    id: 'natural_pbr',
    label: 'Natural PBR',
    saturation: 1.04,
    contrast: 1.03,
    brightnessLift: 0.0,
    gamma: 1.0,
    temperatureTintR: 1.0,
    temperatureTintG: 1.0,
    temperatureTintB: 1.0,
    vignetteIntensity: 0.16,
    chromaticAberration: 0.0006,
    scanlineIntensity: 0.0,
  },
  cinema_filmic: {
    id: 'cinema_filmic',
    label: 'Cinema Filmic',
    saturation: 0.94,
    contrast: 1.14,
    brightnessLift: -0.012,
    gamma: 0.96,
    temperatureTintR: 1.03,
    temperatureTintG: 1.0,
    temperatureTintB: 0.97,
    vignetteIntensity: 0.34,
    chromaticAberration: 0.0016,
    scanlineIntensity: 0.0,
  },
  vibrant_hdr: {
    id: 'vibrant_hdr',
    label: 'Vibrant HDR',
    saturation: 1.28,
    contrast: 1.12,
    brightnessLift: 0.008,
    gamma: 0.98,
    temperatureTintR: 1.02,
    temperatureTintG: 1.01,
    temperatureTintB: 1.04,
    vignetteIntensity: 0.18,
    chromaticAberration: 0.0008,
    scanlineIntensity: 0.0,
  },
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour',
    saturation: 1.14,
    contrast: 1.08,
    brightnessLift: 0.01,
    gamma: 0.97,
    temperatureTintR: 1.12,
    temperatureTintG: 1.01,
    temperatureTintB: 0.88,
    vignetteIntensity: 0.26,
    chromaticAberration: 0.001,
    scanlineIntensity: 0.0,
  },
  noir_contrast: {
    id: 'noir_contrast',
    label: 'Noir Monochrome',
    saturation: 0.08,
    contrast: 1.32,
    brightnessLift: -0.02,
    gamma: 0.92,
    temperatureTintR: 0.98,
    temperatureTintG: 1.0,
    temperatureTintB: 1.04,
    vignetteIntensity: 0.44,
    chromaticAberration: 0.0014,
    scanlineIntensity: 0.0,
  },
  retro_crt: {
    id: 'retro_crt',
    label: 'Retro CRT Phosphor',
    saturation: 1.18,
    contrast: 1.16,
    brightnessLift: 0.006,
    gamma: 0.95,
    temperatureTintR: 0.96,
    temperatureTintG: 1.05,
    temperatureTintB: 0.98,
    vignetteIntensity: 0.42,
    chromaticAberration: 0.0038,
    scanlineIntensity: 0.28,
  },
};

export interface GpuPipelineConfig {
  qualityPreset: GpuQualityPreset;
  postProcessingEnabled: boolean;
  visualFilterPreset: GpuVisualFilterPreset;
  toneMapping: GpuToneMappingMode;
  exposure: number;
  textureFilter: GpuTextureFilterMode;
  anisotropyLevel: 1 | 4 | 8 | 16;
  shadowQuality: GpuShadowQualityMode;
  shadowThrottleMode?: GpuShadowThrottleMode;
  antiAliasing: GpuAntiAliasingMode;
  resolutionScale: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  ssaoEnabled: boolean;
  sharpenAmount: number;
  drawDistance?: number;
}

export const DEFAULT_GPU_PIPELINE_CONFIG: GpuPipelineConfig = {
  qualityPreset: 'high',
  postProcessingEnabled: true,
  visualFilterPreset: 'natural_pbr',
  toneMapping: 'agx',
  exposure: 1.02,
  textureFilter: 'trilinear_aniso',
  anisotropyLevel: 8,
  shadowQuality: 'pcf_soft',
  antiAliasing: 'msaa_fxaa',
  resolutionScale: 1.0,
  bloomEnabled: true,
  bloomStrength: 0.15,
  ssaoEnabled: true,
  sharpenAmount: 0.26,
  drawDistance: 650,
};

export type GpuRenderBackendMode = 'webgl2';

export type PerformanceLogSeverity = 'warn' | 'critical';

export interface PerformanceLogEntry {
  id: number;
  timestampMs: number;
  lastTimestampMs?: number;
  elapsedLabel: string;
  lastElapsedLabel?: string;
  severity: PerformanceLogSeverity;
  fps: number;
  minFps?: number;
  maxFps?: number;
  frameMs: number;
  maxFrameMs?: number;
  stageLabel: string;
  cause: string;
  mitigation: string;
  repeatCount?: number;
  /** Compact 1-line CPU/GPU culprit summary captured at the worst spike of this alert. */
  hotspotSummary?: string;
  /** Full multi-section CPU/GPU diagnostic report captured when this alert fired (or hit a worse spike). */
  diagnosticReport?: string;
}

export interface PerformanceLogSnapshot {
  liveFps: number;
  avgFps: number;
  minFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  droppedFramesCount: number;
  alertCount: number;
  activeAlert: boolean;
  lastAlertSummary: string | null;
  lock60FpsEnabled: boolean;
  fpsTarget: number;
  maxFpsLimit: number;
  autoOptimizerEnabled: boolean;
  activeGovernorTier: number;
  disabledFeatures: string[];
  promotedFeatures?: string[];
  entries: PerformanceLogEntry[];
  /** True when Capytorio fixed-60-UPS simulation clock is active. */
  simUpsActive?: boolean;
  liveUps?: number;
  avgUps?: number;
  targetUps?: number;
  avgSimTickMs?: number;
  upsBudgetThrottled?: boolean;
  sleepingMachinesPct?: number;
  activeBeltLines?: number;
  backgroundPlanetsOffThread?: number;
}

export interface GpuEngineTelemetry {
  backendLabel: string;
  shadowCasterMode: 'sun' | 'moon' | 'off';
  dayPhaseLabel: string;
  timeOfDayHours: number;
  gpuRenderer: string;
  isSoftwareGl: boolean;
  contextLost: boolean;
  qualityPreset: GpuQualityPreset;
  postProcessingActive: boolean;
  visualFilterPreset: GpuVisualFilterPreset;
  visualFilterLabel: string;
  toneMapping: GpuToneMappingMode;
  exposure: number;
  textureFilter: GpuTextureFilterMode;
  activeAnisotropy: number;
  maxHardwareAnisotropy: number;
  maxTextureSize: number;
  shadowQuality: GpuShadowQualityMode;
  shadowMapSize: number;
  antiAliasing: GpuAntiAliasingMode;
  resolutionScale: number;
  effectivePixelRatio: number;
  msaaSamples: number;
  bloomEnabled: boolean;
  ssaoEnabled: boolean;
  sharpenAmount: number;
  drawCalls: number;
  triangles: number;
  texturesInVram: number;
  geometriesInVram: number;
  shaderPrograms: number;
  registeredPbrTextures: number;
  jsHeapUsedMB: number | null;
  jsHeapTotalMB: number | null;
  estimatedGeoVramMB: number;
  estimatedTexVramMB: number;
  estimatedRenderTargetVramMB: number;
  estimatedTotalVramMB: number;
  deviceMemoryGb: number | null;
  lowMemoryModeActive: boolean;
  indirectCullingActive?: boolean;
  culledBatches?: number;
  visibleBatches?: number;
  clusteredLightsActive?: number;
  gpuWaterWakeGridSize?: number;
  volumetricShaftsActive?: boolean;
  idleWarmupComplete?: boolean;
}

export type ProfilerPhaseId =
  | 'input_camera'
  | 'physics_bridge'
  | 'biomechanics'
  | 'world_simulation'
  | 'district_gameplay'
  | 'cosmic_universe'
  | 'chrono_vessel'
  | 'vfx_particles'
  | 'sightline_occlusion'
  | 'scene_graph_matrices'
  | 'gpu_shadow_cascade'
  | 'gpu_render_submit'
  | 'telemetry_hud';

export interface ProfilerModuleMetric {
  id: ProfilerPhaseId;
  label: string;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  curMs: number;
  budgetPercent: number;
  status: 'nominal' | 'elevated' | 'critical';
}

export interface ProfilerActionEvent {
  id: number;
  timestampMs: number;
  elapsedLabel: string;
  name: string;
  durationMs: number;
  details?: string;
}

export interface PerformanceAnalysisSnapshot {
  enabled: boolean;
  totalCpuMs: number;
  gpuExecutionMs: number;
  gpuTimerAvailable: boolean;
  bottleneck: 'cpu' | 'gpu' | 'balanced';
  frameBudgetPercent: number;
  modules: ProfilerModuleMetric[];
  recentEvents: ProfilerActionEvent[];
  /** Nested breakdown of the `district_gameplay` phase (present once any sub-phase recorded). */
  districtBreakdown?: ProfilerDistrictBreakdown;
}

export interface ProfilerSubPhaseMetric {
  id: string;
  label: string;
  depth: 1 | 2 | 3;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  /** Share of the parent `district_gameplay` average, in percent. */
  parentPercent: number;
}

export interface ProfilerCounterMetric {
  id: string;
  label: string;
  perSecond: number;
  /** Highest single-frame count within the history window. */
  maxPerFrame: number;
}

export interface ProfilerGaugeMetric {
  id: string;
  label: string;
  value: number;
}

export interface ProfilerDistrictBreakdown {
  parentAvgMs: number;
  /** Parent average minus all depth-1 sub-phase averages (hero/camera glue, autosave, etc.). */
  unattributedAvgMs: number;
  subPhases: ProfilerSubPhaseMetric[];
  counters: ProfilerCounterMetric[];
  gauges: ProfilerGaugeMetric[];
}

export function getPresetPatchForGpuQuality(
  preset: GpuQualityPreset
): Partial<CapyGameSettings> {
  if (preset === 'performance') {
    return {
      gpuQualityPreset: 'performance',
      gpuPostProcessing: false,
      gpuShadowQuality: 'off',
      gpuTextureFilter: 'bilinear',
      gpuAnisotropy: 1,
      gpuAntiAliasing: 'none',
      gpuResolutionScale: 0.7,
      gpuBloomEnabled: false,
      gpuSsaoEnabled: false,
      gpuSharpenAmount: 0,
      drawDistance: 135,
      autoCapyLod: false,
      manualCapyLodTier: 0,
    };
  }
  if (preset === 'balanced') {
    return {
      gpuQualityPreset: 'balanced',
      gpuPostProcessing: true,
      gpuShadowQuality: 'pcf',
      gpuTextureFilter: 'trilinear_aniso',
      gpuAnisotropy: 8,
      gpuAntiAliasing: 'msaa_fxaa',
      gpuResolutionScale: 1.0,
      gpuBloomEnabled: true,
      gpuBloomStrength: 0.12,
      gpuSsaoEnabled: false,
      gpuSharpenAmount: 0.16,
      drawDistance: 280,
      autoCapyLod: true,
    };
  }
  if (preset === 'ultra') {
    return {
      gpuQualityPreset: 'ultra',
      gpuPostProcessing: true,
      gpuShadowQuality: 'pcf_soft',
      gpuTextureFilter: 'trilinear_aniso',
      gpuAnisotropy: 16,
      gpuAntiAliasing: 'msaa_fxaa',
      gpuResolutionScale: 1.0,
      gpuBloomEnabled: true,
      gpuBloomStrength: 0.20,
      gpuSsaoEnabled: true,
      gpuSharpenAmount: 0.32,
      drawDistance: 1350,
      autoCapyLod: true,
    };
  }
  return {
    gpuQualityPreset: 'high',
    gpuPostProcessing: true,
    gpuShadowQuality: 'pcf_soft',
    gpuTextureFilter: 'trilinear_aniso',
    gpuAnisotropy: 8,
    gpuAntiAliasing: 'msaa_fxaa',
    gpuResolutionScale: 1.0,
    gpuBloomEnabled: true,
    gpuBloomStrength: 0.15,
    gpuSsaoEnabled: true,
    gpuSharpenAmount: 0.26,
    drawDistance: 650,
    autoCapyLod: true,
  };
}


