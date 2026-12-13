import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPYTORIO_ACCUMULATOR_CAPACITY_MJ,
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_STARTER_ITEMS,
  TECH_BY_ID,
  doesCapytorioMachineRequireElectricPower,
  formatCapytorioPowerMw,
  getCapytorioBaseFootprint,
  getCapytorioMachineBasePowerDemandMw,
  isCapytorioElectricPoleVariant,
} from '../core/CapytorioData.ts';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine.ts';
import { computePoleSupplyBounds } from './CapytorioElectricNetwork.ts';
import { sanitizeCapytorioStateShallow } from '../CapytorioStateGuard.ts';
import { computeFactorioSolarOutput01 } from '../../engine/gpu/FramePerformanceGovernor.ts';

test('Factorio 2.1.26 pole specs, 2x2 big electric pole footprint, supply bounds, and power techs', () => {
  assert.equal(isCapytorioElectricPoleVariant('small_electric_pole'), true);
  assert.equal(isCapytorioElectricPoleVariant('medium_electric_pole'), true);
  assert.equal(isCapytorioElectricPoleVariant('big_electric_pole'), true);
  assert.equal(isCapytorioElectricPoleVariant('substation'), true);
  assert.equal(isCapytorioElectricPoleVariant('iron_chest'), false);

  assert.deepEqual(getCapytorioBaseFootprint('chest', 'small_electric_pole'), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'medium_electric_pole'), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'big_electric_pole'), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'substation'), { width: 2, height: 2 });

  const b = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0, cx: 0, cz: 0 };
  computePoleSupplyBounds(10, 10, 1, 1, CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.supplyAreaDistance, b);
  assert.equal(b.maxGx - b.minGx + 1, 5, 'Small electric pole must cover 5x5 tiles');
  assert.equal(b.maxGz - b.minGz + 1, 5);

  computePoleSupplyBounds(10, 10, 1, 1, CAPYTORIO_ELECTRIC_POLE_SPECS.medium_electric_pole.supplyAreaDistance, b);
  assert.equal(b.maxGx - b.minGx + 1, 7, 'Medium electric pole must cover 7x7 tiles');

  computePoleSupplyBounds(10, 10, 2, 2, CAPYTORIO_ELECTRIC_POLE_SPECS.big_electric_pole.supplyAreaDistance, b);
  assert.equal(b.maxGx - b.minGx + 1, 4, 'Big electric pole must cover 4x4 tiles');

  computePoleSupplyBounds(10, 10, 2, 2, CAPYTORIO_ELECTRIC_POLE_SPECS.substation.supplyAreaDistance, b);
  assert.equal(b.maxGx - b.minGx + 1, 18, 'Substation must cover 18x18 tiles');

  assert.ok((CAPYTORIO_LANDING_PAD_STARTER_ITEMS.small_electric_pole ?? 0) >= 24);
  assert.ok(TECH_BY_ID.has('electric_energy_distribution_2'), 'Must include electric-energy-distribution-2 tech');
  assert.ok(TECH_BY_ID.has('electric_energy_accumulators'), 'Must include electric-energy-accumulators tech');
  assert.equal(formatCapytorioPowerMw(0.09), '90 kW');
  assert.equal(formatCapytorioPowerMw(0.9), '900 kW');
  assert.equal(formatCapytorioPowerMw(40), '40.0 MW');
});

function givePocketItems(engine: CapytorioFactoryEngine, items: Record<string, number>): void {
  const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
  for (const [k, v] of Object.entries(items)) {
    pocket[k] = (pocket[k] ?? 0) + v;
  }
}

