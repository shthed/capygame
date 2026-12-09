/**
 * Pure type-only contracts for Capytorio Milestone 4 Space Age Planets
 * (`lava_world`, `zappy_world`, `swamp_world`, `penguin_world` & `booped_planet` endgame).
 *
 * INVARIANT: This module MUST contain ONLY `import type`, `export type`, and
 * `export interface` declarations so TypeScript emits ZERO runtime JavaScript
 * bytes and `feature-capytorio-sim` / `feature-capytorio-3d` stay 100% decoupled
 * from the lazy `feature-capytorio-planet-*` chunks.
 */

import type * as THREE from 'three';
import type {
  CapytorioDirection,
  CapytorioItemId,
  CapytorioMachineType,
} from '../core/CapytorioData';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../sim/CapytorioFactoryEngine';
import type { CapytorioVariantBuildContext } from '../render/CapytorioVariantModels';
import type { CapytorioSausageDogState } from '../dogs/CapytorioDogContracts';

export type CapytorioTileOverlayKind =
  | 'landfill'
  | 'stone_brick'
  | 'concrete'
  | 'hazard_concrete'
  | 'refined_concrete'
  | 'refined_hazard_concrete'
  | 'ice_platform'
  | 'foundation'
  | 'artificial_yuzu_soil'
  | 'artificial_lotus_soil'
  | 'overgrowth_yuzu_soil'
  | 'overgrowth_lotus_soil';

export interface CapytorioLavaWorldTerritoryRecord {
  readonly id: string;
  readonly centerGx: number;
  readonly centerGz: number;
  readonly radiusTiles: number;
  readonly claimed: boolean;
  readonly activeDogId: number | null;
}

export interface CapytorioArtilleryShotEvent {
  readonly shooterMachineId: number | null;
  readonly fromGx: number;
  readonly fromGz: number;
  readonly targetGx: number;
  readonly targetGz: number;
  readonly damageDealt: number;
  readonly dogsAffected: number;
  readonly kennelsCalmed: number;
  readonly territoriesClaimed: number;
}

export interface CapytorioLavaWorldSerializedData {
  claimedTerritoryIds: string[];
  activeTerritoryDogs?: CapytorioSausageDogState[];
  totalShellsFired?: number;
  totalTerritoriesClaimed?: number;
}

export interface CapytorioLightningStrikeEvent {
  readonly gx: number;
  readonly gz: number;
  readonly protectedByMachineId: number | null;
  readonly protectorVariant: 'lightning_rod' | 'lightning_collector' | null;
  readonly harvestedMj: number;
  readonly stunnedMachineId: number | null;
  readonly triggeredHeroHop: boolean;
}

export interface CapytorioTeslaZapEvent {
  readonly turretMachineId: number;
  readonly fromGx: number;
  readonly fromGz: number;
  readonly primaryTargetDogId: number;
  readonly chainedCount: number;
  readonly damageDealt: number;
}

export interface CapytorioZappyWorldSerializedData {
  stormTimeSec?: number;
  totalStrikesHarvested?: number;
  totalEnergyHarvestedMj?: number;
  totalUnprotectedStuns?: number;
  totalTeslaZaps?: number;
}

export interface CapytorioSwampWorldSpoilageEvent {
  readonly location: 'belt' | 'machine' | 'pocket';
  readonly machineId: number | null;
  readonly itemId: CapytorioItemId;
  readonly spoiledInto: CapytorioItemId | 'hatch_meadow_dog' | 'hatch_swamp_dog';
  readonly count: number;
}

export interface CapytorioSwampWorldRocketShotEvent {
  readonly turretMachineId: number;
  readonly fromGx: number;
  readonly fromGz: number;
  readonly targetDogId: number;
  readonly damageDealt: number;
  readonly dogsAffected: number;
}

export interface CapytorioSwampWorldSerializedData {
  activeSwampDogs?: CapytorioSausageDogState[];
  freshnessBuckets?: Array<[string, number]>;
  totalFruitHarvested?: number;
  totalItemsSpoiled?: number;
  totalEggsHatched?: number;
  totalSausagePupsProduced?: number;
  totalRocketsFired?: number;
}

export interface CapytorioRailgunShotEvent {
  readonly turretMachineId: number;
  readonly fromGx: number;
  readonly fromGz: number;
  readonly targetKind: 'lava_dog' | 'swamp_dog' | 'meadow_dog' | 'asteroid';
  readonly targetId: number;
  readonly damageDealt: number;
}

export interface CapytorioPenguinWorldSerializedData {
  solarSystemEdgeReached?: boolean;
  boopedPlanetDistanceKm?: number;
  totalPromethiumChunksHarvested?: number;
  totalRailgunShots?: number;
  totalFusionPowerMwh?: number;
}

