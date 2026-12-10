import * as THREE from 'three';
import { GpuQualityPreset } from '../../types';
import type { GpuPipelineConfig, GpuShadowThrottleMode, PerformanceLogEntry } from './GpuEngineTypes';
import type { CapyLodTier } from '../../types';

export interface SnappedShadowRigPose {
  targetX: number;
  targetY: number;
  targetZ: number;
  lightX: number;
  lightY: number;
  lightZ: number;
  texelSizeWorld: number;
}

const _snappedRigResult: SnappedShadowRigPose = {
  targetX: 0,
  targetY: 0,
  targetZ: 0,
  lightX: 0,
  lightY: 85,
  lightZ: 0,
  texelSizeWorld: 0.05,
};

export type AnyGpuPreset = GpuQualityPreset | 'performance' | 'low';

export const MIN_GPU_PROMOTION_LEVEL = -3;
export const MAX_GPU_MITIGATION_LEVEL = 6;

export interface AdaptiveGpuMitigationResult {
  level: number;
  postProcessingEnabled: boolean;
  ssaoEnabled: boolean;
  bloomEnabled: boolean;
  bloomStrength?: number;
  shadowQuality: GpuPipelineConfig['shadowQuality'];
  shadowThrottleMode?: GpuShadowThrottleMode;
  antiAliasing: GpuPipelineConfig['antiAliasing'];
  resolutionScale: number;
  maxCapyLodTier: CapyLodTier;
  disabledFeatures: string[];
  promotedFeatures?: string[];
}

/**
 * Computes progressive GPU feature reductions (`level > 0`, `1..6`) or Smart Auto-Opt headroom
 * visual promotions (`level < 0`, `-1..-3` when `allowHeadroomPromotion === true`) relative to
 * the user's base `GpuPipelineConfig` without mutating saved user preferences.
 */
export function computeAdaptiveGpuMitigation(
  baseConfig: GpuPipelineConfig,
  baseAutoLod: boolean,
  baseLodTier: CapyLodTier,
  level: number,
  out?: AdaptiveGpuMitigationResult,
  allowHeadroomPromotion: boolean = false,
  allowShadowPromotion: boolean = false
): AdaptiveGpuMitigationResult {
  const minLevel = allowHeadroomPromotion
    ? allowShadowPromotion
      ? MIN_GPU_PROMOTION_LEVEL
      : -2
    : 0;
  const clampedLevel = Math.max(minLevel, Math.min(MAX_GPU_MITIGATION_LEVEL, Math.round(level)));
  const baseScale = Math.max(0.5, Math.min(1.5, baseConfig.resolutionScale ?? 1.0));
  const baseBloomStrength = Math.max(0, Math.min(2.0, baseConfig.bloomStrength ?? 0.15));

  let postProcessingEnabled = baseConfig.postProcessingEnabled;
  let ssaoEnabled = baseConfig.ssaoEnabled;
  let bloomEnabled = baseConfig.bloomEnabled;
  let bloomStrength = baseBloomStrength;
  let shadowQuality = baseConfig.shadowQuality;
  let shadowThrottleMode: GpuShadowThrottleMode = 'full';
  let antiAliasing = baseConfig.antiAliasing;
  let resolutionScale = baseScale;
  let maxCapyLodTier: CapyLodTier = baseAutoLod ? 3 : baseLodTier;

  // Smart Auto-Opt Headroom Promotion (-1..-3): zero shader recompile on -1 & -2, once-per-session
  // desktop hardware shadow promotion on -3; strictly gated on allowHeadroomPromotion.
  if (clampedLevel <= -1) {
    const scaleCap = Math.max(baseScale, 1.0);
    if (baseScale < 0.84) {
      resolutionScale = Math.min(scaleCap, clampedLevel <= -2 ? 1.0 : 0.85);
    } else if (baseScale < 0.99) {
      resolutionScale = scaleCap;
    }
  }
  if (clampedLevel <= -2) {
    resolutionScale = Math.max(resolutionScale, Math.min(Math.max(baseScale, 1.0), 1.0));
    if (antiAliasing === 'none') {
      antiAliasing = 'fxaa';
    }
    postProcessingEnabled = true;
    bloomEnabled = true;
    bloomStrength = Math.max(baseBloomStrength, 0.22);
  }
  if (clampedLevel <= -3 && allowShadowPromotion) {
    if (shadowQuality === 'off') {
      shadowQuality = 'pcf';
    }
  }

  // Adaptive Degradation Tiers (1..6)
  if (clampedLevel >= 1 && baseAutoLod) {
    maxCapyLodTier = clampedLevel >= 5 ? 0 : clampedLevel >= 3 ? 1 : 2;
  }
  if (clampedLevel >= 2 && ssaoEnabled) {
    ssaoEnabled = false;
  }
  if (clampedLevel >= 3) {
    resolutionScale = Math.min(resolutionScale, 0.8);
  }
  if (clampedLevel >= 4 && bloomEnabled) {
    bloomEnabled = false;
  }
  if (clampedLevel >= 5) {
    resolutionScale = Math.min(resolutionScale, 0.7);
    // Keep shadowQuality (shadowMap.type & USE_SHADOWMAP define) unchanged during adaptive
    // mitigation so escalating to Tier 5/6 never triggers a cascading full-scene shader recompile.
    if (shadowQuality !== 'off') {
      shadowThrottleMode = 'half_res';
    }
    if (antiAliasing === 'msaa_fxaa') {
      antiAliasing = 'fxaa';
    } else if (antiAliasing === 'fxaa') {
      antiAliasing = 'none';
    }
  }
  if (clampedLevel >= 6) {
    resolutionScale = Math.min(resolutionScale, 0.65);
    if (shadowQuality !== 'off') {
      shadowThrottleMode = 'paused';
    }
    postProcessingEnabled = false;
    bloomEnabled = false;
    ssaoEnabled = false;
    antiAliasing = 'none';
  }

  const features: string[] = out ? out.disabledFeatures : [];
  features.length = 0;
  const promoted: string[] = out && out.promotedFeatures ? out.promotedFeatures : [];
  promoted.length = 0;

  if (clampedLevel > 0) {
    if (baseAutoLod && maxCapyLodTier < 3) {
      features.push(`LOD<=T${maxCapyLodTier}`);
    }
    if (baseConfig.ssaoEnabled && !ssaoEnabled) features.push('SSAO OFF');
    if (baseConfig.bloomEnabled && !bloomEnabled) features.push('Bloom OFF');
    if (resolutionScale < baseScale - 0.01) {
      features.push(`Scale ${resolutionScale.toFixed(2)}x`);
    }
    if (shadowThrottleMode === 'half_res') {
      features.push('Shadows Half-Res');
    } else if (shadowThrottleMode === 'paused') {
      features.push('Shadows Paused');
    }
    if (antiAliasing !== baseConfig.antiAliasing) {
      features.push(antiAliasing === 'none' ? 'AA OFF' : `AA ${antiAliasing.toUpperCase()}`);
    }
    if (baseConfig.postProcessingEnabled && !postProcessingEnabled) {
      features.push('Direct Pass');
    }
  } else if (clampedLevel < 0) {
    if (resolutionScale > baseScale + 0.01) {
      promoted.push(`${resolutionScale.toFixed(2)}x`);
    }
    if (antiAliasing !== baseConfig.antiAliasing) {
      promoted.push(antiAliasing.toUpperCase());
    }
    if (!baseConfig.bloomEnabled && bloomEnabled) {
      promoted.push('Bloom');
    }
    if (baseConfig.shadowQuality === 'off' && shadowQuality !== 'off') {
      promoted.push('Soft Shadows');
    }
  }

  if (out) {
    out.level = clampedLevel;
    out.postProcessingEnabled = postProcessingEnabled;
    out.ssaoEnabled = ssaoEnabled;
    out.bloomEnabled = bloomEnabled;
    out.bloomStrength = bloomStrength;
    out.shadowQuality = shadowQuality;
    out.shadowThrottleMode = shadowThrottleMode;
    out.antiAliasing = antiAliasing;
    out.resolutionScale = resolutionScale;
    out.maxCapyLodTier = maxCapyLodTier;
    out.disabledFeatures = features;
    out.promotedFeatures = promoted;
    return out;
  }

  return {
    level: clampedLevel,
    postProcessingEnabled,
    ssaoEnabled,
    bloomEnabled,
    bloomStrength,
    shadowQuality,
    shadowThrottleMode,
    antiAliasing,
    resolutionScale,
    maxCapyLodTier,
    disabledFeatures: features,
    promotedFeatures: promoted,
  };
}

function mitigationSignature(m: AdaptiveGpuMitigationResult): string {
  return `${m.postProcessingEnabled}|${m.ssaoEnabled}|${m.bloomEnabled}|${m.shadowQuality}|${m.shadowThrottleMode ?? 'full'}|${m.antiAliasing}|${m.resolutionScale.toFixed(2)}|${m.maxCapyLodTier}`;
}

/**
 * Advances toward lighter GPU workload (increasing level, e.g. -3 -> -2 -> -1 -> 0 -> 1..6),
 * skipping no-op steps if the user already configured those features identically.
 */
export function findNextEffectiveMitigationLevel(
  currentLevel: number,
  baseConfig: GpuPipelineConfig,
  baseAutoLod: boolean,
  baseLodTier: CapyLodTier,
  allowHeadroomPromotion: boolean = false,
  allowShadowPromotion: boolean = false
): number {
  const curSig = mitigationSignature(
    computeAdaptiveGpuMitigation(
      baseConfig,
      baseAutoLod,
      baseLodTier,
      currentLevel,
      undefined,
      allowHeadroomPromotion,
      allowShadowPromotion
    )
  );
  const zeroSig =
    currentLevel < 0
      ? mitigationSignature(
          computeAdaptiveGpuMitigation(baseConfig, baseAutoLod, baseLodTier, 0)
        )
      : '';
  for (let lvl = currentLevel + 1; lvl <= MAX_GPU_MITIGATION_LEVEL; lvl++) {
    const next = computeAdaptiveGpuMitigation(
      baseConfig,
      baseAutoLod,
      baseLodTier,
      lvl,
      undefined,
      allowHeadroomPromotion,
      allowShadowPromotion
    );
    const nextSig = mitigationSignature(next);
    if (nextSig !== curSig) {
      // Never land on a negative promotion tier that is visually identical to base level 0
      if (lvl < 0 && nextSig === zeroSig) {
        return 0;
      }
      return lvl;
    }
  }
  return currentLevel;
}

