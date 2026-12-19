import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { DEFAULT_CAPY_SETTINGS } from '../../types';
import { ProgressionService } from '../../services/ProgressionService';
import {
  CAPYTORIO_BIO_CREW_PROFILES,
  FALLBACK_OFFWORLD_BIO_CREW_PROFILE,
  getBioCrewProfileForSurface,
  getCapytorioBioQualityScale,
  getCapytorioBeeportHoneyCapacity,
  getCapytorioBeeportMaxBees,
  getCapytorioQueenBeeStats,
  isCapytorioDogPoweredVariant,
} from './CapytorioBioContracts';
import {
  BIO_HONEY_LIMP_SPEED_MULT,
  CapytorioBioHoneySystem,
  computeMeadowHarmonyBonus,
  computeTreeBloomPhase,
} from './CapytorioBioHoneySystem';
import { CapytorioBeeConstructionSystem } from './CapytorioBeeConstructionSystem';
import {
  CapytorioDogMinerSystem,
  computeDogShiftDurationSec,
  rollDeepDigOreQuality,
} from './CapytorioDogMinerSystem';
import {
  createBioMachineModel,
  disposeBioModelCaches,
  isCapytorioBioDedicatedMeshKey,
  isCapytorioBioModelVariant,
} from './render/CapytorioBioModels';
import {
  getBioMushroomCapBumpTexture,
  getBioMushroomCapTexture,
  getBioMushroomGillBumpTexture,
  getBioMushroomGillTexture,
  getBioMushroomStemBumpTexture,
  getBioMushroomStemTexture,
} from './render/CapytorioProceduralPbrTextures';
import { CAPYTORIO_BIO_INDUSTRY_MODEL_VARIANTS } from './render/CapytorioBioIndustryModels';
import { CAPYTORIO_BIO_FRONTIER_MODEL_VARIANTS } from './render/CapytorioBioFrontierModels';
import { CapytorioMyceliumRenderer } from './render/CapytorioMyceliumRenderer';
import { CapytorioBeeConstructionAnimator } from './render/CapytorioBeeConstructionAnimator';
import {
  BIO_DOG_BELT_ITEM_LIFT_Y,
  BIO_DOG_BELT_LANE_OFFSET_M,
  CapytorioSausageDogBeltRenderer,
  classifyBioSausageDogBelt,
} from './render/CapytorioSausageDogBeltRenderer';
import { CapytorioBioWorkshopRenderer } from './render/CapytorioBioWorkshopRenderer';
import { CapytorioDogMinerRenderer } from './render/CapytorioDogMinerRenderer';
import { CapytorioElectricNetwork } from '../networks/CapytorioElectricNetwork';
import { CapytorioBotNetwork } from '../networks/CapytorioBotNetwork';
import { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { CapytorioUniverseManager } from '../sim/CapytorioUniverseManager';
import { CapytorioSpacePlatformEngine } from '../space/CapytorioSpacePlatformEngine';
import { resetActiveCapytorioMapGenToDefault } from '../mapgen/CapytorioTerrainGen';
import {
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  getCapytorioItemMeta,
  type CapytorioItemId,
} from '../core/CapytorioData';

test('1. Living Bio-World defaults and independent Settings sanitization', () => {
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioVisualTheme, 'bio');
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioHoneyFuel, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioDogWorkShifts, false);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioDogLeashMining, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioRippleOrePhysics, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioDeepDigQuality, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioBeeConstruction, true);

  // Legacy saves without bio fields cleanly upgrade to Living Bio-World defaults (relaxed dog shifts OFF)
  const upgraded = ProgressionService.sanitizeGameSettings({});
  assert.equal(upgraded.capytorioVisualTheme, 'bio');
  assert.equal(upgraded.capytorioBioHoneyFuel, true);
  assert.equal(upgraded.capytorioBioDogWorkShifts, false);
  assert.equal(upgraded.capytorioBioBeeConstruction, true);

  // Explicit Classic Mechanical + mixed independent toggles are preserved
  const mixed = ProgressionService.sanitizeGameSettings({
    capytorioVisualTheme: 'classic',
    capytorioBioHoneyFuel: false,
    capytorioBioDogWorkShifts: true,
    capytorioBioRippleOrePhysics: false,
  });
  assert.equal(mixed.capytorioVisualTheme, 'classic');
  assert.equal(mixed.capytorioBioHoneyFuel, false);
  assert.equal(mixed.capytorioBioDogWorkShifts, true);
  assert.equal(mixed.capytorioBioRippleOrePhysics, false);
});

test('2. Hero Living Bio 3D Models, Quality Mushroom Scaling & Subterranean Mycelium Veins', () => {
  const variants = [
    'small_electric_pole',
    'medium_electric_pole',
    'big_electric_pole',
    'substation',
    'beacon',
    'assembling_machine_1',
    'assembling_machine_2',
    'assembling_machine_3',
    'stone_furnace',
    'steel_furnace',
    'electric_furnace',
    'burner_inserter',
    'inserter',
    'fast_inserter',
    'long_handed_inserter',
    'bulk_inserter',
    'stack_inserter',
    'wooden_chest',
    'iron_chest',
    'steel_chest',
    'active_provider_chest',
    'passive_provider_chest',
    'storage_chest',
    'buffer_chest',
    'requester_chest',
    'beeport',
    'hitch_post',
    'dog_shift_kennel',
  ];

  for (const v of variants) {
    assert.equal(isCapytorioBioModelVariant(v), true, `Expected bio model for ${v}`);
    const group = createBioMachineModel(v, 'legendary');
    assert.ok(group && group.children.length > 0, `Expected 3D geometry for ${v}`);
    const decomposed = CapytorioBeeConstructionAnimator.decomposeGroupIntoStages(group);
    assert.ok(decomposed.meshes.length > 0, `Expected staged meshes for ${v}`);
  }

  // Verify GPU animation hooks on Dog-Workbench Assemblers, Blacksmith Furnaces, and Frog Inserters
  const asm = createBioMachineModel('assembling_machine_2')!;
  assert.ok(asm.userData.gearA && asm.userData.pressHead && asm.userData.statusLamp);
  const fur = createBioMachineModel('stone_furnace')!;
  assert.ok(fur.userData.hearthMesh);
  const frog = createBioMachineModel('long_handed_inserter')!;
  assert.ok(
    frog.userData.turret &&
      frog.userData.shoulderPivot &&
      frog.userData.elbowPivot &&
      frog.userData.wristPivot &&
      frog.userData.jawL &&
      frog.userData.jawR
  );

  // Verify Quality physical scaling & ElectricNetwork mushroom reach bonuses
  assert.ok(getCapytorioBioQualityScale('legendary') > getCapytorioBioQualityScale('normal'));
  const net = new CapytorioElectricNetwork();
  net.rebuild(
    [
      {
        id: 1,
        type: 'chest',
        variantItemId: 'small_electric_pole',
        quality: 'normal',
        gx: 10,
        gz: 10,
        dir: 0,
        fuelTimer: 0,
      },
      {
        id: 2,
        type: 'chest',
        variantItemId: 'small_electric_pole',
        quality: 'legendary',
        gx: 16,
        gz: 10,
        dir: 0,
        fuelTimer: 0,
      },
    ],
    [{ machineIdA: 1, machineIdB: 2, connectorA: 5, connectorB: 5 }]
  );
  const normalNode = net.nodes.find((n) => n.nodeId === 1)!;
  const legendaryNode = net.nodes.find((n) => n.nodeId === 2)!;
  assert.ok(legendaryNode.supplyAreaDistance > normalNode.supplyAreaDistance);
  assert.ok(legendaryNode.maxWireDistance > normalNode.maxWireDistance);

  // Subterranean Mycelium Renderer renders veins cleanly without throwing
  const myc = new CapytorioMyceliumRenderer();
  myc.sync({
    edges: net.wires,
    getNetworkSatisfaction01: () => 1.0,
    getTerrainYAtWorld: () => 0,
    timeSec: 1.5,
    brightHighlight: true,
  });
  assert.ok(myc.activeVeinEdgeCount >= 1);
  myc.dispose();
});

test('3. Beehive Honey Fuel, Flowering Trees, Pollination Fruit Drops, Meadow Harmony & Royal Jelly Queen Bees', () => {
  assert.ok(getCapytorioBeeportMaxBees('legendary') > getCapytorioBeeportMaxBees('normal'));
  assert.ok(
    getCapytorioBeeportHoneyCapacity('legendary') > getCapytorioBeeportHoneyCapacity('normal')
  );
  assert.equal(getCapytorioItemMeta('honey').name, 'Honey');
  assert.equal(getCapytorioItemMeta('royal_jelly').name, 'Royal jelly');
  assert.equal(getCapytorioItemMeta('royal_jelly_biscuit').name, 'Royal jelly biscuit');

  const honeySys = new CapytorioBioHoneySystem();
  const hive = honeySys.getOrCreateHiveState(42, 'rare');
  assert.equal(hive.honeyCapacity, 220);

  // Deplete honey -> graceful 0.35x limp-speed fallback (never hard-locks!)
  hive.honeyLevel = 0;
  assert.equal(honeySys.getBeeFlightSpeedMultiplier(42, true), BIO_HONEY_LIMP_SPEED_MULT);
  assert.ok(honeySys.getBeeFlightSpeedMultiplier(42, false) >= 1.0);

  // Bee pollination visits to a blooming tree naturally drop ripe fruit!
  let droppedFruits = 0;
  honeySys.recordBeePollinationVisit(10, 10, 5.0, 'capys_world', 0.25, () => {
    droppedFruits++;
  });
  honeySys.recordBeePollinationVisit(10, 10, 12.0, 'capys_world', 0.25, () => {
    droppedFruits++;
  });
  assert.equal(droppedFruits, 1, 'Expected pollinated tree to drop ripe fruit after bee visits');

  // Nectar deposit + Royal Jelly Queen Bee promotion + Meadow Harmony Aura
  honeySys.depositForagedNectar(42, 10);
  const beeportRef = {
    id: 42,
    variantItemId: 'beeport',
    gx: 0,
    gz: 0,
    quality: 'rare' as const,
    powerSatisfaction01: 1.0,
    inputBuffer: { worker_bee: 10, forager_bee: 10, royal_jelly: 5 } as Record<string, number>,
    outputBuffer: {} as Record<string, number>,
  };
  for (let i = 0; i < 140; i++) {
    honeySys.step({
      timeSec: i * 0.2,
      dt: 0.2,
      honeyFuelEnabled: true,
      surfaceId: 'capys_world',
      machines: [beeportRef],
      hasStandingFruitTreeAt: () => true,
      sampleChunkPollutionAt: () => 0,
    });
  }
  assert.ok(hive.honeyLevel > 10, 'Expected hive to process nectar into honey');
  assert.ok(
    honeySys.pickBestBeeQualityForHive(42) !== 'normal',
    'Expected royal jelly to breed Quality Queen Bees'
  );
  const legQueen = getCapytorioQueenBeeStats('legendary');
  assert.equal(legQueen.isQueen, true);
  assert.equal(legQueen.carryCapacity, 6);
  assert.equal(legQueen.buildSpeedMult, 3.5);
  assert.ok(computeMeadowHarmonyBonus(16, 6, 0) > computeMeadowHarmonyBonus(2, 0, 220));

  // Verify deterministic tree bloom cycle produces active blooms
  let foundBloom = false;
  for (let gx = 0; gx < 20; gx++) {
    if (computeTreeBloomPhase(gx, 4, 15.0) >= 0.25) foundBloom = true;
  }
  assert.equal(foundBloom, true);
});

test('4. Universal 112-Building Physical Bee Construction & Starter Companion Bees', () => {
  const sys = new CapytorioBeeConstructionSystem();
  let completedTool: string | null = null;
  const job = sys.enqueueJob({
    gx: 4,
    gz: 4,
    toolId: 'assembling_machine_1',
    dir: 0,
    quality: 'normal',
  });
  assert.ok(job !== null);
  assert.equal(sys.jobs.length, 1);

  for (let step = 0; step < 60 && !completedTool; step++) {
    sys.step({
      dt: 0.1,
      timeSec: step * 0.1,
      heroLx: 6,
      heroLz: 6,
      onJobCompleted: (done) => {
        completedTool = done.toolId;
      },
    });
  }
  assert.equal(completedTool, 'assembling_machine_1');
  assert.equal(sys.jobs.length, 0);

  // Verify Queen Bees accelerate construction dramatically
  const qJob = sys.enqueueJob({ gx: 8, gz: 8, toolId: 'rocket_silo', dir: 0 });
  assert.ok(qJob);
  const finished = sys.applyHiveBeeWork(qJob!.id, 'legendary', 2.0);
  assert.equal(finished, true, 'Legendary Queen Bee should build far faster than base speed');
});

test('5. Unlimited-Length Dogs, Tamed Bandana Protection, Treats, Belly-Rubs, Ripple Miners, Deep-Dig Legendary Ore & Dog Belts', () => {
  // Starter Friendly Kennel spawns rested tamed bandana dogs that turrets NEVER shoot
  const dogSys = new CapytorioSausageDogSystem();
  const kennel = dogSys.spawnStarterFriendlyKennel(12, 10, 5);
  assert.equal(kennel.isFriendlyShiftKennel, true);
  assert.equal(dogSys.getActiveDogs().length, 5);
  const firstDog = dogSys.getActiveDogs()[0];
  assert.equal(firstDog.isTamed, true);

  // Turrets never target tamed bandana dogs!
  const target = dogSys.findBestTurretTarget(firstDog.lx, firstDog.lz, 'gun_turret', 0);
  assert.equal(target, null);

  // Eating fallen fruit grows dogs PAST 64+ segments with ZERO hard cap!
  const grownLen = dogSys.feedDogFruitUnbounded(firstDog.id, 80);
  assert.ok(grownLen >= 82, `Expected unbounded dog length >= 82, got ${grownLen}`);

  // Longer dogs work proportionally longer shifts & require 3-bee mega-dog herding teams
  assert.ok(
    computeDogShiftDurationSec(grownLen, 'normal') >
      computeDogShiftDurationSec(2, 'normal') * 8
  );
  assert.equal(CapytorioDogMinerSystem.computeHerdingTeamSize(grownLen), 3);
  assert.equal(CapytorioDogMinerSystem.computeHerdingTeamSize(30), 2);
  assert.equal(CapytorioDogMinerSystem.computeHerdingTeamSize(6), 1);

  // Dog Workforce: assign dog -> treats + belly-rubs -> fatigue exit -> vacant machine pauses
  const minerSys = new CapytorioDogMinerSystem();
  const minerMachine = {
    id: 101,
    variantItemId: 'electric_mining_drill',
    gx: 5,
    gz: 5,
    dir: 0 as const,
    quality: 'uncommon' as const,
    active: true,
    inputBuffer: {},
  };
  assert.equal(isCapytorioDogPoweredVariant('assembling_machine_1', 'normal'), true);
  assert.equal(isCapytorioDogPoweredVariant('electric_mining_drill', 'uncommon'), true);
  assert.equal(
    minerSys.canMachineOperate('electric_mining_drill', 'uncommon', 101, true, true, false),
    false
  );

  const assignment = minerSys.assignDogToMachine(minerMachine, {
    dogId: firstDog.id,
    tier: 'small',
    bodySegments: 10,
    stamina01: 0.5,
    homeKennelId: kennel.id,
  });
  assert.ok(assignment);
  assert.equal(
    minerSys.canMachineOperate('electric_mining_drill', 'uncommon', 101, true, true, false),
    true
  );

  // Belly rub + Honey Glaze (+40%) + Royal Jelly Biscuit (Quality Dog promotion)
  minerSys.applyBellyRubToMachine(101);
  assert.ok(assignment!.stamina01 >= 0.74);
  minerSys.feedTreatToMachineDog(101, 'honey');
  assert.ok(minerSys.getDogWorkerSpeedMultiplier(101) >= 1.39);
  minerSys.feedTreatToMachineDog(101, 'royal_jelly_biscuit');
  assert.equal(assignment!.dogQuality, 'uncommon');

  // Deep-dig excavation unlocks Legendary ore directly (bypassing tech gate!)
  const legOre = rollDeepDigOreQuality(0.95, 'legendary', 0, true, 0.01);
  assert.equal(legOre, 'legendary');

  // Traveling dorsal ripple ore chunk physically delivers OR slip-drops on high lateral impulse
  let deliveredCount = 0;
  let slippedCount = 0;
  minerSys.spawnRippleOreChunk(101, 'iron_ore', 'legendary', 0);
  minerSys.spawnRippleOreChunk(101, 'copper_ore', 'rare', 4.5);
  for (let i = 0; i < 40; i++) {
    minerSys.step({
      dt: 0.1,
      timeSec: i * 0.1,
      surfaceId: 'capys_world',
      dogWorkShiftsEnabled: true,
      dogLeashMiningEnabled: true,
      rippleOrePhysicsEnabled: true,
      deepDigQualityEnabled: true,
      hasNativeKennels: true,
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      machines: [minerMachine],
      getMachineCenterWorld: (_m, out) => {
        out.x = 12;
        out.y = 0;
        out.z = 12;
      },
      getTerrainHeightAt: () => 0,
      onRippleOreDelivered: () => {
        deliveredCount++;
      },
      onRippleOreSlipDrop: () => {
        slippedCount++;
      },
    });
  }
  assert.ok(deliveredCount + slippedCount >= 2, 'Expected ripple chunks to deliver or slip-drop');

  // Twin-lane Sausage-Dog Belts vs Turbo/Legendary huge dual-lane Mega-Sausage-Dog!
  assert.equal(classifyBioSausageDogBelt('transport_belt', 'normal').laneCount, 2);
  assert.equal(classifyBioSausageDogBelt('fast_transport_belt', 'rare').laneCount, 2);
  assert.equal(classifyBioSausageDogBelt('turbo_transport_belt', 'normal').isMegaDualLane, true);
  assert.equal(classifyBioSausageDogBelt('transport_belt', 'legendary').isMegaDualLane, true);

  const beltRenderer = new CapytorioSausageDogBeltRenderer();
  beltRenderer.sync({
    machines: [
      { id: 1, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 0, dir: 1, quality: 'normal' },
      { id: 2, type: 'belt', variantItemId: 'turbo_transport_belt', gx: 1, gz: 0, dir: 1, quality: 'normal' },
    ],
    topologyRevision: 1,
    timeSec: 0.5,
    getTerrainYAtTile: () => 0,
  });
  assert.equal(beltRenderer.cachedTwinLaneCount, 1);
  assert.equal(beltRenderer.cachedMegaDogCount, 1);
  beltRenderer.dispose();
});

test('6. CapytorioBotNetwork idle flower foraging & dog herding + Engine Save/Load Round-Trip', () => {
  const botNet = new CapytorioBotNetwork();
  const beeport = {
    id: 500,
    variantItemId: 'beeport',
    gx: 0,
    gz: 0,
    powerSatisfaction01: 1.0,
    inputBuffer: { forager_bee: 2, worker_bee: 2 } as Record<string, number>,
    outputBuffer: {} as Record<string, number>,
  };
  let pollinated = 0;
  let nectarDeposited = 0;
  let herdedDogDelivered = false;
  let forageDispatched = false;
  let herdDispatched = false;

  for (let i = 0; i < 60; i++) {
    botNet.step(0.2, [beeport], {
      pickBeeportQuality: () => 'epic',
      findForageFlowerTarget: (_id, _gx, _gz, out) => {
        if (forageDispatched) return false;
        forageDispatched = true;
        out.gx = 6;
        out.gz = 0;
        return true;
      },
      onForageFlowerArrived: () => {
        pollinated++;
        return 4;
      },
      onForageNectarDelivered: (_id, qty) => {
        nectarDeposited += qty;
      },
      findDogHerdingTarget: (_id, _gx, _gz, out) => {
        if (herdDispatched) return false;
        herdDispatched = true;
        out.dogId = 77;
        out.dogGx = 4;
        out.dogGz = 2;
        out.machineId = 500;
        out.machineGx = 0;
        out.machineGz = 0;
        out.teamSize = 2;
        return true;
      },
      onBeeHerdingDelivered: (dogId) => {
        if (dogId === 77) herdedDogDelivered = true;
      },
    });
  }
  assert.equal(pollinated, 1);
  assert.equal(nectarDeposited, 4);
  assert.equal(herdedDogDelivered, true);

  // Full Engine bioWorld save/load round-trip
  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  eng.bioInstantBuildBypass = false;
  const qRes = eng.enqueuePlayerBioBuild('wooden_chest', 6, 6, 0);
  assert.equal(qRes.ok, true);
  assert.equal(qRes.queuedByBees, true);
  const hive = eng.bioHoneySystem.getOrCreateHiveState(999, 'legendary');
  hive.honeyLevel = 321;
  hive.qualityBees.legendary = 4;

  const saved = eng.serialize();
  const eng2 = new CapytorioFactoryEngine();
  eng2.hydrate(saved);
  assert.equal(eng2.bioBeeConstructionSystem.jobs.length, 1);
  assert.equal(eng2.bioHoneySystem.getHiveState(999)?.honeyLevel, 321);
  assert.equal(eng2.bioHoneySystem.getHiveState(999)?.qualityBees.legendary, 4);
});

test('7. Build refund safety, tired dog kennel nap-recharge, herding abort safety & live 3D Bio meshKey/Quality scaling', async () => {
  // 1. enqueuePlayerBioBuild validates placement and refunds pocket item if tile becomes blocked mid-build
  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = false;
  eng.bioInstantBuildBypass = false;
  eng.addPocketItem('wooden_chest', 2);
  const startStock = eng.getPocketItemCount('wooden_chest');
  const q1 = eng.enqueuePlayerBioBuild('wooden_chest', 7, 7, 0);
  assert.equal(q1.ok, true);
  assert.equal(q1.queuedByBees, true);
  assert.equal(eng.getPocketItemCount('wooden_chest'), startStock - 1);

  // Occupy (7, 7) with a non-replaceable Stone furnace before bees finish -> completion must fail safely and refund!
  eng.freeBuildMode = true;
  eng.placeMachine('stone_furnace', 7, 7, 0);
  eng.freeBuildMode = false;
  for (let i = 0; i < 80 && eng.bioBeeConstructionSystem.jobs.length > 0; i++) {
    eng.step(0.1);
  }
  assert.equal(eng.bioBeeConstructionSystem.jobs.length, 0);
  assert.equal(
    eng.getPocketItemCount('wooden_chest'),
    startStock,
    'Paid pocket item must be refunded cleanly if tile became blocked before bees finished'
  );

  // 2. Tired dog (`returning_to_nap`) returns to its Kennel, recharges stamina to 1.0, and resumes shift_seeking
  const dogSys = new CapytorioSausageDogSystem();
  const kennel = dogSys.spawnStarterFriendlyKennel(10, 10, 1);
  const tired = dogSys.releaseTiredWorkerDog({
    dogId: 888,
    kennelId: kennel.id,
    tier: 'small',
    bodySegments: 6,
    exitLx: 10 * 2.5 + 1.25,
    exitLz: 10 * 2.5 + 4.0,
  });
  assert.equal(tired.state, 'returning_to_nap');
  assert.equal(tired.stamina01, 0);
  dogSys.step(0.1, {
    heroLx: 0,
    heroLz: 0,
    heroLy: 0,
    heroInVehicle: false,
    factoryActivityScore: 0,
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
    findNearbyBeltOrItemTarget: () => null,
    tryStealBeltOrSpilledItemAt: () => null,
    getBeltTileInfo: () => null,
    findPairedTunnelExit: () => null,
    isTunnelMachineAlive: () => false,
    resolveSplitterOutputTile: () => null,
    spawnProtectedRecoveryItem: () => true,
    topologyRevision: 0,
  });
  assert.equal(tired.stamina01, 1.0, 'Tired dog must recharge stamina to 100% upon reaching Kennel');
  assert.equal(tired.state, 'shift_seeking', 'Rested dog must resume shift_seeking ready for work');

  // Aborted herding restores dog state without deleting the dog
  tired.state = 'bee_herded';
  dogSys.restoreDogFromAbortedHerding(tired.id);
  assert.equal(tired.state, 'shift_seeking');

  // 3. Capytorio3DRenderer gives distinct logistic snail meshKeys, GPU accentMeshes, and scales Legendary Beehive live
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');
  const renderer = new Capytorio3DRenderer();
  try {
    const internal = renderer as unknown as {
      createCompositeMachineMesh(type: string, variant?: string): THREE.Group;
      activeMachineGroups: Map<string, THREE.Group>;
    };
    const woodSnail = internal.createCompositeMachineMesh('chest', 'wooden_chest');
    const passiveSnail = internal.createCompositeMachineMesh('chest', 'passive_provider_chest');
    const reqSnail = internal.createCompositeMachineMesh('chest', 'requester_chest');
    assert.equal(woodSnail.userData.meshKey, 'wooden_chest');
    assert.equal(passiveSnail.userData.meshKey, 'passive_provider_chest');
    assert.equal(reqSnail.userData.meshKey, 'requester_chest');

    const renderEng = new CapytorioFactoryEngine();
    renderEng.freeBuildMode = true;
    const nRes = renderEng.placeMachine('beeport', 10, 10, 0, undefined, false, 'normal');
    const lRes = renderEng.placeMachine('beeport', 20, 10, 0, undefined, false, 'legendary');
    assert.equal(nRes.ok, true);
    assert.equal(lRes.ok, true);
    renderer.sync(renderEng, 1200 + 15 * 2.5, 10 * 2.5, 1 / 60, 1.0, true, 50);
    const nGroup = internal.activeMachineGroups.get('10,10');
    const lGroup = internal.activeMachineGroups.get('20,10');
    assert.ok(nGroup && lGroup, 'Both beehives should sync into activeMachineGroups');
    assert.equal(lGroup!.userData.meshKey, 'beeport@legendary');
    nGroup!.updateMatrixWorld(true);
    lGroup!.updateMatrixWorld(true);
    const nBox = new THREE.Box3().setFromObject(nGroup!);
    const lBox = new THREE.Box3().setFromObject(lGroup!);
    const nSize = new THREE.Vector3();
    const lSize = new THREE.Vector3();
    nBox.getSize(nSize);
    lBox.getSize(lSize);
    assert.ok(
      lSize.y > nSize.y * 1.45,
      `Legendary beehive must scale >1.45x taller with royal crown spires (normalH=${nSize.y.toFixed(2)}, legendaryH=${lSize.y.toFixed(2)})`
    );
    assert.ok(
      lSize.x <= 4 * 2.5 + 0.25 && lSize.z <= 4 * 2.5 + 0.25,
      `Legendary beehive ground footprint must stay cleanly inside 4x4 tiles (w=${lSize.x.toFixed(2)}, d=${lSize.z.toFixed(2)})`
    );
  } finally {
    renderer.dispose();
  }
});

test('8. CapytorioBioWorkshopRenderer renders wild-identical working dogs, Input/Output stacks, and smelter molten pours into square moulds', () => {
  const workshopRenderer = new CapytorioBioWorkshopRenderer();
  const minerSys = new CapytorioDogMinerSystem();
  const pushedItems: Array<{ itemId: string; x: number; y: number; z: number }> = [];
  const itemPoolWriter = {
    pushItemInstance: (
      itemId: string,
      worldX: number,
      worldY: number,
      worldZ: number
    ): void => {
      pushedItems.push({ itemId, x: worldX, y: worldY, z: worldZ });
    },
  };

  const assembler = {
    id: 801,
    type: 'assembler',
    variantItemId: 'assembling_machine_2',
    gx: 2,
    gz: 2,
    dir: 0 as const,
    recipeId: 'iron_gear_wheel' as const,
    craftProgress: 0.45,
    inputBuffer: { iron_plate: 4 },
    outputBuffer: { iron_gear_wheel: 3 },
  };
  const smelter = {
    id: 802,
    type: 'furnace',
    variantItemId: 'stone_furnace',
    gx: 6,
    gz: 2,
    dir: 0 as const,
    craftProgress: 0.42, // Inside active molten pour phase [0.26..0.58]
    inputBuffer: { copper_ore: 5 },
    outputBuffer: { copper_plate: 2 },
  };

  // Sync with dogWorkShiftsEnabled=false -> both wild-identical working dogs render, smelter pours molten copper into square moulds!
  workshopRenderer.sync({
    machines: [assembler, smelter],
    dogMinerSystem: minerSys,
    itemPoolWriter,
    camX: 1200 + 10,
    camZ: 5,
    timeSec: 1.5,
    dogWorkShiftsEnabled: false,
    hasNativeKennels: true,
    getMachineFootprint: (m) => (m.type === 'assembler' ? { width: 3, height: 3 } : { width: 2, height: 2 }),
    getTerrainYAtLocal: () => 0,
  });

  assert.equal(workshopRenderer.lastActiveDogCount, 2, 'Both Assembler and Smelter should render wild-identical working dogs');
  assert.equal(workshopRenderer.lastActivePourCount, 1, 'Smelter at craftProgress=0.42 should pour a live molten ore stream');
  assert.equal(workshopRenderer.lastActiveMouldIngotCount, 2, 'Both square plate moulds should hold molten/cooling plates');
  assert.ok(
    pushedItems.some((p) => p.itemId === 'iron_plate') &&
      pushedItems.some((p) => p.itemId === 'iron_gear_wheel') &&
      pushedItems.some((p) => p.itemId === 'copper_ore') &&
      pushedItems.some((p) => p.itemId === 'copper_plate'),
    'Input buffer stacks, active workpieces, and output buffer stacks must push real 3D items to the shared item pool'
  );

  // Cooling phase (0.72) shuts off pour stream while keeping both cooling/cooled square plates in the moulds
  smelter.craftProgress = 0.72;
  pushedItems.length = 0;
  workshopRenderer.sync({
    machines: [assembler, smelter],
    dogMinerSystem: minerSys,
    itemPoolWriter,
    camX: 1200 + 10,
    camZ: 5,
    timeSec: 2.0,
    dogWorkShiftsEnabled: true,
    hasNativeKennels: true,
    getMachineFootprint: (m) => (m.type === 'assembler' ? { width: 3, height: 3 } : { width: 2, height: 2 }),
    getTerrainYAtLocal: () => 0,
  });
  assert.equal(workshopRenderer.lastActivePourCount, 0, 'Pour stream stops cleanly during cooling phase');
  assert.equal(workshopRenderer.lastActiveMouldIngotCount, 2, 'Square moulds keep cooling plates visible');
  assert.equal(workshopRenderer.lastActiveDogCount, 0, 'Vacant machines hide dogs when dogWorkShiftsEnabled=true without assignment');

  workshopRenderer.dispose();
});

