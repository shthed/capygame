/**
 * Asynchronous off-thread bridge to `capytorioTerrain.worker.ts` with automatic revision
 * invalidation, in-flight deduplication, multi-planet equirectangular globe caching,
 * LRU macro clipmap caching, velocity-aware 32x32 gameplay chunk lookahead prefetching,
 * async WorldGen preview rendering with stale-request cancellation, and synchronous fallback
 * when Web Workers are unavailable (e.g. Node.js tests).
 */

import type { CapytorioMapGenConfig } from '../core/CapytorioMapExchangeCodec';
import {
  CAPYTORIO_PLANET_IDS,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  bakePlanetEquirectangularMap,
} from './CapytorioMacroTerrainKernel';
import {
  getOrBakeCapytorioClipmapChunkRGBA,
  hasCachedCapytorioGameplayChunk,
  injectPrebakedCapytorioGameplayChunk,
  renderCapytorioPlanetPreviewRgba,
} from './CapytorioTerrainGen';
import type {
  CapytorioTerrainWorkerInboundMessage,
  CapytorioTerrainWorkerOutboundMessage,
} from '../workers/capytorioTerrain.worker';

export interface BakedCapysWorldPlanetSurfaceMap {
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

export interface WorldGenPreviewResult {
  readonly size: number;
  readonly rgba: Uint8Array;
}

const MAX_WORKER_CACHED_CHUNKS = 768;
const MAX_INFLIGHT_CHUNKS = 36;
const MAX_INFLIGHT_CHUNKS_PER_SCALE = 10;
const MAX_INFLIGHT_GAMEPLAY_CHUNKS = 12;
const GAMEPLAY_CHUNK_SIZE = 32;
export const DEFAULT_CAPYS_WORLD_PLANET_MAP_WIDTH = 512;
export const DEFAULT_CAPYS_WORLD_PLANET_MAP_HEIGHT = 256;
const SOLAR_PLANET_OVERVIEW_WIDTH = 256;
const SOLAR_PLANET_OVERVIEW_HEIGHT = 128;

// Reusable scratch ordering buffer for lookahead prefetch ring (zero per-frame allocations)
const _prefetchOrderCx = new Int32Array(25);
const _prefetchOrderCy = new Int32Array(25);
const _prefetchOrderScore = new Float32Array(25);

let activeSharedTerrainBridge: CapytorioTerrainWorkerBridge | null = null;
let fallbackPreviewBridge: CapytorioTerrainWorkerBridge | null = null;
let fallbackPreviewIdleTimer: ReturnType<typeof setTimeout> | null = null;
const FALLBACK_PREVIEW_IDLE_SHUTDOWN_MS = 30_000;

export function disposeFallbackCapytorioPreviewBridge(): void {
  if (fallbackPreviewIdleTimer !== null) {
    clearTimeout(fallbackPreviewIdleTimer);
    fallbackPreviewIdleTimer = null;
  }
  if (fallbackPreviewBridge) {
    fallbackPreviewBridge.dispose();
    fallbackPreviewBridge = null;
  }
}

function scheduleFallbackPreviewIdleShutdown(): void {
  if (fallbackPreviewIdleTimer !== null) {
    clearTimeout(fallbackPreviewIdleTimer);
  }
  fallbackPreviewIdleTimer = setTimeout(() => {
    fallbackPreviewIdleTimer = null;
    if (fallbackPreviewBridge) {
      fallbackPreviewBridge.dispose();
      fallbackPreviewBridge = null;
    }
  }, FALLBACK_PREVIEW_IDLE_SHUTDOWN_MS);
  (fallbackPreviewIdleTimer as { unref?: () => void }).unref?.();
}

export function registerSharedCapytorioTerrainBridge(
  bridge: CapytorioTerrainWorkerBridge | null
): void {
  activeSharedTerrainBridge = bridge;
  if (bridge && fallbackPreviewBridge && fallbackPreviewBridge !== bridge) {
    disposeFallbackCapytorioPreviewBridge();
  }
}

/**
 * Renders a WorldGen Drawer planet preview off-thread on the shared WASM SIMD terrain worker
 * (with automatic synchronous fallback when Web Workers are unavailable).
 */
export function renderCapytorioPlanetPreviewRgbaAsync(
  planetId: CapytorioPlanetId,
  config: CapytorioMapGenConfig,
  scale: number = 4,
  chunksPerAxis: number = 4
): Promise<WorldGenPreviewResult> {
  const usingFallback = !activeSharedTerrainBridge && typeof Worker !== 'undefined';
  const bridge =
    activeSharedTerrainBridge ??
    (usingFallback
      ? (fallbackPreviewBridge ?? (fallbackPreviewBridge = new CapytorioTerrainWorkerBridge()))
      : null);
  if (!bridge) {
    return Promise.resolve(
      renderCapytorioPlanetPreviewRgba(planetId, config, scale, chunksPerAxis)
    );
  }
  if (usingFallback) {
    scheduleFallbackPreviewIdleShutdown();
  }
  return bridge.renderWorldGenPreviewAsync(planetId, config, scale, chunksPerAxis).finally(() => {
    if (usingFallback && fallbackPreviewBridge === bridge) {
      scheduleFallbackPreviewIdleShutdown();
    }
  });
}

export class CapytorioTerrainWorkerBridge {
  private worker: Worker | null = null;
  private workerBroken = false;
  private syncedRevision = -1;
  private syncedPlanetId: CapytorioPlanetId = 'capys_world';
  private syncedConfigSignature = '';
  private activeConfig: CapytorioMapGenConfig | null = null;