/**
 * Steps back to the previous effective mitigation level (towards 0) when sustained FPS headroom returns.
 */
export function findPrevEffectiveMitigationLevel(
  currentLevel: number,
  baseConfig: GpuPipelineConfig,
  baseAutoLod: boolean,
  baseLodTier: CapyLodTier
): number {
  const curSig = mitigationSignature(
    computeAdaptiveGpuMitigation(baseConfig, baseAutoLod, baseLodTier, currentLevel)
  );
  for (let lvl = currentLevel - 1; lvl >= 0; lvl--) {
    const prevSig = mitigationSignature(
      computeAdaptiveGpuMitigation(baseConfig, baseAutoLod, baseLodTier, lvl)
    );
    if (prevSig !== curSig) {
      let canonical = lvl;
      while (
        canonical > 0 &&
        mitigationSignature(
          computeAdaptiveGpuMitigation(baseConfig, baseAutoLod, baseLodTier, canonical - 1)
        ) === prevSig
      ) {
        canonical--;
      }
      return canonical;
    }
  }
  return 0;
}

/**
 * Steps deeper into negative Smart Auto-Opt headroom promotion (`0 -> -1 -> -2 -> -3`)
 * when sustained frame time stays well below budget, skipping no-op tiers.
 */
export function findNextEffectivePromotionLevel(
  currentLevel: number,
  baseConfig: GpuPipelineConfig,
  baseAutoLod: boolean,
  baseLodTier: CapyLodTier,
  allowShadowPromotion: boolean = false
): number {
  if (currentLevel > 0) return currentLevel;
  const minLevel = allowShadowPromotion ? MIN_GPU_PROMOTION_LEVEL : -2;
  const curSig = mitigationSignature(
    computeAdaptiveGpuMitigation(
      baseConfig,
      baseAutoLod,
      baseLodTier,
      currentLevel,
      undefined,
      true,
      allowShadowPromotion
    )
  );
  for (let lvl = currentLevel - 1; lvl >= minLevel; lvl--) {
    const next = computeAdaptiveGpuMitigation(
      baseConfig,
      baseAutoLod,
      baseLodTier,
      lvl,
      undefined,
      true,
      allowShadowPromotion
    );
    if (mitigationSignature(next) !== curSig) {
      return lvl;
    }
  }
  return currentLevel;
}

/**
 * Computes resolution scale factor for UnrealBloomPass relative to drawing buffer dimensions.
 * Bloom is an intrinsically low-frequency Gaussian convolution; rendering its 5-mip chain at
 * 0.5x-0.65x cuts bloom fragment fill-rate by 58%-75% while eliminating sub-pixel bloom sparkle aliasing.
 */
export function computeBloomRenderScale(
  preset: AnyGpuPreset,
  isSoftwareGl: boolean
): number {
  if (isSoftwareGl || preset === 'low' || preset === 'performance') return 0.5;
  if (preset === 'ultra') return 0.65;
  return 0.5;
}

/**
 * Computes optimal WebGL2 devicePixelRatio cap scaled by user `resolutionScale` (`0.5`..`1.5`)
 * to sustain smooth FPS on 2x-3x HiDPI & mobile displays (capped to 1.5x by default).
 */
export function computeEffectivePixelRatio(
  devicePixelRatio: number,
  preset: AnyGpuPreset,
  postProcessingEnabled: boolean,
  isSoftwareGl: boolean,
  resolutionScale: number = 1.0,
  _isMobile: boolean = false
): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const safeScale = Number.isFinite(resolutionScale)
    ? Math.max(0.5, Math.min(1.5, resolutionScale))
    : 1.0;
  if (isSoftwareGl) {
    return Math.max(0.5, Math.min(1.0, safeScale));
  }
  let baseCap = 1.5;
  if (preset === 'low' || preset === 'performance') {
    baseCap = 1.0;
  } else if (preset === 'balanced') {
    baseCap = postProcessingEnabled ? 1.35 : 1.5;
  } else if (preset === 'high' || preset === 'ultra') {
    baseCap = 1.5;
  }
  const scaled = Math.min(safeDpr, baseCap) * safeScale;
  return Math.max(0.5, Math.min(2.25, Math.round(scaled * 100) / 100));
}

/**
 * Restores hardware Z-buffer writes (`depthWrite = origDepthWrite`) whenever `uCapyOccBlend <= 0.02`
 * so non-blocking trees/structures retain crisp Z-sorted foliage, and disables `depthWrite` while
 * an active player-blocking occluder clears >= 95% of the screen.
 */
export function shouldEnableOccluderDepthWrite(
  occBlend: number,
  origDepthWrite: boolean = true
): boolean {
  if (!origDepthWrite) return false;
  return occBlend <= 0.02;
}

/**
 * Tests whether a bounding sphere `(sx, sy, sz, radius)` genuinely lies inside the 3D sightline
 * corridor strictly BETWEEN the camera `(camX, camY, camZ)` and a player anchor `(targetX, targetY, targetZ)`.
 *
 * Guarantees:
 * - Objects centered at or beyond the player (`proj >= segLen - playerClearance`) NEVER trigger fading,
 *   even if they have wide canopies extending above/offscreen as the player walks toward them.
 * - Objects off to the sides, top, or bottom starting to go offscreen (`perpDist > radius * 0.9`) NEVER trigger fading.
 */
export function doesSphereBlockPlayerSightline(
  sx: number,
  sy: number,
  sz: number,
  radius: number,
  camX: number,
  camY: number,
  camZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  playerClearance: number = 0.35
): boolean {
  const abX = targetX - camX;
  const abY = targetY - camY;
  const abZ = targetZ - camZ;
  const segLen = Math.hypot(abX, abY, abZ);
  if (segLen <= 0.45 || radius <= 0.05) return false;

  const invLen = 1 / segLen;
  const dirX = abX * invLen;
  const dirY = abY * invLen;
  const dirZ = abZ * invLen;

  const relX = sx - camX;
  const relY = sy - camY;
  const relZ = sz - camZ;

  const proj = relX * dirX + relY * dirY + relZ * dirZ;
  // Entirely behind camera near plane
  if (proj + radius <= 0.14) return false;
  // Centered at or beyond the player (e.g., walking toward a tree ahead of the Capybara!)
  if (proj >= segLen - playerClearance) return false;

  const clampedProj = Math.max(0, Math.min(segLen - playerClearance, proj));
  const dx = relX - dirX * clampedProj;
  const dy = relY - dirY * clampedProj;
  const dz = relZ - dirZ * clampedProj;
  const effectiveRadius = radius * 0.9;
  return dx * dx + dy * dy + dz * dz <= effectiveRadius * effectiveRadius;
}

/**
 * Pure CPU mirror of the standard 3rd-person object dither sightline shader (WebGL GLSL + WebGPU TSL):
 * - When an object is NOT blocking the sightline (`occBlend === 0`), returns `1.0` (100% solid).
 * - When an object blocks the camera-to-player sightline (`occBlend -> 1`), uniformly dithers the whole
 *   object to a balanced ghost silhouette (`0.25`) so the character behind it reads clearly while the
 *   tree/prop keeps its complete natural shape without circular holes or severed trunks.
 * - Fragments right in front of the camera lens (`fragViewDepth < 2.2m`) smoothly dissolve to `0.0`.
 */
export function evaluatePlayAreaCutoutSightlineAlpha(
  _sUvX: number,
  _sUvY: number,
  occBlend: number,
  _headUvX: number = 0.5,
  _headUvY: number = 0.5,
  _tailUvX: number = 0.5,
  _tailUvY: number = 0.44,
  _innerRadiusNorm: number = 0.28,
  viewportW: number = 1280,
  viewportH: number = 720,
  fragViewDepth?: number
): number {
  if (occBlend <= 0.001 || viewportW < 10 || viewportH < 10) return 1.0;

  let lensAlpha = 1.0;
  if (fragViewDepth !== undefined && fragViewDepth > 0) {
    const lensFrac = Math.max(0.0, Math.min(1.0, (fragViewDepth - 0.55) / 1.65));
    lensAlpha = lensFrac * lensFrac * (3.0 - 2.0 * lensFrac);
  }

  const targetOccVisibility = 0.25 * lensAlpha;
  const finalAlpha = 1.0 + (targetOccVisibility - 1.0) * occBlend;
  return Math.max(0.0, Math.min(1.0, finalAlpha));
}

/**
 * Legacy helper alias forwarding to `evaluatePlayAreaCutoutSightlineAlpha`.
 */
export function evaluateWholeScreenSightlineClearAlpha(
  sUvX: number,
  sUvY: number,
  occBlend: number,
  viewportW: number = 1280,
  viewportH: number = 720
): number {
  return evaluatePlayAreaCutoutSightlineAlpha(
    sUvX,
    sUvY,
    occBlend,
    0.5,
    0.5,
    0.5,
    0.44,
    0.28,
    viewportW,
    viewportH
  );
}

/**
 * Computes frame-skipping stride (1 = 60 Hz, 2 = 30 Hz, 4 = 15 Hz) for non-active background
 * minigame districts based on squared horizontal distance to the closest viewer (Hero or Camera).
 */
export function computeDistrictTickStride(minViewerDistSq: number): 1 | 2 | 4 {
  if (minViewerDistSq <= 85 * 85) return 1;
  if (minViewerDistSq <= 135 * 135) return 2;
  return 4;
}

export interface EffectiveCameraFarResult {
  cameraFar: number;
  skyScale: number;
  showMountains: boolean;
}

const _effectiveCameraFarResult: EffectiveCameraFarResult = {
  cameraFar: 1350,
  skyScale: 1.0,
  showMountains: true,
};

/**
 * Pure zero-allocation distance check determining whether a background minigame district
 * lies within the active `drawDistanceMeters` frustum budget.
 */
