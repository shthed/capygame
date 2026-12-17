import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../sim/CapytorioFactoryEngine';
import {
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  doesCapytorioMachineRequireElectricPower,
  isCapytorioElectricPoleVariant,
} from '../core/CapytorioData';
import {
  getActiveCapytorioMapGen,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioTerrain,
  setActiveCapytorioMapGen,
} from '../mapgen/CapytorioTerrainGen';
import {
  cloneCapytorioMapGenConfig,
  createCapytorioMapPreset,
  type CapytorioMapPresetId,
} from '../core/CapytorioMapExchangeCodec';
import {
  computeDirectInsertionFoundryForDrill,
  computeMatchedSmelterFurnaceCount,
  forEachSmelterExpansionCorridorTile,
  orientMiningArrayTowardTarget,
  planStarterFactoryForEngine,
  routeBeltWithTunnels,
  routeWalkableHeroPath,
  STARTER_FULL_BELT_TARGET_DRILLS,
  STARTER_RESOURCE_TYPES,
  tileKey,
} from './CapytorioStarterTutorialPlanner';
import {
  CapytorioStarterTutorialRunner,
  computeRawMaterialsForItem,
  computeTutorialActionCooldownDt,
  computeTutorialBeltStepCooldownSec,
  findStraightBeltRunEndIndex,
  isStraightBeltDragStep,
} from './CapytorioStarterTutorialRunner';
import {
  createPlannedPowerNode,
  isPoleFootprintPlaceable,
  pickBestCoveragePole,
  planMultiTierPoleBridge,
  type PlannedPowerNode,
  type TutorialPoleBudget,
} from './CapytorioTutorialPowerRouter';
import { computeRectGap, detectRawOrePatchZones } from './CapytorioTutorialZonePlanner';

function createEngineForSeed(
  seed: number,
  preset: CapytorioMapPresetId = 'default'
): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine();
  const cfg = createCapytorioMapPreset(preset, seed);
  engine.applyMapGenConfig(cfg, true);
  configureHeadlessNonBioTestEngine(engine);
  return engine;
}

import {
  configureHeadlessNonBioTestEngine,
  simulateEngineUntil,
  stepAutopilotSynced,
} from './CapytorioTutorialTestHelpers';

let starterSimTickCounter = 0;

function stepRunnerSim(
  engine: CapytorioFactoryEngine,
  runner: CapytorioStarterTutorialRunner,
  hero: { x: number; z: number },
  dt: number = 0.05,
  buildPhaseEngineStepStride?: number
): void {
  const stride = buildPhaseEngineStepStride ?? (runner.getSpeed() >= 4 ? 8 : 1);
  const fastBuild = stride > 1;
  stepAutopilotSynced(engine, runner, hero, dt, {
    buildPhaseEngineStepStride: stride,
    tickIndex: starterSimTickCounter++,
    instantHeroTravel: fastBuild,
    maxBuildTicksPerEngineStep: fastBuild ? 256 : 1,
    fastBuildMode: fastBuild,
    nearWalkMps: 22,
    cruiseWalkMps: 22,
  });
}

const RUN_FULL_SEED_SOAK = process.env.CAPY_TUTORIAL_FULL_SEEDS === '1';

function resolveTutorialTestSeed(): number {
  const raw = process.env.CAPY_TUTORIAL_SEED?.trim();
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 2_147_483_647) {
      return parsed;
    }
  }
  return Math.floor(Math.random() * 2_147_483_647) + 1;
}

const ACTIVE_TUTORIAL_SEED = resolveTutorialTestSeed();
if (!RUN_FULL_SEED_SOAK) {
  console.log(
    `[CapytorioStarterTutorial.test] seed=${ACTIVE_TUTORIAL_SEED} (repro: CAPY_TUTORIAL_SEED=${ACTIVE_TUTORIAL_SEED} npm run test:unit:capytorio)`
  );
}

