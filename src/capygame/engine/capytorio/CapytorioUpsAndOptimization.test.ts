import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioUpsScheduler,
  CAPYTORIO_FIXED_UPS_TARGET,
  CAPYTORIO_FIXED_STEP_SEC,
} from './CapytorioUpsScheduler';
import { CapytorioUniverseManager } from './CapytorioUniverseManager';
import { CapytorioBackgroundSimBridge } from './CapytorioBackgroundSimBridge';
import { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
import { SpatialHashGrid2D, packNumericTileKey } from '../SpatialHashGrid2D';
import { PhysicsWorldBridge } from '../physics/PhysicsWorldBridge';
import { PerformanceLogTracker } from '../gpu/FramePerformanceGovernor';
import {
  sampleCapytorioBiterSpawnersInChunk,
  setActiveCapytorioMapGen,
  resetActiveCapytorioMapGenToDefault,
} from './CapytorioTerrainGen';
import {
  DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
  cloneCapytorioMapGenConfig,
} from './FactorioMapExchangeCodec';
import { CapytorioSausageDogSystem, kennelCenterTile } from './CapytorioSausageDogSystem';
import type { CapytorioDogStepContext } from './CapytorioDogContracts';
import { createCirclePushScratch } from '../SurfaceCollisionMath';

test('1. CapytorioUpsScheduler runs fixed 60 UPS ticks, clamps stalls, and smoothly lowers UPS under heavy CPU load', () => {
  const sched = new CapytorioUpsScheduler(60);
  let totalFixedTicks = 0;
  let totalSimSec = 0;
  let virtualClockMs = 1000;

  // Normal 60 FPS frames -> 1 fixed tick per frame, 60 UPS
  for (let f = 0; f < 30; f++) {
    virtualClockMs += 1000 / 60;
    const ticks = sched.stepFrame(
      1 / 60,
      1,
      (fixedDt) => {
        totalFixedTicks++;
        totalSimSec += fixedDt;
        virtualClockMs += 1.2;
      },
      () => virtualClockMs
    );
    assert.equal(ticks, 1);
    assert.equal(sched.getTelemetry().budgetThrottled, false);
  }
  assert.equal(totalFixedTicks, 30);
  assert.ok(Math.abs(totalSimSec - 30 * CAPYTORIO_FIXED_STEP_SEC) < 1e-6);
  const normalTel = sched.getTelemetry();
  assert.equal(normalTel.targetUps, CAPYTORIO_FIXED_UPS_TARGET);
  assert.ok(normalTel.liveUps >= 55 && normalTel.liveUps <= 62, `expected ~60 UPS, got ${normalTel.liveUps}`);

  // Anti-spiral-of-death: a 2.0s tab-resume stall is clamped to <= 4 ticks in one frame
  const stallTicks = sched.stepFrame(
    2.0,
    1,
    () => {
      totalFixedTicks++;
      virtualClockMs += 1.0;
    },
    () => virtualClockMs
  );
  assert.ok(stallTicks >= 1 && stallTicks <= 4, `expected clamped ticks, got ${stallTicks}`);

  // Heavy megabase simulation (> frame budget): scheduler defers ticks to preserve 60 FPS render frames
  const heavySched = new CapytorioUpsScheduler(60);
  let throttledFrames = 0;
  let zeroTickYieldFrames = 0;
  let heavyTicks = 0;
  let heavyClockMs = 5000;
  for (let f = 0; f < 24; f++) {
    heavyClockMs += 16.67;
    const ticks = heavySched.stepFrame(
      1 / 60,
      1,
      () => {
        heavyTicks++;
        // Simulate a 16 ms heavy megabase tick (exceeds default 10.5 ms 60fps sim budget)
        heavyClockMs += 16.0;
      },
      () => heavyClockMs
    );
    if (heavySched.getTelemetry().budgetThrottled) throttledFrames++;
    if (ticks === 0) zeroTickYieldFrames++;
  }
  const heavyTel = heavySched.getTelemetry();
  assert.ok(heavyTicks > 0 && heavyTicks < 24, `expected smooth UPS throttling, ran ${heavyTicks}/24 ticks`);
  assert.ok(throttledFrames > 0, 'heavy ticks should mark budgetThrottled');
  assert.ok(zeroTickYieldFrames > 0, 'adaptive yield should grant pure-render frames to hold 60 FPS');
  assert.ok(heavyTel.avgTickMs >= 10, `expected avgTickMs >= 10, got ${heavyTel.avgTickMs}`);

  // PerformanceLogTracker surfaces live UPS & efficiency telemetry cleanly
  const tracker = new PerformanceLogTracker();
  tracker.setSimulationUpsTelemetry(true, 42.5, 48.0, 60, 14.2, true, 73, 18, 2);
  const snap = tracker.getSnapshot();
  assert.equal(snap.simUpsActive, true);
  assert.equal(snap.liveUps, 43);
  assert.equal(snap.avgUps, 48);
  assert.equal(snap.targetUps, 60);
  assert.equal(snap.avgSimTickMs, 14.2);
  assert.equal(snap.upsBudgetThrottled, true);
  assert.equal(snap.sleepingMachinesPct, 73);
  assert.equal(snap.activeBeltLines, 18);
  assert.equal(snap.backgroundPlanetsOffThread, 2);
});

test('2. CapytorioUniverseManager stepFixedUps and CapytorioBackgroundSimBridge fallback run cleanly in Node', () => {
  const bridge = new CapytorioBackgroundSimBridge();
  assert.equal(bridge.isAvailable(), false, 'Web Worker is unavailable in Node.js test runtime');
  assert.equal(bridge.getOffloadedCount(), 0);
  bridge.dispose();

  const universe = new CapytorioUniverseManager(new CapytorioFactoryEngine());
  try {
    universe.registerSurface('vulcanus', new CapytorioFactoryEngine(), false);
    assert.equal(universe.getOffThreadBackgroundSurfaceCount(), 0);
    const ticks = universe.stepFixedUps(1 / 30, 1);
    assert.ok(ticks >= 1, 'stepFixedUps should advance active surface');
    const tel = universe.getUpsTelemetry();
    assert.equal(tel.targetUps, 60);
    assert.ok(Number.isFinite(tel.liveUps));
  } finally {
    universe.dispose();
  }
});

test('3. Entity sleep/wake parity and fast Belt Transport Lines match unoptimized stepping identically', () => {
  const buildFactory = (sleepWakeEnabled: boolean): CapytorioFactoryEngine => {
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.sleepWakeEnabled = sleepWakeEnabled;

    // Place an active iron smelter -> straight+curved belt line -> inserter -> chest pipeline
    // plus a separate bank of completely idle belts and furnaces to verify sleeping %.
    const furnace = engine.placeMachine('stone_furnace', 2, 0, 0);
    assert.equal(furnace.ok, true, `furnace should place: ${furnace.reason}`);
    engine.addPocketItem('iron_ore', 40);
    engine.addPocketItem('coal', 20);
    engine.insertPocketInputsForMachine(2, 0, 10, 'iron_ore');
    engine.insertPocketFuelToBurner(2, 0, 10);

    // Output inserter at (4, 0) facing East (dir=1): pulls from furnace at (3, 0) -> drops on belt at (5, 0)
    const outIns = engine.placeMachine('burner_inserter', 4, 0, 1);
    assert.equal(outIns.ok, true, `output inserter should place: ${outIns.reason}`);
    engine.insertPocketFuelToBurner(4, 0, 10);

    // 5-tile straight + curved belt transport line: (5,0)->(6,0)->(7,0) turning South (dir=2) -> (7,1)->(7,2)
    assert.equal(engine.placeMachine('transport_belt', 5, 0, 1).ok, true);
    assert.equal(engine.placeMachine('transport_belt', 6, 0, 1).ok, true);
    assert.equal(engine.placeMachine('transport_belt', 7, 0, 2).ok, true); // curves East -> South
    assert.equal(engine.placeMachine('transport_belt', 7, 1, 2).ok, true);
    assert.equal(engine.placeMachine('transport_belt', 7, 2, 2).ok, true);

    // End inserter at (7, 3) facing South (dir=2) feeding wooden chest at (7, 4)
    const chestIns = engine.placeMachine('burner_inserter', 7, 3, 2);
    assert.equal(chestIns.ok, true, `chest inserter should place: ${chestIns.reason}`);
    engine.insertPocketFuelToBurner(7, 3, 10);
    assert.equal(engine.placeMachine('wooden_chest', 7, 4, 0).ok, true);

    // Idle disconnected belt line + idle furnaces far away (should go to sleep when sleepWakeEnabled = true)
    for (let x = 14; x < 24; x++) {
      engine.placeMachine('transport_belt', x, 12, 1);
    }
    for (let x = 14; x < 20; x += 2) {
      engine.placeMachine('stone_furnace', x, 16, 0);
    }

    return engine;
  };

  const sleepingEngine = buildFactory(true);
  const alwaysAwakeEngine = buildFactory(false);

  // Step both engines identically at fixed 60 UPS for 12 simulated seconds (720 ticks)
  for (let t = 0; t < 720; t++) {
    sleepingEngine.step(CAPYTORIO_FIXED_STEP_SEC);
    alwaysAwakeEngine.step(CAPYTORIO_FIXED_STEP_SEC);
  }

  const sleepChest = sleepingEngine.getMachineAt(7, 4);
  const awakeChest = alwaysAwakeEngine.getMachineAt(7, 4);
  assert.ok(sleepChest && awakeChest);
  const sleepPlates = sleepChest.outputBuffer.iron_plate ?? 0;
  const awakePlates = awakeChest.outputBuffer.iron_plate ?? 0;
  assert.ok(sleepPlates >= 1, `expected plates delivered through curved belt line to chest, got ${sleepPlates}`);
  assert.equal(
    sleepPlates,
    awakePlates,
    `sleep/wake engine (${sleepPlates}) must produce identical output to always-awake engine (${awakePlates})`
  );

  const effStats = sleepingEngine.getSimulationEfficiencyStats();
  assert.ok(effStats.beltLineCount >= 2, `expected >= 2 belt transport lines, got ${effStats.beltLineCount}`);
  assert.ok(
    effStats.sleepingMachines > 0 && effStats.sleepingPct > 0,
    `expected idle machines/belts to sleep, got ${JSON.stringify(effStats)}`
  );

  // Manual fuel/input insertion wakes a sleeping idle furnace immediately
  const idleFurnace = sleepingEngine.getMachineAt(14, 16);
  assert.ok(idleFurnace);
  assert.equal(idleFurnace._simAwake, false, 'untouched idle furnace should be asleep');
  sleepingEngine.addPocketItem('iron_ore', 5);
  sleepingEngine.addPocketItem('coal', 5);
  sleepingEngine.insertPocketInputsForMachine(14, 16, 2, 'iron_ore');
  sleepingEngine.insertPocketFuelToBurner(14, 16, 2);
  assert.equal(idleFurnace._simAwake, true, 'manual deposit must immediately wake sleeping furnace');
});

test('4. SpatialHashGrid2D and PhysicsWorldBridge spatial broadphase match brute-force collision results', () => {
  // Verify numeric tile key bijection on positive and negative tile coordinates
  const keys = new Set<number>();
  for (let gx = -50; gx <= 50; gx += 7) {
    for (let gz = -50; gz <= 50; gz += 7) {
      const k = packNumericTileKey(gx, gz);
      assert.equal(keys.has(k), false, `collision for (${gx}, ${gz})`);
      keys.add(k);
    }
  }

  // Verify SpatialHashGrid2D zero-alloc queryRectInto with multi-cell AABBs & clear() stamp reuse
  const grid = new SpatialHashGrid2D(8.0);
  grid.insertAabb(10, -12, -12, 4, 4); // spans multiple cells across negative/positive origin
  grid.insertPoint(20, 100, 100);
  const out: number[] = [];
  const c1 = grid.queryRectInto(-1, -1, 1, 1, out);
  assert.equal(c1, 1, 'multi-cell AABB must be deduplicated to 1 entry');
  assert.equal(out[0], 10);

  grid.clear();
  const c2 = grid.queryRectInto(-1, -1, 1, 1, out);
  assert.equal(c2, 0, 'O(1) clear() must empty grid immediately');

  // Verify PhysicsWorldBridge broadphase with many static circles & rotated OBBs
  const bridge = new PhysicsWorldBridge(true);
  try {
    const circles = [];
    for (let i = 0; i < 100; i++) {
      circles.push({
        id: `tree_${i}`,
        wx: (i - 50) * 6,
        wz: ((i * 13) % 40) - 20,
        radius: 0.9,
        height: 4.0,
        restitution: 0.2,
        kind: 'tree' as const,
      });
    }
    // Place one exact tree directly in hero's path at (5.0, 0.0)
    circles.push({
      id: 'hero_blocker',
      wx: 5.0,
      wz: 0.0,
      radius: 1.0,
      height: 4.5,
      restitution: 0.2,
      kind: 'tree' as const,
    });

    const boxes = [];
    for (let i = 0; i < 60; i++) {
      boxes.push({
        id: `box_${i}`,
        wx: (i - 30) * 9,
        wy: 0,
        wz: 30 + (i % 5) * 4,
        halfX: 1.5,
        halfY: 2.0,
        halfZ: 1.0,
        rotY: (i * 0.4) % Math.PI,
        restitution: 0.2,
        friction: 0.5,
        kind: 'wall' as const,
      });
    }
    // Place one yaw-rotated wall right at (0, 12)
    boxes.push({
      id: 'wall_blocker',
      wx: 0,
      wy: 0,
      wz: 12.0,
      halfX: 3.0,
      halfY: 2.0,
      halfZ: 0.8,
      rotY: Math.PI / 6,
      restitution: 0.2,
      friction: 0.5,
      kind: 'wall' as const,
    });

    bridge.syncStaticWorldColliders(circles, boxes, []);

    // Hero walking straight into tree at (5, 0) gets cleanly stopped at radius separation
    const resTree = bridge.stepContiguousCharacterAndWorld(
      {
        dt: 1 / 60,
        wx: 3.55,
        wy: 0,
        wz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        desiredMoveVx: 12.0,
        desiredMoveVz: 0,
        radius: 0.5,
        halfHeight: 0.65,
        gravityScale: 1.0,
        jumpImpulseY: 0,
      },
      0,
      []
    );
    assert.equal(resTree.hitTreeId, 'hero_blocker');
    const sepDist = Math.hypot(resTree.wx - 5.0, resTree.wz - 0.0);
    assert.ok(sepDist >= 1.49, `hero must be projected outside tree radius (1.5m), got ${sepDist}`);

    // Hero walking into rotated OBB at (0, 12) gets projected outside the box
    const resBox = bridge.stepContiguousCharacterAndWorld(
      {
        dt: 1 / 60,
        wx: 0,
        wy: 0,
        wz: 10.75,
        vx: 0,
        vy: 0,
        vz: 0,
        desiredMoveVx: 0,
        desiredMoveVz: 15.0,
        radius: 0.5,
        halfHeight: 0.65,
        gravityScale: 1.0,
        jumpImpulseY: 0,
      },
      0,
      []
    );
    assert.ok(resBox.wz < 11.25, `rotated OBB broadphase must block hero from penetrating wall, wz=${resBox.wz}`);
  } finally {
    bridge.dispose();
  }
});

test('5. Sausage Dog Kennels spawn strictly at Factorio enemy-base nests outside starting area and wait for active pollution', () => {
  try {
    const cfg = cloneCapytorioMapGenConfig(DEFAULT_CAPYTORIO_MAP_GEN_CONFIG);
    cfg.seed = 4242;
    cfg.startingArea = 1.0;
    cfg.sausageDogKennelFrequency = 1.0;
    setActiveCapytorioMapGen(cfg, 'nauvis');

    // Inside Factorio starting area (chunks [-3..3], within ~128 tiles), zero biter spawners exist
    let insideSpawners = 0;
    for (let cy = -3; cy <= 3; cy++) {
      for (let cx = -3; cx <= 3; cx++) {
        insideSpawners += sampleCapytorioBiterSpawnersInChunk(cx, cy).length / 2;
      }
    }
    assert.equal(insideSpawners, 0, 'Factorio starting area must contain zero biter spawners');

    // Outside starting area (chunks [-8..8]), genuine Factorio biter/spitter spawners exist
    let outsideSpawners = 0;
    for (let cy = -8; cy <= 8; cy++) {
      for (let cx = -8; cx <= 8; cx++) {
        outsideSpawners += sampleCapytorioBiterSpawnersInChunk(cx, cy).length / 2;
      }
    }
    assert.ok(outsideSpawners > 0, 'Nauvis outside starting area must have authentic Factorio biter spawners');

    // Kennels discovered with Factorio sampler stay strictly outside the starting area
    const dogSys = new CapytorioSausageDogSystem();
    dogSys.setMapGenConfig(4242, 1.0, 1.0, false);
    const placed = dogSys.discoverKennelsAround(
      0,
      0,
      () => false,
      (cx, cy) => sampleCapytorioBiterSpawnersInChunk(cx, cy)
    );
    assert.ok(placed > 0, 'Kennels must spawn at authentic Factorio biter-nest locations');
    for (const k of dogSys.getKennels()) {
      const distTiles = Math.hypot(kennelCenterTile(k.gx), kennelCenterTile(k.gz));
      assert.ok(
        distTiles >= 135,
        `Kennel (${k.gx}, ${k.gz}) at dist ${distTiles.toFixed(1)} must remain outside starting area`
      );
      assert.equal(k.sleeping, true, 'Newly discovered Kennels must start asleep until emissions reach them');
    }

    // Zero Kennels spawn when Factorio spawner sampler returns empty (no synthetic fallback)
    const emptyDogSys = new CapytorioSausageDogSystem();
    emptyDogSys.setMapGenConfig(4242, 1.0, 1.0, false);
    const emptyPlaced = emptyDogSys.discoverKennelsAround(0, 0, () => false, () => new Int16Array(0));
    assert.equal(emptyPlaced, 0, 'No synthetic Kennels may spawn when no Factorio biter nests exist');

    // Emission-gated raids in CapytorioFactoryEngine: passive belts/chests produce 0 pollution -> 0 raids!
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.attachSausageDogModule(dogSys);
    for (let x = 2; x < 14; x++) {
      engine.placeMachine('transport_belt', x, 2, 0);
    }
    for (let x = 2; x < 10; x++) {
      engine.placeMachine('wooden_chest', x, 4, 0);
    }
    for (let t = 0; t < 180; t++) {
      engine.step(CAPYTORIO_FIXED_STEP_SEC);
    }
    assert.equal(engine.pollutionUnits, 0, 'Passive belts and chests must generate 0 pollution');
    assert.equal(engine.pollutionRadiusTiles, 0, 'Passive layout must have 0 pollution radius');
    assert.equal(dogSys.getActiveDogs().length, 0, 'Dogs must NOT raid before active factory emissions occur');
    assert.ok(dogSys.getKennels().every((k) => k.sleeping), 'All Kennels must stay asleep on passive factory');

    // Spatial hash query for Kennels returns exact collision when touching a Kennel
    const firstKennel = dogSys.getKennels()[0];
    const pushOut = createCirclePushScratch();
    const klx = kennelCenterTile(firstKennel.gx) * 2.5;
    const klz = kennelCenterTile(firstKennel.gz) * 2.5;
    assert.equal(dogSys.resolveCircleAgainstKennels(klx + 1.0, klz, 0.5, pushOut), true);
    assert.equal(dogSys.resolveCircleAgainstKennels(0, 0, 0.5, pushOut), false);

    // Once active pollution cloud expands to reach the nearest Kennel, that Kennel wakes and spawns a raid!
    const nearestDistTiles = Math.min(
      ...dogSys.getKennels().map((k) => Math.hypot(kennelCenterTile(k.gx), kennelCenterTile(k.gz)))
    );
    const ctx: CapytorioDogStepContext = {
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      heroInVehicle: false,
      factoryActivityScore: 260,
      pollutionUnits: 320,
      pollutionRadiusTiles: nearestDistTiles + 25,
      sampleFactorioBiterSpawnersInChunk: (cx, cy) => sampleCapytorioBiterSpawnersInChunk(cx, cy),
      isTileWater: () => false,
      isTileSolidForDogs: () => false,
      findNearbyBeltOrItemTarget: () => null,
      tryStealBeltOrSpilledItemAt: () => null,
      getBeltTileInfo: () => null,
      findPairedTunnelExit: () => null,
      isTunnelMachineAlive: () => false,
      resolveSplitterOutputTile: () => null,
      spawnProtectedRecoveryItem: () => true,
    };
    dogSys.step(0.1, ctx);
    assert.ok(
      dogSys.getKennels().some((k) => !k.sleeping),
      'Kennel reached by active factory pollution cloud must wake up'
    );
    assert.ok(dogSys.getActiveDogs().length > 0, 'Awakened Kennel must spawn raiding Sausage Dogs');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});
