import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../CapytorioFactoryEngine';
import {
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  isCapytorioElectricPoleVariant,
  type CapytorioDirection,
} from '../CapytorioData';
import {
  getMachineFluidBoxTemplates,
  oppositeFluidDir,
} from './CapytorioFluidNetwork';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from './CapytorioLogisticsMath';
import { resetActiveCapytorioMapGenToDefault } from './CapytorioTerrainGen';
import {
  createCapytorioMapPreset,
  type CapytorioMapPresetId,
} from './FactorioMapExchangeCodec';
import {
  findShorelinePumpCandidates,
  planCoalPowerTutorialForEngine,
  routePipeWithUndergrounds,
  transformBlockSubRect,
} from './CapytorioCoalPowerTutorialPlanner';
import fs from 'node:fs';
import path from 'node:path';
import { planStarterFactoryForEngine } from './CapytorioStarterTutorialPlanner';
import { CapytorioCoalPowerTutorialRunner } from './CapytorioCoalPowerTutorialRunner';
import {
  CapytorioStarterTutorialRunner,
  STARTER_TUTORIAL_SPEEDS,
  computeTutorialActionCooldownDt,
  computeTutorialAutopilotWalkSpeed,
  computeTutorialReadingHoldSec,
  isComplexTutorialMachineType,
  isValidStarterTutorialSpeed,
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

function stepAutopilot(
  engine: CapytorioFactoryEngine,
  runner: { getWalkTarget(): { localX: number; localZ: number } | null; getSpeed(): number; tick(dt: number): unknown },
  hero: { x: number; z: number },
  dt: number = 0.05
): void {
  const wt = runner.getWalkTarget();
  if (wt) {
    const dx = wt.localX - hero.x;
    const dz = wt.localZ - hero.z;
    const dist = Math.hypot(dx, dz);
    const walkStep = Math.min(dist, 24 * runner.getSpeed() * dt);
    if (dist > 1e-4) {
      hero.x += (dx / dist) * walkStep;
      hero.z += (dz / dist) * walkStep;
    }
  }
  runner.tick(dt);
  engine.step(dt * runner.getSpeed());
}

function runCoalPowerToCompletion(
  engine: CapytorioFactoryEngine,
  maxTicks: number = 3600
): { runner: CapytorioCoalPowerTutorialRunner; ticks: number } {
  const hero = {
    x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
    z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
  };
  const runner = new CapytorioCoalPowerTutorialRunner(engine, {
    getHeroLocalPos(out) {
      out.x = hero.x;
      out.z = hero.z;
    },
  });
  runner.setSpeed(4);
  const startSnap = runner.start();
  if (startSnap.status === 'blocked') {
    return { runner, ticks: 0 };
  }

  let ticks = 0;
  for (; ticks < maxTicks; ticks++) {
    stepAutopilot(engine, runner, hero, 0.05);
    const st = runner.getStatus();
    if (st === 'completed' || st === 'blocked' || st === 'idle') break;
  }
  return { runner, ticks };
}

function countVariant(engine: CapytorioFactoryEngine, variantId: string): number {
  let count = 0;
  for (const m of engine.machines.values()) {
    const v = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    if (v === variantId) count++;
  }
  return count;
}

function countAllPoles(engine: CapytorioFactoryEngine): number {
  let count = 0;
  for (const m of engine.machines.values()) {
    if (isCapytorioElectricPoleVariant(m.variantItemId)) count++;
  }
  return count;
}

const RUN_FULL_SEED_SOAK = process.env.CAPY_TUTORIAL_FULL_SEEDS === '1';

function resolveSeed(): number {
  const raw = process.env.CAPY_TUTORIAL_SEED?.trim();
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 2_147_483_647) {
      return parsed;
    }
  }
  return Math.floor(Math.random() * 2_147_483_647) + 1;
}

const ACTIVE_SEED = resolveSeed();
if (!RUN_FULL_SEED_SOAK) {
  console.log(
    `[CapytorioCoalPowerTutorial.test] seed=${ACTIVE_SEED} (repro: CAPY_TUTORIAL_SEED=${ACTIVE_SEED} npm run test:unit:capytorio)`
  );
}

