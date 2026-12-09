/**
 * Pure, zero-Three.js, zero-allocation combat math, prototype stats, evolution tier
 * scaling, Factorio damage/resistance formulas, turret/vehicle weapon profiles,
 * cone/arc geometry, gate opening logic, and non-lethal segment-shrink helpers
 * for Capytorio Milestone 2 Non-Lethal Sausage Dogs.
 *
 * Chunk target: `feature-capytorio-dogs` (strictly decoupled from `CapytorioFactoryEngine`
 * and `CapytorioMeshBuilder`).
 */

import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import type {
  CapytorioDamageType,
  CapytorioSausageDogEvolutionTier,
} from './CapytorioDogContracts';

export type { CapytorioDamageType, CapytorioSausageDogEvolutionTier };

export const DOG_TILE_SIZE = 2.5;
export const DOG_WORLD_ORIGIN_X = 1200;
export const DOG_WORLD_ORIGIN_Z = 0;

/** Direction unit vectors matching CapytorioDirection: 0=N(-Z), 1=E(+X), 2=S(+Z), 3=W(-X). */
export const DOG_DIR_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
export const DOG_DIR_DZ: readonly [number, number, number, number] = [-1, 0, 1, 0];

/** 8-way turret direction index: 0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW. */
export type CapytorioTurretDir8 = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
const INV_SQRT2 = Math.SQRT1_2;
export const DOG_DIR8_DX: readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
] = [0, INV_SQRT2, 1, INV_SQRT2, 0, -INV_SQRT2, -1, -INV_SQRT2];
export const DOG_DIR8_DZ: readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
] = [-1, -INV_SQRT2, 0, INV_SQRT2, 1, INV_SQRT2, 0, -INV_SQRT2];

export type CapytorioDamageResistanceTable = Readonly<Record<CapytorioDamageType, number>>;

export interface CapytorioSausageDogPrototype {
  readonly id: string;
  readonly label: string;
  readonly naturalSegments: number;
  readonly maxSegments: number;
  readonly segmentHp: number;
  readonly moveSpeed: number;
  readonly kennelCooldownSec: number;
  readonly colorHex: number;
  readonly resistances: CapytorioDamageResistanceTable;
  readonly flatDecrease: CapytorioDamageResistanceTable;
}

export interface CapytorioKennelPrototype {
  readonly id: string;
  readonly label: string;
  readonly footprintTiles: number;
  readonly segmentHp: number;
  readonly kennelCooldownSec: number;
  readonly colorHex: number;
}

export const CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE: CapytorioSausageDogPrototype = Object.freeze({
  id: 'capys_world-meadow-sausage-dog',
  label: 'Meadow Sausage Dog',
  naturalSegments: 1,
  maxSegments: 24,
  segmentHp: 15,
  moveSpeed: 4.6,
  kennelCooldownSec: 45,
  colorHex: 0xd97706,
  resistances: Object.freeze({
    physical: 0,
    laser: 0,
    fire: 0,
    electric: 0,
    explosion: 0,
  }),
  flatDecrease: Object.freeze({
    physical: 0,
    laser: 0,
    fire: 0,
    electric: 0,
    explosion: 0,
  }),
});

export const SAUSAGE_DOG_KENNEL_PROTOTYPE: CapytorioKennelPrototype = Object.freeze({
  id: 'sausage-dog-kennel',
  label: 'Sausage Dog Kennel',
  footprintTiles: 4,
  segmentHp: 350,
  kennelCooldownSec: 60,
  colorHex: 0x92400e,
});

/** Minimum configurable maximum body length (1 natural segment + 1 carried item = 2 segments). */
export const SAUSAGE_DOG_MIN_MAX_LENGTH = 2;
/** Default configurable maximum body length matching CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE. */
export const SAUSAGE_DOG_DEFAULT_MAX_LENGTH = CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.maxSegments;
/** Upper configurable maximum body length fitting inside MAX_SPINE_NODES (64 nodes = 63 segments). */
export const SAUSAGE_DOG_MAX_MAX_LENGTH = 63;

/**
 * Soft item limit for a Kennel chest.
 * Once a kennel reaches or exceeds this total item count it stops spawning new dogs and displays
 * its full indicator, while any returning dogs still enter and deposit items (overfilling freely,
 * with zero hard limit and zero lost items).
 */
export const SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT = 200;

export function sanitizeSausageDogMaxLength(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return SAUSAGE_DOG_DEFAULT_MAX_LENGTH;
  }
  const rounded = Math.round(value);
  if (rounded < SAUSAGE_DOG_MIN_MAX_LENGTH) return SAUSAGE_DOG_MIN_MAX_LENGTH;
  if (rounded > SAUSAGE_DOG_MAX_MAX_LENGTH) return SAUSAGE_DOG_MAX_MAX_LENGTH;
  return rounded;
}

export function getKennelStoredItemTotal(
  storage: Partial<Record<CapytorioItemId, number>> | null | undefined
): number {
  if (!storage) return 0;
  let total = 0;
  for (const key in storage) {
    const qty = storage[key as CapytorioItemId];
    if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
      total += Math.floor(qty);
    }
  }
  return total;
}

