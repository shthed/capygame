/**
 * FPS-driven adaptive level-of-detail, render distance, and display refresh-rate governor for Capytorio.
 *
 * Defaults to full screen-pixel-driven view distance (up to 168 tiles / 337x337 span, 12288 trees,
 * 12288 ore tiles, full shadows, citrus fruits, and high-altitude factory/belt/item/dog detail).
 * Only reduces detail progressively (least-noticeable first) when sustained frame rate drops below
 * the configured target FPS, and automatically recovers once frame rate stabilizes. Zero heap
 * allocations per frame.
 */

import type { CapytorioLodPreset, CapytorioLodTargetFps } from '../../types';

export const CAPYTORIO_MAX_VIEW_RADIUS_TILES = 168;
export const CAPYTORIO_MIN_VIEW_RADIUS_TILES = 36;
export const CAPYTORIO_MAX_TREE_BUDGET = 12288;
export const CAPYTORIO_MAX_ORE_BUDGET = 12288;
export const CAPYTORIO_MAX_ORANGE_BUDGET = 4096;

export const CAPYTORIO_LOD_MAX_TIER = 6;

export interface CapytorioAdaptiveLodState {
  smoothedFps: number;
  lowFpsSeconds: number;
  highFpsSeconds: number;
  /**
   * 0 = Full Detail (100%)
   * 1 = Foliage fruits/shadows & dog intermediate paws trimmed
   * 2 = Ore crystals, tree trunks & 3D terrain deck trimmed
   * 3 = Power/circuit wires, fluid pipes & alt-mode trimmed
   * 4 = Belt/spilled items & curved belt rails trimmed to proxies sooner
   * 5 = Detailed 3D machines handed off to 3D proxies sooner
   * 6 = Max Relief (sausage dogs, rails/bots & draw radius trimmed)
   */
  qualityTier: number;
  tierLabel: string;
  effectiveTargetFps: number;
  viewDistanceScale: number;
  terrainDetailScale: number;
  wiresPipesScale: number;
  beltsItemsScale: number;
  machinesScale: number;
  dogsRailsScale: number;
  enableTreeFruits: boolean;
  enableTreeShadows: boolean;
  enableDogIntermediatePaws: boolean;
  maxTreeBudget: number;
  maxOreBudget: number;
  warmupFrames: number;
}

export interface CapytorioAdaptiveLodStepOptions {
  measuredFpsOverride?: number;
  dynamicFpsScaling?: boolean;
  targetFps?: CapytorioLodTargetFps;
  detectedRefreshHz?: number;
}

export interface CapytorioLodPresetMultipliers {
  readonly factory: number;
  readonly beltsItems: number;
  readonly dogsRails: number;
  readonly terrain: number;
}

const PRESET_MULTIPLIERS: Record<CapytorioLodPreset, CapytorioLodPresetMultipliers> = {
  auto: { factory: 1.0, beltsItems: 1.0, dogsRails: 1.0, terrain: 1.0 },
  high: { factory: 0.72, beltsItems: 0.75, dogsRails: 0.72, terrain: 0.75 },
  balanced: { factory: 0.45, beltsItems: 0.5, dogsRails: 0.45, terrain: 0.52 },
  classic: { factory: 0.14, beltsItems: 0.26, dogsRails: 0.16, terrain: 0.34 },
  custom: { factory: 1.0, beltsItems: 1.0, dogsRails: 1.0, terrain: 1.0 },
};

export function getCapytorioLodPresetMultipliers(
  preset: CapytorioLodPreset | undefined
): CapytorioLodPresetMultipliers {
  if (preset && preset in PRESET_MULTIPLIERS) {
    return PRESET_MULTIPLIERS[preset];
  }
  return PRESET_MULTIPLIERS.auto;
}