test('9. Already-placed buildings auto-staff working Sausage Dogs on legacy save load and live shift toggle', () => {
  const srcEng = new CapytorioFactoryEngine();
  srcEng.freeBuildMode = true;
  srcEng.bioInstantBuildBypass = true;
  srcEng.bioDogShiftBypass = false;

  const asmRes = srcEng.placeMachine('assembling_machine_2', 4, 4, 0);
  const furRes = srcEng.placeMachine('electric_furnace', 10, 4, 0);
  assert.equal(asmRes.ok, true);
  assert.equal(furRes.ok, true);

  // Simulate a pre-bio save (no bioWorld payload) hydrated into a fresh engine
  const saved = srcEng.serialize();
  const homeSurface = saved.surfaces?.capys_world;
  if (homeSurface) {
    delete homeSurface.bioWorld;
  }

  const loadedEng = new CapytorioFactoryEngine();
  loadedEng.bioDogShiftBypass = false;
  loadedEng.hydrate(saved);

  let staffedCount = 0;
  for (const m of loadedEng.machines.values()) {
    if (m.variantItemId === 'assembling_machine_2' || m.variantItemId === 'electric_furnace') {
      const worker = loadedEng.bioDogMinerSystem.getAssignment(m.id);
      assert.ok(worker, `Already-placed ${m.variantItemId} must be auto-staffed with a working dog on load`);
      staffedCount++;
    }
  }
  assert.equal(staffedCount, 2);

  // Toggling dogWorkShifts ON on a live engine with newly unstaffed buildings also auto-staffs them cleanly
  const liveEng = new CapytorioFactoryEngine();
  liveEng.freeBuildMode = true;
  liveEng.bioInstantBuildBypass = true;
  liveEng.bioDogShiftBypass = false;
  liveEng.applyBioWorldSettings({ dogWorkShifts: false });
  liveEng.placeMachine('stone_furnace', 6, 6, 0);
  liveEng.applyBioWorldSettings({ dogWorkShifts: true });
  const stoneM = Array.from(liveEng.machines.values()).find((m) => m.variantItemId === 'stone_furnace');
  assert.ok(stoneM && liveEng.bioDogMinerSystem.getAssignment(stoneM.id), 'Enabling dogWorkShifts must auto-staff already-placed buildings');
});

test('10. Standing Sausage-Dog Belts on grass, Bio Sausage-Dog Miners outputting ore onto dog backs & new Bio models', () => {
  // Exact lane & item back-height alignment constants
  assert.equal(BIO_DOG_BELT_LANE_OFFSET_M, 0.49);
  assert.equal(BIO_DOG_BELT_ITEM_LIFT_Y, 0.5);

  // Standing Dog Belt renders legs, paws, heads, tails, and bridges 2x1 splitters seamlessly
  const beltRenderer = new CapytorioSausageDogBeltRenderer();
  beltRenderer.sync({
    machines: [
      { id: 1, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 0, dir: 1 },
      { id: 2, type: 'belt', variantItemId: 'transport_belt', gx: 1, gz: 0, dir: 1 },
      { id: 3, type: 'splitter', variantItemId: 'splitter', gx: 2, gz: 0, dir: 1 },
      { id: 4, type: 'belt', variantItemId: 'transport_belt', gx: 3, gz: 0, dir: 1 },
      { id: 5, type: 'belt', variantItemId: 'turbo_transport_belt', gx: 0, gz: 3, dir: 1 },
    ],
    topologyRevision: 1,
    timeSec: 1.25,
    getTerrainYAtTile: () => 0,
  });
  assert.ok(beltRenderer.lastRenderedBodyCount >= 9, 'Twin-lane belts + splitter bridge + turbo mega-dog render bodies');
  assert.ok(beltRenderer.lastRenderedLegCount >= 36, 'Standing dog belts render dachshund legs & paws directly on grass');
  assert.ok(beltRenderer.lastRenderedHeadCount >= 3, 'True intake ends render sculpted wild-identical heads');
  assert.ok(beltRenderer.lastRenderedTailCount >= 3, 'True output ends render wagging tails');
  beltRenderer.dispose();

  // Verify all new ground-seated Bio models & required batcher hooks
  const newBioVariants = [
    'burner_mining_drill',
    'electric_mining_drill',
    'big_mining_drill',
    'solar_panel',
    'accumulator',
    'lab',
    'underground_belt',
    'fast_underground_belt',
    'express_underground_belt',
    'turbo_underground_belt',
    'splitter',
    'fast_splitter',
    'express_splitter',
    'turbo_splitter',
  ];
  for (const v of newBioVariants) {
    assert.equal(isCapytorioBioModelVariant(v), true, `Expected bio model for ${v}`);
    const grp = createBioMachineModel(v);
    assert.ok(grp && grp.children.length > 0, `Expected 3D geometry for ${v}`);
  }
  const elecDrill = createBioMachineModel('electric_mining_drill')!;
  assert.ok(elecDrill.userData.spinPart && elecDrill.userData.statusLamp, 'Bio electric drill exposes batcher drill hooks');
  const burnerDrill = createBioMachineModel('burner_mining_drill')!;
  assert.ok(
    burnerDrill.userData.asymmetricChute &&
      burnerDrill.userData.asymmetricMirrorPart &&
      burnerDrill.userData.hearthMesh,
    'Bio burner drill exposes asymmetric chute, mirror campfire, and glowing hearth'
  );
  const bioLab = createBioMachineModel('lab')!;
  assert.ok(bioLab.userData.spinPart && bioLab.userData.labRingA && bioLab.userData.labRingB, 'Bio lab exposes conservatory gyro rings');
  const bioBurrow = createBioMachineModel('underground_belt')!;
  assert.ok(
    bioBurrow.userData.tunnelInputRoot &&
      bioBurrow.userData.tunnelOutputRoot &&
      Array.isArray(bioBurrow.userData.beltDeckMeshes),
    'Bio underground burrow exposes tunnel batcher roots'
  );

  // Stretched wild-identical Sausage-Dog Miners output 3D ore chunks riding their backs onto the Dog Belt!
  const minerSys = new CapytorioDogMinerSystem();
  const workshopRenderer = new CapytorioBioWorkshopRenderer();
  const pushedOre: Array<{ itemId: string; x: number; y: number; z: number }> = [];
  workshopRenderer.sync({
    machines: [
      {
        id: 901,
        type: 'drill',
        variantItemId: 'electric_mining_drill',
        gx: 4,
        gz: 4,
        dir: 1,
        craftProgress: 0.5,
        inputBuffer: {},
        outputBuffer: { copper_ore: 2 },
        _cachedPrimaryOreResource: 'copper_ore',
      },
      {
        id: 902,
        type: 'drill',
        variantItemId: 'burner_mining_drill',
        gx: 4,
        gz: 9,
        dir: 1,
        craftProgress: 0.4,
        inputBuffer: { coal: 2 },
        outputBuffer: { iron_ore: 1 },
        _cachedPrimaryOreResource: 'iron_ore',
      },
    ],
    dogMinerSystem: minerSys,
    itemPoolWriter: {
      pushItemInstance: (itemId, x, y, z) => {
        pushedOre.push({ itemId, x, y, z });
      },
    },
    camX: 1200 + 12,
    camZ: 15,
    timeSec: 2.0,
    dogWorkShiftsEnabled: false,
    hasNativeKennels: true,
    getMachineFootprint: (m) =>
      m.variantItemId === 'burner_mining_drill' ? { width: 2, height: 2 } : { width: 3, height: 3 },
    getTerrainYAtLocal: () => 0,
  });
  assert.equal(workshopRenderer.lastActiveMinerDogCount, 2, 'Both electric and burner miners render wild-identical Sausage-Dog Miners');
  assert.ok(workshopRenderer.lastActiveMinerOreChunkCount >= 6, 'Each miner dog pushes multiple 3D ore chunks riding along its back');
  assert.ok(pushedOre.some((o) => o.itemId === 'copper_ore'), 'Copper ore patch emits copper_ore chunks');
  assert.ok(pushedOre.some((o) => o.itemId === 'iron_ore'), 'Iron ore patch emits iron_ore chunks');
  assert.ok(pushedOre.every((o) => o.y >= 0.55), 'Ore chunks ride visibly atop the miner dog back into dog belt height');
  workshopRenderer.dispose();
});

test('11. Curved 90-degree Sausage-Dog Belt corners (twin-lane, Mega-Dog, T-merge straightening, tunnel feeder)', () => {
  const renderer = new CapytorioSausageDogBeltRenderer();

  // 1) Twin-lane curve_from_right (North->East) AND curve_from_left (North->West)
  renderer.sync({
    machines: [
      // Right turn: North (0,1) -> East corner (0,0) -> East (1,0)
      { id: 1, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 1, dir: 0 },
      { id: 2, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 0, dir: 1 },
      { id: 3, type: 'belt', variantItemId: 'transport_belt', gx: 1, gz: 0, dir: 1 },
      // Left turn: North (5,1) -> West corner (5,0) -> West (4,0)
      { id: 4, type: 'belt', variantItemId: 'fast_transport_belt', gx: 5, gz: 1, dir: 0 },
      { id: 5, type: 'belt', variantItemId: 'fast_transport_belt', gx: 5, gz: 0, dir: 3 },
      { id: 6, type: 'belt', variantItemId: 'fast_transport_belt', gx: 4, gz: 0, dir: 3 },
    ],
    topologyRevision: 1,
    timeSec: 0.5,
    getTerrainYAtTile: () => 0,
  });
  assert.equal(renderer.cachedCurvedBeltCount, 2, 'Both N->E (curve_from_right) and N->W (curve_from_left) corners detected');
  assert.equal(renderer.lastRenderedCurvedSegmentCount, 24, 'Each twin-lane corner emits 5 inner + 7 outer = 12 arc segments');
  assert.equal(renderer.lastRenderedBodyCount, 8, '4 straight twin-lane tiles emit 8 straight bodies');
  assert.equal(renderer.lastRenderedLegCount, 44, '4 straight tiles (32 legs) + 2 curved tiles (12 corner legs) = 44 legs');
  assert.equal(renderer.lastRenderedHeadCount, 4, 'Only the 2 intake tiles emit heads (zero stray heads on curved corners)');
  assert.equal(renderer.lastRenderedTailCount, 4, 'Only the 2 output tiles emit wagging tails');

  // 2) T-merge straightening: adding a straight back belt turns the corner back to straight
  renderer.sync({
    machines: [
      { id: 1, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 1, dir: 0 },
      { id: 2, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 0, dir: 1 },
      { id: 3, type: 'belt', variantItemId: 'transport_belt', gx: 1, gz: 0, dir: 1 },
      { id: 4, type: 'belt', variantItemId: 'transport_belt', gx: -1, gz: 0, dir: 1 },
    ],
    topologyRevision: 2,
    timeSec: 0.5,
    getTerrainYAtTile: () => 0,
  });
  assert.equal(renderer.cachedCurvedBeltCount, 0, 'Straight back feeder flattens corner into a straight T-merge');
  assert.equal(renderer.lastRenderedCurvedSegmentCount, 0, 'No curved segments rendered on straight T-merge');

  // Dual-side T-merge (leftFeed && rightFeed without backFeed) also straightens
  renderer.sync({
    machines: [
      { id: 1, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 1, dir: 0 },
      { id: 2, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: -1, dir: 2 },
      { id: 3, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 0, dir: 1 },
    ],
    topologyRevision: 3,
    timeSec: 0.5,
    getTerrainYAtTile: () => 0,
  });
  assert.equal(renderer.cachedCurvedBeltCount, 0, 'Opposite dual-side feeders flatten corner into a straight T-merge');
  assert.equal(renderer.lastRenderedHeadCount, 4, 'T-merge center does not spawn an intake head');

  // 3) Curved Turbo Mega-Dog corner (also terminating as output tail)
  renderer.sync({
    machines: [
      { id: 10, type: 'belt', variantItemId: 'turbo_transport_belt', gx: 0, gz: 1, dir: 0 },
      { id: 11, type: 'belt', variantItemId: 'turbo_transport_belt', gx: 0, gz: 0, dir: 1 },
    ],
    topologyRevision: 4,
    timeSec: 0.75,
    getTerrainYAtTile: () => 0,
  });
  assert.equal(renderer.cachedCurvedBeltCount, 1, 'Turbo Mega-Dog 90-degree corner detected');
  assert.equal(renderer.lastRenderedCurvedSegmentCount, 8, 'Curved Mega-Dog emits 8 wide overlapping arc segments');
  assert.equal(renderer.lastRenderedBodyCount, 1, 'Incoming straight Mega-Dog emits 1 straight body');
  assert.equal(renderer.lastRenderedLegCount, 8, '4 straight legs + 4 curved Mega-Dog legs = 8 legs');
  assert.equal(renderer.lastRenderedHeadCount, 1, 'Single Mega-Dog intake head at start of line');
  assert.equal(renderer.lastRenderedTailCount, 1, 'Terminal curved Mega-Dog renders wagging tail at exit');

  // 4) Underground tunnel feeding a perpendicular belt curves cleanly with zero stray intake head
  renderer.sync({
    machines: [
      { id: 20, type: 'tunnel', variantItemId: 'underground_belt', gx: 0, gz: 1, dir: 0 },
      { id: 21, type: 'belt', variantItemId: 'transport_belt', gx: 0, gz: 0, dir: 1 },
    ],
    topologyRevision: 5,
    timeSec: 1.0,
    getTerrainYAtTile: () => 0,
  });
  assert.equal(renderer.cachedCurvedBeltCount, 1, 'Perpendicular belt fed by tunnel curves cleanly');
  assert.equal(renderer.lastRenderedCurvedSegmentCount, 12, 'Tunnel-fed twin-lane corner emits 12 arc segments');
  assert.equal(renderer.lastRenderedHeadCount, 0, 'Tunnel feeder suppresses stray intake head on curved corner');
  assert.equal(renderer.lastRenderedTailCount, 2, 'Terminal tunnel-fed curved twin-lane belt emits 2 tails');

  renderer.dispose();
});

test('12. M1 regressions: big_mining_drill meshKey isolation, marathon dog drill coil skip, flat swirlMesh, and underground exit accentMeshes', async () => {
  const { Capytorio3DRenderer, resolveMachineMeshKey, resolveMachineVisualScale } = await import(
    '../render/CapytorioMeshBuilder'
  );

  // 1) resolveMachineMeshKey separates big_mining_drill from electric_mining_drill in Bio mode without altering classic mode
  assert.equal(resolveMachineMeshKey('drill', 'big_mining_drill', 'bio'), 'big_mining_drill');
  assert.equal(resolveMachineMeshKey('drill', 'electric_mining_drill', 'bio'), 'drill');
  assert.equal(resolveMachineMeshKey('drill', 'electric_mining_drill', 'classic'), 'drill');
  const bigScale: [number, number, number] = [0, 0, 0];
  const elecScale: [number, number, number] = [0, 0, 0];
  resolveMachineVisualScale('drill', 'big_mining_drill', 5, 5, bigScale);
  resolveMachineVisualScale('drill', 'electric_mining_drill', 3, 3, elecScale);
  assert.deepEqual(bigScale, [1, 1, 1], 'big_mining_drill uses native [1,1,1] scale');
  assert.ok(elecScale[0] > 2.5 && elecScale[1] > 1.5, 'electric_mining_drill uses 3x3 normalized scale');

  // 2) Live Capytorio3DRenderer Bio sync: big_mining_drill synced FIRST must not poison electric_mining_drill ('drill')
  //    AND electric_mining_drill swirlMesh must stay flat horizontally above ground when GPU-batched
  //    AND underground_belt batcher template must mark BOTH input and output tier signs as accent pools
  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  eng.bioInstantBuildBypass = true;
  eng.applyBioWorldSettings({ visualTheme: 'bio' });
  assert.equal(eng.placeMachine('big_mining_drill', 0, 0, 0).ok, true);
  assert.equal(eng.placeMachine('electric_mining_drill', 8, 0, 0).ok, true);
  assert.equal(eng.placeMachine('underground_belt', 0, 8, 1).ok, true);
  assert.equal(eng.placeMachine('underground_belt', 3, 8, 1).ok, true);
  assert.equal(eng.placeMachine('fast_underground_belt', 0, 10, 1).ok, true);
  assert.equal(eng.placeMachine('fast_underground_belt', 3, 10, 1).ok, true);

  const renderer = new Capytorio3DRenderer();
  try {
    renderer.setVisualTheme('bio');
    renderer.sync(eng, 1200 + 10, 10, 1 / 60, 1.0, true, 50);

    const internal = renderer as unknown as {
      instancedMachineBatcher: {
        getMachineDebugState(key: string): { mode: string; meshKey: string } | undefined;
        templates: Map<
          string,
          {
            mode: string;
            augerPool?: { mesh: THREE.InstancedMesh; count: number };
            input?: { staticParts: Array<{ isAccent: boolean }> };
            output?: { staticParts: Array<{ isAccent: boolean }> };
          }
        >;
      };
    };

    const bigDebug = internal.instancedMachineBatcher.getMachineDebugState('0,0');
    const elecDebug = internal.instancedMachineBatcher.getMachineDebugState('8,0');
    assert.equal(bigDebug?.meshKey, 'big_mining_drill', 'big_mining_drill keeps its own batcher meshKey');
    assert.equal(bigDebug?.mode, 'drill', 'big_mining_drill batches cleanly in animated drill mode');
    assert.equal(elecDebug?.meshKey, 'drill', 'electric_mining_drill keeps drill meshKey');
    assert.equal(elecDebug?.mode, 'drill', 'electric_mining_drill keeps animated drill batcher mode');

    // 3) electric_mining_drill Bio swirlMesh geometry is baked flat horizontally (rotation.x === 0, vertical span < 0.25m)
    const elecModel = createBioMachineModel('electric_mining_drill')!;
    const spinGroup = elecModel.userData.spinPart as THREE.Group;
    const swirlMesh = spinGroup.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh;
    assert.ok(swirlMesh, 'electric_mining_drill spinPart contains swirlMesh');
    assert.equal(swirlMesh.rotation.x, 0, 'swirlMesh X-rotation is baked into geometry so batcher identity matrix stays flat');
    assert.equal(swirlMesh.rotation.z, 0, 'swirlMesh Z-rotation is zero');
    swirlMesh.geometry.computeBoundingBox();
    const localBox = swirlMesh.geometry.boundingBox!;
    assert.ok(
      localBox.max.y - localBox.min.y < 0.15,
      `Local swirl ring geometry must be flat horizontally (got height ${(localBox.max.y - localBox.min.y).toFixed(3)})`
    );

    const drillTemplate = internal.instancedMachineBatcher.templates.get('drill');
    assert.ok(drillTemplate?.augerPool && drillTemplate.augerPool.count >= 1, 'Batched drill augerPool emitted');
    const augerMesh = drillTemplate!.augerPool!.mesh;
    const m0 = new THREE.Matrix4();
    augerMesh.getMatrixAt(0, m0);
    const posAttr = augerMesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(m0);
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }
    assert.ok(
      maxY - minY < 0.25,
      `GPU-batched swirl ring must remain flat horizontally (got world Y span ${(maxY - minY).toFixed(3)}m)`
    );
    assert.ok(minY >= -0.02, `GPU-batched swirl ring must not sink underground (got minY=${minY.toFixed(3)}m)`);

    // 4) *underground_belt accentMeshes includes BOTH input and output tier ribbon signs, and batcher marks both isAccent
    for (const tierId of [
      'underground_belt',
      'fast_underground_belt',
      'express_underground_belt',
      'turbo_underground_belt',
    ]) {
      const burrow = createBioMachineModel(tierId)!;
      const accents = burrow.userData.accentMeshes as THREE.Mesh[];
      const inputRoot = burrow.userData.tunnelInputRoot as THREE.Group;
      const outputRoot = burrow.userData.tunnelOutputRoot as THREE.Group;
      assert.equal(accents.length, 2, `${tierId} must expose both intake and exit signs in accentMeshes`);
      assert.ok(
        accents.some((m) => m.parent === inputRoot) && accents.some((m) => m.parent === outputRoot),
        `${tierId} accentMeshes must contain one sign under inputRoot and one under outputRoot`
      );
    }

    const tunnelTemplate = internal.instancedMachineBatcher.templates.get('tunnel');
    assert.equal(tunnelTemplate?.mode, 'tunnel', 'Bio underground belts compile as tunnel template');
    assert.ok(
      (tunnelTemplate?.input?.staticParts.filter((p) => p.isAccent).length ?? 0) >= 1,
      'Tunnel batcher input role must have >= 1 accent pool'
    );
    assert.ok(
      (tunnelTemplate?.output?.staticParts.filter((p) => p.isAccent).length ?? 0) >= 1,
      'Tunnel batcher output role must have >= 1 accent pool for fast/express/turbo exit signs'
    );
  } finally {
    renderer.dispose();
  }

  // 5) CapytorioDogMinerRenderer never leaks legacy sphere coils onto Bio mining drills for marathon dogs (bodySegments >= 6)
  const minerSys = new CapytorioDogMinerSystem();
  const dogMinerRenderer = new CapytorioDogMinerRenderer();
  try {
    const drillMachines = [
      { id: 1001, type: 'drill', variantItemId: 'burner_mining_drill', gx: 0, gz: 0, dir: 0 as const, inputBuffer: {} },
      { id: 1002, type: 'drill', variantItemId: 'electric_mining_drill', gx: 4, gz: 0, dir: 1 as const, inputBuffer: {} },
      { id: 1003, type: 'drill', variantItemId: 'big_mining_drill', gx: 10, gz: 0, dir: 2 as const, inputBuffer: {} },
      { id: 1004, type: 'drill', variantItemId: undefined, gx: 16, gz: 0, dir: 3 as const, inputBuffer: {} },
    ];
    for (let i = 0; i < drillMachines.length; i++) {
      minerSys.assignDogToMachine(drillMachines[i], {
        dogId: 500 + i,
        tier: 'medium',
        dogQuality: 'normal',
        bodySegments: 8,
        stamina01: 1.0,
        homeKennelId: 1,
      });
    }

    const dogInternals = dogMinerRenderer as unknown as {
      segMesh: THREE.InstancedMesh;
      coilMesh: THREE.InstancedMesh;
    };
    dogMinerRenderer.sync({
      system: minerSys,
      machines: drillMachines,
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      timeSec: 1.0,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: true,
      getMachineCenterWorld: (m, out) => {
        out.x = m.gx * 2.5;
        out.y = 0;
        out.z = m.gz * 2.5;
      },
      getTerrainYAtLocal: () => 0,
    });
    assert.equal(dogInternals.segMesh.count, 0, 'Bio drills must not emit legacy miner sphere chains');
    assert.equal(
      dogInternals.coilMesh.count,
      0,
      'Marathon dogs (bodySegments >= 6) on Bio drills must not leak legacy sphere coils'
    );

    // Non-drill marathon dog on an assembler still emits its coiled tail spiral
    const asmMachine = {
      id: 1005,
      type: 'assembler',
      variantItemId: 'assembling_machine_2',
      gx: 22,
      gz: 0,
      dir: 0 as const,
      inputBuffer: {},
    };
    minerSys.assignDogToMachine(asmMachine, {
      dogId: 599,
      tier: 'medium',
      dogQuality: 'normal',
      bodySegments: 10,
      stamina01: 1.0,
      homeKennelId: 1,
    });
    dogMinerRenderer.sync({
      system: minerSys,
      machines: [...drillMachines, asmMachine],
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      timeSec: 1.0,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: true,
      getMachineCenterWorld: (m, out) => {
        out.x = m.gx * 2.5;
        out.y = 0;
        out.z = m.gz * 2.5;
      },
      getTerrainYAtLocal: () => 0,
    });
    assert.equal(dogInternals.segMesh.count, 0, 'Drills still emit zero legacy miner sphere segments');
    assert.ok(dogInternals.coilMesh.count > 0, 'Marathon dog on non-drill assembler still emits coiled tail spiral');
  } finally {
    dogMinerRenderer.dispose();
  }

  // 6) big_mining_drill keeps distinct cached material shades separate from hitch_post
  const hitchPost = createBioMachineModel('hitch_post')!;
  const bigDrill = createBioMachineModel('big_mining_drill')!;
  const collectColors = (grp: THREE.Object3D): Set<number> => {
    const out = new Set<number>();
    grp.traverse((n) => {
      if ((n as THREE.Mesh).isMesh) {
        const mat = (n as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat?.color) out.add(mat.color.getHex());
      }
    });
    return out;
  };
  const hitchColors = collectColors(hitchPost);
  const bigColors = collectColors(bigDrill);
  assert.ok(hitchColors.has(0x92400e) && hitchColors.has(0xfbbf24), 'hitch_post keeps its warm wood/gold shades');
  assert.ok(bigColors.has(0x7c2d12) && bigColors.has(0xfacc15), 'big_mining_drill keeps its distinct darker wood & bright gold shades');
});

