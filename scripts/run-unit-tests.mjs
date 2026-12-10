#!/usr/bin/env node
/**
 * Fast, unified unit-test runner for CapyGame.
 *
 * - Single source of truth for suite groups (`core`, `universe`, `capytorio`, `tutorials`, `fast`, `ci-smoke`, `all`).
 * - Eliminates per-file `tsx` + Three.js cold-boot overhead by running batched suites in-process
 *   (`node:test` `run({ isolation: 'none' })`) across parallel Node workers (LPT bin-packed by weight).
 * - Persists V8 bytecode compilation cache (`NODE_COMPILE_CACHE`) and EMA per-suite timing weights
 *   (`node_modules/.cache/capygame-unit-timings.json`) across runs.
 * - Transparently shards heavy tutorial suites across multiple workers without renaming files.
 * - Keeps full test execution fast for local dev work while powering lightweight CI subsets (`npm run test:ci`).
 */
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const HEAVY_TUTORIAL_SUITES = [
  'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts',
  'src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts',
  'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts',
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1MultiSeed.test.ts',
];

export const SUITE_GROUPS = {
  core: [
    'src/capygame/services/RepoContracts.test.ts',
    'src/capygame/services/ProgressionAndPhysics.test.ts',
    'src/capygame/services/SaveAndCloudSync.test.ts',
    'src/capygame/services/AudioSynthesisMath.test.ts',
    'src/capygame/services/AudioAndNativeBridge.test.ts',
    'src/services/ServiceWorkerAndPwa.test.ts',
    'src/capygame/services/FeedbackAndWorker.test.ts',
    'src/capygame/services/AnalyticsAndWorker.test.ts',
    'src/capygame/engine/physics/CapyBiomechanicsAndHeatAvoidance.test.ts',
    'src/capygame/engine/physics/WorkerProtocols.test.ts',
    'src/capygame/components/UiMarkupContracts.test.ts',
  ],
  universe: [
    'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts',
    'src/capygame/engine/UniverseAndGpuMath.test.ts',
    'src/capygame/engine/gpu/HardwareGpuAndVfx.test.ts',
    'src/capygame/universe/UniverseTierTransitionMath.test.ts',
    'src/capygame/forest/ForestPlacementMath.test.ts',
    'src/capygame/forest/ForestGamesLogic.test.ts',
    'src/capygame/universe/forestMicroSpecimens.test.ts',
    'src/capygame/engine/UfoFlightSequence.test.ts',
    'src/capygame/engine/TutorialCatalog.test.ts',
    'src/capygame/engine/FocusGuard.test.ts',
    'src/capygame/engine/UrlHashRoute.test.ts',
  ],
  capytorio: [
    'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts',
    'src/capygame/capytorio/render/Capytorio3DRenderer.test.ts',
    'src/capygame/capytorio/render/CapytorioInstancedMachineBatcher.test.ts',
    'src/capygame/capytorio/core/CapytorioCatalogSchema.test.ts',
    'src/capygame/capytorio/core/CapytorioPersistenceAndCrafting.test.ts',
    'src/capygame/capytorio/sim/CapytorioPhase0B.test.ts',
    'src/capygame/capytorio/networks/CapytorioHeatAndQuality.test.ts',
    'src/capygame/capytorio/networks/CapytorioCircuitsAndBots.test.ts',
    'src/capygame/capytorio/rail/CapytorioRailwaysAndVehicles.test.ts',
    'src/capygame/capytorio/belt/CapytorioBeltPlanner.test.ts',
    'src/capygame/capytorio/dogs/CapytorioDogPathfinder.test.ts',
    'src/capygame/capytorio/dogs/CapytorioFallenTreesAndDogs.test.ts',
    'src/capygame/capytorio/dogs/CapytorioSausageDogs.test.ts',
    'src/capygame/capytorio/sim/CapytorioPollutionGrid.test.ts',
    'src/capygame/capytorio/sim/CapytorioSpaceAndRemoteView.test.ts',
    'src/capygame/capytorio/planets/CapytorioPlanetsWave1.test.ts',
    'src/capygame/capytorio/planets/CapytorioPlanetsWave2.test.ts',
    'src/capygame/capytorio/sim/CapytorioSpoilageSystem.test.ts',
    'src/capygame/capytorio/core/CapytorioLogisticsMath.test.ts',
    'src/capygame/capytorio/networks/CapytorioElectricNetwork.test.ts',
    'src/capygame/capytorio/networks/CapytorioFluidNetwork.test.ts',
    'src/capygame/capytorio/networks/CapytorioStatsHistory.test.ts',
    'src/capygame/capytorio/ui/CapytorioInventoryLogic.test.ts',
    'src/capygame/capytorio/mapgen/CapytorioMapGen.test.ts',
    'src/capygame/capytorio/mapgen/CapytorioTerrainRelief.test.ts',
    'src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts',
    'src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts',
    'src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts',
    'src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts',
    'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts',
    'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts',
    'src/capygame/capytorio/sim/CapytorioUpsAndOptimization.test.ts',
    'src/capygame/capytorio/sim/CapytorioQolImprovements.test.ts',
    'src/capygame/capytorio/core/CapytorioBlueprint20Parity.test.ts',
    'src/capygame/capytorio/networks/CapytorioTilesAndCliffs.test.ts',
    'src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts',
    'src/capygame/capytorio/core/CapytorioTechTree275.test.ts',
    'src/capygame/capytorio/core/CapytorioTechListModel.test.ts',
    'src/capygame/capytorio/render/CapytorioItemVisualAudit.test.ts',
    'src/capygame/capytorio/simlab/SimLabRunner.test.ts',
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
  'src/capygame/services/RepoContracts.test.ts',
  'src/capygame/services/ProgressionAndPhysics.test.ts',
  'src/capygame/services/SaveAndCloudSync.test.ts',
  'src/services/ServiceWorkerAndPwa.test.ts',
  'src/capygame/components/UiMarkupContracts.test.ts',
  'src/capygame/engine/TutorialCatalog.test.ts',
  'src/capygame/engine/UrlHashRoute.test.ts',
  'src/capygame/engine/FocusGuard.test.ts',
  'src/capygame/capytorio/core/CapytorioCatalogSchema.test.ts',
];

/**
 * Fallback relative in-process runtime weights (seconds) for cold CI runs when
 * `node_modules/.cache/capygame-unit-timings.json` does not yet exist.
 */
const SUITE_WEIGHT_HINT = {
  'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts': 230,
  'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts': 55,
  'src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts': 25,
  'src/capygame/capytorio/mapgen/CapytorioMapGen.test.ts': 16.0,
  'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts': 10.5,
  'src/capygame/capytorio/render/Capytorio3DRenderer.test.ts': 1.8,
  'src/capygame/capytorio/render/CapytorioInstancedMachineBatcher.test.ts': 2.5,
  'src/capygame/capytorio/dogs/CapytorioFallenTreesAndDogs.test.ts': 6.2,
  'src/capygame/capytorio/render/CapytorioItemVisualAudit.test.ts': 4.4,
  'src/capygame/capytorio/dogs/CapytorioSausageDogs.test.ts': 2.7,
  'src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts': 2.4,
  'src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts': 35.0,
  'src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts': 3.5,
  'src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts': 4.0,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts': 1.5,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts': 16.0,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1MultiSeed.test.ts': 45.0,
  'src/capygame/capytorio/sim/CapytorioUpsAndOptimization.test.ts': 2.2,
  'src/capygame/capytorio/networks/CapytorioFluidNetwork.test.ts': 1.8,
  'src/capygame/capytorio/networks/CapytorioTilesAndCliffs.test.ts': 7.8,
  'src/capygame/capytorio/planets/CapytorioPlanetsWave1.test.ts': 1.4,
  'src/capygame/capytorio/planets/CapytorioPlanetsWave2.test.ts': 1.2,
  'src/capygame/capytorio/rail/CapytorioRailwaysAndVehicles.test.ts': 1.2,
  'src/capygame/engine/physics/WorkerProtocols.test.ts': 1.5,
  'src/capygame/capytorio/core/CapytorioPersistenceAndCrafting.test.ts': 0.9,
  'src/capygame/engine/gpu/HardwareGpuAndVfx.test.ts': 0.9,
  'src/capygame/capytorio/mapgen/CapytorioTerrainRelief.test.ts': 0.8,
  'src/capygame/services/ProgressionAndPhysics.test.ts': 0.8,
  'src/capygame/services/SaveAndCloudSync.test.ts': 0.6,
  'src/capygame/capytorio/networks/CapytorioCircuitsAndBots.test.ts': 0.9,
  'src/capygame/engine/UfoFlightSequence.test.ts': 0.8,
  'src/capygame/capytorio/sim/CapytorioQolImprovements.test.ts': 0.8,
  'src/capygame/engine/UniverseAndGpuMath.test.ts': 0.3,
  'src/capygame/capytorio/sim/CapytorioSpaceAndRemoteView.test.ts': 0.6,
  'src/capygame/capytorio/ui/CapytorioInventoryLogic.test.ts': 0.5,
  'src/capygame/capytorio/core/CapytorioBlueprint20Parity.test.ts': 0.5,
  'src/capygame/engine/TutorialCatalog.test.ts': 0.5,
  'src/capygame/capytorio/core/CapytorioCatalogSchema.test.ts': 0.4,
  'src/capygame/capytorio/sim/CapytorioSpoilageSystem.test.ts': 0.4,
  'src/capygame/capytorio/networks/CapytorioHeatAndQuality.test.ts': 0.3,
  'src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts': 0.3,
  'src/capygame/capytorio/core/CapytorioTechTree275.test.ts': 0.3,
  'src/capygame/capytorio/core/CapytorioTechListModel.test.ts': 0.2,
  'src/capygame/capytorio/networks/CapytorioStatsHistory.test.ts': 0.4,
  'src/capygame/capytorio/dogs/CapytorioDogPathfinder.test.ts': 0.3,
  'src/capygame/capytorio/sim/CapytorioPollutionGrid.test.ts': 0.3,
  'src/capygame/services/RepoContracts.test.ts': 0.3,
  'src/capygame/components/UiMarkupContracts.test.ts': 0.3,
  'src/services/ServiceWorkerAndPwa.test.ts': 0.2,
  'src/capygame/services/AudioAndNativeBridge.test.ts': 0.2,
  'src/capygame/forest/ForestGamesLogic.test.ts': 0.1,
  'src/capygame/universe/UniverseTierTransitionMath.test.ts': 0.2,
  'src/capygame/capytorio/simlab/SimLabRunner.test.ts': 0.1,
};
const DEFAULT_SUITE_WEIGHT = 0.25;
const TIMING_CACHE_REL_PATH = path.join('node_modules', '.cache', 'capygame-unit-timings.json');
const MIN_LOAD_SEC_PER_AUTO_WORKER = 1.5;

function getTimingCachePath() {
  return path.resolve(process.cwd(), TIMING_CACHE_REL_PATH);
}

function loadTimingCache() {
  try {
    const raw = fs.readFileSync(getTimingCachePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schemaVersion === 1 && typeof parsed.suites === 'object' && parsed.suites) {
      return {
        suites: parsed.suites,
        heavyTests:
          typeof parsed.heavyTests === 'object' && parsed.heavyTests ? parsed.heavyTests : {},
      };
    }
  } catch {
    // Missing or unreadable cache is non-fatal (e.g. cold CI or read-only filesystem)
  }
  return { suites: {}, heavyTests: {} };
}

function saveTimingCache(existingCache, freshSuiteSec, freshHeavyTestsSec) {
  try {
    const nextSuites = { ...(existingCache?.suites ?? {}) };
    for (const [file, sec] of Object.entries(freshSuiteSec)) {
      if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) continue;
      const prev = nextSuites[file];
      const blended =
        typeof prev === 'number' && Number.isFinite(prev) && prev > 0
          ? 0.4 * prev + 0.6 * sec
          : sec;
      nextSuites[file] = Number(blended.toFixed(3));
    }

    const nextHeavyTests = { ...(existingCache?.heavyTests ?? {}) };
    for (const [file, testMap] of Object.entries(freshHeavyTestsSec)) {
      const prevMap =
        typeof nextHeavyTests[file] === 'object' && nextHeavyTests[file]
          ? { ...nextHeavyTests[file] }
          : {};
      for (const [testName, sec] of Object.entries(testMap)) {
        if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) continue;
        const prev = prevMap[testName];
        const blended =
          typeof prev === 'number' && Number.isFinite(prev) && prev > 0
            ? 0.4 * prev + 0.6 * sec
            : sec;
        prevMap[testName] = Number(blended.toFixed(3));
      }
      nextHeavyTests[file] = prevMap;
    }

    const cachePath = getTimingCachePath();
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(
      cachePath,
      JSON.stringify(
        {
          schemaVersion: 1,
          updatedAt: new Date().toISOString(),
          suites: nextSuites,
          heavyTests: nextHeavyTests,
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
  } catch {
    // Ignore read-only filesystems or race conditions cleanly
  }
}

function resolveSuiteWeight(file, weightOverrides = null) {
  const override = weightOverrides && typeof weightOverrides[file] === 'number' ? weightOverrides[file] : undefined;
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return override;
  }
  return SUITE_WEIGHT_HINT[file] ?? DEFAULT_SUITE_WEIGHT;
}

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

/**
 * Pure deterministic LPT bin-packer for file-level worker partitioning.
 * Uses `SUITE_WEIGHT_HINT` by default (passing `weightOverrides` optionally injects EMA timings).
 */
export function partitionSuitesForWorkers(files, workerCount, weightOverrides = null) {
  const unique = Array.from(new Set(files));
  const count = Math.max(1, Math.min(workerCount, unique.length));
  if (count <= 1) return unique.length > 0 ? [unique] : [];

  const sorted = [...unique].sort(
    (a, b) => resolveSuiteWeight(b, weightOverrides) - resolveSuiteWeight(a, weightOverrides)
  );
  const buckets = Array.from({ length: count }, () => ({ files: [], load: 0 }));

  for (const file of sorted) {
    let lightest = buckets[0];
    for (let i = 1; i < buckets.length; i++) {
      if (buckets[i].load < lightest.load) lightest = buckets[i];
    }
    lightest.files.push(file);
    lightest.load += resolveSuiteWeight(file, weightOverrides);
  }

  return buckets.map((b) => b.files).filter((b) => b.length > 0);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses a simple string/template literal starting at `startIdx` inside `source`.
 * Returns `{ pattern, label, endIdx }` or `null` if not a supported literal.
 */
function parseTitleLiteralAt(source, startIdx) {
  const quote = source[startIdx];
  if (quote !== "'" && quote !== '"' && quote !== '`') return null;

  if (quote === "'" || quote === '"') {
    let raw = '';
    for (let i = startIdx + 1; i < source.length; i++) {
      const ch = source[i];
      if (ch === '\\' && i + 1 < source.length) {
        const next = source[++i];
        if (next === 'n') raw += '\n';
        else if (next === 't') raw += '\t';
        else if (next === 'r') raw += '\r';
        else raw += next;
        continue;
      }
      if (ch === quote) {
        return {
          pattern: escapeRegExp(raw),
          label: raw,
          endIdx: i + 1,
        };
      }
      raw += ch;
    }
    return null;
  }

  // Template literal: convert `${...}` interpolations into `.*` wildcards
  let pattern = '';
  let label = '';
  for (let i = startIdx + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\' && i + 1 < source.length) {
      const next = source[++i];
      pattern += escapeRegExp(next);
      label += next;
      continue;
    }
    if (ch === '$' && source[i + 1] === '{') {
      let depth = 1;
      i += 2;
      while (i < source.length && depth > 0) {
        if (source[i] === '{') depth++;
        else if (source[i] === '}') depth--;
        if (depth > 0) i++;
      }
      if (depth !== 0) return null;
      pattern += '.*';
      label += '${...}';
      continue;
    }
    if (ch === '`') {
      return {
        pattern,
        label,
        endIdx: i + 1,
      };
    }
    pattern += escapeRegExp(ch);
    label += ch;
  }
  return null;
}

function normalizeHeavyTestTimingKey(name) {
  return String(name ?? '').replace(/\(seed=[^)]+\)/g, '(seed=*)');
}

