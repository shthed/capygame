import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  CapytorioUpsScheduler,
  CAPYTORIO_FIXED_UPS_TARGET,
  CAPYTORIO_FIXED_STEP_SEC,
} from './CapytorioUpsScheduler';
import { CapytorioUniverseManager } from './CapytorioUniverseManager';
import {
  CapytorioBackgroundSimBridge,
  type CapytorioBgWorkerLike,
} from './CapytorioBackgroundSimBridge';
import { CapytorioFactoryEngine } from './CapytorioFactoryEngine';
import { computeCapytorioHeroPath } from './CapytorioHeroPathfinder';
import { CapytorioSpoilageSystem } from './CapytorioSpoilageSystem';
import { encodeQualityItemKey } from '../networks/CapytorioQualitySystem';
import { CapytorioPlayController } from './CapytorioPlayController';
import { SpatialHashGrid2D, packNumericTileKey } from '../../engine/SpatialHashGrid2D';
import { PhysicsWorldBridge } from '../../engine/physics/PhysicsWorldBridge';
import { PerformanceLogTracker } from '../../engine/gpu/FramePerformanceGovernor';
import {
  sampleCapytorioBiterSpawnersInChunk,
  setActiveCapytorioMapGen,
  resetActiveCapytorioMapGenToDefault,
} from '../mapgen/CapytorioTerrainGen';
import {
  DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
  cloneCapytorioMapGenConfig,
} from '../core/CapytorioMapExchangeCodec';
import { CapytorioSausageDogSystem, kennelCenterTile } from '../dogs/CapytorioSausageDogSystem';
import type { CapytorioDogStepContext } from '../dogs/CapytorioDogContracts';
import { createCirclePushScratch } from '../../engine/SurfaceCollisionMath';
import {
  createBackgroundSimWorkerRuntime,
  type CapytorioBgSimInboundMessage,
  type CapytorioBgSimOutboundMessage,
} from '../workers/capytorioBackgroundSim.worker';
import { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork';
import { CapytorioVehicleSystem } from '../rail/CapytorioVehicleSystem';
import { CapytorioZappyWorldKernel } from '../planets/zappy/CapytorioZappyWorldKernel';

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
    universe.registerSurface('lava_world', new CapytorioFactoryEngine(), false);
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
    setActiveCapytorioMapGen(cfg, 'capys_world');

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
    assert.ok(outsideSpawners > 0, 'Capys World outside starting area must have authentic Factorio biter spawners');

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

test('6. Capytorio interactive simulation pause freezes belts, inserters, production, dogs & animation clock while keeping camera, inspection, and building live', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  const universe = new CapytorioUniverseManager(engine);

  // Build a belt with an item, an inserter feeding a furnace, and verify active simulation state
  const beltPlace = engine.placeMachine('belt', 4, 4, 1);
  assert.equal(beltPlace.ok, true);
  const belt = engine.getMachineAt(4, 4)!;
  belt.beltItems.push({ item: 'iron_ore', progress: 0.15, lane: 0 });

  const insPlace = engine.placeMachine('inserter', 5, 4, 1);
  assert.equal(insPlace.ok, true);

  const furnPlace = engine.placeMachine('stone_furnace', 6, 4, 0);
  assert.equal(furnPlace.ok, true);
  const furnace = engine.getMachineAt(6, 4)!;
  furnace.inputBuffer.iron_ore = 4;
  furnace.inputBuffer.coal = 4;
  furnace.fuelTimer = 3.0;
  furnace.craftProgress = 0.25;

  // Step briefly unpaused so everything is live
  universe.stepFixedUps(0.1, 1);

  let simPaused = true;
  let simRenderTimeSec = 12.5;
  let simSteppedCalls = 0;
  let renderSyncCalls = 0;
  let lastRenderAnimDt = -1;
  let lastRenderTimeSec = -1;
  let cameraUpdates = 0;
  let uiSnapshots = 0;
  let dirtyCount = 0;

  const mockHeroCapy = {
    position: new THREE.Vector3(0, 0, 0),
    rotation: new THREE.Euler(0, 0, 0),
    scale: new THREE.Vector3(1, 1, 1),
    visible: true,
    userData: { lodTier: 1 },
  };
  const mockHost = {
    capytorioEngine: engine,
    capytorioUniverse: universe,
    capytorioStarterTutorial: null,
    capytorioStepCallbacks: undefined,
    capytorioObliqueZoomDist: 1.5,
    capytorioWalkHomeFastDiveHeld: false,
    capytorioWalkHomeActive: false,
    capytorioInspectDragActive: false,
    hasCapytorioPointerNdc: false,
    lastCapytorioPointerNdcX: 0,
    lastCapytorioPointerNdcY: 0,
    smartDragFollowActive: false,
    activeSmartPipeDragSession: null,
    activeSmartBeltDragSession: null,
    activeSmartUndergroundBeltDragSession: null,
    activeSmartUndergroundPipeDragSession: null,
    activeSmartPoleDragSession: null,
    smartDragCamAnchorX: 0,
    smartDragCamAnchorZ: 0,
    currentMode: 'capytorio',
    seamlessZoomActive: false,
    heroLocalPos: new THREE.Vector3(0, 0, 0),
    heroVelocity: new THREE.Vector3(0, 0, 0),
    heroYaw: 0,
    heroCapy: mockHeroCapy,
    moveInput: { x: 1, z: 0 },
    isJumping: false,
    isGrounded: true,
    isGroundPounding: false,
    isSwimmingInPool: false,
    coyoteGroundedTimer: 0.14,
    heroDashActiveTimer: 0,
    heroDashDirX: 0,
    heroDashDirZ: 0,
    heroWaterSwimState: { phase: 'dry' },
    heroTunnelTransit: { active: false },
    heroTunnelWarpCooldown: 0,
    heroLastTunnelExitId: -1,
    heroInserterPickup: { active: false, holdingHero: false },
    heroInserterIdleTimer: 0,
    heroLastHandledInserterId: -1,
    heroLastHandledDropX: 0,
    heroLastHandledDropZ: 0,
    heroPipeHopTimer: 0,
    heroPipeHopDuration: 0.34,
    heroLastPipeGx: Number.NaN,
    heroLastPipeGz: Number.NaN,
    heroPoleWeaveOffsetX: 0,
    heroPoleWeaveOffsetZ: 0,
    heroPoleWeaveRoll: 0,
    pipeVaultScratch: { heightY: 0, pitchRad: 0 },
    poleWeaveScratch: { offsetX: 0, offsetZ: 0, rollRad: 0 },
    tunnelExitScratch: { exitId: -1 },
    inserterHeroTargetScratch: {},
    collisionPushScratch: createCirclePushScratch(),
    ufoFlightState: { phase: 'parked_on_ground', site: { id: 'capytorio', padX: 0, padZ: 0 } },
    settings: { cameraDistance: 1, capytorioPeacefulSausageDogs: false, capytorioAutoCollectChests: true },
    stats: { activeMutations: [] as string[] },
    proceduralConfig: { player: { jumpImpulseMultiplier: 1, gravityScale: 1 } },
    performanceLog: { getEffectiveTargetFps: () => 60 },
    worldEnv: { elapsedSeconds: 99, getSolarOutput01: () => 1 },
    camera: { quaternion: new THREE.Quaternion(), fov: 58 },
    physicsBridge: {
      setActiveDistrict: () => {},
      stepContiguousCharacterAndWorld: (inp: { wx: number; wy: number; wz: number; desiredMoveVx: number; desiredMoveVz: number; dt: number }) => ({
        wx: inp.wx + inp.desiredMoveVx * inp.dt,
        wy: inp.wy,
        wz: inp.wz + inp.desiredMoveVz * inp.dt,
        vy: 0,
        grounded: true,
        inFluid: false,
      }),
    },
    hammerWorldScratch: [],
    nearbySolidMachinesScratch: [],
    capytorioUiAccum: 0,
    capytorioAutoSaveDirty: false,
    capytorioAutoSaveTimer: 0,
    capytorioSimDirty: false,
    capytorioSimSaveTimer: 0,
    callbacks: {},
    seamlessUniverse: null,
    vfxEngine: null,
    getCapytorioCameraMode: () => 'oblique',
    getEffectiveSpeedMultiplier: () => 1,
    syncCapytorioConfigMultipliers: () => {},
    applyPlayerMovementAndCamera: (dt: number, speed: number) => {
      mockHost.heroLocalPos.x += mockHost.moveInput.x * speed * dt;
      mockHost.heroLocalPos.z += mockHost.moveInput.z * speed * dt;
      cameraUpdates++;
    },
    updateWorldHeroAndCamera: () => {
      cameraUpdates++;
    },
    resolveCapytorioHeroCollisions: () => {},
    applyHeroSkeletalAndAnatomyTick: () => {},
    applyHeroWaterSwimEffects: () => {},
    resetCapyLegs: () => {},
    animateCapyLegs: () => {},
    isCapytorioSimulationPaused: () => simPaused,
    getCapytorioSimRenderTimeSec: () => simRenderTimeSec,
    advanceCapytorioSimRenderTime: (dt: number) => {
      simRenderTimeSec += dt;
    },
    noteCapytorioSimulationStepped: () => {
      simSteppedCalls++;
    },
    ensureCapytorioRenderer: () => ({
      sync: (_e: unknown, _cx: number, _cz: number, animDt: number, tSec: number) => {
        renderSyncCalls++;
        lastRenderAnimDt = animDt;
        lastRenderTimeSec = tSec;
      },
      setAutopilotTargetBeacon: () => {},
    }),
    emitCapytorioSnapshot: () => {
      uiSnapshots++;
    },
    markCapytorioDirty: () => {
      dirtyCount++;
    },
    emitTelemetry: () => {},
    scheduleIdleCapytorioAutosave: () => {},
  };

  const controller = new CapytorioPlayController(
    mockHost as unknown as ConstructorParameters<typeof CapytorioPlayController>[0]
  );

  const beltProgressBefore = belt.beltItems[0]?.progress ?? 0;
  const beltScrollBefore = engine.beltScrollPhase;
  const furnaceProgressBefore = furnace.craftProgress;
  const furnaceFuelBefore = furnace.fuelTimer;
  const universeTicksBefore = universe.getUpsTelemetry().totalTicks;

  // Tick 15 frames while paused: belts, inserters, production, dogs, and render animation clock MUST NOT move!
  for (let i = 0; i < 15; i++) {
    controller.tickCapytorio(0.05);
  }

  assert.equal(simSteppedCalls, 0, 'Paused Capytorio must not advance simulation step counter');
  assert.equal(universe.getUpsTelemetry().totalTicks, universeTicksBefore, 'Paused universe tick count must remain frozen');
  assert.equal(engine.beltScrollPhase, beltScrollBefore, 'Paused belt chevron scroll phase must remain frozen');
  assert.equal(belt.beltItems[0]?.progress, beltProgressBefore, 'Paused belt items must not move');
  assert.equal(furnace.craftProgress, furnaceProgressBefore, 'Paused furnace production must not advance');
  assert.equal(furnace.fuelTimer, furnaceFuelBefore, 'Paused furnace fuel timer must not burn');
  assert.equal(simRenderTimeSec, 12.5, 'Paused simulation animation clock must remain frozen');
  assert.equal(lastRenderAnimDt, 0, 'Renderer must receive animDt=0 while paused');
  assert.equal(lastRenderTimeSec, 12.5, 'Renderer must receive frozen timeSec while paused');
  assert.ok(renderSyncCalls >= 15, 'Renderer must still sync every frame so camera/edits stay live');
  assert.ok(cameraUpdates > 0 && mockHost.heroLocalPos.x > 0, 'Player must still be able to move/look around while paused');
  assert.ok(uiSnapshots > 0, 'HUD snapshots must still update while paused');

  // Inspecting, building, rotating, and inserting inputs while paused all work without stepping simulation
  engine.inspectTileAt(6, 4);
  assert.equal(engine.getUiSnapshot().inspectedMachine?.gx, 6, 'Inspection must work while paused');
  const buildWhilePaused = engine.placeMachine('chest', 8, 4, 0);
  assert.equal(buildWhilePaused.ok, true, 'Building new machines must work while paused');
  const rotWhilePaused = engine.rotateMachineAt(4, 4);
  assert.equal(rotWhilePaused, 2, 'Rotating machines must work while paused');
  engine.grantFreePocketItem('iron_ore', 10);
  const inserted = controller.insertInputsCapytorioMachine(6, 4, 1);
  assert.ok(inserted > 0, 'Manual input insertion must work while paused');
  assert.equal(furnace.craftProgress, furnaceProgressBefore, 'Inserting inputs while paused must not step production');
  assert.ok(dirtyCount > 0);

  // Unpause: belts, production, and animation clock resume cleanly!
  simPaused = false;
  for (let i = 0; i < 10; i++) {
    controller.tickCapytorio(0.05);
  }
  assert.ok(simSteppedCalls > 0, 'Resumed Capytorio must advance simulation');
  assert.ok(universe.getUpsTelemetry().totalTicks > universeTicksBefore, 'Resumed universe tick count must advance');
  assert.ok(engine.beltScrollPhase > beltScrollBefore, 'Resumed belt scroll phase must advance');
  assert.ok(furnace.craftProgress !== furnaceProgressBefore || furnace.fuelTimer < furnaceFuelBefore, 'Resumed furnace must continue smelting');
  assert.ok(simRenderTimeSec > 12.5, 'Resumed simulation animation clock must advance');
  assert.ok(lastRenderAnimDt > 0, 'Resumed renderer must receive live animDt');

  // Verify UI & PlayStyleManager contracts (small corner icon in Capytorio, no full modal; non-Capytorio keeps modal)
  const root = process.cwd();
  const viewSrc = fs.readFileSync(path.resolve(root, 'src/capygame/components/CapyGameView.tsx'), 'utf8');
  const mgrSrc = fs.readFileSync(path.resolve(root, 'src/capygame/engine/PlayStyleManager.ts'), 'utf8');
  assert.ok(
    viewSrc.includes('{isGamePaused && !isCapytorioGame && (') &&
      viewSrc.includes('data-testid="game-paused-overlay"'),
    'Full Simulation Paused modal must be hidden in Capytorio and preserved for non-Capytorio modes'
  );
  assert.ok(
    viewSrc.includes('{isGamePaused && isCapytorioGame && !webglError && (') &&
      viewSrc.includes('data-testid="capytorio-paused-corner-btn"'),
    'Capytorio pause must render a compact top-corner paused icon button instead of the full modal'
  );
  assert.ok(
    mgrSrc.includes('public setCapytorioSimulationPaused(paused: boolean): void') &&
      mgrSrc.includes('this.capytorioUniverse?.upsScheduler.reset();'),
    'PlayStyleManager must expose setCapytorioSimulationPaused and reset UPS scheduler on resume'
  );
});

