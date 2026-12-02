/**
 * Pure, zero-allocation thermal foot-hazard evaluation and cool-pocket search for
 * Capytorio `heat_pipe` conduits.
 *
 * Geometry matches `CapytorioFluidPipeRenderer.ts` exactly:
 * - Tile pitch: 2.5 m (half-tile 1.25 m)
 * - Central hub plate: 1.16 m x 1.16 m (half-extent 0.58 m), height 0.16 m
 * - Glowing hub core:  0.64 m x 0.64 m (half-extent 0.32 m), height 0.20 m
 * - Directional arms:  width 0.82 m (half-width 0.41 m), height 0.16 m, bitmask 0=N/-Z, 1=E/+X, 2=S/+Z, 3=W/-X
 * - Glowing arm ribs:  width 0.36 m (half-width 0.18 m), height 0.20 m
 * - Cool ground pockets sit in the four corners of each tile (`|lx| > 0.58 && |lz| > 0.58`)
 *   and on any unconnected sides of a heat pipe.
 *
 * Intentionally free of Three.js imports so browser runtime and `node:test` run the exact same math.
 */

import {
  CAPYTORIO_TILE_SIZE_CONST,
  capytorioGridToWorldXLite,
  capytorioGridToWorldZLite,
  worldToCapytorioGridXLite,
  worldToCapytorioGridZLite,
} from '../capytorio/CapytorioStateGuard';

export const HEAT_PIPE_HUB_HALF = 0.58;
export const HEAT_PIPE_CORE_HALF = 0.32;
export const HEAT_PIPE_ARM_HALF_WIDTH = 0.41;
export const HEAT_PIPE_ARM_GLOW_HALF_WIDTH = 0.18;
export const HEAT_PIPE_SURFACE_Y = 0.16;
export const HEAT_PIPE_CORE_SURFACE_Y = 0.20;
export const HEAT_PIPE_PAW_MARGIN = 0.095;

/** Below 110 C copper heat pipes feel safe/warm to walk on calmly; above 110 C paws recoil & hop. */
export const HEAT_PIPE_HOT_THRESHOLD_C = 110;
/** At 520 C+ (cherry-red/gold nuclear heat pipes) thermal urgency saturates at 1.0. */
export const HEAT_PIPE_SCORCH_TEMP_C = 520;
export const HEAT_PIPE_AMBIENT_FALLBACK_C = 15;

export interface HeatPipeTileInfo {
  isHeatPipe: boolean;
  temperatureC: number;
  neighborMask: number;
}

export type HeatPipeTileLookup = (
  gx: number,
  gz: number,
  out: HeatPipeTileInfo
) => boolean;

export interface FootThermalSample {
  /** True when the foot overlaps the physical copper hub or an active connecting arm. */
  isOnMetal: boolean;
  /** True when directly over the central glowing core or arm glow rib. */
  isOnGlowCore: boolean;
  /** True when touching metal above `HEAT_PIPE_HOT_THRESHOLD_C`. */
  isHot: boolean;
  /** Local surface elevation (0 for ground pocket, 0.16 for copper plate, 0.20 for glow rib). */
  surfaceY: number;
  /** Estimated foot contact temperature in Celsius. */
  temperatureC: number;
  /** Normalized paw burn urgency in [0..1] (0 = safe/cool, 1 = scorching hot). */
  heatDanger01: number;
  /** Outward unit-ish escape gradient pointing toward the nearest cool ground pocket. */
  escapeDirX: number;
  escapeDirZ: number;
}

export interface SafeFootPlacementResult {
  x: number;
  z: number;
  surfaceY: number;
  heatDanger01: number;
  temperatureC: number;
  isOnMetal: boolean;
  foundCoolPocket: boolean;
}

export function createHeatPipeTileInfoScratch(): HeatPipeTileInfo {
  return { isHeatPipe: false, temperatureC: HEAT_PIPE_AMBIENT_FALLBACK_C, neighborMask: 0 };
}

export function createFootThermalSampleScratch(): FootThermalSample {
  return {
    isOnMetal: false,
    isOnGlowCore: false,
    isHot: false,
    surfaceY: 0,
    temperatureC: HEAT_PIPE_AMBIENT_FALLBACK_C,
    heatDanger01: 0,
    escapeDirX: 0,
    escapeDirZ: 0,
  };
}

export function createSafeFootPlacementScratch(): SafeFootPlacementResult {
  return {
    x: 0,
    z: 0,
    surfaceY: 0,
    heatDanger01: 0,
    temperatureC: HEAT_PIPE_AMBIENT_FALLBACK_C,
    isOnMetal: false,
    foundCoolPocket: true,
  };
}

