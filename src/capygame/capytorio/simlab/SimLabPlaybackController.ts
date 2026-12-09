/**
 * Live 3D playback controller for Capytorio Sim Lab.
 *
 * Drives animated step-by-step construction with 3D target beacons, exact
 * pre-simulation state hydration, real-time `sandboxEngine.step(dt)` execution
 * at `0.25x`..`16x`, live assertion highlight rings, Tinker Mode, and Play All
 * showcase playlists — with ZERO per-frame heap allocations during steady ticks.
 */

import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import type { Capytorio3DRenderer } from '../render/CapytorioMeshBuilder';
import type { CapytorioDirection, CapytorioRecipeId } from '../core/CapytorioData';
import type { CapytorioSaveEnvelope, CapytorioSurfaceSnapshot } from '../core/CapytorioSaveEnvelope';
import type { CapytorioRailsSerializedData } from '../rail/CapytorioRailContracts';
import type { CapytorioSausageDogsSerializedData } from '../dogs/CapytorioDogContracts';
import { createCapytorioMapPreset } from '../core/CapytorioMapExchangeCodec';
import {
  recordSimLabTestTimeline,
  loadSimLabSuite,
  type SimLabAssertionTimelineStep,
  type SimLabBuildTimelineStep,
  type SimLabRecordedTimeline,
  type SimLabSimRunTimelineStep,
  type SimLabTimelineStep,
} from './SimLabRunner';
import type { SimLabAssertionRecord } from './SimLabObserver';

export type SimLabPlaybackSpeed = 0.25 | 0.5 | 1 | 2 | 4 | 16;

export type SimLabPhase =
  | 'loading'
  | 'building'
  | 'simulating'
  | 'verifying'
  | 'complete'
  | 'tinker'
  | 'error';

export interface SimLabLogEntry {
  id: number;
  kind: 'build' | 'sim' | 'assertion' | 'info';
  text: string;
  passed?: boolean;
  gx?: number;
  gz?: number;
}

export interface SimLabPlaybackSnapshot {
  active: boolean;
  suiteId: string;
  testId: string;
  slug: string;
  displayTitle: string;
  rawTestName: string;
  summary?: string;
  curatedBadge?: string;
  phase: SimLabPhase;
  paused: boolean;
  speed: SimLabPlaybackSpeed;
  tinkerMode: boolean;
  playlistActive: boolean;
  playlistIndex: number;
  playlistTotal: number;
  stepIndex: number;
  totalSteps: number;
  buildDone: number;
  buildTotal: number;
  simTicksDone: number;
  simTicksTotal: number;
  currentCaption: string;
  outcome: SimLabRecordedTimeline['outcome'];
  errorMessage?: string;
  skipReason?: string;
  assertions: readonly SimLabAssertionRecord[];
  verifiedAssertionCount: number;
  log: readonly SimLabLogEntry[];
  hasPrev: boolean;
  hasNext: boolean;
}

export interface SimLabSandboxHostHooks {
  getSandboxEngine(): CapytorioFactoryEngine | null;
  getRenderer(): Capytorio3DRenderer | null;
  focusCameraOnTile(gx: number, gz: number, zoomDist?: number): void;
  setTinkerModeEnabled(enabled: boolean): void;
  emitHudSnapshot(): void;
}

const BUILD_ACTION_INTERVAL_SEC = 0.24;
const ASSERTION_INTERVAL_SEC = 0.05;
const PLAYLIST_ADVANCE_DELAY_SEC = 2.6;
const MAX_TICKS_PER_FRAME = 48;

export class SimLabPlaybackController {
  private readonly host: SimLabSandboxHostHooks;
  private readonly onSnapshot: (snap: SimLabPlaybackSnapshot) => void;

  private timeline: SimLabRecordedTimeline | null = null;
  private suiteTestIds: string[] = [];
  private suiteIndex = -1;
  private playlistActive = false;
  private playlistAdvanceTimer = 0;

  private phase: SimLabPhase = 'loading';
  private paused = false;
  private speed: SimLabPlaybackSpeed = 1;
  private tinkerMode = false;

