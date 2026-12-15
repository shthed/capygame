import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  CAPYTORIO_ALL_TECHS,
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_PLANET_CATALOG,
  CAPYTORIO_RECIPES,
  CAPYTORIO_ROCKET_LIFT_WEIGHT_GRAMS,
  CAPYTORIO_TECHS,
  CAPYTORIO_WORLD_ORIGIN_X,
  RECIPE_BY_ID,
  TECH_BY_ID,
  doesRecipeMeetSurfaceConditions,
  getCapytorioBaseFootprint,
  getCapytorioFootprint,
  getCapytorioItemRocketCapacity,
  getCapytorioItemWeightGrams,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioMachinePowerSupplyMw,
  type CapytorioTechSpec,
} from '../core/CapytorioData';
import {
  CapytorioFactoryEngine,
  capytorioMachineCenterWorldX,
  capytorioMachineCenterWorldZ,
  isCapytorioWaterTerrain,
  sampleCapytorioTerrain,
  sanitizeCapytorioState,
  type CapytorioStepCallbacks,
} from './CapytorioFactoryEngine';
import { CapytorioUniverseManager } from './CapytorioUniverseManager';
import {
  CapytorioBackgroundSimBridge,
  type CapytorioBgWorkerLike,
} from './CapytorioBackgroundSimBridge';
import type {
  CapytorioBgSimInboundMessage,
  CapytorioBgSimOutboundMessage,
} from '../workers/capytorioBackgroundSim.worker';
import {
  CapytorioSpacePlatformEngine,
  MAX_ASTEROID_CHUNKS,
  MAX_SPACE_SCHEDULE_STOPS,
} from '../space/CapytorioSpacePlatformEngine';
import type { CapytorioSpaceRouteStop } from '../space/CapytorioSpaceContracts';
import { CapytorioOrbitalLogistics, CAPYTORIO_ROCKET_PARTS_REQUIRED } from '../space/CapytorioOrbitalLogistics';
import { CapytorioTriggerTechs, formatCapytorioResearchTrigger } from '../core/CapytorioTriggerTechs';
import { CapytorioSpacePlatformRenderer } from '../space/CapytorioSpacePlatformRenderer';
import { CapytorioPlayController } from './CapytorioPlayController';
import { sanitizeCapytorioStateShallow } from '../CapytorioStateGuard';
import {
  getActiveCapytorioPlanet,
  resetActiveCapytorioMapGenToDefault,
  setActiveCapytorioPlanet,
} from '../mapgen/CapytorioTerrainGen';
import {
  DEFAULT_CAPYTORIO_SURFACE_PROPERTIES,
  type CapytorioSurfaceId,
  type CapytorioSurfaceProperties,
} from './CapytorioSurfaceState';

function createSpaceHarness() {
  const spaceEngine = new CapytorioSpacePlatformEngine();
  const orbitalLogistics = new CapytorioOrbitalLogistics();
  const triggerTechs = new CapytorioTriggerTechs();
  const createSurfaceEngine = (
    sid: CapytorioSurfaceId,
    props: CapytorioSurfaceProperties
  ): CapytorioFactoryEngine => {
    const eng = new CapytorioFactoryEngine(null, {
      spacePlatformEngine: spaceEngine,
      orbitalLogistics,
      triggerTechs,
    });
    eng.surfaceId = sid;
    eng.surfaceProperties = props;
    eng.freeBuildMode = true;
    return eng;
  };
  const capys_world = new CapytorioFactoryEngine(null, {
    spacePlatformEngine: spaceEngine,
    orbitalLogistics,
    triggerTechs,
  });
  capys_world.resetToBlankStarterField();
  capys_world.freeBuildMode = true;
  const universe = new CapytorioUniverseManager(capys_world, 'capys_world', spaceEngine);
  return { spaceEngine, orbitalLogistics, triggerTechs, capys_world, universe, createSurfaceEngine };
}

function findDryRect(
  engine: CapytorioFactoryEngine,
  width: number,
  height: number,
  startX = 8,
  startZ = 8
): { gx: number; gz: number } {
  for (let gx = startX; gx <= startX + 80; gx += 2) {
    for (let gz = startZ; gz <= startZ + 80; gz += 2) {
      if (engine.canFootprintFit(gx, gz, width, height)) {
        return { gx, gz };
      }
    }
  }
  throw new Error(`Could not find dry ${width}x${height} rectangle`);
}

test('M3 Catalog Parity: promoted live entities, items, fluids, space-platform, recipes & techs', () => {
  const liveEntities = [
    'crusher',
    'cargo_landing_pad',
    'cargo_bay',
    'landing_pad_unloading_bay',
    'space_platform_hub',
    'asteroid_collector',
    'thruster',
  ];
  for (const id of liveEntities) {
    assert.equal(CAPYTORIO_ENTITY_CATALOG[id]?.status, 'live', `Entity ${id} must be live`);
  }

  const liveItems = [
    'ice',
    'carbon',
    'metallic_asteroid_chunk',
    'carbonic_asteroid_chunk',
    'oxide_asteroid_chunk',
    'space_platform_foundation',
    'space_platform_starter_pack',
  ];
  for (const id of liveItems) {
    assert.equal(CAPYTORIO_ITEM_CATALOG[id]?.status, 'live', `Item ${id} must be live`);
  }

  assert.equal(CAPYTORIO_FLUID_SPECS.thruster_fuel.status, 'live');
  assert.equal(CAPYTORIO_FLUID_SPECS.thruster_oxidizer.status, 'live');
  assert.equal(CAPYTORIO_PLANET_CATALOG.find((p) => p.id === 'space_platform')?.status, 'live');

  const orbitalWhiteSci = RECIPE_BY_ID.get('space_science_pack_orbital');
  assert.ok(orbitalWhiteSci, 'space_science_pack_orbital must be live');
  assert.equal(orbitalWhiteSci.requiredTechId, 'space_platform');
  assert.deepEqual(orbitalWhiteSci.surfaceConditions, [{ property: 'gravity', min: 0, max: 0 }]);

  // Verify footprints & power demands
  assert.deepEqual(getCapytorioBaseFootprint('assembler', 'rocket_silo'), { width: 9, height: 9 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'cargo_landing_pad'), { width: 8, height: 8 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'cargo_bay'), { width: 4, height: 4 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'landing_pad_unloading_bay'), { width: 4, height: 5 });
  assert.deepEqual(getCapytorioFootprint('chest', 'landing_pad_unloading_bay', 1), { width: 5, height: 4 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'space_platform_hub'), { width: 8, height: 8 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'asteroid_collector'), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioBaseFootprint('assembler', 'crusher'), { width: 2, height: 3 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'thruster'), { width: 4, height: 5 });

  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'assembler', variantItemId: 'rocket_silo' }), 4.0);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'chest', variantItemId: 'asteroid_collector' }), 0.06);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'assembler', variantItemId: 'crusher' }), 0.54);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'chest', variantItemId: 'thruster' }), 0);

  // Verify live tech promotions (all 5 planets live after Milestone 4 PR 4)
  assert.ok(TECH_BY_ID.has('space_platform'));
  assert.ok(TECH_BY_ID.has('space_platform_thruster'));
  assert.ok(TECH_BY_ID.has('planet_discovery_lava_world'));
  assert.ok(TECH_BY_ID.has('planet_discovery_zappy_world'));
  assert.ok(TECH_BY_ID.has('planet_discovery_swamp_world'));
  assert.equal(TECH_BY_ID.has('planet_discovery_penguin_world'), true);
  assert.ok(CAPYTORIO_RECIPES.length >= 183);
  assert.ok(CAPYTORIO_TECHS.length >= 52);
});

test('Feature #9: 9x9 Rocket Silo 50-part cycle, 1,000 kg payload cap, Starter Pack founding & cargo launch', () => {
  const { spaceEngine, orbitalLogistics, capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  capys_world.unlockedTechs.add('rocket_silo');
  capys_world.unlockedTechs.add('space_science_pack');
  capys_world.unlockedTechs.add('space_platform');

  const spot = findDryRect(capys_world, 9, 9, 10, 10);
  const placed = capys_world.placeMachine('rocket_silo', spot.gx, spot.gz, 0, 'rocket_part');
  assert.equal(placed.ok, true, `Expected 9x9 rocket_silo placement to succeed: ${placed.reason}`);
  const silo = placed.machine!;
  assert.equal(capys_world.getMachineModuleSlotLimit(silo), 4);

  // Strict 1,000,000 g (1,000 kg) payload weight enforcement
  assert.equal(getCapytorioItemWeightGrams('space_platform_starter_pack'), 1_000_000);
  assert.equal(getCapytorioItemRocketCapacity('space_platform_starter_pack'), 1);
  assert.equal(getCapytorioItemWeightGrams('water'), 0);

  // Reject invalid counts & fluids
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', 0).ok, false);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', -5).ok, false);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', Number.NaN).ok, false);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'water', 10).ok, false);

  // Reject payload > 1,000 kg (iron_plate = 1,000 g => 1,001 plates = 1,001,000 g > 1,000,000 g)
  const overRes = orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', 1001);
  assert.equal(overRes.ok, false, 'Must reject cargo exceeding 1,000,000 g');
  assert.equal(orbitalLogistics.computePayloadWeightGrams(silo.siloState!.cargoInventory), 0);

  // Load 1 Space platform starter pack (exactly 1,000,000 g) and reject any additional item
  const packLoad = orbitalLogistics.loadItemIntoSiloCargo(silo, 'space_platform_starter_pack', 1);
  assert.equal(packLoad.ok, true);
  assert.equal(packLoad.totalWeightGrams, CAPYTORIO_ROCKET_LIFT_WEIGHT_GRAMS);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', 1).ok, false);

  // Cannot launch before 50 rocket parts are built
  assert.equal(silo.siloState!.phase, 'building');
  const earlyLaunch = orbitalLogistics.launchSilo(capys_world, silo, spaceEngine, universe, createSurfaceEngine);
  assert.equal(earlyLaunch.ok, false);

  // Assemble all 50 rocket parts via crafting completion hook
  orbitalLogistics.onSiloRocketPartCrafted(silo, 49);
  assert.equal(silo.siloState!.phase, 'building');
  orbitalLogistics.onSiloRocketPartCrafted(silo, 5);
  assert.equal(silo.siloState!.rocketPartsBuilt, CAPYTORIO_ROCKET_PARTS_REQUIRED);
  assert.equal(silo.siloState!.phase, 'ready');

  // Launch Starter Pack -> spawns space_platform_1 with 10x10 foundation + 8x8 hub & unlocks space_platform_thruster trigger tech!
  const founded = orbitalLogistics.launchSilo(capys_world, silo, spaceEngine, universe, createSurfaceEngine);
  assert.equal(founded.ok, true, `Expected starter pack launch to succeed: ${founded.reason}`);
  assert.equal(founded.foundedPlatformId, 'space_platform_1');
  assert.equal(silo.siloState!.phase, 'launching');
  assert.equal(silo.siloState!.rocketPartsBuilt, 0);
  assert.equal(capys_world.getRocketLaunches(), 1);
  assert.ok(
    capys_world.unlockedTechs.has('space_platform'),
    'Founding a Space Platform must trigger create-space-platform on space_platform_hub and unlock space_platform'
  );

  // Advance launch -> resetting -> building cycle cleanly
  for (let i = 0; i < 30; i++) orbitalLogistics.stepSiloTimers(capys_world, 0.25);
  assert.equal(silo.siloState!.phase, 'building');

  // Rebuild 50 parts & test auto-fulfill orbital request delivery to orbiting space_platform_1
  orbitalLogistics.onSiloRocketPartCrafted(silo, 50);
  assert.equal(silo.siloState!.phase, 'ready');
  spaceEngine.setPlatformOrbitalRequests('space_platform_1', [{ itemId: 'steel_plate', minCount: 50 }]);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'steel_plate', 50).ok, true);
  silo.siloState!.autoFulfillRequests = true;

  universe.step(0.1);
  const platEngine = universe.getSurfaceEngine('space_platform_1')!;
  const hub = platEngine.getMachineAt(-4, -4)!;
  assert.equal(hub.variantItemId, 'space_platform_hub');
  assert.equal(hub.outputBuffer.steel_plate, 50, 'Auto-fulfill silo launch must deliver requested steel_plate to orbiting hub');
});

test('Feature #10: Cargo landing pad (8x8), Cargo bay (4x4), Unloading bay (4x5/5x4) BFS cluster, inserter belt extraction & drop-pods', () => {
  const { spaceEngine, orbitalLogistics, capys_world, universe, createSurfaceEngine } = createSpaceHarness();

  // Create orbiting platform and stock its hub with space_science_pack
  const { engine: platEngine } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine
  );
  const hub = platEngine.getMachineAt(-4, -4)!;
  hub.outputBuffer.space_science_pack = 120;

  // Place 8x8 Cargo landing pad on Capys World
  const spot = findDryRect(capys_world, 20, 14, 12, 12);
  const padRes = capys_world.placeMachine('cargo_landing_pad', spot.gx, spot.gz, 0);
  assert.equal(padRes.ok, true, `Expected cargo_landing_pad placement: ${padRes.reason}`);
  const pad = padRes.machine!;

  // Bare Cargo landing pad has 3 drop-pod hatches (3 + 2*0 = 3)
  const bareCluster = orbitalLogistics.resolveCargoClusterForMachine(capys_world, pad);
  assert.ok(bareCluster);
  assert.equal(bareCluster.totalSlots, 80);
  assert.equal(bareCluster.maxDropPods, 3);

  // Enforce max 1 Cargo landing pad per planetary surface
  const secondPad = capys_world.placeMachine('cargo_landing_pad', spot.gx + 10, spot.gz, 0);
  assert.equal(secondPad.ok, false, 'Only 1 Cargo landing pad allowed per planetary surface');

  // Attach 4x4 Cargo bay orthogonally East of the 8x8 pad (gx + 8, gz) => 3 + 2*1 = 5 drop pods
  const bayRes = capys_world.placeMachine('cargo_bay', spot.gx + 8, spot.gz, 0);
  assert.equal(bayRes.ok, true, `Expected cargo_bay placement: ${bayRes.reason}`);
  const bay = bayRes.machine!;
  const oneBayCluster = orbitalLogistics.resolveCargoClusterForMachine(capys_world, pad);
  assert.ok(oneBayCluster);
  assert.equal(oneBayCluster.totalSlots, 100);
  assert.equal(oneBayCluster.maxDropPods, 5);

  // Chain a 4x5 Landing pad unloading bay orthogonally East of the Cargo bay (gx + 12, gz)
  const unloadRes = capys_world.placeMachine('landing_pad_unloading_bay', spot.gx + 12, spot.gz, 0);
  assert.equal(unloadRes.ok, true, `Expected landing_pad_unloading_bay placement: ${unloadRes.reason}`);
  const unloadBay = unloadRes.machine!;

  // Verify BFS shared cluster slot capacity (80 + 20 + 20 = 120) & drop-pod hatches (3 + 2*2 = 7)
  const cluster = orbitalLogistics.resolveCargoClusterForMachine(capys_world, unloadBay);
  assert.ok(cluster);
  assert.equal(cluster.anchorMachineId, pad.id);
  assert.equal(cluster.totalSlots, 120);
  assert.equal(cluster.maxDropPods, 7);
  assert.equal(cluster.attachedCargoBayCount, 1);
  assert.equal(cluster.attachedUnloadingBayCount, 1);
  assert.equal(orbitalLogistics.resolveLinkedStorageAnchor(capys_world, bay)?.id, pad.id);
  assert.equal(orbitalLogistics.resolveLinkedStorageAnchor(capys_world, unloadBay)?.id, pad.id);

  // Request space_science_pack on the Cargo landing pad and step universe so orbital drop-pods deliver!
  pad.orbitalRequests = [{ itemId: 'space_science_pack', minCount: 80 }];
  for (let i = 0; i < 15; i++) {
    universe.step(0.2);
  }
  assert.equal(pad.outputBuffer.space_science_pack, 80, 'Orbital drop-pods must deliver requested space_science_pack');
  assert.equal(hub.outputBuffer.space_science_pack, 40, 'Hub stock must decrement by delivered drop-pod amount');

  // Place a burner_inserter pulling from the unloading bay (gx+15, gz+1) onto an East belt (gx+17, gz+1)
  const insRes = capys_world.placeMachine('burner_inserter', spot.gx + 16, spot.gz + 1, 1);
  assert.equal(insRes.ok, true, `Expected inserter beside unloading bay: ${insRes.reason}`);
  insRes.machine!.fuelTimer = 30;
  const beltRes = capys_world.placeMachine('transport_belt', spot.gx + 17, spot.gz + 1, 1);
  assert.equal(beltRes.ok, true);

  for (let i = 0; i < 40; i++) {
    capys_world.step(0.1);
  }
  assert.ok(
    (pad.outputBuffer.space_science_pack ?? 0) < 80,
    'Inserter adjacent to landing_pad_unloading_bay must extract directly from linked Cargo landing pad storage'
  );
  assert.ok(
    beltRes.machine!.beltItems.some((b) => b.item === 'space_science_pack'),
    'Extracted orbital science must be placed onto the factory transport belt'
  );
});

