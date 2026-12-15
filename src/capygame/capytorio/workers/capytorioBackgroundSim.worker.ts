/// <reference lib="webworker" />

/**
 * Off-thread Web Worker running inactive Capytorio planetary & orbital surfaces
 * at their 5 Hz catch-up cadence so multi-planet factories never steal main-thread
 * 60 FPS render budget from the active foreground surface.
 */

import {
  applyPrecompiledCapytorioCatalog,
  ensureCapytorioCatalogLoaded,
  isCapytorioCatalogHydrated,
} from '../core/CapytorioData';
import type { ParsedCapytorioLuaCatalog } from '../core/CapytorioLuaParser';
import {
  CapytorioFactoryEngine,
  type CapytorioFactoryExtensions,
} from '../sim/CapytorioFactoryEngine';
import {
  surfaceSnapshotNeedsRails,
  type CapytorioBackgroundWorkerTechContext,
  type CapytorioSurfaceSnapshot,
} from '../core/CapytorioSaveEnvelope';
import { isCapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import { setActiveCapytorioMapGen } from '../mapgen/CapytorioTerrainGen';
import { CapytorioTriggerTechs } from '../core/CapytorioTriggerTechs';
import type { CapytorioSurfaceId } from '../sim/CapytorioSurfaceState';

/** Emit a serialized checkpoint from the worker at least every 4 s of sim time so sync saves never lose progress. */
const WORKER_CHECKPOINT_INTERVAL_SEC = 4.0;

export interface CapytorioBgSurfaceSummary {
  surfaceId: CapytorioSurfaceId;
  machineCount: number;
  powerSupplyMw: number;
  powerDemandMw: number;
  totalProduced: number;
  score: number;
  lastSteppedSimSec: number;
}

export interface CapytorioBgSurfaceCheckpoint {
  surfaceId: CapytorioSurfaceId;
  state: CapytorioSurfaceSnapshot;
  lastSteppedSimSec: number;
}

export type CapytorioBgSimInboundMessage =
  | {
      type: 'hydrate_catalog';
      catalog: ParsedCapytorioLuaCatalog;
    }
  | {
      type: 'register_surface';
      surfaceId: CapytorioSurfaceId;
      state: CapytorioSurfaceSnapshot;
      techContext?: CapytorioBackgroundWorkerTechContext;
      solarOutput01?: number;
      simSec?: number;
    }
  | {
      type: 'unregister_surface';
      surfaceId: CapytorioSurfaceId;
    }
  | {
      type: 'step_tick';
      dtSec: number;
      solarOutput01?: number;
      universeSimSec: number;
      includeCheckpoints?: boolean;
    }
  | {
      type: 'extract_surface';
      requestId: number;
      surfaceId: CapytorioSurfaceId;
    }
  | {
      type: 'snapshot_all';
      requestId: number;
    };

export type CapytorioBgSimOutboundMessage =
  | {
      type: 'summaries_ready';
      summaries: CapytorioBgSurfaceSummary[];
      checkpoints?: CapytorioBgSurfaceCheckpoint[];
    }
  | {
      type: 'surface_extracted';
      requestId: number;
      surfaceId: CapytorioSurfaceId;
      state: CapytorioSurfaceSnapshot | null;
      lastSteppedSimSec?: number;
    }
  | {
      type: 'snapshots_ready';
      requestId: number;
      snapshots: CapytorioBgSurfaceCheckpoint[];
    };

interface WorkerSurfaceEntry {
  surfaceId: CapytorioSurfaceId;
  engine: CapytorioFactoryEngine;
  lastSteppedSimSec: number;
  lastCheckpointSimSec: number;
}

function activateWorkerTerrainForSurface(
  surfaceId: CapytorioSurfaceId,
  mapGen: CapytorioSurfaceSnapshot['mapGen']
): void {
  if (mapGen && isCapytorioPlanetId(surfaceId)) {
    setActiveCapytorioMapGen(mapGen, surfaceId);
  }
}

async function loadExtensionsForBackgroundSurface(
  surfaceId: CapytorioSurfaceId,
  state: CapytorioSurfaceSnapshot
): Promise<CapytorioFactoryExtensions> {
  const extensions: CapytorioFactoryExtensions = {
    triggerTechs: new CapytorioTriggerTechs(),
  };

  const tasks: Array<Promise<void>> = [];

  if (surfaceId === 'capys_world') {
    tasks.push(
      import('../dogs/CapytorioSausageDogSystem').then((mod) => {
        extensions.sausageDogSystem = new mod.CapytorioSausageDogSystem();
      })
    );
  } else if (surfaceId === 'lava_world') {
    tasks.push(
      import('../planets/lava/CapytorioLavaWorldKernel').then((mod) => {
        extensions.lavaWorldKernel = new mod.CapytorioLavaWorldKernel();
      })
    );
  } else if (surfaceId === 'zappy_world') {
    tasks.push(
      import('../planets/zappy/CapytorioZappyWorldKernel').then((mod) => {
        extensions.zappyWorldKernel = new mod.CapytorioZappyWorldKernel();
      })
    );
  } else if (surfaceId === 'swamp_world') {
    tasks.push(
      import('../planets/swamp/CapytorioSwampWorldKernel').then((mod) => {
        extensions.swampWorldKernel = new mod.CapytorioSwampWorldKernel();
      })
    );
  } else if (surfaceId === 'penguin_world') {
    tasks.push(
      import('../planets/penguin/CapytorioPenguinWorldKernel').then((mod) => {
        extensions.penguinWorldKernel = new mod.CapytorioPenguinWorldKernel();
      })
    );
  }

  if (surfaceSnapshotNeedsRails(state)) {
    tasks.push(
      Promise.all([
        import('../rail/CapytorioRailNetwork'),
        import('../rail/CapytorioVehicleSystem'),
      ]).then(([railMod, vehicleMod]) => {
        extensions.railNetwork = new railMod.CapytorioRailNetwork();
        extensions.vehicleSystem = new vehicleMod.CapytorioVehicleSystem();
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  return extensions;
}

export interface BackgroundSimWorkerRuntime {
  enqueueMessage(msg: CapytorioBgSimInboundMessage): Promise<void>;
  getRegisteredSurfaceIds(): CapytorioSurfaceId[];
  disposeAll(): void;
}

/**
 * Pure async-queued message runtime for the background simulation worker.
 * Serializes all inbound commands through a FIFO promise chain so `step_tick`,
 * `extract_surface`, `snapshot_all`, and `unregister_surface` always observe
 * completed async extension loads from any preceding `register_surface`.
 */
export function createBackgroundSimWorkerRuntime(
  emit: (msg: CapytorioBgSimOutboundMessage) => void
): BackgroundSimWorkerRuntime {
  const surfaces = new Map<CapytorioSurfaceId, WorkerSurfaceEntry>();
  let queue: Promise<void> = Promise.resolve();

  const processMessage = async (msg: CapytorioBgSimInboundMessage): Promise<void> => {
    if (msg.type === 'hydrate_catalog') {
      if (msg.catalog && Array.isArray(msg.catalog.recipes) && msg.catalog.recipes.length > 0) {
        applyPrecompiledCapytorioCatalog(msg.catalog, 'live_server');
      }
      return;
    }

    if (msg.type === 'register_surface') {
      if (!isCapytorioCatalogHydrated()) {
        await ensureCapytorioCatalogLoaded();
      }
      const prev = surfaces.get(msg.surfaceId);
      if (prev) {
        prev.engine.dispose();
        surfaces.delete(msg.surfaceId);
      }
      const extensions = await loadExtensionsForBackgroundSurface(msg.surfaceId, msg.state);
      const engine = new CapytorioFactoryEngine(undefined, extensions, {
        surfaceId: msg.surfaceId,
        preserveActiveMapGen: true,
      });
      engine.surfaceId = msg.surfaceId;
      engine.sausageDogsEnabled = msg.surfaceId === 'capys_world';
      if (msg.techContext) {
        engine.hydrateSharedPlayer({
          unlockedTechs: msg.techContext.unlockedTechs,
          repeatableTechLevels: msg.techContext.repeatableTechLevels,
        });
      }
      activateWorkerTerrainForSurface(msg.surfaceId, msg.state.mapGen);
      engine.hydrateSurface({ ...msg.state, surfaceId: msg.surfaceId });
      if (typeof msg.solarOutput01 === 'number' && Number.isFinite(msg.solarOutput01)) {
        engine.solarOutput01 = msg.solarOutput01;
      }
      const simSec = msg.simSec ?? 0;
      surfaces.set(msg.surfaceId, {
        surfaceId: msg.surfaceId,
        engine,
        lastSteppedSimSec: simSec,
        lastCheckpointSimSec: simSec,
      });
      return;
    }

    if (msg.type === 'unregister_surface') {
      const prev = surfaces.get(msg.surfaceId);
      if (prev) {
        prev.engine.dispose();
        surfaces.delete(msg.surfaceId);
      }
      return;
    }

    if (msg.type === 'extract_surface') {
      const entry = surfaces.get(msg.surfaceId);
      let state: CapytorioSurfaceSnapshot | null = null;
      let lastSteppedSimSec: number | undefined;
      if (entry) {
        activateWorkerTerrainForSurface(entry.surfaceId, entry.engine.getMapGenConfig());
        state = entry.engine.serializeSurface(entry.surfaceId);
        lastSteppedSimSec = entry.lastSteppedSimSec;
        entry.engine.dispose();
      }
      surfaces.delete(msg.surfaceId);
      emit({
        type: 'surface_extracted',
        requestId: msg.requestId,
        surfaceId: msg.surfaceId,
        state,
        lastSteppedSimSec,
      });
      return;
    }

    if (msg.type === 'snapshot_all') {
      const snapshots: CapytorioBgSurfaceCheckpoint[] = [];
      for (const entry of surfaces.values()) {
        activateWorkerTerrainForSurface(entry.surfaceId, entry.engine.getMapGenConfig());
        const state = entry.engine.serializeSurface(entry.surfaceId);
        entry.lastCheckpointSimSec = entry.lastSteppedSimSec;
        snapshots.push({
          surfaceId: entry.surfaceId,
          state,
          lastSteppedSimSec: entry.lastSteppedSimSec,
        });
      }
      emit({
        type: 'snapshots_ready',
        requestId: msg.requestId,
        snapshots,
      });
      return;
    }

    if (msg.type === 'step_tick') {
      const safeDt = Math.max(0.01, Math.min(0.5, Number.isFinite(msg.dtSec) ? msg.dtSec : 0.2));
      const summaries: CapytorioBgSurfaceSummary[] = [];
      let checkpoints: CapytorioBgSurfaceCheckpoint[] | undefined;
      for (const entry of surfaces.values()) {
        activateWorkerTerrainForSurface(entry.surfaceId, entry.engine.getMapGenConfig());
        // Sub-step in 0.1 s max quanta matching CapytorioFactoryEngine's stability clamp
        let rem = safeDt;
        while (rem > 1e-4) {
          const q = Math.min(0.1, rem);
          entry.engine.advanceBackgroundDaylight(q);
          entry.engine.step(q);
          rem -= q;
        }
        entry.lastSteppedSimSec = msg.universeSimSec;
        summaries.push({
          surfaceId: entry.surfaceId,
          machineCount: entry.engine.machines.size,
          powerSupplyMw: entry.engine.powerSupplyMw,
          powerDemandMw: entry.engine.powerDemandMw,
          totalProduced: entry.engine.getTotalProduced(),
          score: entry.engine.getScore(),
          lastSteppedSimSec: entry.lastSteppedSimSec,
        });
        if (
          msg.includeCheckpoints ||
          entry.lastSteppedSimSec - entry.lastCheckpointSimSec >= WORKER_CHECKPOINT_INTERVAL_SEC
        ) {
          entry.lastCheckpointSimSec = entry.lastSteppedSimSec;
          const state = entry.engine.serializeSurface(entry.surfaceId);
          if (!checkpoints) checkpoints = [];
          checkpoints.push({
            surfaceId: entry.surfaceId,
            state,
            lastSteppedSimSec: entry.lastSteppedSimSec,
          });
        }
      }
      emit({
        type: 'summaries_ready',
        summaries,
        ...(checkpoints ? { checkpoints } : {}),
      });
    }
  };

  return {
    enqueueMessage(msg: CapytorioBgSimInboundMessage): Promise<void> {
      const next = queue.then(() => processMessage(msg));
      // Keep chain healthy if a single message throws
      queue = next.catch(() => undefined);
      return next;
    },
    getRegisteredSurfaceIds(): CapytorioSurfaceId[] {
      return Array.from(surfaces.keys());
    },
    disposeAll(): void {
      for (const entry of surfaces.values()) {
        entry.engine.dispose();
      }
      surfaces.clear();
    },
  };
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  const runtime = createBackgroundSimWorkerRuntime((response) => {
    self.postMessage(response);
  });
  self.onmessage = (ev: MessageEvent<CapytorioBgSimInboundMessage>) => {
    const msg = ev.data;
    if (!msg) return;
    void runtime.enqueueMessage(msg);
  };
}
