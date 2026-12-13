import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CAPYTORIO_BELT_ITEMS_PER_LANE,
  CAPYTORIO_BELT_MAX_ITEMS_PER_TILE,
  MAX_CAPYTORIO_BLUEPRINT_LIBRARY,
  getCapytorioPlacementAnchor,
  getCapytorioToolFootprint,
  isCapytorioModuleItem,
  resolveCapytorioPlaceableSpec,
  tileKey,
} from './CapytorioSimConstants.ts';
import {
  ALL_RECIPE_BY_ID,
  RECIPE_BY_ID,
  ALL_TECH_BY_ID,
  CAPYTORIO_ALL_RECIPES,
  CAPYTORIO_ALL_TECHS,
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FLUID_IDS,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_ITEM_STACK_SIZES,
  CAPYTORIO_LUA_PACK_FILES,
  CAPYTORIO_PLANET_CATALOG,
  CAPYTORIO_QUALITY_CATALOG,
  CAPYTORIO_RECIPES,
  CAPYTORIO_SAUSAGE_DOG_CATALOG,
  CAPYTORIO_SYNTHESIZED_RECIPES,
  CAPYTORIO_TECHS,
  getActiveCapytorioLuaSources,
  getCapytorioAccumulatorCapacityMj,
  getCapytorioAccumulatorMaxFlowMw,
  getCapytorioAgTowerInputSlots,
  getCapytorioAgTowerOutputSlots,
  getCapytorioArtilleryWagonAmmoStackLimit,
  getCapytorioBeeportMaterialSlots,
  getCapytorioBeeportRobotSlots,
  getCapytorioBurntInventoryMaxCount,
  getCapytorioBurntInventorySlots,
  getCapytorioChestSlotCount,
  getCapytorioFlamethrowerFluidBufferSize,
  getCapytorioFuelInventoryMaxCount,
  getCapytorioInserterFuelInsertLimit,
  getCapytorioItemStackSize,
  getCapytorioLabSciencePackDrain,
  getCapytorioPumpSpeedPerSec,
  getCapytorioRecyclerResultSlots,
  getCapytorioRocketPartsRequired,
  getCapytorioRocketPayloadWeightGrams,
  getCapytorioTurretAmmoInventorySlots,
  getCapytorioTurretAmmoSlotStackLimit,
  getCapytorioTurretMinRangeTiles,
  isCapytorioCatalogHydrated,
  readAllCanonicalLuaPacksFromNodeDisk,
} from './CapytorioData.ts';
import { parseCapytorioLuaPackBundle } from './CapytorioLuaParser.ts';
import {
  buildCapytorioPediaCatalog,
  getCapytorioPediaEntry,
} from './CapytorioPedia.ts';

test('Phase 0A: all 10 canonical .lua packs exist, contain data:extend, zero rocket_control_unit, and are precached in sw.js v4', () => {
  assert.equal(CAPYTORIO_LUA_PACK_FILES.length, 10);
  assert.equal(isCapytorioCatalogHydrated(), true);

  const swSrc = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  assert.match(swSrc, /const CACHE_GENERATION = 'v4';/, 'public/sw.js must bump CACHE_GENERATION to v4');
  assert.ok(
    swSrc.includes('./data/capytorio/catalog-manifest.json'),
    'public/sw.js must precache ./data/capytorio/catalog-manifest.json for offline PWA support'
  );
  assert.ok(
    swSrc.includes("url.pathname.includes('/data/capytorio/')") &&
      swSrc.includes("url.pathname.endsWith('/catalog-manifest.json')"),
    'public/sw.js must serve /data/capytorio/ and catalog-manifest.json network-first so updates never serve stale cached item shapes'
  );

  for (const file of CAPYTORIO_LUA_PACK_FILES) {
    const fullPath = path.resolve(process.cwd(), 'public/data/capytorio', file);
    assert.equal(fs.existsSync(fullPath), true, `Missing canonical pack public/data/capytorio/${file}`);
    const content = fs.readFileSync(fullPath, 'utf8');
    assert.ok(content.includes('data:extend'), `${file} must call data:extend`);
    assert.equal(/rocket[_-]control[_-]unit/i.test(content), false, `${file} must not contain rocket-control-unit`);
    assert.ok(
      swSrc.includes(`./data/capytorio/${file}`),
      `public/sw.js must precache ./data/capytorio/${file} for offline PWA support`
    );
  }

  // Legacy monolithic files removed & rocket_control_unit purged from TS stack-size table
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'public/data/capytorio/recipe.lua')), false);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'public/data/capytorio/technology.lua')), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_STACK_SIZES, 'rocket_control_unit'),
    false,
    'rocket_control_unit must be purged from CAPYTORIO_ITEM_STACK_SIZES'
  );
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'src/capygame/engine/capytorioLuaDefaults.ts')),
    false,
    'capytorioLuaDefaults.ts must be removed (zero Vite .lua inlining)'
  );
});

test('Phase 0A: Vite removes .lua inlining, isolates feature-capytorio-pedia, and runtime + Pedia self-hydrate', () => {
  const viteSrc = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
  assert.equal(viteSrc.includes('capytorioLuaSourcesPlugin'), false, 'vite.config.ts must not inline .lua sources');
  assert.equal(viteSrc.includes('capytorioLuaDefaults'), false, 'vite.config.ts must not reference capytorioLuaDefaults');
  assert.ok(viteSrc.includes("return 'feature-capytorio-pedia';"), 'vite.config.ts must isolate feature-capytorio-pedia');

  const loaderSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/CapytorioModuleLoader.ts'),
    'utf8'
  );
  assert.ok(
    loaderSrc.includes('await dataMod.ensureCapytorioCatalogLoaded()'),
    'loadCapytorioRuntime() must await ensureCapytorioCatalogLoaded()'
  );

  const pediaViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioPediaView.tsx'),
    'utf8'
  );
  assert.ok(
    pediaViewSrc.includes('ensureCapytorioCatalogLoaded'),
    'CapytorioPediaView must self-bootstrap lazy .lua packs'
  );
  assert.ok(
    pediaViewSrc.includes('rec.fluidIngredients?.map') && pediaViewSrc.includes('rec.fluidResults?.map'),
    'CapytorioPediaView recipe cards must render both fluid ingredients and fluid results'
  );
});

