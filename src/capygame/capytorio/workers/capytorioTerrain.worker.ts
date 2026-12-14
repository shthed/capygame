/// <reference lib="webworker" />

/**
 * Off-thread WebAssembly SIMD multi-planet terrain, gameplay chunk & WorldGen preview baker for Capytorio.
 * Generates seed-faithful macro clipmaps, orbital globe pyramids, live 32x32 gameplay chunks
 * (tiles + ores + trees), and WorldGen Drawer preview bitmaps for all 5 Space Age planets
 * (`capys_world`, `lava_world`, `swamp_world`, `zappy_world`, `penguin_world`) using zero-copy transferable ArrayBuffers.
 */

import type { CapytorioMapGenConfig } from '../core/CapytorioMapExchangeCodec';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  bakePlanetEquirectangularMap,
  resetMacroTerrainKernelCache,
} from '../mapgen/CapytorioMacroTerrainKernel';
import {
  bakeCapytorioClipmapChunkForWorker,
  bakeCapytorioGameplayChunkForWorker,
  renderCapytorioPlanetPreviewRgba,
  scanCapytorioResourceChunksForWorker,
} from '../mapgen/CapytorioTerrainGen';

export type CapytorioTerrainWorkerInboundMessage =
  | {
      type: 'set_config';
      revision: number;
      planetId?: CapytorioPlanetId;
      config: CapytorioMapGenConfig;
    }
  | {
      type: 'bake_chunk';
      revision: number;
      planetId?: CapytorioPlanetId;
      scale: number;
      cx: number;
      cy: number;
    }
  | {
      type: 'bake_gameplay_chunk';
      revision: number;
      planetId?: CapytorioPlanetId;
      cx: number;
      cy: number;
    }
  | {
      type: 'scan_resource_chunks';
      revision: number;
      planetId?: CapytorioPlanetId;
      chunkCoords: Int32Array;
    }
  | {
      type: 'bake_worldgen_preview';
      requestId: number;
      planetId: CapytorioPlanetId;
      config: CapytorioMapGenConfig;
      scale: number;
      chunksPerAxis: number;
      centerChunkX?: number;
      centerChunkY?: number;
    }
  | {
      type: 'bake_planet_map';
      revision: number;
      planetId?: CapytorioPlanetId;
      width: number;
      height: number;
      includeOrbitalPyramid?: boolean;
    };

export type CapytorioTerrainWorkerOutboundMessage =
  | {
      type: 'chunk_ready';
      revision: number;
      planetId: CapytorioPlanetId;
      scale: number;
      cx: number;
      cy: number;
      rgba: Uint8Array;
    }
  | {
      type: 'gameplay_chunk_ready';
      revision: number;
      planetId: CapytorioPlanetId;
      cx: number;
      cy: number;
      tileIds: Int16Array;
      resKind: Int8Array;
      resAmount: Int32Array;
      treeStyle: Uint8Array;
      treeOffX: Int8Array;
      treeOffZ: Int8Array;
      spawnerCoords: Int16Array;
      cliffMask: Uint8Array;
      cliffTerrace: Int16Array;
      cliffTerraceWeight: Uint8Array;
    }
  | {
      type: 'resource_chunks_ready';
      revision: number;
      planetId: CapytorioPlanetId;
      chunkMeta: Int32Array;
      packedEntries: Int32Array;
    }
  | {
      type: 'worldgen_preview_ready';
      requestId: number;
      size: number;
      rgba: Uint8Array;
    }
  | {
      type: 'planet_map_ready';
      revision: number;
      planetId: CapytorioPlanetId;
      width: number;
      height: number;
      rgba: Uint8Array;
      avgColorHex: number;
      landFraction: number;
      regionalSize?: number;
      regionalSpanTiles?: number;
      regionalRgba?: Uint8Array;
      continentalSize?: number;
      continentalSpanTiles?: number;
      continentalRgba?: Uint8Array;
    };

let activeRevision = -1;
let activePlanetId: CapytorioPlanetId = 'capys_world';
let activeConfig: CapytorioMapGenConfig | null = null;
let lastSeed = -1;

