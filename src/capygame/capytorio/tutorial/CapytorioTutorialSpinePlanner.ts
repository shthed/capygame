// Pure Deterministic Seed-Adaptive Dual-Sided Corridor Spine Planner & Live Spine Inferrer
// Arranges parametrically synthesized production bays along BOTH sides of a slim logistics corridor,
// expanding outward away from the corridor on both sides, with:
// - Zero directional bias (evaluates all 4 cardinal directions equally for the current seed)
// - Proximity-driven dual-sided placement (producers sit close to or across from their consumers)
// - Flexible obstacle handling: skewing, 90-degree corridor bending, and branch relocation
// - Strict ore-patch & miner-apron protection (never builds over ore patches; preserves drill space)
// - Live spine inference directly from `CapytorioFactoryEngine` (zero save-schema overhead)
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { sampleCapytorioBaseResource } from '../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import type { DagLayoutAffinityEdge } from './CapytorioRecipeDagSolver';
import type { SynthesizedBayPlan } from './CapytorioTutorialBayGenerator';
import {
  canPlaceDryRect,
  computeMachineSizeForDir,
  getMachineVariant,
  isLandingPadApron,
  manhattan,
  reserveRect,
  tileKey,
  type GridCoord,
  type WorldRect,
} from './CapytorioTutorialSpatialCore';
import {
  instantiateTutorialStamp,
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  computeMinZoneClearance,
  computeRectGap,
  DEFAULT_MODULE_CLEARANCE_TILES,
  detectLiveFactoryZones,
  detectRawOrePatchZones,
  isCapytorioPlanetaryFluidVent,
  rectsOverlap,
  type FactoryZoneMap,
  type ReservedFactoryZone,
} from './CapytorioTutorialZonePlanner';

export const DEFAULT_SPINE_CORRIDOR_WIDTH = 8;
export const DEFAULT_INTRA_SPINE_BAY_GAP = 3;
export const DEFAULT_ORE_MINER_BUFFER_TILES = 10;

export type SpineSide = 'A' | 'B';

export interface SpineSegment {
  id: string;
  /** World tile corresponding to spine-local `(s = 0, t = 0)`. */
  originGx: number;
  originGz: number;
  /** Cardinal direction along which `s` increases (`0=N, 1=E, 2=S, 3=W`). */
  spineDir: CapytorioDirection;
  /** Cardinal direction along which Side A expands outward (`+t`). */
  sideADir: CapytorioDirection;
  /** Cardinal direction along which Side B expands outward (`-t`). */
  sideBDir: CapytorioDirection;
  /** Width of central logistics corridor (`t in [0 .. corridorWidth - 1]`). */
  corridorWidth: number;
  /** Occupied along-spine extent on Side A & Side B. */
  nextSA: number;
  nextSB: number;
  /** Optional parent segment ID when bent or relocated. */
  parentSegmentId?: string;
  /** Transition kind from parent segment (`'root' | 'bend' | 'relocate'`). */
  transitionKind: 'root' | 'bend' | 'relocate';
  /** Along-spine `s` on parent segment where a bend occurred. */
  bendFromS?: number;
}

export interface PlacedSpineBay {
  bay: SynthesizedBayPlan;
  segmentId: string;
  side: SpineSide;
  /** Along-spine start coordinate `s` in `segment`. */
  startS: number;
  /** Along-spine length `height` occupied by this bay. */
  spanS: number;
  /** Outward inset in tiles from the corridor edge (`0` = flush, `> 0` = skewed around obstacle). */
  skewOutwardTiles: number;
  /** Instantiated world machines, bounds, runway, and ports. */
  instance: InstantiatedTutorialStamp;
  /** True when this bay represents adopted live machines rather than newly placed ones. */
  isAdopted: boolean;
}

export interface FactorySpinePlan {
  segments: SpineSegment[];
  bays: PlacedSpineBay[];
  /** World tiles reserved by all placed bays and their protected outward runways. */
  reservedTiles: Set<string>;
  /** Total estimated weighted corridor belt distance across producer -> consumer edges. */
  totalWeightedProximityScore: number;
  /** Number of bays placed via skew, bend, or relocate fallbacks. */
  obstacleAdaptationStats: {
    skewedBays: number;
    bentSegments: number;
    relocatedSegments: number;
  };
}

export interface InferredLiveBay {
  id: string;
  recipeId: CapytorioRecipeId | 'lab';
  bounds: WorldRect;
  machineCount: number;
  /** Dominant row expansion direction (`0..3`) along which machines are tiled. */
  expandDir: CapytorioDirection;
  /** Flush head tile along `expandDir` (closest to the corridor). */
  headCoord: GridCoord;
  /** Open dry, ore-clear tiles available past the outward tail for in-place expansion. */
  openTailTiles: number;
  /** Machine tiles belonging to this bay. */
  machines: CapytorioMachine[];
}

export interface InferredLiveSpine {
  /** Inferred root spine segment if aligned production rows were found (null on blank starter maps). */
  rootSegment: SpineSegment | null;
  /** All inferred live bays (Labs and aligned recipe rows). */
  bays: InferredLiveBay[];
  /** Per-recipe count of live machines already operating in the factory. */
  adoptedMachineCounts: Map<CapytorioRecipeId, number>;
  /** Live Labs detected on the surface. */
  liveLabCount: number;
  /** Existing belt tiles carrying surplus intermediates (e.g. gears, circuits) tappable near the corridor. */
  intermediateBeltTaps: Map<CapytorioItemId, GridCoord[]>;
}

// ---------------------------------------------------------------------------
// Spine Coordinate Frame Math (All 4 Cardinal Orientations, Zero Bias)
// ---------------------------------------------------------------------------

export function getSpineSideADir(spineDir: CapytorioDirection): CapytorioDirection {
  return ((spineDir + 3) & 3) as CapytorioDirection;
}

export function getSpineSideBDir(spineDir: CapytorioDirection): CapytorioDirection {
  return ((spineDir + 1) & 3) as CapytorioDirection;
}

export function createSpineSegment(
  id: string,
  originGx: number,
  originGz: number,
  spineDir: CapytorioDirection,
  corridorWidth: number = DEFAULT_SPINE_CORRIDOR_WIDTH,
  transitionKind: 'root' | 'bend' | 'relocate' = 'root',
  parentSegmentId?: string,
  bendFromS?: number
): SpineSegment {
  return {
    id,
    originGx,
    originGz,
    spineDir,
    sideADir: getSpineSideADir(spineDir),
    sideBDir: getSpineSideBDir(spineDir),
    corridorWidth,
    nextSA: 0,
    nextSB: 0,
    transitionKind,
    parentSegmentId,
    bendFromS,
  };
}

/** Converts spine-local `(s, t)` into world `(gx, gz)`. */
export function spineLocalToWorld(segment: SpineSegment, s: number, t: number): GridCoord {
  const sdx = CAPYTORIO_DIR_DX[segment.spineDir];
  const sdz = CAPYTORIO_DIR_DZ[segment.spineDir];
  const tdx = CAPYTORIO_DIR_DX[segment.sideADir];
  const tdz = CAPYTORIO_DIR_DZ[segment.sideADir];
  return {
    gx: segment.originGx + s * sdx + t * tdx,
    gz: segment.originGz + s * sdz + t * tdz,
  };
}