test('CapytorioCoalPowerTutorialPlanner: 4-orientation 6x14 power block aligns Boiler<->Boiler Water ports and Boiler<->Steam Engine Steam ports directly with zero intermediate pipes', () => {
  for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
    const b1 = transformBlockSubRect(20, 20, dir, 0, 10, 3, 2, 0);
    const b2 = transformBlockSubRect(20, 20, dir, 3, 10, 3, 2, 0);
    const se1 = transformBlockSubRect(20, 20, dir, 0, 5, 3, 5, 0);
    const se2 = transformBlockSubRect(20, 20, dir, 0, 0, 3, 5, 0);

    const b1Boxes = getMachineFluidBoxTemplates('boiler', 'boiler', b1.gx, b1.gz, b1.dir);
    const b2Boxes = getMachineFluidBoxTemplates('boiler', 'boiler', b2.gx, b2.gz, b2.dir);
    const se1Boxes = getMachineFluidBoxTemplates('generator', 'steam_engine', se1.gx, se1.gz, se1.dir);
    const se2Boxes = getMachineFluidBoxTemplates('generator', 'steam_engine', se2.gx, se2.gz, se2.dir);

    // Check Boiler #1 <-> Boiler #2 Water ports touch directly with opposite directions
    let waterTouch = false;
    for (const p1 of b1Boxes[0].ports) {
      const nx = p1.gx + CAPYTORIO_DIR_DX[p1.outDir];
      const nz = p1.gz + CAPYTORIO_DIR_DZ[p1.outDir];
      for (const p2 of b2Boxes[0].ports) {
        if (p2.gx === nx && p2.gz === nz && p2.outDir === oppositeFluidDir(p1.outDir)) {
          waterTouch = true;
        }
      }
    }
    assert.equal(waterTouch, true, `dir=${dir}: Boiler #1 and Boiler #2 water ports must couple directly`);

    // Check Boiler #1 Steam output couples directly to Steam Engine #1
    const b1Steam = b1Boxes[1].ports[0];
    const s1TargetGx = b1Steam.gx + CAPYTORIO_DIR_DX[b1Steam.outDir];
    const s1TargetGz = b1Steam.gz + CAPYTORIO_DIR_DZ[b1Steam.outDir];
    const se1Match = se1Boxes[0].ports.some(
      (p) => p.gx === s1TargetGx && p.gz === s1TargetGz && p.outDir === oppositeFluidDir(b1Steam.outDir)
    );
    assert.equal(se1Match, true, `dir=${dir}: Boiler #1 Steam output must couple directly to Steam Engine #1`);

    // Check Steam Engine #1 couples directly to Steam Engine #2
    let seChain = false;
    for (const p1 of se1Boxes[0].ports) {
      const nx = p1.gx + CAPYTORIO_DIR_DX[p1.outDir];
      const nz = p1.gz + CAPYTORIO_DIR_DZ[p1.outDir];
      for (const p2 of se2Boxes[0].ports) {
        if (p2.gx === nx && p2.gz === nz && p2.outDir === oppositeFluidDir(p1.outDir)) {
          seChain = true;
        }
      }
    }
    assert.equal(seChain, true, `dir=${dir}: Steam Engine #1 and #2 must chain Steam directly`);
  }
});

