/**
 * Pure type-only contracts for Capytorio Milestone 3 Space Platforms,
 * 9x9 Rocket Silo, Cargo Landing Pad / Bays, Trigger Technologies,
 * Instant Remote View, and Space Platform 3D Renderer.
 *
 * INVARIANT: This module MUST contain ONLY `import type`, `export type`, and
 * `export interface` declarations so TypeScript emits ZERO runtime JavaScript
 * bytes and `feature-capytorio-sim` / `feature-capytorio-3d` stay 100% decoupled
 * from the lazy `feature-capytorio-space` chunk.
 */

import type * as THREE from 'three';
import type {
  CapytorioItemId,
  CapytorioResearchTrigger,
  CapytorioTechId,
  CapytorioTechSpec,
} from '../core/CapytorioData';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioSerializedState,
  CapytorioStepCallbacks,
} from '../sim/CapytorioFactoryEngine';
import type {
  CapytorioSurfaceId,
  CapytorioSurfaceProperties,
} from '../sim/CapytorioSurfaceState';

export type CapytorioRocketSiloPhase = 'building' | 'ready' | 'launching' | 'resetting';

export interface CapytorioRocketSiloState {
  rocketPartsBuilt: number;
  phase: CapytorioRocketSiloPhase;
  launchAnimTimer?: number;
  autoFulfillRequests: boolean;
  cargoInventory: Partial<Record<CapytorioItemId, number>>;
  targetPlatformId?: string | null;
}

export interface CapytorioOrbitalRequest {
  itemId: CapytorioItemId;
  minCount: number;
  maxCount?: number;
  importFromPlanet?: CapytorioPlanetId;
}

export type CapytorioSpaceLocationId =
  | CapytorioPlanetId
  | 'solar_system_edge'
  | 'booped_planet';

export interface CapytorioSpaceRouteStop {
  planetId: CapytorioSpaceLocationId;
  waitCondition?: 'cargo_full' | 'cargo_empty' | 'time_elapsed';
  waitSec?: number;
}

export interface CapytorioSpacePlatformSerialized {
  surfaceId: string;
  name: string;
  locationPlanetId: CapytorioSpaceLocationId;
  destinationPlanetId: CapytorioSpaceLocationId | null;
  inTransit: boolean;
  transitProgress01: number;
  routeDistanceKm: number;
  velocityKmPerSec: number;
  solarPowerPct: number;
  foundationTiles: Array<[number, number]>;
  orbitalRequests?: CapytorioOrbitalRequest[];
  schedule?: CapytorioSpaceRouteStop[];
  scheduleIndex?: number;
  schedulePaused?: boolean;
  scheduleWaitElapsedSec?: number;
  tutorialScheduleBypass?: boolean;
  solarSystemEdgeReached?: boolean;
  maxShatteredDistanceKm?: number;
  promethiumChunksHarvested?: number;
  rngState?: number;
}

export interface CapytorioSpacePlatformSnapshot {
  surfaceId: string;
  name: string;
  locationPlanetId: CapytorioSpaceLocationId;
  destinationPlanetId: CapytorioSpaceLocationId | null;
  inTransit: boolean;
  transitProgress01: number;
  routeDistanceKm: number;
  velocityKmPerSec: number;
  thrustMn: number;
  foundationCount: number;
  solarPowerPct: number;
  hubMachineId: number | null;
  hubSlotCount: number;
  orbitalRequests: CapytorioOrbitalRequest[];
  schedule: CapytorioSpaceRouteStop[];
  scheduleIndex: number;
  schedulePaused: boolean;
  scheduleWaitElapsedSec: number;
  tutorialScheduleBypass?: boolean;
  activeAsteroidCount: number;
  solarSystemEdgeReached?: boolean;
  maxShatteredDistanceKm?: number;
  promethiumChunksHarvested?: number;
}

export interface CapytorioSpacePlatformLogisticsView {
  readonly surfaceId: string;
  readonly locationPlanetId: CapytorioSpaceLocationId;
  readonly inTransit: boolean;
  readonly orbitalRequests: readonly CapytorioOrbitalRequest[];
}

export interface CapytorioSpacePlatformOrbitVisual {
  surfaceId: string;
  name: string;
  locationPlanetId: CapytorioSpaceLocationId;
  destinationPlanetId: CapytorioSpaceLocationId | null;
  inTransit: boolean;
  transitProgress01: number;
  velocityKmPerSec: number;
  orbitPhaseRad: number;
}