test('Phase 0A: all 22 Factorio 2.1.26 Base + Space Age fluids, dynamic barrels, and dynamic recycler recipes', () => {
  assert.equal(CAPYTORIO_FLUID_IDS.length, 22);
  assert.equal(Object.keys(CAPYTORIO_FLUID_SPECS).length, 22);

  // Spot-check pinned Factorio 2.1.26 Space Age fluid temperatures
  assert.equal(CAPYTORIO_FLUID_SPECS.water.defaultTemperature, 15);
  assert.equal(CAPYTORIO_FLUID_SPECS.lava.defaultTemperature, 1500);
  assert.equal(CAPYTORIO_FLUID_SPECS.molten_iron.defaultTemperature, 1500);
  assert.equal(CAPYTORIO_FLUID_SPECS.molten_copper.defaultTemperature, 1100);
  assert.equal(CAPYTORIO_FLUID_SPECS.ammoniacal_solution.defaultTemperature, -50);
  assert.equal(CAPYTORIO_FLUID_SPECS.ammonia.defaultTemperature, -35);
  assert.equal(CAPYTORIO_FLUID_SPECS.fluoroketone_cold.defaultTemperature, -150);
  assert.equal(CAPYTORIO_FLUID_SPECS.fluoroketone_hot.defaultTemperature, 180);
  assert.equal(CAPYTORIO_FLUID_SPECS.fusion_plasma.defaultTemperature, 1_000_000);
  assert.equal(CAPYTORIO_FLUID_SPECS.fusion_plasma.maxTemperature, 10_000_000);

  // Dynamic barrel synthesizer: 9 barrelable fluids (7 Base + 2 Fluoroketones) => 18 barrel recipes
  const barrelRecipes = CAPYTORIO_SYNTHESIZED_RECIPES.filter((r) => r.synthesizedKind === 'barrel');
  assert.equal(barrelRecipes.length, 18, `Expected 18 synthesized barrel recipes (9 fluids x 2), got ${barrelRecipes.length}`);
  assert.ok(ALL_RECIPE_BY_ID.has('fill_water_barrel'));
  assert.ok(ALL_RECIPE_BY_ID.has('empty_water_barrel'));
  assert.ok(ALL_RECIPE_BY_ID.has('fill_fluoroketone_cold_barrel'));
  assert.ok(ALL_RECIPE_BY_ID.has('empty_fluoroketone_hot_barrel'));
  assert.equal(ALL_RECIPE_BY_ID.has('fill_steam_barrel'), false, 'steam must not synthesize barrel recipes');
  assert.equal(ALL_RECIPE_BY_ID.has('fill_lava_barrel'), false, 'lava must not synthesize barrel recipes');
  assert.equal(ALL_RECIPE_BY_ID.has('fill_fusion_plasma_barrel'), false, 'fusion_plasma must not synthesize barrel recipes');

  // Dynamic recycler synthesizer + pinned 12-output Factorio 2.1 scrap_recycling
  const recyclerRecipes = CAPYTORIO_SYNTHESIZED_RECIPES.filter((r) => r.synthesizedKind === 'recycling');
  assert.ok(recyclerRecipes.length >= 120, `Expected >= 120 synthesized recycling recipes, got ${recyclerRecipes.length}`);

  const gearRecycle = ALL_RECIPE_BY_ID.get('iron_gear_wheel_recycling');
  assert.ok(gearRecycle?.solidResults?.some((r) => r.item === 'iron_plate' && r.probability === 0.5));

  const ironPlateRecycle = ALL_RECIPE_BY_ID.get('iron_plate_recycling');
  assert.ok(ironPlateRecycle?.solidResults?.some((r) => r.item === 'iron_plate' && r.probability === 0.25));

  const biolabRecycle = ALL_RECIPE_BY_ID.get('biolab_recycling');
  assert.ok(biolabRecycle?.solidResults?.some((r) => r.item === 'biolab' && r.probability === 0.25));

  const scrapRec = ALL_RECIPE_BY_ID.get('scrap_recycling');
  assert.ok(scrapRec?.solidResults, 'scrap_recycling must exist with solidResults');
  assert.equal(scrapRec.solidResults.length, 12, 'scrap_recycling must have all 12 Factorio 2.1 outputs');
  const totalProb = scrapRec.solidResults.reduce((sum, r) => sum + (r.probability ?? 0), 0);
  assert.ok(Math.abs(totalProb - 0.6) < 1e-3, `Expected scrap_recycling shared probability total 0.60, got ${totalProb}`);
  assert.equal(scrapRec.solidResults.find((r) => r.item === 'iron_gear_wheel')?.probability, 0.2);
  assert.equal(scrapRec.solidResults.find((r) => r.item === 'holmium_ore')?.probability, 0.01);
});

test('Phase 0A: pinned 2.1.26 footprints, spoilage timers, heating kW, planets, quality tiers, triggers & Sausage Dogs', () => {
  // Active live gameplay compatibility preserved (Phase 0A + Milestone 1 Phase 1-2 live promotions)
  assert.ok(
    CAPYTORIO_RECIPES.length >= 140,
    `Expected >= 140 live active recipes after Milestone 1 promotions, got ${CAPYTORIO_RECIPES.length}`
  );
  assert.equal(
    CAPYTORIO_TECHS.length,
    275,
    'All 275 Factorio 2.1.26 Base + Space Age technologies are live (100% live Capypedia)'
  );
  assert.ok(CAPYTORIO_ALL_RECIPES.length >= 350, `Expected >= 350 total catalog recipes, got ${CAPYTORIO_ALL_RECIPES.length}`);
  assert.ok(CAPYTORIO_ALL_TECHS.length >= 70, `Expected >= 70 total technologies, got ${CAPYTORIO_ALL_TECHS.length}`);

  // Exact Factorio 2.1.26 footprints
  const expectedFootprints: Record<string, [number, number]> = {
    oil_refinery: [5, 5],
    nuclear_reactor: [5, 5],
    rocket_silo: [9, 9],
    cargo_landing_pad: [8, 8],
    cargo_bay: [4, 4],
    landing_pad_unloading_bay: [4, 5],
    space_platform_hub: [8, 8],
    beeport: [4, 4],
    recycler: [2, 4],
    rail_ramp: [4, 16],
    rail_support: [3, 3],
    selector_combinator: [1, 2],
    foundry: [5, 5],
    big_mining_drill: [5, 5],
    electromagnetic_plant: [4, 4],
    cryogenic_plant: [5, 5],
    biolab: [5, 5],
    fusion_reactor: [6, 6],
    fusion_generator: [3, 5],
    heating_tower: [3, 3],
    lightning_collector: [2, 2],
    tesla_turret: [4, 4],
    railgun_turret: [3, 5],
    boiler: [3, 2],
    heat_exchanger: [3, 2],
    steam_engine: [3, 5],
    steam_turbine: [3, 5],
  };
  for (const [id, [w, h]] of Object.entries(expectedFootprints)) {
    const ent = CAPYTORIO_ENTITY_CATALOG[id];
    assert.ok(ent, `Missing entity ${id} in entities.lua`);
    assert.deepEqual(ent.footprint, { width: w, height: h }, `Footprint mismatch for ${id}`);
  }
  assert.equal(CAPYTORIO_ENTITY_CATALOG.cryogenic_plant.heatingEnergyKw, 100);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.inserter.heatingEnergyKw, 30);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.beacon.heatingEnergyKw, 400);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.foundry.heatingEnergyKw, 300);

  // Pinned spoilage timers & fuel values
  assert.equal(CAPYTORIO_ITEM_CATALOG.yuzu_melon.spoilTicks, 216_000);
  assert.equal(CAPYTORIO_ITEM_CATALOG.nutrients.spoilTicks, 18_000);
  assert.equal(CAPYTORIO_ITEM_CATALOG.bio_nectar.spoilTicks, 432_000);
  assert.equal(CAPYTORIO_ITEM_CATALOG.swamp_pup.spoilTicks, 54_000);
  assert.equal(CAPYTORIO_ITEM_CATALOG.swamp_pup.fuelValue, '5MJ');
  assert.equal(CAPYTORIO_ITEM_CATALOG.sausage_pup.spoilTicks, 108_000);
  assert.equal(CAPYTORIO_ITEM_CATALOG.raw_fish.spoilTicks, 453_000);
  assert.equal(CAPYTORIO_ITEM_CATALOG.coal.fuelValue, '4MJ');
  assert.equal(CAPYTORIO_ITEM_CATALOG.rocket_fuel.fuelValue, '100MJ');
  assert.equal(CAPYTORIO_ITEM_CATALOG.fusion_power_cell.fuelValue, '40GJ');
  assert.equal(CAPYTORIO_ITEM_CATALOG.uranium_fuel_cell.burntResult, 'depleted_uranium_fuel_cell');

  // 8 CapySol planets & space locations
  assert.equal(CAPYTORIO_PLANET_CATALOG.length, 8);
  const zappy_world = CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'zappy_world');
  assert.ok(zappy_world);
  assert.equal(zappy_world.enemyFactionId, null, 'Zappy World has zero Sausage Dog enemy factions');
  assert.equal(zappy_world.magneticField, 99);
  assert.equal(CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'lava_world')?.solarPowerPct, 400);
  assert.equal(CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'penguin_world')?.solarPowerPct, 1);

  // 5 Quality tiers (levels 0, 1, 2, 3, 5)
  assert.deepEqual(
    CAPYTORIO_QUALITY_CATALOG.map((q) => [q.id, q.level]),
    [
      ['normal', 0],
      ['uncommon', 1],
      ['rare', 2],
      ['epic', 3],
      ['legendary', 5],
    ]
  );
  assert.equal(
    CAPYTORIO_QUALITY_CATALOG.find((q) => q.id === 'normal')?.nextProbability,
    1.0,
    'Factorio 2.1 normal quality next_probability is 1.0'
  );

  // Non-lethal Sausage Dog factions & Kennels
  assert.equal(CAPYTORIO_SAUSAGE_DOG_CATALOG.length, 5);
  const lavaDog = CAPYTORIO_SAUSAGE_DOG_CATALOG.find((d) => d.id === 'lava_world_sausage_dog');
  assert.equal(lavaDog?.maxSegments, 64);
  const meadowDog = CAPYTORIO_SAUSAGE_DOG_CATALOG.find((d) => d.id === 'capys_meadow_sausage_dog');
  assert.equal(meadowDog?.jamsRegularBelts, true);
  assert.equal(meadowDog?.sucksThroughUndergroundBelts, true);
  assert.equal(meadowDog?.squeezesThroughSplitters, true);

  // 2.1.26 Trigger Technologies (canonical wube/factorio-data 2.1.26 trigger types)
  assert.equal(ALL_TECH_BY_ID.get('recycling')?.researchTrigger?.type, 'mine-entity');
  assert.equal(ALL_TECH_BY_ID.get('space_platform')?.researchTrigger?.type, 'create-space-platform');
  assert.equal(ALL_TECH_BY_ID.get('electromagnetic_plant')?.researchTrigger?.type, 'craft-item');
  assert.equal(ALL_TECH_BY_ID.get('steam_power')?.researchTrigger?.type, 'craft-item');
  assert.equal(ALL_TECH_BY_ID.get('sausage_pup_handling')?.researchTrigger?.type, 'capture-spawner');
  assert.equal(ALL_TECH_BY_ID.get('space_science_pack')?.researchTrigger?.type, 'send-item-to-orbit');
});

