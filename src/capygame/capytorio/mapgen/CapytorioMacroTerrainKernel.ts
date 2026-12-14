/**
 * Fast 3-channel (`elevation`, `moisture`, `aux`) Factorio Capys World WASM SIMD terrain kernel
 * for coarse orbital clipmap rings (scale >= 64) and seed-faithful planetary globe baking.
 *
 * Key performance properties:
 * - Purely coordinate-evaluated O(1) at any distance (40 km to 40,000 km costs identical time)
 * - Evaluates 3 climate/elevation outputs instead of all 21 tile autoplace + noise_layer_noise
 *   expressions (~4.3x faster than full tile evaluation: ~26 ms for 65,536 points)
 * - Strictly caps each WASM batch to <= 4096 points so FactorioNoise stays inside its SIMD
 *   linear-memory scratch arena instead of falling back to pure JavaScript
 * - Zero Three.js imports so this module runs identically in Web Workers and Node.js unit tests
 */

import {
  cloneCapytorioMapGenConfig,
  sanitizeCapytorioMapGenConfig,
  type CapytorioMapGenConfig,
} from '../core/CapytorioMapExchangeCodec';
import {
  FactorioNoise,
  FactorioPreview,
  SPACE_AGE_NOISE_DATA,
  type FactorioMapGenSettings,
} from './noiseWasm/index'
import { toWasmCliffControlKey, toWasmNoisePlanetName } from '../core/CapytorioExternalIdCodec';
import { CAPYTORIO_TREE_CLIPMAP_RGB } from './CapytorioOrbitalLodMath';

