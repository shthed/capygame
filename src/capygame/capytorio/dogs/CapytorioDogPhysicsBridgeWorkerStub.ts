/**
 * No-op `CapytorioDogPhysicsBridge` stub used inside Web Worker bundles
 * (such as `capytorioBackgroundSim.worker.ts`) so Vite/Rolldown never
 * recursively compiles a duplicate nested `capytorioDogPhysics.worker.ts`
 * sub-bundle for background surfaces that already run off the main thread.
 *
 * `CapytorioSausageDogSystem` checks `isAvailable()` and cleanly uses its
 * synchronous off-thread fallback when `false`.
 */
export class CapytorioDogPhysicsBridge {
  public isAvailable(): boolean {
    return false;
  }

  public isActive(): boolean {
    return false;
  }

  public getCompletedStepCount(): number {
    return 0;
  }

  public takeCompletedBuffer(): Float32Array | null {
    return null;
  }

  public releaseBuffer(_buf: Float32Array): void {
    // No-op in worker stub
  }

  public isInFlight(): boolean {
    return false;
  }

  public acquireWriteBuffer(): Float32Array | null {
    return null;
  }

  public dispatchBuffer(_buf: Float32Array): boolean {
    return false;
  }

  public invalidateInFlightGeneration(): void {
    // No-op in worker stub
  }

  public invalidateGeneration(): void {
    // No-op in worker stub
  }

  public dispose(): void {
    // No-op in worker stub
  }
}
