/**
 * Pure, zero-Three.js, zero-allocation Factorio-authentic 32x32-tile chunk pollution grid
 * for Capytorio.
 *
 * Models genuine Factorio pollution mechanics:
 * - Active machines emit pollution directly into their containing 32x32-tile chunk.
 * - On each 1-second pollution tick (matching Factorio's 64-tick = 1.067s cycle):
 *   1. Each chunk absorbs pollution according to its terrain (grass/water) and standing tree density.
 *   2. Chunks above `POLLUTION_MIN_TO_DIFFUSE` (15 units) diffuse `2%` (`POLLUTION_DIFFUSION_RATIO`)
 *      to each of the 4 cardinal neighbor chunks (`8%` total outflow).
 * - Wild Sausage Dog Kennels absorb pollution directly from their local chunk into a per-kennel
 *   pool and only launch raid waves once enough pollution has been absorbed, naturally keeping
 *   small starter burner setups safe while sustained mid-sized factories trigger authentic
 *   Factorio-paced raids (~15-25 minutes in on forested Capys World meadow terrain).
 */

export const POLLUTION_CHUNK_SIZE_TILES = 32;
export const POLLUTION_GRID_HALF_SPAN = 16; // 33x33 chunks = 1056x1056 tiles around origin
export const POLLUTION_GRID_SIDE = POLLUTION_GRID_HALF_SPAN * 2 + 1;
export const POLLUTION_GRID_CELLS = POLLUTION_GRID_SIDE * POLLUTION_GRID_SIDE;

/** Minimum chunk pollution before down-gradient diffusion into cardinal neighbors begins. */
export const POLLUTION_MIN_TO_DIFFUSE = 10.0;
/** Down-gradient cardinal neighbor diffusion fraction per 1s cycle (4.5% of concentration delta). */
export const POLLUTION_DIFFUSION_RATIO = 0.045;
/** Cycle period in seconds (matches Factorio's 64-tick = 1.067s pollution cycle). */
export const POLLUTION_STEP_INTERVAL_SEC = 1.0;

/**
 * Default per-chunk absorption components (units / sec per 32x32 chunk = 1024 tiles):
 * - Grass/meadow tiles absorb ~0.008/s per full chunk (~0.48/min, matching Factorio grass-1)
 * - Water tiles absorb ~0.005/s per full chunk (~0.30/min, matching Factorio water)
 * - Standing trees absorb ~0.0005/s per tree (~0.03/min/tree)
 *
 * A real Capys World meadow chunk (~34 trees/chunk) absorbs ~0.025/s (~1.5/min):
 * starter burner drills + stone furnaces stay completely contained while real steam/smelting/
 * assembler factories build a cloud that diffuses steadily out to outer Kennels over ~10-18 min.
 */
export const POLLUTION_GRASS_CHUNK_ABSORB_PER_SEC = 0.008;
export const POLLUTION_WATER_CHUNK_ABSORB_PER_SEC = 0.005;
export const POLLUTION_TREE_ABSORB_PER_SEC = 0.0005;
export const POLLUTION_DEFAULT_CHUNK_ABSORB_PER_SEC = 0.025;

export interface CapytorioPollutionTerrainSampler {
  isTileWater: (gx: number, gz: number) => boolean;
  hasTreeAt: (gx: number, gz: number) => boolean;
}

export class CapytorioPollutionGrid {
  private readonly chunks = new Float32Array(POLLUTION_GRID_CELLS);
  private readonly nextChunks = new Float32Array(POLLUTION_GRID_CELLS);
  private readonly absorbPerSec = new Float32Array(POLLUTION_GRID_CELLS);
  private readonly absorbReady = new Uint8Array(POLLUTION_GRID_CELLS);

  private stepAccumSec = 0;
  private totalUnits = 0;
  private effectiveRadiusTiles = 0;
  private hasActivePollution = false;

  public reset(): void {
    this.chunks.fill(0);
    this.nextChunks.fill(0);
    this.absorbPerSec.fill(0);
    this.absorbReady.fill(0);
    this.stepAccumSec = 0;
    this.totalUnits = 0;
    this.effectiveRadiusTiles = 0;
    this.hasActivePollution = false;
  }

  public static tileToChunk(g: number): number {
    return Math.floor(g / POLLUTION_CHUNK_SIZE_TILES);
  }