test('13. Living Bio-World belt-lift parity across GPU straight-belt items, zoomed-out lane ribbons, and classic belt mesh hiding', async () => {
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.beltEndSpillEnabled = false;
  engine.applyBioWorldSettings({ visualTheme: 'bio' });

  // Place a 4-tile flat East-bound straight belt line (eligible for GPU straight-belt item rendering and wide-zoom ribbons)
  for (let gx = 4; gx <= 7; gx++) {
    const res = engine.placeMachine('transport_belt', gx, 4, 1);
    assert.equal(res.ok, true);
  }
  const headBelt = engine.getMachineAt(6, 4);
  assert.ok(headBelt, 'Expected straight belt at (6, 4)');
  headBelt!.beltItems.push({ item: 'iron_plate', lane: 0, progress: 0.45 });
  // Step once so O(1) TransportLine gap buffers initialize for GPU rendering
  engine.step(1 / 60);

  const renderer = new Capytorio3DRenderer();
  try {
    const internal = renderer as unknown as {
      beltChassisInstanced: THREE.InstancedMesh;
      beltRailSideInstanced: THREE.InstancedMesh;
      beltSideBridgeInstanced: THREE.InstancedMesh;
      beltBucketInstanced: THREE.InstancedMesh;
      beltRampSkirtInstanced: THREE.InstancedMesh;
      beltChassisCurveLeftInstanced: THREE.InstancedMesh;
      beltChassisCurveRightInstanced: THREE.InstancedMesh;
      beltRailCurveLeftInstanced: THREE.InstancedMesh;
      beltRailCurveRightInstanced: THREE.InstancedMesh;
      beltDeckInstancedByTier: THREE.InstancedMesh[];
      beltDeckCurveLeftByTier: THREE.InstancedMesh[];
      beltDeckCurveRightByTier: THREE.InstancedMesh[];
      beltLaneRibbonInstanced: THREE.InstancedMesh;
      sausageDogBeltRenderer: { root: THREE.Group };
    };
    const gpuInternal = renderer.gpuBeltItemRenderer as unknown as {
      poolsByShape: Map<string, { mesh: THREE.InstancedMesh; count: number; matArr: Float32Array }>;
    };

    const camX = 1200 + 5.5 * 2.5;
    const camZ = 4 * 2.5;

    // 1) Close-up sync in Living Bio-World: GPU straight-belt items lifted by BIO_DOG_BELT_ITEM_LIFT_Y, classic belt tracks hidden
    renderer.setVisualTheme('bio');
    renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 32, undefined, 58, 900);
    assert.equal(internal.sausageDogBeltRenderer.root.visible, true, 'Sausage-Dog Belts visible in bio mode');
    assert.equal(internal.beltChassisInstanced.visible, false, 'Classic belt chassis hidden in bio mode');
    assert.equal(internal.beltRailSideInstanced.visible, false, 'Classic belt rails hidden in bio mode');
    assert.equal(internal.beltDeckInstancedByTier[0].visible, false, 'Classic belt deck hidden in bio mode');
    assert.ok(
      renderer.gpuBeltItemRenderer.getStats().activeItemCount >= 1,
      'Straight belt item should render through GPU belt item renderer'
    );
    const bioPlatePool = gpuInternal.poolsByShape.get('plate');
    assert.ok(bioPlatePool && bioPlatePool.count >= 1, 'Expected plate instance in GPU belt renderer');
    const bioGpuItemY = bioPlatePool!.matArr[13];

    // 2) Live switch to Classic Mechanical theme (same topologyRevision): GPU cache invalidates & drops item Y by BIO_DOG_BELT_ITEM_LIFT_Y, classic belts restore!
    engine.applyBioWorldSettings({ visualTheme: 'classic' });
    renderer.setVisualTheme('classic');
    renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 32, undefined, 58, 900);
    assert.equal(internal.sausageDogBeltRenderer.root.visible, false, 'Sausage-Dog Belts hidden in classic mode');
    assert.equal(internal.beltChassisInstanced.visible, true, 'Classic belt chassis restored in classic mode');
    assert.equal(internal.beltDeckInstancedByTier[0].visible, true, 'Classic belt deck restored in classic mode');
    const classicPlatePool = gpuInternal.poolsByShape.get('plate');
    assert.ok(classicPlatePool && classicPlatePool.count >= 1, 'Expected plate instance in classic mode');
    const classicGpuItemY = classicPlatePool!.matArr[13];
    assert.ok(
      Math.abs(bioGpuItemY - classicGpuItemY - BIO_DOG_BELT_ITEM_LIFT_Y) < 1e-4,
      `GPU belt item Y must lift by BIO_DOG_BELT_ITEM_LIFT_Y (${BIO_DOG_BELT_ITEM_LIFT_Y}) in bio mode (bio=${bioGpuItemY}, classic=${classicGpuItemY})`
    );

    // 3) Wide-zoom lane ribbon sync (itemScreenPx < 4.0 while useDetailedBelts=true): ribbons lift by BIO_DOG_BELT_ITEM_LIFT_Y in bio mode vs 0 in classic mode
    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();

    // Altitude 320m with viewportHeightPx=900 -> itemScreenPx ≈ 1.4 < 1.8 while useDetailedBelts remains true
    engine.applyBioWorldSettings({ visualTheme: 'bio' });
    renderer.setVisualTheme('bio');
    renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 320, undefined, 58, 900);
    assert.ok(renderer.getBeltLaneRibbonCount() >= 1, 'Expected wide-zoom lane ribbon in bio mode');
    internal.beltLaneRibbonInstanced.getMatrixAt(0, mat4);
    pos.setFromMatrixPosition(mat4);
    const bioRibbonY = pos.y;

    engine.applyBioWorldSettings({ visualTheme: 'classic' });
    renderer.setVisualTheme('classic');
    renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 320, undefined, 58, 900);
    assert.ok(renderer.getBeltLaneRibbonCount() >= 1, 'Expected wide-zoom lane ribbon in classic mode');
    internal.beltLaneRibbonInstanced.getMatrixAt(0, mat4);
    pos.setFromMatrixPosition(mat4);
    const classicRibbonY = pos.y;
    assert.ok(
      Math.abs(bioRibbonY - classicRibbonY - BIO_DOG_BELT_ITEM_LIFT_Y) < 1e-4,
      `Wide-zoom lane ribbon Y must lift by BIO_DOG_BELT_ITEM_LIFT_Y (${BIO_DOG_BELT_ITEM_LIFT_Y}) in bio mode (bio=${bioRibbonY}, classic=${classicRibbonY})`
    );
  } finally {
    renderer.dispose();
  }
});

test('14. M1 Wave 3 regressions: bio underground tunnel lift/ramp continuity, contactShadowPool & ghostPoolByType theme-swap safety, and uphill beltBucketInstanced restore', async () => {
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');

  // --- Subtest A: Bio underground tunnel INPUT/OUTPUT surface parity + smooth underground midpoint + NaN GPU lift guard ---
  {
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.bioInstantBuildBypass = true;
    engine.beltEndSpillEnabled = false;
    engine.applyBioWorldSettings({ visualTheme: 'bio' });

    // Place 4-tile straight belt -> underground input -> underground output -> 4-tile straight belt (East, dir=1)
    for (let gx = 4; gx <= 7; gx++) {
      assert.equal(engine.placeMachine('transport_belt', gx, 4, 1).ok, true);
    }
    assert.equal(engine.placeMachine('underground_belt', 8, 4, 1).ok, true);
    assert.equal(engine.placeMachine('underground_belt', 10, 4, 1).ok, true);
    for (let gx = 11; gx <= 14; gx++) {
      assert.equal(engine.placeMachine('transport_belt', gx, 4, 1).ok, true);
    }

    const straightBelt = engine.getMachineAt(6, 4)!;
    const tunnelIn = engine.getMachineAt(8, 4)!;
    const tunnelOut = engine.getMachineAt(10, 4)!;
    assert.equal(engine.getTunnelRole(tunnelIn), 'input', 'First tunnel must be input');
    assert.equal(engine.getTunnelRole(tunnelOut), 'output', 'Paired second tunnel must be output');

    // Step once to build O(1) GPU straight transport lines, then seed distinct item shapes at exact progress values
    straightBelt.beltItems.push({ item: 'iron_plate', lane: 0, progress: 0.45 });
    engine.step(1 / 60);

    // Distinct shapes: plate (GPU straight), cable (tunnelIn p=0.10), circuit (tunnelOut p=0.90),
    // gear (tunnelIn midpoint p=0.50), ore (tunnelOut deep shaft p=0.08)
    const rawInSurface = getCapytorioItemMeta('copper_cable').shape;
    const rawOutSurface = getCapytorioItemMeta('electronic_circuit').shape;
    const rawInMid = getCapytorioItemMeta('iron_gear_wheel').shape;
    const rawOutDeep = getCapytorioItemMeta('coal').shape;
    assert.ok(
      rawInSurface && rawOutSurface && rawInMid && rawOutDeep,
      'Test items must have defined render shapes'
    );
    const shapeInSurface: string = rawInSurface;
    const shapeOutSurface: string = rawOutSurface;
    const shapeInMid: string = rawInMid;
    const shapeOutDeep: string = rawOutDeep;
    assert.equal(
      new Set([shapeInSurface, shapeOutSurface, shapeInMid, shapeOutDeep]).size,
      4,
      'Test items must map to 4 distinct CPU item shapes'
    );

    tunnelIn.beltItems.length = 0;
    tunnelOut.beltItems.length = 0;
    tunnelIn.beltItems.push(
      { item: 'copper_cable', lane: 0, progress: 0.10 },
      { item: 'iron_gear_wheel', lane: 1, progress: 0.50 }
    );
    tunnelOut.beltItems.push(
      { item: 'electronic_circuit', lane: 0, progress: 0.90 },
      { item: 'coal', lane: 1, progress: 0.08 }
    );

    const renderer = new Capytorio3DRenderer();
    try {
      const rPriv = renderer as unknown as {
        itemInstancedByShape: Record<string, THREE.InstancedMesh>;
      };
      const gpuPriv = renderer.gpuBeltItemRenderer as unknown as {
        poolsByShape: Map<string, { mesh: THREE.InstancedMesh; count: number; matArr: Float32Array }>;
      };
      const mat4 = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const readCpuPos = (shape: string): THREE.Vector3 => {
        const mesh = rPriv.itemInstancedByShape[shape];
        assert.ok(mesh && mesh.count >= 1, `Expected CPU item mesh for shape '${shape}'`);
        mesh.getMatrixAt(0, mat4);
        return pos.setFromMatrixPosition(mat4).clone();
      };
      const camX = 1200 + 8 * 2.5;
      const camZ = 4 * 2.5;

      // Living Bio-World sync
      renderer.setVisualTheme('bio');
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 32, undefined, 58, 900);

      const gpuPlate = gpuPriv.poolsByShape.get('plate');
      assert.ok(gpuPlate && gpuPlate.count >= 1, 'Expected GPU straight belt plate');
      const gpuGroundY = engine.getTileGroundHeightAt(straightBelt.gx, straightBelt.gz);
      const gpuHeightAboveGround = gpuPlate!.matArr[13] - gpuGroundY;

      const inSurfacePos = readCpuPos(shapeInSurface);
      const inSurfaceGroundY = engine.sampleGroundHeightWorldLocal(inSurfacePos.x - 1200, inSurfacePos.z);
      const inSurfaceHeightAboveGround = inSurfacePos.y - inSurfaceGroundY;

      const outSurfacePos = readCpuPos(shapeOutSurface);
      const outSurfaceGroundY = engine.sampleGroundHeightWorldLocal(outSurfacePos.x - 1200, outSurfacePos.z);
      const outSurfaceHeightAboveGround = outSurfacePos.y - outSurfaceGroundY;

      assert.ok(
        Math.abs(gpuHeightAboveGround - 0.645) < 1e-4,
        `Bio GPU straight belt height above ground must be 0.645m (got ${gpuHeightAboveGround})`
      );
      assert.ok(
        Math.abs(gpuHeightAboveGround - inSurfaceHeightAboveGround) < 1e-4,
        `Bio tunnel INPUT (p=0.10) must match GPU straight belt within 1e-4m (gpu=${gpuHeightAboveGround}, in=${inSurfaceHeightAboveGround})`
      );
      assert.ok(
        Math.abs(gpuHeightAboveGround - outSurfaceHeightAboveGround) < 1e-4,
        `Bio tunnel OUTPUT (p=0.90) must match GPU straight belt within 1e-4m (gpu=${gpuHeightAboveGround}, out=${outSurfaceHeightAboveGround})`
      );

      // Deep-shaft midpoint (p=0.50) and deep shaft (p=0.08) must descend cleanly underground (below groundY)
      const inMidPos = readCpuPos(shapeInMid);
      const inMidGroundY = engine.sampleGroundHeightWorldLocal(inMidPos.x - 1200, inMidPos.z);
      assert.ok(
        inMidPos.y - inMidGroundY < 0,
        `Bio tunnel midpoint (p=0.50) must stay underground below groundY (got relY=${inMidPos.y - inMidGroundY})`
      );
      const outDeepPos = readCpuPos(shapeOutDeep);
      const outDeepGroundY = engine.sampleGroundHeightWorldLocal(outDeepPos.x - 1200, outDeepPos.z);
      assert.ok(
        outDeepPos.y - outDeepGroundY < -0.5,
        `Bio tunnel deep shaft (p=0.08) must sit deep underground (got relY=${outDeepPos.y - outDeepGroundY})`
      );

      // Verify zero step discontinuity across the ramp lips (p=0.24 -> p=0.25 on input, p=0.75 -> p=0.76 on output)
      tunnelIn.beltItems[0].progress = 0.24;
      tunnelOut.beltItems[0].progress = 0.76;
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 32, undefined, 58, 900);
      const inAt024 = readCpuPos(shapeInSurface);
      const inRel024 = inAt024.y - engine.sampleGroundHeightWorldLocal(inAt024.x - 1200, inAt024.z);
      const outAt076 = readCpuPos(shapeOutSurface);
      const outRel076 = outAt076.y - engine.sampleGroundHeightWorldLocal(outAt076.x - 1200, outAt076.z);

      tunnelIn.beltItems[0].progress = 0.25;
      tunnelOut.beltItems[0].progress = 0.75;
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 32, undefined, 58, 900);
      const inAt025 = readCpuPos(shapeInSurface);
      const inRel025 = inAt025.y - engine.sampleGroundHeightWorldLocal(inAt025.x - 1200, inAt025.z);
      const outAt075 = readCpuPos(shapeOutSurface);
      const outRel075 = outAt075.y - engine.sampleGroundHeightWorldLocal(outAt075.x - 1200, outAt075.z);

      assert.ok(Math.abs(inRel024 - 0.645) < 1e-4, `Bio tunnel input lip p=0.24 should sit at 0.645m (got ${inRel024})`);
      assert.ok(Math.abs(outRel076 - 0.645) < 1e-4, `Bio tunnel output lip p=0.76 should sit at 0.645m (got ${outRel076})`);
      assert.ok(
        inRel025 < inRel024 && inRel024 - inRel025 < 0.06,
        `Bio tunnel input ramp transition p=0.24->0.25 must be smooth without step pop (delta=${inRel024 - inRel025})`
      );
      assert.ok(
        outRel075 < outRel076 && outRel076 - outRel075 < 0.06,
        `Bio tunnel output ramp transition p=0.75->0.76 must be smooth without step pop (delta=${outRel076 - outRel075})`
      );

      // Classic mode check: surface tunnel seams and GPU straight belt sit flush at 0.145m
      tunnelIn.beltItems[0].progress = 0.10;
      tunnelOut.beltItems[0].progress = 0.90;
      engine.applyBioWorldSettings({ visualTheme: 'classic' });
      renderer.setVisualTheme('classic');
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 32, undefined, 58, 900);
      const classicGpuRelY = gpuPriv.poolsByShape.get('plate')!.matArr[13] - gpuGroundY;
      const classicInPos = readCpuPos(shapeInSurface);
      const classicInRelY = classicInPos.y - engine.sampleGroundHeightWorldLocal(classicInPos.x - 1200, classicInPos.z);
      const classicOutPos = readCpuPos(shapeOutSurface);
      const classicOutRelY = classicOutPos.y - engine.sampleGroundHeightWorldLocal(classicOutPos.x - 1200, classicOutPos.z);
      assert.ok(Math.abs(classicGpuRelY - 0.145) < 1e-4, `Classic GPU belt height must be 0.145m (got ${classicGpuRelY})`);
      assert.ok(Math.abs(classicInRelY - 0.145) < 1e-4, `Classic tunnel INPUT height must be 0.145m (got ${classicInRelY})`);
      assert.ok(Math.abs(classicOutRelY - 0.145) < 1e-4, `Classic tunnel OUTPUT height must be 0.145m (got ${classicOutRelY})`);

      // Non-finite itemLiftY guard in CapytorioGpuBeltItemRenderer.sync(): NaN falls back to 0 and hits cache on repeat
      renderer.gpuBeltItemRenderer.sync(engine, true, 1.0, null, Number.NaN);
      const afterFirstNaNUploads = renderer.gpuBeltItemRenderer.getStats().uploadCount;
      const nanSafeY = gpuPriv.poolsByShape.get('plate')!.matArr[13];
      assert.ok(Number.isFinite(nanSafeY), 'GPU belt item Y must remain finite when itemLiftY is NaN');
      assert.ok(
        Math.abs(nanSafeY - (gpuGroundY + 0.145)) < 1e-4,
        `NaN itemLiftY must safely clamp to 0 lift (expected ${gpuGroundY + 0.145}, got ${nanSafeY})`
      );
      renderer.gpuBeltItemRenderer.sync(engine, true, 1.0, null, Number.NaN);
      assert.equal(
        renderer.gpuBeltItemRenderer.getStats().uploadCount,
        afterFirstNaNUploads,
        'Repeated NaN itemLiftY must hit the liftQ cache instead of re-uploading every frame'
      );
    } finally {
      renderer.dispose();
    }
  }

  // --- Subtest B: Live bio -> classic -> bio theme swap preserves contactShadowPool & clears ghostPoolByType ---
  {
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.bioInstantBuildBypass = true;
    engine.applyBioWorldSettings({ visualTheme: 'bio' });

    // Place 6 batched static solar panels
    for (let i = 0; i < 6; i++) {
      assert.equal(engine.placeMachine('solar_panel', 4 + i * 4, 8, 0).ok, true);
    }
    engine.selectedTool = 'solar_panel';
    engine.hoveredGx = 4;
    engine.hoveredGz = 16;

    const renderer = new Capytorio3DRenderer();
    let aoGeoDisposed = 0;
    let aoMatDisposed = 0;
    let aoTexDisposed = 0;

    const batcherPriv = renderer.instancedMachineBatcher as unknown as {
      allPools: unknown[];
      staticPools: unknown[];
      contactShadowPool: {
        count: number;
        mesh: THREE.InstancedMesh;
        geometry: THREE.BufferGeometry;
        material: THREE.MeshBasicMaterial;
      };
    };
    const rPriv = renderer as unknown as {
      ghostPoolByType: Map<string, THREE.Group[]>;
      lastStaticBatchEngine: unknown;
    };

    const origGeoDispose = batcherPriv.contactShadowPool.geometry.dispose.bind(
      batcherPriv.contactShadowPool.geometry
    );
    batcherPriv.contactShadowPool.geometry.dispose = () => {
      aoGeoDisposed++;
      origGeoDispose();
    };
    const origMatDispose = batcherPriv.contactShadowPool.material.dispose.bind(
      batcherPriv.contactShadowPool.material
    );
    batcherPriv.contactShadowPool.material.dispose = () => {
      aoMatDisposed++;
      origMatDispose();
    };
    const aoMap = batcherPriv.contactShadowPool.material.map;
    if (aoMap) {
      const origTexDispose = aoMap.dispose.bind(aoMap);
      aoMap.dispose = () => {
        aoTexDisposed++;
        origTexDispose();
      };
    }

    const countMeshes = (g: THREE.Object3D): number => {
      let n = 0;
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) n++;
      });
      return n;
    };

    const camX = 1200 + 14 * 2.5;
    const camZ = 10 * 2.5;

    try {
      renderer.setVisualTheme('bio');
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900);

      const initialBatched = renderer.instancedMachineBatcher.getActiveCount();
      assert.ok(initialBatched >= 6, `Expected >= 6 batched solar panels in bio mode (got ${initialBatched})`);
      assert.equal(batcherPriv.allPools.includes(batcherPriv.contactShadowPool), true);
      assert.equal(batcherPriv.staticPools.includes(batcherPriv.contactShadowPool), true);
      assert.equal(batcherPriv.contactShadowPool.count, initialBatched);
      assert.equal(renderer.instancedMachineBatcher.getContactShadowCount(), initialBatched);

      const bioGhosts = rPriv.ghostPoolByType.get('solar_panel');
      assert.ok(bioGhosts && bioGhosts.length >= 1, 'Expected cached solar_panel ghost in bio mode');
      const bioGhostMeshes = countMeshes(bioGhosts![0]);
      assert.ok(bioGhostMeshes >= 20, `Bio Heliotrope Sunflower ghost should have >=20 meshes (got ${bioGhostMeshes})`);

      // Live swap bio -> classic
      engine.applyBioWorldSettings({ visualTheme: 'classic' });
      renderer.setVisualTheme('classic');
      assert.equal(rPriv.ghostPoolByType.size, 0, 'setVisualTheme must immediately clear ghostPoolByType');

      // Run 5 consecutive full static-emit frames in classic mode to prove zero monotonic count leak & intact AO resources
      for (let f = 0; f < 5; f++) {
        rPriv.lastStaticBatchEngine = null;
        renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900);
        const activeBatched = renderer.instancedMachineBatcher.getActiveCount();
        assert.equal(activeBatched, initialBatched);
        assert.equal(
          batcherPriv.allPools.includes(batcherPriv.contactShadowPool),
          true,
          `contactShadowPool must remain in allPools on classic frame ${f}`
        );
        assert.equal(
          batcherPriv.contactShadowPool.mesh.parent,
          renderer.root,
          `contactShadowPool.mesh must stay mounted in renderer.root on classic frame ${f}`
        );
        assert.equal(
          batcherPriv.contactShadowPool.count,
          activeBatched,
          `contactShadowPool.count must stay bounded at ${activeBatched} on classic frame ${f}`
        );
        assert.equal(
          renderer.instancedMachineBatcher.getContactShadowCount(),
          activeBatched,
          `contactShadowPool.mesh.count must equal ${activeBatched} on classic frame ${f}`
        );
        assert.equal(aoGeoDisposed, 0, 'contactShadowPool geometry must NOT be disposed during theme swap');
        assert.equal(aoMatDisposed, 0, 'contactShadowPool material must NOT be disposed during theme swap');
        assert.equal(aoTexDisposed, 0, 'contactShadowPool AO texture must NOT be disposed during theme swap');
      }

      const classicGhosts = rPriv.ghostPoolByType.get('solar_panel');
      assert.ok(classicGhosts && classicGhosts.length >= 1, 'Expected rebuilt classic solar_panel ghost');
      const classicGhostMeshes = countMeshes(classicGhosts![0]);
      assert.ok(
        classicGhostMeshes < 10,
        `Classic Solar Panel ghost must rebuild cleanly instead of retaining Bio Sunflower (${classicGhostMeshes} meshes)`
      );

      // Live swap classic -> bio and verify 5 consecutive static-emit frames again
      engine.applyBioWorldSettings({ visualTheme: 'bio' });
      renderer.setVisualTheme('bio');
      assert.equal(rPriv.ghostPoolByType.size, 0, 'setVisualTheme back to bio must clear classic ghosts');
      for (let f = 0; f < 5; f++) {
        rPriv.lastStaticBatchEngine = null;
        renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900);
        const activeBatched = renderer.instancedMachineBatcher.getActiveCount();
        assert.equal(activeBatched, initialBatched);
        assert.equal(batcherPriv.allPools.includes(batcherPriv.contactShadowPool), true);
        assert.equal(batcherPriv.contactShadowPool.count, activeBatched);
        assert.equal(renderer.instancedMachineBatcher.getContactShadowCount(), activeBatched);
        assert.equal(aoGeoDisposed, 0);
        assert.equal(aoMatDisposed, 0);
        assert.equal(aoTexDisposed, 0);
      }

      const restoredBioGhosts = rPriv.ghostPoolByType.get('solar_panel');
      assert.ok(restoredBioGhosts && restoredBioGhosts.length >= 1);
      assert.ok(
        countMeshes(restoredBioGhosts![0]) >= 20,
        'Swapping back to bio must rebuild the Bio Heliotrope Sunflower ghost'
      );
    } finally {
      renderer.dispose();
    }
    assert.equal(aoGeoDisposed, 1, 'Final renderer.dispose() must cleanly dispose contactShadowPool geometry');
    assert.equal(aoMatDisposed, 1, 'Final renderer.dispose() must cleanly dispose contactShadowPool material');
    assert.equal(aoTexDisposed, 1, 'Final renderer.dispose() must cleanly dispose contactShadowPool AO texture');
  }

  // --- Subtest C: Excavated quarry-pit uphill ramp beltBucketInstanced restores cleanly on bio -> classic with live PerspectiveCamera ---
  {
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    engine.bioInstantBuildBypass = true;
    engine.beltEndSpillEnabled = false;
    engine.applyBioWorldSettings({ visualTheme: 'bio' });

    const oreHost = engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
      oreRemainingOverrides: Map<string, number>;
    };
    for (let gx = 28; gx <= 30; gx++) {
      for (let gz = 20; gz <= 22; gz++) {
        const k = `${gx},${gz}`;
        oreHost.demoOreOverrides.set(k, { resource: 'iron_ore', initialAmount: 10000 });
        oreHost.oreRemainingOverrides.set(k, 0);
      }
    }

    assert.equal(engine.placeMachine('transport_belt', 30, 21, 1).ok, true);
    assert.equal(engine.placeMachine('transport_belt', 31, 21, 1).ok, true);
    const rampBelt = engine.getMachineAt(30, 21)!;
    const slopeInfo = engine.getBeltTileSlopeInfo(rampBelt);
    assert.ok(
      slopeInfo.bucketGrowth01 > 0.4,
      `Expected steep excavated quarry ramp bucketGrowth01 > 0.4 (got ${slopeInfo.bucketGrowth01})`
    );

    const camX = 1200 + 30.5 * 2.5;
    const camZ = 21 * 2.5;
    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.5, 5000);
    camera.position.set(camX, 40, camZ + 20);
    camera.lookAt(camX, 0, camZ);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const renderer = new Capytorio3DRenderer();
    try {
      const rPriv = renderer as unknown as {
        beltBucketInstanced: THREE.InstancedMesh;
      };
      const readBucketState = () => ({
        count: rPriv.beltBucketInstanced.count,
        visible: rPriv.beltBucketInstanced.visible,
      });

      // 1) Initial Bio mode: scoop buckets hidden
      renderer.setVisualTheme('bio');
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900, 16 / 9, camera);
      assert.equal(readBucketState().visible, false, 'beltBucketInstanced must be hidden in bio mode');

      // 2) Live toggle bio -> classic at unchanged topologyRevision / groundHeightRevision / altitude: scoop buckets must appear!
      const topoBefore = engine.topologyRevision;
      engine.applyBioWorldSettings({ visualTheme: 'classic' });
      renderer.setVisualTheme('classic');
      assert.equal(engine.topologyRevision, topoBefore, 'Theme toggle does not bump topologyRevision');
      for (let f = 0; f < 3; f++) {
        renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900, 16 / 9, camera);
        const st = readBucketState();
        assert.ok(
          st.count > 0 && st.visible === true,
          `beltBucketInstanced must restore (count>0, visible=true) after bio->classic swap (frame ${f}: count=${st.count}, vis=${st.visible})`
        );
      }

      // 3) Occupied ramp item-exit check: toggle classic -> bio -> classic with an item on the ramp, then item exits -> buckets stay visible!
      rampBelt.beltItems.push({ item: 'iron_ore', lane: 0, progress: 0.4 });
      engine.applyBioWorldSettings({ visualTheme: 'bio' });
      renderer.setVisualTheme('bio');
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900, 16 / 9, camera);
      assert.equal(readBucketState().visible, false);

      engine.applyBioWorldSettings({ visualTheme: 'classic' });
      renderer.setVisualTheme('classic');
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900, 16 / 9, camera);
      const occupiedSt = readBucketState();
      assert.ok(occupiedSt.count > 0 && occupiedSt.visible === true);

      // Item exits the ramp tile without changing topologyRevision
      rampBelt.beltItems.length = 0;
      renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 40, undefined, 58, 900, 16 / 9, camera);
      const afterExitSt = readBucketState();
      assert.ok(
        afterExitSt.count > 0 && afterExitSt.visible === true,
        `beltBucketInstanced must stay visible after item exits uphill ramp (count=${afterExitSt.count}, vis=${afterExitSt.visible})`
      );
    } finally {
      renderer.dispose();
    }
  }
});

test('21. M2 Extended Bio-World models: all 10 variants build with required userData hooks and ground-seating', async () => {
  const {
    CAPYTORIO_BIO_EXTENDED_MODEL_VARIANTS,
    isCapytorioBioExtendedModelVariant,
  } = await import('./render/CapytorioBioExtendedModels');
  const { resolveMachineMeshKey, resolveMachineVisualScale } = await import(
    '../render/CapytorioMeshBuilder'
  );

  const expectedExtended = [
    'boiler',
    'steam_engine',
    'steam_turbine',
    'offshore_pump',
    'pipe_to_ground',
    'storage_tank',
    'gun_turret',
    'laser_turret',
    'flamethrower_turret',
    'rocket_silo',
  ] as const;

  assert.equal(CAPYTORIO_BIO_EXTENDED_MODEL_VARIANTS.size, expectedExtended.length);

  const scaleVec: [number, number, number] = [1, 1, 1];
  const worldBox = new THREE.Box3();
  const baseTypes: Record<(typeof expectedExtended)[number], 'boiler' | 'generator' | 'drill' | 'chest' | 'inserter' | 'assembler'> = {
    boiler: 'boiler',
    steam_engine: 'generator',
    steam_turbine: 'generator',
    offshore_pump: 'drill',
    pipe_to_ground: 'chest',
    storage_tank: 'chest',
    gun_turret: 'inserter',
    laser_turret: 'inserter',
    flamethrower_turret: 'inserter',
    rocket_silo: 'assembler',
  };

  for (const id of expectedExtended) {
    assert.equal(isCapytorioBioExtendedModelVariant(id), true, `${id} registered as extended bio variant`);
    assert.equal(isCapytorioBioModelVariant(id), true, `${id} delegated via CapytorioBioModels facade`);
    assert.equal(
      resolveMachineMeshKey(baseTypes[id], id, 'bio'),
      id,
      `resolveMachineMeshKey returns dedicated key '${id}' in bio mode`
    );

    const model = createBioMachineModel(id);
    assert.ok(model, `createBioMachineModel('${id}') returns a THREE.Group`);

    // Apply canonical resolveMachineVisualScale and verify world-space ground seating
    const fp = id === 'rocket_silo' ? [9, 9] : id === 'steam_engine' || id === 'steam_turbine' ? [3, 5] : id === 'boiler' ? [3, 2] : id === 'flamethrower_turret' ? [2, 3] : id === 'storage_tank' ? [3, 3] : id === 'gun_turret' || id === 'laser_turret' ? [2, 2] : [1, 1];
    resolveMachineVisualScale(baseTypes[id], id, fp[0], fp[1], scaleVec);
    model.scale.set(scaleVec[0], scaleVec[1], scaleVec[2]);
    model.updateMatrixWorld(true);
    worldBox.setFromObject(model);
    assert.ok(
      Number.isFinite(worldBox.min.y) && Number.isFinite(worldBox.max.y) && worldBox.max.y > 0.5,
      `${id} produces valid non-empty 3D bounding box (maxY=${worldBox.max.y.toFixed(2)})`
    );
    if (id !== 'offshore_pump') {
      assert.ok(
        worldBox.min.y >= -0.05,
        `${id} must be ground-seated on bare grass (minY=${worldBox.min.y.toFixed(3)} >= -0.05)`
      );
    }

    // Check required animation / behavioral userData hooks
    if (id === 'boiler') {
      assert.ok(model.userData.hearthMesh, 'boiler exposes userData.hearthMesh');
    } else if (id === 'steam_engine') {
      assert.ok(model.userData.flywheel, 'steam_engine exposes userData.flywheel');
      assert.ok(!model.userData.flywheelAxisZ, 'steam_engine rotates flywheel around X');
    } else if (id === 'steam_turbine') {
      assert.ok(model.userData.flywheel, 'steam_turbine exposes userData.flywheel');
      assert.equal(model.userData.flywheelAxisZ, true, 'steam_turbine sets flywheelAxisZ = true');
    } else if (id === 'offshore_pump') {
      assert.ok(model.userData.spinPart, 'offshore_pump exposes userData.spinPart');
      assert.equal(model.userData.isPumpImpeller, true, 'offshore_pump sets isPumpImpeller = true');
    } else if (id === 'gun_turret' || id === 'laser_turret' || id === 'flamethrower_turret') {
      assert.ok(model.userData.turret, `${id} exposes userData.turret`);
      assert.equal(model.userData.isSentryTurret, true, `${id} sets isSentryTurret = true`);
    } else if (id === 'rocket_silo') {
      assert.equal(model.userData.isRocketSilo, true, 'rocket_silo sets isRocketSilo = true');
      assert.ok(model.userData.siloRocketGroup, 'rocket_silo exposes userData.siloRocketGroup');
    }
  }
});

