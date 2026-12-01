/**
 * Asynchronous off-thread bridge to `capytorioTerrain.worker.ts` with automatic revision
 * invalidation, in-flight deduplication, LRU chunk caching, and synchronous fallback when
 * Web Workers are unavailable (such as Node.js unit tests).
 */

import type { CapytorioMapGenConfig } from './FactorioMapExchangeCodec';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  bakeNauvisPlanetEquirectangularMap,
} from './CapytorioMacroTerrainKernel';
import type {
  CapytorioTerrainWorkerInboundMessage,
  CapytorioTerrainWorkerOutboundMessage,
} from './capytorioTerrain.worker';

export interface BakedNauvisPlanetSurfaceMap {
  readonly revision: number;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
  readonly avgColorHex: number;
  readonly landFraction: number;
  readonly regionalSize?: number;
  readonly regionalSpanTiles?: number;
  readonly regionalRgba?: Uint8Array;
  readonly continentalSize?: number;
  readonly continentalSpanTiles?: number;
  readonly continentalRgba?: Uint8Array;
}

const MAX_WORKER_CACHED_CHUNKS = 384;
const MAX_INFLIGHT_CHUNKS = 32;
export const DEFAULT_NAUVIS_PLANET_MAP_WIDTH = 512;
export const DEFAULT_NAUVIS_PLANET_MAP_HEIGHT = 256;

export class CapytorioTerrainWorkerBridge {
  private worker: Worker | null = null;
  private workerBroken = false;
  private syncedRevision = -1;
  private activeConfig: CapytorioMapGenConfig | null = null;

  private readonly cachedChunks = new Map<string, Uint8Array>();
  private readonly inFlightChunkKeys = new Set<string>();

  private planetMap: BakedNauvisPlanetSurfaceMap | null = null;
  private planetMapRequestedRev = -1;
  private planetMapListeners: Array<(map: BakedNauvisPlanetSurfaceMap) => void> = [];