  private stepCursor = 0;
  private stepTimerSec = 0;
  private activeSimStepTicksDone = 0;
  private activeSimTickAccum = 0;
  private totalBuildDone = 0;
  private totalSimTicksDone = 0;
  private verifiedAssertionCount = 0;
  private currentCaption = 'Preparing simulation...';
  private elapsedSec = 0;
  private uiEmitAccum = 0;
  private lastAutoFocusGx = 0;
  private lastAutoFocusGz = 0;
  private disposed = false;
  private loadSeq = 0;

  private readonly logEntries: SimLabLogEntry[] = [];
  private nextLogId = 1;
  private readonly revealedAssertions: SimLabAssertionRecord[] = [];

  // Reusable zero-allocation highlight scratch
  private readonly highlightScratch: Array<{
    gx: number;
    gz: number;
    radiusTiles: number;
    colorHex: number;
    pinned: boolean;
  }> = [
    { gx: 0, gz: 0, radiusTiles: 1.5, colorHex: 0x34d399, pinned: true },
  ];

  constructor(
    host: SimLabSandboxHostHooks,
    onSnapshot: (snap: SimLabPlaybackSnapshot) => void
  ) {
    this.host = host;
    this.onSnapshot = onSnapshot;
  }

  public isActive(): boolean {
    return !this.disposed && (this.timeline !== null || this.phase === 'loading');
  }

  public isTinkerMode(): boolean {
    return this.tinkerMode;
  }

  public getCurrentTimeline(): SimLabRecordedTimeline | null {
    return this.timeline;
  }

  public async startTest(
    suiteId: string,
    testIdOrSlug: string,
    options?: {
      playlist?: boolean;
      tutorialSeed?: number;
    }
  ): Promise<SimLabRecordedTimeline | null> {
    if (this.disposed) return null;
    const seq = ++this.loadSeq;
    this.playlistActive = Boolean(options?.playlist);
    this.playlistAdvanceTimer = 0;
    this.tinkerMode = false;
    this.host.setTinkerModeEnabled(false);
    this.phase = 'loading';
    this.currentCaption = `Recording live test timeline (${suiteId})...`;
    this.emitSnapshot();

    const tests = await loadSimLabSuite(suiteId);
    if (this.disposed || seq !== this.loadSeq) return null;
    this.suiteTestIds = tests.map((t) => t.id);

    const recorded = await recordSimLabTestTimeline(suiteId, testIdOrSlug, {
      tutorialSeed: options?.tutorialSeed,
      captureSnapshots: true,
    });
    if (this.disposed || seq !== this.loadSeq) return null;

    this.suiteIndex = this.suiteTestIds.indexOf(recorded.testId);
    this.timeline = recorded;
    this.resetPlaybackCursors();
    this.prepareSandboxForTimeline(recorded);
    this.emitSnapshot();
    return recorded;
  }

  public async startPlaylist(suiteId: string): Promise<void> {
    if (this.disposed) return;
    const seq = ++this.loadSeq;
    const tests = await loadSimLabSuite(suiteId);
    if (this.disposed || seq !== this.loadSeq || tests.length === 0) return;
    await this.startTest(suiteId, tests[0].id, { playlist: true });
  }

  public async playNext(fromPlaylistAuto = false): Promise<void> {
    if (!this.timeline || this.suiteTestIds.length === 0) return;
    const nextIdx = this.suiteIndex + 1;
    if (nextIdx >= this.suiteTestIds.length) {
      this.playlistActive = false;
      this.emitSnapshot();
      return;
    }
    await this.startTest(this.timeline.suiteId, this.suiteTestIds[nextIdx], {
      playlist: fromPlaylistAuto ? true : this.playlistActive,
    });
  }

  public async playPrev(): Promise<void> {
    if (!this.timeline || this.suiteTestIds.length === 0) return;
    const prevIdx = this.suiteIndex - 1;
    if (prevIdx < 0) return;
    await this.startTest(this.timeline.suiteId, this.suiteTestIds[prevIdx], {
      playlist: this.playlistActive,
    });
  }

  public restart(): void {
    if (!this.timeline) return;
    this.tinkerMode = false;
    this.host.setTinkerModeEnabled(false);
    this.paused = false;
    this.resetPlaybackCursors();
    this.prepareSandboxForTimeline(this.timeline);
    this.emitSnapshot();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.emitSnapshot();
  }

