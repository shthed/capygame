/**
 * Capytorio Milestone 4 — Zappy World Planet Gameplay Kernel (`feature-capytorio-planet-zappy_world`).
 *
 * Implements Zappy World's signature Space Age mechanics in a dedicated lazy chunk:
 * 1. Nocturnal Lightning Storms (`180s` day/storm cycle: `0..90s` calm, `90..180s` high-voltage storm).
 * 2. Lightning Protection & Accumulator Harvesting:
 *    - `Lightning rod` (`1x1`, `15`-tile radius, `20%` harvest efficiency, `200 MJ` per `1,000 MJ` bolt).
 *    - `Lightning collector` (`2x2`, `25`-tile radius, `40%` harvest efficiency, `400 MJ` per `1,000 MJ` bolt).
 *    - Harvested storm energy charges placed `Accumulator` banks (`5.0 MJ` cap each).
 * 3. 100% Non-Destructive Unprotected Strikes:
 *    - Unprotected buildings suffer a brief `2.5s` overload stun (pausing production with spark VFX, never deleting buildings).
 *    - Unprotected nearby Capybara hero triggers a playful `0.85s` static-fur hop.
 * 4. `4x4` `Tesla turret` (`30`-tile range, `1 MW`): electric chain-lightning zapping up to `4` targets with non-lethal damage + slow.
 * 5. Zero-allocation steady-state `step()` using `topologyRevision`-cached entity lists and module-scoped scratch buffers.
 */

