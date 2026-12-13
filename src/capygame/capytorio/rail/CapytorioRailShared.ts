/**
 * Shared constants, quality multipliers, 16-direction helpers, internal graph types,
 * and zero-allocation scratch buffers for the Capytorio railway subsystem.
 * Pure leaf module (zero runtime imports from CapytorioRailNetwork).
 */
import {
  CAPYTORIO_TILE_SIZE,
  type CapytorioItemId,
} from '../core/CapytorioData';
import type { CircuitComparator, EntityCircuitBehavior } from '../networks/CapytorioCircuitNetwork';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type {
  CapytorioRailRampState,
  CapytorioRailSegmentKind,
  CapytorioRailSegmentState,
  CapytorioRailSignalState,
  CapytorioTrainState,
  CapytorioRollingStockCarState,
  CapytorioRollingStockKind,
  CapytorioTrainInterruptTriggerType,
  CapytorioTrainStopState,
  CapytorioTrainWaitConditionType,
} from './CapytorioRailContracts';
import {
  classifyRailPieceKind,
  DIR16_STRAIGHT_STEPS,
  DIR16_UNIT_VECTORS as GEOM_DIR16_UNIT_VECTORS,
  isCardinalDir16 as geomIsCardinalDir16,
  normalizeDir16 as geomNormalizeDir16,
  oppositeDir16 as geomOppositeDir16,
  shortestDir16Diff as geomShortestDir16Diff,
  type RailPose2D,
  type RailSignalSlotLocal,
} from './CapytorioRailGeometry';

// ---------------------------------------------------------------------------
// Exported Domain Constants
// ---------------------------------------------------------------------------

export const CAPYTORIO_ELEVATED_RAIL_Y = 4.2;
export const CAPYTORIO_GROUND_RAIL_Y = 0.08;
export const CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES = 14;
export const CAPYTORIO_RAIL_RAMP_LENGTH_TILES = 16;
export const CAPYTORIO_CARGO_WAGON_SLOTS = 40;
export const CAPYTORIO_FLUID_WAGON_CAPACITY = 50000;
export const CAPYTORIO_PUMP_WAGON_RATE_PER_SEC = 1200;
export const CAPYTORIO_LOCOMOTIVE_POWER_MW = 0.6;
export const CAPYTORIO_CAR_LENGTH_METERS = 15.0; // 6 tiles
export const CAPYTORIO_CAR_SPACING_METERS = 17.5; // 6-tile car + 1-tile coupler
export const CAPYTORIO_TRAIN_BASE_TOP_SPEED_MPS = 72.0; // 259.2 km/h
export const CAPYTORIO_TRAIN_BOOP_RADIUS_METERS = 2.6;
export const CAPYTORIO_TRAIN_BOOP_COOLDOWN_SEC = 1.0;
export const CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY = 50;

export const MAX_SAFE_RAIL_ENTITY_ID = Math.floor(Number.MAX_SAFE_INTEGER / 4);
export const MAX_SAFE_RAIL_GRID_COORD = 1_000_000;
export const MAX_SAFE_RAIL_WORLD_COORD = MAX_SAFE_RAIL_GRID_COORD * CAPYTORIO_TILE_SIZE;
export const MAX_SAFE_TRAIN_SPEED_MPS = 260;

/** FFF-442 quality stat multipliers (matches CAPYTORIO_QUALITY_TIERS without introducing runtime chunk edges). */
const RAIL_QUALITY_STAT_MULT: Record<CapytorioQualityId, number> = {
  normal: 1.0,
  uncommon: 1.3,
  rare: 1.6,
  epic: 1.9,
  legendary: 2.5,
};

/** Factorio 2.1.26 `cargo_wagon_inventory_size_multiplier` (40 / 50 / 60 / 70 / 100 slots). */
const RAIL_QUALITY_CARGO_SLOTS_MULT: Record<CapytorioQualityId, number> = {
  normal: 1.0,
  uncommon: 1.25,
  rare: 1.5,
  epic: 1.75,
  legendary: 2.5,
};

/** Factorio 2.1.26 `locomotive_power_multiplier` (1.0x / 1.2x / 1.4x / 1.6x / 2.0x). */
const RAIL_QUALITY_LOCO_POWER_MULT: Record<CapytorioQualityId, number> = {
  normal: 1.0,
  uncommon: 1.2,
  rare: 1.4,
  epic: 1.6,
  legendary: 2.0,
};

