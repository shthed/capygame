/// <reference lib="webworker" />

/**
 * Off-thread WebAssembly SIMD Nauvis macro terrain & planetary globe baker for Capytorio.
 * Uses transferable ArrayBuffers for zero-copy RGBA delivery to CapytorioPlanetarySurfaceLayer
 * and SeamlessUniverseSimulator with 0 ms main-thread stall.
 */

import type { CapytorioMapGenConfig } from './FactorioMapExchangeCodec';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  bakeNauvisPlanetEquirectangularMap,
  resetMacroTerrainKernelCache,
} from './CapytorioMacroTerrainKernel';

export type CapytorioTerrainWorkerInboundMessage =
  | {
      type: 'set_config';
      revision: number;
      config: CapytorioMapGenConfig;
    }
  | {
      type: 'bake_chunk';
      revision: number;
      scale: number;
      cx: number;
      cy: number;
    }
  | {
      type: 'bake_planet_map';
      revision: number;
      width: number;
      height: number;
    };

export type CapytorioTerrainWorkerOutboundMessage =
  | {
      type: 'chunk_ready';
      revision: number;
      scale: number;
      cx: number;
      cy: number;
      rgba: Uint8Array;
    }
  | {
      type: 'planet_map_ready';
      revision: number;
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
let activeConfig: CapytorioMapGenConfig | null = null;

self.onmessage = (ev: MessageEvent<CapytorioTerrainWorkerInboundMessage>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'set_config') {
    if (msg.revision !== activeRevision) {
      activeRevision = msg.revision;
      activeConfig = msg.config;
      // Isolated worker WASM heap can be safely reset on config change to keep memory flat
      resetMacroTerrainKernelCache(true);
    }
    return;
  }

  // Discard stale queued work immediately if mapgen revision has advanced
  if (msg.revision !== activeRevision || !activeConfig) {
    return;
  }

  if (msg.type === 'bake_chunk') {
    const rgba = bakeCapytorioMacroClipmapChunkRGBA(
      activeConfig,
      msg.scale,
      msg.cx,
      msg.cy
    );
    const response: CapytorioTerrainWorkerOutboundMessage = {
      type: 'chunk_ready',
      revision: msg.revision,
      scale: msg.scale,
      cx: msg.cx,
      cy: msg.cy,
      rgba,
    };
    self.postMessage(response, [rgba.buffer]);
    return;
  }

  if (msg.type === 'bake_planet_map') {
    const result = bakeNauvisPlanetEquirectangularMap(
      activeConfig,
      msg.width,
      msg.height,
      true
    );
    const transfers: Transferable[] = [result.rgba.buffer];
    if (result.regionalRgba) transfers.push(result.regionalRgba.buffer);
    if (result.continentalRgba) transfers.push(result.continentalRgba.buffer);
    const response: CapytorioTerrainWorkerOutboundMessage = {
      type: 'planet_map_ready',
      revision: msg.revision,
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
