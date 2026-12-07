/**
 * Fixed-60-UPS time-budgeted simulation scheduler for Capytorio.
 *
 * Decouples deterministic factory simulation updates (target 60 UPS, 1/60 s fixed quantum)
 * from display rendering FPS (60+ FPS). Under heavy megabase CPU load where a single tick
 * exceeds the per-frame simulation budget, the scheduler smoothly yields frames to rendering
 * so camera orbit, hero locomotion, and HUD stay responsive at ~60 FPS while UPS scales
 * down cleanly without spiral-of-death accumulator runaway.
 *
 * Zero per-frame heap allocations; pure TypeScript with zero Three.js imports.
 */

export const CAPYTORIO_FIXED_UPS_TARGET = 60;
export const CAPYTORIO_FIXED_STEP_SEC = 1 / CAPYTORIO_FIXED_UPS_TARGET;

const UPS_WINDOW_FRAMES = 60;

export interface CapytorioUpsTelemetry {
  targetUps: number;
  liveUps: number;
  avgUps: number;
  avgTickMs: number;
  maxTickMs: number;
  renderAlpha: number;
  ticksLastFrame: number;
  totalTicks: number;
  budgetThrottled: boolean;
  frameSimBudgetMs: number;
}

export class CapytorioUpsScheduler {
  private readonly targetUps: number;
  private readonly fixedStepSec: number;
  private simAccumSec = 0;
  private frameSimBudgetMs = 10.5;
  private rollingTickMs = 1.5;
  private maxRecentTickMs = 0;
  private yieldFramesRemaining = 0;
  private budgetThrottled = false;
  private ticksLastFrame = 0;
  private totalTicks = 0;

  // Fixed-size zero-allocation ring buffers for accurate rolling UPS & tick cost
  private readonly frameWallSecRing = new Float32Array(UPS_WINDOW_FRAMES);
  private readonly frameTicksRing = new Uint8Array(UPS_WINDOW_FRAMES);
  private readonly tickMsRing = new Float32Array(UPS_WINDOW_FRAMES);
  private ringWriteIdx = 0;
  private ringCount = 0;
  private tickMsWriteIdx = 0;
  private tickMsCount = 0;

  private smoothedUps: number;
  private liveUps: number;

  private readonly telemetryOut: CapytorioUpsTelemetry;

  public constructor(targetUps: number = CAPYTORIO_FIXED_UPS_TARGET) {
    this.targetUps = Math.max(15, Math.min(120, Math.round(targetUps)));
    this.fixedStepSec = 1 / this.targetUps;
    this.smoothedUps = this.targetUps;
    this.liveUps = this.targetUps;
    this.frameWallSecRing.fill(this.fixedStepSec);
    this.frameTicksRing.fill(1);
    this.tickMsRing.fill(1.0);
    this.telemetryOut = {
      targetUps: this.targetUps,
      liveUps: this.targetUps,
      avgUps: this.targetUps,
      avgTickMs: 0,
      maxTickMs: 0,
      renderAlpha: 0,
      ticksLastFrame: 0,
      totalTicks: 0,
      budgetThrottled: false,
      frameSimBudgetMs: this.frameSimBudgetMs,
    };
  }

  public getFixedStepSec(): number {
    return this.fixedStepSec;
  }

  /**
   * Tunes the per-frame main-thread simulation CPU ceiling based on the active display FPS target,
   * always reserving headroom for WebGL2 rendering, camera/hero locomotion, and HUD sync.
   */
  public setDisplayFpsTarget(fpsTarget: number): void {
    const safeFps = Math.max(24, Math.min(240, Number.isFinite(fpsTarget) ? fpsTarget : 60));
    const frameBudgetMs = 1000 / safeFps;
    // Reserve ~37% of frame time (min 4.8 ms) for WebGL2 render + camera + hero sync
    const reservedRenderMs = Math.max(4.8, frameBudgetMs * 0.37);
    this.frameSimBudgetMs = Math.max(4.5, Math.min(24.0, frameBudgetMs - reservedRenderMs));
  }

  public setFrameSimBudgetMs(budgetMs: number): void {
    if (Number.isFinite(budgetMs) && budgetMs > 1) {
      this.frameSimBudgetMs = Math.max(2.0, Math.min(40.0, budgetMs));
    }
  }

