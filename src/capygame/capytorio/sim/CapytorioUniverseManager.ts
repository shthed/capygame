import { CAPYTORIO_PLANET_CATALOG } from '../core/CapytorioData';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import { profGauge, profResume, profSubEnd, profSubStart, profSuspend } from '../../engine/gpu/ProfilerHooks';
import type {
  CapytorioFactoryEngine,
  CapytorioStepCallbacks,
} from './CapytorioFactoryEngine';
import {
  CAPYTORIO_SAVE_ENVELOPE_FORMAT,
  CAPYTORIO_SAVE_ENVELOPE_VERSION,
  buildCapytorioSaveEnvelopeMeta,
  isCapytorioSaveEnvelope,
  type CapytorioSaveEnvelope,
  type CapytorioSurfaceSnapshot,
  type CapytorioUniverseMetadata,
} from '../core/CapytorioSaveEnvelope';
import {
  createSpacePlatformSurfaceProperties,
  resolveCapytorioSurfaceProperties,
  type CapytorioSurfaceId,
  type CapytorioSurfaceProperties,
  type CapytorioSurfaceSummary,
} from './CapytorioSurfaceState';
import {
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  setActiveCapytorioMapGen,
} from '../mapgen/CapytorioTerrainGen';
import type {
  CapytorioSpacePlatformEngineHandle,
  CapytorioSurfaceEngineFactoryFn,
  CapytorioUniverseHostLike,
} from '../space/CapytorioSpaceContracts';
import {
  CAPYTORIO_FIXED_UPS_TARGET,
  CapytorioUpsScheduler,
  type CapytorioUpsTelemetry,
} from './CapytorioUpsScheduler';
import { CapytorioBackgroundSimBridge } from './CapytorioBackgroundSimBridge';

/** Inactive/background surfaces step at 5 Hz (0.2s fixed catch-up quantum) per Unified Capytorio Plan. */
export const CAPYTORIO_BACKGROUND_SURFACE_STEP_HZ = 5;
export const CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC = 1 / CAPYTORIO_BACKGROUND_SURFACE_STEP_HZ;

const VALID_PLANET_IDS: ReadonlySet<string> = new Set<CapytorioPlanetId>([
  'capys_world',
  'lava_world',
  'swamp_world',
  'zappy_world',
  'penguin_world',
]);

/**
 * Strictly monotonic cross-instance epoch counter so surface epochs never reset
 * or collide across `hydrateUniverse()`, WorldGen resets, or manager recreation.
 */
let globalSurfaceEpoch = 0;

interface SurfaceEntry {
  surfaceId: CapytorioSurfaceId;
  properties: CapytorioSurfaceProperties;
  engine: CapytorioFactoryEngine;
  backgroundAccumSec: number;
  lastSteppedSimSec: number;
  offloadGeneration: number;
  surfaceEpoch: number;
  cachedSnapshot?: CapytorioSurfaceSnapshot;
  cachedSnapshotTopologyRev?: number;
  cachedSnapshotSteppedSec?: number;
  cachedSnapshotWorkerSec?: number;
  cachedSnapshotMachineCount?: number;
  cachedSnapshotSpilledCount?: number;
}

/**
 * Coordinates Capytorio's active surface (fixed 60 UPS time-budgeted scheduler)
 * alongside any registered inactive planetary or orbital Space Platform surfaces
 * (off-thread Web Worker at 5 Hz for eligible planets, deterministic 5 Hz main-thread
 * catch-up otherwise), providing a single architectural spine for multi-surface
 * gameplay and backward-compatible v7 saves.
 */
export class CapytorioUniverseManager implements CapytorioUniverseHostLike {
  private readonly surfaces = new Map<CapytorioSurfaceId, SurfaceEntry>();
  private readonly surfaceList: SurfaceEntry[] = [];
  private activeSurfaceId: CapytorioSurfaceId = 'capys_world';
  private physicalSurfaceId: CapytorioPlanetId = 'capys_world';
  private hydratedViewedSurfaceId: CapytorioSurfaceId = 'capys_world';
  private hydratedRemoteViewActive = false;
  private universeSimSec = 0;
  public spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null = null;
  private stashedSpacePlatforms: CapytorioSaveEnvelope['spacePlatforms'] | null = null;
  public readonly visitedPlanets = new Set<CapytorioPlanetId>(['capys_world']);
  private workerBgAccumSec = 0;
  private backgroundCheckpointVersion = 0;
  public readonly upsScheduler = new CapytorioUpsScheduler(CAPYTORIO_FIXED_UPS_TARGET);
  private readonly bgWorkerBridge: CapytorioBackgroundSimBridge;

  public constructor(
    primaryEngine: CapytorioFactoryEngine,
    primarySurfaceId: CapytorioSurfaceId = 'capys_world',
    spacePlatformEngine?: CapytorioSpacePlatformEngineHandle | null,
    bgWorkerBridge?: CapytorioBackgroundSimBridge
  ) {
    this.bgWorkerBridge = bgWorkerBridge ?? new CapytorioBackgroundSimBridge();
    this.bgWorkerBridge.setOnCheckpointsUpdated(() => {
      this.backgroundCheckpointVersion++;
    });
    this.spacePlatformEngine = spacePlatformEngine ?? primaryEngine.spacePlatformEngine ?? null;
    if (VALID_PLANET_IDS.has(primarySurfaceId)) {
      this.physicalSurfaceId = primarySurfaceId as CapytorioPlanetId;
      this.hydratedViewedSurfaceId = primarySurfaceId;
      this.visitedPlanets.add(primarySurfaceId as CapytorioPlanetId);
    }
    this.registerSurface(primarySurfaceId, primaryEngine, true);
  }

  public getBackgroundCheckpointVersion(): number {
    return this.backgroundCheckpointVersion;
  }

  public async flushWorkerCheckpointsAsync(): Promise<void> {
    if (this.bgWorkerBridge.getOffloadedCount() <= 0) return;
    await this.bgWorkerBridge.requestAllSnapshotsAsync();
  }

  public getPhysicalSurfaceId(): CapytorioPlanetId {
    return this.physicalSurfaceId;
  }

  public setPhysicalSurfaceId(planetId: CapytorioPlanetId): void {
    if (VALID_PLANET_IDS.has(planetId)) {
      this.physicalSurfaceId = planetId;
    }
  }

