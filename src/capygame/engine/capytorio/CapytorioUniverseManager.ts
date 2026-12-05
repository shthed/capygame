import { CAPYTORIO_PLANET_CATALOG } from '../CapytorioData';
import { profGauge, profResume, profSubEnd, profSubStart, profSuspend } from '../gpu/ProfilerHooks';
import type {
  CapytorioFactoryEngine,
  CapytorioSerializedState,
  CapytorioStepCallbacks,
} from '../CapytorioFactoryEngine';
import {
  resolveCapytorioSurfaceProperties,
  type CapytorioSurfaceId,
  type CapytorioSurfaceProperties,
  type CapytorioSurfaceSummary,
} from './CapytorioSurfaceState';
import {
  CAPYTORIO_FIXED_UPS_TARGET,
  CapytorioUpsScheduler,
  type CapytorioUpsTelemetry,
} from './CapytorioUpsScheduler';
import { CapytorioBackgroundSimBridge } from './CapytorioBackgroundSimBridge';

/** Inactive/background surfaces step at 5 Hz (0.2s fixed catch-up quantum) per Unified Capytorio Plan. */
export const CAPYTORIO_BACKGROUND_SURFACE_STEP_HZ = 5;
export const CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC = 1 / CAPYTORIO_BACKGROUND_SURFACE_STEP_HZ;

interface SurfaceEntry {
  surfaceId: CapytorioSurfaceId;
  properties: CapytorioSurfaceProperties;
  engine: CapytorioFactoryEngine;
  backgroundAccumSec: number;
  lastSteppedSimSec: number;
}

/**
 * Coordinates Capytorio's active surface (fixed 60 UPS time-budgeted scheduler)
 * alongside any registered inactive planetary or orbital platform surfaces
 * (off-thread Web Worker at 5 Hz when available, deterministic 5 Hz fallback otherwise).
 */
export class CapytorioUniverseManager {
  private readonly surfaces = new Map<CapytorioSurfaceId, SurfaceEntry>();
  private activeSurfaceId: CapytorioSurfaceId = 'nauvis';
  private universeSimSec = 0;
  private workerBgAccumSec = 0;
  public readonly upsScheduler = new CapytorioUpsScheduler(CAPYTORIO_FIXED_UPS_TARGET);
  private readonly bgWorkerBridge = new CapytorioBackgroundSimBridge();

  public constructor(primaryEngine: CapytorioFactoryEngine, primarySurfaceId: CapytorioSurfaceId = 'nauvis') {
    this.registerSurface(primarySurfaceId, primaryEngine, true);
  }

