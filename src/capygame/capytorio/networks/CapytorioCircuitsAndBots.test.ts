import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAPYTORIO_ITEM_CATALOG,
  getCapytorioItemMeta,
  getCapytorioItemRocketCapacity,
} from '../core/CapytorioData';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  ARMOR_GRID_DIMENSIONS,
  EQUIPMENT_ITEM_SPECS,
  stepPersonalEquipmentGrid,
  type PersonalEquipmentGridEffects,
  type PersonalEquipmentGridState,
} from './CapytorioBotNetwork';

test('Circuit Network: Free Red/Green wires, 1-tick Int32 Combinators, Radar bus, Lamp RGB & Enable gating', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('constant_combinator', 3);
  engine.addPocketItem('arithmetic_combinator', 2);
  engine.addPocketItem('decider_combinator', 2);
  engine.addPocketItem('selector_combinator', 2);
  engine.addPocketItem('small_lamp', 2);
  engine.addPocketItem('radar', 2);
  engine.addPocketItem('inserter', 2);

  // Place Constant Combinator (1x1) -> Arithmetic Combinator (2x1 East) -> Decider Combinator (2x1 East) -> Small Lamp (1x1)
  const cRes = engine.placeMachine('constant_combinator', 3, 0, 1);
  const aRes = engine.placeMachine('arithmetic_combinator', 5, 0, 1);
  const dRes = engine.placeMachine('decider_combinator', 8, 0, 1);
  const lRes = engine.placeMachine('small_lamp', 11, 0, 1);
  assert.ok(cRes.ok && aRes.ok && dRes.ok && lRes.ok);

  engine.setMachineCircuitConfigAt(3, 0, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'iron_plate', count: 10 },
        { signal: 'signal_red', count: 1 },
      ],
    },
  });
  engine.setMachineCircuitConfigAt(5, 0, {
    arithmeticConfig: {
      leftSignal: 'iron_plate',
      operation: '*',
      rightConstant: 3,
      outputSignal: 'copper_plate',
    },
  });
  engine.setMachineCircuitConfigAt(8, 0, {
    deciderConfig: {
      conditions: [{ leftSignal: 'copper_plate', comparator: '>=', rightConstant: 30 }],
      outputs: [{ signal: 'signal_green', copyCountFromInput: false }],
    },
  });
  engine.setMachineCircuitConfigAt(11, 0, {
    circuitBehavior: {
      enableDisable: true,
      condition: { leftSignal: 'signal_green', comparator: '>', rightConstant: 0 },
      lampUseColors: true,
    },
  });

  // Connect free Red/Green wires
  assert.ok(engine.connectCircuitWireAt(3, 0, 5, 0, 'red'));
  assert.ok(engine.connectCircuitWireAt(5, 0, 8, 0, 'green'));
  assert.ok(engine.connectCircuitWireAt(8, 0, 11, 0, 'green'));

  // Step 4 ticks to propagate 1-tick double-buffered latency through the chain
  for (let i = 0; i < 4; i++) engine.step(0.05);

  const lampSignals = engine.circuitNetwork.getSignalsForMachine(lRes.machine!.id);
  assert.equal(lampSignals.get('signal_green'), 1);
  assert.equal(lRes.machine!.circuitEnabled, true);
  assert.equal(lRes.machine!.lampColorHex, 0x22c55e);

  // Selector combinator: stack_size mode for iron_plate -> 100
  const selRes = engine.placeMachine('selector_combinator', 3, 3, 1);
  assert.ok(selRes.ok && selRes.machine);
  engine.setMachineCircuitConfigAt(3, 3, {
    selectorConfig: { mode: 'stack_size' },
  });
  assert.ok(engine.connectCircuitWireAt(3, 0, 3, 3, 'red'));
  for (let i = 0; i < 3; i++) engine.step(0.05);
  const selOut = engine.circuitNetwork.getSignalsForMachine(selRes.machine.id);
  assert.ok((selOut.get('iron_plate') ?? 0) >= 100);

  // Wireless Radar per-surface circuit bus (both powered inside Landing Pad 18x18 zone, > 15 tiles apart so no wire link)
  const r1 = engine.placeMachine('radar', -6, -6, 0);
  const r2 = engine.placeMachine('radar', 6, 5, 0);
  assert.ok(r1.ok && r2.ok);
  assert.ok(engine.connectCircuitWireAt(3, 0, -6, -6, 'red'));
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.ok(
    (engine.circuitNetwork.getSignalsForMachine(r2.machine!.id).get('iron_plate') ?? 0) >= 10,
    'Distant powered Radar should receive surface-wide wireless circuit signals'
  );

  // Save/hydrate roundtrip preserves circuitWires with remapped machine IDs
  const saved = engine.serialize();
  assert.ok((saved.surfaces.capys_world.circuitWires?.length ?? 0) >= 4);
  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(restored.circuitNetwork.wires.length, saved.surfaces.capys_world.circuitWires!.length);
  for (let i = 0; i < 4; i++) restored.step(0.05);
  const restoredLamp = restored.getMachineAt(11, 0);
  assert.ok(restoredLamp);
  assert.equal(restoredLamp.circuitEnabled, true);
});

test('Bot Network: Beeport logistics priority, Construction repair, Upgrade & Deconstruction planners', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('beeport', 2);
  engine.addPocketItem('forager_bee', 10);
  engine.addPocketItem('worker_bee', 10);
  engine.addPocketItem('active_provider_chest', 2);
  engine.addPocketItem('requester_chest', 2);
  engine.addPocketItem('transport_belt', 4);
  engine.addPocketItem('fast_transport_belt', 4);
  engine.addPocketItem('burner_mining_drill', 2);

  // Place 4x4 Beeport at (2, -8) (occupies x=2..5, z=-8..-5) near powered Landing Pad hub
  const roboRes = engine.placeMachine('beeport', 2, -8, 0);
  assert.ok(roboRes.ok && roboRes.machine);
  roboRes.machine.inputBuffer.forager_bee = 4;
  roboRes.machine.inputBuffer.worker_bee = 4;

  // Place Active Provider Chest (with iron_plate) and Requester Chest (requesting 10 iron_plate)
  const provRes = engine.placeMachine('active_provider_chest', 2, -2, 0);
  const reqRes = engine.placeMachine('requester_chest', 6, -2, 0);
  assert.ok(provRes.ok && reqRes.ok && provRes.machine && reqRes.machine);
  provRes.machine.outputBuffer.iron_plate = 20;
  engine.setLogisticChestConfigAt(6, -2, {
    requests: [{ item: 'iron_plate', count: 10 }],
  });

  // Place a yellow transport belt at (4, -3) and mark it for upgrade to fast_transport_belt
  const beltRes = engine.placeMachine('transport_belt', 4, -3, 1);
  assert.ok(beltRes.ok && beltRes.machine);
  const markedUpgrades = engine.applyUpgradePlanner(3, -4, 5, -2, [
    { fromVariant: 'transport_belt', toVariant: 'fast_transport_belt' },
  ]);
  assert.equal(markedUpgrades, 1);

  // Find a solid ore tile within the beeport's 110x110 construction zone, place a drill, mark depleted,
  // and verify Factorio 2.1.26 depletedMinersOnly deconstruction filter removes it via construction bots.
  let oreGx = 0;
  let oreGz = 0;
  let foundOre = false;
  for (let r = 4; r <= 48 && !foundOre; r++) {
    for (let gx = -r; gx <= r && !foundOre; gx++) {
      for (let gz = -r; gz <= r && !foundOre; gz++) {
        const res = engine.getResourceAt(gx, gz);
        if (res && res.resource !== 'crude_oil' && res.resource !== 'uranium_ore') {
          const placed = engine.placeMachine('burner_mining_drill', gx, gz, 1);
          if (placed.ok && placed.machine) {
            oreGx = gx;
            oreGz = gz;
            placed.machine.depleted = true;
            foundOre = true;
          }
        }
      }
    }
  }
  assert.ok(foundOre, 'Should find a nearby solid ore tile to place test drill');
  const markedDeconstruct = engine.applyDeconstructionPlanner(
    oreGx - 2,
    oreGz - 2,
    oreGx + 2,
    oreGz + 2,
    { depletedMinersOnly: true }
  );
  assert.equal(markedDeconstruct, 1);

  // Step simulation so flying bots dispatch, carry plates, upgrade belt, and deconstruct depleted drill
  for (let i = 0; i < 240; i++) engine.step(0.1);

  assert.ok(
    (reqRes.machine.outputBuffer.iron_plate ?? 0) > 0,
    'Logistic robots should deliver requested iron_plate to Requester Chest'
  );
  const upgradedBelt = engine.getMachineAt(4, -3);
  assert.ok(upgradedBelt);
  assert.equal(upgradedBelt.variantItemId, 'fast_transport_belt');
  assert.equal(engine.getMachineAt(oreGx, oreGz), undefined, 'Construction bot should remove depleted drill');
});

