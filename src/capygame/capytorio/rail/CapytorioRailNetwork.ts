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
  CapytorioTrainJunctionPreview,
  CapytorioTrainMode,
  CapytorioTrainQuickPreset,
  CapytorioTrainSchedule,
  CapytorioTrainScheduleStop,
  CapytorioTrainState,
  CapytorioTrainStopCircuitEmission,
  CapytorioTrainStopState,
  CapytorioTrainWaitCondition,
} from './CapytorioRailContracts';
import {
  CAPYTORIO_RAIL_SCHEMA_VERSION,
  classifyRailPieceKind,
  isCardinalDir16 as geomIsCardinalDir16,
  distanceSqPointToRailPieceTiles,
  doRailPiecesCross2D,
  doRailRampAndGroundSegmentCross2D,
  evaluateRailPiecePose,
  getCanonicalRailSegmentKey,
  getRailPieceItemCost,
  getRailPieceSignalSlots,
  getRailPieceTemplate,
  isPointOnRightSideOfRail,
  isTileInsideRampFootprint,
} from './CapytorioRailGeometry';
import {
  CAPYTORIO_CARGO_WAGON_SLOTS,
  CAPYTORIO_CAR_LENGTH_METERS,
  CAPYTORIO_CAR_SPACING_METERS,
  CAPYTORIO_ELEVATED_RAIL_Y,
  CAPYTORIO_FLUID_WAGON_CAPACITY,
  CAPYTORIO_GROUND_RAIL_Y,
  CAPYTORIO_LOCOMOTIVE_POWER_MW,
  CAPYTORIO_PUMP_WAGON_RATE_PER_SEC,
  CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
  CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES,
  CAPYTORIO_TRAIN_BASE_TOP_SPEED_MPS,
  CAPYTORIO_TRAIN_BOOP_COOLDOWN_SEC,
  CAPYTORIO_TRAIN_BOOP_RADIUS_METERS,
  CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY,
  EMPTY_CARGO_INVENTORY,
  EMPTY_SLOT_FILTERS,
  MAX_SAFE_RAIL_ENTITY_ID,
  SCRATCH_POSE,
  SCRATCH_POSE_2D,
  SCRATCH_POSE_ALT,
  SCRATCH_SIGNAL_SLOTS,
  clampRailWorldCoord,
  clampStopPriority,
  clampTrainSpeedMps,
  classifyRailKind,
  cloneCircuitBehavior,
  dir16ToYaw,
  edgeStateKey,
  evaluateComparator,
  evaluateRampElevationY,
  findCarByIdAndKind,
  getDir16GridStep,
  getDir16Vector,
  getFuelBonus,
  getQualityCargoWagonSlots,
  getQualityFluidWagonCapacity,
  getRailQualityArtilleryRangeMultiplier,
  getRailQualityCargoSlotsMultiplier,
  getRailQualityLocomotivePowerMultiplier,
  getRailQualityMaxSpeedMultiplier,
  getRailQualityStatMultiplier,
  getRampElevatedTopGrid,
  isCardinalDir16,
  isReservedObjectKey,
  isSafeRailGridCoord,
  isValidComparator,
  normalizeDir16,
  normalizeRailQuality,
  normalizeSignedAngleRad,
  oppositeDir16,
  sanitizeItemInventory,
  shortestDir16Diff,
  snapRailGridCoord,
  tileKey,
  tileKey2D,
  type Dir16GridStep,
  type Dir16Vec,
  type DirectedTrackEdge,
  type ScratchSignalCheckResult,
  type ScratchTrackPose,
  type SignalBinding,
  type TrackNodeRecord,
  type TrainRoutePlan,
  type TrainStopBinding,
} from './CapytorioRailShared';
import { CapytorioRailBlockGraph } from './CapytorioRailBlockGraph';
import {
  CapytorioRailTrainScheduler,
  cloneCar,
  cloneInterrupt,
  cloneSchedule,
  cloneTrain,
  cloneWaitCondition,
  sanitizeInterrupt,
  sanitizeSchedule,
  sanitizeWaitConditions,
  stripTemporaryStops,
} from './CapytorioRailTrainScheduler';
import { CapytorioRailCargoHandler } from './CapytorioRailCargoHandler';