test('CapytorioCoalPowerTutorialPlanner: cleanly rejects maps missing reachable Water or Coal', () => {
  try {
    // 1. Dry world (waterCoverage=0) where the tiny starting-lake shoreline is completely occupied
    const noWaterEngine = new CapytorioFactoryEngine();
    const noWaterCfg = createCapytorioMapPreset('default', 1337);
    noWaterCfg.waterCoverage = 0;
    noWaterEngine.applyMapGenConfig(noWaterCfg, true);
    for (let pass = 0; pass < 8; pass++) {
      const tinyShores = findShorelinePumpCandidates(noWaterEngine, new Set<string>(), 150);
      if (tinyShores.length === 0) break;
      noWaterEngine.addPocketItem('iron_chest', tinyShores.length + 10);
      for (const s of tinyShores) {
        noWaterEngine.placeMachine('iron_chest', s.gx, s.gz, 0);
      }
    }
    const noWaterRes = planCoalPowerTutorialForEngine(noWaterEngine);
    assert.equal(noWaterRes.ok, false, 'Planner must return ok:false when no reachable shoreline Water exists');
    if (!noWaterRes.ok) {
      assert.match(noWaterRes.reason, /water/i);
    }

    // 2. Map with Coal disabled
    const noCoalEngine = new CapytorioFactoryEngine();
    const noCoalCfg = createCapytorioMapPreset('default', 1337);
    noCoalCfg.resources.coal.size = 0;
    noCoalEngine.applyMapGenConfig(noCoalCfg, true);
    const noCoalRes = planCoalPowerTutorialForEngine(noCoalEngine);
    assert.equal(noCoalRes.ok, false, 'Planner must return ok:false when Coal is disabled');
    if (!noCoalRes.ok) {
      assert.match(noCoalRes.reason, /coal/i);
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('routePipeWithUndergrounds: inserts Pipe-to-ground tunnel pairs cleanly over blocking belts/machines', () => {
  try {
    const engine = createEngineForSeed(4242, 'default');
    engine.addPocketItem('transport_belt', 30);
    // Find a clean dry horizontal stretch near Landing Pad to test obstacle jumping
    let baseGz = 12;
    for (let gz = 6; gz <= 26; gz++) {
      let allClear = true;
      for (let gx = 4; gx <= 16; gx++) {
        if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
          allClear = false;
          break;
        }
      }
      if (allClear) {
        baseGz = gz;
        break;
      }
    }

    // Place a tall blocking wall of belts at gx = 10 across gz = baseGz-4..baseGz+4 so pipe prefers jumping under
    for (let dz = -4; dz <= 4; dz++) {
      engine.placeMachine('transport_belt', 10, baseGz + dz, 0);
    }

    const route = routePipeWithUndergrounds(
      engine,
      { gx: 6, gz: baseGz },
      { gx: 14, gz: baseGz },
      new Set<string>()
    );
    assert.ok(route, 'Pipe router must find a valid route across the belt wall');
    assert.ok(route.tunnels.length >= 1, 'Pipe router must jump the belt wall using Pipe-to-ground');
    assert.equal(route.path[0].gx, 6);
    assert.equal(route.path[route.path.length - 1].gx, 14);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: builds fresh 1:2:4 (3.6 MW) Coal Power Plant, links Main Grid, and does NOT duplicate when re-run', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    const { runner } = runCoalPowerToCompletion(engine);
    const snap = runner.getSnapshot();

    assert.equal(snap.status, 'completed', `Expected completed, got ${snap.status}: ${snap.actionDetail}`);
    assert.equal(countVariant(engine, 'offshore_pump'), 1, 'Must place exactly 1 Offshore pump');
    assert.equal(countVariant(engine, 'boiler'), 2, 'Must place exactly 2 Boilers');
    assert.equal(countVariant(engine, 'steam_engine'), 4, 'Must place exactly 4 Steam engines');
    assert.ok(countVariant(engine, 'burner_inserter') >= 2, 'Must place 2 Burner inserters');
    assert.ok(countVariant(engine, 'burner_mining_drill') >= 1, 'Must place blackout-proof Coal Burner mining drill(s)');
    assert.equal(countVariant(engine, 'electric_mining_drill'), 0, 'Coal Power Tutorial must use Burner mining drills instead of Electric');

    assert.ok(snap.coalPower, 'Snapshot must publish coalPower telemetry');
    assert.ok(snap.coalPower.steamTempC >= 165, `Expected 165C steam, got ${snap.coalPower.steamTempC}`);
    assert.equal(snap.coalPower.steamCapacityKw, 3600, 'Expected 3.6 MW (3600 kW) Steam engine capacity');
    assert.equal(snap.coalPower.gridLinked, true, 'All 4 Steam engines must be linked to Main Grid (network 1)');

    // Re-running Coal Power Tutorial on the now-healthy station must adopt without duplicating OR placing extra poles!
    const boilersBefore = countVariant(engine, 'boiler');
    const enginesBefore = countVariant(engine, 'steam_engine');
    const pumpsBefore = countVariant(engine, 'offshore_pump');
    const polesBefore = countAllPoles(engine);

    const secondPlan = planCoalPowerTutorialForEngine(engine);
    assert.equal(secondPlan.ok, true);
    if (secondPlan.ok) {
      assert.equal(secondPlan.plan.mode, 'already_healthy', 'Re-run must detect already-healthy Coal Power Station');
    }

    const secondRun = runCoalPowerToCompletion(engine, 600);
    assert.equal(secondRun.runner.getStatus(), 'completed');
    assert.equal(countVariant(engine, 'boiler'), boilersBefore, 'Must NOT duplicate Boilers');
    assert.equal(countVariant(engine, 'steam_engine'), enginesBefore, 'Must NOT duplicate Steam engines');
    assert.equal(countVariant(engine, 'offshore_pump'), pumpsBefore, 'Must NOT duplicate Offshore pumps');
    assert.equal(countAllPoles(engine), polesBefore, 'Must NOT add reconnect poles to an already-connected plant');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: detects broken existing Coal Power Station and repairs it in-place without duplicating', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    engine.addPocketItem('boiler', 2);
    engine.addPocketItem('steam_engine', 4);

    // Find clear inland dry space to place a broken 1-Boiler + 2-Steam-Engine station
    // (NO water pipe, NO coal belt/inserter, NO fuel, NO electric poles!)
    let placedOrigin: { gx: number; gz: number } | null = null;
    for (let gx = -24; gx <= 24 && !placedOrigin; gx += 2) {
      for (let gz = -24; gz <= 24 && !placedOrigin; gz += 2) {
        if (Math.hypot(gx, gz) < 10) continue;
        if (engine.canFootprintFit(gx - 2, gz - 11, 8, 16, undefined, false, false)) {
          placedOrigin = { gx, gz };
        }
      }
    }
    assert.ok(placedOrigin, 'Must find dry clearing for broken coal station fixture');

    assert.equal(engine.placeMachine('boiler', placedOrigin.gx, placedOrigin.gz, 0).ok, true);
    assert.equal(engine.placeMachine('steam_engine', placedOrigin.gx, placedOrigin.gz - 5, 0).ok, true);
    assert.equal(engine.placeMachine('steam_engine', placedOrigin.gx, placedOrigin.gz - 10, 0).ok, true);

    const repairPlan = planCoalPowerTutorialForEngine(engine);
    assert.equal(repairPlan.ok, true, 'Planner must succeed in repairing the broken station');
    if (repairPlan.ok) {
      assert.equal(repairPlan.plan.mode, 'repair_existing', 'Must enter repair_existing mode');
      assert.ok(repairPlan.plan.repairSummary.length >= 3, 'Must diagnose water, fuel, and grid issues');
    }

    const { runner } = runCoalPowerToCompletion(engine);
    const snap = runner.getSnapshot();
    assert.equal(snap.status, 'completed', `Repair run failed: ${snap.actionDetail}`);
    assert.equal(countVariant(engine, 'boiler'), 1, 'Repair must NOT duplicate the existing Boiler');
    assert.equal(countVariant(engine, 'steam_engine'), 2, 'Repair must NOT duplicate existing Steam engines');
    assert.equal(countVariant(engine, 'offshore_pump'), 1, 'Repair must add missing Offshore pump');
    assert.ok(snap.coalPower && snap.coalPower.steamTempC >= 165, 'Repaired station must reach 165C Steam');
    assert.equal(snap.coalPower?.gridLinked, true, 'Repaired station must be linked to Main Grid');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: adopts existing starter-lake Water pipeline without building a duplicate Offshore pump', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    const shores = findShorelinePumpCandidates(engine, new Set<string>());
    assert.ok(shores.length > 0, 'Seed 1042 must have shoreline tiles');

    // Pre-build 1 Offshore pump + 2 Water pipes on the starter lake
    const shore = shores[0];
    engine.addPocketItem('offshore_pump', 1);
    engine.addPocketItem('pipe', 4);
    assert.equal(engine.placeMachine('offshore_pump', shore.gx, shore.gz, shore.dir).ok, true);
    engine.placeMachine('pipe', shore.outTile.gx, shore.outTile.gz, 0);
    engine.step(0.5);

    const planRes = planCoalPowerTutorialForEngine(engine);
    assert.equal(planRes.ok, true);
    if (planRes.ok) {
      assert.equal(
        planRes.plan.adoptedWaterNetwork,
        true,
        'Planner must adopt existing starter-lake water network'
      );
      assert.equal(
        planRes.plan.offshorePumpTile,
        null,
        'Planner must NOT plan a duplicate Offshore pump'
      );
    }

    const { runner } = runCoalPowerToCompletion(engine);
    const snap = runner.getSnapshot();
    assert.equal(snap.status, 'completed');
    assert.equal(countVariant(engine, 'offshore_pump'), 1, 'Total Offshore pumps must remain 1');
    assert.equal(countVariant(engine, 'boiler'), 2);
    assert.equal(countVariant(engine, 'steam_engine'), 4);
    assert.ok(snap.coalPower && snap.coalPower.steamTempC >= 165);
    assert.equal(snap.coalPower?.gridLinked, true);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: coexists cleanly alongside a live Smart Starter Factory without overwriting existing buildings', () => {
  try {
    const engine = createEngineForSeed(2026, 'default');
    const hero = {
      x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
      z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
    };

    // 1. Run Smart Starter Factory Tutorial first
    const starterRunner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    starterRunner.setSpeed(4);
    starterRunner.start();
    for (let i = 0; i < 4200; i++) {
      stepAutopilot(engine, starterRunner, hero, 0.05);
      if (starterRunner.getStatus() === 'completed') break;
    }
    assert.equal(starterRunner.getStatus(), 'completed', 'Starter Factory must complete first');

    const starterMachineIds = new Set<number>();
    for (const m of engine.machines.values()) {
      starterMachineIds.add(m.id);
    }
    assert.ok(starterMachineIds.size >= 15, 'Starter Factory must have placed live machines');

    // 2. Now launch Coal Power Tutorial on the exact same live factory!
    const { runner: coalRunner } = runCoalPowerToCompletion(engine, 4800);
    const snap = coalRunner.getSnapshot();
    assert.equal(snap.status, 'completed', `Coal Power coexistence run failed: ${snap.actionDetail}`);
    assert.equal(countVariant(engine, 'boiler'), 2);
    assert.equal(countVariant(engine, 'steam_engine'), 4);
    assert.ok(snap.coalPower && snap.coalPower.steamTempC >= 165);
    assert.equal(snap.coalPower?.gridLinked, true);

    // Every original Starter Factory machine must remain intact!
    let surviving = 0;
    for (const m of engine.machines.values()) {
      if (starterMachineIds.has(m.id)) surviving++;
    }
    assert.equal(
      surviving,
      starterMachineIds.size,
      'Coal Power Tutorial must NEVER demolish or overwrite Starter Factory buildings'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: does NOT try to reconnect an existing Coal Power Plant already connected to an active grid', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    // Build a complete Coal Power Plant first
    const { runner: firstRunner } = runCoalPowerToCompletion(engine);
    assert.equal(firstRunner.getStatus(), 'completed');

    // Now simulate an existing Coal Power Plant connected to its OWN dedicated active factory grid (network 2):
    // Demolish the middle relay pole(s) connecting to UFO (0, 0), and place an electric consumer (Assembling machine)
    // right beside one of the station's existing poles so network 2 actively serves a consumer!
    const relayPolesToRemove: Array<{ gx: number; gz: number }> = [];
    const steamEngines = Array.from(engine.machines.values()).filter(
      (m) => m.variantItemId === 'steam_engine'
    );
    assert.ok(steamEngines.length >= 2, 'Expected Steam engines from first run');
    const seAnchor = steamEngines[0];

    for (const m of engine.machines.values()) {
      if (!isCapytorioElectricPoleVariant(m.variantItemId)) continue;
      const distToStation = Math.hypot(m.gx - seAnchor.gx, m.gz - seAnchor.gz);
      // Keep station flank poles (within 8 tiles of steam engines), remove relay poles back toward UFO
      if (distToStation > 8) {
        relayPolesToRemove.push({ gx: m.gx, gz: m.gz });
      }
    }
    for (const p of relayPolesToRemove) {
      engine.demolishAt(p.gx, p.gz);
    }

    // Place a consumer (Assembling machine 1) covered by a remaining station pole so network 2 is an active factory grid
    const stationPole = Array.from(engine.machines.values()).find((m) =>
      isCapytorioElectricPoleVariant(m.variantItemId)
    );
    assert.ok(stationPole, 'Station must still have its local electric pole');
    engine.addPocketItem('assembling_machine_1', 2);
    let placedConsumer = false;
    for (let dx = -3; dx <= 3 && !placedConsumer; dx++) {
      for (let dz = -3; dz <= 3 && !placedConsumer; dz++) {
        const res = engine.placeMachine('assembling_machine_1', stationPole.gx + dx, stationPole.gz + dz, 0);
        if (res.ok) placedConsumer = true;
      }
    }
    assert.equal(placedConsumer, true, 'Should place test consumer on existing station pole grid');

    engine.electricNetwork.markDirty();
    engine.getElectricNetworkSnapshot(1);
    const polesBefore = countAllPoles(engine);

    // Re-plan and re-run Coal Power Tutorial — MUST NOT try to reconnect the already-connected plant!
    const planRes = planCoalPowerTutorialForEngine(engine);
    assert.equal(planRes.ok, true);
    if (planRes.ok) {
      assert.equal(
        planRes.plan.mode,
        'already_healthy',
        `Already-connected station must be already_healthy, got ${planRes.plan.mode} (${planRes.plan.repairSummary.join(', ')})`
      );
    }

    const { runner: secondRunner } = runCoalPowerToCompletion(engine, 600);
    assert.equal(secondRunner.getStatus(), 'completed');
    assert.equal(
      countAllPoles(engine),
      polesBefore,
      'Must NOT place any reconnect poles when existing Coal Power Plant is already connected'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test(
  RUN_FULL_SEED_SOAK
    ? 'CapytorioCoalPowerTutorialRunner: 25-seed + 5-preset soak verification'
    : `CapytorioCoalPowerTutorialRunner: randomized seed soak (seed=${ACTIVE_SEED})`,
  () => {
    try {
      const seeds: Array<{ seed: number; preset: CapytorioMapPresetId }> = RUN_FULL_SEED_SOAK
        ? [
            ...Array.from({ length: 25 }, (_, i) => ({
              seed: 500 + i * 137,
              preset: 'default' as CapytorioMapPresetId,
            })),
            { seed: 7001, preset: 'rich_resources' },
            { seed: 7002, preset: 'rail_world' },
            { seed: 7003, preset: 'desert_frontier' },
            { seed: 7004, preset: 'island' },
            { seed: 7005, preset: 'default' },
          ]
        : [{ seed: ACTIVE_SEED, preset: 'default' }];

      for (const { seed, preset } of seeds) {
        const engine = createEngineForSeed(seed, preset);
        const { runner } = runCoalPowerToCompletion(engine, 4200);
        const snap = runner.getSnapshot();
        assert.equal(
          snap.status,
          'completed',
          `Seed ${seed} (${preset}) did not complete: status=${snap.status}, detail=${snap.actionDetail}`
        );
        assert.ok(
          snap.coalPower && snap.coalPower.steamTempC >= 165,
          `Seed ${seed} (${preset}) did not reach 165C Steam (got ${snap.coalPower?.steamTempC})`
        );
        assert.equal(
          snap.coalPower?.gridLinked,
          true,
          `Seed ${seed} (${preset}) did not link Steam engines to Main Grid`
        );
      }
    } finally {
      resetActiveCapytorioMapGenToDefault();
    }
  }
);

test('Tutorial speed presets, normal walking speed, child-friendly 1x placement pacing, and complex-step reading pauses', () => {
  assert.deepEqual([...STARTER_TUTORIAL_SPEEDS], [0.1, 0.5, 1, 2, 4]);
  for (const spd of [0.1, 0.5, 1, 2, 4]) {
    assert.equal(isValidStarterTutorialSpeed(spd), true);
  }
  assert.equal(isValidStarterTutorialSpeed(3), false);
  assert.equal(isValidStarterTutorialSpeed(0), false);

  // Walking speed ALWAYS matches normal moveSpeed at <= 1x (never capped at 10.5 or slowed to a crawl),
  // while scaling up cleanly for 2x / 4x fast-forward.
  assert.equal(computeTutorialAutopilotWalkSpeed(10.5, 1), 10.5);
  assert.equal(computeTutorialAutopilotWalkSpeed(24.8, 1), 24.8);
  assert.equal(computeTutorialAutopilotWalkSpeed(24.8, 0.5), 24.8);
  assert.equal(computeTutorialAutopilotWalkSpeed(24.8, 0.1), 24.8);
  assert.equal(computeTutorialAutopilotWalkSpeed(18.0, 2), 36.0);
  assert.equal(computeTutorialAutopilotWalkSpeed(18.0, 4), 72.0);
  assert.equal(computeTutorialAutopilotWalkSpeed(Number.NaN, 1), 10.5);

  const dt = 0.1;
  const cd01 = computeTutorialActionCooldownDt(dt, 0.1);
  const cd05 = computeTutorialActionCooldownDt(dt, 0.5);
  const cd1 = computeTutorialActionCooldownDt(dt, 1);
  const cd2 = computeTutorialActionCooldownDt(dt, 2);
  const cd4 = computeTutorialActionCooldownDt(dt, 4);

  // 1x places buildings slowly and carefully (~5x slower cooldown drain than rapid bursts),
  // while 0.5x and 0.1x scale proportionally and 4x remains full speed for soak tests.
  assert.ok(cd1 <= dt * 0.25, `1x cooldown drain should be slow & child-friendly, got ${cd1}`);
  assert.ok(Math.abs(cd05 / cd1 - 0.5) < 1e-6);
  assert.ok(Math.abs(cd01 / cd1 - 0.1) < 1e-6);
  assert.ok(cd2 > cd1 && cd4 > cd2);
  assert.ok(Math.abs(cd4 - dt * 4) < 1e-6);

  // Reading holds give players generous time on new phases & major building steps at <= 2x, and zero at 4x.
  const phaseHold1x = computeTutorialReadingHoldSec('new_phase', 1);
  const complexHold1x = computeTutorialReadingHoldSec('complex_step', 1);
  assert.ok(phaseHold1x >= 3.0, `Expected >=3.0s reading hold on new phase at 1x, got ${phaseHold1x}`);
  assert.ok(
    complexHold1x >= 1.4 && complexHold1x < phaseHold1x,
    `Expected deliberate reading hold on complex step at 1x, got ${complexHold1x}`
  );
  assert.equal(computeTutorialReadingHoldSec('new_phase', 4), 0);
  assert.equal(computeTutorialReadingHoldSec('complex_step', 4), 0);

  // Complex machines trigger reading pauses for BOTH machine archetypes and canonical tool IDs,
  // while simple single belts do not.
  for (const kind of [
    'drill',
    'furnace',
    'assembler',
    'generator',
    'boiler',
    'splitter',
    'tunnel',
    'steam_engine',
    'offshore_pump',
    'stone_furnace',
  ]) {
    assert.equal(isComplexTutorialMachineType(kind), true, `Expected ${kind} to be a complex tutorial step`);
  }
  assert.equal(isComplexTutorialMachineType('belt'), false);
});

test('Both tutorials provide rich goal summaries and action design thoughts for every planned step', () => {
  try {
    const engine = createEngineForSeed(7005, 'default');
    const starterRes = planStarterFactoryForEngine(engine);
    assert.equal(starterRes.ok, true, `Starter plan failed: ${starterRes.reason}`);
    assert.ok(starterRes.plan && starterRes.plan.phases.length >= 7);
    for (const phase of starterRes.plan!.phases) {
      assert.ok(
        phase.summary.trim().length >= 35,
        `Starter phase "${phase.title}" summary too short: "${phase.summary}"`
      );
      for (const act of phase.actions) {
        assert.ok(
          typeof act.thought === 'string' && act.thought.trim().length >= 30,
          `Starter action "${act.label}" must include a detailed design thought`
        );
      }
    }

    const coalRes = planCoalPowerTutorialForEngine(engine);
    assert.equal(coalRes.ok, true);
    if (coalRes.ok) {
      assert.ok(coalRes.plan.phases.length >= 6);
      for (const phase of coalRes.plan.phases) {
        assert.ok(
          phase.summary.trim().length >= 35,
          `Coal Power phase "${phase.title}" summary too short: "${phase.summary}"`
        );
        for (const act of phase.actions) {
          assert.ok(
            typeof act.thought === 'string' && act.thought.trim().length >= 30,
            `Coal Power action "${act.label}" must include a detailed design thought`
          );
        }
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: supports 0.1x/0.5x speeds, reading hold at 1x, actionThought, and Undo + Resume replay', () => {
  try {
    const engine = createEngineForSeed(7005, 'default');
    const hero = {
      x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
      z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
    };
    const runner = new CapytorioStarterTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });

    runner.setSpeed(0.1);
    assert.equal(runner.getSpeed(), 0.1);
    runner.setSpeed(0.5);
    assert.equal(runner.getSpeed(), 0.5);
    runner.setSpeed(1);
    assert.equal(runner.getSpeed(), 1);

    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running');
    assert.equal(runner.canUndoStep(), false);
    assert.ok(
      startSnap.actionThought.trim().length >= 30,
      `Expected rich initial actionThought, got "${startSnap.actionThought}"`
    );

    // During the initial 1x reading hold (~3.2s), the runner pauses so the user can read the first step.
    const initialMachines = engine.machines.size;
    for (let i = 0; i < 12; i++) {
      stepAutopilot(engine, runner, hero, 0.05); // 0.6s elapsed < 3.2s reading hold
    }
    assert.equal(
      engine.machines.size,
      initialMachines,
      'Starter tutorial must hold briefly at 1x before placing the first machine so the player can read'
    );

    // Advance until at least 2 machines have been placed.
    runner.setSpeed(4);
    for (let i = 0; i < 1200 && engine.machines.size < initialMachines + 2; i++) {
      stepAutopilot(engine, runner, hero, 0.05);
    }
    const countBeforeUndo = engine.machines.size;
    assert.ok(countBeforeUndo >= initialMachines + 2, `Expected >=2 machines placed, got ${countBeforeUndo}`);
    assert.equal(runner.canUndoStep(), true);
    const snapBeforeUndo = runner.getSnapshot();
    assert.equal(snapBeforeUndo.canUndoStep, true);
    assert.ok(
      typeof snapBeforeUndo.nextUndoStepLabel === 'string' && snapBeforeUndo.nextUndoStepLabel.length > 0,
      'Snapshot should expose a human-readable nextUndoStepLabel'
    );
    assert.ok(
      snapBeforeUndo.actionThought.trim().length >= 25,
      'Snapshot should maintain an explanatory actionThought during active building'
    );

    // Undo the last tutorial step: factory placement must revert and tutorial must pause cleanly.
    const undoRes = runner.undoLastStep();
    assert.equal(undoRes.ok, true, `Expected tutorial undo to succeed: ${undoRes.label}`);
    assert.equal(runner.getStatus(), 'paused');
    const countAfterUndo = engine.machines.size;
    assert.ok(
      countAfterUndo < countBeforeUndo,
      `Undo must revert the last placed tutorial machine (before=${countBeforeUndo}, after=${countAfterUndo})`
    );

    // Resuming must replay the undone step and restore the factory cleanly.
    runner.resume();
    assert.equal(runner.getStatus(), 'running');
    for (let i = 0; i < 600 && engine.machines.size < countBeforeUndo; i++) {
      stepAutopilot(engine, runner, hero, 0.05);
    }
    assert.ok(
      engine.machines.size >= countBeforeUndo,
      `Resuming after tutorial Undo should replay the undone placement (got ${engine.machines.size}, expected >= ${countBeforeUndo})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: supports 0.1x/0.5x speeds, reading hold at 1x, actionThought, and Undo + Resume replay', () => {
  try {
    const engine = createEngineForSeed(7005, 'default');
    const hero = {
      x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
      z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
    };
    const runner = new CapytorioCoalPowerTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });

    runner.setSpeed(0.1);
    assert.equal(runner.getSpeed(), 0.1);
    runner.setSpeed(0.5);
    assert.equal(runner.getSpeed(), 0.5);
    runner.setSpeed(1);

    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running');
    assert.equal(runner.canUndoStep(), false);
    assert.ok(
      startSnap.actionThought.trim().length >= 30,
      `Expected rich Coal Power initial actionThought, got "${startSnap.actionThought}"`
    );

    // Initial 1x reading hold before first placement.
    const initialMachines = engine.machines.size;
    for (let i = 0; i < 12; i++) {
      stepAutopilot(engine, runner, hero, 0.05);
    }
    assert.equal(
      engine.machines.size,
      initialMachines,
      'Coal Power tutorial must pause briefly at 1x before acting so the player can read the phase description'
    );

    // Advance until at least 2 machines are placed, then undo one step.
    runner.setSpeed(4);
    for (let i = 0; i < 1400 && engine.machines.size < initialMachines + 2; i++) {
      stepAutopilot(engine, runner, hero, 0.05);
    }
    const countBeforeUndo = engine.machines.size;
    assert.ok(countBeforeUndo >= initialMachines + 2, `Expected >=2 coal power machines placed, got ${countBeforeUndo}`);
    assert.equal(runner.canUndoStep(), true);
    assert.ok(
      runner.getSnapshot().actionThought.trim().length >= 25,
      'Coal Power snapshot should maintain explanatory actionThought while building'
    );

    const undoRes = runner.undoLastStep();
    assert.equal(undoRes.ok, true, `Expected Coal Power tutorial undo to succeed: ${undoRes.label}`);
    assert.equal(runner.getStatus(), 'paused');
    const countAfterUndo = engine.machines.size;
    assert.ok(
      countAfterUndo < countBeforeUndo,
      `Coal Power Undo must revert the last placed machine (before=${countBeforeUndo}, after=${countAfterUndo})`
    );

    // Resume and verify it replays and reaches completion cleanly.
    runner.resume();
    for (let i = 0; i < 4200 && runner.getStatus() === 'running'; i++) {
      stepAutopilot(engine, runner, hero, 0.05);
    }
    assert.equal(runner.getStatus(), 'completed', 'Coal Power tutorial should still complete cleanly after Undo + Resume');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTutorialDirectorBar & CapytorioPlayController wire normal walk speed, design thoughts, speeds & Undo controls', () => {
  const barPath = path.resolve(
    process.cwd(),
    'src/capygame/components/CapytorioTutorialDirectorBar.tsx'
  );
  const barSrc = fs.readFileSync(barPath, 'utf8');
  assert.ok(barSrc.includes('STARTER_TUTORIAL_SPEEDS'), 'Director bar must render STARTER_TUTORIAL_SPEEDS');
  assert.ok(barSrc.includes('autopilot-speed-group'), 'Director bar must expose speed selector pill group');
  assert.ok(barSrc.includes('autopilot-undo-btn'), 'Director bar must expose Undo step button');
  assert.ok(barSrc.includes('autopilot-action-thought'), 'Director bar must display Capybara design thought');
  assert.ok(barSrc.includes('autopilot-phase-summary'), 'Director bar must display phase goal summary');
  assert.ok(barSrc.includes('autopilot-notes-toggle'), 'Director bar must expose Why/Notes toggle');

  const psmPath = path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts');
  const ctrlPath = path.resolve(process.cwd(), 'src/capygame/engine/capytorio/CapytorioPlayController.ts');
  const ctrlSrc = fs.readFileSync(ctrlPath, 'utf8');
  const psmSrc = fs.readFileSync(psmPath, 'utf8') + '\n' + ctrlSrc;
  assert.ok(
    psmSrc.includes('tutorial.undoLastStep()'),
    'PlayStyleManager/CapytorioPlayController.undoCapytorioAction must delegate active tutorial steps to undoLastStep()'
  );
  assert.ok(
    ctrlSrc.includes('computeTutorialAutopilotWalkSpeed(moveSpeed, tutorialSimSpeed)') ||
      ctrlSrc.includes('computeTutorialAutopilotWalkSpeed(\n              moveSpeed,\n              tutorialSimSpeed'),
    'CapytorioPlayController must drive tutorial walking with computeTutorialAutopilotWalkSpeed(moveSpeed, tutorialSimSpeed)'
  );
});

test('CapytorioCoalPowerTutorialRunner: Seed 1593868273 regression builds 3.6 MW plant, reaches 165C steam, and links Main Grid', () => {
  try {
    const engine = createEngineForSeed(1593868273, 'default');
    const { runner } = runCoalPowerToCompletion(engine, 4800);
    const snap = runner.getSnapshot();

    assert.equal(
      snap.status,
      'completed',
      `Seed 1593868273 Coal Power must complete, got ${snap.status}: ${snap.actionDetail}`
    );
    assert.ok(snap.coalPower, 'Snapshot must include coalPower telemetry');
    assert.ok(
      snap.coalPower.steamTempC >= 165,
      `Seed 1593868273 must reach >= 165C steam, got ${snap.coalPower.steamTempC}`
    );
    assert.equal(snap.coalPower.gridLinked, true, 'Seed 1593868273 must link Main Grid');
    assert.equal(snap.coalPower.steamCapacityKw, 3600, 'Seed 1593868273 must have 3600 kW steam capacity');
    assert.ok(countAllPoles(engine) >= 2, 'Seed 1593868273 must place electric poles');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: completes cleanly in Free Build Mode with 0 UFO items and 0 pocket items', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    engine.freeBuildMode = true;
    engine.takeLandingPadItemsToPocket();
    const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
    for (const k of Object.keys(pocket)) {
      delete pocket[k];
    }
    assert.equal(engine.getLandingPadStoredCount(), 0, 'UFO Landing Pad must start empty');
    assert.equal(engine.getPocketItemCount('coal'), 0, 'Pocket coal must start at 0');
    assert.equal(engine.getPocketItemCount('iron_plate'), 0, 'Pocket iron_plate must start at 0');
    assert.equal(engine.getPocketItemCount('boiler'), 0, 'Pocket boiler must start at 0');

    const { runner } = runCoalPowerToCompletion(engine, 4200);
    const snap = runner.getSnapshot();

    assert.equal(
      snap.status,
      'completed',
      `Free Build Coal Power Tutorial must complete, got ${snap.status}: ${snap.actionDetail}`
    );
    assert.equal(snap.machinesFromUfo, 0, 'Free Build must skip UFO salvage');
    assert.equal(snap.machinesCrafted, 0, 'Free Build must skip pocket crafting');
    assert.equal(snap.oreHandMined, 0, 'Free Build must skip hand-mining');
    assert.ok(snap.coalPower, 'Snapshot must include coalPower telemetry');
    assert.ok(
      snap.coalPower.steamTempC >= 165,
      `Free Build must reach >= 165C steam, got ${snap.coalPower.steamTempC}`
    );
    assert.equal(snap.coalPower.gridLinked, true, 'Free Build Coal Power must link Main Grid');
    assert.equal(snap.coalPower.steamCapacityKw, 3600, 'Free Build must have 3600 kW steam capacity');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialPlanner: isolated running Coal Power Station with walled-off Main Grid returns ok:false (never false already_healthy)', () => {
  try {
    const engine = createEngineForSeed(1593868273, 'default');
    const { runner } = runCoalPowerToCompletion(engine, 4800);
    assert.equal(runner.getStatus(), 'completed', 'Initial Coal Power plant must complete');

    const steamEngines = Array.from(engine.machines.values()).filter(
      (m) => m.variantItemId === 'steam_engine'
    );
    assert.ok(steamEngines.length >= 2, 'Expected built Steam engines');
    const seAnchor = steamEngines[0];
    assert.ok(
      Math.hypot(seAnchor.gx, seAnchor.gz) > 40,
      `Expected Seed 1593868273 station > 40 tiles from UFO, got (${seAnchor.gx},${seAnchor.gz})`
    );

    // Demolish all relay poles between station and UFO Landing Pad, keeping only local station poles
    const toRemove: Array<{ gx: number; gz: number }> = [];
    for (const m of engine.machines.values()) {
      if (!isCapytorioElectricPoleVariant(m.variantItemId)) continue;
      if (Math.hypot(m.gx - seAnchor.gx, m.gz - seAnchor.gz) > 8) {
        toRemove.push({ gx: m.gx, gz: m.gz });
      }
    }
    for (const p of toRemove) {
      engine.demolishAt(p.gx, p.gz);
    }

    // Wall off UFO Landing Pad (0,0) across r=2..38 so no pole tier (even 32-tile Big pole) can bridge to Network 1
    engine.freeBuildMode = true;
    for (let gx = -38; gx <= 38; gx++) {
      for (let gz = -38; gz <= 38; gz++) {
        if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue;
        if (engine.getMachineAt(gx, gz)) continue;
        engine.placeMachine('wooden_chest', gx, gz, 0);
      }
    }
    engine.freeBuildMode = false;

    engine.electricNetwork.markDirty();
    engine.getElectricNetworkSnapshot(1);
    const isolatedNetId = seAnchor.powerNetworkId ?? 0;
    assert.ok(
      isolatedNetId > 1,
      `Isolated station Steam engine must sit on separate network > 1, got ${isolatedNetId}`
    );

    const planRes = planCoalPowerTutorialForEngine(engine);
    assert.equal(
      planRes.ok,
      false,
      `Disconnected Coal Power Station with unreachable Main Grid must return ok:false, got ${planRes.ok ? planRes.plan.mode : planRes.reason}`
    );
    if (!planRes.ok) {
      assert.match(planRes.reason, /Main Grid|no reachable electric pole path/i);
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});