test('Personal Equipment Grid: Armor dimensions, Exoskeleton speed, Belt Immunity & v6 persistence', () => {
  assert.deepEqual(ARMOR_GRID_DIMENSIONS.modular_armor, { width: 5, height: 5 });
  assert.deepEqual(ARMOR_GRID_DIMENSIONS.power_armor, { width: 7, height: 7 });
  assert.deepEqual(ARMOR_GRID_DIMENSIONS.power_armor_mk2, { width: 10, height: 10 });
  assert.deepEqual(ARMOR_GRID_DIMENSIONS.mech_armor, { width: 10, height: 12 });
  assert.ok(EQUIPMENT_ITEM_SPECS.fission_reactor_equipment.powerGenKw >= 750);

  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('power_armor_mk2', 1);
  engine.addPocketItem('fission_reactor_equipment', 1);
  engine.addPocketItem('battery_mk2_equipment', 1);
  engine.addPocketItem('exoskeleton_equipment', 2);
  engine.addPocketItem('belt_immunity_equipment', 1);
  engine.addPocketItem('personal_beeport_mk2_equipment', 1);

  assert.ok(engine.equipArmor('power_armor_mk2'));
  assert.ok(engine.installEquipmentModule('fission_reactor_equipment', 0, 0));
  assert.ok(engine.installEquipmentModule('battery_mk2_equipment', 4, 0));
  assert.ok(engine.installEquipmentModule('exoskeleton_equipment', 5, 0));
  assert.ok(engine.installEquipmentModule('exoskeleton_equipment', 7, 0));
  assert.ok(engine.installEquipmentModule('belt_immunity_equipment', 9, 0));
  assert.ok(engine.installEquipmentModule('personal_beeport_mk2_equipment', 0, 4));
  // Overlapping placement should be rejected
  assert.equal(engine.installEquipmentModule('belt_immunity_equipment', 0, 0), false);

  for (let i = 0; i < 20; i++) engine.step(0.1);
  assert.ok(
    engine.getHeroWalkSpeedMultiplierFromEquipment() >= 1.59,
    `Two Exoskeletons should grant +60% walk speed, got ${engine.getHeroWalkSpeedMultiplierFromEquipment()}`
  );
  assert.equal(engine.isHeroBeltImmune(), true);
  assert.ok(engine.equipmentEffects.personalBeeportBots >= 25);

  // Verify v6 save/hydrate roundtrip preserves equipmentGrid & effects
  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(restored.equipmentGrid.armorId, 'power_armor_mk2');
  assert.equal(restored.equipmentGrid.modules.length, 6);
  restored.step(0.1);
  assert.equal(restored.isHeroBeltImmune(), true);
  assert.ok(restored.getHeroWalkSpeedMultiplierFromEquipment() >= 1.59);

  // Direct pure helper check: unpowered exoskeleton falls back to 1.0x walk speed
  const unpowered: PersonalEquipmentGridState = {
    armorId: 'modular_armor',
    modules: [{ id: 'exoskeleton_equipment', x: 0, y: 0 }],
    storedEnergyMj: 0,
  };
  const outEff: PersonalEquipmentGridEffects = {
    gridWidth: 0,
    gridHeight: 0,
    powerGenKw: 0,
    powerDrawKw: 0,
    batteryCapacityMj: 0,
    storedEnergyMj: 0,
    walkSpeedMultiplier: 1,
    beltImmunityActive: false,
    personalBeeportBots: 0,
    personalBeeportRadius: 0,
  };
  stepPersonalEquipmentGrid(unpowered, 0.1, 0, outEff);
  assert.equal(outEff.walkSpeedMultiplier, 1.0);
});

test('In-place chest replacement swaps any 1x1 chest type cleanly while preserving ID, circuit wires, contents, slot limits, and overflow safety', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('wooden_chest', 2);
  engine.addPocketItem('steel_chest', 2);
  engine.addPocketItem('requester_chest', 2);
  engine.addPocketItem('buffer_chest', 2);
  engine.addPocketItem('beeport', 1);
  engine.addPocketItem('constant_combinator', 1);
  engine.addPocketItem('iron_plate', 2000);

  // Place Wooden Chest + Constant Combinator wired together with Red wire
  const woodRes = engine.placeMachine('wooden_chest', 6, 4, 0);
  assert.equal(woodRes.ok, true);
  const origId = woodRes.machine!.id;
  assert.equal(engine.placeMachine('constant_combinator', 7, 4, 0).ok, true);
  assert.equal(engine.connectCircuitWireAt(6, 4, 7, 4, 'red'), true);
  assert.equal(engine.setChestSlotLimitAt(6, 4, 10), true);
  assert.equal(engine.depositPocketItemToChest(6, 4, 'iron_plate', 400), 400);
  assert.equal(woodRes.machine!.manualDepositHold, true);

  // 1. Upgrade Wooden Chest -> Steel Chest in-place (refunds Wooden Chest, keeps ID/wires/contents/limit)
  const woodBefore = engine.getPocketItemCount('wooden_chest');
  const steelBefore = engine.getPocketItemCount('steel_chest');
  assert.equal(engine.canFastReplaceChestAt(6, 4, 'steel_chest'), true);
  const steelRes = engine.placeMachine('steel_chest', 6, 4, 0);
  assert.equal(steelRes.ok, true);
  assert.equal(steelRes.machine!.id, origId, 'In-place chest upgrade must preserve machine ID');
  assert.equal(steelRes.machine!.variantItemId, 'steel_chest');
  assert.equal(steelRes.machine!.outputBuffer.iron_plate, 400);
  assert.equal(steelRes.machine!.chestSlotLimit, 10);
  assert.equal(steelRes.machine!.manualDepositHold, true);
  assert.equal(engine.getPocketItemCount('wooden_chest'), woodBefore + 1, 'Replaced chest refunded to pocket');
  assert.equal(engine.getPocketItemCount('steel_chest'), steelBefore - 1, 'New chest consumed from pocket');
  assert.equal(engine.circuitNetwork.wires.length, 1, 'Red circuit wire preserved across chest replacement');

  // 2. Replace Steel Chest -> Requester Chest -> Buffer Chest preserving logistic requests
  assert.equal(engine.placeMachine('requester_chest', 6, 4, 0).ok, true);
  assert.equal(
    engine.setLogisticChestConfigAt(6, 4, {
      requests: [{ item: 'iron_plate', count: 500 }],
      requestFromBuffers: true,
    }),
    true
  );
  assert.equal(engine.placeMachine('buffer_chest', 6, 4, 0).ok, true);
  const bufChest = engine.getMachineAt(6, 4)!;
  assert.equal(bufChest.id, origId);
  assert.equal(bufChest.variantItemId, 'buffer_chest');
  assert.equal(bufChest.logisticConfig?.requests?.[0]?.item, 'iron_plate');
  assert.equal(bufChest.logisticConfig?.requests?.[0]?.count, 500);

  // 3. Downgrade full 48-slot Buffer Chest (20 stacks = 2000 iron plates) -> 16-slot Wooden Chest
  //    Must keep 1600 in chest and safely refund 400 overflow to player pocket (zero items lost!)
  assert.equal(engine.setChestSlotLimitAt(6, 4, null), true);
  assert.equal(engine.depositPocketItemToChest(6, 4, 'iron_plate', 1600), 1600);
  assert.equal(bufChest.outputBuffer.iron_plate, 2000);
  const pocketIronBeforeDowngrade = engine.getPocketItemCount('iron_plate');

  assert.equal(engine.placeMachine('wooden_chest', 6, 4, 0).ok, true);
  const downChest = engine.getMachineAt(6, 4)!;
  assert.equal(downChest.id, origId);
  assert.equal(downChest.variantItemId, 'wooden_chest');
  assert.equal(downChest.logisticConfig, undefined, 'Non-logistic chest clears logisticConfig');
  assert.equal(downChest.outputBuffer.iron_plate, 1600, 'Wooden chest retains full 16-slot capacity (1600 plates)');
  assert.equal(
    engine.getPocketItemCount('iron_plate'),
    pocketIronBeforeDowngrade + 400,
    'Overflow 400 plates safely refunded to player pocket on chest downgrade'
  );

  // 4. Guard: never fast-replace a 4x4 Beeport with a 1x1 chest
  assert.equal(engine.placeMachine('beeport', 12, 4, 0).ok, true);
  assert.equal(engine.canFastReplaceChestAt(12, 4, 'steel_chest'), false);
  assert.equal(engine.placeMachine('steel_chest', 12, 4, 0).ok, false);
});