self.onmessage = (ev: MessageEvent<CapytorioTerrainWorkerInboundMessage>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'set_config') {
    if (msg.revision !== activeRevision) {
      const nextSeed = msg.config.seed >>> 0;
      activeRevision = msg.revision;
      activePlanetId = msg.planetId ?? 'capys_world';
      activeConfig = msg.config;
      // Only reset the worker WASM heap when seed changes so multi-planet kernels stay warm across switches
      if (lastSeed >= 0 && nextSeed !== lastSeed) {
        resetMacroTerrainKernelCache(true);
      }
      lastSeed = nextSeed;
    }
    return;
  }

  // WorldGen preview requests carry their own draft config and run independent of activeRevision
  if (msg.type === 'bake_worldgen_preview') {
    const preview = renderCapytorioPlanetPreviewRgba(
      msg.planetId,
      msg.config,
      msg.scale,
      msg.chunksPerAxis,
      msg.centerChunkX ?? 0,
      msg.centerChunkY ?? 0
    );
    const response: CapytorioTerrainWorkerOutboundMessage = {
      type: 'worldgen_preview_ready',
      requestId: msg.requestId,
      size: preview.size,
      rgba: preview.rgba,
    };
    self.postMessage(response, [preview.rgba.buffer]);
    return;
  }

  // Discard stale queued work immediately if mapgen revision has advanced
  if (msg.revision !== activeRevision || !activeConfig) {
    return;
  }

  if (msg.type === 'bake_gameplay_chunk') {
    const planetId = msg.planetId ?? activePlanetId;
    const chunk = bakeCapytorioGameplayChunkForWorker(
      planetId,
      activeConfig,
      msg.cx,
      msg.cy
    );
    const spawnerCoords = chunk.spawnerCoords ?? new Int16Array(0);
    const cliffMask = chunk.cliffMask ?? new Uint8Array(0);
    const cliffTerrace = chunk.cliffTerrace ?? new Int16Array(0);
    const cliffTerraceWeight = chunk.cliffTerraceWeight ?? new Uint8Array(0);
    const response: CapytorioTerrainWorkerOutboundMessage = {
      type: 'gameplay_chunk_ready',
      revision: msg.revision,
      planetId,
      cx: chunk.cx,
      cy: chunk.cy,
      tileIds: chunk.tileIds,
      resKind: chunk.resKind,
      resAmount: chunk.resAmount,
      treeStyle: chunk.treeStyle,
      treeOffX: chunk.treeOffX,
      treeOffZ: chunk.treeOffZ,
      spawnerCoords,
      cliffMask,
      cliffTerrace,
      cliffTerraceWeight,
    };
    self.postMessage(response, [
      chunk.tileIds.buffer,
      chunk.resKind.buffer,
      chunk.resAmount.buffer,
      chunk.treeStyle.buffer,
      chunk.treeOffX.buffer,
      chunk.treeOffZ.buffer,
      spawnerCoords.buffer,
      cliffMask.buffer,
      cliffTerrace.buffer,
      cliffTerraceWeight.buffer,
    ]);
    return;
  }

  if (msg.type === 'scan_resource_chunks') {
    const planetId = msg.planetId ?? activePlanetId;
    const scanned = scanCapytorioResourceChunksForWorker(
      planetId,
      activeConfig,
      msg.chunkCoords
    );
    const response: CapytorioTerrainWorkerOutboundMessage = {
      type: 'resource_chunks_ready',
      revision: msg.revision,
      planetId,
      chunkMeta: scanned.chunkMeta,
      packedEntries: scanned.packedEntries,
    };
    self.postMessage(response, [scanned.chunkMeta.buffer, scanned.packedEntries.buffer]);
    return;
  }

  if (msg.type === 'bake_chunk') {
    const planetId = msg.planetId ?? activePlanetId;
    const rgba =
      msg.scale >= 64
        ? bakeCapytorioMacroClipmapChunkRGBA(
            activeConfig,
            msg.scale,
            msg.cx,
            msg.cy,
            planetId
          )
        : bakeCapytorioClipmapChunkForWorker(
            planetId,
            activeConfig,
            msg.scale,
            msg.cx,
            msg.cy
          );
    const response: CapytorioTerrainWorkerOutboundMessage = {
      type: 'chunk_ready',
      revision: msg.revision,
      planetId,
      scale: msg.scale,
      cx: msg.cx,
      cy: msg.cy,
      rgba,
    };
    self.postMessage(response, [rgba.buffer]);
    return;
  }

  if (msg.type === 'bake_planet_map') {
    const planetId = msg.planetId ?? activePlanetId;
    const includePyramid = msg.includeOrbitalPyramid ?? msg.width >= 256;
    const result = bakePlanetEquirectangularMap(
      planetId,
      activeConfig,
      msg.width,
      msg.height,
      includePyramid
    );
    const transfers: Transferable[] = [result.rgba.buffer];
    if (result.regionalRgba) transfers.push(result.regionalRgba.buffer);
    if (result.continentalRgba) transfers.push(result.continentalRgba.buffer);
    const response: CapytorioTerrainWorkerOutboundMessage = {
      type: 'planet_map_ready',
      revision: msg.revision,
      planetId,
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
    self.postMessage(response, transfers);
  }
};
