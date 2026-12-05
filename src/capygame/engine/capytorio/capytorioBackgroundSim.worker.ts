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
import type { CapytorioSurfaceId } from './CapytorioSurfaceState';

export interface CapytorioBgSurfaceSummary {
  surfaceId: CapytorioSurfaceId;
  machineCount: number;
  powerSupplyMw: number;
  powerDemandMw: number;
  totalProduced: number;
  score: number;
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
    }
  | {
      type: 'extract_surface';
      requestId: number;
      surfaceId: CapytorioSurfaceId;
    };

export type CapytorioBgSimOutboundMessage =
  | {
      type: 'summaries_ready';
      summaries: CapytorioBgSurfaceSummary[];
    }
  | {
      type: 'surface_extracted';
      requestId: number;
      surfaceId: CapytorioSurfaceId;
      state: CapytorioSerializedState | null;
    };

interface WorkerSurfaceEntry {
  surfaceId: CapytorioSurfaceId;
  engine: CapytorioFactoryEngine;
  lastSteppedSimSec: number;
}

const surfaces = new Map<CapytorioSurfaceId, WorkerSurfaceEntry>();

self.onmessage = (ev: MessageEvent<CapytorioBgSimInboundMessage>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'register_surface') {
    const engine = new CapytorioFactoryEngine();
    engine.hydrate(msg.state);
    if (typeof msg.solarOutput01 === 'number' && Number.isFinite(msg.solarOutput01)) {
      engine.solarOutput01 = msg.solarOutput01;
    }
    surfaces.set(msg.surfaceId, {
      surfaceId: msg.surfaceId,
      engine,
      lastSteppedSimSec: msg.simSec ?? 0,
    });
    return;
  }

  if (msg.type === 'unregister_surface') {
    surfaces.delete(msg.surfaceId);
    return;
  }

  if (msg.type === 'extract_surface') {
    const entry = surfaces.get(msg.surfaceId);
    const state = entry ? entry.engine.serialize() : null;
    surfaces.delete(msg.surfaceId);
    const response: CapytorioBgSimOutboundMessage = {
      type: 'surface_extracted',
      requestId: msg.requestId,
      surfaceId: msg.surfaceId,
      state,
    };
    self.postMessage(response);
    return;
  }

  if (msg.type === 'step_tick') {
    const safeDt = Math.max(0.01, Math.min(0.5, Number.isFinite(msg.dtSec) ? msg.dtSec : 0.2));
    const summaries: CapytorioBgSurfaceSummary[] = [];
    for (const entry of surfaces.values()) {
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
    }
    const response: CapytorioBgSimOutboundMessage = {
      type: 'summaries_ready',
      summaries,
    };
    self.postMessage(response);
  }
};