test('Selector Combinator rocket_capacity uses authentic Factorio Space Age weightGrams, preserves quality tags, and omits fluids/virtual signals', () => {
  // Direct helper spot-checks against hydrated catalog weights
  assert.equal(getCapytorioItemRocketCapacity('uranium_fuel_cell'), 10, 'uranium_fuel_cell (100 kg) -> 10 per rocket');
  assert.equal(getCapytorioItemRocketCapacity('tungsten_plate'), 250, 'tungsten_plate (4 kg) -> 250 per rocket');
  assert.equal(getCapytorioItemRocketCapacity('iron_plate'), 1000, 'iron_plate (1 kg) -> 1000 per rocket');
  assert.equal(getCapytorioItemRocketCapacity('electronic_circuit'), 2000, 'electronic_circuit (500 g) -> 2000 per rocket');
  assert.equal(getCapytorioItemRocketCapacity('copper_cable'), 4000, 'copper_cable (250 g) -> 4000 per rocket');
  assert.equal(getCapytorioItemRocketCapacity('processing_unit'), 300, 'processing_unit (3333 g) -> floor(1e6/3333) = 300');
  assert.equal(getCapytorioItemRocketCapacity('power_armor'), 1, 'power_armor (1000 kg) -> 1 per rocket');
  assert.equal(getCapytorioItemRocketCapacity('uranium_fuel_cell@rare'), 10, 'Quality tag uses base item weight');
  // Solid entities without explicit weightGrams default to 1 stack per rocket
  assert.equal(getCapytorioItemRocketCapacity('beacon'), 20, 'beacon falls back to stack size 20');
  assert.equal(getCapytorioItemRocketCapacity('transport_belt'), 100, 'transport_belt falls back to stack size 100');
  // Fluids and virtual/unknown signals cannot launch -> 0
  assert.equal(getCapytorioItemRocketCapacity('water'), 0, 'Fluids return 0 rocket capacity');
  assert.equal(getCapytorioItemRocketCapacity('signal_red'), 0, 'Virtual signals return 0 rocket capacity');
  assert.equal(getCapytorioItemRocketCapacity('signal_A'), 0, 'Letter virtual signals return 0 rocket capacity');

  // Verify overweight (> 1_000_000 g) and non-positive weightGrams return 0
  const savedMeta = CAPYTORIO_ITEM_CATALOG.__test_overweight;
  try {
    CAPYTORIO_ITEM_CATALOG.__test_overweight = {
      id: '__test_overweight',
      name: 'Overweight Test',
      shortName: 'Over',
      category: 'intermediate',
      colorHex: 0xffffff,
      cssColor: '#ffffff',
      weightGrams: 1_500_000,
    };
    assert.equal(getCapytorioItemRocketCapacity('__test_overweight'), 0, 'Overweight item (>1000 kg) returns 0');
    CAPYTORIO_ITEM_CATALOG.__test_overweight.weightGrams = 0;
    assert.equal(getCapytorioItemRocketCapacity('__test_overweight'), 0, 'Zero-weight item returns 0');
  } finally {
    if (savedMeta) CAPYTORIO_ITEM_CATALOG.__test_overweight = savedMeta;
    else delete CAPYTORIO_ITEM_CATALOG.__test_overweight;
  }

  // End-to-end Selector Combinator wire evaluation:
  // Constant Combinator -> green wire -> Selector Combinator -> red wire -> Small Lamp (reads selector output cleanly)
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('constant_combinator', 1);
  engine.addPocketItem('selector_combinator', 1);
  engine.addPocketItem('small_lamp', 1);
  assert.equal(engine.placeMachine('constant_combinator', 4, 0, 1).ok, true);
  assert.equal(engine.placeMachine('selector_combinator', 6, 0, 1).ok, true);
  assert.equal(engine.placeMachine('small_lamp', 9, 0, 1).ok, true);
  assert.equal(engine.connectCircuitWireAt(4, 0, 6, 0, 'green'), true);
  assert.equal(engine.connectCircuitWireAt(6, 0, 9, 0, 'red'), true);

  engine.setMachineCircuitConfigAt(4, 0, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'uranium_fuel_cell', count: 1 },
        { signal: 'uranium_fuel_cell@rare', count: 1 },
        { signal: 'tungsten_plate', count: 1 },
        { signal: 'electronic_circuit', count: 1 },
        { signal: 'copper_cable', count: 1 },
        { signal: 'beacon', count: 1 },
        { signal: 'water', count: 100 },
        { signal: 'signal_red', count: 5 },
      ],
    },
  });
  engine.setMachineCircuitConfigAt(6, 0, {
    selectorConfig: { mode: 'rocket_capacity' },
  });

  for (let i = 0; i < 3; i++) engine.step(0.05);
  const lampM = engine.getMachineAt(9, 0)!;
  const out = engine.circuitNetwork.getSignalsForMachine(lampM.id);
  assert.ok(out, 'Selector combinator must drive output signals onto red wire');
  assert.equal(out.get('uranium_fuel_cell'), 10);
  assert.equal(out.get('uranium_fuel_cell@rare'), 10, 'Quality tag preserved on selector output signal');
  assert.equal(out.get('tungsten_plate'), 250);
  assert.equal(out.get('electronic_circuit'), 2000);
  assert.equal(out.get('copper_cable'), 4000);
  assert.equal(out.get('beacon'), 20);
  assert.equal(out.get('water'), undefined, 'Fluids must be omitted from rocket_capacity output');
  assert.equal(out.get('signal_red'), undefined, 'Virtual signals must be omitted from rocket_capacity output');
});

test('getCapytorioItemMeta on virtual signals never pollutes CAPYTORIO_ITEM_CATALOG or selector_combinator rocket_capacity', () => {
  const metaA = getCapytorioItemMeta('signal_A');
  const metaRed = getCapytorioItemMeta('signal_red');
  assert.equal(metaA.id, 'signal_A');
  assert.equal(metaRed.id, 'signal_red');
  assert.equal(
    Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, 'signal_A'),
    false,
    'getCapytorioItemMeta must never insert procedural signal_A into CAPYTORIO_ITEM_CATALOG'
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, 'signal_red'),
    false,
    'getCapytorioItemMeta must never insert procedural signal_red into CAPYTORIO_ITEM_CATALOG'
  );
  assert.equal(getCapytorioItemRocketCapacity('signal_A'), 0, 'signal_A must remain 0 rocket capacity after getCapytorioItemMeta');
  assert.equal(getCapytorioItemRocketCapacity('signal_red'), 0, 'signal_red must remain 0 rocket capacity after getCapytorioItemMeta');

  // Verify live selector_combinator omits signal_A and signal_red after getCapytorioItemMeta calls
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('constant_combinator', 1);
  engine.addPocketItem('selector_combinator', 1);
  engine.addPocketItem('small_lamp', 1);
  assert.equal(engine.placeMachine('constant_combinator', 4, 2, 1).ok, true);
  assert.equal(engine.placeMachine('selector_combinator', 6, 2, 1).ok, true);
  assert.equal(engine.placeMachine('small_lamp', 9, 2, 1).ok, true);
  assert.equal(engine.connectCircuitWireAt(4, 2, 6, 2, 'green'), true);
  assert.equal(engine.connectCircuitWireAt(6, 2, 9, 2, 'red'), true);

  engine.setMachineCircuitConfigAt(4, 2, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'signal_A', count: 7 },
        { signal: 'signal_red', count: 3 },
        { signal: 'iron_plate', count: 1 },
      ],
    },
  });
  engine.setMachineCircuitConfigAt(6, 2, {
    selectorConfig: { mode: 'rocket_capacity' },
  });

  for (let i = 0; i < 3; i++) engine.step(0.05);
  const lampM = engine.getMachineAt(9, 2)!;
  const out = engine.circuitNetwork.getSignalsForMachine(lampM.id);
  assert.ok(out, 'Selector combinator must drive output onto red wire');
  assert.equal(out.get('iron_plate'), 1000, 'Real item iron_plate must emit 1000');
  assert.equal(out.get('signal_A'), undefined, 'signal_A must be omitted from selector_combinator rocket_capacity output');
  assert.equal(out.get('signal_red'), undefined, 'signal_red must be omitted from selector_combinator rocket_capacity output');
});

