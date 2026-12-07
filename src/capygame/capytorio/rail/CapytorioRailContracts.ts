/**
 * Pure type-only contracts for Capytorio Milestone 2 Railways, Smart Rail Planner,
 * Trains, Drivable Vehicles, and Pooled Rail/Vehicle 3D Renderer.
 *
 * INVARIANT: This module MUST contain ONLY `import type`, `export type`, and
 * `export interface` declarations so TypeScript emits ZERO runtime JavaScript
 * bytes and `feature-capytorio-sim` / `feature-capytorio-3d` stay 100% decoupled
 * from the lazy `feature-capytorio-rails` chunk.
 */

import type * as THREE from 'three';
import type { CapytorioFluidId, CapytorioItemId } from '../core/CapytorioData';
import type { CircuitComparator, EntityCircuitBehavior } from '../networks/CapytorioCircuitNetwork';

export type CapytorioRailSignalColor = 'green' | 'yellow' | 'red' | 'blue';

export type CapytorioTrainQuickPreset = 'load_unload' | 'refuel_interrupt';

export type CapytorioRailSegmentKind =
  | 'straight'
  | 'diagonal'
  | 'half_diagonal'
  | 'curved_a'
  | 'curved_b'
  | 'curve';

export interface CapytorioRailSegmentState {
  id: number;
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  kind: CapytorioRailSegmentKind;
  curveEndDir16?: number;
  blockId?: number;
}

export interface CapytorioRailRampState {
  id: number;
  gx: number;
  gz: number;
  dir16: number; // Cardinal heading 0, 4, 8, or 12 (ground -> elevated direction)
  blockId?: number;
}

export interface CapytorioRailSupportState {
  id: number;
  gx: number;
  gz: number;
  dir16?: number;
}

export interface CapytorioTrainStopState {
  id: number;
  gx: number;
  gz: number;
  dir16: number;
  name: string;
  colorHex?: number;
  trainLimit: number; // 0 = unlimited
  enabled?: boolean;
  circuitBehavior?: EntityCircuitBehavior;
}

export interface CapytorioRailSignalState {
  id: number;
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  isChain: boolean;
  color: CapytorioRailSignalColor;
  circuitClosed?: boolean;
  circuitBehavior?: EntityCircuitBehavior;
}

export type CapytorioTrainWaitConditionType =
  | 'full_cargo'
  | 'empty_cargo'
  | 'time_passed'
  | 'inactivity'
  | 'item_count'
  | 'fluid_count'
  | 'circuit_condition';

export interface CapytorioTrainWaitCondition {
  type: CapytorioTrainWaitConditionType;
  compareType?: 'AND' | 'OR';
  seconds?: number;
  itemId?: CapytorioItemId;
  fluidId?: CapytorioFluidId;
  signalId?: string;
  comparator?: CircuitComparator;
  count?: number;
}

export type CapytorioTrainInterruptTriggerType =
  | 'fuel_low'
  | 'destination_full_or_no_path'
  | 'circuit_condition'
  | 'any_item_wildcard'
  | 'any_fluid_wildcard';

export interface CapytorioTrainInterrupt {
  id: string;
  name: string;
  triggerType: CapytorioTrainInterruptTriggerType;
  threshold?: number;
  signalId?: string;
  comparator?: CircuitComparator;
  targetStationPattern: string; // Supports '[item]' / '[fluid]' wildcard substitution
  waitConditions: CapytorioTrainWaitCondition[];
  enabled?: boolean;
}

export interface CapytorioTrainScheduleStop {
  stationName: string;
  waitConditions: CapytorioTrainWaitCondition[];
  temporary?: boolean;
}

export interface CapytorioTrainSchedule {
  stops: CapytorioTrainScheduleStop[];
  interrupts: CapytorioTrainInterrupt[];
}

export type CapytorioRollingStockKind =
  | 'locomotive'
  | 'cargo_wagon'
  | 'fluid_wagon'
  | 'artillery_wagon';