export function shouldRenderDistrict(
  districtX: number,
  districtZ: number,
  districtRadius: number,
  camX: number,
  camZ: number,
  drawDistanceMeters: number,
  isActiveDistrict: boolean
): boolean {
  if (isActiveDistrict) return true;
  const maxReach = Math.max(40, drawDistanceMeters) + Math.max(0, districtRadius);
  const dx = camX - districtX;
  const dz = camZ - districtZ;
  return dx * dx + dz * dz <= maxReach * maxReach;
}

/**
 * Computes optimal `camera.far`, proportional sky dome scale (keeping the sky sphere inside
 * `camera.far` around the camera so reduced draw distance never clips the sky to black),
 * and whether distant alpine mountains (`innerR = 175m`) should render.
 */
export function computeEffectiveCameraFar(
  drawDistanceMeters: number,
  qualityPreset: AnyGpuPreset,
  isSurfaceVisible: boolean,
  logScaleMeters: number
): EffectiveCameraFarResult {
  if (!isSurfaceVisible && logScaleMeters > 3.1) {
    _effectiveCameraFarResult.cameraFar =
      qualityPreset === 'performance' || qualityPreset === 'low' ? 1400 : 3500;
    _effectiveCameraFarResult.skyScale = 1.0;
    _effectiveCameraFarResult.showMountains = false;
    return _effectiveCameraFarResult;
  }

  const safeDraw = Number.isFinite(drawDistanceMeters)
    ? Math.max(90, Math.min(1350, drawDistanceMeters))
    : 650;
  const effectiveFar = Math.max(115, safeDraw);
  _effectiveCameraFarResult.cameraFar = effectiveFar;
  _effectiveCameraFarResult.skyScale = Math.min(1.0, (effectiveFar * 0.88) / 720);
  _effectiveCameraFarResult.showMountains = safeDraw >= 185;
  return _effectiveCameraFarResult;
}

/**
 * Computes texel-snapped directional shadow target & light coordinates directly from a normalized
 * world sun direction vector so walking across distant districts ((-75,-75) .. (+75,+75)) never
 * warps shadow azimuth or triggers sub-texel shadow swimming.
 * Reuses a module-scoped result struct for zero per-frame heap allocations.
 */
export function computeTexelSnappedShadowOrigin(
  focusX: number,
  focusZ: number,
  sunDirX: number,
  sunDirY: number,
  sunDirZ: number,
  frustumHalfExtent: number,
  shadowMapSize: number,
  lightDistance: number = 96
): SnappedShadowShadowPoseAlias {
  const safeMapSize = Math.max(256, shadowMapSize);
  const texelSizeWorld = (frustumHalfExtent * 2) / safeMapSize;
  const snappedX = Math.round(focusX / texelSizeWorld) * texelSizeWorld;
  const snappedZ = Math.round(focusZ / texelSizeWorld) * texelSizeWorld;

  const len = Math.hypot(sunDirX, sunDirY, sunDirZ) || 1;
  const nx = sunDirX / len;
  const ny = Math.max(0.12, sunDirY / len);
  const nz = sunDirZ / len;
  const reNorm = Math.hypot(nx, ny, nz) || 1;

  _snappedRigResult.targetX = snappedX;
  _snappedRigResult.targetY = 0;
  _snappedRigResult.targetZ = snappedZ;
  _snappedRigResult.lightX = snappedX + (nx / reNorm) * lightDistance;
  _snappedRigResult.lightY = (ny / reNorm) * lightDistance;
  _snappedRigResult.lightZ = snappedZ + (nz / reNorm) * lightDistance;
  _snappedRigResult.texelSizeWorld = texelSizeWorld;
  return _snappedRigResult;
}

type SnappedShadowShadowPoseAlias = SnappedShadowRigPose;

/**
 * Quantizes directional shadow frustum half-extent in smooth stepped tiers (6..220 m)
 * so close-up zoom tightens shadow texel density up to 15x while avoiding per-frame
 * projection matrix churn from micro camera bobbing.
 */
export function quantizeShadowFrustumHalfExtent(rawHalfExtent: number): number {
  if (!Number.isFinite(rawHalfExtent)) return 88;
  const clamped = Math.max(6, Math.min(220, rawHalfExtent));
  if (clamped <= 16) {
    return Math.max(6, Math.round(clamped / 2) * 2);
  }
  if (clamped <= 48) {
    return Math.round(clamped / 4) * 4;
  }
  return Math.min(220, Math.round(clamped / 8) * 8);
}

/**
 * Computes a zoom-adaptive directional shadow frustum half-extent from camera distance.
 * Tightens down to 6 m when zoomed closely onto the Capybara (sub-centimeter shadow texels)
 * and expands smoothly up to 220 m at high aerial/factory overview altitudes.
 */
export function computeZoomAdaptiveShadowHalfExtent(
  camDistMeters: number,
  isSteepOblique: boolean = false
): number {
  const safeDist = Number.isFinite(camDistMeters) ? Math.max(0.25, camDistMeters) : 40;
  const mult = isSteepOblique ? 1.55 : 2.15;
  return quantizeShadowFrustumHalfExtent(safeDist * mult);
}

// ============================================================================
// SOLAR SYSTEM PLANET DESTINATION LOCK (ZOOM INTO CAPY-EARTH, NOT SUN CENTER)
// ============================================================================
export interface SolarPlanetFocusResult {
  focusBlend: number;
  eclipticOffsetX: number;
  eclipticOffsetY: number;
  eclipticOffsetZ: number;
  sunDirX: number;
  sunDirY: number;
  sunDirZ: number;
}