const TIER_LABELS: readonly string[] = [
  'Full Detail',
  'Foliage & Paws Trim',
  'Terrain Props Trim',
  'Wires & Pipes Trim',
  'Belts & Items Trim',
  'Factory Proxies Trim',
  'Max Relief',
];
const TIER_VIEW_SCALES: readonly number[] = [1.0, 1.0, 0.8, 0.68, 0.6, 0.52, 0.42];
const TIER_TERRAIN_SCALES: readonly number[] = [1.0, 1.0, 0.55, 0.48, 0.42, 0.36, 0.28];
const TIER_WIRES_SCALES: readonly number[] = [1.0, 1.0, 1.0, 0.55, 0.45, 0.36, 0.28];
const TIER_BELTS_ITEMS_SCALES: readonly number[] = [1.0, 1.0, 1.0, 1.0, 0.72, 0.55, 0.38];
const TIER_MACHINES_SCALES: readonly number[] = [1.0, 1.0, 1.0, 1.0, 0.85, 0.65, 0.45];
const TIER_DOGS_RAILS_SCALES: readonly number[] = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.25];
const TIER_TREE_BUDGETS: readonly number[] = [12288, 10240, 7680, 5600, 4400, 3200, 2200];
const TIER_ORE_BUDGETS: readonly number[] = [12288, 10240, 8192, 6144, 4800, 3600, 2560];

const STANDARD_REFRESH_BUCKETS: readonly number[] = [30, 48, 60, 75, 90, 120, 144, 165, 240];

/**
 * Snaps a raw measured rAF frequency (Hz) to the nearest common display refresh rate bucket.
 */
export function snapDisplayRefreshRateHz(rawHz: number): number {
  if (!Number.isFinite(rawHz) || rawHz < 24) return 60;
  let best = 60;
  let bestDiff = Infinity;
  for (let i = 0; i < STANDARD_REFRESH_BUCKETS.length; i++) {
    const candidate = STANDARD_REFRESH_BUCKETS[i];
    const diff = Math.abs(rawHz - candidate);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }
  return best;
}

/**
 * Resolves the numeric target FPS from user setting (`'auto'` or explicit number) and detected Hz.
 */
export function resolveCapytorioTargetFps(
  targetFps: CapytorioLodTargetFps | undefined,
  detectedRefreshHz: number = 60
): number {
  if (typeof targetFps === 'number' && Number.isFinite(targetFps) && targetFps >= 24) {
    return Math.max(24, Math.min(240, Math.round(targetFps)));
  }
  if (targetFps === 'auto') {
    return Math.max(30, Math.min(240, snapDisplayRefreshRateHz(detectedRefreshHz)));
  }
  return 60;
}

// Lightweight, one-shot rAF display refresh-rate probe (browser-only, zero leaks in Node.js)
let _detectedRefreshHz = 60;
let _refreshProbeState: 'idle' | 'running' | 'done' = 'idle';
let _refreshProbeRafId: number | null = null;
const _refreshProbeDeltas: number[] = [];

export function getDetectedDisplayRefreshHz(): number {
  return _detectedRefreshHz;
}

/**
 * Starts a non-blocking ~24-frame `requestAnimationFrame` probe to auto-detect monitor refresh rate
 * (e.g., 60 Hz, 90 Hz, 120 Hz, 144 Hz, 165 Hz, 240 Hz). Safe no-op in headless/Node environments.
 */
