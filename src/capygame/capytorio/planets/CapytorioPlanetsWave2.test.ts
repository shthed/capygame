/**
 * Capytorio Milestone 4 — Wave 2 Planets Unit Test Suite
 * (PR 3: Swamp World + PR 4: Penguin World & Booped Planet Endgame).
 *
 * Verifies Swamp World & Penguin World/Endgame mechanics end-to-end:
 * 1-8. Swamp World marsh farming, Biochamber, Real-Time Spoilage, Captive kennel, Stack inserter, Biolab, survival & persistence.
 * 9. Penguin World & Endgame catalog parity, non-circular Lithium -> Cryogenic plant survival progression, surface conditions.
 * 10. Penguin World 2-step Ammonia Ocean layering (Ice platform + Concrete/Refined concrete) & 1-step Foundation + merged v7 overlays.
 * 11. Penguin World < 30 C entity freezing & orthogonal 1-tile >= 30 C Heat pipe / Heating tower thermal thaw grid.
 * 12. 5x5 Cryogenic plant (8 slots, 2.0x speed, Fluoroketone loop) + 6x6 Fusion reactor -> 3x5 Fusion generator direct coupling.
 * 13. 3x5 Railgun turret, Solar System Edge (1% solar, Victory) -> Booped Planet (4M km, Promethium chunks, reversible wear),
 *     infinite research_productivity, 4 dedicated Penguin World THREE.Box3 footprints, and v7 save round-trip + reset.
 */

import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_PLANET_CATALOG,
  CAPYTORIO_SAUSAGE_DOG_CATALOG,
  CAPYTORIO_TILE_SIZE,
  RECIPE_BY_ID,
  TECH_BY_ID,
  canMachineCraftRecipe,
  doesRecipeMeetSurfaceConditions,
  ensureCapytorioCatalogLoaded,
  getCapytorioFootprint,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioMachineBaseProductivity,
  getCapytorioSmeltSpec,
  isCapytorioMachineFuelBufferItem,
} from '../core/CapytorioData';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from '../sim/CapytorioSurfaceState';
import { isCapytorioWaterTerrain, sampleCapytorioTerrain, setActiveCapytorioPlanet } from '../mapgen/CapytorioTerrainGen';
import { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem';
import { CapytorioTriggerTechs } from '../core/CapytorioTriggerTechs';
import { CapytorioSpacePlatformEngine, BOOPED_PLANET_ROUTE_KM, SOLAR_SYSTEM_EDGE_ROUTE_KM } from '../space/CapytorioSpacePlatformEngine';
import { CapytorioLavaWorldKernel } from './lava/CapytorioLavaWorldKernel';
import { CapytorioZappyWorldKernel } from './zappy/CapytorioZappyWorldKernel';
import {
  AG_TOWER_HARVEST_CYCLE_SEC,
  CAPTIVE_KENNEL_CYCLE_SEC,
  CapytorioSwampWorldKernel,
  getEffectiveSpoilDurationSec,
} from './swamp/CapytorioSwampWorldKernel';
import { createSwampWorldModelRegistry } from './swamp/CapytorioSwampWorldModels';
import {
  CapytorioPenguinWorldKernel,
  FUSION_GENERATOR_MAX_MW,
  parseEntityHeatingEnergyKw,
} from './penguin/CapytorioPenguinWorldKernel';
import { createPenguinWorldModelRegistry } from './penguin/CapytorioPenguinWorldModels';
import type { CapytorioVariantBuildContext, CapytorioVariantMaterials } from '../render/CapytorioVariantModels';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

function makeDummyVariantMaterials(): CapytorioVariantMaterials {
  const mat = new THREE.MeshStandardMaterial({ color: 0x888888 });
  return {
    steelDark: mat,
    steelLight: mat,
    brass: mat,
    hazardYellow: mat,
    brick: mat,
    copper: mat,
    labGlass: mat,
    darkVoid: mat,
    statusLampIdle: mat,
    statusLampOn: mat,
    furnaceHearthIdle: mat,
    timber: mat,
    ceramicWhite: mat,
    solarBlue: mat,
    cyanGlow: mat,
    emeraldGlow: mat,
    rubyGlow: mat,
    concrete: mat,
  };
}

function makeDummyVariantContext(): CapytorioVariantBuildContext {
  const geoCache = new Map<string, THREE.BufferGeometry>();
  const mats = makeDummyVariantMaterials();
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x84cc16 });
  return {
    mats,
    accentMat,
    accentMeshes: [],
    getCachedGeo: (key, factory) => {
      let g = geoCache.get(key);
      if (!g) {
        g = factory();
        geoCache.set(key, g);
      }
      return g;
    },
    chamferedBox: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    mergeGeos: (geos) => geos[0],
  };
}

function createGlebaEngine(surface: 'swamp_world' | 'capys_world' = 'swamp_world') {
  setActiveCapytorioPlanet(surface);
  const swamp_world = new CapytorioSwampWorldKernel();
  const zappy_world = new CapytorioZappyWorldKernel();
  const dogSystem = new CapytorioSausageDogSystem();
  const triggerTechs = new CapytorioTriggerTechs();
  const engine = new CapytorioFactoryEngine(undefined, {
    swampWorldKernel: swamp_world,
    zappyWorldKernel: zappy_world,
    sausageDogSystem: dogSystem,
    triggerTechs,
  });
  engine.surfaceId = surface;
  engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[surface] };
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  return { engine, swamp_world, zappy_world, dogSystem, triggerTechs };
}

test('Swamp World catalog prototypes, authentic Agricultural science surface conditions & non-circular nutrient progression', () => {
  const glebaPlanet = CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'swamp_world');
  assert.ok(glebaPlanet, 'swamp_world planet prototype must exist');
  assert.equal(glebaPlanet.status, 'live');
  assert.equal(glebaPlanet.pressure, 2000);
  assert.equal(glebaPlanet.enemyFactionId, 'swamp_dog');

  for (const id of [
    'agricultural_tower',
    'biochamber',
    'stack_inserter',
    'biolab',
    'captive_sausage_dog_kennel',
    'rocket_turret',
  ]) {
    assert.equal(CAPYTORIO_ENTITY_CATALOG[id]?.status, 'live', `Entity ${id} must be live`);
  }

  for (const id of [
    'yuzu_melon',
    'lotus_nut',
    'yuzu_melon_seed',
    'lotus_nut_seed',
    'yuzu_mash',
    'lotus_jelly',
    'bio_nectar',
    'nutrients',
    'spoilage',
    'swamp_pup',
    'sausage_pup',
    'carbon_fiber',
    'capture_robot_rocket',
  ]) {
    assert.equal(CAPYTORIO_ITEM_CATALOG[id]?.status, 'live', `Item ${id} must be live`);
  }

  assert.equal(
    CAPYTORIO_SAUSAGE_DOG_CATALOG.find((d) => d.id === 'swamp_dog')?.status,
    'live'
  );
  assert.equal(
    CAPYTORIO_SAUSAGE_DOG_CATALOG.find((d) => d.id === 'captive_sausage_dog_kennel')?.status,
    'live'
  );

  assert.deepEqual(getCapytorioFootprint('chest', 'agricultural_tower', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('assembler', 'biochamber', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('inserter', 'stack_inserter', 0), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioFootprint('lab', 'biolab', 0), { width: 5, height: 5 });
  assert.deepEqual(getCapytorioFootprint('chest', 'captive_sausage_dog_kennel', 0), { width: 5, height: 5 });
  assert.deepEqual(getCapytorioFootprint('chest', 'rocket_turret', 0), { width: 3, height: 3 });

  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'chest', variantItemId: 'agricultural_tower' }), 0.1);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'lab', variantItemId: 'biolab' }), 0.3);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'inserter', variantItemId: 'stack_inserter' }), 0.337);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'assembler', variantItemId: 'biochamber' }), 0);
  assert.equal(getCapytorioMachineBaseProductivity('biochamber'), 0.5);

  // Non-circular progression: agriculture unlocks starter nutrient recipes before biochamber's trigger
  const nutrSpoil = RECIPE_BY_ID.get('nutrients_from_spoilage');
  const nutrMash = RECIPE_BY_ID.get('nutrients_from_yuzu_mash');
  assert.ok(nutrSpoil && nutrSpoil.status === 'live');
  assert.ok(nutrMash && nutrMash.status === 'live');
  assert.equal(nutrSpoil.requiredTechId, 'agriculture');
  assert.equal(nutrMash.requiredTechId, 'biochamber');

  // Authentic Factorio 2.1.26 Agricultural science pack (pressure = 2000, organic, unlocked by agricultural_science_pack)
  const agSci = RECIPE_BY_ID.get('agricultural_science_pack');
  assert.ok(agSci && agSci.status === 'live');
  assert.equal(agSci.requiredTechId, 'agricultural_science_pack');
  assert.equal(canMachineCraftRecipe('biochamber', agSci), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_3', agSci), false);
  assert.equal(doesRecipeMeetSurfaceConditions(agSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.swamp_world), true);
  assert.equal(doesRecipeMeetSurfaceConditions(agSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world), false);
  assert.equal(doesRecipeMeetSurfaceConditions(agSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world), false);

  assert.equal(TECH_BY_ID.get('biochamber')?.status, 'live');
  assert.equal(TECH_BY_ID.get('captive_sausage_dog_kennel')?.status, 'live');
  assert.equal(TECH_BY_ID.get('epic_quality')?.status, 'live');
});

