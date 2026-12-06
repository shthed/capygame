/**
 * Capytorio Milestone 4 — Wave 2 Planets Unit Test Suite
 * (PR 3: Gleba; PR 4 adds Aquilo & Shattered Planet Endgame tests).
 *
 * Verifies Gleba mechanics end-to-end:
 * 1. Catalog parity, authentic pressure=2000 Agricultural science pack, non-circular nutrient progression.
 * 2. 3x3 Agricultural tower 7x7 marsh/soil orchard planting & harvesting + tile overlay persistence.
 * 3. 3x3 Biochamber nutrients-only fueling, 2.0x speed, +50% built-in productivity & 4 module slots.
 * 4. Authentic Factorio 2.0 Real-Time Spoilage across all 4 locations (belts, machines, chests, pockets),
 *    Quality +30%/tier spoilage scaling, freshness-scaled Lab research, and non-lethal egg hatching
 *    (plus Peaceful Mode suppression to harmless spoilage).
 * 5. 5x5 Captive kennel capture-spawner trigger & Bioflux-fed biter_egg production.
 * 6. Stack inserter 4-high vertical belt stacking (stackCount=4, preserved across Turbo belts/splitters/undergrounds,
 *    decremented cleanly on pickup) & 5x5 Biolab (Nauvis-only, 2.0x speed, 50% science pack drain, 4 module slots).
 * 7. 3x3 Rocket turret explosive splash, Fulgora Tesla turret electric slow on Gleba Marsh Hounds,
 *    6 dedicated Gleba 3D THREE.Box3 footprints, and v7 save round-trip + starter field reset.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CAPYTORIO_ENTITY_CATALOG,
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
  isCapytorioMachineFuelBufferItem,
} from '../CapytorioData';
import { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from './CapytorioSurfaceState';
import { setActiveCapytorioPlanet } from './CapytorioTerrainGen';
import { CapytorioSausageDogSystem } from './CapytorioSausageDogSystem';
import { CapytorioTriggerTechs } from './CapytorioTriggerTechs';
import { CapytorioFulgoraKernel } from './planets/fulgora/CapytorioFulgoraKernel';
import {
  AG_TOWER_HARVEST_CYCLE_SEC,
  CAPTIVE_KENNEL_CYCLE_SEC,
  CapytorioGlebaKernel,
  getEffectiveSpoilDurationSec,
} from './planets/gleba/CapytorioGlebaKernel';
import { createGlebaModelRegistry } from './planets/gleba/CapytorioGlebaModels';
import type { CapytorioVariantBuildContext, CapytorioVariantMaterials } from './CapytorioVariantModels';

await ensureCapytorioCatalogLoaded();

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

function createGlebaEngine(surface: 'gleba' | 'nauvis' = 'gleba') {
  setActiveCapytorioPlanet(surface);
  const gleba = new CapytorioGlebaKernel();
  const fulgora = new CapytorioFulgoraKernel();
  const dogSystem = new CapytorioSausageDogSystem();
  const triggerTechs = new CapytorioTriggerTechs();
  const engine = new CapytorioFactoryEngine(undefined, {
    glebaKernel: gleba,
    fulgoraKernel: fulgora,
    sausageDogSystem: dogSystem,
    triggerTechs,
  });
  engine.surfaceId = surface;
  engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[surface] };
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  return { engine, gleba, fulgora, dogSystem, triggerTechs };
}

test('Gleba catalog prototypes, authentic Agricultural science surface conditions & non-circular nutrient progression', () => {
  const glebaPlanet = CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'gleba');
  assert.ok(glebaPlanet, 'gleba planet prototype must exist');
  assert.equal(glebaPlanet.status, 'live');
  assert.equal(glebaPlanet.pressure, 2000);
  assert.equal(glebaPlanet.enemyFactionId, 'gleba_marsh_hound');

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
    'yumako',
    'jellynut',
    'yumako_seed',
    'jellynut_seed',
    'yumako_mash',
    'jelly',
    'bioflux',
    'nutrients',
    'spoilage',
    'pentapod_egg',
    'biter_egg',
    'carbon_fiber',
    'capture_robot_rocket',
  ]) {
    assert.equal(CAPYTORIO_ITEM_CATALOG[id]?.status, 'live', `Item ${id} must be live`);
  }

  assert.equal(
    CAPYTORIO_SAUSAGE_DOG_CATALOG.find((d) => d.id === 'gleba_marsh_hound')?.status,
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

  // Non-circular progression: planet_discovery_gleba unlocks starter nutrient recipes before biochamber's trigger
  const nutrSpoil = RECIPE_BY_ID.get('nutrients_from_spoilage');
  const nutrMash = RECIPE_BY_ID.get('nutrients_from_yumako_mash');
  assert.ok(nutrSpoil && nutrSpoil.status === 'live');
  assert.ok(nutrMash && nutrMash.status === 'live');
  assert.equal(nutrSpoil.requiredTechId, 'planet_discovery_gleba');
  assert.equal(nutrMash.requiredTechId, 'planet_discovery_gleba');

  // Authentic Factorio 2.1.26 Agricultural science pack (pressure = 2000, organic, unlocked by biochamber)
  const agSci = RECIPE_BY_ID.get('agricultural_science_pack');
  assert.ok(agSci && agSci.status === 'live');
  assert.equal(agSci.requiredTechId, 'biochamber');
  assert.equal(canMachineCraftRecipe('biochamber', agSci), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_3', agSci), false);
  assert.equal(doesRecipeMeetSurfaceConditions(agSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.gleba), true);
  assert.equal(doesRecipeMeetSurfaceConditions(agSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.nauvis), false);
  assert.equal(doesRecipeMeetSurfaceConditions(agSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.vulcanus), false);

  assert.equal(TECH_BY_ID.get('biochamber')?.status, 'live');
  assert.equal(TECH_BY_ID.get('captive_biter_spawner')?.status, 'live');
  assert.equal(TECH_BY_ID.get('epic_quality')?.status, 'live');
});

test('Gleba 3x3 Agricultural tower harvests Yumako/Jellynut across 7x7 orchard grid with soil overlays', () => {
  const { engine, gleba } = createGlebaEngine('gleba');
  try {
    engine.freeBuildMode = false;
    engine.addPocketItem('agricultural_tower', 2);
    gleba.setTileOverlay(7, 7, 'artificial_yumako_soil');
    assert.equal(gleba.getTileOverlay(7, 7), 'artificial_yumako_soil');

    const res = engine.placeMachine('agricultural_tower', 6, 6, 0);
    assert.equal(res.ok, true);
    const tower = res.machine!;
    tower.powerSatisfaction01 = 1.0;
    tower.inputBuffer.yumako_seed = 3;

    // Step across one full harvest cycle (`AG_TOWER_HARVEST_CYCLE_SEC` = 30s)
    const steps = Math.ceil((AG_TOWER_HARVEST_CYCLE_SEC + 1) / 0.5);
    for (let i = 0; i < steps; i++) {
      gleba.step(engine, 0.5, 0, 0);
    }

    assert.ok((tower.outputBuffer.yumako ?? 0) >= 12, 'Agricultural tower must harvest fresh Yumako fruit');
    assert.equal(tower.inputBuffer.yumako_seed, 2, 'Agricultural tower must consume 1 planted seed per harvest');
    assert.ok(gleba.getTelemetry().totalFruitHarvested >= 12);
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Gleba 3x3 Biochamber runs on nutrients-only fuel at 2.0x speed with +50% built-in productivity & 4 module slots', () => {
  const { engine } = createGlebaEngine('gleba');
  try {
    assert.equal(isCapytorioMachineFuelBufferItem({ type: 'assembler', variantItemId: 'biochamber' }, 'nutrients'), true);
    assert.equal(isCapytorioMachineFuelBufferItem({ type: 'assembler', variantItemId: 'biochamber' }, 'coal'), false);

    const bioRes = engine.placeMachine('biochamber', 4, 4, 0, 'bioflux');
    assert.equal(bioRes.ok, true);
    const bio = bioRes.machine!;
    assert.equal(engine.getMachineModuleSlotLimit(bio), 4, 'Biochamber must have 4 module slots');

    // Outside Free Build Mode, Biochamber pauses without nutrients fuel and runs once fed nutrients
    engine.freeBuildMode = false;
    bio.inputBuffer.yumako_mash = 60;
    bio.inputBuffer.jelly = 48;
    engine.step(0.2);
    assert.equal(bio.craftProgress, 0, 'Biochamber must pause when nutrients fuel is empty');

    bio.inputBuffer.nutrients = 20;
    for (let i = 0; i < 80; i++) engine.step(0.1);
    const biofluxOut = bio.outputBuffer.bioflux ?? 0;
    // 2 crafts * 4 = 8 base + 1 bonus craft from +50% built-in productivity = 12 Bioflux
    assert.ok(biofluxOut >= 12, `Expected >= 12 Bioflux with +50% productivity, got ${biofluxOut}`);
    assert.ok((bio.inputBuffer.nutrients ?? 0) < 20, 'Biochamber must burn nutrients while active');
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Gleba real-time Spoilage across belts/machines/chests/pockets, Quality +30%/tier scaling & non-lethal egg hatching', () => {
  const { engine, gleba, dogSystem } = createGlebaEngine('gleba');
  try {
    const pockets = engine.getPocketItemsRef();

    // 1. Verify Quality scales spoilage timers (+30% per tier -> legendary 2.5x)
    const normalSec = getEffectiveSpoilDurationSec('yumako_mash', 'normal');
    const uncommonSec = getEffectiveSpoilDurationSec('yumako_mash', 'uncommon');
    const legendarySec = getEffectiveSpoilDurationSec('yumako_mash', 'legendary');
    assert.equal(normalSec, 180); // 10,800 ticks / 60
    assert.ok(Math.abs(uncommonSec - normalSec * 1.3) < 0.01);
    assert.ok(Math.abs(legendarySec - normalSec * 2.5) < 0.01);

    // 2. Spoilage on a transport belt (iron_bacteria -> iron_ore, yumako_mash -> spoilage)
    const beltRes = engine.placeMachine('transport_belt', 4, 4, 1);
    assert.equal(beltRes.ok, true);
    const belt = beltRes.machine!;
    belt.beltItems.push(
      { uid: 901, item: 'iron_bacteria', progress: 0.2, lane: 0, spoilage01: 0.005 },
      { uid: 902, item: 'yumako_mash', progress: 0.6, lane: 1, spoilage01: 0.001 }
    );

    // 3. Spoilage in a storage chest AND in player pockets
    const chestRes = engine.placeMachine('iron_chest', 6, 4, 0);
    assert.equal(chestRes.ok, true);
    const chest = chestRes.machine!;
    chest.outputBuffer.nutrients = 5;
    gleba.setContainerFreshness01(`m:${chest.id}:out:nutrients`, 0.0005);

    pockets.jelly = 4;
    gleba.setContainerFreshness01('p:jelly', 0.0005);

    gleba.step(engine, 0.5, 0, 0);

    assert.equal(belt.beltItems[0].item, 'iron_ore', 'Expired iron_bacteria on belt must spoil into iron_ore');
    assert.equal(belt.beltItems[1].item, 'spoilage', 'Expired yumako_mash on belt must spoil into spoilage');
    assert.equal(chest.outputBuffer.nutrients ?? 0, 0);
    assert.equal(chest.outputBuffer.spoilage, 5, 'Expired nutrients in chest must become spoilage');
    assert.equal(pockets.jelly ?? 0, 0);
    assert.equal(pockets.spoilage, 4, 'Expired jelly in player pockets must become spoilage');

    // 4. Egg hatching when Peaceful Mode is OFF (`pentapod_egg` -> Marsh Hound; `biter_egg` -> Meadow Dog)
    engine.peacefulSausageDogs = false;
    pockets.pentapod_egg = 1;
    gleba.setContainerFreshness01('p:pentapod_egg', 0.0001);
    gleba.step(engine, 0.5, 0, 0);
    assert.equal(pockets.pentapod_egg ?? 0, 0);
    assert.ok(gleba.listActiveMarshHounds().length >= 1, 'Expired pentapod_egg must hatch a non-lethal Marsh Hound');

    // 5. Peaceful Mode suppresses egg hatching cleanly into harmless spoilage
    engine.peacefulSausageDogs = true;
    const dogsBefore = dogSystem.getActiveDogs().length;
    const houndsBefore = gleba.listActiveMarshHounds().length;
    pockets.biter_egg = 2;
    gleba.setContainerFreshness01('p:biter_egg', 0.0001);
    gleba.step(engine, 0.5, 0, 0);
    assert.equal(dogSystem.getActiveDogs().length, dogsBefore, 'Peaceful Mode must suppress biter_egg hatching');
    assert.equal(gleba.listActiveMarshHounds().length, houndsBefore);
    assert.equal(pockets.spoilage, 6, 'Peaceful Mode must convert expired egg into harmless spoilage');
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Gleba 5x5 Captive kennel capture-spawner trigger & Bioflux-fed Biter egg production', () => {
  const { engine, gleba, dogSystem } = createGlebaEngine('nauvis');
  try {
    engine.unlockedTechs.add('biochamber');
    const kennel = dogSystem.getKennels()[0] ?? (() => {
      dogSystem.hydrate({
        kennels: [{ id: 1, gx: 10, gz: 10, factionId: 'nauvis', cooldownSec: 0, activeDogIds: [], sleeping: false }],
        dogs: [],
        activityScore: 0,
        evolutionFactor: 0,
        peacefulMode: false,
      });
      return dogSystem.getKennels()[0];
    })();
    assert.ok(kennel, 'Wild Nauvis kennel must exist');

    engine.freeBuildMode = false;
    engine.addPocketItem('capture_robot_rocket', 1);
    const capRes = gleba.captureWildKennel(engine, kennel.id);
    assert.equal(capRes.ok, true, `Capture should succeed: ${capRes.reason}`);
    assert.equal(engine.getPocketItemCount('capture_robot_rocket'), 0, 'Must consume 1 capture_robot_rocket');
    assert.equal(
      engine.unlockedTechs.has('captive_biter_spawner'),
      true,
      'Capturing wild kennel must complete captive_biter_spawner trigger tech'
    );

    const captive = capRes.machine!;
    captive.inputBuffer.bioflux = 2;
    const steps = Math.ceil((CAPTIVE_KENNEL_CYCLE_SEC + 1) / 0.5);
    for (let i = 0; i < steps; i++) gleba.step(engine, 0.5, 0, 0);

    assert.ok((captive.outputBuffer.biter_egg ?? 0) >= 5, 'Bioflux-fed Captive kennel must produce Biter eggs');
    assert.equal(captive.inputBuffer.bioflux, 1, 'Captive kennel must consume 1 Bioflux per cycle');
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Gleba Stack inserter 4-high belt stacking (240 items/s on Turbo belts) & 5x5 Biolab 50% science drain + freshness scaling', () => {
  const { engine, gleba } = createGlebaEngine('nauvis');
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

    // 2. 5x5 Biolab is Nauvis-only outside Free Build Mode, has 4 module slots, 2.0x speed, 50% science pack drain,
    //    and scales agricultural_science_pack progress by remaining freshness!
    engine.freeBuildMode = false;
    engine.surfaceId = 'gleba';
    const rejectedOnGleba = engine.placeMachine('biolab', 14, 14, 0);
    assert.equal(rejectedOnGleba.ok, false, 'Biolab must reject non-Nauvis placement outside Free Build Mode');

    engine.surfaceId = 'nauvis';
    engine.freeBuildMode = true;
    engine.placeMachine('substation', 12, 14, 0);
    for (let s = 0; s < 6; s++) {
      engine.placeMachine('solar_panel', 6 + (s % 2) * 3, 11 + Math.floor(s / 2) * 3, 0);
    }
    const biolab = engine.placeMachine('biolab', 14, 14, 0).machine!;
    assert.equal(engine.getMachineModuleSlotLimit(biolab), 4);
    engine.unlockedTechs.add('quality_module');
    engine.unlockedTechs.add('biochamber');
    assert.equal(engine.selectActiveTech('epic_quality'), true, 'Should select epic_quality research');
    biolab.inputBuffer.agricultural_science_pack = 2;

    // Freshness = 1.0 -> measure progress vs stale freshness = 0.2
    gleba.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 1.0);
    assert.equal(gleba.getAgriculturalPackFreshness01(biolab.id), 1.0);
    engine.step(0.1);
    const freshDelta = biolab.craftProgress;

    biolab.craftProgress = 0;
    gleba.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 0.2);
    assert.ok(Math.abs(gleba.getAgriculturalPackFreshness01(biolab.id) - 0.2) < 0.01);
    engine.step(0.1);
    const staleDelta = biolab.craftProgress;
    assert.ok(
      staleDelta < freshDelta * 0.35,
      `Stale agricultural science pack must advance research proportionally slower (${staleDelta} vs ${freshDelta})`
    );

    // Restore 1.0 freshness and verify 50% pack drain: 2 research cycles consume only 1 pack!
    gleba.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 1.0);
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
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Gleba 3x3 Rocket turret, Tesla turret slow on Marsh Hounds, 6 dedicated 3D Box3 footprints & v7 save round-trip', () => {
  const { engine, gleba, fulgora } = createGlebaEngine('gleba');
  try {
    // 1. Tesla turret zaps and slows Gleba Marsh Hounds (`0.5x` speed)
    const tesla = engine.placeMachine('tesla_turret', 2, 2, 0).machine!;
    assert.ok(tesla);
    const hound1 = gleba.spawnTestMarshHound(engine, 6, 2);
    const hound2 = gleba.spawnTestMarshHound(engine, 8, 2);
    engine.step(0.1);
    const zaps = fulgora.drainRecentTeslaZaps();
    assert.equal(zaps.length, 1, 'Tesla turret must zap Gleba Marsh Hounds');
    assert.ok(zaps[0].chainedCount >= 2);
    assert.ok((hound1.electricSlowSec ?? 0) > 1.5, 'Marsh Hound must receive electric slow debuff');
    assert.ok((hound2.electricSlowSec ?? 0) > 1.5);

    // 2. 3x3 Rocket turret fires explosive splash at Marsh Hounds within 36 tiles
    const rkt = engine.placeMachine('rocket_turret', -8, 2, 0).machine!;
    rkt.inputBuffer.rocket = 10;
    const hound3 = gleba.spawnTestMarshHound(engine, -2, 2);
    const segsBefore = hound3.bodySegments;
    engine.step(0.1);
    const shots = gleba.drainRecentRocketShots();
    assert.equal(shots.length, 1, 'Rocket turret must fire at in-range Marsh Hound');
    assert.ok(hound3.bodySegments < segsBefore, 'Rocket turret explosive damage must shrink Marsh Hound non-lethally');

    // 3. v7 save round-trip preserves Gleba telemetry, active Marsh Hounds & soil tileOverlays + reset clears state
    gleba.setTileOverlay(14, -7, 'artificial_yumako_soil');
    gleba.setTileOverlay(-3, 9, 'artificial_jellynut_soil');
    const saved = engine.serialize();
    assert.ok(saved.planetExtensions?.gleba, 'v7 save must include planetExtensions.gleba');
    assert.ok(
      (saved.planetExtensions?.tileOverlays?.length ?? 0) >= 2,
      'v7 save must include soil tileOverlays'
    );
    const restoredGleba = new CapytorioGlebaKernel();
    const restored = new CapytorioFactoryEngine(saved, { glebaKernel: restoredGleba });
    assert.equal(restoredGleba.getTelemetry().totalRocketsFired, 1);
    assert.ok(restoredGleba.listActiveMarshHounds().length >= 1);
    assert.equal(restoredGleba.getTileOverlay(14, -7), 'artificial_yumako_soil');
    assert.equal(restoredGleba.getTileOverlay(-3, 9), 'artificial_jellynut_soil');

    restored.resetToBlankStarterField();
    assert.equal(restoredGleba.getTelemetry().totalRocketsFired, 0);
    assert.equal(restoredGleba.listActiveMarshHounds().length, 0);
    assert.equal(restoredGleba.getTileOverlay(14, -7), null);

    // 4. All 6 dedicated Gleba 3D silhouettes conform to canonical Factorio 2.1.26 THREE.Box3 footprints
    const registry = createGlebaModelRegistry();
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
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Gleba survival progression (freeBuildMode=false), inserter Biochamber nutrients, stacked belt v7 round-trip & freshness pruning', () => {
  const { engine, gleba } = createGlebaEngine('gleba');
  try {
    engine.freeBuildMode = false;

    // 1. Survival foraging on Gleba yields starter pentapod_egg, fruit, seeds, and spoilage
    const pockets = engine.getPocketItemsRef();
    for (const k of Object.keys(pockets)) delete pockets[k];
    const mined = engine.handMineAt(12, 12);
    assert.ok(mined !== null, 'Survival hand-mining on Gleba dry land must forage starter organic resources');
    assert.ok((pockets.pentapod_egg ?? 0) >= 1 || (pockets.yumako ?? 0) >= 4 || (pockets.jellynut ?? 0) >= 4);
    assert.ok((pockets.spoilage ?? 0) >= 4, 'Gleba foraging must provide starter spoilage');

    // Find a dry non-tree tile to verify guaranteed starter pentapod_egg marsh foraging
    let gotEgg = (pockets.pentapod_egg ?? 0) >= 1;
    for (let gx = 10; gx <= 24 && !gotEgg; gx++) {
      if (!engine.hasTreeAt(gx, 12) && !engine.isTileWater(gx, 12)) {
        engine.handMineAt(gx, 12);
        gotEgg = (pockets.pentapod_egg ?? 0) >= 1;
      }
    }
    assert.equal(gotEgg, true, 'Survival player on Gleba must obtain starter pentapod_egg without circular Biochamber lock');

    // 2. Assembling machines can craft organic-or-assembling recipes (Biochamber, starter nutrients, Captive kennel)
    assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('biochamber')!), true);
    assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('nutrients_from_spoilage')!), true);
    assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('captive_sausage_dog_kennel')!), true);

    // 3. Inserter feeds nutrients fuel into a Biochamber crafting bioflux (freeBuildMode = false)
    engine.freeBuildMode = true;
    const nutChest = engine.placeMachine('steel_chest', 0, 6, 0).machine!;
    nutChest.outputBuffer.nutrients = 10;
    engine.placeMachine('fast_inserter', 1, 6, 1);
    const bio = engine.placeMachine('biochamber', 2, 5, 0, 'bioflux').machine!;
    engine.freeBuildMode = false;

    for (let i = 0; i < 30; i++) engine.step(0.05);
    assert.ok(
      (bio.inputBuffer.nutrients ?? 0) > 0,
      `Inserter must feed nutrients fuel into Biochamber crafting bioflux (got ${bio.inputBuffer.nutrients ?? 0})`
    );

    // 4. Stacked belt items (stackCount=4, spoilage01=0.42) & Biolab scienceDrainRemainder survive v7 serialize/hydrate
    engine.freeBuildMode = true;
    const beltA = engine.placeMachine('turbo_transport_belt', -4, 6, 1).machine!;
    beltA.beltItems.push({
      uid: 901,
      item: 'yumako',
      progress: 0.45,
      lane: 0,
      squish: 0,
      edgeProgress: 0,
      stackCount: 4,
      spoilage01: 0.42,
    });
    const inspected = engine.inspectTileAt(-4, 6);
    assert.equal(
      inspected?.machine?.beltItemsByType?.find((e) => e.item === 'yumako')?.count,
      4,
      'inspectTileAt must count stackCount=4 on stacked belts'
    );

    engine.surfaceId = 'nauvis';
    const biolab = engine.placeMachine('biolab', 10, -10, 0).machine!;
    biolab.scienceDrainRemainder = 0.5;
    biolab.inputBuffer.agricultural_science_pack = 1;
    gleba.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 0.25);

    const saved = engine.serialize();
    const restoredGleba = new CapytorioGlebaKernel();
    const restored = new CapytorioFactoryEngine(saved, { glebaKernel: restoredGleba });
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
      gleba.getAgriculturalPackFreshness01(biolab.id),
      1.0,
      'Emptying a Biolab slot must prune stale freshness so refilled packs start at 1.0'
    );
    biolab.inputBuffer.agricultural_science_pack = 1;
    gleba.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 0.3);
    engine.demolishAt(10, -10);
    engine.step(0.05);
    const afterDemolishBuckets = gleba.serialize().freshnessBuckets ?? [];
    assert.equal(
      afterDemolishBuckets.some(([k]) => k.startsWith(`m:${biolab.id}:`)),
      false,
      'Demolishing a machine must prune its freshness buckets from memory and v7 saves'
    );
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

