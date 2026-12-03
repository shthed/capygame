/**
 * Asynchronous off-thread bridge to `capytorioTerrain.worker.ts` with automatic revision
 * invalidation, in-flight deduplication, multi-planet equirectangular globe caching,
 * LRU chunk caching, and synchronous fallback when Web Workers are unavailable (e.g. Node.js tests).
 */

import type { CapytorioMapGenConfig } from './FactorioMapExchangeCodec';
import {
  CAPYTORIO_PLANET_IDS,
  type CapytorioPlanetId,
} from '../OrbitalFlightPhysics';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  bakePlanetEquirectangularMap,
} from './CapytorioMacroTerrainKernel';
import type {
  CapytorioTerrainWorkerInboundMessage,
  CapytorioTerrainWorkerOutboundMessage,
} from './capytorioTerrain.worker';

export interface BakedNauvisPlanetSurfaceMap {
  readonly planetId: CapytorioPlanetId;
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
const SOLAR_PLANET_OVERVIEW_WIDTH = 256;
const SOLAR_PLANET_OVERVIEW_HEIGHT = 128;

export class CapytorioTerrainWorkerBridge {
  private worker: Worker | null = null;
  private workerBroken = false;
  private syncedRevision = -1;
  private syncedPlanetId: CapytorioPlanetId = 'nauvis';
  private activeConfig: CapytorioMapGenConfig | null = null;

  private readonly cachedChunks = new Map<string, Uint8Array>();
  private readonly inFlightChunkKeys = new Set<string>();

  private planetMap: BakedNauvisPlanetSurfaceMap | null = null;
  private readonly planetMapsByPlanet = new Map<CapytorioPlanetId, BakedNauvisPlanetSurfaceMap>();
  private readonly requestedPlanetMapKeys = new Set<string>();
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
      const key = `${msg.planetId}:${msg.scale}:${msg.cx},${msg.cy}`;
      this.inFlightChunkKeys.delete(key);
      this.storeCachedChunk(key, msg.rgba);
      return;
    }

