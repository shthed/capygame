#!/usr/bin/env node
/**
 * Smart modular unit-test runner for CapyGame.
 *
 * Inspects git-changed files (working tree + diff vs origin/main, or explicit --files args)
 * and runs only the matching unit test suites via local `tsx --test` so iterative dev stays fast.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ALL_UNIT_SUITES,
  CI_SMOKE_SUITES,
  HEAVY_TUTORIAL_SUITES,
  SUITE_GROUPS,
  runUnitTestFiles,
} from './run-unit-tests.mjs';

export { ALL_UNIT_SUITES, CI_SMOKE_SUITES, HEAVY_TUTORIAL_SUITES, SUITE_GROUPS };

const HEAVY_TUTORIAL_SET = new Set(HEAVY_TUTORIAL_SUITES);

/**
 * Pure deterministic mapper from changed repo-relative file paths to minimal unit test suites.
 *
 * When `options.ci` is true (GitHub Actions PR / push mode):
 * - Heavy multi-thousand-tick autopilot tutorial simulation suites (`CapytorioStarterTutorial.test.ts`
 *   and `CapytorioCoalPowerTutorial.test.ts`) are deferred to local dev verification (`npm run test:unit` /
 *   `npm run test:unit:capytorio` / `npm run test:unit:tutorial:soak`) and replaced with the fast
 *   `CapytorioTutorialPlannerCore.test.ts` contract suite so CI finishes in seconds.
 * - An empty changed-file list falls back to `CI_SMOKE_SUITES` rather than running the full suite.
 */
