import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAPYTORIO_BEACON_SPEC,
  CAPYTORIO_MODULE_EFFECTS,
  CAPYTORIO_MODULE_IDS,
  RECIPE_BY_ID,
  getCapytorioItemMeta,
  getCapytorioItemStackSize,
} from '../CapytorioData';
import { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
import { CapytorioHeatNetwork } from './CapytorioHeatNetwork';
import {
  computeFactorio20BeaconTransmissionScale,
  computeRecyclerSalvageOutputs,
  decodeQualityItemKey,
  encodeQualityItemKey,
  getCapytorioQualityInfo,
  getMaxUnlockedQuality,
  rollCapytorioQualityUpgrade,
  scaleModuleDeltaForQuality,
} from './CapytorioQualitySystem';

test('Quality System: 5-tier Factorio 2.0 encoding, metadata, caps, beacons & recycler salvage', () => {
  // Bare key for normal, @quality suffix for higher tiers
  assert.equal(encodeQualityItemKey('iron_plate', 'normal'), 'iron_plate');
  assert.equal(encodeQualityItemKey('iron_plate', 'uncommon'), 'iron_plate@uncommon');
  assert.equal(encodeQualityItemKey('iron_plate', 'legendary'), 'iron_plate@legendary');

  const decNormal = decodeQualityItemKey('iron_plate');
  assert.equal(decNormal.itemId, 'iron_plate');
  assert.equal(decNormal.quality, 'normal');

  const decEpic = decodeQualityItemKey('iron_plate@epic');
  assert.equal(decEpic.itemId, 'iron_plate');
  assert.equal(decEpic.quality, 'epic');

  // Metadata and stack size resolve seamlessly from base item
  assert.equal(getCapytorioItemStackSize('iron_plate@rare'), getCapytorioItemStackSize('iron_plate'));
  const rareMeta = getCapytorioItemMeta('iron_plate@rare');
  assert.ok(rareMeta.name.includes('Rare'));

  // Unlocked quality caps from researched tech set
  assert.equal(getMaxUnlockedQuality(new Set()), 'normal');
  assert.equal(getMaxUnlockedQuality(new Set(['quality_module'])), 'rare');
  assert.equal(getMaxUnlockedQuality(new Set(['quality_module', 'epic_quality'])), 'epic');
  assert.equal(
    getMaxUnlockedQuality(new Set(['quality_module', 'epic_quality', 'legendary_quality'])),
    'legendary'
  );

  // Quality stat multipliers (1.0, 1.3, 1.6, 1.9, 2.5) and drill resource drain
  assert.equal(getCapytorioQualityInfo('normal').statMultiplier, 1.0);
  assert.equal(getCapytorioQualityInfo('uncommon').statMultiplier, 1.3);
  assert.equal(getCapytorioQualityInfo('legendary').statMultiplier, 2.5);
  assert.ok(getCapytorioQualityInfo('legendary').miningDrillDrainMultiplier < 0.25);

  // Quality upgrade chain roll respects cap and deterministic RNG
  assert.equal(rollCapytorioQualityUpgrade('normal', 0.2, 'normal', () => 0.0), 'normal');
  assert.equal(rollCapytorioQualityUpgrade('normal', 0.2, 'rare', () => 0.0), 'rare');
  assert.equal(rollCapytorioQualityUpgrade('normal', 0.2, 'legendary', () => 0.0), 'legendary');
  assert.equal(rollCapytorioQualityUpgrade('normal', 0.2, 'legendary', () => 0.99), 'normal');

  // Factorio 2.0 diminishing-return Beacon transmission: 1.5 / sqrt(n)
  assert.equal(CAPYTORIO_BEACON_SPEC.moduleSlots, 2);
  assert.ok(Math.abs(computeFactorio20BeaconTransmissionScale(1) - 1.5) < 1e-6);
  assert.ok(Math.abs(computeFactorio20BeaconTransmissionScale(4) - 0.75) < 1e-6);
  assert.ok(Math.abs(scaleModuleDeltaForQuality(0.1, 'legendary') - 0.25) < 1e-6);

  // All 12 T1-T3 + Quality modules registered with exact Factorio 2.1.25 effects
  assert.equal(CAPYTORIO_MODULE_IDS.length, 12);
  assert.equal(CAPYTORIO_MODULE_EFFECTS.speed_module.speedDelta, 0.2);
  assert.equal(CAPYTORIO_MODULE_EFFECTS.speed_module_3.speedDelta, 0.5);
  assert.equal(CAPYTORIO_MODULE_EFFECTS.efficiency_module_3.powerDelta, -0.5);
  assert.equal(CAPYTORIO_MODULE_EFFECTS.productivity_module.prodDelta, 0.04);
  assert.equal(CAPYTORIO_MODULE_EFFECTS.productivity_module_3.prodDelta, 0.1);
  assert.equal(CAPYTORIO_MODULE_EFFECTS.quality_module.qualityDelta, 0.01);
  assert.equal(CAPYTORIO_MODULE_EFFECTS.quality_module_3.qualityDelta, 0.025);

  // Recycler 25% salvage with guaranteed roll RNG -> recovers ingredients & rolls quality upgrade
  const salvage = computeRecyclerSalvageOutputs(
    'iron_gear_wheel',
    'normal',
    0.5,
    'rare',
    () => 0.0
  );
  assert.ok(salvage.length >= 1);
  assert.equal(salvage[0].item, 'iron_plate');
  assert.equal(salvage[0].quality, 'rare');
});

test('Heat Network: Nuclear Reactor neighbor bonus, Heat Pipe conduction & Heat Exchanger draw', () => {
  const heat = new CapytorioHeatNetwork();
  // Two orthogonally aligned 5x5 nuclear reactors side-by-side at (0,0) and (5,0) -> +100% neighbor bonus each!
  // Plus a 1x1 heat pipe at (10,2) and a 3x2 heat exchanger at (11,1)
  const nodes = [
    { id: 1, type: 'generator' as const, variantItemId: 'nuclear_reactor', gx: 0, gz: 0, dir: 0 as const, fuelTimer: 180, inputBuffer: {}, outputBuffer: {} },
    { id: 2, type: 'generator' as const, variantItemId: 'nuclear_reactor', gx: 5, gz: 0, dir: 0 as const, fuelTimer: 180, inputBuffer: {}, outputBuffer: {} },
    { id: 3, type: 'chest' as const, variantItemId: 'heat_pipe', gx: 10, gz: 2, dir: 0 as const, fuelTimer: 0, inputBuffer: {}, outputBuffer: {} },
    { id: 4, type: 'boiler' as const, variantItemId: 'heat_exchanger', gx: 11, gz: 1, dir: 0 as const, fuelTimer: 0, inputBuffer: {}, outputBuffer: {} },
  ];
  heat.syncFromMachines(nodes);
  assert.equal(heat.getMachineNeighborBonus(1), 1);
  assert.equal(heat.getMachineNeighborBonus(2), 1);

  // 2 x 80 MW = 160 MW across 22 MJ/C heat capacity = 7.27 C/s -> 90s reaches ~669 C
  for (let i = 0; i < 900; i++) {
    heat.step(0.1);
  }
  const reactorTemp = heat.getMachineTemperatureC(1);
  const pipeTemp = heat.getMachineTemperatureC(3);
  const exchangerTemp = heat.getMachineTemperatureC(4);
  assert.ok(reactorTemp > 600, `Expected reactor > 600 C, got ${reactorTemp}`);
  assert.ok(pipeTemp > 500, `Expected heat pipe > 500 C, got ${pipeTemp}`);
  assert.ok(exchangerTemp >= 500, `Expected heat exchanger >= 500 C, got ${exchangerTemp}`);

  const drawnMj = heat.drawHeatForExchanger(4, 1.0);
  assert.ok(drawnMj > 0.5, `Expected heat exchanger to draw thermal energy, got ${drawnMj}`);
});

test('Factory Engine: Nuclear fuel burn, Recycler salvage, Uranium processing & v6 quality roundtrip', () => {
  const engine = new CapytorioFactoryEngine();
  // Hydrate unlocked techs cleanly via v6 state
  const baseState = engine.serialize();
  baseState.unlockedTechs = ['nuclear_power', 'quality_module', 'recycling', 'uranium_processing'];
  engine.hydrate(baseState);
  engine.addPocketItem('nuclear_reactor', 2);
  engine.addPocketItem('uranium_fuel_cell', 4);
  engine.addPocketItem('recycler', 2);
  engine.addPocketItem('quality_module_3', 8);
  engine.addPocketItem('assembling_machine_2', 2);
  engine.addPocketItem('centrifuge', 2);
  engine.addPocketItem('substation', 2);

  // Place Nuclear Reactor at (10, 10) and feed uranium_fuel_cell
  const rRes = engine.placeMachine('nuclear_reactor', 10, 10, 0);
  assert.ok(rRes.ok && rRes.machine);
  rRes.machine.inputBuffer.uranium_fuel_cell = 2;
  // 40 MW / 10 MJ/C = 4 C/s -> 30s raises temperature by +120 C (15 -> 135 C)
  for (let i = 0; i < 300; i++) engine.step(0.1);
  assert.ok(rRes.machine.fuelTimer > 150 && rRes.machine.fuelTimer < 185, `Expected fuelTimer ~170s, got ${rRes.machine.fuelTimer}`);
  assert.ok(
    engine.heatNetwork.getMachineTemperatureC(rRes.machine.id) > 100,
    `Nuclear reactor should heat up above 100 C, got ${engine.heatNetwork.getMachineTemperatureC(rRes.machine.id)}`
  );

  // Place Recycler powered by Landing Pad hub near (2, 2)
  const recRes = engine.placeMachine('recycler', 2, 2, 1);
  assert.ok(recRes.ok && recRes.machine);
  assert.ok(engine.installModuleOnMachine(2, 2, 'quality_module_3').ok);
  recRes.machine.inputBuffer.iron_gear_wheel = 4;
  for (let i = 0; i < 80; i++) engine.step(0.1);
  assert.ok((recRes.machine.inputBuffer.iron_gear_wheel ?? 0) < 4, 'Recycler should consume input items');

  // Verify Uranium Processing recipe has 0.7% / 99.3% probability solidResults
  const uProc = RECIPE_BY_ID.get('uranium_processing');
  assert.ok(uProc && uProc.solidResults && uProc.solidResults.length === 2);
  assert.ok(Math.abs((uProc.solidResults[0].probability ?? 0) - 0.007) < 1e-6);

  // Verify Recipe Quality selection and v6 save/hydrate roundtrip
  const asmRes = engine.placeMachine('assembling_machine_2', -6, 2, 1, 'iron_gear_wheel');
  assert.ok(asmRes.ok && asmRes.machine);
  assert.ok(engine.setMachineRecipeQualityAt(-6, 2, 'uncommon'));
  assert.equal(asmRes.machine.recipeQuality, 'uncommon');
  // Uncommon iron_plate crafts uncommon iron_gear_wheel when recipeQuality is uncommon
  asmRes.machine.inputBuffer['iron_plate@uncommon'] = 4;
  for (let i = 0; i < 40; i++) engine.step(0.1);
  assert.ok(
    (asmRes.machine.outputBuffer['iron_gear_wheel@uncommon'] ?? 0) >= 1,
    'Assembler set to uncommon quality should craft uncommon iron_gear_wheel from uncommon plates'
  );

  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  const restoredAsm = restored.getMachineAt(-6, 2);
  assert.ok(restoredAsm);
  assert.equal(restoredAsm.recipeQuality, 'uncommon');
  assert.ok((restoredAsm.outputBuffer['iron_gear_wheel@uncommon'] ?? 0) >= 1);
});

test('Factory Engine: Free Build Mode bypasses tech, ingredient, and stock gates and restores cleanly when disabled', () => {
  const engine = new CapytorioFactoryEngine();
  assert.equal(engine.freeBuildMode, false);
  assert.equal(engine.getUiSnapshot().freeBuildMode, false);
  assert.equal(engine.getUiSnapshot().maxUnlockedQuality, 'normal');

  // Normal mode blocks unresearched recipes, 0-stock placement, and free item grants
  assert.equal(engine.isRecipeUnlocked('nuclear_reactor'), false);
  assert.equal(engine.isRecipeUnlocked('uranium_fuel_cell'), false);
  assert.equal(engine.grantFreePocketItem('uranium_ore', 25), false);
  const blockedPlace = engine.placeMachine('nuclear_reactor', 10, 10, 0);
  assert.equal(blockedPlace.ok, false);

  // Enable Free Build Mode
  engine.freeBuildMode = true;
  const freeSnap = engine.getUiSnapshot();
  assert.equal(freeSnap.freeBuildMode, true);
  assert.equal(freeSnap.maxUnlockedQuality, 'legendary');
  assert.equal(engine.isRecipeUnlocked('nuclear_reactor'), true);
  assert.equal(engine.isRecipeUnlocked('uranium_fuel_cell'), true);
  assert.ok(freeSnap.unlockedRecipes.includes('nuclear_reactor'));

  // 1. Place locked buildings with 0 pocket stock without deducting stock
  assert.equal(engine.getUiSnapshot().pocketItems.nuclear_reactor ?? 0, 0);
  const reactorRes = engine.placeMachine('nuclear_reactor', 10, 10, 0);
  assert.ok(reactorRes.ok && reactorRes.machine, `Expected free nuclear_reactor placement: ${reactorRes.reason}`);
  assert.equal(engine.getUiSnapshot().pocketItems.nuclear_reactor ?? 0, 0);

  const recyclerRes = engine.placeMachine('recycler', 2, 2, 1);
  assert.ok(recyclerRes.ok && recyclerRes.machine, `Expected free recycler placement: ${recyclerRes.reason}`);

  const combRes = engine.placeMachine('arithmetic_combinator', -4, 4, 0);
  assert.ok(combRes.ok && combRes.machine, `Expected free combinator placement: ${combRes.reason}`);

  // 2. Instant zero-ingredient crafting (including non-pocketCraftable recipes) capped at 50 batches
  const beforeCells = engine.getUiSnapshot().pocketItems.uranium_fuel_cell ?? 0;
  const craftRes = engine.enqueuePocketCraft('uranium_fuel_cell', 9999);
  assert.equal(craftRes.ok, true);
  assert.equal(craftRes.queuedBatches, 50);
  assert.equal(engine.getUiSnapshot().pocketItems.uranium_fuel_cell, beforeCells + 50 * 10);

  // 3. Free item grant spawns solids and rejects fluids
  assert.equal(engine.grantFreePocketItem('uranium_ore', 25), true);
  assert.equal(engine.getUiSnapshot().pocketItems.uranium_ore, 25);
  assert.equal(engine.grantFreePocketItem('water', 10), false);

  // 4. Free module socketing, armor/equipment installation, repair, and blueprint placement
  assert.equal(engine.getUiSnapshot().pocketItems.quality_module_3 ?? 0, 0);
  assert.equal(engine.installModuleOnMachine(2, 2, 'quality_module_3').ok, true);
  assert.equal(engine.getUiSnapshot().pocketItems.quality_module_3 ?? 0, 0);

  assert.equal(engine.equipArmor('power_armor_mk2'), true);
  assert.equal(engine.installEquipmentModule('exoskeleton_equipment', 0, 0), true);
  assert.equal(engine.useRepairPackAt(2, 2).ok, true);

  // 5. Disabling Free Build Mode cleanly restores normal tech & stock enforcement
  engine.freeBuildMode = false;
  assert.equal(engine.getUiSnapshot().freeBuildMode, false);
  assert.equal(engine.getUiSnapshot().maxUnlockedQuality, 'normal');
  assert.equal(engine.isRecipeUnlocked('nuclear_reactor'), false);
  assert.equal(engine.grantFreePocketItem('iron_ore', 10), false);
  const blockedAgain = engine.placeMachine('roboport', 16, 10, 0);
  assert.equal(blockedAgain.ok, false);
});

