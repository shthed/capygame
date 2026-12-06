import {
  PerformanceAnalysisSnapshot,
  ProfilerActionEvent,
  ProfilerDistrictBreakdown,
  ProfilerModuleMetric,
  ProfilerPhaseId,
} from './GpuEngineTypes';
import {
  COUNTER_COUNT,
  GAUGE_COUNT,
  PROFILER_COUNTER_DEFS,
  PROFILER_GAUGE_DEFS,
  PROFILER_SUB_PHASE_DEFS,
  SUB_PHASE_COUNT,
  counterFrame,
  gaugeValues,
  resetProfilerHooksFrame,
  setProfilerHooksEnabled,
  setProfilerHooksScope,
  subPhaseFrameMs,
} from './ProfilerHooks';

export const PROFILER_PHASES: readonly ProfilerPhaseId[] = [
  'input_camera',
  'physics_bridge',
  'biomechanics',
  'world_simulation',
  'district_gameplay',
  'cosmic_universe',
  'chrono_vessel',
  'vfx_particles',
  'sightline_occlusion',
  'scene_graph_matrices',
  'gpu_shadow_cascade',
  'gpu_render_submit',
  'telemetry_hud',
] as const;

export const PROFILER_PHASE_LABELS: Record<ProfilerPhaseId, string> = {
  input_camera: 'Input & Camera Orbit',
  physics_bridge: 'Rapier3D & Physics Bridge',
  biomechanics: 'Capy-Snake & Foot Kinematics',
  world_simulation: 'Day/Night, Water & Flora',
  district_gameplay: 'Active District Logic',
  cosmic_universe: 'Cosmic Scales & N-Body SPH',
  chrono_vessel: 'Chrono-Vessel Rig & Optics',
  vfx_particles: 'GPU Particles & Sun Motes',
  sightline_occlusion: 'Sightline Ray Occlusion',
  scene_graph_matrices: 'Scene Matrix Transforms',
  gpu_shadow_cascade: 'Shadow Cascade Rig',
  gpu_render_submit: 'GPU Render & Post-FX Passes',
  telemetry_hud: 'Governor & HUD Telemetry',
};

const PHASE_COUNT = PROFILER_PHASES.length;
const PHASE_INDEX_MAP: Record<ProfilerPhaseId, number> = Object.create(null);
for (let i = 0; i < PROFILER_PHASES.length; i++) {
  PHASE_INDEX_MAP[PROFILER_PHASES[i]] = i;
}
const GPU_RENDER_SUBMIT_IDX = PHASE_INDEX_MAP.gpu_render_submit;
const DISTRICT_IDX = PHASE_INDEX_MAP.district_gameplay;
const HISTORY_LEN = 60;
const MAX_EVENTS = 24;

export class PerformanceProfiler {
  private enabled = false;
  private readonly startTimestampMs: number;

  // Zero-allocation per-frame timing storage
  private readonly phaseStartTimes = new Float64Array(PHASE_COUNT);
  private readonly curFrameMs = new Float32Array(PHASE_COUNT);
  private readonly history = new Float32Array(PHASE_COUNT * HISTORY_LEN);
  private readonly sortScratch = new Float32Array(HISTORY_LEN);
  private writeIdx = 0;
  private sampleCount = 0;

  // CPU and GPU frame metrics
  private totalCpuMs = 0;
  private gpuExecutionMs = 0;
  private readonly gpuHistory = new Float32Array(HISTORY_LEN);
  private gpuWriteIdx = 0;
  private gpuSampleCount = 0;

  // WebGL2 Disjoint Timer Query state (non-blocking)
  private glContext: WebGL2RenderingContext | null = null;
  private timerExt: any = null;
  private queryActive: WebGLQuery | null = null;
  private queryPending: WebGLQuery | null = null;
  private timerAvailable = false;

  // Action and event trace ring buffer
  private readonly recentEvents: ProfilerActionEvent[] = [];
  private nextEventId = 1;

