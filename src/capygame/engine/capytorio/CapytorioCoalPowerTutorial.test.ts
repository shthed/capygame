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
import { CapytorioCoalPowerTutorialRunner } from './CapytorioCoalPowerTutorialRunner';
import { CapytorioStarterTutorialRunner } from './CapytorioStarterTutorialRunner';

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

    const b1Boxes = getMachineFluidBoxTemplates('generator', 'boiler', b1.gx, b1.gz, b1.dir);
    const b2Boxes = getMachineFluidBoxTemplates('generator', 'boiler', b2.gx, b2.gz, b2.dir);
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
    const polesBefore = countVariant(engine, 'small_electric_pole');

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
    assert.equal(countVariant(engine, 'small_electric_pole'), polesBefore, 'Must NOT add reconnect poles to an already-connected plant');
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
      if (m.variantItemId !== 'small_electric_pole') continue;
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
    const stationPole = Array.from(engine.machines.values()).find(
      (m) => m.variantItemId === 'small_electric_pole'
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
    const polesBefore = countVariant(engine, 'small_electric_pole');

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
      countVariant(engine, 'small_electric_pole'),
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