export interface CapytorioRollingStockCarState {
  id: number;
  kind: CapytorioRollingStockKind;
  reversed?: boolean;
  // World/local kinematic pose updated each step
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  pitch?: number;
  elevated: boolean;
  // Locomotive fuel state (3 slots, 600 kW)
  fuelInventory?: Partial<Record<CapytorioItemId, number>>;
  activeFuelId?: CapytorioItemId | null;
  fuelEnergyRemainingMj?: number;
  // Cargo wagon state (40 slots, filters & red-bar slot limit)
  cargoInventory?: Partial<Record<CapytorioItemId, number>>;
  cargoSlotLimit?: number | null;
  cargoSlotFilters?: Array<CapytorioItemId | null>;
  // Fluid wagon state (50,000 capacity)
  fluidId?: CapytorioFluidId | null;
  fluidAmount?: number;
  fluidTemperatureC?: number;
}

export type CapytorioTrainMode = 'manual' | 'automatic';

export interface CapytorioTrainState {
  id: number;
  name: string;
  mode: CapytorioTrainMode;
  groupName: string | null;
  cars: CapytorioRollingStockCarState[];
  // Spline kinematics
  currentSegmentId: number;
  segmentT: number;
  travelDir: 1 | -1;
  speedMps: number;
  manualThrottle?: number; // -1..1
  manualSteerBias?: -1 | 0 | 1; // -1 = Left (A), 0 = Straight, +1 = Right (D)
  // Schedule & pathing state
  schedule: CapytorioTrainSchedule;
  currentStopIndex: number;
  state: 'stopped' | 'moving' | 'wait_station' | 'wait_signal' | 'no_path';
  waitTimerSec: number;
  inactivityTimerSec: number;
  activeInterruptId?: string | null;
  resolvedWildcardStation?: string | null;
  parkedAtStopId?: number | null;
}

export type CapytorioVehicleKind = 'car' | 'tank' | 'spidertron';