import {
  CAPYTORIO_TILE_SIZE,
  dirToTurretAimYaw,
  getCapytorioAccumulatorCapacityMj,
  getCapytorioTurretQualityRangeMultiplier,
  getCapytorioTurretRotationSpeedRadPerSec,
  stepTurretYawTowardTarget,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../../sim/CapytorioFactoryEngine';
import type {
  CapytorioZappyWorldKernelHandle,
  CapytorioZappyWorldSerializedData,
  CapytorioLightningStrikeEvent,
  CapytorioTeslaZapEvent,
} from '../CapytorioPlanetContracts';

export const ZAPPY_WORLD_STORM_CYCLE_SEC = 180;
export const ZAPPY_WORLD_STORM_START_SEC = 90;
export const ZAPPY_WORLD_STRIKE_INTERVAL_SEC = 1.8;
export const ZAPPY_WORLD_BOLT_ENERGY_MJ = 1000;

export const LIGHTNING_ROD_RADIUS_TILES = 15;
export const LIGHTNING_ROD_EFFICIENCY = 0.2;
export const LIGHTNING_COLLECTOR_RADIUS_TILES = 25;
export const LIGHTNING_COLLECTOR_EFFICIENCY = 0.4;

export const LIGHTNING_OVERLOAD_STUN_SEC = 2.5;
export const HERO_STATIC_HOP_SEC = 0.85;
export const ACCUMULATOR_MAX_MJ = 5.0;

export const TESLA_TURRET_RANGE_TILES = 30;
export const TESLA_TURRET_COOLDOWN_SEC = 2.0;
export const TESLA_TURRET_CHAIN_RANGE_TILES = 10;
export const TESLA_TURRET_MAX_CHAINS = 4;
export const TESLA_TURRET_PRIMARY_DAMAGE = 36;
export const TESLA_TURRET_CHAIN_DAMAGE = 20;

const _chainIdsScratch: number[] = [];
const _teslaYawScratch = { nextYaw: 0, aligned: false };

function hashStrikeSeed(stepIndex: number): number {
  let h = (stepIndex * 0x27d4eb2d) ^ 0x165667b1;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export class CapytorioZappyWorldKernel implements CapytorioZappyWorldKernelHandle {
  public readonly planetId = 'zappy_world' as const;

  private stormTimeSec = 0;
  private strikeCooldownSec = ZAPPY_WORLD_STRIKE_INTERVAL_SEC;
  private strikeSequence = 1;
  private heroStaticHopSec = 0;

  private totalStrikesHarvested = 0;
  private totalEnergyHarvestedMj = 0;
  private totalUnprotectedStuns = 0;
  private totalTeslaZaps = 0;

  // Zero-allocation parallel indexed arrays for active stun & Tesla cooldown timers
  private readonly stunMachineIds: number[] = [];
  private readonly stunRemainingSecs: number[] = [];
  private readonly stunIndexByMachineId = new Map<number, number>();
  private readonly teslaMachineIds: number[] = [];
  private readonly teslaCooldownSecs: number[] = [];
  private readonly teslaIndexByMachineId = new Map<number, number>();

  // Hoisted callback context to avoid per-zap closure allocations
  private activeRecoveryEngine: CapytorioFactoryEngine | null = null;
  private readonly hoistedDogRecoveryCtx = {
    spawnProtectedRecoveryItem: (itemId: CapytorioItemId, lx: number, lz: number): boolean =>
      this.activeRecoveryEngine
        ? this.activeRecoveryEngine.spawnProtectedRecoveryItem(itemId, lx, lz)
        : false,
  };

  private readonly recentLightningStrikes: CapytorioLightningStrikeEvent[] = [];
  private readonly recentTeslaZaps: CapytorioTeslaZapEvent[] = [];

  // Topology-cached machine lists so steady-state `step()` does zero allocations
  private lastScannedTopologyRev = -1;
  private readonly cachedProtectors: CapytorioMachine[] = [];
  private readonly cachedAccumulators: CapytorioMachine[] = [];
  private readonly cachedTeslaTurrets: CapytorioMachine[] = [];
  private readonly cachedOtherMachines: CapytorioMachine[] = [];

  private setMachineStunSec(machineId: number, sec: number): void {
    const existingIdx = this.stunIndexByMachineId.get(machineId);
    if (existingIdx !== undefined) {
      this.stunRemainingSecs[existingIdx] = sec;
      return;
    }
    const idx = this.stunMachineIds.length;
    this.stunMachineIds.push(machineId);
    this.stunRemainingSecs.push(sec);
    this.stunIndexByMachineId.set(machineId, idx);
  }

  private setTeslaCooldownSec(machineId: number, sec: number): void {
    const existingIdx = this.teslaIndexByMachineId.get(machineId);
    if (existingIdx !== undefined) {
      this.teslaCooldownSecs[existingIdx] = sec;
      return;
    }
    const idx = this.teslaMachineIds.length;
    this.teslaMachineIds.push(machineId);
    this.teslaCooldownSecs.push(sec);
    this.teslaIndexByMachineId.set(machineId, idx);
  }

  private getTeslaCooldownSec(machineId: number): number {
    const idx = this.teslaIndexByMachineId.get(machineId);
    return idx !== undefined ? this.teslaCooldownSecs[idx] : 0;
  }

  private syncTopologyCaches(engine: CapytorioFactoryEngine): void {
    if (engine.topologyRevision === this.lastScannedTopologyRev) return;
    this.lastScannedTopologyRev = engine.topologyRevision;
    this.cachedProtectors.length = 0;
    this.cachedAccumulators.length = 0;
    this.cachedTeslaTurrets.length = 0;
    this.cachedOtherMachines.length = 0;

    for (const m of engine.machines.values()) {
      const v = m.variantItemId;
      if (v === 'lightning_rod' || v === 'lightning_collector') {
        this.cachedProtectors.push(m);
      } else if (v === 'accumulator') {
        this.cachedAccumulators.push(m);
      } else if (v === 'tesla_turret') {
        this.cachedTeslaTurrets.push(m);
        this.cachedOtherMachines.push(m);
      } else if (m.type !== 'belt') {
        this.cachedOtherMachines.push(m);
      }
    }
  }

  public isStormActive(): boolean {
    return this.stormTimeSec >= ZAPPY_WORLD_STORM_START_SEC;
  }

  public getStormTimeSec(): number {
    return this.stormTimeSec;
  }

  public setStormTimeSec(sec: number): void {
    if (!Number.isFinite(sec)) return;
    const mod = sec % ZAPPY_WORLD_STORM_CYCLE_SEC;
    this.stormTimeSec = mod < 0 ? mod + ZAPPY_WORLD_STORM_CYCLE_SEC : mod;
  }

  public getMachineOverloadStunSec(machineId: number): number {
    const idx = this.stunIndexByMachineId.get(machineId);
    return idx !== undefined ? this.stunRemainingSecs[idx] : 0;
  }

  public isMachineStunned(machineId: number): boolean {
    return this.getMachineOverloadStunSec(machineId) > 0.001;
  }

  public getHeroStaticHopSec(): number {
    return this.heroStaticHopSec;
  }

  private findBestProtectorForTile(
    engine: CapytorioFactoryEngine,
    gx: number,
    gz: number
  ): CapytorioMachine | null {
    this.syncTopologyCaches(engine);
    let best: CapytorioMachine | null = null;
    let bestEfficiency = -1;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (let i = 0; i < this.cachedProtectors.length; i++) {
      const p = this.cachedProtectors[i];
      const isCollector = p.variantItemId === 'lightning_collector';
      const centerOffset = isCollector ? 0.5 : 0;
      const radius = isCollector ? LIGHTNING_COLLECTOR_RADIUS_TILES : LIGHTNING_ROD_RADIUS_TILES;
      const eff = isCollector ? LIGHTNING_COLLECTOR_EFFICIENCY : LIGHTNING_ROD_EFFICIENCY;
      const dx = gx - (p.gx + centerOffset);
      const dz = gz - (p.gz + centerOffset);
      const dSq = dx * dx + dz * dz;
      if (dSq > radius * radius) continue;
      if (eff > bestEfficiency || (eff === bestEfficiency && dSq < bestDistSq)) {
        best = p;
        bestEfficiency = eff;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  public isTileLightningProtected(engine: CapytorioFactoryEngine, gx: number, gz: number): boolean {
    return this.findBestProtectorForTile(engine, gx, gz) !== null;
  }

  public triggerLightningStrikeAt(
    engine: CapytorioFactoryEngine,
    gx: number,
    gz: number,
    heroLx?: number,
    heroLz?: number
  ): CapytorioLightningStrikeEvent {
    this.syncTopologyCaches(engine);
    const protector = this.findBestProtectorForTile(engine, gx, gz);

    let harvestedMj = 0;
    let stunnedMachineId: number | null = null;
    let triggeredHeroHop = false;
    let protectorVariant: 'lightning_rod' | 'lightning_collector' | null = null;

    if (protector) {
      const isCollector = protector.variantItemId === 'lightning_collector';
      protectorVariant = isCollector ? 'lightning_collector' : 'lightning_rod';
      const efficiency = isCollector ? LIGHTNING_COLLECTOR_EFFICIENCY : LIGHTNING_ROD_EFFICIENCY;
      const availableMj = ZAPPY_WORLD_BOLT_ENERGY_MJ * efficiency;

      // Distribute harvested storm energy into placed Accumulator banks (5 MJ each).
      // `harvestedMj` consistently reports actual energy stored in Accumulator capacity (`0` if absent/full).
      let remainingMj = availableMj;
      for (let i = 0; i < this.cachedAccumulators.length && remainingMj > 1e-4; i++) {
        const acc = this.cachedAccumulators[i];
        const cur = Number.isFinite(acc.accumulatorEnergyMj) ? acc.accumulatorEnergyMj! : 0;
        const capMj = getCapytorioAccumulatorCapacityMj(acc.quality);
        const room = Math.max(0, capMj - cur);
        if (room <= 1e-4) continue;
        const add = Math.min(room, remainingMj);
        acc.accumulatorEnergyMj = cur + add;
        remainingMj -= add;
        harvestedMj += add;
      }
      this.totalStrikesHarvested += 1;
      this.totalEnergyHarvestedMj += harvestedMj;
    } else {
      // Non-destructive overload stun on unprotected machine at `(gx, gz)`
      const hitMachine = engine.getMachineAt(gx, gz);
      if (
        hitMachine &&
        hitMachine.variantItemId !== 'lightning_rod' &&
        hitMachine.variantItemId !== 'lightning_collector'
      ) {
        this.setMachineStunSec(hitMachine.id, LIGHTNING_OVERLOAD_STUN_SEC);
        stunnedMachineId = hitMachine.id;
        this.totalUnprotectedStuns += 1;
      }
      // Playful harmless static-fur hop when lightning crackles close to the Capybara hero
      if (typeof heroLx === 'number' && typeof heroLz === 'number') {
        const heroGx = heroLx / CAPYTORIO_TILE_SIZE;
        const heroGz = heroLz / CAPYTORIO_TILE_SIZE;
        const dx = gx - heroGx;
        const dz = gz - heroGz;
        if (dx * dx + dz * dz <= 16) {
          if (!engine.absorbHeroShockOrStun(25)) {
            this.heroStaticHopSec = HERO_STATIC_HOP_SEC;
            triggeredHeroHop = true;
          }
        }
      }
    }

    const evt: CapytorioLightningStrikeEvent = {
      gx,
      gz,
      protectedByMachineId: protector ? protector.id : null,
      protectorVariant,
      harvestedMj,
      stunnedMachineId,
      triggeredHeroHop,
    };
    this.recentLightningStrikes.push(evt);
    if (this.recentLightningStrikes.length > 32) {
      this.recentLightningStrikes.shift();
    }
    return evt;
  }

  private stepTeslaTurrets(engine: CapytorioFactoryEngine, safeDt: number): void {
    if (this.cachedTeslaTurrets.length === 0) return;

    const dogSys = engine.getSausageDogSystem();
    const lava_world = engine.getLavaWorldKernel();
    const swamp_world = engine.getSwampWorldKernel();
    const nauvisDogs = dogSys ? dogSys.getActiveDogs() : null;
    const lavaDogs = lava_world ? lava_world.listActiveLavaDogs() : null;
    const swampDogs = swamp_world ? swamp_world.listActiveSwampDogs() : null;
    const hasNauvisDogs = nauvisDogs !== null && nauvisDogs.length > 0;
    const hasLavaDogs = lavaDogs !== null && lavaDogs.length > 0;
    const hasMarshHounds = swampDogs !== null && swampDogs.length > 0;
    if (!hasNauvisDogs && !hasLavaDogs && !hasMarshHounds) return;

    const chainRangeM = TESLA_TURRET_CHAIN_RANGE_TILES * CAPYTORIO_TILE_SIZE;
    const chainRangeSq = chainRangeM * chainRangeM;
    const freeBuild = engine.freeBuildMode;
    const rotSpeed = getCapytorioTurretRotationSpeedRadPerSec('tesla_turret');
    const dmgMult = engine.getWeaponDamageMultiplier('tesla');
    const spdMult = Math.max(0.1, engine.getWeaponSpeedMultiplier('tesla'));
    const primaryDmg = TESLA_TURRET_PRIMARY_DAMAGE * dmgMult;
    const chainDmg = TESLA_TURRET_CHAIN_DAMAGE * dmgMult;
    const effectiveCooldown = TESLA_TURRET_COOLDOWN_SEC / spdMult;

    for (let i = 0; i < this.cachedTeslaTurrets.length; i++) {
      const turret = this.cachedTeslaTurrets[i];
      if (this.isMachineStunned(turret.id)) continue;
      if (!freeBuild && (turret.powerSatisfaction01 ?? 0) < 0.4) continue;

      const tLx = (turret.gx + 1.5) * CAPYTORIO_TILE_SIZE;
      const tLz = (turret.gz + 1.5) * CAPYTORIO_TILE_SIZE;
      const rangeM =
        TESLA_TURRET_RANGE_TILES *
        getCapytorioTurretQualityRangeMultiplier(turret.quality) *
        CAPYTORIO_TILE_SIZE;
      const rangeSq = rangeM * rangeM;

      // Prefer least-targeted, nearest active threat (skip retreating/sleeping/underground dogs)
      let primaryId = -1;
      let primaryKind: 'capys_world' | 'lava' | 'marsh' = 'capys_world';
      let primaryLx = 0;
      let primaryLz = 0;
      let bestAssigned = Infinity;
      let bestDistSq = rangeSq;

      if (hasNauvisDogs && nauvisDogs) {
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
          if (dSq > rangeSq) continue;
          const assigned = engine.getAssignedTurretTargetCount(dog.id);
          if (assigned < bestAssigned || (assigned === bestAssigned && dSq < bestDistSq)) {
            bestAssigned = assigned;
            bestDistSq = dSq;
            primaryId = dog.id;
            primaryKind = 'capys_world';
            primaryLx = dog.lx;
            primaryLz = dog.lz;
          }
        }
      }
      if (hasLavaDogs && lavaDogs) {
        for (let d = 0; d < lavaDogs.length; d++) {
          const dog = lavaDogs[d];
          if (dog.state === 'retreating') continue;
          const dx = dog.lx - tLx;
          const dz = dog.lz - tLz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= rangeSq && (0 < bestAssigned || (0 === bestAssigned && dSq < bestDistSq))) {
            bestAssigned = 0;
            bestDistSq = dSq;
            primaryId = dog.id;
            primaryKind = 'lava';
            primaryLx = dog.lx;
            primaryLz = dog.lz;
          }
        }
      }
      if (hasMarshHounds && swampDogs) {
        for (let d = 0; d < swampDogs.length; d++) {
          const hound = swampDogs[d];
          if (hound.state === 'retreating') continue;
          const dx = hound.lx - tLx;
          const dz = hound.lz - tLz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= rangeSq && (0 < bestAssigned || (0 === bestAssigned && dSq < bestDistSq))) {
            bestAssigned = 0;
            bestDistSq = dSq;
            primaryId = hound.id;
            primaryKind = 'marsh';
            primaryLx = hound.lx;
            primaryLz = hound.lz;
          }
        }
      }

      if (primaryId < 0) continue;

      const desiredYaw = Math.atan2(-(primaryLx - tLx), -(primaryLz - tLz));
      const curYaw = turret.turretAimYaw ?? dirToTurretAimYaw(turret.dir);
      const yawStep = stepTurretYawTowardTarget(curYaw, desiredYaw, rotSpeed * safeDt, _teslaYawScratch);
      turret.turretAimYaw = yawStep.nextYaw;
      if (!yawStep.aligned || this.getTeslaCooldownSec(turret.id) > 0.001) continue;

      if (primaryKind === 'capys_world') {
        engine.recordAssignedTurretTarget(primaryId);
      }

      this.setTeslaCooldownSec(turret.id, effectiveCooldown);
      this.totalTeslaZaps += 1;

      let totalDamage = primaryDmg;
      let chainedCount = 1;
      _chainIdsScratch.length = 0;

      if (primaryKind === 'capys_world' && dogSys && nauvisDogs) {
        for (let d = 0; d < nauvisDogs.length && _chainIdsScratch.length < TESLA_TURRET_MAX_CHAINS - 1; d++) {
          const other = nauvisDogs[d];
          if (
            other.id === primaryId ||
            other.state === 'retreating' ||
            other.state === 'sleeping' ||
            other.state === 'underground' ||
            other.state === 'entering_kennel'
          ) {
            continue;
          }
          const dx = other.lx - primaryLx;
          const dz = other.lz - primaryLz;
          if (dx * dx + dz * dz <= chainRangeSq) {
            _chainIdsScratch.push(other.id);
          }
        }
        this.activeRecoveryEngine = engine;
        dogSys.applyTurretDamage(
          primaryId,
          primaryDmg,
          'electric',
          this.hoistedDogRecoveryCtx
        );
        for (let c = 0; c < _chainIdsScratch.length; c++) {
          dogSys.applyTurretDamage(
            _chainIdsScratch[c],
            chainDmg,
            'electric',
            this.hoistedDogRecoveryCtx
          );
          chainedCount += 1;
          totalDamage += chainDmg;
        }
        this.activeRecoveryEngine = null;
      } else if (primaryKind === 'lava' && lava_world && lavaDogs) {
        for (let d = 0; d < lavaDogs.length && _chainIdsScratch.length < TESLA_TURRET_MAX_CHAINS - 1; d++) {
          const other = lavaDogs[d];
          if (other.id === primaryId) continue;
          const dx = other.lx - primaryLx;
          const dz = other.lz - primaryLz;
          if (dx * dx + dz * dz <= chainRangeSq) {
            _chainIdsScratch.push(other.id);
          }
        }
        lava_world.damageLavaDog(engine, primaryId, primaryDmg, 'electric');
        for (let c = 0; c < _chainIdsScratch.length; c++) {
          lava_world.damageLavaDog(engine, _chainIdsScratch[c], chainDmg, 'electric');
          chainedCount += 1;
          totalDamage += chainDmg;
        }
      } else if (primaryKind === 'marsh' && swamp_world && swampDogs) {
        for (let d = 0; d < swampDogs.length && _chainIdsScratch.length < TESLA_TURRET_MAX_CHAINS - 1; d++) {
          const other = swampDogs[d];
          if (other.id === primaryId) continue;
          const dx = other.lx - primaryLx;
          const dz = other.lz - primaryLz;
          if (dx * dx + dz * dz <= chainRangeSq) {
            _chainIdsScratch.push(other.id);
          }
        }
        swamp_world.damageSwampDog(engine, primaryId, primaryDmg, 'electric');
        for (let c = 0; c < _chainIdsScratch.length; c++) {
          swamp_world.damageSwampDog(engine, _chainIdsScratch[c], chainDmg, 'electric');
          chainedCount += 1;
          totalDamage += chainDmg;
        }
      }
      _chainIdsScratch.length = 0;

      const evt: CapytorioTeslaZapEvent = {
        turretMachineId: turret.id,
        fromGx: turret.gx + 1.5,
        fromGz: turret.gz + 1.5,
        primaryTargetDogId: primaryId,
        chainedCount,
        damageDealt: totalDamage,
      };
      this.recentTeslaZaps.push(evt);
      if (this.recentTeslaZaps.length > 32) {
        this.recentTeslaZaps.shift();
      }
    }
  }

  public step(
    engine: CapytorioFactoryEngine,
    dt: number,
    heroLx: number,
    heroLz: number,
    _callbacks?: CapytorioStepCallbacks
  ): void {
    const safeDt = Math.max(0, Math.min(0.5, dt));
    if (safeDt <= 0) return;

    this.syncTopologyCaches(engine);

    // 1. Tick non-destructive machine overload stun timers and Tesla turret cooldowns (zero allocations)
    for (let i = this.stunMachineIds.length - 1; i >= 0; i--) {
      const next = this.stunRemainingSecs[i] - safeDt;
      if (next <= 0) {
        const expiredId = this.stunMachineIds[i];
        const lastIdx = this.stunMachineIds.length - 1;
        if (i !== lastIdx) {
          const movedId = this.stunMachineIds[lastIdx];
          this.stunMachineIds[i] = movedId;
          this.stunRemainingSecs[i] = this.stunRemainingSecs[lastIdx];
          this.stunIndexByMachineId.set(movedId, i);
        }
        this.stunMachineIds.pop();
        this.stunRemainingSecs.pop();
        this.stunIndexByMachineId.delete(expiredId);
      } else {
        this.stunRemainingSecs[i] = next;
      }
    }
    for (let i = this.teslaMachineIds.length - 1; i >= 0; i--) {
      const next = this.teslaCooldownSecs[i] - safeDt;
      if (next <= 0) {
        const expiredId = this.teslaMachineIds[i];
        const lastIdx = this.teslaMachineIds.length - 1;
        if (i !== lastIdx) {
          const movedId = this.teslaMachineIds[lastIdx];
          this.teslaMachineIds[i] = movedId;
          this.teslaCooldownSecs[i] = this.teslaCooldownSecs[lastIdx];
          this.teslaIndexByMachineId.set(movedId, i);
        }
        this.teslaMachineIds.pop();
        this.teslaCooldownSecs.pop();
        this.teslaIndexByMachineId.delete(expiredId);
      } else {
        this.teslaCooldownSecs[i] = next;
      }
    }
    if (this.heroStaticHopSec > 0) {
      this.heroStaticHopSec = Math.max(0, this.heroStaticHopSec - safeDt);
    }

    // 2. Step Zappy World nocturnal lightning storm cycle (`0..90s` calm, `90..180s` storm)
    if (engine.surfaceId === 'zappy_world') {
      this.stormTimeSec = (this.stormTimeSec + safeDt) % ZAPPY_WORLD_STORM_CYCLE_SEC;
      if (this.stormTimeSec >= ZAPPY_WORLD_STORM_START_SEC) {
        this.strikeCooldownSec -= safeDt;
        if (this.strikeCooldownSec <= 0) {
          this.strikeCooldownSec = ZAPPY_WORLD_STRIKE_INTERVAL_SEC;
          const h = hashStrikeSeed(this.strikeSequence++);
          let targetGx = Math.round(heroLx / CAPYTORIO_TILE_SIZE) + ((h % 19) - 9);
          let targetGz = Math.round(heroLz / CAPYTORIO_TILE_SIZE) + (((h >>> 8) % 19) - 9);

          if (this.cachedProtectors.length > 0 && (h & 3) !== 0) {
            const p = this.cachedProtectors[h % this.cachedProtectors.length];
            targetGx = p.gx;
            targetGz = p.gz;
          } else if (this.cachedOtherMachines.length > 0 && (h & 1) === 0) {
            const m = this.cachedOtherMachines[(h >>> 4) % this.cachedOtherMachines.length];
            targetGx = m.gx;
            targetGz = m.gz;
          }
          this.triggerLightningStrikeAt(engine, targetGx, targetGz, heroLx, heroLz);
        }
      } else {
        this.strikeCooldownSec = Math.min(this.strikeCooldownSec, ZAPPY_WORLD_STRIKE_INTERVAL_SEC);
      }
    }

    // 3. Step 4x4 Tesla turrets (active across any surface when enemies are present)
    if (!engine.peacefulSausageDogs) {
      this.stepTeslaTurrets(engine, safeDt);
    }
  }

  public drainRecentLightningStrikes(): CapytorioLightningStrikeEvent[] {
    if (this.recentLightningStrikes.length === 0) return [];
    const copy = this.recentLightningStrikes.slice();
    this.recentLightningStrikes.length = 0;
    return copy;
  }

  public drainRecentTeslaZaps(): CapytorioTeslaZapEvent[] {
    if (this.recentTeslaZaps.length === 0) return [];
    const copy = this.recentTeslaZaps.slice();
    this.recentTeslaZaps.length = 0;
    return copy;
  }

  public getTelemetry() {
    return {
      stormTimeSec: this.stormTimeSec,
      stormActive: this.isStormActive(),
      totalStrikesHarvested: this.totalStrikesHarvested,
      totalEnergyHarvestedMj: this.totalEnergyHarvestedMj,
      totalUnprotectedStuns: this.totalUnprotectedStuns,
      totalTeslaZaps: this.totalTeslaZaps,
    };
  }

  public serialize(): CapytorioZappyWorldSerializedData {
    return {
      stormTimeSec: Math.round(this.stormTimeSec * 100) / 100,
      ...(this.totalStrikesHarvested > 0
        ? { totalStrikesHarvested: this.totalStrikesHarvested }
        : {}),
      ...(this.totalEnergyHarvestedMj > 0
        ? { totalEnergyHarvestedMj: Math.round(this.totalEnergyHarvestedMj * 100) / 100 }
        : {}),
      ...(this.totalUnprotectedStuns > 0
        ? { totalUnprotectedStuns: this.totalUnprotectedStuns }
        : {}),
      ...(this.totalTeslaZaps > 0 ? { totalTeslaZaps: this.totalTeslaZaps } : {}),
    };
  }

  public hydrate(data: CapytorioZappyWorldSerializedData | null | undefined): void {
    this.reset();
    if (!data || typeof data !== 'object') return;
    if (typeof data.stormTimeSec === 'number' && Number.isFinite(data.stormTimeSec)) {
      this.setStormTimeSec(data.stormTimeSec);
    }
    if (typeof data.totalStrikesHarvested === 'number' && Number.isFinite(data.totalStrikesHarvested)) {
      this.totalStrikesHarvested = Math.max(0, Math.floor(data.totalStrikesHarvested));
    }
    if (typeof data.totalEnergyHarvestedMj === 'number' && Number.isFinite(data.totalEnergyHarvestedMj)) {
      this.totalEnergyHarvestedMj = Math.max(0, data.totalEnergyHarvestedMj);
    }
    if (typeof data.totalUnprotectedStuns === 'number' && Number.isFinite(data.totalUnprotectedStuns)) {
      this.totalUnprotectedStuns = Math.max(0, Math.floor(data.totalUnprotectedStuns));
    }
    if (typeof data.totalTeslaZaps === 'number' && Number.isFinite(data.totalTeslaZaps)) {
      this.totalTeslaZaps = Math.max(0, Math.floor(data.totalTeslaZaps));
    }
  }

  public reset(): void {
    this.stormTimeSec = 0;
    this.strikeCooldownSec = ZAPPY_WORLD_STRIKE_INTERVAL_SEC;
    this.strikeSequence = 1;
    this.heroStaticHopSec = 0;
    this.totalStrikesHarvested = 0;
    this.totalEnergyHarvestedMj = 0;
    this.totalUnprotectedStuns = 0;
    this.totalTeslaZaps = 0;
    this.stunMachineIds.length = 0;
    this.stunRemainingSecs.length = 0;
    this.stunIndexByMachineId.clear();
    this.teslaMachineIds.length = 0;
    this.teslaCooldownSecs.length = 0;
    this.teslaIndexByMachineId.clear();
    this.activeRecoveryEngine = null;
    this.recentLightningStrikes.length = 0;
    this.recentTeslaZaps.length = 0;
    this.lastScannedTopologyRev = -1;
    this.cachedProtectors.length = 0;
    this.cachedAccumulators.length = 0;
    this.cachedTeslaTurrets.length = 0;
    this.cachedOtherMachines.length = 0;
  }
}