  private readonly cachedChunks = new Map<string, Uint8Array>();
  private readonly inFlightChunkKeys = new Set<string>();
  private readonly inFlightCountByScale = new Map<number, number>();
  private readonly inFlightGameplayChunkKeys = new Set<string>();

  // Velocity-aware gameplay chunk prefetch tracking (zero allocations per frame)
  private lastPrefetchRevision = -1;
  private lastPrefetchPlanet: CapytorioPlanetId = 'capys_world';
  private lastPrefetchCx = Number.NaN;
  private lastPrefetchCy = Number.NaN;
  private lastPrefetchDirX = 0;
  private lastPrefetchDirZ = 0;
  private gameplayChunksHydratedCount = 0;

  // WorldGen preview request tracking (stale requests resolve cleanly or fall back on crash)
  private nextPreviewRequestId = 1;
  private readonly pendingPreviewResolvers = new Map<
    number,
    {
      resolve: (res: WorldGenPreviewResult) => void;
      fallback: () => WorldGenPreviewResult;
    }
  >();

  private planetMap: BakedCapysWorldPlanetSurfaceMap | null = null;
  private readonly planetMapsByPlanet = new Map<CapytorioPlanetId, BakedCapysWorldPlanetSurfaceMap>();
  private readonly requestedPlanetMapKeys = new Set<string>();
  private planetMapListeners: Array<(map: BakedCapysWorldPlanetSurfaceMap) => void> = [];