  private chunkCoordsToIndex(cx: number, cz: number): number {
    const lx = cx + POLLUTION_GRID_HALF_SPAN;
    const lz = cz + POLLUTION_GRID_HALF_SPAN;
    if (lx < 0 || lx >= POLLUTION_GRID_SIDE || lz < 0 || lz >= POLLUTION_GRID_SIDE) {
      return -1;
    }
    return lz * POLLUTION_GRID_SIDE + lx;
  }

  /** Marks a chunk's cached terrain/tree absorption rate dirty (e.g., when a tree is chopped). */
  public invalidateAbsorptionAtTile(gx: number, gz: number): void {
    const idx = this.chunkCoordsToIndex(
      CapytorioPollutionGrid.tileToChunk(gx),
      CapytorioPollutionGrid.tileToChunk(gz)
    );
    if (idx >= 0) {
      this.absorbReady[idx] = 0;
    }
  }

  /** Adds active machine pollution directly into the 32x32 chunk containing `(gx, gz)`. */
  public emitAtTile(gx: number, gz: number, amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const idx = this.chunkCoordsToIndex(
      CapytorioPollutionGrid.tileToChunk(gx),
      CapytorioPollutionGrid.tileToChunk(gz)
    );
    if (idx < 0) return;
    this.chunks[idx] += amount;
    this.totalUnits += amount;
    this.hasActivePollution = true;
  }

  /** Reads current pollution concentration in the 32x32 chunk containing `(gx, gz)`. */
  public sampleAtTile(gx: number, gz: number): number {
    const idx = this.chunkCoordsToIndex(
      CapytorioPollutionGrid.tileToChunk(gx),
      CapytorioPollutionGrid.tileToChunk(gz)
    );
    return idx >= 0 ? this.chunks[idx] : 0;
  }

  /**
   * Transfers up to `maxAmount` pollution from the chunk containing `(gx, gz)` (and, if
   * needed, a small trickle from immediately adjacent chunks when a kennel sits near a chunk
   * border) into a calling Wild Kennel's absorption pool.
   */
  public consumeAtTile(gx: number, gz: number, maxAmount: number): number {
    if (!Number.isFinite(maxAmount) || maxAmount <= 0 || !this.hasActivePollution) return 0;
    const cx = CapytorioPollutionGrid.tileToChunk(gx);
    const cz = CapytorioPollutionGrid.tileToChunk(gz);
    const centerIdx = this.chunkCoordsToIndex(cx, cz);
    let consumed = 0;

    if (centerIdx >= 0 && this.chunks[centerIdx] > 0) {
      const take = Math.min(maxAmount, this.chunks[centerIdx]);
      this.chunks[centerIdx] -= take;
      consumed += take;
    }

    // If the kennel sits within 6 tiles of a neighbor chunk border and still has intake room,
    // allow it to draw directly from that neighboring chunk just like a 4x4 spawner straddling a border.
    if (consumed < maxAmount) {
      const localX = gx - cx * POLLUTION_CHUNK_SIZE_TILES;
      const localZ = gz - cz * POLLUTION_CHUNK_SIZE_TILES;
      const borderMargin = 6;
      const dx = localX < borderMargin ? -1 : localX >= POLLUTION_CHUNK_SIZE_TILES - borderMargin ? 1 : 0;
      const dz = localZ < borderMargin ? -1 : localZ >= POLLUTION_CHUNK_SIZE_TILES - borderMargin ? 1 : 0;
      if (dx !== 0) {
        const nIdx = this.chunkCoordsToIndex(cx + dx, cz);
        if (nIdx >= 0 && this.chunks[nIdx] > 0) {
          const take = Math.min(maxAmount - consumed, this.chunks[nIdx]);
          this.chunks[nIdx] -= take;
          consumed += take;
        }
      }
      if (dz !== 0 && consumed < maxAmount) {
        const nIdx = this.chunkCoordsToIndex(cx, cz + dz);
        if (nIdx >= 0 && this.chunks[nIdx] > 0) {
          const take = Math.min(maxAmount - consumed, this.chunks[nIdx]);
          this.chunks[nIdx] -= take;
          consumed += take;
        }
      }
    }

    if (consumed > 0) {
      this.totalUnits = Math.max(0, this.totalUnits - consumed);
    }
    return consumed;
  }

  public getTotalPollutionUnits(): number {
    return this.totalUnits;
  }

  public getEffectiveRadiusTiles(): number {
    return this.effectiveRadiusTiles;
  }