    if (msg.type === 'planet_map_ready') {
      const baked: BakedNauvisPlanetSurfaceMap = {
        planetId: msg.planetId ?? 'nauvis',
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
      this.planetMapsByPlanet.set(baked.planetId, baked);
      if (baked.planetId === this.syncedPlanetId) {
        this.planetMap = baked;
      }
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
   * Synchronizes the active mapgen configuration, revision, and planet with the worker.
   * Clears stale chunk caches and queues background equirectangular planet maps for the active
   * planet (full 4-tier pyramid) plus the remaining CapySol planets (256x128 solar-system globes).
   */
  public syncConfig(
    revision: number,
    config: CapytorioMapGenConfig,
    autoBakePlanetMap: boolean = true,
    planetId: CapytorioPlanetId = 'nauvis'
  ): void {
    if (
      this.syncedRevision === revision &&
      this.syncedPlanetId === planetId &&
      this.activeConfig
    ) {
      return;
    }
    const revisionChanged = !this.activeConfig || this.syncedRevision !== revision;
    this.syncedRevision = revision;
    this.syncedPlanetId = planetId;
    this.activeConfig = config;
    this.cachedChunks.clear();
    this.inFlightChunkKeys.clear();
    this.requestedPlanetMapKeys.clear();
    if (revisionChanged) {
      this.planetMapsByPlanet.clear();
    }
    this.planetMap = this.planetMapsByPlanet.get(planetId) ?? null;

    const worker = this.ensureWorker();
    if (worker) {
      const msg: CapytorioTerrainWorkerInboundMessage = {
        type: 'set_config',
        revision,
        planetId,
        config,
      };
      worker.postMessage(msg);
      if (autoBakePlanetMap) {
        this.requestPlanetMapForPlanet(
          planetId,
          DEFAULT_NAUVIS_PLANET_MAP_WIDTH,
          DEFAULT_NAUVIS_PLANET_MAP_HEIGHT,
          true,
          false
        );
        // Queue background equirectangular maps for the other 4 CapySol planets so the solar system is 100% live
        for (let i = 0; i < CAPYTORIO_PLANET_IDS.length; i++) {
          const otherId = CAPYTORIO_PLANET_IDS[i];
          if (otherId === planetId) continue;
          const existing = this.planetMapsByPlanet.get(otherId);
          if (existing && !revisionChanged) continue;
          this.requestPlanetMapForPlanet(
            otherId,
            SOLAR_PLANET_OVERVIEW_WIDTH,
            SOLAR_PLANET_OVERVIEW_HEIGHT,
            false,
            false
          );
        }
      }
    }
  }

  /** Returns true when an active off-thread Web Worker is available for async baking. */
  public isWorkerActive(): boolean {
    return this.ensureWorker() !== null;
  }

  public getOrQueueMacroChunk(
    scale: number,
    cx: number,
    cy: number
  ): Uint8Array | null {
    const safeScale = Math.max(1, Math.round(scale));
    const key = `${this.syncedPlanetId}:${safeScale}:${cx},${cy}`;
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
        planetId: this.syncedPlanetId,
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
    const key = `${this.syncedPlanetId}:${safeScale}:${cx},${cy}`;
    const existing = this.cachedChunks.get(key);
    if (existing) return existing;
    const rgba = bakeCapytorioMacroClipmapChunkRGBA(
      this.activeConfig,
      safeScale,
      cx,
      cy,
      this.syncedPlanetId
    );
    this.storeCachedChunk(key, rgba);
    return rgba;
  }

  /** Queues an off-thread bake of any Space Age planet's equirectangular globe (or bakes sync if forced). */
  public requestPlanetMapForPlanet(
    planetId: CapytorioPlanetId,
    width: number = DEFAULT_NAUVIS_PLANET_MAP_WIDTH,
    height: number = DEFAULT_NAUVIS_PLANET_MAP_HEIGHT,
    includeOrbitalPyramid: boolean = width >= 256,
    allowSyncFallback: boolean = false
  ): BakedNauvisPlanetSurfaceMap | null {
    const existing = this.planetMapsByPlanet.get(planetId);
    const needsPyramidUpgrade =
      includeOrbitalPyramid && existing && !existing.regionalRgba;
    if (existing && existing.revision === this.syncedRevision && !needsPyramidUpgrade) {
      return existing;
    }
    if (!this.activeConfig) return null;

    const reqKey = `${this.syncedRevision}:${planetId}:${width}x${height}:${includeOrbitalPyramid ? 1 : 0}`;
    const worker = this.ensureWorker();
    if (worker) {
      if (!this.requestedPlanetMapKeys.has(reqKey)) {
        this.requestedPlanetMapKeys.add(reqKey);
        const msg: CapytorioTerrainWorkerInboundMessage = {
          type: 'bake_planet_map',
          revision: this.syncedRevision,
          planetId,
          width,
          height,
          includeOrbitalPyramid,
        };
        worker.postMessage(msg);
      }
      return existing ?? null;
    }

    if (allowSyncFallback) {
      const result = bakePlanetEquirectangularMap(
        planetId,
        this.activeConfig,
        width,
        height,
        includeOrbitalPyramid
      );
      const baked: BakedNauvisPlanetSurfaceMap = {
        planetId,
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
      this.planetMapsByPlanet.set(planetId, baked);
      if (planetId === this.syncedPlanetId) {
        this.planetMap = baked;
      }
      return baked;
    }

    return existing ?? null;
  }

  /** Queues an off-thread bake of the active planet map (backwards-compatible helper). */
  public requestPlanetMap(
    width: number = DEFAULT_NAUVIS_PLANET_MAP_WIDTH,
    height: number = DEFAULT_NAUVIS_PLANET_MAP_HEIGHT,
    allowSyncFallback: boolean = false
  ): BakedNauvisPlanetSurfaceMap | null {
    return this.requestPlanetMapForPlanet(
      this.syncedPlanetId,
      width,
      height,
      width >= 256,
      allowSyncFallback
    );
  }

  public getBakedPlanetMap(planetId: CapytorioPlanetId = this.syncedPlanetId): BakedNauvisPlanetSurfaceMap | null {
    const map = this.planetMapsByPlanet.get(planetId) ?? (planetId === this.syncedPlanetId ? this.planetMap : null);
    if (!map) return null;
    return map;
  }

  public onPlanetMapReady(
    listener: (map: BakedNauvisPlanetSurfaceMap) => void
  ): () => void {
    this.planetMapListeners.push(listener);
    for (const map of this.planetMapsByPlanet.values()) {
      listener(map);
    }
    return () => {
      const idx = this.planetMapListeners.indexOf(listener);
      if (idx >= 0) this.planetMapListeners.splice(idx, 1);
    };
  }

  public dispose(): void {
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
    this.cachedChunks.clear();
    this.inFlightChunkKeys.clear();
    this.requestedPlanetMapKeys.clear();
    this.planetMapsByPlanet.clear();
    this.planetMapListeners.length = 0;
    this.planetMap = null;
  }
}
