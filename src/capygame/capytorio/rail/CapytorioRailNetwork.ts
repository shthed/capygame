/**
 * Capytorio Milestone 2: 16-Direction & Elevated Railway Network, BFS Signal Blocks,
 * Deadlock-Free Chain Signal Reservation, Articulated Rolling Stock, and Factorio 2.0
 * Train Groups, Wait Conditions & Wildcard Interrupts.
 *
 * Pure simulation module (ZERO Three.js imports, ZERO per-frame allocations in step()).
 */

import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_FUEL_PRIORITY_ORDER,
  CAPYTORIO_TILE_SIZE,
  getCapytorioArtilleryWagonAmmoStackLimit,
  getCapytorioFuelEnergyMj,
  getCapytorioItemStackSize,
  isCapytorioChemicalFuelItem,
  isCapytorioFluidId,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  hasSimLabObserver,
  notifySimLabAction,
  notifySimLabStep,
  notifySimLabWorldCreated,
} from '../simlab/SimLabObserver';
import type { CircuitComparator, EntityCircuitBehavior } from '../networks/CapytorioCircuitNetwork';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type {
  CapytorioCargoExtractResult,
  CapytorioFluidTransferResult,
  CapytorioParkedLocomotiveMatch,
  CapytorioParkedWagonMatch,
  CapytorioRailBuildArrow,
  CapytorioRailNetworkHandle,
  CapytorioRailNetworkSnapshot,
  CapytorioRailPlannerPiece,
  CapytorioRailPlannerPreview,
  CapytorioRailRampState,
  CapytorioRailSegmentKind,
  CapytorioRailSegmentState,
  CapytorioRailSignalColor,
  CapytorioRailSignalSnap,
  CapytorioRailSignalState,
  CapytorioRailStepContext,
  CapytorioRailSupportState,
  CapytorioRailWagonGuide,
  CapytorioRailsSerializedData,
  CapytorioRollingStockCarState,
  CapytorioRollingStockKind,
  CapytorioTrainCouplingCandidate,
  CapytorioTrainInterrupt,
  CapytorioTrainInterruptTriggerType,
  CapytorioTrainJunctionPreview,
  CapytorioTrainMode,
  CapytorioTrainQuickPreset,
  CapytorioTrainSchedule,
  CapytorioTrainScheduleStop,
  CapytorioTrainState,
  CapytorioTrainStopCircuitEmission,
  CapytorioTrainStopState,
  CapytorioTrainWaitCondition,
  CapytorioTrainWaitConditionType,
} from './CapytorioRailContracts';
import {
  CAPYTORIO_RAIL_SCHEMA_VERSION,
  classifyRailPieceKind,
  DIR16_STRAIGHT_STEPS,
  DIR16_UNIT_VECTORS as GEOM_DIR16_UNIT_VECTORS,
  distanceSqPointToRailPieceTiles,
  doRailPiecesCross2D,
  doRailRampAndGroundSegmentCross2D,
  evaluateRailPiecePose,
  getCanonicalRailSegmentKey,
  getRailPieceItemCost,
  getRailPieceSignalSlots,
  getRailPieceTemplate,
  isCardinalDir16 as geomIsCardinalDir16,
  isPointOnRightSideOfRail,
  isTileInsideRampFootprint,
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

const MAX_SAFE_RAIL_ENTITY_ID = Math.floor(Number.MAX_SAFE_INTEGER / 4);
const MAX_SAFE_RAIL_GRID_COORD = 1_000_000;
const MAX_SAFE_RAIL_WORLD_COORD = MAX_SAFE_RAIL_GRID_COORD * CAPYTORIO_TILE_SIZE;
const MAX_SAFE_TRAIN_SPEED_MPS = 260;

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

function clampStopPriority(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY;
  }
  return Math.max(0, Math.min(255, Math.floor(raw)));
}

function isSafeRailGridCoord(gx: number, gz: number): boolean {
  return (
    Number.isFinite(gx) &&
    Number.isFinite(gz) &&
    Math.abs(gx) <= MAX_SAFE_RAIL_GRID_COORD &&
    Math.abs(gz) <= MAX_SAFE_RAIL_GRID_COORD
  );
}

function clampRailWorldCoord(coord: number): number {
  if (!Number.isFinite(coord)) return 0;
  if (coord > MAX_SAFE_RAIL_WORLD_COORD) return MAX_SAFE_RAIL_WORLD_COORD;
  if (coord < -MAX_SAFE_RAIL_WORLD_COORD) return -MAX_SAFE_RAIL_WORLD_COORD;
  return coord;
}

