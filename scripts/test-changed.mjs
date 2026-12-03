#!/usr/bin/env node
/**
 * Smart modular unit-test runner for CapyGame.
 *
 * Inspects git-changed files (working tree + diff vs origin/main, or explicit --files args)
 * and runs only the matching unit test suites via local `tsx --test` so iterative dev stays fast.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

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
    'src/capygame/engine/capytorio/CapytorioLogisticsMath.test.ts',
    'src/capygame/engine/capytorio/CapytorioElectricNetwork.test.ts',
    'src/capygame/engine/capytorio/CapytorioFluidNetwork.test.ts',
    'src/capygame/components/capytorio/CapytorioInventoryLogic.test.ts',
    'src/capygame/engine/capytorio/FactorioMapGen.test.ts',
    'src/capygame/engine/capytorio/CapytorioTutorialPlannerCore.test.ts',
    'src/capygame/engine/capytorio/CapytorioStarterTutorial.test.ts',
    'src/capygame/engine/capytorio/CapytorioCoalPowerTutorial.test.ts',
  ],
};

export const ALL_UNIT_SUITES = [
  ...SUITE_GROUPS.core,
  ...SUITE_GROUPS.universe,
  ...SUITE_GROUPS.capytorio,
];

/**
 * Pure deterministic mapper from changed repo-relative file paths to minimal unit test suites.
 */
