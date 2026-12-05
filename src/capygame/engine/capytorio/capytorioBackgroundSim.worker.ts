/// <reference lib="webworker" />

/**
 * Off-thread Web Worker running inactive Capytorio planetary & orbital surfaces
 * at their 5 Hz catch-up cadence so multi-planet factories never steal main-thread
 * 60 FPS render budget from the active foreground surface.
 */

import {
  CapytorioFactoryEngine,
  type CapytorioSerializedState,
} from '../CapytorioFactoryEngine';
import { isCapytorioPlanetId } from '../OrbitalFlightPhysics';
import { setActiveCapytorioMapGen } from './CapytorioTerrainGen';
import type { CapytorioSurfaceId } from './CapytorioSurfaceState';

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

const surfaces = new Map<CapytorioSurfaceId, WorkerSurfaceEntry>();

function activateWorkerTerrainForSurface(
  surfaceId: CapytorioSurfaceId,
  mapGen: CapytorioSerializedState['mapGen']
): void {
  if (isCapytorioPlanetId(surfaceId)) {
    setActiveCapytorioMapGen(mapGen, surfaceId);
  }
}

self.onmessage = (ev: MessageEvent<CapytorioBgSimInboundMessage>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'register_surface') {
    const engine = new CapytorioFactoryEngine();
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
    surfaces.delete(msg.surfaceId);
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
    }
    surfaces.delete(msg.surfaceId);
    const response: CapytorioBgSimOutboundMessage = {
      type: 'surface_extracted',
      requestId: msg.requestId,
      surfaceId: msg.surfaceId,
      state,
      lastSteppedSimSec,
    };
    self.postMessage(response);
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
    const response: CapytorioBgSimOutboundMessage = {
      type: 'snapshots_ready',
      requestId: msg.requestId,
      snapshots,
    };
    self.postMessage(response);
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
    const response: CapytorioBgSimOutboundMessage = {
      type: 'summaries_ready',
      summaries,
      ...(checkpoints ? { checkpoints } : {}),
    };
    self.postMessage(response);
  }
};
