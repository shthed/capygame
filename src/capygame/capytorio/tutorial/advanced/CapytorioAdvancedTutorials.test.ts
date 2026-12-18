import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureCapytorioCatalogLoaded } from '../../core/CapytorioData';
import { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import { CapytorioRailNetwork } from '../../rail/CapytorioRailNetwork';
import { CapytorioVehicleSystem } from '../../rail/CapytorioVehicleSystem';
import { doRailRampAndGroundSegmentCross2D } from '../../rail/CapytorioRailGeometry';
import {
  isAdvancedAutopilotTutorialId,
  isValidCapytorioAutopilotTutorialKind,
  type StarterTutorialHost,
  type SystemsTutorialRailHost,
} from '../CapytorioTutorialRunnerCore';
import { CapytorioAdvancedTutorialRunner } from './CapytorioAdvancedTutorialRunner';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

function createHeadlessHost(): {
  host: StarterTutorialHost;
  snapshotCount: () => number;
  phaseCount: () => number;
  completedCount: () => number;
} {
  let snaps = 0;
  let phases = 0;
  let completed = 0;
  const host: StarterTutorialHost = {
    getHeroLocalPos(out) {
      out.x = 0;
      out.z = 0;
    },
    onSnapshotChanged() {
      snaps++;
    },
    onPhaseAdvanced() {
      phases++;
    },
    onCompleted() {
      completed++;
    },
  };
  return {
    host,
    snapshotCount: () => snaps,
    phaseCount: () => phases,
    completedCount: () => completed,
  };
}

function createCapysEngineWithRailsAndVehicles(): {
  engine: CapytorioFactoryEngine;
  railNetwork: CapytorioRailNetwork;
  vehicleSystem: CapytorioVehicleSystem;
  railHost: SystemsTutorialRailHost;
} {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = false;
  engine.unlockedTechs.clear();
  const railNetwork = new CapytorioRailNetwork();
  const vehicleSystem = new CapytorioVehicleSystem();
  engine.attachRailModules(railNetwork, null, vehicleSystem);
  const railHost: SystemsTutorialRailHost = {
    getRailNetwork: () => railNetwork,
    getRailPlanner: () => null,
  };
  return { engine, railNetwork, vehicleSystem, railHost };
}

function runToCompletion(runner: CapytorioAdvancedTutorialRunner, maxTicks = 120): void {
  runner.setSpeed(4);
  const startSnap = runner.start();
  assert.ok(
    startSnap.status === 'running' || startSnap.status === 'completed',
    `Expected running or completed on start, got status=${startSnap.status} blocked=${startSnap.blockedReason}`
  );
  for (let i = 0; i < maxTicks && runner.getStatus() === 'running'; i++) {
    runner.tick(0.1);
  }
}

test('Wave C: classifier recognizes all 5 Advanced Mastery tutorial kinds', () => {
  const kinds = [
    'circuits_lab',
    'defense_vehicles',
    'quality_beacons',
    'advanced_rail',
    'blueprints_planning',
  ] as const;
  for (const k of kinds) {
    assert.equal(isValidCapytorioAutopilotTutorialKind(k), true);
    assert.equal(isAdvancedAutopilotTutorialId(k), true);
  }
  assert.equal(isAdvancedAutopilotTutorialId('starter_factory'), false);
  assert.equal(isAdvancedAutopilotTutorialId('logistics_network'), false);
});

test('Wave C: circuits_lab builds & wires Tank->Pump valve, all 4 combinators, Lamp/Display/Speaker, Power Switch & Reactor fuel saver on zero-tech save', () => {
  const { engine } = createCapysEngineWithRailsAndVehicles();
  const h = createHeadlessHost();
  const runner = new CapytorioAdvancedTutorialRunner(engine, h.host, 'circuits_lab');
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `circuits_lab failed: ${snap.blockedReason}`);
  assert.ok(h.snapshotCount() > 0, 'Expected host.onSnapshotChanged to fire');
  assert.ok(h.phaseCount() >= 2, 'Expected host.onPhaseAdvanced to fire across phases');
  assert.equal(h.completedCount(), 1, 'Expected host.onCompleted to fire once on completion');
  assert.equal(engine.freeBuildMode, false, 'Must restore freeBuildMode=false');
  assert.equal(engine.unlockedTechs.size, 0, 'Must leave unlockedTechs untouched');

  const variants = new Set(engine.getMachineListReadonly().map((m) => m.variantItemId));
  for (const required of [
    'constant_combinator',
    'arithmetic_combinator',
    'decider_combinator',
    'selector_combinator',
    'small_lamp',
    'display_panel',
    'programmable_speaker',
    'power_switch',
    'storage_tank',
    'pump',
    'nuclear_reactor',
  ]) {
    assert.ok(variants.has(required), `circuits_lab missing ${required}`);
  }
  const tank = engine.getMachineListReadonly().find((m) => m.variantItemId === 'storage_tank');
  assert.ok(
    tank && tank.fluidBoxes?.[0]?.fluidId === 'heavy_oil' && (tank.fluidBoxes[0].amount ?? 0) >= 8000,
    'Expected Heavy Oil Buffer Tank seeded with >= 8000 heavy_oil to drive live cracking valve'
  );
  assert.ok(snap.advanced && snap.advanced.badges.length >= 3);

  // Idempotent re-run adopts cleanly with zero duplicate machines and notifies onCompleted
  const countBefore = engine.getMachineListReadonly().length;
  const adoptH = createHeadlessHost();
  const adoptRunner = new CapytorioAdvancedTutorialRunner(engine, adoptH.host, 'circuits_lab');
  const adoptSnap = adoptRunner.start();
  assert.equal(adoptSnap.status, 'completed');
  assert.equal(adoptH.completedCount(), 1, 'Adopted completion must invoke host.onCompleted');
  assert.equal(engine.getMachineListReadonly().length, countBefore);
});

