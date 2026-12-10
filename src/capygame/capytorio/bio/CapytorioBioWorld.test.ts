import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { DEFAULT_CAPY_SETTINGS } from '../../types';
import { ProgressionService } from '../../services/ProgressionService';
import {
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
import { createBioMachineModel, isCapytorioBioModelVariant } from './render/CapytorioBioModels';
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
import { getCapytorioItemMeta } from '../core/CapytorioData';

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
    ]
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
    assert.equal(woodSnail.userData.meshKey, 'chest');
    assert.ok(Array.isArray(woodSnail.userData.accentMeshes) && woodSnail.userData.accentMeshes.length >= 1);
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
    assert.ok(
      lGroup!.scale.x > nGroup!.scale.x * 1.5,
      `Legendary beehive must scale >1.5x larger than Normal beehive (normal=${nGroup!.scale.x}, legendary=${lGroup!.scale.x})`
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
    assert.equal(bigDebug?.mode, 'static', 'big_mining_drill batches cleanly as static');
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

    // Altitude 165m with viewportHeightPx=900 -> itemScreenPx ≈ 2.7 < 4.0 while useDetailedBelts remains true
    engine.applyBioWorldSettings({ visualTheme: 'bio' });
    renderer.setVisualTheme('bio');
    renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 165, undefined, 58, 900);
    assert.ok(renderer.getBeltLaneRibbonCount() >= 1, 'Expected wide-zoom lane ribbon in bio mode');
    internal.beltLaneRibbonInstanced.getMatrixAt(0, mat4);
    pos.setFromMatrixPosition(mat4);
    const bioRibbonY = pos.y;

    engine.applyBioWorldSettings({ visualTheme: 'classic' });
    renderer.setVisualTheme('classic');
    renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, 165, undefined, 58, 900);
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