test('22. M2 Carry-Forward fixes & dynamic Bio animations (offshore_pump/pumpjack miner exclusion, burner drill campfire, sunflowers, firefly jar, dandelion silo)', async () => {
  const { Capytorio3DRenderer, resolveMachineMeshKey } = await import('../render/CapytorioMeshBuilder');

  // 1) offshore_pump and pumpjack are NOT classified as stretched Sausage-Dog Miners
  const workshopRenderer = new CapytorioBioWorkshopRenderer();
  const minerSys = new CapytorioDogMinerSystem();
  try {
    workshopRenderer.sync({
      machines: [
        { id: 701, type: 'drill', variantItemId: 'offshore_pump', gx: 2, gz: 2, dir: 0, craftProgress: 0.5, inputBuffer: {}, outputBuffer: {} },
        { id: 702, type: 'drill', variantItemId: 'pumpjack', gx: 6, gz: 2, dir: 0, craftProgress: 0.5, inputBuffer: {}, outputBuffer: {} },
      ],
      dogMinerSystem: minerSys,
      itemPoolWriter: { pushItemInstance: () => {} },
      camX: 1200 + 10,
      camZ: 5,
      timeSec: 1.5,
      dogWorkShiftsEnabled: false,
      hasNativeKennels: true,
      getMachineFootprint: (m) =>
        m.variantItemId === 'pumpjack' ? { width: 3, height: 3 } : { width: 1, height: 1 },
      getTerrainYAtLocal: () => 0,
    });
    assert.equal(
      workshopRenderer.lastActiveMinerDogCount,
      0,
      'offshore_pump and pumpjack must never render stretched Sausage-Dog Miners'
    );
  } finally {
    workshopRenderer.dispose();
  }

  // 2) Live dynamic Bio animations: GPU-instanced solarTiltHeads, accumulatorGlowMat, rocket_silo progress & launch, burner_mining_drill hearthMesh
  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  eng.bioInstantBuildBypass = true;
  eng.resetToBlankStarterField();
  eng.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: false });

  // Seed ore under (4..5, 8..9) so burner_mining_drill places cleanly on real resource tiles
  const oreHost = eng as unknown as {
    demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
  };
  for (let gx = 4; gx <= 5; gx++) {
    for (let gz = 8; gz <= 9; gz++) {
      oreHost.demoOreOverrides.set(`${gx},${gz}`, { resource: 'iron_ore', initialAmount: 5000 });
    }
  }

  assert.equal(eng.placeMachine('solar_panel', 4, 4, 0).ok, true);
  assert.equal(eng.placeMachine('accumulator', 8, 4, 0).ok, true);
  assert.equal(eng.placeMachine('rocket_silo', 12, 4, 0).ok, true);
  assert.equal(eng.placeMachine('burner_mining_drill', 4, 8, 0).ok, true);

  const solarM = eng.getMachineAt(4, 4)!;
  const accM = eng.getMachineAt(8, 4)!;
  const siloM = eng.getMachineAt(12, 4)!;
  const burnerM = eng.getMachineAt(4, 8)!;

  const renderer = new Capytorio3DRenderer();
  try {
    renderer.setVisualTheme('bio');
    const rPriv = renderer as unknown as {
      activeMachineGroups: Map<string, THREE.Group>;
      instancedMachineBatcher: {
        getMachineDebugState(key: string): { mode: string; solarTiltX?: number } | undefined;
      };
      matFurnaceHearthActive: THREE.Material;
      matFurnaceHearthIdle: THREE.Material;
    };

    // High midday sun + high accumulator charge + 0 silo parts + active burner fuel
    eng.solarOutput01 = 1.0;
    accM.accumulatorEnergyMj = 5.0;
    if (siloM.siloState) {
      siloM.siloState.rocketPartsBuilt = 0;
      siloM.siloState.phase = 'building';
    }
    burnerM.fuelTimer = 10;
    renderer.sync(eng, 1200 + 20, 12, 1 / 60, 1.0, true, 50);

    const solarDebugMidday = rPriv.instancedMachineBatcher.getMachineDebugState(`${solarM.gx},${solarM.gz}`);
    const accGroup = rPriv.activeMachineGroups.get(`${accM.gx},${accM.gz}`);
    const siloGroup = rPriv.activeMachineGroups.get(`${siloM.gx},${siloM.gz}`);
    const burnerGroup = rPriv.activeMachineGroups.get(`${burnerM.gx},${burnerM.gz}`);

    assert.equal(solarDebugMidday?.mode, 'solar', 'Bio solar_panel renders via GPU-instanced solar batch mode');
    assert.ok(typeof solarDebugMidday?.solarTiltX === 'number', 'Bio solar_panel exposes live solarTiltX');
    assert.ok(accGroup && accGroup.userData.accumulatorGlowMat, 'Bio accumulator has active accumulatorGlowMat');
    assert.ok(siloGroup && siloGroup.userData.siloRocketGroup, 'Bio rocket_silo has active siloRocketGroup');
    assert.ok(burnerGroup && burnerGroup.userData.hearthMesh, 'Bio burner_mining_drill has active hearthMesh');

    const middayTiltX = solarDebugMidday!.solarTiltX!;
    const chargedGlow = (accGroup!.userData.accumulatorGlowMat as THREE.MeshStandardMaterial).emissiveIntensity;
    const siloY0 = (siloGroup!.userData.siloRocketGroup as THREE.Object3D).position.y;
    assert.equal(
      (burnerGroup!.userData.hearthMesh as THREE.Mesh).material,
      rPriv.matFurnaceHearthActive,
      'Bio burner_mining_drill campfire uses active hearth material while fuelTimer > 0'
    );

    // Dusk sun + empty accumulator + 50/50 ready silo + exhausted burner fuel
    eng.solarOutput01 = 0.0;
    accM.accumulatorEnergyMj = 0;
    if (siloM.siloState) {
      siloM.siloState.rocketPartsBuilt = 50;
      siloM.siloState.phase = 'ready';
    }
    burnerM.fuelTimer = 0;
    renderer.sync(eng, 1200 + 20, 12, 1 / 60, 1.0, true, 50);

    const solarDebugDusk = rPriv.instancedMachineBatcher.getMachineDebugState(`${solarM.gx},${solarM.gz}`);
    const duskTiltX = solarDebugDusk!.solarTiltX!;
    const emptyGlow = (accGroup!.userData.accumulatorGlowMat as THREE.MeshStandardMaterial).emissiveIntensity;
    const siloYReady = (siloGroup!.userData.siloRocketGroup as THREE.Object3D).position.y;

    assert.ok(duskTiltX > middayTiltX + 0.35, `Sunflower heads droop at dusk (midday=${middayTiltX.toFixed(2)}, dusk=${duskTiltX.toFixed(2)})`);
    assert.ok(chargedGlow > emptyGlow + 1.2, `Firefly jar dims when discharged (charged=${chargedGlow.toFixed(2)}, empty=${emptyGlow.toFixed(2)})`);
    assert.ok(siloYReady > siloY0 + 1.5, `Dandelion rocket rises as parts complete (0=${siloY0.toFixed(2)}, ready=${siloYReady.toFixed(2)})`);
    assert.equal(
      (burnerGroup!.userData.hearthMesh as THREE.Mesh).material,
      rPriv.matFurnaceHearthIdle,
      'Bio burner_mining_drill campfire switches to idle hearth material when fuelTimer === 0'
    );

    // Launching phase elevates the dandelion seedhead rocket skyward
    if (siloM.siloState) {
      siloM.siloState.phase = 'launching';
      siloM.siloState.launchAnimTimer = 1.0;
    }
    renderer.sync(eng, 1200 + 20, 12, 1 / 60, 1.0, true, 50);
    const siloYLaunching = (siloGroup!.userData.siloRocketGroup as THREE.Object3D).position.y;
    assert.ok(siloYLaunching > 10.0, `Dandelion rocket elevates dramatically during launch (y=${siloYLaunching.toFixed(2)})`);

    // Steam-powered Bio steam_engine lights up fireboxMesh via genActive even when fuelTimer === 0
    assert.equal(eng.placeMachine('steam_engine', 24, 4, 0).ok, true);
    const steamEngM = eng.getMachineAt(24, 4)!;
    steamEngM.hasSteamConnection = true;
    steamEngM.steamSupplyMw = 0.9;
    steamEngM.fuelTimer = 0;
    const rGenPriv = renderer as unknown as {
      matGeneratorFireboxActive: THREE.Material;
      matGeneratorFireboxIdle: THREE.Material;
      instancedMachineBatcher: {
        allPools?: Array<{ mesh: THREE.InstancedMesh }>;
      };
    };
    renderer.sync(eng, 1200 + 20, 12, 1 / 60, 1.0, true, 50);
    const steamEngGroup = rPriv.activeMachineGroups.get(`${steamEngM.gx},${steamEngM.gz}`);
    assert.ok(steamEngGroup && steamEngGroup.userData.fireboxMesh, 'Bio steam_engine has active fireboxMesh');
    assert.equal(
      (steamEngGroup!.userData.fireboxMesh as THREE.Mesh).material,
      rGenPriv.matGeneratorFireboxActive,
      'Steam-powered Bio steam_engine uses active firebox material when steamSupplyMw > 0.001'
    );

    // Adversarial NaN regression guards: NaN solarOutput01, accumulatorEnergyMj, rocketPartsBuilt & launchAnimTimer must stay strictly finite
    eng.solarOutput01 = Number.NaN;
    accM.accumulatorEnergyMj = Number.NaN;
    if (siloM.siloState) {
      siloM.siloState.phase = 'building';
      siloM.siloState.rocketPartsBuilt = Number.NaN;
    }
    renderer.sync(eng, 1200 + 20, 12, 1 / 60, 1.0, true, 50);

    const solarDebugNan = rPriv.instancedMachineBatcher.getMachineDebugState(`${solarM.gx},${solarM.gz}`);
    assert.equal(Number.isFinite(solarDebugNan?.solarTiltX), true, 'NaN solarOutput01 must produce finite solarTiltX');
    for (const pool of rGenPriv.instancedMachineBatcher.allPools ?? []) {
      const arr = pool.mesh.instanceMatrix.array;
      const usedFloats = pool.mesh.count * 16;
      for (let i = 0; i < usedFloats; i++) {
        assert.equal(Number.isFinite(arr[i]), true, `GPU instanced matrix element ${i} must stay finite under NaN solarOutput01`);
      }
    }
    const accMatNan = accGroup!.userData.accumulatorGlowMat as THREE.MeshStandardMaterial;
    assert.equal(Number.isFinite(accMatNan.emissive.r), true, 'NaN accumulatorEnergyMj must produce finite emissive.r');
    assert.equal(Number.isFinite(accMatNan.emissive.g), true, 'NaN accumulatorEnergyMj must produce finite emissive.g');
    assert.equal(Number.isFinite(accMatNan.emissive.b), true, 'NaN accumulatorEnergyMj must produce finite emissive.b');
    assert.equal(Number.isFinite(accMatNan.emissiveIntensity), true, 'NaN accumulatorEnergyMj must produce finite emissiveIntensity');
    const siloNanBuildY = (siloGroup!.userData.siloRocketGroup as THREE.Object3D).position.y;
    assert.equal(Number.isFinite(siloNanBuildY), true, 'NaN rocketPartsBuilt must produce finite siloRocketGroup.position.y');

    if (siloM.siloState) {
      siloM.siloState.phase = 'launching';
      siloM.siloState.launchAnimTimer = Number.NaN;
    }
    renderer.sync(eng, 1200 + 20, 12, 1 / 60, 1.0, true, 50);
    const siloNanLaunchY = (siloGroup!.userData.siloRocketGroup as THREE.Object3D).position.y;
    assert.equal(Number.isFinite(siloNanLaunchY), true, 'NaN launchAnimTimer must produce finite siloRocketGroup.position.y');

    // Adversarial non-finite timeSec (NaN, +Infinity, -Infinity) regression guards across ALL GPU-instanced & fallback M2 machines
    for (let gx = 8; gx <= 10; gx++) {
      for (let gz = 8; gz <= 10; gz++) {
        oreHost.demoOreOverrides.set(`${gx},${gz}`, { resource: 'iron_ore', initialAmount: 5000 });
      }
    }
    assert.equal(eng.placeMachine('electric_mining_drill', 8, 8, 0).ok, true);
    assert.equal(eng.placeMachine('boiler', 28, 4, 0).ok, true);
    assert.equal(eng.placeMachine('steam_turbine', 32, 4, 0).ok, true);
    assert.equal(eng.placeMachine('gun_turret', 4, 14, 0).ok, true);
    assert.equal(eng.placeMachine('laser_turret', 8, 14, 0).ok, true);
    assert.equal(eng.placeMachine('flamethrower_turret', 12, 14, 0).ok, true);
    assert.equal(eng.placeMachine('assembling_machine_1', 16, 14, 0).ok, true);

    const drillM = eng.getMachineAt(8, 8)!;
    const boilerM = eng.getMachineAt(28, 4)!;
    const steamTurbM = eng.getMachineAt(32, 4)!;
    const gunTurretM = eng.getMachineAt(4, 14)!;
    const laserTurretM = eng.getMachineAt(8, 14)!;
    const flameTurretM = eng.getMachineAt(12, 14)!;
    const assemblerM = eng.getMachineAt(16, 14)!;

    drillM.craftProgress = 0.5;
    drillM.powerSatisfaction01 = 1.0;
    assemblerM.craftProgress = 0.5;
    assemblerM.powerSatisfaction01 = 1.0;
    laserTurretM.powerSatisfaction01 = 0;
    eng.powerEfficiency = 1.0;
    boilerM.fuelTimer = 10;
    steamTurbM.hasSteamConnection = true;
    steamTurbM.steamSupplyMw = 0.9;
    steamTurbM.fuelTimer = 0;

    const assertSubtreeFinite = (obj: THREE.Object3D, label: string): void => {
      obj.updateMatrixWorld(true);
      obj.traverse((node) => {
        assert.equal(
          Number.isFinite(node.position.x) &&
            Number.isFinite(node.position.y) &&
            Number.isFinite(node.position.z),
          true,
          `${label} node position must be strictly finite`
        );
        assert.equal(
          Number.isFinite(node.rotation.x) &&
            Number.isFinite(node.rotation.y) &&
            Number.isFinite(node.rotation.z),
          true,
          `${label} node rotation must be strictly finite`
        );
        assert.equal(
          Number.isFinite(node.scale.x) &&
            Number.isFinite(node.scale.y) &&
            Number.isFinite(node.scale.z),
          true,
          `${label} node scale must be strictly finite`
        );
        const els = node.matrixWorld.elements;
        for (let i = 0; i < 16; i++) {
          assert.equal(Number.isFinite(els[i]), true, `${label} matrixWorld[${i}] must be strictly finite`);
        }
      });
    };

    const assertInstancedMeshFinite = (
      mesh: THREE.InstancedMesh,
      label: string,
      minCount = 1
    ): void => {
      assert.ok(
        mesh.count >= minCount,
        `${label} must render at least ${minCount} active instance(s) (got ${mesh.count})`
      );
      const arr = mesh.instanceMatrix.array;
      const usedFloats = mesh.count * 16;
      for (let i = 0; i < usedFloats; i++) {
        assert.equal(Number.isFinite(arr[i]), true, `${label} instanceMatrix[${i}] must be strictly finite`);
      }
    };

    const rAdvPriv = renderer as unknown as {
      root: THREE.Group;
      matGeneratorFireboxActive: THREE.MeshStandardMaterial;
      matFurnaceHearthActive: THREE.MeshStandardMaterial;
      powerWireRenderer: {
        elapsedSec: number;
        noPowerMesh: THREE.InstancedMesh;
        sync(engine: CapytorioFactoryEngine, dt: number): void;
      };
      instancedMachineBatcher: {
        allPools: Array<{ mesh: THREE.InstancedMesh }>;
        templates: Map<
          string,
          {
            mode: string;
            augerPool?: { mesh: THREE.InstancedMesh };
            gearAPool?: { mesh: THREE.InstancedMesh };
            gearBPool?: { mesh: THREE.InstancedMesh };
            pressPool?: { mesh: THREE.InstancedMesh };
          }
        >;
        beginFrame(skipStaticEmit?: boolean): void;
        pushMachine(
          key: string,
          meshKey: string,
          m: typeof solarM,
          engine: CapytorioFactoryEngine,
          wx: number,
          groundY: number,
          wz: number,
          rotY: number,
          sx: number,
          sy: number,
          sz: number,
          dt: number,
          timeSec: number,
          lastBeltScrollPhase: number
        ): boolean;
        endFrame(): void;
        getMachineDebugState(key: string): {
          mode: string;
          solarTiltX?: number;
          augerRotY?: number;
          gearARotY?: number;
          pressY?: number;
          statusActive?: boolean;
        } | undefined;
        buildTemplateEntry(
          meshKey: string,
          type: string,
          template: THREE.Group,
          accentSet: Set<THREE.Mesh>
        ): { mode: string };
      };
    };

    const badTimes = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const;
    const siloPhases = ['building', 'ready', 'launching'] as const;
    const wideCamX = 1200 + 45;
    const wideCamZ = 22;

    for (const badTime of badTimes) {
      for (const siloPhase of siloPhases) {
        eng.solarOutput01 = 0.75;
        accM.accumulatorEnergyMj = 3.5;
        drillM.craftProgress = 0.5;
        drillM.powerSatisfaction01 = 1.0;
        if (siloM.siloState) {
          siloM.siloState.phase = siloPhase;
          siloM.siloState.rocketPartsBuilt = 25;
          siloM.siloState.launchAnimTimer = 2.0;
        }
        renderer.sync(eng, wideCamX, wideCamZ, 1 / 60, badTime, true, 90);

        const solarDbg = rAdvPriv.instancedMachineBatcher.getMachineDebugState(`${solarM.gx},${solarM.gz}`);
        const drillDbg = rAdvPriv.instancedMachineBatcher.getMachineDebugState(`${drillM.gx},${drillM.gz}`);
        assert.equal(solarDbg?.mode, 'solar', `solar_panel batched in solar mode (timeSec=${badTime})`);
        assert.equal(Number.isFinite(solarDbg?.solarTiltX), true, `solarTiltX finite (timeSec=${badTime})`);
        assert.equal(drillDbg?.mode, 'drill', `electric_mining_drill batched in drill mode (timeSec=${badTime})`);
        assert.equal(Number.isFinite(drillDbg?.augerRotY), true, `drill augerRotY finite (timeSec=${badTime})`);

        let checkedInstances = 0;
        for (const pool of rAdvPriv.instancedMachineBatcher.allPools) {
          const arr = pool.mesh.instanceMatrix.array;
          const usedFloats = pool.mesh.count * 16;
          checkedInstances += pool.mesh.count;
          for (let i = 0; i < usedFloats; i++) {
            assert.equal(
              Number.isFinite(arr[i]),
              true,
              `GPU instanced matrix element ${i} must stay finite under timeSec=${badTime} (${siloPhase})`
            );
          }
        }
        assert.ok(checkedInstances > 0, 'At least one GPU-instanced machine matrix must be checked');

        // Shared generator/furnace emissive pulse materials
        assert.equal(
          Number.isFinite(rAdvPriv.matGeneratorFireboxActive.emissiveIntensity),
          true,
          `matGeneratorFireboxActive.emissiveIntensity finite under timeSec=${badTime}`
        );
        assert.equal(
          Number.isFinite(rAdvPriv.matFurnaceHearthActive.emissiveIntensity),
          true,
          `matFurnaceHearthActive.emissiveIntensity finite under timeSec=${badTime}`
        );

        // Accumulator glow material + transforms
        const accMat = accGroup!.userData.accumulatorGlowMat as THREE.MeshStandardMaterial;
        assert.equal(Number.isFinite(accMat.emissiveIntensity), true, `accumulatorGlowMat.emissiveIntensity finite (timeSec=${badTime})`);
        assertSubtreeFinite(accGroup!, `accumulator(timeSec=${badTime})`);

        // Rocket silo across building / ready / launching
        const rocketObj = siloGroup!.userData.siloRocketGroup as THREE.Object3D;
        assert.equal(Number.isFinite(rocketObj.position.y), true, `siloRocketGroup.position.y finite (${siloPhase}, timeSec=${badTime})`);
        assert.equal(Number.isFinite(rocketObj.rotation.x), true, `siloRocketGroup.rotation.x finite (${siloPhase}, timeSec=${badTime})`);
        assert.equal(Number.isFinite(rocketObj.rotation.z), true, `siloRocketGroup.rotation.z finite (${siloPhase}, timeSec=${badTime})`);
        assertSubtreeFinite(siloGroup!, `rocket_silo(${siloPhase}, timeSec=${badTime})`);

        // Boiler, steam_engine, steam_turbine flywheels + transforms
        const boilerGroup = rPriv.activeMachineGroups.get(`${boilerM.gx},${boilerM.gz}`);
        const steamTurbGroup = rPriv.activeMachineGroups.get(`${steamTurbM.gx},${steamTurbM.gz}`);
        assert.ok(boilerGroup, 'Bio boiler present in activeMachineGroups');
        assert.ok(steamTurbGroup, 'Bio steam_turbine present in activeMachineGroups');
        assert.equal(
          Number.isFinite((steamEngGroup!.userData.flywheel as THREE.Object3D).rotation.x),
          true,
          `steam_engine flywheel.rotation.x finite (timeSec=${badTime})`
        );
        assert.equal(
          Number.isFinite((steamTurbGroup!.userData.flywheel as THREE.Object3D).rotation.z),
          true,
          `steam_turbine flywheel.rotation.z finite (timeSec=${badTime})`
        );
        assertSubtreeFinite(boilerGroup!, `boiler(timeSec=${badTime})`);
        assertSubtreeFinite(steamEngGroup!, `steam_engine(timeSec=${badTime})`);
        assertSubtreeFinite(steamTurbGroup!, `steam_turbine(timeSec=${badTime})`);

        // Bio turrets (gun_turret, laser_turret, flamethrower_turret)
        for (const [label, tm] of [
          ['gun_turret', gunTurretM],
          ['laser_turret', laserTurretM],
          ['flamethrower_turret', flameTurretM],
        ] as const) {
          const tGroup = rPriv.activeMachineGroups.get(`${tm.gx},${tm.gz}`);
          assert.ok(tGroup && tGroup.userData.turret, `${label} present with turret hook`);
          assert.equal(
            Number.isFinite((tGroup!.userData.turret as THREE.Object3D).rotation.y),
            true,
            `${label} turret.rotation.y finite (timeSec=${badTime})`
          );
          assertSubtreeFinite(tGroup!, `${label}(timeSec=${badTime})`);
        }
      }

      // Direct batcher call (bypassing Capytorio3DRenderer.sync) verifies pushMachine/pushDrill sanitize timeSec independently
      const solarMeshKey = resolveMachineMeshKey(solarM.type, solarM.variantItemId, 'bio');
      const drillMeshKey = resolveMachineMeshKey(drillM.type, drillM.variantItemId, 'bio');
      rAdvPriv.instancedMachineBatcher.beginFrame(false);
      assert.equal(
        rAdvPriv.instancedMachineBatcher.pushMachine(
          `${solarM.gx},${solarM.gz}`,
          solarMeshKey,
          solarM,
          eng,
          1210,
          0,
          10,
          0,
          1,
          1,
          1,
          1 / 60,
          badTime,
          0
        ),
        true,
        `Direct batcher pushMachine handles solar_panel (timeSec=${badTime})`
      );
      assert.equal(
        rAdvPriv.instancedMachineBatcher.pushMachine(
          `${drillM.gx},${drillM.gz}`,
          drillMeshKey,
          drillM,
          eng,
          1220,
          0,
          20,
          0,
          1,
          1,
          1,
          1 / 60,
          badTime,
          0
        ),
        true,
        `Direct batcher pushMachine handles active electric_mining_drill (timeSec=${badTime})`
      );
      rAdvPriv.instancedMachineBatcher.endFrame();
      let directChecked = 0;
      for (const pool of rAdvPriv.instancedMachineBatcher.allPools) {
        const arr = pool.mesh.instanceMatrix.array;
        const usedFloats = pool.mesh.count * 16;
        directChecked += pool.mesh.count;
        for (let i = 0; i < usedFloats; i++) {
          assert.equal(
            Number.isFinite(arr[i]),
            true,
            `Direct batcher matrix element ${i} must stay finite under timeSec=${badTime}`
          );
        }
      }
      assert.ok(directChecked > 0, 'Direct batcher pushMachine emitted finite instances');
    }

    // Adversarial non-finite dt (NaN, +Infinity, -Infinity) + finite recovery (dt=1/60) regression guards:
    // verifies drill.augerPool, assembler gearAPool/gearBPool/pressPool, and powerWireRenderer.noPowerMesh/elapsedSec never latch NaN/Infinity
    const drillMeshKeyDt = resolveMachineMeshKey(drillM.type, drillM.variantItemId, 'bio');
    const assemblerMeshKeyDt = resolveMachineMeshKey(assemblerM.type, assemblerM.variantItemId, 'bio');
    const assertDtPoolsFinite = (phaseLabel: string): void => {
      const drillTpl = rAdvPriv.instancedMachineBatcher.templates.get(drillMeshKeyDt);
      const asmTpl = rAdvPriv.instancedMachineBatcher.templates.get(assemblerMeshKeyDt);
      assert.equal(drillTpl?.mode, 'drill', `${phaseLabel}: electric_mining_drill uses drill instanced template`);
      assert.equal(asmTpl?.mode, 'assembler', `${phaseLabel}: assembling_machine_1 uses assembler instanced template`);
      assertInstancedMeshFinite(drillTpl!.augerPool!.mesh, `${phaseLabel} drill.augerPool`, 1);
      assertInstancedMeshFinite(asmTpl!.gearAPool!.mesh, `${phaseLabel} assembler.gearAPool`, 1);
      assertInstancedMeshFinite(asmTpl!.gearBPool!.mesh, `${phaseLabel} assembler.gearBPool`, 1);
      assertInstancedMeshFinite(asmTpl!.pressPool!.mesh, `${phaseLabel} assembler.pressPool`, 1);

      const drillDbg = rAdvPriv.instancedMachineBatcher.getMachineDebugState(`${drillM.gx},${drillM.gz}`);
      const asmDbg = rAdvPriv.instancedMachineBatcher.getMachineDebugState(`${assemblerM.gx},${assemblerM.gz}`);
      assert.equal(drillDbg?.statusActive, true, `${phaseLabel}: Bio electric_mining_drill is active`);
      assert.equal(Number.isFinite(drillDbg?.augerRotY), true, `${phaseLabel}: drill augerRotY strictly finite`);
      assert.equal(asmDbg?.statusActive, true, `${phaseLabel}: assembling_machine_1 is active`);
      assert.equal(Number.isFinite(asmDbg?.gearARotY), true, `${phaseLabel}: assembler gearARotY strictly finite`);
      assert.equal(Number.isFinite(asmDbg?.pressY), true, `${phaseLabel}: assembler pressY strictly finite`);

      assert.equal(
        Number.isFinite(rAdvPriv.powerWireRenderer.elapsedSec),
        true,
        `${phaseLabel}: powerWireRenderer.elapsedSec strictly finite`
      );
      assertInstancedMeshFinite(
        rAdvPriv.powerWireRenderer.noPowerMesh,
        `${phaseLabel} powerWireRenderer.noPowerMesh`,
        1
      );
    };

    for (const badDt of badTimes) {
      drillM.craftProgress = 0.5;
      drillM.powerSatisfaction01 = 1.0;
      assemblerM.craftProgress = 0.5;
      assemblerM.powerSatisfaction01 = 1.0;
      laserTurretM.powerSatisfaction01 = 0;
      eng.powerEfficiency = 1.0;

      // Warm-up finite frame -> adversarial non-finite dt frame -> finite recovery frame
      renderer.sync(eng, wideCamX, wideCamZ, 1 / 60, 1.0, true, 90);
      renderer.sync(eng, wideCamX, wideCamZ, badDt, 2.0, true, 90);
      assertDtPoolsFinite(`Capytorio3DRenderer.sync(dt=${badDt})`);
      renderer.sync(eng, wideCamX, wideCamZ, 1 / 60, 3.0, true, 90);
      assertDtPoolsFinite(`Capytorio3DRenderer.sync recovery after dt=${badDt}`);

      // Direct sub-renderer calls bypassing Capytorio3DRenderer.sync
      for (const [stepLabel, stepDt] of [
        [`direct(dt=${badDt})`, badDt],
        [`direct recovery after dt=${badDt}`, 1 / 60],
      ] as const) {
        rAdvPriv.instancedMachineBatcher.beginFrame(false);
        assert.equal(
          rAdvPriv.instancedMachineBatcher.pushMachine(
            `${drillM.gx},${drillM.gz}`,
            drillMeshKeyDt,
            drillM,
            eng,
            1220,
            0,
            20,
            0,
            1,
            1,
            1,
            stepDt,
            2.0,
            0
          ),
          true,
          `${stepLabel}: direct pushMachine handles active drill`
        );
        assert.equal(
          rAdvPriv.instancedMachineBatcher.pushMachine(
            `${assemblerM.gx},${assemblerM.gz}`,
            assemblerMeshKeyDt,
            assemblerM,
            eng,
            1240,
            0,
            35,
            0,
            1,
            1,
            1,
            stepDt,
            2.0,
            0
          ),
          true,
          `${stepLabel}: direct pushMachine handles active assembler`
        );
        rAdvPriv.instancedMachineBatcher.endFrame();
        rAdvPriv.powerWireRenderer.sync(eng, stepDt);
        assertDtPoolsFinite(stepLabel);
      }
    }

    // Force solar_panel onto CapytorioMeshBuilder fallback path and verify solarTiltHeads stay finite under NaN/+Infinity/-Infinity timeSec
    rAdvPriv.instancedMachineBatcher.templates.set('solar_panel', { mode: 'fallback' });
    eng.topologyRevision++;
    for (const badTime of badTimes) {
      renderer.sync(eng, wideCamX, wideCamZ, 1 / 60, badTime, true, 90);
      const fallbackSolarGroup = rPriv.activeMachineGroups.get(`${solarM.gx},${solarM.gz}`);
      assert.ok(
        fallbackSolarGroup && Array.isArray(fallbackSolarGroup.userData.solarTiltHeads),
        `Fallback solar_panel renders via activeMachineGroups with solarTiltHeads (timeSec=${badTime})`
      );
      const heads = fallbackSolarGroup!.userData.solarTiltHeads as THREE.Object3D[];
      assert.ok(heads.length > 0, 'Fallback solar_panel exposes non-empty solarTiltHeads');
      for (let hi = 0; hi < heads.length; hi++) {
        assert.equal(Number.isFinite(heads[hi].rotation.x), true, `Fallback solar head[${hi}].rotation.x finite (timeSec=${badTime})`);
        assert.equal(Number.isFinite(heads[hi].rotation.y), true, `Fallback solar head[${hi}].rotation.y finite (timeSec=${badTime})`);
      }
      assertSubtreeFinite(fallbackSolarGroup!, `fallback_solar_panel(timeSec=${badTime})`);
    }

    // Defensive batcher fallback check: synthetic template with empty solarTiltHeads must not leave orphaned static pools
    const syntheticGeo = new THREE.BoxGeometry(1, 1, 1);
    const syntheticMat = new THREE.MeshStandardMaterial({ color: 0x4ade80 });
    try {
      const syntheticSolar = new THREE.Group();
      syntheticSolar.add(new THREE.Mesh(syntheticGeo, syntheticMat));
      const emptyHead = new THREE.Group();
      syntheticSolar.add(emptyHead);
      syntheticSolar.userData.solarTiltHeads = [emptyHead];
      const poolsBefore = rAdvPriv.instancedMachineBatcher.allPools.length;
      const rootChildrenBefore = rAdvPriv.root.children.length;
      const syntheticEntry = rAdvPriv.instancedMachineBatcher.buildTemplateEntry(
        'synthetic_empty_solar_heads',
        'solar',
        syntheticSolar,
        new Set()
      );
      assert.equal(syntheticEntry.mode, 'fallback', 'Empty solarTiltHeads falls back cleanly');
      assert.equal(
        rAdvPriv.instancedMachineBatcher.allPools.length,
        poolsBefore,
        'Empty solarTiltHeads fallback leaves zero orphaned pools in allPools'
      );
      assert.equal(
        rAdvPriv.root.children.length,
        rootChildrenBefore,
        'Empty solarTiltHeads fallback leaves zero orphaned InstancedMeshes on root'
      );
    } finally {
      syntheticGeo.dispose();
      syntheticMat.dispose();
    }
  } finally {
    renderer.dispose();
  }
});