export function isKennelChestFullByCount(storedTotal: number): boolean {
  return Number.isFinite(storedTotal) && storedTotal >= SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT;
}

/**
 * Computes proportional 3D kennel visual scale from stored chest items:
 * - Empty (0): 1.0x
 * - Full at soft limit (200): 1.55x
 * - Overfilled (> 200): continues growing gently up to 1.75x cap
 */
export function computeKennelVisualScale(storedTotal: number): number {
  if (!Number.isFinite(storedTotal) || storedTotal <= 0) return 1.0;
  const fill01 = Math.min(1, storedTotal / SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT);
  const overfillRatio = Math.max(
    0,
    (storedTotal - SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT) / SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT
  );
  const overfillBonus = Math.min(0.2, overfillRatio * 0.15);
  return 1.0 + fill01 * 0.55 + overfillBonus;
}

/**
 * Computes the active dog spawn cap for a Kennel based on its current chest fullness.
 * Fuller kennels spawn progressively more dogs (+0..+3 bonus dogs across 0..99% full)
 * until the soft limit is reached, at which point spawning stops (returns 0).
 */
export function computeKennelMaxActiveDogs(
  baseMaxDogsPerKennel: number,
  storedTotal: number
): number {
  if (isKennelChestFullByCount(storedTotal)) return 0;
  const base = Math.max(1, Math.floor(Number.isFinite(baseMaxDogsPerKennel) ? baseMaxDogsPerKennel : 1));
  const safeStored = Number.isFinite(storedTotal) ? Math.max(0, storedTotal) : 0;
  const fillRatio = safeStored / SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT;
  const fullnessBonus = Math.min(3, Math.floor(fillRatio * 4));
  return base + fullnessBonus;
}

/**
 * Computes kennel wave cooldown in seconds; fuller non-full kennels ramp up spawns faster.
 */
export function computeKennelSpawnCooldownSec(
  baseCooldownSec: number,
  evolutionFactor: number,
  storedTotal: number
): number {
  const safeEvo = Number.isFinite(evolutionFactor) ? Math.max(0, Math.min(1, evolutionFactor)) : 0;
  const safeStored = Number.isFinite(storedTotal) ? Math.max(0, storedTotal) : 0;
  const fill01 = Math.min(1, safeStored / SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT);
  const raw = baseCooldownSec * (1 - 0.35 * safeEvo) * (1 - 0.35 * fill01);
  return Math.max(8, raw);
}

export interface CapytorioEvolutionTierStats {
  readonly tier: CapytorioSausageDogEvolutionTier;
  readonly naturalSegments: number;
  readonly maxSegments: number;
  readonly segmentHp: number;
  readonly moveSpeed: number;
  readonly maxDogsPerKennel: number;
  readonly flatDecrease: CapytorioDamageResistanceTable;
  readonly percentResistances: CapytorioDamageResistanceTable;
}

const EVOLUTION_TIER_STATS_TABLE: Readonly<
  Record<CapytorioSausageDogEvolutionTier, CapytorioEvolutionTierStats>
> = Object.freeze({
  small: Object.freeze({
    tier: 'small',
    naturalSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.naturalSegments,
    maxSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.maxSegments,
    segmentHp: 15,
    moveSpeed: 4.6,
    maxDogsPerKennel: 1,
    flatDecrease: Object.freeze({
      physical: 0,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 0,
    }),
    percentResistances: Object.freeze({
      physical: 0,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 0,
    }),
  }),
  medium: Object.freeze({
    tier: 'medium',
    naturalSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.naturalSegments,
    maxSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.maxSegments,
    segmentHp: 75,
    moveSpeed: 4.88,
    maxDogsPerKennel: 2,
    flatDecrease: Object.freeze({
      physical: 4,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 0,
    }),
    percentResistances: Object.freeze({
      physical: 10,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 10,
    }),
  }),
  big: Object.freeze({
    tier: 'big',
    naturalSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.naturalSegments,
    maxSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.maxSegments,
    segmentHp: 375,
    moveSpeed: 5.15,
    maxDogsPerKennel: 2,
    flatDecrease: Object.freeze({
      physical: 8,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 0,
    }),
    percentResistances: Object.freeze({
      physical: 10,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 10,
    }),
  }),
  behemoth: Object.freeze({
    tier: 'behemoth',
    naturalSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.naturalSegments,
    maxSegments: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.maxSegments,
    segmentHp: 3000,
    moveSpeed: 5.43,
    maxDogsPerKennel: 3,
    flatDecrease: Object.freeze({
      physical: 12,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 12,
    }),
    percentResistances: Object.freeze({
      physical: 10,
      laser: 0,
      fire: 0,
      electric: 0,
      explosion: 10,
    }),
  }),
});

/**
 * Deterministic smooth evolution factor in `[0, 1]` from factory activity/pollution score.
 * - `0` => `0.00` (`small`)
 * - `200` => `~0.31` (`medium`)
 * - `600` => `~0.57` (`big`)
 * - `3000` => `~0.87` (`behemoth`)
 */
export function computeEvolutionFactor(activityScore: number): number {
  if (!Number.isFinite(activityScore) || activityScore <= 0) return 0;
  const raw = 1 - 1 / (1 + activityScore / 450);
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  return raw;
}