/** Factorio 2.1.26 `rolling_stock_max_speed_multiplier` (1.0x / 1.03x / 1.06x / 1.09x / 1.15x). */
const RAIL_QUALITY_MAX_SPEED_MULT: Record<CapytorioQualityId, number> = {
  normal: 1.0,
  uncommon: 1.03,
  rare: 1.06,
  epic: 1.09,
  legendary: 1.15,
};

/** FFF-442 turret/artillery range multipliers (+0% / +10% / +20% / +30% / +50%). */
const RAIL_QUALITY_ARTILLERY_RANGE_MULT: Record<CapytorioQualityId, number> = {
  normal: 1.0,
  uncommon: 1.1,
  rare: 1.2,
  epic: 1.3,
  legendary: 1.5,
};

export function normalizeRailQuality(raw: unknown): CapytorioQualityId {
  if (
    raw === 'uncommon' ||
    raw === 'rare' ||
    raw === 'epic' ||
    raw === 'legendary'
  ) {
    return raw;
  }
  return 'normal';
}

export function getRailQualityStatMultiplier(quality?: CapytorioQualityId): number {
  return RAIL_QUALITY_STAT_MULT[normalizeRailQuality(quality)];
}

export function getRailQualityCargoSlotsMultiplier(quality?: CapytorioQualityId): number {
  return RAIL_QUALITY_CARGO_SLOTS_MULT[normalizeRailQuality(quality)];
}

export function getRailQualityLocomotivePowerMultiplier(quality?: CapytorioQualityId): number {
  return RAIL_QUALITY_LOCO_POWER_MULT[normalizeRailQuality(quality)];
}

export function getRailQualityMaxSpeedMultiplier(quality?: CapytorioQualityId): number {
  return RAIL_QUALITY_MAX_SPEED_MULT[normalizeRailQuality(quality)];
}

export function getRailQualityArtilleryRangeMultiplier(quality?: CapytorioQualityId): number {
  return RAIL_QUALITY_ARTILLERY_RANGE_MULT[normalizeRailQuality(quality)];
}

export function getQualityCargoWagonSlots(quality?: CapytorioQualityId): number {
  return Math.round(CAPYTORIO_CARGO_WAGON_SLOTS * getRailQualityCargoSlotsMultiplier(quality));
}

export function getQualityFluidWagonCapacity(quality?: CapytorioQualityId): number {
  return Math.round(CAPYTORIO_FLUID_WAGON_CAPACITY * getRailQualityStatMultiplier(quality));
}

export function clampStopPriority(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY;
  }
  return Math.max(0, Math.min(255, Math.floor(raw)));
}

export function isSafeRailGridCoord(gx: number, gz: number): boolean {
  return (
    Number.isFinite(gx) &&
    Number.isFinite(gz) &&
    Math.abs(gx) <= MAX_SAFE_RAIL_GRID_COORD &&
    Math.abs(gz) <= MAX_SAFE_RAIL_GRID_COORD
  );
}

export function clampRailWorldCoord(coord: number): number {
  if (!Number.isFinite(coord)) return 0;
  if (coord > MAX_SAFE_RAIL_WORLD_COORD) return MAX_SAFE_RAIL_WORLD_COORD;
  if (coord < -MAX_SAFE_RAIL_WORLD_COORD) return -MAX_SAFE_RAIL_WORLD_COORD;
  return coord;
}

export function clampTrainSpeedMps(speedMps: number): number {
  if (!Number.isFinite(speedMps)) return 0;
  if (speedMps > MAX_SAFE_TRAIN_SPEED_MPS) return MAX_SAFE_TRAIN_SPEED_MPS;
  if (speedMps < -MAX_SAFE_TRAIN_SPEED_MPS) return -MAX_SAFE_TRAIN_SPEED_MPS;
  return speedMps;
}

// ---------------------------------------------------------------------------
// 16-Direction Geometry Tables & Helpers (Zero-Allocation)
// ---------------------------------------------------------------------------

export interface Dir16Vec {
  readonly dx: number;
  readonly dz: number;
}

export interface Dir16GridStep {
  readonly dgx: number;
  readonly dgz: number;
}

export function normalizeDir16(dir16: number): number {
  if (!Number.isFinite(dir16)) return 0;
  return geomNormalizeDir16(dir16);
}

export function oppositeDir16(dir16: number): number {
  return geomOppositeDir16(normalizeDir16(dir16));
}

export function shortestDir16Diff(a: number, b: number): number {
  return geomShortestDir16Diff(normalizeDir16(a), normalizeDir16(b));
}

export function isCardinalDir16(dir16: number): boolean {
  return geomIsCardinalDir16(normalizeDir16(dir16));
}