export interface CapytorioPlanetSerializedExtensions {
  lavaWorld?: CapytorioLavaWorldSerializedData;
  zappyWorld?: CapytorioZappyWorldSerializedData;
  swampWorld?: CapytorioSwampWorldSerializedData;
  penguinWorld?: CapytorioPenguinWorldSerializedData;
  tileOverlays?: Array<[number, number, CapytorioTileOverlayKind]>;
}

/**
 * Optional zero-allocation instanced planetary ambient wildlife layer (e.g., Penguin World
 * tuxedo Penguin colonies waddling near ammonia ice shelves and hopping when the Capybara nears).
 */
export interface CapytorioSurfaceWildlifeController {
  readonly planetId: CapytorioPlanetId;
  readonly root: THREE.Group;
  sync(
    timeSec: number,
    visible: boolean,
    anchorGx: number,
    anchorGz: number,
    heroWorldX: number,
    heroWorldZ: number,
    isLiquidTile: (gx: number, gz: number) => boolean,
    worldOriginX: number,
    worldOriginZ: number,
    tileSize: number
  ): void;
  getVisibleCount(): number;
  dispose(): void;
}

export interface CapytorioPlanetModelRegistry {
  buildVariantModel(
    variantItemId: string,
    ctx: CapytorioVariantBuildContext,
    baseType: CapytorioMachineType
  ): THREE.Group | null;
  hasDedicatedModel(variantItemId: string): boolean;
  skipsDefaultPlinth(variantItemId: string): boolean;
  createSurfaceWildlifeController?(): CapytorioSurfaceWildlifeController | null;
}

export interface CapytorioLavaWorldKernelHandle {
  readonly planetId: 'lava_world';
  /** Deterministically resolves or spawns the outer Lava World territory containing `(gx, gz)` (null inside the safe landing zone). */
  getTerritoryAt(gx: number, gz: number): CapytorioLavaWorldTerritoryRecord | null;
  isTerritoryClaimed(territoryId: string): boolean;
  listDiscoveredTerritories(): CapytorioLavaWorldTerritoryRecord[];
  listActiveLavaDogs(): readonly CapytorioSausageDogState[];
  /** Steps Lava World territories, 64-segment Lava Mega-Sausage-Dogs, and Artillery turret/wagon auto-targeting. */
  step(
    engine: CapytorioFactoryEngine,
    dt: number,
    heroLx: number,
    heroLz: number,
    callbacks?: CapytorioStepCallbacks
  ): void;
  /** Manual Artillery Targeting Remote or automated artillery strike at world tile `(targetGx, targetGz)`. */
  fireArtilleryAtTile(
    engine: CapytorioFactoryEngine,
    targetGx: number,
    targetGz: number,
    options?: { freeBuild?: boolean; maxRangeTiles?: number }
  ): CapytorioArtilleryShotEvent | null;
  /** Applies non-lethal damage to a specific Lava Mega-Sausage-Dog (from Gun/Laser/Turret/Tank/Artillery/Railgun/Boop). */
  damageLavaDog(
    engine: CapytorioFactoryEngine,
    dogId: number,
    rawDamage: number,
    damageType: 'physical' | 'laser' | 'fire' | 'electric' | 'explosion'
  ): { poppedCount: number; retiredAndClaimed: boolean };
  applyStatusToLavaDog?(
    dogId: number,
    slowdownSec: number,
    stunSec: number,
    repelSec: number
  ): boolean;
  /** Free Build helper to summon a 64-segment-capable Lava Mega-Sausage-Dog near `(heroGx, heroGz)`. */
  spawnTestLavaMegaDog(
    engine: CapytorioFactoryEngine,
    heroGx: number,
    heroGz: number
  ): CapytorioSausageDogState;
  /** Checks whether a drill variant can mine a given resource on Lava World (e.g., `tungsten_ore` requires `big_mining_drill`). */
  canDrillMineResource(variantItemId: string | undefined, resourceId: CapytorioItemId): boolean;
  /** Returns resource depletion drain multiplier for a drill variant (0.5 for `big_mining_drill`, 1.0 otherwise). */
  getDrillResourceDrainMultiplier(variantItemId: string | undefined): number;
  /** Returns recent artillery impact events for VFX/telemetry and clears consumed shots. */
  drainRecentArtilleryShots(): CapytorioArtilleryShotEvent[];
  serialize(): CapytorioLavaWorldSerializedData;
  hydrate(data: CapytorioLavaWorldSerializedData | null | undefined): void;
  reset(): void;
}

