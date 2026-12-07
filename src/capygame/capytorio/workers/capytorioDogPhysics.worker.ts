/// <reference lib="webworker" />

// Dedicated Web Worker for Capytorio Sausage Dog elastic PBD spine solving and
// 3-pass AABB-pruned dog-vs-dog circle separation using zero-copy transferable Float32Arrays.

import { stepDogPhysicsBuffer } from '../dogs/CapytorioDogPhysicsKernel';

interface DogPhysicsWorkerMessage {
  type: 'step';
  buffer: ArrayBuffer;
}

const workerScope = self as DedicatedWorkerGlobalScope;

workerScope.onmessage = (event: MessageEvent<DogPhysicsWorkerMessage>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'step' || !(msg.buffer instanceof ArrayBuffer)) return;
  const view = new Float32Array(msg.buffer);
  stepDogPhysicsBuffer(view);
  workerScope.postMessage(
    {
      type: 'step_done',
      buffer: view.buffer,
    },
    [view.buffer]
  );
};
