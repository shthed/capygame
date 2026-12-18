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
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2MultiSeed.test.ts',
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
    'src/capygame/universe/SpacePlatformBackdropMath.test.ts',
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
    'src/capygame/capytorio/sim/CapytorioBeltTransportLine.test.ts',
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
    'src/capygame/capytorio/tutorial/CapytorioFactoryLibrary.test.ts',
    'src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts',
    'src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts',
    'src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts',
    'src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts',
    'src/capygame/capytorio/tutorial/advanced/CapytorioAdvancedTutorials.test.ts',
    'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts',
    'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts',
    'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2Tutorials.test.ts',
    'src/capygame/capytorio/tutorial/space/CapytorioSpaceShipTutorial.test.ts',
    'src/capygame/capytorio/tutorial/endgame/CapytorioEndgameTutorial.test.ts',
    'src/capygame/capytorio/tutorial/endgame/CapytorioFullCampaignSequence.test.ts',
    'src/capygame/capytorio/tutorial/bio/CapytorioBioWorldTutorial.test.ts',
    'src/capygame/capytorio/sim/CapytorioUpsAndOptimization.test.ts',
    'src/capygame/capytorio/sim/CapytorioQolImprovements.test.ts',
    'src/capygame/capytorio/core/CapytorioBlueprint20Parity.test.ts',
    'src/capygame/capytorio/networks/CapytorioTilesAndCliffs.test.ts',
    'src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts',
    'src/capygame/capytorio/core/CapytorioTechTree275.test.ts',
    'src/capygame/capytorio/core/CapytorioTechListModel.test.ts',
    'src/capygame/capytorio/render/CapytorioItemVisualAudit.test.ts',
    'src/capygame/capytorio/simlab/SimLabRunner.test.ts',
    'src/capygame/capytorio/bio/CapytorioBioWorld.test.ts',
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
  'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts': 110,
  'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts': 68,
  'src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts': 20,
  'src/capygame/capytorio/mapgen/CapytorioMapGen.test.ts': 14.0,
  'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts': 10.5,
  'src/capygame/capytorio/render/Capytorio3DRenderer.test.ts': 1.8,
  'src/capygame/capytorio/render/CapytorioInstancedMachineBatcher.test.ts': 2.5,
  'src/capygame/capytorio/dogs/CapytorioFallenTreesAndDogs.test.ts': 6.2,
  'src/capygame/capytorio/render/CapytorioItemVisualAudit.test.ts': 4.4,
  'src/capygame/capytorio/dogs/CapytorioSausageDogs.test.ts': 2.7,
  'src/capygame/capytorio/tutorial/CapytorioFactoryLibrary.test.ts': 1.8,
  'src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts': 2.4,
  'src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts': 2.5,
  'src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts': 24.0,
  'src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts': 3.7,
  'src/capygame/capytorio/tutorial/advanced/CapytorioAdvancedTutorials.test.ts': 1.8,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialHosts.test.ts': 7.5,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts': 7.0,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1MultiSeed.test.ts': 40.0,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2Tutorials.test.ts': 12.5,
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2MultiSeed.test.ts': 30.0,
  'src/capygame/capytorio/tutorial/space/CapytorioSpaceShipTutorial.test.ts': 2.5,
  'src/capygame/capytorio/tutorial/endgame/CapytorioEndgameTutorial.test.ts': 8.7,
  'src/capygame/capytorio/tutorial/endgame/CapytorioFullCampaignSequence.test.ts': 21.0,
  'src/capygame/capytorio/tutorial/bio/CapytorioBioWorldTutorial.test.ts': 9.5,
  'src/capygame/capytorio/sim/CapytorioUpsAndOptimization.test.ts': 2.2,
  'src/capygame/capytorio/networks/CapytorioFluidNetwork.test.ts': 1.8,
  'src/capygame/capytorio/networks/CapytorioTilesAndCliffs.test.ts': 4.8,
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
  'src/capygame/universe/SpacePlatformBackdropMath.test.ts': 0.2,
  'src/capygame/capytorio/simlab/SimLabRunner.test.ts': 0.1,
};

/**
 * Built-in per-test weight hints (seconds) for cold runs before EMA timings are cached,
 * preventing heavy tutorial tests from clustering into the same shard on first run.
 */
