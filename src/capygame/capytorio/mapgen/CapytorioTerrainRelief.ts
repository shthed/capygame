/**
 * Pure, zero-allocation 3D ground relief, cliff plateau elevation, ore mound/pit excavation,
 * extended mining-drill harvest areas (`+` border tiles), and sloped conveyor-belt bucket-ramp
 * physics math for Capytorio.
 */

import { CAPYTORIO_TILE_SIZE } from '../core/CapytorioData';

export interface CapytorioMiningAreaBounds {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  padding: number;
}

export interface CapytorioBeltSlopeInfo {
  entryY: number;
  exitY: number;
  midY: number;
  deltaY: number;
  grade: number;
  pitchRad: number;
  lenScale: number;
  speedMult: number;
  bucketGrowth01: number;
}

/** Minimum uphill slope grade (`rise / run`) before gravity slows a belt tile. */
export const BELT_SLOPE_SLOWDOWN_START_GRADE = 0.04;
/** Minimum uphill slope grade (`rise / run`) before conveyor buckets begin growing on a ramp. */
export const BELT_BUCKET_GROWTH_START_GRADE = 0.05;
/** Uphill slope grade (`rise / run`) at which conveyor buckets reach full industrial scoop height. */
export const BELT_BUCKET_GROWTH_FULL_GRADE = 0.28;
/** Minimum speed multiplier floor on extremely steep quarry ramps so belts never stall. */
export const BELT_SLOPE_MIN_SPEED_MULT = 0.35;

/**
 * Returns the authentic Factorio extended mining-area border padding (in tiles on each side
 * around the machine's physical footprint):
 * - `electric_mining_drill`: `3x3` footprint + `1` tile border -> `5x5` mining area
 * - `big_mining_drill`: `5x5` footprint + `4` tile border -> `13x13` mining area
 * - `burner_mining_drill` / `pumpjack` / `offshore_pump`: `0` (footprint only)
 */
export function getCapytorioMiningDrillAreaPadding(variantItemId?: string): number {
  if (variantItemId === 'electric_mining_drill') return 1;
  if (variantItemId === 'big_mining_drill') return 4;
  return 0;
}

/**
 * Populates inclusive tile-grid mining area bounds for a drill at anchor `(gx, gz)` with
 * footprint `(width, height)`. Zero allocations when `out` is reused.
 */
export function getCapytorioMiningAreaBounds(
  gx: number,
  gz: number,
  width: number,
  height: number,
  variantItemId?: string,
  out: CapytorioMiningAreaBounds = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0, padding: 0 }
): CapytorioMiningAreaBounds {
  const pad = getCapytorioMiningDrillAreaPadding(variantItemId);
  out.minGx = gx - pad;
  out.maxGx = gx + width - 1 + pad;
  out.minGz = gz - pad;
  out.maxGz = gz + height - 1 + pad;
  out.padding = pad;
  return out;
}

/**
 * Smooth deterministic 2D multi-octave relief in meters over dry land tiles.
 * Produces organic rolling hills and shallow basins (`~ -0.10m .. +0.58m`) while keeping the
 * UFO Landing Pad sanctuary around `(0, 0)` gently level so starting structures sit cleanly.
 */
