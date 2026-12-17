import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../sim/CapytorioFactoryEngine';
import {
  decodeFactorioBlueprintString,
  encodeFactorioBlueprintString,
} from '../core/CapytorioBlueprintCodec';
import {
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  isCapytorioElectricPoleVariant,
  type CapytorioDirection,
} from '../core/CapytorioData';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
} from '../networks/CapytorioElectricNetwork';
import {
  getMachineFluidBoxTemplates,
  oppositeFluidDir,
} from '../networks/CapytorioFluidNetwork';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { resetActiveCapytorioMapGenToDefault } from '../mapgen/CapytorioTerrainGen';
import {
  createCapytorioMapPreset,
  type CapytorioMapPresetId,
} from '../core/CapytorioMapExchangeCodec';
import {
  COAL_POWER_BLOCK_W,
  COAL_POWER_BOILER_COAL_PER_SEC,
  COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC,
  COAL_POWER_EXPANSION_COLUMN_W,
  COAL_POWER_SMALL_POLE_SUPPLY,
  COAL_POWER_SMALL_POLE_WIRE_REACH,
  computeCoalPowerFuelBudget,
  findShorelinePumpCandidates,
  planCoalPowerTutorialForEngine,
  routePipeWithUndergrounds,
  transformBlockSubRect,
  transformBlockTile,
} from './CapytorioCoalPowerTutorialPlanner';
import fs from 'node:fs';
import path from 'node:path';
import { planStarterFactoryForEngine } from './CapytorioStarterTutorialPlanner';
import { CapytorioCoalPowerTutorialRunner } from './CapytorioCoalPowerTutorialRunner';
import {
  CapytorioStarterTutorialRunner,
  STARTER_TUTORIAL_SPEEDS,
  TUTORIAL_TRAVEL_ZOOM_MAX_DIST,
  computeTutorialActionCooldownDt,
  computeTutorialAutopilotWalkSpeed,
  computeTutorialReadingHoldSec,
  isComplexTutorialMachineType,
  isValidStarterTutorialSpeed,
  stepTutorialTravelZoomAndWalkSpeed,
} from './CapytorioStarterTutorialRunner';
import {
  TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
  computeTutorialActionFramingZoomDist,
} from '../../engine/UfoFlightSequence';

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
  stepAutopilotSynced,
} from './CapytorioTutorialTestHelpers';

let coalSimTickCounter = 0;

