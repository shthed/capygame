#!/usr/bin/env node
/**
 * Fast, unified unit-test runner for CapyGame.
 *
 * - Single source of truth for suite groups (`core`, `universe`, `capytorio`, `tutorials`, `fast`, `ci-smoke`, `all`).
 * - Eliminates per-file `tsx` + Three.js cold-boot overhead by running batched suites in-process
 *   (`node:test` `run({ isolation: 'none' })`) across parallel Node workers (LPT bin-packed by weight).
 * - Keeps full test execution fast for local dev work while powering lightweight CI subsets (`npm run test:ci`).
 */
import { fork } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const HEAVY_TUTORIAL_SUITES = [
  'src/capygame/engine/capytorio/CapytorioStarterTutorial.test.ts',
  'src/capygame/engine/capytorio/CapytorioCoalPowerTutorial.test.ts',
  'src/capygame/engine/capytorio/CapytorioTutorialScience.test.ts',
];

export const SUITE_GROUPS = {
  core: [
    'src/capygame/services/ProgressionAndPhysics.test.ts',
    'src/capygame/services/SaveAndCloudSync.test.ts',
    'src/capygame/services/AudioSynthesisMath.test.ts',
    'src/capygame/services/FeedbackAndWorker.test.ts',
    'src/capygame/services/AnalyticsAndWorker.test.ts',
    'src/capygame/engine/physics/CapyBiomechanicsAndHeatAvoidance.test.ts',
  ],
  universe: [
    'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts',
    'src/capygame/engine/UniverseAndGpuMath.test.ts',
    'src/capygame/engine/controllers/ForestPlacementMath.test.ts',
    'src/capygame/engine/forestMicroSpecimens.test.ts',
    'src/capygame/engine/UfoFlightSequence.test.ts',
    'src/capygame/engine/TutorialCatalog.test.ts',
    'src/capygame/engine/FocusGuard.test.ts',
    'src/capygame/engine/UrlHashRoute.test.ts',
  ],
  capytorio: [
    'src/capygame/engine/CapytorioFactoryEngine.test.ts',
    'src/capygame/engine/capytorio/CapytorioCatalogSchema.test.ts',
    'src/capygame/engine/capytorio/CapytorioPhase0B.test.ts',
    'src/capygame/engine/capytorio/CapytorioHeatAndQuality.test.ts',
    'src/capygame/engine/capytorio/CapytorioCircuitsAndBots.test.ts',
    'src/capygame/engine/capytorio/CapytorioRailwaysAndVehicles.test.ts',
    'src/capygame/engine/capytorio/CapytorioFallenTreesAndDogs.test.ts',
    'src/capygame/engine/capytorio/CapytorioSausageDogs.test.ts',
    'src/capygame/engine/capytorio/CapytorioSpaceAndRemoteView.test.ts',
    'src/capygame/engine/capytorio/CapytorioPlanetsWave1.test.ts',
    'src/capygame/engine/capytorio/CapytorioPlanetsWave2.test.ts',
    'src/capygame/engine/capytorio/CapytorioLogisticsMath.test.ts',
    'src/capygame/engine/capytorio/CapytorioElectricNetwork.test.ts',
    'src/capygame/engine/capytorio/CapytorioFluidNetwork.test.ts',
    'src/capygame/components/capytorio/CapytorioInventoryLogic.test.ts',
    'src/capygame/engine/capytorio/FactorioMapGen.test.ts',
    'src/capygame/engine/capytorio/CapytorioTutorialPlannerCore.test.ts',
    'src/capygame/engine/capytorio/CapytorioUpsAndOptimization.test.ts',
    'src/capygame/engine/capytorio/CapytorioQolImprovements.test.ts',
    'src/capygame/engine/capytorio/FactorioBlueprint20Parity.test.ts',
    'src/capygame/engine/capytorio/CapytorioTilesAndCliffs.test.ts',
    'src/capygame/engine/capytorio/CapytorioEquipmentAndArsenal.test.ts',
    'src/capygame/engine/capytorio/CapytorioTechTree275.test.ts',
    ...HEAVY_TUTORIAL_SUITES,
  ],
};

export const ALL_UNIT_SUITES = [
  ...SUITE_GROUPS.core,
  ...SUITE_GROUPS.universe,
  ...SUITE_GROUPS.capytorio,
];

const HEAVY_TUTORIAL_SET = new Set(HEAVY_TUTORIAL_SUITES);

export const FAST_UNIT_SUITES = ALL_UNIT_SUITES.filter((s) => !HEAVY_TUTORIAL_SET.has(s));

/**
 * Minimal cross-cutting smoke subset used on GitHub Actions when no PR file diff is available
 * (e.g. post-merge push to `main` or manual dispatch without `--files`).
 */
export const CI_SMOKE_SUITES = [
  'src/capygame/services/ProgressionAndPhysics.test.ts',
  'src/capygame/services/SaveAndCloudSync.test.ts',
  'src/capygame/engine/TutorialCatalog.test.ts',
  'src/capygame/engine/UrlHashRoute.test.ts',
  'src/capygame/engine/FocusGuard.test.ts',
  'src/capygame/engine/capytorio/CapytorioCatalogSchema.test.ts',
];

