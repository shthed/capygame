import type { CapytorioItemId } from '../core/CapytorioData';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type { CapytorioSausageDogEvolutionTier } from '../dogs/CapytorioDogContracts';
import type { CapytorioBioWorldSettings, CapytorioVisualTheme } from '../../types';

export type { CapytorioBioWorldSettings, CapytorioVisualTheme };

/**
 * Physical 3D visual scale multiplier for Living Bio-World mushrooms, mushroom beacons,
 * and beehive beeports across the 5 Quality tiers.
 * Ground-contact trunks stay inside canonical 1x1 / 2x2 / 3x3 / 4x4 footprints while
 * stalks, caps, and hive tiers grow dramatically taller and grander with quality.
 */
export const CAPYTORIO_BIO_QUALITY_SCALE: Readonly<Record<CapytorioQualityId, number>> =
  Object.freeze({
    normal: 1.0,
    uncommon: 1.16,
    rare: 1.32,
    epic: 1.48,
    legendary: 1.68,
  });

export function getCapytorioBioQualityScale(quality?: CapytorioQualityId | string | null): number {
  if (quality === 'uncommon') return CAPYTORIO_BIO_QUALITY_SCALE.uncommon;
  if (quality === 'rare') return CAPYTORIO_BIO_QUALITY_SCALE.rare;
  if (quality === 'epic') return CAPYTORIO_BIO_QUALITY_SCALE.epic;
  if (quality === 'legendary') return CAPYTORIO_BIO_QUALITY_SCALE.legendary;
  return CAPYTORIO_BIO_QUALITY_SCALE.normal;
}

/**
 * Quality Queen Bee stat multipliers (Uncommon through Legendary).
 */
export interface CapytorioQueenBeeStats {
  readonly quality: CapytorioQualityId;
  readonly isQueen: boolean;
  readonly bodyScale: number;
  readonly carryCapacity: number;
  readonly flightSpeedMult: number;
  readonly buildSpeedMult: number;
  readonly herdingSpeedMult: number;
}

export const CAPYTORIO_QUEEN_BEE_STATS: Readonly<Record<CapytorioQualityId, CapytorioQueenBeeStats>> =
  Object.freeze({
    normal: Object.freeze({
      quality: 'normal',
      isQueen: false,
      bodyScale: 1.0,
      carryCapacity: 1,
      flightSpeedMult: 1.0,
      buildSpeedMult: 1.0,
      herdingSpeedMult: 1.0,
    }),
    uncommon: Object.freeze({
      quality: 'uncommon',
      isQueen: true,
      bodyScale: 1.22,
      carryCapacity: 2,
      flightSpeedMult: 1.2,
      buildSpeedMult: 1.4,
      herdingSpeedMult: 1.25,
    }),
    rare: Object.freeze({
      quality: 'rare',
      isQueen: true,
      bodyScale: 1.45,
      carryCapacity: 3,
      flightSpeedMult: 1.4,
      buildSpeedMult: 1.9,
      herdingSpeedMult: 1.5,
    }),
    epic: Object.freeze({
      quality: 'epic',
      isQueen: true,
      bodyScale: 1.7,
      carryCapacity: 4,
      flightSpeedMult: 1.65,
      buildSpeedMult: 2.5,
      herdingSpeedMult: 1.75,
    }),
    legendary: Object.freeze({
      quality: 'legendary',
      isQueen: true,
      bodyScale: 2.05,
      carryCapacity: 6,
      flightSpeedMult: 2.0,
      buildSpeedMult: 3.5,
      herdingSpeedMult: 2.2,
    }),
  });

export function getCapytorioQueenBeeStats(
  quality?: CapytorioQualityId | string | null
): CapytorioQueenBeeStats {
  if (quality === 'uncommon') return CAPYTORIO_QUEEN_BEE_STATS.uncommon;
  if (quality === 'rare') return CAPYTORIO_QUEEN_BEE_STATS.rare;
  if (quality === 'epic') return CAPYTORIO_QUEEN_BEE_STATS.epic;
  if (quality === 'legendary') return CAPYTORIO_QUEEN_BEE_STATS.legendary;
  return CAPYTORIO_QUEEN_BEE_STATS.normal;
}

export function getCapytorioBeeportMaxBees(quality?: CapytorioQualityId | string | null): number {
  switch (quality) {
    case 'uncommon':
      return 455;
    case 'rare':
      return 560;
    case 'epic':
      return 665;
    case 'legendary':
      return 875;
    default:
      return 350;
  }
}