  // Nested `district_gameplay` sub-phase timers, rebuild counters & frame timestamps (see ProfilerHooks)
  private readonly subHistory = new Float32Array(SUB_PHASE_COUNT * HISTORY_LEN);
  private readonly counterHistory = new Float32Array(COUNTER_COUNT * HISTORY_LEN);
  private readonly frameEndTimes = new Float64Array(HISTORY_LEN);

  constructor(startTimestampMs: number = Date.now()) {
    this.startTimestampMs = startTimestampMs;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    setProfilerHooksEnabled(val);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /** Last GPU execution sample (timer query when available, else render-submit CPU estimate). */
  public getGpuExecutionMs(): number {
    return this.gpuExecutionMs;
  }

  /** Rolling average GPU execution time across recent samples (zero allocations). */
  public getAvgGpuExecutionMs(): number {
    const count = this.gpuSampleCount;
    if (count <= 0) return this.gpuExecutionMs;
    let sum = 0;
    for (let s = 0; s < count; s++) sum += this.gpuHistory[s];
    return sum / count;
  }

  public getTotalCpuMs(): number {
    return this.totalCpuMs;
  }

  /** Rolling average CPU time for a single top-level profiler phase (zero allocations). */
  public getAvgPhaseMs(phase: ProfilerPhaseId): number {
    const idx = PHASE_INDEX_MAP[phase];
    const count = this.sampleCount;
    if (idx === undefined || count <= 0) return 0;
    const base = idx * HISTORY_LEN;
    let sum = 0;
    for (let s = 0; s < count; s++) sum += this.history[base + s];
    return sum / count;
  }

  /** Rolling average total CPU time summed across all top-level phases (zero allocations). */
  public getAvgTotalCpuMs(): number {
    const count = this.sampleCount;
    if (count <= 0) return this.totalCpuMs;
    let sum = 0;
    for (let i = 0; i < PHASE_COUNT; i++) {
      const base = i * HISTORY_LEN;
      for (let s = 0; s < count; s++) sum += this.history[base + s];
    }
    return sum / count;
  }

  public isGpuTimerAvailable(): boolean {
    return this.timerAvailable;
  }

  public initGlContext(gl: RenderingContext | null): void {
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      this.glContext = gl;
      try {
        const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        if (ext) {
          this.timerExt = ext;
          this.timerAvailable = true;
        }
      } catch {
        this.timerExt = null;
        this.timerAvailable = false;
      }
    }
  }

  public beginFrame(): void {
    if (!this.enabled) return;
    this.curFrameMs.fill(0);
    resetProfilerHooksFrame();
    this.checkPendingGpuQuery();
  }

  public startPhase(phase: ProfilerPhaseId): void {
    if (!this.enabled) return;
    const idx = PHASE_INDEX_MAP[phase];
    if (idx !== undefined) {
      this.phaseStartTimes[idx] = performance.now();
      if (idx === DISTRICT_IDX) setProfilerHooksScope(true);
    }
  }

  public endPhase(phase: ProfilerPhaseId): void {
    if (!this.enabled) return;
    const idx = PHASE_INDEX_MAP[phase];
    if (idx !== undefined) {
      if (idx === DISTRICT_IDX) setProfilerHooksScope(false);
      const start = this.phaseStartTimes[idx];
      if (start > 0) {
        const elapsed = performance.now() - start;
        this.curFrameMs[idx] += elapsed;
        this.phaseStartTimes[idx] = 0;
      }
    }
  }

  public beginGpuRender(): void {
    if (!this.enabled) return;
    this.startPhase('gpu_render_submit');
    // Skip starting a new timer query while a pipelined query is still awaiting GPU completion
    // so multi-frame pipelined GPUs resolve real samples instead of deleting queries every frame.
    if (this.glContext && this.timerExt && !this.queryActive && !this.queryPending) {
      try {
        const q = this.glContext.createQuery();
        if (q) {
          this.glContext.beginQuery(this.timerExt.TIME_ELAPSED_EXT, q);
          this.queryActive = q;
        }
      } catch {
        // Continue safely without hardware timer
      }
    }
  }