function stepAutopilot(
  engine: CapytorioFactoryEngine,
  runner: {
    getWalkTarget(): { localX: number; localZ: number } | null;
    getSpeed(): number;
    getStatus?(): string;
    isAwaitingLiveSimulation?(): boolean;
    tick(dt: number): unknown;
    getSnapshot?(): { actionDetail?: string; phaseTitle?: string };
  },
  hero: { x: number; z: number },
  dt: number = 0.05,
  buildPhaseEngineStepStride?: number
): void {
  const stride = buildPhaseEngineStepStride ?? (runner.getSpeed() >= 4 ? 4 : 1);
  const fastBuild = stride > 1;
  stepAutopilotSynced(engine, runner, hero, dt, {
    buildPhaseEngineStepStride: stride,
    tickIndex: coalSimTickCounter++,
    instantHeroTravel: fastBuild,
    maxBuildTicksPerEngineStep: fastBuild ? 12 : 1,
    fastBuildMode: fastBuild,
    nearWalkMps: 24,
    cruiseWalkMps: 24,
  });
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

test('CapytorioCoalPowerTutorialPlanner: 4-orientation 6x15 expandable power block couples Boiler/Steam/Corridor pipes, powers all 4 Steam engines from 1 central inline pole, and tiles cleanly along expansion axis', () => {
  const boundsScratch = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0, cx: 0, cz: 0 };
  for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
    const b1 = transformBlockSubRect(20, 20, dir, 0, 11, 3, 2, 0);
    const b2 = transformBlockSubRect(20, 20, dir, 3, 11, 3, 2, 0);
    const b3 = transformBlockSubRect(20, 20, dir, 6, 11, 3, 2, 0); // Next expansion Boiler #3
    const se1 = transformBlockSubRect(20, 20, dir, 0, 6, 3, 5, 0);
    const se2 = transformBlockSubRect(20, 20, dir, 0, 0, 3, 5, 0);
    const se3 = transformBlockSubRect(20, 20, dir, 3, 6, 3, 5, 0);
    const se4 = transformBlockSubRect(20, 20, dir, 3, 0, 3, 5, 0);
    const pipe1 = transformBlockTile(20, 20, dir, 1, 5);
    const pole1 = transformBlockTile(20, 20, dir, 2, 5);
    const pole2 = transformBlockTile(20, 20, dir, 8, 5); // Next expansion pole (6 tiles away!)

    const b1Boxes = getMachineFluidBoxTemplates('boiler', 'boiler', b1.gx, b1.gz, b1.dir);
    const b2Boxes = getMachineFluidBoxTemplates('boiler', 'boiler', b2.gx, b2.gz, b2.dir);
    const b3Boxes = getMachineFluidBoxTemplates('boiler', 'boiler', b3.gx, b3.gz, b3.dir);
    const se1Boxes = getMachineFluidBoxTemplates('generator', 'steam_engine', se1.gx, se1.gz, se1.dir);
    const se2Boxes = getMachineFluidBoxTemplates('generator', 'steam_engine', se2.gx, se2.gz, se2.dir);

    // Check Boiler #1 <-> Boiler #2 AND Boiler #2 <-> expansion Boiler #3 Water ports touch directly
    const checkWaterTouch = (aBoxes: typeof b1Boxes, bBoxes: typeof b2Boxes): boolean => {
      for (const p1 of aBoxes[0].ports) {
        const nx = p1.gx + CAPYTORIO_DIR_DX[p1.outDir];
        const nz = p1.gz + CAPYTORIO_DIR_DZ[p1.outDir];
        for (const p2 of bBoxes[0].ports) {
          if (p2.gx === nx && p2.gz === nz && p2.outDir === oppositeFluidDir(p1.outDir)) {
            return true;
          }
        }
      }
      return false;
    };
    assert.equal(checkWaterTouch(b1Boxes, b2Boxes), true, `dir=${dir}: Boiler #1 and Boiler #2 water ports must couple directly`);
    assert.equal(checkWaterTouch(b2Boxes, b3Boxes), true, `dir=${dir}: Boiler #2 and expansion Boiler #3 water ports must couple directly`);

    // Check Boiler #1 Steam output couples directly to Front Steam Engine #1
    const b1Steam = b1Boxes[1].ports[0];
    const s1TargetGx = b1Steam.gx + CAPYTORIO_DIR_DX[b1Steam.outDir];
    const s1TargetGz = b1Steam.gz + CAPYTORIO_DIR_DZ[b1Steam.outDir];
    const se1Match = se1Boxes[0].ports.some(
      (p) => p.gx === s1TargetGx && p.gz === s1TargetGz && p.outDir === oppositeFluidDir(b1Steam.outDir)
    );
    assert.equal(se1Match, true, `dir=${dir}: Boiler #1 Steam output must couple directly to Steam Engine #1`);

    // Check Front Steam Engine #1 -> Corridor Pipe (1,5) -> Back Steam Engine #2 couple cleanly
    const se1TouchesPipe = se1Boxes[0].ports.some(
      (p) => p.gx + CAPYTORIO_DIR_DX[p.outDir] === pipe1.gx && p.gz + CAPYTORIO_DIR_DZ[p.outDir] === pipe1.gz
    );
    const se2TouchesPipe = se2Boxes[0].ports.some(
      (p) => p.gx + CAPYTORIO_DIR_DX[p.outDir] === pipe1.gx && p.gz + CAPYTORIO_DIR_DZ[p.outDir] === pipe1.gz
    );
    assert.equal(se1TouchesPipe && se2TouchesPipe, true, `dir=${dir}: Corridor pipe must couple Steam Engine #1 and #2`);

    // Check ONE central inline Small electric pole covers ALL 4 Steam Engines & auto-wires to next expansion pole
    computePoleSupplyBounds(pole1.gx, pole1.gz, 1, 1, COAL_POWER_SMALL_POLE_SUPPLY, boundsScratch);
    for (const [idx, se] of [se1, se2, se3, se4].entries()) {
      assert.equal(
        doesFootprintOverlapSupplyBounds(
          se.gx,
          se.gz,
          se.width,
          se.height,
          boundsScratch.minGx,
          boundsScratch.maxGx,
          boundsScratch.minGz,
          boundsScratch.maxGz
        ),
        true,
        `dir=${dir}: Central inline Small pole must cover Steam Engine #${idx + 1}`
      );
    }
    const polePitch = Math.hypot(pole2.gx - pole1.gx, pole2.gz - pole1.gz);
    assert.ok(
      polePitch <= COAL_POWER_SMALL_POLE_WIRE_REACH,
      `dir=${dir}: Inline expansion pole pitch (${polePitch}) must be <= Small electric pole wire reach (${COAL_POWER_SMALL_POLE_WIRE_REACH})`
    );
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

test('CapytorioCoalPowerTutorialRunner: builds fresh 1:2:4 (3.6 MW) Coal Power Plant, links Main Grid, and doubles in-place to 1:4:8 (7.2 MW) on 2nd run without running a new belt', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    const { runner } = runCoalPowerToCompletion(engine);
    const snap = runner.getSnapshot();

    assert.equal(snap.status, 'completed', `Expected completed, got ${snap.status}: ${snap.actionDetail}`);
    assert.equal(countVariant(engine, 'offshore_pump'), 1, 'Must place exactly 1 Offshore pump');
    assert.equal(countVariant(engine, 'boiler'), 2, 'Must place exactly 2 Boilers');
    assert.equal(countVariant(engine, 'steam_engine'), 4, 'Must place exactly 4 Steam engines');
    assert.ok(countVariant(engine, 'burner_inserter') >= 2, 'Must place 2 Burner inserters');
    assert.ok(countVariant(engine, 'burner_mining_drill') >= 6, 'Must place 6 blackout-proof Coal Burner mining drills');
    assert.equal(countVariant(engine, 'electric_mining_drill'), 0, 'Coal Power Tutorial must use Burner mining drills instead of Electric');

    assert.ok(snap.coalPower, 'Snapshot must publish coalPower telemetry');
    assert.ok(snap.coalPower.steamTempC >= 165, `Expected 165C steam, got ${snap.coalPower.steamTempC}`);
    assert.equal(snap.coalPower.steamCapacityKw, 3600, 'Expected 3.6 MW (3600 kW) Steam engine capacity');
    assert.equal(snap.coalPower.gridLinked, true, 'All 4 Steam engines must be linked to Main Grid (network 1)');

    // Re-running Coal Power Tutorial a 2nd time must expand the EXISTING station & Coal mine IN-PLACE:
    // 2->4 Boilers, 4->8 Steam engines (7.2 MW), 6->12 Burner mining drills, 1 Offshore pump, and ZERO new trunk belt!
    const drillsBefore = countVariant(engine, 'burner_mining_drill');
    const beltsBefore = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'belt' || m.type === 'tunnel'
    ).length;

    const secondPlan = planCoalPowerTutorialForEngine(engine);
    assert.equal(secondPlan.ok, true);
    if (secondPlan.ok) {
      assert.equal(secondPlan.plan.mode, 'expand_existing', '2nd run must expand the existing Coal Power Station in-place');
      assert.equal(secondPlan.plan.offshorePumpTile, null, '2nd run must reuse existing Offshore pump');
    }

    const secondRun = runCoalPowerToCompletion(engine, 4800);
    const snap2 = secondRun.runner.getSnapshot();
    assert.equal(snap2.status, 'completed', `2nd run expansion failed: ${snap2.actionDetail}`);
    assert.equal(countVariant(engine, 'offshore_pump'), 1, 'Must NOT duplicate Offshore pump on 2nd run');
    assert.equal(countVariant(engine, 'boiler'), 4, '2nd run must double Boilers (2 -> 4)');
    assert.equal(countVariant(engine, 'steam_engine'), 8, '2nd run must double Steam engines (4 -> 8 = 7.2 MW)');
    assert.equal(
      countVariant(engine, 'burner_mining_drill'),
      drillsBefore * 2,
      '2nd run must double Coal mining production in-place (6 -> 12 Burner mining drills)'
    );
    const beltsAfter = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'belt' || m.type === 'tunnel'
    ).length;
    assert.ok(
      beltsAfter - beltsBefore <= 24,
      `2nd run must extend existing belts locally instead of running a new trunk belt (added ${beltsAfter - beltsBefore} belt tiles)`
    );
    assert.ok(snap2.coalPower, '2nd run snapshot must publish coalPower telemetry');
    assert.equal(snap2.coalPower.mode, 'expand_existing');
    assert.equal(snap2.coalPower.steamCapacityKw, 7200, 'Expanded station must have 7.2 MW (7200 kW) capacity');
    assert.ok(snap2.coalPower.steamTempC >= 165, `Expanded station must reach 165C steam, got ${snap2.coalPower.steamTempC}`);
    assert.equal(snap2.coalPower.gridLinked, true, 'All 8 Steam engines must stay linked to Main Grid');
    assert.ok(
      snap2.coalPower.coalDrillsActive >= 12,
      `All 12 expanded Coal drills must be active (got ${snap2.coalPower.coalDrillsActive})`
    );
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
    const engine = createEngineForSeed(7005, 'default');
    // Build a complete Coal Power Plant first
    const { runner: firstRunner } = runCoalPowerToCompletion(engine, 4800);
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

    // Place a consumer (electric inserter inside the central pole corridor, or an Assembling machine wired to stationPole)
    // so network 2 actively serves a consumer on its own dedicated grid!
    const stationPole = Array.from(engine.machines.values()).find((m) =>
      isCapytorioElectricPoleVariant(m.variantItemId)
    );
    assert.ok(stationPole, 'Station must still have its local electric pole');
    engine.addPocketItem('inserter', 2);
    let placedConsumer = false;
    for (let dx = -2; dx <= 2 && !placedConsumer; dx++) {
      for (let dz = -2; dz <= 2 && !placedConsumer; dz++) {
        const res = engine.placeMachine('inserter', stationPole.gx + dx, stationPole.gz + dz, 0);
        if (res.ok) placedConsumer = true;
      }
    }
    assert.equal(placedConsumer, true, 'Should place test consumer on existing station pole grid');

    engine.electricNetwork.markDirty();
    engine.getElectricNetworkSnapshot(1);
    const dedicatedNetId = seAnchor.powerNetworkId ?? 0;
    assert.ok(dedicatedNetId > 1, `Station must sit on its own dedicated network > 1, got ${dedicatedNetId}`);
    const polesBefore = countAllPoles(engine);

    // Re-plan and re-run Coal Power Tutorial — expands in-place on Network 2 and MUST NOT reconnect back to UFO (Network 1)!
    const planRes = planCoalPowerTutorialForEngine(engine);
    assert.equal(planRes.ok, true);
    if (planRes.ok) {
      assert.equal(
        planRes.plan.mode,
        'expand_existing',
        `Healthy expandable station on dedicated grid must expand_existing, got ${planRes.plan.mode}`
      );
    }

    const { runner: secondRunner } = runCoalPowerToCompletion(engine, 4800);
    assert.equal(secondRunner.getStatus(), 'completed');
    engine.electricNetwork.markDirty();
    engine.getElectricNetworkSnapshot(1);
    const expandedEngines = Array.from(engine.machines.values()).filter(
      (m) => m.variantItemId === 'steam_engine'
    );
    assert.equal(expandedEngines.length, 8, 'Must expand in-place to 8 Steam engines on dedicated grid');
    assert.ok(
      expandedEngines.every((se) => (se.powerNetworkId ?? 0) === dedicatedNetId),
      'All expanded Steam engines must stay on dedicated Network 2 without reconnecting to UFO (Network 1)'
    );
    assert.ok(
      countAllPoles(engine) <= polesBefore + 2,
      `Must ONLY add local inline expansion pole(s), zero reconnect relay poles (before=${polesBefore}, after=${countAllPoles(engine)})`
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
      assert.ok(coalRes.plan.phases.length >= 5);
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
      stepAutopilot(engine, runner, hero, 0.05, 1);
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
      stepAutopilot(engine, runner, hero, 0.05, 1);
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
      stepAutopilot(engine, runner, hero, 0.05, 1);
    }
    assert.equal(
      engine.machines.size,
      initialMachines,
      'Coal Power tutorial must pause briefly at 1x before acting so the player can read the phase description'
    );

    // Advance until at least 2 machines are placed, then undo one step.
    runner.setSpeed(4);
    for (let i = 0; i < 1400 && engine.machines.size < initialMachines + 2; i++) {
      stepAutopilot(engine, runner, hero, 0.05, 1);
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
      stepAutopilot(engine, runner, hero, 0.05, 1);
    }
    assert.equal(runner.getStatus(), 'completed', 'Coal Power tutorial should still complete cleanly after Undo + Resume');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTutorialDirectorBar & CapytorioPlayController wire normal walk speed, design thoughts, speeds & Undo controls', () => {
  const barPath = path.resolve(
    process.cwd(),
    'src/capygame/capytorio/ui/CapytorioTutorialDirectorBar.tsx'
  );
  const barSrc = fs.readFileSync(barPath, 'utf8');
  assert.ok(barSrc.includes('STARTER_TUTORIAL_SPEEDS'), 'Director bar must render STARTER_TUTORIAL_SPEEDS');
  assert.ok(barSrc.includes('autopilot-speed-group'), 'Director bar must expose speed selector container');
  assert.ok(barSrc.includes('autopilot-speed-select'), 'Director bar must collapse playback speeds into a single dropdown control');
  assert.ok(barSrc.includes('autopilot-undo-btn'), 'Director bar must expose Undo step button');
  assert.ok(barSrc.includes('autopilot-action-thought'), 'Director bar must display Capybara design thought');
  assert.ok(barSrc.includes('autopilot-phase-summary'), 'Director bar must display phase goal summary');
  assert.ok(barSrc.includes('autopilot-notes-toggle'), 'Director bar must expose Why/Notes toggle');
  assert.ok(
    barSrc.includes('left-[calc(0.5rem+var(--sal))]') &&
      barSrc.includes('sm:right-auto') &&
      !barSrc.includes('sm:left-1/2') &&
      !barSrc.includes('sm:-translate-x-1/2'),
    'Director bar must stay docked at the top-left on desktop instead of centering over the viewport'
  );

  const psmPath = path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts');
  const ctrlPath = path.resolve(process.cwd(), 'src/capygame/capytorio/sim/CapytorioPlayController.ts');
  const clipCtrlPath = path.resolve(
    process.cwd(),
    'src/capygame/capytorio/sim/CapytorioBlueprintClipboardController.ts'
  );
  const ctrlSrc = fs.readFileSync(ctrlPath, 'utf8');
  const psmSrc =
    fs.readFileSync(psmPath, 'utf8') +
    '\n' +
    ctrlSrc +
    '\n' +
    fs.readFileSync(clipCtrlPath, 'utf8');
  assert.ok(
    psmSrc.includes('tutorial.undoLastStep()'),
    'PlayStyleManager/CapytorioPlayController.undoCapytorioAction must delegate active tutorial steps to undoLastStep()'
  );
  assert.ok(
    ctrlSrc.includes('stepTutorialTravelZoomAndWalkSpeed(') &&
      ctrlSrc.includes('computeTutorialAutopilotWalkSpeed(') &&
      ctrlSrc.includes('zoomStep.walkSpeedMetersPerSec'),
    'CapytorioPlayController must drive tutorial walking with stepTutorialTravelZoomAndWalkSpeed + computeTutorialAutopilotWalkSpeed'
  );
  assert.ok(
    ctrlSrc.includes('if (tutorialActive || this.host.capytorioEngine.isHeroBeltImmune())') ||
      (ctrlSrc.includes('const heroBeltImmune = Boolean(this.host.capytorioEngine?.isHeroBeltImmune())') &&
        ctrlSrc.includes('if (tutorialActive || heroBeltImmune)')),
    'CapytorioPlayController must suppress passive conveyor belt push while tutorial autopilot is actively running'
  );
});