/**
 * Relative in-process runtime weights (seconds) for longest-processing-time-first (LPT) worker bin-packing.
 */
const SUITE_WEIGHT_HINT = {
  'src/capygame/engine/capytorio/CapytorioStarterTutorial.test.ts': 45,
  'src/capygame/engine/capytorio/CapytorioTutorialScience.test.ts': 35,
  'src/capygame/engine/capytorio/CapytorioCoalPowerTutorial.test.ts': 20,
  'src/capygame/engine/capytorio/FactorioMapGen.test.ts': 6.5,
  'src/capygame/engine/CapytorioFactoryEngine.test.ts': 4.0,
  'src/capygame/services/ProgressionAndPhysics.test.ts': 3.0,
  'src/capygame/engine/capytorio/CapytorioTilesAndCliffs.test.ts': 2.0,
  'src/capygame/engine/capytorio/CapytorioFallenTreesAndDogs.test.ts': 1.5,
  'src/capygame/engine/capytorio/CapytorioFluidNetwork.test.ts': 1.2,
  'src/capygame/engine/capytorio/CapytorioSausageDogs.test.ts': 1.0,
  'src/capygame/engine/UfoFlightSequence.test.ts': 0.8,
  'src/capygame/engine/capytorio/CapytorioRailwaysAndVehicles.test.ts': 0.8,
  'src/capygame/engine/UniverseAndGpuMath.test.ts': 0.8,
  'src/capygame/engine/capytorio/CapytorioHeatAndQuality.test.ts': 0.6,
};
const DEFAULT_SUITE_WEIGHT = 0.2;

export function resolveSuiteGroup(groupName) {
  switch (groupName) {
    case 'all':
      return [...ALL_UNIT_SUITES];
    case 'fast':
      return [...FAST_UNIT_SUITES];
    case 'core':
      return [...SUITE_GROUPS.core];
    case 'universe':
      return [...SUITE_GROUPS.universe];
    case 'capytorio':
      return [...SUITE_GROUPS.capytorio];
    case 'tutorials':
      return [...HEAVY_TUTORIAL_SUITES];
    case 'ci-smoke':
      return [...CI_SMOKE_SUITES];
    default:
      throw new Error(
        `Unknown test group "${groupName}". Expected one of: all, fast, core, universe, capytorio, tutorials, ci-smoke.`
      );
  }
}

export function partitionSuitesForWorkers(files, workerCount) {
  const unique = Array.from(new Set(files));
  const count = Math.max(1, Math.min(workerCount, unique.length));
  if (count <= 1) return unique.length > 0 ? [unique] : [];

  const sorted = [...unique].sort(
    (a, b) => (SUITE_WEIGHT_HINT[b] ?? DEFAULT_SUITE_WEIGHT) - (SUITE_WEIGHT_HINT[a] ?? DEFAULT_SUITE_WEIGHT)
  );
  const buckets = Array.from({ length: count }, () => ({ files: [], load: 0 }));

  for (const file of sorted) {
    let lightest = buckets[0];
    for (let i = 1; i < buckets.length; i++) {
      if (buckets[i].load < lightest.load) lightest = buckets[i];
    }
    lightest.files.push(file);
    lightest.load += SUITE_WEIGHT_HINT[file] ?? DEFAULT_SUITE_WEIGHT;
  }

  return buckets.map((b) => b.files).filter((b) => b.length > 0);
}

async function runWorkerBatch(files, verbose) {
  const { run } = await import('node:test');
  const t0 = performance.now();
  let pass = 0;
  let fail = 0;
  let skipped = 0;
  const failures = [];

  const stream = run({
    files: files.map((f) => path.resolve(process.cwd(), f)),
    isolation: 'none',
  });

  stream.on('test:pass', (ev) => {
    if (ev.nesting > 0) return;
    if (ev.skip) {
      skipped++;
      return;
    }
    pass++;
    if (verbose) {
      const ms = typeof ev.details?.duration_ms === 'number' ? `${ev.details.duration_ms.toFixed(0)}ms` : '';
      console.log(`  ok - ${ev.name} ${ms}`);
    }
  });

  stream.on('test:fail', (ev) => {
    const err = ev.details?.error;
    const isParentWrapper = ev.nesting === 0 && err?.failureType === 'subtestsFailed';
    if (ev.nesting === 0) {
      fail++;
    }
    if (isParentWrapper) return;
    const cause = err?.cause ?? err;
    const msg = cause?.stack || cause?.message || String(cause ?? 'Unknown failure');
    failures.push({
      file: ev.file ? path.relative(process.cwd(), ev.file) : '',
      name: ev.name,
      message: msg,
    });
  });

  for await (const _ of stream) {
    // Drain test runner event stream until all suites finish naturally
  }

  const ms = performance.now() - t0;
  if (typeof process.send === 'function') {
    process.send({ pass, fail, skipped, ms, failures, files });
  }
  if (fail > 0) {
    process.exitCode = 1;
  }
}

