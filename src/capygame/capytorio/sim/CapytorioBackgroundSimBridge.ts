/**
 * Main-thread bridge for `capytorioBackgroundSim.worker.ts`.
 *
 * Lazily spawns a single Web Worker only when inactive multi-planet surfaces are
 * registered in a Worker-capable browser. Provides backpressure-guarded 5 Hz
 * background stepping, cached HUD summaries, and clean surface state extraction
 * on planet switch—with automatic zero-throw synchronous fallback in Node.js tests.
 */

import {
  getCapytorioLuaCatalogInfo,
  getHydratedCapytorioCatalogSnapshot,
  isCapytorioCatalogHydrated,
} from '../core/CapytorioData';
import type {
  CapytorioBackgroundWorkerTechContext,
  CapytorioSurfaceSnapshot,
} from '../core/CapytorioSaveEnvelope';
import type { CapytorioSurfaceId } from './CapytorioSurfaceState';
import type {
  CapytorioBgSimInboundMessage,
  CapytorioBgSimOutboundMessage,
  CapytorioBgSurfaceCheckpoint,
  CapytorioBgSurfaceSummary,
} from '../workers/capytorioBackgroundSim.worker';

export interface CapytorioBgWorkerLike {
  onmessage: ((ev: MessageEvent<CapytorioBgSimOutboundMessage>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage(msg: CapytorioBgSimInboundMessage): void;
  terminate(): void;
}

export class CapytorioBackgroundSimBridge {
  private worker: CapytorioBgWorkerLike | null = null;
  private workerFailed = false;
  private stepInFlight = false;
  private syncedCatalogVersion = -1;
  private nextRequestId = 1;
  private readonly workerFactory?: () => CapytorioBgWorkerLike | null;
  private onCheckpointsUpdated: ((surfaceIds: CapytorioSurfaceId[]) => void) | null = null;
  private readonly offloadedSurfaces = new Set<CapytorioSurfaceId>();
  private readonly latestSummaries = new Map<CapytorioSurfaceId, CapytorioBgSurfaceSummary>();
  private readonly latestSnapshots = new Map<CapytorioSurfaceId, CapytorioBgSurfaceCheckpoint>();
  private readonly pendingExtracts = new Map<
    number,
    (state: CapytorioSurfaceSnapshot | null) => void
  >();
  private readonly pendingSnapshotAlls = new Map<
    number,
    (snapshots: CapytorioBgSurfaceCheckpoint[]) => void
  >();

  public constructor(workerFactory?: () => CapytorioBgWorkerLike | null) {
    this.workerFactory = workerFactory;
  }

  public setOnCheckpointsUpdated(cb: ((surfaceIds: CapytorioSurfaceId[]) => void) | null): void {
    this.onCheckpointsUpdated = cb;
  }

  public isAvailable(): boolean {
    if (this.workerFailed) return false;
    if (this.workerFactory) return true;
    return typeof Worker !== 'undefined';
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

  public getLatestSnapshot(surfaceId: CapytorioSurfaceId): CapytorioBgSurfaceCheckpoint | null {
    return this.latestSnapshots.get(surfaceId) ?? null;
  }

  private ensureWorker(): CapytorioBgWorkerLike | null {
    if (this.workerFailed) return null;
    if (!this.workerFactory && typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;
    try {
      const worker: CapytorioBgWorkerLike | null = this.workerFactory
        ? this.workerFactory()
        : new Worker(new URL('../workers/capytorioBackgroundSim.worker.ts', import.meta.url), {
            type: 'module',
          });
      if (!worker) {
        this.workerFailed = true;
        return null;
      }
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
          if (msg.checkpoints && msg.checkpoints.length > 0) {
            const updatedIds: CapytorioSurfaceId[] = [];
            for (let i = 0; i < msg.checkpoints.length; i++) {
              const cp = msg.checkpoints[i];
              if (this.offloadedSurfaces.has(cp.surfaceId)) {
                this.latestSnapshots.set(cp.surfaceId, cp);
                updatedIds.push(cp.surfaceId);
              }
            }
            if (updatedIds.length > 0) {
              this.onCheckpointsUpdated?.(updatedIds);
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
          if (
            this.offloadedSurfaces.size === 0 &&
            this.pendingExtracts.size === 0 &&
            this.pendingSnapshotAlls.size === 0
          ) {
            this.dispose();
          }
          return;
        }
        if (msg.type === 'snapshots_ready') {
          const updatedIds: CapytorioSurfaceId[] = [];
          for (let i = 0; i < msg.snapshots.length; i++) {
            const cp = msg.snapshots[i];
            if (this.offloadedSurfaces.has(cp.surfaceId)) {
              this.latestSnapshots.set(cp.surfaceId, cp);
              updatedIds.push(cp.surfaceId);
            }
          }
          if (updatedIds.length > 0) {
            this.onCheckpointsUpdated?.(updatedIds);
          }
          const resolve = this.pendingSnapshotAlls.get(msg.requestId);
          if (resolve) {
            this.pendingSnapshotAlls.delete(msg.requestId);
            resolve(msg.snapshots);
          }
        }
      };
      worker.onerror = () => {
        this.handleWorkerFailure();
      };
      this.worker = worker;
      this.syncedCatalogVersion = -1;
      return worker;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  private syncCatalogToWorker(worker: CapytorioBgWorkerLike): boolean {
    const info = getCapytorioLuaCatalogInfo();
    if (this.syncedCatalogVersion === info.version && info.hydrated) {
      return true;
    }
    const snapshot = getHydratedCapytorioCatalogSnapshot();
    if (!snapshot) {
      return false;
    }
    worker.postMessage({
      type: 'hydrate_catalog',
      catalog: snapshot,
    });
    this.syncedCatalogVersion = info.version;
    return true;
  }

  private handleWorkerFailure(): void {
    this.workerFailed = true;
    this.stepInFlight = false;
    this.syncedCatalogVersion = -1;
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
    for (const resolve of this.pendingSnapshotAlls.values()) {
      resolve([]);
    }
    this.pendingSnapshotAlls.clear();
  }

  public registerBackgroundSurface(
    surfaceId: CapytorioSurfaceId,
    state: CapytorioSurfaceSnapshot,
    solarOutput01: number,
    simSec: number,
    techContext?: CapytorioBackgroundWorkerTechContext
  ): boolean {
    // Never offload a surface to a browser Web Worker before the Lua recipe/entity catalog is hydrated
    // (an unhydrated worker realm would strip every assembler's recipeId during surface hydration!).
    if (!this.workerFactory && !isCapytorioCatalogHydrated()) return false;
    const worker = this.ensureWorker();
    if (!worker) return false;
    if (!this.syncCatalogToWorker(worker) && !this.workerFactory) {
      return false;
    }
    this.offloadedSurfaces.add(surfaceId);
    this.latestSnapshots.set(surfaceId, {
      surfaceId,
      state,
      lastSteppedSimSec: simSec,
    });
    const msg: CapytorioBgSimInboundMessage = {
      type: 'register_surface',
      surfaceId,
      state,
      ...(techContext ? { techContext } : {}),
      solarOutput01,
      simSec,
    };
    worker.postMessage(msg);
    return true;
  }

  public unregisterBackgroundSurface(surfaceId: CapytorioSurfaceId): void {
    this.offloadedSurfaces.delete(surfaceId);
    this.latestSummaries.delete(surfaceId);
    this.latestSnapshots.delete(surfaceId);
    if (this.worker) {
      const msg: CapytorioBgSimInboundMessage = {
        type: 'unregister_surface',
        surfaceId,
      };
      this.worker.postMessage(msg);
      if (
        this.offloadedSurfaces.size === 0 &&
        this.pendingExtracts.size === 0 &&
        this.pendingSnapshotAlls.size === 0
      ) {
        this.dispose();
      }
    }
  }

  public dispatchBackgroundStep(
    dtSec: number,
    solarOutput01: number | undefined,
    universeSimSec: number,
    includeCheckpoints = false
  ): boolean {
    if (!this.worker || this.workerFailed || this.offloadedSurfaces.size === 0) {
      return false;
    }
    if (this.stepInFlight) return true; // Backpressure: skip overlapping tick until worker finishes
    this.stepInFlight = true;
    const msg: CapytorioBgSimInboundMessage = {
      type: 'step_tick',
      dtSec,
      ...(typeof solarOutput01 === 'number' ? { solarOutput01 } : {}),
      universeSimSec,
      ...(includeCheckpoints ? { includeCheckpoints: true } : {}),
    };
    this.worker.postMessage(msg);
    return true;
  }

  public requestAllSnapshotsAsync(): Promise<CapytorioBgSurfaceCheckpoint[]> {
    if (!this.worker || this.workerFailed || this.offloadedSurfaces.size === 0) {
      return Promise.resolve([]);
    }
    const requestId = this.nextRequestId++;
    return new Promise((resolve) => {
      this.pendingSnapshotAlls.set(requestId, resolve);
      const msg: CapytorioBgSimInboundMessage = {
        type: 'snapshot_all',
        requestId,
      };
      this.worker!.postMessage(msg);
    });
  }

  public extractSurfaceAsync(
    surfaceId: CapytorioSurfaceId
  ): Promise<CapytorioSurfaceSnapshot | null> {
    if (!this.worker || this.workerFailed || !this.offloadedSurfaces.has(surfaceId)) {
      return Promise.resolve(null);
    }
    this.offloadedSurfaces.delete(surfaceId);
    this.latestSummaries.delete(surfaceId);
    this.latestSnapshots.delete(surfaceId);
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
    this.syncedCatalogVersion = -1;
    this.offloadedSurfaces.clear();
    this.latestSummaries.clear();
    this.latestSnapshots.clear();
    for (const resolve of this.pendingExtracts.values()) {
      resolve(null);
    }
    this.pendingExtracts.clear();
    for (const resolve of this.pendingSnapshotAlls.values()) {
      resolve([]);
    }
    this.pendingSnapshotAlls.clear();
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
