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
  planStarterFactoryForEngine,
  routeWalkableHeroPath,
  STARTER_RESOURCE_TYPES,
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

test('CapytorioStarterTutorialPlanner: discovers all 4 starter patches and plans water-free collision-free layouts across 25+ real Nauvis seeds and all 5 presets', () => {
  const seeds = [
    421337, 5999915, 1, 7, 42, 100, 1337, 2024, 7777, 12345,
    54321, 99999, 123456, 314159, 424242, 654321, 777777, 999999,
    1234567, 20261129, 3141592, 5555555, 8888888, 9876543, 13579246,
  ];
  const presets: CapytorioMapPresetId[] = [
    'default',
    'rich_resources',
    'rail_world',
    'island',
    'desert_frontier',
  ];

  try {
    for (const seed of seeds) {
      const engine = createEngineForSeed(seed, 'default');
      assert.equal(
        getActiveCapytorioMapGen().seed,
        seed,
        `Active map gen seed must actually be ${seed}`
      );

      const res = planStarterFactoryForEngine(engine);
      assert.equal(res.ok, true, `Seed ${seed} should plan cleanly: ${res.reason ?? ''}`);
      assert.ok(res.plan, `Seed ${seed} should return a plan`);
      const plan = res.plan;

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

      // Verify Iron & Copper belt paths are dry, non-empty, and never cross each other
      assert.ok(plan.ironBeltPath.length >= 4, `Seed ${seed}: iron belt path should include hub bus`);
      assert.ok(plan.copperBeltPath.length >= 1, `Seed ${seed}: copper belt path should be valid`);
      const ironSet = new Set(plan.ironBeltPath.map((p) => `${p.gx},${p.gz}`));
      for (const cp of plan.copperBeltPath) {
        assert.equal(
          ironSet.has(`${cp.gx},${cp.gz}`),
          false,
          `Seed ${seed}: copper belt must not collide with iron belt at (${cp.gx},${cp.gz})`
        );
        assert.equal(
          isCapytorioWaterTerrain(sampleCapytorioTerrain(cp.gx, cp.gz)),
          false,
          `Seed ${seed}: copper belt tile must be dry`
        );
      }

      assert.equal(plan.phases.length, 9, 'Starter tutorial should contain 9 structured phases');

      // Verify 4 Iron Electric Foundries in a straight row with no weird splitter
      assert.equal(
        plan.ironFurnaceTiles.length,
        4,
        `Seed ${seed}: should plan 4 Iron Electric Foundries in a row`
      );
      const rowGz = plan.ironFurnaceTiles[0].gz;
      for (let i = 0; i < plan.ironFurnaceTiles.length; i++) {
        assert.equal(
          plan.ironFurnaceTiles[i].gz,
          rowGz,
          `Seed ${seed}: all 4 Iron Foundries must sit on the same straight row`
        );
        if (i > 0) {
          assert.equal(
            plan.ironFurnaceTiles[i].gx - plan.ironFurnaceTiles[i - 1].gx,
            2,
            `Seed ${seed}: Iron Foundries must be cleanly spaced 2 tiles apart in a row`
          );
        }
      }
      const ironPhase = plan.phases.find((p) => p.id === 'iron_mining_smelting');
      assert.ok(ironPhase, `Seed ${seed}: missing iron_mining_smelting phase`);
      const hasSplitter = ironPhase.actions.some(
        (a) => a.kind === 'place_machine' && a.machineType === 'splitter'
      );
      assert.equal(
        hasSplitter,
        false,
        `Seed ${seed}: 4-smelter row should not use a splitter`
      );
      assert.ok(plan.supplyChests.ironPlate, `Seed ${seed}: must plan Iron Plate Supply Chest`);
      assert.ok(plan.supplyChests.copperPlate, `Seed ${seed}: must plan Copper Plate Supply Chest`);
    }

    // Also validate all 5 map-gen presets on representative seeds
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

test('CapytorioStarterTutorialPlanner: routeWalkableHeroPath navigates cleanly around solid buildings, water, and the UFO pad', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    // Build a 3-building solid wall across z = 6 from x = -3 to x = 3
    engine.placeMachine('assembler', -2, 6, 2);
    engine.placeMachine('assembler', 1, 6, 2);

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
        Boolean(m && (m.type === 'assembler' || m.type === 'furnace' || m.type === 'drill')),
        false,
        `Waypoint (${pt.gx},${pt.gz}) must not pass through solid machinery`
      );
    }
    const last = path[path.length - 1];
    assert.equal(last.gx, 0);
    assert.equal(last.gz, 9);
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

test('CapytorioStarterTutorialRunner: strictly hand-mines and pocket-crafts every machine and builds a live factory producing gears, belts, inserters, stone bricks, and coal power across multiple real seeds', () => {
  // Covers default (421337), previously belt-starved (1), previously deadlocking (1337, 424242),
  // and previously planner-blocked close/inverted patches (5999915).
  const testSeeds = [421337, 5999915, 1, 1337, 424242];

  try {
    for (const seed of testSeeds) {
      const engine = createEngineForSeed(seed, 'default');

      // Record starter pocketMachines BEFORE running tutorial — strict hand-mine/pocket-craft
      // must NEVER consume pre-existing starter machines without crafting replacements!
      const starterMachinesBefore: Record<string, number> = {};
      for (const m of CAPYTORIO_HOTBAR_ORDER) {
        starterMachinesBefore[m] = engine.getPocketMachineCount(m);
      }

      const hero = { x: 0, z: 4.35 };
      let strikes = 0;
      let placements = 0;
      let completedSnap = null as ReturnType<CapytorioStarterTutorialRunner['getSnapshot']> | null;

      const runner = new CapytorioStarterTutorialRunner(engine, {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
        onHandMineStrike() {
          strikes++;
        },
        onMachinePlaced() {
          placements++;
        },
        onCompleted(snap) {
          completedSnap = snap;
        },
      });

      const startSnap = runner.start();
      assert.equal(startSnap.status, 'running', `Seed ${seed}: runner must start cleanly`);
      assert.equal(startSnap.phaseTitles.length, 9, `Seed ${seed}: snapshot must expose all 9 phase titles`);

      if (seed === 421337) {
        // Verify pause, resume, speed, and manual-input pause transitions on default seed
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

      // Spy on direct belt pickups & Supply Chest collections to guarantee:
      // 1) Autopilot NEVER grabs items directly off belts
      // 2) Autopilot stocks up in full-phase batches from Supply Chests (not ping-ponging 1-2 plates at a time)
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
      const maxSteps = 6000;
      for (let step = 0; step < maxSteps; step++) {
        if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;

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

      const finalSnap = runner.getSnapshot();
      assert.equal(
        finalSnap.status,
        'completed',
        `Seed ${seed}: expected autopilot to complete cleanly, got status=${finalSnap.status}, detail="${finalSnap.actionDetail}", reason="${finalSnap.blockedReason ?? ''}"`
      );
      assert.ok(completedSnap !== null, `Seed ${seed}: onCompleted callback must fire`);

      // Never pick up directly from belts, and keep Supply Chest trips batched (not ping-ponging!)
      assert.equal(
        directBeltPickups,
        0,
        `Seed ${seed}: autopilot must NEVER collect items directly from belts, got ${directBeltPickups} belt pickups`
      );
      assert.ok(
        supplyChestTrips >= 1 && supplyChestTrips <= 10,
        `Seed ${seed}: expected batched Supply Chest trips in [1..10], got ${supplyChestTrips}`
      );

      // Strict hand-mining & pocket-crafting assertions:
      assert.ok(strikes >= 10, `Seed ${seed}: expected real hand-mining strikes, got ${strikes}`);
      assert.ok(placements >= 45, `Seed ${seed}: expected full 4-smelter starter factory machines placed, got ${placements}`);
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

      // Verify all 4 Iron Foundries + Iron & Copper Plate Supply Chests + Coal Steam Power are live!
      const plan = runner.getPlan()!;
      for (let fi = 0; fi < plan.ironFurnaceTiles.length; fi++) {
        const ft = plan.ironFurnaceTiles[fi];
        const fm = engine.getMachineAt(ft.gx, ft.gz);
        assert.equal(fm?.type, 'furnace', `Seed ${seed}: Iron Foundry #${fi + 1} must be built`);
      }
      assert.equal(
        engine.getMachineAt(plan.supplyChests.ironPlate.gx, plan.supplyChests.ironPlate.gz)?.type,
        'chest',
        `Seed ${seed}: Iron Plate Supply Chest must be built`
      );
      assert.equal(
        engine.getMachineAt(plan.supplyChests.copperPlate.gx, plan.supplyChests.copperPlate.gz)?.type,
        'chest',
        `Seed ${seed}: Copper Plate Supply Chest must be built`
      );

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

      assert.ok(
        (gearChest?.outputBuffer.iron_gear ?? 0) >= 1,
        `Seed ${seed}: Gear Supply Chest must accumulate iron_gear`
      );
      assert.ok(
        (beltChest?.outputBuffer.transport_belt ?? 0) >= 1,
        `Seed ${seed}: Belt Supply Chest must accumulate transport_belt`
      );
      assert.ok(
        (insChest?.outputBuffer.inserter ?? 0) >= 1,
        `Seed ${seed}: Inserter Supply Chest must accumulate inserter`
      );
      assert.ok(
        (stoneChest?.outputBuffer.stone_brick ?? 0) >= 1,
        `Seed ${seed}: Stone Brick Supply Chest must accumulate stone_brick`
      );

      // Verify stop / Take Over returns cleanly to idle while keeping the live factory intact
      const machineCountBeforeStop = engine.machines.size;
      runner.stop();
      assert.equal(runner.getStatus(), 'idle');
      assert.equal(
        engine.machines.size,
        machineCountBeforeStop,
        `Seed ${seed}: factory stays live after Take Over`
      );
    }

    // Verify computeRawMaterialsForMachine helper sanity
    const asmReq = computeRawMaterialsForMachine('assembler', 1);
    assert.equal(asmReq.iron_plate, 5);
    assert.equal(asmReq.copper_plate, 2);

    // Sanity check world-to-local coordinate consistency
    assert.equal(capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X, 0);
    assert.equal(capytorioGridToWorldZ(0) - CAPYTORIO_WORLD_ORIGIN_Z, 0);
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
    const dt = 0.05;
    for (let step = 0; step < 3000; step++) {
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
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
      // Cancel the very first drill craft in the queue to simulate player cancelling it manually
      if (!cancelledOnce && engine.craftingQueue.length > 0) {
        const drillCraft = engine.craftingQueue.find(
          (q) => q.kind === 'machine' && q.machineType === 'drill'
        );
        if (drillCraft) {
          engine.cancelCraftQueueItem(drillCraft.uid);
          cancelledOnce = true;
        }
      }
      engine.step(dt * runner.getSpeed());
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
