/**
 * Train schedules, Factorio 2.0 Train Groups, wait-condition & wildcard interrupt evaluation,
 * schedule/rolling-stock sanitization & cloning, and train-stop circuit signal emission.
 */
import {
  CAPYTORIO_FUEL_PRIORITY_ORDER,
  getCapytorioFuelEnergyMj,
  getCapytorioItemStackSize,
  isCapytorioFluidId,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../core/CapytorioData';
import { hasSimLabObserver, notifySimLabAction } from '../simlab/SimLabObserver';
import type {
  CapytorioRailStepContext,
  CapytorioRollingStockCarState,
  CapytorioTrainInterrupt,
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
  clampRailWorldCoord,
  clampTrainSpeedMps,
  evaluateComparator,
  getQualityFluidWagonCapacity,
  isReservedObjectKey,
  isValidComparator,
  isValidInterruptTriggerType,
  isValidWaitConditionType,
  normalizeRailQuality,
  sanitizeItemInventory,
  type TrainRoutePlan,
} from './CapytorioRailShared';

export function sanitizeWaitConditions(raw: unknown): CapytorioTrainWaitCondition[] {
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

export function sanitizeInterrupt(raw: unknown, idx: number): CapytorioTrainInterrupt | null {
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

export function sanitizeSchedule(raw: unknown): CapytorioTrainSchedule {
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

export function cloneWaitCondition(c: CapytorioTrainWaitCondition): CapytorioTrainWaitCondition {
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

export function cloneInterrupt(intr: CapytorioTrainInterrupt): CapytorioTrainInterrupt {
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

export function cloneSchedule(schedule: CapytorioTrainSchedule): CapytorioTrainSchedule {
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

export function stripTemporaryStops(schedule: CapytorioTrainSchedule): CapytorioTrainSchedule {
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

export function cloneCar(car: CapytorioRollingStockCarState): CapytorioRollingStockCarState {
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

export function cloneTrain(train: CapytorioTrainState): CapytorioTrainState {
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


export interface CapytorioRailTrainSchedulerHost {
  readonly stopById: Map<number, CapytorioTrainStopState>;
  readonly stopEmissionPool: CapytorioTrainStopCircuitEmission[];
  readonly stopEmissionSignalPools: Array<Array<{ signal: string; value: number }>>;
  readonly trainById: Map<number, CapytorioTrainState>;
  readonly trainGroups: Map<string, CapytorioTrainSchedule>;
  readonly trainRoutes: Map<number, TrainRoutePlan>;
  readonly trainStops: CapytorioTrainStopState[];
  readonly trains: CapytorioTrainState[];
  computeAStarRoute(train: CapytorioTrainState, stopName: string): TrainRoutePlan | null;
  countTrainsAssignedToStop(stopId: number, excludeTrainId: number): number;
  countUsedCargoSlots(car: CapytorioRollingStockCarState): number;
  getFluidWagonCapacity(car: Pick<CapytorioRollingStockCarState, 'kind' | 'quality'>): number;
  getUsableCargoSlots(car: CapytorioRollingStockCarState): number;
  isStopEffectivelyEnabled(stop: CapytorioTrainStopState): boolean;
}

export class CapytorioRailTrainScheduler {
  constructor(private readonly host: CapytorioRailTrainSchedulerHost) {}

  public setTrainMode(trainId: number, mode: CapytorioTrainMode): boolean {
    const train = this.host.trainById.get(trainId);
    if (!train) return false;
    train.mode = mode;
    if (mode === 'manual') {
      train.state = Math.abs(train.speedMps) > 0.05 ? 'moving' : 'stopped';
      train.parkedAtStopId = null;
      train.waitTimerSec = 0;
      train.inactivityTimerSec = 0;
      this.host.trainRoutes.delete(train.id);
    } else {
      train.manualThrottle = 0;
      this.host.trainRoutes.delete(train.id);
    }
    return true;
  }

  public reconcileParkedStateAfterScheduleChange(train: CapytorioTrainState): void {
    if (train.parkedAtStopId != null || train.state === 'wait_station') {
      const parkedStop =
        train.parkedAtStopId != null ? this.host.stopById.get(train.parkedAtStopId) : undefined;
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
    const train = this.host.trainById.get(trainId);
    if (!train) return false;
    const clean = groupName && groupName.trim().length > 0 ? groupName.trim() : null;
    if (clean && isReservedObjectKey(clean)) return false;
    train.groupName = clean;
    if (clean) {
      const existingGroupSchedule = this.host.trainGroups.get(clean);
      if (existingGroupSchedule) {
        train.schedule = cloneSchedule(existingGroupSchedule);
        train.currentStopIndex = Math.min(
          train.currentStopIndex,
          Math.max(0, train.schedule.stops.length - 1)
        );
        train.activeInterruptId = null;
        train.resolvedWildcardStation = null;
        this.host.trainRoutes.delete(train.id);
        this.reconcileParkedStateAfterScheduleChange(train);
      } else {
        this.host.trainGroups.set(clean, stripTemporaryStops(train.schedule));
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
    this.host.trainGroups.set(clean, canonical);
    for (let i = 0; i < this.host.trains.length; i++) {
      const t = this.host.trains[i];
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
        this.host.trainRoutes.delete(t.id);
        this.reconcileParkedStateAfterScheduleChange(t);
      }
    }
    return true;
  }

  public updateTrainSchedule(trainId: number, schedule: CapytorioTrainSchedule): boolean {
    const train = this.host.trainById.get(trainId);
    if (!train) return false;
    if (train.groupName) {
      return this.syncGroupSchedule(train.groupName, schedule, trainId);
    }
    train.schedule = cloneSchedule(schedule);
    if (train.currentStopIndex >= train.schedule.stops.length) {
      train.currentStopIndex = 0;
    }
    this.host.trainRoutes.delete(train.id);
    this.reconcileParkedStateAfterScheduleChange(train);
    return true;
  }

  public addTrainInterrupt(trainId: number, interrupt: CapytorioTrainInterrupt): boolean {
    const train = this.host.trainById.get(trainId);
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
    const train = this.host.trainById.get(trainId);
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
    const train = this.host.trainById.get(trainId);
    if (!train) return false;
    const nextSchedule = cloneSchedule(train.schedule);

    if (preset === 'load_unload') {
      const defaultA = this.host.trainStops.length >= 1 ? this.host.trainStops[0].name : 'Load';
      const defaultB =
        this.host.trainStops.length >= 2 && this.host.trainStops[1].name !== defaultA
          ? this.host.trainStops[1].name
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


  public collectTrainStopCircuitEmissions(out: CapytorioTrainStopCircuitEmission[]): void {
    let writeIdx = 0;
    for (let i = 0; i < this.host.trainStops.length; i++) {
      const stop = this.host.trainStops[i];
      const cb = stop.circuitBehavior;
      if (!cb) continue;
      const wantContents = Boolean(cb.readTrainContents || cb.readContents);
      const wantStopped = Boolean(cb.readStoppedTrain);
      const wantCount = Boolean(cb.readTrainCount);
      if (!wantContents && !wantStopped && !wantCount) continue;

      let entry = this.host.stopEmissionPool[writeIdx];
      let sigPool = this.host.stopEmissionSignalPools[writeIdx];
      if (!entry) {
        entry = { stopId: stop.id, gx: stop.gx, gz: stop.gz, signals: [] };
        sigPool = [];
        this.host.stopEmissionPool.push(entry);
        this.host.stopEmissionSignalPools.push(sigPool);
      } else {
        entry.stopId = stop.id;
        entry.gx = stop.gx;
        entry.gz = stop.gz;
      }
      let sigCount = 0;

      // Locate parked train at this stop (if any)
      let parkedTrain: CapytorioTrainState | null = null;
      if (wantContents || wantStopped) {
        for (let t = 0; t < this.host.trains.length; t++) {
          const tr = this.host.trains[t];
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
        const assigned = this.host.countTrainsAssignedToStop(stop.id, -1);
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


  public evaluateWaitConditions(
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

  public tryTriggerInterrupts(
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
        const candidateRoute = this.host.computeAStarRoute(train, resolvedStation);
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
        this.host.trainRoutes.set(train.id, candidateRoute);
        if (candidateRoute.steps.length > 0 && Math.abs(train.speedMps) < 0.1) {
          train.travelDir = candidateRoute.steps[0].travelDir;
        }
        return true;
      }
    }

    return false;
  }

  public hasEnabledStationNamed(name: string): boolean {
    for (let i = 0; i < this.host.trainStops.length; i++) {
      const s = this.host.trainStops[i];
      if (this.host.isStopEffectivelyEnabled(s) && s.name === name) return true;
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
        const usable = this.host.getUsableCargoSlots(car);
        if (usable <= 0) continue;
        const usedSlots = this.host.countUsedCargoSlots(car);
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
        if ((car.fluidAmount ?? 0) < this.host.getFluidWagonCapacity(car) - 1e-3) {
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

}