export interface CapytorioVehicleEquipmentModuleState {
  id: string;
  moduleId: CapytorioItemId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CapytorioVehicleState {
  id: number;
  kind: CapytorioVehicleKind;
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  turretYaw: number;
  speedMps: number;
  // Fuel & ammo
  fuelInventory: Partial<Record<CapytorioItemId, number>>;
  activeFuelId: CapytorioItemId | null;
  fuelEnergyRemainingMj: number;
  ammoInventory: Partial<Record<CapytorioItemId, number>>;
  selectedWeaponIndex: number;
  fireCooldownSec: number;
  autoFireEnabled: boolean;
  // Trunk (80 slots)
  trunkInventory: Partial<Record<CapytorioItemId, number>>;
  // Equipment grid (Tank 6x8, Spidertron 10x6)
  equipmentGridWidth: number;
  equipmentGridHeight: number;
  equipmentModules: CapytorioVehicleEquipmentModuleState[];
  batteryEnergyMj: number;
  // Spidertron autopilot waypoint queue (world-local coordinates)
  waypoints: Array<{ lx: number; lz: number }>;
  // Optional zero-alloc leg IK buffer reference (runtime only, not serialized)
  ikFootWorldCoords?: Float32Array;
}

export interface CapytorioRailsSerializedData {
  railSchemaVersion?: number;
  segments: CapytorioRailSegmentState[];
  ramps: CapytorioRailRampState[];
  supports: CapytorioRailSupportState[];
  trainStops: CapytorioTrainStopState[];
  signals: CapytorioRailSignalState[];
  trains: CapytorioTrainState[];
  trainGroups: Record<string, CapytorioTrainSchedule>;
  ghostRails?: CapytorioRailPlannerPiece[];
  ghostRamps?: Array<{ gx: number; gz: number; dir16: number }>;
  ghostSupports?: Array<{ gx: number; gz: number }>;
  nextEntityId?: number;
}

export interface CapytorioVehiclesSerializedData {
  vehicles: CapytorioVehicleState[];
  embarkedVehicleId: number | null;
  nextVehicleId?: number;
}

export interface CapytorioRailPlannerPiece {
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  kind: CapytorioRailSegmentKind;
  curveEndDir16?: number;
  railCost?: number;
}

export interface CapytorioRailPlannerPreview {
  pieces: CapytorioRailPlannerPiece[];
  ramps: Array<{ gx: number; gz: number; dir16: number }>;
  supports: Array<{ gx: number; gz: number }>;
  missingItems: Partial<Record<CapytorioItemId, number>>;
  valid: boolean;
  reason?: string;
  startGx?: number;
  startGz?: number;
  endGx?: number;
  endGz?: number;
  startDir16?: number;
  endDir16?: number;
  endElevated?: boolean;
  requiredRails?: number;
  requiredRamps?: number;
  requiredSupports?: number;
  isGhostPlan?: boolean;
  affordable?: boolean;
  missingSummary?: string;
  locked?: boolean;
}

export interface CapytorioRailBuildArrow {
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  segmentId: number;
  port: 0 | 1;
}

export interface CapytorioRailSignalSnap {
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  yaw: number;
  segmentId: number;
  travelDir: 1 | -1;
}

export interface CapytorioRailHoverGhost {
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  kind?: CapytorioRailSegmentKind;
  curveEndDir16?: number;
  buildArrows?: readonly CapytorioRailBuildArrow[];
  hoveredArrowIndex?: number;
  activeAnchor?: {
    gx: number;
    gz: number;
    dir16: number;
    elevated: boolean;
  } | null;
  locked?: boolean;
}

export interface CapytorioRailPlannerContext {
  railNetwork: CapytorioRailNetworkHandle;
  elevatedRailUnlocked: boolean;
  freeBuildMode: boolean;
  isTileBlockedGround: (gx: number, gz: number) => boolean;
  isTileWater: (gx: number, gz: number) => boolean;
  getPocketItemCount?: (itemId: CapytorioItemId) => number;
  maxSteps?: number;
  autoInferStartHeading?: boolean;
}

export interface CapytorioRailStepContext {
  heroLx: number;
  heroLz: number;
  heroInVehicle: boolean;
  onTrainBoopHero?: (pushX: number, pushZ: number, trainId: number) => void;
  onTrainWhistle?: (lx: number, lz: number) => void;
  getCircuitSignalsForStop?: (stopId: number) => Readonly<Record<string, number>> | null;
  getCircuitSignalsForSignal?: (signalId: number) => Readonly<Record<string, number>> | null;
  freeBuildMode?: boolean;
}

export interface CapytorioVehicleStepContext {
  moveX: number;
  moveZ: number;
  fireHeld: boolean;
  isTileWater: (gx: number, gz: number) => boolean;
  isTileSolidBuilding: (gx: number, gz: number) => boolean;
  isTileCliff?: (gx: number, gz: number) => boolean;
  getGroundSpeedMultiplierAt?: (lx: number, lz: number) => number;
  hasTreeAt: (gx: number, gz: number) => boolean;
  harvestTreeAt: (gx: number, gz: number) => boolean;
  findNearestDogTarget?: (
    lx: number,
    lz: number,
    maxRangeMeters: number
  ) => { dogId: number; lx: number; lz: number; distMeters: number } | null;
  onWeaponFire?: (
    vehicleId: number,
    vehicleKind: CapytorioVehicleKind,
    targetDogId: number | null,
    targetLx: number,
    targetLz: number,
    rawDamage: number,
    damageType: 'physical' | 'fire' | 'explosion',
    splashRadiusMeters: number,
    ammoItemId?: CapytorioItemId | null
  ) => void;
  onVehicleHorn?: (lx: number, lz: number, kind: CapytorioVehicleKind) => void;
  onVehicleRoboportPulse?: (vehicleId: number, lx: number, lz: number, radiusTiles: number) => void;
  freeBuildMode?: boolean;
}

export interface CapytorioRailNetworkSnapshot {
  segmentCount: number;
  elevatedSegmentCount: number;
  rampCount: number;
  supportCount: number;
  trainStopCount: number;
  signalCount: number;
  trainCount: number;
  blockCount: number;
  ghostCount: number;
  topologyRevision: number;
}

export interface CapytorioVehicleSystemSnapshot {
  vehicleCount: number;
  embarkedVehicleId: number | null;
  embarkedVehicleKind: CapytorioVehicleKind | null;
  embarkedSpeedMps: number;
  embarkedFuelPct: number;
  embarkedAutoFire: boolean;
  embarkedWaypointCount: number;
}

export interface CapytorioParkedWagonMatch {
  train: CapytorioTrainState;
  car: CapytorioRollingStockCarState;
}

export interface CapytorioParkedLocomotiveMatch {
  trainId: number;
  carId: number;
}

export interface CapytorioCargoExtractResult {
  itemId: CapytorioItemId;
  count: number;
}

export interface CapytorioFluidTransferResult {
  fluidId: CapytorioFluidId | null;
  transferred: number;
  temperatureC: number;
}

export interface CapytorioTrainCouplingCandidate {
  targetTrainId: number;
  end: 'head' | 'tail';
  distanceMeters: number;
}

export interface CapytorioTrainJunctionPreview {
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  branchBias: -1 | 0 | 1;
  optionCount: number;
}

export interface CapytorioRailNetworkHandle {
  // Graph placement & removal
  placeRail(
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    kind?: CapytorioRailSegmentKind,
    curveEndDir16?: number
  ): CapytorioRailSegmentState | null;
  removeRail(
    gx: number,
    gz: number,
    elevated?: boolean,
    dir16?: number,
    curveEndDir16?: number
  ): boolean;
  placeRamp(gx: number, gz: number, dir16: number): CapytorioRailRampState | null;
  removeRamp(gx: number, gz: number): boolean;
  placeSupport(gx: number, gz: number): CapytorioRailSupportState | null;
  removeSupport(gx: number, gz: number): boolean;
  placeTrainStop(gx: number, gz: number, dir16: number, name?: string): CapytorioTrainStopState | null;
  removeTrainStop(gx: number, gz: number): boolean;
  placeSignal(
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    isChain: boolean
  ): CapytorioRailSignalState | null;
  removeSignal(gx: number, gz: number, elevated?: boolean): boolean;