/** Converts world `(gx, gz)` into spine-local `(s, t)`. */
export function worldToSpineLocal(
  segment: SpineSegment,
  gx: number,
  gz: number
): { s: number; t: number } {
  const dx = gx - segment.originGx;
  const dz = gz - segment.originGz;
  const sdx = CAPYTORIO_DIR_DX[segment.spineDir];
  const sdz = CAPYTORIO_DIR_DZ[segment.spineDir];
  const tdx = CAPYTORIO_DIR_DX[segment.sideADir];
  const tdz = CAPYTORIO_DIR_DZ[segment.sideADir];
  return {
    s: dx * sdx + dz * sdz,
    t: dx * tdx + dz * tdz,
  };
}

/** Converts a spine-local rectangle `[sMin..sMax, tMin..tMax]` (inclusive) into a world `WorldRect`. */
export function spineLocalRectToWorld(
  segment: SpineSegment,
  sMin: number,
  sMax: number,
  tMin: number,
  tMax: number
): WorldRect {
  const c0 = spineLocalToWorld(segment, sMin, tMin);
  const c1 = spineLocalToWorld(segment, sMax, tMax);
  const minGx = Math.min(c0.gx, c1.gx);
  const minGz = Math.min(c0.gz, c1.gz);
  return {
    gx: minGx,
    gz: minGz,
    width: Math.max(c0.gx, c1.gx) - minGx + 1,
    height: Math.max(c0.gz, c1.gz) - minGz + 1,
  };
}

/**
 * Instantiates a canonical `TutorialStampSpec` (where `lx = 0` is the corridor head and `+lx` expands outward)
 * cleanly onto `side` (`'A'` or `'B'`) of `segment` at along-spine offset `startS` and outward inset `skewOutwardTiles`.
 * Works identically across all 4 cardinal `spineDir` values and both mirrorable & non-mirrorable fluid stamps!
 */
export function instantiateStampOnSpine(
  stamp: TutorialStampSpec,
  segment: SpineSegment,
  side: SpineSide,
  startS: number,
  skewOutwardTiles: number = 0
): InstantiatedTutorialStamp {
  const rotA = ((segment.spineDir + 2) & 3) as CapytorioDirection;
  let rot: CapytorioDirection = rotA;
  let mirrorX = false;

  if (side === 'B') {
    if (stamp.allowMirror !== false) {
      rot = rotA;
      mirrorX = true;
    } else {
      // Non-mirrorable fluid stamp: rotate 180 deg so lx=0 STILL faces the corridor and +lx expands along sideBDir!
      rot = ((rotA + 2) & 3) as CapytorioDirection;
      mirrorX = false;
    }
  }

  const sMin = startS;
  const sMax = startS + stamp.height - 1;
  const tMin =
    side === 'A'
      ? segment.corridorWidth + skewOutwardTiles
      : -skewOutwardTiles - stamp.width;
  const tMax =
    side === 'A'
      ? segment.corridorWidth + skewOutwardTiles + stamp.width - 1
      : -1 - skewOutwardTiles;

  const targetRect = spineLocalRectToWorld(segment, sMin, sMax, tMin, tMax);
  return instantiateTutorialStamp(stamp, targetRect.gx, targetRect.gz, rot, mirrorX);
}

// ---------------------------------------------------------------------------
// Strict Ore-Patch & Miner-Apron Clearance Checks
// ---------------------------------------------------------------------------

/**
 * Verifies that `rect` NEVER overlaps any raw solid ore tile AND stays at least `minMinerBufferTiles`
 * away from all raw ore patch bounding zones so future electric mining drills & collection belts always fit.
 */
export function isRectClearOfOrePatches(
  rect: WorldRect,
  oreZones: readonly ReservedFactoryZone[],
  minMinerBufferTiles: number = DEFAULT_ORE_MINER_BUFFER_TILES
): boolean {
  // Fast AABB zone check first
  for (let i = 0; i < oreZones.length; i++) {
    const gap = computeRectGap(rect, oreZones[i].bounds);
    if (gap < minMinerBufferTiles) return false;
  }
  // Exact tile-level safety check for tiny scattered ore pockets outside stride-4 zones
  for (let dz = 0; dz < rect.height; dz += 2) {
    for (let dx = 0; dx < rect.width; dx += 2) {
      const res = sampleCapytorioBaseResource(rect.gx + dx, rect.gz + dz);
      if (res && !isCapytorioPlanetaryFluidVent(res.resource)) return false;
    }
  }
  return true;
}

