/**
 * Unified Factorio 2.1.26 Equipment Grid Specification & Zero-Allocation Solver.
 *
 * Shared by Personal Armor grids (Modular 5x5, Power 7x7, Power MK2 10x10, Mech 10x12)
 * and Vehicle grids (Tank 6x8, Spidertron 10x6). Pure simulation module (zero Three.js,
 * zero React, zero per-frame allocations).
 */

import {
  getCapytorioQualityInfo,
  type CapytorioQualityId,
} from './CapytorioQualitySystem';

export type ArmorVariantId =
  | 'modular_armor'
  | 'power_armor'
  | 'power_armor_mk2'
  | 'mech_armor';

export type EquipmentItemId =
  | 'solar_panel_equipment'
  | 'fission_reactor_equipment'
  | 'fusion_reactor_equipment'
  | 'battery_equipment'
  | 'battery_mk2_equipment'
  | 'battery_mk3_equipment'
  | 'exoskeleton_equipment'
  | 'belt_immunity_equipment'
  | 'personal_roboport_equipment'
  | 'personal_roboport_mk2_equipment'
  | 'night_vision_equipment'
  | 'energy_shield_equipment'
  | 'energy_shield_mk2_equipment'
  | 'toolbelt_equipment'
  | 'personal_laser_defense_equipment'
  | 'discharge_defense_equipment';

export interface EquipmentItemSpec {
  readonly id: EquipmentItemId;
  readonly name: string;
  readonly shortLabel: string;
  readonly category: 'power' | 'battery' | 'mobility' | 'utility' | 'defense';
  readonly width: number;
  readonly height: number;
  readonly powerGenKw: number;
  readonly powerDrawKw: number;
  readonly batteryCapacityMj: number;
  readonly walkSpeedBonus: number;
  readonly beltImmunity: boolean;
  readonly roboportBots: number;
  readonly roboportRadius: number;
  readonly nightVision: boolean;
  readonly shieldHp: number;
  readonly shieldRechargeKw: number;
  readonly toolbeltBonusSlots: number;
  readonly laserRangeMeters: number;
  readonly laserDamage: number;
  readonly laserEnergyPerShotMj: number;
  readonly dischargeRadiusMeters: number;
  readonly dischargeEnergyPerPulseMj: number;
}

export const ARMOR_GRID_DIMENSIONS: Readonly<
  Record<ArmorVariantId, { readonly width: number; readonly height: number }>
> = Object.freeze({
  modular_armor: Object.freeze({ width: 5, height: 5 }),
  power_armor: Object.freeze({ width: 7, height: 7 }),
  power_armor_mk2: Object.freeze({ width: 10, height: 10 }),
  mech_armor: Object.freeze({ width: 10, height: 12 }),
});

export const ARMOR_VARIANT_IDS: readonly ArmorVariantId[] = Object.freeze([
  'modular_armor',
  'power_armor',
  'power_armor_mk2',
  'mech_armor',
]);