  public getHydratedViewedSurfaceId(): CapytorioSurfaceId {
    return this.hydratedViewedSurfaceId;
  }

  public wasHydratedInRemoteView(): boolean {
    return this.hydratedRemoteViewActive;
  }

  public attachSpacePlatformEngine(
    spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null
  ): void {
    this.spacePlatformEngine = spacePlatformEngine;
    if (spacePlatformEngine && this.stashedSpacePlatforms && this.stashedSpacePlatforms.length > 0) {
      spacePlatformEngine.hydrate(this.stashedSpacePlatforms);
      this.stashedSpacePlatforms = null;
    }
    for (let i = 0; i < this.surfaceList.length; i++) {
      this.surfaceList[i].engine.spacePlatformEngine = spacePlatformEngine;
    }
  }

  public registerSurface(
    surfaceId: CapytorioSurfaceId,
    engine: CapytorioFactoryEngine,
    makeActive = false,
    propertiesOverride?: CapytorioSurfaceProperties
  ): void {
    const properties =
      propertiesOverride ?? resolveCapytorioSurfaceProperties(surfaceId, CAPYTORIO_PLANET_CATALOG);
    engine.surfaceId = surfaceId;
    engine.surfaceProperties = properties;
    if (this.spacePlatformEngine && !engine.spacePlatformEngine) {
      engine.spacePlatformEngine = this.spacePlatformEngine;
    }
    if (surfaceId.startsWith('space_platform')) {
      engine.sausageDogsEnabled = false;
      engine.solarOutput01 = properties.solarPowerInSpacePct / 100;
    } else {
      engine.sausageDogsEnabled = surfaceId === 'capys_world';
      if (engine.solarOutput01 > 1.0) {
        engine.solarOutput01 = 1.0;
      }
    }
    const prevEntry = this.surfaces.get(surfaceId);
    const nextEntry: SurfaceEntry = {
      surfaceId,
      properties,
      engine,
      backgroundAccumSec: 0,
      lastSteppedSimSec: this.universeSimSec,
      offloadGeneration: 0,
      surfaceEpoch: ++globalSurfaceEpoch,
    };
    this.surfaces.set(surfaceId, nextEntry);
    if (prevEntry) {
      const idx = this.surfaceList.indexOf(prevEntry);
      if (idx >= 0) this.surfaceList[idx] = nextEntry;
      else this.surfaceList.push(nextEntry);
    } else {
      this.surfaceList.push(nextEntry);
    }
    const prevActiveId = this.activeSurfaceId;
    if (makeActive) {
      this.activeSurfaceId = surfaceId;
      if (this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
        nextEntry.offloadGeneration++;
        this.bgWorkerBridge.unregisterBackgroundSurface(surfaceId);
      }
      // Hand off the outgoing previously active surface to the background worker if eligible
      if (prevActiveId !== surfaceId) {
        const prevActiveEntry = this.surfaces.get(prevActiveId);
        if (prevActiveEntry) {
          this.tryOffloadSurfaceToWorker(prevActiveEntry, prevActiveEntry.lastSteppedSimSec);
        }
      }
    } else if (surfaceId !== this.activeSurfaceId) {
      if (this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
        nextEntry.offloadGeneration++;
        this.bgWorkerBridge.unregisterBackgroundSurface(surfaceId);
      }
      this.tryOffloadSurfaceToWorker(nextEntry, this.universeSimSec);
    }
  }

  /**
   * Off-thread background stepping only covers plain planetary factory simulation. Space
   * Platform propulsion/asteroids and cross-surface orbital logistics (silo requests, cargo
   * pods) must run on the main thread with authoritative engines, so worker offload is
   * limited to planet surfaces while no Space Platforms exist.
   */
  private canOffloadSurfaceToWorker(surfaceId: CapytorioSurfaceId): boolean {
    if (!this.bgWorkerBridge.isAvailable()) return false;
    if (!VALID_PLANET_IDS.has(surfaceId)) return false;
    const platformCount = this.spacePlatformEngine?.getPlatformCount() ?? 0;
    return platformCount === 0;
  }

  private tryOffloadSurfaceToWorker(entry: SurfaceEntry, simSec: number): void {
    if (entry.surfaceId === this.activeSurfaceId) return;
    if (!this.canOffloadSurfaceToWorker(entry.surfaceId)) return;
    entry.offloadGeneration++;
    const sharedTech = entry.engine.serializeSharedPlayer();
    this.bgWorkerBridge.registerBackgroundSurface(
      entry.surfaceId,
      entry.engine.serializeSurface(entry.surfaceId),
      entry.engine.solarOutput01,
      simSec,
      {
        unlockedTechs: sharedTech.unlockedTechs,
        ...(sharedTech.repeatableTechLevels
          ? { repeatableTechLevels: sharedTech.repeatableTechLevels }
          : {}),
      }
    );
  }

  /**
   * Hydrates a worker-produced pure `CapytorioSurfaceSnapshot` back onto a main-thread engine.
   * Because `hydrateSurface()` touches strictly surface-local fields, player-global state
   * (pocket inventory, research, blueprints, equipment, weapon loadout, sandbox flags) is
   * preserved structurally without any snapshot/restore workaround.
   */
  private applyWorkerStatePreservingSharedPlayerState(
    entry: SurfaceEntry,
    workerSurface: CapytorioSurfaceSnapshot,
    expectedTopologyRev?: number
  ): void {
    const target = entry.engine;
    if (expectedTopologyRev !== undefined && target.topologyRevision !== expectedTopologyRev) {
      return;
    }
    const prevPlanet = getActiveCapytorioPlanet();
    const prevMapGen = getActiveCapytorioMapGen();
    const switchedKernel = VALID_PLANET_IDS.has(entry.surfaceId) && Boolean(workerSurface.mapGen);
    try {
      if (switchedKernel && workerSurface.mapGen) {
        setActiveCapytorioMapGen(workerSurface.mapGen, entry.surfaceId as CapytorioPlanetId);
      }
      target.hydrateSurface({ ...workerSurface, surfaceId: entry.surfaceId });
    } finally {
      if (switchedKernel && entry.surfaceId !== this.activeSurfaceId) {
        setActiveCapytorioMapGen(prevMapGen, prevPlanet);
      }
    }
  }