export const HEAVY_TEST_WEIGHT_HINTS = {
  'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts': {
    'Science & Labs tutorial auto-bootstraps Starter Factory from a fresh empty map and transitions seamlessly into Labs + Red/Green Science': 10.0,
    'Science & Labs tutorial adopts completed Starter Factory and automates Red, Green, and Military Science freely without requiring or mutating tech unlocks (seed 13371337)': 15.0,
    'Science & Labs tutorial adopts completed Starter Factory and automates Red, Green, and Military Science freely without requiring or mutating tech unlocks (seed 424242)': 17.0,
    'Science Stage 3A & 3B end-to-end: Oil Gathering pumpjack naturally triggers oil_processing and delivers Blue Science to 4 Labs': 9.5,
    'Starter + Coal Power + Science coexistence: Science respects >= 12-tile spacing & leaves Coal Power expansion runway 100% open for post-Science boiler scaling': 15.5,
    'Chemical & Oil Pumpjack & Stage 3A search finds mainland Crude Oil past 480 tiles on default seed 421337, island-oil seed 5362, far-oil seed 9061, and Rail World': 1.8,
    'Chemical & Oil tutorial (Stage 3A & 3B) and all downstream Science stages plan cleanly on default seed 421337 with zero techs unlocked': 6.8,
    'Science & Labs tutorial completes in Free Build Mode with 0 UFO/pocket items and supports pause, tutorialSausageDogPause sync, and Undo + Resume': 9.5,
    'Full Science (all, Red -> Green) achieves exact architectural parity with running individual Red then Green tutorials sequentially on the 30-tile Main Bus Spine': 11.5,
    'Smart Coal Power headroom audit detects constrained grids and Science runner lazily invokes Coal Power expansion before building Red & Green Labs': 1.5,
    'Science Stage 2 detects Lab Military input port across rotated Lab arrays when re-run without Stage 1 override': 1.2,
    'Science in-place scaling: re-running completed 4-color factory enters expand_in_place and splices +2 Labs and wing extensions along runways': 0.8,
    'Seed 190201735 Full (Red -> Blue) enforces 30-tile spine, Main Bus, zero Fluid Chase belts, zero non-mining ore overlaps, underground pipes, and low belt ratio': 35.0,
    'Seed 190201735 Sequential (Red -> Green -> Military -> Blue) matches Full spine geometry and enforces all zero-ore, Fluid Chase, and underground-pipe invariants': 31.0,
    'Main Bus head apron protection: buildBeltDragAction(..., allowReleaseInlineApproach=false) never overwrites reserved tiles and Seed 2497431678 isolates Iron & Copper Main Bus trunks with an underground crossing': 5.2,
    'Seed 421337 full progression: 30-tile Main Spine with 4-tile setbacks, factory-adjacent pumped Oil Refinery, single Coal mine, zero empty-grass tunnels & clear behind-module runway': 10.0,
    'All 23 Science & Labs declarative stamps (Stages 1-3 + corridor-head spine stamps + repeatable extension slices) have valid footprints, inserter reach, and full pole coverage across all rotations and allowed mirrors': 0.4,
  },
  'src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts': {
    'Multi-seed real-seed Lab delivery (421337, 42, 101): Stage 4->5 dual-lane T-merger adoption and Stage 6 ambient-drift Lab delivery': 3.2,
    'Real-progression regression (extended 4 seeds: live oil_refinery + offshore_pump -> Stage 4 -> Stage 5): zero fluid mixing, water & heavy_oil taps live-connected, acid->PU emitted, Lab belts routed': 2.7,
    'Real-progression regression (core 5 seeds: live oil_refinery + offshore_pump -> Stage 4 -> Stage 5): zero fluid mixing, water & heavy_oil taps live-connected, acid->PU emitted, Lab belts routed': 2.7,
    'Stage 4/5 regression (extended 4 seeds): zero Stage 5 fluid-mixing pipe failures, Acid->PU branching, and sulfuric_acid Solid In power': 2.6,
    'Stage 4/5 regression (core 4 seeds): zero Stage 5 fluid-mixing pipe failures, Acid->PU branching, sulfuric_acid Solid In power, and Stage 4 seed 2026 electric_furnace power': 2.1,
    'Stage 5 standalone regression (4 seeds): zero fluid-mixing pipe failures, Acid->PU branching, and sulfuric_acid Solid In power without Stage 4': 1.3,
    'Stage 4 (Production / Purple Science): builds 1:1 DI Rail, Electric Furnace, Prod Module & Purple Science bays clear of ore patches and adopts on re-run': 1.2,
    'Stage 5 live shoreline offshore_pump water tap and rotated oil_refinery at (-10,-10) on seed 421337': 1.0,
    'Stage 4 & Stage 5 zero collisions, zero pipe failures, zero unpowered machines & Lab belt routing invariant (seeds 421337, 271828)': 0.8,
    'Stage 4 Rail DI (prod_in_0/cons_in_0) & ProdMod ports route live feeds even when Purple assemblers are adopted, and Stage 5 taps sulfuric_acid iron_plate & live fluids': 0.65,
    'Stage 5 (Utility / Yellow Science): builds non-mixing Lubricant & Sulfuric Acid complex, Bee Frame, Blue Circuits, LDS & Yellow Science clear of ore patches': 0.6,
    'Stage 6 (Space / White Science): end-to-end Rocket Silo launch -> space_platform_1 orbital White Science -> Drop-Pods -> Cargo Landing Pad -> Surface Labs': 0.6,
    'Stage 6 regression: seed 777 with 16 solar panels @ 4x speed (dt=0.25, ambient drift, freeBuildMode=false) powers Landing Pad unload inserter (sat >= 0.99) and delivers space_science_pack before 240s': 0.55,
    'Stage 6 substation policy avoids 2x2 pole overlap and async lazy orbitalLogistics attach primes & launches cleanly': 0.5,
    'Stage 4/5/6 (Purple, Yellow, Space) tutorials launch immediately on a zero-tech save without blocking at tech gates or mutating unlockedTechs': 0.45,
    'undoLastStep() mid-launch cancels stale async launchStarterPlatformRocket promise and surfaces res.error': 0.3,
    'Stage 6 adopted existingPad West-side unloading bay (4x5 and rotated 5x4) and all-4-sides-blocked candidate guard': 0.2,
    'Stage 6 pure ambient asteroid drift at 4x speed (dt=0.25) on default seed 421337 delivers space_science_pack before unscaled 240s safety timeout': 0.2,
    'Stage 5 live fluidNetwork tapping (zero manual fluidBoxes writes) and rotated 5x5 oil_refinery (dir = 1) port resolution': 0.2,
    'Stage 6 coexistence with pre-existing live Stage 3 Blue Science belt (inline and perpendicular arrivals)': 0.2,
    'Custom map seed preserved across space_platform_1 founding (both options and legacy createSurfaceEngine callback)': 0.1,
    'TutorialCatalog registers Purple, Yellow, and Space Science as separate Capytorio tutorials': 0.05,
  },
  'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts': {
    'CapytorioStarterTutorialPlanner: routed belts never cut in front of Iron or Copper smelting array expansion areas': 13.7,
    'CapytorioStarterTutorialRunner: 1000-seed regressions (Seed 184 tunnel non-reversal & Seed 840 center-tile ore purity) produce live Inserters': 11.8,
    'CapytorioStarterTutorialRunner: never stalls in a settle-beat treadmill on a moving belt at 1x speed': 6.2,
    'CapytorioStarterTutorialRunner: collects UFO items first, walks while pocket-crafting, uses 3x3 direct-insertion Electric furnaces & extendable 3-assembler Iron gear wheel line, and completes cleanly': 4.8,
    'Starter Tutorial deterministic Seed 135095573 regression: zero duplicate belt tiles and all 4 output chests produce without warm-up fallback': 4.5,
    'CapytorioStarterTutorialRunner: dynamically re-routes belts around mid-run player obstacles without pausing': 3.4,
    'CapytorioStarterTutorialRunner: Seed 1593868273 regression completes with 100% power efficiency, 0 unpowered machines, and all 4 output chests live': 2.6,
    'CapytorioStarterTutorialPlanner: builds scalable opposing Iron and Copper mining columns on-patch and separate off-patch counter-flow double-row smelting arrays with inline buffer chests and zero direct insertion': 1.8,
    'CapytorioStarterTutorialRunner: completes in scoped Tutorial Free Build Mode with 0 UFO items, 0 pocket items, and engine.freeBuildMode === false preserved': 1.8,
    'CapytorioStarterTutorialRunner: re-running tutorial expands existing Iron & Copper mining and smelting lines without recreating Stone or Hub': 1.7,
    'CapytorioStarterTutorialRunner: never stalls smelting iron plates when existing player smelters eject directly onto a belt with empty UFO pad': 1.7,
    'CapytorioStarterTutorialRunner: never enqueues pocket crafts or drains pre-existing starter pocket stock': 1.6,
    'CapytorioStarterTutorialRunner: completes cleanly in Free Build Mode with 0 UFO items and 0 pocket items': 1.6,
  },
  'src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts': {
    'CapytorioCoalPowerTutorialRunner: coexists cleanly alongside a live Smart Starter Factory without overwriting existing buildings': 5.0,
    'CapytorioCoalPowerTutorialPlanner: calculates exact Boiler Coal demand, places plant neatly halfway between Water and Coal, and scales 2->4->8 Boilers in-place until full capacity': 3.5,
    'CapytorioCoalPowerTutorialRunner: builds a 6-drill dual-lane Coal mining site and cuts hero walking distance with single-circuit build order': 1.5,
    'Both tutorials provide rich goal summaries and action design thoughts for every planned step': 1.8,
    'CapytorioCoalPowerTutorialRunner: never stalls in a settle-beat treadmill on a moving belt at 1x speed': 1.2,
    'CapytorioCoalPowerTutorialPlanner: cleanly rejects maps missing reachable Water or Coal': 1.5,
    'CapytorioCoalPowerTutorialRunner: does NOT try to reconnect an existing Coal Power Plant already connected to an active grid': 1.1,
    'CapytorioCoalPowerTutorialRunner: runs out long straight Water pipe runs rapidly at 1x speed in both Free Build and survival modes': 1.0,
    'CapytorioCoalPowerTutorialRunner: builds fresh 1:2:4 (3.6 MW) Coal Power Plant, links Main Grid, and doubles in-place to 1:4:8 (7.2 MW) on 2nd run without running a new belt': 0.9,
    'CapytorioCoalPowerTutorialRunner: open expansion runway scales cleanly from 1:2:4 (3.6 MW) to full 1:20:40 (36 MW) capacity with zero obstructions': 0.6,
  },
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1Tutorials.test.ts': {
    'F13-T1-02/05 & F13-T2-01/02: Lava World seed 1337 placement, big_mining_drill enforcement, 5-fluid segregation, DirectorBar, undo/resume & idempotent adoption': 3.0,
    'F14-T1-02/05 & F14-T2-02/03/04: Zappy World seed 1337 placement, 100% lightning shield, 5 fluids, recipe gating, DirectorBar & idempotent adoption': 2.5,
    'Engine Regression: Recycler salvage emits craft-item trigger unlocking holmium_processing in survival mode': 0.52,
    'Engine Regression: Recycler inspect status reports Working (not Full) with all 12 scrap outputs partially filled': 0.47,
    'F13-T2-03: Off-planet surface rejection, wrong-surface runner guard & zero-tech free building on Lava World': 0.29,
    'Regression: CapytorioSpoilageSystem spoils spoilable fuel in steam_engine while zero-inventory entities fast-return safely and idle scrap recycler is not falsely Full': 0.27,
    'Regression: CapytorioPlanetTutorialBase batches step history and undoLastStep cleanly removes machines even on pre-saturated undoStack': 0.25,
  },
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1MultiSeed.test.ts': {
    'F14-T1-04: Zappy World seed 1337 full 180s storm harvest & calm-phase accumulator survival': 6.8,
    'F14-T1-03c: Zappy World multi-seed island adaptation on seed 13371337 (15x15 max square)': 6.0,
    'F13-T1-04 & F13-T2-04: Lava World seed 1337 full 120s steady-state stone-drain & survival power soak': 3.5,
    'F13-T1-03b: Lava World multi-seed adaptation on seed 2026': 2.5,
    'F14-T1-03b: Zappy World multi-seed island adaptation on seed 2026': 6.0,
    'F13-T1-03c: Lava World multi-seed adaptation on seed 424242 (far lava shore d=127t)': 2.5,
    'F14-T1-03a & F14-T2-02: Zappy World multi-seed island adaptation & full lightning audit on seed 42': 5.6,
    'F13-T2-05: Lava World mid-run abort/reset and seed 42 serialize/hydrate 30s crafting continuity': 3.0,
    'F13-T1-03a: Lava World multi-seed adaptation on seed 42': 2.8,
    'F14-T2-01: Zappy World seed 1337 prolonged 500-scrap surge anti-deadlock soak': 2.8,
  },
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2Tutorials.test.ts': {
    'F16-T1-02/05 & F16-T2-02: Penguin World seed 1337 placement, 2-step ocean paving, orthogonal thaw lattice, DirectorBar & idempotent adoption': 7.6,
    'F15-T1-02/05: Swamp World seed 1337 placement, Biochambers, Heating Tower thermal grid, DirectorBar, undo/resume & idempotent adoption': 2.8,
    'Regression: CapytorioPlanetTutorialBase throttles verify polling & topologyRevision structural scans with immediate invalidation on placement, undo, pause and resume': 0.4,
    'Regression: Wave 2 engine & network fixes (ElectricNetwork thermal exclusion, HeatNetwork CFL stability, Biochamber nutrient reservation & inserter input-spoilage purge)': 0.4,
    'F16-T2-02b: Penguin World negative paving guard rejects bare ice_platform for pipes and chemical plants while allowing heat_pipe and offshore_pump': 0.3,
    'F16-T2-03: Penguin World crafting category guard (ice_melting in chemical_plant), holmium_plate consumption & off-planet pressure rejection': 1.9,
    'F15-T2-04: Swamp World off-planet surface rejection, wrong-surface guard & survival tech gate': 0.3,
    'F15-T1-01: Swamp World tutorial catalog entry & clean-room metadata': 0.1,
    'F16-T1-01: Penguin World tutorial catalog entry & clean-room metadata': 0.1,
  },
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2MultiSeed.test.ts': {
    'F16-T1-04 & F16-T1-05: Penguin World seed 1337 180s closed fluoroketone cooling loop & thermal plus fusion survival soak': 8.0,
    'F16-T1-03b: Penguin World multi-seed ocean bridging & thaw lattice on seed 2026': 4.5,
    'F16-T1-03a & F16-T2-01b: Penguin World multi-seed ocean bridging & strict orthogonal thaw audit on seed 42': 5.0,
    'F15-T1-04 & F15-T1-05: Swamp World seed 1337 180s self-sustaining seed, nutrient, swamp_pup & thermal survival soak': 3.5,
    'F15-T1-03a: Swamp World multi-seed determinism & marsh shoreline routing on seed 42': 2.0,
    'F15-T1-03b: Swamp World multi-seed determinism & marsh shoreline routing on seed 2026': 2.0,
    'F15-T2-02: Swamp World seed 1337 peaceful spoilage conversion vs non-peaceful 180s swamp_pup consumption without hatching': 2.4,
    'F16-T2-04: Penguin World seed 1337 cold-start thermal recovery from -50 C to frozenMachineCount === 0': 2.0,
    'F15-T2-01 & F15-T2-03: Swamp World seed 1337 forced spoilage storm incineration & zero-nutrient bootstrap recovery': 1.5,
    'F16-T2-05: Penguin World seed 1337 7+ fluid segregation & CapytorioSaveEnvelope v1 serialize/hydrate 60s continuity': 1.2,
    'F15-T2-05: Swamp World seed 1337 CapytorioSaveEnvelope v1 serialize/hydrate 60s freshness, soil overlay & bio-loop continuity': 0.7,
    'F16-T2-01a: Penguin World seed 1337 strict orthogonal 1-tile >= 30 C thaw invariant & negative diagonal/heat_exchanger control': 0.3,
  },
};

