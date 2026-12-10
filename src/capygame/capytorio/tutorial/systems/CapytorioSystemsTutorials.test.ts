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
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';
import {
  LOGISTICS_BEEPORT_LOGISTIC_RADIUS,
  LOGISTICS_TUTORIAL_REQUEST_ITEM,
  LOGISTICS_TUTORIAL_REQUIRED_TECHS,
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

test('F5-T2-01 & F5-T2-02: Beeport Logistics enforces locked robotics tech gate with zero illegal placements and avoids crowded starter origin', () => {
  try {
    // F5-T2-01: Locked tech gate (freeBuildMode = false, no robotics techs)
    const { engine: lockedEng } = createSystemsEngine(424242);
    lockedEng.freeBuildMode = false;
    const { host: lockHost, heroPos: lockHero } = createHeadlessHost();
    const lockRunner = new CapytorioSystemsTutorialRunner(lockedEng, lockHost, {
      kind: 'logistics_network',
    });
    lockRunner.setSpeed(4);
    lockRunner.start();
    const lockSnap = stepRunnerAndEngine(lockRunner, lockedEng, lockHero, 50, 0.1);
    assert.equal(lockSnap.systems?.awaitingTech, true, 'Must hold at tech gate when robotics techs are locked');
    assert.ok((lockSnap.systems?.pendingPrereqs?.length ?? 0) >= 3);
    const illegalMachines = Array.from(lockedEng.getMachineListReadonly()).filter(
      (m) => m.variantItemId === 'beeport' || m.variantItemId === 'requester_chest'
    );
    assert.equal(illegalMachines.length, 0, 'Must place ZERO illegal beeports/requester chests when locked');

    // Unlock required techs -> runner proceeds to completion automatically
    unlockAllTechs(lockedEng, LOGISTICS_TUTORIAL_REQUIRED_TECHS);
    const unlockedSnap = stepRunnerAndEngine(lockRunner, lockedEng, lockHero, 400, 0.1);
    assert.equal(unlockedSnap.status, 'completed', 'Runner must advance to completion after unlocking robotics techs');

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
    assert.ok((snap.systems?.unloadedOre ?? 0) > 0, 'Must physically unload iron_ore at Ore Unload');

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
      assert.ok((snap.systems?.unloadedOre ?? 0) > 0, `Seed ${seed} must unload ore`);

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

test('F6-T2-01, F6-T2-02 & F6-T2-04: Trains & Rail blocks cleanly when railNetwork is null, enforces locked railway tech gate, and re-runs idempotently', () => {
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

    // F6-T2-02: Locked railway tech gate (freeBuildMode = false)
    const { engine: lockedEng, rn: lockedRn } = createSystemsEngine(424242, true);
    assert.ok(lockedRn);
    lockedEng.freeBuildMode = false;
    const { host, heroPos } = createHeadlessHost();
    const lockRunner = new CapytorioSystemsTutorialRunner(lockedEng, host, { kind: 'rail_network' });
    lockRunner.setSpeed(4);
    lockRunner.start();
    const lockSnap = stepRunnerAndEngine(lockRunner, lockedEng, heroPos, 50, 0.1);
    assert.equal(lockSnap.systems?.awaitingTech, true, 'Must hold at railway tech gate when locked');
    assert.equal(lockedRn.getAllSegments().length, 0, 'Must lay 0 rails while railway tech is locked');
    assert.equal(lockedRn.getAllTrains().length, 0, 'Must spawn 0 trains while railway tech is locked');

    // Unlock techs -> complete -> F6-T2-04 idempotent re-run without duplicate rolling stock
    unlockAllTechs(lockedEng, RAIL_TUTORIAL_REQUIRED_TECHS);
    const doneSnap = stepRunnerAndEngine(lockRunner, lockedEng, heroPos, 1200, 0.1);
    assert.equal(doneSnap.status, 'completed');
    const trainCountBefore = lockedRn.getAllTrains().length;
    const carCountBefore = lockedRn.getAllTrains().reduce((acc, t) => acc + t.cars.length, 0);

    const rerun = runSystemToCompletion('rail_network', lockedEng, 400, 0.1);
    assert.equal(rerun.snap.status, 'completed', 'Rail re-run must adopt cleanly');
    assert.equal(lockedRn.getAllTrains().length, trainCountBefore, 'Re-run must spawn 0 duplicate trains');
    assert.equal(
      lockedRn.getAllTrains().reduce((acc, t) => acc + t.cars.length, 0),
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

    // F7-T1-04: Step 400 sustained ticks under electric load and verify >= 500C, > 5 MW, fuelTimer === 0, zero fluid mixing
    for (let i = 0; i < 400; i++) {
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

    // F7-T2-02: Locked nuclear_power tech gate
    const { engine: lockEng } = createSystemsEngine(424242);
    lockEng.freeBuildMode = false;
    const { host, heroPos } = createHeadlessHost();
    const lockRunner = new CapytorioSystemsTutorialRunner(lockEng, host, { kind: 'nuclear_power' });
    lockRunner.setSpeed(4);
    lockRunner.start();
    const lockSnap = stepRunnerAndEngine(lockRunner, lockEng, heroPos, 50, 0.1);
    assert.equal(lockSnap.systems?.awaitingTech, true, 'Must hold at nuclear_power tech gate when locked');
    assert.equal(
      Array.from(lockEng.getMachineListReadonly()).filter(
        (m) =>
          m.variantItemId === 'nuclear_reactor' ||
          m.variantItemId === 'heat_exchanger' ||
          m.variantItemId === 'steam_turbine'
      ).length,
      0,
      'Must place 0 illegal nuclear structures when locked'
    );
    unlockAllTechs(lockEng, NUCLEAR_TUTORIAL_REQUIRED_TECHS);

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

    // F7-T2-05: Serialize warmed >= 500C plant -> hydrate fresh engine -> verify immediate heat sync + 100 ticks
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

test('C2-01 Regression: Trigger-gated prerequisites (uranium_processing, oil_processing) never trap autoQueuePrereqsActive or cause idle snapshot storms', () => {
  try {
    // Helper: unlock every non-trigger ancestor tech that does NOT depend on `blockedTriggerId`
    const unlockIndependentBranches = (
      engine: CapytorioFactoryEngine,
      roots: readonly string[],
      blockedTriggerId: string
    ): void => {
      const dependsOnTrigger = (techId: string, seen = new Set<string>()): boolean => {
        if (techId === blockedTriggerId) return true;
        if (seen.has(techId)) return false;
        seen.add(techId);
        const spec = TECH_BY_ID.get(techId);
        if (!spec) return false;
        return spec.prerequisites.some((p) => dependsOnTrigger(p, seen));
      };
      const visited = new Set<string>();
      const unlockTree = (techId: string): void => {
        if (visited.has(techId)) return;
        visited.add(techId);
        const spec = TECH_BY_ID.get(techId);
        if (!spec) return;
        for (const p of spec.prerequisites) {
          unlockTree(p);
        }
        if (techId === blockedTriggerId) return;
        if (dependsOnTrigger(techId)) return;
        engine.unlockedTechs.add(techId);
      };
      for (const r of roots) unlockTree(r);
      // Also ensure all direct prerequisites of the trigger tech itself are unlocked
      const trigSpec = TECH_BY_ID.get(blockedTriggerId);
      if (trigSpec) {
        const unlockAllAncestors = (id: string, seen = new Set<string>()): void => {
          if (seen.has(id)) return;
          seen.add(id);
          const s = TECH_BY_ID.get(id);
          if (!s) return;
          for (const p of s.prerequisites) unlockAllAncestors(p, seen);
          engine.unlockedTechs.add(id);
        };
        for (const p of trigSpec.prerequisites) unlockAllAncestors(p);
      }
    };

    const clearActiveResearch = (engine: CapytorioFactoryEngine): void => {
      engine.applySharedPlayerStateSnapshot({
        ...engine.exportSharedPlayerStateSnapshot(),
        activeTechId: null,
        researchQueue: [],
      });
    };

    const unlockAllAncestors = (
      engine: CapytorioFactoryEngine,
      techId: string,
      includeSelf: boolean,
      seen = new Set<string>()
    ): void => {
      if (seen.has(techId)) return;
      seen.add(techId);
      const spec = TECH_BY_ID.get(techId);
      if (!spec) return;
      for (const p of spec.prerequisites) {
        unlockAllAncestors(engine, p, true, seen);
      }
      if (includeSelf) {
        engine.unlockedTechs.add(techId);
      }
    };

    // 1A. Nuclear Power with `oil_processing` trigger-blocked (all its prereqs unlocked),
    //     while sibling non-trigger science branch (`advanced_material_processing` -> `concrete`) is still locked:
    //     queueSciencePrereqs() must skip the trigger branch and queue a real non-trigger tech!
    const { engine: nucBranchEng } = createSystemsEngine(424242);
    nucBranchEng.freeBuildMode = false;
    nucBranchEng.unlockedTechs.clear();
    unlockAllAncestors(nucBranchEng, 'oil_processing', false);
    clearActiveResearch(nucBranchEng);
    const { host: nucBranchHost } = createHeadlessHost();
    const nucBranchRunner = new CapytorioSystemsTutorialRunner(nucBranchEng, nucBranchHost, {
      kind: 'nuclear_power',
    });
    nucBranchRunner.start();
    const queuedBranch = nucBranchRunner.queueSciencePrereqs();
    const activeAfterBranch = nucBranchEng.getActiveTechId();
    assert.equal(
      queuedBranch,
      true,
      'Must queue sibling lab-researchable branch (e.g. advanced_material_processing/concrete) when oil_processing is trigger-gated'
    );
    assert.ok(activeAfterBranch, 'Must set a non-null lab-researchable activeTechId');
    assert.equal(
      Boolean(TECH_BY_ID.get(activeAfterBranch)?.researchTrigger),
      false,
      `Queued tech ${activeAfterBranch} must not be a trigger tech`
    );
    assert.equal(nucBranchRunner.getSnapshot().systems?.autoQueuePrereqsActive, true);

    // 1B. Nuclear Power with `uranium_mining` unlocked (so ONLY trigger tech `uranium_processing`
    //     and `nuclear_power` behind it remain):
    const { engine: nucTrigEng } = createSystemsEngine(424242);
    nucTrigEng.freeBuildMode = false;
    nucTrigEng.unlockedTechs.clear();
    nucTrigEng.unlockedTechs.add('uranium_mining');
    clearActiveResearch(nucTrigEng);
    const { host: nucTrigHost, snapshots: nucTrigSnaps } = createHeadlessHost();
    const nucTrigRunner = new CapytorioSystemsTutorialRunner(nucTrigEng, nucTrigHost, {
      kind: 'nuclear_power',
    });
    nucTrigRunner.start();
    const nucTrigQueued = nucTrigRunner.queueSciencePrereqs();
    const nucTrigSnap = nucTrigRunner.getSnapshot();
    assert.equal(nucTrigQueued, false, 'Trigger-only nuclear prereq must return false');
    assert.equal(
      nucTrigSnap.systems?.autoQueuePrereqsActive,
      false,
      'autoQueuePrereqsActive must be false when blocked on uranium_processing trigger'
    );
    assert.ok(
      nucTrigSnap.actionDetail.toLowerCase().includes('uranium') &&
        nucTrigSnap.actionDetail.toLowerCase().includes('trigger'),
      `actionDetail must provide clear uranium trigger guidance (got "${nucTrigSnap.actionDetail}")`
    );
    nucTrigSnaps.length = 0;
    for (let i = 0; i < 20; i++) {
      nucTrigRunner.tick(0.1);
    }
    assert.equal(
      nucTrigSnaps.length,
      0,
      `Stepping 20 idle ticks while trigger-blocked must emit 0 spurious snapshots (got ${nucTrigSnaps.length})`
    );
    // Repeated click while trigger-blocked must stay clean with 0 redundant snapshot emissions
    assert.equal(nucTrigRunner.queueSciencePrereqs(), false);
    assert.equal(nucTrigSnaps.length, 0);

    // 2A. Logistics Network with `oil_processing` trigger-blocked while sibling `advanced_material_processing`
    //     branch (under logistic_system -> utility_science_pack -> low_density_structure) is still locked:
    const { engine: logBranchEng } = createSystemsEngine(424242);
    logBranchEng.freeBuildMode = false;
    logBranchEng.unlockedTechs.clear();
    unlockAllAncestors(logBranchEng, 'oil_processing', false);
    clearActiveResearch(logBranchEng);
    const { host: logBranchHost } = createHeadlessHost();
    const logBranchRunner = new CapytorioSystemsTutorialRunner(logBranchEng, logBranchHost, {
      kind: 'logistics_network',
    });
    logBranchRunner.start();
    const queuedLogBranch = logBranchRunner.queueSciencePrereqs();
    const activeLogBranch = logBranchEng.getActiveTechId();
    assert.equal(
      queuedLogBranch,
      true,
      'Logistics must queue sibling non-trigger branch when oil_processing is trigger-gated'
    );
    assert.ok(activeLogBranch && !TECH_BY_ID.get(activeLogBranch)?.researchTrigger);
    assert.equal(logBranchRunner.getSnapshot().systems?.autoQueuePrereqsActive, true);

    // 2B. Logistics Network when ONLY trigger tech `oil_processing` blocks all remaining prereqs:
    const { engine: logTrigEng } = createSystemsEngine(424242);
    logTrigEng.freeBuildMode = false;
    logTrigEng.unlockedTechs.clear();
    const oilSpec = TECH_BY_ID.get('oil_processing');
    assert.ok(oilSpec?.researchTrigger, 'oil_processing must be a trigger tech in catalog');
    unlockIndependentBranches(logTrigEng, LOGISTICS_TUTORIAL_REQUIRED_TECHS, 'oil_processing');
    clearActiveResearch(logTrigEng);
    const { host: logTrigHost, snapshots: logTrigSnaps } = createHeadlessHost();
    const logTrigRunner = new CapytorioSystemsTutorialRunner(logTrigEng, logTrigHost, {
      kind: 'logistics_network',
    });
    logTrigRunner.start();
    const logTrigQueued = logTrigRunner.queueSciencePrereqs();
    const logTrigSnap = logTrigRunner.getSnapshot();
    assert.equal(logTrigQueued, false, 'Trigger-only oil_processing prereq must return false');
    assert.equal(
      logTrigSnap.systems?.autoQueuePrereqsActive,
      false,
      'autoQueuePrereqsActive must be false when blocked on oil_processing trigger'
    );
    assert.ok(
      logTrigSnap.actionDetail.toLowerCase().includes('oil') &&
        logTrigSnap.actionDetail.toLowerCase().includes('trigger'),
      `actionDetail must provide clear oil trigger guidance (got "${logTrigSnap.actionDetail}")`
    );
    logTrigSnaps.length = 0;
    for (let i = 0; i < 20; i++) {
      logTrigRunner.tick(0.1);
    }
    assert.equal(
      logTrigSnaps.length,
      0,
      `Stepping 20 idle ticks while oil_processing trigger-blocked must emit 0 spurious snapshots (got ${logTrigSnaps.length})`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});