function clampTrainSpeedMps(speedMps: number): number {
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

interface FuelBonusSpec {
  readonly accelMult: number;
  readonly topSpeedMult: number;
}

const DEFAULT_FUEL_BONUS: FuelBonusSpec = { accelMult: 1.0, topSpeedMult: 1.0 };

const LOCOMOTIVE_FUEL_BONUSES: Readonly<Record<string, FuelBonusSpec>> = {
  wood: { accelMult: 1.0, topSpeedMult: 1.0 },
  coal: { accelMult: 1.0, topSpeedMult: 1.0 },
  yuzu_sap: { accelMult: 1.0, topSpeedMult: 1.0 },
  orange: { accelMult: 1.0, topSpeedMult: 1.0 },
  solid_fuel: { accelMult: 1.2, topSpeedMult: 1.05 },
  rocket_fuel: { accelMult: 1.8, topSpeedMult: 1.15 },
  nuclear_fuel: { accelMult: 2.5, topSpeedMult: 1.15 },
};

function getFuelBonus(fuelId: CapytorioItemId | null | undefined): FuelBonusSpec {
  if (!fuelId) return DEFAULT_FUEL_BONUS;
  return LOCOMOTIVE_FUEL_BONUSES[fuelId] ?? DEFAULT_FUEL_BONUS;
}

interface TrackNodeRecord {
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

interface DirectedTrackEdge {
  readonly toNodeId: number;
  readonly toTravelDir: 1 | -1;
}

interface SignalBinding {
  readonly signal: CapytorioRailSignalState;
  readonly guardedNodeId: number;
  readonly guardedTravelDir: 1 | -1;
  readonly guardedEntries: Array<{ nodeId: number; travelDir: 1 | -1 }>;
  readonly fromNodeIds: number[];
  readonly guardedBlockId: number;
}

interface TrainStopBinding {
  readonly stop: CapytorioTrainStopState;
  readonly nodeId: number;
  readonly travelDir: 1 | -1;
}

interface RouteStep {
  readonly nodeId: number;
  readonly travelDir: 1 | -1;
}

interface TrainRoutePlan {
  readonly targetStopId: number;
  readonly steps: RouteStep[];
  readonly builtAtRevision: number;
  stepIndex: number;
}

interface ScratchTrackPose {
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  pitch: number;
  elevated: boolean;
}

const SCRATCH_POSE: ScratchTrackPose = {
  lx: 0,
  ly: 0,
  lz: 0,
  yaw: 0,
  pitch: 0,
  elevated: false,
};

const SCRATCH_POSE_ALT: ScratchTrackPose = {
  lx: 0,
  ly: 0,
  lz: 0,
  yaw: 0,
  pitch: 0,
  elevated: false,
};

function normalizeSignedAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const SCRATCH_POSE_2D: RailPose2D = {
  lx: 0,
  lz: 0,
  tx: 0,
  tz: -1,
  yaw: 0,
};

const SCRATCH_SIGNAL_SLOTS: RailSignalSlotLocal[] = [];

interface ScratchSignalCheckResult {
  blocked: boolean;
  stopDistanceMeters: number;
  blockedByBlueChain: boolean;
}

const SCRATCH_SIGNAL_CHECK: ScratchSignalCheckResult = {
  blocked: false,
  stopDistanceMeters: 0,
  blockedByBlueChain: false,
};

const SCRATCH_CHAIN_BLOCKS: number[] = [];
const SCRATCH_QUEUE_NODES: number[] = [];
const SCRATCH_QUEUE_DIRS: Array<1 | -1> = [];

function evaluateComparator(left: number, comparator: CircuitComparator | undefined, right: number): boolean {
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

function tileKey(gx: number, gz: number, elevated: boolean): string {
  return `${gx},${gz},${elevated ? 1 : 0}`;
}

function tileKey2D(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function edgeStateKey(nodeId: number, travelDir: 1 | -1): number {
  return nodeId * 2 + (travelDir === 1 ? 1 : 0);
}

function cloneCircuitBehavior(cb: EntityCircuitBehavior): EntityCircuitBehavior {
  return {
    ...cb,
    ...(cb.condition && typeof cb.condition === 'object'
      ? { condition: { ...cb.condition } }
      : {}),
  };
}

function isValidComparator(val: unknown): val is CircuitComparator {
  return val === '=' || val === '!=' || val === '<' || val === '>' || val === '<=' || val === '>=';
}

function isValidWaitConditionType(val: unknown): val is CapytorioTrainWaitConditionType {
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

function isValidInterruptTriggerType(val: unknown): val is CapytorioTrainInterruptTriggerType {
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

function isReservedObjectKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function sanitizeItemInventory(raw: unknown): Partial<Record<CapytorioItemId, number>> {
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

function sanitizeWaitConditions(raw: unknown): CapytorioTrainWaitCondition[] {
  if (!Array.isArray(raw)) return [];
  const out: CapytorioTrainWaitCondition[] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (!c || typeof c !== 'object') continue;
    const rec = c as Record<string, unknown>;
    if (!isValidWaitConditionType(rec.type)) continue;
    const cond: CapytorioTrainWaitCondition = { type: rec.type };
    if (rec.compareType === 'AND' || rec.compareType === 'OR') {
      cond.compareType = rec.compareType;
    }
    if (typeof rec.seconds === 'number' && Number.isFinite(rec.seconds) && rec.seconds >= 0) {
      cond.seconds = rec.seconds;
    }
    if (typeof rec.itemId === 'string') {
      cond.itemId = rec.itemId as CapytorioItemId;
    }
    if (typeof rec.fluidId === 'string' && isCapytorioFluidId(rec.fluidId)) {
      cond.fluidId = rec.fluidId;
    }
    if (typeof rec.signalId === 'string') {
      cond.signalId = rec.signalId;
    }
    if (isValidComparator(rec.comparator)) {
      cond.comparator = rec.comparator;
    }
    if (typeof rec.count === 'number' && Number.isFinite(rec.count)) {
      cond.count = rec.count;
    }
    out.push(cond);
  }
  return out;
}

function sanitizeInterrupt(raw: unknown, idx: number): CapytorioTrainInterrupt | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (!isValidInterruptTriggerType(rec.triggerType)) return null;
  const intr: CapytorioTrainInterrupt = {
    id: typeof rec.id === 'string' && rec.id.length > 0 ? rec.id : `intr_${idx + 1}`,
    name: typeof rec.name === 'string' ? rec.name : `Interrupt ${idx + 1}`,
    triggerType: rec.triggerType,
    targetStationPattern: typeof rec.targetStationPattern === 'string' ? rec.targetStationPattern : '',
    waitConditions: sanitizeWaitConditions(rec.waitConditions),
  };
  if (typeof rec.threshold === 'number' && Number.isFinite(rec.threshold)) {
    intr.threshold = rec.threshold;
  }
  if (typeof rec.itemId === 'string') {
    intr.itemId = rec.itemId as CapytorioItemId;
  }
  if (typeof rec.fluidId === 'string' && isCapytorioFluidId(rec.fluidId)) {
    intr.fluidId = rec.fluidId;
  }
  if (typeof rec.signalId === 'string') {
    intr.signalId = rec.signalId;
  }
  if (isValidComparator(rec.comparator)) {
    intr.comparator = rec.comparator;
  }
  if (typeof rec.enabled === 'boolean') {
    intr.enabled = rec.enabled;
  }
  return intr;
}

function sanitizeSchedule(raw: unknown): CapytorioTrainSchedule {
  if (!raw || typeof raw !== 'object') {
    return { stops: [], interrupts: [] };
  }
  const rec = raw as Record<string, unknown>;
  const stops: CapytorioTrainScheduleStop[] = [];
  if (Array.isArray(rec.stops)) {
    for (let i = 0; i < rec.stops.length; i++) {
      const s = rec.stops[i];
      if (!s || typeof s !== 'object') continue;
      const sr = s as Record<string, unknown>;
      const stop: CapytorioTrainScheduleStop = {
        stationName: typeof sr.stationName === 'string' ? sr.stationName : '',
        waitConditions: sanitizeWaitConditions(sr.waitConditions),
      };
      if (typeof sr.temporary === 'boolean') {
        stop.temporary = sr.temporary;
      }
      if (typeof sr.targetRailSegmentId === 'number' && Number.isFinite(sr.targetRailSegmentId)) {
        stop.targetRailSegmentId = Math.floor(sr.targetRailSegmentId);
      }
      if (typeof sr.targetGx === 'number' && Number.isFinite(sr.targetGx)) {
        stop.targetGx = Math.round(sr.targetGx);
      }
      if (typeof sr.targetGz === 'number' && Number.isFinite(sr.targetGz)) {
        stop.targetGz = Math.round(sr.targetGz);
      }
      stops.push(stop);
    }
  }
  const interrupts: CapytorioTrainInterrupt[] = [];
  if (Array.isArray(rec.interrupts)) {
    for (let i = 0; i < rec.interrupts.length; i++) {
      const intr = sanitizeInterrupt(rec.interrupts[i], i);
      if (intr) interrupts.push(intr);
    }
  }
  return { stops, interrupts };
}

function cloneWaitCondition(c: CapytorioTrainWaitCondition): CapytorioTrainWaitCondition {
  return {
    type: c.type,
    ...(c.compareType !== undefined ? { compareType: c.compareType } : {}),
    ...(c.seconds !== undefined ? { seconds: c.seconds } : {}),
    ...(c.itemId !== undefined ? { itemId: c.itemId } : {}),
    ...(c.fluidId !== undefined ? { fluidId: c.fluidId } : {}),
    ...(c.signalId !== undefined ? { signalId: c.signalId } : {}),
    ...(c.comparator !== undefined ? { comparator: c.comparator } : {}),
    ...(c.count !== undefined ? { count: c.count } : {}),
  };
}

function cloneInterrupt(intr: CapytorioTrainInterrupt): CapytorioTrainInterrupt {
  return {
    id: intr.id,
    name: intr.name,
    triggerType: intr.triggerType,
    ...(intr.threshold !== undefined ? { threshold: intr.threshold } : {}),
    ...(intr.itemId !== undefined ? { itemId: intr.itemId } : {}),
    ...(intr.fluidId !== undefined ? { fluidId: intr.fluidId } : {}),
    ...(intr.signalId !== undefined ? { signalId: intr.signalId } : {}),
    ...(intr.comparator !== undefined ? { comparator: intr.comparator } : {}),
    targetStationPattern: intr.targetStationPattern,
    waitConditions: intr.waitConditions.map(cloneWaitCondition),
    ...(intr.enabled !== undefined ? { enabled: intr.enabled } : {}),
  };
}

function cloneSchedule(schedule: CapytorioTrainSchedule): CapytorioTrainSchedule {
  return {
    stops: schedule.stops.map((s) => ({
      stationName: s.stationName,
      waitConditions: s.waitConditions.map(cloneWaitCondition),
      ...(s.temporary !== undefined ? { temporary: s.temporary } : {}),
      ...(s.targetRailSegmentId !== undefined ? { targetRailSegmentId: s.targetRailSegmentId } : {}),
      ...(s.targetGx !== undefined ? { targetGx: s.targetGx } : {}),
      ...(s.targetGz !== undefined ? { targetGz: s.targetGz } : {}),
    })),
    interrupts: schedule.interrupts.map(cloneInterrupt),
  };
}

function stripTemporaryStops(schedule: CapytorioTrainSchedule): CapytorioTrainSchedule {
  const stops: CapytorioTrainScheduleStop[] = [];
  for (let i = 0; i < schedule.stops.length; i++) {
    const s = schedule.stops[i];
    if (s.temporary === true) continue;
    stops.push({
      stationName: s.stationName,
      waitConditions: s.waitConditions.map(cloneWaitCondition),
    });
  }
  return {
    stops,
    interrupts: schedule.interrupts.map(cloneInterrupt),
  };
}

function cloneCar(car: CapytorioRollingStockCarState): CapytorioRollingStockCarState {
  const out: CapytorioRollingStockCarState = {
    id: car.id,
    kind: car.kind,
    quality: normalizeRailQuality(car.quality),
    lx: car.lx,
    ly: car.ly,
    lz: car.lz,
    yaw: car.yaw,
    elevated: car.elevated,
  };
  if (car.markedUpgradeQuality !== undefined) out.markedUpgradeQuality = car.markedUpgradeQuality;
  if (car.dockableOnStraightRail !== undefined) out.dockableOnStraightRail = car.dockableOnStraightRail;
  if (car.reversed !== undefined) out.reversed = car.reversed;
  if (car.pitch !== undefined) out.pitch = car.pitch;
  if (car.fuelInventory !== undefined) out.fuelInventory = { ...car.fuelInventory };
  if (car.activeFuelId !== undefined) out.activeFuelId = car.activeFuelId;
  if (car.fuelEnergyRemainingMj !== undefined) out.fuelEnergyRemainingMj = car.fuelEnergyRemainingMj;
  if (car.cargoInventory !== undefined) out.cargoInventory = { ...car.cargoInventory };
  if (car.cargoSlotLimit !== undefined) out.cargoSlotLimit = car.cargoSlotLimit;
  if (car.cargoSlotFilters !== undefined) out.cargoSlotFilters = [...car.cargoSlotFilters];
  if (car.fluidId !== undefined) out.fluidId = car.fluidId;
  if (car.fluidAmount !== undefined) out.fluidAmount = car.fluidAmount;
  if (car.fluidTemperatureC !== undefined) out.fluidTemperatureC = car.fluidTemperatureC;
  return out;
}

function cloneTrain(train: CapytorioTrainState): CapytorioTrainState {
  const out: CapytorioTrainState = {
    id: train.id,
    name: train.name,
    mode: train.mode,
    groupName: train.groupName,
    cars: train.cars.map(cloneCar),
    currentSegmentId: train.currentSegmentId,
    segmentT: train.segmentT,
    travelDir: train.travelDir,
    speedMps: train.speedMps,
    schedule: cloneSchedule(train.schedule),
    currentStopIndex: train.currentStopIndex,
    state: train.state,
    waitTimerSec: train.waitTimerSec,
    inactivityTimerSec: train.inactivityTimerSec,
  };
  if (train.manualThrottle !== undefined) out.manualThrottle = train.manualThrottle;
  if (train.activeInterruptId !== undefined) out.activeInterruptId = train.activeInterruptId;
  if (train.resolvedWildcardStation !== undefined) out.resolvedWildcardStation = train.resolvedWildcardStation;
  if (train.parkedAtStopId !== undefined) out.parkedAtStopId = train.parkedAtStopId;
  if (train.holdForBotUpgrade !== undefined) out.holdForBotUpgrade = train.holdForBotUpgrade;
  return out;
}

const EMPTY_SLOT_FILTERS: readonly (CapytorioItemId | null)[] = Object.freeze([]);
const EMPTY_CARGO_INVENTORY: Readonly<Partial<Record<CapytorioItemId, number>>> = Object.freeze({});

function findCarByIdAndKind(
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

export class CapytorioRailNetwork implements CapytorioRailNetworkHandle {
  private segments: CapytorioRailSegmentState[] = [];
  private ramps: CapytorioRailRampState[] = [];
  private supports: CapytorioRailSupportState[] = [];
  private trainStops: CapytorioTrainStopState[] = [];
  private signals: CapytorioRailSignalState[] = [];
  private trains: CapytorioTrainState[] = [];
  private trainGroups: Map<string, CapytorioTrainSchedule> = new Map();

  private nextEntityId = 1;
  public topologyRevision = 0;
  public ghostRevision = 1;
  private graphBuiltRevision = -1;
  private blockCount = 0;

  // Spatial & topology lookup indexes
  private segmentsByTile: Map<string, CapytorioRailSegmentState[]> = new Map();
  private canonicalSegmentKeys: Set<string> = new Set();
  private rampsByTile: Map<string, CapytorioRailRampState> = new Map();
  private supportsByTile: Map<string, CapytorioRailSupportState> = new Map();
  private stopsByTile: Map<string, CapytorioTrainStopState> = new Map();
  private signalsByTile: Map<string, CapytorioRailSignalState> = new Map();
  private signalById: Map<number, CapytorioRailSignalState> = new Map();
  private stopById: Map<number, CapytorioTrainStopState> = new Map();
  private trainById: Map<number, CapytorioTrainState> = new Map();

  // Persistent blueprint rail ghosts (PR #69)
  private ghostRails: Map<string, CapytorioRailPlannerPiece> = new Map();
  private ghostRamps: Map<string, { gx: number; gz: number; dir16: number }> = new Map();
  private ghostSupports: Map<string, { gx: number; gz: number }> = new Map();
  private ghostRailsList: CapytorioRailPlannerPiece[] = [];
  private ghostRampsList: Array<{ gx: number; gz: number; dir16: number }> = [];
  private ghostSupportsList: Array<{ gx: number; gz: number }> = [];
  private ghostListsBuiltRevision = -1;

  // Graph & signal caches (rebuilt only on topologyRevision change)
  private trackNodes: Map<number, TrackNodeRecord> = new Map();
  private signalBindings: Map<number, SignalBinding> = new Map();
  private signalByEdgeKey: Map<number, SignalBinding> = new Map();
  /** Directed edges `(nodeId, travelDir)` blocked by an unpaired opposite-side signal (one-way no-entry). */
  private blockedOneWayEdges: Set<number> = new Set();
  private stopBindings: Map<number, TrainStopBinding> = new Map();
  private stopBindingsByNodeId: Map<number, TrainStopBinding[]> = new Map();

  // Per-step reusable runtime state (ZERO allocations in step())
  private occupiedBlocks: Set<number> = new Set();
  private reservedBlocks: Map<number, number> = new Map();
  private reservedBlocksByTrain: Map<number, number[]> = new Map();
  private readonly liveTrainIdsScratch: Set<number> = new Set();
  private readonly pendingReserveScratch: number[] = [];
  private readonly staleTrainIdsScratch: number[] = [];
  private trainStepOffset: number = 0;
  private trainRoutes: Map<number, TrainRoutePlan> = new Map();
  /** Effective per-stop runtime overrides from circuit network (`limit = -1` means unlimited, `0` means closed). */
  private stopEffectiveEnabled: Map<number, boolean> = new Map();
  private stopEffectiveLimit: Map<number, number> = new Map();
  private stopEffectivePriority: Map<number, number> = new Map();
  private boopCooldownTrainIds: number[] = [];
  private boopCooldownRemainingSec: number[] = [];
  private visitedStateSet: Set<number> = new Set();
  private carNodeIdsByTrain: Map<number, number[]> = new Map();
  private trainTailState: Map<number, { nodeId: number; travelDir: 1 | -1 }> = new Map();
  private readonly locoLookupScratch: CapytorioParkedWagonMatch = {
    train: null as unknown as CapytorioTrainState,
    car: null as unknown as CapytorioRollingStockCarState,
  };
  private readonly tempStopScratch: CapytorioTrainStopState = {
    id: -1,
    gx: 0,
    gz: 0,
    dir16: 0,
    name: '',
    trainLimit: 0,
  };
  private readonly nodeMatchScratch: { node: TrackNodeRecord | null; travelDir: 1 | -1 } = {
    node: null,
    travelDir: 1,
  };
  private readonly signalSnapScratch: CapytorioRailSignalSnap = {
    gx: 0,
    gz: 0,
    dir16: 0,
    elevated: false,
    yaw: 0,
    segmentId: 0,
    travelDir: 1,
  };
  private readonly wagonGuidePool: CapytorioRailWagonGuide[] = Array.from({ length: 5 }, () => ({
    lx: 0,
    ly: 0,
    lz: 0,
    yaw: 0,
    valid: false,
  }));
  private readonly stopEmissionPool: CapytorioTrainStopCircuitEmission[] = [];
  private readonly stopEmissionSignalPools: Array<Array<{ signal: string; value: number }>> = [];

  constructor() {
    if (hasSimLabObserver()) {
      notifySimLabWorldCreated('rail', this);
    }
  }

  // =========================================================================
  // Graph Placement & Removal
  // =========================================================================

  public placeRail(
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    kind?: CapytorioRailSegmentKind,
    curveEndDir16?: number
  ): CapytorioRailSegmentState | null {
    if (!isSafeRailGridCoord(gx, gz)) return null;
    const sgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const sgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    const normDir = normalizeDir16(dir16);

    let normCurveEnd: number | undefined;
    if (curveEndDir16 !== undefined) {
      const candidate = normalizeDir16(curveEndDir16);
      if (candidate !== normDir) {
        if (shortestDir16Diff(normDir, candidate) !== 1) {
          // Factorio 2.1 curves strictly transition by +/- 1 direction step (curved_a or curved_b)
          return null;
        }
        normCurveEnd = candidate;
      }
    }

    const tpl = getRailPieceTemplate(normDir, normCurveEnd);
    const endGx = sgx + tpl.dgx;
    const endGz = sgz + tpl.dgz;
    const midGx = sgx + tpl.dgx * 0.5;
    const midGz = sgz + tpl.dgz * 0.5;
    const isElev = Boolean(elevated);

    if (
      isElev &&
      !this.isElevatedSpanSupported(sgx, sgz) &&
      !this.isElevatedSpanSupported(endGx, endGz) &&
      !this.isElevatedSpanSupported(midGx, midGz)
    ) {
      return null;
    }

    const canonKey = getCanonicalRailSegmentKey(sgx, sgz, normDir, isElev, normCurveEnd);
    if (this.canonicalSegmentKeys.has(canonKey)) {
      return null;
    }

    const key = tileKey(sgx, sgz, isElev);
    const existing = this.segmentsByTile.get(key);
    const resolvedKind: CapytorioRailSegmentKind =
      normCurveEnd !== undefined
        ? classifyRailPieceKind(normDir, normCurveEnd)
        : kind && kind !== 'curve' && kind !== 'curved_a' && kind !== 'curved_b'
          ? kind
          : classifyRailPieceKind(normDir, undefined);

    const seg: CapytorioRailSegmentState = {
      id: this.nextEntityId++,
      gx: sgx,
      gz: sgz,
      dir16: normDir,
      elevated: isElev,
      kind: resolvedKind,
      ...(normCurveEnd !== undefined ? { curveEndDir16: normCurveEnd } : {}),
    };

    this.segments.push(seg);
    this.canonicalSegmentKeys.add(canonKey);
    if (existing) {
      existing.push(seg);
    } else {
      this.segmentsByTile.set(key, [seg]);
    }
    if (this.ghostRails.delete(canonKey) || this.ghostRails.delete(key)) {
      this.ghostRevision++;
    }
    this.bumpTopology();
    if (hasSimLabObserver()) {
      notifySimLabAction(
        'place_rail',
        this,
        `Place ${isElev ? 'Elevated ' : ''}Rail at (${sgx}, ${sgz})`,
        sgx,
        sgz,
        { dir16: normDir, elevated: isElev, kind: resolvedKind, curveEndDir16: normCurveEnd }
      );
    }
    return seg;
  }

  public removeRail(
    gx: number,
    gz: number,
    elevated = false,
    dir16?: number,
    curveEndDir16?: number
  ): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const sgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const sgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    const isElev = Boolean(elevated);

    let removed: CapytorioRailSegmentState | undefined;
    let removedTileKey: string | undefined;

    if (dir16 !== undefined) {
      const normDir = normalizeDir16(dir16);
      const normCurveEnd =
        curveEndDir16 !== undefined && shortestDir16Diff(normDir, curveEndDir16) === 1
          ? normalizeDir16(curveEndDir16)
          : undefined;
      const targetCanon = getCanonicalRailSegmentKey(sgx, sgz, normDir, isElev, normCurveEnd);
      for (let i = this.segments.length - 1; i >= 0; i--) {
        const s = this.segments[i];
        if (s.elevated !== isElev) continue;
        const sCanon = getCanonicalRailSegmentKey(s.gx, s.gz, s.dir16, s.elevated, s.curveEndDir16);
        if (sCanon === targetCanon) {
          removed = this.segments.splice(i, 1)[0];
          removedTileKey = tileKey(removed.gx, removed.gz, removed.elevated);
          break;
        }
      }
      if (!removed) return false;
    } else {
      // Check exact start port first, then 2x2 snapped port, then nearest curved/straight body within 1.6 tiles
      const tryKeys = [tileKey(sgx, sgz, isElev)];
      const snappedKey = tileKey(snapRailGridCoord(gx), snapRailGridCoord(gz), isElev);
      if (snappedKey !== tryKeys[0]) tryKeys.push(snappedKey);

      for (let k = 0; k < tryKeys.length && !removed; k++) {
        const list = this.segmentsByTile.get(tryKeys[k]);
        if (list && list.length > 0) {
          removed = list[list.length - 1];
          removedTileKey = tryKeys[k];
        }
      }

      if (!removed) {
        const near = this.findSegmentNear(gx, gz, isElev, 1.6);
        if (near) {
          removed = near;
          removedTileKey = tileKey(near.gx, near.gz, near.elevated);
        }
      }

      if (!removed) return false;

      for (let i = this.segments.length - 1; i >= 0; i--) {
        if (this.segments[i].id === removed.id) {
          this.segments.splice(i, 1);
          break;
        }
      }
    }

    if (removedTileKey) {
      const list = this.segmentsByTile.get(removedTileKey);
      if (list) {
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].id === removed.id) {
            list.splice(i, 1);
            break;
          }
        }
        if (list.length === 0) {
          this.segmentsByTile.delete(removedTileKey);
        }
      }
    }

    const removedCanon = getCanonicalRailSegmentKey(
      removed.gx,
      removed.gz,
      removed.dir16,
      removed.elevated,
      removed.curveEndDir16
    );
    this.canonicalSegmentKeys.delete(removedCanon);
    this.bumpTopology();
    return true;
  }

  public placeRamp(gx: number, gz: number, dir16: number): CapytorioRailRampState | null {
    if (!isSafeRailGridCoord(gx, gz)) return null;
    const normDir = normalizeDir16(dir16);
    if (!isCardinalDir16(normDir)) {
      return null;
    }
    const sgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const sgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    const key = tileKey2D(sgx, sgz);
    if (this.rampsByTile.has(key)) return null;

    const ramp: CapytorioRailRampState = {
      id: this.nextEntityId++,
      gx: sgx,
      gz: sgz,
      dir16: normDir,
    };
    this.ramps.push(ramp);
    this.rampsByTile.set(key, ramp);
    if (this.ghostRamps.delete(key)) {
      this.ghostRevision++;
    }
    this.bumpTopology();
    if (hasSimLabObserver()) {
      notifySimLabAction('place_ramp', this, `Place Rail Ramp at (${sgx}, ${sgz})`, sgx, sgz, {
        dir16: normDir,
      });
    }
    return ramp;
  }

  public removeRamp(gx: number, gz: number): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const sgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const sgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    let key = tileKey2D(sgx, sgz);
    let existing = this.rampsByTile.get(key);
    if (!existing) {
      const snappedKey = tileKey2D(snapRailGridCoord(gx), snapRailGridCoord(gz));
      existing = this.rampsByTile.get(snappedKey);
      if (existing) key = snappedKey;
    }
    if (!existing) return false;

    this.rampsByTile.delete(key);
    const idx = this.ramps.findIndex((r) => r.id === existing.id);
    if (idx >= 0) this.ramps.splice(idx, 1);
    this.bumpTopology();
    return true;
  }

  public placeSupport(gx: number, gz: number): CapytorioRailSupportState | null {
    if (!isSafeRailGridCoord(gx, gz)) return null;
    const sgx = Math.round(gx);
    const sgz = Math.round(gz);
    const key = tileKey2D(sgx, sgz);
    if (this.supportsByTile.has(key)) return null;

    const support: CapytorioRailSupportState = {
      id: this.nextEntityId++,
      gx: sgx,
      gz: sgz,
    };
    this.supports.push(support);
    this.supportsByTile.set(key, support);
    if (this.ghostSupports.delete(key)) {
      this.ghostRevision++;
    }
    this.bumpTopology();
    if (hasSimLabObserver()) {
      notifySimLabAction('place_support', this, `Place Rail Support at (${sgx}, ${sgz})`, sgx, sgz);
    }
    return support;
  }

  public removeSupport(gx: number, gz: number): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const sgx = Math.round(gx);
    const sgz = Math.round(gz);
    const key = tileKey2D(sgx, sgz);
    const existing = this.supportsByTile.get(key);
    if (!existing) return false;

    this.supportsByTile.delete(key);
    const idx = this.supports.findIndex((s) => s.id === existing.id);
    if (idx >= 0) this.supports.splice(idx, 1);
    this.bumpTopology();
    return true;
  }

  private isTileOnAnyRamp(gx: number, gz: number): boolean {
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (isTileInsideRampFootprint(r.gx, r.gz, r.dir16, gx, gz)) {
        return true;
      }
    }
    return false;
  }

  public placeTrainStop(
    gx: number,
    gz: number,
    dir16: number,
    name?: string
  ): CapytorioTrainStopState | null {
    if (!isSafeRailGridCoord(gx, gz)) return null;
    const sgx = Math.round(gx);
    const sgz = Math.round(gz);
    if (this.isTileOnAnyRamp(sgx, sgz)) return null;
    const key = tileKey2D(sgx, sgz);
    if (this.stopsByTile.has(key)) return null;

    const id = this.nextEntityId++;
    const stop: CapytorioTrainStopState = {
      id,
      gx: sgx,
      gz: sgz,
      dir16: normalizeDir16(dir16),
      name: (name && name.trim().length > 0) ? name.trim() : `Train stop ${id}`,
      priority: CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY,
      trainLimit: 0,
      enabled: true,
    };
    this.trainStops.push(stop);
    this.stopsByTile.set(key, stop);
    this.stopById.set(stop.id, stop);
    this.bumpTopology();
    if (hasSimLabObserver()) {
      notifySimLabAction(
        'place_train_stop',
        this,
        `Place Train Stop "${stop.name}" at (${sgx}, ${sgz})`,
        sgx,
        sgz,
        { dir16: stop.dir16, name: stop.name }
      );
    }
    return stop;
  }

  public removeTrainStop(gx: number, gz: number): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const sgx = Math.round(gx);
    const sgz = Math.round(gz);
    const key = tileKey2D(sgx, sgz);
    const existing = this.stopsByTile.get(key);
    if (!existing) return false;

    this.stopsByTile.delete(key);
    this.stopById.delete(existing.id);
    this.stopEffectiveEnabled.delete(existing.id);
    this.stopEffectiveLimit.delete(existing.id);
    this.stopEffectivePriority.delete(existing.id);
    const idx = this.trainStops.findIndex((s) => s.id === existing.id);
    if (idx >= 0) this.trainStops.splice(idx, 1);
    for (let i = 0; i < this.trains.length; i++) {
      const tr = this.trains[i];
      if (tr.parkedAtStopId === existing.id) {
        tr.parkedAtStopId = null;
        tr.waitTimerSec = 0;
        tr.inactivityTimerSec = 0;
        this.trainRoutes.delete(tr.id);
        if (tr.state === 'wait_station') {
          const curStop = tr.schedule.stops[tr.currentStopIndex];
          if (curStop && curStop.temporary === true && curStop.stationName === existing.name) {
            tr.schedule.stops.splice(tr.currentStopIndex, 1);
            tr.activeInterruptId = null;
            tr.resolvedWildcardStation = null;
            tr.currentStopIndex =
              tr.schedule.stops.length > 0 ? tr.currentStopIndex % tr.schedule.stops.length : 0;
          }
          tr.state = tr.mode === 'automatic' && tr.schedule.stops.length > 0 ? 'moving' : 'stopped';
        }
      }
      const route = this.trainRoutes.get(tr.id);
      if (route && route.targetStopId === existing.id) {
        this.trainRoutes.delete(tr.id);
      }
    }
    this.bumpTopology();
    return true;
  }

  public placeSignal(
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    isChain: boolean
  ): CapytorioRailSignalState | null {
    if (!isSafeRailGridCoord(gx, gz)) return null;
    const sgx = Math.round(gx);
    const sgz = Math.round(gz);
    if (this.isTileOnAnyRamp(sgx, sgz)) return null;
    const isElev = Boolean(elevated);
    if (isElev && !this.findSegmentNear(sgx, sgz, true, 4.0)) {
      return null;
    }
    const key = tileKey(sgx, sgz, isElev);
    if (this.signalsByTile.has(key)) return null;

    const sig: CapytorioRailSignalState = {
      id: this.nextEntityId++,
      gx: sgx,
      gz: sgz,
      dir16: normalizeDir16(dir16),
      elevated: isElev,
      isChain: Boolean(isChain),
      color: 'green',
      circuitClosed: false,
    };
    this.signals.push(sig);
    this.signalsByTile.set(key, sig);
    this.signalById.set(sig.id, sig);
    this.bumpTopology();
    return sig;
  }

  public removeSignal(gx: number, gz: number, elevated = false): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const sgx = Math.round(gx);
    const sgz = Math.round(gz);
    const key = tileKey(sgx, sgz, elevated);
    const existing = this.signalsByTile.get(key);
    if (!existing) return false;

    this.signalsByTile.delete(key);
    this.signalById.delete(existing.id);
    const idx = this.signals.findIndex((s) => s.id === existing.id);
    if (idx >= 0) this.signals.splice(idx, 1);
    this.bumpTopology();
    return true;
  }

  // =========================================================================
  // Queries & Topology
  // =========================================================================

  public isElevatedSpanSupported(gx: number, gz: number): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const maxDistSq = CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES * CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES;
    for (let i = 0; i < this.supports.length; i++) {
      const s = this.supports[i];
      const dx = gx - s.gx;
      const dz = gz - s.gz;
      if (dx * dx + dz * dz <= maxDistSq + 1e-6) return true;
    }
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      const top = getRampElevatedTopGrid(r);
      const dx = gx - top.gx;
      const dz = gz - top.gz;
      if (dx * dx + dz * dz <= maxDistSq + 1e-6) return true;
    }
    return false;
  }

  public getSignalState(signalId: number): CapytorioRailSignalColor {
    this.ensureTopologyBuilt();
    const sig = this.signalById.get(signalId);
    if (!sig) return 'red';
    return sig.color;
  }

  public getBlockAt(gx: number, gz: number, elevated = false): number | null {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return null;
    this.ensureTopologyBuilt();
    const seg = this.getSegmentAt(gx, gz, elevated) ?? this.findSegmentNear(gx, gz, elevated, 1.5);
    if (seg) {
      const node = this.trackNodes.get(seg.id);
      return node ? node.blockId : (seg.blockId ?? null);
    }
    const rgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const rgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    const ramp =
      this.rampsByTile.get(tileKey2D(rgx, rgz)) ??
      this.rampsByTile.get(tileKey2D(snapRailGridCoord(gx), snapRailGridCoord(gz)));
    if (ramp) {
      const node = this.trackNodes.get(ramp.id);
      return node ? node.blockId : (ramp.blockId ?? null);
    }
    return null;
  }

  public getSegmentAt(gx: number, gz: number, elevated = false): CapytorioRailSegmentState | null {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return null;
    const isElev = Boolean(elevated);
    const rgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const rgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    const exact = this.segmentsByTile.get(tileKey(rgx, rgz, isElev));
    if (exact && exact.length > 0) return exact[0];
    const sgx = snapRailGridCoord(gx);
    const sgz = snapRailGridCoord(gz);
    if (sgx !== rgx || sgz !== rgz) {
      const snapped = this.segmentsByTile.get(tileKey(sgx, sgz, isElev));
      if (snapped && snapped.length > 0) return snapped[0];
    }
    return null;
  }

  public findSegmentNear(
    gx: number,
    gz: number,
    elevated: boolean,
    maxRadiusTiles = 2.5
  ): CapytorioRailSegmentState | null {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return null;
    const isElev = Boolean(elevated);
    const maxSq = maxRadiusTiles * maxRadiusTiles;
    let best: CapytorioRailSegmentState | null = null;
    let bestSq = maxSq;
    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      if (s.elevated !== isElev) continue;
      const dSq = distanceSqPointToRailPieceTiles(gx, gz, s.gx, s.gz, s.dir16, s.curveEndDir16);
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = s;
      }
    }
    return best;
  }

  public hasEquivalentSegment(
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    curveEndDir16?: number
  ): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const normDir = normalizeDir16(dir16);
    const normCurveEnd =
      curveEndDir16 !== undefined && shortestDir16Diff(normDir, curveEndDir16) === 1
        ? normalizeDir16(curveEndDir16)
        : undefined;
    const canon = getCanonicalRailSegmentKey(gx, gz, normDir, Boolean(elevated), normCurveEnd);
    return this.canonicalSegmentKeys.has(canon);
  }

  /**
   * Returns Factorio-style green build-arrow ports near the hovered tile so players can
   * click any rail endpoint to anchor continuous Factorio 2.1 curved rail planning.
   */
  public getBuildArrowsNear(
    gx: number,
    gz: number,
    preferredElevated: boolean,
    maxRadiusTiles = 7.5,
    includeConnected = false
  ): CapytorioRailBuildArrow[] {
    if (!Number.isFinite(gx) || !Number.isFinite(gz) || this.segments.length === 0) return [];
    this.ensureTopologyBuilt();
    const maxSq = maxRadiusTiles * maxRadiusTiles;
    const seen = new Set<string>();
    const results: Array<{ arrow: CapytorioRailBuildArrow; score: number }> = [];

    const pushCandidate = (
      segId: number,
      port: 0 | 1,
      pgx: number,
      pgz: number,
      dir16: number,
      elevated: boolean,
      isOpenEnd: boolean
    ) => {
      if (!includeConnected && !isOpenEnd) return;
      const dx = pgx - gx;
      const dz = pgz - gz;
      const dSq = dx * dx + dz * dz;
      if (dSq > maxSq) return;
      const key = `${pgx},${pgz},${dir16},${elevated ? 1 : 0}`;
      if (seen.has(key)) return;
      seen.add(key);
      // Prefer matching elevation layer and open rail ends
      const elevPenalty = elevated === preferredElevated ? 0 : 4;
      const openBonus = isOpenEnd ? 0 : 2.5;
      results.push({
        arrow: { gx: pgx, gz: pgz, dir16, elevated, segmentId: segId, port },
        score: dSq + elevPenalty + openBonus,
      });
    };

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const node = this.trackNodes.get(seg.id);
      if (!node) continue;
      // Fast reject by segment bounding distance
      const segDistSq = distanceSqPointToRailPieceTiles(
        gx,
        gz,
        seg.gx,
        seg.gz,
        seg.dir16,
        seg.curveEndDir16
      );
      if (segDistSq > (maxRadiusTiles + 5.5) * (maxRadiusTiles + 5.5)) continue;

      pushCandidate(
        seg.id,
        0,
        node.p0Gx,
        node.p0Gz,
        node.p0OutDir16,
        node.p0Elevated,
        node.revEdges.length === 0
      );
      pushCandidate(
        seg.id,
        1,
        node.p1Gx,
        node.p1Gz,
        node.p1OutDir16,
        node.p1Elevated,
        node.fwdEdges.length === 0
      );
    }

    results.sort((a, b) => a.score - b.score);
    const limit = Math.min(results.length, 12);
    const out: CapytorioRailBuildArrow[] = [];
    for (let i = 0; i < limit; i++) {
      out.push(results[i].arrow);
    }
    return out;
  }

  public findNearestBuildArrowPort(
    gx: number,
    gz: number,
    preferredElevated: boolean,
    maxRadiusTiles = 3.2
  ): CapytorioRailBuildArrow | null {
    const arrows = this.getBuildArrowsNear(gx, gz, preferredElevated, maxRadiusTiles, true);
    return arrows.length > 0 ? arrows[0] : null;
  }

  /**
   * Snaps a Rail Signal or Chain Signal onto the nearest valid right-hand attachment slot
   * along any nearby straight, diagonal, half-diagonal, or curved rail (ground or elevated).
   */
  public snapSignalPlacement(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean
  ): CapytorioRailSignalSnap | null {
    const out: CapytorioRailSignalSnap = {
      gx: 0,
      gz: 0,
      dir16: 0,
      elevated: false,
      yaw: 0,
      segmentId: 0,
      travelDir: 1,
    };
    return this.snapSignalPlacementInto(gx, gz, preferredDir16, elevated, out) ? out : null;
  }

  private snapSignalPlacementInto(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean,
    out: CapytorioRailSignalSnap
  ): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const isElev = Boolean(elevated);
    const prefDir = normalizeDir16(preferredDir16);
    let found = false;
    let bestScore = 10.5; // within ~3.2 tiles

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (seg.elevated !== isElev) continue;
      const segDistSq = distanceSqPointToRailPieceTiles(
        gx,
        gz,
        seg.gx,
        seg.gz,
        seg.dir16,
        seg.curveEndDir16
      );
      if (segDistSq > 16) continue;

      getRailPieceSignalSlots(seg.gx, seg.gz, seg.dir16, seg.curveEndDir16, SCRATCH_SIGNAL_SLOTS);
      for (let s = 0; s < SCRATCH_SIGNAL_SLOTS.length; s++) {
        const slot = SCRATCH_SIGNAL_SLOTS[s];
        const dx = slot.relGx - gx;
        const dz = slot.relGz - gz;
        const dSq = dx * dx + dz * dz;
        const headingPenalty = shortestDir16Diff(slot.dir16, prefDir) * 0.12;
        const score = dSq + headingPenalty;
        if (score < bestScore) {
          bestScore = score;
          found = true;
          out.gx = slot.relGx;
          out.gz = slot.relGz;
          out.dir16 = slot.dir16;
          out.elevated = isElev;
          out.yaw = slot.yaw;
          out.segmentId = seg.id;
          out.travelDir = slot.travelDir;
        }
      }
    }
    return found;
  }

  public getRailItemCostForKind(kind: CapytorioRailSegmentKind): number {
    return getRailPieceItemCost(kind);
  }

  public getTrainStopAt(gx: number, gz: number): CapytorioTrainStopState | null {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return null;
    const exact = this.stopsByTile.get(tileKey2D(Math.round(gx), Math.round(gz)));
    if (exact) return exact;
    return this.stopsByTile.get(tileKey2D(snapRailGridCoord(gx), snapRailGridCoord(gz))) ?? null;
  }

  public getSignalAt(gx: number, gz: number, elevated = false): CapytorioRailSignalState | null {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return null;
    return this.signalsByTile.get(tileKey(Math.round(gx), Math.round(gz), elevated)) ?? null;
  }

  public getAllSegments(): readonly CapytorioRailSegmentState[] {
    this.ensureTopologyBuilt();
    return this.segments;
  }

  public getAllRamps(): readonly CapytorioRailRampState[] {
    this.ensureTopologyBuilt();
    return this.ramps;
  }

  public getAllSupports(): readonly CapytorioRailSupportState[] {
    return this.supports;
  }

  public getAllTrainStops(): readonly CapytorioTrainStopState[] {
    return this.trainStops;
  }

  public getAllSignals(): readonly CapytorioRailSignalState[] {
    this.ensureTopologyBuilt();
    return this.signals;
  }

  public getAllTrains(): readonly CapytorioTrainState[] {
    return this.trains;
  }

  public getTrainGroups(): ReadonlyMap<string, CapytorioTrainSchedule> {
    return this.trainGroups;
  }

  // =========================================================================
  // Rolling Stock & Cargo / Fluid Interaction
  // =========================================================================

  public placeRollingStock(
    kind: CapytorioRollingStockKind,
    gx: number,
    gz: number,
    elevated = false,
    quality: CapytorioQualityId = 'normal'
  ): CapytorioTrainState | null {
    if (!isSafeRailGridCoord(gx, gz)) return null;
    this.ensureTopologyBuilt();
    const anchorSeg = this.findNearestSegmentForPlacement(gx, gz, elevated);
    if (!anchorSeg) return null;

    const node = this.trackNodes.get(anchorSeg.id);
    if (!node) return null;

    this.evaluateNodePose(node, 0.5, 1, SCRATCH_POSE);
    const isStraightDockable =
      !SCRATCH_POSE.elevated &&
      !node.isRamp &&
      node.segment?.kind === 'straight' &&
      geomIsCardinalDir16(node.segment.dir16);
    const car: CapytorioRollingStockCarState = {
      id: this.nextEntityId++,
      kind,
      quality: normalizeRailQuality(quality),
      dockableOnStraightRail: isStraightDockable,
      lx: SCRATCH_POSE.lx,
      ly: SCRATCH_POSE.ly,
      lz: SCRATCH_POSE.lz,
      yaw: SCRATCH_POSE.yaw,
      pitch: SCRATCH_POSE.pitch,
      elevated: SCRATCH_POSE.elevated,
    };

    if (kind === 'locomotive') {
      car.fuelInventory = {};
      car.activeFuelId = null;
      car.fuelEnergyRemainingMj = 0;
    } else if (kind === 'cargo_wagon') {
      car.cargoInventory = {};
      car.cargoSlotLimit = null;
      car.cargoSlotFilters = [];
    } else if (kind === 'fluid_wagon') {
      car.fluidId = null;
      car.fluidAmount = 0;
      car.fluidTemperatureC = 15;
    } else if (kind === 'artillery_wagon') {
      car.cargoInventory = {};
      car.cargoSlotLimit = 1;
      car.cargoSlotFilters = ['artillery_shell'];
    }

    // Attempt directional auto-coupling onto an existing adjacent train's head or tail on connected rails
    const couplingMatch = this.findCouplingCandidateTrain(
      anchorSeg.id,
      SCRATCH_POSE.lx,
      SCRATCH_POSE.lz
    );
    if (couplingMatch) {
      const target = couplingMatch.train;
      if (couplingMatch.end === 'head') {
        const oldHeadSegId = target.currentSegmentId;
        target.cars.unshift(car);
        target.currentSegmentId = anchorSeg.id;
        target.segmentT = 0.5;
        // Orient travelDir so walking backward from the new lead car reaches the previous head car
        const reachesOldHeadIfFwd = this.isNodeReachableDirected(anchorSeg.id, -1, oldHeadSegId, 32.0);
        const reachesOldHeadIfRev = this.isNodeReachableDirected(anchorSeg.id, 1, oldHeadSegId, 32.0);
        if (reachesOldHeadIfFwd && !reachesOldHeadIfRev) {
          target.travelDir = 1;
        } else if (reachesOldHeadIfRev && !reachesOldHeadIfFwd) {
          target.travelDir = -1;
        } else if (oldHeadSegId === anchorSeg.id) {
          // Keep existing direction on the same segment
        } else {
          // Pick travelDir whose backward vector points closest toward old head car
          const prevHead = target.cars[1];
          this.evaluateNodePose(node, 0.5, 1, SCRATCH_POSE_ALT);
          const toOldX = prevHead.lx - SCRATCH_POSE_ALT.lx;
          const toOldZ = prevHead.lz - SCRATCH_POSE_ALT.lz;
          const backFxIfFwd = Math.sin(SCRATCH_POSE_ALT.yaw);
          const backFzIfFwd = Math.cos(SCRATCH_POSE_ALT.yaw);
          target.travelDir = toOldX * backFxIfFwd + toOldZ * backFzIfFwd >= 0 ? 1 : -1;
        }
      } else {
        // Coupling onto the tail end
        if (target.cars.length === 1) {
          // For a single-car consist (e.g. lone locomotive/wagon), align travelDir so the new car sits behind it
          const headNode = this.trackNodes.get(target.currentSegmentId);
          if (headNode && anchorSeg.id !== target.currentSegmentId) {
            const behindCurrentDir = this.isNodeReachableDirected(
              target.currentSegmentId,
              target.travelDir === 1 ? -1 : 1,
              anchorSeg.id,
              32.0
            );
            const aheadCurrentDir = this.isNodeReachableDirected(
              target.currentSegmentId,
              target.travelDir,
              anchorSeg.id,
              32.0
            );
            if (!behindCurrentDir && aheadCurrentDir) {
              target.travelDir = target.travelDir === 1 ? -1 : 1;
            }
          }
        }
        target.cars.push(car);
      }
      target.speedMps = 0;
      target.manualThrottle = 0;
      this.syncTrainCarPoses(target);
      this.recomputeBlockOccupancyAndSignals(null);
      return target;
    }

    const trainId = this.nextEntityId++;
    const train: CapytorioTrainState = {
      id: trainId,
      name: `Train ${trainId}`,
      mode: 'manual',
      groupName: null,
      cars: [car],
      currentSegmentId: anchorSeg.id,
      segmentT: 0.5,
      travelDir: 1,
      speedMps: 0,
      manualThrottle: 0,
      schedule: { stops: [], interrupts: [] },
      currentStopIndex: 0,
      state: 'stopped',
      waitTimerSec: 0,
      inactivityTimerSec: 0,
      activeInterruptId: null,
      resolvedWildcardStation: null,
      parkedAtStopId: null,
    };
    this.trains.push(train);
    this.trainById.set(train.id, train);
    this.syncTrainCarPoses(train);
    this.recomputeBlockOccupancyAndSignals(null);
    if (hasSimLabObserver()) {
      notifySimLabAction(
        'place_rolling_stock',
        this,
        `Place ${kind.replace(/_/g, ' ')} at (${Math.round(gx)}, ${Math.round(gz)})`,
        Math.round(gx),
        Math.round(gz),
        { kind, elevated }
      );
    }
    return train;
  }

  public removeRollingStock(carId: number): boolean {
    for (let t = 0; t < this.trains.length; t++) {
      const train = this.trains[t];
      const cIdx = train.cars.findIndex((c) => c.id === carId);
      if (cIdx >= 0) {
        train.cars.splice(cIdx, 1);
        if (train.cars.length === 0) {
          this.trains.splice(t, 1);
          this.trainById.delete(train.id);
          this.trainRoutes.delete(train.id);
          this.removeBoopCooldown(train.id);
          this.carNodeIdsByTrain.delete(train.id);
          this.trainTailState.delete(train.id);
        } else {
          this.syncTrainCarPoses(train);
        }
        this.recomputeBlockOccupancyAndSignals(null);
        return true;
      }
    }
    return false;
  }

  public findParkedCargoWagonAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedWagonMatch
  ): CapytorioParkedWagonMatch | null {
    return (
      this.findParkedWagonByKindAt('cargo_wagon', gx, gz, out) ??
      this.findParkedWagonByKindAt('artillery_wagon', gx, gz, out)
    );
  }

  public findParkedFluidWagonAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedWagonMatch
  ): CapytorioParkedWagonMatch | null {
    return this.findParkedWagonByKindAt('fluid_wagon', gx, gz, out);
  }

  public findParkedLocomotiveAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedLocomotiveMatch
  ): CapytorioParkedLocomotiveMatch | null {
    const found = this.findParkedWagonByKindAt('locomotive', gx, gz, this.locoLookupScratch);
    if (!found) return null;
    if (out) {
      out.trainId = found.train.id;
      out.carId = found.car.id;
      return out;
    }
    return { trainId: found.train.id, carId: found.car.id };
  }

  public canLocomotiveAcceptFuel(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId
  ): boolean {
    if (!isCapytorioChemicalFuelItem(itemId)) return false;
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const car = findCarByIdAndKind(train, carId, 'locomotive');
    if (!car) return false;
    const stackSize = Math.max(1, getCapytorioItemStackSize(itemId));
    const maxCap = stackSize * 3; // 3 fuel slots
    const inv = car.fuelInventory;
    if (!inv) return maxCap > 0;
    let used = 0;
    for (const k in inv) {
      used += inv[k as CapytorioItemId] ?? 0;
    }
    return used < maxCap;
  }

  public insertFuelIntoLocomotive(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId,
    count: number
  ): number {
    if (!Number.isFinite(count) || count <= 0 || !isCapytorioChemicalFuelItem(itemId)) return 0;
    const train = this.trainById.get(trainId);
    if (!train) return 0;
    const car = findCarByIdAndKind(train, carId, 'locomotive');
    if (!car) return 0;
    if (!car.fuelInventory) car.fuelInventory = {};
    const stackSize = Math.max(1, getCapytorioItemStackSize(itemId));
    const maxCap = stackSize * 3; // 3 fuel slots
    let used = 0;
    for (const k in car.fuelInventory) {
      used += car.fuelInventory[k as CapytorioItemId] ?? 0;
    }
    const free = Math.max(0, maxCap - used);
    const toInsert = Math.min(Math.floor(count), free);
    if (toInsert <= 0) return 0;
    car.fuelInventory[itemId] = (car.fuelInventory[itemId] ?? 0) + toInsert;
    train.inactivityTimerSec = 0;
    return toInsert;
  }

  public findTrainAt(lx: number, lz: number, radiusMeters = 4.0): CapytorioTrainState | null {
    if (!Number.isFinite(lx) || !Number.isFinite(lz)) return null;
    const pad = Math.max(1.5, Number.isFinite(radiusMeters) ? radiusMeters : 4.0);
    let best: CapytorioTrainState | null = null;
    let bestDistSq = Infinity;
    const halfLen = CAPYTORIO_CAR_LENGTH_METERS * 0.5;
    for (let t = 0; t < this.trains.length; t++) {
      const train = this.trains[t];
      for (let c = 0; c < train.cars.length; c++) {
        const car = train.cars[c];
        const dx = lx - car.lx;
        const dz = lz - car.lz;
        const fx = -Math.sin(car.yaw);
        const fz = -Math.cos(car.yaw);
        const along = dx * fx + dz * fz;
        const clampedAlong = Math.max(-halfLen, Math.min(halfLen, along));
        const nearX = car.lx + fx * clampedAlong;
        const nearZ = car.lz + fz * clampedAlong;
        const ex = lx - nearX;
        const ez = lz - nearZ;
        const distSq = ex * ex + ez * ez;
        if (distSq <= pad * pad && distSq < bestDistSq) {
          bestDistSq = distSq;
          best = train;
        }
      }
    }
    return best;
  }

  public getTrainById(trainId: number): CapytorioTrainState | null {
    return this.trainById.get(trainId) ?? null;
  }

  public getTrainStopById(stopId: number): CapytorioTrainStopState | null {
    return this.stopById.get(stopId) ?? null;
  }

  public getTrainStopEffectiveLimit(stopId: number): number {
    const override = this.stopEffectiveLimit.get(stopId);
    if (override !== undefined) {
      return override < 0 ? 0 : override;
    }
    const stop = this.stopById.get(stopId);
    return stop ? Math.max(0, Math.floor(stop.trainLimit)) : 0;
  }

  private getInternalStopEffectiveLimit(stop: CapytorioTrainStopState): number {
    const override = this.stopEffectiveLimit.get(stop.id);
    if (override !== undefined) return override; // -1 = unlimited, 0 = blocked, >0 = cap
    return stop.trainLimit > 0 ? Math.floor(stop.trainLimit) : -1;
  }

  private isStopEffectivelyEnabled(stop: CapytorioTrainStopState): boolean {
    const override = this.stopEffectiveEnabled.get(stop.id);
    if (override !== undefined) return override;
    return stop.enabled !== false;
  }

  public getTrainStopEffectivePriority(stopId: number): number {
    const override = this.stopEffectivePriority.get(stopId);
    if (override !== undefined) return override;
    const stop = this.stopById.get(stopId);
    return clampStopPriority(stop?.priority);
  }

  public getTrainStopAssignedCount(stopId: number): number {
    return this.countTrainsAssignedToStop(stopId, -1);
  }

  public getTrainStopStoppedTrainId(stopId: number): number | null {
    for (let i = 0; i < this.trains.length; i++) {
      const tr = this.trains[i];
      if (tr.parkedAtStopId === stopId && Math.abs(tr.speedMps) <= 0.15) {
        return tr.id;
      }
    }
    return null;
  }

  public setTrainStopConfig(
    stopId: number,
    patch: {
      name?: string;
      trainLimit?: number;
      priority?: number;
      enabled?: boolean;
      colorHex?: number;
      circuitBehavior?: EntityCircuitBehavior;
    }
  ): boolean {
    const stop = this.stopById.get(stopId);
    if (!stop) return false;
    if (typeof patch.name === 'string') {
      const trimmed = patch.name.trim();
      if (trimmed.length > 0) {
        stop.name = trimmed;
      }
    }
    if (typeof patch.trainLimit === 'number' && Number.isFinite(patch.trainLimit)) {
      stop.trainLimit = Math.max(0, Math.floor(patch.trainLimit));
    }
    if (typeof patch.priority === 'number' && Number.isFinite(patch.priority)) {
      stop.priority = clampStopPriority(patch.priority);
    }
    if (typeof patch.enabled === 'boolean') {
      stop.enabled = patch.enabled;
      if (!patch.enabled) {
        this.clearRoutesTargetingStop(stop.id);
      }
    }
    if (typeof patch.colorHex === 'number' && Number.isFinite(patch.colorHex)) {
      stop.colorHex = Math.floor(patch.colorHex) & 0xffffff;
    }
    if (patch.circuitBehavior !== undefined) {
      stop.circuitBehavior = cloneCircuitBehavior(patch.circuitBehavior);
    }
    return true;
  }

  private clearRoutesTargetingStop(stopId: number): void {
    for (let i = 0; i < this.trains.length; i++) {
      const tr = this.trains[i];
      const route = this.trainRoutes.get(tr.id);
      if (route && route.targetStopId === stopId) {
        this.trainRoutes.delete(tr.id);
      }
    }
  }

  public getCargoWagonMaxSlots(car: Pick<CapytorioRollingStockCarState, 'kind' | 'quality'>): number {
    if (car.kind === 'artillery_wagon') return 1;
    return getQualityCargoWagonSlots(car.quality);
  }

  public getFluidWagonCapacity(car: Pick<CapytorioRollingStockCarState, 'kind' | 'quality'>): number {
    return getQualityFluidWagonCapacity(car.quality);
  }

  public getArtilleryWagonRangeMultiplier(quality?: CapytorioQualityId): number {
    return getRailQualityArtilleryRangeMultiplier(quality);
  }

  public setCargoWagonSlotLimit(trainId: number, carId: number, limit: number | null): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const car = findCarByIdAndKind(train, carId, 'cargo_wagon');
    if (!car) return false;
    const maxSlots = this.getCargoWagonMaxSlots(car);
    if (limit === null || !Number.isFinite(limit) || limit >= maxSlots) {
      car.cargoSlotLimit = null;
    } else {
      car.cargoSlotLimit = Math.max(0, Math.floor(limit));
    }
    return true;
  }

  public setCargoWagonSlotFilter(
    trainId: number,
    carId: number,
    slotIdx: number,
    itemId: CapytorioItemId | null
  ): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const car = findCarByIdAndKind(train, carId, 'cargo_wagon');
    if (!car) return false;
    const maxSlots = this.getCargoWagonMaxSlots(car);
    if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= maxSlots) {
      return false;
    }
    if (!car.cargoSlotFilters) car.cargoSlotFilters = [];
    while (car.cargoSlotFilters.length <= slotIdx) {
      car.cargoSlotFilters.push(null);
    }
    car.cargoSlotFilters[slotIdx] = itemId;
    return true;
  }

  public getAllTrainGroupNames(): string[] {
    const out: string[] = [];
    this.trainGroups.forEach((_sched, name) => {
      out.push(name);
    });
    out.sort();
    return out;
  }

  public addTemporaryRailStop(
    trainId: number,
    gx: number,
    gz: number,
    waitSeconds = 5
  ): boolean {
    const train = this.trainById.get(trainId);
    if (!train || !isSafeRailGridCoord(gx, gz)) return false;
    this.ensureTopologyBuilt();

    const targetSeg =
      this.findSegmentNear(gx, gz, false, 6.0) ??
      this.findSegmentNear(gx, gz, true, 6.0);
    if (!targetSeg) return false;

    const safeWait = Number.isFinite(waitSeconds) ? Math.max(0, waitSeconds) : 5;
    const tempStop: CapytorioTrainScheduleStop = {
      stationName: `Temp (${targetSeg.gx}, ${targetSeg.gz})`,
      waitConditions: [{ type: 'time_passed', seconds: safeWait }],
      temporary: true,
      targetRailSegmentId: targetSeg.id,
      targetGx: targetSeg.gx,
      targetGz: targetSeg.gz,
    };

    const route = this.computeAStarRouteForScheduleStop(train, tempStop);
    if (!route) return false;

    const insertIdx = Math.max(0, Math.min(train.currentStopIndex, train.schedule.stops.length));
    const currentStop = train.schedule.stops[train.currentStopIndex];
    if (currentStop && currentStop.temporary === true && currentStop.targetRailSegmentId !== undefined) {
      train.schedule.stops[train.currentStopIndex] = tempStop;
    } else {
      train.schedule.stops.splice(insertIdx, 0, tempStop);
      train.currentStopIndex = insertIdx;
    }
    train.mode = 'automatic';
    train.parkedAtStopId = null;
    train.waitTimerSec = 0;
    train.inactivityTimerSec = 0;
    train.state = 'moving';
    this.trainRoutes.set(train.id, route);
    if (route.steps.length > 0 && Math.abs(train.speedMps) < 0.1) {
      train.travelDir = route.steps[0].travelDir;
    }
    return true;
  }

  /**
   * Computes up to 5 consecutive 7-tile rolling-stock alignment rectangles extending backward
   * along the track from a hovered train stop, signal, or rolling stock cursor (zero-allocation).
   */
  public computeWagonAlignmentGuides(
    toolKind: string,
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    outGuides: CapytorioRailWagonGuide[]
  ): number {
    outGuides.length = 0;
    if (!isSafeRailGridCoord(gx, gz)) return 0;
    this.ensureTopologyBuilt();

    let anchorNode: TrackNodeRecord | null = null;
    let cursorDir: 1 | -1 = 1;
    let cursorT = 0.5;

    if (toolKind === 'train_stop') {
      const tempStop = this.tempStopScratch;
      tempStop.gx = Math.round(gx);
      tempStop.gz = Math.round(gz);
      tempStop.dir16 = normalizeDir16(dir16);
      if (this.findNodeForTrainStopInto(tempStop, this.nodeMatchScratch) && this.nodeMatchScratch.node) {
        anchorNode = this.nodeMatchScratch.node;
        cursorDir = this.nodeMatchScratch.travelDir;
        cursorT = 0.5;
      } else {
        const seg = this.findSegmentNear(gx, gz, false, 4.5);
        if (seg) {
          anchorNode = this.trackNodes.get(seg.id) ?? null;
          if (anchorNode) {
            cursorDir = shortestDir16Diff(anchorNode.p0InDir16, normalizeDir16(dir16)) <= 4 ? 1 : -1;
            cursorT = 0.5;
          }
        }
      }
    } else if (toolKind === 'rail_signal' || toolKind === 'rail_chain_signal') {
      if (this.snapSignalPlacementInto(gx, gz, dir16, elevated, this.signalSnapScratch)) {
        anchorNode = this.trackNodes.get(this.signalSnapScratch.segmentId) ?? null;
        cursorDir = this.signalSnapScratch.travelDir;
        cursorT = cursorDir === 1 ? 0.0 : 1.0;
      } else {
        const seg = this.findSegmentNear(gx, gz, elevated, 4.5);
        if (seg) {
          anchorNode = this.trackNodes.get(seg.id) ?? null;
          if (anchorNode) {
            cursorDir = shortestDir16Diff(anchorNode.p0InDir16, normalizeDir16(dir16)) <= 4 ? 1 : -1;
            cursorT = cursorDir === 1 ? 0.0 : 1.0;
          }
        }
      }
    } else {
      const seg = this.findNearestSegmentForPlacement(gx, gz, elevated);
      if (seg) {
        anchorNode = this.trackNodes.get(seg.id) ?? null;
        if (anchorNode) {
          cursorDir = shortestDir16Diff(anchorNode.p0InDir16, normalizeDir16(dir16)) <= 4 ? 1 : -1;
          cursorT = 0.5;
        }
      }
    }

    if (!anchorNode) {
      outGuides.length = 0;
      return 0;
    }

    const maxGuides = 5;
    let written = 0;
    let cursorNode: TrackNodeRecord | undefined = anchorNode;
    // For signals, start the first 7-tile slot immediately behind the signal boundary;
    // for stops and rolling stock, slot 0 starts right at the hovered position.
    const initialBackOffset =
      toolKind === 'rail_signal' || toolKind === 'rail_chain_signal'
        ? CAPYTORIO_CAR_SPACING_METERS * 0.5
        : 0;

    for (let g = 0; g < maxGuides; g++) {
      let backDist = g === 0 ? initialBackOffset : CAPYTORIO_CAR_SPACING_METERS;
      let hopGuard = 0;
      let extrapolated = false;

      while (backDist > 1e-4 && cursorNode && hopGuard < 24) {
        hopGuard++;
        const distToBack =
          cursorDir === 1
            ? cursorT * cursorNode.lengthMeters
            : (1 - cursorT) * cursorNode.lengthMeters;

        if (backDist <= distToBack) {
          const dtParam = backDist / Math.max(0.01, cursorNode.lengthMeters);
          cursorT = cursorDir === 1 ? cursorT - dtParam : cursorT + dtParam;
          backDist = 0;
          break;
        }
        backDist -= distToBack;
        const backEdges = cursorDir === 1 ? cursorNode.revEdges : cursorNode.fwdEdges;
        if (backEdges.length === 0) {
          this.evaluateNodePose(cursorNode, cursorDir === 1 ? 0 : 1, cursorDir, SCRATCH_POSE);
          const backFx = Math.sin(SCRATCH_POSE.yaw);
          const backFz = Math.cos(SCRATCH_POSE.yaw);
          const slot = this.wagonGuidePool[written];
          slot.lx = SCRATCH_POSE.lx + backFx * backDist;
          slot.ly = SCRATCH_POSE.ly;
          slot.lz = SCRATCH_POSE.lz + backFz * backDist;
          slot.yaw = SCRATCH_POSE.yaw;
          slot.valid = false;
          outGuides[written++] = slot;
          extrapolated = true;
          break;
        }
        const prevEdge = backEdges[0];
        cursorNode = this.trackNodes.get(prevEdge.toNodeId);
        cursorDir = prevEdge.toTravelDir === 1 ? -1 : 1;
        cursorT = cursorDir === 1 ? 1 : 0;
      }

      if (extrapolated) break;
      if (!cursorNode) break;

      this.evaluateNodePose(cursorNode, cursorT, cursorDir, SCRATCH_POSE);
      const isDockableStraight =
        !SCRATCH_POSE.elevated &&
        !cursorNode.isRamp &&
        cursorNode.segment?.kind === 'straight' &&
        geomIsCardinalDir16(cursorNode.segment.dir16);
      const slot = this.wagonGuidePool[written];
      slot.lx = SCRATCH_POSE.lx;
      slot.ly = SCRATCH_POSE.ly;
      slot.lz = SCRATCH_POSE.lz;
      slot.yaw = SCRATCH_POSE.yaw;
      slot.valid = isDockableStraight;
      outGuides[written++] = slot;
    }

    outGuides.length = written;
    return written;
  }

  public markRollingStockUpgradeInBox(
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    mappings: ReadonlyArray<{
      fromVariant: CapytorioItemId;
      fromQuality?: CapytorioQualityId | null;
      toVariant: CapytorioItemId;
      toQuality?: CapytorioQualityId | null;
    }>
  ): number {
    if (mappings.length === 0) return 0;
    const x0 = Math.min(minGx, maxGx) - 1.5;
    const x1 = Math.max(minGx, maxGx) + 1.5;
    const z0 = Math.min(minGz, maxGz) - 1.5;
    const z1 = Math.max(minGz, maxGz) + 1.5;

    let marked = 0;
    for (let t = 0; t < this.trains.length; t++) {
      const tr = this.trains[t];
      for (let c = 0; c < tr.cars.length; c++) {
        const car = tr.cars[c];
        const carGx = car.lx / CAPYTORIO_TILE_SIZE;
        const carGz = car.lz / CAPYTORIO_TILE_SIZE;
        if (carGx < x0 || carGx > x1 || carGz < z0 || carGz > z1) continue;

        const curQuality = normalizeRailQuality(car.quality);
        for (let m = 0; m < mappings.length; m++) {
          const rule = mappings[m];
          if (rule.fromVariant !== car.kind) continue;
          if (rule.toVariant !== car.kind) continue;
          if (rule.fromQuality && normalizeRailQuality(rule.fromQuality) !== curQuality) continue;
          const targetQuality = normalizeRailQuality(rule.toQuality ?? curQuality);
          if (targetQuality === curQuality) continue;
          if (car.markedUpgradeQuality !== targetQuality) {
            car.markedUpgradeQuality = targetQuality;
            marked++;
          }
          break;
        }
      }
      this.syncTrainUpgradeHoldFlag(tr);
    }
    return marked;
  }

  public cancelRollingStockUpgrade(trainId: number, carId?: number): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    let changed = false;
    for (let c = 0; c < train.cars.length; c++) {
      const car = train.cars[c];
      if (carId !== undefined && car.id !== carId) continue;
      if (car.markedUpgradeQuality) {
        car.markedUpgradeQuality = null;
        changed = true;
      }
    }
    this.syncTrainUpgradeHoldFlag(train);
    return changed;
  }

  public upgradeRollingStockCarInPlace(
    trainId: number,
    carId: number,
    targetQuality: CapytorioQualityId
  ): { kind: CapytorioRollingStockKind; oldQuality: CapytorioQualityId } | null {
    const train = this.trainById.get(trainId);
    if (!train) return null;
    let car: CapytorioRollingStockCarState | null = null;
    for (let c = 0; c < train.cars.length; c++) {
      if (train.cars[c].id === carId) {
        car = train.cars[c];
        break;
      }
    }
    if (!car) return null;

    const oldQuality = normalizeRailQuality(car.quality);
    const nextQuality = normalizeRailQuality(targetQuality);
    car.quality = nextQuality;
    car.markedUpgradeQuality = null;
    this.syncTrainUpgradeHoldFlag(train);
    return { kind: car.kind, oldQuality };
  }

  private hasPendingCarUpgrades(train: CapytorioTrainState): boolean {
    for (let c = 0; c < train.cars.length; c++) {
      const car = train.cars[c];
      if (car.markedUpgradeQuality && car.markedUpgradeQuality !== normalizeRailQuality(car.quality)) {
        return true;
      }
    }
    return false;
  }

  private syncTrainUpgradeHoldFlag(train: CapytorioTrainState): void {
    const isStoppedAtStation =
      train.parkedAtStopId != null &&
      train.parkedAtStopId > 0 &&
      Math.abs(train.speedMps) <= 0.15;
    train.holdForBotUpgrade = isStoppedAtStation && this.hasPendingCarUpgrades(train);
  }

  public setTrainManualThrottle(trainId: number, throttle: number): boolean {
    const train = this.trainById.get(trainId);
    if (!train || !Number.isFinite(throttle)) return false;
    train.manualThrottle = Math.max(-1, Math.min(1, throttle));
    return true;
  }

  public setTrainManualSteerBias(trainId: number, bias: -1 | 0 | 1): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    train.manualSteerBias = bias < 0 ? -1 : bias > 0 ? 1 : 0;
    return true;
  }

  public canBoardTrain(
    trainId: number,
    heroLx: number,
    heroLz: number,
    maxRadiusMeters = 12.0
  ): boolean {
    if (!Number.isFinite(heroLx) || !Number.isFinite(heroLz)) return false;
    const train = this.trainById.get(trainId);
    if (!train || train.cars.length === 0) return false;
    let hasLoco = false;
    for (let i = 0; i < train.cars.length; i++) {
      if (train.cars[i].kind === 'locomotive') {
        hasLoco = true;
        break;
      }
    }
    if (!hasLoco) return false;
    const pad = Math.max(2.0, maxRadiusMeters);
    const padSq = pad * pad;
    const halfLen = CAPYTORIO_CAR_LENGTH_METERS * 0.5;
    for (let c = 0; c < train.cars.length; c++) {
      const car = train.cars[c];
      const dx = heroLx - car.lx;
      const dz = heroLz - car.lz;
      const fx = -Math.sin(car.yaw);
      const fz = -Math.cos(car.yaw);
      const along = Math.max(-halfLen, Math.min(halfLen, dx * fx + dz * fz));
      const ex = dx - fx * along;
      const ez = dz - fz * along;
      if (ex * ex + ez * ez <= padSq) {
        return true;
      }
    }
    return false;
  }

  public findNearestBoardableTrain(
    heroLx: number,
    heroLz: number,
    maxRadiusMeters = 12.0
  ): CapytorioTrainState | null {
    if (!Number.isFinite(heroLx) || !Number.isFinite(heroLz)) return null;
    const pad = Math.max(2.0, maxRadiusMeters);
    const padSq = pad * pad;
    const halfLen = CAPYTORIO_CAR_LENGTH_METERS * 0.5;
    let best: CapytorioTrainState | null = null;
    let bestDistSq = Infinity;
    for (let t = 0; t < this.trains.length; t++) {
      const train = this.trains[t];
      let hasLoco = false;
      for (let i = 0; i < train.cars.length; i++) {
        if (train.cars[i].kind === 'locomotive') {
          hasLoco = true;
          break;
        }
      }
      if (!hasLoco) continue;
      for (let c = 0; c < train.cars.length; c++) {
        const car = train.cars[c];
        const dx = heroLx - car.lx;
        const dz = heroLz - car.lz;
        const fx = -Math.sin(car.yaw);
        const fz = -Math.cos(car.yaw);
        const along = Math.max(-halfLen, Math.min(halfLen, dx * fx + dz * fz));
        const ex = dx - fx * along;
        const ez = dz - fz * along;
        const distSq = ex * ex + ez * ez;
        if (distSq <= padSq && distSq < bestDistSq) {
          bestDistSq = distSq;
          best = train;
        }
      }
    }
    return best;
  }

  public getUpcomingManualJunction(
    trainId: number,
    out?: CapytorioTrainJunctionPreview
  ): CapytorioTrainJunctionPreview | null {
    const train = this.trainById.get(trainId);
    if (!train || train.cars.length === 0) return null;
    this.ensureTopologyBuilt();
    const movingReverse = train.speedMps < -0.1 || (train.manualThrottle ?? 0) < -0.05;
    const bias: -1 | 0 | 1 = train.manualSteerBias ?? 0;

    let cursorNode = this.trackNodes.get(train.currentSegmentId);
    if (!cursorNode) return null;
    let cursorDir: 1 | -1 = movingReverse
      ? (train.travelDir === 1 ? -1 : 1)
      : train.travelDir;
    let remainingLookahead = 52.0;
    let firstHop = true;
    let hops = 0;

    while (cursorNode && remainingLookahead > 0 && hops < 24) {
      hops++;
      const distInNode = firstHop
        ? (cursorDir === 1 ? (1 - train.segmentT) : train.segmentT) * cursorNode.lengthMeters
        : cursorNode.lengthMeters;
      firstHop = false;
      remainingLookahead -= distInNode;
      if (remainingLookahead < -4.0) break;

      const edges = cursorDir === 1 ? cursorNode.fwdEdges : cursorNode.revEdges;
      if (edges.length === 0) break;
      if (edges.length > 1) {
        const chosen = this.pickManualJunctionEdge(cursorNode, cursorDir, edges, bias);
        if (!chosen) break;
        const nextNode = this.trackNodes.get(chosen.toNodeId);
        if (!nextNode) break;
        const sampleT = chosen.toTravelDir === 1 ? 0.35 : 0.65;
        this.evaluateNodePose(nextNode, sampleT, chosen.toTravelDir, SCRATCH_POSE);
        const res = out ?? {
          lx: 0,
          ly: 0,
          lz: 0,
          yaw: 0,
          branchBias: bias,
          optionCount: edges.length,
        };
        res.lx = SCRATCH_POSE.lx;
        res.ly = SCRATCH_POSE.ly;
        res.lz = SCRATCH_POSE.lz;
        res.yaw = SCRATCH_POSE.yaw;
        res.branchBias = bias;
        res.optionCount = edges.length;
        return res;
      }
      const nextEdge = edges[0];
      cursorNode = this.trackNodes.get(nextEdge.toNodeId);
      cursorDir = nextEdge.toTravelDir;
    }
    return null;
  }

  public findManualCouplingCandidate(
    trainId: number,
    maxDistanceMeters = 26.0
  ): CapytorioTrainCouplingCandidate | null {
    const train = this.trainById.get(trainId);
    if (!train || train.cars.length === 0) return null;
    this.ensureTopologyBuilt();
    const maxDistSq = maxDistanceMeters * maxDistanceMeters;
    const maxTrackDist = maxDistanceMeters + 10.0;
    const headCar = train.cars[0];
    const tailCar = train.cars[train.cars.length - 1];
    const tailState = this.trainTailState.get(train.id);
    const tailNodeId = tailState ? tailState.nodeId : train.currentSegmentId;
    const tailBackDir: 1 | -1 = (tailState ? tailState.travelDir : train.travelDir) === 1 ? -1 : 1;

    let best: CapytorioTrainCouplingCandidate | null = null;
    for (let i = 0; i < this.trains.length; i++) {
      const other = this.trains[i];
      if (other.id === train.id || other.cars.length === 0) continue;
      const otherHead = other.cars[0];
      const otherTail = other.cars[other.cars.length - 1];
      const otherTailState = this.trainTailState.get(other.id);
      const otherTailNodeId = otherTailState ? otherTailState.nodeId : other.currentSegmentId;

      // Check coupling at train's tail
      const dTailToOtherHeadSq =
        (tailCar.lx - otherHead.lx) ** 2 + (tailCar.lz - otherHead.lz) ** 2;
      const dTailToOtherTailSq =
        (tailCar.lx - otherTail.lx) ** 2 + (tailCar.lz - otherTail.lz) ** 2;
      const minTailSq = Math.min(dTailToOtherHeadSq, dTailToOtherTailSq);
      if (minTailSq <= maxDistSq) {
        const targetNodeId =
          dTailToOtherHeadSq <= dTailToOtherTailSq ? other.currentSegmentId : otherTailNodeId;
        if (
          this.isNodeReachableDirected(tailNodeId, tailBackDir, targetNodeId, maxTrackDist) ||
          this.isNodeReachableDirected(
            tailNodeId,
            tailBackDir === 1 ? -1 : 1,
            targetNodeId,
            maxTrackDist
          )
        ) {
          const dist = Math.sqrt(minTailSq);
          if (!best || dist < best.distanceMeters) {
            best = { targetTrainId: other.id, end: 'tail', distanceMeters: dist };
          }
        }
      }

      // Check coupling at train's head
      const dHeadToOtherHeadSq =
        (headCar.lx - otherHead.lx) ** 2 + (headCar.lz - otherHead.lz) ** 2;
      const dHeadToOtherTailSq =
        (headCar.lx - otherTail.lx) ** 2 + (headCar.lz - otherTail.lz) ** 2;
      const minHeadSq = Math.min(dHeadToOtherHeadSq, dHeadToOtherTailSq);
      if (minHeadSq <= maxDistSq) {
        const targetNodeId =
          dHeadToOtherTailSq <= dHeadToOtherHeadSq ? otherTailNodeId : other.currentSegmentId;
        if (
          this.isNodeReachableDirected(
            train.currentSegmentId,
            train.travelDir,
            targetNodeId,
            maxTrackDist
          ) ||
          this.isNodeReachableDirected(
            train.currentSegmentId,
            train.travelDir === 1 ? -1 : 1,
            targetNodeId,
            maxTrackDist
          )
        ) {
          const dist = Math.sqrt(minHeadSq);
          if (!best || dist < best.distanceMeters) {
            best = { targetTrainId: other.id, end: 'head', distanceMeters: dist };
          }
        }
      }
    }
    return best;
  }

  public coupleTrain(
    trainId: number,
    targetTrainId?: number
  ): { coupled: boolean; mergedTrainId: number; carCount: number; message: string } {
    const train = this.trainById.get(trainId);
    if (!train || train.cars.length === 0) {
      return { coupled: false, mergedTrainId: trainId, carCount: 0, message: 'Train not found' };
    }
    this.ensureTopologyBuilt();
    const candidate = this.findManualCouplingCandidate(trainId, 28.0);
    let other: CapytorioTrainState | null = null;
    let coupleEnd: 'head' | 'tail' = 'tail';
    if (targetTrainId !== undefined) {
      other = this.trainById.get(targetTrainId) ?? null;
      if (!other || other.id === train.id || other.cars.length === 0) {
        return {
          coupled: false,
          mergedTrainId: train.id,
          carCount: train.cars.length,
          message: 'No adjacent wagon or train in coupling reach',
        };
      }
      if (candidate && candidate.targetTrainId === other.id) {
        coupleEnd = candidate.end;
      } else {
        const headCar = train.cars[0];
        const tailCar = train.cars[train.cars.length - 1];
        const oHead = other.cars[0];
        const oTail = other.cars[other.cars.length - 1];
        const tailState = this.trainTailState.get(train.id);
        const tailNodeId = tailState ? tailState.nodeId : train.currentSegmentId;
        const otherTailState = this.trainTailState.get(other.id);
        const otherTailNodeId = otherTailState ? otherTailState.nodeId : other.currentSegmentId;
        const dHeadToOHead = (headCar.lx - oHead.lx) ** 2 + (headCar.lz - oHead.lz) ** 2;
        const dHeadToOTail = (headCar.lx - oTail.lx) ** 2 + (headCar.lz - oTail.lz) ** 2;
        const dTailToOHead = (tailCar.lx - oHead.lx) ** 2 + (tailCar.lz - oHead.lz) ** 2;
        const dTailToOTail = (tailCar.lx - oTail.lx) ** 2 + (tailCar.lz - oTail.lz) ** 2;
        const dHead = Math.min(dHeadToOHead, dHeadToOTail);
        const dTail = Math.min(dTailToOHead, dTailToOTail);
        const targetEnd: 'head' | 'tail' = dHead < dTail ? 'head' : 'tail';
        const fromNodeId = targetEnd === 'head' ? train.currentSegmentId : tailNodeId;
        const toNodeId =
          targetEnd === 'head'
            ? dHeadToOTail <= dHeadToOHead
              ? otherTailNodeId
              : other.currentSegmentId
            : dTailToOHead <= dTailToOTail
              ? other.currentSegmentId
              : otherTailNodeId;
        const maxTrackDist = 28.0 + 10.0;
        const reachable =
          this.isNodeReachableDirected(fromNodeId, 1, toNodeId, maxTrackDist) ||
          this.isNodeReachableDirected(fromNodeId, -1, toNodeId, maxTrackDist);
        if (Math.min(dHead, dTail) > 28.0 * 28.0 || !reachable) {
          return {
            coupled: false,
            mergedTrainId: train.id,
            carCount: train.cars.length,
            message: 'Move closer on connected rails to couple',
          };
        }
        coupleEnd = targetEnd;
      }
    } else if (candidate) {
      other = this.trainById.get(candidate.targetTrainId) ?? null;
      coupleEnd = candidate.end;
    }

    if (!other || other.cars.length === 0) {
      return {
        coupled: false,
        mergedTrainId: train.id,
        carCount: train.cars.length,
        message: 'No wagon or train within coupling distance on connected rails',
      };
    }

    const otherHead = other.cars[0];
    const otherTail = other.cars[other.cars.length - 1];
    if (coupleEnd === 'tail') {
      const tailCar = train.cars[train.cars.length - 1];
      const dToOtherHeadSq = (tailCar.lx - otherHead.lx) ** 2 + (tailCar.lz - otherHead.lz) ** 2;
      const dToOtherTailSq = (tailCar.lx - otherTail.lx) ** 2 + (tailCar.lz - otherTail.lz) ** 2;
      if (dToOtherTailSq < dToOtherHeadSq && other.cars.length > 1) {
        const reversedCars = other.cars.slice().reverse();
        for (let i = 0; i < reversedCars.length; i++) {
          reversedCars[i].reversed = !reversedCars[i].reversed;
        }
        train.cars.push(...reversedCars);
      } else {
        train.cars.push(...other.cars);
      }
    } else {
      // Coupling at head: prepend other's cars and move lead track reference to the new front car
      const headCar = train.cars[0];
      const dToOtherHeadSq = (headCar.lx - otherHead.lx) ** 2 + (headCar.lz - otherHead.lz) ** 2;
      const dToOtherTailSq = (headCar.lx - otherTail.lx) ** 2 + (headCar.lz - otherTail.lz) ** 2;
      if (dToOtherHeadSq < dToOtherTailSq && other.cars.length > 1) {
        // other's tail becomes the new lead car!
        const tailPose = this.getCarTrackPose(other, other.cars.length - 1);
        const reversedCars = other.cars.slice().reverse();
        for (let i = 0; i < reversedCars.length; i++) {
          reversedCars[i].reversed = !reversedCars[i].reversed;
        }
        train.cars.unshift(...reversedCars);
        if (tailPose) {
          train.currentSegmentId = tailPose.nodeId;
          train.segmentT = tailPose.t;
          train.travelDir = tailPose.travelDir === 1 ? -1 : 1;
        }
      } else {
        // other's head becomes the new lead car!
        const oldHeadSeg = train.currentSegmentId;
        const oldHeadT = train.segmentT;
        train.cars.unshift(...other.cars);
        train.currentSegmentId = other.currentSegmentId;
        train.segmentT = other.segmentT;
        if (other.currentSegmentId === oldHeadSeg) {
          if (Math.abs(other.segmentT - oldHeadT) > 1e-4) {
            // New lead car must face away from oldHeadT so trailing cars walk back toward oldHeadT
            train.travelDir = other.segmentT > oldHeadT ? 1 : -1;
          } else {
            train.travelDir = other.travelDir;
          }
        } else {
          const reachesOldIfFwd = this.isNodeReachableDirected(other.currentSegmentId, -1, oldHeadSeg, 48.0);
          const reachesOldIfRev = this.isNodeReachableDirected(other.currentSegmentId, 1, oldHeadSeg, 48.0);
          if (reachesOldIfFwd && !reachesOldIfRev) {
            train.travelDir = 1;
          } else if (reachesOldIfRev && !reachesOldIfFwd) {
            train.travelDir = -1;
          } else {
            train.travelDir = other.travelDir;
          }
        }
      }
    }

    // Remove absorbed train cleanly
    const otherIdx = this.trains.indexOf(other);
    if (otherIdx >= 0) this.trains.splice(otherIdx, 1);
    this.trainById.delete(other.id);
    this.trainRoutes.delete(other.id);
    this.removeBoopCooldown(other.id);
    this.carNodeIdsByTrain.delete(other.id);
    this.trainTailState.delete(other.id);

    train.speedMps = 0;
    train.manualThrottle = 0;
    this.trainRoutes.delete(train.id);
    this.syncTrainCarPoses(train);
    this.recomputeBlockOccupancyAndSignals(null);

    return {
      coupled: true,
      mergedTrainId: train.id,
      carCount: train.cars.length,
      message: `Coupled rolling stock — ${train.cars.length} cars in consist`,
    };
  }

  public decoupleTrain(
    trainId: number,
    splitAfterCarIndex?: number
  ): { decoupled: boolean; frontTrainId: number; rearTrainId: number | null; message: string } {
    const train = this.trainById.get(trainId);
    if (!train || train.cars.length < 2) {
      return {
        decoupled: false,
        frontTrainId: trainId,
        rearTrainId: null,
        message: 'Need at least 2 coupled cars to decouple',
      };
    }
    this.ensureTopologyBuilt();
    this.syncTrainCarPoses(train);

    const splitIdx =
      splitAfterCarIndex !== undefined && Number.isInteger(splitAfterCarIndex)
        ? Math.max(0, Math.min(train.cars.length - 2, splitAfterCarIndex))
        : train.cars.length - 2;
    const rearLeadIndex = splitIdx + 1;
    const rearPose = this.getCarTrackPose(train, rearLeadIndex);

    const rearCars = train.cars.splice(rearLeadIndex);
    const rearTrainId = this.nextEntityId++;
    const rearTrain: CapytorioTrainState = {
      id: rearTrainId,
      name: `Train ${rearTrainId}`,
      mode: 'manual',
      groupName: null,
      cars: rearCars,
      currentSegmentId: rearPose ? rearPose.nodeId : train.currentSegmentId,
      segmentT: rearPose ? rearPose.t : train.segmentT,
      travelDir: rearPose ? rearPose.travelDir : train.travelDir,
      speedMps: 0,
      manualThrottle: 0,
      manualSteerBias: 0,
      schedule: { stops: [], interrupts: [] },
      currentStopIndex: 0,
      state: 'stopped',
      waitTimerSec: 0,
      inactivityTimerSec: 0,
      activeInterruptId: null,
      resolvedWildcardStation: null,
      parkedAtStopId: null,
    };

    this.trains.push(rearTrain);
    this.trainById.set(rearTrain.id, rearTrain);
    train.speedMps = 0;
    train.manualThrottle = 0;
    this.trainRoutes.delete(train.id);

    this.syncTrainCarPoses(train);
    this.syncTrainCarPoses(rearTrain);
    this.recomputeBlockOccupancyAndSignals(null);

    return {
      decoupled: true,
      frontTrainId: train.id,
      rearTrainId: rearTrain.id,
      message: `Decoupled ${rearCars.length} car${rearCars.length === 1 ? '' : 's'} (${train.cars.length} remaining)`,
    };
  }

  private getCarTrackPose(
    train: CapytorioTrainState,
    targetCarIndex: number
  ): { nodeId: number; t: number; travelDir: 1 | -1 } | null {
    const leadNode = this.trackNodes.get(train.currentSegmentId);
    if (!leadNode || targetCarIndex < 0 || targetCarIndex >= train.cars.length) return null;
    if (targetCarIndex === 0) {
      return { nodeId: leadNode.id, t: train.segmentT, travelDir: train.travelDir };
    }
    let cursorNode: TrackNodeRecord | undefined = leadNode;
    let cursorT = train.segmentT;
    let cursorDir: 1 | -1 = train.travelDir;

    for (let c = 1; c <= targetCarIndex; c++) {
      let backDist = CAPYTORIO_CAR_SPACING_METERS;
      let hopGuard = 0;
      while (backDist > 1e-4 && cursorNode && hopGuard < 16) {
        hopGuard++;
        const distToBack =
          cursorDir === 1
            ? cursorT * cursorNode.lengthMeters
            : (1 - cursorT) * cursorNode.lengthMeters;
        if (backDist <= distToBack) {
          cursorT =
            cursorDir === 1
              ? cursorT - backDist / cursorNode.lengthMeters
              : cursorT + backDist / cursorNode.lengthMeters;
          backDist = 0;
          break;
        }
        backDist -= distToBack;
        const backEdges = cursorDir === 1 ? cursorNode.revEdges : cursorNode.fwdEdges;
        if (backEdges.length === 0) {
          cursorT = cursorDir === 1 ? 0 : 1;
          break;
        }
        const prevEdge = backEdges[0];
        cursorNode = this.trackNodes.get(prevEdge.toNodeId);
        cursorDir = prevEdge.toTravelDir === 1 ? -1 : 1;
        cursorT = cursorDir === 1 ? 1 : 0;
      }
    }
    if (!cursorNode) return null;
    return { nodeId: cursorNode.id, t: cursorT, travelDir: cursorDir };
  }

  /**
   * Zero-allocation pre-check mirroring `insertIntoCargoWagon` so inserters never deadlock
   * grabbing items rejected by red-bar `cargoSlotLimit`, `cargoSlotFilters`, or full stacks.
   */
  public canCargoWagonAcceptItem(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId
  ): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const car =
      findCarByIdAndKind(train, carId, 'cargo_wagon') ??
      findCarByIdAndKind(train, carId, 'artillery_wagon');
    if (!car) return false;
    if (car.kind === 'artillery_wagon') {
      if (itemId !== 'artillery_shell') return false;
      const curShells = car.cargoInventory?.artillery_shell ?? 0;
      return curShells < getCapytorioArtilleryWagonAmmoStackLimit();
    }
    const usableSlots = this.getUsableCargoSlots(car);
    if (usableSlots <= 0) return false;
    const stackSize = getCapytorioItemStackSize(itemId);
    const filters = car.cargoSlotFilters ?? EMPTY_SLOT_FILTERS;
    return this.computeMaxInsertableForItem(car, itemId, usableSlots, stackSize, filters) > 0;
  }

  /**
   * Inserts items into a Cargo Wagon respecting 40-slot limit, red-bar `cargoSlotLimit`,
   * per-slot `cargoSlotFilters`, and Factorio item stack sizes. Resets train inactivity timer.
   * Also supports loading `artillery_shell` (up to `ammo_stack_limit = 100`) into parked Artillery Wagons.
   */
  public insertIntoCargoWagon(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId,
    count: number
  ): number {
    if (!Number.isFinite(count) || count <= 0) return 0;
    const train = this.trainById.get(trainId);
    if (!train) return 0;
    const car =
      findCarByIdAndKind(train, carId, 'cargo_wagon') ??
      findCarByIdAndKind(train, carId, 'artillery_wagon');
    if (!car) return 0;

    if (!car.cargoInventory) car.cargoInventory = {};
    if (car.kind === 'artillery_wagon') {
      if (itemId !== 'artillery_shell') return 0;
      const curShells = car.cargoInventory.artillery_shell ?? 0;
      const room = Math.max(0, getCapytorioArtilleryWagonAmmoStackLimit() - curShells);
      const toInsert = Math.min(Math.floor(count), room);
      if (toInsert <= 0) return 0;
      car.cargoInventory.artillery_shell = curShells + toInsert;
      train.inactivityTimerSec = 0;
      return toInsert;
    }

    const usableSlots = this.getUsableCargoSlots(car);
    if (usableSlots <= 0) return 0;

    const stackSize = getCapytorioItemStackSize(itemId);
    const filters = car.cargoSlotFilters ?? EMPTY_SLOT_FILTERS;
    const maxForItem = this.computeMaxInsertableForItem(car, itemId, usableSlots, stackSize, filters);
    const toInsert = Math.min(Math.floor(count), maxForItem);
    if (toInsert <= 0) return 0;

    car.cargoInventory[itemId] = (car.cargoInventory[itemId] ?? 0) + toInsert;
    train.inactivityTimerSec = 0;
    return toInsert;
  }

  /**
   * Extracts items from a Cargo Wagon or Artillery Wagon, resetting the train inactivity timer.
   */
  public extractFromCargoWagon(
    trainId: number,
    carId: number,
    preferredItemId?: CapytorioItemId | null,
    maxCount = 1,
    out?: CapytorioCargoExtractResult
  ): CapytorioCargoExtractResult | null {
    if (!Number.isFinite(maxCount) || maxCount <= 0) return null;
    const train = this.trainById.get(trainId);
    if (!train) return null;
    const car =
      findCarByIdAndKind(train, carId, 'cargo_wagon') ??
      findCarByIdAndKind(train, carId, 'artillery_wagon');
    if (!car || !car.cargoInventory) return null;

    let targetItem: CapytorioItemId | null = null;
    if (preferredItemId && (car.cargoInventory[preferredItemId] ?? 0) > 0) {
      targetItem = preferredItemId;
    } else if (!preferredItemId) {
      for (const key in car.cargoInventory) {
        const k = key as CapytorioItemId;
        if ((car.cargoInventory[k] ?? 0) > 0) {
          targetItem = k;
          break;
        }
      }
    }
    if (!targetItem) return null;

    const available = car.cargoInventory[targetItem] ?? 0;
    if (!Number.isFinite(available) || available <= 0) return null;
    const take = Math.min(available, Math.floor(maxCount));
    if (take <= 0) return null;

    const remain = available - take;
    if (remain <= 0) {
      delete car.cargoInventory[targetItem];
    } else {
      car.cargoInventory[targetItem] = remain;
    }
    train.inactivityTimerSec = 0;
    if (out) {
      out.itemId = targetItem;
      out.count = take;
      return out;
    }
    return { itemId: targetItem, count: take };
  }

  private writeFluidTransferResult(
    out: CapytorioFluidTransferResult | undefined,
    fluidId: CapytorioFluidId | null,
    transferred: number,
    temperatureC: number
  ): CapytorioFluidTransferResult {
    if (out) {
      out.fluidId = fluidId;
      out.transferred = transferred;
      out.temperatureC = temperatureC;
      return out;
    }
    return { fluidId, transferred, temperatureC };
  }

  /**
   * Transfers fluid into/out of a Fluid Wagon (50,000 capacity, single-fluid purity,
   * 1,200/s pump docking rate cap when `dtSec` is provided). Resets train inactivity timer.
   */
  public transferFluidWithWagon(
    trainId: number,
    carId: number,
    direction: 'load' | 'unload',
    fluidId: CapytorioFluidId | null,
    maxAmount: number,
    temperatureC?: number,
    dtSec?: number,
    out?: CapytorioFluidTransferResult
  ): CapytorioFluidTransferResult {
    const train = this.trainById.get(trainId);
    if (!train) return this.writeFluidTransferResult(out, null, 0, 15);
    const car = findCarByIdAndKind(train, carId, 'fluid_wagon');
    if (!car) return this.writeFluidTransferResult(out, null, 0, 15);

    const carFluidId = car.fluidId ?? null;
    const carTempC = car.fluidTemperatureC ?? 15;
    if (!Number.isFinite(maxAmount) || maxAmount <= 0) {
      return this.writeFluidTransferResult(out, carFluidId, 0, carTempC);
    }
    let rateCap = Number.POSITIVE_INFINITY;
    if (dtSec !== undefined) {
      if (!Number.isFinite(dtSec) || dtSec <= 0) {
        return this.writeFluidTransferResult(out, carFluidId, 0, carTempC);
      }
      rateCap = CAPYTORIO_PUMP_WAGON_RATE_PER_SEC * dtSec;
    }
    const cappedMax = Math.min(maxAmount, rateCap);
    if (!Number.isFinite(cappedMax) || cappedMax <= 0) {
      return this.writeFluidTransferResult(out, carFluidId, 0, carTempC);
    }

    if (direction === 'load') {
      if (!fluidId || !isCapytorioFluidId(fluidId)) {
        return this.writeFluidTransferResult(out, carFluidId, 0, carTempC);
      }
      const curAmt = car.fluidAmount ?? 0;
      if (car.fluidId && curAmt > 1e-6 && car.fluidId !== fluidId) {
        // Single-fluid purity check
        return this.writeFluidTransferResult(out, car.fluidId, 0, carTempC);
      }
      const freeSpace = Math.max(0, this.getFluidWagonCapacity(car) - curAmt);
      const moved = Math.min(cappedMax, freeSpace);
      if (moved <= 0) {
        return this.writeFluidTransferResult(out, car.fluidId ?? fluidId, 0, carTempC);
      }
      const defaultTemp = CAPYTORIO_FLUID_SPECS[fluidId]?.defaultTemperature ?? 15;
      const inTemp =
        temperatureC !== undefined && Number.isFinite(temperatureC)
          ? temperatureC
          : defaultTemp;
      const prevTemp = car.fluidTemperatureC ?? inTemp;
      const nextAmt = curAmt + moved;
      car.fluidId = fluidId;
      car.fluidAmount = nextAmt;
      car.fluidTemperatureC = nextAmt > 0 ? (curAmt * prevTemp + moved * inTemp) / nextAmt : inTemp;
      train.inactivityTimerSec = 0;
      return this.writeFluidTransferResult(out, fluidId, moved, car.fluidTemperatureC);
    } else {
      const curAmt = car.fluidAmount ?? 0;
      const curId = car.fluidId ?? null;
      if (!curId || curAmt <= 1e-6) {
        return this.writeFluidTransferResult(out, null, 0, 15);
      }
      if (fluidId && curId !== fluidId) {
        return this.writeFluidTransferResult(out, curId, 0, carTempC);
      }
      const moved = Math.min(cappedMax, curAmt);
      const outTemp = car.fluidTemperatureC ?? CAPYTORIO_FLUID_SPECS[curId]?.defaultTemperature ?? 15;
      car.fluidAmount = Math.max(0, curAmt - moved);
      if (car.fluidAmount <= 1e-6) {
        car.fluidAmount = 0;
        car.fluidId = null;
      }
      if (moved > 0) {
        train.inactivityTimerSec = 0;
      }
      return this.writeFluidTransferResult(out, curId, moved, outTemp);
    }
  }

  // =========================================================================
  // Train Mode, Groups, Schedules, Interrupts & Quick Presets
  // =========================================================================

  public setTrainMode(trainId: number, mode: CapytorioTrainMode): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    train.mode = mode;
    if (mode === 'manual') {
      train.state = Math.abs(train.speedMps) > 0.05 ? 'moving' : 'stopped';
      train.parkedAtStopId = null;
      train.waitTimerSec = 0;
      train.inactivityTimerSec = 0;
      this.trainRoutes.delete(train.id);
    } else {
      train.manualThrottle = 0;
      this.trainRoutes.delete(train.id);
    }
    return true;
  }

  private reconcileParkedStateAfterScheduleChange(train: CapytorioTrainState): void {
    if (train.parkedAtStopId != null || train.state === 'wait_station') {
      const parkedStop =
        train.parkedAtStopId != null ? this.stopById.get(train.parkedAtStopId) : undefined;
      const curStop = train.schedule.stops[train.currentStopIndex];
      if (
        train.mode !== 'automatic' ||
        train.state !== 'wait_station' ||
        !parkedStop ||
        !curStop ||
        curStop.stationName !== parkedStop.name
      ) {
        train.parkedAtStopId = null;
        train.waitTimerSec = 0;
        train.inactivityTimerSec = 0;
        if (train.state === 'wait_station') {
          train.state =
            train.mode === 'automatic' && train.schedule.stops.length > 0 ? 'moving' : 'stopped';
        }
      }
    }
    let hasTemporaryStop = false;
    for (let i = 0; i < train.schedule.stops.length; i++) {
      if (train.schedule.stops[i].temporary === true) {
        hasTemporaryStop = true;
        break;
      }
    }
    if (!hasTemporaryStop) {
      train.activeInterruptId = null;
      train.resolvedWildcardStation = null;
    }
  }

  public setTrainGroup(trainId: number, groupName: string | null): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const clean = groupName && groupName.trim().length > 0 ? groupName.trim() : null;
    if (clean && isReservedObjectKey(clean)) return false;
    train.groupName = clean;
    if (clean) {
      const existingGroupSchedule = this.trainGroups.get(clean);
      if (existingGroupSchedule) {
        train.schedule = cloneSchedule(existingGroupSchedule);
        train.currentStopIndex = Math.min(
          train.currentStopIndex,
          Math.max(0, train.schedule.stops.length - 1)
        );
        train.activeInterruptId = null;
        train.resolvedWildcardStation = null;
        this.trainRoutes.delete(train.id);
        this.reconcileParkedStateAfterScheduleChange(train);
      } else {
        this.trainGroups.set(clean, stripTemporaryStops(train.schedule));
      }
    }
    return true;
  }

  public updateGroupSchedule(groupName: string, schedule: CapytorioTrainSchedule): boolean {
    return this.syncGroupSchedule(groupName, schedule, undefined);
  }

  private syncGroupSchedule(
    groupName: string,
    schedule: CapytorioTrainSchedule,
    sourceTrainId: number | undefined
  ): boolean {
    const clean = groupName.trim();
    if (!clean || isReservedObjectKey(clean)) return false;
    const canonical = stripTemporaryStops(schedule);
    const inputHasTemporary = schedule.stops.some((s) => s.temporary === true);
    this.trainGroups.set(clean, canonical);
    for (let i = 0; i < this.trains.length; i++) {
      const t = this.trains[i];
      if (t.groupName === clean) {
        const nextSchedule = cloneSchedule(canonical);
        const preserveOwnTempStops =
          sourceTrainId !== undefined
            ? t.id !== sourceTrainId || inputHasTemporary
            : inputHasTemporary;
        const wasOnTempStop =
          preserveOwnTempStops &&
          t.currentStopIndex >= 0 &&
          t.currentStopIndex < t.schedule.stops.length &&
          t.schedule.stops[t.currentStopIndex]?.temporary === true;
        let firstPreservedTempIdx = -1;
        if (preserveOwnTempStops) {
          for (let s = 0; s < t.schedule.stops.length; s++) {
            const existingStop = t.schedule.stops[s];
            if (existingStop.temporary === true) {
              const insertAt = Math.max(0, Math.min(s, nextSchedule.stops.length));
              nextSchedule.stops.splice(insertAt, 0, {
                stationName: existingStop.stationName,
                waitConditions: existingStop.waitConditions.map(cloneWaitCondition),
                temporary: true,
              });
              if (firstPreservedTempIdx === -1) {
                firstPreservedTempIdx = insertAt;
              }
            }
          }
        }
        t.schedule = nextSchedule;
        if (wasOnTempStop && firstPreservedTempIdx >= 0) {
          t.currentStopIndex = firstPreservedTempIdx;
        } else if (t.currentStopIndex >= t.schedule.stops.length) {
          t.currentStopIndex = 0;
        }
        this.trainRoutes.delete(t.id);
        this.reconcileParkedStateAfterScheduleChange(t);
      }
    }
    return true;
  }

  public updateTrainSchedule(trainId: number, schedule: CapytorioTrainSchedule): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    if (train.groupName) {
      return this.syncGroupSchedule(train.groupName, schedule, trainId);
    }
    train.schedule = cloneSchedule(schedule);
    if (train.currentStopIndex >= train.schedule.stops.length) {
      train.currentStopIndex = 0;
    }
    this.trainRoutes.delete(train.id);
    this.reconcileParkedStateAfterScheduleChange(train);
    return true;
  }

  public addTrainInterrupt(trainId: number, interrupt: CapytorioTrainInterrupt): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const nextSchedule = cloneSchedule(train.schedule);
    const existingIdx = nextSchedule.interrupts.findIndex((x) => x.id === interrupt.id);
    if (existingIdx >= 0) {
      nextSchedule.interrupts[existingIdx] = cloneInterrupt(interrupt);
    } else {
      nextSchedule.interrupts.push(cloneInterrupt(interrupt));
    }
    return this.updateTrainSchedule(trainId, nextSchedule);
  }

  public removeTrainInterrupt(trainId: number, interruptId: string): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const nextSchedule = cloneSchedule(train.schedule);
    const prevLen = nextSchedule.interrupts.length;
    nextSchedule.interrupts = nextSchedule.interrupts.filter((x) => x.id !== interruptId);
    if (nextSchedule.interrupts.length === prevLen) return false;
    return this.updateTrainSchedule(trainId, nextSchedule);
  }

  public applyQuickPreset(
    trainId: number,
    preset: CapytorioTrainQuickPreset,
    stationA?: string,
    stationB?: string
  ): boolean {
    const train = this.trainById.get(trainId);
    if (!train) return false;
    const nextSchedule = cloneSchedule(train.schedule);

    if (preset === 'load_unload') {
      const defaultA = this.trainStops.length >= 1 ? this.trainStops[0].name : 'Load';
      const defaultB =
        this.trainStops.length >= 2 && this.trainStops[1].name !== defaultA
          ? this.trainStops[1].name
          : 'Unload';
      const loadStation = stationA && stationA.trim().length > 0 ? stationA.trim() : defaultA;
      const unloadStation = stationB && stationB.trim().length > 0 ? stationB.trim() : defaultB;
      nextSchedule.stops = [
        {
          stationName: loadStation,
          waitConditions: [{ type: 'full_cargo' }],
        },
        {
          stationName: unloadStation,
          waitConditions: [{ type: 'empty_cargo' }],
        },
      ];
      return this.updateTrainSchedule(trainId, nextSchedule);
    }

    if (preset === 'refuel_interrupt') {
      const refuelStation = stationA && stationA.trim().length > 0 ? stationA.trim() : 'Refuel';
      const refuelInterrupt: CapytorioTrainInterrupt = {
        id: 'preset_refuel_low',
        name: 'Refuel when low',
        triggerType: 'fuel_low',
        threshold: 10,
        targetStationPattern: refuelStation,
        waitConditions: [{ type: 'inactivity', seconds: 5 }],
        enabled: true,
      };
      const existingIdx = nextSchedule.interrupts.findIndex((i) => i.id === refuelInterrupt.id);
      if (existingIdx >= 0) {
        nextSchedule.interrupts[existingIdx] = refuelInterrupt;
      } else {
        nextSchedule.interrupts.push(refuelInterrupt);
      }
      return this.updateTrainSchedule(trainId, nextSchedule);
    }

    return false;
  }

  // =========================================================================
  // Circuit Network Integration
  // =========================================================================

  public getSignalCircuitOutputs(
    signalId: number
  ): { green: number; yellow: number; red: number; blue: number } {
    this.ensureTopologyBuilt();
    const sig = this.signalById.get(signalId);
    if (!sig) return { green: 0, yellow: 0, red: 0, blue: 0 };
    return {
      green: sig.color === 'green' ? 1 : 0,
      yellow: sig.color === 'yellow' ? 1 : 0,
      red: sig.color === 'red' ? 1 : 0,
      blue: sig.color === 'blue' ? 1 : 0,
    };
  }

  public setSignalCircuitClosed(signalId: number, closed: boolean): void {
    const sig = this.signalById.get(signalId);
    if (!sig) return;
    sig.circuitClosed = Boolean(closed);
    this.recomputeBlockOccupancyAndSignals(null);
  }

  public collectTrainStopCircuitEmissions(out: CapytorioTrainStopCircuitEmission[]): void {
    let writeIdx = 0;
    for (let i = 0; i < this.trainStops.length; i++) {
      const stop = this.trainStops[i];
      const cb = stop.circuitBehavior;
      if (!cb) continue;
      const wantContents = Boolean(cb.readTrainContents || cb.readContents);
      const wantStopped = Boolean(cb.readStoppedTrain);
      const wantCount = Boolean(cb.readTrainCount);
      if (!wantContents && !wantStopped && !wantCount) continue;

      let entry = this.stopEmissionPool[writeIdx];
      let sigPool = this.stopEmissionSignalPools[writeIdx];
      if (!entry) {
        entry = { stopId: stop.id, gx: stop.gx, gz: stop.gz, signals: [] };
        sigPool = [];
        this.stopEmissionPool.push(entry);
        this.stopEmissionSignalPools.push(sigPool);
      } else {
        entry.stopId = stop.id;
        entry.gx = stop.gx;
        entry.gz = stop.gz;
      }
      let sigCount = 0;

      // Locate parked train at this stop (if any)
      let parkedTrain: CapytorioTrainState | null = null;
      if (wantContents || wantStopped) {
        for (let t = 0; t < this.trains.length; t++) {
          const tr = this.trains[t];
          if (tr.parkedAtStopId === stop.id && Math.abs(tr.speedMps) <= 0.15) {
            parkedTrain = tr;
            break;
          }
        }
      }

      if (wantStopped && parkedTrain) {
        const sigT =
          cb.stoppedTrainSignal && cb.stoppedTrainSignal.length > 0
            ? cb.stoppedTrainSignal
            : 'signal_T';
        let slot = sigPool[sigCount];
        if (!slot) {
          slot = { signal: sigT, value: parkedTrain.id };
          sigPool.push(slot);
        } else {
          slot.signal = sigT;
          slot.value = parkedTrain.id;
        }
        entry.signals[sigCount++] = slot;
      }

      if (wantCount) {
        const assigned = this.countTrainsAssignedToStop(stop.id, -1);
        if (assigned > 0) {
          const sigC =
            cb.trainCountSignal && cb.trainCountSignal.length > 0
              ? cb.trainCountSignal
              : 'signal_C';
          let slot = sigPool[sigCount];
          if (!slot) {
            slot = { signal: sigC, value: assigned };
            sigPool.push(slot);
          } else {
            slot.signal = sigC;
            slot.value = assigned;
          }
          entry.signals[sigCount++] = slot;
        }
      }

      if (wantContents && parkedTrain) {
        const cars = parkedTrain.cars;
        for (let c = 0; c < cars.length; c++) {
          const car = cars[c];
          if (car.kind === 'cargo_wagon' && car.cargoInventory) {
            const inv = car.cargoInventory;
            for (const itemKey in inv) {
              const qty = inv[itemKey as CapytorioItemId] ?? 0;
              if (qty > 0) {
                const val = Math.floor(qty);
                let slot = sigPool[sigCount];
                if (!slot) {
                  slot = { signal: itemKey, value: val };
                  sigPool.push(slot);
                } else {
                  slot.signal = itemKey;
                  slot.value = val;
                }
                entry.signals[sigCount++] = slot;
              }
            }
          } else if (car.kind === 'fluid_wagon' && car.fluidId && (car.fluidAmount ?? 0) > 0) {
            const val = Math.floor(car.fluidAmount ?? 0);
            let slot = sigPool[sigCount];
            if (!slot) {
              slot = { signal: car.fluidId, value: val };
              sigPool.push(slot);
            } else {
              slot.signal = car.fluidId;
              slot.value = val;
            }
            entry.signals[sigCount++] = slot;
          }
        }
      }

      entry.signals.length = sigCount;
      if (sigCount > 0) {
        out[writeIdx++] = entry;
      }
    }
    out.length = writeIdx;
  }

  // =========================================================================
  // Simulation Step (ZERO per-frame heap allocations in steady state)
  // =========================================================================

  public step(dt: number, ctx: CapytorioRailStepContext): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const clampedDt = dt > 0.25 ? 0.25 : dt;
    if (hasSimLabObserver()) {
      notifySimLabStep('rail', this, clampedDt);
    }
    this.ensureTopologyBuilt();

    // Update signal circuit closure from live circuit context if provided
    if (ctx.getCircuitSignalsForSignal) {
      for (let i = 0; i < this.signals.length; i++) {
        const sig = this.signals[i];
        const cond = sig.circuitBehavior?.condition;
        if (sig.circuitBehavior?.enableDisable && cond) {
          const vals = ctx.getCircuitSignalsForSignal(sig.id);
          if (vals) {
            const left = vals[cond.leftSignal] ?? 0;
            const right = cond.rightSignal ? (vals[cond.rightSignal] ?? 0) : (cond.rightConstant ?? 0);
            // In Factorio, a rail signal closes when its close condition is TRUE
            sig.circuitClosed = evaluateComparator(left, cond.comparator, right);
          } else {
            sig.circuitClosed = false;
          }
        } else if (sig.circuitBehavior) {
          sig.circuitClosed = false;
        }
      }
    }

    // Evaluate Train Stop 2.0 circuit modes (enable/disable, set train limit, set priority)
    for (let i = 0; i < this.trainStops.length; i++) {
      const stop = this.trainStops[i];
      const cb = stop.circuitBehavior;
      const staticEnabled = stop.enabled !== false;
      const staticLimit = stop.trainLimit > 0 ? Math.floor(stop.trainLimit) : -1;
      const staticPriority = clampStopPriority(stop.priority);

      if (!cb || !ctx.getCircuitSignalsForStop) {
        this.stopEffectiveEnabled.set(stop.id, staticEnabled);
        this.stopEffectiveLimit.set(stop.id, staticLimit);
        this.stopEffectivePriority.set(stop.id, staticPriority);
        continue;
      }

      const needsRead = Boolean(cb.enableDisable || cb.setTrainLimit || cb.setPriority);
      const vals = needsRead ? ctx.getCircuitSignalsForStop(stop.id) : null;

      let effEnabled = staticEnabled;
      if (cb.enableDisable && cb.condition) {
        if (vals) {
          const left = vals[cb.condition.leftSignal] ?? 0;
          const right = cb.condition.rightSignal
            ? (vals[cb.condition.rightSignal] ?? 0)
            : (cb.condition.rightConstant ?? 0);
          effEnabled = staticEnabled && evaluateComparator(left, cb.condition.comparator, right);
        } else {
          effEnabled = false;
        }
      }
      const prevEnabled = this.stopEffectiveEnabled.get(stop.id);
      this.stopEffectiveEnabled.set(stop.id, effEnabled);
      if (!effEnabled && prevEnabled !== false) {
        // Stop just disabled while trains may be en-route -> clear routes so they re-path cleanly
        this.clearRoutesTargetingStop(stop.id);
      }

      let effLimit = staticLimit;
      if (cb.setTrainLimit) {
        const sigL = cb.trainLimitSignal && cb.trainLimitSignal.length > 0
          ? cb.trainLimitSignal
          : 'signal_L';
        const rawL = vals ? (vals[sigL] ?? 0) : 0;
        // Circuit train limit <= 0 blocks new dispatches (0 allowed); > 0 sets explicit cap
        effLimit = rawL <= 0 ? 0 : Math.floor(rawL);
      }
      this.stopEffectiveLimit.set(stop.id, effLimit);

      let effPriority = staticPriority;
      if (cb.setPriority) {
        const sigP = cb.prioritySignal && cb.prioritySignal.length > 0
          ? cb.prioritySignal
          : 'signal_P';
        const rawP = vals ? (vals[sigP] ?? CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY) : CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY;
        effPriority = clampStopPriority(rawP);
      }
      this.stopEffectivePriority.set(stop.id, effPriority);
    }

    // Recompute current occupied blocks and prune reservations only for removed trains (L-6: preserve active reservations across ticks)
    this.rebuildOccupiedBlocks();
    if (this.reservedBlocksByTrain.size > 0) {
      this.liveTrainIdsScratch.clear();
      for (let i = 0; i < this.trains.length; i++) {
        this.liveTrainIdsScratch.add(this.trains[i].id);
      }
      this.staleTrainIdsScratch.length = 0;
      for (const tid of this.reservedBlocksByTrain.keys()) {
        if (!this.liveTrainIdsScratch.has(tid)) {
          this.staleTrainIdsScratch.push(tid);
        }
      }
      for (let i = 0; i < this.staleTrainIdsScratch.length; i++) {
        this.releaseTrainReservations(this.staleTrainIdsScratch[i]);
      }
      this.staleTrainIdsScratch.length = 0;
    }

    // Decrement playful boop cooldowns (zero-alloc indexed loop with swap-remove)
    for (let i = this.boopCooldownTrainIds.length - 1; i >= 0; i--) {
      const next = this.boopCooldownRemainingSec[i] - clampedDt;
      if (next <= 0) {
        const last = this.boopCooldownTrainIds.length - 1;
        if (i !== last) {
          this.boopCooldownTrainIds[i] = this.boopCooldownTrainIds[last];
          this.boopCooldownRemainingSec[i] = this.boopCooldownRemainingSec[last];
        }
        this.boopCooldownTrainIds.pop();
        this.boopCooldownRemainingSec.pop();
      } else {
        this.boopCooldownRemainingSec[i] = next;
      }
    }

    // Step each train in fair round-robin order so low-index trains never starve higher-index trains (L-6)
    const trainCount = this.trains.length;
    if (trainCount > 0) {
      const offset = this.trainStepOffset % trainCount;
      for (let i = 0; i < trainCount; i++) {
        const train = this.trains[(offset + i) % trainCount];
        this.stepSingleTrain(train, clampedDt, ctx);
      }
      this.trainStepOffset = (offset + 1) % trainCount;
    }

    // Refresh all signal lamp colors after reservations & movement
    this.updateAllSignalColors();

    // Playful non-lethal Train-Capybara boop-hop check
    if (!ctx.heroInVehicle && (ctx.onTrainBoopHero || ctx.onTrainWhistle)) {
      this.checkHeroBoopContacts(ctx);
    }
  }

  // =========================================================================
  // Persistence & Lifecycle
  // =========================================================================

  public serialize(): CapytorioRailsSerializedData {
    this.ensureTopologyBuilt();
    const groupsRecord: Record<string, CapytorioTrainSchedule> = {};
    this.trainGroups.forEach((sched, name) => {
      if (isReservedObjectKey(name)) return;
      groupsRecord[name] = cloneSchedule(sched);
    });
    this.ensureGhostListsSynced();
    return {
      railSchemaVersion: CAPYTORIO_RAIL_SCHEMA_VERSION,
      segments: this.segments.map((s) => ({ ...s })),
      ramps: this.ramps.map((r) => ({ ...r })),
      supports: this.supports.map((s) => ({ ...s })),
      trainStops: this.trainStops.map((s) => ({
        ...s,
        ...(s.circuitBehavior ? { circuitBehavior: cloneCircuitBehavior(s.circuitBehavior) } : {}),
      })),
      signals: this.signals.map((s) => ({
        ...s,
        ...(s.circuitBehavior ? { circuitBehavior: cloneCircuitBehavior(s.circuitBehavior) } : {}),
      })),
      trains: this.trains.map(cloneTrain),
      trainGroups: groupsRecord,
      ...(this.ghostRailsList.length > 0
        ? { ghostRails: this.ghostRailsList.map((g) => ({ ...g })) }
        : {}),
      ...(this.ghostRampsList.length > 0
        ? { ghostRamps: this.ghostRampsList.map((g) => ({ ...g })) }
        : {}),
      ...(this.ghostSupportsList.length > 0
        ? { ghostSupports: this.ghostSupportsList.map((g) => ({ ...g })) }
        : {}),
      nextEntityId: this.nextEntityId,
    };
  }

  public hydrate(data: CapytorioRailsSerializedData | null | undefined): void {
    this.reset();
    if (!data || typeof data !== 'object') return;
    // Cleanly reset legacy pre-2.1 rail networks on load while preserving machines/inventory
    if (data.railSchemaVersion !== CAPYTORIO_RAIL_SCHEMA_VERSION) {
      return;
    }

    const usedEntityIds = new Set<number>();
    let nextAllocId = 1;
    const allocateId = (rawId: unknown): number => {
      if (typeof rawId === 'number' && Number.isFinite(rawId)) {
        const f = Math.floor(rawId);
        if (f >= 1 && f <= MAX_SAFE_RAIL_ENTITY_ID && !usedEntityIds.has(f)) {
          usedEntityIds.add(f);
          if (f >= nextAllocId) nextAllocId = f + 1;
          return f;
        }
      }
      while (usedEntityIds.has(nextAllocId)) {
        nextAllocId++;
      }
      const assigned = nextAllocId++;
      usedEntityIds.add(assigned);
      return assigned;
    };

    if (Array.isArray(data.supports)) {
      for (let i = 0; i < data.supports.length; i++) {
        const s = data.supports[i];
        if (!s || typeof s !== 'object' || !isSafeRailGridCoord(s.gx, s.gz)) continue;
        const gx = Math.round(s.gx);
        const gz = Math.round(s.gz);
        const sKey = tileKey2D(gx, gz);
        if (this.supportsByTile.has(sKey)) continue;
        const id = allocateId(s.id);
        const sup: CapytorioRailSupportState = {
          id,
          gx,
          gz,
          ...(typeof s.dir16 === 'number' && Number.isFinite(s.dir16)
            ? { dir16: normalizeDir16(s.dir16) }
            : {}),
        };
        this.supports.push(sup);
        this.supportsByTile.set(sKey, sup);
      }
    }

    if (Array.isArray(data.ramps)) {
      for (let i = 0; i < data.ramps.length; i++) {
        const r = data.ramps[i];
        if (!r || typeof r !== 'object' || !isSafeRailGridCoord(r.gx, r.gz)) continue;
        const dir16 = normalizeDir16(r.dir16);
        if (!isCardinalDir16(dir16)) continue;
        const gx = Math.round(r.gx) === 0 ? 0 : Math.round(r.gx);
        const gz = Math.round(r.gz) === 0 ? 0 : Math.round(r.gz);
        const rKey = tileKey2D(gx, gz);
        if (this.rampsByTile.has(rKey)) continue;
        const id = allocateId(r.id);
        const ramp: CapytorioRailRampState = {
          id,
          gx,
          gz,
          dir16,
        };
        this.ramps.push(ramp);
        this.rampsByTile.set(rKey, ramp);
      }
    }

    if (Array.isArray(data.segments)) {
      for (let i = 0; i < data.segments.length; i++) {
        const s = data.segments[i];
        if (!s || typeof s !== 'object' || !isSafeRailGridCoord(s.gx, s.gz)) continue;
        const gx = Math.round(s.gx) === 0 ? 0 : Math.round(s.gx);
        const gz = Math.round(s.gz) === 0 ? 0 : Math.round(s.gz);
        const elevated = Boolean(s.elevated);
        const dir16 = normalizeDir16(s.dir16);
        const rawEnd =
          typeof s.curveEndDir16 === 'number' && Number.isFinite(s.curveEndDir16)
            ? normalizeDir16(s.curveEndDir16)
            : undefined;
        const curveEndDir16 =
          rawEnd !== undefined && rawEnd !== dir16 && shortestDir16Diff(dir16, rawEnd) === 1
            ? rawEnd
            : undefined;
        if (rawEnd !== undefined && rawEnd !== dir16 && curveEndDir16 === undefined) {
          continue;
        }
        const canonKey = getCanonicalRailSegmentKey(gx, gz, dir16, elevated, curveEndDir16);
        if (this.canonicalSegmentKeys.has(canonKey)) continue;

        const key = tileKey(gx, gz, elevated);
        const existing = this.segmentsByTile.get(key);
        const id = allocateId(s.id);
        const validKind: CapytorioRailSegmentKind =
          curveEndDir16 !== undefined
            ? classifyRailPieceKind(dir16, curveEndDir16)
            : s.kind === 'straight' || s.kind === 'diagonal' || s.kind === 'half_diagonal'
              ? s.kind
              : classifyRailPieceKind(dir16, undefined);
        const seg: CapytorioRailSegmentState = {
          id,
          gx,
          gz,
          dir16,
          elevated,
          kind: validKind,
          ...(curveEndDir16 !== undefined ? { curveEndDir16 } : {}),
        };
        this.segments.push(seg);
        this.canonicalSegmentKeys.add(canonKey);
        if (existing) existing.push(seg);
        else this.segmentsByTile.set(key, [seg]);
      }
    }

    if (Array.isArray(data.trainStops)) {
      for (let i = 0; i < data.trainStops.length; i++) {
        const st = data.trainStops[i];
        if (!st || typeof st !== 'object' || !isSafeRailGridCoord(st.gx, st.gz)) continue;
        const gx = Math.round(st.gx);
        const gz = Math.round(st.gz);
        const stKey = tileKey2D(gx, gz);
        if (this.stopsByTile.has(stKey)) continue;
        const id = allocateId(st.id);
        const stop: CapytorioTrainStopState = {
          id,
          gx,
          gz,
          dir16: normalizeDir16(st.dir16),
          name: typeof st.name === 'string' && st.name.trim().length > 0 ? st.name.trim() : `Train stop ${id}`,
          ...(typeof st.colorHex === 'number' && Number.isFinite(st.colorHex)
            ? { colorHex: st.colorHex }
            : {}),
          priority: clampStopPriority(st.priority),
          trainLimit: Number.isFinite(st.trainLimit) && st.trainLimit >= 0 ? Math.floor(st.trainLimit) : 0,
          enabled: st.enabled !== false,
          ...(st.circuitBehavior && typeof st.circuitBehavior === 'object'
            ? { circuitBehavior: cloneCircuitBehavior(st.circuitBehavior) }
            : {}),
        };
        this.trainStops.push(stop);
        this.stopsByTile.set(stKey, stop);
        this.stopById.set(stop.id, stop);
      }
    }

    if (Array.isArray(data.signals)) {
      for (let i = 0; i < data.signals.length; i++) {
        const sg = data.signals[i];
        if (!sg || typeof sg !== 'object' || !isSafeRailGridCoord(sg.gx, sg.gz)) continue;
        const gx = Math.round(sg.gx);
        const gz = Math.round(sg.gz);
        const elevated = Boolean(sg.elevated);
        const sgKey = tileKey(gx, gz, elevated);
        if (this.signalsByTile.has(sgKey)) continue;
        const id = allocateId(sg.id);
        const sig: CapytorioRailSignalState = {
          id,
          gx,
          gz,
          dir16: normalizeDir16(sg.dir16),
          elevated,
          isChain: Boolean(sg.isChain),
          color:
            sg.color === 'red' || sg.color === 'yellow' || sg.color === 'blue' ? sg.color : 'green',
          circuitClosed: Boolean(sg.circuitClosed),
          ...(sg.circuitBehavior && typeof sg.circuitBehavior === 'object'
            ? { circuitBehavior: cloneCircuitBehavior(sg.circuitBehavior) }
            : {}),
        };
        this.signals.push(sig);
        this.signalsByTile.set(sgKey, sig);
        this.signalById.set(sig.id, sig);
      }
    }

    if (data.trainGroups && typeof data.trainGroups === 'object' && !Array.isArray(data.trainGroups)) {
      const rawGroups = data.trainGroups as Record<string, unknown>;
      const groupNames = Object.keys(rawGroups);
      for (let i = 0; i < groupNames.length; i++) {
        const gName = groupNames[i];
        if (!Object.prototype.hasOwnProperty.call(rawGroups, gName)) continue;
        const cleanName = gName.trim();
        if (!cleanName || isReservedObjectKey(gName) || isReservedObjectKey(cleanName)) continue;
        const sched = rawGroups[gName];
        if (sched && typeof sched === 'object') {
          this.trainGroups.set(cleanName, stripTemporaryStops(sanitizeSchedule(sched)));
        }
      }
    }

    if (Array.isArray(data.trains)) {
      for (let i = 0; i < data.trains.length; i++) {
        const tr = data.trains[i];
        if (!tr || typeof tr !== 'object' || !Array.isArray(tr.cars) || tr.cars.length === 0) continue;

        const cars: CapytorioRollingStockCarState[] = [];
        for (let c = 0; c < tr.cars.length; c++) {
          const rawCar = tr.cars[c];
          if (!rawCar || typeof rawCar !== 'object') continue;
          if (
            rawCar.kind !== 'locomotive' &&
            rawCar.kind !== 'cargo_wagon' &&
            rawCar.kind !== 'fluid_wagon' &&
            rawCar.kind !== 'artillery_wagon'
          ) {
            continue;
          }
          const carId = allocateId(rawCar.id);
          const elevated = Boolean(rawCar.elevated);
          const carQuality = normalizeRailQuality(rawCar.quality);
          const maxCargoSlots = getQualityCargoWagonSlots(carQuality);
          const maxFluidCap = getQualityFluidWagonCapacity(carQuality);
          const sanitizedCar: CapytorioRollingStockCarState = {
            id: carId,
            kind: rawCar.kind,
            quality: carQuality,
            lx: clampRailWorldCoord(rawCar.lx),
            ly: Number.isFinite(rawCar.ly)
              ? Math.max(-10, Math.min(100, rawCar.ly))
              : elevated
                ? CAPYTORIO_ELEVATED_RAIL_Y
                : CAPYTORIO_GROUND_RAIL_Y,
            lz: clampRailWorldCoord(rawCar.lz),
            yaw: Number.isFinite(rawCar.yaw)
              ? Math.abs(rawCar.yaw) > Math.PI * 2
                ? rawCar.yaw % (Math.PI * 2)
                : rawCar.yaw
              : 0,
            elevated,
          };
          if (
            rawCar.markedUpgradeQuality === 'normal' ||
            rawCar.markedUpgradeQuality === 'uncommon' ||
            rawCar.markedUpgradeQuality === 'rare' ||
            rawCar.markedUpgradeQuality === 'epic' ||
            rawCar.markedUpgradeQuality === 'legendary'
          ) {
            sanitizedCar.markedUpgradeQuality = rawCar.markedUpgradeQuality;
          }
          if (typeof rawCar.reversed === 'boolean') {
            sanitizedCar.reversed = rawCar.reversed;
          }
          if (rawCar.pitch !== undefined) {
            sanitizedCar.pitch = Number.isFinite(rawCar.pitch)
              ? Math.max(-Math.PI / 2, Math.min(Math.PI / 2, rawCar.pitch))
              : 0;
          }
          if (rawCar.fuelInventory !== undefined || rawCar.kind === 'locomotive') {
            sanitizedCar.fuelInventory = sanitizeItemInventory(rawCar.fuelInventory);
          }
          if (rawCar.activeFuelId !== undefined) {
            sanitizedCar.activeFuelId = typeof rawCar.activeFuelId === 'string' ? rawCar.activeFuelId : null;
          }
          if (rawCar.fuelEnergyRemainingMj !== undefined || rawCar.kind === 'locomotive') {
            sanitizedCar.fuelEnergyRemainingMj =
              typeof rawCar.fuelEnergyRemainingMj === 'number' &&
              Number.isFinite(rawCar.fuelEnergyRemainingMj) &&
              rawCar.fuelEnergyRemainingMj >= 0
                ? rawCar.fuelEnergyRemainingMj
                : 0;
          }
          if (
            rawCar.cargoInventory !== undefined ||
            rawCar.kind === 'cargo_wagon' ||
            rawCar.kind === 'artillery_wagon'
          ) {
            sanitizedCar.cargoInventory = sanitizeItemInventory(rawCar.cargoInventory);
          }
          if (rawCar.cargoSlotLimit !== undefined) {
            sanitizedCar.cargoSlotLimit =
              typeof rawCar.cargoSlotLimit === 'number' && Number.isFinite(rawCar.cargoSlotLimit)
                ? Math.max(0, Math.min(maxCargoSlots, Math.floor(rawCar.cargoSlotLimit)))
                : null;
          }
          if (Array.isArray(rawCar.cargoSlotFilters)) {
            sanitizedCar.cargoSlotFilters = rawCar.cargoSlotFilters.map((f) =>
              typeof f === 'string' ? (f as CapytorioItemId) : null
            );
          }
          if (
            rawCar.fluidAmount !== undefined ||
            rawCar.fluidId !== undefined ||
            rawCar.kind === 'fluid_wagon'
          ) {
            const safeFluidAmount =
              typeof rawCar.fluidAmount === 'number' && Number.isFinite(rawCar.fluidAmount)
                ? Math.max(0, Math.min(maxFluidCap, rawCar.fluidAmount))
                : 0;
            sanitizedCar.fluidAmount = safeFluidAmount;
            sanitizedCar.fluidId =
              typeof rawCar.fluidId === 'string' &&
              isCapytorioFluidId(rawCar.fluidId) &&
              safeFluidAmount > 0
                ? rawCar.fluidId
                : null;
            sanitizedCar.fluidTemperatureC =
              typeof rawCar.fluidTemperatureC === 'number' && Number.isFinite(rawCar.fluidTemperatureC)
                ? rawCar.fluidTemperatureC
                : 15;
          }
          cars.push(sanitizedCar);
        }

        if (cars.length === 0) continue;

        const id = allocateId(tr.id);

        const mode: CapytorioTrainMode = tr.mode === 'automatic' ? 'automatic' : 'manual';
        const schedule = sanitizeSchedule(tr.schedule);
        const rawStopIdx = Number.isFinite(tr.currentStopIndex) ? Math.floor(tr.currentStopIndex) : 0;
        let currentStopIndex =
          schedule.stops.length > 0
            ? Math.max(0, Math.min(schedule.stops.length - 1, rawStopIdx))
            : 0;
        const rawValidState: CapytorioTrainState['state'] =
          tr.state === 'stopped' ||
          tr.state === 'moving' ||
          tr.state === 'wait_station' ||
          tr.state === 'wait_signal' ||
          tr.state === 'no_path'
            ? tr.state
            : 'stopped';
        const trimmedGroupName =
          typeof tr.groupName === 'string' && tr.groupName.trim().length > 0 ? tr.groupName.trim() : null;
        const rawGroupName =
          trimmedGroupName && !isReservedObjectKey(trimmedGroupName) ? trimmedGroupName : null;
        const rawParkedId =
          typeof tr.parkedAtStopId === 'number' && Number.isFinite(tr.parkedAtStopId)
            ? Math.floor(tr.parkedAtStopId)
            : null;
        const rawParkedStop = rawParkedId !== null ? this.stopById.get(rawParkedId) : undefined;
        const parkedAtStopId =
          mode === 'automatic' &&
          rawValidState === 'wait_station' &&
          rawParkedId !== null &&
          rawParkedStop !== undefined &&
          schedule.stops[currentStopIndex]?.stationName === rawParkedStop.name
            ? rawParkedId
            : null;
        const orphanedWaitStation = rawValidState === 'wait_station' && parkedAtStopId === null;
        const validState: CapytorioTrainState['state'] = orphanedWaitStation ? 'stopped' : rawValidState;

        let activeInterruptId: string | null | undefined =
          typeof tr.activeInterruptId === 'string' || tr.activeInterruptId === null
            ? tr.activeInterruptId
            : undefined;
        let resolvedWildcardStation: string | null | undefined =
          typeof tr.resolvedWildcardStation === 'string' || tr.resolvedWildcardStation === null
            ? tr.resolvedWildcardStation
            : undefined;

        if (
          orphanedWaitStation &&
          mode === 'automatic' &&
          schedule.stops[currentStopIndex]?.temporary === true &&
          (rawParkedStop === undefined ||
            !this.hasEnabledStationNamed(schedule.stops[currentStopIndex].stationName))
        ) {
          schedule.stops.splice(currentStopIndex, 1);
          currentStopIndex =
            schedule.stops.length > 0 ? currentStopIndex % schedule.stops.length : 0;
          activeInterruptId = null;
          resolvedWildcardStation = null;
        }

        const hydratedTrain: CapytorioTrainState = {
          id,
          name: typeof tr.name === 'string' && tr.name.trim().length > 0 ? tr.name.trim() : `Train ${id}`,
          mode,
          groupName: rawGroupName,
          cars,
          currentSegmentId:
            Number.isFinite(tr.currentSegmentId) && tr.currentSegmentId > 0
              ? Math.floor(tr.currentSegmentId)
              : 0,
          segmentT: Number.isFinite(tr.segmentT) ? Math.max(0, Math.min(1, tr.segmentT)) : 0.5,
          travelDir: tr.travelDir === -1 ? -1 : 1,
          speedMps: clampTrainSpeedMps(tr.speedMps),
          schedule,
          currentStopIndex,
          state: validState,
          waitTimerSec:
            !orphanedWaitStation && Number.isFinite(tr.waitTimerSec) && tr.waitTimerSec >= 0
              ? tr.waitTimerSec
              : 0,
          inactivityTimerSec:
            !orphanedWaitStation && Number.isFinite(tr.inactivityTimerSec) && tr.inactivityTimerSec >= 0
              ? tr.inactivityTimerSec
              : 0,
          parkedAtStopId,
        };
        if (tr.manualThrottle !== undefined) {
          hydratedTrain.manualThrottle = Number.isFinite(tr.manualThrottle)
            ? Math.max(-1, Math.min(1, tr.manualThrottle))
            : 0;
        }
        if (activeInterruptId !== undefined) {
          hydratedTrain.activeInterruptId = activeInterruptId;
        }
        if (resolvedWildcardStation !== undefined) {
          hydratedTrain.resolvedWildcardStation = resolvedWildcardStation;
        }

        this.trains.push(hydratedTrain);
        this.trainById.set(hydratedTrain.id, hydratedTrain);
      }
    }

    if (Array.isArray(data.ghostSupports)) {
      for (let i = 0; i < data.ghostSupports.length; i++) {
        const gs = data.ghostSupports[i];
        if (!gs || typeof gs !== 'object' || !isSafeRailGridCoord(gs.gx, gs.gz)) continue;
        const gx = Math.round(gs.gx);
        const gz = Math.round(gs.gz);
        const k = tileKey2D(gx, gz);
        if (this.supportsByTile.has(k)) continue;
        this.ghostSupports.set(k, { gx, gz });
      }
    }
    if (Array.isArray(data.ghostRamps)) {
      for (let i = 0; i < data.ghostRamps.length; i++) {
        const gr = data.ghostRamps[i];
        if (!gr || typeof gr !== 'object' || !isSafeRailGridCoord(gr.gx, gr.gz)) continue;
        const dir16 = normalizeDir16(gr.dir16);
        if (!isCardinalDir16(dir16)) continue;
        const gx = Math.round(gr.gx) === 0 ? 0 : Math.round(gr.gx);
        const gz = Math.round(gr.gz) === 0 ? 0 : Math.round(gr.gz);
        const k = tileKey2D(gx, gz);
        if (this.rampsByTile.has(k)) continue;
        this.ghostRamps.set(k, { gx, gz, dir16 });
      }
    }
    if (Array.isArray(data.ghostRails)) {
      for (let i = 0; i < data.ghostRails.length; i++) {
        const g = data.ghostRails[i];
        if (!g || typeof g !== 'object' || !isSafeRailGridCoord(g.gx, g.gz)) continue;
        const gx = Math.round(g.gx) === 0 ? 0 : Math.round(g.gx);
        const gz = Math.round(g.gz) === 0 ? 0 : Math.round(g.gz);
        const elevated = Boolean(g.elevated);
        const dir16 = normalizeDir16(g.dir16);
        const rawEnd =
          typeof g.curveEndDir16 === 'number' && Number.isFinite(g.curveEndDir16)
            ? normalizeDir16(g.curveEndDir16)
            : undefined;
        const curveEndDir16 =
          rawEnd !== undefined && rawEnd !== dir16 && shortestDir16Diff(dir16, rawEnd) === 1
            ? rawEnd
            : undefined;
        const canonKey = getCanonicalRailSegmentKey(gx, gz, dir16, elevated, curveEndDir16);
        if (this.canonicalSegmentKeys.has(canonKey) || this.ghostRails.has(canonKey)) continue;
        const kind = classifyRailPieceKind(dir16, curveEndDir16);
        this.ghostRails.set(canonKey, {
          gx,
          gz,
          dir16,
          elevated,
          kind,
          ...(curveEndDir16 !== undefined ? { curveEndDir16 } : {}),
          railCost: getRailPieceItemCost(kind),
        });
      }
    }
    this.ghostRevision++;

    const declaredNext =
      typeof data.nextEntityId === 'number' && Number.isFinite(data.nextEntityId)
        ? Math.floor(data.nextEntityId)
        : 1;
    const boundedDeclaredNext =
      declaredNext >= 1 && declaredNext <= MAX_SAFE_RAIL_ENTITY_ID ? declaredNext : 1;
    this.nextEntityId = Math.max(nextAllocId, boundedDeclaredNext);

    this.bumpTopology();
    this.ensureTopologyBuilt();
    for (let i = 0; i < this.trains.length; i++) {
      this.syncTrainCarPoses(this.trains[i]);
    }
    this.recomputeBlockOccupancyAndSignals(null);
  }

  public reset(): void {
    this.segments = [];
    this.ramps = [];
    this.supports = [];
    this.trainStops = [];
    this.signals = [];
    this.trains = [];
    this.trainGroups.clear();

    this.segmentsByTile.clear();
    this.canonicalSegmentKeys.clear();
    this.rampsByTile.clear();
    this.supportsByTile.clear();
    this.stopsByTile.clear();
    this.signalsByTile.clear();
    this.signalById.clear();
    this.stopById.clear();
    this.trainById.clear();

    this.trackNodes.clear();
    this.signalBindings.clear();
    this.signalByEdgeKey.clear();
    this.blockedOneWayEdges.clear();
    this.stopBindings.clear();
    this.stopBindingsByNodeId.clear();

    this.occupiedBlocks.clear();
    this.reservedBlocks.clear();
    this.reservedBlocksByTrain.clear();
    this.trainStepOffset = 0;
    this.trainRoutes.clear();
    this.stopEffectiveEnabled.clear();
    this.stopEffectiveLimit.clear();
    this.stopEffectivePriority.clear();
    this.boopCooldownTrainIds.length = 0;
    this.boopCooldownRemainingSec.length = 0;
    this.visitedStateSet.clear();
    this.carNodeIdsByTrain.clear();
    this.trainTailState.clear();

    this.ghostRails.clear();
    this.ghostRamps.clear();
    this.ghostSupports.clear();
    this.ghostRailsList.length = 0;
    this.ghostRampsList.length = 0;
    this.ghostSupportsList.length = 0;
    this.ghostRevision++;
    this.ghostListsBuiltRevision = this.ghostRevision;

    this.nextEntityId = 1;
    this.blockCount = 0;
    this.topologyRevision++;
    this.graphBuiltRevision = -1;
  }

  public getSnapshot(): CapytorioRailNetworkSnapshot {
    this.ensureTopologyBuilt();
    let elevatedCount = 0;
    for (let i = 0; i < this.segments.length; i++) {
      if (this.segments[i].elevated) elevatedCount++;
    }
    return {
      segmentCount: this.segments.length,
      elevatedSegmentCount: elevatedCount,
      rampCount: this.ramps.length,
      supportCount: this.supports.length,
      trainStopCount: this.trainStops.length,
      signalCount: this.signals.length,
      trainCount: this.trains.length,
      blockCount: this.blockCount,
      ghostCount: this.getTotalGhostCount(),
      topologyRevision: this.topologyRevision,
    };
  }

  // =========================================================================
  // Persistent Blueprint Rail Ghosts (PR #69)
  // =========================================================================

  private ensureGhostListsSynced(): void {
    if (this.ghostListsBuiltRevision === this.ghostRevision) return;
    this.ghostRailsList.length = 0;
    this.ghostRails.forEach((v) => this.ghostRailsList.push(v));
    this.ghostRampsList.length = 0;
    this.ghostRamps.forEach((v) => this.ghostRampsList.push(v));
    this.ghostSupportsList.length = 0;
    this.ghostSupports.forEach((v) => this.ghostSupportsList.push(v));
    this.ghostListsBuiltRevision = this.ghostRevision;
  }

  public getTotalGhostCount(): number {
    return this.ghostRails.size + this.ghostRamps.size + this.ghostSupports.size;
  }

  public getAllGhostRails(): readonly CapytorioRailPlannerPiece[] {
    this.ensureGhostListsSynced();
    return this.ghostRailsList;
  }

  public getAllGhostRamps(): ReadonlyArray<{ gx: number; gz: number; dir16: number }> {
    this.ensureGhostListsSynced();
    return this.ghostRampsList;
  }

  public getAllGhostSupports(): ReadonlyArray<{ gx: number; gz: number }> {
    this.ensureGhostListsSynced();
    return this.ghostSupportsList;
  }

  public hasGhostRailAt(gx: number, gz: number): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const rgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const rgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    if (
      this.ghostRamps.has(tileKey2D(rgx, rgz)) ||
      this.ghostSupports.has(tileKey2D(rgx, rgz))
    ) {
      return true;
    }
    for (const g of this.ghostRails.values()) {
      if (
        (g.gx === rgx && g.gz === rgz) ||
        distanceSqPointToRailPieceTiles(gx, gz, g.gx, g.gz, g.dir16, g.curveEndDir16) <= 1.5
      ) {
        return true;
      }
    }
    return false;
  }

  public commitPlannerPreviewAsGhosts(preview: CapytorioRailPlannerPreview): number {
    if (!preview || !preview.valid) return 0;
    let added = 0;

    for (let i = 0; i < preview.supports.length; i++) {
      const sp = preview.supports[i];
      if (!isSafeRailGridCoord(sp.gx, sp.gz)) continue;
      const gx = Math.round(sp.gx);
      const gz = Math.round(sp.gz);
      const k = tileKey2D(gx, gz);
      if (this.supportsByTile.has(k) || this.ghostSupports.has(k)) continue;
      this.ghostSupports.set(k, { gx, gz });
      added++;
    }

    for (let i = 0; i < preview.ramps.length; i++) {
      const rp = preview.ramps[i];
      if (!isSafeRailGridCoord(rp.gx, rp.gz)) continue;
      const dir16 = normalizeDir16(rp.dir16);
      if (!isCardinalDir16(dir16)) continue;
      const gx = Math.round(rp.gx) === 0 ? 0 : Math.round(rp.gx);
      const gz = Math.round(rp.gz) === 0 ? 0 : Math.round(rp.gz);
      const k = tileKey2D(gx, gz);
      if (this.rampsByTile.has(k) || this.ghostRamps.has(k)) continue;
      this.ghostRamps.set(k, { gx, gz, dir16 });
      added++;
    }

    for (let i = 0; i < preview.pieces.length; i++) {
      const p = preview.pieces[i];
      if (!isSafeRailGridCoord(p.gx, p.gz)) continue;
      const gx = Math.round(p.gx) === 0 ? 0 : Math.round(p.gx);
      const gz = Math.round(p.gz) === 0 ? 0 : Math.round(p.gz);
      const elevated = Boolean(p.elevated);
      const dir16 = normalizeDir16(p.dir16);
      const curveEndDir16 =
        p.curveEndDir16 !== undefined && shortestDir16Diff(dir16, p.curveEndDir16) === 1
          ? normalizeDir16(p.curveEndDir16)
          : undefined;
      const canonKey = getCanonicalRailSegmentKey(gx, gz, dir16, elevated, curveEndDir16);
      if (this.canonicalSegmentKeys.has(canonKey) || this.ghostRails.has(canonKey)) continue;
      const kind = classifyRailPieceKind(dir16, curveEndDir16);
      this.ghostRails.set(canonKey, {
        gx,
        gz,
        dir16,
        elevated,
        kind,
        ...(curveEndDir16 !== undefined ? { curveEndDir16 } : {}),
        railCost: getRailPieceItemCost(kind),
      });
      added++;
    }

    if (added > 0) {
      this.ghostRevision++;
    }
    return added;
  }

  public removeGhostRailAt(gx: number, gz: number): boolean {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const rgx = Math.round(gx) === 0 ? 0 : Math.round(gx);
    const rgz = Math.round(gz) === 0 ? 0 : Math.round(gz);
    let removed = false;

    for (const [k, g] of this.ghostRails.entries()) {
      if (
        (g.gx === rgx && g.gz === rgz) ||
        distanceSqPointToRailPieceTiles(gx, gz, g.gx, g.gz, g.dir16, g.curveEndDir16) <= 1.6
      ) {
        this.ghostRails.delete(k);
        removed = true;
        break;
      }
    }
    if (!removed && this.ghostRamps.delete(tileKey2D(rgx, rgz))) removed = true;
    else if (!removed && this.ghostSupports.delete(tileKey2D(rgx, rgz))) removed = true;

    if (removed) {
      this.ghostRevision++;
    }
    return removed;
  }

  public clearAllRailGhosts(): number {
    const total = this.getTotalGhostCount();
    if (total === 0) return 0;
    this.ghostRails.clear();
    this.ghostRamps.clear();
    this.ghostSupports.clear();
    this.ghostRevision++;
    return total;
  }

  public materializeRailGhosts(budget: {
    freeBuild: boolean;
    rails: number;
    ramps: number;
    supports: number;
  }): { builtRails: number; builtRamps: number; builtSupports: number; consumedRailItems: number } {
    let remSupports = budget.freeBuild ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.floor(budget.supports));
    let remRamps = budget.freeBuild ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.floor(budget.ramps));
    let remRails = budget.freeBuild ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.floor(budget.rails));
    let builtSupports = 0;
    let builtRamps = 0;
    let builtRails = 0;
    let consumedRailItems = 0;

    // 1. Supports first (so elevated spans become supported)
    for (const [k, sp] of Array.from(this.ghostSupports.entries())) {
      if (remSupports <= 0) break;
      const placed = this.placeSupport(sp.gx, sp.gz);
      if (placed) {
        this.ghostSupports.delete(k);
        remSupports--;
        builtSupports++;
      }
    }

    // 2. Ramps next (also provide elevated anchor support)
    for (const [k, rp] of Array.from(this.ghostRamps.entries())) {
      if (remRamps <= 0) break;
      const placed = this.placeRamp(rp.gx, rp.gz, rp.dir16);
      if (placed) {
        this.ghostRamps.delete(k);
        remRamps--;
        builtRamps++;
      }
    }

    // 3. Ground and elevated rail pieces (deducting Factorio 2.1 authentic 1/2/3 rail cost)
    for (const [k, seg] of Array.from(this.ghostRails.entries())) {
      const pieceCost = getRailPieceItemCost(seg.kind);
      if (remRails < pieceCost) continue;
      const placed = this.placeRail(
        seg.gx,
        seg.gz,
        seg.dir16,
        seg.elevated,
        seg.kind,
        seg.curveEndDir16
      );
      if (placed) {
        this.ghostRails.delete(k);
        remRails -= pieceCost;
        builtRails++;
        consumedRailItems += pieceCost;
      }
    }

    if (builtSupports > 0 || builtRamps > 0 || builtRails > 0) {
      this.ghostRevision++;
    }
    return { builtRails, builtRamps, builtSupports, consumedRailItems };
  }

  // =========================================================================
  // Internal Topology Graph & BFS Signal Block Partitioning
  // =========================================================================

  private bumpTopology(): void {
    this.topologyRevision++;
  }

  private ensureTopologyBuilt(): void {
    if (this.graphBuiltRevision === this.topologyRevision) return;
    this.rebuildTopologyGraph();
    this.graphBuiltRevision = this.topologyRevision;
    this.recomputeBlockOccupancyAndSignals(null);
  }

  private rebuildTopologyGraph(): void {
    this.trackNodes.clear();
    this.signalBindings.clear();
    this.signalByEdgeKey.clear();
    this.blockedOneWayEdges.clear();
    this.stopBindings.clear();
    this.stopBindingsByNodeId.clear();
    this.reservedBlocks.clear();
    this.reservedBlocksByTrain.clear();

    const portBuckets = new Map<string, Array<{ node: TrackNodeRecord; port: 0 | 1 }>>();
    const registerPort = (gx: number, gz: number, elevated: boolean, node: TrackNodeRecord, port: 0 | 1) => {
      const k = tileKey(gx, gz, elevated);
      let list = portBuckets.get(k);
      if (!list) {
        list = [];
        portBuckets.set(k, list);
      }
      list.push({ node, port });
    };

    // 1. Register all Factorio 2.1 rail segments using exact Radius-13 template geometry
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const tpl = getRailPieceTemplate(seg.dir16, seg.curveEndDir16);
      const outDir = tpl.curveEndDir16 ?? tpl.dir16;
      const p1Gx = seg.gx + tpl.dgx;
      const p1Gz = seg.gz + tpl.dgz;
      const lengthMeters = tpl.arcLengthTiles * CAPYTORIO_TILE_SIZE;

      const node: TrackNodeRecord = {
        id: seg.id,
        isRamp: false,
        segment: seg,
        ramp: null,
        p0Gx: seg.gx,
        p0Gz: seg.gz,
        p0Elevated: seg.elevated,
        p0InDir16: tpl.dir16,
        p0OutDir16: oppositeDir16(tpl.dir16),
        p1Gx,
        p1Gz,
        p1Elevated: seg.elevated,
        p1InDir16: oppositeDir16(outDir),
        p1OutDir16: outDir,
        lengthMeters,
        fwdEdges: [],
        revEdges: [],
        crossingNodeIds: [],
        blockId: 0,
      };
      this.trackNodes.set(node.id, node);
      registerPort(node.p0Gx, node.p0Gz, node.p0Elevated, node, 0);
      registerPort(node.p1Gx, node.p1Gz, node.p1Elevated, node, 1);
    }

    // 2. Register all 4x16 rail ramps
    for (let i = 0; i < this.ramps.length; i++) {
      const ramp = this.ramps[i];
      const top = getRampElevatedTopGrid(ramp);
      const lengthMeters = CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE;
      const node: TrackNodeRecord = {
        id: ramp.id,
        isRamp: true,
        segment: null,
        ramp,
        p0Gx: ramp.gx,
        p0Gz: ramp.gz,
        p0Elevated: false,
        p0InDir16: ramp.dir16,
        p0OutDir16: oppositeDir16(ramp.dir16),
        p1Gx: top.gx,
        p1Gz: top.gz,
        p1Elevated: true,
        p1InDir16: oppositeDir16(ramp.dir16),
        p1OutDir16: ramp.dir16,
        lengthMeters,
        fwdEdges: [],
        revEdges: [],
        crossingNodeIds: [],
        blockId: 0,
      };
      this.trackNodes.set(node.id, node);
      registerPort(node.p0Gx, node.p0Gz, false, node, 0);
      registerPort(node.p1Gx, node.p1Gz, true, node, 1);
    }

    // 3. Connect directed edges at matching ports with exact Factorio 2.1 tangent match
    portBuckets.forEach((entries) => {
      for (let i = 0; i < entries.length; i++) {
        const a = entries[i];
        const aOutHeading = a.port === 1 ? a.node.p1OutDir16 : a.node.p0OutDir16;
        const aInHeading = a.port === 0 ? a.node.p0InDir16 : a.node.p1InDir16;
        const aEdgeList = a.port === 1 ? a.node.fwdEdges : a.node.revEdges;

        for (let j = 0; j < entries.length; j++) {
          if (i === j) continue;
          const b = entries[j];
          if (a.node.id === b.node.id) continue;
          const bInHeading = b.port === 0 ? b.node.p0InDir16 : b.node.p1InDir16;
          if (aOutHeading === bInHeading) {
            const toTravelDir: 1 | -1 = b.port === 0 ? 1 : -1;
            if (!aEdgeList.some((e) => e.toNodeId === b.node.id && e.toTravelDir === toTravelDir)) {
              aEdgeList.push({ toNodeId: b.node.id, toTravelDir });
            }
          } else if (
            aInHeading !== bInHeading &&
            aInHeading !== oppositeDir16(bInHeading)
          ) {
            // Non-collinear tracks meeting at the same even-grid vertex (e.g. 90-deg flat diamond
            // crossing or 45-deg X-crossing) physically overlap and MUST share a signal block.
            if (!a.node.crossingNodeIds.includes(b.node.id)) {
              a.node.crossingNodeIds.push(b.node.id);
            }
            if (!b.node.crossingNodeIds.includes(a.node.id)) {
              b.node.crossingNodeIds.push(a.node.id);
            }
          }
        }
      }
    });

    // 4. Register same-elevation geometric crossings (diamond, diagonal & curved crossovers share a signal block)
    const segCount = this.segments.length;
    for (let i = 0; i < segCount; i++) {
      const segA = this.segments[i];
      const nodeA = this.trackNodes.get(segA.id);
      if (!nodeA) continue;
      for (let j = i + 1; j < segCount; j++) {
        const segB = this.segments[j];
        if (segA.elevated !== segB.elevated) continue;
        if (
          doRailPiecesCross2D(
            segA.gx,
            segA.gz,
            segA.dir16,
            segA.curveEndDir16,
            segB.gx,
            segB.gz,
            segB.dir16,
            segB.curveEndDir16
          )
        ) {
          const nodeB = this.trackNodes.get(segB.id);
          if (!nodeB) continue;
          if (!nodeA.crossingNodeIds.includes(nodeB.id)) nodeA.crossingNodeIds.push(nodeB.id);
          if (!nodeB.crossingNodeIds.includes(nodeA.id)) nodeB.crossingNodeIds.push(nodeA.id);
        }
      }
    }

    // 4b. Register ground-layer crossings overlapping a rail_ramp's ground-level lower span (elevated rails stay isolated)
    for (let r = 0; r < this.ramps.length; r++) {
      const ramp = this.ramps[r];
      const rampNode = this.trackNodes.get(ramp.id);
      if (!rampNode) continue;
      for (let s = 0; s < segCount; s++) {
        const seg = this.segments[s];
        if (seg.elevated) continue;
        if (
          doRailRampAndGroundSegmentCross2D(
            ramp.gx,
            ramp.gz,
            ramp.dir16,
            seg.gx,
            seg.gz,
            seg.dir16,
            seg.curveEndDir16
          )
        ) {
          const segNode = this.trackNodes.get(seg.id);
          if (!segNode) continue;
          if (!rampNode.crossingNodeIds.includes(segNode.id)) rampNode.crossingNodeIds.push(segNode.id);
          if (!segNode.crossingNodeIds.includes(rampNode.id)) segNode.crossingNodeIds.push(rampNode.id);
        }
      }
    }

    // 5. Bind signals to ALL guarded track nodes entering the matched rail port (including curved & half-diagonal rails)
    const signalSplitEdges = new Set<string>();
    const undirEdgeKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const boundSignalPorts: Array<{
      binding: SignalBinding;
      portKey: string;
    }> = [];

    for (let i = 0; i < this.signals.length; i++) {
      const sig = this.signals[i];
      const match = this.findGuardedNodeForSignal(sig);
      if (!match) {
        sig.unbound = true;
        sig.color = 'red';
        continue;
      }
      sig.unbound = false;

      const { node, travelDir } = match;
      const portGx = travelDir === 1 ? node.p0Gx : node.p1Gx;
      const portGz = travelDir === 1 ? node.p0Gz : node.p1Gz;
      const portElev = travelDir === 1 ? node.p0Elevated : node.p1Elevated;
      const portKey = tileKey(portGx, portGz, portElev);
      const portEntries = portBuckets.get(portKey) ?? [];

      const fromNodeIds: number[] = [];
      const guardedEntries: Array<{ node: TrackNodeRecord; travelDir: 1 | -1 }> = [];

      for (let p = 0; p < portEntries.length; p++) {
        const entry = portEntries[p];
        const entryInHeading = entry.port === 0 ? entry.node.p0InDir16 : entry.node.p1InDir16;
        if (shortestDir16Diff(entryInHeading, sig.dir16) <= 1) {
          const tDir: 1 | -1 = entry.port === 0 ? 1 : -1;
          guardedEntries.push({ node: entry.node, travelDir: tDir });
          const entryPortEdges = tDir === 1 ? entry.node.revEdges : entry.node.fwdEdges;
          for (let k = 0; k < entryPortEdges.length; k++) {
            const prevId = entryPortEdges[k].toNodeId;
            if (!fromNodeIds.includes(prevId)) fromNodeIds.push(prevId);
            signalSplitEdges.add(undirEdgeKey(prevId, entry.node.id));
          }
        }
      }

      // Ensure the directly matched curved/straight node is always guarded even if signal sits near curve midpoint
      if (!guardedEntries.some((ge) => ge.node.id === node.id && ge.travelDir === travelDir)) {
        guardedEntries.push({ node, travelDir });
        const entryPortEdges = travelDir === 1 ? node.revEdges : node.fwdEdges;
        for (let k = 0; k < entryPortEdges.length; k++) {
          const prevId = entryPortEdges[k].toNodeId;
          if (!fromNodeIds.includes(prevId)) fromNodeIds.push(prevId);
          signalSplitEdges.add(undirEdgeKey(prevId, node.id));
        }
      }

      const binding: SignalBinding = {
        signal: sig,
        guardedNodeId: node.id,
        guardedTravelDir: travelDir,
        guardedEntries: guardedEntries.map((ge) => ({ nodeId: ge.node.id, travelDir: ge.travelDir })),
        fromNodeIds,
        guardedBlockId: 0,
      };
      this.signalBindings.set(sig.id, binding);
      boundSignalPorts.push({ binding, portKey });
      for (let g = 0; g < guardedEntries.length; g++) {
        const ge = guardedEntries[g];
        this.signalByEdgeKey.set(edgeStateKey(ge.node.id, ge.travelDir), binding);
      }
    }

    // 5b. Paired Bidirectional Signal Enforcement:
    // Any rail joint with a signal on only one side acts as a strict one-way no-entry barrier
    // against travel passing that signal on the LEFT, unless paired with an opposing signal.
    for (let i = 0; i < boundSignalPorts.length; i++) {
      const { binding, portKey } = boundSignalPorts[i];
      const oppHeading = oppositeDir16(binding.signal.dir16);
      const portEntries = portBuckets.get(portKey) ?? [];
      let foundOpposingJointEntry = false;
      for (let p = 0; p < portEntries.length; p++) {
        const entry = portEntries[p];
        const entryInHeading = entry.port === 0 ? entry.node.p0InDir16 : entry.node.p1InDir16;
        if (shortestDir16Diff(entryInHeading, oppHeading) <= 1) {
          foundOpposingJointEntry = true;
          const oppDir: 1 | -1 = entry.port === 0 ? 1 : -1;
          const oppKey = edgeStateKey(entry.node.id, oppDir);
          if (!this.signalByEdgeKey.has(oppKey)) {
            this.blockedOneWayEdges.add(oppKey);
          }
        }
      }
      if (!foundOpposingJointEntry) {
        // Standalone/mid-curve signal: block reverse traversal of the guarded node unless paired
        const revDir: 1 | -1 = binding.guardedTravelDir === 1 ? -1 : 1;
        const revKey = edgeStateKey(binding.guardedNodeId, revDir);
        if (!this.signalByEdgeKey.has(revKey)) {
          this.blockedOneWayEdges.add(revKey);
        }
      }
    }

    // 6. Partition contiguous Signal Blocks via BFS (strictly NOT crossing signal boundaries)
    let nextBlockId = 1;
    const queue: number[] = [];
    this.trackNodes.forEach((startNode) => {
      if (startNode.blockId !== 0) return;
      const bid = nextBlockId++;
      startNode.blockId = bid;
      queue.length = 0;
      queue.push(startNode.id);
      let head = 0;

      while (head < queue.length) {
        const currId = queue[head++];
        const curr = this.trackNodes.get(currId);
        if (!curr) continue;

        // Forward neighbors
        for (let k = 0; k < curr.fwdEdges.length; k++) {
          const nxtId = curr.fwdEdges[k].toNodeId;
          if (signalSplitEdges.has(undirEdgeKey(currId, nxtId))) continue;
          const nxt = this.trackNodes.get(nxtId);
          if (nxt && nxt.blockId === 0) {
            nxt.blockId = bid;
            queue.push(nxtId);
          }
        }
        // Reverse neighbors
        for (let k = 0; k < curr.revEdges.length; k++) {
          const nxtId = curr.revEdges[k].toNodeId;
          if (signalSplitEdges.has(undirEdgeKey(currId, nxtId))) continue;
          const nxt = this.trackNodes.get(nxtId);
          if (nxt && nxt.blockId === 0) {
            nxt.blockId = bid;
            queue.push(nxtId);
          }
        }
        // Same-elevation geometric crossing neighbors
        for (let k = 0; k < curr.crossingNodeIds.length; k++) {
          const nxtId = curr.crossingNodeIds[k];
          const nxt = this.trackNodes.get(nxtId);
          if (nxt && nxt.blockId === 0) {
            nxt.blockId = bid;
            queue.push(nxtId);
          }
        }
      }
    });

    this.blockCount = nextBlockId - 1;

    // Write computed blockIds back onto segments, ramps & signal bindings
    this.trackNodes.forEach((node) => {
      if (node.segment) node.segment.blockId = node.blockId;
      if (node.ramp) node.ramp.blockId = node.blockId;
    });

    this.signalBindings.forEach((binding) => {
      const guardedNode = this.trackNodes.get(binding.guardedNodeId);
      if (guardedNode) {
        (binding as { guardedBlockId: number }).guardedBlockId = guardedNode.blockId;
      }
    });

    // 7. Bind train stops to nearest compatible ground track node
    for (let i = 0; i < this.trainStops.length; i++) {
      const stop = this.trainStops[i];
      const match = this.findNodeForTrainStop(stop);
      if (!match) continue;
      const binding: TrainStopBinding = {
        stop,
        nodeId: match.node.id,
        travelDir: match.travelDir,
      };
      this.stopBindings.set(stop.id, binding);
      let list = this.stopBindingsByNodeId.get(match.node.id);
      if (!list) {
        list = [];
        this.stopBindingsByNodeId.set(match.node.id, list);
      }
      list.push(binding);
    }
  }

  private findGuardedNodeForSignal(
    sig: CapytorioRailSignalState
  ): { node: TrackNodeRecord; travelDir: 1 | -1 } | null {
    let bestNode: TrackNodeRecord | null = null;
    let bestDir: 1 | -1 = 1;
    let bestScore = 11.5;

    this.trackNodes.forEach((node) => {
      // Signals are strictly forbidden on sloped rail_ramp spans
      if (node.isRamp) return;
      if (node.p0Elevated !== sig.elevated) return;

      // Check Port 0 entry (travelDir = +1) — reject left-side; prefer strict right-side over legacy centerline
      if (
        shortestDir16Diff(node.p0InDir16, sig.dir16) <= 1 &&
        isPointOnRightSideOfRail(node.p0Gx, node.p0Gz, node.p0InDir16, sig.gx, sig.gz, true)
      ) {
        const dx = node.p0Gx - sig.gx;
        const dz = node.p0Gz - sig.gz;
        const dSq = dx * dx + dz * dz;
        if (dSq < 9.5) {
          const strictRight = isPointOnRightSideOfRail(
            node.p0Gx,
            node.p0Gz,
            node.p0InDir16,
            sig.gx,
            sig.gz,
            false
          );
          const score = dSq + (strictRight ? 0 : 2.0);
          if (score < bestScore) {
            bestScore = score;
            bestNode = node;
            bestDir = 1;
          }
        }
      }
      // Check Port 1 entry (travelDir = -1) — reject left-side; prefer strict right-side over legacy centerline
      if (
        shortestDir16Diff(node.p1InDir16, sig.dir16) <= 1 &&
        isPointOnRightSideOfRail(node.p1Gx, node.p1Gz, node.p1InDir16, sig.gx, sig.gz, true)
      ) {
        const dx = node.p1Gx - sig.gx;
        const dz = node.p1Gz - sig.gz;
        const dSq = dx * dx + dz * dz;
        if (dSq < 9.5) {
          const strictRight = isPointOnRightSideOfRail(
            node.p1Gx,
            node.p1Gz,
            node.p1InDir16,
            sig.gx,
            sig.gz,
            false
          );
          const score = dSq + (strictRight ? 0 : 2.0);
          if (score < bestScore) {
            bestScore = score;
            bestNode = node;
            bestDir = -1;
          }
        }
      }
      // Check Factorio 2.1 curve / half-diagonal right-hand signal attachment slots
      if (node.segment && (node.segment.curveEndDir16 !== undefined || node.segment.kind === 'half_diagonal')) {
        getRailPieceSignalSlots(
          node.segment.gx,
          node.segment.gz,
          node.segment.dir16,
          node.segment.curveEndDir16,
          SCRATCH_SIGNAL_SLOTS
        );
        for (let s = 0; s < SCRATCH_SIGNAL_SLOTS.length; s++) {
          const slot = SCRATCH_SIGNAL_SLOTS[s];
          if (shortestDir16Diff(slot.dir16, sig.dir16) > 1) continue;
          const dx = slot.relGx - sig.gx;
          const dz = slot.relGz - sig.gz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= 3.0 && dSq < bestScore) {
            bestScore = dSq;
            bestNode = node;
            bestDir = slot.travelDir;
          }
        }
      }
    });

    return bestNode ? { node: bestNode, travelDir: bestDir } : null;
  }

  private findNodeForTrainStop(
    stop: CapytorioTrainStopState
  ): { node: TrackNodeRecord; travelDir: 1 | -1 } | null {
    if (!this.findNodeForTrainStopInto(stop, this.nodeMatchScratch) || !this.nodeMatchScratch.node) {
      return null;
    }
    return { node: this.nodeMatchScratch.node, travelDir: this.nodeMatchScratch.travelDir };
  }

  private findNodeForTrainStopInto(
    stop: CapytorioTrainStopState,
    out: { node: TrackNodeRecord | null; travelDir: 1 | -1 }
  ): boolean {
    let bestNode: TrackNodeRecord | null = null;
    let bestDir: 1 | -1 = 1;
    let bestScore = 20.0;

    this.trackNodes.forEach((node) => {
      // Train stops bind strictly to straight, level, cardinal ground rails
      if (
        node.isRamp ||
        node.p0Elevated ||
        !node.segment ||
        node.segment.kind !== 'straight' ||
        !geomIsCardinalDir16(node.segment.dir16)
      ) {
        return;
      }
      const midGx = (node.p0Gx + node.p1Gx) * 0.5;
      const midGz = (node.p0Gz + node.p1Gz) * 0.5;

      const d0 = Math.min(
        (node.p0Gx - stop.gx) ** 2 + (node.p0Gz - stop.gz) ** 2,
        (midGx - stop.gx) ** 2 + (midGz - stop.gz) ** 2,
        (node.p1Gx - stop.gx) ** 2 + (node.p1Gz - stop.gz) ** 2
      );
      if (d0 >= 18.0) return;

      if (
        shortestDir16Diff(node.p0InDir16, stop.dir16) <= 1 &&
        isPointOnRightSideOfRail(midGx, midGz, node.p0InDir16, stop.gx, stop.gz, true)
      ) {
        const strictRight = isPointOnRightSideOfRail(
          midGx,
          midGz,
          node.p0InDir16,
          stop.gx,
          stop.gz,
          false
        );
        const score = d0 + (strictRight ? 0 : 2.0);
        if (score < bestScore) {
          bestScore = score;
          bestNode = node;
          bestDir = 1;
        }
      } else if (
        shortestDir16Diff(node.p1InDir16, stop.dir16) <= 1 &&
        isPointOnRightSideOfRail(midGx, midGz, node.p1InDir16, stop.gx, stop.gz, true)
      ) {
        const strictRight = isPointOnRightSideOfRail(
          midGx,
          midGz,
          node.p1InDir16,
          stop.gx,
          stop.gz,
          false
        );
        const score = d0 + (strictRight ? 0 : 2.0);
        if (score < bestScore) {
          bestScore = score;
          bestNode = node;
          bestDir = -1;
        }
      }
    });

    out.node = bestNode;
    out.travelDir = bestDir;
    return bestNode !== null;
  }

  // =========================================================================
  // Block Occupancy & Signal Color Evaluation
  // =========================================================================

  private rebuildOccupiedBlocks(): void {
    this.occupiedBlocks.clear();
    for (let t = 0; t < this.trains.length; t++) {
      const train = this.trains[t];
      const leadNode = this.trackNodes.get(train.currentSegmentId);
      if (leadNode && leadNode.blockId > 0) {
        this.occupiedBlocks.add(leadNode.blockId);
      }
      const carNodes = this.carNodeIdsByTrain.get(train.id);
      if (carNodes) {
        for (let i = 0; i < carNodes.length; i++) {
          const node = this.trackNodes.get(carNodes[i]);
          if (node && node.blockId > 0) {
            this.occupiedBlocks.add(node.blockId);
          }
        }
      }
    }
  }

  private recomputeBlockOccupancyAndSignals(_ctx: CapytorioRailStepContext | null): void {
    this.rebuildOccupiedBlocks();
    this.updateAllSignalColors();
  }

  private updateAllSignalColors(): void {
    // Pass 1: Evaluate all regular signals first
    for (let i = 0; i < this.signals.length; i++) {
      const sig = this.signals[i];
      if (sig.isChain) continue;
      const binding = this.signalBindings.get(sig.id);
      if (sig.circuitClosed || !binding || binding.guardedBlockId <= 0) {
        sig.color = 'red';
      } else if (this.occupiedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'red';
      } else if (this.reservedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'yellow';
      } else {
        sig.color = 'green';
      }
    }

    // Pass 2: Evaluate chain signals based on immediate block + downstream regular signal exits
    for (let i = 0; i < this.signals.length; i++) {
      const sig = this.signals[i];
      if (!sig.isChain) continue;
      const binding = this.signalBindings.get(sig.id);
      if (sig.circuitClosed || !binding || binding.guardedBlockId <= 0) {
        sig.color = 'red';
        continue;
      }
      if (this.occupiedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'red';
        continue;
      }
      if (this.reservedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'yellow';
        continue;
      }

      // BFS forward through guarded chain block(s) to find all downstream regular exit signals
      let totalExits = 0;
      let clearExits = 0;
      this.visitedStateSet.clear();
      SCRATCH_QUEUE_NODES.length = 0;
      SCRATCH_QUEUE_DIRS.length = 0;
      for (let g = 0; g < binding.guardedEntries.length; g++) {
        const ge = binding.guardedEntries[g];
        const sKey = edgeStateKey(ge.nodeId, ge.travelDir);
        if (!this.visitedStateSet.has(sKey)) {
          this.visitedStateSet.add(sKey);
          SCRATCH_QUEUE_NODES.push(ge.nodeId);
          SCRATCH_QUEUE_DIRS.push(ge.travelDir);
        }
      }

      let head = 0;
      let steps = 0;
      while (head < SCRATCH_QUEUE_NODES.length && steps < 256) {
        steps++;
        const nodeId = SCRATCH_QUEUE_NODES[head];
        const tDir = SCRATCH_QUEUE_DIRS[head];
        head++;
        const node = this.trackNodes.get(nodeId);
        if (!node) continue;

        const edges = tDir === 1 ? node.fwdEdges : node.revEdges;
        for (let e = 0; e < edges.length; e++) {
          const edge = edges[e];
          const stateKey = edgeStateKey(edge.toNodeId, edge.toTravelDir);
          if (this.blockedOneWayEdges.has(stateKey)) continue;
          const edgeSig = this.signalByEdgeKey.get(stateKey);
          if (edgeSig) {
            if (!edgeSig.signal.isChain) {
              totalExits++;
              if (edgeSig.signal.color === 'green') {
                clearExits++;
              }
              continue; // Stop at regular exit signal
            }
            // Downstream chain signal: if its immediate block is occupied/closed, this branch is blocked
            if (
              edgeSig.signal.circuitClosed ||
              edgeSig.guardedBlockId <= 0 ||
              this.occupiedBlocks.has(edgeSig.guardedBlockId) ||
              this.reservedBlocks.has(edgeSig.guardedBlockId)
            ) {
              totalExits++;
              continue;
            }
          }
          if (!this.visitedStateSet.has(stateKey)) {
            this.visitedStateSet.add(stateKey);
            SCRATCH_QUEUE_NODES.push(edge.toNodeId);
            SCRATCH_QUEUE_DIRS.push(edge.toTravelDir);
          }
        }
      }

      if (totalExits === 0) {
        sig.color = 'green';
      } else if (clearExits === 0) {
        sig.color = 'red';
      } else if (clearExits < totalExits) {
        sig.color = 'blue';
      } else {
        sig.color = 'green';
      }
    }
  }

  // =========================================================================
  // Train Step, Kinematics, Fuel, Braking, Chain Reservation & Automation
  // =========================================================================

  private stepSingleTrain(train: CapytorioTrainState, dt: number, ctx: CapytorioRailStepContext): void {
    if (train.cars.length === 0) {
      this.trainRoutes.delete(train.id);
      this.releaseTrainReservations(train.id);
      return;
    }

    // Increment inactivity timer whenever parked or waiting
    if (train.state === 'wait_station' || Math.abs(train.speedMps) < 0.05) {
      train.inactivityTimerSec += dt;
    }

    if (train.mode === 'manual') {
      train.parkedAtStopId = null;
      train.waitTimerSec = 0;
      train.inactivityTimerSec = 0;
      this.trainRoutes.delete(train.id);
      this.releaseTrainReservations(train.id);
      const throttle = train.manualThrottle ?? 0;
      this.stepTrainKinematics(train, dt, throttle, Number.POSITIVE_INFINITY, Boolean(ctx.freeBuildMode));
      train.state = Math.abs(train.speedMps) > 0.05 ? 'moving' : 'stopped';
      return;
    }

    // Automatic mode
    if (train.schedule.stops.length === 0) {
      // Check if an interrupt can fire even with empty static stops
      this.tryTriggerInterrupts(train, false, ctx);
      if (train.schedule.stops.length === 0) {
        train.parkedAtStopId = null;
        train.waitTimerSec = 0;
        train.inactivityTimerSec = 0;
        this.trainRoutes.delete(train.id);
        this.releaseTrainReservations(train.id);
        this.stepTrainKinematics(train, dt, 0, 0);
        train.state = 'stopped';
        return;
      }
    }

    if ((train.repathCooldownSec ?? 0) > 0) {
      train.repathCooldownSec = Math.max(0, (train.repathCooldownSec ?? 0) - dt);
    }

    if (train.currentStopIndex >= train.schedule.stops.length || train.currentStopIndex < 0) {
      train.currentStopIndex = 0;
    }

    // Waiting at station (or temporary coordinate rail stop)?
    if (train.state === 'wait_station') {
      const isTempCoordParked = train.parkedAtStopId != null && train.parkedAtStopId < 0;
      const parkedStop =
        !isTempCoordParked && train.parkedAtStopId != null
          ? this.stopById.get(train.parkedAtStopId)
          : undefined;
      const curStop = train.schedule.stops[train.currentStopIndex];
      const matchesTempCoord =
        isTempCoordParked &&
        curStop &&
        curStop.temporary === true &&
        curStop.targetRailSegmentId === -train.parkedAtStopId!;
      const matchesNamedStop =
        Boolean(parkedStop && curStop && curStop.stationName === parkedStop.name);

      if ((!matchesTempCoord && !matchesNamedStop) || !curStop) {
        // Defense-in-depth: stop was removed/missing or schedule moved away while parked — exit wait_station cleanly
        train.parkedAtStopId = null;
        train.holdForBotUpgrade = false;
        train.waitTimerSec = 0;
        train.inactivityTimerSec = 0;
        this.trainRoutes.delete(train.id);
        if (!parkedStop && curStop && curStop.temporary === true) {
          train.schedule.stops.splice(train.currentStopIndex, 1);
          train.activeInterruptId = null;
          train.resolvedWildcardStation = null;
          train.currentStopIndex =
            train.schedule.stops.length > 0 ? train.currentStopIndex % train.schedule.stops.length : 0;
        }
        train.state = train.schedule.stops.length > 0 ? 'moving' : 'stopped';
        if (train.schedule.stops.length === 0) {
          this.stepTrainKinematics(train, dt, 0, 0);
          return;
        }
      } else {
        train.waitTimerSec += dt;
        train.speedMps = 0;
        // FFF-442 Upgrade Planner hold: keep train parked at named stop while cars await worker bee swap
        this.syncTrainUpgradeHoldFlag(train);
        if (train.holdForBotUpgrade) {
          return;
        }
        if (this.evaluateWaitConditions(train, curStop.waitConditions, ctx)) {
          // Departing station!
          const wasTemporary = Boolean(curStop.temporary);
          if (wasTemporary) {
            train.schedule.stops.splice(train.currentStopIndex, 1);
            train.activeInterruptId = null;
            train.resolvedWildcardStation = null;
            if (train.schedule.stops.length > 0) {
              train.currentStopIndex = train.currentStopIndex % train.schedule.stops.length;
            } else {
              train.currentStopIndex = 0;
            }
          } else if (train.schedule.stops.length > 0) {
            train.currentStopIndex = (train.currentStopIndex + 1) % train.schedule.stops.length;
          }
          const departedStopId = isTempCoordParked ? null : train.parkedAtStopId;
          train.waitTimerSec = 0;
          train.inactivityTimerSec = 0;
          train.parkedAtStopId = null;
          train.holdForBotUpgrade = false;
          this.trainRoutes.delete(train.id);

          // Evaluate Factorio 2.0 interrupts before heading to next stop
          this.tryTriggerInterrupts(train, false, ctx, departedStopId);
          train.state = train.schedule.stops.length > 0 ? 'moving' : 'stopped';
        } else {
          return;
        }
      }
    }

    // Ensure train has a valid route to current schedule stop
    let route = this.trainRoutes.get(train.id);
    if (!route || route.builtAtRevision !== this.topologyRevision) {
      const nextScheduleStop = train.schedule.stops[train.currentStopIndex];
      if (!nextScheduleStop) {
        this.releaseTrainReservations(train.id);
        this.trainRoutes.delete(train.id);
        train.state = 'stopped';
        return;
      }
      route = this.computeAStarRouteForScheduleStop(train, nextScheduleStop, false) ?? undefined;
      if (route) {
        this.trainRoutes.set(train.id, route);
        // Align train travelDir with route's initial step if stopped
        if (route.steps.length > 0 && Math.abs(train.speedMps) < 0.1) {
          train.travelDir = route.steps[0].travelDir;
        }
      } else {
        // No path or destination at trainLimit -> try destination_full_or_no_path interrupt!
        const interrupted = this.tryTriggerInterrupts(train, true, ctx);
        if (interrupted) {
          route = this.trainRoutes.get(train.id);
          if (!route) {
            const intrStop = train.schedule.stops[train.currentStopIndex];
            route = intrStop ? (this.computeAStarRouteForScheduleStop(train, intrStop, false) ?? undefined) : undefined;
            if (route) {
              this.trainRoutes.set(train.id, route);
              if (route.steps.length > 0 && Math.abs(train.speedMps) < 0.1) {
                train.travelDir = route.steps[0].travelDir;
              }
            }
          }
        }
        if (!route) {
          this.trainRoutes.delete(train.id);
          this.releaseTrainReservations(train.id);
          this.stepTrainKinematics(train, dt, 0, 0);
          train.state = 'no_path';
          return;
        }
      }
    }

    // Compute distance remaining along route to destination stop and check ahead signals
    const distToTarget = this.computeRemainingRouteDistance(train, route);
    const brakingDecel = this.computeBrakingDecel(train);
    const brakingDist = (train.speedMps * train.speedMps) / (2 * brakingDecel);

    let signalCheck = this.checkAndReserveAheadSignals(
      train,
      route,
      Math.max(brakingDist + 6.0, 12.0),
      true
    );

    // Blue chain signal dynamic re-pathing: seek an alternate open platform / bypass lane
    if (signalCheck.blocked && signalCheck.blockedByBlueChain && (train.repathCooldownSec ?? 0) <= 0) {
      train.repathCooldownSec = 1.0;
      const curSchedStop = train.schedule.stops[train.currentStopIndex];
      if (curSchedStop) {
        const altRoute = this.computeAStarRouteForScheduleStop(train, curSchedStop, true);
        if (altRoute) {
          // Transactional probe (`commitOnBlocked = false`): never leak partial reservations if altRoute is blocked (L-6)
          const altCheck = this.checkAndReserveAheadSignals(
            train,
            altRoute,
            Math.max(brakingDist + 6.0, 12.0),
            false
          );
          if (!altCheck.blocked) {
            route = altRoute;
            this.trainRoutes.set(train.id, route);
            signalCheck = altCheck;
          }
        }
      }
    }

    if (distToTarget <= 1.25 && Math.abs(train.speedMps) <= 4.0) {
      // Arrived cleanly at Train Stop (or temporary coordinate stop)!
      train.speedMps = 0;
      train.state = 'wait_station';
      train.waitTimerSec = 0;
      train.inactivityTimerSec = 0;
      train.parkedAtStopId = route.targetStopId;
      this.trainRoutes.delete(train.id);
      this.releaseTrainReservations(train.id);
      this.syncTrainCarPoses(train);
      this.syncTrainUpgradeHoldFlag(train);
      return;
    }

    if (signalCheck.blocked) {
      train.state = 'wait_signal';
      this.stepTrainKinematics(train, dt, 0, signalCheck.stopDistanceMeters);
      return;
    }

    // Smooth deceleration into target stop when within braking distance
    if (distToTarget <= brakingDist + 2.5) {
      const desiredSpeed = Math.sqrt(Math.max(0, 2 * brakingDecel * Math.max(0, distToTarget - 0.5)));
      if (train.speedMps > desiredSpeed + 0.3) {
        this.stepTrainKinematics(train, dt, 0, distToTarget);
      } else {
        this.stepTrainKinematics(train, dt, 0.35, distToTarget);
      }
      train.state = 'moving';
      return;
    }

    // Cruise/accelerate forward along route
    this.stepTrainKinematics(train, dt, 1.0, distToTarget);
    train.state = Math.abs(train.speedMps) > 0.05 ? 'moving' : 'stopped';
  }

  private computeBrakingDecel(train: CapytorioTrainState): number {
    let totalMass = 0;
    let bestLocoSpeedMult = 1.0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      totalMass += car.kind === 'locomotive' ? 2000 : 1000;
      if (car.kind === 'locomotive') {
        const sMult = getRailQualityMaxSpeedMultiplier(car.quality);
        if (sMult > bestLocoSpeedMult) bestLocoSpeedMult = sMult;
      }
    }
    const safeMass = Math.max(1000, totalMass);
    const baseDecel = 10.0 + (train.cars.length * 4500) / safeMass;
    // Scale braking proportionally with locomotive max-speed quality so high-speed quality trains stop cleanly before signals/stops
    return baseDecel * bestLocoSpeedMult;
  }

  private stepTrainKinematics(
    train: CapytorioTrainState,
    dt: number,
    throttle: number,
    maxForwardMeters: number,
    freeBuildMode = false
  ): void {
    train.speedMps = clampTrainSpeedMps(train.speedMps);
    let totalMass = 0;
    let activeLocos = 0;
    let totalLocoPowerUnits = 0;
    let bestTopSpeedMult = 1.0;

    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      totalMass += car.kind === 'locomotive' ? 2000 : 1000;
      if (car.kind === 'locomotive') {
        const fueled = this.ensureLocomotiveFuel(
          car,
          Math.abs(throttle) > 0.01 ? dt : 0,
          freeBuildMode
        );
        if (fueled) {
          activeLocos++;
          const powerMult = getRailQualityLocomotivePowerMultiplier(car.quality);
          const speedMult = getRailQualityMaxSpeedMultiplier(car.quality);
          const bonus = getFuelBonus(car.activeFuelId);
          totalLocoPowerUnits += powerMult * bonus.accelMult;
          const combinedTopMult = speedMult * bonus.topSpeedMult;
          if (combinedTopMult > bestTopSpeedMult) bestTopSpeedMult = combinedTopMult;
        }
      }
    }

    const topSpeed = CAPYTORIO_TRAIN_BASE_TOP_SPEED_MPS * bestTopSpeedMult;
    const brakingDecel = this.computeBrakingDecel(train);

    if (throttle > 0.01 && activeLocos > 0) {
      if (train.speedMps < -0.25 && train.mode === 'manual') {
        // Braking from reverse to zero before accelerating forward
        train.speedMps = Math.min(0, train.speedMps + brakingDecel * 1.45 * dt);
      } else {
        // Tractive acceleration minus aerodynamic drag (stacks quality * fuel bonuses multiplicatively)
        const tractiveForce = totalLocoPowerUnits * 18000 * throttle;
        const drag = 0.0025 * train.speedMps * train.speedMps + 120;
        const accel = (tractiveForce - drag) / Math.max(1000, totalMass);
        train.speedMps = Math.min(topSpeed, Math.max(0, train.speedMps + accel * dt));
      }
    } else if (throttle < -0.01 && activeLocos > 0 && train.mode === 'manual') {
      if (train.speedMps > 0.25) {
        // Smooth brake to stop before engaging reverse
        train.speedMps = Math.max(0, train.speedMps - brakingDecel * 1.45 * dt);
      } else {
        const tractiveForce = totalLocoPowerUnits * 14000 * Math.abs(throttle);
        const accel = tractiveForce / Math.max(1000, totalMass);
        train.speedMps = Math.max(-topSpeed * 0.6, train.speedMps - accel * dt);
      }
    } else {
      // Smooth braking to stop
      if (train.speedMps > 0) {
        train.speedMps = Math.max(0, train.speedMps - brakingDecel * dt);
      } else if (train.speedMps < 0) {
        train.speedMps = Math.min(0, train.speedMps + brakingDecel * dt);
      }
    }

    const rawDelta = train.speedMps * dt;
    if (Math.abs(rawDelta) <= 1e-6) {
      this.syncTrainCarPoses(train);
      return;
    }

    let cappedDelta =
      rawDelta > 0
        ? Math.min(rawDelta, Math.max(0, maxForwardMeters))
        : rawDelta;
    if (rawDelta > 0 && cappedDelta < rawDelta - 1e-6) {
      train.speedMps =
        maxForwardMeters <= 1e-4
          ? 0
          : Math.min(train.speedMps, cappedDelta / Math.max(dt, 1e-4));
    }

    // Anti-overlap bumper stop in manual mode: halt cleanly at coupling distance before colliding
    if (train.mode === 'manual' && this.trains.length > 1) {
      if (this.wouldManualStepOverlapAnotherTrain(train, cappedDelta)) {
        cappedDelta = 0;
        train.speedMps = 0;
      }
    }

    if (Math.abs(cappedDelta) > 1e-6) {
      this.advanceTrainAlongTrack(train, cappedDelta);
    }
    this.syncTrainCarPoses(train);
  }

  private wouldManualStepOverlapAnotherTrain(
    train: CapytorioTrainState,
    signedDelta: number
  ): boolean {
    if (train.cars.length === 0 || Math.abs(signedDelta) <= 1e-6) return false;
    const movingFwd = signedDelta > 0;
    const endCar = movingFwd ? train.cars[0] : train.cars[train.cars.length - 1];
    const dirSign = movingFwd ? 1 : -1;
    const fx = -Math.sin(endCar.yaw) * dirSign;
    const fz = -Math.cos(endCar.yaw) * dirSign;
    const stepMag = Math.abs(signedDelta);
    const nextX = endCar.lx + fx * stepMag;
    const nextZ = endCar.lz + fz * stepMag;
    const minClearance = CAPYTORIO_CAR_SPACING_METERS * 0.94;
    const minClearanceSq = minClearance * minClearance;
    // Right-hand lateral unit vector perpendicular to endCar travel heading
    const rx = -fz;
    const rz = fx;
    const maxTrackCorridorLateralM = 3.2;
    const directBodyContactSq = 4.2 * 4.2;

    for (let t = 0; t < this.trains.length; t++) {
      const other = this.trains[t];
      if (other.id === train.id) continue;
      for (let c = 0; c < other.cars.length; c++) {
        const oc = other.cars[c];
        if (oc.elevated !== endCar.elevated) continue;
        const curDx = oc.lx - endCar.lx;
        const curDz = oc.lz - endCar.lz;
        const curDistSq = curDx * curDx + curDz * curDz;
        const nextDx = oc.lx - nextX;
        const nextDz = oc.lz - nextZ;
        const nextDistSq = nextDx * nextDx + nextDz * nextDz;
        // Ignore trains on adjacent parallel twin tracks (lateral offset > 3.2 m and outside body contact)
        const nextLateral = Math.abs(nextDx * rx + nextDz * rz);
        const nextForward = nextDx * fx + nextDz * fz;
        if (
          nextDistSq >= directBodyContactSq &&
          (nextLateral > maxTrackCorridorLateralM || nextForward < -2.5)
        ) {
          continue;
        }
        // Stop only if moving closer AND entering bumper clearance zone along the same corridor
        if (nextDistSq < curDistSq && nextDistSq < minClearanceSq) {
          return true;
        }
      }
    }
    return false;
  }

  private ensureLocomotiveFuel(
    car: CapytorioRollingStockCarState,
    burnDt: number,
    freeBuildMode = false
  ): boolean {
    let remaining = car.fuelEnergyRemainingMj ?? 0;
    const powerMult = getRailQualityLocomotivePowerMultiplier(car.quality);
    const energyNeeded = CAPYTORIO_LOCOMOTIVE_POWER_MW * powerMult * burnDt;

    if (remaining <= 0 && car.fuelInventory) {
      for (let i = 0; i < CAPYTORIO_FUEL_PRIORITY_ORDER.length; i++) {
        const fuelId = CAPYTORIO_FUEL_PRIORITY_ORDER[i];
        if (!isCapytorioChemicalFuelItem(fuelId)) continue;
        const count = car.fuelInventory[fuelId] ?? 0;
        if (count > 0) {
          const mj = getCapytorioFuelEnergyMj(fuelId);
          if (mj > 0) {
            if (count <= 1) delete car.fuelInventory[fuelId];
            else car.fuelInventory[fuelId] = count - 1;
            car.activeFuelId = fuelId;
            remaining = mj;
            break;
          }
        }
      }
    }

    if (remaining <= 0) {
      car.fuelEnergyRemainingMj = 0;
      return freeBuildMode;
    }

    car.fuelEnergyRemainingMj = Math.max(0, remaining - energyNeeded);
    return true;
  }

  private advanceTrainAlongTrack(train: CapytorioTrainState, signedMeters: number): void {
    const movingReverse = signedMeters < 0;
    let remaining = Math.abs(signedMeters);
    const route = this.trainRoutes.get(train.id);

    let guard = 0;
    while (remaining > 1e-5 && guard < 32) {
      guard++;
      const node = this.trackNodes.get(train.currentSegmentId);
      if (!node || node.lengthMeters <= 0) {
        train.speedMps = 0;
        break;
      }

      const effectiveDir: 1 | -1 = movingReverse
        ? (train.travelDir === 1 ? -1 : 1)
        : train.travelDir;

      const distToEnd = effectiveDir === 1
        ? (1 - train.segmentT) * node.lengthMeters
        : train.segmentT * node.lengthMeters;

      if (remaining < distToEnd) {
        const dtParam = remaining / node.lengthMeters;
        train.segmentT = effectiveDir === 1
          ? train.segmentT + dtParam
          : train.segmentT - dtParam;
        remaining = 0;
        break;
      }

      // Cross into next track node
      remaining -= distToEnd;
      let nextEdge: DirectedTrackEdge | null = null;

      if (route && !movingReverse && route.stepIndex + 1 < route.steps.length) {
        const planned = route.steps[route.stepIndex + 1];
        const edges = effectiveDir === 1 ? node.fwdEdges : node.revEdges;
        for (let k = 0; k < edges.length; k++) {
          if (edges[k].toNodeId === planned.nodeId && edges[k].toTravelDir === planned.travelDir) {
            nextEdge = edges[k];
            route.stepIndex++;
            break;
          }
        }
      }

      if (!nextEdge) {
        const edges = effectiveDir === 1 ? node.fwdEdges : node.revEdges;
        if (edges.length === 1) {
          nextEdge = edges[0];
        } else if (edges.length > 1) {
          nextEdge = this.pickManualJunctionEdge(
            node,
            effectiveDir,
            edges,
            train.mode === 'manual' ? (train.manualSteerBias ?? 0) : 0
          );
        }
      }

      if (!nextEdge) {
        // Reached end of track cleanly
        train.segmentT = effectiveDir === 1 ? 1 : 0;
        train.speedMps = 0;
        break;
      }

      train.currentSegmentId = nextEdge.toNodeId;
      if (!movingReverse) {
        train.travelDir = nextEdge.toTravelDir;
        train.segmentT = nextEdge.toTravelDir === 1 ? 0 : 1;
      } else {
        train.travelDir = nextEdge.toTravelDir === 1 ? -1 : 1;
        train.segmentT = nextEdge.toTravelDir === 1 ? 0 : 1;
      }
    }
  }

  private pickManualJunctionEdge(
    fromNode: TrackNodeRecord,
    effectiveDir: 1 | -1,
    edges: readonly DirectedTrackEdge[],
    bias: -1 | 0 | 1
  ): DirectedTrackEdge | null {
    if (edges.length === 0) return null;
    if (edges.length === 1) return edges[0];

    const exitT = effectiveDir === 1 ? 1 : 0;
    this.evaluateNodePose(fromNode, exitT, effectiveDir, SCRATCH_POSE);
    const inYaw = SCRATCH_POSE.yaw;
    const exitLx = SCRATCH_POSE.lx;
    const exitLz = SCRATCH_POSE.lz;

    let bestEdge = edges[0];
    let bestScore = bias === 0 ? Infinity : -Infinity;

    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      const candNode = this.trackNodes.get(edge.toNodeId);
      if (!candNode) continue;
      // Sample near far end of candidate segment so curved vs straight branches clearly separate
      const farT = edge.toTravelDir === 1 ? 0.9 : 0.1;
      this.evaluateNodePose(candNode, farT, edge.toTravelDir, SCRATCH_POSE_ALT);
      const dx = SCRATCH_POSE_ALT.lx - exitLx;
      const dz = SCRATCH_POSE_ALT.lz - exitLz;
      const chordYaw = dx * dx + dz * dz > 1e-4 ? Math.atan2(-dx, -dz) : SCRATCH_POSE_ALT.yaw;
      // Positive deltaYaw = Left turn (A), Negative deltaYaw = Right turn (D)
      const deltaYaw = normalizeSignedAngleRad(chordYaw - inYaw);

      if (bias < 0) {
        if (deltaYaw > bestScore) {
          bestScore = deltaYaw;
          bestEdge = edge;
        }
      } else if (bias > 0) {
        const rightness = -deltaYaw;
        if (rightness > bestScore) {
          bestScore = rightness;
          bestEdge = edge;
        }
      } else {
        const absDev = Math.abs(deltaYaw);
        if (absDev < bestScore) {
          bestScore = absDev;
          bestEdge = edge;
        }
      }
    }
    return bestEdge;
  }

  private isNodeStraightDockable(node: TrackNodeRecord, pitch: number, elevated: boolean): boolean {
    if (elevated || node.isRamp || Math.abs(pitch) > 1e-3) return false;
    return Boolean(
      node.segment &&
      node.segment.kind === 'straight' &&
      geomIsCardinalDir16(node.segment.dir16)
    );
  }

  private syncTrainCarPoses(train: CapytorioTrainState): void {
    let carNodes = this.carNodeIdsByTrain.get(train.id);
    if (!carNodes) {
      carNodes = [];
      this.carNodeIdsByTrain.set(train.id, carNodes);
    }
    carNodes.length = 0;

    const leadNode = this.trackNodes.get(train.currentSegmentId);
    if (!leadNode || train.cars.length === 0) return;

    carNodes.push(leadNode.id);
    let tailNodeId = leadNode.id;
    let tailTravelDir: 1 | -1 = train.travelDir;

    this.evaluateNodePose(leadNode, train.segmentT, train.travelDir, SCRATCH_POSE);
    const leadCar = train.cars[0];
    leadCar.lx = SCRATCH_POSE.lx;
    leadCar.ly = SCRATCH_POSE.ly;
    leadCar.lz = SCRATCH_POSE.lz;
    leadCar.yaw = SCRATCH_POSE.yaw;
    leadCar.pitch = SCRATCH_POSE.pitch;
    leadCar.elevated = SCRATCH_POSE.elevated;
    leadCar.dockableOnStraightRail = this.isNodeStraightDockable(
      leadNode,
      SCRATCH_POSE.pitch,
      SCRATCH_POSE.elevated
    );

    // Walk backward along track to place articulated trailing cars
    let cursorNode: TrackNodeRecord | undefined = leadNode;
    let cursorT = train.segmentT;
    let cursorDir: 1 | -1 = train.travelDir;

    for (let c = 1; c < train.cars.length; c++) {
      let backDist = CAPYTORIO_CAR_SPACING_METERS;
      let hopGuard = 0;
      while (backDist > 1e-4 && cursorNode && hopGuard < 16) {
        hopGuard++;
        const distToBack = cursorDir === 1
          ? cursorT * cursorNode.lengthMeters
          : (1 - cursorT) * cursorNode.lengthMeters;

        if (backDist <= distToBack) {
          const dtParam = backDist / cursorNode.lengthMeters;
          cursorT = cursorDir === 1 ? cursorT - dtParam : cursorT + dtParam;
          backDist = 0;
          break;
        }
        backDist -= distToBack;
        const backEdges = cursorDir === 1 ? cursorNode.revEdges : cursorNode.fwdEdges;
        if (backEdges.length === 0) {
          // Extrapolate smoothly behind track end
          this.evaluateNodePose(cursorNode, cursorDir === 1 ? 0 : 1, cursorDir, SCRATCH_POSE);
          const backFx = Math.sin(SCRATCH_POSE.yaw);
          const backFz = Math.cos(SCRATCH_POSE.yaw);
          const car = train.cars[c];
          car.lx = SCRATCH_POSE.lx + backFx * backDist;
          car.ly = SCRATCH_POSE.ly;
          car.lz = SCRATCH_POSE.lz + backFz * backDist;
          car.yaw = SCRATCH_POSE.yaw;
          car.pitch = 0;
          car.elevated = SCRATCH_POSE.elevated;
          car.dockableOnStraightRail = this.isNodeStraightDockable(
            cursorNode,
            0,
            SCRATCH_POSE.elevated
          );
          backDist = -1;
          break;
        }
        const prevEdge = backEdges[0];
        cursorNode = this.trackNodes.get(prevEdge.toNodeId);
        if (cursorNode && carNodes[carNodes.length - 1] !== cursorNode.id) {
          carNodes.push(cursorNode.id);
        }
        // Entering previous node backwards means forward travelDir is opposite of prevEdge.toTravelDir
        cursorDir = prevEdge.toTravelDir === 1 ? -1 : 1;
        cursorT = cursorDir === 1 ? 1 : 0;
      }

      if (backDist >= 0 && cursorNode) {
        this.evaluateNodePose(cursorNode, cursorT, cursorDir, SCRATCH_POSE);
        const car = train.cars[c];
        car.lx = SCRATCH_POSE.lx;
        car.ly = SCRATCH_POSE.ly;
        car.lz = SCRATCH_POSE.lz;
        car.yaw = SCRATCH_POSE.yaw;
        car.pitch = SCRATCH_POSE.pitch;
        car.elevated = SCRATCH_POSE.elevated;
        car.dockableOnStraightRail = this.isNodeStraightDockable(
          cursorNode,
          SCRATCH_POSE.pitch,
          SCRATCH_POSE.elevated
        );
        tailNodeId = cursorNode.id;
        tailTravelDir = cursorDir;
      }
    }

    let tailState = this.trainTailState.get(train.id);
    if (!tailState) {
      tailState = { nodeId: tailNodeId, travelDir: tailTravelDir };
      this.trainTailState.set(train.id, tailState);
    } else {
      tailState.nodeId = tailNodeId;
      tailState.travelDir = tailTravelDir;
    }
  }

  private evaluateNodePose(
    node: TrackNodeRecord,
    t: number,
    travelDir: 1 | -1,
    out: ScratchTrackPose
  ): void {
    const u = t < 0 ? 0 : t > 1 ? 1 : t;

    if (node.isRamp) {
      const x0 = node.p0Gx * CAPYTORIO_TILE_SIZE;
      const z0 = node.p0Gz * CAPYTORIO_TILE_SIZE;
      const x1 = node.p1Gx * CAPYTORIO_TILE_SIZE;
      const z1 = node.p1Gz * CAPYTORIO_TILE_SIZE;
      out.lx = x0 + (x1 - x0) * u;
      out.lz = z0 + (z1 - z0) * u;
      const rampDeltaY = CAPYTORIO_ELEVATED_RAIL_Y - CAPYTORIO_GROUND_RAIL_Y;
      const smoothU = 3 * u * u - 2 * u * u * u;
      out.ly = CAPYTORIO_GROUND_RAIL_Y + rampDeltaY * smoothU;
      const dx = (x1 - x0) * travelDir;
      const dz = (z1 - z0) * travelDir;
      out.yaw = Math.atan2(-dx, -dz);
      const dyDu = rampDeltaY * 6 * u * (1 - u) * travelDir;
      out.pitch = Math.atan2(dyDu, node.lengthMeters);
      out.elevated = u > 0.5;
      return;
    }

    if (node.segment) {
      evaluateRailPiecePose(
        node.p0Gx,
        node.p0Gz,
        node.segment.dir16,
        node.segment.curveEndDir16,
        u,
        travelDir,
        CAPYTORIO_TILE_SIZE,
        SCRATCH_POSE_2D
      );
      out.lx = SCRATCH_POSE_2D.lx;
      out.lz = SCRATCH_POSE_2D.lz;
      out.yaw = SCRATCH_POSE_2D.yaw;
    } else {
      const x0 = node.p0Gx * CAPYTORIO_TILE_SIZE;
      const z0 = node.p0Gz * CAPYTORIO_TILE_SIZE;
      const x1 = node.p1Gx * CAPYTORIO_TILE_SIZE;
      const z1 = node.p1Gz * CAPYTORIO_TILE_SIZE;
      out.lx = x0 + (x1 - x0) * u;
      out.lz = z0 + (z1 - z0) * u;
      const dx = (x1 - x0) * travelDir;
      const dz = (z1 - z0) * travelDir;
      out.yaw = Math.atan2(-dx, -dz);
    }

    out.ly = node.p0Elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y;
    out.pitch = 0;
    out.elevated = node.p0Elevated;
  }

  // =========================================================================
  // Signal Lookahead & Atomic Chain-Signal Reservation
  // =========================================================================

  private releaseTrainReservations(trainId: number): void {
    const held = this.reservedBlocksByTrain.get(trainId);
    if (!held) return;
    for (let i = 0; i < held.length; i++) {
      const bId = held[i];
      if (this.reservedBlocks.get(bId) === trainId) {
        this.reservedBlocks.delete(bId);
      }
    }
    held.length = 0;
    this.reservedBlocksByTrain.delete(trainId);
  }

  private setTrainReservations(trainId: number, blocks: readonly number[]): void {
    const prev = this.reservedBlocksByTrain.get(trainId);
    if (prev) {
      for (let i = 0; i < prev.length; i++) {
        const bId = prev[i];
        if (this.reservedBlocks.get(bId) === trainId) {
          this.reservedBlocks.delete(bId);
        }
      }
      prev.length = 0;
    }
    if (blocks.length === 0) {
      if (prev) this.reservedBlocksByTrain.delete(trainId);
      return;
    }
    const target = prev ?? [];
    for (let i = 0; i < blocks.length; i++) {
      const bId = blocks[i];
      this.reservedBlocks.set(bId, trainId);
      target.push(bId);
    }
    if (!prev) {
      this.reservedBlocksByTrain.set(trainId, target);
    }
  }

  private checkAndReserveAheadSignals(
    train: CapytorioTrainState,
    route: TrainRoutePlan,
    lookaheadMeters: number,
    commitOnBlocked: boolean = true
  ): ScratchSignalCheckResult {
    SCRATCH_SIGNAL_CHECK.blockedByBlueChain = false;
    this.pendingReserveScratch.length = 0;
    const currNode = this.trackNodes.get(train.currentSegmentId);
    if (!currNode) {
      if (commitOnBlocked) this.releaseTrainReservations(train.id);
      SCRATCH_SIGNAL_CHECK.blocked = false;
      SCRATCH_SIGNAL_CHECK.stopDistanceMeters = lookaheadMeters;
      return SCRATCH_SIGNAL_CHECK;
    }

    let distAccum = train.travelDir === 1
      ? (1 - train.segmentT) * currNode.lengthMeters
      : train.segmentT * currNode.lengthMeters;

    const currentBlockId = currNode.blockId;

    for (let idx = route.stepIndex + 1; idx < route.steps.length; idx++) {
      if (distAccum > lookaheadMeters) break;
      const step = route.steps[idx];
      const nextNode = this.trackNodes.get(step.nodeId);
      if (!nextNode) break;

      const stepEdgeKey = edgeStateKey(step.nodeId, step.travelDir);
      if (this.blockedOneWayEdges.has(stepEdgeKey)) {
        return this.finishBlockedSignalCheck(train.id, commitOnBlocked, Math.max(0, distAccum - 1.5), false);
      }

      const sigBinding = this.signalByEdgeKey.get(stepEdgeKey);
      if (sigBinding) {
        if (sigBinding.signal.circuitClosed) {
          return this.finishBlockedSignalCheck(train.id, commitOnBlocked, Math.max(0, distAccum - 1.5), false);
        }

        if (sigBinding.signal.isChain) {
          // Deadlock-free atomic chain reservation: collect all blocks through to & including the first regular exit block
          SCRATCH_CHAIN_BLOCKS.length = 0;
          let chainClear = true;
          let foundRegularExit = false;

          for (let j = idx; j < route.steps.length; j++) {
            const cStep = route.steps[j];
            const cNode = this.trackNodes.get(cStep.nodeId);
            if (!cNode) {
              chainClear = false;
              break;
            }
            const cEdgeKey = edgeStateKey(cStep.nodeId, cStep.travelDir);
            if (this.blockedOneWayEdges.has(cEdgeKey)) {
              chainClear = false;
              break;
            }
            const cSig = this.signalByEdgeKey.get(cEdgeKey);
            if (cSig && cSig.signal.circuitClosed) {
              chainClear = false;
              break;
            }
            const bId = cNode.blockId;
            if (bId > 0 && bId !== currentBlockId) {
              const resOwner = this.reservedBlocks.get(bId);
              if (this.occupiedBlocks.has(bId) || (resOwner !== undefined && resOwner !== train.id)) {
                chainClear = false;
                break;
              }
              if (!SCRATCH_CHAIN_BLOCKS.includes(bId)) {
                SCRATCH_CHAIN_BLOCKS.push(bId);
              }
            }
            if (j > idx && cSig && !cSig.signal.isChain) {
              foundRegularExit = true;
              break;
            }
          }

          if (!chainClear) {
            return this.finishBlockedSignalCheck(
              train.id,
              commitOnBlocked,
              Math.max(0, distAccum - 1.5),
              sigBinding.signal.color === 'blue'
            );
          }
          // Stage the entire chain + exit block for transactional commit
          for (let b = 0; b < SCRATCH_CHAIN_BLOCKS.length; b++) {
            const bId = SCRATCH_CHAIN_BLOCKS[b];
            if (!this.pendingReserveScratch.includes(bId)) {
              this.pendingReserveScratch.push(bId);
            }
          }
          if (foundRegularExit) {
            distAccum += nextNode.lengthMeters;
            continue;
          }
        } else {
          // Regular rail signal
          const bId = nextNode.blockId;
          if (bId > 0 && bId !== currentBlockId) {
            const resOwner = this.reservedBlocks.get(bId);
            if (this.occupiedBlocks.has(bId) || (resOwner !== undefined && resOwner !== train.id)) {
              return this.finishBlockedSignalCheck(train.id, commitOnBlocked, Math.max(0, distAccum - 1.5), false);
            }
            if (!this.pendingReserveScratch.includes(bId)) {
              this.pendingReserveScratch.push(bId);
            }
          }
        }
      }

      distAccum += nextNode.lengthMeters;
    }

    // All signals within lookahead are clear: atomically commit staged reservations
    this.setTrainReservations(train.id, this.pendingReserveScratch);
    this.pendingReserveScratch.length = 0;
    SCRATCH_SIGNAL_CHECK.blocked = false;
    SCRATCH_SIGNAL_CHECK.stopDistanceMeters = lookaheadMeters;
    return SCRATCH_SIGNAL_CHECK;
  }

  private finishBlockedSignalCheck(
    trainId: number,
    commitOnBlocked: boolean,
    stopDist: number,
    blueChain: boolean
  ): ScratchSignalCheckResult {
    if (commitOnBlocked) {
      this.setTrainReservations(trainId, this.pendingReserveScratch);
    }
    this.pendingReserveScratch.length = 0;
    SCRATCH_SIGNAL_CHECK.blocked = true;
    SCRATCH_SIGNAL_CHECK.blockedByBlueChain = blueChain;
    SCRATCH_SIGNAL_CHECK.stopDistanceMeters = stopDist;
    return SCRATCH_SIGNAL_CHECK;
  }

  // =========================================================================
  // Factorio 2.0 A* Directed Rail Pathfinder
  // =========================================================================

  private computeAStarRouteForScheduleStop(
    train: CapytorioTrainState,
    scheduleStop: CapytorioTrainScheduleStop,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    if (scheduleStop.targetRailSegmentId !== undefined) {
      return this.computeAStarRouteToSegment(train, scheduleStop.targetRailSegmentId, avoidBusyExits);
    }
    return this.computeAStarRoute(train, scheduleStop.stationName, avoidBusyExits);
  }

  private computeAStarRouteToSegment(
    train: CapytorioTrainState,
    targetSegmentId: number,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    const targetNode = this.trackNodes.get(targetSegmentId);
    if (!targetNode) return null;
    const goalKeyToStopId = new Map<string, number>();
    const sentinelId = -targetSegmentId;
    goalKeyToStopId.set(`${targetSegmentId}:1`, sentinelId);
    goalKeyToStopId.set(`${targetSegmentId}:-1`, sentinelId);
    const goalCoords = [{ gx: targetNode.p0Gx, gz: targetNode.p0Gz }];
    return this.runAStarSearch(train, '', goalKeyToStopId, goalCoords, avoidBusyExits);
  }

  private computeAStarRoute(
    train: CapytorioTrainState,
    targetStationName: string,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    // Collect candidate enabled stops with matching name and available trainLimit capacity
    const candidateStops: Array<{ binding: TrainStopBinding; priority: number }> = [];
    for (let i = 0; i < this.trainStops.length; i++) {
      const stop = this.trainStops[i];
      if (!this.isStopEffectivelyEnabled(stop)) continue;
      if (stop.name !== targetStationName) continue;

      const effLimit = this.getInternalStopEffectiveLimit(stop);
      if (effLimit === 0) continue; // Circuit train limit <= 0 blocks new dispatches
      if (effLimit > 0) {
        const assignedCount = this.countTrainsAssignedToStop(stop.id, train.id);
        if (assignedCount >= effLimit) continue;
      }

      const binding = this.stopBindings.get(stop.id);
      if (binding) {
        candidateStops.push({
          binding,
          priority: this.getTrainStopEffectivePriority(stop.id),
        });
      }
    }

    if (candidateStops.length === 0) return null;

    // Sort candidate stops by descending priority (Factorio 2.0: dispatch highest priority tier first)
    candidateStops.sort((a, b) => b.priority - a.priority);

    // Evaluate each distinct priority tier from highest to lowest; break ties within a tier by shortest A* cost
    let idx = 0;
    while (idx < candidateStops.length) {
      const tierPriority = candidateStops[idx].priority;
      const goalKeyToStopId = new Map<string, number>();
      const goalCoords: Array<{ gx: number; gz: number }> = [];
      while (idx < candidateStops.length && candidateStops[idx].priority === tierPriority) {
        const b = candidateStops[idx].binding;
        goalKeyToStopId.set(`${b.nodeId}:${b.travelDir}`, b.stop.id);
        goalCoords.push({ gx: b.stop.gx, gz: b.stop.gz });
        idx++;
      }

      const route = this.runAStarSearch(
        train,
        targetStationName,
        goalKeyToStopId,
        goalCoords,
        avoidBusyExits
      );
      if (route) return route;
    }

    return null;
  }

  private runAStarSearch(
    train: CapytorioTrainState,
    targetStationName: string,
    goalKeyToStopId: ReadonlyMap<string, number>,
    goalCoords: ReadonlyArray<{ gx: number; gz: number }>,
    avoidBusyExits: boolean
  ): TrainRoutePlan | null {
    const startNode = this.trackNodes.get(train.currentSegmentId);
    if (!startNode) return null;

    // Check if already at a candidate stop node
    const directGoal = goalKeyToStopId.get(`${train.currentSegmentId}:${train.travelDir}`);
    if (directGoal !== undefined) {
      return {
        targetStopId: directGoal,
        steps: [{ nodeId: train.currentSegmentId, travelDir: train.travelDir }],
        builtAtRevision: this.topologyRevision,
        stepIndex: 0,
      };
    }

    const startDirections: Array<1 | -1> =
      Math.abs(train.speedMps) < 0.25 && this.canTrainReverse(train)
        ? [train.travelDir, train.travelDir === 1 ? -1 : 1]
        : [train.travelDir];

    interface OpenItem {
      key: string;
      nodeId: number;
      travelDir: 1 | -1;
      g: number;
      f: number;
    }

    const gScore = new Map<string, number>();
    const parentMap = new Map<string, { prevKey: string | null; nodeId: number; travelDir: 1 | -1 }>();
    const openHeap: OpenItem[] = [];

    const heuristic = (nodeId: number): number => {
      const n = this.trackNodes.get(nodeId);
      if (!n) return 0;
      const nx = n.p0Gx * CAPYTORIO_TILE_SIZE;
      const nz = n.p0Gz * CAPYTORIO_TILE_SIZE;
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < goalCoords.length; i++) {
        const st = goalCoords[i];
        const d = Math.hypot(st.gx * CAPYTORIO_TILE_SIZE - nx, st.gz * CAPYTORIO_TILE_SIZE - nz);
        if (d < best) best = d;
      }
      return Number.isFinite(best) ? best : 0;
    };

    const pushOpen = (item: OpenItem) => {
      openHeap.push(item);
      let idx = openHeap.length - 1;
      while (idx > 0) {
        const parent = (idx - 1) >> 1;
        if (openHeap[parent].f <= openHeap[idx].f) break;
        const tmp = openHeap[parent];
        openHeap[parent] = openHeap[idx];
        openHeap[idx] = tmp;
        idx = parent;
      }
    };

    const popOpen = (): OpenItem | undefined => {
      if (openHeap.length === 0) return undefined;
      const top = openHeap[0];
      const last = openHeap.pop()!;
      if (openHeap.length > 0) {
        openHeap[0] = last;
        let idx = 0;
        const len = openHeap.length;
        while (true) {
          let smallest = idx;
          const l = idx * 2 + 1;
          const r = l + 1;
          if (l < len && openHeap[l].f < openHeap[smallest].f) smallest = l;
          if (r < len && openHeap[r].f < openHeap[smallest].f) smallest = r;
          if (smallest === idx) break;
          const tmp = openHeap[idx];
          openHeap[idx] = openHeap[smallest];
          openHeap[smallest] = tmp;
          idx = smallest;
        }
      }
      return top;
    };

    for (let i = 0; i < startDirections.length; i++) {
      const d = startDirections[i];
      const key = `${startNode.id}:${d}`;
      const startPenalty = d === train.travelDir ? 0 : 15;
      gScore.set(key, startPenalty);
      parentMap.set(key, { prevKey: null, nodeId: startNode.id, travelDir: d });
      pushOpen({ key, nodeId: startNode.id, travelDir: d, g: startPenalty, f: startPenalty + heuristic(startNode.id) });
    }

    let expansions = 0;
    const maxExpansions = 4096;

    while (openHeap.length > 0 && expansions < maxExpansions) {
      const curr = popOpen()!;
      expansions++;
      if (curr.g > (gScore.get(curr.key) ?? Number.POSITIVE_INFINITY) + 1e-6) continue;

      const matchedStopId = goalKeyToStopId.get(curr.key);
      if (matchedStopId !== undefined) {
        // Reconstruct path
        const steps: RouteStep[] = [];
        let cursorKey: string | null = curr.key;
        while (cursorKey) {
          const rec = parentMap.get(cursorKey);
          if (!rec) break;
          steps.push({ nodeId: rec.nodeId, travelDir: rec.travelDir });
          cursorKey = rec.prevKey;
        }
        steps.reverse();
        return {
          targetStopId: matchedStopId,
          steps,
          builtAtRevision: this.topologyRevision,
          stepIndex: 0,
        };
      }

      const currNode = this.trackNodes.get(curr.nodeId);
      if (!currNode) continue;
      const edges = curr.travelDir === 1 ? currNode.fwdEdges : currNode.revEdges;

      for (let e = 0; e < edges.length; e++) {
        const edge = edges[e];
        const nextEdgeKey = edgeStateKey(edge.toNodeId, edge.toTravelDir);
        // Strict unpaired opposing signal no-entry barrier
        if (this.blockedOneWayEdges.has(nextEdgeKey)) continue;

        const nextNode = this.trackNodes.get(edge.toNodeId);
        if (!nextNode) continue;

        let edgeCost = nextNode.lengthMeters;

        // Non-target Train Stop penalty (+2000m eq.)
        const stopsOnNext = this.stopBindingsByNodeId.get(nextNode.id);
        if (stopsOnNext) {
          for (let s = 0; s < stopsOnNext.length; s++) {
            const sb = stopsOnNext[s];
            if (sb.travelDir === edge.toTravelDir && sb.stop.name !== targetStationName) {
              edgeCost += 2000;
            }
          }
        }

        // Occupied or reserved block penalty (higher when dynamically re-pathing around a blue chain signal)
        if (nextNode.blockId > 0 && nextNode.blockId !== startNode.blockId) {
          if (this.occupiedBlocks.has(nextNode.blockId)) {
            edgeCost += avoidBusyExits ? 3500 : 500;
          } else {
            const resOwner = this.reservedBlocks.get(nextNode.blockId);
            if (resOwner !== undefined && resOwner !== train.id) {
              edgeCost += avoidBusyExits ? 3000 : 600;
            }
          }
        }

        // Circuit-closed or blocked red signal penalty
        const sigBinding = this.signalByEdgeKey.get(nextEdgeKey);
        if (sigBinding) {
          if (sigBinding.signal.circuitClosed) {
            edgeCost += avoidBusyExits ? 4000 : 1000;
          } else if (avoidBusyExits && !sigBinding.signal.isChain && sigBinding.signal.color !== 'green') {
            edgeCost += 2500;
          }
        }

        const nextKey = `${edge.toNodeId}:${edge.toTravelDir}`;
        const tentativeG = curr.g + edgeCost;
        if (tentativeG < (gScore.get(nextKey) ?? Number.POSITIVE_INFINITY)) {
          gScore.set(nextKey, tentativeG);
          parentMap.set(nextKey, { prevKey: curr.key, nodeId: edge.toNodeId, travelDir: edge.toTravelDir });
          pushOpen({
            key: nextKey,
            nodeId: edge.toNodeId,
            travelDir: edge.toTravelDir,
            g: tentativeG,
            f: tentativeG + heuristic(edge.toNodeId),
          });
        }
      }
    }

    return null;
  }

  private countTrainsAssignedToStop(stopId: number, excludeTrainId: number): number {
    let count = 0;
    for (let i = 0; i < this.trains.length; i++) {
      const t = this.trains[i];
      if (t.id === excludeTrainId) continue;
      if (t.mode !== 'automatic') continue;
      if (t.state === 'wait_station' && t.parkedAtStopId === stopId) {
        count++;
        continue;
      }
      if (t.state === 'no_path' || !this.trackNodes.has(t.currentSegmentId)) {
        continue;
      }
      const route = this.trainRoutes.get(t.id);
      if (route && route.targetStopId === stopId) {
        count++;
      }
    }
    return count;
  }

  private canTrainReverse(train: CapytorioTrainState): boolean {
    if (train.cars.length === 1 && train.cars[0].kind === 'locomotive') return true;
    for (let i = 0; i < train.cars.length; i++) {
      if (train.cars[i].kind === 'locomotive' && (train.cars[i].reversed || i === train.cars.length - 1)) {
        return true;
      }
    }
    return false;
  }

  private computeRemainingRouteDistance(train: CapytorioTrainState, route: TrainRoutePlan): number {
    const currNode = this.trackNodes.get(train.currentSegmentId);
    if (!currNode) return 0;

    if (route.stepIndex >= route.steps.length - 1) {
      // On target stop segment: directional distance remaining to t = 0.5
      const remainT = train.travelDir === 1
        ? Math.max(0, 0.5 - train.segmentT)
        : Math.max(0, train.segmentT - 0.5);
      return remainT * currNode.lengthMeters;
    }

    let dist = train.travelDir === 1
      ? (1 - train.segmentT) * currNode.lengthMeters
      : train.segmentT * currNode.lengthMeters;

    for (let i = route.stepIndex + 1; i < route.steps.length; i++) {
      const n = this.trackNodes.get(route.steps[i].nodeId);
      if (!n) continue;
      if (i === route.steps.length - 1) {
        dist += n.lengthMeters * 0.5;
      } else {
        dist += n.lengthMeters;
      }
    }
    return dist;
  }

  // =========================================================================
  // Wait Condition & Interrupt Evaluators (Factorio 2.0 Semantics)
  // =========================================================================

  private evaluateWaitConditions(
    train: CapytorioTrainState,
    conditions: readonly CapytorioTrainWaitCondition[],
    ctx: CapytorioRailStepContext
  ): boolean {
    if (conditions.length === 0) return true;

    // OR splits into disjunctive clauses; AND binds tightly inside each clause
    let clauseAllTrue = true;
    for (let i = 0; i < conditions.length; i++) {
      const cond = conditions[i];
      if (i > 0 && cond.compareType === 'OR') {
        if (clauseAllTrue) return true;
        clauseAllTrue = true;
      }
      if (clauseAllTrue) {
        if (!this.evaluateSingleWaitCondition(train, cond, ctx)) {
          clauseAllTrue = false;
        }
      }
    }
    return clauseAllTrue;
  }

  private evaluateSingleWaitCondition(
    train: CapytorioTrainState,
    cond: CapytorioTrainWaitCondition,
    ctx: CapytorioRailStepContext
  ): boolean {
    switch (cond.type) {
      case 'time_passed':
        return train.waitTimerSec >= (cond.seconds ?? 0);
      case 'inactivity':
        return train.inactivityTimerSec >= (cond.seconds ?? 5);
      case 'full_cargo':
        return this.isTrainCargoFull(train);
      case 'empty_cargo':
        return this.isTrainCargoEmpty(train);
      case 'item_count': {
        const total = cond.itemId ? this.getTrainItemCount(train, cond.itemId) : 0;
        return evaluateComparator(total, cond.comparator, cond.count ?? 0);
      }
      case 'fluid_count': {
        const total = cond.fluidId ? this.getTrainFluidCount(train, cond.fluidId) : 0;
        return evaluateComparator(total, cond.comparator, cond.count ?? 0);
      }
      case 'circuit_condition': {
        if (!cond.signalId || train.parkedAtStopId == null || !ctx.getCircuitSignalsForStop) {
          return false;
        }
        const signals = ctx.getCircuitSignalsForStop(train.parkedAtStopId);
        if (!signals) return false;
        const val = signals[cond.signalId] ?? 0;
        return evaluateComparator(val, cond.comparator, cond.count ?? 0);
      }
      default:
        return false;
    }
  }

  private tryTriggerInterrupts(
    train: CapytorioTrainState,
    noPathOrFull: boolean,
    ctx: CapytorioRailStepContext,
    departedStopId?: number | null
  ): boolean {
    const interrupts = train.schedule.interrupts;
    if (interrupts.length === 0) return false;

    for (let i = 0; i < interrupts.length; i++) {
      const intr = interrupts[i];
      if (intr.enabled === false) continue;
      if (train.activeInterruptId === intr.id) continue;

      let resolvedStation: string | null = null;

      switch (intr.triggerType) {
        case 'fuel_low': {
          const threshold = intr.threshold ?? 10;
          if (this.isAnyLocomotiveFuelLow(train, threshold)) {
            resolvedStation = intr.targetStationPattern;
          }
          break;
        }
        case 'cargo_empty': {
          if (this.isTrainCargoEmpty(train)) {
            resolvedStation = intr.targetStationPattern;
          }
          break;
        }
        case 'cargo_full': {
          if (this.isTrainCargoFull(train)) {
            resolvedStation = intr.targetStationPattern;
          }
          break;
        }
        case 'item_count': {
          if (intr.itemId) {
            const total = this.getTrainItemCount(train, intr.itemId);
            if (evaluateComparator(total, intr.comparator ?? '>=', intr.threshold ?? 0)) {
              resolvedStation = intr.targetStationPattern;
            }
          }
          break;
        }
        case 'fluid_count': {
          if (intr.fluidId) {
            const total = this.getTrainFluidCount(train, intr.fluidId);
            if (evaluateComparator(total, intr.comparator ?? '>=', intr.threshold ?? 0)) {
              resolvedStation = intr.targetStationPattern;
            }
          }
          break;
        }
        case 'destination_full_or_no_path': {
          if (noPathOrFull) {
            resolvedStation = intr.targetStationPattern;
          }
          break;
        }
        case 'circuit_condition': {
          const circuitStopId = departedStopId ?? train.parkedAtStopId;
          if (intr.signalId && circuitStopId != null && ctx.getCircuitSignalsForStop) {
            const vals = ctx.getCircuitSignalsForStop(circuitStopId);
            if (vals) {
              const val = vals[intr.signalId] ?? 0;
              if (evaluateComparator(val, intr.comparator ?? '>', intr.threshold ?? 0)) {
                resolvedStation = intr.targetStationPattern;
              }
            }
          }
          break;
        }
        case 'any_item_wildcard': {
          const domItem = this.findDominantCargoItem(train);
          if (domItem) {
            const candidate = intr.targetStationPattern.replace(/\[item\]/g, domItem);
            if (this.hasEnabledStationNamed(candidate)) {
              resolvedStation = candidate;
            }
          }
          break;
        }
        case 'any_fluid_wildcard': {
          const domFluid = this.findDominantFluid(train);
          if (domFluid) {
            const candidate = intr.targetStationPattern.replace(/\[fluid\]/g, domFluid);
            if (this.hasEnabledStationNamed(candidate)) {
              resolvedStation = candidate;
            }
          }
          break;
        }
      }

      if (resolvedStation && this.hasEnabledStationNamed(resolvedStation)) {
        // Never stack duplicate temporary stops targeting the same station
        let hasDuplicateTempStop = false;
        for (let s = 0; s < train.schedule.stops.length; s++) {
          const existingStop = train.schedule.stops[s];
          if (existingStop.temporary === true && existingStop.stationName === resolvedStation) {
            hasDuplicateTempStop = true;
            break;
          }
        }
        if (hasDuplicateTempStop) continue;

        // Verify the interrupt target is actually routable (respects connectivity & trainLimit)
        const candidateRoute = this.computeAStarRoute(train, resolvedStation);
        if (!candidateRoute) continue;

        const tempStop: CapytorioTrainScheduleStop = {
          stationName: resolvedStation,
          waitConditions: intr.waitConditions.map(cloneWaitCondition),
          temporary: true,
        };
        const currentStop = train.schedule.stops[train.currentStopIndex];
        if (currentStop && currentStop.temporary === true) {
          // Replace the current temporary interrupt stop in-place instead of stacking endlessly
          train.schedule.stops[train.currentStopIndex] = tempStop;
        } else {
          const insertIdx = Math.max(0, Math.min(train.currentStopIndex, train.schedule.stops.length));
          train.schedule.stops.splice(insertIdx, 0, tempStop);
          train.currentStopIndex = insertIdx;
        }
        train.activeInterruptId = intr.id;
        train.resolvedWildcardStation = resolvedStation;
        this.trainRoutes.set(train.id, candidateRoute);
        if (candidateRoute.steps.length > 0 && Math.abs(train.speedMps) < 0.1) {
          train.travelDir = candidateRoute.steps[0].travelDir;
        }
        return true;
      }
    }

    return false;
  }

  private hasEnabledStationNamed(name: string): boolean {
    for (let i = 0; i < this.trainStops.length; i++) {
      const s = this.trainStops[i];
      if (this.isStopEffectivelyEnabled(s) && s.name === name) return true;
    }
    return false;
  }

  private isAnyLocomotiveFuelLow(train: CapytorioTrainState, threshold: number): boolean {
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind !== 'locomotive') continue;
      let totalFuelItems = 0;
      const inv = car.fuelInventory;
      if (inv) {
        for (const key in inv) {
          totalFuelItems += inv[key as CapytorioItemId] ?? 0;
        }
      }
      if (totalFuelItems < threshold) return true;
    }
    return false;
  }

  private findDominantCargoItem(train: CapytorioTrainState): CapytorioItemId | null {
    let bestItem: CapytorioItemId | null = null;
    let bestCount = 0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      const inv = car.cargoInventory;
      if (car.kind !== 'cargo_wagon' || !inv) continue;
      for (const key in inv) {
        const item = key as CapytorioItemId;
        const count = inv[item] ?? 0;
        if (count > bestCount) {
          bestCount = count;
          bestItem = item;
        }
      }
    }
    return bestItem;
  }

  private findDominantFluid(train: CapytorioTrainState): CapytorioFluidId | null {
    let bestFluid: CapytorioFluidId | null = null;
    let bestAmt = 0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind !== 'fluid_wagon') continue;
      const amt = car.fluidAmount ?? 0;
      if (car.fluidId && amt > bestAmt) {
        bestAmt = amt;
        bestFluid = car.fluidId;
      }
    }
    return bestFluid;
  }

  private isTrainCargoFull(train: CapytorioTrainState): boolean {
    let hasWagon = false;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind === 'cargo_wagon') {
        hasWagon = true;
        const usable = this.getUsableCargoSlots(car);
        if (usable <= 0) continue;
        const usedSlots = this.countUsedCargoSlots(car);
        if (usedSlots < usable) return false;
        // Also check that every existing item stack is full to stack size
        const inv = car.cargoInventory;
        if (inv) {
          for (const key in inv) {
            const item = key as CapytorioItemId;
            const amt = inv[item] ?? 0;
            if (amt <= 0) continue;
            const stack = getCapytorioItemStackSize(item);
            if (amt % stack !== 0) return false;
          }
        }
      } else if (car.kind === 'fluid_wagon') {
        hasWagon = true;
        if ((car.fluidAmount ?? 0) < this.getFluidWagonCapacity(car) - 1e-3) {
          return false;
        }
      }
    }
    return hasWagon;
  }

  private isTrainCargoEmpty(train: CapytorioTrainState): boolean {
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      const inv = car.cargoInventory;
      if (car.kind === 'cargo_wagon' && inv) {
        for (const key in inv) {
          if ((inv[key as CapytorioItemId] ?? 0) > 0) return false;
        }
      } else if (car.kind === 'fluid_wagon') {
        if ((car.fluidAmount ?? 0) > 1e-3) return false;
      }
    }
    return true;
  }

  private getTrainItemCount(train: CapytorioTrainState, itemId: CapytorioItemId): number {
    let total = 0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind === 'cargo_wagon' && car.cargoInventory) {
        total += car.cargoInventory[itemId] ?? 0;
      }
    }
    return total;
  }

  private getTrainFluidCount(train: CapytorioTrainState, fluidId: CapytorioFluidId): number {
    let total = 0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind === 'fluid_wagon' && car.fluidId === fluidId) {
        total += car.fluidAmount ?? 0;
      }
    }
    return total;
  }

  // =========================================================================
  // Cargo Slot & Coupling Helpers
  // =========================================================================

  private getUsableCargoSlots(car: CapytorioRollingStockCarState): number {
    const maxSlots = this.getCargoWagonMaxSlots(car);
    if (car.cargoSlotLimit === null || car.cargoSlotLimit === undefined) {
      return maxSlots;
    }
    return Math.max(0, Math.min(maxSlots, Math.floor(car.cargoSlotLimit)));
  }

  private countUsedCargoSlots(car: CapytorioRollingStockCarState): number {
    const inv = car.cargoInventory;
    if (!inv) return 0;
    let slots = 0;
    for (const key in inv) {
      const item = key as CapytorioItemId;
      const count = inv[item] ?? 0;
      if (count > 0) {
        slots += Math.ceil(count / getCapytorioItemStackSize(item));
      }
    }
    return slots;
  }

  private computeMaxInsertableForItem(
    car: CapytorioRollingStockCarState,
    itemId: CapytorioItemId,
    usableSlots: number,
    stackSize: number,
    filters: readonly (CapytorioItemId | null)[]
  ): number {
    const inv = car.cargoInventory ?? EMPTY_CARGO_INVENTORY;
    let filteredSlotsForItem = 0;
    let totalFilteredSlots = 0;
    for (let i = 0; i < usableSlots; i++) {
      const f = filters[i];
      if (f) {
        totalFilteredSlots++;
        if (f === itemId) filteredSlotsForItem++;
      }
    }

    const currentForItem = inv[itemId] ?? 0;

    // If all usable slots are filtered and none match this item, reject
    const unfilteredSlots = usableSlots - totalFilteredSlots;
    if (filteredSlotsForItem === 0 && unfilteredSlots <= 0) {
      return 0;
    }

    // Count slots consumed by OTHER items on unfiltered slots
    let otherSlotsUsedOnUnfiltered = 0;
    for (const key in inv) {
      const other = key as CapytorioItemId;
      if (other === itemId) continue;
      const amt = inv[other] ?? 0;
      if (amt <= 0) continue;
      const neededSlots = Math.ceil(amt / getCapytorioItemStackSize(other));
      let otherFiltered = 0;
      for (let s = 0; s < usableSlots; s++) {
        if (filters[s] === other) otherFiltered++;
      }
      otherSlotsUsedOnUnfiltered += Math.max(0, neededSlots - otherFiltered);
    }

    const availableSlotsForThisItem =
      filteredSlotsForItem + Math.max(0, unfilteredSlots - otherSlotsUsedOnUnfiltered);
    const maxTotalItems = availableSlotsForThisItem * stackSize;
    return Math.max(0, maxTotalItems - currentForItem);
  }

  private findNearestSegmentForPlacement(
    gx: number,
    gz: number,
    elevated: boolean
  ): CapytorioRailSegmentState | null {
    const exact = this.getSegmentAt(gx, gz, elevated);
    if (exact) return exact;

    let best: CapytorioRailSegmentState | null = null;
    let bestDistSq = 9.0;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (seg.elevated !== elevated) continue;
      const dx = seg.gx - gx;
      const dz = seg.gz - gz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = seg;
      }
    }
    return best;
  }

  private findCouplingCandidateTrain(
    anchorNodeId: number,
    lx: number,
    lz: number
  ): { train: CapytorioTrainState; end: 'head' | 'tail' } | null {
    const maxCoupleDistSq = 24.0 * 24.0; // ~9.6 tiles (car spacing 17.5m + generous margin)
    const maxTrackDistMeters = 28.0; // Directed non-reversing track distance from head/tail port
    let best: { train: CapytorioTrainState; end: 'head' | 'tail' } | null = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.trains.length; i++) {
      const train = this.trains[i];
      if (train.cars.length === 0) continue;
      const headCar = train.cars[0];
      const tailCar = train.cars[train.cars.length - 1];
      const dHeadSq = (headCar.lx - lx) ** 2 + (headCar.lz - lz) ** 2;
      const dTailSq = (tailCar.lx - lx) ** 2 + (tailCar.lz - lz) ** 2;

      const tailState = this.trainTailState.get(train.id);
      const tailNodeId = tailState ? tailState.nodeId : train.currentSegmentId;
      const tailBackDir: 1 | -1 = (tailState ? tailState.travelDir : train.travelDir) === 1 ? -1 : 1;

      const headReachable =
        dHeadSq <= maxCoupleDistSq &&
        this.isNodeReachableDirected(
          train.currentSegmentId,
          train.travelDir,
          anchorNodeId,
          maxTrackDistMeters
        );
      const tailReachable =
        dTailSq <= maxCoupleDistSq &&
        this.isNodeReachableDirected(
          tailNodeId,
          tailBackDir,
          anchorNodeId,
          maxTrackDistMeters
        );

      if (headReachable && tailReachable) {
        if (train.cars.length === 1) {
          // Single-car consist: decide head vs tail by dot product with its forward heading
          const fx = -Math.sin(headCar.yaw);
          const fz = -Math.cos(headCar.yaw);
          const dot = (lx - headCar.lx) * fx + (lz - headCar.lz) * fz;
          const end: 'head' | 'tail' = dot >= 0 ? 'head' : 'tail';
          if (dHeadSq < bestDistSq) {
            bestDistSq = dHeadSq;
            best = { train, end };
          }
        } else if (dHeadSq < dTailSq && dHeadSq < bestDistSq) {
          bestDistSq = dHeadSq;
          best = { train, end: 'head' };
        } else if (dTailSq < bestDistSq) {
          bestDistSq = dTailSq;
          best = { train, end: 'tail' };
        }
      } else if (headReachable && dHeadSq < bestDistSq) {
        bestDistSq = dHeadSq;
        best = { train, end: 'head' };
      } else if (tailReachable && dTailSq < bestDistSq) {
        bestDistSq = dTailSq;
        best = { train, end: 'tail' };
      }
    }
    return best;
  }

  private isNodeReachableDirected(
    startNodeId: number,
    startDir: 1 | -1,
    targetNodeId: number,
    maxTrackDistMeters: number
  ): boolean {
    if (startNodeId === targetNodeId) return true;
    const bestDist = new Map<number, number>();
    const startKey = edgeStateKey(startNodeId, startDir);
    bestDist.set(startKey, 0);
    const queue: Array<{ nodeId: number; dir: 1 | -1; dist: number }> = [
      { nodeId: startNodeId, dir: startDir, dist: 0 },
    ];
    let head = 0;
    let hops = 0;

    while (head < queue.length && hops < 64) {
      hops++;
      const cur = queue[head++];
      const node = this.trackNodes.get(cur.nodeId);
      if (!node) continue;
      const edges = cur.dir === 1 ? node.fwdEdges : node.revEdges;
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        const nextNode = this.trackNodes.get(edge.toNodeId);
        if (!nextNode) continue;
        const nextDist = cur.dist + nextNode.lengthMeters;
        if (edge.toNodeId === targetNodeId && cur.dist <= maxTrackDistMeters) {
          return true;
        }
        if (nextDist > maxTrackDistMeters) continue;
        const nextKey = edgeStateKey(edge.toNodeId, edge.toTravelDir);
        const prevBest = bestDist.get(nextKey);
        if (prevBest === undefined || nextDist < prevBest) {
          bestDist.set(nextKey, nextDist);
          queue.push({ nodeId: edge.toNodeId, dir: edge.toTravelDir, dist: nextDist });
        }
      }
    }
    return false;
  }

  private findParkedWagonByKindAt(
    kind: 'cargo_wagon' | 'fluid_wagon' | 'locomotive' | 'artillery_wagon',
    gx: number,
    gz: number,
    out?: CapytorioParkedWagonMatch
  ): CapytorioParkedWagonMatch | null {
    const targetLx = gx * CAPYTORIO_TILE_SIZE;
    const targetLz = gz * CAPYTORIO_TILE_SIZE;
    // Wagon body is 6 tiles (15m) long, 2 tiles (5m) wide; allow inserter/pump alignment reach
    const maxLongitudinal = 8.5;
    const maxLateral = 4.2;

    for (let t = 0; t < this.trains.length; t++) {
      const train = this.trains[t];
      if (Math.abs(train.speedMps) > 0.15) continue;
      for (let c = 0; c < train.cars.length; c++) {
        const car = train.cars[c];
        if (car.kind !== kind || car.elevated || car.dockableOnStraightRail !== true) continue;
        const dx = targetLx - car.lx;
        const dz = targetLz - car.lz;
        const fx = -Math.sin(car.yaw);
        const fz = -Math.cos(car.yaw);
        const rx = Math.cos(car.yaw);
        const rz = -Math.sin(car.yaw);
        const along = Math.abs(dx * fx + dz * fz);
        const across = Math.abs(dx * rx + dz * rz);
        if (along <= maxLongitudinal && across <= maxLateral) {
          if (out) {
            out.train = train;
            out.car = car;
            return out;
          }
          return { train, car };
        }
      }
    }
    return null;
  }

  // =========================================================================
  // Non-Lethal Playful Train-Capybara Contact
  // =========================================================================

  private getBoopCooldown(trainId: number): number {
    for (let i = 0; i < this.boopCooldownTrainIds.length; i++) {
      if (this.boopCooldownTrainIds[i] === trainId) {
        return this.boopCooldownRemainingSec[i];
      }
    }
    return 0;
  }

  private setBoopCooldown(trainId: number, sec: number): void {
    for (let i = 0; i < this.boopCooldownTrainIds.length; i++) {
      if (this.boopCooldownTrainIds[i] === trainId) {
        this.boopCooldownRemainingSec[i] = sec;
        return;
      }
    }
    this.boopCooldownTrainIds.push(trainId);
    this.boopCooldownRemainingSec.push(sec);
  }

  private removeBoopCooldown(trainId: number): void {
    for (let i = 0; i < this.boopCooldownTrainIds.length; i++) {
      if (this.boopCooldownTrainIds[i] === trainId) {
        const last = this.boopCooldownTrainIds.length - 1;
        if (i !== last) {
          this.boopCooldownTrainIds[i] = this.boopCooldownTrainIds[last];
          this.boopCooldownRemainingSec[i] = this.boopCooldownRemainingSec[last];
        }
        this.boopCooldownTrainIds.pop();
        this.boopCooldownRemainingSec.pop();
        return;
      }
    }
  }

  private checkHeroBoopContacts(ctx: CapytorioRailStepContext): void {
    const halfLength = CAPYTORIO_CAR_LENGTH_METERS * 0.5 + 1.0;
    const halfWidth = CAPYTORIO_TRAIN_BOOP_RADIUS_METERS;

    for (let t = 0; t < this.trains.length; t++) {
      const train = this.trains[t];
      if (Math.abs(train.speedMps) <= 0.5) continue;
      if (this.getBoopCooldown(train.id) > 0) continue;

      for (let c = 0; c < train.cars.length; c++) {
        const car = train.cars[c];
        if (car.elevated || car.ly > 1.8) continue;

        const dx = ctx.heroLx - car.lx;
        const dz = ctx.heroLz - car.lz;
        const fx = -Math.sin(car.yaw);
        const fz = -Math.cos(car.yaw);
        const rx = Math.cos(car.yaw);
        const rz = -Math.sin(car.yaw);

        const along = dx * fx + dz * fz;
        const across = dx * rx + dz * rz;

        if (Math.abs(along) <= halfLength && Math.abs(across) <= halfWidth) {
          // Lateral push cleanly perpendicular to track centerline away from train
          const sideSign = across >= 0 ? 1 : -1;
          const pushMagnitude = 6.5;
          const pushX = rx * sideSign * pushMagnitude;
          const pushZ = rz * sideSign * pushMagnitude;

          this.setBoopCooldown(train.id, CAPYTORIO_TRAIN_BOOP_COOLDOWN_SEC);
          ctx.onTrainBoopHero?.(pushX, pushZ, train.id);
          ctx.onTrainWhistle?.(car.lx, car.lz);
          break;
        }
      }
    }
  }

  public hasAnyStationaryArtilleryWagon(
    freeBuild = false,
    isCarReady?: (carId: number) => boolean
  ): boolean {
    for (let t = 0; t < this.trains.length; t++) {
      const tr = this.trains[t];
      if (Math.abs(tr.speedMps) > 0.08) continue;
      for (let c = 0; c < tr.cars.length; c++) {
        const car = tr.cars[c];
        if (car.kind !== 'artillery_wagon') continue;
        if (!freeBuild && (car.cargoInventory?.artillery_shell ?? 0) < 1) continue;
        if (isCarReady && !isCarReady(car.id)) continue;
        return true;
      }
    }
    return false;
  }

  public findReadyArtilleryWagonInRange(
    targetGx: number,
    targetGz: number,
    maxRangeTiles: number,
    freeBuild = false,
    isCarReady?: (carId: number) => boolean,
    out?: { trainId: number; carId: number; gx: number; gz: number }
  ): { trainId: number; carId: number; gx: number; gz: number } | null {
    let found = false;
    let bestTrainId = 0;
    let bestCarId = 0;
    let bestGx = 0;
    let bestGz = 0;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (let t = 0; t < this.trains.length; t++) {
      const tr = this.trains[t];
      // Artillery wagons fire only when the train is stationary
      if (Math.abs(tr.speedMps) > 0.08) continue;
      for (let c = 0; c < tr.cars.length; c++) {
        const car = tr.cars[c];
        if (car.kind !== 'artillery_wagon') continue;
        const shells = car.cargoInventory?.artillery_shell ?? 0;
        if (!freeBuild && shells < 1) continue;
        if (isCarReady && !isCarReady(car.id)) continue;
        const carMaxRange = maxRangeTiles * this.getArtilleryWagonRangeMultiplier(car.quality);
        const carMaxDistSq = carMaxRange * carMaxRange;
        const gx = Math.round(car.lx / CAPYTORIO_TILE_SIZE);
        const gz = Math.round(car.lz / CAPYTORIO_TILE_SIZE);
        const dx = targetGx - gx;
        const dz = targetGz - gz;
        const dSq = dx * dx + dz * dz;
        if (dSq <= carMaxDistSq && dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTrainId = tr.id;
          bestCarId = car.id;
          bestGx = gx;
          bestGz = gz;
          found = true;
        }
      }
    }
    if (!found) return null;
    if (out) {
      out.trainId = bestTrainId;
      out.carId = bestCarId;
      out.gx = bestGx;
      out.gz = bestGz;
      return out;
    }
    return { trainId: bestTrainId, carId: bestCarId, gx: bestGx, gz: bestGz };
  }

  public consumeArtilleryWagonShell(trainId: number, carId: number): boolean {
    const tr = this.trains.find((t) => t.id === trainId);
    if (!tr) return false;
    const car = tr.cars.find((c) => c.id === carId && c.kind === 'artillery_wagon');
    if (!car || !car.cargoInventory) return false;
    const cur = car.cargoInventory.artillery_shell ?? 0;
    if (cur < 1) return false;
    if (cur <= 1) {
      delete car.cargoInventory.artillery_shell;
    } else {
      car.cargoInventory.artillery_shell = cur - 1;
    }
    return true;
  }
}