const _solarFocusResult: SolarPlanetFocusResult = {
  focusBlend: 0,
  eclipticOffsetX: 0,
  eclipticOffsetY: 0,
  eclipticOffsetZ: 0,
  sunDirX: 0.58,
  sunDirY: 0.48,
  sunDirZ: 0.65,
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the solar-system focal frame offset so zooming inward from Oort/Solar overview
 * (logVal ~ 13.8) down to Planetary/Atmosphere scale (logVal <= 10.6 -> 7.11 -> 4.9)
 * locks seamlessly onto the habitable planet (Capy-Earth) instead of diving into the Sun at (0,0,0),
 * and outputs the true planet-to-Sun lighting direction rotated by ecliptic inclination.
 */
export function computeSolarPlanetFocusOffset(
  logScaleMeters: number,
  planetOrbitRadius: number,
  planetOrbitTheta: number,
  eclipticTiltX: number = 0.34
): SolarPlanetFocusResult {
  // 0 at outer interstellar/Oort (>= 16.2), ramping smoothly to ~0.98+ onto CapyWorld Planet across Stellar Systems (12.5 -> 12.2)
  const focusBlend = smoothstepRange(16.2, 12.2, logScaleMeters);
  const px = Math.cos(planetOrbitTheta) * planetOrbitRadius;
  const pz = -Math.sin(planetOrbitTheta) * planetOrbitRadius;

  _solarFocusResult.focusBlend = focusBlend;
  _solarFocusResult.eclipticOffsetX = -px * focusBlend || 0;
  _solarFocusResult.eclipticOffsetY = 0;
  _solarFocusResult.eclipticOffsetZ = -pz * focusBlend || 0;

  // Direction from planet toward central Sun (0,0,0) in ecliptic-plane coordinates, tilted into world space
  const invR = planetOrbitRadius > 1e-6 ? 1 / planetOrbitRadius : 0;
  const lx = -px * invR;
  const lz = -pz * invR;
  const cosT = Math.cos(eclipticTiltX);
  const sinT = Math.sin(eclipticTiltX);
  const wx = lx;
  const wy = -lz * sinT;
  const wz = lz * cosT;
  const len = Math.hypot(wx, wy, wz) || 1;
  if (focusBlend > 0.05) {
    _solarFocusResult.sunDirX = wx / len;
    _solarFocusResult.sunDirY = wy / len;
    _solarFocusResult.sunDirZ = wz / len;
  } else {
    _solarFocusResult.sunDirX = 0.58;
    _solarFocusResult.sunDirY = 0.48;
    _solarFocusResult.sunDirZ = 0.65;
  }
  return _solarFocusResult;
}

// ============================================================================
// SPIRAL GALAXY SPIRAL ARM (ORION-CAPY SPUR) FOCUS REROUTING
// ============================================================================
export interface SpiralGalaxyFocusResult {
  galaxyFocusBlend: number;
  armOffsetX: number;
  armOffsetY: number;
  armOffsetZ: number;
}

const _spiralGalaxyFocusResult: SpiralGalaxyFocusResult = {
  galaxyFocusBlend: 0,
  armOffsetX: 0,
  armOffsetY: 0,
  armOffsetZ: 0,
};

export const GALAXY_DISC_RADIUS_UNITS = 21.0;
// Milky Way Solar System / Earth sits ~26,000 ly out of ~52,850 ly radius (~0.495 * R_gal = 10.4 units)
// along the inner Orion-Cygnus Spur between the Sagittarius and Perseus spiral arms.
export const HOME_GALAXY_ARM_RADIUS = 10.4;
export const HOME_GALAXY_ARM_THETA = 1.22;

/**
 * Computes spiral-galaxy focal frame offset so zooming from grand galaxy overview (logVal >= 20.95)
 * into Spiral Arms (logVal = 19.40) and down through Nebulas navigates smoothly off-center into
 * Earth's Orion-Cygnus Spur inside the Milky Way spiral arms rather than diving into Sagittarius A*.
 */
export function computeSpiralGalaxyFocusOffset(
  logScaleMeters: number,
  armRadius: number = HOME_GALAXY_ARM_RADIUS,
  armTheta: number = HOME_GALAXY_ARM_THETA
): SpiralGalaxyFocusResult {
  // Aim early into CapySol's Orion-Cygnus Spur starting from Cluster/outer Galaxy approach (24.0 -> 21.2)
  // so by Galaxy (21.0) we are 100% aimed at CapySol rather than dead-center into the galactic core.
  const blend = smoothstepRange(24.0, 21.2, logScaleMeters);
  const armX = Math.cos(armTheta) * armRadius;
  const armZ = -Math.sin(armTheta) * armRadius;

  _spiralGalaxyFocusResult.galaxyFocusBlend = blend;
  _spiralGalaxyFocusResult.armOffsetX = -armX * blend || 0;
  _spiralGalaxyFocusResult.armOffsetY = 0;
  _spiralGalaxyFocusResult.armOffsetZ = -armZ * blend || 0;
  return _spiralGalaxyFocusResult;
}

// ============================================================================
// PLANET SURFACE LANDMASS (CAPYBARA SANCTUARY ARCHIPELAGO) FOCUS REROUTING
// ============================================================================
export interface PlanetSurfaceFocusResult {
  surfaceFocusBlend: number;
  planetOffsetX: number;
  planetOffsetY: number;
  planetOffsetZ: number;
  surfaceTargetX: number;
  surfaceTargetY: number;
  surfaceTargetZ: number;
}

const _planetSurfaceFocusResult: PlanetSurfaceFocusResult = {
  surfaceFocusBlend: 0,
  planetOffsetX: 0,
  planetOffsetY: 0,
  planetOffsetZ: 0,
  surfaceTargetX: 0,
  surfaceTargetY: 0,
  surfaceTargetZ: 0,
};

export const SANCTUARY_SURFACE_LAT_DEG = 22.5;
export const SANCTUARY_SURFACE_LON_DEG = 42.0;
export const FOREST_FAR_HEMISPHERE_LAT_DEG = 22.5;
export const FOREST_FAR_HEMISPHERE_LON_DEG = SANCTUARY_SURFACE_LON_DEG - 180.0;

/**
 * Computes the planet-globe focal offset so zooming into Capy-Earth (logVal 7.3 down to 4.9)
 * picks a designated point on the sunny surface landmass (Capybara Sanctuary Archipelago at 22.5°N, 42.0°E)
 * rather than diving into the center of the planet sphere (0,0,0).
 */
export function computePlanetSurfaceLandmassFocusOffset(
  logScaleMeters: number,
  planetRadius: number = 8.5,
  latDeg: number = SANCTUARY_SURFACE_LAT_DEG,
  lonDeg: number = SANCTUARY_SURFACE_LON_DEG
): PlanetSurfaceFocusResult {
  const latRad = latDeg * (Math.PI / 180);
  const lonRad = lonDeg * (Math.PI / 180);
  const nx = Math.cos(latRad) * Math.sin(lonRad);
  const ny = Math.sin(latRad);
  const nz = Math.cos(latRad) * Math.cos(lonRad);

  const surfaceX = nx * planetRadius;
  const surfaceY = ny * planetRadius;
  const surfaceZ = nz * planetRadius;

  // Blends smoothly from 0.0 at full globe overview (log >= 7.30) to 1.0 approaching atmosphere (log <= 4.90)
  const blend = smoothstepRange(7.30, 4.90, logScaleMeters);

  _planetSurfaceFocusResult.surfaceFocusBlend = blend;
  _planetSurfaceFocusResult.planetOffsetX = -surfaceX * blend || 0;
  _planetSurfaceFocusResult.planetOffsetY = -surfaceY * blend || 0;
  _planetSurfaceFocusResult.planetOffsetZ = -surfaceZ * blend || 0;
  _planetSurfaceFocusResult.surfaceTargetX = surfaceX;
  _planetSurfaceFocusResult.surfaceTargetY = surfaceY;
  _planetSurfaceFocusResult.surfaceTargetZ = surfaceZ;

  return _planetSurfaceFocusResult;
}

// ============================================================================
// TRUE 1:1 SPACESHIP PHYSICAL SCALE & SMOOTH WORLD-SPACE TOUCHDOWN CONVERGENCE
// ============================================================================
export interface VesselOneToOneTransform {
  worldX: number;
  worldY: number;
  worldZ: number;
  uniformScale: number;
  worldSpaceBlend: number;
}

const _vesselTransformResult: VesselOneToOneTransform = {
  worldX: 0,
  worldY: 0,
  worldZ: 0,
  uniformScale: 0.54,
  worldSpaceBlend: 0,
};

/**
 * Calibrated true 1:1 physical meter scale of ChronoVesselRig matching Hero Capybara:
 * Base saucer diameter is 0.94m (cockpit opening 0.44m, seated pilot head radius 0.102m);
 * at constant `3.85` uniformScale, the seated pilot matches Hero Capybara's 0.41m head radius 1:1,
 * the cockpit opening is 1.69m wide so the Capybara comfortably fits inside, and the 3.62m saucer
 * fits cleanly inside the 5.3m SanctuaryChronoPad without ever changing size across scales.
 */
export const CHRONO_VESSEL_ONE_TO_ONE_SCALE = 3.85;
export const CHRONO_VESSEL_HUD_SCALE = CHRONO_VESSEL_ONE_TO_ONE_SCALE;

export function computeVesselOneToOneTransform(
  logScaleMeters: number,
  vesselMode: 'chase_pod' | 'telescope_first_person' | 'landed',
  camX: number,
  camY: number,
  camZ: number,
  camForwardX: number,
  camForwardY: number,
  camForwardZ: number,
  camUpX: number,
  camUpY: number,
  camUpZ: number,
  heroX: number,
  heroY: number,
  heroZ: number
): VesselOneToOneTransform {
  // Position the true 1:1 scale craft at matching perspective distance in space so it NEVER changes physical size
  const hudDist = vesselMode === 'telescope_first_person' ? 10.8 : 22.0;
  const hudDrop = vesselMode === 'telescope_first_person' ? -5.1 : -7.2;
  const hudX = camX + camForwardX * hudDist + camUpX * hudDrop;
  const hudY = camY + camForwardY * hudDist + camUpY * hudDrop;
  const hudZ = camZ + camForwardZ * hudDist + camUpZ * hudDrop;

  // Outside atmosphere/forest descent (logVal >= 2.95) or 1st-person telescope: remain foreground chase distance
  const worldBlend =
    vesselMode === 'telescope_first_person'
      ? 0
      : smoothstepRange(2.95, 1.05, logScaleMeters);

  // Target true 1:1 world hover above landing pad / beside Hero Capybara
  const targetWorldX = heroX + 1.85;
  const targetWorldY = heroY + 0.96;
  const targetWorldZ = heroZ - 0.55;

  _vesselTransformResult.worldSpaceBlend = worldBlend;
  _vesselTransformResult.worldX = hudX + (targetWorldX - hudX) * worldBlend;
  _vesselTransformResult.worldY = hudY + (targetWorldY - hudY) * worldBlend;
  _vesselTransformResult.worldZ = hudZ + (targetWorldZ - hudZ) * worldBlend;
  _vesselTransformResult.uniformScale = CHRONO_VESSEL_ONE_TO_ONE_SCALE;

  return _vesselTransformResult;
}

// ============================================================================
// AAA DAY / NIGHT DUAL SUN+MOON DIRECTIONAL SHADOWS & 5:1 CONTRAST RIG
// ============================================================================
export interface DayNightAtmosphereRig {
  timeOfDayHours: number;
  dayPhaseLabel: string;
  sunElev: number;
  dayFactor: number;
  duskFactor: number;
  nightFactor: number;
  sunDirX: number;
  sunDirY: number;
  sunDirZ: number;
  moonDirX: number;
  moonDirY: number;
  moonDirZ: number;
  activeShadowCaster: 'sun' | 'moon';
  shadowIntensity: number;
  sunIntensity: number;
  moonIntensity: number;
  hemiIntensity: number;
  ambientIntensity: number;
  iblEnvIntensity: number;
  lanternBoost: number;
  exposure: number;
}

const _dayNightRigResult: DayNightAtmosphereRig = {
  timeOfDayHours: 9.5,
  dayPhaseLabel: 'Daylight',
  sunElev: 0.78,
  dayFactor: 1,
  duskFactor: 0,
  nightFactor: 0,
  sunDirX: 0.44,
  sunDirY: 0.82,
  sunDirZ: 0.37,
  moonDirX: -0.44,
  moonDirY: 0.45,
  moonDirZ: -0.37,
  activeShadowCaster: 'sun',
  shadowIntensity: 1,
  sunIntensity: 2.85,
  moonIntensity: 0,
  hemiIntensity: 0.52,
  ambientIntensity: 0.1,
  iblEnvIntensity: 1.15,
  lanternBoost: 0.1,
  exposure: 1.02,
};

/**
 * Canonical Factorio Capys World day/night cycle (https://wiki.factorio.com/Time & base/prototypes/planet/planet.lua):
 * - Total cycle: 7 minutes (420 seconds = 25,200 ticks at 60 UPS)
 * - Full Day (50% = 210s = 3m 30s): 06:00..18:00 (12.0h)
 * - Dusk     (20% =  84s = 1m 24s): 18:00..22:48 ( 4.8h)
 * - Night    (10% =  42s = 0m 42s): 22:48..01:12 ( 2.4h)
 * - Dawn     (20% =  84s = 1m 24s): 01:12..06:00 ( 4.8h)
 */
export const FACTORIO_DAY_CYCLE_SECONDS = 420;
export const FACTORIO_DAY_HOURS_PER_SEC = 24 / FACTORIO_DAY_CYCLE_SECONDS;
export const FACTORIO_DAWN_START_HOUR = 1.2; // 01:12 (daytime 0.55)
export const FACTORIO_DAY_START_HOUR = 6.0;  // 06:00 (daytime 0.75)
export const FACTORIO_DUSK_START_HOUR = 18.0; // 18:00 (daytime 0.25)
export const FACTORIO_NIGHT_START_HOUR = 22.8; // 22:48 (daytime 0.45)

export function getFactorioDayPhaseLabel(timeOfDayHours: number): string {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  if (h >= FACTORIO_DAWN_START_HOUR && h < FACTORIO_DAY_START_HOUR) return 'Golden Dawn';
  if (h >= FACTORIO_DAY_START_HOUR && h < FACTORIO_DUSK_START_HOUR) return 'Daylight';
  if (h >= FACTORIO_DUSK_START_HOUR && h < FACTORIO_NIGHT_START_HOUR) return 'Crimson Dusk';
  return 'Starlight Night';
}

/**
 * Exact Factorio 2.1.26 solar panel output multiplier [0..1] across the 7-minute (420s) Capys World cycle:
 * - Full Day (06:00..18:00): 1.0 (100% output)
 * - Dusk     (18:00..22:48): linear ramp 1.0 -> 0.0
 * - Night    (22:48..01:12): 0.0 (0% output)
 * - Dawn     (01:12..06:00): linear ramp 0.0 -> 1.0
 */
export function computeFactorioSolarOutput01(timeOfDayHours: number): number {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  if (h >= FACTORIO_DAY_START_HOUR && h < FACTORIO_DUSK_START_HOUR) {
    return 1.0;
  }
  if (h >= FACTORIO_DUSK_START_HOUR && h < FACTORIO_NIGHT_START_HOUR) {
    return 1.0 - (h - FACTORIO_DUSK_START_HOUR) / (FACTORIO_NIGHT_START_HOUR - FACTORIO_DUSK_START_HOUR);
  }
  if (h >= FACTORIO_DAWN_START_HOUR && h < FACTORIO_DAY_START_HOUR) {
    return (h - FACTORIO_DAWN_START_HOUR) / (FACTORIO_DAY_START_HOUR - FACTORIO_DAWN_START_HOUR);
  }
  return 0.0;
}

export function computeDayNightAtmosphereRig(
  timeOfDayHours: number,
  cloudCover: number,
  exposureScale: number = 1.0,
  lightningFlash: number = 0
): DayNightAtmosphereRig {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  const dayPhaseLabel = getFactorioDayPhaseLabel(h);

  // Exact Factorio Capys World daylight & dusk curves across 50% Day / 20% Dusk / 10% Night / 20% Dawn
  let dayFactor: number;
  let duskFactor = 0;
  let sunElev: number;
  let sunAzimuth: number;

  if (h >= FACTORIO_DAY_START_HOUR && h < FACTORIO_DUSK_START_HOUR) {
    // Full Day (06:00..18:00, 50% of 7m cycle = 210s)
    const dayT = (h - FACTORIO_DAY_START_HOUR) / (FACTORIO_DUSK_START_HOUR - FACTORIO_DAY_START_HOUR);
    dayFactor = 1.0;
    sunElev = 0.22 + 0.78 * Math.sin(dayT * Math.PI);
    sunAzimuth = Math.cos(dayT * Math.PI);
  } else if (h >= FACTORIO_DUSK_START_HOUR && h < FACTORIO_NIGHT_START_HOUR) {
    // Dusk (18:00..22:48, 20% of 7m cycle = 84s)
    const duskT = (h - FACTORIO_DUSK_START_HOUR) / (FACTORIO_NIGHT_START_HOUR - FACTORIO_DUSK_START_HOUR);
    dayFactor = 1.0 - duskT;
    duskFactor = Math.sin(duskT * Math.PI);
    sunElev = 0.22 - 0.44 * duskT;
    sunAzimuth = -1.0;
  } else if (h >= FACTORIO_DAWN_START_HOUR && h < FACTORIO_DAY_START_HOUR) {
    // Dawn (01:12..06:00, 20% of 7m cycle = 84s)
    const dawnT = (h - FACTORIO_DAWN_START_HOUR) / (FACTORIO_DAY_START_HOUR - FACTORIO_DAWN_START_HOUR);
    dayFactor = dawnT;
    duskFactor = Math.sin(dawnT * Math.PI);
    sunElev = -0.22 + 0.44 * dawnT;
    sunAzimuth = 1.0;
  } else {
    // Full Night (22:48..01:12, 10% of 7m cycle = 42s)
    const nightOffset = h >= FACTORIO_NIGHT_START_HOUR ? h - FACTORIO_NIGHT_START_HOUR : h + (24 - FACTORIO_NIGHT_START_HOUR);
    const nightT = nightOffset / 2.4;
    dayFactor = 0.0;
    sunElev = -0.22 - 0.58 * Math.sin(nightT * Math.PI);
    sunAzimuth = -Math.cos(nightT * Math.PI);
  }

  const nightFactor = 1.0 - dayFactor;

  const rawSx = sunAzimuth * 0.85;
  const rawSy = sunElev;
  const rawSz = -0.44;
  const sunLen = Math.hypot(rawSx, rawSy, rawSz) || 1;
  const sunDirX = rawSx / sunLen;
  const sunDirY = rawSy / sunLen;
  const sunDirZ = rawSz / sunLen;

  const rawMx = -sunAzimuth * 0.72;
  const rawMy = Math.max(0.24, -sunElev * 0.92 + 0.18);
  const rawMz = 0.42;
  const moonLen = Math.hypot(rawMx, rawMy, rawMz) || 1;
  const moonDirX = rawMx / moonLen;
  const moonDirY = rawMy / moonLen;
  const moonDirZ = rawMz / moonLen;

  const weatherDim = 1.0 - clamp01(cloudCover) * 0.48;
  // Hand shadow caster cleanly to the Moon below 0.0 sun elevation (mid-dusk / mid-dawn)
  const activeShadowCaster: 'sun' | 'moon' = sunElev >= 0.0 ? 'sun' : 'moon';
  const sunShadowFade = smoothstepRange(0.0, 0.18, sunElev);
  const moonShadowFade = smoothstepRange(0.0, -0.18, sunElev);
  const shadowIntensity =
    (activeShadowCaster === 'sun' ? sunShadowFade : moonShadowFade) *
    (1.0 - clamp01(cloudCover) * 0.35);

  _dayNightRigResult.timeOfDayHours = h;
  _dayNightRigResult.dayPhaseLabel = dayPhaseLabel;
  _dayNightRigResult.sunElev = sunElev;
  _dayNightRigResult.dayFactor = dayFactor;
  _dayNightRigResult.duskFactor = duskFactor;
  _dayNightRigResult.nightFactor = nightFactor;
  _dayNightRigResult.sunDirX = sunDirX;
  _dayNightRigResult.sunDirY = sunDirY;
  _dayNightRigResult.sunDirZ = sunDirZ;
  _dayNightRigResult.moonDirX = moonDirX;
  _dayNightRigResult.moonDirY = moonDirY;
  _dayNightRigResult.moonDirZ = moonDirZ;
  _dayNightRigResult.activeShadowCaster = activeShadowCaster;
  _dayNightRigResult.shadowIntensity = shadowIntensity;
  _dayNightRigResult.sunIntensity = Math.max(0, dayFactor * 3.35 * weatherDim) + lightningFlash * 3.0;
  _dayNightRigResult.moonIntensity = nightFactor * (0.92 - cloudCover * 0.32);
  _dayNightRigResult.hemiIntensity = 0.22 + dayFactor * (0.28 + cloudCover * 0.10);
  _dayNightRigResult.ambientIntensity = 0.04 + dayFactor * 0.05 + lightningFlash * 0.35;
  _dayNightRigResult.iblEnvIntensity = 0.30 + dayFactor * 0.42 + duskFactor * 0.10;
  _dayNightRigResult.lanternBoost = 0.08 + nightFactor * 2.25 + duskFactor * 0.75;
  _dayNightRigResult.exposure = (0.94 + dayFactor * 0.09 + lightningFlash * 0.28) * exposureScale;
  return _dayNightRigResult;
}

// ============================================================================
// ZERO-ALLOCATION 60 FPS PERFORMANCE LOG & LAG/FRAME-DROP ALERT TRACKER
// ============================================================================
const PERF_HISTORY_LEN = 60;
const PERF_MAX_LOG_ENTRIES = 32;

export class PerformanceLogTracker {
  private readonly fpsHistory = new Float32Array(PERF_HISTORY_LEN);
  private readonly msHistory = new Float32Array(PERF_HISTORY_LEN);
  private readonly workMsHistory = new Float32Array(PERF_HISTORY_LEN);
  private readonly sortedScratch = new Float32Array(PERF_HISTORY_LEN);
  private writeIdx = 0;
  private sampleCount = 0;
  private entries: PerformanceLogEntry[] = [];
  private nextEntryId = 1;
  private droppedFramesCount = 0;
  private lastAlertTimestampMs = -10000;
  private lastSampleMs = 16.67;
  private liveFps = 60;
  private smoothedFps = 60;
  private warmupFramesRemaining = 4;
  private startTimestampMs = 0;
  public lock60FpsEnabled = true;
  public fpsTarget = 60;
  public maxFpsLimit = 60;
  public activeGovernorTier = 0;
  public disabledFeatures: string[] = [];
  public promotedFeatures: string[] = [];
  private simUpsActive = false;
  private liveUps = 60;
  private avgUps = 60;
  private targetUps = 60;
  private avgSimTickMs = 0;
  private upsBudgetThrottled = false;
  private sleepingMachinesPct = 0;
  private activeBeltLines = 0;
  private backgroundPlanetsOffThread = 0;
  private readonly frameRecordResult = { isLagDrop: false, shouldReduceLoad: false };

  constructor(startTimeMs: number = Date.now()) {
    this.startTimestampMs = startTimeMs;
    this.fpsHistory.fill(60);
    this.msHistory.fill(16.67);
    this.workMsHistory.fill(4.0);
  }

  public setSimulationUpsTelemetry(
    active: boolean,
    liveUps: number = 60,
    avgUps: number = 60,
    targetUps: number = 60,
    avgSimTickMs: number = 0,
    budgetThrottled: boolean = false,
    sleepingMachinesPct: number = 0,
    activeBeltLines: number = 0,
    backgroundPlanetsOffThread: number = 0
  ): void {
    this.simUpsActive = active;
    this.liveUps = Math.max(0, Math.round(liveUps));
    this.avgUps = Math.max(0, Math.round(avgUps));
    this.targetUps = Math.max(15, Math.round(targetUps));
    this.avgSimTickMs = Math.max(0, Math.round(avgSimTickMs * 100) / 100);
    this.upsBudgetThrottled = budgetThrottled;
    this.sleepingMachinesPct = Math.max(0, Math.min(100, Math.round(sleepingMachinesPct)));
    this.activeBeltLines = Math.max(0, Math.round(activeBeltLines));
    this.backgroundPlanetsOffThread = Math.max(0, Math.round(backgroundPlanetsOffThread));
  }

  public getEffectiveTargetFps(): number {
    const safeTarget = Math.max(24, Math.min(240, Math.round(this.fpsTarget || 60)));
    if (this.maxFpsLimit > 0) {
      return Math.max(24, Math.min(safeTarget, Math.round(this.maxFpsLimit)));
    }
    return safeTarget;
  }

  public getDisplayFpsCap(): number {
    return this.maxFpsLimit > 0 ? Math.max(24, Math.min(240, Math.round(this.maxFpsLimit))) : 240;
  }

  public notifyTransitionWarmup(frames: number = 4) {
    this.warmupFramesRemaining = Math.max(this.warmupFramesRemaining, frames);
  }

  public recordFrame(
    frameWorkMs: number,
    wallIntervalMs: number,
    isSoftwareGl: boolean,
    stageLabel: string,
    nowMs: number,
    mitigationLabel: string = 'Monitor',
    buildAlertDiagnostics?: (
      severity: 'warn' | 'critical',
      fps: number,
      effectiveMs: number,
      cause: string,
      mitigation: string
    ) => { hotspotSummary: string; diagnosticReport: string }
  ): { isLagDrop: boolean; shouldReduceLoad: boolean } {
    const effTarget = this.getEffectiveTargetFps();
    const displayCap = this.getDisplayFpsCap();

    if (this.warmupFramesRemaining > 0) {
      this.warmupFramesRemaining--;
      this.liveFps = Math.min(displayCap, Math.round(this.smoothedFps));
      this.frameRecordResult.isLagDrop = false;
      this.frameRecordResult.shouldReduceLoad = false;
      return this.frameRecordResult;
    }

    // On software GL headless pacing, measure actual CPU+GL draw execution time against budget
    // so intentional sleep timers aren't misreported as lag. When hardware maxFpsLimit intentionally paces
    // frames below monitor vsync (e.g. 30 FPS cap = 33.3ms), compare against effective budget too.
    const effectiveMs = isSoftwareGl
      ? Math.max(0.5, frameWorkMs)
      : Math.max(0.5, wallIntervalMs);
    const rawInstantFps = Math.min(240, Math.round((1000 / Math.max(4, effectiveMs)) * 10) / 10);
    const recordedFps = Math.min(displayCap, rawInstantFps);

    const safeWorkMs = Number.isFinite(frameWorkMs) && frameWorkMs > 0 ? frameWorkMs : 0.5;
    this.fpsHistory[this.writeIdx] = recordedFps;
    this.msHistory[this.writeIdx] = effectiveMs;
    this.workMsHistory[this.writeIdx] = safeWorkMs;
    this.writeIdx = (this.writeIdx + 1) % PERF_HISTORY_LEN;
    if (this.sampleCount < PERF_HISTORY_LEN) this.sampleCount++;

    this.lastSampleMs = effectiveMs;
    this.smoothedFps = this.smoothedFps * 0.72 + recordedFps * 0.28;
    this.liveFps = Math.max(1, Math.min(displayCap, Math.round(this.smoothedFps)));

    const budgetMs = 1000 / effTarget;
    const warnMs = effTarget === 60 ? 20.5 : Math.max(budgetMs * 1.23, budgetMs + 3.8);
    const critMs = effTarget === 60 ? 33.4 : Math.max(budgetMs * 2.0, budgetMs + 14.0);
    const warnFps = effTarget * 0.9;
    const critFps = effTarget * 0.583;

    // Also inspect CPU/GPU work time directly when capped so genuine heavy frames are caught
    const workOverBudget = this.maxFpsLimit > 0 && !isSoftwareGl && frameWorkMs > warnMs;
    const isCrit = effectiveMs > critMs || rawInstantFps < critFps || (workOverBudget && frameWorkMs > critMs);
    const isWarn = effectiveMs > warnMs || rawInstantFps < warnFps || workOverBudget;
    const isLagDrop = isWarn || isCrit;

    if (isLagDrop) {
      this.droppedFramesCount++;
      const debounceMs = isCrit ? 400 : 850;
      if (nowMs - this.lastAlertTimestampMs >= debounceMs) {
        const severity: 'warn' | 'critical' = isCrit ? 'critical' : 'warn';
        const roundedFps = Math.max(1, Math.round(rawInstantFps));
        const cause = isSoftwareGl
          ? 'Software GL CPU raster spike'
          : isCrit
            ? `Heavy GPU/physics frame hitch (>${critMs.toFixed(0)}ms)`
            : `Frame budget exceeded (>${warnMs.toFixed(1)}ms for ${effTarget} FPS)`;
        this.pushEntry(
          nowMs,
          severity,
          roundedFps,
          effectiveMs,
          stageLabel,
          cause,
          mitigationLabel,
          buildAlertDiagnostics
        );
      }
    }

    this.frameRecordResult.isLagDrop = isLagDrop;
    this.frameRecordResult.shouldReduceLoad =
      this.lock60FpsEnabled && (isLagDrop || this.getAvgFrameMs() > budgetMs * 1.09);
    return this.frameRecordResult;
  }

  public recordSyntheticLagSpike(
    frameMs: number,
    stageLabel: string,
    mitigation: string = 'Dropped LOD / GPU load to hit FPS target',
    nowMs: number = Date.now(),
    buildAlertDiagnostics?: (
      severity: 'warn' | 'critical',
      fps: number,
      effectiveMs: number,
      cause: string,
      mitigation: string
    ) => { hotspotSummary: string; diagnosticReport: string }
  ) {
    const fps = Math.max(1, Math.round(1000 / Math.max(4, frameMs)));
    const cappedFps = Math.min(this.getDisplayFpsCap(), fps);
    this.fpsHistory[this.writeIdx] = cappedFps;
    this.msHistory[this.writeIdx] = frameMs;
    this.workMsHistory[this.writeIdx] = Math.min(frameMs, 4.0);
    this.writeIdx = (this.writeIdx + 1) % PERF_HISTORY_LEN;
    if (this.sampleCount < PERF_HISTORY_LEN) this.sampleCount++;
    this.lastSampleMs = frameMs;
    this.smoothedFps = cappedFps;
    this.liveFps = cappedFps;
    this.droppedFramesCount++;
    this.pushEntry(
      nowMs,
      frameMs > 33.4 ? 'critical' : 'warn',
      fps,
      frameMs,
      stageLabel,
      `Detected ${frameMs.toFixed(1)} ms frame spike (${fps} FPS)`,
      mitigation,
      buildAlertDiagnostics
    );
  }

  private pushEntry(
    nowMs: number,
    severity: 'warn' | 'critical',
    fps: number,
    frameMs: number,
    stageLabel: string,
    cause: string,
    mitigation: string,
    buildAlertDiagnostics?: (
      severity: 'warn' | 'critical',
      fps: number,
      effectiveMs: number,
      cause: string,
      mitigation: string
    ) => { hotspotSummary: string; diagnosticReport: string }
  ) {
    this.lastAlertTimestampMs = nowMs;
    const elapsedSec = Math.max(0, (nowMs - this.startTimestampMs) / 1000);
    const mins = Math.floor(elapsedSec / 60);
    const secs = Math.floor(elapsedSec % 60);
    const elapsedLabel = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    const roundedMs = Math.round(frameMs * 10) / 10;

    // Group repeated instances of the same incident within 8 seconds
    const latest = this.entries[0];
    const sameIncident =
      latest &&
      latest.stageLabel === stageLabel &&
      (latest.cause === cause ||
        latest.mitigation === mitigation ||
        (latest.cause.startsWith('Detected') && cause.startsWith('Detected')) ||
        nowMs - (latest.lastTimestampMs ?? latest.timestampMs) < 5000);

    if (latest && sameIncident && nowMs - (latest.lastTimestampMs ?? latest.timestampMs) < 8000) {
      const prevMaxMs = latest.maxFrameMs ?? latest.frameMs;
      latest.repeatCount = (latest.repeatCount ?? 1) + 1;
      latest.lastTimestampMs = nowMs;
      latest.lastElapsedLabel = elapsedLabel;
      latest.minFps = Math.min(latest.minFps ?? latest.fps, fps);
      latest.maxFps = Math.max(latest.maxFps ?? latest.fps, fps);
      latest.frameMs = roundedMs;
      latest.maxFrameMs = Math.max(prevMaxMs, roundedMs);
      if (severity === 'critical') latest.severity = 'critical';
      // Upgrade the attached diagnostic report whenever this grouped incident records a worse spike
      if (buildAlertDiagnostics && (!latest.diagnosticReport || roundedMs > prevMaxMs)) {
        const diag = buildAlertDiagnostics(severity, fps, frameMs, cause, mitigation);
        latest.hotspotSummary = diag.hotspotSummary;
        latest.diagnosticReport = diag.diagnosticReport;
      }
      return;
    }

    // Rate-limit creating brand-new distinct entries (at least 1200ms between new entries in same stage)
    if (latest && nowMs - (latest.lastTimestampMs ?? latest.timestampMs) < 1200 && latest.stageLabel === stageLabel) {
      const prevMaxMs = latest.maxFrameMs ?? latest.frameMs;
      latest.repeatCount = (latest.repeatCount ?? 1) + 1;
      latest.lastTimestampMs = nowMs;
      latest.lastElapsedLabel = elapsedLabel;
      latest.minFps = Math.min(latest.minFps ?? latest.fps, fps);
      latest.maxFps = Math.max(latest.maxFps ?? latest.fps, fps);
      latest.maxFrameMs = Math.max(prevMaxMs, roundedMs);
      if (buildAlertDiagnostics && (!latest.diagnosticReport || roundedMs > prevMaxMs)) {
        const diag = buildAlertDiagnostics(severity, fps, frameMs, cause, mitigation);
        latest.hotspotSummary = diag.hotspotSummary;
        latest.diagnosticReport = diag.diagnosticReport;
      }
      return;
    }

    const diag = buildAlertDiagnostics
      ? buildAlertDiagnostics(severity, fps, frameMs, cause, mitigation)
      : undefined;

    this.entries.unshift({
      id: this.nextEntryId++,
      timestampMs: nowMs,
      lastTimestampMs: nowMs,
      elapsedLabel,
      lastElapsedLabel: elapsedLabel,
      severity,
      fps,
      minFps: fps,
      maxFps: fps,
      frameMs: roundedMs,
      maxFrameMs: roundedMs,
      stageLabel,
      cause,
      mitigation,
      repeatCount: 1,
      hotspotSummary: diag?.hotspotSummary,
      diagnosticReport: diag?.diagnosticReport,
    });
    if (this.entries.length > PERF_MAX_LOG_ENTRIES) {
      this.entries.length = PERF_MAX_LOG_ENTRIES;
    }
  }

  public clear(nowMs: number = Date.now()) {
    const resetFps = this.getEffectiveTargetFps();
    const resetMs = Math.round((1000 / resetFps) * 100) / 100;
    this.entries.length = 0;
    this.droppedFramesCount = 0;
    this.lastAlertTimestampMs = nowMs - 10000;
    this.fpsHistory.fill(resetFps);
    this.msHistory.fill(resetMs);
    this.workMsHistory.fill(4.0);
    this.lastSampleMs = resetMs;
    this.smoothedFps = resetFps;
    this.liveFps = resetFps;
  }

  public getAvgFrameMs(): number {
    const n = Math.max(1, this.sampleCount);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.msHistory[i];
    return sum / n;
  }

  public getAvgWorkMs(): number {
    const n = Math.max(1, this.sampleCount);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.workMsHistory[i];
    return sum / n;
  }

  public getSnapshot(nowMs: number = Date.now()) {
    const n = Math.max(1, this.sampleCount);
    let fpsSum = 0;
    let msSum = 0;
    let minFps = 240;
    let maxMs = 0;
    for (let i = 0; i < n; i++) {
      const f = this.fpsHistory[i];
      const m = this.msHistory[i];
      fpsSum += f;
      msSum += m;
      if (f < minFps) minFps = f;
      if (m > maxMs) maxMs = m;
      this.sortedScratch[i] = m;
    }
    // Simple insertion/selection sort on <=60 floats (0 heap allocations)
    for (let i = 1; i < n; i++) {
      const key = this.sortedScratch[i];
      let j = i - 1;
      while (j >= 0 && this.sortedScratch[j] > key) {
        this.sortedScratch[j + 1] = this.sortedScratch[j];
        j--;
      }
      this.sortedScratch[j + 1] = key;
    }
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    const latest = this.entries[0] ?? null;
    const activeAlert = Boolean(latest && nowMs - this.lastAlertTimestampMs < 4000);
    const effTarget = this.getEffectiveTargetFps();
    const summaryFps = latest
      ? latest.minFps && latest.maxFps && latest.minFps !== latest.maxFps
        ? `${latest.minFps}-${latest.maxFps}`
        : `${latest.fps}`
      : String(effTarget);
    const repStr = latest && latest.repeatCount && latest.repeatCount > 1 ? ` (x${latest.repeatCount})` : '';

    return {
      liveFps: this.liveFps,
      avgFps: Math.round(fpsSum / n),
      minFps: Math.round(minFps),
      avgFrameMs: Math.round((msSum / n) * 10) / 10,
      p95FrameMs: Math.round(this.sortedScratch[p95Idx] * 10) / 10,
      maxFrameMs: Math.round(Math.max(maxMs, this.lastSampleMs) * 10) / 10,
      droppedFramesCount: this.droppedFramesCount,
      alertCount: this.entries.length,
      activeAlert,
      lastAlertSummary: latest
        ? `${summaryFps} FPS (${latest.maxFrameMs ?? latest.frameMs}ms)${repStr} · ${latest.stageLabel}`
        : null,
      lock60FpsEnabled: this.lock60FpsEnabled,
      fpsTarget: effTarget,
      maxFpsLimit: this.maxFpsLimit,
      autoOptimizerEnabled: this.lock60FpsEnabled,
      activeGovernorTier: this.activeGovernorTier,
      disabledFeatures: this.disabledFeatures.slice(),
      promotedFeatures: this.promotedFeatures.slice(),
      entries: this.entries.slice(),
      simUpsActive: this.simUpsActive,
      liveUps: this.liveUps,
      avgUps: this.avgUps,
      targetUps: this.targetUps,
      avgSimTickMs: this.avgSimTickMs,
      upsBudgetThrottled: this.upsBudgetThrottled,
      sleepingMachinesPct: this.sleepingMachinesPct,
      activeBeltLines: this.activeBeltLines,
      backgroundPlanetsOffThread: this.backgroundPlanetsOffThread,
    };
  }

  /** Returns the current rolling P95 frame time in milliseconds (zero heap allocations). */
  public getP95FrameMs(): number {
    const n = Math.max(1, this.sampleCount);
    for (let i = 0; i < n; i++) {
      this.sortedScratch[i] = this.msHistory[i];
    }
    for (let i = 1; i < n; i++) {
      const key = this.sortedScratch[i];
      let j = i - 1;
      while (j >= 0 && this.sortedScratch[j] > key) {
        this.sortedScratch[j + 1] = this.sortedScratch[j];
        j--;
      }
      this.sortedScratch[j + 1] = key;
    }
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    return this.sortedScratch[p95Idx];
  }

  /** Returns the current rolling P95 CPU+GL work time in milliseconds (zero heap allocations). */
  public getP95WorkMs(): number {
    const n = Math.max(1, this.sampleCount);
    for (let i = 0; i < n; i++) {
      this.sortedScratch[i] = this.workMsHistory[i];
    }
    for (let i = 1; i < n; i++) {
      const key = this.sortedScratch[i];
      let j = i - 1;
      while (j >= 0 && this.sortedScratch[j] > key) {
        this.sortedScratch[j + 1] = this.sortedScratch[j];
        j--;
      }
      this.sortedScratch[j + 1] = key;
    }
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    return this.sortedScratch[p95Idx];
  }
}

// ============================================================================
// ZERO-ALLOCATION MOUSELOOK CAMERA INTEGRATOR
// ============================================================================
export interface MouseLookAngleResult {
  yaw: number;
  pitch: number;
}

const _mouseLookAngleResult: MouseLookAngleResult = {
  yaw: 0,
  pitch: 0,
};

/** Base angular sensitivity (~0.0042 rad/px ≈ 0.24 deg/px at 1.0x sensitivity). */
export const MOUSELOOK_RAD_PER_PX = 0.0042;
export const MOUSELOOK_MAX_DELTA_PX = 220;

/**
 * Zero-allocation mouselook integrator mapping pointer X/Y pixel deltas
 * to clamped camera yaw & pitch angles across both cosmic orbit and surface chase views.
 * Moving mouse right (+deltaX) decreases yaw (turns camera right);
 * moving mouse up (-deltaY) decreases orbit pitch (tilts view up unless invertY is true).
 */
export function computeMouseLookAngles(
  yaw: number,
  pitch: number,
  deltaX: number,
  deltaY: number,
  sensitivity: number = 1.0,
  invertY: boolean = false,
  minPitch: number = -0.68,
  maxPitch: number = 1.18
): MouseLookAngleResult {
  const safeDx = Number.isFinite(deltaX)
    ? Math.max(-MOUSELOOK_MAX_DELTA_PX, Math.min(MOUSELOOK_MAX_DELTA_PX, deltaX))
    : 0;
  const safeDy = Number.isFinite(deltaY)
    ? Math.max(-MOUSELOOK_MAX_DELTA_PX, Math.min(MOUSELOOK_MAX_DELTA_PX, deltaY))
    : 0;
  const safeSens = Number.isFinite(sensitivity)
    ? Math.max(0.2, Math.min(2.5, sensitivity))
    : 1.0;
  const radPerPx = MOUSELOOK_RAD_PER_PX * safeSens;
  const ySign = invertY ? -1 : 1;

  _mouseLookAngleResult.yaw = yaw - safeDx * radPerPx;
  const rawPitch = pitch + safeDy * ySign * radPerPx;
  _mouseLookAngleResult.pitch = Math.max(minPitch, Math.min(maxPitch, rawPitch));
  return _mouseLookAngleResult;
}

/**
 * Zero-allocation shortest-arc exponential angle damping helper.
 */
export function dampShortestAngle(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * (1 - Math.exp(-lambda * dt));
}

// ============================================================================
// SCENE MATRIX GRAPH CULLING HELPERS
// ============================================================================

/**
 * Installs an O(1) subtree skip on `root.updateMatrixWorld(force)` so Three.js does NOT
 * waste CPU walking thousands of hidden or `matrixWorldAutoUpdate === false` descendants
 * every frame (Three.js's built-in `Object3D.updateMatrixWorld` recurses into children even when
 * `visible` or `matrixWorldAutoUpdate` is false). Calling `updateMatrixWorld(true)` still forces
 * a full recursive refresh when needed.
 */
export function installFastMatrixCull<T extends THREE.Object3D>(root: T): T {
  if (!root || root.userData.__fastMatrixCullInstalled) {
    return root;
  }
  root.userData.__fastMatrixCullInstalled = true;
  root.updateMatrixWorld = function fastUpdateMatrixWorld(force?: boolean): void {
    if (!force && (!this.visible || !this.matrixWorldAutoUpdate)) {
      this.matrixWorldNeedsUpdate = true;
      return;
    }
    THREE.Object3D.prototype.updateMatrixWorld.call(this, force);
  };
  return root;
}

// ============================================================================
// RAM & VRAM MEMORY FOOTPRINT TELEMETRY + LOW-MEMORY DEVICE DETECTION
// ============================================================================

export function isMobileEnvironment(): boolean {
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua)) {
      return true;
    }
    const maxTouch = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
    if (
      maxTouch > 1 &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    ) {
      return true;
    }
  }
  return false;
}

