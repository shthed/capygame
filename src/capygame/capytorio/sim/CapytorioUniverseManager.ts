import { CAPYTORIO_PLANET_CATALOG } from '../core/CapytorioData';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import { profGauge, profResume, profSubEnd, profSubStart, profSuspend } from '../../engine/gpu/ProfilerHooks';
import type {
  CapytorioFactoryEngine,
  CapytorioSerializedState,
  CapytorioStepCallbacks,
} from './CapytorioFactoryEngine';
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
  'nauvis',
  'vulcanus',
  'gleba',
  'fulgora',
  'aquilo',
]);

interface SurfaceEntry {
  surfaceId: CapytorioSurfaceId;
  properties: CapytorioSurfaceProperties;
  engine: CapytorioFactoryEngine;
  backgroundAccumSec: number;
  lastSteppedSimSec: number;
  offloadGeneration: number;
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
  private activeSurfaceId: CapytorioSurfaceId = 'nauvis';
  private physicalSurfaceId: CapytorioPlanetId = 'nauvis';
  private hydratedViewedSurfaceId: CapytorioSurfaceId = 'nauvis';
  private hydratedRemoteViewActive = false;
  private universeSimSec = 0;
  public spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null = null;
  private stashedSpacePlatforms: CapytorioSerializedState['spacePlatforms'] | null = null;
  public readonly visitedPlanets = new Set<CapytorioPlanetId>(['nauvis']);
  private workerBgAccumSec = 0;
  private backgroundCheckpointVersion = 0;
  public readonly upsScheduler = new CapytorioUpsScheduler(CAPYTORIO_FIXED_UPS_TARGET);
  private readonly bgWorkerBridge: CapytorioBackgroundSimBridge;

  public constructor(
    primaryEngine: CapytorioFactoryEngine,
    primarySurfaceId: CapytorioSurfaceId = 'nauvis',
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
      engine.sausageDogsEnabled = surfaceId === 'nauvis';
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
    this.bgWorkerBridge.registerBackgroundSurface(
      entry.surfaceId,
      entry.engine.serialize(),
      entry.engine.solarOutput01,
      simSec
    );
  }

