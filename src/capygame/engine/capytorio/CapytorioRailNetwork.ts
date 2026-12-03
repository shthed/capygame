import {
  CAPYTORIO_TILE_SIZE,
  getCapytorioItemStackSize,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../CapytorioData';
import {
  CAPYTORIO_QUALITY_TIERS,
  type CapytorioQualityId,
} from './CapytorioQualitySystem';
import type { PersonalEquipmentGridState } from './CapytorioBotNetwork';

/**
 * 16-direction rail heading (0 = North/-Z, 2 = NNE, 4 = East/+X, 8 = South/+Z, 12 = West/-X).
 * Every increment equals 22.5 degrees (PI / 8) clockwise in XZ.
 */
export type RailDir16 =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15;

export type RailLayer = 'ground' | 'elevated';
export type RailSignalState = 'green' | 'yellow' | 'red' | 'blue';
export type TrainCarKind = 'locomotive' | 'cargo_wagon' | 'fluid_wagon';
export type DrivableVehicleKind = 'car' | 'tank' | 'spidertron';

/** Elevation of elevated viaduct rails above terrain in meters. */
export const ELEVATED_RAIL_HEIGHT_M = 4.2;
/** Fluid wagon tank capacity (Factorio 2.0/2.1 = 50,000 units). */
export const FLUID_WAGON_CAPACITY = 50_000;
/** Maximum elevated rail span (in tiles) between consecutive supports or ramps. */
export const MAX_ELEVATED_SUPPORT_SPAN_TILES = 10;
/** Standard rail car spacing along track in meters (compact 1x2 visual fit = 5.0m). */
export const TRAIN_CAR_SPACING_M = 5.2;

/** Precomputed 16-direction unit vectors (zero per-frame trig allocations). */
export const RAIL_DIR16_DX = new Float32Array(16);
export const RAIL_DIR16_DZ = new Float32Array(16);
export const RAIL_DIR16_YAW = new Float32Array(16);
for (let d = 0; d < 16; d++) {
  const rad = (d * Math.PI) / 8;
  RAIL_DIR16_DX[d] = Math.sin(rad);
  RAIL_DIR16_DZ[d] = -Math.cos(rad);
  RAIL_DIR16_YAW[d] = -rad;
}

/** Discrete tile step deltas for 8 primary neighbor steps mapped to closest 16-dir heading. */
const STEP8_DX = new Int8Array([0, 1, 1, 1, 0, -1, -1, -1]);
const STEP8_DZ = new Int8Array([-1, -1, 0, 1, 1, 1, 0, -1]);
const STEP8_DIR16 = new Uint8Array([0, 2, 4, 6, 8, 10, 12, 14]);

export function normalizeRailDir16(raw: number): RailDir16 {
  return (((Math.round(raw) % 16) + 16) % 16) as RailDir16;
}

export function capytorioDirToRailDir16(dir: CapytorioDirection): RailDir16 {
  return normalizeRailDir16(dir * 4);
}

export function railDir16Delta(a: RailDir16, b: RailDir16): number {
  let diff = Math.abs(a - b) % 16;
  if (diff > 8) diff = 16 - diff;
  return diff;
}

export function railNodeKey(gx: number, gz: number, layer: RailLayer): string {
  return `${gx},${gz},${layer === 'elevated' ? 1 : 0}`;
}

/** Safe 53-bit integer packing for zero-allocation coordinate+layer lookups in hot paths. */
function packRailCoord(gx: number, gz: number, layerBit: 0 | 1): number {
  return ((gx + 32768) * 131072 + (gz + 32768)) * 2 + layerBit;
}

const BOTH_RAIL_LAYER_BITS: readonly (0 | 1)[] = [0, 1];

export interface RailSegmentNode {
  id: number;
  gx: number;
  gz: number;
  dir16: RailDir16;
  layer: RailLayer;
  /** True when part of a sloped rail ramp transition between ground and elevated. */
  isRamp: boolean;
  /** Normalized slope height [0..1] along a ramp (0 = ground, 1 = elevated). */
  rampElevation01: number;
  /** Slope pitch sign along `dir16`: +1 ascending, -1 descending, 0 flat. */
  rampSlopeSign?: -1 | 0 | 1;
  /** Assigned block ID from automatic signal partitioning. */
  blockId: number;
  /** Linked factory machine ID if backed by a placed tile machine. */
  machineId?: number;
}

export interface RailSupportNode {
  id: number;
  gx: number;
  gz: number;
  machineId?: number;
}

export interface RailRampNode {
  id: number;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  machineId?: number;
}

export interface RailSignalNode {
  id: number;
  gx: number;
  gz: number;
  dir16: RailDir16;
  layer: RailLayer;
  isChain: boolean;
  state: RailSignalState;
  /** Rail node immediately before this signal (approach). */
  approachNodeKey: string | null;
  /** Rail node immediately after this signal (guarded block entry). */
  guardedNodeKey: string | null;
  guardedBlockId: number;
  reservedByTrainId: number | null;
  machineId?: number;
}

export interface TrainStopNode {
  id: number;
  name: string;
  gx: number;
  gz: number;
  dir16: RailDir16;
  layer: RailLayer;
  trainLimit: number;
  stoppedTrainId: number | null;
  /** Attached rail node key next to this station beacon. */
  railKey: string | null;
  machineId?: number;
}

export interface RailBlock {
  id: number;
  nodeKeys: string[];
  occupiedByTrainIds: number[];
  reservedByTrainId: number | null;
}

export interface SmartRailPlannedSegment {
  gx: number;
  gz: number;
  dir16: RailDir16;
  layer: RailLayer;
  isRamp: boolean;
  rampElevation01: number;
  rampSlopeSign?: -1 | 0 | 1;
}

export interface SmartRailPlan {
  valid: boolean;
  reason?: string;
  startGx: number;
  startGz: number;
  endGx: number;
  endGz: number;
  startDir16?: RailDir16;
  endDir16?: RailDir16;
  startLayer: RailLayer;
  endLayer: RailLayer;
  segments: SmartRailPlannedSegment[];
  ramps: Array<{ gx: number; gz: number; dir: CapytorioDirection }>;
  supports: Array<{ gx: number; gz: number }>;
  requiredRails: number;
  requiredRamps: number;
  requiredSupports: number;
  /** True when this plan will commit as construction ghosts instead of immediate rails. */
  isGhostPlan?: boolean;
  /** True when the player can currently afford all required rails/ramps/supports (or Free Build). */
  affordable?: boolean;
  /** Human-readable shortage hint when `affordable === false`. */
  missingSummary?: string;
}

export interface RailGhostPlannerState {
  active: boolean;
  anchorGx: number;
  anchorGz: number;
  anchorDir16: RailDir16;
  anchorLayer: RailLayer;
  /** Optional explicit arrival heading rotated with [R] / Shift+R. */
  targetDir16: RailDir16 | null;
  /** When true, committing a rail plan stamps persistent rail construction ghosts. */
  ghostModeEnabled: boolean;
  /** True when anchorDir16 came from an existing track or chained commit rather than free ground. */
  headingLocked: boolean;
}

export interface SmartRailPlannerOptions {
  elevatedRailsUnlocked: boolean;
  isTileBlockedGround?: (gx: number, gz: number) => boolean;
  isTileWater?: (gx: number, gz: number) => boolean;
  /** Optional explicit arrival heading at (endGx, endGz) (e.g., rotated via [R]). */
  endDir16?: RailDir16 | null;
  /** If true and start heading is unlocked, infer initial drag heading from start->end or existing rail. */
  autoInferStartHeading?: boolean;
  maxNodes?: number;
}

export type TrainWaitConditionType =
  | 'time_passed'
  | 'full_cargo'
  | 'empty_cargo'
  | 'item_count'
  | 'fluid_count'
  | 'inactivity'
  | 'circuit_condition';

export interface TrainWaitCondition {
  type: TrainWaitConditionType;
  seconds?: number;
  itemId?: CapytorioItemId;
  fluidId?: CapytorioFluidId;
  comparator?: '>' | '<' | '=' | '>=' | '<=' | '!=';
  count?: number;
  signalId?: string;
}

export interface TrainScheduleRecord {
  station: string;
  waitConditions: TrainWaitCondition[];
  temporary?: boolean;
}

export type TrainInterruptTriggerType =
  | 'fuel_low'
  | 'wildcard_item'
  | 'wildcard_fluid'
  | 'circuit_condition'
  | 'destination_full';

export interface TrainInterruptRule {
  id: string;
  name: string;
  triggerType: TrainInterruptTriggerType;
  /** Fuel MJ threshold for `fuel_low` (defaults to 8 MJ). */
  fuelThresholdMj?: number;
  /** Circuit signal & threshold for `circuit_condition`. */
  signalId?: string;
  comparator?: '>' | '<' | '=' | '>=' | '<=' | '!=';
  count?: number;
  /**
   * Target station name or wildcard template (e.g. `"[item] Unload"`, `"[fluid] Drop"`, `"Refuel Depot"`).
   */
  targetStation: string;
  waitConditions: TrainWaitCondition[];
}

export interface TrainGroup {
  name: string;
  schedule: TrainScheduleRecord[];
  interrupts: TrainInterruptRule[];
}

export interface CapytorioTrainCar {
  id: number;
  kind: TrainCarKind;
  quality: CapytorioQualityId;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
  pitch: number;
  layer: RailLayer;
  /** Chemical fuel currently burning (MJ) for locomotives. */
  fuelItem: CapytorioItemId | null;
  fuelMj: number;
  fuelAccelMult: number;
  fuelInventory: Partial<Record<CapytorioItemId, number>>;
  /** Cargo wagon item contents (up to 40 * qualityMult Factorio stacks). */
  cargo: Partial<Record<CapytorioItemId, number>>;
  /** Fluid wagon tank state (up to 50,000 fluid units). */
  fluidId: CapytorioFluidId | null;
  fluidAmount: number;
  fluidTemperature: number;
  machineId?: number;
}

export interface CapytorioTrain {
  id: number;
  name: string;
  mode: 'automatic' | 'manual';
  groupName: string;
  cars: CapytorioTrainCar[];
  /** Current path of rail node keys from origin to destination. */
  pathKeys: string[];
  /** Continuous progress along `pathKeys` (index + fractional [0..1]). */
  pathCursor: number;
  /** Current forward speed in m/s (negative when reversing in manual mode). */
  speedMps: number;
  /** Maximum top speed in m/s (scales with fuel accel & quality). */
  maxSpeedMps: number;
  /** Current schedule index. */
  scheduleIndex: number;
  schedule: TrainScheduleRecord[];
  interrupts: TrainInterruptRule[];
  state: 'stopped_manual' | 'moving' | 'wait_station' | 'wait_signal' | 'no_path' | 'no_fuel';
  waitTimerSec: number;
  inactivityTimerSec: number;
  dockedStopId: number | null;
  /** Block IDs currently reserved ahead of this train (chain-signal deadlock safety). */
  reservedBlockIds: number[];
  mountedByPlayer: boolean;
}

export interface CapytorioVehicle {
  id: number;
  kind: DrivableVehicleKind;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
  turretYaw: number;
  speedMps: number;
  fuelItem: CapytorioItemId | null;
  fuelMj: number;
  fuelInventory: Partial<Record<CapytorioItemId, number>>;
  trunk: Partial<Record<CapytorioItemId, number>>;
  ammoItem: CapytorioItemId | null;
  ammoCount: number;
  equipmentGrid?: PersonalEquipmentGridState;
  /** Remote control target for Spidertron autonomous walking. */
  remoteTarget: { wx: number; wz: number } | null;
  fireCooldownSec: number;
  /** Zero-allocation 8-leg IK world foot coordinates [x0,y0,z0, ..., x7,y7,z7] for Spidertron. */
  legFootWorld: Float32Array;
  legStepPhase: Float32Array;
  legStartX: Float32Array;
  legStartZ: Float32Array;
  legTargetX: Float32Array;
  legTargetZ: Float32Array;
  mountedByPlayer: boolean;
  machineId?: number;
}

export interface RailStepCallbacks {
  getCircuitSignal?: (stopMachineId: number | undefined, signalId: string) => number;
  transferFluidAtStation?: (
    stop: TrainStopNode,
    wagon: CapytorioTrainCar,
    dt: number
  ) => boolean;
  transferCargoAtStation?: (
    stop: TrainStopNode,
    wagon: CapytorioTrainCar,
    dt: number
  ) => boolean;
  isWorldBlockedForGroundVehicle?: (wx: number, wz: number) => boolean;
  clearTreeAtWorld?: (wx: number, wz: number) => boolean;
}

export interface SerializedCapytorioRailNetwork {
  railPlannerLayer?: RailLayer;
  rails: Array<{
    gx: number;
    gz: number;
    dir16: RailDir16;
    layer: RailLayer;
    isRamp?: boolean;
    rampElevation01?: number;
    rampSlopeSign?: -1 | 0 | 1;
    machineId?: number;
  }>;
  supports?: Array<{ gx: number; gz: number; machineId?: number }>;
  ramps?: Array<{ gx: number; gz: number; dir: CapytorioDirection; machineId?: number }>;
  signals?: Array<{
    gx: number;
    gz: number;
    dir16: RailDir16;
    layer: RailLayer;
    isChain: boolean;
    machineId?: number;
  }>;
  stops?: Array<{
    name: string;
    gx: number;
    gz: number;
    dir16: RailDir16;
    layer: RailLayer;
    trainLimit: number;
    machineId?: number;
  }>;
  trainGroups?: TrainGroup[];
  trains?: Array<{
    name: string;
    mode: 'automatic' | 'manual';
    groupName: string;
    scheduleIndex: number;
    schedule: TrainScheduleRecord[];
    interrupts: TrainInterruptRule[];
    cars: Array<{
      kind: TrainCarKind;
      quality?: CapytorioQualityId;
      worldX: number;
      worldY: number;
      worldZ: number;
      yaw: number;
      layer: RailLayer;
      fuelItem?: CapytorioItemId | null;
      fuelMj?: number;
      fuelInventory?: Partial<Record<CapytorioItemId, number>>;
      cargo?: Partial<Record<CapytorioItemId, number>>;
      fluidId?: CapytorioFluidId | null;
      fluidAmount?: number;
      fluidTemperature?: number;
      machineId?: number;
    }>;
  }>;
  vehicles?: Array<{
    kind: DrivableVehicleKind;
    worldX: number;
    worldY: number;
    worldZ: number;
    yaw: number;
    turretYaw?: number;
    fuelItem?: CapytorioItemId | null;
    fuelMj?: number;
    fuelInventory?: Partial<Record<CapytorioItemId, number>>;
    trunk?: Partial<Record<CapytorioItemId, number>>;
    ammoItem?: CapytorioItemId | null;
    ammoCount?: number;
    equipmentGrid?: PersonalEquipmentGridState;
    remoteTarget?: { wx: number; wz: number } | null;
    machineId?: number;
  }>;
  ghostRails?: SmartRailPlannedSegment[];
  ghostSupports?: Array<{ gx: number; gz: number }>;
  ghostRamps?: Array<{ gx: number; gz: number; dir: CapytorioDirection }>;
}

const CHEMICAL_FUEL_SPECS: Readonly<Record<string, { mj: number; accelMult: number; topSpeedMult: number }>> = {
  wood: { mj: 2, accelMult: 1.0, topSpeedMult: 1.0 },
  coal: { mj: 4, accelMult: 1.0, topSpeedMult: 1.0 },
  solid_fuel: { mj: 12, accelMult: 1.2, topSpeedMult: 1.05 },
  rocket_fuel: { mj: 100, accelMult: 1.8, topSpeedMult: 1.15 },
  nuclear_fuel: { mj: 1210, accelMult: 2.5, topSpeedMult: 1.15 },
};

function compareValue(a: number, op: string | undefined, b: number): boolean {
  switch (op) {
    case '>':
      return a > b;
    case '<':
      return a < b;
    case '=':
      return a === b;
    case '<=':
      return a <= b;
    case '!=':
      return a !== b;
    case '>=':
    default:
      return a >= b;
  }
}

/** 8 radial leg attachment offsets for Spidertron IK stepping (meters in local XZ). */
const SPIDER_LEG_ANGLES = new Float32Array([
  -0.55, -1.15, -1.95, -2.55,
  0.55, 1.15, 1.95, 2.55,
]);
const SPIDER_LEG_REACH_M = 4.6;
const SPIDER_LEG_STEP_TRIGGER_M = 2.1;

export class CapytorioRailNetwork {
  public readonly rails = new Map<string, RailSegmentNode>();
  public readonly supports = new Map<string, RailSupportNode>();
  public readonly ramps = new Map<string, RailRampNode>();
  public readonly signals = new Map<number, RailSignalNode>();
  public readonly stops = new Map<number, TrainStopNode>();
  public readonly blocks = new Map<number, RailBlock>();
  public readonly trainGroups = new Map<string, TrainGroup>();
  public readonly trains: CapytorioTrain[] = [];
  public readonly vehicles: CapytorioVehicle[] = [];
  /** Persistent rail construction ghosts placed via Ghost Planner / Shift-Drag. */
  public readonly ghostRails = new Map<string, SmartRailPlannedSegment>();
  public readonly ghostSupports = new Map<string, { gx: number; gz: number }>();
  public readonly ghostRamps = new Map<string, { gx: number; gz: number; dir: CapytorioDirection }>();

  public railPlannerLayer: RailLayer = 'ground';
  public activeSmartRailPreview: SmartRailPlan | null = null;
  public readonly ghostPlanner: RailGhostPlannerState = {
    active: false,
    anchorGx: 0,
    anchorGz: 0,
    anchorDir16: 0,
    anchorLayer: 'ground',
    targetDir16: null,
    ghostModeEnabled: false,
    headingLocked: false,
  };
  public topologyRevision = 1;
  public ghostRevision = 1;

  private nextNodeId = 1;
  private nextSupportId = 1;
  private nextRampId = 1;
  private nextSignalId = 1;
  private nextStopId = 1;
  private nextTrainId = 1;
  private nextCarId = 1;
  private nextVehicleId = 1;
  private blocksDirty = true;

  /** Pre-allocated BFS / pathfinding / hot-path buffers (zero per-frame allocations during step). */
  private readonly railsByPacked = new Map<number, RailSegmentNode>();
  private readonly railKeyByPacked = new Map<number, string>();
  private readonly signalLookupByGuardedKey = new Map<string, RailSignalNode[]>();
  private readonly signalLookupByApproachKey = new Map<string, RailSignalNode[]>();
  private readonly scratchVisited = new Set<string>();
  private readonly scratchBlockSet = new Set<number>();
  private readonly singleLayerBitScratch: [0 | 1] = [0];
  private readonly stepReserveScratch: { allowed: boolean; blocksToReserve: number[] } = {
    allowed: true,
    blocksToReserve: [],
  };
  private readonly drivePoseScratch = {
    wx: 0,
    wy: 0,
    wz: 0,
    yaw: 0,
    firedWeapon: false,
  };
  private readonly fuelStepScratch = {
    hasFuel: false,
    powerMw: 0,
    accelMult: 1.0,
    topSpeedMult: 1.0,
  };

  public clear(): void {
    this.rails.clear();
    this.railsByPacked.clear();
    this.railKeyByPacked.clear();
    this.supports.clear();
    this.ramps.clear();
    this.signals.clear();
    this.stops.clear();
    this.blocks.clear();
    this.trainGroups.clear();
    this.trains.length = 0;
    this.vehicles.length = 0;
    this.ghostRails.clear();
    this.ghostSupports.clear();
    this.ghostRamps.clear();
    this.activeSmartRailPreview = null;
    this.ghostPlanner.active = false;
    this.ghostPlanner.targetDir16 = null;
    this.ghostPlanner.ghostModeEnabled = false;
    this.ghostPlanner.headingLocked = false;
    this.railPlannerLayer = 'ground';
    this.signalLookupByGuardedKey.clear();
    this.signalLookupByApproachKey.clear();
    this.blocksDirty = true;
    this.topologyRevision++;
    this.ghostRevision++;
  }

  public setRailPlannerLayer(layer: RailLayer): RailLayer {
    this.railPlannerLayer = layer === 'elevated' ? 'elevated' : 'ground';
    return this.railPlannerLayer;
  }

  public toggleRailPlannerLayer(): RailLayer {
    this.railPlannerLayer = this.railPlannerLayer === 'ground' ? 'elevated' : 'ground';
    return this.railPlannerLayer;
  }

  public addRailNode(
    gx: number,
    gz: number,
    dir16: RailDir16 = 0,
    layer: RailLayer = 'ground',
    isRamp = false,
    rampElevation01 = layer === 'elevated' ? 1 : 0,
    machineId?: number,
    rampSlopeSign?: -1 | 0 | 1
  ): RailSegmentNode {
    const key = railNodeKey(gx, gz, layer);
    const packed = packRailCoord(gx, gz, layer === 'elevated' ? 1 : 0);
    const existing = this.rails.get(key);
    if (existing) {
      existing.dir16 = normalizeRailDir16(dir16);
      existing.isRamp = existing.isRamp || isRamp;
      if (isRamp) {
        existing.rampElevation01 = Math.max(0, Math.min(1, rampElevation01));
        if (rampSlopeSign !== undefined) existing.rampSlopeSign = rampSlopeSign;
      }
      if (machineId !== undefined) existing.machineId = machineId;
      this.railsByPacked.set(packed, existing);
      this.railKeyByPacked.set(packed, key);
      this.blocksDirty = true;
      this.topologyRevision++;
      return existing;
    }
    const node: RailSegmentNode = {
      id: this.nextNodeId++,
      gx,
      gz,
      dir16: normalizeRailDir16(dir16),
      layer,
      isRamp,
      rampElevation01: isRamp ? Math.max(0, Math.min(1, rampElevation01)) : layer === 'elevated' ? 1 : 0,
      rampSlopeSign: isRamp ? (rampSlopeSign ?? 1) : 0,
      blockId: 0,
      machineId,
    };
    this.rails.set(key, node);
    this.railsByPacked.set(packed, node);
    this.railKeyByPacked.set(packed, key);
    if (this.ghostRails.delete(key)) {
      this.ghostRevision++;
    }
    this.blocksDirty = true;
    this.topologyRevision++;
    return node;
  }

  public removeRailAt(gx: number, gz: number, layer?: RailLayer): boolean {
    let removed = false;
    if (layer) {
      const bit: 0 | 1 = layer === 'elevated' ? 1 : 0;
      if (this.rails.delete(railNodeKey(gx, gz, layer))) {
        const packed = packRailCoord(gx, gz, bit);
        this.railsByPacked.delete(packed);
        this.railKeyByPacked.delete(packed);
        removed = true;
      }
    } else {
      if (this.rails.delete(railNodeKey(gx, gz, 'ground'))) {
        const p0 = packRailCoord(gx, gz, 0);
        this.railsByPacked.delete(p0);
        this.railKeyByPacked.delete(p0);
        removed = true;
      }
      if (this.rails.delete(railNodeKey(gx, gz, 'elevated'))) {
        const p1 = packRailCoord(gx, gz, 1);
        this.railsByPacked.delete(p1);
        this.railKeyByPacked.delete(p1);
        removed = true;
      }
    }
    if (removed) {
      this.blocksDirty = true;
      this.topologyRevision++;
    }
    return removed;
  }

  public addRailSupport(gx: number, gz: number, machineId?: number): RailSupportNode {
    const key = `${gx},${gz}`;
    const existing = this.supports.get(key);
    if (existing) return existing;
    const sup: RailSupportNode = {
      id: this.nextSupportId++,
      gx,
      gz,
      machineId,
    };
    this.supports.set(key, sup);
    if (this.ghostSupports.delete(key)) {
      this.ghostRevision++;
    }
    this.topologyRevision++;
    return sup;
  }

  public removeRailSupport(gx: number, gz: number): boolean {
    const removed = this.supports.delete(`${gx},${gz}`);
    if (removed) this.topologyRevision++;
    return removed;
  }

  /**
   * Registers a sloped Rail Ramp connecting ground and elevated rail segments along `dir`.
   * Seeds internal sloped ramp nodes so trains smoothly climb/descend between ground and y=4.2m.
   */
  public addRailRamp(gx: number, gz: number, dir: CapytorioDirection, machineId?: number): RailRampNode {
    const key = `${gx},${gz}`;
    const existing = this.ramps.get(key);
    if (existing) return existing;
    const ramp: RailRampNode = {
      id: this.nextRampId++,
      gx,
      gz,
      dir,
      machineId,
    };
    this.ramps.set(key, ramp);
    if (this.ghostRamps.delete(key)) {
      this.ghostRevision++;
    }
    const dir16 = capytorioDirToRailDir16(dir);
    const dx = dir === 1 ? 1 : dir === 3 ? -1 : 0;
    const dz = dir === 2 ? 1 : dir === 0 ? -1 : 0;
    // Create 6-tile smooth ramp transition nodes bridging ground (t=0) -> elevated (t=1)
    const span = 6;
    for (let i = 0; i <= span; i++) {
      const t = i / span;
      const rx = gx + dx * i;
      const rz = gz + dz * i;
      const layer: RailLayer = t >= 0.5 ? 'elevated' : 'ground';
      this.addRailNode(rx, rz, dir16, layer, true, t, i === 0 ? machineId : undefined, 1);
    }
    this.blocksDirty = true;
    this.topologyRevision++;
    return ramp;
  }

  public removeRailRamp(gx: number, gz: number): boolean {
    const ramp = this.ramps.get(`${gx},${gz}`);
    if (!ramp) return false;
    this.ramps.delete(`${gx},${gz}`);
    // Clean up all sloped isRamp rail segments seeded by this ramp
    const dx = ramp.dir === 1 ? 1 : ramp.dir === 3 ? -1 : 0;
    const dz = ramp.dir === 2 ? 1 : ramp.dir === 0 ? -1 : 0;
    const span = 6;
    for (let i = 0; i <= span; i++) {
      const rx = ramp.gx + dx * i;
      const rz = ramp.gz + dz * i;
      for (const layerBit of BOTH_RAIL_LAYER_BITS) {
        const packed = packRailCoord(rx, rz, layerBit);
        const node = this.railsByPacked.get(packed);
        if (node && node.isRamp) {
          this.removeRailAt(rx, rz, node.layer);
        }
      }
    }
    this.blocksDirty = true;
    this.topologyRevision++;
    return true;
  }

  public addRailSignal(
    gx: number,
    gz: number,
    dir16: RailDir16,
    isChain: boolean,
    layer: RailLayer = 'ground',
    machineId?: number
  ): RailSignalNode {
    // Replace existing signal on same tile & layer
    for (const sig of this.signals.values()) {
      if (sig.gx === gx && sig.gz === gz && sig.layer === layer) {
        sig.dir16 = normalizeRailDir16(dir16);
        sig.isChain = isChain;
        if (machineId !== undefined) sig.machineId = machineId;
        this.blocksDirty = true;
        this.topologyRevision++;
        return sig;
      }
    }
    const signal: RailSignalNode = {
      id: this.nextSignalId++,
      gx,
      gz,
      dir16: normalizeRailDir16(dir16),
      layer,
      isChain,
      state: 'green',
      approachNodeKey: null,
      guardedNodeKey: null,
      guardedBlockId: 0,
      reservedByTrainId: null,
      machineId,
    };
    this.signals.set(signal.id, signal);
    this.blocksDirty = true;
    this.topologyRevision++;
    return signal;
  }

  public removeSignalByMachineOrTile(gx: number, gz: number, machineId?: number): boolean {
    let removed = false;
    for (const [id, sig] of this.signals) {
      if ((machineId !== undefined && sig.machineId === machineId) || (sig.gx === gx && sig.gz === gz)) {
        this.signals.delete(id);
        removed = true;
      }
    }
    if (removed) {
      this.blocksDirty = true;
      this.topologyRevision++;
    }
    return removed;
  }

  public addTrainStop(
    gx: number,
    gz: number,
    dir16: RailDir16,
    name?: string,
    layer: RailLayer = 'ground',
    machineId?: number
  ): TrainStopNode {
    for (const stop of this.stops.values()) {
      if (stop.gx === gx && stop.gz === gz && stop.layer === layer) {
        if (name) stop.name = name;
        stop.dir16 = normalizeRailDir16(dir16);
        if (machineId !== undefined) stop.machineId = machineId;
        this.blocksDirty = true;
        this.topologyRevision++;
        return stop;
      }
    }
    const id = this.nextStopId++;
    const stop: TrainStopNode = {
      id,
      name: name?.trim() || `Station #${id}`,
      gx,
      gz,
      dir16: normalizeRailDir16(dir16),
      layer,
      trainLimit: 0,
      stoppedTrainId: null,
      railKey: null,
      machineId,
    };
    this.stops.set(id, stop);
    this.blocksDirty = true;
    this.topologyRevision++;
    return stop;
  }

  public renameTrainStop(stopId: number, newName: string): boolean {
    const stop = this.stops.get(stopId);
    if (!stop) return false;
    const trimmed = newName.trim();
    if (!trimmed) return false;
    stop.name = trimmed.slice(0, 48);
    this.topologyRevision++;
    return true;
  }

  public removeStopByMachineOrTile(gx: number, gz: number, machineId?: number): boolean {
    let removed = false;
    for (const [id, stop] of this.stops) {
      if ((machineId !== undefined && stop.machineId === machineId) || (stop.gx === gx && stop.gz === gz)) {
        this.stops.delete(id);
        removed = true;
      }
    }
    if (removed) {
      this.blocksDirty = true;
      this.topologyRevision++;
    }
    return removed;
  }

  public findNearestRailKey(gx: number, gz: number, layer?: RailLayer, maxRadius = 2): string | null {
    let bestKey: string | null = null;
    let bestDistSq = maxRadius * maxRadius + 0.01;
    let layerBits: readonly (0 | 1)[];
    if (layer) {
      this.singleLayerBitScratch[0] = layer === 'elevated' ? 1 : 0;
      layerBits = this.singleLayerBitScratch;
    } else {
      layerBits = BOTH_RAIL_LAYER_BITS;
    }
    for (let li = 0; li < layerBits.length; li++) {
      const bit = layerBits[li];
      for (let dz = -maxRadius; dz <= maxRadius; dz++) {
        for (let dx = -maxRadius; dx <= maxRadius; dx++) {
          const packed = packRailCoord(gx + dx, gz + dz, bit);
          const k = this.railKeyByPacked.get(packed);
          if (k === undefined) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestKey = k;
          }
        }
      }
    }
    return bestKey;
  }

  private findNearestRailNodeZeroAlloc(
    gx: number,
    gz: number,
    layer: RailLayer,
    maxRadius = 1
  ): RailSegmentNode | null {
    const bit: 0 | 1 = layer === 'elevated' ? 1 : 0;
    const direct = this.railsByPacked.get(packRailCoord(gx, gz, bit));
    if (direct) return direct;
    let bestNode: RailSegmentNode | null = null;
    let bestDistSq = maxRadius * maxRadius + 0.01;
    for (let dz = -maxRadius; dz <= maxRadius; dz++) {
      for (let dx = -maxRadius; dx <= maxRadius; dx++) {
        if (dx === 0 && dz === 0) continue;
        const n = this.railsByPacked.get(packRailCoord(gx + dx, gz + dz, bit));
        if (!n) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestNode = n;
        }
      }
    }
    return bestNode;
  }

  /**
   * Returns all connected neighbor rail node keys from `nodeKey`, supporting 16-direction
   * smooth curves and ground<->elevated transitions across ramp nodes.
   */
  public getConnectedNeighborKeys(nodeKey: string): string[] {
    const node = this.rails.get(nodeKey);
    if (!node) return [];
    const neighbors: string[] = [];
    const sameBit: 0 | 1 = node.layer === 'elevated' ? 1 : 0;
    const otherBit: 0 | 1 = sameBit === 1 ? 0 : 1;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nx = node.gx + dx;
        const nz = node.gz + dz;
        const samePacked = packRailCoord(nx, nz, sameBit);
        const sameNode = this.railsByPacked.get(samePacked);
        if (sameNode && this.areRailsCompatible(node, sameNode)) {
          const sk = this.railKeyByPacked.get(samePacked);
          if (sk) neighbors.push(sk);
        }
        // Ramp nodes bridge smoothly between ground and elevated layers (both Smart Rail Planner
        // single-tile transition ramps and multi-tile placed Rail ramps)
        const otherPacked = packRailCoord(nx, nz, otherBit);
        const otherNode = this.railsByPacked.get(otherPacked);
        if (otherNode && (node.isRamp || otherNode.isRamp) && this.areRailsCompatible(node, otherNode)) {
          const ok = this.railKeyByPacked.get(otherPacked);
          if (ok) neighbors.push(ok);
        }
      }
    }
    return neighbors;
  }

  private areRailsCompatible(a: RailSegmentNode, b: RailSegmentNode): boolean {
    if (a.layer === b.layer) return true;
    return a.isRamp || b.isRamp;
  }

  /**
   * Partitions the rail graph into contiguous signaled Rail Blocks and attaches each signal
   * and train stop to its nearest track segment.
   */
  public rebuildBlocks(): void {
    this.blocks.clear();
    this.signalLookupByGuardedKey.clear();
    this.signalLookupByApproachKey.clear();

    // 1. Bind train stops to nearest adjacent rail
    for (const stop of this.stops.values()) {
      stop.railKey = this.findNearestRailKey(stop.gx, stop.gz, stop.layer, 2);
    }

    // 2. Bind signals to their guarded rail node (the rail tile in front of signal heading)
    const signalBoundaryEdges = new Set<string>();
    for (const sig of this.signals.values()) {
      const baseRailKey = this.findNearestRailKey(sig.gx, sig.gz, sig.layer, 2);
      if (!baseRailKey) {
        sig.approachNodeKey = null;
        sig.guardedNodeKey = null;
        sig.guardedBlockId = 0;
        continue;
      }
      const baseRail = this.rails.get(baseRailKey)!;
      const fwdX = Math.round(RAIL_DIR16_DX[sig.dir16]);
      const fwdZ = Math.round(RAIL_DIR16_DZ[sig.dir16]);
      const nextKey = railNodeKey(baseRail.gx + fwdX, baseRail.gz + fwdZ, sig.layer);
      const prevKey = railNodeKey(baseRail.gx - fwdX, baseRail.gz - fwdZ, sig.layer);
      if (this.rails.has(nextKey)) {
        sig.approachNodeKey = baseRailKey;
        sig.guardedNodeKey = nextKey;
      } else if (this.rails.has(prevKey)) {
        sig.approachNodeKey = prevKey;
        sig.guardedNodeKey = baseRailKey;
      } else {
        sig.approachNodeKey = baseRailKey;
        sig.guardedNodeKey = baseRailKey;
      }
      if (sig.approachNodeKey && sig.guardedNodeKey && sig.approachNodeKey !== sig.guardedNodeKey) {
        signalBoundaryEdges.add(`${sig.approachNodeKey}|${sig.guardedNodeKey}`);
        signalBoundaryEdges.add(`${sig.guardedNodeKey}|${sig.approachNodeKey}`);
      }
      if (sig.guardedNodeKey) {
        let list = this.signalLookupByGuardedKey.get(sig.guardedNodeKey);
        if (!list) {
          list = [];
          this.signalLookupByGuardedKey.set(sig.guardedNodeKey, list);
        }
        list.push(sig);
      }
      if (sig.approachNodeKey) {
        let list = this.signalLookupByApproachKey.get(sig.approachNodeKey);
        if (!list) {
          list = [];
          this.signalLookupByApproachKey.set(sig.approachNodeKey, list);
        }
        list.push(sig);
      }
    }

    // 3. Iterative BFS flood-fill partitioning rails into blocks without crossing signal boundaries
    for (const r of this.rails.values()) r.blockId = 0;
    let nextBlockId = 1;
    const queue: string[] = [];

    for (const [startKey, startNode] of this.rails) {
      if (startNode.blockId !== 0) continue;
      const blockId = nextBlockId++;
      const block: RailBlock = {
        id: blockId,
        nodeKeys: [],
        occupiedByTrainIds: [],
        reservedByTrainId: null,
      };
      this.blocks.set(blockId, block);
      queue.length = 0;
      queue.push(startKey);
      startNode.blockId = blockId;

      for (let qi = 0; qi < queue.length; qi++) {
        const curKey = queue[qi];
        block.nodeKeys.push(curKey);
        const neighbors = this.getConnectedNeighborKeys(curKey);
        for (let ni = 0; ni < neighbors.length; ni++) {
          const nk = neighbors[ni];
          if (signalBoundaryEdges.has(`${curKey}|${nk}`)) continue;
          const nNode = this.rails.get(nk);
          if (nNode && nNode.blockId === 0) {
            nNode.blockId = blockId;
            queue.push(nk);
          }
        }
      }
    }

    // 4. Record guardedBlockId on each signal
    for (const sig of this.signals.values()) {
      const guardedNode = sig.guardedNodeKey ? this.rails.get(sig.guardedNodeKey) : undefined;
      sig.guardedBlockId = guardedNode?.blockId ?? 0;
    }

    this.blocksDirty = false;
  }

  /**
   * Evaluates block occupancy, train reservations, and Red / Yellow / Green / Blue signal states.
   */
  public evaluateSignals(): void {
    if (this.blocksDirty) this.rebuildBlocks();

    for (const block of this.blocks.values()) {
      block.occupiedByTrainIds.length = 0;
      block.reservedByTrainId = null;
    }

    // 1. Mark blocks occupied by every car of every train + active reservations (zero-alloc)
    for (let ti = 0; ti < this.trains.length; ti++) {
      const train = this.trains[ti];
      for (let ci = 0; ci < train.cars.length; ci++) {
        const car = train.cars[ci];
        const gx = Math.round(car.worldX / CAPYTORIO_TILE_SIZE);
        const gz = Math.round(car.worldZ / CAPYTORIO_TILE_SIZE);
        const rNode = this.findNearestRailNodeZeroAlloc(gx, gz, car.layer, 1);
        if (!rNode) continue;
        const blk = this.blocks.get(rNode.blockId);
        if (blk && !blk.occupiedByTrainIds.includes(train.id)) {
          blk.occupiedByTrainIds.push(train.id);
        }
      }
      for (let ri = 0; ri < train.reservedBlockIds.length; ri++) {
        const blk = this.blocks.get(train.reservedBlockIds[ri]);
        if (blk && blk.reservedByTrainId === null) {
          blk.reservedByTrainId = train.id;
        }
      }
    }

    // 2. First pass: regular Rail Signals (and baseline for Chain Signals)
    for (const sig of this.signals.values()) {
      const blk = this.blocks.get(sig.guardedBlockId);
      if (!blk || blk.occupiedByTrainIds.length > 0) {
        sig.state = 'red';
      } else if (blk.reservedByTrainId !== null) {
        sig.state = 'yellow';
      } else {
        sig.state = 'green';
      }
    }

    // 3. Fixed-point chain signal propagation (handles chained chain signals across multi-block intersections)
    for (let iter = 0; iter < 8; iter++) {
      let changed = false;
      for (const sig of this.signals.values()) {
        if (!sig.isChain) continue;
        const blk = this.blocks.get(sig.guardedBlockId);
        if (!blk || blk.occupiedByTrainIds.length > 0) {
          if (sig.state !== 'red') {
            sig.state = 'red';
            changed = true;
          }
          continue;
        }
        if (blk.reservedByTrainId !== null) {
          if (sig.state !== 'yellow') {
            sig.state = 'yellow';
            changed = true;
          }
          continue;
        }
        // Inspect exit signals leaving `blk` using their computed downstream state
        let exitCount = 0;
        let greenExits = 0;
        let blockedExits = 0;
        let hasBlueExit = false;
        for (let ni = 0; ni < blk.nodeKeys.length; ni++) {
          const outgoing = this.signalLookupByApproachKey.get(blk.nodeKeys[ni]);
          if (!outgoing) continue;
          for (let oi = 0; oi < outgoing.length; oi++) {
            const outSig = outgoing[oi];
            if (outSig.id === sig.id) continue;
            if (outSig.guardedBlockId === blk.id) continue;
            exitCount++;
            if (outSig.state === 'green') {
              greenExits++;
            } else if (outSig.state === 'blue') {
              hasBlueExit = true;
            } else {
              blockedExits++;
            }
          }
        }
        let nextState: RailSignalState;
        if (exitCount === 0 || greenExits === exitCount) {
          nextState = 'green';
        } else if (hasBlueExit || (greenExits > 0 && blockedExits > 0)) {
          nextState = 'blue';
        } else {
          nextState = 'red';
        }
        if (sig.state !== nextState) {
          sig.state = nextState;
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  /**
   * Deadlock-safe chain-signal reservation: when a train approaches a chain signal,
   * verifies that the ENTIRE sequence of downstream chain blocks up through the exit block
   * past the next regular signal is completely free of other trains before reserving.
   */
  public tryReservePathThroughSignals(
    train: CapytorioTrain,
    nextPathIndex: number
  ): { allowed: boolean; blocksToReserve: number[] } {
    this.tryReservePathIntoScratch(train, nextPathIndex);
    return {
      allowed: this.stepReserveScratch.allowed,
      blocksToReserve: this.stepReserveScratch.blocksToReserve.slice(),
    };
  }

  /** Zero-allocation internal reservation check used during `step()`. */
  private tryReservePathIntoScratch(train: CapytorioTrain, nextPathIndex: number): boolean {
    const out = this.stepReserveScratch;
    out.blocksToReserve.length = 0;
    if (this.blocksDirty) this.rebuildBlocks();
    if (nextPathIndex <= 0 || nextPathIndex >= train.pathKeys.length) {
      out.allowed = true;
      return true;
    }
    const prevKey = train.pathKeys[nextPathIndex - 1];
    const nextKey = train.pathKeys[nextPathIndex];
    const prevNode = this.rails.get(prevKey);
    const nextNode = this.rails.get(nextKey);
    if (!prevNode || !nextNode || prevNode.blockId === nextNode.blockId) {
      out.allowed = true;
      return true;
    }

    // Find signal guarding transition prevKey -> nextKey
    const boundarySignals = this.signalLookupByGuardedKey.get(nextKey);
    let crossingSignal: RailSignalNode | null = null;
    if (boundarySignals) {
      for (let i = 0; i < boundarySignals.length; i++) {
        if (boundarySignals[i].approachNodeKey === prevKey) {
          crossingSignal = boundarySignals[i];
          break;
        }
      }
    }

    this.scratchBlockSet.clear();

    const isBlockFreeForTrain = (blockId: number): boolean => {
      const blk = this.blocks.get(blockId);
      if (!blk) return false;
      for (let i = 0; i < blk.occupiedByTrainIds.length; i++) {
        if (blk.occupiedByTrainIds[i] !== train.id) return false;
      }
      if (blk.reservedByTrainId !== null && blk.reservedByTrainId !== train.id) {
        return false;
      }
      return true;
    };

    if (!crossingSignal || !crossingSignal.isChain) {
      if (!isBlockFreeForTrain(nextNode.blockId)) {
        out.allowed = false;
        return false;
      }
      out.blocksToReserve.push(nextNode.blockId);
      out.allowed = true;
      return true;
    }

    // Chain signal: walk forward along train.pathKeys collecting every block until
    // we cross a regular (non-chain) rail signal AND verify its exit block is ALSO free!
    let idx = nextPathIndex;
    let crossedRegularExit = false;
    while (idx < train.pathKeys.length) {
      const curKey = train.pathKeys[idx];
      const curNode = this.rails.get(curKey);
      if (!curNode) break;
      if (!this.scratchBlockSet.has(curNode.blockId)) {
        if (!isBlockFreeForTrain(curNode.blockId)) {
          out.blocksToReserve.length = 0;
          out.allowed = false;
          return false;
        }
        this.scratchBlockSet.add(curNode.blockId);
        out.blocksToReserve.push(curNode.blockId);
      }
      if (crossedRegularExit) {
        break;
      }
      if (idx + 1 < train.pathKeys.length) {
        const nxtKey = train.pathKeys[idx + 1];
        const nxtNode = this.rails.get(nxtKey);
        if (nxtNode && nxtNode.blockId !== curNode.blockId) {
          const nxtSigs = this.signalLookupByGuardedKey.get(nxtKey);
          let nextCrossing: RailSignalNode | null = null;
          if (nxtSigs) {
            for (let si = 0; si < nxtSigs.length; si++) {
              if (nxtSigs[si].approachNodeKey === curKey) {
                nextCrossing = nxtSigs[si];
                break;
              }
            }
          }
          if (!nextCrossing || !nextCrossing.isChain) {
            crossedRegularExit = true;
          }
        }
      }
      idx++;
    }

    out.allowed = true;
    return true;
  }

  /**
   * Factorio 2.0 Smart Rail Planner:
   * Routes 16-direction curved ground and elevated rails from start to end with smooth
   * curvature constraints and automatic Rail Ramp + Rail Support insertion over obstacles/water
   * whenever Elevated Rails is unlocked.
   */
  public planSmartRailPath(
    startGx: number,
    startGz: number,
    startDir16: RailDir16,
    startLayer: RailLayer,
    endGx: number,
    endGz: number,
    endLayer: RailLayer,
    options: SmartRailPlannerOptions
  ): SmartRailPlan {
    const clampedStartLayer: RailLayer =
      startLayer === 'elevated' && !options.elevatedRailsUnlocked ? 'ground' : startLayer;
    const clampedEndLayer: RailLayer =
      endLayer === 'elevated' && !options.elevatedRailsUnlocked ? 'ground' : endLayer;

    const emptyPlan: SmartRailPlan = {
      valid: false,
      startGx,
      startGz,
      endGx,
      endGz,
      startLayer: clampedStartLayer,
      endLayer: clampedEndLayer,
      segments: [],
      ramps: [],
      supports: [],
      requiredRails: 0,
      requiredRamps: 0,
      requiredSupports: 0,
    };

    if (startGx === endGx && startGz === endGz && clampedStartLayer === clampedEndLayer) {
      return {
        ...emptyPlan,
        valid: true,
        segments: [
          {
            gx: startGx,
            gz: startGz,
            dir16: startDir16,
            layer: clampedStartLayer,
            isRamp: false,
            rampElevation01: clampedStartLayer === 'elevated' ? 1 : 0,
          },
        ],
        requiredRails: 1,
      };
    }

    const manhattan = Math.abs(endGx - startGx) + Math.abs(endGz - startGz);
    if (manhattan > 120) {
      return { ...emptyPlan, reason: 'Rail plan distance exceeds 120-tile planner horizon.' };
    }

    const isGroundBlocked = (gx: number, gz: number): boolean => {
      if (options.isTileWater?.(gx, gz)) return true;
      if (options.isTileBlockedGround?.(gx, gz)) return true;
      return false;
    };

    // Heading-aware A* over (gx, gz, dir8Index, layerBit)
    interface SearchNode {
      gx: number;
      gz: number;
      dir8: number;
      layer: RailLayer;
      isRamp: boolean;
      g: number;
      f: number;
      parentIdx: number;
    }

    // Resolve effective start heading:
    // - If starting on an existing rail node, snap to its tangent (choosing forward or reverse matching start->end)
    // - Else if `autoInferStartHeading` is enabled and moving off the anchor tile, point toward (endGx, endGz)
    let resolvedStartDir16: RailDir16 = normalizeRailDir16(startDir16);
    const dxTotal = endGx - startGx;
    const dzTotal = endGz - startGz;
    const existingStartNode = this.railsByPacked.get(
      packRailCoord(startGx, startGz, clampedStartLayer === 'elevated' ? 1 : 0)
    );
    if (existingStartNode && (dxTotal !== 0 || dzTotal !== 0)) {
      const fwdDir = existingStartNode.dir16;
      const revDir = normalizeRailDir16(fwdDir + 8);
      const fwdDot = dxTotal * RAIL_DIR16_DX[fwdDir] + dzTotal * RAIL_DIR16_DZ[fwdDir];
      const revDot = dxTotal * RAIL_DIR16_DX[revDir] + dzTotal * RAIL_DIR16_DZ[revDir];
      resolvedStartDir16 = revDot > fwdDot ? revDir : fwdDir;
    } else if (options.autoInferStartHeading && (dxTotal !== 0 || dzTotal !== 0)) {
      const ang = Math.atan2(dxTotal, -dzTotal);
      resolvedStartDir16 = normalizeRailDir16(Math.round((ang * 8) / Math.PI));
    }

    const startDir8 = Math.round(resolvedStartDir16 / 2) % 8;
    const targetDir8 =
      options.endDir16 !== undefined && options.endDir16 !== null
        ? Math.round(normalizeRailDir16(options.endDir16) / 2) % 8
        : null;
    const maxNodes = options.maxNodes ?? 2800;
    const pool: SearchNode[] = [
      {
        gx: startGx,
        gz: startGz,
        dir8: startDir8,
        layer: clampedStartLayer,
        isRamp: false,
        g: 0,
        f: Math.hypot(endGx - startGx, endGz - startGz),
        parentIdx: -1,
      },
    ];
    const openIndices: number[] = [0];
    const bestG = new Map<string, number>();
    bestG.set(`${startGx},${startGz},${startDir8},${clampedStartLayer === 'elevated' ? 1 : 0}`, 0);

    let goalIdx = -1;

    while (openIndices.length > 0 && pool.length < maxNodes) {
      // Pop lowest-f index
      let bestOpenPos = 0;
      let bestF = pool[openIndices[0]].f;
      for (let i = 1; i < openIndices.length; i++) {
        const fi = pool[openIndices[i]].f;
        if (fi < bestF) {
          bestF = fi;
          bestOpenPos = i;
        }
      }
      const curIdx = openIndices[bestOpenPos];
      openIndices[bestOpenPos] = openIndices[openIndices.length - 1];
      openIndices.pop();
      const cur = pool[curIdx];

      if (
        cur.gx === endGx &&
        cur.gz === endGz &&
        cur.layer === clampedEndLayer &&
        (targetDir8 === null || cur.dir8 === targetDir8)
      ) {
        goalIdx = curIdx;
        break;
      }

      // Explore smooth turns: -1 (45° left), 0 (straight), +1 (45° right) — smooth curves!
      for (let turn = -1; turn <= 1; turn++) {
        const nextDir8 = (cur.dir8 + turn + 8) % 8;
        const nx = cur.gx + STEP8_DX[nextDir8];
        const nz = cur.gz + STEP8_DZ[nextDir8];
        const stepDist = turn === 0 ? (nextDir8 % 2 === 1 ? 1.414 : 1.0) : 1.45;
        const turnPenalty = turn === 0 ? 0 : 0.45;

        // Candidate layers: stay on current layer, or transition via ramp if elevated rails unlocked & straight
        const candidateLayers: RailLayer[] = [cur.layer];
        if (options.elevatedRailsUnlocked && turn === 0 && nextDir8 % 2 === 0) {
          candidateLayers.push(cur.layer === 'ground' ? 'elevated' : 'ground');
        }

        for (let li = 0; li < candidateLayers.length; li++) {
          const nextLayer = candidateLayers[li];
          const layerChanged = nextLayer !== cur.layer;

          // Ground layer cannot cross blocked buildings or water (except at exact start/end)
          if (
            nextLayer === 'ground' &&
            !(nx === endGx && nz === endGz) &&
            isGroundBlocked(nx, nz)
          ) {
            continue;
          }

          const elevationPenalty = nextLayer === 'elevated' && clampedEndLayer === 'ground' ? 0.35 : 0;
          const rampPenalty = layerChanged ? 3.2 : 0;
          const ng = cur.g + stepDist + turnPenalty + elevationPenalty + rampPenalty;
          const stateKey = `${nx},${nz},${nextDir8},${nextLayer === 'elevated' ? 1 : 0}`;
          const prevBest = bestG.get(stateKey);
          if (prevBest !== undefined && prevBest <= ng + 1e-4) continue;
          bestG.set(stateKey, ng);

          const h =
            Math.hypot(endGx - nx, endGz - nz) +
            (nextLayer !== clampedEndLayer ? 3.0 : 0);
          const newIdx = pool.length;
          pool.push({
            gx: nx,
            gz: nz,
            dir8: nextDir8,
            layer: nextLayer,
            isRamp: layerChanged,
            g: ng,
            f: ng + h,
            parentIdx: curIdx,
          });
          openIndices.push(newIdx);
        }
      }
    }

    if (goalIdx < 0) {
      return {
        ...emptyPlan,
        reason: options.elevatedRailsUnlocked
          ? 'No valid rail path found around obstacles.'
          : 'Blocked by obstacles or water (unlock Elevated Rails to build overpasses).',
      };
    }

    // Reconstruct segment list
    const reversed: SearchNode[] = [];
    let walk = goalIdx;
    while (walk >= 0) {
      reversed.push(pool[walk]);
      walk = pool[walk].parentIdx;
    }
    reversed.reverse();

    const segments: SmartRailPlannedSegment[] = [];
    const ramps: Array<{ gx: number; gz: number; dir: CapytorioDirection }> = [];
    const supports: Array<{ gx: number; gz: number }> = [];
    let tilesSinceSupport = 0;

    for (let i = 0; i < reversed.length; i++) {
      const s = reversed[i];
      const prev = i > 0 ? reversed[i - 1] : null;
      const next = i + 1 < reversed.length ? reversed[i + 1] : null;
      // Smooth 16-direction interpolation at bends (22.5° half-diagonal transitions!)
      let dir16 = STEP8_DIR16[s.dir8] as RailDir16;
      if (prev && next) {
        const dPrev = STEP8_DIR16[prev.dir8];
        const dNext = STEP8_DIR16[next.dir8];
        let diff = (dNext - dPrev + 16) % 16;
        if (diff > 8) diff -= 16;
        if (Math.abs(diff) === 2) {
          dir16 = normalizeRailDir16(dPrev + diff / 2);
        }
      }

      const layerChanged = !!prev && prev.layer !== s.layer;
      const rampSlopeSign: -1 | 0 | 1 = layerChanged
        ? s.layer === 'elevated'
          ? 1
          : -1
        : 0;
      if (layerChanged) {
        const rampDir = ((Math.round(dir16 / 4) % 4 + 4) % 4) as CapytorioDirection;
        ramps.push({ gx: s.gx, gz: s.gz, dir: rampDir });
        tilesSinceSupport = 0;
      }

      segments.push({
        gx: s.gx,
        gz: s.gz,
        dir16,
        layer: s.layer,
        isRamp: layerChanged,
        rampElevation01: layerChanged ? 0.5 : s.layer === 'elevated' ? 1 : 0,
        rampSlopeSign,
      });

      // Automatically insert Rail Supports every <= 8 tiles on elevated spans
      // (supports are allowed over water, but skip ground tiles occupied by factory machines)
      if (s.layer === 'elevated' && !layerChanged) {
        tilesSinceSupport++;
        const groundMachineBlocked = Boolean(options.isTileBlockedGround?.(s.gx, s.gz));
        if (
          (tilesSinceSupport >= 8 && !groundMachineBlocked) ||
          tilesSinceSupport >= MAX_ELEVATED_SUPPORT_SPAN_TILES
        ) {
          if (!groundMachineBlocked) {
            supports.push({ gx: s.gx, gz: s.gz });
            tilesSinceSupport = 0;
          }
        }
      } else {
        tilesSinceSupport = 0;
      }
    }

    const lastSeg = segments[segments.length - 1];
    return {
      valid: true,
      startGx,
      startGz,
      endGx,
      endGz,
      startDir16: resolvedStartDir16,
      endDir16: lastSeg ? lastSeg.dir16 : resolvedStartDir16,
      startLayer: clampedStartLayer,
      endLayer: clampedEndLayer,
      segments,
      ramps,
      supports,
      requiredRails: segments.length,
      requiredRamps: ramps.length,
      requiredSupports: supports.length,
    };
  }

  /**
   * Commits a validated SmartRailPlan directly into the rail graph.
   */
  public commitSmartRailPlan(plan: SmartRailPlan): number {
    if (!plan.valid || plan.segments.length === 0) return 0;
    let added = 0;
    for (let i = 0; i < plan.segments.length; i++) {
      const seg = plan.segments[i];
      const key = railNodeKey(seg.gx, seg.gz, seg.layer);
      const existed = this.rails.has(key);
      this.addRailNode(
        seg.gx,
        seg.gz,
        seg.dir16,
        seg.layer,
        seg.isRamp,
        seg.rampElevation01,
        undefined,
        seg.rampSlopeSign
      );
      if (!existed) added++;
    }
    for (let i = 0; i < plan.ramps.length; i++) {
      const r = plan.ramps[i];
      const rk = `${r.gx},${r.gz}`;
      this.ramps.set(rk, {
        id: this.nextRampId++,
        gx: r.gx,
        gz: r.gz,
        dir: r.dir,
      });
      if (this.ghostRamps.delete(rk)) this.ghostRevision++;
    }
    for (let i = 0; i < plan.supports.length; i++) {
      this.addRailSupport(plan.supports[i].gx, plan.supports[i].gz);
    }
    this.blocksDirty = true;
    this.topologyRevision++;
    return added;
  }

  /**
   * Commits a validated SmartRailPlan as persistent translucent Rail Construction Ghosts
   * (Factorio 2.0 Rail Ghost Planner / Shift-drag mode).
   */
  public commitSmartRailPlanAsGhosts(plan: SmartRailPlan): number {
    if (!plan.valid || plan.segments.length === 0) return 0;
    let added = 0;
    for (let i = 0; i < plan.segments.length; i++) {
      const seg = plan.segments[i];
      const key = railNodeKey(seg.gx, seg.gz, seg.layer);
      if (this.rails.has(key)) continue;
      if (!this.ghostRails.has(key)) added++;
      this.ghostRails.set(key, { ...seg });
    }
    for (let i = 0; i < plan.ramps.length; i++) {
      const r = plan.ramps[i];
      const rk = `${r.gx},${r.gz}`;
      if (this.ramps.has(rk)) continue;
      this.ghostRamps.set(rk, { ...r });
    }
    for (let i = 0; i < plan.supports.length; i++) {
      const s = plan.supports[i];
      const sk = `${s.gx},${s.gz}`;
      if (this.supports.has(sk)) continue;
      this.ghostSupports.set(sk, { gx: s.gx, gz: s.gz });
    }
    if (added > 0 || plan.ramps.length > 0 || plan.supports.length > 0) {
      this.ghostRevision++;
    }
    return added;
  }

  public removeGhostRailAt(gx: number, gz: number): boolean {
    let removed = false;
    if (this.ghostRails.delete(railNodeKey(gx, gz, 'ground'))) removed = true;
    if (this.ghostRails.delete(railNodeKey(gx, gz, 'elevated'))) removed = true;
    if (this.ghostRamps.delete(`${gx},${gz}`)) removed = true;
    if (this.ghostSupports.delete(`${gx},${gz}`)) removed = true;
    if (removed) this.ghostRevision++;
    return removed;
  }

  public clearAllRailGhosts(): number {
    const count = this.ghostRails.size + this.ghostRamps.size + this.ghostSupports.size;
    if (count === 0) return 0;
    this.ghostRails.clear();
    this.ghostRamps.clear();
    this.ghostSupports.clear();
    this.ghostRevision++;
    return count;
  }

  public getTotalGhostCount(): number {
    return this.ghostRails.size + this.ghostRamps.size + this.ghostSupports.size;
  }

  /**
   * Materializes committed rail ghosts into live rails, ramps & supports up to available stock.
   */
  public materializeRailGhosts(budget: {
    freeBuild: boolean;
    rails: number;
    ramps: number;
    supports: number;
  }): { builtRails: number; builtRamps: number; builtSupports: number } {
    let builtRails = 0;
    let builtRamps = 0;
    let builtSupports = 0;
    let availRails = budget.freeBuild ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.floor(budget.rails));
    let availRamps = budget.freeBuild ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.floor(budget.ramps));
    let availSupports = budget.freeBuild
      ? Number.MAX_SAFE_INTEGER
      : Math.max(0, Math.floor(budget.supports));

    if (availRails > 0 && this.ghostRails.size > 0) {
      for (const [key, seg] of Array.from(this.ghostRails.entries())) {
        if (availRails <= 0) break;
        if (!this.rails.has(key)) {
          this.addRailNode(
            seg.gx,
            seg.gz,
            seg.dir16,
            seg.layer,
            seg.isRamp,
            seg.rampElevation01,
            undefined,
            seg.rampSlopeSign
          );
          builtRails++;
          availRails--;
        } else {
          this.ghostRails.delete(key);
        }
      }
    }

    if (availRamps > 0 && this.ghostRamps.size > 0) {
      for (const [key, r] of Array.from(this.ghostRamps.entries())) {
        if (availRamps <= 0) break;
        if (!this.ramps.has(key)) {
          this.ramps.set(key, {
            id: this.nextRampId++,
            gx: r.gx,
            gz: r.gz,
            dir: r.dir,
          });
          builtRamps++;
          availRamps--;
        }
        this.ghostRamps.delete(key);
      }
    }

    if (availSupports > 0 && this.ghostSupports.size > 0) {
      for (const [key, s] of Array.from(this.ghostSupports.entries())) {
        if (availSupports <= 0) break;
        if (!this.supports.has(key)) {
          this.addRailSupport(s.gx, s.gz);
          builtSupports++;
          availSupports--;
        } else {
          this.ghostSupports.delete(key);
        }
      }
    }

    if (builtRails > 0 || builtRamps > 0 || builtSupports > 0) {
      this.blocksDirty = true;
      this.topologyRevision++;
      this.ghostRevision++;
    }
    return { builtRails, builtRamps, builtSupports };
  }

  public anchorRailGhostPlanner(
    gx: number,
    gz: number,
    dir16: RailDir16,
    layer: RailLayer,
    headingLocked = false
  ): void {
    const existing = this.railsByPacked.get(packRailCoord(gx, gz, layer === 'elevated' ? 1 : 0));
    this.ghostPlanner.active = true;
    this.ghostPlanner.anchorGx = gx;
    this.ghostPlanner.anchorGz = gz;
    this.ghostPlanner.anchorDir16 = existing ? existing.dir16 : normalizeRailDir16(dir16);
    this.ghostPlanner.anchorLayer = existing ? existing.layer : layer;
    this.ghostPlanner.targetDir16 = null;
    this.ghostPlanner.headingLocked = headingLocked || Boolean(existing);
  }

  public cancelRailGhostPlanner(): void {
    this.ghostPlanner.active = false;
    this.ghostPlanner.targetDir16 = null;
    this.ghostPlanner.headingLocked = false;
    this.activeSmartRailPreview = null;
  }

  public rotateRailGhostPlannerTarget(ccw = false): RailDir16 {
    const step = ccw ? -2 : 2;
    const base = this.ghostPlanner.targetDir16 ?? this.ghostPlanner.anchorDir16;
    const next = normalizeRailDir16(base + step);
    this.ghostPlanner.targetDir16 = next;
    return next;
  }

  public setRailGhostMode(enabled: boolean): boolean {
    this.ghostPlanner.ghostModeEnabled = Boolean(enabled);
    return this.ghostPlanner.ghostModeEnabled;
  }

  public toggleRailGhostMode(): boolean {
    this.ghostPlanner.ghostModeEnabled = !this.ghostPlanner.ghostModeEnabled;
    return this.ghostPlanner.ghostModeEnabled;
  }

  // =========================================================================
  // TRAIN GROUPS, INTERRUPTS & ROLLING STOCK
  // =========================================================================

  public upsertTrainGroup(group: TrainGroup): TrainGroup {
    const cleanName = group.name.trim() || 'Default Group';
    const cloned: TrainGroup = {
      name: cleanName,
      schedule: group.schedule.map((s) => ({
        station: s.station,
        temporary: s.temporary,
        waitConditions: s.waitConditions.map((w) => ({ ...w })),
      })),
      interrupts: group.interrupts.map((ir) => ({
        ...ir,
        waitConditions: ir.waitConditions.map((w) => ({ ...w })),
      })),
    };
    this.trainGroups.set(cleanName, cloned);
    // Synchronize all trains belonging to this group (Factorio 2.0 Train Groups)
    for (let i = 0; i < this.trains.length; i++) {
      const tr = this.trains[i];
      if (tr.groupName === cleanName) {
        tr.schedule = cloned.schedule.map((s) => ({
          station: s.station,
          temporary: s.temporary,
          waitConditions: s.waitConditions.map((w) => ({ ...w })),
        }));
        tr.interrupts = cloned.interrupts.map((ir) => ({
          ...ir,
          waitConditions: ir.waitConditions.map((w) => ({ ...w })),
        }));
        if (tr.scheduleIndex >= tr.schedule.length) tr.scheduleIndex = 0;
      }
    }
    this.topologyRevision++;
    return cloned;
  }

  public assignTrainToGroup(trainId: number, groupName: string): boolean {
    const train = this.trains.find((t) => t.id === trainId);
    if (!train) return false;
    const cleanName = groupName.trim();
    train.groupName = cleanName;
    const group = this.trainGroups.get(cleanName);
    if (group) {
      train.schedule = group.schedule.map((s) => ({
        station: s.station,
        temporary: s.temporary,
        waitConditions: s.waitConditions.map((w) => ({ ...w })),
      }));
      train.interrupts = group.interrupts.map((ir) => ({
        ...ir,
        waitConditions: ir.waitConditions.map((w) => ({ ...w })),
      }));
      train.scheduleIndex = 0;
    } else if (cleanName) {
      this.upsertTrainGroup({
        name: cleanName,
        schedule: train.schedule,
        interrupts: train.interrupts,
      });
    }
    this.topologyRevision++;
    return true;
  }

  /**
   * Spawns a rolling-stock car (`locomotive`, `cargo_wagon`, `fluid_wagon`) onto a rail node.
   * Automatically couples to an existing nearby train on the same track within 7 meters.
   */
  public spawnRollingStock(
    kind: TrainCarKind,
    gx: number,
    gz: number,
    layer: RailLayer = 'ground',
    quality: CapytorioQualityId = 'normal',
    machineId?: number,
    allowStandalone = false
  ): CapytorioTrain | null {
    const railKey = this.findNearestRailKey(gx, gz, layer, 2);
    const rail = railKey ? this.rails.get(railKey) : undefined;
    if (!rail && !allowStandalone) return null;
    const wx = (rail ? rail.gx : gx) * CAPYTORIO_TILE_SIZE;
    const wz = (rail ? rail.gz : gz) * CAPYTORIO_TILE_SIZE;
    const wy = rail
      ? rail.isRamp
        ? rail.rampElevation01 * ELEVATED_RAIL_HEIGHT_M
        : rail.layer === 'elevated'
          ? ELEVATED_RAIL_HEIGHT_M
          : 0
      : layer === 'elevated'
        ? ELEVATED_RAIL_HEIGHT_M
        : 0;
    const effectiveLayer: RailLayer = rail ? rail.layer : layer;

    const newCar: CapytorioTrainCar = {
      id: this.nextCarId++,
      kind,
      quality,
      worldX: wx,
      worldY: wy,
      worldZ: wz,
      yaw: rail ? RAIL_DIR16_YAW[rail.dir16] : 0,
      pitch: 0,
      layer: effectiveLayer,
      fuelItem: kind === 'locomotive' ? 'coal' : null,
      fuelMj: kind === 'locomotive' ? 4 : 0,
      fuelAccelMult: 1.0,
      fuelInventory: {},
      cargo: {},
      fluidId: null,
      fluidAmount: 0,
      fluidTemperature: 15,
      machineId,
    };

    // Couple to existing train if tail or head is within 7.5m on the same layer
    for (let ti = 0; ti < this.trains.length; ti++) {
      const tr = this.trains[ti];
      if (tr.cars.length === 0) continue;
      const tail = tr.cars[tr.cars.length - 1];
      if (tail.layer !== effectiveLayer) continue;
      const dist = Math.hypot(tail.worldX - wx, tail.worldZ - wz);
      if (dist <= 7.5) {
        tr.cars.push(newCar);
        this.topologyRevision++;
        return tr;
      }
    }

    const id = this.nextTrainId++;
    const train: CapytorioTrain = {
      id,
      name: `Train #${id}`,
      mode: 'manual',
      groupName: '',
      cars: [newCar],
      pathKeys: railKey ? [railKey] : [],
      pathCursor: 0,
      speedMps: 0,
      maxSpeedMps: 60,
      scheduleIndex: 0,
      schedule: [],
      interrupts: [],
      state: 'stopped_manual',
      waitTimerSec: 0,
      inactivityTimerSec: 0,
      dockedStopId: null,
      reservedBlockIds: [],
      mountedByPlayer: false,
    };
    this.trains.push(train);
    this.topologyRevision++;
    return train;
  }

  public addFuelToTrain(trainId: number, fuelItem: CapytorioItemId, amount: number): number {
    const spec = CHEMICAL_FUEL_SPECS[fuelItem];
    if (!spec || amount <= 0) return 0;
    const train = this.trains.find((t) => t.id === trainId);
    if (!train) return 0;
    let added = 0;
    for (let i = 0; i < train.cars.length && added < amount; i++) {
      const car = train.cars[i];
      if (car.kind !== 'locomotive') continue;
      const maxStack = getCapytorioItemStackSize(fuelItem) * 3;
      const cur = car.fuelInventory[fuelItem] ?? 0;
      const take = Math.min(amount - added, Math.max(0, maxStack - cur));
      if (take > 0) {
        car.fuelInventory[fuelItem] = cur + take;
        added += take;
      }
    }
    return added;
  }

  private isTransitionAllowedBySignals(fromKey: string, toKey: string): boolean {
    // Check if an opposing one-way signal faces `toKey -> fromKey` without a paired forward signal
    const opposingSigs = this.signalLookupByGuardedKey.get(fromKey);
    if (!opposingSigs || opposingSigs.length === 0) return true;
    let hasOpposing = false;
    for (let i = 0; i < opposingSigs.length; i++) {
      if (opposingSigs[i].approachNodeKey === toKey) {
        hasOpposing = true;
        break;
      }
    }
    if (!hasOpposing) return true;
    const forwardSigs = this.signalLookupByGuardedKey.get(toKey);
    if (forwardSigs) {
      for (let i = 0; i < forwardSigs.length; i++) {
        if (forwardSigs[i].approachNodeKey === fromKey) return true;
      }
    }
    return false;
  }

  public findPathBetweenRailKeys(startKey: string, goalKey: string): string[] | null {
    if (this.blocksDirty) this.rebuildBlocks();
    if (startKey === goalKey) return [startKey];
    const startNode = this.rails.get(startKey);
    const goalNode = this.rails.get(goalKey);
    if (!startNode || !goalNode) return null;

    interface PathNode {
      key: string;
      g: number;
      f: number;
      parent: number;
    }
    const pool: PathNode[] = [
      {
        key: startKey,
        g: 0,
        f: Math.hypot(goalNode.gx - startNode.gx, goalNode.gz - startNode.gz),
        parent: -1,
      },
    ];
    const open: number[] = [0];
    const bestG = new Map<string, number>();
    bestG.set(startKey, 0);

    let foundIdx = -1;
    while (open.length > 0 && pool.length < 4096) {
      let bestPos = 0;
      let bestF = pool[open[0]].f;
      for (let i = 1; i < open.length; i++) {
        if (pool[open[i]].f < bestF) {
          bestF = pool[open[i]].f;
          bestPos = i;
        }
      }
      const curIdx = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();
      const cur = pool[curIdx];
      if (cur.key === goalKey) {
        foundIdx = curIdx;
        break;
      }
      const curNode = this.rails.get(cur.key);
      if (!curNode) continue;
      const parentKey = cur.parent >= 0 ? pool[cur.parent].key : null;
      const neighbors = this.getConnectedNeighborKeys(cur.key);
      for (let i = 0; i < neighbors.length; i++) {
        const nk = neighbors[i];
        // Disallow immediate 180-degree reversal onto the previous tile
        if (nk === parentKey) continue;
        // Respect one-way rail signals
        if (!this.isTransitionAllowedBySignals(cur.key, nk)) continue;
        const nNode = this.rails.get(nk);
        if (!nNode) continue;
        const step = Math.hypot(nNode.gx - curNode.gx, nNode.gz - curNode.gz);
        const ng = cur.g + step;
        const prev = bestG.get(nk);
        if (prev !== undefined && prev <= ng + 1e-4) continue;
        bestG.set(nk, ng);
        const h = Math.hypot(goalNode.gx - nNode.gx, goalNode.gz - nNode.gz);
        const idx = pool.length;
        pool.push({ key: nk, g: ng, f: ng + h, parent: curIdx });
        open.push(idx);
      }
    }

    if (foundIdx < 0) return null;
    const out: string[] = [];
    let walk = foundIdx;
    while (walk >= 0) {
      out.push(pool[walk].key);
      walk = pool[walk].parent;
    }
    out.reverse();
    return out;
  }

  /** Evaluates Factorio 2.0 Train Interrupts (fuel-low, wildcard item/fluid, circuit condition). */
  private evaluateTrainInterrupts(
    train: CapytorioTrain,
    stop: TrainStopNode | null,
    callbacks?: RailStepCallbacks
  ): boolean {
    if (train.interrupts.length === 0) return false;
    // Do not stack duplicate temporary interrupt stops
    if (train.schedule.some((s) => s.temporary)) return false;

    for (let i = 0; i < train.interrupts.length; i++) {
      const rule = train.interrupts[i];
      let triggered = false;
      let resolvedStation = rule.targetStation;

      if (rule.triggerType === 'fuel_low') {
        const threshold = rule.fuelThresholdMj ?? 8;
        let totalFuelMj = 0;
        for (let ci = 0; ci < train.cars.length; ci++) {
          const car = train.cars[ci];
          if (car.kind !== 'locomotive') continue;
          totalFuelMj += car.fuelMj;
          for (const [fItem, count] of Object.entries(car.fuelInventory)) {
            const sp = CHEMICAL_FUEL_SPECS[fItem];
            if (sp && typeof count === 'number' && count > 0) {
              totalFuelMj += sp.mj * count;
            }
          }
        }
        if (totalFuelMj < threshold) {
          triggered = true;
        }
      } else if (rule.triggerType === 'wildcard_item') {
        const dominantItem = this.getDominantCargoItem(train);
        if (dominantItem) {
          resolvedStation = rule.targetStation.replace(/\[item\]/gi, dominantItem);
          if (this.hasStopNamed(resolvedStation)) {
            triggered = true;
          }
        }
      } else if (rule.triggerType === 'wildcard_fluid') {
        const dominantFluid = this.getDominantFluid(train);
        if (dominantFluid) {
          resolvedStation = rule.targetStation.replace(/\[fluid\]/gi, dominantFluid);
          if (this.hasStopNamed(resolvedStation)) {
            triggered = true;
          }
        }
      } else if (rule.triggerType === 'circuit_condition' && rule.signalId && callbacks?.getCircuitSignal) {
        const sigVal = callbacks.getCircuitSignal(stop?.machineId, rule.signalId);
        if (compareValue(sigVal, rule.comparator, rule.count ?? 1)) {
          triggered = true;
        }
      } else if (rule.triggerType === 'destination_full') {
        const nextRec = train.schedule[train.scheduleIndex];
        if (nextRec && !this.findAvailableStopByName(nextRec.station, train.id)) {
          triggered = true;
        }
      }

      if (triggered && this.hasStopNamed(resolvedStation)) {
        const tempStop: TrainScheduleRecord = {
          station: resolvedStation,
          waitConditions: rule.waitConditions.map((w) => ({ ...w })),
          temporary: true,
        };
        train.schedule.splice(train.scheduleIndex, 0, tempStop);
        return true;
      }
    }
    return false;
  }

  private getDominantCargoItem(train: CapytorioTrain): CapytorioItemId | null {
    let bestItem: CapytorioItemId | null = null;
    let bestCount = 0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind !== 'cargo_wagon') continue;
      for (const [id, count] of Object.entries(car.cargo)) {
        if (typeof count === 'number' && count > bestCount) {
          bestCount = count;
          bestItem = id as CapytorioItemId;
        }
      }
    }
    return bestItem;
  }

  private getDominantFluid(train: CapytorioTrain): CapytorioFluidId | null {
    let bestFluid: CapytorioFluidId | null = null;
    let bestAmt = 0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind === 'fluid_wagon' && car.fluidId && car.fluidAmount > bestAmt) {
        bestAmt = car.fluidAmount;
        bestFluid = car.fluidId;
      }
    }
    return bestFluid;
  }

  private hasStopNamed(name: string): boolean {
    for (const stop of this.stops.values()) {
      if (stop.name === name && stop.railKey) return true;
    }
    return false;
  }

  private findAvailableStopByName(name: string, trainId: number): TrainStopNode | null {
    for (const stop of this.stops.values()) {
      if (stop.name !== name || !stop.railKey) continue;
      if (stop.trainLimit > 0 && stop.stoppedTrainId !== null && stop.stoppedTrainId !== trainId) {
        continue;
      }
      return stop;
    }
    return null;
  }

  private checkTrainWaitConditions(
    train: CapytorioTrain,
    record: TrainScheduleRecord,
    stop: TrainStopNode | null,
    callbacks?: RailStepCallbacks
  ): boolean {
    if (record.waitConditions.length === 0) return true;
    for (let i = 0; i < record.waitConditions.length; i++) {
      const cond = record.waitConditions[i];
      switch (cond.type) {
        case 'time_passed':
          if (train.waitTimerSec < (cond.seconds ?? 5)) return false;
          break;
        case 'inactivity':
          if (train.inactivityTimerSec < (cond.seconds ?? 5)) return false;
          break;
        case 'full_cargo': {
          let hasCargoOrFluid = false;
          for (let ci = 0; ci < train.cars.length; ci++) {
            const car = train.cars[ci];
            if (car.kind === 'fluid_wagon') {
              hasCargoOrFluid = true;
              if (car.fluidAmount < FLUID_WAGON_CAPACITY - 1) return false;
            } else if (car.kind === 'cargo_wagon') {
              hasCargoOrFluid = true;
              const slots = this.getCargoWagonUsedSlots(car);
              const maxSlots = this.getCargoWagonMaxSlots(car);
              if (slots < maxSlots) return false;
            }
          }
          if (!hasCargoOrFluid) return true;
          break;
        }
        case 'empty_cargo': {
          for (let ci = 0; ci < train.cars.length; ci++) {
            const car = train.cars[ci];
            if (car.kind === 'fluid_wagon' && car.fluidAmount > 0.5) return false;
            if (car.kind === 'cargo_wagon' && this.getCargoWagonTotalItems(car) > 0) return false;
          }
          break;
        }
        case 'item_count': {
          if (!cond.itemId) break;
          let sum = 0;
          for (let ci = 0; ci < train.cars.length; ci++) {
            sum += train.cars[ci].cargo[cond.itemId] ?? 0;
          }
          if (!compareValue(sum, cond.comparator, cond.count ?? 1)) return false;
          break;
        }
        case 'fluid_count': {
          if (!cond.fluidId) break;
          let sum = 0;
          for (let ci = 0; ci < train.cars.length; ci++) {
            const car = train.cars[ci];
            if (car.kind === 'fluid_wagon' && car.fluidId === cond.fluidId) {
              sum += car.fluidAmount;
            }
          }
          if (!compareValue(sum, cond.comparator, cond.count ?? 1000)) return false;
          break;
        }
        case 'circuit_condition': {
          if (!cond.signalId || !callbacks?.getCircuitSignal) return false;
          const sigVal = callbacks.getCircuitSignal(stop?.machineId, cond.signalId);
          if (!compareValue(sigVal, cond.comparator, cond.count ?? 1)) return false;
          break;
        }
      }
    }
    return true;
  }

  public getCargoWagonMaxSlots(car: CapytorioTrainCar): number {
    const level = CAPYTORIO_QUALITY_TIERS[car.quality]?.level ?? 0;
    const qMult = level >= 5 ? 2.5 : 1 + 0.25 * level;
    return Math.round(40 * qMult);
  }

  public getCargoWagonUsedSlots(car: CapytorioTrainCar): number {
    let slots = 0;
    for (const [itemId, count] of Object.entries(car.cargo)) {
      if (typeof count === 'number' && count > 0) {
        const stack = getCapytorioItemStackSize(itemId as CapytorioItemId);
        slots += Math.ceil(count / Math.max(1, stack));
      }
    }
    return slots;
  }

  public getCargoWagonTotalItems(car: CapytorioTrainCar): number {
    let total = 0;
    for (const count of Object.values(car.cargo)) {
      if (typeof count === 'number' && count > 0) total += count;
    }
    return total;
  }

  private consumeTrainFuel(train: CapytorioTrain, dt: number, activeThrust: boolean): {
    hasFuel: boolean;
    powerMw: number;
    accelMult: number;
    topSpeedMult: number;
  } {
    let totalPowerMw = 0;
    let bestAccel = 1.0;
    let bestTopMult = 1.0;
    let locoCount = 0;

    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind !== 'locomotive') continue;
      locoCount++;
      const qLevel = CAPYTORIO_QUALITY_TIERS[car.quality]?.level ?? 0;
      const qPowerMult = 1.0 + 0.2 * qLevel;
      const drawMw = 0.6 * qPowerMult; // 600 kW base Factorio locomotive

      if (car.fuelMj <= 1e-4) {
        // Pull next chemical fuel item from locomotive fuelInventory
        for (const [itemId, count] of Object.entries(car.fuelInventory)) {
          const sp = CHEMICAL_FUEL_SPECS[itemId];
          if (sp && typeof count === 'number' && count > 0) {
            car.fuelInventory[itemId as CapytorioItemId] = count - 1;
            if ((car.fuelInventory[itemId as CapytorioItemId] ?? 0) <= 0) {
              delete car.fuelInventory[itemId as CapytorioItemId];
            }
            car.fuelItem = itemId as CapytorioItemId;
            car.fuelMj = sp.mj;
            car.fuelAccelMult = sp.accelMult;
            break;
          }
        }
      }

      if (car.fuelMj > 1e-4) {
        if (activeThrust) {
          car.fuelMj = Math.max(0, car.fuelMj - drawMw * dt);
        }
        totalPowerMw += drawMw;
        const sp = car.fuelItem ? CHEMICAL_FUEL_SPECS[car.fuelItem] : undefined;
        if (sp) {
          if (sp.accelMult > bestAccel) bestAccel = sp.accelMult;
          if (sp.topSpeedMult > bestTopMult) bestTopMult = sp.topSpeedMult;
        }
      }
    }

    this.fuelStepScratch.hasFuel = locoCount > 0 && totalPowerMw > 0;
    this.fuelStepScratch.powerMw = totalPowerMw;
    this.fuelStepScratch.accelMult = bestAccel;
    this.fuelStepScratch.topSpeedMult = bestTopMult;
    return this.fuelStepScratch;
  }

  // =========================================================================
  // DRIVABLE VEHICLES: CAR, TANK & 8-LEG IK SPIDERTRON
  // =========================================================================

  public spawnVehicle(
    kind: DrivableVehicleKind,
    worldX: number,
    worldZ: number,
    yaw = 0,
    machineId?: number
  ): CapytorioVehicle {
    const legFootWorld = new Float32Array(24);
    const legStepPhase = new Float32Array(8);
    const legStartX = new Float32Array(8);
    const legStartZ = new Float32Array(8);
    const legTargetX = new Float32Array(8);
    const legTargetZ = new Float32Array(8);
    for (let li = 0; li < 8; li++) {
      const ang = yaw + SPIDER_LEG_ANGLES[li];
      const fx = worldX + Math.sin(ang) * SPIDER_LEG_REACH_M;
      const fz = worldZ - Math.cos(ang) * SPIDER_LEG_REACH_M;
      legFootWorld[li * 3] = fx;
      legFootWorld[li * 3 + 1] = 0;
      legFootWorld[li * 3 + 2] = fz;
      legStartX[li] = fx;
      legStartZ[li] = fz;
      legTargetX[li] = fx;
      legTargetZ[li] = fz;
      legStepPhase[li] = 1;
    }

    const vehicle: CapytorioVehicle = {
      id: this.nextVehicleId++,
      kind,
      worldX,
      worldY: 0,
      worldZ,
      yaw,
      turretYaw: yaw,
      speedMps: 0,
      fuelItem: kind === 'spidertron' ? null : 'coal',
      fuelMj: kind === 'spidertron' ? 9999 : 4,
      fuelInventory: kind === 'spidertron' ? {} : { coal: 10 },
      trunk: {},
      ammoItem: kind === 'tank' ? 'cannon_shell' : null,
      ammoCount: kind === 'tank' ? 20 : 0,
      equipmentGrid:
        kind === 'tank'
          ? { armorId: 'power_armor', modules: [], storedEnergyMj: 0 }
          : kind === 'spidertron'
            ? { armorId: 'power_armor_mk2', modules: [], storedEnergyMj: 10 }
            : undefined,
      remoteTarget: null,
      fireCooldownSec: 0,
      legFootWorld,
      legStepPhase,
      legStartX,
      legStartZ,
      legTargetX,
      legTargetZ,
      mountedByPlayer: false,
      machineId,
    };
    this.vehicles.push(vehicle);
    this.topologyRevision++;
    return vehicle;
  }

  public removeVehicle(vehicleId: number): CapytorioVehicle | null {
    const idx = this.vehicles.findIndex((v) => v.id === vehicleId);
    if (idx < 0) return null;
    const [removed] = this.vehicles.splice(idx, 1);
    this.topologyRevision++;
    return removed;
  }

  public removeVehicleAtTile(gx: number, gz: number, maxRadiusM = CAPYTORIO_TILE_SIZE * 1.4): CapytorioVehicle | null {
    const wx = gx * CAPYTORIO_TILE_SIZE;
    const wz = gz * CAPYTORIO_TILE_SIZE;
    let bestIdx = -1;
    let bestDist = maxRadiusM;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const d = Math.hypot(v.worldX - wx, v.worldZ - wz);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return null;
    const [removed] = this.vehicles.splice(bestIdx, 1);
    this.topologyRevision++;
    return removed;
  }

  public removeTrainCarAtTile(
    gx: number,
    gz: number,
    maxRadiusM = CAPYTORIO_TILE_SIZE * 1.5
  ): CapytorioTrainCar | null {
    const wx = gx * CAPYTORIO_TILE_SIZE;
    const wz = gz * CAPYTORIO_TILE_SIZE;
    let bestTrainIdx = -1;
    let bestCarIdx = -1;
    let bestDist = maxRadiusM;
    for (let ti = 0; ti < this.trains.length; ti++) {
      const tr = this.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        const d = Math.hypot(c.worldX - wx, c.worldZ - wz);
        if (d <= bestDist) {
          bestDist = d;
          bestTrainIdx = ti;
          bestCarIdx = ci;
        }
      }
    }
    if (bestTrainIdx < 0 || bestCarIdx < 0) return null;
    const tr = this.trains[bestTrainIdx];
    const [removed] = tr.cars.splice(bestCarIdx, 1);
    if (tr.cars.length === 0) {
      if (tr.dockedStopId !== null) {
        const st = this.stops.get(tr.dockedStopId);
        if (st && st.stoppedTrainId === tr.id) st.stoppedTrainId = null;
      }
      tr.reservedBlockIds.length = 0;
      this.trains.splice(bestTrainIdx, 1);
    }
    this.topologyRevision++;
    return removed;
  }

  public removeTrainCarByMachineId(machineId: number): CapytorioTrainCar | null {
    for (let ti = 0; ti < this.trains.length; ti++) {
      const tr = this.trains[ti];
      const ci = tr.cars.findIndex((c) => c.machineId === machineId);
      if (ci >= 0) {
        const [removed] = tr.cars.splice(ci, 1);
        if (tr.cars.length === 0) {
          if (tr.dockedStopId !== null) {
            const st = this.stops.get(tr.dockedStopId);
            if (st && st.stoppedTrainId === tr.id) st.stoppedTrainId = null;
          }
          tr.reservedBlockIds.length = 0;
          this.trains.splice(ti, 1);
        }
        this.topologyRevision++;
        return removed;
      }
    }
    return null;
  }

  public setSpidertronRemoteTarget(vehicleId: number, wx: number, wz: number): boolean {
    const v = this.vehicles.find((veh) => veh.id === vehicleId && veh.kind === 'spidertron');
    if (!v) return false;
    v.remoteTarget = { wx, wz };
    return true;
  }

  public findNearestMountable(
    playerWx: number,
    playerWz: number,
    maxDistM = 7.5
  ): { kind: 'vehicle'; vehicle: CapytorioVehicle; dist: number } | { kind: 'train'; train: CapytorioTrain; dist: number } | null {
    let bestDist = maxDistM;
    let bestVeh: CapytorioVehicle | null = null;
    let bestTrain: CapytorioTrain | null = null;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const d = Math.hypot(v.worldX - playerWx, v.worldZ - playerWz);
      if (d < bestDist) {
        bestDist = d;
        bestVeh = v;
        bestTrain = null;
      }
    }
    for (let i = 0; i < this.trains.length; i++) {
      const t = this.trains[i];
      const head = t.cars[0];
      if (!head) continue;
      const d = Math.hypot(head.worldX - playerWx, head.worldZ - playerWz);
      if (d < bestDist) {
        bestDist = d;
        bestTrain = t;
        bestVeh = null;
      }
    }
    if (bestVeh) return { kind: 'vehicle', vehicle: bestVeh, dist: bestDist };
    if (bestTrain) return { kind: 'train', train: bestTrain, dist: bestDist };
    return null;
  }

  public getMountedVehicle(): CapytorioVehicle | null {
    for (let i = 0; i < this.vehicles.length; i++) {
      if (this.vehicles[i].mountedByPlayer) return this.vehicles[i];
    }
    return null;
  }

  public getMountedTrain(): CapytorioTrain | null {
    for (let i = 0; i < this.trains.length; i++) {
      if (this.trains[i].mountedByPlayer) return this.trains[i];
    }
    return null;
  }

  public embarkNearest(playerWx: number, playerWz: number, maxDistM = 7.5): boolean {
    if (this.getMountedVehicle() || this.getMountedTrain()) return false;
    const hit = this.findNearestMountable(playerWx, playerWz, maxDistM);
    if (!hit) return false;
    if (hit.kind === 'vehicle') {
      hit.vehicle.mountedByPlayer = true;
      hit.vehicle.remoteTarget = null;
      return true;
    }
    hit.train.mountedByPlayer = true;
    return true;
  }

  public disembarkPlayer(
    isBlocked?: (wx: number, wz: number) => boolean
  ): { wx: number; wz: number } | null {
    const pickSafeExit = (cx: number, cz: number, yaw: number): { wx: number; wz: number } => {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      // Probe right, left, rear, front at 3.2m then 4.8m so player is never dropped into water or a building
      const radii = [3.2, 4.8];
      const dirs: readonly [number, number][] = [
        [cosY, sinY],
        [-cosY, -sinY],
        [-sinY, cosY],
        [sinY, -cosY],
      ];
      for (let ri = 0; ri < radii.length; ri++) {
        const r = radii[ri];
        for (let di = 0; di < dirs.length; di++) {
          const ex = cx + dirs[di][0] * r;
          const ez = cz + dirs[di][1] * r;
          if (!isBlocked || !isBlocked(ex, ez)) {
            return { wx: ex, wz: ez };
          }
        }
      }
      return { wx: cx + cosY * 3.2, wz: cz + sinY * 3.2 };
    };

    const v = this.getMountedVehicle();
    if (v) {
      v.mountedByPlayer = false;
      v.speedMps *= 0.25;
      return pickSafeExit(v.worldX, v.worldZ, v.yaw);
    }
    const t = this.getMountedTrain();
    if (t) {
      t.mountedByPlayer = false;
      const head = t.cars[0];
      if (!head) return null;
      return pickSafeExit(head.worldX, head.worldZ, -head.yaw);
    }
    return null;
  }

  /**
   * Drives the currently mounted vehicle or manual locomotive using unified WASD / mobile joystick input.
   * `steerInput` in [-1..1] (+right / -left), `throttleInput` in [-1..1] (+forward / -reverse).
   * Returns a reused scratch pose object (zero per-frame allocations).
   */
  public applyPlayerDriveInput(
    dt: number,
    steerInput: number,
    throttleInput: number,
    firePressed = false,
    callbacks?: RailStepCallbacks
  ): { wx: number; wy: number; wz: number; yaw: number; firedWeapon: boolean } | null {
    const v = this.getMountedVehicle();
    if (v) {
      return this.stepVehicleMotion(v, dt, steerInput, throttleInput, firePressed, callbacks);
    }
    const tr = this.getMountedTrain();
    if (tr) {
      if (tr.mode === 'manual') {
        const fuel = this.consumeTrainFuel(tr, dt, Math.abs(throttleInput) > 0.05);
        if (fuel.hasFuel && Math.abs(throttleInput) > 0.05) {
          const accel = 18 * fuel.accelMult;
          tr.speedMps = Math.max(
            -35,
            Math.min(72 * fuel.topSpeedMult, tr.speedMps + throttleInput * accel * dt)
          );
          tr.state = 'moving';
        } else {
          // Smooth braking
          const decel = 26 * dt;
          if (Math.abs(tr.speedMps) <= decel) tr.speedMps = 0;
          else tr.speedMps -= Math.sign(tr.speedMps) * decel;
          if (tr.speedMps === 0) tr.state = 'stopped_manual';
        }
        this.advanceTrainAlongRails(tr, dt);
      }
      const head = tr.cars[0];
      if (!head) return null;
      this.drivePoseScratch.wx = head.worldX;
      this.drivePoseScratch.wy = head.worldY + 1.2;
      this.drivePoseScratch.wz = head.worldZ;
      this.drivePoseScratch.yaw = -head.yaw;
      this.drivePoseScratch.firedWeapon = false;
      return this.drivePoseScratch;
    }
    return null;
  }

  private stepVehicleMotion(
    v: CapytorioVehicle,
    dt: number,
    steerInput: number,
    throttleInput: number,
    firePressed: boolean,
    callbacks?: RailStepCallbacks
  ): { wx: number; wy: number; wz: number; yaw: number; firedWeapon: boolean } {
    if (v.fireCooldownSec > 0) v.fireCooldownSec = Math.max(0, v.fireCooldownSec - dt);

    let hasFuel = v.kind === 'spidertron';
    if (!hasFuel) {
      const burnMw = v.kind === 'tank' ? 0.6 : 0.15;
      if (v.fuelMj <= 1e-4) {
        for (const [fItem, count] of Object.entries(v.fuelInventory)) {
          const sp = CHEMICAL_FUEL_SPECS[fItem];
          if (sp && typeof count === 'number' && count > 0) {
            v.fuelInventory[fItem as CapytorioItemId] = count - 1;
            if ((v.fuelInventory[fItem as CapytorioItemId] ?? 0) <= 0) {
              delete v.fuelInventory[fItem as CapytorioItemId];
            }
            v.fuelItem = fItem as CapytorioItemId;
            v.fuelMj = sp.mj;
            break;
          }
        }
      }
      hasFuel = v.fuelMj > 1e-4;
      if (hasFuel && Math.abs(throttleInput) > 0.05) {
        v.fuelMj = Math.max(0, v.fuelMj - burnMw * dt);
      }
    }

    const maxFwd = v.kind === 'car' ? 22 : v.kind === 'tank' ? 12.5 : 15.5;
    const maxRev = v.kind === 'car' ? -10 : -7.5;
    const accel = v.kind === 'car' ? 26 : v.kind === 'tank' ? 14 : 28;

    if (v.kind === 'spidertron') {
      // Spidertron omnidirectional smooth turning + stepping over all obstacles & shallow water
      if (Math.abs(steerInput) > 0.04 || Math.abs(throttleInput) > 0.04) {
        const targetYaw = Math.atan2(steerInput, throttleInput);
        let diff = targetYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.yaw += Math.max(-5.5 * dt, Math.min(5.5 * dt, diff));
        const mag = Math.min(1, Math.hypot(steerInput, throttleInput));
        v.speedMps = Math.min(maxFwd * mag, v.speedMps + accel * dt);
      } else {
        v.speedMps = Math.max(0, v.speedMps - 32 * dt);
      }
      v.worldX += Math.sin(v.yaw) * v.speedMps * dt;
      v.worldZ += -Math.cos(v.yaw) * v.speedMps * dt;
      // Keep worldY grounded at 0 (renderer elevates dome +1.55m and hips +1.45m consistently)
      v.worldY = 0;
      v.turretYaw = v.yaw;
      this.stepSpidertronLegIk(v, dt);
    } else {
      // Car (Ackermann turning) & Tank (pivot-in-place tracks)
      if (hasFuel && Math.abs(throttleInput) > 0.05) {
        v.speedMps = Math.max(maxRev, Math.min(maxFwd, v.speedMps + throttleInput * accel * dt));
      } else {
        const drag = (v.kind === 'tank' ? 18 : 14) * dt;
        if (Math.abs(v.speedMps) <= drag) v.speedMps = 0;
        else v.speedMps -= Math.sign(v.speedMps) * drag;
      }

      if (v.kind === 'tank') {
        v.yaw += steerInput * 2.1 * dt;
        v.turretYaw = v.yaw;
      } else {
        // Car turns proportionally to speed
        const steerFactor = Math.min(1, Math.abs(v.speedMps) / 4.5);
        const dirSign = v.speedMps >= -0.05 ? 1 : -1;
        v.yaw += steerInput * 2.8 * steerFactor * dirSign * dt;
        v.turretYaw = v.yaw;
      }

      const nextX = v.worldX + Math.sin(v.yaw) * v.speedMps * dt;
      const nextZ = v.worldZ - Math.cos(v.yaw) * v.speedMps * dt;

      if (v.kind === 'tank') {
        callbacks?.clearTreeAtWorld?.(nextX, nextZ);
      }

      if (callbacks?.isWorldBlockedForGroundVehicle?.(nextX, nextZ)) {
        v.speedMps *= -0.15;
      } else {
        v.worldX = nextX;
        v.worldZ = nextZ;
      }
      v.worldY = 0;
    }

    let firedWeapon = false;
    if (firePressed && v.fireCooldownSec <= 0 && (v.kind === 'tank' || v.kind === 'car')) {
      v.fireCooldownSec = v.kind === 'tank' ? 1.2 : 0.25;
      if (v.ammoCount > 0) v.ammoCount--;
      firedWeapon = true;
    }

    this.drivePoseScratch.wx = v.worldX;
    this.drivePoseScratch.wy = v.kind === 'spidertron' ? 1.55 : v.worldY + 0.9;
    this.drivePoseScratch.wz = v.worldZ;
    this.drivePoseScratch.yaw = v.yaw;
    this.drivePoseScratch.firedWeapon = firedWeapon;
    return this.drivePoseScratch;
  }

  /**
   * Zero-allocation 8-legged alternating tetrapod IK solver for Spidertron.
   */
  private stepSpidertronLegIk(v: CapytorioVehicle, dt: number): void {
    const strideLead = Math.min(2.2, v.speedMps * 0.16);
    const fwdX = Math.sin(v.yaw) * strideLead;
    const fwdZ = -Math.cos(v.yaw) * strideLead;

    // Count how many legs are currently mid-air in each alternating tetrapod group
    let group0Air = 0;
    let group1Air = 0;
    for (let li = 0; li < 8; li++) {
      if (v.legStepPhase[li] < 1) {
        if ((li & 1) === 0) group0Air++;
        else group1Air++;
      }
    }

    for (let li = 0; li < 8; li++) {
      const ang = v.yaw + SPIDER_LEG_ANGLES[li];
      const idealX = v.worldX + Math.sin(ang) * SPIDER_LEG_REACH_M + fwdX;
      const idealZ = v.worldZ - Math.cos(ang) * SPIDER_LEG_REACH_M + fwdZ;

      const phase = v.legStepPhase[li];
      if (phase >= 1) {
        const curX = v.legFootWorld[li * 3];
        const curZ = v.legFootWorld[li * 3 + 2];
        const dist = Math.hypot(idealX - curX, idealZ - curZ);
        const oppositeGroupAir = (li & 1) === 0 ? group1Air : group0Air;
        if (dist >= SPIDER_LEG_STEP_TRIGGER_M && oppositeGroupAir <= 1) {
          v.legStartX[li] = curX;
          v.legStartZ[li] = curZ;
          v.legTargetX[li] = idealX;
          v.legTargetZ[li] = idealZ;
          v.legStepPhase[li] = 0;
          if ((li & 1) === 0) group0Air++;
          else group1Air++;
        } else {
          v.legFootWorld[li * 3 + 1] = 0;
        }
      } else {
        const nextPhase = Math.min(1, phase + dt * 5.2);
        v.legStepPhase[li] = nextPhase;
        const smooth = nextPhase * nextPhase * (3 - 2 * nextPhase);
        v.legFootWorld[li * 3] =
          v.legStartX[li] + (v.legTargetX[li] - v.legStartX[li]) * smooth;
        v.legFootWorld[li * 3 + 1] = Math.sin(nextPhase * Math.PI) * 1.15;
        v.legFootWorld[li * 3 + 2] =
          v.legStartZ[li] + (v.legTargetZ[li] - v.legStartZ[li]) * smooth;
      }
    }
  }

  /**
   * Steps all automated trains, signal reservations, station cargo/fluid docking,
   * and autonomous Spidertron remote waypoints.
   */
  public step(dt: number, callbacks?: RailStepCallbacks): void {
    const clampedDt = Math.min(0.1, Math.max(0, dt));
    if (clampedDt <= 0) return;

    this.evaluateSignals();

    // 1. Step automated trains
    for (let ti = 0; ti < this.trains.length; ti++) {
      const train = this.trains[ti];
      if (train.cars.length === 0) continue;

      if (train.mode === 'manual') {
        if (train.reservedBlockIds.length > 0) train.reservedBlockIds.length = 0;
        if (!train.mountedByPlayer && Math.abs(train.speedMps) > 0.01) {
          const decel = 20 * clampedDt;
          if (Math.abs(train.speedMps) <= decel) {
            train.speedMps = 0;
            train.state = 'stopped_manual';
          } else {
            train.speedMps -= Math.sign(train.speedMps) * decel;
            this.advanceTrainAlongRails(train, clampedDt);
          }
        }
        continue;
      }

      if (train.schedule.length === 0) {
        train.speedMps = 0;
        train.state = 'no_path';
        continue;
      }
      if (train.scheduleIndex >= train.schedule.length) {
        train.scheduleIndex = 0;
      }

      // Check docked station waiting & cargo/fluid loading
      if (train.state === 'wait_station') {
        const stop = train.dockedStopId !== null ? this.stops.get(train.dockedStopId) ?? null : null;
        const rec = train.schedule[train.scheduleIndex];
        train.waitTimerSec += clampedDt;
        let transferred = false;

        if (stop) {
          for (let ci = 0; ci < train.cars.length; ci++) {
            const car = train.cars[ci];
            if (car.kind === 'fluid_wagon' && callbacks?.transferFluidAtStation?.(stop, car, clampedDt)) {
              transferred = true;
            } else if (car.kind === 'cargo_wagon' && callbacks?.transferCargoAtStation?.(stop, car, clampedDt)) {
              transferred = true;
            }
          }
        }
        if (transferred) train.inactivityTimerSec = 0;
        else train.inactivityTimerSec += clampedDt;

        if (this.checkTrainWaitConditions(train, rec, stop, callbacks)) {
          if (stop && stop.stoppedTrainId === train.id) stop.stoppedTrainId = null;
          train.dockedStopId = null;
          train.waitTimerSec = 0;
          train.inactivityTimerSec = 0;

          // Remove temporary interrupt stop once completed
          if (rec.temporary) {
            train.schedule.splice(train.scheduleIndex, 1);
            if (train.scheduleIndex >= train.schedule.length) train.scheduleIndex = 0;
          } else {
            train.scheduleIndex = (train.scheduleIndex + 1) % train.schedule.length;
          }

          // Evaluate interrupts before dispatching to next scheduled stop
          this.evaluateTrainInterrupts(train, stop, callbacks);
          train.pathKeys = [];
          train.pathCursor = 0;
          train.state = 'moving';
        }
        continue;
      }

      // Acquire path to scheduled destination stop if needed
      if (train.pathKeys.length <= 1 || train.pathCursor >= train.pathKeys.length - 1) {
        const rec = train.schedule[train.scheduleIndex];
        const targetStop = this.findAvailableStopByName(rec.station, train.id);
        if (!targetStop || !targetStop.railKey) {
          this.evaluateTrainInterrupts(train, null, callbacks);
          train.speedMps = 0;
          train.state = 'no_path';
          continue;
        }
        const head = train.cars[0];
        const startKey = this.findNearestRailKey(
          Math.round(head.worldX / CAPYTORIO_TILE_SIZE),
          Math.round(head.worldZ / CAPYTORIO_TILE_SIZE),
          head.layer,
          2
        );
        if (!startKey) {
          train.speedMps = 0;
          train.state = 'no_path';
          continue;
        }
        const path = this.findPathBetweenRailKeys(startKey, targetStop.railKey);
        if (!path) {
          train.speedMps = 0;
          train.state = 'no_path';
          continue;
        }
        train.pathKeys = path;
        train.pathCursor = 0;
        if (path.length === 1) {
          // Already at station!
          train.speedMps = 0;
          train.state = 'wait_station';
          train.dockedStopId = targetStop.id;
          targetStop.stoppedTrainId = train.id;
          train.waitTimerSec = 0;
          train.inactivityTimerSec = 0;
          train.reservedBlockIds.length = 0;
          continue;
        }
      }

      // Check deadlock-safe signal reservation across all upcoming tiles reachable in this tick
      // so high-speed trains (up to 72 m/s) can never skip past a red or chain signal in one tick
      const lookaheadSteps = Math.max(
        1,
        Math.ceil(((Math.abs(train.speedMps) + 18) * clampedDt) / CAPYTORIO_TILE_SIZE) + 1
      );
      const startTileIdx = Math.floor(train.pathCursor);
      const maxCheckIdx = Math.min(train.pathKeys.length - 1, startTileIdx + lookaheadSteps);
      let blockedSignalIdx = -1;
      for (let checkIdx = startTileIdx + 1; checkIdx <= maxCheckIdx; checkIdx++) {
        const ok = this.tryReservePathIntoScratch(train, checkIdx);
        if (!ok) {
          blockedSignalIdx = checkIdx;
          break;
        }
        const toReserve = this.stepReserveScratch.blocksToReserve;
        for (let bi = 0; bi < toReserve.length; bi++) {
          const bid = toReserve[bi];
          if (!train.reservedBlockIds.includes(bid)) {
            train.reservedBlockIds.push(bid);
          }
        }
      }
      if (blockedSignalIdx === startTileIdx + 1) {
        train.speedMps = Math.max(0, train.speedMps - 30 * clampedDt);
        train.state = 'wait_signal';
        continue;
      }

      // Burn locomotive fuel & accelerate along path
      const fuel = this.consumeTrainFuel(train, clampedDt, true);
      if (!fuel.hasFuel) {
        train.speedMps = Math.max(0, train.speedMps - 18 * clampedDt);
        train.state = 'no_fuel';
        if (train.speedMps <= 0.01) train.reservedBlockIds.length = 0;
        continue;
      }

      const targetSpeed = Math.min(72 * fuel.topSpeedMult, 36 + fuel.powerMw * 25);
      const accel = (12 + fuel.powerMw * 8) * fuel.accelMult;
      train.speedMps = Math.min(targetSpeed, train.speedMps + accel * clampedDt);
      train.state = 'moving';

      const maxSafeCursor = blockedSignalIdx > 0 ? blockedSignalIdx - 0.02 : undefined;
      const arrived = this.advanceTrainAlongRails(train, clampedDt, maxSafeCursor);
      if (blockedSignalIdx > 0 && train.pathCursor >= blockedSignalIdx - 0.05) {
        train.speedMps = 0;
        train.state = 'wait_signal';
      }
      if (arrived) {
        const rec = train.schedule[train.scheduleIndex];
        const stop = this.findAvailableStopByName(rec.station, train.id);
        train.speedMps = 0;
        train.state = 'wait_station';
        train.waitTimerSec = 0;
        train.inactivityTimerSec = 0;
        train.reservedBlockIds.length = 0;
        if (stop) {
          train.dockedStopId = stop.id;
          stop.stoppedTrainId = train.id;
        }
      }
    }

    // 2. Step autonomous Spidertron remote waypoints & unmounted vehicle coasting
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      if (v.mountedByPlayer) continue;
      if (v.kind === 'spidertron' && v.remoteTarget) {
        const dx = v.remoteTarget.wx - v.worldX;
        const dz = v.remoteTarget.wz - v.worldZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.8) {
          v.remoteTarget = null;
          v.speedMps = 0;
          this.stepSpidertronLegIk(v, clampedDt);
        } else {
          const nx = dx / dist;
          const nz = dz / dist;
          this.stepVehicleMotion(v, clampedDt, nx, -nz, false, callbacks);
        }
      } else if (Math.abs(v.speedMps) > 0.05) {
        this.stepVehicleMotion(v, clampedDt, 0, 0, false, callbacks);
      } else if (v.kind === 'spidertron') {
        this.stepSpidertronLegIk(v, clampedDt);
      }
    }
  }

  private advanceTrainAlongRails(
    train: CapytorioTrain,
    dt: number,
    maxSafeCursor?: number
  ): boolean {
    if (train.pathKeys.length === 0) return false;
    // In manual mode with single-node path, dynamically extend forward along connected rails
    if (train.mode === 'manual' && Math.abs(train.speedMps) > 0.05) {
      const curIdx = Math.max(0, Math.min(train.pathKeys.length - 1, Math.round(train.pathCursor)));
      if (train.speedMps > 0 && curIdx >= train.pathKeys.length - 1) {
        const neighbors = this.getConnectedNeighborKeys(train.pathKeys[curIdx]);
        const prevKey = curIdx > 0 ? train.pathKeys[curIdx - 1] : null;
        const next = neighbors.find((k) => k !== prevKey) ?? neighbors[0];
        if (next) train.pathKeys.push(next);
      }
    }

    const tileDelta = (train.speedMps * dt) / CAPYTORIO_TILE_SIZE;
    train.pathCursor += tileDelta;
    if (maxSafeCursor !== undefined && train.pathCursor > maxSafeCursor) {
      train.pathCursor = maxSafeCursor;
    }
    let arrived = false;
    if (train.pathCursor >= train.pathKeys.length - 1) {
      train.pathCursor = Math.max(0, train.pathKeys.length - 1);
      arrived = true;
    } else if (train.pathCursor < 0) {
      train.pathCursor = 0;
    }

    // Release reserved blocks only after the TAIL car of the consist has cleared them
    const spacingTiles = TRAIN_CAR_SPACING_M / CAPYTORIO_TILE_SIZE;
    if (train.reservedBlockIds.length > 0) {
      const tailCursor = Math.max(0, train.pathCursor - (train.cars.length - 1) * spacingTiles);
      const tailNode = this.rails.get(train.pathKeys[Math.floor(tailCursor)]);
      if (tailNode) {
        const keepIdx = train.reservedBlockIds.indexOf(tailNode.blockId);
        if (keepIdx > 0) {
          train.reservedBlockIds.splice(0, keepIdx);
        }
      }
    }

    // Position articulated multi-car consist along the rail polyline (extrapolating behind pathKeys[0]
    // so trailing wagons never collapse onto the head car when departing a station)
    const firstNode = this.rails.get(train.pathKeys[0]);
    const secondNode = train.pathKeys.length > 1 ? this.rails.get(train.pathKeys[1]) : undefined;
    let initDirX = firstNode ? RAIL_DIR16_DX[firstNode.dir16] : 0;
    let initDirZ = firstNode ? RAIL_DIR16_DZ[firstNode.dir16] : -1;
    if (firstNode && secondNode) {
      const ddx = secondNode.gx - firstNode.gx;
      const ddz = secondNode.gz - firstNode.gz;
      const dLen = Math.hypot(ddx, ddz);
      if (dLen > 1e-4) {
        initDirX = ddx / dLen;
        initDirZ = ddz / dLen;
      }
    }

    for (let ci = 0; ci < train.cars.length; ci++) {
      const car = train.cars[ci];
      const rawCarCursor = train.pathCursor - ci * spacingTiles;
      if (rawCarCursor < 0 && firstNode) {
        const backM = -rawCarCursor * CAPYTORIO_TILE_SIZE;
        car.worldX = firstNode.gx * CAPYTORIO_TILE_SIZE - initDirX * backM;
        car.worldZ = firstNode.gz * CAPYTORIO_TILE_SIZE - initDirZ * backM;
        car.worldY = firstNode.isRamp
          ? firstNode.rampElevation01 * ELEVATED_RAIL_HEIGHT_M
          : firstNode.layer === 'elevated'
            ? ELEVATED_RAIL_HEIGHT_M
            : 0;
        car.yaw = -Math.atan2(initDirX, -initDirZ);
        car.pitch = 0;
        car.layer = firstNode.layer;
        continue;
      }
      const carCursor = Math.max(0, rawCarCursor);
      const i0 = Math.min(train.pathKeys.length - 1, Math.floor(carCursor));
      const i1 = Math.min(train.pathKeys.length - 1, i0 + 1);
      const frac = carCursor - i0;
      const n0 = this.rails.get(train.pathKeys[i0]);
      const n1 = this.rails.get(train.pathKeys[i1]);
      if (!n0) continue;
      const x0 = n0.gx * CAPYTORIO_TILE_SIZE;
      const z0 = n0.gz * CAPYTORIO_TILE_SIZE;
      const y0 = n0.isRamp
        ? n0.rampElevation01 * ELEVATED_RAIL_HEIGHT_M
        : n0.layer === 'elevated'
          ? ELEVATED_RAIL_HEIGHT_M
          : 0;
      if (n1 && i1 !== i0) {
        const x1 = n1.gx * CAPYTORIO_TILE_SIZE;
        const z1 = n1.gz * CAPYTORIO_TILE_SIZE;
        const y1 = n1.isRamp
          ? n1.rampElevation01 * ELEVATED_RAIL_HEIGHT_M
          : n1.layer === 'elevated'
            ? ELEVATED_RAIL_HEIGHT_M
            : 0;
        car.worldX = x0 + (x1 - x0) * frac;
        car.worldY = y0 + (y1 - y0) * frac;
        car.worldZ = z0 + (z1 - z0) * frac;
        const dx = x1 - x0;
        const dz = z1 - z0;
        if (dx * dx + dz * dz > 1e-4) {
          car.yaw = -Math.atan2(dx, -dz);
          car.pitch = Math.atan2(y1 - y0, Math.hypot(dx, dz));
        }
        car.layer = frac >= 0.5 ? n1.layer : n0.layer;
      } else {
        car.worldX = x0;
        car.worldY = y0;
        car.worldZ = z0;
        car.yaw = RAIL_DIR16_YAW[n0.dir16];
        car.pitch = 0;
        car.layer = n0.layer;
      }
    }

    return arrived;
  }

  // =========================================================================
  // V6 SERIALIZATION & HYDRATION
  // =========================================================================

  public serialize(): SerializedCapytorioRailNetwork | undefined {
    if (
      this.rails.size === 0 &&
      this.supports.size === 0 &&
      this.ramps.size === 0 &&
      this.signals.size === 0 &&
      this.stops.size === 0 &&
      this.trains.length === 0 &&
      this.vehicles.length === 0 &&
      this.trainGroups.size === 0 &&
      this.ghostRails.size === 0 &&
      this.ghostSupports.size === 0 &&
      this.ghostRamps.size === 0
    ) {
      return undefined;
    }

    return {
      railPlannerLayer: this.railPlannerLayer,
      rails: Array.from(this.rails.values()).map((r) => ({
        gx: r.gx,
        gz: r.gz,
        dir16: r.dir16,
        layer: r.layer,
        isRamp: r.isRamp ? true : undefined,
        rampElevation01: r.isRamp ? +r.rampElevation01.toFixed(3) : undefined,
        rampSlopeSign: r.isRamp && r.rampSlopeSign ? r.rampSlopeSign : undefined,
        machineId: r.machineId,
      })),
      supports:
        this.supports.size > 0
          ? Array.from(this.supports.values()).map((s) => ({
              gx: s.gx,
              gz: s.gz,
              machineId: s.machineId,
            }))
          : undefined,
      ramps:
        this.ramps.size > 0
          ? Array.from(this.ramps.values()).map((r) => ({
              gx: r.gx,
              gz: r.gz,
              dir: r.dir,
              machineId: r.machineId,
            }))
          : undefined,
      signals:
        this.signals.size > 0
          ? Array.from(this.signals.values()).map((s) => ({
              gx: s.gx,
              gz: s.gz,
              dir16: s.dir16,
              layer: s.layer,
              isChain: s.isChain,
              machineId: s.machineId,
            }))
          : undefined,
      stops:
        this.stops.size > 0
          ? Array.from(this.stops.values()).map((s) => ({
              name: s.name,
              gx: s.gx,
              gz: s.gz,
              dir16: s.dir16,
              layer: s.layer,
              trainLimit: s.trainLimit,
              machineId: s.machineId,
            }))
          : undefined,
      trainGroups:
        this.trainGroups.size > 0 ? Array.from(this.trainGroups.values()) : undefined,
      trains:
        this.trains.length > 0
          ? this.trains.map((t) => ({
              name: t.name,
              mode: t.mode,
              groupName: t.groupName,
              scheduleIndex: t.scheduleIndex,
              schedule: t.schedule,
              interrupts: t.interrupts,
              cars: t.cars.map((c) => ({
                kind: c.kind,
                quality: c.quality !== 'normal' ? c.quality : undefined,
                worldX: +c.worldX.toFixed(2),
                worldY: +c.worldY.toFixed(2),
                worldZ: +c.worldZ.toFixed(2),
                yaw: +c.yaw.toFixed(3),
                layer: c.layer,
                fuelItem: c.fuelItem,
                fuelMj: +c.fuelMj.toFixed(2),
                fuelInventory: Object.keys(c.fuelInventory).length > 0 ? { ...c.fuelInventory } : undefined,
                cargo: Object.keys(c.cargo).length > 0 ? { ...c.cargo } : undefined,
                fluidId: c.fluidId,
                fluidAmount: c.fluidAmount > 0 ? +c.fluidAmount.toFixed(1) : undefined,
                fluidTemperature: c.fluidAmount > 0 ? +c.fluidTemperature.toFixed(1) : undefined,
                machineId: c.machineId,
              })),
            }))
          : undefined,
      vehicles:
        this.vehicles.length > 0
          ? this.vehicles.map((v) => ({
              kind: v.kind,
              worldX: +v.worldX.toFixed(2),
              worldY: +v.worldY.toFixed(2),
              worldZ: +v.worldZ.toFixed(2),
              yaw: +v.yaw.toFixed(3),
              turretYaw: +v.turretYaw.toFixed(3),
              fuelItem: v.fuelItem,
              fuelMj: +v.fuelMj.toFixed(2),
              fuelInventory: Object.keys(v.fuelInventory).length > 0 ? { ...v.fuelInventory } : undefined,
              trunk: Object.keys(v.trunk).length > 0 ? { ...v.trunk } : undefined,
              ammoItem: v.ammoItem,
              ammoCount: v.ammoCount > 0 ? v.ammoCount : undefined,
              equipmentGrid: v.equipmentGrid
                ? {
                    armorId: v.equipmentGrid.armorId,
                    modules: v.equipmentGrid.modules.map((m) => ({ ...m })),
                    storedEnergyMj: +Math.max(0, v.equipmentGrid.storedEnergyMj).toFixed(2),
                  }
                : undefined,
              remoteTarget: v.remoteTarget ? { ...v.remoteTarget } : null,
              machineId: v.machineId,
            }))
          : undefined,
      ghostRails:
        this.ghostRails.size > 0
          ? Array.from(this.ghostRails.values()).map((g) => ({
              gx: g.gx,
              gz: g.gz,
              dir16: g.dir16,
              layer: g.layer,
              isRamp: g.isRamp,
              rampElevation01: +g.rampElevation01.toFixed(3),
              rampSlopeSign: g.rampSlopeSign,
            }))
          : undefined,
      ghostSupports:
        this.ghostSupports.size > 0
          ? Array.from(this.ghostSupports.values()).map((s) => ({ gx: s.gx, gz: s.gz }))
          : undefined,
      ghostRamps:
        this.ghostRamps.size > 0
          ? Array.from(this.ghostRamps.values()).map((r) => ({ gx: r.gx, gz: r.gz, dir: r.dir }))
          : undefined,
    };
  }

  public hydrate(raw: SerializedCapytorioRailNetwork | undefined | null): void {
    this.clear();
    if (!raw || typeof raw !== 'object') return;
    if (raw.railPlannerLayer === 'elevated' || raw.railPlannerLayer === 'ground') {
      this.railPlannerLayer = raw.railPlannerLayer;
    }
    if (Array.isArray(raw.rails)) {
      for (let i = 0; i < raw.rails.length; i++) {
        const r = raw.rails[i];
        if (!r || !Number.isFinite(r.gx) || !Number.isFinite(r.gz)) continue;
        this.addRailNode(
          Math.round(r.gx),
          Math.round(r.gz),
          normalizeRailDir16(r.dir16 ?? 0),
          r.layer === 'elevated' ? 'elevated' : 'ground',
          Boolean(r.isRamp),
          typeof r.rampElevation01 === 'number' ? r.rampElevation01 : r.layer === 'elevated' ? 1 : 0,
          r.machineId,
          r.rampSlopeSign === -1 || r.rampSlopeSign === 1 ? r.rampSlopeSign : undefined
        );
      }
    }
    if (Array.isArray(raw.supports)) {
      for (let i = 0; i < raw.supports.length; i++) {
        const s = raw.supports[i];
        if (s && Number.isFinite(s.gx) && Number.isFinite(s.gz)) {
          this.addRailSupport(Math.round(s.gx), Math.round(s.gz), s.machineId);
        }
      }
    }
    if (Array.isArray(raw.ramps)) {
      for (let i = 0; i < raw.ramps.length; i++) {
        const r = raw.ramps[i];
        if (r && Number.isFinite(r.gx) && Number.isFinite(r.gz)) {
          this.ramps.set(`${Math.round(r.gx)},${Math.round(r.gz)}`, {
            id: this.nextRampId++,
            gx: Math.round(r.gx),
            gz: Math.round(r.gz),
            dir: ((Math.round(r.dir ?? 0) % 4 + 4) % 4) as CapytorioDirection,
            machineId: r.machineId,
          });
        }
      }
    }
    if (Array.isArray(raw.signals)) {
      for (let i = 0; i < raw.signals.length; i++) {
        const s = raw.signals[i];
        if (s && Number.isFinite(s.gx) && Number.isFinite(s.gz)) {
          this.addRailSignal(
            Math.round(s.gx),
            Math.round(s.gz),
            normalizeRailDir16(s.dir16 ?? 0),
            Boolean(s.isChain),
            s.layer === 'elevated' ? 'elevated' : 'ground',
            s.machineId
          );
        }
      }
    }
    if (Array.isArray(raw.stops)) {
      for (let i = 0; i < raw.stops.length; i++) {
        const s = raw.stops[i];
        if (s && Number.isFinite(s.gx) && Number.isFinite(s.gz)) {
          const stop = this.addTrainStop(
            Math.round(s.gx),
            Math.round(s.gz),
            normalizeRailDir16(s.dir16 ?? 0),
            s.name,
            s.layer === 'elevated' ? 'elevated' : 'ground',
            s.machineId
          );
          stop.trainLimit = Math.max(0, Math.round(s.trainLimit ?? 0));
        }
      }
    }
    if (Array.isArray(raw.trainGroups)) {
      for (let i = 0; i < raw.trainGroups.length; i++) {
        const g = raw.trainGroups[i];
        if (g && typeof g.name === 'string' && g.name.trim()) {
          this.upsertTrainGroup(g);
        }
      }
    }
    if (Array.isArray(raw.trains)) {
      for (let i = 0; i < raw.trains.length; i++) {
        const t = raw.trains[i];
        if (!t || !Array.isArray(t.cars) || t.cars.length === 0) continue;
        const id = this.nextTrainId++;
        const cars: CapytorioTrainCar[] = t.cars.map((c) => {
          const fuelSpec = c.fuelItem ? CHEMICAL_FUEL_SPECS[c.fuelItem] : undefined;
          return {
            id: this.nextCarId++,
            kind: c.kind === 'cargo_wagon' || c.kind === 'fluid_wagon' ? c.kind : 'locomotive',
            quality: c.quality ?? 'normal',
            worldX: Number.isFinite(c.worldX) ? c.worldX : 0,
            worldY: Number.isFinite(c.worldY) ? c.worldY : 0,
            worldZ: Number.isFinite(c.worldZ) ? c.worldZ : 0,
            yaw: Number.isFinite(c.yaw) ? c.yaw : 0,
            pitch: 0,
            layer: c.layer === 'elevated' ? 'elevated' : 'ground',
            fuelItem: c.fuelItem ?? null,
            fuelMj: typeof c.fuelMj === 'number' && Number.isFinite(c.fuelMj) ? c.fuelMj : 0,
            fuelAccelMult: fuelSpec ? fuelSpec.accelMult : 1.0,
            fuelInventory: c.fuelInventory ? { ...c.fuelInventory } : {},
            cargo: c.cargo ? { ...c.cargo } : {},
            fluidId: c.fluidId ?? null,
            fluidAmount: typeof c.fluidAmount === 'number' ? Math.max(0, Math.min(FLUID_WAGON_CAPACITY, c.fluidAmount)) : 0,
            fluidTemperature: typeof c.fluidTemperature === 'number' ? c.fluidTemperature : 15,
            machineId: c.machineId,
          };
        });
        const head = cars[0];
        const startKey = this.findNearestRailKey(
          Math.round(head.worldX / CAPYTORIO_TILE_SIZE),
          Math.round(head.worldZ / CAPYTORIO_TILE_SIZE),
          head.layer,
          2
        );
        this.trains.push({
          id,
          name: typeof t.name === 'string' && t.name.trim() ? t.name : `Train #${id}`,
          mode: t.mode === 'automatic' ? 'automatic' : 'manual',
          groupName: typeof t.groupName === 'string' ? t.groupName : '',
          cars,
          pathKeys: startKey ? [startKey] : [],
          pathCursor: 0,
          speedMps: 0,
          maxSpeedMps: 60,
          scheduleIndex: Math.max(0, Math.round(t.scheduleIndex ?? 0)),
          schedule: Array.isArray(t.schedule)
            ? t.schedule.map((s) => ({
                station: s.station,
                temporary: s.temporary,
                waitConditions: Array.isArray(s.waitConditions)
                  ? s.waitConditions.map((w) => ({ ...w }))
                  : [],
              }))
            : [],
          interrupts: Array.isArray(t.interrupts)
            ? t.interrupts.map((ir) => ({
                ...ir,
                waitConditions: Array.isArray(ir.waitConditions)
                  ? ir.waitConditions.map((w) => ({ ...w }))
                  : [],
              }))
            : [],
          state: t.mode === 'automatic' ? 'moving' : 'stopped_manual',
          waitTimerSec: 0,
          inactivityTimerSec: 0,
          dockedStopId: null,
          reservedBlockIds: [],
          mountedByPlayer: false,
        });
      }
    }
    if (Array.isArray(raw.vehicles)) {
      for (let i = 0; i < raw.vehicles.length; i++) {
        const rv = raw.vehicles[i];
        if (!rv || !Number.isFinite(rv.worldX) || !Number.isFinite(rv.worldZ)) continue;
        const kind: DrivableVehicleKind =
          rv.kind === 'tank' || rv.kind === 'spidertron' ? rv.kind : 'car';
        const v = this.spawnVehicle(kind, rv.worldX, rv.worldZ, rv.yaw ?? 0, rv.machineId);
        v.turretYaw = rv.turretYaw ?? v.yaw;
        v.fuelItem = rv.fuelItem ?? v.fuelItem;
        if (typeof rv.fuelMj === 'number' && Number.isFinite(rv.fuelMj)) v.fuelMj = rv.fuelMj;
        if (rv.fuelInventory) v.fuelInventory = { ...rv.fuelInventory };
        if (rv.trunk) v.trunk = { ...rv.trunk };
        if (rv.ammoItem !== undefined) v.ammoItem = rv.ammoItem;
        if (typeof rv.ammoCount === 'number') v.ammoCount = Math.max(0, Math.round(rv.ammoCount));
        if (rv.equipmentGrid) {
          v.equipmentGrid = {
            armorId: rv.equipmentGrid.armorId,
            modules: rv.equipmentGrid.modules.map((m) => ({ ...m })),
            storedEnergyMj: Math.max(0, rv.equipmentGrid.storedEnergyMj ?? 0),
          };
        }
        v.remoteTarget = rv.remoteTarget ? { ...rv.remoteTarget } : null;
      }
    }
    if (Array.isArray(raw.ghostRails)) {
      for (let i = 0; i < raw.ghostRails.length; i++) {
        const g = raw.ghostRails[i];
        if (!g || !Number.isFinite(g.gx) || !Number.isFinite(g.gz)) continue;
        const layer: RailLayer = g.layer === 'elevated' ? 'elevated' : 'ground';
        const gx = Math.round(g.gx);
        const gz = Math.round(g.gz);
        const key = railNodeKey(gx, gz, layer);
        if (this.rails.has(key)) continue;
        this.ghostRails.set(key, {
          gx,
          gz,
          dir16: normalizeRailDir16(g.dir16 ?? 0),
          layer,
          isRamp: Boolean(g.isRamp),
          rampElevation01:
            typeof g.rampElevation01 === 'number' ? g.rampElevation01 : layer === 'elevated' ? 1 : 0,
          rampSlopeSign: g.rampSlopeSign === -1 || g.rampSlopeSign === 1 ? g.rampSlopeSign : 0,
        });
      }
    }
    if (Array.isArray(raw.ghostSupports)) {
      for (let i = 0; i < raw.ghostSupports.length; i++) {
        const s = raw.ghostSupports[i];
        if (!s || !Number.isFinite(s.gx) || !Number.isFinite(s.gz)) continue;
        const gx = Math.round(s.gx);
        const gz = Math.round(s.gz);
        const key = `${gx},${gz}`;
        if (!this.supports.has(key)) this.ghostSupports.set(key, { gx, gz });
      }
    }
    if (Array.isArray(raw.ghostRamps)) {
      for (let i = 0; i < raw.ghostRamps.length; i++) {
        const r = raw.ghostRamps[i];
        if (!r || !Number.isFinite(r.gx) || !Number.isFinite(r.gz)) continue;
        const gx = Math.round(r.gx);
        const gz = Math.round(r.gz);
        const key = `${gx},${gz}`;
        if (!this.ramps.has(key)) {
          this.ghostRamps.set(key, {
            gx,
            gz,
            dir: (((Math.round(r.dir ?? 0) % 4) + 4) % 4) as CapytorioDirection,
          });
        }
      }
    }
    this.rebuildBlocks();
    this.evaluateSignals();
    this.topologyRevision++;
    this.ghostRevision++;
  }
}