  private ensureWorker(): Worker | null {
    if (this.workerBroken || typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker) {
      return this.worker;
    }
    try {
      const worker = new Worker(
        new URL('./capytorioTerrain.worker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.onmessage = (ev: MessageEvent<CapytorioTerrainWorkerOutboundMessage>) => {
        this.handleWorkerMessage(ev.data);
      };
      worker.onerror = () => {
        this.workerBroken = true;
        this.inFlightChunkKeys.clear();
        if (this.worker) {
          this.worker.onmessage = null;
          this.worker.onerror = null;
          try {
            this.worker.terminate();
          } catch {
            // ignore termination errors
          }
          this.worker = null;
        }
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerBroken = true;
      return null;
    }
  }

  private handleWorkerMessage(msg: CapytorioTerrainWorkerOutboundMessage): void {
    if (!msg || msg.revision !== this.syncedRevision) {
      return;
    }

    if (msg.type === 'chunk_ready') {
      const key = `${msg.scale}:${msg.cx},${msg.cy}`;
      this.inFlightChunkKeys.delete(key);
      this.storeCachedChunk(key, msg.rgba);
      return;
    }

    if (msg.type === 'planet_map_ready') {
      const baked: BakedNauvisPlanetSurfaceMap = {
        revision: msg.revision,
        width: msg.width,
        height: msg.height,
        rgba: msg.rgba,
        avgColorHex: msg.avgColorHex,
        landFraction: msg.landFraction,
        regionalSize: msg.regionalSize,
        regionalSpanTiles: msg.regionalSpanTiles,
        regionalRgba: msg.regionalRgba,
        continentalSize: msg.continentalSize,
        continentalSpanTiles: msg.continentalSpanTiles,
        continentalRgba: msg.continentalRgba,
      };
      this.planetMap = baked;
      for (let i = 0; i < this.planetMapListeners.length; i++) {
        this.planetMapListeners[i](baked);
      }
    }
  }

  private storeCachedChunk(key: string, rgba: Uint8Array): void {
    this.cachedChunks.delete(key);
    this.cachedChunks.set(key, rgba);
    if (this.cachedChunks.size > MAX_WORKER_CACHED_CHUNKS) {
      const oldest = this.cachedChunks.keys().next().value;
      if (oldest !== undefined) {
        this.cachedChunks.delete(oldest);
      }
    }
  }

  /**
   * Synchronizes the active mapgen configuration and revision with the worker.
   * Clears stale chunk caches and queues a background equirectangular planet map bake.
   */
  public syncConfig(
    revision: number,
    config: CapytorioMapGenConfig,
    autoBakePlanetMap: boolean = true
  ): void {
    if (this.syncedRevision === revision && this.activeConfig) {
      return;
    }
    this.syncedRevision = revision;
    this.activeConfig = config;
    this.cachedChunks.clear();
    this.inFlightChunkKeys.clear();
    this.planetMap = null;
    this.planetMapRequestedRev = -1;

    const worker = this.ensureWorker();
    if (worker) {
      const msg: CapytorioTerrainWorkerInboundMessage = {
        type: 'set_config',
        revision,
        config,
      };
      worker.postMessage(msg);
      if (autoBakePlanetMap) {
        this.requestPlanetMap(
          DEFAULT_NAUVIS_PLANET_MAP_WIDTH,
          DEFAULT_NAUVIS_PLANET_MAP_HEIGHT
        );
      }
    }
  }

  /** Returns true when an active off-thread Web Worker is available for async baking. */
  public isWorkerActive(): boolean {
    return this.ensureWorker() !== null;
  }

  /**
   * Returns a cached coarse clipmap chunk (`scale >= 64`) immediately if ready.
   * If not yet baked and the Web Worker is active, queues an async off-thread bake (0 ms stall)
   * and returns `null` until delivered. When no Worker exists, returns `null` so the caller can
   * bake synchronously within its frame budget.
   */
  public getOrQueueMacroChunk(
    scale: number,
    cx: number,
    cy: number
  ): Uint8Array | null {
    const safeScale = Math.max(1, Math.round(scale));
    const key = `${safeScale}:${cx},${cy}`;
    const existing = this.cachedChunks.get(key);
    if (existing) {
      this.cachedChunks.delete(key);
      this.cachedChunks.set(key, existing);
      return existing;
    }

    const worker = this.ensureWorker();
    if (!worker || !this.activeConfig) {
      return null;
    }

    if (
      !this.inFlightChunkKeys.has(key) &&
      this.inFlightChunkKeys.size < MAX_INFLIGHT_CHUNKS
    ) {
      this.inFlightChunkKeys.add(key);
      const msg: CapytorioTerrainWorkerInboundMessage = {
        type: 'bake_chunk',
        revision: this.syncedRevision,
        scale: safeScale,
        cx,
        cy,
      };
      worker.postMessage(msg);
    }
    return null;
  }

  /** Synchronously bakes a coarse chunk on the calling thread (used for `flushVisibleRings` or non-Worker environments). */
  public bakeMacroChunkSync(
    scale: number,
    cx: number,
    cy: number
  ): Uint8Array | null {
    if (!this.activeConfig) return null;
    const safeScale = Math.max(1, Math.round(scale));
    const key = `${safeScale}:${cx},${cy}`;
    const existing = this.cachedChunks.get(key);
    if (existing) return existing;
    const rgba = bakeCapytorioMacroClipmapChunkRGBA(
      this.activeConfig,
      safeScale,
      cx,
      cy
    );
    this.storeCachedChunk(key, rgba);
    return rgba;
  }

  /** Queues an off-thread bake of the equirectangular Nauvis planet map (or bakes sync if forced). */
  public requestPlanetMap(
    width: number = DEFAULT_NAUVIS_PLANET_MAP_WIDTH,
    height: number = DEFAULT_NAUVIS_PLANET_MAP_HEIGHT,
    allowSyncFallback: boolean = false
  ): BakedNauvisPlanetSurfaceMap | null {
    if (this.planetMap && this.planetMap.revision === this.syncedRevision) {
      return this.planetMap;
    }
    if (!this.activeConfig) return null;

    const worker = this.ensureWorker();
    if (worker) {
      if (this.planetMapRequestedRev !== this.syncedRevision) {
        this.planetMapRequestedRev = this.syncedRevision;
        const msg: CapytorioTerrainWorkerInboundMessage = {
          type: 'bake_planet_map',
          revision: this.syncedRevision,
          width,
          height,
        };
        worker.postMessage(msg);
      }
      return null;
    }

    if (allowSyncFallback) {
      const result = bakeNauvisPlanetEquirectangularMap(
        this.activeConfig,
        width,
        height
      );
      const baked: BakedNauvisPlanetSurfaceMap = {
        revision: this.syncedRevision,
        width: result.width,
        height: result.height,
        rgba: result.rgba,
        avgColorHex: result.avgColorHex,
        landFraction: result.landFraction,
        regionalSize: result.regionalSize,
        regionalSpanTiles: result.regionalSpanTiles,
        regionalRgba: result.regionalRgba,
        continentalSize: result.continentalSize,
        continentalSpanTiles: result.continentalSpanTiles,
        continentalRgba: result.continentalRgba,
      };
      this.planetMap = baked;
      for (let i = 0; i < this.planetMapListeners.length; i++) {
        this.planetMapListeners[i](baked);
      }
      return baked;
    }

    return null;
  }

  public getBakedPlanetMap(): BakedNauvisPlanetSurfaceMap | null {
    return this.planetMap && this.planetMap.revision === this.syncedRevision
      ? this.planetMap
      : null;
  }

  public onPlanetMapReady(
    listener: (map: BakedNauvisPlanetSurfaceMap) => void
  ): () => void {
    this.planetMapListeners.push(listener);
    if (this.planetMap && this.planetMap.revision === this.syncedRevision) {
      listener(this.planetMap);
    }
    return () => {
      const idx = this.planetMapListeners.indexOf(listener);
      if (idx >= 0) {
        this.planetMapListeners.splice(idx, 1);
      }
    };
  }

  public dispose(): void {
    this.planetMapListeners.length = 0;
    this.cachedChunks.clear();
    this.inFlightChunkKeys.clear();
    this.planetMap = null;
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      try {
        this.worker.terminate();
      } catch {
        // ignore termination errors
      }
      this.worker = null;
    }
  }
}