  /**
   * Hydrates a worker-produced snapshot back onto a main-thread engine while preserving
   * player-shared state (pocket inventory, unlocked techs, triggers, visited planets,
   * sandbox flags) and guarding against overwriting edits made after switching back.
   */
  private applyWorkerStatePreservingSharedPlayerState(
    entry: SurfaceEntry,
    workerState: CapytorioSerializedState,
    expectedTopologyRev?: number
  ): void {
    const target = entry.engine;
    if (expectedTopologyRev !== undefined && target.topologyRevision !== expectedTopologyRev) {
      return;
    }
    const savedPocket = target.exportPocketItemsSnapshot();
    const savedSharedPlayer = target.exportSharedPlayerStateSnapshot();
    const savedTechs = new Set(target.unlockedTechs);
    const savedTriggers: Record<string, number> = { ...target.triggerProgress };
    const savedVisited = new Set(this.visitedPlanets);
    for (const pid of target.visitedPlanets) savedVisited.add(pid);
    const savedFreeBuild = target.freeBuildMode;
    const savedBeltSpill = target.beltEndSpillEnabled;
    const savedPeaceful = target.peacefulSausageDogs;
    const savedMaxDogLen = target.maxSausageDogLength;

    const prevPlanet = getActiveCapytorioPlanet();
    const prevMapGen = getActiveCapytorioMapGen();
    const switchedKernel = VALID_PLANET_IDS.has(entry.surfaceId);
    try {
      if (switchedKernel) {
        setActiveCapytorioMapGen(workerState.mapGen, entry.surfaceId as CapytorioPlanetId);
      }
      target.hydrate(workerState);
    } finally {
      if (switchedKernel && entry.surfaceId !== this.activeSurfaceId) {
        setActiveCapytorioMapGen(prevMapGen, prevPlanet);
      }
    }

    // Restore player-owned pocket inventory & union shared research/progress
    target.replacePocketItems(savedPocket);
    for (const techId of savedTechs) {
      target.unlockedTechs.add(techId);
    }
    for (const [k, v] of Object.entries(savedTriggers)) {
      target.triggerProgress[k] = Math.max(target.triggerProgress[k] ?? 0, v);
    }
    for (const pid of savedVisited) {
      if (VALID_PLANET_IDS.has(pid)) {
        target.visitedPlanets.add(pid);
        this.visitedPlanets.add(pid);
      }
    }
    target.applySharedPlayerStateSnapshot(savedSharedPlayer);
    target.freeBuildMode = savedFreeBuild;
    target.beltEndSpillEnabled = savedBeltSpill;
    target.setPeacefulSausageDogs(savedPeaceful);
    target.setMaxSausageDogLength(savedMaxDogLen);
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

  /** Releases every worker-hosted surface (used before a full universe rehydrate). */
  private releaseAllOffloadedSurfaces(): void {
    for (const entry of this.surfaceList) {
      if (this.bgWorkerBridge.isSurfaceOffloaded(entry.surfaceId)) {
        entry.offloadGeneration++;
        this.bgWorkerBridge.unregisterBackgroundSurface(entry.surfaceId);
      }
    }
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
      if (this.surfaces.has('nauvis')) {
        this.physicalSurfaceId = 'nauvis';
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
  }

  public setSurfaceSolarPowerPct(
    surfaceId: CapytorioSurfaceId,
    solarPowerPct: number
  ): void {
    const entry = this.surfaces.get(surfaceId);
    if (!entry) return;
    const clamped = Number.isFinite(solarPowerPct)
      ? Math.max(10, Math.min(1000, solarPowerPct))
      : 300;
    if (
      Math.abs(entry.properties.solarPowerInSpacePct - clamped) <= 1e-4 &&
      Math.abs(entry.properties.solarPowerOnSurfacePct - clamped) <= 1e-4
    ) {
      if (surfaceId.startsWith('space_platform')) {
        entry.engine.solarOutput01 = clamped / 100;
      }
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
    if (surfaceId.startsWith('space_platform')) {
      entry.engine.solarOutput01 = clamped / 100;
    }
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
      this.tryOffloadSurfaceToWorker(prevEntry, prevEntry.lastSteppedSimSec);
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
      this.stepInactiveSurfaces(bgStepDt, activeEntry?.engine.solarOutput01 ?? 1.0, callbacks);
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

    this.stepInactiveSurfaces(safeDt, activeEntry?.engine.solarOutput01 ?? 1.0, callbacks);
  }

  private stepInactiveSurfaces(
    safeDt: number,
    solarOutput01: number,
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
        this.bgWorkerBridge.dispatchBackgroundStep(stepDt, solarOutput01, this.universeSimSec);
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

  public serializeActiveSurface(): CapytorioSerializedState {
    const serialized = this.getActiveEngine().serialize();
    serialized.activeSurfaceId = this.activeSurfaceId;
    return serialized;
  }

  /**
   * Full v7 multi-surface serializer preserving 100% backward compatibility with
   * single-surface v7 readers by storing the physical planetary surface at the root
   * and secondary surfaces / Space Platforms / Remote View state in strictly optional fields.
   */
  public serializeUniverse(options?: {
    physicalSurfaceId?: CapytorioPlanetId;
    viewedSurfaceId?: CapytorioSurfaceId;
    remoteViewActive?: boolean;
  }): CapytorioSerializedState {
    // Resolve canonical physical planetary surface as root so pocketItems & factory metrics are never stranded
    let rootSurfaceId: CapytorioSurfaceId = this.activeSurfaceId;
    const requestedPhysical = options?.physicalSurfaceId;
    if (
      requestedPhysical &&
      VALID_PLANET_IDS.has(requestedPhysical) &&
      this.surfaces.has(requestedPhysical)
    ) {
      rootSurfaceId = requestedPhysical;
    } else if (this.surfaces.has(this.physicalSurfaceId)) {
      rootSurfaceId = this.physicalSurfaceId;
    } else if (VALID_PLANET_IDS.has(this.activeSurfaceId) && this.surfaces.has(this.activeSurfaceId)) {
      rootSurfaceId = this.activeSurfaceId;
    } else if (this.surfaces.has('nauvis')) {
      rootSurfaceId = 'nauvis';
    } else {
      for (let i = 0; i < this.surfaceList.length; i++) {
        const sid = this.surfaceList[i].surfaceId;
        if (VALID_PLANET_IDS.has(sid)) {
          rootSurfaceId = sid;
          break;
        }
      }
    }

    const serializeEntryPreferringWorker = (
      surfaceId: CapytorioSurfaceId,
      entry: SurfaceEntry | undefined
    ): CapytorioSerializedState => {
      if (entry && this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
        const cp = this.bgWorkerBridge.getLatestSnapshot(surfaceId);
        if (cp && cp.lastSteppedSimSec >= entry.lastSteppedSimSec) {
          return { ...cp.state, activeSurfaceId: surfaceId };
        }
      }
      return (entry?.engine ?? this.getActiveEngine()).serialize();
    };

    const rootEntry = this.surfaces.get(rootSurfaceId);
    const rootEngine = rootEntry?.engine ?? this.getActiveEngine();
    const root = serializeEntryPreferringWorker(rootSurfaceId, rootEntry);
    root.activeSurfaceId = rootSurfaceId;
    // Always preserve authoritative player pocket & shared research from the main-thread physical engine
    if (rootEntry && this.bgWorkerBridge.isSurfaceOffloaded(rootSurfaceId)) {
      const mainRootSnap = rootEngine.serialize();
      root.pocketItems = mainRootSnap.pocketItems;
      root.unlockedTechs = mainRootSnap.unlockedTechs;
      root.triggerProgress = mainRootSnap.triggerProgress;
      root.techDelivered = mainRootSnap.techDelivered;
      root.activeTechId = mainRootSnap.activeTechId;
      root.researchProductivityLevel = mainRootSnap.researchProductivityLevel;
      root.repeatableTechLevels = mainRootSnap.repeatableTechLevels;
      root.researchQueue = mainRootSnap.researchQueue;
      root.completedMilestones = mainRootSnap.completedMilestones;
      root.blueprintLibrary = mainRootSnap.blueprintLibrary;
      root.recentTools = mainRootSnap.recentTools;
      root.equipmentGrid = mainRootSnap.equipmentGrid;
      root.heroWeaponLoadout = mainRootSnap.heroWeaponLoadout;
    }

    const resolvedPhysical: CapytorioPlanetId = VALID_PLANET_IDS.has(rootSurfaceId)
      ? (rootSurfaceId as CapytorioPlanetId)
      : this.physicalSurfaceId;
    root.physicalSurfaceId = resolvedPhysical;

    const viewedId: CapytorioSurfaceId = options?.viewedSurfaceId ?? this.activeSurfaceId;
    const isRemote = Boolean(options?.remoteViewActive || viewedId !== rootSurfaceId);
    if (isRemote && this.surfaces.has(viewedId)) {
      root.viewedSurfaceId = viewedId;
      root.remoteViewActive = true;
    } else {
      delete root.viewedSurfaceId;
      delete root.remoteViewActive;
    }

    const otherSurfaces: Record<string, CapytorioSerializedState> = {};
    let otherCount = 0;
    for (const [surfaceId, entry] of this.surfaces.entries()) {
      if (surfaceId === rootSurfaceId) continue;
      const child = serializeEntryPreferringWorker(surfaceId, entry);
      child.activeSurfaceId = surfaceId;
      delete child.otherSurfaces;
      delete child.spacePlatforms;
      delete child.visitedPlanets;
      delete child.physicalSurfaceId;
      delete child.viewedSurfaceId;
      delete child.remoteViewActive;
      // Deduplicate player-global state owned by the physical root surface (synced on hydrate)
      child.unlockedTechs = [];
      child.pocketItems = {};
      child.techDelivered = {};
      child.activeTechId = null;
      delete child.completedMilestones;
      delete child.blueprintLibrary;
      delete child.recentTools;
      delete child.equipmentGrid;
      delete child.heroWeaponLoadout;
      delete child.triggerProgress;
      delete child.repeatableTechLevels;
      delete child.researchQueue;
      otherSurfaces[surfaceId] = child;
      otherCount++;
    }
    if (otherCount > 0) {
      root.otherSurfaces = otherSurfaces;
    } else {
      delete root.otherSurfaces;
    }

    const serializedPlatforms =
      this.spacePlatformEngine?.serialize() ?? this.stashedSpacePlatforms ?? undefined;
    if (serializedPlatforms && serializedPlatforms.length > 0) {
      root.spacePlatforms = serializedPlatforms;
    } else {
      delete root.spacePlatforms;
    }

    root.visitedPlanets = Array.from(this.visitedPlanets);
    return root;
  }

  /**
   * Hydrates a full multi-surface v7 save (or legacy single-surface v7 save).
   * CRITICAL ORDERING: Hydrates `spacePlatforms` BEFORE hydrating any `space_platform_*`
   * surface engines so `canFootprintFit()` sees the saved `space_platform_foundation` tiles.
   */
  public hydrateUniverse(
    raw: CapytorioSerializedState,
    createSurfaceEngine: CapytorioSurfaceEngineFactoryFn
  ): void {
    // 1. Hydrate visitedPlanets (defaulting to ['nauvis'] for legacy v7 saves)
    this.visitedPlanets.clear();
    this.visitedPlanets.add('nauvis');
    if (Array.isArray(raw.visitedPlanets)) {
      for (let i = 0; i < raw.visitedPlanets.length; i++) {
        const pid = raw.visitedPlanets[i];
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

    // 3. Determine root surface ID & hydrate root surface into active/reused engine
    const rootSurfaceId: CapytorioSurfaceId =
      typeof raw.activeSurfaceId === 'string' && raw.activeSurfaceId.trim().length > 0
        ? raw.activeSurfaceId.trim()
        : 'nauvis';
    if (VALID_PLANET_IDS.has(rootSurfaceId)) {
      this.visitedPlanets.add(rootSurfaceId as CapytorioPlanetId);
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

    const existingPrimary = this.getActiveEngine();
    this.releaseAllOffloadedSurfaces();
    this.surfaces.clear();
    this.surfaceList.length = 0;

    const activeProps = resolvePropsFor(rootSurfaceId);
    existingPrimary.surfaceId = rootSurfaceId;
    existingPrimary.surfaceProperties = activeProps;
    if (this.spacePlatformEngine) {
      existingPrimary.spacePlatformEngine = this.spacePlatformEngine;
    }
    existingPrimary.hydrate(raw);
    for (const pid of this.visitedPlanets) {
      existingPrimary.visitedPlanets.add(pid);
    }
    this.registerSurface(rootSurfaceId, existingPrimary, true, activeProps);

    // 4. Hydrate all secondary surfaces (`otherSurfaces`) while restoring global terrain kernel cleanly
    if (raw.otherSurfaces && typeof raw.otherSurfaces === 'object') {
      const prevPlanet = getActiveCapytorioPlanet();
      const prevMapGen = getActiveCapytorioMapGen();
      try {
        for (const [sid, childRaw] of Object.entries(raw.otherSurfaces)) {
          if (!childRaw || typeof childRaw !== 'object' || sid === rootSurfaceId) continue;
          if (childRaw.version !== 7) continue;
          if (VALID_PLANET_IDS.has(sid)) {
            this.visitedPlanets.add(sid as CapytorioPlanetId);
          }
          const props = resolvePropsFor(sid);
          const childEngine = createSurfaceEngine(sid, props, null);
          childEngine.surfaceId = sid;
          childEngine.surfaceProperties = props;
          if (this.spacePlatformEngine) {
            childEngine.spacePlatformEngine = this.spacePlatformEngine;
          }
          childEngine.hydrate(childRaw);
          this.registerSurface(sid, childEngine, false, props);
        }
      } finally {
        setActiveCapytorioMapGen(prevMapGen, prevPlanet);
      }
    }

    // 5. Ensure every hydrated Space Platform has a registered engine even if `otherSurfaces` omitted it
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

    // 6. Resolve canonical physicalSurfaceId (Option A1: always planetary when available)
    let resolvedPhysical: CapytorioPlanetId = 'nauvis';
    if (
      typeof raw.physicalSurfaceId === 'string' &&
      VALID_PLANET_IDS.has(raw.physicalSurfaceId) &&
      this.surfaces.has(raw.physicalSurfaceId)
    ) {
      resolvedPhysical = raw.physicalSurfaceId;
    } else if (VALID_PLANET_IDS.has(rootSurfaceId)) {
      resolvedPhysical = rootSurfaceId as CapytorioPlanetId;
    } else if (this.surfaces.has('nauvis')) {
      resolvedPhysical = 'nauvis';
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

    // 7. Resolve canonical hydratedViewedSurfaceId & hydratedRemoteViewActive (with pre-fix legacy save recovery)
    let resolvedViewed: CapytorioSurfaceId = resolvedPhysical;
    let resolvedRemote = false;
    if (typeof raw.viewedSurfaceId === 'string' && this.surfaces.has(raw.viewedSurfaceId)) {
      resolvedViewed = raw.viewedSurfaceId;
      resolvedRemote = Boolean(raw.remoteViewActive || resolvedViewed !== resolvedPhysical);
    } else if (rootSurfaceId.startsWith('space_platform') && this.surfaces.has(rootSurfaceId)) {
      // Backward-compatible recovery for pre-fix saves saved while viewing a Space Platform
      resolvedViewed = rootSurfaceId;
      resolvedRemote = true;
    } else {
      resolvedViewed = resolvedPhysical;
      resolvedRemote = Boolean(raw.remoteViewActive);
    }
    this.hydratedViewedSurfaceId = resolvedViewed;
    this.hydratedRemoteViewActive = resolvedRemote;

    // 8. Sync shared research & global planetary terrain kernel
    const physicalEngine = this.surfaces.get(resolvedPhysical)?.engine;
    if (physicalEngine && physicalEngine !== existingPrimary) {
      // Legacy pre-fix recovery: physical planet holds authoritative pocket/blueprints/equipment;
      // union any techs/triggers/milestones from existingPrimary without wiping physical player state.
      for (const techId of existingPrimary.unlockedTechs) {
        physicalEngine.unlockedTechs.add(techId);
      }
      for (const [k, v] of Object.entries(existingPrimary.triggerProgress)) {
        physicalEngine.triggerProgress[k] = Math.max(physicalEngine.triggerProgress[k] ?? 0, v);
      }
      physicalEngine.addCompletedMilestones(existingPrimary.getCompletedMilestones());
      const physPocketEmpty = Object.keys(physicalEngine.exportPocketItemsSnapshot()).length === 0;
      const rootPocketNonEmpty = Object.keys(existingPrimary.exportPocketItemsSnapshot()).length > 0;
      if (physPocketEmpty && rootPocketNonEmpty) {
        physicalEngine.copyPocketItemsFrom(existingPrimary);
      }
      this.syncSharedResearchFrom(physicalEngine);
    } else {
      this.syncSharedResearchFrom(existingPrimary);
    }
    if (physicalEngine && resolvedPhysical !== rootSurfaceId) {
      setActiveCapytorioMapGen(physicalEngine.getMapGenConfig(), resolvedPhysical);
    }
  }

  public dispose(): void {
    this.bgWorkerBridge.dispose();
    for (const entry of this.surfaces.values()) {
      entry.engine.dispose();
    }
  }
}