/**
 * Extracts anchored regex patterns for every top-level `test(...)` call in a `.test.ts` file.
 * Returns `null` if the file uses `describe(...)`, `test.only`/`test.skip`/`test.todo`, indented/looped `test(...)`,
 * or any unparseable title expression so the runner falls back cleanly to unsharded execution with zero risk of dropped tests.
 */
export function extractTopLevelTestPatterns(filePath) {
  let source;
  try {
    source = fs.readFileSync(path.resolve(process.cwd(), filePath), 'utf8');
  } catch {
    return null;
  }

  // Bail out to unsharded mode if describe(), test.only/skip/todo, or indented/nested test() calls exist
  if (
    /^\s*describe\s*\(/m.test(source) ||
    /^\s*test\.(only|skip|todo)\s*\(/m.test(source) ||
    /^[ \t]+test\s*\(/m.test(source)
  ) {
    return null;
  }

  const results = [];
  const seenPatterns = new Set();
  const re = /^test\s*\(/gm;
  let match;
  while ((match = re.exec(source)) !== null) {
    let idx = match.index + match[0].length;
    while (idx < source.length && /\s/.test(source[idx])) idx++;

    const direct = parseTitleLiteralAt(source, idx);
    if (direct) {
      const anchored = `^${direct.pattern}$`;
      if (seenPatterns.has(anchored)) return null;
      seenPatterns.add(anchored);
      results.push({ pattern: anchored, label: normalizeHeavyTestTimingKey(direct.label) });
      continue;
    }

    // Handle simple ternary title expressions: `COND ? 'Title A' : \`Title B ${x}\``
    const qMark = source.indexOf('?', idx);
    if (qMark === -1 || qMark - idx > 120) return null;
    let firstIdx = qMark + 1;
    while (firstIdx < source.length && /\s/.test(source[firstIdx])) firstIdx++;
    const branchA = parseTitleLiteralAt(source, firstIdx);
    if (!branchA) return null;

    let colonIdx = branchA.endIdx;
    while (colonIdx < source.length && /\s/.test(source[colonIdx])) colonIdx++;
    if (source[colonIdx] !== ':') return null;
    let secondIdx = colonIdx + 1;
    while (secondIdx < source.length && /\s/.test(source[secondIdx])) secondIdx++;
    const branchB = parseTitleLiteralAt(source, secondIdx);
    if (!branchB) return null;

    const anchored = `^(?:${branchA.pattern}|${branchB.pattern})$`;
    if (seenPatterns.has(anchored)) return null;
    seenPatterns.add(anchored);
    results.push({
      pattern: anchored,
      label: normalizeHeavyTestTimingKey(branchA.label),
      altLabel: normalizeHeavyTestTimingKey(branchB.label),
    });
  }

  return results.length >= 2 ? results : null;
}

function buildWorkUnits(uniqueFiles, effectiveWorkers, timingCache) {
  const weightOverrides = timingCache?.suites ?? null;
  const heavyTestTimings = timingCache?.heavyTests ?? {};
  const allowSharding = effectiveWorkers >= 2 && process.env.CAPY_NO_SHARD !== '1';
  const totalWeight = uniqueFiles.reduce((sum, f) => sum + resolveSuiteWeight(f, weightOverrides), 0);
  const targetBucketLoad = totalWeight / Math.max(1, effectiveWorkers);

  const shardedUnits = [];
  const unshardedFiles = [];
  let hasShardedTutorial = false;

  for (const file of uniqueFiles) {
    const fileWeight = resolveSuiteWeight(file, weightOverrides);
    const isHeavyTutorial = HEAVY_TUTORIAL_SET.has(file);
    const minShardWeight = isHeavyTutorial ? 20 : 4;
    const shouldTryShard =
      allowSharding &&
      fileWeight > Math.max(minShardWeight, targetBucketLoad * (isHeavyTutorial ? 0.65 : 0.75));

    if (shouldTryShard) {
      const entries = extractTopLevelTestPatterns(file);
      if (entries && entries.length >= 2) {
        const desiredShards = Math.ceil(
          fileWeight / Math.max(isHeavyTutorial ? 20 : 4, targetBucketLoad * 0.55)
        );
        const maxShards = Math.min(entries.length, Math.max(effectiveWorkers, 4));
        const shardCount = Math.max(2, Math.min(maxShards, desiredShards));
        const cachedTests = heavyTestTimings[file] ?? {};
        const fallbackPerTest = fileWeight / entries.length;
        const hasCachedTests = Object.keys(cachedTests).length > 0;
        const shards = Array.from({ length: shardCount }, () => ({ patterns: [], load: 0 }));

        if (hasCachedTests) {
          const weightedEntries = entries
            .map((entry) => {
              const cached =
                cachedTests[entry.label] ??
                (entry.altLabel ? cachedTests[entry.altLabel] : undefined);
              const weight =
                typeof cached === 'number' && Number.isFinite(cached) && cached > 0
                  ? cached
                  : fallbackPerTest;
              return { entry, weight };
            })
            .sort((a, b) => b.weight - a.weight);

          for (const { entry, weight } of weightedEntries) {
            let lightest = shards[0];
            for (let i = 1; i < shards.length; i++) {
              if (shards[i].load < lightest.load) lightest = shards[i];
            }
            lightest.patterns.push(entry.pattern);
            lightest.load += weight;
          }
        } else {
          for (let i = 0; i < entries.length; i++) {
            const target = shards[i % shardCount];
            target.patterns.push(entries[i].pattern);
            target.load += fallbackPerTest;
          }
        }

        const nonEmptyShards = shards.filter((s) => s.patterns.length > 0);
        if (nonEmptyShards.length >= 2) {
          if (isHeavyTutorial) hasShardedTutorial = true;
          for (const s of nonEmptyShards) {
            shardedUnits.push({
              files: [file],
              patterns: s.patterns,
              weight: Math.max(0.5, s.load),
            });
          }
          continue;
        }
      }
    }

    unshardedFiles.push(file);
  }

  const unshardedUnits = [];
  if (unshardedFiles.length > 0) {
    const batchCount = Math.max(1, Math.min(effectiveWorkers, unshardedFiles.length));
    const batches = partitionSuitesForWorkers(unshardedFiles, batchCount, weightOverrides);
    for (const batch of batches) {
      const weight = batch.reduce((sum, f) => sum + resolveSuiteWeight(f, weightOverrides), 0);
      unshardedUnits.push({ files: batch, patterns: null, weight });
    }
  }

  const units = [...shardedUnits, ...unshardedUnits].sort((a, b) => b.weight - a.weight);
  return { units, hasShardedTutorial, hasShardedUnits: shardedUnits.length > 0 };
}

async function runWorkerBatch(files, verbose, bail = false) {
  const { run } = await import('node:test');
  const t0 = performance.now();
  let pass = 0;
  let fail = 0;
  let skipped = 0;
  const failures = [];
  const fileDurationMs = {};
  const heavyTestDurationMs = {};

  let abortedByBail = false;
  const stream = run({
    files: files.map((f) => path.resolve(process.cwd(), f)),
    isolation: 'none',
  });

  stream.on('test:pass', (ev) => {
    const relFile = ev.file ? path.relative(process.cwd(), ev.file).replace(/\\/g, '/') : '';
    const dur = typeof ev.details?.duration_ms === 'number' ? ev.details.duration_ms : 0;

    if (ev.nesting === 0 && relFile) {
      fileDurationMs[relFile] = (fileDurationMs[relFile] ?? 0) + dur;
      if (HEAVY_TUTORIAL_SET.has(relFile) && ev.name && dur > 0) {
        if (!heavyTestDurationMs[relFile]) heavyTestDurationMs[relFile] = {};
        heavyTestDurationMs[relFile][normalizeHeavyTestTimingKey(ev.name)] = dur;
      }
    }

    if (ev.details?.type === 'suite') return;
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
    const relFile = ev.file ? path.relative(process.cwd(), ev.file).replace(/\\/g, '/') : '';
    const dur = typeof ev.details?.duration_ms === 'number' ? ev.details.duration_ms : 0;
    if (ev.nesting === 0 && relFile) {
      fileDurationMs[relFile] = (fileDurationMs[relFile] ?? 0) + dur;
    }

    const err = ev.details?.error;
    const isParentWrapper =
      err?.failureType === 'subtestsFailed' ||
      (ev.details?.type === 'suite' && err?.failureType === 'subtestsFailed');
    if (isParentWrapper) return;

    fail++;
    const cause = err?.cause ?? err;
    const msg = cause?.stack || cause?.message || String(cause ?? 'Unknown failure');
    const failure = {
      file: relFile,
      name: ev.name,
      message: msg,
    };
    failures.push(failure);

    if (bail && !abortedByBail) {
      abortedByBail = true;
      if (typeof process.send === 'function') {
        process.send({ type: 'bail', failure });
      }
    }
  });

  for await (const _ of stream) {
    if (abortedByBail) break;
  }

  const ms = performance.now() - t0;
  if (typeof process.send === 'function') {
    process.send({
      type: 'summary',
      pass,
      fail,
      skipped,
      ms,
      failures,
      files,
      fileDurationMs,
      heavyTestDurationMs,
    });
  }
  if (fail > 0) {
    process.exitCode = 1;
  }
  if (abortedByBail) {
    process.exit(1);
  }
}

export async function runUnitTestFiles(files, options = {}) {
  const uniqueFiles = Array.from(new Set(files));
  if (uniqueFiles.length === 0) {
    console.log('[unit-tests] No suites selected (0 tests).');
    return { ok: true, pass: 0, fail: 0, skipped: 0, ms: 0 };
  }

  const timingCache = loadTimingCache();
  const cores = Math.max(1, os.availableParallelism());
  const cpuCap = cores <= 2 ? cores : Math.min(cores - 1, 10);
  const totalEstimatedSec = uniqueFiles.reduce(
    (sum, f) => sum + resolveSuiteWeight(f, timingCache.suites),
    0
  );
  const workloadCap = Math.max(1, Math.ceil(totalEstimatedSec / MIN_LOAD_SEC_PER_AUTO_WORKER));
  const autoWorkers = Math.max(1, Math.min(cpuCap, workloadCap));

  const requestedWorkers =
    typeof options.workers === 'number' && Number.isFinite(options.workers) && options.workers >= 1
      ? Math.floor(options.workers)
      : autoWorkers;
  const verbose = Boolean(options.verbose);
  const bail = Boolean(options.bail);

  const { units, hasShardedTutorial, hasShardedUnits } = buildWorkUnits(
    uniqueFiles,
    requestedWorkers,
    timingCache
  );
  const concurrency = Math.max(1, Math.min(requestedWorkers, units.length));
  const scriptPath = path.resolve(process.cwd(), 'scripts/run-unit-tests.mjs');
  const compileCacheDir =
    process.env.NODE_COMPILE_CACHE || path.join(os.tmpdir(), 'capygame-node-compile-cache');
  const childEnv = {
    ...process.env,
    NODE_COMPILE_CACHE: compileCacheDir,
  };

  // Share one deterministic seed across all virtual shards of a heavy tutorial run
  if (
    hasShardedTutorial &&
    !childEnv.CAPY_TUTORIAL_SEED &&
    childEnv.CAPY_TUTORIAL_FULL_SEEDS !== '1'
  ) {
    childEnv.CAPY_TUTORIAL_SEED = String(Math.floor(Math.random() * 2_147_483_647) + 1);
  }

  const t0 = performance.now();
  const activeChildren = new Set();
  const results = [];
  let nextUnitIdx = 0;
  let bailed = false;
  let bailFailure = null;
  const slotElapsedMs = new Array(concurrency).fill(0);

  const runSingleUnit = (unit) =>
    new Promise((resolve) => {
      const workerArgs = [
        '--worker',
        ...(verbose ? ['--verbose'] : []),
        ...(bail ? ['--bail'] : []),
        ...unit.files,
      ];
      // Node 22 `run({ isolation: 'none' })` honors `--test-name-pattern` via process.execArgv
      const execArgv = [
        '--import',
        'tsx',
        ...(Array.isArray(unit.patterns)
          ? unit.patterns.map((p) => `--test-name-pattern=${p}`)
          : []),
      ];
      const child = fork(scriptPath, workerArgs, {
        execArgv,
        stdio: verbose ? ['ignore', 'inherit', 'inherit', 'ipc'] : ['ignore', 'pipe', 'pipe', 'ipc'],
        env: childEnv,
      });
      activeChildren.add(child);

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
        if (msg && msg.type === 'bail') {
          if (!bailed) {
            bailed = true;
            bailFailure = msg.failure ?? null;
            for (const other of activeChildren) {
              if (other !== child && !other.killed) {
                try {
                  other.kill('SIGTERM');
                } catch {
                  // Ignore already-exited worker
                }
              }
            }
          }
          return;
        }
        if (msg && (msg.type === 'summary' || typeof msg.pass === 'number')) {
          summary = msg;
        }
      });

      child.on('close', (code, signal) => {
        activeChildren.delete(child);
        resolve({
          code: code ?? (signal ? 1 : 0),
          signal,
          summary,
          batchFiles: unit.files,
          stdoutBuf,
          stderrBuf,
        });
      });
    });

  const poolSlots = Array.from({ length: concurrency }, async (_, slotIdx) => {
    const slotStart = performance.now();
    while (!bailed) {
      const idx = nextUnitIdx++;
      if (idx >= units.length) break;
      const res = await runSingleUnit(units[idx]);
      results.push(res);
    }
    slotElapsedMs[slotIdx] = performance.now() - slotStart;
  });

  await Promise.all(poolSlots);
  const totalMs = performance.now() - t0;

  let totalPass = 0;
  let totalFail = 0;
  let totalSkipped = 0;
  let anyNonZero = false;
  const slowestWorkerMs = slotElapsedMs.reduce((max, ms) => (ms > max ? ms : max), 0);
  const mergedFileSec = {};
  const mergedHeavyTestsSec = {};
  const printedFailures = new Set();

  for (const r of results) {
    if (r.code !== 0) anyNonZero = true;
    if (r.summary) {
      totalPass += r.summary.pass;
      totalFail += r.summary.fail;
      totalSkipped += r.summary.skipped;
      if (r.summary.fileDurationMs) {
        for (const [f, ms] of Object.entries(r.summary.fileDurationMs)) {
          if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
            mergedFileSec[f] = (mergedFileSec[f] ?? 0) + ms / 1000;
          }
        }
      }
      if (r.summary.heavyTestDurationMs) {
        for (const [f, testMap] of Object.entries(r.summary.heavyTestDurationMs)) {
          if (!mergedHeavyTestsSec[f]) mergedHeavyTestsSec[f] = {};
          for (const [name, ms] of Object.entries(testMap)) {
            if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
              mergedHeavyTestsSec[f][name] = ms / 1000;
            }
          }
        }
      }
      for (const f of r.summary.failures) {
        const key = `${f.file}::${f.name}`;
        printedFailures.add(key);
        console.error(`\nFAIL [${f.file || 'test'}] ${f.name}\n${f.message}`);
      }
    } else if (r.code !== 0 && !bailed) {
      console.error(
        `\nWorker crashed (code=${r.code}, signal=${r.signal}) for batch: ${r.batchFiles.join(', ')}`
      );
      if (r.stdoutBuf) console.error(r.stdoutBuf);
      if (r.stderrBuf) console.error(r.stderrBuf);
    }
  }

  if (bailed && bailFailure) {
    const key = `${bailFailure.file}::${bailFailure.name}`;
    if (!printedFailures.has(key)) {
      console.error(`\nFAIL [${bailFailure.file || 'test'}] ${bailFailure.name}\n${bailFailure.message}`);
    }
    if (totalFail === 0) totalFail = 1;
  }

  const ok = !anyNonZero && totalFail === 0 && !bailed;
  if (ok && Object.keys(mergedFileSec).length > 0) {
    saveTimingCache(timingCache, mergedFileSec, mergedHeavyTestsSec);
  }

  const statusLabel = ok ? 'PASS' : bailed ? 'FAIL (bailed)' : 'FAIL';
  const skipNote = totalSkipped > 0 ? `, ${totalSkipped} skipped` : '';
  const shardNote = hasShardedUnits ? `, ${units.length} units sharded` : '';
  console.log(
    `[unit-tests] ${statusLabel} ${totalPass}/${totalPass + totalFail} tests across ${uniqueFiles.length} suite(s) (${concurrency} worker${concurrency === 1 ? '' : 's'}${shardNote}, ${(totalMs / 1000).toFixed(2)}s${skipNote})`
  );

  if ((verbose || totalMs > 5000) && Object.keys(mergedFileSec).length > 0) {
    const topSlow = Object.entries(mergedFileSec)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([f, s]) => `${path.basename(f)} (${s.toFixed(2)}s)`)
      .join(', ');
    const workerNote =
      slowestWorkerMs > 0 ? ` | slowest worker: ${(slowestWorkerMs / 1000).toFixed(2)}s` : '';
    console.log(`[unit-tests] Slowest suites: ${topSlow}${workerNote}`);
  }

  return { ok, pass: totalPass, fail: totalFail, skipped: totalSkipped, ms: totalMs };
}