test('UFO Landing Pad acts as 18x18 built-in Substation hub; distant machines halt with No Power until wired by poles', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    electric_furnace: 10,
    stone_furnace: 4,
    small_electric_pole: 20,
  });

  // 1. Electric furnace inside UFO Landing Pad 18x18 supply zone (at x=5, z=0) runs at 100% power
  const nearRes = engine.placeMachine('electric_furnace', 5, 0, 2);
  assert.equal(nearRes.ok, true);
  const nearFurnace = nearRes.machine!;
  nearFurnace.inputBuffer.iron_ore = 4;

  // 2. Electric furnace far outside UFO supply zone (at x=24, z=0) halts with No Power
  const farRes = engine.placeMachine('electric_furnace', 24, 0, 2);
  assert.equal(farRes.ok, true);
  const farFurnace = farRes.machine!;
  farFurnace.inputBuffer.iron_ore = 4;

  // 3. Burner Stone furnace far outside pole coverage (at x=28, z=0) still smelts with zero electricity (using coal fuel)
  const stoneRes = engine.placeMachine('stone_furnace', 28, 0, 2);
  assert.equal(stoneRes.ok, true);
  const stoneFurnace = stoneRes.machine!;
  stoneFurnace.inputBuffer.iron_ore = 4;
  stoneFurnace.inputBuffer.coal = 4;

  for (let i = 0; i < 40; i++) engine.step(0.1);
  assert.ok((nearFurnace.outputBuffer.iron_plate ?? 0) >= 1, 'Near electric furnace inside UFO hub must smelt');
  assert.equal(farFurnace.outputBuffer.iron_plate ?? 0, 0, 'Unpowered distant electric furnace must halt');
  assert.equal(farFurnace.craftProgress, 0);
  assert.equal(engine.inspectTileSnapshot(24, 0).machine?.status, 'No Power');
  assert.ok(engine.unpoweredMachineCount >= 1);
  assert.ok((stoneFurnace.outputBuffer.iron_plate ?? 0) >= 1, 'Burner stone furnace must smelt without electric power');

  // 4. Wire Small electric poles from UFO hub (18-tile reach) to the distant furnace at (24, 0)
  assert.equal(engine.placeMachine('small_electric_pole', 16, 0, 0).ok, true);
  assert.equal(engine.placeMachine('small_electric_pole', 22, 0, 0).ok, true);
  assert.ok(engine.electricNetwork.wires.length >= 2, 'Poles must auto-wire to UFO hub and each other');

  for (let i = 0; i < 40; i++) engine.step(0.1);
  assert.ok((farFurnace.outputBuffer.iron_plate ?? 0) >= 1, 'Distant electric furnace must smelt once wired');
  assert.equal(engine.unpoweredMachineCount, 0);

  const netSnap = engine.getElectricNetworkSnapshot(1);
  assert.ok(netSnap !== null);
  assert.equal(netSnap!.hasLandingPad, true);
  assert.equal(netSnap!.poleCount, 2);
  assert.equal(netSnap!.satisfaction01, 1);
  assert.ok(netSnap!.producers.some((p) => p.variantId === 'landing_pad'));
  assert.ok(netSnap!.consumers.some((c) => c.variantId === 'electric_furnace'));
});