export function computeCapytorioBaseGroundReliefY(
  gx: number,
  gz: number,
  seed: number,
  planetId: string
): number {
  const s = (seed >>> 0) % 10007;
  const ox = s * 0.0731 + 1.3;
  const oz = s * 0.0517 - 2.1;

  // Low-frequency macro hills & basins (period ~42..68 tiles)
  const macro =
    Math.sin((gx + ox) * 0.088 + Math.cos((gz + oz) * 0.062) * 1.15) * 0.52 +
    Math.cos((gz - oz) * 0.076 - Math.sin((gx + ox) * 0.054) * 0.95) * 0.48;

  // Mid-frequency knolls & depressions (period ~16..24 tiles)
  const mid =
    Math.sin((gx * 0.21 - gz * 0.14) + ox * 1.7) * 0.55 +
    Math.cos((gx * 0.13 + gz * 0.23) - oz * 1.3) * 0.45;

  // Fine subtle micro-undulation (period ~7..10 tiles)
  const fine = Math.sin(gx * 0.47 + gz * 0.39 + ox) * Math.cos(gx * 0.31 - gz * 0.43 + oz);

  const raw = macro * 0.56 + mid * 0.32 + fine * 0.12; // ~ [-1, +1]

  // Planet-aware geological relief scale
  const amp =
    planetId === 'lava_world'
      ? 0.44
      : planetId === 'zappy_world'
        ? 0.38
        : planetId === 'swamp_world'
          ? 0.26
          : planetId === 'penguin_world'
            ? 0.22
            : 0.34;

  // Shift slightly upward so dry land sits comfortably above WATER_SURFACE_Y (-0.20m)
  let relief = raw * amp + amp * 0.36;

  // Smoothly flatten the immediate UFO Landing Pad sanctuary (r <= 6 tiles -> 0, fades in by r = 13)
  const rSq = gx * gx + gz * gz;
  if (rSq < 169) {
    const r = Math.sqrt(rSq);
    const t = Math.max(0, Math.min(1, (r - 5.5) / 7.5));
    const smooth = t * t * (3 - 2 * t);
    relief *= smooth;
  }

  return Math.max(-0.08, Math.min(0.66, relief));
}

const SQRT1_2 = Math.SQRT1_2;

/**
 * Exact outward low-side cliff-face unit normals `[lowNx, lowNz]` for all 20 Factorio `CliffOrientation`
 * indices (`0..19` in `west_to_east .. none_to_north` order).
 * In Factorio's `(East = +X, South = +Z)` coordinate frame, walking along the contour from `from -> to`
 * always keeps the high terrace on the left and faces the exposed cliff drop-off strictly to the right.
 */
export const CAPYTORIO_FACTORIO_CLIFF_LOW_NORMALS: readonly (readonly [number, number])[] = [
  [0, 1], // 0: west_to_east -> faces South (+Z)
  [-1, 0], // 1: north_to_south -> faces West (-X)
  [0, -1], // 2: east_to_west -> faces North (-Z)
  [1, 0], // 3: south_to_north -> faces East (+X)
  [SQRT1_2, SQRT1_2], // 4: west_to_north -> faces SE
  [-SQRT1_2, SQRT1_2], // 5: north_to_east -> faces SW
  [-SQRT1_2, -SQRT1_2], // 6: east_to_south -> faces NW
  [SQRT1_2, -SQRT1_2], // 7: south_to_west -> faces NE
  [-SQRT1_2, SQRT1_2], // 8: west_to_south -> faces SW
  [-SQRT1_2, -SQRT1_2], // 9: north_to_west -> faces NW
  [SQRT1_2, -SQRT1_2], // 10: east_to_north -> faces NE
  [SQRT1_2, SQRT1_2], // 11: south_to_east -> faces SE
  [0, 1], // 12: west_to_none -> faces South (+Z)
  [0, 1], // 13: none_to_east -> faces South (+Z)
  [0, -1], // 14: east_to_none -> faces North (-Z)
  [0, -1], // 15: none_to_west -> faces North (-Z)
  [-1, 0], // 16: north_to_none -> faces West (-X)
  [-1, 0], // 17: none_to_south -> faces West (-X)
  [1, 0], // 18: south_to_none -> faces East (+X)
  [1, 0], // 19: none_to_north -> faces East (+X)
];

/**
 * Returns the exact outward unit normal `[lowNx, lowNz]` pointing from the high Factorio plateau
 * down toward the lower terrace for a 1-based `cliffMask` code (`1..20`, i.e., `orientationIndex + 1`).
 */
export function getFactorioCliffOutwardNormal(
  cliffCode1Based: number
): readonly [number, number] {
  const idx = (cliffCode1Based | 0) - 1;
  if (idx >= 0 && idx < CAPYTORIO_FACTORIO_CLIFF_LOW_NORMALS.length) {
    return CAPYTORIO_FACTORIO_CLIFF_LOW_NORMALS[idx];
  }
  return CAPYTORIO_FACTORIO_CLIFF_LOW_NORMALS[0];
}

/**
 * Converts Factorio's discrete cliff contour terrace index (`0, 1, 2, ...` above `cliff_elevation_0`)
 * into a 3D plateau elevation step in meters (`0 -> 0m`, `1 -> +2.8m`, `2 -> +5.2m`, ... capped at `8.8m`).
 */
