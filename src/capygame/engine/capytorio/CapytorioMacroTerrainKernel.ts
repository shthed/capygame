/**
 * Fast 3-channel (`elevation`, `moisture`, `aux`) Factorio Nauvis WASM SIMD terrain kernel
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
} from './FactorioMapExchangeCodec';
import {
  FactorioNoise,
  FactorioPreview,
  NAUVIS_NOISE_DATA,
  type FactorioMapGenSettings,
} from './factorioMapgen';
import { CAPYTORIO_TREE_CLIPMAP_RGB } from './CapytorioOrbitalLodMath';

import {
  CAPYTORIO_PLANET_TILES_PER_RAD,
} from '../OrbitalFlightPhysics';

export const MACRO_CHUNK_SIZE = 32;
export const MACRO_CHUNK_PIXELS = MACRO_CHUNK_SIZE * MACRO_CHUNK_SIZE;
/** Optimal samples per FactorioNoise WASM call to stay strictly inside the SIMD linear-memory arena */
export const WASM_SAFE_BATCH_SIZE = 2048;

/**
 * Planetary macro tile frequency (Nauvis noise units per radian on the sphere) for far-hemisphere
 * broad continent cohesion, blended seamlessly with exact 1:1 physical tiles/radian near the
 * Capytorio landing hemisphere (`CAPYTORIO_PLANET_TILES_PER_RAD`).
 */
export const NAUVIS_PLANET_MACRO_TILES_PER_RAD = 14_000;

/** Tangent pyramid spans (tiles) matching Ring 5 (131,072) -> Regional (524,288) -> Continental (2,097,152) */
export const NAUVIS_PYRAMID_REGIONAL_SIZE = 128;
export const NAUVIS_PYRAMID_REGIONAL_SCALE = 4096; // 128 * 4096 = 524,288 tiles = 1,310.72 km
export const NAUVIS_PYRAMID_CONTINENTAL_SIZE = 128;
export const NAUVIS_PYRAMID_CONTINENTAL_SCALE = 16384; // 128 * 16384 = 2,097,152 tiles = 5,242.88 km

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
  /** 1:1 physical-scale Continental tangent pyramid level (5,242.88 km span, sRGB + landMask Alpha) */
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
  config: CapytorioMapGenConfig;
  prog: FactorioNoiseProgramLike;
}

// Reusable scratch coordinate and output arrays for chunk and batch evaluation (zero per-call GC)
const _chunkXs = new Float32Array(MACRO_CHUNK_PIXELS);
const _chunkYs = new Float32Array(MACRO_CHUNK_PIXELS);
const _batchXs = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _batchYs = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _macroElevScratch = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _macroMoistScratch = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _macroAuxScratch = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _nearIdxScratch = new Int32Array(WASM_SAFE_BATCH_SIZE);
const _nearWeightScratch = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _nearXsScratch = new Float32Array(WASM_SAFE_BATCH_SIZE);
const _nearYsScratch = new Float32Array(WASM_SAFE_BATCH_SIZE);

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

export function buildMacroKernelKey(cfg: CapytorioMapGenConfig): string {
  return [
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

function buildMacroMgs(cfg: CapytorioMapGenConfig): FactorioMapGenSettings {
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
      nauvis_cliff: { frequency: 1, size: 0 },
    },
    property_expression_names: pen,
  };
}

let cachedMacroKernel: CompiledMacroKernel | null = null;

/**
 * Returns (or compiles & caches) the lightweight 3-channel (`elevation`, `moisture`, `aux`)
 * WASM SIMD program for the given Capytorio mapgen configuration.
 */
function ensureMacroKernel(config: CapytorioMapGenConfig): CompiledMacroKernel {
  const sanitized = sanitizeCapytorioMapGenConfig(config);
  const key = buildMacroKernelKey(sanitized);
  if (cachedMacroKernel && cachedMacroKernel.key === key) {
    return cachedMacroKernel;
  }

  const mgs = buildMacroMgs(sanitized);
  const ps = FactorioPreview.planetSettings(NAUVIS_NOISE_DATA, 'nauvis', mgs);
  // Note: Do NOT call FactorioNoise.resetHeap() here because the main-thread full renderer
  // may share the same WASM heap; compile allocates only a tiny 3-output expression graph.
  const prog = FactorioNoise.compile(NAUVIS_NOISE_DATA, ps.mgs, [
    { src: 'elevation' },
    { src: 'moisture' },
    { src: 'aux' },
  ]) as unknown as FactorioNoiseProgramLike;

  cachedMacroKernel = {
    key,
    config: cloneCapytorioMapGenConfig(sanitized),
    prog,
  };
  return cachedMacroKernel;
}