  private getChunkAbsorptionPerSec(
    idx: number,
    cx: number,
    cz: number,
    sampler?: CapytorioPollutionTerrainSampler
  ): number {
    if (this.absorbReady[idx] === 1) {
      return this.absorbPerSec[idx];
    }
    if (!sampler) {
      this.absorbPerSec[idx] = POLLUTION_DEFAULT_CHUNK_ABSORB_PER_SEC;
      this.absorbReady[idx] = 1;
      return POLLUTION_DEFAULT_CHUNK_ABSORB_PER_SEC;
    }

    // Lazily sample an 8x8 stride (64 samples out of 1024 tiles -> 16x scale) once per visited chunk
    const baseGx = cx * POLLUTION_CHUNK_SIZE_TILES;
    const baseGz = cz * POLLUTION_CHUNK_SIZE_TILES;
    let waterSamples = 0;
    let treeSamples = 0;
    const stride = 4;
    for (let sz = 0; sz < POLLUTION_CHUNK_SIZE_TILES; sz += stride) {
      const gz = baseGz + sz;
      for (let sx = 0; sx < POLLUTION_CHUNK_SIZE_TILES; sx += stride) {
        const gx = baseGx + sx;
        if (sampler.isTileWater(gx, gz)) {
          waterSamples++;
        } else if (sampler.hasTreeAt(gx, gz)) {
          treeSamples++;
        }
      }
    }
    const totalSamples = 64;
    const waterFrac = waterSamples / totalSamples;
    const landFrac = 1 - waterFrac;
    const estimatedTrees = treeSamples * (1024 / totalSamples);
    const rate =
      landFrac * POLLUTION_GRASS_CHUNK_ABSORB_PER_SEC +
      waterFrac * POLLUTION_WATER_CHUNK_ABSORB_PER_SEC +
      estimatedTrees * POLLUTION_TREE_ABSORB_PER_SEC;
    this.absorbPerSec[idx] = rate;
    this.absorbReady[idx] = 1;
    return rate;
  }

  /**
   * Advances the chunk pollution simulation. Executes absorption + diffusion strictly on
   * 1-second cycles so per-frame overhead is virtually zero.
   */
  public step(dt: number, sampler?: CapytorioPollutionTerrainSampler): void {
    if (!Number.isFinite(dt) || dt <= 0 || !this.hasActivePollution) return;
    this.stepAccumSec += dt;
    while (this.stepAccumSec >= POLLUTION_STEP_INTERVAL_SEC) {
      this.stepAccumSec -= POLLUTION_STEP_INTERVAL_SEC;
      this.stepOneCycle(sampler);
      if (!this.hasActivePollution) {
        this.stepAccumSec = 0;
        break;
      }
    }
  }

