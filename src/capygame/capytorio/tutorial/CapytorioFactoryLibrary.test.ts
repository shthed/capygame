// Unit tests for CapytorioFactorySupplyRegistry, CapytorioFactoryLibrary, CapytorioPlanetBuildHelpers,
// Penguin T-6 cameFrom cycle guard, and NEW-6 TutorialBeltOrangeCleaner fast-skip.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createCapytorioMapPreset } from '../core/CapytorioMapExchangeCodec';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  createFactoryLibraryContext,
  resolveOrExpandLabArray,
  resolveOrExpandSupply,
  resolveSupplyBatch,
} from './CapytorioFactoryLibrary';
import {
  estimateRecipeOutputRatePerSec,
  findBestSupplyTapTile,
  inspectLiveFactorySupply,
} from './CapytorioFactorySupplyRegistry';
import {
  buildPlanetMachine,
  convertBeltRouteToBuilds,
  getDrillDropTile,
  isRectCoveredByPole,
  makePoleNode,
} from './planets/CapytorioPlanetBuildHelpers';
import {
  reconstructPenguinCameFromPath,
  type PenguinCameFromEntry,
} from './planets/penguin/CapytorioPenguinTutorialPlanner';
import { synthesizeDualRowMirroredBay, synthesizeLabArrayBay, resolveBayGenerationPolicy } from './CapytorioTutorialBayGenerator';
import { instantiateTutorialStamp } from './CapytorioTutorialStampEngine';
import { TutorialBeltOrangeCleaner } from './CapytorioTutorialRunnerCore';
import { tileKey } from './CapytorioTutorialSpatialCore';

function createCleanEngine(seed: number = 20261213): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine(null);
  engine.applyMapGenConfig(createCapytorioMapPreset('default', seed), true);
  engine.freeBuildMode = true;
  return engine;
}

function findClearArea(
  engine: CapytorioFactoryEngine,
  w: number,
  h: number,
  startGx: number = 14,
  startGz: number = -8
): { gx: number; gz: number } {
  for (let r = 0; r <= 48; r += 2) {
    for (let dx = -r; dx <= r; dx += 2) {
      for (let dz = -r; dz <= r; dz += 2) {
        if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const gx = startGx + dx;
        const gz = startGz + dz;
        if (engine.canFootprintFit(gx, gz, w, h, undefined, false, false)) {
          return { gx, gz };
        }
      }
    }
  }
  return { gx: startGx, gz: startGz };
}

function stampMachinesIntoEngine(
  engine: CapytorioFactoryEngine,
  machines: ReturnType<typeof instantiateTutorialStamp>['machines']
): number {
  let placed = 0;
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const tool = m.toolId ?? (m.machineType === 'belt' ? 'transport_belt' : 'assembling_machine_1');
    const res = engine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
    if (res.ok) placed++;
  }
  return placed;
}

