import {
  RECIPE_BY_ID,
  type CapytorioItemId,
  type CapytorioRecipeSpec,
} from '../core/CapytorioData';

export const CAPYTORIO_QUALITY_ORDER = [
  'normal',
  'uncommon',
  'rare',
  'epic',
  'legendary',
] as const;

export type CapytorioQualityId = (typeof CAPYTORIO_QUALITY_ORDER)[number];

export interface CapytorioQualityTierInfo {
  readonly id: CapytorioQualityId;
  readonly name: string;
  readonly level: 0 | 1 | 2 | 3 | 5;
  readonly dots: 1 | 2 | 3 | 4 | 5;
  readonly statMultiplier: number;
  readonly beaconDistributionEfficiency: number;
  readonly beaconPowerMultiplier: number;
  readonly miningDrillDrainMultiplier: number;
  readonly scienceDrainMultiplier: number;
  /** Factorio 2.1.26 science pack durability multiplier (`1x / 2x / 3x / 4x / 6x` effective research cycles per pack). */
  readonly sciencePackDurabilityMultiplier: number;
  /** Factorio 2.1.26 cargo wagon inventory multiplier (`1.0 / 1.25 / 1.5 / 1.75 / 2.5`). */
  readonly cargoWagonInventoryMultiplier: number;
  /** Factorio 2.1.26 locomotive tractive power multiplier (`1.0 / 1.2 / 1.4 / 1.6 / 2.0`). */
  readonly locomotivePowerMultiplier: number;
  /** Factorio 2.1.26 rolling stock max speed multiplier (`1.0 / 1.03 / 1.06 / 1.09 / 1.15`). */
  readonly rollingStockMaxSpeedMultiplier: number;
  readonly colorHex: string;
  readonly requiredTechId: string | null;
}

export const CAPYTORIO_QUALITY_TIERS: Readonly<Record<CapytorioQualityId, CapytorioQualityTierInfo>> =
  Object.freeze({
    normal: Object.freeze({
      id: 'normal',
      name: 'Normal',
      level: 0,
      dots: 1,
      statMultiplier: 1.0,
      beaconDistributionEfficiency: 1.5,
      beaconPowerMultiplier: 1.0,
      miningDrillDrainMultiplier: 1.0,
      scienceDrainMultiplier: 1.0,
      sciencePackDurabilityMultiplier: 1.0,
      cargoWagonInventoryMultiplier: 1.0,
      locomotivePowerMultiplier: 1.0,
      rollingStockMaxSpeedMultiplier: 1.0,
      colorHex: '#94a3b8',
      requiredTechId: null,
    }),
    uncommon: Object.freeze({
      id: 'uncommon',
      name: 'Uncommon',
      level: 1,
      dots: 2,
      statMultiplier: 1.3,
      beaconDistributionEfficiency: 1.7,
      beaconPowerMultiplier: 0.8333,
      miningDrillDrainMultiplier: 0.8333,
      scienceDrainMultiplier: 0.99,
      sciencePackDurabilityMultiplier: 2.0,
      cargoWagonInventoryMultiplier: 1.25,
      locomotivePowerMultiplier: 1.2,
      rollingStockMaxSpeedMultiplier: 1.03,
      colorHex: '#22c55e',
      requiredTechId: 'quality_module',
    }),
    rare: Object.freeze({
      id: 'rare',
      name: 'Rare',
      level: 2,
      dots: 3,
      statMultiplier: 1.6,
      beaconDistributionEfficiency: 1.9,
      beaconPowerMultiplier: 0.6667,
      miningDrillDrainMultiplier: 0.6667,
      scienceDrainMultiplier: 0.98,
      sciencePackDurabilityMultiplier: 3.0,
      cargoWagonInventoryMultiplier: 1.5,
      locomotivePowerMultiplier: 1.4,
      rollingStockMaxSpeedMultiplier: 1.06,
      colorHex: '#3b82f6',
      requiredTechId: 'quality_module',
    }),
    epic: Object.freeze({
      id: 'epic',
      name: 'Epic',
      level: 3,
      dots: 4,
      statMultiplier: 1.9,
      beaconDistributionEfficiency: 2.1,
      beaconPowerMultiplier: 0.5,
      miningDrillDrainMultiplier: 0.5,
      scienceDrainMultiplier: 0.97,
      sciencePackDurabilityMultiplier: 4.0,
      cargoWagonInventoryMultiplier: 1.75,
      locomotivePowerMultiplier: 1.6,
      rollingStockMaxSpeedMultiplier: 1.09,
      colorHex: '#a855f7',
      requiredTechId: 'epic_quality',
    }),
    legendary: Object.freeze({
      id: 'legendary',
      name: 'Legendary',
      level: 5,
      dots: 5,
      statMultiplier: 2.5,
      beaconDistributionEfficiency: 2.5,
      beaconPowerMultiplier: 0.1667,
      miningDrillDrainMultiplier: 0.1667,
      scienceDrainMultiplier: 0.95,
      sciencePackDurabilityMultiplier: 6.0,
      cargoWagonInventoryMultiplier: 2.5,
      locomotivePowerMultiplier: 2.0,
      rollingStockMaxSpeedMultiplier: 1.15,
      colorHex: '#f59e0b',
      requiredTechId: 'legendary_quality',
    }),
  });

