/**
 * Capytorio Milestone 2: Drivable Vehicles (Car, Tank, Capytron), Equipment Grids
 * (Tank 6x8, Capytron 10x6), Capytron 8-Leg Procedural IK (Zero-Alloc Float32Array),
 * Remote Autopilot Waypoints, and Non-Lethal Dual Auto/Manual Weapons.
 *
 * Pure simulation module (ZERO Three.js imports, ZERO per-frame allocations in step()).
 */

import {
  CAPYTORIO_FUEL_PRIORITY_ORDER,
  CAPYTORIO_TILE_SIZE,
  getCapytorioFuelEnergyMj,
  getCapytorioItemStackSize,
  isCapytorioChemicalFuelItem,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  EQUIPMENT_GRID_MODULE_IDS,
  EQUIPMENT_GRID_SPECS,
  getQualityEquipmentGridDimensions,
} from '../networks/CapytorioEquipmentGrid';
import {
  getCapytorioQualityInfo,
  isCapytorioQualityId,
  normalizeCapytorioQuality,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import type {
  CapytorioVehicleEquipmentModuleState,
  CapytorioVehicleKind,
  CapytorioVehicleLogisticRequest,
  CapytorioVehicleState,
  CapytorioVehicleStepContext,
  CapytorioVehicleSystemHandle,
  CapytorioVehicleSystemSnapshot,
  CapytorioVehiclesSerializedData,
} from './CapytorioRailContracts';

// ---------------------------------------------------------------------------
// Exported Constants & Vehicle / Equipment Specs
// ---------------------------------------------------------------------------

export const CAPYTORIO_VEHICLE_BOARD_RADIUS_METERS = 4.5 * CAPYTORIO_TILE_SIZE; // 11.25 m
export const CAPYTORIO_VEHICLE_TRUNK_SLOTS = 80;
export const CAPYTORIO_CAPYTRON_LEG_COUNT = 8;

const MAX_SAFE_VEHICLE_ID = 1_000_000_000;
const MAX_SAFE_VEHICLE_COORD_METERS = 1_000_000;

function isSafeVehicleCoord(lx: number, lz: number): boolean {
  return (
    Number.isFinite(lx) &&
    Number.isFinite(lz) &&
    Math.abs(lx) <= MAX_SAFE_VEHICLE_COORD_METERS &&
    Math.abs(lz) <= MAX_SAFE_VEHICLE_COORD_METERS
  );
}

function clampVehicleCoord(coord: number): number {
  if (!Number.isFinite(coord)) return 0;
  if (coord > MAX_SAFE_VEHICLE_COORD_METERS) return MAX_SAFE_VEHICLE_COORD_METERS;
  if (coord < -MAX_SAFE_VEHICLE_COORD_METERS) return -MAX_SAFE_VEHICLE_COORD_METERS;
  return coord;
}

export interface VehicleEquipmentSpec {
  readonly moduleId: CapytorioItemId;
  readonly w: number;
  readonly h: number;
  readonly powerGenKw: number;
  readonly powerDrawKw: number;
  readonly batteryMj: number;
  readonly speedBonusPct: number;
  readonly beeportBots: number;
  readonly beeportRadiusTiles: number;
  readonly shieldHp: number;
  readonly nightVision: boolean;
  readonly personalLaserCount: number;
  readonly dischargeDefenseCount: number;
  readonly dischargeDefenseRadiusMeters: number;
}

export const VEHICLE_EQUIPMENT_SPECS: Readonly<Record<string, VehicleEquipmentSpec>> = (() => {
  const specs: Record<string, VehicleEquipmentSpec> = {};
  for (let i = 0; i < EQUIPMENT_GRID_MODULE_IDS.length; i++) {
    const id = EQUIPMENT_GRID_MODULE_IDS[i];
    const g = EQUIPMENT_GRID_SPECS[id];
    specs[id] = Object.freeze({
      moduleId: id as CapytorioItemId,
      w: g.width,
      h: g.height,
      powerGenKw: g.powerGenKw,
      powerDrawKw: g.powerDrawKw > 0 ? g.powerDrawKw : g.shieldRechargeKw,
      batteryMj: g.batteryCapacityMj,
      speedBonusPct: g.walkSpeedBonus,
      beeportBots: g.beeportBots,
      beeportRadiusTiles: g.beeportRadius,
      shieldHp: g.shieldHp,
      nightVision: g.nightVision,
      personalLaserCount: g.laserRangeMeters > 0 ? 1 : 0,
      dischargeDefenseCount: g.dischargeRadiusMeters > 0 ? 1 : 0,
      dischargeDefenseRadiusMeters: g.dischargeRadiusMeters,
    });
  }
  return Object.freeze(specs);
})();

export interface VehicleEquipmentStats {
  powerGenKw: number;
  powerDrawKw: number;
  batteryCapacityMj: number;
  exoskeletonCount: number;
  speedMultiplier: number;
  beeportBots: number;
  beeportRadiusTiles: number;
  shieldHp: number;
  nightVisionActive: boolean;
  personalLaserCount: number;
  dischargeDefenseCount: number;
  dischargeDefenseRadiusMeters: number;
  dischargeDefenseDamage: number;
}

interface VehicleProfileSpec {
  readonly kind: CapytorioVehicleKind;
  readonly topSpeedMps: number;
  readonly accelMps2: number;
  readonly brakeMps2: number;
  readonly powerMw: number;
  readonly fuelSlots: number;
  readonly gridW: number;
  readonly gridH: number;
  readonly needsFuel: boolean;
  readonly clearsTrees: boolean;
  readonly stepsOverObstacles: boolean;
  readonly bodyRadiusMeters: number;
  readonly hoverHeightMeters: number;
  readonly weaponCount: number;
}

const VEHICLE_PROFILES: Readonly<Record<CapytorioVehicleKind, VehicleProfileSpec>> = {
  car: {
    kind: 'car',
    topSpeedMps: 22.0,
    accelMps2: 14.0,
    brakeMps2: 24.0,
    powerMw: 0.15,
    fuelSlots: 1,
    gridW: 0,
    gridH: 0,
    needsFuel: true,
    clearsTrees: false,
    stepsOverObstacles: false,
    bodyRadiusMeters: 2.1,
    hoverHeightMeters: 0.0,
    weaponCount: 1,
  },
  tank: {
    kind: 'tank',
    topSpeedMps: 12.0,
    accelMps2: 9.0,
    brakeMps2: 20.0,
    powerMw: 0.6,
    fuelSlots: 2,
    gridW: 6,
    gridH: 8,
    needsFuel: true,
    clearsTrees: true,
    stepsOverObstacles: false,
    bodyRadiusMeters: 2.6,
    hoverHeightMeters: 0.0,
    weaponCount: 3,
  },
  capytron: {
    kind: 'capytron',
    topSpeedMps: 14.0,
    accelMps2: 18.0,
    brakeMps2: 26.0,
    powerMw: 0,
    fuelSlots: 0,
    gridW: 10,
    gridH: 6,
    needsFuel: false,
    clearsTrees: false,
    stepsOverObstacles: true,
    bodyRadiusMeters: 2.8,
    hoverHeightMeters: 1.9,
    weaponCount: 1,
  },
};

interface CapytronIkRuntime {
  readonly startX: Float32Array;
  readonly startZ: Float32Array;
  readonly targetX: Float32Array;
  readonly targetZ: Float32Array;
  readonly stepProgress: Float32Array; // 1.0 = planted, 0..1 = airborne step
  readonly stepping: Uint8Array;
  velX: number;
  velZ: number;
  initialized: boolean;
}

// 8 symmetric leg stance offsets around Capytron body (4 right, 4 left)
const SPIDER_LEG_ANGLES: readonly number[] = [
  0.42,   // 0: Front-Right
  -0.42,  // 1: Front-Left
  1.02,   // 2: Mid-Front-Right
  -1.02,  // 3: Mid-Front-Left
  1.68,   // 4: Mid-Rear-Right
  -1.68,  // 5: Mid-Rear-Left
  2.28,   // 6: Rear-Right
  -2.28,  // 7: Rear-Left
];
const SPIDER_LEG_STANCE_RADIUS = 4.1;
const SPIDER_LEG_STEP_TRIGGER_DIST_SQ = 1.65 * 1.65;
const SPIDER_LEG_STEP_DURATION_SEC = 0.22;
const SPIDER_LEG_LIFT_HEIGHT = 1.25;

// Module-scoped scratch struct for zero-allocation equipment stats computation in step()
const SCRATCH_STATS: VehicleEquipmentStats = {
  powerGenKw: 0,
  powerDrawKw: 0,
  batteryCapacityMj: 0,
  exoskeletonCount: 0,
  speedMultiplier: 1.0,
  beeportBots: 0,
  beeportRadiusTiles: 0,
  shieldHp: 0,
  nightVisionActive: false,
  personalLaserCount: 0,
  dischargeDefenseCount: 0,
  dischargeDefenseRadiusMeters: 0,
  dischargeDefenseDamage: 0,
};

const SMG_AMMO_ORDER: readonly CapytorioItemId[] = [
  'uranium_rounds_magazine',
  'piercing_rounds_magazine',
  'firearm_magazine',
];

const CANNON_AMMO_ORDER: readonly CapytorioItemId[] = [
  'explosive_uranium_cannon_shell',
  'uranium_cannon_shell',
  'explosive_cannon_shell',
  'cannon_shell',
];

const ROCKET_AMMO_ORDER: readonly CapytorioItemId[] = [
  'explosive_rocket',
  'rocket',
  'atomic_bomb',
];

function getSmgAmmoDamage(ammoId: CapytorioItemId): number {
  if (ammoId === 'uranium_rounds_magazine') return 24;
  if (ammoId === 'piercing_rounds_magazine') return 8;
  return 5;
}

const TWO_PI = Math.PI * 2;

function wrapAngleRad(a: number): number {
  if (!Number.isFinite(a)) return 0;
  if (a >= -Math.PI && a <= Math.PI) return a;
  let out = (a + Math.PI) % TWO_PI;
  if (out < 0) out += TWO_PI;
  return out - Math.PI;
}

// ---------------------------------------------------------------------------
// Exported Equipment Grid Helpers
// ---------------------------------------------------------------------------

let nextVehicleEquipmentSeq = 1;

function nextUniqueVehicleEquipmentId(
  vehicle: CapytorioVehicleState,
  moduleId: CapytorioItemId
): string {
  while (true) {
    const candidate = `veq_${vehicle.id}_${nextVehicleEquipmentSeq++}_${moduleId}`;
    let exists = false;
    for (let i = 0; i < vehicle.equipmentModules.length; i++) {
      if (vehicle.equipmentModules[i].id === candidate) {
        exists = true;
        break;
      }
    }
    if (!exists) return candidate;
  }
}

export function canPlaceVehicleEquipmentAt(
  vehicle: CapytorioVehicleState,
  moduleId: CapytorioItemId,
  x: number,
  y: number
): boolean {
  const spec = VEHICLE_EQUIPMENT_SPECS[moduleId];
  if (!spec) return false;
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (!(vehicle.equipmentGridWidth > 0) || !(vehicle.equipmentGridHeight > 0)) return false;
  if (x < 0 || y < 0 || x + spec.w > vehicle.equipmentGridWidth || y + spec.h > vehicle.equipmentGridHeight) {
    return false;
  }
  for (let i = 0; i < vehicle.equipmentModules.length; i++) {
    const m = vehicle.equipmentModules[i];
    const overlapX = x < m.x + m.w && x + spec.w > m.x;
    const overlapY = y < m.y + m.h && y + spec.h > m.y;
    if (overlapX && overlapY) return false;
  }
  return true;
}

export function addVehicleEquipmentModule(
  vehicle: CapytorioVehicleState,
  moduleId: CapytorioItemId,
  x?: number,
  y?: number,
  quality?: CapytorioQualityId
): CapytorioVehicleEquipmentModuleState | null {
  const spec = VEHICLE_EQUIPMENT_SPECS[moduleId];
  if (!spec) return null;

  let targetX = x;
  let targetY = y;

  if (targetX === undefined || targetY === undefined) {
    let found = false;
    for (let gy = 0; gy <= vehicle.equipmentGridHeight - spec.h && !found; gy++) {
      for (let gx = 0; gx <= vehicle.equipmentGridWidth - spec.w && !found; gx++) {
        if (canPlaceVehicleEquipmentAt(vehicle, moduleId, gx, gy)) {
          targetX = gx;
          targetY = gy;
          found = true;
        }
      }
    }
    if (!found) return null;
  } else if (!canPlaceVehicleEquipmentAt(vehicle, moduleId, targetX, targetY)) {
    return null;
  }

  const normQ = quality && quality !== 'normal' ? normalizeCapytorioQuality(quality) : undefined;
  const mod: CapytorioVehicleEquipmentModuleState = {
    id: nextUniqueVehicleEquipmentId(vehicle, moduleId),
    moduleId,
    x: targetX!,
    y: targetY!,
    w: spec.w,
    h: spec.h,
    ...(normQ ? { quality: normQ } : {}),
  };
  vehicle.equipmentModules.push(mod);
  return mod;
}

export function removeVehicleEquipmentModule(
  vehicle: CapytorioVehicleState,
  instanceId: string
): boolean {
  const idx = vehicle.equipmentModules.findIndex((m) => m.id === instanceId);
  if (idx < 0) return false;
  vehicle.equipmentModules.splice(idx, 1);
  return true;
}

function computeVehicleEquipmentStatsInto(
  vehicle: CapytorioVehicleState,
  out: VehicleEquipmentStats
): VehicleEquipmentStats {
  let genKw = 0;
  let drawKw = 0;
  let batMj = 0;
  let exoCount = 0;
  let totalSpeedBonus = 0;
  let totalBeeportBots = 0;
  let maxRoboRadius = 0;
  let shieldHp = 0;
  let wantsNightVision = false;
  let personalLaserCount = 0;
  let dischargeDefenseCount = 0;
  let maxDischargeRadius = 0;
  let sumDischargeDamage = 0;

  for (let i = 0; i < vehicle.equipmentModules.length; i++) {
    const placed = vehicle.equipmentModules[i];
    const spec = VEHICLE_EQUIPMENT_SPECS[placed.moduleId];
    if (!spec) continue;
    const qMult = getCapytorioQualityInfo(placed.quality).statMultiplier;
    genKw += spec.powerGenKw * qMult;
    drawKw += spec.powerDrawKw;
    batMj += spec.batteryMj * qMult;
    if (spec.speedBonusPct > 0) {
      exoCount++;
      totalSpeedBonus += spec.speedBonusPct * qMult;
    }
    if (spec.beeportBots > 0) {
      totalBeeportBots += Math.round(spec.beeportBots * qMult);
      const r = Math.round(spec.beeportRadiusTiles * Math.sqrt(qMult));
      if (r > maxRoboRadius) maxRoboRadius = r;
    }
    shieldHp += Math.round(spec.shieldHp * qMult);
    if (spec.nightVision) wantsNightVision = true;
    personalLaserCount += spec.personalLaserCount;
    if (spec.dischargeDefenseCount > 0) {
      dischargeDefenseCount += spec.dischargeDefenseCount;
      const dr = spec.dischargeDefenseRadiusMeters * Math.sqrt(qMult);
      if (dr > maxDischargeRadius) maxDischargeRadius = dr;
      sumDischargeDamage += 30 * qMult;
    }
  }

  const hasPower = genKw > 0 || vehicle.batteryEnergyMj > 0.001;
  out.powerGenKw = genKw;
  out.powerDrawKw = drawKw;
  out.batteryCapacityMj = batMj;
  out.exoskeletonCount = exoCount;
  out.speedMultiplier = hasPower ? 1.0 + totalSpeedBonus : 1.0;
  out.beeportBots = hasPower ? totalBeeportBots : 0;
  out.beeportRadiusTiles = hasPower ? maxRoboRadius : 0;
  out.shieldHp = shieldHp;
  out.nightVisionActive = hasPower && wantsNightVision;
  out.personalLaserCount = hasPower ? personalLaserCount : 0;
  out.dischargeDefenseCount = hasPower ? dischargeDefenseCount : 0;
  out.dischargeDefenseRadiusMeters = hasPower ? maxDischargeRadius : 0;
  out.dischargeDefenseDamage =
    hasPower && dischargeDefenseCount > 0 ? sumDischargeDamage / dischargeDefenseCount : 0;
  return out;
}

export function getVehicleEquipmentStats(vehicle: CapytorioVehicleState): VehicleEquipmentStats {
  return computeVehicleEquipmentStatsInto(vehicle, {
    powerGenKw: 0,
    powerDrawKw: 0,
    batteryCapacityMj: 0,
    exoskeletonCount: 0,
    speedMultiplier: 1.0,
    beeportBots: 0,
    beeportRadiusTiles: 0,
    shieldHp: 0,
    nightVisionActive: false,
    personalLaserCount: 0,
    dischargeDefenseCount: 0,
    dischargeDefenseRadiusMeters: 0,
    dischargeDefenseDamage: 0,
  });
}

function sanitizeVehicleInventory(raw: unknown): Partial<Record<CapytorioItemId, number>> {
  const out: Partial<Record<CapytorioItemId, number>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const record = raw as Record<string, unknown>;
  for (const key in record) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const count = Math.floor(val);
      if (count > 0) {
        out[key as CapytorioItemId] = count;
      }
    }
  }
  return out;
}