test('Feature #11: Space Platform foundation adjacency, vacuum rules, 300%/600% solar, SoA asteroids, Crusher, orbital white science & dual-propellant Thruster transit', () => {
  const { spaceEngine, capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  capys_world.unlockedTechs.add('space_platform');
  capys_world.unlockedTechs.add('space_platform_thruster');
  capys_world.unlockedTechs.add('planet_discovery_lava_world');

  const { snapshot, engine: platEngine } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine,
    'Capy Orbital Express'
  );
  platEngine.unlockedTechs.add('space_platform');
  platEngine.unlockedTechs.add('space_platform_thruster');
  platEngine.unlockedTechs.add('planet_discovery_lava_world');

  // 1. Seeded 10x10 foundation + 8x8 hub + zero gravity + 300% Capys World solar
  assert.equal(snapshot.foundationCount, 100);
  assert.equal(snapshot.solarPowerPct, 300);
  assert.equal(platEngine.surfaceProperties.gravityMps2, 0);
  assert.equal(platEngine.surfaceProperties.pressureHpa, 0);
  assert.equal(platEngine.solarOutput01, 3.0);

  // Verify 300% Capys World orbital solar (180 kW/panel) and 600% Lava World orbital solar (360 kW/panel)
  assert.ok(
    Math.abs(getCapytorioMachinePowerSupplyMw({ type: 'generator', variantItemId: 'solar_panel' }, 1.0, 3.0) - 0.18) < 1e-6
  );
  assert.ok(
    Math.abs(getCapytorioMachinePowerSupplyMw({ type: 'generator', variantItemId: 'solar_panel' }, 1.0, 6.0) - 0.36) < 1e-6
  );

  // 2. Foundation adjacency enforcement
  assert.equal(spaceEngine.placeFoundationTile(snapshot.surfaceId, 20, 20), false, 'Disconnected foundation must fail');
  assert.equal(spaceEngine.placeFoundationTile(snapshot.surfaceId, 5, 0), true, 'Orthogonally adjacent foundation must succeed');

  // Expand foundation deck East (gx: 5..15, gz: -5..10) so we can place solar panels, collector, crusher, assembler & twin thrusters
  for (let gx = 5; gx <= 15; gx++) {
    for (let gz = -5; gz <= 10; gz++) {
      spaceEngine.placeFoundationTile(snapshot.surfaceId, gx, gz);
    }
  }
  for (let gx = -5; gx <= 4; gx++) {
    for (let gz = 5; gz <= 10; gz++) {
      spaceEngine.placeFoundationTile(snapshot.surfaceId, gx, gz);
    }
  }

  // 3. Zero-gravity / vacuum forbidden building checks + foundation-required check
  assert.equal(platEngine.placeMachine('burner_mining_drill', 6, -4).ok, false);
  assert.equal(platEngine.placeMachine('offshore_pump', 6, -4).ok, false);
  assert.equal(platEngine.placeMachine('rocket_silo', 6, -4).ok, false);
  assert.equal(platEngine.placeMachine('cargo_landing_pad', 6, -4).ok, false);
  assert.equal(platEngine.placeMachine('stone_furnace', 6, -4).ok, false);
  assert.equal(platEngine.placeMachine('solar_panel', 40, 40).ok, false, 'Cannot build in empty space without foundation');

  // 4. surfaceConditions enforcement: space_science_pack_orbital (gravity == 0)
  const orbSci = RECIPE_BY_ID.get('space_science_pack_orbital')!;
  assert.equal(doesRecipeMeetSurfaceConditions(orbSci, capys_world.surfaceProperties), false);
  assert.equal(doesRecipeMeetSurfaceConditions(orbSci, platEngine.surfaceProperties), true);
  const nauvisAsmSpot = findDryRect(capys_world, 3, 3, 2, 2);
  const nauvisAsm = capys_world.placeMachine('assembling_machine_2', nauvisAsmSpot.gx, nauvisAsmSpot.gz, 0);
  assert.equal(nauvisAsm.ok, true);
  assert.equal(
    capys_world.setAssemblerRecipeAt(nauvisAsmSpot.gx, nauvisAsmSpot.gz, 'space_science_pack_orbital'),
    false,
    'Capys World assembler must reject zero-gravity orbital white science recipe'
  );

  // Place conductive-hull solar panels (6 * 180 kW = 1.08 MW, zero poles needed!)
  for (let i = 0; i < 6; i++) {
    const sx = 5 + (i % 3) * 3;
    const sz = -5 + Math.floor(i / 3) * 3;
    assert.equal(platEngine.placeMachine('solar_panel', sx, sz, 0).ok, true);
  }
  const platAsm = platEngine.placeMachine('assembling_machine_2', 5, 1, 0, 'space_science_pack_orbital');
  assert.equal(platAsm.ok, true, `Space Platform assembler must accept space_science_pack_orbital: ${platAsm.reason}`);
  assert.equal(platAsm.machine!.recipeId, 'space_science_pack_orbital');
  platAsm.machine!.inputBuffer = { carbon: 2, ice: 2, iron_plate: 4 };

  // Place Crusher (2x3, 540 kW) & Asteroid collector (3x3, 60 kW)
  const crusherRes = platEngine.placeMachine('crusher', 8, 1, 0, 'metallic_asteroid_crushing');
  assert.equal(crusherRes.ok, true, `Crusher placement failed: ${crusherRes.reason}`);
  crusherRes.machine!.inputBuffer = { metallic_asteroid_chunk: 2 };

  const collectorRes = platEngine.placeMachine('asteroid_collector', 11, 1, 0);
  assert.equal(collectorRes.ok, true, `Asteroid collector placement failed: ${collectorRes.reason}`);

  // Step platform -> verify powered collector harvests drifting SoA chunks, crusher produces iron_ore, assembler produces space_science_pack
  universe.switchActiveSurface(snapshot.surfaceId);
  const rv = spaceEngine.getRenderView(snapshot.surfaceId)!;
  assert.equal(rv.maxChunks, MAX_ASTEROID_CHUNKS);
  // Seed a nearby drifting chunk directly in collector sweep range for deterministic harvest verification
  rv.chunkActive[0] = 1;
  rv.chunkKind[0] = 2; // oxide_asteroid_chunk
  rv.chunkX[0] = 12.5;
  rv.chunkZ[0] = 2.5;
  rv.chunkVx[0] = 0;
  rv.chunkVz[0] = 0;

  for (let i = 0; i < 120; i++) {
    universe.step(0.1);
  }
  assert.ok(platEngine.powerSupplyMw >= 1.0, `Expected >= 1.0 MW orbital solar power, got ${platEngine.powerSupplyMw}`);
  assert.ok(
    (collectorRes.machine!.outputBuffer.oxide_asteroid_chunk ?? 0) >= 1,
    'Powered Asteroid collector must harvest drifting asteroid chunks'
  );
  assert.ok(
    (crusherRes.machine!.outputBuffer.iron_ore ?? 0) >= 20,
    'Crusher must crush metallic_asteroid_chunk into 20 iron_ore'
  );
  assert.ok(
    (platAsm.machine!.outputBuffer.space_science_pack ?? 0) >= 5,
    'Orbital assembler must craft space_science_pack in zero gravity'
  );

  // 5. Dual-propellant side-by-side Thruster bank (4x5) daisy-chain with ZERO fluid mixing + Capys World -> Lava World travel!
  const thr1 = platEngine.placeMachine('thruster', -4, 5, 0);
  const thr2 = platEngine.placeMachine('thruster', 0, 5, 0);
  assert.equal(thr1.ok, true, `First thruster failed: ${thr1.reason}`);
  assert.equal(thr2.ok, true, `Adjacent daisy-chained thruster must NOT trip fluid mixing: ${thr2.reason}`);

  // Verify Box 0 (thruster_fuel) and Box 1 (thruster_oxidizer) are merged across both thrusters with distinct filters
  const fuelSeg1 = platEngine.fluidNetwork.getMachineBoxSegment(thr1.machine!.id, 0);
  const fuelSeg2 = platEngine.fluidNetwork.getMachineBoxSegment(thr2.machine!.id, 0);
  const oxSeg1 = platEngine.fluidNetwork.getMachineBoxSegment(thr1.machine!.id, 1);
  const oxSeg2 = platEngine.fluidNetwork.getMachineBoxSegment(thr2.machine!.id, 1);
  assert.ok(fuelSeg1 && fuelSeg2 && oxSeg1 && oxSeg2);
  assert.equal(fuelSeg1.segmentId, fuelSeg2.segmentId, 'Side-by-side thrusters must daisy-chain thruster_fuel');
  assert.equal(oxSeg1.segmentId, oxSeg2.segmentId, 'Side-by-side thrusters must daisy-chain thruster_oxidizer');
  assert.notEqual(fuelSeg1.segmentId, oxSeg1.segmentId, 'Fuel and oxidizer segments must never mix');

  // Plot route Capys World -> Lava World and inject propellants during travel
  const routeRes = spaceEngine.setPlatformDestination(
    snapshot.surfaceId,
    'lava_world',
    platEngine.unlockedTechs,
    false
  );
  assert.equal(routeRes.ok, true, `Route to Lava World failed: ${routeRes.reason}`);

  let arrivedPlanet: string | null = null;
  const callbacks: CapytorioStepCallbacks = {
    onSpacePlatformArrived: (_sid, planetId) => {
      arrivedPlanet = planetId;
    },
  };

  let peakVelocity = 0;
  let midSolarSeen = 0;
  for (let step = 0; step < 600; step++) {
    // Keep propellant tanks topped up simulating live chemical plants
    const fSeg = platEngine.fluidNetwork.getMachineBoxSegment(thr1.machine!.id, 0);
    const oSeg = platEngine.fluidNetwork.getMachineBoxSegment(thr1.machine!.id, 1);
    if (fSeg) platEngine.fluidNetwork.pushFluidToSegment(fSeg.segmentId, 'thruster_fuel', 250, 25);
    if (oSeg) platEngine.fluidNetwork.pushFluidToSegment(oSeg.segmentId, 'thruster_oxidizer', 250, 25);
    universe.step(0.25, callbacks);
    const cur = spaceEngine.getPlatform(snapshot.surfaceId)!;
    if (cur.velocityKmPerSec > peakVelocity) peakVelocity = cur.velocityKmPerSec;
    if (cur.inTransit && cur.transitProgress01 > 0.25 && cur.transitProgress01 < 0.75) {
      midSolarSeen = cur.solarPowerPct;
    }
    if (!cur.inTransit) break;
  }

  const finalPlat = spaceEngine.getPlatform(snapshot.surfaceId)!;
  assert.ok(peakVelocity > 50, `Expected thrust velocity > 50 km/s, got ${peakVelocity}`);
  assert.ok(midSolarSeen > 330 && midSolarSeen < 570, `Expected continuous mid-transit solar interpolation, got ${midSolarSeen}`);
  assert.equal(finalPlat.inTransit, false, 'Platform must complete transit to Lava World');
  assert.equal(finalPlat.locationPlanetId, 'lava_world');
  assert.equal(finalPlat.solarPowerPct, 600, 'Lava World orbit must supply 600% solar');
  assert.equal(platEngine.solarOutput01, 6.0);
  assert.equal(arrivedPlanet, 'lava_world');
  assert.ok(universe.visitedPlanets.has('lava_world'), 'Arriving at Lava World must record planet in visitedPlanets');
});

test('Feature #12: All 6 Trigger Technology types + empty-cost auto-complete prevention guard', () => {
  const { capys_world, triggerTechs } = createSpaceHarness();
  capys_world.freeBuildMode = false;

  // 1. CRITICAL GUARD: Selecting an empty-cost trigger tech must NEVER auto-complete on step() or checkAndCompleteActiveTech()
  capys_world.unlockedTechs.add('rocket_silo');
  assert.equal(capys_world.selectActiveTech('space_platform'), true);
  for (let i = 0; i < 10; i++) {
    capys_world.step(0.25);
  }
  assert.equal(
    capys_world.unlockedTechs.has('space_platform'),
    false,
    'Empty-cost trigger tech space_platform must NEVER auto-complete without firing its trigger'
  );

  // 2. Test all 6 canonical Factorio 2.1.26 research_trigger types deterministically
  const unlocked = new Set<string>([
    'rocket_silo',
    'space_science_pack',
    'planet_discovery_lava_world',
    'electric_mining_drill',
    'foundry',
    'planet_discovery_zappy_world',
    'recycling',
    'holmium_processing',
    'planet_discovery_swamp_world',
    'biochamber',
    'captivity',
  ]);
  const progress: Record<string, number> = {};
  const completedLog: string[] = [];
  const cb: CapytorioStepCallbacks = {
    onTechCompleted: (techId) => completedLog.push(techId),
  };

  // Custom craft-fluid & send-item-to-orbit fixtures appended to CAPYTORIO_ALL_TECHS
  const craftFluidTech: CapytorioTechSpec = {
    id: 'test_craft_fluid_trigger',
    name: 'Holmium Fluid Catalyst',
    subtitle: 'Test craft-fluid trigger',
    cost: {},
    prerequisites: ['holmium_processing'],
    effectSummary: 'Test craft-fluid trigger',
    rewardDna: 10,
    rewardCoins: 0,
    researchTrigger: { type: 'craft-fluid', fluid: 'holmium_solution', count: 5 },
  };
  const sendToOrbitTech: CapytorioTechSpec = {
    id: 'test_orbital_beacon_trigger',
    name: 'Orbital Beacon Telemetry',
    subtitle: 'Test send-item-to-orbit trigger',
    cost: {},
    prerequisites: ['rocket_silo'],
    effectSummary: 'Test trigger',
    rewardDna: 10,
    rewardCoins: 0,
    researchTrigger: { type: 'send-item-to-orbit', item: 'radar', count: 2 },
  };
  const catalog = [...CAPYTORIO_ALL_TECHS, craftFluidTech, sendToOrbitTech];

  // (a) craft-item: big_mining_drill requires craft-item foundry x1
  const r1 = triggerTechs.recordTriggerEvent({ type: 'craft-item', targetId: 'foundry', count: 1 }, unlocked, progress, cb, catalog);
  assert.ok(r1.some((u) => u.techId === 'big_mining_drill'));
  assert.ok(unlocked.has('big_mining_drill'));

  // (b) build-entity / create-space-platform: space_platform unlocks via build-entity space_platform_hub
  const r2 = triggerTechs.recordTriggerEvent({ type: 'build-entity', targetId: 'space_platform_hub' }, unlocked, progress, cb, catalog);
  assert.ok(r2.some((u) => u.techId === 'space_platform'));
  assert.ok(unlocked.has('space_platform'));

  // (c) mine-entity: tungsten_carbide requires mine-entity big_volcanic_rock (aliased to tungsten_ore)
  const r3 = triggerTechs.recordTriggerEvent({ type: 'mine-entity', targetId: 'tungsten_ore', count: 1 }, unlocked, progress, cb, catalog);
  assert.ok(r3.some((u) => u.techId === 'tungsten_carbide'));

  // (d) craft-fluid: craft-fluid holmium_solution x5
  const r4 = triggerTechs.recordTriggerEvent({ type: 'craft-fluid', targetId: 'holmium_solution', count: 5 }, unlocked, progress, cb, catalog);
  assert.ok(r4.some((u) => u.techId === 'test_craft_fluid_trigger'));

  // (e) capture-spawner: sausage_pup_handling requires capture-spawner (captivity prereq met)
  const r5 = triggerTechs.recordTriggerEvent({ type: 'capture-spawner', targetId: 'sausage_dog_kennel', count: 1 }, unlocked, progress, cb, catalog);
  assert.ok(r5.some((u) => u.techId === 'sausage_pup_handling'));

  // (f) send-item-to-orbit: count = 2 accumulates progress before completing
  const r6a = triggerTechs.recordTriggerEvent({ type: 'send-item-to-orbit', targetId: 'radar', count: 1 }, unlocked, progress, cb, catalog);
  assert.equal(r6a.length, 0);
  assert.equal(progress.test_orbital_beacon_trigger, 1);
  const r6b = triggerTechs.recordTriggerEvent({ type: 'send-item-to-orbit', targetId: 'radar', count: 1 }, unlocked, progress, cb, catalog);
  assert.ok(r6b.some((u) => u.techId === 'test_orbital_beacon_trigger'));

  assert.equal(completedLog.length, 6, 'All 6 trigger tech completions must invoke onTechCompleted');
  assert.ok(formatCapytorioResearchTrigger({ type: 'send-item-to-orbit', item: 'radar', count: 2 }).includes('orbit'));
});