const _tileScratch: HeatPipeTileInfo = createHeatPipeTileInfoScratch();
const _candSampleScratch: FootThermalSample = createFootThermalSampleScratch();

// Deterministic 24-sample concentric search offsets around an ideal foot target (zero heap allocs)
const SEARCH_RINGS_RADII = [0.16, 0.30, 0.44] as const;
const SEARCH_ANGLES_PER_RING = 8;
const SEARCH_OFFSETS_X = new Float32Array(SEARCH_RINGS_RADII.length * SEARCH_ANGLES_PER_RING);
const SEARCH_OFFSETS_Z = new Float32Array(SEARCH_RINGS_RADII.length * SEARCH_ANGLES_PER_RING);
for (let r = 0; r < SEARCH_RINGS_RADII.length; r++) {
  const rad = SEARCH_RINGS_RADII[r];
  const angleOffset = (r % 2) * (Math.PI / SEARCH_ANGLES_PER_RING);
  for (let a = 0; a < SEARCH_ANGLES_PER_RING; a++) {
    const theta = angleOffset + (a / SEARCH_ANGLES_PER_RING) * Math.PI * 2;
    const idx = r * SEARCH_ANGLES_PER_RING + a;
    SEARCH_OFFSETS_X[idx] = Math.cos(theta) * rad;
    SEARCH_OFFSETS_Z[idx] = Math.sin(theta) * rad;
  }
}

/**
 * Evaluates exact metal contact, surface elevation, thermal danger [0..1], and escape gradient
 * for a single paw at world coordinates `(wx, wz)` inside a `heat_pipe` tile.
 */
export function evaluateHeatPipePointInTile(
  localX: number,
  localZ: number,
  temperatureC: number,
  neighborMask: number,
  pawMargin: number,
  out: FootThermalSample
): FootThermalSample {
  const absX = Math.abs(localX);
  const absZ = Math.abs(localZ);
  const hubLim = HEAT_PIPE_HUB_HALF + pawMargin;
  const armLim = HEAT_PIPE_ARM_HALF_WIDTH + pawMargin;

  let onMetal = false;
  let onCore = false;

  // 1. Central hub plate
  if (absX <= hubLim && absZ <= hubLim) {
    onMetal = true;
    if (absX <= HEAT_PIPE_CORE_HALF + pawMargin * 0.45 && absZ <= HEAT_PIPE_CORE_HALF + pawMargin * 0.45) {
      onCore = true;
    }
  }

  // 2. North arm (bit 0: -Z)
  if ((neighborMask & 1) !== 0 && absX <= armLim && localZ <= 0.05 && localZ >= -CAPYTORIO_TILE_SIZE_CONST * 0.5) {
    onMetal = true;
    if (absX <= HEAT_PIPE_ARM_GLOW_HALF_WIDTH + pawMargin * 0.4) onCore = true;
  }
  // 3. East arm (bit 1: +X)
  if ((neighborMask & 2) !== 0 && absZ <= armLim && localX >= -0.05 && localX <= CAPYTORIO_TILE_SIZE_CONST * 0.5) {
    onMetal = true;
    if (absZ <= HEAT_PIPE_ARM_GLOW_HALF_WIDTH + pawMargin * 0.4) onCore = true;
  }
  // 4. South arm (bit 2: +Z)
  if ((neighborMask & 4) !== 0 && absX <= armLim && localZ >= -0.05 && localZ <= CAPYTORIO_TILE_SIZE_CONST * 0.5) {
    onMetal = true;
    if (absX <= HEAT_PIPE_ARM_GLOW_HALF_WIDTH + pawMargin * 0.4) onCore = true;
  }
  // 5. West arm (bit 3: -X)
  if ((neighborMask & 8) !== 0 && absZ <= armLim && localX <= 0.05 && localX >= -CAPYTORIO_TILE_SIZE_CONST * 0.5) {
    onMetal = true;
    if (absZ <= HEAT_PIPE_ARM_GLOW_HALF_WIDTH + pawMargin * 0.4) onCore = true;
  }

  out.isOnMetal = onMetal;
  out.isOnGlowCore = onCore;

  if (!onMetal) {
    out.isHot = false;
    out.surfaceY = 0;
    out.temperatureC = HEAT_PIPE_AMBIENT_FALLBACK_C;
    out.heatDanger01 = 0;
    out.escapeDirX = 0;
    out.escapeDirZ = 0;
    return out;
  }

  out.surfaceY = onCore ? HEAT_PIPE_CORE_SURFACE_Y : HEAT_PIPE_SURFACE_Y;
  out.temperatureC = temperatureC;

  const rawDanger = (temperatureC - HEAT_PIPE_HOT_THRESHOLD_C) /
    (HEAT_PIPE_SCORCH_TEMP_C - HEAT_PIPE_HOT_THRESHOLD_C);
  const clampedDanger = rawDanger <= 0 ? 0 : rawDanger >= 1 ? 1 : rawDanger;
  // Glowing core is slightly hotter/more urgent than outer copper rim
  const coreBoost = onCore ? 1.0 : 0.86;
  out.heatDanger01 = Math.min(1, clampedDanger * coreBoost);
  out.isHot = out.heatDanger01 > 0.01;

  // Compute escape vector toward the nearest cool corner pocket of the tile (+/-0.96, +/-0.96)
  const cornerSignX = localX >= 0 ? 1 : -1;
  const cornerSignZ = localZ >= 0 ? 1 : -1;
  const targetCornerX = cornerSignX * 0.96;
  const targetCornerZ = cornerSignZ * 0.96;
  const ex = targetCornerX - localX;
  const ez = targetCornerZ - localZ;
  const eLen = Math.hypot(ex, ez);
  if (eLen > 1e-4) {
    out.escapeDirX = ex / eLen;
    out.escapeDirZ = ez / eLen;
  } else {
    out.escapeDirX = cornerSignX * 0.7071;
    out.escapeDirZ = cornerSignZ * 0.7071;
  }
  return out;
}