test('Wave C: defense_vehicles builds Walls, Gates, Land Mines, all 5 Turret classes & spawns Car, Tank, and Capytron', () => {
  const { engine, vehicleSystem } = createCapysEngineWithRailsAndVehicles();
  const h = createHeadlessHost();
  const runner = new CapytorioAdvancedTutorialRunner(engine, h.host, 'defense_vehicles');
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `defense_vehicles failed: ${snap.blockedReason}`);
  assert.equal(h.completedCount(), 1);
  const variants = new Set(engine.getMachineListReadonly().map((m) => m.variantItemId));
  for (const required of [
    'stone_wall',
    'gate',
    'land_mine',
    'gun_turret',
    'laser_turret',
    'flamethrower_turret',
    'tesla_turret',
    'artillery_turret',
  ]) {
    assert.ok(variants.has(required), `defense_vehicles missing ${required}`);
  }
  const vehicles = vehicleSystem.getAllVehicles();
  const vehicleKinds = new Set(vehicles.map((v) => v.kind));
  assert.ok(vehicleKinds.has('car'), 'Expected scout car spawned');
  assert.ok(vehicleKinds.has('tank'), 'Expected armored tank spawned');
  assert.ok(vehicleKinds.has('capytron'), 'Expected capytron walker spawned');
});

