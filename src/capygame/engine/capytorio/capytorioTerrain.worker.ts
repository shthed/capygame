/// <reference lib="webworker" />

/**
 * Off-thread WebAssembly SIMD multi-planet macro terrain & planetary globe baker for Capytorio.
 * Generates seed-faithful terrain & orbital globe pyramids for all 5 Space Age planets
 * (`nauvis`, `vulcanus`, `gleba`, `fulgora`, `aquilo`) using transferable ArrayBuffers for
 * zero-copy RGBA delivery with 0 ms main-thread stall.
 */

import type { CapytorioMapGenConfig } from './FactorioMapExchangeCodec';
import type { CapytorioPlanetId } from '../OrbitalFlightPhysics';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  bakePlanetEquirectangularMap,
  resetMacroTerrainKernelCache,
} from './CapytorioMacroTerrainKernel';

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
let activePlanetId: CapytorioPlanetId = 'nauvis';
let activeConfig: CapytorioMapGenConfig | null = null;
let lastSeed = -1;

self.onmessage = (ev: MessageEvent<CapytorioTerrainWorkerInboundMessage>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'set_config') {
    if (msg.revision !== activeRevision) {
      const nextSeed = msg.config.seed >>> 0;
      activeRevision = msg.revision;
      activePlanetId = msg.planetId ?? 'nauvis';
      activeConfig = msg.config;
      // Only reset the worker WASM heap when seed changes so multi-planet kernels stay warm across switches
      if (lastSeed >= 0 && nextSeed !== lastSeed) {
        resetMacroTerrainKernelCache(true);
      }
      lastSeed = nextSeed;
    }
    return;
  }

  // Discard stale queued work immediately if mapgen revision has advanced
  if (msg.revision !== activeRevision || !activeConfig) {
    return;
  }

  if (msg.type === 'bake_chunk') {
    const planetId = msg.planetId ?? activePlanetId;
    const rgba = bakeCapytorioMacroClipmapChunkRGBA(
      activeConfig,
      msg.scale,
      msg.cx,
      msg.cy,
      planetId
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