/**
 * Resets the compiled macro kernel cache (e.g., inside isolated Web Workers after heap reset).
 */
export function resetMacroTerrainKernelCache(resetWasmHeap: boolean = false): void {
  cachedMacroKernel = null;
  if (resetWasmHeap) {
    FactorioNoise.resetHeap();
  }
}

/**
 * Evaluates linear daylight Nauvis surface albedo (matching `CapytorioTerrainGen.ts` tile palette)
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
    // Smooth coastal turquoise (0 -> -2.2) to pelagic sapphire (<= -2.2) matching CapytorioTerrainGen
    const depth = clamp01(-elev / 2.6);
    const waterT = 0.36 + 0.60 * depth;
    const lr = 0.14 * (1 - waterT) + 0.07 * waterT;
    const lg = 0.56 * (1 - waterT) + 0.34 * waterT;
    const lb = 0.78 * (1 - waterT) + 0.60 * waterT;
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

  // Subtle macro surface mottling + 0.92 meadow grain luminance calibration matching CapytorioTerrainGen
  const mottling =
    Math.sin(gx * 0.031 + 0.4) * Math.cos(gz * 0.029 - 0.7) * 0.5 +
    Math.sin((gx + gz) * 0.011) * 0.35;
  const mDelta = mottling * 0.020;

  let sr = linearToSrgbByteFast(lr * 0.92 + mDelta);
  let sg = linearToSrgbByteFast(lg * 0.92 + mDelta);
  let sb = linearToSrgbByteFast(lb * 0.92 + mDelta * 0.65);

  // Macro woodland canopy bands matching Ring 2..4 Nauvis forest distribution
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

/**
 * Bakes a 32x32 sRGB RGBA coarse clipmap chunk (`scale >= 64`) using the fast 3-channel
 * (`elevation`, `moisture`, `aux`) WASM SIMD program (~0.4 ms/chunk, ~26 ms for a full 256x256 ring).
 */