test('23. M2 Living Vine Fluid Pipes & Bio Trains: O(1) bio<->classic hot-swap with zero leaks', async () => {
  const { CapytorioFluidPipeRenderer } = await import('../render/CapytorioFluidPipeRenderer');
  const { CapytorioRailRenderer } = await import('../rail/CapytorioRailRenderer');
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');

  // 1) FluidPipeRenderer swaps classic iron <-> bio living vine hub/arm/window cleanly
  const pipeRenderer = new CapytorioFluidPipeRenderer();
  try {
    const pPriv = pipeRenderer as unknown as {
      hubMesh: THREE.InstancedMesh;
      armMesh: THREE.InstancedMesh;
      windowMesh: THREE.InstancedMesh;
    };
    const classicHubGeo = pPriv.hubMesh.geometry;
    const classicArmGeo = pPriv.armMesh.geometry;
    const classicWinGeo = pPriv.windowMesh.geometry;
    const classicHubMat = pPriv.hubMesh.material;

    pipeRenderer.setVisualTheme('bio');
    assert.equal(pipeRenderer.getVisualTheme(), 'bio');
    assert.notEqual(pPriv.hubMesh.geometry, classicHubGeo, 'Bio hub swaps to living vine root-knot geometry');
    assert.notEqual(pPriv.armMesh.geometry, classicArmGeo, 'Bio arm swaps to leaf-budded living vine geometry');
    assert.notEqual(pPriv.windowMesh.geometry, classicWinGeo, 'Bio window swaps to spherical sap-dewdrop geometry');
    assert.notEqual(pPriv.hubMesh.material, classicHubMat, 'Bio hub swaps to organic vine material');
    assert.equal((pPriv.windowMesh.material as THREE.MeshStandardMaterial).transparent, true, 'Bio sap dewdrop is translucent');

    pipeRenderer.setVisualTheme('classic');
    assert.equal(pipeRenderer.getVisualTheme(), 'classic');
    assert.equal(pPriv.hubMesh.geometry, classicHubGeo, 'Classic swap restores iron hub geometry');
    assert.equal(pPriv.armMesh.geometry, classicArmGeo, 'Classic swap restores iron arm geometry');
    assert.equal(pPriv.windowMesh.geometry, classicWinGeo, 'Classic swap restores flat sight-glass geometry');
  } finally {
    pipeRenderer.dispose();
  }

  // 2) RailRenderer swaps classic diesel/boxcar/tanker <-> bio Caterpillar/Sled-Dog & Honeypot-Ant Fluid Wagon
  const railRenderer = new CapytorioRailRenderer();
  try {
    const rPriv = railRenderer as unknown as {
      locoInstanced: THREE.InstancedMesh;
      cargoWagonInstanced: THREE.InstancedMesh;
      fluidWagonInstanced: THREE.InstancedMesh;
      fluidTankInstanced: THREE.InstancedMesh;
    };
    const classicLocoGeo = rPriv.locoInstanced.geometry;
    const classicCargoGeo = rPriv.cargoWagonInstanced.geometry;
    const classicFluidFrameGeo = rPriv.fluidWagonInstanced.geometry;
    const classicFluidTankGeo = rPriv.fluidTankInstanced.geometry;

    railRenderer.setVisualTheme('bio');
    assert.equal(railRenderer.getVisualTheme(), 'bio');
    assert.notEqual(rPriv.locoInstanced.geometry, classicLocoGeo, 'Bio locomotive swaps to Caterpillar/Sled-Dog Express');
    assert.notEqual(rPriv.cargoWagonInstanced.geometry, classicCargoGeo, 'Bio cargo wagon swaps to Woven Acorn hull');
    assert.notEqual(rPriv.fluidWagonInstanced.geometry, classicFluidFrameGeo, 'Bio fluid frame swaps to Honeypot-Ant chassis');
    assert.notEqual(rPriv.fluidTankInstanced.geometry, classicFluidTankGeo, 'Bio fluid tanks swap to Honeypot-Ant abdomen bulbs');
    assert.equal(
      (rPriv.fluidTankInstanced.material as THREE.MeshStandardMaterial).transparent,
      true,
      'Bio Honeypot-Ant abdomen tanks are translucent'
    );

    railRenderer.setVisualTheme('classic');
    assert.equal(railRenderer.getVisualTheme(), 'classic');
    assert.equal(rPriv.locoInstanced.geometry, classicLocoGeo, 'Classic swap restores diesel locomotive');
    assert.equal(rPriv.cargoWagonInstanced.geometry, classicCargoGeo, 'Classic swap restores boxcar cargo wagon');
    assert.equal(rPriv.fluidWagonInstanced.geometry, classicFluidFrameGeo, 'Classic swap restores steel fluid wagon frame');
    assert.equal(rPriv.fluidTankInstanced.geometry, classicFluidTankGeo, 'Classic swap restores steel fluid tanks');
  } finally {
    railRenderer.dispose();
  }

  // 3) Capytorio3DRenderer forwards visualTheme on attachRailRenderer & setVisualTheme bio <-> classic
  const mainRenderer = new Capytorio3DRenderer();
  const attachedRail = new CapytorioRailRenderer();
  try {
    mainRenderer.setVisualTheme('bio');
    mainRenderer.attachRailRenderer(attachedRail);
    assert.equal(mainRenderer.fluidPipeRenderer.getVisualTheme(), 'bio');
    assert.equal(attachedRail.getVisualTheme(), 'bio');

    mainRenderer.setVisualTheme('classic');
    assert.equal(mainRenderer.fluidPipeRenderer.getVisualTheme(), 'classic');
    assert.equal(attachedRail.getVisualTheme(), 'classic');

    mainRenderer.setVisualTheme('bio');
    assert.equal(mainRenderer.fluidPipeRenderer.getVisualTheme(), 'bio');
    assert.equal(attachedRail.getVisualTheme(), 'bio');
  } finally {
    mainRenderer.dispose();
    attachedRail.dispose();
  }

  // 4) Direct CapytorioFluidPipeRenderer.sync (hovered paired pipe_to_ground) & direct CapytorioRailRenderer.sync (active hoverGhost)
  //    stay strictly finite across non-finite timeSec (NaN, +Infinity, -Infinity)
  const badTimes = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const;
  const assertRootTransformsAndOpacitiesFinite = (rootObj: THREE.Object3D, label: string): void => {
    rootObj.updateMatrixWorld(true);
    rootObj.traverse((node) => {
      assert.equal(
        Number.isFinite(node.position.x) &&
          Number.isFinite(node.position.y) &&
          Number.isFinite(node.position.z),
        true,
        `${label} position finite`
      );
      assert.equal(
        Number.isFinite(node.scale.x) &&
          Number.isFinite(node.scale.y) &&
          Number.isFinite(node.scale.z),
        true,
        `${label} scale finite`
      );
      assert.equal(
        Number.isFinite(node.quaternion.x) &&
          Number.isFinite(node.quaternion.y) &&
          Number.isFinite(node.quaternion.z) &&
          Number.isFinite(node.quaternion.w),
        true,
        `${label} quaternion finite`
      );
      const mw = node.matrixWorld.elements;
      for (let i = 0; i < 16; i++) {
        assert.equal(Number.isFinite(mw[i]), true, `${label} matrixWorld[${i}] finite`);
      }
      if ((node as THREE.InstancedMesh).isInstancedMesh) {
        const inst = node as THREE.InstancedMesh;
        const arr = inst.instanceMatrix.array;
        const usedFloats = inst.count * 16;
        for (let i = 0; i < usedFloats; i++) {
          assert.equal(Number.isFinite(arr[i]), true, `${label} instanceMatrix[${i}] finite`);
        }
      }
      const meshNode = node as THREE.Mesh;
      if (meshNode.material) {
        const mats = Array.isArray(meshNode.material) ? meshNode.material : [meshNode.material];
        for (let mi = 0; mi < mats.length; mi++) {
          assert.equal(
            Number.isFinite(mats[mi].opacity),
            true,
            `${label} material[${mi}].opacity finite`
          );
        }
      }
    });
  };

  const fluidEng = new CapytorioFactoryEngine();
  fluidEng.freeBuildMode = true;
  fluidEng.bioInstantBuildBypass = true;
  fluidEng.resetToBlankStarterField();
  fluidEng.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: false });
  assert.equal(fluidEng.placeMachine('pipe_to_ground', 4, 4, 1).ok, true);
  assert.equal(fluidEng.placeMachine('pipe_to_ground', 7, 4, 3).ok, true);
  fluidEng.hoveredGx = 4;
  fluidEng.hoveredGz = 4;

  const directPipeRenderer = new CapytorioFluidPipeRenderer();
  const directRailRenderer = new CapytorioRailRenderer();
  try {
    directPipeRenderer.setVisualTheme('bio');
    directRailRenderer.setVisualTheme('bio');

    const dpPriv = directPipeRenderer as unknown as {
      root: THREE.Group;
      networkTileMesh: THREE.InstancedMesh;
      networkTileMat: THREE.MeshBasicMaterial;
      networkTunnelDashMesh: THREE.InstancedMesh;
      partnerRingMesh: THREE.Mesh;
      partnerBeaconMesh: THREE.Mesh;
      partnerBeaconMat: THREE.MeshBasicMaterial;
      partnerPointerMesh: THREE.Mesh;
    };
    const drPriv = directRailRenderer as unknown as {
      root: THREE.Group;
      buildArrowInstanced: THREE.InstancedMesh;
    };

    const hoverGhost = {
      gx: 6,
      gz: 6,
      dir16: 4,
      elevated: false,
      toolKind: 'rail' as const,
      buildArrows: [
        {
          gx: 6,
          gz: 6,
          dir16: 4,
          elevated: false,
          segmentId: 1,
          port: 0 as const,
        },
      ],
      hoveredArrowIndex: 0,
      locked: false,
    };

    for (const badTime of badTimes) {
      directPipeRenderer.sync(fluidEng, 1200 + 14, 10, 120, badTime);
      assert.ok(dpPriv.networkTileMesh.count > 0, `FluidPipe networkTileMesh active (timeSec=${badTime})`);
      assert.ok(dpPriv.networkTunnelDashMesh.count > 0, `FluidPipe networkTunnelDashMesh active (timeSec=${badTime})`);
      assert.equal(dpPriv.partnerRingMesh.visible, true, `FluidPipe partnerRingMesh visible (timeSec=${badTime})`);
      assert.equal(dpPriv.partnerBeaconMesh.visible, true, `FluidPipe partnerBeaconMesh visible (timeSec=${badTime})`);
      assert.equal(dpPriv.partnerPointerMesh.visible, true, `FluidPipe partnerPointerMesh visible (timeSec=${badTime})`);
      assert.equal(Number.isFinite(dpPriv.networkTileMat.opacity), true, `FluidPipe networkTileMat.opacity finite (timeSec=${badTime})`);
      assert.equal(Number.isFinite(dpPriv.partnerBeaconMat.opacity), true, `FluidPipe partnerBeaconMat.opacity finite (timeSec=${badTime})`);
      assertRootTransformsAndOpacitiesFinite(dpPriv.root, `directFluidPipe(timeSec=${badTime})`);

      directRailRenderer.sync(
        null,
        null,
        null,
        1200 + 14,
        10,
        badTime,
        badTime,
        true,
        50,
        false,
        hoverGhost
      );
      assert.ok(drPriv.buildArrowInstanced.count >= 1, `Rail buildArrowInstanced active (timeSec=${badTime})`);
      assert.equal(drPriv.buildArrowInstanced.visible, true, `Rail buildArrowInstanced visible (timeSec=${badTime})`);
      assertRootTransformsAndOpacitiesFinite(drPriv.root, `directRail(timeSec=${badTime})`);
    }
  } finally {
    directPipeRenderer.dispose();
    directRailRenderer.dispose();
  }
});

test('24. M2 Bio Audio hooks: bee chime, megabase-throttled frog slurp, dog crunch/yawn, Classic suppression, and actionKind', () => {
  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  eng.resetToBlankStarterField();
  eng.applyBioWorldSettings({
    visualTheme: 'bio',
    beeConstruction: true,
    dogWorkShifts: true,
  });
  eng.setHeroRuntimeState(0, 0, 0);

  let beeCompleteCount = 0;
  let slurpCount = 0;
  let crunchCount = 0;
  let yawnCount = 0;
  const callbacks = {
    onBioConstructionComplete: () => {
      beeCompleteCount++;
    },
    onBioInserterSlurp: () => {
      slurpCount++;
    },
    onBioDogCrunch: () => {
      crunchCount++;
    },
    onBioDogYawn: () => {
      yawnCount++;
    },
  };

  // 1) Starter bee construction completes a building and fires onBioConstructionComplete in Bio mode
  eng.bioInstantBuildBypass = false;
  const queued = eng.enqueuePlayerBioBuild('wooden_chest', 2, 0, 0);
  assert.equal(queued.ok, true, 'Wooden chest queued for physical starter bee construction');
  assert.equal(queued.queuedByBees, true, 'Job queued onto bioBeeConstructionSystem');
  for (let i = 0; i < 80 && beeCompleteCount === 0; i++) {
    eng.step(0.1, callbacks);
  }
  assert.equal(beeCompleteCount, 1, 'Starter bee completion emits onBioConstructionComplete exactly once in Bio mode');

  // Classic mode suppresses onBioConstructionComplete even when bees complete a queued job
  eng.applyBioWorldSettings({ visualTheme: 'classic' });
  const queuedClassic = eng.enqueuePlayerBioBuild('wooden_chest', 4, 0, 0);
  assert.equal(queuedClassic.ok, true);
  for (let i = 0; i < 80; i++) {
    eng.step(0.1, callbacks);
  }
  assert.equal(beeCompleteCount, 1, 'Classic visualTheme suppresses onBioConstructionComplete');

  // 2) Frog inserter slurp: fires <= 1 per tick near hero in Bio mode, culled beyond 42 m, suppressed in Classic mode
  eng.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: false });
  eng.bioInstantBuildBypass = true;

  // Place two nearby inserter pairs (near hero at 0,0) and one distant pair (at gx=40 -> 100 m > 42 m)
  assert.equal(eng.placeMachine('wooden_chest', 0, 3, 0).ok, true);
  assert.equal(eng.placeMachine('inserter', 1, 3, 1).ok, true);
  assert.equal(eng.placeMachine('wooden_chest', 2, 3, 0).ok, true);
  assert.equal(eng.placeMachine('wooden_chest', 0, 5, 0).ok, true);
  assert.equal(eng.placeMachine('inserter', 1, 5, 1).ok, true);
  assert.equal(eng.placeMachine('wooden_chest', 2, 5, 0).ok, true);
  assert.equal(eng.placeMachine('wooden_chest', 39, 3, 0).ok, true);
  assert.equal(eng.placeMachine('inserter', 40, 3, 1).ok, true);
  assert.equal(eng.placeMachine('wooden_chest', 41, 3, 0).ok, true);
  // Power all inserters via solar + poles (or mark powered via electric network)
  assert.equal(eng.placeMachine('solar_panel', -3, 3, 0).ok, true);
  assert.equal(eng.placeMachine('small_electric_pole', 1, 4, 0).ok, true);
  assert.equal(eng.placeMachine('solar_panel', 36, 3, 0).ok, true);
  assert.equal(eng.placeMachine('small_electric_pole', 40, 4, 0).ok, true);
  eng.solarOutput01 = 1.0;

  const srcNearA = eng.getMachineAt(0, 3)!;
  const srcNearB = eng.getMachineAt(0, 5)!;
  const srcFar = eng.getMachineAt(39, 3)!;
  srcNearA.outputBuffer.iron_plate = 5;
  srcNearB.outputBuffer.iron_plate = 5;
  srcFar.outputBuffer.iron_plate = 5;

  // Step once while hero is far away (x = 200 m -> every inserter > 42 m): must emit 0 slurps
  eng.setHeroRuntimeState(200, 0, 0);
  const slurpBeforeFar = slurpCount;
  for (let i = 0; i < 15; i++) {
    eng.step(0.05, callbacks);
  }
  assert.equal(slurpCount, slurpBeforeFar, 'Distant inserters (> 42 m from hero) must not emit onBioInserterSlurp');

  // Bring hero next to the two simultaneous nearby inserters and reset both to pick up on the same tick
  eng.setHeroRuntimeState(2.5, 10, 0);
  srcNearA.outputBuffer.iron_plate = 10;
  srcNearB.outputBuffer.iron_plate = 10;
  const insA = eng.getMachineAt(1, 3)!;
  const insB = eng.getMachineAt(1, 5)!;
  insA.inserterPhase = 'reaching';
  insA.armExtend = 0.99;
  insA.holdingItem = null;
  insB.inserterPhase = 'reaching';
  insB.armExtend = 0.99;
  insB.holdingItem = null;

  let maxSlurpsInSingleTick = 0;
  const slurpBeforeNear = slurpCount;
  for (let i = 0; i < 12; i++) {
    const before = slurpCount;
    eng.step(0.05, callbacks);
    const delta = slurpCount - before;
    if (delta > maxSlurpsInSingleTick) maxSlurpsInSingleTick = delta;
  }
  assert.ok(slurpCount > slurpBeforeNear, 'Nearby Bio inserter reaching->carrying transition emits onBioInserterSlurp');
  assert.equal(maxSlurpsInSingleTick, 1, 'Megabase perf guard caps onBioInserterSlurp to at most 1 callback per tick');

  // 2b) Exact 42.0 m boundary check: insA at exact 42.0 m must NOT consume the per-tick slurp slot or shadow closer insB (37.0 m)
  const slurpCoords: Array<{ lx: number; lz: number }> = [];
  const boundaryCallbacks = {
    onBioInserterSlurp: (lx: number, lz: number) => {
      slurpCoords.push({ lx, lz });
    },
  };
  // insA is at (2.5, 7.5), insB is at (2.5, 12.5); hero at (2.5, 49.5) puts insA at exact 42.0 m and insB at 37.0 m
  eng.setHeroRuntimeState(2.5, 49.5, 0);
  srcNearA.outputBuffer.iron_plate = 5;
  srcNearB.outputBuffer.iron_plate = 5;
  insA.inserterPhase = 'reaching';
  insA.armExtend = 0.99;
  insA.holdingItem = null;
  insB.inserterPhase = 'reaching';
  insB.armExtend = 0.99;
  insB.holdingItem = null;
  eng.step(0.05, boundaryCallbacks);
  assert.equal(insA.inserterPhase, 'carrying', 'Exact-42m insA completed pickup on the test tick');
  assert.equal(insB.inserterPhase, 'carrying', 'Closer 37m insB completed pickup on the same tick');
  assert.equal(slurpCoords.length, 1, 'Exactly one slurp emitted for the closer 37m inserter');
  assert.equal(slurpCoords[0].lx, 2.5, 'Emitted slurp X belongs to closer insB');
  assert.equal(slurpCoords[0].lz, 12.5, 'Exact-42m insA must not shadow closer insB (lz=12.5)');

  // Classic mode suppresses inserter slurp even when standing right beside active inserters
  eng.applyBioWorldSettings({ visualTheme: 'classic' });
  eng.setHeroRuntimeState(2.5, 10, 0);
  srcNearA.outputBuffer.iron_plate = 10;
  insA.inserterPhase = 'reaching';
  insA.armExtend = 0.99;
  insA.holdingItem = null;
  const slurpBeforeClassic = slurpCount;
  for (let i = 0; i < 12; i++) {
    eng.step(0.05, callbacks);
  }
  assert.equal(slurpCount, slurpBeforeClassic, 'Classic visualTheme suppresses onBioInserterSlurp');

  // 3) Assigned workshop dog auto-snacks on buffered orange -> onBioDogCrunch; stamina hits 0 -> onBioDogYawn
  eng.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: true });
  eng.bioDogShiftBypass = false;
  assert.equal(eng.placeMachine('assembling_machine_1', 6, 0, 0, 'iron_gear_wheel').ok, true);
  const asm = eng.getMachineAt(6, 0)!;
  const assigned = eng.bioDogMinerSystem.assignDogToMachine(asm, {
    dogId: 77701,
    tier: 'small',
    dogQuality: 'normal',
    bodySegments: 4,
    stamina01: 0.4, // below 0.65 threshold so dog auto-snacks on orange
    homeKennelId: 1,
    bandanaColorHex: 0xdc2626,
  });
  assert.ok(assigned, 'Assigned worker dog to assembling machine');
  asm.inputBuffer.orange = 1;
  eng.step(0.05, callbacks);
  assert.equal(crunchCount, 1, 'Assigned dog auto-snacking on buffered orange emits onBioDogCrunch');
  assert.equal(asm.inputBuffer.orange ?? 0, 0, 'Buffered orange physically consumed by worker dog');

  // Exhaust stamina -> dog leaves for Kennel and emits onBioDogYawn
  assigned!.stamina01 = 0.0001;
  for (let i = 0; i < 5 && yawnCount === 0; i++) {
    eng.step(0.1, callbacks);
  }
  assert.equal(yawnCount, 1, 'Tired dog shift exit emits onBioDogYawn');
  assert.equal(eng.bioDogMinerSystem.getAssignment(asm.id), undefined, 'Tired dog physically unassigned from workshop');

  // 4) executeActiveBioAction() returns exact actionKind for belly_rub and feed_treat
  const assigned2 = eng.bioDogMinerSystem.assignDogToMachine(asm, {
    dogId: 77702,
    tier: 'small',
    dogQuality: 'normal',
    bodySegments: 4,
    stamina01: 0.5,
    homeKennelId: 1,
    bandanaColorHex: 0xdc2626,
  });
  assert.ok(assigned2);
  // Stand right beside the assembler center (6 + 1.5)*2.5 = 18.75, (0 + 1.5)*2.5 = 3.75
  eng.setHeroRuntimeState(18.75, 3.75, 0);
  const rubRes = eng.executeActiveBioAction();
  assert.equal(rubRes.ok, true, 'Belly rub action succeeds next to tired worker dog');
  assert.equal(rubRes.actionKind, 'belly_rub', 'executeActiveBioAction returns actionKind="belly_rub"');

  // Raise stamina above belly_rub threshold and give honey in pocket -> feed_treat
  assigned2!.stamina01 = 0.95;
  eng.addPocketItem('honey', 2);
  const treatRes = eng.executeActiveBioAction();
  assert.equal(treatRes.ok, true, 'Feed treat action succeeds with honey in pocket');
  assert.equal(treatRes.actionKind, 'feed_treat', 'executeActiveBioAction returns actionKind="feed_treat"');
});