test('Feature #13 & #14: Multi-surface v7 save round-trip, legacy v7 compatibility & v6 rejection guard', () => {
  const { spaceEngine, orbitalLogistics, capys_world, universe, createSurfaceEngine } = createSpaceHarness();

  // Configure Capys World silo + landing pad + trigger progress + visited planet + Space Platform
  const siloSpot = findDryRect(capys_world, 9, 9, 10, 10);
  const silo = capys_world.placeMachine('rocket_silo', siloSpot.gx, siloSpot.gz, 0, 'rocket_part').machine!;
  orbitalLogistics.onSiloRocketPartCrafted(silo, 37);
  orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', 40);

  const padSpot = findDryRect(capys_world, 8, 8, 26, 10);
  const pad = capys_world.placeMachine('cargo_landing_pad', padSpot.gx, padSpot.gz, 0).machine!;
  pad.orbitalRequests = [{ itemId: 'space_science_pack', minCount: 250 }];

  capys_world.triggerProgress.space_platform = 1;
  capys_world.unlockedTechs.add('rocket_silo');
  capys_world.unlockedTechs.add('space_platform');

  const { snapshot, engine: platEngine } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine,
    'Yuzu Orbital Station'
  );
  // Expand deck & place a Crusher + Solar panel on the platform
  for (let gx = 5; gx <= 9; gx++) {
    for (let gz = -5; gz <= 4; gz++) {
      spaceEngine.placeFoundationTile(snapshot.surfaceId, gx, gz);
    }
  }
  assert.equal(platEngine.placeMachine('solar_panel', 5, -4, 0).ok, true);
  assert.equal(platEngine.placeMachine('crusher', 5, 0, 0, 'oxide_asteroid_crushing').ok, true);
  universe.markPlanetVisited('lava_world');

  // Serialize full multi-surface universe in CapytorioSaveEnvelope v1
  const saved = universe.serializeUniverse();
  assert.equal(saved.format, 'capytorio-save-envelope');
  assert.equal(saved.schemaVersion, 2);
  assert.equal(saved.universe.activeSurfaceId, 'capys_world');
  assert.ok(saved.surfaces[snapshot.surfaceId], 'Secondary Space Platform must serialize in surfaces map');
  assert.equal(saved.spacePlatforms?.length, 1);
  assert.equal(saved.spacePlatforms![0].name, 'Yuzu Orbital Station');
  assert.ok(saved.universe.visitedPlanets?.includes('lava_world'));
  assert.equal(saved.player.triggerProgress?.space_platform, 1);
  assert.equal(saved.meta.requiredTiers.space, true);
  assert.ok(saved.meta.totalMachineCount >= 4);

  // Verify Envelope v1 sanitizer accepts it AND legacy v6/v7 rejection remains intact
  assert.ok(sanitizeCapytorioStateShallow(saved));
  assert.ok(sanitizeCapytorioState(saved));

  // Verify Space Platform deck shim checks full width x height footprint (strips overhanging multi-tile buildings)
  const platSnap = saved.surfaces[snapshot.surfaceId];
  const overhangEnvelope = {
    ...saved,
    surfaces: {
      ...saved.surfaces,
      [snapshot.surfaceId]: {
        ...platSnap,
        machines: [
          ...platSnap.machines,
          { id: 99999, type: 'generator' as const, variantItemId: 'solar_panel', gx: 8, gz: -4, dir: 0 },
        ],
      },
    },
  };
  const sanitizedOverhang = sanitizeCapytorioState(overhangEnvelope);
  assert.ok(sanitizedOverhang);
  const sanitizedPlatMachines = sanitizedOverhang!.surfaces[snapshot.surfaceId].machines;
  assert.equal(
    sanitizedPlatMachines.some((m) => m.gx === 8 && m.gz === -4),
    false,
    '3x3 solar_panel overhanging past gx=9 into void must be stripped by sanitizeCapytorioState'
  );
  assert.equal(
    sanitizedPlatMachines.some((m) => m.gx === 5 && m.gz === -4 && m.variantItemId === 'solar_panel'),
    true,
    'In-bounds 3x3 solar_panel must survive sanitizeCapytorioState'
  );

  // Verify empty foundationTiles falls back to starter 10x10 deck (-5..4 x -5..4) matching SpacePlatformEngine.hydrate()
  const emptyDeckEnvelope = {
    ...saved,
    spacePlatforms: saved.spacePlatforms!.map((p) =>
      p.surfaceId === snapshot.surfaceId ? { ...p, foundationTiles: [] as Array<[number, number]> } : p
    ),
  };
  const sanitizedEmptyDeck = sanitizeCapytorioState(emptyDeckEnvelope);
  assert.ok(sanitizedEmptyDeck);
  const emptyDeckMachines = sanitizedEmptyDeck!.surfaces[snapshot.surfaceId].machines;
  assert.equal(
    emptyDeckMachines.some(
      (m) => m.gx === -4 && m.gz === -4 && m.variantItemId === 'space_platform_hub'
    ),
    true,
    'Starter 8x8 hub inside -5..4 fallback deck must survive sanitizeCapytorioState when foundationTiles is empty'
  );
  assert.equal(
    emptyDeckMachines.some((m) => m.gx === 5 && m.gz === -4),
    false,
    'Machine outside -5..4 fallback deck must be stripped when foundationTiles is empty'
  );

  const legacyV7 = {
    version: 7,
    mapGen: saved.surfaces.capys_world.mapGen,
    machines: saved.surfaces.capys_world.machines,
    pocketItems: {},
    unlockedTechs: [],
  };
  assert.equal(sanitizeCapytorioStateShallow(legacyV7), undefined);
  assert.equal(sanitizeCapytorioState(legacyV7), undefined);
  assert.equal(sanitizeCapytorioStateShallow({ ...legacyV7, version: 6 }), undefined);
  assert.equal(sanitizeCapytorioState({ ...legacyV7, version: 6 }), undefined);

  // Hydrate into a brand-new universe and verify 100% fidelity across BOTH surfaces!
  const h2 = createSpaceHarness();
  h2.universe.hydrateUniverse(saved, h2.createSurfaceEngine);

  assert.ok(h2.universe.visitedPlanets.has('capys_world'));
  assert.ok(h2.universe.visitedPlanets.has('lava_world'));
  const restoredNauvis = h2.universe.getSurfaceEngine('capys_world')!;
  const restoredSilo = restoredNauvis.getMachineAt(siloSpot.gx, siloSpot.gz)!;
  assert.equal(restoredSilo.siloState?.rocketPartsBuilt, 37);
  assert.equal(restoredSilo.siloState?.cargoInventory.iron_plate, 40);
  const restoredPad = restoredNauvis.getMachineAt(padSpot.gx, padSpot.gz)!;
  assert.equal(restoredPad.orbitalRequests?.[0]?.itemId, 'space_science_pack');
  assert.equal(restoredPad.orbitalRequests?.[0]?.minCount, 250);
  assert.equal(restoredNauvis.triggerProgress.space_platform, 1);

  const restoredPlat = h2.spaceEngine.getPlatform(snapshot.surfaceId)!;
  assert.equal(restoredPlat.name, 'Yuzu Orbital Station');
  assert.equal(restoredPlat.foundationCount, 150);
  const restoredPlatEngine = h2.universe.getSurfaceEngine(snapshot.surfaceId)!;
  assert.equal(restoredPlatEngine.getMachineAt(-4, -4)?.variantItemId, 'space_platform_hub');
  assert.equal(restoredPlatEngine.getMachineAt(5, -4)?.variantItemId, 'solar_panel');
  assert.equal(restoredPlatEngine.getMachineAt(5, 0)?.variantItemId, 'crusher');

  // Minimal single-surface Envelope v1 save (without optional M3 fields) still hydrates cleanly
  const minimalEnvelope = {
    ...saved,
    universe: {
      activeSurfaceId: 'capys_world',
      physicalSurfaceId: 'capys_world' as const,
    },
    player: {
      ...saved.player,
      triggerProgress: undefined,
    },
    surfaces: { capys_world: saved.surfaces.capys_world },
    spacePlatforms: undefined,
  };
  const h3 = createSpaceHarness();
  h3.universe.hydrateUniverse(minimalEnvelope, h3.createSurfaceEngine);
  assert.deepEqual(h3.universe.getVisitedPlanets(), ['capys_world']);
  assert.equal(h3.spaceEngine.listPlatforms().length, 0);
});

test('Regression: >16-slot capacity for space_platform_hub (59), cargo_landing_pad (80) & asteroid_collector (39)', () => {
  const { spaceEngine, orbitalLogistics, capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  const { snapshot, engine: platEngine } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine
  );
  const hub = platEngine.getMachineAt(-4, -4)!;

  // 1. space_platform_hub (59 slots): prefill 58.6 stacks of iron_plate (stack size 100 -> 5860)
  // Launching 100 iron_plate must binary-search fit the remaining 40 up to 5900 (59 stacks > 16)
  const siloSpot = findDryRect(capys_world, 9, 9, 10, 10);
  const silo = capys_world.placeMachine('rocket_silo', siloSpot.gx, siloSpot.gz, 0, 'rocket_part').machine!;
  hub.outputBuffer.iron_plate = 5860;
  orbitalLogistics.onSiloRocketPartCrafted(silo, 50);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', 100).ok, true);

  const launchRes = orbitalLogistics.launchSilo(capys_world, silo, spaceEngine, universe, createSurfaceEngine);
  assert.equal(launchRes.ok, true, `Expected partial-fit cargo launch to succeed: ${launchRes.reason}`);
  assert.equal(launchRes.deliveredCount, 40);
  assert.equal(hub.outputBuffer.iron_plate, 5900, 'Hub must accept up to 59 full stacks (5,900 iron_plate)');

  // Further delivery beyond 59 stacks must be rejected as full
  for (let i = 0; i < 30; i++) orbitalLogistics.stepSiloTimers(capys_world, 0.25);
  orbitalLogistics.onSiloRocketPartCrafted(silo, 50);
  const overflowLaunch = orbitalLogistics.launchSilo(capys_world, silo, spaceEngine, universe, createSurfaceEngine);
  assert.equal(overflowLaunch.ok, false, 'Hub at 59/59 stacks must reject additional iron_plate');

  // 2. cargo_landing_pad (80 slots): receive 5,000 space_science_pack (25 stacks of 200 > 16) via drop-pods
  delete hub.outputBuffer.iron_plate;
  hub.outputBuffer.space_science_pack = 6000;
  const padSpot = findDryRect(capys_world, 8, 8, 26, 10);
  const pad = capys_world.placeMachine('cargo_landing_pad', padSpot.gx, padSpot.gz, 0).machine!;
  pad.orbitalRequests = [{ itemId: 'space_science_pack', minCount: 5000 }];
  for (let i = 0; i < 120; i++) {
    universe.step(0.2);
  }
  assert.equal(
    pad.outputBuffer.space_science_pack,
    5000,
    'Cargo landing pad must receive 5,000 space_science_pack (25 stacks > 16)'
  );

  // 3. asteroid_collector (39 slots, stack size 1): harvest 39 metallic_asteroid_chunks (> 16), cap at 39
  for (let gx = 5; gx <= 12; gx++) {
    for (let gz = -5; gz <= 4; gz++) {
      spaceEngine.placeFoundationTile(snapshot.surfaceId, gx, gz);
    }
  }
  assert.equal(platEngine.placeMachine('solar_panel', 5, -4, 0).ok, true);
  const col = platEngine.placeMachine('asteroid_collector', 8, -4, 0).machine!;
  universe.switchActiveSurface(snapshot.surfaceId);
  platEngine.step(0.1); // power collector via conductive hull
  const rv = spaceEngine.getRenderView(snapshot.surfaceId)!;
  for (let k = 0; k < 42; k++) {
    rv.chunkActive[0] = 1;
    rv.chunkKind[0] = 0; // metallic_asteroid_chunk
    rv.chunkX[0] = col.gx + 1.0;
    rv.chunkZ[0] = col.gz + 1.0;
    rv.chunkVx[0] = 0;
    rv.chunkVz[0] = 0;
    spaceEngine.stepPlatform(snapshot.surfaceId, platEngine, 0.05, universe);
  }
  assert.equal(
    col.outputBuffer.metallic_asteroid_chunk,
    39,
    'Asteroid collector must harvest up to its full 39-slot capacity (not clamped to 16)'
  );
});

test('Regression: Space Platform bans unloading_bay, BFS excludes disconnected cargo_bay, Penguin World 0.036 MW solar & zero-alloc identity', () => {
  const { spaceEngine, orbitalLogistics, capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  const { snapshot, engine: platEngine } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine
  );
  for (let gx = 5; gx <= 20; gx++) {
    for (let gz = -5; gz <= 6; gz++) {
      spaceEngine.placeFoundationTile(snapshot.surfaceId, gx, gz);
    }
  }

  // 1. landing_pad_unloading_bay strictly forbidden on Space Platforms
  const badUnload = platEngine.placeMachine('landing_pad_unloading_bay', 5, -4, 0);
  assert.equal(badUnload.ok, false, 'landing_pad_unloading_bay must be forbidden on Space Platforms');

  // 2. Disconnected cargo_bay must NOT inflate hubSlotCount
  const disconnectedBay = platEngine.placeMachine('cargo_bay', 12, -4, 0).machine!;
  assert.ok(disconnectedBay);
  spaceEngine.stepPlatform(snapshot.surfaceId, platEngine, 0.05, universe);
  assert.equal(spaceEngine.getPlatform(snapshot.surfaceId)?.hubSlotCount, 59);
  assert.equal(orbitalLogistics.resolveCargoClusterForMachine(platEngine, disconnectedBay), null);

  // 3. Orthogonally attached cargo_bay raises hubSlotCount to 79 & reuses cached cluster ref
  const attachedBay = platEngine.placeMachine('cargo_bay', 4, -4, 0).machine!;
  assert.ok(attachedBay);
  spaceEngine.stepPlatform(snapshot.surfaceId, platEngine, 0.05, universe);
  assert.equal(spaceEngine.getPlatform(snapshot.surfaceId)?.hubSlotCount, 79);
  const hub = platEngine.getMachineAt(-4, -4)!;
  const cachedRef1 = orbitalLogistics.resolveCargoClusterForMachine(platEngine, hub);
  const cachedRef2 = orbitalLogistics.resolveCargoClusterForMachine(platEngine, hub);
  assert.ok(cachedRef1);
  assert.equal(cachedRef1, cachedRef2, 'Cached CapytorioCargoPadClusterInfo reference must be reused across steady-state frames');

  // 4. Even if an unloading_bay were injected adjacent to a hub-connected cargo_bay, BFS and anchor lookup refuse it
  const fakeUnload = {
    ...attachedBay,
    id: 999_999,
    variantItemId: 'landing_pad_unloading_bay' as const,
    gx: 8,
    gz: -4,
  };
  platEngine.machines.set(`${fakeUnload.gx},${fakeUnload.gz}`, fakeUnload);
  platEngine.topologyRevision++;
  assert.equal(orbitalLogistics.resolveCargoClusterForMachine(platEngine, fakeUnload), null);
  assert.equal(orbitalLogistics.resolveLinkedStorageAnchor(platEngine, fakeUnload), null);
  platEngine.machines.delete(`${fakeUnload.gx},${fakeUnload.gz}`);
  platEngine.topologyRevision++;

  // 5. Removing attached cargo_bay invalidates cache and returns hubSlotCount to 59
  assert.ok(platEngine.demolishAt(4, -4));
  spaceEngine.stepPlatform(snapshot.surfaceId, platEngine, 0.05, universe);
  assert.equal(spaceEngine.getPlatform(snapshot.surfaceId)?.hubSlotCount, 59);

  // 6. Penguin World 60% solar reports exact 0.036 MW (3-decimal precision) & preserves surfaceProperties object identity
  const { snapshot: aqSnap, engine: aqEngine } = spaceEngine.createPlatformFromStarterPack(
    'penguin_world',
    universe,
    createSurfaceEngine,
    'Penguin World Probe'
  );
  for (let gx = 5; gx <= 9; gx++) {
    for (let gz = -5; gz <= 4; gz++) {
      spaceEngine.placeFoundationTile(aqSnap.surfaceId, gx, gz);
    }
  }
  assert.equal(aqEngine.placeMachine('solar_panel', 5, -4, 0).ok, true);
  universe.switchActiveSurface(aqSnap.surfaceId);
  universe.step(1 / 60);
  assert.equal(aqEngine.powerSupplyMw, 0.036, 'Single solar panel in 60% Penguin World orbit must report exact 0.036 MW');

  const propsRefBefore = aqEngine.surfaceProperties;
  for (let i = 0; i < 10; i++) {
    universe.step(1 / 60);
  }
  assert.equal(
    aqEngine.surfaceProperties,
    propsRefBefore,
    'Stationary Space Platform step must preserve surfaceProperties object identity (zero alloc)'
  );
  void capys_world;
});