test('Factorio 2.1.26 parity: stack sizes, fuel inventory slots, auto-insert limits, fluid caps, and canonical IDs', () => {
  // Every entry in CAPYTORIO_ITEM_STACK_SIZES must agree with hydrated Lua catalog
  for (const [id, expected] of Object.entries(CAPYTORIO_ITEM_STACK_SIZES)) {
    assert.equal(
      getCapytorioItemStackSize(id),
      expected,
      `TS stack size table and hydrated Lua catalog disagree for ${id}`
    );
  }

  // Pinned corrected Factorio 2.1.26 (Base + Space Age) stack sizes
  const expectedStacks: Record<string, number> = {
    rocket_fuel: 20,
    centrifuge: 10,
    beacon: 20,
    space_science_pack: 200,
    supercapacitor: 100,
    foundation: 50,
    fusion_reactor: 1,
    lightning_collector: 20,
    rocket_turret: 10,
    power_switch: 10,
    programmable_speaker: 10,
    display_panel: 10,
    light_armor: 1,
    heavy_armor: 1,
    rocket_launcher: 5,
    teslagun: 5,
    hazard_concrete: 100,
    uranium_fuel_cell: 50,
    nuclear_fuel: 1,
  };
  for (const [id, expected] of Object.entries(expectedStacks)) {
    assert.equal(getCapytorioItemStackSize(id), expected, `Stack size mismatch for ${id}`);
  }

  // Canonical Space Age item/recipe ID (renamed from capture-bot-rocket)
  assert.ok(CAPYTORIO_ITEM_CATALOG.capture_robot_rocket, 'capture_robot_rocket item must exist');
  assert.equal(CAPYTORIO_ITEM_CATALOG.capture_bot_rocket, undefined, 'legacy capture_bot_rocket typo must not exist');
  assert.ok(ALL_RECIPE_BY_ID.get('capture_robot_rocket'), 'capture_robot_rocket recipe must exist');

  // Fluid specs
  assert.equal(CAPYTORIO_FLUID_SPECS.steam.maxTemperature, 500, 'Steam max temperature is 500 C in Factorio 2.1.26');
  assert.equal(CAPYTORIO_FLUID_SPECS.thruster_fuel.fuelValue, '50kJ');
  assert.equal(CAPYTORIO_FLUID_SPECS.thruster_oxidizer.fuelValue, '50kJ');

  // Nuclear reactor & burner fuel_inventory_size + inserter 5-item auto-insert cap
  assert.equal(CAPYTORIO_ENTITY_CATALOG.nuclear_reactor.fuelInventorySize, 1);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.nuclear_reactor.burntInventorySize, 1);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.heating_tower.fuelInventorySize, 2);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.heating_tower.burntInventorySize, 2);
  assert.equal(getCapytorioFuelInventoryMaxCount({ variantItemId: 'nuclear_reactor' }, 'uranium_fuel_cell'), 50);
  assert.equal(getCapytorioInserterFuelInsertLimit({ variantItemId: 'nuclear_reactor' }, 'uranium_fuel_cell'), 5);
  assert.equal(getCapytorioFuelInventoryMaxCount({ variantItemId: 'boiler' }, 'coal'), 50);
  assert.equal(getCapytorioInserterFuelInsertLimit({ variantItemId: 'boiler' }, 'coal'), 5);
  assert.equal(getCapytorioFuelInventoryMaxCount({ variantItemId: 'boiler' }, 'nuclear_fuel'), 1);
  assert.equal(getCapytorioInserterFuelInsertLimit({ variantItemId: 'boiler' }, 'nuclear_fuel'), 1);
  assert.equal(getCapytorioFuelInventoryMaxCount({ variantItemId: 'heating_tower' }, 'coal'), 100);
  assert.equal(getCapytorioBurntInventorySlots({ variantItemId: 'nuclear_reactor' }), 1);
  assert.equal(
    getCapytorioBurntInventoryMaxCount({ variantItemId: 'nuclear_reactor' }, 'depleted_uranium_fuel_cell'),
    50
  );
  assert.equal(getCapytorioBurntInventorySlots({ variantItemId: 'heating_tower' }), 2);
  assert.equal(
    getCapytorioBurntInventoryMaxCount({ variantItemId: 'heating_tower' }, 'depleted_uranium_fuel_cell'),
    100
  );
  assert.equal(getCapytorioBurntInventorySlots({ variantItemId: 'boiler' }), 0);
  assert.equal(
    getCapytorioBurntInventoryMaxCount({ variantItemId: 'boiler' }, 'depleted_uranium_fuel_cell'),
    0
  );

  // Factorio 2.1.26 entity inventory_size audit (Beeport=14, Ammo turrets=1, Biochamber burnt=1, Captive kennel fuel=1, Magazines=200)
  assert.equal(CAPYTORIO_ENTITY_CATALOG.beeport.inventorySize, 14);
  assert.equal(getCapytorioChestSlotCount('beeport'), 14);
  for (const turretId of ['gun_turret', 'rocket_turret', 'artillery_turret', 'railgun_turret'] as const) {
    assert.equal(
      CAPYTORIO_ENTITY_CATALOG[turretId].inventorySize,
      1,
      `${turretId} must have inventory_size = 1`
    );
    assert.equal(getCapytorioTurretAmmoInventorySlots(turretId), 1);
  }
  assert.equal(CAPYTORIO_ENTITY_CATALOG.biochamber.burntInventorySize, 1);
  assert.equal(getCapytorioBurntInventorySlots({ variantItemId: 'biochamber' }), 1);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.captive_sausage_dog_kennel.fuelInventorySize, 1);
  assert.equal(getCapytorioItemStackSize('firearm_magazine'), 200);
  assert.equal(getCapytorioItemStackSize('piercing_rounds_magazine'), 200);
  assert.equal(getCapytorioItemStackSize('uranium_rounds_magazine'), 200);
  assert.equal(getCapytorioItemStackSize('shotgun_shell'), 200);
  assert.equal(getCapytorioItemStackSize('flamethrower_ammo'), 100);

  // Remaining Factorio 2.1.26 nuances: Beeport 7+7, Agricultural tower 3+3, Recycler 12, Artillery wagon 100 / turret 15, Lab/Biolab drain, Flamethrower min_range 6 & 100 buffer
  assert.equal(CAPYTORIO_ENTITY_CATALOG.beeport.robotSlotsCount, 7);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.beeport.materialSlotsCount, 7);
  assert.equal(getCapytorioBeeportRobotSlots(), 7);
  assert.equal(getCapytorioBeeportMaterialSlots(), 7);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.agricultural_tower.inputInventorySize, 3);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.agricultural_tower.outputInventorySize, 3);
  assert.equal(getCapytorioAgTowerInputSlots(), 3);
  assert.equal(getCapytorioAgTowerOutputSlots(), 3);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.recycler.resultInventorySize, 12);
  assert.equal(getCapytorioRecyclerResultSlots(), 12);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.artillery_wagon.ammoStackLimit, 100);
  assert.equal(getCapytorioArtilleryWagonAmmoStackLimit(), 100);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.artillery_turret.ammoStackLimit, 15);
  assert.equal(getCapytorioTurretAmmoSlotStackLimit('artillery_turret', 'artillery_shell'), 15);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.lab.sciencePackDrain, 1.0);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.biolab.sciencePackDrain, 0.5);
  assert.equal(getCapytorioLabSciencePackDrain('lab'), 1.0);
  assert.equal(getCapytorioLabSciencePackDrain('biolab'), 0.5);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.flamethrower_turret.minRange, 6);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.flamethrower_turret.fluidBufferSize, 100);
  assert.equal(getCapytorioTurretMinRangeTiles('flamethrower_turret'), 6);
  assert.equal(getCapytorioFlamethrowerFluidBufferSize(), 100);

  // Wave 1 parity: gas_temperature, energy_capacity -> energyCapacityMj, pump pumping_speed, rocket catalog getters, rail quality multipliers
  assert.equal(CAPYTORIO_FLUID_SPECS.steam.gasTemperature, 15);
  assert.equal(CAPYTORIO_FLUID_SPECS.petroleum_gas.gasTemperature, 25);
  assert.equal(CAPYTORIO_FLUID_SPECS.fusion_plasma.gasTemperature, 1_000_000);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.accumulator.energyCapacityMj, 5);
  assert.equal(getCapytorioAccumulatorCapacityMj('normal'), 5);
  assert.equal(getCapytorioAccumulatorCapacityMj('legendary'), 12.5);
  assert.equal(getCapytorioAccumulatorMaxFlowMw('legendary'), 0.75);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.pump.pumpingSpeed, 1200);
  assert.equal(CAPYTORIO_ENTITY_CATALOG.offshore_pump.pumpingSpeed, 1200);
  assert.equal(getCapytorioPumpSpeedPerSec('pump', 'legendary'), 3000);
  assert.equal(getCapytorioPumpSpeedPerSec('offshore_pump', 'rare'), 1920);
  assert.equal(getCapytorioRocketPartsRequired(), 50);
  assert.equal(getCapytorioRocketPayloadWeightGrams(), 1_000_000);
  const legQuality = CAPYTORIO_QUALITY_CATALOG.find((q) => q.id === 'legendary');
  const rareQuality = CAPYTORIO_QUALITY_CATALOG.find((q) => q.id === 'rare');
  assert.equal(rareQuality?.cargoWagonInventorySizeMultiplier, 1.5);
  assert.equal(rareQuality?.locomotivePowerMultiplier, 1.4);
  assert.equal(rareQuality?.rollingStockMaxSpeedMultiplier, 1.06);
  assert.equal(legQuality?.cargoWagonInventorySizeMultiplier, 2.5);
  assert.equal(legQuality?.locomotivePowerMultiplier, 2.0);
  assert.equal(legQuality?.rollingStockMaxSpeedMultiplier, 1.15);
});