/**
 * Heavy tests that share serialized in-memory/disk factory checkpoints and therefore
 * run much faster when co-located in the same worker shard (Node executes matched
 * tests in file declaration order, so downstream tests reuse upstream checkpoints
 * without rebuilding prerequisite stages). Each test still self-bootstraps when run solo.
 */
export const HEAVY_TEST_AFFINITY_GROUPS = {
  'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts': [
    [
      'Science & Labs tutorial completes in Free Build Mode with 0 UFO/pocket items and supports pause, tutorialSausageDogPause sync, and Undo + Resume',
      'Starter + Coal Power + Science coexistence: Science respects >= 12-tile spacing & leaves Coal Power expansion runway 100% open for post-Science boiler scaling',
      'Science Stage 3A & 3B end-to-end: Oil Gathering pumpjack naturally triggers oil_processing and delivers Blue Science to 4 Labs',
      'Science in-place scaling: re-running completed 4-color factory enters expand_in_place and splices +2 Labs and wing extensions along runways',
      'Full Science (all, Red -> Green) achieves exact architectural parity with running individual Red then Green tutorials sequentially on the 30-tile Main Bus Spine',
    ],
    [
      'Seed 190201735 Full (Red -> Blue) enforces 30-tile spine, Main Bus, zero Fluid Chase belts, zero non-mining ore overlaps, underground pipes, and low belt ratio',
      'Seed 190201735 Sequential (Red -> Green -> Military -> Blue) matches Full spine geometry and enforces all zero-ore, Fluid Chase, and underground-pipe invariants',
    ],
  ],
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave1MultiSeed.test.ts': [
    [
      'F14-T1-04: Zappy World seed 1337 full 180s storm harvest & calm-phase accumulator survival',
      'F14-T2-01: Zappy World seed 1337 prolonged 500-scrap surge anti-deadlock soak',
    ],
  ],
  'src/capygame/capytorio/tutorial/planets/CapytorioPlanetWave2MultiSeed.test.ts': [
    [
      'F15-T1-04 & F15-T1-05: Swamp World seed 1337 180s self-sustaining seed, nutrient, swamp_pup & thermal survival soak',
      'F15-T2-01 & F15-T2-03: Swamp World seed 1337 forced spoilage storm incineration & zero-nutrient bootstrap recovery',
      'F15-T2-02: Swamp World seed 1337 peaceful spoilage conversion vs non-peaceful 180s swamp_pup consumption without hatching',
      'F15-T2-05: Swamp World seed 1337 CapytorioSaveEnvelope v1 serialize/hydrate 60s freshness, soil overlay & bio-loop continuity',
    ],
    [
      'F16-T1-04 & F16-T1-05: Penguin World seed 1337 180s closed fluoroketone cooling loop & thermal plus fusion survival soak',
      'F16-T2-01a: Penguin World seed 1337 strict orthogonal 1-tile >= 30 C thaw invariant & negative diagonal/heat_exchanger control',
      'F16-T2-04: Penguin World seed 1337 cold-start thermal recovery from -50 C to frozenMachineCount === 0',
      'F16-T2-05: Penguin World seed 1337 7+ fluid segregation & CapytorioSaveEnvelope v1 serialize/hydrate 60s continuity',
    ],
  ],
};

