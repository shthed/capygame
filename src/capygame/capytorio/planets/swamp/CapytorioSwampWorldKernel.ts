/**
 * Capytorio Milestone 4 — Swamp World Planet Gameplay Kernel (`feature-capytorio-planet-swamp_world`).
 *
 * Implements Swamp World's signature Space Age mechanics in a dedicated lazy chunk:
 * 1. Marsh & Highland Farming (`3x3` `Agricultural tower` tending a `7x7` plot grid for Yuzu melon, Lotus nut, and Capys World timber).
 * 2. Authentic Factorio 2.0 Real-Time Spoilage across ALL 4 locations (belts, machine buffers, storage chests, and player pockets):
 *    - Reads canonical `spoilTicks` & `spoilResult` from `items.lua` scaled by Quality tier (`+30%/level` -> `1.0..2.5x`).
 *    - Scales `agricultural_science_pack` Lab/Biolab research value proportionally to remaining freshness (`0.10..1.0`).
 *    - Expired `sausage_pup` / `swamp_pup` hatches a playful non-lethal Meadow Sausage Dog / Swamp World Swamp Dog
 *      (suppressed to harmless `spoilage` when Peaceful Mode is enabled).
 * 3. `5x5` `Captive kennel` (`capture_robot_rocket` on wild Capys World Kennel -> `capture-spawner` trigger -> Bio-nectar-fed `sausage_pup` output).
 * 4. `3x3` `Rocket turret` (`36`-tile range, `rocket` ammo, non-lethal explosive splash counterplay).
 * 5. Non-lethal **Swamp World Swamp Dogs** (`swamp_world-marsh-hound`, `2..32` segments, shallow-water splashing, `0.5x` electric slow).
 * 6. Zero-allocation steady-state `step()` using `topologyRevision`-cached arrays and parallel indexed timer arrays.
 */