export function snapRailGridCoord(coord: number): number {
  if (!Number.isFinite(coord)) return 0;
  const snapped = Math.round(coord / 2) * 2;
  return snapped === 0 ? 0 : snapped;
}

export function getDir16Vector(dir16: number): Dir16Vec {
  return GEOM_DIR16_UNIT_VECTORS[normalizeDir16(dir16)];
}

export function getDir16GridStep(dir16: number): Dir16GridStep {
  return DIR16_STRAIGHT_STEPS[normalizeDir16(dir16)];
}

export function dir16ToYaw(dir16: number): number {
  const v = GEOM_DIR16_UNIT_VECTORS[normalizeDir16(dir16)];
  return Math.atan2(-v.dx, -v.dz);
}

export function classifyRailKind(dir16: number, curveEndDir16?: number): CapytorioRailSegmentKind {
  return classifyRailPieceKind(normalizeDir16(dir16), curveEndDir16);
}

export function evaluateRampElevationY(t: number): number {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return CAPYTORIO_ELEVATED_RAIL_Y * (3 * u * u - 2 * u * u * u);
}

export function getRampElevatedTopGrid(ramp: { gx: number; gz: number; dir16: number }): { gx: number; gz: number } {
  const d = normalizeDir16(ramp.dir16);
  const ux = d === 4 ? 1 : d === 12 ? -1 : 0;
  const uz = d === 8 ? 1 : d === 0 ? -1 : 0;
  return {
    gx: ramp.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
    gz: ramp.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
  };
}

// ---------------------------------------------------------------------------
// Internal Types & Fuel Bonus Table
// ---------------------------------------------------------------------------

export interface FuelBonusSpec {
  readonly accelMult: number;
  readonly topSpeedMult: number;
}

export const DEFAULT_FUEL_BONUS: FuelBonusSpec = { accelMult: 1.0, topSpeedMult: 1.0 };

export const LOCOMOTIVE_FUEL_BONUSES: Readonly<Record<string, FuelBonusSpec>> = {
  wood: { accelMult: 1.0, topSpeedMult: 1.0 },
  coal: { accelMult: 1.0, topSpeedMult: 1.0 },
  yuzu_sap: { accelMult: 1.0, topSpeedMult: 1.0 },
  orange: { accelMult: 1.0, topSpeedMult: 1.0 },
  solid_fuel: { accelMult: 1.2, topSpeedMult: 1.05 },
  rocket_fuel: { accelMult: 1.8, topSpeedMult: 1.15 },
  nuclear_fuel: { accelMult: 2.5, topSpeedMult: 1.15 },
};

export function getFuelBonus(fuelId: CapytorioItemId | null | undefined): FuelBonusSpec {
  if (!fuelId) return DEFAULT_FUEL_BONUS;
  return LOCOMOTIVE_FUEL_BONUSES[fuelId] ?? DEFAULT_FUEL_BONUS;
}

export interface TrackNodeRecord {
  readonly id: number;
  readonly isRamp: boolean;
  readonly segment: CapytorioRailSegmentState | null;
  readonly ramp: CapytorioRailRampState | null;
  readonly p0Gx: number;
  readonly p0Gz: number;
  readonly p0Elevated: boolean;
  readonly p0InDir16: number;
  readonly p0OutDir16: number;
  readonly p1Gx: number;
  readonly p1Gz: number;
  readonly p1Elevated: boolean;
  readonly p1InDir16: number;
  readonly p1OutDir16: number;
  readonly lengthMeters: number;
  // Directed adjacency: fwdEdges exit port 1 (travelDir=+1), revEdges exit port 0 (travelDir=-1)
  readonly fwdEdges: DirectedTrackEdge[];
  readonly revEdges: DirectedTrackEdge[];
  // Crossing/same-tile neighbors for block partitioning
  readonly crossingNodeIds: number[];
  blockId: number;
}

export interface DirectedTrackEdge {
  readonly toNodeId: number;
  readonly toTravelDir: 1 | -1;
}

export interface SignalBinding {
  readonly signal: CapytorioRailSignalState;
  readonly guardedNodeId: number;
  readonly guardedTravelDir: 1 | -1;
  readonly guardedEntries: Array<{ nodeId: number; travelDir: 1 | -1 }>;
  readonly fromNodeIds: number[];
  readonly guardedBlockId: number;
}

export interface TrainStopBinding {
  readonly stop: CapytorioTrainStopState;
  readonly nodeId: number;
  readonly travelDir: 1 | -1;
}

export interface RouteStep {
  readonly nodeId: number;
  readonly travelDir: 1 | -1;
}