export function selectTestSuitesForFiles(changedFiles) {
  const normalized = changedFiles
    .map((f) => String(f || '').trim().replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter(Boolean);

  if (normalized.length === 0) {
    return { suites: [...ALL_UNIT_SUITES], reason: 'no changed files detected (running all suites)' };
  }

  const selected = new Set();
  const add = (...paths) => {
    for (const p of paths) selected.add(p);
  };

  for (const file of normalized) {
    // Directly edited unit test file always runs itself
    if (file.endsWith('.test.ts') && ALL_UNIT_SUITES.includes(file)) {
      add(file);
      continue;
    }

    // Core shared types/config/build/workflow files can affect multiple subsystems
    if (
      file === 'src/capygame/types.ts' ||
      file === 'vite.config.ts' ||
      file === 'package.json' ||
      file === 'twa-manifest.json' ||
      file.startsWith('src/capygame/config/') ||
      file.startsWith('.github/workflows/') ||
      file.startsWith('scripts/')
    ) {
      add('src/capygame/services/ProgressionAndPhysics.test.ts');
      if (file === 'src/capygame/types.ts' || file === 'vite.config.ts') {
        add('src/capygame/engine/CapytorioFactoryEngine.test.ts');
        add('src/capygame/engine/capytorio/CapytorioCatalogSchema.test.ts');
        add('src/capygame/engine/UniverseAndGpuMath.test.ts');
        add('src/capygame/services/SaveAndCloudSync.test.ts');
        add('src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts');
      }
      if (file === 'package.json' || file === 'twa-manifest.json') {
        add('src/capygame/engine/TutorialCatalog.test.ts');
      }
      continue;
    }

    // Capytorio subsystem (granular matching)
    if (file.includes('CapytorioHeatNetwork') || file.includes('CapytorioQualitySystem')) {
      add(
        'src/capygame/engine/capytorio/CapytorioHeatAndQuality.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioCircuitNetwork') || file.includes('CapytorioBotNetwork')) {
      add(
        'src/capygame/engine/capytorio/CapytorioCircuitsAndBots.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioDogContracts') ||
      file.includes('CapytorioFallenTreeSystem') ||
      file.includes('CapytorioSausageDog') ||
      file.includes('CapytorioTurretCombatMath') ||
      file === 'public/data/capytorio/sausage-dogs.lua'
    ) {
      add(
        'src/capygame/engine/capytorio/CapytorioSausageDogs.test.ts',
        'src/capygame/engine/capytorio/CapytorioFallenTreesAndDogs.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioRailContracts') ||
      file.includes('CapytorioRailNetwork') ||
      file.includes('CapytorioRailPlanner') ||
      file.includes('CapytorioRailRenderer') ||
      file.includes('CapytorioRailVehicleModels') ||
      file.includes('CapytorioVehicleSystem') ||
      file.includes('CapytorioTrainInspectorModal') ||
      file.includes('CapytorioVehicleHudBar')
    ) {
      add(
        'src/capygame/engine/capytorio/CapytorioRailwaysAndVehicles.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      if (file.includes('CapytorioRailNetwork') || file.includes('CapytorioRailContracts')) {
        add('src/capygame/engine/capytorio/CapytorioFluidNetwork.test.ts');
      }
      continue;
    }
    if (
      file.includes('CapytorioTutorial') ||
      file.includes('CapytorioRecipeDagSolver')
    ) {
      add(
        'src/capygame/engine/capytorio/CapytorioTutorialPlannerCore.test.ts',
        'src/capygame/engine/capytorio/CapytorioStarterTutorial.test.ts',
        'src/capygame/engine/capytorio/CapytorioCoalPowerTutorial.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioCoalPowerTutorial')) {
      add('src/capygame/engine/capytorio/CapytorioCoalPowerTutorial.test.ts');
      continue;
    }
    if (file.includes('CapytorioStarterTutorial')) {
      add('src/capygame/engine/capytorio/CapytorioStarterTutorial.test.ts');
      continue;
    }
    if (file.includes('CapytorioElectricNetwork') || file.includes('CapytorioPowerWireRenderer')) {
      add(
        'src/capygame/engine/capytorio/CapytorioElectricNetwork.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioFluidNetwork') ||
      file.includes('CapytorioFluidPipeRenderer') ||
      file.includes('CapytorioSmartDragPlanner')
    ) {
      add(
        'src/capygame/engine/capytorio/CapytorioFluidNetwork.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (file.includes('factorioMapgen') || file.includes('FactorioMapExchange') || file.includes('CapytorioTerrainGen')) {
      add(
        'src/capygame/engine/capytorio/FactorioMapGen.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioLogisticsMath')) {
      add(
        'src/capygame/engine/capytorio/CapytorioLogisticsMath.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioInventory') ||
      file.includes('CapytorioLongPress') ||
      file.includes('CapytorioQuickbar') ||
      file.includes('CapytorioSlotIcon')
    ) {
      add('src/capygame/components/capytorio/CapytorioInventoryLogic.test.ts');
      continue;
    }
    if (
      file.includes('Capytorio') ||
      file.includes('capytorio') ||
      file.includes('FactorioBlueprint') ||
      file.startsWith('public/data/capytorio/')
    ) {
      add(
        'src/capygame/engine/CapytorioFactoryEngine.test.ts',
        'src/capygame/engine/capytorio/CapytorioCatalogSchema.test.ts',
        'src/capygame/engine/capytorio/CapytorioPhase0B.test.ts',
        'src/capygame/engine/capytorio/CapytorioRailwaysAndVehicles.test.ts',
        'src/capygame/engine/capytorio/CapytorioFallenTreesAndDogs.test.ts',
        'src/capygame/engine/capytorio/CapytorioSausageDogs.test.ts',
        'src/capygame/engine/capytorio/CapytorioLogisticsMath.test.ts',
        'src/capygame/engine/capytorio/CapytorioElectricNetwork.test.ts',
        'src/capygame/engine/capytorio/CapytorioFluidNetwork.test.ts',
        'src/capygame/components/capytorio/CapytorioInventoryLogic.test.ts'
      );
      continue;
    }

    // Services & Worker
    if (file.includes('CloudSync') || file.includes('SaveSync') || file === 'public/privacy.html') {
      add('src/capygame/services/SaveAndCloudSync.test.ts');
      if (file === 'public/privacy.html') {
        add('src/capygame/services/AnalyticsAndWorker.test.ts');
      }
      continue;
    }
    if (file.includes('Audio')) {
      add('src/capygame/services/AudioSynthesisMath.test.ts');
      continue;
    }
    if (file.startsWith('worker/') || file.includes('Feedback') || file.includes('Analytics')) {
      add(
        'src/capygame/services/FeedbackAndWorker.test.ts',
        'src/capygame/services/AnalyticsAndWorker.test.ts'
      );
      continue;
    }
    if (
      file.includes('ProgressionService') ||
      file.includes('FactoryIndexedDbStore') ||
      file.includes('NativeBridge') ||
      file.includes('PwaService') ||
      file.startsWith('src/capygame/engine/physics/') ||
      file.includes('QuadrupedGait') ||
      file.includes('YuzuGhost') ||
      file === 'public/sw.js'
    ) {
      add(
        'src/capygame/services/ProgressionAndPhysics.test.ts',
        'src/capygame/services/SaveAndCloudSync.test.ts',
        'src/capygame/engine/capytorio/CapytorioPhase0B.test.ts',
        'src/capygame/engine/physics/CapyBiomechanicsAndHeatAvoidance.test.ts',
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts'
      );
      if (file.includes('NativeBridge')) {
        add('src/capygame/engine/UrlHashRoute.test.ts');
      }
      if (file.includes('QuadrupedGait')) {
        add(
          'src/capygame/engine/capytorio/CapytorioFallenTreesAndDogs.test.ts',
          'src/capygame/engine/capytorio/CapytorioSausageDogs.test.ts'
        );
      }
      continue;
    }

    // Universe / GPU / Forest / Routing / Tutorials / Focus
    if (
      file.includes('Universe') ||
      file.includes('GameplayFunMath') ||
      file.includes('ChronoVessel') ||
      file.startsWith('src/capygame/engine/gpu/')
    ) {
      add('src/capygame/engine/UniverseAndGpuMath.test.ts');
      continue;
    }
    if (file.includes('ForestMicro') || file.includes('forestMicro')) {
      add(
        'src/capygame/engine/forestMicroSpecimens.test.ts',
        'src/capygame/services/SaveAndCloudSync.test.ts'
      );
      continue;
    }
    if (
      file.includes('Forest') ||
      file.includes('CapyModel') ||
      file.includes('CapyAnatomy') ||
      file.includes('RealisticWorld')
    ) {
      add(
        'src/capygame/engine/controllers/ForestPlacementMath.test.ts',
        'src/capygame/services/ProgressionAndPhysics.test.ts',
        'src/capygame/engine/physics/CapyBiomechanicsAndHeatAvoidance.test.ts',
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts'
      );
      continue;
    }
    if (file.includes('UfoFlight')) {
      add('src/capygame/engine/UfoFlightSequence.test.ts');
      continue;
    }
    if (file.includes('TutorialCatalog') || file.includes('AboutModal') || file === 'public/terms.html') {
      add('src/capygame/engine/TutorialCatalog.test.ts');
      continue;
    }
    if (file.includes('FocusGuard')) {
      add('src/capygame/engine/FocusGuard.test.ts');
      continue;
    }
    if (file.includes('UrlHashRoute')) {
      add(
        'src/capygame/engine/UrlHashRoute.test.ts',
        'src/capygame/services/SaveAndCloudSync.test.ts'
      );
      continue;
    }
    if (file === 'src/capygame/engine/PlayStyleManager.ts' || file === 'src/capygame/components/CapyGameView.tsx') {
      add(
        'src/capygame/services/ProgressionAndPhysics.test.ts',
        'src/capygame/engine/CapytorioFactoryEngine.test.ts',
        'src/capygame/engine/UniverseAndGpuMath.test.ts',
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts'
      );
      continue;
    }
    if (file.includes('CapyOrgansMenu') || file.includes('TelemetryReadout')) {
      add(
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts',
        'src/capygame/services/ProgressionAndPhysics.test.ts'
      );
      continue;
    }
    if (file.startsWith('src/capygame/components/')) {
      add(
        'src/capygame/services/ProgressionAndPhysics.test.ts',
        'src/capygame/engine/TutorialCatalog.test.ts'
      );
      continue;
    }

    // Documentation & license contract assertions
    if (
      file === 'LICENSE' ||
      file === 'ASSETS_LICENSE.md' ||
      file === 'THIRD_PARTY_LICENSES.md' ||
      file === 'README.md' ||
      file === 'CONTRIBUTING.md' ||
      file === 'CHANGELOG.md' ||
      file === 'AGENTS.md'
    ) {
      add(
        'src/capygame/engine/TutorialCatalog.test.ts',
        'src/capygame/services/ProgressionAndPhysics.test.ts'
      );
      continue;
    }
    if (file.endsWith('.md')) {
      // Pure prose docs with no code contract tests
      continue;
    }

    // Conservative fallback for any unrecognized source file
    if (file.startsWith('src/')) {
      add('src/capygame/services/ProgressionAndPhysics.test.ts');
    }
  }

  // Preserve canonical suite ordering
  const ordered = ALL_UNIT_SUITES.filter((s) => selected.has(s));
  return {
    suites: ordered,
    reason:
      ordered.length === 0
        ? `docs-only diff (${normalized.length} file(s), no unit suites affected)`
        : `matched ${ordered.length}/${ALL_UNIT_SUITES.length} suite(s) from ${normalized.length} changed file(s)`,
  };
}

function collectChangedFilesFromGit(baseRef = 'origin/main') {
  const files = new Set();
  const runGit = (args) => {
    try {
      const out = execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      for (const line of out.split('\n')) {
        const trimmed = line.trim();
        if (trimmed) files.add(trimmed);
      }
    } catch {
      // Ignore missing baseRef or non-git environments
    }
  };
  runGit(['diff', '--name-only', `${baseRef}...HEAD`]);
  runGit(['diff', '--name-only']);
  runGit(['diff', '--name-only', '--cached']);
  runGit(['ls-files', '--others', '--exclude-standard']);
  return Array.from(files);
}

function main() {
  const args = process.argv.slice(2);
  let explicitFiles = null;
  let dryRun = false;
  let baseRef = 'origin/main';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dry-run') {
      dryRun = true;
    } else if (args[i] === '--base' && args[i + 1]) {
      baseRef = args[++i];
    } else if (args[i] === '--files') {
      explicitFiles = args.slice(i + 1).filter((a) => !a.startsWith('--'));
      break;
    }
  }

  const changedFiles = explicitFiles ?? collectChangedFilesFromGit(baseRef);
  const { suites, reason } = selectTestSuitesForFiles(changedFiles);
  console.log(`[test:changed] ${reason}`);
  if (suites.length === 0) {
    process.exit(0);
  }
  for (const s of suites) {
    console.log(`  - ${s}`);
  }
  if (dryRun) {
    process.exit(0);
  }

  const tsxBin = path.resolve(
    process.cwd(),
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
  );
  const res = spawnSync(tsxBin, ['--test', ...suites], { stdio: 'inherit' });
  process.exit(res.status ?? 1);
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) {
  main();
}
