/**
 * Double-buffered transferable Web Worker bridge for Capytorio Sausage Dog PBD physics.
 *
 * Manages two pre-allocated `Float32Array` ping-pong buffers (zero per-frame allocations)
 * so the main thread packs the current frame's dog spines into buffer A while reading the
 * solved result of the previous frame from buffer B. Automatically falls back cleanly to
 * synchronous main-thread stepping in Node.js tests or browsers without Web Worker support.
 */

import {
  createDogPhysicsBuffer,
  DOG_PHYS_HDR_GENERATION,
} from './CapytorioDogPhysicsKernel';

const IDLE_SHUTDOWN_MS = 12_000;

export class CapytorioDogPhysicsBridge {
  private worker: Worker | null = null;
  private workerDisabled = false;
  private freeBuffers: Float32Array[] = [];
  private completedBuffer: Float32Array | null = null;
  private inFlight = false;
  private validGeneration = 1;
  private nextDispatchGen = 1;
  private completedSteps = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  public isAvailable(): boolean {
    return !this.workerDisabled && typeof Worker !== 'undefined';
  }

  public isActive(): boolean {
    return this.worker !== null && !this.workerDisabled;
  }

  public getCompletedStepCount(): number {
    return this.completedSteps;
  }

  private ensureInitialized(): boolean {
    if (this.workerDisabled || typeof Worker === 'undefined') return false;
    if (this.worker) return true;
    try {
      const worker = new Worker(new URL('../workers/capytorioDogPhysics.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent) => {
        const msg = event.data as { type?: string; buffer?: ArrayBuffer } | null;
        if (!msg || msg.type !== 'step_done' || !(msg.buffer instanceof ArrayBuffer)) return;
        this.inFlight = false;
        const view = new Float32Array(msg.buffer);
        const gen = view[DOG_PHYS_HDR_GENERATION] | 0;
        if (gen < this.validGeneration) {
          // Stale buffer returned after a reset/hydration — recycle silently
          this.freeBuffers.push(view);
        } else {
          if (this.completedBuffer) {
            this.freeBuffers.push(this.completedBuffer);
          }
          this.completedBuffer = view;
          this.completedSteps++;
        }
        this.scheduleIdleShutdown();
      };
      worker.onerror = () => {
        this.workerDisabled = true;
        this.dispose();
      };
      worker.onmessageerror = () => {
        this.workerDisabled = true;
        this.dispose();
      };
      this.worker = worker;
      if (this.freeBuffers.length === 0 && !this.completedBuffer) {
        this.freeBuffers.push(createDogPhysicsBuffer(), createDogPhysicsBuffer());
      }
      return true;
    } catch {
      this.workerDisabled = true;
      return false;
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleShutdown(): void {
    this.clearIdleTimer();
    if (!this.worker || this.inFlight) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (!this.inFlight) {
        this.terminateWorkerOnly();
      }
    }, IDLE_SHUTDOWN_MS);
    (this.idleTimer as unknown as { unref?: () => void }).unref?.();
  }

  private terminateWorkerOnly(): void {
    this.clearIdleTimer();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore termination errors
      }
      this.worker = null;
    }
    this.inFlight = false;
  }

  /**
   * Takes the latest completed solved buffer from the worker (if any).
   * Caller MUST return it via `releaseBuffer(buf)` after unpacking so zero allocations occur.
   */
  public takeCompletedBuffer(): Float32Array | null {
    const buf = this.completedBuffer;
    if (!buf) return null;
    this.completedBuffer = null;
    return buf;
  }

  public releaseBuffer(buf: Float32Array): void {
    if (buf.byteLength > 0 && this.freeBuffers.length < 2) {
      this.freeBuffers.push(buf);
    }
  }

  public isInFlight(): boolean {
    return this.inFlight;
  }

  /**
   * Acquires a pre-allocated Float32Array to pack the current tick's dog spines.
   * Returns `null` if the worker is busy or unavailable (caller skips dispatch cleanly).
   */
  public acquireWriteBuffer(): Float32Array | null {
    if (this.inFlight) return null;
    if (!this.ensureInitialized()) return null;
    const buf = this.freeBuffers.pop() ?? null;
    if (!buf) return null;
    buf[DOG_PHYS_HDR_GENERATION] = this.nextDispatchGen++;
    return buf;
  }

  /**
   * Transfers `buf` zero-copy to the physics worker for off-thread PBD + pair separation.
   */
  public dispatchBuffer(buf: Float32Array): boolean {
    if (!this.worker || this.workerDisabled) {
      this.releaseBuffer(buf);
      return false;
    }
    this.clearIdleTimer();
    this.inFlight = true;
    try {
      this.worker.postMessage(
        {
          type: 'step',
          buffer: buf.buffer,
        },
        [buf.buffer]
      );
      return true;
    } catch {
      this.inFlight = false;
      this.workerDisabled = true;
      this.dispose();
      return false;
    }
  }

  /**
   * Invalidates any in-flight worker result after a synchronous main-thread fallback
   * without wiping `completedSteps`, so late responses cannot overwrite newer spines.
   */
  public invalidateInFlightGeneration(): void {
    this.validGeneration = ++this.nextDispatchGen;
    if (this.completedBuffer) {
      this.releaseBuffer(this.completedBuffer);
      this.completedBuffer = null;
    }
  }

  /**
   * Invalidates any in-flight worker result (called on `reset()` or `hydrate()`).
   */
  public invalidateGeneration(): void {
    this.invalidateInFlightGeneration();
    this.completedSteps = 0;
  }

  public dispose(): void {
    this.terminateWorkerOnly();
    this.completedBuffer = null;
    this.freeBuffers.length = 0;
    this.completedSteps = 0;
  }
}
