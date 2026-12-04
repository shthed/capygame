/// <reference lib="webworker" />

/**
 * Off-thread procedural PBR texture baker worker.
 * Synthesizes seamless periodic fBM/Worley heightfields, 3x3 Sobel tangent-space normal maps,
 * packed ORM (AO + Roughness) maps, and cobble albedo maps with zero-copy ArrayBuffer transfers
 * so scene boot and mode transitions never stall the main thread.
 */

import {
  bakePbrSpecialPixels,
  bakePbrSurfacePixels,
  type PbrSpecialTextureKind,
  type PbrSurfaceMaterialKind,
} from './PbrTextureBakeKernel';

export type PbrBakerWorkerInboundMessage =
  | {
      type: 'bake_surface';
      jobId: number;
      generation: number;
      kind: PbrSurfaceMaterialKind;
      size: number;
    }
  | {
      type: 'bake_special';
      jobId: number;
      generation: number;
      kind: PbrSpecialTextureKind;
      size: number;
    };

export type PbrBakerWorkerOutboundMessage = {
  type: 'baked_ready';
  jobId: number;
  generation: number;
  target: 'surface' | 'special';
  kind: PbrSurfaceMaterialKind | PbrSpecialTextureKind;
  size: number;
  normalBytes: Uint8Array;
  ormBytes: Uint8Array | null;
  albedoBytes: Uint8Array | null;
};

self.onmessage = (ev: MessageEvent<PbrBakerWorkerInboundMessage>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'bake_surface') {
    const baked = bakePbrSurfacePixels(msg.kind, msg.size);
    const transfers: Transferable[] = [baked.normalBytes.buffer];
    if (baked.ormBytes) transfers.push(baked.ormBytes.buffer);
    if (baked.albedoBytes) transfers.push(baked.albedoBytes.buffer);
    const response: PbrBakerWorkerOutboundMessage = {
      type: 'baked_ready',
      jobId: msg.jobId,
      generation: msg.generation,
      target: 'surface',
      kind: msg.kind,
      size: baked.size,
      normalBytes: baked.normalBytes,
      ormBytes: baked.ormBytes,
      albedoBytes: baked.albedoBytes,
    };
    self.postMessage(response, transfers);
    return;
  }

  if (msg.type === 'bake_special') {
    const baked = bakePbrSpecialPixels(msg.kind, msg.size);
    const transfers: Transferable[] = [baked.normalBytes.buffer];
    const response: PbrBakerWorkerOutboundMessage = {
      type: 'baked_ready',
      jobId: msg.jobId,
      generation: msg.generation,
      target: 'special',
      kind: msg.kind,
      size: baked.size,
      normalBytes: baked.normalBytes,
      ormBytes: null,
      albedoBytes: null,
    };
    self.postMessage(response, transfers);
  }
};