test('Portable fusion reactor (4x4, 2.5 MW), Power switch (2x2 breaker), Programmable speaker, and Display panel live mechanics & v7 persistence', async () => {
  const { populateCapytorioAltBadgeSpec } = await import('../render/CapytorioMeshBuilder');
  const { DEDICATED_CAPYTORIO_VARIANT_MODELS } = await import('../render/CapytorioVariantModels');

  // 1. Portable fusion reactor: 4x4 equipment grid, 2,500 kW continuous power day & night
  const fusionSpec = EQUIPMENT_ITEM_SPECS.fusion_reactor_equipment;
  assert.ok(fusionSpec, 'fusion_reactor_equipment spec must be registered');
  assert.equal(fusionSpec.width, 4);
  assert.equal(fusionSpec.height, 4);
  assert.equal(fusionSpec.powerGenKw, 2500);

  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('mech_armor', 1);
  engine.addPocketItem('fusion_reactor_equipment', 1);
  engine.addPocketItem('battery_mk2_equipment', 1);
  assert.equal(engine.equipArmor('mech_armor'), true);
  assert.equal(engine.installEquipmentModule('fusion_reactor_equipment', 0, 0), true);
  assert.equal(engine.installEquipmentModule('battery_mk2_equipment', 4, 0), true);
  // Even at 0% solar (midnight), portable fusion reactor outputs 2,500 kW and charges battery
  stepPersonalEquipmentGrid(engine.equipmentGrid, 1.0, 0.0, engine.equipmentEffects);
  assert.equal(engine.equipmentEffects.powerGenKw, 2500);
  assert.ok(
    engine.equipmentEffects.storedEnergyMj >= 2.49,
    `Expected portable fusion reactor to charge >=2.5 MJ/s, got ${engine.equipmentEffects.storedEnergyMj}`
  );

  // 2. Power switch (2x2): bridges two distant electric poles when closed, isolates them when opened manually or via circuit
  engine.addPocketItem('small_electric_pole', 4);
  engine.addPocketItem('power_switch', 2);
  engine.addPocketItem('constant_combinator', 3);
  engine.addPocketItem('programmable_speaker', 2);
  engine.addPocketItem('display_panel', 2);

  // Place two poles 8 tiles apart (>7.5m small pole wire reach) with a 2x2 power_switch centered between them (<=9m reach each)
  const pLeft = engine.placeMachine('small_electric_pole', 20, 0, 0);
  const pRight = engine.placeMachine('small_electric_pole', 28, 0, 0);
  const swRes = engine.placeMachine('power_switch', 24, 0, 0);
  assert.ok(pLeft.ok && pRight.ok && swRes.ok, 'Poles and 2x2 power_switch must place cleanly');
  assert.equal(engine.connectCircuitWireAt(20, 0, 24, 0, 'copper', 5, 5), true);
  assert.equal(engine.connectCircuitWireAt(28, 0, 24, 0, 'copper', 5, 6), true);
  engine.step(0.05);

  const leftNetClosed = pLeft.machine!.powerNetworkId ?? 0;
  const rightNetClosed = pRight.machine!.powerNetworkId ?? 0;
  assert.ok(leftNetClosed > 0 && rightNetClosed > 0);
  assert.equal(leftNetClosed, rightNetClosed, 'Closed power switch must bridge both electric poles into one network');

  // Toggle open manually -> networks must split cleanly
  const toggled = engine.togglePowerSwitchAt(24, 0);
  assert.equal(toggled, false, 'togglePowerSwitchAt must flip switch open');
  engine.step(0.05);
  const leftNetOpen = pLeft.machine!.powerNetworkId ?? 0;
  const rightNetOpen = pRight.machine!.powerNetworkId ?? 0;
  assert.notEqual(leftNetOpen, rightNetOpen, 'Open power switch must electrically isolate the two poles');

  // Close manually, then gate via circuit condition (iron_plate > 5)
  assert.equal(engine.togglePowerSwitchAt(24, 0), true);
  const ctrlComb = engine.placeMachine('constant_combinator', 22, 2, 0);
  assert.ok(ctrlComb.ok);
  assert.ok(engine.connectCircuitWireAt(22, 2, 24, 0, 'red'));
  engine.setMachineCircuitConfigAt(22, 2, {
    constantConfig: { enabled: true, signals: [{ signal: 'iron_plate', count: 2 }] },
  });
  engine.setMachineCircuitConfigAt(24, 0, {
    circuitBehavior: {
      enableDisable: true,
      condition: { leftSignal: 'iron_plate', comparator: '>', rightConstant: 5 },
    },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.notEqual(
    pLeft.machine!.powerNetworkId ?? 0,
    pRight.machine!.powerNetworkId ?? 0,
    'Circuit-disabled power switch must open and isolate networks'
  );

  // Raise signal above threshold -> switch closes via circuit network
  engine.setMachineCircuitConfigAt(22, 2, {
    constantConfig: { enabled: true, signals: [{ signal: 'iron_plate', count: 12 }] },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.equal(
    pLeft.machine!.powerNetworkId ?? 0,
    pRight.machine!.powerNetworkId ?? 0,
    'Circuit-enabled power switch must re-bridge networks'
  );

  // 3. Programmable speaker (1x1): rising-edge alert event + test chime
  const spkRes = engine.placeMachine('programmable_speaker', 4, -2, 0);
  const spkComb = engine.placeMachine('constant_combinator', 4, -4, 0);
  assert.ok(spkRes.ok && spkComb.ok);
  assert.ok(engine.connectCircuitWireAt(4, -4, 4, -2, 'green'));
  engine.setMachineCircuitConfigAt(4, -2, {
    speakerConfig: { enabled: true, noteMidi: 72, globalPlayback: true, showAlert: true, alertMessage: 'Low Iron' },
    circuitBehavior: {
      enableDisable: true,
      condition: { leftSignal: 'iron_plate', comparator: '>=', rightConstant: 10 },
    },
  });
  engine.setMachineCircuitConfigAt(4, -4, {
    constantConfig: { enabled: true, signals: [{ signal: 'iron_plate', count: 15 }] },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  const events: ReturnType<typeof engine.drainSpeakerEvents> = [];
  engine.drainSpeakerEvents(events);
  assert.equal(events.length, 1, 'Programmable speaker must emit exactly one rising-edge event');
  assert.equal(events[0].noteMidi, 72);
  assert.equal(events[0].alertMessage, 'Low Iron');

  // Sustained true must not re-fire on subsequent ticks
  engine.step(0.05);
  engine.drainSpeakerEvents(events);
  assert.equal(events.length, 0, 'Sustained true condition must not spam speaker events');

  // Manual test chime must return event without double-enqueuing into drainSpeakerEvents
  const testEv = engine.triggerSpeakerTestAt(4, -2);
  assert.ok(testEv && testEv.noteMidi === 72);
  engine.drainSpeakerEvents(events);
  assert.equal(events.length, 0, 'triggerSpeakerTestAt must not double-enqueue into speakerEvents');

  // 4. Display panel (1x1): rule evaluation, Alt-Mode icon badge, and v7 persistence
  const dispRes = engine.placeMachine('display_panel', 6, -2, 0);
  assert.ok(dispRes.ok && dispRes.machine);
  assert.ok(engine.connectCircuitWireAt(4, -4, 6, -2, 'green'));
  engine.setMachineCircuitConfigAt(6, -2, {
    displayPanelConfig: {
      iconItemId: 'copper_plate',
      label: 'Idle',
      showInAltMode: true,
      rules: [
        {
          condition: { leftSignal: 'iron_plate', comparator: '>=', rightConstant: 10 },
          iconItemId: 'iron_plate',
          label: 'Iron Ready',
        },
      ],
    },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.equal(dispRes.machine.activeDisplayIcon, 'iron_plate');
  assert.equal(dispRes.machine.activeDisplayLabel, 'Iron Ready');

  const badgeSpec = {
    key: '',
    iconKind: 'item' as const,
    itemShape: 'plate' as const,
    machineType: '',
    variantItemId: '',
    accentCss: '#fff',
    warn: false,
    blacklist: false,
  };
  assert.equal(populateCapytorioAltBadgeSpec(engine, dispRes.machine, badgeSpec as never), true);
  assert.equal(badgeSpec.key, 'display:iron_plate');

  // Wire disconnect regressions:
  // (a) Disconnecting wire from a circuit-opened power switch must re-close and re-bridge electric networks
  engine.setMachineCircuitConfigAt(22, 2, {
    constantConfig: { enabled: true, signals: [{ signal: 'iron_plate', count: 1 }] },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.notEqual(
    pLeft.machine!.powerNetworkId ?? 0,
    pRight.machine!.powerNetworkId ?? 0,
    'Power switch must be open under circuit condition before wire disconnect'
  );
  assert.equal(engine.disconnectCircuitWireAt(22, 2, 24, 0, 'red'), true);
  for (let i = 0; i < 2; i++) engine.step(0.05);
  assert.equal(
    pLeft.machine!.powerNetworkId ?? 0,
    pRight.machine!.powerNetworkId ?? 0,
    'Disconnecting circuit wire from a circuit-opened power switch must immediately re-bridge grids'
  );

  // (b) Disconnecting wires from active speaker & display panel must clear speakerActive and revert panel defaults
  assert.equal(engine.disconnectCircuitWireAt(4, -4, 4, -2, 'green'), true);
  assert.equal(engine.disconnectCircuitWireAt(4, -4, 6, -2, 'green'), true);
  engine.step(0.05);
  assert.equal(spkRes.machine!.speakerActive, false, 'Unwired speaker must reset speakerActive to false');
  assert.equal(dispRes.machine.activeDisplayIcon, 'copper_plate', 'Unwired display panel must revert to default icon');
  assert.equal(dispRes.machine.activeDisplayLabel, 'Idle', 'Unwired display panel must revert to default label');

  // Vehicle equipment grid parity: Portable fusion reactor registered for Tank/Capytron grids
  const { VEHICLE_EQUIPMENT_SPECS } = await import('../rail/CapytorioVehicleSystem');
  assert.equal(VEHICLE_EQUIPMENT_SPECS.fusion_reactor_equipment?.powerGenKw, 2500);

  // All 3 dedicated 3D models are registered (total 84 models)
  for (const id of ['power_switch', 'programmable_speaker', 'display_panel']) {
    assert.equal(DEDICATED_CAPYTORIO_VARIANT_MODELS.has(id), true, `${id} must have a dedicated 3D model`);
  }

  // v7 save/hydrate roundtrip preserves open switch, speaker config, and display panel config
  assert.equal(engine.togglePowerSwitchAt(24, 0), false);
  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(restored.getMachineAt(24, 0)?.powerSwitchClosed, false);
  assert.equal(restored.getMachineAt(4, -2)?.speakerConfig?.noteMidi, 72);
  assert.equal(restored.getMachineAt(6, -2)?.displayPanelConfig?.rules?.[0]?.label, 'Iron Ready');
  const snap = restored.inspectTileSnapshot(6, -2);
  assert.equal(snap.machine?.displayPanelConfig?.iconItemId, 'copper_plate');
});

test('Task 4: Rich BotConstructionGhost metadata, deferred wires, layer-aware AABB dedup & same-variant quality UpgradePlanner', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;

  // 1. Layer-aware footprint AABB deduplication
  assert.equal(
    engine.botNetwork.addConstructionGhost({ gx: 10, gz: 10, toolId: 'assembling_machine_2', dir: 0 }),
    true,
    '3x3 ground ghost at (10,10) should be accepted'
  );
  // 1x1 ground ghost inside the 3x3 footprint (10..12, 10..12) must be rejected!
  assert.equal(
    engine.botNetwork.addConstructionGhost({ gx: 11, gz: 11, toolId: 'transport_belt', dir: 0 }),
    false,
    'Overlapping 1x1 ground ghost inside 3x3 ground ghost must be rejected'
  );
  // Elevated rail over the same ground tile must be ALLOWED (different layer)
  assert.equal(
    engine.botNetwork.addConstructionGhost({ gx: 11, gz: 11, toolId: 'elevated_rail', dir: 0 }),
    true,
    'Elevated rail ghost over ground ghost must be permitted on elevated layer'
  );
  // Duplicate elevated rail on same tile must be rejected
  assert.equal(
    engine.botNetwork.addConstructionGhost({ gx: 11, gz: 11, toolId: 'elevated_rail', dir: 0 }),
    false,
    'Overlapping elevated rail ghost on same elevated layer must be rejected'
  );
  engine.botNetwork.clearGhosts();

  // 2. Rich BotConstructionGhost preserving flipped, quality, splitter/combinator config, quality modules & pendingGhostWires (including save/load!)
  engine.addPocketItem('beeport', 1);
  engine.addPocketItem('worker_bee', 4);
  const rp = engine.placeMachine('beeport', 0, 0, 0).machine!;
  rp.inputBuffer.worker_bee = 4;

  // Queue rich splitter ghost (filter + priority), flipped burner_mining_drill ghost, constant combinator ghost, rich assembler ghost (quality + modules) & deferred green wire
  (
    engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }
  ).demoOreOverrides.set('8,6', { resource: 'iron_ore', initialAmount: 1000 });
  assert.equal(
    engine.botNetwork.addConstructionGhost({
      gx: 8,
      gz: 6,
      toolId: 'burner_mining_drill',
      dir: 0,
      flipped: true,
    }),
    true
  );
  assert.equal(
    engine.botNetwork.addConstructionGhost({
      gx: 8,
      gz: 0,
      toolId: 'fast_splitter',
      dir: 1,
      configSnapshot: {
        splitterOutputPriority: 'right',
        splitterFilterItem: 'iron_plate',
      },
    }),
    true
  );
  assert.equal(
    engine.botNetwork.addConstructionGhost({
      gx: 12,
      gz: 0,
      toolId: 'constant_combinator',
      dir: 0,
      configSnapshot: {
        constantConfig: { enabled: true, signals: [{ signal: 'iron_plate', count: 42 }] },
      },
    }),
    true
  );
  assert.equal(
    engine.botNetwork.addConstructionGhost({
      gx: 14,
      gz: 0,
      toolId: 'assembling_machine_2',
      dir: 0,
      recipeId: 'iron_gear_wheel',
      quality: 'rare',
      configSnapshot: {
        modules: ['speed_module_2'],
        moduleQualities: ['legendary'],
      },
    }),
    true
  );
  assert.equal(
    engine.botNetwork.addPendingGhostWire({
      fromGx: 12,
      fromGz: 0,
      toGx: 14,
      toGz: 0,
      color: 'green',
    }),
    true
  );

  // Verify ghosts & pendingGhostWires survive save/load envelope round-trip!
  const savedWithGhosts = engine.serialize();
  const restored = new CapytorioFactoryEngine(savedWithGhosts);
  restored.freeBuildMode = false;
  (
    restored as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }
  ).demoOreOverrides.set('8,6', { resource: 'iron_ore', initialAmount: 1000 });
  assert.equal(restored.botNetwork.pendingGhosts.length, 4);
  assert.equal(restored.botNetwork.pendingGhostWires.length, 1);

  // Supply exact pocket items (including rare assembler & legendary module) and step Beeport bots
  restored.addPocketItem('burner_mining_drill', 1);
  restored.addPocketItem('fast_splitter', 1);
  restored.addPocketItem('constant_combinator', 1);
  restored.addPocketItem('assembling_machine_2@rare', 1);
  restored.addPocketItem('speed_module_2@legendary', 1);
  for (let i = 0; i < 160; i++) restored.step(0.1);

  const builtDrill = restored.getMachineAt(8, 6);
  assert.ok(builtDrill, 'Worker bee must construct burner_mining_drill ghost');
  assert.equal(builtDrill.flipped, true, 'Constructed burner_mining_drill must preserve flipped=true');

  const builtSplitter = restored.getMachineAt(8, 0);
  assert.ok(builtSplitter, 'Worker bee must construct fast_splitter ghost');
  assert.equal(builtSplitter.splitterOutputPriority, 'right');
  assert.equal(builtSplitter.splitterFilterItem, 'iron_plate');

  const builtConst = restored.getMachineAt(12, 0);
  assert.ok(builtConst, 'Worker bee must construct constant_combinator ghost');
  assert.equal(builtConst.constantConfig?.signals[0]?.count, 42);

  const builtAsm = restored.getMachineAt(14, 0);
  assert.ok(builtAsm, 'Worker bee must construct assembling_machine_2@rare ghost');
  assert.equal(builtAsm.quality, 'rare', 'Constructed assembler must preserve quality=rare');
  assert.deepEqual(builtAsm.modules, ['speed_module_2@legendary'], 'Constructed assembler must preserve Legendary module');
  assert.equal(restored.botNetwork.pendingGhostWires.length, 0, 'Pending ghost wire must resolve once both machines are built');
  assert.ok(
    restored.circuitNetwork.wires.some(
      (w) =>
        w.color === 'green' &&
        ((w.machineIdA === builtConst.id && w.machineIdB === builtAsm.id) ||
          (w.machineIdA === builtAsm.id && w.machineIdB === builtConst.id))
    ),
    'Deferred green circuit wire must connect constant_combinator and assembling_machine_2'
  );

  // 3. Same-variant Quality UpgradePlanner (assembling_machine_2 rare -> legendary) preserving modules, recipe & circuit wire!
  restored.addPocketItem('assembling_machine_2@legendary', 1);
  const marked = restored.applyUpgradePlanner(14, 0, 14, 0, [
    {
      fromVariant: 'assembling_machine_2',
      toVariant: 'assembling_machine_2',
      fromQuality: 'rare',
      toQuality: 'legendary',
    },
  ]);
  assert.equal(marked, 1, 'Same-variant quality upgrade planner must mark rare assembling_machine_2');
  for (let i = 0; i < 160; i++) restored.step(0.1);

  const upgradedAsm = restored.getMachineAt(14, 0);
  assert.ok(upgradedAsm);
  assert.equal(upgradedAsm.quality, 'legendary', 'Worker bee must upgrade assembling_machine_2 to legendary');
  assert.equal(upgradedAsm.recipeId, 'iron_gear_wheel', 'Upgrade must preserve recipeId');
  assert.deepEqual(upgradedAsm.modules, ['speed_module_2@legendary'], 'Upgrade must preserve socketed Legendary module');
  assert.equal(restored.getPocketItemCount('assembling_machine_2@rare'), 1, 'Upgrade must refund old @rare building');
  assert.ok(
    restored.circuitNetwork.wires.some(
      (w) =>
        w.color === 'green' &&
        ((w.machineIdA === builtConst.id && w.machineIdB === upgradedAsm.id) ||
          (w.machineIdA === upgradedAsm.id && w.machineIdB === builtConst.id))
    ),
    'Upgrade must preserve connected circuit wire'
  );

  // 4. Regression: fast-replace chest upgrade preserves quality on consume & refund (iron_chest@rare -> steel_chest@legendary)
  restored.addPocketItem('iron_chest@rare', 1);
  const chestRes = restored.placeMachine('iron_chest', 4, 6, 0, undefined, undefined, 'rare');
  assert.equal(chestRes.ok, true);
  chestRes.machine!.outputBuffer.iron_plate = 25;
  // Mark upgrade BEFORE supplying stock -> Surface Beeport bot arrives, fails, and must restore the upgrade mark!
  assert.equal(
    restored.applyUpgradePlanner(4, 6, 4, 6, [
      {
        fromVariant: 'iron_chest',
        toVariant: 'steel_chest',
        fromQuality: 'rare',
        toQuality: 'legendary',
      },
    ]),
    1
  );
  for (let i = 0; i < 60; i++) restored.step(0.1);
  const waitingChest = restored.getMachineAt(4, 6)!;
  assert.equal(waitingChest.variantItemId, 'iron_chest', 'Without stock, chest must remain iron_chest');
  let hasInFlightUpgrade = false;
  for (let s = 0; s < restored.botNetwork.maxBots; s++) {
    if (
      restored.botNetwork.botState[s] !== 0 &&
      restored.botNetwork.taskKind[s] === 'upgrade' &&
      restored.botNetwork.targetMachineId[s] === waitingChest.id &&
      restored.botNetwork.taskUpgradeVariant[s] === 'steel_chest' &&
      restored.botNetwork.taskUpgradeQuality[s] === 'legendary'
    ) {
      hasInFlightUpgrade = true;
      break;
    }
  }
  assert.ok(
    (waitingChest.markedUpgradeVariant === 'steel_chest' &&
      waitingChest.markedUpgradeQuality === 'legendary') ||
      hasInFlightUpgrade,
    'Surface Beeport must restore/retain upgrade mark when stock is missing on arrival'
  );

  // Now supply steel_chest@legendary -> upgrade succeeds, preserves contents, and refunds iron_chest@rare!
  restored.addPocketItem('steel_chest@legendary', 1);
  for (let i = 0; i < 160; i++) restored.step(0.1);
  const upgradedChest = restored.getMachineAt(4, 6)!;
  assert.equal(upgradedChest.variantItemId, 'steel_chest');
  assert.equal(upgradedChest.quality, 'legendary');
  assert.equal(upgradedChest.outputBuffer.iron_plate, 25, 'Fast-replace chest upgrade must preserve stored items');
  assert.equal(restored.getPocketItemCount('iron_chest@rare'), 1, 'Replaced iron_chest@rare must refund with exact quality');

  // 5. Regression: downgrading AM2 (fill_crude_oil_barrel) -> AM1 must NOT leak fluid recipe onto AM1
  restored.unlockedTechs.add('fluid_handling');
  restored.addPocketItem('assembling_machine_2', 1);
  restored.addPocketItem('assembling_machine_1', 1);
  const am2Res = restored.placeMachine('assembling_machine_2', 20, 6, 0, 'fill_crude_oil_barrel');
  assert.equal(am2Res.ok, true);
  assert.equal(am2Res.machine!.recipeId, 'fill_crude_oil_barrel');
  assert.equal(
    restored.applyUpgradePlanner(20, 6, 20, 6, [
      { fromVariant: 'assembling_machine_2', toVariant: 'assembling_machine_1' },
    ]),
    1
  );
  for (let i = 0; i < 160; i++) restored.step(0.1);
  const downgradedAm1 = restored.getMachineAt(20, 6)!;
  assert.equal(downgradedAm1.variantItemId, 'assembling_machine_1');
  assert.notEqual(
    downgradedAm1.recipeId,
    'fill_crude_oil_barrel',
    'AM1 must never receive a crafting-with-fluid barrel recipe via snapshot/downgrade'
  );

  // 6. Regression: captureBlueprint preserves entity quality & splits moduleQualities cleanly
  const capRes = restored.captureBlueprint([upgradedAsm], 'copy');
  assert.equal(capRes.count, 1);
  const clip = restored.clipboard;
  assert.ok(clip && clip.entries.length === 1);
  assert.equal(clip.entries[0].quality, 'legendary', 'captureBlueprint must preserve entity quality');
  assert.deepEqual(clip.entries[0].modules, ['speed_module_2']);
  assert.deepEqual(clip.entries[0].moduleQualities, ['legendary']);
});

test('PR 4A-1: Belt Reader Whole belt across underground spans (stopping at splitters/side-loads), Pulse edge, and Belt circuitEnabled halt', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  const b0 = engine.placeMachine('transport_belt', 0, 0, 1).machine!;
  const b1 = engine.placeMachine('transport_belt', 1, 0, 1).machine!;
  const tIn = engine.placeMachine('underground_belt', 2, 0, 1).machine!;
  const tOut = engine.placeMachine('underground_belt', 5, 0, 1).machine!;
  const b6 = engine.placeMachine('transport_belt', 6, 0, 1).machine!;
  engine.placeMachine('splitter', 7, 0, 1);
  const b8 = engine.placeMachine('transport_belt', 8, 0, 1).machine!;

  const pole = engine.placeMachine('small_electric_pole', 0, 2, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(0, 0, 0, 2, 'red'), true);

  b0.beltItems.push({ uid: 101, item: 'iron_plate', lane: 0, progress: 0.2, stackCount: 1 });
  b1.beltItems.push({ uid: 102, item: 'iron_plate', lane: 1, progress: 0.3, stackCount: 1 });
  tIn.beltItems.push({ uid: 103, item: 'iron_plate', lane: 0, progress: 0.4, stackCount: 1 });
  tOut.beltItems.push({ uid: 104, item: 'copper_plate', lane: 1, progress: 0.5, stackCount: 1 });
  b6.beltItems.push({ uid: 105, item: 'copper_plate', lane: 0, progress: 0.2, stackCount: 1 });
  b8.beltItems.push({ uid: 106, item: 'coal', lane: 0, progress: 0.2, stackCount: 1 });

  engine.setMachineCircuitConfigAt(0, 0, {
    circuitBehavior: {
      readContents: true,
      beltReadMode: 'whole_belt',
      enableDisable: true,
      condition: { leftSignal: 'signal_Z', comparator: '>', rightConstant: 99 },
    },
  });
  engine.step(0.016);
  assert.equal(b0.circuitEnabled, false, 'Belt must honor enableDisable circuit condition');
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(pole.id, 'iron_plate'),
    3,
    'Whole belt must sum iron_plate across b0 + b1 + underground entrance'
  );
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(pole.id, 'copper_plate'),
    2,
    'Whole belt must span linked underground exit + downstream b6'
  );
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(pole.id, 'coal'),
    0,
    'Whole belt must stop cleanly at splitters'
  );

  const prevProg = b0.beltItems[0].progress;
  engine.step(0.05);
  assert.equal(b0.beltItems[0].progress, prevProg, 'Circuit-disabled belt must halt item movement');

  // Side-load merge at (1,-1) feeding into (1,0) splits the segment at the merge point
  engine.placeMachine('transport_belt', 1, -1, 2);
  engine.step(0.016);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(pole.id, 'copper_plate'),
    0,
    'Side-load merge into (1,0) must split the whole-belt segment so downstream copper_plate is excluded from b0'
  );

  // Pulse mode: emits each newly arrived item UID for exactly 1 tick
  const bPulse = engine.placeMachine('transport_belt', 0, 5, 1).machine!;
  const poleP = engine.placeMachine('small_electric_pole', 0, 7, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(0, 5, 0, 7, 'green'), true);
  engine.setMachineCircuitConfigAt(0, 5, {
    circuitBehavior: {
      readContents: true,
      beltReadMode: 'pulse',
      enableDisable: true,
      condition: { leftSignal: 'signal_Z', comparator: '>', rightConstant: 99 },
    },
  });
  bPulse.beltItems.push({ uid: 501, item: 'stone', lane: 0, progress: 0.2, stackCount: 1 });
  engine.step(0.016);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(poleP.id, 'stone'),
    1,
    'Pulse mode must emit 1 on the tick an item arrives'
  );
  engine.step(0.016);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(poleP.id, 'stone'),
    0,
    'Pulse mode must drop back to 0 on subsequent ticks while the same item UID remains on tile'
  );
});

