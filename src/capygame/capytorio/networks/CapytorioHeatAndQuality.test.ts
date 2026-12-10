import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CAPYTORIO_BEACON_SPEC,
  CAPYTORIO_MODULE_EFFECTS,
  CAPYTORIO_MODULE_IDS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_TILE_SIZE,
  RECIPE_BY_ID,
  ensureCapytorioCatalogLoaded,
  getCapytorioBaseFootprint,
  getCapytorioBurnerFuelDurationSec,
  getCapytorioFuelEnergyMj,
  getCapytorioFuelInventoryMaxCount,
  getCapytorioInserterFuelInsertLimit,
  getCapytorioItemMeta,
  getCapytorioItemStackSize,
  isCapytorioBurnerMachine,
  isCapytorioChemicalFuelItem,
  isCapytorioMachineFuelBufferItem,
} from '../core/CapytorioData';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from '../sim/CapytorioSurfaceState';
import {
  resetActiveCapytorioMapGenToDefault,
  setActiveCapytorioPlanet,
} from '../mapgen/CapytorioTerrainGen';
import { resolveMachineVisualScale } from '../render/CapytorioMeshBuilder';
import {
  DEDICATED_CAPYTORIO_VARIANT_MODELS,
  buildDedicatedVariantModel,
  variantSkipsDefaultPlinth,
} from '../render/CapytorioVariantModels';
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

  // All 12 T1-T3 + Quality modules registered with exact Factorio 2.1.26 effects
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
  // Hydrate unlocked techs cleanly via Envelope v1 state
  const baseState = engine.serialize();
  baseState.player.unlockedTechs = ['nuclear_power', 'quality_module', 'recycling', 'uranium_processing'];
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
  const blockedAgain = engine.placeMachine('beeport', 16, 10, 0);
  assert.equal(blockedAgain.ok, false);
});

test('Heat Pipes: 4-way neighbor masks connect to nuclear reactors & adjacent pipes, and smart drag lays continuous lines', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.selectedTool = 'heat_pipe';
  assert.equal(engine.isPipeToolSelected(), true, 'heat_pipe must enable smart pipe drag');

  // Place a 5x5 Nuclear Reactor covering gx=10..14, gz=10..14
  const reactorRes = engine.placeMachine('nuclear_reactor', 10, 10, 0);
  assert.ok(reactorRes.ok && reactorRes.machine);

  // Start smart drag directly on the reactor edge (14, 12) and drag East to (18, 12) then South to (18, 14)
  const session = engine.createSmartPipeDragSession('heat_pipe', 14, 12);
  assert.ok(session, 'Smart drag starting on a nuclear reactor must open a heat_pipe session');
  assert.equal(session.undergroundToolId, null);

  const dragEast = engine.stepSmartPipeDrag(session, 18, 12);
  assert.equal(dragEast.changed, true);
  assert.equal(dragEast.placedDelta, 4, 'Should place 4 heat pipes along gx=15..18, gz=12');

  const dragSouth = engine.stepSmartPipeDrag(session, 18, 14);
  assert.equal(dragSouth.changed, true);
  assert.equal(dragSouth.placedDelta, 2, 'Should turn corner and place 2 heat pipes along gz=13..14');

  engine.ensureHeatNetworkSynced();

  // Pipe at (15, 12) touches Nuclear Reactor to the West (bit 3 = 8) and Heat Pipe to the East (bit 1 = 2)
  const firstPipe = engine.getMachineAt(15, 12);
  assert.ok(firstPipe && firstPipe.variantItemId === 'heat_pipe');
  assert.equal(engine.heatNetwork.getHeatPipeNeighborMask(firstPipe.id), 2 | 8);
  assert.equal(
    engine.heatNetwork.getHeatPipeBuildingNeighborMask(firstPipe.id),
    8,
    'West neighbor must be flagged as a multi-tile thermal building for flush reactor coupling'
  );

  // Corner pipe at (18, 12) connects West (8) and South (4)
  const cornerPipe = engine.getMachineAt(18, 12);
  assert.ok(cornerPipe && cornerPipe.variantItemId === 'heat_pipe');
  assert.equal(engine.heatNetwork.getHeatPipeNeighborMask(cornerPipe.id), 4 | 8);
  assert.equal(engine.heatNetwork.getHeatPipeBuildingNeighborMask(cornerPipe.id), 0);

  // Tail pipe at (18, 14) connects North (1) only
  const tailPipe = engine.getMachineAt(18, 14);
  assert.ok(tailPipe && tailPipe.variantItemId === 'heat_pipe');
  assert.equal(engine.heatNetwork.getHeatPipeNeighborMask(tailPipe.id), 1);
});