export function computeEvolutionTier(evolutionFactor: number): CapytorioSausageDogEvolutionTier {
  const ef = Number.isFinite(evolutionFactor) ? Math.max(0, Math.min(1, evolutionFactor)) : 0;
  if (ef < 0.25) return 'small';
  if (ef < 0.55) return 'medium';
  if (ef < 0.85) return 'big';
  return 'behemoth';
}

export function getEvolutionTierStats(
  tier: CapytorioSausageDogEvolutionTier
): CapytorioEvolutionTierStats {
  return Object.prototype.hasOwnProperty.call(EVOLUTION_TIER_STATS_TABLE, tier)
    ? EVOLUTION_TIER_STATS_TABLE[tier]
    : EVOLUTION_TIER_STATS_TABLE.small;
}

/**
 * Exact Factorio resistance formula:
 * `appliedDamage = max(0, (rawDamage - flatDecrease) * (1 - clamp(percentResistance, 0, 100) / 100))`
 */
export function computeFactorioAppliedDamage(
  rawDamage: number,
  damageType: CapytorioDamageType,
  tier: CapytorioSausageDogEvolutionTier = 'small',
  customFlatDecrease?: number,
  customPercentResistance?: number
): number {
  if (!Number.isFinite(rawDamage) || rawDamage <= 0) return 0;
  const stats = getEvolutionTierStats(tier);

  const hasKnownType =
    typeof damageType === 'string' &&
    Object.prototype.hasOwnProperty.call(stats.flatDecrease, damageType);
  const defaultFlat = hasKnownType ? stats.flatDecrease[damageType] : 0;
  const defaultPct = hasKnownType ? stats.percentResistances[damageType] : 0;

  let flat: number;
  if (customFlatDecrease === undefined || Number.isNaN(customFlatDecrease)) {
    flat = defaultFlat;
  } else if (customFlatDecrease === Infinity) {
    return 0;
  } else {
    flat = customFlatDecrease > 0 ? customFlatDecrease : 0;
  }

  const pctRaw =
    customPercentResistance === undefined || Number.isNaN(customPercentResistance)
      ? defaultPct
      : customPercentResistance;
  if (pctRaw >= 100) return 0;
  const pct = pctRaw <= 0 ? 0 : pctRaw;

  const afterFlat = rawDamage - flat;
  if (!Number.isFinite(afterFlat) || afterFlat <= 0) return 0;
  const applied = afterFlat * (1 - pct / 100);
  return Number.isFinite(applied) && applied > 0 ? applied : 0;
}

export interface CapytorioGunTurretProfile {
  readonly variantId: 'gun_turret';
  readonly footprintW: 2;
  readonly footprintH: 2;
  readonly rangeTiles: 18;
  readonly minRangeTiles: 0;
  readonly fireRatePerSec: 10;
  readonly arcDeg: 360;
  readonly rotationSpeedRadPerSec: 5.5;
  readonly idlePowerKw: 0;
  readonly burstPowerKw: 0;
  readonly buildingDamageRatio: 0;
  readonly ammoBufferCap: 10;
  readonly damageType: 'physical';
}

export interface CapytorioLaserTurretProfile {
  readonly variantId: 'laser_turret';
  readonly footprintW: 2;
  readonly footprintH: 2;
  readonly rangeTiles: 24;
  readonly minRangeTiles: 0;
  readonly fireRatePerSec: 1.5;
  readonly arcDeg: 360;
  readonly rotationSpeedRadPerSec: 6.0;
  readonly idlePowerKw: 24;
  readonly burstPowerKw: 800;
  readonly baseDamage: 20;
  readonly buildingDamageRatio: 0;
  readonly damageType: 'laser';
}

export interface CapytorioFlamethrowerTurretProfile {
  readonly variantId: 'flamethrower_turret';
  readonly footprintW: 2;
  readonly footprintH: 3;
  readonly rangeTiles: 30;
  readonly minRangeTiles: 6;
  readonly fireRatePerSec: 6;
  readonly arcDeg: 120;
  readonly rotationSpeedRadPerSec: 3.0;
  readonly idlePowerKw: 0;
  readonly burstPowerKw: 0;
  readonly fluidConsumePerSec: 3;
  readonly allowedFluids: readonly ['crude_oil', 'heavy_oil', 'light_oil'];
  readonly baseDamagePerShot: 12;
  readonly buildingDamageRatio: 0;
  readonly damageType: 'fire';
}

export interface CapytorioExtendedTurretProfile {
  readonly variantId: 'tesla_turret' | 'rocket_turret' | 'railgun_turret' | 'artillery_turret';
  readonly rangeTiles: number;
  readonly manualRangeTiles?: number;
  readonly minRangeTiles: number;
  readonly fireRatePerSec: number;
  readonly arcDeg: number;
  readonly coneHalfAngleRad: number;
  readonly rotationSpeedRadPerSec: number;
  readonly buildingDamageRatio: 0;
}