test('Wave C: quality_beacons runs live Quality sorting (Uncommon+ -> Showcase Chest, normal -> Recycler) & Beacon-boosted crafting', () => {
  const { engine } = createCapysEngineWithRailsAndVehicles();
  const h = createHeadlessHost();
  const runner = new CapytorioAdvancedTutorialRunner(engine, h.host, 'quality_beacons');
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `quality_beacons failed: ${snap.blockedReason}`);
  assert.equal(h.completedCount(), 1);
  const machines = engine.getMachineListReadonly();
  const beacons = machines.filter((m) => m.variantItemId === 'beacon');
  const recyclers = machines.filter((m) => m.variantItemId === 'recycler');
  const splitters = machines.filter((m) => m.type === 'splitter');
  assert.equal(beacons.length, 2, 'Expected 2 Speed Beacons');
  assert.equal(recyclers.length, 1, 'Expected 1 Quality Recycler');
  assert.ok(
    splitters.some(
      (s) => s.splitterOutputPriority === 'right' && s.splitterFilterItem === 'electronic_circuit'
    ),
    'Expected filtered splitter sending normal electronic_circuit right (Recycler) and Uncommon+ left (Showcase Chest)'
  );
  assert.ok(
    (recyclers[0].modules ?? []).filter((mod) => mod === 'quality_module_2').length >= 4,
    'Expected 4x quality_module_2 in Recycler'
  );
  assert.ok(
    beacons.every((b) => (b.modules ?? []).filter((mod) => mod === 'speed_module_2').length >= 2),
    'Expected 2x speed_module_2 in each Beacon'
  );

  // Live simulation probe (16s): verify Uncommon circuits reach Showcase Chest, normal circuits enter Recycler, and Beacon Assembler crafts gears!
  let recyclerSawInput = false;
  for (let i = 0; i < 160; i++) {
    engine.step(0.1);
    const recIn = Object.values(recyclers[0].inputBuffer).reduce<number>((a, b) => a + (b ?? 0), 0);
    const recOut = Object.values(recyclers[0].outputBuffer).reduce<number>((a, b) => a + (b ?? 0), 0);
    if (recIn > 0 || recOut > 0) recyclerSawInput = true;
  }
  const chests = machines.filter((m) => m.variantItemId === 'steel_chest');
  const showcaseChest = chests.find(
    (c) => (c.outputBuffer['electronic_circuit@uncommon'] ?? 0) > 0
  );
  assert.ok(showcaseChest, 'Expected Uncommon electronic circuits delivered to Quality Showcase Chest');
  assert.equal(recyclerSawInput, true, 'Expected normal electronic circuits fed into Quality Recycler');
  const gearAsm = machines.find((m) => m.recipeId === 'iron_gear_wheel');
  assert.ok(
    gearAsm && (gearAsm.outputBuffer['iron_gear_wheel'] ?? 0) >= 1,
    'Expected Beacon-boosted Gear Assembler to craft iron_gear_wheel live'
  );
});

test('Wave C: advanced_rail builds non-colliding Elevated Rail overpass & live Fluid Wagon shuttle on closed oval', () => {
  const { engine, railNetwork, railHost } = createCapysEngineWithRailsAndVehicles();
  const h = createHeadlessHost();
  const runner = new CapytorioAdvancedTutorialRunner(engine, h.host, 'advanced_rail', railHost);
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `advanced_rail failed: ${snap.blockedReason}`);
  assert.equal(h.completedCount(), 1);
  const allSegs = railNetwork.getAllSegments();
  const groundSegs = allSegs.filter((s) => !s.elevated);
  const elevatedSegs = allSegs.filter((s) => s.elevated);
  const ramps = railNetwork.getAllRamps();
  assert.ok(groundSegs.length >= 30, `Expected closed 16-dir ground oval (>=30 segs), got ${groundSegs.length}`);
  assert.ok(elevatedSegs.length >= 4, `Expected >= 4 elevated rail spans, got ${elevatedSegs.length}`);
  assert.ok(ramps.length >= 2, 'Expected >= 2 rail ramps');
  assert.ok(railNetwork.getAllSupports().length >= 2, 'Expected >= 2 rail supports');
  assert.ok(railNetwork.getAllSignals().some((s) => s.isChain), 'Expected Chain Signal guarding crossing');

  // Verify zero ramp-to-ground collisions!
  for (const ramp of ramps) {
    for (const seg of groundSegs) {
      assert.equal(
        doRailRampAndGroundSegmentCross2D(
          ramp.gx,
          ramp.gz,
          ramp.dir16,
          seg.gx,
          seg.gz,
          seg.dir16,
          seg.curveEndDir16
        ),
        false,
        `Elevated ramp at (${ramp.gx},${ramp.gz},dir16=${ramp.dir16}) must not collide with ground rail at (${seg.gx},${seg.gz})`
      );
    }
  }

  const trains = railNetwork.getAllTrains();
  assert.ok(trains.length >= 1, 'Expected automated Fluid Shuttle train');
  const shuttle = trains[0];
  assert.equal(shuttle.groupName, 'Fluid Shuttles');
  assert.equal(shuttle.mode, 'automatic');
  assert.ok(shuttle.cars.some((c) => c.kind === 'fluid_wagon'), 'Expected Fluid Wagon coupled');
  assert.ok(
    (shuttle.schedule.interrupts?.length ?? 0) >= 1,
    'Expected Fuel-Low Interrupt attached'
  );

  // Live simulation probe (30s): train runs smoothly without no_path, loads live crude_oil at Fluid Load, and delivers it to Fluid Unload!
  let sawMovement = false;
  let sawCrudeInWagon = false;
  let sawCrudeUnloaded = false;
  const startPos = { x: shuttle.cars[0].lx, z: shuttle.cars[0].lz };
  const unloadTank = engine
    .getMachineListReadonly()
    .filter((m) => m.variantItemId === 'storage_tank')
    .sort((a, b) => b.gz - a.gz)[0];
  for (let i = 0; i < 300; i++) {
    engine.step(0.1);
    assert.notEqual(shuttle.state, 'no_path', `Fluid Shuttle hit no_path at tick ${i}`);
    const d = Math.hypot(shuttle.cars[0].lx - startPos.x, shuttle.cars[0].lz - startPos.z);
    if (d > 10) sawMovement = true;
    const fw = shuttle.cars.find((c) => c.kind === 'fluid_wagon');
    if (fw && fw.fluidId === 'crude_oil' && (fw.fluidAmount ?? 0) > 0) sawCrudeInWagon = true;
    const unloadSeg = unloadTank
      ? engine.fluidNetwork.getMachineBoxSegment(unloadTank.id, 0)
      : null;
    if (unloadSeg && unloadSeg.fluidId === 'crude_oil' && unloadSeg.amount > 0) {
      sawCrudeUnloaded = true;
    }
  }
  assert.equal(sawMovement, true, 'Expected Fluid Shuttle to depart and travel around the closed oval');
  assert.equal(sawCrudeInWagon, true, 'Expected Load Pump to transfer live crude_oil into the Fluid Wagon');
  assert.equal(sawCrudeUnloaded, true, 'Expected Unload Pump to deliver live crude_oil into the Unload Storage Tank');
});