test('Factorio 7-minute Solar day/night curve and Accumulator 5 MJ charge/discharge on isolated network', () => {
  // Verify Factorio 2.1.26 solar curve at exact cycle phases
  assert.equal(computeFactorioSolarOutput01(12.0), 1.0, 'Noon must be 100% solar');
  assert.ok(Math.abs(computeFactorioSolarOutput01(20.4) - 0.5) < 0.01, 'Mid-Dusk (20:24) must be 50% solar');
  assert.equal(computeFactorioSolarOutput01(23.5), 0.0, 'Night must be 0% solar');
  assert.ok(Math.abs(computeFactorioSolarOutput01(3.6) - 0.5) < 0.01, 'Mid-Dawn (03:36) must be 50% solar');

  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    substation: 2,
    solar_panel: 10,
    accumulator: 2,
    assembling_machine_1: 2,
  });

  // Build isolated network #2 far from UFO Landing Pad (at x=60, z=0)
  const sub = engine.placeMachine('substation', 60, 0, 0);
  assert.equal(sub.ok, true);
  const subId = sub.machine!.id;

  // 4 Solar panels = 240 kW daytime peak; 1 Accumulator = 5 MJ / 300 kW; 1 Assembler = 75 kW load
  assert.equal(engine.placeMachine('solar_panel', 54, 0, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 54, 3, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 54, -3, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 57, 3, 0).ok, true);
  const accRes = engine.placeMachine('accumulator', 63, 0, 0);
  assert.equal(accRes.ok, true);
  const asmRes = engine.placeMachine('assembling_machine_1', 63, 3, 0, 'iron_gear_wheel');
  assert.equal(asmRes.ok, true);
  asmRes.machine!.inputBuffer.iron_plate = 20;

  // Daylight: 240 kW solar covers 75 kW assembler + charges accumulator at 165 kW surplus
  engine.solarOutput01 = 1.0;
  for (let i = 0; i < 40; i++) engine.step(0.1); // 4 seconds -> ~0.66 MJ charged
  const netId = engine.electricNetwork.getNodeById(subId)!.networkId;
  assert.ok(netId > 1, 'Isolated substation at x=60 must form its own electric network');
  const dayCharge = accRes.machine!.accumulatorEnergyMj ?? 0;
  assert.ok(dayCharge > 0.5 && dayCharge <= CAPYTORIO_ACCUMULATOR_CAPACITY_MJ, `Accumulator must charge from solar surplus, got ${dayCharge}`);

  // Night: 0% solar -> Accumulator seamlessly discharges to keep assembler at 100% satisfaction
  engine.solarOutput01 = 0.0;
  const gearsBeforeNight = asmRes.machine!.outputBuffer.iron_gear_wheel ?? 0;
  for (let i = 0; i < 20; i++) engine.step(0.1);
  const nightCharge = accRes.machine!.accumulatorEnergyMj ?? 0;
  assert.ok(nightCharge < dayCharge, 'Accumulator must discharge during night');
  assert.equal(asmRes.machine!.powerSatisfaction01, 1, 'Assembler must stay 100% satisfied via accumulator at night');
  assert.ok((asmRes.machine!.outputBuffer.iron_gear_wheel ?? 0) > gearsBeforeNight, 'Assembler must continue crafting at night on accumulator power');

  // Verify Envelope v1 save round-trip preserves accumulatorEnergyMj and rejects legacy v4/v5/v6/v7 saves
  const serialized = engine.serialize();
  assert.equal(serialized.format, 'capytorio-save-envelope');
  assert.equal(serialized.schemaVersion, 2);
  const accSaved = serialized.surfaces.capys_world.machines.find((m) => m.variantItemId === 'accumulator');
  assert.ok(accSaved && (accSaved.accumulatorEnergyMj ?? 0) > 0, 'Serialized Envelope v1 state must persist accumulatorEnergyMj');

  const legacyV7 = { version: 7, machines: serialized.surfaces.capys_world.machines, pocketItems: {}, unlockedTechs: [] };
  assert.equal(sanitizeCapytorioStateShallow(legacyV7), undefined, 'Shallow guard must reject legacy v7 saves');
  const legacyV6 = { ...legacyV7, version: 6 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV6), undefined, 'Shallow guard must reject legacy v6 saves');
  const legacyV5 = { ...legacyV7, version: 5 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV5), undefined, 'Shallow guard must reject legacy v5 saves');
  const legacyV4 = { ...legacyV7, version: 4 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV4), undefined, 'Shallow guard must reject legacy v4 saves');
});