export function groupHeavyPoolEntriesByAffinity(entries) {
  const affinityIndex = new Map();
  for (const [file, groups] of Object.entries(HEAVY_TEST_AFFINITY_GROUPS)) {
    for (let g = 0; g < groups.length; g++) {
      const groupId = `${file}#affinity-${g}`;
      for (const label of groups[g]) {
        affinityIndex.set(`${file}::${label}`, groupId);
      }
    }
  }
  const grouped = [];
  const bucketsByGroupId = new Map();
  for (const item of entries) {
    const groupId = affinityIndex.get(`${item.file}::${item.label}`);
    if (!groupId) {
      grouped.push({
        files: [item.file],
        patterns: [item.pattern],
        weight: item.weight,
      });
      continue;
    }
    let grp = bucketsByGroupId.get(groupId);
    if (!grp) {
      grp = { files: [], patterns: [], weight: 0 };
      bucketsByGroupId.set(groupId, grp);
      grouped.push(grp);
    }
    if (!grp.files.includes(item.file)) grp.files.push(item.file);
    grp.patterns.push(item.pattern);
    grp.weight += item.weight;
  }
  return grouped;
}

export const DEFAULT_FAST_TEST_TIMEOUT_MS = 45_000;
export const DEFAULT_HEAVY_TEST_TIMEOUT_MS = 120_000;
export const DEFAULT_FAST_SLOW_REVIEW_MS = 10_000;
export const DEFAULT_HEAVY_SLOW_REVIEW_MS = 30_000;

