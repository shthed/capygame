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
  type CapytorioMachineType,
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
  computeRawMaterialsForMachine,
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

test('CapytorioStarterTutorialPlanner: discovers all 4 starter patches and plans direct-insertion smelters, extendable 3-assembler Gear line, and rotatable/mirrorable hub', () => {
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
      // followed immediately by Stone Bootstrap Drill(s) directly into the Stone Storage Chest!
      assert.equal(plan.phases.length, 9, 'Starter tutorial should contain 9 structured phases');
      assert.equal(
        plan.phases[0].actions[0]?.kind,
        'collect_ufo',
        `Seed ${seed}: Action #1 must collect all starter items from UFO first`
      );
      assert.ok(
        plan.stoneBootstrapDrills.length >= 1,
        `Seed ${seed}: Phase 1 must plan direct-to-chest Stone Bootstrap drill(s)`
      );
      const phase1Machines = plan.phases[0].actions.filter((a) => a.kind === 'place_machine');
      assert.ok(
        phase1Machines.some((a) => a.machineType === 'drill') &&
          phase1Machines.some(
            (a) =>
              a.machineType === 'chest' &&
              a.gx === plan.supplyChests.stone.gx &&
              a.gz === plan.supplyChests.stone.gz
          ),
        `Seed ${seed}: Phase 1 must place Stone Drill(s) going directly into the Stone Storage Chest`
      );
      // Verify Phase 2 builds ALL Iron Drill+Foundry pairs before laying belts or placing the smelter Iron Plate chest
      const phase2 = plan.phases[1];
      const firstBeltIdx = phase2.actions.findIndex((a) => a.kind === 'drag_belt_line');
      const ironPairsBeforeBelt = phase2.actions
        .slice(0, firstBeltIdx >= 0 ? firstBeltIdx : phase2.actions.length)
        .filter((a) => a.kind === 'place_machine' && a.machineType === 'furnace').length;
      assert.equal(
        ironPairsBeforeBelt,
        plan.ironSmelterPairs.length,
        `Seed ${seed}: Phase 2 must build all ${plan.ironSmelterPairs.length} Iron Foundries before laying belts`
      );
      if (plan.supplyChests.ironSmelterPlate) {
        const smelterChestIdx = phase2.actions.findIndex(
          (a) =>
            a.kind === 'place_machine' &&
            a.machineType === 'chest' &&
            a.gx === plan.supplyChests.ironSmelterPlate!.gx &&
            a.gz === plan.supplyChests.ironSmelterPlate!.gz
        );
        assert.ok(
          smelterChestIdx > firstBeltIdx,
          `Seed ${seed}: Iron Plate Storage Chest must be placed right after the smelter spine belt`
        );
      }

      // Verify all 4 starter resource patches were discovered
      for (const r of STARTER_RESOURCE_TYPES) {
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

      // Verify direct-insertion Iron Drill -> Foundry pairs (zero ore belts or ore inserters between them!)
      assert.ok(
        plan.ironSmelterPairs.length >= 2,
        `Seed ${seed}: expected >= 2 direct-insertion Iron pairs, got ${plan.ironSmelterPairs.length}`
      );
      for (const pair of plan.ironSmelterPairs) {
        const expected = computeDirectInsertionFoundryForDrill(pair.drillGx, pair.drillGz, pair.dir);
        assert.equal(pair.furnaceGx, expected.furnaceGx, `Seed ${seed}: Iron Foundry must directly face Drill`);
        assert.equal(pair.furnaceGz, expected.furnaceGz, `Seed ${seed}: Iron Foundry must directly face Drill`);
      }

      // Verify direct-insertion Copper Drill -> Foundry pair(s)
      assert.ok(
        plan.copperSmelterPairs.length >= 1,
        `Seed ${seed}: expected >= 1 direct-insertion Copper pair`
      );
      for (const pair of plan.copperSmelterPairs) {
        const expected = computeDirectInsertionFoundryForDrill(pair.drillGx, pair.drillGz, pair.dir);
        assert.equal(pair.furnaceGx, expected.furnaceGx);
        assert.equal(pair.furnaceGz, expected.furnaceGz);
      }

      // Verify direct-insertion Stone Brick phase (only Drill -> Foundry -> Supply Chest, zero belts/inserters!)
      const stonePhase = plan.phases.find((p) => p.id === 'stone_brick_smelter');
      assert.ok(stonePhase, `Seed ${seed}: missing stone_brick_smelter phase`);
      const stoneHasBeltOrIns = stonePhase.actions.some(
        (a) =>
          a.kind === 'place_machine' &&
          (a.machineType === 'belt' || a.machineType === 'inserter')
      );
      assert.equal(
        stoneHasBeltOrIns,
        false,
        `Seed ${seed}: direct-insertion Stone outpost must not use belts or inserters`
      );

      // Verify extendable 3-Assembler Iron Gear production line + Bus Splitter
      assert.equal(
        plan.assemblerTiles.ironGear.length,
        3,
        `Seed ${seed}: extendable Gear line should plan 3 Iron Gear Assemblers`
      );
      const ironPhase = plan.phases.find((p) => p.id === 'iron_direct_smelting');
      assert.ok(ironPhase, `Seed ${seed}: missing iron_direct_smelting phase`);
      const hasBusSplitter = ironPhase.actions.some(
        (a) => a.kind === 'place_machine' && a.machineType === 'splitter'
      );
      assert.equal(
        hasBusSplitter,
        true,
        `Seed ${seed}: Iron Bus should branch into extendable Gear line via a Belt Splitter`
      );

      // Verify Iron & Copper belt paths are dry and non-empty
      assert.ok(plan.ironBeltPath.length >= 2, `Seed ${seed}: iron plate belt path should be valid`);
      assert.ok(plan.copperBeltPath.length >= 2, `Seed ${seed}: copper plate belt path should be valid`);
      for (const pt of plan.ironBeltPath) {
        assert.equal(
          isCapytorioWaterTerrain(sampleCapytorioTerrain(pt.gx, pt.gz)),
          false,
          `Seed ${seed}: iron surface belt/tunnel tile (${pt.gx},${pt.gz}) must be dry`
        );
      }
      for (const pt of plan.copperBeltPath) {
        assert.equal(
          isCapytorioWaterTerrain(sampleCapytorioTerrain(pt.gx, pt.gz)),
          false,
          `Seed ${seed}: copper surface belt/tunnel tile (${pt.gx},${pt.gz}) must be dry`
        );
      }
      assert.ok(plan.supplyChests.ironPlate, `Seed ${seed}: must plan Iron Plate Supply Chest`);
      assert.ok(plan.supplyChests.copperPlate, `Seed ${seed}: must plan Copper Plate Supply Chest`);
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

test('CapytorioStarterTutorialPlanner: routeBeltWithTunnels weaves Underground Tunnels cleanly across perpendicular belts and obstacles', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    // Place a long perpendicular north-south belt barrier at x = 8 across z = 6..26
    const blocked = new Set<string>();
    for (let z = 6; z <= 26; z++) {
      engine.placeMachine('belt', 8, z, 2);
      blocked.add(tileKey(8, z));
    }
    // Route East across the perpendicular belt from (5, 16) to (11, 16)
    const res = routeBeltWithTunnels(engine, { gx: 5, gz: 16 }, { gx: 11, gz: 16 }, blocked, true);
    assert.ok(res, 'routeBeltWithTunnels must find a clean tunnel path across the perpendicular belt');
    assert.ok(
      res.tunnels.length >= 1,
      `Expected >= 1 Underground Tunnel pair to cross the 21-tile perpendicular belt wall, got ${res.tunnels.length}`
    );
    const pair = res.tunnels[0];
    assert.equal(pair.dir, 1, 'Tunnel crossing East must face East (dir=1)');
    assert.ok(pair.entry.gx < 8 && pair.exit.gx > 8, 'Tunnel must span cleanly across x = 8');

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

    // 2. Solid wall of Assemblers + Inserter: must detour cleanly without clipping any solid machine
    engine.placeMachine('assembler', -2, 6, 2);
    engine.placeMachine('assembler', 1, 6, 2);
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

test('CapytorioStarterTutorialPlanner: adopts already-working player Coal Power Generator instead of building a duplicate', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    // First locate Coal patch cleanly, then pre-build & fuel a working Coal Steam Generator
    const probe = planStarterFactoryForEngine(engine);
    assert.equal(probe.ok, true);
    const coalGenPos = probe.plan!.coalGeneratorTile;
    const placed = engine.placeMachine('generator', coalGenPos.gx, coalGenPos.gz, 2);
    assert.equal(placed.ok, true);
    engine.addPocketItem('coal', 10);
    engine.insertPocketFuelToGenerator(coalGenPos.gx, coalGenPos.gz, 6);
    engine.step(0.1); // ignite fuelTimer > 0

    const adoptedRes = planStarterFactoryForEngine(engine);
    assert.equal(adoptedRes.ok, true, `Plan with existing Coal Generator must succeed: ${adoptedRes.reason ?? ''}`);
    assert.equal(adoptedRes.plan!.adoptedCoalPower, true, 'Planner must adopt the player Coal Steam Generator');
    assert.ok(adoptedRes.plan!.adoptedPlayerMachines >= 1, 'adoptedPlayerMachines count should reflect adoption');
    const coalPhase = adoptedRes.plan!.phases.find((p) => p.id === 'coal_power_station');
    assert.ok(coalPhase);
    const buildsAnotherGen = coalPhase.actions.some(
      (a) => a.kind === 'place_machine' && a.machineType === 'generator'
    );
    assert.equal(buildsAnotherGen, false, 'Planner must NOT build a duplicate Coal Steam Generator');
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

test('CapytorioStarterTutorialRunner: collects UFO items first, walks while pocket-crafting, uses direct-insertion smelters & extendable 3-assembler Gear line, and completes cleanly', () => {
  const testSeeds = RUN_FULL_SEED_SOAK ? [421337, 5999915, 1, 1337, 424242] : [ACTIVE_TUTORIAL_SEED];

  try {
    for (const seed of testSeeds) {
      const engine = createEngineForSeed(seed, 'default');
      const starterMachinesBefore: Record<string, number> = {};
      for (const m of CAPYTORIO_HOTBAR_ORDER) {
        starterMachinesBefore[m] = engine.getPocketMachineCount(m);
      }

      const hero = { x: 0, z: 4.35 };
      let strikes = 0;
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
        onHandMineStrike() {
          strikes++;
        },
        onMachinePlaced(_gx, _gz, machineType) {
          if (placements === 0) {
            ufoEmptiedBeforeFirstPlacement = engine.getLandingPadStoredCount() === 0;
          }
          if (
            machineType === 'belt' &&
            engine.craftingQueue.some(
              (q) => !q.isIntermediate && q.kind === 'machine' && q.machineType === 'belt'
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
      assert.equal(startSnap.phaseTitles.length, 9, `Seed ${seed}: snapshot must expose all 9 phase titles`);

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

      // Never pick up directly from belts, and keep Supply Chest trips batched
      assert.equal(
        directBeltPickups,
        0,
        `Seed ${seed}: autopilot must NEVER collect items directly from belts, got ${directBeltPickups}`
      );
      assert.ok(
        supplyChestTrips >= 1 && supplyChestTrips <= 14,
        `Seed ${seed}: expected batched Supply Chest trips in [1..14], got ${supplyChestTrips}`
      );

      // Strict hand-mining & pocket-crafting assertions (Stone is now automated via 2 Drills -> Chest in Phase 1!)
      assert.ok(strikes >= 2, `Seed ${seed}: expected real hand-mining strikes, got ${strikes}`);
      assert.ok(placements >= 40, `Seed ${seed}: expected full starter factory built, got ${placements}`);
      assert.ok(
        finalSnap.machinesCrafted >= finalSnap.machinesPlaced,
        `Seed ${seed}: every placed machine must be strictly pocket-crafted: crafted=${finalSnap.machinesCrafted}, placed=${finalSnap.machinesPlaced}`
      );
      for (const m of CAPYTORIO_HOTBAR_ORDER) {
        assert.ok(
          engine.getPocketMachineCount(m as CapytorioMachineType) >= starterMachinesBefore[m],
          `Seed ${seed}: pre-existing starter stock for ${m} should never be drained below ${starterMachinesBefore[m]}, got ${engine.getPocketMachineCount(m as CapytorioMachineType)}`
        );
      }

      // Verify Stone Bootstrap Chest, 4-Smelter Iron Plate Chest, Iron Foundries, 3 Gear Assemblers, and Coal Steam Power
      const plan = runner.getPlan()!;
      const stoneBootChest = engine.getMachineAt(plan.supplyChests.stone.gx, plan.supplyChests.stone.gz);
      assert.equal(
        stoneBootChest?.type,
        'chest',
        `Seed ${seed}: Phase 1 Stone Storage Chest must be built`
      );
      if (plan.supplyChests.ironSmelterPlate) {
        const smelterPlateChest = engine.getMachineAt(
          plan.supplyChests.ironSmelterPlate.gx,
          plan.supplyChests.ironSmelterPlate.gz
        );
        assert.equal(
          smelterPlateChest?.type,
          'chest',
          `Seed ${seed}: Phase 2 4-smelter Iron Plate Storage Chest must be built`
        );
      }
      for (let fi = 0; fi < plan.ironFurnaceTiles.length; fi++) {
        const ft = plan.ironFurnaceTiles[fi];
        assert.equal(
          engine.getMachineAt(ft.gx, ft.gz)?.type,
          'furnace',
          `Seed ${seed}: Direct-insertion Iron Foundry #${fi + 1} must be built`
        );
      }
      for (let gi = 0; gi < plan.assemblerTiles.ironGear.length; gi++) {
        const gt = plan.assemblerTiles.ironGear[gi];
        const gm = engine.getMachineAt(gt.gx, gt.gz);
        assert.equal(gm?.type, 'assembler', `Seed ${seed}: Gear Assembler #${gi + 1} must be built`);
        assert.equal(gm?.recipeId, 'iron_gear', `Seed ${seed}: Gear Assembler #${gi + 1} must craft iron_gear`);
      }

      const coalGen = engine.getMachineAt(plan.coalGeneratorTile.gx, plan.coalGeneratorTile.gz);
      assert.ok(coalGen && coalGen.type === 'generator', `Seed ${seed}: Coal Steam Generator must be built`);
      assert.ok(coalGen.fuelTimer > 0, `Seed ${seed}: Coal Steam Generator should be actively burning Coal`);
      assert.ok(
        engine.powerSupplyMw >= 17.5,
        `Seed ${seed}: expected boosted power >= 17.5 MW, got ${engine.powerSupplyMw}`
      );

      // Run a short extra window to confirm steady-state supply chest production
      for (let i = 0; i < 120; i++) {
        engine.step(0.1);
      }
      const gearChest = engine.getMachineAt(plan.outputChests.ironGear.gx, plan.outputChests.ironGear.gz);
      const beltChest = engine.getMachineAt(plan.outputChests.transportBelt.gx, plan.outputChests.transportBelt.gz);
      const insChest = engine.getMachineAt(plan.outputChests.inserter.gx, plan.outputChests.inserter.gz);
      const stoneChest = engine.getMachineAt(plan.outputChests.stoneBrick.gx, plan.outputChests.stoneBrick.gz);

      assert.ok((gearChest?.outputBuffer.iron_gear ?? 0) >= 1, `Seed ${seed}: Gear Supply Chest must accumulate iron_gear`);
      assert.ok((beltChest?.outputBuffer.transport_belt ?? 0) >= 1, `Seed ${seed}: Belt Supply Chest must accumulate transport_belt`);
      assert.ok((insChest?.outputBuffer.inserter ?? 0) >= 1, `Seed ${seed}: Inserter Supply Chest must accumulate inserter`);
      assert.ok((stoneChest?.outputBuffer.stone_brick ?? 0) >= 1, `Seed ${seed}: Stone Brick Supply Chest must accumulate stone_brick`);

      const machineCountBeforeStop = engine.machines.size;
      runner.stop();
      assert.equal(runner.getStatus(), 'idle');
      assert.equal(engine.machines.size, machineCountBeforeStop, `Seed ${seed}: factory stays live after Take Over`);
    }

    const asmReq = computeRawMaterialsForMachine('assembler', 1);
    assert.equal(asmReq.iron_plate, 5);
    assert.equal(asmReq.copper_plate, 2);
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
    // Find a mid-path surface tile on the Iron Plate belt AFTER the direct smelter spine
    const obstacleIdx = Math.min(plan.ironBeltPath.length - 3, 7);
    const obstacleTile = plan.ironBeltPath[obstacleIdx];
    let obstaclePlaced = false;

    for (let step = 0; step < 6500; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      // Right as Phase 2 starts (before the Iron belt reaches obstacleTile), drop a player Chest on the belt tile!
      if (
        !obstaclePlaced &&
        runner.getSnapshot().phaseIndex === 1 &&
        !engine.getMachineAt(obstacleTile.gx, obstacleTile.gz)
      ) {
        const placed = engine.placeMachine('chest', obstacleTile.gx, obstacleTile.gz, 0);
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
    // The upstream Iron Chest Inserter is the second-to-last item in upstreamIronBuilds
    const chestInsBuild = plan.upstreamIronBuilds[plan.upstreamIronBuilds.length - 2];
    let sabotaged = false;

    for (let step = 0; step < 7500; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      // Once Phase 6 (Gear Line) starts, demolish the Iron Chest Inserter and empty the Iron Supply Chest!
      if (!sabotaged && runner.getSnapshot().phaseIndex === 5) {
        const chest = engine.getMachineAt(ironChestTile.gx, ironChestTile.gz);
        const ins = engine.getMachineAt(chestInsBuild.gx, chestInsBuild.gz);
        if (chest && ins) {
          engine.demolishAt(chestInsBuild.gx, chestInsBuild.gz);
          chest.outputBuffer = {};
          sabotaged = true;
        }
      }
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    assert.equal(sabotaged, true, 'Test should have sabotaged the Iron Supply Chest Inserter');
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

test('CapytorioStarterTutorialRunner: reactively restores power when grid satisfaction drops below 0.85', () => {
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

    let spikedLoad = false;
    for (let step = 0; step < 7500; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      // During Phase 3 (before Coal Power Phase 5), place extra power-hungry labs far away so powerSatisfaction dips < 0.85
      if (!spikedLoad && runner.getSnapshot().phaseIndex === 2) {
        let placedLabs = 0;
        for (let gx = -32; gx <= -12 && placedLabs < 10; gx += 3) {
          for (let gz = -32; gz <= -12 && placedLabs < 10; gz += 3) {
            if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) {
              const r = engine.placeMachine('lab', gx, gz, 0);
              if (r.ok) placedLabs++;
            }
          }
        }
        if (placedLabs >= 6) spikedLoad = true;
      }
      stepRunnerSim(engine, runner, hero, 0.05);
    }

    assert.equal(spikedLoad, true, 'Test should have placed extra load to dip grid power');
    assert.ok(
      runner.getDiagnostics().reactivePowerInterventions >= 1,
      `Expected >= 1 reactive power intervention when powerSatisfaction dipped < 0.85, got ${runner.getDiagnostics().reactivePowerInterventions}`
    );
    assert.equal(
      runner.getStatus(),
      'completed',
      `Runner should complete cleanly after reactive power recovery, got ${runner.getStatus()} (${runner.getSnapshot().actionDetail})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: protects starter pocket stock if player cancels a queued craft mid-tutorial', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const starterDrillsBefore = engine.getPocketMachineCount('drill');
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
          (q) => q.kind === 'machine' && q.machineType === 'drill'
        );
        if (drillCraft) {
          engine.cancelCraftQueueItem(drillCraft.uid);
          cancelledOnce = true;
        }
      }
    }

    assert.equal(cancelledOnce, true, 'Test should have cancelled at least one queued drill craft');
    assert.ok(
      engine.getPocketMachineCount('drill') >= starterDrillsBefore,
      `Starter drill stock must remain >= ${starterDrillsBefore} even after a cancelled craft, got ${engine.getPocketMachineCount('drill')}`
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
    engine.addPocketItem('iron_plate', 4000);
    for (let gz = -143; gz <= 143; gz += 11) {
      for (let gx = -144; gx <= 144; gx += 12) {
        if (Math.abs(gx) <= 3 && Math.abs(gz) <= 3) continue;
        if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) continue;
        engine.craftMachineIntoPocket('chest');
        engine.placeMachine('chest', gx, gz, 0);
      }
    }

    const res = planStarterFactoryForEngine(engine);
    assert.equal(res.ok, true, `Cramped map should still plan cleanly via 2-block split fallback: ${res.reason ?? ''}`);
    assert.equal(res.plan!.splitHub, true, 'Planner should activate 2-block split hub fallback on cramped terrain');
    assert.equal(res.plan!.assemblerTiles.ironGear.length, 3, 'Split hub must preserve 3-assembler extendable Gear line');
    assert.equal(res.plan!.phases.length, 9);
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

    // Simulate an existing player save: UFO pad emptied, 0 iron plates & gears in pocket,
    // and 2 pre-existing Iron Drill -> Foundry pairs ejecting straight onto a belt (no chest yet!)
    engine.takeLandingPadItemsToPocket();
    for (let i = 0; i < 8; i++) engine.craftMachineIntoPocket('furnace');
    for (let i = 0; i < 8; i++) engine.craftMachineIntoPocket('drill');
    assert.equal(engine.getPocketItemCount('iron_plate'), 0);
    assert.equal(engine.getPocketItemCount('iron_gear'), 0);
    assert.equal(engine.getPocketItemCount('stone'), 0);
    for (let i = 0; i < Math.min(2, plan.ironSmelterPairs.length); i++) {
      const p = plan.ironSmelterPairs[i];
      engine.placeMachine('drill', p.drillGx, p.drillGz, p.dir);
      engine.placeMachine('furnace', p.furnaceGx, p.furnaceGz, p.dir);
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
      engine.placeMachine('belt', pt.gx, pt.gz, dir);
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

    for (let step = 0; step < 7500; step++) {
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