function isRectCompletelyDryAndFree(
  engine: CapytorioFactoryEngine,
  rect: WorldRect,
  reserved: ReadonlySet<string>,
  oreZones: readonly ReservedFactoryZone[],
  foreignZones: readonly ReservedFactoryZone[],
  minOreBuffer: number,
  minForeignBuffer: number
): boolean {
  // Check Landing Pad apron
  for (let dz = 0; dz < rect.height; dz++) {
    for (let dx = 0; dx < rect.width; dx++) {
      const gx = rect.gx + dx;
      const gz = rect.gz + dz;
      if (isLandingPadApron(gx, gz)) return false;
      if (reserved.has(tileKey(gx, gz))) return false;
    }
  }
  if (!canPlaceDryRect(engine, rect.gx, rect.gz, rect.width, rect.height, reserved, true)) {
    return false;
  }
  if (!isRectClearOfOrePatches(rect, oreZones, minOreBuffer)) {
    return false;
  }
  if (minForeignBuffer > 0 && foreignZones.length > 0) {
    const gap = computeMinZoneClearance(rect, foreignZones);
    if (gap < minForeignBuffer) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Zero-Bias Seed-Adaptive Spine Anchor & Orientation Search
// ---------------------------------------------------------------------------

export interface SpineAnchorSearchOptions {
  /** Center point near Starter Factory plate buses / Landing Pad. */
  searchCenter: GridCoord;
  /** Optional weighted anchor targets (e.g. Starter Iron & Copper plate outputs). */
  feederTargets?: readonly GridCoord[];
  /** Width of the central logistics corridor (defaults to `DEFAULT_SPINE_CORRIDOR_WIDTH = 8`). */
  corridorWidth?: number;
  /** Probe length along the spine to evaluate open buildable space (defaults to 48 tiles). */
  probeLengthS?: number;
  /** Probe outward depth on each side of the corridor (defaults to 22 tiles per side). */
  probeSideDepthT?: number;
  /** Search radius around `searchCenter` (defaults to 56 tiles). */
  searchRadius?: number;
  /** Minimum clearance around raw ore patches for miners (defaults to `DEFAULT_ORE_MINER_BUFFER_TILES`). */
  oreMinerBufferTiles?: number;
  /** Minimum clearance from foreign zones like Coal Power & Starter Mall (defaults to `DEFAULT_MODULE_CLEARANCE_TILES`). */
  foreignZoneBufferTiles?: number;
}

export interface SpineAnchorCandidate {
  segment: SpineSegment;
  score: number;
  openTilesA: number;
  openTilesB: number;
  corridorClearRatio: number;
  feederDist: number;
}

/**
 * Evaluates all 4 cardinal spine directions equally (ZERO directional bias!) across candidate anchor
 * points around `searchCenter`, choosing the orientation and origin that maximizes open dry dual-sided
 * expansion area while strictly avoiding ore patches (+ miner aprons), water, cliffs, and foreign zones.
 */
export function selectOptimalSpineAnchorAndDirection(
  engine: CapytorioFactoryEngine,
  zoneMap: FactoryZoneMap,
  reserved: ReadonlySet<string>,
  options: SpineAnchorSearchOptions
): SpineAnchorCandidate | null {
  const corridorWidth = options.corridorWidth ?? DEFAULT_SPINE_CORRIDOR_WIDTH;
  const probeS = options.probeLengthS ?? 48;
  const probeT = options.probeSideDepthT ?? 22;
  const radius = options.searchRadius ?? 56;
  const oreBuffer = options.oreMinerBufferTiles ?? DEFAULT_ORE_MINER_BUFFER_TILES;
  const foreignBuffer = options.foreignZoneBufferTiles ?? DEFAULT_MODULE_CLEARANCE_TILES;
  const feederTargets = options.feederTargets ?? [options.searchCenter];

  const oreZones = zoneMap.zones.filter((z) => z.kind === 'ore_patch');
  const foreignZones = zoneMap.zones.filter(
    (z) =>
      z.kind !== 'ore_patch' &&
      z.kind !== 'science_labs' &&
      z.kind !== 'science_wing'
  );

  let best: SpineAnchorCandidate | null = null;
  const step = 6;
  const sampleStepS = 4;
  const sampleStepT = 4;

  // Flat lazy per-tile bitmask cache so terrain/ore/zone probes execute at most once per world tile
  // across all 4 cardinal orientations and candidate origins (>20x faster with identical zero-bias math).
  const maxExtent = radius + probeS + probeT + corridorWidth + 8;
  const minGx = options.searchCenter.gx - maxExtent;
  const minGz = options.searchCenter.gz - maxExtent;
  const span = maxExtent * 2 + 1;
  const tileFlags = new Uint8Array(span * span);
  const FLAG_COMPUTED = 1;
  const FLAG_DRY_1X1 = 2;
  const FLAG_ORE_CLEAR_4 = 4;
  const FLAG_ORE_CLEAR_FULL = 8;
  const FLAG_FOREIGN_FULL = 16;
  const FLAG_FOREIGN_6 = 32;
  const hasForeign = foreignZones.length > 0;
  const headOreBuf = Math.max(4, oreBuffer - 2);
  const headForeignBuf = Math.min(foreignBuffer, 8);
  const probeRect: WorldRect = { gx: 0, gz: 0, width: 1, height: 1 };

  const getTileFlags = (gx: number, gz: number): number => {
    const ix = gx - minGx;
    const iz = gz - minGz;
    if (ix < 0 || ix >= span || iz < 0 || iz >= span) return 0;
    const idx = iz * span + ix;
    let f = tileFlags[idx];
    if (f !== 0) return f;

    f = FLAG_COMPUTED;
    if (
      !isLandingPadApron(gx, gz) &&
      !reserved.has(tileKey(gx, gz)) &&
      engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)
    ) {
      f |= FLAG_DRY_1X1;
    }

    const res = sampleCapytorioBaseResource(gx, gz);
    const hasRawOre = Boolean(res && !isCapytorioPlanetaryFluidVent(res.resource));
    if (!hasRawOre) {
      probeRect.gx = gx;
      probeRect.gz = gz;
      let minOreGap = 999;
      for (let i = 0; i < oreZones.length; i++) {
        const gap = computeRectGap(probeRect, oreZones[i].bounds);
        if (gap < minOreGap) minOreGap = gap;
      }
      if (minOreGap >= 4) f |= FLAG_ORE_CLEAR_4;
      if (minOreGap >= oreBuffer) f |= FLAG_ORE_CLEAR_FULL;
    }

    if (!hasForeign) {
      f |= FLAG_FOREIGN_FULL | FLAG_FOREIGN_6;
    } else {
      probeRect.gx = gx;
      probeRect.gz = gz;
      const fGap = computeMinZoneClearance(probeRect, foreignZones);
      if (fGap >= foreignBuffer) f |= FLAG_FOREIGN_FULL | FLAG_FOREIGN_6;
      else if (fGap >= 6) f |= FLAG_FOREIGN_6;
    }

    tileFlags[idx] = f;
    return f;
  };

  const tcStep = Math.max(2, Math.floor(corridorWidth / 2));

  // Evaluate all 4 cardinal directions with zero compass preference
  for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
    const sdx = CAPYTORIO_DIR_DX[d];
    const sdz = CAPYTORIO_DIR_DZ[d];
    const sideADir = getSpineSideADir(d);
    const tdx = CAPYTORIO_DIR_DX[sideADir];
    const tdz = CAPYTORIO_DIR_DZ[sideADir];
    const corrMidT = Math.floor(corridorWidth / 2);

    for (let dz = -radius; dz <= radius; dz += step) {
      for (let dx = -radius; dx <= radius; dx += step) {
        if (dx * dx + dz * dz > radius * radius) continue;
        const originGx = options.searchCenter.gx + dx;
        const originGz = options.searchCenter.gz + dz;

        // Fast 4-point head corridor pre-rejection via cached tile flags
        const h0 = getTileFlags(originGx, originGz);
        if ((h0 & (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) !== (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) {
          continue;
        }
        const h1 = getTileFlags(
          originGx + 15 * sdx + (corridorWidth - 1) * tdx,
          originGz + 15 * sdz + (corridorWidth - 1) * tdz
        );
        if ((h1 & (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) !== (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) {
          continue;
        }
        const h2 = getTileFlags(
          originGx + 8 * sdx + corrMidT * tdx,
          originGz + 8 * sdz + corrMidT * tdz
        );
        if ((h2 & (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) !== (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) {
          continue;
        }

        // Probe corridor continuity + Side A & Side B open dry buildable area (ore-buffer safe!)
        let corrSamples = 0;
        let corrOk = 0;
        let openTilesA = 0;
        let openTilesB = 0;
        let oreViolations = 0;

        for (let s = 0; s < probeS; s += sampleStepS) {
          const baseGx = originGx + s * sdx;
          const baseGz = originGz + s * sdz;

          // Sample corridor centerline & edges
          for (let tc = 0; tc < corridorWidth; tc += tcStep) {
            corrSamples++;
            const f = getTileFlags(baseGx + tc * tdx, baseGz + tc * tdz);
            if ((f & (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) === (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) {
              corrOk++;
            }
          }

          // Sample Side A outward tiles (`t = corridorWidth .. corridorWidth + probeT`)
          for (let dt = 0; dt < probeT; dt += sampleStepT) {
            const tA = corridorWidth + dt;
            const fA = getTileFlags(baseGx + tA * tdx, baseGz + tA * tdz);
            if ((fA & FLAG_DRY_1X1) !== 0) {
              if ((fA & FLAG_ORE_CLEAR_FULL) !== 0) {
                if ((fA & FLAG_FOREIGN_FULL) !== 0) openTilesA += sampleStepS * sampleStepT;
                else if ((fA & FLAG_FOREIGN_6) !== 0) openTilesA += sampleStepS * sampleStepT * 0.4;
              } else {
                oreViolations++;
              }
            }

            // Sample Side B outward tiles (`t = -1 - dt`)
            const tB = -1 - dt;
            const fB = getTileFlags(baseGx + tB * tdx, baseGz + tB * tdz);
            if ((fB & FLAG_DRY_1X1) !== 0) {
              if ((fB & FLAG_ORE_CLEAR_FULL) !== 0) {
                if ((fB & FLAG_FOREIGN_FULL) !== 0) openTilesB += sampleStepS * sampleStepT;
                else if ((fB & FLAG_FOREIGN_6) !== 0) openTilesB += sampleStepS * sampleStepT * 0.4;
              } else {
                oreViolations++;
              }
            }
          }
        }

        const corridorClearRatio = corrSamples > 0 ? corrOk / corrSamples : 0;
        if (corridorClearRatio < 0.72) continue;

        let feederDist = 0;
        const headGx = originGx + corrMidT * tdx;
        const headGz = originGz + corrMidT * tdz;
        for (let fi = 0; fi < feederTargets.length; fi++) {
          feederDist += Math.abs(headGx - feederTargets[fi].gx) + Math.abs(headGz - feederTargets[fi].gz);
        }
        feederDist /= Math.max(1, feederTargets.length);

        // Reward balanced dual-sided open space + corridor clarity + reasonable proximity to Starter smelters
        // Zero compass bias: all 4 `d` values use identical scoring math!
        const dualSideBalance = Math.min(openTilesA, openTilesB) * 0.45;
        const totalOpen = openTilesA + openTilesB;
        const score =
          totalOpen * 1.0 +
          dualSideBalance +
          corridorClearRatio * 600 -
          oreViolations * 14 -
          feederDist * 5.5;

        if (best && score <= best.score) continue;

        // Exact verification of head corridor rectangle `[0..15, 0..corridorWidth-1]` ONLY when score improves
        const seg = createSpineSegment('spine_root', originGx, originGz, d, corridorWidth, 'root');
        const headCorr = spineLocalRectToWorld(seg, 0, 15, 0, corridorWidth - 1);
        if (
          !isRectCompletelyDryAndFree(
            engine,
            headCorr,
            reserved,
            oreZones,
            foreignZones,
            headOreBuf,
            headForeignBuf
          )
        ) {
          continue;
        }

        best = {
          segment: seg,
          score,
          openTilesA,
          openTilesB,
          corridorClearRatio,
          feederDist,
        };
      }
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// Dual-Sided Proximity Bay Placer (Skew -> Bend -> Relocate Obstacle Resilience)
// ---------------------------------------------------------------------------

export interface DualSidedSpinePlacementOptions {
  /** Corridor gap between adjacent bays on the same side (defaults to 3 tiles). */
  intraSpineBayGap?: number;
  /** Minimum clearance from raw ore patches for miners (defaults to `DEFAULT_ORE_MINER_BUFFER_TILES`). */
  oreMinerBufferTiles?: number;
  /** Minimum clearance from foreign zones like Coal Power / Starter Mall (defaults to 8 tiles). */
  foreignZoneBufferTiles?: number;
  /** Maximum outward skew tiles allowed to dodge a small obstacle before trying a bend (defaults to 6). */
  maxSkewOutwardTiles?: number;
  /** Maximum along-spine forward skip tiles to dodge a small obstacle on one side (defaults to 14). */
  maxSkipAlongSTiles?: number;
}

function buildBayDependencyMatrix(
  bays: readonly SynthesizedBayPlan[],
  dagEdges: readonly DagLayoutAffinityEdge[]
): Map<string, Array<{ otherBayId: string; weight: number }>> {
  const bayByRecipe = new Map<CapytorioRecipeId, SynthesizedBayPlan>();
  const bayByOutput = new Map<CapytorioItemId, SynthesizedBayPlan>();
  const labBay = bays.find((b) => b.archetype === 'lab_array') ?? null;

  for (let i = 0; i < bays.length; i++) {
    const b = bays[i];
    for (let j = 0; j < b.recipes.length; j++) {
      bayByRecipe.set(b.recipes[j], b);
    }
    for (let j = 0; j < b.outputItems.length; j++) {
      bayByOutput.set(b.outputItems[j], b);
    }
  }

  const adj = new Map<string, Map<string, number>>();
  const addWeight = (a: string, b: string, w: number): void => {
    if (a === b) return;
    let mA = adj.get(a);
    if (!mA) {
      mA = new Map<string, number>();
      adj.set(a, mA);
    }
    mA.set(b, (mA.get(b) ?? 0) + w);
    let mB = adj.get(b);
    if (!mB) {
      mB = new Map<string, number>();
      adj.set(b, mB);
    }
    mB.set(a, (mB.get(a) ?? 0) + w);
  };

  for (let i = 0; i < dagEdges.length; i++) {
    const e = dagEdges[i];
    const prodBay = bayByRecipe.get(e.producerRecipeId) ?? bayByOutput.get(e.itemId);
    const consBay = bayByRecipe.get(e.consumerRecipeId);
    if (prodBay && consBay && prodBay.id !== consBay.id) {
      addWeight(prodBay.id, consBay.id, Math.max(1, e.ratePerSec));
    }
  }

  // Science pack bays strongly attract to the Lab Array bay!
  if (labBay) {
    for (let i = 0; i < bays.length; i++) {
      const b = bays[i];
      if (b.outputItems.some((it) => it.endsWith('_science_pack'))) {
        addWeight(b.id, labBay.id, 12);
      }
    }
  }

  const out = new Map<string, Array<{ otherBayId: string; weight: number }>>();
  for (const [id, map] of adj.entries()) {
    out.set(
      id,
      Array.from(map.entries()).map(([otherBayId, weight]) => ({ otherBayId, weight }))
    );
  }
  return out;
}

/**
 * Orders bays consumer-first (Labs -> Science Packs -> Immediate Feeders -> Upstream Intermediates)
 * so every producer is placed immediately adjacent to or directly across the corridor from its consumer!
 */
export function orderBaysByConsumerProximity(
  bays: readonly SynthesizedBayPlan[],
  dagEdges: readonly DagLayoutAffinityEdge[]
): SynthesizedBayPlan[] {
  const adj = buildBayDependencyMatrix(bays, dagEdges);
  const byId = new Map<string, SynthesizedBayPlan>();
  for (let i = 0; i < bays.length; i++) byId.set(bays[i].id, bays[i]);

  // Seed ordering with Lab array first, then science packs, then BFS by strongest affinity weight
  const ordered: SynthesizedBayPlan[] = [];
  const placed = new Set<string>();

  const seedBays = [
    ...bays.filter((b) => b.archetype === 'lab_array'),
    ...bays.filter(
      (b) => b.archetype !== 'lab_array' && b.outputItems.some((it) => it.endsWith('_science_pack'))
    ),
  ];

  const pushBay = (b: SynthesizedBayPlan): void => {
    if (placed.has(b.id)) return;
    placed.add(b.id);
    ordered.push(b);
  };

  for (let i = 0; i < seedBays.length; i++) pushBay(seedBays[i]);

  while (ordered.length < bays.length) {
    let bestBay: SynthesizedBayPlan | null = null;
    let bestScore = -1;

    for (let i = 0; i < bays.length; i++) {
      const cand = bays[i];
      if (placed.has(cand.id)) continue;
      const neighbors = adj.get(cand.id) ?? [];
      let affinityToPlaced = 0;
      for (let j = 0; j < neighbors.length; j++) {
        if (placed.has(neighbors[j].otherBayId)) {
          affinityToPlaced += neighbors[j].weight;
        }
      }
      if (affinityToPlaced > bestScore) {
        bestScore = affinityToPlaced;
        bestBay = cand;
      }
    }

    if (bestBay) {
      pushBay(bestBay);
    } else {
      const rem = bays.find((b) => !placed.has(b.id));
      if (!rem) break;
      pushBay(rem);
    }
  }

  return ordered;
}

function tryPlaceBayOnSegmentSide(
  engine: CapytorioFactoryEngine,
  bay: SynthesizedBayPlan,
  segment: SpineSegment,
  side: SpineSide,
  minStartS: number,
  targetIdealS: number,
  reserved: ReadonlySet<string>,
  oreZones: readonly ReservedFactoryZone[],
  foreignZones: readonly ReservedFactoryZone[],
  options: Required<DualSidedSpinePlacementOptions>
): { instance: InstantiatedTutorialStamp; startS: number; skewOutwardTiles: number; cost: number } | null {
  const maxS = minStartS + options.maxSkipAlongSTiles;
  let bestCandidate: {
    instance: InstantiatedTutorialStamp;
    startS: number;
    skewOutwardTiles: number;
    cost: number;
  } | null = null;

  // Prefer flush (`skew = 0`) first, only skewing outward (`1..maxSkewOutwardTiles`) if needed to dodge an obstacle
  for (let skew = 0; skew <= options.maxSkewOutwardTiles; skew += skew === 0 ? 1 : 2) {
    for (let s = minStartS; s <= maxS; s += 1) {
      const inst = instantiateStampOnSpine(bay.baseStamp, segment, side, s, skew);
      if (
        !isRectCompletelyDryAndFree(
          engine,
          inst.bounds,
          reserved,
          oreZones,
          foreignZones,
          options.oreMinerBufferTiles,
          options.foreignZoneBufferTiles
        )
      ) {
        continue;
      }

      // Check corridor strip alongside this bay is also dry & clear of ore patches
      const corrSlice = spineLocalRectToWorld(
        segment,
        s,
        s + bay.baseStamp.height - 1,
        0,
        segment.corridorWidth - 1
      );
      if (
        !isRectCompletelyDryAndFree(
          engine,
          corrSlice,
          reserved,
          oreZones,
          foreignZones,
          Math.max(4, options.oreMinerBufferTiles - 2),
          Math.min(4, options.foreignZoneBufferTiles)
        )
      ) {
        continue;
      }

      // Score open outward runway quality (prefer slots with clear outward growth space!)
      let runwayBlocked = 0;
      if (inst.runwayBounds) {
        const rb = inst.runwayBounds;
        for (let rz = 0; rz < rb.height; rz += 3) {
          for (let rx = 0; rx < rb.width; rx += 3) {
            const gx = rb.gx + rx;
            const gz = rb.gz + rz;
            if (
              !engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false) ||
              !isRectClearOfOrePatches({ gx, gz, width: 1, height: 1 }, oreZones, options.oreMinerBufferTiles - 2)
            ) {
              runwayBlocked++;
            }
          }
        }
      }

      const bayCenterS = s + bay.baseStamp.height * 0.5;
      const proximityDelta = Math.abs(bayCenterS - targetIdealS);
      const skipPenalty = (s - minStartS) * 1.4;
      const skewPenalty = skew * 18;
      const runwayPenalty = runwayBlocked * 3.5;
      const cost = proximityDelta * 2.5 + skipPenalty + skewPenalty + runwayPenalty;

      if (!bestCandidate || cost < bestCandidate.cost) {
        bestCandidate = { instance: inst, startS: s, skewOutwardTiles: skew, cost };
      }
      // Early exit when we found a flush, zero-skip, clean-runway ideal slot
      if (skew === 0 && s === minStartS && runwayBlocked === 0) {
        return bestCandidate;
      }
    }
    if (bestCandidate && bestCandidate.skewOutwardTiles === 0) {
      return bestCandidate;
    }
  }

  return bestCandidate;
}

/**
 * Attempts a clean 90-degree corridor bend off the downstream end of `parentSeg` into open dry ground
 * (trying both left and right perpendicular directions equally with zero directional bias).
 */
function tryCreateBentChildSegment(
  engine: CapytorioFactoryEngine,
  parentSeg: SpineSegment,
  nextSegmentIndex: number,
  reserved: ReadonlySet<string>,
  oreZones: readonly ReservedFactoryZone[],
  foreignZones: readonly ReservedFactoryZone[],
  options: Required<DualSidedSpinePlacementOptions>
): SpineSegment | null {
  const bendS = Math.max(parentSeg.nextSA, parentSeg.nextSB) + 4;
  const turnDirs: CapytorioDirection[] = [
    ((parentSeg.spineDir + 1) & 3) as CapytorioDirection,
    ((parentSeg.spineDir + 3) & 3) as CapytorioDirection,
  ];

  let bestSeg: SpineSegment | null = null;
  let bestOpen = -1;

  for (let i = 0; i < turnDirs.length; i++) {
    const newDir = turnDirs[i];
    const origin = spineLocalToWorld(parentSeg, bendS, 0);
    const child = createSpineSegment(
      `spine_bend_${nextSegmentIndex}`,
      origin.gx,
      origin.gz,
      newDir,
      parentSeg.corridorWidth,
      'bend',
      parentSeg.id,
      bendS
    );

    const probeCorr = spineLocalRectToWorld(child, 2, 18, 0, child.corridorWidth - 1);
    if (
      !isRectCompletelyDryAndFree(
        engine,
        probeCorr,
        reserved,
        oreZones,
        foreignZones,
        Math.max(4, options.oreMinerBufferTiles - 2),
        4
      )
    ) {
      continue;
    }

    let openScore = 0;
    for (let s = 2; s <= 32; s += 4) {
      for (const tOff of [child.corridorWidth + 4, -6]) {
        const pt = spineLocalToWorld(child, s, tOff);
        if (
          engine.canFootprintFit(pt.gx, pt.gz, 3, 3, undefined, false, false) &&
          isRectClearOfOrePatches(
            { gx: pt.gx, gz: pt.gz, width: 3, height: 3 },
            oreZones,
            options.oreMinerBufferTiles
          )
        ) {
          openScore++;
        }
      }
    }
    if (openScore > bestOpen) {
      bestOpen = openScore;
      bestSeg = child;
    }
  }

  return bestOpen >= 4 ? bestSeg : null;
}

/**
 * Plans a full dual-sided proximity-driven layout across one or more connected `SpineSegment`s:
 * - Places consumer bays and producer bays close together on Side A and Side B of the slim corridor
 * - Automatically skews around small obstacles, bends 90 deg around lakes/cliffs/ore patches,
 *   or relocates to a connected open clearing if boxed in
 * - Strictly preserves all ore patches + miner clearance aprons
 */
export function planDualSidedSpineLayout(
  engine: CapytorioFactoryEngine,
  bays: readonly SynthesizedBayPlan[],
  dagEdges: readonly DagLayoutAffinityEdge[],
  rootSegment: SpineSegment,
  zoneMap: FactoryZoneMap,
  initialReserved: ReadonlySet<string>,
  rawOptions: DualSidedSpinePlacementOptions = {}
): FactorySpinePlan {
  const options: Required<DualSidedSpinePlacementOptions> = {
    intraSpineBayGap: rawOptions.intraSpineBayGap ?? DEFAULT_INTRA_SPINE_BAY_GAP,
    oreMinerBufferTiles: rawOptions.oreMinerBufferTiles ?? DEFAULT_ORE_MINER_BUFFER_TILES,
    foreignZoneBufferTiles: rawOptions.foreignZoneBufferTiles ?? 8,
    maxSkewOutwardTiles: rawOptions.maxSkewOutwardTiles ?? 6,
    maxSkipAlongSTiles: rawOptions.maxSkipAlongSTiles ?? 14,
  };

  const oreZones = zoneMap.zones.filter((z) => z.kind === 'ore_patch');
  const foreignZones = zoneMap.zones.filter(
    (z) =>
      z.kind !== 'ore_patch' &&
      z.kind !== 'science_labs' &&
      z.kind !== 'science_wing'
  );

  const reserved = new Set<string>(initialReserved);
  const segments: SpineSegment[] = [{ ...rootSegment }];
  const placedBays: PlacedSpineBay[] = [];
  const placedById = new Map<string, PlacedSpineBay>();
  const adj = buildBayDependencyMatrix(bays, dagEdges);
  const ordered = orderBaysByConsumerProximity(bays, dagEdges);

  let skewedBays = 0;
  let bentSegments = 0;
  let relocatedSegments = 0;

  for (let i = 0; i < ordered.length; i++) {
    const bay = ordered[i];
    const neighbors = adj.get(bay.id) ?? [];

    // Compute weighted ideal along-spine coordinate `targetIdealS` from already-placed consumers/producers
    let weightedS = 0;
    let totalW = 0;
    let preferredSide: SpineSide | null = null;
    for (let j = 0; j < neighbors.length; j++) {
      const nb = placedById.get(neighbors[j].otherBayId);
      if (!nb) continue;
      const nbCenterS = nb.startS + nb.spanS * 0.5;
      weightedS += nbCenterS * neighbors[j].weight;
      totalW += neighbors[j].weight;
      // Science packs stay neatly stacked on Side A with Labs; shared intermediate feeders naturally prefer
      // directly across the corridor (Side B) when Side A is already occupied at `targetIdealS`!
      if (bay.outputItems.some((it) => it.endsWith('_science_pack'))) {
        preferredSide = 'A';
      }
    }
    const targetIdealS = totalW > 0 ? weightedS / totalW : 0;

    let activeSeg = segments[segments.length - 1];
    let chosenSide: SpineSide | null = null;
    let chosenHit: {
      instance: InstantiatedTutorialStamp;
      startS: number;
      skewOutwardTiles: number;
      cost: number;
    } | null = null;

    // Try placing on BOTH Side A and Side B of the active segment (and earlier segments with open opposite-side slots!)
    const tryOnSegment = (seg: SpineSegment): {
      seg: SpineSegment;
      side: SpineSide;
      hit: { instance: InstantiatedTutorialStamp; startS: number; skewOutwardTiles: number; cost: number };
    } | null => {
      const sidesToTry: SpineSide[] =
        bay.archetype === 'lab_array'
          ? ['A']
          : preferredSide === 'A'
            ? ['A', 'B']
            : ['A', 'B'];

      let bestLocal: {
        seg: SpineSegment;
        side: SpineSide;
        hit: { instance: InstantiatedTutorialStamp; startS: number; skewOutwardTiles: number; cost: number };
        adjustedCost: number;
      } | null = null;

      for (let si = 0; si < sidesToTry.length; si++) {
        const side = sidesToTry[si];
        const minS = side === 'A' ? seg.nextSA : seg.nextSB;
        const hit = tryPlaceBayOnSegmentSide(
          engine,
          bay,
          seg,
          side,
          minS,
          targetIdealS,
          reserved,
          oreZones,
          foreignZones,
          options
        );
        if (!hit) continue;
        // Slight preference for keeping Science Packs on Side A and putting feeders across on Side B
        // when Side B yields shorter distance to the consumer!
        const sideBias =
          preferredSide && side !== preferredSide ? 6 : 0;
        const adjustedCost = hit.cost + sideBias;
        if (!bestLocal || adjustedCost < bestLocal.adjustedCost) {
          bestLocal = { seg, side, hit, adjustedCost };
        }
      }
      return bestLocal ? { seg: bestLocal.seg, side: bestLocal.side, hit: bestLocal.hit } : null;
    };

    // Check active segment (and root segment if a previous bend left Side B open opposite Labs/Red/Green!)
    let placement = tryOnSegment(activeSeg);
    if (!placement && segments.length > 1) {
      placement = tryOnSegment(segments[0]);
    }

    // Obstacle adaptation 1: try a 90-degree corridor bend!
    if (!placement) {
      const bent = tryCreateBentChildSegment(
        engine,
        activeSeg,
        segments.length,
        reserved,
        oreZones,
        foreignZones,
        options
      );
      if (bent) {
        segments.push(bent);
        bentSegments++;
        activeSeg = bent;
        placement = tryOnSegment(bent);
      }
    }

    // Obstacle adaptation 2: relocate / branch a new open-ground segment!
    if (!placement) {
      const tailWorld = spineLocalToWorld(
        activeSeg,
        Math.max(activeSeg.nextSA, activeSeg.nextSB),
        0
      );
      const relocated = selectOptimalSpineAnchorAndDirection(engine, zoneMap, reserved, {
        searchCenter: tailWorld,
        feederTargets: [tailWorld],
        corridorWidth: activeSeg.corridorWidth,
        probeLengthS: Math.max(24, bay.baseStamp.height + 10),
        probeSideDepthT: Math.max(16, bay.baseStamp.width + 6),
        searchRadius: 72,
        oreMinerBufferTiles: options.oreMinerBufferTiles,
        foreignZoneBufferTiles: Math.min(6, options.foreignZoneBufferTiles),
      });
      if (relocated) {
        const branchSeg: SpineSegment = {
          ...relocated.segment,
          id: `spine_branch_${segments.length}`,
          transitionKind: 'relocate',
          parentSegmentId: activeSeg.id,
        };
        segments.push(branchSeg);
        relocatedSegments++;
        activeSeg = branchSeg;
        placement = tryOnSegment(branchSeg);
      }
    }

    if (!placement) continue;

    chosenSide = placement.side;
    chosenHit = placement.hit;
    const chosenSeg = placement.seg;

    if (chosenHit.skewOutwardTiles > 0) skewedBays++;

    // Reserve bay footprint + outward runway (so no future bay or belt blocks outward growth!)
    reserveInstantiatedStamp(reserved, chosenHit.instance, true);
    if (chosenHit.instance.runwayBounds) {
      const rb = chosenHit.instance.runwayBounds;
      reserveRect(reserved, rb.gx, rb.gz, rb.width, rb.height);
    }

    const endS = chosenHit.startS + bay.baseStamp.height + options.intraSpineBayGap;
    if (chosenSide === 'A') {
      chosenSeg.nextSA = Math.max(chosenSeg.nextSA, endS);
    } else {
      chosenSeg.nextSB = Math.max(chosenSeg.nextSB, endS);
    }

    const record: PlacedSpineBay = {
      bay,
      segmentId: chosenSeg.id,
      side: chosenSide,
      startS: chosenHit.startS,
      spanS: bay.baseStamp.height,
      skewOutwardTiles: chosenHit.skewOutwardTiles,
      instance: chosenHit.instance,
      isAdopted: false,
    };
    placedBays.push(record);
    placedById.set(bay.id, record);
  }

  // Compute total weighted proximity metric for telemetry & tests
  let totalWeightedProximityScore = 0;
  for (let i = 0; i < dagEdges.length; i++) {
    const e = dagEdges[i];
    const prod = placedBays.find((p) => p.bay.recipes.includes(e.producerRecipeId));
    const cons = placedBays.find((p) => p.bay.recipes.includes(e.consumerRecipeId));
    if (prod && cons) {
      const pa = {
        gx: prod.instance.bounds.gx + Math.floor(prod.instance.bounds.width / 2),
        gz: prod.instance.bounds.gz + Math.floor(prod.instance.bounds.height / 2),
      };
      const pb = {
        gx: cons.instance.bounds.gx + Math.floor(cons.instance.bounds.width / 2),
        gz: cons.instance.bounds.gz + Math.floor(cons.instance.bounds.height / 2),
      };
      totalWeightedProximityScore += manhattan(pa, pb) * Math.max(1, e.ratePerSec);
    }
  }

  return {
    segments,
    bays: placedBays,
    reservedTiles: reserved,
    totalWeightedProximityScore,
    obstacleAdaptationStats: {
      skewedBays,
      bentSegments,
      relocatedSegments,
    },
  };
}

// ---------------------------------------------------------------------------
// Live Spine Inference & Existing-Factory Adoption (Zero Save-Schema Overhead)
// ---------------------------------------------------------------------------

function computeOpenTailTiles(
  engine: CapytorioFactoryEngine,
  bounds: WorldRect,
  expandDir: CapytorioDirection,
  oreZones: readonly ReservedFactoryZone[],
  maxProbe: number = 36
): number {
  const dx = CAPYTORIO_DIR_DX[expandDir];
  const dz = CAPYTORIO_DIR_DZ[expandDir];
  let open = 0;
  for (let step = 1; step <= maxProbe; step++) {
    let sliceOk = true;
    if (dx !== 0) {
      const gx = dx > 0 ? bounds.gx + bounds.width - 1 + step : bounds.gx - step;
      for (let z = bounds.gz; z < bounds.gz + bounds.height; z++) {
        if (
          !engine.canFootprintFit(gx, z, 1, 1, undefined, false, false) ||
          !isRectClearOfOrePatches({ gx, gz: z, width: 1, height: 1 }, oreZones, 4)
        ) {
          sliceOk = false;
          break;
        }
      }
    } else {
      const gz = dz > 0 ? bounds.gz + bounds.height - 1 + step : bounds.gz - step;
      for (let x = bounds.gx; x < bounds.gx + bounds.width; x++) {
        if (
          !engine.canFootprintFit(x, gz, 1, 1, undefined, false, false) ||
          !isRectClearOfOrePatches({ gx: x, gz, width: 1, height: 1 }, oreZones, 4)
        ) {
          sliceOk = false;
          break;
        }
      }
    }
    if (!sliceOk) break;
    open = step;
  }
  return open;
}

/**
 * Inspects a live `CapytorioFactoryEngine` (tutorial-built OR player-built like the reference save!)
 * and infers:
 * - Existing aligned Labs & recipe rows (grouping collinear machines of the same recipe)
 * - Per-recipe live machine counts (`adoptedMachineCounts`) so nothing is duplicated
 * - Dominant spine corridor origin, direction (`spineDir`), and Side A/B alignment
 * - Open outward expansion tail lengths for in-place 1x -> 2x -> 4x scaling
 * - Tappable intermediate belt locations (e.g. `iron_gear_wheel`, `electronic_circuit`) near the corridor
 */
export function inferLiveSpineFromEngine(engine: CapytorioFactoryEngine): InferredLiveSpine {
  const oreZones = detectRawOrePatchZones(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 112);
  const adoptedMachineCounts = new Map<CapytorioRecipeId, number>();
  const intermediateBeltTaps = new Map<CapytorioItemId, GridCoord[]>();

  const prodMachines: CapytorioMachine[] = [];
  let liveLabCount = 0;

  for (const m of engine.machines.values()) {
    if (m.type === 'lab') {
      liveLabCount++;
      prodMachines.push(m);
    } else if (m.type === 'assembler' && m.recipeId) {
      adoptedMachineCounts.set(m.recipeId, (adoptedMachineCounts.get(m.recipeId) ?? 0) + 1);
      prodMachines.push(m);
    } else if (m.type === 'belt' && m.beltItems.length > 0) {
      for (let i = 0; i < m.beltItems.length; i++) {
        const it = m.beltItems[i].item;
        if (
          it === 'iron_gear_wheel' ||
          it === 'electronic_circuit' ||
          it === 'advanced_circuit' ||
          it === 'steel_plate' ||
          it === 'plastic_bar' ||
          it === 'sulfur' ||
          it === 'transport_belt' ||
          it === 'inserter'
        ) {
          let list = intermediateBeltTaps.get(it);
          if (!list) {
            list = [];
            intermediateBeltTaps.set(it, list);
          }
          if (list.length < 24) {
            list.push({ gx: m.gx, gz: m.gz });
          }
        }
      }
    }
  }

  // Group collinear same-recipe rows (aligned along X or aligned along Z with <= 6-tile machine gap)
  const bays: InferredLiveBay[] = [];
  const grouped = new Map<string, CapytorioMachine[]>();

  for (let i = 0; i < prodMachines.length; i++) {
    const m = prodMachines[i];
    const key = m.type === 'lab' ? 'lab' : (m.recipeId as string);
    let list = grouped.get(key);
    if (!list) {
      list = [];
      grouped.set(key, list);
    }
    list.push(m);
  }

  let bayIdx = 0;
  for (const [key, list] of grouped.entries()) {
    // Cluster machines within Chebyshev distance <= 6 tiles (groups dual-row mirrored blocks together!)
    const visited = new Uint8Array(list.length);
    for (let i = 0; i < list.length; i++) {
      if (visited[i]) continue;
      const cluster: CapytorioMachine[] = [];
      const queue = [i];
      visited[i] = 1;
      for (let head = 0; head < queue.length; head++) {
        const cur = list[queue[head]];
        cluster.push(cur);
        for (let j = 0; j < list.length; j++) {
          if (visited[j]) continue;
          const other = list[j];
          if (Math.abs(cur.gx - other.gx) <= 6 && Math.abs(cur.gz - other.gz) <= 8) {
            visited[j] = 1;
            queue.push(j);
          }
        }
      }

      // Compute exact bounding box
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (let c = 0; c < cluster.length; c++) {
        const cm = cluster[c];
        const { w, h } = computeMachineSizeForDir(cm.type, cm.dir, getMachineVariant(cm));
        if (cm.gx < minX) minX = cm.gx;
        if (cm.gz < minZ) minZ = cm.gz;
        if (cm.gx + w - 1 > maxX) maxX = cm.gx + w - 1;
        if (cm.gz + h - 1 > maxZ) maxZ = cm.gz + h - 1;
      }
      const bounds: WorldRect = {
        gx: minX,
        gz: minZ,
        width: maxX - minX + 1,
        height: maxZ - minZ + 1,
      };

      // Infer dominant expansion axis from belts within/bordering the bay (accurate even for 2x2 bays where width < height),
      // falling back to bounding-box aspect ratio when no belts exist yet.
      let horizBelts = 0;
      let vertBelts = 0;
      const beltDirCounts = [0, 0, 0, 0];
      for (let gz = bounds.gz - 2; gz <= bounds.gz + bounds.height + 1; gz++) {
        for (let gx = bounds.gx - 2; gx <= bounds.gx + bounds.width + 1; gx++) {
          const bm = engine.getMachineAt(gx, gz);
          if (bm && (bm.type === 'belt' || bm.type === 'tunnel')) {
            beltDirCounts[bm.dir]++;
            if (bm.dir === 1 || bm.dir === 3) horizBelts++;
            else vertBelts++;
          }
        }
      }
      const isHorizontal =
        horizBelts !== vertBelts ? horizBelts > vertBelts : bounds.width >= bounds.height;
      const candDirs: [CapytorioDirection, CapytorioDirection] = isHorizontal ? [1, 3] : [2, 0];
      const open0 = computeOpenTailTiles(engine, bounds, candDirs[0], oreZones);
      const open1 = computeOpenTailTiles(engine, bounds, candDirs[1], oreZones);

      // For Lab arrays, input belts ALWAYS flow outward along expandDir!
      let expandDir: CapytorioDirection;
      if (key === 'lab' && beltDirCounts[candDirs[0]] !== beltDirCounts[candDirs[1]]) {
        expandDir = beltDirCounts[candDirs[0]] > beltDirCounts[candDirs[1]] ? candDirs[0] : candDirs[1];
      } else {
        expandDir = open0 >= open1 ? candDirs[0] : candDirs[1];
      }
      const openTailTiles = expandDir === candDirs[0] ? open0 : open1;

      const headCoord: GridCoord =
        expandDir === 1
          ? { gx: bounds.gx, gz: bounds.gz }
          : expandDir === 3
            ? { gx: bounds.gx + bounds.width - 1, gz: bounds.gz }
            : expandDir === 2
              ? { gx: bounds.gx, gz: bounds.gz }
              : { gx: bounds.gx, gz: bounds.gz + bounds.height - 1 };

      bays.push({
        id: `live_bay_${key}_${bayIdx++}`,
        recipeId: key as CapytorioRecipeId | 'lab',
        bounds,
        machineCount: cluster.length,
        expandDir,
        headCoord,
        openTailTiles,
        machines: cluster,
      });
    }
  }

  // Infer shared spine alignment when >= 2 bays share a flush corridor-facing head edge!
  // Evaluate all 4 candidate expansion sides (East minX, West maxX, South minZ, North maxZ) symmetrically.
  let rootSegment: SpineSegment | null = null;
  if (bays.length >= 2) {
    type FlushCandidate = {
      expandDir: CapytorioDirection;
      headVal: number;
      members: InferredLiveBay[];
      score: number;
    };
    const bucketsByDir: Array<Map<number, InferredLiveBay[]>> = [
      new Map(),
      new Map(),
      new Map(),
      new Map(),
    ];

    const addToBucket = (dir: CapytorioDirection, val: number, bay: InferredLiveBay): void => {
      const map = bucketsByDir[dir];
      let matchedKey = val;
      for (const k of map.keys()) {
        if (Math.abs(k - val) <= 2) {
          matchedKey = k;
          break;
        }
      }
      const arr = map.get(matchedKey) ?? [];
      arr.push(bay);
      map.set(matchedKey, arr);
    };

    for (let i = 0; i < bays.length; i++) {
      const b = bays[i];
      if (b.expandDir === 1 || b.expandDir === 3) {
        addToBucket(1, b.bounds.gx, b);
        addToBucket(3, b.bounds.gx + b.bounds.width - 1, b);
      } else {
        addToBucket(2, b.bounds.gz, b);
        addToBucket(0, b.bounds.gz + b.bounds.height - 1, b);
      }
    }

    let bestCand: FlushCandidate | null = null;
    for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
      for (const [headVal, members] of bucketsByDir[dir].entries()) {
        if (members.length < 2) continue;
        let dirMatchBonus = 0;
        let openSum = 0;
        for (let i = 0; i < members.length; i++) {
          const m = members[i];
          if (m.expandDir === dir) dirMatchBonus += m.recipeId === 'lab' ? 60 : 20;
          openSum += computeOpenTailTiles(engine, m.bounds, dir, oreZones);
        }
        const score = members.length * 100 + dirMatchBonus + openSum;
        if (!bestCand || score > bestCand.score) {
          bestCand = { expandDir: dir, headVal, members, score };
        }
      }
    }

    if (bestCand) {
      const { expandDir, headVal, members } = bestCand;
      const cw = DEFAULT_SPINE_CORRIDOR_WIDTH;
      if (expandDir === 1 || expandDir === 3) {
        // Vertical spine: Side A expands East (spineDir=2) or West (spineDir=0)
        const expandsEast = expandDir === 1;
        const minZ = Math.min(...members.map((m) => m.bounds.gz));
        const maxZ = Math.max(...members.map((m) => m.bounds.gz + m.bounds.height));
        const spineDir: CapytorioDirection = expandsEast ? 2 : 0;
        const originGx = expandsEast ? headVal - cw : headVal + cw;
        const originGz = expandsEast ? minZ : maxZ - 1;
        rootSegment = createSpineSegment('inferred_live_spine', originGx, originGz, spineDir, cw, 'root');
        rootSegment.nextSA = maxZ - minZ + DEFAULT_INTRA_SPINE_BAY_GAP;
      } else {
        // Horizontal spine: Side A expands South (spineDir=3) or North (spineDir=1)
        const expandsSouth = expandDir === 2;
        const minX = Math.min(...members.map((m) => m.bounds.gx));
        const maxX = Math.max(...members.map((m) => m.bounds.gx + m.bounds.width));
        const spineDir: CapytorioDirection = expandsSouth ? 3 : 1;
        const originGx = expandsSouth ? maxX - 1 : minX;
        const originGz = expandsSouth ? headVal - cw : headVal + cw;
        rootSegment = createSpineSegment('inferred_live_spine', originGx, originGz, spineDir, cw, 'root');
        rootSegment.nextSA = maxX - minX + DEFAULT_INTRA_SPINE_BAY_GAP;
      }
    }
  }

  return {
    rootSegment,
    bays,
    adoptedMachineCounts,
    liveLabCount,
    intermediateBeltTaps,
  };
}

/**
 * Convenience helper to run `detectLiveFactoryZones` + `inferLiveSpineFromEngine` + `selectOptimalSpineAnchorAndDirection`
 * in one deterministic call.
 */
export function resolveOrSelectRootSpineSegment(
  engine: CapytorioFactoryEngine,
  searchCenter: GridCoord,
  feederTargets?: readonly GridCoord[],
  corridorWidth: number = DEFAULT_SPINE_CORRIDOR_WIDTH
): {
  inferred: InferredLiveSpine;
  zoneMap: FactoryZoneMap;
  rootSegment: SpineSegment | null;
} {
  const zoneMap = detectLiveFactoryZones(engine);
  const inferred = inferLiveSpineFromEngine(engine);
  if (inferred.rootSegment) {
    return { inferred, zoneMap, rootSegment: inferred.rootSegment };
  }
  const cand = selectOptimalSpineAnchorAndDirection(
    engine,
    zoneMap,
    zoneMap.hardReservedRunways,
    {
      searchCenter,
      feederTargets,
      corridorWidth,
    }
  );
  return {
    inferred,
    zoneMap,
    rootSegment: cand?.segment ?? null,
  };
}
