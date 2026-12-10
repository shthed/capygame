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
  CapytorioSausageDogBeltRenderer,
  classifyBioSausageDogBelt,
} from './render/CapytorioSausageDogBeltRenderer';
import { CapytorioElectricNetwork } from '../networks/CapytorioElectricNetwork';
import { CapytorioBotNetwork } from '../networks/CapytorioBotNetwork';
import { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { getCapytorioItemMeta } from '../core/CapytorioData';

test('1. Living Bio-World defaults and independent Settings sanitization', () => {
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioVisualTheme, 'bio');
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioHoneyFuel, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioDogWorkShifts, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioDogLeashMining, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioRippleOrePhysics, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioDeepDigQuality, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBioBeeConstruction, true);

  // Legacy saves without bio fields cleanly upgrade to Living Bio-World defaults
  const upgraded = ProgressionService.sanitizeGameSettings({});
  assert.equal(upgraded.capytorioVisualTheme, 'bio');
  assert.equal(upgraded.capytorioBioHoneyFuel, true);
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