const EXTENDED_TIMEOUT_FAST_SUITES = new Set([
  'src/capygame/capytorio/tutorial/endgame/CapytorioFullCampaignSequence.test.ts',
]);

function parseOptionalNonNegIntEnv(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return undefined;
  const parsed = Number.parseInt(String(raw).trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export function resolveTestTimeBudgetMs(relFile, options = {}) {
  const isHeavy = HEAVY_TUTORIAL_SET.has(relFile) || EXTENDED_TIMEOUT_FAST_SUITES.has(relFile);
  const envTimeout = parseOptionalNonNegIntEnv(process.env.CAPY_TEST_TIMEOUT_MS);
  const envSlow = parseOptionalNonNegIntEnv(process.env.CAPY_SLOW_TEST_MS);
  const isFullSeedSoak = process.env.CAPY_TUTORIAL_FULL_SEEDS === '1';

  let timeoutMs;
  if (typeof options.testTimeoutMs === 'number' && Number.isFinite(options.testTimeoutMs) && options.testTimeoutMs >= 0) {
    timeoutMs = Math.floor(options.testTimeoutMs);
  } else if (envTimeout !== undefined) {
    timeoutMs = envTimeout;
  } else if (isFullSeedSoak) {
    // 300/1000-seed soaks intentionally loop hundreds of seeds inside one test; disable default cap unless overridden
    timeoutMs = 0;
  } else {
    timeoutMs = isHeavy ? DEFAULT_HEAVY_TEST_TIMEOUT_MS : DEFAULT_FAST_TEST_TIMEOUT_MS;
  }

  let slowReviewMs;
  if (typeof options.slowTestMs === 'number' && Number.isFinite(options.slowTestMs) && options.slowTestMs >= 0) {
    slowReviewMs = Math.floor(options.slowTestMs);
  } else if (envSlow !== undefined) {
    slowReviewMs = envSlow;
  } else if (isFullSeedSoak) {
    slowReviewMs = 0;
  } else {
    slowReviewMs = isHeavy ? DEFAULT_HEAVY_SLOW_REVIEW_MS : DEFAULT_FAST_SLOW_REVIEW_MS;
  }

  return { timeoutMs, slowReviewMs };
}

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

function resolveHeavyTestWeight(file, entry, cachedTests, fallbackPerTest) {
  const cached =
    cachedTests[entry.label] ?? (entry.altLabel ? cachedTests[entry.altLabel] : undefined);
  if (typeof cached === 'number' && Number.isFinite(cached) && cached > 0) {
    return cached;
  }
  const hints = HEAVY_TEST_WEIGHT_HINTS[file];
  if (hints) {
    const hinted = hints[entry.label] ?? (entry.altLabel ? hints[entry.altLabel] : undefined);
    if (typeof hinted === 'number' && Number.isFinite(hinted) && hinted > 0) {
      return hinted;
    }
  }
  return fallbackPerTest;
}

export function buildWorkUnits(uniqueFiles, effectiveWorkers, timingCache) {
  const weightOverrides = timingCache?.suites ?? null;
  const heavyTestTimings = timingCache?.heavyTests ?? {};
  const allowSharding = effectiveWorkers >= 2 && process.env.CAPY_NO_SHARD !== '1';
  const totalWeight = uniqueFiles.reduce((sum, f) => sum + resolveSuiteWeight(f, weightOverrides), 0);
  const targetBucketLoad = totalWeight / Math.max(1, effectiveWorkers);

  const shardedUnits = [];
  const unshardedFiles = [];
  const heavyPoolEntries = [];
  const heavyPoolFiles = [];
  let hasShardedTutorial = false;

  // 1. Collect all eligible heavy tutorial suites for unified cross-file test-level LPT sharding.
  // Packing anchored patterns from Starter + CoalPower + Science into shared worker units avoids
  // paying redundant tsx/engine cold boots while giving near-100% load balance on 2..12 cores.
  const heavyFilesInRun = allowSharding
    ? uniqueFiles.filter((f) => HEAVY_TUTORIAL_SET.has(f))
    : [];
  const heavyGlobalPatterns = new Set();
  let heavyCrossFileCollision = false;

  if (heavyFilesInRun.length > 0) {
    for (const file of heavyFilesInRun) {
      const entries = extractTopLevelTestPatterns(file);
      if (!entries || entries.length < 2) {
        heavyCrossFileCollision = true;
        break;
      }
      const fileWeight = resolveSuiteWeight(file, weightOverrides);
      const cachedTests = heavyTestTimings[file] ?? {};
      const fallbackPerTest = Math.max(0.2, fileWeight / entries.length);
      for (const entry of entries) {
        if (heavyGlobalPatterns.has(entry.pattern)) {
          heavyCrossFileCollision = true;
          break;
        }
        heavyGlobalPatterns.add(entry.pattern);
        heavyPoolEntries.push({
          file,
          label: entry.label,
          pattern: entry.pattern,
          weight: resolveHeavyTestWeight(file, entry, cachedTests, fallbackPerTest),
        });
      }
      if (heavyCrossFileCollision) break;
      heavyPoolFiles.push(file);
    }
  }

  const pooledHeavyFileSet = new Set();
  if (!heavyCrossFileCollision && heavyPoolEntries.length >= 2) {
    const packableItems = groupHeavyPoolEntriesByAffinity(heavyPoolEntries);
    const totalHeavyWeight = packableItems.reduce((sum, item) => sum + item.weight, 0);
    // Keep unit count high enough for dynamic work-stealing on slow/variant seeds,
    // yet low enough to avoid excessive tsx/engine cold-start overhead.
    const maxUnitsForPool = Math.min(packableItems.length, effectiveWorkers * 2);
    const weightBasedUnits = Math.ceil(totalHeavyWeight / Math.max(18, targetBucketLoad * 0.45));
    const bucketCount = Math.max(
      Math.min(effectiveWorkers, packableItems.length),
      Math.min(maxUnitsForPool, Math.max(effectiveWorkers, weightBasedUnits))
    );

    const buckets = Array.from({ length: bucketCount }, () => ({
      files: new Set(),
      patterns: [],
      load: 0,
    }));

    packableItems.sort((a, b) => b.weight - a.weight);
    for (const item of packableItems) {
      let lightest = buckets[0];
      for (let i = 1; i < buckets.length; i++) {
        if (buckets[i].load < lightest.load) lightest = buckets[i];
      }
      for (const f of item.files) lightest.files.add(f);
      for (const p of item.patterns) lightest.patterns.push(p);
      lightest.load += item.weight;
    }

    const nonEmptyBuckets = buckets.filter((b) => b.patterns.length > 0);
    if (nonEmptyBuckets.length >= 2) {
      hasShardedTutorial = true;
      for (const f of heavyPoolFiles) pooledHeavyFileSet.add(f);
      for (const b of nonEmptyBuckets) {
        shardedUnits.push({
          files: Array.from(b.files),
          patterns: b.patterns,
          weight: Math.max(0.5, b.load),
        });
      }
    }
  }

  for (const file of uniqueFiles) {
    if (pooledHeavyFileSet.has(file)) continue;
    const fileWeight = resolveSuiteWeight(file, weightOverrides);
    const isHeavyTutorial = HEAVY_TUTORIAL_SET.has(file);
    const minShardWeight = isHeavyTutorial ? 10 : 4;
    const shouldTryShard =
      allowSharding &&
      fileWeight > Math.max(minShardWeight, targetBucketLoad * (isHeavyTutorial ? 0.5 : 0.75));

    if (shouldTryShard) {
      const entries = extractTopLevelTestPatterns(file);
      if (entries && entries.length >= 2) {
        const desiredShards = Math.ceil(
          fileWeight / Math.max(isHeavyTutorial ? 15 : 4, targetBucketLoad * 0.55)
        );
        const maxShards = Math.min(entries.length, Math.max(effectiveWorkers, 4));
        const shardCount = Math.max(2, Math.min(maxShards, desiredShards));
        const cachedTests = heavyTestTimings[file] ?? {};
        const fallbackPerTest = fileWeight / entries.length;
        const hasWeights =
          Object.keys(cachedTests).length > 0 || Boolean(HEAVY_TEST_WEIGHT_HINTS[file]);
        const shards = Array.from({ length: shardCount }, () => ({ patterns: [], load: 0 }));

        if (hasWeights) {
          const weightedEntries = entries
            .map((entry) => ({
              entry,
              weight: resolveHeavyTestWeight(file, entry, cachedTests, fallbackPerTest),
            }))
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

async function runWorkerBatch(files, verbose, bail = false, budgetOpts = {}) {
  const { run } = await import('node:test');
  const t0 = performance.now();
  let pass = 0;
  let fail = 0;
  let skipped = 0;
  const failures = [];
  const slowTests = [];
  const fileDurationMs = {};
  const heavyTestDurationMs = {};

  let abortedByBail = false;
  // Pass node:test timeout for async tests using the max per-test timeout across files in this batch
  const batchMaxTimeoutMs = files.reduce((max, f) => {
    const { timeoutMs } = resolveTestTimeBudgetMs(f, budgetOpts);
    return timeoutMs > max ? timeoutMs : max;
  }, 0);
  const stream = run({
    files: files.map((f) => path.resolve(process.cwd(), f)),
    isolation: 'none',
    ...(batchMaxTimeoutMs > 0 ? { timeout: batchMaxTimeoutMs } : {}),
  });
  if (typeof process.send === 'function') {
    process.send({
      type: 'worker:ready',
      batchMaxTimeoutMs,
      files,
    });
  }

  stream.on('test:start', (ev) => {
    if (ev.nesting !== 0 || !ev.name) return;
    const relFile = ev.file ? path.relative(process.cwd(), ev.file).replace(/\\/g, '/') : '';
    const { timeoutMs } = resolveTestTimeBudgetMs(relFile, budgetOpts);
    if (typeof process.send === 'function') {
      process.send({
        type: 'test:start',
        file: relFile,
        name: ev.name,
        timeoutMs,
      });
    }
  });

  stream.on('test:pass', (ev) => {
    const relFile = ev.file ? path.relative(process.cwd(), ev.file).replace(/\\/g, '/') : '';
    const dur = typeof ev.details?.duration_ms === 'number' ? ev.details.duration_ms : 0;

    if (ev.nesting === 0) {
      if (typeof process.send === 'function') {
        process.send({ type: 'test:end' });
      }
      if (relFile) {
        fileDurationMs[relFile] = (fileDurationMs[relFile] ?? 0) + dur;
        if (HEAVY_TUTORIAL_SET.has(relFile) && ev.name && dur > 0) {
          if (!heavyTestDurationMs[relFile]) heavyTestDurationMs[relFile] = {};
          heavyTestDurationMs[relFile][normalizeHeavyTestTimingKey(ev.name)] = dur;
        }
      }
    }

    if (ev.details?.type === 'suite') return;
    if (ev.skip) {
      skipped++;
      return;
    }

    const { timeoutMs, slowReviewMs } = resolveTestTimeBudgetMs(relFile, budgetOpts);
    if (ev.nesting === 0 && timeoutMs > 0 && dur > timeoutMs) {
      fail++;
      const failure = {
        file: relFile,
        name: ev.name,
        message: `Test exceeded per-test time limit (${(timeoutMs / 1000).toFixed(2)}s; took ${(dur / 1000).toFixed(2)}s) and is flagged for review. Run with --test-timeout-ms=0 to debug without timeout.`,
      };
      failures.push(failure);
      slowTests.push({
        file: relFile,
        name: ev.name,
        ms: dur,
        budgetMs: timeoutMs,
        timedOut: true,
      });
      if (bail && !abortedByBail) {
        abortedByBail = true;
        if (typeof process.send === 'function') {
          process.send({ type: 'bail', failure });
        }
      }
      return;
    }

    pass++;
    if (ev.nesting === 0 && dur > 0) {
      if (slowReviewMs > 0 && dur >= slowReviewMs) {
        slowTests.push({
          file: relFile,
          name: ev.name,
          ms: dur,
          budgetMs: slowReviewMs,
        });
      }
    }
    if (verbose) {
      const ms = typeof ev.details?.duration_ms === 'number' ? `${ev.details.duration_ms.toFixed(0)}ms` : '';
      console.log(`  ok - ${ev.name} ${ms}`);
    }
  });

  stream.on('test:fail', (ev) => {
    const relFile = ev.file ? path.relative(process.cwd(), ev.file).replace(/\\/g, '/') : '';
    const dur = typeof ev.details?.duration_ms === 'number' ? ev.details.duration_ms : 0;
    if (ev.nesting === 0) {
      if (typeof process.send === 'function') {
        process.send({ type: 'test:end' });
      }
      if (relFile) {
        fileDurationMs[relFile] = (fileDurationMs[relFile] ?? 0) + dur;
      }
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
      slowTests,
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
    return { ok: true, pass: 0, fail: 0, skipped: 0, ms: 0, slowTests: [] };
  }

  const timingCache = loadTimingCache();
  const cores = Math.max(1, os.availableParallelism());
  const cpuCap = cores <= 2 ? cores : Math.min(cores - 1, 12);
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
  const failOnSlow = Boolean(options.failOnSlow);
  const testTimeoutMs =
    typeof options.testTimeoutMs === 'number' && Number.isFinite(options.testTimeoutMs) && options.testTimeoutMs >= 0
      ? Math.floor(options.testTimeoutMs)
      : undefined;
  const slowTestMs =
    typeof options.slowTestMs === 'number' && Number.isFinite(options.slowTestMs) && options.slowTestMs >= 0
      ? Math.floor(options.slowTestMs)
      : undefined;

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

  // Share serialized tutorial setup checkpoints across sharded workers for this run only
  let tutorialCheckpointDir = null;
  if (hasShardedTutorial && !childEnv.CAPY_TUTORIAL_CHECKPOINT_DIR) {
    try {
      tutorialCheckpointDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capygame-tut-cp-'));
      childEnv.CAPY_TUTORIAL_CHECKPOINT_DIR = tutorialCheckpointDir;
    } catch {
      tutorialCheckpointDir = null;
    }
  }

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
        ...(testTimeoutMs !== undefined ? [`--test-timeout-ms=${testTimeoutMs}`] : []),
        ...(slowTestMs !== undefined ? [`--slow-test-ms=${slowTestMs}`] : []),
        ...unit.files,
      ];
      // Node 22 `run({ isolation: 'none' })` honors `--test-name-pattern` via process.execArgv.
      // When workers saturate CPU cores (e.g., 2 workers on a 2-vCPU CI/cloud VM), cap each child's
      // V8 background thread pool to 1 so parallel workers don't thrash GC/TurboFan threads.
      const limitV8Pool = concurrency >= os.cpus().length;
      const execArgv = [
        ...(limitV8Pool ? ['--v8-pool-size=1'] : []),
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
      let activeTest = null;
      let timedOutTest = null;
      let testWatchdog = null;
      let killFallback = null;
      let workerBatchTimeoutMs = 0;

      const clearWatchdog = () => {
        if (testWatchdog) {
          clearTimeout(testWatchdog);
          testWatchdog = null;
        }
        if (killFallback) {
          clearTimeout(killFallback);
          killFallback = null;
        }
      };

      const armWatchdog = (file, name, limitMs) => {
        clearWatchdog();
        if (!(limitMs > 0)) return;
        const startedAt = performance.now();
        testWatchdog = setTimeout(() => {
          if (timedOutTest) return;
          timedOutTest = {
            file,
            name,
            limitMs,
            elapsedMs: performance.now() - startedAt,
          };
          try {
            child.kill('SIGTERM');
          } catch {
            // Ignore already-exited worker
          }
          killFallback = setTimeout(() => {
            if (!child.killed) {
              try {
                child.kill('SIGKILL');
              } catch {
                // Ignore already-exited worker
              }
            }
          }, 2000);
          killFallback.unref?.();
        }, limitMs);
        testWatchdog.unref?.();
      };

      if (!verbose) {
        child.stdout?.on('data', (chunk) => {
          stdoutBuf += chunk.toString();
        });
        child.stderr?.on('data', (chunk) => {
          stderrBuf += chunk.toString();
        });
      }

      child.on('message', (msg) => {
        if (msg && msg.type === 'worker:ready') {
          workerBatchTimeoutMs =
            typeof msg.batchMaxTimeoutMs === 'number' && msg.batchMaxTimeoutMs > 0
              ? msg.batchMaxTimeoutMs
              : 0;
          if (workerBatchTimeoutMs > 0) {
            // Allow +15s cold module import grace before first test finishes
            armWatchdog(
              unit.files[0] ?? '',
              `worker batch (${unit.files.map((f) => path.basename(f)).join(', ')})`,
              workerBatchTimeoutMs + 15_000
            );
          }
          return;
        }
        if (msg && msg.type === 'test:start') {
          const limitMs = typeof msg.timeoutMs === 'number' && msg.timeoutMs > 0 ? msg.timeoutMs : 0;
          activeTest = {
            file: msg.file || '',
            name: msg.name || 'unknown test',
            limitMs,
          };
          armWatchdog(activeTest.file, activeTest.name, limitMs);
          return;
        }
        if (msg && msg.type === 'test:end') {
          activeTest = null;
          if (workerBatchTimeoutMs > 0) {
            // Re-arm stall watchdog while next synchronous test runs before its test:start flushes
            armWatchdog(
              unit.files[0] ?? '',
              `next synchronous test in ${unit.files.map((f) => path.basename(f)).join(', ')}`,
              workerBatchTimeoutMs + 5_000
            );
          } else {
            clearWatchdog();
          }
          return;
        }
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
          clearWatchdog();
          summary = msg;
        }
      });

      child.on('close', (code, signal) => {
        clearWatchdog();
        activeChildren.delete(child);
        resolve({
          code: timedOutTest ? 1 : (code ?? (signal ? 1 : 0)),
          signal,
          summary,
          timedOutTest,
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

  try {
    await Promise.all(poolSlots);
  } finally {
    if (tutorialCheckpointDir) {
      try {
        fs.rmSync(tutorialCheckpointDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors on tmpdir
      }
    }
  }
  const totalMs = performance.now() - t0;

  let totalPass = 0;
  let totalFail = 0;
  let totalSkipped = 0;
  let anyNonZero = false;
  const slowestWorkerMs = slotElapsedMs.reduce((max, ms) => (ms > max ? ms : max), 0);
  const mergedFileSec = {};
  const mergedHeavyTestsSec = {};
  const slowTests = [];
  const printedFailures = new Set();

  for (const r of results) {
    if (r.code !== 0) anyNonZero = true;
    if (r.timedOutTest) {
      totalFail++;
      const t = r.timedOutTest;
      const timeoutMsg = `Test exceeded per-test time limit (${(t.limitMs / 1000).toFixed(1)}s) and was aborted for review. Run with --test-timeout-ms=0 to debug without timeout.`;
      const key = `${t.file}::${t.name}`;
      if (!printedFailures.has(key)) {
        printedFailures.add(key);
        console.error(`\nFAIL [${t.file || 'test'}] ${t.name}\n${timeoutMsg}`);
      }
      slowTests.push({
        file: t.file,
        name: t.name,
        ms: t.elapsedMs,
        budgetMs: t.limitMs,
        timedOut: true,
      });
    }
    if (r.summary) {
      totalPass += r.summary.pass;
      totalFail += r.summary.fail;
      totalSkipped += r.summary.skipped;
      if (Array.isArray(r.summary.slowTests)) {
        for (const s of r.summary.slowTests) {
          slowTests.push(s);
        }
      }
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
    } else if (r.code !== 0 && !bailed && !r.timedOutTest) {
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

  slowTests.sort((a, b) => b.ms - a.ms);
  const nonTimeoutSlowTests = slowTests.filter((s) => !s.timedOut);
  if (failOnSlow && nonTimeoutSlowTests.length > 0) {
    totalFail += nonTimeoutSlowTests.length;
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

  if (slowTests.length > 0) {
    const reviewHeader = failOnSlow
      ? `[unit-tests] Slow tests FAILED budget (${slowTests.length} test(s) exceeded limit):`
      : `[unit-tests] Slow tests flagged for review (${slowTests.length} test(s) exceeded budget):`;
    console.log(reviewHeader);
    for (const s of slowTests) {
      const tag = s.timedOut ? 'TIMEOUT' : `budget ${(s.budgetMs / 1000).toFixed(1)}s`;
      console.log(
        `  - ${(s.ms / 1000).toFixed(2)}s (${tag}) [${path.basename(s.file || 'test')}] ${s.name}`
      );
    }
  }

  return { ok, pass: totalPass, fail: totalFail, skipped: totalSkipped, ms: totalMs, slowTests };
}

export function parseCliArgs(args) {
  let isWorker = false;
  let verbose = false;
  let bail = false;
  let failOnSlow = false;
  let workers = undefined;
  let testTimeoutMs = undefined;
  let slowTestMs = undefined;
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
    } else if (arg === '--fail-on-slow') {
      failOnSlow = true;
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
    } else if (arg.startsWith('--test-timeout-ms=')) {
      const parsed = Number.parseInt(arg.slice('--test-timeout-ms='.length), 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --test-timeout-ms value: "${arg}". Expected a non-negative integer.`);
      }
      testTimeoutMs = parsed;
    } else if (arg === '--test-timeout-ms') {
      const raw = args[++i];
      const parsed = Number.parseInt(raw ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --test-timeout-ms value: "${raw ?? ''}". Expected a non-negative integer.`);
      }
      testTimeoutMs = parsed;
    } else if (arg.startsWith('--slow-test-ms=')) {
      const parsed = Number.parseInt(arg.slice('--slow-test-ms='.length), 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --slow-test-ms value: "${arg}". Expected a non-negative integer.`);
      }
      slowTestMs = parsed;
    } else if (arg === '--slow-test-ms') {
      const raw = args[++i];
      const parsed = Number.parseInt(raw ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --slow-test-ms value: "${raw ?? ''}". Expected a non-negative integer.`);
      }
      slowTestMs = parsed;
    } else if (arg.startsWith('-')) {
      throw new Error(
        `Unknown CLI option "${arg}". Supported flags: --group=<name>, --workers=<n>, --verbose (-v), --bail (-b), --test-timeout-ms=<ms>, --slow-test-ms=<ms>, --fail-on-slow.`
      );
    } else {
      explicitFiles.push(arg);
    }
  }

  return {
    isWorker,
    verbose,
    bail,
    failOnSlow,
    workers,
    testTimeoutMs,
    slowTestMs,
    groups,
    explicitFiles,
  };
}

async function main() {
  const {
    isWorker,
    verbose,
    bail,
    failOnSlow,
    workers,
    testTimeoutMs,
    slowTestMs,
    groups,
    explicitFiles,
  } = parseCliArgs(process.argv.slice(2));

  if (isWorker) {
    await runWorkerBatch(explicitFiles, verbose, bail, { testTimeoutMs, slowTestMs });
    return;
  }

  let files = [...explicitFiles];
  for (const g of groups) {
    files.push(...resolveSuiteGroup(g));
  }
  if (files.length === 0) {
    files = [...ALL_UNIT_SUITES];
  }

  const res = await runUnitTestFiles(files, {
    workers,
    verbose,
    bail,
    failOnSlow,
    testTimeoutMs,
    slowTestMs,
  });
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
