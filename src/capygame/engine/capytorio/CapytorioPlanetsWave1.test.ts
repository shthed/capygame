import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_PLANET_CATALOG,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  RECIPE_BY_ID,
  TECH_BY_ID,
  canMachineCraftRecipe,
  doesRecipeMeetSurfaceConditions,
  ensureCapytorioCatalogLoaded,
  getCapytorioFootprint,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioMachineBaseProductivity,
} from '../CapytorioData';
import { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from './CapytorioSurfaceState';
import { isCapytorioBeltToolId } from './CapytorioLogisticsMath';
import { resolveSmartDragUndergroundMapping } from './CapytorioSmartDragPlanner';
import { CapytorioRailNetwork } from './CapytorioRailNetwork';
import { CapytorioTriggerTechs } from './CapytorioTriggerTechs';
import { setActiveCapytorioPlanet } from './CapytorioTerrainGen';
import {
  ARTILLERY_RANGE_TILES,
  CapytorioVulcanusKernel,
  VULCANUS_LAVA_DOG_MAX_SEGMENTS,
  VULCANUS_LAVA_DOG_NATURAL_SEGMENTS,
  VULCANUS_LAVA_DOG_PROTOTYPE_ID,
  VULCANUS_SAFE_LANDING_RADIUS_TILES,
} from './planets/vulcanus/CapytorioVulcanusKernel';
import {
  VULCANUS_DEDICATED_MODEL_IDS,
  buildVulcanusVariantModel,
  createVulcanusModelRegistry,
} from './planets/vulcanus/CapytorioVulcanusModels';
import type { CapytorioVariantMaterials } from './CapytorioVariantModels';

await ensureCapytorioCatalogLoaded();

function createVulcanusEngine(): {
  engine: CapytorioFactoryEngine;
  vulcanus: CapytorioVulcanusKernel;
  railNetwork: CapytorioRailNetwork;
  triggerTechs: CapytorioTriggerTechs;
} {
  setActiveCapytorioPlanet('vulcanus');
  const vulcanus = new CapytorioVulcanusKernel();
  const railNetwork = new CapytorioRailNetwork();
  const triggerTechs = new CapytorioTriggerTechs();
  const engine = new CapytorioFactoryEngine(null, {
    vulcanusKernel: vulcanus,
    railNetwork,
    triggerTechs,
  });
  engine.surfaceId = 'vulcanus';
  engine.surfaceProperties = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.vulcanus;
  engine.freeBuildMode = true;
  return { engine, vulcanus, railNetwork, triggerTechs };
}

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

test('Vulcanus catalog prototypes, authentic Metallurgic science surface conditions & tech triggers', () => {
  const vulcanusPlanet = CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'vulcanus');
  assert.ok(vulcanusPlanet, 'vulcanus planet prototype must exist');
  assert.equal(vulcanusPlanet.status, 'live');
  assert.equal(vulcanusPlanet.pressure, 4000);

  assert.equal(CAPYTORIO_FLUID_SPECS.lava.defaultTemperature, 1500);
  assert.equal(CAPYTORIO_FLUID_SPECS.molten_iron.defaultTemperature, 1500);
  assert.equal(CAPYTORIO_FLUID_SPECS.molten_copper.defaultTemperature, 1100);

  const foundryEntity = CAPYTORIO_ENTITY_CATALOG.foundry;
  assert.ok(foundryEntity);
  assert.equal(foundryEntity.status, 'live');
  assert.equal(foundryEntity.baseProductivity, 0.5);
  assert.equal(getCapytorioMachineBaseProductivity('foundry'), 0.5);
  assert.deepEqual(getCapytorioFootprint('assembler', 'foundry', 0), { width: 5, height: 5 });
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'assembler', variantItemId: 'foundry' }), 2.5);

  const bigDrillEntity = CAPYTORIO_ENTITY_CATALOG.big_mining_drill;
  assert.ok(bigDrillEntity);
  assert.equal(bigDrillEntity.status, 'live');
  assert.deepEqual(getCapytorioFootprint('drill', 'big_mining_drill', 0), { width: 5, height: 5 });
  assert.equal(
    getCapytorioMachineBasePowerDemandMw({ type: 'drill', variantItemId: 'big_mining_drill' }),
    0.3
  );

  // Authentic Factorio 2.1.26 Metallurgic science pack requires Vulcanus pressure (4000 hPa) & Foundry
  const metSci = RECIPE_BY_ID.get('metallurgic_science_pack');
  assert.ok(metSci, 'metallurgic_science_pack recipe must exist');
  assert.equal(canMachineCraftRecipe('foundry', metSci), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_3', metSci), false);
  assert.equal(
    doesRecipeMeetSurfaceConditions(metSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.nauvis),
    false
  );
  assert.equal(
    doesRecipeMeetSurfaceConditions(metSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.vulcanus),
    true
  );
  assert.ok(metSci.fluidIngredients?.some((f) => f.fluid === 'molten_copper' && f.amount === 200));

  // Foundry can be crafted in Assembling machine 2/3 on Vulcanus to bootstrap
  const foundryRec = RECIPE_BY_ID.get('foundry');
  assert.ok(foundryRec);
  assert.equal(canMachineCraftRecipe('assembling_machine_2', foundryRec), true);
  assert.equal(canMachineCraftRecipe('foundry', foundryRec), true);

  // Techs flipped to live
  assert.equal(TECH_BY_ID.get('foundry')?.status, 'live');
  assert.equal(TECH_BY_ID.get('big_mining_drill')?.status, 'live');
  assert.equal(TECH_BY_ID.get('turbo_transport_belt')?.status, 'live');
  assert.equal(TECH_BY_ID.get('artillery')?.status, 'live');
});