test('Regression: hydrate() preserves orbitalRequests & sanitizeCapytorioState() preserves Space Platform machines on Capys World water', () => {
  const { spaceEngine, capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  const { snapshot, engine: platEngine } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine,
    'Hydro Guard Station'
  );

  // 1. Configure orbitalRequests (valid + invalid entries tested)
  spaceEngine.setPlatformOrbitalRequests(snapshot.surfaceId, [
    { itemId: 'steel_plate', minCount: 75, importFromPlanet: 'capys_world' },
    { itemId: 'solar_panel', minCount: 10 },
  ]);

  // 2. Dynamically find a confirmed Capys World water tile, expand Space Platform foundation to reach it, and place a solar_panel there
  let waterGx = 0;
  let waterGz = 0;
  let foundWater = false;
  for (let r = 5; r <= 60 && !foundWater; r++) {
    for (let gx = -r; gx <= r && !foundWater; gx++) {
      for (let gz = -r; gz <= r && !foundWater; gz++) {
        if (Math.abs(gx) !== r && Math.abs(gz) !== r) continue;
        if (
          isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz)) &&
          isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + 1, gz))
        ) {
          waterGx = gx;
          waterGz = gz;
          foundWater = true;
        }
      }
    }
  }
  assert.equal(foundWater, true, 'Must locate a Capys World water tile for sanitization regression check');

  // Bridge orthogonally from starter deck (-5..4, -5..4) to (waterGx..waterGx+2, waterGz..waterGz+2)
  const stepX = waterGx >= 0 ? 1 : -1;
  for (let gx = stepX > 0 ? 5 : -6; stepX > 0 ? gx <= waterGx + 2 : gx >= waterGx; gx += stepX) {
    spaceEngine.placeFoundationTile(snapshot.surfaceId, gx, 0);
  }
  const bridgeX = waterGx;
  const stepZ = waterGz >= 0 ? 1 : -1;
  for (let gz = stepZ > 0 ? 1 : -1; stepZ > 0 ? gz <= waterGz + 2 : gz >= waterGz; gz += stepZ) {
    spaceEngine.placeFoundationTile(snapshot.surfaceId, bridgeX, gz);
  }
  for (let dx = 0; dx < 3; dx++) {
    for (let dz = 0; dz < 3; dz++) {
      spaceEngine.placeFoundationTile(snapshot.surfaceId, waterGx + dx, waterGz + dz);
    }
  }
  const waterPanelRes = platEngine.placeMachine('solar_panel', waterGx, waterGz, 0);
  assert.equal(waterPanelRes.ok, true, `Expected Space Platform solar_panel over Capys World water coords: ${waterPanelRes.reason}`);

  // Also register a Lava World surface so we can assert global active planet is restored after sanitizeCapytorioState
  const lava_world = createSurfaceEngine('lava_world', universe.getSurfaceProperties('lava_world'));
  universe.registerSurface('lava_world', lava_world, false);

  const saved = JSON.parse(JSON.stringify(universe.serializeUniverse()));
  const prevPlanet = getActiveCapytorioPlanet();
  const sanitized = sanitizeCapytorioState(saved);
  assert.ok(sanitized);
  assert.equal(getActiveCapytorioPlanet(), prevPlanet, 'sanitizeCapytorioState must restore global active planet');

  // Verify Space Platform machine over Capys World water survived inside surfaces[snapshot.surfaceId]
  const subPlat = sanitized.surfaces[snapshot.surfaceId];
  assert.ok(subPlat);
  assert.ok(
    subPlat.machines.some((m) => m.variantItemId === 'solar_panel' && m.gx === waterGx && m.gz === waterGz),
    'sanitizeCapytorioState must preserve Space Platform machines overlapping Capys World water coordinates'
  );

  // Verify standalone root activeSurfaceId: 'space_platform_1' also preserves machines over Capys World water
  const platEnv = platEngine.serialize();
  const rootPlatSanitized = sanitizeCapytorioState({
    ...platEnv,
    universe: {
      ...platEnv.universe,
      activeSurfaceId: snapshot.surfaceId,
    },
    surfaces: {
      [snapshot.surfaceId]: {
        ...platEnv.surfaces[platEnv.universe.activeSurfaceId],
        surfaceId: snapshot.surfaceId,
      },
    },
    spacePlatforms: spaceEngine.serialize(),
  });
  assert.ok(rootPlatSanitized);
  assert.ok(
    rootPlatSanitized.surfaces[snapshot.surfaceId].machines.some(
      (m) => m.variantItemId === 'solar_panel' && m.gx === waterGx && m.gz === waterGz
    ),
    'Standalone root space_platform_1 sanitization must preserve machines overlapping Capys World water'
  );

  // Hydrate into a fresh universe and verify orbitalRequests survived 100%
  const h2 = createSpaceHarness();
  h2.universe.hydrateUniverse(sanitized, h2.createSurfaceEngine);
  const restoredPlat = h2.spaceEngine.getPlatform(snapshot.surfaceId)!;
  assert.equal(restoredPlat.orbitalRequests.length, 2, 'hydrate() must preserve Space Platform orbitalRequests');
  assert.equal(restoredPlat.orbitalRequests[0].itemId, 'steel_plate');
  assert.equal(restoredPlat.orbitalRequests[0].minCount, 75);
  assert.equal(restoredPlat.orbitalRequests[0].importFromPlanet, 'capys_world');
  assert.equal(restoredPlat.orbitalRequests[1].itemId, 'solar_panel');
  assert.equal(restoredPlat.orbitalRequests[1].minCount, 10);

  // Verify malformed orbitalRequests, invalid foundationTiles, and NaN scheduleIndex do not throw
  h2.spaceEngine.hydrate([
    {
      surfaceId: 'space_platform_9',
      name: 'Corrupt Test',
      locationPlanetId: 'capys_world',
      destinationPlanetId: null,
      inTransit: false,
      transitProgress01: 0,
      routeDistanceKm: 0,
      velocityKmPerSec: 0,
      solarPowerPct: 300,
      foundationTiles: [null as unknown as [number, number]],
      orbitalRequests: [
        null as unknown as { itemId: string; minCount: number },
        { itemId: 'iron_plate', minCount: 20, importFromPlanet: 'bad_planet' as 'capys_world' },
      ],
      schedule: [{ planetId: 'capys_world' }],
      scheduleIndex: Number.NaN,
    },
  ]);
  const recovered = h2.spaceEngine.getPlatform('space_platform_9')!;
  assert.equal(recovered.foundationCount, 100, 'Corrupted foundationTiles must fall back to 10x10 deck');
  assert.equal(recovered.orbitalRequests.length, 1);
  assert.equal(recovered.orbitalRequests[0].importFromPlanet, undefined);
  void capys_world;
});

test('Regression: Remote View pocket preservation on planet switch, Option A1 autosave-during-Remote-View parity & legacy recovery', () => {
  const { spaceEngine, orbitalLogistics, triggerTechs, capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  capys_world.addPocketItem('iron_plate', 77);
  capys_world.addPocketItem('electronic_circuit', 11);

  const { snapshot } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine,
    'Remote View Deck'
  );

  // Build lightweight CapytorioPlayController mock host
  const makeHost = (u: CapytorioUniverseManager, eng: CapytorioFactoryEngine) => ({
    capytorioEngine: eng,
    capytorioUniverse: u,
    capytorioRuntime: {
      CapytorioFactoryEngine,
      setActiveCapytorioPlanet,
      createFactoryExtensions: (se: CapytorioSpacePlatformEngine | null) => ({
        spacePlatformEngine: se ?? spaceEngine,
        orbitalLogistics,
        triggerTechs,
      }),
    },
    capytorioRenderer: {
      planetarySurfaceLayer: {
        requestPlanetMapForPlanet: () => {},
        getBakedPlanetMap: () => null,
      },
      sync: () => {},
    },
    capytorioGroup: { visible: true },
    capytorioStepCallbacks: undefined,
    activeCapytorioPlanetId: 'capys_world' as const,
    heroLocalPos: { x: 3.5, z: -2.25 },
    heroCapy: { visible: true },
    ufoFlightState: { phase: 'parked_on_ground' },
    settings: { capytorioPeacefulSausageDogs: false },
    callbacks: {},
    seamlessUniverse: { setFocusedCapytorioPlanet: () => {} },
    ensureCapytorioRenderer: () => null,
    emitCapytorioSnapshot: () => {},
    markCapytorioDirty: () => {},
    emitTelemetry: () => {},
    addCameraTrauma: () => {},
    vfxEngine: null,
  });

  const host = makeHost(universe, capys_world);
  const controller = new CapytorioPlayController(
    host as unknown as ConstructorParameters<typeof CapytorioPlayController>[0]
  );

  // 1. Open Remote View onto space_platform_1 -> heroCapy hides, Capys World pocket untouched
  const openRes = controller.openRemoteViewSurface(snapshot.surfaceId);
  assert.equal(openRes.ok, true);
  assert.equal(controller.isRemoteViewActive(), true);
  assert.equal(controller.getPhysicalSurfaceId(), 'capys_world');
  assert.equal(controller.getViewedSurfaceId(), snapshot.surfaceId);
  assert.equal(host.heroCapy.visible, false);

  // 2. Serialize while viewing space_platform_1 -> physical stays 'capys_world' with intact player.pocketItems!
  const savedDuringRemote = universe.serializeUniverse({
    physicalSurfaceId: controller.getPhysicalSurfaceId(),
    viewedSurfaceId: controller.getViewedSurfaceId(),
    remoteViewActive: controller.isRemoteViewActive(),
  });
  assert.equal(savedDuringRemote.universe.activeSurfaceId, 'capys_world');
  assert.equal(savedDuringRemote.universe.physicalSurfaceId, 'capys_world');
  assert.equal(savedDuringRemote.universe.viewedSurfaceId, snapshot.surfaceId);
  assert.equal(savedDuringRemote.universe.remoteViewActive, true);
  assert.equal(savedDuringRemote.player.pocketItems.iron_plate, 77);
  assert.equal(savedDuringRemote.player.pocketItems.electronic_circuit, 11);

  // Also verify zero-arg universe.serializeUniverse() still places physical 'capys_world' as activeSurfaceId
  const headlessSaved = universe.serializeUniverse();
  assert.equal(headlessSaved.universe.activeSurfaceId, 'capys_world');
  assert.equal(headlessSaved.player.pocketItems.iron_plate, 77);
  assert.equal(headlessSaved.universe.viewedSurfaceId, snapshot.surfaceId);
  assert.equal(headlessSaved.universe.remoteViewActive, true);

  // 3. Hydrate into fresh universe + controller and verify syncAfterUniverseHydrate restores exact Remote View state
  const h2 = createSpaceHarness();
  const sanitized = sanitizeCapytorioState(savedDuringRemote)!;
  h2.universe.hydrateUniverse(sanitized, h2.createSurfaceEngine);
  const host2 = makeHost(h2.universe, h2.universe.getActiveEngine());
  const ctrl2 = new CapytorioPlayController(
    host2 as unknown as ConstructorParameters<typeof CapytorioPlayController>[0]
  );
  ctrl2.syncAfterUniverseHydrate();

  assert.equal(ctrl2.getPhysicalSurfaceId(), 'capys_world');
  assert.equal(ctrl2.getViewedSurfaceId(), snapshot.surfaceId);
  assert.equal(ctrl2.isRemoteViewActive(), true);
  assert.equal(host2.heroCapy.visible, false);

  // Pressing M (exitRemoteView) returns to Capys World with heroCapy visible and intact pocketItems
  assert.equal(ctrl2.exitRemoteView(), true);
  assert.equal(ctrl2.isRemoteViewActive(), false);
  assert.equal(host2.heroCapy.visible, true);
  assert.equal(host2.capytorioEngine.getPocketItemCount('iron_plate'), 77);
  assert.equal(host2.capytorioEngine.getPocketItemCount('electronic_circuit'), 11);

  // 4. Switch planet surface to Lava World while in Remote View on space_platform_1 -> pocket & hero preserved!
  controller.switchCapytorioPlanetSurface('lava_world');
  assert.equal(controller.isRemoteViewActive(), false);
  assert.equal(controller.getPhysicalSurfaceId(), 'lava_world');
  assert.equal(host.activeCapytorioPlanetId, 'lava_world');
  assert.equal(host.heroCapy.visible, true);
  assert.equal(host.capytorioEngine.getPocketItemCount('iron_plate'), 77);
  assert.equal(host.capytorioEngine.getPocketItemCount('electronic_circuit'), 11);
  // Also confirm serializerHost on Lava World sees the copied pocketItems (reference not detached!)
  assert.equal(host.capytorioEngine.serialize().player.pocketItems.iron_plate, 77);

  // Switch back to Capys World while remotely viewing space_platform_1 -> pocket still preserved!
  assert.equal(controller.openRemoteViewSurface(snapshot.surfaceId).ok, true);
  controller.switchCapytorioPlanetSurface('capys_world');
  assert.equal(controller.getPhysicalSurfaceId(), 'capys_world');
  assert.equal(host.capytorioEngine.getPocketItemCount('iron_plate'), 77);
  assert.equal(host.heroCapy.visible, true);

  // 5. Space-platform-active Envelope v1 recovery (activeSurfaceId === 'space_platform_1' without explicit viewedSurfaceId)
  const platformActiveEnvelope = {
    ...savedDuringRemote,
    universe: {
      activeSurfaceId: snapshot.surfaceId,
      physicalSurfaceId: 'capys_world' as const,
      visitedPlanets: savedDuringRemote.universe.visitedPlanets,
    },
  };

  const h3 = createSpaceHarness();
  h3.universe.hydrateUniverse(platformActiveEnvelope, h3.createSurfaceEngine);
  assert.equal(h3.universe.getPhysicalSurfaceId(), 'capys_world');
  assert.equal(h3.universe.getHydratedViewedSurfaceId(), snapshot.surfaceId);
  assert.equal(h3.universe.wasHydratedInRemoteView(), true);
  assert.equal(h3.universe.getSurfaceEngine('capys_world')?.getPocketItemCount('iron_plate'), 77);
  setActiveCapytorioPlanet('capys_world');
});