test('3D Model Footprint Guard: all 43 dedicated buildings fit their exact tile footprints and heat_exchanger is not a coal burner', () => {
  // Heat exchanger is heated via heat pipes (>= 500 C), never coal/wood fuel
  assert.equal(isCapytorioBurnerMachine({ type: 'boiler', variantItemId: 'heat_exchanger' }), false);
  assert.equal(isCapytorioBurnerMachine({ type: 'boiler', variantItemId: 'boiler' }), true);
  assert.equal(isCapytorioBurnerMachine({ type: 'boiler', variantItemId: 'heating_tower' }), true);

  const dummyMat = new THREE.MeshStandardMaterial();
  const mats = new Proxy({} as Record<string, THREE.Material>, {
    get: () => dummyMat,
  });
  const ctx = {
    getCachedGeo: (_k: string, fn: () => THREE.BufferGeometry) => fn(),
    chamferedBox: (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d),
    mergeGeos: (geos: THREE.BufferGeometry[]) =>
      mergeGeometries(
        geos.map((g) => (g.index ? g.toNonIndexed() : g)),
        false
      )!,
    mats: mats as unknown as Parameters<typeof buildDedicatedVariantModel>[2]['mats'],
    accentMat: dummyMat,
    accentMeshes: [] as THREE.Mesh[],
  };
  const scaleOut: [number, number, number] = [1, 1, 1];
  const sz = new THREE.Vector3();

  for (const variantId of DEDICATED_CAPYTORIO_VARIANT_MODELS) {
    const spec = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[variantId];
    assert.ok(spec, `Dedicated variant ${variantId} must have a placeable spec`);
    const fp = getCapytorioBaseFootprint(spec.baseType, variantId);
    const g = new THREE.Group();
    const built = buildDedicatedVariantModel(variantId, g, ctx);
    assert.equal(built, true, `Dedicated model builder must return true for ${variantId}`);

    resolveMachineVisualScale(spec.baseType, variantId, fp.width, fp.height, scaleOut);
    g.scale.set(scaleOut[0], scaleOut[1], scaleOut[2]);
    g.updateMatrixWorld(true);
    new THREE.Box3().setFromObject(g).getSize(sz);

    const targetW = fp.width * CAPYTORIO_TILE_SIZE;
    const targetH = fp.height * CAPYTORIO_TILE_SIZE;
    const ratioX = sz.x / targetW;
    const ratioZ = sz.z / targetH;
    assert.ok(
      ratioX <= 1.06 && ratioZ <= 1.06,
      `${variantId} (${fp.width}x${fp.height}) exceeds tile footprint: actual ${sz.x.toFixed(2)}x${sz.z.toFixed(2)}m vs target ${targetW}x${targetH}m (ratio ${ratioX.toFixed(2)}x${ratioZ.toFixed(2)})`
    );
    assert.ok(
      ratioX >= 0.25 && ratioZ >= 0.25,
      `${variantId} (${fp.width}x${fp.height}) is unexpectedly tiny: ratio ${ratioX.toFixed(2)}x${ratioZ.toFixed(2)}`
    );
  }

  // Spot-check Milestone 1 multi-tile buildings specifically for tight footprint fit & native plinth skipping
  for (const id of [
    'heat_exchanger',
    'heating_tower',
    'recycler',
    'arithmetic_combinator',
    'decider_combinator',
    'constant_combinator',
    'selector_combinator',
  ] as const) {
    assert.equal(variantSkipsDefaultPlinth(id), true, `${id} should skip generic 1x1 plinth`);
  }

  // Verify 4x4 beeport scales cleanly into its 10x10m footprint (0.70..0.95)
  const roboGroup = new THREE.Group();
  buildDedicatedVariantModel('beeport', roboGroup, ctx);
  resolveMachineVisualScale('chest', 'beeport', 4, 4, scaleOut);
  roboGroup.scale.set(scaleOut[0], scaleOut[1], scaleOut[2]);
  roboGroup.updateMatrixWorld(true);
  new THREE.Box3().setFromObject(roboGroup).getSize(sz);
  assert.ok(
    sz.x >= 7.0 && sz.x <= 9.8 && sz.z >= 7.0 && sz.z <= 9.8,
    `4x4 beeport should fill ~7.6-7.8m of its 10x10m footprint, got ${sz.x.toFixed(2)}x${sz.z.toFixed(2)}m`
  );
  dummyMat.dispose();
});

test('Quickbar Items & Chest Transfer: pin fuel to quick slots, move items between pocket & chest, and fuel nuclear reactors', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('iron_chest', 2);
  engine.addPocketItem('uranium_fuel_cell', 25);
  engine.addPocketItem('nuclear_reactor', 1);

  // 1. Pin non-placeable uranium_fuel_cell to Quickbar Slot 1 & verify persistence across save/hydrate
  assert.equal(engine.equipPlaceableTool('uranium_fuel_cell', true), true);
  assert.equal(engine.selectedTool, 'uranium_fuel_cell');
  assert.equal(engine.getRecentTools()[0], 'uranium_fuel_cell');

  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(
    restored.getRecentTools()[0],
    'uranium_fuel_cell',
    'Pinned non-placeable quickbar item must persist across save/hydrate'
  );

  // 2. Deposit items from pocket into an Iron Chest respecting red-bar slot limit
  const chestRes = engine.placeMachine('iron_chest', 6, 6, 0);
  assert.ok(chestRes.ok && chestRes.machine);
  // Limit chest to 1 slot (uranium_fuel_cell stack size = 50)
  engine.setChestSlotLimitAt(6, 6, 1);

  const dep1 = engine.depositPocketItemToChest(6, 6, 'uranium_fuel_cell', 10);
  assert.equal(dep1, 10);
  assert.equal(chestRes.machine.outputBuffer.uranium_fuel_cell, 10);
  assert.equal(engine.getUiSnapshot().pocketItems.uranium_fuel_cell, 15);

  // 3. Withdraw specific item count from chest back to pocket
  const taken = engine.withdrawChestItemToPocket(6, 6, 'uranium_fuel_cell', 4);
  assert.equal(taken, 4);
  assert.equal(chestRes.machine.outputBuffer.uranium_fuel_cell, 6);
  assert.equal(engine.getUiSnapshot().pocketItems.uranium_fuel_cell, 19);

  // 4. Direct nuclear reactor fuel loading via insertPocketFuelToGenerator
  const reactorRes = engine.placeMachine('nuclear_reactor', 12, 6, 0);
  assert.ok(reactorRes.ok && reactorRes.machine);
  const loaded = engine.insertPocketFuelToGenerator(12, 6, 5);
  assert.equal(loaded, 5);
  assert.equal(reactorRes.machine.inputBuffer.uranium_fuel_cell, 5);
  assert.equal(engine.getUiSnapshot().pocketItems.uranium_fuel_cell, 14);

  // 5. Free Build Mode lets players deposit into chest even with 0 pocket stock (clamped to chest capacity)
  engine.freeBuildMode = true;
  assert.equal(engine.getUiSnapshot().pocketItems.nuclear_fuel ?? 0, 0);
  const freeDep = engine.depositPocketItemToChest(6, 6, 'uranium_fuel_cell', 100);
  assert.equal(freeDep, 44, '1-slot chest with 6/50 fuel cells should accept exactly 44 more');
  assert.equal(chestRes.machine.outputBuffer.uranium_fuel_cell, 50);

  // 6. Auto-collect (standing right next to chest) must NOT vacuum manually stocked chests,
  //    must persist manualDepositHold across serialize/hydrate, and must skip inspected & logistic chests.
  const chestLocalX = (6 + 0.5) * CAPYTORIO_TILE_SIZE;
  const chestLocalZ = (6 + 0.5) * CAPYTORIO_TILE_SIZE;
  assert.equal(
    engine.collectFromNearbyChestsAndOutputs(chestLocalX, chestLocalZ, 4.0, true),
    0,
    'Walk-by auto-collect must not steal items manually deposited into a supply chest'
  );
  assert.equal(chestRes.machine.outputBuffer.uranium_fuel_cell, 50);
  assert.equal(
    engine.collectAllChestsAndOutputs(),
    0,
    'Collect Outputs must not drain a manually stocked supply chest'
  );
  assert.equal(chestRes.machine.outputBuffer.uranium_fuel_cell, 50);

  // Save/hydrate roundtrip must preserve manualDepositHold
  const savedWithHold = engine.serialize();
  const restoredHold = new CapytorioFactoryEngine(savedWithHold);
  assert.equal(
    restoredHold.collectFromNearbyChestsAndOutputs(chestLocalX, chestLocalZ, 4.0, true),
    0,
    'Saved manually stocked chest must remain protected from walk-by auto-collect after reload'
  );
  assert.equal(restoredHold.getMachineAt(6, 6)?.outputBuffer.uranium_fuel_cell, 50);

  // Explicit Take All clears the chest AND resets manualDepositHold so inserter outputs can auto-collect later
  const takenAll = restoredHold.takeMachineOutputsToPocket(6, 6);
  assert.equal(takenAll, 50);
  const restoredChest = restoredHold.getMachineAt(6, 6)!;
  assert.equal(restoredChest.manualDepositHold, false);
  restoredChest.outputBuffer.iron_plate = 12;
  assert.equal(
    restoredHold.collectFromNearbyChestsAndOutputs(chestLocalX, chestLocalZ, 4.0, true),
    12,
    'Regular output chest resumes normal walk-by auto-collect after Take All'
  );

  // Logistic chests (e.g. requester_chest) are never auto-vacuumed by walk-by pickup or Collect Outputs
  restoredHold.freeBuildMode = true;
  const reqRes = restoredHold.placeMachine('requester_chest', 8, 6, 0);
  assert.ok(reqRes.ok && reqRes.machine);
  reqRes.machine.outputBuffer.uranium_fuel_cell = 10;
  const reqLocalX = (8 + 0.5) * CAPYTORIO_TILE_SIZE;
  const reqLocalZ = (6 + 0.5) * CAPYTORIO_TILE_SIZE;
  assert.equal(
    restoredHold.collectFromNearbyChestsAndOutputs(reqLocalX, reqLocalZ, 4.0, true),
    0,
    'Logistic chests must not be vacuumed by walk-by auto-collect'
  );
  assert.equal(
    restoredHold.collectAllChestsAndOutputs(),
    0,
    'Logistic chests must not be drained by Collect Outputs'
  );
  assert.equal(reqRes.machine.outputBuffer.uranium_fuel_cell, 10);
});