export const CAPYTORIO_TURRET_PROFILES: {
  readonly gun_turret: CapytorioGunTurretProfile;
  readonly laser_turret: CapytorioLaserTurretProfile;
  readonly flamethrower_turret: CapytorioFlamethrowerTurretProfile;
} = Object.freeze({
  gun_turret: Object.freeze({
    variantId: 'gun_turret',
    footprintW: 2,
    footprintH: 2,
    rangeTiles: 18,
    minRangeTiles: 0,
    fireRatePerSec: 10,
    arcDeg: 360,
    rotationSpeedRadPerSec: 5.5,
    idlePowerKw: 0,
    burstPowerKw: 0,
    buildingDamageRatio: 0,
    ammoBufferCap: 10,
    damageType: 'physical',
  }),
  laser_turret: Object.freeze({
    variantId: 'laser_turret',
    footprintW: 2,
    footprintH: 2,
    rangeTiles: 24,
    minRangeTiles: 0,
    fireRatePerSec: 1.5,
    arcDeg: 360,
    rotationSpeedRadPerSec: 6.0,
    idlePowerKw: 24,
    burstPowerKw: 800,
    baseDamage: 20,
    buildingDamageRatio: 0,
    damageType: 'laser',
  }),
  flamethrower_turret: Object.freeze({
    variantId: 'flamethrower_turret',
    footprintW: 2,
    footprintH: 3,
    rangeTiles: 30,
    minRangeTiles: 6,
    fireRatePerSec: 6,
    arcDeg: 120,
    rotationSpeedRadPerSec: 3.0,
    idlePowerKw: 0,
    burstPowerKw: 0,
    fluidConsumePerSec: 3,
    allowedFluids: Object.freeze(['crude_oil', 'heavy_oil', 'light_oil'] as const),
    baseDamagePerShot: 12,
    buildingDamageRatio: 0,
    damageType: 'fire',
  }),
});

export const CAPYTORIO_EXTENDED_TURRET_PROFILES: Readonly<
  Record<'tesla_turret' | 'rocket_turret' | 'railgun_turret' | 'artillery_turret', CapytorioExtendedTurretProfile>
> = Object.freeze({
  tesla_turret: Object.freeze({
    variantId: 'tesla_turret',
    rangeTiles: 30,
    minRangeTiles: 0,
    fireRatePerSec: 0.5,
    arcDeg: 360,
    coneHalfAngleRad: Math.PI,
    rotationSpeedRadPerSec: 4.5,
    buildingDamageRatio: 0,
  }),
  rocket_turret: Object.freeze({
    variantId: 'rocket_turret',
    rangeTiles: 36,
    minRangeTiles: 15,
    fireRatePerSec: 1.0,
    arcDeg: 360,
    coneHalfAngleRad: Math.PI,
    rotationSpeedRadPerSec: 3.5,
    buildingDamageRatio: 0,
  }),
  railgun_turret: Object.freeze({
    variantId: 'railgun_turret',
    rangeTiles: 32,
    minRangeTiles: 0,
    fireRatePerSec: 0.5,
    arcDeg: 40,
    coneHalfAngleRad: (20 * Math.PI) / 180,
    rotationSpeedRadPerSec: 1.5,
    buildingDamageRatio: 0,
  }),
  artillery_turret: Object.freeze({
    variantId: 'artillery_turret',
    rangeTiles: 224,
    manualRangeTiles: 560,
    minRangeTiles: 0,
    fireRatePerSec: 1 / 3.5,
    arcDeg: 360,
    coneHalfAngleRad: Math.PI,
    rotationSpeedRadPerSec: 1.8,
    buildingDamageRatio: 0,
  }),
});

export {
  getCapytorioTurretQualityRangeMultiplier,
  getCapytorioTurretRotationSpeedRadPerSec,
  dirToTurretAimYaw,
  stepTurretYawTowardTarget,
  resolveBestGunTurretAmmo,
  getGunAmmoRawDamageWithQuality,
  isTargetInDirectionalCone,
  isPointOnRailgunPiercingRay,
  type TurretYawStepResult,
  type ResolvedGunTurretAmmo,
} from '../core/CapytorioData';

export interface CapytorioGunAmmoProfile {
  readonly itemId: 'firearm_magazine' | 'piercing_rounds_magazine' | 'uranium_rounds_magazine';
  readonly rawDamage: number;
  readonly damageType: 'physical';
  readonly shotsPerMagazine: number;
}

export const CAPYTORIO_GUN_AMMO_PROFILES: Readonly<
  Record<'firearm_magazine' | 'piercing_rounds_magazine' | 'uranium_rounds_magazine', CapytorioGunAmmoProfile>
> = Object.freeze({
  firearm_magazine: Object.freeze({
    itemId: 'firearm_magazine',
    rawDamage: 5,
    damageType: 'physical',
    shotsPerMagazine: 10,
  }),
  piercing_rounds_magazine: Object.freeze({
    itemId: 'piercing_rounds_magazine',
    rawDamage: 8,
    damageType: 'physical',
    shotsPerMagazine: 10,
  }),
  uranium_rounds_magazine: Object.freeze({
    itemId: 'uranium_rounds_magazine',
    rawDamage: 24,
    damageType: 'physical',
    shotsPerMagazine: 10,
  }),
});

export const CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS: Readonly<
  Record<'crude_oil' | 'heavy_oil' | 'light_oil', number>