export function startDisplayRefreshRateProbe(onDetected?: (hz: number) => void): void {
  if (_refreshProbeState === 'done') {
    onDetected?.(_detectedRefreshHz);
    return;
  }
  if (_refreshProbeState === 'running') return;
  if (
    typeof window === 'undefined' ||
    typeof window.requestAnimationFrame !== 'function' ||
    typeof window.cancelAnimationFrame !== 'function'
  ) {
    _refreshProbeState = 'done';
    onDetected?.(_detectedRefreshHz);
    return;
  }

  _refreshProbeState = 'running';
  _refreshProbeDeltas.length = 0;
  let prevTs = -1;
  let totalCallbacks = 0;

  const step = (ts: number): void => {
    totalCallbacks++;
    if (prevTs > 0) {
      const dtMs = ts - prevTs;
      // Ignore tab-background spikes (> 80 ms) and duplicate timestamps (< 2 ms)
      if (dtMs >= 2.0 && dtMs <= 80.0) {
        _refreshProbeDeltas.push(dtMs);
      }
    }
    prevTs = ts;

    if (_refreshProbeDeltas.length >= 24 || totalCallbacks >= 40) {
      _refreshProbeRafId = null;
      _refreshProbeState = 'done';
      if (_refreshProbeDeltas.length >= 6) {
        _refreshProbeDeltas.sort((a, b) => a - b);
        const medianMs = _refreshProbeDeltas[_refreshProbeDeltas.length >> 1];
        if (medianMs > 0) {
          _detectedRefreshHz = snapDisplayRefreshRateHz(1000 / medianMs);
        }
      }
      onDetected?.(_detectedRefreshHz);
      return;
    }

    _refreshProbeRafId = window.requestAnimationFrame(step);
  };

  _refreshProbeRafId = window.requestAnimationFrame(step);
}

export function stopDisplayRefreshRateProbe(): void {
  if (
    _refreshProbeRafId !== null &&
    typeof window !== 'undefined' &&
    typeof window.cancelAnimationFrame === 'function'
  ) {
    window.cancelAnimationFrame(_refreshProbeRafId);
  }
  _refreshProbeRafId = null;
  if (_refreshProbeState === 'running') {
    _refreshProbeState = 'idle';
  }
}

export function createCapytorioAdaptiveLodState(): CapytorioAdaptiveLodState {
  return {
    smoothedFps: 60,
    lowFpsSeconds: 0,
    highFpsSeconds: 0,
    qualityTier: 0,
    tierLabel: TIER_LABELS[0],
    effectiveTargetFps: 60,
    viewDistanceScale: 1.0,
    terrainDetailScale: 1.0,
    wiresPipesScale: 1.0,
    beltsItemsScale: 1.0,
    machinesScale: 1.0,
    dogsRailsScale: 1.0,
    enableTreeFruits: true,
    enableTreeShadows: true,
    enableDogIntermediatePaws: true,
    maxTreeBudget: CAPYTORIO_MAX_TREE_BUDGET,
    maxOreBudget: CAPYTORIO_MAX_ORE_BUDGET,
    warmupFrames: 12,
  };
}

function applyQualityTier(state: CapytorioAdaptiveLodState, tier: number): void {
  const clamped = Math.max(0, Math.min(CAPYTORIO_LOD_MAX_TIER, tier | 0));
  state.qualityTier = clamped;
  state.tierLabel = TIER_LABELS[clamped];
  state.viewDistanceScale = TIER_VIEW_SCALES[clamped];
  state.terrainDetailScale = TIER_TERRAIN_SCALES[clamped];
  state.wiresPipesScale = TIER_WIRES_SCALES[clamped];
  state.beltsItemsScale = TIER_BELTS_ITEMS_SCALES[clamped];
  state.machinesScale = TIER_MACHINES_SCALES[clamped];
  state.dogsRailsScale = TIER_DOGS_RAILS_SCALES[clamped];
  state.enableTreeFruits = clamped === 0;
  state.enableTreeShadows = clamped === 0;
  state.enableDogIntermediatePaws = clamped === 0;
  state.maxTreeBudget = TIER_TREE_BUDGETS[clamped];
  state.maxOreBudget = TIER_ORE_BUDGETS[clamped];
}

/**
 * Updates the FPS governor in-place with zero allocations.
 * Returns true if the quality tier changed (so the renderer knows to refresh instanced buffers).
 */