export function isLowMemoryEnvironment(
  isSoftwareGl: boolean = false,
  qualityPreset?: string
): boolean {
  if (qualityPreset === 'performance') return true;
  if (isSoftwareGl) return true;
  if (isMobileEnvironment()) return true;
  if (typeof navigator !== 'undefined') {
    const devMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    if (typeof devMem === 'number' && devMem > 0 && devMem <= 4) return true;
    if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) {
      return true;
    }
  }
  return false;
}

export interface SceneMemoryFootprint {
  jsHeapUsedMB: number | null;
  jsHeapTotalMB: number | null;
  deviceMemoryGb: number | null;
  estimatedGeoVramMB: number;
  estimatedTexVramMB: number;
  estimatedRenderTargetVramMB: number;
  estimatedTotalVramMB: number;
  uniqueGeometries: number;
  uniqueTextures: number;
}

const _memSeenGeos = new Set<string>();
const _memSeenTexs = new Set<string>();
const _memTexKeys = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'bumpMap',
  'emissiveMap',
  'alphaMap',
] as const;

/**
 * Computes exact JS Heap RAM (where exposed by Chromium) plus GPU VRAM estimates for unique
 * `BufferGeometry` buffers, uploaded `Texture` maps (+ mipmaps), and offscreen Shadow/PostFX targets.
 * Reuses static Sets so periodic telemetry polling avoids heap churn.
 */