  public togglePaused(): void {
    this.setPaused(!this.paused);
  }

  public setSpeed(speed: SimLabPlaybackSpeed): void {
    this.speed = speed;
    this.emitSnapshot();
  }

  public setPlaylistActive(active: boolean): void {
    this.playlistActive = active;
    this.playlistAdvanceTimer = 0;
    this.emitSnapshot();
  }

  public setTinkerMode(enabled: boolean): void {
    this.tinkerMode = enabled;
    this.host.setTinkerModeEnabled(enabled);
    if (enabled) {
      this.playlistActive = false;
      this.phase = 'tinker';
      this.currentCaption = 'Tinker Mode active — edit & run freely (100% unsaved sandbox)';
      const engine = this.host.getSandboxEngine();
      if (engine) {
        engine.freeBuildMode = true;
      }
    } else if (this.timeline) {
      this.phase = this.stepCursor >= this.timeline.steps.length ? 'complete' : 'simulating';
      this.currentCaption = 'Returned to Sim Lab playback';
    }
    this.emitSnapshot();
  }

  public stepOnce(): void {
    if (!this.timeline || this.tinkerMode) return;
    this.paused = true;
    const step = this.timeline.steps[this.stepCursor];
    if (!step) {
      this.finishPlayback();
      return;
    }
    if (step.kind === 'build') {
      this.applyBuildStep(step);
      this.stepCursor += 1;
    } else if (step.kind === 'sim_run') {
      if (this.activeSimStepTicksDone === 0) {
        this.enterSimRunStep(step);
      }
      this.executeOneSandboxTick(step);
      if (this.activeSimStepTicksDone >= step.tickCount) {
        this.activeSimStepTicksDone = 0;
        this.stepCursor += 1;
      }
    } else if (step.kind === 'assertion') {
      this.applyAssertionStep(step);
      this.stepCursor += 1;
    }
    if (this.stepCursor >= this.timeline.steps.length) {
      this.finishPlayback();
    } else {
      this.emitSnapshot();
    }
  }

  public skipToEnd(): void {
    if (!this.timeline) return;
    this.tinkerMode = false;
    this.host.setTinkerModeEnabled(false);
    while (this.stepCursor < this.timeline.steps.length) {
      const step = this.timeline.steps[this.stepCursor];
      if (step.kind === 'build') {
        this.totalBuildDone += 1;
      } else if (step.kind === 'sim_run') {
        this.totalSimTicksDone += Math.max(0, step.tickCount - this.activeSimStepTicksDone);
        this.activeSimStepTicksDone = 0;
      } else if (step.kind === 'assertion') {
        this.applyAssertionStep(step);
      }
      this.stepCursor += 1;
    }
    this.hydrateFinalSnapshot(this.timeline);
    const zoomDist =
      this.timeline.cameraZoomDist ??
      Math.max(0.85, Math.min(2.0, 0.78 + this.timeline.bounds.spanTiles * 0.035));
    this.host.focusCameraOnTile(
      this.timeline.bounds.centerGx,
      this.timeline.bounds.centerGz,
      zoomDist
    );
    this.finishPlayback();
  }

  public focusTile(gx: number, gz: number): void {
    this.host.focusCameraOnTile(gx, gz);
  }

  public dispose(): void {
    this.disposed = true;
    this.loadSeq += 1;
    this.timeline = null;
    this.suiteTestIds = [];
    this.suiteIndex = -1;
    this.playlistActive = false;
    this.tinkerMode = false;
    this.phase = 'loading';
    this.logEntries.length = 0;
    this.revealedAssertions.length = 0;
  }

  /**
   * Called each render frame by `PlayStyleManager` while Sim Lab sandbox is active.
   */
  public tick(dt: number): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
    this.elapsedSec += safeDt;

    const engine = this.host.getSandboxEngine();
    if (!engine || !this.timeline) return;

    // In Tinker Mode, step the live sandbox interactively at normal speed unless paused
    if (this.tinkerMode) {
      if (!this.paused && safeDt > 0) {
        engine.step(safeDt * Math.min(4, this.speed));
      }
      return;
    }