  private ensureWorker(): Worker | null {
    if (this.workerBroken || typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker) {
      return this.worker;
    }
    try {
      const worker = new Worker(
        new URL('../workers/capytorioTerrain.worker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.onmessage = (ev: MessageEvent<CapytorioTerrainWorkerOutboundMessage>) => {
        this.handleWorkerMessage(ev.data);
      };
      worker.onerror = () => {
        this.workerBroken = true;
        this.inFlightChunkKeys.clear();
        this.inFlightCountByScale.clear();
        this.inFlightGameplayChunkKeys.clear();
        this.rejectPendingPreviewsWithFallback();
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

  private rejectPendingPreviewsWithFallback(): void {
    if (this.pendingPreviewResolvers.size === 0) return;
    const entries = Array.from(this.pendingPreviewResolvers.values());
    this.pendingPreviewResolvers.clear();
    for (let i = 0; i < entries.length; i++) {
      entries[i].resolve(entries[i].fallback());
    }
  }

  private handleWorkerMessage(msg: CapytorioTerrainWorkerOutboundMessage): void {
    if (!msg) return;

    if (msg.type === 'worldgen_preview_ready') {
      const entry = this.pendingPreviewResolvers.get(msg.requestId);
      this.pendingPreviewResolvers.delete(msg.requestId);
      if (entry) {
        entry.resolve({ size: msg.size, rgba: msg.rgba });
      }
      return;
    }

    if (msg.type === 'planet_map_ready') {
      const pId = msg.planetId ?? 'capys_world';
      const existing = this.planetMapsByPlanet.get(pId);
      // Never let an older lower-resolution overview overwrite an already-baked full pyramid at the same revision
      if (
        existing &&
        existing.revision === this.syncedRevision &&
        existing.regionalRgba &&
        !msg.regionalRgba
      ) {
        return;
      }
      const baked: BakedCapysWorldPlanetSurfaceMap = {
        planetId: pId,
        revision: this.syncedRevision,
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
      return;
    }

    if (msg.revision !== this.syncedRevision) {
      return;
    }

    if (msg.type === 'gameplay_chunk_ready') {
      const key = `${msg.planetId}:${msg.cx},${msg.cy}`;
      this.inFlightGameplayChunkKeys.delete(key);
      if (
        injectPrebakedCapytorioGameplayChunk(msg.revision, msg.planetId, {
          cx: msg.cx,
          cy: msg.cy,
          tileIds: msg.tileIds,
          resKind: msg.resKind,
          resAmount: msg.resAmount,
          treeStyle: msg.treeStyle,
          treeOffX: msg.treeOffX,
          treeOffZ: msg.treeOffZ,
          spawnerCoords: msg.spawnerCoords,
          cliffMask: msg.cliffMask,
          cliffTerrace: msg.cliffTerrace,
          cliffTerraceWeight: msg.cliffTerraceWeight,
        })
      ) {
        this.gameplayChunksHydratedCount++;
      }
      return;
    }

    if (msg.type === 'chunk_ready') {
      const key = `${msg.planetId}:${msg.scale}:${msg.cx},${msg.cy}`;
      if (this.inFlightChunkKeys.delete(key)) {
        const prevCount = this.inFlightCountByScale.get(msg.scale) ?? 0;
        if (prevCount <= 1) {
          this.inFlightCountByScale.delete(msg.scale);
        } else {
          this.inFlightCountByScale.set(msg.scale, prevCount - 1);
        }
      }
      this.storeCachedChunk(key, msg.rgba);
      return;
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
    planetId: CapytorioPlanetId = 'capys_world'
  ): void {
    if (
      this.syncedRevision === revision &&
      this.syncedPlanetId === planetId &&
      this.activeConfig
    ) {
      return;
    }
    const nextConfigSignature = JSON.stringify(config);
    const configChanged = !this.activeConfig || this.syncedConfigSignature !== nextConfigSignature;
    this.syncedRevision = revision;
    this.syncedPlanetId = planetId;
    this.syncedConfigSignature = nextConfigSignature;
    this.activeConfig = config;
    this.cachedChunks.clear();
    this.inFlightChunkKeys.clear();
    this.inFlightCountByScale.clear();
    this.inFlightGameplayChunkKeys.clear();
    this.requestedPlanetMapKeys.clear();
    this.lastPrefetchCx = Number.NaN;
    this.lastPrefetchCy = Number.NaN;
    if (configChanged) {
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
        // Only bake the active planet immediately so off-planet Space Age maps (Lava World/Swamp World/Penguin World)
        // never clog the single worker for seconds and starve high-altitude macro clipmap chunks!
        this.requestPlanetMapForPlanet(
          planetId,
          DEFAULT_CAPYS_WORLD_PLANET_MAP_WIDTH,
          DEFAULT_CAPYS_WORLD_PLANET_MAP_HEIGHT,
          true,
          false
        );
      }
    }
  }

  /** Queues off-thread overview globes for all non-active CapySol planets when entering orbit/Solar Map. */
  public requestSolarSystemOverviewPlanetMaps(): void {
    if (!this.activeConfig) return;
    const worker = this.ensureWorker();
    if (!worker) return;
    for (let i = 0; i < CAPYTORIO_PLANET_IDS.length; i++) {
      const otherId = CAPYTORIO_PLANET_IDS[i];
      if (otherId === this.syncedPlanetId) continue;
      const existing = this.planetMapsByPlanet.get(otherId);
      if (existing) continue;
      this.requestPlanetMapForPlanet(
        otherId,
        SOLAR_PLANET_OVERVIEW_WIDTH,
        SOLAR_PLANET_OVERVIEW_HEIGHT,
        false,
        false
      );
    }
  }

  /** Returns true when an active off-thread Web Worker is available for async baking. */
  public isWorkerActive(): boolean {
    return this.ensureWorker() !== null;
  }

  public getGameplayChunksHydratedCount(): number {
    return this.gameplayChunksHydratedCount;
  }

  /**
   * Velocity-aware off-thread lookahead prefetching for 32x32 Capytorio gameplay chunks
   * (terrain + ores + trees). Zero per-frame allocations when remaining inside the same chunk.
   * Returns the number of newly queued worker requests.
   */
  public prefetchGameplayChunksAround(
    tileX: number,
    tileZ: number,
    radiusChunks: number = 2
  ): number {
    if (!Number.isFinite(tileX) || !Number.isFinite(tileZ) || !this.activeConfig) {
      return 0;
    }
    const cx = Math.floor(tileX / GAMEPLAY_CHUNK_SIZE);
    const cy = Math.floor(tileZ / GAMEPLAY_CHUNK_SIZE);
    if (
      cx === this.lastPrefetchCx &&
      cy === this.lastPrefetchCy &&
      this.syncedRevision === this.lastPrefetchRevision &&
      this.syncedPlanetId === this.lastPrefetchPlanet
    ) {
      return 0;
    }

    const dirX = Number.isFinite(this.lastPrefetchCx) ? Math.sign(cx - this.lastPrefetchCx) : 0;
    const dirZ = Number.isFinite(this.lastPrefetchCy) ? Math.sign(cy - this.lastPrefetchCy) : 0;
    if (dirX !== 0 || dirZ !== 0) {
      this.lastPrefetchDirX = dirX;
      this.lastPrefetchDirZ = dirZ;
    }
    this.lastPrefetchCx = cx;
    this.lastPrefetchCy = cy;
    this.lastPrefetchRevision = this.syncedRevision;
    this.lastPrefetchPlanet = this.syncedPlanetId;

    const worker = this.ensureWorker();
    if (!worker) return 0;

    const r = Math.max(1, Math.min(2, Math.trunc(radiusChunks)));
    let count = 0;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = cx + dx;
        const ty = cy + dz;
        if (hasCachedCapytorioGameplayChunk(tx, ty)) continue;
        // Prioritize chunks directly ahead of travel direction and closest to camera/hero
        const distSq = dx * dx + dz * dz;
        const aheadDot = dx * this.lastPrefetchDirX + dz * this.lastPrefetchDirZ;
        _prefetchOrderCx[count] = tx;
        _prefetchOrderCy[count] = ty;
        _prefetchOrderScore[count] = distSq - aheadDot * 1.25;
        count++;
      }
    }

    // Simple insertion sort over <= 25 candidates (zero allocations)
    for (let i = 1; i < count; i++) {
      const sc = _prefetchOrderScore[i];
      const px = _prefetchOrderCx[i];
      const py = _prefetchOrderCy[i];
      let j = i - 1;
      while (j >= 0 && _prefetchOrderScore[j] > sc) {
        _prefetchOrderScore[j + 1] = _prefetchOrderScore[j];
        _prefetchOrderCx[j + 1] = _prefetchOrderCx[j];
        _prefetchOrderCy[j + 1] = _prefetchOrderCy[j];
        j--;
      }
      _prefetchOrderScore[j + 1] = sc;
      _prefetchOrderCx[j + 1] = px;
      _prefetchOrderCy[j + 1] = py;
    }

    let queued = 0;
    for (let i = 0; i < count; i++) {
      if (this.inFlightGameplayChunkKeys.size >= MAX_INFLIGHT_GAMEPLAY_CHUNKS) break;
      const tx = _prefetchOrderCx[i];
      const ty = _prefetchOrderCy[i];
      const key = `${this.syncedPlanetId}:${tx},${ty}`;
      if (this.inFlightGameplayChunkKeys.has(key)) continue;
      this.inFlightGameplayChunkKeys.add(key);
      const msg: CapytorioTerrainWorkerInboundMessage = {
        type: 'bake_gameplay_chunk',
        revision: this.syncedRevision,
        planetId: this.syncedPlanetId,
        cx: tx,
        cy: ty,
      };
      worker.postMessage(msg);
      queued++;
    }
    return queued;
  }

  /**
   * Renders a WorldGen Drawer planet preview off-thread using the worker's WASM SIMD kernel,
   * automatically falling back to synchronous rendering when Web Workers are unavailable.
   */
  public renderWorldGenPreviewAsync(
    planetId: CapytorioPlanetId,
    config: CapytorioMapGenConfig,
    scale: number = 4,
    chunksPerAxis: number = 4
  ): Promise<WorldGenPreviewResult> {
    const worker = this.ensureWorker();
    if (!worker) {
      return Promise.resolve(
        renderCapytorioPlanetPreviewRgba(planetId, config, scale, chunksPerAxis)
      );
    }
    const requestId = this.nextPreviewRequestId++;
    return new Promise<WorldGenPreviewResult>((resolve) => {
      this.pendingPreviewResolvers.set(requestId, {
        resolve,
        fallback: () => renderCapytorioPlanetPreviewRgba(planetId, config, scale, chunksPerAxis),
      });
      const msg: CapytorioTerrainWorkerInboundMessage = {
        type: 'bake_worldgen_preview',
        requestId,
        planetId,
        config,
        scale,
        chunksPerAxis,
      };
      worker.postMessage(msg);
    });
  }

  public getCachedMacroChunk(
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
    return null;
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

    const scaleInFlight = this.inFlightCountByScale.get(safeScale) ?? 0;
    if (
      !this.inFlightChunkKeys.has(key) &&
      this.inFlightChunkKeys.size < MAX_INFLIGHT_CHUNKS &&
      scaleInFlight < MAX_INFLIGHT_CHUNKS_PER_SCALE
    ) {
      this.inFlightChunkKeys.add(key);
      this.inFlightCountByScale.set(safeScale, scaleInFlight + 1);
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

  /** Synchronously bakes a clipmap chunk on the calling thread (used for `flushVisibleRings` or non-Worker environments). */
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
    const rgba =
      safeScale >= 64
        ? bakeCapytorioMacroClipmapChunkRGBA(
            this.activeConfig,
            safeScale,
            cx,
            cy,
            this.syncedPlanetId
          )
        : getOrBakeCapytorioClipmapChunkRGBA(safeScale, cx, cy);
    this.storeCachedChunk(key, rgba);
    return rgba;
  }

  /** Queues an off-thread bake of any Space Age planet's equirectangular globe (or bakes sync if forced). */
  public requestPlanetMapForPlanet(
    planetId: CapytorioPlanetId,
    width: number = DEFAULT_CAPYS_WORLD_PLANET_MAP_WIDTH,
    height: number = DEFAULT_CAPYS_WORLD_PLANET_MAP_HEIGHT,
    includeOrbitalPyramid: boolean = width >= 256,
    allowSyncFallback: boolean = false
  ): BakedCapysWorldPlanetSurfaceMap | null {
    const existing = this.planetMapsByPlanet.get(planetId);
    const needsPyramidUpgrade =
      includeOrbitalPyramid && existing && !existing.regionalRgba;
    if (existing && !needsPyramidUpgrade) {
      return existing;
    }
    if (!this.activeConfig) return null;

    const reqKey = `${this.syncedRevision}:${planetId}:${width}x${height}:${includeOrbitalPyramid ? 1 : 0}`;
    const worker = this.ensureWorker();
    const wantImmediateLightweightSync =
      allowSyncFallback && !existing && !includeOrbitalPyramid && width <= 128;
    if (worker && !wantImmediateLightweightSync) {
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
      const baked: BakedCapysWorldPlanetSurfaceMap = {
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
    width: number = DEFAULT_CAPYS_WORLD_PLANET_MAP_WIDTH,
    height: number = DEFAULT_CAPYS_WORLD_PLANET_MAP_HEIGHT,
    allowSyncFallback: boolean = false
  ): BakedCapysWorldPlanetSurfaceMap | null {
    return this.requestPlanetMapForPlanet(
      this.syncedPlanetId,
      width,
      height,
      width >= 256,
      allowSyncFallback
    );
  }

  public getBakedPlanetMap(planetId: CapytorioPlanetId = this.syncedPlanetId): BakedCapysWorldPlanetSurfaceMap | null {
    const map = this.planetMapsByPlanet.get(planetId) ?? (planetId === this.syncedPlanetId ? this.planetMap : null);
    if (!map) return null;
    return map;
  }

  public onPlanetMapReady(
    listener: (map: BakedCapysWorldPlanetSurfaceMap) => void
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
    if (activeSharedTerrainBridge === this) {
      activeSharedTerrainBridge = null;
    }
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
    this.inFlightCountByScale.clear();
    this.inFlightGameplayChunkKeys.clear();
    this.rejectPendingPreviewsWithFallback();
    this.requestedPlanetMapKeys.clear();
    this.planetMapsByPlanet.clear();
    this.planetMapListeners.length = 0;
    this.planetMap = null;
  }
}