  // Queries & topology
  isElevatedSpanSupported(gx: number, gz: number): boolean;
  getSignalState(signalId: number): CapytorioRailSignalColor;
  getBlockAt(gx: number, gz: number, elevated?: boolean): number | null;
  getSegmentAt(gx: number, gz: number, elevated?: boolean): CapytorioRailSegmentState | null;
  findSegmentNear(
    gx: number,
    gz: number,
    elevated: boolean,
    maxRadiusTiles?: number
  ): CapytorioRailSegmentState | null;
  hasEquivalentSegment(
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    curveEndDir16?: number
  ): boolean;
  getBuildArrowsNear(
    gx: number,
    gz: number,
    preferredElevated: boolean,
    maxRadiusTiles?: number
  ): CapytorioRailBuildArrow[];
  findNearestBuildArrowPort(
    gx: number,
    gz: number,
    preferredElevated: boolean,
    maxRadiusTiles?: number
  ): CapytorioRailBuildArrow | null;
  snapSignalPlacement(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean
  ): CapytorioRailSignalSnap | null;
  getRailItemCostForKind(kind: CapytorioRailSegmentKind): number;
  getTrainStopAt(gx: number, gz: number): CapytorioTrainStopState | null;
  getSignalAt(gx: number, gz: number, elevated?: boolean): CapytorioRailSignalState | null;
  getAllSegments(): readonly CapytorioRailSegmentState[];
  getAllRamps(): readonly CapytorioRailRampState[];
  getAllSupports(): readonly CapytorioRailSupportState[];
  getAllTrainStops(): readonly CapytorioTrainStopState[];
  getAllSignals(): readonly CapytorioRailSignalState[];
  getAllTrains(): readonly CapytorioTrainState[];
  getTrainGroups(): ReadonlyMap<string, CapytorioTrainSchedule>;