test('Smart electric pole drag auto-spaces poles at max wire reach and drops poles to cover unpowered machines', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    small_electric_pole: 20,
    electric_furnace: 2,
  });

  // Place an unpowered electric furnace at (13, 2)
  assert.equal(engine.placeMachine('electric_furnace', 13, 2, 2).ok, true);
  engine.step(0.05);
  assert.equal(engine.unpoweredMachineCount, 1);

  // Drag Small electric pole east from (8, 0) to (26, 0)
  const session = engine.createSmartPoleDragSession('small_electric_pole', 8, 0);
  assert.ok(session !== null);
  assert.equal(session!.placedCount, 1, 'Drag start must place initial pole at (8, 0)');

  const res = engine.stepSmartPoleDrag(session!, 26, 0);
  assert.equal(res.changed, true);
  assert.ok(session!.placedCount >= 3 && session!.placedCount <= 5, `Expected auto-spaced chain of 3..5 poles across 18 tiles, got ${session!.placedCount}`);

  engine.step(0.05);
  assert.equal(engine.unpoweredMachineCount, 0, 'Auto-spaced pole drag must cover passed unpowered electric furnace');
  assert.equal(engine.electricNetwork.networks.length, 1, 'All auto-spaced poles must remain connected in a single network');
});

test('Landing Pad supplies 40 MW strictly while UFO is docked on it and drops to 0 MW when UFO takes off', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    assembling_machine_1: 1,
    solar_panel: 4,
  });

  // Place an assembler inside the Landing Pad Substation supply zone
  assert.equal(engine.placeMachine('assembling_machine_1', 4, 0, 0).ok, true);
  engine.ufoDockedOnLandingPad = true;
  engine.step(0.05);

  const dockedSnap = engine.getElectricNetworkSnapshot(1);
  assert.ok(dockedSnap);
  assert.equal(dockedSnap.landingPadSupplyMw, 40, 'Docked UFO supplies 40 MW via Landing Pad');
  assert.equal(dockedSnap.satisfaction01, 1, 'Base assembler is 100% powered while UFO is docked');
  const dockedInspect = engine.inspectTileSnapshot(0, 0);
  assert.equal(dockedInspect.landingPad?.powerSupplyMw, 40);

  // Player boards UFO and takes off -> Landing Pad drops to 0 MW
  engine.ufoDockedOnLandingPad = false;
  engine.step(0.05);

  const awaySnap = engine.getElectricNetworkSnapshot(1);
  assert.ok(awaySnap);
  assert.equal(awaySnap.landingPadSupplyMw, 0, 'Landing Pad supplies 0 MW after UFO takes off');
  assert.equal(awaySnap.satisfaction01, 0, 'Without other generators, base loses power when UFO leaves');
  const awayInspect = engine.inspectTileSnapshot(0, 0);
  assert.equal(awayInspect.landingPad?.powerSupplyMw, 0);

  // Adding Solar panels (or Coal Steam engines) on the same grid keeps the factory running while UFO is away!
  assert.equal(engine.placeMachine('solar_panel', -6, 0, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', -6, 4, 0).ok, true);
  engine.step(0.05);
  const backupSnap = engine.getElectricNetworkSnapshot(1);
  assert.ok(backupSnap);
  assert.equal(backupSnap.landingPadSupplyMw, 0);
  assert.equal(backupSnap.satisfaction01, 1, 'Connected Solar/Coal generators keep base powered while UFO is away');

  // Landing back on the Landing Pad immediately restores 40 MW reactor power
  engine.ufoDockedOnLandingPad = true;
  engine.step(0.05);
  assert.equal(engine.getElectricNetworkSnapshot(1)?.landingPadSupplyMw, 40);
});