> = Object.freeze({
  crude_oil: 1.0,
  heavy_oil: 1.05,
  light_oil: 1.1,
});

export interface CapytorioExtendedAmmoProfile {
  readonly itemId: CapytorioItemId;
  readonly category: 'bullet' | 'shotgun_shell' | 'cannon_shell' | 'rocket' | 'flamethrower';
  readonly rawDamage: number;
  readonly splashDamage: number;
  readonly damageType: CapytorioDamageType;
  readonly splashRadiusTiles: number;
  readonly pelletCount: number;
  readonly isAtomicMegaBoop?: boolean;
}

export const CAPYTORIO_EXTENDED_AMMO_PROFILES: Readonly<
  Partial<Record<CapytorioItemId, CapytorioExtendedAmmoProfile>>
> = Object.freeze({
  firearm_magazine: Object.freeze({
    itemId: 'firearm_magazine',
    category: 'bullet',
    rawDamage: 5,
    splashDamage: 0,
    damageType: 'physical',
    splashRadiusTiles: 0,
    pelletCount: 1,
  }),
  piercing_rounds_magazine: Object.freeze({
    itemId: 'piercing_rounds_magazine',
    category: 'bullet',
    rawDamage: 8,
    splashDamage: 0,
    damageType: 'physical',
    splashRadiusTiles: 0,
    pelletCount: 1,
  }),
  uranium_rounds_magazine: Object.freeze({
    itemId: 'uranium_rounds_magazine',
    category: 'bullet',
    rawDamage: 24,
    splashDamage: 0,
    damageType: 'physical',
    splashRadiusTiles: 0,
    pelletCount: 1,
  }),
  shotgun_shell: Object.freeze({
    itemId: 'shotgun_shell',
    category: 'shotgun_shell',
    rawDamage: 5,
    splashDamage: 0,
    damageType: 'physical',
    splashRadiusTiles: 0,
    pelletCount: 12,
  }),
  piercing_shotgun_shell: Object.freeze({
    itemId: 'piercing_shotgun_shell',
    category: 'shotgun_shell',
    rawDamage: 8,
    splashDamage: 0,
    damageType: 'physical',
    splashRadiusTiles: 0,
    pelletCount: 16,
  }),
  cannon_shell: Object.freeze({
    itemId: 'cannon_shell',
    category: 'cannon_shell',
    rawDamage: 200,
    splashDamage: 60,
    damageType: 'explosion',
    splashRadiusTiles: 1.6,
    pelletCount: 1,
  }),
  explosive_cannon_shell: Object.freeze({
    itemId: 'explosive_cannon_shell',
    category: 'cannon_shell',
    rawDamage: 180,
    splashDamage: 300,
    damageType: 'explosion',
    splashRadiusTiles: 4.0,
    pelletCount: 1,
  }),
  uranium_cannon_shell: Object.freeze({
    itemId: 'uranium_cannon_shell',
    category: 'cannon_shell',
    rawDamage: 400,
    splashDamage: 100,
    damageType: 'physical',
    splashRadiusTiles: 1.6,
    pelletCount: 1,
  }),
  explosive_uranium_cannon_shell: Object.freeze({
    itemId: 'explosive_uranium_cannon_shell',
    category: 'cannon_shell',
    rawDamage: 350,
    splashDamage: 350,
    damageType: 'explosion',
    splashRadiusTiles: 4.25,
    pelletCount: 1,
  }),
  flamethrower_ammo: Object.freeze({
    itemId: 'flamethrower_ammo',
    category: 'flamethrower',
    rawDamage: 18,
    splashDamage: 10,
    damageType: 'fire',
    splashRadiusTiles: 1.5,
    pelletCount: 1,
  }),
  rocket: Object.freeze({
    itemId: 'rocket',
    category: 'rocket',
    rawDamage: 120,
    splashDamage: 50,
    damageType: 'explosion',
    splashRadiusTiles: 1.4,
    pelletCount: 1,
  }),
  explosive_rocket: Object.freeze({
    itemId: 'explosive_rocket',
    category: 'rocket',
    rawDamage: 180,
    splashDamage: 100,
    damageType: 'explosion',
    splashRadiusTiles: 6.5,
    pelletCount: 1,
  }),
  atomic_bomb: Object.freeze({
    itemId: 'atomic_bomb',
    category: 'rocket',
    rawDamage: 1200,
    splashDamage: 800,
    damageType: 'explosion',
    splashRadiusTiles: 35,
    pelletCount: 1,
    isAtomicMegaBoop: true,
  }),
});

export function getExtendedAmmoProfile(
  ammoItemId: string | null | undefined
): CapytorioExtendedAmmoProfile | null {
  if (!ammoItemId) return null;
  if (Object.prototype.hasOwnProperty.call(CAPYTORIO_EXTENDED_AMMO_PROFILES, ammoItemId)) {
    return CAPYTORIO_EXTENDED_AMMO_PROFILES[ammoItemId as CapytorioItemId] ?? null;
  }
  return null;
}