export function measureSceneMemoryFootprint(
  scene: THREE.Scene,
  opts: {
    viewportWidth: number;
    viewportHeight: number;
    pixelRatio: number;
    shadowMapSize: number;
    shadowCasters?: number;
    postProcessingActive: boolean;
    ssaoEnabled: boolean;
    bloomEnabled: boolean;
    msaaSamples: number;
  }
): SceneMemoryFootprint {
  _memSeenGeos.clear();
  _memSeenTexs.clear();

  let geoBytes = 0;
  let texBytes = 0;

  const accountTex = (tex: THREE.Texture | null | undefined) => {
    if (!tex || _memSeenTexs.has(tex.uuid)) return;
    _memSeenTexs.add(tex.uuid);
    const img = tex.image as
      | { width?: number; height?: number; data?: { byteLength?: number } }
      | undefined;
    const srcData = (tex as unknown as { source?: { data?: { width?: number; height?: number } } })
      .source?.data;
    const w = img?.width || srcData?.width || 0;
    const h = img?.height || srcData?.height || 0;
    const rawBytes = img?.data?.byteLength || (w > 0 && h > 0 ? w * h * 4 : 0);
    const mipMult = tex.generateMipmaps ? 1.333 : 1.0;
    texBytes += rawBytes * mipMult;
  };

  scene.traverse((obj) => {
    const g = (obj as THREE.Mesh).geometry;
    if (g && !_memSeenGeos.has(g.uuid)) {
      _memSeenGeos.add(g.uuid);
      const attrs = g.attributes;
      if (attrs) {
        for (const key in attrs) {
          const attr = attrs[key];
          if (attr?.array?.byteLength) {
            geoBytes += attr.array.byteLength;
          }
        }
      }
      if (g.index?.array?.byteLength) {
        geoBytes += g.index.array.byteLength;
      }
    }

    const matProp = (obj as THREE.Mesh).material;
    if (matProp) {
      if (Array.isArray(matProp)) {
        for (let i = 0; i < matProp.length; i++) {
          const m = matProp[i] as unknown as Record<string, THREE.Texture | undefined>;
          for (let k = 0; k < _memTexKeys.length; k++) accountTex(m[_memTexKeys[k]]);
        }
      } else {
        const m = matProp as unknown as Record<string, THREE.Texture | undefined>;
        for (let k = 0; k < _memTexKeys.length; k++) accountTex(m[_memTexKeys[k]]);
      }
    }
  });
  accountTex(scene.environment);

  // Offscreen FBO / ShadowMap VRAM estimate (RGBA8/HalfFloat + depth)
  let rtBytes = 0;
  if (opts.shadowMapSize > 0) {
    const casters = Math.max(1, opts.shadowCasters ?? 1);
    rtBytes += opts.shadowMapSize * opts.shadowMapSize * 4 * casters;
  }
  if (opts.postProcessingActive) {
    const rtW = Math.max(1, Math.floor(opts.viewportWidth * opts.pixelRatio));
    const rtH = Math.max(1, Math.floor(opts.viewportHeight * opts.pixelRatio));
    const bpp = 8; // HalfFloat RGBA16F typical for HDR post-FX pipeline
    const msaaMult = Math.max(1, opts.msaaSamples || 1);
    // Ping-pong composer buffers (primary target + resolve/pass buffer)
    rtBytes += rtW * rtH * bpp * (msaaMult + 1);
    // Depth + color buffer
    rtBytes += rtW * rtH * 4;
    if (opts.ssaoEnabled) {
      rtBytes += rtW * rtH * 8;
    }
    if (opts.bloomEnabled) {
      // Mip pyramid (~1.33x quarter-res)
      rtBytes += (rtW * rtH * bpp * 0.25) * 1.333;
    }
  }

  let jsHeapUsedMB: number | null = null;
  let jsHeapTotalMB: number | null = null;
  if (typeof performance !== 'undefined') {
    const pMem = (
      performance as unknown as {
        memory?: { usedJSHeapSize?: number; totalJSHeapSize?: number };
      }
    ).memory;
    if (pMem && typeof pMem.usedJSHeapSize === 'number') {
      jsHeapUsedMB = +(pMem.usedJSHeapSize / 1048576).toFixed(1);
    }
    if (pMem && typeof pMem.totalJSHeapSize === 'number') {
      jsHeapTotalMB = +(pMem.totalJSHeapSize / 1048576).toFixed(1);
    }
  }

  let deviceMemoryGb: number | null = null;
  if (typeof navigator !== 'undefined') {
    const dm = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    if (typeof dm === 'number' && dm > 0) deviceMemoryGb = dm;
  }

  const uniqueGeometries = _memSeenGeos.size;
  const uniqueTextures = _memSeenTexs.size;
  _memSeenGeos.clear();
  _memSeenTexs.clear();

  const estimatedGeoVramMB = +(geoBytes / 1048576).toFixed(2);
  const estimatedTexVramMB = +(texBytes / 1048576).toFixed(2);
  const estimatedRenderTargetVramMB = +(rtBytes / 1048576).toFixed(2);

  return {
    jsHeapUsedMB,
    jsHeapTotalMB,
    deviceMemoryGb,
    estimatedGeoVramMB,
    estimatedTexVramMB,
    estimatedRenderTargetVramMB,
    estimatedTotalVramMB: +(
      estimatedGeoVramMB +
      estimatedTexVramMB +
      estimatedRenderTargetVramMB
    ).toFixed(2),
    uniqueGeometries,
    uniqueTextures,
  };
}