test('Vulcanus Foundry +50% built-in productivity casts molten iron into bonus plates', () => {
  const { engine } = createVulcanusEngine();
  try {
    // Place Substation + Solar panels near landing pad for ample Vulcanus 400% solar power
    const sub = engine.placeMachine('substation', 4, 0, 0);
    assert.equal(sub.ok, true);
    for (let i = 0; i < 6; i++) {
      engine.placeMachine('solar_panel', -12 + i * 3, -6, 0);
    }

    // Place 5x5 Foundry and set recipe to casting_iron (20 molten_iron -> 2 iron_plate, 3.2s)
    const placed = engine.placeMachine('foundry', 8, 2, 0);
    assert.equal(placed.ok, true, placed.reason);
    const foundry = engine.getMachineAt(8, 2);
    assert.ok(foundry);
    assert.equal(engine.getMachineModuleSlotLimit(foundry), 4);
    assert.equal(engine.setAssemblerRecipeAt(8, 2, 'casting_iron'), true);

    // Connect a storage tank filled with molten_iron directly to Foundry's South input port (gx+1, gz+4 -> dir=2 -> gz+5)
    const pipeRes = engine.placeMachine('pipe', 9, 7, 0);
    assert.equal(pipeRes.ok, true, pipeRes.reason);
    const tankRes = engine.placeMachine('storage_tank', 9, 8, 0);
    assert.equal(tankRes.ok, true, tankRes.reason);

    engine.step(0.05);
    const pipeM = engine.getMachineAt(9, 7);
    assert.ok(pipeM);
    const seg = engine.fluidNetwork.getMachineBoxSegment(pipeM.id, 0);
    assert.ok(seg, 'pipe must have fluid segment');
    engine.fluidNetwork.pushFluidToSegment(seg.segmentId, 'molten_iron', 2000, 1500);

    // Step enough time for 2 full crafts: 2 base crafts (4 plates) + 1 built-in +50% productivity bonus craft (2 plates) = 6 plates!
    for (let i = 0; i < 60; i++) {
      engine.step(0.1);
    }

    const plates = foundry.outputBuffer.iron_plate ?? 0;
    assert.ok(
      plates >= 6,
      `Expected Foundry +50% built-in productivity to cast at least 6 iron_plate, got ${plates}`
    );
    // Verify molten iron was actually consumed from segment
    assert.ok(seg.amount < 2000, 'Expected Foundry to draw molten_iron from connected fluid segment');
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Vulcanus Big Mining Drill enforces Tungsten hardness and 50% resource depletion drain', () => {
  const { vulcanus } = createVulcanusEngine();
  try {
    assert.equal(vulcanus.canDrillMineResource('burner_mining_drill', 'tungsten_ore'), false);
    assert.equal(vulcanus.canDrillMineResource('electric_mining_drill', 'tungsten_ore'), false);
    assert.equal(vulcanus.canDrillMineResource('big_mining_drill', 'tungsten_ore'), true);
    assert.equal(vulcanus.canDrillMineResource('electric_mining_drill', 'calcite'), true);
    assert.equal(vulcanus.getDrillResourceDrainMultiplier('big_mining_drill'), 0.5);
    assert.equal(vulcanus.getDrillResourceDrainMultiplier('electric_mining_drill'), 1.0);
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Vulcanus Turbo belts, 11-tile underground span & smart drag spec', () => {
  assert.equal(isCapytorioBeltToolId('turbo_transport_belt'), true);
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.turbo_underground_belt, 11);
  const spec = resolveSmartDragUndergroundMapping('turbo_transport_belt');
  assert.ok(spec);
  assert.equal(spec.undergroundToolId, 'turbo_underground_belt');
  assert.equal(spec.maxCenterSpan, 11);

  const { engine } = createVulcanusEngine();
  try {
    assert.equal(engine.placeMachine('turbo_transport_belt', 4, 4, 1).ok, true);
    assert.equal(engine.placeMachine('turbo_underground_belt', 5, 4, 1).ok, true);
    assert.equal(engine.placeMachine('turbo_splitter', 6, 6, 0).ok, true);
    const belt = engine.getMachineAt(4, 4);
    assert.ok(belt);
    assert.equal(belt.tierMult, 4.0);
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Vulcanus 64-segment Lava Mega-Sausage-Dogs, Demolisher territories & Artillery turret/wagon counterplay', () => {
  const { engine, vulcanus, railNetwork } = createVulcanusEngine();
  try {
    // 1. Safe landing zone (< 95 tiles) has no territory
    assert.equal(vulcanus.getTerritoryAt(0, 0), null);
    assert.equal(vulcanus.getTerritoryAt(50, 50), null);
    assert.ok(VULCANUS_SAFE_LANDING_RADIUS_TILES >= 95);

    // 2. Outer territory spawns a 64-segment-capable Lava Mega-Sausage-Dog
    const terr = vulcanus.getTerritoryAt(130, 40);
    assert.ok(terr, 'Expected outer Vulcanus territory beyond safe landing radius');
    assert.equal(terr.claimed, false);
    assert.ok(terr.activeDogId !== null);

    const dogsBefore = vulcanus.listActiveLavaDogs();
    assert.equal(dogsBefore.length, 1);
    const lavaDog = dogsBefore[0];
    assert.equal(lavaDog.prototypeId, VULCANUS_LAVA_DOG_PROTOTYPE_ID);
    assert.equal(lavaDog.maxSegments, VULCANUS_LAVA_DOG_MAX_SEGMENTS);
    assert.equal(lavaDog.naturalSegments, VULCANUS_LAVA_DOG_NATURAL_SEGMENTS);

    // Fire resistance (95%) barely scratches Lava Mega-Dog compared to Physical/Explosion Artillery
    const fireHit = vulcanus.damageLavaDog(engine, lavaDog.id, 100, 'fire');
    assert.equal(fireHit.poppedCount, 0);
    assert.equal(fireHit.retiredAndClaimed, false);

    // 3. Place an Artillery turret within 224-tile range & load shells, then fire manually at the Lava Mega-Dog
    engine.freeBuildMode = false;
    engine.addPocketItem('artillery_turret', 1);
    const artyRes = engine.placeMachine('artillery_turret', 10, 10, 0);
    assert.equal(artyRes.ok, true, artyRes.reason);
    const artyMachine = engine.getMachineAt(10, 10);
    assert.ok(artyMachine);
    artyMachine.inputBuffer.artillery_shell = 10;

    const dogGx = Math.round(lavaDog.lx / CAPYTORIO_TILE_SIZE);
    const dogGz = Math.round(lavaDog.lz / CAPYTORIO_TILE_SIZE);
    assert.ok(Math.hypot(dogGx - 11, dogGz - 11) <= ARTILLERY_RANGE_TILES);

    let retired = false;
    let totalShellsUsed = 0;
    for (let shot = 0; shot < 8 && !retired; shot++) {
      for (let s = 0; s < 40; s++) engine.step(0.1);
      const currentDog = vulcanus.listActiveLavaDogs().find((d) => d.id === lavaDog.id);
      if (!currentDog) {
        retired = true;
        break;
      }
      const res = engine.fireArtilleryAtTile(
        Math.round(currentDog.lx / CAPYTORIO_TILE_SIZE),
        Math.round(currentDog.lz / CAPYTORIO_TILE_SIZE)
      );
      if (res) {
        totalShellsUsed++;
        if (res.territoriesClaimed > 0) retired = true;
      }
    }

    assert.equal(vulcanus.isTerritoryClaimed(terr.id), true, 'Territory must be permanently claimed after retiring Lava Mega-Dog');
    assert.equal(vulcanus.listActiveLavaDogs().length, 0);
    // Verify popped tungsten/calcite stash landed safely with isProtectedRecovery = true
    assert.ok(
      engine.spilledItems.some(
        (s) => s.isProtectedRecovery && (s.item === 'tungsten_ore' || s.item === 'calcite')
      ),
      'Popped tungsten/calcite stash must land safely on dry rock with isProtectedRecovery'
    );
    assert.ok((artyMachine.inputBuffer.artillery_shell ?? 0) < 10 || totalShellsUsed > 0);

    // 4. Stationary Artillery Wagon on rails fires at a Free-Build spawned Lava Mega-Dog
    engine.freeBuildMode = true;
    railNetwork.placeRail(20, 20, 0, false);
    const wagonPlaced = railNetwork.placeRollingStock('artillery_wagon', 20, 20, false);
    assert.ok(wagonPlaced, 'Artillery wagon must place onto rail segment');
    wagonPlaced.cars[0].cargoInventory = { artillery_shell: 3 };

    const testDog = vulcanus.spawnTestLavaMegaDog(engine, 25, 25);
    assert.equal(testDog.prototypeId, VULCANUS_LAVA_DOG_PROTOTYPE_ID);
    // Clear turret cooldown or fire directly with artillery_wagon
    artyMachine.inputBuffer.artillery_shell = 0;
    const wagonShot = engine.fireArtilleryAtTile(
      Math.round(testDog.lx / CAPYTORIO_TILE_SIZE),
      Math.round(testDog.lz / CAPYTORIO_TILE_SIZE),
      { freeBuild: false }
    );
    assert.ok(wagonShot, 'Stationary Artillery wagon must fire when loaded with artillery_shell');
    assert.equal(wagonShot.dogsAffected, 1);
    assert.equal(wagonPlaced.cars[0].cargoInventory?.artillery_shell, 2);

    // 5. v7 Save round-trip preserves claimed territories, Foundry, Big Mining Drill, Turbo belt, and Artillery wagon
    const saved = engine.serialize();
    assert.equal(saved.version, 7);
    assert.ok(saved.planetExtensions?.vulcanus?.claimedTerritoryIds.includes(terr.id));

    const vulcanus2 = new CapytorioVulcanusKernel();
    const rail2 = new CapytorioRailNetwork();
    const engine2 = new CapytorioFactoryEngine(saved, {
      vulcanusKernel: vulcanus2,
      railNetwork: rail2,
    });
    assert.equal(vulcanus2.isTerritoryClaimed(terr.id), true);
    assert.ok(engine2.getMachineAt(10, 10)?.variantItemId === 'artillery_turret');
    assert.equal(rail2.getAllTrains().length, 1);
    assert.equal(rail2.getAllTrains()[0].cars[0].kind, 'artillery_wagon');
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Vulcanus fluid extraction pumps 1500 C Lava from shorelines and Sulfuric acid from geysers', () => {
  const { engine } = createVulcanusEngine();
  try {
    // 1. Verify Pumpjack on a Vulcanus Sulfuric acid geyser pumps sulfuric_acid into connected pipe
    const pjMachine = {
      id: 701,
      type: 'drill' as const,
      variantItemId: 'pumpjack',
      gx: 4,
      gz: 4,
      dir: 0 as const,
      fuelTimer: 0,
      powerSatisfaction01: 1.0,
    };
    const pjPipe = {
      id: 702,
      type: 'chest' as const,
      variantItemId: 'pipe',
      gx: 5,
      gz: 3,
      dir: 0 as const,
      fuelTimer: 0,
    };
    const opMachine = {
      id: 777,
      type: 'drill' as const,
      variantItemId: 'offshore_pump',
      gx: 10,
      gz: 10,
      dir: 2 as const,
      fuelTimer: 0,
    };
    const fluidMachines = [pjMachine, pjPipe, opMachine];
    engine.fluidNetwork.setSurfacePlanetId('vulcanus');
    engine.fluidNetwork.rebuild(fluidMachines);
    engine.fluidNetwork.step(
      0.5,
      fluidMachines,
      undefined,
      () => 1.0,
      undefined,
      () => ({ fluidId: 'lava', temperatureC: 1500 }),
      () => 'sulfuric_acid'
    );

    const pjSeg = engine.fluidNetwork.getMachineBoxSegment(702, 0);
    assert.ok(pjSeg, 'Pumpjack output pipe must have fluid segment');
    assert.equal(pjSeg.fluidId, 'sulfuric_acid');
    assert.ok(pjSeg.amount > 0, 'Pumpjack on Vulcanus must pump sulfuric_acid');

    const lavaSeg = engine.fluidNetwork.getMachineBoxSegment(777, 0);
    assert.ok(lavaSeg, 'Offshore pump must have fluid segment');
    assert.equal(lavaSeg.fluidId, 'lava');
    assert.equal(lavaSeg.temperature, 1500);
    assert.ok(lavaSeg.amount > 0, 'Offshore pump on Vulcanus shoreline must pump 1500 C lava');
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

test('Vulcanus 3D silhouettes conform to exact canonical Factorio 2.1.26 THREE.Box3 footprints', () => {
  const registry = createVulcanusModelRegistry();
  const mats = makeDummyVariantMaterials();
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf97316 });
  const geoCache = new Map<string, THREE.BufferGeometry>();

  const expectedFootprints: Record<string, [number, number]> = {
    foundry: [5, 5],
    big_mining_drill: [5, 5],
    turbo_transport_belt: [1, 1],
    turbo_underground_belt: [1, 1],
    turbo_splitter: [2, 1],
    artillery_turret: [3, 3],
    artillery_wagon: [2, 6],
  };

  for (const variantId of VULCANUS_DEDICATED_MODEL_IDS) {
    assert.equal(registry.hasDedicatedModel(variantId), true);
    assert.equal(registry.skipsDefaultPlinth(variantId), true);
    const accentMeshes: THREE.Mesh[] = [];
    const group = buildVulcanusVariantModel(
      variantId,
      {
        getCachedGeo: (key: string, builder: () => THREE.BufferGeometry) => {
          let g = geoCache.get(key);
          if (!g) {
            g = builder();
            geoCache.set(key, g);
          }
          return g;
        },
        chamferedBox: (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d),
        mergeGeos: (geos: THREE.BufferGeometry[]) => geos[0],
        mats,
        accentMat,
        accentMeshes,
      },
      'assembler'
    );
    assert.ok(group, `Expected 3D group for ${variantId}`);
    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    box.getSize(size);
    const [tilesW, tilesH] = expectedFootprints[variantId];
    const maxW = tilesW * CAPYTORIO_TILE_SIZE + 0.15;
    const maxD = tilesH * CAPYTORIO_TILE_SIZE + 0.15;
    assert.ok(size.x > 0.5 && size.x <= maxW, `${variantId} width ${size.x} exceeded ${maxW}`);
    assert.ok(size.z > 0.5 && size.z <= maxD, `${variantId} depth ${size.z} exceeded ${maxD}`);
    assert.ok(box.min.y >= -0.05, `${variantId} minY ${box.min.y} sank below ground`);
  }
});

test('Vulcanus inserter artillery shell loading, multi-wagon/multi-dog targeting, Tungsten placement guard, and reset hygiene', () => {
  const { engine, vulcanus, railNetwork } = createVulcanusEngine();
  try {
    engine.freeBuildMode = false;
    engine.unlockedTechs.add('artillery');
    engine.unlockedTechs.add('big_mining_drill');
    engine.addPocketItem('artillery_turret', 2);
    engine.addPocketItem('wooden_chest', 2);
    engine.addPocketItem('inserter', 4);
    engine.addPocketItem('artillery_shell', 10);

    // 1. Inserter loads artillery_shell (and rejects iron_plate) into 3x3 artillery_turret inside UFO substation zone
    const chestRes = engine.placeMachine('wooden_chest', 4, 5, 0);
    assert.equal(chestRes.ok, true);
    chestRes.machine!.outputBuffer.iron_plate = 2;
    chestRes.machine!.outputBuffer.artillery_shell = 4;
    const insRes = engine.placeMachine('inserter', 5, 5, 1); // East -> into turret at (6, 4..6)
    assert.equal(insRes.ok, true);
    const turretRes = engine.placeMachine('artillery_turret', 6, 4, 0);
    assert.equal(turretRes.ok, true);
    for (let i = 0; i < 60; i++) engine.step(0.1);
    assert.ok(
      (turretRes.machine!.inputBuffer.artillery_shell ?? 0) >= 1,
      'Inserter must load artillery_shell into artillery_turret'
    );
    assert.equal(
      turretRes.machine!.inputBuffer.iron_plate ?? 0,
      0,
      'Inserter must never load non-shell items into artillery_turret'
    );

    // 2. Parked artillery_wagon accepts artillery_shell via rail network cargo-wagon inserter path & skips cooled-down cars
    for (let x = -20; x <= 20; x += 2) {
      railNetwork.placeRail(x, 40, 4, false, 'straight');
    }
    const w1 = railNetwork.placeRollingStock('artillery_wagon', -6, 40);
    assert.ok(w1 && w1.cars.length >= 1, 'First artillery wagon placed');
    const w2 = railNetwork.placeRollingStock('artillery_wagon', 8, 40);
    assert.ok(w2 && w2.cars.length >= 1, 'Second artillery wagon placed');
    const car1 = w1.cars[0];
    const car2 = w2.cars[0];
    const car1Gx = Math.round(car1.lx / CAPYTORIO_TILE_SIZE);
    const car1Gz = Math.round(car1.lz / CAPYTORIO_TILE_SIZE);
    const parked = railNetwork.findParkedCargoWagonAt(car1Gx, car1Gz);
    assert.ok(
      parked && parked.car.kind === 'artillery_wagon',
      'findParkedCargoWagonAt must locate parked artillery_wagon'
    );
    assert.equal(railNetwork.canCargoWagonAcceptItem(w1.id, car1.id, 'iron_plate'), false);
    assert.equal(railNetwork.canCargoWagonAcceptItem(w1.id, car1.id, 'artillery_shell'), true);
    assert.equal(railNetwork.insertIntoCargoWagon(w1.id, car1.id, 'artillery_shell', 3), 3);
    assert.equal(railNetwork.insertIntoCargoWagon(w2.id, car2.id, 'artillery_shell', 3), 3);

    // Remove the turret so only the two artillery wagons can fire
    engine.demolishAt(6, 4);

    // 3. Multi-dog targeting: first discovered dog out of 224-tile range, second dog inside range
    const farTerr = vulcanus.getTerritoryAt(420, 0);
    const nearTerr = vulcanus.getTerritoryAt(140, 20);
    assert.ok(farTerr && nearTerr, 'Both territories discovered');
    // Step once: auto-targeting must skip the out-of-range far dog and fire at the near dog
    engine.step(0.1);
    const shots1 = vulcanus.drainRecentArtilleryShots();
    assert.equal(shots1.length, 1, 'Auto-targeting must skip out-of-range dog and shoot in-range dog');
    // Immediately fire a second shot manually: cooled-down car1 must be skipped so car2 fires immediately
    const secondShot = engine.fireArtilleryAtTile(nearTerr.centerGx, nearTerr.centerGz);
    assert.ok(secondShot, 'Second ready artillery wagon must fire even while first wagon is on cooldown');

    // 4. Regular electric_mining_drill placement is rejected on pure tungsten_ore while big_mining_drill succeeds
    const origGetResourceAt = engine.getResourceAt.bind(engine);
    engine.getResourceAt = (gx: number, gz: number) =>
      gx >= -12 && gx <= -4 && gz >= -12 && gz <= -4
        ? { gx, gz, resource: 'tungsten_ore', richness: 5000 }
        : origGetResourceAt(gx, gz);
    engine.addPocketItem('electric_mining_drill', 1);
    const regPlace = engine.placeMachine('electric_mining_drill', -10, -10, 0);
    assert.equal(regPlace.ok, false, 'Regular electric_mining_drill must be rejected on pure tungsten_ore');
    engine.addPocketItem('big_mining_drill', 1);
    const bigPlace = engine.placeMachine('big_mining_drill', -10, -10, 0);
    assert.equal(bigPlace.ok, true, 'Big mining drill must be accepted on tungsten_ore');

    // 5. resetToBlankStarterField clears Vulcanus kernel territories & dogs
    assert.ok(vulcanus.listDiscoveredTerritories().length >= 2);
    engine.resetToBlankStarterField();
    assert.equal(vulcanus.listDiscoveredTerritories().length, 0);
    assert.equal(vulcanus.listActiveLavaDogs().length, 0);
  } finally {
    setActiveCapytorioPlanet('nauvis');
  }
});

