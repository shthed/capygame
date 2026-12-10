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