test('Smart substation drag auto-spaces at exact 18-tile grid intervals, respects anchor pole reach, and covers uncovered turbines cleanly', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    substation: 10,
    small_electric_pole: 2,
    steam_turbine: 2,
  });

  // 1. Drag Substation east across 40 clear tiles starting at (20, 0) -> exact 18-tile intervals: (20, 0), (38, 0), (56, 0)
  const subSession = engine.createSmartPoleDragSession('substation', 20, 0);
  assert.ok(subSession !== null);
  assert.equal(subSession!.placedCount, 1);

  const subRes = engine.stepSmartPoleDrag(subSession!, 60, 0);
  assert.equal(subRes.changed, true);
  assert.equal(subSession!.placedCount, 3, '40-tile substation drag must place exactly 3 substations at 18-tile intervals');
  assert.ok(engine.getMachineAt(20, 0)?.variantItemId === 'substation');
  assert.ok(engine.getMachineAt(38, 0)?.variantItemId === 'substation', 'Second substation placed at exact +18 tile grid');
  assert.ok(engine.getMachineAt(56, 0)?.variantItemId === 'substation', 'Third substation placed at exact +36 tile grid');

  engine.step(0.05);
  const sub20 = engine.getMachineAt(20, 0)!;
  const sub38 = engine.getMachineAt(38, 0)!;
  const sub56 = engine.getMachineAt(56, 0)!;
  assert.equal(sub20.powerNetworkId, sub38.powerNetworkId, 'Substations 18 tiles apart must stay wired');
  assert.equal(sub38.powerNetworkId, sub56.powerNetworkId, 'All dragged substations must share one electric network');

  // 2. Starting a Substation drag off a Small Electric Pole (maxWireDistance = 7.5) keeps the first hop wired (<= 7.5 tiles),
  //    then switches to full 18-tile substation spacing for subsequent hops.
  assert.equal(engine.placeMachine('small_electric_pole', 20, 30, 0).ok, true);
  engine.step(0.05);
  const poleId = engine.getMachineAt(20, 30)!.id;
  const mixedSession = engine.createSmartPoleDragSession('substation', 20, 30);
  assert.ok(mixedSession !== null);
  assert.equal(mixedSession!.placedCount, 0, 'Adopted existing small pole as anchor');

  engine.stepSmartPoleDrag(mixedSession!, 50, 30);
  engine.step(0.05);
  assert.ok(mixedSession!.placedCount >= 2, 'Dragging substation from small pole places connected substation chain');
  const poleWired = engine.electricNetwork.wires.some(
    (w) => w.nodeAId === poleId || w.nodeBId === poleId
  );
  assert.equal(poleWired, true, 'First dragged substation must remain wired to starting small pole');
});

test('Single-pass electric consumer category cache and cached neighbor wake list stay exact across power changes and topology edits', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Substation + solar panels powering diverse consumer categories: drill, assembler, beacon, beeport, turret, inserter
  assert.equal(engine.placeMachine('substation', 0, 0, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', -6, 0, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', -6, 4, 0).ok, true);
  assert.equal(engine.placeMachine('electric_mining_drill', 3, -3, 0).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 3, 2, 0).ok, true);
  assert.equal(engine.placeMachine('beacon', 7, 2, 0).ok, true);
  assert.equal(engine.placeMachine('beeport', -3, 5, 0).ok, true);
  assert.equal(engine.placeMachine('laser_turret', 6, -4, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', 2, 2, 1).ok, true);

  engine.step(0.05);
  const net = engine.electricNetwork.networks[0];
  assert.ok(net, 'Electric network must exist');
  const snap = engine.getElectricNetworkSnapshot(net.networkId);
  assert.ok(snap, 'Electric network snapshot must exist');

  // Single-pass telemetryScratch.consumerMw[0..5] sum must match total satisfied demand
  const consCats = engine.electricNetwork.getLastTelemetryScratch().consumerMw;
  const catSumMw =
    consCats[0] + consCats[1] + consCats[2] + consCats[3] + consCats[4] + consCats[5];
  const expectedSatisfiedMw = snap.totalDemandMw * snap.satisfaction01;
  assert.ok(snap.totalDemandMw > 0.5, `Diverse factory must draw >0.5 MW (got ${snap.totalDemandMw.toFixed(3)})`);
  assert.ok(
    Math.abs(catSumMw - expectedSatisfiedMw) < 1e-4,
    `Category breakdown sum (${catSumMw.toFixed(5)} MW) must match demand*satisfaction (${expectedSatisfiedMw.toFixed(5)} MW)`
  );
  let activeCatCount = 0;
  for (let c = 0; c < 6; c++) {
    if (consCats[c] > 0) activeCatCount++;
  }
  assert.ok(
    activeCatCount >= 5,
    `Expected at least 5 active electric consumer categories in telemetryScratch, got ${activeCatCount}`
  );

  // Verify cached neighbor wake wakes a sleeping inserter when a neighboring chest receives items, and refreshes after topology edits
  const chest = engine.placeMachine('steel_chest', 12, 0, 0).machine!;
  const ins = engine.placeMachine('inserter', 13, 0, 1).machine!;
  const outChest = engine.placeMachine('steel_chest', 14, 0, 0).machine!;
  assert.equal(engine.placeMachine('substation', 13, 3, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 16, 3, 0).ok, true);

  // Let inserter fall asleep with empty chest
  for (let i = 0; i < 90; i++) engine.step(0.05);
  assert.equal(ins._simAwake, false, 'Idle inserter next to empty chest should fall asleep');

  // Feed chest and wake via engine.wakeMachineAndNeighbors -> sleeping inserter must wake and move items
  chest.outputBuffer.iron_plate = 5;
  engine.wakeMachineAndNeighbors(chest);
  assert.equal(ins._simAwake, true, 'Cached neighbor wake must wake adjacent sleeping inserter');
  for (let i = 0; i < 40; i++) engine.step(0.05);
  assert.ok((outChest.outputBuffer.iron_plate ?? 0) > 0, 'Woken inserter must transfer items to output chest');

  // Demolish old inserter and place a fresh one at (13, 0) -> topology bump must invalidate chest's cached neighbor list
  assert.ok(engine.demolishAt(13, 0) !== null, 'Demolish old inserter must succeed');
  const ins2 = engine.placeMachine('inserter', 13, 0, 1).machine!;
  chest.outputBuffer.iron_plate = 0;
  for (let i = 0; i < 90; i++) engine.step(0.05);
  assert.equal(ins2._simAwake, false, 'Replacement inserter should sleep when idle');

  chest.outputBuffer.iron_plate = 3;
  engine.wakeMachineAndNeighbors(chest);
  assert.equal(ins2._simAwake, true, 'Topology-invalidated cached neighbor wake must wake replacement inserter');
});