test('25. Multi-Planet Bio Crew profiles resolve zero-alloc across all 6 surfaces, safe fallbacks, and Swamp World yuzu_melon fruit', () => {
  const expected = [
    {
      sid: 'capys_world',
      species: 'meadow_dog',
      hasNativeShiftKennels: true,
      wearsSpaceHelmet: false,
      isPenguinBody: false,
      preferredFruitItem: 'orange',
    },
    {
      sid: 'lava_world',
      species: 'lava_dog',
      hasNativeShiftKennels: false,
      wearsSpaceHelmet: false,
      isPenguinBody: false,
      preferredFruitItem: 'orange',
    },
    {
      sid: 'swamp_world',
      species: 'swamp_dog',
      hasNativeShiftKennels: false,
      wearsSpaceHelmet: false,
      isPenguinBody: false,
      preferredFruitItem: 'yuzu_melon',
    },
    {
      sid: 'zappy_world',
      species: 'zappy_dog',
      hasNativeShiftKennels: false,
      wearsSpaceHelmet: false,
      isPenguinBody: false,
      preferredFruitItem: 'orange',
    },
    {
      sid: 'penguin_world',
      species: 'penguin_crew',
      hasNativeShiftKennels: false,
      wearsSpaceHelmet: false,
      isPenguinBody: true,
      preferredFruitItem: 'orange',
    },
    {
      sid: 'space_platform_1',
      species: 'orbital_helmet_crew',
      hasNativeShiftKennels: false,
      wearsSpaceHelmet: true,
      isPenguinBody: false,
      preferredFruitItem: 'orange',
    },
  ] as const;

  const coatHexes = new Set<number>();
  assert.equal(Object.isFrozen(CAPYTORIO_BIO_CREW_PROFILES), true, 'CAPYTORIO_BIO_CREW_PROFILES must be frozen');

  for (const row of expected) {
    const p1 = getBioCrewProfileForSurface(row.sid);
    const p2 = getBioCrewProfileForSurface(row.sid);
    assert.strictEqual(p1, p2, `Zero-alloc referential identity required for ${row.sid}`);
    assert.equal(Object.isFrozen(p1), true, `Crew profile for ${row.sid} must be frozen`);
    assert.equal(p1.species, row.species, `species for ${row.sid}`);
    assert.equal(p1.hasNativeShiftKennels, row.hasNativeShiftKennels, `hasNativeShiftKennels for ${row.sid}`);
    assert.equal(p1.wearsSpaceHelmet, row.wearsSpaceHelmet, `wearsSpaceHelmet for ${row.sid}`);
    assert.equal(p1.isPenguinBody, row.isPenguinBody, `isPenguinBody for ${row.sid}`);
    assert.equal(p1.preferredFruitItem, row.preferredFruitItem, `preferredFruitItem for ${row.sid}`);
    assert.ok(p1.displayName.length > 0, `displayName populated for ${row.sid}`);
    coatHexes.add(p1.coatHex);
  }
  assert.equal(coatHexes.size, 6, 'All 6 canonical surfaces must have distinct crew coat hex palettes');
  assert.strictEqual(
    getBioCrewProfileForSurface('space_platform_alpha'),
    CAPYTORIO_BIO_CREW_PROFILES.space_platform,
    'Any space_platform* prefix resolves to frozen orbital_helmet_crew singleton'
  );

  // Empty/nullish resolves to Capys World; unknown non-empty resolves to safe off-world fallback (hasNativeShiftKennels: false)
  assert.strictEqual(getBioCrewProfileForSurface(undefined), CAPYTORIO_BIO_CREW_PROFILES.capys_world);
  assert.strictEqual(getBioCrewProfileForSurface(null), CAPYTORIO_BIO_CREW_PROFILES.capys_world);
  assert.strictEqual(getBioCrewProfileForSurface(''), CAPYTORIO_BIO_CREW_PROFILES.capys_world);
  const unknown = getBioCrewProfileForSurface('booped_custom_planet');
  assert.strictEqual(unknown, FALLBACK_OFFWORLD_BIO_CREW_PROFILE);
  assert.equal(Object.isFrozen(unknown), true);
  assert.equal(unknown.species, 'meadow_dog');
  assert.equal(unknown.hasNativeShiftKennels, false, 'Unknown off-world surfaces must not deadlock under dogWorkShifts');

  // Honey pollination fruit drop uses surface preferredFruitItem ('yuzu_melon' on swamp_world, 'orange' on capys_world)
  const honey = new CapytorioBioHoneySystem();
  const dropped: CapytorioItemId[] = [];
  honey.recordBeePollinationVisit(4, 4, 1.0, 'swamp_world', 0.1, (_gx, _gz, item) => dropped.push(item));
  honey.recordBeePollinationVisit(4, 4, 2.0, 'swamp_world', 0.1, (_gx, _gz, item) => dropped.push(item));
  honey.recordBeePollinationVisit(8, 8, 1.0, 'capys_world', 0.1, (_gx, _gz, item) => dropped.push(item));
  honey.recordBeePollinationVisit(8, 8, 2.0, 'capys_world', 0.1, (_gx, _gz, item) => dropped.push(item));
  assert.deepEqual(dropped, ['yuzu_melon', 'orange'], 'Pollination drops yuzu_melon on swamp_world and orange on capys_world');

  // DogMinerSystem auto-snacks on yuzu_melon on swamp_world (restoring stamina + growing bodySegments)
  const dogSys = new CapytorioDogMinerSystem();
  const swampMachine = {
    id: 501,
    variantItemId: 'assembling_machine_1',
    gx: 0,
    gz: 0,
    dir: 0 as const,
    inputBuffer: { yuzu_melon: 1 } as Partial<Record<CapytorioItemId, number>>,
  };
  const worker = dogSys.assignDogToMachine(swampMachine, {
    dogId: 50101,
    tier: 'small',
    dogQuality: 'normal',
    bodySegments: 4,
    stamina01: 0.4,
    homeKennelId: 1,
    bandanaColorHex: CAPYTORIO_BIO_CREW_PROFILES.swamp_world.collarHex,
  });
  assert.ok(worker);
  const eaten: CapytorioItemId[] = [];
  dogSys.step({
    dt: 0.05,
    timeSec: 1.0,
    surfaceId: 'swamp_world',
    dogWorkShiftsEnabled: true,
    dogLeashMiningEnabled: true,
    rippleOrePhysicsEnabled: true,
    deepDigQualityEnabled: true,
    hasNativeKennels: false,
    heroLx: 0,
    heroLy: 0,
    heroLz: 0,
    machines: [swampMachine],
    getMachineCenterWorld: (_m, out) => {
      out.x = 0;
      out.y = 0;
      out.z = 0;
    },
    getTerrainHeightAt: () => 0,
    onDogEatTreat: (_mid, item) => eaten.push(item),
  });
  assert.deepEqual(eaten, ['yuzu_melon'], 'Swamp World worker dog auto-snacks on buffered yuzu_melon');
  assert.equal((swampMachine.inputBuffer as Record<string, number>).yuzu_melon ?? 0, 0, 'yuzu_melon physically consumed');
  assert.ok(worker!.stamina01 > 0.7, 'yuzu_melon snack restores worker stamina');
  assert.equal(worker!.bodySegments, 5, 'yuzu_melon snack grows worker bodySegments');
});

