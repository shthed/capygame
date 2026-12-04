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
 * Coordinates Capytorio's active surface (60 Hz) alongside any registered inactive
 * planetary or orbital platform surfaces (throttled 5 Hz catch-up), providing a
 * single architectural spine for Phase 0B–7 multi-surface gameplay and v6 saves.
 */
export class CapytorioUniverseManager {
  private readonly surfaces = new Map<CapytorioSurfaceId, SurfaceEntry>();
  private activeSurfaceId: CapytorioSurfaceId = 'nauvis';
  private universeSimSec = 0;

  public constructor(primaryEngine: CapytorioFactoryEngine, primarySurfaceId: CapytorioSurfaceId = 'nauvis') {
    this.registerSurface(primarySurfaceId, primaryEngine, true);
  }

  public registerSurface(
    surfaceId: CapytorioSurfaceId,
    engine: CapytorioFactoryEngine,
    makeActive = false
  ): void {
    const properties = resolveCapytorioSurfaceProperties(surfaceId, CAPYTORIO_PLANET_CATALOG);
    this.surfaces.set(surfaceId, {
      surfaceId,
      properties,
      engine,
      backgroundAccumSec: 0,
      lastSteppedSimSec: this.universeSimSec,
    });
    if (makeActive) {
      this.activeSurfaceId = surfaceId;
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
    this.activeSurfaceId = surfaceId;
    return true;
  }

  public listSurfaceSummaries(): CapytorioSurfaceSummary[] {
    const out: CapytorioSurfaceSummary[] = [];
    for (const entry of this.surfaces.values()) {
      out.push({
        surfaceId: entry.surfaceId,
        properties: entry.properties,
        machineCount: entry.engine.machines.size,
        powerSupplyMw: entry.engine.powerSupplyMw,
        powerDemandMw: entry.engine.powerDemandMw,
        isActive: entry.surfaceId === this.activeSurfaceId,
        lastSteppedSimSec: entry.lastSteppedSimSec,
      });
    }
    return out;
  }

  /**
   * Advances the active surface at full frame cadence (60 Hz) and steps inactive
   * surfaces at a deterministic 5 Hz (0.2s) background catch-up cadence.
   */
  public step(dt: number, callbacks?: CapytorioStepCallbacks): void {
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0));
    if (safeDt <= 0) return;
    this.universeSimSec += safeDt;
    profGauge('surfaces', this.surfaces.size);

    for (const entry of this.surfaces.values()) {
      if (entry.surfaceId === this.activeSurfaceId) {
        profSubStart('capy_sim_active');
        entry.engine.step(safeDt, callbacks);
        profSubEnd('capy_sim_active');
        entry.lastSteppedSimSec = this.universeSimSec;
      } else {
        entry.backgroundAccumSec += safeDt;
        if (entry.backgroundAccumSec >= CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC) {
          const steps = Math.min(
            5,
            Math.floor(entry.backgroundAccumSec / CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC)
          );
          const stepDt = steps * CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC;
          entry.backgroundAccumSec -= stepDt;
          // Background surfaces reuse the engine's internal sub-phase hooks; suspend them so this
          // work is attributed only to the Background Planet Surfaces timer.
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
  }

  public serializeActiveSurface(): CapytorioSerializedState {
    const serialized = this.getActiveEngine().serialize();
    serialized.activeSurfaceId = this.activeSurfaceId;
    return serialized;
  }
}