export const GOVERNOR_GPU_BOUND_BUDGET_FRACTION = 0.6;
export const GOVERNOR_GPU_HEADROOM_BUDGET_FRACTION = 0.35;
export const GOVERNOR_CPU_BOUND_WORK_FRACTION = 0.78;
export const GOVERNOR_CPU_DOMINANCE_WALL_FRACTION = 0.72;
export const GOVERNOR_CPU_UNWIND_WALL_FRACTION = 0.82;
export const GOVERNOR_CPU_UNWIND_BUDGET_FRACTION = 0.85;
export const GOVERNOR_GPU_DOMINANCE_CPU_FRACTION = 0.8;

export type GovernorBottleneck = 'gpu' | 'cpu' | 'cpu_gpu_headroom';

/**
 * Decides whether GPU feature tiers (SSAO/Bloom/Scale/Shadows/AA) would help.
 * `gpuTimerMs` > 0 only when a real GPU timer-query sample exists; otherwise uses rolling
 * main-thread `workMs`, observed frame wall time (`avgFrameMs`), and optional profiler
 * `cpuMs` / `gpuSubmitMs` so devices without hardware GPU timers never downgrade GPU quality
 * (and cleanly unwind prior GPU tiers back to Tier 1) when main-thread CPU work dominates.
 */