export function computeCapytorioTerraceElevationY(terraceIndex: number): number {
  if (!(terraceIndex > 0)) return 0;
  if (terraceIndex === 1) return 2.8;
  if (terraceIndex === 2) return 5.2;
  return Math.min(8.8, 5.2 + (terraceIndex - 2) * 1.6);
}

/** Distance (in tiles) from an active Factorio cliffiness cell within which 3D cliff terraces keep full `1.0` height. */
export const CLIFF_TERRACE_SUPPORT_FULL_RADIUS_TILES = 12;
/** Distance (in tiles) from an active Factorio cliffiness cell beyond which 3D cliff terraces fade cleanly to `0.0` (flat plains). */
export const CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES = 44;

/**
 * Smooth cubic Hermite cliff-region terrace support envelope (`0..1`) as a function of Euclidean
 * distance (in tiles) to the nearest active Factorio cliffiness lattice point (`cliffiness > 0.5`
 * outside the landing sanctuary).
 * - `distTiles <= 12`: strictly `1.0` (full one-sided cliff terrace & plateau interior)
 * - `12 < distTiles < 44`: smooth 32-tile (80 m) gentle hillside transition (`~0.05` peak grade)
 * - `distTiles >= 44`: strictly `0.0` (completely flat cliff-free plains and starting area)
 */
export function computeCliffTerraceSupportWeight(distTiles: number): number {
  if (!Number.isFinite(distTiles) || distTiles >= CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES) {
    return 0;
  }
  if (distTiles <= CLIFF_TERRACE_SUPPORT_FULL_RADIUS_TILES) {
    return 1;
  }
  const span = CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES - CLIFF_TERRACE_SUPPORT_FULL_RADIUS_TILES;
  const t = (CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES - distTiles) / span;
  return t * t * (3 - 2 * t);
}

/**
 * Computes additional vertical elevation (in meters) contributed by nearby/active procedural cliffs.
 * - Active cliff edge tiles rise sharply (`+1.75m .. +2.45m`)
 * - Active cliff mesa interior tiles (surrounded on 3–4 sides by cliff tiles) rise higher (`+2.65m .. +3.25m`)
 * - Adjacent non-cliff tiles get a gentle talus apron (`+0.12m .. +0.34m`) so cliff walls grow
 *   organically out of the terrain rather than piercing a razor-flat plane.
 */
export function computeCliffTerrainElevationBoostY(
  isCliff: boolean,
  cardinalCliffNeighbors: number,
  diagonalCliffNeighbors: number,
  gx: number,
  gz: number
): number {
  const jag =
    Math.sin(gx * 0.71 + gz * 0.53) * 0.14 +
    Math.cos(gx * 0.37 - gz * 0.89) * 0.10;
  if (isCliff) {
    // 0 neighbors = lone spire (+1.85m), 1-2 = cliff escarpment ridge (+2.15..2.55m), 3-4 = raised mesa plateau (+2.85..3.25m)
    const baseLift =
      cardinalCliffNeighbors >= 4
        ? 3.05
        : cardinalCliffNeighbors === 3
          ? 2.72
          : cardinalCliffNeighbors === 2
            ? 2.38
            : cardinalCliffNeighbors === 1
              ? 2.08
              : 1.82;
    return baseLift + diagonalCliffNeighbors * 0.06 + jag;
  }
  if (cardinalCliffNeighbors > 0) {
    return Math.min(0.38, 0.14 + cardinalCliffNeighbors * 0.08 + Math.max(0, jag * 0.25));
  }
  if (diagonalCliffNeighbors > 0) {
    return Math.min(0.14, diagonalCliffNeighbors * 0.045);
  }
  return 0;
}

/**
 * Computes the vertical ground offset (in meters) for a solid ore tile based on its remaining ore
 * proportion:
 * - Untouched ore (`remainingAmount === initialAmount`) forms a natural small lump (`+0.28m .. +0.52m`)
 * - As ore is extracted, the ground lowers smoothly and proportionally to `remainingAmount / initialAmount`
 * - Fully mined ore (`remainingAmount === 0`) leaves a sunken quarry dip (`-0.82m .. -1.62m`)
 * - Tiles directly under a mining drill bore carve an extra proportional pit pocket (`-0.28m`) so
 *   miners visibly dig their own holes.
 */