export interface TrainRoutePlan {
  readonly targetStopId: number;
  readonly steps: RouteStep[];
  readonly builtAtRevision: number;
  stepIndex: number;
}

export interface ScratchTrackPose {
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  pitch: number;
  elevated: boolean;
}

export const SCRATCH_POSE: ScratchTrackPose = {
  lx: 0,
  ly: 0,
  lz: 0,
  yaw: 0,
  pitch: 0,
  elevated: false,
};

export const SCRATCH_POSE_ALT: ScratchTrackPose = {
  lx: 0,
  ly: 0,
  lz: 0,
  yaw: 0,
  pitch: 0,
  elevated: false,
};

export function normalizeSignedAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const SCRATCH_POSE_2D: RailPose2D = {
  lx: 0,
  lz: 0,
  tx: 0,
  tz: -1,
  yaw: 0,
};

export const SCRATCH_SIGNAL_SLOTS: RailSignalSlotLocal[] = [];

export interface ScratchSignalCheckResult {
  blocked: boolean;
  stopDistanceMeters: number;
  blockedByBlueChain: boolean;
}

export const SCRATCH_SIGNAL_CHECK: ScratchSignalCheckResult = {
  blocked: false,
  stopDistanceMeters: 0,
  blockedByBlueChain: false,
};

export const SCRATCH_CHAIN_BLOCKS: number[] = [];
export const SCRATCH_QUEUE_NODES: number[] = [];
export const SCRATCH_QUEUE_DIRS: Array<1 | -1> = [];

export function evaluateComparator(left: number, comparator: CircuitComparator | undefined, right: number): boolean {
  switch (comparator ?? '>=') {
    case '=':
      return left === right;
    case '!=':
      return left !== right;
    case '<':
      return left < right;
    case '>':
      return left > right;
    case '<=':
      return left <= right;
    case '>=':
    default:
      return left >= right;
  }
}

export function tileKey(gx: number, gz: number, elevated: boolean): string {
  return `${gx},${gz},${elevated ? 1 : 0}`;
}

export function tileKey2D(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function edgeStateKey(nodeId: number, travelDir: 1 | -1): number {
  return nodeId * 2 + (travelDir === 1 ? 1 : 0);
}

export function cloneCircuitBehavior(cb: EntityCircuitBehavior): EntityCircuitBehavior {
  return {
    ...cb,
    ...(cb.condition && typeof cb.condition === 'object'
      ? { condition: { ...cb.condition } }
      : {}),
  };
}

export function isValidComparator(val: unknown): val is CircuitComparator {
  return val === '=' || val === '!=' || val === '<' || val === '>' || val === '<=' || val === '>=';
}

export function isValidWaitConditionType(val: unknown): val is CapytorioTrainWaitConditionType {
  return (
    val === 'full_cargo' ||
    val === 'empty_cargo' ||
    val === 'time_passed' ||
    val === 'inactivity' ||
    val === 'item_count' ||
    val === 'fluid_count' ||
    val === 'circuit_condition'
  );
}

export function isValidInterruptTriggerType(val: unknown): val is CapytorioTrainInterruptTriggerType {
  return (
    val === 'fuel_low' ||
    val === 'cargo_empty' ||
    val === 'cargo_full' ||
    val === 'item_count' ||
    val === 'fluid_count' ||
    val === 'destination_full_or_no_path' ||
    val === 'circuit_condition' ||
    val === 'any_item_wildcard' ||
    val === 'any_fluid_wildcard'
  );
}

export function isReservedObjectKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

export function sanitizeItemInventory(raw: unknown): Partial<Record<CapytorioItemId, number>> {
  const out: Partial<Record<CapytorioItemId, number>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const record = raw as Record<string, unknown>;
  for (const key in record) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    if (isReservedObjectKey(key)) continue;
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      const count = Math.floor(val);
      if (count >= 1) {
        out[key as CapytorioItemId] = count;
      }
    }
  }
  return out;
}


export const EMPTY_SLOT_FILTERS: readonly (CapytorioItemId | null)[] = Object.freeze([]);
export const EMPTY_CARGO_INVENTORY: Readonly<Partial<Record<CapytorioItemId, number>>> = Object.freeze({});

export function findCarByIdAndKind(
  train: CapytorioTrainState,
  carId: number,
  kind: CapytorioRollingStockKind
): CapytorioRollingStockCarState | null {
  const cars = train.cars;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.id === carId && c.kind === kind) return c;
  }
  return null;
}

// ---------------------------------------------------------------------------
// CapytorioRailNetwork Implementation
// ---------------------------------------------------------------------------