export function stepCapytorioAdaptiveLod(
  state: CapytorioAdaptiveLodState,
  dtSec: number,
  measuredFpsOrOptions?: number | CapytorioAdaptiveLodStepOptions
): boolean {
  if (!Number.isFinite(dtSec) || dtSec <= 0.0005 || dtSec > 0.35) {
    return false;
  }

  let measuredFpsOverride: number | undefined;
  let dynamicFpsScaling = true;
  let targetFpsSetting: CapytorioLodTargetFps = 60;
  let detectedHz = _detectedRefreshHz;

  if (typeof measuredFpsOrOptions === 'number') {
    measuredFpsOverride = measuredFpsOrOptions;
  } else if (measuredFpsOrOptions) {
    measuredFpsOverride = measuredFpsOrOptions.measuredFpsOverride;
    if (typeof measuredFpsOrOptions.dynamicFpsScaling === 'boolean') {
      dynamicFpsScaling = measuredFpsOrOptions.dynamicFpsScaling;
    }
    if (measuredFpsOrOptions.targetFps !== undefined) {
      targetFpsSetting = measuredFpsOrOptions.targetFps;
    }
    if (
      typeof measuredFpsOrOptions.detectedRefreshHz === 'number' &&
      Number.isFinite(measuredFpsOrOptions.detectedRefreshHz)
    ) {
      detectedHz = measuredFpsOrOptions.detectedRefreshHz;
    }
  }

  const targetFps = resolveCapytorioTargetFps(targetFpsSetting, detectedHz);
  state.effectiveTargetFps = targetFps;

  const instantFps =
    typeof measuredFpsOverride === 'number' &&
    Number.isFinite(measuredFpsOverride) &&
    measuredFpsOverride > 0
      ? Math.max(5, Math.min(240, measuredFpsOverride))
      : Math.max(5, Math.min(240, 1 / dtSec));

  state.smoothedFps = state.smoothedFps * 0.88 + instantFps * 0.12;

  const prevTier = state.qualityTier;
  if (!dynamicFpsScaling) {
    state.lowFpsSeconds = 0;
    state.highFpsSeconds = 0;
    if (state.qualityTier !== 0) {
      applyQualityTier(state, 0);
      return true;
    }
    return false;
  }

  if (state.warmupFrames > 0) {
    state.warmupFrames--;
    return false;
  }

  // Degrade quality ONLY when sustained FPS drops below target headroom; recover once smoothly above target
  const degradeThreshold = Math.max(20, targetFps * (state.qualityTier < 2 ? 0.88 : 0.82));
  const severeThreshold = Math.max(15, targetFps * 0.55);
  const recoverThreshold = Math.max(24, targetFps * 0.94);

  if (state.smoothedFps < degradeThreshold) {
    state.lowFpsSeconds += dtSec;
    state.highFpsSeconds = 0;
    const holdNeeded = state.smoothedFps < severeThreshold ? 0.4 : 0.8;
    if (state.lowFpsSeconds >= holdNeeded && state.qualityTier < CAPYTORIO_LOD_MAX_TIER) {
      applyQualityTier(state, state.qualityTier + 1);
      state.lowFpsSeconds = 0;
    }
  } else if (state.smoothedFps >= recoverThreshold) {
    state.highFpsSeconds += dtSec;
    state.lowFpsSeconds = 0;
    if (state.highFpsSeconds >= 1.35 && state.qualityTier > 0) {
      applyQualityTier(state, state.qualityTier - 1);
      state.highFpsSeconds = 0;
    }
  } else {
    // Hysteresis deadband: gently decay counters to prevent oscillation
    state.lowFpsSeconds = Math.max(0, state.lowFpsSeconds - dtSec * 0.5);
    state.highFpsSeconds = Math.max(0, state.highFpsSeconds - dtSec * 0.5);
  }

  return state.qualityTier !== prevTier;
}

/**
 * Computes desired visible tile radius around camera target for trees and ores.
 * Scales generously with camera altitude so all visible trees render edge-to-edge,
 * and only contracts when `state.viewDistanceScale < 1` due to sustained low FPS.
 */