export interface CapytorioVehicleWeaponProfile {
  readonly id: 'car_smg' | 'tank_cannon' | 'tank_flamethrower' | 'tank_smg' | 'capytron_rocket';
  readonly rangeTiles: number;
  readonly fireRatePerSec: number;
  readonly ammoItemIds: readonly CapytorioItemId[];
  readonly damageType: CapytorioDamageType;
  readonly baseDamage: number;
  readonly splashDamage: number;
  readonly splashDamageType: CapytorioDamageType;
  readonly splashRadiusTiles: number;
  readonly buildingDamageRatio: 0;
}

export const CAPYTORIO_VEHICLE_WEAPON_PROFILES: Readonly<
  Record<CapytorioVehicleWeaponProfile['id'], CapytorioVehicleWeaponProfile>
> = Object.freeze({
  car_smg: Object.freeze({
    id: 'car_smg',
    rangeTiles: 18,
    fireRatePerSec: 10,
    ammoItemIds: Object.freeze([
      'uranium_rounds_magazine',
      'piercing_rounds_magazine',
      'firearm_magazine',
    ]),
    damageType: 'physical',
    baseDamage: 5,
    splashDamage: 0,
    splashDamageType: 'physical',
    splashRadiusTiles: 0,
    buildingDamageRatio: 0,
  }),
  tank_cannon: Object.freeze({
    id: 'tank_cannon',
    rangeTiles: 25,
    fireRatePerSec: 0.66,
    ammoItemIds: Object.freeze([
      'explosive_uranium_cannon_shell',
      'uranium_cannon_shell',
      'explosive_cannon_shell',
      'cannon_shell',
    ]),
    damageType: 'physical',
    baseDamage: 200,
    splashDamage: 60,
    splashDamageType: 'explosion',
    splashRadiusTiles: 2.5,
    buildingDamageRatio: 0,
  }),
  tank_flamethrower: Object.freeze({
    id: 'tank_flamethrower',
    rangeTiles: 12,
    fireRatePerSec: 12,
    ammoItemIds: Object.freeze(['flamethrower_ammo']),
    damageType: 'fire',
    baseDamage: 15,
    splashDamage: 0,
    splashDamageType: 'fire',
    splashRadiusTiles: 1.5,
    buildingDamageRatio: 0,
  }),
  tank_smg: Object.freeze({
    id: 'tank_smg',
    rangeTiles: 18,
    fireRatePerSec: 10,
    ammoItemIds: Object.freeze([
      'uranium_rounds_magazine',
      'piercing_rounds_magazine',
      'firearm_magazine',
    ]),
    damageType: 'physical',
    baseDamage: 5,
    splashDamage: 0,
    splashDamageType: 'physical',
    splashRadiusTiles: 0,
    buildingDamageRatio: 0,
  }),
  capytron_rocket: Object.freeze({
    id: 'capytron_rocket',
    rangeTiles: 36,
    fireRatePerSec: 1.0,
    ammoItemIds: Object.freeze(['explosive_rocket', 'rocket', 'atomic_bomb']),
    damageType: 'explosion',
    baseDamage: 100,
    splashDamage: 50,
    splashDamageType: 'explosion',
    splashRadiusTiles: 3.0,
    buildingDamageRatio: 0,
  }),
});

export function getGunAmmoRawDamage(ammoItemId: string | null | undefined): number {
  if (ammoItemId === 'uranium_rounds_magazine') {
    return CAPYTORIO_GUN_AMMO_PROFILES.uranium_rounds_magazine.rawDamage;
  }
  if (ammoItemId === 'piercing_rounds_magazine') {
    return CAPYTORIO_GUN_AMMO_PROFILES.piercing_rounds_magazine.rawDamage;
  }
  if (ammoItemId === 'firearm_magazine') {
    return CAPYTORIO_GUN_AMMO_PROFILES.firearm_magazine.rawDamage;
  }
  return 0;
}

export function getFlamethrowerFluidMultiplier(fluidId: string | null | undefined): number {
  if (fluidId === 'light_oil') return CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS.light_oil;
  if (fluidId === 'heavy_oil') return CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS.heavy_oil;
  if (fluidId === 'crude_oil') return CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS.crude_oil;
  return 0;
}

export function computeLaserTurretPowerKw(isFiring: boolean): number {
  return (
    CAPYTORIO_TURRET_PROFILES.laser_turret.idlePowerKw +
    (isFiring ? CAPYTORIO_TURRET_PROFILES.laser_turret.burstPowerKw : 0)
  );
}

/**
 * Zero-allocation turret range + forward-arc geometry check.
 * Supports full 360-degree gun/laser turrets and 120-degree forward-cone flamethrower turrets
 * with minimum blind-spot range.
 */