test('Phase 0A: Capypedia 2.0 exposes all 22 fluids, planets, quality tiers, Sausage Dogs, Live/Upcoming badges & clean MJ/footprint prose', () => {
  const catalog = buildCapytorioPediaCatalog();
  assert.ok(catalog.some((e) => e.category === 'fluids' && e.id === 'fusion_plasma' && e.status === 'live'));
  assert.ok(catalog.some((e) => e.category === 'fluids' && e.id === 'water' && e.status === 'live'));
  assert.ok(catalog.some((e) => e.category === 'planets' && e.id === 'planet:lava_world'));
  assert.ok(catalog.some((e) => e.category === 'quality' && e.id === 'quality:legendary'));
  assert.ok(catalog.some((e) => e.category === 'factions' && e.id === 'faction:capys_meadow_sausage_dog'));

  const refinery = getCapytorioPediaEntry('oil_refinery', catalog);
  assert.ok(refinery?.subtitle.includes('5×5'), 'Oil refinery Capypedia subtitle must show 5×5');
  assert.equal(refinery?.description.includes('3×3'), false, 'Oil refinery description must not contain stale 3×3');

  const silo = getCapytorioPediaEntry('rocket_silo', catalog);
  assert.ok(silo?.subtitle.includes('9×9'), 'Rocket silo Capypedia subtitle must show 9×9');

  const reactor = getCapytorioPediaEntry('nuclear_reactor', catalog);
  const reactorFuelSlots = reactor?.stats.find((s) => s.label === 'Fuel Slots')?.value ?? '';
  assert.ok(
    reactorFuelSlots.includes('1') && reactorFuelSlots.includes('auto-insert 5'),
    `Nuclear reactor should expose Fuel Slots stat, got: ${reactorFuelSlots}`
  );

  const coal = getCapytorioPediaEntry('coal', catalog);
  const coalFuel = coal?.stats.find((s) => s.label === 'Fuel')?.value ?? '';
  assert.ok(coalFuel.includes('4MJ'), `Coal fuel stat should include 4MJ, got: ${coalFuel}`);
  assert.equal(coalFuel.includes('6.0 MW surge'), false, 'Stale 6.0 MW surge prose must be removed');

  for (const entry of catalog) {
    assert.equal(
      entry.description.includes('6.0 MW surge') || entry.description.includes('120 items'),
      false,
      `Found stale pre-Phase-0A prose in Capypedia entry ${entry.id}: ${entry.description}`
    );
  }
});