    if (this.paused) return;

    if (this.phase === 'complete') {
      if (this.playlistActive && this.suiteIndex + 1 < this.suiteTestIds.length) {
        this.playlistAdvanceTimer += safeDt;
        if (this.playlistAdvanceTimer >= PLAYLIST_ADVANCE_DELAY_SEC) {
          this.playlistAdvanceTimer = 0;
          void this.playNext(true);
        }
      }
      return;
    }

    const step = this.timeline.steps[this.stepCursor];
    if (!step) {
      this.finishPlayback();
      return;
    }

    if (step.kind === 'build') {
      this.phase = 'building';
      this.stepTimerSec += safeDt * this.speed;
      if (this.stepTimerSec >= BUILD_ACTION_INTERVAL_SEC || this.stepCursor === 0) {
        this.stepTimerSec = 0;
        this.applyBuildStep(step);
        this.stepCursor += 1;
        this.emitSnapshot();
      }
    } else if (step.kind === 'sim_run') {
      this.phase = 'simulating';
      if (this.activeSimStepTicksDone === 0 && this.activeSimTickAccum === 0) {
        this.enterSimRunStep(step);
      }
      // Scale ticks per second relative to the test's own dt (typically 0.05s = 20 TPS -> ~60 FPS smooth)
      const baseTps = Math.max(10, Math.min(60, Math.round(1 / Math.max(0.016, step.dt))));
      // Auto-boost very long tutorial sim segments so players see brisk real-time motion
      const autoBoost = step.tickCount > 1500 ? 6 : step.tickCount > 400 ? 2 : 1;
      this.activeSimTickAccum += safeDt * baseTps * this.speed * autoBoost;
      const ticksToRun = Math.min(
        MAX_TICKS_PER_FRAME,
        Math.floor(this.activeSimTickAccum),
        step.tickCount - this.activeSimStepTicksDone
      );
      if (ticksToRun > 0) {
        this.activeSimTickAccum -= ticksToRun;
        for (let i = 0; i < ticksToRun; i++) {
          this.executeOneSandboxTick(step);
        }
      }
      if (this.activeSimStepTicksDone >= step.tickCount) {
        this.currentCaption = `Simulating (${step.tickCount}/${step.tickCount} ticks)...`;
        this.activeSimStepTicksDone = 0;
        this.activeSimTickAccum = 0;
        this.stepCursor += 1;
        this.emitSnapshot();
      }
    } else if (step.kind === 'assertion') {
      this.phase = 'verifying';
      this.stepTimerSec += safeDt * this.speed;
      if (this.stepTimerSec >= ASSERTION_INTERVAL_SEC) {
        this.stepTimerSec = 0;
        this.applyAssertionStep(step);
        this.stepCursor += 1;
        this.emitSnapshot();
      }
    }