export function isTargetInTurretRangeAndArc(
  turretLx: number,
  turretLz: number,
  turretDir: CapytorioDirection,
  targetLx: number,
  targetLz: number,
  rangeTiles: number,
  arcDeg: number,
  minRangeTiles: number = 0,
  tileSize: number = DOG_TILE_SIZE,
  turretDir8?: CapytorioTurretDir8
): boolean {
  if (
    !Number.isFinite(turretLx) ||
    !Number.isFinite(turretLz) ||
    !Number.isFinite(turretDir) ||
    !Number.isFinite(targetLx) ||
    !Number.isFinite(targetLz) ||
    !Number.isFinite(rangeTiles) ||
    rangeTiles <= 0 ||
    !Number.isFinite(arcDeg) ||
    arcDeg <= 0 ||
    !Number.isFinite(minRangeTiles) ||
    !Number.isFinite(tileSize) ||
    tileSize <= 0
  ) {
    return false;
  }
  const safeMinTiles = minRangeTiles > 0 ? minRangeTiles : 0;
  if (safeMinTiles > rangeTiles) return false;

  const dx = targetLx - turretLx;
  const dz = targetLz - turretLz;
  const distSq = dx * dx + dz * dz;
  const maxDist = rangeTiles * tileSize;
  const maxDistSq = maxDist * maxDist;
  if (!Number.isFinite(distSq) || !Number.isFinite(maxDistSq) || distSq > maxDistSq) {
    return false;
  }
  const minDist = safeMinTiles * tileSize;
  const minDistSq = minDist * minDist;
  if (!Number.isFinite(minDistSq) || distSq < minDistSq) {
    return false;
  }
  if (arcDeg >= 359.999) return true;
  if (distSq < 1e-8) return safeMinTiles <= 0;

  let fx: number;
  let fz: number;
  if (turretDir8 !== undefined && Number.isFinite(turretDir8)) {
    const dir8Idx = (Math.floor(turretDir8) & 7) as CapytorioTurretDir8;
    fx = DOG_DIR8_DX[dir8Idx];
    fz = DOG_DIR8_DZ[dir8Idx];
  } else {
    const dirIdx = (Math.floor(turretDir) & 3) as CapytorioDirection;
    fx = DOG_DIR_DX[dirIdx];
    fz = DOG_DIR_DZ[dirIdx];
  }
  const dist = Math.sqrt(distSq);
  const cosAngle = (dx * fx + dz * fz) / dist;
  const halfArcRad = (arcDeg * Math.PI) / 360;
  return cosAngle >= Math.cos(halfArcRad) - 1e-6;
}

export interface FlamethrowerConeEvaluation {
  hit: boolean;
  fluidMultiplier: number;
  rawDamage: number;
  appliedDamage: number;
  buildingDamage: 0;
}

/**
 * Evaluates a Flamethrower Turret's 120-degree forward fire cone (`minRange = 6`, `range = 30`).
 * Supports 8-way cardinal & 45-degree diagonal orientations via optional `turretDir8`.
 * Always enforces `buildingDamage = 0` (100% zero factory damage).
 * Pass a reusable `out` object in hot paths for zero heap allocations.
 */
export function evaluateFlamethrowerConeHit(
  turretLx: number,
  turretLz: number,
  turretDir: CapytorioDirection,
  targetLx: number,
  targetLz: number,
  fluidId: string | null | undefined,
  tier: CapytorioSausageDogEvolutionTier = 'small',
  tileSize: number = DOG_TILE_SIZE,
  out?: FlamethrowerConeEvaluation,
  turretDir8?: CapytorioTurretDir8
): FlamethrowerConeEvaluation {
  const res: FlamethrowerConeEvaluation = out ?? {
    hit: false,
    fluidMultiplier: 0,
    rawDamage: 0,
    appliedDamage: 0,
    buildingDamage: 0,
  };
  res.buildingDamage = 0;

  const fluidMult = getFlamethrowerFluidMultiplier(fluidId);
  if (fluidMult <= 0) {
    res.hit = false;
    res.fluidMultiplier = 0;
    res.rawDamage = 0;
    res.appliedDamage = 0;
    return res;
  }

  const profile = CAPYTORIO_TURRET_PROFILES.flamethrower_turret;
  const inCone = isTargetInTurretRangeAndArc(
    turretLx,
    turretLz,
    turretDir,
    targetLx,
    targetLz,
    profile.rangeTiles,
    profile.arcDeg,
    profile.minRangeTiles,
    tileSize,
    turretDir8
  );
  if (!inCone) {
    res.hit = false;
    res.fluidMultiplier = fluidMult;
    res.rawDamage = 0;
    res.appliedDamage = 0;
    return res;
  }

  const rawDamage = profile.baseDamagePerShot * fluidMult;
  res.hit = true;
  res.fluidMultiplier = fluidMult;
  res.rawDamage = rawDamage;
  res.appliedDamage = computeFactorioAppliedDamage(rawDamage, 'fire', tier);
  return res;
}

export interface GatePositionPoint {
  readonly lx: number;
  readonly lz: number;
}

/**
 * Zero-allocation Gate opening predicate.
 * Opens smoothly for the Capybara hero, friendly Vehicles, and Trains;
 * NEVER opens for Sausage Dogs (caller must never pass dog positions).
 */
