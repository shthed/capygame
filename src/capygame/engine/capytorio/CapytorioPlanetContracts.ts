/**
 * Pure type-only contracts for Capytorio Milestone 4 Space Age Planets
 * (`vulcanus`, `fulgora`, `gleba`, `aquilo` & `shattered-planet` endgame).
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
} from '../CapytorioData';
import type { CapytorioPlanetId } from '../OrbitalFlightPhysics';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../CapytorioFactoryEngine';
import type { CapytorioVariantBuildContext } from './CapytorioVariantModels';
import type { CapytorioSausageDogState } from './CapytorioDogContracts';

export type CapytorioTileOverlayKind =
  | 'ice_platform'
  | 'concrete'
  | 'refined_concrete'
  | 'foundation'
  | 'artificial_yumako_soil'
  | 'artificial_jellynut_soil';

export interface CapytorioVulcanusTerritoryRecord {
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

export interface CapytorioVulcanusSerializedData {
  claimedTerritoryIds: string[];
  activeTerritoryDogs?: CapytorioSausageDogState[];
  totalShellsFired?: number;
  totalTerritoriesClaimed?: number;
}

export interface CapytorioPlanetSerializedExtensions {
  vulcanus?: CapytorioVulcanusSerializedData;
  tileOverlays?: Array<[number, number, CapytorioTileOverlayKind]>;
}

export interface CapytorioPlanetModelRegistry {
  buildVariantModel(
    variantItemId: string,
    ctx: CapytorioVariantBuildContext,
    baseType: CapytorioMachineType
  ): THREE.Group | null;
  hasDedicatedModel(variantItemId: string): boolean;
  skipsDefaultPlinth(variantItemId: string): boolean;
}

export interface CapytorioVulcanusKernelHandle {
  readonly planetId: 'vulcanus';
  /** Deterministically resolves or spawns the Demolisher-style outer territory containing `(gx, gz)` (null inside the safe landing zone). */
  getTerritoryAt(gx: number, gz: number): CapytorioVulcanusTerritoryRecord | null;
  isTerritoryClaimed(territoryId: string): boolean;
  listDiscoveredTerritories(): CapytorioVulcanusTerritoryRecord[];
  listActiveLavaDogs(): readonly CapytorioSausageDogState[];
  /** Steps Vulcanus territories, 64-segment Lava Mega-Sausage-Dogs, and Artillery turret/wagon auto-targeting. */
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
  /** Free Build helper to summon a 64-segment-capable Lava Mega-Sausage-Dog near `(heroGx, heroGz)`. */
  spawnTestLavaMegaDog(
    engine: CapytorioFactoryEngine,
    heroGx: number,
    heroGz: number
  ): CapytorioSausageDogState;
  /** Checks whether a drill variant can mine a given resource on Vulcanus (e.g., `tungsten_ore` requires `big_mining_drill`). */
  canDrillMineResource(variantItemId: string | undefined, resourceId: CapytorioItemId): boolean;
  /** Returns resource depletion drain multiplier for a drill variant (0.5 for `big_mining_drill`, 1.0 otherwise). */
  getDrillResourceDrainMultiplier(variantItemId: string | undefined): number;
  /** Returns recent artillery impact events for VFX/telemetry and clears consumed shots. */
  drainRecentArtilleryShots(): CapytorioArtilleryShotEvent[];
  serialize(): CapytorioVulcanusSerializedData;
  hydrate(data: CapytorioVulcanusSerializedData | null | undefined): void;
  reset(): void;
}

export interface CapytorioPlanetKernelBundle {
  vulcanus?: CapytorioVulcanusKernelHandle;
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