export function computeCapytorioOreHeightDeltaY(
  initialAmount: number,
  remainingAmount: number,
  underDrillCore: boolean = false
): number {
  if (!(initialAmount > 0)) return 0;
  const remFrac = Math.max(0, Math.min(1, remainingAmount / initialAmount));
  const minedFrac = 1 - remFrac;

  // Richer center ore tiles form slightly taller initial lumps and excavate deeper quarry pits
  const richnessWeight = Math.max(
    0.72,
    Math.min(1.38, 0.72 + Math.log10(Math.max(100, initialAmount) / 100) * 0.30)
  );

  const initialMoundY = 0.38 * richnessWeight; // ~ +0.27m .. +0.52m lump when untouched
  const depletedDipY = 1.18 * richnessWeight;  // ~ -0.85m .. -1.63m dip when fully mined
  const drillPocketY = underDrillCore ? 0.28 * minedFrac : 0;

  return initialMoundY * remFrac - depletedDipY * minedFrac - drillPocketY;
}

/**
 * Computes the dimensionless slope grade (`rise / run`) of a belt tile.
 * Positive = uphill climb, negative = downhill descent, zero = flat.
 */
export function computeBeltSlopeGrade(
  entryY: number,
  exitY: number,
  tileSize: number = CAPYTORIO_TILE_SIZE
): number {
  if (!(tileSize > 0)) return 0;
  return (exitY - entryY) / tileSize;
}

/**
 * Gravity slowdown multiplier for conveyor belts climbing uphill slopes out of quarry pits or up hills.
 * - Flat or downhill (`grade <= 0.04`): strictly `1.0` (preserves 100% flat-ground Factorio belt throughput)
 * - Uphill (`grade > 0.04`): smoothly decreases toward `BELT_SLOPE_MIN_SPEED_MULT` (`0.35x`) as grade steepens
 */
export function computeBeltSlopeSpeedMultiplier(grade: number): number {
  if (grade <= BELT_SLOPE_SLOWDOWN_START_GRADE) return 1.0;
  return Math.max(
    BELT_SLOPE_MIN_SPEED_MULT,
    1.0 / (1.0 + (grade - BELT_SLOPE_SLOWDOWN_START_GRADE) * 2.4)
  );
}

/**
 * Returns `0..1` bucket-elevator growth factor for an uphill belt tile.
 * As a belt climbing out of a miner pit gets steeper and slower, conveyor buckets sprout
 * and grow proportionally (`0` on flat/downhill belts, `1` on steep quarry ramps).
 */
export function computeBeltBucketGrowth01(grade: number): number {
  if (grade <= BELT_BUCKET_GROWTH_START_GRADE) return 0;
  const span = BELT_BUCKET_GROWTH_FULL_GRADE - BELT_BUCKET_GROWTH_START_GRADE;
  return Math.max(0, Math.min(1, (grade - BELT_BUCKET_GROWTH_START_GRADE) / span));
}

/**
 * Populates complete slope, pitch, length-stretch, slowdown, and bucket-growth geometry for a belt tile.
 */
export function evaluateBeltSlopeInfo(
  entryY: number,
  exitY: number,
  tileSize: number = CAPYTORIO_TILE_SIZE,
  out: CapytorioBeltSlopeInfo = {
    entryY: 0,
    exitY: 0,
    midY: 0,
    deltaY: 0,
    grade: 0,
    pitchRad: 0,
    lenScale: 1,
    speedMult: 1,
    bucketGrowth01: 0,
  }
): CapytorioBeltSlopeInfo {
  const deltaY = exitY - entryY;
  const grade = tileSize > 0 ? deltaY / tileSize : 0;
  const pitchRad = Math.atan2(deltaY, tileSize);
  const lenScale = tileSize > 0 ? Math.hypot(tileSize, deltaY) / tileSize : 1;
  out.entryY = entryY;
  out.exitY = exitY;
  out.midY = (entryY + exitY) * 0.5;
  out.deltaY = deltaY;
  out.grade = grade;
  out.pitchRad = pitchRad;
  out.lenScale = lenScale;
  out.speedMult = computeBeltSlopeSpeedMultiplier(grade);
  out.bucketGrowth01 = computeBeltBucketGrowth01(grade);
  return out;
}