test('Nuclear Reactor: inserters load fuel & extract spent fuel, corner heat pipes connect, and adjacent reactors link for bonus', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // Power the inserters with a Substation (6..7, 4..5) + 3x3 Solar Panel (2..4, 4..6)
  assert.equal(engine.placeMachine('substation', 6, 4, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 2, 4, 0).ok, true);

  // Input Iron Chest (8, 10) -> East Inserter (9, 10) -> 5x5 Nuclear Reactor A (10..14, 8..12)
  // -> East Inserter (15, 10) -> Output Iron Chest (16, 10)
  const inChestRes = engine.placeMachine('iron_chest', 8, 10, 0);
  const inInsRes = engine.placeMachine('inserter', 9, 10, 1); // facing East (+X)
  const reactorARes = engine.placeMachine('nuclear_reactor', 10, 8, 0);
  const outInsRes = engine.placeMachine('inserter', 15, 10, 1); // facing East (+X)
  const outChestRes = engine.placeMachine('iron_chest', 16, 10, 0);
  assert.ok(inChestRes.ok && inInsRes.ok && reactorARes.ok && outInsRes.ok && outChestRes.ok);

  // Before fueling: Reactor reports No Fuel, 50-cell Fuel Input & Spent Fuel capacities
  const idleSnap = engine.inspectTileSnapshot(10, 8).machine!;
  assert.equal(idleSnap.status, 'No Fuel');
  assert.equal(idleSnap.inputCapacity, 50);
  assert.equal(idleSnap.outputCapacity, 50);

  // Stock input chest with uranium_fuel_cell and step simulation -> inserter must feed reactor & ignite it
  assert.equal(engine.depositPocketItemToChest(8, 10, 'uranium_fuel_cell', 5), 5);
  for (let i = 0; i < 60; i++) {
    engine.step(0.1);
  }
  const reactorA = reactorARes.machine!;
  assert.ok(
    reactorA.fuelTimer > 0,
    `Inserter must insert uranium_fuel_cell into Nuclear Reactor and ignite it (fuelTimer=${reactorA.fuelTimer}, inBuf=${JSON.stringify(reactorA.inputBuffer)})`
  );
  assert.ok(
    (inChestRes.machine!.outputBuffer.uranium_fuel_cell ?? 0) < 5,
    'Input chest fuel cell count must decrease as inserter loads reactor'
  );
  const activeSnap = engine.inspectTileSnapshot(10, 8).machine!;
  assert.equal(activeSnap.status, 'Working');
  assert.ok((activeSnap.heatOutputMw ?? 0) >= 40, `Expected >= 40 MW thermal output, got ${activeSnap.heatOutputMw}`);

  // Fast-forward current fuel cell to completion so reactor ejects depleted_uranium_fuel_cell into outputBuffer,
  // then verify output inserter extracts spent fuel from reactor into output chest!
  reactorA.fuelTimer = 0.05;
  for (let i = 0; i < 60; i++) {
    engine.step(0.1);
  }
  assert.ok(
    (outChestRes.machine!.outputBuffer.depleted_uranium_fuel_cell ?? 0) >= 1,
    `Output inserter must pull depleted_uranium_fuel_cell out of Nuclear Reactor into output chest (reactorOut=${JSON.stringify(reactorA.outputBuffer)}, chestOut=${JSON.stringify(outChestRes.machine!.outputBuffer)})`
  );

  // Corner heat pipe connections on Reactor A (10..14, 8..12):
  // Corner port at North-West corner (10, 7) -> South bit (4) must connect to Reactor A!
  // Blank-wall tile at (11, 7) (offset 1) -> must NOT connect to Reactor A!
  const cornerPipeRes = engine.placeMachine('heat_pipe', 10, 7, 0);
  const wallPipeRes = engine.placeMachine('heat_pipe', 11, 7, 0);
  assert.ok(cornerPipeRes.ok && cornerPipeRes.machine && wallPipeRes.ok && wallPipeRes.machine);
  engine.ensureHeatNetworkSynced();
  const cornerMask = engine.heatNetwork.getHeatPipeBuildingNeighborMask(cornerPipeRes.machine.id);
  assert.equal(
    (cornerMask & 4) !== 0,
    true,
    `Heat pipe at NW corner (10, 7) must connect South into Reactor A corner port (mask=${cornerMask})`
  );
  const wallMask = engine.heatNetwork.getHeatPipeBuildingNeighborMask(wallPipeRes.machine.id);
  assert.equal(
    (wallMask & 4) === 0,
    true,
    `Heat pipe at non-port offset 1 (11, 7) must not connect into Reactor A blank wall (mask=${wallMask})`
  );

  // Place Reactor B flush South of Reactor A at (10, 13) -> links seam + gives +100% bonus when both active
  const reactorBRes = engine.placeMachine('nuclear_reactor', 10, 13, 0);
  assert.ok(reactorBRes.ok && reactorBRes.machine);
  engine.ensureHeatNetworkSynced();
  assert.equal(engine.heatNetwork.getLinkedReactorSeams().length, 1, 'Adjacent aligned reactors must form 1 linked seam');
  assert.equal(engine.inspectTileSnapshot(10, 8).machine?.heatLinkedReactors, 1);
  assert.equal(engine.inspectTileSnapshot(10, 13).machine?.heatLinkedReactors, 1);

  // Fuel Reactor B and step -> both reactors get +100% neighbor bonus (80 MW each) and conduct heat to NW corner pipe
  assert.equal(engine.insertPocketFuelToGenerator(10, 13, 2), 2);
  for (let i = 0; i < 40; i++) {
    engine.step(0.1);
  }
  assert.equal(engine.heatNetwork.getMachineNeighborBonus(reactorA.id), 1);
  assert.equal(engine.heatNetwork.getMachineNeighborBonus(reactorBRes.machine.id), 1);
  assert.ok(
    engine.heatNetwork.getMachineTemperatureC(cornerPipeRes.machine.id) > 25,
    'Corner heat pipe must receive thermal conduction from Nuclear Reactor corner port'
  );
});