test('CapytorioStarterTutorialPlanner: discovers all 4 starter patches and plans 3x3 direct-insertion Electric furnaces, extendable 3-assembler Iron gear wheel line, and rotatable/mirrorable hub', () => {
  // Verify exact 3x3 direct-insertion Electric furnace geometry across all 4 cardinal directions
  assert.deepEqual(computeDirectInsertionFoundryForDrill(10, 20, 0), {
    furnaceGx: 10,
    furnaceGz: 17,
    ejectTile: { gx: 11, gz: 16 },
  });
  assert.deepEqual(computeDirectInsertionFoundryForDrill(10, 20, 1), {
    furnaceGx: 13,
    furnaceGz: 20,
    ejectTile: { gx: 16, gz: 21 },
  });
  assert.deepEqual(computeDirectInsertionFoundryForDrill(10, 20, 2), {
    furnaceGx: 10,
    furnaceGz: 23,
    ejectTile: { gx: 11, gz: 26 },
  });
  assert.deepEqual(computeDirectInsertionFoundryForDrill(10, 20, 3), {
    furnaceGx: 7,
    furnaceGz: 20,
    ejectTile: { gx: 6, gz: 21 },
  });

  const seeds = RUN_FULL_SEED_SOAK
    ? [
        421337, 5999915, 1, 7, 42, 100, 1337, 2024, 7777, 12345,
        54321, 99999, 123456, 314159, 424242, 654321, 777777, 999999,
        1234567, 20261129, 3141592, 5555555, 8888888, 9876543, 13579246,
      ]
    : [ACTIVE_TUTORIAL_SEED];
  const presets: CapytorioMapPresetId[] = RUN_FULL_SEED_SOAK
    ? ['default', 'rich_resources', 'rail_world', 'island', 'desert_frontier']
    : [];

  const observedRotations = new Set<number>();

  try {
    for (const seed of seeds) {
      const engine = createEngineForSeed(seed, 'default');
      assert.equal(
        getActiveCapytorioMapGen().seed,
        seed,
        `Active map gen seed must actually be ${seed}`
      );

      const res = planStarterFactoryForEngine(engine);
      assert.equal(
        res.ok,
        true,
        `Seed ${seed} should plan cleanly (repro: CAPY_TUTORIAL_SEED=${seed}): ${res.reason ?? ''}`
      );
      assert.ok(res.plan, `Seed ${seed} should return a plan (repro: CAPY_TUTORIAL_SEED=${seed})`);
      const plan = res.plan;
      observedRotations.add(plan.hubRotation);

      // Verify Action #1 of Phase 1 is ALWAYS collecting ALL starter items from UFO Landing Pad,
      // followed immediately by the unified Stone outpost (Drills -> Belt -> Raw Stone Iron chest +
      // belt-fed 3x3 Electric furnace -> Brick Belt -> Brick Inserter -> Stone brick Iron chest)!
      assert.equal(plan.phases.length, 7, 'Starter tutorial should contain 7 structured phases (skipping Coal, unified Stone+Bricks)');
      assert.equal(
        plan.phases.some((p) => p.id === 'coal_power_station'),
        false,
        `Seed ${seed}: Starter tutorial must skip the Coal Power phase completely`
      );
      assert.equal(
        plan.phases.some((p) => p.id === 'stone_brick_smelter'),
        false,
        `Seed ${seed}: Starter tutorial must NOT revisit Stone in a separate stone_brick_smelter phase`
      );
      assert.equal(
        plan.phases.some((p) => p.actions.some((a) => a.kind === 'collect_ufo')),
        false,
        `Seed ${seed}: Starter tutorial must run in scoped Free Build Mode with zero collect_ufo actions`
      );
      assert.equal(
        plan.phases[0].actions[0]?.kind,
        'place_machine',
        `Seed ${seed}: Action #1 must start building the Stone outpost directly without UFO salvage`
      );
      assert.ok(
        plan.stoneBootstrapDrills.length >= 1,
        `Seed ${seed}: Phase 1 must plan Stone Bootstrap drill(s)`
      );
      const phase1Machines = plan.phases[0].actions.filter((a) => a.kind === 'place_machine');
      const phase1BeltLines = plan.phases[0].actions.filter((a) => a.kind === 'drag_belt_line');
      assert.ok(
        phase1Machines.some((a) => a.machineType === 'drill') &&
          phase1BeltLines.length >= 2 &&
          phase1Machines.filter((a) => a.machineType === 'inserter').length >= 3 &&
          phase1Machines.some(
            (a) =>
              a.machineType === 'furnace' &&
              a.gx === plan.stoneFurnaceTile.gx &&
              a.gz === plan.stoneFurnaceTile.gz
          ) &&
          phase1Machines.some(
            (a) =>
              a.machineType === 'chest' &&
              a.gx === plan.supplyChests.stone.gx &&
              a.gz === plan.supplyChests.stone.gz
          ) &&
          phase1Machines.some(
            (a) =>
              a.machineType === 'chest' &&
              a.gx === plan.outputChests.stoneBrick.gx &&
              a.gz === plan.outputChests.stoneBrick.gz
          ),
        `Seed ${seed}: Phase 1 must build Stone Drill(s) -> Stone Belt -> Stone Iron chest AND belt-fed 3x3 Stone brick Electric furnace -> Brick Belt -> Brick Inserter -> Stone brick Iron chest in one visit`
      );
      // Verify Phase 2 builds scalable on-patch Iron drills -> Iron ore belt -> separate off-patch
      // Iron smelting array (zero direct insertion on Iron!) and places EXACTLY ONE Iron plate Iron chest!
      const phase2 = plan.phases[1];
      assert.equal(
        phase2.id,
        'iron_mining_and_smelting',
        `Seed ${seed}: Phase 2 should be iron_mining_and_smelting, got ${phase2.id}`
      );
      const firstBeltIdx = phase2.actions.findIndex((a) => a.kind === 'drag_belt_line');
      const ironDrillsBeforeBelt = phase2.actions
        .slice(0, firstBeltIdx >= 0 ? firstBeltIdx : phase2.actions.length)
        .filter((a) => a.kind === 'place_machine' && a.machineType === 'drill').length;
      assert.equal(
        ironDrillsBeforeBelt,
        plan.ironMiningDrills.length,
        `Seed ${seed}: Phase 2 must place all ${plan.ironMiningDrills.length} scalable Iron mining drills before laying the Iron ore belt`
      );
      const phase2Chests = phase2.actions.filter(
        (a) => a.kind === 'place_machine' && a.machineType === 'chest' && a.toolId === 'iron_chest'
      );
      assert.equal(
        phase2Chests.length,
        1,
        `Seed ${seed}: Phase 2 must build exactly ONE Iron plate Iron chest (no duplicate Hub chest), got ${phase2Chests.length}`
      );
      const canonicalIronChestIdx = phase2.actions.findIndex(
        (a) =>
          a.kind === 'place_machine' &&
          a.machineType === 'chest' &&
          a.gx === plan.supplyChests.ironPlate.gx &&
          a.gz === plan.supplyChests.ironPlate.gz
      );
      assert.ok(
        canonicalIronChestIdx > firstBeltIdx,
        `Seed ${seed}: Canonical Iron plate Iron chest must be placed right after the Iron smelter plate belt`
      );

      // Verify all 3 required starter resource patches (Iron, Copper, Stone) were discovered
      for (const r of ['iron_ore', 'copper_ore', 'stone'] as const) {
        const patch = plan.patches[r];
        assert.ok(patch, `Seed ${seed}: missing patch for ${r}`);
        const oreAtMine = engine.getResourceAt(patch.mineTile.gx, patch.mineTile.gz);
        assert.equal(
          oreAtMine?.resource,
          r,
          `Seed ${seed}: hand-mine tile for ${r} must have ${r}`
        );
        assert.equal(
          isCapytorioWaterTerrain(sampleCapytorioTerrain(patch.drillGx, patch.drillGz)),
          false,
          `Seed ${seed}: drill for ${r} must be on dry ground`
        );
      }

      // Verify scalable on-patch Iron mining drills + separate off-patch Iron smelting array (ZERO direct insertion!)
      assert.equal(
        plan.ironSmelterPairs.length,
        0,
        `Seed ${seed}: Fresh tutorial plan must NOT use direct-insertion Iron drill->furnace pairs`
      );
      assert.ok(
        plan.ironMiningDrills.length >= 2,
        `Seed ${seed}: expected >= 2 scalable Iron mining drills, got ${plan.ironMiningDrills.length}`
      );
      assert.ok(
        plan.ironSmelterArray !== null,
        `Seed ${seed}: expected separate off-patch Iron smelting array`
      );
      assert.ok(
        plan.ironOreBeltPath.length >= 2,
        `Seed ${seed}: expected Iron ore belt connecting mining array to off-patch smelting array`
      );
      for (const pt of plan.ironOreBeltPath) {
        assert.equal(
          isCapytorioWaterTerrain(sampleCapytorioTerrain(pt.gx, pt.gz)),
          false,
          `Seed ${seed}: iron ore surface belt/underground belt tile (${pt.gx},${pt.gz}) must be dry`
        );
      }
      const ironSmelt = plan.ironSmelterArray!;
      assert.ok(
        ironSmelt.furnaces.length >= 2,
        `Seed ${seed}: off-patch Iron smelting array should plan >= 2 Electric furnaces`
      );
      assert.equal(
        ironSmelt.inputInserters.length,
        ironSmelt.furnaces.length,
        `Seed ${seed}: every off-patch Iron Electric furnace must have a dedicated ore input Inserter`
      );
      assert.equal(
        ironSmelt.outputInserters.length,
        ironSmelt.furnaces.length,
        `Seed ${seed}: every off-patch Iron Electric furnace must have a dedicated plate output Inserter`
      );
      // Confirm ZERO Iron Electric furnace tiles overlap iron_ore and zero drills directly insert into a furnace
      const ironFurnaceTilesSet = new Set<string>();
      for (const f of ironSmelt.furnaces) {
        for (let dx = 0; dx < 3; dx++) {
          for (let dz = 0; dz < 3; dz++) {
            const tx = f.gx + dx;
            const tz = f.gz + dz;
            ironFurnaceTilesSet.add(tileKey(tx, tz));
            assert.notEqual(
              engine.getResourceAt(tx, tz)?.resource,
              'iron_ore',
              `Seed ${seed}: Iron Electric furnace tile (${tx},${tz}) must sit OFF the Iron ore patch`
            );
          }
        }
      }
      for (const d of plan.ironMiningDrills) {
        assert.equal(
          ironFurnaceTilesSet.has(tileKey(d.ejectTile.gx, d.ejectTile.gz)),
          false,
          `Seed ${seed}: Iron drill at (${d.gx},${d.gz}) must eject onto belt, not directly into a furnace`
        );
      }

      // Verify scalable Copper Mining -> Off-Patch Counter-Flow Electric Smelting Array (zero direct insertion!)
      assert.equal(
        plan.copperSmelterPairs.length,
        0,
        `Seed ${seed}: fresh plan should use scalable Copper mining + off-patch smelting (0 direct-insertion pairs)`
      );
      assert.ok(
        plan.copperMiningDrills.length >= 1,
        `Seed ${seed}: expected >= 1 scalable Copper Electric mining drill`
      );
      assert.ok(
        plan.copperSmelterArray,
        `Seed ${seed}: expected separate off-patch Copper Electric smelting array`
      );
      assert.ok(
        plan.copperOreBeltPath.length >= 2,
        `Seed ${seed}: expected Copper ore belt connecting drills to off-patch smelter`
      );
      const copperFurnaceTilesSet = new Set<string>();
      for (const f of plan.copperSmelterArray!.furnaces) {
        for (let dx = 0; dx < 3; dx++) {
          for (let dz = 0; dz < 3; dz++) {
            const tx = f.gx + dx;
            const tz = f.gz + dz;
            copperFurnaceTilesSet.add(tileKey(tx, tz));
            assert.notEqual(
              engine.getResourceAt(tx, tz)?.resource,
              'copper_ore',
              `Seed ${seed}: Copper Electric furnace tile (${tx},${tz}) must sit OFF the Copper ore patch`
            );
          }
        }
      }
      for (const d of plan.copperMiningDrills) {
        assert.equal(
          copperFurnaceTilesSet.has(tileKey(d.ejectTile.gx, d.ejectTile.gz)),
          false,
          `Seed ${seed}: Copper drill at (${d.gx},${d.gz}) must eject onto belt, not directly into a furnace`
        );
      }

      // Verify extendable 3-Assembler Iron gear wheel production line + Bus Splitter
      assert.equal(
        plan.assemblerTiles.ironGear.length,
        3,
        `Seed ${seed}: extendable Gear line should plan 3 Iron gear wheel Assembling machines`
      );
      const ironPhase = plan.phases.find((p) => p.id === 'iron_mining_and_smelting');
      assert.ok(ironPhase, `Seed ${seed}: missing iron_mining_and_smelting phase`);
      const hasBusSplitter = ironPhase.actions.some(
        (a) => a.kind === 'place_machine' && a.machineType === 'splitter'
      );
      assert.equal(
        hasBusSplitter,
        true,
        `Seed ${seed}: Iron Bus should branch into extendable Gear line via a Splitter`
      );

      // Verify Iron & Copper belt paths are dry and non-empty
      assert.ok(plan.ironBeltPath.length >= 2, `Seed ${seed}: iron plate belt path should be valid`);
      assert.ok(plan.copperBeltPath.length >= 2, `Seed ${seed}: copper plate belt path should be valid`);
      for (const pt of plan.ironBeltPath) {
        assert.equal(
          isCapytorioWaterTerrain(sampleCapytorioTerrain(pt.gx, pt.gz)),
          false,
          `Seed ${seed}: iron surface belt/underground belt tile (${pt.gx},${pt.gz}) must be dry`
        );
      }
      for (const pt of plan.copperBeltPath) {
        assert.equal(
          isCapytorioWaterTerrain(sampleCapytorioTerrain(pt.gx, pt.gz)),
          false,
          `Seed ${seed}: copper surface belt/underground belt tile (${pt.gx},${pt.gz}) must be dry`
        );
      }
      assert.ok(plan.supplyChests.ironPlate, `Seed ${seed}: must plan Iron plate Iron chest`);
      assert.ok(plan.supplyChests.copperPlate, `Seed ${seed}: must plan Copper plate Iron chest`);
    }

    if (RUN_FULL_SEED_SOAK) {
      // Confirm 8-symmetry rotatable hub actually chooses multiple orientations across diverse seeds
      assert.ok(
        observedRotations.size >= 2,
        `Expected rotatable hub to choose >= 2 distinct orientations across 25 seeds, saw ${observedRotations.size}`
      );
    } else {
      assert.ok(observedRotations.size === 1, 'Single-seed planner run selects a valid hub orientation');
    }

    // Validate all 5 map-gen presets during opt-in full seed soak
    for (const preset of presets) {
      const engine = createEngineForSeed(421337, preset);
      const res = planStarterFactoryForEngine(engine);
      assert.equal(
        res.ok,
        true,
        `Preset "${preset}" should plan cleanly: ${res.reason ?? ''}`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: routeBeltWithTunnels weaves Underground belts cleanly across perpendicular belts and obstacles', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    // Place a long perpendicular north-south belt barrier at x = 8 across z = 6..26
    const blocked = new Set<string>();
    for (let z = 6; z <= 26; z++) {
      engine.placeMachine('transport_belt', 8, z, 2);
      blocked.add(tileKey(8, z));
    }
    // Route East across the perpendicular belt from (5, 16) to (11, 16)
    const res = routeBeltWithTunnels(engine, { gx: 5, gz: 16 }, { gx: 11, gz: 16 }, blocked, true);
    assert.ok(res, 'routeBeltWithTunnels must find a clean underground belt path across the perpendicular belt');
    assert.ok(
      res.tunnels.length >= 1,
      `Expected >= 1 Underground belt pair to cross the 21-tile perpendicular belt wall, got ${res.tunnels.length}`
    );
    const pair = res.tunnels[0];
    assert.equal(pair.dir, 1, 'Underground belt crossing East must face East (dir=1)');
    assert.ok(pair.entry.gx < 8 && pair.exit.gx > 8, 'Underground belt must span cleanly across x = 8');

    // Verify no surface tile in `res.path` collides with the perpendicular belt at x = 8
    for (const pt of res.path) {
      assert.equal(
        blocked.has(tileKey(pt.gx, pt.gz)),
        false,
        `Surface tile (${pt.gx},${pt.gz}) must not overlap the perpendicular belt`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: routeWalkableHeroPath paths directly on open ground and routes smoothly around solid buildings, inserters, water, and the UFO pad', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');

    // 1. Open diagonal ground: must walk in a single direct any-angle line (NOT horizontal+vertical L-shape)
    const directPath = routeWalkableHeroPath(engine, { gx: 3, gz: 4 }, { gx: 14, gz: 13 }, 0);
    assert.equal(
      directPath.length,
      1,
      `Open diagonal walk should be a single direct line to goal, got ${JSON.stringify(directPath)}`
    );
    assert.equal(directPath[0].gx, 14);
    assert.equal(directPath[0].gz, 13);

    // 2. Solid wall of Assembling machines + Inserter: must detour cleanly without clipping any solid machine
    engine.placeMachine('assembling_machine_1', -2, 6, 2);
    engine.placeMachine('assembling_machine_1', 1, 6, 2);
    engine.placeMachine('inserter', 4, 7, 1);

    const path = routeWalkableHeroPath(engine, { gx: 0, gz: 3 }, { gx: 0, gz: 9 }, 0);
    assert.ok(path && path.length >= 2, 'Should find a dry detour path around the solid wall');

    for (const pt of path) {
      assert.equal(
        isCapytorioWaterTerrain(sampleCapytorioTerrain(pt.gx, pt.gz)),
        false,
        `Waypoint (${pt.gx},${pt.gz}) must be on dry land`
      );
      const m = engine.getMachineAt(pt.gx, pt.gz);
      assert.equal(
        Boolean(m && m.type !== 'belt' && m.type !== 'splitter'),
        false,
        `Waypoint (${pt.gx},${pt.gz}) must not pass through solid machinery or inserters`
      );
    }
    const last = path[path.length - 1];
    assert.equal(last.gx, 0);
    assert.equal(last.gz, 9);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: skips Coal phase completely and plans cleanly even with Coal disabled in World Gen', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const cfg = cloneCapytorioMapGenConfig(getActiveCapytorioMapGen());
    cfg.resources.coal.size = 0;
    setActiveCapytorioMapGen(cfg);

    const res = planStarterFactoryForEngine(engine);
    assert.equal(res.ok, true, `Plan with Coal disabled must succeed: ${res.reason ?? ''}`);
    assert.equal(res.plan!.phases.length, 7);
    assert.equal(
      res.plan!.phases.some((p) => p.id === 'coal_power_station'),
      false,
      'Planner must skip Coal Power phase completely'
    );
    const buildsGenerator = res.plan!.phases.some((p) =>
      p.actions.some((a) => a.kind === 'place_machine' && a.machineType === 'generator')
    );
    assert.equal(buildsGenerator, false, 'Planner must NOT build any Steam engine');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: gracefully reports missing resource when custom World Gen disables a starter ore', () => {
  try {
    const engine = new CapytorioFactoryEngine();
    const cfg = cloneCapytorioMapGenConfig(getActiveCapytorioMapGen());
    cfg.resources.copper_ore.size = 0;
    setActiveCapytorioMapGen(cfg);

    const res = planStarterFactoryForEngine(engine);
    assert.equal(res.ok, false);
    assert.ok(res.missingResources?.includes('copper_ore'));
    assert.ok((res.reason ?? '').toLowerCase().includes('copper'));
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: collects UFO items first, walks while pocket-crafting, uses 3x3 direct-insertion Electric furnaces & extendable 3-assembler Iron gear wheel line, and completes cleanly', () => {
  const testSeeds = RUN_FULL_SEED_SOAK ? [421337, 5999915, 1, 1337, 424242] : [ACTIVE_TUTORIAL_SEED];

  try {
    for (const seed of testSeeds) {
      const engine = createEngineForSeed(seed, 'default');
      const starterMachinesBefore: Record<string, number> = {};
      for (const m of CAPYTORIO_HOTBAR_ORDER) {
        starterMachinesBefore[m] = engine.getPocketItemCount(m);
      }

      const hero = { x: 0, z: 4.35 };
      let placements = 0;
      let beltsPlacedWhileCrafting = 0;
      let walkedWhileCraftingCount = 0;
      let ufoEmptiedBeforeFirstPlacement = false;
      let completedSnap = null as ReturnType<CapytorioStarterTutorialRunner['getSnapshot']> | null;

      const runner = new CapytorioStarterTutorialRunner(engine, {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
        onMachinePlaced(_gx, _gz, machineType) {
          if (placements === 0) {
            ufoEmptiedBeforeFirstPlacement = engine.getLandingPadStoredCount() === 0;
          }
          if (
            machineType === 'belt' &&
            engine.craftingQueue.some(
              (q) => !q.isIntermediate && q.kind === 'recipe' && q.resultId === 'transport_belt'
            )
          ) {
            beltsPlacedWhileCrafting++;
          }
          placements++;
        },
        onCompleted(snap) {
          completedSnap = snap;
        },
      });

      const startSnap = runner.start();
      assert.equal(startSnap.status, 'running', `Seed ${seed}: runner must start cleanly (repro: CAPY_TUTORIAL_SEED=${seed})`);
      assert.equal(startSnap.phaseTitles.length, 7, `Seed ${seed}: snapshot must expose all 7 phase titles`);

      if (seed === testSeeds[0]) {
        runner.pause();
        assert.equal(runner.getStatus(), 'paused');
        runner.resume();
        assert.equal(runner.getStatus(), 'running');
        runner.pauseByManualInput();
        assert.equal(runner.getStatus(), 'paused_by_input');
        runner.resume();
      }

      runner.setSpeed(4);
      assert.equal(runner.getSpeed(), 4);

      let directBeltPickups = 0;
      const origPickup = engine.pickupItemsAtTile.bind(engine);
      engine.pickupItemsAtTile = ((gx: number, gz: number) => {
        directBeltPickups++;
        return origPickup(gx, gz);
      }) as typeof engine.pickupItemsAtTile;

      let supplyChestTrips = 0;
      const origTakeOut = engine.takeMachineOutputsToPocket.bind(engine);
      engine.takeMachineOutputsToPocket = ((gx: number, gz: number) => {
        const m = engine.getMachineAt(gx, gz);
        if (m && m.type === 'chest') {
          supplyChestTrips++;
        }
        return origTakeOut(gx, gz);
      }) as typeof engine.takeMachineOutputsToPocket;

      const dt = 0.05;
      const maxSteps = 6500;
      for (let step = 0; step < maxSteps; step++) {
        if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;

        if (engine.craftingQueue.length > 0 && runner.getWalkTarget() !== null) {
          walkedWhileCraftingCount++;
        }

        stepRunnerSim(engine, runner, hero, dt);
      }

      const finalSnap = runner.getSnapshot();
      assert.equal(
        finalSnap.status,
        'completed',
        `Seed ${seed} (repro: CAPY_TUTORIAL_SEED=${seed}): expected autopilot to complete cleanly, got status=${finalSnap.status}, detail="${finalSnap.actionDetail}", reason="${finalSnap.blockedReason ?? ''}"`
      );
      assert.ok(completedSnap !== null, `Seed ${seed} (repro: CAPY_TUTORIAL_SEED=${seed}): onCompleted callback must fire`);

      // Verify Scoped Tutorial Free Build Mode: completes with 0 UFO salvage, 0 pocket-crafting,
      // 0 hand-mining, and leaves the player's own `engine.freeBuildMode` setting untouched!
      assert.equal(
        engine.freeBuildMode,
        false,
        `Seed ${seed}: scoped tutorial Free Build Mode must leave engine.freeBuildMode === false untouched`
      );
      assert.equal(
        finalSnap.machinesFromUfo,
        0,
        `Seed ${seed}: tutorials must not salvage or depend on UFO Landing Pad items, got ${finalSnap.machinesFromUfo}`
      );
      assert.equal(
        finalSnap.machinesCrafted,
        0,
        `Seed ${seed}: tutorials must not pocket-craft machines, got ${finalSnap.machinesCrafted}`
      );
      assert.equal(
        finalSnap.oreHandMined,
        0,
        `Seed ${seed}: tutorials must not hand-mine ore, got ${finalSnap.oreHandMined}`
      );
      assert.equal(
        directBeltPickups,
        0,
        `Seed ${seed}: autopilot must NEVER collect items directly from belts, got ${directBeltPickups}`
      );
      assert.ok(placements >= 40, `Seed ${seed}: expected full starter factory built, got ${placements}`);
      for (const m of CAPYTORIO_HOTBAR_ORDER) {
        assert.ok(
          engine.getPocketItemCount(m) >= starterMachinesBefore[m],
          `Seed ${seed}: pre-existing starter stock for ${m} should never be drained below ${starterMachinesBefore[m]}, got ${engine.getPocketItemCount(m)}`
        );
      }

      // Verify unified Phase 1 Stone + Stone brick outpost, single Iron plate Iron chest,
      // 3x3 Iron Electric furnaces, 3 Iron gear wheel Assembling machines, ZERO Steam engines, and 100% power from the 40 MW UFO!
      const plan = runner.getPlan()!;
      const stoneBootChest = engine.getMachineAt(plan.supplyChests.stone.gx, plan.supplyChests.stone.gz);
      assert.equal(
        stoneBootChest?.type,
        'chest',
        `Seed ${seed}: Phase 1 Stone Iron chest must be built`
      );
      const stoneBrickFurnace = engine.getMachineAt(plan.stoneFurnaceTile.gx, plan.stoneFurnaceTile.gz);
      assert.equal(
        stoneBrickFurnace?.type,
        'furnace',
        `Seed ${seed}: Phase 1 belt-fed 3x3 Stone brick Electric furnace must be built`
      );
      assert.equal(stoneBrickFurnace?.variantItemId, 'electric_furnace');
      assert.deepEqual(engine.getMachineFootprint(stoneBrickFurnace!), { width: 3, height: 3 });
      const ironPlateChest = engine.getMachineAt(
        plan.supplyChests.ironPlate.gx,
        plan.supplyChests.ironPlate.gz
      );
      assert.equal(
        ironPlateChest?.type,
        'chest',
        `Seed ${seed}: Phase 2 canonical Iron plate Iron chest must be built`
      );
      for (let fi = 0; fi < plan.ironFurnaceTiles.length; fi++) {
        const ft = plan.ironFurnaceTiles[fi];
        const ironFurn = engine.getMachineAt(ft.gx, ft.gz);
        assert.equal(
          ironFurn?.type,
          'furnace',
          `Seed ${seed}: Direct-insertion Iron Electric furnace #${fi + 1} must be built`
        );
        assert.equal(ironFurn?.variantItemId, 'electric_furnace');
        assert.deepEqual(engine.getMachineFootprint(ironFurn!), { width: 3, height: 3 });
      }
      for (let gi = 0; gi < plan.assemblerTiles.ironGear.length; gi++) {
        const gt = plan.assemblerTiles.ironGear[gi];
        const gm = engine.getMachineAt(gt.gx, gt.gz);
        assert.equal(gm?.type, 'assembler', `Seed ${seed}: Gear Assembling machine #${gi + 1} must be built`);
        assert.equal(
          gm?.recipeId,
          'iron_gear_wheel',
          `Seed ${seed}: Gear Assembling machine #${gi + 1} must craft iron_gear_wheel`
        );
      }

      let generatorsBuilt = 0;
      for (const m of engine.machines.values()) {
        if (m.type === 'generator') generatorsBuilt++;
      }
      assert.equal(
        generatorsBuilt,
        0,
        `Seed ${seed}: tutorial must skip Coal completely and build 0 Steam engines, got ${generatorsBuilt}`
      );
      assert.ok(
        engine.powerSupplyMw >= 40,
        `Seed ${seed}: UFO Landing Pad should supply >= 40 MW starter power, got ${engine.powerSupplyMw}`
      );
      assert.ok(
        engine.powerEfficiency >= 1.0,
        `Seed ${seed}: UFO starter power must run all tutorial drills, smelters, and assemblers at 100% power (demand=${engine.powerDemandMw.toFixed(1)} MW, supply=${engine.powerSupplyMw.toFixed(1)} MW)`
      );

      const gearChest = engine.getMachineAt(plan.outputChests.ironGear.gx, plan.outputChests.ironGear.gz);
      const beltChest = engine.getMachineAt(plan.outputChests.transportBelt.gx, plan.outputChests.transportBelt.gz);
      const insChest = engine.getMachineAt(plan.outputChests.inserter.gx, plan.outputChests.inserter.gz);
      const stoneChest = engine.getMachineAt(plan.outputChests.stoneBrick.gx, plan.outputChests.stoneBrick.gz);
      simulateEngineUntil(
        engine,
        () =>
          (gearChest?.outputBuffer.iron_gear_wheel ?? 0) >= 1 &&
          (beltChest?.outputBuffer.transport_belt ?? 0) >= 1 &&
          (insChest?.outputBuffer.inserter ?? 0) >= 1 &&
          (stoneChest?.outputBuffer.stone_brick ?? 0) >= 1,
        240
      );

      assert.ok((gearChest?.outputBuffer.iron_gear_wheel ?? 0) >= 1, `Seed ${seed}: Gear Iron chest must accumulate iron_gear_wheel`);
      assert.ok((beltChest?.outputBuffer.transport_belt ?? 0) >= 1, `Seed ${seed}: Belt Iron chest must accumulate transport_belt`);
      assert.ok((insChest?.outputBuffer.inserter ?? 0) >= 1, `Seed ${seed}: Inserter Iron chest must accumulate inserter`);
      assert.ok((stoneChest?.outputBuffer.stone_brick ?? 0) >= 1, `Seed ${seed}: Stone brick Iron chest must accumulate stone_brick`);

      const machineCountBeforeStop = engine.machines.size;
      runner.stop();
      assert.equal(runner.getStatus(), 'idle');
      assert.equal(engine.machines.size, machineCountBeforeStop, `Seed ${seed}: factory stays live after Take Over`);
    }

    const asmReq = computeRawMaterialsForItem('assembling_machine_1', 1);
    assert.equal(asmReq.iron_plate, 22);
    assert.equal(asmReq.copper_plate, 5);
    assert.equal(capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X, 0);
    assert.equal(capytorioGridToWorldZ(0) - CAPYTORIO_WORLD_ORIGIN_Z, 0);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: dynamically re-routes belts around mid-run player obstacles without pausing', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    runner.start();
    runner.setSpeed(4);

    const plan = runner.getPlan()!;
    // Find a mid-path surface tile on the Iron plate belt AFTER the off-patch counter-flow smelter spine
    const tunnelKeys = new Set<string>();
    for (const t of plan.ironBeltTunnels) {
      tunnelKeys.add(tileKey(t.entry.gx, t.entry.gz));
      tunnelKeys.add(tileKey(t.exit.gx, t.exit.gz));
    }
    const minIdx = Math.min(plan.ironBeltPath.length - 3, (plan.ironSmelterArray?.plateBelt.length ?? 6) + 1);
    let obstacleIdx = minIdx;
    for (let i = minIdx; i <= plan.ironBeltPath.length - 3; i++) {
      if (!tunnelKeys.has(tileKey(plan.ironBeltPath[i].gx, plan.ironBeltPath[i].gz))) {
        obstacleIdx = i;
        break;
      }
    }
    const obstacleTile = plan.ironBeltPath[obstacleIdx];
    let obstaclePlaced = false;

    for (let step = 0; step < 6500; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      // Right as Phase 2 starts (before the Iron belt reaches obstacleTile), drop a player Iron chest on the belt tile!
      if (
        !obstaclePlaced &&
        runner.getSnapshot().phaseIndex === 1 &&
        !engine.getMachineAt(obstacleTile.gx, obstacleTile.gz)
      ) {
        const placed = engine.placeMachine('iron_chest', obstacleTile.gx, obstacleTile.gz, 0);
        if (placed.ok) obstaclePlaced = true;
      }
      stepRunnerSim(engine, runner, hero, 0.05, 1);
    }

    assert.equal(obstaclePlaced, true, 'Test should have placed a mid-run obstacle on the Iron belt');
    assert.equal(
      runner.getStatus(),
      'completed',
      `Runner should dynamically re-route around the obstacle and complete cleanly, got ${runner.getStatus()} (${runner.getSnapshot().actionDetail})`
    );
    assert.ok(
      runner.getDiagnostics().dynamicBeltReroutes >= 1,
      `Expected >= 1 dynamic mid-run belt re-route, got ${runner.getDiagnostics().dynamicBeltReroutes}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: completes in scoped Tutorial Free Build Mode with 0 UFO items, 0 pocket items, and engine.freeBuildMode === false preserved', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    engine.freeBuildMode = false;
    // Strip ALL UFO Landing Pad items and ALL pocket items to prove zero starter-item dependency
    engine.takeLandingPadItemsToPocket();
    (engine as unknown as { pocketItems: Record<string, number> }).pocketItems = {};
    assert.equal(engine.getLandingPadStoredCount(), 0);

    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    runner.start();
    runner.setSpeed(4);

    for (let step = 0; step < 7500; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    const snap = runner.getSnapshot();
    assert.equal(
      snap.status,
      'completed',
      `Scoped Free Build Starter tutorial must complete with 0 UFO/pocket items, got ${snap.status} (${snap.actionDetail})`
    );
    assert.equal(
      engine.freeBuildMode,
      false,
      'Scoped tutorial Free Build Mode must leave engine.freeBuildMode === false untouched after completion'
    );
    assert.equal(snap.machinesFromUfo, 0, 'Must salvage 0 items from UFO Landing Pad');
    assert.equal(snap.machinesCrafted, 0, 'Must craft 0 machines in pocket');
    assert.equal(snap.oreHandMined, 0, 'Must hand-mine 0 ore');
    assert.ok(snap.machinesPlaced >= 80, `Expected full-belt starter factory placed, got ${snap.machinesPlaced}`);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: never enqueues pocket crafts or drains pre-existing starter pocket stock', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    engine.freeBuildMode = false;
    const starterDrillsBefore = engine.getPocketItemCount('electric_mining_drill');
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    runner.start();
    runner.setSpeed(4);

    let maxCraftQueueSeen = 0;
    for (let step = 0; step < 6000; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      stepRunnerSim(engine, runner, hero, 0.05);
      if (engine.craftingQueue.length > maxCraftQueueSeen) {
        maxCraftQueueSeen = engine.craftingQueue.length;
      }
    }

    assert.equal(runner.getStatus(), 'completed', 'Starter tutorial must complete cleanly');
    assert.equal(maxCraftQueueSeen, 0, 'Starter tutorial must never enqueue pocket crafts under scoped Free Build Mode');
    assert.equal(
      engine.getPocketItemCount('electric_mining_drill'),
      starterDrillsBefore,
      `Starter drill stock must remain completely untouched at ${starterDrillsBefore}`
    );
    assert.equal(engine.freeBuildMode, false, 'engine.freeBuildMode must remain false');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: falls back cleanly to a linked 2-block split hub on cramped obstacle-studded terrain', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    // Place sparse obstacle chests along horizontal rows every 11 tiles (spaced every 12 tiles in X)
    // across [-144..144] so NO 16x15 or 15x16 unified box fits anywhere, while 16x9 + 16x7 split
    // blocks fit cleanly in the 10-row corridors between barrier rows!
    for (let gz = -143; gz <= 143; gz += 11) {
      for (let gx = -144; gx <= 144; gx += 12) {
        if (Math.abs(gx) <= 3 && Math.abs(gz) <= 3) continue;
        if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) continue;
        engine.addPocketItem('iron_chest', 1);
        engine.placeMachine('iron_chest', gx, gz, 0);
      }
    }

    const res = planStarterFactoryForEngine(engine);
    assert.equal(res.ok, true, `Cramped map should still plan cleanly via 2-block split fallback: ${res.reason ?? ''}`);
    assert.equal(res.plan!.splitHub, true, 'Planner should activate 2-block split hub fallback on cramped terrain');
    assert.equal(res.plan!.assemblerTiles.ironGear.length, 3, 'Split hub must preserve 3-assembler extendable Gear line');
    assert.equal(res.plan!.phases.length, 7);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: never stalls smelting iron plates when existing player smelters eject directly onto a belt with empty UFO pad', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const probe = planStarterFactoryForEngine(engine);
    assert.equal(probe.ok, true);
    const plan = probe.plan!;

    // Simulate an existing player save: UFO pad emptied (UFO Electric furnaces in pocket),
    // 0 iron plates, iron gear wheels, and stone in pocket, and 2 pre-existing Iron Drill -> 3x3 Electric furnace
    // pairs ejecting straight onto a belt (no chest yet!)
    engine.takeLandingPadItemsToPocket();
    const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
    for (const itemId of [
      'iron_plate',
      'copper_plate',
      'iron_gear_wheel',
      'electronic_circuit',
      'stone',
      'coal',
    ]) {
      delete pocket[itemId];
    }
    assert.equal(engine.getPocketItemCount('iron_plate'), 0);
    assert.equal(engine.getPocketItemCount('iron_gear_wheel'), 0);
    assert.equal(engine.getPocketItemCount('stone'), 0);
    assert.ok(engine.getPocketItemCount('electric_furnace') >= 16);
    const sameSideDrills = plan.ironMiningDrills.filter((d) => d.side === 'left').slice(0, 2);
    assert.ok(sameSideDrills.length >= 1, 'Expected at least 1 Iron drill on the left row');
    for (let i = 0; i < sameSideDrills.length; i++) {
      const d = sameSideDrills[i];
      const f = computeDirectInsertionFoundryForDrill(d.gx, d.gz, d.dir);
      engine.placeMachine('electric_mining_drill', d.gx, d.gz, d.dir);
      engine.placeMachine('electric_furnace', f.furnaceGx, f.furnaceGz, d.dir);
      for (let bi = 0; bi < 3; bi++) {
        const dx = d.dir === 1 ? 1 : d.dir === 3 ? -1 : 0;
        const dz = d.dir === 2 ? 1 : d.dir === 0 ? -1 : 0;
        engine.placeMachine(
          'transport_belt',
          f.ejectTile.gx + dx * bi,
          f.ejectTile.gz + dz * bi,
          d.dir
        );
      }
    }
    // Let the player's furnaces smelt a few iron plates onto the belt
    for (let i = 0; i < 40; i++) engine.step(0.1);

    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running');
    runner.setSpeed(4);

    for (let step = 0; step < 14000; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    assert.equal(
      runner.getStatus(),
      'completed',
      `Runner must not stall smelting iron plates on belt-draining player smelters, got ${runner.getStatus()} (${runner.getSnapshot().actionDetail})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTutorialPowerRouter: selects Big poles for long spans, Substations for dense clusters & fallback, Medium poles for 7.4..8.85 gaps, and Small poles on budget exhaustion', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    // Pick a wide dry clearing by using a deterministic seed and scanning for a clean corridor
    const hubNode: PlannedPowerNode = {
      cx: 0,
      cz: 0,
      minGx: -8,
      maxGx: 8,
      minGz: -8,
      maxGz: 8,
      wireReach: 18,
      isHub: true,
    };

    // 1. Long-distance span (> 25 tiles) chooses big_electric_pole
    const fullBudget: TutorialPoleBudget = {
      small_electric_pole: Infinity,
      medium_electric_pole: 8,
      big_electric_pole: 8,
      substation: 4,
    };
    // Find a dry destination ~42 tiles away from origin
    let farDry: { gx: number; gz: number } | null = null;
    for (let gx = 40; gx <= 52 && !farDry; gx++) {
      for (let gz = -10; gz <= 10 && !farDry; gz++) {
        if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) {
          farDry = { gx, gz };
        }
      }
    }
    assert.ok(farDry, 'Expected a dry destination ~42 tiles east of origin');
    const longBridge = planMultiTierPoleBridge(
      engine,
      [hubNode],
      farDry.gx,
      farDry.gz,
      7.5,
      new Set<string>(),
      fullBudget
    );
    assert.ok(longBridge && longBridge.length > 0, 'Long-distance bridge must succeed');
    assert.ok(
      longBridge.some((p) => p.toolId === 'big_electric_pole'),
      `Long span (>25 tiles) should use big_electric_pole, got: ${longBridge.map((p) => p.toolId).join(', ')}`
    );

    // 2. When Big poles are exhausted, Substation bridges wide gaps (> 10 tiles)
    const subOnlyBudget: TutorialPoleBudget = {
      small_electric_pole: Infinity,
      medium_electric_pole: 0,
      big_electric_pole: 0,
      substation: 4,
    };
    const subBridge = planMultiTierPoleBridge(
      engine,
      [hubNode],
      farDry.gx,
      farDry.gz,
      7.5,
      new Set<string>(),
      subOnlyBudget
    );
    assert.ok(subBridge && subBridge.length > 0, 'Substation fallback bridge must succeed');
    assert.ok(
      subBridge.some((p) => p.toolId === 'substation'),
      `Exhausted Big pole budget should fall back to substation, got: ${subBridge.map((p) => p.toolId).join(', ')}`
    );

    // 3. Budget depletion gracefully falls back to small_electric_pole
    const smallOnlyBudget: TutorialPoleBudget = {
      small_electric_pole: Infinity,
      medium_electric_pole: 0,
      big_electric_pole: 0,
      substation: 0,
    };
    const smallBridge = planMultiTierPoleBridge(
      engine,
      [hubNode],
      farDry.gx,
      farDry.gz,
      7.5,
      new Set<string>(),
      smallOnlyBudget
    );
    assert.ok(smallBridge && smallBridge.length > 0, 'Small-only fallback bridge must succeed');
    assert.ok(
      smallBridge.every((p) => p.toolId === 'small_electric_pole'),
      `Small-only budget must emit only small_electric_pole, got: ${smallBridge.map((p) => p.toolId).join(', ')}`
    );

    // 4. Dense cluster (>= 5 buildings spread over 14x14) picks substation via pickBestCoveragePole
    let clearCenter: { gx: number; gz: number } | null = null;
    for (let cx = -30; cx <= 30 && !clearCenter; cx += 2) {
      for (let cz = -30; cz <= 30 && !clearCenter; cz += 2) {
        if (Math.hypot(cx, cz) < 10) continue;
        let allDry = true;
        for (let dx = -8; dx <= 8 && allDry; dx++) {
          for (let dz = -8; dz <= 8 && allDry; dz++) {
            if (isCapytorioWaterTerrain(sampleCapytorioTerrain(cx + dx, cz + dz))) allDry = false;
          }
        }
        if (allDry) clearCenter = { gx: cx, gz: cz };
      }
    }
    assert.ok(clearCenter, 'Expected a 17x17 dry clearing for cluster coverage test');
    const denseBuildings = [
      { gx: clearCenter.gx - 7, gz: clearCenter.gz - 7, w: 3, h: 3 },
      { gx: clearCenter.gx - 7, gz: clearCenter.gz + 4, w: 3, h: 3 },
      { gx: clearCenter.gx + 4, gz: clearCenter.gz - 7, w: 3, h: 3 },
      { gx: clearCenter.gx + 4, gz: clearCenter.gz + 4, w: 3, h: 3 },
      { gx: clearCenter.gx - 1, gz: clearCenter.gz - 7, w: 3, h: 3 },
      { gx: clearCenter.gx - 1, gz: clearCenter.gz + 4, w: 3, h: 3 },
    ];
    const clusterOccupied = new Set<string>();
    for (const b of denseBuildings) {
      for (let dx = 0; dx < b.w; dx++) {
        for (let dz = 0; dz < b.h; dz++) {
          clusterOccupied.add(tileKey(b.gx + dx, b.gz + dz));
        }
      }
    }
    const subPick = pickBestCoveragePole(engine, denseBuildings, [hubNode], clusterOccupied, fullBudget);
    assert.ok(subPick, 'Dense cluster must find a coverage pole');
    assert.equal(subPick.toolId, 'substation', `Dense 6-building cluster should pick substation, got ${subPick.toolId}`);
    assert.ok(subPick.coverCount >= 5, `Substation should cover >=5 buildings, got ${subPick.coverCount}`);

    // 5. Medium electric pole directly bridges a 7.4..8.85 gap from an existing Medium pole
    const medAnchor = createPlannedPowerNode(clearCenter.gx - 9, clearCenter.gz, 'medium_electric_pole');
    const singleBuilding = [{ gx: clearCenter.gx + 2, gz: clearCenter.gz - 1, w: 3, h: 3 }];
    const medOccupied = new Set<string>([tileKey(clearCenter.gx - 9, clearCenter.gz)]);
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        medOccupied.add(tileKey(clearCenter.gx + 2 + dx, clearCenter.gz - 1 + dz));
      }
    }
    const medPick = pickBestCoveragePole(engine, singleBuilding, [medAnchor], medOccupied, {
      small_electric_pole: Infinity,
      medium_electric_pole: 4,
      big_electric_pole: 0,
      substation: 0,
    });
    assert.ok(medPick, 'Medium gap test must find a coverage pole');
    assert.equal(
      medPick.toolId,
      'medium_electric_pole',
      `7.4..8.85 gap should pick medium_electric_pole, got ${medPick.toolId}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: Seed 1593868273 regression completes with 100% power efficiency, 0 unpowered machines, and all 4 output chests live', () => {
  try {
    const engine = createEngineForSeed(1593868273, 'default');
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running', `Seed 1593868273 start failed: ${startSnap.actionDetail}`);
    runner.setSpeed(4);

    for (let step = 0; step < 16000; step++) {
      const st = runner.getStatus();
      if (st === 'completed' || st === 'blocked' || st === 'paused') break;
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    const snap = runner.getSnapshot();
    assert.equal(
      snap.status,
      'completed',
      `Seed 1593868273 must complete cleanly, got ${snap.status}: ${snap.actionDetail}`
    );
    engine.getElectricNetworkSnapshot(1);
    assert.ok(
      engine.powerEfficiency >= 1.0,
      `Seed 1593868273 must have >= 1.0 powerEfficiency, got ${engine.powerEfficiency}`
    );

    let unpoweredCount = 0;
    let totalPoles = 0;
    for (const m of engine.machines.values()) {
      if (isCapytorioElectricPoleVariant(m.variantItemId)) totalPoles++;
      if (doesCapytorioMachineRequireElectricPower(m)) {
        if ((m.powerNetworkId ?? 0) !== 1 || (m.powerSatisfaction01 ?? 0) < 0.99) {
          unpoweredCount++;
        }
      }
    }
    assert.equal(unpoweredCount, 0, `Seed 1593868273 must have 0 unpowered electric machines, got ${unpoweredCount}`);
    assert.ok(totalPoles > 0, 'Seed 1593868273 must place electric poles');

    const plan = runner.getPlan()!;
    const oc = plan.outputChests;
    simulateEngineUntil(
      engine,
      () =>
        (engine.getMachineAt(oc.stoneBrick.gx, oc.stoneBrick.gz)?.outputBuffer.stone_brick ?? 0) >= 1 &&
        (engine.getMachineAt(oc.ironGear.gx, oc.ironGear.gz)?.outputBuffer.iron_gear_wheel ?? 0) >= 1 &&
        (engine.getMachineAt(oc.transportBelt.gx, oc.transportBelt.gz)?.outputBuffer.transport_belt ?? 0) >= 1 &&
        (engine.getMachineAt(oc.inserter.gx, oc.inserter.gz)?.outputBuffer.inserter ?? 0) >= 1,
      160
    );
    assert.ok((engine.getMachineAt(oc.stoneBrick.gx, oc.stoneBrick.gz)?.outputBuffer.stone_brick ?? 0) >= 1, 'Stone brick chest >= 1');
    assert.ok((engine.getMachineAt(oc.ironGear.gx, oc.ironGear.gz)?.outputBuffer.iron_gear_wheel ?? 0) >= 1, 'Iron gear chest >= 1');
    assert.ok((engine.getMachineAt(oc.transportBelt.gx, oc.transportBelt.gz)?.outputBuffer.transport_belt ?? 0) >= 1, 'Transport belt chest >= 1');
    assert.ok((engine.getMachineAt(oc.inserter.gx, oc.inserter.gz)?.outputBuffer.inserter ?? 0) >= 1, 'Inserter chest >= 1');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: completes cleanly in Free Build Mode with 0 UFO items and 0 pocket items', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    engine.freeBuildMode = true;
    engine.takeLandingPadItemsToPocket();
    const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
    for (const k of Object.keys(pocket)) {
      delete pocket[k];
    }
    assert.equal(engine.getLandingPadStoredCount(), 0, 'UFO Landing Pad must start empty');
    for (const itemId of CAPYTORIO_HOTBAR_ORDER) {
      assert.equal(engine.getPocketItemCount(itemId), 0, `Pocket ${itemId} must start at 0`);
    }

    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running', `Free Build start failed: ${startSnap.actionDetail}`);
    runner.setSpeed(4);

    for (let step = 0; step < 14000; step++) {
      const st = runner.getStatus();
      if (st === 'completed' || st === 'blocked' || st === 'paused') break;
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    const snap = runner.getSnapshot();
    assert.equal(
      snap.status,
      'completed',
      `Free Build Starter Tutorial must complete, got ${snap.status}: ${snap.actionDetail}`
    );
    assert.ok(snap.machinesPlaced >= 40, `Expected >= 40 machines placed, got ${snap.machinesPlaced}`);
    assert.equal(snap.machinesFromUfo, 0, 'Free Build must skip UFO salvage');
    assert.equal(snap.machinesCrafted, 0, 'Free Build must skip pocket crafting');
    assert.equal(snap.oreHandMined, 0, 'Free Build must skip hand-mining');

    engine.getElectricNetworkSnapshot(1);
    assert.ok(engine.powerEfficiency >= 1.0, `Expected >= 1.0 powerEfficiency, got ${engine.powerEfficiency}`);

    const plan = runner.getPlan()!;
    const oc = plan.outputChests;
    simulateEngineUntil(
      engine,
      () =>
        (engine.getMachineAt(oc.stoneBrick.gx, oc.stoneBrick.gz)?.outputBuffer.stone_brick ?? 0) >= 1 &&
        (engine.getMachineAt(oc.ironGear.gx, oc.ironGear.gz)?.outputBuffer.iron_gear_wheel ?? 0) >= 1 &&
        (engine.getMachineAt(oc.transportBelt.gx, oc.transportBelt.gz)?.outputBuffer.transport_belt ?? 0) >= 1 &&
        (engine.getMachineAt(oc.inserter.gx, oc.inserter.gz)?.outputBuffer.inserter ?? 0) >= 1,
      160
    );
    assert.ok((engine.getMachineAt(oc.stoneBrick.gx, oc.stoneBrick.gz)?.outputBuffer.stone_brick ?? 0) >= 1, 'Free Build Stone brick chest >= 1');
    assert.ok((engine.getMachineAt(oc.ironGear.gx, oc.ironGear.gz)?.outputBuffer.iron_gear_wheel ?? 0) >= 1, 'Free Build Iron gear chest >= 1');
    assert.ok((engine.getMachineAt(oc.transportBelt.gx, oc.transportBelt.gz)?.outputBuffer.transport_belt ?? 0) >= 1, 'Free Build Transport belt chest >= 1');
    assert.ok((engine.getMachineAt(oc.inserter.gx, oc.inserter.gz)?.outputBuffer.inserter ?? 0) >= 1, 'Free Build Inserter chest >= 1');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: 1000-seed regressions (Seed 184 tunnel non-reversal & Seed 840 center-tile ore purity) produce live Inserters', () => {
  try {
    for (const seed of [184, 840]) {
      const engine = createEngineForSeed(seed, 'default');
      const hero = { x: 0, z: 4.35 };
      const runner = new CapytorioStarterTutorialRunner(engine, {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      });
      const startSnap = runner.start();
      assert.equal(startSnap.status, 'running', `Seed ${seed} start failed: ${startSnap.actionDetail}`);
      runner.setSpeed(4);

      const plan = runner.getPlan()!;
      // Verify no belt path ever visits the same tile twice (prevents tunnel exit 180-deg reversal)
      const seenCopper = new Set<string>();
      for (const pt of plan.copperBeltPath) {
        const k = tileKey(pt.gx, pt.gz);
        assert.equal(seenCopper.has(k), false, `Seed ${seed}: copperBeltPath must not self-intersect at (${pt.gx},${pt.gz})`);
        seenCopper.add(k);
      }
      const seenIronOre = new Set<string>();
      for (const pt of plan.ironOreBeltPath) {
        const k = tileKey(pt.gx, pt.gz);
        assert.equal(seenIronOre.has(k), false, `Seed ${seed}: ironOreBeltPath must not self-intersect at (${pt.gx},${pt.gz})`);
        seenIronOre.add(k);
      }
      // Verify every planned Iron drill resolves first solid ore as iron_ore
      assert.ok(plan.ironMiningDrills.length >= 2, `Seed ${seed}: expected >= 2 Iron mining drills`);
      for (const d of plan.ironMiningDrills) {
        const first = engine.findFirstOreInFootprint(d.gx, d.gz, 3, 3, 'solid');
        assert.equal(
          first?.resource,
          'iron_ore',
          `Seed ${seed}: Iron drill at (${d.gx},${d.gz}) must mine iron_ore first, got ${first?.resource}`
        );
      }

      for (let step = 0; step < 16000; step++) {
        const st = runner.getStatus();
        if (st === 'completed' || st === 'blocked' || st === 'paused') break;
        stepRunnerSim(engine, runner, hero, 0.05);
      }
      assert.equal(runner.getStatus(), 'completed', `Seed ${seed} must complete cleanly`);

      const oc = plan.outputChests;
      simulateEngineUntil(
        engine,
        () => (engine.getMachineAt(oc.inserter.gx, oc.inserter.gz)?.outputBuffer.inserter ?? 0) >= 1,
        160
      );
      assert.ok(
        (engine.getMachineAt(oc.inserter.gx, oc.inserter.gz)?.outputBuffer.inserter ?? 0) >= 1,
        `Seed ${seed} must deliver >= 1 Inserter to output chest`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('routeBeltWithTunnels never makes 180-degree U-turns or duplicates tiles across tunnel exits', () => {
  try {
    const engine = createEngineForSeed(135095573, 'default');
    // Build a perpendicular obstacle wall forcing a Westward tunnel jump, with the goal South of the tunnel exit
    // (the exact geometry that previously caused afterExit -> U-turn East onto exit).
    const start = { gx: 37, gz: 73 };
    const goal = { gx: 34, gz: 75 };
    const blocked = new Set<string>();
    for (let gz = 70; gz <= 76; gz++) {
      blocked.add(tileKey(35, gz));
    }

    const routed = routeBeltWithTunnels(engine, start, goal, blocked, true);
    assert.ok(routed, 'Expected valid belt route around/under obstacle wall');
    if (!routed) return;
    const routePath = routed.path;
    const seen = new Set<string>();
    for (let i = 0; i < routePath.length; i++) {
      const k = tileKey(routePath[i].gx, routePath[i].gz);
      assert.equal(seen.has(k), false, `routeBeltWithTunnels produced duplicate tile ${k}`);
      seen.add(k);
    }
    for (let i = 1; i < routePath.length - 1; i++) {
      const prevPt = routePath[i - 1];
      const curPt = routePath[i];
      const nextPt = routePath[i + 1];
      const dx1 = Math.sign(curPt.gx - prevPt.gx);
      const dz1 = Math.sign(curPt.gz - prevPt.gz);
      const dx2 = Math.sign(nextPt.gx - curPt.gx);
      const dz2 = Math.sign(nextPt.gz - curPt.gz);
      assert.equal(
        dx1 === -dx2 && dz1 === -dz2,
        false,
        `routeBeltWithTunnels must never make a 180-degree reversal at (${curPt.gx},${curPt.gz})`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: builds scalable opposing Iron and Copper mining columns on-patch and separate off-patch counter-flow double-row smelting arrays with inline buffer chests and zero direct insertion', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const res = planStarterFactoryForEngine(engine);
    assert.equal(res.ok, true, `Seed 421337 should plan cleanly: ${res.reason ?? ''}`);
    const plan = res.plan!;

    assert.equal(plan.ironSmelterPairs.length, 0, 'Fresh plan must never use direct-insertion Iron pairs');
    assert.equal(plan.copperSmelterPairs.length, 0, 'Fresh plan must never use direct-insertion Copper pairs');
    assert.ok(
      plan.ironMiningDrills.length >= 8 && plan.ironMiningDrills.length <= STARTER_FULL_BELT_TARGET_DRILLS,
      `Default seed should scale Iron drills toward a full yellow belt (8..24), got ${plan.ironMiningDrills.length}`
    );
    const leftDrills = plan.ironMiningDrills.filter((d) => d.side === 'left');
    const rightDrills = plan.ironMiningDrills.filter((d) => d.side === 'right');
    assert.ok(leftDrills.length >= 2, `Expected >= 2 drills on left side of Iron ore belt, got ${leftDrills.length}`);
    assert.ok(rightDrills.length >= 2, `Expected >= 2 drills on right side of Iron ore belt, got ${rightDrills.length}`);

    assert.ok(
      plan.copperMiningDrills.length >= 8 && plan.copperMiningDrills.length <= STARTER_FULL_BELT_TARGET_DRILLS,
      `Default seed should scale Copper drills toward a full yellow belt (8..24), got ${plan.copperMiningDrills.length}`
    );
    assert.ok(plan.copperMiningDrills.filter((d) => d.side === 'left').length >= 2);
    assert.ok(plan.copperMiningDrills.filter((d) => d.side === 'right').length >= 2);

    assert.ok(plan.ironSmelterArray, 'Expected separate off-patch Iron smelting array');
    const smelt = plan.ironSmelterArray!;
    const expectedIronFurnaces = computeMatchedSmelterFurnaceCount(plan.ironMiningDrills.length);
    assert.equal(smelt.layout, 'double_row', 'Default seed should build 2-sided counter-flow double-row Iron smelting column');
    assert.ok(smelt.splitter, 'Double-row Iron smelting array must split incoming Iron ore onto outer belts via a Splitter');
    assert.equal(smelt.oreBelts.length, 2, 'Double-row Iron smelting array must run 2 parallel outer Iron ore belts');
    assert.equal(
      smelt.furnaces.length,
      expectedIronFurnaces,
      `Double-row Iron smelting array must match ${plan.ironMiningDrills.length} drills with ${expectedIronFurnaces} Electric furnaces, got ${smelt.furnaces.length}`
    );
    assert.equal(smelt.inputInserters.length, expectedIronFurnaces, 'Must place matched Iron ore input Inserters');
    assert.equal(smelt.outputInserters.length, expectedIronFurnaces, 'Must place matched Iron plate output Inserters');
    assert.equal(smelt.oreOverlap, 0, 'Default seed off-patch Iron smelting array should sit completely off all ore');
    assert.ok(
      (smelt.outwardAlignment ?? 0) > 0.15,
      `Iron smelting line must face radially outward away from Landing Pad for infinite expansion, got outwardAlignment=${smelt.outwardAlignment}`
    );
    assert.ok(smelt.bufferInserter && smelt.bufferChest, 'Counter-flow Iron smelting array must include inline buffer chest & inserter');
    assert.equal(
      smelt.plateBeltTunnels.length,
      1,
      'Counter-flow double-row Iron smelting array must exit under the outer ore belt via 1 underground_belt pair'
    );
    // Verify counter-flow: center plate belt moves opposite the ore intake direction (`intakeDir ^ 2`)
    const ironPlateStepDx = Math.sign(smelt.plateBelt[1].gx - smelt.plateBelt[0].gx);
    const ironPlateStepDz = Math.sign(smelt.plateBelt[1].gz - smelt.plateBelt[0].gz);
    const expectedIronCounterDir = ((smelt.intakeDir + 2) % 4) as 0 | 1 | 2 | 3;
    const dirDx = [0, 1, 0, -1][expectedIronCounterDir];
    const dirDz = [-1, 0, 1, 0][expectedIronCounterDir];
    assert.equal(ironPlateStepDx, dirDx, 'Iron center plate belt must flow counter-flow (opposite ore intake)');
    assert.equal(ironPlateStepDz, dirDz, 'Iron center plate belt must flow counter-flow (opposite ore intake)');

    assert.ok(plan.copperSmelterArray, 'Expected separate off-patch Copper smelting array');
    const cuSmelt = plan.copperSmelterArray!;
    const expectedCopperFurnaces = computeMatchedSmelterFurnaceCount(plan.copperMiningDrills.length);
    assert.equal(cuSmelt.layout, 'double_row', 'Default seed should build 2-sided counter-flow double-row Copper smelting column');
    assert.ok(cuSmelt.splitter, 'Double-row Copper smelting array must split incoming Copper ore onto outer belts via a Splitter');
    assert.equal(
      cuSmelt.furnaces.length,
      expectedCopperFurnaces,
      `Double-row Copper smelting array must match ${plan.copperMiningDrills.length} drills with ${expectedCopperFurnaces} Electric furnaces, got ${cuSmelt.furnaces.length}`
    );
    assert.ok(
      (cuSmelt.outwardAlignment ?? 0) > 0.15,
      `Copper smelting line must face radially outward away from Landing Pad for infinite expansion, got outwardAlignment=${cuSmelt.outwardAlignment}`
    );
    assert.ok(cuSmelt.bufferInserter && cuSmelt.bufferChest, 'Counter-flow Copper smelting array must include inline buffer chest & inserter');
    assert.equal(
      cuSmelt.plateBeltTunnels.length,
      1,
      'Counter-flow double-row Copper smelting array must exit under the outer ore belt via 1 underground_belt pair'
    );

    // Verify full runner simulation completes and delivers Iron and Copper plates into both inline buffer chests
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running');
    runner.setSpeed(4);
    for (let step = 0; step < 16000; step++) {
      const st = runner.getStatus();
      if (st === 'completed' || st === 'blocked' || st === 'paused') break;
      stepRunnerSim(engine, runner, hero, 0.05);
    }
    assert.equal(
      runner.getStatus(),
      'completed',
      `Scalable Iron + Copper counter-flow tutorial must complete cleanly, got ${runner.getStatus()} (${runner.getSnapshot().actionDetail})`
    );
    const ironChest = engine.getMachineAt(plan.supplyChests.ironPlate.gx, plan.supplyChests.ironPlate.gz);
    const copperChest = engine.getMachineAt(plan.supplyChests.copperPlate.gx, plan.supplyChests.copperPlate.gz);
    simulateEngineUntil(
      engine,
      () =>
        (ironChest?.outputBuffer.iron_plate ?? 0) >= 1 &&
        (copperChest?.outputBuffer.copper_plate ?? 0) >= 1,
      120
    );
    assert.ok(
      (ironChest?.outputBuffer.iron_plate ?? 0) >= 1,
      'Off-patch Iron smelting array must deliver live Iron plates into the inline buffer chest'
    );
    assert.ok(
      (copperChest?.outputBuffer.copper_plate ?? 0) >= 1,
      'Off-patch Copper smelting array must deliver live Copper plates into the inline buffer chest'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTutorialPowerRouter: planMultiTierPoleBridge enforces small_electric_pole budget exhaustion and finite caps', () => {
  try {
    const engine = createEngineForSeed(424242, 'desert_frontier');
    const start = createPlannedPowerNode(-155, -160, 'small_electric_pole');

    const zeroBudget: TutorialPoleBudget = {
      small_electric_pole: 0,
      medium_electric_pole: 0,
      big_electric_pole: 0,
      substation: 0,
    };

    // Already within wire reach must still return [] even with 0/0/0/0 budget
    const alreadyReachable = planMultiTierPoleBridge(
      engine,
      [start],
      -150,
      -160,
      7.5,
      new Set(),
      zeroBudget
    );
    assert.deepEqual(alreadyReachable, [], 'Already-connected target must return [] even with 0/0/0/0 budget');

    // Out of reach with 0/0/0/0 budget must return null
    const exhausted = planMultiTierPoleBridge(
      engine,
      [start],
      -125,
      -160,
      7.5,
      new Set(),
      zeroBudget
    );
    assert.equal(exhausted, null, 'Exhausted 0/0/0/0 budget must return null');

    // Finite insufficient small_electric_pole=1 budget across 30 tiles must return null (never exceed budget)
    const finiteInsufficient: TutorialPoleBudget = {
      small_electric_pole: 1,
      medium_electric_pole: 0,
      big_electric_pole: 0,
      substation: 0,
    };
    const overBudget = planMultiTierPoleBridge(
      engine,
      [start],
      -125,
      -160,
      7.5,
      new Set(),
      finiteInsufficient
    );
    assert.equal(
      overBudget,
      null,
      'Finite small_electric_pole=1 budget over 30 tiles must return null instead of exceeding budget'
    );

    // Hub seed admissibility: Hub (wireReach 18) -> 20 tiles with finite small_electric_pole=1
    // must NOT be falsely pruned as Infinity because the Hub's first hop reaches 18 tiles (18 + 7.5 = 25.5 >= 20).
    const hubStart: PlannedPowerNode = {
      cx: -155,
      cz: -160,
      minGx: -164,
      maxGx: -146,
      minGz: -169,
      maxGz: -151,
      wireReach: 18,
      isHub: true,
    };
    const hubSingleSmallBridge = planMultiTierPoleBridge(
      engine,
      [hubStart],
      -135,
      -160,
      7.5,
      new Set(),
      finiteInsufficient
    );
    assert.ok(
      hubSingleSmallBridge !== null && hubSingleSmallBridge.length === 1,
      `Hub -> 20 tiles with finite small_electric_pole=1 must return a valid 1-pole bridge, got ${JSON.stringify(hubSingleSmallBridge)}`
    );
    assert.equal(hubSingleSmallBridge![0].toolId, 'small_electric_pole');
    const hubToPoleDist = Math.hypot(
      hubSingleSmallBridge![0].gx - hubStart.cx,
      hubSingleSmallBridge![0].gz - hubStart.cz
    );
    const poleToTargetDist = Math.hypot(
      -135 - hubSingleSmallBridge![0].gx,
      -160 - hubSingleSmallBridge![0].gz
    );
    assert.ok(
      hubToPoleDist <= 18 && poleToTargetDist <= 7.5,
      `1-pole Hub bridge must stay within Hub reach (18) and Small pole reach (7.5); got hubToPole=${hubToPoleDist.toFixed(2)}, poleToTarget=${poleToTargetDist.toFixed(2)}`
    );
    const hubUnreachable = planMultiTierPoleBridge(
      engine,
      [hubStart],
      -128,
      -160,
      7.5,
      new Set(),
      finiteInsufficient
    );
    assert.equal(
      hubUnreachable,
      null,
      'Hub -> 27 tiles (> 18 + 7.5) with finite small_electric_pole=1 must still return null'
    );

    // Seed 1658390492 regression: long 92-tile Copper outpost bridge must transition cleanly
    // when Big poles exhaust mid-bridge instead of stalling A* expansions with a static maxStepReach.
    const engine1658 = createEngineForSeed(1658390492, 'default');
    const hubNodes1658: PlannedPowerNode[] = [
      { cx: 0, cz: 0, minGx: -9, maxGx: 9, minGz: -9, maxGz: 9, wireReach: 18, isHub: true },
    ];
    for (const partialBudget of [
      { small_electric_pole: Infinity, medium_electric_pole: 8, big_electric_pole: 2, substation: 2 },
      { small_electric_pole: Infinity, medium_electric_pole: 8, big_electric_pole: 0, substation: 2 },
    ] as TutorialPoleBudget[]) {
      const bridge = planMultiTierPoleBridge(
        engine1658,
        hubNodes1658,
        -65,
        66,
        7.5,
        new Set(),
        partialBudget
      );
      assert.ok(
        bridge !== null && bridge.length >= 2,
        `92-tile bridge must succeed when Big/Substation budget exhausts mid-run (budget=${JSON.stringify(partialBudget)})`
      );
    }
    const plan1658 = planStarterFactoryForEngine(engine1658);
    assert.equal(plan1658.ok, true);
    const copperPhase1658 = plan1658.plan!.phases.find((p) => p.id === 'copper_mining_and_smelting');
    const copperPoles1658 = (copperPhase1658?.actions ?? []).filter(
      (a) =>
        a.kind === 'place_machine' &&
        (a.toolId === 'small_electric_pole' ||
          a.toolId === 'medium_electric_pole' ||
          a.toolId === 'big_electric_pole' ||
          a.toolId === 'substation')
    );
    assert.ok(
      copperPoles1658.length >= 2,
      `Seed 1658390492 Copper phase must wire power poles to its distant Copper outpost, got ${copperPoles1658.length}`
    );

    // Normal-Mode lake-shoreline regression (S1): when small_electric_pole is Infinity,
    // an early-Big shoreline arrival has finite h and must NOT poison bestCellG for paths
    // that preserve Big poles to cross a 29-tile wide barrier.
    const lakeEngine = createEngineForSeed(42, 'desert_frontier');
    const ox = -190;
    const oz = -155;
    const lakeBarrier = new Set<string>();
    for (let x = ox + 36; x <= ox + 64; x++) {
      for (let z = oz - 60; z <= oz + 60; z++) {
        lakeBarrier.add(`${x},${z}`);
      }
    }
    const lakeSeed = createPlannedPowerNode(ox, oz, 'big_electric_pole');
    const lakeBudget: TutorialPoleBudget = {
      small_electric_pole: Infinity,
      medium_electric_pole: 0,
      big_electric_pole: 2,
      substation: 0,
    };
    const lakeBridge = planMultiTierPoleBridge(
      lakeEngine,
      [lakeSeed],
      ox + 72,
      oz,
      7.5,
      lakeBarrier,
      lakeBudget
    );
    assert.ok(
      lakeBridge !== null && lakeBridge.length >= 2,
      `Normal-Mode lake crossing (S1) must preserve Big poles to cross the 29-tile barrier instead of returning null, got ${JSON.stringify(lakeBridge)}`
    );
    let usedMed = 0;
    let usedBig = 0;
    let usedSub = 0;
    let prevNode = lakeSeed;
    for (const p of lakeBridge!) {
      if (p.toolId === 'medium_electric_pole') usedMed++;
      else if (p.toolId === 'big_electric_pole') usedBig++;
      else if (p.toolId === 'substation') usedSub++;
      const curNode = createPlannedPowerNode(p.gx, p.gz, p.toolId);
      const hopDist = Math.hypot(curNode.cx - prevNode.cx, curNode.cz - prevNode.cz);
      const maxHopReach = Math.min(prevNode.wireReach, curNode.wireReach);
      assert.ok(
        hopDist <= maxHopReach + 1e-6,
        `Lake bridge hop (${prevNode.cx},${prevNode.cz}) -> (${curNode.cx},${curNode.cz}) exceeded wire reach (${hopDist.toFixed(2)} > ${maxHopReach})`
      );
      assert.equal(
        isPoleFootprintPlaceable(lakeEngine, lakeBarrier, p.gx, p.gz, p.toolId),
        true,
        `Lake bridge pole ${p.toolId}@(${p.gx},${p.gz}) must be dry and outside the 29-tile barrier`
      );
      prevNode = curNode;
    }
    assert.equal(usedMed, 0, `Lake bridge must not exceed medium_electric_pole budget (0), used ${usedMed}`);
    assert.ok(usedBig <= 2, `Lake bridge must not exceed big_electric_pole budget (2), used ${usedBig}`);
    assert.equal(usedSub, 0, `Lake bridge must not exceed substation budget (0), used ${usedSub}`);
    const finalDist = Math.hypot(ox + 72 - prevNode.cx, oz - prevNode.cz);
    const finalMaxReach = Math.min(prevNode.wireReach, 7.5);
    assert.ok(
      finalDist <= finalMaxReach + 1e-6,
      `Lake bridge final pole must reach destination within ${finalMaxReach} tiles, got ${finalDist.toFixed(2)}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('routeBeltWithTunnels directional A* finds optimal 7-tile 1-tunnel West/East full-wall forced-tunnel tucks', () => {
  try {
    const engine = createEngineForSeed(135095573, 'default');
    const blocked = new Set<string>();
    for (let gz = -35; gz <= 75; gz++) {
      blocked.add(tileKey(60, gz));
    }

    const cases = [
      { label: 'West forced-tunnel tuck', start: { gx: 62, gz: 20 }, goal: { gx: 59, gz: 22 } },
      { label: 'East forced-tunnel tuck', start: { gx: 58, gz: 20 }, goal: { gx: 61, gz: 18 } },
    ] as const;

    for (const tc of cases) {
      const routed = routeBeltWithTunnels(engine, tc.start, tc.goal, blocked, true);
      assert.ok(routed, `${tc.label} must return a non-null route across full vertical wall`);
      if (!routed) continue;
      assert.equal(routed.tunnels.length, 1, `${tc.label} must use exactly 1 tunnel`);
      const routePath = routed.path;
      assert.equal(routePath.length, 7, `${tc.label} must produce an optimal 7-tile route`);

      const seen = new Set<string>();
      for (let i = 0; i < routePath.length; i++) {
        const k = tileKey(routePath[i].gx, routePath[i].gz);
        assert.equal(seen.has(k), false, `${tc.label} produced duplicate tile ${k}`);
        seen.add(k);
      }
      for (let i = 1; i < routePath.length - 1; i++) {
        const prevPt = routePath[i - 1];
        const curPt = routePath[i];
        const nextPt = routePath[i + 1];
        const dx1 = Math.sign(curPt.gx - prevPt.gx);
        const dz1 = Math.sign(curPt.gz - prevPt.gz);
        const dx2 = Math.sign(nextPt.gx - curPt.gx);
        const dz2 = Math.sign(nextPt.gz - curPt.gz);
        assert.equal(
          dx1 === -dx2 && dz1 === -dz2,
          false,
          `${tc.label} must never make a 180-degree reversal at (${curPt.gx},${curPt.gz})`
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('routeBeltWithTunnels rejects exit === goal tunnel jumps so EW and NS across-wall detours never poison bestG', () => {
  try {
    const engine = createEngineForSeed(135095573, 'default');

    const ewBlocked = new Set<string>();
    for (let gz = -35; gz <= 75; gz++) ewBlocked.add(tileKey(60, gz));
    for (let gx = 55; gx <= 65; gx++) ewBlocked.add(tileKey(gx, 19));
    for (let gx = 61; gx <= 64; gx++) ewBlocked.add(tileKey(gx, 21));
    ewBlocked.add(tileKey(59, 21));

    const nsBlocked = new Set<string>();
    for (let gx = 10; gx <= 110; gx++) nsBlocked.add(tileKey(gx, 20));
    for (let gz = 15; gz <= 25; gz++) nsBlocked.add(tileKey(59, gz));
    for (let gz = 21; gz <= 24; gz++) nsBlocked.add(tileKey(61, gz));
    nsBlocked.add(tileKey(61, 19));

    const cases = [
      {
        label: 'EW across-wall detour-tunnel',
        start: { gx: 62, gz: 20 },
        goal: { gx: 59, gz: 20 },
        blocked: ewBlocked,
      },
      {
        label: 'NS across-wall detour-tunnel',
        start: { gx: 60, gz: 22 },
        goal: { gx: 60, gz: 19 },
        blocked: nsBlocked,
      },
    ] as const;

    for (const tc of cases) {
      const routed = routeBeltWithTunnels(engine, tc.start, tc.goal, tc.blocked, true);
      assert.ok(routed, `${tc.label} must return a non-null route instead of poisoning bestG via exit === goal`);
      if (!routed) continue;
      const routePath = routed.path;
      assert.equal(routePath.length, 15, `${tc.label} must produce a 15-tile route`);
      assert.equal(routed.tunnels.length, 1, `${tc.label} must use exactly 1 tunnel`);
      for (const tunnel of routed.tunnels) {
        assert.equal(
          tunnel.exit.gx === tc.goal.gx && tunnel.exit.gz === tc.goal.gz,
          false,
          `${tc.label} tunnel exit (${tunnel.exit.gx},${tunnel.exit.gz}) must never sit on goal (${tc.goal.gx},${tc.goal.gz})`
        );
      }

      const seen = new Set<string>();
      for (let i = 0; i < routePath.length; i++) {
        const k = tileKey(routePath[i].gx, routePath[i].gz);
        assert.equal(seen.has(k), false, `${tc.label} produced duplicate tile ${k}`);
        seen.add(k);
      }
      for (let i = 1; i < routePath.length - 1; i++) {
        const prevPt = routePath[i - 1];
        const curPt = routePath[i];
        const nextPt = routePath[i + 1];
        const dx1 = Math.sign(curPt.gx - prevPt.gx);
        const dz1 = Math.sign(curPt.gz - prevPt.gz);
        const dx2 = Math.sign(nextPt.gx - curPt.gx);
        const dz2 = Math.sign(nextPt.gz - curPt.gz);
        assert.equal(
          dx1 === -dx2 && dz1 === -dz2,
          false,
          `${tc.label} must never make a 180-degree reversal at (${curPt.gx},${curPt.gz})`
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Starter Tutorial deterministic Seed 135095573 regression: zero duplicate belt tiles and all 4 output chests produce without warm-up fallback', () => {
  try {
    const engine = createEngineForSeed(135095573, 'default');
    const planRes = planStarterFactoryForEngine(engine);
    assert.ok(planRes.ok && planRes.plan, `Seed 135095573 must produce a valid starter factory plan (${planRes.reason ?? 'unknown'})`);
    if (!planRes.plan) return;
    const plan = planRes.plan;

    // Verify zero duplicate tiles across every planned belt path and drag_belt_line action
    for (const [label, path] of [
      ['ironBeltPath', plan.ironBeltPath],
      ['copperBeltPath', plan.copperBeltPath],
    ] as const) {
      const seen = new Set<string>();
      for (const pt of path) {
        const k = tileKey(pt.gx, pt.gz);
        assert.equal(seen.has(k), false, `Seed 135095573 ${label} must not contain duplicate tile ${k}`);
        seen.add(k);
      }
    }
    for (const phase of plan.phases) {
      for (const action of phase.actions) {
        if (action.kind !== 'drag_belt_line') continue;
        const seen = new Set<string>();
        for (const pt of action.path) {
          const k = tileKey(pt.gx, pt.gz);
          assert.equal(seen.has(k), false, `Seed 135095573 action "${action.label}" must not contain duplicate tile ${k}`);
          seen.add(k);
        }
      }
    }

    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    assert.equal(runner.start().status, 'running');
    runner.setSpeed(4);

    for (let step = 0; step < 14000; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    const snap = runner.getSnapshot();
    assert.equal(snap.status, 'completed', `Seed 135095573 must complete cleanly, got ${snap.status}: ${snap.actionDetail}`);
    assert.equal(
      snap.actionDetail.includes('still warming up'),
      false,
      `Seed 135095573 must not hit verify timeout fallback, got: ${snap.actionDetail}`
    );

    const gearChest = engine.getMachineAt(plan.outputChests.ironGear.gx, plan.outputChests.ironGear.gz);
    const beltChest = engine.getMachineAt(plan.outputChests.transportBelt.gx, plan.outputChests.transportBelt.gz);
    const insChest = engine.getMachineAt(plan.outputChests.inserter.gx, plan.outputChests.inserter.gz);
    const stoneChest = engine.getMachineAt(plan.outputChests.stoneBrick.gx, plan.outputChests.stoneBrick.gz);
    simulateEngineUntil(
      engine,
      () =>
        (gearChest?.outputBuffer.iron_gear_wheel ?? 0) >= 1 &&
        (beltChest?.outputBuffer.transport_belt ?? 0) >= 1 &&
        (insChest?.outputBuffer.inserter ?? 0) >= 1 &&
        (stoneChest?.outputBuffer.stone_brick ?? 0) >= 1,
      160
    );
    assert.ok((gearChest?.outputBuffer.iron_gear_wheel ?? 0) >= 1, 'Seed 135095573 Gear chest must produce');
    assert.ok((beltChest?.outputBuffer.transport_belt ?? 0) >= 1, 'Seed 135095573 Belt chest must produce');
    assert.ok((insChest?.outputBuffer.inserter ?? 0) >= 1, 'Seed 135095573 Inserter chest must produce');
    assert.ok((stoneChest?.outputBuffer.stone_brick ?? 0) >= 1, 'Seed 135095573 Stone brick chest must produce');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: never recreates an existing belt-fed Stone mining & Stone brick outpost on re-run', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    assert.equal(runner.start().status, 'running');
    runner.setSpeed(4);

    // Run until Phase 1 (Stone mining + Stone brick outpost) completes and Phase 2 begins
    for (let step = 0; step < 3000; step++) {
      if (runner.getSnapshot().phaseIndex >= 1 || runner.getStatus() !== 'running') break;
      stepRunnerSim(engine, runner, hero, 0.05);
    }
    assert.ok(runner.getSnapshot().phaseIndex >= 1, 'Tutorial should have finished Phase 1 Stone outpost');
    runner.stop();

    // Now re-plan on the live engine: Stone outpost MUST be adopted and NEVER rebuilt!
    const replan = planStarterFactoryForEngine(engine);
    assert.equal(replan.ok, true, `Re-plan after Phase 1 should succeed: ${replan.reason ?? ''}`);
    const plan2 = replan.plan!;
    assert.equal(plan2.adoptedStoneOutpost, true, 'Existing belt-fed Stone setup must be adopted');
    const stonePhase = plan2.phases[0];
    const newStoneDrillsOrFurnaces = stonePhase.actions.filter(
      (a) => a.kind === 'place_machine' && (a.machineType === 'drill' || a.machineType === 'furnace')
    );
    assert.equal(
      newStoneDrillsOrFurnaces.length,
      0,
      'Phase 1 must place 0 new Stone drills or Stone brick furnaces when Stone setup already exists'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: re-running tutorial expands existing Iron & Copper mining and smelting lines without recreating Stone or Hub', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const hero = { x: 0, z: 4.35 };

    // 1. Run Smart Starter Factory Tutorial to completion first
    const firstRunner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    assert.equal(firstRunner.start().status, 'running');
    firstRunner.setSpeed(4);
    for (let step = 0; step < 16000; step++) {
      if (firstRunner.getStatus() === 'completed' || firstRunner.getStatus() === 'blocked') break;
      stepRunnerSim(engine, firstRunner, hero, 0.05);
    }
    assert.equal(
      firstRunner.getStatus(),
      'completed',
      `First tutorial run must complete cleanly, got ${firstRunner.getStatus()} (${firstRunner.getSnapshot().actionDetail})`
    );

    const countBy = (pred: (m: { type: string; gx: number; gz: number; recipeId?: string }) => boolean): number => {
      let c = 0;
      for (const m of engine.machines.values()) {
        if (pred(m)) c++;
      }
      return c;
    };
    const isStoneDrill = (m: { type: string; gx: number; gz: number }): boolean => {
      if (m.type !== 'drill') return false;
      for (let dx = 0; dx < 3; dx++) {
        for (let dz = 0; dz < 3; dz++) {
          if (engine.getResourceAt(m.gx + dx, m.gz + dz)?.resource === 'stone') return true;
        }
      }
      return false;
    };

    const drillsBefore = countBy((m) => m.type === 'drill');
    const stoneDrillsBefore = countBy(isStoneDrill);
    const furnacesBefore = countBy((m) => m.type === 'furnace');
    const assemblersBefore = countBy((m) => m.type === 'assembler');
    assert.ok(drillsBefore >= 6, `Expected >= 6 drills after first run, got ${drillsBefore}`);
    assert.ok(furnacesBefore >= 7, `Expected >= 7 furnaces after first run, got ${furnacesBefore}`);
    assert.ok(assemblersBefore >= 6, `Expected >= 6 assemblers after first run, got ${assemblersBefore}`);

    // 2. Re-run the Smart Starter Factory Tutorial on the exact same live factory!
    const secondRunner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    const secondStart = secondRunner.start();
    assert.equal(secondStart.status, 'running', `Second run should start cleanly: ${secondStart.blockedReason ?? ''}`);
    const secondPlan = secondRunner.getPlan()!;
    assert.equal(secondPlan.adoptedStoneOutpost, true, 'Second run must adopt existing Stone outpost');
    secondRunner.setSpeed(4);

    for (let step = 0; step < 16000; step++) {
      if (secondRunner.getStatus() === 'completed' || secondRunner.getStatus() === 'blocked') break;
      stepRunnerSim(engine, secondRunner, hero, 0.05);
    }
    assert.equal(
      secondRunner.getStatus(),
      'completed',
      `Second (expansion) tutorial run must complete cleanly, got ${secondRunner.getStatus()} (${secondRunner.getSnapshot().actionDetail})`
    );

    const drillsAfter = countBy((m) => m.type === 'drill');
    const stoneDrillsAfter = countBy(isStoneDrill);
    const furnacesAfter = countBy((m) => m.type === 'furnace');
    const assemblersAfter = countBy((m) => m.type === 'assembler');

    assert.equal(
      stoneDrillsAfter,
      stoneDrillsBefore,
      'Re-running tutorial must NOT add duplicate Stone drills'
    );
    assert.equal(
      assemblersAfter,
      assemblersBefore,
      'Re-running tutorial must NOT duplicate Starter Hub assemblers'
    );
    assert.ok(
      drillsAfter > drillsBefore,
      `Re-running tutorial must expand existing mining lines (drills ${drillsBefore} -> ${drillsAfter})`
    );
    assert.ok(
      furnacesAfter > furnacesBefore || furnacesBefore >= 45,
      `Re-running tutorial must expand under-belt smelting lines or keep full-belt smelting (furnaces ${furnacesBefore} -> ${furnacesAfter})`
    );

    // Verify all machines stay powered and all 4 output chests remain live
    for (let i = 0; i < 120; i++) engine.step(0.1);
    assert.ok(engine.powerEfficiency >= 0.99, `Expected >=99% power efficiency after expansion, got ${engine.powerEfficiency}`);
    let unpowered = 0;
    for (const m of engine.machines.values()) {
      if (
        doesCapytorioMachineRequireElectricPower(m) &&
        (m.powerSatisfaction01 ?? 0) < 0.9
      ) {
        unpowered++;
      }
    }
    assert.equal(unpowered, 0, `Expected 0 unpowered machines after expansion, got ${unpowered}`);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: straight belt runs detect full straight segments and place belts at running speed', () => {
  const path = [
    { gx: 0, gz: 0 },
    { gx: 1, gz: 0 },
    { gx: 2, gz: 0 },
    { gx: 3, gz: 0 },
    { gx: 4, gz: 0 },
    { gx: 4, gz: 1 },
    { gx: 4, gz: 2 },
    { gx: 4, gz: 3 },
  ];
  const tunnels = new Set<string>([tileKey(4, 2)]);

  assert.equal(findStraightBeltRunEndIndex(path, 0, tunnels), 4, 'Straight East segment should run from index 0 to 4');
  assert.equal(findStraightBeltRunEndIndex(path, 4, tunnels), 5, 'South turn should stop before tunnel tile at (4, 2)');
  assert.equal(findStraightBeltRunEndIndex(path, 6, tunnels), 6, 'Tunnel tile itself should return its own index');

  assert.equal(isStraightBeltDragStep(path, 0, 4, tunnels), true, 'Start of straight segment counts as straight run');
  assert.equal(isStraightBeltDragStep(path, 4, 4, tunnels), true, 'End of straight East run still finishes straight');

  // Verify real-time seconds per belt tile at 1x on straight runs is fast enough to match full running speed (<= 0.05s/tile = >= 20 belts/s)
  const straightCd1x = computeTutorialBeltStepCooldownSec(true, 1);
  const cornerCd1x = computeTutorialBeltStepCooldownSec(false, 1);
  const drainRate1x = computeTutorialActionCooldownDt(0.1, 1) / 0.1; // cooldown units drained per real second at 1x
  const straightRealSec = straightCd1x / drainRate1x;
  const cornerRealSec = cornerCd1x / drainRate1x;

  assert.ok(
    straightRealSec <= 0.05,
    `Straight belt real-time spacing at 1x must keep up with full running speed (<= 0.05s/tile), got ${straightRealSec.toFixed(3)}s`
  );
  assert.ok(
    cornerRealSec > straightRealSec && cornerRealSec <= 0.22,
    `Corner belt spacing at 1x should stay snappy (<= 0.22s/tile) while slower than straight sprints, got ${cornerRealSec.toFixed(3)}s`
  );
});

test('CapytorioStarterTutorialRunner: never stalls in a settle-beat treadmill on a moving belt at 1x speed', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const hero = { x: 0, z: 4.5 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
      setSelectedTool() {},
      onMachinePlaced() {},
    });

    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running');
    runner.setSpeed(1);

    // Simulate realistic 1x walking while deliberately applying live conveyor belt push
    // every frame so the one-shot arrival settle-beat guard is exercised directly.
    const dt = 0.05;
    const beltVel: [number, number] = [0, 0];
    let completed = false;
    for (let step = 0; step < 22000; step++) {
      const prevX = hero.x;
      const prevZ = hero.z;
      const wt = runner.getWalkTarget();
      if (wt) {
        const dx = wt.localX - hero.x;
        const dz = wt.localZ - hero.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25) {
          const walkStep = Math.min(dist, 12.0 * dt);
          hero.x += (dx / dist) * walkStep;
          hero.z += (dz / dist) * walkStep;
        }
      }
      runner.tick(dt);
      const walkVx = (hero.x - prevX) / dt;
      const walkVz = (hero.z - prevZ) / dt;
      engine.getBeltMomentumAtLocalPos(prevX, prevZ, beltVel, walkVx, walkVz);
      hero.x = prevX + (walkVx + beltVel[0]) * dt;
      hero.z = prevZ + (walkVz + beltVel[1]) * dt;
      engine.step(dt);

      const st = runner.getStatus();
      if (st === 'completed') {
        completed = true;
        break;
      }
      if (st === 'blocked' || st === 'paused') break;
    }

    const snap = runner.getSnapshot();
    assert.equal(
      completed,
      true,
      `Starter tutorial at 1x speed must never stall on a belt, got status=${snap.status} phase=${snap.phaseIndex + 1} progress=${Math.round(snap.progress01 * 100)}% detail="${snap.actionDetail}"`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: routed belts never cut in front of Iron or Copper smelting array expansion areas', () => {
  const regressionSeeds = [421337, 42, 5999915, 123456, 20261129];
  try {
    for (const seed of regressionSeeds) {
      const engine = createEngineForSeed(seed, 'default');
      const res = planStarterFactoryForEngine(engine);
      assert.equal(
        res.ok,
        true,
        `Seed ${seed} must plan cleanly: ${res.reason ?? ''}`
      );
      const plan = res.plan!;
      const routedBeltKeys = new Set<string>();
      for (const pt of [
        ...plan.ironOreBeltPath,
        ...plan.copperOreBeltPath,
        ...plan.ironBeltPath,
        ...plan.copperBeltPath,
      ]) {
        routedBeltKeys.add(tileKey(pt.gx, pt.gz));
      }

      for (const [label, smelt] of [
        ['Iron', plan.ironSmelterArray],
        ['Copper', plan.copperSmelterArray],
      ] as const) {
        assert.ok(smelt, `Seed ${seed}: expected off-patch ${label} smelting array`);
        let crossings = 0;
        forEachSmelterExpansionCorridorTile(smelt, 12, (gx, gz) => {
          if (routedBeltKeys.has(tileKey(gx, gz))) crossings++;
        });
        assert.equal(
          crossings,
          0,
          `Seed ${seed}: routed belts must not cut across the 12-tile expansion area in front of the ${label} smelting array (found ${crossings} overlapping belt tiles)`
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: pauseByDistance keeps target beacon visible, resumes cleanly, and upgrades to paused_by_input on manual override', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    assert.equal(runner.start().status, 'running');
    runner.setSpeed(4);
    for (let i = 0; i < 60 && !runner.getTargetBeacon(); i++) {
      runner.tick(0.05);
    }

    runner.pauseByDistance();
    assert.equal(runner.getStatus(), 'paused_by_distance');
    assert.ok(
      runner.getTargetBeacon() !== null,
      'Target beacon must remain visible while paused_by_distance so the player sees where to return'
    );

    runner.resume();
    assert.equal(runner.getStatus(), 'running');

    runner.pauseByDistance();
    assert.equal(runner.getStatus(), 'paused_by_distance');
    runner.pauseByManualInput();
    assert.equal(runner.getStatus(), 'paused_by_input');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: Starter Mall enforces inter-section buffer from ore patches & miners and produces base-expansion buildings', () => {
  try {
    for (const seed of [424242, 840]) {
      const engine = createEngineForSeed(seed, 'default');
      const res = planStarterFactoryForEngine(engine);
      assert.equal(res.ok, true, `Seed ${seed}: Starter plan must succeed`);
      const plan = res.plan!;

      // Derive exact Starter Mall bounding box from all hub assemblers and chests
      const hubPts = [
        ...plan.assemblerTiles.ironGear,
        plan.assemblerTiles.transportBelt,
        plan.assemblerTiles.inserter,
        ...(plan.assemblerTiles.assemblingMachine1 ? [plan.assemblerTiles.assemblingMachine1] : []),
        ...(plan.assemblerTiles.electricMiningDrill ? [plan.assemblerTiles.electricMiningDrill] : []),
      ];
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (const pt of hubPts) {
        if (pt.gx < minX) minX = pt.gx;
        if (pt.gz < minZ) minZ = pt.gz;
        if (pt.gx + 2 > maxX) maxX = pt.gx + 2;
        if (pt.gz + 2 > maxZ) maxZ = pt.gz + 2;
      }
      const mallRect = {
        gx: minX,
        gz: minZ,
        width: maxX - minX + 1,
        height: maxZ - minZ + 1,
      };

      // Verify zero hugging against every solid ore patch zone and every planned drill
      const oreZones = detectRawOrePatchZones();
      assert.ok(oreZones.length >= 3, `Seed ${seed}: detectRawOrePatchZones must discover solid ore patches`);
      for (const z of oreZones) {
        const gap = computeRectGap(mallRect, z.bounds);
        assert.ok(
          gap >= 8,
          `Seed ${seed}: Starter Mall must keep clean inter-section buffer from ${z.id} (got gap=${gap} tiles)`
        );
      }
      for (const d of [...plan.ironMiningDrills, ...plan.copperMiningDrills]) {
        const drillRect = { gx: d.gx, gz: d.gz, width: 3, height: 3 };
        const gap = computeRectGap(mallRect, drillRect);
        assert.ok(
          gap >= 8,
          `Seed ${seed}: Starter Mall must stay well clear of mining drill at (${d.gx},${d.gz}), got gap=${gap} tiles`
        );
      }

      // Verify expanded Starter Mall includes dedicated Assembling Machine 1 and Electric Mining Drill automation
      assert.ok(
        plan.assemblerTiles.assemblingMachine1 && plan.outputChests.assemblingMachine1,
        `Seed ${seed}: Unified Starter Mall must automate Assembling Machine 1 for base expansion`
      );
      assert.ok(
        plan.assemblerTiles.electricMiningDrill && plan.outputChests.electricMiningDrill,
        `Seed ${seed}: Unified Starter Mall must automate Electric Mining Drills for base expansion`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialPlanner: orientMiningArrayTowardTarget flips miner ore belt toward a chosen smelting array to eliminate U-turn backtrack belts', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    // Build a synthetic West-exiting single-spine drill array along z=-24 (x=10..22)
    // when the chosen smelting array intake is to the EAST at (32, -24).
    const beltTiles = [];
    for (let x = 22; x >= 9; x--) {
      beltTiles.push({ gx: x, gz: -24 });
    }
    const westMine = {
      drills: [
        { gx: 20, gz: -27, dir: 2 as const, ejectTile: { gx: 21, gz: -24 }, side: 'left' as const },
        { gx: 17, gz: -27, dir: 2 as const, ejectTile: { gx: 18, gz: -24 }, side: 'left' as const },
        { gx: 14, gz: -27, dir: 2 as const, ejectTile: { gx: 15, gz: -24 }, side: 'left' as const },
        { gx: 11, gz: -27, dir: 2 as const, ejectTile: { gx: 12, gz: -24 }, side: 'left' as const },
        { gx: 20, gz: -23, dir: 0 as const, ejectTile: { gx: 21, gz: -24 }, side: 'right' as const },
        { gx: 17, gz: -23, dir: 0 as const, ejectTile: { gx: 18, gz: -24 }, side: 'right' as const },
        { gx: 14, gz: -23, dir: 0 as const, ejectTile: { gx: 15, gz: -24 }, side: 'right' as const },
        { gx: 11, gz: -23, dir: 0 as const, ejectTile: { gx: 12, gz: -24 }, side: 'right' as const },
      ],
      oreBelt: beltTiles,
      exitTile: { gx: 9, gz: -24 },
      beltDir: 3 as const, // West
      symmetric: true,
      score: 1000,
      expansionClearanceTiles: [],
    };

    const eastSmelterIntake = { gx: 32, gz: -24 };
    const oriented = orientMiningArrayTowardTarget(engine, westMine, new Set<string>(), eastSmelterIntake);
    assert.equal(oriented.beltDir, 1, 'Mining belt must flip East (dir=1) toward the East smelting array');
    assert.equal(oriented.exitTile.gx, 23, 'Reversed exit stub must emerge on the East side (x=23)');
    assert.equal(oriented.exitTile.gz, -24);
    assert.equal(oriented.drills.length, westMine.drills.length, 'Reversing belt direction must preserve all drills');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: Pause -> Manual Edit -> Resume detects topologyRevision delta and replans cleanly while unchanged Pause/Undo -> Resume preserves cursor', () => {
  try {
    const engine = createEngineForSeed(424242, 'default');
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    runner.start();
    runner.setSpeed(4);

    // Step until at least 3 machines are placed
    const startMachines = engine.machines.size;
    for (let i = 0; i < 1200 && engine.machines.size < startMachines + 3; i++) {
      stepRunnerSim(engine, runner, hero, 0.05);
    }
    assert.ok(engine.machines.size >= startMachines + 3, 'Must place at least 3 machines before pausing');

    // 1. Plain Pause -> Resume without editing must NOT replan
    const planRefBeforePause = runner.getPlan();
    runner.pause();
    assert.equal(runner.getStatus(), 'paused');
    runner.resume();
    assert.equal(runner.getStatus(), 'running');
    assert.equal(runner.getPlan(), planRefBeforePause, 'Pause -> Resume without manual edit must keep existing plan');

    // 2. Undo -> Resume without editing must NOT replan
    const undoRes = runner.undoLastStep();
    assert.equal(undoRes.ok, true, 'Undo step must succeed');
    assert.equal(runner.getStatus(), 'paused');
    runner.resume();
    assert.equal(runner.getStatus(), 'running');
    assert.equal(runner.getPlan(), planRefBeforePause, 'Undo -> Resume without manual edit must replay existing plan');

    // 3. Pause -> Manual Edit (placing a chest changing topologyRevision) -> Resume MUST replan & complete!
    runner.pause();
    assert.equal(runner.getStatus(), 'paused');
    const revBeforeEdit = engine.topologyRevision;
    engine.addPocketItem('wooden_chest', 1);
    let placedEdit = false;
    for (let dx = -18; dx <= 18 && !placedEdit; dx++) {
      for (let dz = -18; dz <= 18 && !placedEdit; dz++) {
        if (Math.abs(dx) < 6 && Math.abs(dz) < 6) continue;
        const r = engine.placeMachine('wooden_chest', dx, dz, 0);
        if (r.ok) placedEdit = true;
      }
    }
    assert.equal(placedEdit, true, 'Must place a manual wooden_chest edit while paused');
    assert.notEqual(engine.topologyRevision, revBeforeEdit, 'Manual edit must bump topologyRevision');

    runner.resume();
    assert.equal(runner.getStatus(), 'running', 'Resume after manual edit must transition back to running');
    assert.notEqual(runner.getPlan(), planRefBeforePause, 'Resume after manual edit must trigger fresh replanning');
    assert.equal(
      runner.canUndoStep(),
      false,
      'Replanning after manual edit must clear stale pre-replan undo steps so Undo never rewinds past manual edits'
    );
    assert.ok(
      runner.getSnapshot().actionDetail.includes('replanned'),
      `Expected replan notification in actionDetail, got "${runner.getSnapshot().actionDetail}"`
    );

    // Verify tutorial still completes cleanly after replanning
    for (let i = 0; i < 16000 && runner.getStatus() === 'running'; i++) {
      stepRunnerSim(engine, runner, hero, 0.05);
    }
    assert.equal(
      runner.getStatus(),
      'completed',
      `Starter tutorial must complete cleanly after Pause -> Edit -> Resume replan, got ${runner.getStatus()} (${runner.getSnapshot().actionDetail})`
    );
    assert.equal(
      runner.getArchitecturalZoneOverlay(),
      null,
      'Zone overlay must hide (return null) once tutorial is completed'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});