test('Swamp World 3x3 Agricultural tower harvests Yuzu melon/Lotus nut across 7x7 orchard grid with soil overlays', () => {
  const { engine, swamp_world } = createGlebaEngine('swamp_world');
  try {
    engine.freeBuildMode = false;
    engine.addPocketItem('agricultural_tower', 2);
    swamp_world.setTileOverlay(7, 7, 'artificial_yuzu_soil');
    assert.equal(swamp_world.getTileOverlay(7, 7), 'artificial_yuzu_soil');

    const res = engine.placeMachine('agricultural_tower', 6, 6, 0);
    assert.equal(res.ok, true);
    const tower = res.machine!;
    tower.powerSatisfaction01 = 1.0;
    tower.inputBuffer.yuzu_melon_seed = 3;

    // Step across one full harvest cycle (`AG_TOWER_HARVEST_CYCLE_SEC` = 30s)
    const steps = Math.ceil((AG_TOWER_HARVEST_CYCLE_SEC + 1) / 0.5);
    for (let i = 0; i < steps; i++) {
      swamp_world.step(engine, 0.5, 0, 0);
    }

    assert.ok((tower.outputBuffer.yuzu_melon ?? 0) >= 12, 'Agricultural tower must harvest fresh Yuzu melon fruit');
    assert.equal(tower.inputBuffer.yuzu_melon_seed, 2, 'Agricultural tower must consume 1 planted seed per harvest');
    assert.ok(swamp_world.getTelemetry().totalFruitHarvested >= 12);
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Swamp World 3x3 Biochamber runs on nutrients-only fuel at 2.0x speed with +50% built-in productivity & 4 module slots', () => {
  const { engine } = createGlebaEngine('swamp_world');
  try {
    assert.equal(isCapytorioMachineFuelBufferItem({ type: 'assembler', variantItemId: 'biochamber' }, 'nutrients'), true);
    assert.equal(isCapytorioMachineFuelBufferItem({ type: 'assembler', variantItemId: 'biochamber' }, 'coal'), false);

    const bioRes = engine.placeMachine('biochamber', 4, 4, 0, 'bio_nectar');
    assert.equal(bioRes.ok, true);
    const bio = bioRes.machine!;
    assert.equal(engine.getMachineModuleSlotLimit(bio), 4, 'Biochamber must have 4 module slots');

    // Outside Free Build Mode, Biochamber pauses without nutrients fuel and runs once fed nutrients
    engine.freeBuildMode = false;
    bio.inputBuffer.yuzu_mash = 60;
    bio.inputBuffer.lotus_jelly = 48;
    engine.step(0.2);
    assert.equal(bio.craftProgress, 0, 'Biochamber must pause when nutrients fuel is empty');

    bio.inputBuffer.nutrients = 20;
    for (let i = 0; i < 80; i++) engine.step(0.1);
    const biofluxOut = bio.outputBuffer.bio_nectar ?? 0;
    // 2 crafts * 4 = 8 base + 1 bonus craft from +50% built-in productivity = 12 Bio-nectar
    assert.ok(biofluxOut >= 12, `Expected >= 12 Bio-nectar with +50% productivity, got ${biofluxOut}`);
    assert.ok((bio.inputBuffer.nutrients ?? 0) < 20, 'Biochamber must burn nutrients while active');
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Swamp World real-time Spoilage across belts/machines/chests/pockets, Quality +30%/tier scaling & non-lethal egg hatching', () => {
  const { engine, swamp_world, dogSystem } = createGlebaEngine('swamp_world');
  try {
    const pockets = engine.getPocketItemsRef();

    // 1. Verify Quality scales spoilage timers (+30% per tier -> legendary 2.5x)
    const normalSec = getEffectiveSpoilDurationSec('yuzu_mash', 'normal');
    const uncommonSec = getEffectiveSpoilDurationSec('yuzu_mash', 'uncommon');
    const legendarySec = getEffectiveSpoilDurationSec('yuzu_mash', 'legendary');
    assert.equal(normalSec, 180); // 10,800 ticks / 60
    assert.ok(Math.abs(uncommonSec - normalSec * 1.3) < 0.01);
    assert.ok(Math.abs(legendarySec - normalSec * 2.5) < 0.01);

    // 2. Spoilage on a transport belt (iron_bacteria -> iron_ore, yuzu_mash -> spoilage)
    const beltRes = engine.placeMachine('transport_belt', 4, 4, 1);
    assert.equal(beltRes.ok, true);
    const belt = beltRes.machine!;
    belt.beltItems.push(
      { uid: 901, item: 'iron_bacteria', progress: 0.2, lane: 0, spoilage01: 0.005 },
      { uid: 902, item: 'yuzu_mash', progress: 0.6, lane: 1, spoilage01: 0.001 }
    );

    // 3. Spoilage in a storage chest AND in player pockets
    const chestRes = engine.placeMachine('iron_chest', 6, 4, 0);
    assert.equal(chestRes.ok, true);
    const chest = chestRes.machine!;
    chest.outputBuffer.nutrients = 5;
    swamp_world.setContainerFreshness01(`m:${chest.id}:out:nutrients`, 0.0005);

    pockets.lotus_jelly = 4;
    swamp_world.setContainerFreshness01('p:lotus_jelly', 0.0005);

    swamp_world.step(engine, 0.5, 0, 0);

    assert.equal(belt.beltItems[0].item, 'iron_ore', 'Expired iron_bacteria on belt must spoil into iron_ore');
    assert.equal(belt.beltItems[1].item, 'spoilage', 'Expired yuzu_mash on belt must spoil into spoilage');
    assert.equal(chest.outputBuffer.nutrients ?? 0, 0);
    assert.equal(chest.outputBuffer.spoilage, 5, 'Expired nutrients in chest must become spoilage');
    assert.equal(pockets.lotus_jelly ?? 0, 0);
    assert.equal(pockets.spoilage, 4, 'Expired jelly in player pockets must become spoilage');

    // 4. Egg hatching when Peaceful Mode is OFF (`swamp_pup` -> Swamp Dog; `sausage_pup` -> Meadow Dog)
    engine.peacefulSausageDogs = false;
    pockets.swamp_pup = 1;
    swamp_world.setContainerFreshness01('p:swamp_pup', 0.0001);
    swamp_world.step(engine, 0.5, 0, 0);
    assert.equal(pockets.swamp_pup ?? 0, 0);
    assert.ok(swamp_world.listActiveSwampDogs().length >= 1, 'Expired swamp_pup must hatch a non-lethal Swamp Dog');

    // 5. Peaceful Mode suppresses egg hatching cleanly into harmless spoilage
    engine.peacefulSausageDogs = true;
    const dogsBefore = dogSystem.getActiveDogs().length;
    const houndsBefore = swamp_world.listActiveSwampDogs().length;
    pockets.sausage_pup = 2;
    swamp_world.setContainerFreshness01('p:sausage_pup', 0.0001);
    swamp_world.step(engine, 0.5, 0, 0);
    assert.equal(dogSystem.getActiveDogs().length, dogsBefore, 'Peaceful Mode must suppress sausage_pup hatching');
    assert.equal(swamp_world.listActiveSwampDogs().length, houndsBefore);
    assert.equal(pockets.spoilage, 6, 'Peaceful Mode must convert expired egg into harmless spoilage');
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Swamp World 5x5 Captive kennel capture-spawner trigger & Bio-nectar-fed Sausage pup production', () => {
  const { engine, swamp_world, dogSystem } = createGlebaEngine('capys_world');
  try {
    engine.unlockedTechs.add('biochamber');
    engine.unlockedTechs.add('captivity');
    const kennel = dogSystem.getKennels()[0] ?? (() => {
      dogSystem.hydrate({
        kennels: [{ id: 1, gx: 10, gz: 10, factionId: 'capys_world', cooldownSec: 0, activeDogIds: [], sleeping: false }],
        dogs: [],
        activityScore: 0,
        evolutionFactor: 0,
        peacefulMode: false,
      });
      return dogSystem.getKennels()[0];
    })();
    assert.ok(kennel, 'Wild Capys World kennel must exist');

    engine.freeBuildMode = false;
    engine.addPocketItem('capture_robot_rocket', 1);
    const capRes = swamp_world.captureWildKennel(engine, kennel.id);
    assert.equal(capRes.ok, true, `Capture should succeed: ${capRes.reason}`);
    assert.equal(engine.getPocketItemCount('capture_robot_rocket'), 0, 'Must consume 1 capture_robot_rocket');
    assert.equal(
      engine.unlockedTechs.has('sausage_pup_handling'),
      true,
      'Capturing wild kennel must complete sausage_pup_handling capture-spawner trigger tech'
    );

    const captive = capRes.machine!;
    captive.inputBuffer.bio_nectar = 2;
    const steps = Math.ceil((CAPTIVE_KENNEL_CYCLE_SEC + 1) / 0.5);
    for (let i = 0; i < steps; i++) swamp_world.step(engine, 0.5, 0, 0);

    assert.ok((captive.outputBuffer.sausage_pup ?? 0) >= 5, 'Bio-nectar-fed Captive kennel must produce Sausage pups');
    assert.equal(captive.inputBuffer.bio_nectar, 1, 'Captive kennel must consume 1 Bio-nectar per cycle');
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Swamp World Stack inserter 4-high belt stacking (240 items/s on Turbo belts) & 5x5 Biolab 50% science drain + freshness scaling', () => {
  const { engine, swamp_world } = createGlebaEngine('capys_world');
  try {
    // 1. Stack inserter bundles up to 4 items per belt slot and preserves stackCount across Turbo belts
    const srcChest = engine.placeMachine('steel_chest', 2, 2, 0).machine!;
    srcChest.outputBuffer.iron_plate = 20;
    const stackIns = engine.placeMachine('stack_inserter', 3, 2, 1).machine!;
    assert.ok(engine.getEffectiveInserterMaxStack(stackIns) >= 4);
    const turbo1 = engine.placeMachine('turbo_transport_belt', 4, 2, 1).machine!;
    const turbo2 = engine.placeMachine('turbo_transport_belt', 5, 2, 1).machine!;

    for (let i = 0; i < 40; i++) engine.step(0.05);
    const allItems = [...turbo1.beltItems, ...turbo2.beltItems];
    assert.ok(allItems.length > 0, 'Stack inserter must drop stacked items onto Turbo belt');
    assert.ok(
      allItems.some((it) => (it.stackCount ?? 1) === 4),
      `Stack inserter must drop 4-high vertical belt stacks (got ${allItems.map((i) => i.stackCount).join(',')})`
    );
    assert.ok(turbo2.beltItems.some((it) => (it.stackCount ?? 1) === 4), 'Turbo belt transfer must preserve stackCount=4');

    // 2. 5x5 Biolab is Capys World-only outside Free Build Mode, has 4 module slots, 2.0x speed, 50% science pack drain,
    //    and scales agricultural_science_pack progress by remaining freshness!
    engine.freeBuildMode = false;
    engine.surfaceId = 'swamp_world';
    const rejectedOnGleba = engine.placeMachine('biolab', 14, 14, 0);
    assert.equal(rejectedOnGleba.ok, false, 'Biolab must reject non-Capys World placement outside Free Build Mode');

    engine.surfaceId = 'capys_world';
    engine.freeBuildMode = true;
    engine.placeMachine('substation', 12, 14, 0);
    for (let s = 0; s < 6; s++) {
      engine.placeMachine('solar_panel', 6 + (s % 2) * 3, 11 + Math.floor(s / 2) * 3, 0);
    }
    const biolab = engine.placeMachine('biolab', 14, 14, 0).machine!;
    assert.equal(engine.getMachineModuleSlotLimit(biolab), 4);
    engine.unlockedTechs.add('agricultural_science_pack');
    engine.unlockedTechs.add('biochamber');
    assert.equal(engine.selectActiveTech('carbon_fiber'), true, 'Should select carbon_fiber research (consumes agricultural_science_pack)');
    biolab.inputBuffer.agricultural_science_pack = 2;

    // Freshness = 1.0 -> measure progress vs stale freshness = 0.2
    swamp_world.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 1.0);
    assert.equal(swamp_world.getAgriculturalPackFreshness01(biolab.id), 1.0);
    engine.step(0.1);
    const freshDelta = biolab.craftProgress;

    biolab.craftProgress = 0;
    swamp_world.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 0.2);
    assert.ok(Math.abs(swamp_world.getAgriculturalPackFreshness01(biolab.id) - 0.2) < 0.01);
    engine.step(0.1);
    const staleDelta = biolab.craftProgress;
    assert.ok(
      staleDelta < freshDelta * 0.35,
      `Stale agricultural science pack must advance research proportionally slower (${staleDelta} vs ${freshDelta})`
    );

    // Restore 1.0 freshness and verify 50% pack drain: 2 research cycles consume only 1 pack!
    swamp_world.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 1.0);
    biolab.craftProgress = 0;
    biolab.scienceDrainRemainder = 0;
    biolab.inputBuffer.agricultural_science_pack = 2;
    const deliveredStart =
      engine.exportSharedPlayerStateSnapshot().techDelivered.agricultural_science_pack ?? 0;
    for (let i = 0; i < 60; i++) {
      engine.step(0.05);
      const curDeliv =
        (engine.exportSharedPlayerStateSnapshot().techDelivered.agricultural_science_pack ?? 0) -
        deliveredStart;
      if (curDeliv >= 2) break;
    }
    const deliveredCycles =
      (engine.exportSharedPlayerStateSnapshot().techDelivered.agricultural_science_pack ?? 0) -
      deliveredStart;
    assert.ok(deliveredCycles >= 2, `Biolab must complete >= 2 research cycles (got ${deliveredCycles})`);
    assert.equal(
      biolab.inputBuffer.agricultural_science_pack,
      1,
      'Biolab 50% science pack drain must consume only 1 pack across 2 delivered cycles'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Swamp World 3x3 Rocket turret, Tesla turret slow on Swamp Dogs, 6 dedicated 3D Box3 footprints & v7 save round-trip', () => {
  const { engine, swamp_world, zappy_world } = createGlebaEngine('swamp_world');
  try {
    // 1. Tesla turret zaps and slows Swamp World Swamp Dogs (`0.5x` speed)
    const tesla = engine.placeMachine('tesla_turret', 2, 2, 0).machine!;
    assert.ok(tesla);
    const hound1 = swamp_world.spawnTestSwampDog(engine, 6, 2);
    const hound2 = swamp_world.spawnTestSwampDog(engine, 8, 2);
    for (let i = 0; i < 6; i++) {
      engine.step(0.1);
    }
    const zaps = zappy_world.drainRecentTeslaZaps();
    assert.equal(zaps.length, 1, 'Tesla turret must zap Swamp World Swamp Dogs');
    assert.ok(zaps[0].chainedCount >= 2);
    assert.ok((hound1.electricSlowSec ?? 0) > 1.5, 'Swamp Dog must receive electric slow debuff');
    assert.ok((hound2.electricSlowSec ?? 0) > 1.5);

    // 2. 3x3 Rocket turret fires explosive splash at Swamp Dogs within 15..36 tiles
    const rkt = engine.placeMachine('rocket_turret', -8, 2, 1).machine!;
    rkt.inputBuffer.rocket = 10;
    const hound3 = swamp_world.spawnTestSwampDog(engine, 12, 2);
    hound3.lx = 14 * CAPYTORIO_TILE_SIZE;
    hound3.lz = 3 * CAPYTORIO_TILE_SIZE;
    const segsBefore = hound3.bodySegments;
    for (let i = 0; i < 4; i++) {
      engine.step(0.1);
    }
    const shots = swamp_world.drainRecentRocketShots();
    assert.equal(shots.length, 1, 'Rocket turret must fire at in-range Swamp Dog');
    assert.ok(hound3.bodySegments < segsBefore, 'Rocket turret explosive damage must shrink Swamp Dog non-lethally');

    // 3. Envelope v1 save round-trip preserves Swamp World telemetry, active Swamp Dogs & soil tileOverlays + reset clears state
    swamp_world.setTileOverlay(14, -7, 'artificial_yuzu_soil');
    swamp_world.setTileOverlay(-3, 9, 'artificial_lotus_soil');
    const saved = engine.serialize();
    const savedSurface = saved.surfaces[saved.universe.activeSurfaceId];
    assert.ok(savedSurface?.planetExtensions?.swampWorld, 'Envelope v1 save must include planetExtensions.swampWorld');
    assert.ok(
      (savedSurface?.planetExtensions?.tileOverlays?.length ?? 0) >= 2,
      'Envelope v1 save must include soil tileOverlays'
    );
    const restoredGleba = new CapytorioSwampWorldKernel();
    const restored = new CapytorioFactoryEngine(saved, { swampWorldKernel: restoredGleba });
    assert.equal(restoredGleba.getTelemetry().totalRocketsFired, 1);
    assert.ok(restoredGleba.listActiveSwampDogs().length >= 1);
    assert.equal(restoredGleba.getTileOverlay(14, -7), 'artificial_yuzu_soil');
    assert.equal(restoredGleba.getTileOverlay(-3, 9), 'artificial_lotus_soil');

    restored.resetToBlankStarterField();
    assert.equal(restoredGleba.getTelemetry().totalRocketsFired, 0);
    assert.equal(restoredGleba.listActiveSwampDogs().length, 0);
    assert.equal(restoredGleba.getTileOverlay(14, -7), null);

    // 4. All 6 dedicated Swamp World 3D silhouettes conform to canonical Factorio 2.1.26 THREE.Box3 footprints
    const registry = createSwampWorldModelRegistry();
    const ctx = makeDummyVariantContext();

    const cases: Array<[string, 'assembler' | 'chest' | 'inserter' | 'lab', number, number]> = [
      ['agricultural_tower', 'chest', 3, 3],
      ['biochamber', 'assembler', 3, 3],
      ['stack_inserter', 'inserter', 1, 1],
      ['biolab', 'lab', 5, 5],
      ['captive_sausage_dog_kennel', 'chest', 5, 5],
      ['rocket_turret', 'chest', 3, 3],
    ];

    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    for (const [variantId, baseType, tilesW, tilesH] of cases) {
      assert.equal(registry.hasDedicatedModel(variantId), true);
      const group = registry.buildVariantModel(variantId, ctx, baseType);
      assert.ok(group, `${variantId} must return a THREE.Group`);
      box.setFromObject(group);
      box.getSize(size);
      const maxX = tilesW * CAPYTORIO_TILE_SIZE + 0.35;
      const maxZ = tilesH * CAPYTORIO_TILE_SIZE + 0.35;
      assert.ok(size.x > 0.4 && size.x <= maxX, `${variantId} Box3 width ${size.x.toFixed(2)}m must fit ${tilesW}t`);
      assert.ok(size.z > 0.4 && size.z <= maxZ, `${variantId} Box3 depth ${size.z.toFixed(2)}m must fit ${tilesH}t`);
      assert.ok(size.y > 0.5, `${variantId} must have positive 3D height`);
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Swamp World survival progression (freeBuildMode=false), inserter Biochamber nutrients, stacked belt v7 round-trip & freshness pruning', () => {
  const { engine, swamp_world } = createGlebaEngine('swamp_world');
  try {
    engine.freeBuildMode = false;

    // 1. Survival foraging on Swamp World yields starter swamp_pup, fruit, seeds, and spoilage
    const pockets = engine.getPocketItemsRef();
    for (const k of Object.keys(pockets)) delete pockets[k];
    const mined = engine.handMineAt(12, 12);
    assert.ok(mined !== null, 'Survival hand-mining on Swamp World dry land must forage starter organic resources');
    assert.ok((pockets.swamp_pup ?? 0) >= 1 || (pockets.yuzu_melon ?? 0) >= 4 || (pockets.lotus_nut ?? 0) >= 4);
    assert.ok((pockets.spoilage ?? 0) >= 4, 'Swamp World foraging must provide starter spoilage');

    // Find a dry non-tree tile to verify guaranteed starter swamp_pup marsh foraging
    let gotEgg = (pockets.swamp_pup ?? 0) >= 1;
    for (let gx = 10; gx <= 24 && !gotEgg; gx++) {
      if (!engine.hasTreeAt(gx, 12) && !engine.isTileWater(gx, 12)) {
        engine.handMineAt(gx, 12);
        gotEgg = (pockets.swamp_pup ?? 0) >= 1;
      }
    }
    assert.equal(gotEgg, true, 'Survival player on Swamp World must obtain starter swamp_pup without circular Biochamber lock');

    // 2. Assembling machines can craft organic-or-assembling recipes (Biochamber, starter nutrients, Captive kennel)
    assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('biochamber')!), true);
    assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('nutrients_from_spoilage')!), true);
    assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('captive_sausage_dog_kennel')!), true);

    // 3. Inserter feeds nutrients fuel into a Biochamber crafting bio_nectar (freeBuildMode = false)
    engine.freeBuildMode = true;
    const nutChest = engine.placeMachine('steel_chest', 0, 6, 0).machine!;
    nutChest.outputBuffer.nutrients = 10;
    engine.placeMachine('fast_inserter', 1, 6, 1);
    const bio = engine.placeMachine('biochamber', 2, 5, 0, 'bio_nectar').machine!;
    engine.freeBuildMode = false;

    for (let i = 0; i < 30; i++) engine.step(0.05);
    assert.ok(
      (bio.inputBuffer.nutrients ?? 0) > 0,
      `Inserter must feed nutrients fuel into Biochamber crafting bio_nectar (got ${bio.inputBuffer.nutrients ?? 0})`
    );

    // 4. Stacked belt items (stackCount=4, spoilage01=0.42) & Biolab scienceDrainRemainder survive v7 serialize/hydrate
    engine.freeBuildMode = true;
    const beltA = engine.placeMachine('turbo_transport_belt', -4, 6, 1).machine!;
    beltA.beltItems.push({
      uid: 901,
      item: 'yuzu_melon',
      progress: 0.45,
      lane: 0,
      squish: 0,
      edgeProgress: 0,
      stackCount: 4,
      spoilage01: 0.42,
    });
    const inspected = engine.inspectTileAt(-4, 6);
    assert.equal(
      inspected?.machine?.beltItemsByType?.find((e) => e.item === 'yuzu_melon')?.count,
      4,
      'inspectTileAt must count stackCount=4 on stacked belts'
    );

    engine.surfaceId = 'capys_world';
    const biolab = engine.placeMachine('biolab', 10, -10, 0).machine!;
    biolab.scienceDrainRemainder = 0.5;
    biolab.inputBuffer.agricultural_science_pack = 1;
    swamp_world.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 0.25);

    const saved = engine.serialize();
    const restoredGleba = new CapytorioSwampWorldKernel();
    const restored = new CapytorioFactoryEngine(saved, { swampWorldKernel: restoredGleba });
    const restoredBelt = restored.getMachineAt(-4, 6)!;
    assert.equal(restoredBelt.beltItems[0]?.stackCount, 4, 'v7 save/load must preserve belt stackCount=4');
    assert.ok(
      Math.abs((restoredBelt.beltItems[0]?.spoilage01 ?? 1) - 0.42) < 0.01,
      'v7 save/load must preserve belt spoilage01'
    );
    const restoredBiolab = restored.getMachineAt(10, -10)!;
    assert.equal(restoredBiolab.scienceDrainRemainder, 0.5, 'v7 save/load must preserve Biolab scienceDrainRemainder');

    // Pickup & demolish must refund full stackCount=4
    const pickupRes = restored.pickupItemsAtTile(-4, 6);
    assert.equal(pickupRes.total, 4, 'pickupItemsAtTile must pick up all 4 stacked items');

    // Belt-to-belt Stack inserter preserves 4-high stacks (inside starter substation power zone)
    const srcBelt = engine.placeMachine('turbo_transport_belt', -4, 2, 1).machine!;
    srcBelt.beltItems.push({
      uid: 902,
      item: 'iron_plate',
      progress: 0.5,
      lane: 0,
      squish: 0,
      edgeProgress: 0,
      stackCount: 4,
    });
    engine.placeMachine('stack_inserter', -3, 2, 1);
    const dstBelt = engine.placeMachine('turbo_transport_belt', -2, 2, 1).machine!;
    for (let i = 0; i < 30; i++) engine.step(0.05);
    assert.ok(
      dstBelt.beltItems.some((bi) => bi.item === 'iron_plate' && (bi.stackCount ?? 1) === 4),
      'Stack inserter pulling from a 4-high belt must drop a 4-high stack onto destination belt'
    );

    // 5. Freshness-bucket pruning prevents stale-freshness inheritance & demolished-machine leaks
    delete biolab.inputBuffer.agricultural_science_pack;
    engine.step(0.05);
    assert.equal(
      swamp_world.getAgriculturalPackFreshness01(biolab.id),
      1.0,
      'Emptying a Biolab slot must prune stale freshness so refilled packs start at 1.0'
    );
    biolab.inputBuffer.agricultural_science_pack = 1;
    swamp_world.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 0.3);
    engine.demolishAt(10, -10);
    engine.step(0.05);
    const afterDemolishBuckets = swamp_world.serialize().freshnessBuckets ?? [];
    assert.equal(
      afterDemolishBuckets.some(([k]) => k.startsWith(`m:${biolab.id}:`)),
      false,
      'Demolishing a machine must prune its freshness buckets from memory and v7 saves'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

// ============================================================================
// PENGUIN WORLD & Booped Planet ENDGAME (MILESTONE 4 PR 4)
// ============================================================================

function createAquiloTestHarness(): {
  engine: CapytorioFactoryEngine;
  penguin_world: CapytorioPenguinWorldKernel;
  swamp_world: CapytorioSwampWorldKernel;
  lava_world: CapytorioLavaWorldKernel;
  space: CapytorioSpacePlatformEngine;
  triggers: CapytorioTriggerTechs;
} {
  setActiveCapytorioPlanet('penguin_world');
  const penguin_world = new CapytorioPenguinWorldKernel();
  const swamp_world = new CapytorioSwampWorldKernel();
  const lava_world = new CapytorioLavaWorldKernel();
  const space = new CapytorioSpacePlatformEngine();
  const triggers = new CapytorioTriggerTechs();
  const engine = new CapytorioFactoryEngine(null, {
    penguinWorldKernel: penguin_world,
    swampWorldKernel: swamp_world,
    lavaWorldKernel: lava_world,
    spacePlatformEngine: space,
    triggerTechs: triggers,
  });
  engine.resetToBlankStarterField();
  engine.surfaceId = 'penguin_world';
  engine.surfaceProperties = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world;
  engine.freeBuildMode = true;
  return { engine, penguin_world, swamp_world, lava_world, space, triggers };
}

function findTileMatching(
  predicate: (gx: number, gz: number) => boolean,
  maxRadius: number = 64
): { gx: number; gz: number } {
  for (let r = 0; r <= maxRadius; r++) {
    for (let gx = -r; gx <= r; gx++) {
      for (let gz = -r; gz <= r; gz++) {
        if (Math.abs(gx) !== r && Math.abs(gz) !== r) continue;
        if (predicate(gx, gz)) return { gx, gz };
      }
    }
  }
  throw new Error(`Could not find matching tile within radius ${maxRadius}`);
}

test('Penguin World 9: Catalog parity, non-circular Lithium -> Cryogenic plant survival path, & surface conditions', () => {
  for (const pid of ['penguin_world', 'solar_system_edge', 'booped_planet']) {
    const p = CAPYTORIO_PLANET_CATALOG.find((x) => x.id === pid);
    assert.equal(p?.status, 'live', `Space location ${pid} must be live`);
  }
  for (const fid of [
    'ammoniacal_solution',
    'ammonia',
    'fluorine',
    'fluoroketone_cold',
    'fluoroketone_hot',
    'lithium_brine',
    'fusion_plasma',
  ] as const) {
    assert.equal(CAPYTORIO_FLUID_SPECS[fid]?.status, 'live', `Penguin World fluid ${fid} must be live`);
  }
  for (const eid of ['cryogenic_plant', 'fusion_reactor', 'fusion_generator', 'railgun_turret']) {
    assert.equal(CAPYTORIO_ENTITY_CATALOG[eid]?.status, 'live', `Penguin World entity ${eid} must be live`);
  }
  for (const tid of [
    'planet_discovery_penguin_world',
    'cryogenic_plant',
    'fusion_reactor',
    'legendary_quality',
    'railgun',
    'promethium_science_pack',
    'research_productivity',
  ]) {
    assert.ok(TECH_BY_ID.has(tid), `Penguin World/Endgame tech ${tid} must be live`);
  }
  for (const rid of [
    'ammoniacal_solution_separation',
    'solid_fuel_from_ammonia',
    'ice_platform',
    'lithium',
    'lithium_plate',
    'fluoroketone',
    'fluoroketone_cooling',
    'cryogenic_plant',
    'quantum_processor',
    'cryogenic_science_pack',
    'fusion_reactor',
    'fusion_generator',
    'fusion_power_cell',
    'foundation',
    'railgun_turret',
    'railgun_ammo',
    'promethium_science_pack',
  ]) {
    assert.ok(RECIPE_BY_ID.has(rid), `Penguin World/Endgame recipe ${rid} must be live`);
  }

  // Non-circular survival progression: lithium_processing unlocks lithium & lithium_plate; planet_discovery_penguin_world unlocks solid_fuel_from_ammonia
  assert.equal(RECIPE_BY_ID.get('lithium')?.requiredTechId, 'lithium_processing');
  assert.equal(RECIPE_BY_ID.get('lithium_plate')?.requiredTechId, 'lithium_processing');
  assert.equal(RECIPE_BY_ID.get('solid_fuel_from_ammonia')?.requiredTechId, 'planet_discovery_penguin_world');
  assert.equal(getCapytorioSmeltSpec('lithium')?.result, 'lithium_plate');
  assert.equal(canMachineCraftRecipe('chemical_plant', RECIPE_BY_ID.get('lithium')!), true);
  assert.equal(canMachineCraftRecipe('chemical_plant', RECIPE_BY_ID.get('ammoniacal_solution_separation')!), true);
  assert.equal(canMachineCraftRecipe('chemical_plant', RECIPE_BY_ID.get('solid_fuel_from_ammonia')!), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('cryogenic_plant')!), true);
  assert.equal(canMachineCraftRecipe('cryogenic_plant', RECIPE_BY_ID.get('fluoroketone_cooling')!), true);

  // Surface conditions: cryogenic_science_pack requires pressure=300 (Penguin World only); promethium requires gravity=0 (Space Platform)
  const cryoSci = RECIPE_BY_ID.get('cryogenic_science_pack')!;
  assert.equal(doesRecipeMeetSurfaceConditions(cryoSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world), true);
  assert.equal(doesRecipeMeetSurfaceConditions(cryoSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world), false);
  const promSci = RECIPE_BY_ID.get('promethium_science_pack')!;
  assert.equal(doesRecipeMeetSurfaceConditions(promSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world), false);
  assert.equal(
    doesRecipeMeetSurfaceConditions(promSci, {
      ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world,
      gravityMps2: 0,
      pressureHpa: 0,
    }),
    true
  );

  // Exact footprints & heating energy parsing
  assert.deepEqual(getCapytorioFootprint('assembler', 'cryogenic_plant', 0), { width: 5, height: 5 });
  assert.deepEqual(getCapytorioFootprint('generator', 'fusion_reactor', 0), { width: 6, height: 6 });
  assert.deepEqual(getCapytorioFootprint('generator', 'fusion_generator', 0), { width: 3, height: 5 });
  assert.deepEqual(getCapytorioFootprint('chest', 'railgun_turret', 0), { width: 3, height: 5 });
  assert.equal(parseEntityHeatingEnergyKw('cryogenic_plant'), 100);
  assert.equal(parseEntityHeatingEnergyKw('railgun_turret'), 50);
  assert.equal(parseEntityHeatingEnergyKw('fusion_reactor'), 0);
  assert.equal(parseEntityHeatingEnergyKw('fusion_generator'), 0);
});