test('Regression: CapytorioSpacePlatformRenderer 1200 m world-origin, foundation alignment, asteroids & rotated thruster plumes', () => {
  const { spaceEngine, universe, createSurfaceEngine } = createSpaceHarness();
  const { snapshot, engine: platEngine } = spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    universe,
    createSurfaceEngine
  );
  // Expand south deck for two thrusters (dir=0 North & dir=1 East)
  for (let gx = -5; gx <= 10; gx++) {
    for (let gz = 5; gz <= 10; gz++) {
      spaceEngine.placeFoundationTile(snapshot.surfaceId, gx, gz);
    }
  }
  const thrNorth = platEngine.placeMachine('thruster', 0, 5, 0).machine!;
  const thrEast = platEngine.placeMachine('thruster', 5, 5, 1).machine!;
  assert.ok(thrNorth && thrEast);

  // Seed deterministic asteroid chunk and non-zero thrust in render view
  const rv = spaceEngine.getRenderView(snapshot.surfaceId)!;
  rv.chunkActive[0] = 1;
  rv.chunkKind[0] = 0;
  rv.chunkX[0] = 10;
  rv.chunkZ[0] = -6;
  (rv as { thrustMn: number }).thrustMn = 60;

  const renderer = new CapytorioSpacePlatformRenderer();
  renderer.sync(snapshot.surfaceId, spaceEngine, platEngine, CAPYTORIO_WORLD_ORIGIN_X, 0, 0.016, 1.0, true);

  const foundationMesh = (renderer as unknown as { foundationMesh: THREE.InstancedMesh }).foundationMesh;
  const asteroidMesh = (renderer as unknown as { asteroidMesh: THREE.InstancedMesh }).asteroidMesh;
  const plumeMesh = (renderer as unknown as { plumeMesh: THREE.InstancedMesh }).plumeMesh;

  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();

  // 1. Starter 10x10 deck [-5..4] x [-5..4] center matches 8x8 hub center at (-4,-4) => (1198.75, -1.25)
  let sumX = 0;
  let sumZ = 0;
  let countStarter = 0;
  let foundHubCornerTile = false;
  for (let i = 0; i < foundationMesh.count; i++) {
    foundationMesh.getMatrixAt(i, mat);
    pos.setFromMatrixPosition(mat);
    if (Math.abs(pos.x - 1190.0) < 1e-3 && Math.abs(pos.z - -10.0) < 1e-3) {
      foundHubCornerTile = true;
    }
    if (pos.x >= 1187.4 && pos.x <= 1210.1 && pos.z >= -12.6 && pos.z <= 10.1) {
      sumX += pos.x;
      sumZ += pos.z;
      countStarter++;
    }
  }
  assert.equal(foundHubCornerTile, true, 'Foundation tile (-4,-4) must sit at (1190.0, -0.14, -10.0)');
  assert.equal(countStarter, 100);
  assert.ok(Math.abs(sumX / countStarter - capytorioMachineCenterWorldX(-4, 8)) < 1e-3);
  assert.ok(Math.abs(sumZ / countStarter - capytorioMachineCenterWorldZ(-4, 8)) < 1e-3);

  // 2. Asteroid chunk at (10, -6) renders at world (1225.0, y, -15.0) — NOT shifted 1200 m away!
  assert.ok(asteroidMesh.count >= 1);
  asteroidMesh.getMatrixAt(0, mat);
  pos.setFromMatrixPosition(mat);
  assert.ok(Math.abs(pos.x - 1225.0) < 1e-3, `Expected asteroid wx=1225.0, got ${pos.x}`);
  assert.ok(Math.abs(pos.z - -15.0) < 1e-3, `Expected asteroid wz=-15.0, got ${pos.z}`);

  // 3. Thruster plumes: dir=0 (4x5) fires aft +Z at y=1.85; dir=1 (5x4) fires aft -X at y=1.85
  assert.equal(plumeMesh.count, 2);
  const plumePositions: THREE.Vector3[] = [];
  for (let i = 0; i < plumeMesh.count; i++) {
    plumeMesh.getMatrixAt(i, mat);
    plumePositions.push(new THREE.Vector3().setFromMatrixPosition(mat));
  }
  const northCx = capytorioMachineCenterWorldX(thrNorth.gx, 4);
  const northCz = capytorioMachineCenterWorldZ(thrNorth.gz, 5);
  const eastCx = capytorioMachineCenterWorldX(thrEast.gx, 5);
  const eastCz = capytorioMachineCenterWorldZ(thrEast.gz, 4);

  const pNorth = plumePositions.find((p) => Math.abs(p.x - northCx) < 1e-3);
  const pEast = plumePositions.find((p) => Math.abs(p.z - eastCz) < 1e-3);
  assert.ok(pNorth, 'North-facing thruster plume must align with thruster X center');
  assert.ok(Math.abs(pNorth.y - 1.85) < 1e-3);
  assert.ok(pNorth.z > northCz + 5.4, 'North-facing thruster plume must extend aft (+Z)');

  assert.ok(pEast, 'East-facing thruster plume must align with thruster Z center');
  assert.ok(Math.abs(pEast.y - 1.85) < 1e-3);
  assert.ok(pEast.x < eastCx - 5.4, 'East-facing thruster plume must extend aft (-X)');

  // 4. RenderView exposes live orbital/transit telemetry, structural hull keel, dual-layer core & velocity streaks
  assert.equal(rv.locationPlanetId, 'capys_world');
  assert.equal(rv.destinationPlanetId, null);
  assert.equal(rv.solarPowerPct, 300);
  const internals = renderer as unknown as {
    voidPlane?: unknown;
    foundationUnderSkirtMesh: THREE.InstancedMesh;
    plumeCoreMesh: THREE.InstancedMesh;
    streakMesh: THREE.InstancedMesh;
  };
  assert.equal(internals.voidPlane, undefined, 'Legacy opaque-no-depthWrite voidPlane must be removed');
  assert.equal(internals.foundationUnderSkirtMesh.count, foundationMesh.count);
  assert.equal(internals.plumeCoreMesh.count, 2);

  const scaleA = new THREE.Vector3();
  const scaleB = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  internals.streakMesh.getMatrixAt(0, mat);
  mat.decompose(pos, quat, scaleA);
  (rv as { velocityKmPerSec: number }).velocityKmPerSec = 379;
  (rv as { inTransit: boolean }).inTransit = true;
  (rv as { destinationPlanetId: string | null }).destinationPlanetId = 'lava_world';
  renderer.sync(snapshot.surfaceId, spaceEngine, platEngine, CAPYTORIO_WORLD_ORIGIN_X, 0, 0.016, 1.5, true);
  internals.streakMesh.getMatrixAt(0, mat);
  mat.decompose(pos, quat, scaleB);
  assert.ok(scaleB.z > scaleA.z * 5, `Transit streaks should elongate with velocity (${scaleA.z} -> ${scaleB.z})`);

  // Verify streak wraparound continuity across >290m scroll distance (zero periodic simultaneous teleport!)
  const prevZ = new Float32Array(internals.streakMesh.count);
  for (let i = 0; i < prevZ.length; i++) {
    internals.streakMesh.getMatrixAt(i, mat);
    pos.setFromMatrixPosition(mat);
    prevZ[i] = pos.z;
  }
  const spanZ = 290;
  for (let step = 0; step < 60; step++) {
    renderer.sync(snapshot.surfaceId, spaceEngine, platEngine, CAPYTORIO_WORLD_ORIGIN_X, 0, 0.05, 1.5 + step * 0.05, true);
    let wrappedCount = 0;
    for (let i = 0; i < prevZ.length; i++) {
      internals.streakMesh.getMatrixAt(i, mat);
      pos.setFromMatrixPosition(mat);
      const dz = pos.z - prevZ[i];
      if (dz < 0) {
        // Wrapped from +halfZ edge back to -halfZ edge: true forward delta modulo spanZ must be small & positive
        const wrappedStep = dz + spanZ;
        assert.ok(
          wrappedStep > 0 && wrappedStep < 25,
          `Streak ${i} teleported mid-viewport (dz=${dz}, wrappedStep=${wrappedStep})`
        );
        wrappedCount++;
      } else {
        assert.ok(dz > 0 && dz < 25, `Streak ${i} jumped unexpectedly (dz=${dz})`);
      }
      prevZ[i] = pos.z;
    }
    assert.ok(
      wrappedCount < prevZ.length * 0.3,
      `Too many streaks wrapped simultaneously on frame ${step} (${wrappedCount}/${prevZ.length})`
    );
  }

  // 5. PlayStyleManager source guard & SeamlessUniverseSimulator yellow-ring removal guard
  const playStyleSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.ok(
    playStyleSrc.includes('this.isViewingCapytorioSpacePlatform()') &&
      playStyleSrc.includes('this.seamlessUniverse.updateForSpacePlatformView('),
    'PlayStyleManager must guard sky dome on Space Platforms and drive SeamlessUniverseSimulator.updateForSpacePlatformView'
  );
  const universeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/universe/SeamlessUniverseSimulator.ts'),
    'utf8'
  );
  assert.equal(
    universeSrc.includes('SpacePlatformDestRing'),
    false,
    'Yellow destination planet ring (SpacePlatformDestRing) must remain removed'
  );

  // 6. Verify 4x4 PBR deck textures & topology-aware 3D perimeter hull bulkheads/ribs/trusses/corners
  const deckMat = foundationMesh.material as THREE.MeshStandardMaterial;
  assert.ok(deckMat.map && deckMat.normalMap && deckMat.roughnessMap && deckMat.metalnessMap);
  assert.equal((deckMat.map.image as { width: number }).width, 512);
  const hullInternals = renderer as unknown as {
    edgeBulkheadMesh: THREE.InstancedMesh;
    edgeRibMesh: THREE.InstancedMesh;
    edgeTrussMesh: THREE.InstancedMesh;
    edgeCornerMesh: THREE.InstancedMesh;
  };
  assert.ok(hullInternals.edgeBulkheadMesh.count >= 40, 'Exposed outer edges must have 3D hull bulkheads');
  assert.equal(hullInternals.edgeRibMesh.count, hullInternals.edgeBulkheadMesh.count);
  assert.equal(hullInternals.edgeTrussMesh.count, hullInternals.edgeBulkheadMesh.count);
  assert.ok(hullInternals.edgeCornerMesh.count >= 4, 'Outer corners must have reinforced armored gussets');

  // Verify every underside perimeter truss braces symmetrically inward toward its owning tile (N/S/W/E)
  const topPt = new THREE.Vector3();
  const botPt = new THREE.Vector3();
  const midPt = new THREE.Vector3();
  const tilePos = new THREE.Vector3();
  const tileCentersX = new Float32Array(foundationMesh.count);
  const tileCentersZ = new Float32Array(foundationMesh.count);
  for (let t = 0; t < foundationMesh.count; t++) {
    foundationMesh.getMatrixAt(t, mat);
    tilePos.setFromMatrixPosition(mat);
    tileCentersX[t] = tilePos.x;
    tileCentersZ[t] = tilePos.z;
  }
  for (let i = 0; i < hullInternals.edgeTrussMesh.count; i++) {
    hullInternals.edgeTrussMesh.getMatrixAt(i, mat);
    midPt.setFromMatrixPosition(mat);
    topPt.set(0, 0.36, 0).applyMatrix4(mat);
    botPt.set(0, -0.36, 0).applyMatrix4(mat);
    let bestIdx = 0;
    let bestD2 = Infinity;
    for (let t = 0; t < tileCentersX.length; t++) {
      const dx = midPt.x - tileCentersX[t];
      const dz = midPt.z - tileCentersZ[t];
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = t;
      }
    }
    const tx = tileCentersX[bestIdx];
    const tz = tileCentersZ[bestIdx];
    const topDistSq = (topPt.x - tx) ** 2 + (topPt.z - tz) ** 2;
    const botDistSq = (botPt.x - tx) ** 2 + (botPt.z - tz) ** 2;
    assert.ok(
      topDistSq > botDistSq + 0.25,
      `Underside truss #${i} must brace inward toward its tile (topDistSq=${topDistSq.toFixed(3)}, botDistSq=${botDistSq.toFixed(3)})`
    );
  }

  renderer.dispose();
});

test('Regression: Quickbar launchRocketManual() wires universeHost/createSurfaceEngine and never silently consumes pocket rocket_part', () => {
  const { orbitalLogistics, capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  capys_world.unlockedTechs.add('rocket_silo');
  capys_world.unlockedTechs.add('space_platform');

  const spot = findDryRect(capys_world, 9, 9, 10, 10);
  const silo = capys_world.placeMachine('rocket_silo', spot.gx, spot.gz, 0, 'rocket_part').machine!;
  orbitalLogistics.onSiloRocketPartCrafted(silo, 50);

  // 1. Failing ready 9x9 silo (cargo with no orbiting platform) must NOT silently consume pocket rocket_part
  const prevParts = capys_world.getPocketItemCount('rocket_part');
  capys_world.addPocketItem('rocket_part', 3);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', 20).ok, true);
  const failRes = capys_world.launchRocketManual(undefined, universe, createSurfaceEngine);
  assert.equal(failRes.ok, false);
  assert.ok(failRes.reason?.toLowerCase().includes('space platform'));
  assert.equal(
    capys_world.getPocketItemCount('rocket_part'),
    prevParts + 3,
    'Pocket rocket_part must NOT be consumed when ready 9x9 silo fails'
  );

  // 2. Unload iron_plate, load space_platform_starter_pack -> Quickbar launchRocketManual founds space_platform_1!
  orbitalLogistics.unloadItemFromSiloCargo(silo, 'iron_plate', 20);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'space_platform_starter_pack', 1).ok, true);
  const foundRes = capys_world.launchRocketManual(undefined, universe, createSurfaceEngine);
  assert.equal(foundRes.ok, true, `Expected Quickbar launch to found Space Platform: ${foundRes.reason}`);
  assert.equal(foundRes.foundedPlatformId, 'space_platform_1');
  assert.ok(universe.getSurfaceEngine('space_platform_1'));

  // 3. Reset silo, load iron_plate cargo -> Quickbar launchRocketManual delivers cargo to orbiting hub!
  for (let i = 0; i < 30; i++) orbitalLogistics.stepSiloTimers(capys_world, 0.25);
  orbitalLogistics.onSiloRocketPartCrafted(silo, 50);
  assert.equal(orbitalLogistics.loadItemIntoSiloCargo(silo, 'iron_plate', 35).ok, true);
  const cargoRes = capys_world.launchRocketManual(undefined, universe, createSurfaceEngine);
  assert.equal(cargoRes.ok, true, `Expected Quickbar launch to deliver orbital cargo: ${cargoRes.reason}`);
  assert.equal(cargoRes.deliveredCount, 35);
  const hub = universe.getSurfaceEngine('space_platform_1')!.getMachineAt(-4, -4)!;
  assert.equal(hub.outputBuffer.iron_plate, 35);
});