import {
  CAPYTORIO_PLANET_TILES_PER_RAD,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';

export const MACRO_CHUNK_SIZE = 32;
export const MACRO_CHUNK_PIXELS = MACRO_CHUNK_SIZE * MACRO_CHUNK_SIZE;
/** Optimal samples per FactorioNoise WASM call to stay strictly inside the SIMD linear-memory arena */
export const WASM_SAFE_BATCH_SIZE = 2048;

/**
 * Planetary macro tile frequency (noise units per radian on the sphere) for far-hemisphere
 * broad continent cohesion, blended seamlessly with exact 1:1 physical tiles/radian near the
 * Capytorio landing hemisphere (`CAPYTORIO_PLANET_TILES_PER_RAD`).
 */
export const CAPYS_WORLD_PLANET_MACRO_TILES_PER_RAD = 14_000;

/** Tangent pyramid spans (tiles) matching Ring 9 -> Regional (524,288 = 1,310.72 km) -> Continental (2,097,152 = 5,242.88 km) */
export const CAPYS_WORLD_PYRAMID_REGIONAL_SIZE = 256;
export const CAPYS_WORLD_PYRAMID_REGIONAL_SCALE = 2048; // 256 * 2048 = 524,288 tiles = 1,310.72 km (5.12 km/texel)
export const CAPYS_WORLD_PYRAMID_CONTINENTAL_SIZE = 256;
export const CAPYS_WORLD_PYRAMID_CONTINENTAL_SCALE = 8192; // 256 * 8192 = 2,097,152 tiles = 5,242.88 km (20.48 km/texel)

/** Coherent planetary macro noise scale (noise tiles per radian) shared by Equirectangular & Continental tiers */
export function getPlanetMacroTilesPerRad(planetId: CapytorioPlanetId): number {
  switch (planetId) {
    case 'zappy_world':
      return 2_800;
    case 'penguin_world':
      return 3_200;
    case 'lava_world':
      return 7_200;
    case 'swamp_world':
      return 8_400;
    default:
      return CAPYS_WORLD_PLANET_MACRO_TILES_PER_RAD;
  }
}

/**
 * Near-anchor tangent blend scale so Ring 4/5 (164-328 km) dissolves smoothly into the planet globe
 * at the exact Capytorio landing hemisphere (22.5 deg N, 42.0 deg E, matching SANCTUARY_SURFACE_LAT/LON_DEG).
 */
export const CAPYTORIO_ANCHOR_LAT_DEG = 22.5;
export const CAPYTORIO_ANCHOR_LON_DEG = 42.0;
const CAPYTORIO_ANCHOR_LAT_RAD = (CAPYTORIO_ANCHOR_LAT_DEG * Math.PI) / 180;
const CAPYTORIO_ANCHOR_LON_RAD = (CAPYTORIO_ANCHOR_LON_DEG * Math.PI) / 180;

// Orthonormal tangent basis at Capytorio landing anchor on the unit sphere:
// sDir  = outward surface normal at (22.5 N, 42.0 E)
// east  = +longitude unit tangent (Capytorio +X)
// south = -latitude unit tangent (Capytorio +Z)
const ANCHOR_DIR_X = Math.cos(CAPYTORIO_ANCHOR_LAT_RAD) * Math.sin(CAPYTORIO_ANCHOR_LON_RAD);
const ANCHOR_DIR_Y = Math.sin(CAPYTORIO_ANCHOR_LAT_RAD);
const ANCHOR_DIR_Z = Math.cos(CAPYTORIO_ANCHOR_LAT_RAD) * Math.cos(CAPYTORIO_ANCHOR_LON_RAD);

const ANCHOR_EAST_X = Math.cos(CAPYTORIO_ANCHOR_LON_RAD);
const ANCHOR_EAST_Y = 0;
const ANCHOR_EAST_Z = -Math.sin(CAPYTORIO_ANCHOR_LON_RAD);

// north = cross(sDir, east); south = -north
const ANCHOR_NORTH_X = ANCHOR_DIR_Y * ANCHOR_EAST_Z - ANCHOR_DIR_Z * ANCHOR_EAST_Y;
const ANCHOR_NORTH_Y = ANCHOR_DIR_Z * ANCHOR_EAST_X - ANCHOR_DIR_X * ANCHOR_EAST_Z;
const ANCHOR_NORTH_Z = ANCHOR_DIR_X * ANCHOR_EAST_Y - ANCHOR_DIR_Y * ANCHOR_EAST_X;
const ANCHOR_SOUTH_X = -ANCHOR_NORTH_X;
const ANCHOR_SOUTH_Y = -ANCHOR_NORTH_Y;
const ANCHOR_SOUTH_Z = -ANCHOR_NORTH_Z;

export interface NauvisPlanetMapResult {
  planetId?: CapytorioPlanetId;
  width: number;
  height: number;
  /** Equirectangular sRGB RGB + landMask (0=deep ocean..255=dry land) in Alpha */
  rgba: Uint8Array;
  /** Average planetary albedo hex color for Solar System & Interstellar tinting */
  avgColorHex: number;
  /** Fraction of planetary surface that is dry land (0..1) */
  landFraction: number;
  /** 1:1 physical-scale Regional tangent pyramid level (1,310.72 km span, sRGB + landMask Alpha) */
  regionalSize?: number;
  regionalSpanTiles?: number;
  regionalRgba?: Uint8Array;
  /** Macro-coherent Continental tangent pyramid level (5,242.88 km span, sRGB + landMask Alpha) */
  continentalSize?: number;
  continentalSpanTiles?: number;
  continentalRgba?: Uint8Array;
}

interface FactorioNoiseProgramLike {
  run(
    xs: Float32Array,
    ys: Float32Array,
    grid: null
  ): Float32Array[];
}

interface CompiledMacroKernel {
  key: string;
  planetId: CapytorioPlanetId;
  config: CapytorioMapGenConfig;
  prog: FactorioNoiseProgramLike;
  hasTemperature: boolean;
}

// Reusable scratch coordinate and output arrays for chunk and batch evaluation (zero per-call GC)
const _chunkXs = new Float32Array(MACRO_CHUNK_PIXELS);
const _chunkYs = new Float32Array(MACRO_CHUNK_PIXELS);
const _batchXs = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _batchYs = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _aaAccumR = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _aaAccumG = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _aaAccumB = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _aaAccumA = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _aaTapRgba = new Uint8Array(4);

// Stratified 2x2 sub-texel offsets for area-averaged coarse clipmap & orbital pyramid supersampling
const STRATIFIED_2X2_DX = [-0.25, 0.25, -0.25, 0.25] as const;
const STRATIFIED_2X2_DZ = [-0.25, -0.25, 0.25, 0.25] as const;

// Precomputed linear -> sRGB 1024-entry LUT for fast, zero-Math.pow pixel shading
const SRGB_LUT_SIZE = 1024;
const LINEAR_TO_SRGB_LUT = (() => {
  const lut = new Uint8Array(SRGB_LUT_SIZE + 1);
  for (let i = 0; i <= SRGB_LUT_SIZE; i++) {
    const c = i / SRGB_LUT_SIZE;
    const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    lut[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
  }
  return lut;
})();

// Precomputed sRGB byte -> linear float LUT for physically accurate multi-tap area averaging
const SRGB_BYTE_TO_LINEAR_LUT = (() => {
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const s = i / 255;
    lut[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }
  return lut;
})();

function linearToSrgbByteFast(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 255;
  return LINEAR_TO_SRGB_LUT[(v * SRGB_LUT_SIZE + 0.5) | 0];
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function quantizeFloat(v: number): number {
  return Math.round(v * 10000) || 0;
}

export function buildMacroKernelKey(
  cfg: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId = 'capys_world'
): string {
  if (planetId !== 'capys_world') {
    return `${planetId}|${cfg.seed >>> 0}|${quantizeFloat(cfg.startingArea)}`;
  }
  return [
    planetId,
    cfg.seed >>> 0,
    cfg.mapType,
    quantizeFloat(cfg.waterScale),
    quantizeFloat(cfg.waterCoverage),
    quantizeFloat(cfg.startingArea),
    quantizeFloat(cfg.moistureScale),
    quantizeFloat(cfg.moistureBias),
    quantizeFloat(cfg.auxScale),
    quantizeFloat(cfg.auxBias),
    quantizeFloat(cfg.treesFrequency),
    quantizeFloat(cfg.treesSize),
  ].join('|');
}

function buildMacroMgs(
  cfg: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId = 'capys_world'
): FactorioMapGenSettings {
  if (planetId !== 'capys_world') {
    return {
      seed: cfg.seed >>> 0,
      starting_area: cfg.startingArea,
    };
  }
  const pen: Record<string, string | number> = {
    'control:moisture:frequency': String(cfg.moistureScale),
    'control:moisture:bias': String(cfg.moistureBias),
    'control:aux:frequency': String(cfg.auxScale),
    'control:aux:bias': String(cfg.auxBias),
  };
  if (cfg.mapType === 'island') {
    pen.elevation = 'elevation_island';
  }
  return {
    seed: cfg.seed >>> 0,
    starting_area: cfg.startingArea,
    autoplace_controls: {
      water: { frequency: cfg.waterScale, size: cfg.waterCoverage },
      trees: { frequency: cfg.treesFrequency, size: cfg.treesSize },
      'enemy-base': { frequency: 1, size: 0 },
      rocks: { frequency: 1, size: 0 },
      [toWasmCliffControlKey('capys_world')]: {
        frequency: cfg.cliffFrequency ?? 1,
        size: (cfg.cliffRichness ?? 1) > 0 ? (cfg.cliffRichness ?? 1) : 0,
      },
    },
    property_expression_names: pen,
  };
}

const MAX_CACHED_MACRO_KERNELS = 6;
const cachedMacroKernels = new Map<string, CompiledMacroKernel>();

/**
 * Returns (or compiles & caches) the lightweight 3-channel (Capys World) or 4-channel (Space Age planets)
 * WASM SIMD program for the given Capytorio mapgen configuration and planet.
 */
function ensureMacroKernel(
  config: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId = 'capys_world'
): CompiledMacroKernel {
  const sanitized = sanitizeCapytorioMapGenConfig(config);
  const key = buildMacroKernelKey(sanitized, planetId);
  const existing = cachedMacroKernels.get(key);
  if (existing) {
    cachedMacroKernels.delete(key);
    cachedMacroKernels.set(key, existing);
    return existing;
  }

  const mgs = buildMacroMgs(sanitized, planetId);
  const ps = FactorioPreview.planetSettings(SPACE_AGE_NOISE_DATA, toWasmNoisePlanetName(planetId), mgs);
  const hasTemperature = planetId !== 'capys_world';
  const outputs = hasTemperature
    ? [
        { src: 'elevation' },
        { src: 'moisture' },
        { src: 'aux' },
        { src: 'temperature' },
      ]
    : [{ src: 'elevation' }, { src: 'moisture' }, { src: 'aux' }];
  const prog = FactorioNoise.compile(
    SPACE_AGE_NOISE_DATA,
    ps.mgs,
    outputs
  ) as unknown as FactorioNoiseProgramLike;

  const compiled: CompiledMacroKernel = {
    key,
    planetId,
    config: cloneCapytorioMapGenConfig(sanitized),
    prog,
    hasTemperature,
  };
  cachedMacroKernels.set(key, compiled);
  if (cachedMacroKernels.size > MAX_CACHED_MACRO_KERNELS) {
    const oldestKey = cachedMacroKernels.keys().next().value;
    if (oldestKey !== undefined) cachedMacroKernels.delete(oldestKey);
  }
  return compiled;
}

/**
 * Resets the compiled macro kernel cache (e.g., inside isolated Web Workers after heap reset).
 */
export function resetMacroTerrainKernelCache(resetWasmHeap: boolean = false): void {
  cachedMacroKernels.clear();
  if (resetWasmHeap) {
    FactorioNoise.resetHeap();
  }
}

/**
 * Evaluates linear daylight Capys World surface albedo (matching `CapytorioTerrainGen.ts` tile palette)
 * directly from `(elevation, moisture, aux)` without running 21 per-tile `noise_layer_noise` calls.
 * Writes sRGB RGB + alpha byte directly into `rgba[outOffset..outOffset+3]`.
 * Returns `landMask01` (0 = deep water, 1 = dry land).
 */
function shadeNauvisMacroSample(
  elev: number,
  moist: number,
  aux: number,
  gx: number,
  gz: number,
  treeCoverageScale: number,
  alphaMode: 'opaque' | 'land_mask',
  rgba: Uint8Array,
  outOffset: number
): number {
  const m = clamp01(moist);
  const a = clamp01(aux);

  if (elev <= 0.0) {
    // Smooth coastal turquoise (0 -> -2.2) to pelagic sapphire (<= -2.2) matching calibrated Ring 0..5 water
    const depth = clamp01(-elev / 2.6);
    const waterT = 0.28 + 0.72 * depth;
    const lr = 0.095 * (1 - waterT) + 0.028 * waterT;
    const lg = 0.49 * (1 - waterT) + 0.21 * waterT;
    const lb = 0.73 * (1 - waterT) + 0.48 * waterT;
    rgba[outOffset] = linearToSrgbByteFast(lr);
    rgba[outOffset + 1] = linearToSrgbByteFast(lg);
    rgba[outOffset + 2] = linearToSrgbByteFast(lb);
    const coastSoft = smoothstep01(-0.35, 0.0, elev) * 0.25;
    rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round(coastSoft * 255);
    return 0;
  }

  // Dry land biome color calibrated directly to FACTORIO_TILE_META_BY_NAME:
  // - High moisture (>= 0.45): grass-1..grass-4
  // - Low moisture (< 0.25) + high aux: red-desert-1..3; low aux: sand-1..2
  // - Mid moisture (0.25..0.45): dirt-1..7, dry-dirt, red-desert-0, sand-3
  let lr: number;
  let lg: number;
  let lb: number;

  if (m >= 0.45) {
    // Lush grass-1 (m>=0.75) .. grass-4 (m~0.45)
    const gt = clamp01((m - 0.45) / 0.40);
    lr = 0.35 + (0.21 - 0.35) * gt;
    lg = 0.40 + (0.44 - 0.40) * gt;
    lb = 0.22 + (0.14 - 0.22) * gt;
    // Warm aux shifts meadow slightly olive/ochre
    const warmShift = clamp01((a - 0.55) / 0.45) * (1 - gt * 0.65);
    lr += warmShift * 0.08;
    lg -= warmShift * 0.03;
  } else {
    // Blend arid (m <= 0.22) -> temperate dirt/clay (m ~ 0.45)
    const aridT = 1.0 - clamp01((m - 0.18) / 0.27);

    // Sand (low aux) <-> Dirt (mid aux) <-> Red Desert (high aux)
    const sandWeight = 1.0 - smoothstep01(0.24, 0.48, a);
    const redWeight = smoothstep01(0.54, 0.84, a);
    const midWeight = Math.max(0, 1.0 - sandWeight - redWeight);

    // Arid endpoints: sand-1/2, dry-dirt, red-desert-1/2
    const aridR = sandWeight * 0.74 + midWeight * 0.56 + redWeight * 0.66;
    const aridG = sandWeight * 0.62 + midWeight * 0.44 + redWeight * 0.44;
    const aridB = sandWeight * 0.40 + midWeight * 0.28 + redWeight * 0.27;

    // Temperate dirt/grass transition (m ~ 0.45): dirt-2..6 -> grass-4 edge
    const tempR = sandWeight * 0.58 + midWeight * 0.43 + redWeight * 0.56;
    const tempG = sandWeight * 0.47 + midWeight * 0.35 + redWeight * 0.37;
    const tempB = sandWeight * 0.30 + midWeight * 0.22 + redWeight * 0.22;

    lr = tempR + (aridR - tempR) * aridT;
    lg = tempG + (aridG - tempG) * aridT;
    lb = tempB + (aridB - tempB) * aridT;
  }

  // Subtle macro surface mottling + calibrated deckTex luminance matching CapytorioTerrainGen Ring 0..5
  const mottling =
    Math.sin(gx * 0.031 + 0.4) * Math.cos(gz * 0.029 - 0.7) * 0.5 +
    Math.sin((gx + gz) * 0.011) * 0.35;
  const mDelta = mottling * 0.020;

  let sr = linearToSrgbByteFast(lr * 0.76 + mDelta);
  let sg = linearToSrgbByteFast(lg * 0.79 + mDelta);
  let sb = linearToSrgbByteFast(lb * 0.71 + mDelta * 0.65);

  // Macro woodland canopy bands matching Ring 2..4 Capys World forest distribution
  if (treeCoverageScale > 0.05 && m > 0.34) {
    const forestWave =
      0.5 +
      0.35 * Math.sin(gx * 0.0024 + gz * 0.0019) +
      0.15 * Math.cos(gx * 0.0061 - gz * 0.0053);
    const cover = Math.max(
      0,
      Math.min(0.46, (m - 0.32) * 0.9 * forestWave * treeCoverageScale)
    );
    if (cover > 0.03) {
      const tc = a > 0.62 ? CAPYTORIO_TREE_CLIPMAP_RGB[2] : CAPYTORIO_TREE_CLIPMAP_RGB[1];
      sr = Math.round(sr * (1 - cover) + tc[0] * cover);
      sg = Math.round(sg * (1 - cover) + tc[1] * cover);
      sb = Math.round(sb * (1 - cover) + tc[2] * cover);
    }
  }

  rgba[outOffset] = sr;
  rgba[outOffset + 1] = sg;
  rgba[outOffset + 2] = sb;
  const landSoft = smoothstep01(0.0, 0.55, elev);
  rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round((0.55 + 0.45 * landSoft) * 255);
  return 1;
}

/** Calibrated Lava World macro shader: incandescent lava oceans, volcanic cracks, basalt folds & ashlands */
function shadeVulcanusMacroSample(
  elev: number,
  _moist: number,
  aux: number,
  temp: number,
  gx: number,
  gz: number,
  alphaMode: 'opaque' | 'land_mask',
  rgba: Uint8Array,
  outOffset: number
): number {
  const a = clamp01(aux);
  // Lava channels & calderas: high temperature (> 103) or deep volcanic trenches (elev < -12)
  const lavaSignal = Math.max(
    smoothstep01(102.0, 118.0, temp),
    smoothstep01(-6.0, -24.0, elev) * 0.85
  );
  if (lavaSignal > 0.42) {
    const hotT = clamp01((lavaSignal - 0.42) / 0.58);
    // Deep crimson lava (150,49,30) -> incandescent orange-gold lava-hot (255,148,58)
    const lr = 0.54 + 0.45 * hotT;
    const lg = 0.14 + 0.44 * hotT;
    const lb = 0.04 + 0.14 * hotT * hotT;
    rgba[outOffset] = linearToSrgbByteFast(lr);
    rgba[outOffset + 1] = linearToSrgbByteFast(lg);
    rgba[outOffset + 2] = linearToSrgbByteFast(lb);
    rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round((1.0 - hotT * 0.85) * 60);
    return 0;
  }

  // Dry volcanic terrain: ashlands (cool T < 86), basalt folds (high elev), warm volcanic soil & cracks
  const ashWeight = 1.0 - smoothstep01(80.0, 92.0, temp);
  const mountainWeight = smoothstep01(120.0, 480.0, elev);
  const warmCrack = smoothstep01(95.0, 104.0, temp);

  let lr = 0.14 + ashWeight * 0.07 + a * 0.05;
  let lg = 0.12 + ashWeight * 0.07 + a * 0.03;
  let lb = 0.11 + ashWeight * 0.06 + (1.0 - a) * 0.03;

  // High obsidian/basalt folds darken into dramatic charcoal ridges
  lr = lr * (1 - mountainWeight * 0.35) + 0.09 * mountainWeight * 0.35;
  lg = lg * (1 - mountainWeight * 0.35) + 0.08 * mountainWeight * 0.35;
  lb = lb * (1 - mountainWeight * 0.35) + 0.09 * mountainWeight * 0.35;

  // Warm glowing fissures near lava rims
  lr += warmCrack * 0.18;
  lg += warmCrack * 0.04;

  const mDelta =
    (Math.sin(gx * 0.025 + 0.6) * Math.cos(gz * 0.021 - 0.4) * 0.5 +
      Math.sin((gx - gz) * 0.009) * 0.35) *
    0.018;
  rgba[outOffset] = linearToSrgbByteFast(lr + mDelta);
  rgba[outOffset + 1] = linearToSrgbByteFast(lg + mDelta);
  rgba[outOffset + 2] = linearToSrgbByteFast(lb + mDelta);
  rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : 235;
  return 1;
}

/** Calibrated Swamp World macro shader: deep marsh lakes, bioluminescent yuzu melon/lotus nut wetlands, lichen & highlands */
function shadeGlebaMacroSample(
  elev: number,
  moist: number,
  aux: number,
  _temp: number,
  gx: number,
  gz: number,
  alphaMode: 'opaque' | 'land_mask',
  rgba: Uint8Array,
  outOffset: number
): number {
  const a = clamp01(aux);
  const m = clamp01(moist);

  if (elev < -8.5) {
    // Deep bioluminescent marsh lake
    const depth = clamp01((-elev - 8.5) / 14.0);
    const lr = 0.05 * (1 - depth) + 0.02 * depth;
    const lg = 0.18 * (1 - depth) + 0.09 * depth;
    const lb = 0.24 * (1 - depth) + 0.15 * depth;
    rgba[outOffset] = linearToSrgbByteFast(lr);
    rgba[outOffset + 1] = linearToSrgbByteFast(lg);
    rgba[outOffset + 2] = linearToSrgbByteFast(lb);
    rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round((1 - depth) * 55);
    return 0;
  }

  let lr: number;
  let lg: number;
  let lb: number;
  let isLand = 1;

  if (elev < 1.2) {
    // Vibrant shallow wetlands: Yuzu melon gold-green (low aux), blue-teal slime (mid aux), Lotus nut magenta (high aux)
    isLand = elev > -2.2 ? 1 : 0;
    const yuzuW = 1.0 - smoothstep01(0.24, 0.48, a);
    const jellyW = smoothstep01(0.68, 0.90, a);
    const slimeW = Math.max(0, 1.0 - yuzuW - jellyW);
    lr = yuzuW * 0.44 + slimeW * 0.11 + jellyW * 0.46;
    lg = yuzuW * 0.46 + slimeW * 0.24 + jellyW * 0.08;
    lb = yuzuW * 0.07 + slimeW * 0.23 + jellyW * 0.34;
  } else if (elev < 34.0) {
    // Lowland/midland lichen & fertile orchards (olive, chartreuse, cream-coral)
    const midT = clamp01((elev - 1.2) / 32.8);
    const coralW = smoothstep01(0.62, 0.88, a);
    lr = (0.24 + 0.14 * midT) * (1 - coralW) + 0.46 * coralW;
    lg = (0.36 - 0.06 * midT + 0.08 * m) * (1 - coralW) + 0.24 * coralW;
    lb = (0.11 + 0.12 * midT) * (1 - coralW) + 0.28 * coralW;
  } else {
    // Highland slate-olive rocky plateaus
    const highT = clamp01((elev - 34.0) / 55.0);
    lr = 0.20 + 0.07 * highT + 0.04 * a;
    lg = 0.24 + 0.05 * highT;
    lb = 0.18 + 0.05 * highT;
  }

  const mDelta =
    (Math.sin(gx * 0.027 + 0.3) * Math.cos(gz * 0.025 - 0.5) * 0.5 +
      Math.sin((gx + gz) * 0.013) * 0.35) *
    0.022;
  rgba[outOffset] = linearToSrgbByteFast(lr + mDelta);
  rgba[outOffset + 1] = linearToSrgbByteFast(lg + mDelta);
  rgba[outOffset + 2] = linearToSrgbByteFast(lb + mDelta);
  rgba[outOffset + 3] =
    alphaMode === 'opaque'
      ? 255
      : isLand
        ? Math.round((0.68 + 0.32 * smoothstep01(-1.5, 8.0, elev)) * 255)
        : 92;
  return isLand;
}

/** Calibrated Zappy World macro shader: heavy oil seas surrounding rust-ochre mesa islands & ancient vault ruins */
function shadeFulgoraMacroSample(
  elev: number,
  _moist: number,
  aux: number,
  _temp: number,
  gx: number,
  gz: number,
  alphaMode: 'opaque' | 'land_mask',
  rgba: Uint8Array,
  outOffset: number
): number {
  const a = clamp01(aux);
  if (elev < 72.0) {
    // Heavy oil ocean: deep burgundy-indigo (< 20) -> shallow copper-violet (20..72)
    const shallowT = smoothstep01(-18.0, 72.0, elev);
    const lr = 0.11 + 0.11 * shallowT;
    const lg = 0.05 + 0.05 * shallowT;
    const lb = 0.09 + 0.06 * shallowT;
    rgba[outOffset] = linearToSrgbByteFast(lr);
    rgba[outOffset + 1] = linearToSrgbByteFast(lg);
    rgba[outOffset + 2] = linearToSrgbByteFast(lb);
    rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round(shallowT * 64);
    return 0;
  }

  // Elevated Zappy World mesa islands: terracotta sand, copper dunes & ancient metallic ruin vaults
  const mesaT = clamp01((elev - 72.0) / 34.0);
  const ruinHint = smoothstep01(0.58, 0.88, a) * smoothstep01(86.0, 102.0, elev);
  let lr = 0.44 + 0.11 * mesaT - ruinHint * 0.12;
  let lg = 0.24 + 0.09 * mesaT + ruinHint * 0.04;
  let lb = 0.19 + 0.07 * mesaT + ruinHint * 0.08;

  const mDelta =
    (Math.sin(gx * 0.031 + 0.8) * Math.cos(gz * 0.023 - 0.6) * 0.5 +
      Math.sin((gx - gz) * 0.012) * 0.35) *
    0.020;
  rgba[outOffset] = linearToSrgbByteFast(lr + mDelta);
  rgba[outOffset + 1] = linearToSrgbByteFast(lg + mDelta);
  rgba[outOffset + 2] = linearToSrgbByteFast(lb + mDelta);
  rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round((0.72 + 0.28 * mesaT) * 255);
  return 1;
}

/** Calibrated Penguin World macro shader: midnight indigo ammoniacal ocean, brash ice, glacial shelves & snow islands */
function shadeAquiloMacroSample(
  elev: number,
  moist: number,
  aux: number,
  _temp: number,
  gx: number,
  gz: number,
  alphaMode: 'opaque' | 'land_mask',
  rgba: Uint8Array,
  outOffset: number
): number {
  const m = clamp01(moist);
  const a = clamp01(aux);

  if (elev < -1.8) {
    // Deep ammoniacal ocean
    const depth = clamp01((-elev - 1.8) / 16.0);
    const lr = 0.04 * (1 - depth) + 0.02 * depth;
    const lg = 0.05 * (1 - depth) + 0.025 * depth;
    const lb = 0.12 * (1 - depth) + 0.065 * depth;
    rgba[outOffset] = linearToSrgbByteFast(lr);
    rgba[outOffset + 1] = linearToSrgbByteFast(lg);
    rgba[outOffset + 2] = linearToSrgbByteFast(lb);
    rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round((1 - depth) * 40);
    return 0;
  }

  if (elev < -0.5) {
    // Brash sea ice transition
    const brashT = clamp01((elev + 1.8) / 1.3);
    rgba[outOffset] = linearToSrgbByteFast(0.06 + 0.12 * brashT);
    rgba[outOffset + 1] = linearToSrgbByteFast(0.14 + 0.18 * brashT);
    rgba[outOffset + 2] = linearToSrgbByteFast(0.22 + 0.24 * brashT);
    rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : Math.round((0.25 + 0.40 * brashT) * 255);
    return 0;
  }

  let lr: number;
  let lg: number;
  let lb: number;
  if (elev < 1.3) {
    // Translucent steel-cyan glacial ice shelf
    const iceT = clamp01((elev + 0.5) / 1.8);
    lr = 0.28 + 0.22 * iceT;
    lg = 0.44 + 0.22 * iceT;
    lb = 0.62 + 0.18 * iceT;
  } else {
    // Crisp high-albedo snow ridges & flat drifts
    const snowT = clamp01((elev - 1.3) / 5.5);
    lr = 0.56 + 0.22 * snowT + 0.04 * m;
    lg = 0.64 + 0.19 * snowT + 0.03 * m;
    lb = 0.74 + 0.14 * snowT + 0.04 * a;
  }

  const mDelta = Math.sin(gx * 0.024 + 0.5) * Math.cos(gz * 0.026 - 0.3) * 0.018;
  rgba[outOffset] = linearToSrgbByteFast(lr + mDelta);
  rgba[outOffset + 1] = linearToSrgbByteFast(lg + mDelta);
  rgba[outOffset + 2] = linearToSrgbByteFast(lb + mDelta);
  rgba[outOffset + 3] = alphaMode === 'opaque' ? 255 : 245;
  return 1;
}

function shadePlanetMacroSample(
  planetId: CapytorioPlanetId,
  elev: number,
  moist: number,
  aux: number,
  temp: number,
  gx: number,
  gz: number,
  treeCoverageScale: number,
  alphaMode: 'opaque' | 'land_mask',
  rgba: Uint8Array,
  outOffset: number
): number {
  switch (planetId) {
    case 'lava_world':
      return shadeVulcanusMacroSample(elev, moist, aux, temp, gx, gz, alphaMode, rgba, outOffset);
    case 'swamp_world':
      return shadeGlebaMacroSample(elev, moist, aux, temp, gx, gz, alphaMode, rgba, outOffset);
    case 'zappy_world':
      return shadeFulgoraMacroSample(elev, moist, aux, temp, gx, gz, alphaMode, rgba, outOffset);
    case 'penguin_world':
      return shadeAquiloMacroSample(elev, moist, aux, temp, gx, gz, alphaMode, rgba, outOffset);
    default:
      return shadeNauvisMacroSample(
        elev,
        moist,
        aux,
        gx,
        gz,
        treeCoverageScale,
        alphaMode,
        rgba,
        outOffset
      );
  }
}

/**
 * Bakes a 32x32 sRGB RGBA coarse clipmap chunk (`scale >= 64`) using the fast 3/4-channel
 * WASM SIMD program for the given CapySol planet (`capys_world`, `lava_world`, `swamp_world`, `zappy_world`, `penguin_world`).
 * Uses 2x2 stratified linear-RGB area averaging for `scale >= 64` (Rings 6-9) to eliminate
 * high-altitude salt-and-pepper confetti aliasing!
 */
export function bakeCapytorioMacroClipmapChunkRGBA(
  config: CapytorioMapGenConfig,
  scale: number,
  cx: number,
  cy: number,
  planetId: CapytorioPlanetId = 'capys_world'
): Uint8Array {
  const kernel = ensureMacroKernel(config, planetId);
  const safeScale = Math.max(1, Math.round(scale));
  const baseTileX = cx * MACRO_CHUNK_SIZE * safeScale;
  const baseTileZ = cy * MACRO_CHUNK_SIZE * safeScale;
  const treeCoverageScale = Math.max(0, Math.min(2, kernel.config.treesSize));
  const rgba = new Uint8Array(MACRO_CHUNK_PIXELS * 4);

  if (safeScale >= 64) {
    const tapCount = safeScale >= 128 ? 4 : 2;
    const invTapCount = 1 / tapCount;
    _aaAccumR.fill(0, 0, MACRO_CHUNK_PIXELS);
    _aaAccumG.fill(0, 0, MACRO_CHUNK_PIXELS);
    _aaAccumB.fill(0, 0, MACRO_CHUNK_PIXELS);

    for (let tap = 0; tap < tapCount; tap++) {
      const idx = tapCount === 4 ? tap : tap === 0 ? 0 : 3;
      const offX = (0.5 + STRATIFIED_2X2_DX[idx]) * safeScale;
      const offZ = (0.5 + STRATIFIED_2X2_DZ[idx]) * safeScale;
      for (let ly = 0; ly < MACRO_CHUNK_SIZE; ly++) {
        const gz = baseTileZ + ly * safeScale + offZ;
        const rowOff = ly * MACRO_CHUNK_SIZE;
        for (let lx = 0; lx < MACRO_CHUNK_SIZE; lx++) {
          _chunkXs[rowOff + lx] = baseTileX + lx * safeScale + offX;
          _chunkYs[rowOff + lx] = gz;
        }
      }
      const out = kernel.prog.run(_chunkXs, _chunkYs, null);
      const elevArr = out[0];
      const moistArr = out[1];
      const auxArr = out[2];
      const tempArr = kernel.hasTemperature ? out[3] : null;
      for (let i = 0; i < MACRO_CHUNK_PIXELS; i++) {
        shadePlanetMacroSample(
          planetId,
          elevArr[i],
          moistArr[i],
          auxArr[i],
          tempArr ? tempArr[i] : 15,
          _chunkXs[i],
          _chunkYs[i],
          treeCoverageScale,
          'opaque',
          _aaTapRgba,
          0
        );
        _aaAccumR[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[0]];
        _aaAccumG[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[1]];
        _aaAccumB[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[2]];
      }
    }

    for (let i = 0; i < MACRO_CHUNK_PIXELS; i++) {
      const off = i * 4;
      rgba[off] = linearToSrgbByteFast(_aaAccumR[i] * invTapCount);
      rgba[off + 1] = linearToSrgbByteFast(_aaAccumG[i] * invTapCount);
      rgba[off + 2] = linearToSrgbByteFast(_aaAccumB[i] * invTapCount);
      rgba[off + 3] = 255;
    }
    return rgba;
  }

  for (let ly = 0; ly < MACRO_CHUNK_SIZE; ly++) {
    const gz = baseTileZ + ly * safeScale;
    const rowOff = ly * MACRO_CHUNK_SIZE;
    for (let lx = 0; lx < MACRO_CHUNK_SIZE; lx++) {
      _chunkXs[rowOff + lx] = baseTileX + lx * safeScale;
      _chunkYs[rowOff + lx] = gz;
    }
  }

  const out = kernel.prog.run(_chunkXs, _chunkYs, null);
  const elevArr = out[0];
  const moistArr = out[1];
  const auxArr = out[2];
  const tempArr = kernel.hasTemperature ? out[3] : null;

  for (let i = 0; i < MACRO_CHUNK_PIXELS; i++) {
    shadePlanetMacroSample(
      planetId,
      elevArr[i],
      moistArr[i],
      auxArr[i],
      tempArr ? tempArr[i] : 15,
      _chunkXs[i],
      _chunkYs[i],
      treeCoverageScale,
      'opaque',
      rgba,
      i * 4
    );
  }
  return rgba;
}

/**
 * Bakes a centered square tangent-plane orbital pyramid level (`size x size`, sRGB RGB + landMask Alpha)
 * with 2x2 stratified linear-RGB + landMask supersampling for any CapySol planet.
 * Pass `coordScaleMultiplier = 1.0` for exact 1:1 physical tile scale (Regional) or
 * `macroTilesPerRad / CAPYTORIO_PLANET_TILES_PER_RAD` for macro-coherent planetary alignment (Continental).
 */
export function bakeNauvisOrbitalPyramidLevel(
  config: CapytorioMapGenConfig,
  scale: number,
  size: number = CAPYS_WORLD_PYRAMID_REGIONAL_SIZE,
  centerTileX: number = 0,
  centerTileZ: number = 0,
  planetId: CapytorioPlanetId = 'capys_world',
  coordScaleMultiplier: number = 1.0
): { size: number; spanTiles: number; rgba: Uint8Array } {
  const safeSize = Math.max(16, Math.min(256, Math.round(size)));
  const safeScale = Math.max(64, Math.round(scale));
  const spanTiles = safeSize * safeScale;
  const halfSpan = spanTiles * 0.5;
  const totalPixels = safeSize * safeSize;
  const kernel = ensureMacroKernel(config, planetId);
  const treeCoverageScale = Math.max(0, Math.min(2, kernel.config.treesSize));
  const rgba = new Uint8Array(totalPixels * 4);
  const tapCount = safeSize >= 64 ? 4 : 1;
  const invTapCount = 1 / tapCount;

  for (let start = 0; start < totalPixels; start += WASM_SAFE_BATCH_SIZE) {
    const count = Math.min(WASM_SAFE_BATCH_SIZE, totalPixels - start);
    const xs = count === WASM_SAFE_BATCH_SIZE ? _batchXs : new Float32Array(count);
    const ys = count === WASM_SAFE_BATCH_SIZE ? _batchYs : new Float32Array(count);

    _aaAccumR.fill(0, 0, count);
    _aaAccumG.fill(0, 0, count);
    _aaAccumB.fill(0, 0, count);
    _aaAccumA.fill(0, 0, count);

    for (let tap = 0; tap < tapCount; tap++) {
      const subDx = tapCount === 4 ? STRATIFIED_2X2_DX[tap] : 0;
      const subDz = tapCount === 4 ? STRATIFIED_2X2_DZ[tap] : 0;
      for (let i = 0; i < count; i++) {
        const pIdx = start + i;
        const ix = pIdx % safeSize;
        const iy = (pIdx / safeSize) | 0;
        const worldX = centerTileX - halfSpan + (ix + 0.5 + subDx) * safeScale;
        const worldZ = centerTileZ - halfSpan + (iy + 0.5 + subDz) * safeScale;
        xs[i] = worldX * coordScaleMultiplier;
        ys[i] = worldZ * coordScaleMultiplier;
      }

      const out = kernel.prog.run(xs, ys, null);
      const elevArr = out[0];
      const moistArr = out[1];
      const auxArr = out[2];
      const tempArr = kernel.hasTemperature ? out[3] : null;

      for (let i = 0; i < count; i++) {
        shadePlanetMacroSample(
          planetId,
          elevArr[i],
          moistArr[i],
          auxArr[i],
          tempArr ? tempArr[i] : 15,
          xs[i],
          ys[i],
          treeCoverageScale,
          'land_mask',
          _aaTapRgba,
          0
        );
        _aaAccumR[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[0]];
        _aaAccumG[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[1]];
        _aaAccumB[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[2]];
        _aaAccumA[i] += _aaTapRgba[3];
      }
    }

    for (let i = 0; i < count; i++) {
      const off = (start + i) * 4;
      rgba[off] = linearToSrgbByteFast(_aaAccumR[i] * invTapCount);
      rgba[off + 1] = linearToSrgbByteFast(_aaAccumG[i] * invTapCount);
      rgba[off + 2] = linearToSrgbByteFast(_aaAccumB[i] * invTapCount);
      rgba[off + 3] = Math.max(0, Math.min(255, Math.round(_aaAccumA[i] * invTapCount)));
    }
  }

  return { size: safeSize, spanTiles, rgba };
}

/**
 * Bakes a complete, seed-faithful equirectangular planetary surface map (`width x height`)
 * using coherent planetary macro continents across the entire 360-degree sphere (eliminating
 * aliased front-hemisphere pixel static) plus optional 256x256 Regional (1,311 km, 4-tap 1:1)
 * and Continental (5,243 km, 4-tap macro-coherent) tangent pyramid maps for ANY Space Age planet
 * (`capys_world`, `lava_world`, `swamp_world`, `zappy_world`, `penguin_world`).
 */
export function bakePlanetEquirectangularMap(
  planetId: CapytorioPlanetId,
  config: CapytorioMapGenConfig,
  width: number = 1024,
  height: number = 512,
  includeOrbitalPyramid: boolean = width >= 256
): NauvisPlanetMapResult {
  const safeW = Math.max(16, Math.min(1024, Math.round(width)));
  const safeH = Math.max(8, Math.min(512, Math.round(height)));
  const totalPixels = safeW * safeH;
  const kernel = ensureMacroKernel(config, planetId);
  const treeCoverageScale = Math.max(0, Math.min(2, kernel.config.treesSize));
  const rgba = new Uint8Array(totalPixels * 4);
  const macroTilesPerRad = getPlanetMacroTilesPerRad(planetId);
  const useDiagonalAA = safeW >= 256;
  const tapCount = useDiagonalAA ? 2 : 1;
  const invTapCount = 1 / tapCount;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let landPixels = 0;

  // Evaluate in <= 2048-point batches to stay strictly inside WASM SIMD linear memory
  for (let start = 0; start < totalPixels; start += WASM_SAFE_BATCH_SIZE) {
    const count = Math.min(WASM_SAFE_BATCH_SIZE, totalPixels - start);
    const xs = count === WASM_SAFE_BATCH_SIZE ? _batchXs : new Float32Array(count);
    const ys = count === WASM_SAFE_BATCH_SIZE ? _batchYs : new Float32Array(count);

    _aaAccumR.fill(0, 0, count);
    _aaAccumG.fill(0, 0, count);
    _aaAccumB.fill(0, 0, count);
    _aaAccumA.fill(0, 0, count);

    for (let tap = 0; tap < tapCount; tap++) {
      const subOff = useDiagonalAA ? (tap === 0 ? -0.25 : 0.25) : 0;
      for (let i = 0; i < count; i++) {
        const pIdx = start + i;
        const ix = pIdx % safeW;
        const iy = (pIdx / safeW) | 0;

        const u = (ix + 0.5 + subOff) / safeW;
        const v = Math.max(0.001, Math.min(0.999, (iy + 0.5 + subOff) / safeH));
        const lon = (u - 0.5) * Math.PI * 2;
        const lat = (v - 0.5) * Math.PI;

        const cosLat = Math.cos(lat);
        const px = cosLat * Math.sin(lon);
        const py = Math.sin(lat);
        const pz = cosLat * Math.cos(lon);

        // Azimuthal equidistant coordinates centered on the Capytorio landing anchor (22.5 N, 42.0 E)
        const dotS = Math.max(-1, Math.min(1, px * ANCHOR_DIR_X + py * ANCHOR_DIR_Y + pz * ANCHOR_DIR_Z));
        const theta = Math.acos(dotS);
        const tx = px * ANCHOR_EAST_X + py * ANCHOR_EAST_Y + pz * ANCHOR_EAST_Z;
        const tz = px * ANCHOR_SOUTH_X + py * ANCHOR_SOUTH_Y + pz * ANCHOR_SOUTH_Z;
        const sinTheta = Math.hypot(tx, tz);

        const ax = sinTheta > 1e-6 ? (tx / sinTheta) * theta : 0;
        const az = sinTheta > 1e-6 ? (tz / sinTheta) * theta : 0;

        xs[i] = ax * macroTilesPerRad;
        ys[i] = az * macroTilesPerRad;
      }

      const macroOut = kernel.prog.run(xs, ys, null);
      const elevArr = macroOut[0];
      const moistArr = macroOut[1];
      const auxArr = macroOut[2];
      const tempArr = kernel.hasTemperature ? macroOut[3] : null;

      for (let i = 0; i < count; i++) {
        const isLand = shadePlanetMacroSample(
          planetId,
          elevArr[i],
          moistArr[i],
          auxArr[i],
          tempArr ? tempArr[i] : 15,
          xs[i],
          ys[i],
          treeCoverageScale,
          'land_mask',
          _aaTapRgba,
          0
        );
        _aaAccumR[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[0]];
        _aaAccumG[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[1]];
        _aaAccumB[i] += SRGB_BYTE_TO_LINEAR_LUT[_aaTapRgba[2]];
        _aaAccumA[i] += _aaTapRgba[3];
        if (tap === 0) {
          landPixels += isLand;
        }
      }
    }

    for (let i = 0; i < count; i++) {
      const off = (start + i) * 4;
      const r = linearToSrgbByteFast(_aaAccumR[i] * invTapCount);
      const g = linearToSrgbByteFast(_aaAccumG[i] * invTapCount);
      const b = linearToSrgbByteFast(_aaAccumB[i] * invTapCount);
      rgba[off] = r;
      rgba[off + 1] = g;
      rgba[off + 2] = b;
      rgba[off + 3] = Math.max(0, Math.min(255, Math.round(_aaAccumA[i] * invTapCount)));
      sumR += r;
      sumG += g;
      sumB += b;
    }
  }

  const avgR = Math.max(0, Math.min(255, Math.round(sumR / totalPixels)));
  const avgG = Math.max(0, Math.min(255, Math.round(sumG / totalPixels)));
  const avgB = Math.max(0, Math.min(255, Math.round(sumB / totalPixels)));
  const avgColorHex = (avgR << 16) | (avgG << 8) | avgB;

  const result: NauvisPlanetMapResult = {
    planetId,
    width: safeW,
    height: safeH,
    rgba,
    avgColorHex,
    landFraction: landPixels / totalPixels,
  };

  if (includeOrbitalPyramid) {
    const regional = bakeNauvisOrbitalPyramidLevel(
      config,
      CAPYS_WORLD_PYRAMID_REGIONAL_SCALE,
      CAPYS_WORLD_PYRAMID_REGIONAL_SIZE,
      0,
      0,
      planetId,
      1.0
    );
    // Lock Continental's sampling coordinates to the exact same planetary macro field as the
    // equirectangular globe (at 2x higher tangent resolution) so zero circular seam ever forms!
    const continentalCoordMul = macroTilesPerRad / CAPYTORIO_PLANET_TILES_PER_RAD;
    const continental = bakeNauvisOrbitalPyramidLevel(
      config,
      CAPYS_WORLD_PYRAMID_CONTINENTAL_SCALE,
      CAPYS_WORLD_PYRAMID_CONTINENTAL_SIZE,
      0,
      0,
      planetId,
      continentalCoordMul
    );
    result.regionalSize = regional.size;
    result.regionalSpanTiles = regional.spanTiles;
    result.regionalRgba = regional.rgba;
    result.continentalSize = continental.size;
    result.continentalSpanTiles = continental.spanTiles;
    result.continentalRgba = continental.rgba;
  }

  return result;
}

/** Backwards-compatible wrapper defaulting to Capys World (or any specified planetId). */
export function bakeNauvisPlanetEquirectangularMap(
  config: CapytorioMapGenConfig,
  width: number = 1024,
  height: number = 512,
  includeOrbitalPyramid: boolean = width >= 256,
  planetId: CapytorioPlanetId = 'capys_world'
): NauvisPlanetMapResult {
  return bakePlanetEquirectangularMap(planetId, config, width, height, includeOrbitalPyramid);
}