test('PR 4A-2: Crafting Machine 2.0 Set recipe, Read ingredients, Read contents, Read working & Read recipe finished pulse', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('solar_panel', -8, 0, 0);
  engine.placeMachine('substation', 0, 0, 0);

  const asm = engine.placeMachine('assembling_machine_2', 4, 0, 0, 'copper_cable').machine!;
  engine.placeMachine('constant_combinator', 0, 4, 0);
  const obs = engine.placeMachine('small_electric_pole', 8, 0, 0).machine!;

  assert.equal(engine.connectCircuitWireAt(0, 4, 4, 0, 'red'), true);
  assert.equal(engine.connectCircuitWireAt(4, 0, 8, 0, 'green'), true);

  asm.inputBuffer.copper_plate = 5;
  asm.inputBuffer.iron_plate = 4;

  engine.setMachineCircuitConfigAt(0, 4, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'iron_gear_wheel', count: 10 },
        { signal: 'copper_cable', count: 2 },
      ],
    },
  });
  engine.setMachineCircuitConfigAt(4, 0, {
    circuitBehavior: {
      setRecipe: true,
      readIngredients: true,
      readWorking: true,
      workingSignal: 'signal_W',
      readRecipeFinished: true,
      recipeFinishedSignal: 'signal_F',
    },
  });

  engine.step(0.05);
  assert.equal(asm.recipeId, 'iron_gear_wheel', 'Set recipe must select highest-value unlocked recipe signal');
  assert.equal(asm.inputBuffer.copper_plate ?? 0, 0, 'Incompatible inputBuffer item must be removed from inputBuffer');
  assert.equal(asm.outputBuffer.copper_plate, 5, 'Incompatible inputBuffer item must move cleanly to outputBuffer');
  assert.equal(asm.inputBuffer.iron_plate, 4, 'Compatible overlapping inputBuffer item must stay in inputBuffer');

  engine.step(0.05);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obs.id, 'iron_plate'),
    2,
    'Read ingredients must emit required iron_plate count (2) for iron_gear_wheel'
  );
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obs.id, 'signal_W'),
    1,
    'Read working must emit 1 on workingSignal while crafting progresses'
  );

  let sawFinishedPulse = false;
  let clearedAfterPulse = false;
  for (let i = 0; i < 40; i++) {
    engine.step(0.05);
    const fVal = engine.circuitNetwork.getSignalValueForMachine(obs.id, 'signal_F');
    if (fVal === 1) {
      sawFinishedPulse = true;
    } else if (sawFinishedPulse && fVal === 0) {
      clearedAfterPulse = true;
      break;
    }
  }
  assert.equal(sawFinishedPulse, true, 'Read recipe finished must emit 1-tick pulse when craft completes');
  assert.equal(clearedAfterPulse, true, 'Read recipe finished pulse must clear to 0 on next non-completing tick');
  assert.ok((asm.outputBuffer.iron_gear_wheel ?? 0) >= 1);
  assert.equal(engine.inspectTileSnapshot(4, 0).machine?.hasCircuitWire, true);
});