test('CapytorioCoalPowerTutorialRunner: never stalls in a settle-beat treadmill on a moving belt at 1x speed', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const hero = { x: 0, z: 4.5 };
    const runner = new CapytorioCoalPowerTutorialRunner(engine, {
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

    const dt = 0.05;
    const beltVel: [number, number] = [0, 0];
    let completed = false;
    for (let step = 0; step < 9000; step++) {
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
      `Coal Power tutorial at 1x speed must never stall on a belt, got status=${snap.status} phase=${snap.phaseIndex + 1} progress=${Math.round(snap.progress01 * 100)}% detail="${snap.actionDetail}"`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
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
    assert.ok(countAllPoles(engine) >= 1, 'Seed 1593868273 must place at least the central inline electric pole');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: completes cleanly in scoped Tutorial Free Build Mode with 0 UFO items, 0 pocket items, and engine.freeBuildMode === false preserved', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    engine.freeBuildMode = false;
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
      `Scoped Free Build Coal Power Tutorial must complete, got ${snap.status}: ${snap.actionDetail}`
    );
    assert.equal(
      engine.freeBuildMode,
      false,
      'Scoped tutorial Free Build Mode must leave engine.freeBuildMode === false untouched after completion'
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

    // Place a clean isolated running Coal Power Station fixture > 44 tiles from UFO (0,0),
    // then wall off r=2..38 around (0,0) so NO pole tier (even 32-tile Big electric pole) can bridge to Network 1.
    engine.freeBuildMode = true;
    const shores = findShorelinePumpCandidates(engine, new Set<string>(), 110)
      .filter((s) => Math.hypot(s.gx, s.gz) >= 48)
      .sort((a, b) => Math.hypot(a.gx, a.gz) - Math.hypot(b.gx, b.gz));
    assert.ok(shores.length > 0, 'Seed 1593868273 must have a distant shoreline >= 48 tiles from UFO');
    let seAnchor: ReturnType<typeof engine.getMachineAt> = undefined;
    for (const shore of shores) {
      const offsets = [
        { bx: shore.outTile.gx + 1, bz: shore.outTile.gz - 1 },
        { bx: shore.outTile.gx - 3, bz: shore.outTile.gz - 1 },
      ];
      for (const { bx, bz } of offsets) {
        if (
          Math.hypot(bx, bz) >= 44 &&
          engine.canFootprintFit(bx, bz - 6, 4, 10, undefined, false, false)
        ) {
          if (
            engine.placeMachine('offshore_pump', shore.gx, shore.gz, shore.dir).ok &&
            engine.placeMachine('pipe', shore.outTile.gx, shore.outTile.gz, 0).ok &&
            engine.placeMachine('boiler', bx, bz, 0).ok &&
            engine.placeMachine('steam_engine', bx, bz - 5, 0).ok &&
            engine.placeMachine('burner_inserter', bx + 1, bz + 2, 0).ok &&
            engine.placeMachine('small_electric_pole', bx + 3, bz - 3, 0).ok
          ) {
            engine.insertPocketFuelToGenerator(bx, bz, 10);
            engine.step(0.5);
            seAnchor = engine.getMachineAt(bx, bz - 5);
            break;
          }
        }
      }
      if (seAnchor) break;
    }
    assert.ok(seAnchor, 'Must place isolated distant station fixture > 44 tiles from UFO');

    // Wall off UFO Landing Pad (0,0) across r=2..38 so no pole tier (even 32-tile Big pole) can bridge to Network 1.
    // Tile with 5x5 oil_refinery -> 3x3 assembling_machine_1 -> 1x1 wooden_chest gap fill to cover every dry tile
    // using ~300 placements instead of ~5,800 individual 1x1 chests.
    for (let gx = -38; gx <= 34; gx += 5) {
      for (let gz = -38; gz <= 34; gz += 5) {
        if (gx + 4 >= -1 && gx <= 1 && gz + 4 >= -1 && gz <= 1) continue;
        engine.placeMachine('oil_refinery', gx, gz, 0);
      }
    }
    for (let gx = -38; gx <= 36; gx += 3) {
      for (let gz = -38; gz <= 36; gz += 3) {
        if (gx + 2 >= -1 && gx <= 1 && gz + 2 >= -1 && gz <= 1) continue;
        if (engine.getMachineAt(gx, gz)) continue;
        engine.placeMachine('assembling_machine_1', gx, gz, 0);
      }
    }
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

test('CapytorioCoalPowerTutorialRunner: builds a 6-drill dual-lane Coal mining site and cuts hero walking distance with single-circuit build order', () => {
  try {
    for (const seed of [1042, 1593868273]) {
      const engine = createEngineForSeed(seed, 'default');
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
      runner.start();

      let totalWalkTiles = 0;
      for (let ticks = 0; ticks < 4800; ticks++) {
        const st = runner.getStatus();
        if (st === 'completed' || st === 'blocked' || st === 'idle') break;
        const wt = runner.getWalkTarget();
        if (wt) {
          const dx = wt.localX - hero.x;
          const dz = wt.localZ - hero.z;
          const dist = Math.hypot(dx, dz);
          const walkStep = Math.min(dist, 24 * runner.getSpeed() * 0.05);
          if (dist > 1e-4) {
            hero.x += (dx / dist) * walkStep;
            hero.z += (dz / dist) * walkStep;
            totalWalkTiles += walkStep / CAPYTORIO_TILE_SIZE;
          }
        }
        runner.tick(0.05);
        engine.step(0.05 * runner.getSpeed());
      }

      const snap = runner.getSnapshot();
      assert.equal(snap.status, 'completed', `Seed ${seed} must complete: ${snap.actionDetail}`);
      const burnerDrills = Array.from(engine.machines.values()).filter(
        (m) => m.variantItemId === 'burner_mining_drill'
      );
      assert.ok(
        burnerDrills.length >= 6,
        `Seed ${seed}: Expected >= 6 Burner mining drills in Coal mining site, got ${burnerDrills.length}`
      );
      assert.equal(
        countVariant(engine, 'electric_mining_drill'),
        0,
        'Coal Power Tutorial must keep Coal mining blackout-proof (0 electric drills)'
      );
      // Verify drills face two opposing directions onto a shared central collector belt (dual-lane fill)
      const uniqueDirs = new Set(burnerDrills.map((d) => d.dir));
      assert.equal(
        uniqueDirs.size,
        2,
        `Seed ${seed}: Expected 2 opposing drill rows filling both belt lanes, got dirs=${[...uniqueDirs].join(',')}`
      );
      assert.ok(
        snap.coalPower && snap.coalPower.coalDrillsActive >= 6,
        `Seed ${seed}: All 6 Coal drills must be active & fueled (got ${snap.coalPower?.coalDrillsActive})`
      );
      // Single-circuit order (UFO -> Coal -> Power Row -> Shoreline -> Main Grid) cuts walk distance by >60%
      assert.ok(
        totalWalkTiles < 420,
        `Seed ${seed}: Expected minimal single-circuit walk (<420 tiles), got ${Math.round(totalWalkTiles)} tiles`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: open expansion runway scales cleanly from 1:2:4 (3.6 MW) to full 1:20:40 (36 MW) capacity with zero obstructions', () => {
  try {
    const engine = createEngineForSeed(1042, 'default');
    const { runner } = runCoalPowerToCompletion(engine, 4800);
    assert.equal(runner.getStatus(), 'completed');

    const plan = runner.getPlan();
    assert.ok(plan?.expansionMeta, 'Build plan must publish expansionMeta');
    const meta = plan.expansionMeta;
    assert.ok(
      meta.expansionColumns >= 18,
      `Expected >= 18 open expansion columns for full 1:20:40 (36 MW) capacity, got ${meta.expansionColumns}`
    );

    // Simulate the player extending the power generation row by 18 more columns (2 -> 20 Boilers, 4 -> 40 Steam engines = 36 MW!)
    engine.freeBuildMode = true;
    const beltDir: CapytorioDirection =
      meta.headSide === 'west'
        ? (((1 + meta.blockDir) & 3) as CapytorioDirection)
        : (((3 + meta.blockDir) & 3) as CapytorioDirection);

    for (let col = 1; col <= 18; col++) {
      const lx =
        meta.headSide === 'west'
          ? COAL_POWER_BLOCK_W + (col - 1) * COAL_POWER_EXPANSION_COLUMN_W
          : -col * COAL_POWER_EXPANSION_COLUMN_W;

      const boiler = transformBlockSubRect(meta.originGx, meta.originGz, meta.blockDir, lx, 11, 3, 2, 0);
      const seFront = transformBlockSubRect(meta.originGx, meta.originGz, meta.blockDir, lx, 6, 3, 5, 0);
      const seBack = transformBlockSubRect(meta.originGx, meta.originGz, meta.blockDir, lx, 0, 3, 5, 0);
      const corrPipe = transformBlockTile(meta.originGx, meta.originGz, meta.blockDir, lx + 1, 5);
      const inserter = transformBlockSubRect(meta.originGx, meta.originGz, meta.blockDir, lx + 1, 13, 1, 1, 0);

      assert.equal(
        engine.placeMachine('boiler', boiler.gx, boiler.gz, boiler.dir).ok,
        true,
        `Expansion column #${col} Boiler must place cleanly without obstructions`
      );
      assert.equal(
        engine.placeMachine('steam_engine', seFront.gx, seFront.gz, seFront.dir).ok,
        true,
        `Expansion column #${col} Front Steam engine must place cleanly`
      );
      assert.equal(
        engine.placeMachine('steam_engine', seBack.gx, seBack.gz, seBack.dir).ok,
        true,
        `Expansion column #${col} Back Steam engine must place cleanly`
      );
      assert.equal(
        engine.placeMachine('pipe', corrPipe.gx, corrPipe.gz, 0).ok,
        true,
        `Expansion column #${col} Corridor Steam pipe must place cleanly`
      );
      assert.equal(
        engine.placeMachine('burner_inserter', inserter.gx, inserter.gz, inserter.dir).ok,
        true,
        `Expansion column #${col} Burner inserter must place cleanly`
      );

      // Extend straight Coal belt along local lz = 14
      for (let bx = 0; bx < COAL_POWER_EXPANSION_COLUMN_W; bx++) {
        const bt = transformBlockTile(meta.originGx, meta.originGz, meta.blockDir, lx + bx, 14);
        assert.equal(
          engine.placeMachine('transport_belt', bt.gx, bt.gz, beltDir).ok,
          true,
          `Expansion column #${col} Coal belt tile ${bx} must place cleanly`
        );
      }

      // Stamp 1 inline Small electric pole every 2 columns (6-tile pitch <= 7.5 wire reach!)
      if (col % 2 === 1) {
        const poleLx = meta.headSide === 'west' ? lx + 2 : lx;
        const pt = transformBlockTile(meta.originGx, meta.originGz, meta.blockDir, poleLx, 5);
        assert.equal(
          engine.placeMachine('small_electric_pole', pt.gx, pt.gz, 0).ok,
          true,
          `Expansion column #${col} Inline Small electric pole must place cleanly`
        );
      }

      // Seed fuel into newly added Boiler so we verify end-to-end water & steam flow across all 20 Boilers
      engine.insertPocketFuelToGenerator(boiler.gx, boiler.gz, 4);
    }

    // Step simulation and verify all 20 Boilers + 40 Steam Engines (36 MW) share water, produce 165C steam, and link Main Grid!
    for (let i = 0; i < 40; i++) {
      engine.step(0.1);
    }
    engine.ensureFluidNetworkSynced();
    engine.electricNetwork.markDirty();
    engine.getElectricNetworkSnapshot(1);

    const allBoilers = Array.from(engine.machines.values()).filter((m) => m.variantItemId === 'boiler');
    const allEngines = Array.from(engine.machines.values()).filter((m) => m.variantItemId === 'steam_engine');
    assert.equal(allBoilers.length, 20, 'Expanded plant must have 20 Boilers');
    assert.equal(allEngines.length, 40, 'Expanded plant must have 40 Steam engines (36 MW)');

    let enginesOnMainGrid = 0;
    let enginesWithSteam = 0;
    for (const se of allEngines) {
      if ((se.powerNetworkId ?? 0) === 1) enginesOnMainGrid++;
      const sBox = engine.fluidNetwork.getMachineFluidSnapshots(se.id)[0];
      if (sBox && sBox.fluidId === 'steam' && sBox.temperature >= 165 && sBox.segmentAmount > 0.05) {
        enginesWithSteam++;
      }
    }
    assert.equal(enginesOnMainGrid, 40, 'All 40 expanded Steam engines must link seamlessly to Main Grid (Network 1)');
    assert.equal(enginesWithSteam, 40, 'All 40 expanded Steam engines must receive 165C Steam from the 1 Offshore pump');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialPlanner: calculates exact Boiler Coal demand, places plant neatly halfway between Water and Coal, and scales 2->4->8 Boilers in-place until full capacity', () => {
  try {
    // 1. Verify exact Boiler Coal consumption & net Burner mining drill math (1.8 MW / 4 MJ = 0.45 coal/s)
    assert.ok(
      Math.abs(COAL_POWER_BOILER_COAL_PER_SEC - 0.45) < 1e-6,
      `Boiler full-load Coal rate must be 0.45 coal/s, got ${COAL_POWER_BOILER_COAL_PER_SEC}`
    );
    assert.ok(
      COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC > 0.29 &&
        COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC < 0.32,
      `Burner mining drill net Coal rate must be ~0.3034 coal/s, got ${COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC}`
    );
    const budget4 = computeCoalPowerFuelBudget(4, 6, 0, true);
    assert.ok(budget4.boilerCoalDemandPerSec >= 1.8, '4 Boilers must demand >= 1.8 coal/s');
    assert.equal(budget4.targetAdditionalBurnerDrills, 6, 'Run #2 (4 Boilers, 6 existing drills) must add +6 drills -> 12 total');
    assert.ok(
      budget4.projectedTotalCoalSupplyPerSec > budget4.boilerCoalDemandPerSec * 1.5,
      'Expanded 12-drill Coal mine must comfortably exceed 4-Boiler full-load consumption'
    );
    // Custom under-supplied station (2 existing drills scaling to 8 Boilers): must add enough drills to exceed 3.72 coal/s!
    const underSupplied8 = computeCoalPowerFuelBudget(8, 2, 0, true);
    assert.ok(
      underSupplied8.projectedTotalCoalSupplyPerSec >= underSupplied8.boilerCoalDemandPerSec,
      `Under-supplied station scaling to 8 Boilers must fully meet demand (${underSupplied8.projectedTotalCoalSupplyPerSec.toFixed(2)} >= ${underSupplied8.boilerCoalDemandPerSec.toFixed(2)})`
    );

    // 2. Multi-seed midpoint balance + Run #2 in-place doubling (4B / 8SE / 12D, zero new trunk belt!)
    for (const seed of [2026, 7005]) {
      const engine = createEngineForSeed(seed, 'default');
      const r1 = runCoalPowerToCompletion(engine, 4800);
      assert.equal(r1.runner.getStatus(), 'completed', `Seed ${seed} Run #1 must complete`);
      const plan1 = r1.runner.getPlan();
      assert.ok(plan1 && plan1.boilerTiles.length === 2 && plan1.coalDrillTiles.length >= 6);
      const b0 = plan1.boilerTiles[0];
      const dWater =
        Math.abs(plan1.waterTapTile.gx - b0.gx) + Math.abs(plan1.waterTapTile.gz - b0.gz);
      const dCoal =
        Math.abs(plan1.coalDrillTiles[0].gx - b0.gx) + Math.abs(plan1.coalDrillTiles[0].gz - b0.gz);
      assert.ok(
        Math.abs(dWater - dCoal) <= 18,
        `Seed ${seed}: Power plant must be placed neatly halfway between Water (dW=${dWater}) and Coal (dC=${dCoal})`
      );

      const beltsBeforeR2 = Array.from(engine.machines.values()).filter(
        (m) => m.type === 'belt' || m.type === 'tunnel'
      ).length;
      const r2 = runCoalPowerToCompletion(engine, 4800);
      const snap2 = r2.runner.getSnapshot();
      assert.equal(snap2.status, 'completed', `Seed ${seed} Run #2 must complete: ${snap2.actionDetail}`);
      assert.equal(countVariant(engine, 'boiler'), 4, `Seed ${seed}: Run #2 must reach 4 Boilers`);
      assert.equal(countVariant(engine, 'steam_engine'), 8, `Seed ${seed}: Run #2 must reach 8 Steam engines`);
      assert.equal(countVariant(engine, 'offshore_pump'), 1, `Seed ${seed}: Must keep 1 Offshore pump`);
      const drillsR2 = countVariant(engine, 'burner_mining_drill');
      assert.ok(drillsR2 >= 12, `Seed ${seed}: Run #2 must double Coal mining to >= 12 drills (got ${drillsR2})`);
      assert.ok(
        drillsR2 * COAL_POWER_BURNER_DRILL_NET_COAL_PER_SEC >= computeCoalPowerFuelBudget(4, 0, 0, false).boilerCoalDemandPerSec,
        `Seed ${seed}: Run #2 net Coal output must fully supply 4 Boilers`
      );
      const beltsAfterR2 = Array.from(engine.machines.values()).filter(
        (m) => m.type === 'belt' || m.type === 'tunnel'
      ).length;
      assert.ok(
        beltsAfterR2 - beltsBeforeR2 <= 24,
        `Seed ${seed}: Run #2 must expand existing belt locally without running a new Coal-to-Boiler belt (added ${beltsAfterR2 - beltsBeforeR2})`
      );
      assert.equal(snap2.coalPower?.gridLinked, true);
    }

    // 3. Free Build multi-run scaling: 2 -> 4 -> 8 -> 16 -> 20 Boilers (36 MW), then already_healthy!
    const fbEngine = createEngineForSeed(1042, 'default');
    fbEngine.freeBuildMode = true;
    const expectedBoilers = [2, 4, 8, 16, 20];
    for (const targetB of expectedBoilers) {
      const { runner } = runCoalPowerToCompletion(fbEngine, 4800);
      assert.equal(runner.getStatus(), 'completed', `Free Build scaling to ${targetB} Boilers must complete`);
      assert.equal(countVariant(fbEngine, 'boiler'), targetB, `Expected ${targetB} Boilers after expansion`);
      assert.equal(countVariant(fbEngine, 'steam_engine'), targetB * 2, `Expected ${targetB * 2} Steam engines`);
      assert.equal(countVariant(fbEngine, 'offshore_pump'), 1, 'Must keep single Offshore pump through 1:20:40');
    }
    // Once full 1:20:40 (36 MW) capacity is reached, re-running returns already_healthy with zero duplicates!
    const atCapPlan = planCoalPowerTutorialForEngine(fbEngine);
    assert.equal(atCapPlan.ok, true);
    if (atCapPlan.ok) {
      assert.equal(
        atCapPlan.plan.mode,
        'already_healthy',
        `At full 20-boiler capacity, re-run must return already_healthy, got ${atCapPlan.plan.mode}`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('stepTutorialTravelZoomAndWalkSpeed: zooms out to rapidly speed up long tutorial walks and zooms back in smoothly at destination', () => {
  const scratch = { nextZoomDist: 1.15, walkSpeedMetersPerSec: 11.5, travelZoomActive: false };
  const buildZoom = 1.1;

  // 1. Short local building step (8m = 4 tiles): camera stays zoomed in with zero wobble & steady speed
  stepTutorialTravelZoomAndWalkSpeed(buildZoom, buildZoom, 8.0, false, 0.05, 1, true, scratch);
  assert.equal(scratch.travelZoomActive, false, 'Short local building step must not trigger travel zoom-out');
  assert.equal(scratch.nextZoomDist, buildZoom, 'Short local step must leave camera zoom undisturbed');
  assert.ok(
    scratch.walkSpeedMetersPerSec >= 10 && scratch.walkSpeedMetersPerSec <= 13.5,
    `Short step walk speed should stay calm & legible, got ${scratch.walkSpeedMetersPerSec}`
  );

  // 2. Starting already zoomed out manually (zoom=3.0) begins walking at speed proportional to live camera zoom
  const startZoomedOut = stepTutorialTravelZoomAndWalkSpeed(3.0, buildZoom, 8.0, false, 0.05, 1, true, {
    nextZoomDist: 3.0,
    walkSpeedMetersPerSec: 0,
    travelZoomActive: false,
  });
  assert.ok(
    startZoomedOut.walkSpeedMetersPerSec > scratch.walkSpeedMetersPerSec * 2.0,
    `Starting zoomed out (3.0) must begin walking faster relative to camera altitude (got ${startZoomedOut.walkSpeedMetersPerSec.toFixed(1)} vs ${scratch.walkSpeedMetersPerSec.toFixed(1)})`
  );

  // 3. Long 160m (80-tile) walk: smoothly zooms out while accelerating, then smoothly zooms back in & slows down on approach
  let zoom = buildZoom;
  let active = false;
  let rem = 160.0;
  let peakZoom = zoom;
  let peakSpeed = 0;
  let totalSec = 0;

  for (let i = 0; i < 240 && rem > 0.25; i++) {
    stepTutorialTravelZoomAndWalkSpeed(zoom, buildZoom, rem, active, 0.05, 1, true, scratch);
    zoom = scratch.nextZoomDist;
    active = scratch.travelZoomActive;
    if (zoom > peakZoom) peakZoom = zoom;
    if (scratch.walkSpeedMetersPerSec > peakSpeed) peakSpeed = scratch.walkSpeedMetersPerSec;
    rem = Math.max(0, rem - scratch.walkSpeedMetersPerSec * 0.05);
    totalSec += 0.05;
  }

  assert.ok(
    rem <= 0.25,
    `Long walk simulation must reach destination (rem=${rem.toFixed(3)}m)`
  );
  assert.ok(
    peakZoom > 3.5 && peakZoom <= TUTORIAL_TRAVEL_ZOOM_MAX_DIST + 1e-6,
    `Long walk must zoom camera out cleanly (peakZoom=${peakZoom.toFixed(2)})`
  );
  assert.ok(
    peakSpeed > 45,
    `Long walk must accelerate rapidly when zoomed out (peakSpeed=${peakSpeed.toFixed(1)} m/s)`
  );
  assert.ok(
    totalSec < 6.0,
    `160m (80-tile) tutorial walk at 1x must finish briskly in < 6s (took ${totalSec.toFixed(2)}s)`
  );

  // Settle at destination (rem = 0): camera smoothly zooms back in to buildZoom and slows back down for placement!
  for (let i = 0; i < 60; i++) {
    stepTutorialTravelZoomAndWalkSpeed(zoom, buildZoom, 0, active, 0.05, 1, true, scratch);
    zoom = scratch.nextZoomDist;
    active = scratch.travelZoomActive;
  }
  assert.ok(
    Math.abs(zoom - buildZoom) < 0.05,
    `Camera must zoom smoothly back in to buildZoom (${buildZoom}) at destination, got ${zoom.toFixed(2)}`
  );
  assert.equal(active, false, 'Travel zoom must release cleanly once settled back at buildZoom');
  assert.ok(
    scratch.walkSpeedMetersPerSec < 12,
    `Walk speed must slow back down for careful building placement, got ${scratch.walkSpeedMetersPerSec.toFixed(1)} m/s`
  );
});

test('CapytorioCoalPowerTutorialRunner: self-powering Coal mining site uses flipped Burner drills + spur belts + Burner inserters and runs perpetually (> 150s)', () => {
  try {
    const engine = createEngineForSeed(7005, 'default');
    const { runner } = runCoalPowerToCompletion(engine, 4800);
    assert.equal(runner.getStatus(), 'completed');

    const coalDrills = Array.from(engine.machines.values()).filter(
      (m) => m.variantItemId === 'burner_mining_drill'
    );
    assert.ok(coalDrills.length >= 6, `Expected >= 6 Coal Burner mining drills, got ${coalDrills.length}`);

    let flippedCount = 0;
    let unflippedCount = 0;
    let pairedSpurCount = 0;
    let pairedInserterCount = 0;
    const coalMineInserters: Array<{ gx: number; gz: number }> = [];

    for (const d of coalDrills) {
      if (d.flipped) flippedCount++;
      else unflippedCount++;

      // 1. Drill eject tile must be a 1-tile spur belt facing the same direction into the central spine
      const ej = engine.getMachineFrontEjectTile(d);
      const spur = engine.getMachineAt(ej.targetGx, ej.targetGz);
      assert.ok(spur && spur.type === 'belt', `Drill at (${d.gx},${d.gz}) must eject onto a spur belt`);
      if (spur && spur.type === 'belt' && spur.dir === d.dir) {
        const spine = engine.getMachineAt(
          spur.gx + CAPYTORIO_DIR_DX[spur.dir],
          spur.gz + CAPYTORIO_DIR_DZ[spur.dir]
        );
        assert.ok(spine && spine.type === 'belt', 'Spur belt must feed into central collector spine belt');
        pairedSpurCount++;

        // 2. Downstream spine belt tile must have a paired self-fueling Burner inserter feeding this drill
        if (spine) {
          const downstreamX = spine.gx + CAPYTORIO_DIR_DX[spine.dir];
          const downstreamZ = spine.gz + CAPYTORIO_DIR_DZ[spine.dir];
          const downstreamBelt = engine.getMachineAt(downstreamX, downstreamZ);
          assert.ok(
            downstreamBelt && downstreamBelt.type === 'belt',
            'Central spine must include downstream belt tile for self-fueling Burner inserter'
          );
          const insX = spur.gx + CAPYTORIO_DIR_DX[spine.dir];
          const insZ = spur.gz + CAPYTORIO_DIR_DZ[spine.dir];
          const ins = engine.getMachineAt(insX, insZ);
          assert.ok(
            ins && ins.variantItemId === 'burner_inserter',
            `Expected self-fueling Burner inserter at (${insX},${insZ}) beside drill (${d.gx},${d.gz})`
          );
          if (ins) {
            const pickX = ins.gx - CAPYTORIO_DIR_DX[ins.dir];
            const pickZ = ins.gz - CAPYTORIO_DIR_DZ[ins.dir];
            const dropX = ins.gx + CAPYTORIO_DIR_DX[ins.dir];
            const dropZ = ins.gz + CAPYTORIO_DIR_DZ[ins.dir];
            assert.equal(pickX, downstreamX, 'Burner inserter must pick from downstream central belt X');
            assert.equal(pickZ, downstreamZ, 'Burner inserter must pick from downstream central belt Z');
            assert.equal(
              engine.getMachineAt(dropX, dropZ)?.id,
              d.id,
              'Burner inserter must drop Coal straight into its paired Burner mining drill'
            );
            pairedInserterCount++;
            coalMineInserters.push({ gx: ins.gx, gz: ins.gz });
          }
        }
      }
    }

    assert.ok(
      flippedCount >= 1 && unflippedCount >= 1,
      `Opposing self-powering rows must use both flipped (${flippedCount}) and unflipped (${unflippedCount}) Burner mining drills`
    );
    assert.equal(pairedSpurCount, coalDrills.length, 'Every Run #1 Coal drill must have a 1-tile output spur belt');
    assert.equal(pairedInserterCount, coalDrills.length, 'Every Run #1 Coal drill must have a paired self-fueling Burner inserter');

    // 3. Step live simulation for 150 seconds (> initial 4-coal burn duration of ~106s) and verify perpetual self-fueling!
    for (let i = 0; i < 600; i++) {
      engine.step(0.25);
    }
    for (const d of coalDrills) {
      const coalInDrill = (d.inputBuffer.coal ?? 0) + (d.fuelTimer > 0 ? 1 : 0);
      assert.ok(
        coalInDrill > 0,
        `Drill at (${d.gx},${d.gz}) must stay perpetually self-fueled after 150s (fuelTimer=${d.fuelTimer}, inputCoal=${d.inputBuffer.coal ?? 0})`
      );
    }
    for (const pos of coalMineInserters) {
      const ins = engine.getMachineAt(pos.gx, pos.gz);
      assert.ok(ins && ins.fuelTimer > 0, `Coal-mine Burner inserter at (${pos.gx},${pos.gz}) must stay self-fueled after 150s`);
    }
    assert.ok(
      engine.powerSupplyMw >= 3.55,
      `Power plant must still output >= 3.55 MW after 150s, got ${engine.powerSupplyMw.toFixed(2)} MW`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Burner mining drill one-sided output, flipMachineAt, Undo/Redo, Pipette, Blueprint flip, Serializer & Factorio 2.1 mirror codec', async () => {
  try {
    const engine = createEngineForSeed(7005, 'default');
    engine.freeBuildMode = true;

    let spot: { gx: number; gz: number } | null = null;
    for (let r = 4; r <= 120 && !spot; r++) {
      for (let dx = -r; dx <= r && !spot; dx++) {
        for (let dz = -r; dz <= r && !spot; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = dx;
          const gz = dz;
          const ore = engine.getResourceAt(gx, gz);
          if (!ore || ore.resource !== 'coal') continue;
          if (
            engine.canFootprintFit(gx, gz, 2, 2) &&
            engine.canFootprintFit(gx, gz - 1, 2, 1)
          ) {
            spot = { gx, gz };
            break;
          }
        }
      }
    }
    assert.ok(spot, 'Must find a clear Coal spot for Burner mining drill flip test');

    const { gx, gz } = spot!;
    const leftBeltRes = engine.placeMachine('transport_belt', gx, gz - 1, 0);
    const rightBeltRes = engine.placeMachine('transport_belt', gx + 1, gz - 1, 0);
    assert.equal(leftBeltRes.ok, true);
    assert.equal(rightBeltRes.ok, true);

    // 1. Default unflipped drill facing North outputs strictly onto Left belt (gx, gz - 1)
    engine.selectedFlipped = false;
    const drillRes = engine.placeMachine('burner_mining_drill', gx, gz, 0);
    assert.equal(drillRes.ok, true);
    const drill = drillRes.machine!;
    assert.equal(Boolean(drill.flipped), false);
    assert.deepEqual(engine.getMachineFrontEjectTile(drill), {
      targetGx: gx,
      targetGz: gz - 1,
      edgeGx: gx,
      edgeGz: gz,
    });
    engine.addPocketItem('coal', 10);
    engine.insertPocketFuelToBurner(gx, gz, 4);
    for (let i = 0; i < 40; i++) engine.step(0.25);
    assert.ok(leftBeltRes.machine!.beltItems.length > 0, 'Unflipped drill must deliver Coal onto Left belt');
    assert.equal(rightBeltRes.machine!.beltItems.length, 0, 'Unflipped drill must NOT deliver Coal onto Right belt');

    // 2. Flip in-place: now outputs strictly onto Right belt (gx + 1, gz - 1)
    const flippedState = engine.flipMachineAt(gx, gz);
    assert.equal(flippedState, true);
    assert.equal(drill.flipped, true);
    assert.deepEqual(engine.getMachineFrontEjectTile(drill), {
      targetGx: gx + 1,
      targetGz: gz - 1,
      edgeGx: gx + 1,
      edgeGz: gz,
    });
    const inspectAfterFlip = engine.inspectTileAt(gx, gz);
    assert.equal(inspectAfterFlip.machine?.canFlip, true);
    assert.equal(inspectAfterFlip.machine?.flipped, true);
    for (let i = 0; i < 40; i++) engine.step(0.25);
    assert.ok(rightBeltRes.machine!.beltItems.length > 0, 'Flipped drill must deliver Coal onto Right belt');

    // 3. Undo & Redo preserve flipped state cleanly
    assert.equal(engine.undoLastAction().ok, true);
    assert.equal(Boolean(engine.getMachineAt(gx, gz)?.flipped), false, 'Undo must revert flipped state');
    assert.equal(engine.redoLastAction().ok, true);
    assert.equal(Boolean(engine.getMachineAt(gx, gz)?.flipped), true, 'Redo must restore flipped state');

    // 4. Pipette copies flipped state into selectedFlipped
    engine.selectedFlipped = false;
    const pip = engine.pipetteAt(gx, gz);
    assert.equal(pip.picked, true);
    assert.equal(engine.selectedFlipped, true, 'Pipette must copy flipped state from Burner mining drill');

    // 5. Blueprint copy + horizontal/vertical flip toggles flipped flag accurately
    const liveDrill = engine.getMachineAt(gx, gz)!;
    engine.captureBlueprint([liveDrill], 'copy');
    assert.equal(engine.clipboard?.entries[0]?.flipped, true);
    assert.equal(engine.flipBlueprintHorizontal(), true);
    assert.equal(Boolean(engine.clipboard?.entries[0]?.flipped), false, 'Horizontal blueprint flip must toggle drill flipped');
    assert.equal(engine.flipBlueprintVertical(), true);
    assert.equal(Boolean(engine.clipboard?.entries[0]?.flipped), true, 'Vertical blueprint flip must toggle drill flipped');

    // 6. Save serializer roundtrip preserves flipped
    const serialized = engine.serialize();
    const freshEngine = createEngineForSeed(7005, 'default');
    freshEngine.hydrate(serialized);
    assert.equal(
      Boolean(freshEngine.getMachineAt(gx, gz)?.flipped),
      true,
      'Serializer hydrate must restore Burner mining drill flipped state'
    );

    // 7. Factorio 2.1 blueprint string codec roundtrips mirror <-> flipped
    const encoded = await encodeFactorioBlueprintString({
      label: 'Flipped Drill Test',
      entries: engine.clipboard!.entries,
    });
    const decoded = await decodeFactorioBlueprintString(encoded);
    assert.equal(decoded.ok, true);
    const bpDrill = decoded.blueprints[0]?.entries.find((e) => e.toolId === 'burner_mining_drill');
    assert.ok(bpDrill, 'Decoded Factorio blueprint must contain burner_mining_drill');
    assert.equal(bpDrill?.flipped, true, 'Factorio blueprint mirror flag must roundtrip as flipped=true');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: runs out long straight Water pipe runs rapidly at 1x speed in both Free Build and survival modes', () => {
  try {
    for (const freeBuild of [true, false]) {
      const engine = createEngineForSeed(421337, 'default');
      engine.freeBuildMode = freeBuild;
      const hero = { x: 0, z: 4.35 };
      const runner = new CapytorioCoalPowerTutorialRunner(engine, {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      });
      runner.start();
      // Fast-forward setup phases at 4x, then switch to 1x as soon as the long Water pipeline starts
      runner.setSpeed(4);
      let inPipe = false;
      let pipeStartSec = 0;
      let pipeEndSec = -1;
      let pipeLen = 0;
      let simTime = 0;
      let zoomDist = 18;
      let travelActive = false;
      const zoomScratch = {
        nextZoomDist: 18,
        walkSpeedMetersPerSec: 11.5,
        travelZoomActive: false,
      };
      const dt = 0.05;

      for (let i = 0; i < 8000; i++) {
        const snap = runner.getSnapshot();
        if (snap.status === 'completed' || snap.status === 'blocked') break;
        const isPipe = snap.actionDetail.includes('Water pipeline');
        if (isPipe && !inPipe) {
          inPipe = true;
          runner.setSpeed(1);
          pipeStartSec = simTime;
        }
        if (isPipe) {
          const m = snap.actionDetail.match(/\/(\d+)\)/);
          if (m) pipeLen = Math.max(pipeLen, Number(m[1]));
        }
        if (
          !isPipe &&
          inPipe &&
          pipeEndSec < 0 &&
          !snap.actionDetail.includes('Pocket-crafting') &&
          !snap.actionDetail.includes('Smelting') &&
          !snap.actionDetail.includes('Hand-mining')
        ) {
          pipeEndSec = simTime;
          break;
        }
        const wt = runner.getWalkTarget();
        const speed = runner.getSpeed();
        if (wt) {
          const dx = wt.localX - hero.x;
          const dz = wt.localZ - hero.z;
          const dist = Math.hypot(dx, dz);
          const rem = Math.max(dist, wt.remainingMeters ?? dist);
          const zs = stepTutorialTravelZoomAndWalkSpeed(
            zoomDist,
            18,
            rem,
            travelActive,
            dt,
            speed,
            true,
            zoomScratch
          );
          zoomDist = zs.nextZoomDist;
          travelActive = zs.travelZoomActive;
          const walkSpeed = computeTutorialAutopilotWalkSpeed(
            Math.max(11.5, zs.walkSpeedMetersPerSec),
            speed
          );
          const step = Math.min(dist, walkSpeed * dt);
          if (dist > 1e-4) {
            hero.x += (dx / dist) * step;
            hero.z += (dz / dist) * step;
          }
        }
        runner.tick(dt);
        engine.step(dt * speed);
        simTime += dt;
      }

      let pipeSpanTiles = pipeLen;
      let undergroundPipeCount = 0;
      let minPipeX = Infinity;
      let maxPipeX = -Infinity;
      let minPipeZ = Infinity;
      let maxPipeZ = -Infinity;
      for (const m of engine.machines.values()) {
        if (m.variantItemId === 'pipe' || m.variantItemId === 'pipe_to_ground') {
          if (m.variantItemId === 'pipe_to_ground') undergroundPipeCount++;
          if (m.gx < minPipeX) minPipeX = m.gx;
          if (m.gx > maxPipeX) maxPipeX = m.gx;
          if (m.gz < minPipeZ) minPipeZ = m.gz;
          if (m.gz > maxPipeZ) maxPipeZ = m.gz;
        }
      }
      if (minPipeX <= maxPipeX && minPipeZ <= maxPipeZ) {
        pipeSpanTiles = Math.max(pipeLen, maxPipeX - minPipeX + (maxPipeZ - minPipeZ) + 1);
      }

      assert.ok(
        pipeSpanTiles >= 18,
        `Expected long Water pipeline spanning >= 18 tiles on seed 421337, got pipeSpanTiles=${pipeSpanTiles} (placed=${pipeLen})`
      );
      assert.ok(
        undergroundPipeCount >= 2,
        `Expected straight Water pipeline on seed 421337 to compact into pipe_to_ground pairs, got ${undergroundPipeCount}`
      );
      assert.ok(
        pipeEndSec > pipeStartSec,
        `Water pipeline must finish cleanly at 1x (freeBuild=${freeBuild})`
      );
      const durationSec = pipeEndSec - pipeStartSec;
      const spanTilesPerSec = pipeSpanTiles / durationSec;
      assert.ok(
        spanTilesPerSec >= 8.0,
        `Long straight Water pipeline (${pipeSpanTiles} spanned tiles / ${pipeLen} placed, freeBuild=${freeBuild}) must run out quickly at >= 8 tiles/s at 1x, got ${spanTilesPerSec.toFixed(1)} tiles/s (${durationSec.toFixed(2)}s)`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: pauseByDistance keeps target beacon visible, resumes cleanly, and supports manual override', () => {
  try {
    const engine = createEngineForSeed(421337, 'default');
    const hero = { x: 0, z: 4.35 };
    const runner = new CapytorioCoalPowerTutorialRunner(engine, {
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
      'Coal Power tutorial beacon must remain visible while paused_by_distance'
    );

    runner.resume();
    assert.equal(runner.getStatus(), 'running');

    runner.pauseByDistance();
    runner.pauseByManualInput();
    assert.equal(runner.getStatus(), 'paused_by_input');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Tutorial camera respects manual user zoom override and frames current + recent actions comfortably', () => {
  // 1. Once the user manually zooms out (or in), autopilot MUST NEVER fight or mutate camera zoom!
  const out = { nextZoomDist: 0, walkSpeedMetersPerSec: 0, travelZoomActive: false };
  const userZoomOut = 5.4;
  stepTutorialTravelZoomAndWalkSpeed(userZoomOut, 1.8, 120, false, 0.25, 1.0, true, out, true);
  assert.equal(out.nextZoomDist, userZoomOut, 'userZoomOverride=true must preserve user zoomed-out camera');
  assert.equal(out.travelZoomActive, false);

  const userZoomIn = 0.72;
  stepTutorialTravelZoomAndWalkSpeed(userZoomIn, 2.4, 8, false, 0.25, 1.0, true, out, true);
  assert.equal(out.nextZoomDist, userZoomIn, 'userZoomOverride=true must preserve user zoomed-in camera');

  // 2. When autopilot IS controlling zoom (userZoomOverride=false), comfortable framing stays >= TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST
  const rx = new Float32Array([0, 20, 35]);
  const rz = new Float32Array([0, 12, 24]);
  const rt = new Float32Array([10, 14, 18]);
  let wideFrame = TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST;
  for (let i = 0; i < 30; i++) {
    wideFrame = computeTutorialActionFramingZoomDist(
      wideFrame,
      TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
      10,
      8,
      36,
      26,
      true,
      rx,
      rz,
      rt,
      3,
      20,
      0.1,
      1
    );
  }
  assert.ok(
    wideFrame >= TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST && wideFrame <= 4.2,
    `Expected comfortable automatic zoom-out framing for wide recent actions, got ${wideFrame}`
  );
  const tightFrame = computeTutorialActionFramingZoomDist(
    TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
    TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
    0,
    0,
    2,
    2,
    true,
    rx,
    rz,
    rt,
    0,
    20,
    0.1,
    1
  );
  assert.equal(
    tightFrame,
    TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
    'Even tight single-tile actions stay comfortably framed at >= TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST'
  );
  assert.ok(wideFrame > tightFrame, 'Wider recent action span must zoom out further than tight span');

  // 3. Starter tutorial planner emits real Copy (Ctrl+C) & Paste (Ctrl+V) smelter expansion modules
  try {
    const engine = createEngineForSeed(13371337, 'default');
    const planRes = planStarterFactoryForEngine(engine);
    assert.ok(planRes.ok && planRes.plan, 'Starter plan should generate cleanly');
    const copyPasteActions = planRes.plan.phases
      .flatMap((p) => p.actions)
      .filter((a) => a.kind === 'copy_paste_module');
    assert.ok(
      copyPasteActions.length >= 1,
      'Starter tutorial must emit at least one copy_paste_module step for double-row smelter expansion (4 -> 8 -> 12 -> 16)'
    );
    for (const cp of copyPasteActions) {
      assert.ok(cp.stamps.length >= 1, 'Each copy_paste_module must have at least one paste stamp');
      assert.equal(
        cp.stamps[0].totalBuildingCount,
        8,
        `First paste stamp should scale 4 -> 8, got ${cp.stamps[0].totalBuildingCount}`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: Seed 22 regression escapes ore-ringed donut-hole pocket via alternate Coal mining array orientation', () => {
  try {
    const engine = createEngineForSeed(22, 'default');
    const { runner } = runCoalPowerToCompletion(engine, 14000);
    const snap = runner.getSnapshot();
    assert.equal(
      runner.getStatus(),
      'completed',
      `Seed 22 must complete cleanly via alternate Coal mining array exit (detail=${snap.actionDetail})`
    );
    const cp = snap.coalPower;
    assert.ok(cp && cp.steamTempC >= 165, `Seed 22 must reach >= 165C steam, got ${cp?.steamTempC}`);
    assert.equal(cp?.gridLinked, true, 'Seed 22 Coal Power must link to Main Grid');
    assert.equal(cp?.steamCapacityKw, 3600, 'Seed 22 Coal Power must deliver 3.6 MW');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioCoalPowerTutorialRunner: Pause -> Manual Edit -> Resume detects topologyRevision delta and replans cleanly', () => {
  try {
    const engine = createEngineForSeed(424242, 'default');
    const hero = { x: 0, z: 4.5 };
    const runner = new CapytorioCoalPowerTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
      setSelectedTool() {},
      onMachinePlaced() {},
    });
    runner.start();
    runner.setSpeed(4);

    const startMachines = engine.machines.size;
    for (let i = 0; i < 1200 && engine.machines.size < startMachines + 2; i++) {
      stepAutopilot(engine, runner, hero, 0.05, 1);
    }
    assert.ok(engine.machines.size >= startMachines + 2, 'Must place >= 2 machines before pausing');

    // Pause -> Manual Edit -> Resume must trigger replanning and complete cleanly
    const planBefore = runner.getPlan();
    runner.pause();
    assert.equal(runner.getStatus(), 'paused');
    engine.addPocketItem('wooden_chest', 1);
    let placedEdit = false;
    for (let dx = -16; dx <= 16 && !placedEdit; dx++) {
      for (let dz = -16; dz <= 16 && !placedEdit; dz++) {
        if (Math.abs(dx) < 6 && Math.abs(dz) < 6) continue;
        if (engine.placeMachine('wooden_chest', dx, dz, 0).ok) placedEdit = true;
      }
    }
    assert.equal(placedEdit, true, 'Must place a manual edit while paused');

    runner.resume();
    assert.equal(runner.getStatus(), 'running');
    assert.notEqual(runner.getPlan(), planBefore, 'Resume after manual edit must replan Coal Power');
    assert.equal(
      runner.canUndoStep(),
      false,
      'Replanning Coal Power after manual edit must clear stale pre-replan undo steps'
    );
    assert.ok(
      runner.getSnapshot().actionDetail.includes('replanned'),
      `Expected replan detail, got "${runner.getSnapshot().actionDetail}"`
    );

    for (let i = 0; i < 6000 && runner.getStatus() === 'running'; i++) {
      stepAutopilot(engine, runner, hero, 0.05, 1);
    }
    assert.equal(
      runner.getStatus(),
      'completed',
      `Coal Power must complete cleanly after Pause -> Edit -> Resume replan, got ${runner.getStatus()} (${runner.getSnapshot().actionDetail})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});