  public reset(): void {
    this.simAccumSec = 0;
    this.rollingTickMs = 1.5;
    this.maxRecentTickMs = 0;
    this.yieldFramesRemaining = 0;
    this.budgetThrottled = false;
    this.ticksLastFrame = 0;
    this.ringWriteIdx = 0;
    this.ringCount = 0;
    this.tickMsWriteIdx = 0;
    this.tickMsCount = 0;
    this.smoothedUps = this.targetUps;
    this.liveUps = this.targetUps;
    this.frameWallSecRing.fill(this.fixedStepSec);
    this.frameTicksRing.fill(1);
    this.tickMsRing.fill(1.0);
  }

  /**
   * Advances simulation using fixed `1/60 s` ticks within the frame CPU budget.
   * Returns the number of fixed ticks executed this frame.
   */
  public stepFrame(
    rawFrameDtSec: number,
    simSpeedMultiplier: number,
    stepFixedTick: (fixedDtSec: number) => void,
    nowMs: () => number = defaultNowMs
  ): number {
    const safeWallDt = Number.isFinite(rawFrameDtSec)
      ? Math.max(0.001, Math.min(0.25, rawFrameDtSec))
      : this.fixedStepSec;
    const speed = Number.isFinite(simSpeedMultiplier)
      ? Math.max(0, Math.min(8, simSpeedMultiplier))
      : 1;

    if (speed <= 0) {
      this.ticksLastFrame = 0;
      this.budgetThrottled = false;
      this.recordFrameSample(safeWallDt, 0, speed);
      return 0;
    }

    // Feed accumulator with clamped frame delta so background tab switches never cause spiral-of-death
    const maxAccumSec = this.fixedStepSec * Math.max(3, Math.ceil(speed * 3));
    this.simAccumSec = Math.min(maxAccumSec, this.simAccumSec + safeWallDt * speed);

    // If a previous megabase tick substantially exceeded our frame simulation budget,
    // yield this render frame so 60 FPS camera/hero/HUD stay silky smooth while UPS scales gracefully.
    if (this.yieldFramesRemaining > 0) {
      this.yieldFramesRemaining--;
      this.ticksLastFrame = 0;
      this.budgetThrottled = true;
      // Keep at most 1 queued tick pending during yield so UPS tracks actual capacity cleanly
      if (this.simAccumSec > this.fixedStepSec * 1.5) {
        this.simAccumSec = this.fixedStepSec * 1.5;
      }
      this.recordFrameSample(safeWallDt, 0, speed);
      return 0;
    }

    const maxTicksPerFrame = Math.max(2, Math.min(8, Math.ceil(speed * 2) + 1));
    const frameStartMs = nowMs();
    let ticksExecuted = 0;
    let frameSpentMs = 0;
    let hitBudget = false;

    while (this.simAccumSec >= this.fixedStepSec - 1e-6 && ticksExecuted < maxTicksPerFrame) {
      // Before launching a 2nd+ catch-up tick, check whether we still have CPU budget left
      if (ticksExecuted > 0) {
        const projectedEndMs = frameSpentMs + this.rollingTickMs * 0.85;
        if (frameSpentMs >= this.frameSimBudgetMs || projectedEndMs > this.frameSimBudgetMs * 1.1) {
          hitBudget = true;
          break;
        }
      }

      const tickStartMs = nowMs();
      stepFixedTick(this.fixedStepSec);
      const tickEndMs = nowMs();
      const tickMs = Math.max(0, tickEndMs - tickStartMs);

      this.simAccumSec = Math.max(0, this.simAccumSec - this.fixedStepSec);
      ticksExecuted++;
      this.totalTicks++;
      frameSpentMs = Math.max(0, tickEndMs - frameStartMs);

      // Update rolling tick duration stats (zero allocations)
      this.rollingTickMs = this.rollingTickMs * 0.82 + tickMs * 0.18;
      if (tickMs > this.maxRecentTickMs) this.maxRecentTickMs = tickMs;
      this.tickMsRing[this.tickMsWriteIdx] = tickMs;
      this.tickMsWriteIdx = (this.tickMsWriteIdx + 1) % UPS_WINDOW_FRAMES;
      if (this.tickMsCount < UPS_WINDOW_FRAMES) this.tickMsCount++;

      // If a single tick blew past the frame simulation ceiling, stop immediately and schedule
      // proportional render-only yield frames so rendering recovers to 60 FPS!
      if (tickMs > this.frameSimBudgetMs * 1.15) {
        hitBudget = true;
        const overrunRatio = tickMs / Math.max(4, this.frameSimBudgetMs);
        if (overrunRatio >= 1.35) {
          this.yieldFramesRemaining = Math.min(3, Math.floor(overrunRatio - 0.35));
        }
        // Drop excess backlog to prevent permanent catch-up spiral
        if (this.simAccumSec > this.fixedStepSec) {
          this.simAccumSec = this.fixedStepSec;
        }
        break;
      }
    }

    // Clamp lingering accumulator when throttled so UPS smoothly tracks sustainable rate
    if (hitBudget && this.simAccumSec > this.fixedStepSec * 1.25) {
      this.simAccumSec = this.fixedStepSec * 1.25;
    }

    this.ticksLastFrame = ticksExecuted;
    this.budgetThrottled = hitBudget || this.yieldFramesRemaining > 0;
    this.recordFrameSample(safeWallDt, ticksExecuted, speed);
    return ticksExecuted;
  }