test('CapytorioFactoryLibrary: synthesizes new bay on blank map, adopts & taps surplus on repeat, and expands in-place when demand exceeds surplus', () => {
  const engine = createCleanEngine(424242);
  const policy = resolveBayGenerationPolicy(engine);

  // 1. Blank map -> synthesize_new_bay for iron_gear_wheel
  const blankCtx = createFactoryLibraryContext(engine);
  const resBlank = resolveOrExpandSupply(
    engine,
    { itemId: 'iron_gear_wheel', targetRatePerSec: 2.0 },
    blankCtx
  );
  assert.equal(resBlank.strategy, 'synthesize_new_bay');
  assert.ok(resBlank.synthesizedBays.length >= 1, 'Expected at least 1 synthesized gear bay on blank map');
  assert.ok(
    resBlank.synthesizedBays.some((b) => b.outputItems.includes('iron_gear_wheel')),
    'Expected synthesized bay producing iron_gear_wheel'
  );

  // Stamp a live 4-assembler belt-fed gear bay with open outward runway into the engine
  const gearBayPlan = synthesizeDualRowMirroredBay({
    recipeId: 'iron_gear_wheel',
    outputItemId: 'iron_gear_wheel',
    solidInputs: [{ itemId: 'iron_plate', ratePerSec: 8.0 }],
    outputRatePerSec: 4.0,
    machineCount: 4,
    policy,
  });
  // Reserve 24x12 clear space so base (6x10) + open outward tail (+12 tiles) are 100% dry & free
  const area = findClearArea(engine, 24, 12, 18, -14);
  const inst = instantiateTutorialStamp(gearBayPlan.baseStamp, area.gx, area.gz, 0, false);
  const placed = stampMachinesIntoEngine(engine, inst.machines);
  assert.ok(placed >= 12, `Expected live gear bay machines placed, got ${placed}`);

  // 2. Live bay produces 4.0 gears/s (4 x assembling_machine_1 @ 0.5 speed / 0.5s = 4/s).
  // Requesting 2.0/s must ADOPT & TAP with ZERO new bays!
  const liveSupply = inspectLiveFactorySupply(engine);
  const gearSummary = liveSupply.items.get('iron_gear_wheel');
  assert.ok(gearSummary, 'Live registry must detect iron_gear_wheel supply');
  assert.equal(gearSummary.busProducerMachineCount, 4);
  assert.ok(
    Math.abs(gearSummary.busSurplusRatePerSec - 4.0) < 0.01,
    `Expected ~4.0/s gear surplus, got ${gearSummary.busSurplusRatePerSec}`
  );
  assert.ok(findBestSupplyTapTile(liveSupply, 'iron_gear_wheel') !== null, 'Expected a tappable gear belt/head tile');

  const adoptCtx = createFactoryLibraryContext(engine);
  const resAdopt = resolveOrExpandSupply(
    engine,
    { itemId: 'iron_gear_wheel', targetRatePerSec: 2.0 },
    adoptCtx
  );
  assert.equal(resAdopt.strategy, 'adopt_tap', 'Should adopt & tap existing gear bay instead of duplicating');
  assert.equal(resAdopt.synthesizedBays.length, 0);
  assert.equal(resAdopt.expansionStamps.length, 0);
  assert.ok(resAdopt.adoptedBay !== null);
  assert.ok(resAdopt.tapCoord !== null);

  // 3. Requesting 6.0/s (exceeds live 4.0/s surplus) must EXPAND IN-PLACE along the open outward tail!
  const expandCtx = createFactoryLibraryContext(engine);
  const resExpand = resolveOrExpandSupply(
    engine,
    { itemId: 'iron_gear_wheel', targetRatePerSec: 6.0 },
    expandCtx
  );
  assert.equal(
    resExpand.strategy,
    'expand_in_place',
    `Expected expand_in_place when live bay has open runway, got ${resExpand.strategy}: ${resExpand.reason}`
  );
  assert.ok(resExpand.expansionStamps.length >= 1, 'Expected spliced tail extension stamp(s)');
  assert.ok(resExpand.expansionMachinesAdded >= 2, 'Expected at least +2 machines added in-place');
  assert.equal(resExpand.synthesizedBays.length, 0, 'Must NOT synthesize a duplicate bay when tail expansion fits');
});