test('Heating Tower 2.5x manual vs auto ignition parity, Heat Exchanger fuel rejection & Nuclear Reactor spent-cell cap', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // 1. Heating Tower manual ignition (insertPocketFuelToGenerator) must match heatNetwork.step() 2.5x efficiency
  assert.equal(engine.placeMachine('heating_tower', 10, 10, 0).ok, true);
  const tower = engine.getMachineAt(10, 10)!;
  const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;

  for (const [fuelId, expectedSec] of [
    ['coal', 4.0 / 16.0], // 0.25s
    ['rocket_fuel', 100.0 / 16.0], // 6.25s
    ['nuclear_fuel', 1210.0 / 16.0], // 75.625s
  ] as const) {
    // Clear pocket fuels first so exact fuelId is loaded
    for (const f of ['nuclear_fuel', 'rocket_fuel', 'solid_fuel', 'coal', 'yuzu_sap', 'wood', 'orange']) {
      delete pocket[f];
    }
    tower.inputBuffer = {};
    tower.fuelTimer = 0;
    engine.addPocketItem(fuelId, 1);
    assert.equal(engine.insertPocketFuelToGenerator(10, 10, 1), 1);
    const manualTimer = tower.fuelTimer;
    assert.ok(
      Math.abs(manualTimer - expectedSec) < 1e-6,
      `Heating tower manual ignition for ${fuelId} must be ${expectedSec}s (2.5x efficiency), got ${manualTimer}`
    );

    // Compare against automatic ignition in CapytorioHeatNetwork.step()
    tower.inputBuffer = { [fuelId]: 1 };
    tower.fuelTimer = 0;
    engine.ensureHeatNetworkSynced();
    engine.heatNetwork.step(0.01);
    const autoTimerPlusDt = tower.fuelTimer + 0.01;
    assert.ok(
      Math.abs(autoTimerPlusDt - manualTimer) < 1e-4,
      `Heating tower auto ignition (${autoTimerPlusDt}s) must match manual ignition (${manualTimer}s) for ${fuelId}`
    );
  }

  // 2. Heat Exchanger rejects manual & inserter fuel loading and reports temperature-based status (never No Fuel)
  assert.equal(engine.placeMachine('heat_exchanger', 16, 10, 0).ok, true);
  assert.equal(engine.placeMachine('iron_chest', 14, 10, 0).ok, true);
  assert.equal(engine.placeMachine('burner_inserter', 15, 10, 1).ok, true);
  const hx = engine.getMachineAt(16, 10)!;
  const hxChest = engine.getMachineAt(14, 10)!;
  const hxIns = engine.getMachineAt(15, 10)!;
  hxChest.outputBuffer.coal = 20;
  hxIns.fuelTimer = 60;
  engine.addPocketItem('coal', 20);
  assert.equal(engine.insertPocketFuelToGenerator(16, 10, 10), 0, 'Heat exchanger rejects manual fuel');
  assert.equal(engine.inspectTileSnapshot(16, 10).machine?.status, 'Idle', 'Cold Heat exchanger reports Idle, not No Fuel');
  for (let i = 0; i < 60; i++) engine.step(0.1);
  assert.equal(hx.inputBuffer.coal ?? 0, 0, 'Inserter must never insert coal into Heat exchanger');
  assert.equal(hx.fuelTimer, 0, 'Heat exchanger must never burn chemical fuel');

  // 3. Nuclear Reactor spent-cell cap via shared getCapytorioBurntInventoryMaxCount (50)
  assert.equal(engine.placeMachine('nuclear_reactor', 22, 10, 0).ok, true);
  const reactor = engine.getMachineAt(22, 10)!;
  reactor.inputBuffer.uranium_fuel_cell = 5;
  reactor.outputBuffer.depleted_uranium_fuel_cell = 50;
  reactor.fuelTimer = 0;
  engine.step(0.1);
  assert.equal(reactor.fuelTimer, 0, 'Nuclear reactor stalls when burnt inventory hits 50 depleted cells');
  assert.equal(engine.inspectTileSnapshot(22, 10).machine?.status, 'Full');
  // Removing 1 depleted cell resumes fission immediately
  reactor.outputBuffer.depleted_uranium_fuel_cell = 49;
  engine.step(0.1);
  assert.ok(reactor.fuelTimer > 199, 'Nuclear reactor resumes immediately once depleted cell slot has room');
});