export interface CapytorioAsteroidChunkRenderView {
  readonly maxChunks: number;
  readonly activeCount: number;
  readonly chunkActive: Uint8Array;
  readonly chunkKind: Uint8Array;
  /** 0 = collectable Chunk, 1 = Medium asteroid, 2 = Big asteroid, 3 = Huge asteroid */
  readonly chunkTier: Uint8Array;
  readonly chunkX: Float32Array;
  readonly chunkZ: Float32Array;
  readonly chunkVx: Float32Array;
  readonly chunkVz: Float32Array;
  readonly foundationCoords: Int32Array;
  readonly foundationTileCount: number;
  readonly foundationRevision: number;
  readonly thrustMn: number;
  readonly inTransit: boolean;
  readonly velocityKmPerSec: number;
  readonly locationPlanetId: CapytorioSpaceLocationId;
  readonly destinationPlanetId: CapytorioSpaceLocationId | null;
  readonly transitProgress01: number;
  readonly solarPowerPct: number;
}

export type CapytorioTriggerEventType =
  | 'craft-item'
  | 'craft-fluid'
  | 'mine-entity'
  | 'build-entity'
  | 'capture-spawner'
  | 'send-item-to-orbit'
  | 'create-space-platform';

export interface CapytorioTriggerEvent {
  type: CapytorioTriggerEventType;
  targetId: string;
  count?: number;
}

export interface CapytorioTriggerUnlockResult {
  techId: CapytorioTechId;
  techName: string;
  rewardDna: number;
  rewardCoins: number;
  unlocksSpaceLocations?: string[];
}

export interface CapytorioCargoPadClusterInfo {
  anchorMachineId: number;
  anchorVariant: 'cargo_landing_pad' | 'space_platform_hub';
  baseSlots: number;
  totalSlots: number;
  maxDropPods: number;
  attachedBayCount: number;
  attachedCargoBayCount: number;
  attachedUnloadingBayCount: number;
  unloadingBayIds: number[];
}

export interface CapytorioRemoteViewUiSnapshot {
  active: boolean;
  physicalSurfaceId: CapytorioPlanetId;
  viewedSurfaceId: CapytorioSurfaceId;
  viewedSurfaceName: string;
  isViewingSpacePlatform: boolean;
  visitedPlanets: CapytorioPlanetId[];
  /** True only when viewing a different surface or when the remote camera has panned away from the hero. */
  isActivelyRemoteViewing?: boolean;
}

export interface CapytorioUniverseHostLike {
  getSurfaceEngine(surfaceId: CapytorioSurfaceId): CapytorioFactoryEngine | null;
  getActiveSurfaceId(): CapytorioSurfaceId;
  registerSurface(
    surfaceId: CapytorioSurfaceId,
    engine: CapytorioFactoryEngine,
    makeActive?: boolean,
    propertiesOverride?: CapytorioSurfaceProperties
  ): void;
  updateSurfaceProperties(
    surfaceId: CapytorioSurfaceId,
    patch: Partial<CapytorioSurfaceProperties>
  ): void;
  setSurfaceSolarPowerPct(surfaceId: CapytorioSurfaceId, solarPowerPct: number): void;
  markPlanetVisited(planetId: CapytorioPlanetId): void;
  syncSharedResearchFrom(sourceEngine: CapytorioFactoryEngine): void;
  listSurfaces(): CapytorioSurfaceId[];
}

export type CapytorioSurfaceEngineFactoryFn = (
  surfaceId: CapytorioSurfaceId,
  properties: CapytorioSurfaceProperties,
  initialState?: CapytorioSerializedState | null
) => CapytorioFactoryEngine;