/**
 * Samples the heat-pipe thermal state and elevation at an arbitrary world point `(wx, wz)`.
 */
export function sampleFootThermalHazard(
  wx: number,
  wz: number,
  lookup: HeatPipeTileLookup | null,
  out: FootThermalSample,
  pawMargin: number = HEAT_PIPE_PAW_MARGIN
): FootThermalSample {
  if (!lookup) {
    out.isOnMetal = false;
    out.isOnGlowCore = false;
    out.isHot = false;
    out.surfaceY = 0;
    out.temperatureC = HEAT_PIPE_AMBIENT_FALLBACK_C;
    out.heatDanger01 = 0;
    out.escapeDirX = 0;
    out.escapeDirZ = 0;
    return out;
  }

  const gx = worldToCapytorioGridXLite(wx);
  const gz = worldToCapytorioGridZLite(wz);
  _tileScratch.isHeatPipe = false;
  _tileScratch.temperatureC = HEAT_PIPE_AMBIENT_FALLBACK_C;
  _tileScratch.neighborMask = 0;

  const found = lookup(gx, gz, _tileScratch);
  if (!found || !_tileScratch.isHeatPipe) {
    out.isOnMetal = false;
    out.isOnGlowCore = false;
    out.isHot = false;
    out.surfaceY = 0;
    out.temperatureC = HEAT_PIPE_AMBIENT_FALLBACK_C;
    out.heatDanger01 = 0;
    out.escapeDirX = 0;
    out.escapeDirZ = 0;
    return out;
  }

  const tileCenterX = capytorioGridToWorldXLite(gx);
  const tileCenterZ = capytorioGridToWorldZLite(gz);
  return evaluateHeatPipePointInTile(
    wx - tileCenterX,
    wz - tileCenterZ,
    _tileScratch.temperatureC,
    _tileScratch.neighborMask,
    pawMargin,
    out
  );
}

/**
 * Finds the safest reachable foot-placement spot near `(idealX, idealZ)` within anatomical reach
 * of the hip `(hipX, hipZ)` (`maxReachOffset`). Actively prefers cool floor pockets between
 * hot copper bars while avoiding bunching on top of other already-placed paws.
 */