test('Regression: Background worker checkpointing closes save gap and preserves pocket/techs on planet return', async () => {
  // In-process deterministic worker matching capytorioBackgroundSim.worker.ts checkpoint protocol
  const createInProcessBgWorker = (): CapytorioBgWorkerLike => {
    const workerSurfaces = new Map<
      CapytorioSurfaceId,
      { engine: CapytorioFactoryEngine; lastSteppedSimSec: number; lastCheckpointSimSec: number }
    >();
    const worker: CapytorioBgWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(msg: CapytorioBgSimInboundMessage) {
        if (msg.type === 'register_surface') {
          const eng = new CapytorioFactoryEngine();
          eng.surfaceId = msg.surfaceId;
          eng.sausageDogsEnabled = msg.surfaceId === 'capys_world';
          eng.hydrate(msg.state);
          workerSurfaces.set(msg.surfaceId, {
            engine: eng,
            lastSteppedSimSec: msg.simSec ?? 0,
            lastCheckpointSimSec: msg.simSec ?? 0,
          });
          return;
        }
        if (msg.type === 'unregister_surface') {
          workerSurfaces.delete(msg.surfaceId);
          return;
        }
        if (msg.type === 'step_tick') {
          const summaries: Extract<CapytorioBgSimOutboundMessage, { type: 'summaries_ready' }>['summaries'] = [];
          const checkpoints: NonNullable<
            Extract<CapytorioBgSimOutboundMessage, { type: 'summaries_ready' }>['checkpoints']
          > = [];
          for (const [sid, entry] of workerSurfaces.entries()) {
            let rem = msg.dtSec;
            while (rem > 1e-4) {
              const q = Math.min(0.1, rem);
              entry.engine.step(q);
              rem -= q;
            }
            entry.lastSteppedSimSec = msg.universeSimSec;
            summaries.push({
              surfaceId: sid,
              machineCount: entry.engine.machines.size,
              powerSupplyMw: entry.engine.powerSupplyMw,
              powerDemandMw: entry.engine.powerDemandMw,
              totalProduced: entry.engine.getTotalProduced(),
              score: entry.engine.getScore(),
              lastSteppedSimSec: entry.lastSteppedSimSec,
            });
            if (msg.includeCheckpoints || entry.lastSteppedSimSec - entry.lastCheckpointSimSec >= 4.0) {
              entry.lastCheckpointSimSec = entry.lastSteppedSimSec;
              const state = entry.engine.serializeSurface();
              checkpoints.push({ surfaceId: sid, state, lastSteppedSimSec: entry.lastSteppedSimSec });
            }
          }
          worker.onmessage?.({
            data: {
              type: 'summaries_ready',
              summaries,
              ...(checkpoints.length > 0 ? { checkpoints } : {}),
            },
          } as MessageEvent<CapytorioBgSimOutboundMessage>);
          return;
        }
        if (msg.type === 'extract_surface') {
          const entry = workerSurfaces.get(msg.surfaceId);
          const state = entry ? entry.engine.serializeSurface() : null;
          workerSurfaces.delete(msg.surfaceId);
          queueMicrotask(() => {
            worker.onmessage?.({
              data: {
                type: 'surface_extracted',
                requestId: msg.requestId,
                surfaceId: msg.surfaceId,
                state,
                lastSteppedSimSec: entry?.lastSteppedSimSec,
              },
            } as MessageEvent<CapytorioBgSimOutboundMessage>);
          });
          return;
        }
        if (msg.type === 'snapshot_all') {
          const snapshots = Array.from(workerSurfaces.entries()).map(([sid, entry]) => {
            const state = entry.engine.serializeSurface();
            return { surfaceId: sid, state, lastSteppedSimSec: entry.lastSteppedSimSec };
          });
          queueMicrotask(() => {
            worker.onmessage?.({
              data: { type: 'snapshots_ready', requestId: msg.requestId, snapshots },
            } as MessageEvent<CapytorioBgSimOutboundMessage>);
          });
        }
      },
      terminate() {
        workerSurfaces.clear();
      },
    };
    return worker;
  };

  const bridge = new CapytorioBackgroundSimBridge(createInProcessBgWorker);
  const capys_world = new CapytorioFactoryEngine();
  capys_world.resetToBlankStarterField();
  capys_world.freeBuildMode = true;

  // Build a fueled stone furnace on Capys World ready to smelt iron_ore -> iron_plate
  const spot = findDryRect(capys_world, 3, 3, 6, 6);
  const furnace = capys_world.placeMachine('stone_furnace', spot.gx, spot.gz, 0).machine!;
  furnace.inputBuffer.iron_ore = 20;
  furnace.inputBuffer.coal = 10;
  assert.equal(furnace.outputBuffer.iron_plate ?? 0, 0);

  // Zero Space Platforms -> switching to Lava World offloads Capys World to the background worker
  const universe = new CapytorioUniverseManager(capys_world, 'capys_world', null, bridge);
  const lava_world = new CapytorioFactoryEngine();
  lava_world.surfaceId = 'lava_world';
  lava_world.sausageDogsEnabled = false;
  lava_world.resetToBlankStarterField();
  lava_world.freeBuildMode = true;
  universe.registerSurface('lava_world', lava_world, true);
  universe.setPhysicalSurfaceId('lava_world');
  assert.equal(universe.getOffThreadBackgroundSurfaceCount(), 1, 'Capys World must offload to background worker');

  // Step 5+ seconds of sim time while on Lava World so worker smelts plates and emits checkpoints
  const prevCpVer = universe.getBackgroundCheckpointVersion();
  for (let i = 0; i < 30; i++) {
    universe.step(0.2);
  }
  assert.ok(
    universe.getBackgroundCheckpointVersion() > prevCpVer,
    'Worker checkpoints must bump backgroundCheckpointVersion so autosave triggers'
  );

  // Main-thread capys_world copy is still pre-offload (0 plates), yet serializeUniverse MUST save the worker's smelted plates!
  assert.equal(furnace.outputBuffer.iron_plate ?? 0, 0);
  const savedWhileOffloaded = universe.serializeUniverse({ physicalSurfaceId: 'lava_world' });
  const savedNauvis = savedWhileOffloaded.surfaces.capys_world;
  assert.ok(savedNauvis, 'Capys World must be present in surfaces map');
  const savedFurnace = savedNauvis.machines.find((m) => m.gx === spot.gx && m.gz === spot.gz);
  assert.ok(
    (savedFurnace?.outputBuffer?.iron_plate ?? 0) >= 1,
    `serializeUniverse must capture background worker production (got ${savedFurnace?.outputBuffer?.iron_plate ?? 0})`
  );

  // Simulate player acquiring pocket items & unlocking a tech on Lava World before returning to Capys World
  capys_world.addPocketItem('steel_plate', 42);
  capys_world.unlockedTechs.add('steel_processing');
  universe.switchActiveSurface('capys_world');
  universe.setPhysicalSurfaceId('capys_world');
  await new Promise((r) => setTimeout(r, 10));

  // Returning to Capys World must BOTH hydrate the worker's smelted plates AND preserve player pocket/techs!
  const restoredFurnace = capys_world.getMachineAt(spot.gx, spot.gz)!;
  assert.ok(
    (restoredFurnace.outputBuffer.iron_plate ?? 0) >= 1,
    'Returning to offloaded planet must hydrate background worker production'
  );
  assert.equal(
    capys_world.getPocketItemCount('steel_plate'),
    42,
    'Async worker extraction must never clobber player pocketItems'
  );
  assert.ok(
    capys_world.unlockedTechs.has('steel_processing'),
    'Async worker extraction must never clobber unlockedTechs'
  );

  universe.dispose();
  setActiveCapytorioPlanet('capys_world');
});