  /** Pulls every worker-hosted surface back onto its authoritative main-thread engine. */
  private recallOffloadedSurfaces(): void {
    for (let i = 0; i < this.surfaceList.length; i++) {
      const entry = this.surfaceList[i];
      if (!this.bgWorkerBridge.isSurfaceOffloaded(entry.surfaceId)) continue;
      const surfaceId = entry.surfaceId;
      const expectedGen = ++entry.offloadGeneration;
      const cached = this.bgWorkerBridge.getLatestSnapshot(surfaceId);
      if (cached && cached.lastSteppedSimSec >= entry.lastSteppedSimSec) {
        this.applyWorkerStatePreservingSharedPlayerState(entry, cached.state);
        entry.lastSteppedSimSec = cached.lastSteppedSimSec;
      }
      const revAfterSync = entry.engine.topologyRevision;
      void this.bgWorkerBridge.extractSurfaceAsync(surfaceId).then((workerState) => {
        if (
          workerState &&
          this.surfaces.get(surfaceId) === entry &&
          entry.offloadGeneration === expectedGen &&
          !this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)
        ) {
          this.applyWorkerStatePreservingSharedPlayerState(entry, workerState, revAfterSync);
          entry.lastSteppedSimSec = Math.max(entry.lastSteppedSimSec, this.universeSimSec);
        }
      });
    }
  }

  /** Releases every worker-hosted surface (used before a full universe rehydrate or reset). */
  private releaseAllOffloadedSurfaces(): void {
    for (const entry of this.surfaceList) {
      if (this.bgWorkerBridge.isSurfaceOffloaded(entry.surfaceId)) {
        entry.offloadGeneration++;
        this.bgWorkerBridge.unregisterBackgroundSurface(entry.surfaceId);
      }
    }
  }

  /**
   * Resets the entire multi-planet universe back to a single clean planetary surface:
   * - Unregisters & terminates all offloaded background worker surfaces (zero stale checkpoints)
   * - Disposes and removes every other planetary surface (e.g. Lava/Zappy/Swamp/Penguin Worlds)
   *   and every Space Platform surface
   * - Resets `spacePlatformEngine`, `visitedPlanets`, and universe simulation clocks
   */
  public resetUniverseToSingleSurface(
    preferredSurfaceId?: CapytorioPlanetId
  ): CapytorioFactoryEngine {
    this.releaseAllOffloadedSurfaces();
    this.bgWorkerBridge.dispose();

    let keepId: CapytorioPlanetId = 'capys_world';
    if (
      preferredSurfaceId &&
      VALID_PLANET_IDS.has(preferredSurfaceId) &&
      this.surfaces.has(preferredSurfaceId)
    ) {
      keepId = preferredSurfaceId;
    } else if (this.surfaces.has(this.physicalSurfaceId)) {
      keepId = this.physicalSurfaceId;
    } else if (this.surfaces.has('capys_world')) {
      keepId = 'capys_world';
    } else {
      for (let i = 0; i < this.surfaceList.length; i++) {
        const sid = this.surfaceList[i].surfaceId;
        if (VALID_PLANET_IDS.has(sid)) {
          keepId = sid as CapytorioPlanetId;
          break;
        }
      }
    }

    const keepEntry = this.surfaces.get(keepId) ?? this.surfaceList[0];
    if (!keepEntry) {
      throw new Error('CapytorioUniverseManager has no registered surfaces');
    }

    for (const [sid, entry] of this.surfaces.entries()) {
      if (sid !== keepEntry.surfaceId) {
        entry.engine.dispose();
        this.surfaces.delete(sid);
      }
    }
    this.surfaceList.length = 0;
    this.surfaceList.push(keepEntry);
    keepEntry.backgroundAccumSec = 0;
    keepEntry.lastSteppedSimSec = 0;
    keepEntry.offloadGeneration++;

    const resolvedKeepId = VALID_PLANET_IDS.has(keepEntry.surfaceId)
      ? (keepEntry.surfaceId as CapytorioPlanetId)
      : 'capys_world';
    this.activeSurfaceId = keepEntry.surfaceId;
    this.physicalSurfaceId = resolvedKeepId;
    this.hydratedViewedSurfaceId = keepEntry.surfaceId;
    this.hydratedRemoteViewActive = false;

    this.visitedPlanets.clear();
    this.visitedPlanets.add(resolvedKeepId);
    keepEntry.engine.visitedPlanets.clear();
    keepEntry.engine.visitedPlanets.add(resolvedKeepId);

    this.spacePlatformEngine?.reset();
    this.stashedSpacePlatforms = null;
    this.universeSimSec = 0;
    this.workerBgAccumSec = 0;

    return keepEntry.engine;
  }

  public unregisterSurface(surfaceId: CapytorioSurfaceId): boolean {
    const existing = this.surfaces.get(surfaceId);
    if (!existing) return false;
    if (this.surfaces.size <= 1) return false;
    if (this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
      this.bgWorkerBridge.unregisterBackgroundSurface(surfaceId);
    }
    this.surfaces.delete(surfaceId);
    const idx = this.surfaceList.indexOf(existing);
    if (idx >= 0) {
      this.surfaceList.splice(idx, 1);
    }
    if (this.activeSurfaceId === surfaceId) {
      const next = this.surfaceList[0]?.surfaceId;
      if (next) this.activeSurfaceId = next;
    }
    if (this.physicalSurfaceId === surfaceId) {
      if (this.surfaces.has('capys_world')) {
        this.physicalSurfaceId = 'capys_world';
      } else {
        for (let i = 0; i < this.surfaceList.length; i++) {
          const sid = this.surfaceList[i].surfaceId;
          if (VALID_PLANET_IDS.has(sid)) {
            this.physicalSurfaceId = sid as CapytorioPlanetId;
            break;
          }
        }
      }
    }
    return true;
  }

  public listSurfaces(): CapytorioSurfaceId[] {
    return Array.from(this.surfaces.keys());
  }

  public getActiveSurfaceId(): CapytorioSurfaceId {
    return this.activeSurfaceId;
  }

  public getActiveEngine(): CapytorioFactoryEngine {
    const active = this.surfaces.get(this.activeSurfaceId);
    if (active) return active.engine;
    const first = this.surfaces.values().next().value as SurfaceEntry | undefined;
    if (!first) {
      throw new Error('CapytorioUniverseManager has no registered surfaces');
    }
    this.activeSurfaceId = first.surfaceId;
    return first.engine;
  }

  public getSurfaceEngine(surfaceId: CapytorioSurfaceId): CapytorioFactoryEngine | null {
    return this.surfaces.get(surfaceId)?.engine ?? null;
  }

  public getSurfaceProperties(
    surfaceId: CapytorioSurfaceId = this.activeSurfaceId
  ): CapytorioSurfaceProperties {
    const existing = this.surfaces.get(surfaceId);
    if (existing) return existing.properties;
    return resolveCapytorioSurfaceProperties(surfaceId, CAPYTORIO_PLANET_CATALOG);
  }

  public updateSurfaceProperties(
    surfaceId: CapytorioSurfaceId,
    patch: Partial<CapytorioSurfaceProperties>
  ): void {
    const entry = this.surfaces.get(surfaceId);
    if (!entry) return;
    entry.properties = { ...entry.properties, ...patch };
    entry.engine.surfaceProperties = entry.properties;
    if (surfaceId.startsWith('space_platform')) {
      entry.engine.solarOutput01 = entry.properties.solarPowerInSpacePct / 100;
    }
    entry.engine.markPowerDirty();
  }

  public setSurfaceSolarPowerPct(
    surfaceId: CapytorioSurfaceId,
    solarPowerPct: number
  ): void {
    const entry = this.surfaces.get(surfaceId);
    if (!entry) return;
    const isSpacePlatform = surfaceId.startsWith('space_platform');
    const clamped = Number.isFinite(solarPowerPct)
      ? Math.max(1, Math.min(1000, solarPowerPct))
      : isSpacePlatform
        ? 300
        : 100;
    if (isSpacePlatform) {
      if (
        Math.abs(entry.properties.solarPowerInSpacePct - clamped) <= 1e-4 &&
        Math.abs(entry.properties.solarPowerOnSurfacePct - clamped) <= 1e-4
      ) {
        entry.engine.solarOutput01 = clamped / 100;
        return;
      }
      if (Object.isFrozen(entry.properties)) {
        entry.properties = { ...entry.properties };
      }
      const mutableProps = entry.properties as {
        solarPowerInSpacePct: number;
        solarPowerOnSurfacePct: number;
      };
      mutableProps.solarPowerInSpacePct = clamped;
      mutableProps.solarPowerOnSurfacePct = clamped;
      entry.engine.surfaceProperties = entry.properties;
      entry.engine.solarOutput01 = clamped / 100;
      entry.engine.markPowerDirty();
      return;
    }
    if (Math.abs(entry.properties.solarPowerOnSurfacePct - clamped) <= 1e-4) {
      return;
    }
    if (Object.isFrozen(entry.properties)) {
      entry.properties = { ...entry.properties };
    }
    const mutableProps = entry.properties as {
      solarPowerOnSurfacePct: number;
    };
    mutableProps.solarPowerOnSurfacePct = clamped;
    entry.engine.surfaceProperties = entry.properties;
    entry.engine.markPowerDirty();
  }

  public markPlanetVisited(planetId: CapytorioPlanetId): void {
    if (!VALID_PLANET_IDS.has(planetId)) return;
    this.visitedPlanets.add(planetId);
    for (const entry of this.surfaces.values()) {
      entry.engine.visitedPlanets.add(planetId);
    }
  }

  public getVisitedPlanets(): CapytorioPlanetId[] {
    return Array.from(this.visitedPlanets);
  }

  public syncSharedResearchFrom(sourceEngine: CapytorioFactoryEngine): void {
    for (const pid of sourceEngine.visitedPlanets) {
      if (VALID_PLANET_IDS.has(pid)) {
        this.visitedPlanets.add(pid);
      }
    }
    for (const entry of this.surfaces.values()) {
      const target = entry.engine;
      if (target === sourceEngine) continue;
      for (const techId of sourceEngine.unlockedTechs) {
        target.unlockedTechs.add(techId);
      }
      const sourceLabPacks = sourceEngine.getLabAvailableSciencePacks();
      for (let i = 0; i < sourceLabPacks.length; i++) {
        target.recordLabSciencePackProvided(sourceLabPacks[i]);
      }
      for (const [k, v] of Object.entries(sourceEngine.triggerProgress)) {
        target.triggerProgress[k] = Math.max(target.triggerProgress[k] ?? 0, v);
      }
      for (const pid of this.visitedPlanets) {
        target.visitedPlanets.add(pid);
      }
      target.copySharedPlayerStateFrom(sourceEngine);
      target.freeBuildMode = sourceEngine.freeBuildMode;
      target.beltEndSpillEnabled = sourceEngine.beltEndSpillEnabled;
      target.setPeacefulSausageDogs(sourceEngine.peacefulSausageDogs);
      target.setMaxSausageDogLength(sourceEngine.maxSausageDogLength);
    }
  }

  public switchActiveSurface(surfaceId: CapytorioSurfaceId): boolean {
    if (!this.surfaces.has(surfaceId)) return false;
    const prevId = this.activeSurfaceId;
    if (prevId === surfaceId) return true;
    const prevEntry = this.surfaces.get(prevId);
    const nextEntry = this.surfaces.get(surfaceId);
    this.activeSurfaceId = surfaceId;

    if (prevEntry && nextEntry) {
      nextEntry.engine.copySharedPlayerStateFrom(prevEntry.engine);
    }
    if (prevEntry) {
      prevEntry.cachedSnapshot = undefined;
      prevEntry.cachedSnapshotWorkerSec = undefined;
      this.tryOffloadSurfaceToWorker(prevEntry, prevEntry.lastSteppedSimSec);
    }
    if (nextEntry) {
      nextEntry.cachedSnapshot = undefined;
      nextEntry.cachedSnapshotWorkerSec = undefined;
    }
    if (nextEntry && this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
      const expectedGen = ++nextEntry.offloadGeneration;
      const cached = this.bgWorkerBridge.getLatestSnapshot(surfaceId);
      if (cached && cached.lastSteppedSimSec >= nextEntry.lastSteppedSimSec) {
        this.applyWorkerStatePreservingSharedPlayerState(nextEntry, cached.state);
        nextEntry.lastSteppedSimSec = cached.lastSteppedSimSec;
      }
      const revAfterSync = nextEntry.engine.topologyRevision;
      void this.bgWorkerBridge.extractSurfaceAsync(surfaceId).then((workerState) => {
        if (
          workerState &&
          this.surfaces.get(surfaceId) === nextEntry &&
          nextEntry.offloadGeneration === expectedGen &&
          !this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)
        ) {
          this.applyWorkerStatePreservingSharedPlayerState(nextEntry, workerState, revAfterSync);
          nextEntry.lastSteppedSimSec = Math.max(nextEntry.lastSteppedSimSec, this.universeSimSec);
        }
      });
    }
    return true;
  }

  public async switchActiveSurfaceAsync(surfaceId: CapytorioSurfaceId): Promise<boolean> {
    if (!this.surfaces.has(surfaceId)) return false;
    const prevId = this.activeSurfaceId;
    if (prevId === surfaceId) return true;
    const prevEntry = this.surfaces.get(prevId);
    const nextEntry = this.surfaces.get(surfaceId);
    this.activeSurfaceId = surfaceId;

    if (prevEntry && nextEntry) {
      nextEntry.engine.copySharedPlayerStateFrom(prevEntry.engine);
    }
    if (prevEntry) {
      prevEntry.cachedSnapshot = undefined;
      prevEntry.cachedSnapshotWorkerSec = undefined;
    }
    if (nextEntry) {
      nextEntry.cachedSnapshot = undefined;
      nextEntry.cachedSnapshotWorkerSec = undefined;
    }
    if (nextEntry && this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
      const expectedGen = ++nextEntry.offloadGeneration;
      const workerState = await this.bgWorkerBridge.extractSurfaceAsync(surfaceId);
      if (
        workerState &&
        this.surfaces.get(surfaceId) === nextEntry &&
        nextEntry.offloadGeneration === expectedGen &&
        !this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)
      ) {
        this.applyWorkerStatePreservingSharedPlayerState(nextEntry, workerState);
        nextEntry.lastSteppedSimSec = Math.max(nextEntry.lastSteppedSimSec, this.universeSimSec);
      }
    }
    if (prevEntry) {
      this.tryOffloadSurfaceToWorker(prevEntry, prevEntry.lastSteppedSimSec);
    }
    return true;
  }

  public getUpsTelemetry(): CapytorioUpsTelemetry {
    return this.upsScheduler.getTelemetry();
  }

  public getOffThreadBackgroundSurfaceCount(): number {
    return this.bgWorkerBridge.getOffloadedCount();
  }

  public listSurfaceSummaries(): CapytorioSurfaceSummary[] {
    const out: CapytorioSurfaceSummary[] = [];
    for (const entry of this.surfaces.values()) {
      const bgSummary =
        entry.surfaceId !== this.activeSurfaceId
          ? this.bgWorkerBridge.getCachedSummary(entry.surfaceId)
          : null;
      out.push({
        surfaceId: entry.surfaceId,
        properties: entry.properties,
        machineCount: bgSummary ? bgSummary.machineCount : entry.engine.machines.size,
        powerSupplyMw: bgSummary ? bgSummary.powerSupplyMw : entry.engine.powerSupplyMw,
        powerDemandMw: bgSummary ? bgSummary.powerDemandMw : entry.engine.powerDemandMw,
        isActive: entry.surfaceId === this.activeSurfaceId,
        lastSteppedSimSec: bgSummary ? bgSummary.lastSteppedSimSec : entry.lastSteppedSimSec,
      });
    }
    return out;
  }

  public getSurfaceStatsHistorySnapshot(
    surfaceId?: CapytorioSurfaceId | null,
    windowId: import('../networks/CapytorioStatsHistory').CapytorioStatsWindowId = '1m'
  ): import('../networks/CapytorioStatsHistory').CapytorioStatsHistorySnapshot | null {
    const targetId = surfaceId ?? this.activeSurfaceId;
    const entry = this.surfaces.get(targetId) ?? this.surfaces.get(this.activeSurfaceId);
    return entry ? entry.engine.getStatsHistorySnapshot(windowId) : null;
  }

  /**
   * Decoupled fixed-60-UPS time-budgeted frame advance for live 60 FPS gameplay.
   * Executes fixed `1/60 s` ticks within the frame CPU budget so display FPS stays
   * responsive under megabase saturation while UPS scales down smoothly.
   */
  public stepFixedUps(
    frameDtSec: number,
    simSpeedMultiplier: number = 1,
    callbacks?: CapytorioStepCallbacks,
    nowMs?: () => number
  ): number {
    const safeWallDt = Math.max(0, Math.min(0.25, Number.isFinite(frameDtSec) ? frameDtSec : 0));
    if (safeWallDt <= 0) return 0;

    const activeEntry = this.surfaces.get(this.activeSurfaceId);
    let ticksExecuted = 0;

    if (activeEntry) {
      ticksExecuted = this.upsScheduler.stepFrame(
        safeWallDt,
        simSpeedMultiplier,
        (fixedDt) => {
          this.universeSimSec += fixedDt;
          profSubStart('capy_sim_active');
          this.stepSurfaceEntry(activeEntry, fixedDt, callbacks);
          profSubEnd('capy_sim_active');
        },
        nowMs
      );
    }

    const bgStepDt = activeEntry
      ? ticksExecuted * this.upsScheduler.getFixedStepSec()
      : safeWallDt * Math.max(0, Math.min(8, simSpeedMultiplier));
    if (bgStepDt > 0) {
      this.stepInactiveSurfaces(bgStepDt, callbacks);
    }

    const upsTele = this.upsScheduler.getTelemetry();
    profGauge('surfaces', this.surfaces.size);
    profGauge('ups', upsTele.liveUps);
    return ticksExecuted;
  }

  /**
   * Direct deterministic step used by unit tests and offline headless catch-up.
   * Advances the active surface by `dt` and steps inactive surfaces at a deterministic
   * 5 Hz (0.2s) background catch-up cadence, including Space Platform propulsion/asteroids
   * and cross-surface orbital logistics.
   */
  public step(dt: number, callbacks?: CapytorioStepCallbacks): void {
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0));
    if (safeDt <= 0) return;
    this.universeSimSec += safeDt;
    profGauge('surfaces', this.surfaces.size);

    const activeEntry = this.surfaces.get(this.activeSurfaceId);
    if (activeEntry) {
      profSubStart('capy_sim_active');
      this.stepSurfaceEntry(activeEntry, safeDt, callbacks);
      profSubEnd('capy_sim_active');
    }

    this.stepInactiveSurfaces(safeDt, callbacks);
  }

  private stepInactiveSurfaces(
    safeDt: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    if (safeDt <= 0 || this.surfaces.size <= 1) return;

    // Once any Space Platform exists, every planet must run orbital logistics on the main thread
    if (
      this.bgWorkerBridge.getOffloadedCount() > 0 &&
      (this.spacePlatformEngine?.getPlatformCount() ?? 0) > 0
    ) {
      this.recallOffloadedSurfaces();
    }

    // Dispatch offloaded inactive planets to the dedicated Web Worker at 5 Hz
    if (this.bgWorkerBridge.getOffloadedCount() > 0) {
      this.workerBgAccumSec += safeDt;
      if (this.workerBgAccumSec >= CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC) {
        const steps = Math.min(
          5,
          Math.floor(this.workerBgAccumSec / CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC)
        );
        const stepDt = steps * CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC;
        this.workerBgAccumSec -= stepDt;
        this.bgWorkerBridge.dispatchBackgroundStep(stepDt, undefined, this.universeSimSec);
      }
    }

    // Deterministic main-thread catch-up for every inactive surface not hosted in the worker
    for (let i = 0; i < this.surfaceList.length; i++) {
      const entry = this.surfaceList[i];
      if (entry.surfaceId === this.activeSurfaceId) continue;
      if (this.bgWorkerBridge.isSurfaceOffloaded(entry.surfaceId)) continue;
      entry.backgroundAccumSec += safeDt;
      if (entry.backgroundAccumSec >= CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC) {
        const steps = Math.min(
          5,
          Math.floor(entry.backgroundAccumSec / CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC)
        );
        const stepDt = steps * CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC;
        entry.backgroundAccumSec -= stepDt;
        profSubStart('capy_sim_background');
        profSuspend();
        try {
          entry.engine.advanceBackgroundDaylight(stepDt);
          this.stepSurfaceEntry(entry, stepDt, callbacks);
        } finally {
          profResume();
        }
        profSubEnd('capy_sim_background');
      }
    }
  }

  /** Steps one surface: Space Platform propulsion/asteroids, factory sim, then orbital logistics. */
  private stepSurfaceEntry(
    entry: SurfaceEntry,
    stepDt: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    if (entry.surfaceId.startsWith('space_platform')) {
      this.spacePlatformEngine?.stepPlatform(
        entry.surfaceId,
        entry.engine,
        stepDt,
        this,
        callbacks
      );
    }

    entry.engine.step(stepDt, callbacks);

    entry.engine.orbitalLogistics?.stepSurfaceOrbitalLogistics(
      entry.surfaceId,
      entry.engine,
      this,
      this.spacePlatformEngine,
      stepDt,
      callbacks
    );

    entry.lastSteppedSimSec = this.universeSimSec;
  }

  public serializeActiveSurface(): CapytorioSaveEnvelope {
    return this.getActiveEngine().serialize();
  }

  /**
   * Serializes the entire multi-surface Capytorio universe into a greenfield
   * `CapytorioSaveEnvelope v1` separating `meta`, `universe`, `player` (owned once at root),
   * pure per-surface `surfaces[surfaceId]`, and optional `spacePlatforms`.
   */
  public serializeUniverse(options?: {
    physicalSurfaceId?: CapytorioPlanetId;
    viewedSurfaceId?: CapytorioSurfaceId;
    remoteViewActive?: boolean;
  }): CapytorioSaveEnvelope {
    // Resolve canonical physical planetary surface
    let resolvedPhysical: CapytorioPlanetId = this.physicalSurfaceId;
    const requestedPhysical = options?.physicalSurfaceId;
    if (
      requestedPhysical &&
      VALID_PLANET_IDS.has(requestedPhysical) &&
      this.surfaces.has(requestedPhysical)
    ) {
      resolvedPhysical = requestedPhysical;
    } else if (this.surfaces.has(this.physicalSurfaceId)) {
      resolvedPhysical = this.physicalSurfaceId;
    } else if (VALID_PLANET_IDS.has(this.activeSurfaceId) && this.surfaces.has(this.activeSurfaceId)) {
      resolvedPhysical = this.activeSurfaceId as CapytorioPlanetId;
    } else if (this.surfaces.has('capys_world')) {
      resolvedPhysical = 'capys_world';
    } else {
      for (let i = 0; i < this.surfaceList.length; i++) {
        const sid = this.surfaceList[i].surfaceId;
        if (VALID_PLANET_IDS.has(sid)) {
          resolvedPhysical = sid as CapytorioPlanetId;
          break;
        }
      }
    }

    const serializeSurfacePreferringWorker = (
      surfaceId: CapytorioSurfaceId,
      entry: SurfaceEntry
    ): CapytorioSurfaceSnapshot => {
      const isInactive = surfaceId !== this.activeSurfaceId;
      if (this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
        const cp = this.bgWorkerBridge.getLatestSnapshot(surfaceId);
        if (cp && cp.lastSteppedSimSec >= entry.lastSteppedSimSec) {
          if (
            isInactive &&
            entry.cachedSnapshot &&
            entry.cachedSnapshotWorkerSec === cp.lastSteppedSimSec &&
            entry.cachedSnapshotTopologyRev === entry.engine.topologyRevision
          ) {
            return entry.cachedSnapshot;
          }
          const snap: CapytorioSurfaceSnapshot = { ...cp.state, surfaceId };
          entry.surfaceEpoch = ++globalSurfaceEpoch;
          if (isInactive) {
            entry.cachedSnapshot = snap;
            entry.cachedSnapshotWorkerSec = cp.lastSteppedSimSec;
            entry.cachedSnapshotSteppedSec = entry.lastSteppedSimSec;
            entry.cachedSnapshotTopologyRev = entry.engine.topologyRevision;
            entry.cachedSnapshotMachineCount = entry.engine.machines.size;
            entry.cachedSnapshotSpilledCount = entry.engine.spilledItems.length;
          } else {
            entry.cachedSnapshot = undefined;
            entry.cachedSnapshotWorkerSec = undefined;
          }
          return snap;
        }
      }
      if (
        isInactive &&
        entry.cachedSnapshot &&
        entry.cachedSnapshotWorkerSec === undefined &&
        entry.cachedSnapshotTopologyRev === entry.engine.topologyRevision &&
        entry.cachedSnapshotSteppedSec === entry.lastSteppedSimSec &&
        entry.cachedSnapshotMachineCount === entry.engine.machines.size &&
        entry.cachedSnapshotSpilledCount === entry.engine.spilledItems.length
      ) {
        return entry.cachedSnapshot;
      }
      const snap = entry.engine.serializeSurface(surfaceId);
      entry.surfaceEpoch = ++globalSurfaceEpoch;
      if (isInactive) {
        entry.cachedSnapshot = snap;
        entry.cachedSnapshotWorkerSec = undefined;
        entry.cachedSnapshotSteppedSec = entry.lastSteppedSimSec;
        entry.cachedSnapshotTopologyRev = entry.engine.topologyRevision;
        entry.cachedSnapshotMachineCount = entry.engine.machines.size;
        entry.cachedSnapshotSpilledCount = entry.engine.spilledItems.length;
      } else {
        entry.cachedSnapshot = undefined;
        entry.cachedSnapshotWorkerSec = undefined;
      }
      return snap;
    };

    const surfacesOut: Record<string, CapytorioSurfaceSnapshot> = {};
    const surfaceEpochsOut: Record<string, number> = {};
    for (const [surfaceId, entry] of this.surfaces.entries()) {
      surfacesOut[surfaceId] = serializeSurfacePreferringWorker(surfaceId, entry);
      surfaceEpochsOut[surfaceId] = entry.surfaceEpoch;
    }

    const playerSourceEngine =
      this.surfaces.get(resolvedPhysical)?.engine ?? this.getActiveEngine();
    const playerOut = playerSourceEngine.serializeSharedPlayer();

    const viewedId: CapytorioSurfaceId = options?.viewedSurfaceId ?? this.activeSurfaceId;
    const isRemote = Boolean(options?.remoteViewActive || viewedId !== resolvedPhysical);
    const universeOut: CapytorioUniverseMetadata = {
      activeSurfaceId: resolvedPhysical,
      physicalSurfaceId: resolvedPhysical,
      ...(isRemote && this.surfaces.has(viewedId)
        ? { viewedSurfaceId: viewedId, remoteViewActive: true }
        : {}),
      visitedPlanets: Array.from(this.visitedPlanets),
    };

    const serializedPlatforms =
      this.spacePlatformEngine?.serialize() ?? this.stashedSpacePlatforms ?? undefined;
    const spacePlatformsOut =
      serializedPlatforms && serializedPlatforms.length > 0 ? serializedPlatforms : undefined;

    const envelope: CapytorioSaveEnvelope = {
      format: CAPYTORIO_SAVE_ENVELOPE_FORMAT,
      schemaVersion: CAPYTORIO_SAVE_ENVELOPE_VERSION,
      meta: buildCapytorioSaveEnvelopeMeta(surfacesOut, spacePlatformsOut, universeOut),
      universe: universeOut,
      player: playerOut,
      surfaces: surfacesOut,
      ...(spacePlatformsOut ? { spacePlatforms: spacePlatformsOut } : {}),
    };
    Object.defineProperty(envelope, '__capySurfaceEpochs', {
      value: surfaceEpochsOut,
      enumerable: false,
      configurable: true,
    });
    return envelope;
  }

  /**
   * Hydrates a greenfield `CapytorioSaveEnvelope v1` multi-surface save.
   * CRITICAL ORDERING: Hydrates `spacePlatforms` BEFORE hydrating any `space_platform_*`
   * surface engines so `canFootprintFit()` sees the saved `space_platform_foundation` tiles.
   */
  public hydrateUniverse(
    raw: CapytorioSaveEnvelope,
    createSurfaceEngine: CapytorioSurfaceEngineFactoryFn
  ): void {
    if (!isCapytorioSaveEnvelope(raw)) return;

    // 1. Hydrate visitedPlanets
    this.visitedPlanets.clear();
    this.visitedPlanets.add('capys_world');
    if (Array.isArray(raw.universe.visitedPlanets)) {
      for (let i = 0; i < raw.universe.visitedPlanets.length; i++) {
        const pid = raw.universe.visitedPlanets[i];
        if (VALID_PLANET_IDS.has(pid)) {
          this.visitedPlanets.add(pid);
        }
      }
    }

    // 2. Hydrate Space Platform metadata & foundation tile decks FIRST (or stash until lazy space tier attaches)
    if (this.spacePlatformEngine) {
      this.spacePlatformEngine.hydrate(raw.spacePlatforms);
      this.stashedSpacePlatforms = null;
    } else if (Array.isArray(raw.spacePlatforms) && raw.spacePlatforms.length > 0) {
      this.stashedSpacePlatforms = raw.spacePlatforms;
    } else {
      this.stashedSpacePlatforms = null;
    }

    const resolvePropsFor = (sid: CapytorioSurfaceId): CapytorioSurfaceProperties => {
      if (sid.startsWith('space_platform')) {
        const plat = this.spacePlatformEngine?.getPlatform(sid);
        if (plat) {
          return createSpacePlatformSurfaceProperties(sid, plat.name, plat.solarPowerPct);
        }
      }
      return resolveCapytorioSurfaceProperties(sid, CAPYTORIO_PLANET_CATALOG);
    };

    const surfaceEntries = Object.entries(raw.surfaces);
    if (surfaceEntries.length === 0) return;

    // 3. Determine primary physical planetary surface
    let primarySurfaceId: CapytorioSurfaceId = raw.universe.physicalSurfaceId;
    if (!raw.surfaces[primarySurfaceId]) {
      if (raw.surfaces[raw.universe.activeSurfaceId]) {
        primarySurfaceId = raw.universe.activeSurfaceId;
      } else if (raw.surfaces.capys_world) {
        primarySurfaceId = 'capys_world';
      } else {
        primarySurfaceId = surfaceEntries[0][0];
      }
    }
    if (VALID_PLANET_IDS.has(primarySurfaceId)) {
      this.visitedPlanets.add(primarySurfaceId as CapytorioPlanetId);
    }

    const existingPrimary = this.getActiveEngine();
    this.releaseAllOffloadedSurfaces();
    this.surfaces.clear();
    this.surfaceList.length = 0;

    // 4. Hydrate primary surface + shared player state into reused primary engine
    const primaryProps = resolvePropsFor(primarySurfaceId);
    existingPrimary.surfaceId = primarySurfaceId;
    existingPrimary.surfaceProperties = primaryProps;
    if (this.spacePlatformEngine) {
      existingPrimary.spacePlatformEngine = this.spacePlatformEngine;
    }
    const visitedArray = Array.from(this.visitedPlanets);
    existingPrimary.hydrateSharedPlayer(raw.player, visitedArray);
    existingPrimary.hydrateSurface({ ...raw.surfaces[primarySurfaceId], surfaceId: primarySurfaceId });
    for (const pid of this.visitedPlanets) {
      existingPrimary.visitedPlanets.add(pid);
    }
    this.registerSurface(primarySurfaceId, existingPrimary, true, primaryProps);

    // 5. Hydrate all secondary surfaces while preserving primary surface's global terrain kernel
    const prevPlanet = getActiveCapytorioPlanet();
    const prevMapGen = getActiveCapytorioMapGen();
    try {
      for (let i = 0; i < surfaceEntries.length; i++) {
        const [sid, surfaceSnap] = surfaceEntries[i];
        if (!surfaceSnap || typeof surfaceSnap !== 'object' || sid === primarySurfaceId) continue;
        if (!Array.isArray(surfaceSnap.machines)) continue;
        if (VALID_PLANET_IDS.has(sid)) {
          this.visitedPlanets.add(sid as CapytorioPlanetId);
          if (surfaceSnap.mapGen) {
            setActiveCapytorioMapGen(surfaceSnap.mapGen, sid as CapytorioPlanetId);
          }
        }
        const props = resolvePropsFor(sid);
        const childEngine = createSurfaceEngine(sid, props, null);
        childEngine.surfaceId = sid;
        childEngine.surfaceProperties = props;
        if (this.spacePlatformEngine) {
          childEngine.spacePlatformEngine = this.spacePlatformEngine;
        }
        childEngine.hydrateSurface({ ...surfaceSnap, surfaceId: sid });
        this.registerSurface(sid, childEngine, false, props);
      }

      // 6. Ensure every hydrated Space Platform has a registered engine even if `surfaces` omitted it
      if (this.spacePlatformEngine) {
        const plats = this.spacePlatformEngine.listPlatforms();
        for (let i = 0; i < plats.length; i++) {
          const plat = plats[i];
          if (this.surfaces.has(plat.surfaceId)) continue;
          const props = createSpacePlatformSurfaceProperties(
            plat.surfaceId,
            plat.name,
            plat.solarPowerPct
          );
          const platEngine = createSurfaceEngine(plat.surfaceId, props, null);
          this.registerSurface(plat.surfaceId, platEngine, false, props);
        }
      }
    } finally {
      setActiveCapytorioMapGen(prevMapGen, prevPlanet);
    }

    // 7. Resolve canonical physicalSurfaceId, activeSurfaceId, and Remote View state
    let resolvedPhysical: CapytorioPlanetId = 'capys_world';
    if (
      VALID_PLANET_IDS.has(raw.universe.physicalSurfaceId) &&
      this.surfaces.has(raw.universe.physicalSurfaceId)
    ) {
      resolvedPhysical = raw.universe.physicalSurfaceId;
    } else if (VALID_PLANET_IDS.has(primarySurfaceId)) {
      resolvedPhysical = primarySurfaceId as CapytorioPlanetId;
    } else if (this.surfaces.has('capys_world')) {
      resolvedPhysical = 'capys_world';
    } else {
      for (let i = 0; i < this.surfaceList.length; i++) {
        const sid = this.surfaceList[i].surfaceId;
        if (VALID_PLANET_IDS.has(sid)) {
          resolvedPhysical = sid as CapytorioPlanetId;
          break;
        }
      }
    }
    this.physicalSurfaceId = resolvedPhysical;
    if (this.surfaces.has(resolvedPhysical)) {
      this.activeSurfaceId = resolvedPhysical;
      if (this.bgWorkerBridge.isSurfaceOffloaded(resolvedPhysical)) {
        this.bgWorkerBridge.unregisterBackgroundSurface(resolvedPhysical);
      }
    }

    const viewedRaw = raw.universe.viewedSurfaceId;
    let resolvedViewed: CapytorioSurfaceId = resolvedPhysical;
    let resolvedRemote = false;
    if (typeof viewedRaw === 'string' && this.surfaces.has(viewedRaw)) {
      resolvedViewed = viewedRaw;
      resolvedRemote = Boolean(raw.universe.remoteViewActive || resolvedViewed !== resolvedPhysical);
    } else if (
      typeof raw.universe.activeSurfaceId === 'string' &&
      raw.universe.activeSurfaceId.startsWith('space_platform') &&
      this.surfaces.has(raw.universe.activeSurfaceId)
    ) {
      resolvedViewed = raw.universe.activeSurfaceId;
      resolvedRemote = true;
    } else {
      resolvedViewed = resolvedPhysical;
      resolvedRemote = Boolean(raw.universe.remoteViewActive);
    }
    this.hydratedViewedSurfaceId = resolvedViewed;
    this.hydratedRemoteViewActive = resolvedRemote;

    // 8. Sync shared player state across all surfaces & restore global terrain kernel
    const physicalEngine = this.surfaces.get(resolvedPhysical)?.engine ?? existingPrimary;
    if (physicalEngine !== existingPrimary) {
      physicalEngine.hydrateSharedPlayer(raw.player, Array.from(this.visitedPlanets));
      setActiveCapytorioMapGen(physicalEngine.getMapGenConfig(), resolvedPhysical);
    }
    this.syncSharedResearchFrom(physicalEngine);
  }

  public dispose(): void {
    this.bgWorkerBridge.dispose();
    for (const entry of this.surfaces.values()) {
      entry.engine.dispose();
    }
  }
}