export function isCapytorioQualityId(raw: unknown): raw is CapytorioQualityId {
  return (
    raw === 'normal' ||
    raw === 'uncommon' ||
    raw === 'rare' ||
    raw === 'epic' ||
    raw === 'legendary'
  );
}

export function normalizeCapytorioQuality(raw: unknown): CapytorioQualityId {
  return isCapytorioQualityId(raw) ? raw : 'normal';
}

export function getCapytorioQualityInfo(
  quality?: CapytorioQualityId | null
): CapytorioQualityTierInfo {
  return CAPYTORIO_QUALITY_TIERS[normalizeCapytorioQuality(quality)];
}

export function getCapytorioQualityIndex(quality?: CapytorioQualityId | null): number {
  const q = normalizeCapytorioQuality(quality);
  return CAPYTORIO_QUALITY_ORDER.indexOf(q);
}

export function getMaxUnlockedQuality(unlockedTechs: ReadonlySet<string>): CapytorioQualityId {
  if (unlockedTechs.has('legendary_quality')) return 'legendary';
  if (unlockedTechs.has('epic_quality')) return 'epic';
  if (unlockedTechs.has('quality_module')) return 'rare';
  return 'normal';
}

const QUALITY_KEY_CACHE_UNCOMMON = new Map<string, string>();
const QUALITY_KEY_CACHE_RARE = new Map<string, string>();
const QUALITY_KEY_CACHE_EPIC = new Map<string, string>();
const QUALITY_KEY_CACHE_LEGENDARY = new Map<string, string>();

/**
 * Encodes an `(itemId, quality)` pair into a compact string key.
 * Normal quality returns the bare `itemId` for 100% zero-overhead backward compatibility.
 * Non-normal keys are memoized per quality tier to eliminate hot-path template allocations (S-9).
 */
export function encodeQualityItemKey(
  itemId: CapytorioItemId,
  quality?: CapytorioQualityId | null
): string {
  if (!quality || quality === 'normal') return itemId;
  let cache: Map<string, string> | null = null;
  if (quality === 'uncommon') cache = QUALITY_KEY_CACHE_UNCOMMON;
  else if (quality === 'rare') cache = QUALITY_KEY_CACHE_RARE;
  else if (quality === 'epic') cache = QUALITY_KEY_CACHE_EPIC;
  else if (quality === 'legendary') cache = QUALITY_KEY_CACHE_LEGENDARY;
  else {
    const q = normalizeCapytorioQuality(quality);
    if (q === 'normal') return itemId;
    return encodeQualityItemKey(itemId, q);
  }
  let cached = cache.get(itemId);
  if (cached === undefined) {
    cached = `${itemId}@${quality}`;
    cache.set(itemId, cached);
  }
  return cached;
}

export interface DecodedQualityItemKey {
  itemId: CapytorioItemId;
  quality: CapytorioQualityId;
}

export function decodeQualityItemKey(
  rawKey: string,
  out: DecodedQualityItemKey = { itemId: '', quality: 'normal' }
): DecodedQualityItemKey {
  const atIdx = rawKey.indexOf('@');
  if (atIdx <= 0) {
    out.itemId = rawKey;
    out.quality = 'normal';
    return out;
  }
  const maybeQ = rawKey.slice(atIdx + 1);
  if (isCapytorioQualityId(maybeQ)) {
    out.itemId = rawKey.slice(0, atIdx);
    out.quality = maybeQ;
    return out;
  }
  out.itemId = rawKey;
  out.quality = 'normal';
  return out;
}

/**
 * Authentic Factorio 2.0 Quality roll:
 * - First step up occurs with probability `qualityBonus01` (clamped 0..1).
 * - Each subsequent step chains with 10% (`0.1`) probability until reaching `maxUnlockedQuality`.
 */
export function rollCapytorioQualityUpgrade(
  baseQuality: CapytorioQualityId,
  qualityBonus01: number,
  maxUnlockedQuality: CapytorioQualityId,
  rand: () => number = Math.random
): CapytorioQualityId {
  const baseIdx = getCapytorioQualityIndex(baseQuality);
  const maxIdx = getCapytorioQualityIndex(maxUnlockedQuality);
  if (qualityBonus01 <= 0 || baseIdx >= maxIdx) {
    return CAPYTORIO_QUALITY_ORDER[Math.min(baseIdx, maxIdx)];
  }
  const clampedChance = Math.max(0, Math.min(1, qualityBonus01));
  if (rand() >= clampedChance) {
    return baseQuality;
  }
  let currentIdx = baseIdx + 1;
  while (currentIdx < maxIdx && rand() < 0.1) {
    currentIdx++;
  }
  return CAPYTORIO_QUALITY_ORDER[currentIdx];
}

