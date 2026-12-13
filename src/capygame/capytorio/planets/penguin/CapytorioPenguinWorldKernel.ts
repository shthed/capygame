/**
 * Lazy Space Age Penguin World & Booped Planet Endgame runtime kernel.
 * Isolated inside the `feature-capytorio-planet-penguin_world` Rollup chunk (zero Three.js imports).
 *
 * Implements:
 * - Authentic 2-step Ammonia Ocean layering: `Ice platform` (walkable ice supporting Heat pipes,
 *   Offshore pumps, Electric poles, and Rail supports) + `Concrete`/`Refined concrete` on top for
 *   factory buildings, OR 1-step `Foundation` directly over Ammonia/Lava/Heavy oil oceans.
 * - Authentic `< 30 C` Penguin World entity freezing & orthogonal 1-tile `>= 30 C` Heat pipe / Heating tower /
 *   Nuclear reactor thermal thaw grid drawing pinned `entities.lua` `heating_energy` kW.
 * - Direct-coupled `6x6` `Fusion reactor` (`10 MW` startup draw, `40 GJ` `Fusion power cell` proportional
 *   burn, `+100%` neighbor bonus) -> `3x5` `Fusion generator` (`50 MW` electricity + `Fluoroketone (hot)` exhaust).
 * - `3x5` `Railgun turret` (`40`-tile range, `5 MW`, piercing `1000`-damage shots against Lava Mega-Sausage-Dogs,
 *   Swamp World Swamp Dogs, and Capys World Sausage Dogs).
 * - Space Age Victory & Booped Planet Promethium endgame telemetry + `v7` persistence.
 */

import {
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_TILE_SIZE,
  dirToTurretAimYaw,
  getCapytorioFluidHeatCapacityKj,
  getCapytorioFootprint,
  getCapytorioQualityStatMultiplierFast,
  getCapytorioTurretQualityRangeMultiplier,
  getCapytorioTurretRotationSpeedRadPerSec,
  isPointOnRailgunPiercingRay,
  isTargetInDirectionalCone,
  stepTurretYawTowardTarget,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../../sim/CapytorioFactoryEngine';
import type {
  CapytorioPenguinWorldKernelHandle,
  CapytorioPenguinWorldSerializedData,
  CapytorioRailgunShotEvent,
  CapytorioTileOverlayKind,
} from '../CapytorioPlanetContracts';

export const PENGUIN_WORLD_AMBIENT_TEMP_C = -50;
export const PENGUIN_WORLD_THAW_MIN_TEMP_C = 30;
export const FUSION_REACTOR_BASE_PLASMA_MW = 75;
export const FUSION_GENERATOR_MAX_MW = 50;
export const FUSION_CELL_ENERGY_MJ = 40_000; // 40 GJ per Fusion power cell
export const RAILGUN_TURRET_RANGE_TILES = 32;
export const RAILGUN_TURRET_CONE_ARC_DEG = 40;
export const RAILGUN_TURRET_COOLDOWN_SEC = 2.0;
export const RAILGUN_TURRET_PIERCING_DAMAGE = 1000;
const _railgunYawScratch = { nextYaw: 0, aligned: false };
const _railgunPierceIdsScratch: number[] = [];

/** Entities permitted directly on bare `ice_platform` without Concrete/Refined concrete on top. */
const ICE_PLATFORM_ALLOWED_VARIANTS = new Set<string>([
  'heat_pipe',
  'offshore_pump',
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'rail',
  'rail_support',
  'rail_signal',
  'rail_chain_signal',
]);

function packOverlayKey(gx: number, gz: number): number {
  return (gx + 131072) * 262144 + (gz + 131072);
}

/** Parses pinned Factorio `heating_energy` strings like `"100kW"`, `"50kW"`, `"0kW"` into numeric kW. */
export function parseEntityHeatingEnergyKw(variantItemId: string | undefined): number {
  if (!variantItemId) return 0;
  const spec = CAPYTORIO_ENTITY_CATALOG[variantItemId];
  const raw = spec?.heatingEnergy;
  if (!raw || typeof raw !== 'string') return 0;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '0' || trimmed === '0w' || trimmed === '0kw' || trimmed === '0mw') return 0;
  const num = Number.parseFloat(trimmed);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (trimmed.endsWith('mw')) return num * 1000;
  if (trimmed.endsWith('kw')) return num;
  if (trimmed.endsWith('w')) return num / 1000;
  return num;
}

export class CapytorioPenguinWorldKernel implements CapytorioPenguinWorldKernelHandle {
  public readonly planetId = 'penguin_world' as const;

  // Packed surface overlays (`ice_platform`, `concrete`, `refined_concrete`, `foundation`)
  private readonly tileOverlays = new Map<number, CapytorioTileOverlayKind>();

  // Topology-cached machine lists (zero allocations in steady state)
  private lastScannedTopologyRev = -1;
  private readonly cachedFreezable: CapytorioMachine[] = [];
  private readonly cachedFreezableKw: number[] = [];
  private readonly cachedFreezableW: number[] = [];
  private readonly cachedFreezableH: number[] = [];
  private readonly cachedFusionReactors: CapytorioMachine[] = [];
  private readonly cachedFusionGenerators: CapytorioMachine[] = [];
  private readonly cachedRailgunTurrets: CapytorioMachine[] = [];

  // Zero-alloc parallel arrays for Railgun turret cooldowns & Fusion reactor fuel/active tracking
  private readonly railgunMachineIds: number[] = [];
  private readonly railgunCooldowns: number[] = [];
  private readonly railgunIdxByMachineId = new Map<number, number>();
  private readonly reactorActiveFlags: Uint8Array = new Uint8Array(64);
  private readonly reactorPlasmaBudgetMw: Float32Array = new Float32Array(64);