export function parseCliArgs(args) {
  let isWorker = false;
  let verbose = false;
  let bail = false;
  let workers = undefined;
  const groups = [];
  const explicitFiles = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--worker') {
      isWorker = true;
    } else if (arg === '--verbose' || arg === '-v') {
      verbose = true;
    } else if (arg === '--bail' || arg === '-b') {
      bail = true;
    } else if (arg.startsWith('--group=')) {
      const value = arg.slice('--group='.length);
      if (!value) throw new Error('Missing value for --group=<name>.');
      groups.push(value);
    } else if (arg === '--group') {
      if (!args[i + 1] || args[i + 1].startsWith('-')) {
        throw new Error('Missing value for --group <name>.');
      }
      groups.push(args[++i]);
    } else if (arg.startsWith('--workers=')) {
      const parsed = Number.parseInt(arg.slice('--workers='.length), 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --workers value: "${arg}". Expected a positive integer.`);
      }
      workers = parsed;
    } else if (arg === '--workers') {
      const raw = args[++i];
      const parsed = Number.parseInt(raw ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --workers value: "${raw ?? ''}". Expected a positive integer.`);
      }
      workers = parsed;
    } else if (arg.startsWith('-')) {
      throw new Error(
        `Unknown CLI option "${arg}". Supported flags: --group=<name>, --workers=<n>, --verbose (-v), --bail (-b).`
      );
    } else {
      explicitFiles.push(arg);
    }
  }

  return { isWorker, verbose, bail, workers, groups, explicitFiles };
}

async function main() {
  const { isWorker, verbose, bail, workers, groups, explicitFiles } = parseCliArgs(
    process.argv.slice(2)
  );

  if (isWorker) {
    await runWorkerBatch(explicitFiles, verbose, bail);
    return;
  }

  let files = [...explicitFiles];
  for (const g of groups) {
    files.push(...resolveSuiteGroup(g));
  }
  if (files.length === 0) {
    files = [...ALL_UNIT_SUITES];
  }

  const res = await runUnitTestFiles(files, { workers, verbose, bail });
  if (!res.ok) {
    process.exitCode = 1;
  }
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exitCode = 1;
  });
}