export const EQUIPMENT_GRID_SPECS: Readonly<Record<EquipmentItemId, EquipmentItemSpec>> =
  Object.freeze({
    solar_panel_equipment: Object.freeze({
      id: 'solar_panel_equipment',
      name: 'Portable solar panel',
      shortLabel: 'Solar',
      category: 'power',
      width: 1,
      height: 1,
      powerGenKw: 30,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    fission_reactor_equipment: Object.freeze({
      id: 'fission_reactor_equipment',
      name: 'Portable fission reactor',
      shortLabel: 'Fission',
      category: 'power',
      width: 4,
      height: 4,
      powerGenKw: 750,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    fusion_reactor_equipment: Object.freeze({
      id: 'fusion_reactor_equipment',
      name: 'Portable fusion reactor',
      shortLabel: 'Fusion',
      category: 'power',
      width: 4,
      height: 4,
      powerGenKw: 2500,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    battery_equipment: Object.freeze({
      id: 'battery_equipment',
      name: 'Personal battery',
      shortLabel: 'Bat MK1',
      category: 'battery',
      width: 1,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 20,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    battery_mk2_equipment: Object.freeze({
      id: 'battery_mk2_equipment',
      name: 'Personal battery MK2',
      shortLabel: 'Bat MK2',
      category: 'battery',
      width: 1,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 100,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    battery_mk3_equipment: Object.freeze({
      id: 'battery_mk3_equipment',
      name: 'Personal battery MK3',
      shortLabel: 'Bat MK3',
      category: 'battery',
      width: 1,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 250,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    exoskeleton_equipment: Object.freeze({
      id: 'exoskeleton_equipment',
      name: 'Exoskeleton',
      shortLabel: 'Exo',
      category: 'mobility',
      width: 2,
      height: 4,
      powerGenKw: 0,
      powerDrawKw: 200,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0.3,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    belt_immunity_equipment: Object.freeze({
      id: 'belt_immunity_equipment',
      name: 'Belt immunity equipment',
      shortLabel: 'Belt Imm.',
      category: 'mobility',
      width: 1,
      height: 1,
      powerGenKw: 0,
      powerDrawKw: 100,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: true,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    personal_roboport_equipment: Object.freeze({
      id: 'personal_roboport_equipment',
      name: 'Personal roboport',
      shortLabel: 'Robo MK1',
      category: 'utility',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 350,
      batteryCapacityMj: 35,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 10,
      roboportRadius: 15,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    personal_roboport_mk2_equipment: Object.freeze({
      id: 'personal_roboport_mk2_equipment',
      name: 'Personal roboport MK2',
      shortLabel: 'Robo MK2',
      category: 'utility',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 500,
      batteryCapacityMj: 35,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 25,
      roboportRadius: 20,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    night_vision_equipment: Object.freeze({
      id: 'night_vision_equipment',
      name: 'Nightvision',
      shortLabel: 'Night Vis',
      category: 'utility',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 10,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: true,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    toolbelt_equipment: Object.freeze({
      id: 'toolbelt_equipment',
      name: 'Toolbelt equipment',
      shortLabel: 'Toolbelt',
      category: 'utility',
      width: 3,
      height: 1,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 10,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    energy_shield_equipment: Object.freeze({
      id: 'energy_shield_equipment',
      name: 'Energy shield',
      shortLabel: 'Shield MK1',
      category: 'defense',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 50,
      shieldRechargeKw: 240,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    energy_shield_mk2_equipment: Object.freeze({
      id: 'energy_shield_mk2_equipment',
      name: 'Energy shield MK2',
      shortLabel: 'Shield MK2',
      category: 'defense',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 150,
      shieldRechargeKw: 360,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    personal_laser_defense_equipment: Object.freeze({
      id: 'personal_laser_defense_equipment',
      name: 'Personal laser defense',
      shortLabel: 'Laser Def',
      category: 'defense',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 0.22,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 15,
      laserDamage: 75,
      laserEnergyPerShotMj: 0.05,
      dischargeRadiusMeters: 0,
      dischargeEnergyPerPulseMj: 0,
    }),
    discharge_defense_equipment: Object.freeze({
      id: 'discharge_defense_equipment',
      name: 'Discharge defense',
      shortLabel: 'Discharge',
      category: 'defense',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 4.04,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
      nightVision: false,
      shieldHp: 0,
      shieldRechargeKw: 0,
      toolbeltBonusSlots: 0,
      laserRangeMeters: 0,
      laserDamage: 0,
      laserEnergyPerShotMj: 0,
      dischargeRadiusMeters: 8,
      dischargeEnergyPerPulseMj: 2.0,
    }),
  });

export const EQUIPMENT_GRID_MODULE_IDS: readonly EquipmentItemId[] = Object.freeze(
  Object.keys(EQUIPMENT_GRID_SPECS) as EquipmentItemId[]
);

export function isEquipmentItemId(value: string): value is EquipmentItemId {
  return Object.prototype.hasOwnProperty.call(EQUIPMENT_GRID_SPECS, value);
}

export interface PlacedEquipmentModule {
  id: EquipmentItemId;
  x: number;
  y: number;
  quality?: CapytorioQualityId;
}

export interface PersonalEquipmentGridState {
  armorId: ArmorVariantId | null;
  modules: PlacedEquipmentModule[];
  storedEnergyMj: number;
  shieldHp?: number;
}

export interface PersonalEquipmentGridEffects {
  gridWidth: number;
  gridHeight: number;
  powerGenKw: number;
  powerDrawKw: number;
  batteryCapacityMj: number;
  storedEnergyMj: number;
  walkSpeedMultiplier: number;
  beltImmunityActive: boolean;
  jetpackHoverActive?: boolean;
  personalRoboportBots: number;
  personalRoboportRadius: number;
  nightVisionActive?: boolean;
  maxShieldHp?: number;
  shieldHp?: number;
  toolbeltBonusSlots?: number;
  personalLaserCount?: number;
  personalLaserRangeMeters?: number;
  personalLaserDamage?: number;
  dischargeDefenseCount?: number;
  dischargeDefenseRadiusMeters?: number;
}

export function createEmptyPersonalEquipmentEffects(): PersonalEquipmentGridEffects {
  return {
    gridWidth: 0,
    gridHeight: 0,
    powerGenKw: 0,
    powerDrawKw: 0,
    batteryCapacityMj: 0,
    storedEnergyMj: 0,
    walkSpeedMultiplier: 1.0,
    beltImmunityActive: false,
    jetpackHoverActive: false,
    personalRoboportBots: 0,
    personalRoboportRadius: 0,
    nightVisionActive: false,
    maxShieldHp: 0,
    shieldHp: 0,
    toolbeltBonusSlots: 0,
    personalLaserCount: 0,
    personalLaserRangeMeters: 0,
    personalLaserDamage: 0,
    dischargeDefenseCount: 0,
    dischargeDefenseRadiusMeters: 0,
  };
}

export interface RectGridModuleLike {
  readonly x: number;
  readonly y: number;
  readonly w?: number;
  readonly h?: number;
  readonly id?: string;
  readonly moduleId?: string;
}

export function canPlaceEquipmentInRectGrid(
  gridWidth: number,
  gridHeight: number,
  modules: readonly RectGridModuleLike[],
  moduleId: EquipmentItemId,
  x: number,
  y: number
): boolean {
  const spec = EQUIPMENT_GRID_SPECS[moduleId];
  if (!spec) return false;
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (!(gridWidth > 0) || !(gridHeight > 0)) return false;
  if (x < 0 || y < 0 || x + spec.width > gridWidth || y + spec.height > gridHeight) {
    return false;
  }
  for (let i = 0; i < modules.length; i++) {
    const existing = modules[i];
    let exW = existing.w ?? 0;
    let exH = existing.h ?? 0;
    if (!(exW > 0) || !(exH > 0)) {
      const exId = existing.moduleId ?? existing.id ?? '';
      const exSpec = isEquipmentItemId(exId) ? EQUIPMENT_GRID_SPECS[exId] : undefined;
      if (!exSpec) continue;
      exW = exSpec.width;
      exH = exSpec.height;
    }
    const overlapX = x < existing.x + exW && x + spec.width > existing.x;
    const overlapY = y < existing.y + exH && y + spec.height > existing.y;
    if (overlapX && overlapY) return false;
  }
  return true;
}

export function findFirstFitInRectGrid(
  gridWidth: number,
  gridHeight: number,
  modules: readonly RectGridModuleLike[],
  moduleId: EquipmentItemId,
  outCoord?: { x: number; y: number }
): { x: number; y: number } | null {
  const spec = EQUIPMENT_GRID_SPECS[moduleId];
  if (!spec || gridWidth < spec.width || gridHeight < spec.height) return null;
  for (let gy = 0; gy <= gridHeight - spec.height; gy++) {
    for (let gx = 0; gx <= gridWidth - spec.width; gx++) {
      if (canPlaceEquipmentInRectGrid(gridWidth, gridHeight, modules, moduleId, gx, gy)) {
        if (outCoord) {
          outCoord.x = gx;
          outCoord.y = gy;
          return outCoord;
        }
        return { x: gx, y: gy };
      }
    }
  }
  return null;
}

export function canPlaceEquipmentInGrid(
  state: PersonalEquipmentGridState,
  moduleId: EquipmentItemId,
  x: number,
  y: number
): boolean {
  if (!state.armorId) return false;
  const dims = ARMOR_GRID_DIMENSIONS[state.armorId];
  if (!dims) return false;
  return canPlaceEquipmentInRectGrid(dims.width, dims.height, state.modules, moduleId, x, y);
}

export function stepPersonalEquipmentGrid(
  state: PersonalEquipmentGridState,
  dt: number,
  solarOutput01: number,
  out: PersonalEquipmentGridEffects
): PersonalEquipmentGridEffects {
  const dims = state.armorId ? ARMOR_GRID_DIMENSIONS[state.armorId] : null;
  out.gridWidth = dims ? dims.width : 0;
  out.gridHeight = dims ? dims.height : 0;
  out.powerGenKw = 0;
  out.powerDrawKw = 0;
  out.batteryCapacityMj = 0;
  out.walkSpeedMultiplier = 1.0;
  out.beltImmunityActive = false;
  out.jetpackHoverActive = state.armorId === 'mech_armor';
  out.personalRoboportBots = 0;
  out.personalRoboportRadius = 0;
  out.nightVisionActive = false;
  out.maxShieldHp = 0;
  out.shieldHp = 0;
  out.toolbeltBonusSlots = 0;
  out.personalLaserCount = 0;
  out.personalLaserRangeMeters = 0;
  out.personalLaserDamage = 0;
  out.dischargeDefenseCount = 0;
  out.dischargeDefenseRadiusMeters = 0;

  if (!dims) {
    state.storedEnergyMj = 0;
    state.shieldHp = 0;
    out.storedEnergyMj = 0;
    return out;
  }

  let rawWalkBonus = 0;
  let wantsBeltImmunity = state.armorId === 'mech_armor';
  let wantsNightVision = false;
  let maxRoboRadius = 0;
  let totalMaxShield = 0;
  let totalShieldRechargeKw = 0;
  let totalToolbeltSlots = 0;
  let laserCount = 0;
  let maxLaserRange = 0;
  let sumLaserDamage = 0;
  let dischargeCount = 0;
  let maxDischargeRadius = 0;

  for (let i = 0; i < state.modules.length; i++) {
    const mod = state.modules[i];
    const spec = EQUIPMENT_GRID_SPECS[mod.id];
    if (!spec) continue;
    const qMult = getCapytorioQualityInfo(mod.quality).statMultiplier;
    const gen =
      mod.id === 'solar_panel_equipment'
        ? spec.powerGenKw * Math.max(0, Math.min(1, solarOutput01)) * qMult
        : spec.powerGenKw * qMult;
    out.powerGenKw += gen;
    if (spec.roboportBots === 0) {
      out.powerDrawKw += spec.powerDrawKw;
    }
    out.batteryCapacityMj += spec.batteryCapacityMj * qMult;
    rawWalkBonus += spec.walkSpeedBonus * qMult;
    if (spec.beltImmunity) wantsBeltImmunity = true;
    if (spec.nightVision) wantsNightVision = true;
    if (spec.roboportBots > 0) {
      out.personalRoboportBots += Math.round(spec.roboportBots * qMult);
      const r = Math.round(spec.roboportRadius * Math.sqrt(qMult));
      if (r > maxRoboRadius) maxRoboRadius = r;
    }
    if (spec.shieldHp > 0) {
      totalMaxShield += Math.round(spec.shieldHp * qMult);
      totalShieldRechargeKw += spec.shieldRechargeKw * qMult;
    }
    if (spec.toolbeltBonusSlots > 0) {
      totalToolbeltSlots += Math.round(spec.toolbeltBonusSlots * qMult);
    }
    if (spec.laserRangeMeters > 0) {
      laserCount += 1;
      const r = spec.laserRangeMeters * Math.sqrt(qMult);
      if (r > maxLaserRange) maxLaserRange = r;
      sumLaserDamage += spec.laserDamage * qMult;
    }
    if (spec.dischargeRadiusMeters > 0) {
      dischargeCount += 1;
      const r = spec.dischargeRadiusMeters * Math.sqrt(qMult);
      if (r > maxDischargeRadius) maxDischargeRadius = r;
    }
  }

  out.maxShieldHp = totalMaxShield;
  out.toolbeltBonusSlots = totalToolbeltSlots;
  out.personalLaserCount = laserCount;
  out.personalLaserRangeMeters = maxLaserRange;
  out.personalLaserDamage = laserCount > 0 ? sumLaserDamage / laserCount : 0;
  out.dischargeDefenseCount = dischargeCount;
  out.dischargeDefenseRadiusMeters = maxDischargeRadius;

  const safeDt = Math.max(0, dt);

  // Update battery energy in MJ (kW * s / 1000 = MJ)
  const netMj = ((out.powerGenKw - out.powerDrawKw) * safeDt) / 1000;
  state.storedEnergyMj = Math.max(
    0,
    Math.min(Math.max(0.1, out.batteryCapacityMj), state.storedEnergyMj + netMj)
  );

  // Clamp & recharge energy shields from available grid power / battery (Factorio: 20 kJ per HP)
  let currentShield =
    typeof state.shieldHp === 'number' && Number.isFinite(state.shieldHp)
      ? Math.max(0, Math.min(totalMaxShield, state.shieldHp))
      : 0;
  if (totalMaxShield > 0 && currentShield < totalMaxShield && safeDt > 0) {
    const missingHp = totalMaxShield - currentShield;
    const maxRechargeMj = (totalShieldRechargeKw * safeDt) / 1000;
    const neededMj = missingHp * 0.02;
    const drawMj = Math.min(maxRechargeMj, neededMj, state.storedEnergyMj);
    if (drawMj > 0) {
      state.storedEnergyMj = Math.max(0, state.storedEnergyMj - drawMj);
      currentShield = Math.min(totalMaxShield, currentShield + drawMj / 0.02);
    }
  } else if (totalMaxShield === 0) {
    currentShield = 0;
  }
  state.shieldHp = currentShield;
  out.shieldHp = currentShield;
  out.storedEnergyMj = state.storedEnergyMj;

  const hasPower = out.powerGenKw >= out.powerDrawKw || state.storedEnergyMj > 0.01;
  if (hasPower) {
    out.walkSpeedMultiplier = 1.0 + rawWalkBonus;
    out.beltImmunityActive = wantsBeltImmunity;
    out.nightVisionActive = wantsNightVision;
    out.personalRoboportRadius = maxRoboRadius;
  } else if (state.armorId === 'mech_armor') {
    // Built-in Mech armor flight thruster stays active even with an empty equipment grid
    out.beltImmunityActive = true;
  }
  return out;
}