  public endGpuRender(): void {
    if (!this.enabled) return;
    this.endPhase('gpu_render_submit');
    if (this.glContext && this.timerExt && this.queryActive) {
      try {
        this.glContext.endQuery(this.timerExt.TIME_ELAPSED_EXT);
        this.queryPending = this.queryActive;
        this.queryActive = null;
      } catch {
        this.queryActive = null;
      }
    }
  }

  private checkPendingGpuQuery(): void {
    if (!this.glContext || !this.timerExt || !this.queryPending) return;
    try {
      const gl = this.glContext;
      const ext = this.timerExt;
      const available = gl.getQueryParameter(this.queryPending, gl.QUERY_RESULT_AVAILABLE);
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);

      if (available && !disjoint) {
        const timeElapsedNs = gl.getQueryParameter(this.queryPending, gl.QUERY_RESULT);
        const timeElapsedMs = Number(timeElapsedNs) / 1000000;
        if (timeElapsedMs > 0 && timeElapsedMs < 500) {
          this.recordGpuSample(timeElapsedMs);
        }
        gl.deleteQuery(this.queryPending);
        this.queryPending = null;
      } else if (available && disjoint) {
        gl.deleteQuery(this.queryPending);
        this.queryPending = null;
      }
    } catch {
      this.queryPending = null;
    }
  }

  public recordGpuSample(ms: number): void {
    this.gpuExecutionMs = Math.round(ms * 100) / 100;
    this.gpuHistory[this.gpuWriteIdx] = this.gpuExecutionMs;
    this.gpuWriteIdx = (this.gpuWriteIdx + 1) % HISTORY_LEN;
    if (this.gpuSampleCount < HISTORY_LEN) this.gpuSampleCount++;
  }

  public endFrame(): void {
    if (!this.enabled) return;

    let sumCpu = 0;
    for (let i = 0; i < PHASE_COUNT; i++) {
      const val = this.curFrameMs[i];
      sumCpu += val;
      this.history[i * HISTORY_LEN + this.writeIdx] = val;
    }
    this.totalCpuMs = Math.round(sumCpu * 100) / 100;

    // Nested sub-phases are a breakdown of `district_gameplay`, so they are NOT added to sumCpu
    for (let i = 0; i < SUB_PHASE_COUNT; i++) {
      this.subHistory[i * HISTORY_LEN + this.writeIdx] = subPhaseFrameMs[i];
    }
    for (let i = 0; i < COUNTER_COUNT; i++) {
      this.counterHistory[i * HISTORY_LEN + this.writeIdx] = counterFrame[i];
    }
    this.frameEndTimes[this.writeIdx] = performance.now();

    // Fall back to render submit time ONLY when hardware GPU timer queries are unavailable
    if (!this.timerAvailable) {
      this.recordGpuSample(this.curFrameMs[GPU_RENDER_SUBMIT_IDX]);
    }

    this.writeIdx = (this.writeIdx + 1) % HISTORY_LEN;
    if (this.sampleCount < HISTORY_LEN) this.sampleCount++;
  }

  public dispose(): void {
    if (this.glContext) {
      try {
        if (this.queryActive) {
          this.glContext.deleteQuery(this.queryActive);
        }
        if (this.queryPending) {
          this.glContext.deleteQuery(this.queryPending);
        }
      } catch {
        // Ignore GL context-lost cleanup errors
      }
    }
    this.queryActive = null;
    this.queryPending = null;
    this.glContext = null;
    this.timerExt = null;
    this.timerAvailable = false;
  }

  public recordAction(name: string, durationMs: number, details?: string): void {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - this.startTimestampMs) / 1000);
    const mins = Math.floor(elapsedSec / 60);
    const secs = Math.floor(elapsedSec % 60);
    const elapsedLabel = `${mins}:${secs < 10 ? '0' : ''}${secs}`;

    this.recentEvents.unshift({
      id: this.nextEventId++,
      timestampMs: now,
      elapsedLabel,
      name,
      durationMs: Math.round(durationMs * 10) / 10,
      details,
    });

    if (this.recentEvents.length > MAX_EVENTS) {
      this.recentEvents.pop();
    }
  }

  public getTelemetrySnapshot(): PerformanceAnalysisSnapshot {
    const modules: ProfilerModuleMetric[] = [];
    const count = Math.max(1, this.sampleCount);

    for (let i = 0; i < PHASE_COUNT; i++) {
      const phaseId = PROFILER_PHASES[i];
      let sum = 0;
      let max = 0;

      for (let s = 0; s < count; s++) {
        const val = this.history[i * HISTORY_LEN + s];
        sum += val;
        if (val > max) max = val;
        this.sortScratch[s] = val;
      }

      this.sortScratch.subarray(0, count).sort();
      const p95Idx = Math.min(count - 1, Math.floor(count * 0.95));
      const p95 = this.sortScratch[p95Idx];
      const avg = sum / count;

      const budgetPercent = Math.round((avg / 16.67) * 1000) / 10;
      const status: 'nominal' | 'elevated' | 'critical' =
        p95 > 5.0 ? 'critical' : p95 > 2.2 ? 'elevated' : 'nominal';

      modules.push({
        id: phaseId,
        label: PROFILER_PHASE_LABELS[phaseId],
        avgMs: Math.round(avg * 100) / 100,
        p95Ms: Math.round(p95 * 100) / 100,
        maxMs: Math.round(max * 100) / 100,
        curMs: Math.round(this.curFrameMs[i] * 100) / 100,
        budgetPercent,
        status,
      });
    }

    // Sort modules by average execution time descending
    modules.sort((a, b) => b.avgMs - a.avgMs);

    const frameBudgetPercent = Math.round((this.totalCpuMs / 16.67) * 1000) / 10;
    const bottleneck: 'cpu' | 'gpu' | 'balanced' =
      this.gpuExecutionMs > this.totalCpuMs * 1.3
        ? 'gpu'
        : this.totalCpuMs > this.gpuExecutionMs * 1.3
        ? 'cpu'
        : 'balanced';

    const districtModule = modules.find((m) => m.id === 'district_gameplay');
    const districtBreakdown = this.buildDistrictBreakdown(count, districtModule?.avgMs ?? 0);

    return {
      enabled: this.enabled,
      totalCpuMs: this.totalCpuMs,
      gpuExecutionMs: this.gpuExecutionMs,
      gpuTimerAvailable: this.timerAvailable,
      bottleneck,
      frameBudgetPercent,
      modules,
      recentEvents: [...this.recentEvents],
      ...(districtBreakdown ? { districtBreakdown } : {}),
    };
  }

  /** Aggregates the nested `district_gameplay` sub-phase ring; returns undefined when no sub-phase ran. */
  private buildDistrictBreakdown(count: number, parentAvgMs: number): ProfilerDistrictBreakdown | undefined {
    let anyData = false;
    const subPhases: ProfilerDistrictBreakdown['subPhases'] = [];
    let depth1Sum = 0;
    for (let i = 0; i < SUB_PHASE_COUNT; i++) {
      let sum = 0;
      let max = 0;
      for (let s = 0; s < count; s++) {
        const val = this.subHistory[i * HISTORY_LEN + s];
        sum += val;
        if (val > max) max = val;
        this.sortScratch[s] = val;
      }
      if (sum > 0) anyData = true;
      this.sortScratch.subarray(0, count).sort();
      const p95 = this.sortScratch[Math.min(count - 1, Math.floor(count * 0.95))];
      const avg = sum / count;
      const def = PROFILER_SUB_PHASE_DEFS[i];
      if (def.depth === 1) depth1Sum += avg;
      subPhases.push({
        id: def.id,
        label: def.label,
        depth: def.depth,
        avgMs: Math.round(avg * 100) / 100,
        p95Ms: Math.round(p95 * 100) / 100,
        maxMs: Math.round(max * 100) / 100,
        parentPercent: parentAvgMs > 0 ? Math.round((avg / parentAvgMs) * 1000) / 10 : 0,
      });
    }
    if (!anyData) return undefined;

    // Rates per second across the sampled window (falls back to 60 FPS when timestamps are degenerate)
    let windowSec = count / 60;
    if (count > 1) {
      let minT = Infinity;
      let maxT = -Infinity;
      for (let s = 0; s < count; s++) {
        const t = this.frameEndTimes[s];
        if (t < minT) minT = t;
        if (t > maxT) maxT = t;
      }
      const spanSec = ((maxT - minT) / 1000) * (count / (count - 1));
      if (Number.isFinite(spanSec) && spanSec > 0.05) windowSec = spanSec;
    }
    const counters: ProfilerDistrictBreakdown['counters'] = [];
    for (let i = 0; i < COUNTER_COUNT; i++) {
      let sum = 0;
      let max = 0;
      for (let s = 0; s < count; s++) {
        const val = this.counterHistory[i * HISTORY_LEN + s];
        sum += val;
        if (val > max) max = val;
      }
      counters.push({
        id: PROFILER_COUNTER_DEFS[i].id,
        label: PROFILER_COUNTER_DEFS[i].label,
        perSecond: Math.round((sum / windowSec) * 10) / 10,
        maxPerFrame: max,
      });
    }
    const gauges: ProfilerDistrictBreakdown['gauges'] = [];
    for (let i = 0; i < GAUGE_COUNT; i++) {
      gauges.push({
        id: PROFILER_GAUGE_DEFS[i].id,
        label: PROFILER_GAUGE_DEFS[i].label,
        value: gaugeValues[i],
      });
    }

    return {
      parentAvgMs,
      unattributedAvgMs: Math.round(Math.max(0, parentAvgMs - depth1Sum) * 100) / 100,
      subPhases,
      counters,
      gauges,
    };
  }

  /**
   * Produces a compact 1-line summary identifying what consumed the most CPU or GPU time
   * on the current spike frame (invoked lazily only when a frame-drop alert fires).
   */
  public getSpikeCulpritSummary(
    wallFrameMs: number,
    cpuWorkMs: number,
    drawCalls: number,
    triangles: number
  ): string {
    const safeWall = Math.max(0.5, wallFrameMs);
    const safeCpu = Math.max(0, cpuWorkMs);
    const gpuMs = this.timerAvailable ? this.gpuExecutionMs : this.curFrameMs[GPU_RENDER_SUBMIT_IDX];

    // Find top CPU phase & top nested district sub-phase on THIS exact frame
    let topPhaseIdx = -1;
    let topPhaseMs = 0;
    for (let i = 0; i < PHASE_COUNT; i++) {
      const v = this.curFrameMs[i];
      if (v > topPhaseMs) {
        topPhaseMs = v;
        topPhaseIdx = i;
      }
    }

    let topSubIdx = -1;
    let topSubMs = 0;
    for (let i = 0; i < SUB_PHASE_COUNT; i++) {
      const v = subPhaseFrameMs[i];
      if (v > topSubMs) {
        topSubMs = v;
        topSubIdx = i;
      }
    }

    const triK = triangles >= 1000 ? `${(triangles / 1000).toFixed(0)}k` : `${triangles}`;
    const gpuDominant =
      (this.timerAvailable && gpuMs >= safeCpu * 0.9 && gpuMs >= 10.0) ||
      (!this.timerAvailable &&
        topPhaseIdx === GPU_RENDER_SUBMIT_IDX &&
        topPhaseMs >= safeCpu * 0.45 &&
        safeCpu >= 8.0) ||
      (safeCpu < safeWall * 0.42 && safeWall >= 22.0 && drawCalls > 0);

    if (gpuDominant) {
      const gpuLabel = this.timerAvailable
        ? `GPU ${gpuMs.toFixed(1)}ms`
        : safeCpu < safeWall * 0.42
          ? `GPU/VSync wait (CPU ${safeCpu.toFixed(1)}ms / Wall ${safeWall.toFixed(1)}ms)`
          : `GPU Submit ${topPhaseMs.toFixed(1)}ms`;
      return `GPU: ${gpuLabel} (${drawCalls} draws, ${triK} tris)`;
    }

    if (topPhaseIdx >= 0 && topPhaseMs >= 1.5) {
      const phaseLabel = PROFILER_PHASE_LABELS[PROFILER_PHASES[topPhaseIdx]];
      if (topPhaseIdx === DISTRICT_IDX && topSubIdx >= 0 && topSubMs >= 1.0) {
        const subLabel = PROFILER_SUB_PHASE_DEFS[topSubIdx].label;
        return `CPU: ${subLabel} ${topSubMs.toFixed(1)}ms (in ${phaseLabel} ${topPhaseMs.toFixed(1)}ms)`;
      }
      return `CPU: ${phaseLabel} ${topPhaseMs.toFixed(1)}ms (total CPU ${safeCpu.toFixed(1)}ms)`;
    }

    return `Browser/GC/VSync stall (Wall ${safeWall.toFixed(1)}ms vs CPU ${safeCpu.toFixed(1)}ms)`;
  }

  /**
   * Formats the exact single-frame CPU phase timings, nested district sub-phases, and rebuild
   * counters recorded on the current spike frame (called lazily only when logging an alert).
   */
  public formatSpikeFrameBreakdownLines(wallFrameMs: number, cpuWorkMs: number): string[] {
    const lines: string[] = [];
    const safeWall = Math.max(0.5, wallFrameMs);
    const gpuMs = this.timerAvailable ? this.gpuExecutionMs : this.curFrameMs[GPU_RENDER_SUBMIT_IDX];
    const unaccountedMs = Math.max(0, safeWall - cpuWorkMs);

    lines.push(
      `Spike Frame: Wall ${safeWall.toFixed(1)}ms | Main-Thread CPU ${cpuWorkMs.toFixed(1)}ms | GPU ${
        this.timerAvailable ? `${gpuMs.toFixed(1)}ms (HW Timer)` : `${gpuMs.toFixed(1)}ms (Submit Est.)`
      } | Non-JS/GPU-Wait ${unaccountedMs.toFixed(1)}ms`
    );

    const phases: Array<{ label: string; ms: number; isDistrict: boolean }> = [];
    for (let i = 0; i < PHASE_COUNT; i++) {
      const ms = this.curFrameMs[i];
      if (ms >= 0.05) {
        phases.push({
          label: PROFILER_PHASE_LABELS[PROFILER_PHASES[i]],
          ms,
          isDistrict: i === DISTRICT_IDX,
        });
      }
    }
    phases.sort((a, b) => b.ms - a.ms);

    if (phases.length === 0) {
      lines.push('  (No active CPU phases > 0.05ms recorded on this frame — stall occurred outside JS loop)');
    } else {
      for (const p of phases) {
        const pct = (p.ms / safeWall) * 100;
        lines.push(`  - ${p.label.padEnd(28, ' ')} ${`${p.ms.toFixed(2)}ms`.padStart(7, ' ')} (${pct.toFixed(1)}% of wall)`);
        if (p.isDistrict) {
          const subs: Array<{ label: string; ms: number; depth: number }> = [];
          for (let si = 0; si < SUB_PHASE_COUNT; si++) {
            const sms = subPhaseFrameMs[si];
            if (sms >= 0.05) {
              subs.push({
                label: PROFILER_SUB_PHASE_DEFS[si].label,
                ms: sms,
                depth: PROFILER_SUB_PHASE_DEFS[si].depth,
              });
            }
          }
          subs.sort((a, b) => b.ms - a.ms);
          for (const sp of subs.slice(0, 10)) {
            const indent = sp.depth >= 3 ? '      · ' : '    - ';
            lines.push(`  ${indent}${sp.label.padEnd(26, ' ')} ${`${sp.ms.toFixed(2)}ms`.padStart(7, ' ')}`);
          }
        }
      }
    }

    const firedCounters: string[] = [];
    for (let ci = 0; ci < COUNTER_COUNT; ci++) {
      const cVal = counterFrame[ci];
      if (cVal > 0) {
        firedCounters.push(`${PROFILER_COUNTER_DEFS[ci].label}: ${Math.round(cVal)}`);
      }
    }
    if (firedCounters.length > 0) {
      lines.push(`Spike-Frame Rebuilds Fired: ${firedCounters.join(' | ')}`);
    }

    const activeGauges: string[] = [];
    for (let gi = 0; gi < GAUGE_COUNT; gi++) {
      const gVal = gaugeValues[gi];
      if (gVal > 0) {
        activeGauges.push(`${PROFILER_GAUGE_DEFS[gi].label}: ${Math.round(gVal)}`);
      }
    }
    if (activeGauges.length > 0) {
      lines.push(`Active Scene Gauges: ${activeGauges.join(' | ')}`);
    }

    return lines;
  }

  /**
   * Analysis report lines without the standalone banner and closing rule, for embedding inside the
   * unified performance log (which supplies its own header and footer).
   */
  public formatAnalysisSectionLines(): string[] {
    const out: string[] = [];
    const lines = this.formatAnalysisReport().split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('=== ') || /^=+$/.test(line)) continue;
      out.push(line);
    }
    return out;
  }

  public formatAnalysisReport(): string {
    const snap = this.getTelemetrySnapshot();
    const lines: string[] = [];

    lines.push('=== CAPYGAME PERFORMANCE ANALYSIS ===');
    lines.push(
      `CPU Work: ${snap.totalCpuMs.toFixed(1)}ms | GPU Work: ${snap.gpuExecutionMs.toFixed(
        1
      )}ms | Bottleneck: ${snap.bottleneck.toUpperCase()}`
    );
    lines.push(
      `Budget Used: ${snap.frameBudgetPercent.toFixed(1)}% of 16.67ms (60 FPS Target) | Hardware Timer: ${
        snap.gpuTimerAvailable ? 'Active' : 'CPU-Submit Est.'
      }`
    );
    lines.push('----------------------------------------');
    lines.push('MODULE / SUBSYSTEM CPU BREAKDOWN:');
    lines.push('Module                      Avg    P95    Max   Budget%  Status');

    for (const m of snap.modules) {
      const namePad = m.label.padEnd(26, ' ');
      const avgPad = `${m.avgMs.toFixed(1)}ms`.padStart(6, ' ');
      const p95Pad = `${m.p95Ms.toFixed(1)}ms`.padStart(6, ' ');
      const maxPad = `${m.maxMs.toFixed(1)}ms`.padStart(6, ' ');
      const pctPad = `${m.budgetPercent.toFixed(1)}%`.padStart(8, ' ');
      const statusIcon =
        m.status === 'critical' ? '[CRIT]' : m.status === 'elevated' ? '[WARN]' : '[ OK ]';
      lines.push(`${namePad} ${avgPad} ${p95Pad} ${maxPad} ${pctPad}  ${statusIcon}`);
    }

    const bd = snap.districtBreakdown;
    if (bd) {
      lines.push('----------------------------------------');
      lines.push(`ACTIVE DISTRICT LOGIC BREAKDOWN (${bd.parentAvgMs.toFixed(1)}ms avg):`);
      lines.push('Sub-phase                            Avg    P95    Max  %Parent');
      const fmtRow = (label: string, avg: number, p95: number, max: number, pct: number) =>
        `${label.padEnd(34, ' ')} ${`${avg.toFixed(2)}ms`.padStart(7, ' ')} ${`${p95.toFixed(1)}ms`.padStart(
          6,
          ' '
        )} ${`${max.toFixed(1)}ms`.padStart(6, ' ')} ${`${pct.toFixed(1)}%`.padStart(7, ' ')}`;
      for (const sp of bd.subPhases) {
        const label =
          sp.depth === 3 ? `    · ${sp.label}` : sp.depth === 2 ? `  - ${sp.label}` : sp.label;
        lines.push(fmtRow(label, sp.avgMs, sp.p95Ms, sp.maxMs, sp.parentPercent));
      }
      const unattribPct = bd.parentAvgMs > 0 ? (bd.unattributedAvgMs / bd.parentAvgMs) * 100 : 0;
      lines.push(
        `${'(Unattributed glue & autosave)'.padEnd(34, ' ')} ${`${bd.unattributedAvgMs.toFixed(2)}ms`.padStart(
          7,
          ' '
        )} ${'-'.padStart(6, ' ')} ${'-'.padStart(6, ' ')} ${`${unattribPct.toFixed(1)}%`.padStart(7, ' ')}`
      );
      lines.push(
        `Rebuilds/s: ${bd.counters
          .map((c) => `${c.label} ${c.perSecond.toFixed(1)} (max ${c.maxPerFrame}/f)`)
          .join(' | ')}`
      );
      lines.push(`Gauges: ${bd.gauges.map((g) => `${g.label} ${Math.round(g.value)}`).join(' | ')}`);
    }

    if (snap.recentEvents.length > 0) {
      lines.push('----------------------------------------');
      lines.push('RECENT ACTIONS & TIMED EVENTS:');
      for (const ev of snap.recentEvents.slice(0, 8)) {
        lines.push(
          `- [T+${ev.elapsedLabel}] ${ev.name}: ${ev.durationMs.toFixed(1)}ms${
            ev.details ? ` (${ev.details})` : ''
          }`
        );
      }
    }

    // Diagnostic insights based on data
    lines.push('----------------------------------------');
    lines.push('ANALYSIS INSIGHTS & HOTSPOTS:');
    const top = snap.modules[0];
    if (top && top.avgMs > 4.0) {
      lines.push(`- Primary Hotspot: ${top.label} consuming ${top.budgetPercent.toFixed(1)}% of frame budget.`);
    } else {
      lines.push('- Workload distribution is well-balanced across all subsystems.');
    }
    if (bd && top && top.id === 'district_gameplay') {
      // Leaf = any sub-phase whose immediate successor is not strictly deeper
      let leaf: (typeof bd.subPhases)[number] | null = null;
      for (let i = 0; i < bd.subPhases.length; i++) {
        const sp = bd.subPhases[i];
        const next = bd.subPhases[i + 1];
        const hasChildren = Boolean(next && next.depth > sp.depth);
        if (hasChildren) continue;
        if (!leaf || sp.avgMs > leaf.avgMs) leaf = sp;
      }
      if (leaf && leaf.avgMs > 0) {
        lines.push(
          `- Top district sub-phase: ${leaf.label} at ${leaf.avgMs.toFixed(2)}ms avg (${leaf.parentPercent.toFixed(
            1
          )}% of Active District Logic).`
        );
      }
    }

    if (snap.bottleneck === 'gpu') {
      lines.push('- GPU execution dominates. Consider lowering shadow cascade resolution or post-FX bloom.');
    } else if (snap.bottleneck === 'cpu') {
      lines.push('- CPU work dominates. Physics steps and scene graph traversals are primary consumers.');
    } else {
      lines.push('- Balanced CPU/GPU execution. Target 60 FPS pacing is healthy.');
    }

    lines.push('========================================');
    return lines.join('\n');
  }
}