export interface CapytorioSpacePlatformEngineHandle {
  createPlatformFromStarterPack(
    originPlanetId: CapytorioPlanetId,
    universeHost: CapytorioUniverseHostLike | null,
    createSurfaceEngine: CapytorioSurfaceEngineFactoryFn,
    name?: string,
    callbacks?: CapytorioStepCallbacks
  ): {
    snapshot: CapytorioSpacePlatformSnapshot;
    engine: CapytorioFactoryEngine;
  };
  getPlatform(surfaceId: string): CapytorioSpacePlatformSnapshot | null;
  listPlatforms(): CapytorioSpacePlatformSnapshot[];
  getPlatformCount(): number;
  getPlatformLogisticsViewAt(index: number): CapytorioSpacePlatformLogisticsView | null;
  fillOrbitVisuals(out: CapytorioSpacePlatformOrbitVisual[]): number;
  isSpacePlatformSurface(surfaceId: string): boolean;
  hasFoundationAt(
    surfaceId: string,
    gx: number,
    gz: number,
    width: number,
    height: number
  ): boolean;
  placeFoundationTile(surfaceId: string, gx: number, gz: number): boolean;
  canBuildVariantOnSpacePlatform(variantItemId: string): { ok: boolean; reason?: string };
  setPlatformDestination(
    surfaceId: string,
    destinationPlanetId: CapytorioSpaceLocationId | null,
    unlockedTechs: ReadonlySet<string>,
    freeBuildMode: boolean
  ): { ok: boolean; reason?: string };
  setPlatformSchedule(
    surfaceId: string,
    stops: readonly CapytorioSpaceRouteStop[],
    paused?: boolean,
    tutorialScheduleBypass?: boolean
  ): boolean;
  setPlatformOrbitalRequests(surfaceId: string, requests: CapytorioOrbitalRequest[]): boolean;
  renamePlatform(surfaceId: string, name: string): boolean;
  stepPlatform(
    surfaceId: string,
    engine: CapytorioFactoryEngine,
    dt: number,
    universeHost?: CapytorioUniverseHostLike | null,
    callbacks?: CapytorioStepCallbacks
  ): void;
  getRenderView(surfaceId: string): CapytorioAsteroidChunkRenderView | null;
  serialize(): CapytorioSpacePlatformSerialized[];
  hydrate(data: CapytorioSpacePlatformSerialized[] | null | undefined): void;
  reset(): void;
}

export interface CapytorioOrbitalLogisticsHandle {
  computePayloadWeightGrams(cargo: Partial<Record<CapytorioItemId, number>>): number;
  ensureSiloState(machine: CapytorioMachine): CapytorioRocketSiloState;
  loadItemIntoSiloCargo(
    machine: CapytorioMachine,
    itemId: CapytorioItemId,
    count: number
  ): { ok: boolean; loaded: number; totalWeightGrams: number; reason?: string };
  tryInsertSiloCargoItem(
    machine: CapytorioMachine,
    itemId: CapytorioItemId,
    count: number
  ): boolean;
  unloadItemFromSiloCargo(
    machine: CapytorioMachine,
    itemId: CapytorioItemId,
    count: number
  ): number;
  onSiloRocketPartCrafted(machine: CapytorioMachine, count: number): number;
  stepSiloTimers(engine: CapytorioFactoryEngine, dt: number): void;
  launchSilo(
    engine: CapytorioFactoryEngine,
    machine: CapytorioMachine,
    spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null,
    universeHost: CapytorioUniverseHostLike | null,
    createSurfaceEngine?: CapytorioSurfaceEngineFactoryFn | null,
    callbacks?: CapytorioStepCallbacks
  ): {
    ok: boolean;
    reason?: string;
    foundedPlatformId?: string;
    deliveredCount?: number;
    targetPlatformId?: string;
    sentItems?: Array<{ item: CapytorioItemId; count: number }>;
  };
  resolveCargoClusterForMachine(
    engine: CapytorioFactoryEngine,
    machine: CapytorioMachine
  ): CapytorioCargoPadClusterInfo | null;
  resolveLinkedStorageAnchor(
    engine: CapytorioFactoryEngine,
    machine: CapytorioMachine
  ): CapytorioMachine | null;
  stepSurfaceOrbitalLogistics(
    surfaceId: CapytorioSurfaceId,
    engine: CapytorioFactoryEngine,
    universeHost: CapytorioUniverseHostLike | null,
    spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null,
    dt: number,
    callbacks?: CapytorioStepCallbacks
  ): void;
}

export interface CapytorioTriggerTechsHandle {
  recordTriggerEvent(
    event: CapytorioTriggerEvent,
    unlockedTechs: Set<CapytorioTechId>,
    triggerProgress: Record<string, number>,
    callbacks?: CapytorioStepCallbacks,
    techCatalog?: readonly CapytorioTechSpec[]
  ): CapytorioTriggerUnlockResult[];
  getTriggerProgress(
    techId: CapytorioTechId,
    triggerProgress: Readonly<Record<string, number>>,
    techCatalog?: readonly CapytorioTechSpec[]
  ): { current: number; required: number; description: string } | null;
  formatTriggerLabel(trigger: CapytorioResearchTrigger): string;
}

export interface CapytorioSpacePlatformRendererHandle {
  readonly root: THREE.Group;
  sync(
    surfaceId: string,
    spaceEngine: CapytorioSpacePlatformEngineHandle | null,
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    dt: number,
    timeSec: number,
    visible: boolean
  ): void;
  dispose(): void;
}