test('Capypedia: attaches exact Official Factorio Wiki and Factoriopedia Online URLs across all Factorio-backed entries', () => {
  const catalog = buildCapytorioPediaCatalog();

  // Guide entries link to all three top-level portals
  const about = getCapytorioPediaEntry('about', catalog);
  assert.equal(about?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/');
  assert.equal(about?.externalLinks?.factoriopediaUrl, 'https://factoriopedia.lukasbach.com/');
  assert.equal(about?.externalLinks?.factorioDataUrl, 'https://github.com/wube/factorio-data');

  // Standard machine & item entries
  const belt = getCapytorioPediaEntry('transport_belt', catalog);
  assert.equal(belt?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/Transport_belt');
  assert.equal(
    belt?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/item/transport-belt'
  );
  assert.equal(
    belt?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/base/prototypes/entity/transport-belts.lua#L151'
  );

  const nuclearReactor = getCapytorioPediaEntry('nuclear_reactor', catalog);
  assert.equal(
    nuclearReactor?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/base/prototypes/entity/entities.lua#L8975'
  );

  // Non-item prototype types required by Factoriopedia Online
  const sciPack = getCapytorioPediaEntry('automation_science_pack', catalog);
  assert.equal(sciPack?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/Automation_science_pack');
  assert.equal(
    sciPack?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/tool/automation-science-pack'
  );

  const speedMod = getCapytorioPediaEntry('speed_module_2', catalog);
  assert.equal(speedMod?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/Speed_module_2');
  assert.equal(
    speedMod?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/module/speed-module-2'
  );
  assert.equal(
    speedMod?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/base/prototypes/item.lua#L2567'
  );

  const loco = getCapytorioPediaEntry('locomotive', catalog);
  assert.equal(
    loco?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/item-with-entity-data/locomotive'
  );

  const armor = getCapytorioPediaEntry('power_armor_mk2', catalog);
  assert.equal(
    armor?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/armor/power-armor-mk2'
  );

  // Fluids (including fusion_plasma -> Wiki Plasma & exact fluid.lua lines)
  const water = getCapytorioPediaEntry('water', catalog);
  assert.equal(
    water?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/base/prototypes/fluid.lua#L28'
  );
  const plasma = getCapytorioPediaEntry('fusion_plasma', catalog);
  assert.equal(plasma?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/Plasma');
  assert.equal(
    plasma?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/fluid/fusion-plasma'
  );
  assert.equal(
    plasma?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/space-age/prototypes/fluid.lua#L152'
  );

  // Technologies (standard + combined/renamed Capytorio overrides + recycler mod)
  const autoTech = getCapytorioPediaEntry('tech:automation', catalog);
  assert.equal(autoTech?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/Automation_(research)');
  assert.equal(
    autoTech?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/technology/automation'
  );
  assert.equal(
    autoTech?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/base/prototypes/technology.lua#L1913'
  );

  const recyclingTech = getCapytorioPediaEntry('tech:recycling', catalog);
  assert.equal(
    recyclingTech?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/recycler/data.lua#L73'
  );

  const captiveTech = getCapytorioPediaEntry('tech:captive_sausage_dog_kennel', catalog);
  assert.equal(
    captiveTech?.externalLinks?.wikiUrl,
    'https://wiki.factorio.com/Captive_biter_spawner_(research)'
  );
  assert.equal(
    captiveTech?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/technology/captive-biter-spawner'
  );

  // lore-guard:allow-interop-fixture:start
  // Planets, orbital surface & space locations (renamed Capy-native IDs still resolve live Wube/Factoriopedia URLs)
  const lava_world = getCapytorioPediaEntry('planet:lava_world', catalog);
  assert.equal(lava_world?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/Vulcanus');
  assert.equal(
    lava_world?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/planet/vulcanus'
  );
  assert.equal(
    lava_world?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/space-age/prototypes/planet/planet.lua#L18'
  );
  const spacePlatform = getCapytorioPediaEntry('planet:space_platform', catalog);
  assert.equal(
    spacePlatform?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/surface/space-platform'
  );
  assert.equal(
    spacePlatform?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/space-age/prototypes/surface.lua#L5'
  );
  const booped = getCapytorioPediaEntry('planet:booped_planet', catalog);
  assert.equal(
    booped?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/space-location/shattered-planet'
  );
  // lore-guard:allow-interop-fixture:end

  // Quality tiers
  const legendary = getCapytorioPediaEntry('quality:legendary', catalog);
  assert.equal(legendary?.externalLinks?.wikiUrl, 'https://wiki.factorio.com/Quality');
  assert.equal(
    legendary?.externalLinks?.factoriopediaUrl,
    'https://factoriopedia.lukasbach.com/#/pedia/quality/legendary'
  );
  assert.equal(
    legendary?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/quality/prototypes/quality.lua#L59'
  );

  // Factorio 2.1-only prototype links to Wiki and exact 2.1.26 Lua line without a broken 2.0 Factoriopedia URL
  const unloadingBay = getCapytorioPediaEntry('landing_pad_unloading_bay', catalog);
  assert.equal(
    unloadingBay?.externalLinks?.wikiUrl,
    'https://wiki.factorio.com/Landing_pad_unloading_bay'
  );
  assert.equal(unloadingBay?.externalLinks?.factoriopediaUrl, undefined);
  assert.equal(
    unloadingBay?.externalLinks?.factorioDataUrl,
    'https://github.com/wube/factorio-data/blob/2.1.26/space-age/prototypes/entity/entities.lua#L546'
  );

  // Capytorio-original entries omit fake Factorio item URLs
  for (const originalId of [
    'orange',
    'yuzu_sap',
    'faction:capys_meadow_sausage_dog',
    'world:beacon',
    'world:terrain',
  ]) {
    const entry = getCapytorioPediaEntry(originalId, catalog);
    assert.equal(
      entry?.externalLinks,
      undefined,
      `Capytorio-original entry ${originalId} should not carry a fake Factorio prototype link`
    );
  }

  // Every external URL in the catalog must use HTTPS and valid host/hash/line formats
  for (const entry of catalog) {
    if (entry.externalLinks?.wikiUrl) {
      assert.match(
        entry.externalLinks.wikiUrl,
        /^https:\/\/wiki\.factorio\.com\//,
        `Invalid Wiki URL on ${entry.id}: ${entry.externalLinks.wikiUrl}`
      );
      if (entry.kind !== 'about' && entry.kind !== 'tutorials') {
        assert.match(
          entry.externalLinks.factorioDataUrl ?? '',
          /^https:\/\/github\.com\/wube\/factorio-data\/blob\/2\.1\.26\/.+\.lua#L[1-9]\d*$/,
          `Missing or malformed pinned wube/factorio-data line URL on ${entry.id}: ${entry.externalLinks.factorioDataUrl}`
        );
      }
    }
    if (entry.externalLinks?.factoriopediaUrl) {
      assert.match(
        entry.externalLinks.factoriopediaUrl,
        /^https:\/\/factoriopedia\.lukasbach\.com\/(?:$|#\/(?:pedia\/[^/]+\/[^/]+|technology\/[^/]+))$/,
        `Invalid Factoriopedia URL on ${entry.id}: ${entry.externalLinks.factoriopediaUrl}`
      );
    }
  }
});

test('Milestone 2 Catalog Parity: live promotions, Capys World capytron recipe, 3x3 rail-support, Space Age upcoming guard, and Capypedia badges', () => {
  // Promoted Milestone 2 entities are live
  for (const id of [
    'rail_ramp',
    'rail_support',
    'rail_signal',
    'rail_chain_signal',
    'fluid_wagon',
    'car',
    'tank',
    'capytron',
    'flamethrower_turret',
  ]) {
    assert.equal(CAPYTORIO_ENTITY_CATALOG[id]?.status, 'live', `Entity ${id} must be live in Milestone 2`);
  }
  assert.deepEqual(CAPYTORIO_ENTITY_CATALOG.rail_support.footprint, { width: 3, height: 3 });

  // All Space Age combat & Penguin World endgame entities are live as of Milestone 4 PR 4
  for (const id of [
    'artillery_wagon',
    'artillery_turret',
    'tesla_turret',
    'rocket_turret',
    'railgun_turret',
    'cryogenic_plant',
    'fusion_reactor',
    'fusion_generator',
  ]) {
    assert.equal(CAPYTORIO_ENTITY_CATALOG[id]?.status, 'live', `Space Age entity ${id} must be live`);
  }
  for (const id of [
    'capys_meadow_sausage_dog',
    'sausage_dog_kennel',
    'lava_world_sausage_dog',
    'swamp_dog',
    'captive_sausage_dog_kennel',
  ]) {
    assert.equal(
      CAPYTORIO_SAUSAGE_DOG_CATALOG.find((d) => d.id === id)?.status,
      'live',
      `Sausage dog prototype ${id} must be live`
    );
  }

  // Promoted & newly added Milestone 2 items & live recipes
  for (const id of [
    'uranium_rounds_magazine',
    'rocket',
    'rocket_launcher',
    'capytron_remote',
    'cannon_shell',
    'flamethrower_ammo',
  ]) {
    assert.equal(CAPYTORIO_ITEM_CATALOG[id]?.status, 'live', `Item ${id} must be live`);
    assert.equal(ALL_RECIPE_BY_ID.get(id)?.status, 'live', `Recipe ${id} must be live`);
  }

  // Capytron recipe is 100% craftable on Capys World without Space Age Swamp World ingredients
  const spiderRecipe = ALL_RECIPE_BY_ID.get('capytron');
  assert.ok(spiderRecipe && spiderRecipe.status === 'live');
  for (const ing of spiderRecipe.ingredients) {
    const ingStatus = CAPYTORIO_ENTITY_CATALOG[ing.item]?.status ?? CAPYTORIO_ITEM_CATALOG[ing.item]?.status;
    assert.equal(ingStatus, 'live', `Capytron ingredient ${ing.item} must be live on Capys World`);
  }
  assert.equal(spiderRecipe.ingredients.some((i) => i.item === 'rocket_turret'), false);
  assert.equal(spiderRecipe.ingredients.some((i) => i.item === 'raw_fish'), false);

  // Promoted Milestone 2 technologies & elevated-rail 3x3 copy
  for (const id of [
    'automated_rail_transportation',
    'automobilism',
    'power_armor',
    'power_armor_mk2',
    'flamethrower',
    'capytron',
    'elevated_rail',
  ]) {
    assert.equal(ALL_TECH_BY_ID.get(id)?.status, 'live', `Tech ${id} must be live`);
  }
  const elevatedTech = ALL_TECH_BY_ID.get('elevated_rail');
  assert.ok(elevatedTech?.subtitle.includes('3x3') && !elevatedTech.subtitle.includes('4x4'));
  assert.equal(ALL_TECH_BY_ID.get('artillery')?.status, 'live');

  // Capypedia exposes Live badges and pinned 2.1.26 links for new/promoted items
  const catalog = buildCapytorioPediaCatalog();
  for (const id of ['capytron_remote', 'cannon_shell', 'flamethrower_ammo', 'rail_ramp', 'rail_support', 'flamethrower_turret']) {
    const entry = getCapytorioPediaEntry(id, catalog);
    assert.equal(entry?.status, 'live', `Capypedia entry ${id} must have Live status`);
    assert.match(entry?.externalLinks?.factorioDataUrl ?? '', /^https:\/\/github\.com\/wube\/factorio-data\/blob\/2\.1\.26\//);
  }
  assert.equal(getCapytorioPediaEntry('faction:capys_meadow_sausage_dog', catalog)?.status, 'live');
});

test('100% Live Capypedia: zero remaining UPCOMING entries across all 112 placeables, 317 recipes, and 275 technologies', () => {
  const catalog = buildCapytorioPediaCatalog();
  const upcomingEntries = catalog.filter((e) => e.status === 'upcoming');
  assert.deepEqual(
    upcomingEntries.map((e) => e.id),
    [],
    `Expected ZERO upcoming Capypedia entries, found: ${upcomingEntries.map((e) => e.id).join(', ')}`
  );

  // Zero upcoming entities or technologies
  assert.deepEqual(
    Object.values(CAPYTORIO_ENTITY_CATALOG)
      .filter((e) => e.status === 'upcoming')
      .map((e) => e.id),
    []
  );
  assert.deepEqual(
    CAPYTORIO_ALL_TECHS.filter((t) => t.status === 'upcoming').map((t) => t.id),
    []
  );
  assert.equal(CAPYTORIO_TECHS.length, 275);
  assert.equal(CAPYTORIO_TECHS.length, CAPYTORIO_ALL_TECHS.length);

  // All 11 promoted/implemented entries are live in Capypedia & Lua catalogs
  for (const id of [
    'fusion_reactor_equipment',
    'power_switch',
    'programmable_speaker',
    'display_panel',
    'nuclear_fuel',
  ]) {
    assert.equal(getCapytorioPediaEntry(id, catalog)?.status, 'live', `Capypedia item/entity ${id} must be live`);
    assert.equal(ALL_RECIPE_BY_ID.get(id)?.status, 'live', `Recipe ${id} must be live`);
  }
  for (const techId of [
    'circuit_network',
    'quality_module',
    'nuclear_power',
    'cascade_enrichment_process',
    'speed_module_2',
    'efficiency_module_2',
    'productivity_module_2',
    'logistic_system',
  ]) {
    assert.equal(ALL_TECH_BY_ID.get(techId)?.status, 'live', `Technology ${techId} must be live`);
    assert.equal(getCapytorioPediaEntry(`tech:${techId}`, catalog)?.status, 'live', `Capypedia tech:${techId} must be live`);
  }

  // Portable fusion reactor recipe unlocked by fusion_reactor_equipment technology
  const fusionRecipe = ALL_RECIPE_BY_ID.get('fusion_reactor_equipment');
  assert.equal(
    fusionRecipe?.requiredTechId,
    'fusion_reactor_equipment',
    'fusion_reactor_equipment technology must unlock fusion_reactor_equipment recipe'
  );
});

test('Phase 2 perf invariants: precompiled catalog-manifest.json parity, tiered Capytorio loader, and Pedia resolver isolation', async () => {
  // 1. Precompiled catalog-manifest.json exists and matches fresh raw-Lua CapytorioLuaParser output (never circular)
  const manifestPath = path.resolve(process.cwd(), 'public/data/capytorio/catalog-manifest.json');
  assert.equal(fs.existsSync(manifestPath), true, 'public/data/capytorio/catalog-manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    schemaVersion: number;
    catalog: {
      recipes: Array<{ id: string }>;
      allRecipes: Array<{ id: string }>;
      techs: Array<{ id: string }>;
      allTechs: Array<{ id: string }>;
      items: Record<string, unknown>;
    };
  };
  assert.equal(manifest.schemaVersion, 2);

  const rawPacks = readAllCanonicalLuaPacksFromNodeDisk();
  assert.ok(rawPacks, 'readAllCanonicalLuaPacksFromNodeDisk() must load all 10 canonical .lua packs');
  const liveParsed = parseCapytorioLuaPackBundle(rawPacks, {
    isCustomOverride: false,
    synthesizeExtras: true,
  });

  assert.equal(
    manifest.catalog.recipes.length,
    liveParsed.recipes.length,
    'catalog-manifest.json playable recipe count must match raw .lua parse'
  );
  assert.equal(
    manifest.catalog.allRecipes.length,
    liveParsed.allRecipes.length,
    'catalog-manifest.json allRecipes count must match raw .lua parse'
  );
  assert.deepEqual(
    manifest.catalog.allRecipes.map((r) => r.id),
    liveParsed.allRecipes.map((r) => r.id),
    'catalog-manifest.json allRecipes IDs must match raw .lua parse exactly'
  );
  assert.equal(
    manifest.catalog.techs.length,
    liveParsed.techs.length,
    'catalog-manifest.json playable tech count must match raw .lua parse'
  );
  assert.equal(
    manifest.catalog.allTechs.length,
    liveParsed.allTechs.length,
    'catalog-manifest.json allTechs count must match raw .lua parse'
  );
  assert.deepEqual(
    manifest.catalog.allTechs.map((t) => t.id),
    liveParsed.allTechs.map((t) => t.id),
    'catalog-manifest.json allTechs IDs must match raw .lua parse exactly'
  );
  assert.equal(
    Object.keys(manifest.catalog.items).length,
    Object.keys(liveParsed.items).length,
    'catalog-manifest.json item count must match raw .lua parse'
  );
  assert.equal(
    CAPYTORIO_ALL_RECIPES.length,
    liveParsed.allRecipes.length,
    'Hydrated CAPYTORIO_ALL_RECIPES must match raw .lua parse'
  );
  assert.equal(
    CAPYTORIO_ALL_TECHS.length,
    liveParsed.allTechs.length,
    'Hydrated CAPYTORIO_ALL_TECHS must match raw .lua parse'
  );

  // Lazy raw Lua source accessor must still populate packs in Node even when startup used catalog-manifest.json
  const activeSources = getActiveCapytorioLuaSources();
  assert.ok(
    activeSources.recipeLua.includes('data:extend'),
    'getActiveCapytorioLuaSources() must lazily expose canonical recipe Lua in Node'
  );
  assert.ok(
    activeSources.techLua.includes('data:extend'),
    'getActiveCapytorioLuaSources() must lazily expose canonical tech Lua in Node'
  );

  // 2. CapytorioEntityInfoPanel must import pure CapytorioPediaResolver (keeps 180 KB feature-capytorio-pedia out of cold boot)
  const panelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
    'utf8'
  );
  assert.ok(
    panelSrc.includes('CapytorioPediaResolver'),
    'CapytorioEntityInfoPanel must import resolvePediaIdFromTileInspection from CapytorioPediaResolver'
  );
  assert.equal(
    /from\s+['"][^'"]*CapytorioPedia['"]/.test(panelSrc),
    false,
    'CapytorioEntityInfoPanel must not statically import CapytorioPedia'
  );

  // 3. CapytorioUniverseManager preserves stashedSpacePlatforms across serializeUniverse() when Space tier is deferred
  const { CapytorioUniverseManager } = await import('../sim/CapytorioUniverseManager.ts');
  const { CapytorioFactoryEngine } = await import('../sim/CapytorioFactoryEngine.ts');
  const { CapytorioSpacePlatformEngine } = await import('../space/CapytorioSpacePlatformEngine.ts');
  const capys_world = new CapytorioFactoryEngine(null, {});
  const uni = new CapytorioUniverseManager(capys_world, 'capys_world', null);
  const samplePlatforms = [
    {
      surfaceId: 'space_platform_1',
      name: 'SS Capybara',
      orbitPlanetId: 'capys_world',
      destinationPlanetId: null,
      transitProgress: 0,
      speedKmPerSec: 0,
      weightKg: 1000,
      thrustNewtons: 0,
      foundationCount: 16,
      hubInventory: {},
      orbitalRequests: [],
      asteroids: [],
      turrets: [],
      collectors: [],
    },
  ];
  uni.hydrateUniverse(
    {
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: {
        pocketItems: {},
        unlockedTechs: [],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: { surfaceId: 'capys_world', machines: [] },
      },
      spacePlatforms: samplePlatforms as never,
    } as never,
    () => new CapytorioFactoryEngine(null, {})
  );
  const roundTripBeforeAttach = uni.serializeUniverse();
  assert.equal(
    roundTripBeforeAttach.spacePlatforms?.length,
    1,
    'stashedSpacePlatforms must survive serializeUniverse() before Space tier attaches'
  );
  const spaceEng = new CapytorioSpacePlatformEngine();
  uni.attachSpacePlatformEngine(spaceEng);
  assert.equal(
    spaceEng.getPlatform('space_platform_1')?.name,
    'SS Capybara',
    'attachSpacePlatformEngine() must hydrate stashed spacePlatforms immediately'
  );
});

test('CapytorioSimConstants leaf module preserves helper behavior and zero runtime imports from CapytorioFactoryEngine', () => {
  assert.equal(tileKey(3, -5), '3,-5');
  assert.equal(CAPYTORIO_BELT_MAX_ITEMS_PER_TILE, CAPYTORIO_BELT_ITEMS_PER_LANE * 2);
  assert.equal(MAX_CAPYTORIO_BLUEPRINT_LIBRARY, 100);
  assert.equal(isCapytorioModuleItem('speed_module'), true);
  assert.equal(isCapytorioModuleItem('iron_plate'), false);

  const spec = resolveCapytorioPlaceableSpec('assembling_machine_1');
  assert.ok(spec && spec.baseType === 'assembler', 'Expected assembling_machine_1 placeable spec');
  assert.deepEqual(getCapytorioToolFootprint('assembling_machine_1', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioPlacementAnchor(10, 20, 'assembling_machine_1', 0), {
    gx: 9,
    gz: 19,
    width: 3,
    height: 3,
  });

  // Guard against reintroducing Rollup circular chunks via runtime imports from CapytorioFactoryEngine
  const leafFiles = [
    'src/capygame/capytorio/core/CapytorioSimConstants.ts',
    'src/capygame/capytorio/core/CapytorioBlueprintService.ts',
    'src/capygame/capytorio/core/CapytorioSerializer.ts',
    'src/capygame/capytorio/networks/CapytorioBotNetwork.ts',
  ];
  const runtimeFactoryImportRe =
    /\bimport\s+(?!type\b)[^;]*\bfrom\s+['"][^'"]*CapytorioFactoryEngine['"]/;
  for (const relPath of leafFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    assert.equal(
      runtimeFactoryImportRe.test(src),
      false,
      `${relPath} must use type-only imports from CapytorioFactoryEngine to avoid Rollup circular chunks`
    );
  }
});

test('PR 1 Catalog Schema: 9 live barrel items, 18 live barrel recipes, and canonical productivity/quality flags', () => {
  const expectedBarrels = [
    'water',
    'crude_oil',
    'heavy_oil',
    'light_oil',
    'petroleum_gas',
    'lubricant',
    'sulfuric_acid',
    'fluoroketone_cold',
    'fluoroketone_hot',
  ];
  for (const fluidId of expectedBarrels) {
    const item = CAPYTORIO_ITEM_CATALOG[`${fluidId}_barrel`];
    assert.ok(item, `${fluidId}_barrel item must exist`);
    assert.equal(item.status, 'live', `${fluidId}_barrel item must be live`);

    const fillRec = RECIPE_BY_ID.get(`fill_${fluidId}_barrel`);
    const emptyRec = RECIPE_BY_ID.get(`empty_${fluidId}_barrel`);
    assert.ok(fillRec, `fill_${fluidId}_barrel must exist in live RECIPE_BY_ID`);
    assert.ok(emptyRec, `empty_${fluidId}_barrel must exist in live RECIPE_BY_ID`);
    assert.equal(fillRec.status, 'live');
    assert.equal(emptyRec.status, 'live');
    assert.equal(fillRec.requiredTechId, 'fluid_handling');
    assert.equal(emptyRec.requiredTechId, 'fluid_handling');
    assert.equal(fillRec.pocketCraftable, false);
    assert.equal(emptyRec.pocketCraftable, false);
    assert.equal(fillRec.craftingCategory, 'crafting-with-fluid');
    assert.equal(emptyRec.craftingCategory, 'crafting-with-fluid');
    assert.equal(fillRec.allowProductivity, false, `fill_${fluidId}_barrel must disallow productivity`);
    assert.equal(emptyRec.allowProductivity, false, `empty_${fluidId}_barrel must disallow productivity`);
  }

  const forbiddenBarrels = [
    'steam',
    'lava',
    'molten_iron',
    'molten_copper',
    'thruster_fuel',
    'thruster_oxidizer',
    'fusion_plasma',
    'ammonia',
    'ammoniacal_solution',
    'electrolyte',
    'fluorine',
    'holmium_solution',
    'lithium_brine',
  ];
  for (const fluidId of forbiddenBarrels) {
    assert.equal(CAPYTORIO_ITEM_CATALOG[`${fluidId}_barrel`], undefined, `${fluidId} must not synthesize barrel item`);
    assert.equal(RECIPE_BY_ID.has(`fill_${fluidId}_barrel`), false, `${fluidId} must not synthesize fill barrel recipe`);
    assert.equal(RECIPE_BY_ID.has(`empty_${fluidId}_barrel`), false, `${fluidId} must not synthesize empty barrel recipe`);
  }

  // Canonical base intermediates/science allow productivity; barrels, reprocessing & finished entities do not
  for (const id of ['iron_gear_wheel', 'electronic_circuit', 'copper_cable', 'automation_science_pack', 'iron_plate']) {
    assert.equal(RECIPE_BY_ID.get(id)?.allowProductivity, true, `${id} must have allowProductivity=true`);
  }
  for (const id of ['assembling_machine_2', 'transport_belt', 'barrel', 'nuclear_fuel_reprocessing']) {
    assert.notEqual(RECIPE_BY_ID.get(id)?.allowProductivity, true, `${id} must not allow productivity`);
  }
  for (const id of [
    'metallic_asteroid_reprocessing',
    'carbonic_asteroid_reprocessing',
    'oxide_asteroid_reprocessing',
  ]) {
    assert.equal(RECIPE_BY_ID.get(id)?.allowQuality, false, `${id} must ban quality modules (FFF-442)`);
    assert.equal(RECIPE_BY_ID.get(id)?.allowProductivity, false, `${id} must ban productivity modules`);
  }
});

test('CapytorioLuaParser (L-14 & L-15): binary arithmetic precedence, prototype-safe tables, and full Lua string escapes', async () => {
  const { parseLuaExtendTables, parseCapytorioLuaCatalog } = await import(
    './CapytorioLuaParser.ts'
  );

  // 1. L-14: Arithmetic operators, precedence, right-associative ^, unary -, floor div //, Lua modulo %, # length, concat ..
  const mathSrc = `
    local base = 2 + 3 * 4
    data:extend({
      {
        addMul = 2 + 3 * 4,
        paren = (2 + 3) * 4,
        subTight = 10-3-2,
        div = 15 / 4,
        floorDiv = 7 // 2,
        floorDivNeg = -7 // 2,
        modPos = 10 % 3,
        modNeg = -1 % 4,
        powRightAssoc = 2 ^ 3 ^ 2,
        negPowPrec = -2 ^ 2,
        parenNegPow = (-2) ^ 2,
        powNegExp = 2 ^ -3,
        divZero = 5 / 0,
        modZero = 5 % 0,
        concatAfterAdd = 1 + 2 .. "x" .. base,
        lenStr = #"capy",
        lenTbl = #{10, 20, 30},
        negList = {-1, -2.5, +4},
      }
    })
  `;
  const [mathRoot] = parseLuaExtendTables(mathSrc);
  assert.ok(mathRoot && mathRoot.array.length === 1);
  const entry = mathRoot.array[0];
  assert.ok(entry && typeof entry === 'object' && entry.kind === 'table');
  assert.equal(entry.map.addMul, 14);
  assert.equal(entry.map.paren, 20);
  assert.equal(entry.map.subTight, 5);
  assert.equal(entry.map.div, 3.75);
  assert.equal(entry.map.floorDiv, 3);
  assert.equal(entry.map.floorDivNeg, -4);
  assert.equal(entry.map.modPos, 1);
  assert.equal(entry.map.modNeg, 3);
  assert.equal(entry.map.powRightAssoc, 512);
  assert.equal(entry.map.negPowPrec, -4);
  assert.equal(entry.map.parenNegPow, 4);
  assert.equal(entry.map.powNegExp, 0.125);
  assert.equal(entry.map.divZero, 0);
  assert.equal(entry.map.modZero, 0);
  assert.equal(entry.map.concatAfterAdd, '3x14');
  assert.equal(entry.map.lenStr, 4);
  assert.equal(entry.map.lenTbl, 3);
  const negList = entry.map.negList;
  assert.ok(negList && typeof negList === 'object' && negList.kind === 'table');
  assert.deepEqual(negList.array, [-1, -2.5, 4]);

  // 2. L-14: Prototype-safe Object.create(null) maps immune to __proto__ / constructor / toString pollution
  const protoSrc = `
    data:extend({
      {
        ["__proto__"] = { polluted = true },
        constructor = "safe-ctor",
        normal = 42,
      }
    })
  `;
  const [protoRoot] = parseLuaExtendTables(protoSrc);
  const protoEntry = protoRoot.array[0];
  assert.ok(protoEntry && typeof protoEntry === 'object' && protoEntry.kind === 'table');
  assert.equal(Object.getPrototypeOf(protoEntry.map), null, 'Lua table map must use null prototype');
  assert.equal(protoEntry.map.toString, undefined, 'Null-prototype map must not inherit Object.prototype.toString');
  assert.equal(protoEntry.map.constructor, 'safe-ctor');
  assert.equal(({} as Record<string, unknown>).polluted, undefined, 'Object.prototype must not be polluted');

  // 3. L-15: Full Lua string escape sequences (\ddd, \xXX, \z, \u{...}, \a, \b, \f, \v, \<newline>)
  const escSrc = [
    'data:extend({',
    '  {',
    '    dec = "\\65\\66\\067",',
    '    hex = "\\x48\\x69",',
    '    zskip = "hello \\z',
    '        world",',
    '    ctrl = "\\a\\b\\f\\v\\t\\n\\r\\\\\\"\\\'",',
    '    uni = "\\u{2605}",',
    '    cont = "line1\\',
    'line2",',
    '  }',
    '})',
  ].join('\n');
  const [escRoot] = parseLuaExtendTables(escSrc);
  const escEntry = escRoot.array[0];
  assert.ok(escEntry && typeof escEntry === 'object' && escEntry.kind === 'table');
  assert.equal(escEntry.map.dec, 'ABC');
  assert.equal(escEntry.map.hex, 'Hi');
  assert.equal(escEntry.map.zskip, 'hello world');
  assert.equal(escEntry.map.ctrl, '\x07\b\f\v\t\n\r\\"\'');
  assert.equal(escEntry.map.uni, '★');
  assert.equal(escEntry.map.cont, 'line1\nline2');

  // 4. End-to-end parseCapytorioLuaCatalog with arithmetic expressions in recipe costs/durations
  const customParsed = parseCapytorioLuaCatalog(
    `
    local mult = 2 + 1
    data:extend({
      {
        type = "recipe",
        name = "yuzu-widget",
        energy_required = 0.5 * (2 + 2),
        ingredients = {
          { type = "item", name = "iron-plate", amount = 2 ^ 3 },
        },
        results = {
          { type = "item", name = "yuzu-widget", amount = mult + 1 },
        },
      }
    })
    `,
    `data:extend({})`
  );
  const widgetRec = customParsed.recipes.find((r) => r.id === 'yuzu_widget');
  assert.ok(widgetRec, 'Custom Lua recipe using arithmetic expressions must parse');
  assert.equal(widgetRec.craftTimeSec, 2);
  assert.deepEqual(widgetRec.ingredients, [{ item: 'iron_plate', count: 8 }]);
  assert.equal(widgetRec.resultCount, 4);
});