export function getCapytorioBeeportHoneyCapacity(
  quality?: CapytorioQualityId | string | null
): number {
  switch (quality) {
    case 'uncommon':
      return 150;
    case 'rare':
      return 220;
    case 'epic':
      return 320;
    case 'legendary':
      return 500;
    default:
      return 100;
  }
}

export type CapytorioBioActionKind =
  | 'leash_dog'
  | 'release_leash'
  | 'tether_miner'
  | 'assign_dog'
  | 'belly_rub'
  | 'feed_treat';

export interface CapytorioBioActionPrompt {
  readonly kind: CapytorioBioActionKind;
  readonly label: string;
  readonly keyHint: string;
  readonly dogId?: number;
  readonly machineId?: number;
  readonly treatItem?: CapytorioItemId;
  readonly worldLx: number;
  readonly worldLz: number;
}

export interface CapytorioBeehiveState {
  machineId: number;
  quality: CapytorioQualityId;
  honeyLevel: number;
  honeyCapacity: number;
  nectarBuffer: number;
  royalJellyProgress: number;
  qualityBees: Record<CapytorioQualityId, number>;
  harmonyBonus01: number;
  nearbyBloomingTrees: number;
  nectarRatePerMin: number;
}

export interface CapytorioBeeConstructionJob {
  id: number;
  gx: number;
  gz: number;
  toolId: CapytorioItemId;
  dir: 0 | 1 | 2 | 3;
  recipeId?: string;
  flipped?: boolean;
  quality: CapytorioQualityId;
  width: number;
  height: number;
  progress01: number;
  baseDurationSec: number;
  assignedBeeCount: number;
  assignedQueenSpeedSum: number;
  machineId?: number;
  paidPocketItem?: boolean;
}

export interface CapytorioDogWorkerAssignment {
  machineId: number;
  dogId: number;
  dogTier: CapytorioSausageDogEvolutionTier;
  dogQuality: CapytorioQualityId;
  bodySegments: number;
  stamina01: number;
  maxShiftSec: number;
  honeyGlazeSec: number;
  bellyRubSparkleSec: number;
  homeKennelId: number;
  isMiner: boolean;
  excavationDepth01: number;
  minerTargetGx: number;
  minerTargetGz: number;
  minerHeadLx: number;
  minerHeadLy: number;
  minerHeadLz: number;
  minerWavePhase: number;
  droppedOreCount: number;
  reEatTargetIdx: number;
  bandanaColorHex: number;
}

export interface CapytorioHeroLeashedDog {
  dogId: number;
  tier: CapytorioSausageDogEvolutionTier;
  dogQuality: CapytorioQualityId;
  bodySegments: number;
  stamina01: number;
  honeyGlazeSec: number;
  homeKennelId: number;
  bandanaColorHex: number;
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
}

export interface CapytorioBeeHerdingTether {
  active: boolean;
  dogId: number;
  targetMachineId: number;
  beeCount: number;
  beeLx: number;
  beeLy: number;
  beeLz: number;
  dogLx: number;
  dogLy: number;
  dogLz: number;
  quality: CapytorioQualityId;
}

export interface CapytorioBioSerializedState {
  beehives?: Array<{
    machineId: number;
    quality?: CapytorioQualityId;
    honeyLevel: number;
    nectarBuffer: number;
    royalJellyProgress: number;
    qualityBees: Partial<Record<CapytorioQualityId, number>>;
  }>;
  constructionJobs?: Array<{
    gx: number;
    gz: number;
    toolId: CapytorioItemId;
    dir: 0 | 1 | 2 | 3;
    recipeId?: string;
    flipped?: boolean;
    quality: CapytorioQualityId;
    progress01: number;
  }>;
  dogWorkers?: Array<{
    machineId: number;
    dogId: number;
    dogTier: CapytorioSausageDogEvolutionTier;
    dogQuality: CapytorioQualityId;
    bodySegments: number;
    stamina01: number;
    honeyGlazeSec: number;
    homeKennelId: number;
    isMiner: boolean;
    excavationDepth01: number;
    bandanaColorHex: number;
  }>;
  heroLeashedDog?: CapytorioHeroLeashedDog | null;
  starterKennelSpawned?: boolean;
  dogMinerRngState?: number;
}

