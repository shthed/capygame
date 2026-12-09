/**
 * Zero-Three.js Factorio Space Age Lava World gameplay simulation kernel.
 * Isolated inside the lazy `feature-capytorio-planet-lava_world` Rollup chunk.
 *
 * Manages:
 * - Lava Mega-Sausage-Dog-style outer Lava World territories outside the safe 95-tile landing zone
 * - 64-segment non-lethal Lava Mega-Sausage-Dogs (`lava_world-lava-sausage-dog`) that patrol
 *   territories, glide seamlessly across lava lakes, hoard Tungsten/Calcite, pop their entire
 *   stash onto nearest dry rock when shrunk to 3 segments, and permanently retire (claiming
 *   that territory for safe Big Mining Drill expansion)
 * - Ultra-long-range `Artillery turret` (`3x3`, 224-tile range) & stationary `Artillery wagon`
 *   (`2x6`) auto-targeting + manual Artillery Targeting Remote strikes
 * - Big Mining Drill `50%` resource depletion drain & `tungsten_ore` hardness rules
 */

import {
  CAPYTORIO_TILE_SIZE,
  getCapytorioTurretQualityRangeMultiplier,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../../sim/CapytorioFactoryEngine';
import type {
  CapytorioDamageType,
  CapytorioSausageDogState,
} from '../../dogs/CapytorioDogContracts';
import type {
  CapytorioArtilleryShotEvent,
  CapytorioLavaWorldKernelHandle,
  CapytorioLavaWorldSerializedData,
  CapytorioLavaWorldTerritoryRecord,
} from '../CapytorioPlanetContracts';

export const LAVA_WORLD_SAFE_LANDING_RADIUS_TILES = 95;
export const LAVA_WORLD_TERRITORY_CELL_TILES = 64;
export const LAVA_WORLD_TERRITORY_RADIUS_TILES = 36;
export const LAVA_WORLD_LAVA_DOG_PROTOTYPE_ID = 'lava_world-lava-sausage-dog';
export const LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS = 3;
export const LAVA_WORLD_LAVA_DOG_INITIAL_PATROL_SEGMENTS = 12;
export const LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS = 64;
export const LAVA_WORLD_LAVA_DOG_SEGMENT_HP = 180;
export const LAVA_WORLD_LAVA_DOG_MOVE_SPEED = 5.2;

export const ARTILLERY_RANGE_TILES = 224;
export const ARTILLERY_MANUAL_RANGE_TILES = 560;
export const ARTILLERY_COOLDOWN_SEC = 3.5;
export const ARTILLERY_PHYSICAL_DAMAGE = 500;
export const ARTILLERY_EXPLOSION_DAMAGE = 500;
export const ARTILLERY_SPLASH_RADIUS_TILES = 6;

export const LAVA_WORLD_LAVA_DOG_RESISTANCES: Readonly<Record<CapytorioDamageType, number>> =
  Object.freeze({
    physical: 30,
    laser: 50,
    fire: 95,
    electric: 20,
    explosion: 15,
  });

const SEGMENT_SPACING_M = 0.85;

function hashTerritoryCell(cx: number, cz: number): number {
  let h = (Math.imul(cx, 374761393) + Math.imul(cz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function computeTerritoryId(cx: number, cz: number): string {
  return `vulc_${cx}_${cz}`;
}

function applyLavaDogResistance(rawDamage: number, damageType: CapytorioDamageType): number {
  if (!Number.isFinite(rawDamage) || rawDamage <= 0) return 0;
  const pct = LAVA_WORLD_LAVA_DOG_RESISTANCES[damageType] ?? 0;
  return Math.max(0.5, rawDamage * (1 - pct / 100));
}

function findNearestDryRockTile(
  engine: CapytorioFactoryEngine,
  startGx: number,
  startGz: number,
  out: { gx: number; gz: number }
): void {
  const bx = Math.round(startGx);
  const bz = Math.round(startGz);
  if (!engine.isTileWater(bx, bz)) {
    out.gx = bx;
    out.gz = bz;
    return;
  }
  for (let r = 1; r <= 18; r++) {
    for (let dx = -r; dx <= r; dx++) {
      if (!engine.isTileWater(bx + dx, bz - r)) {
        out.gx = bx + dx;
        out.gz = bz - r;
        return;
      }
      if (!engine.isTileWater(bx + dx, bz + r)) {
        out.gx = bx + dx;
        out.gz = bz + r;
        return;
      }
    }
    for (let dz = -r + 1; dz < r; dz++) {
      if (!engine.isTileWater(bx - r, bz + dz)) {
        out.gx = bx - r;
        out.gz = bz + dz;
        return;
      }
      if (!engine.isTileWater(bx + r, bz + dz)) {
        out.gx = bx + r;
        out.gz = bz + dz;
        return;
      }
    }
  }
  out.gx = 0;
  out.gz = 0;
}

interface TerritoryRuntime {
  id: string;
  cx: number;
  cz: number;
  centerGx: number;
  centerGz: number;
  radiusTiles: number;
  claimed: boolean;
  dogId: number | null;
}

interface LavaDogRuntime {
  state: CapytorioSausageDogState;
  territoryId: string | null;
  homeGx: number;
  homeGz: number;
  patrolAngleRad: number;
  snackCooldownSec: number;
}

const _dryRockScratch = { gx: 0, gz: 0 };
const _wagonHitScratch = { trainId: 0, carId: 0, gx: 0, gz: 0 };
const _hitDogIdsScratch: number[] = [];
let _activeArtilleryEngine: CapytorioFactoryEngine | null = null;
const _artilleryRecoveryCtx = {
  spawnProtectedRecoveryItem: (itemId: CapytorioItemId, lx: number, lz: number): boolean =>
    _activeArtilleryEngine ? _activeArtilleryEngine.spawnProtectedRecoveryItem(itemId, lx, lz) : false,
};

function packTerritoryCellKey(cx: number, cz: number): number {
  return (cx + 32768) * 65536 + (cz + 32768);
}

export class CapytorioLavaWorldKernel implements CapytorioLavaWorldKernelHandle {
  public readonly planetId = 'lava_world' as const;

  private readonly claimedTerritories = new Set<string>();
  private readonly territoriesById = new Map<string, TerritoryRuntime>();
  private readonly territoriesByCellKey = new Map<number, TerritoryRuntime | null>();
  private readonly lavaDogs = new Map<number, LavaDogRuntime>();
  private readonly lavaDogStateList: CapytorioSausageDogState[] = [];
  private readonly turretCooldownByMachineId = new Map<number, number>();
  private readonly wagonCooldownByCarId = new Map<number, number>();
  private readonly recentArtilleryShots: CapytorioArtilleryShotEvent[] = [];
  private readonly isWagonCarReadyBound: (carId: number) => boolean;

  private nextDogId = 90001;
  private totalShellsFired = 0;
  private totalTerritoriesClaimed = 0;
  private lastScannedTopologyRev = -1;
  private lastHeroCellKey = Number.NaN;

  constructor() {
    this.isWagonCarReadyBound = (carId: number) =>
      (this.wagonCooldownByCarId.get(carId) ?? 0) <= 0.001;
  }

  public canDrillMineResource(
    variantItemId: string | undefined,
    resourceId: CapytorioItemId
  ): boolean {
    if (resourceId === 'tungsten_ore') {
      return variantItemId === 'big_mining_drill';
    }
    return true;
  }

  public getDrillResourceDrainMultiplier(variantItemId: string | undefined): number {
    return variantItemId === 'big_mining_drill' ? 0.5 : 1.0;
  }

  public isTerritoryClaimed(territoryId: string): boolean {
    return this.claimedTerritories.has(territoryId);
  }

  public getTerritoryAt(gx: number, gz: number): CapytorioLavaWorldTerritoryRecord | null {
    const distFromOrigin = Math.hypot(gx, gz);
    if (distFromOrigin < LAVA_WORLD_SAFE_LANDING_RADIUS_TILES) {
      return null;
    }
    const cx = Math.floor(gx / LAVA_WORLD_TERRITORY_CELL_TILES);
    const cz = Math.floor(gz / LAVA_WORLD_TERRITORY_CELL_TILES);
    const rt = this.ensureTerritoryCell(cx, cz);
    if (!rt) return null;
    return {
      id: rt.id,
      centerGx: rt.centerGx,
      centerGz: rt.centerGz,
      radiusTiles: rt.radiusTiles,
      claimed: rt.claimed,
      activeDogId: rt.dogId,
    };
  }

  /** Zero-allocation hot-path territory touch used inside `step()`. */
  private touchTerritoryAt(gx: number, gz: number): void {
    if (gx * gx + gz * gz < LAVA_WORLD_SAFE_LANDING_RADIUS_TILES * LAVA_WORLD_SAFE_LANDING_RADIUS_TILES) {
      return;
    }
    const cx = Math.floor(gx / LAVA_WORLD_TERRITORY_CELL_TILES);
    const cz = Math.floor(gz / LAVA_WORLD_TERRITORY_CELL_TILES);
    const key = packTerritoryCellKey(cx, cz);
    if (this.territoriesByCellKey.has(key)) return;
    this.ensureTerritoryCell(cx, cz);
  }

  public listDiscoveredTerritories(): CapytorioLavaWorldTerritoryRecord[] {
    const out: CapytorioLavaWorldTerritoryRecord[] = [];
    for (const rt of this.territoriesById.values()) {
      out.push({
        id: rt.id,
        centerGx: rt.centerGx,
        centerGz: rt.centerGz,
        radiusTiles: rt.radiusTiles,
        claimed: rt.claimed,
        activeDogId: rt.dogId,
      });
    }
    return out;
  }

  public listActiveLavaDogs(): readonly CapytorioSausageDogState[] {
    this.lavaDogStateList.length = 0;
    for (const d of this.lavaDogs.values()) {
      this.lavaDogStateList.push(d.state);
    }
    return this.lavaDogStateList;
  }

  private ensureTerritoryCell(cx: number, cz: number): TerritoryRuntime | null {
    const cellKey = packTerritoryCellKey(cx, cz);
    if (this.territoriesByCellKey.has(cellKey)) {
      const cached = this.territoriesByCellKey.get(cellKey) ?? null;
      if (cached) {
        cached.claimed = this.claimedTerritories.has(cached.id);
      }
      return cached;
    }
    const id = computeTerritoryId(cx, cz);
    const existing = this.territoriesById.get(id);
    if (existing) {
      existing.claimed = this.claimedTerritories.has(id);
      this.territoriesByCellKey.set(cellKey, existing);
      return existing;
    }
    const h = hashTerritoryCell(cx, cz);
    const jitterX = ((h & 0xff) / 255 - 0.5) * 20;
    const jitterZ = (((h >>> 8) & 0xff) / 255 - 0.5) * 20;
    const centerGx = Math.round(
      cx * LAVA_WORLD_TERRITORY_CELL_TILES + LAVA_WORLD_TERRITORY_CELL_TILES * 0.5 + jitterX
    );
    const centerGz = Math.round(
      cz * LAVA_WORLD_TERRITORY_CELL_TILES + LAVA_WORLD_TERRITORY_CELL_TILES * 0.5 + jitterZ
    );
    if (Math.hypot(centerGx, centerGz) < LAVA_WORLD_SAFE_LANDING_RADIUS_TILES) {
      this.territoriesByCellKey.set(cellKey, null);
      return null;
    }
    const claimed = this.claimedTerritories.has(id);
    const rt: TerritoryRuntime = {
      id,
      cx,
      cz,
      centerGx,
      centerGz,
      radiusTiles: LAVA_WORLD_TERRITORY_RADIUS_TILES,
      claimed,
      dogId: null,
    };
    this.territoriesById.set(id, rt);
    this.territoriesByCellKey.set(cellKey, rt);
    if (!claimed) {
      this.spawnTerritoryLavaDog(rt);
    }
    return rt;
  }

  private createLavaDogState(
    id: number,
    gx: number,
    gz: number,
    initialSegments: number
  ): CapytorioSausageDogState {
    const segs = Math.max(
      LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS,
      Math.min(LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS, initialSegments)
    );
    const lx = gx * CAPYTORIO_TILE_SIZE;
    const lz = gz * CAPYTORIO_TILE_SIZE;
    const spineCoords: number[] = [];
    for (let i = 0; i < segs; i++) {
      spineCoords.push(lx - i * SEGMENT_SPACING_M, lz);
    }
    const stolenItems: CapytorioItemId[] = [];
    const hoardCount = Math.max(0, segs - LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS);
    for (let i = 0; i < hoardCount; i++) {
      stolenItems.push(i % 2 === 0 ? 'tungsten_ore' : 'calcite');
    }
    return {
      id,
      kennelId: -1,
      prototypeId: LAVA_WORLD_LAVA_DOG_PROTOTYPE_ID,
      tier: 'behemoth',
      state: 'raiding',
      lx,
      ly: 0,
      lz,
      yaw: 0,
      gaitPhase: 0,
      naturalSegments: LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS,
      maxSegments: LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS,
      bodySegments: segs,
      segmentHp: LAVA_WORLD_LAVA_DOG_SEGMENT_HP,
      damageAccum: 0,
      stolenItems,
      spineCoords,
      retreatTimerSec: 0,
      walkDir: 1,
    };
  }

  private spawnTerritoryLavaDog(rt: TerritoryRuntime): LavaDogRuntime {
    const id = this.nextDogId++;
    const state = this.createLavaDogState(
      id,
      rt.centerGx,
      rt.centerGz,
      LAVA_WORLD_LAVA_DOG_INITIAL_PATROL_SEGMENTS
    );
    const dog: LavaDogRuntime = {
      state,
      territoryId: rt.id,
      homeGx: rt.centerGx,
      homeGz: rt.centerGz,
      patrolAngleRad: (hashTerritoryCell(rt.cx, rt.cz) % 628) / 100,
      snackCooldownSec: 0,
    };
    rt.dogId = id;
    this.lavaDogs.set(id, dog);
    return dog;
  }

  public spawnTestLavaMegaDog(
    _engine: CapytorioFactoryEngine,
    heroGx: number,
    heroGz: number
  ): CapytorioSausageDogState {
    const id = this.nextDogId++;
    const spawnGx = Math.round(heroGx + 16);
    const spawnGz = Math.round(heroGz + 6);
    const state = this.createLavaDogState(
      id,
      spawnGx,
      spawnGz,
      LAVA_WORLD_LAVA_DOG_INITIAL_PATROL_SEGMENTS
    );
    const dog: LavaDogRuntime = {
      state,
      territoryId: null,
      homeGx: spawnGx,
      homeGz: spawnGz,
      patrolAngleRad: 0,
      snackCooldownSec: 0,
    };
    this.lavaDogs.set(id, dog);
    return state;
  }

  public applyStatusToLavaDog(
    dogId: number,
    slowdownSec: number,
    stunSec: number,
    repelSec: number
  ): boolean {
    const dog = this.lavaDogs.get(dogId);
    if (!dog) return false;
    const st = dog.state;
    if (slowdownSec > 0) st.slowdownSec = Math.max(st.slowdownSec ?? 0, slowdownSec);
    if (stunSec > 0) st.stunSec = Math.max(st.stunSec ?? 0, stunSec);
    if (repelSec > 0) st.repelSec = Math.max(st.repelSec ?? 0, repelSec);
    return true;
  }

  public damageLavaDog(
    engine: CapytorioFactoryEngine,
    dogId: number,
    rawDamage: number,
    damageType: CapytorioDamageType
  ): { poppedCount: number; retiredAndClaimed: boolean } {
    const dog = this.lavaDogs.get(dogId);
    if (!dog) return { poppedCount: 0, retiredAndClaimed: false };
    const st = dog.state;
    const effective = applyLavaDogResistance(rawDamage, damageType);
    st.damageAccum += effective;
    if (damageType === 'electric') {
      st.electricSlowSec = Math.max(st.electricSlowSec ?? 0, 2.0);
    }

    let poppedCount = 0;
    const gx = Math.round(st.lx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(st.lz / CAPYTORIO_TILE_SIZE);
    findNearestDryRockTile(engine, gx, gz, _dryRockScratch);

    while (st.damageAccum >= st.segmentHp && st.bodySegments > st.naturalSegments) {
      st.damageAccum -= st.segmentHp;
      st.bodySegments -= 1;
      if (st.spineCoords && st.spineCoords.length > st.bodySegments * 2) {
        st.spineCoords.length = st.bodySegments * 2;
      }
      const poppedItem = st.stolenItems.pop() ?? (poppedCount % 2 === 0 ? 'tungsten_ore' : 'calcite');
      engine.spawnProtectedRecoveryItem(
        poppedItem,
        _dryRockScratch.gx * CAPYTORIO_TILE_SIZE + (poppedCount % 3 - 1) * 0.45,
        _dryRockScratch.gz * CAPYTORIO_TILE_SIZE + (Math.floor(poppedCount / 3) % 3 - 1) * 0.45
      );
      poppedCount += 1;
    }

    let retiredAndClaimed = false;
    if (st.bodySegments <= st.naturalSegments) {
      // Pop any remaining hoarded items onto dry rock before retiring permanently to magma den
      while (st.stolenItems.length > 0) {
        const extra = st.stolenItems.pop()!;
        engine.spawnProtectedRecoveryItem(
          extra,
          _dryRockScratch.gx * CAPYTORIO_TILE_SIZE,
          _dryRockScratch.gz * CAPYTORIO_TILE_SIZE
        );
        poppedCount += 1;
      }
      st.state = 'retreating';
      st.damageAccum = 0;
      if (dog.territoryId) {
        if (!this.claimedTerritories.has(dog.territoryId)) {
          this.claimedTerritories.add(dog.territoryId);
          this.totalTerritoriesClaimed += 1;
        }
        const terr = this.territoriesById.get(dog.territoryId);
        if (terr) {
          terr.claimed = true;
          terr.dogId = null;
        }
      }
      this.lavaDogs.delete(dogId);
      retiredAndClaimed = true;
    }

    return { poppedCount, retiredAndClaimed };
  }

  public fireArtilleryAtTile(
    engine: CapytorioFactoryEngine,
    targetGx: number,
    targetGz: number,
    options?: { freeBuild?: boolean; maxRangeTiles?: number }
  ): CapytorioArtilleryShotEvent | null {
    const freeBuild = options?.freeBuild ?? engine.freeBuildMode;
    const rangeTechMult = Math.max(0.1, engine.getArtilleryRangeMultiplier());
    const baseRange = (options?.maxRangeTiles ?? ARTILLERY_MANUAL_RANGE_TILES) * rangeTechMult;
    const dmgMult = engine.getWeaponDamageMultiplier('artillery_shell');
    const spdMult = Math.max(0.1, engine.getWeaponSpeedMultiplier('artillery_shell'));
    const effectiveCooldown = ARTILLERY_COOLDOWN_SEC / spdMult;
    const physDmg = ARTILLERY_PHYSICAL_DAMAGE * dmgMult;
    const expDmg = ARTILLERY_EXPLOSION_DAMAGE * dmgMult;

    // 1. Find an available ready Artillery turret or stationary Artillery wagon within range
    let shooterMachine: CapytorioMachine | null = null;
    let shooterFromGx = 0;
    let shooterFromGz = 0;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (const m of engine.machines.values()) {
      if (m.variantItemId !== 'artillery_turret') continue;
      const cd = this.turretCooldownByMachineId.get(m.id) ?? 0;
      if (cd > 0.001) continue;
      const shells = m.inputBuffer.artillery_shell ?? 0;
      if (!freeBuild && shells < 1) continue;
      const turretMaxRange = baseRange * getCapytorioTurretQualityRangeMultiplier(m.quality);
      const dx = targetGx - (m.gx + 1);
      const dz = targetGz - (m.gz + 1);
      const dSq = dx * dx + dz * dz;
      if (dSq <= turretMaxRange * turretMaxRange && dSq < bestDistSq) {
        bestDistSq = dSq;
        shooterMachine = m;
        shooterFromGx = m.gx + 1;
        shooterFromGz = m.gz + 1;
      }
    }

    let usedWagonCarId: number | null = null;
    if (!shooterMachine) {
      const railNet = engine.getRailNetwork();
      const wagonHit = railNet?.findReadyArtilleryWagonInRange?.(
        targetGx,
        targetGz,
        baseRange,
        freeBuild,
        this.isWagonCarReadyBound,
        _wagonHitScratch
      );
      if (wagonHit) {
        usedWagonCarId = wagonHit.carId;
        shooterFromGx = wagonHit.gx;
        shooterFromGz = wagonHit.gz;
        if (!freeBuild) {
          railNet?.consumeArtilleryWagonShell?.(wagonHit.trainId, wagonHit.carId);
        }
        this.wagonCooldownByCarId.set(wagonHit.carId, effectiveCooldown);
      }
    } else {
      if (!freeBuild) {
        const cur = shooterMachine.inputBuffer.artillery_shell ?? 0;
        if (cur <= 1) {
          delete shooterMachine.inputBuffer.artillery_shell;
        } else {
          shooterMachine.inputBuffer.artillery_shell = cur - 1;
        }
      }
      shooterMachine.turretAimYaw = Math.atan2(-(targetGx - shooterFromGx), -(targetGz - shooterFromGz));
      this.turretCooldownByMachineId.set(shooterMachine.id, effectiveCooldown);
    }

    if (!shooterMachine && usedWagonCarId === null) {
      return null;
    }

    this.totalShellsFired += 1;

    // 2. Apply non-lethal artillery impact across splash radius to Lava Mega-Sausage-Dogs, Swamp Dogs & Meadow Dogs
    const targetLx = targetGx * CAPYTORIO_TILE_SIZE;
    const targetLz = targetGz * CAPYTORIO_TILE_SIZE;
    const splashM = ARTILLERY_SPLASH_RADIUS_TILES * CAPYTORIO_TILE_SIZE;
    const splashSq = splashM * splashM;

    let dogsAffected = 0;
    let territoriesClaimed = 0;
    let totalDamage = 0;

    // Collect IDs into reusable scratch array so retiring dogs can safely delete from map
    _hitDogIdsScratch.length = 0;
    for (const [dogId, dog] of this.lavaDogs) {
      const dx = dog.state.lx - targetLx;
      const dz = dog.state.lz - targetLz;
      if (dx * dx + dz * dz <= splashSq) {
        _hitDogIdsScratch.push(dogId);
      }
    }
    for (let i = 0; i < _hitDogIdsScratch.length; i++) {
      const hitId = _hitDogIdsScratch[i];
      const res1 = this.damageLavaDog(engine, hitId, physDmg, 'physical');
      const res2 = res1.retiredAndClaimed
        ? { poppedCount: 0, retiredAndClaimed: false }
        : this.damageLavaDog(engine, hitId, expDmg, 'explosion');
      dogsAffected += 1;
      totalDamage += physDmg + expDmg;
      if (res1.retiredAndClaimed || res2.retiredAndClaimed) {
        territoriesClaimed += 1;
      }
    }
    _hitDogIdsScratch.length = 0;

    // Splash Swamp World Swamp Dogs if attached
    const swampKernel = engine.getSwampWorldKernel();
    if (swampKernel) {
      const swampDogs = swampKernel.listActiveSwampDogs();
      for (let i = 0; i < swampDogs.length; i++) {
        const d = swampDogs[i];
        if (d.state === 'retreating') continue;
        const dx = d.lx - targetLx;
        const dz = d.lz - targetLz;
        if (dx * dx + dz * dz <= splashSq) {
          _hitDogIdsScratch.push(d.id);
        }
      }
      for (let i = 0; i < _hitDogIdsScratch.length; i++) {
        swampKernel.damageSwampDog(engine, _hitDogIdsScratch[i], physDmg + expDmg, 'explosion');
        dogsAffected += 1;
        totalDamage += physDmg + expDmg;
      }
      _hitDogIdsScratch.length = 0;
    }

    // Also calm nearby Capys World/surface Meadow Sausage Dogs via the shared dog system
    let kennelsCalmed = 0;
    const dogSys = engine.getSausageDogSystem();
    if (dogSys) {
      const dogList = dogSys.getActiveDogs();
      _activeArtilleryEngine = engine;
      try {
        for (let i = 0; i < dogList.length; i++) {
          const d = dogList[i];
          if (d.state === 'sleeping' || d.state === 'underground') continue;
          const dx = d.lx - targetLx;
          const dz = d.lz - targetLz;
          if (dx * dx + dz * dz <= splashSq) {
            dogSys.applyTurretDamage(d.id, physDmg, 'physical', _artilleryRecoveryCtx);
            dogSys.applyTurretDamage(d.id, expDmg, 'explosion', _artilleryRecoveryCtx);
            dogsAffected += 1;
            totalDamage += physDmg + expDmg;
          }
        }
      } finally {
        _activeArtilleryEngine = null;
      }
      const kennels = dogSys.getKennels();
      for (let i = 0; i < kennels.length; i++) {
        const k = kennels[i];
        const dx = k.gx - targetGx;
        const dz = k.gz - targetGz;
        if (dx * dx + dz * dz <= ARTILLERY_SPLASH_RADIUS_TILES * ARTILLERY_SPLASH_RADIUS_TILES) {
          k.cooldownSec = Math.max(k.cooldownSec, 180);
          k.sleeping = true;
          kennelsCalmed += 1;
        }
      }
    }

    const evt: CapytorioArtilleryShotEvent = {
      shooterMachineId: shooterMachine ? shooterMachine.id : null,
      fromGx: shooterFromGx,
      fromGz: shooterFromGz,
      targetGx,
      targetGz,
      damageDealt: totalDamage,
      dogsAffected,
      kennelsCalmed,
      territoriesClaimed,
    };
    this.recentArtilleryShots.push(evt);
    if (this.recentArtilleryShots.length > 32) {
      this.recentArtilleryShots.shift();
    }
    return evt;
  }

  private hasAnyReadyArtillery(engine: CapytorioFactoryEngine, freeBuild: boolean): boolean {
    for (const m of engine.machines.values()) {
      if (m.variantItemId !== 'artillery_turret') continue;
      if ((this.turretCooldownByMachineId.get(m.id) ?? 0) > 0.001) continue;
      if (!freeBuild && (m.inputBuffer.artillery_shell ?? 0) < 1) continue;
      return true;
    }
    const railNet = engine.getRailNetwork();
    if (railNet?.hasAnyStationaryArtilleryWagon?.(freeBuild, this.isWagonCarReadyBound)) {
      return true;
    }
    return false;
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

    // 1. Tick artillery turret & wagon cooldowns
    for (const [id, cd] of this.turretCooldownByMachineId) {
      const next = cd - safeDt;
      if (next <= 0) {
        this.turretCooldownByMachineId.delete(id);
      } else {
        this.turretCooldownByMachineId.set(id, next);
      }
    }
    for (const [id, cd] of this.wagonCooldownByCarId) {
      const next = cd - safeDt;
      if (next <= 0) {
        this.wagonCooldownByCarId.delete(id);
      } else {
        this.wagonCooldownByCarId.set(id, next);
      }
    }

    const isVulcanus = engine.surfaceId === 'lava_world';
    const peaceful = engine.peacefulSausageDogs;

    // 2. Discover territories near hero and outer Lava World machines (zero allocations on steady state)
    if (isVulcanus) {
      const heroGx = Math.round(heroLx / CAPYTORIO_TILE_SIZE);
      const heroGz = Math.round(heroLz / CAPYTORIO_TILE_SIZE);
      const heroCellKey = packTerritoryCellKey(
        Math.floor(heroGx / LAVA_WORLD_TERRITORY_CELL_TILES),
        Math.floor(heroGz / LAVA_WORLD_TERRITORY_CELL_TILES)
      );
      if (heroCellKey !== this.lastHeroCellKey) {
        this.lastHeroCellKey = heroCellKey;
        this.touchTerritoryAt(heroGx, heroGz);
      }
      if (engine.topologyRevision !== this.lastScannedTopologyRev) {
        this.lastScannedTopologyRev = engine.topologyRevision;
        for (const m of engine.machines.values()) {
          if (
            m.gx * m.gx + m.gz * m.gz >=
            LAVA_WORLD_SAFE_LANDING_RADIUS_TILES * LAVA_WORLD_SAFE_LANDING_RADIUS_TILES
          ) {
            this.touchTerritoryAt(m.gx, m.gz);
          }
        }
      }

      // 3. Step active 64-segment Lava Mega-Sausage-Dogs (gliding across lava, hoarding ores)
      for (const dog of this.lavaDogs.values()) {
        const st = dog.state;
        dog.snackCooldownSec = Math.max(0, dog.snackCooldownSec - safeDt);

        let targetLx =
          (dog.homeGx + Math.cos(dog.patrolAngleRad) * 18) * CAPYTORIO_TILE_SIZE;
        let targetLz =
          (dog.homeGz + Math.sin(dog.patrolAngleRad) * 18) * CAPYTORIO_TILE_SIZE;

        if (!peaceful) {
          // Investigate player buildings inside this territory radius
          const terrRadiusM = LAVA_WORLD_TERRITORY_RADIUS_TILES * CAPYTORIO_TILE_SIZE;
          const homeLx = dog.homeGx * CAPYTORIO_TILE_SIZE;
          const homeLz = dog.homeGz * CAPYTORIO_TILE_SIZE;
          let nearestIntruderDistSq = terrRadiusM * terrRadiusM;
          let foundIntruder: CapytorioMachine | null = null;
          for (const m of engine.machines.values()) {
            const mx = m.gx * CAPYTORIO_TILE_SIZE;
            const mz = m.gz * CAPYTORIO_TILE_SIZE;
            const dHomeSq = (mx - homeLx) * (mx - homeLx) + (mz - homeLz) * (mz - homeLz);
            if (dHomeSq > terrRadiusM * terrRadiusM) continue;
            const dDogSq = (mx - st.lx) * (mx - st.lx) + (mz - st.lz) * (mz - st.lz);
            if (dDogSq < nearestIntruderDistSq) {
              nearestIntruderDistSq = dDogSq;
              foundIntruder = m;
            }
          }
          if (foundIntruder) {
            targetLx = foundIntruder.gx * CAPYTORIO_TILE_SIZE;
            targetLz = foundIntruder.gz * CAPYTORIO_TILE_SIZE;
            // Playfully snack on belt items to grow up to 64 segments (100% non-lethal!)
            if (
              nearestIntruderDistSq < CAPYTORIO_TILE_SIZE * CAPYTORIO_TILE_SIZE * 2.25 &&
              dog.snackCooldownSec <= 0 &&
              st.bodySegments < LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS
            ) {
              if (foundIntruder.type === 'belt' && foundIntruder.beltItems.length > 0) {
                const stolen = foundIntruder.beltItems.pop()!;
                st.stolenItems.push(stolen.item);
                st.bodySegments = Math.min(LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS, st.bodySegments + 1);
                if (st.spineCoords) {
                  const lastX = st.spineCoords[st.spineCoords.length - 2] ?? st.lx;
                  const lastZ = st.spineCoords[st.spineCoords.length - 1] ?? st.lz;
                  st.spineCoords.push(lastX, lastZ);
                }
                dog.snackCooldownSec = 1.25;
              }
            }
          }
        }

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
        const statusSpeedMult =
          (st.stunSec ?? 0) > 0
            ? 0.0
            : (st.slowdownSec ?? 0) > 0
              ? 0.25
              : (st.electricSlowSec ?? 0) > 0
                ? 0.5
                : 1.0;
        dog.patrolAngleRad = (dog.patrolAngleRad + safeDt * 0.22 * statusSpeedMult) % (Math.PI * 2);
        let dx = targetLx - st.lx;
        let dz = targetLz - st.lz;
        if ((st.repelSec ?? 0) > 0) {
          // Citrus repellent gently steers the Lava Dog away from the hero/factory
          dx = st.lx - heroGx * CAPYTORIO_TILE_SIZE;
          dz = st.lz - heroGz * CAPYTORIO_TILE_SIZE;
        }
        const dist = Math.hypot(dx, dz);
        if (dist > 0.2 && statusSpeedMult > 0) {
          const stepM = Math.min(dist, LAVA_WORLD_LAVA_DOG_MOVE_SPEED * statusSpeedMult * safeDt);
          st.lx += (dx / dist) * stepM;
          st.lz += (dz / dist) * stepM;
          st.yaw = Math.atan2(dx, dz);
          st.gaitPhase = (st.gaitPhase + stepM * 1.4) % (Math.PI * 2);
        }

        // Update articulated PBD spine trail (up to 64 segments, zero allocations)
        if (st.spineCoords && st.spineCoords.length >= 2) {
          st.spineCoords[0] = st.lx;
          st.spineCoords[1] = st.lz;
          const count = Math.min(st.bodySegments, Math.floor(st.spineCoords.length / 2));
          for (let i = 1; i < count; i++) {
            const px = st.spineCoords[(i - 1) * 2];
            const pz = st.spineCoords[(i - 1) * 2 + 1];
            const cx = st.spineCoords[i * 2];
            const cz = st.spineCoords[i * 2 + 1];
            const sdx = cx - px;
            const sdz = cz - pz;
            const sdist = Math.hypot(sdx, sdz);
            if (sdist > SEGMENT_SPACING_M && sdist > 1e-4) {
              st.spineCoords[i * 2] = px + (sdx / sdist) * SEGMENT_SPACING_M;
              st.spineCoords[i * 2 + 1] = pz + (sdz / sdist) * SEGMENT_SPACING_M;
            }
          }
        }
      }
    }

    // 4. Auto-target Artillery turrets & stationary Artillery wagons at any in-range Lava Mega-Sausage-Dog
    if (this.lavaDogs.size > 0 && !peaceful && this.hasAnyReadyArtillery(engine, engine.freeBuildMode)) {
      for (const dog of this.lavaDogs.values()) {
        const tGx = Math.round(dog.state.lx / CAPYTORIO_TILE_SIZE);
        const tGz = Math.round(dog.state.lz / CAPYTORIO_TILE_SIZE);
        if (this.fireArtilleryAtTile(engine, tGx, tGz, { maxRangeTiles: ARTILLERY_RANGE_TILES })) {
          break;
        }
      }
    }
  }

  public drainRecentArtilleryShots(): CapytorioArtilleryShotEvent[] {
    if (this.recentArtilleryShots.length === 0) return [];
    const copy = this.recentArtilleryShots.slice();
    this.recentArtilleryShots.length = 0;
    return copy;
  }

  public serialize(): CapytorioLavaWorldSerializedData {
    const claimedTerritoryIds = Array.from(this.claimedTerritories);
    const activeTerritoryDogs: CapytorioSausageDogState[] = [];
    for (const dog of this.lavaDogs.values()) {
      activeTerritoryDogs.push({
        ...dog.state,
        stolenItems: dog.state.stolenItems.slice(),
        spineCoords: dog.state.spineCoords ? dog.state.spineCoords.slice() : undefined,
      });
    }
    return {
      claimedTerritoryIds,
      ...(activeTerritoryDogs.length > 0 ? { activeTerritoryDogs } : {}),
      ...(this.totalShellsFired > 0 ? { totalShellsFired: this.totalShellsFired } : {}),
      ...(this.totalTerritoriesClaimed > 0
        ? { totalTerritoriesClaimed: this.totalTerritoriesClaimed }
        : {}),
    };
  }

  public hydrate(data: CapytorioLavaWorldSerializedData | null | undefined): void {
    this.reset();
    if (!data) return;
    if (Array.isArray(data.claimedTerritoryIds)) {
      for (let i = 0; i < data.claimedTerritoryIds.length; i++) {
        const id = data.claimedTerritoryIds[i];
        if (typeof id === 'string' && id.length > 0) {
          this.claimedTerritories.add(id);
        }
      }
    }
    if (Array.isArray(data.activeTerritoryDogs)) {
      for (let i = 0; i < data.activeTerritoryDogs.length; i++) {
        const raw = data.activeTerritoryDogs[i];
        if (!raw || typeof raw.id !== 'number') continue;
        const gx = Math.round((raw.lx ?? 0) / CAPYTORIO_TILE_SIZE);
        const gz = Math.round((raw.lz ?? 0) / CAPYTORIO_TILE_SIZE);
        const segs = Math.max(
          LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS,
          Math.min(LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS, Math.round(raw.bodySegments ?? 12))
        );
        const state: CapytorioSausageDogState = {
          ...raw,
          prototypeId: LAVA_WORLD_LAVA_DOG_PROTOTYPE_ID,
          naturalSegments: LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS,
          maxSegments: LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS,
          bodySegments: segs,
          segmentHp: LAVA_WORLD_LAVA_DOG_SEGMENT_HP,
          stolenItems: Array.isArray(raw.stolenItems) ? raw.stolenItems.slice() : [],
          spineCoords: Array.isArray(raw.spineCoords) ? raw.spineCoords.slice() : undefined,
        };
        const cx = Math.floor(gx / LAVA_WORLD_TERRITORY_CELL_TILES);
        const cz = Math.floor(gz / LAVA_WORLD_TERRITORY_CELL_TILES);
        const maybeTid =
          Math.hypot(gx, gz) >= LAVA_WORLD_SAFE_LANDING_RADIUS_TILES
            ? computeTerritoryId(cx, cz)
            : null;
        if (maybeTid && this.claimedTerritories.has(maybeTid)) continue;
        this.lavaDogs.set(state.id, {
          state,
          territoryId: maybeTid,
          homeGx: gx,
          homeGz: gz,
          patrolAngleRad: 0,
          snackCooldownSec: 0,
        });
        if (state.id >= this.nextDogId) {
          this.nextDogId = state.id + 1;
        }
      }
    }
    this.totalShellsFired =
      typeof data.totalShellsFired === 'number' && Number.isFinite(data.totalShellsFired)
        ? Math.max(0, Math.floor(data.totalShellsFired))
        : 0;
    this.totalTerritoriesClaimed =
      typeof data.totalTerritoriesClaimed === 'number' &&
      Number.isFinite(data.totalTerritoriesClaimed)
        ? Math.max(this.claimedTerritories.size, Math.floor(data.totalTerritoriesClaimed))
        : this.claimedTerritories.size;
  }

  public reset(): void {
    this.claimedTerritories.clear();
    this.territoriesById.clear();
    this.territoriesByCellKey.clear();
    this.lavaDogs.clear();
    this.lavaDogStateList.length = 0;
    this.turretCooldownByMachineId.clear();
    this.wagonCooldownByCarId.clear();
    this.recentArtilleryShots.length = 0;
    this.nextDogId = 90001;
    this.totalShellsFired = 0;
    this.totalTerritoriesClaimed = 0;
    this.lastScannedTopologyRev = -1;
    this.lastHeroCellKey = Number.NaN;
  }
}
