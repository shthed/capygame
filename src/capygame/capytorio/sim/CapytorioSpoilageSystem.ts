import {
  getCapytorioItemMeta,
  getCapytorioItemStackSize,
  isCapytorioStorageChest,
  type CapytorioItemId,
} from '../core/CapytorioData.ts';
import {
  decodeQualityItemKey,
  encodeQualityItemKey,
  getCapytorioQualityInfo,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem.ts';
import type { CapytorioSavedSpoilageState } from '../core/CapytorioSaveEnvelope.ts';
import type { CapytorioSwampWorldSpoilageEvent } from '../planets/CapytorioPlanetContracts.ts';

/**
 * Computes effective spoilage duration (seconds) for an item at a given Quality tier.
 * Factorio 2.1.26 Space Age rule: higher-quality spoilable items last longer by `statMultiplier`
 * (`1.0x / 1.3x / 1.6x / 1.9x / 2.5x`). Returns `0` for non-spoilable items.
 */
export function getEffectiveSpoilDurationSec(
  itemId: CapytorioItemId,
  quality: CapytorioQualityId = 'normal'
): number {
  const meta = getCapytorioItemMeta(itemId);
  if (!meta.spoilTicks || meta.spoilTicks <= 0) return 0;
  const baseSec = meta.spoilTicks / 60;
  const mult = getCapytorioQualityInfo(quality).statMultiplier;
  return baseSec * mult;
}

export interface CapytorioSpoilageSlotExtractResult {
  qty: number;
  freshness01: number;
}

export interface CapytorioSpoilageMachineRef {
  id: number;
  type: string;
  variantItemId?: string;
  gx: number;
  gz: number;
  holdingItem?: CapytorioItemId | null;
  inserterHeldCount?: number;
  holdingSpoilage01?: number;
  inserterPhase?: 'idle_pickup' | 'reaching' | 'carrying' | 'returning';
  beltItems?: Array<{
    uid?: number;
    item: CapytorioItemId;
    quality?: CapytorioQualityId;
    stackCount?: number;
    spoilage01?: number;
  }>;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
  siloState?: {
    cargoInventory: Partial<Record<CapytorioItemId, number>>;
  };
}

export interface CapytorioSpoilageWagonRef {
  trainId: number;
  carId: number;
  gx: number;
  gz: number;
  cargoInventory: Partial<Record<CapytorioItemId, number>>;
}

export interface CapytorioSpoilageBotNetRef {
  readonly botState: Uint8Array;
  readonly carryItem: Array<CapytorioItemId | null>;
  readonly carryCount: Int32Array;
  readonly carryFreshness01: Float32Array;
  readonly posX: Float32Array;
  readonly posZ: Float32Array;
}

export type CapytorioSpoilageEggHatchCallback = (
  eggItemId: 'sausage_pup' | 'swamp_pup',
  gx: number,
  gz: number
) => 'hatch_meadow_dog' | 'hatch_swamp_dog' | 'spoilage';

interface SlotStackRecord {
  /** Flat interleaved [qty0, fresh0, qty1, fresh1, ...] */
  data: Float32Array;
  count: number;
}

const MAX_SLOTS_PER_KEY = 64;
const INITIAL_SLOTS_CAP = 8;
const SLOT_MERGE_FRESHNESS_EPS = 0.02;
const BOT_STATE_TO_DROPOFF_CODE = 2;
/** Per-event live-spawn cap so huge expired stacks (e.g. 200 pocket pups) never spawn 200 pathfinders in 1 frame; any remainder turns into spoilage rather than vanishing. */
const MAX_PUP_HATCH_PER_EVENT = 12;

const _decodeScratch: { itemId: CapytorioItemId; quality: CapytorioQualityId } = {
  itemId: 'iron_ore',
  quality: 'normal',
};
const _hatchResultScratch: {
  outcome: 'hatch_meadow_dog' | 'hatch_swamp_dog' | 'spoilage';
  hatchedCount: number;
  spoilageRemainder: number;
} = {
  outcome: 'spoilage',
  hatchedCount: 0,
  spoilageRemainder: 0,
};
/** Fast O(1) null-prototype cache mapping raw item keys (e.g. 'iron_plate', 'yuzu_melon@rare') to spoil duration in seconds (0 = non-spoilable). */
const _rawKeySpoilDurationCache: Record<string, number> = Object.create(null);
let _rawKeySpoilDurationCacheSize = 0;

function getCachedRawKeySpoilDurationSec(rawKey: string): number {
  const cached = _rawKeySpoilDurationCache[rawKey];
  if (cached !== undefined) return cached;
  decodeQualityItemKey(rawKey, _decodeScratch);
  const dur = getEffectiveSpoilDurationSec(_decodeScratch.itemId, _decodeScratch.quality);
  if (_rawKeySpoilDurationCacheSize < 512) {
    _rawKeySpoilDurationCache[rawKey] = dur;
    _rawKeySpoilDurationCacheSize++;
  }
  return dur;
}
const _pruneKeysScratch: string[] = [];
const _pruneIdsScratch: number[] = [];
const _removeKeysScratch: string[] = [];
const _addItemKeysScratch: string[] = [];
const _addItemCountsScratch: number[] = [];
const _liveMachineIdsScratch = new Set<number>();
const _liveSlotKeysScratch = new Set<string>();

function clampFreshness01(v: number): number {
  if (!Number.isFinite(v)) return 1.0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Returns true if machine `m` uses per-slot stack freshness tracking on its `outputBuffer`
 * (storage chests, Cargo landing pad, Space platform hub).
 */
export function isSlotTrackedOutputContainer(m: {
  type: string;
  variantItemId?: string;
}): boolean {
  return (
    isCapytorioStorageChest(m as Parameters<typeof isCapytorioStorageChest>[0]) ||
    m.variantItemId === 'cargo_landing_pad' ||
    m.variantItemId === 'space_platform_hub'
  );
}

/**
 * Cross-surface zero-allocation Factorio 2.1.26 Spoilage & Freshness engine.
 *
 * Active on EVERY surface (`capys_world`, all 5 planets, and Space Platforms) so Biolabs,
 * interplanetary hubs, chests, cargo wagons, rocket silos, belts, pockets, and in-flight
 * logistic bots preserve and advance item freshness accurately everywhere.
 *
 * Dual storage model:
 * 1. Per-slot stack freshness sidecar (`Float32Array` `[qty, freshness01]` pairs) on chests,
 *    cargo landing pads, space platform hubs, rocket silos, and cargo wagons so `spoiled_first`
 *    and `freshest_first` inserters extract the exact oldest or freshest stack.
 * 2. Weighted-average freshness buckets on machine input/output buffers, player pockets, and
 *    in-flight logistic bot SoA arrays (`carryFreshness01`).
 */
export class CapytorioSpoilageSystem {
  // Per-slot stack freshness sidecars keyed by:
  //   c:<machineId>:<itemKey>       (storage chests, landing pads, hubs)
  //   silo:<machineId>:<itemKey>    (rocket silo cargo)
  //   w:<trainId>:<carId>:<itemKey> (cargo wagons)
  private readonly slotStacks = new Map<string, SlotStackRecord>();

  // Weighted-average freshness buckets
  private readonly machineInFreshness = new Map<number, Map<string, number>>();
  private readonly machineOutFreshness = new Map<number, Map<string, number>>();
  private readonly pocketFreshness = new Map<string, number>();
  private readonly otherFreshness = new Map<string, number>();

  // Telemetry & recent event ring buffer
  public totalItemsSpoiled = 0;
  public totalEggsHatched = 0;
  private readonly sliceAccumDt = new Float64Array(8);
  private nextSliceIdx = 0;
  private hasActiveSpoilables = false;
  private sawSpoilableThisStep = false;
  private readonly recentEvents: CapytorioSwampWorldSpoilageEvent[] = [];

  private getOrCreateMachineMap(
    store: Map<number, Map<string, number>>,
    machineId: number
  ): Map<string, number> {
    let map = store.get(machineId);
    if (!map) {
      map = new Map<string, number>();
      store.set(machineId, map);
    }
    return map;
  }

  private getOrCreateSlotRecord(slotKey: string): SlotStackRecord {
    let rec = this.slotStacks.get(slotKey);
    if (!rec) {
      rec = {
        data: new Float32Array(INITIAL_SLOTS_CAP * 2),
        count: 0,
      };
      this.slotStacks.set(slotKey, rec);
    }
    return rec;
  }

  private ensureSlotCapacity(rec: SlotStackRecord, neededSlots: number): void {
    const curCap = rec.data.length >>> 1;
    if (neededSlots <= curCap) return;
    const nextCap = Math.min(MAX_SLOTS_PER_KEY, Math.max(neededSlots, curCap * 2));
    const nextData = new Float32Array(nextCap * 2);
    nextData.set(rec.data.subarray(0, rec.count * 2));
    rec.data = nextData;
  }

  private static readonly chestKeyCache = new Map<number, Map<string, string>>();
  private static readonly siloKeyCache = new Map<number, Map<string, string>>();
  private static readonly wagonKeyCache = new Map<number, Map<string, string>>();

  public static chestSlotKey(machineId: number, itemKey: string): string {
    if (CapytorioSpoilageSystem.chestKeyCache.size > 4096) {
      CapytorioSpoilageSystem.chestKeyCache.clear();
    }
    let inner = CapytorioSpoilageSystem.chestKeyCache.get(machineId);
    if (!inner) {
      inner = new Map<string, string>();
      CapytorioSpoilageSystem.chestKeyCache.set(machineId, inner);
    }
    let key = inner.get(itemKey);
    if (key === undefined) {
      key = `c:${machineId}:${itemKey}`;
      inner.set(itemKey, key);
    }
    return key;
  }

  public static siloSlotKey(machineId: number, itemKey: string): string {
    if (CapytorioSpoilageSystem.siloKeyCache.size > 1024) {
      CapytorioSpoilageSystem.siloKeyCache.clear();
    }
    let inner = CapytorioSpoilageSystem.siloKeyCache.get(machineId);
    if (!inner) {
      inner = new Map<string, string>();
      CapytorioSpoilageSystem.siloKeyCache.set(machineId, inner);
    }
    let key = inner.get(itemKey);
    if (key === undefined) {
      key = `silo:${machineId}:${itemKey}`;
      inner.set(itemKey, key);
    }
    return key;
  }

  public static wagonSlotKey(trainId: number, carId: number, itemKey: string): string {
    if (carId < 0 || carId > 0xffff) {
      return `w:${trainId}:${carId}:${itemKey}`;
    }
    if (CapytorioSpoilageSystem.wagonKeyCache.size > 2048) {
      CapytorioSpoilageSystem.wagonKeyCache.clear();
    }
    const pairKey = trainId * 65536 + (carId & 0xffff);
    let inner = CapytorioSpoilageSystem.wagonKeyCache.get(pairKey);
    if (!inner) {
      inner = new Map<string, string>();
      CapytorioSpoilageSystem.wagonKeyCache.set(pairKey, inner);
    }
    let key = inner.get(itemKey);
    if (key === undefined) {
      key = `w:${trainId}:${carId}:${itemKey}`;
      inner.set(itemKey, key);
    }
    return key;
  }

  /**
   * Checks whether `rawItemKey` (which may carry `@quality`) is spoilable.
   */
  public isItemSpoilable(rawItemKey: string): boolean {
    return getCachedRawKeySpoilDurationSec(rawItemKey) > 0;
  }

  /**
   * Inserts `qty` items at `freshness01` into a per-slot container sidecar.
   * Non-spoilable items are ignored (zero overhead for iron/copper/etc.).
   */
  public insertIntoContainerSlots(
    slotKey: string,
    rawItemKey: string,
    qty: number,
    freshness01: number
  ): void {
    if (qty <= 0 || !this.isItemSpoilable(rawItemKey)) return;
    decodeQualityItemKey(rawItemKey, _decodeScratch);
    const stackSize = Math.max(1, getCapytorioItemStackSize(_decodeScratch.itemId));
    const f = clampFreshness01(freshness01);
    const rec = this.getOrCreateSlotRecord(slotKey);
    let rem = qty;

    // 1. Try to merge into an existing partial slot with matching freshness (within EPS)
    for (let s = 0; s < rec.count && rem > 0; s++) {
      const idx = s * 2;
      const curQ = rec.data[idx];
      const curF = rec.data[idx + 1];
      if (curQ < stackSize && Math.abs(curF - f) <= SLOT_MERGE_FRESHNESS_EPS) {
        const add = Math.min(rem, stackSize - curQ);
        rec.data[idx + 1] = (curQ * curF + add * f) / (curQ + add);
        rec.data[idx] = curQ + add;
        rem -= add;
      }
    }

    // 2. Open new stack slots preserving exact freshness
    while (rem > 0 && rec.count < MAX_SLOTS_PER_KEY) {
      const add = Math.min(rem, stackSize);
      this.ensureSlotCapacity(rec, rec.count + 1);
      const idx = rec.count * 2;
      rec.data[idx] = add;
      rec.data[idx + 1] = f;
      rec.count += 1;
      rem -= add;
    }

    // 3. Overflow past MAX_SLOTS_PER_KEY: weighted-average merge into closest-freshness slot
    if (rem > 0 && rec.count > 0) {
      let bestS = 0;
      let bestDiff = Infinity;
      for (let s = 0; s < rec.count; s++) {
        const diff = Math.abs(rec.data[s * 2 + 1] - f);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestS = s;
        }
      }
      const idx = bestS * 2;
      const curQ = rec.data[idx];
      const curF = rec.data[idx + 1];
      rec.data[idx + 1] = (curQ * curF + rem * f) / (curQ + rem);
      rec.data[idx] = curQ + rem;
    }
  }

  /**
   * Extracts up to `qty` items from a per-slot container sidecar obeying `priority`
   * (`'spoiled_first'`, `'freshest_first'`, or `'default'`), writing results into `out` (zero-alloc).
   */
  public extractFromContainerSlots(
    slotKey: string,
    rawItemKey: string,
    qty: number,
    priority: 'none' | 'default' | 'spoiled_first' | 'freshest_first',
    out: CapytorioSpoilageSlotExtractResult
  ): void {
    out.qty = 0;
    out.freshness01 = 1.0;
    if (qty <= 0 || !this.isItemSpoilable(rawItemKey)) {
      out.qty = Math.max(0, qty);
      return;
    }
    const rec = this.slotStacks.get(slotKey);
    if (!rec || rec.count === 0) {
      out.qty = qty;
      let fallbackFresh = this.otherFreshness.get(slotKey);
      if (fallbackFresh === undefined && slotKey.startsWith('c:')) {
        const c2 = slotKey.indexOf(':', 2);
        if (c2 > 2) {
          const mid = Number(slotKey.slice(2, c2));
          if (Number.isFinite(mid)) {
            fallbackFresh = this.machineOutFreshness.get(mid)?.get(slotKey.slice(c2 + 1));
          }
        }
      }
      out.freshness01 = fallbackFresh !== undefined ? clampFreshness01(fallbackFresh) : 1.0;
      return;
    }

    let rem = qty;
    let totalTaken = 0;
    let weightedFreshSum = 0;

    while (rem > 0 && rec.count > 0) {
      let chosenS = rec.count - 1;
      if (priority === 'spoiled_first') {
        let minF = Infinity;
        for (let s = 0; s < rec.count; s++) {
          const f = rec.data[s * 2 + 1];
          if (f < minF) {
            minF = f;
            chosenS = s;
          }
        }
      } else if (priority === 'freshest_first') {
        let maxF = -Infinity;
        for (let s = 0; s < rec.count; s++) {
          const f = rec.data[s * 2 + 1];
          if (f > maxF) {
            maxF = f;
            chosenS = s;
          }
        }
      }

      const idx = chosenS * 2;
      const avail = rec.data[idx];
      const slotF = rec.data[idx + 1];
      const take = Math.min(rem, avail);
      totalTaken += take;
      weightedFreshSum += take * slotF;
      rem -= take;

      const left = avail - take;
      if (left <= 1e-6) {
        const lastIdx = (rec.count - 1) * 2;
        if (chosenS !== rec.count - 1) {
          rec.data[idx] = rec.data[lastIdx];
          rec.data[idx + 1] = rec.data[lastIdx + 1];
        }
        rec.count -= 1;
      } else {
        rec.data[idx] = left;
      }
    }

    if (rec.count === 0) {
      this.slotStacks.delete(slotKey);
    }

    if (rem > 0) {
      // Untracked surplus defaults to fresh (1.0)
      totalTaken += rem;
      weightedFreshSum += rem;
    }
    out.qty = totalTaken;
    out.freshness01 = totalTaken > 0 ? clampFreshness01(weightedFreshSum / totalTaken) : 1.0;
  }

  /**
   * Peeks the effective freshness of a per-slot container sidecar for inserter candidate scoring.
   */
  public peekContainerSlotFreshness01(
    slotKey: string,
    priority: 'none' | 'default' | 'spoiled_first' | 'freshest_first' = 'default'
  ): number {
    const rec = this.slotStacks.get(slotKey);
    if (!rec || rec.count === 0) return 1.0;
    if (priority === 'spoiled_first') {
      let minF = Infinity;
      for (let s = 0; s < rec.count; s++) {
        const f = rec.data[s * 2 + 1];
        if (f < minF) minF = f;
      }
      return minF === Infinity ? 1.0 : minF;
    }
    if (priority === 'freshest_first') {
      let maxF = -Infinity;
      for (let s = 0; s < rec.count; s++) {
        const f = rec.data[s * 2 + 1];
        if (f > maxF) maxF = f;
      }
      return maxF === -Infinity ? 1.0 : maxF;
    }
    let totalQ = 0;
    let sumQF = 0;
    for (let s = 0; s < rec.count; s++) {
      const q = rec.data[s * 2];
      totalQ += q;
      sumQF += q * rec.data[s * 2 + 1];
    }
    return totalQ > 0 ? clampFreshness01(sumQF / totalQ) : 1.0;
  }

  /**
   * Reconciles a per-slot sidecar against the actual integer item count in a chest/silo/wagon buffer
   * (handling direct UI/test/player mutations cleanly).
   */
  private reconcileSlotRecord(
    slotKey: string,
    rawItemKey: string,
    actualQty: number,
    stackSize: number
  ): SlotStackRecord | undefined {
    if (actualQty <= 0) {
      this.slotStacks.delete(slotKey);
      return undefined;
    }
    let rec = this.slotStacks.get(slotKey);
    if (!rec || rec.count === 0) {
      this.insertIntoContainerSlots(slotKey, rawItemKey, actualQty, 1.0);
      return this.slotStacks.get(slotKey);
    }
    let tracked = 0;
    for (let s = 0; s < rec.count; s++) {
      tracked += rec.data[s * 2];
    }
    const diff = actualQty - tracked;
    if (diff > 1e-4) {
      this.insertIntoContainerSlots(slotKey, rawItemKey, diff, 1.0);
      rec = this.slotStacks.get(slotKey);
    } else if (diff < -1e-4) {
      let toTrim = -diff;
      while (toTrim > 1e-4 && rec.count > 0) {
        const idx = (rec.count - 1) * 2;
        const avail = rec.data[idx];
        if (avail <= toTrim + 1e-4) {
          toTrim -= avail;
          rec.count -= 1;
        } else {
          rec.data[idx] = avail - toTrim;
          toTrim = 0;
        }
      }
      if (rec.count === 0) {
        this.slotStacks.delete(slotKey);
        return undefined;
      }
    }
    // Keep stackSize reference used to avoid unused-param warning
    if (stackSize <= 0) return rec;
    return rec;
  }

  /**
   * Blends added spoilable items into a machine's `inputBuffer` weighted-average freshness bucket.
   */
  public blendMachineInputFreshness(
    machineId: number,
    rawItemKey: string,
    existingQty: number,
    addedQty: number,
    addedFreshness01: number
  ): void {
    if (addedQty <= 0 || !this.isItemSpoilable(rawItemKey)) return;
    const f = clampFreshness01(addedFreshness01);
    const map = this.getOrCreateMachineMap(this.machineInFreshness, machineId);
    const prevQ = Math.max(0, existingQty);
    if (prevQ <= 0) {
      map.set(rawItemKey, f);
    } else {
      const curF = map.get(rawItemKey) ?? 1.0;
      map.set(rawItemKey, clampFreshness01((prevQ * curF + addedQty * f) / (prevQ + addedQty)));
    }
  }

  /**
   * Blends added spoilable items into a machine's `outputBuffer` weighted-average freshness bucket.
   */
  public blendMachineOutputFreshness(
    machineId: number,
    rawItemKey: string,
    existingQty: number,
    addedQty: number,
    addedFreshness01: number
  ): void {
    if (addedQty <= 0 || !this.isItemSpoilable(rawItemKey)) return;
    const f = clampFreshness01(addedFreshness01);
    const map = this.getOrCreateMachineMap(this.machineOutFreshness, machineId);
    const prevQ = Math.max(0, existingQty);
    if (prevQ <= 0) {
      map.set(rawItemKey, f);
    } else {
      const curF = map.get(rawItemKey) ?? 1.0;
      map.set(rawItemKey, clampFreshness01((prevQ * curF + addedQty * f) / (prevQ + addedQty)));
    }
  }

  /**
   * Blends added spoilable items into player pocket weighted-average freshness bucket.
   */
  public blendPocketFreshness(
    rawItemKey: string,
    existingQty: number,
    addedQty: number,
    addedFreshness01: number
  ): void {
    if (addedQty <= 0 || !this.isItemSpoilable(rawItemKey)) return;
    const f = clampFreshness01(addedFreshness01);
    const prevQ = Math.max(0, existingQty);
    if (prevQ <= 0) {
      this.pocketFreshness.set(rawItemKey, f);
    } else {
      const curF = this.pocketFreshness.get(rawItemKey) ?? 1.0;
      this.pocketFreshness.set(
        rawItemKey,
        clampFreshness01((prevQ * curF + addedQty * f) / (prevQ + addedQty))
      );
    }
  }

  public getMachineInputFreshness01(machineId: number, rawItemKey: string): number {
    return this.machineInFreshness.get(machineId)?.get(rawItemKey) ?? 1.0;
  }

  public getMachineOutputFreshness01(
    machineId: number,
    rawItemKey: string,
    isSlotContainer: boolean,
    priority: 'none' | 'default' | 'spoiled_first' | 'freshest_first' = 'default'
  ): number {
    if (isSlotContainer) {
      const key = CapytorioSpoilageSystem.chestSlotKey(machineId, rawItemKey);
      if (this.slotStacks.has(key)) {
        return this.peekContainerSlotFreshness01(key, priority);
      }
    }
    return this.machineOutFreshness.get(machineId)?.get(rawItemKey) ?? 1.0;
  }

  public getPocketFreshness01(rawItemKey: string): number {
    return this.pocketFreshness.get(rawItemKey) ?? 1.0;
  }

  /**
   * Universal getter compatible with legacy `m:<id>:in:<item>`, `m:<id>:out:<item>`, `p:<item>`,
   * `c:<id>:<item>`, `silo:<id>:<item>`, and `w:<trainId>:<carId>:<item>` keys.
   */
  public getContainerFreshness01(bucketKey: string): number {
    if (this.slotStacks.has(bucketKey)) {
      return this.peekContainerSlotFreshness01(bucketKey, 'default');
    }
    if (bucketKey.startsWith('p:')) {
      return this.pocketFreshness.get(bucketKey.slice(2)) ?? 1.0;
    }
    if (bucketKey.startsWith('m:')) {
      const secondColon = bucketKey.indexOf(':', 2);
      if (secondColon > 2) {
        const thirdColon = bucketKey.indexOf(':', secondColon + 1);
        if (thirdColon > secondColon + 1) {
          const mid = Number(bucketKey.slice(2, secondColon));
          const side = bucketKey.slice(secondColon + 1, thirdColon);
          const itemKey = bucketKey.slice(thirdColon + 1);
          if (Number.isFinite(mid)) {
            if (side === 'in') return this.machineInFreshness.get(mid)?.get(itemKey) ?? 1.0;
            if (side === 'out') {
              const cKey = CapytorioSpoilageSystem.chestSlotKey(mid, itemKey);
              if (this.slotStacks.has(cKey)) {
                return this.peekContainerSlotFreshness01(cKey, 'default');
              }
              return this.machineOutFreshness.get(mid)?.get(itemKey) ?? 1.0;
            }
          }
        }
      }
    }
    return this.otherFreshness.get(bucketKey) ?? 1.0;
  }

  /**
   * Universal setter compatible with legacy `m:<id>:in:<item>`, `m:<id>:out:<item>`, `p:<item>`,
   * and per-slot container keys. When setting `m:<id>:out:<item>` on a slot-tracked container,
   * synchronizes any existing slot stack freshness too.
   */
  public setContainerFreshness01(bucketKey: string, freshness01: number): void {
    const clamped = clampFreshness01(freshness01);
    if (bucketKey.startsWith('c:') || bucketKey.startsWith('silo:') || bucketKey.startsWith('w:')) {
      const rec = this.slotStacks.get(bucketKey);
      if (rec && rec.count > 0) {
        for (let s = 0; s < rec.count; s++) {
          rec.data[s * 2 + 1] = clamped;
        }
        return;
      }
      this.otherFreshness.set(bucketKey, clamped);
      return;
    }
    if (bucketKey.startsWith('p:')) {
      this.pocketFreshness.set(bucketKey.slice(2), clamped);
      return;
    }
    if (bucketKey.startsWith('m:')) {
      const secondColon = bucketKey.indexOf(':', 2);
      if (secondColon > 2) {
        const thirdColon = bucketKey.indexOf(':', secondColon + 1);
        if (thirdColon > secondColon + 1) {
          const mid = Number(bucketKey.slice(2, secondColon));
          const side = bucketKey.slice(secondColon + 1, thirdColon);
          const itemKey = bucketKey.slice(thirdColon + 1);
          if (Number.isFinite(mid)) {
            if (side === 'in') {
              this.getOrCreateMachineMap(this.machineInFreshness, mid).set(itemKey, clamped);
              return;
            }
            if (side === 'out') {
              this.getOrCreateMachineMap(this.machineOutFreshness, mid).set(itemKey, clamped);
              const cKey = CapytorioSpoilageSystem.chestSlotKey(mid, itemKey);
              const rec = this.slotStacks.get(cKey);
              if (rec && rec.count > 0) {
                for (let s = 0; s < rec.count; s++) {
                  rec.data[s * 2 + 1] = clamped;
                }
              }
              return;
            }
          }
        }
      }
    }
    this.otherFreshness.set(bucketKey, clamped);
  }

  /**
   * Returns remaining freshness `[0.10..1.0]` for `agricultural_science_pack` (including quality
   * variants) inside lab/biolab `machineId` on ANY surface (`capys_world`, planets, platforms).
   */
  public getAgriculturalPackFreshness01(
    machineId: number,
    storedPackKey: string = 'agricultural_science_pack'
  ): number {
    const map = this.machineInFreshness.get(machineId);
    if (!map) return 1.0;
    const direct = map.get(storedPackKey);
    if (direct !== undefined) return Math.max(0.1, Math.min(1.0, direct));
    const base = map.get('agricultural_science_pack');
    return Math.max(0.1, Math.min(1.0, base ?? 1.0));
  }

  public getRecentSpoilageEvents(): readonly CapytorioSwampWorldSpoilageEvent[] {
    return this.recentEvents;
  }

  private recordEvent(evt: CapytorioSwampWorldSpoilageEvent): void {
    this.recentEvents.push(evt);
    if (this.recentEvents.length > 32) {
      this.recentEvents.shift();
    }
  }

  /**
   * Advances real-time spoilage across ALL belts, machines, chests, silos, hubs, cargo wagons,
   * player pocket, and in-flight logistic bots on the active surface.
   */
  public step(
    dtSec: number,
    machines: Iterable<CapytorioSpoilageMachineRef>,
    pocketItems: Partial<Record<CapytorioItemId, number>>,
    heroGx: number,
    heroGz: number,
    wagons: readonly CapytorioSpoilageWagonRef[] | null,
    botNet: CapytorioSpoilageBotNetRef | null,
    onHatchEgg: CapytorioSpoilageEggHatchCallback,
    onBeltTileMutated?: (tile: CapytorioSpoilageMachineRef) => void
  ): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0) return;

    for (let s = 0; s < 8; s++) {
      this.sliceAccumDt[s] += dtSec;
    }

    const trackLiveMachines =
      this.machineInFreshness.size > 0 ||
      this.machineOutFreshness.size > 0 ||
      this.otherFreshness.size > 0;
    const trackLiveSlots = this.slotStacks.size > 0;

    // On large factories with zero tracked spoilable items, sweep 1/8th of machines per tick
    // using exact per-slice accumulated dt (zero spike frames, 8x lower CPU, instant wake if any spoilable appears).
    const canSliceIdleSweep =
      Array.isArray(machines) &&
      machines.length > 64 &&
      dtSec <= 0.105 &&
      !this.hasActiveSpoilables &&
      !trackLiveMachines &&
      !trackLiveSlots &&
      this.pocketFreshness.size === 0;

    if (canSliceIdleSweep) {
      const s = this.nextSliceIdx;
      const sliceDt = this.sliceAccumDt[s];
      this.sliceAccumDt[s] = 0;
      this.nextSliceIdx = (s + 1) & 7;
      this.sawSpoilableThisStep = false;
      const arr = machines as readonly CapytorioSpoilageMachineRef[];
      for (let i = s; i < arr.length; i += 8) {
        this.stepSingleMachine(arr[i], sliceDt, false, onHatchEgg, onBeltTileMutated);
      }
      if (wagons && wagons.length > 0) {
        for (let wi = 0; wi < wagons.length; wi++) {
          const w = wagons[wi];
          this.stepSlotTrackedBuffer(
            w.cargoInventory,
            'w',
            w.trainId,
            w.carId,
            w.gx,
            w.gz,
            dtSec,
            onHatchEgg,
            undefined
          );
        }
      }
      this.stepWeightedBuffer(
        pocketItems,
        this.pocketFreshness,
        null,
        'pocket',
        null,
        heroGx,
        heroGz,
        dtSec,
        onHatchEgg
      );
      if (botNet) {
        this.stepBotSpoilage(botNet, dtSec, onHatchEgg);
      }
      if (this.sawSpoilableThisStep) {
        this.hasActiveSpoilables = true;
      }
      return;
    }

    if (trackLiveMachines) _liveMachineIdsScratch.clear();
    if (trackLiveSlots) _liveSlotKeysScratch.clear();
    this.sawSpoilableThisStep = false;

    if (Array.isArray(machines)) {
      const arr = machines as readonly CapytorioSpoilageMachineRef[];
      const dt0 = this.sliceAccumDt[0];
      let uniformDt = true;
      for (let s = 1; s < 8; s++) {
        if (this.sliceAccumDt[s] !== dt0) {
          uniformDt = false;
          break;
        }
      }
      if (uniformDt) {
        for (let i = 0; i < arr.length; i++) {
          this.stepSingleMachine(arr[i], dt0, trackLiveMachines, onHatchEgg, onBeltTileMutated);
        }
      } else {
        for (let i = 0; i < arr.length; i++) {
          this.stepSingleMachine(
            arr[i],
            this.sliceAccumDt[i & 7],
            trackLiveMachines,
            onHatchEgg,
            onBeltTileMutated
          );
        }
      }
    } else {
      const flushDt = Math.max(dtSec, this.sliceAccumDt[0]);
      for (const m of machines) {
        this.stepSingleMachine(m, flushDt, trackLiveMachines, onHatchEgg, onBeltTileMutated);
      }
    }
    this.sliceAccumDt.fill(0);
    this.nextSliceIdx = 0;

    // 5. Cargo wagons (per-slot)
    if (wagons && wagons.length > 0) {
      for (let wi = 0; wi < wagons.length; wi++) {
        const w = wagons[wi];
        this.stepSlotTrackedBuffer(
          w.cargoInventory,
          'w',
          w.trainId,
          w.carId,
          w.gx,
          w.gz,
          dtSec,
          onHatchEgg,
          undefined
        );
      }
    }

    // 6. Player pocket (weighted average)
    this.stepWeightedBuffer(
      pocketItems,
      this.pocketFreshness,
      null,
      'pocket',
      null,
      heroGx,
      heroGz,
      dtSec,
      onHatchEgg
    );

    // 7. In-flight logistic bots carrying spoilable items
    if (botNet) {
      this.stepBotSpoilage(botNet, dtSec, onHatchEgg);
    }

    this.hasActiveSpoilables =
      this.sawSpoilableThisStep ||
      this.machineInFreshness.size > 0 ||
      this.machineOutFreshness.size > 0 ||
      this.slotStacks.size > 0 ||
      this.pocketFreshness.size > 0;

    // 8. Prune stale machine maps & slot keys for demolished entities
    if (trackLiveMachines && this.machineInFreshness.size > 0) {
      _pruneIdsScratch.length = 0;
      for (const mid of this.machineInFreshness.keys()) {
        if (!_liveMachineIdsScratch.has(mid)) _pruneIdsScratch.push(mid);
      }
      for (let i = 0; i < _pruneIdsScratch.length; i++) {
        this.machineInFreshness.delete(_pruneIdsScratch[i]);
      }
      _pruneIdsScratch.length = 0;
    }
    if (trackLiveMachines && this.machineOutFreshness.size > 0) {
      _pruneIdsScratch.length = 0;
      for (const mid of this.machineOutFreshness.keys()) {
        if (!_liveMachineIdsScratch.has(mid)) _pruneIdsScratch.push(mid);
      }
      for (let i = 0; i < _pruneIdsScratch.length; i++) {
        this.machineOutFreshness.delete(_pruneIdsScratch[i]);
      }
      _pruneIdsScratch.length = 0;
    }
    if (trackLiveSlots && this.slotStacks.size > 0) {
      _pruneKeysScratch.length = 0;
      for (const key of this.slotStacks.keys()) {
        if (wagons === null && key.startsWith('w:')) continue;
        if (!_liveSlotKeysScratch.has(key)) {
          _pruneKeysScratch.push(key);
        }
      }
      for (let i = 0; i < _pruneKeysScratch.length; i++) {
        this.slotStacks.delete(_pruneKeysScratch[i]);
      }
      _pruneKeysScratch.length = 0;
    }
    if (trackLiveMachines && this.otherFreshness.size > 0) {
      _pruneKeysScratch.length = 0;
      for (const key of this.otherFreshness.keys()) {
        let midStr: string | null = null;
        if (key.startsWith('c:') || key.startsWith('m:')) {
          const c2 = key.indexOf(':', 2);
          if (c2 > 2) midStr = key.slice(2, c2);
        } else if (key.startsWith('silo:')) {
          const c2 = key.indexOf(':', 5);
          if (c2 > 5) midStr = key.slice(5, c2);
        }
        if (midStr !== null) {
          const mid = Number(midStr);
          if (Number.isFinite(mid) && !_liveMachineIdsScratch.has(mid)) {
            _pruneKeysScratch.push(key);
          }
        }
      }
      for (let i = 0; i < _pruneKeysScratch.length; i++) {
        this.otherFreshness.delete(_pruneKeysScratch[i]);
      }
      _pruneKeysScratch.length = 0;
    }
    if (trackLiveMachines) _liveMachineIdsScratch.clear();
    if (trackLiveSlots) _liveSlotKeysScratch.clear();
  }

  private hatchPupStack(
    baseId: 'sausage_pup' | 'swamp_pup',
    count: number,
    gx: number,
    gz: number,
    onHatchEgg: CapytorioSpoilageEggHatchCallback
  ): typeof _hatchResultScratch {
    const safeCount = Math.max(1, Math.floor(count));
    const maxHatches = Math.min(safeCount, MAX_PUP_HATCH_PER_EVENT);
    const first = onHatchEgg(baseId, gx, gz);
    if (first === 'spoilage') {
      _hatchResultScratch.outcome = 'spoilage';
      _hatchResultScratch.hatchedCount = 0;
      _hatchResultScratch.spoilageRemainder = safeCount;
      return _hatchResultScratch;
    }
    let hatchedCount = 1;
    for (let h = 1; h < maxHatches; h++) {
      const res = onHatchEgg(baseId, gx, gz);
      if (res !== 'spoilage') {
        hatchedCount++;
      }
    }
    this.totalEggsHatched += hatchedCount;
    _hatchResultScratch.outcome = first;
    _hatchResultScratch.hatchedCount = hatchedCount;
    _hatchResultScratch.spoilageRemainder = safeCount - hatchedCount;
    return _hatchResultScratch;
  }

  private stepInserterHeldItem(
    m: CapytorioSpoilageMachineRef,
    dt: number,
    onHatchEgg: CapytorioSpoilageEggHatchCallback
  ): void {
    const held = m.holdingItem;
    if (!held) return;
    const spoilSec = getCachedRawKeySpoilDurationSec(held);
    if (spoilSec <= 0) return;
    this.sawSpoilableThisStep = true;
    decodeQualityItemKey(held, _decodeScratch);
    const baseId = _decodeScratch.itemId;
    const quality = _decodeScratch.quality;

    const cur =
      typeof m.holdingSpoilage01 === 'number' && Number.isFinite(m.holdingSpoilage01)
        ? clampFreshness01(m.holdingSpoilage01)
        : 1.0;
    const next = cur - dt / spoilSec;
    if (next > 0) {
      m.holdingSpoilage01 = next;
      return;
    }

    const count = Math.max(1, Math.min(16, Math.round(m.inserterHeldCount ?? 1)));
    this.totalItemsSpoiled += count;

    if (baseId === 'sausage_pup' || baseId === 'swamp_pup') {
      const hatch = this.hatchPupStack(baseId, count, m.gx, m.gz, onHatchEgg);
      if (hatch.spoilageRemainder > 0) {
        m.holdingItem = 'spoilage';
        m.inserterHeldCount = hatch.spoilageRemainder;
        m.holdingSpoilage01 = undefined;
      } else {
        m.holdingItem = null;
        m.inserterHeldCount = 0;
        m.holdingSpoilage01 = undefined;
        if (m.inserterPhase === 'carrying' || m.inserterPhase === 'reaching') {
          m.inserterPhase = 'returning';
        }
      }
      this.recordEvent({
        location: 'machine',
        machineId: m.id,
        itemId: baseId,
        spoiledInto: hatch.outcome,
        count,
      });
    } else {
      const meta = getCapytorioItemMeta(baseId);
      const resultId: CapytorioItemId = meta.spoilResult ?? 'spoilage';
      m.holdingItem = encodeQualityItemKey(resultId, quality);
      m.holdingSpoilage01 = undefined;
      this.recordEvent({
        location: 'machine',
        machineId: m.id,
        itemId: baseId,
        spoiledInto: resultId,
        count,
      });
    }
  }

  private static readonly NON_INVENTORY_VARIANTS = new Set<string>([
    'small_electric_pole',
    'medium_electric_pole',
    'big_electric_pole',
    'substation',
    'pipe',
    'pipe_to_ground',
    'storage_tank',
    'pump',
    'offshore_pump',
    'pumpjack',
    'stone_wall',
    'gate',
    'small_lamp',
    'radar',
    'beacon',
    'solar_panel',
    'accumulator',
    'power_switch',
    'heat_pipe',
    'lightning_rod',
    'lightning_collector',
    'rail_signal',
    'rail_chain_signal',
    'train_stop',
    'arithmetic_combinator',
    'decider_combinator',
    'constant_combinator',
    'selector_combinator',
    'programmable_speaker',
    'display_panel',
    'land_mine',
    // Note: fuel-burning generators ('steam_engine', 'steam_turbine', default generator)
    // can hold spoilable fuels in inputBuffer and are intentionally NOT listed here.
    'heat_exchanger',
    'fusion_generator',
  ]);

  private stepSingleMachine(
    m: CapytorioSpoilageMachineRef,
    dtSec: number,
    trackLiveMachines: boolean,
    onHatchEgg: CapytorioSpoilageEggHatchCallback,
    onBeltTileMutated?: (tile: CapytorioSpoilageMachineRef) => void
  ): void {
    if (trackLiveMachines) {
      _liveMachineIdsScratch.add(m.id);
    }

    // 1. Belts (direct per-item spoilage01)
    if (m.beltItems && m.beltItems.length > 0) {
      this.stepBeltItems(m, dtSec, onHatchEgg, onBeltTileMutated);
    }

    // Belts/tunnels/splitters never store items in inputBuffer/outputBuffer
    if (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter') {
      return;
    }

    // Inserters of every tier (electric, bulk, stack, burner) must spoil items held in their claw (S-3)
    if (m.type === 'inserter') {
      if (m.holdingItem) {
        this.stepInserterHeldItem(m, dtSec, onHatchEgg);
      }
      // Non-burner inserters never hold items in inputBuffer/outputBuffer
      if (m.variantItemId !== 'burner_inserter') {
        return;
      }
    }

    // Passive non-inventory entities (poles, pipes, walls, solar panels, accumulators,
    // heat_exchanger, fusion_generator, etc.) never hold spoilable buffers.
    // Fuel-burning generators (steam_engine, steam_turbine, default generator) and reactors
    // are intentionally excluded from NON_INVENTORY_VARIANTS so spoilable fuels in inputBuffer still step.
    if (
      m.variantItemId !== undefined &&
      CapytorioSpoilageSystem.NON_INVENTORY_VARIANTS.has(m.variantItemId)
    ) {
      return;
    }

    // 2. Machine input buffer (weighted average)
    const inMap = this.machineInFreshness.size > 0 ? this.machineInFreshness.get(m.id) : undefined;
    this.stepWeightedBuffer(
      m.inputBuffer,
      inMap,
      this.machineInFreshness,
      'machine',
      m.id,
      m.gx,
      m.gz,
      dtSec,
      onHatchEgg
    );

    // 3. Machine output buffer: per-slot sidecars for chests/hubs/landing pads, weighted average for others
    const outMap = this.machineOutFreshness.size > 0 ? this.machineOutFreshness.get(m.id) : undefined;
    const maybeSlotContainer =
      m.type === 'chest' ||
      m.variantItemId === 'cargo_landing_pad' ||
      m.variantItemId === 'space_platform_hub';
    if (maybeSlotContainer && isSlotTrackedOutputContainer(m)) {
      this.stepSlotTrackedBuffer(
        m.outputBuffer,
        'c',
        m.id,
        0,
        m.gx,
        m.gz,
        dtSec,
        onHatchEgg,
        outMap
      );
      // Clear any migrated legacy bucket after syncing into slotStacks
      if (outMap && outMap.size > 0) {
        outMap.clear();
        this.machineOutFreshness.delete(m.id);
      }
    } else {
      this.stepWeightedBuffer(
        m.outputBuffer,
        outMap,
        this.machineOutFreshness,
        'machine',
        m.id,
        m.gx,
        m.gz,
        dtSec,
        onHatchEgg
      );
    }

    // 4. Rocket silo cargo inventory (per-slot)
    if (m.variantItemId === 'rocket_silo' && m.siloState?.cargoInventory) {
      this.stepSlotTrackedBuffer(
        m.siloState.cargoInventory,
        'silo',
        m.id,
        0,
        m.gx,
        m.gz,
        dtSec,
        onHatchEgg,
        undefined
      );
    }
  }

  public drainRecentSpoilageEvents(): CapytorioSwampWorldSpoilageEvent[] {
    if (this.recentEvents.length === 0) return [];
    const copy = this.recentEvents.slice();
    this.recentEvents.length = 0;
    return copy;
  }

  private stepBeltItems(
    belt: CapytorioSpoilageMachineRef,
    dt: number,
    onHatchEgg: CapytorioSpoilageEggHatchCallback,
    onBeltTileMutated?: (tile: CapytorioSpoilageMachineRef) => void
  ): void {
    const items = belt.beltItems!;
    for (let bi = items.length - 1; bi >= 0; bi--) {
      const bItem = items[bi];
      const baseSpoilSec = getCachedRawKeySpoilDurationSec(bItem.item);
      if (baseSpoilSec <= 0) continue;
      this.sawSpoilableThisStep = true;
      decodeQualityItemKey(bItem.item, _decodeScratch);
      const baseId = _decodeScratch.itemId;
      const quality = bItem.quality ?? _decodeScratch.quality;
      const spoilSec =
        quality === _decodeScratch.quality
          ? baseSpoilSec
          : getEffectiveSpoilDurationSec(baseId, quality);
      if (spoilSec <= 0) continue;

      const cur = typeof bItem.spoilage01 === 'number' && Number.isFinite(bItem.spoilage01) ? bItem.spoilage01 : 1.0;
      const next = cur - dt / spoilSec;
      if (next > 0) {
        bItem.spoilage01 = next;
        continue;
      }

      const count = Math.max(1, Math.min(4, bItem.stackCount ?? 1));
      this.totalItemsSpoiled += count;

      if (baseId === 'sausage_pup' || baseId === 'swamp_pup') {
        const hatch = this.hatchPupStack(baseId, count, belt.gx, belt.gz, onHatchEgg);
        if (hatch.spoilageRemainder > 0) {
          bItem.item = 'spoilage';
          bItem.stackCount = hatch.spoilageRemainder > 1 ? hatch.spoilageRemainder : undefined;
          bItem.quality = undefined;
          bItem.spoilage01 = undefined;
          onBeltTileMutated?.(belt);
        } else {
          items.splice(bi, 1);
          onBeltTileMutated?.(belt);
        }
        this.recordEvent({
          location: 'belt',
          machineId: belt.id,
          itemId: baseId,
          spoiledInto: hatch.outcome,
          count,
        });
      } else {
        const meta = getCapytorioItemMeta(baseId);
        const resultId: CapytorioItemId = meta.spoilResult ?? 'spoilage';
        bItem.item = encodeQualityItemKey(resultId, quality);
        bItem.spoilage01 = undefined;
        onBeltTileMutated?.(belt);
        this.recordEvent({
          location: 'belt',
          machineId: belt.id,
          itemId: baseId,
          spoiledInto: resultId,
          count,
        });
      }
    }
  }

  private stepSlotTrackedBuffer(
    buffer: Partial<Record<CapytorioItemId, number>>,
    prefix: 'c' | 'silo' | 'w',
    idA: number,
    idB: number,
    originGx: number,
    originGz: number,
    dt: number,
    onHatchEgg: CapytorioSpoilageEggHatchCallback,
    legacyFreshnessMap: Map<string, number> | undefined
  ): void {
    _addItemKeysScratch.length = 0;
    _addItemCountsScratch.length = 0;

    for (const rawKey in buffer) {
      const count = buffer[rawKey as CapytorioItemId] ?? 0;
      if (count <= 0) continue;
      const spoilSec = getCachedRawKeySpoilDurationSec(rawKey);
      if (spoilSec <= 0) continue;
      this.sawSpoilableThisStep = true;
      decodeQualityItemKey(rawKey, _decodeScratch);
      const baseId = _decodeScratch.itemId;
      const quality = _decodeScratch.quality;

      const slotKey =
        prefix === 'c'
          ? CapytorioSpoilageSystem.chestSlotKey(idA, rawKey)
          : prefix === 'silo'
            ? CapytorioSpoilageSystem.siloSlotKey(idA, rawKey)
            : CapytorioSpoilageSystem.wagonSlotKey(idA, idB, rawKey);
      _liveSlotKeysScratch.add(slotKey);

      const stackSize = Math.max(1, getCapytorioItemStackSize(baseId));
      // Migrate any legacy setContainerFreshness01 bucket into a freshly created slot record
      if (!this.slotStacks.has(slotKey)) {
        const legacyF = legacyFreshnessMap?.get(rawKey) ?? this.otherFreshness.get(slotKey);
        if (legacyF !== undefined) {
          this.insertIntoContainerSlots(slotKey, rawKey, count, legacyF);
          this.otherFreshness.delete(slotKey);
        }
      }
      const rec = this.reconcileSlotRecord(slotKey, rawKey, count, stackSize);
      if (!rec) continue;

      const deltaF = dt / spoilSec;
      let expiredQty = 0;
      for (let s = rec.count - 1; s >= 0; s--) {
        const idx = s * 2;
        const nextF = rec.data[idx + 1] - deltaF;
        if (nextF > 0) {
          rec.data[idx + 1] = nextF;
        } else {
          expiredQty += Math.round(rec.data[idx]);
          const lastIdx = (rec.count - 1) * 2;
          if (s !== rec.count - 1) {
            rec.data[idx] = rec.data[lastIdx];
            rec.data[idx + 1] = rec.data[lastIdx + 1];
          }
          rec.count -= 1;
        }
      }
      if (rec.count === 0) {
        this.slotStacks.delete(slotKey);
        _liveSlotKeysScratch.delete(slotKey);
      }

      if (expiredQty > 0) {
        const actualExpired = Math.min(count, expiredQty);
        const remaining = count - actualExpired;
        if (remaining <= 0) {
          delete buffer[rawKey as CapytorioItemId];
        } else {
          buffer[rawKey as CapytorioItemId] = remaining;
        }
        this.totalItemsSpoiled += actualExpired;

        if (baseId === 'sausage_pup' || baseId === 'swamp_pup') {
          const hatch = this.hatchPupStack(baseId, actualExpired, originGx, originGz, onHatchEgg);
          if (hatch.spoilageRemainder > 0) {
            _addItemKeysScratch.push('spoilage');
            _addItemCountsScratch.push(hatch.spoilageRemainder);
          }
          this.recordEvent({
            location: 'machine',
            machineId: prefix === 'w' ? null : idA,
            itemId: baseId,
            spoiledInto: hatch.outcome,
            count: actualExpired,
          });
        } else {
          const meta = getCapytorioItemMeta(baseId);
          const resultId: CapytorioItemId = meta.spoilResult ?? 'spoilage';
          const outKey = encodeQualityItemKey(resultId, quality);
          _addItemKeysScratch.push(outKey);
          _addItemCountsScratch.push(actualExpired);
          this.recordEvent({
            location: 'machine',
            machineId: prefix === 'w' ? null : idA,
            itemId: baseId,
            spoiledInto: resultId,
            count: actualExpired,
          });
        }
      }
    }

    for (let i = 0; i < _addItemKeysScratch.length; i++) {
      const k = _addItemKeysScratch[i] as CapytorioItemId;
      buffer[k] = (buffer[k] ?? 0) + _addItemCountsScratch[i];
    }
    _addItemKeysScratch.length = 0;
    _addItemCountsScratch.length = 0;
  }

  private stepWeightedBuffer(
    buffer: Partial<Record<CapytorioItemId, number>>,
    existingMap: Map<string, number> | undefined,
    machineStore: Map<number, Map<string, number>> | null,
    location: 'machine' | 'pocket',
    machineId: number | null,
    originGx: number,
    originGz: number,
    dt: number,
    onHatchEgg: CapytorioSpoilageEggHatchCallback
  ): void {
    let freshnessMap = existingMap;
    if (freshnessMap && freshnessMap.size > 0) {
      _pruneKeysScratch.length = 0;
      for (const trackedKey of freshnessMap.keys()) {
        if ((buffer[trackedKey as CapytorioItemId] ?? 0) <= 0) {
          _pruneKeysScratch.push(trackedKey);
        }
      }
      for (let i = 0; i < _pruneKeysScratch.length; i++) {
        freshnessMap.delete(_pruneKeysScratch[i]);
      }
      _pruneKeysScratch.length = 0;
      if (freshnessMap.size === 0 && machineStore && machineId !== null) {
        machineStore.delete(machineId);
        freshnessMap = undefined;
      }
    }

    _removeKeysScratch.length = 0;
    _addItemKeysScratch.length = 0;
    _addItemCountsScratch.length = 0;

    for (const rawKey in buffer) {
      const count = buffer[rawKey as CapytorioItemId] ?? 0;
      if (count <= 0) continue;
      const spoilSec = getCachedRawKeySpoilDurationSec(rawKey);
      if (spoilSec <= 0) continue;
      this.sawSpoilableThisStep = true;
      decodeQualityItemKey(rawKey, _decodeScratch);
      const baseId = _decodeScratch.itemId;
      const quality = _decodeScratch.quality;

      if (!freshnessMap) {
        freshnessMap =
          machineStore && machineId !== null
            ? this.getOrCreateMachineMap(machineStore, machineId)
            : this.pocketFreshness;
      }
      const curFresh = freshnessMap.get(rawKey) ?? 1.0;
      const nextFresh = curFresh - dt / spoilSec;
      if (nextFresh > 0) {
        freshnessMap.set(rawKey, nextFresh);
        continue;
      }

      freshnessMap.delete(rawKey);
      _removeKeysScratch.push(rawKey);
      this.totalItemsSpoiled += count;

      if (baseId === 'sausage_pup' || baseId === 'swamp_pup') {
        const hatch = this.hatchPupStack(baseId, count, originGx, originGz, onHatchEgg);
        if (hatch.spoilageRemainder > 0) {
          _addItemKeysScratch.push('spoilage');
          _addItemCountsScratch.push(hatch.spoilageRemainder);
        }
        this.recordEvent({
          location,
          machineId,
          itemId: baseId,
          spoiledInto: hatch.outcome,
          count,
        });
      } else {
        const meta = getCapytorioItemMeta(baseId);
        const resultId: CapytorioItemId = meta.spoilResult ?? 'spoilage';
        const outKey = encodeQualityItemKey(resultId, quality);
        _addItemKeysScratch.push(outKey);
        _addItemCountsScratch.push(count);
        this.recordEvent({
          location,
          machineId,
          itemId: baseId,
          spoiledInto: resultId,
          count,
        });
      }
    }

    if (freshnessMap && freshnessMap.size === 0 && machineStore && machineId !== null) {
      machineStore.delete(machineId);
    }

    for (let i = 0; i < _removeKeysScratch.length; i++) {
      delete buffer[_removeKeysScratch[i] as CapytorioItemId];
    }
    for (let i = 0; i < _addItemKeysScratch.length; i++) {
      const k = _addItemKeysScratch[i] as CapytorioItemId;
      buffer[k] = (buffer[k] ?? 0) + _addItemCountsScratch[i];
    }
    _removeKeysScratch.length = 0;
    _addItemKeysScratch.length = 0;
    _addItemCountsScratch.length = 0;
  }

  private stepBotSpoilage(
    botNet: CapytorioSpoilageBotNetRef,
    dt: number,
    onHatchEgg: CapytorioSpoilageEggHatchCallback
  ): void {
    const len = botNet.botState.length;
    for (let i = 0; i < len; i++) {
      if (botNet.botState[i] !== BOT_STATE_TO_DROPOFF_CODE) continue;
      const item = botNet.carryItem[i];
      const count = botNet.carryCount[i];
      if (!item || count <= 0) continue;
      decodeQualityItemKey(item, _decodeScratch);
      const baseId = _decodeScratch.itemId;
      const quality = _decodeScratch.quality;
      const spoilSec = getEffectiveSpoilDurationSec(baseId, quality);
      if (spoilSec <= 0) continue;
      this.sawSpoilableThisStep = true;

      const curF = clampFreshness01(botNet.carryFreshness01[i]);
      const nextF = curF - dt / spoilSec;
      if (nextF > 0) {
        botNet.carryFreshness01[i] = nextF;
        continue;
      }

      this.totalItemsSpoiled += count;
      if (baseId === 'sausage_pup' || baseId === 'swamp_pup') {
        const hatch = this.hatchPupStack(
          baseId,
          count,
          Math.round(botNet.posX[i]),
          Math.round(botNet.posZ[i]),
          onHatchEgg
        );
        if (hatch.spoilageRemainder > 0) {
          botNet.carryItem[i] = 'spoilage';
          botNet.carryCount[i] = hatch.spoilageRemainder;
        } else {
          botNet.carryItem[i] = null;
          botNet.carryCount[i] = 0;
        }
        botNet.carryFreshness01[i] = 1.0;
        this.recordEvent({
          location: 'machine',
          machineId: null,
          itemId: baseId,
          spoiledInto: hatch.outcome,
          count,
        });
      } else {
        const meta = getCapytorioItemMeta(baseId);
        const resultId: CapytorioItemId = meta.spoilResult ?? 'spoilage';
        botNet.carryItem[i] = encodeQualityItemKey(resultId, quality);
        botNet.carryFreshness01[i] = 1.0;
        this.recordEvent({
          location: 'machine',
          machineId: null,
          itemId: baseId,
          spoiledInto: resultId,
          count,
        });
      }
    }
  }

  public serialize(): CapytorioSavedSpoilageState | undefined {
    const slotStacksOut: Array<[string, ...number[]]> = [];
    for (const [k, rec] of this.slotStacks.entries()) {
      if (rec.count <= 0) continue;
      const row: [string, ...number[]] = [k];
      for (let s = 0; s < rec.count; s++) {
        const q = Math.round(rec.data[s * 2]);
        const f = +clampFreshness01(rec.data[s * 2 + 1]).toFixed(4);
        if (q > 0) {
          row.push(q, f);
        }
      }
      if (row.length > 1) {
        slotStacksOut.push(row);
      }
    }

    const bucketsOut: Array<[string, number]> = [];
    for (const [mid, map] of this.machineInFreshness.entries()) {
      for (const [itemKey, f] of map.entries()) {
        if (f < 0.9995) bucketsOut.push([`m:${mid}:in:${itemKey}`, +clampFreshness01(f).toFixed(4)]);
      }
    }
    for (const [mid, map] of this.machineOutFreshness.entries()) {
      for (const [itemKey, f] of map.entries()) {
        if (f < 0.9995) bucketsOut.push([`m:${mid}:out:${itemKey}`, +clampFreshness01(f).toFixed(4)]);
      }
    }
    for (const [itemKey, f] of this.pocketFreshness.entries()) {
      if (f < 0.9995) bucketsOut.push([`p:${itemKey}`, +clampFreshness01(f).toFixed(4)]);
    }
    for (const [k, f] of this.otherFreshness.entries()) {
      if (f < 0.9995) bucketsOut.push([k, +clampFreshness01(f).toFixed(4)]);
    }

    if (
      slotStacksOut.length === 0 &&
      bucketsOut.length === 0 &&
      this.totalItemsSpoiled === 0 &&
      this.totalEggsHatched === 0
    ) {
      return undefined;
    }

    return {
      ...(slotStacksOut.length > 0 ? { slotStacks: slotStacksOut } : {}),
      ...(bucketsOut.length > 0 ? { buckets: bucketsOut } : {}),
      ...(this.totalItemsSpoiled > 0 ? { totalItemsSpoiled: this.totalItemsSpoiled } : {}),
      ...(this.totalEggsHatched > 0 ? { totalEggsHatched: this.totalEggsHatched } : {}),
    };
  }

  private remapKeyMachineId(key: string, machineIdMap?: ReadonlyMap<number, number>): string {
    if (!machineIdMap || machineIdMap.size === 0) return key;
    if (key.startsWith('c:')) {
      const c2 = key.indexOf(':', 2);
      if (c2 > 2) {
        const oldId = Number(key.slice(2, c2));
        const mapped = machineIdMap.get(oldId);
        if (mapped !== undefined && mapped !== oldId) {
          return `c:${mapped}${key.slice(c2)}`;
        }
      }
    } else if (key.startsWith('silo:')) {
      const c2 = key.indexOf(':', 5);
      if (c2 > 5) {
        const oldId = Number(key.slice(5, c2));
        const mapped = machineIdMap.get(oldId);
        if (mapped !== undefined && mapped !== oldId) {
          return `silo:${mapped}${key.slice(c2)}`;
        }
      }
    } else if (key.startsWith('m:')) {
      const c2 = key.indexOf(':', 2);
      if (c2 > 2) {
        const oldId = Number(key.slice(2, c2));
        const mapped = machineIdMap.get(oldId);
        if (mapped !== undefined && mapped !== oldId) {
          return `m:${mapped}${key.slice(c2)}`;
        }
      }
    }
    return key;
  }

  public hydrate(
    data?: CapytorioSavedSpoilageState | null,
    machineIdMap?: ReadonlyMap<number, number>
  ): void {
    this.reset();
    if (!data) return;
    if (Array.isArray(data.slotStacks)) {
      for (let i = 0; i < data.slotStacks.length; i++) {
        const row = data.slotStacks[i];
        if (!Array.isArray(row) || typeof row[0] !== 'string' || row.length < 3) continue;
        const key = this.remapKeyMachineId(row[0], machineIdMap);
        const pairCount = Math.min(MAX_SLOTS_PER_KEY, Math.floor((row.length - 1) / 2));
        if (pairCount <= 0) continue;
        const rec = this.getOrCreateSlotRecord(key);
        this.ensureSlotCapacity(rec, pairCount);
        let written = 0;
        for (let p = 0; p < pairCount; p++) {
          const q = Number(row[1 + p * 2]);
          const f = Number(row[2 + p * 2]);
          if (Number.isFinite(q) && q > 0) {
            rec.data[written * 2] = q;
            rec.data[written * 2 + 1] = clampFreshness01(f);
            written += 1;
          }
        }
        rec.count = written;
        if (written === 0) this.slotStacks.delete(key);
      }
    }
    if (Array.isArray(data.buckets)) {
      for (let i = 0; i < data.buckets.length; i++) {
        const entry = data.buckets[i];
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number') {
          this.setContainerFreshness01(this.remapKeyMachineId(entry[0], machineIdMap), entry[1]);
        }
      }
    }
    if (typeof data.totalItemsSpoiled === 'number' && Number.isFinite(data.totalItemsSpoiled)) {
      this.totalItemsSpoiled = Math.max(0, Math.floor(data.totalItemsSpoiled));
    }
    if (typeof data.totalEggsHatched === 'number' && Number.isFinite(data.totalEggsHatched)) {
      this.totalEggsHatched = Math.max(0, Math.floor(data.totalEggsHatched));
    }
  }

  public reset(): void {
    this.slotStacks.clear();
    this.machineInFreshness.clear();
    this.machineOutFreshness.clear();
    this.pocketFreshness.clear();
    this.otherFreshness.clear();
    this.sliceAccumDt.fill(0);
    this.nextSliceIdx = 0;
    this.hasActiveSpoilables = false;
    this.sawSpoilableThisStep = false;
    this.totalItemsSpoiled = 0;
    this.totalEggsHatched = 0;
    this.recentEvents.length = 0;
  }
}