export function selectTestSuitesForFiles(changedFiles, options = {}) {
  const ciMode = Boolean(options?.ci);
  const normalized = changedFiles
    .map((f) => String(f || '').trim().replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter(Boolean);

  if (normalized.length === 0) {
    if (ciMode) {
      return {
        suites: [...CI_SMOKE_SUITES],
        reason: `no changed files detected in CI mode (running ${CI_SMOKE_SUITES.length} smoke suites)`,
      };
    }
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

    // Fast static repository, CI workflow, manifest, headers & build contract files
    if (
      file.startsWith('.github/workflows/') ||
      file.startsWith('.github/scripts/') ||
      file.startsWith('scripts/') ||
      file === 'public/_headers' ||
      file === 'public/manifest.webmanifest' ||
      file === 'public/.well-known/assetlinks.json' ||
      file === 'index.html' ||
      file === 'src/index.css'
    ) {
      add('src/capygame/services/RepoContracts.test.ts');
      continue;
    }

    // Core shared types/config/build files can affect multiple subsystems
    if (
      file === 'src/capygame/types.ts' ||
      file === 'vite.config.ts' ||
      file === 'package.json' ||
      file === 'twa-manifest.json' ||
      file.startsWith('src/capygame/config/')
    ) {
      add('src/capygame/services/RepoContracts.test.ts');
      add('src/capygame/services/ProgressionAndPhysics.test.ts');
      if (file === 'src/capygame/types.ts' || file === 'vite.config.ts') {
        add('src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts');
        add('src/capygame/capytorio/core/CapytorioCatalogSchema.test.ts');
        add('src/capygame/engine/UniverseAndGpuMath.test.ts');
        add('src/capygame/services/SaveAndCloudSync.test.ts');
        add('src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts');
      }
      if (file === 'package.json' || file === 'twa-manifest.json') {
        add('src/capygame/engine/TutorialCatalog.test.ts');
      }
      continue;
    }

    // Capytorio subsystem (granular domain-folder & file matching)
    if (file.includes('CapytorioHeatNetwork') || file.includes('CapytorioQualitySystem')) {
      add(
        'src/capygame/capytorio/networks/CapytorioHeatAndQuality.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioCircuitNetwork') ||
      file.includes('CapytorioBotNetwork') ||
      file.includes('CapytorioEquipmentGrid')
    ) {
      add(
        'src/capygame/capytorio/networks/CapytorioCircuitsAndBots.test.ts',
        'src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/dogs/') ||
      file.includes('CapytorioDogContracts') ||
      file.includes('CapytorioDogPathfinder') ||
      file.includes('CapytorioPollutionGrid') ||
      file.includes('CapytorioFallenTreeSystem') ||
      file.includes('CapytorioSausageDog') ||
      file.includes('CapytorioTurretCombatMath') ||
      file.includes('capytorioDogPhysics.worker') ||
      file === 'public/data/capytorio/sausage-dogs.lua'
    ) {
      add(
        'src/capygame/capytorio/dogs/CapytorioDogPathfinder.test.ts',
        'src/capygame/capytorio/dogs/CapytorioSausageDogs.test.ts',
        'src/capygame/capytorio/dogs/CapytorioFallenTreesAndDogs.test.ts',
        'src/capygame/capytorio/sim/CapytorioPollutionGrid.test.ts',
        'src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/rail/') ||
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
        'src/capygame/capytorio/rail/CapytorioRailwaysAndVehicles.test.ts',
        'src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      if (file.includes('CapytorioRailNetwork') || file.includes('CapytorioRailContracts')) {
        add('src/capygame/capytorio/networks/CapytorioFluidNetwork.test.ts');
      }
      if (file.includes('CapytorioVehicleHudBar')) {
        add('src/capygame/components/UiMarkupContracts.test.ts');
      }
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/belt/') ||
      file.includes('CapytorioBeltPlannerBar')
    ) {
      add(
        'src/capygame/capytorio/belt/CapytorioBeltPlanner.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioTutorialDirectorBar')) {
      add('src/capygame/components/UiMarkupContracts.test.ts');
      continue;
    }
    if (
      file.includes('CapytorioTutorialSpaceScience') ||
      file.includes('CapytorioTutorialScienceStage45')
    ) {
      add('src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts');
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/tutorial/systems/')) {
      add('src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts');
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/tutorial/advanced/')) {
      add('src/capygame/capytorio/tutorial/advanced/CapytorioAdvancedTutorials.test.ts');
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/tutorial/bio/')) {
      add('src/capygame/capytorio/tutorial/bio/CapytorioBioWorldTutorial.test.ts');
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/bio/')) {
      add(
        'src/capygame/capytorio/bio/CapytorioBioWorld.test.ts',
        'src/capygame/capytorio/tutorial/bio/CapytorioBioWorldTutorial.test.ts'
      );
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/tutorial/planets/lava/') ||
      file.startsWith('src/capygame/capytorio/tutorial/planets/zappy/') ||
      file.startsWith('src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials')
    ) {
      add('src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts');
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/tutorial/planets/swamp/') ||
      file.startsWith('src/capygame/capytorio/tutorial/planets/penguin/') ||
      file.startsWith('src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2Tutorials')
    ) {
      add('src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2Tutorials.test.ts');
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialBase') ||
      file.startsWith('src/capygame/capytorio/tutorial/planets/CapytorioPlanetBuildHelpers')
    ) {
      add(
        'src/capygame/capytorio/tutorial/CapytorioFactoryLibrary.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2Tutorials.test.ts'
      );
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts')) {
      add('src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts');
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/tutorial/space/')) {
      add(
        'src/capygame/capytorio/tutorial/space/CapytorioSpaceShipTutorial.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts'
      );
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/tutorial/endgame/')) {
      add(
        'src/capygame/capytorio/tutorial/endgame/CapytorioEndgameTutorial.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioFactorySupplyRegistry') ||
      file.includes('CapytorioFactoryLibrary') ||
      file.includes('CapytorioTutorialBayGenerator') ||
      file.includes('CapytorioTutorialSpinePlanner') ||
      file.includes('CapytorioTutorialCorridorRouter')
    ) {
      add(
        'src/capygame/capytorio/tutorial/CapytorioFactoryLibrary.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts',
        'src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioTutorialScience')) {
      add(
        'src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioTechModifiers') ||
      file.includes('CapytorioTechListModel') ||
      file.includes('CapytorioTechDagLayout') ||
      file.includes('CapytorioTechTreeDag') ||
      file.includes('CapytorioTechDrawer') ||
      file.includes('technologies-base.lua') ||
      file.includes('technologies-space-age.lua')
    ) {
      add(
        'src/capygame/capytorio/core/CapytorioTechTree275.test.ts',
        'src/capygame/capytorio/core/CapytorioTechListModel.test.ts',
        'src/capygame/capytorio/core/CapytorioCatalogSchema.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/space/') ||
      file.includes('CapytorioSpace') ||
      file.includes('CapytorioOrbitalLogistics') ||
      file.includes('CapytorioTriggerTechs') ||
      file.includes('CapytorioRemoteView') ||
      file.includes('CapytorioVictoryBanner') ||
      file.includes('CapytorioUniverseManager') ||
      file.includes('CapytorioSurfaceState')
    ) {
      add(
        'src/capygame/capytorio/sim/CapytorioSpaceAndRemoteView.test.ts',
        'src/capygame/capytorio/core/CapytorioTechTree275.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      if (file.includes('CapytorioRemoteView') || file.includes('CapytorioVictoryBanner')) {
        add('src/capygame/components/UiMarkupContracts.test.ts');
      }
      continue;
    }
    if (
      file.includes('planets/lava/') ||
      file.includes('planets/zappy/') ||
      file.includes('CapytorioPlanetContracts')
    ) {
      add(
        'src/capygame/capytorio/planets/CapytorioPlanetsWave1.test.ts',
        'src/capygame/capytorio/planets/CapytorioPlanetsWave2.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (file.includes('planets/swamp/') || file.includes('planets/penguin/')) {
      add(
        'src/capygame/capytorio/planets/CapytorioPlanetsWave2.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioTutorial') ||
      file.includes('CapytorioRecipeDagSolver')
    ) {
      add(
        'src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts',
        'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts',
        'src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts',
        'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2Tutorials.test.ts',
        'src/capygame/capytorio/tutorial/bio/CapytorioBioWorldTutorial.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioCoalPowerTutorial')) {
      add('src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts');
      continue;
    }
    if (file.includes('CapytorioStarterTutorial')) {
      add('src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts');
      continue;
    }
    if (file.includes('CapytorioStatsHistory') || file.includes('CapytorioGraphsModal')) {
      add('src/capygame/capytorio/networks/CapytorioStatsHistory.test.ts');
      continue;
    }
    if (file.includes('CapytorioElectricNetwork') || file.includes('CapytorioPowerWireRenderer')) {
      add(
        'src/capygame/capytorio/networks/CapytorioElectricNetwork.test.ts',
        'src/capygame/capytorio/networks/CapytorioStatsHistory.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioFluidNetwork') ||
      file.includes('CapytorioFluidPipeRenderer') ||
      file.includes('CapytorioSmartDragPlanner') ||
      file.includes('CapytorioSmartDragController')
    ) {
      add(
        'src/capygame/capytorio/networks/CapytorioFluidNetwork.test.ts',
        'src/capygame/capytorio/networks/CapytorioStatsHistory.test.ts',
        'src/capygame/capytorio/sim/CapytorioSpaceAndRemoteView.test.ts',
        'src/capygame/capytorio/sim/CapytorioQolImprovements.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/mapgen/') ||
      file.includes('noiseWasm') ||
      file.includes('CapytorioMapExchange') ||
      file.includes('CapytorioTerrainGen') ||
      file.includes('capytorioTerrain.worker') ||
      file.includes('CapytorioSurfaceTileLayer')
    ) {
      add(
        'src/capygame/capytorio/mapgen/CapytorioMapGen.test.ts',
        'src/capygame/capytorio/mapgen/CapytorioTerrainRelief.test.ts',
        'src/capygame/capytorio/networks/CapytorioTilesAndCliffs.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      if (file.includes('capytorioTerrain.worker')) {
        add('src/capygame/engine/physics/WorkerProtocols.test.ts');
      }
      continue;
    }
    if (
      file.includes('CapytorioSerializer') ||
      file.includes('CapytorioBlueprintService') ||
      file.includes('CapytorioCraftingQueue')
    ) {
      add(
        'src/capygame/capytorio/core/CapytorioPersistenceAndCrafting.test.ts',
        'src/capygame/capytorio/core/CapytorioBlueprint20Parity.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioLogisticsMath')) {
      add(
        'src/capygame/capytorio/core/CapytorioLogisticsMath.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioInventory') ||
      file.includes('CapytorioLongPress') ||
      file.includes('CapytorioQuickbar') ||
      file.includes('CapytorioSlotIcon')
    ) {
      add('src/capygame/capytorio/ui/CapytorioInventoryLogic.test.ts');
      if (file.includes('CapytorioQuickbar')) {
        add('src/capygame/services/RepoContracts.test.ts');
      }
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/icons/') ||
      file.startsWith('src/capygame/capytorio/render/') ||
      file.includes('CapytorioItemModelBuilder') ||
      file.includes('CapytorioAltIconRenderer') ||
      file.includes('CapytorioMeshBuilder') ||
      file.includes('CapytorioVariantModels')
    ) {
      add(
        'src/capygame/capytorio/render/Capytorio3DRenderer.test.ts',
        'src/capygame/capytorio/render/CapytorioInstancedMachineBatcher.test.ts',
        'src/capygame/capytorio/render/CapytorioItemVisualAudit.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioBeltTransportLine')) {
      add(
        'src/capygame/capytorio/sim/CapytorioBeltTransportLine.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts',
        'src/capygame/capytorio/render/CapytorioInstancedMachineBatcher.test.ts'
      );
      continue;
    }
    if (file.includes('CapytorioSpoilageSystem')) {
      add(
        'src/capygame/capytorio/sim/CapytorioSpoilageSystem.test.ts',
        'src/capygame/capytorio/planets/CapytorioPlanetsWave2.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioSmartDragPlanner') ||
      file.includes('CapytorioSmartDragController') ||
      file.includes('CapytorioHeroPathfinder') ||
      file.includes('CapytorioPlayController')
    ) {
      add(
        'src/capygame/capytorio/sim/CapytorioQolImprovements.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts'
      );
      continue;
    }
    if (
      file.includes('CapytorioUps') ||
      file.includes('capytorioBackgroundSim.worker') ||
      file.includes('SpatialHashGrid2D')
    ) {
      add('src/capygame/capytorio/sim/CapytorioUpsAndOptimization.test.ts');
      continue;
    }
    if (file.startsWith('src/capygame/capytorio/simlab/')) {
      add(
        'src/capygame/capytorio/simlab/SimLabRunner.test.ts',
        'src/capygame/components/UiMarkupContracts.test.ts',
        'src/capygame/engine/UrlHashRoute.test.ts'
      );
      continue;
    }
    if (
      file.startsWith('src/capygame/capytorio/') ||
      file.includes('Capytorio') ||
      file.includes('capytorio') ||
      file.includes('CapytorioBlueprint') ||
      file.startsWith('public/data/capytorio/')
    ) {
      for (const s of SUITE_GROUPS.capytorio) {
        if (!HEAVY_TUTORIAL_SET.has(s)) {
          add(s);
        }
      }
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
      add(
        'src/capygame/services/AudioSynthesisMath.test.ts',
        'src/capygame/services/AudioAndNativeBridge.test.ts'
      );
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
      file.includes('factorySave.worker') ||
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
        'src/capygame/capytorio/sim/CapytorioPhase0B.test.ts',
        'src/capygame/engine/physics/CapyBiomechanicsAndHeatAvoidance.test.ts',
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts'
      );
      if (file.includes('NativeBridge')) {
        add(
          'src/capygame/services/AudioAndNativeBridge.test.ts',
          'src/capygame/engine/UrlHashRoute.test.ts',
          'src/capygame/services/RepoContracts.test.ts'
        );
      }
      if (file === 'public/sw.js' || file.includes('PwaService')) {
        add(
          'src/services/ServiceWorkerAndPwa.test.ts',
          'src/capygame/services/RepoContracts.test.ts'
        );
      }
      if (file.includes('physics.worker') || file.includes('factorySave.worker')) {
        add('src/capygame/engine/physics/WorkerProtocols.test.ts');
      }
      if (file.includes('QuadrupedGait')) {
        add(
          'src/capygame/capytorio/dogs/CapytorioFallenTreesAndDogs.test.ts',
          'src/capygame/capytorio/dogs/CapytorioSausageDogs.test.ts'
        );
      }
      continue;
    }

    // Universe / GPU / Forest / Routing / Tutorials / Focus
    if (file.includes('ForestMicro') || file.includes('forestMicro')) {
      add(
        'src/capygame/universe/forestMicroSpecimens.test.ts',
        'src/capygame/services/SaveAndCloudSync.test.ts'
      );
      continue;
    }
    if (
      file.startsWith('src/capygame/universe/') ||
      file.includes('Universe') ||
      file.includes('GameplayFunMath') ||
      file.includes('ChronoVessel') ||
      file.startsWith('src/capygame/engine/gpu/')
    ) {
      add(
        'src/capygame/engine/UniverseAndGpuMath.test.ts',
        'src/capygame/engine/gpu/HardwareGpuAndVfx.test.ts',
        'src/capygame/universe/UniverseTierTransitionMath.test.ts'
      );
      if (file.includes('pbrTextureBaker.worker') || file.includes('PbrTextureBakeKernel')) {
        add('src/capygame/engine/physics/WorkerProtocols.test.ts');
      }
      if (file.startsWith('src/capygame/universe/ui/')) {
        add('src/capygame/services/ProgressionAndPhysics.test.ts');
      }
      continue;
    }
    if (
      file.startsWith('src/capygame/forest/') ||
      file.includes('Forest') ||
      file.includes('CapyModel') ||
      file.includes('CapyAnatomy') ||
      file.includes('RealisticWorld')
    ) {
      add(
        'src/capygame/forest/ForestPlacementMath.test.ts',
        'src/capygame/forest/ForestGamesLogic.test.ts',
        'src/capygame/services/ProgressionAndPhysics.test.ts',
        'src/capygame/engine/physics/CapyBiomechanicsAndHeatAvoidance.test.ts',
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts'
      );
      if (file.includes('RealisticWorld') || file.includes('CapyModel')) {
        add('src/capygame/engine/gpu/HardwareGpuAndVfx.test.ts');
      }
      continue;
    }
    if (file.includes('UfoFlight')) {
      add('src/capygame/engine/UfoFlightSequence.test.ts');
      continue;
    }
    if (file.includes('TutorialCatalog') || file.includes('AboutModal') || file === 'public/terms.html') {
      add('src/capygame/engine/TutorialCatalog.test.ts');
      if (file === 'public/terms.html') {
        add('src/capygame/services/RepoContracts.test.ts');
      }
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
        'src/capygame/services/RepoContracts.test.ts',
        'src/capygame/services/ProgressionAndPhysics.test.ts',
        'src/capygame/forest/ForestGamesLogic.test.ts',
        'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts',
        'src/capygame/capytorio/sim/CapytorioSpaceAndRemoteView.test.ts',
        'src/capygame/engine/UniverseAndGpuMath.test.ts',
        'src/capygame/engine/gpu/HardwareGpuAndVfx.test.ts',
        'src/capygame/universe/UniverseTierTransitionMath.test.ts',
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts'
      );
      continue;
    }
    if (file.includes('CapyOrgansMenu') || file.includes('TelemetryReadout')) {
      add(
        'src/capygame/components/UiMarkupContracts.test.ts',
        'src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts',
        'src/capygame/services/ProgressionAndPhysics.test.ts',
        'src/capygame/services/RepoContracts.test.ts'
      );
      continue;
    }
    if (file.startsWith('src/capygame/components/')) {
      add(
        'src/capygame/components/UiMarkupContracts.test.ts',
        'src/capygame/services/RepoContracts.test.ts',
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
        'src/capygame/services/RepoContracts.test.ts'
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

  let deferredHeavyCount = 0;
  if (ciMode) {
    for (const heavy of HEAVY_TUTORIAL_SET) {
      if (selected.delete(heavy)) {
        deferredHeavyCount++;
      }
    }
    if (deferredHeavyCount > 0) {
      selected.add('src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts');
    }
  }

  // Preserve canonical suite ordering
  const ordered = ALL_UNIT_SUITES.filter((s) => selected.has(s));
  const deferredNote =
    deferredHeavyCount > 0
      ? ` (deferred ${deferredHeavyCount} heavy tutorial sim suite(s) to local dev)`
      : '';
  return {
    suites: ordered,
    reason:
      ordered.length === 0
        ? `docs-only diff (${normalized.length} file(s), no unit suites affected)`
        : `matched ${ordered.length}/${ALL_UNIT_SUITES.length} suite(s) from ${normalized.length} changed file(s)${deferredNote}`,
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

async function main() {
  const args = process.argv.slice(2);
  let explicitFiles = null;
  let filesFile = null;
  let dryRun = false;
  let ciMode = false;
  let smokeMode = false;
  let verbose = false;
  let workers = undefined;
  let baseRef = 'origin/main';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--ci') {
      ciMode = true;
    } else if (arg === '--smoke') {
      smokeMode = true;
    } else if (arg === '--verbose' || arg === '-v') {
      verbose = true;
    } else if (arg.startsWith('--workers=')) {
      workers = Number.parseInt(arg.slice('--workers='.length), 10);
    } else if (arg === '--workers' && args[i + 1]) {
      workers = Number.parseInt(args[++i], 10);
    } else if (arg === '--base' && args[i + 1]) {
      baseRef = args[++i];
    } else if (arg === '--files-file' && args[i + 1]) {
      filesFile = args[++i];
    } else if (arg === '--files') {
      explicitFiles = args.slice(i + 1).filter((a) => !a.startsWith('--'));
      break;
    }
  }

  let suites;
  let reason;
  if (smokeMode) {
    suites = [...CI_SMOKE_SUITES];
    reason = `CI smoke mode (${suites.length} core contract suites)`;
  } else {
    let changedFiles = explicitFiles;
    if (changedFiles === null && filesFile && fs.existsSync(filesFile)) {
      changedFiles = fs
        .readFileSync(filesFile, 'utf8')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    }
    if (changedFiles === null) {
      changedFiles = collectChangedFilesFromGit(baseRef);
    }
    ({ suites, reason } = selectTestSuitesForFiles(changedFiles, { ci: ciMode }));
  }

  const tag = ciMode || smokeMode ? '[test:ci]' : '[test:changed]';
  console.log(`${tag} ${reason}`);
  if (suites.length === 0) {
    return;
  }
  for (const s of suites) {
    console.log(`  - ${s}`);
  }
  if (dryRun) {
    return;
  }

  const res = await runUnitTestFiles(suites, { workers, verbose });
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
