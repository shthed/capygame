/**
 * Zero-allocation Living Bio-World Beehive, Flower Blossom, Pollination Fruit Drop,
 * Meadow Harmony Aura, Nectar -> Honey Fuel, and Royal Jelly Quality Queen Bee kernel.
 */

import type { CapytorioItemId } from '../core/CapytorioData';
import {
  CAPYTORIO_QUALITY_ORDER,
  normalizeCapytorioQuality,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import {
  getBioCrewProfileForSurface,
  getCapytorioBeeportHoneyCapacity,
  getCapytorioBeeportMaxBees,
  type CapytorioBeehiveState,
  type CapytorioBioSerializedState,
} from './CapytorioBioContracts';

export const BIO_HONEY_LIMP_SPEED_MULT = 0.35;
export const BIO_HONEY_SORTIE_COST = 0.35;
export const BIO_NECTAR_TO_HONEY_RATE = 1.6; // nectar units/s converted to honey per hive
export const BIO_ROYAL_JELLY_BREED_SEC = 12.0; // seconds per bee quality promotion
export const BIO_POLLINATION_DROPS_EVERY = 2; // ripe fruit drops every 2 bee visits to a blooming tree
export const BIO_TREE_FORAGE_RADIUS_TILES = 65;

export interface BioBeeportMachineLike {
  id: number;
  variantItemId?: string;
  gx: number;
  gz: number;
  quality?: CapytorioQualityId;
  powerSatisfaction01?: number;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
}

export interface BioHoneyStepContext {
  timeSec: number;
  dt: number;
  honeyFuelEnabled: boolean;
  surfaceId: string;
  machines: Iterable<BioBeeportMachineLike>;
  beeports?: ReadonlyArray<BioBeeportMachineLike>;
  mushroomPoleCount?: number;
  hasStandingFruitTreeAt?: (gx: number, gz: number) => boolean;
  sampleChunkPollutionAt?: (gx: number, gz: number) => number;
  onNaturalFruitDrop?: (
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    quality: CapytorioQualityId
  ) => void;
}

export interface BioBloomingTreeTargetOut {
  gx: number;
  gz: number;
  bloom01: number;
}

function hashTile2D(gx: number, gz: number): number {
  let h = Math.imul(gx, 374761393) ^ Math.imul(gz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Deterministic flower bloom phase (`0..1`) for any standing fruit-bearing tree.
 * Trees oscillate smoothly between budding and lush full blossoms over a 90s meadow cycle,
 * keeping roughly ~65% of orchard trees visibly blooming at any instant.
 */
export function computeTreeBloomPhase(gx: number, gz: number, timeSec: number): number {
  const phaseOffset = hashTile2D(gx, gz) * Math.PI * 2;
  const wave = 0.5 + 0.5 * Math.sin(timeSec * ((Math.PI * 2) / 90.0) + phaseOffset);
  return wave < 0.28 ? 0 : Math.min(1, (wave - 0.28) / 0.72);
}

/**
 * Computes positive Meadow Harmony bonus (`0..0.35`) from nearby blooming fruit trees and
 * bioluminescent mushrooms offset against local industrial pollution.
 */
export function computeMeadowHarmonyBonus(
  nearbyBloomingTrees: number,
  nearbyMushrooms: number,
  chunkPollution: number
): number {
  const floraScore =
    Math.min(1.0, nearbyBloomingTrees / 18) * 0.7 +
    Math.min(1.0, nearbyMushrooms / 8) * 0.3;
  const pollutionPenalty = Math.min(1.0, Math.max(0, chunkPollution) / 250) * 0.65;
  return Math.max(0, Math.min(0.35, (floraScore - pollutionPenalty) * 0.35));
}

export class CapytorioBioHoneySystem {
  private readonly hives = new Map<number, CapytorioBeehiveState>();
  private readonly treePollinationCounts = new Map<string, number>();
  private readonly treeLastForageSec = new Map<string, number>();
  private readonly activeHiveIdsScratch: number[] = [];
  private harmonyScanTimer = 0;

  public reset(): void {
    this.hives.clear();
    this.treePollinationCounts.clear();
    this.treeLastForageSec.clear();
    this.activeHiveIdsScratch.length = 0;
    this.harmonyScanTimer = 0;
  }

  public getOrCreateHiveState(
    machineId: number,
    quality?: CapytorioQualityId | null
  ): CapytorioBeehiveState {
    const q = normalizeCapytorioQuality(quality);
    const cap = getCapytorioBeeportHoneyCapacity(q);
    let st = this.hives.get(machineId);
    if (!st) {
      st = {
        machineId,
        quality: q,
        // New beehives start with a welcoming 35% starter comb reserve so bees can immediately forage.
        honeyLevel: Math.round(cap * 0.35),
        honeyCapacity: cap,
        nectarBuffer: 0,
        royalJellyProgress: 0,
        qualityBees: {
          normal: 0,
          uncommon: 0,
          rare: 0,
          epic: 0,
          legendary: 0,
        },
        harmonyBonus01: 0.08,
        nearbyBloomingTrees: 0,
        nectarRatePerMin: 0,
      };
      this.hives.set(machineId, st);
    } else {
      st.quality = q;
      st.honeyCapacity = cap;
      if (st.honeyLevel > cap) st.honeyLevel = cap;
    }
    return st;
  }

  public getHiveState(machineId: number): CapytorioBeehiveState | undefined {
    return this.hives.get(machineId);
  }

  public getAllHives(): IterableIterator<CapytorioBeehiveState> {
    return this.hives.values();
  }

  /**
   * Returns effective bee flight speed multiplier for a beeport based on Honey Fuel + Meadow Harmony.
   */
  public getBeeFlightSpeedMultiplier(
    machineId: number,
    honeyFuelEnabled: boolean,
    quality?: CapytorioQualityId | null
  ): number {
    const st = this.getOrCreateHiveState(machineId, quality);
    if (!honeyFuelEnabled) return 1.0 + st.harmonyBonus01;
    if (st.honeyLevel <= 0.001) return BIO_HONEY_LIMP_SPEED_MULT;
    return 1.0 + st.harmonyBonus01;
  }

  /**
   * Deducts a small honey sip when a bee launches on a logistics/construction/herding sortie.
   * Returns true if full honey fuel was available, false if operating on 0.35x limp fallback.
   */
  public consumeHoneyForSortie(
    machineId: number,
    honeyFuelEnabled: boolean,
    cost: number = BIO_HONEY_SORTIE_COST
  ): boolean {
    if (!honeyFuelEnabled) return true;
    const st = this.hives.get(machineId);
    if (!st) return true;
    if (st.honeyLevel <= 0.001) return false;
    st.honeyLevel = Math.max(0, st.honeyLevel - Math.max(0, cost));
    return true;
  }

  /**
   * Deposits raw nectar brought back by an idle foraging bee into the hive's comb processor.
   */
  public depositForagedNectar(machineId: number, nectarUnits: number): void {
    const st = this.getOrCreateHiveState(machineId);
    st.nectarBuffer = Math.min(st.honeyCapacity, st.nectarBuffer + Math.max(0, nectarUnits));
  }

  /**
   * Picks the highest available bee quality tier stored in this hive for dispatching a sortie.
   */
  public pickBestBeeQualityForHive(machineId: number): CapytorioQualityId {
    const st = this.hives.get(machineId);
    if (!st) return 'normal';
    for (let qi = CAPYTORIO_QUALITY_ORDER.length - 1; qi >= 1; qi--) {
      const qId = CAPYTORIO_QUALITY_ORDER[qi];
      if ((st.qualityBees[qId] ?? 0) > 0) return qId;
    }
    return 'normal';
  }

  /**
   * Records a bee pollination visit to a blooming tree at `(gx, gz)`.
   * Every `BIO_POLLINATION_DROPS_EVERY` visits, the tree naturally ripens and drops fruit onto the ground.
   */
  public recordBeePollinationVisit(
    gx: number,
    gz: number,
    timeSec: number,
    surfaceId: string,
    harmonyBonus01: number,
    onNaturalFruitDrop?: BioHoneyStepContext['onNaturalFruitDrop']
  ): boolean {
    const key = `${gx},${gz}`;
    this.treeLastForageSec.set(key, timeSec);
    const nextCount = (this.treePollinationCounts.get(key) ?? 0) + 1;
    this.treePollinationCounts.set(key, nextCount);
    if (this.treePollinationCounts.size > 1024) {
      // Bound map memory deterministically by clearing oldest entry
      const firstKey = this.treePollinationCounts.keys().next().value;
      if (firstKey !== undefined) {
        this.treePollinationCounts.delete(firstKey);
        this.treeLastForageSec.delete(firstKey);
      }
    }
    if (nextCount % BIO_POLLINATION_DROPS_EVERY === 0) {
      const fruitItem: CapytorioItemId = getBioCrewProfileForSurface(surfaceId).preferredFruitItem;
      // Higher Meadow Harmony can drop juicier Uncommon/Rare ripe fruit!
      const roll = hashTile2D(gx + nextCount * 7, gz - nextCount * 11);
      let fruitQuality: CapytorioQualityId = 'normal';
      if (harmonyBonus01 >= 0.22 && roll < 0.14) fruitQuality = 'rare';
      else if (harmonyBonus01 >= 0.1 && roll < 0.32) fruitQuality = 'uncommon';
      onNaturalFruitDrop?.(gx, gz, fruitItem, fruitQuality);
      return true;
    }
    return false;
  }

  /**
   * Finds a nearby blooming fruit tree for an idle Forager Bee (zero allocations).
   */
  public findNearestBloomingTree(
    centerGx: number,
    centerGz: number,
    radiusTiles: number,
    timeSec: number,
    hasStandingFruitTreeAt: (gx: number, gz: number) => boolean,
    out: BioBloomingTreeTargetOut
  ): boolean {
    const maxR = Math.min(BIO_TREE_FORAGE_RADIUS_TILES, Math.max(4, Math.floor(radiusTiles)));
    let bestDistSq = Infinity;
    let found = false;
    // Spiral-ring sparse sample for O(1) predictable cost even at 65-tile radius
    const step = maxR > 24 ? 2 : 1;
    for (let dz = -maxR; dz <= maxR; dz += step) {
      for (let dx = -maxR; dx <= maxR; dx += step) {
        const dSq = dx * dx + dz * dz;
        if (dSq > maxR * maxR || dSq >= bestDistSq) continue;
        const gx = Math.round(centerGx + dx);
        const gz = Math.round(centerGz + dz);
        if (!hasStandingFruitTreeAt(gx, gz)) continue;
        const bloom = computeTreeBloomPhase(gx, gz, timeSec);
        if (bloom < 0.25) continue;
        const lastVisit = this.treeLastForageSec.get(`${gx},${gz}`);
        if (lastVisit !== undefined && timeSec - lastVisit < 6.0) continue;
        bestDistSq = dSq;
        out.gx = gx;
        out.gz = gz;
        out.bloom01 = bloom;
        found = true;
      }
    }
    return found;
  }

  public step(ctx: BioHoneyStepContext): void {
    const dt = Math.min(0.25, Math.max(0, ctx.dt));
    if (dt <= 0) return;

    this.harmonyScanTimer += dt;
    const doHarmonyScan = this.harmonyScanTimer >= 2.0;
    if (doHarmonyScan) this.harmonyScanTimer = 0;

    this.activeHiveIdsScratch.length = 0;
    const beeportSource = ctx.beeports;
    if (beeportSource !== undefined && beeportSource.length === 0 && this.hives.size === 0) {
      return;
    }

    let totalMushrooms = 0;
    if (ctx.mushroomPoleCount !== undefined) {
      totalMushrooms = ctx.mushroomPoleCount;
    } else if (doHarmonyScan) {
      for (const m of ctx.machines) {
        if (
          m.variantItemId === 'small_electric_pole' ||
          m.variantItemId === 'medium_electric_pole' ||
          m.variantItemId === 'big_electric_pole' ||
          m.variantItemId === 'substation' ||
          m.variantItemId === 'beacon'
        ) {
          totalMushrooms++;
        }
      }
    }

    const hiveIter = beeportSource !== undefined ? beeportSource : ctx.machines;
    for (const m of hiveIter) {
      if (m.variantItemId !== 'beeport') continue;
      this.activeHiveIdsScratch.push(m.id);
      const st = this.getOrCreateHiveState(m.id, m.quality);
      const powerSat = Math.max(0.15, m.powerSatisfaction01 ?? 1.0);

      // 1. Absorb belted/inserter-fed honey or flower_nectar items from hive buffers
      const rawNectar = m.inputBuffer.flower_nectar ?? 0;
      if (rawNectar >= 1 && st.nectarBuffer < st.honeyCapacity) {
        const take = Math.min(Math.floor(rawNectar), Math.ceil(st.honeyCapacity - st.nectarBuffer));
        if (take > 0) {
          m.inputBuffer.flower_nectar = rawNectar - take;
          if ((m.inputBuffer.flower_nectar ?? 0) <= 0) delete m.inputBuffer.flower_nectar;
          st.nectarBuffer = Math.min(st.honeyCapacity, st.nectarBuffer + take);
        }
      }
      const rawHoney = m.inputBuffer.honey ?? 0;
      if (rawHoney >= 1 && st.honeyLevel < st.honeyCapacity) {
        const take = Math.min(Math.floor(rawHoney), Math.ceil(st.honeyCapacity - st.honeyLevel));
        if (take > 0) {
          m.inputBuffer.honey = rawHoney - take;
          if ((m.inputBuffer.honey ?? 0) <= 0) delete m.inputBuffer.honey;
          st.honeyLevel = Math.min(st.honeyCapacity, st.honeyLevel + take * 10);
        }
      }

      // 2. Process buffered nectar -> honey inside the beehive (minimal base power + Meadow Harmony)
      if (st.nectarBuffer > 0 && st.honeyLevel < st.honeyCapacity) {
        const rate = BIO_NECTAR_TO_HONEY_RATE * powerSat * (1 + st.harmonyBonus01);
        const convert = Math.min(st.nectarBuffer, rate * dt);
        st.nectarBuffer -= convert;
        st.honeyLevel = Math.min(st.honeyCapacity, st.honeyLevel + convert * 2.5);
        st.nectarRatePerMin = Math.round(rate * 60);
      } else {
        st.nectarRatePerMin = 0;
      }

      // 3. Royal Jelly -> Quality Queen Bee breeding inside the beehive
      const royalJellyCount = m.inputBuffer.royal_jelly ?? 0;
      const totalStockedBees =
        Math.floor(m.inputBuffer.forager_bee ?? 0) +
        Math.floor(m.outputBuffer.forager_bee ?? 0) +
        Math.floor(m.inputBuffer.worker_bee ?? 0) +
        Math.floor(m.outputBuffer.worker_bee ?? 0);
      const maxBees = getCapytorioBeeportMaxBees(st.quality);
      if (royalJellyCount >= 1 && totalStockedBees > 0) {
        st.royalJellyProgress += dt * powerSat * (1 + st.harmonyBonus01);
        if (st.royalJellyProgress >= BIO_ROYAL_JELLY_BREED_SEC) {
          st.royalJellyProgress -= BIO_ROYAL_JELLY_BREED_SEC;
          m.inputBuffer.royal_jelly = royalJellyCount - 1;
          if ((m.inputBuffer.royal_jelly ?? 0) <= 0) delete m.inputBuffer.royal_jelly;
          // Promote a bee up one quality tier (normal -> uncommon -> rare -> epic -> legendary)
          let promoted = false;
          for (let qi = CAPYTORIO_QUALITY_ORDER.length - 2; qi >= 1; qi--) {
            const curQ = CAPYTORIO_QUALITY_ORDER[qi];
            const nextQ = CAPYTORIO_QUALITY_ORDER[qi + 1];
            if ((st.qualityBees[curQ] ?? 0) > 0) {
              st.qualityBees[curQ] -= 1;
              st.qualityBees[nextQ] = (st.qualityBees[nextQ] ?? 0) + 1;
              promoted = true;
              break;
            }
          }
          if (!promoted) {
            const totalQueens =
              (st.qualityBees.uncommon ?? 0) +
              (st.qualityBees.rare ?? 0) +
              (st.qualityBees.epic ?? 0) +
              (st.qualityBees.legendary ?? 0);
            if (totalQueens < Math.min(totalStockedBees, maxBees)) {
              st.qualityBees.uncommon = (st.qualityBees.uncommon ?? 0) + 1;
            }
          }
        }
      }

      // 4. Periodic Meadow Harmony scan (blooming orchard trees + mushrooms vs chunk pollution)
      if (doHarmonyScan) {
        let bloomingCount = 0;
        if (ctx.hasStandingFruitTreeAt) {
          const r = 18;
          for (let dz = -r; dz <= r; dz += 3) {
            for (let dx = -r; dx <= r; dx += 3) {
              if (dx * dx + dz * dz > r * r) continue;
              const tx = m.gx + 2 + dx;
              const tz = m.gz + 2 + dz;
              if (!ctx.hasStandingFruitTreeAt(tx, tz)) continue;
              if (computeTreeBloomPhase(tx, tz, ctx.timeSec) >= 0.25) {
                bloomingCount++;
              }
            }
          }
        }
        const pollution = ctx.sampleChunkPollutionAt?.(m.gx + 2, m.gz + 2) ?? 0;
        st.nearbyBloomingTrees = bloomingCount;
        st.harmonyBonus01 = computeMeadowHarmonyBonus(bloomingCount, totalMushrooms, pollution);
      }
    }

    // Prune demolished beeports cleanly
    if (this.hives.size > this.activeHiveIdsScratch.length) {
      for (const id of this.hives.keys()) {
        if (!this.activeHiveIdsScratch.includes(id)) {
          this.hives.delete(id);
        }
      }
    }
  }

  public serialize(): NonNullable<CapytorioBioSerializedState['beehives']> {
    const out: NonNullable<CapytorioBioSerializedState['beehives']> = [];
    for (const st of this.hives.values()) {
      out.push({
        machineId: st.machineId,
        quality: st.quality,
        honeyLevel: Math.round(st.honeyLevel * 100) / 100,
        nectarBuffer: Math.round(st.nectarBuffer * 100) / 100,
        royalJellyProgress: Math.round(st.royalJellyProgress * 100) / 100,
        qualityBees: { ...st.qualityBees },
      });
    }
    return out;
  }

  public hydrate(raw: CapytorioBioSerializedState['beehives']): void {
    this.hives.clear();
    if (!Array.isArray(raw)) return;
    for (let i = 0; i < raw.length; i++) {
      const entry = raw[i];
      if (!entry || typeof entry.machineId !== 'number') continue;
      const st = this.getOrCreateHiveState(entry.machineId, entry.quality);
      if (typeof entry.honeyLevel === 'number' && Number.isFinite(entry.honeyLevel)) {
        st.honeyLevel = Math.max(0, Math.min(st.honeyCapacity, entry.honeyLevel));
      }
      if (typeof entry.nectarBuffer === 'number' && Number.isFinite(entry.nectarBuffer)) {
        st.nectarBuffer = Math.max(0, entry.nectarBuffer);
      }
      if (
        typeof entry.royalJellyProgress === 'number' &&
        Number.isFinite(entry.royalJellyProgress)
      ) {
        st.royalJellyProgress = Math.max(0, entry.royalJellyProgress);
      }
      if (entry.qualityBees) {
        st.qualityBees.uncommon = Math.max(0, Math.floor(entry.qualityBees.uncommon ?? 0));
        st.qualityBees.rare = Math.max(0, Math.floor(entry.qualityBees.rare ?? 0));
        st.qualityBees.epic = Math.max(0, Math.floor(entry.qualityBees.epic ?? 0));
        st.qualityBees.legendary = Math.max(0, Math.floor(entry.qualityBees.legendary ?? 0));
      }
    }
  }
}