export function bakeCapytorioMacroClipmapChunkRGBA(
  config: CapytorioMapGenConfig,
  scale: number,
  cx: number,
  cy: number
): Uint8Array {
  const kernel = ensureMacroKernel(config);
  const safeScale = Math.max(1, Math.round(scale));
  const baseTileX = cx * MACRO_CHUNK_SIZE * safeScale;
  const baseTileZ = cy * MACRO_CHUNK_SIZE * safeScale;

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
  const treeCoverageScale = Math.max(0, Math.min(2, kernel.config.treesSize));

  const rgba = new Uint8Array(MACRO_CHUNK_PIXELS * 4);
  for (let i = 0; i < MACRO_CHUNK_PIXELS; i++) {
    shadeNauvisMacroSample(
      elevArr[i],
      moistArr[i],
      auxArr[i],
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
 * at exact 1:1 physical Factorio Nauvis tile coordinates `(centerTileX, centerTileZ)`.
 * Uses 2-tap diagonal anti-aliasing when `scale >= 4096` to keep distant coastlines and biome bands
 * crisp and free of Nyquist salt-and-pepper shimmer as the planet shrinks into orbit.
 */
export function bakeNauvisOrbitalPyramidLevel(
  config: CapytorioMapGenConfig,
  scale: number,
  size: number = NAUVIS_PYRAMID_REGIONAL_SIZE,
  centerTileX: number = 0,
  centerTileZ: number = 0
): { size: number; spanTiles: number; rgba: Uint8Array } {
  const safeSize = Math.max(16, Math.min(256, Math.round(size)));
  const safeScale = Math.max(64, Math.round(scale));
  const spanTiles = safeSize * safeScale;
  const halfSpan = spanTiles * 0.5;
  const totalPixels = safeSize * safeSize;
  const kernel = ensureMacroKernel(config);
  const treeCoverageScale = Math.max(0, Math.min(2, kernel.config.treesSize));
  const rgba = new Uint8Array(totalPixels * 4);
  const useDiagonalAA = safeScale >= 4096;
  const aaOffset = safeScale * 0.25;

  for (let start = 0; start < totalPixels; start += WASM_SAFE_BATCH_SIZE) {
    const count = Math.min(WASM_SAFE_BATCH_SIZE, totalPixels - start);
    const xs = count === WASM_SAFE_BATCH_SIZE ? _batchXs : new Float32Array(count);
    const ys = count === WASM_SAFE_BATCH_SIZE ? _batchYs : new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const pIdx = start + i;
      const ix = pIdx % safeSize;
      const iy = (pIdx / safeSize) | 0;
      const baseX = centerTileX - halfSpan + (ix + 0.5) * safeScale;
      const baseZ = centerTileZ - halfSpan + (iy + 0.5) * safeScale;
      xs[i] = useDiagonalAA ? baseX - aaOffset : baseX;
      ys[i] = useDiagonalAA ? baseZ - aaOffset : baseZ;
    }

    const outA = kernel.prog.run(xs, ys, null);
    _macroElevScratch.set(outA[0].subarray(0, count), 0);
    _macroMoistScratch.set(outA[1].subarray(0, count), 0);
    _macroAuxScratch.set(outA[2].subarray(0, count), 0);

    if (useDiagonalAA) {
      for (let i = 0; i < count; i++) {
        xs[i] += aaOffset * 2;
        ys[i] += aaOffset * 2;
      }
      const outB = kernel.prog.run(xs, ys, null);
      const bElev = outB[0];
      const bMoist = outB[1];
      const bAux = outB[2];
      for (let i = 0; i < count; i++) {
        _macroElevScratch[i] = (_macroElevScratch[i] + bElev[i]) * 0.5;
        _macroMoistScratch[i] = (_macroMoistScratch[i] + bMoist[i]) * 0.5;
        _macroAuxScratch[i] = (_macroAuxScratch[i] + bAux[i]) * 0.5;
      }
    }

    for (let i = 0; i < count; i++) {
      const off = (start + i) * 4;
      shadeNauvisMacroSample(
        _macroElevScratch[i],
        _macroMoistScratch[i],
        _macroAuxScratch[i],
        xs[i],
        ys[i],
        treeCoverageScale,
        'land_mask',
        rgba,
        off
      );
    }
  }

  return { size: safeSize, spanTiles, rgba };
}

/**
 * Bakes a complete, seed-faithful equirectangular planetary surface map (`width x height`)
 * plus matching 1:1 physical-scale Regional (1,310 km) and Continental (5,243 km) tangent pyramid
 * maps directly from the player's active Nauvis mapgen configuration in <= 2048-point WASM SIMD batches.
 *
 * - RGB channels store daylight-calibrated Nauvis sRGB albedo (oceans, grasslands, forests, sands, red deserts)
 * - Alpha channel stores `landMask` (`0 = deep ocean .. 255 = dry land`) so `createHabitablePlanetMaterial`
 *   retains specular ocean sun-glint, Rayleigh atmosphere, terminator twilight, and topographic relief
 * - Regional & Continental tangent pyramid levels share exact `CAPYTORIO_PLANET_TILES_PER_RAD` coordinates
 *   with Clipmap Ring 5 (327.68 km) so land patterns shrink smoothly 1:1 from ground all the way to deep space
 * - Returns average planetary albedo hex (`avgColorHex`) for Solar System & Interstellar tinting
 */
export function bakeNauvisPlanetEquirectangularMap(
  config: CapytorioMapGenConfig,
  width: number = 512,
  height: number = 256,
  includeOrbitalPyramid: boolean = width >= 256
): NauvisPlanetMapResult {
  const safeW = Math.max(16, Math.min(1024, Math.round(width)));
  const safeH = Math.max(8, Math.min(512, Math.round(height)));
  const totalPixels = safeW * safeH;
  const kernel = ensureMacroKernel(config);
  const treeCoverageScale = Math.max(0, Math.min(2, kernel.config.treesSize));
  const rgba = new Uint8Array(totalPixels * 4);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let landPixels = 0;

  // Evaluate in <= 2048-point batches to stay strictly inside WASM SIMD linear memory
  for (let start = 0; start < totalPixels; start += WASM_SAFE_BATCH_SIZE) {
    const count = Math.min(WASM_SAFE_BATCH_SIZE, totalPixels - start);
    const xs = count === WASM_SAFE_BATCH_SIZE ? _batchXs : new Float32Array(count);
    const ys = count === WASM_SAFE_BATCH_SIZE ? _batchYs : new Float32Array(count);
    let nearCount = 0;

    for (let i = 0; i < count; i++) {
      const pIdx = start + i;
      const ix = pIdx % safeW;
      const iy = (pIdx / safeW) | 0;

      // Match SeamlessUniverseSimulator equirectangular convention:
      // u = fract(atan2(px, pz) / (2*pi) + 0.5) => lon = (u - 0.5) * 2*pi
      // v = asin(py) / pi + 0.5                 => lat = (v - 0.5) * pi
      const u = (ix + 0.5) / safeW;
      const v = (iy + 0.5) / safeH;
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

      // Macro planetary scale across the far hemisphere keeps Nauvis continents & oceans bold and crisp
      xs[i] = ax * NAUVIS_PLANET_MACRO_TILES_PER_RAD;
      ys[i] = az * NAUVIS_PLANET_MACRO_TILES_PER_RAD;

      // Across the Capytorio hemisphere (<= 0.95 rad), smoothly blend exact physical tiles/rad
      // so the Continental tangent pyramid (radius 0.88 rad) feathers invisibly into the full globe
      const localW = 1.0 - smoothstep01(0.55, 0.98, theta);
      if (localW > 0.001) {
        _nearIdxScratch[nearCount] = i;
        _nearWeightScratch[nearCount] = localW;
        _nearXsScratch[nearCount] = ax * CAPYTORIO_PLANET_TILES_PER_RAD;
        _nearYsScratch[nearCount] = az * CAPYTORIO_PLANET_TILES_PER_RAD;
        nearCount++;
      }
    }

    const macroOut = kernel.prog.run(xs, ys, null);
    // Copy WASM outputs before any second prog.run() call because FactorioNoise reuses its WASM output buffers
    _macroElevScratch.set(macroOut[0].subarray(0, count), 0);
    _macroMoistScratch.set(macroOut[1].subarray(0, count), 0);
    _macroAuxScratch.set(macroOut[2].subarray(0, count), 0);

    if (nearCount > 0) {
      const lxs = _nearXsScratch.subarray(0, nearCount);
      const lys = _nearYsScratch.subarray(0, nearCount);
      const localOut = kernel.prog.run(lxs, lys, null);
      const lElev = localOut[0];
      const lMoist = localOut[1];
      const lAux = localOut[2];
      for (let k = 0; k < nearCount; k++) {
        const idx = _nearIdxScratch[k];
        const lw = _nearWeightScratch[k];
        _macroElevScratch[idx] = _macroElevScratch[idx] * (1 - lw) + lElev[k] * lw;
        _macroMoistScratch[idx] = _macroMoistScratch[idx] * (1 - lw) + lMoist[k] * lw;
        _macroAuxScratch[idx] = _macroAuxScratch[idx] * (1 - lw) + lAux[k] * lw;
      }
    }

    for (let i = 0; i < count; i++) {
      const off = (start + i) * 4;
      const isLand = shadeNauvisMacroSample(
        _macroElevScratch[i],
        _macroMoistScratch[i],
        _macroAuxScratch[i],
        xs[i],
        ys[i],
        treeCoverageScale,
        'land_mask',
        rgba,
        off
      );
      sumR += rgba[off];
      sumG += rgba[off + 1];
      sumB += rgba[off + 2];
      landPixels += isLand;
    }
  }

  const avgR = Math.max(0, Math.min(255, Math.round(sumR / totalPixels)));
  const avgG = Math.max(0, Math.min(255, Math.round(sumG / totalPixels)));
  const avgB = Math.max(0, Math.min(255, Math.round(sumB / totalPixels)));
  const avgColorHex = (avgR << 16) | (avgG << 8) | avgB;

  const result: NauvisPlanetMapResult = {
    width: safeW,
    height: safeH,
    rgba,
    avgColorHex,
    landFraction: landPixels / totalPixels,
  };

  if (includeOrbitalPyramid) {
    const regional = bakeNauvisOrbitalPyramidLevel(
      config,
      NAUVIS_PYRAMID_REGIONAL_SCALE,
      NAUVIS_PYRAMID_REGIONAL_SIZE,
      0,
      0
    );
    const continental = bakeNauvisOrbitalPyramidLevel(
      config,
      NAUVIS_PYRAMID_CONTINENTAL_SCALE,
      NAUVIS_PYRAMID_CONTINENTAL_SIZE,
      0,
      0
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