export interface CapytorioZappyWorldKernelHandle {
  readonly planetId: 'zappy_world';
  /** True during the nocturnal lightning storm phase (`90s..180s` of the `180s` Zappy World cycle). */
  isStormActive(): boolean;
  /** Returns `[0, 180)` seconds inside Zappy World's day/storm cycle. */
  getStormTimeSec(): number;
  /** Sets the storm clock directly (useful for testing and HUD previews). */
  setStormTimeSec(sec: number): void;
  /** Returns remaining non-destructive overload stun duration (seconds) on a machine, or `0` if healthy. */
  getMachineOverloadStunSec(machineId: number): number;
  /** True while a machine is momentarily stunned by an unprotected lightning strike (`~2.5s`, zero destruction). */
  isMachineStunned(machineId: number): boolean;
  /** Remaining playful static-fur hop timer (seconds) on the Capybara hero after an unprotected nearby bolt. */
  getHeroStaticHopSec(): number;
  /** Evaluates whether `(gx, gz)` is covered by any placed Lightning rod (15t) or Lightning collector (25t). */
  isTileLightningProtected(engine: CapytorioFactoryEngine, gx: number, gz: number): boolean;
  /** Triggers a single Zappy World lightning bolt at `(gx, gz)` — harvesting into Accumulators if covered or applying non-destructive stun/hop if uncovered. */
  triggerLightningStrikeAt(
    engine: CapytorioFactoryEngine,
    gx: number,
    gz: number,
    heroLx?: number,
    heroLz?: number
  ): CapytorioLightningStrikeEvent;
  /** Steps Zappy World's nocturnal lightning cycle, overload stun recovery, and 4x4 Tesla turret chain-lightning slow. */
  step(
    engine: CapytorioFactoryEngine,
    dt: number,
    heroLx: number,
    heroLz: number,
    callbacks?: CapytorioStepCallbacks
  ): void;
  drainRecentLightningStrikes(): CapytorioLightningStrikeEvent[];
  drainRecentTeslaZaps(): CapytorioTeslaZapEvent[];
  getTelemetry(): {
    stormTimeSec: number;
    stormActive: boolean;
    totalStrikesHarvested: number;
    totalEnergyHarvestedMj: number;
    totalUnprotectedStuns: number;
    totalTeslaZaps: number;
  };
  serialize(): CapytorioZappyWorldSerializedData;
  hydrate(data: CapytorioZappyWorldSerializedData | null | undefined): void;
  reset(): void;
}

export interface CapytorioSwampWorldKernelHandle {
  readonly planetId: 'swamp_world';
  /** Steps Agricultural towers, real-time Spoilage across belts/machines/chests/pockets, Captive kennels, Rocket turrets, and Swamp Dogs. */
  step(
    engine: CapytorioFactoryEngine,
    dt: number,
    heroLx: number,
    heroLz: number,
    callbacks?: CapytorioStepCallbacks
  ): void;
  /** Returns current freshness `[0.10..1.0]` for `agricultural_science_pack` inside a Lab/Biolab (scales research progress). */
  getAgriculturalPackFreshness01(machineId: number): number;
  /** Reads a container freshness bucket (`0..1`), returning `1.0` if fresh/untracked. */
  getContainerFreshness01(bucketKey: string): number;
  /** Sets a container freshness bucket directly (useful for seeding deterministic freshness states). */
  setContainerFreshness01(bucketKey: string, freshness01: number): void;
  /** Binds the cross-surface CapytorioSpoilageSystem owned by the engine so spoilage is unified with zero duplication. */
  bindSpoilageSystem?(spoilageSystem: unknown): void;
  /** Converts a wild Capys World Sausage Dog Kennel into a domesticated `5x5` Captive Kennel using a `capture_robot_rocket`. */
  captureWildKennel(
    engine: CapytorioFactoryEngine,
    kennelId: number,
    options?: { freeBuild?: boolean }
  ): { ok: boolean; machine?: CapytorioMachine; reason?: string };
  /** Places or inspects a soil/surface overlay tile (e.g., `artificial_yuzu_soil`, `artificial_lotus_soil`). */
  setTileOverlay(gx: number, gz: number, kind: CapytorioTileOverlayKind): void;
  getTileOverlay(gx: number, gz: number): CapytorioTileOverlayKind | null;
  exportTileOverlays(): Array<[number, number, CapytorioTileOverlayKind]>;
  importTileOverlays(
    entries: ReadonlyArray<[number, number, CapytorioTileOverlayKind]> | null | undefined
  ): void;
  /** Lists active non-lethal Swamp Dogs. */
  listActiveSwampDogs(): readonly CapytorioSausageDogState[];
  /** Spawns a test non-lethal Swamp Dog near `(heroGx, heroGz)`. */
  spawnTestSwampDog(
    engine: CapytorioFactoryEngine,
    heroGx: number,
    heroGz: number
  ): CapytorioSausageDogState;
  /** Applies non-lethal turret/boop damage to a Swamp Dog (`electric` applies 0.5x slow). */
  damageSwampDog(
    engine: CapytorioFactoryEngine,
    dogId: number,
    rawDamage: number,
    damageType: 'physical' | 'laser' | 'fire' | 'electric' | 'explosion'
  ): { poppedCount: number; retreated: boolean };
  applyStatusToSwampDog?(
    dogId: number,
    slowdownSec: number,
    stunSec: number,
    repelSec: number
  ): boolean;
  drainRecentSpoilageEvents(): CapytorioSwampWorldSpoilageEvent[];
  drainRecentRocketShots(): CapytorioSwampWorldRocketShotEvent[];
  getTelemetry(): {
    activeSwampDogs: number;
    totalFruitHarvested: number;
    totalItemsSpoiled: number;
    totalEggsHatched: number;
    totalSausagePupsProduced: number;
    totalRocketsFired: number;
  };
  serialize(): CapytorioSwampWorldSerializedData;
  hydrate(data: CapytorioSwampWorldSerializedData | null | undefined): void;
  reset(): void;
}

