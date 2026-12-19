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
  RECIPE_BY_ID,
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
  canUseTutorialLandfill,
  collectProtectedShorelineWaterTiles,
  computeMachineSizeForDir,
  getMachineVariant,
  inferStaticBeltItemTopology,
  isLandingPadApron,
  isSolidOreTile,
  isWaterTile,
  manhattan,
  reserveRect,
  tileKey,
  type GridCoord,
  type TutorialLandfillOptions,
  type WorldRect,
} from './CapytorioTutorialSpatialCore';
import {
  instantiateTutorialStamp,
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  attachSpineBehindModuleRunways,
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

export const DEFAULT_SPINE_CORRIDOR_WIDTH = 30;
export const LEGACY_SPINE_CORRIDOR_WIDTH = 16;
export const SPINE_BEEPORT_SETBACK_TILES = 4;
export const DEFAULT_INTRA_SPINE_BAY_GAP = 8;
export const DEFAULT_ORE_MINER_BUFFER_TILES = 10;

/**
 * 30-tile Expandable Main Bus & Beeport-ready Central Corridor cross-section (`t = 0 .. 29`):
 * - `t = 0..3`: 4-tile Side B Beeport & Tap Setback (fits 4x4 Beeports; zero Main Bus splitters!)
 * - `t = 4..7`: 4-belt Iron Plate Bus (starts on `t = 7`, reserving `t = 4..6` for 4-belt Iron expansion;
 *   yellow undergrounds `maxGap = 4` hop `t = 3 -> t = 8` cleanly)
 * - `t = 8..9`: Dedicated 2-tile Splitter & Hop Gap 1 (`t = 8` Iron spill, `t = 9` Copper spill)
 * - `t = 10..13`: 4-belt Copper Plate Bus (starts on `t = 10`, reserving `t = 11..13` for 4-belt Copper expansion;
 *   yellow undergrounds `maxGap = 4` hop `t = 9 -> t = 14` cleanly)
 * - `t = 14..15`: Dedicated 2-tile Splitter & Hop Gap 2 (`t = 15` Steel spill)
 * - `t = 16..17`: Main Bus Group 3 (`t = 16` Steel plate, `t = 17` Electronic circuit)
 * - `t = 18..19`: Dedicated 2-tile Splitter & Hop Gap 3 (`t = 18` Circuit spill, `t = 19` Fluid Chase launch)
 * - `t = 20..23`: Reserved 4-lane Fluid & Molten Metal Chase (`Molten iron`, `Molten copper`, `Sulfuric acid`, `Lubricant`)
 *   — 4 tiles wide so early yellow underground belts (`maxGap = 4`) jump `t = 19 -> t = 24` cleanly!
 * - `t = 24..25`: Science Return tracks (Red+Green, Military+Blue, Purple+Yellow, Space)
 * - `t = 26..29`: 4-tile Side A Beeport & Tap Setback (fits 4x4 Beeports; zero Main Bus splitters!)
 * Coal and Plastic are intentionally kept OFF the Main Bus (produced locally / in an expandable satellite).
 */
export const SPINE_CORRIDOR_LANES = {
  SIDE_B_SETBACK_START_T: 0,
  SIDE_B_SETBACK_END_T: 3,
  SIDE_B_TAP_MARGIN_T: 0,
  MAIN_BUS_IRON_START_T: 4,
  MAIN_BUS_IRON_T: 7,
  MAIN_BUS_IRON_END_T: 7,
  BUS_GAP_1_START_T: 8,
  BUS_GAP_1_END_T: 9,
  MAIN_BUS_COPPER_START_T: 10,
  MAIN_BUS_COPPER_T: 10,
  MAIN_BUS_COPPER_END_T: 13,
  BUS_GAP_2_START_T: 14,
  BUS_GAP_2_END_T: 15,
  MAIN_BUS_STEEL_T: 16,
  MAIN_BUS_CIRCUIT_T: 17,
  BUS_GAP_3_START_T: 18,
  BUS_GAP_3_END_T: 19,
  FLUID_CHASE_START_T: 20,
  FLUID_CHASE_MOLTEN_IRON_T: 20,
  FLUID_CHASE_MOLTEN_COPPER_T: 21,
  FLUID_CHASE_SULFURIC_ACID_T: 22,
  FLUID_CHASE_LUBRICANT_T: 23,
  FLUID_CHASE_END_T: 23,
  SCIENCE_RETURN_1_T: 24,
  SCIENCE_RETURN_2_T: 25,
  SIDE_A_SETBACK_START_T: 26,
  SIDE_A_SETBACK_END_T: 29,
  SIDE_A_TAP_MARGIN_T: 29,
} as const;

export const LEGACY_16_SPINE_CORRIDOR_LANES = {
  SIDE_B_TAP_MARGIN_T: 0,
  MAIN_BUS_IRON_T: 1,
  MAIN_BUS_COPPER_T: 2,
  BUS_GAP_1_START_T: 3,
  BUS_GAP_1_END_T: 4,
  MAIN_BUS_STEEL_T: 5,
  MAIN_BUS_CIRCUIT_T: 6,
  BUS_GAP_2_START_T: 7,
  BUS_GAP_2_END_T: 8,
  FLUID_CHASE_START_T: 9,
  FLUID_CHASE_MOLTEN_IRON_T: 9,
  FLUID_CHASE_MOLTEN_COPPER_T: 10,
  FLUID_CHASE_SULFURIC_ACID_T: 11,
  FLUID_CHASE_LUBRICANT_T: 12,
  FLUID_CHASE_END_T: 12,
  SCIENCE_RETURN_1_T: 13,
  SCIENCE_RETURN_2_T: 14,
  SIDE_A_TAP_MARGIN_T: 15,
} as const;

export interface SpineCorridorLayout {
  corridorWidth: number;
  sideBSetbackStartT: number;
  sideBSetbackEndT: number;
  sideASetbackStartT: number;
  sideASetbackEndT: number;
  ironStartT: number;
  ironPrimaryT: number;
  ironEndT: number;
  copperStartT: number;
  copperPrimaryT: number;
  copperEndT: number;
  steelT: number | null;
  circuitT: number | null;
  fluidChaseRange: { startT: number; endT: number } | null;
  scienceReturnTracks: readonly number[];
  intermediateTracks: readonly number[];
  /** Same-side local module-to-module tracks on Side B (ordered closest-to-module first). */
  sideBLocalTracks: readonly number[];
  /** Same-side local module-to-module tracks on Side A (ordered closest-to-module first). */
  sideALocalTracks: readonly number[];
  /** Non-bus lanes that longitudinal belts should avoid (future Iron/Copper expansion, Beeport setbacks, Steel/Circuits). */
  longitudinalSoftAvoidTs: readonly number[];
}

const LAYOUT_30: SpineCorridorLayout = {
  corridorWidth: 30,
  sideBSetbackStartT: 0,
  sideBSetbackEndT: 3,
  sideASetbackStartT: 26,
  sideASetbackEndT: 29,
  ironStartT: 4,
  ironPrimaryT: 7,
  ironEndT: 7,
  copperStartT: 10,
  copperPrimaryT: 10,
  copperEndT: 13,
  steelT: 16,
  circuitT: 17,
  fluidChaseRange: { startT: 20, endT: 23 },
  scienceReturnTracks: [24, 25],
  intermediateTracks: [18, 19, 14, 15, 8, 9],
  sideBLocalTracks: [0, 1, 2, 3],
  sideALocalTracks: [29, 28, 27, 26],
  longitudinalSoftAvoidTs: [0, 1, 2, 3, 4, 5, 6, 11, 12, 13, 16, 17, 26, 27, 28, 29],
};

const LAYOUT_16: SpineCorridorLayout = {
  corridorWidth: 16,
  sideBSetbackStartT: 0,
  sideBSetbackEndT: 0,
  sideASetbackStartT: 15,
  sideASetbackEndT: 15,
  ironStartT: 1,
  ironPrimaryT: 1,
  ironEndT: 1,
  copperStartT: 2,
  copperPrimaryT: 2,
  copperEndT: 2,
  steelT: 5,
  circuitT: 6,
  fluidChaseRange: { startT: 9, endT: 12 },
  scienceReturnTracks: [13, 14],
  intermediateTracks: [7, 8, 3, 4],
  sideBLocalTracks: [0],
  sideALocalTracks: [15],
  longitudinalSoftAvoidTs: [0, 5, 6, 15],
};

const LAYOUT_12: SpineCorridorLayout = {
  corridorWidth: 12,
  sideBSetbackStartT: 0,
  sideBSetbackEndT: 0,
  sideASetbackStartT: 11,
  sideASetbackEndT: 11,
  ironStartT: 1,
  ironPrimaryT: 1,
  ironEndT: 1,
  copperStartT: 2,
  copperPrimaryT: 2,
  copperEndT: 2,
  steelT: 4,
  circuitT: 5,
  fluidChaseRange: { startT: 6, endT: 9 },
  scienceReturnTracks: [10],
  intermediateTracks: [3],
  sideBLocalTracks: [0],
  sideALocalTracks: [11],
  longitudinalSoftAvoidTs: [0, 4, 5, 11],
};

/**
 * Resolves the canonical lane geometry for any Spine corridor width (`30` default, `16` legacy,
 * `12` water-locked step-down, or narrow fallback).
 */
export function getSpineCorridorLayout(corridorWidth: number): SpineCorridorLayout {
  if (corridorWidth >= 28) return LAYOUT_30;
  if (corridorWidth >= 14) return LAYOUT_16;
  if (corridorWidth >= 12) return LAYOUT_12;
  const maxT = Math.max(0, corridorWidth - 1);
  const tracks: number[] = [];
  const lo = corridorWidth >= 4 ? 1 : 0;
  const hi = corridorWidth >= 4 ? maxT - 1 : maxT;
  for (let t = lo; t <= hi; t++) tracks.push(t);
  return {
    corridorWidth,
    sideBSetbackStartT: 0,
    sideBSetbackEndT: 0,
    sideASetbackStartT: maxT,
    sideASetbackEndT: maxT,
    ironStartT: 0,
    ironPrimaryT: 0,
    ironEndT: 0,
    copperStartT: 0,
    copperPrimaryT: 0,
    copperEndT: 0,
    steelT: null,
    circuitT: null,
    fluidChaseRange: null,
    scienceReturnTracks: tracks,
    intermediateTracks: tracks,
    sideBLocalTracks: [0],
    sideALocalTracks: [maxT],
    longitudinalSoftAvoidTs: corridorWidth >= 4 ? [0, maxT] : [],
  };
}

/**
 * Returns a shallow copy of `baseAvoidTiles` with the specified spine side's local margin lanes
 * (`sideBLocalTracks` for `'B'`, `sideALocalTracks` for `'A'`) un-penalized strictly within
 * `[sMin - 2 .. sMax + 2]`. Allows same-side adjacent modules to route directly on their own side
 * of the spine without crossing the Main Bus, while keeping Main Bus, Fluid Chase, and the
 * opposite side's setback protected.
 */
export function buildSameSideCorridorAvoidTiles(
  segment: SpineSegment,
  baseAvoidTiles: ReadonlySet<string>,
  sMin: number,
  sMax: number,
  side: SpineSide
): Set<string> {
  const out = new Set<string>(baseAvoidTiles);
  const layout = getSpineCorridorLayout(segment.corridorWidth);
  const localTs = side === 'B' ? layout.sideBLocalTracks : layout.sideALocalTracks;
  const loS = Math.min(sMin, sMax) - 2;
  const hiS = Math.max(sMin, sMax) + 2;
  for (let s = loS; s <= hiS; s++) {
    for (let i = 0; i < localTs.length; i++) {
      const w = spineLocalToWorld(segment, s, localTs[i]);
      out.delete(tileKey(w.gx, w.gz));
    }
  }
  return out;
}

export const MAIN_BUS_LANE_BY_ITEM: Partial<Record<CapytorioItemId, number>> = {
  iron_plate: SPINE_CORRIDOR_LANES.MAIN_BUS_IRON_T,
  copper_plate: SPINE_CORRIDOR_LANES.MAIN_BUS_COPPER_T,
  steel_plate: SPINE_CORRIDOR_LANES.MAIN_BUS_STEEL_T,
  electronic_circuit: SPINE_CORRIDOR_LANES.MAIN_BUS_CIRCUIT_T,
};

export const FLUID_CHASE_LANE_BY_FLUID: Readonly<Record<string, number>> = {
  molten_iron: SPINE_CORRIDOR_LANES.FLUID_CHASE_MOLTEN_IRON_T,
  molten_copper: SPINE_CORRIDOR_LANES.FLUID_CHASE_MOLTEN_COPPER_T,
  sulfuric_acid: SPINE_CORRIDOR_LANES.FLUID_CHASE_SULFURIC_ACID_T,
  lubricant: SPINE_CORRIDOR_LANES.FLUID_CHASE_LUBRICANT_T,
};

/** Nominal full yellow-belt throughput (items/s) used as the auto-expansion threshold per Main Bus lane. */
export const MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC = 13.2;

/**
 * Returns how many parallel Main Bus lanes are reserved for `itemId` on `segment`:
 * - `4` for `iron_plate` (`t=7,6,5,4`) and `copper_plate` (`t=10,11,12,13`) on 30-tile corridors.
 * - `1` for `steel_plate`, `electronic_circuit`, and legacy 12/16-tile corridors.
 */
export function getMainBusLaneCapacityCount(
  segment: SpineSegment,
  itemId: CapytorioItemId
): number {
  if (segment.corridorWidth < 12) return 0;
  const layout = getSpineCorridorLayout(segment.corridorWidth);
  if (itemId === 'iron_plate') {
    return Math.max(1, layout.ironEndT - layout.ironStartT + 1);
  }
  if (itemId === 'copper_plate') {
    return Math.max(1, layout.copperEndT - layout.copperStartT + 1);
  }
  if (itemId === 'steel_plate') return layout.steelT !== null ? 1 : 0;
  if (itemId === 'electronic_circuit') return layout.circuitT !== null ? 1 : 0;
  return 0;
}

/**
 * Resolves the cross-axis lane `t` for a Main Bus item on `segment` (optional 0-based `laneIndex`),
 * adapting cleanly across `30`-tile (default 4+4 Iron/Copper + 4-tile Beeport setbacks), legacy
 * `16`-tile, and water-locked `12`-tile corridors.
 * - Iron grows outward toward `-t` (`laneIndex 0..3 -> t = 7, 6, 5, 4`).
 * - Copper grows outward toward `+t` (`laneIndex 0..3 -> t = 10, 11, 12, 13`).
 */
export function getMainBusLaneTForItem(
  segment: SpineSegment,
  itemId: CapytorioItemId,
  laneIndex: number = 0
): number | null {
  if (segment.corridorWidth < 12 || laneIndex < 0) return null;
  const layout = getSpineCorridorLayout(segment.corridorWidth);
  if (itemId === 'iron_plate') {
    const t = layout.ironPrimaryT - laneIndex;
    return t >= layout.ironStartT ? t : null;
  }
  if (itemId === 'copper_plate') {
    const t = layout.copperPrimaryT + laneIndex;
    return t <= layout.copperEndT ? t : null;
  }
  if (laneIndex > 0) return null;
  if (itemId === 'steel_plate') return layout.steelT;
  if (itemId === 'electronic_circuit') return layout.circuitT;
  return null;
}

/**
 * Estimates total nominal live consumption (items/s) of `itemId` across all active assemblers
 * and furnaces on the current surface so Main Bus planners know when demand crosses a single
 * belt's capacity (`13.2 items/s`) and should open Iron/Copper Lane 2+.
 */
export function estimateLiveMainBusDemandPerSec(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId
): number {
  let demand = 0;
  for (const m of engine.machines.values()) {
    if (!m.recipeId) continue;
    if (m.type !== 'assembler' && m.type !== 'furnace') continue;
    const rec = RECIPE_BY_ID.get(m.recipeId);
    if (!rec || !rec.ingredients || rec.craftTimeSec <= 0) continue;
    let req = 0;
    for (let i = 0; i < rec.ingredients.length; i++) {
      if (rec.ingredients[i].item === itemId) req += rec.ingredients[i].count;
    }
    if (req <= 0) continue;
    const speed = m.tierMult && m.tierMult > 0 ? m.tierMult : 0.5;
    demand += (req / rec.craftTimeSec) * speed;
  }
  return demand;
}

/**
 * Resolves the cross-axis lane `t` range for the Fluid & Molten Metal Chase on `segment`.
 */
export function getFluidChaseRangeT(segment: SpineSegment): { startT: number; endT: number } | null {
  return getSpineCorridorLayout(segment.corridorWidth).fluidChaseRange;
}

/**
 * Marks the Reserved Fluid & Molten Metal Chase tiles into `targetSet` across `[sStart .. sEnd]`
 * so longitudinal belts stay completely out while perpendicular crossings run cleanly on surface.
 */
export function reserveCorridorFluidChase(
  segment: SpineSegment,
  sStart: number,
  sEnd: number,
  targetSet: Set<string>
): void {
  const range = getFluidChaseRangeT(segment);
  if (!range) return;
  const lo = Math.min(sStart, sEnd);
  const hi = Math.max(sStart, sEnd);
  for (let s = lo; s <= hi; s++) {
    for (let t = range.startT; t <= range.endT; t++) {
      const w = spineLocalToWorld(segment, s, t);
      targetSet.add(tileKey(w.gx, w.gz));
    }
  }
}

/**
 * Marks reserved bus expansion lanes (future Iron 2-4, Copper 2-4, Steel/Circuits) and the 4-tile
 * Side A / Side B Beeport setback strips into `targetSet` across `[sStart .. sEnd]` so
 * longitudinal off-bus belts stay out while perpendicular module taps cross cleanly on the surface.
 */
export function reserveCorridorExpansionAndSetbackLanes(
  segment: SpineSegment,
  sStart: number,
  sEnd: number,
  targetSet: Set<string>
): void {
  if (segment.corridorWidth < 12) return;
  const layout = getSpineCorridorLayout(segment.corridorWidth);
  const lo = Math.min(sStart, sEnd);
  const hi = Math.max(sStart, sEnd);
  for (let s = lo; s <= hi; s++) {
    for (let i = 0; i < layout.longitudinalSoftAvoidTs.length; i++) {
      const w = spineLocalToWorld(segment, s, layout.longitudinalSoftAvoidTs[i]);
      targetSet.add(tileKey(w.gx, w.gz));
    }
  }
}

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
  /** Optional conditional landfill tiles needed to pave water pockets inside the chosen spine corridor. */
  landfillTiles?: GridCoord[];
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

export interface InferredLiveBusLane {
  itemId: CapytorioItemId;
  trackT: number;
  minS: number;
  maxS: number;
  /** 0-based parallel lane index (e.g. Iron 0..3 -> t=7,6,5,4; Copper 0..3 -> t=10,11,12,13 on 30-tile spine). */
  laneIndex?: number;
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
  /** Primary (lane 0) detected active Main Bus trunk belt per item along the inferred spine corridor. */
  activeBusLanes: Map<CapytorioItemId, InferredLiveBusLane>;
  /** All active parallel Main Bus lanes detected per item (supports 4+4 Iron/Copper auto-expansion). */
  activeBusLanesByItem: Map<CapytorioItemId, InferredLiveBusLane[]>;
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
  /** Width of the central logistics corridor (defaults to `DEFAULT_SPINE_CORRIDOR_WIDTH = 16`). */
  corridorWidth?: number;
  /** Probe length along the spine to evaluate open buildable space (defaults to 40 tiles). */
  probeLengthS?: number;
  /** Probe outward depth on each side of the corridor (defaults to 18 tiles per side). */
  probeSideDepthT?: number;
  /** Search radius around `searchCenter` (defaults to 84 tiles). */
  searchRadius?: number;
  /** Minimum clearance around raw ore patches for miners (defaults to `DEFAULT_ORE_MINER_BUFFER_TILES`). */
  oreMinerBufferTiles?: number;
  /** Minimum clearance from foreign zones like Coal Power & Starter Mall (defaults to `DEFAULT_MODULE_CLEARANCE_TILES`). */
  foreignZoneBufferTiles?: number;
  /** Optional conditional landfill paving for water-locked seeds (strongly cost-penalized vs dry land). */
  landfillOptions?: TutorialLandfillOptions;
}

export interface SpineAnchorCandidate {
  segment: SpineSegment;
  score: number;
  openTilesA: number;
  openTilesB: number;
  corridorClearRatio: number;
  feederDist: number;
  landfillTiles?: GridCoord[];
}

/**
 * Evaluates all 4 cardinal spine directions equally (ZERO directional bias!) across candidate anchor
 * points around `searchCenter`, choosing the orientation and origin that maximizes open dry dual-sided
 * expansion area while strictly avoiding ore patches (+ miner aprons), water, cliffs, and foreign zones.
 * When `landfillOptions.enabled` is set, allows paving minimal non-protected water pockets inside the
 * head corridor at a steep score penalty so dry corridors always win first.
 */
export function selectOptimalSpineAnchorAndDirection(
  engine: CapytorioFactoryEngine,
  zoneMap: FactoryZoneMap,
  reserved: ReadonlySet<string>,
  options: SpineAnchorSearchOptions
): SpineAnchorCandidate | null {
  const corridorWidth = options.corridorWidth ?? DEFAULT_SPINE_CORRIDOR_WIDTH;
  const probeS = options.probeLengthS ?? 40;
  const probeT = options.probeSideDepthT ?? 18;
  const radius = options.searchRadius ?? 84;
  const oreBuffer = options.oreMinerBufferTiles ?? DEFAULT_ORE_MINER_BUFFER_TILES;
  const foreignBuffer = options.foreignZoneBufferTiles ?? DEFAULT_MODULE_CLEARANCE_TILES;
  const feederTargets = options.feederTargets ?? [options.searchCenter];
  const allowLandfill = Boolean(options.landfillOptions?.enabled);
  const landfillTileCost = options.landfillOptions?.tileCost ?? 24;
  const landfillMaxTiles = options.landfillOptions?.maxTiles ?? 48;
  const protectedWater = options.landfillOptions?.protectedWaterTiles;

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
  const maxExtent = radius + probeS + probeT + corridorWidth + 16;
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
  const FLAG_WATER_FILLABLE = 64;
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
    const key = tileKey(gx, gz);
    const blockedHere = isLandingPadApron(gx, gz) || reserved.has(key);
    if (!blockedHere && engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
      f |= FLAG_DRY_1X1;
    } else if (
      allowLandfill &&
      !blockedHere &&
      !(protectedWater && protectedWater.has(key)) &&
      !isSolidOreTile(gx, gz) &&
      isWaterTile(gx, gz) &&
      engine.canFootprintFit(gx, gz, 1, 1, undefined, true, false)
    ) {
      f |= FLAG_WATER_FILLABLE;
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

  const tcStep = Math.max(2, Math.floor(corridorWidth / 4));
  const passableMask = allowLandfill ? FLAG_DRY_1X1 | FLAG_WATER_FILLABLE : FLAG_DRY_1X1;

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

        // Fast 3-point head corridor pre-rejection via cached tile flags
        const h0 = getTileFlags(originGx, originGz);
        if ((h0 & passableMask) === 0 || (h0 & FLAG_ORE_CLEAR_4) === 0) {
          continue;
        }
        const h1 = getTileFlags(
          originGx + 15 * sdx + (corridorWidth - 1) * tdx,
          originGz + 15 * sdz + (corridorWidth - 1) * tdz
        );
        if ((h1 & passableMask) === 0 || (h1 & FLAG_ORE_CLEAR_4) === 0) {
          continue;
        }
        const h2 = getTileFlags(
          originGx + 8 * sdx + corrMidT * tdx,
          originGz + 8 * sdz + corrMidT * tdz
        );
        if ((h2 & passableMask) === 0 || (h2 & FLAG_ORE_CLEAR_4) === 0) {
          continue;
        }

        // Probe corridor continuity + Side A & Side B open dry buildable area (ore-buffer safe!)
        let corrSamples = 0;
        let corrOk = 0;
        let corrFillSamples = 0;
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
            if ((f & FLAG_ORE_CLEAR_4) !== 0) {
              if ((f & FLAG_DRY_1X1) !== 0) {
                corrOk++;
              } else if (allowLandfill && (f & FLAG_WATER_FILLABLE) !== 0) {
                corrOk += 0.85;
                corrFillSamples++;
              }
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

        // Gentle Foundry Melting Head Reserve bonus (`s in [-12 .. -4]` behind the spine head)
        // so late-game 5x5 Foundries have open land to pump Molten Iron & Molten Copper into t=9..10.
        let headFoundryBonus = 0;
        for (const hs of [-12, -6]) {
          for (const ht of [2, corrMidT, corridorWidth - 3]) {
            const fh = getTileFlags(originGx + hs * sdx + ht * tdx, originGz + hs * sdz + ht * tdz);
            if ((fh & (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) === (FLAG_DRY_1X1 | FLAG_ORE_CLEAR_4)) {
              headFoundryBonus += 18;
            }
          }
        }

        let feederDist = 0;
        const headGx = originGx + corrMidT * tdx;
        const headGz = originGz + corrMidT * tdz;
        for (let fi = 0; fi < feederTargets.length; fi++) {
          feederDist += Math.abs(headGx - feederTargets[fi].gx) + Math.abs(headGz - feederTargets[fi].gz);
        }
        feederDist /= Math.max(1, feederTargets.length);

        // Reward balanced dual-sided open space + corridor clarity + Foundry head room + reasonable proximity
        // Zero compass bias: all 4 `d` values use identical scoring math!
        const dualSideBalance = Math.min(openTilesA, openTilesB) * 0.45;
        const totalOpen = openTilesA + openTilesB;
        const prelimScore =
          totalOpen * 1.0 +
          dualSideBalance +
          corridorClearRatio * 600 +
          headFoundryBonus -
          oreViolations * 14 -
          corrFillSamples * landfillTileCost -
          feederDist * 5.5;

        if (best && prelimScore <= best.score) continue;

        // Exact verification of head corridor rectangle `[0..15, 0..corridorWidth-1]` ONLY when score improves
        const seg = createSpineSegment('spine_root', originGx, originGz, d, corridorWidth, 'root');
        const headCorr = spineLocalRectToWorld(seg, 0, 15, 0, corridorWidth - 1);
        let headLandfillTiles: GridCoord[] | undefined;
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
          if (!allowLandfill) continue;
          // Verify headCorr is ore/foreign/cliff clear and only contains <= landfillMaxTiles fillable water tiles
          if (
            !isRectClearOfOrePatches(headCorr, oreZones, headOreBuf) ||
            computeMinZoneClearance(headCorr, foreignZones) < headForeignBuf
          ) {
            continue;
          }
          const neededFill: GridCoord[] = [];
          let validWithFill = true;
          for (let hz = headCorr.gz; hz < headCorr.gz + headCorr.height && validWithFill; hz++) {
            for (let hx = headCorr.gx; hx < headCorr.gx + headCorr.width; hx++) {
              const hk = tileKey(hx, hz);
              if (isLandingPadApron(hx, hz) || reserved.has(hk) || isSolidOreTile(hx, hz)) {
                validWithFill = false;
                break;
              }
              if (engine.canFootprintFit(hx, hz, 1, 1, undefined, false, false)) continue;
              if (
                !(protectedWater && protectedWater.has(hk)) &&
                isWaterTile(hx, hz) &&
                engine.canFootprintFit(hx, hz, 1, 1, undefined, true, false)
              ) {
                neededFill.push({ gx: hx, gz: hz });
                if (neededFill.length > landfillMaxTiles) {
                  validWithFill = false;
                  break;
                }
              } else {
                validWithFill = false;
                break;
              }
            }
          }
          if (!validWithFill) continue;
          if (neededFill.length > 0) headLandfillTiles = neededFill;
        }

        const finalScore =
          prelimScore - (headLandfillTiles ? headLandfillTiles.length * landfillTileCost : 0);
        if (best && finalScore <= best.score) continue;

        best = {
          segment: seg,
          score: finalScore,
          openTilesA,
          openTilesB,
          corridorClearRatio,
          feederDist,
          ...(headLandfillTiles && headLandfillTiles.length > 0
            ? { landfillTiles: headLandfillTiles }
            : {}),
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
  floorS: number,
  maxExistingEndS: number,
  occupiedIntervals: readonly { startS: number; endS: number }[],
  targetIdealS: number,
  preferUpstreamOfTarget: boolean,
  reserved: ReadonlySet<string>,
  oreZones: readonly ReservedFactoryZone[],
  foreignZones: readonly ReservedFactoryZone[],
  options: Required<DualSidedSpinePlacementOptions>
): { instance: InstantiatedTutorialStamp; startS: number; skewOutwardTiles: number; cost: number } | null {
  const maxS = Math.max(floorS, maxExistingEndS) + options.maxSkipAlongSTiles;
  const baySpanWithGap = bay.baseStamp.height + options.intraSpineBayGap;
  let bestCandidate: {
    instance: InstantiatedTutorialStamp;
    startS: number;
    skewOutwardTiles: number;
    cost: number;
  } | null = null;

  const overlapsOccupied = (candS: number): boolean => {
    const candEnd = candS + baySpanWithGap;
    for (let i = 0; i < occupiedIntervals.length; i++) {
      const iv = occupiedIntervals[i];
      if (candEnd > iv.startS && candS < iv.endS) return true;
    }
    return false;
  };

  // Prefer flush (`skew = 0`) first, only skewing outward (`1..maxSkewOutwardTiles`) if needed to dodge an obstacle
  for (let skew = 0; skew <= options.maxSkewOutwardTiles; skew += skew === 0 ? 1 : 2) {
    let s = floorS;
    while (s <= maxS) {
      if (overlapsOccupied(s)) {
        // Fast-forward cleanly past the overlapping occupied interval
        let jumped = false;
        for (let i = 0; i < occupiedIntervals.length; i++) {
          const iv = occupiedIntervals[i];
          if (s + baySpanWithGap > iv.startS && s < iv.endS && iv.endS > s) {
            s = iv.endS;
            jumped = true;
            break;
          }
        }
        if (!jumped) s++;
        continue;
      }

      const inst = instantiateStampOnSpine(bay.baseStamp, segment, side, s, skew);
      const stepDelta = Math.abs(s - targetIdealS) <= 18 || s < floorS + 16 ? 1 : 2;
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
        s += stepDelta;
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
        s += stepDelta;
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
      const downstreamPenalty =
        preferUpstreamOfTarget && bayCenterS > targetIdealS
          ? (bayCenterS - targetIdealS) * 1.25
          : 0;
      const skipPenalty = Math.max(0, s - maxExistingEndS) * 1.2;
      const skewPenalty = skew * 18;
      const runwayPenalty = runwayBlocked * 3.5;
      const cost = proximityDelta * 2.5 + downstreamPenalty + skipPenalty + skewPenalty + runwayPenalty;

      if (!bestCandidate || cost < bestCandidate.cost) {
        bestCandidate = { instance: inst, startS: s, skewOutwardTiles: skew, cost };
      }
      // Early exit only when flush, clean-runway, upstream-aligned, and right next to targetIdealS
      if (skew === 0 && proximityDelta <= 1 && downstreamPenalty === 0 && runwayBlocked === 0) {
        return bestCandidate;
      }
      s += stepDelta;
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
    maxSkipAlongSTiles: rawOptions.maxSkipAlongSTiles ?? 64,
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
  const floorBySegSide = new Map<string, number>();
  const occupiedBySegSide = new Map<string, Array<{ startS: number; endS: number }>>();
  const ensureSegSideTracking = (seg: SpineSegment): void => {
    const keyA = `${seg.id}:A`;
    const keyB = `${seg.id}:B`;
    if (!floorBySegSide.has(keyA)) floorBySegSide.set(keyA, seg.nextSA);
    if (!floorBySegSide.has(keyB)) floorBySegSide.set(keyB, seg.nextSB);
    if (!occupiedBySegSide.has(keyA)) occupiedBySegSide.set(keyA, []);
    if (!occupiedBySegSide.has(keyB)) occupiedBySegSide.set(keyB, []);
  };
  ensureSegSideTracking(segments[0]);

  let skewedBays = 0;
  let bentSegments = 0;
  let relocatedSegments = 0;

  for (let i = 0; i < ordered.length; i++) {
    const bay = ordered[i];
    const neighbors = adj.get(bay.id) ?? [];

    // Compute weighted ideal along-spine coordinate `targetIdealS` from already-placed consumers/producers
    let weightedS = 0;
    let totalW = 0;
    const isSciencePackBay = bay.outputItems.some((it) => it.endsWith('_science_pack'));
    let preferredSide: SpineSide | null =
      bay.archetype === 'lab_array' || isSciencePackBay ? 'A' : null;
    for (let j = 0; j < neighbors.length; j++) {
      const nb = placedById.get(neighbors[j].otherBayId);
      if (!nb) continue;
      const nbCenterS = nb.startS + nb.spanS * 0.5;
      weightedS += nbCenterS * neighbors[j].weight;
      totalW += neighbors[j].weight;
    }
    const targetIdealS = totalW > 0 ? weightedS / totalW : 0;
    const preferUpstreamOfTarget =
      !isSciencePackBay &&
      bay.archetype !== 'lab_array' &&
      dagEdges.some((e) => {
        if (!bay.recipes.includes(e.producerRecipeId) && !bay.outputItems.includes(e.itemId)) {
          return false;
        }
        return placedBays.some((pb) => pb.bay.recipes.includes(e.consumerRecipeId));
      });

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
      ensureSegSideTracking(seg);
      // On >=12-tile Main Bus corridors, Labs & Science pack bays belong on Side A (right beside the
      // Science Return tracks t=24..25) while intermediate bays (Gears, Circuits, Belts/Inserters, Steel)
      // belong on Side B (right beside the Main Bus t=4..13)!
      const effectivePreferredSide: SpineSide | null =
        preferredSide ?? (seg.corridorWidth >= 12 ? 'B' : null);
      const sidesToTry: SpineSide[] =
        bay.archetype === 'lab_array'
          ? ['A']
          : effectivePreferredSide === 'B'
            ? ['B', 'A']
            : ['A', 'B'];

      let bestLocal: {
        seg: SpineSegment;
        side: SpineSide;
        hit: { instance: InstantiatedTutorialStamp; startS: number; skewOutwardTiles: number; cost: number };
        adjustedCost: number;
      } | null = null;

      for (let si = 0; si < sidesToTry.length; si++) {
        const side = sidesToTry[si];
        const segSideKey = `${seg.id}:${side}`;
        const floorS = floorBySegSide.get(segSideKey) ?? (side === 'A' ? seg.nextSA : seg.nextSB);
        const maxExistingEndS = side === 'A' ? seg.nextSA : seg.nextSB;
        const occupiedIntervals = occupiedBySegSide.get(segSideKey) ?? [];
        const hit = tryPlaceBayOnSegmentSide(
          engine,
          bay,
          seg,
          side,
          floorS,
          maxExistingEndS,
          occupiedIntervals,
          targetIdealS,
          preferUpstreamOfTarget,
          reserved,
          oreZones,
          foreignZones,
          options
        );
        if (!hit) continue;
        const sideBias =
          effectivePreferredSide && side !== effectivePreferredSide
            ? isSciencePackBay
              ? 40
              : 24
            : 0;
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
        ensureSegSideTracking(bent);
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
        ensureSegSideTracking(branchSeg);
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
    const chosenSegSideKey = `${chosenSeg.id}:${chosenSide}`;
    const chosenIntervals = occupiedBySegSide.get(chosenSegSideKey) ?? [];
    chosenIntervals.push({ startS: chosenHit.startS, endS });
    chosenIntervals.sort((a, b) => a.startS - b.startS);
    occupiedBySegSide.set(chosenSegSideKey, chosenIntervals);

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

  const staticTopo = inferStaticBeltItemTopology(engine);

  for (const m of engine.machines.values()) {
    if (m.type === 'lab') {
      liveLabCount++;
      prodMachines.push(m);
    } else if (m.type === 'assembler' && m.recipeId) {
      adoptedMachineCounts.set(m.recipeId, (adoptedMachineCounts.get(m.recipeId) ?? 0) + 1);
      prodMachines.push(m);
    } else if (m.type === 'belt') {
      const staticItems = staticTopo.beltItemsByTile.get(tileKey(m.gx, m.gz));
      const candidateItems: CapytorioItemId[] = [];
      for (let i = 0; i < m.beltItems.length; i++) {
        candidateItems.push(m.beltItems[i].item);
      }
      if (candidateItems.length === 0 && staticItems && staticItems.size === 1) {
        candidateItems.push(staticItems.values().next().value!);
      }
      for (let i = 0; i < candidateItems.length; i++) {
        const it = candidateItems[i];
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
          if (Math.abs(cur.gx - other.gx) <= 8 && Math.abs(cur.gz - other.gz) <= 8) {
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

      // Infer dominant expansion axis from belts STRICTLY INSIDE the bay first (so perpendicular
      // Main Bus trunks 1..2 tiles outside the bay head never flip a compact 2-column bay's axis!),
      // falling back to a 1-tile border scan only for single-row bays (e.g. Lab arrays) with zero
      // interior belts, and finally to bounding-box aspect ratio.
      let horizBelts = 0;
      let vertBelts = 0;
      const beltDirCounts = [0, 0, 0, 0];
      for (let gz = bounds.gz; gz < bounds.gz + bounds.height; gz++) {
        for (let gx = bounds.gx; gx < bounds.gx + bounds.width; gx++) {
          const bm = engine.getMachineAt(gx, gz);
          if (bm && (bm.type === 'belt' || bm.type === 'tunnel')) {
            beltDirCounts[bm.dir]++;
            if (bm.dir === 1 || bm.dir === 3) horizBelts++;
            else vertBelts++;
          }
        }
      }
      if (horizBelts === 0 && vertBelts === 0) {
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

  // Infer shared spine alignment when >= 2 real production bays (excluding 1-machine Starter Mall cells!)
  // share a flush corridor-facing head edge! Evaluate all 4 cardinal expansion sides symmetrically.
  const spineEligibleBays = bays.filter((b) => b.recipeId === 'lab' || b.machineCount >= 2);
  const hasRealSpineAnchor = spineEligibleBays.some(
    (b) => b.recipeId === 'lab' || b.machineCount >= 4
  );
  let rootSegment: SpineSegment | null = null;
  if (spineEligibleBays.length >= 2 && hasRealSpineAnchor) {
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

    for (let i = 0; i < spineEligibleBays.length; i++) {
      const b = spineEligibleBays[i];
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
      const oppOfDir = ((dir + 2) & 3) as CapytorioDirection;
      const isVert = dir === 1 || dir === 3;
      for (const [headVal, rawMembers] of bucketsByDir[dir].entries()) {
        // Split rawMembers into contiguous along-spine sub-clusters (gap <= 32 tiles)
        // so distant foreign/Starter rows 50+ tiles away never contaminate the Science Spine!
        const sorted = [...rawMembers].sort((a, b) =>
          isVert ? a.bounds.gz - b.bounds.gz : a.bounds.gx - b.bounds.gx
        );
        const subClusters: InferredLiveBay[][] = [];
        for (let si = 0; si < sorted.length; si++) {
          const item = sorted[si];
          const prevCluster = subClusters[subClusters.length - 1];
          if (!prevCluster) {
            subClusters.push([item]);
            continue;
          }
          const prevEnd = Math.max(
            ...prevCluster.map((p) => (isVert ? p.bounds.gz + p.bounds.height : p.bounds.gx + p.bounds.width))
          );
          const curStart = isVert ? item.bounds.gz : item.bounds.gx;
          if (curStart - prevEnd <= 32) {
            prevCluster.push(item);
          } else {
            subClusters.push([item]);
          }
        }

        for (let ci = 0; ci < subClusters.length; ci++) {
          const members = subClusters[ci];
          const hasLab = members.some((m) => m.recipeId === 'lab');
          // Allow single Lab bay if there are opposite-side bays across the corridor, otherwise require >= 2 bays
          if (members.length < 2 && !hasLab) continue;
          let dirMatchBonus = 0;
          let openSum = 0;
          for (let i = 0; i < members.length; i++) {
            const m = members[i];
            if (m.recipeId === 'lab') {
              // Lab input belts ALWAYS flow outward along m.expandDir — strongly lock spine orientation to Lab head!
              if (m.expandDir === dir) dirMatchBonus += 600;
              else if (m.expandDir === oppOfDir) dirMatchBonus -= 600;
            } else if (m.expandDir === dir) {
              dirMatchBonus += 30;
            }
            openSum += computeOpenTailTiles(engine, m.bounds, dir, oreZones);
          }
          const score = members.length * 100 + dirMatchBonus + openSum;
          if (!bestCand || score > bestCand.score) {
            bestCand = { expandDir: dir, headVal, members, score };
          }
        }
      }
    }

    if (bestCand) {
      let { expandDir, headVal, members } = bestCand;
      let oppositeDir = ((expandDir + 2) & 3) as CapytorioDirection;
      let memberSet = new Set<InferredLiveBay>(members);

      // Prefer the Lab bay's exact corridor-facing head coordinate (Labs sit flush at lx=0, whereas
      // dual-row assemblers can sit 1 tile deeper behind their lx=0 feed belts).
      const resolveExactHead = (dir: CapytorioDirection, baysList: readonly InferredLiveBay[], fallback: number): number => {
        const labM = baysList.find((m) => m.recipeId === 'lab');
        if (!labM) return fallback;
        return dir === 1
          ? labM.bounds.gx
          : dir === 3
            ? labM.bounds.gx + labM.bounds.width - 1
            : dir === 2
              ? labM.bounds.gz
              : labM.bounds.gz + labM.bounds.height - 1;
      };
      const exactHeadVal = resolveExactHead(expandDir, members, headVal);

      // Compute along-spine span of `members` to filter opposite-side bays to the same spine cluster (within 32 tiles)
      const isVerticalSpine = expandDir === 1 || expandDir === 3;
      const memberAxisMin = Math.min(...members.map((m) => (isVerticalSpine ? m.bounds.gz : m.bounds.gx)));
      const memberAxisMax = Math.max(
        ...members.map((m) => (isVerticalSpine ? m.bounds.gz + m.bounds.height : m.bounds.gx + m.bounds.width))
      );

      // Detect opposite-side (Side B) bays across the corridor to infer exact live corridor width
      // and reconstruct BOTH `nextSA` and `nextSB`!
      let inferredCw = DEFAULT_SPINE_CORRIDOR_WIDTH;
      let oppositeBays: InferredLiveBay[] = [];
      const oppGapCounts = new Map<number, InferredLiveBay[]>();

      for (let i = 0; i < spineEligibleBays.length; i++) {
        const b = spineEligibleBays[i];
        if (memberSet.has(b)) continue;

        // Must be within 32 tiles along the spine axis of `members`
        const bMin = isVerticalSpine ? b.bounds.gz : b.bounds.gx;
        const bMax = isVerticalSpine ? b.bounds.gz + b.bounds.height : b.bounds.gx + b.bounds.width;
        if (bMax < memberAxisMin - 32 || bMin > memberAxisMax + 32) continue;

        // Compute candidate corridor gap between Side A head (`exactHeadVal`) and Side B corridor-facing edge
        let gap: number;
        if (expandDir === 1) {
          gap = exactHeadVal - (b.bounds.gx + b.bounds.width);
        } else if (expandDir === 3) {
          gap = b.bounds.gx - exactHeadVal - 1;
        } else if (expandDir === 2) {
          gap = exactHeadVal - (b.bounds.gz + b.bounds.height);
        } else {
          gap = b.bounds.gz - exactHeadVal - 1;
        }

        if (gap >= 6 && gap <= 34) {
          // Snap within +/-2 tiles to standard corridor widths (30, 16, 12, 8) since Side B assemblers
          // often sit 1-2 tiles behind their lx=0 corridor-edge belts/inserters!
          let snappedGap = gap;
          if (Math.abs(gap - DEFAULT_SPINE_CORRIDOR_WIDTH) <= 2) {
            snappedGap = DEFAULT_SPINE_CORRIDOR_WIDTH;
          } else if (Math.abs(gap - LEGACY_SPINE_CORRIDOR_WIDTH) <= 2) {
            snappedGap = LEGACY_SPINE_CORRIDOR_WIDTH;
          } else if (Math.abs(gap - 12) <= 1) {
            snappedGap = 12;
          } else if (Math.abs(gap - 8) <= 1) {
            snappedGap = 8;
          }
          let matchedGap = snappedGap;
          for (const gKey of oppGapCounts.keys()) {
            if (Math.abs(gKey - snappedGap) <= 2) {
              matchedGap = gKey;
              break;
            }
          }
          const arr = oppGapCounts.get(matchedGap) ?? [];
          arr.push(b);
          oppGapCounts.set(matchedGap, arr);
        }
      }

      // Choose the best opposite-side cluster (prefer bays facing `oppositeDir` and standard widths)
      let bestOppGap = -1;
      let bestOppScore = -1;
      for (const [gKey, oppMembers] of oppGapCounts.entries()) {
        let sc = oppMembers.length * 100;
        for (let i = 0; i < oppMembers.length; i++) {
          if (oppMembers[i].expandDir === oppositeDir) sc += 30;
          if (oppMembers[i].recipeId === 'lab') sc += 80;
        }
        if (gKey === DEFAULT_SPINE_CORRIDOR_WIDTH) sc += 45;
        else if (gKey === LEGACY_SPINE_CORRIDOR_WIDTH) sc += 35;
        else if (gKey === 12 || gKey === 8) sc += 20;
        if (sc > bestOppScore) {
          bestOppScore = sc;
          bestOppGap = gKey;
        }
      }
      if (bestOppGap >= 6) {
        inferredCw = bestOppGap;
        const chosenOpp = oppGapCounts.get(bestOppGap) ?? [];
        for (let i = 0; i < chosenOpp.length; i++) oppositeBays.push(chosenOpp[i]);
      }

      // Require >= 2 total spine bays (either >= 2 on Side A or 1 Lab on Side A + >= 1 bay on Side B)
      if (members.length + oppositeBays.length >= 2) {
        // Canonical orientation check: if Side B has the Labs (and Side A does not), swap Side A <-> Side B
        // so Labs ALWAYS anchor Side A with the true original `spineDir`!
        const membersHasLab = members.some((m) => m.recipeId === 'lab');
        const oppHasLab = oppositeBays.some((m) => m.recipeId === 'lab');
        if (!membersHasLab && oppHasLab) {
          const tmpMembers = members;
          members = oppositeBays;
          oppositeBays = tmpMembers;
          expandDir = oppositeDir;
          oppositeDir = ((expandDir + 2) & 3) as CapytorioDirection;
          memberSet = new Set<InferredLiveBay>(members);
        }

        const buildSegmentForSides = (
          sideADirVal: CapytorioDirection,
          sideABays: readonly InferredLiveBay[],
          sideBBays: readonly InferredLiveBay[]
        ): SpineSegment => {
          const vert = sideADirVal === 1 || sideADirVal === 3;
          const pos = sideADirVal === 1 || sideADirVal === 2;
          const headCoordinate = resolveExactHead(
            sideADirVal,
            sideABays,
            sideADirVal === 1
              ? Math.min(...sideABays.map((m) => m.bounds.gx))
              : sideADirVal === 3
                ? Math.max(...sideABays.map((m) => m.bounds.gx + m.bounds.width - 1))
                : sideADirVal === 2
                  ? Math.min(...sideABays.map((m) => m.bounds.gz))
                  : Math.max(...sideABays.map((m) => m.bounds.gz + m.bounds.height - 1))
          );
          const allBays = [...sideABays, ...sideBBays];
          if (vert) {
            const minZ = Math.min(...allBays.map((m) => m.bounds.gz));
            const maxZ = Math.max(...allBays.map((m) => m.bounds.gz + m.bounds.height));
            const spineDir: CapytorioDirection = pos ? 2 : 0;
            const originGx = pos ? headCoordinate - inferredCw : headCoordinate + inferredCw;
            const originGz = pos ? minZ : maxZ - 1;
            const seg = createSpineSegment(
              'inferred_live_spine',
              originGx,
              originGz,
              spineDir,
              inferredCw,
              'root'
            );
            const maxSA = Math.max(
              ...sideABays.map((m) =>
                pos ? m.bounds.gz + m.bounds.height - originGz : originGz - m.bounds.gz + 1
              )
            );
            seg.nextSA = Math.max(0, maxSA + DEFAULT_INTRA_SPINE_BAY_GAP);
            if (sideBBays.length > 0) {
              const maxSB = Math.max(
                ...sideBBays.map((m) =>
                  pos ? m.bounds.gz + m.bounds.height - originGz : originGz - m.bounds.gz + 1
                )
              );
              seg.nextSB = Math.max(0, maxSB + DEFAULT_INTRA_SPINE_BAY_GAP);
            }
            return seg;
          } else {
            const minX = Math.min(...allBays.map((m) => m.bounds.gx));
            const maxX = Math.max(...allBays.map((m) => m.bounds.gx + m.bounds.width));
            const spineDir: CapytorioDirection = pos ? 3 : 1;
            const originGx = pos ? maxX - 1 : minX;
            const originGz = pos ? headCoordinate - inferredCw : headCoordinate + inferredCw;
            const seg = createSpineSegment(
              'inferred_live_spine',
              originGx,
              originGz,
              spineDir,
              inferredCw,
              'root'
            );
            const maxSA = Math.max(
              ...sideABays.map((m) =>
                pos ? originGx - m.bounds.gx + 1 : m.bounds.gx + m.bounds.width - originGx
              )
            );
            seg.nextSA = Math.max(0, maxSA + DEFAULT_INTRA_SPINE_BAY_GAP);
            if (sideBBays.length > 0) {
              const maxSB = Math.max(
                ...sideBBays.map((m) =>
                  pos ? originGx - m.bounds.gx + 1 : m.bounds.gx + m.bounds.width - originGx
                )
              );
              seg.nextSB = Math.max(0, maxSB + DEFAULT_INTRA_SPINE_BAY_GAP);
            }
            return seg;
          }
        };

        rootSegment = buildSegmentForSides(expandDir, members, oppositeBays);

        // Verify live Main Bus belt direction: if `oppositeBays` exist and the mirrored Side B -> Side A
        // frame finds live Main Bus belts flowing along `spineDir` while the current frame finds none,
        // flip to the Main Bus canonical orientation!
        if (oppositeBays.length > 0 && inferredCw >= 12) {
          const countLiveBusHits = (seg: SpineSegment): number => {
            let hits = 0;
            const scanMax = Math.max(seg.nextSA, seg.nextSB) + 12;
            for (const item of ['iron_plate', 'copper_plate'] as const) {
              const lt = getMainBusLaneTForItem(seg, item);
              if (lt === null) continue;
              for (let s = -4; s <= scanMax; s++) {
                const w = spineLocalToWorld(seg, s, lt);
                const m = engine.getMachineAt(w.gx, w.gz);
                if (m && (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter') && m.dir === seg.spineDir) {
                  hits++;
                }
              }
            }
            return hits;
          };
          const flippedSeg = buildSegmentForSides(oppositeDir, oppositeBays, members);
          if (countLiveBusHits(flippedSeg) > countLiveBusHits(rootSegment) + 4) {
            rootSegment = flippedSeg;
          }
        }
      }
    }
  }

  // Scan live Main Bus trunks on the inferred spine so subsequent stages (Green, Military, Blue, ...)
  // extend and tap existing Iron/Copper/Steel/Circuit bus lanes instead of running duplicate lines!
  // Detect active Main Bus trunk spans on >=12-tile corridors (`t = 1, 2, 5, 6`) using contiguous
  // pure runs (allowing gaps <= 6 for underground belt crossings) so unrelated distant belts past
  // the bus end never invalidate a live Main Bus lane.
  const activeBusLanes = new Map<CapytorioItemId, InferredLiveBusLane>();
  const activeBusLanesByItem = new Map<CapytorioItemId, InferredLiveBusLane[]>();
  if (rootSegment && rootSegment.corridorWidth >= 12) {
    const busProducerPresent = new Set<CapytorioItemId>();
    for (const m of engine.machines.values()) {
      if (m.type === 'furnace') {
        if (m.recipeId === 'iron_plate' || (m.inputBuffer.iron_ore ?? 0) > 0 || (m.outputBuffer.iron_plate ?? 0) > 0) {
          busProducerPresent.add('iron_plate');
        }
        if (m.recipeId === 'copper_plate' || (m.inputBuffer.copper_ore ?? 0) > 0 || (m.outputBuffer.copper_plate ?? 0) > 0) {
          busProducerPresent.add('copper_plate');
        }
        if (m.recipeId === 'steel_plate' || (m.inputBuffer.iron_plate ?? 0) > 0 || (m.outputBuffer.steel_plate ?? 0) > 0) {
          busProducerPresent.add('steel_plate');
        }
      } else if (m.type === 'assembler' && m.recipeId === 'electronic_circuit') {
        busProducerPresent.add('electronic_circuit');
      }
    }

    const busItems: readonly CapytorioItemId[] = [
      'iron_plate',
      'copper_plate',
      'steel_plate',
      'electronic_circuit',
    ];
    let maxCorridorS = Math.max(rootSegment.nextSA, rootSegment.nextSB);
    for (const m of engine.machines.values()) {
      if (
        m.type !== 'belt' &&
        m.type !== 'tunnel' &&
        m.type !== 'splitter' &&
        m.type !== 'assembler' &&
        m.type !== 'furnace' &&
        m.type !== 'lab'
      ) {
        continue;
      }
      const loc = worldToSpineLocal(rootSegment, m.gx, m.gz);
      if (loc.s > maxCorridorS && loc.t >= -6 && loc.t <= rootSegment.corridorWidth + 24) {
        maxCorridorS = loc.s;
      }
    }
    const scanMaxS = maxCorridorS + 24;
    for (let bi = 0; bi < busItems.length; bi++) {
      const itemId = busItems[bi];
      const laneCap = getMainBusLaneCapacityCount(rootSegment, itemId);
      const hasLiveProducer = busProducerPresent.has(itemId);
      const detectedLanes: InferredLiveBusLane[] = [];

      for (let laneIdx = 0; laneIdx < laneCap; laneIdx++) {
        const laneT = getMainBusLaneTForItem(rootSegment, itemId, laneIdx);
        if (laneT === null) continue;

        let bestMinS = Infinity;
        let bestMaxS = -Infinity;
        let bestCount = 0;

        let runMinS = Infinity;
        let runMaxS = -Infinity;
        let runCount = 0;
        let runMatchedItems = 0;

        const flushRun = (): void => {
          const isConfirmedRun =
            runMatchedItems >= 1 ? runCount >= 3 : hasLiveProducer && runCount >= 5;
          if (isConfirmedRun && runCount > bestCount) {
            bestCount = runCount;
            bestMinS = runMinS;
            bestMaxS = runMaxS;
          }
          runMinS = Infinity;
          runMaxS = -Infinity;
          runCount = 0;
          runMatchedItems = 0;
        };

        for (let s = -4; s <= scanMaxS; s++) {
          const w = spineLocalToWorld(rootSegment, s, laneT);
          const m = engine.getMachineAt(w.gx, w.gz);
          if (
            !m ||
            (m.type !== 'belt' && m.type !== 'tunnel' && m.type !== 'splitter') ||
            m.dir !== rootSegment.spineDir
          ) {
            if (runCount > 0 && s - runMaxS > 6) {
              flushRun();
            }
            continue;
          }
          let hasForeignItem = false;
          let matchedOnTile = 0;
          if (m.beltItems.length > 0) {
            for (let k = 0; k < m.beltItems.length; k++) {
              if (m.beltItems[k].item !== itemId) {
                hasForeignItem = true;
                break;
              }
              matchedOnTile++;
            }
          } else {
            const inf = staticTopo.beltItemsByTile.get(tileKey(w.gx, w.gz));
            if (inf && inf.size > 0) {
              if (inf.has(itemId) && inf.size === 1) {
                matchedOnTile++;
              } else if (!inf.has(itemId)) {
                hasForeignItem = true;
              }
            }
          }
          if (hasForeignItem) {
            flushRun();
            continue;
          }
          if (runCount === 0) {
            runMinS = s;
          }
          runMaxS = s;
          runCount++;
          runMatchedItems += matchedOnTile;
        }
        flushRun();

        if (bestCount >= 3 && Number.isFinite(bestMinS) && Number.isFinite(bestMaxS)) {
          const laneEntry: InferredLiveBusLane = {
            itemId,
            trackT: laneT,
            minS: bestMinS,
            maxS: bestMaxS,
            laneIndex: laneIdx,
          };
          detectedLanes.push(laneEntry);
          if (!activeBusLanes.has(itemId)) {
            activeBusLanes.set(itemId, laneEntry);
          }
        }
      }

      if (detectedLanes.length > 0) {
        activeBusLanesByItem.set(itemId, detectedLanes);
      }
    }
  }

  return {
    rootSegment,
    bays,
    adoptedMachineCounts,
    liveLabCount,
    intermediateBeltTaps,
    activeBusLanes,
    activeBusLanesByItem,
  };
}

/**
 * Convenience helper to run `detectLiveFactoryZones` + `inferLiveSpineFromEngine` + `selectOptimalSpineAnchorAndDirection`
 * in one deterministic call. Tries dry `corridorWidth` first, then conditional `landfill` (when unlocked &
 * preserving active offshore pump water aprons), then graceful width step-downs (`12` -> `8`) on water-locked seeds.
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
  landfillTiles?: GridCoord[];
} {
  const zoneMap = detectLiveFactoryZones(engine);
  const inferred = inferLiveSpineFromEngine(engine);
  if (inferred.rootSegment) {
    attachLiveSpineExclusionsToZoneMap(engine, zoneMap, inferred);
    return { inferred, zoneMap, rootSegment: inferred.rootSegment };
  }

  const landfillUnlocked = canUseTutorialLandfill(engine, 'landfill');
  const protectedWater = landfillUnlocked ? collectProtectedShorelineWaterTiles(engine, 3) : undefined;
  const makeLandfillOpts = (): TutorialLandfillOptions | undefined =>
    landfillUnlocked
      ? {
          enabled: true,
          tileId: 'landfill',
          protectedWaterTiles: protectedWater,
          tileCost: 24,
          maxTiles: 48,
        }
      : undefined;

  // Ordered width ladder: requested (30) -> 16 -> 12 -> 8, trying pure dry land before conditional landfill at each tier.
  const widthsToTry: number[] = [corridorWidth];
  if (corridorWidth > LEGACY_SPINE_CORRIDOR_WIDTH) widthsToTry.push(LEGACY_SPINE_CORRIDOR_WIDTH);
  if (corridorWidth > 12) widthsToTry.push(12);
  if (corridorWidth > 8) widthsToTry.push(8);

  for (let wi = 0; wi < widthsToTry.length; wi++) {
    const w = widthsToTry[wi];
    const dryCand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      {
        searchCenter,
        feederTargets,
        corridorWidth: w,
      }
    );
    if (dryCand) {
      attachLiveSpineExclusionsToZoneMap(engine, zoneMap, {
        ...inferred,
        rootSegment: dryCand.segment,
      });
      return {
        inferred,
        zoneMap,
        rootSegment: dryCand.segment,
      };
    }

    if (landfillUnlocked && w >= 12) {
      const fillCand = selectOptimalSpineAnchorAndDirection(
        engine,
        zoneMap,
        zoneMap.hardReservedRunways,
        {
          searchCenter,
          feederTargets,
          corridorWidth: w,
          landfillOptions: makeLandfillOpts(),
        }
      );
      if (fillCand) {
        attachLiveSpineExclusionsToZoneMap(engine, zoneMap, {
          ...inferred,
          rootSegment: fillCand.segment,
        });
        return {
          inferred,
          zoneMap,
          rootSegment: fillCand.segment,
          landfillTiles: fillCand.landfillTiles,
        };
      }
    }
  }

  return {
    inferred,
    zoneMap,
    rootSegment: null,
  };
}

export interface SpineArchitecturalZoneOverlayRect {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  kind: 'main_bus' | 'beeport_setback' | 'fluid_chase' | 'behind_module_runway';
}

const MAX_TUTORIAL_ZONE_OVERLAY_RECTS = 64;

function pushSpineCorridorOverlayBand(
  out: SpineArchitecturalZoneOverlayRect[],
  seg: SpineSegment,
  sMin: number,
  sMax: number,
  tMin: number,
  tMax: number,
  kind: SpineArchitecturalZoneOverlayRect['kind']
): void {
  if (out.length >= MAX_TUTORIAL_ZONE_OVERLAY_RECTS) return;
  if (sMax < sMin || tMax < tMin) return;
  const c0 = spineLocalToWorld(seg, sMin, tMin);
  const c1 = spineLocalToWorld(seg, sMax, tMax);
  out.push({
    minGx: Math.min(c0.gx, c1.gx),
    maxGx: Math.max(c0.gx, c1.gx),
    minGz: Math.min(c0.gz, c1.gz),
    maxGz: Math.max(c0.gz, c1.gz),
    kind,
  });
}

/**
 * Registers the live Main Spine corridor + long forward projection (`s = -16 .. maxS + forwardProjectionTiles`,
 * `t = 0 .. corridorWidth - 1`) as a hard exclusion rect on `zoneMap.spineCorridorExcludeRects`
 * AND attaches full-length outward `behindModuleStrips` for every inferred live spine bay.
 * Guarantees NO module (Spine-native, legacy fallback, Oil Refinery, Rail, Nuclear, or Bio-World)
 * can ever be placed in the path of the Main Spine or inside a live bay's behind-module runway.
 */
export function attachLiveSpineExclusionsToZoneMap(
  engine: CapytorioFactoryEngine,
  zoneMap: FactoryZoneMap,
  liveSpine?: InferredLiveSpine | null,
  forwardProjectionTiles: number = 240
): InferredLiveSpine {
  const inferred = liveSpine ?? inferLiveSpineFromEngine(engine);
  const seg = inferred.rootSegment;
  if (!seg) return inferred;

  const sMax = Math.max(seg.nextSA, seg.nextSB, 24) + Math.max(40, forwardProjectionTiles);
  const spineRect = spineLocalRectToWorld(seg, -16, sMax, 0, Math.max(0, seg.corridorWidth - 1));
  const alreadyHasSpineRect = zoneMap.spineCorridorExcludeRects.some(
    (r) =>
      r.gx === spineRect.gx &&
      r.gz === spineRect.gz &&
      r.width === spineRect.width &&
      r.height === spineRect.height
  );
  if (!alreadyHasSpineRect) {
    zoneMap.spineCorridorExcludeRects.push(spineRect);
  }

  // Attach full-length outward behind-module runways for all live bays flanking the spine
  const baySpecs: Array<{ bounds: WorldRect; outwardDir: CapytorioDirection }> = [];
  for (let i = 0; i < inferred.bays.length; i++) {
    const b = inferred.bays[i];
    const center = {
      gx: b.bounds.gx + Math.floor(b.bounds.width * 0.5),
      gz: b.bounds.gz + Math.floor(b.bounds.height * 0.5),
    };
    const loc = worldToSpineLocal(seg, center.gx, center.gz);
    if (loc.s < -16 || loc.s > sMax) continue;
    if (loc.t >= seg.corridorWidth) {
      baySpecs.push({ bounds: b.bounds, outwardDir: seg.sideADir });
    } else if (loc.t < 0) {
      baySpecs.push({ bounds: b.bounds, outwardDir: seg.sideBDir });
    }
  }
  if (baySpecs.length > 0) {
    attachSpineBehindModuleRunways(engine, zoneMap, baySpecs);
  }

  return inferred;
}

/**
 * Pure builder deriving 3D Tutorial Architectural Zone Overlay rectangles from live factory
 * state: Main Bus plate/steel/circuit lanes, 4-tile Beeport setbacks, Fluid Chase, and
 * behind-module expansion runways (`behindModuleStrips`). Cached by callers per `topologyRevision`.
 */
export function buildTutorialArchitecturalZoneOverlay(
  engine: CapytorioFactoryEngine
): SpineArchitecturalZoneOverlayRect[] | null {
  const rects: SpineArchitecturalZoneOverlayRect[] = [];
  const zones = detectLiveFactoryZones(engine);
  const liveSpine = attachLiveSpineExclusionsToZoneMap(engine, zones);
  const seg = liveSpine.rootSegment;
  if (seg) {
    const layout = getSpineCorridorLayout(seg.corridorWidth);
    const sMax = Math.min(120, Math.max(24, seg.nextSA, seg.nextSB));
    // Main Bus bands (Iron, Copper, Steel+Circuits)
    pushSpineCorridorOverlayBand(rects, seg, 0, sMax, layout.ironStartT, layout.ironEndT, 'main_bus');
    if (layout.copperStartT !== layout.ironStartT || layout.copperEndT !== layout.ironEndT) {
      pushSpineCorridorOverlayBand(
        rects,
        seg,
        0,
        sMax,
        layout.copperStartT,
        layout.copperEndT,
        'main_bus'
      );
    }
    if (layout.steelT !== null && layout.circuitT !== null) {
      pushSpineCorridorOverlayBand(
        rects,
        seg,
        0,
        sMax,
        Math.min(layout.steelT, layout.circuitT),
        Math.max(layout.steelT, layout.circuitT),
        'main_bus'
      );
    }
    // 4-tile Beeport Setback strips on both sides of 30-tile Main Spine
    if (layout.sideBSetbackEndT > layout.sideBSetbackStartT) {
      pushSpineCorridorOverlayBand(
        rects,
        seg,
        0,
        sMax,
        layout.sideBSetbackStartT,
        layout.sideBSetbackEndT,
        'beeport_setback'
      );
    }
    if (layout.sideASetbackEndT > layout.sideASetbackStartT) {
      pushSpineCorridorOverlayBand(
        rects,
        seg,
        0,
        sMax,
        layout.sideASetbackStartT,
        layout.sideASetbackEndT,
        'beeport_setback'
      );
    }
    // Dedicated Fluid Chase
    if (layout.fluidChaseRange) {
      pushSpineCorridorOverlayBand(
        rects,
        seg,
        0,
        sMax,
        layout.fluidChaseRange.startT,
        layout.fluidChaseRange.endT,
        'fluid_chase'
      );
    }
  }

  // Protected behind-module expansion runways (full-length outward strips behind Spine bays)
  for (let i = 0; i < zones.behindModuleStrips.length; i++) {
    if (rects.length >= MAX_TUTORIAL_ZONE_OVERLAY_RECTS) break;
    const r = zones.behindModuleStrips[i].rect;
    if (r.width <= 0 || r.height <= 0) continue;
    rects.push({
      minGx: r.gx,
      maxGx: r.gx + r.width - 1,
      minGz: r.gz,
      maxGz: r.gz + r.height - 1,
      kind: 'behind_module_runway',
    });
  }

  return rects.length > 0 ? rects : null;
}