  // Hoisted zero-alloc dog recovery callback context
  private activeRecoveryEngine: CapytorioFactoryEngine | null = null;
  private readonly hoistedDogRecoveryCtx = {
    spawnProtectedRecoveryItem: (itemId: CapytorioItemId, lx: number, lz: number): boolean =>
      this.activeRecoveryEngine
        ? this.activeRecoveryEngine.spawnProtectedRecoveryItem(itemId, lx, lz)
        : false,
  };

  // Telemetry & Space Age Victory state
  private frozenMachineCount = 0;
  private activeFusionReactors = 0;
  private lastFusionOutputMw = 0;
  private totalFusionPowerMwh = 0;
  private totalRailgunShots = 0;
  private solarSystemEdgeReached = false;
  private boopedPlanetDistanceKm = 0;
  private totalPromethiumChunksHarvested = 0;
  private readonly recentRailgunShots: CapytorioRailgunShotEvent[] = [];

  private syncTopologyCaches(engine: CapytorioFactoryEngine): void {
    if (engine.topologyRevision === this.lastScannedTopologyRev) return;
    this.lastScannedTopologyRev = engine.topologyRevision;
    this.cachedFreezable.length = 0;
    this.cachedFreezableKw.length = 0;
    this.cachedFreezableW.length = 0;
    this.cachedFreezableH.length = 0;
    this.cachedFusionReactors.length = 0;
    this.cachedFusionGenerators.length = 0;
    this.cachedRailgunTurrets.length = 0;

    for (const m of engine.machines.values()) {
      const v = m.variantItemId;
      const kw = parseEntityHeatingEnergyKw(v);
      if (kw > 0) {
        const fp = getCapytorioFootprint(m.type, v, m.dir);
        this.cachedFreezable.push(m);
        this.cachedFreezableKw.push(kw);
        this.cachedFreezableW.push(fp.width);
        this.cachedFreezableH.push(fp.height);
      }
      if (v === 'fusion_reactor') {
        this.cachedFusionReactors.push(m);
      } else if (v === 'fusion_generator') {
        this.cachedFusionGenerators.push(m);
      } else if (v === 'railgun_turret') {
        this.cachedRailgunTurrets.push(m);
      }
    }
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
        kind === 'ice_platform' ||
        kind === 'concrete' ||
        kind === 'hazard_concrete' ||
        kind === 'refined_concrete' ||
        kind === 'refined_hazard_concrete' ||
        kind === 'foundation'
      ) {
        this.setTileOverlay(entry[0], entry[1], kind);
      }
    }
  }

  public placeOverlayTile(
    engine: CapytorioFactoryEngine,
    kind:
      | 'ice_platform'
      | 'concrete'
      | 'hazard_concrete'
      | 'refined_concrete'
      | 'refined_hazard_concrete'
      | 'foundation',
    gx: number,
    gz: number,
    options?: { freeBuild?: boolean }
  ): { ok: boolean; reason?: string } {
    const ix = Math.round(gx);
    const iz = Math.round(gz);
    const existing = this.getTileOverlay(ix, iz) ?? engine.surfaceTileOverlays.get(ix, iz);
    const isWater = engine.isTileWater(ix, iz);
    const isConcreteKind =
      kind === 'concrete' ||
      kind === 'hazard_concrete' ||
      kind === 'refined_concrete' ||
      kind === 'refined_hazard_concrete';

    if (kind === 'ice_platform') {
      if (!isWater) {
        return { ok: false, reason: 'Ice platform must be placed over Penguin World Ammonia ocean or water' };
      }
      if (
        existing === 'ice_platform' ||
        existing === 'concrete' ||
        existing === 'hazard_concrete' ||
        existing === 'refined_concrete' ||
        existing === 'refined_hazard_concrete' ||
        existing === 'foundation'
      ) {
        return { ok: false, reason: 'Tile already paved' };
      }
    } else if (isConcreteKind) {
      if (isWater && existing !== 'ice_platform') {
        return {
          ok: false,
          reason: 'Place Ice platform over Ammonia ocean first before laying Concrete (or use Foundation)',
        };
      }
      if (existing === kind || existing === 'foundation') {
        return { ok: false, reason: 'Tile already paved' };
      }
    } else if (kind === 'foundation') {
      if (existing === 'foundation') {
        return { ok: false, reason: 'Foundation already placed on this tile' };
      }
    }

    const freeBuild = options?.freeBuild ?? engine.freeBuildMode;
    if (!freeBuild) {
      const pockets = engine.getPocketItemsRef();
      const count = pockets[kind] ?? 0;
      if (count < 1) {
        return { ok: false, reason: `Need 1 ${kind.replace(/_/g, ' ')} in pockets` };
      }
      if (count <= 1) delete pockets[kind];
      else pockets[kind] = count - 1;
    }

    this.setTileOverlay(ix, iz, kind);
    engine.surfaceTileOverlays.set(ix, iz, kind);
    engine.topologyRevision++;
    return { ok: true };
  }

  public canPlaceOnOceanOverlay(
    surfaceId: string,
    variantItemId: string,
    gx: number,
    gz: number,
    width: number,
    height: number,
    isWaterFn: (tx: number, tz: number) => boolean
  ): { ok: boolean; reason?: string } {
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        const tx = gx + dx;
        const tz = gz + dz;
        if (!isWaterFn(tx, tz)) continue;
        if (variantItemId === 'rail_support') continue;

        const ov = this.getTileOverlay(tx, tz);
        if (
          ov === 'foundation' ||
          ov === 'concrete' ||
          ov === 'hazard_concrete' ||
          ov === 'refined_concrete' ||
          ov === 'refined_hazard_concrete'
        ) {
          continue;
        }
        if (ov === 'ice_platform') {
          if (ICE_PLATFORM_ALLOWED_VARIANTS.has(variantItemId)) {
            continue;
          }
          return {
            ok: false,
            reason:
              'Bare Ice platform only supports Heat pipes, Offshore pumps, Electric poles, and Rail supports — lay Concrete or Refined concrete on top (or use Foundation)',
          };
        }
        return {
          ok: false,
          reason:
            surfaceId === 'penguin_world'
              ? 'Cannot build directly on Ammonia ocean — lay Ice platform + Concrete or Foundation first'
              : 'Cannot build on liquid ocean — place Foundation or build on solid ground',
        };
      }
    }
    return { ok: true };
  }

  public isMachineFrozen(machineId: number): boolean {
    for (let i = 0; i < this.cachedFreezable.length; i++) {
      if (this.cachedFreezable[i].id === machineId) {
        return Boolean(this.cachedFreezable[i].frozen);
      }
    }
    return false;
  }

  private isFootprintOrthogonallyThawed(
    engine: CapytorioFactoryEngine,
    gx: number,
    gz: number,
    w: number,
    h: number,
    drawKw: number,
    dt: number
  ): boolean {
    const heat = engine.heatNetwork;
    // Top & bottom orthogonal edges (1 tile outward)
    for (let dx = 0; dx < w; dx++) {
      if (heat.drainHeatKwAtTile(gx + dx, gz - 1, drawKw, dt, PENGUIN_WORLD_THAW_MIN_TEMP_C)) {
        return true;
      }
      if (heat.drainHeatKwAtTile(gx + dx, gz + h, drawKw, dt, PENGUIN_WORLD_THAW_MIN_TEMP_C)) {
        return true;
      }
    }
    // Left & right orthogonal edges (1 tile outward)
    for (let dz = 0; dz < h; dz++) {
      if (heat.drainHeatKwAtTile(gx - 1, gz + dz, drawKw, dt, PENGUIN_WORLD_THAW_MIN_TEMP_C)) {
        return true;
      }
      if (heat.drainHeatKwAtTile(gx + w, gz + dz, drawKw, dt, PENGUIN_WORLD_THAW_MIN_TEMP_C)) {
        return true;
      }
    }
    return false;
  }

  private stepAquiloFreezing(engine: CapytorioFactoryEngine, dt: number): void {
    const isAquilo = engine.surfaceId === 'penguin_world';
    if (!isAquilo) {
      if (this.frozenMachineCount > 0) {
        for (let i = 0; i < this.cachedFreezable.length; i++) {
          this.cachedFreezable[i].frozen = false;
        }
        this.frozenMachineCount = 0;
      }
      return;
    }

    engine.heatNetwork.setAmbientTempC(PENGUIN_WORLD_AMBIENT_TEMP_C);
    let frozenCount = 0;
    for (let i = 0; i < this.cachedFreezable.length; i++) {
      const m = this.cachedFreezable[i];
      const thawed = this.isFootprintOrthogonallyThawed(
        engine,
        m.gx,
        m.gz,
        this.cachedFreezableW[i],
        this.cachedFreezableH[i],
        this.cachedFreezableKw[i],
        dt
      );
      m.frozen = !thawed;
      if (!thawed) frozenCount++;
    }
    this.frozenMachineCount = frozenCount;
  }

  private areMachinesTouchingOrFluidCoupled(
    a: CapytorioMachine,
    aW: number,
    aH: number,
    b: CapytorioMachine,
    bW: number,
    bH: number
  ): boolean {
    const overlapX = a.gx < b.gx + bW && a.gx + aW > b.gx;
    const overlapZ = a.gz < b.gz + bH && a.gz + aH > b.gz;
    if (overlapX && (a.gz + aH === b.gz || b.gz + bH === a.gz)) return true;
    if (overlapZ && (a.gx + aW === b.gx || b.gx + bW === a.gx)) return true;
    return false;
  }

  private stepFusionPower(engine: CapytorioFactoryEngine, dt: number): void {
    const reactorCount = this.cachedFusionReactors.length;
    const genCount = this.cachedFusionGenerators.length;
    if (reactorCount === 0 && genCount === 0) {
      if (this.lastFusionOutputMw > 0) {
        this.lastFusionOutputMw = 0;
        this.activeFusionReactors = 0;
        engine.markPowerDirty();
      }
      return;
    }

    const rLimit = Math.min(reactorCount, this.reactorActiveFlags.length);
    const fluidNet = engine.fluidNetwork;
    let activeReactors = 0;

    // 1. Determine active Fusion reactors (require 10 MW startup power satisfaction >= 0.25,
    //    real piped fluoroketone_cold coolant, and Fusion power cell fuel — zero silent unpiped fallback)
    for (let i = 0; i < rLimit; i++) {
      const r = this.cachedFusionReactors[i];
      const sat = engine.getMachinePowerSatisfaction(r);
      const hasElectric = sat >= 0.25 || engine.freeBuildMode;
      const coldSeg = fluidNet.getMachineBoxSegment(r.id, 0);
      const hasCoolant = Boolean(
        coldSeg && coldSeg.fluidId === 'fluoroketone_cold' && coldSeg.amount > 1e-4
      );

      let hasFuel = (r.fuelTimer ?? 0) > 0;
      if (!hasFuel && hasElectric && hasCoolant) {
        const cells = r.inputBuffer.fusion_power_cell ?? 0;
        if (cells >= 1) {
          if (cells <= 1) delete r.inputBuffer.fusion_power_cell;
          else r.inputBuffer.fusion_power_cell = cells - 1;
          // 40 GJ at 75 MW base = 533.33 s (scales proportionally to actual plasma produced below)
          r.fuelTimer = FUSION_CELL_ENERGY_MJ / FUSION_REACTOR_BASE_PLASMA_MW;
          hasFuel = true;
        }
      }

      if (hasElectric && hasCoolant && hasFuel) {
        this.reactorActiveFlags[i] = 1;
        activeReactors++;
      } else {
        this.reactorActiveFlags[i] = 0;
        this.reactorPlasmaBudgetMw[i] = 0;
      }
    }

    // 2. Compute authentic +100% neighbor bonus for orthogonally aligned 6x6 Fusion reactors
    //    and generate real `fusion_plasma` (1M C * (1 + neighborBonus), up to 10M C) consuming piped `fluoroketone_cold`
    const plasmaCpKj = getCapytorioFluidHeatCapacityKj('fusion_plasma'); // 0.025 kJ / (unit * degC) -> 25 MJ/unit at 1M C
    const basePlasmaMjPerUnit = (1_000_000 * plasmaCpKj) / 1000; // 25 MJ/unit at 1M C
    const basePlasmaUnitsPerSec =
      basePlasmaMjPerUnit > 1e-6 ? FUSION_REACTOR_BASE_PLASMA_MW / basePlasmaMjPerUnit : 3.0; // 3 units/s

    for (let i = 0; i < rLimit; i++) {
      if (this.reactorActiveFlags[i] === 0) continue;
      const r = this.cachedFusionReactors[i];
      let neighborBonus = 0;
      for (let j = 0; j < rLimit; j++) {
        if (i === j || this.reactorActiveFlags[j] === 0) continue;
        const other = this.cachedFusionReactors[j];
        const alignedX = r.gx === other.gx && Math.abs(r.gz - other.gz) === 6;
        const alignedZ = r.gz === other.gz && Math.abs(r.gx - other.gx) === 6;
        if (alignedX || alignedZ) neighborBonus++;
      }
      r.heatNeighborBonus = neighborBonus;
      const rQMult = r.quality
        ? getCapytorioQualityStatMultiplierFast(r.quality)
        : 1 + 0.3 * (r.qualityLevel ?? 0);
      const plasmaTempC = Math.min(10_000_000, 1_000_000 * (1 + neighborBonus));
      const maxPlasmaUnitsThisTick = basePlasmaUnitsPerSec * rQMult * dt;
      this.reactorPlasmaBudgetMw[i] = FUSION_REACTOR_BASE_PLASMA_MW * rQMult * (1 + neighborBonus);

      const coldSeg = fluidNet.getMachineBoxSegment(r.id, 0);
      const plasmaSegR = fluidNet.getMachineBoxSegment(r.id, 1);
      if (!coldSeg || coldSeg.fluidId !== 'fluoroketone_cold' || coldSeg.amount <= 1e-4) continue;

      let remainingUnits = Math.min(maxPlasmaUnitsThisTick, coldSeg.amount);
      let totalProducedPlasma = 0;

      // Push real fusion_plasma into the reactor's own plasma output segment (serving piped Fusion generators)
      // and directly into touching Fusion generators whose plasma segment is distinct, checking segment
      // compatibility BEFORE pulling coolant so fluoroketone_cold is never destroyed on rejected pushes.
      if (
        plasmaSegR &&
        !plasmaSegR.overExtent &&
        (!plasmaSegR.filterFluidId || plasmaSegR.filterFluidId === 'fusion_plasma') &&
        (!plasmaSegR.allowedFluidIds || plasmaSegR.allowedFluidIds.includes('fusion_plasma')) &&
        (!plasmaSegR.fluidId || plasmaSegR.fluidId === 'fusion_plasma' || plasmaSegR.amount <= 1e-4) &&
        remainingUnits > 1e-6
      ) {
        const freeR = Math.max(0, plasmaSegR.capacity - plasmaSegR.amount);
        if (freeR > 1e-6) {
          const wantR = Math.min(remainingUnits, freeR);
          const pulledCold = fluidNet.pullFluidFromSegment(coldSeg.segmentId, 'fluoroketone_cold', wantR);
          if (pulledCold > 1e-6) {
            const pushed = fluidNet.pushFluidToSegment(
              plasmaSegR.segmentId,
              'fusion_plasma',
              pulledCold,
              plasmaTempC
            );
            totalProducedPlasma += pushed;
            remainingUnits -= pushed;
          }
        }
      }

      if (remainingUnits > 1e-6) {
        let eligibleTouchGens = 0;
        for (let g = 0; g < genCount; g++) {
          const gen = this.cachedFusionGenerators[g];
          const gFp = getCapytorioFootprint(gen.type, gen.variantItemId, gen.dir);
          if (!this.areMachinesTouchingOrFluidCoupled(r, 6, 6, gen, gFp.width, gFp.height)) continue;
          const plasmaSegG = fluidNet.getMachineBoxSegment(gen.id, 0);
          if (
            !plasmaSegG ||
            plasmaSegG.overExtent ||
            (plasmaSegR && plasmaSegG.segmentId === plasmaSegR.segmentId) ||
            (plasmaSegG.filterFluidId && plasmaSegG.filterFluidId !== 'fusion_plasma') ||
            (plasmaSegG.allowedFluidIds && !plasmaSegG.allowedFluidIds.includes('fusion_plasma')) ||
            (plasmaSegG.fluidId && plasmaSegG.fluidId !== 'fusion_plasma' && plasmaSegG.amount > 1e-4)
          ) {
            continue;
          }
          if (plasmaSegG.capacity - plasmaSegG.amount > 1e-6) {
            eligibleTouchGens++;
          }
        }

        let remainingTouchGens = eligibleTouchGens;
        for (let g = 0; g < genCount && remainingUnits > 1e-6 && remainingTouchGens > 0; g++) {
          const gen = this.cachedFusionGenerators[g];
          const gFp = getCapytorioFootprint(gen.type, gen.variantItemId, gen.dir);
          if (!this.areMachinesTouchingOrFluidCoupled(r, 6, 6, gen, gFp.width, gFp.height)) continue;
          const plasmaSegG = fluidNet.getMachineBoxSegment(gen.id, 0);
          if (
            !plasmaSegG ||
            plasmaSegG.overExtent ||
            (plasmaSegR && plasmaSegG.segmentId === plasmaSegR.segmentId) ||
            (plasmaSegG.filterFluidId && plasmaSegG.filterFluidId !== 'fusion_plasma') ||
            (plasmaSegG.allowedFluidIds && !plasmaSegG.allowedFluidIds.includes('fusion_plasma')) ||
            (plasmaSegG.fluidId && plasmaSegG.fluidId !== 'fusion_plasma' && plasmaSegG.amount > 1e-4)
          ) {
            continue;
          }
          const freeG = Math.max(0, plasmaSegG.capacity - plasmaSegG.amount);
          if (freeG <= 1e-6) continue;
          const fairShare = remainingUnits / remainingTouchGens;
          remainingTouchGens--;
          const wantG = Math.min(fairShare, freeG);
          const pulledCold = fluidNet.pullFluidFromSegment(coldSeg.segmentId, 'fluoroketone_cold', wantG);
          if (pulledCold > 1e-6) {
            const pushed = fluidNet.pushFluidToSegment(
              plasmaSegG.segmentId,
              'fusion_plasma',
              pulledCold,
              plasmaTempC
            );
            totalProducedPlasma += pushed;
            remainingUnits -= pushed;
          }
        }
      }

      // Also bridge plasma already buffered in `plasmaSegR` fairly across all directly-touching Fusion generators
      if (plasmaSegR && plasmaSegR.fluidId === 'fusion_plasma' && plasmaSegR.amount > 1e-6) {
        let eligibleBridgeGens = 0;
        for (let g = 0; g < genCount; g++) {
          const gen = this.cachedFusionGenerators[g];
          const gFp = getCapytorioFootprint(gen.type, gen.variantItemId, gen.dir);
          if (!this.areMachinesTouchingOrFluidCoupled(r, 6, 6, gen, gFp.width, gFp.height)) continue;
          const plasmaSegG = fluidNet.getMachineBoxSegment(gen.id, 0);
          if (
            !plasmaSegG ||
            plasmaSegG.overExtent ||
            plasmaSegG.segmentId === plasmaSegR.segmentId ||
            (plasmaSegG.filterFluidId && plasmaSegG.filterFluidId !== 'fusion_plasma') ||
            (plasmaSegG.allowedFluidIds && !plasmaSegG.allowedFluidIds.includes('fusion_plasma')) ||
            (plasmaSegG.fluidId && plasmaSegG.fluidId !== 'fusion_plasma' && plasmaSegG.amount > 1e-4)
          ) {
            continue;
          }
          if (plasmaSegG.capacity - plasmaSegG.amount > 1e-6) {
            eligibleBridgeGens++;
          }
        }
        const totalBridgeBudget = Math.min(plasmaSegR.amount, maxPlasmaUnitsThisTick);
        let remainingBridge = totalBridgeBudget;
        let remainingBridgeGens = eligibleBridgeGens;
        for (let g = 0; g < genCount && remainingBridge > 1e-6 && remainingBridgeGens > 0; g++) {
          const gen = this.cachedFusionGenerators[g];
          const gFp = getCapytorioFootprint(gen.type, gen.variantItemId, gen.dir);
          if (!this.areMachinesTouchingOrFluidCoupled(r, 6, 6, gen, gFp.width, gFp.height)) continue;
          const plasmaSegG = fluidNet.getMachineBoxSegment(gen.id, 0);
          if (
            !plasmaSegG ||
            plasmaSegG.overExtent ||
            plasmaSegG.segmentId === plasmaSegR.segmentId ||
            (plasmaSegG.filterFluidId && plasmaSegG.filterFluidId !== 'fusion_plasma') ||
            (plasmaSegG.allowedFluidIds && !plasmaSegG.allowedFluidIds.includes('fusion_plasma')) ||
            (plasmaSegG.fluidId && plasmaSegG.fluidId !== 'fusion_plasma' && plasmaSegG.amount > 1e-4)
          ) {
            continue;
          }
          const freeG = Math.max(0, plasmaSegG.capacity - plasmaSegG.amount);
          if (freeG <= 1e-6) continue;
          const fairShare = remainingBridge / remainingBridgeGens;
          remainingBridgeGens--;
          const move = Math.min(plasmaSegR.amount, freeG, fairShare);
          const temp = plasmaSegR.temperature;
          const pulled = fluidNet.pullFluidFromSegment(plasmaSegR.segmentId, 'fusion_plasma', move);
          if (pulled > 1e-6) {
            fluidNet.pushFluidToSegment(plasmaSegG.segmentId, 'fusion_plasma', pulled, temp);
            remainingBridge -= pulled;
          }
        }
      }

      // Proportional Fusion fuel burn: scales strictly with actual base plasma thermal energy generated
      if (totalProducedPlasma > 1e-6) {
        const baseFuelSecBurned = (totalProducedPlasma * basePlasmaMjPerUnit) / FUSION_REACTOR_BASE_PLASMA_MW;
        r.fuelTimer = Math.max(0, (r.fuelTimer ?? 0) - baseFuelSecBurned);
      }
    }

    // 3. Step Fusion generators (50 MW * quality max) consuming real `fusion_plasma` from their input segment,
    //    computing MW from real plasma enthalpy (`tempC * heat_capacity`), and exhausting 1:1 `fluoroketone_hot` (180 C)
    let totalFusionMw = 0;
    for (let g = 0; g < genCount; g++) {
      const gen = this.cachedFusionGenerators[g];
      const genQMult = gen.quality
        ? getCapytorioQualityStatMultiplierFast(gen.quality)
        : 1 + 0.3 * (gen.qualityLevel ?? 0);
      const maxGenMw = FUSION_GENERATOR_MAX_MW * genQMult;
      const maxGenFlowUnits = (FUSION_GENERATOR_MAX_MW / basePlasmaMjPerUnit) * genQMult * dt; // 2/s * quality * dt
      let suppliedMw = 0;

      const plasmaSegG = fluidNet.getMachineBoxSegment(gen.id, 0);
      const hotSeg = fluidNet.getMachineBoxSegment(gen.id, 1);
      const hotSegCanAccept =
        Boolean(hotSeg) &&
        !hotSeg!.overExtent &&
        (!hotSeg!.filterFluidId || hotSeg!.filterFluidId === 'fluoroketone_hot') &&
        (!hotSeg!.allowedFluidIds || hotSeg!.allowedFluidIds.includes('fluoroketone_hot')) &&
        (!hotSeg!.fluidId || hotSeg!.fluidId === 'fluoroketone_hot' || hotSeg!.amount <= 1e-4);

      if (
        plasmaSegG &&
        plasmaSegG.fluidId === 'fusion_plasma' &&
        plasmaSegG.amount > 1e-6 &&
        Number.isFinite(plasmaSegG.temperature) &&
        plasmaSegG.temperature > 0 &&
        hotSegCanAccept &&
        dt > 1e-6
      ) {
        const unitMj = (plasmaSegG.temperature * plasmaCpKj) / 1000;
        if (unitMj > 1e-6) {
          const maxUnitsForPower = (maxGenMw * dt) / unitMj;
          const wantPlasma = Math.min(maxUnitsForPower, maxGenFlowUnits, plasmaSegG.amount);
          const hotRoom = Math.max(0, hotSeg!.capacity - hotSeg!.amount);
          const actualWant = Math.min(wantPlasma, hotRoom);
          if (actualWant > 1e-6) {
            const pulledPlasma = fluidNet.pullFluidFromSegment(
              plasmaSegG.segmentId,
              'fusion_plasma',
              actualWant
            );
            if (pulledPlasma > 1e-6) {
              suppliedMw = Math.min(maxGenMw, (pulledPlasma * unitMj) / dt);
              fluidNet.pushFluidToSegment(hotSeg!.segmentId, 'fluoroketone_hot', pulledPlasma, 180);
            }
          }
        }
      }
      if (hotSeg && gen.fluidBoxes && gen.fluidBoxes.length > 1) {
        const outBox = gen.fluidBoxes[1];
        outBox.amount = Math.min(200, Math.max(0, hotSeg.amount));
        outBox.fluidId = outBox.amount > 1e-6 ? hotSeg.fluidId : null;
        outBox.temperature = Number.isFinite(hotSeg.temperature) ? hotSeg.temperature : 180;
      }

      gen.steamSupplyMw = suppliedMw;
      gen.hasSteamConnection = suppliedMw > 0.01;
      totalFusionMw += suppliedMw;
    }

    this.activeFusionReactors = activeReactors;
    this.totalFusionPowerMwh += (totalFusionMw * dt) / 3600;
    if (Math.abs(totalFusionMw - this.lastFusionOutputMw) > 0.01) {
      this.lastFusionOutputMw = totalFusionMw;
      engine.markPowerDirty();
    }
  }

  private getOrCreateRailgunIndex(machineId: number): number {
    const existing = this.railgunIdxByMachineId.get(machineId);
    if (existing !== undefined) return existing;
    const idx = this.railgunMachineIds.length;
    this.railgunMachineIds.push(machineId);
    this.railgunCooldowns.push(0);
    this.railgunIdxByMachineId.set(machineId, idx);
    return idx;
  }

  private stepRailgunTurrets(engine: CapytorioFactoryEngine, dt: number): void {
    const count = this.cachedRailgunTurrets.length;
    if (count === 0) return;
    const vulcKernel = engine.getLavaWorldKernel();
    const swampWorldKernel = engine.getSwampWorldKernel();
    const dogSys = engine.getSausageDogSystem();
    const rotSpeed = getCapytorioTurretRotationSpeedRadPerSec('railgun_turret');
    const dmgMult = engine.getWeaponDamageMultiplier('railgun');
    const spdMult = Math.max(0.1, engine.getWeaponSpeedMultiplier('railgun'));
    const shotDamage = RAILGUN_TURRET_PIERCING_DAMAGE * dmgMult;
    const effectiveCooldown = RAILGUN_TURRET_COOLDOWN_SEC / spdMult;

    for (let i = 0; i < count; i++) {
      const turret = this.cachedRailgunTurrets[i];
      if (turret.frozen) continue;
      const idx = this.getOrCreateRailgunIndex(turret.id);
      if (this.railgunCooldowns[idx] > 0) {
        this.railgunCooldowns[idx] = Math.max(0, this.railgunCooldowns[idx] - dt);
      }

      const sat = engine.getMachinePowerSatisfaction(turret);
      if (sat < 0.25 && !engine.freeBuildMode) continue;
      const ammo = turret.inputBuffer.railgun_ammo ?? 0;
      if (ammo < 1 && !engine.freeBuildMode) continue;

      const tLx = (turret.gx + 1.5) * CAPYTORIO_TILE_SIZE;
      const tLz = (turret.gz + 2.5) * CAPYTORIO_TILE_SIZE;
      const rangeM =
        RAILGUN_TURRET_RANGE_TILES *
        getCapytorioTurretQualityRangeMultiplier(turret.quality) *
        CAPYTORIO_TILE_SIZE;
      const rangeSq = rangeM * rangeM;

      // Select highest-priority target inside the 40-deg forward firing cone
      let targetKind: 'lava_dog' | 'swamp_dog' | 'meadow_dog' | null = null;
      let targetId = -1;
      let targetLx = 0;
      let targetLz = 0;

      if (vulcKernel) {
        const lavaDogs = vulcKernel.listActiveLavaDogs();
        for (let d = 0; d < lavaDogs.length; d++) {
          const dog = lavaDogs[d];
          if (dog.state === 'retreating') continue;
          if (
            isTargetInDirectionalCone(
              tLx,
              tLz,
              turret.dir,
              dog.lx,
              dog.lz,
              rangeM,
              RAILGUN_TURRET_CONE_ARC_DEG
            )
          ) {
            targetKind = 'lava_dog';
            targetId = dog.id;
            targetLx = dog.lx;
            targetLz = dog.lz;
            break;
          }
        }
      }

      if (targetKind === null && swampWorldKernel) {
        const hounds = swampWorldKernel.listActiveSwampDogs();
        for (let d = 0; d < hounds.length; d++) {
          const h = hounds[d];
          if (h.state === 'retreating') continue;
          if (
            isTargetInDirectionalCone(
              tLx,
              tLz,
              turret.dir,
              h.lx,
              h.lz,
              rangeM,
              RAILGUN_TURRET_CONE_ARC_DEG
            )
          ) {
            targetKind = 'swamp_dog';
            targetId = h.id;
            targetLx = h.lx;
            targetLz = h.lz;
            break;
          }
        }
      }

      if (targetKind === null && dogSys) {
        const dogs = dogSys.getActiveDogs();
        let bestAssigned = Infinity;
        let bestDistSq = rangeSq;
        for (let d = 0; d < dogs.length; d++) {
          const dog = dogs[d];
          if (
            dog.state === 'retreating' ||
            dog.state === 'sleeping' ||
            dog.state === 'underground' ||
            dog.state === 'entering_kennel'
          ) {
            continue;
          }
          if (
            !isTargetInDirectionalCone(
              tLx,
              tLz,
              turret.dir,
              dog.lx,
              dog.lz,
              rangeM,
              RAILGUN_TURRET_CONE_ARC_DEG
            )
          ) {
            continue;
          }
          const dx = dog.lx - tLx;
          const dz = dog.lz - tLz;
          const dSq = dx * dx + dz * dz;
          const assigned = engine.getAssignedTurretTargetCount(dog.id);
          if (assigned < bestAssigned || (assigned === bestAssigned && dSq < bestDistSq)) {
            bestAssigned = assigned;
            bestDistSq = dSq;
            targetKind = 'meadow_dog';
            targetId = dog.id;
            targetLx = dog.lx;
            targetLz = dog.lz;
          }
        }
      }

      if (targetKind === null || targetId < 0) continue;

      const desiredYaw = Math.atan2(-(targetLx - tLx), -(targetLz - tLz));
      const curYaw = turret.turretAimYaw ?? dirToTurretAimYaw(turret.dir);
      const yawStep = stepTurretYawTowardTarget(curYaw, desiredYaw, rotSpeed * dt, _railgunYawScratch);
      turret.turretAimYaw = yawStep.nextYaw;
      if (!yawStep.aligned || this.railgunCooldowns[idx] > 0.001) continue;

      // Piercing line firing ray (`buildingDamageRatio = 0`: damages ALL aligned dogs, zero factory damage)
      const rayDx = targetLx - tLx;
      const rayDz = targetLz - tLz;
      const rayLen = Math.hypot(rayDx, rayDz);
      const dirX = rayLen > 1e-4 ? rayDx / rayLen : 0;
      const dirZ = rayLen > 1e-4 ? rayDz / rayLen : -1;

      let totalDealt = 0;
      if (vulcKernel) {
        _railgunPierceIdsScratch.length = 0;
        const lavaDogs = vulcKernel.listActiveLavaDogs();
        for (let d = 0; d < lavaDogs.length; d++) {
          const dog = lavaDogs[d];
          if (dog.state === 'retreating') continue;
          if (
            (targetKind === 'lava_dog' && dog.id === targetId) ||
            isPointOnRailgunPiercingRay(tLx, tLz, dirX, dirZ, dog.lx, dog.lz, rangeM)
          ) {
            _railgunPierceIdsScratch.push(dog.id);
          }
        }
        for (let h = 0; h < _railgunPierceIdsScratch.length; h++) {
          vulcKernel.damageLavaDog(engine, _railgunPierceIdsScratch[h], shotDamage, 'physical');
          totalDealt += shotDamage;
        }
      }

      if (swampWorldKernel) {
        _railgunPierceIdsScratch.length = 0;
        const hounds = swampWorldKernel.listActiveSwampDogs();
        for (let d = 0; d < hounds.length; d++) {
          const hound = hounds[d];
          if (hound.state === 'retreating') continue;
          if (
            (targetKind === 'swamp_dog' && hound.id === targetId) ||
            isPointOnRailgunPiercingRay(tLx, tLz, dirX, dirZ, hound.lx, hound.lz, rangeM)
          ) {
            _railgunPierceIdsScratch.push(hound.id);
          }
        }
        for (let h = 0; h < _railgunPierceIdsScratch.length; h++) {
          swampWorldKernel.damageSwampDog(engine, _railgunPierceIdsScratch[h], shotDamage, 'physical');
          totalDealt += shotDamage;
        }
      }

      if (dogSys) {
        _railgunPierceIdsScratch.length = 0;
        const dogs = dogSys.getActiveDogs();
        for (let d = 0; d < dogs.length; d++) {
          const dog = dogs[d];
          if (
            dog.state === 'retreating' ||
            dog.state === 'sleeping' ||
            dog.state === 'underground' ||
            dog.state === 'entering_kennel'
          ) {
            continue;
          }
          if (
            (targetKind === 'meadow_dog' && dog.id === targetId) ||
            isPointOnRailgunPiercingRay(tLx, tLz, dirX, dirZ, dog.lx, dog.lz, rangeM)
          ) {
            _railgunPierceIdsScratch.push(dog.id);
          }
        }
        if (_railgunPierceIdsScratch.length > 0) {
          this.activeRecoveryEngine = engine;
          for (let h = 0; h < _railgunPierceIdsScratch.length; h++) {
            const hitDogId = _railgunPierceIdsScratch[h];
            engine.recordAssignedTurretTarget(hitDogId);
            dogSys.applyTurretDamage(hitDogId, shotDamage, 'physical', this.hoistedDogRecoveryCtx);
            totalDealt += shotDamage;
          }
          this.activeRecoveryEngine = null;
        }
      }
      _railgunPierceIdsScratch.length = 0;

      this.consumeRailgunShot(engine, turret, idx, targetKind, targetId, totalDealt || shotDamage, effectiveCooldown);
    }
  }

  private consumeRailgunShot(
    engine: CapytorioFactoryEngine,
    turret: CapytorioMachine,
    cooldownIdx: number,
    targetKind: 'lava_dog' | 'swamp_dog' | 'meadow_dog',
    targetId: number,
    damageDealt: number = RAILGUN_TURRET_PIERCING_DAMAGE,
    cooldownSec: number = RAILGUN_TURRET_COOLDOWN_SEC
  ): void {
    if (!engine.freeBuildMode) {
      const rem = (turret.inputBuffer.railgun_ammo ?? 1) - 1;
      if (rem <= 0) delete turret.inputBuffer.railgun_ammo;
      else turret.inputBuffer.railgun_ammo = rem;
    }
    this.railgunCooldowns[cooldownIdx] = cooldownSec;
    this.totalRailgunShots += 1;
    this.recentRailgunShots.push({
      turretMachineId: turret.id,
      fromGx: turret.gx,
      fromGz: turret.gz,
      targetKind,
      targetId,
      damageDealt,
    });
    if (this.recentRailgunShots.length > 24) {
      this.recentRailgunShots.shift();
    }
  }

  public step(
    engine: CapytorioFactoryEngine,
    dt: number,
    _heroLx: number,
    _heroLz: number,
    _callbacks?: CapytorioStepCallbacks
  ): void {
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.5, dt)) : 0;
    if (safeDt <= 0) return;

    this.syncTopologyCaches(engine);
    this.stepAquiloFreezing(engine, safeDt);
    this.stepFusionPower(engine, safeDt);
    if (!engine.peacefulSausageDogs) {
      this.stepRailgunTurrets(engine, safeDt);
    }
  }

  public markSolarSystemEdgeReached(): void {
    this.solarSystemEdgeReached = true;
  }

  public isSolarSystemEdgeReached(): boolean {
    return this.solarSystemEdgeReached;
  }

  public recordPromethiumProgress(distanceKm: number, chunksHarvested: number = 0): void {
    if (Number.isFinite(distanceKm) && distanceKm > this.boopedPlanetDistanceKm) {
      this.boopedPlanetDistanceKm = Math.round(distanceKm);
    }
    if (Number.isFinite(chunksHarvested) && chunksHarvested > 0) {
      this.totalPromethiumChunksHarvested += Math.floor(chunksHarvested);
    }
  }

  public drainRecentRailgunShots(): CapytorioRailgunShotEvent[] {
    if (this.recentRailgunShots.length === 0) return [];
    const copy = this.recentRailgunShots.slice();
    this.recentRailgunShots.length = 0;
    return copy;
  }

  public getTelemetry() {
    return {
      frozenMachineCount: this.frozenMachineCount,
      activeFusionReactors: this.activeFusionReactors,
      fusionOutputMw: this.lastFusionOutputMw,
      totalRailgunShots: this.totalRailgunShots,
      solarSystemEdgeReached: this.solarSystemEdgeReached,
      boopedPlanetDistanceKm: this.boopedPlanetDistanceKm,
      totalPromethiumChunksHarvested: this.totalPromethiumChunksHarvested,
    };
  }

  public serialize(): CapytorioPenguinWorldSerializedData {
    return {
      ...(this.solarSystemEdgeReached ? { solarSystemEdgeReached: true } : {}),
      ...(this.boopedPlanetDistanceKm > 0
        ? { boopedPlanetDistanceKm: this.boopedPlanetDistanceKm }
        : {}),
      ...(this.totalPromethiumChunksHarvested > 0
        ? { totalPromethiumChunksHarvested: this.totalPromethiumChunksHarvested }
        : {}),
      ...(this.totalRailgunShots > 0 ? { totalRailgunShots: this.totalRailgunShots } : {}),
      ...(this.totalFusionPowerMwh > 0.001
        ? { totalFusionPowerMwh: Math.round(this.totalFusionPowerMwh * 1000) / 1000 }
        : {}),
    };
  }

  public hydrate(data: CapytorioPenguinWorldSerializedData | null | undefined): void {
    this.reset();
    if (!data || typeof data !== 'object') return;
    this.solarSystemEdgeReached = Boolean(data.solarSystemEdgeReached);
    if (
      typeof data.boopedPlanetDistanceKm === 'number' &&
      Number.isFinite(data.boopedPlanetDistanceKm)
    ) {
      this.boopedPlanetDistanceKm = Math.max(0, Math.round(data.boopedPlanetDistanceKm));
    }
    if (
      typeof data.totalPromethiumChunksHarvested === 'number' &&
      Number.isFinite(data.totalPromethiumChunksHarvested)
    ) {
      this.totalPromethiumChunksHarvested = Math.max(0, Math.floor(data.totalPromethiumChunksHarvested));
    }
    if (typeof data.totalRailgunShots === 'number' && Number.isFinite(data.totalRailgunShots)) {
      this.totalRailgunShots = Math.max(0, Math.floor(data.totalRailgunShots));
    }
    if (typeof data.totalFusionPowerMwh === 'number' && Number.isFinite(data.totalFusionPowerMwh)) {
      this.totalFusionPowerMwh = Math.max(0, data.totalFusionPowerMwh);
    }
  }

  public reset(): void {
    this.tileOverlays.clear();
    this.lastScannedTopologyRev = -1;
    this.cachedFreezable.length = 0;
    this.cachedFreezableKw.length = 0;
    this.cachedFreezableW.length = 0;
    this.cachedFreezableH.length = 0;
    this.cachedFusionReactors.length = 0;
    this.cachedFusionGenerators.length = 0;
    this.cachedRailgunTurrets.length = 0;
    this.railgunMachineIds.length = 0;
    this.railgunCooldowns.length = 0;
    this.railgunIdxByMachineId.clear();
    this.reactorActiveFlags.fill(0);
    this.reactorPlasmaBudgetMw.fill(0);
    this.frozenMachineCount = 0;
    this.activeFusionReactors = 0;
    this.lastFusionOutputMw = 0;
    this.totalFusionPowerMwh = 0;
    this.totalRailgunShots = 0;
    this.solarSystemEdgeReached = false;
    this.boopedPlanetDistanceKm = 0;
    this.totalPromethiumChunksHarvested = 0;
    this.recentRailgunShots.length = 0;
    this.activeRecoveryEngine = null;
  }
}