test('Wave 1 parity: Quality Beacon power reduction, Quality Accumulator capacity/flow, and Quality Science Pack durability + lab drain round-trip', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // 1. Quality Beacon draws 0.48 MW * beaconPowerMultiplier (Legendary = 0.1667x = 0.08 MW vs Normal 0.48 MW)
  assert.equal(engine.placeMachine('substation', 6, 6, 0).ok, true);
  const normBeaconRes = engine.placeMachine('beacon', 8, 6, 0);
  const legBeaconRes = engine.placeMachine('beacon', 12, 6, 0);
  assert.ok(normBeaconRes.ok && normBeaconRes.machine && legBeaconRes.ok && legBeaconRes.machine);
  legBeaconRes.machine.quality = 'legendary';
  engine.step(0.1);
  const normBeaconSnap = engine.inspectTileSnapshot(8, 6).machine!;
  const legBeaconSnap = engine.inspectTileSnapshot(12, 6).machine!;
  assert.ok(
    Math.abs(normBeaconSnap.powerDemandMw - 0.48) < 1e-3,
    `Normal beacon must draw 0.48 MW, got ${normBeaconSnap.powerDemandMw}`
  );
  assert.ok(
    Math.abs(legBeaconSnap.powerDemandMw - 0.48 * 0.1667) < 1e-3,
    `Legendary beacon must draw 0.48 * 0.1667 MW (~0.08 MW), got ${legBeaconSnap.powerDemandMw}`
  );

  // 2. Quality Accumulator scales storage capacity (5 MJ -> 12.5 MJ) and max charge/discharge flow (0.3 MW -> 0.75 MW)
  const legAccRes = engine.placeMachine('accumulator', 6, 10, 0);
  assert.ok(legAccRes.ok && legAccRes.machine);
  legAccRes.machine.quality = 'legendary';
  legAccRes.machine.accumulatorEnergyMj = 0;
  // Add surplus power via landing pad / solar so accumulator charges for 1s at up to 0.75 MW
  for (let i = 0; i < 10; i++) {
    engine.step(0.1);
  }
  const legAccSnap = engine.inspectTileSnapshot(6, 10).machine!;
  assert.equal(legAccSnap.accumulatorCapacityMj, 12.5, 'Legendary accumulator must have 12.5 MJ capacity');
  assert.ok(
    (legAccRes.machine.accumulatorEnergyMj ?? 0) > 0.5,
    `Legendary accumulator must charge faster than Normal 0.3 MW cap (charged ${legAccRes.machine.accumulatorEnergyMj} MJ in 1s)`
  );

  // 3. Quality Science Packs in a Legendary Biolab:
  //    Biolab base drain (0.5) * Legendary lab drain (0.95) / Legendary pack durability (6.0) = 0.0791667 per cycle
  //    -> 1 Legendary pack delivers 13 cycles before consuming 1 pack (12 * 0.0791667 = 0.95 < 1, 13th crosses 1.0 -> 0.0292 rem)!
  const bioRes = engine.placeMachine('biolab', 10, 12, 0);
  assert.ok(bioRes.ok && bioRes.machine);
  const biolab = bioRes.machine;
  biolab.quality = 'legendary';
  biolab.inputBuffer['automation_science_pack@legendary'] = 2;
  engine.unlockedTechs.add('automation_science_pack');
  assert.equal(engine.selectActiveTech('radar'), true);
  assert.equal(engine.getActiveTechId(), 'radar');

  // Step until 12 research units are delivered -> pack must NOT be consumed yet!
  let safety = 0;
  while ((engine.exportSharedPlayerStateSnapshot().techDelivered.automation_science_pack ?? 0) < 12 && safety < 500) {
    engine.step(0.1);
    safety++;
  }
  assert.equal(
    engine.exportSharedPlayerStateSnapshot().techDelivered.automation_science_pack,
    12,
    'Legendary Biolab must consume automation_science_pack@legendary to deliver research units'
  );
  assert.equal(
    biolab.inputBuffer['automation_science_pack@legendary'],
    2,
    '12 cycles in Legendary Biolab with Legendary pack (12 * 0.5 * 0.95 / 6 = 0.95) must not yet consume a full pack'
  );
  assert.ok(
    Math.abs((biolab.scienceDrainByPack?.automation_science_pack ?? 0) - 0.95) < 1e-3,
    `Expected scienceDrainByPack ~0.95, got ${biolab.scienceDrainByPack?.automation_science_pack}`
  );

  // Verify v7 save/hydrate round-trip preserves scienceDrainByPack AND Legendary Accumulator charge > 5.0 MJ
  legAccRes.machine.accumulatorEnergyMj = 11.25;
  const saved = engine.serialize();
  const engine2 = new CapytorioFactoryEngine();
  engine2.hydrate(saved);
  const restoredBiolab = engine2.getMachineAt(10, 12)!;
  const restoredAcc = engine2.getMachineAt(6, 10)!;
  assert.ok(
    Math.abs((restoredBiolab.scienceDrainByPack?.automation_science_pack ?? 0) - 0.95) < 1e-3,
    'scienceDrainByPack must survive v7 save/hydrate round-trip'
  );
  assert.ok(
    Math.abs((restoredAcc.accumulatorEnergyMj ?? 0) - 11.25) < 1e-3,
    `Legendary Accumulator charge (>5 MJ) must not truncate on hydrate (got ${restoredAcc.accumulatorEnergyMj})`
  );

  // Step until 13th cycle finishes -> consumes 1 Legendary pack, leaving 1 in inputBuffer and ~0.0292 remainder
  safety = 0;
  while ((engine.exportSharedPlayerStateSnapshot().techDelivered.automation_science_pack ?? 0) < 13 && safety < 200) {
    engine.step(0.1);
    safety++;
  }
  assert.equal(
    biolab.inputBuffer['automation_science_pack@legendary'],
    1,
    '13th cycle crosses 1.0 drain and consumes exactly 1 Legendary science pack'
  );

  // 4. Multi-pack non-contamination: Pack A leaving 0.95 remainder must NOT carry over to Pack B
  engine.unlockedTechs.add('automation');
  engine.unlockedTechs.add('steel_processing');
  engine.unlockedTechs.add('logistic_science_pack');
  assert.equal(engine.selectActiveTech('automation_2'), true);
  biolab.inputBuffer = { 'logistic_science_pack@legendary': 2 };
  biolab.scienceDrainByPack = { automation_science_pack: 0.95 };
  biolab.scienceDrainRemainder = 0.95;
  biolab.craftProgress = 0;
  safety = 0;
  while ((engine.exportSharedPlayerStateSnapshot().techDelivered.logistic_science_pack ?? 0) < 1 && safety < 200) {
    engine.step(0.1);
    safety++;
  }
  assert.equal(
    biolab.inputBuffer['logistic_science_pack@legendary'],
    2,
    'Pack B first cycle must start at 0 drain (not inherit Pack A 0.95 remainder and consume a Legendary pack)'
  );
  assert.ok(
    Math.abs((biolab.scienceDrainByPack?.logistic_science_pack ?? 0) - (0.5 * 0.95) / 6) < 1e-3,
    `Expected Pack B drain ~0.0792, got ${biolab.scienceDrainByPack?.logistic_science_pack}`
  );
});