export function evaluateGateShouldOpen(
  gateLx: number,
  gateLz: number,
  heroLx: number,
  heroLz: number,
  vehiclePositions?: readonly GatePositionPoint[] | null,
  trainPositions?: readonly GatePositionPoint[] | null,
  openRadiusTiles: number = 3.2,
  tileSize: number = DOG_TILE_SIZE
): boolean {
  if (
    !Number.isFinite(gateLx) ||
    !Number.isFinite(gateLz) ||
    !Number.isFinite(openRadiusTiles) ||
    openRadiusTiles <= 0 ||
    !Number.isFinite(tileSize) ||
    tileSize <= 0
  ) {
    return false;
  }
  const maxRadius = Math.max(0.5, openRadiusTiles) * tileSize;
  const maxRSq = maxRadius * maxRadius;
  if (!Number.isFinite(maxRSq)) return false;

  if (Number.isFinite(heroLx) && Number.isFinite(heroLz)) {
    const hdx = heroLx - gateLx;
    const hdz = heroLz - gateLz;
    const hDistSq = hdx * hdx + hdz * hdz;
    if (Number.isFinite(hDistSq) && hDistSq <= maxRSq) return true;
  }

  if (vehiclePositions) {
    for (let i = 0; i < vehiclePositions.length; i++) {
      const v = vehiclePositions[i];
      if (!v || !Number.isFinite(v.lx) || !Number.isFinite(v.lz)) continue;
      const dx = v.lx - gateLx;
      const dz = v.lz - gateLz;
      const dSq = dx * dx + dz * dz;
      if (Number.isFinite(dSq) && dSq <= maxRSq) return true;
    }
  }

  if (trainPositions) {
    for (let i = 0; i < trainPositions.length; i++) {
      const t = trainPositions[i];
      if (!t || !Number.isFinite(t.lx) || !Number.isFinite(t.lz)) continue;
      const dx = t.lx - gateLx;
      const dz = t.lz - gateLz;
      const dSq = dx * dx + dz * dz;
      if (Number.isFinite(dSq) && dSq <= maxRSq) return true;
    }
  }

  return false;
}

export interface NonLethalSegmentOutcome {
  poppedCount: number;
  remainingStolen: number;
  nextBodySegments: number;
  nextDamageAccum: number;
  enteredRetreat: boolean;
}

/**
 * Pure non-lethal Sausage Dog segment shrink & 100% stolen-item pop solver.
 *
 * Rules:
 * - Accumulates `appliedDamage` into `damageAccum`.
 * - Each time `damageAccum >= segmentHp` while `remainingStolen > 0`, pops 1 stolen item
 *   (shrinks bodySegments by 1) and subtracts `segmentHp`.
 * - Once `remainingStolen === 0` and `damageAccum >= segmentHp`, the 1-segment pup never dies:
 *   `nextBodySegments` clamps to `1`, `nextDamageAccum` resets to `0`, and `enteredRetreat = true`.
 */
export function computeNonLethalSegmentOutcome(
  bodySegments: number,
  naturalSegments: number,
  maxSegments: number,
  stolenCount: number,
  segmentHp: number,
  currentDamageAccum: number,
  appliedDamage: number,
  out?: NonLethalSegmentOutcome
): NonLethalSegmentOutcome {
  const res: NonLethalSegmentOutcome = out ?? {
    poppedCount: 0,
    remainingStolen: 0,
    nextBodySegments: 1,
    nextDamageAccum: 0,
    enteredRetreat: false,
  };

  const safeNatural = Math.max(1, Math.floor(Number.isFinite(naturalSegments) ? naturalSegments : 1));
  const safeMax = Math.max(
    safeNatural,
    Math.floor(Number.isFinite(maxSegments) ? maxSegments : CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.maxSegments)
  );
  const safeStolen = Math.max(0, Math.floor(Number.isFinite(stolenCount) ? stolenCount : 0));
  const safeHp = Math.max(1, Number.isFinite(segmentHp) ? segmentHp : CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.segmentHp);

  let accum =
    Math.max(0, Number.isFinite(currentDamageAccum) ? currentDamageAccum : 0) +
    Math.max(0, Number.isFinite(appliedDamage) ? appliedDamage : 0);

  let poppedCount = 0;
  let remainingStolen = safeStolen;
  let enteredRetreat = false;

  if (!Number.isFinite(accum)) {
    // Overflow of two huge finite damage values -> pop all stolen items cleanly and retreat
    poppedCount = safeStolen;
    remainingStolen = 0;
    accum = 0;
    enteredRetreat = true;
  } else {
    const maxAffordablePops = Math.floor(accum / safeHp);
    poppedCount = Math.min(safeStolen, Math.max(0, maxAffordablePops));
    remainingStolen = safeStolen - poppedCount;
    accum = Math.max(0, accum - poppedCount * safeHp);
    if (remainingStolen === 0 && (safeStolen > 0 || accum >= safeHp)) {
      enteredRetreat = true;
      accum = 0;
    }
  }

  let nextBodySegments = Math.max(
    1,
    Math.min(safeMax, safeNatural + remainingStolen)
  );

  // If caller passed a dog that started with bodySegments > naturalSegments + stolenCount
  // (should not happen in normal play, but preserve monotonic non-lethal clamp >= 1)
  if (!Number.isFinite(bodySegments) || bodySegments < 1) {
    nextBodySegments = Math.max(1, nextBodySegments);
  }

  if (enteredRetreat) {
    nextBodySegments = safeNatural;
  }

  res.poppedCount = poppedCount;
  res.remainingStolen = remainingStolen;
  res.nextBodySegments = nextBodySegments;
  res.nextDamageAccum = accum;
  res.enteredRetreat = enteredRetreat;
  return res;
}