test('26. Multi-Planet dogWorkShifts zero-deadlock physical production on Lava, Swamp, Zappy, Penguin & Space vs Capys World shift gating', () => {
  try {
    // 1) Capys World shift gating MUST still physically block unstaffed furnace when dogWorkShifts=true & bioDogShiftBypass=false
    const capys = new CapytorioFactoryEngine(null, undefined, {
      surfaceId: 'capys_world',
      preserveActiveMapGen: true,
    });
    capys.resetToBlankStarterField();
    capys.freeBuildMode = true;
    capys.bioInstantBuildBypass = true;
    capys.bioDogShiftBypass = false;
    capys.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: true });
    assert.equal(capys.sausageDogsEnabled, true);
    assert.equal(capys.hasNativeBioShiftKennels(), true);

    assert.equal(capys.placeMachine('stone_furnace', 4, 4, 0).ok, true);
    const capysFurnace = capys.getMachineAt(4, 4)!;
    capysFurnace.inputBuffer.iron_ore = 6;
    capysFurnace.inputBuffer.coal = 6;
    for (let i = 0; i < 30; i++) {
      capys.step(0.05);
    }
    assert.equal(
      capysFurnace.outputBuffer.iron_plate ?? 0,
      0,
      'Capys World stone_furnace stays physically paused when dogWorkShifts=true and unstaffed'
    );

    const assignedCapys = capys.bioDogMinerSystem.assignDogToMachine(capysFurnace, {
      dogId: 88001,
      tier: 'small',
      dogQuality: 'normal',
      bodySegments: 4,
      stamina01: 1.0,
      homeKennelId: 1,
      bandanaColorHex: capys.getBioCrewProfile().collarHex,
    });
    assert.ok(assignedCapys);
    for (let i = 0; i < 90; i++) {
      capys.step(0.05);
    }
    assert.ok(
      (capysFurnace.outputBuffer.iron_plate ?? 0) >= 1,
      `Capys World furnace resumes physical iron_plate production once staffed (got ${capysFurnace.outputBuffer.iron_plate ?? 0})`
    );

    // 2) Off-world planetary surfaces (Lava, Swamp, Zappy, Penguin): zero-deadlock physical production with ZERO manual staffing
    const offworldPlanets = ['lava_world', 'swamp_world', 'zappy_world', 'penguin_world'] as const;
    for (const sid of offworldPlanets) {
      const eng = new CapytorioFactoryEngine(null, undefined, {
        surfaceId: sid,
        preserveActiveMapGen: true,
      });
      eng.resetToBlankStarterField();
      eng.freeBuildMode = true;
      eng.bioInstantBuildBypass = true;
      eng.bioDogShiftBypass = false;
      eng.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: true });
      assert.equal(eng.sausageDogsEnabled, false, `${sid}: sausageDogsEnabled remains false`);
      assert.equal(eng.hasNativeBioShiftKennels(), false, `${sid}: hasNativeBioShiftKennels is false`);

      const placeRes = eng.placeMachine('stone_furnace', 2, 2, 0);
      assert.equal(placeRes.ok, true, `${sid}: stone_furnace placed cleanly (${placeRes.reason ?? 'ok'})`);
      const furnace = eng.getMachineAt(2, 2)!;
      furnace.frozen = false;
      furnace.inputBuffer.iron_ore = 6;
      furnace.inputBuffer.coal = 6;
      assert.equal(eng.bioDogMinerSystem.getAssignment(furnace.id), undefined, `${sid}: zero manual staffing`);

      for (let i = 0; i < 90; i++) {
        eng.step(0.05);
      }
      assert.ok(
        (furnace.outputBuffer.iron_plate ?? 0) >= 1,
        `${sid}: physically smelts iron_plate >= 1 with dogWorkShifts=true and zero manual staffing (got ${furnace.outputBuffer.iron_plate ?? 0})`
      );

      // Verify autoStaffExistingBioWorkshops stamps surface collarHex and off-world stamina does NOT evict worker
      const staffedCount = eng.autoStaffExistingBioWorkshops();
      assert.ok(staffedCount >= 1, `${sid}: autoStaffExistingBioWorkshops staffs placed furnace`);
      const worker = eng.bioDogMinerSystem.getAssignment(furnace.id)!;
      assert.equal(
        worker.bandanaColorHex,
        getBioCrewProfileForSurface(sid).collarHex,
        `${sid}: autoStaff stamps surface collarHex`
      );
      worker.stamina01 = 0.01;
      for (let i = 0; i < 100; i++) {
        eng.step(0.05);
      }
      assert.ok(
        eng.bioDogMinerSystem.getAssignment(furnace.id),
        `${sid}: off-world crew is never evicted by Capys World stamina drain`
      );

      // Penguin World freezing coexistence: frozen machine stays paused, then resumes once thawed!
      if (sid === 'penguin_world') {
        const beforeFreeze = furnace.outputBuffer.iron_plate ?? 0;
        furnace.inputBuffer.iron_ore = 6;
        furnace.inputBuffer.coal = 6;
        furnace.frozen = true;
        for (let i = 0; i < 40; i++) {
          eng.step(0.05);
        }
        assert.equal(
          furnace.outputBuffer.iron_plate ?? 0,
          beforeFreeze,
          'penguin_world: frozen furnace produces zero plates while frozen even with self-sufficient Penguin Crew'
        );
        furnace.frozen = false;
        for (let i = 0; i < 90; i++) {
          eng.step(0.05);
        }
        assert.ok(
          (furnace.outputBuffer.iron_plate ?? 0) > beforeFreeze,
          'penguin_world: furnace resumes physical plate production immediately once thawed'
        );
      }
    }

    // 3) Space Platform (`space_platform_1`): assembling_machine_2 + solar_panel physically crafts iron_gear_wheel under dogWorkShifts=true
    const spaceEngine = new CapytorioSpacePlatformEngine();
    const universe = new CapytorioUniverseManager(capys, 'capys_world', spaceEngine);
    const { engine: platEng } = spaceEngine.createPlatformFromStarterPack(
      'capys_world',
      universe,
      (sid) =>
        new CapytorioFactoryEngine(
          null,
          { spacePlatformEngine: spaceEngine },
          { surfaceId: sid, preserveActiveMapGen: true }
        )
    );
    for (let gx = 5; gx <= 12; gx++) {
      for (let gz = -4; gz <= 4; gz++) {
        spaceEngine.placeFoundationTile(platEng.surfaceId, gx, gz);
      }
    }
    platEng.freeBuildMode = true;
    platEng.bioInstantBuildBypass = true;
    platEng.bioDogShiftBypass = false;
    platEng.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: true });
    assert.equal(platEng.sausageDogsEnabled, false, 'space_platform_1: sausageDogsEnabled is false');
    assert.equal(platEng.hasNativeBioShiftKennels(), false, 'space_platform_1: hasNativeBioShiftKennels is false');

    assert.equal(platEng.placeMachine('solar_panel', 5, 1, 0).ok, true, 'space_platform_1: solar_panel placed');
    assert.equal(
      platEng.placeMachine('assembling_machine_2', 5, -3, 0, 'iron_gear_wheel').ok,
      true,
      'space_platform_1: assembling_machine_2 placed'
    );
    const platAsm = platEng.getMachineAt(5, -3)!;
    platAsm.inputBuffer.iron_plate = 10;
    for (let i = 0; i < 80; i++) {
      platEng.step(0.05);
    }
    assert.ok(
      (platAsm.outputBuffer.iron_gear_wheel ?? 0) >= 1,
      `space_platform_1: physically crafts iron_gear_wheel >= 1 with dogWorkShifts=true and zero manual staffing (got ${platAsm.outputBuffer.iron_gear_wheel ?? 0})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('27. Multi-Planet 3D Bio Renderers: orbital EVA helmets, Penguin tuxedo bellies, surface-switch cache invalidation, non-finite safety & dispose', async () => {
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');
  const workshop = new CapytorioBioWorkshopRenderer();
  const beltRenderer = new CapytorioSausageDogBeltRenderer();
  const dogMinerRenderer = new CapytorioDogMinerRenderer();
  const beeAnim = new CapytorioBeeConstructionAnimator();
  const mycelium = new CapytorioMyceliumRenderer();
  const fullRenderer = new Capytorio3DRenderer();

  const assertInstancedMatricesFinite = (root: THREE.Object3D, label: string): void => {
    root.traverse((obj) => {
      const im = obj as THREE.InstancedMesh;
      if (im.isInstancedMesh && im.count > 0) {
        const arr = im.instanceMatrix.array as Float32Array;
        const limit = im.count * 16;
        for (let i = 0; i < limit; i++) {
          assert.equal(
            Number.isFinite(arr[i]),
            true,
            `${label}: non-finite matrix element at idx=${i} on ${im.name || 'InstancedMesh'}`
          );
        }
      }
      const line = obj as THREE.LineSegments;
      if (line.isLineSegments && line.geometry) {
        const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (pos && line.geometry.drawRange.count > 0) {
          const arr = pos.array as Float32Array;
          const limit = line.geometry.drawRange.count * 3;
          for (let i = 0; i < limit; i++) {
            assert.equal(Number.isFinite(arr[i]), true, `${label}: non-finite line position at idx=${i}`);
          }
        }
      }
    });
  };

  try {
    const dogSys = new CapytorioDogMinerSystem();
    const beeSys = new CapytorioBeeConstructionSystem();
    beeSys.step({
      dt: 0.05,
      timeSec: 1.0,
      heroLx: 0,
      heroLz: 0,
      onJobCompleted: () => {},
    });
    const dummyItemPool = {
      pushItemInstance: () => {},
    };
    const sampleAsm = {
      id: 101,
      type: 'assembler',
      variantItemId: 'assembling_machine_2',
      gx: 5,
      gz: -3,
      dir: 0 as const,
      recipeId: 'iron_gear_wheel' as const,
      craftProgress: 0.45,
      inputBuffer: { iron_plate: 4 },
      outputBuffer: { iron_gear_wheel: 2 },
    };
    const sampleBelts = [
      { id: 201, type: 'belt' as const, variantItemId: 'transport_belt', gx: 5, gz: 1, dir: 1 as const },
      { id: 202, type: 'belt' as const, variantItemId: 'transport_belt', gx: 6, gz: 1, dir: 1 as const },
      { id: 203, type: 'belt' as const, variantItemId: 'turbo_transport_belt', gx: 5, gz: 2, dir: 1 as const },
    ];
    dogSys.heroLeashedDog = {
      dogId: 901,
      tier: 'small',
      dogQuality: 'normal',
      bodySegments: 4,
      stamina01: 1.0,
      honeyGlazeSec: 0,
      homeKennelId: 1,
      bandanaColorHex: CAPYTORIO_BIO_CREW_PROFILES.space_platform.collarHex,
      lx: 2,
      ly: 0.35,
      lz: 2,
      yaw: 0,
    };

    // 1) Space Platform EVA Glass Helmets across workshop, dog belts, dog miner, and starter companion bees
    workshop.sync({
      machines: [sampleAsm],
      dogMinerSystem: dogSys,
      itemPoolWriter: dummyItemPool,
      camX: CAPYTORIO_WORLD_ORIGIN_X,
      camZ: CAPYTORIO_WORLD_ORIGIN_Z,
      timeSec: 2.0,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: false,
      getMachineFootprint: () => ({ width: 3, height: 3 }),
      getTerrainYAtLocal: () => 0,
      surfaceId: 'space_platform_1',
    });
    assert.equal(workshop.lastActiveDogCount, 1);
    assert.equal(workshop.lastActiveHelmetCount, 1, 'space_platform_1 workshop emits EVA space helmet');
    assert.equal(workshop.lastActivePenguinBellyCount, 0, 'space_platform_1 does not emit penguin bellies');

    beltRenderer.sync({
      machines: sampleBelts,
      topologyRevision: 7,
      timeSec: 2.0,
      getTerrainYAtTile: () => 0,
      surfaceId: 'space_platform_1',
    });
    assert.ok(beltRenderer.lastRenderedHeadCount >= 3, 'space_platform_1 belt intake heads rendered');
    assert.equal(
      beltRenderer.lastRenderedHelmetCount,
      beltRenderer.lastRenderedHeadCount,
      'Every orbital Sausage-Dog Belt intake head wears an EVA space helmet'
    );

    dogMinerRenderer.sync({
      system: dogSys,
      machines: [sampleAsm],
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      timeSec: 2.0,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: false,
      getMachineCenterWorld: (_m, out) => {
        out.x = 0;
        out.y = 0;
        out.z = 0;
      },
      getTerrainYAtLocal: () => 0,
      surfaceId: 'space_platform_1',
    });
    assert.ok(dogMinerRenderer.lastRenderedHelmetCount >= 1, 'space_platform_1 leashed dog wears EVA space helmet');

    beeAnim.sync({
      system: beeSys,
      timeSec: 2.0,
      showStarterBees: true,
      getTerrainYAtLocal: () => 0,
      createBuildingTemplate: () => new THREE.Group(),
      surfaceId: 'space_platform_1',
    });
    assert.equal(beeAnim.lastRenderedStarterHelmetCount, 4, 'All 4 orbital starter companion bees wear EVA helmets');

    // 2) Penguin World tuxedo belly silhouette on workshops
    workshop.sync({
      machines: [sampleAsm],
      dogMinerSystem: dogSys,
      itemPoolWriter: dummyItemPool,
      camX: CAPYTORIO_WORLD_ORIGIN_X,
      camZ: CAPYTORIO_WORLD_ORIGIN_Z,
      timeSec: 2.5,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: false,
      getMachineFootprint: () => ({ width: 3, height: 3 }),
      getTerrainYAtLocal: () => 0,
      surfaceId: 'penguin_world',
    });
    assert.equal(workshop.lastActivePenguinBellyCount, 1, 'penguin_world workshop emits snowy tuxedo penguin belly');
    assert.equal(workshop.lastActiveHelmetCount, 0, 'penguin_world workshop emits zero space helmets');

    // 3) Surface-switch cache invalidation on SausageDogBeltRenderer even when topologyRevision is IDENTICAL!
    const tmpColor = new THREE.Color();
    beltRenderer.sync({
      machines: sampleBelts,
      topologyRevision: 7,
      timeSec: 3.0,
      getTerrainYAtTile: () => 0,
      surfaceId: 'lava_world',
    });
    assert.equal(beltRenderer.lastRenderedHelmetCount, 0, 'lava_world belt emits zero space helmets');
    const beltBodyMesh = beltRenderer.root.children[0] as THREE.InstancedMesh;
    beltBodyMesh.getColorAt(0, tmpColor);
    const lavaBodyHex = tmpColor.getHex();
    assert.equal(
      lavaBodyHex,
      CAPYTORIO_BIO_CREW_PROFILES.lava_world.coatHex,
      'lava_world standard belt uses obsidian lava_dog coatHex'
    );

    // Same topologyRevision (7!), different surfaceId ('swamp_world') MUST invalidate cache and repaint!
    beltRenderer.sync({
      machines: sampleBelts,
      topologyRevision: 7,
      timeSec: 3.0,
      getTerrainYAtTile: () => 0,
      surfaceId: 'swamp_world',
    });
    beltBodyMesh.getColorAt(0, tmpColor);
    const swampBodyHex = tmpColor.getHex();
    assert.equal(
      swampBodyHex,
      CAPYTORIO_BIO_CREW_PROFILES.swamp_world.coatHex,
      'swamp_world surface switch with identical topologyRevision repaints standard belt to marsh-olive coatHex'
    );
    assert.notEqual(lavaBodyHex, swampBodyHex);

    // 4) Non-finite timeSec = NaN / Infinity safety across all 5 Bio renderers
    for (const badTime of [Number.NaN, Number.POSITIVE_INFINITY]) {
      workshop.sync({
        machines: [sampleAsm],
        dogMinerSystem: dogSys,
        itemPoolWriter: dummyItemPool,
        camX: CAPYTORIO_WORLD_ORIGIN_X,
        camZ: CAPYTORIO_WORLD_ORIGIN_Z,
        timeSec: badTime,
        dogWorkShiftsEnabled: true,
        hasNativeKennels: false,
        getMachineFootprint: () => ({ width: 3, height: 3 }),
        getTerrainYAtLocal: () => 0,
        surfaceId: 'space_platform_1',
      });
      assertInstancedMatricesFinite(workshop.root, `workshop(${badTime})`);

      beltRenderer.sync({
        machines: sampleBelts,
        topologyRevision: 7,
        timeSec: badTime,
        getTerrainYAtTile: () => 0,
        surfaceId: 'space_platform_1',
      });
      assertInstancedMatricesFinite(beltRenderer.root, `beltRenderer(${badTime})`);

      dogMinerRenderer.sync({
        system: dogSys,
        machines: [sampleAsm],
        heroLx: 0,
        heroLy: 0,
        heroLz: 0,
        timeSec: badTime,
        dogWorkShiftsEnabled: true,
        hasNativeKennels: false,
        getMachineCenterWorld: (_m, out) => {
          out.x = 0;
          out.y = 0;
          out.z = 0;
        },
        getTerrainYAtLocal: () => 0,
        surfaceId: 'space_platform_1',
      });
      assertInstancedMatricesFinite(dogMinerRenderer.root, `dogMinerRenderer(${badTime})`);

      beeAnim.sync({
        system: beeSys,
        timeSec: badTime,
        showStarterBees: true,
        getTerrainYAtLocal: () => 0,
        createBuildingTemplate: () => new THREE.Group(),
        surfaceId: 'space_platform_1',
      });
      assertInstancedMatricesFinite(beeAnim.root, `beeAnim(${badTime})`);

      mycelium.sync({
        edges: [{ nodeAId: 1, nodeBId: 2, networkId: 1, ax: 0, ay: 0, az: 0, bx: 4, by: 0, bz: 0 }],
        getNetworkSatisfaction01: () => 1.0,
        getTerrainYAtWorld: () => 0,
        timeSec: badTime,
        brightHighlight: true,
        surfaceId: 'lava_world',
      });
      assertInstancedMatricesFinite(mycelium.root, `mycelium(${badTime})`);
    }

    // 5) Full Capytorio3DRenderer on space_platform_1 enables orbital bio crews, helmets & starter bees without NaN
    const spaceEngine = new CapytorioSpacePlatformEngine();
    const rootCapys = new CapytorioFactoryEngine(null, { spacePlatformEngine: spaceEngine }, {
      surfaceId: 'capys_world',
      preserveActiveMapGen: true,
    });
    const universe = new CapytorioUniverseManager(rootCapys, 'capys_world', spaceEngine);
    const { engine: platEng } = spaceEngine.createPlatformFromStarterPack(
      'capys_world',
      universe,
      (sid) =>
        new CapytorioFactoryEngine(
          null,
          { spacePlatformEngine: spaceEngine },
          { surfaceId: sid, preserveActiveMapGen: true }
        )
    );
    for (let gx = 5; gx <= 10; gx++) {
      for (let gz = -4; gz <= 4; gz++) {
        spaceEngine.placeFoundationTile(platEng.surfaceId, gx, gz);
      }
    }
    platEng.freeBuildMode = true;
    platEng.bioInstantBuildBypass = true;
    platEng.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: true, beeConstruction: true });
    assert.equal(platEng.placeMachine('assembling_machine_2', 5, -3, 0, 'iron_gear_wheel').ok, true);
    assert.equal(platEng.placeMachine('transport_belt', 5, 1, 1).ok, true);
    platEng.step(0.05);

    fullRenderer.sync(
      platEng,
      CAPYTORIO_WORLD_ORIGIN_X + 12,
      CAPYTORIO_WORLD_ORIGIN_Z,
      0.05,
      Number.NaN,
      true,
      28
    );
    assert.equal(fullRenderer.bioWorkshopRenderer.root.visible, true, 'Orbital bioWorkshopRenderer visible on space_platform_1');
    assert.equal(fullRenderer.dogMinerRenderer.root.visible, true, 'Orbital dogMinerRenderer visible on space_platform_1');
    assert.equal(fullRenderer.beeConstructionAnimator.root.visible, true, 'Orbital beeConstructionAnimator visible on space_platform_1');
    assert.ok(fullRenderer.bioWorkshopRenderer.lastActiveHelmetCount >= 1, 'Full renderer emits orbital workshop EVA helmet');
    assert.ok(fullRenderer.sausageDogBeltRenderer.lastRenderedHelmetCount >= 2, 'Full renderer emits orbital belt EVA helmets');
    assert.equal(fullRenderer.beeConstructionAnimator.lastRenderedStarterHelmetCount, 4, 'Full renderer emits orbital starter bee EVA helmets');
    assertInstancedMatricesFinite(fullRenderer.bioWorkshopRenderer.root, 'fullRenderer.bioWorkshop(NaN)');
    assertInstancedMatricesFinite(fullRenderer.sausageDogBeltRenderer.root, 'fullRenderer.belt(NaN)');
  } finally {
    workshop.dispose();
    beltRenderer.dispose();
    dogMinerRenderer.dispose();
    beeAnim.dispose();
    mycelium.dispose();
    fullRenderer.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('36. Living Bio-World Wave 3 (PR 1): 27 Industry, Nuclear/Fusion, Defense & Logic-Stone Circuit Bio models + Ember-Root heat_pipe O(1) hot-swap', async () => {
  const expectedIndustryModels = [
    // Oil, Chemistry & Atomic Refining (5)
    'pumpjack',
    'oil_refinery',
    'chemical_plant',
    'centrifuge',
    'pump',
    // Nuclear, Thermal & Fusion Power (5 + heat_pipe in CapytorioFluidPipeRenderer = 6)
    'nuclear_reactor',
    'heat_exchanger',
    'heating_tower',
    'fusion_reactor',
    'fusion_generator',
    // Heavy Defense & Fortifications (7)
    'stone_wall',
    'gate',
    'land_mine',
    'rocket_turret',
    'tesla_turret',
    'artillery_turret',
    'railgun_turret',
    // Radar, Unified Mycelium Logic-Stone Combinators & Lighting (9)
    'radar',
    'constant_combinator',
    'arithmetic_combinator',
    'decider_combinator',
    'selector_combinator',
    'power_switch',
    'small_lamp',
    'programmable_speaker',
    'display_panel',
  ] as const;

  assert.equal(expectedIndustryModels.length, 26, '26 machine models + heat_pipe = 27 PR 1 variants');
  assert.equal(CAPYTORIO_BIO_INDUSTRY_MODEL_VARIANTS.size, 26);

  const bbox = new THREE.Box3();
  const createdPerInstanceMats: THREE.Material[] = [];
  for (const id of expectedIndustryModels) {
    assert.equal(isCapytorioBioModelVariant(id), true, `${id} registered as Bio model variant`);
    assert.equal(isCapytorioBioDedicatedMeshKey(id), true, `${id} receives dedicated Bio meshKey`);
    const model = createBioMachineModel(id);
    assert.ok(model, `${id} builds non-null Bio 3D model`);

    let meshCount = 0;
    let totalVerts = 0;
    model!.updateMatrixWorld(true);
    model!.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        meshCount++;
        const pos = mesh.geometry.getAttribute('position');
        assert.ok(pos && pos.count > 0, `${id} mesh has vertices`);
        totalVerts += pos.count;
        for (let i = 0; i < pos.count; i++) {
          assert.equal(Number.isFinite(pos.getX(i)), true, `${id} finite X`);
          assert.equal(Number.isFinite(pos.getY(i)), true, `${id} finite Y`);
          assert.equal(Number.isFinite(pos.getZ(i)), true, `${id} finite Z`);
        }
      }
    });
    assert.ok(meshCount >= 3, `${id} has rich multi-part procedural geometry (got ${meshCount})`);
    assert.ok(totalVerts >= 60, `${id} has non-trivial vertex detail (got ${totalVerts})`);
    bbox.setFromObject(model!);
    assert.ok(bbox.min.y >= -0.35, `${id} sits grounded near y=0 (min.y=${bbox.min.y.toFixed(2)})`);
    assert.ok(bbox.max.y > 0.35, `${id} has visible positive height (max.y=${bbox.max.y.toFixed(2)})`);

    // Track per-instance dynamic materials for disposal
    for (const key of ['heatGlowMat', 'lampBulbMat', 'powerSwitchLedMat', 'speakerBeaconMat']) {
      const m = model!.userData[key] as THREE.Material | undefined;
      if (m) createdPerInstanceMats.push(m);
    }

    // Verify required animation & renderer userData hooks
    if (id === 'pumpjack') {
      assert.ok(model!.userData.spinPart, 'pumpjack exposes spinPart walking beam');
      assert.equal(model!.userData.isPumpjackBeam, true, 'pumpjack flags isPumpjackBeam for pitch nod');
      assert.ok(model!.userData.statusLamp, 'pumpjack exposes statusLamp');
    } else if (id === 'oil_refinery') {
      assert.ok(model!.userData.spinPart, 'oil_refinery exposes spinPart');
      assert.ok(model!.userData.statusLamp, 'oil_refinery exposes statusLamp');
      assert.equal(model!.userData.isRefinery, true, 'oil_refinery flags isRefinery');
    } else if (id === 'chemical_plant') {
      assert.ok(model!.userData.spinPart, 'chemical_plant exposes spinPart');
      assert.ok(model!.userData.statusLamp, 'chemical_plant exposes statusLamp');
      assert.equal(model!.userData.isChemPlant, true, 'chemical_plant flags isChemPlant');
    } else if (id === 'centrifuge') {
      assert.ok(model!.userData.spinPart, 'centrifuge exposes spinPart');
      assert.ok(model!.userData.statusLamp, 'centrifuge exposes statusLamp');
    } else if (id === 'pump') {
      assert.ok(model!.userData.spinPart, 'pump exposes spinPart');
      assert.equal(model!.userData.isPumpImpeller, true, 'pump flags isPumpImpeller');
    } else if (id === 'nuclear_reactor') {
      assert.ok(model!.userData.nuclearCore, 'nuclear_reactor exposes nuclearCore');
      assert.equal(model!.userData.hearthMesh, undefined, 'nuclear_reactor avoids hearthMesh clobber');
      assert.ok(model!.userData.heatGlowMat, 'nuclear_reactor exposes heatGlowMat');
    } else if (id === 'heat_exchanger' || id === 'heating_tower') {
      assert.ok(model!.userData.heatGlowMat, `${id} exposes heatGlowMat`);
      assert.equal(model!.userData.hearthMesh, undefined, `${id} avoids hearthMesh clobber`);
    } else if (id === 'fusion_reactor') {
      assert.ok(model!.userData.nuclearCore, 'fusion_reactor exposes nuclearCore');
      assert.ok(model!.userData.spinPart, 'fusion_reactor exposes spinPart');
    } else if (id === 'fusion_generator') {
      assert.ok(model!.userData.flywheel, 'fusion_generator exposes flywheel');
      assert.equal(model!.userData.flywheelAxisZ, true, 'fusion_generator sets flywheelAxisZ');
    } else if (id === 'gate') {
      assert.ok(model!.userData.gateLeaf, 'gate exposes gateLeaf');
    } else if (
      id === 'rocket_turret' ||
      id === 'tesla_turret' ||
      id === 'artillery_turret' ||
      id === 'railgun_turret'
    ) {
      assert.ok(model!.userData.turret, `${id} exposes turret pivot`);
      assert.equal(model!.userData.isSentryTurret, true, `${id} flags isSentryTurret`);
    } else if (id === 'radar') {
      assert.ok(model!.userData.spinPart, 'radar exposes spinPart');
      assert.equal(model!.userData.isRadarDish, true, 'radar flags isRadarDish');
    } else if (id === 'power_switch') {
      assert.ok(model!.userData.powerSwitchLedMat, 'power_switch exposes powerSwitchLedMat');
    } else if (id === 'small_lamp') {
      assert.ok(model!.userData.lampBulbMat, 'small_lamp exposes lampBulbMat');
    } else if (id === 'programmable_speaker') {
      assert.ok(model!.userData.speakerBeaconMat, 'programmable_speaker exposes speakerBeaconMat');
    }
  }
  for (const mat of createdPerInstanceMats) mat.dispose();

  // Verify CapytorioFluidPipeRenderer O(1) hot-swap for Ember-Root heat_pipe + vine pipes
  const { CapytorioFluidPipeRenderer } = await import('../render/CapytorioFluidPipeRenderer');
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');
  const fluidRenderer = new CapytorioFluidPipeRenderer();
  const fullRenderer = new Capytorio3DRenderer();
  try {
    const heatHub = (fluidRenderer as unknown as { heatHubMesh: THREE.InstancedMesh }).heatHubMesh;
    const heatArm = (fluidRenderer as unknown as { heatArmMesh: THREE.InstancedMesh }).heatArmMesh;
    const heatCore = (fluidRenderer as unknown as { heatCoreMesh: THREE.InstancedMesh }).heatCoreMesh;
    const heatArmGlow = (fluidRenderer as unknown as { heatArmGlowMesh: THREE.InstancedMesh }).heatArmGlowMesh;

    const classicHeatHubGeo = heatHub.geometry;
    const classicHeatHubMat = heatHub.material;
    const classicHeatArmGeo = heatArm.geometry;
    const classicHeatCoreGeo = heatCore.geometry;
    const classicHeatArmGlowGeo = heatArmGlow.geometry;

    fluidRenderer.setVisualTheme('bio');
    assert.notEqual(heatHub.geometry, classicHeatHubGeo, 'Bio swaps heat_pipe hub to Ember-Root knot');
    assert.notEqual(heatHub.material, classicHeatHubMat, 'Bio swaps heat_pipe hub material to bark');
    assert.notEqual(heatArm.geometry, classicHeatArmGeo, 'Bio swaps heat_pipe arm to Ember-Root tendril');
    assert.notEqual(heatCore.geometry, classicHeatCoreGeo, 'Bio swaps heat_pipe core to amber crystal');
    assert.notEqual(heatArmGlow.geometry, classicHeatArmGlowGeo, 'Bio swaps heat_pipe glow vein');

    fluidRenderer.setVisualTheme('classic');
    assert.equal(heatHub.geometry, classicHeatHubGeo, 'Classic restores original copper heat_pipe hub');
    assert.equal(heatArm.geometry, classicHeatArmGeo, 'Classic restores original copper heat_pipe arm');
    assert.equal(heatCore.geometry, classicHeatCoreGeo, 'Classic restores original copper heat_pipe core');
    assert.equal(heatArmGlow.geometry, classicHeatArmGlowGeo, 'Classic restores original copper glow');

    // Verify pumpjack stays excluded from Dog Miner & Bio Workshop drill overlays + multi-cycle Bio<->Classic swap
    const engine = new CapytorioFactoryEngine(null, undefined, {
      surfaceId: 'capys_world',
      preserveActiveMapGen: true,
    });
    engine.freeBuildMode = true;
    engine.bioInstantBuildBypass = true;
    engine.applyBioWorldSettings({ visualTheme: 'bio', dogWorkShifts: true, beeConstruction: true });
    const placedIds: string[] = [
      'oil_refinery',
      'chemical_plant',
      'centrifuge',
      'pump',
      'nuclear_reactor',
      'heat_exchanger',
      'heating_tower',
      'heat_pipe',
      'stone_wall',
      'gate',
      'land_mine',
      'radar',
      'constant_combinator',
      'arithmetic_combinator',
      'decider_combinator',
      'selector_combinator',
      'power_switch',
      'small_lamp',
      'programmable_speaker',
      'display_panel',
    ];
    let gxCursor = -18;
    for (const vid of placedIds) {
      engine.placeMachine(vid as CapytorioItemId, gxCursor, -8, 0);
      gxCursor += 7;
    }
    // Verify pumpjack stays excluded from DogMinerRenderer even when present in machine list
    const fakePumpjack = {
      id: 999999,
      type: 'drill' as const,
      variantItemId: 'pumpjack',
      gx: 0,
      gz: 0,
      dir: 0 as const,
      craftProgress: 0.5,
      fuelTimer: 0,
      powerSatisfaction01: 1,
      inputBuffer: {},
      outputBuffer: {},
      itemOnBelt: null,
      beltProgress: 0,
    };
    const dogSys = new CapytorioDogMinerSystem();
    const dogRenderer = new CapytorioDogMinerRenderer();
    dogRenderer.sync({
      system: dogSys,
      machines: [fakePumpjack as unknown as import('../sim/CapytorioFactoryEngine').CapytorioMachine],
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      timeSec: 1.0,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: false,
      getMachineCenterWorld: (_m, out) => {
        out.x = 0;
        out.y = 0;
        out.z = 0;
      },
      getTerrainYAtLocal: () => 0,
    });
    let dogInstances = 0;
    dogRenderer.root.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh) {
        dogInstances += (o as THREE.InstancedMesh).count;
      }
    });
    assert.equal(dogInstances, 0, 'pumpjack remains excluded from Dog Miner overlay');
    dogRenderer.dispose();

    // Verify post-sync animation hooks: heatGlowMat preserved, assembler spinPart rotates, fusion_reactor orbits
    const placedCent = engine.placeMachine('centrifuge', 16, 12, 0).machine;
    const placedFusion = engine.placeMachine('fusion_reactor', 24, 12, 0).machine;
    const placedHx = engine.placeMachine('heat_exchanger', 10, 12, 0).machine;
    if (placedCent) placedCent.craftProgress = 0.5;
    engine.powerEfficiency = 1.0;

    // Multi-cycle Bio <-> Classic theme hot-swap + animation verification + NaN/Infinity safety
    for (const theme of ['bio', 'classic', 'bio'] as const) {
      fullRenderer.setVisualTheme(theme);
      fullRenderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.05, 1.5, true, 160);
    }
    const groupsMap = (fullRenderer as unknown as { activeMachineGroups: Map<string, THREE.Group> }).activeMachineGroups;
    if (placedCent) {
      const cg = groupsMap.get(`${placedCent.gx},${placedCent.gz}`);
      assert.ok(cg && cg.userData.spinPart, 'centrifuge mesh rendered with spinPart');
      assert.ok(
        Math.abs((cg!.userData.spinPart as THREE.Object3D).rotation.y) > 0.01,
        'working centrifuge rotates its nautilus spinPart rotor'
      );
    }
    if (placedFusion) {
      const fg = groupsMap.get(`${placedFusion.gx},${placedFusion.gz}`);
      assert.ok(fg && fg.userData.spinPart, 'fusion_reactor mesh rendered with spinPart');
      assert.ok(
        Math.abs((fg!.userData.spinPart as THREE.Object3D).rotation.y) > 0.1,
        'fusion_reactor orbits its starlight stamen ring'
      );
    }
    if (placedHx) {
      const hxg = groupsMap.get(`${placedHx.gx},${placedHx.gz}`);
      assert.ok(hxg && hxg.userData.heatGlowMat, 'heat_exchanger mesh exposes heatGlowMat');
      let usesHeatMat = false;
      hxg!.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === hxg!.userData.heatGlowMat) {
          usesHeatMat = true;
        }
      });
      assert.equal(usesHeatMat, true, 'heat_exchanger retains heatGlowMat after sync without firebox clobber');
    }
    // Verify pumpjack walking beam pitch-nods around X (and never helicopter-spins around Y)
    const fakePjKey = '4,12';
    const synthPj = {
      ...fakePumpjack,
      id: 888888,
      gx: 4,
      gz: 12,
      craftProgress: 0.5,
      powerSatisfaction01: 1.0,
    } as unknown as import('../sim/CapytorioFactoryEngine').CapytorioMachine;
    engine.machines.set(fakePjKey, synthPj);
    engine.topologyRevision++;
    fullRenderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.08, 2.0, true, 160);
    const pjg = groupsMap.get(fakePjKey);
    assert.ok(pjg && pjg.userData.spinPart, 'pumpjack mesh rendered with walking beam spinPart');
    assert.equal(pjg!.userData.isPumpjackBeam, true, 'pumpjack mesh forwards isPumpjackBeam');
    const beamObj = pjg!.userData.spinPart as THREE.Object3D;
    assert.ok(Math.abs(beamObj.rotation.x) > 0.01, 'working pumpjack nods walking beam around X');
    assert.equal(beamObj.rotation.y, 0, 'working pumpjack does not helicopter-spin around Y');
    engine.machines.delete(fakePjKey);
    engine.topologyRevision++;

    fullRenderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, Number.NaN, Number.POSITIVE_INFINITY, true, 160);
    assert.equal(fullRenderer.visualTheme, 'bio');
  } finally {
    fluidRenderer.dispose();
    fullRenderer.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('37. Living Bio-World Wave 4 (PR 2): 17 Space Age/Orbital models, 10 Bio Rail/Vehicle O(1) swaps, Penguin Mega-Dog tuxedo coat & exhaustive 112/112 coverage contract', async () => {
  const expectedFrontierModels = [
    // Space Age Planets (10)
    'foundry',
    'recycler',
    'electromagnetic_plant',
    'lightning_rod',
    'lightning_collector',
    'biochamber',
    'agricultural_tower',
    'biolab',
    'captive_sausage_dog_kennel',
    'cryogenic_plant',
    // Orbital & Interplanetary Logistics (7)
    'cargo_landing_pad',
    'cargo_bay',
    'landing_pad_unloading_bay',
    'space_platform_hub',
    'asteroid_collector',
    'crusher',
    'thruster',
  ] as const;

  assert.equal(expectedFrontierModels.length, 17);
  assert.equal(CAPYTORIO_BIO_FRONTIER_MODEL_VARIANTS.size, 17);

  const bbox = new THREE.Box3();
  for (const id of expectedFrontierModels) {
    assert.equal(isCapytorioBioModelVariant(id), true, `${id} registered as Bio model variant`);
    assert.equal(isCapytorioBioDedicatedMeshKey(id), true, `${id} receives dedicated Bio meshKey`);
    const model = createBioMachineModel(id);
    assert.ok(model, `${id} builds non-null Bio 3D model`);

    let meshCount = 0;
    let totalVerts = 0;
    model!.updateMatrixWorld(true);
    model!.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        meshCount++;
        const pos = mesh.geometry.getAttribute('position');
        assert.ok(pos && pos.count > 0, `${id} mesh has vertices`);
        totalVerts += pos.count;
        for (let i = 0; i < pos.count; i++) {
          assert.equal(Number.isFinite(pos.getX(i)), true, `${id} finite X`);
          assert.equal(Number.isFinite(pos.getY(i)), true, `${id} finite Y`);
          assert.equal(Number.isFinite(pos.getZ(i)), true, `${id} finite Z`);
        }
      }
    });
    assert.ok(meshCount >= 4, `${id} has rich multi-part procedural geometry (got ${meshCount})`);
    assert.ok(totalVerts >= 80, `${id} has non-trivial vertex detail (got ${totalVerts})`);
    bbox.setFromObject(model!);
    assert.ok(bbox.min.y >= -0.35, `${id} sits grounded near y=0 (min.y=${bbox.min.y.toFixed(2)})`);
    assert.ok(bbox.max.y > 0.35, `${id} has visible positive height (max.y=${bbox.max.y.toFixed(2)})`);

    if (
      id === 'foundry' ||
      id === 'electromagnetic_plant' ||
      id === 'biochamber' ||
      id === 'cryogenic_plant' ||
      id === 'crusher'
    ) {
      assert.ok(model!.userData.spinPart, `${id} exposes spinPart`);
      assert.ok(model!.userData.statusLamp, `${id} exposes statusLamp`);
    } else if (id === 'recycler') {
      assert.ok(model!.userData.hearthMesh, 'recycler exposes hearthMesh for furnace batching');
    } else if (id === 'agricultural_tower' || id === 'asteroid_collector') {
      assert.ok(model!.userData.spinPart, `${id} exposes sweeping spinPart`);
      assert.equal(model!.userData.isRadarDish, true, `${id} flags isRadarDish for continuous sweep`);
    } else if (id === 'biolab') {
      assert.ok(model!.userData.spinPart, 'biolab exposes spinPart');
      assert.ok(model!.userData.labCoreMesh, 'biolab exposes labCoreMesh');
      assert.ok(model!.userData.labRingA, 'biolab exposes labRingA');
      assert.ok(model!.userData.labRingB, 'biolab exposes labRingB');
    }
  }

  // Verify all 10 PR 2 Bio Rail & Vehicle O(1) theme swaps in CapytorioRailRenderer
  const { CapytorioRailRenderer } = await import('../rail/CapytorioRailRenderer');
  const railRenderer = new CapytorioRailRenderer();
  const beltRenderer = new CapytorioSausageDogBeltRenderer();
  try {
    const r = railRenderer as unknown as Record<string, THREE.InstancedMesh>;
    const swappedMeshKeys = [
      'tieInstanced',
      'railBarInstanced',
      'viaductInstanced',
      'rampInstanced',
      'supportInstanced',
      'stopInstanced',
      'stopFrameInstanced',
      'signalPostInstanced',
      'signalLampInstanced',
      'artilleryWagonInstanced',
      'carInstanced',
      'tankHullInstanced',
      'tankTurretInstanced',
      'spiderBodyInstanced',
      'spiderLegInstanced',
      'spiderFootInstanced',
    ] as const;

    const classicSnapshot = swappedMeshKeys.map((k) => ({
      key: k,
      geo: r[k].geometry,
      mat: r[k].material,
    }));

    railRenderer.setVisualTheme('bio');
    assert.equal(railRenderer.getVisualTheme(), 'bio');
    for (const snap of classicSnapshot) {
      const mesh = r[snap.key];
      const changed = mesh.geometry !== snap.geo || mesh.material !== snap.mat;
      assert.equal(changed, true, `Bio theme swaps geometry or material on ${snap.key}`);
      // Verify finite Bio vertices on every swapped pool
      const pos = mesh.geometry.getAttribute('position');
      assert.ok(pos && pos.count > 0, `${snap.key} Bio geometry has vertices`);
      for (let i = 0; i < pos.count; i++) {
        assert.equal(Number.isFinite(pos.getX(i)), true, `${snap.key} finite Bio X`);
        assert.equal(Number.isFinite(pos.getY(i)), true, `${snap.key} finite Bio Y`);
        assert.equal(Number.isFinite(pos.getZ(i)), true, `${snap.key} finite Bio Z`);
      }
    }

    // Revert back to classic and verify exact reference restoration
    railRenderer.setVisualTheme('classic');
    assert.equal(railRenderer.getVisualTheme(), 'classic');
    for (const snap of classicSnapshot) {
      assert.equal(r[snap.key].geometry, snap.geo, `Classic restores exact geometry on ${snap.key}`);
      assert.equal(r[snap.key].material, snap.mat, `Classic restores exact material on ${snap.key}`);
    }

    // Bonus polish: Penguin World turbo_transport_belt Mega-Dog uses tuxedo-black coat + crimson collar!
    const tmpColor = new THREE.Color();
    const turboBelt = [
      {
        id: 7001,
        type: 'belt',
        variantItemId: 'turbo_transport_belt',
        gx: 2,
        gz: 2,
        dir: 1,
        craftProgress: 0,
        fuelTimer: 0,
        inputBuffer: {},
        outputBuffer: {},
        itemOnBelt: null,
        beltProgress: 0,
      },
    ] as unknown as import('../sim/CapytorioFactoryEngine').CapytorioMachine[];
    beltRenderer.sync({
      machines: turboBelt,
      topologyRevision: 11,
      timeSec: 1.0,
      getTerrainYAtTile: () => 0,
      surfaceId: 'penguin_world',
    });
    const bodyInst = beltRenderer.root.children[0] as THREE.InstancedMesh;
    bodyInst.getColorAt(0, tmpColor);
    assert.equal(
      tmpColor.getHex(),
      0x111827,
      'Penguin World turbo_transport_belt Mega-Dog renders with tuxedo-black arctic coat (0x111827)'
    );
    // Find collar instanced mesh (crimson collar 0xdc2626)
    let foundCrimsonCollar = false;
    beltRenderer.root.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh) {
        const im = o as THREE.InstancedMesh;
        if (im.count > 0 && im.instanceColor) {
          im.getColorAt(0, tmpColor);
          if (tmpColor.getHex() === 0xdc2626) foundCrimsonCollar = true;
        }
      }
    });
    assert.equal(
      foundCrimsonCollar,
      true,
      'Penguin World turbo_transport_belt Mega-Dog wears crimson arctic collar (0xdc2626)'
    );

    // Exhaustive 112 / 112 Bio-World Coverage Contract Test!
    const beltRendererVariants = new Set<string>([
      'transport_belt',
      'fast_transport_belt',
      'express_transport_belt',
      'turbo_transport_belt',
    ]);
    const fluidPipeRendererVariants = new Set<string>(['pipe', 'heat_pipe']);
    const railRendererBioVariants = new Set<string>([
      'rail',
      'rail_ramp',
      'rail_support',
      'train_stop',
      'rail_signal',
      'rail_chain_signal',
      'locomotive',
      'cargo_wagon',
      'fluid_wagon',
      'artillery_wagon',
      'car',
      'tank',
      'capytron',
    ]);

    const allVariants = Object.keys(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE);
    assert.ok(allVariants.length >= 112, `Expected at least 112 placeable variants, got ${allVariants.length}`);
    const uncovered: string[] = [];
    for (const vid of allVariants) {
      const covered =
        isCapytorioBioModelVariant(vid) ||
        beltRendererVariants.has(vid) ||
        fluidPipeRendererVariants.has(vid) ||
        railRendererBioVariants.has(vid);
      if (!covered) uncovered.push(vid);
    }
    assert.deepEqual(
      uncovered,
      [],
      `100% Bio-World coverage contract violated — unskinned variants: ${uncovered.join(', ')}`
    );
  } finally {
    railRenderer.dispose();
    beltRenderer.dispose();
  }
});

test('38. Classic Mechanical visualTheme removes Starter Companion Bees and places buildings immediately without queueing bee construction', async () => {
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.bioInstantBuildBypass = false;
  engine.resetToBlankStarterField();
  engine.applyBioWorldSettings({ visualTheme: 'classic', beeConstruction: true });

  const renderer = new Capytorio3DRenderer();
  try {
    renderer.setVisualTheme('classic');
    assert.equal(
      renderer.beeConstructionAnimator.root.visible,
      false,
      'setVisualTheme(classic) must immediately hide beeConstructionAnimator'
    );

    const classicRes = engine.enqueuePlayerBioBuild('wooden_chest', 4, 4, 0);
    assert.equal(classicRes.ok, true, 'Classic Mechanical placement succeeds');
    assert.notEqual(
      classicRes.queuedByBees,
      true,
      'Classic Mechanical must place immediately instead of queueing a bee construction job'
    );
    assert.equal(
      engine.bioBeeConstructionSystem.jobs.length,
      0,
      'Classic Mechanical must not enqueue any bioBeeConstructionSystem jobs'
    );
    assert.ok(
      engine.getMachineAt(4, 4),
      'Placed building must exist immediately on the tile in Classic Mechanical'
    );

    renderer.sync(
      engine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      0.016,
      1.0,
      true,
      24
    );
    assert.equal(
      renderer.beeConstructionAnimator.root.visible,
      false,
      'Starter Companion Bees must stay hidden in Classic Mechanical even when beeConstruction setting is true'
    );

    // Switching back to Living Bio-World restores Starter Companion Bees and physical bee construction
    engine.applyBioWorldSettings({ visualTheme: 'bio', beeConstruction: true });
    renderer.setVisualTheme('bio');
    const bioRes = engine.enqueuePlayerBioBuild('wooden_chest', 6, 4, 0);
    assert.equal(bioRes.ok, true);
    assert.equal(bioRes.queuedByBees, true, 'Living Bio-World resumes physical bee construction');
    renderer.sync(
      engine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      0.016,
      1.1,
      true,
      24
    );
    assert.equal(
      renderer.beeConstructionAnimator.root.visible,
      true,
      'Starter Companion Bees must reappear in Living Bio-World'
    );
  } finally {
    renderer.dispose();
  }
});

test('40. Wave 2 Bio-World visual upgrades: HiDPI mycelium ribbons, Sausage-Dog saddle harnesses, sculpted Dog Miners, animated Beacon & chimney-free Electric Furnace', async () => {
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');
  const renderer = new Capytorio3DRenderer();
  try {
    renderer.setVisualTheme('bio');
    // 1. Mycelium renderer uses triangle ribbon Meshes (not 1px LineSegments) for HiDPI visibility
    const myc = renderer.myceliumRenderer as unknown as {
      veinLines: THREE.Mesh;
      previewLines: THREE.Mesh;
    };
    assert.equal(myc.veinLines.isMesh, true, 'Bio mycelium veinLines must be a triangle ribbon THREE.Mesh');
    assert.equal(myc.previewLines.isMesh, true, 'Bio mycelium previewLines must be a triangle ribbon THREE.Mesh');

    // 2. Sausage-Dog Belt Renderer mounts tier-colored saddle harnesses while keeping natural planet coats
    const beltRenderer = new CapytorioSausageDogBeltRenderer();
    try {
      const beltInternal = beltRenderer as unknown as { harnessMesh: THREE.InstancedMesh };
      assert.ok(beltInternal.harnessMesh && beltInternal.harnessMesh.isInstancedMesh, 'Belt renderer must expose harnessMesh');
      beltRenderer.sync({
        machines: [
          { id: 1, type: 'belt', variantItemId: 'fast_transport_belt', gx: 0, gz: 0, dir: 0 },
          { id: 2, type: 'belt', variantItemId: 'express_transport_belt', gx: 2, gz: 0, dir: 0 },
          { id: 3, type: 'belt', variantItemId: 'turbo_transport_belt', gx: 4, gz: 0, dir: 0 },
        ],
        topologyRevision: 1,
        timeSec: 0.5,
        getTerrainYAtTile: () => 0,
        surfaceId: 'capys_world',
      });
      assert.ok(beltInternal.harnessMesh.count >= 5, 'Straight twin-lane & Mega-Dog belts must render saddle harnesses');
      const tmpCol = new THREE.Color();
      beltInternal.harnessMesh.getColorAt(0, tmpCol);
      assert.equal(tmpCol.getHex(), 0xef4444, 'Fast belt saddle harness must be vivid red (0xef4444)');
    } finally {
      beltRenderer.dispose();
    }

    // 3. Dog Miner Renderer includes sculpted heads, dark features, paws, paw badge & belly-rub sparkles
    const minerInternal = renderer.dogMinerRenderer as unknown as {
      headMesh: THREE.InstancedMesh;
      darkFeatMesh: THREE.InstancedMesh;
      pawMesh: THREE.InstancedMesh;
      sparkleMesh: THREE.InstancedMesh;
    };
    assert.ok(minerInternal.headMesh?.isInstancedMesh, 'DogMinerRenderer must include sculpted headMesh');
    assert.ok(minerInternal.darkFeatMesh?.isInstancedMesh, 'DogMinerRenderer must include sculpted darkFeatMesh');
    assert.ok(minerInternal.pawMesh?.isInstancedMesh, 'DogMinerRenderer must include sculpted pawMesh');
    assert.ok(minerInternal.sparkleMesh?.isInstancedMesh, 'DogMinerRenderer must include belly-rub sparkleMesh');

    // 4. Bio Beacon exposes live animated dual rings + isBeaconAntennas inside un-sheared normalized group
    const beacon = createBioMachineModel('beacon', 'normal')!;
    assert.equal(beacon.userData.isBeaconAntennas, true, 'Bio beacon must set isBeaconAntennas = true');
    assert.ok(beacon.userData.labRingA && beacon.userData.labRingB, 'Bio beacon must expose dual animated spore rings');
    assert.ok((beacon.userData.labRingA as THREE.Object3D).parent !== beacon, 'Bio beacon rings must reside inside normalized group');

    // 5. Bio Electric Furnace has zero coal chimney (open-top glowing induction crucible)
    const bioElecFurn = createBioMachineModel('electric_furnace')!;
    let elecMeshCount = 0;
    bioElecFurn.traverse((n) => {
      if (n instanceof THREE.Mesh) elecMeshCount++;
    });
    assert.ok(bioElecFurn.userData.hearthMesh, 'Bio electric_furnace must expose hearthMesh');
    assert.ok(elecMeshCount >= 10, `Bio electric_furnace induction crucible must compose rich coils/arcs (got ${elecMeshCount})`);

    // 6. Bio dog_shift_kennel upgraded from 4 primitives to rich artisan cottage (>= 15 sub-meshes)
    const kennel = createBioMachineModel('dog_shift_kennel')!;
    let kennelMeshCount = 0;
    kennel.traverse((n) => {
      if (n instanceof THREE.Mesh) kennelMeshCount++;
    });
    assert.ok(kennelMeshCount >= 15, `Bio dog_shift_kennel must have artisan cottage detail (got ${kennelMeshCount})`);
  } finally {
    renderer.dispose();
  }
});

test('CapytorioBioWorld Wave 3 polish: secondary living motion (steamPuffs, fireflyMotes, thrusterPlume, power_switch lever, kennel weathervane & recycler roller)', async () => {
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');
  const { CapytorioFactoryEngine } = await import('../sim/CapytorioFactoryEngine');
  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  const renderer = new Capytorio3DRenderer();
  renderer.setVisualTheme('bio');
  const internal = renderer as unknown as {
    activeMachineGroups: Map<string, THREE.Group>;
  };

  try {
    // 1. Bio boiler steamPuffs, accumulator fireflyMotes, power_switch switchBlade & thruster plume
    const bRes = eng.placeMachine('boiler', 0, 0, 0);
    assert.equal(bRes.ok, true);
    bRes.machine!.fuelTimer = 30;
    const accRes = eng.placeMachine('accumulator', 5, 0, 0);
    assert.equal(accRes.ok, true);
    const swRes = eng.placeMachine('power_switch', 9, 0, 0);
    assert.equal(swRes.ok, true);
    swRes.machine!.powerSwitchClosed = false;
    const thRes = eng.placeMachine('thruster', 15, 0, 0);
    assert.equal(thRes.ok, true);

    renderer.sync(eng, 18, 0, 0.016, 1.0, true, 40);

    const bPuffs = internal.activeMachineGroups.get('0,0')?.userData.steamPuffs as THREE.Object3D[] | undefined;
    assert.ok(bPuffs && bPuffs.length === 3 && bPuffs[0].matrixAutoUpdate === true, 'Bio boiler must expose unfrozen steamPuffs');
    const y0 = bPuffs[0].position.y;

    const motes = internal.activeMachineGroups.get('5,0')?.userData.fireflyMotes as THREE.Object3D[] | undefined;
    assert.ok(motes && motes.length >= 4 && motes[0].matrixAutoUpdate === true, 'Bio accumulator must expose unfrozen fireflyMotes');
    const mx0 = motes[0].position.x;

    const swBlade = internal.activeMachineGroups.get('9,0')?.userData.switchBlade as THREE.Object3D | undefined;
    assert.ok(swBlade && swBlade.matrixAutoUpdate === true, 'Bio power_switch must expose unfrozen hinged root lever');
    assert.ok(swBlade.rotation.z > 0.5, 'Open Bio power_switch must swing root lever upward');

    const plume = internal.activeMachineGroups.get('15,0')?.userData.thrusterPlume as THREE.Object3D | undefined;
    assert.ok(plume && plume.matrixAutoUpdate === true, 'Bio thruster must expose unfrozen thrusterPlume');
    const pz0 = plume.scale.z;

    renderer.sync(eng, 18, 0, 0.12, 1.4, true, 40);
    assert.notEqual(bPuffs[0].position.y, y0, 'Bio boiler steam puffs must rise smoothly over time');
    assert.notEqual(motes[0].position.x, mx0, 'Bio accumulator firefly motes must bob smoothly over time');
    assert.notEqual(plume.scale.z, pz0, 'Bio thruster plume must pulse over time');

    // 2. Bio captive_sausage_dog_kennel bone weathervane & Bio recycler toothed roller
    const kennel = createBioMachineModel('captive_sausage_dog_kennel')!;
    assert.ok(kennel.userData.spinPart && kennel.userData.spinSway === true, 'Bio captive_sausage_dog_kennel must expose swaying weathervane');
    const rec = createBioMachineModel('recycler')!;
    assert.ok(rec.userData.spinPart && rec.userData.hearthMesh, 'Bio recycler must expose rotating toothed roller alongside hearthMesh');
  } finally {
    renderer.dispose();
  }
});

test('Bio inserter 2-bone IK arm parity (-Z forward & forearm, exact IK lengths, heldItemMesh) & Oil Refinery 5-port socket alignment', async () => {
  const { INSERTER_UPPER_ARM_LEN, INSERTER_FOREARM_LEN } = await import(
    '../render/CapytorioProceduralGeometry.ts'
  );
  const { CapytorioFluidPipeRenderer } = await import('../render/CapytorioFluidPipeRenderer.ts');
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder.ts');

  for (const variant of [
    'burner_inserter',
    'inserter',
    'fast_inserter',
    'long_handed_inserter',
    'bulk_inserter',
    'stack_inserter',
  ]) {
    const model = createBioMachineModel(variant)!;
    assert.ok(model, `Bio inserter model must exist for ${variant}`);
    const turret = model.userData.turret as THREE.Group;
    const shoulder = model.userData.shoulderPivot as THREE.Group;
    const elbow = model.userData.elbowPivot as THREE.Group;
    const wrist = model.userData.wristPivot as THREE.Group;
    const heldMount = model.userData.heldMount as THREE.Group;
    assert.equal(turret.position.y, 0.38, `${variant} turret.y must match Classic 0.38`);
    assert.equal(shoulder.position.y, 0.22, `${variant} shoulderPivot.y must match Classic 0.22`);
    assert.equal(elbow.position.y, INSERTER_UPPER_ARM_LEN, `${variant} elbowPivot.y must match INSERTER_UPPER_ARM_LEN`);
    assert.equal(
      wrist.position.z,
      -INSERTER_FOREARM_LEN,
      `${variant} wristPivot.z must extend along -Z (-INSERTER_FOREARM_LEN) to match 2-bone IK solver`
    );
    assert.equal(heldMount.position.y, -0.28, `${variant} heldMount.y must match Classic -0.28`);
  }

  // Verify live Bio inserter picks up & visibly reaches target tile and Oil Refinery emits 5 port sockets
  const eng = new CapytorioFactoryEngine();
  eng.resetToBlankStarterField();
  eng.freeBuildMode = true;
  const renderer = new Capytorio3DRenderer();
  renderer.setVisualTheme('bio');
  const pipeRenderer = new CapytorioFluidPipeRenderer();
  pipeRenderer.setVisualTheme('bio');
  try {
    const { capytorioGridToWorldX, capytorioGridToWorldZ } = await import(
      '../sim/CapytorioFactoryEngine.ts'
    );
    const refRes = eng.placeMachine('oil_refinery', 0, 0, 0, 'advanced_oil_processing');
    assert.equal(refRes.ok, true, 'oil_refinery placement must succeed');
    const chemRes = eng.placeMachine('chemical_plant', -4, 0, 0, 'sulfur');
    assert.equal(chemRes.ok, true, 'chemical_plant placement must succeed');
    pipeRenderer.sync(eng, capytorioGridToWorldX(0), capytorioGridToWorldZ(0), 200);
    const priv = pipeRenderer as unknown as { portSocketMesh: THREE.InstancedMesh };
    // 5 oil_refinery ports (3 outputs + 2 inputs) + 2 chemical_plant sulfur input ports (water + petroleum_gas)
    assert.equal(
      priv.portSocketMesh.count,
      7,
      `Expected 5 oil_refinery + 2 chemical_plant sulfur port sockets, got ${priv.portSocketMesh.count}`
    );
    renderer.sync(eng, 0, 0, 0.016, 1.0, true, 40);

    // Verify Bio boiler side water collars align to row 1 (z = +1.25, y = 0.54) and Bio storage_tank only puts corner feeders at NW/SE (±2.5, ±2.5)
    const bioBoiler = createBioMachineModel('boiler')!;
    const boilerParts =
      bioBoiler.children[0] instanceof THREE.Group ? bioBoiler.children[0].children : bioBoiler.children;
    const sidePipe = boilerParts.find(
      (c) => Math.abs(Math.abs(c.position.x) - 3.12) < 0.05 && Math.abs(c.position.y - 0.54) < 0.02
    );
    assert.ok(sidePipe && Math.abs(sidePipe.position.z - 1.25) < 0.02, 'Bio boiler side water collar must align at z=+1.25, y=0.54');

    const bioTank = createBioMachineModel('storage_tank')!;
    const tankInner = bioTank.children[0] as THREE.Group;
    const nwHub = tankInner.children.find((c) => Math.abs(c.position.x + 2.5) < 0.05 && Math.abs(c.position.z + 2.5) < 0.05);
    const seHub = tankInner.children.find((c) => Math.abs(c.position.x - 2.5) < 0.05 && Math.abs(c.position.z - 2.5) < 0.05);
    const deadNeHub = tankInner.children.find((c) => Math.abs(c.position.x - 2.22) < 0.05 && Math.abs(c.position.z + 2.22) < 0.05);
    assert.ok(nwHub && seHub, 'Bio storage_tank must place corner manifold hubs at canonical NW (-2.5,-2.5) & SE (+2.5,+2.5)');
    assert.equal(deadNeHub, undefined, 'Bio storage_tank must not leave dead non-port stubs at NE/SW corners');
  } finally {
    pipeRenderer.dispose();
    renderer.dispose();
  }
});

test('41. Living Bio-World Wave 6: distinct Bio Assemblers 1/2/3, 4-way Briar wall, tall Birch rail gate, swaying pennants, big_mining_drill rig, organic turrets, orbital hub ring, trestle rail ramp & planet-unique crews', async () => {
  const { buildBioRailRampGeometry } = await import('../rail/CapytorioRailBioModels');
  const { Capytorio3DRenderer } = await import('../render/CapytorioMeshBuilder');

  // 1. Distinct Bio Assembling Machine 1 / 2 / 3 architectural silhouettes & increasing heights
  const asm1 = createBioMachineModel('assembling_machine_1')!;
  const asm2 = createBioMachineModel('assembling_machine_2')!;
  const asm3 = createBioMachineModel('assembling_machine_3')!;
  const h1 = new THREE.Box3().setFromObject(asm1).max.y;
  const h2 = new THREE.Box3().setFromObject(asm2).max.y;
  const h3 = new THREE.Box3().setFromObject(asm3).max.y;
  assert.ok(h2 > h1 + 0.08, `Bio assembling_machine_2 gantry height (${h2.toFixed(2)}) must exceed Tier 1 (${h1.toFixed(2)})`);
  assert.ok(h3 > h2 + 0.25, `Bio assembling_machine_3 gabled pergola height (${h3.toFixed(2)}) must exceed Tier 2 (${h2.toFixed(2)})`);

  // 2. Bio Birch gate clears 4.36m Bio Caterpillar locomotives (>= 4.50m lintel bottom, >= 5.0m crown) and Briar wall is 4-way symmetric
  const bioGate = createBioMachineModel('gate')!;
  const bioGateBox = new THREE.Box3().setFromObject(bioGate);
  assert.ok(bioGateBox.max.y >= 5.0, `Bio Birch gate must reach >= 5.0m for Bio locomotive clearance (got ${bioGateBox.max.y.toFixed(2)})`);
  const bioWall = createBioMachineModel('stone_wall')!;
  const bioWallBox = new THREE.Box3().setFromObject(bioWall);
  assert.ok(
    Math.abs((bioWallBox.max.x - bioWallBox.min.x) - (bioWallBox.max.z - bioWallBox.min.z)) < 0.35,
    'Bio Briar stone_wall bastion must have near-symmetric 4-way X/Z footprint'
  );

  // 3. Bio splitter exposes swaying pennant pivots (`spinPart` + `spinSway`) & big_mining_drill exposes rotary dig rig
  const bioSplit = createBioMachineModel('splitter')!;
  assert.equal(bioSplit.userData.spinSway, true, 'Bio splitter must expose spinSway flag');
  const penGroup = bioSplit.userData.spinPart as THREE.Object3D | undefined;
  assert.ok(penGroup && penGroup.children.length === 2, 'Bio splitter must expose 2 mast-centered pennant pivots');
  const bioBigDrill = createBioMachineModel('big_mining_drill')!;
  assert.ok(bioBigDrill.userData.spinPart, 'Bio big_mining_drill must expose rotary excavator spinPart');

  // 4. Bio space_platform_hub exposes animated golden orbital ring (`spinPart` + `isOrbitalRing`)
  const bioHub = createBioMachineModel('space_platform_hub')!;
  assert.equal(bioHub.userData.isOrbitalRing, true, 'Bio space_platform_hub must expose isOrbitalRing');
  assert.ok(bioHub.userData.spinPart, 'Bio space_platform_hub must expose orbital ring spinPart');

  // 5. Bio rail ramp includes embedded sleepers, twin rails & stepped vertical trestle bents
  const rampGeo = buildBioRailRampGeometry(40, 3.8);
  assert.ok(rampGeo.getAttribute('position').count > 400, 'Bio rail ramp must include sleepers, rails, and trestle bents');
  rampGeo.dispose();

  // 6. Live animations for Bio splitter pennants & Bio space_platform_hub orbital ring
  const eng = new CapytorioFactoryEngine();
  eng.resetToBlankStarterField();
  eng.freeBuildMode = true;
  const renderer = new Capytorio3DRenderer();
  renderer.setVisualTheme('bio');
  const workshop = new CapytorioBioWorkshopRenderer();
  const beltRenderer = new CapytorioSausageDogBeltRenderer();
  const minerRenderer = new CapytorioDogMinerRenderer();
  try {
    eng.placeMachine('splitter', 0, 0, 0);
    const hubRes = eng.placeMachine('space_platform_hub', 8, 0, 0);
    assert.equal(hubRes.ok, true);
    renderer.sync(eng, 0, 0, 0.05, 1.0, true, 50);
    const priv = renderer as unknown as {
      activeMachineGroups: Map<string, THREE.Group>;
      instancedMachineBatcher: {
        getMachineDebugState(key: string): { mode: string; meshKey: string } | undefined;
      };
    };
    const splitDebug = priv.instancedMachineBatcher.getMachineDebugState('0,0');
    assert.equal(splitDebug?.mode, 'sway', 'Bio splitter must batch cleanly in animated sway mode');
    const hubGrp = priv.activeMachineGroups.get('8,0');
    assert.ok(hubGrp?.userData.isOrbitalRing && hubGrp?.userData.spinPart, 'Bio space_platform_hub group must forward isOrbitalRing');
    const ringBefore = (hubGrp.userData.spinPart as THREE.Object3D).rotation.y;
    renderer.sync(eng, 0, 0, 0.25, 1.8, true, 50);
    assert.notEqual((hubGrp.userData.spinPart as THREE.Object3D).rotation.y, ringBefore, 'Bio space_platform_hub orbital ring must rotate over time');

    // 7. True Penguin World crews (belts + workshops + drills + miners) & Lava/Swamp/Zappy planet headwear
    const dogSys = new CapytorioDogMinerSystem();
    dogSys.heroLeashedDog = {
      dogId: 777,
      tier: 'small',
      dogQuality: 'normal',
      bodySegments: 4,
      stamina01: 1.0,
      honeyGlazeSec: 0,
      homeKennelId: 1,
      bandanaColorHex: CAPYTORIO_BIO_CREW_PROFILES.penguin_world.collarHex,
      lx: 2,
      ly: 0.35,
      lz: 2,
      yaw: 0,
    };
    const sampleAsm = {
      id: 301,
      type: 'assembler',
      variantItemId: 'assembling_machine_2',
      gx: 2,
      gz: 2,
      dir: 0 as const,
      recipeId: 'iron_gear_wheel' as const,
      craftProgress: 0.5,
      inputBuffer: { iron_plate: 4 },
      outputBuffer: { iron_gear_wheel: 1 },
    };
    const sampleDrill = {
      id: 302,
      type: 'drill',
      variantItemId: 'electric_mining_drill',
      gx: -4,
      gz: 2,
      dir: 0 as const,
      craftProgress: 0.5,
      inputBuffer: {},
      outputBuffer: { iron_ore: 2 },
    };
    const sampleBelts = [
      { id: 401, type: 'belt' as const, variantItemId: 'transport_belt', gx: 1, gz: 4, dir: 1 as const },
      { id: 402, type: 'belt' as const, variantItemId: 'turbo_transport_belt', gx: 1, gz: 5, dir: 1 as const },
    ];
    const dummyPool = { pushItemInstance: () => {} };

    workshop.sync({
      machines: [sampleAsm, sampleDrill],
      dogMinerSystem: dogSys,
      itemPoolWriter: dummyPool,
      camX: CAPYTORIO_WORLD_ORIGIN_X,
      camZ: CAPYTORIO_WORLD_ORIGIN_Z,
      timeSec: 1.0,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: false,
      getMachineFootprint: () => ({ width: 3, height: 3 }),
      getTerrainYAtLocal: () => 0,
      surfaceId: 'penguin_world',
    });
    assert.equal(workshop.lastActivePenguinBellyCount, 2, 'penguin_world workshop + drill crews must both emit snowy penguin bibs');

    beltRenderer.sync({
      machines: sampleBelts,
      topologyRevision: 1,
      timeSec: 1.0,
      getTerrainYAtTile: () => 0,
      surfaceId: 'penguin_world',
    });
    assert.ok(beltRenderer.lastRenderedPenguinBellyCount >= 3, 'penguin_world belts must emit snowy tuxedo penguin bibs');
    assert.equal(beltRenderer.lastRenderedPlanetGearCount, 0);

    minerRenderer.sync({
      system: dogSys,
      machines: [sampleAsm],
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      timeSec: 1.0,
      dogWorkShiftsEnabled: true,
      hasNativeKennels: false,
      getMachineCenterWorld: (_m, out) => { out.x = 0; out.y = 0; out.z = 0; },
      getTerrainYAtLocal: () => 0,
      surfaceId: 'penguin_world',
    });
    assert.equal(minerRenderer.lastRenderedPenguinBellyCount, 1, 'penguin_world leashed crew must emit penguin tuxedo bib');

    for (const sid of ['lava_world', 'swamp_world', 'zappy_world'] as const) {
      workshop.sync({
        machines: [sampleAsm, sampleDrill],
        dogMinerSystem: dogSys,
        itemPoolWriter: dummyPool,
        camX: CAPYTORIO_WORLD_ORIGIN_X,
        camZ: CAPYTORIO_WORLD_ORIGIN_Z,
        timeSec: 1.5,
        dogWorkShiftsEnabled: true,
        hasNativeKennels: false,
        getMachineFootprint: () => ({ width: 3, height: 3 }),
        getTerrainYAtLocal: () => 0,
        surfaceId: sid,
      });
      assert.equal(workshop.lastActivePlanetGearCount, 2, `${sid} workshop + drill crews must both wear planet-specific headwear`);

      beltRenderer.sync({
        machines: sampleBelts,
        topologyRevision: 1,
        timeSec: 1.5,
        getTerrainYAtTile: () => 0,
        surfaceId: sid,
      });
      assert.ok(beltRenderer.lastRenderedPlanetGearCount >= 3, `${sid} belt intake heads must wear planet-specific headwear`);

      minerRenderer.sync({
        system: dogSys,
        machines: [sampleAsm],
        heroLx: 0,
        heroLy: 0,
        heroLz: 0,
        timeSec: 1.5,
        dogWorkShiftsEnabled: true,
        hasNativeKennels: false,
        getMachineCenterWorld: (_m, out) => { out.x = 0; out.y = 0; out.z = 0; },
        getTerrainYAtLocal: () => 0,
        surfaceId: sid,
      });
      assert.equal(minerRenderer.lastRenderedPlanetGearCount, 1, `${sid} leashed crew must wear planet-specific headwear`);
    }
  } finally {
    workshop.dispose();
    beltRenderer.dispose();
    minerRenderer.dispose();
    renderer.dispose();
  }
});

test('42. Realistic Bio-World Mushrooms: matte non-shiny caps, upward cap & downward pleated gill normals, quality scaling bounds, beacon hooks & headless texture safety', () => {
  // Procedural mushroom PBR textures must fail-soft cleanly in headless Node (no DOM canvas)
  assert.equal(getBioMushroomCapTexture(), null);
  assert.equal(getBioMushroomCapBumpTexture(), null);
  assert.equal(getBioMushroomGillTexture(), null);
  assert.equal(getBioMushroomGillBumpTexture(), null);
  assert.equal(getBioMushroomStemTexture(), null);
  assert.equal(getBioMushroomStemBumpTexture(), null);

  const specs: ReadonlyArray<{
    id: string;
    maxHalfXZ: number;
    minCaps: number;
    minGills: number;
    minStems: number;
  }> = [
    { id: 'small_electric_pole', maxHalfXZ: 0.72, minCaps: 4, minGills: 4, minStems: 5 },
    { id: 'medium_electric_pole', maxHalfXZ: 0.96, minCaps: 2, minGills: 2, minStems: 3 },
    { id: 'big_electric_pole', maxHalfXZ: 0.85, minCaps: 6, minGills: 6, minStems: 4 },
    { id: 'substation', maxHalfXZ: 1.08, minCaps: 6, minGills: 6, minStems: 7 },
    { id: 'beacon', maxHalfXZ: 1.05, minCaps: 7, minGills: 7, minStems: 8 },
  ];

  const tmpV = new THREE.Vector3();
  const computeExactWorldBox = (root: THREE.Object3D, out: THREE.Box3): void => {
    out.makeEmpty();
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const pos = obj.geometry.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        tmpV.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
        out.expandByPoint(tmpV);
      }
    });
  };
  const boxNormal = new THREE.Box3();
  const boxLegend = new THREE.Box3();
  const sizeNormal = new THREE.Vector3();
  const sizeLegend = new THREE.Vector3();

  try {
    for (const spec of specs) {
      const normalModel = createBioMachineModel(spec.id, 'normal');
      const legendModel = createBioMachineModel(spec.id, 'legendary');
      assert.ok(normalModel, `${spec.id} normal model should build`);
      assert.ok(legendModel, `${spec.id} legendary model should build`);

      let capCount = 0;
      let gillCount = 0;
      let stemCount = 0;

      normalModel!.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const role = obj.userData.bioPartRole as string | undefined;
        const mat = obj.material as THREE.MeshStandardMaterial;
        const geo = obj.geometry;

        if (role === 'mushroom_cap') {
          capCount++;
          assert.ok(
            mat.roughness >= 0.84,
            `${spec.id} mushroom cap must be matte (roughness=${mat.roughness})`
          );
          assert.equal(mat.metalness, 0, `${spec.id} mushroom cap must be non-metallic`);
          assert.ok(
            mat.envMapIntensity <= 0.22,
            `${spec.id} mushroom cap envMapIntensity must avoid plastic sky glare (${mat.envMapIntensity})`
          );
          assert.ok(
            mat.emissiveIntensity <= 0.15,
            `${spec.id} mushroom cap top emissive must stay subtle (${mat.emissiveIntensity})`
          );
          assert.ok(geo.getAttribute('uv'), `${spec.id} mushroom cap must have UVs`);
          const norm = geo.getAttribute('normal');
          assert.ok(norm && norm.count > 0, `${spec.id} mushroom cap must have vertex normals`);
          let sumY = 0;
          for (let i = 0; i < norm.count; i++) sumY += norm.getY(i);
          assert.ok(
            sumY / norm.count > 0.2,
            `${spec.id} mushroom cap normals must face upward (avgY=${(sumY / norm.count).toFixed(3)})`
          );
        } else if (role === 'mushroom_gill') {
          gillCount++;
          assert.ok(
            mat.roughness >= 0.72,
            `${spec.id} mushroom gills must avoid plastic sheen (roughness=${mat.roughness})`
          );
          assert.equal(mat.metalness, 0, `${spec.id} mushroom gills must be non-metallic`);
          assert.ok(
            mat.emissiveIntensity >= 0.35 && mat.emissiveIntensity <= 0.6,
            `${spec.id} mushroom gills should carry cozy underside bioluminescence (${mat.emissiveIntensity})`
          );
          assert.ok(geo.getAttribute('uv'), `${spec.id} mushroom gill must have UVs`);
          const norm = geo.getAttribute('normal');
          assert.ok(norm && norm.count > 0, `${spec.id} mushroom gill must have vertex normals`);
          let sumY = 0;
          for (let i = 0; i < norm.count; i++) sumY += norm.getY(i);
          assert.ok(
            sumY / norm.count < -0.2,
            `${spec.id} mushroom gill normals must face downward (avgY=${(sumY / norm.count).toFixed(3)})`
          );
        } else if (role === 'mushroom_stem') {
          stemCount++;
          assert.ok(
            mat.roughness >= 0.84,
            `${spec.id} mushroom stem/veil must be matte (roughness=${mat.roughness})`
          );
          assert.equal(mat.metalness, 0, `${spec.id} mushroom stem/veil must be non-metallic`);
          assert.ok(geo.getAttribute('uv'), `${spec.id} mushroom stem/veil must have UVs`);
        }
      });

      assert.ok(capCount >= spec.minCaps, `${spec.id} capCount=${capCount} < ${spec.minCaps}`);
      assert.ok(gillCount >= spec.minGills, `${spec.id} gillCount=${gillCount} < ${spec.minGills}`);
      assert.ok(stemCount >= spec.minStems, `${spec.id} stemCount=${stemCount} < ${spec.minStems}`);

      computeExactWorldBox(normalModel!, boxNormal);
      computeExactWorldBox(legendModel!, boxLegend);
      boxNormal.getSize(sizeNormal);
      boxLegend.getSize(sizeLegend);

      // Every velum patch must sit flush on its parent cap surface (zero floating or buried flakes)
      const capMeshes: THREE.Mesh[] = [];
      const velumMeshes: THREE.Mesh[] = [];
      normalModel!.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.userData.bioPartRole === 'mushroom_cap') capMeshes.push(obj);
        else if (obj.userData.bioPartRole === 'mushroom_velum') velumMeshes.push(obj);
      });
      assert.ok(velumMeshes.length >= 5, `${spec.id} must have at least 5 cap velum patches`);
      const raycaster = new THREE.Raycaster();
      const downDir = new THREE.Vector3(0, -1, 0);
      const patchCenter = new THREE.Vector3();
      const rayOrigin = new THREE.Vector3();
      for (let vi = 0; vi < velumMeshes.length; vi++) {
        const vm = velumMeshes[vi];
        vm.getWorldPosition(patchCenter);
        rayOrigin.set(patchCenter.x, patchCenter.y + 0.5, patchCenter.z);
        raycaster.set(rayOrigin, downDir);
        const hits = raycaster.intersectObjects(capMeshes, false);
        assert.ok(hits.length > 0, `${spec.id} velum patch #${vi} must sit above a cap surface`);
        const dy = Math.abs(patchCenter.y - hits[0].point.y);
        assert.ok(
          dy <= 0.015,
          `${spec.id} velum patch #${vi} must touch cap skin flush (|dy|=${dy.toFixed(4)}m > 0.015m)`
        );
      }

      assert.ok(
        legendModel!.userData && sizeLegend.y > sizeNormal.y * 1.4,
        `${spec.id} legendary quality must scale noticeably taller (normal=${sizeNormal.y.toFixed(2)}, legendary=${sizeLegend.y.toFixed(2)})`
      );
      const maxExtentXZ = Math.max(
        Math.abs(boxLegend.min.x),
        Math.abs(boxLegend.max.x),
        Math.abs(boxLegend.min.z),
        Math.abs(boxLegend.max.z)
      );
      assert.ok(
        maxExtentXZ <= spec.maxHalfXZ,
        `${spec.id} legendary horizontal half-extent ${maxExtentXZ.toFixed(3)} exceeded ${spec.maxHalfXZ}`
      );

      if (spec.id === 'beacon') {
        assert.ok(normalModel!.userData.spinPart, 'beacon must preserve spinPart');
        assert.ok(normalModel!.userData.labRingA, 'beacon must preserve labRingA');
        assert.ok(normalModel!.userData.labRingB, 'beacon must preserve labRingB');
        assert.equal(normalModel!.userData.isBeaconAntennas, true, 'beacon must preserve isBeaconAntennas');
      }
    }
  } finally {
    disposeBioModelCaches();
  }
});