// ============================================================================
// Feature #10 — Heating Tower Organic & Carbon Chemical Fuels (F10-T1..T2)
// ============================================================================

test('F10-T1-01: Exact items.lua energy & burn duration for spoilage, lotus_jelly, and carbon in Heating Towers', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('capys_world');
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const t1 = engine.placeMachine('heating_tower', 0, 0, 0).machine!;
    const t2 = engine.placeMachine('heating_tower', 6, 0, 0).machine!;
    const t3 = engine.placeMachine('heating_tower', 12, 0, 0).machine!;
    assert.ok(t1 && t2 && t3);

    assert.equal(isCapytorioChemicalFuelItem('spoilage'), true);
    assert.equal(isCapytorioChemicalFuelItem('lotus_jelly'), true);
    assert.equal(isCapytorioChemicalFuelItem('yuzu_mash'), true);
    assert.equal(isCapytorioChemicalFuelItem('carbon'), true);
    assert.equal(getCapytorioFuelEnergyMj('spoilage'), 0.25);
    assert.equal(getCapytorioFuelEnergyMj('lotus_jelly'), 1.0);
    assert.equal(getCapytorioFuelEnergyMj('yuzu_mash'), 1.0);
    assert.equal(getCapytorioFuelEnergyMj('carbon'), 2.0);
    assert.ok(Math.abs(getCapytorioBurnerFuelDurationSec('spoilage', t1) - 0.015625) < 1e-6);
    assert.ok(Math.abs(getCapytorioBurnerFuelDurationSec('lotus_jelly', t2) - 0.0625) < 1e-6);
    assert.ok(Math.abs(getCapytorioBurnerFuelDurationSec('carbon', t3) - 0.125) < 1e-6);

    engine.freeBuildMode = false;
    t1.inputBuffer.spoilage = 100;
    t2.inputBuffer.lotus_jelly = 25;
    t3.inputBuffer.carbon = 15;

    let saw40Mw = false;
    for (let i = 0; i < 40; i++) {
      engine.step(0.05); // 2.0 s total
      if (
        engine.heatNetwork.getMachineThermalOutputMw(t1.id) === 40 ||
        engine.heatNetwork.getMachineThermalOutputMw(t2.id) === 40 ||
        engine.heatNetwork.getMachineThermalOutputMw(t3.id) === 40
      ) {
        saw40Mw = true;
      }
    }

    assert.equal(saw40Mw, true, 'Heating tower must output 40 MW thermal while burning organic/carbon fuels');
    assert.equal(t1.inputBuffer.spoilage ?? 0, 0, '100 spoilage (1.5625s total) must burn completely in 2.0s');
    assert.equal(t2.inputBuffer.lotus_jelly ?? 0, 0, '25 lotus_jelly (1.5625s total) must burn completely in 2.0s');
    assert.equal(t3.inputBuffer.carbon ?? 0, 0, '15 carbon (1.875s total) must burn completely in 2.0s');
    assert.ok((t1.temperatureC ?? 15) > 15, `t1 temp=${t1.temperatureC}`);
    assert.ok((t2.temperatureC ?? 15) > 15, `t2 temp=${t2.temperatureC}`);
    assert.ok((t3.temperatureC ?? 15) > 15, `t3 temp=${t3.temperatureC}`);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T1-02: Inserter auto-loading of spoilage, carbon, and lotus_jelly into Heating Tower on Swamp World', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('swamp_world');
    const engine = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'swamp_world' });
    engine.surfaceId = 'swamp_world';
    engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.swamp_world };
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const chest = engine.placeMachine('iron_chest', 0, 0, 0).machine!;
    const ins = engine.placeMachine('fast_inserter', 1, 0, 1).machine!;
    const tower = engine.placeMachine('heating_tower', 2, 0, 0).machine!;
    assert.ok(chest && ins && tower);
    assert.equal(engine.placeMachine('substation', 0, 3, 0).ok, true);

    assert.equal(isCapytorioMachineFuelBufferItem(tower, 'spoilage'), true);
    assert.equal(isCapytorioMachineFuelBufferItem(tower, 'carbon'), true);
    assert.equal(isCapytorioMachineFuelBufferItem(tower, 'lotus_jelly'), true);

    chest.outputBuffer.carbon = 60;
    chest.outputBuffer.lotus_jelly = 40;
    chest.outputBuffer.spoilage = 20;
    engine.freeBuildMode = false;

    // Step 45s so fast_inserter transfers enough authentic MJ fuel (>112 MJ) to raise 5 MJ/C tower > 80 C
    for (let i = 0; i < 900; i++) {
      engine.step(0.05);
    }

    const remainingChest =
      (chest.outputBuffer.spoilage ?? 0) +
      (chest.outputBuffer.carbon ?? 0) +
      (chest.outputBuffer.lotus_jelly ?? 0);
    assert.ok(remainingChest < 120, `Expected inserter to move organic/carbon fuels, remaining=${remainingChest}`);
    assert.ok(
      (tower.temperatureC ?? 0) > 80,
      `Heating tower must heat above 80 C from inserter-loaded organic/carbon fuels (got ${tower.temperatureC} C)`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T1-03: Spoilage-fueled Heating Tower powers Heat Exchanger + Steam Turbine grid on Swamp World', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('swamp_world');
    const engine = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'swamp_world' });
    engine.surfaceId = 'swamp_world';
    engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.swamp_world };
    engine.freeBuildMode = true;
    engine.ufoDockedOnLandingPad = false;
    engine.resetToBlankStarterField();

    // Heating tower (0..2, 0..2) -> heat_pipe (3,1) -> heat_exchanger (4..6, 0..1, dir=0, steam out north at (5,-1))
    // -> steam pipe (5,-1) & (5,-2) -> steam_turbine (4..6, -7..-3, dir=0, steam in at (5,-2))
    const tower = engine.placeMachine('heating_tower', 0, 0, 0).machine!;
    const pipe = engine.placeMachine('heat_pipe', 3, 1, 0).machine!;
    const hx = engine.placeMachine('heat_exchanger', 4, 0, 0).machine!;
    assert.equal(engine.placeMachine('pipe', 5, -1, 0).ok, true);
    assert.equal(engine.placeMachine('pipe', 5, -2, 0).ok, true);
    const turbine = engine.placeMachine('steam_turbine', 4, -7, 0).machine!;
    const sub = engine.placeMachine('substation', 8, -4, 0).machine!;
    assert.ok(tower && pipe && hx && turbine && sub);
    // ~1 MW electric load (2 beacons @ 0.48 MW + 1 radar @ 0.3 MW)
    assert.equal(engine.placeMachine('beacon', 8, 0, 0).ok, true);
    assert.equal(engine.placeMachine('beacon', 11, 0, 0).ok, true);
    assert.equal(engine.placeMachine('radar', 11, -4, 0).ok, true);

    engine.freeBuildMode = false;
    // Heating 7 MJ/C thermal mass from 24 C -> 500 C at authentic 40 MW takes 83.3s -> step 100s (1000 * 0.1s)
    for (let i = 0; i < 1000; i++) {
      tower.inputBuffer.spoilage = 200;
      const waterSeg = engine.fluidNetwork.getMachineBoxSegment(hx.id, 0);
      if (waterSeg) {
        engine.fluidNetwork.pushFluidToSegment(waterSeg.segmentId, 'water', 50, 15);
      }
      engine.step(0.1);
    }

    assert.ok((hx.temperatureC ?? 0) >= 500, `Heat exchanger expected >= 500 C, got ${hx.temperatureC}`);
    assert.equal(turbine.hasSteamConnection, true, 'Steam turbine must be piped directly to Heat Exchanger');
    assert.equal(
      engine.powerEfficiency,
      1.0,
      `Steam turbine powered by spoilage Heating Tower expected 1.0 satisfaction, got ${engine.powerEfficiency}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T1-04: Heating Tower fuel priority ordering burns higher-energy fuels before organic fuels without stranding', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('capys_world');
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const tower = engine.placeMachine('heating_tower', 0, 0, 0).machine!;
    engine.freeBuildMode = false;
    tower.inputBuffer.rocket_fuel = 1;
    tower.inputBuffer.coal = 1;
    tower.inputBuffer.carbon = 1;
    tower.inputBuffer.lotus_jelly = 1;
    tower.inputBuffer.spoilage = 5;

    const burnOrder: string[] = [];
    for (let i = 0; i < 200; i++) {
      engine.step(0.05);
      if (tower.activeFuelItemId && burnOrder[burnOrder.length - 1] !== tower.activeFuelItemId) {
        burnOrder.push(tower.activeFuelItemId);
      }
    }

    assert.equal(burnOrder[0], 'rocket_fuel', `Expected rocket_fuel first, got ${burnOrder.join(' -> ')}`);
    const coalIdx = burnOrder.indexOf('coal');
    const carbonIdx = burnOrder.indexOf('carbon');
    const jellyIdx = burnOrder.indexOf('lotus_jelly');
    assert.ok(coalIdx > 0, `Expected coal after rocket_fuel: ${burnOrder.join(' -> ')}`);
    assert.ok(carbonIdx > coalIdx, `Expected carbon after coal: ${burnOrder.join(' -> ')}`);
    assert.ok(jellyIdx > carbonIdx, `Expected lotus_jelly after carbon: ${burnOrder.join(' -> ')}`);

    assert.equal(tower.inputBuffer.rocket_fuel ?? 0, 0);
    assert.equal(tower.inputBuffer.coal ?? 0, 0);
    assert.equal(tower.inputBuffer.carbon ?? 0, 0);
    assert.equal(tower.inputBuffer.lotus_jelly ?? 0, 0);
    assert.equal(tower.inputBuffer.spoilage ?? 0, 0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T1-05: Chemical burner parity in stone_furnace (carbon) and boiler (lotus_jelly)', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('capys_world');
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const furnace = engine.placeMachine('stone_furnace', 0, 0, 0).machine!;
    const boiler = engine.placeMachine('boiler', 6, 0, 0).machine!;
    assert.ok(furnace && boiler);

    engine.freeBuildMode = false;
    furnace.inputBuffer.iron_ore = 5;
    furnace.inputBuffer.carbon = 2;
    boiler.inputBuffer.lotus_jelly = 10;

    for (let i = 0; i < 100; i++) {
      const waterSeg = engine.fluidNetwork.getMachineBoxSegment(boiler.id, 0);
      if (waterSeg) {
        engine.fluidNetwork.pushFluidToSegment(waterSeg.segmentId, 'water', 20, 15);
      }
      engine.step(0.05); // 5.0 s
    }

    assert.ok(
      (furnace.outputBuffer.iron_plate ?? 0) >= 1,
      `stone_furnace fueled by carbon must smelt iron_plate (got ${furnace.outputBuffer.iron_plate ?? 0})`
    );
    const steamSeg = engine.fluidNetwork.getMachineBoxSegment(boiler.id, 1);
    assert.ok(
      steamSeg && steamSeg.fluidId === 'steam' && steamSeg.amount > 10,
      `boiler fueled by lotus_jelly must boil steam (got ${steamSeg?.amount ?? 0})`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T2-01: Strict rejection of non-chemical fuels (nutrients, bio_nectar, uranium_fuel_cell, fusion_power_cell, iron_plate)', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('capys_world');
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const chest = engine.placeMachine('iron_chest', 0, 0, 0).machine!;
    const ins = engine.placeMachine('fast_inserter', 1, 0, 1).machine!;
    const tower = engine.placeMachine('heating_tower', 2, 0, 0).machine!;
    assert.ok(chest && ins && tower);
    assert.equal(engine.placeMachine('substation', 0, 3, 0).ok, true);

    const rejected = [
      'nutrients',
      'bio_nectar',
      'uranium_fuel_cell',
      'fusion_power_cell',
      'iron_plate',
    ] as const;

    for (const id of rejected) {
      assert.equal(isCapytorioChemicalFuelItem(id), false, `${id} must NOT be chemical fuel`);
      assert.equal(isCapytorioMachineFuelBufferItem(tower, id), false, `tower must reject ${id}`);
      chest.outputBuffer[id] = 5;
      tower.inputBuffer[id] = 2;
    }

    engine.freeBuildMode = false;
    for (let i = 0; i < 100; i++) {
      engine.step(0.05);
    }

    for (const id of rejected) {
      assert.equal(chest.outputBuffer[id], 5, `Inserter must not move ${id} into heating_tower`);
      assert.equal(tower.inputBuffer[id], 2, `Heating tower must not burn ${id}`);
    }
    assert.equal(tower.fuelTimer, 0);
    assert.equal(tower.temperatureC ?? 15, 15);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T2-02: Continuous spoilage incineration at 1000 C thermal cap with zero heat draw', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('swamp_world');
    const engine = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'swamp_world' });
    engine.surfaceId = 'swamp_world';
    engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.swamp_world };
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const tower = engine.placeMachine('heating_tower', 0, 0, 0).machine!;
    tower.temperatureC = 1000;
    engine.heatNetwork.markDirty();
    tower.inputBuffer.spoilage = 50;
    engine.freeBuildMode = false;

    for (let i = 0; i < 40; i++) {
      engine.step(0.05); // 2.0 s
    }

    assert.ok(
      (tower.inputBuffer.spoilage ?? 0) < 50,
      `Heating tower at 1000 C must incinerate spoilage continuously (remaining=${tower.inputBuffer.spoilage ?? 0})`
    );
    assert.ok(
      (tower.temperatureC ?? 0) <= 1000,
      `Heating tower temperature must remain clamped <= 1000 C (got ${tower.temperatureC})`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T2-03: Sub-tick spoilage burn duration under large dt = 0.25 s conserves energy and avoids negative counts', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('capys_world');
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const tower = engine.placeMachine('heating_tower', 0, 0, 0).machine!;
    engine.freeBuildMode = false;
    tower.inputBuffer.spoilage = 1;

    engine.step(0.25);
    engine.step(0.25);

    assert.equal(tower.inputBuffer.spoilage ?? 0, 0, 'Exactly 1 spoilage consumed, never negative');
    assert.equal(tower.fuelTimer, 0);
    assert.equal(tower.activeFuelItemId, null);
    assert.equal(Number.isFinite(tower.temperatureC ?? 15), true);
    assert.ok((tower.temperatureC ?? 15) <= 1000);
    // Energy conservation check: 1 spoilage = 0.25 MJ fuel * 250% efficiency = 0.625 MJ thermal -> +0.125 C on 5 MJ/C tower
    assert.ok(
      Math.abs((tower.temperatureC ?? 15) - 15.125) < 0.05,
      `Expected ~15.125 C after burning 1 spoilage under dt=0.25s, got ${tower.temperatureC}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T2-04: Heating Tower 2-slot fuel cap (400 spoilage) and inserter auto-insert limit (5)', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('capys_world');
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();
    const tower = engine.placeMachine('heating_tower', 0, 0, 0).machine!;
    assert.equal(getCapytorioFuelInventoryMaxCount(tower, 'spoilage'), 400);
    assert.equal(getCapytorioInserterFuelInsertLimit(tower, 'spoilage'), 5);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F10-T2-05: In-buffer lotus_jelly spoilage transition burns seamlessly on Swamp World above 24 C ambient', async () => {
  await ensureCapytorioCatalogLoaded();
  try {
    setActiveCapytorioPlanet('swamp_world');
    const engine = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'swamp_world' });
    engine.surfaceId = 'swamp_world';
    engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.swamp_world };
    engine.freeBuildMode = true;
    engine.resetToBlankStarterField();

    const tower = engine.placeMachine('heating_tower', 0, 0, 0).machine!;
    engine.freeBuildMode = false;
    tower.inputBuffer.lotus_jelly = 10;
    engine.spoilageSystem.blendMachineInputFreshness(tower.id, 'lotus_jelly', 0, 10, 0.0005);

    for (let i = 0; i < 40; i++) {
      engine.step(0.05); // 2.0 s total
    }

    assert.equal(tower.inputBuffer.lotus_jelly ?? 0, 0, 'Expired lotus_jelly must convert/burn cleanly');
    assert.equal(tower.inputBuffer.spoilage ?? 0, 0, 'Converted spoilage must burn immediately with zero stall');
    assert.ok(
      (tower.temperatureC ?? 0) > 24,
      `Swamp World heating tower must warm above 24 C ambient (got ${tower.temperatureC} C)`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});