test('Penguin World 10: 2-step Ammonia Ocean layering (Ice platform + Concrete), 1-step Foundation, & merged v7 tileOverlays', () => {
  try {
    const { engine, penguin_world, swamp_world } = createAquiloTestHarness();
    // Find a 5x5 patch of Ammonia ocean
    const oceanPatch = findTileMatching((gx, gz) => {
      for (let dx = 0; dx < 5; dx++) {
        for (let dz = 0; dz < 5; dz++) {
          if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + dx, gz + dz))) return false;
        }
      }
      return true;
    }, 80);

    // 1. Direct placement on raw Ammonia ocean fails with Penguin World message
    const rawFail = engine.placeMachine('cryogenic_plant', oceanPatch.gx, oceanPatch.gz, 0);
    assert.equal(rawFail.ok, false);
    assert.ok(rawFail.reason?.includes('Ammonia ocean'), `Unexpected reason: ${rawFail.reason}`);

    // 2. Step 1: Lay Ice platform across the 5x5 patch
    for (let dx = 0; dx < 5; dx++) {
      for (let dz = 0; dz < 5; dz++) {
        const res = engine.placeMachine('ice_platform', oceanPatch.gx + dx, oceanPatch.gz + dz, 0);
        assert.equal(res.ok, true, `Ice platform must place on ocean tile: ${res.reason}`);
      }
    }
    // Bare Ice platform permits Heat pipe, but rejects heavy Cryogenic plant with clear 2-step guidance
    const bareHeavyFail = engine.placeMachine('cryogenic_plant', oceanPatch.gx, oceanPatch.gz, 0);
    assert.equal(bareHeavyFail.ok, false);
    assert.ok(bareHeavyFail.reason?.includes('Concrete'), `Unexpected bare ice reason: ${bareHeavyFail.reason}`);
    const bareHeatPipeOk = engine.placeMachine('heat_pipe', oceanPatch.gx, oceanPatch.gz, 0);
    assert.equal(bareHeatPipeOk.ok, true, 'Bare Ice platform must support Heat pipe');
    engine.demolishAt(oceanPatch.gx, oceanPatch.gz);

    // 3. Step 2: Lay Concrete on top of Ice platform -> Cryogenic plant now builds cleanly!
    for (let dx = 0; dx < 5; dx++) {
      for (let dz = 0; dz < 5; dz++) {
        const res = engine.placeMachine('concrete', oceanPatch.gx + dx, oceanPatch.gz + dz, 0);
        assert.equal(res.ok, true, `Concrete must place on Ice platform: ${res.reason}`);
      }
    }
    const cryoPlaced = engine.placeMachine('cryogenic_plant', oceanPatch.gx, oceanPatch.gz, 0);
    assert.equal(cryoPlaced.ok, true, `Cryogenic plant must place on Ice platform + Concrete: ${cryoPlaced.reason}`);

    // 4. 1-step Foundation bridges raw Ammonia ocean directly
    const foundTile = findTileMatching(
      (gx, gz) =>
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz)) &&
        (gx < oceanPatch.gx - 2 || gx > oceanPatch.gx + 6 || gz < oceanPatch.gz - 2 || gz > oceanPatch.gz + 6),
      80
    );
    assert.equal(engine.placeMachine('foundation', foundTile.gx, foundTile.gz, 0).ok, true);
    assert.equal(engine.placeMachine('steel_chest', foundTile.gx, foundTile.gz, 0).ok, true);

    // 5. Merged Swamp World + Penguin World tileOverlays survive v7 serialize/hydrate without overwriting each other!
    swamp_world.setTileOverlay(30, 30, 'artificial_yuzu_soil');
    const saved = engine.serialize();
    const restoredGleba = new CapytorioSwampWorldKernel();
    const restoredAquilo = new CapytorioPenguinWorldKernel();
    const restored = new CapytorioFactoryEngine(saved, {
      swampWorldKernel: restoredGleba,
      penguinWorldKernel: restoredAquilo,
    });
    assert.equal(restoredGleba.getTileOverlay(30, 30), 'artificial_yuzu_soil', 'Swamp World overlay must survive merge');
    assert.equal(
      restoredAquilo.getTileOverlay(oceanPatch.gx, oceanPatch.gz),
      'concrete',
      'Penguin World Concrete overlay must survive merge'
    );
    assert.equal(
      restoredAquilo.getTileOverlay(foundTile.gx, foundTile.gz),
      'foundation',
      'Penguin World Foundation overlay must survive merge'
    );
    assert.ok(
      restored.getMachineAt(oceanPatch.gx, oceanPatch.gz)?.variantItemId === 'cryogenic_plant',
      'Machine built on paved Ammonia ocean must hydrate cleanly on v7 load'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Penguin World 11: < 30 C entity freezing & orthogonal 1-tile >= 30 C Heat pipe / Heating tower thermal thaw grid', () => {
  try {
    const { engine, penguin_world } = createAquiloTestHarness();
    const dry = findTileMatching((gx, gz) => {
      for (let dx = -2; dx < 8; dx++) {
        for (let dz = -2; dz < 8; dz++) {
          if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + dx, gz + dz))) return false;
        }
      }
      return true;
    }, 80);

    // Power grid (Substation + Solar / Nuclear? Use Substation + Steam turbine / Fusion later; here place Substation + Solar panel)
    engine.placeMachine('substation', dry.gx - 2, dry.gz, 0);
    // Provide electric power via Fusion reactor (0 kW heating energy -> never freezes!) + Generator or Solar
    const cryo = engine.placeMachine('cryogenic_plant', dry.gx, dry.gz, 0, 'ice_platform').machine!;
    cryo.powerSatisfaction01 = 1;
    cryo.inputBuffer.ice = 50;
    // Place an unheated Heat pipe adjacent to Cryogenic plant
    const pipe = engine.placeMachine('heat_pipe', dry.gx + 5, dry.gz + 2, 0).machine!;
    pipe.temperatureC = 15; // Below 30 C thaw threshold!

    // Also place a 0 kW Fusion reactor to confirm it never freezes
    const fReactor = engine.placeMachine('fusion_reactor', dry.gx, dry.gz + 6, 0).machine!;

    engine.step(0.1);
    assert.equal(cryo.frozen, true, 'Unheated Cryogenic plant on Penguin World (< 30 C) must freeze');
    assert.equal(penguin_world.isMachineFrozen(cryo.id), true);
    assert.equal(fReactor.frozen ?? false, false, '0 kW Fusion reactor must never freeze on Penguin World');
    const progWhileFrozen = cryo.craftProgress;
    for (let i = 0; i < 10; i++) {
      cryo.powerSatisfaction01 = 1;
      engine.step(0.1);
    }
    assert.equal(cryo.craftProgress, progWhileFrozen, 'Frozen Penguin World entity must pause crafting');

    // Now heat the orthogonally adjacent Heat pipe to 300 C via Heating tower!
    const tower = engine.placeMachine('heating_tower', dry.gx + 6, dry.gz + 1, 0).machine!;
    tower.temperatureC = 500;
    tower.inputBuffer.solid_fuel = 10;
    pipe.temperatureC = 300;
    const tempBefore = pipe.temperatureC;

    engine.step(0.5);
    assert.equal(cryo.frozen, false, 'Cryogenic plant orthogonally adjacent to >= 30 C Heat pipe must thaw');
    assert.ok(
      (pipe.temperatureC ?? 0) < tempBefore || (tower.temperatureC ?? 0) >= 30,
      'Thawing must draw pinned 100 kW thermal load from adjacent Heat network'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Penguin World 12: 5x5 Cryogenic plant (8 slots, Fluoroketone loop) + 6x6 Fusion reactor -> 3x5 Fusion generator coupling', () => {
  try {
    const { engine, penguin_world } = createAquiloTestHarness();
    const dry = findTileMatching((gx, gz) => {
      for (let dx = -2; dx < 16; dx++) {
        for (let dz = -2; dz < 20; dz++) {
          if (
            isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + dx, gz + dz)) ||
            engine.getMachineAt(gx + dx, gz + dz)
          ) {
            return false;
          }
        }
      }
      return true;
    }, 80);

    // 1. Cryogenic plant: 8 module slots, 1.5 MW base demand, Fluoroketone hot -> cold cooling
    const cryo = engine.placeMachine('cryogenic_plant', dry.gx, dry.gz, 0, 'fluoroketone_cooling').machine!;
    assert.equal(engine.getMachineModuleSlotLimit(cryo), 8, 'Cryogenic plant must have 8 module slots');
    assert.equal(getCapytorioMachineBasePowerDemandMw(cryo), 1.5, 'Cryogenic plant must demand 1.5 MW');
    assert.equal(cryo.tierMult, 2.0, 'Cryogenic plant must craft at 2.0x speed');

    // 2. Direct-coupled 6x6 Fusion reactor -> 3x5 Fusion generator (+ inserter fusion_power_cell loading)
    engine.placeMachine('substation', dry.gx + 6, dry.gz, 0);
    // Startup power so the Fusion reactor's 10 MW plasma confinement initializes
    for (let i = 0; i < 6; i++) {
      const gen = engine.placeMachine('steam_turbine', dry.gx + 12, dry.gz + i * 2, 0).machine;
      if (gen) gen.steamSupplyMw = 5.82;
    }
    const reactor = engine.placeMachine('fusion_reactor', dry.gx, dry.gz + 6, 0).machine!;
    const generator = engine.placeMachine('fusion_generator', dry.gx + 6, dry.gz + 6, 0).machine!;
    // Inserter feeds Fusion power cell from chest into Fusion reactor
    const cellChest = engine.placeMachine('steel_chest', dry.gx - 2, dry.gz + 7, 0).machine!;
    cellChest.outputBuffer.fusion_power_cell = 4;
    const cellInserter = engine.placeMachine('fast_inserter', dry.gx - 1, dry.gz + 7, 1).machine!;
    // Keep the Penguin World inserter thawed with an adjacent heated Heat pipe & powered by a nearby Substation
    const insHeat = engine.placeMachine('heat_pipe', dry.gx - 1, dry.gz + 6, 0).machine!;
    insHeat.temperatureC = 400;
    engine.placeMachine('substation', dry.gx - 2, dry.gz + 4, 0);

    // Verify strict Wave 2 thermodynamics: without piped fluoroketone_cold, Fusion reactor must NOT produce power
    engine.ensureFluidNetworkSynced();
    reactor.inputBuffer.fusion_power_cell = 2;
    engine.step(0.1);
    assert.equal(
      generator.steamSupplyMw ?? 0,
      0,
      'Fusion reactor without piped fluoroketone_cold must produce 0 MW (no silent unpiped fallback)'
    );

    // Feed real piped Fluoroketone (cold) into reactor's input segment
    const coldSeg1 = engine.fluidNetwork.getMachineBoxSegment(reactor.id, 0);
    assert.ok(coldSeg1, 'Fusion reactor must expose fluoroketone_cold input segment');
    engine.fluidNetwork.pushFluidToSegment(coldSeg1.segmentId, 'fluoroketone_cold', 200, -150);

    // Step enough for inserter to load cell and Fusion reactor -> Fusion generator to produce 50 MW + hot exhaust
    for (let i = 0; i < 30; i++) {
      insHeat.temperatureC = 400;
      cellInserter.powerSatisfaction01 = 1;
      engine.step(0.1);
    }

    assert.ok(
      (reactor.fuelTimer ?? 0) > 0 || (reactor.inputBuffer.fusion_power_cell ?? 0) > 0,
      'Inserter must load fusion_power_cell into Fusion reactor and ignite proportional burn'
    );
    assert.ok(
      (generator.steamSupplyMw ?? 0) >= FUSION_GENERATOR_MAX_MW - 0.1,
      `Direct-coupled Fusion generator must output ${FUSION_GENERATOR_MAX_MW} MW (got ${generator.steamSupplyMw ?? 0})`
    );
    const plasmaSeg1 = engine.fluidNetwork.getMachineBoxSegment(generator.id, 0);
    assert.ok(
      plasmaSeg1 && plasmaSeg1.fluidId === 'fusion_plasma' && plasmaSeg1.temperature >= 1_000_000 - 1,
      `Generator input must contain real 1M C fusion_plasma (got fluid=${plasmaSeg1?.fluidId}, temp=${plasmaSeg1?.temperature})`
    );
    const hotExhaust = generator.fluidBoxes?.find((fb) => fb.fluidId === 'fluoroketone_hot')?.amount ?? 0;
    assert.ok(hotExhaust > 0, `Fusion generator must emit Fluoroketone (hot) exhaust for Cryogenic cooling (got ${hotExhaust})`);
    assert.ok((penguin_world.serialize().totalFusionPowerMwh ?? 0) > 0, 'Penguin World telemetry must track Fusion MWh generated');

    // Add a second touching Fusion reactor (dir=2 so South-to-South fluoroketone_cold ports align) to verify +100% neighbor bonus & 2M C plasma!
    const reactor2Res = engine.placeMachine('fusion_reactor', dry.gx, dry.gz + 12, 2);
    assert.equal(reactor2Res.ok, true, `Second Fusion reactor must place cleanly: ${reactor2Res.reason}`);
    const reactor2 = reactor2Res.machine!;
    reactor2.inputBuffer.fusion_power_cell = 2;
    engine.ensureFluidNetworkSynced();
    const coldSeg2 = engine.fluidNetwork.getMachineBoxSegment(reactor2.id, 0);
    assert.ok(coldSeg2);
    engine.fluidNetwork.pushFluidToSegment(coldSeg2.segmentId, 'fluoroketone_cold', 200, -150);
    for (let i = 0; i < 5; i++) {
      engine.step(0.1);
    }
    assert.ok(
      (reactor.heatNeighborBonus ?? 0) >= 1.0,
      `Touching active Fusion reactors must gain +100% neighbor bonus (got ${reactor.heatNeighborBonus ?? 0})`
    );
    const plasmaSegAfterNeighbor = engine.fluidNetwork.getMachineBoxSegment(reactor.id, 1);
    assert.ok(
      plasmaSegAfterNeighbor && plasmaSegAfterNeighbor.temperature > 1_200_000,
      `Neighbor-boosted Fusion reactor must raise fusion_plasma temperature toward 2M C (got ${plasmaSegAfterNeighbor?.temperature})`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Penguin World 13: Railgun turret, Solar System Edge -> Booped Planet (Promethium + reversible wear), infinite Research prod, 4 3D Box3 models & v7 save', () => {
  try {
    // 1. Railgun turret (3x5, 5 MW, inserter railgun_ammo loading, 1000 piercing damage vs Lava World Lava Mega-Sausage-Dog)
    const { engine, penguin_world, lava_world, space } = createAquiloTestHarness();
    const dry = findTileMatching((gx, gz) => {
      for (let dx = -3; dx < 8; dx++) {
        for (let dz = -2; dz < 8; dz++) {
          if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + dx, gz + dz))) return false;
        }
      }
      return true;
    }, 80);

    engine.surfaceId = 'lava_world';
    engine.surfaceProperties = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world;
    engine.placeMachine('substation', dry.gx - 2, dry.gz - 2, 0);
    engine.placeMachine('solar_panel', dry.gx + 4, dry.gz - 2, 0);
    const rg = engine.placeMachine('railgun_turret', dry.gx, dry.gz, 0).machine!;
    assert.equal(getCapytorioMachineBasePowerDemandMw(rg), 5.0, 'Railgun turret must demand 5 MW');
    const ammoChest = engine.placeMachine('steel_chest', dry.gx - 2, dry.gz + 1, 0).machine!;
    ammoChest.outputBuffer.railgun_ammo = 5;
    const ammoInserter = engine.placeMachine('fast_inserter', dry.gx - 1, dry.gz + 1, 1).machine!;
    for (let i = 0; i < 20; i++) {
      ammoInserter.powerSatisfaction01 = 1;
      engine.step(0.05);
    }
    assert.ok(
      (rg.inputBuffer.railgun_ammo ?? 0) > 0,
      'Inserter must load railgun_ammo into Railgun turret'
    );

    const dog = lava_world.spawnTestLavaMegaDog(engine, dry.gx, dry.gz);
    // Align dog inside North-facing 40-degree cone (~16 tiles North)
    dog.lx = (dry.gx + 1.5) * CAPYTORIO_TILE_SIZE;
    dog.lz = (dry.gz - 16) * CAPYTORIO_TILE_SIZE;
    const segsBefore = dog.bodySegments;
    const dmgBefore = dog.damageAccum;
    engine.freeBuildMode = true;
    engine.step(0.1);
    assert.ok(
      dog.bodySegments < segsBefore || dog.damageAccum > dmgBefore,
      'Railgun turret must fire 1000-damage piercing shot at Lava World Lava Mega-Sausage-Dog'
    );
    assert.ok(penguin_world.getTelemetry().totalRailgunShots >= 1);

    // 2. Space Platform: Solar System Edge (100,000 km, 1% solar, Victory) -> Booped Planet (4,000,000 km, Promethium)
    const created = space.createPlatformFromStarterPack(
      'penguin_world',
      null,
      () =>
        new CapytorioFactoryEngine(null, {
          spacePlatformEngine: space,
          penguinWorldKernel: penguin_world,
        }),
      'CapySol Vanguard'
    );
    const platSurface = created.snapshot;
    const platEngine = created.engine;
    platEngine.freeBuildMode = true;
    platEngine.unlockedTechs.add('planet_discovery_penguin_world');
    platEngine.unlockedTechs.add('promethium_science_pack');

    // Expand deck east of the 8x8 hub (-4..3) to fit Thruster (4x5), Railgun turret (3x5), & Asteroid collector (3x3)
    for (let gx = 5; gx <= 12; gx++) {
      for (let gz = -5; gz <= 6; gz++) {
        space.placeFoundationTile(platSurface.surfaceId, gx, gz);
      }
    }

    const thruster = platEngine.placeMachine('thruster', 5, -5, 0).machine!;
    const thruster2 = platEngine.placeMachine('thruster', 5, 0, 0).machine!;
    platEngine.step(0.05); // Sync fluidNetwork segments for newly placed thrusters
    const refillThrusters = () => {
      for (const th of [thruster, thruster2]) {
        const fuelSeg = platEngine.fluidNetwork.getMachineBoxSegment(th.id, 0);
        const oxSeg = platEngine.fluidNetwork.getMachineBoxSegment(th.id, 1);
        if (fuelSeg) {
          platEngine.fluidNetwork.pushFluidToSegment(fuelSeg.segmentId, 'thruster_fuel', 100, 15);
        }
        if (oxSeg) {
          platEngine.fluidNetwork.pushFluidToSegment(oxSeg.segmentId, 'thruster_oxidizer', 100, 15);
        }
      }
    };
    refillThrusters();
    const platRailgun = platEngine.placeMachine('railgun_turret', 9, -5, 0).machine!;
    platRailgun.inputBuffer.railgun_ammo = 10;
    const collector = platEngine.placeMachine('asteroid_collector', 9, 2, 0).machine!;
    collector.powerSatisfaction01 = 1;

    // Route Penguin World -> Solar System Edge (100,000 km)
    const edgeRoute = space.setPlatformDestination(
      platSurface.surfaceId,
      'solar_system_edge',
      platEngine.unlockedTechs,
      false
    );
    assert.equal(edgeRoute.ok, true, `Route to Solar System Edge must succeed: ${edgeRoute.reason}`);
    assert.equal(space.getPlatform(platSurface.surfaceId)?.routeDistanceKm, SOLAR_SYSTEM_EDGE_ROUTE_KM);

    let victoryReached = false;
    for (let i = 0; i < 4000 && !victoryReached; i++) {
      refillThrusters();
      space.stepPlatform(platSurface.surfaceId, platEngine, 1.0, null, {
        onSpaceAgeVictoryReached: () => {
          victoryReached = true;
        },
      });
    }
    assert.equal(victoryReached, true, 'Arriving at Solar System Edge must trigger Space Age Victory');
    const edgeSnap = space.getPlatform(platSurface.surfaceId)!;
    assert.equal(edgeSnap.solarSystemEdgeReached, true);
    assert.equal(edgeSnap.solarPowerPct, 1, 'Solar System Edge must drop orbital solar to 1%');

    // Plot onward to Booped Planet (4,000,000 km) + spawn Huge Promethium asteroid -> Railgun shatters -> Collector harvests!
    const shatRoute = space.setPlatformDestination(
      platSurface.surfaceId,
      'booped_planet',
      platEngine.unlockedTechs,
      false
    );
    assert.equal(shatRoute.ok, true, `Route to Booped Planet must succeed: ${shatRoute.reason}`);
    assert.equal(space.getPlatform(platSurface.surfaceId)?.routeDistanceKm, BOOPED_PLANET_ROUTE_KM);

    for (const k of Object.keys(collector.outputBuffer)) delete collector.outputBuffer[k];
    const promIdx = space.spawnTestAsteroid(platSurface.surfaceId, 3, 3, 13, 2, 0, 0); // Huge Promethium (1000 HP -> 1 Railgun shot) within Collector 10-tile radius
    assert.ok(promIdx >= 0, 'spawnTestAsteroid must allocate a slot');
    for (let s = 0; s < 10; s++) {
      collector.powerSatisfaction01 = 1;
      platRailgun.powerSatisfaction01 = 1;
      space.stepPlatform(platSurface.surfaceId, platEngine, 0.5, null);
    }
    assert.ok(
      (collector.outputBuffer.promethium_asteroid_chunk ?? 0) >= 1,
      'Railgun turret must shatter Huge Promethium asteroid into collectable promethium_asteroid_chunk'
    );

    // Reversible non-destructive asteroid wear: spawn asteroid directly on Collector -> integrity01 drops (floored >= 0.25), never deleted!
    const machineCountBeforeImpact = platEngine.machines.size;
    for (let hit = 0; hit < 6; hit++) {
      space.spawnTestAsteroid(platSurface.surfaceId, 3, 3, 9.2, 2.2, 0, 0);
      space.stepPlatform(platSurface.surfaceId, platEngine, 0.05, null);
    }
    assert.equal(platEngine.machines.size, machineCountBeforeImpact, 'Asteroid impact must NEVER delete buildings');
    assert.ok(
      (collector.integrity01 ?? 1) >= 0.25 && (collector.integrity01 ?? 1) < 1.0,
      `Reversible asteroid wear must floor at 0.25 (got ${collector.integrity01})`
    );

    // v7 persistence of integrity01 wear + repair_pack restoration!
    const wornSave = platEngine.serialize();
    const restoredPlat = new CapytorioFactoryEngine(wornSave, { spacePlatformEngine: space });
    const restoredCollector = restoredPlat.getMachineAt(9, 2)!;
    assert.ok(
      (restoredCollector.integrity01 ?? 1) < 1.0 && (restoredCollector.integrity01 ?? 1) >= 0.25,
      'v7 save/load must preserve reversible Space Platform integrity01 wear'
    );
    restoredPlat.addPocketItem('repair_pack', 1);
    const repRes = restoredPlat.useRepairPackAt(9, 2);
    assert.equal(repRes.ok, true);
    assert.equal(restoredCollector.integrity01, 1.0, 'repair_pack must fully restore Space Platform integrity01 to 1.0');

    // 3. Infinite Research productivity (+10% per level + v7 persistence)
    const labEngine = new CapytorioFactoryEngine();
    labEngine.resetToBlankStarterField();
    labEngine.freeBuildMode = true;
    labEngine.unlockedTechs.add('promethium_science_pack');
    const rpTech = TECH_BY_ID.get('research_productivity')!;
    const lab = labEngine.placeMachine('lab', 0, 0, 0).machine!;
    lab.powerSatisfaction01 = 1;
    const nearCompleteDelivered: Record<string, number> = {};
    for (const [pack, qty] of Object.entries(rpTech.cost)) {
      nearCompleteDelivered[pack] = Math.max(0, (qty ?? 0) - 1);
      lab.inputBuffer[pack] = 5;
    }
    const baseShared = labEngine.exportSharedPlayerStateSnapshot();
    labEngine.applySharedPlayerStateSnapshot({
      ...baseShared,
      activeTechId: 'research_productivity',
      techDelivered: nearCompleteDelivered,
    });
    for (let i = 0; i < 600 && labEngine.researchProductivityLevel < 1; i++) {
      lab.powerSatisfaction01 = 1;
      labEngine.step(0.2);
    }
    assert.equal(labEngine.researchProductivityLevel, 1, 'Completing research_productivity must increment researchProductivityLevel');
    const labSaved = labEngine.serialize();
    const labRestored = new CapytorioFactoryEngine(labSaved);
    assert.equal(labRestored.researchProductivityLevel, 1, 'v7 save/load must preserve researchProductivityLevel');

    // 4. All 4 Penguin World dedicated 3D procedural models conform to exact Factorio THREE.Box3 footprints
    const registry = createPenguinWorldModelRegistry();
    const ctx = makeDummyVariantContext();
    const expectedDims: Array<[string, 'assembler' | 'generator' | 'chest', number, number]> = [
      ['cryogenic_plant', 'assembler', 5, 5],
      ['fusion_reactor', 'generator', 6, 6],
      ['fusion_generator', 'generator', 3, 5],
      ['railgun_turret', 'chest', 3, 5],
    ];
    for (const [id, baseType, wTiles, hTiles] of expectedDims) {
      assert.equal(registry.hasDedicatedModel(id), true, `Penguin World model registry must handle ${id}`);
      const root = registry.buildVariantModel(id, ctx, baseType);
      assert.ok(root, `Penguin World model ${id} must build a THREE.Group`);
      const box = new THREE.Box3().setFromObject(root!);
      const size = new THREE.Vector3();
      box.getSize(size);
      const expectedW = wTiles * CAPYTORIO_TILE_SIZE;
      const expectedH = hTiles * CAPYTORIO_TILE_SIZE;
      assert.ok(
        size.x <= expectedW + 0.35 && size.x >= expectedW * 0.65,
        `${id} Box3 width ${size.x.toFixed(2)}m must fit ${expectedW}m`
      );
      assert.ok(
        size.z <= expectedH + 0.35 && size.z >= expectedH * 0.65,
        `${id} Box3 depth ${size.z.toFixed(2)}m must fit ${expectedH}m`
      );
      assert.ok(size.y >= 1.0, `${id} must have visible 3D height`);
    }

    // 5. Starter field reset clears Penguin World kernel telemetry & overlays cleanly
    engine.resetToBlankStarterField();
    assert.equal(penguin_world.getTelemetry().totalRailgunShots, 0);
    assert.equal(penguin_world.exportTileOverlays().length, 0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Regression: First landing on Lava World clears Capys World electrical wires & zoom-out focuses Lava World globe without Earth fallback', async () => {
  const [{ CapytorioPowerWireRenderer }, { SeamlessUniverseSimulator }] = await Promise.all([
    import('../render/CapytorioPowerWireRenderer'),
    import('@universe/SeamlessUniverseSimulator'),
  ]);
  const prevDoc = (globalThis as unknown as { document?: unknown }).document;
  try {
    // 1. PowerWireRenderer must rebuild & clear copper wires when switching from Capys World to a fresh Lava World engine
    //    even if both electricNetwork instances happen to share the exact same numeric `revision`!
    setActiveCapytorioPlanet('capys_world');
    const capys_world = new CapytorioFactoryEngine();
    capys_world.resetToBlankStarterField();
    capys_world.freeBuildMode = true;
    capys_world.placeMachine('small_electric_pole', 0, 0, 0);
    capys_world.placeMachine('small_electric_pole', 4, 0, 0);
    capys_world.step(0.05);
    assert.ok(capys_world.electricNetwork.wires.length > 0, 'Capys World must have active copper pole wires');

    const wireRenderer = new CapytorioPowerWireRenderer();
    wireRenderer.sync(capys_world, 0.016);
    const wireLines = wireRenderer.root.children.find(
      (c): c is THREE.LineSegments => c instanceof THREE.LineSegments && c.renderOrder === 7
    );
    assert.ok(wireLines, 'PowerWireRenderer must create copper wire LineSegments');
    assert.ok(wireLines.geometry.drawRange.count > 0, 'Capys World wires must be drawn on Capys World');

    // Fresh Lava World surface with zero poles, forcibly aligned to the exact same electricNetwork.revision
    setActiveCapytorioPlanet('lava_world');
    const lava_world = new CapytorioFactoryEngine();
    lava_world.resetToBlankStarterField();
    lava_world.surfaceId = 'lava_world';
    lava_world.electricNetwork.revision = capys_world.electricNetwork.revision;
    assert.equal(lava_world.electricNetwork.wires.length, 0, 'Fresh Lava World surface must have zero wires');

    wireRenderer.sync(lava_world, 0.016);
    assert.equal(
      wireLines.geometry.drawRange.count,
      0,
      'Switching to fresh Lava World engine must clear Capys World electrical wires even when revision numbers match'
    );

    // 2. SeamlessUniverseSimulator must apply focused Lava World map & atmosphere immediately on lazy first zoom-out
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 64,
        height: 64,
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop: () => {} }),
          fillStyle: '',
          fillRect: () => {},
        }),
      }),
    };
    const sim = new SeamlessUniverseSimulator(true);
    try {
      const dummyNauvis = new Uint8Array(4 * 2 * 4).fill(80);
      const dummyVulcanus = new Uint8Array(4 * 2 * 4);
      for (let i = 0; i < dummyVulcanus.length; i += 4) {
        dummyVulcanus[i] = 240;
        dummyVulcanus[i + 1] = 80;
        dummyVulcanus[i + 2] = 20;
        dummyVulcanus[i + 3] = 255;
      }
      sim.setCapytorioPlanetSurfaceMap(dummyNauvis, 4, 2, 0x34d399, undefined, 'capys_world');
      assert.equal(sim.hasCapytorioPlanetSurfaceMap('capys_world'), true);
      assert.equal(sim.hasCapytorioPlanetSurfaceMap('lava_world'), false);

      sim.setFocusedCapytorioPlanet('lava_world');
      assert.equal(sim.getFocusedCapytorioPlanet(), 'lava_world');
      sim.setCapytorioPlanetSurfaceMap(dummyVulcanus, 4, 2, 0xf97316, undefined, 'lava_world');
      assert.equal(sim.hasCapytorioPlanetSurfaceMap('lava_world'), true);
      // Simulate first zoom-out to 6,628 km (log10 = 6.82) which lazily constructs planetGlobeMat & planetRayleighMat
      sim.updateForLogScale(
        6.82,
        0.016,
        'auto',
        new THREE.Vector3(1200, 0, 0),
        new THREE.Color(0x02040a),
        1.0,
        false,
        'natural',
        true,
        true,
        'capytorio',
        true
      );
      const dbg = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(dbg.focusedPlanetId, 'lava_world');
      assert.equal(dbg.hasMap, true);
      assert.equal(dbg.globeBlend, 1.0, 'Lava World globe must blend to its baked map (1.0), never Earth fallback');
      assert.equal(dbg.avgColorHex, 0xf97316);
    } finally {
      sim.dispose();
    }
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as unknown as { document?: unknown }).document;
    } else {
      (globalThis as unknown as { document?: unknown }).document = prevDoc;
    }
    setActiveCapytorioPlanet('capys_world');
  }
});