  // Rolling stock & train automation
  placeRollingStock(
    kind: CapytorioRollingStockKind,
    gx: number,
    gz: number,
    elevated?: boolean
  ): CapytorioTrainState | null;
  removeRollingStock(carId: number): boolean;
  findParkedCargoWagonAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedWagonMatch
  ): CapytorioParkedWagonMatch | null;
  findParkedFluidWagonAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedWagonMatch
  ): CapytorioParkedWagonMatch | null;
  findParkedLocomotiveAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedLocomotiveMatch
  ): CapytorioParkedLocomotiveMatch | null;
  canCargoWagonAcceptItem(trainId: number, carId: number, itemId: CapytorioItemId): boolean;
  insertIntoCargoWagon(trainId: number, carId: number, itemId: CapytorioItemId, count: number): number;
  extractFromCargoWagon(
    trainId: number,
    carId: number,
    preferredItemId?: CapytorioItemId | null,
    maxCount?: number,
    out?: CapytorioCargoExtractResult
  ): CapytorioCargoExtractResult | null;
  transferFluidWithWagon(
    trainId: number,
    carId: number,
    direction: 'load' | 'unload',
    fluidId: CapytorioFluidId | null,
    maxAmount: number,
    temperatureC?: number,
    dtSec?: number,
    out?: CapytorioFluidTransferResult
  ): CapytorioFluidTransferResult;
  canLocomotiveAcceptFuel(trainId: number, carId: number, itemId: CapytorioItemId): boolean;
  insertFuelIntoLocomotive(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId,
    count: number
  ): number;
  findTrainAt(lx: number, lz: number, radiusMeters?: number): CapytorioTrainState | null;
  getTrainById(trainId: number): CapytorioTrainState | null;
  setTrainStopConfig(
    stopId: number,
    patch: { name?: string; trainLimit?: number; enabled?: boolean; colorHex?: number }
  ): boolean;
  setCargoWagonSlotLimit(trainId: number, carId: number, limit: number | null): boolean;
  setCargoWagonSlotFilter(
    trainId: number,
    carId: number,
    slotIdx: number,
    itemId: CapytorioItemId | null
  ): boolean;
  setTrainManualThrottle(trainId: number, throttle: number): boolean;
  setTrainManualSteerBias(trainId: number, bias: -1 | 0 | 1): boolean;
  getUpcomingManualJunction(
    trainId: number,
    out?: CapytorioTrainJunctionPreview
  ): CapytorioTrainJunctionPreview | null;
  findManualCouplingCandidate(
    trainId: number,
    maxDistanceMeters?: number
  ): CapytorioTrainCouplingCandidate | null;
  coupleTrain(
    trainId: number,
    targetTrainId?: number
  ): { coupled: boolean; mergedTrainId: number; carCount: number; message: string };
  decoupleTrain(
    trainId: number,
    splitAfterCarIndex?: number
  ): { decoupled: boolean; frontTrainId: number; rearTrainId: number | null; message: string };
  canBoardTrain(
    trainId: number,
    heroLx: number,
    heroLz: number,
    maxRadiusMeters?: number
  ): boolean;
  findNearestBoardableTrain(
    heroLx: number,
    heroLz: number,
    maxRadiusMeters?: number
  ): CapytorioTrainState | null;
  setTrainMode(trainId: number, mode: CapytorioTrainMode): boolean;
  setTrainGroup(trainId: number, groupName: string | null): boolean;
  applyQuickPreset(trainId: number, preset: CapytorioTrainQuickPreset, stationA?: string, stationB?: string): boolean;
  updateGroupSchedule(groupName: string, schedule: CapytorioTrainSchedule): boolean;
  updateTrainSchedule(trainId: number, schedule: CapytorioTrainSchedule): boolean;
  addTrainInterrupt(trainId: number, interrupt: CapytorioTrainInterrupt): boolean;
  removeTrainInterrupt(trainId: number, interruptId: string): boolean;
  step(dt: number, ctx: CapytorioRailStepContext): void;
  findReadyArtilleryWagonInRange?(
    targetGx: number,
    targetGz: number,
    maxRangeTiles: number,
    freeBuild?: boolean,
    isCarReady?: (carId: number) => boolean,
    out?: { trainId: number; carId: number; gx: number; gz: number }
  ): { trainId: number; carId: number; gx: number; gz: number } | null;
  hasAnyStationaryArtilleryWagon?(
    freeBuild?: boolean,
    isCarReady?: (carId: number) => boolean
  ): boolean;
  consumeArtilleryWagonShell?(trainId: number, carId: number): boolean;

  // Circuit network integration
  getSignalCircuitOutputs(signalId: number): { green: number; yellow: number; red: number };
  setSignalCircuitClosed(signalId: number, closed: boolean): void;

  // Persistent blueprint rail ghosts (PR #69)
  readonly topologyRevision?: number;
  readonly ghostRevision: number;
  commitPlannerPreviewAsGhosts(preview: CapytorioRailPlannerPreview): number;
  removeGhostRailAt(gx: number, gz: number): boolean;
  hasGhostRailAt(gx: number, gz: number): boolean;
  clearAllRailGhosts(): number;
  getTotalGhostCount(): number;
  getAllGhostRails(): readonly CapytorioRailPlannerPiece[];
  getAllGhostRamps(): ReadonlyArray<{ gx: number; gz: number; dir16: number }>;
  getAllGhostSupports(): ReadonlyArray<{ gx: number; gz: number }>;
  materializeRailGhosts(budget: {
    freeBuild: boolean;
    rails: number;
    ramps: number;
    supports: number;
  }): { builtRails: number; builtRamps: number; builtSupports: number; consumedRailItems?: number };

  // Persistence & lifecycle
  serialize(): CapytorioRailsSerializedData;
  hydrate(data: CapytorioRailsSerializedData | null | undefined): void;
  reset(): void;
  getSnapshot(): CapytorioRailNetworkSnapshot;
}

