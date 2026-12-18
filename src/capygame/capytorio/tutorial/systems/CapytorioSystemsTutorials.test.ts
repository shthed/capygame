import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureCapytorioCatalogLoaded,
  CAPYTORIO_TILE_SIZE,
  RECIPE_BY_ID,
  TECH_BY_ID,
} from '../../core/CapytorioData';
import { createCapytorioMapPreset } from '../../core/CapytorioMapExchangeCodec';
import {
  getActiveCapytorioMapGen,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../../mapgen/CapytorioTerrainGen';
import { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import { CapytorioRailNetwork } from '../../rail/CapytorioRailNetwork';
import { CapytorioRailPlanner } from '../../rail/CapytorioRailPlanner';
import { CapytorioVehicleSystem } from '../../rail/CapytorioVehicleSystem';
import {
  type StarterTutorialHost,
  type StarterTutorialSnapshot,
} from '../CapytorioTutorialRunnerCore';
import { simulateEngineUntil } from '../CapytorioTutorialTestHelpers';
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';
import {
  LOGISTICS_BEEPORT_LOGISTIC_RADIUS,
  LOGISTICS_TUTORIAL_REQUEST_ITEM,
  LOGISTICS_TUTORIAL_REQUIRED_TECHS,
  planCapytorioLogisticsTutorial,
} from './CapytorioLogisticsTutorialPlanner';
import {
  RAIL_TUTORIAL_LOAD_STOP_NAME,
  RAIL_TUTORIAL_ORE_ITEM,
  RAIL_TUTORIAL_REQUIRED_TECHS,
  RAIL_TUTORIAL_UNLOAD_STOP_NAME,
} from './CapytorioRailTutorialPlanner';
import { NUCLEAR_TUTORIAL_REQUIRED_TECHS } from './CapytorioNuclearTutorialPlanner';
import {
  CapytorioSystemsTutorialRunner,
  type SystemsTutorialKindInput,
} from './CapytorioSystemsTutorialRunner';
import { CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE } from '../../core/CapytorioData';
import {
  resolveBayGenerationPolicy,
  synthesizeDualRowMirroredBay,
  synthesizeLabArrayBay,
} from '../CapytorioTutorialBayGenerator';
import {
  DEFAULT_SPINE_CORRIDOR_WIDTH,
  getSpineCorridorLayout,
  instantiateStampOnSpine,
  selectOptimalSpineAnchorAndDirection,
  worldToSpineLocal,
} from '../CapytorioTutorialSpinePlanner';
import { detectLiveFactoryZones } from '../CapytorioTutorialZonePlanner';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

function createHeadlessHost(): {
  host: StarterTutorialHost;
  heroPos: { x: number; z: number };
  snapshots: StarterTutorialSnapshot[];
} {
  const heroPos = { x: 0, z: 4.35 };
  const snapshots: StarterTutorialSnapshot[] = [];
  const host: StarterTutorialHost = {
    getHeroLocalPos: (out) => {
      out.x = heroPos.x;
      out.z = heroPos.z;
    },
    onSnapshotChanged: (snap) => {
      snapshots.push(snap);
    },
  };
  return { host, heroPos, snapshots };
}

function stepRunnerAndEngine(
  runner: CapytorioSystemsTutorialRunner,
  engine: CapytorioFactoryEngine,
  heroPos: { x: number; z: number },
  maxTicks: number,
  dt: number = 0.1
): StarterTutorialSnapshot {
  for (let i = 0; i < maxTicks; i++) {
    const wt = runner.getWalkTarget();
    if (wt) {
      heroPos.x = wt.localX;
      heroPos.z = wt.localZ;
    }
    engine.step(dt);
    runner.tick(dt);
    const snap = runner.getSnapshot();
    if (snap.status === 'completed' || snap.status === 'blocked') {
      return snap;
    }
  }
  return runner.getSnapshot();
}

function attachFreshRailTier(engine: CapytorioFactoryEngine): {
  rn: CapytorioRailNetwork;
  rp: CapytorioRailPlanner;
  vs: CapytorioVehicleSystem;
} {
  const rn = new CapytorioRailNetwork();
  const rp = new CapytorioRailPlanner();
  const vs = new CapytorioVehicleSystem();
  engine.attachRailModules(rn, rp, vs);
  return { rn, rp, vs };
}

function assertNoSolidOreOverlap(engine: CapytorioFactoryEngine, label: string): void {
  for (const m of engine.getMachineListReadonly()) {
    if (m.type === 'drill') continue;
    const fp = engine.getMachineFootprint(m);
    for (let dz = 0; dz < fp.height; dz++) {
      for (let dx = 0; dx < fp.width; dx++) {
        const res = sampleCapytorioBaseResource(m.gx + dx, m.gz + dz);
        assert.equal(
          Boolean(res && !isCapytorioPlanetaryFluidVent(res.resource)),
          false,
          `${label}: machine ${m.variantItemId} at (${m.gx},${m.gz}) overlapped solid ore ${res?.resource}`
        );
      }
    }
  }
}

function createSystemsEngine(seed: number, attachRails: boolean = false): {
  engine: CapytorioFactoryEngine;
  rn: CapytorioRailNetwork | null;
} {
  const cfg = createCapytorioMapPreset('default', seed);
  setActiveCapytorioMapGen(cfg, 'capys_world');
  const engine = new CapytorioFactoryEngine(null, undefined, { preserveActiveMapGen: true });
  engine.applyMapGenConfig(cfg, true);
  assert.equal(
    getActiveCapytorioMapGen().seed,
    seed,
    `createSystemsEngine must preserve active mapgen seed ${seed}`
  );
  engine.freeBuildMode = true;
  let rn: CapytorioRailNetwork | null = null;
  if (attachRails) {
    rn = attachFreshRailTier(engine).rn;
  }
  return { engine, rn };
}

function unlockAllTechs(engine: CapytorioFactoryEngine, techs: readonly string[]): void {
  for (const t of techs) {
    engine.unlockedTechs.add(t);
  }
}

function runSystemToCompletion(
  kind: SystemsTutorialKindInput,
  engine: CapytorioFactoryEngine,
  maxTicks: number = 1800,
  dt: number = 0.1
): { runner: CapytorioSystemsTutorialRunner; snap: StarterTutorialSnapshot } {
  const { host, heroPos } = createHeadlessHost();
  const runner = new CapytorioSystemsTutorialRunner(engine, host, { kind });
  runner.setSpeed(4);
  const initial = runner.start();
  if (initial.status === 'blocked' || initial.status === 'completed') {
    return { runner, snap: initial };
  }
  const snap = stepRunnerAndEngine(runner, engine, heroPos, maxTicks, dt);
  return { runner, snap };
}

// ============================================================================
// FEATURE #5 — BEEPORT / LOGISTICS TUTORIAL (TIER 1 & TIER 2)
// ============================================================================

test('F5-T1-02 & F5-T1-04: Beeport Logistics builds powered Beeport + 5 chest variants + bees and sustains automated delivery on seed 424242', () => {
  try {
    const { engine } = createSystemsEngine(424242);
    const { snap } = runSystemToCompletion('logistics', engine, 400, 0.1);
    assert.equal(snap.status, 'completed', `Expected completed, got ${snap.status}: ${snap.actionDetail}`);
    assert.equal(snap.tutorialId, 'logistics_network');

    const machines = Array.from(engine.getMachineListReadonly());
    const beeports = machines.filter((m) => m.variantItemId === 'beeport');
    const passiveProviders = machines.filter((m) => m.variantItemId === 'passive_provider_chest');
    const activeProviders = machines.filter((m) => m.variantItemId === 'active_provider_chest');
    const storages = machines.filter((m) => m.variantItemId === 'storage_chest');
    const buffers = machines.filter((m) => m.variantItemId === 'buffer_chest');
    const requesters = machines.filter((m) => m.variantItemId === 'requester_chest');

    assert.ok(beeports.length >= 1, 'Must place at least 1 Beeport');
    assert.ok(passiveProviders.length >= 1, 'Must place Passive Provider chest');
    assert.ok(activeProviders.length >= 1, 'Must place Active Provider chest');
    assert.ok(storages.length >= 1, 'Must place Storage chest');
    assert.ok(buffers.length >= 1, 'Must place Buffer chest');
    assert.ok(requesters.length >= 1, 'Must place Requester chest');

    const bp = beeports[0];
    const req = requesters[0];
    assert.ok((req.logisticConfig?.requests?.length ?? 0) >= 1, 'Requester chest must have configured requests');
    simulateEngineUntil(
      engine,
      () => (req.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) > 0,
      30
    );
    assert.ok(
      (req.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) > 0,
      'Forager Bees must physically deliver requested iron_plate into Requester chest'
    );

    const botSnap = engine.botNetwork.getSnapshot(machines);
    assert.ok(
      botSnap.availableLogisticBots + botSnap.activeLogisticBots >= 1,
      'Must deploy Forager Bees'
    );
    assert.ok(
      botSnap.availableConstructionBots + botSnap.activeConstructionBots >= 1,
      'Must deploy Worker Bees'
    );

    // F5-T1-04: Step 60 sustained ticks and verify power satisfaction >= 0.8 and finite bot coords
    for (let i = 0; i < 60; i++) {
      engine.step(0.1);
      assert.ok(
        (bp.powerSatisfaction01 ?? 0) >= 0.8,
        `Beeport powerSatisfaction01 dropped to ${bp.powerSatisfaction01}`
      );
    }
    for (let i = 0; i < engine.botNetwork.maxBots; i++) {
      assert.ok(Number.isFinite(engine.botNetwork.posX[i]) && Number.isFinite(engine.botNetwork.posZ[i]));
    }
    assertNoSolidOreOverlap(engine, 'F5-424242');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F5-T1-03 & F5-T1-05: Beeport Logistics adapts cleanly across seeds 13371337 and 7777 and adopts existing Beeport idempotently on re-run', () => {
  try {
    for (const seed of [13371337, 7777]) {
      const { engine } = createSystemsEngine(seed);
      const { snap } = runSystemToCompletion('logistics_network', engine, 400, 0.1);
      assert.equal(snap.status, 'completed', `Seed ${seed} failed: ${snap.blockedReason ?? snap.actionDetail}`);
      assertNoSolidOreOverlap(engine, `F5-${seed}`);

      const machines = Array.from(engine.getMachineListReadonly());
      const bp = machines.find((m) => m.variantItemId === 'beeport')!;
      assert.ok(bp, `Seed ${seed} must have a Beeport`);
      for (const m of machines) {
        assert.equal(isCapytorioWaterTerrain(sampleCapytorioTerrain(m.gx, m.gz)), false);
        if (m.variantItemId?.endsWith('_chest')) {
          assert.ok(
            Math.abs(m.gx - bp.gx) <= LOGISTICS_BEEPORT_LOGISTIC_RADIUS &&
              Math.abs(m.gz - bp.gz) <= LOGISTICS_BEEPORT_LOGISTIC_RADIUS,
            `Seed ${seed}: chest ${m.variantItemId} must sit inside Beeport logistic radius`
          );
        }
      }

      // F5-T1-05: Idempotent re-run adds 0 duplicate Beeports and preserves requester stock
      const req = machines.find((m) => m.variantItemId === 'requester_chest')!;
      const stockBefore = req.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0;
      const bpCountBefore = machines.filter((m) => m.variantItemId === 'beeport').length;
      const rerun = runSystemToCompletion('logistics_network', engine, 200, 0.1);
      assert.equal(rerun.snap.status, 'completed', `Seed ${seed} re-run must complete cleanly`);
      const bpCountAfter = Array.from(engine.getMachineListReadonly()).filter((m) => m.variantItemId === 'beeport').length;
      assert.equal(bpCountAfter, bpCountBefore, `Seed ${seed} re-run must spawn 0 duplicate Beeports`);
      assert.ok(
        (req.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) >= stockBefore,
        `Seed ${seed} re-run must preserve requester chest stock`
      );
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F5-T2-01 & F5-T2-02: Beeport Logistics builds freely on a zero-tech save without mutating unlockedTechs and avoids crowded starter origin', () => {
  try {
    // F5-T2-01: Zero-tech unrestricted build (freeBuildMode = false, no robotics techs)
    const { engine: zeroTechEng } = createSystemsEngine(424242);
    zeroTechEng.freeBuildMode = false;
    zeroTechEng.unlockedTechs.clear();
    const { host: ztHost, heroPos: ztHero } = createHeadlessHost();
    const ztRunner = new CapytorioSystemsTutorialRunner(zeroTechEng, ztHost, {
      kind: 'logistics_network',
    });
    ztRunner.setSpeed(4);
    const startSnap = ztRunner.start();
    assert.equal(startSnap.systems?.awaitingTech, false, 'Logistics tutorial must never hold at a tech gate');
    const doneSnap = stepRunnerAndEngine(ztRunner, zeroTechEng, ztHero, 400, 0.1);
    assert.equal(doneSnap.status, 'completed', 'Logistics tutorial must complete freely on a zero-tech save');
    assert.equal(zeroTechEng.unlockedTechs.size, 0, 'Logistics tutorial must leave unlockedTechs untouched');
    assert.equal(zeroTechEng.freeBuildMode, false, 'Logistics tutorial must preserve engine.freeBuildMode === false');

    // F5-T2-02: Crowded origin around (0, 0)
    const { engine: crowdedEng } = createSystemsEngine(424242);
    const starterPositions: Array<[number, number]> = [];
    for (let gz = -10; gz <= 10; gz += 5) {
      for (let gx = -10; gx <= 10; gx += 5) {
        if (Math.abs(gx) <= 4 && Math.abs(gz) <= 4) continue;
        const r = crowdedEng.placeMachine('assembling_machine_1', gx, gz, 0, 'iron_gear_wheel');
        if (r.ok) starterPositions.push([gx, gz]);
      }
    }
    assert.ok(starterPositions.length >= 4, 'Should pre-populate starter machines near origin');
    const crowdedRes = runSystemToCompletion('logistics_network', crowdedEng, 400, 0.1);
    assert.equal(crowdedRes.snap.status, 'completed', 'Crowded origin must still complete cleanly');
    for (const [gx, gz] of starterPositions) {
      const m = crowdedEng.getMachineAt(gx, gz);
      assert.equal(
        m?.variantItemId,
        'assembling_machine_1',
        `Existing starter machine at (${gx},${gz}) must remain untouched`
      );
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F5-T2-03, F5-T2-04 & F5-T2-05: Beeport Logistics handles depleted provider recovery, pause/undo/takeOver without ghost bots, and save/hydrate with in-flight bees', () => {
  try {
    const { engine } = createSystemsEngine(424242);
    const { host, heroPos } = createHeadlessHost();
    const runner = new CapytorioSystemsTutorialRunner(engine, host, { kind: 'logistics_network' });
    runner.setSpeed(1);
    runner.start();

    // F5-T2-04: Step until Beeport is placed, then test pause -> 20 ticks 0 mutations -> undo -> resume -> takeOver
    let placedBeeport = false;
    for (let i = 0; i < 120; i++) {
      const wt = runner.getWalkTarget();
      if (wt) {
        heroPos.x = wt.localX;
        heroPos.z = wt.localZ;
      }
      engine.step(0.1);
      runner.tick(0.1);
      if (Array.from(engine.getMachineListReadonly()).some((m) => m.variantItemId === 'beeport')) {
        placedBeeport = true;
        break;
      }
    }
    assert.equal(placedBeeport, true, 'Runner should place Beeport during phase 0');
    runner.pause();
    const countWhilePaused = engine.getMachineListReadonly().length;
    for (let i = 0; i < 20; i++) {
      engine.step(0.1);
      runner.tick(0.1);
    }
    assert.equal(engine.getMachineListReadonly().length, countWhilePaused, 'Paused runner must make 0 placements across 20 ticks');
    assert.equal(runner.canUndoStep(), true);
    const undone = runner.undoLastStep();
    assert.equal(undone.ok, true, 'undoLastStep must succeed cleanly');
    assert.equal(engine.botNetwork.activeBotCount, 0, 'Undo of Beeport must leave 0 ghost flying bots');

    runner.setSpeed(4);
    runner.resume();
    const doneSnap = stepRunnerAndEngine(runner, engine, heroPos, 400, 0.1);
    assert.equal(doneSnap.status, 'completed');
    runner.takeOver();
    assert.equal(runner.getStatus(), 'idle', 'takeOver() must cleanly stop runner');

    // F5-T2-03: Deplete provider chest to 0 while requester demands items, step 150 ticks, then restock
    const machines = Array.from(engine.getMachineListReadonly());
    const provider = machines.find((m) => m.variantItemId === 'passive_provider_chest')!;
    const requester = machines.find((m) => m.variantItemId === 'requester_chest')!;
    delete provider.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM];
    delete requester.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM];
    for (let i = 0; i < 150; i++) {
      engine.step(0.1);
    }
    assert.ok((provider.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) >= 0, 'Zero negative provider stock');
    assert.ok((requester.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) >= 0, 'Zero negative requester stock');
    for (let i = 0; i < engine.botNetwork.maxBots; i++) {
      assert.ok(Number.isFinite(engine.botNetwork.posX[i]) && Number.isFinite(engine.botNetwork.posZ[i]));
    }

    // Restock provider and step briefly so bots are actively in flight, then serialize (F5-T2-05)!
    provider.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] = 40;
    for (let i = 0; i < 6; i++) {
      engine.step(0.1);
    }
    const beesBeforeSave = (() => {
      const s = engine.botNetwork.getSnapshot(engine.getMachineListReadonly());
      return s.availableLogisticBots + s.activeLogisticBots;
    })();
    assert.ok(beesBeforeSave >= 1, 'Must have Forager Bees prior to save');

    const saved = engine.serialize();
    const restored = new CapytorioFactoryEngine(saved);
    const restoredSnap = restored.botNetwork.getSnapshot(restored.getMachineListReadonly());
    assert.equal(
      restoredSnap.availableLogisticBots + restoredSnap.activeLogisticBots,
      beesBeforeSave,
      'Save/hydrate must NEVER lose in-flight Forager Bees'
    );

    const restoredProvider = Array.from(restored.getMachineListReadonly()).find(
      (m) => m.variantItemId === 'passive_provider_chest'
    )!;
    const restoredRequester = Array.from(restored.getMachineListReadonly()).find(
      (m) => m.variantItemId === 'requester_chest'
    )!;
    delete restoredRequester.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM];
    restoredProvider.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] = 30;
    for (let i = 0; i < 200; i++) {
      restored.step(0.1);
    }
    assert.ok(
      (restoredRequester.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) > 0,
      'Fresh automated bee delivery must complete post-hydration'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

// ============================================================================
// FEATURE #6 — TRAINS & 16-DIRECTION RAIL TUTORIAL (TIER 1 & TIER 2)
// ============================================================================

test('F6-T1-02, F6-T1-04 & F6-T1-05: Trains & Rail builds 16-dir loop, multi-block signals, coupled fueled train, and runs multi-cycle automatic ore shuttle', () => {
  try {
    const { engine, rn } = createSystemsEngine(424242, true);
    assert.ok(rn);
    const { snap } = runSystemToCompletion('rail_network', engine, 1200, 0.1);
    assert.equal(snap.status, 'completed', `Rail tutorial failed: ${snap.blockedReason ?? snap.actionDetail}`);
    assert.equal(snap.tutorialId, 'rail_network');

    const segments = rn.getAllSegments();
    const stops = rn.getAllTrainStops();
    const signals = rn.getAllSignals();
    const trains = rn.getAllTrains();

    assert.ok(segments.length >= 8, `Expected >= 8 connected rails, got ${segments.length}`);
    assert.ok(stops.some((s) => s.name === RAIL_TUTORIAL_LOAD_STOP_NAME), 'Must place Ore Load stop');
    assert.ok(stops.some((s) => s.name === RAIL_TUTORIAL_UNLOAD_STOP_NAME), 'Must place Ore Unload stop');
    assert.ok(signals.length >= 2, `Expected >= 2 rail signals, got ${signals.length}`);
    assert.equal(trains.length, 1, 'Expected 1 coupled train');

    const train = trains[0];
    assert.equal(train.mode, 'automatic');
    assert.ok(train.cars.some((c) => c.kind === 'locomotive'), 'Train must include locomotive');
    assert.ok(train.cars.some((c) => c.kind === 'cargo_wagon'), 'Train must include cargo_wagon');
    assert.ok(train.schedule.stops.length >= 2, 'Schedule must have >= 2 stops');

    const loco = train.cars.find((c) => c.kind === 'locomotive')!;
    assert.ok(
      (loco.fuelInventory?.coal ?? 0) > 0 || (loco.fuelEnergyRemainingMj ?? 0) > 0,
      'Locomotive must hold active fuel'
    );

    // Distinct finite block IDs >= 2
    const blockIds = new Set<number>();
    for (const seg of segments) {
      assert.ok(typeof seg.blockId === 'number' && Number.isFinite(seg.blockId), 'Rail segment blockId must be finite');
      blockIds.add(seg.blockId);
    }
    assert.ok(blockIds.size >= 2, `Expected >= 2 distinct signal blocks, got ${blockIds.size}`);
    const countUnloadedOre = (): number => {
      let total = 0;
      for (const m of engine.getMachineListReadonly()) {
        if (m.type === 'chest') total += m.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0;
      }
      return total;
    };
    const initialOreChests = countUnloadedOre();
    const unloadStop = stops.find((s) => s.name === RAIL_TUTORIAL_UNLOAD_STOP_NAME)!;
    const unloadChests = Array.from(engine.getMachineListReadonly()).filter(
      (m) => m.type === 'chest' && Math.hypot(m.gx - unloadStop.gx, m.gz - unloadStop.gz) <= 12
    );
    simulateEngineUntil(
      engine,
      () =>
        unloadChests.reduce((sum, c) => sum + (c.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0), 0) > 0,
      90
    );
    const unloadedOre = unloadChests.reduce(
      (sum, c) => sum + (c.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0),
      0
    );
    void initialOreChests;
    assert.ok(unloadedOre > 0, 'Must physically unload iron_ore at Ore Unload');

    // F6-T1-04: Step 300 extra ticks verifying multi-cycle non-deadlock & finite kinematics
    const visitedStops = new Set<number>();
    for (let i = 0; i < 300; i++) {
      engine.step(0.1);
      const t = rn.getAllTrains()[0];
      assert.notEqual(t.state, 'no_path', `Train entered no_path on tick ${i}`);
      assert.ok(Number.isFinite(t.speedMps), 'Train speed must be finite');
      for (const car of t.cars) {
        assert.ok(Number.isFinite(car.lx) && Number.isFinite(car.lz), 'Car coords must be finite');
      }
      if (typeof t.parkedAtStopId === 'number') {
        visitedStops.add(t.parkedAtStopId);
      }
    }
    assert.ok(
      visitedStops.size >= 2,
      `Train must dock cleanly across both Ore Load and Ore Unload during sustained multi-cycle stepping (visited ${visitedStops.size} stops)`
    );

    // Verify all station inserters are powered
    const inserters = Array.from(engine.getMachineListReadonly()).filter((m) => m.type === 'inserter');
    assert.ok(inserters.length >= 6, 'Must place loading, unloading, and refueling inserters');
    for (const ins of inserters) {
      assert.ok((ins.powerSatisfaction01 ?? 0) >= 0.9, `Station inserter at (${ins.gx},${ins.gz}) must be powered`);
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F6-T1-03: Trains & Rail adapts cleanly across seeds 13371337 and 9001 with zero water-crossing ground rails or no_path stalls', () => {
  try {
    for (const seed of [13371337, 9001]) {
      const { engine, rn } = createSystemsEngine(seed, true);
      assert.ok(rn);
      const { snap } = runSystemToCompletion('rail', engine, 1200, 0.1);
      assert.equal(snap.status, 'completed', `Seed ${seed} rail failed: ${snap.blockedReason ?? snap.actionDetail}`);
      const unloadStop = rn.getAllTrainStops().find((s) => s.name === RAIL_TUTORIAL_UNLOAD_STOP_NAME)!;
      const unloadChests = Array.from(engine.getMachineListReadonly()).filter(
        (m) => m.type === 'chest' && Math.hypot(m.gx - unloadStop.gx, m.gz - unloadStop.gz) <= 12
      );
      simulateEngineUntil(
        engine,
        () =>
          unloadChests.reduce((sum, c) => sum + (c.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0), 0) > 0,
        90
      );
      assert.ok(
        unloadChests.reduce((sum, c) => sum + (c.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0), 0) > 0,
        `Seed ${seed} must unload ore`
      );

      for (const seg of rn.getAllSegments()) {
        if (!seg.elevated) {
          assert.equal(
            isCapytorioWaterTerrain(sampleCapytorioTerrain(seg.gx, seg.gz)),
            false,
            `Seed ${seed}: ground rail segment at (${seg.gx},${seg.gz}) crossed water`
          );
        }
      }
      const train = rn.getAllTrains()[0];
      assert.ok(train && train.state !== 'no_path', `Seed ${seed} train must not stall in no_path`);
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F6-T2-01, F6-T2-02 & F6-T2-04: Trains & Rail blocks cleanly when railNetwork is null, builds freely on a zero-tech save, and re-runs idempotently', () => {
  try {
    // F6-T2-01: Engine without railNetwork attached -> blocks cleanly with zero TypeError
    const { engine: noRailEng } = createSystemsEngine(424242, false);
    assert.equal(noRailEng.railNetwork, null);
    assert.equal(
      noRailEng.placeMachine('rail', 10, 10, 0).ok,
      false,
      'placeMachine(rail) must reject cleanly when railNetwork is null'
    );
    const noRailRes = runSystemToCompletion('rail_network', noRailEng, 20, 0.1);
    assert.equal(noRailRes.snap.status, 'blocked', 'Missing rail tier must immediately block cleanly');
    assert.ok(
      (noRailRes.snap.blockedReason ?? '').length > 10,
      'Missing rail tier must provide actionable blockedReason'
    );

    // F6-T2-02: Zero-tech unrestricted build (freeBuildMode = false, empty unlockedTechs)
    const { engine: zeroTechEng, rn: zeroTechRn } = createSystemsEngine(424242, true);
    assert.ok(zeroTechRn);
    zeroTechEng.freeBuildMode = false;
    zeroTechEng.unlockedTechs.clear();
    const { host, heroPos } = createHeadlessHost();
    const ztRunner = new CapytorioSystemsTutorialRunner(zeroTechEng, host, { kind: 'rail_network' });
    ztRunner.setSpeed(4);
    const startSnap = ztRunner.start();
    assert.equal(startSnap.systems?.awaitingTech, false, 'Trains & Rail tutorial must never hold at a tech gate');
    const doneSnap = stepRunnerAndEngine(ztRunner, zeroTechEng, heroPos, 1200, 0.1);
    assert.equal(doneSnap.status, 'completed', 'Trains & Rail must complete freely on a zero-tech save');
    assert.equal(zeroTechEng.unlockedTechs.size, 0, 'Trains & Rail must leave unlockedTechs untouched');
    assert.equal(zeroTechEng.freeBuildMode, false);

    // F6-T2-04: Idempotent re-run without duplicate rolling stock
    const trainCountBefore = zeroTechRn.getAllTrains().length;
    const carCountBefore = zeroTechRn.getAllTrains().reduce((acc, t) => acc + t.cars.length, 0);

    const rerun = runSystemToCompletion('rail_network', zeroTechEng, 400, 0.1);
    assert.equal(rerun.snap.status, 'completed', 'Rail re-run must adopt cleanly');
    assert.equal(zeroTechRn.getAllTrains().length, trainCountBefore, 'Re-run must spawn 0 duplicate trains');
    assert.equal(
      zeroTechRn.getAllTrains().reduce((acc, t) => acc + t.cars.length, 0),
      carCountBefore,
      'Re-run must spawn 0 duplicate rolling stock cars'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F6-T2-05: Trains & Rail preserves automatic 2-stop schedule and continues ore delivery across save/hydrate', () => {
  try {
    const { engine, rn } = createSystemsEngine(424242, true);
    assert.ok(rn);
    const { snap } = runSystemToCompletion('rail_network', engine, 1200, 0.1);
    assert.equal(snap.status, 'completed');

    const savedEngine = engine.serialize();
    const restoredRn = new CapytorioRailNetwork();
    const restoredRp = new CapytorioRailPlanner();
    const restoredVs = new CapytorioVehicleSystem();
    const restoredEngine = new CapytorioFactoryEngine(savedEngine, {
      railNetwork: restoredRn,
      railPlanner: restoredRp,
      vehicleSystem: restoredVs,
    });

    assert.equal(restoredRn.getAllTrains().length, 1, 'Restored rail network must retain coupled train');
    const restoredTrain = restoredRn.getAllTrains()[0];
    assert.equal(restoredTrain.mode, 'automatic', 'Restored train must stay in automatic mode');
    assert.equal(restoredTrain.schedule.stops.length, 2, 'Restored train must keep 2-stop schedule');

    // Clear unload chests and step 350 ticks post-hydration -> fresh automatic ore delivery completes!
    const unloadChests = Array.from(restoredEngine.getMachineListReadonly()).filter(
      (m) => m.variantItemId === 'steel_chest' && (m.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0) > 0
    );
    // Keep load chests stocked; identify dropoff chests by picking chests near Ore Unload stop
    const unloadStop = restoredRn
      .getAllTrainStops()
      .find((s) => s.name === RAIL_TUTORIAL_UNLOAD_STOP_NAME)!;
    assert.ok(unloadStop);
    const dropoffChests = Array.from(restoredEngine.getMachineListReadonly()).filter(
      (m) =>
        m.variantItemId === 'steel_chest' &&
        Math.abs(m.gz - unloadStop.gz) <= 8 &&
        Math.abs(m.gx - unloadStop.gx) <= 12
    );
    assert.ok(dropoffChests.length >= 1 && unloadChests.length >= 1);
    for (const c of dropoffChests) {
      delete c.outputBuffer[RAIL_TUTORIAL_ORE_ITEM];
    }

    for (let i = 0; i < 450; i++) {
      restoredEngine.step(0.1);
    }
    const postHydrateOre = dropoffChests.reduce(
      (sum, c) => sum + Math.floor(c.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0),
      0
    );
    assert.ok(postHydrateOre > 0, 'Restored automatic train must continue delivering iron_ore post-hydration');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

// ============================================================================
// FEATURE #7 — NUCLEAR POWER TUTORIAL (TIER 1 & TIER 2)
// ============================================================================

test('F7-T1-02, F7-T1-04 & F7-T1-05: Nuclear Power aligns flush twin 5x5 reactors (+100% bonus), sustains 500C > 5 MW steam with zero mixing, and extracts spent cells', () => {
  try {
    const { engine } = createSystemsEngine(424242);
    const { snap } = runSystemToCompletion('nuclear_power', engine, 1800, 0.1);
    assert.equal(snap.status, 'completed', `Nuclear tutorial failed: ${snap.blockedReason ?? snap.actionDetail}`);
    assert.equal(snap.tutorialId, 'nuclear_power');

    const machines = Array.from(engine.getMachineListReadonly());
    const reactors = machines.filter((m) => m.variantItemId === 'nuclear_reactor');
    const exchangers = machines.filter((m) => m.variantItemId === 'heat_exchanger');
    const turbines = machines.filter((m) => m.variantItemId === 'steam_turbine');
    const pumps = machines.filter((m) => m.variantItemId === 'offshore_pump');
    const centrifuges = machines.filter((m) => m.variantItemId === 'centrifuge');
    const fuelAssemblers = machines.filter(
      (m) => m.variantItemId === 'assembling_machine_2' && m.recipeId === 'uranium_fuel_cell'
    );

    assert.equal(reactors.length, 2, 'Must place twin 5x5 nuclear_reactors');
    assert.ok(exchangers.length >= 2, 'Must place >= 2 heat_exchangers');
    assert.ok(turbines.length >= 2, 'Must place >= 2 steam_turbines');
    assert.ok(pumps.length >= 1, 'Must place shoreline offshore_pump');
    assert.ok(centrifuges.length >= 1, 'Must place uranium_processing centrifuge');
    assert.ok(fuelAssemblers.length >= 1, 'Must place uranium_fuel_cell assembler');
    assert.ok(RECIPE_BY_ID.get('uranium_fuel_cell'), 'Live uranium_fuel_cell recipe must exist');

    // Strict orthogonal flush check (dx === 5, dz === 0 or dx === 0, dz === 5)
    const dx = Math.abs(reactors[0].gx - reactors[1].gx);
    const dz = Math.abs(reactors[0].gz - reactors[1].gz);
    assert.ok((dx === 5 && dz === 0) || (dx === 0 && dz === 5), `Reactors must be flush, got dx=${dx}, dz=${dz}`);
    for (const r of reactors) {
      assert.ok(
        engine.heatNetwork.getMachineNeighborBonus(r.id) >= 1,
        `Reactor ${r.id} must earn >= +100% neighbor bonus`
      );
    }

    // F7-T1-04: Warm reactors to >= 500C and verify sustained heat, > 5 MW steam, fuelTimer === 0, zero fluid mixing
    simulateEngineUntil(
      engine,
      () =>
        exchangers.every((ex) => engine.heatNetwork.getMachineTemperatureC(ex.id) >= 500) &&
        turbines.reduce((sum, t) => sum + (t.hasSteamConnection ? (t.steamSupplyMw ?? 0) : 0), 0) > 5.0,
      180
    );
    for (let i = 0; i < 120; i++) {
      engine.step(0.1);
    }
    for (const ex of exchangers) {
      assert.ok(
        engine.heatNetwork.getMachineTemperatureC(ex.id) >= 500,
        `Heat Exchanger ${ex.id} must stay >= 500C`
      );
      assert.equal(ex.fuelTimer ?? 0, 0, 'Heat Exchanger must never burn chemical fuel');
    }
    const totalSteamMw = turbines.reduce(
      (sum, t) => sum + (t.hasSteamConnection ? (t.steamSupplyMw ?? 0) : 0),
      0
    );
    assert.ok(totalSteamMw > 5.0, `Connected steam_turbines must supply > 5 MW, got ${totalSteamMw.toFixed(2)} MW`);
    for (const t of turbines) {
      assert.equal(t.hasSteamConnection, true, 'Each steam_turbine must have direct steam connection');
      assert.notEqual(t.powerNetworkId ?? 0, 0, 'Each steam_turbine must connect to the electric grid');
    }

    // Verify water (box 0) & steam (box 1) fluid networks occupy strictly disjoint segments
    const waterSegIds = new Set<number>();
    const steamSegIds = new Set<number>();
    for (const ex of exchangers) {
      const wSeg = engine.fluidNetwork.getMachineBoxSegment(ex.id, 0);
      const sSeg = engine.fluidNetwork.getMachineBoxSegment(ex.id, 1);
      assert.ok(wSeg && wSeg.fluidId === 'water', `Exchanger ${ex.id} box 0 must carry water`);
      assert.ok(sSeg && sSeg.fluidId === 'steam', `Exchanger ${ex.id} box 1 must carry steam`);
      waterSegIds.add(wSeg.segmentId);
      steamSegIds.add(sSeg.segmentId);
    }
    assert.ok(waterSegIds.size >= 1 && steamSegIds.size >= 1, 'Both water and steam fluid segments must be live');
    for (const id of waterSegIds) {
      assert.equal(steamSegIds.has(id), false, 'Water and Steam networks must never mix');
    }

    // F7-T1-05: Seed 48 depleted_uranium_fuel_cell + 5 uranium_fuel_cell, step 100 ticks -> extractor keeps < 50
    const r0 = reactors[0];
    r0.outputBuffer.depleted_uranium_fuel_cell = 48;
    r0.inputBuffer.uranium_fuel_cell = 5;
    for (let i = 0; i < 100; i++) {
      engine.step(0.1);
    }
    assert.ok(
      (r0.outputBuffer.depleted_uranium_fuel_cell ?? 0) < 48,
      `Spent-cell extractor must drain depleted_uranium_fuel_cell (got ${r0.outputBuffer.depleted_uranium_fuel_cell})`
    );
    assertNoSolidOreOverlap(engine, 'F7-424242');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F7-T1-03: Nuclear Power adapts shoreline water and clear-ground plant layout cleanly across seeds 13371337 and 9001', () => {
  try {
    for (const seed of [13371337, 9001]) {
      const { engine } = createSystemsEngine(seed);
      const { snap } = runSystemToCompletion('nuclear', engine, 1800, 0.1);
      assert.equal(snap.status, 'completed', `Seed ${seed} nuclear failed: ${snap.blockedReason ?? snap.actionDetail}`);
      assertNoSolidOreOverlap(engine, `F7-${seed}`);

      const turbines = Array.from(engine.getMachineListReadonly()).filter((m) => m.variantItemId === 'steam_turbine');
      simulateEngineUntil(
        engine,
        () =>
          turbines.reduce((sum, t) => sum + (t.hasSteamConnection ? (t.steamSupplyMw ?? 0) : 0), 0) > 5.0,
        180
      );
      const totalMw = turbines.reduce((sum, t) => sum + (t.hasSteamConnection ? (t.steamSupplyMw ?? 0) : 0), 0);
      assert.ok(totalMw > 5.0, `Seed ${seed} turbines must supply > 5 MW (got ${totalMw.toFixed(2)})`);
      assert.ok((snap.systems?.maxNeighborBonus ?? 0) >= 1, `Seed ${seed} must achieve >= +100% neighbor bonus`);
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F7-T2-01, F7-T2-02 & F7-T2-03: Nuclear Power blocks on waterless seed, enforces locked tech gate, and proves off-axis neighbor bonus negative control', () => {
  try {
    // F7-T2-01: Waterless seed (waterCoverage = 0 + seal any tiny starting-pond shore tiles)
    const dryCfg = createCapytorioMapPreset('default', 424242);
    dryCfg.waterCoverage = 0;
    dryCfg.waterScale = 0;
    setActiveCapytorioMapGen(dryCfg, 'capys_world');
    const dryEng = new CapytorioFactoryEngine(null, undefined, { preserveActiveMapGen: true });
    dryEng.applyMapGenConfig(dryCfg, true);
    assert.equal(
      getActiveCapytorioMapGen().waterCoverage,
      0,
      'F7-T2-01 must preserve dryCfg waterCoverage = 0'
    );
    assert.equal(
      getActiveCapytorioMapGen().seed,
      424242,
      'F7-T2-01 must preserve dryCfg seed 424242'
    );
    dryEng.freeBuildMode = true;
    // Block any tiny starting-area pond shore tiles so zero reachable shoreline exists
    for (let gz = -160; gz <= 160; gz++) {
      for (let gx = -160; gx <= 160; gx++) {
        if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) {
          const touchesWater =
            isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + 1, gz)) ||
            isCapytorioWaterTerrain(sampleCapytorioTerrain(gx - 1, gz)) ||
            isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz + 1)) ||
            isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz - 1));
          if (touchesWater) {
            dryEng.placeMachine('iron_chest', gx, gz, 0);
          }
        }
      }
    }
    const waterlessRes = runSystemToCompletion('nuclear_power', dryEng, 50, 0.1);
    assert.equal(waterlessRes.snap.status, 'blocked', 'Waterless map must block gracefully');
    assert.ok(
      (waterlessRes.snap.blockedReason ?? '').toLowerCase().includes('water'),
      `Blocked reason must cite missing water shoreline (got "${waterlessRes.snap.blockedReason}")`
    );

    // F7-T2-02: Zero-tech unrestricted Nuclear Power build (freeBuildMode = false, empty unlockedTechs)
    const { engine: ztEng } = createSystemsEngine(424242);
    ztEng.freeBuildMode = false;
    ztEng.unlockedTechs.clear();
    const { host, heroPos } = createHeadlessHost();
    const ztRunner = new CapytorioSystemsTutorialRunner(ztEng, host, { kind: 'nuclear_power' });
    ztRunner.setSpeed(4);
    const startSnap = ztRunner.start();
    assert.equal(startSnap.systems?.awaitingTech, false, 'Nuclear Power tutorial must never hold at a tech gate');
    const doneSnap = stepRunnerAndEngine(ztRunner, ztEng, heroPos, 1800, 0.1);
    assert.equal(doneSnap.status, 'completed', 'Nuclear Power tutorial must complete freely on a zero-tech save');
    assert.equal(ztEng.unlockedTechs.size, 0, 'Nuclear Power tutorial must leave unlockedTechs untouched');
    assert.equal(ztEng.freeBuildMode, false);

    // F7-T2-03: Off-axis shifted 5x5 control pair yields neighbor bonus === 0
    const { engine: ctrlEng } = createSystemsEngine(424242);
    const rA = ctrlEng.placeMachine('nuclear_reactor', 20, 20, 0).machine!;
    const rB = ctrlEng.placeMachine('nuclear_reactor', 25, 21, 0).machine!; // dx=5, dz=1 (off-axis!)
    assert.ok(rA && rB);
    rA.inputBuffer.uranium_fuel_cell = 2;
    rB.inputBuffer.uranium_fuel_cell = 2;
    for (let i = 0; i < 20; i++) {
      ctrlEng.step(0.1);
    }
    assert.equal(
      ctrlEng.heatNetwork.getMachineNeighborBonus(rA.id),
      0,
      'Off-axis shifted 5x5 nuclear reactors must yield neighbor bonus 0'
    );
    assert.equal(
      ctrlEng.heatNetwork.getMachineNeighborBonus(rB.id),
      0,
      'Off-axis shifted 5x5 nuclear reactors must yield neighbor bonus 0'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F7-T2-04 & F7-T2-05: Nuclear Power pause/undo removes ghost heat nodes immediately and warmed plant survives save/hydrate', () => {
  try {
    const { engine } = createSystemsEngine(424242);
    const { host, heroPos } = createHeadlessHost();
    const runner = new CapytorioSystemsTutorialRunner(engine, host, { kind: 'nuclear_power' });
    runner.setSpeed(1);
    runner.start();

    // Step until at least 1 nuclear_reactor and 1 heat_pipe are placed
    let sawHeatPipe = false;
    for (let i = 0; i < 600; i++) {
      const wt = runner.getWalkTarget();
      if (wt) {
        heroPos.x = wt.localX;
        heroPos.z = wt.localZ;
      }
      engine.step(0.1);
      runner.tick(0.1);
      const ms = Array.from(engine.getMachineListReadonly());
      if (
        ms.some((m) => m.variantItemId === 'nuclear_reactor') &&
        ms.some((m) => m.variantItemId === 'heat_pipe')
      ) {
        sawHeatPipe = true;
        break;
      }
    }
    assert.equal(sawHeatPipe, true, 'Runner should place nuclear_reactor and heat_pipe');

    // Pause -> 20 ticks -> 0 mutations -> undoLastStep -> immediate heatNetwork resync (0 ghost nodes!)
    runner.pause();
    const machineCountPaused = engine.getMachineListReadonly().length;
    for (let i = 0; i < 20; i++) {
      engine.step(0.1);
      runner.tick(0.1);
    }
    assert.equal(engine.getMachineListReadonly().length, machineCountPaused, 'Paused nuclear runner must make 0 mutations');
    const heatNodesBeforeUndo = engine.heatNetwork.getNodeCount();

    const undoRes = runner.undoLastStep();
    assert.equal(undoRes.ok, true, 'undoLastStep on heat_pipe must succeed');
    assert.ok(
      engine.heatNetwork.getNodeCount() < heatNodesBeforeUndo,
      `Paused undo must immediately remove ghost heat node (before=${heatNodesBeforeUndo}, after=${engine.heatNetwork.getNodeCount()})`
    );

    // Resume at 4x to completion
    runner.setSpeed(4);
    runner.resume();
    const doneSnap = stepRunnerAndEngine(runner, engine, heroPos, 1800, 0.1);
    assert.equal(doneSnap.status, 'completed', 'Nuclear runner must complete cleanly after undo + resume');

    // F7-T2-05: Warm plant to >= 500C, serialize -> hydrate fresh engine -> verify immediate heat sync + 100 ticks
    const liveReactors = Array.from(engine.getMachineListReadonly()).filter(
      (m) => m.variantItemId === 'nuclear_reactor'
    );
    simulateEngineUntil(
      engine,
      () => liveReactors.every((r) => engine.heatNetwork.getMachineTemperatureC(r.id) >= 500),
      180
    );
    const saved = engine.serialize();
    const restored = new CapytorioFactoryEngine(saved);
    const restoredReactors = Array.from(restored.getMachineListReadonly()).filter(
      (m) => m.variantItemId === 'nuclear_reactor'
    );
    assert.equal(restoredReactors.length, 2);
    // Immediate post-hydrate check (BEFORE first step!) verifies Bug A fix
    assert.ok(restored.heatNetwork.getNodeCount() > 0, 'Hydrate must sync heatNetwork immediately');
    for (const r of restoredReactors) {
      const tempImmediate = restored.heatNetwork.getMachineTemperatureC(r.id);
      assert.ok(
        Number.isFinite(tempImmediate) && tempImmediate >= 500,
        `Restored reactor must retain >= 500C immediately post-hydrate (got ${tempImmediate})`
      );
    }

    for (let i = 0; i < 100; i++) {
      restored.step(0.1);
    }
    for (const r of restoredReactors) {
      assert.ok(
        restored.heatNetwork.getMachineNeighborBonus(r.id) >= 1,
        'Restored twin reactors must retain >= +100% neighbor bonus'
      );
      assert.ok(
        restored.heatNetwork.getMachineTemperatureC(r.id) >= 500,
        'Restored twin reactors must stay >= 500C'
      );
    }
    const restoredMw = Array.from(restored.getMachineListReadonly())
      .filter((m) => m.variantItemId === 'steam_turbine')
      .reduce((sum, t) => sum + (t.hasSteamConnection ? (t.steamSupplyMw ?? 0) : 0), 0);
    assert.ok(restoredMw > 5.0, `Restored turbines must keep generating > 5 MW (got ${restoredMw.toFixed(2)} MW)`);
    assert.ok(CAPYTORIO_TILE_SIZE > 0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('C2-01 Regression: Trigger-gated technologies (uranium_processing, oil_processing) never block Systems tutorials or mutate player tech tree', () => {
  try {
    // Nuclear Power with empty unlockedTechs and freeBuildMode = false starts building immediately
    const { engine: nucEng } = createSystemsEngine(424242);
    nucEng.freeBuildMode = false;
    nucEng.unlockedTechs.clear();
    const { host: nucHost, heroPos: nucHero } = createHeadlessHost();
    const nucRunner = new CapytorioSystemsTutorialRunner(nucEng, nucHost, {
      kind: 'nuclear_power',
    });
    nucRunner.setSpeed(4);
    const nucStart = nucRunner.start();
    assert.equal(nucStart.status, 'running');
    assert.equal(nucStart.systems?.awaitingTech, false);
    stepRunnerAndEngine(nucRunner, nucEng, nucHero, 80, 0.1);
    assert.ok(nucEng.getMachineListReadonly().length > 0, 'Nuclear tutorial must place structures without waiting on uranium_processing');
    assert.equal(nucEng.unlockedTechs.size, 0, 'Nuclear tutorial must leave unlockedTechs untouched');

    // Logistics Network with empty unlockedTechs and freeBuildMode = false starts building immediately
    const { engine: logEng } = createSystemsEngine(424242);
    logEng.freeBuildMode = false;
    logEng.unlockedTechs.clear();
    const { host: logHost, heroPos: logHero } = createHeadlessHost();
    const logRunner = new CapytorioSystemsTutorialRunner(logEng, logHost, {
      kind: 'logistics_network',
    });
    logRunner.setSpeed(4);
    const logStart = logRunner.start();
    assert.equal(logStart.status, 'running');
    assert.equal(logStart.systems?.awaitingTech, false);
    stepRunnerAndEngine(logRunner, logEng, logHero, 80, 0.1);
    assert.ok(logEng.getMachineListReadonly().length > 0, 'Logistics tutorial must place structures without waiting on oil_processing');
    assert.equal(logEng.unlockedTechs.size, 0, 'Logistics tutorial must leave unlockedTechs untouched');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave 2 Spine-Integrated Beeport Setback: Beeport Logistics snaps entire Beeport + Substation + Solar + 5 Chests flush inside a live 30-tile Main Spine 4-tile Beeport setback and delivers bees', () => {
  try {
    const { engine } = createSystemsEngine(424242);
    // Stage a live 30-tile Main Spine with a Lab array on Side A so inferLiveSpineFromEngine finds it
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      {
        searchCenter: { gx: 0, gz: 0 },
        corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH,
        probeLengthS: 44,
        probeSideDepthT: 18,
      }
    );
    assert.ok(cand, 'Must find an open 30-tile spine anchor on seed 424242');
    const seg = cand.segment;
    const layout = getSpineCorridorLayout(seg.corridorWidth);
    assert.ok(
      layout.sideASetbackEndT >= layout.sideASetbackStartT &&
        layout.sideBSetbackEndT >= layout.sideBSetbackStartT,
      '30-tile spine must define both 4-tile Beeport setbacks'
    );

    const policy = resolveBayGenerationPolicy(engine);
    const labInst = instantiateStampOnSpine(synthesizeLabArrayBay(4, policy).baseStamp, seg, 'A', 0, 0);
    const gearBay = synthesizeDualRowMirroredBay({
      recipeId: 'iron_gear_wheel',
      outputItemId: 'iron_gear_wheel',
      solidInputs: [{ itemId: 'iron_plate', ratePerSec: 12 }],
      outputRatePerSec: 6,
      machineCount: 4,
      policy,
    });
    const gearInst = instantiateStampOnSpine(gearBay.baseStamp, seg, 'B', 0, 0);
    const stagedCoords = new Set<string>();
    for (const m of [...labInst.machines, ...gearInst.machines]) {
      const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
      const placed = engine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
      assert.equal(placed.ok, true, `Failed staging Spine piece ${m.label}: ${placed.reason}`);
      stagedCoords.add(`${m.gx},${m.gz}`);
    }
    // Power the Spine Labs so an unpowered adjacent Lab bay does not drain the Beeport's 180 kW solar microgrid
    const labPowerPort = labInst.ports.find((p) => p.id === 'power_in');
    if (labPowerPort) {
      let addedSolar = 0;
      for (let dz = -10; dz <= 10 && addedSolar < 8; dz += 3) {
        for (let dx = -10; dx <= 10 && addedSolar < 8; dx += 3) {
          const sx = labPowerPort.gx + dx;
          const sz = labPowerPort.gz + dz;
          const loc = worldToSpineLocal(seg, sx, sz);
          if (loc.t >= 0 && loc.t < seg.corridorWidth) continue; // Keep entire 30-tile corridor untouched
          const sRes = engine.placeMachine('solar_panel', sx, sz, 0);
          if (sRes.ok) {
            stagedCoords.add(`${sx},${sz}`);
            addedSolar++;
            const pRes = engine.placeMachine('medium_electric_pole', sx + 3, sz, 0);
            if (pRes.ok) stagedCoords.add(`${sx + 3},${sz}`);
          }
        }
      }
    }

    // Plan must snap flush inside one of the 4-tile Beeport setbacks
    const plan = planCapytorioLogisticsTutorial(engine);
    if (!plan.ok) {
      assert.fail(`Logistics plan on live 30-tile spine must succeed: ${plan.blockedReason}`);
    }
    assert.equal(
      plan.snappedToSpineSetback,
      true,
      'Logistics planner must snap directly inside the 30-tile Main Spine 4-tile Beeport setback'
    );

    // Run tutorial to completion and verify every newly placed logistics machine sits inside the 4-tile setback
    const { snap } = runSystemToCompletion('logistics_network', engine, 400, 0.1);
    assert.equal(snap.status, 'completed', `Spine-snapped Logistics tutorial must complete: ${snap.actionDetail}`);

    const newMachines = Array.from(engine.getMachineListReadonly()).filter(
      (m) => !stagedCoords.has(`${m.gx},${m.gz}`)
    );
    assert.ok(newMachines.length >= 10, `Expected >= 10 logistics machines placed, got ${newMachines.length}`);

    for (const m of newMachines) {
      const fp = engine.getMachineFootprint(m);
      for (let dz = 0; dz < fp.height; dz++) {
        for (let dx = 0; dx < fp.width; dx++) {
          const loc = worldToSpineLocal(seg, m.gx + dx, m.gz + dz);
          const inSetbackA = loc.t >= layout.sideASetbackStartT && loc.t <= layout.sideASetbackEndT;
          const inSetbackB = loc.t >= layout.sideBSetbackStartT && loc.t <= layout.sideBSetbackEndT;
          assert.equal(
            inSetbackA || inSetbackB,
            true,
            `Machine ${m.variantItemId} tile (${m.gx + dx},${m.gz + dz}) -> t=${loc.t} must stay inside 4-tile Beeport setback (${layout.sideBSetbackStartT}..${layout.sideBSetbackEndT} or ${layout.sideASetbackStartT}..${layout.sideASetbackEndT})`
          );
        }
      }
    }

    // Verify Beeport power satisfaction >= 0.8 and live Forager Bee delivery into Requester Chest
    const bp = newMachines.find((m) => m.variantItemId === 'beeport')!;
    const req = newMachines.find((m) => m.variantItemId === 'requester_chest')!;
    assert.ok(bp && req, 'Must place Beeport and Requester Chest inside setback');
    simulateEngineUntil(
      engine,
      () => (req.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) > 0,
      30
    );
    assert.ok(
      (req.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0) > 0,
      'Spine-snapped Forager Bees must physically deliver requested iron_plate into Requester Chest'
    );
    engine.step(0.1);
    assert.ok(
      (bp.powerSatisfaction01 ?? 0) >= 0.8,
      `Spine-snapped Beeport powerSatisfaction01 must stay >= 0.8, got ${bp.powerSatisfaction01}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave A: Logistics ignores an isolated Bio-World Beehive Beeport when a live 30-tile Main Spine setback is available, and Nuclear wires closed Centrifuge->Assembler->Reactor fuel-cell belts', () => {
  try {
    // 1. Nuclear fuel wing closed loop: centrifuge -> fuel cell assembler -> belted directly to reactor fuel chests
    const { engine: nucEngine } = createSystemsEngine(424242);
    const { snap: nucSnap } = runSystemToCompletion('nuclear', nucEngine, 900, 0.1);
    assert.equal(nucSnap.status, 'completed', `Nuclear must complete: ${nucSnap.blockedReason ?? nucSnap.actionDetail}`);
    const nucMachines = Array.from(nucEngine.getMachineListReadonly());
    const fuelCellBelts = nucMachines.filter((m) => m.type === 'belt' || m.type === 'tunnel');
    const reactors = nucMachines.filter((m) => m.variantItemId === 'nuclear_reactor');
    assert.equal(reactors.length, 2, 'Nuclear must place twin 2x1 reactors');
    assert.ok(
      fuelCellBelts.length >= 16,
      `Nuclear fuel wing must belt fresh uranium_fuel_cell from assembler to both reactor fuel chests (found ${fuelCellBelts.length} belt/tunnel tiles)`
    );

    // 2. Logistics ignores an isolated Bio-World Beehive Beeport (no logistic chests nearby) when a Spine setback exists
    const { engine: logEngine } = createSystemsEngine(424242);
    const zoneMap = detectLiveFactoryZones(logEngine);
    const cand = selectOptimalSpineAnchorAndDirection(logEngine, zoneMap, zoneMap.hardReservedRunways, {
      searchCenter: { gx: 0, gz: 0 },
      corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH,
      probeLengthS: 44,
      probeSideDepthT: 18,
    });
    assert.ok(cand);
    const seg = cand.segment;
    const policy = resolveBayGenerationPolicy(logEngine);
    const labInst = instantiateStampOnSpine(synthesizeLabArrayBay(4, policy).baseStamp, seg, 'A', 0, 0);
    const gearBay = synthesizeDualRowMirroredBay({
      recipeId: 'iron_gear_wheel',
      outputItemId: 'iron_gear_wheel',
      solidInputs: [{ itemId: 'iron_plate', ratePerSec: 12 }],
      outputRatePerSec: 6,
      machineCount: 4,
      policy,
    });
    const gearInst = instantiateStampOnSpine(gearBay.baseStamp, seg, 'B', 0, 0);
    for (const m of [...labInst.machines, ...gearInst.machines]) {
      const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
      logEngine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
    }
    // Place an isolated Bio-World Beehive Beeport 40 tiles away with zero logistic chests around it
    let placedBioHive: { gx: number; gz: number } | null = null;
    for (let dx = 35; dx <= 65 && !placedBioHive; dx += 5) {
      const res = logEngine.placeMachine('beeport', dx, -40, 0);
      if (res.ok) placedBioHive = { gx: dx, gz: -40 };
    }
    assert.ok(placedBioHive, 'Must stage isolated Bio-World Beehive Beeport');
    const logPlan = planCapytorioLogisticsTutorial(logEngine);
    if (!logPlan.ok) {
      assert.fail(`Logistics must plan cleanly on Spine despite isolated Bio Beehive: ${logPlan.blockedReason}`);
    }
    assert.equal(
      logPlan.snappedToSpineSetback,
      true,
      'Logistics must snap to the Main Spine setback instead of adopting an isolated Bio-World Beehive'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave B: Logistics enqueues a live Worker Bee construction ghost (built into small_lamp) and Rail places a Chain Signal with >= 3 blocks', () => {
  try {
    // 1. Logistics Worker Bee construction ghost completes live (even in survival freeBuildMode=false)
    const { engine: logEng } = createSystemsEngine(424242);
    logEng.freeBuildMode = false;
    const { snap: logSnap } = runSystemToCompletion('logistics_network', logEng, 400, 0.1);
    assert.equal(logSnap.status, 'completed', `Logistics survival failed: ${logSnap.blockedReason ?? logSnap.actionDetail}`);
    simulateEngineUntil(
      logEng,
      () => logEng.getMachineListReadonly().some((m) => m.variantItemId === 'small_lamp'),
      30
    );
    assert.ok(
      logEng.getMachineListReadonly().some((m) => m.variantItemId === 'small_lamp'),
      'Worker Bees must physically construct the enqueued small_lamp ghost near the Beeport'
    );

    // 2. Rail tutorial places at least 1 Chain Signal alongside regular Rail Signals (>= 3 blocks)
    const { engine: railEng, rn } = createSystemsEngine(424242, true);
    const { snap: railSnap } = runSystemToCompletion('rail_network', railEng, 900, 0.1);
    assert.equal(railSnap.status, 'completed', `Rail tutorial failed: ${railSnap.blockedReason ?? railSnap.actionDetail}`);
    assert.ok(rn, 'Rail network must be attached');
    const signals = rn.getAllSignals();
    assert.ok(
      signals.some((s) => s.isChain === true),
      `Rail tutorial must place at least 1 Rail Chain Signal (found ${signals.length} signals, none chain)`
    );
    assert.ok(
      signals.length >= 3,
      `Expected >= 3 signals (1 Chain + 2 Rail), found ${signals.length}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});