test('Optimization & Persistence: Compact v7 save format shrinks payload, strips secondary duplicates & preserves all planets on hydrate', () => {
  const { capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  capys_world.unlockedTechs.add('logistics');
  capys_world.unlockedTechs.add('automation');
  capys_world.addPocketItem('iron_plate', 50);

  // Place a mix of starter belts, poles, inserter, chest, and non-starter assembler on Capys World
  const origin = findDryRect(capys_world, 14, 6, 4, 4);
  for (let i = 0; i < 10; i++) {
    assert.equal(capys_world.placeMachine('transport_belt', origin.gx + i, origin.gz, 1).ok, true);
  }
  const beltWithItem = capys_world.getMachineAt(origin.gx, origin.gz)!;
  beltWithItem.beltItems.push({ item: 'iron_plate', progress: 0.4, lane: 0 });
  beltWithItem.beltItems.push({ item: 'copper_plate', progress: 0.7, lane: 1 });

  const asm = capys_world.placeMachine('assembling_machine_2', origin.gx, origin.gz + 2, 0, 'iron_gear_wheel').machine!;
  asm.outputBuffer.iron_gear_wheel = 12;

  // Register Lava World with machines too (ensuring non-Capys World sausageDogsEnabled=false never drops machines)
  const lava_world = createSurfaceEngine('lava_world', universe.getSurfaceProperties('lava_world'));
  lava_world.sausageDogsEnabled = false;
  lava_world.resetToBlankStarterField();
  lava_world.unlockedTechs.add('logistics');
  lava_world.unlockedTechs.add('automation');
  lava_world.addPocketItem('iron_plate', 50);
  setActiveCapytorioPlanet('lava_world');
  const vSpot = findDryRect(lava_world, 6, 6, 6, 6);
  assert.equal(lava_world.placeMachine('transport_belt', vSpot.gx, vSpot.gz, 1).ok, true);
  assert.equal(lava_world.placeMachine('assembling_machine_2', vSpot.gx + 2, vSpot.gz, 0, 'iron_gear_wheel').ok, true);
  setActiveCapytorioPlanet('capys_world');
  universe.registerSurface('lava_world', lava_world, false);

  const compactSaved = universe.serializeUniverse();
  const compactJson = JSON.stringify(compactSaved);

  // Verify precomputed manifest counts total machines across both surfaces
  assert.equal(compactSaved.meta.totalMachineCount, capys_world.machines.size + lava_world.machines.size);
  assert.deepEqual(compactSaved.meta.requiredTiers.planets, ['lava_world']);

  // Verify default fields are omitted on starter belts
  const emptyBeltRaw = compactSaved.surfaces.capys_world.machines.find(
    (m) => m.gx === origin.gx + 1 && m.gz === origin.gz
  )!;
  assert.equal(emptyBeltRaw.variantItemId, undefined, 'Starter variantItemId omitted when default');
  assert.equal(emptyBeltRaw.tierMult, undefined, 'Default tierMult omitted');
  assert.equal(emptyBeltRaw.inputBuffer, undefined, 'Empty inputBuffer omitted');
  assert.equal(emptyBeltRaw.outputBuffer, undefined, 'Empty outputBuffer omitted');
  assert.equal(emptyBeltRaw.beltItems, undefined, 'Empty beltItems omitted');

  // Verify lane-0 is omitted while lane-1 is preserved
  const loadedBeltRaw = compactSaved.surfaces.capys_world.machines.find(
    (m) => m.gx === origin.gx && m.gz === origin.gz
  )!;
  assert.equal(loadedBeltRaw.beltItems?.[0].lane, undefined);
  assert.equal(loadedBeltRaw.beltItems?.[1].lane, 1);

  // Verify surface snapshot structurally omits player-global keys
  const vulcChild = compactSaved.surfaces.lava_world as unknown as Record<string, unknown>;
  assert.ok(vulcChild);
  assert.equal('unlockedTechs' in vulcChild, false, 'Surface snapshot must omit unlockedTechs');
  assert.equal('pocketItems' in vulcChild, false, 'Surface snapshot must omit pocketItems');

  // Compare byte size against verbose machine representation
  const verboseCopy = structuredClone(compactSaved);
  verboseCopy.surfaces.capys_world.machines = verboseCopy.surfaces.capys_world.machines.map((m, idx) => ({
    id: idx + 1,
    variantItemId: m.variantItemId ?? 'transport_belt',
    tierMult: m.tierMult ?? 1,
    inputBuffer: m.inputBuffer ?? {},
    outputBuffer: m.outputBuffer ?? {},
    beltItems: m.beltItems ?? [],
    ...m,
  }));
  const verboseJson = JSON.stringify(verboseCopy);
  assert.ok(
    compactJson.length < verboseJson.length * 0.85,
    `Compact Envelope v1 save (${compactJson.length} B) must be meaningfully smaller than verbose (${verboseJson.length} B)`
  );

  // Hydrate compact save into fresh universe and verify 100% fidelity on BOTH planets
  const h2 = createSpaceHarness();
  h2.universe.hydrateUniverse(JSON.parse(compactJson), h2.createSurfaceEngine);
  const rNauvis = h2.universe.getSurfaceEngine('capys_world')!;
  const rVulc = h2.universe.getSurfaceEngine('lava_world')!;
  assert.equal(rNauvis.machines.size, capys_world.machines.size);
  assert.equal(rNauvis.getMachineAt(origin.gx, origin.gz)?.beltItems.length, 2);
  assert.equal(rNauvis.getMachineAt(origin.gx, origin.gz)?.beltItems[0].lane, 0);
  assert.equal(rNauvis.getMachineAt(origin.gx, origin.gz)?.beltItems[1].lane, 1);
  assert.equal(rNauvis.getMachineAt(origin.gx, origin.gz + 2)?.outputBuffer.iron_gear_wheel, 12);
  assert.equal(rVulc.machines.size, lava_world.machines.size, 'Lava World machines must survive hydrate intact');
  assert.ok(rVulc.unlockedTechs.has('automation'), 'Shared research must resync to Lava World on hydrate');
  setActiveCapytorioPlanet('capys_world');
});

test('Regression: multi-planet save reload & switch preserves blueprints, equipmentGrid, activeTechId, techDelivered, recentTools & altModeEnabled=false', () => {
  const { capys_world, universe, createSurfaceEngine, spaceEngine, orbitalLogistics, triggerTechs } =
    createSpaceHarness();

  capys_world.altModeEnabled = false;
  capys_world.unlockedTechs.add('automation');
  capys_world.blueprintLibrary = [
    {
      id: 'bp_smelter_1',
      label: 'Iron Smelter Row',
      sourceMode: 'copy',
      createdAt: 1000,
      width: 3,
      height: 3,
      entries: [{ toolId: 'stone_furnace', baseType: 'furnace', dx: 0, dz: 0, dir: 0 }],
    },
  ];
  capys_world.equipmentGrid.armorId = 'power_armor';
  capys_world.equipmentGrid.modules = [{ id: 'exoskeleton_equipment', x: 0, y: 0 }];
  capys_world.equipmentGrid.storedEnergyMj = 14.5;
  capys_world.selectActiveTech('logistics');
  // Seed partial tech delivery & custom quickbar pin
  const baseHydrate = capys_world.serialize();
  capys_world.hydrate({
    ...baseHydrate,
    player: {
      ...baseHydrate.player,
      techDelivered: { automation_science_pack: 7 },
      recentTools: ['fast_transport_belt', 'inserter', 'stone_furnace'],
    },
  });
  capys_world.addCompletedMilestones(['milestone_custom_test']);

  // Register visited Lava World surface and serialize compact multi-planet universe
  const lava_world = createSurfaceEngine('lava_world', universe.getSurfaceProperties('lava_world'));
  lava_world.resetToBlankStarterField();
  universe.registerSurface('lava_world', lava_world, false);

  const saved = JSON.parse(JSON.stringify(universe.serializeUniverse()));
  assert.equal(saved.player.altModeEnabled, false, 'Explicit altModeEnabled=false must be persisted');
  assert.equal(
    'blueprintLibrary' in saved.surfaces.lava_world,
    false,
    'Surface snapshot must not duplicate blueprintLibrary'
  );

  // Hydrate into a fresh universe and verify altModeEnabled=false and shared state on BOTH planets
  const h2 = createSpaceHarness();
  h2.universe.hydrateUniverse(saved, h2.createSurfaceEngine);
  const rNauvis = h2.universe.getSurfaceEngine('capys_world')!;
  const rVulc = h2.universe.getSurfaceEngine('lava_world')!;

  assert.equal(rNauvis.altModeEnabled, false, 'altModeEnabled=false must survive reload');
  assert.equal(rVulc.blueprintLibrary.length, 1, 'Lava World must receive blueprintLibrary on hydrate');
  assert.equal(rVulc.blueprintLibrary[0].label, 'Iron Smelter Row');
  assert.equal(rVulc.equipmentGrid.armorId, 'power_armor', 'Lava World must receive equipmentGrid armor on hydrate');
  assert.equal(rVulc.equipmentGrid.modules.length, 1);
  assert.equal(rVulc.getUiSnapshot().activeTechId, 'logistics', 'Lava World must receive activeTechId on hydrate');
  assert.equal(rVulc.serialize().player.techDelivered.automation_science_pack, 7);
  assert.equal(rVulc.getUiSnapshot().recentTools[0], 'fast_transport_belt');
  assert.ok(rVulc.getCompletedMilestones().has('milestone_custom_test'));

  // Now switch physical surface to Lava World via CapytorioPlayController, re-serialize, and verify nothing was wiped
  const host = {
    capytorioEngine: rNauvis,
    capytorioUniverse: h2.universe,
    capytorioRuntime: {
      CapytorioFactoryEngine,
      setActiveCapytorioPlanet,
      createFactoryExtensions: (se: CapytorioSpacePlatformEngine | null) => ({
        spacePlatformEngine: se ?? spaceEngine,
        orbitalLogistics,
        triggerTechs,
      }),
    },
    capytorioRenderer: {
      planetarySurfaceLayer: {
        requestPlanetMapForPlanet: () => {},
        getBakedPlanetMap: () => null,
      },
      sync: () => {},
    },
    capytorioGroup: { visible: true },
    capytorioStepCallbacks: undefined,
    activeCapytorioPlanetId: 'capys_world' as const,
    heroLocalPos: { x: 0, z: 0 },
    heroCapy: { visible: true },
    ufoFlightState: { phase: 'parked_on_ground' },
    settings: { capytorioPeacefulSausageDogs: false },
    callbacks: {},
    seamlessUniverse: { setFocusedCapytorioPlanet: () => {} },
    ensureCapytorioRenderer: () => null,
    emitCapytorioSnapshot: () => {},
    markCapytorioDirty: () => {},
    emitTelemetry: () => {},
    addCameraTrauma: () => {},
    vfxEngine: null,
  };
  const controller = new CapytorioPlayController(
    host as unknown as ConstructorParameters<typeof CapytorioPlayController>[0]
  );
  controller.switchCapytorioPlanetSurface('lava_world');

  const savedOnVulcanus = JSON.parse(JSON.stringify(h2.universe.serializeUniverse()));
  assert.equal(savedOnVulcanus.universe.activeSurfaceId, 'lava_world');
  assert.equal(
    savedOnVulcanus.player.blueprintLibrary?.length,
    1,
    'Blueprints must survive switching to Lava World and resaving'
  );
  assert.equal(savedOnVulcanus.player.equipmentGrid?.armorId, 'power_armor');
  assert.equal(savedOnVulcanus.player.activeTechId, 'logistics');
  assert.equal(savedOnVulcanus.player.techDelivered?.automation_science_pack, 7);
  assert.equal(savedOnVulcanus.player.recentTools?.[0], 'fast_transport_belt');
  setActiveCapytorioPlanet('capys_world');
});

test('Regression (Bug 2): heroWeaponLoadout, equipmentGrid.shieldHp, and deep-cloned blueprintLibrary survive switchActiveSurface() and serializeUniverse()', () => {
  const { capys_world, universe, createSurfaceEngine } = createSpaceHarness();
  capys_world.freeBuildMode = true;

  // 1. Configure custom 3-slot hero weapon loadout (active slot 1)
  capys_world.heroWeaponLoadout.slots[0] = { weaponId: 'submachine_gun', ammoId: 'piercing_rounds_magazine' };
  capys_world.heroWeaponLoadout.slots[1] = { weaponId: 'rocket_launcher', ammoId: 'rocket' };
  capys_world.heroWeaponLoadout.slots[2] = { weaponId: 'teslagun', ammoId: 'tesla_ammo' };
  capys_world.heroWeaponLoadout.activeSlotIndex = 1;

  // 2. Equip armor with Energy Shield MK2 + Battery and set partial shield HP
  capys_world.equipmentGrid.armorId = 'power_armor_mk2';
  capys_world.equipmentGrid.modules = [
    { id: 'energy_shield_mk2_equipment', x: 0, y: 0 },
    { id: 'battery_mk2_equipment', x: 2, y: 0 },
  ];
  capys_world.equipmentGrid.storedEnergyMj = 82.5;
  capys_world.equipmentGrid.shieldHp = 137.5;

  // 3. Seed a Factorio 2.0/2.1 blueprint with nested mutable arrays & objects
  capys_world.blueprintLibrary = [
    {
      id: 'bp_multi_planet_test',
      label: 'Rail + Wire + Parameter Blueprint',
      sourceMode: 'import',
      createdAt: 1700000000000,
      width: 6,
      height: 4,
      entries: [
        {
          dx: 0,
          dz: 0,
          toolId: 'fast_inserter',
          baseType: 'inserter',
          dir: 1,
          inserterFilters: ['iron_plate'],
          modules: ['speed_module'],
        },
      ],
      rails: [{ kind: 'rail', dx: 0, dz: 2, dir16: 4, elevated: false, railKind: 'straight' }],
      wires: [{ fromIndex: 0, fromConnector: 1, toIndex: 0, toConnector: 3 }],
      tiles: [{ dx: 0, dz: 0, name: 'refined-concrete' }],
      schedules: [
        {
          locomotiveIndices: [0],
          schedule: {
            stops: [{ stationName: 'Iron Drop', waitConditions: [{ type: 'empty_cargo' }] }],
            interrupts: [],
          },
          groupName: 'Iron Express',
          color: { r: 0.9, g: 0.2, b: 0.1, a: 1 },
        },
      ],
      snapToGrid: { x: 4, y: 4, absolute: true, offsetX: 1, offsetY: 2 },
      parameters: [{ id: 'parameter-0', name: 'Target Ore', type: 'id', defaultValue: 'iron-ore' }],
      bookPath: ['Starter Book', 'Rails'],
    },
  ];

  // Register Lava World and switch active surface directly via UniverseManager.switchActiveSurface()
  const lava_world = createSurfaceEngine('lava_world', universe.getSurfaceProperties('lava_world'));
  lava_world.resetToBlankStarterField();
  universe.registerSurface('lava_world', lava_world, false);
  assert.equal(universe.switchActiveSurface('lava_world'), true);

  // Verify heroWeaponLoadout & shieldHp survived surface switch
  assert.equal(lava_world.heroWeaponLoadout.activeSlotIndex, 1);
  assert.equal(lava_world.heroWeaponLoadout.slots[0].weaponId, 'submachine_gun');
  assert.equal(lava_world.heroWeaponLoadout.slots[1].weaponId, 'rocket_launcher');
  assert.equal(lava_world.heroWeaponLoadout.slots[1].ammoId, 'rocket');
  assert.equal(lava_world.heroWeaponLoadout.slots[2].weaponId, 'teslagun');
  assert.equal(lava_world.equipmentGrid.shieldHp, 137.5, 'equipmentGrid.shieldHp must persist across switchActiveSurface()');

  // Verify deep clone isolation on all nested blueprint sub-arrays/objects
  const vBp = lava_world.blueprintLibrary[0];
  const nBp = capys_world.blueprintLibrary[0];
  assert.ok(vBp && nBp);
  vBp.entries[0].inserterFilters!.push('copper_plate');
  vBp.wires!.push({ fromIndex: 0, fromConnector: 2, toIndex: 0, toConnector: 4 });
  vBp.tiles!.push({ dx: 1, dz: 1, name: 'concrete' });
  vBp.rails!.push({ kind: 'rail', dx: 2, dz: 2, dir16: 4, elevated: false, railKind: 'straight' });
  vBp.schedules![0].locomotiveIndices.push(1);
  vBp.parameters![0].defaultValue = 'copper-ore';
  vBp.bookPath!.push('Nested');

  assert.deepEqual(nBp.entries[0].inserterFilters, ['iron_plate'], 'Blueprint entry filters must not share references');
  assert.equal(nBp.wires?.length, 1, 'Blueprint wires must not share references');
  assert.equal(nBp.tiles?.length, 1, 'Blueprint tiles must not share references');
  assert.equal(nBp.rails?.length, 1, 'Blueprint rails must not share references');
  assert.deepEqual(nBp.schedules?.[0].locomotiveIndices, [0], 'Blueprint schedules must not share references');
  assert.equal(nBp.parameters?.[0].defaultValue, 'iron-ore', 'Blueprint parameters must not share references');
  assert.deepEqual(nBp.bookPath, ['Starter Book', 'Rails'], 'Blueprint bookPath must not share references');

  // Verify serializeUniverse() preserves heroWeaponLoadout in player and omits it from surface snapshots
  const serialized = universe.serializeUniverse({ physicalSurfaceId: 'capys_world' });
  assert.equal(serialized.player.heroWeaponLoadout?.activeSlotIndex, 1);
  assert.equal(serialized.player.heroWeaponLoadout?.slots[1]?.weaponId, 'rocket_launcher');
  assert.equal(serialized.player.equipmentGrid?.shieldHp, 137.5);
  assert.equal(
    'heroWeaponLoadout' in (serialized.surfaces.lava_world as unknown as Record<string, unknown>),
    false,
    'Surface snapshots must not duplicate heroWeaponLoadout'
  );

  // Verify UI snapshot clone preserves rails, wires, tiles, schedules, parameters & bookPath
  const uiSnap = capys_world.getUiSnapshot();
  assert.equal(uiSnap.blueprintLibrary[0]?.wires?.length, 1);
  assert.equal(uiSnap.blueprintLibrary[0]?.tiles?.length, 1);
  assert.equal(uiSnap.blueprintLibrary[0]?.rails?.length, 1);
  assert.equal(uiSnap.blueprintLibrary[0]?.schedules?.length, 1);
  assert.equal(uiSnap.blueprintLibrary[0]?.parameters?.length, 1);
  assert.deepEqual(uiSnap.blueprintLibrary[0]?.bookPath, ['Starter Book', 'Rails']);

  setActiveCapytorioPlanet('capys_world');
});

test('Wave 5.1: Orbital cargo_bay scales bonus slots with quality (20 / 26 / 32 / 38 / 50) on linked pads & hubs', async () => {
  const { getCapytorioCargoBaySlotBonus, CapytorioOrbitalLogistics } = await import(
    '../space/CapytorioOrbitalLogistics'
  );
  assert.equal(getCapytorioCargoBaySlotBonus('normal'), 20);
  assert.equal(getCapytorioCargoBaySlotBonus('uncommon'), 26);
  assert.equal(getCapytorioCargoBaySlotBonus('rare'), 32);
  assert.equal(getCapytorioCargoBaySlotBonus('epic'), 38);
  assert.equal(getCapytorioCargoBaySlotBonus('legendary'), 50);

  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  const pad = engine.placeMachine('cargo_landing_pad', 0, 0, 0).machine!;
  assert.ok(pad);
  const orbital = new CapytorioOrbitalLogistics();
  const baseCluster = orbital.resolveCargoClusterForMachine(engine, pad)!;
  assert.ok(baseCluster);
  assert.equal(baseCluster.totalSlots, baseCluster.baseSlots);

  // Adjacent Legendary cargo_bay (4x4 right next to 8x8 landing pad at x=8, z=0) -> +50 slots
  const legBay = engine.placeMachine('cargo_bay', 8, 0, 0, undefined, undefined, 'legendary').machine!;
  assert.ok(legBay);
  const legCluster = orbital.resolveCargoClusterForMachine(engine, pad)!;
  assert.equal(
    legCluster.totalSlots - legCluster.baseSlots,
    50,
    'Legendary cargo_bay linked to landing pad must add 50 slots'
  );

  // Chain an Uncommon cargo_bay adjacent to the Legendary bay (x=12, z=0) -> +26 more slots = 76
  const uncBay = engine.placeMachine('cargo_bay', 12, 0, 0, undefined, undefined, 'uncommon').machine!;
  assert.ok(uncBay);
  const chainedCluster = orbital.resolveCargoClusterForMachine(engine, pad)!;
  assert.equal(
    chainedCluster.totalSlots - chainedCluster.baseSlots,
    76,
    'Chained Legendary + Uncommon cargo bays must sum to 76 bonus slots'
  );
});

// ============================================================================
// Feature #11 — Multi-Stop Space Platform Schedule (F11-T1-01..05 & F11-T2-01..06)
// ============================================================================

function setupFueledTransportShip() {
  const h = createSpaceHarness();
  const created = h.spaceEngine.createPlatformFromStarterPack(
    'capys_world',
    h.universe,
    h.createSurfaceEngine,
    'Schedule Express'
  );
  const sid = created.snapshot.surfaceId;
  const plat = created.engine;
  for (let gx = -5; gx <= 4; gx++) {
    for (let gz = 5; gz <= 10; gz++) {
      h.spaceEngine.placeFoundationTile(sid, gx, gz);
    }
  }
  const t1 = plat.placeMachine('thruster', -4, 5, 0).machine!;
  const t2 = plat.placeMachine('thruster', 0, 5, 0).machine!;
  assert.ok(t1 && t2);
  plat.step(0.1);

  const fuelThrusters = () => {
    for (const t of [t1, t2]) {
      const fSeg = plat.fluidNetwork.getMachineBoxSegment(t.id, 0);
      const oSeg = plat.fluidNetwork.getMachineBoxSegment(t.id, 1);
      if (fSeg) plat.fluidNetwork.pushFluidToSegment(fSeg.segmentId, 'thruster_fuel', 250, 25);
      if (oSeg) plat.fluidNetwork.pushFluidToSegment(oSeg.segmentId, 'thruster_oxidizer', 250, 25);
    }
  };

  return { ...h, sid, plat, t1, t2, fuelThrusters };
}

test('F11-T1-01: Two-stop round-trip time_elapsed schedule capys_world <-> lava_world wraps cleanly', () => {
  const rig = setupFueledTransportShip();
  try {
    const arrivals: string[] = [];
    const callbacks: CapytorioStepCallbacks = {
      onSpacePlatformArrived: (_sid, planetId) => arrivals.push(planetId),
    };

    const ok = rig.spaceEngine.setPlatformSchedule(
      rig.sid,
      [
        { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 2 },
        { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 2 },
      ],
      false
    );
    assert.equal(ok, true);

    // Hold for 1.5s -> must still be parked at capys_world
    for (let i = 0; i < 6; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25, callbacks);
    }
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.inTransit, false);

    // Step until Lava World arrival
    let lavaSnapSolar = 0;
    for (let i = 0; i < 600 && arrivals.length < 1; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25, callbacks);
    }
    assert.equal(arrivals[0], 'lava_world');
    const atLava = rig.spaceEngine.getPlatform(rig.sid)!;
    lavaSnapSolar = atLava.solarPowerPct;
    assert.equal(lavaSnapSolar, 600);
    assert.equal(rig.universe.visitedPlanets.has('lava_world'), true);
    assert.equal(atLava.scheduleIndex, 1);

    // Continue stepping through 2s wait at Lava World and return leg to Capys World
    for (let i = 0; i < 600 && arrivals.length < 2; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25, callbacks);
    }
    assert.deepEqual(arrivals, ['lava_world', 'capys_world']);
    const backHome = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(backHome.locationPlanetId, 'capys_world');
    assert.equal(backHome.solarPowerPct, 300);
    assert.equal(backHome.scheduleIndex, 0);
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T1-02: Three-stop cyclic route capys_world -> lava_world -> swamp_world -> capys_world with orbital solar snaps', () => {
  const rig = setupFueledTransportShip();
  try {
    rig.plat.freeBuildMode = false;
    rig.plat.unlockedTechs.add('planet_discovery_lava_world');
    rig.plat.unlockedTechs.add('planet_discovery_swamp_world');

    const arrivals: Array<{ planetId: string; solarPct: number }> = [];
    const callbacks: CapytorioStepCallbacks = {
      onSpacePlatformArrived: (sid, planetId) => {
        arrivals.push({
          planetId,
          solarPct: rig.spaceEngine.getPlatform(sid)?.solarPowerPct ?? 0,
        });
      },
    };

    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [
          { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 1 },
          { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 1 },
          { planetId: 'swamp_world', waitCondition: 'time_elapsed', waitSec: 1 },
        ],
        false
      ),
      true
    );

    for (let i = 0; i < 1800 && arrivals.length < 3; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25, callbacks);
    }

    assert.deepEqual(
      arrivals.map((a) => a.planetId),
      ['lava_world', 'swamp_world', 'capys_world']
    );
    assert.deepEqual(
      arrivals.map((a) => Math.round(a.solarPct)),
      [600, 200, 300]
    );
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T1-03: cargo_full (including attached cargo_bay slots) and cargo_empty wait-condition gating', () => {
  const rig = setupFueledTransportShip();
  try {
    // Attach a normal cargo_bay (4x4 -> +20 slots => 79 total slots) adjacent to 8x8 hub (-4,-4..3,3)
    for (let gx = 4; gx <= 7; gx++) {
      for (let gz = -4; gz <= 3; gz++) {
        rig.spaceEngine.placeFoundationTile(rig.sid, gx, gz);
      }
    }
    const bay = rig.plat.placeMachine('cargo_bay', 4, -2, 0).machine!;
    assert.ok(bay);
    const hub = rig.plat.getMachineAt(0, 0)!;
    assert.equal(hub.variantItemId, 'space_platform_hub');

    // Register Lava World with a cargo_landing_pad requesting iron_plate so drop-pods drain the hub
    setActiveCapytorioPlanet('lava_world');
    const lavaEng = rig.createSurfaceEngine('lava_world', {
      ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world,
    });
    lavaEng.resetToBlankStarterField();
    const padPos = findDryRect(lavaEng, 8, 8, -4, -4);
    const lavaPad = lavaEng.placeMachine('cargo_landing_pad', padPos.gx, padPos.gz, 0).machine!;
    assert.ok(lavaPad);
    lavaPad.orbitalRequests = [{ itemId: 'iron_plate', minCount: 8000 }];
    rig.universe.registerSurface('lava_world', lavaEng, false);

    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [
          { planetId: 'capys_world', waitCondition: 'cargo_full' },
          { planetId: 'lava_world', waitCondition: 'cargo_empty' },
        ],
        false
      ),
      true
    );

    // 5900 iron_plate fills 59 slots, NOT 79 slots (because cargo_bay added +20 slots) -> must hold!
    hub.outputBuffer.iron_plate = 5900;
    for (let i = 0; i < 12; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.hubSlotCount, 79);
    assert.equal(
      rig.spaceEngine.getPlatform(rig.sid)!.inTransit,
      false,
      'Must hold while cargo_bay slots remain partially unfilled (5900 < 7900)'
    );

    // 7899 -> 1 item shy of 79 full stacks -> still holds!
    hub.outputBuffer.iron_plate = 7899;
    rig.fuelThrusters();
    rig.universe.step(0.25);
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.inTransit, false);

    // 7900 -> all 79 slots full -> departs to Lava World!
    hub.outputBuffer.iron_plate = 7900;
    rig.fuelThrusters();
    rig.universe.step(0.25);
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.inTransit, true);
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.destinationPlanetId, 'lava_world');

    // Step until arrival at Lava World
    for (let i = 0; i < 600 && rig.spaceEngine.getPlatform(rig.sid)!.locationPlanetId !== 'lava_world'; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.locationPlanetId, 'lava_world');

    // Drop-pods drain iron_plate onto Lava World landing pad -> once empty, ship auto-departs back to Capys World!
    for (let i = 0; i < 400 && !rig.spaceEngine.getPlatform(rig.sid)!.inTransit; i++) {
      // Clear landing pad buffer if full so large cargo batch drains cleanly
      if ((lavaPad.outputBuffer.iron_plate ?? 0) > 4000) {
        lavaPad.outputBuffer.iron_plate = 100;
      }
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    const postDrain = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(hub.outputBuffer.iron_plate ?? 0, 0, 'Hub must be empty before cargo_empty departure');
    assert.equal(postDrain.inTransit, true);
    assert.equal(postDrain.destinationPlanetId, 'capys_world');
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T1-04: Pause and resume schedule control via setPlatformSchedule(sid, stops, paused)', () => {
  const rig = setupFueledTransportShip();
  try {
    const stops: CapytorioSpaceRouteStop[] = [
      { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 1 },
      { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 1 },
    ];
    assert.equal(rig.spaceEngine.setPlatformSchedule(rig.sid, stops, true), true);
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.schedulePaused, true);

    for (let i = 0; i < 40; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25); // 10 s
    }
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.inTransit, false);
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.schedulePaused, true);

    // Resume schedule -> auto-departure triggers cleanly after waitSec
    assert.equal(rig.spaceEngine.setPlatformSchedule(rig.sid, stops, false), true);
    for (let i = 0; i < 10; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.inTransit, true);
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.destinationPlanetId, 'lava_world');
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T1-05: Mid-wait and mid-transit serialize/sanitize/hydrate preserves schedule + controller wiring works', () => {
  const rig = setupFueledTransportShip();
  const h2 = createSpaceHarness();
  try {
    // Also verify CapytorioPlayController.setSpacePlatformSchedule wiring
    const ctrl = new CapytorioPlayController({
      capytorioEngine: rig.capys_world,
      capytorioUniverse: rig.universe,
      emitCapytorioSnapshot: () => {},
      markCapytorioDirty: () => {},
      capytorioAutoSaveDirty: false,
    } as unknown as ConstructorParameters<typeof CapytorioPlayController>[0]);

    const ok = ctrl.setSpacePlatformSchedule(
      rig.sid,
      [
        { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 3 },
        { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 1 },
      ],
      false
    );
    assert.equal(ok, true);

    // Advance 1.5s mid-wait, serialize & verify scheduleWaitElapsedSec round-trips
    for (let i = 0; i < 6; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    const midWaitSaved = rig.universe.serializeUniverse();
    const midWaitSanitized = sanitizeCapytorioState(JSON.parse(JSON.stringify(midWaitSaved)))!;
    h2.universe.hydrateUniverse(midWaitSanitized, h2.createSurfaceEngine);
    const h2MidWait = h2.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(h2MidWait.schedule.length, 2);
    assert.equal(h2MidWait.scheduleIndex, 0);
    assert.equal(h2MidWait.schedulePaused, false);
    assert.ok(h2MidWait.scheduleWaitElapsedSec >= 1.4 && h2MidWait.scheduleWaitElapsedSec <= 1.6);

    // Advance rig into mid-transit to Lava World, then serialize -> sanitize -> hydrate -> complete leg
    for (let i = 0; i < 40 && !rig.spaceEngine.getPlatform(rig.sid)!.inTransit; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    for (let i = 0; i < 10; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    const preSave = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(preSave.inTransit, true);
    assert.equal(preSave.destinationPlanetId, 'lava_world');

    const saved = rig.universe.serializeUniverse();
    const sanitized = sanitizeCapytorioState(JSON.parse(JSON.stringify(saved)))!;
    h2.universe.hydrateUniverse(sanitized, h2.createSurfaceEngine);
    const restored = h2.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(restored.inTransit, true);
    assert.equal(restored.destinationPlanetId, 'lava_world');
    assert.equal(restored.schedule.length, 2);
    assert.equal(restored.scheduleIndex, 1);

    const h2Plat = h2.universe.getSurfaceEngine(rig.sid)!;
    const h2Thrusters = h2Plat.getMachineListReadonly().filter((m) => m.variantItemId === 'thruster');
    for (let i = 0; i < 600 && h2.spaceEngine.getPlatform(rig.sid)!.locationPlanetId !== 'lava_world'; i++) {
      for (const t of h2Thrusters) {
        const fSeg = h2Plat.fluidNetwork.getMachineBoxSegment(t.id, 0);
        const oSeg = h2Plat.fluidNetwork.getMachineBoxSegment(t.id, 1);
        if (fSeg) h2Plat.fluidNetwork.pushFluidToSegment(fSeg.segmentId, 'thruster_fuel', 250, 25);
        if (oSeg) h2Plat.fluidNetwork.pushFluidToSegment(oSeg.segmentId, 'thruster_oxidizer', 250, 25);
      }
      h2.universe.step(0.25);
    }
    assert.equal(h2.spaceEngine.getPlatform(rig.sid)!.locationPlanetId, 'lava_world');
  } finally {
    rig.universe.dispose();
    h2.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T2-01: Backward compatibility — single-hop setPlatformDestination with empty schedule never auto-departs', () => {
  const rig = setupFueledTransportShip();
  try {
    let arrivalCount = 0;
    const callbacks: CapytorioStepCallbacks = {
      onSpacePlatformArrived: () => arrivalCount++,
    };
    const res = rig.spaceEngine.setPlatformDestination(rig.sid, 'lava_world', new Set(), true);
    assert.equal(res.ok, true);

    for (let i = 0; i < 600 && arrivalCount < 1; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25, callbacks);
    }
    assert.equal(arrivalCount, 1);

    // Step 30s extra with full propellants -> must remain parked at lava_world!
    for (let i = 0; i < 120; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25, callbacks);
    }
    const snap = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(snap.inTransit, false);
    assert.equal(snap.locationPlanetId, 'lava_world');
    assert.equal(arrivalCount, 1);
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T2-02: Degenerate 0-stop and 1-stop schedules stay parked cleanly with zero NaN', () => {
  const rig = setupFueledTransportShip();
  try {
    assert.equal(rig.spaceEngine.setPlatformSchedule(rig.sid, [], false), true);
    for (let i = 0; i < 40; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.inTransit, false);

    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [{ planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 1 }],
        false
      ),
      true
    );
    for (let i = 0; i < 80; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    const snap = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(snap.inTransit, false);
    assert.equal(Number.isFinite(snap.transitProgress01), true);
    assert.equal(Number.isFinite(snap.velocityKmPerSec), true);
    assert.equal(Number.isFinite(snap.solarPowerPct), true);
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T2-03: Locked planet discovery tech blocks scheduled departure safely until unlocked', () => {
  const rig = setupFueledTransportShip();
  try {
    rig.plat.freeBuildMode = false;
    rig.capys_world.freeBuildMode = false;
    rig.plat.unlockedTechs.delete('planet_discovery_lava_world');
    rig.capys_world.unlockedTechs.delete('planet_discovery_lava_world');

    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [
          { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 1 },
          { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 1 },
        ],
        false
      ),
      true
    );

    for (let i = 0; i < 40; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    const held = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(held.inTransit, false, 'Locked discovery tech must block illegal scheduled departure');
    assert.equal(held.scheduleIndex, 0);

    // Unlock planet_discovery_lava_world -> next tick departs immediately!
    rig.plat.unlockedTechs.add('planet_discovery_lava_world');
    rig.fuelThrusters();
    rig.universe.step(0.25);
    const departed = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(departed.inTransit, true);
    assert.equal(departed.destinationPlanetId, 'lava_world');
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T2-04: Malformed setPlatformSchedule inputs are sanitized or rejected safely with zero NaN', () => {
  const rig = setupFueledTransportShip();
  try {
    assert.equal(rig.spaceEngine.setPlatformSchedule('space_platform_999', [], false), false);
    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [{ planetId: 'invalid_planet' as CapytorioSpaceRouteStop['planetId'], waitSec: 5 }],
        false
      ),
      false
    );

    const oversized: CapytorioSpaceRouteStop[] = [];
    for (let i = 0; i < MAX_SPACE_SCHEDULE_STOPS + 6; i++) {
      oversized.push({
        planetId: i % 2 === 0 ? 'capys_world' : 'lava_world',
        waitCondition: 'time_elapsed',
        waitSec: i === 0 ? -50 : i === 1 ? Number.NaN : i === 2 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY,
      });
    }
    assert.equal(rig.spaceEngine.setPlatformSchedule(rig.sid, oversized, false), true);
    const snap = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(snap.schedule.length, MAX_SPACE_SCHEDULE_STOPS);
    assert.equal(snap.schedule[0].waitSec, 0);
    assert.equal(snap.schedule[1].waitSec, 5);
    assert.equal(snap.schedule[2].waitSec, 3600);
    assert.equal(snap.schedule[3].waitSec, 0);

    rig.universe.step(0.25);
    const post = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(Number.isFinite(post.transitProgress01), true);
    assert.equal(Number.isFinite(post.velocityKmPerSec), true);
    assert.equal(Number.isFinite(post.solarPowerPct), true);
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T2-05: Dry-thruster stall holds at 0 velocity until propellants are supplied mid-transit', () => {
  const rig = setupFueledTransportShip();
  try {
    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [
          { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 0 },
          { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 5 },
        ],
        false
      ),
      true
    );

    // Step WITHOUT fueling thrusters
    for (let i = 0; i < 20; i++) {
      rig.universe.step(0.25);
    }
    const stalled = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(stalled.inTransit, true);
    assert.equal(stalled.velocityKmPerSec, 0);
    assert.equal(stalled.transitProgress01, 0);

    // Supply propellants -> accelerates and completes arrival
    for (let i = 0; i < 600 && rig.spaceEngine.getPlatform(rig.sid)!.locationPlanetId !== 'lava_world'; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25);
    }
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.locationPlanetId, 'lava_world');
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F11-T2-06: Duplicate consecutive stop avoids infinite loop and mid-transit overwrite preserves active transit', () => {
  const rig = setupFueledTransportShip();
  try {
    let arrivals = 0;
    const callbacks: CapytorioStepCallbacks = {
      onSpacePlatformArrived: () => arrivals++,
    };

    // 1. Duplicate consecutive stops [capys_world, capys_world]
    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [
          { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 0 },
          { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 0 },
        ],
        false
      ),
      true
    );
    for (let i = 0; i < 10; i++) {
      rig.universe.step(0.25, callbacks);
    }
    assert.equal(arrivals, 0, 'Duplicate same-planet stops must not fire spurious arrivals');
    assert.equal(rig.spaceEngine.getPlatform(rig.sid)!.inTransit, false);

    // 2. Overwrite schedule while inTransit === true -> active transit preserved & scheduleIndex in bounds
    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [
          { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 0 },
          { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 5 },
        ],
        false
      ),
      true
    );
    for (let i = 0; i < 10; i++) {
      rig.fuelThrusters();
      rig.universe.step(0.25, callbacks);
    }
    const mid = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(mid.inTransit, true);
    const prevProgress = mid.transitProgress01;
    assert.ok(prevProgress > 0 && prevProgress < 1);

    assert.equal(
      rig.spaceEngine.setPlatformSchedule(
        rig.sid,
        [
          { planetId: 'swamp_world', waitCondition: 'time_elapsed', waitSec: 2 },
          { planetId: 'zappy_world', waitCondition: 'time_elapsed', waitSec: 2 },
        ],
        false
      ),
      true
    );
    const afterOverwrite = rig.spaceEngine.getPlatform(rig.sid)!;
    assert.equal(afterOverwrite.inTransit, true);
    assert.equal(afterOverwrite.destinationPlanetId, 'lava_world');
    assert.equal(afterOverwrite.transitProgress01, prevProgress);
    assert.ok(afterOverwrite.scheduleIndex >= 0 && afterOverwrite.scheduleIndex < 2);
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Map seed / factory reset via resetUniverseToSingleSurface wipes Penguin World, secondary planets, Space Platforms, and visitedPlanets', () => {
  const rig = setupFueledTransportShip();
  try {
    // Build machines on Capys World and Penguin World (simulating an old-seed multi-planet save)
    const capysEng = rig.universe.getSurfaceEngine('capys_world')!;
    capysEng.freeBuildMode = true;
    const capysChest = capysEng.placeMachine('wooden_chest', 6, 6, 0);
    assert.equal(capysChest.ok, true);

    setActiveCapytorioPlanet('penguin_world');
    const penguinEng = rig.createSurfaceEngine('penguin_world', {
      ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world,
    });
    penguinEng.resetToBlankStarterField();
    penguinEng.freeBuildMode = true;
    const penSpot = findDryRect(penguinEng, 2, 2, 0, 0);
    assert.equal(penguinEng.placeMachine('wooden_chest', penSpot.gx, penSpot.gz, 0).ok, true);
    rig.universe.registerSurface('penguin_world', penguinEng, false);
    rig.universe.markPlanetVisited('penguin_world');
    setActiveCapytorioPlanet('capys_world');

    assert.ok(rig.universe.listSurfaces().includes('penguin_world'));
    assert.ok(rig.universe.listSurfaces().includes(rig.sid));
    assert.ok(rig.universe.getVisitedPlanets().includes('penguin_world'));

    // Reset the entire universe to Capys World (as triggered on map seed change / factory reset)
    const kept = rig.universe.resetUniverseToSingleSurface('capys_world');
    kept.resetToBlankStarterField();

    assert.deepEqual(rig.universe.listSurfaces(), ['capys_world']);
    assert.deepEqual(rig.universe.getVisitedPlanets(), ['capys_world']);
    assert.equal(rig.universe.getSurfaceEngine('penguin_world'), null);
    assert.equal(rig.spaceEngine.getPlatformCount(), 0);
    assert.equal(kept.machines.size, 0);

    const saved = rig.universe.serializeUniverse();
    assert.deepEqual(Object.keys(saved.surfaces), ['capys_world']);
    assert.equal(saved.surfaces.penguin_world, undefined);
    assert.equal(saved.surfaces.capys_world.machines.length, 0);
  } finally {
    rig.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});