test('PR 4A-3: Beeport 50-tile Union-Find logistic contents & bee statistics (X/Y/Z/T), Reactor/Tower temp & fuel, Drill/Pumpjack resources', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  const bpA = engine.placeMachine('beeport', 0, 0, 0).machine!;
  const bpB = engine.placeMachine('beeport', 80, 0, 0).machine!;
  bpA.inputBuffer.forager_bee = 12;
  bpA.inputBuffer.worker_bee = 7;
  bpB.inputBuffer.forager_bee = 99;
  bpB.inputBuffer.worker_bee = 55;

  const provA = engine.placeMachine('passive_provider_chest', 6, 0, 0).machine!;
  provA.outputBuffer.iron_plate = 40;
  const reqA = engine.placeMachine('requester_chest', 8, 0, 0).machine!;
  reqA.outputBuffer.iron_plate = 500;
  const provB = engine.placeMachine('passive_provider_chest', 86, 0, 0).machine!;
  provB.outputBuffer.iron_plate = 300;

  const poleA = engine.placeMachine('small_electric_pole', 0, 6, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(0, 0, 0, 6, 'red'), true);
  engine.setMachineCircuitConfigAt(0, 0, {
    circuitBehavior: { readContents: true, beeportReadMode: 'logistic_contents' },
  });
  engine.step(0.05);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(poleA.id, 'iron_plate'),
    40,
    'Beeport logistic_contents must read only connected 50-tile network provider/storage/buffer chests (excluding requesters & remote networks)'
  );

  engine.setMachineCircuitConfigAt(0, 0, {
    circuitBehavior: {
      readContents: true,
      beeportReadMode: 'bee_stats',
      availableLogisticSignal: 'signal_X',
      totalLogisticSignal: 'signal_Y',
      availableConstructionSignal: 'signal_Z',
      totalConstructionSignal: 'signal_T',
    },
  });
  engine.step(0.05);
  assert.equal(engine.circuitNetwork.getSignalValueForMachine(poleA.id, 'signal_X'), 12);
  assert.equal(engine.circuitNetwork.getSignalValueForMachine(poleA.id, 'signal_Y'), 12);
  assert.equal(engine.circuitNetwork.getSignalValueForMachine(poleA.id, 'signal_Z'), 7);
  assert.equal(engine.circuitNetwork.getSignalValueForMachine(poleA.id, 'signal_T'), 7);

  engine.setMachineCircuitConfigAt(0, 0, {
    circuitBehavior: {
      readContents: true,
      beeportReadMode: 'both',
      availableLogisticSignal: 'signal_X',
      totalLogisticSignal: 'signal_Y',
      availableConstructionSignal: 'signal_Z',
      totalConstructionSignal: 'signal_T',
    },
  });
  engine.step(0.05);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(poleA.id, 'iron_plate'),
    40,
    'Beeport read mode "both" must emit logistic chest contents simultaneously'
  );
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(poleA.id, 'signal_X'),
    12,
    'Beeport read mode "both" must emit bee statistics simultaneously'
  );

  const reactor = engine.placeMachine('nuclear_reactor', 20, 0, 0).machine!;
  reactor.inputBuffer.uranium_fuel_cell = 2;
  const poleR = engine.placeMachine('small_electric_pole', 20, 6, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(20, 0, 20, 6, 'green'), true);
  engine.setMachineCircuitConfigAt(20, 0, {
    circuitBehavior: { readTemperature: true, temperatureSignal: 'signal_T', readFuel: true },
  });
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.ok(
    engine.circuitNetwork.getSignalValueForMachine(poleR.id, 'signal_T') > 15,
    'Reactor Read temperature must emit rising temperature in C on signal_T'
  );
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(poleR.id, 'uranium_fuel_cell'),
    2,
    'Reactor Read fuel must include both buffered cells (1) and currently burning cell (1)'
  );

  const tower = engine.placeMachine('heating_tower', 30, 0, 0).machine!;
  tower.inputBuffer.coal = 1;
  const poleT = engine.placeMachine('small_electric_pole', 30, 5, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(30, 0, 30, 5, 'red'), true);
  engine.setMachineCircuitConfigAt(30, 0, {
    circuitBehavior: { readTemperature: true, readFuel: true },
  });
  engine.step(0.1);
  engine.step(0.1);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(poleT.id, 'coal'),
    1,
    'Heating tower Read fuel must emit active burning fuel item (coal) while fuelTimer > 0'
  );

  const oreOverrides = (
    engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }
  ).demoOreOverrides;
  oreOverrides.set('40,20', { resource: 'copper_ore', initialAmount: 500 });
  oreOverrides.set('41,20', { resource: 'copper_ore', initialAmount: 500 });
  oreOverrides.set('42,20', { resource: 'copper_ore', initialAmount: 800 });

  const drill = engine.placeMachine('burner_mining_drill', 40, 20, 0).machine!;
  const poleD = engine.placeMachine('small_electric_pole', 40, 23, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(40, 20, 40, 23, 'red'), true);
  engine.setMachineCircuitConfigAt(40, 20, {
    circuitBehavior: { readResources: true, resourceReadMode: 'this_miner' },
  });
  engine.step(0.05);
  const underDrill = engine.circuitNetwork.getSignalValueForMachine(poleD.id, 'copper_ore');
  assert.ok(underDrill >= 1000, `this_miner should sum tiles beneath drill (got ${underDrill})`);

  engine.setMachineCircuitConfigAt(40, 20, {
    circuitBehavior: { readResources: true, resourceReadMode: 'entire_patch' },
  });
  engine.step(0.05);
  const entirePatch = engine.circuitNetwork.getSignalValueForMachine(poleD.id, 'copper_ore');
  assert.ok(
    entirePatch >= underDrill + 800,
    `entire_patch (${entirePatch}) must include contiguous adjacent ore tiles beyond drill footprint (${underDrill})`
  );
  assert.ok(drill.id > 0);
});

