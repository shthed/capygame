/**
 * Pure zero-Three.js procedural PBR pixel synthesis kernel shared by `pbrTextureBaker.worker.ts`
 * (off-thread browser baking with zero-copy ArrayBuffer transfer) and synchronous fallback
 * (Node.js unit tests & environments without Web Workers).
 */

export type PbrSurfaceMaterialKind =
  | 'grass'
  | 'sand'
  | 'mountain'
  | 'bark'
  | 'foliage'
  | 'basalt'
  | 'timber'
  | 'cobble';

export type PbrSpecialTextureKind =
  | 'water_primary'
  | 'water_secondary'
  | 'fur'
  | 'citrus';

export interface PbrBakedPixelSet {
  readonly size: number;
  readonly normalBytes: Uint8Array;
  readonly ormBytes: Uint8Array | null;
  readonly albedoBytes: Uint8Array | null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x: number, min: number, max: number): number {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Periodic integer wrap so every synthesized DataTexture tiles seamlessly with zero UV seams
function wrapCoord(v: number, period: number): number {
  const m = v % period;
  return m < 0 ? m + period : m;
}

function periodicHash2D(ix: number, iy: number, period: number, seed: number): number {
  const wx = wrapCoord(ix, period);
  const wy = wrapCoord(iy, period);
  let h = (wx * 374761393 + wy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicValueNoise(
  u: number,
  v: number,
  freq: number,
  seed: number
): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = periodicHash2D(ix, iy, freq, seed);
  const b = periodicHash2D(ix + 1, iy, freq, seed);
  const c = periodicHash2D(ix, iy + 1, freq, seed);
  const d = periodicHash2D(ix + 1, iy + 1, freq, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function periodicFbm(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += periodicValueNoise(u, v, freq, seed + o * 97) * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function periodicWorley(
  u: number,
  v: number,
  cells: number,
  seed: number
): { f1: number; f2: number; edge: number; cellId: number } {
  const px = u * cells;
  const py = v * cells;
  const cx = Math.floor(px);
  const cy = Math.floor(py);

  let d1 = 999;
  let d2 = 999;
  let bestId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx;
      const ny = cy + dy;
      const jx = periodicHash2D(nx, ny, cells, seed);
      const jy = periodicHash2D(nx, ny, cells, seed + 7919);
      const fx = nx + 0.15 + jx * 0.7 - px;
      const fy = ny + 0.15 + jy * 0.7 - py;
      const dist = Math.hypot(fx, fy);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        bestId = periodicHash2D(nx, ny, cells, seed + 31337);
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return {
    f1: Math.min(1, d1),
    f2: Math.min(1, d2),
    edge: Math.min(1, Math.max(0, d2 - d1)),
    cellId: bestId,
  };
}

function bakePbrPixelsFromHeightfield(
  size: number,
  normalStrength: number,
  baseRoughness: number,
  roughnessSpread: number,
  sampleHeight: (u: number, v: number) => number,
  sampleAlbedo?: (
    u: number,
    v: number,
    h: number,
    ao: number,
    outRgb: [number, number, number]
  ) => void,
  normalOnly: boolean = false
): PbrBakedPixelSet {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      heights[y * size + x] = sampleHeight(u, v);
    }
  }

  const normalBytes = new Uint8Array(size * size * 4);
  const ormBytes = normalOnly ? null : new Uint8Array(size * size * 4);
  const albedoBytes = sampleAlbedo ? new Uint8Array(size * size * 4) : null;
  const rgbScratch: [number, number, number] = [128, 128, 128];

  for (let y = 0; y < size; y++) {
    const ym1 = y === 0 ? size - 1 : y - 1;
    const yp1 = y === size - 1 ? 0 : y + 1;
    for (let x = 0; x < size; x++) {
      const xm1 = x === 0 ? size - 1 : x - 1;
      const xp1 = x === size - 1 ? 0 : x + 1;

      const idx = y * size + x;
      const p4 = idx * 4;

      // 3x3 Sobel tangent-space gradient for crisp, alias-resistant surface micro-normals
      const tl = heights[ym1 * size + xm1];
      const tc = heights[ym1 * size + x];
      const tr = heights[ym1 * size + xp1];
      const ml = heights[y * size + xm1];
      const mc = heights[idx];
      const mr = heights[y * size + xp1];
      const bl = heights[yp1 * size + xm1];
      const bc = heights[yp1 * size + x];
      const br = heights[yp1 * size + xp1];

      const dX = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const dY = bl + 2 * bc + br - (tl + 2 * tc + tr);

      let nx = -dX * normalStrength;
      let ny = -dY * normalStrength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      normalBytes[p4] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      normalBytes[p4 + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      normalBytes[p4 + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      normalBytes[p4 + 3] = 255;

      let aoFloat = 1.0;
      if (ormBytes || sampleAlbedo) {
        // Local Laplacian curvature cavity AO: concave crevices darken, convex ridges stay bright
        const neighborMean = (tl + tc + tr + ml + mr + bl + bc + br) * 0.125;
        const cavity = Math.max(0, neighborMean - mc);
        aoFloat = Math.max(0.28, Math.min(1.0, 1.0 - cavity * 5.2 - (1.0 - mc) * 0.18));
      }

      if (ormBytes) {
        const aoByte = Math.round(aoFloat * 255);
        // Micro-roughness modulated by height & slope (cavities rougher, polished peaks smoother)
        const slope = Math.min(1.0, Math.hypot(dX, dY) * 1.5);
        const rFloat = clamp(
          baseRoughness + (0.5 - mc) * roughnessSpread + slope * 0.08,
          0.06,
          0.98
        );
        const rByte = Math.round(rFloat * 255);
        // Single shared ORM DataTexture: R = AO (Three.js aoMap .r), G = Roughness (roughnessMap .g), B = AO
        ormBytes[p4] = aoByte;
        ormBytes[p4 + 1] = rByte;
        ormBytes[p4 + 2] = aoByte;
        ormBytes[p4 + 3] = 255;
      }

      if (sampleAlbedo && albedoBytes) {
        sampleAlbedo(x / size, y / size, mc, aoFloat, rgbScratch);
        albedoBytes[p4] = Math.max(0, Math.min(255, Math.round(rgbScratch[0])));
        albedoBytes[p4 + 1] = Math.max(0, Math.min(255, Math.round(rgbScratch[1])));
        albedoBytes[p4 + 2] = Math.max(0, Math.min(255, Math.round(rgbScratch[2])));
        albedoBytes[p4 + 3] = 255;
      }
    }
  }

  return {
    size,
    normalBytes,
    ormBytes,
    albedoBytes,
  };
}

const SURFACE_DEFAULT_ROUGHNESS: Record<PbrSurfaceMaterialKind, number> = {
  grass: 0.78,
  sand: 0.68,
  mountain: 0.84,
  bark: 0.88,
  foliage: 0.44,
  basalt: 0.46,
  timber: 0.66,
  cobble: 0.64,
};

/**
 * Generates an instant 2x2 seed pixel set (16 bytes per map) so Frame 1 renders with accurate
 * flat normals, matching roughness, and neutral cobble tone while the PBR Worker bakes full-res maps.
 */
export function createPlaceholderPbrSurfacePixels(kind: PbrSurfaceMaterialKind): PbrBakedPixelSet {
  const size = 2;
  const pxCount = size * size;
  const normalBytes = new Uint8Array(pxCount * 4);
  const ormBytes = new Uint8Array(pxCount * 4);
  const albedoBytes = kind === 'cobble' ? new Uint8Array(pxCount * 4) : null;
  const roughByte = Math.round(SURFACE_DEFAULT_ROUGHNESS[kind] * 255);

  for (let i = 0; i < pxCount; i++) {
    const p4 = i * 4;
    normalBytes[p4] = 128;
    normalBytes[p4 + 1] = 128;
    normalBytes[p4 + 2] = 255;
    normalBytes[p4 + 3] = 255;

    ormBytes[p4] = 235;
    ormBytes[p4 + 1] = roughByte;
    ormBytes[p4 + 2] = 235;
    ormBytes[p4 + 3] = 255;

    if (albedoBytes) {
      albedoBytes[p4] = 162;
      albedoBytes[p4 + 1] = 158;
      albedoBytes[p4 + 2] = 150;
      albedoBytes[p4 + 3] = 255;
    }
  }
  return { size, normalBytes, ormBytes, albedoBytes };
}

export function createPlaceholderPbrNormalPixels(): PbrBakedPixelSet {
  const size = 2;
  const normalBytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const p4 = i * 4;
    normalBytes[p4] = 128;
    normalBytes[p4 + 1] = 128;
    normalBytes[p4 + 2] = 255;
    normalBytes[p4 + 3] = 255;
  }
  return { size, normalBytes, ormBytes: null, albedoBytes: null };
}

/**
 * Pure deterministic procedural PBR synthesis for all 8 world surface materials.
 */
export function bakePbrSurfacePixels(
  kind: PbrSurfaceMaterialKind,
  mapSize: number
): PbrBakedPixelSet {
  if (kind === 'cobble') {
    return bakePbrPixelsFromHeightfield(
      mapSize,
      3.2,
      0.64,
      0.26,
      (u, v) => {
        const cell = periodicWorley(u, v, 10, 419);
        const mortarBevel = smoothstep(cell.edge, 0.025, 0.14);
        const chisel = periodicFbm(u, v, 24, 3, 911) * 0.22;
        return mortarBevel * (0.74 + chisel + cell.cellId * 0.08);
      },
      (u, v, h, ao, out) => {
        const cell = periodicWorley(u, v, 10, 419);
        const isMortar = cell.edge < 0.055;
        if (isMortar) {
          out[0] = 92 * ao;
          out[1] = 88 * ao;
          out[2] = 82 * ao;
        } else {
          const warmShift = (cell.cellId - 0.5) * 26;
          const grain = (periodicFbm(u, v, 32, 2, 733) - 0.5) * 18;
          const base = (158 + h * 34 + grain) * (0.72 + 0.28 * ao);
          out[0] = base + warmShift * 0.65;
          out[1] = base - 4 + warmShift * 0.25;
          out[2] = base - 12 - warmShift * 0.35;
        }
      }
    );
  }
  if (kind === 'grass') {
    return bakePbrPixelsFromHeightfield(mapSize, 2.2, 0.78, 0.22, (u, v) => {
      const tufts = periodicWorley(u, v, 18, 101);
      const blades = periodicFbm(u * 1.4, v * 3.2, 24, 3, 211);
      return (1.0 - tufts.f1 * 0.45) * 0.55 + blades * 0.45;
    });
  }
  if (kind === 'sand') {
    return bakePbrPixelsFromHeightfield(mapSize, 1.85, 0.68, 0.2, (u, v) => {
      const ripple =
        0.5 + 0.5 * Math.sin(v * Math.PI * 16 + periodicFbm(u, v, 6, 2, 307) * 2.4);
      const grains = periodicFbm(u, v, 48, 2, 331);
      return ripple * 0.65 + grains * 0.35;
    });
  }
  if (kind === 'mountain') {
    return bakePbrPixelsFromHeightfield(mapSize, 3.6, 0.84, 0.22, (u, v) => {
      const strata = 1.0 - Math.abs(periodicFbm(u + v * 0.35, v, 10, 4, 503) * 2 - 1);
      const crags = periodicWorley(u, v, 12, 541).edge;
      return strata * 0.68 + crags * 0.32;
    });
  }
  if (kind === 'bark') {
    return bakePbrPixelsFromHeightfield(mapSize, 3.4, 0.88, 0.18, (u, v) => {
      const ridges = Math.abs(
        Math.sin(u * Math.PI * 18 + periodicFbm(u, v, 8, 3, 601) * 3.2)
      );
      const fissures = periodicFbm(u * 2.0, v * 0.5, 16, 3, 619);
      return ridges * 0.62 + fissures * 0.38;
    });
  }
  if (kind === 'foliage') {
    return bakePbrPixelsFromHeightfield(mapSize, 1.9, 0.44, 0.2, (u, v) => {
      const cells = periodicWorley(u, v, 14, 701);
      const veins = periodicFbm(u, v, 24, 3, 719);
      return (1.0 - cells.f1 * 0.6) * 0.65 + veins * 0.35;
    });
  }
  if (kind === 'basalt') {
    return bakePbrPixelsFromHeightfield(mapSize, 2.9, 0.46, 0.28, (u, v) => {
      const cells = periodicWorley(u, v, 9, 809);
      const pores = periodicFbm(u, v, 32, 3, 823);
      return smoothstep(cells.edge, 0.02, 0.22) * 0.72 + pores * 0.28;
    });
  }
  // timber
  return bakePbrPixelsFromHeightfield(mapSize, 2.1, 0.66, 0.22, (u, v) => {
    const plankSeam = Math.min(1, Math.abs(((u * 6) % 1) - 0.5) * 14);
    const woodGrain =
      0.5 + 0.5 * Math.sin(u * Math.PI * 36 + periodicFbm(u, v * 0.25, 12, 3, 907) * 5.0);
    return plankSeam * (0.68 + woodGrain * 0.32);
  });
}

/**
 * Pure deterministic procedural normal-map synthesis for water waves, capybara fur, and citrus peel.
 */
export function bakePbrSpecialPixels(
  kind: PbrSpecialTextureKind,
  mapSize: number
): PbrBakedPixelSet {
  if (kind === 'water_primary') {
    return bakePbrPixelsFromHeightfield(
      mapSize,
      2.45,
      0.08,
      0.04,
      (u, v) => {
        const a = u * Math.PI * 2;
        const b = v * Math.PI * 2;
        const swell1 = Math.sin(a * 3 + b * 2) * 0.34;
        const swell2 = Math.cos(a * 2 - b * 4) * 0.28;
        const ripple = periodicFbm(u, v, 12, 3, 1201) * 0.38;
        return 0.5 + (swell1 + swell2) * 0.5 + (ripple - 0.19);
      },
      undefined,
      true
    );
  }
  if (kind === 'water_secondary') {
    return bakePbrPixelsFromHeightfield(
      mapSize,
      1.85,
      0.08,
      0.04,
      (u, v) => {
        const a = u * Math.PI * 2;
        const b = v * Math.PI * 2;
        const cap1 = Math.sin(a * 5 - b * 3) * 0.32;
        const cap2 = Math.cos(a * 4 + b * 6) * 0.26;
        const micro = periodicFbm(u, v, 20, 2, 1453) * 0.42;
        return 0.5 + (cap1 + cap2) * 0.5 + (micro - 0.21);
      },
      undefined,
      true
    );
  }
  if (kind === 'fur') {
    return bakePbrPixelsFromHeightfield(
      mapSize,
      0.58,
      0.78,
      0.1,
      (u, v) => {
        const fineCoat = periodicFbm(u * 2.0, v * 8.0, 28, 2, 1607);
        const velvetUnder = periodicFbm(u * 4.0, v * 4.0, 16, 2, 1621);
        return fineCoat * 0.65 + velvetUnder * 0.35;
      },
      undefined,
      true
    );
  }
  // citrus
  return bakePbrPixelsFromHeightfield(
    mapSize,
    2.35,
    0.24,
    0.14,
    (u, v) => {
      const oilPores = periodicWorley(u, v, 22, 1801);
      const dimple = smoothstep(oilPores.f1, 0.0, 0.42);
      const micro = periodicFbm(u, v, 24, 2, 1823) * 0.18;
      return dimple * 0.82 + micro;
    },
    undefined,
    true
  );
}