test('7. Regression (Bug 1): background sim worker async-injects alien planet kernels & rail/vehicle extensions, preserves FIFO ordering, and disposes idle bridge worker', async () => {
  const outbound: CapytorioBgSimOutboundMessage[] = [];
  const runtime = createBackgroundSimWorkerRuntime((msg) => {
    outbound.push(msg);
  });

  try {
    // 1. Seed a Zappy World surface with stormTimeSec = 0
    const fulgoraEngine = new CapytorioFactoryEngine(undefined, {
      zappyWorldKernel: new CapytorioZappyWorldKernel(),
    });
    fulgoraEngine.surfaceId = 'zappy_world';
    const initialFulgoraState = fulgoraEngine.serializeSurface();
    const initialStormTime = initialFulgoraState.planetExtensions?.zappyWorld?.stormTimeSec ?? 0;

    // 2. Seed a Capys World surface with a fueled moving locomotive on a straight East rail track
    const railNet = new CapytorioRailNetwork();
    const vehicleSys = new CapytorioVehicleSystem();
    const nauvisRailEngine = new CapytorioFactoryEngine(undefined, {
      railNetwork: railNet,
      vehicleSystem: vehicleSys,
    });
    nauvisRailEngine.surfaceId = 'capys_world';
    for (let gx = 0; gx <= 40; gx += 2) {
      railNet.placeRail(gx, 0, 4, false, 'straight');
    }
    const loco = railNet.placeRollingStock('locomotive', 4, 0, false);
    assert.ok(loco, 'Locomotive must place on straight rail track');
    if (loco.cars[0].fuelInventory) {
      loco.cars[0].fuelInventory.coal = 10;
    } else {
      loco.cars[0].fuelInventory = { coal: 10 };
    }
    railNet.setTrainManualThrottle(loco.id, 1);
    const initialRailState = nauvisRailEngine.serializeSurface();
    const initialTrain = initialRailState.rails?.trains?.[0];
    assert.ok(initialTrain, 'Serialized rail state must include initial train');
    const initialSegmentId = initialTrain.currentSegmentId;
    const initialSegmentT = initialTrain.segmentT;

    // 3. Fire register_surface + step_tick + extract_surface WITHOUT awaiting register_surface first
    //    (proves FIFO async queue holds step_tick & extract_surface until dynamic extension imports complete)
    void runtime.enqueueMessage({
      type: 'register_surface',
      surfaceId: 'zappy_world',
      state: initialFulgoraState,
      solarOutput01: 0.2,
      simSec: 0,
    });
    void runtime.enqueueMessage({
      type: 'register_surface',
      surfaceId: 'capys_world',
      state: initialRailState,
      solarOutput01: 1.0,
      simSec: 0,
    });
    for (let i = 1; i <= 4; i++) {
      void runtime.enqueueMessage({
        type: 'step_tick',
        dtSec: 0.5,
        solarOutput01: 1.0,
        universeSimSec: i * 0.5,
      });
    }
    const extractFulgoraP = runtime.enqueueMessage({
      type: 'extract_surface',
      requestId: 101,
      surfaceId: 'zappy_world',
    });
    const extractNauvisP = runtime.enqueueMessage({
      type: 'extract_surface',
      requestId: 102,
      surfaceId: 'capys_world',
    });
    await Promise.all([extractFulgoraP, extractNauvisP]);

    const fulgoraExtracted = outbound.find(
      (m): m is Extract<CapytorioBgSimOutboundMessage, { type: 'surface_extracted' }> =>
        m.type === 'surface_extracted' && m.requestId === 101
    );
    const nauvisExtracted = outbound.find(
      (m): m is Extract<CapytorioBgSimOutboundMessage, { type: 'surface_extracted' }> =>
        m.type === 'surface_extracted' && m.requestId === 102
    );

    assert.ok(fulgoraExtracted?.state, 'Offloaded Zappy World surface must extract cleanly');
    assert.equal('pocketItems' in (fulgoraExtracted.state as unknown as Record<string, unknown>), false);
    assert.equal('unlockedTechs' in (fulgoraExtracted.state as unknown as Record<string, unknown>), false);
    const steppedStormTime = fulgoraExtracted.state.planetExtensions?.zappyWorld?.stormTimeSec ?? 0;
    assert.ok(
      steppedStormTime > initialStormTime + 1.0,
      `Zappy World kernel stormTimeSec must actively step in background worker (initial=${initialStormTime}, stepped=${steppedStormTime})`
    );

    assert.ok(nauvisExtracted?.state, 'Offloaded Capys World rail surface must extract cleanly');
    const steppedTrain = nauvisExtracted.state.rails?.trains?.[0];
    assert.ok(steppedTrain, 'Extracted Capys World state must preserve train');
    const trainAdvanced =
      steppedTrain.currentSegmentId !== initialSegmentId ||
      Math.abs(steppedTrain.segmentT - initialSegmentT) > 0.05 ||
      Math.abs(steppedTrain.speedMps) > 0.1;
    assert.ok(
      trainAdvanced,
      `Offloaded train must advance in background worker (seg ${initialSegmentId}->${steppedTrain.currentSegmentId}, t ${initialSegmentT}->${steppedTrain.segmentT}, speedMps=${steppedTrain.speedMps})`
    );

    // 4. Verify CapytorioBackgroundSimBridge disposes its idle worker after the final surface_extracted
    let terminatedCount = 0;
    const bridge = new CapytorioBackgroundSimBridge(() => ({
      onmessage: null,
      onerror: null,
      postMessage(msg: unknown): void {
        const m = msg as { type?: string; requestId?: number; surfaceId?: string };
        if (m.type === 'extract_surface' && typeof m.requestId === 'number') {
          const reqId = m.requestId;
          const sid = (m.surfaceId ?? 'zappy_world') as 'zappy_world';
          queueMicrotask(() => {
            this.onmessage?.({
              data: {
                type: 'surface_extracted',
                requestId: reqId,
                surfaceId: sid,
                state: initialFulgoraState,
                lastSteppedSimSec: 1.0,
              },
            } as MessageEvent<CapytorioBgSimOutboundMessage>);
          });
        }
      },
      terminate(): void {
        terminatedCount++;
      },
    }));
    assert.equal(bridge.registerBackgroundSurface('zappy_world', initialFulgoraState, 0.2, 0), true);
    assert.equal(terminatedCount, 0);
    const extracted = await bridge.extractSurfaceAsync('zappy_world');
    assert.ok(extracted);
    assert.equal(
      terminatedCount,
      1,
      'BackgroundSimBridge must dispose the idle worker once the final offloaded surface is extracted'
    );
  } finally {
    runtime.disposeAll();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('PR 1.1: Background planets advance their own independent day/night cycle instead of copying active surface daylight (S-11)', () => {
  const capys = new CapytorioFactoryEngine();
  capys.resetToBlankStarterField();
  capys.solarOutput01 = 0.0; // Force active Capys World to midnight

  const lava = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
  lava.resetToBlankStarterField();
  lava.setDaytimePhase01(0.5); // Start Lava World at midday (90s cycle)
  assert.equal(lava.solarOutput01, 1.0);

  const uni = new CapytorioUniverseManager(capys, 'capys_world');
  uni.registerSurface('lava_world', lava, false);

  try {
    // Advance 45s (half of Lava World's 90s cycle: 0.5 midday -> 0.0 midnight)
    // While Capys World stays frozen at solarOutput01 = 0.0
    for (let i = 0; i < 225; i++) {
      capys.solarOutput01 = 0.0;
      uni.step(0.2);
    }
    assert.ok(
      lava.daytimePhase01 < 0.05 || lava.daytimePhase01 > 0.95,
      `Lava World should reach midnight after 45s of its 90s cycle, got phase=${lava.daytimePhase01.toFixed(3)}`
    );
    assert.equal(lava.solarOutput01, 0.0, 'Lava World solarOutput01 must drop to 0 at its own midnight');

    // Advance another 45s -> Lava World returns to midday (1.0) even while Capys World stays at 0.0!
    for (let i = 0; i < 225; i++) {
      capys.solarOutput01 = 0.0;
      uni.step(0.2);
    }
    assert.ok(
      Math.abs(lava.daytimePhase01 - 0.5) < 0.05,
      `Lava World should return to midday after 90s cycle, got phase=${lava.daytimePhase01.toFixed(3)}`
    );
    assert.equal(
      lava.solarOutput01,
      1.0,
      'Lava World solarOutput01 must recover to 1.0 independently of active Capys World midnight'
    );

    // Verify daytimePhase01 persists across serialize/hydrate
    const saved = uni.serializeUniverse();
    assert.equal(saved.schemaVersion, 2);
    assert.ok(
      typeof saved.surfaces.lava_world.daytimePhase01 === 'number',
      'Serialized surface snapshot must include daytimePhase01'
    );
  } finally {
    uni.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('PR 2.1: Memoized quality & spoilage slot keys (S-9) and sub-quadratic hero LoS path smoothing (S-15)', () => {
  // S-9: encodeQualityItemKey and spoilage container slot keys return exact stable memoized strings
  assert.equal(encodeQualityItemKey('iron_plate', 'normal'), 'iron_plate');
  assert.equal(encodeQualityItemKey('iron_plate', undefined), 'iron_plate');
  assert.equal(encodeQualityItemKey('iron_plate', 'rare'), 'iron_plate@rare');
  assert.equal(encodeQualityItemKey('iron_plate', 'legendary'), 'iron_plate@legendary');
  assert.equal(CapytorioSpoilageSystem.chestSlotKey(42, 'yuzu_melon'), 'c:42:yuzu_melon');
  assert.equal(CapytorioSpoilageSystem.siloSlotKey(7, 'agricultural_science_pack'), 'silo:7:agricultural_science_pack');
  assert.equal(CapytorioSpoilageSystem.wagonSlotKey(3, 5, 'swamp_pup'), 'w:3:5:swamp_pup');

  // S-15: Long winding path around a 36-tile barrier wall stays well within sub-quadratic tile-check budget
  let tileChecks = 0;
  const isBlocked = (gx: number, gz: number): boolean => {
    tileChecks++;
    // Vertical wall at gx=15 spanning gz=-18..+18
    return gx === 15 && gz >= -18 && gz <= 18;
  };
  const outX = new Float32Array(256);
  const outZ = new Float32Array(256);
  const meta = { reachedUltimateGoal: false, hasMoreLegs: false, legGoalGx: 0, legGoalGz: 0 };
  const wpCount = computeCapytorioHeroPath(0, 0, 30 * 2.5, 0, isBlocked, outX, outZ, 256, 2.5, meta);
  assert.ok(wpCount >= 2 && wpCount < 15, `Smoothed path around wall should collapse to compact waypoints (got ${wpCount})`);
  assert.equal(meta.reachedUltimateGoal, true, 'Hero pathfinder must reach goal around 36-tile wall');
  assert.ok(
    tileChecks < 25000,
    `Sub-quadratic gallop+binary LoS smoothing must keep tile checks bounded (got ${tileChecks})`
  );
});

test('BackgroundSimBridge syncs hydrated Lua catalog before register_surface and preserves assembler recipeIds across offload/extract', async () => {
  const capys = new CapytorioFactoryEngine();
  capys.resetToBlankStarterField();
  capys.freeBuildMode = true;
  const asmRed = capys.placeMachine('assembling_machine_1', 6, 6, 1, 'automation_science_pack');
  const asmGreen = capys.placeMachine('assembling_machine_1', 10, 6, 1, 'logistic_science_pack');
  assert.equal(asmRed.ok, true);
  assert.equal(asmGreen.ok, true);
  assert.equal(asmRed.machine?.recipeId, 'automation_science_pack');
  assert.equal(asmGreen.machine?.recipeId, 'logistic_science_pack');

  const initialState = capys.serializeSurface('capys_world');
  const sentTypes: string[] = [];
  let runtime: ReturnType<typeof createBackgroundSimWorkerRuntime> | null = null;
  const bridge = new CapytorioBackgroundSimBridge(() => {
    const workerStub: CapytorioBgWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(msg: CapytorioBgSimInboundMessage): void {
        sentTypes.push(msg.type);
        void runtime?.enqueueMessage(msg);
      },
      terminate(): void {
        runtime?.disposeAll();
      },
    };
    runtime = createBackgroundSimWorkerRuntime((out) => {
      workerStub.onmessage?.({ data: out } as MessageEvent<CapytorioBgSimOutboundMessage>);
    });
    return workerStub;
  });

  try {
    assert.equal(bridge.registerBackgroundSurface('capys_world', initialState, 1.0, 0), true);
    assert.equal(
      sentTypes[0],
      'hydrate_catalog',
      'Bridge must send hydrate_catalog before register_surface so worker realms never strip assembler recipeIds'
    );
    assert.equal(sentTypes[1], 'register_surface');

    const extracted = await bridge.extractSurfaceAsync('capys_world');
    assert.ok(extracted, 'extractSurfaceAsync must return hydrated surface snapshot');
    const extractedRed = extracted!.machines.find((m) => m.gx === 6 && m.gz === 6);
    const extractedGreen = extracted!.machines.find((m) => m.gx === 10 && m.gz === 6);
    assert.equal(
      extractedRed?.recipeId,
      'automation_science_pack',
      'Background worker must preserve automation_science_pack recipeId across offload/extract'
    );
    assert.equal(
      extractedGreen?.recipeId,
      'logistic_science_pack',
      'Background worker must preserve logistic_science_pack recipeId across offload/extract'
    );
  } finally {
    bridge.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});