  private recordFrameSample(wallDtSec: number, ticksExecuted: number, speed: number): void {
    this.frameWallSecRing[this.ringWriteIdx] = wallDtSec;
    this.frameTicksRing[this.ringWriteIdx] = ticksExecuted;
    this.ringWriteIdx = (this.ringWriteIdx + 1) % UPS_WINDOW_FRAMES;
    if (this.ringCount < UPS_WINDOW_FRAMES) this.ringCount++;

    // Compute exact rolling UPS over the last N frames (normalized to 1x when tutorial speed > 1)
    let sumWallSec = 0;
    let sumTicks = 0;
    const n = this.ringCount;
    for (let i = 0; i < n; i++) {
      sumWallSec += this.frameWallSecRing[i];
      sumTicks += this.frameTicksRing[i];
    }
    const rawUps = sumWallSec > 1e-4 ? sumTicks / sumWallSec : this.targetUps;
    const maxReportUps = this.targetUps * Math.max(1, speed);
    const clampedUps = Math.max(0, Math.min(maxReportUps, rawUps));
    this.smoothedUps = this.smoothedUps * 0.78 + clampedUps * 0.22;
    this.liveUps = Math.round(this.smoothedUps);
  }

  public getTelemetry(): CapytorioUpsTelemetry {
    let sumWallSec = 0;
    let sumTicks = 0;
    const n = Math.max(1, this.ringCount);
    for (let i = 0; i < n; i++) {
      sumWallSec += this.frameWallSecRing[i];
      sumTicks += this.frameTicksRing[i];
    }
    const avgUps = sumWallSec > 1e-4 ? Math.round(sumTicks / sumWallSec) : this.targetUps;

    let tickSum = 0;
    let tickMax = 0;
    const tn = this.tickMsCount;
    for (let i = 0; i < tn; i++) {
      const v = this.tickMsRing[i];
      tickSum += v;
      if (v > tickMax) tickMax = v;
    }
    const avgTickMs = tn > 0 ? Math.round((tickSum / tn) * 100) / 100 : 0;

    this.telemetryOut.targetUps = this.targetUps;
    this.telemetryOut.liveUps = this.liveUps;
    this.telemetryOut.avgUps = avgUps;
    this.telemetryOut.avgTickMs = avgTickMs;
    this.telemetryOut.maxTickMs = Math.round(tickMax * 100) / 100;
    this.telemetryOut.renderAlpha = Math.max(
      0,
      Math.min(1, this.simAccumSec / this.fixedStepSec)
    );
    this.telemetryOut.ticksLastFrame = this.ticksLastFrame;
    this.telemetryOut.totalTicks = this.totalTicks;
    this.telemetryOut.budgetThrottled = this.budgetThrottled;
    this.telemetryOut.frameSimBudgetMs = Math.round(this.frameSimBudgetMs * 10) / 10;
    return this.telemetryOut;
  }
}

function defaultNowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}