export async function runUnitTestFiles(files, options = {}) {
  const uniqueFiles = Array.from(new Set(files));
  if (uniqueFiles.length === 0) {
    console.log('[unit-tests] No suites selected (0 tests).');
    return { ok: true, pass: 0, fail: 0, skipped: 0, ms: 0 };
  }

  const maxAutoWorkers = Math.max(1, Math.min(os.availableParallelism(), 6));
  const requestedWorkers =
    typeof options.workers === 'number' && Number.isFinite(options.workers) && options.workers >= 1
      ? Math.floor(options.workers)
      : maxAutoWorkers;
  const verbose = Boolean(options.verbose);

  // For a single file, still execute via one tsx child process so ESM + TypeScript loading is clean.
  const batches = partitionSuitesForWorkers(uniqueFiles, requestedWorkers);
  const scriptPath = path.resolve(process.cwd(), 'scripts/run-unit-tests.mjs');
  const t0 = performance.now();

  const workerPromises = batches.map(
    (batch) =>
      new Promise((resolve) => {
        const workerArgs = ['--worker', ...(verbose ? ['--verbose'] : []), ...batch];
        const child = fork(scriptPath, workerArgs, {
          execArgv: ['--import', 'tsx'],
          stdio: verbose ? ['ignore', 'inherit', 'inherit', 'ipc'] : ['ignore', 'pipe', 'pipe', 'ipc'],
          env: process.env,
        });

        let summary = null;
        let stderrBuf = '';
        let stdoutBuf = '';
        if (!verbose) {
          child.stdout?.on('data', (chunk) => {
            stdoutBuf += chunk.toString();
          });
          child.stderr?.on('data', (chunk) => {
            stderrBuf += chunk.toString();
          });
        }

        child.on('message', (msg) => {
          summary = msg;
        });

        child.on('close', (code, signal) => {
          resolve({
            code: code ?? (signal ? 1 : 0),
            signal,
            summary,
            batch,
            stdoutBuf,
            stderrBuf,
          });
        });
      })
  );

  const results = await Promise.all(workerPromises);
  const totalMs = performance.now() - t0;

  let totalPass = 0;
  let totalFail = 0;
  let totalSkipped = 0;
  let anyNonZero = false;

  for (const r of results) {
    if (r.code !== 0) anyNonZero = true;
    if (r.summary) {
      totalPass += r.summary.pass;
      totalFail += r.summary.fail;
      totalSkipped += r.summary.skipped;
      for (const f of r.summary.failures) {
        console.error(`\nFAIL [${f.file || 'test'}] ${f.name}\n${f.message}`);
      }
    } else if (r.code !== 0) {
      console.error(`\nWorker crashed (code=${r.code}, signal=${r.signal}) for batch: ${r.batch.join(', ')}`);
      if (r.stdoutBuf) console.error(r.stdoutBuf);
      if (r.stderrBuf) console.error(r.stderrBuf);
    }
  }

  const ok = !anyNonZero && totalFail === 0;
  const statusLabel = ok ? 'PASS' : 'FAIL';
  const skipNote = totalSkipped > 0 ? `, ${totalSkipped} skipped` : '';
  console.log(
    `[unit-tests] ${statusLabel} ${totalPass}/${totalPass + totalFail} tests across ${uniqueFiles.length} suite(s) (${batches.length} worker${batches.length === 1 ? '' : 's'}, ${(totalMs / 1000).toFixed(2)}s${skipNote})`
  );

  return { ok, pass: totalPass, fail: totalFail, skipped: totalSkipped, ms: totalMs };
}

async function main() {
  const args = process.argv.slice(2);
  let isWorker = false;
  let verbose = false;
  let workers = undefined;
  const groups = [];
  const explicitFiles = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--worker') {
      isWorker = true;
    } else if (arg === '--verbose' || arg === '-v') {
      verbose = true;
    } else if (arg.startsWith('--group=')) {
      groups.push(arg.slice('--group='.length));
    } else if (arg === '--group' && args[i + 1]) {
      groups.push(args[++i]);
    } else if (arg.startsWith('--workers=')) {
      workers = Number.parseInt(arg.slice('--workers='.length), 10);
    } else if (arg === '--workers' && args[i + 1]) {
      workers = Number.parseInt(args[++i], 10);
    } else if (!arg.startsWith('--')) {
      explicitFiles.push(arg);
    }
  }

  if (isWorker) {
    await runWorkerBatch(explicitFiles, verbose);
    return;
  }

  let files = [...explicitFiles];
  for (const g of groups) {
    files.push(...resolveSuiteGroup(g));
  }
  if (files.length === 0) {
    files = [...ALL_UNIT_SUITES];
  }

  const res = await runUnitTestFiles(files, { workers, verbose });
  if (!res.ok) {
    process.exitCode = 1;
  }
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