export function isCapytorioDogPoweredVariant(
  variantItemId: string | undefined,
  quality?: CapytorioQualityId | string | null
): boolean {
  if (!variantItemId) return false;
  if (
    variantItemId === 'assembling_machine_1' ||
    variantItemId === 'assembling_machine_2' ||
    variantItemId === 'assembling_machine_3' ||
    variantItemId === 'stone_furnace' ||
    variantItemId === 'steel_furnace' ||
    variantItemId === 'electric_furnace'
  ) {
    return true;
  }
  if (
    (variantItemId === 'burner_mining_drill' ||
      variantItemId === 'electric_mining_drill' ||
      variantItemId === 'big_mining_drill') &&
    quality !== undefined &&
    quality !== null &&
    quality !== 'normal'
  ) {
    return true;
  }
  return false;
}

export function isCapytorioSausageDogMinerVariant(
  variantItemId: string | undefined,
  quality?: CapytorioQualityId | string | null
): boolean {
  if (!variantItemId) return false;
  return (
    (variantItemId === 'burner_mining_drill' ||
      variantItemId === 'electric_mining_drill' ||
      variantItemId === 'big_mining_drill') &&
    quality !== undefined &&
    quality !== null &&
    quality !== 'normal'
  );
}

export type CapytorioBioCrewSpecies =
  | 'meadow_dog'
  | 'lava_dog'
  | 'swamp_dog'
  | 'zappy_dog'
  | 'penguin_crew'
  | 'orbital_helmet_crew';

export interface CapytorioBioCrewProfile {
  readonly surfaceId: string;
  readonly species: CapytorioBioCrewSpecies;
  readonly displayName: string;
  readonly hasNativeShiftKennels: boolean;
  readonly preferredFruitItem: CapytorioItemId;
  readonly wearsSpaceHelmet: boolean;
  readonly isPenguinBody: boolean;
  readonly coatHex: number;
  readonly accentCoatHex: number;
  readonly snoutHex: number;
  readonly pawHex: number;
  readonly bellyHex: number;
  readonly collarHex: number;
  readonly stripeEmissiveHex: number;
  readonly emissiveIntensity: number;
  readonly beeBodyHex: number;
  readonly beeEmissiveHex: number;
}

export const CAPYTORIO_BIO_CREW_PROFILES: Readonly<
  Record<
    'capys_world' | 'lava_world' | 'swamp_world' | 'zappy_world' | 'penguin_world' | 'space_platform',
    CapytorioBioCrewProfile
  >
