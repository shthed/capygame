import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../CapytorioFactoryEngine';
import {
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../CapytorioData';
import {
  getActiveCapytorioMapGen,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioTerrain,
  setActiveCapytorioMapGen,
} from './CapytorioTerrainGen';
import {
  cloneCapytorioMapGenConfig,
  createCapytorioMapPreset,
  type CapytorioMapPresetId,
} from './FactorioMapExchangeCodec';
import {
  computeDirectInsertionFoundryForDrill,
  planStarterFactoryForEngine,
  routeBeltWithTunnels,
  routeWalkableHeroPath,
  STARTER_RESOURCE_TYPES,
  tileKey,
} from './CapytorioStarterTutorialPlanner';
import {
  CapytorioStarterTutorialRunner,
  computeRawMaterialsForItem,
} from './CapytorioStarterTutorialRunner';

function createEngineForSeed(
  seed: number,
  preset: CapytorioMapPresetId = 'default'
): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine();
  const cfg = createCapytorioMapPreset(preset, seed);
  engine.applyMapGenConfig(cfg, true);
  return engine;
}

function stepRunnerSim(
  engine: CapytorioFactoryEngine,
  runner: CapytorioStarterTutorialRunner,
  hero: { x: number; z: number },
  dt: number = 0.05
): void {
  const wt = runner.getWalkTarget();
  if (wt) {
    const dx = wt.localX - hero.x;
    const dz = wt.localZ - hero.z;
    const dist = Math.hypot(dx, dz);
    const walkStep = Math.min(dist, 22 * runner.getSpeed() * dt);
    if (dist > 1e-4) {
      hero.x += (dx / dist) * walkStep;
      hero.z += (dz / dist) * walkStep;
    }
  }
  runner.tick(dt);
  engine.step(dt * runner.getSpeed());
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
        plan.phases[0].actions[0]?.kind,
        'collect_ufo',
        `Seed ${seed}: Action #1 must collect all starter items from UFO first`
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
      // Verify Phase 2 builds ALL Iron Drill+Electric furnace pairs before laying belts,
      // and places EXACTLY ONE Iron plate Iron chest (no duplicate Hub chest)!
      const phase2 = plan.phases[1];
      const firstBeltIdx = phase2.actions.findIndex((a) => a.kind === 'drag_belt_line');
      const ironPairsBeforeBelt = phase2.actions
        .slice(0, firstBeltIdx >= 0 ? firstBeltIdx : phase2.actions.length)
        .filter((a) => a.kind === 'place_machine' && a.machineType === 'furnace').length;
      assert.equal(
        ironPairsBeforeBelt,
        plan.ironSmelterPairs.length,
        `Seed ${seed}: Phase 2 must build all ${plan.ironSmelterPairs.length} Iron Electric furnaces before laying belts`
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
        `Seed ${seed}: Canonical Iron plate Iron chest must be placed right after the Iron smelter spine belt`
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

      // Verify direct-insertion Iron Drill -> 3x3 Electric furnace pairs (zero ore belts or ore inserters between them!)
      assert.ok(
        plan.ironSmelterPairs.length >= 2,
        `Seed ${seed}: expected >= 2 direct-insertion Iron pairs, got ${plan.ironSmelterPairs.length}`
      );
      for (const pair of plan.ironSmelterPairs) {
        const expected = computeDirectInsertionFoundryForDrill(pair.drillGx, pair.drillGz, pair.dir);
        assert.equal(pair.furnaceGx, expected.furnaceGx, `Seed ${seed}: Iron Electric furnace must directly face Drill`);
        assert.equal(pair.furnaceGz, expected.furnaceGz, `Seed ${seed}: Iron Electric furnace must directly face Drill`);
      }

      // Verify direct-insertion Copper Drill -> 3x3 Electric furnace pair(s)
      assert.ok(
        plan.copperSmelterPairs.length >= 1,
        `Seed ${seed}: expected >= 1 direct-insertion Copper pair`
      );
      for (const pair of plan.copperSmelterPairs) {
        const expected = computeDirectInsertionFoundryForDrill(pair.drillGx, pair.drillGz, pair.dir);
        assert.equal(pair.furnaceGx, expected.furnaceGx);
        assert.equal(pair.furnaceGz, expected.furnaceGz);
      }

      // Verify extendable 3-Assembler Iron gear wheel production line + Bus Splitter
      assert.equal(
        plan.assemblerTiles.ironGear.length,
        3,
        `Seed ${seed}: extendable Gear line should plan 3 Iron gear wheel Assembling machines`
      );
      const ironPhase = plan.phases.find((p) => p.id === 'iron_direct_smelting');
      assert.ok(ironPhase, `Seed ${seed}: missing iron_direct_smelting phase`);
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

      // Verify UFO starter salvage was collected completely FIRST before building anything
      assert.equal(
        ufoEmptiedBeforeFirstPlacement,
        true,
        `Seed ${seed}: all starter items must be collected from the UFO Landing Pad before first machine placement`
      );

      // Verify walk-while-pocket-crafting and streaming belt placement happened naturally during the run!
      assert.ok(
        walkedWhileCraftingCount >= 5,
        `Seed ${seed}: Capybara should walk toward build sites while pocket-crafting, saw ${walkedWhileCraftingCount} ticks`
      );
      assert.ok(
        beltsPlacedWhileCrafting >= 1,
        `Seed ${seed}: autopilot should start placing belts while remaining belts are still crafting, saw ${beltsPlacedWhileCrafting}`
      );

      // Never pick up directly from belts, and keep Iron chest trips batched
      assert.equal(
        directBeltPickups,
        0,
        `Seed ${seed}: autopilot must NEVER collect items directly from belts, got ${directBeltPickups}`
      );
      assert.ok(
        supplyChestTrips >= 0 && supplyChestTrips <= 14,
        `Seed ${seed}: expected batched Iron chest trips in [0..14], got ${supplyChestTrips}`
      );

      // Strict acquired-stock assertions: every placed machine comes from pocket-crafting or UFO salvage
      assert.ok(placements >= 40, `Seed ${seed}: expected full starter factory built, got ${placements}`);
      assert.ok(
        finalSnap.machinesFromUfo >= 16,
        `Seed ${seed}: UFO salvage must credit at least 16 Electric furnaces, got ${finalSnap.machinesFromUfo}`
      );
      assert.ok(
        finalSnap.machinesCrafted + finalSnap.machinesFromUfo >= finalSnap.machinesPlaced,
        `Seed ${seed}: every placed machine must be pocket-crafted or salvaged from UFO: crafted=${finalSnap.machinesCrafted}, ufo=${finalSnap.machinesFromUfo}, placed=${finalSnap.machinesPlaced}`
      );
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

      // Run a short extra window to confirm steady-state Iron chest production
      // (22s accounts for authentic 100-stack upstream Gear/Belt chests on long-belt seeds)
      for (let i = 0; i < 220; i++) {
        engine.step(0.1);
      }
      const gearChest = engine.getMachineAt(plan.outputChests.ironGear.gx, plan.outputChests.ironGear.gz);
      const beltChest = engine.getMachineAt(plan.outputChests.transportBelt.gx, plan.outputChests.transportBelt.gz);
      const insChest = engine.getMachineAt(plan.outputChests.inserter.gx, plan.outputChests.inserter.gz);
      const stoneChest = engine.getMachineAt(plan.outputChests.stoneBrick.gx, plan.outputChests.stoneBrick.gz);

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
    // Find a mid-path surface tile on the Iron plate belt AFTER the direct smelter spine
    const obstacleIdx = Math.min(plan.ironBeltPath.length - 3, 7);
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
      stepRunnerSim(engine, runner, hero, 0.05);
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

test('CapytorioStarterTutorialRunner: recovers from empty-chest stall by self-repairing a sabotaged upstream link', () => {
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
    const ironChestTile = plan.supplyChests.ironPlate;
    // The upstream Iron chest Inserter is the second-to-last item in upstreamIronBuilds
    const chestInsBuild = plan.upstreamIronBuilds[plan.upstreamIronBuilds.length - 2];
    let sabotaged = false;

    for (let step = 0; step < 7500; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      // Once Phase 4 (Gear Line) starts, demolish the Iron chest Inserter, empty the Iron plate chest,
      // and drain remaining pocket iron plates/gears so the runner must restock from the sabotaged chest!
      if (!sabotaged && runner.getSnapshot().phaseIndex === 3) {
        const chest = engine.getMachineAt(ironChestTile.gx, ironChestTile.gz);
        const ins = engine.getMachineAt(chestInsBuild.gx, chestInsBuild.gz);
        if (chest && ins) {
          engine.demolishAt(chestInsBuild.gx, chestInsBuild.gz);
          chest.outputBuffer = {};
          const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
          delete pocket.iron_plate;
          delete pocket.iron_gear_wheel;
          sabotaged = true;
        }
      }
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    assert.equal(sabotaged, true, 'Test should have sabotaged the Iron plate chest Inserter');
    assert.equal(
      runner.getStatus(),
      'completed',
      `Runner should diagnose empty-chest stall, repair upstream link, and complete cleanly, got ${runner.getStatus()} (${runner.getSnapshot().actionDetail})`
    );
    assert.ok(
      runner.getDiagnostics().upstreamRepairsCompleted >= 1,
      `Expected >= 1 upstream self-repair completed, got ${runner.getDiagnostics().upstreamRepairsCompleted}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: protects starter pocket stock if player cancels a queued craft mid-tutorial', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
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

    let cancelledOnce = false;
    for (let step = 0; step < 3000; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      stepRunnerSim(engine, runner, hero, 0.05);
      if (!cancelledOnce && engine.craftingQueue.length > 0) {
        const drillCraft = engine.craftingQueue.find(
          (q) => q.kind === 'recipe' && q.resultId === 'electric_mining_drill'
        );
        if (drillCraft) {
          engine.cancelCraftQueueItem(drillCraft.uid);
          cancelledOnce = true;
        }
      }
    }

    assert.equal(cancelledOnce, true, 'Test should have cancelled at least one queued drill craft');
    assert.ok(
      engine.getPocketItemCount('electric_mining_drill') >= starterDrillsBefore,
      `Starter drill stock must remain >= ${starterDrillsBefore} even after a cancelled craft, got ${engine.getPocketItemCount('electric_mining_drill')}`
    );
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
    for (let i = 0; i < Math.min(2, plan.ironSmelterPairs.length); i++) {
      const p = plan.ironSmelterPairs[i];
      engine.placeMachine('electric_mining_drill', p.drillGx, p.drillGz, p.dir);
      engine.placeMachine('electric_furnace', p.furnaceGx, p.furnaceGz, p.dir);
    }
    for (let bi = 0; bi < Math.min(5, plan.ironBeltPath.length); bi++) {
      const pt = plan.ironBeltPath[bi];
      const next = plan.ironBeltPath[bi + 1];
      let dir: 0 | 1 | 2 | 3 = 2;
      if (next) {
        const dx = next.gx - pt.gx;
        const dz = next.gz - pt.gz;
        dir = dx > 0 ? 1 : dx < 0 ? 3 : dz > 0 ? 2 : 0;
      }
      engine.placeMachine('transport_belt', pt.gx, pt.gz, dir);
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