export interface CapytorioRailPlannerHandle {
  planPath(
    start: { gx: number; gz: number; dir16: number; elevated: boolean },
    target: { gx: number; gz: number; dir16?: number; elevated?: boolean },
    ctx: CapytorioRailPlannerContext
  ): CapytorioRailPlannerPreview;
  snapSinglePiece(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean,
    network: CapytorioRailNetworkHandle
  ): CapytorioRailPlannerPiece;
  planSinglePiece(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean,
    ctx: CapytorioRailPlannerContext
  ): CapytorioRailPlannerPreview;
}

export interface CapytorioVehicleSystemHandle {
  placeVehicle(
    kind: CapytorioVehicleKind,
    lx: number,
    lz: number,
    yaw?: number
  ): CapytorioVehicleState | null;
  removeVehicle(id: number): boolean;
  getVehicleById(id: number): CapytorioVehicleState | null;
  getVehicleAt(lx: number, lz: number, radiusMeters?: number): CapytorioVehicleState | null;
  getAllVehicles(): readonly CapytorioVehicleState[];
  canBoard(vehicleId: number, heroLx: number, heroLz: number): boolean;
  embark(vehicleId: number, heroLx: number, heroLz: number): boolean;
  disembark(ctx: {
    isTileWater: (gx: number, gz: number) => boolean;
    isTileSolidBuilding: (gx: number, gz: number) => boolean;
  }): { lx: number; lz: number } | null;
  getEmbarkedVehicle(): CapytorioVehicleState | null;
  setAutoFire(vehicleId: number, enabled: boolean): boolean;
  setSelectedWeaponIndex(vehicleId: number, weaponIndex: number): boolean;
  cycleSelectedWeapon(vehicleId: number): number;
  insertFuel(vehicleId: number, itemId: CapytorioItemId, count: number): number;
  insertAmmo(vehicleId: number, itemId: CapytorioItemId, count: number): number;
  addEquipment(vehicleId: number, itemId: CapytorioItemId, gridX?: number, gridY?: number): boolean;
  removeEquipment(vehicleId: number, equipmentIndex: number): CapytorioItemId | null;
  getEquipmentStats(vehicleId: number): {
    speedBonusMult: number;
    roboportRadiusTiles: number;
    roboportCount: number;
    powerGenKw: number;
    batteryCapKj: number;
    shieldHp?: number;
    nightVisionActive?: boolean;
    personalLaserCount?: number;
    dischargeDefenseCount?: number;
  };
  isVehicleNightVisionActive(vehicleId: number): boolean;
  addSpidertronWaypoint(vehicleId: number, lx: number, lz: number): boolean;
  clearSpidertronWaypoints(vehicleId: number): boolean;
  step(dt: number, ctx: CapytorioVehicleStepContext): void;
  fireManual(ctx: CapytorioVehicleStepContext): boolean;
  serialize(): CapytorioVehiclesSerializedData;
  hydrate(data: CapytorioVehiclesSerializedData | null | undefined): void;
  reset(): void;
  getSnapshot(): CapytorioVehicleSystemSnapshot;
}

export interface CapytorioRailRendererHandle {
  readonly root: THREE.Group;
  sync(
    railNetwork: CapytorioRailNetworkHandle | null,
    vehicleSystem: CapytorioVehicleSystemHandle | null,
    plannerPreview: CapytorioRailPlannerPreview | null,
    camX: number,
    camZ: number,
    dt: number,
    timeSec: number,
    visible: boolean,
    altitudeRadius: number,
    showSignalBlocks: boolean,
    hoverGhost?: CapytorioRailHoverGhost | null,
    embarkedTrainId?: number | null,
    showRailsAtAltitude?: boolean
  ): void;
  dispose(): void;
}