test('CapytorioFactoryLibrary: Starter Mall chest-fed assembler is not falsely adopted as a shared spine bus unless allowMallAdoption is set', () => {
  const engine = createCleanEngine(133701);
  const spot = findClearArea(engine, 8, 8, 16, 12);

  // Place a single gear assembler -> inserter -> wooden_chest (Starter Mall pattern)
  assert.equal(engine.placeMachine('assembling_machine_1', spot.gx, spot.gz, 0, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('inserter', spot.gx + 3, spot.gz + 1, 1).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', spot.gx + 4, spot.gz + 1, 0).ok, true);

  const supply = inspectLiveFactorySupply(engine);
  const gearBays = supply.baysByRecipe.get('iron_gear_wheel') ?? [];
  assert.equal(gearBays.length, 1);
  assert.equal(gearBays[0].isMallChestFed, true, 'Chest-only assembler must be classified as mall-fed');

  // Default (allowMallAdoption=false) synthesizes a proper expandable bus bay
  const resBus = resolveOrExpandSupply(engine, {
    itemId: 'iron_gear_wheel',
    targetRatePerSec: 1.0,
  });
  assert.equal(resBus.strategy, 'synthesize_new_bay');

  // Explicit allowMallAdoption=true adopts it
  const resMall = resolveOrExpandSupply(engine, {
    itemId: 'iron_gear_wheel',
    targetRatePerSec: 0.5,
    allowMallAdoption: true,
  });
  assert.equal(resMall.strategy, 'adopt_tap');
});

test('CapytorioFactoryLibrary: resolveOrExpandLabArray adopts, expands in-place, and synthesizes without duplicate Lab wings', () => {
  const engine = createCleanEngine(551122);
  const policy = resolveBayGenerationPolicy(engine);

  // Blank map -> synthesize_new_bay
  const rBlank = resolveOrExpandLabArray(engine, 4);
  assert.equal(rBlank.strategy, 'synthesize_new_bay');
  assert.ok(rBlank.synthesizedBay !== null);
  assert.equal(rBlank.addedLabCount, 4);

  // Place a live 2-Lab bay with generous open runway
  const labPlan = synthesizeLabArrayBay(2, policy);
  const area = findClearArea(engine, 24, 12, 20, -18);
  const inst = instantiateTutorialStamp(labPlan.baseStamp, area.gx, area.gz, 0, false);
  stampMachinesIntoEngine(engine, inst.machines);

  // Target <= 2 -> adopt_existing
  const rAdopt = resolveOrExpandLabArray(engine, 2);
  assert.equal(rAdopt.strategy, 'adopt_existing');
  assert.equal(rAdopt.existingLabCount, 2);
  assert.equal(rAdopt.addedLabCount, 0);

  // Target 4 -> expand_in_place (+2 Labs spliced onto tail!)
  const rExpand = resolveOrExpandLabArray(engine, 4);
  assert.equal(
    rExpand.strategy,
    'expand_in_place',
    `Expected Lab bay to expand in-place along open tail, got ${rExpand.strategy}: ${rExpand.reason}`
  );
  assert.equal(rExpand.existingLabCount, 2);
  assert.equal(rExpand.addedLabCount, 2);
  assert.equal(rExpand.expansionStamps.length, 1);
});

test('CapytorioFactoryLibrary: resolveSupplyBatch shares intermediate bays across sequential consumers with zero duplication', () => {
  const engine = createCleanEngine(778899);
  const batch = resolveSupplyBatch(engine, [
    { itemId: 'iron_gear_wheel', targetRatePerSec: 4.0, sharedSupplier: true },
    { itemId: 'automation_science_pack', targetRatePerSec: 1.0 },
  ]);

  assert.equal(batch.results.length, 2);
  assert.equal(batch.results[0].strategy, 'synthesize_new_bay');
  assert.equal(batch.results[1].strategy, 'synthesize_new_bay');
  // Red science consumes 1.0 iron_gear_wheel/s; because batch request #0 already provisioned 4.0/s gears
  // onto the shared bus, request #1 must skip duplicating iron_gear_wheel!
  assert.ok(
    batch.results[1].skippedUpstreamRecipes.includes('iron_gear_wheel'),
    `Expected iron_gear_wheel to be reused instead of duplicated, skipped=${batch.results[1].skippedUpstreamRecipes.join(',')}`
  );
  const gearBays = batch.allSynthesizedBays.filter((b) => b.recipes.includes('iron_gear_wheel'));
  assert.equal(gearBays.length, 1, 'Batch must synthesize at most ONE iron_gear_wheel bay');
});

test('CapytorioFactorySupplyRegistry: estimateRecipeOutputRatePerSec matches Factorio crafting math', () => {
  // iron_gear_wheel: 0.5s craft time, 1 output -> AM1 (0.5 speed) = 1.0/s, AM2 (0.75 speed) = 1.5/s
  assert.equal(estimateRecipeOutputRatePerSec('iron_gear_wheel', 'assembling_machine_1', 1), 1.0);
  assert.equal(estimateRecipeOutputRatePerSec('iron_gear_wheel', 'assembling_machine_2', 2), 3.0);
});

test('CapytorioPlanetBuildHelpers: unified drill drop, pole coverage, machine builder, and belt compression helpers', () => {
  // 3x3 drill drop tiles in all 4 cardinal directions
  assert.deepEqual(getDrillDropTile(10, 20, 3, 0), { gx: 11, gz: 19 });
  assert.deepEqual(getDrillDropTile(10, 20, 3, 1), { gx: 13, gz: 21 });
  assert.deepEqual(getDrillDropTile(10, 20, 3, 2), { gx: 11, gz: 23 });
  assert.deepEqual(getDrillDropTile(10, 20, 3, 3), { gx: 9, gz: 21 });
  // 5x5 big mining drill drop tile facing East
  assert.deepEqual(getDrillDropTile(10, 20, 5, 1), { gx: 15, gz: 22 });

  // Pole node & coverage
  const sub = makePoleNode(0, 0, 'substation');
  assert.equal(sub.maxWire, 18);
  assert.equal(isRectCoveredByPole(sub, { gx: 8, gz: 8, w: 2, h: 2 }), true);
  assert.equal(isRectCoveredByPole(sub, { gx: 20, gz: 20, w: 2, h: 2 }), false);

  // Machine builder maps 'pipe' & 'pole' aliases cleanly to 'chest'
  const pipeBuild = buildPlanetMachine('pipe', 'pipe', 5, 6, 0);
  assert.equal(pipeBuild.machineType, 'chest');
  assert.equal(pipeBuild.toolId, 'pipe');

  // Belt run compression respects minCompressPathLength
  const straightPath = Array.from({ length: 20 }, (_, i) => ({ gx: i, gz: 0 }));
  const zappyBuilds = convertBeltRouteToBuilds(
    straightPath,
    [],
    'express_transport_belt',
    'express_underground_belt',
    undefined,
    true,
    16
  );
  assert.ok(
    zappyBuilds.some((b) => b.machineType === 'tunnel'),
    '20-tile straight belt with minCompressPathLength=16 should compress interior run into underground belts'
  );
  const lavaBuilds = convertBeltRouteToBuilds(
    straightPath,
    [],
    'express_transport_belt',
    'express_underground_belt',
    undefined,
    true,
    30
  );
  assert.equal(
    lavaBuilds.some((b) => b.machineType === 'tunnel'),
    false,
    '20-tile straight belt with minCompressPathLength=30 should stay surface belts'
  );
});

test('Penguin T-6: reconstructPenguinCameFromPath terminates safely on cyclic or overly long cameFrom graphs', () => {
  // Valid 3-step path: (0,0) -> (1,0) -> (2,0)
  const validMap = new Map<string, PenguinCameFromEntry>([
    [tileKey(1, 0), { prev: { gx: 0, gz: 0 } }],
    [tileKey(2, 0), { prev: { gx: 1, gz: 0 } }],
  ]);
  const okPath = reconstructPenguinCameFromPath(tileKey(0, 0), { gx: 2, gz: 0 }, validMap, 100);
  assert.ok(okPath !== null);
  assert.equal(okPath.length, 3);
  assert.deepEqual(okPath[0].coord, { gx: 0, gz: 0 });
  assert.deepEqual(okPath[2].coord, { gx: 2, gz: 0 });

  // Cyclic graph: (1,0) <-> (2,0) must return null immediately without hanging!
  const cyclicMap = new Map<string, PenguinCameFromEntry>([
    [tileKey(2, 0), { prev: { gx: 1, gz: 0 } }],
    [tileKey(1, 0), { prev: { gx: 2, gz: 0 } }],
  ]);
  assert.equal(
    reconstructPenguinCameFromPath(tileKey(0, 0), { gx: 2, gz: 0 }, cyclicMap, 1000),
    null,
    'Cyclic cameFrom map must return null cleanly'
  );

  // Exceeding maxSteps must return null cleanly
  assert.equal(
    reconstructPenguinCameFromPath(tileKey(0, 0), { gx: 2, gz: 0 }, validMap, 2),
    null,
    'Path exceeding maxSteps must return null cleanly'
  );
});

test('NEW-6: TutorialBeltOrangeCleaner fast-skips machine scans after clean baseline when beltOrangeCount is 0', () => {
  const engine = createCleanEngine(991122);
  const spot = findClearArea(engine, 6, 4, 10, 10);
  engine.placeMachine('transport_belt', spot.gx, spot.gz, 1);
  assert.equal(engine.beltOrangeCount, 0);

  const cleaner = new TutorialBeltOrangeCleaner(engine);
  // First step runs baseline scan -> confirms zero oranges & enables O(1) fast-skip
  const busy1 = cleaner.step(spot.gx, spot.gz, 4, 1.0, true, { ensureHeroNear: () => true });
  assert.equal(busy1, false);

  // Instrument engine.getBeltLikeMachines() & machines.values() to verify zero scans occur on subsequent clean ticks
  let scanCount = 0;
  const origValues = engine.machines.values.bind(engine.machines);
  engine.machines.values = (() => {
    scanCount++;
    return origValues();
  }) as typeof engine.machines.values;
  const origBeltLikes = engine.getBeltLikeMachines.bind(engine);
  engine.getBeltLikeMachines = (() => {
    scanCount++;
    return origBeltLikes();
  }) as typeof engine.getBeltLikeMachines;

  for (let i = 0; i < 20; i++) {
    cleaner.step(spot.gx, spot.gz, 4, 1.0, true, { ensureHeroNear: () => true });
  }
  assert.equal(scanCount, 0, 'Clean factory must incur 0 belt scans after baseline');

  // Once an orange lands on a belt (beltOrangeCount > 0), cleaner immediately resumes scanning & clears it!
  const b = engine.getMachineAt(spot.gx, spot.gz)!;
  b.beltItems.push({ item: 'orange', lane: 0, progress: 0.5 });
  engine.markBeltTileExternallyMutated(b);
  assert.ok(engine.beltOrangeCount >= 1);

  cleaner.step(spot.gx, spot.gz, 4, 1.0, true, { ensureHeroNear: () => true });
  assert.ok(scanCount >= 1, 'Cleaner must resume scanning immediately when beltOrangeCount > 0');
  assert.equal(b.beltItems.length, 0, 'Orange must be scooped off belt within reach');

  // External removal (e.g. player/dog pickup) leaving stale beltOrangeCount > 0 must self-heal back to O(1) fast-skip
  engine.beltOrangeCount = 2;
  cleaner.step(spot.gx, spot.gz, 4, 1.0, true, { ensureHeroNear: () => true });
  assert.equal(engine.beltOrangeCount, 0, 'Global scan with zero oranges must heal stale beltOrangeCount to 0');
  const scansAfterHeal = scanCount;
  for (let i = 0; i < 10; i++) {
    cleaner.step(spot.gx, spot.gz, 4, 1.0, true, { ensureHeroNear: () => true });
  }
  assert.equal(scanCount, scansAfterHeal, 'O(1) fast-skip must re-enable automatically after beltOrangeCount heals');
});

test('CapytorioFactoryLibrary: resolveSupplyBatch with sharedSupplier adopts live bay without duplicating it for downstream consumers', () => {
  const engine = createCleanEngine(424299);
  const policy = resolveBayGenerationPolicy(engine);
  const gearBayPlan = synthesizeDualRowMirroredBay({
    recipeId: 'iron_gear_wheel',
    outputItemId: 'iron_gear_wheel',
    solidInputs: [{ itemId: 'iron_plate', ratePerSec: 8.0 }],
    outputRatePerSec: 4.0,
    machineCount: 4,
    policy,
  });
  const area = findClearArea(engine, 24, 12, 18, -14);
  const inst = instantiateTutorialStamp(gearBayPlan.baseStamp, area.gx, area.gz, 0, false);
  const placed = stampMachinesIntoEngine(engine, inst.machines);
  assert.ok(placed >= 12, `Expected live gear bay placed, got ${placed}`);

  const batch = resolveSupplyBatch(engine, [
    { itemId: 'iron_gear_wheel', targetRatePerSec: 4.0, sharedSupplier: true },
    { itemId: 'automation_science_pack', targetRatePerSec: 1.0 },
  ]);

  assert.equal(batch.results.length, 2);
  assert.equal(batch.results[0].strategy, 'adopt_tap', 'Live 4.0/s gear bay should be adopted as sharedSupplier');
  assert.equal(batch.results[1].strategy, 'synthesize_new_bay', 'Red Science should synthesize its own bay');
  assert.equal(
    batch.results[1].synthesizedBays.some((b) => b.outputItems.includes('iron_gear_wheel')),
    false,
    'Adopted sharedSupplier gear surplus must remain visible to Red Science so zero duplicate gear bays are built'
  );
  assert.ok(
    batch.results[1].skippedUpstreamRecipes.includes('iron_gear_wheel'),
    'Red Science DAG must prune iron_gear_wheel when live adopted sharedSupplier covers it'
  );
});