export function classifyGovernorBottleneck(
  budgetMs: number,
  workMs: number,
  gpuTimerMs: number,
  cpuMs: number,
  avgFrameMs: number = 0,
  gpuSubmitMs: number = 0
): GovernorBottleneck {
  if (gpuTimerMs > 0) {
    // GPU must both be heavy AND dominate CPU time; otherwise a CPU-bound frame whose GPU time hovers
    // around the threshold would escalate a GPU tier, then unwind it once headroom appears (tier flapping).
    if (
      (gpuTimerMs >= budgetMs * GOVERNOR_GPU_BOUND_BUDGET_FRACTION &&
        gpuTimerMs >= cpuMs * GOVERNOR_GPU_DOMINANCE_CPU_FRACTION) ||
      gpuTimerMs > cpuMs * 1.3
    ) {
      return 'gpu';
    }
    return gpuTimerMs <= budgetMs * GOVERNOR_GPU_HEADROOM_BUDGET_FRACTION ? 'cpu_gpu_headroom' : 'cpu';
  }

  // No hardware GPU timer: inspect rolling main-thread work against both frame budget and wall time.
  const effectiveCpuMs = cpuMs > 0 ? Math.max(workMs, cpuMs) : workMs;
  // If WebGL render-submit backpressure itself dominates main-thread work and exceeds the GPU
  // bound threshold, the frame is GPU-stalled rather than CPU-bound.
  if (
    gpuSubmitMs > 0 &&
    gpuSubmitMs >= budgetMs * GOVERNOR_GPU_BOUND_BUDGET_FRACTION &&
    gpuSubmitMs >= effectiveCpuMs * 0.65
  ) {
    return 'gpu';
  }
  const cpuFillsBudget = effectiveCpuMs >= budgetMs * GOVERNOR_CPU_BOUND_WORK_FRACTION;
  const cpuDominatesWall =
    avgFrameMs > 0 && effectiveCpuMs >= avgFrameMs * GOVERNOR_CPU_DOMINANCE_WALL_FRACTION;
  const profilerSaysCpu =
    cpuMs > 0 &&
    gpuSubmitMs > 0 &&
    cpuMs >= budgetMs * GOVERNOR_CPU_BOUND_WORK_FRACTION &&
    gpuSubmitMs <= cpuMs * 0.45;

  if (cpuFillsBudget || cpuDominatesWall || profilerSaysCpu) {
    // Clear GPU headroom on a no-timer device: either main-thread CPU consumes nearly the entire
    // wall frame (minimal GPU wait) without heavy render-submit, or render-submit is small while CPU dominates.
    const lowRenderSubmit =
      gpuSubmitMs > 0 &&
      gpuSubmitMs <= budgetMs * GOVERNOR_GPU_HEADROOM_BUDGET_FRACTION &&
      effectiveCpuMs >= gpuSubmitMs * 2.0;
    const cpuOwnsWallFrame =
      avgFrameMs > 0 &&
      effectiveCpuMs >= avgFrameMs * GOVERNOR_CPU_UNWIND_WALL_FRACTION &&
      effectiveCpuMs >= budgetMs * GOVERNOR_CPU_UNWIND_BUDGET_FRACTION &&
      (gpuSubmitMs <= 0 || gpuSubmitMs <= budgetMs * GOVERNOR_GPU_HEADROOM_BUDGET_FRACTION);
    return lowRenderSubmit || cpuOwnsWallFrame ? 'cpu_gpu_headroom' : 'cpu';
  }

  return 'gpu';
}
