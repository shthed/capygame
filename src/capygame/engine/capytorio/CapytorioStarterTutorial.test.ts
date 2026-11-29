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
import { cloneCapytorioMapGenConfig } from './FactorioMapExchangeCodec';
import {
  planStarterFactoryForEngine,
  STARTER_RESOURCE_TYPES,
} from './CapytorioStarterTutorialPlanner';
import {
  CapytorioStarterTutorialRunner,
  computeRawMaterialsForMachine,
} from './CapytorioStarterTutorialRunner';

test('CapytorioStarterTutorialPlanner: discovers all 4 starter patches and plans water-free collision-free layouts across multiple Nauvis seeds', () => {
  const seeds = [1337, 424242, 9876543, 20261129];
  try {
    for (const seed of seeds) {
      const cfg = cloneCapytorioMapGenConfig(getActiveCapytorioMapGen());
      cfg.seed = seed;
      setActiveCapytorioMapGen(cfg);
      const engine = new CapytorioFactoryEngine();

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
    }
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

test('CapytorioStarterTutorialRunner: strictly hand-mines and pocket-crafts every machine and builds a live factory producing gears, belts, inserters, stone bricks, and coal power', () => {
  resetActiveCapytorioMapGenToDefault();
  const engine = new CapytorioFactoryEngine();

  // Record starter pocketMachines BEFORE running tutorial — strict hand-mine/pocket-craft
  // must NEVER consume pre-existing starter machines without crafting replacements!
  const starterMachinesBefore: Record<string, number> = {};
  for (const m of CAPYTORIO_HOTBAR_ORDER) {
    starterMachinesBefore[m] = engine.getPocketMachineCount(m);
  }

  // Simulate Capybara walking smoothly toward the autopilot's walkTarget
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

  // Verify pause, resume, speed, and manual-input pause transitions
  const startSnap = runner.start();
  assert.equal(startSnap.status, 'running');
  runner.pause();
  assert.equal(runner.getStatus(), 'paused');
  runner.resume();
  assert.equal(runner.getStatus(), 'running');
  runner.pauseByManualInput();
  assert.equal(runner.getStatus(), 'paused_by_input');
  runner.resume();
  runner.setSpeed(4);
  assert.equal(runner.getSpeed(), 4);

  // Step full simulation headlessly at 4x speed
  const dt = 0.05;
  const maxSteps = 5000;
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
    `Expected autopilot to complete cleanly, got status=${finalSnap.status}, detail="${finalSnap.actionDetail}", reason="${finalSnap.blockedReason ?? ''}"`
  );
  assert.ok(completedSnap !== null, 'onCompleted callback must fire');

  // Strict hand-mining & pocket-crafting assertions:
  assert.ok(strikes >= 10, `Expected real hand-mining strikes, got ${strikes}`);
  assert.ok(placements >= 35, `Expected full starter factory machines placed, got ${placements}`);
  assert.ok(
    finalSnap.machinesCrafted >= finalSnap.machinesPlaced,
    `Every placed machine must be strictly pocket-crafted: crafted=${finalSnap.machinesCrafted}, placed=${finalSnap.machinesPlaced}`
  );
  for (const m of CAPYTORIO_HOTBAR_ORDER) {
    assert.ok(
      engine.getPocketMachineCount(m as CapytorioMachineType) >= starterMachinesBefore[m],
      `Pre-existing starter stock for ${m} should never be drained below ${starterMachinesBefore[m]}, got ${engine.getPocketMachineCount(m as CapytorioMachineType)}`
    );
  }

  // Verify the live factory actually produces Gears, Belts, Inserters, Stone Bricks & Coal Steam Power!
  const plan = runner.getPlan()!;
  const coalGen = engine.getMachineAt(plan.coalGeneratorTile.gx, plan.coalGeneratorTile.gz);
  assert.ok(coalGen && coalGen.type === 'generator', 'Coal Steam Generator must be built');
  assert.ok(coalGen.fuelTimer > 0, 'Coal Steam Generator should be actively burning Coal');
  assert.ok(engine.powerSupplyMw >= 17.5, `Expected boosted power >= 17.5 MW, got ${engine.powerSupplyMw}`);

  // Run an extra 20 simulated seconds to verify steady-state supply chest production
  for (let i = 0; i < 200; i++) {
    engine.step(0.1);
  }
  const gearChest = engine.getMachineAt(plan.outputChests.ironGear.gx, plan.outputChests.ironGear.gz);
  const beltChest = engine.getMachineAt(plan.outputChests.transportBelt.gx, plan.outputChests.transportBelt.gz);
  const insChest = engine.getMachineAt(plan.outputChests.inserter.gx, plan.outputChests.inserter.gz);
  const stoneChest = engine.getMachineAt(plan.outputChests.stoneBrick.gx, plan.outputChests.stoneBrick.gz);

  assert.ok((gearChest?.outputBuffer.iron_gear ?? 0) >= 1, 'Gear Supply Chest must accumulate iron_gear');
  assert.ok(
    (beltChest?.outputBuffer.transport_belt ?? 0) >= 1,
    'Belt Supply Chest must accumulate transport_belt'
  );
  assert.ok((insChest?.outputBuffer.inserter ?? 0) >= 1, 'Inserter Supply Chest must accumulate inserter');
  assert.ok(
    (stoneChest?.outputBuffer.stone_brick ?? 0) >= 1,
    'Stone Brick Supply Chest must accumulate stone_brick'
  );

  // Verify computeRawMaterialsForMachine helper sanity
  const asmReq = computeRawMaterialsForMachine('assembler', 1);
  assert.equal(asmReq.iron_plate, 5);
  assert.equal(asmReq.copper_plate, 2);

  // Verify stop / Take Over returns cleanly to idle while keeping the live factory intact
  const machineCountBeforeStop = engine.machines.size;
  runner.stop();
  assert.equal(runner.getStatus(), 'idle');
  assert.equal(engine.machines.size, machineCountBeforeStop, 'Factory stays live after Take Over');

  // Sanity check world-to-local coordinate consistency
  assert.equal(capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X, 0);
  assert.equal(capytorioGridToWorldZ(0) - CAPYTORIO_WORLD_ORIGIN_Z, 0);
});