test('Wave C: blueprints_planning paves Refined Concrete plaza, pastes centered twin strictly inside plaza, marks upgrades & supports clean undo', () => {
  const { engine } = createCapysEngineWithRailsAndVehicles();
  const h = createHeadlessHost();
  const runner = new CapytorioAdvancedTutorialRunner(engine, h.host, 'blueprints_planning');
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `blueprints_planning failed: ${snap.blockedReason}`);
  assert.equal(h.completedCount(), 1);
  assert.ok(engine.getPocketItemCount('cliff_explosives') >= 5, 'Expected Cliff Explosives stocked');

  // Verify EVERY machine placed by both stamps sits inside the Refined Concrete plaza!
  const machines = engine.getMachineListReadonly();
  assert.ok(machines.length >= 16, `Expected >= 16 machines across both stamps, got ${machines.length}`);
  for (const m of machines) {
    assert.equal(
      engine.getTileOverlayAt(m.gx, m.gz),
      'refined_concrete',
      `Stamp/twin machine ${m.variantItemId} at (${m.gx},${m.gz}) must sit strictly inside the Refined Concrete plaza`
    );
  }

  const markedEntities = machines.filter((m) => Boolean(m.markedUpgradeVariant));
  assert.ok(
    markedEntities.length >= 10,
    `Expected >= 10 entities marked for upgrade across both stamps, got ${markedEntities.length}`
  );
  assert.ok(
    markedEntities.some((m) => m.markedUpgradeVariant === 'fast_transport_belt'),
    'Expected Yellow belts marked for fast_transport_belt upgrade'
  );
  assert.ok(
    markedEntities.some((m) => m.markedUpgradeVariant === 'assembling_machine_2'),
    'Expected AM1 marked for assembling_machine_2 upgrade'
  );

  // Verify undoLastStep restores stepCursor cleanly (no cursor drift after trailing custom step!)
  assert.equal(runner.canUndoStep(), true);
  const undoRes = runner.undoLastStep();
  assert.equal(undoRes.ok, true);
  assert.equal(undoRes.changedCount, 1);
  assert.equal(runner.getStatus(), 'paused');
  runner.resume();
  for (let i = 0; i < 20 && runner.getStatus() === 'running'; i++) {
    runner.tick(0.1);
  }
  assert.equal(runner.getStatus(), 'completed', 'Resuming after undoLastStep must rebuild and complete cleanly');
});