test('PR 4A-4: Decider 2.0 per-clause R/G wire source masks, AND-over-OR DNF, multi-output & SIGNAL_EACH, Selector modes, Serializer & Blueprint roundtrip', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('solar_panel', -10, 0, 0);
  engine.placeMachine('substation', -4, 0, 0);

  engine.placeMachine('constant_combinator', 0, 0, 0);
  engine.placeMachine('constant_combinator', 0, 2, 0);
  const dec = engine.placeMachine('decider_combinator', 4, 0, 0).machine!;
  const obs = engine.placeMachine('small_electric_pole', 8, 0, 0).machine!;

  engine.setMachineCircuitConfigAt(0, 0, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'signal_A', count: 10 },
        { signal: 'signal_B', count: 5 },
      ],
    },
  });
  engine.setMachineCircuitConfigAt(0, 2, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'signal_A', count: 2 },
        { signal: 'signal_B', count: 20 },
      ],
    },
  });

  assert.equal(engine.connectCircuitWireAt(0, 0, 4, 0, 'red', 1, 1), true);
  assert.equal(engine.connectCircuitWireAt(0, 2, 4, 0, 'green', 2, 2), true);
  assert.equal(engine.connectCircuitWireAt(4, 0, 8, 0, 'red', 3, 1), true);

  engine.setMachineCircuitConfigAt(4, 0, {
    deciderConfig: {
      conditions: [
        {
          leftSignal: 'signal_A',
          comparator: '>',
          rightSignal: 'signal_A',
          leftNetworks: { red: true, green: false },
          rightNetworks: { red: false, green: true },
        },
        {
          leftSignal: 'signal_B',
          comparator: '>=',
          rightConstant: 20,
          logicOp: 'AND',
          leftNetworks: { red: false, green: true },
        },
      ],
      outputs: [
        { signal: 'signal_A', copyCountFromInput: true, networks: { red: true, green: false } },
        { signal: 'signal_B', copyCountFromInput: false, constantValue: 7 },
      ],
    },
  });

  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obs.id, 'signal_A'),
    10,
    'Decider 2.0 per-output Red wire mask must emit Red A (10), not combined R+G (12)'
  );
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obs.id, 'signal_B'),
    7,
    'Decider 2.0 multi-output row must emit custom constantValue (7)'
  );

  const sel = engine.placeMachine('selector_combinator', 4, 4, 0).machine!;
  const obsSel = engine.placeMachine('small_electric_pole', 8, 4, 0).machine!;
  engine.placeMachine('constant_combinator', 0, 4, 0);
  engine.setMachineCircuitConfigAt(0, 4, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'iron_plate', count: 50 },
        { signal: 'copper_plate', count: 30 },
        { signal: 'signal_I', count: 1 },
      ],
    },
  });
  assert.equal(engine.connectCircuitWireAt(0, 4, 4, 4, 'red', 1, 1), true);
  assert.equal(engine.connectCircuitWireAt(4, 4, 8, 4, 'red', 3, 1), true);
  engine.setMachineCircuitConfigAt(4, 4, {
    selectorConfig: { mode: 'select', sortDescending: true, indexSignal: 'signal_I' },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obsSel.id, 'copper_plate'),
    30,
    'Selector select mode must exclude indexSignal from candidates and pick index 1 (copper_plate=30)'
  );

  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  const restoredDec = restored.getMachineAt(4, 0)!;
  assert.deepEqual(restoredDec.deciderConfig?.conditions[0].leftNetworks, { red: true, green: false });
  assert.deepEqual(restoredDec.deciderConfig?.conditions[0].rightNetworks, { red: false, green: true });
  assert.deepEqual(restoredDec.deciderConfig?.outputs[0].networks, { red: true, green: false });
  assert.equal(restoredDec.deciderConfig?.outputs[1].constantValue, 7);

  const { encodeFactorioBlueprintString, decodeFactorioBlueprintString } = await import(
    '../core/CapytorioBlueprintCodec'
  );
  const bpStr = await encodeFactorioBlueprintString({
    label: 'Circuits 2.0 Test',
    entries: [
      {
        dx: 0,
        dz: 0,
        toolId: 'decider_combinator',
        baseType: dec.type,
        dir: 0,
        deciderConfig: dec.deciderConfig,
      },
      {
        dx: 2,
        dz: 0,
        toolId: 'nuclear_reactor',
        baseType: 'generator',
        dir: 0,
        circuitBehavior: { readTemperature: true, temperatureSignal: 'signal_T', readFuel: true },
      },
    ],
  });
  const decodedBp = await decodeFactorioBlueprintString(bpStr);
  assert.equal(decodedBp.ok, true);
  const firstBp = decodedBp.blueprints[0]!;
  const bpDec = firstBp.entries.find((e) => e.toolId === 'decider_combinator')!;
  assert.deepEqual(bpDec.deciderConfig?.conditions[0].leftNetworks, { red: true, green: false });
  assert.deepEqual(bpDec.deciderConfig?.outputs[0].networks, { red: true, green: false });
  assert.equal(bpDec.deciderConfig?.outputs[1].constantValue, 7);
  const bpReactor = firstBp.entries.find((e) => e.toolId === 'nuclear_reactor')!;
  assert.equal(bpReactor.circuitBehavior?.readTemperature, true);
  assert.equal(bpReactor.circuitBehavior?.readFuel, true);
  assert.ok(sel.id > 0);
});

