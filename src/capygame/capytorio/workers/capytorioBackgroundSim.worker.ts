/// <reference lib="webworker" />

/**
 * Off-thread Web Worker running inactive Capytorio planetary & orbital surfaces
 * at their 5 Hz catch-up cadence so multi-planet factories never steal main-thread
 * 60 FPS render budget from the active foreground surface.
 */

import {
  CapytorioFactoryEngine,
  type CapytorioFactoryExtensions,
  type CapytorioSerializedState,
} from '../sim/CapytorioFactoryEngine';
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
  state: CapytorioSerializedState;
  lastSteppedSimSec: number;
}

export type CapytorioBgSimInboundMessage =
  | {
      type: 'register_surface';
      surfaceId: CapytorioSurfaceId;
      state: CapytorioSerializedState;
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
      state: CapytorioSerializedState | null;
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
  mapGen: CapytorioSerializedState['mapGen']
): void {
  if (isCapytorioPlanetId(surfaceId)) {
    setActiveCapytorioMapGen(mapGen, surfaceId);
  }
}

function stateNeedsRailExtensions(state: CapytorioSerializedState): boolean {
  const r = state.rails;
  const v = state.vehicles;
  const hasRails = Boolean(
    r &&
      ((r.segments?.length ?? 0) > 0 ||
        (r.ramps?.length ?? 0) > 0 ||
        (r.supports?.length ?? 0) > 0 ||
        (r.trainStops?.length ?? 0) > 0 ||
        (r.signals?.length ?? 0) > 0 ||
        (r.trains?.length ?? 0) > 0 ||
        (r.ghostRails?.length ?? 0) > 0)
  );
  const hasVehicles = Boolean(v && (v.vehicles?.length ?? 0) > 0);
  return hasRails || hasVehicles;
}

async function loadExtensionsForBackgroundSurface(
  surfaceId: CapytorioSurfaceId,
  state: CapytorioSerializedState
): Promise<CapytorioFactoryExtensions> {
  const extensions: CapytorioFactoryExtensions = {
    triggerTechs: new CapytorioTriggerTechs(),
  };

  const tasks: Array<Promise<void>> = [];

  if (surfaceId === 'nauvis') {
    tasks.push(
      import('../dogs/CapytorioSausageDogSystem').then((mod) => {
        extensions.sausageDogSystem = new mod.CapytorioSausageDogSystem();
      })
    );
  } else if (surfaceId === 'vulcanus') {
    tasks.push(
      import('../planets/vulcanus/CapytorioVulcanusKernel').then((mod) => {
        extensions.vulcanusKernel = new mod.CapytorioVulcanusKernel();
      })
    );
  } else if (surfaceId === 'fulgora') {
    tasks.push(
      import('../planets/fulgora/CapytorioFulgoraKernel').then((mod) => {
        extensions.fulgoraKernel = new mod.CapytorioFulgoraKernel();
      })
    );
  } else if (surfaceId === 'gleba') {
    tasks.push(
      import('../planets/gleba/CapytorioGlebaKernel').then((mod) => {
        extensions.glebaKernel = new mod.CapytorioGlebaKernel();
      })
    );
  } else if (surfaceId === 'aquilo') {
    tasks.push(
      import('../planets/aquilo/CapytorioAquiloKernel').then((mod) => {
        extensions.aquiloKernel = new mod.CapytorioAquiloKernel();
      })
    );
  }

  if (stateNeedsRailExtensions(state)) {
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
    if (msg.type === 'register_surface') {
      const prev = surfaces.get(msg.surfaceId);
      if (prev) {
        prev.engine.dispose();
        surfaces.delete(msg.surfaceId);
      }
      const extensions = await loadExtensionsForBackgroundSurface(msg.surfaceId, msg.state);
      const engine = new CapytorioFactoryEngine(undefined, extensions);
      engine.surfaceId = msg.surfaceId;
      engine.sausageDogsEnabled = msg.surfaceId === 'nauvis';
      activateWorkerTerrainForSurface(msg.surfaceId, msg.state.mapGen);
      engine.hydrate(msg.state);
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
      let state: CapytorioSerializedState | null = null;
      let lastSteppedSimSec: number | undefined;
      if (entry) {
        activateWorkerTerrainForSurface(entry.surfaceId, entry.engine.getMapGenConfig());
        state = entry.engine.serialize();
        state.activeSurfaceId = entry.surfaceId;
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
        const state = entry.engine.serialize();
        state.activeSurfaceId = entry.surfaceId;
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
        if (typeof msg.solarOutput01 === 'number' && Number.isFinite(msg.solarOutput01)) {
          entry.engine.solarOutput01 = msg.solarOutput01;
        }
        // Sub-step in 0.1 s max quanta matching CapytorioFactoryEngine's stability clamp
        let rem = safeDt;
        while (rem > 1e-4) {
          const q = Math.min(0.1, rem);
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
          const state = entry.engine.serialize();
          state.activeSurfaceId = entry.surfaceId;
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