export {
  CAPYTORIO_CARGO_WAGON_SLOTS,
  CAPYTORIO_CAR_LENGTH_METERS,
  CAPYTORIO_CAR_SPACING_METERS,
  CAPYTORIO_ELEVATED_RAIL_Y,
  CAPYTORIO_FLUID_WAGON_CAPACITY,
  CAPYTORIO_GROUND_RAIL_Y,
  CAPYTORIO_LOCOMOTIVE_POWER_MW,
  CAPYTORIO_PUMP_WAGON_RATE_PER_SEC,
  CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
  CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES,
  CAPYTORIO_TRAIN_BASE_TOP_SPEED_MPS,
  CAPYTORIO_TRAIN_BOOP_COOLDOWN_SEC,
  CAPYTORIO_TRAIN_BOOP_RADIUS_METERS,
  CAPYTORIO_TRAIN_STOP_DEFAULT_PRIORITY,
  classifyRailKind,
  dir16ToYaw,
  evaluateRampElevationY,
  getDir16GridStep,
  getDir16Vector,
  getQualityCargoWagonSlots,
  getQualityFluidWagonCapacity,
  getRailQualityArtilleryRangeMultiplier,
  getRailQualityCargoSlotsMultiplier,
  getRailQualityLocomotivePowerMultiplier,
  getRailQualityMaxSpeedMultiplier,
  getRailQualityStatMultiplier,
  getRampElevatedTopGrid,
  isCardinalDir16,
  normalizeDir16,
  normalizeRailQuality,
  oppositeDir16,
  shortestDir16Diff,
  snapRailGridCoord,
  type Dir16GridStep,
  type Dir16Vec,
};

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
  private readonly blockGraph: CapytorioRailBlockGraph;
  private readonly trainScheduler: CapytorioRailTrainScheduler;
  private readonly cargoHandler: CapytorioRailCargoHandler;

  constructor() {
    const self = this;
    this.blockGraph = new CapytorioRailBlockGraph({
      get blockCount() { return self.blockCount; },
      set blockCount(v) { self.blockCount = v; },
      get blockedOneWayEdges() { return self.blockedOneWayEdges; },
      get carNodeIdsByTrain() { return self.carNodeIdsByTrain; },
      get nodeMatchScratch() { return self.nodeMatchScratch; },
      get occupiedBlocks() { return self.occupiedBlocks; },
      get pendingReserveScratch() { return self.pendingReserveScratch; },
      get ramps() { return self.ramps; },
      get reservedBlocks() { return self.reservedBlocks; },
      get reservedBlocksByTrain() { return self.reservedBlocksByTrain; },
      get segments() { return self.segments; },
      get signalBindings() { return self.signalBindings; },
      get signalByEdgeKey() { return self.signalByEdgeKey; },
      get signals() { return self.signals; },
      get stopBindings() { return self.stopBindings; },
      get stopBindingsByNodeId() { return self.stopBindingsByNodeId; },
      get topologyRevision() { return self.topologyRevision; },
      get trackNodes() { return self.trackNodes; },
      get trainRoutes() { return self.trainRoutes; },
      get trainStops() { return self.trainStops; },
      get trains() { return self.trains; },
      get visitedStateSet() { return self.visitedStateSet; },
      getInternalStopEffectiveLimit: (stop) => self.getInternalStopEffectiveLimit(stop),
      getTrainStopEffectivePriority: (stopId) => self.getTrainStopEffectivePriority(stopId),
      isStopEffectivelyEnabled: (stop) => self.isStopEffectivelyEnabled(stop),
    });
    this.trainScheduler = new CapytorioRailTrainScheduler({
      get stopById() { return self.stopById; },
      get stopEmissionPool() { return self.stopEmissionPool; },
      get stopEmissionSignalPools() { return self.stopEmissionSignalPools; },
      get trainById() { return self.trainById; },
      get trainGroups() { return self.trainGroups; },
      get trainRoutes() { return self.trainRoutes; },
      get trainStops() { return self.trainStops; },
      get trains() { return self.trains; },
      computeAStarRoute: (train, stopName) => self.computeAStarRoute(train, stopName),
      countTrainsAssignedToStop: (stopId, excludeId) => self.countTrainsAssignedToStop(stopId, excludeId),
      countUsedCargoSlots: (car) => self.countUsedCargoSlots(car),
      getFluidWagonCapacity: (car) => self.getFluidWagonCapacity(car),
      getUsableCargoSlots: (car) => self.getUsableCargoSlots(car),
      isStopEffectivelyEnabled: (stop) => self.isStopEffectivelyEnabled(stop),
    });
    this.cargoHandler = new CapytorioRailCargoHandler({
      get locoLookupScratch() { return self.locoLookupScratch; },
      get trainById() { return self.trainById; },
      get trains() { return self.trains; },
      getArtilleryWagonRangeMultiplier: (q) => self.getArtilleryWagonRangeMultiplier(q),
      getCargoWagonMaxSlots: (car) => self.getCargoWagonMaxSlots(car),
      getFluidWagonCapacity: (car) => self.getFluidWagonCapacity(car),
    });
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
    return this.cargoHandler.findParkedCargoWagonAt(gx, gz, out);
  }

  public findParkedFluidWagonAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedWagonMatch
  ): CapytorioParkedWagonMatch | null {
    return this.cargoHandler.findParkedFluidWagonAt(gx, gz, out);
  }

  public findParkedLocomotiveAt(
    gx: number,
    gz: number,
    out?: CapytorioParkedLocomotiveMatch
  ): CapytorioParkedLocomotiveMatch | null {
    return this.cargoHandler.findParkedLocomotiveAt(gx, gz, out);
  }

  public canLocomotiveAcceptFuel(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId
  ): boolean {
    return this.cargoHandler.canLocomotiveAcceptFuel(trainId, carId, itemId);
  }

  public insertFuelIntoLocomotive(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId,
    count: number
  ): number {
    return this.cargoHandler.insertFuelIntoLocomotive(trainId, carId, itemId, count);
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
    return this.cargoHandler.setCargoWagonSlotLimit(trainId, carId, limit);
  }

  public setCargoWagonSlotFilter(
    trainId: number,
    carId: number,
    slotIndex: number,
    itemId: CapytorioItemId | null
  ): boolean {
    return this.cargoHandler.setCargoWagonSlotFilter(trainId, carId, slotIndex, itemId);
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
    return this.cargoHandler.canCargoWagonAcceptItem(trainId, carId, itemId);
  }

  public insertIntoCargoWagon(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId,
    count: number
  ): number {
    return this.cargoHandler.insertIntoCargoWagon(trainId, carId, itemId, count);
  }

  public extractFromCargoWagon(
    trainId: number,
    carId: number,
    preferredItemId?: CapytorioItemId | null,
    maxCount = 1,
    out?: CapytorioCargoExtractResult
  ): CapytorioCargoExtractResult | null {
    return this.cargoHandler.extractFromCargoWagon(trainId, carId, preferredItemId, maxCount, out);
  }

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
    return this.cargoHandler.transferFluidWithWagon(
      trainId,
      carId,
      direction,
      fluidId,
      maxAmount,
      temperatureC,
      dtSec,
      out
    );
  }

  // =========================================================================
  // Train Mode, Groups, Schedules, Interrupts & Quick Presets
  // =========================================================================

  public setTrainMode(trainId: number, mode: CapytorioTrainMode): boolean {
    return this.trainScheduler.setTrainMode(trainId, mode);
  }

  private reconcileParkedStateAfterScheduleChange(train: CapytorioTrainState): void {
    this.trainScheduler.reconcileParkedStateAfterScheduleChange(train);
  }

  public setTrainGroup(trainId: number, groupName: string | null): boolean {
    return this.trainScheduler.setTrainGroup(trainId, groupName);
  }

  public updateGroupSchedule(groupName: string, schedule: CapytorioTrainSchedule): boolean {
    return this.trainScheduler.updateGroupSchedule(groupName, schedule);
  }

  public updateTrainSchedule(trainId: number, schedule: CapytorioTrainSchedule): boolean {
    return this.trainScheduler.updateTrainSchedule(trainId, schedule);
  }

  public addTrainInterrupt(trainId: number, interrupt: CapytorioTrainInterrupt): boolean {
    return this.trainScheduler.addTrainInterrupt(trainId, interrupt);
  }

  public removeTrainInterrupt(trainId: number, interruptId: string): boolean {
    return this.trainScheduler.removeTrainInterrupt(trainId, interruptId);
  }

  public applyQuickPreset(
    trainId: number,
    preset: CapytorioTrainQuickPreset,
    stationA?: string,
    stationB?: string
  ): boolean {
    return this.trainScheduler.applyQuickPreset(trainId, preset, stationA, stationB);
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
    this.trainScheduler.collectTrainStopCircuitEmissions(out);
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
    this.blockGraph.rebuildTopologyGraph();
  }

  private findGuardedNodeForSignal(
    sig: CapytorioRailSignalState
  ): { node: TrackNodeRecord; travelDir: 1 | -1 } | null {
    return this.blockGraph.findGuardedNodeForSignal(sig);
  }

  private findNodeForTrainStop(
    stop: CapytorioTrainStopState
  ): { node: TrackNodeRecord; travelDir: 1 | -1 } | null {
    return this.blockGraph.findNodeForTrainStop(stop);
  }

  private findNodeForTrainStopInto(
    stop: CapytorioTrainStopState,
    out: { node: TrackNodeRecord | null; travelDir: 1 | -1 }
  ): boolean {
    return this.blockGraph.findNodeForTrainStopInto(stop, out);
  }

  private rebuildOccupiedBlocks(): void {
    this.blockGraph.rebuildOccupiedBlocks();
  }

  private recomputeBlockOccupancyAndSignals(ctx: CapytorioRailStepContext | null): void {
    this.blockGraph.recomputeBlockOccupancyAndSignals(ctx);
  }

  private updateAllSignalColors(): void {
    this.blockGraph.updateAllSignalColors();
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
    this.blockGraph.releaseTrainReservations(trainId);
  }

  private setTrainReservations(trainId: number, blocks: readonly number[]): void {
    this.blockGraph.setTrainReservations(trainId, blocks);
  }

  private checkAndReserveAheadSignals(
    train: CapytorioTrainState,
    route: TrainRoutePlan,
    lookaheadMeters: number,
    commitOnBlocked: boolean = true
  ): ScratchSignalCheckResult {
    return this.blockGraph.checkAndReserveAheadSignals(train, route, lookaheadMeters, commitOnBlocked);
  }

  private computeAStarRouteForScheduleStop(
    train: CapytorioTrainState,
    stopEntry: CapytorioTrainScheduleStop,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    return this.blockGraph.computeAStarRouteForScheduleStop(train, stopEntry, avoidBusyExits);
  }

  private computeAStarRouteToSegment(
    train: CapytorioTrainState,
    targetSegmentId: number,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    return this.blockGraph.computeAStarRouteToSegment(train, targetSegmentId, avoidBusyExits);
  }

  private computeAStarRoute(
    train: CapytorioTrainState,
    targetStationName: string,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    return this.blockGraph.computeAStarRoute(train, targetStationName, avoidBusyExits);
  }

  private countTrainsAssignedToStop(stopId: number, excludeTrainId: number): number {
    return this.blockGraph.countTrainsAssignedToStop(stopId, excludeTrainId);
  }

  private canTrainReverse(train: CapytorioTrainState): boolean {
    return this.blockGraph.canTrainReverse(train);
  }

  private computeRemainingRouteDistance(train: CapytorioTrainState, route: TrainRoutePlan): number {
    return this.blockGraph.computeRemainingRouteDistance(train, route);
  }

  // =========================================================================
  // Wait Condition & Interrupt Evaluators (Factorio 2.0 Semantics)
  // =========================================================================

  private evaluateWaitConditions(
    train: CapytorioTrainState,
    conditions: readonly CapytorioTrainWaitCondition[],
    ctx: CapytorioRailStepContext
  ): boolean {
    return this.trainScheduler.evaluateWaitConditions(train, conditions, ctx);
  }

  private tryTriggerInterrupts(
    train: CapytorioTrainState,
    noPathOrFull: boolean,
    ctx: CapytorioRailStepContext,
    departedStopId?: number | null
  ): boolean {
    return this.trainScheduler.tryTriggerInterrupts(train, noPathOrFull, ctx, departedStopId);
  }

  private hasEnabledStationNamed(name: string): boolean {
    return this.trainScheduler.hasEnabledStationNamed(name);
  }

  // =========================================================================
  // Cargo Slot & Coupling Helpers
  // =========================================================================

  private getUsableCargoSlots(car: CapytorioRollingStockCarState): number {
    return this.cargoHandler.getUsableCargoSlots(car);
  }

  private countUsedCargoSlots(car: CapytorioRollingStockCarState): number {
    return this.cargoHandler.countUsedCargoSlots(car);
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
    maxHops: number
  ): boolean {
    return this.blockGraph.isNodeReachableDirected(startNodeId, startDir, targetNodeId, maxHops);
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
    return this.cargoHandler.hasAnyStationaryArtilleryWagon(freeBuild, isCarReady);
  }

  public findReadyArtilleryWagonInRange(
    targetGx: number,
    targetGz: number,
    maxRangeTiles: number,
    freeBuild = false,
    isCarReady?: (carId: number) => boolean,
    out?: { trainId: number; carId: number; gx: number; gz: number }
  ): { trainId: number; carId: number; gx: number; gz: number } | null {
    return this.cargoHandler.findReadyArtilleryWagonInRange(
      targetGx,
      targetGz,
      maxRangeTiles,
      freeBuild,
      isCarReady,
      out
    );
  }

  public consumeArtilleryWagonShell(trainId: number, carId: number): boolean {
    return this.cargoHandler.consumeArtilleryWagonShell(trainId, carId);
  }
}