test('PR 4A-5: Pumpjack fluid-only resource readout & circuitEnabled, Tunnel circuitEnabled, Decider DNF/SIGNAL_EACH, fluid Crafter Read contents & Selector copyTargetCount blueprint roundtrip', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('solar_panel', -10, 0, 0);
  engine.placeMachine('substation', -4, 0, 0);

  // 1. Pumpjack Read resources ignores adjacent solid ore tiles & honors circuitEnabled === false
  const oreOverrides = (
    engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }
  ).demoOreOverrides;
  oreOverrides.set('20,20', { resource: 'crude_oil', initialAmount: 5000 });
  oreOverrides.set('25,20', { resource: 'crude_oil', initialAmount: 3000 });
  // Place solid iron_ore right next to the pumpjack (must NEVER contaminate pumpjack readout!)
  oreOverrides.set('21,20', { resource: 'iron_ore', initialAmount: 99999 });

  const pj = engine.placeMachine('pumpjack', 20, 20, 0).machine!;
  const polePj = engine.placeMachine('small_electric_pole', 20, 24, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(20, 20, 20, 24, 'red'), true);
  engine.setMachineCircuitConfigAt(20, 20, {
    circuitBehavior: {
      readResources: true,
      resourceReadMode: 'entire_patch',
      enableDisable: true,
      condition: { leftSignal: 'signal_Z', comparator: '>', rightConstant: 10 },
    },
  });
  engine.step(0.05);
  assert.equal(pj.circuitEnabled, false, 'Pumpjack must honor circuitEnabled === false');
  assert.equal(pj.craftProgress, 0, 'Circuit-disabled pumpjack must not advance extraction');
  const pjOil = engine.circuitNetwork.getSignalValueForMachine(polePj.id, 'crude_oil');
  assert.equal(
    pjOil,
    8000,
    `Pumpjack entire_patch must sum only fluid tiles (5000+3000=8000), never adjacent solid ore (got ${pjOil})`
  );

  // 2. Underground belt tunnel honors circuitEnabled === false
  const tIn = engine.placeMachine('underground_belt', 30, 0, 1).machine!;
  engine.placeMachine('underground_belt', 33, 0, 1);
  const poleTun = engine.placeMachine('small_electric_pole', 30, 2, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(30, 0, 30, 2, 'red'), true);
  engine.setMachineCircuitConfigAt(30, 0, {
    circuitBehavior: {
      enableDisable: true,
      condition: { leftSignal: 'signal_Z', comparator: '>', rightConstant: 5 },
    },
  });
  tIn.beltItems.push({ uid: 901, item: 'iron_plate', lane: 0, progress: 0.2, stackCount: 1 });
  engine.step(0.05);
  const progAfterFirst = tIn.beltItems[0]?.progress ?? 0;
  engine.step(0.1);
  assert.equal(
    tIn.beltItems[0]?.progress ?? 0,
    progAfterFirst,
    'Circuit-disabled underground belt tunnel must halt item progress'
  );
  assert.ok(poleTun.id > 0);

  // 3. Decider 2.0 AND-over-OR DNF precedence: (false AND false) OR (true AND true) === true,
  //    and (true) OR (true AND false) === true (whereas naive left-to-right would fail `(true OR true) AND false === false`)
  engine.placeMachine('constant_combinator', 0, 0, 0);
  engine.setMachineCircuitConfigAt(0, 0, {
    constantConfig: {
      enabled: true,
      signals: [
        { signal: 'signal_A', count: 5 },
        { signal: 'signal_B', count: 10 },
        { signal: 'signal_C', count: 0 },
      ],
    },
  });
  engine.placeMachine('decider_combinator', 4, 0, 0);
  const obsDnf = engine.placeMachine('small_electric_pole', 8, 0, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(0, 0, 4, 0, 'red', 1, 1), true);
  assert.equal(engine.connectCircuitWireAt(4, 0, 8, 0, 'red', 3, 1), true);
  engine.setMachineCircuitConfigAt(4, 0, {
    deciderConfig: {
      conditions: [
        { leftSignal: 'signal_A', comparator: '>', rightConstant: 0 }, // true
        { leftSignal: 'signal_B', comparator: '>', rightConstant: 0, logicOp: 'OR' }, // true
        { leftSignal: 'signal_C', comparator: '>', rightConstant: 0, logicOp: 'AND' }, // false
      ],
      outputs: [
        { signal: 'signal_X', copyCountFromInput: false, constantValue: 1 },
        { signal: 'signal_anything', copyCountFromInput: false, constantValue: 99 }, // invalid wildcard must be ignored
      ],
    },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obsDnf.id, 'signal_X'),
    1,
    'DNF precedence must evaluate A OR (B AND C) as true when A is true and C is false'
  );
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obsDnf.id, 'signal_anything'),
    0,
    'Invalid SIGNAL_ANYTHING decider output must never leak onto the wire'
  );

  // 4. Decider 2.0 SIGNAL_EACH iteration
  engine.placeMachine('decider_combinator', 4, 4, 0);
  const obsEach = engine.placeMachine('small_electric_pole', 8, 4, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(0, 0, 4, 4, 'red', 1, 1), true);
  assert.equal(engine.connectCircuitWireAt(4, 4, 8, 4, 'red', 3, 1), true);
  engine.setMachineCircuitConfigAt(4, 4, {
    deciderConfig: {
      conditions: [{ leftSignal: 'signal_each', comparator: '>=', rightConstant: 6 }],
      outputs: [{ signal: 'signal_each', copyCountFromInput: true }],
    },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  assert.equal(engine.circuitNetwork.getSignalValueForMachine(obsEach.id, 'signal_A'), 0);
  assert.equal(
    engine.circuitNetwork.getSignalValueForMachine(obsEach.id, 'signal_B'),
    10,
    'Decider SIGNAL_EACH must pass only signals >= 6 (signal_B=10)'
  );

  // 5. Crafting Machine Read contents includes fluid box contents + readContentsIncludeInCrafting
  const chem = engine.placeMachine('chemical_plant', 10, 10, 0, 'sulfur').machine!;
  const poleChem = engine.placeMachine('small_electric_pole', 14, 10, 0).machine!;
  assert.equal(engine.connectCircuitWireAt(10, 10, 14, 10, 'green'), true);
  engine.setMachineCircuitConfigAt(10, 10, {
    circuitBehavior: { readContents: true, readContentsIncludeInCrafting: true },
  });
  engine.step(0.05);
  // Inject water into the chemical plant's input fluidbox directly via fluidNetwork
  const chemFluidBoxes = engine.fluidNetwork.getMachineFluidSnapshots(chem.id);
  if (chemFluidBoxes.length > 0) {
    engine.fluidNetwork.pushFluidToSegment(chemFluidBoxes[0].segmentId, 'water', 60, 15);
  }
  engine.step(0.05);
  assert.ok(
    engine.circuitNetwork.getSignalValueForMachine(poleChem.id, 'water') >= 50,
    'Crafting Machine Read contents must emit connected fluid box contents (water)'
  );

  // 6. Selector copyTargetCount BlueprintCodec roundtrip
  const { encodeFactorioBlueprintString, decodeFactorioBlueprintString } = await import(
    '../core/CapytorioBlueprintCodec'
  );
  const bpStr = await encodeFactorioBlueprintString({
    label: 'Selector CopyCount Test',
    entries: [
      {
        dx: 0,
        dz: 0,
        toolId: 'selector_combinator',
        baseType: engine.getMachineAt(4, 0)!.type,
        dir: 0,
        selectorConfig: {
          mode: 'quality_transfer',
          qualityTargetSignal: 'iron_plate',
          copyTargetCount: true,
        },
      },
    ],
  });
  const decBp = await decodeFactorioBlueprintString(bpStr);
  assert.equal(decBp.ok, true);
  assert.equal(decBp.blueprints[0]!.entries[0].selectorConfig?.copyTargetCount, true);
});

test('Wave 5.5: Programmable speaker signalValueIsPitch dynamic MIDI mapping & instrumentId selection', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('substation', 0, 0, 0);
  engine.placeMachine('solar_panel', -4, 0, 0);

  const comb = engine.placeMachine('constant_combinator', 2, 0, 0).machine!;
  const spk = engine.placeMachine('programmable_speaker', 4, 0, 0).machine!;
  assert.ok(comb && spk);
  assert.equal(engine.connectCircuitWireAt(2, 0, 4, 0, 'red'), true);

  engine.setMachineCircuitConfigAt(4, 0, {
    speakerConfig: {
      enabled: true,
      noteMidi: 60,
      signalValueIsPitch: true,
      instrumentId: 'piano',
      globalPlayback: true,
      showAlert: false,
    },
    circuitBehavior: {
      enableDisable: true,
      condition: { leftSignal: 'signal_A', comparator: '>', rightConstant: 0 },
    },
  });

  // Signal A = 1 -> Factorio 1-indexed pitch -> MIDI 48 (C3) on piano
  engine.setMachineCircuitConfigAt(2, 0, {
    constantConfig: { enabled: true, signals: [{ signal: 'signal_A', count: 1 }] },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  const events: ReturnType<typeof engine.drainSpeakerEvents> = [];
  engine.drainSpeakerEvents(events);
  assert.equal(events.length, 1);
  assert.equal(events[0].noteMidi, 48, 'Signal 1 must map to MIDI 48');
  assert.equal(events[0].instrumentId, 'piano');

  // Steady signal must not spam
  engine.step(0.05);
  engine.drainSpeakerEvents(events);
  assert.equal(events.length, 0);

  // Pitch step Signal A = 22 -> MIDI 69 (A4) re-triggers cleanly
  engine.setMachineCircuitConfigAt(2, 0, {
    constantConfig: { enabled: true, signals: [{ signal: 'signal_A', count: 22 }] },
  });
  for (let i = 0; i < 3; i++) engine.step(0.05);
  engine.drainSpeakerEvents(events);
  assert.equal(events.length, 1, 'Changing pitch signal must emit next note');
  assert.equal(events[0].noteMidi, 69, 'Signal 22 must map to MIDI 69 (A4)');
  assert.equal(events[0].instrumentId, 'piano');
});