test('Per-machine _cachedBasePowerMw and _cachedRequiresElectric stay exact across placement, variant upgrades, and Space Platform hull', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('assembling_machine_1', 2);
  engine.addPocketItem('stone_furnace', 1);
  engine.addPocketItem('solar_panel', 4);
  engine.addPocketItem('small_electric_pole', 2);

  const asm = engine.placeMachine('assembling_machine_1', 4, 4, 0).machine!;
  const stone = engine.placeMachine('stone_furnace', 8, 4, 0).machine!;
  assert.equal(engine.placeMachine('small_electric_pole', 7, 4, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 7, 7, 0).ok, true);
  engine.step(1 / 60);

  assert.equal(asm._cachedBasePowerMw, 0.075, 'Assembling machine 1 base demand cached at 75 kW');
  assert.equal(asm._cachedRequiresElectric, true);
  assert.equal(stone._cachedBasePowerMw, 0, 'Burner stone furnace base electric demand cached at 0 MW');
  assert.equal(stone._cachedRequiresElectric, false);

  // In-place variant upgrade must self-invalidate cached power demand immediately even before next ensureMachineList
  asm.variantItemId = 'assembling_machine_3';
  assert.equal(
    getCapytorioMachineBasePowerDemandMw(asm),
    0.375,
    'Upgraded assembling_machine_3 must immediately report 0.375 MW without stale cache hit'
  );
  assert.equal(doesCapytorioMachineRequireElectricPower(asm), true);

  // Switching to burner variant self-invalidates requiresElectric immediately
  asm.variantItemId = 'burner_inserter';
  assert.equal(getCapytorioMachineBasePowerDemandMw(asm), 0);
  assert.equal(doesCapytorioMachineRequireElectricPower(asm), false);
});