import {
  CAPYTORIO_TILE_SIZE,
  dirToTurretAimYaw,
  getCapytorioAgTowerOutputRemainingCapacity,
  getCapytorioItemMeta,
  getCapytorioTurretQualityRangeMultiplier,
  getCapytorioTurretRotationSpeedRadPerSec,
  stepTurretYawTowardTarget,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import {
  decodeQualityItemKey,
  encodeQualityItemKey,
  getCapytorioQualityInfo,
  type CapytorioQualityId,
} from '../../networks/CapytorioQualitySystem';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../../sim/CapytorioFactoryEngine';
import {
  CapytorioSpoilageSystem,
  getEffectiveSpoilDurationSec,
} from '../../sim/CapytorioSpoilageSystem';
import type {
  CapytorioDamageType,
  CapytorioSausageDogState,
} from '../../dogs/CapytorioDogContracts';
import type {
  CapytorioSwampWorldKernelHandle,
  CapytorioSwampWorldRocketShotEvent,
  CapytorioSwampWorldSerializedData,
  CapytorioSwampWorldSpoilageEvent,
  CapytorioTileOverlayKind,
} from '../CapytorioPlanetContracts';

export const AG_TOWER_PLOT_RADIUS = 3; // 7x7 plot grid
export const AG_TOWER_HARVEST_CYCLE_SEC = 30;
export const AG_TOWER_FRUIT_YIELD = 50; // Authentic Factorio 2.0 yield (50 * 2% = 1.0 seed, 1.5 in Biochamber)
export const AG_TOWER_OUTPUT_CAP = 150; // 3 output slots * 50 fruit stack size (Factorio 2.1.26 output_inventory_size = 3)

export const CAPTIVE_KENNEL_CYCLE_SEC = 30;
export const CAPTIVE_KENNEL_EGG_YIELD = 5;
export const CAPTIVE_KENNEL_STARVE_SEC = 120;
export const CAPTIVE_KENNEL_OUTPUT_CAP = 50;

export const ROCKET_TURRET_RANGE_TILES = 36;
export const ROCKET_TURRET_MIN_RANGE_TILES = 15;
export const ROCKET_TURRET_COOLDOWN_SEC = 1.0;
export const ROCKET_TURRET_PRIMARY_DAMAGE = 120;
export const ROCKET_TURRET_SPLASH_RADIUS_TILES = 3.5;
export const ROCKET_TURRET_SPLASH_DAMAGE = 60;
const _rocketYawScratch = { nextYaw: 0, aligned: false };

export const MARSH_HOUND_NATURAL_SEGMENTS = 2;
export const MARSH_HOUND_MAX_SEGMENTS = 32;
export const MARSH_HOUND_SEGMENT_HP = 85;
export const MARSH_HOUND_MOVE_SPEED = 5.8;
const SEGMENT_SPACING_M = 0.72;

const _decodeScratch = { itemId: '' as CapytorioItemId, quality: 'normal' as CapytorioQualityId };
const _removeKeysScratch: string[] = [];
const _pruneKeysScratch: string[] = [];
const _pruneIdsScratch: number[] = [];
const _addItemKeysScratch: string[] = [];
const _addItemCountsScratch: number[] = [];
const _splashIdsScratch: number[] = [];
const _liveMachineIdsScratch = new Set<number>();

function packOverlayKey(gx: number, gz: number): number {
  return (gx + 131072) * 262144 + (gz + 131072);
}

function hashPlotSoil(gx: number, gz: number): 'yuzu_melon' | 'lotus_nut' {
  const h = Math.imul((gx * 374761393) ^ (gz * 668265263), 1274126177) >>> 0;
  return (h & 1) === 0 ? 'yuzu_melon' : 'lotus_nut';
}

function applyMarshHoundResistance(rawDamage: number, damageType: CapytorioDamageType): number {
  const resistPct =
    damageType === 'physical'
      ? 15
      : damageType === 'laser'
        ? 35
        : damageType === 'fire'
          ? 0
          : damageType === 'electric'
            ? 10
            : 10; // explosion
  return Math.max(1, rawDamage * (1 - resistPct / 100));
}

export { getEffectiveSpoilDurationSec };

interface MarshHoundRuntime {
  state: CapytorioSausageDogState;
  homeGx: number;
  homeGz: number;
  patrolAngleRad: number;
  snackCooldownSec: number;
}

export class CapytorioSwampWorldKernel implements CapytorioSwampWorldKernelHandle {
  public readonly planetId = 'swamp_world' as const;

  // Cross-surface spoilage engine owned by CapytorioFactoryEngine (bound on attach so zero duplication occurs)
  private boundSpoilage: CapytorioSpoilageSystem | null = null;
  private standaloneStepEngine: CapytorioFactoryEngine | null = null;
  private readonly standaloneHatchCallback = (
    eggItemId: 'sausage_pup' | 'swamp_pup',
    gx: number,
    gz: number
  ): 'hatch_meadow_dog' | 'hatch_swamp_dog' | 'spoilage' => {
    const eng = this.standaloneStepEngine;
    if (!eng || eng.peacefulSausageDogs) return 'spoilage';
    if (eggItemId === 'sausage_pup') {
      const dogSys = eng.getSausageDogSystem();
      if (dogSys) {
        dogSys.spawnTestRaid(gx, gz, {
          isTileWater: (tx, tz) => eng.isTileWater(tx, tz),
          isTileSolidForDogs: (tx, tz) => eng.isTileSolidForDogs(tx, tz),
        });
      }
      return 'hatch_meadow_dog';
    }
    this.spawnTestSwampDog(eng, gx, gz);
    return 'hatch_swamp_dog';
  };

  // Zero-alloc parallel arrays for Agricultural tower harvest timers
  private readonly farmMachineIds: number[] = [];
  private readonly farmTimersSec: number[] = [];
  private readonly farmIdxByMachineId = new Map<number, number>();

  // Zero-alloc parallel arrays for Captive kennel bio_nectar & starvation timers
  private readonly kennelMachineIds: number[] = [];
  private readonly kennelCycleSecs: number[] = [];
  private readonly kennelStarveSecs: number[] = [];
  private readonly kennelIdxByMachineId = new Map<number, number>();

  // Zero-alloc parallel arrays for Rocket turret cooldowns
  private readonly rocketMachineIds: number[] = [];
  private readonly rocketCooldownSecs: number[] = [];
  private readonly rocketIdxByMachineId = new Map<number, number>();

  // Local fallback freshness maps used only if methods are called before engine attach
  private readonly machineInFreshness = new Map<number, Map<string, number>>();
  private readonly machineOutFreshness = new Map<number, Map<string, number>>();
  private readonly pocketFreshness = new Map<string, number>();
  private readonly otherFreshness = new Map<string, number>();

  // Tile overlays (`artificial_yuzu_soil`, `artificial_lotus_soil`, etc.)
  private readonly tileOverlays = new Map<number, CapytorioTileOverlayKind>();

  // Non-lethal Swamp World Swamp Dogs
  private nextHoundId = 70001;
  private readonly swampDogs: MarshHoundRuntime[] = [];
  private readonly marshHoundIdxById = new Map<number, number>();
  private readonly activeHoundStatesCache: CapytorioSausageDogState[] = [];

  // Telemetry & drained event buffers
  private totalFruitHarvested = 0;
  private totalItemsSpoiled = 0;
  private totalEggsHatched = 0;
  private totalSausagePupsProduced = 0;
  private totalRocketsFired = 0;
  private readonly recentSpoilageEvents: CapytorioSwampWorldSpoilageEvent[] = [];
  private readonly recentRocketShots: CapytorioSwampWorldRocketShotEvent[] = [];

  // Topology-cached machine lists (zero allocations on steady state)
  private lastScannedTopologyRev = -1;
  private readonly cachedAgTowers: CapytorioMachine[] = [];
  private readonly cachedCaptiveKennels: CapytorioMachine[] = [];
  private readonly cachedRocketTurrets: CapytorioMachine[] = [];
  private readonly cachedBelts: CapytorioMachine[] = [];
  private readonly cachedContainerMachines: CapytorioMachine[] = [];

  // Hoisted recovery callback context for zero-alloc Capys World dog turret damage
  private activeRecoveryEngine: CapytorioFactoryEngine | null = null;
  private readonly hoistedDogRecoveryCtx = {
    spawnProtectedRecoveryItem: (itemId: CapytorioItemId, lx: number, lz: number): boolean =>
      this.activeRecoveryEngine
        ? this.activeRecoveryEngine.spawnProtectedRecoveryItem(itemId, lx, lz)
        : false,
  };

  private syncTopologyCaches(engine: CapytorioFactoryEngine): void {
    if (engine.topologyRevision === this.lastScannedTopologyRev) return;
    this.lastScannedTopologyRev = engine.topologyRevision;
    this.cachedAgTowers.length = 0;
    this.cachedCaptiveKennels.length = 0;
    this.cachedRocketTurrets.length = 0;
    this.cachedBelts.length = 0;
    this.cachedContainerMachines.length = 0;
    _liveMachineIdsScratch.clear();

    for (const m of engine.machines.values()) {
      _liveMachineIdsScratch.add(m.id);
      const v = m.variantItemId;
      if (v === 'agricultural_tower') {
        this.cachedAgTowers.push(m);
        this.cachedContainerMachines.push(m);
      } else if (v === 'captive_sausage_dog_kennel') {
        this.cachedCaptiveKennels.push(m);
        this.cachedContainerMachines.push(m);
      } else if (v === 'rocket_turret') {
        this.cachedRocketTurrets.push(m);
      } else if (m.type === 'belt' || m.type === 'splitter' || m.type === 'tunnel') {
        this.cachedBelts.push(m);
      } else {
        this.cachedContainerMachines.push(m);
      }
    }

    // Prune freshness maps for demolished machines so memory and v7 saves stay bounded
    if (this.machineInFreshness.size > 0) {
      _pruneIdsScratch.length = 0;
      for (const mid of this.machineInFreshness.keys()) {
        if (!_liveMachineIdsScratch.has(mid)) _pruneIdsScratch.push(mid);
      }
      for (let i = 0; i < _pruneIdsScratch.length; i++) {
        this.machineInFreshness.delete(_pruneIdsScratch[i]);
      }
    }
    if (this.machineOutFreshness.size > 0) {
      _pruneIdsScratch.length = 0;
      for (const mid of this.machineOutFreshness.keys()) {
        if (!_liveMachineIdsScratch.has(mid)) _pruneIdsScratch.push(mid);
      }
      for (let i = 0; i < _pruneIdsScratch.length; i++) {
        this.machineOutFreshness.delete(_pruneIdsScratch[i]);
      }
    }
    _liveMachineIdsScratch.clear();
  }

  public setTileOverlay(gx: number, gz: number, kind: CapytorioTileOverlayKind): void {
    this.tileOverlays.set(packOverlayKey(Math.round(gx), Math.round(gz)), kind);
  }

  public getTileOverlay(gx: number, gz: number): CapytorioTileOverlayKind | null {
    return this.tileOverlays.get(packOverlayKey(Math.round(gx), Math.round(gz))) ?? null;
  }

  public exportTileOverlays(): Array<[number, number, CapytorioTileOverlayKind]> {
    const out: Array<[number, number, CapytorioTileOverlayKind]> = [];
    for (const [key, kind] of this.tileOverlays.entries()) {
      const gz = (key % 262144) - 131072;
      const gx = Math.floor(key / 262144) - 131072;
      out.push([gx, gz, kind]);
    }
    return out;
  }

  public importTileOverlays(
    entries: ReadonlyArray<[number, number, CapytorioTileOverlayKind]> | null | undefined
  ): void {
    if (!Array.isArray(entries)) return;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!Array.isArray(entry) || typeof entry[0] !== 'number' || typeof entry[1] !== 'number') {
        continue;
      }
      const kind = entry[2];
      if (
        kind === 'landfill' ||
        kind === 'stone_brick' ||
        kind === 'ice_platform' ||
        kind === 'concrete' ||
        kind === 'hazard_concrete' ||
        kind === 'refined_concrete' ||
        kind === 'refined_hazard_concrete' ||
        kind === 'foundation' ||
        kind === 'artificial_yuzu_soil' ||
        kind === 'artificial_lotus_soil' ||
        kind === 'overgrowth_yuzu_soil' ||
        kind === 'overgrowth_lotus_soil'
      ) {
        this.setTileOverlay(entry[0], entry[1], kind);
      }
    }
  }

  private getOrCreateMachineFreshnessMap(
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

  public bindSpoilageSystem(spoilageSystem: unknown): void {
    const sys = spoilageSystem instanceof CapytorioSpoilageSystem ? spoilageSystem : null;
    this.boundSpoilage = sys;
    if (!sys) return;
    // Migrate any pre-attach freshness buckets into the engine's unified spoilageSystem
    for (const [mid, map] of this.machineInFreshness.entries()) {
      for (const [itemKey, f] of map.entries()) {
        sys.setContainerFreshness01(`m:${mid}:in:${itemKey}`, f);
      }
    }
    for (const [mid, map] of this.machineOutFreshness.entries()) {
      for (const [itemKey, f] of map.entries()) {
        sys.setContainerFreshness01(`m:${mid}:out:${itemKey}`, f);
      }
    }
    for (const [itemKey, f] of this.pocketFreshness.entries()) {
      sys.setContainerFreshness01(`p:${itemKey}`, f);
    }
    for (const [k, f] of this.otherFreshness.entries()) {
      sys.setContainerFreshness01(k, f);
    }
    this.machineInFreshness.clear();
    this.machineOutFreshness.clear();
    this.pocketFreshness.clear();
    this.otherFreshness.clear();
  }

  public getContainerFreshness01(bucketKey: string): number {
    if (this.boundSpoilage) {
      return this.boundSpoilage.getContainerFreshness01(bucketKey);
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
            if (side === 'out') return this.machineOutFreshness.get(mid)?.get(itemKey) ?? 1.0;
          }
        }
      }
    }
    return this.otherFreshness.get(bucketKey) ?? 1.0;
  }

  public setContainerFreshness01(bucketKey: string, freshness01: number): void {
    if (this.boundSpoilage) {
      this.boundSpoilage.setContainerFreshness01(bucketKey, freshness01);
      return;
    }
    const clamped = Math.max(0, Math.min(1, Number.isFinite(freshness01) ? freshness01 : 1));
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
              this.getOrCreateMachineFreshnessMap(this.machineInFreshness, mid).set(itemKey, clamped);
              return;
            }
            if (side === 'out') {
              this.getOrCreateMachineFreshnessMap(this.machineOutFreshness, mid).set(itemKey, clamped);
              return;
            }
          }
        }
      }
    }
    this.otherFreshness.set(bucketKey, clamped);
  }

  public getAgriculturalPackFreshness01(machineId: number): number {
    if (this.boundSpoilage) {
      return this.boundSpoilage.getAgriculturalPackFreshness01(machineId);
    }
    const f = this.machineInFreshness.get(machineId)?.get('agricultural_science_pack') ?? 1.0;
    return Math.max(0.1, Math.min(1.0, f));
  }

  private recordSpoilageEvent(evt: CapytorioSwampWorldSpoilageEvent): void {
    this.recentSpoilageEvents.push(evt);
    if (this.recentSpoilageEvents.length > 32) {
      this.recentSpoilageEvents.shift();
    }
  }

  private hatchEggAt(
    engine: CapytorioFactoryEngine,
    eggItemId: 'sausage_pup' | 'swamp_pup',
    gx: number,
    gz: number
  ): 'hatch_meadow_dog' | 'hatch_swamp_dog' | 'spoilage' {
    if (engine.peacefulSausageDogs) {
      return 'spoilage';
    }
    this.totalEggsHatched += 1;
    if (eggItemId === 'sausage_pup') {
      const dogSys = engine.getSausageDogSystem();
      if (dogSys) {
        dogSys.spawnTestRaid(gx, gz, {
          isTileWater: (tx, tz) => engine.isTileWater(tx, tz),
          isTileSolidForDogs: (tx, tz) => engine.isTileSolidForDogs(tx, tz),
        });
      }
      return 'hatch_meadow_dog';
    }
    this.spawnTestSwampDog(engine, gx, gz);
    return 'hatch_swamp_dog';
  }

  private stepBufferSpoilage(
    engine: CapytorioFactoryEngine,
    buffer: Partial<Record<CapytorioItemId, number>>,
    existingMap: Map<string, number> | undefined,
    machineStore: Map<number, Map<string, number>> | null,
    location: 'machine' | 'pocket',
    machineId: number | null,
    originGx: number,
    originGz: number,
    dt: number
  ): void {
    // 1. Prune stale buckets whose item count dropped to 0 (prevents memory leak & stale-freshness inheritance!)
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
      if (!Object.prototype.hasOwnProperty.call(buffer, rawKey)) continue;
      const count = buffer[rawKey as CapytorioItemId] ?? 0;
      if (count <= 0) continue;
      decodeQualityItemKey(rawKey, _decodeScratch);
      const baseId = _decodeScratch.itemId;
      const quality = _decodeScratch.quality;
      const spoilSec = getEffectiveSpoilDurationSec(baseId, quality);
      if (spoilSec <= 0) continue;

      if (!freshnessMap) {
        freshnessMap =
          machineStore && machineId !== null
            ? this.getOrCreateMachineFreshnessMap(machineStore, machineId)
            : this.pocketFreshness;
      }
      const curFresh = freshnessMap.get(rawKey) ?? 1.0;
      const nextFresh = curFresh - dt / spoilSec;
      if (nextFresh > 0) {
        freshnessMap.set(rawKey, nextFresh);
        continue;
      }

      // Expired!
      freshnessMap.delete(rawKey);
      _removeKeysScratch.push(rawKey);
      this.totalItemsSpoiled += count;

      if (baseId === 'sausage_pup' || baseId === 'swamp_pup') {
        const outcome = this.hatchEggAt(engine, baseId, originGx, originGz);
        if (outcome === 'spoilage') {
          _addItemKeysScratch.push('spoilage');
          _addItemCountsScratch.push(count);
        }
        this.recordSpoilageEvent({
          location,
          machineId,
          itemId: baseId,
          spoiledInto: outcome,
          count,
        });
      } else {
        const meta = getCapytorioItemMeta(baseId);
        const resultId: CapytorioItemId = meta.spoilResult ?? 'spoilage';
        const outKey = encodeQualityItemKey(resultId, quality);
        _addItemKeysScratch.push(outKey);
        _addItemCountsScratch.push(count);
        this.recordSpoilageEvent({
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

  private stepBeltSpoilage(engine: CapytorioFactoryEngine, dt: number): void {
    for (let i = 0; i < this.cachedBelts.length; i++) {
      const belt = this.cachedBelts[i];
      const items = belt.beltItems;
      if (!items || items.length === 0) continue;

      for (let bi = items.length - 1; bi >= 0; bi--) {
        const bItem = items[bi];
        decodeQualityItemKey(bItem.item, _decodeScratch);
        const baseId = _decodeScratch.itemId;
        const quality = bItem.quality ?? _decodeScratch.quality;
        const spoilSec = getEffectiveSpoilDurationSec(baseId, quality);
        if (spoilSec <= 0) continue;

        const cur = typeof bItem.spoilage01 === 'number' ? bItem.spoilage01 : 1.0;
        const next = cur - dt / spoilSec;
        if (next > 0) {
          bItem.spoilage01 = next;
          continue;
        }

        const count = Math.max(1, Math.min(4, bItem.stackCount ?? 1));
        this.totalItemsSpoiled += count;

        if (baseId === 'sausage_pup' || baseId === 'swamp_pup') {
          const outcome = this.hatchEggAt(engine, baseId, belt.gx, belt.gz);
          if (outcome === 'spoilage') {
            bItem.item = 'spoilage';
            bItem.spoilage01 = undefined;
          } else {
            items.splice(bi, 1);
          }
          this.recordSpoilageEvent({
            location: 'belt',
            machineId: belt.id,
            itemId: baseId,
            spoiledInto: outcome,
            count,
          });
        } else {
          const meta = getCapytorioItemMeta(baseId);
          const resultId: CapytorioItemId = meta.spoilResult ?? 'spoilage';
          bItem.item = encodeQualityItemKey(resultId, quality);
          bItem.spoilage01 = undefined;
          this.recordSpoilageEvent({
            location: 'belt',
            machineId: belt.id,
            itemId: baseId,
            spoiledInto: resultId,
            count,
          });
        }
      }
    }
  }

  private getOrCreateFarmTimerIndex(machineId: number): number {
    const existing = this.farmIdxByMachineId.get(machineId);
    if (existing !== undefined) return existing;
    const idx = this.farmMachineIds.length;
    this.farmMachineIds.push(machineId);
    this.farmTimersSec.push(0);
    this.farmIdxByMachineId.set(machineId, idx);
    return idx;
  }

  private stepAgriculturalTowers(
    engine: CapytorioFactoryEngine,
    dt: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    if (this.cachedAgTowers.length === 0) return;
    const freeBuild = engine.freeBuildMode;
    const isGleba = engine.surfaceId === 'swamp_world';

    for (let i = 0; i < this.cachedAgTowers.length; i++) {
      const tower = this.cachedAgTowers[i];
      if (!freeBuild && (tower.powerSatisfaction01 ?? 0) < 0.25) continue;

      // Determine crop kind from input seeds, soil overlays in 7x7 grid, or Swamp World marsh soil
      let crop: 'yuzu_melon' | 'lotus_nut' | 'wood' | null = null;
      const hasYumakoSeed = (tower.inputBuffer.yuzu_melon_seed ?? 0) > 0;
      const hasJellynutSeed = (tower.inputBuffer.lotus_nut_seed ?? 0) > 0;
      const hasTreeSeed = (tower.inputBuffer.tree_seed ?? 0) > 0;

      if (hasYumakoSeed) {
        crop = 'yuzu_melon';
      } else if (hasJellynutSeed) {
        crop = 'lotus_nut';
      } else if (hasTreeSeed) {
        crop = 'wood';
      } else if (freeBuild) {
        if (!isGleba) {
          crop = 'wood';
        } else {
          // Check for artificial/overgrowth soil overlay in 7x7 plot grid before falling back to natural soil
          let overlayCrop: 'yuzu_melon' | 'lotus_nut' | null = null;
          for (let dx = -AG_TOWER_PLOT_RADIUS; dx <= AG_TOWER_PLOT_RADIUS && !overlayCrop; dx++) {
            for (let dz = -AG_TOWER_PLOT_RADIUS; dz <= AG_TOWER_PLOT_RADIUS; dz++) {
              const px = tower.gx + 1 + dx;
              const pz = tower.gz + 1 + dz;
              const ov = engine.getTileOverlayAt(px, pz) ?? this.getTileOverlay(px, pz);
              if (ov === 'artificial_yuzu_soil' || ov === 'overgrowth_yuzu_soil') {
                overlayCrop = 'yuzu_melon';
                break;
              }
              if (ov === 'artificial_lotus_soil' || ov === 'overgrowth_lotus_soil') {
                overlayCrop = 'lotus_nut';
                break;
              }
            }
          }
          crop = overlayCrop ?? hashPlotSoil(tower.gx, tower.gz);
        }
      }

      if (!crop) continue;

      // On Swamp World, verify at least one matching soil tile exists in the 7x7 plot grid
      if (isGleba && crop !== 'wood') {
        const expectedArtificial: CapytorioTileOverlayKind =
          crop === 'yuzu_melon' ? 'artificial_yuzu_soil' : 'artificial_lotus_soil';
        const expectedOvergrowth: CapytorioTileOverlayKind =
          crop === 'yuzu_melon' ? 'overgrowth_yuzu_soil' : 'overgrowth_lotus_soil';
        let hasSoil = false;
        for (let dx = -AG_TOWER_PLOT_RADIUS; dx <= AG_TOWER_PLOT_RADIUS && !hasSoil; dx++) {
          for (let dz = -AG_TOWER_PLOT_RADIUS; dz <= AG_TOWER_PLOT_RADIUS; dz++) {
            const px = tower.gx + 1 + dx;
            const pz = tower.gz + 1 + dz;
            const ov = engine.getTileOverlayAt(px, pz) ?? this.getTileOverlay(px, pz);
            if (
              ov === expectedArtificial ||
              ov === expectedOvergrowth ||
              (!ov && hashPlotSoil(px, pz) === crop)
            ) {
              hasSoil = true;
              break;
            }
          }
        }
        if (!hasSoil) continue;
      }

      const outItem: CapytorioItemId = crop;
      const curOut = tower.outputBuffer[outItem] ?? 0;
      const outRoom = getCapytorioAgTowerOutputRemainingCapacity(tower.outputBuffer, outItem);
      if (outRoom <= 0) continue;

      const idx = this.getOrCreateFarmTimerIndex(tower.id);
      this.farmTimersSec[idx] += dt;
      if (this.farmTimersSec[idx] < AG_TOWER_HARVEST_CYCLE_SEC) continue;
      this.farmTimersSec[idx] -= AG_TOWER_HARVEST_CYCLE_SEC;

      // Consume 1 planted seed (if not Free Build) and harvest fresh fruit (50/tree -> seed-sustainable)
      if (!freeBuild) {
        const seedId: CapytorioItemId =
          crop === 'yuzu_melon' ? 'yuzu_melon_seed' : crop === 'lotus_nut' ? 'lotus_nut_seed' : 'tree_seed';
        const rem = (tower.inputBuffer[seedId] ?? 0) - 1;
        if (rem <= 0) delete tower.inputBuffer[seedId];
        else tower.inputBuffer[seedId] = rem;
      }

      const yieldCount = crop === 'wood' ? 4 : AG_TOWER_FRUIT_YIELD;
      const actualAdded = Math.min(outRoom, yieldCount);
      tower.outputBuffer[outItem] = curOut + actualAdded;
      if (this.boundSpoilage) {
        this.boundSpoilage.blendMachineOutputFreshness(tower.id, outItem, curOut, actualAdded, 1.0);
      } else {
        this.getOrCreateMachineFreshnessMap(this.machineOutFreshness, tower.id).set(outItem, 1.0);
      }
      this.totalFruitHarvested += actualAdded;
      callbacks?.onMilestoneItem?.(outItem, actualAdded);
    }
  }

  private getOrCreateKennelIndex(machineId: number): number {
    const existing = this.kennelIdxByMachineId.get(machineId);
    if (existing !== undefined) return existing;
    const idx = this.kennelMachineIds.length;
    this.kennelMachineIds.push(machineId);
    this.kennelCycleSecs.push(0);
    this.kennelStarveSecs.push(0);
    this.kennelIdxByMachineId.set(machineId, idx);
    return idx;
  }

  private stepCaptiveKennels(engine: CapytorioFactoryEngine, dt: number): void {
    if (this.cachedCaptiveKennels.length === 0) return;
    const freeBuild = engine.freeBuildMode;

    for (let i = 0; i < this.cachedCaptiveKennels.length; i++) {
      const kennel = this.cachedCaptiveKennels[i];
      const idx = this.getOrCreateKennelIndex(kennel.id);
      const hasBioflux = freeBuild || (kennel.inputBuffer.bio_nectar ?? 0) >= 1;

      if (!hasBioflux) {
        this.kennelStarveSecs[idx] += dt;
        if (this.kennelStarveSecs[idx] >= CAPTIVE_KENNEL_STARVE_SEC) {
          this.kennelStarveSecs[idx] = 0;
          if (!engine.peacefulSausageDogs) {
            const outcome = this.hatchEggAt(engine, 'sausage_pup', kennel.gx + 2, kennel.gz + 2);
            if (outcome !== 'spoilage' && this.boundSpoilage) {
              this.boundSpoilage.totalEggsHatched += 1;
            }
          }
        }
        continue;
      }

      this.kennelStarveSecs[idx] = 0;
      const curEggs = kennel.outputBuffer.sausage_pup ?? 0;
      if (curEggs >= CAPTIVE_KENNEL_OUTPUT_CAP) continue;

      this.kennelCycleSecs[idx] += dt;
      if (this.kennelCycleSecs[idx] < CAPTIVE_KENNEL_CYCLE_SEC) continue;
      this.kennelCycleSecs[idx] -= CAPTIVE_KENNEL_CYCLE_SEC;

      if (!freeBuild) {
        const nextBio = (kennel.inputBuffer.bio_nectar ?? 0) - 1;
        if (nextBio <= 0) delete kennel.inputBuffer.bio_nectar;
        else kennel.inputBuffer.bio_nectar = nextBio;
      }

      const nextEggs = Math.min(CAPTIVE_KENNEL_OUTPUT_CAP, curEggs + CAPTIVE_KENNEL_EGG_YIELD);
      const addedEggs = Math.max(0, nextEggs - curEggs);
      kennel.outputBuffer.sausage_pup = nextEggs;
      if (this.boundSpoilage) {
        this.boundSpoilage.blendMachineOutputFreshness(
          kennel.id,
          'sausage_pup',
          curEggs,
          addedEggs,
          1.0
        );
      } else {
        this.getOrCreateMachineFreshnessMap(this.machineOutFreshness, kennel.id).set('sausage_pup', 1.0);
      }
      this.totalSausagePupsProduced += CAPTIVE_KENNEL_EGG_YIELD;
    }
  }

  public captureWildKennel(
    engine: CapytorioFactoryEngine,
    kennelId: number,
    options?: { freeBuild?: boolean }
  ): { ok: boolean; machine?: CapytorioMachine; reason?: string } {
    const freeBuild = options?.freeBuild ?? engine.freeBuildMode;
    const dogSys = engine.getSausageDogSystem();
    const kennels = dogSys ? dogSys.getKennels() : null;
    const targetKennel = kennels ? kennels.find((k) => k.id === kennelId) : undefined;
    if (!targetKennel) {
      return { ok: false, reason: 'Wild Sausage Dog Kennel not found' };
    }
    if (!freeBuild) {
      const pockets = engine.getPocketItemsRef();
      const rockets = pockets.capture_robot_rocket ?? 0;
      if (rockets < 1) {
        return { ok: false, reason: 'Requires 1 Capture bot rocket in pockets' };
      }
      if (rockets <= 1) delete pockets.capture_robot_rocket;
      else pockets.capture_robot_rocket = rockets - 1;
    }

    // Remove the wild 4x4 kennel so the domesticated 5x5 Captive Kennel can occupy its footprint cleanly
    const removedWild = dogSys?.removeWildKennelById?.(targetKennel.id) ?? null;
    targetKennel.sleeping = true;
    const prevFree = engine.freeBuildMode;
    engine.freeBuildMode = true;
    let placed: { ok: boolean; machine?: CapytorioMachine; reason?: string } = {
      ok: false,
      reason: 'Could not place Captive Kennel on tile',
    };
    const offsets: ReadonlyArray<[number, number]> = [
      [0, 0],
      [-1, 0],
      [0, -1],
      [-1, -1],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const attempt = engine.placeMachine(
        'captive_sausage_dog_kennel',
        targetKennel.gx + offsets[i][0],
        targetKennel.gz + offsets[i][1],
        0
      );
      if (attempt.ok && attempt.machine) {
        placed = attempt;
        break;
      }
      placed = attempt;
    }
    engine.freeBuildMode = prevFree;

    if (!placed.ok || !placed.machine) {
      // Atomic rollback: restore wild kennel & refund rocket if placement failed
      if (removedWild) {
        removedWild.sleeping = false;
        dogSys?.restoreWildKennel?.(removedWild);
      } else {
        targetKennel.sleeping = false;
      }
      if (!freeBuild) {
        const pockets = engine.getPocketItemsRef();
        pockets.capture_robot_rocket = (pockets.capture_robot_rocket ?? 0) + 1;
      }
      return { ok: false, reason: placed.reason ?? 'Could not place Captive Kennel on tile' };
    }

    // Preserve any items stored in the wild Kennel chest by transferring them into the new Captive Kennel
    if (removedWild?.storage) {
      for (const [itemId, qty] of Object.entries(removedWild.storage)) {
        if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
          const cleanQty = Math.floor(qty);
          placed.machine.outputBuffer[itemId] =
            (placed.machine.outputBuffer[itemId] ?? 0) + cleanQty;
        }
      }
    }

    // Emit Factorio 2.0 `capture-spawner` research trigger -> unlocks `captive-biter-spawner` -> Biolab
    engine.recordCaptureSpawnerTrigger('sausage_dog_kennel');
    return { ok: true, machine: placed.machine };
  }

  public listActiveSwampDogs(): readonly CapytorioSausageDogState[] {
    this.activeHoundStatesCache.length = 0;
    for (let i = 0; i < this.swampDogs.length; i++) {
      this.activeHoundStatesCache.push(this.swampDogs[i].state);
    }
    return this.activeHoundStatesCache;
  }

  public spawnTestSwampDog(
    _engine: CapytorioFactoryEngine,
    heroGx: number,
    heroGz: number
  ): CapytorioSausageDogState {
    const id = this.nextHoundId++;
    const spawnGx = Math.round(heroGx + 10);
    const spawnGz = Math.round(heroGz + 4);
    const lx = spawnGx * CAPYTORIO_TILE_SIZE;
    const lz = spawnGz * CAPYTORIO_TILE_SIZE;
    const segs = 6;
    const spineCoords: number[] = [];
    for (let i = 0; i < segs; i++) {
      spineCoords.push(lx - i * SEGMENT_SPACING_M, lz);
    }
    const state: CapytorioSausageDogState = {
      id,
      kennelId: -1,
      prototypeId: 'swamp_world-marsh-hound',
      tier: 'medium',
      state: 'raiding',
      lx,
      ly: 0,
      lz,
      yaw: 0,
      gaitPhase: 0,
      naturalSegments: MARSH_HOUND_NATURAL_SEGMENTS,
      maxSegments: MARSH_HOUND_MAX_SEGMENTS,
      bodySegments: segs,
      segmentHp: MARSH_HOUND_SEGMENT_HP,
      damageAccum: 0,
      stolenItems: ['yuzu_melon', 'lotus_nut'],
      spineCoords,
    };
    const idx = this.swampDogs.length;
    this.swampDogs.push({
      state,
      homeGx: spawnGx,
      homeGz: spawnGz,
      patrolAngleRad: 0,
      snackCooldownSec: 0,
    });
    this.marshHoundIdxById.set(id, idx);
    return state;
  }

  public applyStatusToSwampDog(
    dogId: number,
    slowdownSec: number,
    stunSec: number,
    repelSec: number
  ): boolean {
    for (let i = 0; i < this.swampDogs.length; i++) {
      const st = this.swampDogs[i].state;
      if (st.id !== dogId) continue;
      if (slowdownSec > 0) st.slowdownSec = Math.max(st.slowdownSec ?? 0, slowdownSec);
      if (stunSec > 0) st.stunSec = Math.max(st.stunSec ?? 0, stunSec);
      if (repelSec > 0) st.repelSec = Math.max(st.repelSec ?? 0, repelSec);
      return true;
    }
    return false;
  }

  public damageSwampDog(
    engine: CapytorioFactoryEngine,
    dogId: number,
    rawDamage: number,
    damageType: CapytorioDamageType
  ): { poppedCount: number; retreated: boolean } {
    const idx = this.marshHoundIdxById.get(dogId);
    if (idx === undefined) return { poppedCount: 0, retreated: false };
    const hound = this.swampDogs[idx];
    const st = hound.state;

    const effective = applyMarshHoundResistance(rawDamage, damageType);
    st.damageAccum += effective;
    if (damageType === 'electric') {
      st.electricSlowSec = Math.max(st.electricSlowSec ?? 0, 2.0);
    }

    let poppedCount = 0;
    while (st.damageAccum >= st.segmentHp && st.bodySegments > st.naturalSegments) {
      st.damageAccum -= st.segmentHp;
      st.bodySegments -= 1;
      if (st.spineCoords && st.spineCoords.length > st.bodySegments * 2) {
        st.spineCoords.length = st.bodySegments * 2;
      }
      const poppedItem = st.stolenItems.pop() ?? (poppedCount % 2 === 0 ? 'yuzu_melon' : 'lotus_nut');
      engine.spawnProtectedRecoveryItem(poppedItem, st.lx, st.lz);
      poppedCount += 1;
    }

    let retreated = false;
    if (st.bodySegments <= st.naturalSegments) {
      while (st.stolenItems.length > 0) {
        const extra = st.stolenItems.pop()!;
        engine.spawnProtectedRecoveryItem(extra, st.lx, st.lz);
        poppedCount += 1;
      }
      // Drop a starter Swamp pup on dry land when calming a Swamp World Swamp Dog
      engine.spawnProtectedRecoveryItem('swamp_pup', st.lx, st.lz);
      poppedCount += 1;
      st.state = 'retreating';
      st.damageAccum = 0;
      const lastIdx = this.swampDogs.length - 1;
      if (idx !== lastIdx) {
        const moved = this.swampDogs[lastIdx];
        this.swampDogs[idx] = moved;
        this.marshHoundIdxById.set(moved.state.id, idx);
      }
      this.swampDogs.pop();
      this.marshHoundIdxById.delete(dogId);
      retreated = true;
    }
    return { poppedCount, retreated };
  }

  private setRocketCooldownSec(machineId: number, sec: number): void {
    const existing = this.rocketIdxByMachineId.get(machineId);
    if (existing !== undefined) {
      this.rocketCooldownSecs[existing] = sec;
      return;
    }
    const idx = this.rocketMachineIds.length;
    this.rocketMachineIds.push(machineId);
    this.rocketCooldownSecs.push(sec);
    this.rocketIdxByMachineId.set(machineId, idx);
  }

  private getRocketCooldownSec(machineId: number): number {
    const idx = this.rocketIdxByMachineId.get(machineId);
    return idx !== undefined ? this.rocketCooldownSecs[idx] : 0;
  }

  private stepRocketTurrets(engine: CapytorioFactoryEngine, safeDt: number): void {
    if (this.cachedRocketTurrets.length === 0) return;

    const dogSys = engine.getSausageDogSystem();
    const lava_world = engine.getLavaWorldKernel();
    const nauvisDogs = dogSys ? dogSys.getActiveDogs() : null;
    const lavaDogs = lava_world ? lava_world.listActiveLavaDogs() : null;
    const hasMarsh = this.swampDogs.length > 0;
    const hasNauvis = nauvisDogs !== null && nauvisDogs.length > 0;
    const hasLava = lavaDogs !== null && lavaDogs.length > 0;
    if (!hasMarsh && !hasNauvis && !hasLava) return;

    const minRangeM = ROCKET_TURRET_MIN_RANGE_TILES * CAPYTORIO_TILE_SIZE;
    const minRangeSq = minRangeM * minRangeM;
    const splashM = ROCKET_TURRET_SPLASH_RADIUS_TILES * CAPYTORIO_TILE_SIZE;
    const splashSq = splashM * splashM;
    const freeBuild = engine.freeBuildMode;
    const rotSpeed = getCapytorioTurretRotationSpeedRadPerSec('rocket_turret');
    const dmgMult = engine.getWeaponDamageMultiplier('rocket');
    const spdMult = Math.max(0.1, engine.getWeaponSpeedMultiplier('rocket'));
    const effectiveCooldown = ROCKET_TURRET_COOLDOWN_SEC / spdMult;

    for (let i = 0; i < this.cachedRocketTurrets.length; i++) {
      const turret = this.cachedRocketTurrets[i];
      const explosiveRockets = turret.inputBuffer.explosive_rocket ?? 0;
      const rockets = turret.inputBuffer.rocket ?? 0;
      const useExplosiveRocket = explosiveRockets >= 1;
      if (!freeBuild && !useExplosiveRocket && rockets < 1) continue;

      const tLx = (turret.gx + 1) * CAPYTORIO_TILE_SIZE;
      const tLz = (turret.gz + 1) * CAPYTORIO_TILE_SIZE;
      const rangeM =
        ROCKET_TURRET_RANGE_TILES *
        getCapytorioTurretQualityRangeMultiplier(turret.quality) *
        CAPYTORIO_TILE_SIZE;
      const rangeSq = rangeM * rangeM;

      let targetId = -1;
      let targetKind: 'marsh' | 'capys_world' | 'lava' = 'marsh';
      let targetLx = 0;
      let targetLz = 0;
      let bestAssigned = Infinity;
      let bestDistSq = rangeSq;

      if (hasMarsh) {
        for (let d = 0; d < this.swampDogs.length; d++) {
          const st = this.swampDogs[d].state;
          if (st.state === 'retreating') continue;
          const dx = st.lx - tLx;
          const dz = st.lz - tLz;
          const dSq = dx * dx + dz * dz;
          if (dSq >= minRangeSq && dSq <= rangeSq && (0 < bestAssigned || (0 === bestAssigned && dSq < bestDistSq))) {
            bestAssigned = 0;
            bestDistSq = dSq;
            targetId = st.id;
            targetKind = 'marsh';
            targetLx = st.lx;
            targetLz = st.lz;
          }
        }
      }
      if (hasNauvis && nauvisDogs) {
        for (let d = 0; d < nauvisDogs.length; d++) {
          const dog = nauvisDogs[d];
          if (
            dog.state === 'retreating' ||
            dog.state === 'sleeping' ||
            dog.state === 'underground' ||
            dog.state === 'entering_kennel'
          ) {
            continue;
          }
          const dx = dog.lx - tLx;
          const dz = dog.lz - tLz;
          const dSq = dx * dx + dz * dz;
          if (dSq < minRangeSq || dSq > rangeSq) continue;
          const assigned = engine.getAssignedTurretTargetCount(dog.id);
          if (assigned < bestAssigned || (assigned === bestAssigned && dSq < bestDistSq)) {
            bestAssigned = assigned;
            bestDistSq = dSq;
            targetId = dog.id;
            targetKind = 'capys_world';
            targetLx = dog.lx;
            targetLz = dog.lz;
          }
        }
      }
      if (hasLava && lavaDogs) {
        for (let d = 0; d < lavaDogs.length; d++) {
          const dog = lavaDogs[d];
          if (dog.state === 'retreating') continue;
          const dx = dog.lx - tLx;
          const dz = dog.lz - tLz;
          const dSq = dx * dx + dz * dz;
          if (dSq >= minRangeSq && dSq <= rangeSq && (0 < bestAssigned || (0 === bestAssigned && dSq < bestDistSq))) {
            bestAssigned = 0;
            bestDistSq = dSq;
            targetId = dog.id;
            targetKind = 'lava';
            targetLx = dog.lx;
            targetLz = dog.lz;
          }
        }
      }

      if (targetId < 0) continue;

      const desiredYaw = Math.atan2(-(targetLx - tLx), -(targetLz - tLz));
      const curYaw = turret.turretAimYaw ?? dirToTurretAimYaw(turret.dir);
      const yawStep = stepTurretYawTowardTarget(curYaw, desiredYaw, rotSpeed * safeDt, _rocketYawScratch);
      turret.turretAimYaw = yawStep.nextYaw;
      if (!yawStep.aligned || this.getRocketCooldownSec(turret.id) > 0.001) continue;

      if (targetKind === 'capys_world') {
        engine.recordAssignedTurretTarget(targetId);
      }

      if (!freeBuild) {
        if (useExplosiveRocket) {
          if (explosiveRockets <= 1) delete turret.inputBuffer.explosive_rocket;
          else turret.inputBuffer.explosive_rocket = explosiveRockets - 1;
        } else {
          if (rockets <= 1) delete turret.inputBuffer.rocket;
          else turret.inputBuffer.rocket = rockets - 1;
        }
      }
      this.setRocketCooldownSec(turret.id, effectiveCooldown);
      this.totalRocketsFired += 1;

      const primaryDamage = (useExplosiveRocket ? 180 : ROCKET_TURRET_PRIMARY_DAMAGE) * dmgMult;
      const splashDamage = (useExplosiveRocket ? 100 : ROCKET_TURRET_SPLASH_DAMAGE) * dmgMult;
      const effectiveSplashSq = useExplosiveRocket
        ? 6.5 * CAPYTORIO_TILE_SIZE * (6.5 * CAPYTORIO_TILE_SIZE)
        : splashSq;

      let dogsAffected = 1;
      let damageDealt = primaryDamage;
      _splashIdsScratch.length = 0;

      if (targetKind === 'marsh') {
        for (let d = 0; d < this.swampDogs.length; d++) {
          const other = this.swampDogs[d].state;
          if (other.id === targetId || other.state === 'retreating') continue;
          const dx = other.lx - targetLx;
          const dz = other.lz - targetLz;
          if (dx * dx + dz * dz <= effectiveSplashSq) _splashIdsScratch.push(other.id);
        }
        this.damageSwampDog(engine, targetId, primaryDamage, 'explosion');
        for (let s = 0; s < _splashIdsScratch.length; s++) {
          this.damageSwampDog(engine, _splashIdsScratch[s], splashDamage, 'explosion');
          dogsAffected += 1;
          damageDealt += splashDamage;
        }
      } else if (targetKind === 'capys_world' && dogSys && nauvisDogs) {
        for (let d = 0; d < nauvisDogs.length; d++) {
          const other = nauvisDogs[d];
          if (
            other.id === targetId ||
            other.state === 'retreating' ||
            other.state === 'sleeping' ||
            other.state === 'underground' ||
            other.state === 'entering_kennel'
          ) {
            continue;
          }
          const dx = other.lx - targetLx;
          const dz = other.lz - targetLz;
          if (dx * dx + dz * dz <= effectiveSplashSq) _splashIdsScratch.push(other.id);
        }
        this.activeRecoveryEngine = engine;
        dogSys.applyTurretDamage(
          targetId,
          primaryDamage,
          'explosion',
          this.hoistedDogRecoveryCtx
        );
        for (let s = 0; s < _splashIdsScratch.length; s++) {
          dogSys.applyTurretDamage(
            _splashIdsScratch[s],
            splashDamage,
            'explosion',
            this.hoistedDogRecoveryCtx
          );
          dogsAffected += 1;
          damageDealt += splashDamage;
        }
        this.activeRecoveryEngine = null;
      } else if (targetKind === 'lava' && lava_world && lavaDogs) {
        for (let d = 0; d < lavaDogs.length; d++) {
          const other = lavaDogs[d];
          if (other.id === targetId) continue;
          const dx = other.lx - targetLx;
          const dz = other.lz - targetLz;
          if (dx * dx + dz * dz <= effectiveSplashSq) _splashIdsScratch.push(other.id);
        }
        lava_world.damageLavaDog(engine, targetId, primaryDamage, 'explosion');
        for (let s = 0; s < _splashIdsScratch.length; s++) {
          lava_world.damageLavaDog(engine, _splashIdsScratch[s], splashDamage, 'explosion');
          dogsAffected += 1;
          damageDealt += splashDamage;
        }
      }
      _splashIdsScratch.length = 0;

      this.recentRocketShots.push({
        turretMachineId: turret.id,
        fromGx: turret.gx + 1,
        fromGz: turret.gz + 1,
        targetDogId: targetId,
        damageDealt,
        dogsAffected,
      });
      if (this.recentRocketShots.length > 32) {
        this.recentRocketShots.shift();
      }
    }
  }

  public step(
    engine: CapytorioFactoryEngine,
    dt: number,
    heroLx: number,
    heroLz: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    const safeDt = Math.max(0, Math.min(0.5, dt));
    if (safeDt <= 0) return;

    this.syncTopologyCaches(engine);

    // 1. Tick Rocket turret cooldowns (zero-alloc swap-remove)
    for (let i = this.rocketMachineIds.length - 1; i >= 0; i--) {
      const next = this.rocketCooldownSecs[i] - safeDt;
      if (next <= 0) {
        const expiredId = this.rocketMachineIds[i];
        const lastIdx = this.rocketMachineIds.length - 1;
        if (i !== lastIdx) {
          const movedId = this.rocketMachineIds[lastIdx];
          this.rocketMachineIds[i] = movedId;
          this.rocketCooldownSecs[i] = this.rocketCooldownSecs[lastIdx];
          this.rocketIdxByMachineId.set(movedId, i);
        }
        this.rocketMachineIds.pop();
        this.rocketCooldownSecs.pop();
        this.rocketIdxByMachineId.delete(expiredId);
      } else {
        this.rocketCooldownSecs[i] = next;
      }
    }

    // 2. Step 3x3 Agricultural towers & 5x5 Captive kennels
    this.stepAgriculturalTowers(engine, safeDt, callbacks);
    this.stepCaptiveKennels(engine, safeDt);

    // 3. Step real-time Spoilage only if standalone (when attached to engine, engine.spoilageSystem owns all surfaces)
    const heroGx = Math.round(heroLx / CAPYTORIO_TILE_SIZE);
    const heroGz = Math.round(heroLz / CAPYTORIO_TILE_SIZE);
    if (!this.boundSpoilage && engine.spoilageSystem) {
      this.bindSpoilageSystem(engine.spoilageSystem);
    }
    if (this.boundSpoilage) {
      if (!engine.isSteppingEngineTick) {
        this.standaloneStepEngine = engine;
        try {
          this.boundSpoilage.step(
            safeDt,
            engine.machines.values(),
            engine.getPocketItemsRef(),
            heroGx,
            heroGz,
            null,
            engine.botNetwork,
            this.standaloneHatchCallback
          );
        } finally {
          this.standaloneStepEngine = null;
        }
      }
    } else {
      this.stepBeltSpoilage(engine, safeDt);
      for (let i = 0; i < this.cachedContainerMachines.length; i++) {
        const m = this.cachedContainerMachines[i];
        this.stepBufferSpoilage(
          engine,
          m.inputBuffer,
          this.machineInFreshness.get(m.id),
          this.machineInFreshness,
          'machine',
          m.id,
          m.gx,
          m.gz,
          safeDt
        );
        this.stepBufferSpoilage(
          engine,
          m.outputBuffer,
          this.machineOutFreshness.get(m.id),
          this.machineOutFreshness,
          'machine',
          m.id,
          m.gx,
          m.gz,
          safeDt
        );
      }
      this.stepBufferSpoilage(
        engine,
        engine.getPocketItemsRef(),
        this.pocketFreshness,
        null,
        'pocket',
        null,
        heroGx,
        heroGz,
        safeDt
      );
    }

    // 4. Step non-lethal Swamp World Swamp Dogs (patrolling / splashing through shallow marshes)
    for (let i = 0; i < this.swampDogs.length; i++) {
      const hound = this.swampDogs[i];
      const st = hound.state;
      hound.snackCooldownSec = Math.max(0, hound.snackCooldownSec - safeDt);
      if ((st.electricSlowSec ?? 0) > 0) {
        st.electricSlowSec = Math.max(0, (st.electricSlowSec ?? 0) - safeDt);
      }
      if ((st.slowdownSec ?? 0) > 0) {
        st.slowdownSec = Math.max(0, (st.slowdownSec ?? 0) - safeDt);
      }
      if ((st.stunSec ?? 0) > 0) {
        st.stunSec = Math.max(0, (st.stunSec ?? 0) - safeDt);
      }
      if ((st.repelSec ?? 0) > 0) {
        st.repelSec = Math.max(0, (st.repelSec ?? 0) - safeDt);
      }
      const slowMult =
        (st.stunSec ?? 0) > 0
          ? 0.0
          : (st.slowdownSec ?? 0) > 0
            ? 0.25
            : (st.electricSlowSec ?? 0) > 0
              ? 0.5
              : 1.0;
      hound.patrolAngleRad = (hound.patrolAngleRad + safeDt * 0.35 * slowMult) % (Math.PI * 2);
      const targetLx = (hound.homeGx + Math.cos(hound.patrolAngleRad) * 10) * CAPYTORIO_TILE_SIZE;
      const targetLz = (hound.homeGz + Math.sin(hound.patrolAngleRad) * 10) * CAPYTORIO_TILE_SIZE;
      let dx = targetLx - st.lx;
      let dz = targetLz - st.lz;
      if ((st.repelSec ?? 0) > 0) {
        dx = st.lx - heroGx * CAPYTORIO_TILE_SIZE;
        dz = st.lz - heroGz * CAPYTORIO_TILE_SIZE;
      }
      const dist = Math.hypot(dx, dz);
      if (dist > 0.15 && slowMult > 0) {
        const stepM = Math.min(dist, MARSH_HOUND_MOVE_SPEED * slowMult * safeDt);
        st.lx += (dx / dist) * stepM;
        st.lz += (dz / dist) * stepM;
        st.yaw = Math.atan2(dx, dz);
        st.gaitPhase = (st.gaitPhase + stepM * 1.6) % (Math.PI * 2);
      }
      if (st.spineCoords && st.spineCoords.length >= 2) {
        st.spineCoords[0] = st.lx;
        st.spineCoords[1] = st.lz;
        const count = Math.min(st.bodySegments, Math.floor(st.spineCoords.length / 2));
        for (let s = 1; s < count; s++) {
          const px = st.spineCoords[(s - 1) * 2];
          const pz = st.spineCoords[(s - 1) * 2 + 1];
          const cx = st.spineCoords[s * 2];
          const cz = st.spineCoords[s * 2 + 1];
          const sdx = cx - px;
          const sdz = cz - pz;
          const sdist = Math.hypot(sdx, sdz);
          if (sdist > SEGMENT_SPACING_M && sdist > 1e-4) {
            st.spineCoords[s * 2] = px + (sdx / sdist) * SEGMENT_SPACING_M;
            st.spineCoords[s * 2 + 1] = pz + (sdz / sdist) * SEGMENT_SPACING_M;
          }
        }
      }
    }

    // 5. Step 3x3 Rocket turrets
    if (!engine.peacefulSausageDogs) {
      this.stepRocketTurrets(engine, safeDt);
    }
  }

  public drainRecentSpoilageEvents(): CapytorioSwampWorldSpoilageEvent[] {
    if (this.boundSpoilage) {
      return this.boundSpoilage.drainRecentSpoilageEvents();
    }
    if (this.recentSpoilageEvents.length === 0) return [];
    const copy = this.recentSpoilageEvents.slice();
    this.recentSpoilageEvents.length = 0;
    return copy;
  }

  public drainRecentRocketShots(): CapytorioSwampWorldRocketShotEvent[] {
    if (this.recentRocketShots.length === 0) return [];
    const copy = this.recentRocketShots.slice();
    this.recentRocketShots.length = 0;
    return copy;
  }

  public getTelemetry() {
    return {
      activeSwampDogs: this.swampDogs.length,
      totalFruitHarvested: this.totalFruitHarvested,
      totalItemsSpoiled: this.boundSpoilage ? this.boundSpoilage.totalItemsSpoiled : this.totalItemsSpoiled,
      totalEggsHatched: this.boundSpoilage ? this.boundSpoilage.totalEggsHatched : this.totalEggsHatched,
      totalSausagePupsProduced: this.totalSausagePupsProduced,
      totalRocketsFired: this.totalRocketsFired,
    };
  }

  public serialize(): CapytorioSwampWorldSerializedData {
    const activeSwampDogs: CapytorioSausageDogState[] = [];
    for (let i = 0; i < this.swampDogs.length; i++) {
      const st = this.swampDogs[i].state;
      activeSwampDogs.push({
        ...st,
        stolenItems: st.stolenItems.slice(),
        ...(st.spineCoords ? { spineCoords: st.spineCoords.slice() } : {}),
      });
    }
    const freshnessBuckets: Array<[string, number]> = [];
    // When bound to engine.spoilageSystem, canonical spoilageState owns all freshness persistence
    if (!this.boundSpoilage) {
      for (const [mid, map] of this.machineInFreshness.entries()) {
        for (const [itemKey, f] of map.entries()) {
          freshnessBuckets.push([`m:${mid}:in:${itemKey}`, Math.round(f * 1000) / 1000]);
        }
      }
      for (const [mid, map] of this.machineOutFreshness.entries()) {
        for (const [itemKey, f] of map.entries()) {
          freshnessBuckets.push([`m:${mid}:out:${itemKey}`, Math.round(f * 1000) / 1000]);
        }
      }
      for (const [itemKey, f] of this.pocketFreshness.entries()) {
        freshnessBuckets.push([`p:${itemKey}`, Math.round(f * 1000) / 1000]);
      }
      for (const [k, f] of this.otherFreshness.entries()) {
        freshnessBuckets.push([k, Math.round(f * 1000) / 1000]);
      }
    }
    return {
      ...(activeSwampDogs.length > 0 ? { activeSwampDogs } : {}),
      ...(freshnessBuckets.length > 0 ? { freshnessBuckets } : {}),
      ...(this.totalFruitHarvested > 0 ? { totalFruitHarvested: this.totalFruitHarvested } : {}),
      ...(this.totalItemsSpoiled > 0 ? { totalItemsSpoiled: this.totalItemsSpoiled } : {}),
      ...(this.totalEggsHatched > 0 ? { totalEggsHatched: this.totalEggsHatched } : {}),
      ...(this.totalSausagePupsProduced > 0
        ? { totalSausagePupsProduced: this.totalSausagePupsProduced }
        : {}),
      ...(this.totalRocketsFired > 0 ? { totalRocketsFired: this.totalRocketsFired } : {}),
    };
  }

  public hydrate(data: CapytorioSwampWorldSerializedData | null | undefined): void {
    this.reset();
    if (!data || typeof data !== 'object') return;
    // When bound to engine.spoilageSystem, CapytorioSerializer already migrated legacy freshnessBuckets
    // with exact serializedMachineIdMap remapping; never overwrite remapped spoilageState here.
    if (!this.boundSpoilage && Array.isArray(data.freshnessBuckets)) {
      for (let i = 0; i < data.freshnessBuckets.length; i++) {
        const entry = data.freshnessBuckets[i];
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number') {
          this.setContainerFreshness01(entry[0], entry[1]);
        }
      }
    }
    if (Array.isArray(data.activeSwampDogs)) {
      for (let i = 0; i < data.activeSwampDogs.length; i++) {
        const st = data.activeSwampDogs[i];
        if (!st || typeof st.id !== 'number') continue;
        const copy: CapytorioSausageDogState = {
          ...st,
          stolenItems: Array.isArray(st.stolenItems) ? st.stolenItems.slice() : [],
          ...(Array.isArray(st.spineCoords) ? { spineCoords: st.spineCoords.slice() } : {}),
        };
        const idx = this.swampDogs.length;
        this.swampDogs.push({
          state: copy,
          homeGx: Math.round(copy.lx / CAPYTORIO_TILE_SIZE),
          homeGz: Math.round(copy.lz / CAPYTORIO_TILE_SIZE),
          patrolAngleRad: 0,
          snackCooldownSec: 0,
        });
        this.marshHoundIdxById.set(copy.id, idx);
        this.nextHoundId = Math.max(this.nextHoundId, copy.id + 1);
      }
    }
    if (typeof data.totalFruitHarvested === 'number' && Number.isFinite(data.totalFruitHarvested)) {
      this.totalFruitHarvested = Math.max(0, Math.floor(data.totalFruitHarvested));
    }
    if (typeof data.totalItemsSpoiled === 'number' && Number.isFinite(data.totalItemsSpoiled)) {
      const legacySpoiled = Math.max(0, Math.floor(data.totalItemsSpoiled));
      this.totalItemsSpoiled = legacySpoiled;
      if (this.boundSpoilage && this.boundSpoilage.totalItemsSpoiled === 0 && legacySpoiled > 0) {
        this.boundSpoilage.totalItemsSpoiled = legacySpoiled;
      }
    }
    if (typeof data.totalEggsHatched === 'number' && Number.isFinite(data.totalEggsHatched)) {
      const legacyHatched = Math.max(0, Math.floor(data.totalEggsHatched));
      this.totalEggsHatched = legacyHatched;
      if (this.boundSpoilage && this.boundSpoilage.totalEggsHatched === 0 && legacyHatched > 0) {
        this.boundSpoilage.totalEggsHatched = legacyHatched;
      }
    }
    if (
      typeof data.totalSausagePupsProduced === 'number' &&
      Number.isFinite(data.totalSausagePupsProduced)
    ) {
      this.totalSausagePupsProduced = Math.max(0, Math.floor(data.totalSausagePupsProduced));
    }
    if (typeof data.totalRocketsFired === 'number' && Number.isFinite(data.totalRocketsFired)) {
      this.totalRocketsFired = Math.max(0, Math.floor(data.totalRocketsFired));
    }
  }

  public reset(): void {
    this.farmMachineIds.length = 0;
    this.farmTimersSec.length = 0;
    this.farmIdxByMachineId.clear();
    this.kennelMachineIds.length = 0;
    this.kennelCycleSecs.length = 0;
    this.kennelStarveSecs.length = 0;
    this.kennelIdxByMachineId.clear();
    this.rocketMachineIds.length = 0;
    this.rocketCooldownSecs.length = 0;
    this.rocketIdxByMachineId.clear();
    this.machineInFreshness.clear();
    this.machineOutFreshness.clear();
    this.pocketFreshness.clear();
    this.otherFreshness.clear();
    this.tileOverlays.clear();
    this.swampDogs.length = 0;
    this.marshHoundIdxById.clear();
    this.activeHoundStatesCache.length = 0;
    this.totalFruitHarvested = 0;
    this.totalItemsSpoiled = 0;
    this.totalEggsHatched = 0;
    this.totalSausagePupsProduced = 0;
    this.totalRocketsFired = 0;
    this.recentSpoilageEvents.length = 0;
    this.recentRocketShots.length = 0;
    this.lastScannedTopologyRev = -1;
    this.cachedAgTowers.length = 0;
    this.cachedCaptiveKennels.length = 0;
    this.cachedRocketTurrets.length = 0;
    this.cachedBelts.length = 0;
    this.cachedContainerMachines.length = 0;
    this.activeRecoveryEngine = null;
  }
}