    this.uiEmitAccum += safeDt;
    if (this.uiEmitAccum >= 0.12) {
      this.uiEmitAccum = 0;
      if (step.kind === 'sim_run') {
        this.currentCaption = `Simulating (${this.activeSimStepTicksDone}/${step.tickCount} ticks)...`;
      }
      this.emitSnapshot();
    }
  }

  private resetPlaybackCursors(): void {
    this.stepCursor = 0;
    this.stepTimerSec = 0;
    this.activeSimStepTicksDone = 0;
    this.activeSimTickAccum = 0;
    this.totalBuildDone = 0;
    this.totalSimTicksDone = 0;
    this.verifiedAssertionCount = 0;
    this.playlistAdvanceTimer = 0;
    this.logEntries.length = 0;
    this.revealedAssertions.length = 0;
    this.phase = 'building';
  }

  private pushLog(
    kind: SimLabLogEntry['kind'],
    text: string,
    opts?: { passed?: boolean; gx?: number; gz?: number }
  ): void {
    this.logEntries.push({
      id: this.nextLogId++,
      kind,
      text,
      passed: opts?.passed,
      gx: opts?.gx,
      gz: opts?.gz,
    });
    if (this.logEntries.length > 120) {
      this.logEntries.shift();
    }
  }

  private prepareSandboxForTimeline(tl: SimLabRecordedTimeline): void {
    const engine = this.host.getSandboxEngine();
    if (!engine) return;

    if (tl.initialMapGenSeed !== undefined) {
      const preset = (tl.initialMapGenPreset as Parameters<typeof createCapytorioMapPreset>[0]) || 'default';
      engine.applyMapGenConfig(createCapytorioMapPreset(preset, tl.initialMapGenSeed), true);
    } else {
      engine.resetToBlankStarterField();
    }
    engine.freeBuildMode = true;
    engine.altModeEnabled = true;

    const zoomDist =
      tl.cameraZoomDist ??
      Math.max(0.85, Math.min(2.0, 0.78 + tl.bounds.spanTiles * 0.035));
    this.lastAutoFocusGx = tl.bounds.centerGx;
    this.lastAutoFocusGz = tl.bounds.centerGz;
    this.host.focusCameraOnTile(tl.bounds.centerGx, tl.bounds.centerGz, zoomDist);

    if (tl.outcome === 'skipped') {
      this.phase = 'complete';
      this.currentCaption = tl.skipReason ?? 'Skipped in browser Sim Lab';
      this.pushLog('info', this.currentCaption);
      return;
    }

    if (tl.steps.length === 0) {
      this.hydrateFinalSnapshot(tl);
      this.finishPlayback();
      return;
    }

    this.currentCaption = `Ready: ${tl.displayTitle}`;
    this.pushLog('info', `Loaded "${tl.displayTitle}" (${tl.totalBuildActions} build steps, ${tl.totalSimTicks} ticks, ${tl.assertions.length} assertions)`);
  }

  private applyBuildStep(step: SimLabBuildTimelineStep): void {
    const engine = this.host.getSandboxEngine();
    const renderer = this.host.getRenderer();
    if (!engine) return;

    const p = step.payload ?? {};
    try {
      if (step.actionKind === 'place_machine' && typeof p.toolOrType === 'string') {
        engine.placeMachine(
          p.toolOrType,
          step.gx,
          step.gz,
          (p.dir as CapytorioDirection) ?? 0,
          p.recipeId as CapytorioRecipeId | undefined,
          Boolean(p.flipped)
        );
      } else if (step.actionKind === 'set_recipe' && typeof p.recipeId === 'string') {
        engine.setAssemblerRecipeAt(step.gx, step.gz, p.recipeId as CapytorioRecipeId);
      } else if (step.actionKind === 'connect_wire') {
        engine.connectCircuitWireAt(
          Number(p.gxA ?? step.gx),
          Number(p.gzA ?? step.gz),
          Number(p.gxB ?? step.gx),
          Number(p.gzB ?? step.gz),
          (p.color as 'red' | 'green' | 'copper') ?? 'red'
        );
      } else if (step.actionKind === 'place_rail' && engine.railNetwork) {
        engine.railNetwork.placeRail(
          step.gx,
          step.gz,
          Number(p.dir16 ?? 0),
          Boolean(p.elevated),
          p.kind as Parameters<NonNullable<CapytorioFactoryEngine['railNetwork']>['placeRail']>[4],
          typeof p.curveEndDir16 === 'number' ? p.curveEndDir16 : undefined
        );
        engine.topologyRevision++;
      } else if (step.actionKind === 'place_ramp' && engine.railNetwork) {
        engine.railNetwork.placeRamp(step.gx, step.gz, Number(p.dir16 ?? 0));
        engine.topologyRevision++;
      } else if (step.actionKind === 'place_support' && engine.railNetwork) {
        engine.railNetwork.placeSupport(step.gx, step.gz);
        engine.topologyRevision++;
      } else if (step.actionKind === 'place_train_stop' && engine.railNetwork) {
        engine.railNetwork.placeTrainStop(
          step.gx,
          step.gz,
          Number(p.dir16 ?? 0),
          typeof p.name === 'string' ? p.name : undefined
        );
        engine.topologyRevision++;
      } else if (step.actionKind === 'place_rolling_stock' && engine.railNetwork) {
        engine.railNetwork.placeRollingStock(
          (p.kind as 'locomotive' | 'cargo_wagon' | 'fluid_wagon' | 'artillery_wagon') ?? 'locomotive',
          step.gx,
          step.gz,
          Boolean(p.elevated)
        );
        engine.topologyRevision++;
      } else if (step.actionKind === 'space_action' && engine.spacePlatformEngine) {
        engine.spacePlatformEngine.placeFoundationTile(
          String(p.surfaceId ?? 'space_platform_1'),
          step.gx,
          step.gz
        );
      }
    } catch {
      // Non-fatal: exact pre-simulation snapshot hydration reconciles all state before sim ticks
    }

    const dxFocus = step.gx - this.lastAutoFocusGx;
    const dzFocus = step.gz - this.lastAutoFocusGz;
    if (dxFocus * dxFocus + dzFocus * dzFocus > 10 * 10) {
      this.lastAutoFocusGx = step.gx;
      this.lastAutoFocusGz = step.gz;
      this.host.focusCameraOnTile(step.gx, step.gz);
    }

    this.totalBuildDone += 1;
    this.currentCaption = `Building (${this.totalBuildDone}/${Math.max(this.totalBuildDone, this.timeline?.totalBuildActions ?? 1)}): ${step.label}`;
    this.pushLog('build', step.label, { gx: step.gx, gz: step.gz });

    if (renderer) {
      renderer.setAutopilotTargetBeacon(step.gx, step.gz, 'build', this.elapsedSec);
    }
    this.pulseHighlight(step.gx, step.gz, 0x38bdf8);
  }

  private enterSimRunStep(step: SimLabSimRunTimelineStep): void {
    const engine = this.host.getSandboxEngine();
    if (!engine) return;
    if (step.preSnapshot) {
      this.hydrateSnapshotIntoSandbox(step.worldKind, step.preSnapshot, engine);
    }
    for (let i = 0; i < step.seedNotes.length; i++) {
      this.pushLog('info', step.seedNotes[i]);
    }
    this.currentCaption = `Simulating ${step.tickCount} tick${step.tickCount === 1 ? '' : 's'}...`;
    this.pushLog('sim', `Running ${step.tickCount} simulation tick${step.tickCount === 1 ? '' : 's'} (dt=${step.dt}s)`);
  }

  private executeOneSandboxTick(step: SimLabSimRunTimelineStep): void {
    const engine = this.host.getSandboxEngine();
    if (!engine) return;
    engine.step(step.dt);
    this.activeSimStepTicksDone += 1;
    this.totalSimTicksDone += 1;
  }

  private applyAssertionStep(step: SimLabAssertionTimelineStep): void {
    this.revealedAssertions.push(step.record);
    this.verifiedAssertionCount += 1;
    const tag = step.record.passed ? 'PASS' : 'FAIL';
    const text = `[${tag}] ${step.record.message}`;
    this.currentCaption = text;
    this.pushLog('assertion', text, {
      passed: step.record.passed,
      gx: step.focusGx,
      gz: step.focusGz,
    });
    const gx = step.focusGx ?? this.timeline?.bounds.centerGx ?? 0;
    const gz = step.focusGz ?? this.timeline?.bounds.centerGz ?? 0;
    this.pulseHighlight(gx, gz, step.record.passed ? 0x34d399 : 0xf87171);
  }

  private hydrateFinalSnapshot(tl: SimLabRecordedTimeline): void {
    const engine = this.host.getSandboxEngine();
    if (!engine || !tl.finalSnapshot || tl.primaryWorldKind === 'none') return;
    this.hydrateSnapshotIntoSandbox(tl.primaryWorldKind, tl.finalSnapshot, engine);
  }

  private hydrateSnapshotIntoSandbox(
    worldKind: SimLabRecordedTimeline['primaryWorldKind'],
    snapshot: unknown,
    engine: CapytorioFactoryEngine
  ): void {
    try {
      if (worldKind === 'factory') {
        engine.hydrate(snapshot as CapytorioSaveEnvelope | CapytorioSurfaceSnapshot);
      } else if (worldKind === 'rail' && engine.railNetwork) {
        engine.railNetwork.hydrate(snapshot as CapytorioRailsSerializedData);
        engine.topologyRevision++;
      } else if (worldKind === 'dogs' && engine.sausageDogSystem) {
        engine.sausageDogSystem.hydrate(snapshot as CapytorioSausageDogsSerializedData);
        engine.topologyRevision++;
      } else if (worldKind === 'space' && engine.spacePlatformEngine) {
        engine.spacePlatformEngine.hydrate(
          snapshot as Parameters<NonNullable<CapytorioFactoryEngine['spacePlatformEngine']>['hydrate']>[0]
        );
        engine.topologyRevision++;
      } else if (worldKind === 'heat') {
        const heatSnap = snapshot as {
          heatNodes?: Array<{ gx: number; gz: number; variantItemId: string; dir: number; tempC: number }>;
        };
        if (Array.isArray(heatSnap.heatNodes)) {
          engine.resetToBlankStarterField();
          engine.freeBuildMode = true;
          for (let i = 0; i < heatSnap.heatNodes.length; i++) {
            const hn = heatSnap.heatNodes[i];
            const res = engine.placeMachine(
              hn.variantItemId || 'heat_pipe',
              hn.gx,
              hn.gz,
              ((hn.dir ?? 0) & 3) as CapytorioDirection
            );
            if (res.ok && res.machine) {
              res.machine.temperatureC = hn.tempC;
            }
          }
        }
      }
    } catch {
      // Preserve live sandbox even if a partial snapshot fails
    }
  }

  private pulseHighlight(gx: number, gz: number, colorHex: number): void {
    const engine = this.host.getSandboxEngine();
    if (!engine) return;
    const h = this.highlightScratch[0];
    h.gx = gx;
    h.gz = gz;
    h.colorHex = colorHex;
    engine.setMapSearchHighlights(this.highlightScratch);
  }

  private finishPlayback(): void {
    this.phase = 'complete';
    this.playlistAdvanceTimer = 0;
    const tl = this.timeline;
    if (tl) {
      if (tl.outcome === 'passed') {
        this.currentCaption = `Passed — ${tl.assertions.length} assertion${tl.assertions.length === 1 ? '' : 's'} verified (${tl.durationMs} ms)`;
      } else if (tl.outcome === 'failed') {
        this.currentCaption = `Failed — ${tl.errorMessage ?? 'Assertion failed'}`;
      } else {
        this.currentCaption = `Skipped — ${tl.skipReason ?? 'Node-only test'}`;
      }
    }
    this.emitSnapshot();
  }

  public getSnapshot(): SimLabPlaybackSnapshot {
    const tl = this.timeline;
    return {
      active: this.isActive(),
      suiteId: tl?.suiteId ?? '',
      testId: tl?.testId ?? '',
      slug: tl?.slug ?? '',
      displayTitle: tl?.displayTitle ?? 'Loading test...',
      rawTestName: tl?.name ?? '',
      summary: tl?.summary,
      curatedBadge: tl?.curatedBadge,
      phase: this.phase,
      paused: this.paused,
      speed: this.speed,
      tinkerMode: this.tinkerMode,
      playlistActive: this.playlistActive,
      playlistIndex: Math.max(0, this.suiteIndex),
      playlistTotal: this.suiteTestIds.length,
      stepIndex: Math.min(this.stepCursor, tl?.steps.length ?? 0),
      totalSteps: tl?.steps.length ?? 0,
      buildDone: this.totalBuildDone,
      buildTotal: tl?.totalBuildActions ?? 0,
      simTicksDone: this.totalSimTicksDone,
      simTicksTotal: tl?.totalSimTicks ?? 0,
      currentCaption: this.currentCaption,
      outcome: tl?.outcome ?? 'idle',
      errorMessage: tl?.errorMessage,
      skipReason: tl?.skipReason,
      assertions: this.revealedAssertions,
      verifiedAssertionCount: this.verifiedAssertionCount,
      log: this.logEntries,
      hasPrev: this.suiteIndex > 0,
      hasNext: this.suiteIndex >= 0 && this.suiteIndex + 1 < this.suiteTestIds.length,
    };
  }

  private emitSnapshot(): void {
    this.onSnapshot(this.getSnapshot());
    this.host.emitHudSnapshot();
  }
}