function sanitizeVehicleLogisticRequests(
  raw: unknown
): CapytorioVehicleLogisticRequest[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: CapytorioVehicleLogisticRequest[] = [];
  for (let i = 0; i < raw.length && out.length < 40; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (typeof rec.item !== 'string' || rec.item.length === 0) continue;
    if (typeof rec.count !== 'number' || !Number.isFinite(rec.count)) continue;
    const count = Math.max(1, Math.min(10000, Math.round(rec.count)));
    const q = isCapytorioQualityId(rec.quality) && rec.quality !== 'normal' ? rec.quality : undefined;
    out.push({
      item: rec.item as CapytorioItemId,
      count,
      ...(q ? { quality: q } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

function cloneVehicleForSerialize(v: CapytorioVehicleState): CapytorioVehicleState {
  // Explicitly omit runtime-only `ikFootWorldCoords` Float32Array for JSON safety
  return {
    id: v.id,
    kind: v.kind,
    ...(v.quality && v.quality !== 'normal' ? { quality: v.quality } : {}),
    lx: v.lx,
    ly: v.ly,
    lz: v.lz,
    yaw: v.yaw,
    turretYaw: v.turretYaw,
    speedMps: v.speedMps,
    fuelInventory: { ...v.fuelInventory },
    activeFuelId: v.activeFuelId,
    fuelEnergyRemainingMj: v.fuelEnergyRemainingMj,
    ammoInventory: { ...v.ammoInventory },
    selectedWeaponIndex: v.selectedWeaponIndex,
    fireCooldownSec: v.fireCooldownSec,
    autoFireEnabled: v.autoFireEnabled,
    trunkInventory: { ...v.trunkInventory },
    equipmentGridWidth: v.equipmentGridWidth,
    equipmentGridHeight: v.equipmentGridHeight,
    equipmentModules: v.equipmentModules.map((m) => ({ ...m })),
    batteryEnergyMj: v.batteryEnergyMj,
    ...(v.logisticRequests && v.logisticRequests.length > 0
      ? { logisticRequests: v.logisticRequests.map((r) => ({ ...r })) }
      : {}),
    waypoints: v.waypoints.map((wp) => ({ lx: wp.lx, lz: wp.lz })),
  };
}

// ---------------------------------------------------------------------------
// CapytorioVehicleSystem Implementation
// ---------------------------------------------------------------------------

export class CapytorioVehicleSystem implements CapytorioVehicleSystemHandle {
  private vehicles: CapytorioVehicleState[] = [];
  private vehicleById: Map<number, CapytorioVehicleState> = new Map();
  private embarkedVehicleId: number | null = null;
  private nextVehicleId = 1;

  // Preallocated runtime maps (never allocated per-frame inside step())
  private spiderIkById: Map<number, CapytronIkRuntime> = new Map();
  private beeportCooldownById: Map<number, number> = new Map();

  // =========================================================================
  // Vehicle Lifecycle & Queries
  // =========================================================================

  public placeVehicle(
    kind: CapytorioVehicleKind,
    lx: number,
    lz: number,
    yaw = 0,
    quality?: CapytorioQualityId
  ): CapytorioVehicleState | null {
    const profile = VEHICLE_PROFILES[kind];
    if (!profile || !isSafeVehicleCoord(lx, lz)) return null;

    const cleanYaw = Number.isFinite(yaw) ? wrapAngleRad(yaw) : 0;
    const normQuality = normalizeCapytorioQuality(quality);
    const dims = getQualityEquipmentGridDimensions(kind, normQuality);
    const id = this.nextVehicleId++;
    const vehicle: CapytorioVehicleState = {
      id,
      kind,
      ...(normQuality !== 'normal' ? { quality: normQuality } : {}),
      lx,
      ly: profile.hoverHeightMeters,
      lz,
      yaw: cleanYaw,
      turretYaw: cleanYaw,
      speedMps: 0,
      fuelInventory: {},
      activeFuelId: null,
      fuelEnergyRemainingMj: 0,
      ammoInventory: {},
      selectedWeaponIndex: 0,
      fireCooldownSec: 0,
      autoFireEnabled: true,
      trunkInventory: {},
      equipmentGridWidth: dims.width,
      equipmentGridHeight: dims.height,
      equipmentModules: [],
      batteryEnergyMj: 0,
      waypoints: [],
    };

    if (kind === 'capytron') {
      this.initCapytronIk(vehicle);
    }

    this.vehicles.push(vehicle);
    this.vehicleById.set(vehicle.id, vehicle);
    return vehicle;
  }

  public removeVehicle(id: number): boolean {
    const idx = this.vehicles.findIndex((v) => v.id === id);
    if (idx < 0) return false;
    this.vehicles.splice(idx, 1);
    this.vehicleById.delete(id);
    this.spiderIkById.delete(id);
    this.beeportCooldownById.delete(id);
    if (this.embarkedVehicleId === id) {
      this.embarkedVehicleId = null;
    }
    return true;
  }

  public getVehicleById(id: number): CapytorioVehicleState | null {
    return this.vehicleById.get(id) ?? null;
  }

  public getVehicleAt(lx: number, lz: number, radiusMeters = 3.5): CapytorioVehicleState | null {
    const rSq = radiusMeters * radiusMeters;
    let best: CapytorioVehicleState | null = null;
    let bestDistSq = rSq;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const dx = v.lx - lx;
      const dz = v.lz - lz;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = v;
      }
    }
    return best;
  }

  public getAllVehicles(): readonly CapytorioVehicleState[] {
    return this.vehicles;
  }

  // =========================================================================
  // Explicit Boarding & Safe Disembark
  // =========================================================================

  public canBoard(vehicleId: number, heroLx: number, heroLz: number): boolean {
    if (this.embarkedVehicleId !== null) return false;
    if (!Number.isFinite(heroLx) || !Number.isFinite(heroLz)) return false;
    const v = this.vehicleById.get(vehicleId);
    if (!v) return false;
    const dx = v.lx - heroLx;
    const dz = v.lz - heroLz;
    return dx * dx + dz * dz <= CAPYTORIO_VEHICLE_BOARD_RADIUS_METERS * CAPYTORIO_VEHICLE_BOARD_RADIUS_METERS;
  }

  public embark(vehicleId: number, heroLx: number, heroLz: number): boolean {
    if (!this.canBoard(vehicleId, heroLx, heroLz)) return false;
    this.embarkedVehicleId = vehicleId;
    return true;
  }

  public disembark(ctx: {
    isTileWater: (gx: number, gz: number) => boolean;
    isTileSolidBuilding: (gx: number, gz: number) => boolean;
  }): { lx: number; lz: number } | null {
    if (this.embarkedVehicleId === null) return null;
    const v = this.vehicleById.get(this.embarkedVehicleId);
    if (!v) {
      this.embarkedVehicleId = null;
      return null;
    }

    const baseGx = Math.round(v.lx / CAPYTORIO_TILE_SIZE);
    const baseGz = Math.round(v.lz / CAPYTORIO_TILE_SIZE);

    let exitGx: number | null = null;
    let exitGz = 0;

    // Search expanding rings 1..6 tiles for nearest dry walkable exit tile BEFORE disembarking
    for (let radius = 1; radius <= 6 && exitGx === null; radius++) {
      for (let ox = -radius; ox <= radius && exitGx === null; ox++) {
        for (let oz = -radius; oz <= radius; oz++) {
          if (Math.abs(ox) !== radius && Math.abs(oz) !== radius) continue;
          const gx = baseGx + ox;
          const gz = baseGz + oz;
          if (!ctx.isTileWater(gx, gz) && !ctx.isTileSolidBuilding(gx, gz)) {
            exitGx = gx;
            exitGz = gz;
            break;
          }
        }
      }
    }

    // Fallback to center tile only if dry & walkable
    if (exitGx === null && !ctx.isTileWater(baseGx, baseGz) && !ctx.isTileSolidBuilding(baseGx, baseGz)) {
      exitGx = baseGx;
      exitGz = baseGz;
    }

    // No safe dry walkable tile found — keep player embarked and vehicle state intact
    if (exitGx === null) {
      return null;
    }

    this.embarkedVehicleId = null;
    // Decelerate manual ground vehicle cleanly on exit
    if (v.kind !== 'capytron' || v.waypoints.length === 0) {
      v.speedMps = 0;
    }
    return {
      lx: exitGx * CAPYTORIO_TILE_SIZE,
      lz: exitGz * CAPYTORIO_TILE_SIZE,
    };
  }

  public getEmbarkedVehicle(): CapytorioVehicleState | null {
    if (this.embarkedVehicleId === null) return null;
    return this.vehicleById.get(this.embarkedVehicleId) ?? null;
  }

  // =========================================================================
  // Weapons Toggle & Capytron Waypoints
  // =========================================================================

  public setAutoFire(vehicleId: number, enabled: boolean): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v) return false;
    v.autoFireEnabled = Boolean(enabled);
    return true;
  }

  public setSelectedWeaponIndex(vehicleId: number, weaponIndex: number): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v || !Number.isFinite(weaponIndex)) return false;
    const profile = VEHICLE_PROFILES[v.kind];
    const count = Math.max(1, profile.weaponCount);
    const normalized = ((Math.floor(weaponIndex) % count) + count) % count;
    v.selectedWeaponIndex = normalized;
    return true;
  }

  public cycleSelectedWeapon(vehicleId: number): number {
    const v = this.vehicleById.get(vehicleId);
    if (!v) return 0;
    const profile = VEHICLE_PROFILES[v.kind];
    const count = Math.max(1, profile.weaponCount);
    v.selectedWeaponIndex = (v.selectedWeaponIndex + 1) % count;
    return v.selectedWeaponIndex;
  }

  public addCapytronWaypoint(vehicleId: number, lx: number, lz: number): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v || v.kind !== 'capytron' || !isSafeVehicleCoord(lx, lz)) {
      return false;
    }
    v.waypoints.push({ lx, lz });
    return true;
  }

  public clearCapytronWaypoints(vehicleId: number): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v || v.kind !== 'capytron') return false;
    v.waypoints.length = 0;
    return true;
  }

  public setVehicleLogisticRequests(
    vehicleId: number,
    requests: ReadonlyArray<CapytorioVehicleLogisticRequest>
  ): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v || v.kind !== 'capytron') return false;
    const clean = sanitizeVehicleLogisticRequests(requests);
    v.logisticRequests = clean;
    return true;
  }

  public insertFuel(vehicleId: number, itemId: CapytorioItemId, count: number): number {
    if (!Number.isFinite(count) || count <= 0 || !isCapytorioChemicalFuelItem(itemId)) return 0;
    const v = this.vehicleById.get(vehicleId);
    if (!v) return 0;
    const profile = VEHICLE_PROFILES[v.kind];
    if (!profile.needsFuel || profile.fuelSlots <= 0) return 0;
    const stackSize = Math.max(1, getCapytorioItemStackSize(itemId));
    const maxCap = profile.fuelSlots * stackSize;
    let used = 0;
    for (const k in v.fuelInventory) {
      used += v.fuelInventory[k as CapytorioItemId] ?? 0;
    }
    const toInsert = Math.min(Math.floor(count), Math.max(0, maxCap - used));
    if (toInsert <= 0) return 0;
    v.fuelInventory[itemId] = (v.fuelInventory[itemId] ?? 0) + toInsert;
    return toInsert;
  }

  public insertAmmo(vehicleId: number, itemId: CapytorioItemId, count: number): number {
    if (!Number.isFinite(count) || count <= 0) return 0;
    const v = this.vehicleById.get(vehicleId);
    if (!v) return 0;
    const validForVehicle =
      v.kind === 'car'
        ? itemId === 'firearm_magazine' ||
          itemId === 'piercing_rounds_magazine' ||
          itemId === 'uranium_rounds_magazine'
        : v.kind === 'tank'
          ? itemId === 'cannon_shell' ||
            itemId === 'explosive_cannon_shell' ||
            itemId === 'uranium_cannon_shell' ||
            itemId === 'explosive_uranium_cannon_shell' ||
            itemId === 'flamethrower_ammo' ||
            itemId === 'firearm_magazine' ||
            itemId === 'piercing_rounds_magazine' ||
            itemId === 'uranium_rounds_magazine'
          : itemId === 'rocket' || itemId === 'explosive_rocket' || itemId === 'atomic_bomb';
    if (!validForVehicle) return 0;
    const cur = v.ammoInventory[itemId] ?? 0;
    const maxCap = Math.max(100, getCapytorioItemStackSize(itemId) * 2);
    const toInsert = Math.min(Math.floor(count), Math.max(0, maxCap - cur));
    if (toInsert <= 0) return 0;
    v.ammoInventory[itemId] = cur + toInsert;
    return toInsert;
  }

  public addEquipment(
    vehicleId: number,
    itemId: CapytorioItemId,
    gridX?: number,
    gridY?: number,
    quality?: CapytorioQualityId
  ): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v) return false;
    return addVehicleEquipmentModule(v, itemId, gridX, gridY, quality) !== null;
  }

  public removeEquipment(vehicleId: number, equipmentIndex: number): CapytorioItemId | null {
    const v = this.vehicleById.get(vehicleId);
    if (
      !v ||
      !Number.isInteger(equipmentIndex) ||
      equipmentIndex < 0 ||
      equipmentIndex >= v.equipmentModules.length
    ) {
      return null;
    }
    const [removed] = v.equipmentModules.splice(equipmentIndex, 1);
    return removed ? removed.moduleId : null;
  }

  public getEquipmentStats(vehicleId: number): {
    speedBonusMult: number;
    beeportRadiusTiles: number;
    beeportCount: number;
    beeportBots: number;
    powerGenKw: number;
    batteryCapKj: number;
    shieldHp: number;
    nightVisionActive: boolean;
    personalLaserCount: number;
    dischargeDefenseCount: number;
    dischargeDefenseRadiusMeters: number;
    dischargeDefenseDamage: number;
  } {
    const v = this.vehicleById.get(vehicleId);
    if (!v) {
      return {
        speedBonusMult: 1.0,
        beeportRadiusTiles: 0,
        beeportCount: 0,
        beeportBots: 0,
        powerGenKw: 0,
        batteryCapKj: 0,
        shieldHp: 0,
        nightVisionActive: false,
        personalLaserCount: 0,
        dischargeDefenseCount: 0,
        dischargeDefenseRadiusMeters: 0,
        dischargeDefenseDamage: 0,
      };
    }
    computeVehicleEquipmentStatsInto(v, SCRATCH_STATS);
    let beeportCount = 0;
    for (let i = 0; i < v.equipmentModules.length; i++) {
      const modId = v.equipmentModules[i].moduleId;
      if (modId === 'personal_beeport_equipment' || modId === 'personal_beeport_mk2_equipment') {
        beeportCount++;
      }
    }
    return {
      speedBonusMult: SCRATCH_STATS.speedMultiplier,
      beeportRadiusTiles: SCRATCH_STATS.beeportRadiusTiles,
      beeportCount,
      beeportBots: SCRATCH_STATS.beeportBots,
      powerGenKw: SCRATCH_STATS.powerGenKw,
      batteryCapKj: Math.round(SCRATCH_STATS.batteryCapacityMj * 1000),
      shieldHp: SCRATCH_STATS.shieldHp,
      nightVisionActive: SCRATCH_STATS.nightVisionActive,
      personalLaserCount: SCRATCH_STATS.personalLaserCount,
      dischargeDefenseCount: SCRATCH_STATS.dischargeDefenseCount,
      dischargeDefenseRadiusMeters: SCRATCH_STATS.dischargeDefenseRadiusMeters,
      dischargeDefenseDamage: SCRATCH_STATS.dischargeDefenseDamage,
    };
  }

  public isVehicleNightVisionActive(vehicleId: number): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v || v.equipmentModules.length === 0) return false;
    computeVehicleEquipmentStatsInto(v, SCRATCH_STATS);
    return SCRATCH_STATS.nightVisionActive;
  }

  // =========================================================================
  // Simulation Step (ZERO per-frame heap allocations!)
  // =========================================================================

  public step(dt: number, ctx: CapytorioVehicleStepContext): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const clampedDt = dt > 0.25 ? 0.25 : dt;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const profile = VEHICLE_PROFILES[v.kind];
      const isEmbarked = this.embarkedVehicleId === v.id;

      // 1. Cooldown tick
      if (v.fireCooldownSec > 0) {
        v.fireCooldownSec = Math.max(0, v.fireCooldownSec - clampedDt);
      }

      // 2. Equipment grid power, battery & Personal Beeport pulse
      computeVehicleEquipmentStatsInto(v, SCRATCH_STATS);
      if (SCRATCH_STATS.batteryCapacityMj > 0 || SCRATCH_STATS.powerGenKw > 0) {
        const netMw = (SCRATCH_STATS.powerGenKw - SCRATCH_STATS.powerDrawKw) * 0.001;
        const cap = Math.max(0.5, SCRATCH_STATS.batteryCapacityMj);
        v.batteryEnergyMj = Math.max(0, Math.min(cap, v.batteryEnergyMj + netMw * clampedDt));
      }
      if (SCRATCH_STATS.beeportRadiusTiles > 0 && ctx.onVehicleBeeportPulse) {
        const nextCd = (this.beeportCooldownById.get(v.id) ?? 0) - clampedDt;
        if (nextCd <= 0) {
          this.beeportCooldownById.set(v.id, 0.5);
          ctx.onVehicleBeeportPulse(
            v.id,
            v.lx,
            v.lz,
            SCRATCH_STATS.beeportRadiusTiles,
            SCRATCH_STATS.beeportBots
          );
        } else {
          this.beeportCooldownById.set(v.id, nextCd);
        }
      }

      // 3. Kinematics per vehicle type
      if (v.kind === 'car') {
        this.stepCarKinematics(v, profile, isEmbarked ? ctx.moveX : 0, isEmbarked ? ctx.moveZ : 0, clampedDt, ctx);
      } else if (v.kind === 'tank') {
        this.stepTankKinematics(v, profile, isEmbarked ? ctx.moveX : 0, isEmbarked ? ctx.moveZ : 0, clampedDt, ctx);
      } else {
        this.stepCapytronKinematics(v, profile, isEmbarked, ctx.moveX, ctx.moveZ, clampedDt, SCRATCH_STATS.speedMultiplier);
      }

      // 4. Dual Auto-Target + Manual Firing
      if (v.fireCooldownSec <= 0) {
        if (isEmbarked && ctx.fireHeld) {
          this.tryFireVehicleWeapon(v, ctx, true);
        } else if (v.autoFireEnabled && (isEmbarked || v.kind === 'capytron')) {
          this.tryFireVehicleWeapon(v, ctx, false);
        }
      }
    }
  }

  public fireManual(ctx: CapytorioVehicleStepContext): boolean {
    const v = this.getEmbarkedVehicle();
    if (!v || v.fireCooldownSec > 0) return false;
    return this.tryFireVehicleWeapon(v, ctx, true);
  }

  // =========================================================================
  // Persistence & Lifecycle
  // =========================================================================

  public serialize(): CapytorioVehiclesSerializedData {
    return {
      vehicles: this.vehicles.map(cloneVehicleForSerialize),
      embarkedVehicleId: this.embarkedVehicleId,
      nextVehicleId: this.nextVehicleId,
    };
  }

  public hydrate(data: CapytorioVehiclesSerializedData | null | undefined): void {
    this.reset();
    if (!data || typeof data !== 'object') return;

    let nextAllocId = 1;
    if (Array.isArray(data.vehicles)) {
      for (let i = 0; i < data.vehicles.length; i++) {
        const raw = data.vehicles[i];
        if (!raw || typeof raw !== 'object' || !isSafeVehicleCoord(raw.lx, raw.lz)) {
          continue;
        }
        const kind: CapytorioVehicleKind =
          raw.kind === 'tank' || raw.kind === 'capytron' ? raw.kind : 'car';
        const profile = VEHICLE_PROFILES[kind];
        const maxHydratedSpeed = profile.topSpeedMps * 3;
        const flooredId =
          typeof raw.id === 'number' && Number.isFinite(raw.id) ? Math.floor(raw.id) : 0;
        let id: number;
        if (flooredId >= 1 && flooredId <= MAX_SAFE_VEHICLE_ID && !this.vehicleById.has(flooredId)) {
          id = flooredId;
          if (id >= nextAllocId) nextAllocId = id + 1;
        } else {
          while (this.vehicleById.has(nextAllocId)) {
            nextAllocId++;
          }
          id = nextAllocId++;
        }

        const hydratedQuality =
          isCapytorioQualityId(raw.quality) && raw.quality !== 'normal' ? raw.quality : undefined;
        const dims = getQualityEquipmentGridDimensions(kind, hydratedQuality);
        const hydratedRequests =
          kind === 'capytron' ? sanitizeVehicleLogisticRequests(raw.logisticRequests) : undefined;

        const v: CapytorioVehicleState = {
          id,
          kind,
          ...(hydratedQuality ? { quality: hydratedQuality } : {}),
          lx: raw.lx,
          ly: Number.isFinite(raw.ly)
            ? Math.max(0, Math.min(100, raw.ly))
            : profile.hoverHeightMeters,
          lz: raw.lz,
          yaw: Number.isFinite(raw.yaw) ? wrapAngleRad(raw.yaw) : 0,
          turretYaw: Number.isFinite(raw.turretYaw) ? wrapAngleRad(raw.turretYaw) : 0,
          speedMps: Number.isFinite(raw.speedMps)
            ? Math.max(-maxHydratedSpeed, Math.min(maxHydratedSpeed, raw.speedMps))
            : 0,
          fuelInventory: sanitizeVehicleInventory(raw.fuelInventory),
          activeFuelId: typeof raw.activeFuelId === 'string' ? raw.activeFuelId : null,
          fuelEnergyRemainingMj:
            Number.isFinite(raw.fuelEnergyRemainingMj) && raw.fuelEnergyRemainingMj >= 0
              ? raw.fuelEnergyRemainingMj
              : 0,
          ammoInventory: sanitizeVehicleInventory(raw.ammoInventory),
          selectedWeaponIndex:
            Number.isFinite(raw.selectedWeaponIndex) && raw.selectedWeaponIndex >= 0
              ? Math.floor(raw.selectedWeaponIndex) % profile.weaponCount
              : 0,
          fireCooldownSec:
            Number.isFinite(raw.fireCooldownSec) && raw.fireCooldownSec >= 0
              ? raw.fireCooldownSec
              : 0,
          autoFireEnabled: raw.autoFireEnabled !== false,
          trunkInventory: sanitizeVehicleInventory(raw.trunkInventory),
          equipmentGridWidth: dims.width,
          equipmentGridHeight: dims.height,
          equipmentModules: [],
          batteryEnergyMj:
            Number.isFinite(raw.batteryEnergyMj) && raw.batteryEnergyMj >= 0
              ? raw.batteryEnergyMj
              : 0,
          ...(hydratedRequests ? { logisticRequests: hydratedRequests } : {}),
          waypoints: Array.isArray(raw.waypoints)
            ? raw.waypoints
                .filter(
                  (wp) =>
                    wp &&
                    typeof wp === 'object' &&
                    isSafeVehicleCoord(wp.lx, wp.lz)
                )
                .map((wp) => ({ lx: wp.lx, lz: wp.lz }))
            : [],
        };

        if (Array.isArray(raw.equipmentModules) && dims.width > 0 && dims.height > 0) {
          const seenModuleIds = new Set<string>();
          for (let j = 0; j < raw.equipmentModules.length; j++) {
            const m = raw.equipmentModules[j];
            if (!m || typeof m !== 'object' || typeof m.moduleId !== 'string') continue;
            const spec = VEHICLE_EQUIPMENT_SPECS[m.moduleId];
            if (!spec) continue;
            if (
              !Number.isFinite(m.x) ||
              !Number.isFinite(m.y) ||
              !Number.isFinite(m.w) ||
              !Number.isFinite(m.h)
            ) {
              continue;
            }
            const mx = Math.floor(m.x);
            const my = Math.floor(m.y);
            const mw = Math.floor(m.w);
            const mh = Math.floor(m.h);
            if (mw < 1 || mh < 1) continue;
            if (!canPlaceVehicleEquipmentAt(v, spec.moduleId, mx, my)) continue;
            const modId =
              typeof m.id === 'string' && m.id.length > 0 && !seenModuleIds.has(m.id)
                ? m.id
                : nextUniqueVehicleEquipmentId(v, spec.moduleId);
            seenModuleIds.add(modId);
            const modQ =
              isCapytorioQualityId(m.quality) && m.quality !== 'normal' ? m.quality : undefined;
            v.equipmentModules.push({
              id: modId,
              moduleId: spec.moduleId,
              x: mx,
              y: my,
              w: spec.w,
              h: spec.h,
              ...(modQ ? { quality: modQ } : {}),
            });
          }
        }

        if (kind === 'capytron') {
          this.initCapytronIk(v);
        }

        this.vehicles.push(v);
        this.vehicleById.set(v.id, v);
      }
    }

    const declaredNext =
      typeof data.nextVehicleId === 'number' && Number.isFinite(data.nextVehicleId)
        ? Math.floor(data.nextVehicleId)
        : 1;
    const boundedDeclaredNext =
      declaredNext >= 1 && declaredNext <= MAX_SAFE_VEHICLE_ID ? declaredNext : 1;
    this.nextVehicleId = Math.max(nextAllocId, boundedDeclaredNext);

    if (typeof data.embarkedVehicleId === 'number' && this.vehicleById.has(data.embarkedVehicleId)) {
      this.embarkedVehicleId = data.embarkedVehicleId;
    } else {
      this.embarkedVehicleId = null;
    }
  }

  public reset(): void {
    this.vehicles = [];
    this.vehicleById.clear();
    this.spiderIkById.clear();
    this.beeportCooldownById.clear();
    this.embarkedVehicleId = null;
    this.nextVehicleId = 1;
  }

  public getSnapshot(): CapytorioVehicleSystemSnapshot {
    const embarked = this.getEmbarkedVehicle();
    let fuelPct = 1.0;
    if (embarked) {
      const profile = VEHICLE_PROFILES[embarked.kind];
      if (profile.needsFuel) {
        const activeMax = embarked.activeFuelId ? getCapytorioFuelEnergyMj(embarked.activeFuelId) : 0;
        let hasReserve = false;
        for (const k in embarked.fuelInventory) {
          if ((embarked.fuelInventory[k as CapytorioItemId] ?? 0) > 0) {
            hasReserve = true;
            break;
          }
        }
        if (activeMax > 0) {
          fuelPct = Math.max(0, Math.min(1, embarked.fuelEnergyRemainingMj / activeMax));
        } else {
          fuelPct = hasReserve ? 1.0 : 0.0;
        }
      }
    }
    return {
      vehicleCount: this.vehicles.length,
      embarkedVehicleId: embarked ? embarked.id : null,
      embarkedVehicleKind: embarked ? embarked.kind : null,
      embarkedSpeedMps: embarked ? embarked.speedMps : 0,
      embarkedFuelPct: embarked ? fuelPct : 0,
      embarkedAutoFire: embarked ? embarked.autoFireEnabled : false,
      embarkedWaypointCount: embarked ? embarked.waypoints.length : 0,
    };
  }

  // =========================================================================
  // Internal Vehicle Kinematics & Fuel
  // =========================================================================

  private ensureVehicleFuel(v: CapytorioVehicleState, powerMw: number, dt: number, freeBuildMode?: boolean): boolean {
    if (powerMw <= 0 || freeBuildMode) return true;
    const needed = powerMw * dt;
    if (v.fuelEnergyRemainingMj <= 0) {
      for (let i = 0; i < CAPYTORIO_FUEL_PRIORITY_ORDER.length; i++) {
        const fuelId = CAPYTORIO_FUEL_PRIORITY_ORDER[i];
        if (!isCapytorioChemicalFuelItem(fuelId)) continue;
        const count = v.fuelInventory[fuelId] ?? 0;
        if (count > 0) {
          const mj = getCapytorioFuelEnergyMj(fuelId);
          if (mj > 0) {
            if (count <= 1) delete v.fuelInventory[fuelId];
            else v.fuelInventory[fuelId] = count - 1;
            v.activeFuelId = fuelId;
            v.fuelEnergyRemainingMj = mj;
            break;
          }
        }
      }
    }
    if (v.fuelEnergyRemainingMj <= 0) return false;
    v.fuelEnergyRemainingMj = Math.max(0, v.fuelEnergyRemainingMj - needed);
    return true;
  }

  private stepCarKinematics(
    v: CapytorioVehicleState,
    profile: VehicleProfileSpec,
    moveX: number,
    moveZ: number,
    dt: number,
    ctx: CapytorioVehicleStepContext
  ): void {
    const inputMag = Math.hypot(moveX, moveZ);
    const fx = -Math.sin(v.yaw);
    const fz = -Math.cos(v.yaw);

    const roadSpeedMult = ctx.getGroundSpeedMultiplierAt
      ? Math.max(0.5, Math.min(2.5, ctx.getGroundSpeedMultiplierAt(v.lx, v.lz)))
      : 1.0;
    const effectiveTopSpeed = profile.topSpeedMps * roadSpeedMult;

    if (inputMag > 0.05 && Number.isFinite(inputMag)) {
      const hasFuel = this.ensureVehicleFuel(v, profile.powerMw, dt, ctx.freeBuildMode);
      if (hasFuel) {
        const desiredYaw = Math.atan2(-moveX, -moveZ);
        const forwardDot = (moveX * fx + moveZ * fz) / inputMag;
        const reversingIntent =
          forwardDot < -0.65 ||
          (v.speedMps < -0.25 && forwardDot < -0.2);

        // Ackermann throttle: brake strongly when opposing current travel direction, then accelerate
        if (reversingIntent) {
          const decel = v.speedMps > 0 ? profile.brakeMps2 : profile.accelMps2 * 0.7 * roadSpeedMult;
          v.speedMps = Math.max(-effectiveTopSpeed * 0.45, v.speedMps - decel * dt);
        } else {
          const accel = v.speedMps < 0 ? profile.brakeMps2 : profile.accelMps2 * roadSpeedMult * Math.min(1, inputMag);
          v.speedMps = Math.min(effectiveTopSpeed, v.speedMps + accel * dt);
        }

        // Ackermann steering: yaw rate is strictly proportional to linear speed (zero pivot at rest).
        // Compare desired direction against active travel heading (v.yaw forward, v.yaw + PI reversing).
        const travelYaw = reversingIntent ? v.yaw + Math.PI : v.yaw;
        const steeringError = wrapAngleRad(desiredYaw - travelYaw);
        const speedFactor = Math.min(1.0, Math.abs(v.speedMps) / 3.5);
        const maxTurn = 2.4 * speedFactor * dt;
        const deltaYaw = Math.max(-maxTurn, Math.min(maxTurn, steeringError));
        v.yaw = wrapAngleRad(v.yaw + deltaYaw);
      } else {
        this.applyBraking(v, profile.brakeMps2 * 0.5, dt);
      }
    } else {
      this.applyBraking(v, profile.brakeMps2 * 0.65, dt);
    }

    if (!Number.isFinite(v.speedMps)) {
      v.speedMps = 0;
    } else {
      const maxSpeed = profile.topSpeedMps * 3;
      if (v.speedMps > maxSpeed) v.speedMps = maxSpeed;
      else if (v.speedMps < -maxSpeed) v.speedMps = -maxSpeed;
    }
    v.lx = clampVehicleCoord(v.lx);
    v.lz = clampVehicleCoord(v.lz);
    const nextFx = -Math.sin(v.yaw);
    const nextFz = -Math.cos(v.yaw);
    const nextLx = v.lx + nextFx * v.speedMps * dt;
    const nextLz = v.lz + nextFz * v.speedMps * dt;

    if (this.isGroundVehicleBlockedAt(nextLx, nextLz, profile.bodyRadiusMeters, false, v, ctx)) {
      // Soft non-lethal stop with zero building damage
      v.speedMps = 0;
    } else {
      v.lx = clampVehicleCoord(nextLx);
      v.lz = clampVehicleCoord(nextLz);
    }
    v.ly = 0;
    if (v.fireCooldownSec <= 0 && !v.autoFireEnabled) {
      v.turretYaw = v.yaw;
    }
  }

  private stepTankKinematics(
    v: CapytorioVehicleState,
    profile: VehicleProfileSpec,
    moveX: number,
    moveZ: number,
    dt: number,
    ctx: CapytorioVehicleStepContext
  ): void {
    const roadSpeedMult = ctx.getGroundSpeedMultiplierAt
      ? Math.max(0.5, Math.min(2.5, ctx.getGroundSpeedMultiplierAt(v.lx, v.lz)))
      : 1.0;
    const effectiveTopSpeed = profile.topSpeedMps * roadSpeedMult;
    const inputMag = Math.hypot(moveX, moveZ);
    if (inputMag > 0.05 && Number.isFinite(inputMag)) {
      const hasFuel = this.ensureVehicleFuel(v, profile.powerMw, dt, ctx.freeBuildMode);
      if (hasFuel) {
        // Pivot-in-place tracked steering: turns smoothly even at speedMps === 0!
        const desiredYaw = Math.atan2(-moveX, -moveZ);
        const yawDiff = wrapAngleRad(desiredYaw - v.yaw);
        const maxPivot = 2.2 * dt;
        const deltaYaw = Math.max(-maxPivot, Math.min(maxPivot, yawDiff));
        v.yaw = wrapAngleRad(v.yaw + deltaYaw);

        const alignment = Math.max(0.25, Math.cos(yawDiff));
        v.speedMps = Math.min(
          effectiveTopSpeed,
          v.speedMps + profile.accelMps2 * roadSpeedMult * Math.min(1, inputMag) * alignment * dt
        );
      } else {
        this.applyBraking(v, profile.brakeMps2 * 0.6, dt);
      }
    } else {
      this.applyBraking(v, profile.brakeMps2 * 0.8, dt);
    }

    if (!Number.isFinite(v.speedMps)) {
      v.speedMps = 0;
    } else {
      const maxSpeed = profile.topSpeedMps * 3;
      if (v.speedMps > maxSpeed) v.speedMps = maxSpeed;
      else if (v.speedMps < -maxSpeed) v.speedMps = -maxSpeed;
    }
    v.lx = clampVehicleCoord(v.lx);
    v.lz = clampVehicleCoord(v.lz);
    const fx = -Math.sin(v.yaw);
    const fz = -Math.cos(v.yaw);
    const nextLx = v.lx + fx * v.speedMps * dt;
    const nextLz = v.lz + fz * v.speedMps * dt;

    if (this.isGroundVehicleBlockedAt(nextLx, nextLz, profile.bodyRadiusMeters, true, v, ctx)) {
      v.speedMps = 0;
    } else {
      v.lx = clampVehicleCoord(nextLx);
      v.lz = clampVehicleCoord(nextLz);
    }
    v.ly = 0;
  }

  private stepCapytronKinematics(
    v: CapytorioVehicleState,
    profile: VehicleProfileSpec,
    isEmbarked: boolean,
    moveX: number,
    moveZ: number,
    dt: number,
    speedMultiplier: number
  ): void {
    let ik = this.spiderIkById.get(v.id);
    if (!ik || !v.ikFootWorldCoords) {
      this.initCapytronIk(v);
      ik = this.spiderIkById.get(v.id)!;
    }

    const maxSpeed = profile.topSpeedMps * speedMultiplier;
    let targetVx = 0;
    let targetVz = 0;

    const manualMag = isEmbarked ? Math.hypot(moveX, moveZ) : 0;
    if (manualMag > 0.05 && Number.isFinite(manualMag)) {
      const clampedMag = Math.min(1, manualMag);
      targetVx = (moveX / manualMag) * clampedMag * maxSpeed;
      targetVz = (moveZ / manualMag) * clampedMag * maxSpeed;
    } else if (v.waypoints.length > 0) {
      // Autonomous Remote waypoint following (works even when unmanned!)
      const wp = v.waypoints[0];
      const dx = wp.lx - v.lx;
      const dz = wp.lz - v.lz;
      const dist = Math.hypot(dx, dz);
      if (!Number.isFinite(dist) || dist <= 1.25) {
        v.waypoints.shift();
      } else {
        const approachSpeed = Math.min(maxSpeed, Math.max(2.5, dist * 2.2));
        targetVx = (dx / dist) * approachSpeed;
        targetVz = (dz / dist) * approachSpeed;
      }
    }

    // Smooth omnidirectional velocity blending (zero turning radius!)
    const blend = Math.min(1, dt * 8.0);
    if (!Number.isFinite(ik.velX)) ik.velX = 0;
    if (!Number.isFinite(ik.velZ)) ik.velZ = 0;
    ik.velX += (targetVx - ik.velX) * blend;
    ik.velZ += (targetVz - ik.velZ) * blend;

    const rawNextLx = clampVehicleCoord(v.lx) + ik.velX * dt;
    const rawNextLz = clampVehicleCoord(v.lz) + ik.velZ * dt;
    const clampedNextLx = clampVehicleCoord(rawNextLx);
    const clampedNextLz = clampVehicleCoord(rawNextLz);
    if (clampedNextLx !== rawNextLx) ik.velX = 0;
    if (clampedNextLz !== rawNextLz) ik.velZ = 0;
    v.lx = clampedNextLx;
    v.lz = clampedNextLz;
    v.ly = profile.hoverHeightMeters;
    v.speedMps = Math.hypot(ik.velX, ik.velZ);

    if (v.speedMps > 0.25) {
      const desiredYaw = Math.atan2(-ik.velX, -ik.velZ);
      const diff = wrapAngleRad(desiredYaw - v.yaw);
      v.yaw = wrapAngleRad(v.yaw + diff * Math.min(1, dt * 6.5));
    }

    // Update 8-leg procedural IK foot targets IN-PLACE in preallocated Float32Array(24)
    this.updateCapytronLegIkInPlace(v, ik, dt);
  }

  private initCapytronIk(v: CapytorioVehicleState): void {
    if (!v.ikFootWorldCoords || v.ikFootWorldCoords.length !== CAPYTORIO_CAPYTRON_LEG_COUNT * 3) {
      v.ikFootWorldCoords = new Float32Array(CAPYTORIO_CAPYTRON_LEG_COUNT * 3);
    }
    const ik: CapytronIkRuntime = {
      startX: new Float32Array(CAPYTORIO_CAPYTRON_LEG_COUNT),
      startZ: new Float32Array(CAPYTORIO_CAPYTRON_LEG_COUNT),
      targetX: new Float32Array(CAPYTORIO_CAPYTRON_LEG_COUNT),
      targetZ: new Float32Array(CAPYTORIO_CAPYTRON_LEG_COUNT),
      stepProgress: new Float32Array(CAPYTORIO_CAPYTRON_LEG_COUNT),
      stepping: new Uint8Array(CAPYTORIO_CAPYTRON_LEG_COUNT),
      velX: 0,
      velZ: 0,
      initialized: false,
    };
    this.spiderIkById.set(v.id, ik);
    this.resetCapytronFootPlacements(v, ik);
  }

  private resetCapytronFootPlacements(v: CapytorioVehicleState, ik: CapytronIkRuntime): void {
    const coords = v.ikFootWorldCoords!;
    for (let leg = 0; leg < CAPYTORIO_CAPYTRON_LEG_COUNT; leg++) {
      const worldAngle = v.yaw + SPIDER_LEG_ANGLES[leg];
      const fx = v.lx - Math.sin(worldAngle) * SPIDER_LEG_STANCE_RADIUS;
      const fz = v.lz - Math.cos(worldAngle) * SPIDER_LEG_STANCE_RADIUS;
      ik.startX[leg] = fx;
      ik.startZ[leg] = fz;
      ik.targetX[leg] = fx;
      ik.targetZ[leg] = fz;
      ik.stepProgress[leg] = 1.0;
      ik.stepping[leg] = 0;
      const base = leg * 3;
      coords[base] = fx;
      coords[base + 1] = 0;
      coords[base + 2] = fz;
    }
    ik.initialized = true;
  }

  private updateCapytronLegIkInPlace(v: CapytorioVehicleState, ik: CapytronIkRuntime, dt: number): void {
    const coords = v.ikFootWorldCoords!;
    if (!ik.initialized) {
      this.resetCapytronFootPlacements(v, ik);
      return;
    }

    // Count currently airborne legs per alternating parity group (0 vs 1) for stable tetrapod gait
    let evenStepping = 0;
    let oddStepping = 0;
    for (let leg = 0; leg < CAPYTORIO_CAPYTRON_LEG_COUNT; leg++) {
      if (ik.stepping[leg] === 1) {
        if ((leg & 1) === 0) evenStepping++;
        else oddStepping++;
      }
    }

    const leadX = ik.velX * 0.16;
    const leadZ = ik.velZ * 0.16;

    for (let leg = 0; leg < CAPYTORIO_CAPYTRON_LEG_COUNT; leg++) {
      const base = leg * 3;
      const worldAngle = v.yaw + SPIDER_LEG_ANGLES[leg];
      const idealX = v.lx - Math.sin(worldAngle) * SPIDER_LEG_STANCE_RADIUS + leadX;
      const idealZ = v.lz - Math.cos(worldAngle) * SPIDER_LEG_STANCE_RADIUS + leadZ;

      if (ik.stepping[leg] === 1) {
        const nextP = ik.stepProgress[leg] + dt / SPIDER_LEG_STEP_DURATION_SEC;
        if (nextP >= 1.0) {
          ik.stepProgress[leg] = 1.0;
          ik.stepping[leg] = 0;
          coords[base] = ik.targetX[leg];
          coords[base + 1] = 0;
          coords[base + 2] = ik.targetZ[leg];
        } else {
          ik.stepProgress[leg] = nextP;
          // Smoothstep horizontal interpolation + sinusoidal vertical foot lift arc
          const s = nextP * nextP * (3 - 2 * nextP);
          coords[base] = ik.startX[leg] + (ik.targetX[leg] - ik.startX[leg]) * s;
          coords[base + 1] = Math.sin(nextP * Math.PI) * SPIDER_LEG_LIFT_HEIGHT;
          coords[base + 2] = ik.startZ[leg] + (ik.targetZ[leg] - ik.startZ[leg]) * s;
        }
      } else {
        const curX = coords[base];
        const curZ = coords[base + 2];
        const dx = idealX - curX;
        const dz = idealZ - curZ;
        const distSq = dx * dx + dz * dz;
        const oppositeAirborne = (leg & 1) === 0 ? oddStepping : evenStepping;

        if (distSq > SPIDER_LEG_STEP_TRIGGER_DIST_SQ && (oppositeAirborne === 0 || distSq > SPIDER_LEG_STEP_TRIGGER_DIST_SQ * 4.0)) {
          ik.startX[leg] = curX;
          ik.startZ[leg] = curZ;
          ik.targetX[leg] = idealX;
          ik.targetZ[leg] = idealZ;
          ik.stepProgress[leg] = 0;
          ik.stepping[leg] = 1;
          if ((leg & 1) === 0) evenStepping++;
          else oddStepping++;
        } else {
          coords[base + 1] = 0;
        }
      }
    }
  }

  private applyBraking(v: CapytorioVehicleState, brakeDecel: number, dt: number): void {
    if (v.speedMps > 0) {
      v.speedMps = Math.max(0, v.speedMps - brakeDecel * dt);
    } else if (v.speedMps < 0) {
      v.speedMps = Math.min(0, v.speedMps + brakeDecel * dt);
    }
  }

  private isGroundVehicleBlockedAt(
    lx: number,
    lz: number,
    radiusMeters: number,
    clearsTrees: boolean,
    vehicle: CapytorioVehicleState,
    ctx: CapytorioVehicleStepContext
  ): boolean {
    if (
      !Number.isFinite(lx) ||
      !Number.isFinite(lz) ||
      Math.abs(lx) > MAX_SAFE_VEHICLE_COORD_METERS ||
      Math.abs(lz) > MAX_SAFE_VEHICLE_COORD_METERS
    ) {
      return true;
    }
    const minGx = Math.floor((lx - radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    const maxGx = Math.floor((lx + radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    const minGz = Math.floor((lz - radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    const maxGz = Math.floor((lz + radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    if (
      !Number.isSafeInteger(minGx) ||
      !Number.isSafeInteger(maxGx) ||
      !Number.isSafeInteger(minGz) ||
      !Number.isSafeInteger(maxGz) ||
      maxGx - minGx > 64 ||
      maxGz - minGz > 64
    ) {
      return true;
    }

    // Pass 1: Verify entire footprint is clear of water, solid buildings, active cliffs, and (for Cars) standing wild trees
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        if (
          ctx.isTileWater(gx, gz) ||
          ctx.isTileSolidBuilding(gx, gz) ||
          (ctx.isTileCliff ? ctx.isTileCliff(gx, gz) : false) ||
          (!clearsTrees && ctx.hasTreeAt(gx, gz))
        ) {
          return true;
        }
      }
    }

    // Pass 2: Candidate move is unblocked — Tanks gently harvest wild trees in footprint
    if (clearsTrees) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          if (ctx.hasTreeAt(gx, gz) && ctx.harvestTreeAt(gx, gz)) {
            vehicle.trunkInventory.wood = (vehicle.trunkInventory.wood ?? 0) + 4;
          }
        }
      }
    }
    return false;
  }

  // =========================================================================
  // Weapon Resolution & Non-Lethal Firing
  // =========================================================================

  private tryFireVehicleWeapon(
    v: CapytorioVehicleState,
    ctx: CapytorioVehicleStepContext,
    allowBlindForward: boolean
  ): boolean {
    let rangeMeters = 18.0;
    let cooldownSec = 0.15;
    let rawDamage = 5;
    let damageType: 'physical' | 'fire' | 'explosion' = 'physical';
    let splashRadiusMeters = 0;
    let requiredAmmo: CapytorioItemId | null = null;

    if (v.kind === 'car') {
      rangeMeters = 18.0;
      cooldownSec = 0.15;
      damageType = 'physical';
      splashRadiusMeters = 0;
      for (let i = 0; i < SMG_AMMO_ORDER.length; i++) {
        const a = SMG_AMMO_ORDER[i];
        if ((v.ammoInventory[a] ?? 0) > 0) {
          requiredAmmo = a;
          rawDamage = getSmgAmmoDamage(a);
          break;
        }
      }
      if (!requiredAmmo && ctx.freeBuildMode) {
        rawDamage = 8;
      } else if (!requiredAmmo) {
        return false;
      }
    } else if (v.kind === 'tank') {
      if (v.selectedWeaponIndex === 1) {
        // Tank Flamethrower
        rangeMeters = 16.0;
        cooldownSec = 0.2;
        rawDamage = 18;
        damageType = 'fire';
        splashRadiusMeters = 2.5;
        requiredAmmo = 'flamethrower_ammo';
        if ((v.ammoInventory[requiredAmmo] ?? 0) <= 0 && !ctx.freeBuildMode) {
          return false;
        }
      } else if (v.selectedWeaponIndex === 2) {
        // Tank Machine Gun (SMG)
        rangeMeters = 18.0;
        cooldownSec = 0.12;
        damageType = 'physical';
        splashRadiusMeters = 0;
        for (let i = 0; i < SMG_AMMO_ORDER.length; i++) {
          const a = SMG_AMMO_ORDER[i];
          if ((v.ammoInventory[a] ?? 0) > 0) {
            requiredAmmo = a;
            rawDamage = getSmgAmmoDamage(a);
            break;
          }
        }
        if (!requiredAmmo && ctx.freeBuildMode) {
          rawDamage = 8;
        } else if (!requiredAmmo) {
          return false;
        }
      } else {
        // Tank Cannon (weapon index 0): supports standard, explosive, uranium, and explosive uranium shells
        rangeMeters = 30.0;
        cooldownSec = 1.5;
        for (let i = 0; i < CANNON_AMMO_ORDER.length; i++) {
          const a = CANNON_AMMO_ORDER[i];
          if ((v.ammoInventory[a] ?? 0) > 0) {
            requiredAmmo = a;
            break;
          }
        }
        if (!requiredAmmo) {
          if (!ctx.freeBuildMode) return false;
          requiredAmmo = 'cannon_shell';
        }
        if (requiredAmmo === 'explosive_uranium_cannon_shell') {
          rawDamage = 500;
          damageType = 'explosion';
          splashRadiusMeters = 4.25 * CAPYTORIO_TILE_SIZE;
        } else if (requiredAmmo === 'uranium_cannon_shell') {
          rawDamage = 400;
          damageType = 'physical';
          splashRadiusMeters = 4.0;
        } else if (requiredAmmo === 'explosive_cannon_shell') {
          rawDamage = 300;
          damageType = 'explosion';
          splashRadiusMeters = 4.0 * CAPYTORIO_TILE_SIZE;
        } else {
          rawDamage = 200;
          damageType = 'explosion';
          splashRadiusMeters = 4.0;
        }
      }
    } else {
      // Capytron 4-tube Rocket Launcher (explosive_rocket, rocket, atomic_bomb)
      rangeMeters = 36.0;
      cooldownSec = 0.6;
      damageType = 'explosion';
      for (let i = 0; i < ROCKET_AMMO_ORDER.length; i++) {
        const a = ROCKET_AMMO_ORDER[i];
        if ((v.ammoInventory[a] ?? 0) > 0) {
          requiredAmmo = a;
          break;
        }
      }
      if (!requiredAmmo) {
        if (!ctx.freeBuildMode) return false;
        requiredAmmo = 'rocket';
      }
      if (requiredAmmo === 'atomic_bomb') {
        rawDamage = 1200;
        splashRadiusMeters = 35 * CAPYTORIO_TILE_SIZE;
        cooldownSec = 2.0;
      } else if (requiredAmmo === 'explosive_rocket') {
        rawDamage = 180;
        splashRadiusMeters = 6.5 * CAPYTORIO_TILE_SIZE;
      } else {
        rawDamage = 120;
        splashRadiusMeters = 3.5;
      }
    }

    const target = ctx.findNearestDogTarget
      ? ctx.findNearestDogTarget(v.lx, v.lz, rangeMeters)
      : null;

    if (!target && !allowBlindForward) {
      return false;
    }

    let targetDogId: number | null = null;
    let targetLx: number;
    let targetLz: number;

    if (target) {
      targetDogId = target.dogId;
      targetLx = target.lx;
      targetLz = target.lz;
      v.turretYaw = Math.atan2(-(targetLx - v.lx), -(targetLz - v.lz));
    } else {
      v.turretYaw = v.yaw;
      targetLx = v.lx - Math.sin(v.turretYaw) * rangeMeters * 0.7;
      targetLz = v.lz - Math.cos(v.turretYaw) * rangeMeters * 0.7;
    }

    const ammoCategory =
      v.kind === 'car'
        ? 'bullet'
        : v.kind === 'tank'
          ? v.selectedWeaponIndex === 1
            ? 'flamethrower'
            : v.selectedWeaponIndex === 2
              ? 'bullet'
              : 'cannon_shell'
          : 'rocket';
    const techDmgMult = ctx.getWeaponDamageMultiplier?.(ammoCategory) ?? 1;
    const techSpdMult = Math.max(0.1, ctx.getWeaponSpeedMultiplier?.(ammoCategory) ?? 1);
    const scaledDamage = rawDamage * techDmgMult;
    const scaledCooldown = cooldownSec / techSpdMult;

    // Consume 1 ammo unless Free Build Mode
    if (!ctx.freeBuildMode && requiredAmmo) {
      const cur = v.ammoInventory[requiredAmmo] ?? 0;
      if (cur <= 1) delete v.ammoInventory[requiredAmmo];
      else v.ammoInventory[requiredAmmo] = cur - 1;
    }

    v.fireCooldownSec = scaledCooldown;
    ctx.onWeaponFire?.(
      v.id,
      v.kind,
      targetDogId,
      targetLx,
      targetLz,
      scaledDamage,
      damageType,
      splashRadiusMeters,
      requiredAmmo
    );
    return true;
  }
}