/**
 * Authentic Factorio 2.0 diminishing-returns Beacon distribution profile:
 *   efficiency = beaconQualityDistributionEfficiency / sqrt(beaconCount)
 * For Normal beacons: 1 beacon -> 1.5, 2 -> 1.061, 4 -> 0.75, 8 -> 0.530.
 */
export function computeFactorio20BeaconTransmissionScale(
  beaconCount: number,
  beaconQuality: CapytorioQualityId = 'normal'
): number {
  if (beaconCount <= 0) return 0;
  const distEff = getCapytorioQualityInfo(beaconQuality).beaconDistributionEfficiency;
  return distEff / Math.sqrt(beaconCount);
}

/**
 * Positive module bonuses scale by `+30%/level` (`statMultiplier`), while penalties stay constant.
 */
export function scaleModuleDeltaForQuality(
  delta: number,
  quality: CapytorioQualityId = 'normal',
  isPowerDelta: boolean = false
): number {
  const mult = getCapytorioQualityInfo(quality).statMultiplier;
  if (isPowerDelta) {
    // Negative power delta (efficiency module) is a positive benefit -> scales with quality
    return delta < 0 ? delta * mult : delta;
  }
  return delta > 0 ? delta * mult : delta;
}

export interface RecyclerSalvageOutput {
  item: CapytorioItemId;
  count: number;
  quality: CapytorioQualityId;
}

/**
 * Computes Recycler salvage outputs for 1 unit of `inputItem` at `inputQuality`:
 * - Uses synthesized `${inputItem}_recycling` recipe when present (including 12-output `scrap_recycling`).
 * - Otherwise reverses the canonical crafting recipe at 25% expected ingredient return (fractional roll).
 * - Self-recycles raw/non-decomposable items at 25% return.
 * - Rolls Quality upgrades when the Recycler holds Quality modules.
 */
export function computeRecyclerSalvageOutputs(
  inputItem: CapytorioItemId,
  inputQuality: CapytorioQualityId,
  qualityBonus01: number,
  maxUnlockedQuality: CapytorioQualityId,
  rand: () => number = Math.random
): RecyclerSalvageOutput[] {
  const outputs: RecyclerSalvageOutput[] = [];
  const recRecipe: CapytorioRecipeSpec | undefined = RECIPE_BY_ID.get(`${inputItem}_recycling`);

  if (recRecipe && recRecipe.solidResults && recRecipe.solidResults.length > 0) {
    let sharedRoll: number | null = null;
    for (let i = 0; i < recRecipe.solidResults.length; i++) {
      const outSpec = recRecipe.solidResults[i];
      if (
        typeof outSpec.sharedProbabilityMin === 'number' &&
        typeof outSpec.sharedProbabilityMax === 'number'
      ) {
        if (sharedRoll === null) sharedRoll = rand();
        if (sharedRoll >= outSpec.sharedProbabilityMin && sharedRoll < outSpec.sharedProbabilityMax) {
          const outQ = rollCapytorioQualityUpgrade(
            inputQuality,
            qualityBonus01,
            maxUnlockedQuality,
            rand
          );
          outputs.push({ item: outSpec.item, count: Math.max(1, outSpec.count), quality: outQ });
        }
        continue;
      }
      const prob = typeof outSpec.probability === 'number' ? outSpec.probability : 1;
      const expected = outSpec.count * prob;
      const whole = Math.floor(expected);
      const frac = expected - whole;
      const count = whole + (frac > 0 && rand() < frac ? 1 : 0);
      if (count > 0) {
        const outQ = rollCapytorioQualityUpgrade(
          inputQuality,
          qualityBonus01,
          maxUnlockedQuality,
          rand
        );
        outputs.push({ item: outSpec.item, count, quality: outQ });
      }
    }
    return outputs;
  }

  // Fallback: reverse primary crafting recipe at 25% solid ingredient recovery
  const baseRecipe = RECIPE_BY_ID.get(inputItem);
  if (baseRecipe && baseRecipe.ingredients.length > 0) {
    const batchOut = Math.max(1, baseRecipe.resultCount);
    let anySolid = false;
    for (let i = 0; i < baseRecipe.ingredients.length; i++) {
      const ing = baseRecipe.ingredients[i];
      anySolid = true;
      const expected = (ing.count / batchOut) * 0.25;
      const whole = Math.floor(expected);
      const frac = expected - whole;
      const count = whole + (frac > 0 && rand() < frac ? 1 : 0);
      if (count > 0) {
        const outQ = rollCapytorioQualityUpgrade(
          inputQuality,
          qualityBonus01,
          maxUnlockedQuality,
          rand
        );
        outputs.push({ item: ing.item, count, quality: outQ });
      }
    }
    if (anySolid) return outputs;
  }

  // Raw ore/plate/fuel self-recycling at 25% return
  if (rand() < 0.25) {
    const outQ = rollCapytorioQualityUpgrade(
      inputQuality,
      qualityBonus01,
      maxUnlockedQuality,
      rand
    );
    outputs.push({ item: inputItem, count: 1, quality: outQ });
  }
  return outputs;
}