export function computeCapytorioVisibleTileRadius(
  altitudeRadius: number,
  state: CapytorioAdaptiveLodState,
  maxTerrainAltitudeM: number = 2400
): number {
  if (altitudeRadius > maxTerrainAltitudeM) return 0;
  // Match perspective frustum footprint generously so forests never cut off on-screen
  const desired = Math.min(
    CAPYTORIO_MAX_VIEW_RADIUS_TILES,
    Math.max(CAPYTORIO_MIN_VIEW_RADIUS_TILES, Math.round(altitudeRadius * 0.68 + 18))
  );
  const scaled = Math.round(desired * state.viewDistanceScale);
  // Quantize upward to 8-tile bands so smooth camera zooming never churns prop scans every frame
  const quantized = Math.ceil(Math.max(24, scaled) / 8) * 8;
  return Math.max(24, Math.min(CAPYTORIO_MAX_VIEW_RADIUS_TILES, quantized));
}

export const CAPYTORIO_CLIFF_MAX_ALTITUDE_M = 2800;
export const CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES = 420;
const CLIFF_FRUSTUM_PADDING_TILES = 28;

export interface CapytorioTileWindowBounds {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
}

export interface CapytorioCameraQuatLike {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface CapytorioVec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Computes the tile-coordinate bounding rectangle `[minGx..maxGx, minGz..maxGz]` visible inside the
 * current camera perspective frustum (testing both `y = -4m` valley floors and `y = +9m` upper
 * cliff plateau rims). Independent of tree/FPS `viewDistanceScale` so visible cliffs never disappear
 * near screen edges under panning, wide aspect ratios, oblique pitch, or adaptive FPS throttling.
 * Zero heap allocations: mutates `out` in place.
 */
export function computeCapytorioCliffFrustumBounds(
  camTargetX: number,
  camTargetZ: number,
  worldOriginX: number,
  worldOriginZ: number,
  tileSize: number,
  altitudeRadius: number,
  fovDeg: number,
  aspect: number,
  cameraQuat: CapytorioCameraQuatLike | undefined,
  out: CapytorioTileWindowBounds,
  cameraEyePos?: CapytorioVec3Like
): CapytorioTileWindowBounds {
  const safeTile = tileSize > 0 ? tileSize : 2;
  const centerGx = Math.round((camTargetX - worldOriginX) / safeTile);
  const centerGz = Math.round((camTargetZ - worldOriginZ) / safeTile);
  const safeAlt = Number.isFinite(altitudeRadius) ? Math.max(8, altitudeRadius) : 26;
  const safeFov = Number.isFinite(fovDeg) ? Math.max(25, Math.min(110, fovDeg)) : 58;
  const safeAspect = Number.isFinite(aspect) ? Math.max(0.4, Math.min(4.5, aspect)) : 16 / 9;

  // Orthonormal camera basis (defaulting to 68-degree oblique view when cameraQuat is omitted)
  let rx = 1;
  let ry = 0;
  let rz = 0;
  let ux = 0;
  let uy = 0.3746065934;
  let uz = -0.9271838546;
  let fx = 0;
  let fy = -0.9271838546;
  let fz = -0.3746065934;

  if (cameraQuat) {
    const qx = cameraQuat.x;
    const qy = cameraQuat.y;
    const qz = cameraQuat.z;
    const qw = cameraQuat.w;
    rx = 1 - 2 * (qy * qy + qz * qz);
    ry = 2 * (qx * qy + qw * qz);
    rz = 2 * (qx * qz - qw * qy);
    ux = 2 * (qx * qy - qw * qz);
    uy = 1 - 2 * (qx * qx + qz * qz);
    uz = 2 * (qy * qz + qw * qx);
    fx = -2 * (qx * qz + qw * qy);
    fy = -2 * (qy * qz - qw * qx);
    fz = -(1 - 2 * (qx * qx + qy * qy));
  }

  const hasValidEye =
    cameraEyePos !== undefined &&
    Number.isFinite(cameraEyePos.x) &&
    Number.isFinite(cameraEyePos.y) &&
    Number.isFinite(cameraEyePos.z) &&
    cameraEyePos.y > 1;
  const eyeX = hasValidEye ? cameraEyePos.x : camTargetX - fx * safeAlt;
  const eyeY = hasValidEye ? Math.max(2, cameraEyePos.y) : Math.max(2, -fy * safeAlt);
  const eyeZ = hasValidEye ? cameraEyePos.z : camTargetZ - fz * safeAlt;

  const tanHalfV = Math.tan((safeFov * 0.5 * Math.PI) / 180);
  const tanHalfH = tanHalfV * safeAspect;
  const maxSpanM = Math.max(260, Math.min(CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES * safeTile, safeAlt * 2.5 + 240));
  const maxRayDistM = maxSpanM * 1.45;

  let minWorldX = camTargetX;
  let maxWorldX = camTargetX;
  let minWorldZ = camTargetZ;
  let maxWorldZ = camTargetZ;

  for (let ci = 0; ci < 4; ci++) {
    const sx = (ci & 1) === 0 ? -1 : 1;
    const sy = (ci & 2) === 0 ? -1 : 1;
    const rawDx = fx + sx * tanHalfH * rx + sy * tanHalfV * ux;
    const rawDy = fy + sx * tanHalfH * ry + sy * tanHalfV * uy;
    const rawDz = fz + sx * tanHalfH * rz + sy * tanHalfV * uz;
    const len = Math.hypot(rawDx, rawDy, rawDz) || 1;
    const dx = rawDx / len;
    const dy = rawDy / len;
    const dz = rawDz / len;

    for (let pi = 0; pi < 2; pi++) {
      const planeY = pi === 0 ? -4.0 : 9.0;
      let hitX: number;
      let hitZ: number;
      if (dy < -0.08) {
        const tRaw = (planeY - eyeY) / dy;
        const t = tRaw <= 0 ? maxRayDistM : Math.min(maxRayDistM, tRaw);
        hitX = eyeX + dx * t;
        hitZ = eyeZ + dz * t;
      } else {
        const horizLen = Math.hypot(dx, dz) || 1;
        hitX = eyeX + (dx / horizLen) * maxSpanM;
        hitZ = eyeZ + (dz / horizLen) * maxSpanM;
      }
      const offX = Math.max(-maxSpanM, Math.min(maxSpanM, hitX - camTargetX));
      const offZ = Math.max(-maxSpanM, Math.min(maxSpanM, hitZ - camTargetZ));
      const wx = camTargetX + offX;
      const wz = camTargetZ + offZ;
      if (wx < minWorldX) minWorldX = wx;
      if (wx > maxWorldX) maxWorldX = wx;
      if (wz < minWorldZ) minWorldZ = wz;
      if (wz > maxWorldZ) maxWorldZ = wz;
    }
  }

  const floorHalfTiles = Math.max(
    48,
    Math.min(160, Math.round(safeAlt * 0.35 + 24))
  );
  const rawMinGx = Math.floor((minWorldX - worldOriginX) / safeTile) - CLIFF_FRUSTUM_PADDING_TILES;
  const rawMaxGx = Math.ceil((maxWorldX - worldOriginX) / safeTile) + CLIFF_FRUSTUM_PADDING_TILES;
  const rawMinGz = Math.floor((minWorldZ - worldOriginZ) / safeTile) - CLIFF_FRUSTUM_PADDING_TILES;
  const rawMaxGz = Math.ceil((maxWorldZ - worldOriginZ) / safeTile) + CLIFF_FRUSTUM_PADDING_TILES;

  out.minGx = Math.max(
    centerGx - CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES,
    Math.min(centerGx - floorHalfTiles, rawMinGx)
  );
  out.maxGx = Math.min(
    centerGx + CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES,
    Math.max(centerGx + floorHalfTiles, rawMaxGx)
  );
  out.minGz = Math.max(
    centerGz - CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES,
    Math.min(centerGz - floorHalfTiles, rawMinGz)
  );
  out.maxGz = Math.min(
    centerGz + CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES,
    Math.max(centerGz + floorHalfTiles, rawMaxGz)
  );
  return out;
}