> = Object.freeze({
  capys_world: Object.freeze({
    surfaceId: 'capys_world',
    species: 'meadow_dog',
    displayName: 'Meadow Sausage-Dog Crew',
    hasNativeShiftKennels: true,
    preferredFruitItem: 'orange' as CapytorioItemId,
    wearsSpaceHelmet: false,
    isPenguinBody: false,
    coatHex: 0xd97706,
    accentCoatHex: 0x451a03,
    snoutHex: 0xd97706,
    pawHex: 0x3b1a07,
    bellyHex: 0xfde68a,
    collarHex: 0xdc2626,
    stripeEmissiveHex: 0x000000,
    emissiveIntensity: 0,
    beeBodyHex: 0xfacc15,
    beeEmissiveHex: 0xca8a04,
  }),
  lava_world: Object.freeze({
    surfaceId: 'lava_world',
    species: 'lava_dog',
    displayName: 'Lava Mega-Dog Crew',
    hasNativeShiftKennels: false,
    preferredFruitItem: 'orange' as CapytorioItemId,
    wearsSpaceHelmet: false,
    isPenguinBody: false,
    coatHex: 0x2c2524,
    accentCoatHex: 0x1c1917,
    snoutHex: 0x3f3430,
    pawHex: 0x18181b,
    bellyHex: 0xff6b1a,
    collarHex: 0xff5a1f,
    stripeEmissiveHex: 0xea580c,
    emissiveIntensity: 0.42,
    beeBodyHex: 0xfb923c,
    beeEmissiveHex: 0xea580c,
  }),
  swamp_world: Object.freeze({
    surfaceId: 'swamp_world',
    species: 'swamp_dog',
    displayName: 'Swamp Marsh-Hound Crew',
    hasNativeShiftKennels: false,
    preferredFruitItem: 'yuzu_melon' as CapytorioItemId,
    wearsSpaceHelmet: false,
    isPenguinBody: false,
    coatHex: 0x4d7c3f,
    accentCoatHex: 0x264628,
    snoutHex: 0x5c8c4a,
    pawHex: 0x1e3a24,
    bellyHex: 0xa3e635,
    collarHex: 0x34d399,
    stripeEmissiveHex: 0x22c55e,
    emissiveIntensity: 0.3,
    beeBodyHex: 0xa3e635,
    beeEmissiveHex: 0x65a30d,
  }),
  zappy_world: Object.freeze({
    surfaceId: 'zappy_world',
    species: 'zappy_dog',
    displayName: 'Static-Fur Zappy Crew',
    hasNativeShiftKennels: false,
    preferredFruitItem: 'orange' as CapytorioItemId,
    wearsSpaceHelmet: false,
    isPenguinBody: false,
    coatHex: 0xb45309,
    accentCoatHex: 0x312e81,
    snoutHex: 0xd97706,
    pawHex: 0x1e1b4b,
    bellyHex: 0x38bdf8,
    collarHex: 0x22d3ee,
    stripeEmissiveHex: 0x06b6d4,
    emissiveIntensity: 0.36,
    beeBodyHex: 0x38bdf8,
    beeEmissiveHex: 0x0284c7,
  }),
  penguin_world: Object.freeze({
    surfaceId: 'penguin_world',
    species: 'penguin_crew',
    displayName: 'Tuxedo Penguin Crew',
    hasNativeShiftKennels: false,
    preferredFruitItem: 'orange' as CapytorioItemId,
    wearsSpaceHelmet: false,
    isPenguinBody: true,
    coatHex: 0x181c24,
    accentCoatHex: 0x0f172a,
    snoutHex: 0xf97316,
    pawHex: 0xf97316,
    bellyHex: 0xf8fafc,
    collarHex: 0xe11d48,
    stripeEmissiveHex: 0x000000,
    emissiveIntensity: 0,
    beeBodyHex: 0x93c5fd,
    beeEmissiveHex: 0x38bdf8,
  }),
  space_platform: Object.freeze({
    surfaceId: 'space_platform',
    species: 'orbital_helmet_crew',
    displayName: 'Orbital Helmet Crew',
    hasNativeShiftKennels: false,
    preferredFruitItem: 'orange' as CapytorioItemId,
    wearsSpaceHelmet: true,
    isPenguinBody: false,
    coatHex: 0xc26a08,
    accentCoatHex: 0x451a03,
    snoutHex: 0xc26a08,
    pawHex: 0x334155,
    bellyHex: 0xfef3c7,
    collarHex: 0x38bdf8,
    stripeEmissiveHex: 0x000000,
    emissiveIntensity: 0,
    beeBodyHex: 0xfde047,
    beeEmissiveHex: 0x38bdf8,
  }),
});

export const FALLBACK_OFFWORLD_BIO_CREW_PROFILE: CapytorioBioCrewProfile = Object.freeze({
  ...CAPYTORIO_BIO_CREW_PROFILES.capys_world,
  surfaceId: 'fallback',
  hasNativeShiftKennels: false,
});

/**
 * Resolves the canonical Multi-Planet Bio Crew profile for any surface ID with zero heap allocations.
 * Empty/nullish surfaceId resolves safely to Capys World; unrecognized non-empty surface IDs
 * resolve safely to Meadow Dog visuals with `hasNativeShiftKennels: false` so off-world surfaces never deadlock.
 */
export function getBioCrewProfileForSurface(
  surfaceId?: string | null
): CapytorioBioCrewProfile {
  if (!surfaceId || surfaceId === 'capys_world') return CAPYTORIO_BIO_CREW_PROFILES.capys_world;
  if (surfaceId === 'lava_world') return CAPYTORIO_BIO_CREW_PROFILES.lava_world;
  if (surfaceId === 'swamp_world') return CAPYTORIO_BIO_CREW_PROFILES.swamp_world;
  if (surfaceId === 'zappy_world') return CAPYTORIO_BIO_CREW_PROFILES.zappy_world;
  if (surfaceId === 'penguin_world') return CAPYTORIO_BIO_CREW_PROFILES.penguin_world;
  if (surfaceId.startsWith('space_platform')) return CAPYTORIO_BIO_CREW_PROFILES.space_platform;
  return FALLBACK_OFFWORLD_BIO_CREW_PROFILE;
}