export function findCoolestFootPlacement(
  idealX: number,
  idealZ: number,
  hipX: number,
  hipZ: number,
  maxHipReachPlanar: number,
  otherFeetX: Float32Array,
  otherFeetZ: Float32Array,
  selfFootIdx: number,
  lookup: HeatPipeTileLookup | null,
  out: SafeFootPlacementResult
): SafeFootPlacementResult {
  sampleFootThermalHazard(idealX, idealZ, lookup, _candSampleScratch);
  // Fast path: ideal anatomical foot spot is already completely cool!
  if (!_candSampleScratch.isHot) {
    out.x = idealX;
    out.z = idealZ;
    out.surfaceY = _candSampleScratch.surfaceY;
    out.heatDanger01 = 0;
    out.temperatureC = _candSampleScratch.temperatureC;
    out.isOnMetal = _candSampleScratch.isOnMetal;
    out.foundCoolPocket = true;
    return out;
  }

  const maxReachSq = maxHipReachPlanar * maxHipReachPlanar;
  let bestX = idealX;
  let bestZ = idealZ;
  let bestSurfaceY = _candSampleScratch.surfaceY;
  let bestDanger = _candSampleScratch.heatDanger01;
  let bestTemp = _candSampleScratch.temperatureC;
  let bestOnMetal = _candSampleScratch.isOnMetal;
  let bestScore = bestDanger * 14.0;

  // Test the escape-gradient point first plus 24 concentric ring candidates
  for (let i = -1; i < SEARCH_OFFSETS_X.length; i++) {
    let cx: number;
    let cz: number;
    if (i === -1) {
      cx = idealX + _candSampleScratch.escapeDirX * 0.34;
      cz = idealZ + _candSampleScratch.escapeDirZ * 0.34;
    } else {
      cx = idealX + SEARCH_OFFSETS_X[i];
      cz = idealZ + SEARCH_OFFSETS_Z[i];
    }

    const dhx = cx - hipX;
    const dhz = cz - hipZ;
    if (dhx * dhx + dhz * dhz > maxReachSq) continue;

    sampleFootThermalHazard(cx, cz, lookup, _candSampleScratch);
    const distFromIdeal = Math.hypot(cx - idealX, cz - idealZ);

    // Discourage stacking two paws onto the exact same spot
    let crowdPenalty = 0;
    for (let f = 0; f < 4; f++) {
      if (f === selfFootIdx) continue;
      const dFoot = Math.hypot(cx - otherFeetX[f], cz - otherFeetZ[f]);
      if (dFoot < 0.24) {
        crowdPenalty += (0.24 - dFoot) * 8.0;
      }
    }

    const score =
      _candSampleScratch.heatDanger01 * 14.0 +
      (_candSampleScratch.isOnGlowCore ? 1.5 : 0) +
      distFromIdeal * 1.45 +
      crowdPenalty;

    if (score < bestScore) {
      bestScore = score;
      bestX = cx;
      bestZ = cz;
      bestSurfaceY = _candSampleScratch.surfaceY;
      bestDanger = _candSampleScratch.heatDanger01;
      bestTemp = _candSampleScratch.temperatureC;
      bestOnMetal = _candSampleScratch.isOnMetal;
    }
  }

  out.x = bestX;
  out.z = bestZ;
  out.surfaceY = bestSurfaceY;
  out.heatDanger01 = bestDanger;
  out.temperatureC = bestTemp;
  out.isOnMetal = bestOnMetal;
  out.foundCoolPocket = bestDanger <= 0.01;
  return out;
}

/**
 * Evaluates a gentle horizontal steering/sidestep suggestion when the player stands still
 * over hot copper bars so the Capybara naturally hops/shifts into the nearest cool corner pocket.
 */
export function evaluateIdleHotPipeNudge(
  heroWx: number,
  heroWz: number,
  lookup: HeatPipeTileLookup | null,
  out: { nudgeX: number; nudgeZ: number; urgency01: number }
): boolean {
  out.nudgeX = 0;
  out.nudgeZ = 0;
  out.urgency01 = 0;
  if (!lookup) return false;

  sampleFootThermalHazard(heroWx, heroWz, lookup, _candSampleScratch, HEAT_PIPE_PAW_MARGIN + 0.14);
  if (!_candSampleScratch.isHot) return false;

  // Check if shifting slightly along the escape vector toward the nearest tile corner pocket is cool
  const stepDist = 0.55;
  const candX = heroWx + _candSampleScratch.escapeDirX * stepDist;
  const candZ = heroWz + _candSampleScratch.escapeDirZ * stepDist;
  const escapeX = _candSampleScratch.escapeDirX;
  const escapeZ = _candSampleScratch.escapeDirZ;
  const urgency = _candSampleScratch.heatDanger01;

  sampleFootThermalHazard(candX, candZ, lookup, _candSampleScratch, HEAT_PIPE_PAW_MARGIN);
  if (_candSampleScratch.heatDanger01 < urgency - 0.15) {
    out.nudgeX = escapeX;
    out.nudgeZ = escapeZ;
    out.urgency01 = urgency;
    return true;
  }
  return false;
}