  public registerSurface(
    surfaceId: CapytorioSurfaceId,
    engine: CapytorioFactoryEngine,
    makeActive = false
  ): void {
    const properties = resolveCapytorioSurfaceProperties(surfaceId, CAPYTORIO_PLANET_CATALOG);
    const prevActiveId = this.activeSurfaceId;
    this.surfaces.set(surfaceId, {
      surfaceId,
      properties,
      engine,
      backgroundAccumSec: 0,
      lastSteppedSimSec: this.universeSimSec,
    });
    if (makeActive) {
      this.activeSurfaceId = surfaceId;
      if (this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
        this.bgWorkerBridge.unregisterBackgroundSurface(surfaceId);
      }
      // Hand off the outgoing previously active surface to the background worker if present
      if (prevActiveId !== surfaceId) {
        const prevEntry = this.surfaces.get(prevActiveId);
        if (prevEntry && this.bgWorkerBridge.isAvailable()) {
          this.bgWorkerBridge.registerBackgroundSurface(
            prevActiveId,
            prevEntry.engine.serialize(),
            prevEntry.engine.solarOutput01,
            prevEntry.lastSteppedSimSec
          );
        }
      }
    } else if (surfaceId !== this.activeSurfaceId && this.bgWorkerBridge.isAvailable()) {
      this.bgWorkerBridge.registerBackgroundSurface(
        surfaceId,
        engine.serialize(),
        engine.solarOutput01,
        this.universeSimSec
      );
    }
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

  public getSurfaceProperties(surfaceId: CapytorioSurfaceId = this.activeSurfaceId): CapytorioSurfaceProperties {
    const existing = this.surfaces.get(surfaceId);
    if (existing) return existing.properties;
    return resolveCapytorioSurfaceProperties(surfaceId, CAPYTORIO_PLANET_CATALOG);
  }

  public switchActiveSurface(surfaceId: CapytorioSurfaceId): boolean {
    if (!this.surfaces.has(surfaceId)) return false;
    const prevId = this.activeSurfaceId;
    if (prevId === surfaceId) return true;
    const prevEntry = this.surfaces.get(prevId);
    const nextEntry = this.surfaces.get(surfaceId);
    this.activeSurfaceId = surfaceId;

    if (prevEntry && this.bgWorkerBridge.isAvailable()) {
      this.bgWorkerBridge.registerBackgroundSurface(
        prevId,
        prevEntry.engine.serialize(),
        prevEntry.engine.solarOutput01,
        prevEntry.lastSteppedSimSec
      );
    }
    if (nextEntry && this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
      void this.bgWorkerBridge.extractSurfaceAsync(surfaceId).then((workerState) => {
        if (workerState && this.surfaces.get(surfaceId) === nextEntry) {
          nextEntry.engine.hydrate(workerState);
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

    if (nextEntry && this.bgWorkerBridge.isSurfaceOffloaded(surfaceId)) {
      const workerState = await this.bgWorkerBridge.extractSurfaceAsync(surfaceId);
      if (workerState && this.surfaces.get(surfaceId) === nextEntry) {
        nextEntry.engine.hydrate(workerState);
      }
    }
    if (prevEntry && this.bgWorkerBridge.isAvailable()) {
      this.bgWorkerBridge.registerBackgroundSurface(
        prevId,
        prevEntry.engine.serialize(),
        prevEntry.engine.solarOutput01,
        prevEntry.lastSteppedSimSec
      );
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
          activeEntry.engine.step(fixedDt, callbacks);
          profSubEnd('capy_sim_active');
          activeEntry.lastSteppedSimSec = this.universeSimSec;
        },
        nowMs
      );
    }

    const bgStepDt = safeWallDt * Math.max(0, Math.min(8, simSpeedMultiplier));
    this.stepInactiveSurfaces(bgStepDt, activeEntry?.engine.solarOutput01 ?? 1.0, callbacks);

    const upsTele = this.upsScheduler.getTelemetry();
    profGauge('surfaces', this.surfaces.size);
    profGauge('ups', upsTele.liveUps);
    return ticksExecuted;
  }

  /**
   * Direct deterministic step used by unit tests and offline headless catch-up.
   * Advances the active surface by `dt` and steps inactive surfaces at 5 Hz (0.2s).
   */
  public step(dt: number, callbacks?: CapytorioStepCallbacks): void {
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0));
    if (safeDt <= 0) return;
    this.universeSimSec += safeDt;
    profGauge('surfaces', this.surfaces.size);

    const activeEntry = this.surfaces.get(this.activeSurfaceId);
    if (activeEntry) {
      profSubStart('capy_sim_active');
      activeEntry.engine.step(safeDt, callbacks);
      profSubEnd('capy_sim_active');
      activeEntry.lastSteppedSimSec = this.universeSimSec;
    }

    this.stepInactiveSurfaces(safeDt, activeEntry?.engine.solarOutput01 ?? 1.0, callbacks);
  }

  private stepInactiveSurfaces(
    safeDt: number,
    solarOutput01: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    if (safeDt <= 0 || this.surfaces.size <= 1) return;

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

    // Synchronous fallback for any inactive surface not currently hosted in the worker
    for (const entry of this.surfaces.values()) {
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
          entry.engine.step(stepDt, callbacks);
        } finally {
          profResume();
        }
        profSubEnd('capy_sim_background');
        entry.lastSteppedSimSec = this.universeSimSec;
      }
    }
  }

  public serializeActiveSurface(): CapytorioSerializedState {
    const serialized = this.getActiveEngine().serialize();
    serialized.activeSurfaceId = this.activeSurfaceId;
    return serialized;
  }

  public dispose(): void {
    this.bgWorkerBridge.dispose();
  }
}
