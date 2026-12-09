/**
 * Core browser test loader, fast suite verifier, and instrumented timeline
 * recorder for Capytorio Sim Lab.
 *
 * Executes real Capytorio `*.test.ts` suites via the Vite-shimmed `node:test`
 * and `node:assert/strict` modules, attaches a `SimLabObserver` to record world
 * setup, build steps, pre-step snapshots, tick segments, and assertions, and
 * safeguards `CapytorioTerrainGen` module-global mapgen state around every run.
 */

import {
  ensureCapytorioCatalogLoaded,
  isCapytorioCatalogHydrated,
} from '../core/CapytorioData';
import { cloneCapytorioMapGenConfig } from '../core/CapytorioMapExchangeCodec';
import {
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  resetActiveCapytorioMapGenToDefault,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../mapgen/CapytorioTerrainGen';
import {
  loadCapytorioPlanetTier,
  loadCapytorioRailsTier,
  loadCapytorioSpaceTier,
} from '../CapytorioModuleLoader';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import type { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork';
import type { CapytorioHeatNetwork } from '../networks/CapytorioHeatNetwork';
import type { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem';
import type { CapytorioSpacePlatformEngine } from '../space/CapytorioSpacePlatformEngine';
import {
  setSimLabObserver,
  type SimLabActionKind,
  type SimLabAssertionRecord,
  type SimLabObserverSink,
  type SimLabWorldKind,
} from './SimLabObserver';
import {
  beginSimLabSuiteCollection,
  createSimLabTestContext,
  endSimLabSuiteCollection,
  getRegisteredSimLabTests,
  isSimLabExplicitSkipError,
  type RegisteredSimLabTest,
} from './shims/nodeTestShim';
import {
  ensureBrowserProcessShim,
  isSimLabNodeOnlySkipError,
} from './shims/nodeUnavailableShim';
import {
  findCuratedHighlightForTest,
  SIMLAB_SUITE_BY_ID,
  type SimLabSuiteDescriptor,
} from './SimLabSuiteRegistry';

export type SimLabTestOutcome = 'idle' | 'running' | 'passed' | 'failed' | 'skipped';

export interface SimLabTestStatus {
  testId: string;
  suiteId: string;
  slug: string;
  name: string;
  displayTitle: string;
  summary?: string;
  curatedBadge?: string;
  outcome: SimLabTestOutcome;
  durationMs: number;
  assertionCount: number;
  passedAssertions: number;
  errorMessage?: string;
  skipReason?: string;
  hasVisualWorld: boolean;
}

export interface SimLabSuiteVerifyResult {
  suiteId: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
  statuses: SimLabTestStatus[];
}

export interface SimLabBuildTimelineStep {
  kind: 'build';
  index: number;
  actionKind: SimLabActionKind;
  worldKind: SimLabWorldKind;
  label: string;
  gx: number;
  gz: number;
  payload?: Record<string, unknown>;
}

export interface SimLabSimRunTimelineStep {
  kind: 'sim_run';
  index: number;
  worldKind: SimLabWorldKind;
  tickCount: number;
  dt: number;
  label: string;
  /** Snapshot captured right before this sim segment began (captures direct buffer/belt seeds). */
  preSnapshot?: unknown;
  /** Snapshot captured right after this sim segment finished (for instant skip / scrub). */
  postSnapshot?: unknown;
  seedNotes: string[];
}

export interface SimLabAssertionTimelineStep {
  kind: 'assertion';
  index: number;
  record: SimLabAssertionRecord;
  focusGx?: number;
  focusGz?: number;
}

export type SimLabTimelineStep =
  | SimLabBuildTimelineStep
  | SimLabSimRunTimelineStep
  | SimLabAssertionTimelineStep;

export interface SimLabBounds {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  centerGx: number;
  centerGz: number;
  spanTiles: number;
}

export interface SimLabRecordedTimeline {
  suiteId: string;
  testId: string;
  slug: string;
  name: string;
  displayTitle: string;
  summary?: string;
  curatedBadge?: string;
  cameraZoomDist?: number;
  outcome: SimLabTestOutcome;
  durationMs: number;
  errorMessage?: string;
  skipReason?: string;
  primaryWorldKind: SimLabWorldKind | 'none';
  surfaceId: string;
  initialMapGenSeed?: number;
  initialMapGenPreset?: string;
  steps: SimLabTimelineStep[];
  assertions: SimLabAssertionRecord[];
  finalSnapshot?: unknown;
  bounds: SimLabBounds;
  totalBuildActions: number;
  totalSimTicks: number;
}

const loadedSuites = new Set<string>();
const suiteLoadPromises = new Map<string, Promise<RegisteredSimLabTest[]>>();
const suiteStatusCache = new Map<string, Map<string, SimLabTestStatus>>();

function safeSerializeWorld(kind: SimLabWorldKind, instance: unknown): unknown {
  if (!instance || typeof instance !== 'object') return undefined;
  try {
    if (kind === 'factory') {
      const eng = instance as CapytorioFactoryEngine;
      if (typeof eng.serialize === 'function') {
        return eng.serialize();
      }
    } else if (kind === 'rail') {
      const rn = instance as CapytorioRailNetwork;
      if (typeof rn.serialize === 'function') {
        return rn.serialize();
      }
    } else if (kind === 'dogs') {
      const ds = instance as CapytorioSausageDogSystem;
      if (typeof ds.serialize === 'function') {
        return ds.serialize();
      }
    } else if (kind === 'space') {
      const sp = instance as CapytorioSpacePlatformEngine;
      if (typeof sp.serialize === 'function') {
        return sp.serialize();
      }
    } else if (kind === 'heat') {
      const hn = instance as CapytorioHeatNetwork;
      // Extract lightweight thermal node snapshot from internal nodes if accessible
      const rawNodes = (hn as unknown as {
        nodes?: Array<{
          gx: number;
          gz: number;
          tempC: number;
          kind: string;
          machine?: {
            id: number;
            variantItemId?: string;
            dir?: number;
            gx: number;
            gz: number;
          };
        }>;
      }).nodes;
      if (Array.isArray(rawNodes)) {
        return {
          heatNodes: rawNodes.map((n) => ({
            gx: n.machine?.gx ?? n.gx,
            gz: n.machine?.gz ?? n.gz,
            variantItemId: n.machine?.variantItemId ?? 'heat_pipe',
            dir: n.machine?.dir ?? 0,
            tempC: n.tempC,
          })),
        };
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function summarizeSeededBuffers(factorySnap: unknown): string[] {
  const notes: string[] = [];
  if (!factorySnap || typeof factorySnap !== 'object') return notes;
  const env = factorySnap as {
    surfaces?: Record<string, { machines?: Array<{ variantItemId?: string; gx: number; gz: number; inputBuffer?: Record<string, number>; beltItems?: unknown[] }> }>;
    machines?: Array<{ variantItemId?: string; gx: number; gz: number; inputBuffer?: Record<string, number>; beltItems?: unknown[] }>;
  };
  const machines = env.machines ?? Object.values(env.surfaces ?? {})[0]?.machines ?? [];
  for (let i = 0; i < machines.length && notes.length < 4; i++) {
    const m = machines[i];
    if (m.inputBuffer) {
      const entries = Object.entries(m.inputBuffer).filter(([, qty]) => qty > 0);
      if (entries.length > 0) {
        const preview = entries
          .slice(0, 2)
          .map(([k, v]) => `${v}x ${k.replace(/_/g, ' ')}`)
          .join(', ');
        notes.push(`Seeded ${preview} in ${(m.variantItemId ?? 'machine').replace(/_/g, ' ')} (${m.gx},${m.gz})`);
      }
    }
    if (Array.isArray(m.beltItems) && m.beltItems.length > 0 && notes.length < 4) {
      notes.push(`Seeded ${m.beltItems.length} belt item(s) at (${m.gx},${m.gz})`);
    }
  }
  return notes;
}

function computeBoundsFromPoints(
  points: Array<{ gx: number; gz: number }>,
  fallbackSnap?: unknown
): SimLabBounds {
  const candidates: Array<{ gx: number; gz: number }> = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (Number.isFinite(p.gx) && Number.isFinite(p.gz)) {
      candidates.push(p);
    }
  }

  // Only scan serialized snapshot machines/rails when tests bypassed placeMachine()
  if (candidates.length === 0 && fallbackSnap && typeof fallbackSnap === 'object') {
    const env = fallbackSnap as {
      surfaces?: Record<
        string,
        {
          machines?: Array<{ gx: number; gz: number; type?: string }>;
          rails?: { segments?: Array<{ gx: number; gz: number }> };
        }
      >;
      machines?: Array<{ gx: number; gz: number; type?: string }>;
      segments?: Array<{ gx: number; gz: number }>;
      heatNodes?: Array<{ gx: number; gz: number }>;
    };
    const surf = env.surfaces ? Object.values(env.surfaces)[0] : undefined;
    const rawMachines = env.machines ?? surf?.machines ?? [];
    const nonPadMachines = rawMachines.filter(
      (m) => m.type !== 'ufo_landing_pad' && m.type !== 'crash_site'
    );
    const coords = [
      ...(nonPadMachines.length > 0 ? nonPadMachines : rawMachines),
      ...(env.segments ?? surf?.rails?.segments ?? []),
      ...(env.heatNodes ?? []),
    ];
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      if (Number.isFinite(c.gx) && Number.isFinite(c.gz)) {
        candidates.push({ gx: c.gx, gz: c.gz });
      }
    }
  }

  if (candidates.length === 0) {
    return { minGx: -6, maxGx: 6, minGz: -6, maxGz: 6, centerGx: 0, centerGz: 0, spanTiles: 12 };
  }

  // Pick the densest spatial cluster (radius 18 tiles; ties favor the latest-built cluster)
  // so multi-stage tests with an early distant probe (e.g. shoreline check + remote power plant)
  // focus squarely on the main factory rather than empty grass in between.
  const CLUSTER_RADIUS_SQ = 18 * 18;
  let bestAnchorIdx = candidates.length - 1;
  let bestCount = -1;
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    let count = 0;
    for (let j = 0; j < candidates.length; j++) {
      const dx = candidates[j].gx - a.gx;
      const dz = candidates[j].gz - a.gz;
      if (dx * dx + dz * dz <= CLUSTER_RADIUS_SQ) {
        count++;
      }
    }
    if (count >= bestCount) {
      bestCount = count;
      bestAnchorIdx = i;
    }
  }

  const anchor = candidates[bestAnchorIdx];
  let minGx = Infinity;
  let maxGx = -Infinity;
  let minGz = Infinity;
  let maxGz = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const p = candidates[i];
    const dx = p.gx - anchor.gx;
    const dz = p.gz - anchor.gz;
    if (dx * dx + dz * dz > CLUSTER_RADIUS_SQ) continue;
    if (p.gx < minGx) minGx = p.gx;
    if (p.gx > maxGx) maxGx = p.gx;
    if (p.gz < minGz) minGz = p.gz;
    if (p.gz > maxGz) maxGz = p.gz;
  }

  const spanX = Math.max(6, maxGx - minGx + 4);
  const spanZ = Math.max(6, maxGz - minGz + 4);
  return {
    minGx,
    maxGx,
    minGz,
    maxGz,
    centerGx: (minGx + maxGx) * 0.5,
    centerGz: (minGz + maxGz) * 0.5,
    spanTiles: Math.max(spanX, spanZ),
  };
}

async function ensureSuitePrerequisites(suite: SimLabSuiteDescriptor): Promise<void> {
  ensureBrowserProcessShim();
  if (!isCapytorioCatalogHydrated()) {
    await ensureCapytorioCatalogLoaded();
  }
  const tierTasks: Promise<unknown>[] = [];
  if (suite.requiredTiers.includes('rails')) {
    tierTasks.push(loadCapytorioRailsTier());
  }
  if (suite.requiredTiers.includes('space')) {
    tierTasks.push(loadCapytorioSpaceTier());
  }
  if (suite.requiredTiers.includes('planets')) {
    tierTasks.push(
      loadCapytorioPlanetTier('lava_world'),
      loadCapytorioPlanetTier('zappy_world'),
      loadCapytorioPlanetTier('swamp_world'),
      loadCapytorioPlanetTier('penguin_world')
    );
  }
  if (tierTasks.length > 0) {
    await Promise.all(tierTasks);
  }
}

let runnerMutexTail: Promise<void> = Promise.resolve();

function withSimLabRunnerMutex<T>(fn: () => Promise<T>): Promise<T> {
  const prev = runnerMutexTail;
  let release!: () => void;
  runnerMutexTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  return prev.then(fn).finally(() => {
    release();
  });
}

export async function loadSimLabSuite(suiteId: string): Promise<RegisteredSimLabTest[]> {
  const suite = SIMLAB_SUITE_BY_ID.get(suiteId);
  if (!suite) {
    throw new Error(`Unknown Sim Lab suite: ${suiteId}`);
  }
  if (loadedSuites.has(suiteId)) {
    return getRegisteredSimLabTests(suiteId);
  }
  const inflight = suiteLoadPromises.get(suiteId);
  if (inflight) return inflight;

  const task = (async () => {
    await ensureSuitePrerequisites(suite);
    return withSimLabRunnerMutex(async () => {
      if (loadedSuites.has(suiteId)) {
        return getRegisteredSimLabTests(suiteId);
      }
      const savedPlanet = getActiveCapytorioPlanet();
      const savedMapGen = cloneCapytorioMapGenConfig(getActiveCapytorioMapGen());
      beginSimLabSuiteCollection(suiteId);
      try {
        await suite.load();
        loadedSuites.add(suiteId);
        return getRegisteredSimLabTests(suiteId);
      } finally {
        endSimLabSuiteCollection();
        setActiveCapytorioPlanet(savedPlanet);
        setActiveCapytorioMapGen(savedMapGen, savedPlanet);
      }
    });
  })().finally(() => {
    suiteLoadPromises.delete(suiteId);
  });

  suiteLoadPromises.set(suiteId, task);
  return task;
}

export function getCachedSuiteStatuses(suiteId: string): Map<string, SimLabTestStatus> {
  let map = suiteStatusCache.get(suiteId);
  if (!map) {
    map = new Map();
    suiteStatusCache.set(suiteId, map);
  }
  return map;
}

export function buildInitialTestStatuses(
  suiteId: string,
  tests: readonly RegisteredSimLabTest[]
): SimLabTestStatus[] {
  const cache = getCachedSuiteStatuses(suiteId);
  return tests.map((t) => {
    const existing = cache.get(t.id);
    if (existing) return existing;
    const curated = findCuratedHighlightForTest(suiteId, t.name);
    const status: SimLabTestStatus = {
      testId: t.id,
      suiteId,
      slug: t.slug,
      name: t.name,
      displayTitle: curated?.title ?? t.name,
      summary: curated?.summary,
      curatedBadge: curated?.badge,
      outcome: t.skipReason ? 'skipped' : 'idle',
      durationMs: 0,
      assertionCount: 0,
      passedAssertions: 0,
      skipReason: t.skipReason,
      hasVisualWorld: true,
    };
    cache.set(t.id, status);
    return status;
  });
}

function yieldToBrowserFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Runs a single real unit test with `SimLabObserver` attached, recording every
 * build action, pre/post simulation snapshot, tick count, and assertion into a
 * playable 3D `SimLabRecordedTimeline`.
 */
export async function recordSimLabTestTimeline(
  suiteId: string,
  testIdOrSlug: string,
  options?: {
    tutorialSeed?: number;
    captureSnapshots?: boolean;
  }
): Promise<SimLabRecordedTimeline> {
  const tests = await loadSimLabSuite(suiteId);
  const testCase = tests.find((t) => t.id === testIdOrSlug || t.slug === testIdOrSlug);
  if (!testCase) {
    throw new Error(`Test "${testIdOrSlug}" not found in suite "${suiteId}"`);
  }

  const curated = findCuratedHighlightForTest(suiteId, testCase.name);
  const captureSnapshots = options?.captureSnapshots !== false;

  return withSimLabRunnerMutex(async () => {
    // Save module-global mapgen state & process.env so dry-runs are 100% pure
    const savedPlanet = getActiveCapytorioPlanet();
    const savedMapGen = cloneCapytorioMapGenConfig(getActiveCapytorioMapGen());
  // Guarantee every test starts on default Capys World just like fresh Node execution
  setActiveCapytorioPlanet('capys_world');
  resetActiveCapytorioMapGenToDefault();
  ensureBrowserProcessShim(
    options?.tutorialSeed !== undefined
      ? { CAPY_TUTORIAL_SEED: String(options.tutorialSeed) }
      : { CAPY_TUTORIAL_SEED: '42', CAPY_TUTORIAL_FULL_SEEDS: undefined }
  );

  const steps: SimLabTimelineStep[] = [];
  const assertions: SimLabAssertionRecord[] = [];
  const recordedPoints: Array<{ gx: number; gz: number }> = [];

  let primaryWorldKind: SimLabWorldKind | 'none' = 'none';
  let primaryWorldInstance: unknown = null;
  let primarySurfaceId = 'capys_world';
  let initialMapGenSeed: number | undefined;
  let initialMapGenPreset: string | undefined;
  let activeSimRun: SimLabSimRunTimelineStep | null = null;
  let totalBuildActions = 0;
  let totalSimTicks = 0;
  let lastActionGx: number | undefined;
  let lastActionGz: number | undefined;

  const WORLD_PRIORITY: Record<SimLabWorldKind, number> = {
    factory: 5,
    space: 4,
    rail: 3,
    dogs: 2,
    heat: 1,
  };

  const finalizeActiveSimRun = () => {
    if (!activeSimRun) return;
    if (captureSnapshots && primaryWorldKind !== 'none' && primaryWorldInstance) {
      activeSimRun.postSnapshot = safeSerializeWorld(primaryWorldKind, primaryWorldInstance);
    }
    activeSimRun.label = `Simulate ${activeSimRun.tickCount} tick${activeSimRun.tickCount === 1 ? '' : 's'} (${(activeSimRun.tickCount * activeSimRun.dt).toFixed(1)}s)`;
    activeSimRun = null;
  };

  const observer: SimLabObserverSink = {
    onWorldCreated(kind, instance, meta) {
      // Promote primary world (prefer CapytorioFactoryEngine when present, else standalone network)
      const currentPrio = primaryWorldKind === 'none' ? 0 : WORLD_PRIORITY[primaryWorldKind];
      if (WORLD_PRIORITY[kind] >= currentPrio) {
        // Keep the richest factory instance if multiple are created; update when newer or higher priority
        if (primaryWorldKind !== 'factory' || kind === 'factory') {
          primaryWorldKind = kind;
          primaryWorldInstance = instance;
          if (typeof meta?.surfaceId === 'string') {
            primarySurfaceId = meta.surfaceId;
          }
        }
      }
    },
    onAction(kind, instance, label, gx, gz, payload) {
      if (
        primaryWorldInstance === null ||
        (primaryWorldKind === 'factory' && instance !== primaryWorldInstance && kind === 'place_machine')
      ) {
        if (kind === 'place_machine') {
          primaryWorldKind = 'factory';
          primaryWorldInstance = instance;
        }
      }
      if (kind === 'mapgen' && payload) {
        if (typeof payload.seed === 'number') initialMapGenSeed = payload.seed;
        if (typeof payload.preset === 'string') initialMapGenPreset = payload.preset;
      }

      finalizeActiveSimRun();
      const safeGx = typeof gx === 'number' && Number.isFinite(gx) ? gx : 0;
      const safeGz = typeof gz === 'number' && Number.isFinite(gz) ? gz : 0;
      if (typeof gx === 'number' && typeof gz === 'number') {
        recordedPoints.push({ gx: safeGx, gz: safeGz });
        lastActionGx = safeGx;
        lastActionGz = safeGz;
      }

      totalBuildActions += 1;
      // Cap individual build step entries for gigantic tutorial/stress tests while preserving all snapshots
      if (steps.length < 360) {
        steps.push({
          kind: 'build',
          index: steps.length,
          actionKind: kind,
          worldKind: primaryWorldKind === 'none' ? 'factory' : primaryWorldKind,
          label,
          gx: safeGx,
          gz: safeGz,
          payload,
        });
      }
    },
    onStep(kind, instance, dt) {
      // Ignore inner heat/rail/dog sub-steps triggered inside CapytorioFactoryEngine.step()
      if (primaryWorldKind === 'factory' && kind !== 'factory') {
        return;
      }
      if (primaryWorldKind === 'none') {
        primaryWorldKind = kind;
        primaryWorldInstance = instance;
      }
      totalSimTicks += 1;
      if (activeSimRun && activeSimRun.worldKind === kind) {
        activeSimRun.tickCount += 1;
        return;
      }
      finalizeActiveSimRun();
      const currentPrimaryKind = primaryWorldKind as SimLabWorldKind | 'none';
      const preSnap =
        captureSnapshots && currentPrimaryKind !== 'none'
          ? safeSerializeWorld(currentPrimaryKind, instance)
          : undefined;
      const simStep: SimLabSimRunTimelineStep = {
        kind: 'sim_run',
        index: steps.length,
        worldKind: kind,
        tickCount: 1,
        dt: Number.isFinite(dt) && dt > 0 ? dt : 0.05,
        label: 'Simulate 1 tick',
        preSnapshot: preSnap,
        seedNotes: kind === 'factory' ? summarizeSeededBuffers(preSnap) : [],
      };
      steps.push(simStep);
      activeSimRun = simStep;
    },
    onAssertion(record) {
      finalizeActiveSimRun();
      assertions.push(record);
      if (steps.length < 480) {
        steps.push({
          kind: 'assertion',
          index: steps.length,
          record,
          focusGx: lastActionGx,
          focusGz: lastActionGz,
        });
      }
    },
  };

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let outcome: SimLabTestOutcome = 'passed';
  let errorMessage: string | undefined;
  let skipReason: string | undefined = testCase.skipReason;

  // Temporarily shadow browser `Worker` during dry-run so universe/dog/background-sim
  // unit tests execute deterministically in-process just like in Node.js (zero stray workers).
  const gWorker = globalThis as unknown as { Worker?: unknown };
  const prevWorker = gWorker.Worker;
  let shadowedWorker = false;

  if (skipReason) {
    outcome = 'skipped';
  } else {
    const prevObserver = setSimLabObserver(observer);
    try {
      if (typeof prevWorker !== 'undefined') {
        try {
          gWorker.Worker = undefined;
          shadowedWorker = true;
        } catch {
          shadowedWorker = false;
        }
      }
      let ranBeforeEach = false;
      try {
        for (let i = 0; i < testCase.beforeEachFns.length; i++) {
          await testCase.beforeEachFns[i]();
        }
        ranBeforeEach = true;
        const ctx = createSimLabTestContext(testCase.name);
        await testCase.fn(ctx);
      } finally {
        if (ranBeforeEach) {
          for (let i = 0; i < testCase.afterEachFns.length; i++) {
            try {
              await testCase.afterEachFns[i]();
            } catch {
              // Ensure cleanup runs without masking primary test outcome
            }
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isNodeMockEnvSkip =
        isSimLabNodeOnlySkipError(err) ||
        isSimLabExplicitSkipError(err) ||
        /Cannot set property (?:document|window) of #<Window>/i.test(msg) ||
        /process\.on is not a function/i.test(msg);
      if (isNodeMockEnvSkip) {
        outcome = 'skipped';
        skipReason = isSimLabNodeOnlySkipError(err) || isSimLabExplicitSkipError(err)
          ? msg
          : 'Skipped in browser Sim Lab (Node-only DOM/process mock test)';
      } else {
        outcome = 'failed';
        errorMessage = msg;
      }
    } finally {
      finalizeActiveSimRun();
      setSimLabObserver(prevObserver);
      if (shadowedWorker) {
        try {
          gWorker.Worker = prevWorker;
        } catch {
          // Ignore non-writable restore errors
        }
      }
    }
  }

  const finalPrimaryKind = primaryWorldKind as SimLabWorldKind | 'none';
  const finalSnapshot =
    captureSnapshots && finalPrimaryKind !== 'none' && primaryWorldInstance
      ? safeSerializeWorld(finalPrimaryKind, primaryWorldInstance)
      : undefined;

  if (
    finalPrimaryKind === 'factory' &&
    primaryWorldInstance &&
    typeof (primaryWorldInstance as { surfaceId?: string }).surfaceId === 'string'
  ) {
    primarySurfaceId = (primaryWorldInstance as { surfaceId: string }).surfaceId;
  }

  // Restore global mapgen state cleanly after dry-run recording
  setActiveCapytorioPlanet(savedPlanet);
  setActiveCapytorioMapGen(savedMapGen, savedPlanet);

  const durationMs = Math.max(
    0,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );
  const bounds = computeBoundsFromPoints(recordedPoints, finalSnapshot);

  // Update in-memory suite status cache
  const cache = getCachedSuiteStatuses(suiteId);
  cache.set(testCase.id, {
    testId: testCase.id,
    suiteId,
    slug: testCase.slug,
    name: testCase.name,
    displayTitle: curated?.title ?? testCase.name,
    summary: curated?.summary,
    curatedBadge: curated?.badge,
    outcome,
    durationMs,
    assertionCount: assertions.length,
    passedAssertions: assertions.filter((a) => a.passed).length,
    errorMessage,
    skipReason,
    hasVisualWorld: primaryWorldKind !== 'none',
  });

  return {
    suiteId,
    testId: testCase.id,
    slug: testCase.slug,
    name: testCase.name,
    displayTitle: curated?.title ?? testCase.name,
    summary: curated?.summary,
    curatedBadge: curated?.badge,
    cameraZoomDist: curated?.cameraZoomDist,
    outcome,
    durationMs,
    errorMessage,
    skipReason,
    primaryWorldKind,
    surfaceId: primarySurfaceId,
    initialMapGenSeed,
    initialMapGenPreset,
    steps,
    assertions,
    finalSnapshot,
    bounds,
    totalBuildActions,
    totalSimTicks,
  };
  });
}

/**
 * Fast headless verification across all tests in a suite, yielding between tests
 * so the Capypedia UI updates smoothly with live pass/fail/skip badges.
 */
export async function verifySimLabSuite(
  suiteId: string,
  options?: {
    signal?: AbortSignal;
    onTestComplete?: (status: SimLabTestStatus, completedCount: number, totalCount: number) => void;
  }
): Promise<SimLabSuiteVerifyResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const tests = await loadSimLabSuite(suiteId);
  const statuses: SimLabTestStatus[] = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  let lastYield = typeof performance !== 'undefined' ? performance.now() : Date.now();
  for (let i = 0; i < tests.length; i++) {
    if (options?.signal?.aborted) break;
    const tc = tests[i];
    const recorded = await recordSimLabTestTimeline(suiteId, tc.id, {
      captureSnapshots: false,
    });
    const status = getCachedSuiteStatuses(suiteId).get(tc.id)!;
    statuses.push(status);
    if (recorded.outcome === 'passed') passed += 1;
    else if (recorded.outcome === 'failed') failed += 1;
    else skipped += 1;

    options?.onTestComplete?.(status, i + 1, tests.length);

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastYield >= 16) {
      await yieldToBrowserFrame();
      lastYield = typeof performance !== 'undefined' ? performance.now() : Date.now();
    }
  }

  const durationMs = Math.max(
    0,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );
  return {
    suiteId,
    total: tests.length,
    passed,
    failed,
    skipped,
    durationMs,
    statuses,
  };
}
