/**
 * Parked rolling stock lookups, locomotive fueling, cargo wagon slot limits & filters,
 * cargo/fluid wagon transfers, and artillery wagon ammo queries.
 */
import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_TILE_SIZE,
  getCapytorioArtilleryWagonAmmoStackLimit,
  getCapytorioItemStackSize,
  isCapytorioChemicalFuelItem,
  isCapytorioFluidId,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../core/CapytorioData';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type {
  CapytorioCargoExtractResult,
  CapytorioFluidTransferResult,
  CapytorioParkedLocomotiveMatch,
  CapytorioParkedWagonMatch,
  CapytorioRollingStockCarState,
  CapytorioTrainState,
} from './CapytorioRailContracts';
import {
  CAPYTORIO_CAR_LENGTH_METERS,
  CAPYTORIO_PUMP_WAGON_RATE_PER_SEC,
  EMPTY_CARGO_INVENTORY,
  EMPTY_SLOT_FILTERS,
  findCarByIdAndKind,
} from './CapytorioRailShared';

export interface CapytorioRailCargoHost {
  readonly locoLookupScratch: CapytorioParkedWagonMatch;
  readonly trainById: Map<number, CapytorioTrainState>;
  readonly trains: CapytorioTrainState[];
  getArtilleryWagonRangeMultiplier(quality?: CapytorioQualityId): number;
  getCargoWagonMaxSlots(car: Pick<CapytorioRollingStockCarState, 'kind' | 'quality'>): number;
  getFluidWagonCapacity(car: Pick<CapytorioRollingStockCarState, 'kind' | 'quality'>): number;
}

export class CapytorioRailCargoHandler {
  constructor(private readonly host: CapytorioRailCargoHost) {}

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
    const found = this.findParkedWagonByKindAt('locomotive', gx, gz, this.host.locoLookupScratch);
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
    const train = this.host.trainById.get(trainId);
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
    const train = this.host.trainById.get(trainId);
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


  public setCargoWagonSlotLimit(trainId: number, carId: number, limit: number | null): boolean {
    const train = this.host.trainById.get(trainId);
    if (!train) return false;
    const car = findCarByIdAndKind(train, carId, 'cargo_wagon');
    if (!car) return false;
    const maxSlots = this.host.getCargoWagonMaxSlots(car);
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
    const train = this.host.trainById.get(trainId);
    if (!train) return false;
    const car = findCarByIdAndKind(train, carId, 'cargo_wagon');
    if (!car) return false;
    const maxSlots = this.host.getCargoWagonMaxSlots(car);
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


  public canCargoWagonAcceptItem(
    trainId: number,
    carId: number,
    itemId: CapytorioItemId
  ): boolean {
    const train = this.host.trainById.get(trainId);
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
    const train = this.host.trainById.get(trainId);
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
    const train = this.host.trainById.get(trainId);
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
    const train = this.host.trainById.get(trainId);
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
      const freeSpace = Math.max(0, this.host.getFluidWagonCapacity(car) - curAmt);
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


  public getUsableCargoSlots(car: CapytorioRollingStockCarState): number {
    const maxSlots = this.host.getCargoWagonMaxSlots(car);
    if (car.cargoSlotLimit === null || car.cargoSlotLimit === undefined) {
      return maxSlots;
    }
    return Math.max(0, Math.min(maxSlots, Math.floor(car.cargoSlotLimit)));
  }

  public countUsedCargoSlots(car: CapytorioRollingStockCarState): number {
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

    for (let t = 0; t < this.host.trains.length; t++) {
      const train = this.host.trains[t];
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


  public hasAnyStationaryArtilleryWagon(
    freeBuild = false,
    isCarReady?: (carId: number) => boolean
  ): boolean {
    for (let t = 0; t < this.host.trains.length; t++) {
      const tr = this.host.trains[t];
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
    for (let t = 0; t < this.host.trains.length; t++) {
      const tr = this.host.trains[t];
      // Artillery wagons fire only when the train is stationary
      if (Math.abs(tr.speedMps) > 0.08) continue;
      for (let c = 0; c < tr.cars.length; c++) {
        const car = tr.cars[c];
        if (car.kind !== 'artillery_wagon') continue;
        const shells = car.cargoInventory?.artillery_shell ?? 0;
        if (!freeBuild && shells < 1) continue;
        if (isCarReady && !isCarReady(car.id)) continue;
        const carMaxRange = maxRangeTiles * this.host.getArtilleryWagonRangeMultiplier(car.quality);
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
    const tr = this.host.trains.find((t) => t.id === trainId);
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