export interface CapytorioPenguinWorldKernelHandle {
  readonly planetId: 'penguin_world';
  /** Steps Penguin World < 30 C entity freezing/thawing, direct-coupled Fusion reactor/generator power, and 3x5 Railgun turrets. */
  step(
    engine: CapytorioFactoryEngine,
    dt: number,
    heroLx: number,
    heroLz: number,
    callbacks?: CapytorioStepCallbacks
  ): void;
  /** Places `ice_platform`, `concrete`, `refined_concrete`, or `foundation` over oceans/land with Penguin World 2-step layering. */
  placeOverlayTile(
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
  ): { ok: boolean; reason?: string };
  setTileOverlay(gx: number, gz: number, kind: CapytorioTileOverlayKind): void;
  getTileOverlay(gx: number, gz: number): CapytorioTileOverlayKind | null;
  exportTileOverlays(): Array<[number, number, CapytorioTileOverlayKind]>;
  importTileOverlays(
    entries: ReadonlyArray<[number, number, CapytorioTileOverlayKind]> | null | undefined
  ): void;
  /** Evaluates whether a building footprint can be placed across ocean tiles covered by `foundation`, `concrete`/`refined_concrete`, or walkable `ice_platform`. */
  canPlaceOnOceanOverlay(
    surfaceId: string,
    variantItemId: string,
    gx: number,
    gz: number,
    width: number,
    height: number,
    isWaterFn: (tx: number, tz: number) => boolean
  ): { ok: boolean; reason?: string };
  /** Evaluates whether a machine is currently frozen on Penguin World (`< 30 C` with `heating_energy > 0` and no orthogonal `>= 30 C` heat pipe). */
  isMachineFrozen(machineId: number): boolean;
  /** Marks Solar System Edge victory reached (triggered on platform arrival). */
  markSolarSystemEdgeReached(): void;
  isSolarSystemEdgeReached(): boolean;
  recordPromethiumProgress(distanceKm: number, chunksHarvested?: number): void;
  drainRecentRailgunShots(): CapytorioRailgunShotEvent[];
  getTelemetry(): {
    frozenMachineCount: number;
    activeFusionReactors: number;
    fusionOutputMw: number;
    totalRailgunShots: number;
    solarSystemEdgeReached: boolean;
    boopedPlanetDistanceKm: number;
    totalPromethiumChunksHarvested: number;
  };
  serialize(): CapytorioPenguinWorldSerializedData;
  hydrate(data: CapytorioPenguinWorldSerializedData | null | undefined): void;
  reset(): void;
}

export interface CapytorioPlanetKernelBundle {
  lavaWorld?: CapytorioLavaWorldKernelHandle;
  zappyWorld?: CapytorioZappyWorldKernelHandle;
  swampWorld?: CapytorioSwampWorldKernelHandle;
  penguinWorld?: CapytorioPenguinWorldKernelHandle;
  models?: CapytorioPlanetModelRegistry;
}

export interface CapytorioPlanetSurfaceContext {
  readonly surfaceId: CapytorioPlanetId | string;
  readonly ambientTempC: number;
  readonly gravityMps2: number;
  readonly pressureHpa: number;
  readonly magneticFieldPct: number;
  getMachineAt(gx: number, gz: number): CapytorioMachine | undefined;
  dirToVec?(dir: CapytorioDirection): { dx: number; dz: number };
}
