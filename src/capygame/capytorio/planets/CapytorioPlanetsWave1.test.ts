import test, { before } from 'node:test';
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
} from '../core/CapytorioData';
import {
  CapytorioFactoryEngine,
  sanitizeCapytorioState,
} from '../sim/CapytorioFactoryEngine';
import { CapytorioUniverseManager } from '../sim/CapytorioUniverseManager';
import { CapytorioSpacePlatformEngine } from '../space/CapytorioSpacePlatformEngine';
import { CapytorioOrbitalLogistics } from '../space/CapytorioOrbitalLogistics';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from '../sim/CapytorioSurfaceState';
import { isCapytorioBeltToolId } from '../core/CapytorioLogisticsMath';
import { resolveSmartDragUndergroundMapping } from '../core/CapytorioSmartDragPlanner';
import { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork';
import { CapytorioTriggerTechs } from '../core/CapytorioTriggerTechs';
import {
  resetActiveCapytorioMapGenToDefault,
  setActiveCapytorioPlanet,
} from '../mapgen/CapytorioTerrainGen';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import {
  ARTILLERY_RANGE_TILES,
  CapytorioLavaWorldKernel,
  LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS,
  LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS,
  LAVA_WORLD_LAVA_DOG_PROTOTYPE_ID,
  LAVA_WORLD_SAFE_LANDING_RADIUS_TILES,
} from './lava/CapytorioLavaWorldKernel';
import {
  LAVA_WORLD_DEDICATED_MODEL_IDS,
  buildVulcanusVariantModel,
  createLavaWorldModelRegistry,
} from './lava/CapytorioLavaWorldModels';
import {
  CapytorioZappyWorldKernel,
  ZAPPY_WORLD_STORM_CYCLE_SEC,
  ZAPPY_WORLD_STORM_START_SEC,
  LIGHTNING_COLLECTOR_RADIUS_TILES,
  LIGHTNING_ROD_RADIUS_TILES,
} from './zappy/CapytorioZappyWorldKernel';
import {
  ZAPPY_WORLD_DEDICATED_MODEL_IDS,
  buildFulgoraVariantModel,
  createZappyWorldModelRegistry,
} from './zappy/CapytorioZappyWorldModels';
import { computeRecyclerSalvageOutputs } from '../networks/CapytorioQualitySystem';
import { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem';
import type { CapytorioVariantMaterials } from '../render/CapytorioVariantModels';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

function createVulcanusEngine(): {
  engine: CapytorioFactoryEngine;
  lava_world: CapytorioLavaWorldKernel;
  railNetwork: CapytorioRailNetwork;
  triggerTechs: CapytorioTriggerTechs;
} {
  setActiveCapytorioPlanet('lava_world');
  const lava_world = new CapytorioLavaWorldKernel();
  const railNetwork = new CapytorioRailNetwork();
  const triggerTechs = new CapytorioTriggerTechs();
  const engine = new CapytorioFactoryEngine(null, {
    lavaWorldKernel: lava_world,
    railNetwork,
    triggerTechs,
  });
  engine.surfaceId = 'lava_world';
  engine.surfaceProperties = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world;
  engine.freeBuildMode = true;
  return { engine, lava_world, railNetwork, triggerTechs };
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

test('Lava World catalog prototypes, authentic Metallurgic science surface conditions & tech triggers', () => {
  const vulcanusPlanet = CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'lava_world');
  assert.ok(vulcanusPlanet, 'lava_world planet prototype must exist');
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

  // Authentic Factorio 2.1.26 Metallurgic science pack requires Lava World pressure (4000 hPa) & Foundry
  const metSci = RECIPE_BY_ID.get('metallurgic_science_pack');
  assert.ok(metSci, 'metallurgic_science_pack recipe must exist');
  assert.equal(canMachineCraftRecipe('foundry', metSci), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_3', metSci), false);
  assert.equal(
    doesRecipeMeetSurfaceConditions(metSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world),
    false
  );
  assert.equal(
    doesRecipeMeetSurfaceConditions(metSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world),
    true
  );
  assert.ok(metSci.fluidIngredients?.some((f) => f.fluid === 'molten_copper' && f.amount === 200));

  // Foundry can be crafted in Assembling machine 2/3 on Lava World to bootstrap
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

test('Lava World Foundry +50% built-in productivity casts molten iron into bonus plates', () => {
  const { engine } = createVulcanusEngine();
  try {
    // Place Substation + Solar panels near landing pad for ample Lava World 400% solar power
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
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Lava World Big Mining Drill enforces Tungsten hardness and 50% resource depletion drain', () => {
  const { lava_world } = createVulcanusEngine();
  try {
    assert.equal(lava_world.canDrillMineResource('burner_mining_drill', 'tungsten_ore'), false);
    assert.equal(lava_world.canDrillMineResource('electric_mining_drill', 'tungsten_ore'), false);
    assert.equal(lava_world.canDrillMineResource('big_mining_drill', 'tungsten_ore'), true);
    assert.equal(lava_world.canDrillMineResource('electric_mining_drill', 'calcite'), true);
    assert.equal(lava_world.getDrillResourceDrainMultiplier('big_mining_drill'), 0.5);
    assert.equal(lava_world.getDrillResourceDrainMultiplier('electric_mining_drill'), 1.0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Lava World Turbo belts, 11-tile underground span & smart drag spec', () => {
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
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Lava World 64-segment Lava Mega-Sausage-Dogs, Lava Mega-Sausage-Dog territories & Artillery turret/wagon counterplay', () => {
  const { engine, lava_world, railNetwork } = createVulcanusEngine();
  try {
    // 1. Safe landing zone (< 95 tiles) has no territory
    assert.equal(lava_world.getTerritoryAt(0, 0), null);
    assert.equal(lava_world.getTerritoryAt(50, 50), null);
    assert.ok(LAVA_WORLD_SAFE_LANDING_RADIUS_TILES >= 95);

    // 2. Outer territory spawns a 64-segment-capable Lava Mega-Sausage-Dog
    const terr = lava_world.getTerritoryAt(130, 40);
    assert.ok(terr, 'Expected outer Lava World territory beyond safe landing radius');
    assert.equal(terr.claimed, false);
    assert.ok(terr.activeDogId !== null);

    const dogsBefore = lava_world.listActiveLavaDogs();
    assert.equal(dogsBefore.length, 1);
    const lavaDog = dogsBefore[0];
    assert.equal(lavaDog.prototypeId, LAVA_WORLD_LAVA_DOG_PROTOTYPE_ID);
    assert.equal(lavaDog.maxSegments, LAVA_WORLD_LAVA_DOG_MAX_SEGMENTS);
    assert.equal(lavaDog.naturalSegments, LAVA_WORLD_LAVA_DOG_NATURAL_SEGMENTS);

    // Fire resistance (95%) barely scratches Lava Mega-Dog compared to Physical/Explosion Artillery
    const fireHit = lava_world.damageLavaDog(engine, lavaDog.id, 100, 'fire');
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
      const currentDog = lava_world.listActiveLavaDogs().find((d) => d.id === lavaDog.id);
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

    assert.equal(lava_world.isTerritoryClaimed(terr.id), true, 'Territory must be permanently claimed after retiring Lava Mega-Dog');
    assert.equal(lava_world.listActiveLavaDogs().length, 0);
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

    const testDog = lava_world.spawnTestLavaMegaDog(engine, 25, 25);
    assert.equal(testDog.prototypeId, LAVA_WORLD_LAVA_DOG_PROTOTYPE_ID);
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

    // 5. Envelope v1 Save round-trip preserves claimed territories, Foundry, Big Mining Drill, Turbo belt, and Artillery wagon
    const saved = engine.serialize();
    assert.equal(saved.format, 'capytorio-save-envelope');
    assert.equal(saved.schemaVersion, 1);
    const savedSurface = saved.surfaces[saved.universe.activeSurfaceId];
    assert.ok(savedSurface?.planetExtensions?.lavaWorld?.claimedTerritoryIds.includes(terr.id));

    const vulcanus2 = new CapytorioLavaWorldKernel();
    const rail2 = new CapytorioRailNetwork();
    const engine2 = new CapytorioFactoryEngine(saved, {
      lavaWorldKernel: vulcanus2,
      railNetwork: rail2,
    });
    assert.equal(vulcanus2.isTerritoryClaimed(terr.id), true);
    assert.ok(engine2.getMachineAt(10, 10)?.variantItemId === 'artillery_turret');
    assert.equal(rail2.getAllTrains().length, 1);
    assert.equal(rail2.getAllTrains()[0].cars[0].kind, 'artillery_wagon');
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Lava World fluid extraction pumps 1500 C Lava from shorelines and Sulfuric acid from geysers', () => {
  const { engine } = createVulcanusEngine();
  try {
    // 1. Verify Pumpjack on a Lava World Sulfuric acid geyser pumps sulfuric_acid into connected pipe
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
      gx: 6,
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
    engine.fluidNetwork.setSurfacePlanetId('lava_world');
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
    assert.ok(pjSeg.amount > 0, 'Pumpjack on Lava World must pump sulfuric_acid');

    const lavaSeg = engine.fluidNetwork.getMachineBoxSegment(777, 0);
    assert.ok(lavaSeg, 'Offshore pump must have fluid segment');
    assert.equal(lavaSeg.fluidId, 'lava');
    assert.equal(lavaSeg.temperature, 1500);
    assert.ok(lavaSeg.amount > 0, 'Offshore pump on Lava World shoreline must pump 1500 C lava');
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Lava World 3D silhouettes conform to exact canonical Factorio 2.1.26 THREE.Box3 footprints', () => {
  const registry = createLavaWorldModelRegistry();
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

  for (const variantId of LAVA_WORLD_DEDICATED_MODEL_IDS) {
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

test('Lava World inserter artillery shell loading, multi-wagon/multi-dog targeting, Tungsten placement guard, and reset hygiene', () => {
  const { engine, lava_world, railNetwork } = createVulcanusEngine();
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
    const farTerr = lava_world.getTerritoryAt(420, 0);
    const nearTerr = lava_world.getTerritoryAt(140, 20);
    assert.ok(farTerr && nearTerr, 'Both territories discovered');
    // Step once: auto-targeting must skip the out-of-range far dog and fire at the near dog
    engine.step(0.1);
    const shots1 = lava_world.drainRecentArtilleryShots();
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

    // 5. resetToBlankStarterField clears Lava World kernel territories & dogs
    assert.ok(lava_world.listDiscoveredTerritories().length >= 2);
    engine.resetToBlankStarterField();
    assert.equal(lava_world.listDiscoveredTerritories().length, 0);
    assert.equal(lava_world.listActiveLavaDogs().length, 0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

// ============================================================================
// ZAPPY WORLD TESTS (Milestone 4 Wave 1 — PR 2)
// ============================================================================

function createFulgoraEngine(): {
  engine: CapytorioFactoryEngine;
  zappy_world: CapytorioZappyWorldKernel;
  railNetwork: CapytorioRailNetwork;
  triggerTechs: CapytorioTriggerTechs;
  dogSystem: CapytorioSausageDogSystem;
} {
  setActiveCapytorioPlanet('zappy_world');
  const zappy_world = new CapytorioZappyWorldKernel();
  const railNetwork = new CapytorioRailNetwork();
  const triggerTechs = new CapytorioTriggerTechs();
  const dogSystem = new CapytorioSausageDogSystem();
  const engine = new CapytorioFactoryEngine(undefined, {
    zappyWorldKernel: zappy_world,
    railNetwork,
    triggerTechs,
    sausageDogSystem: dogSystem,
  });
  engine.surfaceId = 'zappy_world';
  engine.surfaceProperties = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.zappy_world;
  engine.freeBuildMode = true;
  return { engine, zappy_world, railNetwork, triggerTechs, dogSystem };
}

test('Zappy World catalog prototypes, authentic Electromagnetic science surface conditions & tech triggers', () => {
  const fulgoraPlanet = CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'zappy_world');
  assert.ok(fulgoraPlanet, 'zappy_world planet prototype must exist');
  assert.equal(fulgoraPlanet.status, 'live');
  assert.equal(fulgoraPlanet.magneticField, 99);
  assert.equal(fulgoraPlanet.enemyFactionId ?? null, null);

  assert.equal(CAPYTORIO_FLUID_SPECS.holmium_solution.status, 'live');
  assert.equal(CAPYTORIO_FLUID_SPECS.electrolyte.status, 'live');

  assert.equal(CAPYTORIO_ENTITY_CATALOG.lightning_rod?.status, 'live');
  assert.equal(CAPYTORIO_ENTITY_CATALOG.lightning_collector?.status, 'live');
  assert.equal(CAPYTORIO_ENTITY_CATALOG.electromagnetic_plant?.status, 'live');
  assert.equal(CAPYTORIO_ENTITY_CATALOG.tesla_turret?.status, 'live');

  assert.deepEqual(getCapytorioFootprint('chest', 'lightning_rod', 0), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioFootprint('chest', 'lightning_collector', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('assembler', 'electromagnetic_plant', 0), { width: 4, height: 4 });
  assert.deepEqual(getCapytorioFootprint('chest', 'tesla_turret', 0), { width: 4, height: 4 });

  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'assembler', variantItemId: 'electromagnetic_plant' }), 2.0);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'chest', variantItemId: 'tesla_turret' }), 1.0);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'chest', variantItemId: 'lightning_rod' }), 0);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'chest', variantItemId: 'lightning_collector' }), 0);
  assert.equal(getCapytorioMachineBaseProductivity('electromagnetic_plant'), 0.5);

  const emSci = RECIPE_BY_ID.get('electromagnetic_science_pack');
  assert.ok(emSci, 'electromagnetic_science_pack recipe must exist');
  assert.equal(emSci.status, 'live');
  assert.equal(emSci.requiredTechId, 'electromagnetic_science_pack');
  assert.equal(canMachineCraftRecipe('electromagnetic_plant', emSci), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_3', emSci), false);
  assert.equal(doesRecipeMeetSurfaceConditions(emSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.zappy_world), true);
  assert.equal(doesRecipeMeetSurfaceConditions(emSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world), false);
  assert.equal(doesRecipeMeetSurfaceConditions(emSci, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world), false);

  assert.equal(TECH_BY_ID.get('recycling')?.status, 'live');
  assert.equal(TECH_BY_ID.get('electromagnetic_plant')?.status, 'live');

  // Verify non-circular survival progression: holmium_processing unlocks holmium_solution/holmium_plate
  // before electromagnetic_plant's craft-item(holmium-plate) trigger, and teslagun/tesla_ammo
  // plus Tier-1 modules are craftable in electromagnetic_plant!
  const holmiumSol = RECIPE_BY_ID.get('holmium_solution');
  assert.ok(holmiumSol && holmiumSol.status === 'live', 'holmium_solution must be live');
  assert.equal(
    holmiumSol.requiredTechId,
    'holmium_processing',
    'holmium_solution must unlock under holmium_processing so electromagnetic_plant trigger is never circular'
  );
  const teslaGun = RECIPE_BY_ID.get('teslagun');
  const teslaAmmo = RECIPE_BY_ID.get('tesla_ammo');
  assert.ok(teslaGun && teslaGun.status === 'live', 'teslagun recipe must be live for tesla_turret crafting');
  assert.ok(teslaAmmo && teslaAmmo.status === 'live', 'tesla_ammo recipe must be live');
  assert.equal(canMachineCraftRecipe('electromagnetic_plant', teslaGun), true);
  assert.equal(canMachineCraftRecipe('electromagnetic_plant', teslaAmmo), true);
  for (const modId of ['speed_module', 'efficiency_module', 'productivity_module'] as const) {
    const modRec = RECIPE_BY_ID.get(modId);
    assert.ok(modRec, `${modId} recipe must exist`);
    assert.equal(
      canMachineCraftRecipe('electromagnetic_plant', modRec),
      true,
      `Electromagnetic plant must be able to craft Tier-1 ${modId}`
    );
  }
});

test('Zappy World 12-output scrap-recycling rolls authentic Factorio 2.1 shared_probability intervals', () => {
  const scrapRec = RECIPE_BY_ID.get('scrap_recycling');
  assert.ok(scrapRec, 'scrap_recycling recipe must exist');
  assert.equal(scrapRec.status, 'live');
  assert.equal(scrapRec.solidResults?.length, 12);

  // Sample exact midpoints of all 12 shared_probability intervals plus the 40% empty roll
  const sampleRolls: Array<[number, string | null]> = [
    [0.05, 'iron_gear_wheel'],
    [0.23, 'solid_fuel'],
    [0.30, 'concrete'],
    [0.35, 'ice'],
    [0.40, 'steel_plate'],
    [0.44, 'battery'],
    [0.48, 'stone'],
    [0.51, 'advanced_circuit'],
    [0.54, 'copper_cable'],
    [0.57, 'processing_unit'],
    [0.585, 'low_density_structure'],
    [0.595, 'holmium_ore'],
    [0.75, null],
  ];
  for (const [roll, expectedItem] of sampleRolls) {
    const out = computeRecyclerSalvageOutputs('scrap', 'normal', 0, 'legendary', () => roll);
    if (expectedItem === null) {
      assert.equal(out.length, 0, `Roll ${roll} (>= 0.60) must yield empty scrap salvage`);
    } else {
      assert.equal(out.length, 1, `Roll ${roll} must pick exactly 1 mutually exclusive scrap output`);
      assert.equal(out[0].item, expectedItem, `Roll ${roll} must yield ${expectedItem}`);
    }
  }
});

test('Zappy World nocturnal lightning storms charge Accumulators via Rods/Collectors and non-destructively stun unprotected machines', () => {
  const { engine, zappy_world } = createFulgoraEngine();
  try {
    // 1. Verify 180s day/storm cycle phase boundaries
    zappy_world.setStormTimeSec(45);
    assert.equal(zappy_world.isStormActive(), false);
    zappy_world.setStormTimeSec(ZAPPY_WORLD_STORM_START_SEC + 10);
    assert.equal(zappy_world.isStormActive(), true);
    zappy_world.setStormTimeSec(ZAPPY_WORLD_STORM_CYCLE_SEC + 5);
    assert.equal(zappy_world.isStormActive(), false);

    // 2. Place Lightning rod (15t, 20%) and Lightning collector (25t, 40%) BEFORE placing Accumulators:
    //    striking a protected zone with 0 Accumulators must still protect the zone while reporting 0 MJ stored.
    const rodRes = engine.placeMachine('lightning_rod', 6, 2, 0);
    assert.equal(rodRes.ok, true);
    const colRes = engine.placeMachine('lightning_collector', 12, 12, 0);
    assert.equal(colRes.ok, true);

    const noAccEvt = zappy_world.triggerLightningStrikeAt(engine, 14, 14);
    assert.equal(noAccEvt.protectorVariant, 'lightning_collector');
    assert.equal(noAccEvt.harvestedMj, 0, 'With 0 accumulators, stored harvestedMj must be 0 (never inflated)');
    assert.equal(zappy_world.getTelemetry().totalEnergyHarvestedMj, 0);

    // Now place 2 empty Accumulators (10 MJ total room) and verify exact stored energy + 0 MJ once full
    const acc1 = engine.placeMachine('accumulator', 4, 2, 0);
    const acc2 = engine.placeMachine('accumulator', 8, 2, 0);
    assert.equal(acc1.ok && acc2.ok, true);
    acc1.machine!.accumulatorEnergyMj = 0;
    acc2.machine!.accumulatorEnergyMj = 0;

    assert.equal(zappy_world.isTileLightningProtected(engine, 6 + LIGHTNING_ROD_RADIUS_TILES - 1, 2), true);
    assert.equal(zappy_world.isTileLightningProtected(engine, 12 + LIGHTNING_COLLECTOR_RADIUS_TILES - 1, 12), true);
    assert.equal(zappy_world.isTileLightningProtected(engine, -14, -14), false);

    // Protected strike inside Collector radius stores exactly 10 MJ into the 2 empty 5 MJ Accumulators
    const harvestedEvt = zappy_world.triggerLightningStrikeAt(engine, 14, 14);
    assert.equal(harvestedEvt.protectorVariant, 'lightning_collector');
    assert.equal(harvestedEvt.harvestedMj, 10, 'Collector must report exact 10 MJ stored across 2 empty accumulators');
    assert.equal(acc1.machine!.accumulatorEnergyMj, 5.0, 'First accumulator charged to 5 MJ cap');
    assert.equal(acc2.machine!.accumulatorEnergyMj, 5.0, 'Second accumulator charged to 5 MJ cap');

    // Subsequent strike when both Accumulators are full must store 0 MJ
    const fullAccEvt = zappy_world.triggerLightningStrikeAt(engine, 14, 14);
    assert.equal(fullAccEvt.protectorVariant, 'lightning_collector');
    assert.equal(fullAccEvt.harvestedMj, 0, 'Full accumulator bank must report 0 additional harvestedMj');
    assert.equal(zappy_world.getTelemetry().totalEnergyHarvestedMj, 10);

    // 3. Unprotected strike applies ~2.5s non-destructive overload stun & hero static-fur hop (zero building deletion!)
    const asmRes = engine.placeMachine('assembling_machine_2', -14, -14, 0, 'iron_gear_wheel');
    assert.equal(asmRes.ok, true);
    const asm = asmRes.machine!;
    asm.inputBuffer.iron_plate = 20;
    const machineCountBefore = engine.machines.size;
    const hitEvt = zappy_world.triggerLightningStrikeAt(
      engine,
      -14,
      -14,
      -13 * CAPYTORIO_TILE_SIZE,
      -14 * CAPYTORIO_TILE_SIZE
    );
    assert.equal(hitEvt.protectedByMachineId, null);
    assert.equal(hitEvt.stunnedMachineId, asm.id);
    assert.equal(hitEvt.triggeredHeroHop, true);
    assert.equal(zappy_world.isMachineStunned(asm.id), true);
    assert.ok(zappy_world.getHeroStaticHopSec() > 0.5, 'Hero must do a playful static-fur hop');
    assert.equal(engine.machines.size, machineCountBefore, 'Lightning must NEVER destroy or delete buildings');

    // While stunned, assembler craftProgress stays paused; after 2.6s it clears cleanly
    const progressBefore = asm.craftProgress;
    engine.step(0.1);
    assert.equal(asm.craftProgress, progressBefore, 'Stunned machine must pause production');
    for (let i = 0; i < 30; i++) engine.step(0.1);
    assert.equal(zappy_world.isMachineStunned(asm.id), false, 'Overload stun must recover after ~2.5s');
    assert.equal(zappy_world.getHeroStaticHopSec(), 0, 'Hero static-fur hop timer must settle back to 0');
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Zappy World 4x4 Electromagnetic plant (+50% prod, 5 module slots), Heavy oil pumping & elevated Rail supports over Heavy oil', () => {
  const { engine, railNetwork } = createFulgoraEngine();
  try {
    // 1. 4x4 Electromagnetic plant with 5 module slots & +50% built-in productivity
    const empRes = engine.placeMachine('electromagnetic_plant', 4, 4, 0, 'electronic_circuit');
    assert.equal(empRes.ok, true);
    const emp = empRes.machine!;
    assert.equal(engine.getMachineModuleSlotLimit(emp), 5, 'Electromagnetic plant must have 5 module slots');
    emp.inputBuffer.iron_plate = 20;
    emp.inputBuffer.copper_cable = 60;
    for (let i = 0; i < 160; i++) engine.step(0.1);
    const produced = emp.outputBuffer.electronic_circuit ?? 0;
    assert.ok(produced >= 6, `Expected built-in +50% productivity bonus circuits, got ${produced}`);

    // 2. Zappy World Offshore pump draws heavy_oil from Heavy oil oceans
    const opMachine = {
      id: 801,
      type: 'drill' as const,
      variantItemId: 'offshore_pump',
      gx: 12,
      gz: 12,
      dir: 2 as const,
      fuelTimer: 0,
    };
    engine.fluidNetwork.setSurfacePlanetId('zappy_world');
    engine.fluidNetwork.rebuild([opMachine]);
    engine.fluidNetwork.step(
      0.5,
      [opMachine],
      undefined,
      () => 1.0,
      undefined,
      () => ({ fluidId: 'heavy_oil', temperatureC: 25 })
    );
    const oilSeg = engine.fluidNetwork.getMachineBoxSegment(801, 0);
    assert.ok(oilSeg && oilSeg.fluidId === 'heavy_oil' && oilSeg.amount > 0, 'Offshore pump on Zappy World must pump heavy_oil');

    // 3. Elevated Rail supports can be placed directly over Zappy World Heavy oil oceans
    engine.unlockedTechs.add('elevated_rail');
    const sup = railNetwork.placeSupport(60, 60);
    assert.ok(sup, '3x3 Rail support must place cleanly to bridge Zappy World elevated rail plateaus');
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Zappy World 4x4 Tesla turret chain-lightning slow, Mech armor jetpack hover, enemy-free Zappy World & v7 round-trip', () => {
  const { engine, zappy_world, dogSystem } = createFulgoraEngine();
  try {
    // 1. Zappy World has zero wild Sausage Dogs (enemyFaction = null)
    engine.step(0.1);
    assert.equal(dogSystem.getActiveDogs().length, 0);
    assert.equal(dogSystem.getKennels().length, 0);

    // 2. Mech armor equips a 10x12 grid and activates jetpack hover + belt immunity
    assert.equal(engine.isHeroJetpackHoverActive(), false);
    const equipped = engine.equipArmor('mech_armor');
    assert.equal(equipped, true);
    assert.equal(engine.equipmentEffects.gridWidth, 10);
    assert.equal(engine.equipmentEffects.gridHeight, 12);
    assert.equal(engine.isHeroJetpackHoverActive(), true, 'Mech armor must activate jetpack hover');
    assert.equal(engine.isHeroBeltImmune(), true, 'Mech armor flight thruster must confer belt immunity');

    // 3. 4x4 Tesla turret chains non-lethal electric zaps AND applies electric slow onto active Lava Dogs
    const lava_world = new CapytorioLavaWorldKernel();
    engine.attachVulcanusModule(lava_world);
    const teslaRes = engine.placeMachine('tesla_turret', 6, 6, 0);
    assert.equal(teslaRes.ok, true);
    const dog1 = lava_world.spawnTestLavaMegaDog(engine, 14, 6);
    const dog2 = lava_world.spawnTestLavaMegaDog(engine, 18, 6);
    const seg1Before = dog1.bodySegments;
    const seg2Before = dog2.bodySegments;
    for (let i = 0; i < 6; i++) {
      engine.step(0.1);
    }
    const zaps = zappy_world.drainRecentTeslaZaps();
    assert.equal(zaps.length, 1, 'Tesla turret must zap within 30-tile range');
    assert.equal(zaps[0].fromGx, 7.5, '4x4 Tesla turret center X must be gx + 1.5');
    assert.equal(zaps[0].fromGz, 7.5, '4x4 Tesla turret center Z must be gz + 1.5');
    assert.ok(zaps[0].chainedCount >= 2, `Tesla turret must chain across nearby targets (chained=${zaps[0].chainedCount})`);
    assert.ok(dog1.bodySegments <= seg1Before && dog2.bodySegments <= seg2Before);
    assert.ok((dog1.electricSlowSec ?? 0) > 1.5, 'Primary Tesla target must receive electric slow debuff');
    assert.ok((dog2.electricSlowSec ?? 0) > 1.5, 'Chained Tesla target must receive electric slow debuff');

    // Verify electric slow also triggers on Capys World Meadow Sausage Dogs via applyTurretDamage
    const spawnedCount = dogSystem.spawnTestRaid(0, 0, {
      isTileWater: () => false,
      isTileSolidForDogs: () => false,
    });
    assert.ok(spawnedCount >= 1, 'Capys World test Sausage Dog raid must spawn');
    const nauvisDog = dogSystem.getActiveDogs()[0];
    assert.ok(nauvisDog, 'Capys World test Sausage Dog must be active');
    dogSystem.applyTurretDamage(nauvisDog.id, 10, 'electric', {
      spawnProtectedRecoveryItem: () => true,
    });
    assert.ok((nauvisDog.electricSlowSec ?? 0) >= 1.9, 'Capys World Sausage Dog must receive 2.0s electric slow debuff');

    // 4. Envelope v1 serialization round-trip preserves Zappy World storm clock & telemetry
    zappy_world.setStormTimeSec(123.5);
    zappy_world.triggerLightningStrikeAt(engine, -50, -50);
    const saved = engine.serialize();
    const savedSurface = saved.surfaces[saved.universe.activeSurfaceId];
    assert.ok(savedSurface?.planetExtensions?.zappyWorld, 'Envelope v1 save must include planetExtensions.zappyWorld');
    const restoredFulgora = new CapytorioZappyWorldKernel();
    const restored = new CapytorioFactoryEngine(saved, { zappyWorldKernel: restoredFulgora });
    assert.ok(Math.abs(restoredFulgora.getStormTimeSec() - 123.5) < 0.05);
    assert.equal(restoredFulgora.getTelemetry().totalTeslaZaps, 1);

    // 5. resetToBlankStarterField clears Zappy World kernel state cleanly
    restored.resetToBlankStarterField();
    assert.equal(restoredFulgora.getStormTimeSec(), 0);
    assert.equal(restoredFulgora.getTelemetry().totalTeslaZaps, 0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Zappy World 3D silhouettes conform to exact canonical Factorio 2.1.26 THREE.Box3 footprints', () => {
  const registry = createZappyWorldModelRegistry();
  const mats = makeDummyVariantMaterials();
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xc026d3 });
  const geoCache = new Map<string, THREE.BufferGeometry>();

  const expectedFootprints: Record<string, [number, number]> = {
    lightning_rod: [1, 1],
    lightning_collector: [2, 2],
    electromagnetic_plant: [4, 4],
    tesla_turret: [4, 4],
  };

  for (const variantId of ZAPPY_WORLD_DEDICATED_MODEL_IDS) {
    assert.equal(registry.hasDedicatedModel(variantId), true);
    assert.equal(registry.skipsDefaultPlinth(variantId), true);
    const accentMeshes: THREE.Mesh[] = [];
    const group = buildFulgoraVariantModel(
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

// ============================================================================
// Feature #9 — Planetary Surface Solar Scaling (F9-T1-01..05 & F9-T2-01..05)
// ============================================================================

function setupPlanetSolarTestRig(planetId: CapytorioPlanetId): {
  engine: CapytorioFactoryEngine;
  substationId: number;
  solarPanelGx: number;
  solarPanelGz: number;
} {
  setActiveCapytorioPlanet(planetId);
  const engine = new CapytorioFactoryEngine(null, undefined, { surfaceId: planetId });
  engine.surfaceId = planetId;
  engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[planetId] };
  engine.freeBuildMode = true;
  engine.ufoDockedOnLandingPad = false;
  engine.solarOutput01 = 1.0;
  engine.resetToBlankStarterField();

  // Place substation + solar panel + radar (~0.3 MW load) on dry tiles near origin (safe landing plateau)
  const sub = engine.placeMachine('substation', 0, 0, 0);
  assert.equal(sub.ok, true, `substation on ${planetId}: ${sub.reason}`);
  const panel = engine.placeMachine('solar_panel', 3, 0, 0);
  assert.equal(panel.ok, true, `solar_panel on ${planetId}: ${panel.reason}`);
  const load = engine.placeMachine('radar', -3, 0, 0);
  assert.equal(load.ok, true, `radar load on ${planetId}: ${load.reason}`);
  engine.step(0.1);
  return {
    engine,
    substationId: sub.machine!.powerNetworkId ?? 1,
    solarPanelGx: 3,
    solarPanelGz: 0,
  };
}

test('F9-T1-01: Full-daylight solar parity across all 5 planets (100% / 400% / 50% / 20% / 1%)', () => {
  try {
    const expected: ReadonlyArray<{ planetId: CapytorioPlanetId; mw: number }> = [
      { planetId: 'capys_world', mw: 0.06 },
      { planetId: 'lava_world', mw: 0.24 },
      { planetId: 'swamp_world', mw: 0.03 },
      { planetId: 'zappy_world', mw: 0.012 },
      { planetId: 'penguin_world', mw: 0.0006 },
    ];
    for (const c of expected) {
      const rig = setupPlanetSolarTestRig(c.planetId);
      const snap = rig.engine.electricNetwork.buildNetworkSnapshot(rig.substationId);
      assert.ok(snap, `Electric network snapshot missing on ${c.planetId}`);
      assert.ok(
        Math.abs(snap.solarMaxMw - c.mw) <= 0.001,
        `${c.planetId}: expected solarMaxMw ~${c.mw} MW, got ${snap.solarMaxMw}`
      );
      // Verify 1% Penguin World solar panel reports 'Working' (not 'Idle') in daylight
      const inspect = rig.engine.inspectTileSnapshot(rig.solarPanelGx, rig.solarPanelGz);
      assert.equal(
        inspect.machine?.status,
        'Working',
        `${c.planetId} solar_panel must report Working at midday`
      );
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T1-02: Diurnal dawn/dusk proportional scaling on Lava World (400%) and Swamp World (50%)', () => {
  try {
    const lava = setupPlanetSolarTestRig('lava_world');
    lava.engine.solarOutput01 = 0.5;
    lava.engine.step(0.1);
    const lavaSnap = lava.engine.electricNetwork.buildNetworkSnapshot(lava.substationId)!;
    assert.ok(
      Math.abs(lavaSnap.solarMaxMw - 0.12) <= 0.001,
      `Lava World 50% daylight expected 0.120 MW, got ${lavaSnap.solarMaxMw}`
    );

    const swamp = setupPlanetSolarTestRig('swamp_world');
    swamp.engine.solarOutput01 = 0.5;
    swamp.engine.step(0.1);
    const swampSnap = swamp.engine.electricNetwork.buildNetworkSnapshot(swamp.substationId)!;
    assert.ok(
      Math.abs(swampSnap.solarMaxMw - 0.015) <= 0.001,
      `Swamp World 50% daylight expected 0.015 MW, got ${swampSnap.solarMaxMw}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T1-03: Multi-surface planetary midnight vs orbital constant solar independence', () => {
  let universe: CapytorioUniverseManager | null = null;
  try {
    const spaceEngine = new CapytorioSpacePlatformEngine();
    const orbitalLogistics = new CapytorioOrbitalLogistics();
    const triggerTechs = new CapytorioTriggerTechs();
    setActiveCapytorioPlanet('capys_world');
    const capys = new CapytorioFactoryEngine(null, { spacePlatformEngine: spaceEngine, orbitalLogistics, triggerTechs });
    capys.freeBuildMode = true;
    capys.ufoDockedOnLandingPad = false;
    capys.resetToBlankStarterField();
    capys.placeMachine('substation', 0, 0, 0);
    capys.placeMachine('solar_panel', 3, 0, 0);
    capys.placeMachine('radar', -3, 0, 0);

    universe = new CapytorioUniverseManager(capys, 'capys_world', spaceEngine);

    setActiveCapytorioPlanet('lava_world');
    const lava = new CapytorioFactoryEngine(null, { spacePlatformEngine: spaceEngine, orbitalLogistics, triggerTechs }, { surfaceId: 'lava_world' });
    lava.surfaceId = 'lava_world';
    lava.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    lava.freeBuildMode = true;
    lava.ufoDockedOnLandingPad = false;
    lava.resetToBlankStarterField();
    lava.placeMachine('substation', 0, 0, 0);
    lava.placeMachine('solar_panel', 3, 0, 0);
    lava.placeMachine('radar', -3, 0, 0);
    universe.registerSurface('lava_world', lava, false);

    const created = spaceEngine.createPlatformFromStarterPack(
      'lava_world',
      universe,
      (sid, props) => {
        const eng = new CapytorioFactoryEngine(null, { spacePlatformEngine: spaceEngine, orbitalLogistics, triggerTechs }, { surfaceId: sid });
        eng.surfaceId = sid;
        eng.surfaceProperties = { ...props };
        eng.freeBuildMode = true;
        eng.ufoDockedOnLandingPad = false;
        return eng;
      },
      'Solar Orbit Station'
    );
    const plat = created.engine;
    const platSid = created.snapshot.surfaceId;
    for (let gx = -6; gx >= -9; gx--) {
      for (let gz = -5; gz <= 2; gz++) {
        spaceEngine.placeFoundationTile(platSid, gx, gz);
      }
    }
    assert.equal(plat.placeMachine('solar_panel', -8, -5, 0).ok, true);
    assert.equal(plat.placeMachine('radar', -8, -2, 0).ok, true);

    // Midnight on both planets (solarOutput01 = 0)
    capys.solarOutput01 = 0;
    lava.solarOutput01 = 0;
    for (let i = 0; i < 5; i++) {
      universe.step(0.1);
    }

    assert.equal(capys.powerSupplyMw, 0, 'Capys World solar must be 0 MW at midnight');
    assert.equal(lava.powerSupplyMw, 0, 'Lava World solar must be 0 MW at midnight');
    assert.ok(
      Math.abs(plat.powerSupplyMw - 0.36) <= 0.005,
      `Space platform orbiting Lava World (600%) must sustain constant 0.360 MW, got ${plat.powerSupplyMw}`
    );
  } finally {
    universe?.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T1-04: Legendary quality solar_panel stacks multiplicatively with 400% Lava World solar (0.600 MW)', () => {
  try {
    setActiveCapytorioPlanet('lava_world');
    const engine = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    engine.surfaceId = 'lava_world';
    engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    engine.freeBuildMode = true;
    engine.ufoDockedOnLandingPad = false;
    engine.solarOutput01 = 1.0;
    engine.resetToBlankStarterField();

    const sub = engine.placeMachine('substation', 0, 0, 0);
    const panel = engine.placeMachine('solar_panel', 3, 0, 0, undefined, false, 'legendary');
    assert.equal(sub.ok && panel.ok, true);
    engine.placeMachine('radar', -3, 0, 0);
    engine.placeMachine('beacon', -3, -3, 0);
    engine.placeMachine('beacon', 0, -3, 0);
    engine.step(0.1);

    const snap = engine.electricNetwork.buildNetworkSnapshot(sub.machine!.powerNetworkId ?? 1)!;
    assert.ok(
      Math.abs(snap.solarMaxMw - 0.6) <= 0.002,
      `Legendary solar_panel on 400% Lava World expected 0.600 MW, got ${snap.solarMaxMw}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T1-05: Accumulator charging ratio 20:1 between Lava World (400%) and Zappy World (20%)', () => {
  try {
    const runAccCharge = (planetId: CapytorioPlanetId): number => {
      setActiveCapytorioPlanet(planetId);
      const eng = new CapytorioFactoryEngine(null, undefined, { surfaceId: planetId });
      eng.surfaceId = planetId;
      eng.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[planetId] };
      eng.freeBuildMode = true;
      eng.ufoDockedOnLandingPad = false;
      eng.solarOutput01 = 1.0;
      eng.resetToBlankStarterField();
      assert.equal(eng.placeMachine('substation', 0, 0, 0).ok, true);
      assert.equal(eng.placeMachine('solar_panel', 3, 0, 0).ok, true);
      const acc = eng.placeMachine('accumulator', -3, 0, 0).machine!;
      acc.accumulatorEnergyMj = 0;
      for (let i = 0; i < 100; i++) {
        eng.step(0.1);
      }
      return acc.accumulatorEnergyMj ?? 0;
    };

    const lavaMj = runAccCharge('lava_world');
    const zappyMj = runAccCharge('zappy_world');
    assert.ok(Math.abs(lavaMj - 2.4) <= 0.05, `Lava World 10s charge expected ~2.40 MJ, got ${lavaMj}`);
    assert.ok(Math.abs(zappyMj - 0.12) <= 0.01, `Zappy World 10s charge expected ~0.12 MJ, got ${zappyMj}`);
    assert.ok(
      Math.abs(lavaMj / zappyMj - 20) <= 0.5,
      `Expected ~20:1 charge ratio, got ${(lavaMj / zappyMj).toFixed(2)}:1`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T2-01: Zero daylight yields exact 0 MW even with 10 solar panels on 400% Lava World', () => {
  try {
    setActiveCapytorioPlanet('lava_world');
    const engine = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    engine.surfaceId = 'lava_world';
    engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    engine.freeBuildMode = true;
    engine.ufoDockedOnLandingPad = false;
    engine.solarOutput01 = 0;
    engine.resetToBlankStarterField();

    const sub = engine.placeMachine('substation', 0, 0, 0).machine!;
    let placed = 0;
    for (let x = -6; x <= 6 && placed < 10; x += 3) {
      for (let z = -6; z <= 6 && placed < 10; z += 3) {
        if (x === 0 && z === 0) continue;
        if (engine.placeMachine('solar_panel', x, z, 0).ok) placed++;
      }
    }
    assert.equal(placed, 10);
    engine.step(0.1);

    const snap = engine.electricNetwork.buildNetworkSnapshot(sub.powerNetworkId ?? 1)!;
    assert.equal(snap.solarMaxMw, 0);
    assert.equal(engine.powerSupplyMw, 0);
    assert.equal(Number.isFinite(engine.powerEfficiency), true);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T2-02: 1% Penguin World solar is NOT clamped up to 10% floor via setSurfaceSolarPowerPct', () => {
  let universe: CapytorioUniverseManager | null = null;
  try {
    setActiveCapytorioPlanet('penguin_world');
    const penguin = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'penguin_world' });
    penguin.surfaceId = 'penguin_world';
    penguin.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world };
    penguin.freeBuildMode = true;
    penguin.ufoDockedOnLandingPad = false;
    penguin.solarOutput01 = 1.0;
    penguin.resetToBlankStarterField();

    universe = new CapytorioUniverseManager(penguin, 'penguin_world');
    universe.setSurfaceSolarPowerPct('penguin_world', 1);
    assert.equal(
      universe.getSurfaceProperties('penguin_world').solarPowerOnSurfacePct,
      1,
      'setSurfaceSolarPowerPct must allow 1% floor (not clamp up to 10%)'
    );

    const sub = penguin.placeMachine('substation', 0, 0, 0).machine!;
    let placed = 0;
    for (let x = -6; x <= 6 && placed < 10; x += 3) {
      for (let z = -6; z <= 6 && placed < 10; z += 3) {
        if (x === 0 && z === 0) continue;
        if (penguin.placeMachine('solar_panel', x, z, 0).ok) placed++;
      }
    }
    assert.equal(placed, 10);
    penguin.placeMachine('radar', -6, 6, 0);
    universe.step(0.1);

    const snap = penguin.electricNetwork.buildNetworkSnapshot(sub.powerNetworkId ?? 1)!;
    assert.ok(
      Math.abs(snap.solarMaxMw - 0.006) <= 0.001 && snap.solarMaxMw < 0.01,
      `10 solar panels at 1% Penguin World expected ~0.006 MW (< 0.01 MW), got ${snap.solarMaxMw}`
    );
  } finally {
    universe?.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T2-03: registerSurface and surface switching preserve 400% Lava World vs 100% Capys World', () => {
  let universe: CapytorioUniverseManager | null = null;
  try {
    setActiveCapytorioPlanet('capys_world');
    const capys = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'capys_world' });
    capys.freeBuildMode = true;
    capys.ufoDockedOnLandingPad = false;
    capys.solarOutput01 = 1.0;
    capys.resetToBlankStarterField();
    const capysSub = capys.placeMachine('substation', 0, 0, 0).machine!;
    capys.placeMachine('solar_panel', 3, 0, 0);
    capys.placeMachine('radar', -3, 0, 0);

    universe = new CapytorioUniverseManager(capys, 'capys_world');

    setActiveCapytorioPlanet('lava_world');
    const lava = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    lava.surfaceId = 'lava_world';
    lava.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    lava.freeBuildMode = true;
    lava.ufoDockedOnLandingPad = false;
    lava.solarOutput01 = 1.0;
    lava.resetToBlankStarterField();
    const lavaSub = lava.placeMachine('substation', 0, 0, 0).machine!;
    lava.placeMachine('solar_panel', 3, 0, 0);
    lava.placeMachine('radar', -3, 0, 0);

    universe.registerSurface('lava_world', lava, true);
    universe.step(0.2);
    universe.switchActiveSurface('capys_world');
    universe.step(0.2);
    universe.switchActiveSurface('lava_world');
    universe.step(0.2);

    const lavaSnap = lava.electricNetwork.buildNetworkSnapshot(lavaSub.powerNetworkId ?? 1)!;
    const capysSnap = capys.electricNetwork.buildNetworkSnapshot(capysSub.powerNetworkId ?? 1)!;
    assert.ok(Math.abs(lavaSnap.solarMaxMw - 0.24) <= 0.001, `Lava stayed ${lavaSnap.solarMaxMw}`);
    assert.ok(Math.abs(capysSnap.solarMaxMw - 0.06) <= 0.001, `Capys stayed ${capysSnap.solarMaxMw}`);
  } finally {
    universe?.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T2-04: Malformed solarOutput01 inputs (-5, NaN, 999) clamp safely with zero NaN/Infinity', () => {
  try {
    const rig = setupPlanetSolarTestRig('lava_world');

    for (const bad of [-5, Number.NaN, 999]) {
      rig.engine.solarOutput01 = bad;
      rig.engine.step(0.1);
      const snap = rig.engine.electricNetwork.buildNetworkSnapshot(rig.substationId)!;
      assert.equal(Number.isFinite(snap.solarMaxMw), true, `solarMaxMw finite for input ${bad}`);
      assert.equal(Number.isFinite(rig.engine.powerEfficiency), true);
      assert.ok(rig.engine.powerEfficiency >= 0 && rig.engine.powerEfficiency <= 1);
      if (bad === -5 || Number.isNaN(bad)) {
        assert.equal(snap.solarMaxMw, 0, `input ${bad} must clamp to 0 MW`);
      } else {
        // 999 clamps daylight01 to 1.0 -> 1.0 * 4.0 = 4.0x = 0.240 MW (strictly <= 10x ceiling = 0.6 MW)
        assert.ok(snap.solarMaxMw > 0 && snap.solarMaxMw <= 0.601, `input 999 clamped to ${snap.solarMaxMw}`);
      }
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T2-05: Save / hydrate universe preserves 400% Lava World and 1% Penguin World solar multipliers', () => {
  let u1: CapytorioUniverseManager | null = null;
  let u2: CapytorioUniverseManager | null = null;
  try {
    setActiveCapytorioPlanet('lava_world');
    const lava = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    lava.surfaceId = 'lava_world';
    lava.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    lava.freeBuildMode = true;
    lava.ufoDockedOnLandingPad = false;
    lava.solarOutput01 = 1.0;
    lava.resetToBlankStarterField();
    lava.placeMachine('substation', 0, 0, 0);
    lava.placeMachine('solar_panel', 3, 0, 0);
    lava.placeMachine('radar', -3, 0, 0);

    u1 = new CapytorioUniverseManager(lava, 'lava_world');

    setActiveCapytorioPlanet('penguin_world');
    const penguin = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'penguin_world' });
    penguin.surfaceId = 'penguin_world';
    penguin.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world };
    penguin.freeBuildMode = true;
    penguin.ufoDockedOnLandingPad = false;
    penguin.solarOutput01 = 1.0;
    penguin.resetToBlankStarterField();
    penguin.placeMachine('substation', 0, 0, 0);
    penguin.placeMachine('solar_panel', 3, 0, 0);
    penguin.placeMachine('radar', -3, 0, 0);
    u1.registerSurface('penguin_world', penguin, false);

    const saved = u1.serializeUniverse();
    const sanitized = sanitizeCapytorioState(JSON.parse(JSON.stringify(saved)))!;

    setActiveCapytorioPlanet('capys_world');
    const bootEngine = new CapytorioFactoryEngine();
    u2 = new CapytorioUniverseManager(bootEngine, 'capys_world');
    u2.hydrateUniverse(sanitized, (sid, props) => {
      const eng = new CapytorioFactoryEngine(null, undefined, { surfaceId: sid });
      eng.surfaceId = sid;
      eng.surfaceProperties = { ...props };
      eng.freeBuildMode = true;
      eng.ufoDockedOnLandingPad = false;
      return eng;
    });

    const restoredLava = u2.getSurfaceEngine('lava_world')!;
    const restoredPenguin = u2.getSurfaceEngine('penguin_world')!;
    assert.ok(restoredLava && restoredPenguin);
    restoredLava.ufoDockedOnLandingPad = false;
    restoredPenguin.ufoDockedOnLandingPad = false;
    restoredLava.solarOutput01 = 1.0;
    restoredPenguin.solarOutput01 = 1.0;
    restoredLava.step(0.1);
    restoredPenguin.step(0.1);

    const lavaSub = restoredLava.getMachineAt(0, 0)!;
    const pengSub = restoredPenguin.getMachineAt(0, 0)!;
    const lavaSnap = restoredLava.electricNetwork.buildNetworkSnapshot(lavaSub.powerNetworkId ?? 1)!;
    const pengSnap = restoredPenguin.electricNetwork.buildNetworkSnapshot(pengSub.powerNetworkId ?? 1)!;
    assert.ok(Math.abs(lavaSnap.solarMaxMw - 0.24) <= 0.001, `Restored Lava solarMaxMw=${lavaSnap.solarMaxMw}`);
    assert.ok(Math.abs(pengSnap.solarMaxMw - 0.0006) <= 0.0002, `Restored Penguin solarMaxMw=${pengSnap.solarMaxMw}`);
  } finally {
    u1?.dispose();
    u2?.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F9-T2-06: Personal equipment solar_panel_equipment stays scaled at 1% on Penguin World and 400% on Lava World across equipArmor, copySharedPlayerStateFrom, and hydrate', () => {
  try {
    // 1. Capys World baseline (100% solar -> 30 kW per solar_panel_equipment)
    setActiveCapytorioPlanet('capys_world');
    const capys = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'capys_world' });
    capys.freeBuildMode = true;
    capys.solarOutput01 = 1.0;
    capys.resetToBlankStarterField();
    assert.equal(capys.equipArmor('power_armor_mk2'), true);
    assert.equal(capys.installEquipmentModule('solar_panel_equipment', 0, 0), true);
    assert.ok(
      Math.abs(capys.equipmentEffects.powerGenKw - 30) <= 0.05,
      `Capys World solar_panel_equipment expected ~30 kW, got ${capys.equipmentEffects.powerGenKw}`
    );

    // 2. Penguin World (1% solar -> 0.3 kW, NEVER 30 kW) across install, equipArmor, copySharedPlayerStateFrom, and hydrate
    setActiveCapytorioPlanet('penguin_world');
    const penguin = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'penguin_world' });
    penguin.surfaceId = 'penguin_world';
    penguin.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world };
    penguin.freeBuildMode = true;
    penguin.solarOutput01 = 1.0;
    penguin.resetToBlankStarterField();

    assert.equal(penguin.equipArmor('power_armor_mk2'), true);
    assert.equal(penguin.installEquipmentModule('solar_panel_equipment', 0, 0), true);
    assert.ok(
      Math.abs(penguin.equipmentEffects.powerGenKw - 0.3) <= 0.01,
      `Penguin World after install expected ~0.3 kW, got ${penguin.equipmentEffects.powerGenKw}`
    );

    assert.equal(penguin.equipArmor('mech_armor'), true);
    assert.ok(
      Math.abs(penguin.equipmentEffects.powerGenKw - 0.3) <= 0.01,
      `Penguin World after equipArmor('mech_armor') expected ~0.3 kW, got ${penguin.equipmentEffects.powerGenKw}`
    );

    penguin.copySharedPlayerStateFrom(capys);
    assert.ok(
      Math.abs(penguin.equipmentEffects.powerGenKw - 0.3) <= 0.01,
      `Penguin World after copySharedPlayerStateFrom expected ~0.3 kW, got ${penguin.equipmentEffects.powerGenKw}`
    );

    const savedPenguin = sanitizeCapytorioState(JSON.parse(JSON.stringify(penguin.serialize())))!;
    const freshPenguin = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'penguin_world' });
    freshPenguin.surfaceId = 'penguin_world';
    freshPenguin.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world };
    freshPenguin.solarOutput01 = 1.0;
    freshPenguin.hydrate(savedPenguin);
    assert.ok(
      Math.abs(freshPenguin.equipmentEffects.powerGenKw - 0.3) <= 0.01,
      `Penguin World immediately after hydrate expected ~0.3 kW, got ${freshPenguin.equipmentEffects.powerGenKw}`
    );

    // 3. Lava World (400% solar -> 120 kW) across install, equipArmor, copySharedPlayerStateFrom, and hydrate
    setActiveCapytorioPlanet('lava_world');
    const lava = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    lava.surfaceId = 'lava_world';
    lava.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    lava.freeBuildMode = true;
    lava.solarOutput01 = 1.0;
    lava.resetToBlankStarterField();

    assert.equal(lava.equipArmor('power_armor_mk2'), true);
    assert.equal(lava.installEquipmentModule('solar_panel_equipment', 0, 0), true);
    assert.ok(
      Math.abs(lava.equipmentEffects.powerGenKw - 120) <= 0.1,
      `Lava World after install expected ~120 kW, got ${lava.equipmentEffects.powerGenKw}`
    );

    assert.equal(lava.equipArmor('mech_armor'), true);
    assert.ok(
      Math.abs(lava.equipmentEffects.powerGenKw - 120) <= 0.1,
      `Lava World after equipArmor('mech_armor') expected ~120 kW, got ${lava.equipmentEffects.powerGenKw}`
    );

    lava.copySharedPlayerStateFrom(capys);
    assert.ok(
      Math.abs(lava.equipmentEffects.powerGenKw - 120) <= 0.1,
      `Lava World after copySharedPlayerStateFrom expected ~120 kW, got ${lava.equipmentEffects.powerGenKw}`
    );

    const savedLava = sanitizeCapytorioState(JSON.parse(JSON.stringify(lava.serialize())))!;
    const freshLava = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    freshLava.surfaceId = 'lava_world';
    freshLava.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    freshLava.solarOutput01 = 1.0;
    freshLava.hydrate(savedLava);
    assert.ok(
      Math.abs(freshLava.equipmentEffects.powerGenKw - 120) <= 0.1,
      `Lava World immediately after hydrate expected ~120 kW, got ${freshLava.equipmentEffects.powerGenKw}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});
