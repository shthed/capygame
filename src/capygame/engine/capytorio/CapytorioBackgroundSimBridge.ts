/**
 * Main-thread bridge for `capytorioBackgroundSim.worker.ts`.
 *
 * Lazily spawns a single Web Worker only when inactive multi-planet surfaces are
 * registered in a Worker-capable browser. Provides backpressure-guarded 5 Hz
 * background stepping, cached HUD summaries, and clean surface state extraction
 * on planet switch—with automatic zero-throw synchronous fallback in Node.js tests.
 */

import type { CapytorioSerializedState } from '../CapytorioFactoryEngine';
import type { CapytorioSurfaceId } from './CapytorioSurfaceState';
import type {
  CapytorioBgSimInboundMessage,
  CapytorioBgSimOutboundMessage,
  CapytorioBgSurfaceSummary,
} from './capytorioBackgroundSim.worker';

export class CapytorioBackgroundSimBridge {
  private worker: Worker | null = null;
  private workerFailed = false;
  private stepInFlight = false;
  private nextRequestId = 1;
  private readonly offloadedSurfaces = new Set<CapytorioSurfaceId>();
  private readonly latestSummaries = new Map<CapytorioSurfaceId, CapytorioBgSurfaceSummary>();
  private readonly pendingExtracts = new Map<
    number,
    (state: CapytorioSerializedState | null) => void
  >();

  public isAvailable(): boolean {
    return !this.workerFailed && typeof Worker !== 'undefined';
  }

  public getOffloadedCount(): number {
    return this.worker && !this.workerFailed ? this.offloadedSurfaces.size : 0;
  }

  public isSurfaceOffloaded(surfaceId: CapytorioSurfaceId): boolean {
    return this.worker !== null && !this.workerFailed && this.offloadedSurfaces.has(surfaceId);
  }

  public getCachedSummary(surfaceId: CapytorioSurfaceId): CapytorioBgSurfaceSummary | null {
    return this.latestSummaries.get(surfaceId) ?? null;
  }

  private ensureWorker(): Worker | null {
    if (this.workerFailed || typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker(
        new URL('./capytorioBackgroundSim.worker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.onmessage = (ev: MessageEvent<CapytorioBgSimOutboundMessage>) => {
        const msg = ev.data;
        if (!msg) return;
        if (msg.type === 'summaries_ready') {
          this.stepInFlight = false;
          for (let i = 0; i < msg.summaries.length; i++) {
            const s = msg.summaries[i];
            if (this.offloadedSurfaces.has(s.surfaceId)) {
              this.latestSummaries.set(s.surfaceId, s);
            }
          }
          return;
        }
        if (msg.type === 'surface_extracted') {
          const resolve = this.pendingExtracts.get(msg.requestId);
          if (resolve) {
            this.pendingExtracts.delete(msg.requestId);
            resolve(msg.state);
          }
        }
      };
      worker.onerror = () => {
        this.handleWorkerFailure();
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  private handleWorkerFailure(): void {
    this.workerFailed = true;
    this.stepInFlight = false;
    this.offloadedSurfaces.clear();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore termination errors
      }
      this.worker = null;
    }
    for (const resolve of this.pendingExtracts.values()) {
      resolve(null);
    }
    this.pendingExtracts.clear();
  }

  public registerBackgroundSurface(
    surfaceId: CapytorioSurfaceId,
    state: CapytorioSerializedState,
    solarOutput01: number,
    simSec: number
  ): boolean {
    const worker = this.ensureWorker();
    if (!worker) return false;
    this.offloadedSurfaces.add(surfaceId);
    const msg: CapytorioBgSimInboundMessage = {
      type: 'register_surface',
      surfaceId,
      state,
      solarOutput01,
      simSec,
    };
    worker.postMessage(msg);
    return true;
  }

  public unregisterBackgroundSurface(surfaceId: CapytorioSurfaceId): void {
    this.offloadedSurfaces.delete(surfaceId);
    this.latestSummaries.delete(surfaceId);
    if (this.worker) {
      const msg: CapytorioBgSimInboundMessage = {
        type: 'unregister_surface',
        surfaceId,
      };
      this.worker.postMessage(msg);
      if (this.offloadedSurfaces.size === 0 && this.pendingExtracts.size === 0) {
        this.dispose();
      }
    }
  }

  public dispatchBackgroundStep(
    dtSec: number,
    solarOutput01: number,
    universeSimSec: number
  ): boolean {
    if (!this.worker || this.workerFailed || this.offloadedSurfaces.size === 0) {
      return false;
    }
    if (this.stepInFlight) return true; // Backpressure: skip overlapping tick until worker finishes
    this.stepInFlight = true;
    const msg: CapytorioBgSimInboundMessage = {
      type: 'step_tick',
      dtSec,
      solarOutput01,
      universeSimSec,
    };
    this.worker.postMessage(msg);
    return true;
  }

  public extractSurfaceAsync(
    surfaceId: CapytorioSurfaceId
  ): Promise<CapytorioSerializedState | null> {
    if (!this.worker || this.workerFailed || !this.offloadedSurfaces.has(surfaceId)) {
      return Promise.resolve(null);
    }
    this.offloadedSurfaces.delete(surfaceId);
    this.latestSummaries.delete(surfaceId);
    const requestId = this.nextRequestId++;
    return new Promise((resolve) => {
      this.pendingExtracts.set(requestId, resolve);
      const msg: CapytorioBgSimInboundMessage = {
        type: 'extract_surface',
        requestId,
        surfaceId,
      };
      this.worker!.postMessage(msg);
    });
  }

  public dispose(): void {
    this.stepInFlight = false;
    this.offloadedSurfaces.clear();
    this.latestSummaries.clear();
    for (const resolve of this.pendingExtracts.values()) {
      resolve(null);
    }
    this.pendingExtracts.clear();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore
      }
      this.worker = null;
    }
  }
}