test('PR 1.4: Persistent copper wires & two-terminal power switches isolate close poles (3 tiles apart) and distinguish connectors 5 vs 6 (L-2, L-19)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Place two poles only 3 tiles apart (well inside 7.5m small pole auto-wire reach!)
  const pA = engine.placeMachine('small_electric_pole', 20, 0, 0).machine!;
  const pB = engine.placeMachine('small_electric_pole', 23, 0, 0).machine!;
  const pA2 = engine.placeMachine('small_electric_pole', 20, 3, 0).machine!;
  const sw = engine.placeMachine('power_switch', 21, -3, 0).machine!;
  engine.step(0.05);

  // Initially pA and pB auto-wired on placement, and pA2 auto-wired to pA (and possibly pB)
  assert.equal(pA.powerNetworkId, pB.powerNetworkId, 'Placement-time auto-wire connects pA and pB');

  // Manually cut copper wires between pA/pA2 and pB -> cut MUST persist across step() and save/reload!
  engine.disconnectCircuitWireAt(20, 0, 23, 0, 'copper');
  engine.disconnectCircuitWireAt(20, 3, 23, 0, 'copper');
  engine.step(0.05);
  assert.notEqual(
    pA.powerNetworkId,
    pB.powerNetworkId,
    'Manually cut copper wire between poles 3 tiles apart must stay cut after rebuild'
  );

  // Wire pA and pA2 to SAME terminal (left = connector 5), and pB to OPPOSITE terminal (right = connector 6)
  engine.disconnectCircuitWireAt(20, 0, 20, 3, 'copper');
  assert.equal(engine.connectCircuitWireAt(20, 0, 21, -3, 'copper', 5, 5), true);
  assert.equal(engine.connectCircuitWireAt(20, 3, 21, -3, 'copper', 5, 5), true);
  assert.equal(engine.connectCircuitWireAt(23, 0, 21, -3, 'copper', 5, 6), true);

  // Open the power switch -> pA & pA2 (both on connector 5) MUST remain connected, while pB (connector 6) MUST be isolated!
  assert.equal(engine.togglePowerSwitchAt(21, -3), false);
  engine.step(0.05);
  assert.equal(
    pA.powerNetworkId,
    pA2.powerNetworkId,
    'Two poles wired to the same power switch terminal (5) must stay connected when switch is open'
  );
  assert.notEqual(
    pA.powerNetworkId,
    pB.powerNetworkId,
    'Poles only 3 tiles apart wired to opposite switch terminals (5 vs 6) must be isolated when switch is open'
  );

  // Save Envelope v2 round-trip must preserve the cut wire and open-switch isolation
  const reloaded = new CapytorioFactoryEngine(engine.serialize());
  reloaded.step(0.05);
  const rA = reloaded.getMachineAt(20, 0)!;
  const rA2 = reloaded.getMachineAt(20, 3)!;
  const rB = reloaded.getMachineAt(23, 0)!;
  assert.equal(rA.powerNetworkId, rA2.powerNetworkId, 'Same-side switch terminal connection survives save/load');
  assert.notEqual(rA.powerNetworkId, rB.powerNetworkId, 'Cut copper wire & open switch isolation survive save/load');

  // Closing switch bridges pA/pA2 and pB into one network
  assert.equal(reloaded.togglePowerSwitchAt(21, -3), true);
  reloaded.step(0.05);
  assert.equal(rA.powerNetworkId, rB.powerNetworkId, 'Closed power switch bridges connectors 5 and 6');
});