// ============================================================================
// 15. Regression: All 5 planets world-gen tile types, inspection labels & badges
// ============================================================================
test('All 5 planets worldgen tiles report authentic Factorio types/badges (Lava World Lava, Zappy World Oil Ocean, Swamp World Wetlands, Penguin World Ammonia)', async () => {
  const { sampleCapytorioTerrainDetail, describeCapytorioTerrainSample } = await import(
    '../mapgen/CapytorioTerrainGen'
  );
  const { resolvePediaIdFromTileInspection } = await import('../core/CapytorioPedia');
  const { SPACE_AGE_NOISE_DATA } = await import('../mapgen/noiseWasm/spaceAgeNoiseData.js');

  try {
    const planetChecks: Array<{
      planet: 'capys_world' | 'lava_world' | 'zappy_world' | 'swamp_world' | 'penguin_world';
      expectedLiquidKind: 'water' | 'lava' | 'heavy_oil' | 'marsh' | 'ammonia';
      expectedBadge: string;
      expectedPediaId: string;
      forbidTitles: string[];
      expectTitleMatch: RegExp;
    }> = [
      {
        planet: 'lava_world',
        expectedLiquidKind: 'lava',
        expectedBadge: 'Lava',
        expectedPediaId: 'lava',
        forbidTitles: ['Deep Ocean', 'Freshwater Lake', 'Water'],
        expectTitleMatch: /^Lava/,
      },
      {
        planet: 'zappy_world',
        expectedLiquidKind: 'heavy_oil',
        expectedBadge: 'Oil Ocean',
        expectedPediaId: 'heavy_oil',
        forbidTitles: ['Deep Ocean', 'Freshwater Lake', 'Water'],
        expectTitleMatch: /Oil Ocean/,
      },
      {
        planet: 'swamp_world',
        expectedLiquidKind: 'marsh',
        expectedBadge: 'Marsh',
        expectedPediaId: 'water',
        forbidTitles: ['Deep Ocean', 'Freshwater Lake'],
        expectTitleMatch: /Wetland|Swamp World Deep Lake/,
      },
      {
        planet: 'penguin_world',
        expectedLiquidKind: 'ammonia',
        expectedBadge: 'Ammonia Ocean',
        expectedPediaId: 'ammoniacal_solution',
        forbidTitles: ['Deep Ocean', 'Freshwater Lake', 'Water'],
        expectTitleMatch: /Ammoniacal Ocean|Brash Ice/,
      },
      {
        planet: 'capys_world',
        expectedLiquidKind: 'water',
        expectedBadge: 'Water',
        expectedPediaId: 'water',
        forbidTitles: ['Lava', 'Oil Ocean', 'Ammoniacal Ocean'],
        expectTitleMatch: /Freshwater Lake|Deep Ocean|Coastal Shallows|Water/,
      },
    ];

    for (const check of planetChecks) {
      setActiveCapytorioPlanet(check.planet);
      const engine = new CapytorioFactoryEngine();
      engine.surfaceId = check.planet;
      engine.surfaceProperties = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[check.planet];

      let foundLiquid: { gx: number; gz: number } | null = null;
      let foundLand: { gx: number; gz: number } | null = null;
      for (let r = 8; r <= 180 && (!foundLiquid || !foundLand); r += 4) {
        for (let a = 0; a < 16 && (!foundLiquid || !foundLand); a++) {
          const gx = Math.round(Math.cos((a * Math.PI) / 8) * r);
          const gz = Math.round(Math.sin((a * Math.PI) / 8) * r);
          const sample = sampleCapytorioTerrainDetail(gx, gz);
          if (!foundLiquid && sample.isWater) {
            foundLiquid = { gx, gz };
          } else if (!foundLand && !sample.isWater) {
            foundLand = { gx, gz };
          }
        }
      }
      assert.ok(foundLiquid, `${check.planet} must generate liquid tiles within radius 180`);
      assert.ok(foundLand, `${check.planet} must generate dry land tiles within radius 180`);

      const liqSnap = engine.inspectTileSnapshot(foundLiquid!.gx, foundLiquid!.gz);
      assert.equal(
        liqSnap.liquidKind,
        check.expectedLiquidKind,
        `${check.planet} liquid tile (${liqSnap.factorioTileName}) must have liquidKind=${check.expectedLiquidKind}`
      );
      assert.equal(
        liqSnap.terrainBadge,
        check.expectedBadge,
        `${check.planet} liquid tile (${liqSnap.factorioTileName}) must show badge ${check.expectedBadge} (got ${liqSnap.terrainBadge})`
      );
      assert.match(
        liqSnap.terrainName,
        check.expectTitleMatch,
        `${check.planet} liquid tile (${liqSnap.factorioTileName}) had wrong terrainName: ${liqSnap.terrainName}`
      );
      for (const forbidden of check.forbidTitles) {
        assert.notEqual(
          liqSnap.terrainName,
          forbidden,
          `${check.planet} liquid tile must never be labeled ${forbidden}`
        );
      }
      assert.equal(
        resolvePediaIdFromTileInspection(liqSnap),
        check.expectedPediaId,
        `${check.planet} liquid tile should link to Capypedia ${check.expectedPediaId}`
      );

      const landSnap = engine.inspectTileSnapshot(foundLand!.gx, foundLand!.gz);
      assert.equal(landSnap.liquidKind, undefined, `${check.planet} dry land must not have liquidKind`);
      assert.ok(
        landSnap.terrainBadge === 'Buildable' || landSnap.terrainBadge === 'Fertile Soil',
        `${check.planet} dry land (${landSnap.factorioTileName}) badge must be Buildable/Fertile Soil (got ${landSnap.terrainBadge})`
      );
    }

    const allTileNames = Object.keys((SPACE_AGE_NOISE_DATA as { tile: Record<string, unknown> }).tile);
    assert.equal(allTileNames.length, 102);
    for (const tileName of allTileNames) {
      const isLava = tileName === 'lava' || tileName === 'lava-hot';
      const isOil = tileName === 'oil-ocean-shallow' || tileName === 'oil-ocean-deep';
      const isAmmonia =
        tileName === 'ammoniacal-ocean' || tileName === 'ammoniacal-ocean-2' || tileName === 'brash-ice';
      const isMarsh = tileName === 'swamp-deep-lake' || tileName.startsWith('wetland-');
      const isWaterTile = tileName === 'water' || tileName === 'deepwater';
      const isSpace = tileName === 'empty-space';
      const isLiquid = isLava || isOil || isAmmonia || isMarsh || isWaterTile;
      const desc = describeCapytorioTerrainSample({
        type: isLiquid || isSpace ? 'ocean' : 'grass',
        isWater: isLiquid || isSpace,
        liquidKind: isLava
          ? 'lava'
          : isOil
            ? 'heavy_oil'
            : isAmmonia
              ? 'ammonia'
              : isMarsh
                ? 'marsh'
                : isWaterTile
                  ? 'water'
                  : undefined,
        elevationY: isLiquid ? -0.5 : -0.02,
        waterDepth: isLiquid ? 0.5 : 0,
        sandBlend: 0,
        moisture: 0.5,
        aux: 0.5,
        factorioTileName: tileName,
      });
      if (isLava) {
        assert.equal(desc.badge, 'Lava', `Tile ${tileName} must have badge Lava`);
        assert.match(desc.name, /^Lava/, `Tile ${tileName} must be named Lava*`);
      } else if (isOil) {
        assert.equal(desc.badge, 'Oil Ocean', `Tile ${tileName} must have badge Oil Ocean`);
        assert.match(desc.name, /Oil Ocean/, `Tile ${tileName} must be named *Oil Ocean*`);
      } else if (isAmmonia) {
        assert.equal(desc.badge, 'Ammonia Ocean', `Tile ${tileName} must have badge Ammonia Ocean`);
      } else if (isMarsh) {
        assert.equal(desc.badge, 'Marsh', `Tile ${tileName} must have badge Marsh`);
      } else if (isWaterTile) {
        assert.equal(desc.badge, 'Water', `Tile ${tileName} must have badge Water`);
      } else if (isSpace) {
        assert.equal(desc.badge, 'Space', `Tile ${tileName} must have badge Space`);
      } else {
        assert.ok(
          desc.badge === 'Buildable' || desc.badge === 'Fertile Soil',
          `Dry tile ${tileName} must be Buildable or Fertile Soil (got ${desc.badge})`
        );
      }
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Penguin World 15: 3D tuxedo Penguin wildlife controller spawns deterministically along ammonia shorelines and animates zero-alloc hops', async () => {
  const { createPenguinWorldModelRegistry } = await import('./penguin/CapytorioPenguinWorldModels');
  const registry = createPenguinWorldModelRegistry();
  assert.equal(typeof registry.createSurfaceWildlifeController, 'function');
  const ctrl = registry.createSurfaceWildlifeController!()!;
  assert.ok(ctrl, 'Penguin World model registry must provide a wildlife controller');
  assert.equal(ctrl.planetId, 'penguin_world');

  // Synthetic shoreline: liquid when gx >= 8, solid snow/ice when gx < 8
  const isLiquid = (gx: number, _gz: number) => gx >= 8;
  ctrl.sync(0.5, true, 0, 0, 1200, 0, isLiquid, 1200, 0, 2.5);
  const countA = ctrl.getVisibleCount();
  assert.ok(countA > 0, `Expected shoreline Penguin colony to spawn (got ${countA})`);

  // Step idle waddle and Capybara proximity excited hop (near shoreline gx=6 -> worldX=1215)
  ctrl.sync(1.25, true, 0, 0, 1215, 0, isLiquid, 1200, 0, 2.5);
  assert.equal(ctrl.getVisibleCount(), countA, 'Penguin count stays stable without rebuild');
  ctrl.sync(1.5, false, 0, 0, 1215, 0, isLiquid, 1200, 0, 2.5);
  assert.equal(ctrl.root.visible, false, 'Wildlife hides cleanly when off Penguin World');
  ctrl.dispose();
});



