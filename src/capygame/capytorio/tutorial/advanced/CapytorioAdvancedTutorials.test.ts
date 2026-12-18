import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureCapytorioCatalogLoaded } from '../../core/CapytorioData';
import { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import { CapytorioRailNetwork } from '../../rail/CapytorioRailNetwork';
import { CapytorioVehicleSystem } from '../../rail/CapytorioVehicleSystem';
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

function createHeadlessHost(): StarterTutorialHost {
  return {
    getHeroLocalPos(out) {
      out.x = 0;
      out.z = 0;
    },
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
  const runner = new CapytorioAdvancedTutorialRunner(engine, createHeadlessHost(), 'circuits_lab');
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `circuits_lab failed: ${snap.blockedReason}`);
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
  assert.ok(snap.advanced && snap.advanced.badges.length >= 3);

  // Idempotent re-run adopts cleanly with zero duplicate machines
  const countBefore = engine.getMachineListReadonly().length;
  const adoptRunner = new CapytorioAdvancedTutorialRunner(engine, createHeadlessHost(), 'circuits_lab');
  const adoptSnap = adoptRunner.start();
  assert.equal(adoptSnap.status, 'completed');
  assert.equal(engine.getMachineListReadonly().length, countBefore);
});

test('Wave C: defense_vehicles builds Walls, Gates, Land Mines, all 5 Turret classes & spawns Car, Tank, and Capytron', () => {
  const { engine, vehicleSystem } = createCapysEngineWithRailsAndVehicles();
  const runner = new CapytorioAdvancedTutorialRunner(
    engine,
    createHeadlessHost(),
    'defense_vehicles'
  );
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `defense_vehicles failed: ${snap.blockedReason}`);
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

test('Wave C: quality_beacons installs Quality Module 2 upcycling loop, filtered Splitter & twin 2.0 Speed Beacons', () => {
  const { engine } = createCapysEngineWithRailsAndVehicles();
  const runner = new CapytorioAdvancedTutorialRunner(
    engine,
    createHeadlessHost(),
    'quality_beacons'
  );
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `quality_beacons failed: ${snap.blockedReason}`);
  const machines = engine.getMachineListReadonly();
  const beacons = machines.filter((m) => m.variantItemId === 'beacon');
  const recyclers = machines.filter((m) => m.variantItemId === 'recycler');
  const splitters = machines.filter((m) => m.type === 'splitter');
  assert.equal(beacons.length, 2, 'Expected 2 Speed Beacons');
  assert.equal(recyclers.length, 1, 'Expected 1 Quality Recycler');
  assert.ok(
    splitters.some((s) => s.splitterOutputPriority === 'left' || s.splitterFilterItem === 'electronic_circuit'),
    'Expected configured priority/filtered splitter'
  );
  assert.ok(
    (recyclers[0].modules ?? []).filter((mod) => mod === 'quality_module_2').length >= 4,
    'Expected 4x quality_module_2 in Recycler'
  );
  assert.ok(
    beacons.every((b) => (b.modules ?? []).filter((mod) => mod === 'speed_module_2').length >= 2),
    'Expected 2x speed_module_2 in each Beacon'
  );
});

test('Wave C: advanced_rail builds Elevated Rail overpass, Fluid Wagon shuttle, Chain/Rail signals, Train Group & Fuel-Low Interrupt', () => {
  const { engine, railNetwork, railHost } = createCapysEngineWithRailsAndVehicles();
  const runner = new CapytorioAdvancedTutorialRunner(
    engine,
    createHeadlessHost(),
    'advanced_rail',
    railHost
  );
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `advanced_rail failed: ${snap.blockedReason}`);
  const elevatedSegs = railNetwork.getAllSegments().filter((s) => s.elevated);
  assert.ok(elevatedSegs.length >= 4, `Expected >= 4 elevated rail spans, got ${elevatedSegs.length}`);
  assert.ok(railNetwork.getAllRamps().length >= 2, 'Expected >= 2 rail ramps');
  assert.ok(railNetwork.getAllSupports().length >= 2, 'Expected >= 2 rail supports');
  assert.ok(railNetwork.getAllSignals().some((s) => s.isChain), 'Expected Chain Signal guarding crossing');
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
});

test('Wave C: blueprints_planning paves Refined Concrete plaza, pastes Blueprint twin & marks upgrades via Upgrade Planner', () => {
  const { engine } = createCapysEngineWithRailsAndVehicles();
  const runner = new CapytorioAdvancedTutorialRunner(
    engine,
    createHeadlessHost(),
    'blueprints_planning'
  );
  runToCompletion(runner);

  const snap = runner.getSnapshot();
  assert.equal(snap.status, 'completed', `blueprints_planning failed: ${snap.blockedReason}`);
  assert.ok(engine.getPocketItemCount('cliff_explosives') >= 5, 'Expected Cliff Explosives stocked');
  const markedEntities = engine
    .getMachineListReadonly()
    .filter((m) => Boolean(m.markedUpgradeVariant));
  assert.ok(
    markedEntities.length >= 6,
    `Expected >= 6 entities marked for upgrade across both stamps, got ${markedEntities.length}`
  );
  assert.ok(
    markedEntities.some((m) => m.markedUpgradeVariant === 'fast_transport_belt'),
    'Expected Yellow belts marked for fast_transport_belt upgrade'
  );
  assert.ok(
    markedEntities.some((m) => m.markedUpgradeVariant === 'assembling_machine_2'),
    'Expected AM1 marked for assembling_machine_2 upgrade'
  );
});