test('PR 1.4: Open Power Switch right-terminal copper wire gets right terminal networkId and legacy snapshots backfill copper wires', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  const pL = engine.placeMachine('small_electric_pole', 30, 0, 0).machine!;
  const pR = engine.placeMachine('small_electric_pole', 36, 0, 0).machine!;
  const sw = engine.placeMachine('power_switch', 32, -2, 0).machine!;
  engine.disconnectCircuitWireAt(30, 0, 36, 0, 'copper');
  // Connect FROM switch (nodeAId = sw.id) to pR on connector 6 (right terminal) and to pL on connector 5 (left terminal)
  assert.equal(engine.connectCircuitWireAt(32, -2, 30, 0, 'copper', 5, 5), true);
  assert.equal(engine.connectCircuitWireAt(32, -2, 36, 0, 'copper', 6, 5), true);
  assert.equal(engine.togglePowerSwitchAt(32, -2), false); // open
  engine.step(0.05);

  assert.notEqual(pL.powerNetworkId, pR.powerNetworkId);
  const rightWire = engine.electricNetwork.wires.find(
    (w) => (w.nodeAId === sw.id && w.nodeBId === pR.id) || (w.nodeAId === pR.id && w.nodeBId === sw.id)
  );
  assert.ok(rightWire, 'Expected rendered copper wire between switch right terminal and pR');
  assert.equal(
    rightWire!.networkId,
    pR.powerNetworkId,
    'Wire attached to Power Switch connector 6 (right terminal) must report right terminal networkId when open'
  );

  // Legacy pre-v1.122.3 save (copperWiresPersistent absent, zero copper wires) MUST backfill pole copper wires
  const saved = engine.serialize();
  const legacySave = structuredClone(saved);
  delete legacySave.surfaces.capys_world.copperWiresPersistent;
  legacySave.surfaces.capys_world.circuitWires = [];
  const legacyLoaded = new CapytorioFactoryEngine(legacySave);
  legacyLoaded.step(0.05);
  assert.equal(
    legacyLoaded.getMachineAt(30, 0)!.powerNetworkId,
    legacyLoaded.getMachineAt(36, 0)!.powerNetworkId,
    'Legacy save without copperWiresPersistent must backfill nearby pole copper wires'
  );

  // Modern v1.122.3+ save with copperWiresPersistent: true and 0 copper wires MUST preserve intentional 0-wire cut state
  const modernZeroWires = structuredClone(saved);
  modernZeroWires.surfaces.capys_world.copperWiresPersistent = true;
  modernZeroWires.surfaces.capys_world.circuitWires = [];
  const modernLoaded = new CapytorioFactoryEngine(modernZeroWires);
  modernLoaded.step(0.05);
  assert.notEqual(
    modernLoaded.getMachineAt(30, 0)!.powerNetworkId,
    modernLoaded.getMachineAt(36, 0)!.powerNetworkId,
    'v1.122.3+ save with copperWiresPersistent=true and empty wires must stay disconnected'
  );
});

test('PR 2.1: Spatial-hash electric coverage matches exact supply bounds across negative/positive cells and prefers Landing Pad network (L-10)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Negative-cell isolated pole cluster (-34, -20)
  const negPole = engine.placeMachine('medium_electric_pole', -34, -20, 0).machine!;
  const negAsm = engine.placeMachine('assembling_machine_1', -32, -20, 0).machine!;
  // Overlapping zone: machine at (8, 0) is covered by Landing Pad (net 1: [-9..9]) AND an isolated pole at (12, 0) (net > 1)
  const isoPole = engine.placeMachine('medium_electric_pole', 12, 0, 0).machine!;
  engine.disconnectCircuitWireAt(12, 0, 0, 0, 'copper');
  const overlapAsm = engine.placeMachine('assembling_machine_1', 8, 0, 0).machine!;
  // Out-of-range machine in far positive cell
  const farAsm = engine.placeMachine('assembling_machine_1', 64, 64, 0).machine!;
  engine.step(0.05);

  assert.ok(negPole.powerNetworkId && negPole.powerNetworkId > 1);
  assert.equal(negAsm.powerNetworkId, negPole.powerNetworkId, 'Negative-cell machine must match negative-cell pole');
  assert.notEqual(isoPole.powerNetworkId, 1, 'Disconnected pole at (12, 0) must be on its own network');
  assert.equal(overlapAsm.powerNetworkId, 1, 'Machine covered by Landing Pad and isolated pole must prefer network 1');
  assert.equal(farAsm.powerNetworkId, 0, 'Uncovered far machine must report powerNetworkId = 0');
});