  private stepOneCycle(sampler?: CapytorioPollutionTerrainSampler): void {
    const chunks = this.chunks;
    const next = this.nextChunks;
    next.fill(0);

    // Pass 1: Terrain + tree absorption and down-gradient cardinal diffusion (Fick's Law)
    for (let lz = 0; lz < POLLUTION_GRID_SIDE; lz++) {
      const cz = lz - POLLUTION_GRID_HALF_SPAN;
      const rowOff = lz * POLLUTION_GRID_SIDE;
      for (let lx = 0; lx < POLLUTION_GRID_SIDE; lx++) {
        const idx = rowOff + lx;
        const cur = chunks[idx];
        if (cur <= 1e-5) continue;

        const cx = lx - POLLUTION_GRID_HALF_SPAN;
        const absorb = this.getChunkAbsorptionPerSec(idx, cx, cz, sampler);
        const afterAbsorb = cur - absorb * POLLUTION_STEP_INTERVAL_SEC;
        if (afterAbsorb <= 1e-4) continue;

        if (afterAbsorb > POLLUTION_MIN_TO_DIFFUSE) {
          let remaining = afterAbsorb;
          if (lx > 0) {
            const diff = afterAbsorb - chunks[idx - 1];
            if (diff > 0) {
              const flow = diff * POLLUTION_DIFFUSION_RATIO;
              next[idx - 1] += flow;
              remaining -= flow;
            }
          }
          if (lx + 1 < POLLUTION_GRID_SIDE) {
            const diff = afterAbsorb - chunks[idx + 1];
            if (diff > 0) {
              const flow = diff * POLLUTION_DIFFUSION_RATIO;
              next[idx + 1] += flow;
              remaining -= flow;
            }
          }
          if (lz > 0) {
            const diff = afterAbsorb - chunks[idx - POLLUTION_GRID_SIDE];
            if (diff > 0) {
              const flow = diff * POLLUTION_DIFFUSION_RATIO;
              next[idx - POLLUTION_GRID_SIDE] += flow;
              remaining -= flow;
            }
          }
          if (lz + 1 < POLLUTION_GRID_SIDE) {
            const diff = afterAbsorb - chunks[idx + POLLUTION_GRID_SIDE];
            if (diff > 0) {
              const flow = diff * POLLUTION_DIFFUSION_RATIO;
              next[idx + POLLUTION_GRID_SIDE] += flow;
              remaining -= flow;
            }
          }
          next[idx] += remaining;
        } else {
          next[idx] += afterAbsorb;
        }
      }
    }

    // Pass 2: Commit next buffer and compute aggregate total & effective cloud radius
    let total = 0;
    let maxRadiusSq = 0;
    for (let lz = 0; lz < POLLUTION_GRID_SIDE; lz++) {
      const cz = lz - POLLUTION_GRID_HALF_SPAN;
      const centerZ = (cz + 0.5) * POLLUTION_CHUNK_SIZE_TILES;
      const rowOff = lz * POLLUTION_GRID_SIDE;
      for (let lx = 0; lx < POLLUTION_GRID_SIDE; lx++) {
        const idx = rowOff + lx;
        const val = next[idx];
        chunks[idx] = val;
        if (val > 1e-4) {
          total += val;
          if (val >= POLLUTION_MIN_TO_DIFFUSE) {
            const cx = lx - POLLUTION_GRID_HALF_SPAN;
            const centerX = (cx + 0.5) * POLLUTION_CHUNK_SIZE_TILES;
            const rSq = centerX * centerX + centerZ * centerZ;
            if (rSq > maxRadiusSq) maxRadiusSq = rSq;
          }
        }
      }
    }

    this.totalUnits = total;
    this.hasActivePollution = total > 1e-3;
    this.effectiveRadiusTiles =
      maxRadiusSq > 0 ? Math.sqrt(maxRadiusSq) + POLLUTION_CHUNK_SIZE_TILES * 0.5 : 0;
  }

  /** Compact sparse serialization: flat `[cx, cz, amount, ...]` for chunks with pollution >= 0.5. */
  public serialize(): number[] {
    if (!this.hasActivePollution) return [];
    const out: number[] = [];
    for (let lz = 0; lz < POLLUTION_GRID_SIDE; lz++) {
      const cz = lz - POLLUTION_GRID_HALF_SPAN;
      const rowOff = lz * POLLUTION_GRID_SIDE;
      for (let lx = 0; lx < POLLUTION_GRID_SIDE; lx++) {
        const val = this.chunks[rowOff + lx];
        if (val >= 0.5) {
          out.push(lx - POLLUTION_GRID_HALF_SPAN, cz, Math.round(val * 10) / 10);
        }
      }
    }
    return out;
  }

  /** Restores sparse `[cx, cz, amount, ...]` pollution chunks safely. */
  public hydrate(data: unknown): void {
    this.reset();
    if (!Array.isArray(data) || data.length < 3) return;
    let total = 0;
    let maxRadiusSq = 0;
    for (let i = 0; i + 2 < data.length; i += 3) {
      const cx = Number(data[i]);
      const cz = Number(data[i + 1]);
      const val = Number(data[i + 2]);
      if (!Number.isFinite(cx) || !Number.isFinite(cz) || !Number.isFinite(val) || val <= 0) {
        continue;
      }
      const idx = this.chunkCoordsToIndex(Math.trunc(cx), Math.trunc(cz));
      if (idx < 0) continue;
      const clamped = Math.min(1_000_000, val);
      this.chunks[idx] = clamped;
      total += clamped;
      if (clamped >= POLLUTION_MIN_TO_DIFFUSE) {
        const centerX = (Math.trunc(cx) + 0.5) * POLLUTION_CHUNK_SIZE_TILES;
        const centerZ = (Math.trunc(cz) + 0.5) * POLLUTION_CHUNK_SIZE_TILES;
        const rSq = centerX * centerX + centerZ * centerZ;
        if (rSq > maxRadiusSq) maxRadiusSq = rSq;
      }
    }
    this.totalUnits = total;
    this.hasActivePollution = total > 1e-3;
    this.effectiveRadiusTiles =
      maxRadiusSq > 0 ? Math.sqrt(maxRadiusSq) + POLLUTION_CHUNK_SIZE_TILES * 0.5 : 0;
  }
}
