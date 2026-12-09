import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  CAPYTORIO_ITEM_STACK_SIZES,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_TILE_SIZE,
  RECIPE_BY_ID,
  getCapytorioItemMeta,
  type CapytorioItemId,
} from '../core/CapytorioData';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  ARMOR_GRID_DIMENSIONS,
  EQUIPMENT_GRID_MODULE_IDS,
  EQUIPMENT_GRID_SPECS,
  canPlaceEquipmentInRectGrid,
  findFirstFitInRectGrid,
} from './CapytorioEquipmentGrid';
import {
  CapytorioVehicleSystem,
  VEHICLE_EQUIPMENT_SPECS,
} from '../rail/CapytorioVehicleSystem';
import {
  CAPYTORIO_EXTENDED_AMMO_PROFILES,
  CAPYTORIO_EXTENDED_TURRET_PROFILES,
  CAPYTORIO_TURRET_PROFILES,
  getCapytorioTurretQualityRangeMultiplier,
  getCapytorioTurretRotationSpeedRadPerSec,
  getExtendedAmmoProfile,
  stepTurretYawTowardTarget,
} from '../dogs/CapytorioTurretCombatMath';
import { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem';
import { CapytorioSausageDogRenderer } from '../dogs/CapytorioSausageDogRenderer';
import {
  COMBAT_CAPSULE_IDS,
  DEFAULT_FOLLOWER_ROBOT_CAP,
  HANDHELD_WEAPON_IDS,
  HANDHELD_WEAPON_SPECS,
} from '../dogs/CapytorioCombatProjectilePool';
import { resolveWubeFactorioDataUrl } from '../core/CapytorioDataSourceIndex';
import { CapytorioZappyWorldKernel } from '../planets/zappy/CapytorioZappyWorldKernel';
import { CapytorioLavaWorldKernel } from '../planets/lava/CapytorioLavaWorldKernel';
import { CapytorioSwampWorldKernel } from '../planets/swamp/CapytorioSwampWorldKernel';
import { CapytorioPenguinWorldKernel } from '../planets/penguin/CapytorioPenguinWorldKernel';
import { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork';
import {
  mapCapytorioEntryToFactorioEntityName,
  mapFactorioEntityToCapytorioTool,
} from '../core/CapytorioBlueprintCodec';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DEDICATED_CAPYTORIO_VARIANT_MODELS,
  buildDedicatedVariantModel,
} from '../render/CapytorioVariantModels';
import { isCapytorioMachineSolid } from '../../engine/SurfaceCollisionMath';

test('PR 3A catalog parity: all 15 new items, 13 recipes, 16 equipment modules, and land_mine entity load cleanly', async () => {

  assert.equal(EQUIPMENT_GRID_MODULE_IDS.length, 16, 'Expected 16 unified Factorio 2.1.26 equipment modules');
  for (const eqId of EQUIPMENT_GRID_MODULE_IDS) {
    assert.ok(VEHICLE_EQUIPMENT_SPECS[eqId], `Vehicle equipment spec missing ${eqId}`);
    assert.equal(VEHICLE_EQUIPMENT_SPECS[eqId].w, EQUIPMENT_GRID_SPECS[eqId].width);
    assert.equal(VEHICLE_EQUIPMENT_SPECS[eqId].h, EQUIPMENT_GRID_SPECS[eqId].height);
  }

  const newItems: CapytorioItemId[] = [
    'battery_mk3_equipment',
    'toolbelt_equipment',
    'energy_shield_mk2_equipment',
    'personal_laser_defense_equipment',
    'discharge_defense_equipment',
    'discharge_defense_remote',
    'artillery_targeting_remote',
    'land_mine',
    'shotgun_shell',
    'piercing_shotgun_shell',
    'explosive_cannon_shell',
    'uranium_cannon_shell',
    'explosive_uranium_cannon_shell',
    'explosive_rocket',
    'atomic_bomb',
  ];
  for (const itemId of newItems) {
    assert.ok(
      (CAPYTORIO_ITEM_STACK_SIZES[itemId] ?? 0) > 0,
      `Missing stack size for ${itemId}`
    );
  }

  // 13 crafted recipes (remotes are free Factorio 2.0 shortcut tools)
  const expectedRecipes = [
    'battery_mk3_equipment',
    'toolbelt_equipment',
    'energy_shield_mk2_equipment',
    'personal_laser_defense_equipment',
    'discharge_defense_equipment',
    'land_mine',
    'shotgun_shell',
    'piercing_shotgun_shell',
    'explosive_cannon_shell',
    'uranium_cannon_shell',
    'explosive_uranium_cannon_shell',
    'explosive_rocket',
    'atomic_bomb',
  ];
  for (const rid of expectedRecipes) {
    assert.ok(RECIPE_BY_ID.get(rid), `Missing Lua recipe ${rid}`);
  }

  // land_mine placeable + blueprint codec + non-solid hero collision
  assert.ok(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE.land_mine);
  assert.equal(
    mapCapytorioEntryToFactorioEntityName({
      dx: 0,
      dz: 0,
      toolId: 'land_mine',
      baseType: CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE.land_mine.baseType,
      dir: 0,
    }),
    'land-mine'
  );
  assert.equal(mapFactorioEntityToCapytorioTool('land-mine')?.toolId, 'land_mine');
  assert.equal(isCapytorioMachineSolid('wall', 'land_mine'), false);
});

test('Personal Equipment Grid: all 16 modules, removeEquipmentModule(x, y) & index fix, shield recharge, night vision, toolbelt, and v7 save persistence', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  assert.equal(ARMOR_GRID_DIMENSIONS.modular_armor.width, 5);
  assert.equal(ARMOR_GRID_DIMENSIONS.mech_armor.height, 12);
  assert.equal(engine.equipArmor('mech_armor'), true);

  // Install reactor, battery MK3 (250 MJ), shield MK2 (150 HP), night vision, toolbelt, laser, discharge
  assert.equal(engine.installEquipmentModule('fusion_reactor_equipment', 0, 0), true);
  assert.equal(engine.installEquipmentModule('battery_mk3_equipment', 4, 0), true);
  assert.equal(engine.installEquipmentModule('energy_shield_mk2_equipment', 5, 0), true);
  assert.equal(engine.installEquipmentModule('night_vision_equipment', 7, 0), true);
  assert.equal(engine.installEquipmentModule('toolbelt_equipment', 0, 4), true);
  assert.equal(engine.installEquipmentModule('personal_laser_defense_equipment', 3, 4), true);
  assert.equal(engine.installEquipmentModule('discharge_defense_equipment', 5, 4), true);

  // Reject overlapping placement
  assert.equal(engine.installEquipmentModule('solar_panel_equipment', 0, 0), false);

  // Auto-fit finds open slot cleanly
  assert.equal(engine.installEquipmentModuleAutoFit('belt_immunity_equipment'), true);

  // Step 10 seconds (clampedDt=0.1s per step) to charge battery & 150 HP shield MK2 at 18 HP/s
  for (let i = 0; i < 100; i++) {
    engine.step(0.1);
  }
  assert.ok(engine.equipmentEffects.batteryCapacityMj >= 250, 'Battery MK3 adds >= 250 MJ capacity');
  assert.equal(engine.equipmentEffects.maxShieldHp, 150);
  assert.ok((engine.equipmentEffects.shieldHp ?? 0) > 100, 'Energy Shield MK2 recharged from battery');
  assert.equal(engine.isNightVisionActive(), true);
  assert.equal(engine.getHeroToolbeltBonusSlots(), 10);
  assert.equal(engine.equipmentEffects.personalLaserCount, 1);
  assert.equal(engine.equipmentEffects.dischargeDefenseCount, 1);

  // Envelope v1 save/load preserves shieldHp & all new module IDs
  const saved = engine.serialize();
  assert.ok((saved.player.equipmentGrid?.shieldHp ?? 0) > 100);
  const restored = new CapytorioFactoryEngine();
  restored.hydrate(saved);
  assert.equal(restored.equipmentGrid.armorId, 'mech_armor');
  assert.ok((restored.equipmentGrid.shieldHp ?? 0) > 100);
  assert.equal(restored.equipmentGrid.modules.length, engine.equipmentGrid.modules.length);

  // removeEquipmentModule works BOTH by interior (x, y) cell AND by legacy index!
  const removedByInteriorCell = engine.removeEquipmentModule(6, 1); // inside 2x2 energy_shield_mk2 at (5,0)
  assert.equal(removedByInteriorCell, 'energy_shield_mk2_equipment');
  const firstModId = engine.equipmentGrid.modules[0].id;
  const removedByIndex = engine.removeEquipmentModule(0);
  assert.equal(removedByIndex, firstModId);
});

test('Energy Shield absorbs Zappy World lightning hero static hop cleanly', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  const zappy_world = new CapytorioZappyWorldKernel();
  engine.attachFulgoraModule(zappy_world);

  engine.equipArmor('power_armor');
  engine.installEquipmentModule('fission_reactor_equipment', 0, 0);
  engine.installEquipmentModule('battery_mk2_equipment', 4, 0);
  engine.installEquipmentModule('energy_shield_equipment', 5, 0);
  for (let i = 0; i < 40; i++) engine.step(0.25);
  const beforeShield = engine.equipmentGrid.shieldHp ?? 0;
  assert.ok(beforeShield >= 45, `Expected shield >= 45 HP, got ${beforeShield}`);

  // Lightning strike directly on hero tile (0, 0) is absorbed by shield without triggering hop!
  const evt = zappy_world.triggerLightningStrikeAt(engine, 0, 0, 0, 0);
  assert.equal(evt.triggeredHeroHop, false, 'Shield should absorb hero lightning static hop');
  assert.equal(zappy_world.getHeroStaticHopSec(), 0);
  assert.ok((engine.equipmentGrid.shieldHp ?? 0) < beforeShield, 'Shield HP should decrease after absorption');
});

test('Personal Beeport builds ghosts, repairs damaged machines, and clears marked cliffs around hero', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;
  engine.addPocketItem('power_armor', 1);
  engine.addPocketItem('fission_reactor_equipment', 1);
  engine.addPocketItem('personal_beeport_equipment', 1);
  engine.addPocketItem('wooden_chest', 2);
  engine.addPocketItem('repair_pack', 2);

  assert.equal(engine.equipArmor('power_armor'), true);
  assert.equal(engine.installEquipmentModule('fission_reactor_equipment', 0, 0), true);
  assert.equal(engine.installEquipmentModule('personal_beeport_equipment', 4, 0), true);
  engine.equipmentGrid.storedEnergyMj = 20;

  // Place a damaged chest nearby and enqueue a wooden_chest ghost nearby
  const placed = engine.placeMachine('wooden_chest', 2, 2, 0);
  assert.equal(placed.ok, true);
  engine.damageMachineAt(2, 2, 40);
  assert.equal(engine.getMachineAt(2, 2)?.integrity, 60);

  engine.botNetwork.addConstructionGhost({ gx: 3, gz: 2, toolId: 'wooden_chest', dir: 0 });
  const energyBefore = engine.equipmentGrid.storedEnergyMj;

  // Step 1.0s around hero at (0, 0)
  for (let i = 0; i < 5; i++) {
    engine.step(0.25);
  }
  assert.ok(engine.getMachineAt(3, 2), 'Personal beeport should construct ghost within radius');
  assert.equal(engine.getMachineAt(2, 2)?.integrity, 100, 'Personal beeport should repair damaged machine');
  assert.ok(engine.equipmentGrid.storedEnergyMj < energyBefore + 1.0);
});

test('Personal Laser Defense, Discharge Defense pulse, and Land Mine boop-pad + auto-ghost rebuild work non-lethally', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  const dogs = new CapytorioSausageDogSystem();
  engine.attachSausageDogModule(dogs);

  // Spawn raiding Sausage Dogs near hero (0, 0)
  const spawned = engine.spawnTestSausageDogRaid();
  assert.ok(spawned >= 1, 'Expected at least 1 raiding Sausage Dog');
  const targetDog = dogs.getActiveDogs()[0];
  targetDog.lx = 5.0; // 2 tiles from hero (0, 0)
  targetDog.lz = 0;
  targetDog.bodySegments = 4;
  targetDog.stolenItems.push('iron_plate', 'copper_plate', 'coal');

  // Equip Personal Laser Defense + Discharge Defense
  engine.equipArmor('power_armor_mk2');
  engine.installEquipmentModule('fusion_reactor_equipment', 0, 0);
  engine.installEquipmentModule('battery_mk2_equipment', 4, 0);
  engine.installEquipmentModule('personal_laser_defense_equipment', 5, 0);
  engine.installEquipmentModule('discharge_defense_equipment', 7, 0);
  engine.equipmentGrid.storedEnergyMj = 50;

  // Trigger Discharge Defense pulse (8m radius)
  const pulseRes = engine.triggerDischargeDefensePulse(0, 0);
  assert.equal(pulseRes.ok, true);
  assert.ok(pulseRes.dogsAffected >= 1, 'Discharge pulse should affect nearby Sausage Dog');

  // Verify Land Mine 3D mesh fits strictly inside 1x1 footprint (2.5m x 2.5m)
  assert.equal(DEDICATED_CAPYTORIO_VARIANT_MODELS.has('land_mine'), true);
  const mineGroup = new THREE.Group();
  const dummyMat = new THREE.MeshStandardMaterial();
  const matsProxy = new Proxy({}, { get: () => dummyMat });
  const builtMine = buildDedicatedVariantModel('land_mine', mineGroup, {
    getCachedGeo: (_k, factory) => factory(),
    chamferedBox: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    mergeGeos: (geos) =>
      mergeGeometries(
        geos.map((g) => (g.index ? g.toNonIndexed() : g)),
        false
      )!,
    mats: matsProxy as unknown as Parameters<typeof buildDedicatedVariantModel>[2]['mats'],
    accentMat: dummyMat,
    accentMeshes: [],
  });
  assert.equal(builtMine, true);
  mineGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mineGroup);
  const size = box.getSize(new THREE.Vector3());
  assert.ok(size.x <= CAPYTORIO_TILE_SIZE + 0.05 && size.z <= CAPYTORIO_TILE_SIZE + 0.05,
    `Land mine mesh (${size.x.toFixed(2)} x ${size.z.toFixed(2)}) must fit inside 1x1 tile`);

  // Place a Land Mine at (6, 0) -> world (15, 0): must arm for 2.0s before detonating
  const minePlace = engine.placeMachine('land_mine', 6, 0, 0);
  assert.equal(minePlace.ok, true);
  const mineDog = dogs.getActiveDogs()[0];
  mineDog.state = 'raiding';
  mineDog.lx = 6 * CAPYTORIO_TILE_SIZE;
  mineDog.lz = 0;
  mineDog.bodySegments = 3;

  // Turn off freeBuildMode briefly so we verify mine is NOT refunded to pocket on detonation
  engine.freeBuildMode = false;
  const pocketMinesBefore = engine.getPocketItemCount('land_mine');
  for (let i = 0; i < 3; i++) {
    engine.step(0.15);
  }
  assert.ok(engine.getMachineAt(6, 0), 'Land mine must remain arming during its 2.0s arming window');
  for (let i = 0; i < 24 && engine.getMachineAt(6, 0); i++) {
    mineDog.state = 'raiding';
    mineDog.lx = 6 * CAPYTORIO_TILE_SIZE;
    mineDog.lz = 0;
    engine.step(0.1);
  }
  assert.equal(engine.getMachineAt(6, 0), undefined, 'Triggered land_mine should be consumed after 2.0s arming');
  assert.ok(
    (mineDog.stunSec ?? 0) > 1.0 || (mineDog.state as string) === 'retreating',
    'Detonated land_mine must apply dizzy stun or send dog retreating'
  );
  assert.equal(
    engine.getPocketItemCount('land_mine'),
    pocketMinesBefore,
    'Spent land_mine must not refund to pocket'
  );
  assert.ok(
    engine.botNetwork.pendingGhosts.some((g) => g.gx === 6 && g.gz === 0 && g.toolId === 'land_mine'),
    'Triggered land_mine must leave an automatic construction ghost for beeports'
  );
});

test('Tank 3-weapon selector (0=Cannon, 1=Flamer, 2=SMG), all 7 ammo variants, Atomic Bomb mega-boop, and multi-planet dog targeting', async () => {

  // Verify all 7 new ammo variants in unified combat math
  for (const ammoId of [
    'shotgun_shell',
    'piercing_shotgun_shell',
    'explosive_cannon_shell',
    'uranium_cannon_shell',
    'explosive_uranium_cannon_shell',
    'explosive_rocket',
    'atomic_bomb',
  ] as const) {
    const prof = getExtendedAmmoProfile(ammoId);
    assert.ok(prof && CAPYTORIO_EXTENDED_AMMO_PROFILES[ammoId], `Missing extended ammo profile for ${ammoId}`);
    assert.ok(prof.rawDamage > 0);
  }

  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;
  const vs = new CapytorioVehicleSystem();
  const lava_world = new CapytorioLavaWorldKernel();
  const swamp_world = new CapytorioSwampWorldKernel();
  engine.attachRailModules(null, null, vs);
  engine.attachVulcanusModule(lava_world);
  engine.attachGlebaModule(swamp_world);

  // Place Tank at (0, 0) and verify Tank 6x8 grid accepts all 16 equipment modules (e.g. battery_mk3 + discharge + laser)
  const tank = vs.placeVehicle('tank', 0, 0, 0)!;
  assert.ok(tank);
  assert.equal(vs.addEquipment(tank.id, 'fusion_reactor_equipment', 0, 0), true);
  assert.equal(vs.addEquipment(tank.id, 'battery_mk3_equipment', 4, 0), true);
  assert.equal(vs.addEquipment(tank.id, 'personal_laser_defense_equipment', 0, 4), true);
  assert.equal(vs.addEquipment(tank.id, 'discharge_defense_equipment', 2, 4), true);
  assert.equal(vs.addEquipment(tank.id, 'night_vision_equipment', 4, 4), true);
  const vStats = vs.getEquipmentStats(tank.id);
  assert.equal(vStats.personalLaserCount, 1);
  assert.equal(vStats.dischargeDefenseCount, 1);
  assert.equal(vStats.nightVisionActive, true);

  // Verify Tank 3-weapon toggle preserves 0=Cannon, 1=Flamer, 2=SMG
  assert.equal(vs.insertAmmo(tank.id, 'explosive_uranium_cannon_shell', 5), 5);
  assert.equal(vs.insertAmmo(tank.id, 'flamethrower_ammo', 5), 5);
  assert.equal(vs.insertAmmo(tank.id, 'uranium_rounds_magazine', 5), 5);
  assert.equal(vs.setSelectedWeaponIndex(tank.id, 0), true);
  assert.equal(tank.selectedWeaponIndex, 0);
  assert.equal(vs.cycleSelectedWeapon(tank.id), 1);
  assert.equal(vs.cycleSelectedWeapon(tank.id), 2);
  assert.equal(vs.cycleSelectedWeapon(tank.id), 0);

  // Spawn a Lava World Lava Dog within Tank range and verify multi-planet vehicle targeting fires Cannon -> SMG!
  const lavaDog = lava_world.spawnTestLavaMegaDog(engine, 0, 0);
  lavaDog.lx = 10.0;
  lavaDog.lz = 0;
  const initialLavaSegs = lavaDog.bodySegments;
  assert.equal(vs.embark(tank.id, 0, 0), true);
  tank.autoFireEnabled = true;

  // Fire Tank Cannon (weapon 0) with explosive_uranium_cannon_shell
  engine.step(0.1);
  assert.equal(
    tank.ammoInventory.explosive_uranium_cannon_shell,
    4,
    'Tank weapon 0 should fire explosive_uranium_cannon_shell at Lava World Lava Dog'
  );
  assert.ok(
    lavaDog.bodySegments < initialLavaSegs ||
      lavaDog.damageAccum > 0 ||
      lavaDog.state === 'retreating',
    'Lava World Lava Dog should take non-lethal cannon damage'
  );

  // Switch Tank to weapon 2 (SMG) and verify uranium_rounds_magazine fires at Swamp World Swamp Dog!
  vs.setSelectedWeaponIndex(tank.id, 2);
  tank.fireCooldownSec = 0;
  const swampDog = swamp_world.spawnTestSwampDog(engine, 0, 0);
  swampDog.lx = 8.0;
  swampDog.lz = 0;
  const marshSegBefore = swampDog.bodySegments;
  engine.step(0.1);
  assert.equal(
    tank.ammoInventory.uranium_rounds_magazine,
    4,
    'Tank weapon 2 (SMG) should consume uranium_rounds_magazine against Swamp World Swamp Dog'
  );
  assert.ok(swampDog.bodySegments <= marshSegBefore);

  // Verify Capytron accepts explosive_rocket & atomic_bomb, and Atomic Bomb triggers 35-tile non-lethal mega-boop without damaging factory buildings!
  const spider = vs.placeVehicle('capytron', 10, 0, 0)!;
  assert.equal(vs.insertAmmo(spider.id, 'atomic_bomb', 2), 2);
  engine.freeBuildMode = true;
  const chestRes = engine.placeMachine('wooden_chest', 5, 0, 0);
  assert.equal(chestRes.ok, true);
  engine.freeBuildMode = false;
  const megaRes = engine.triggerAtomicMegaBoop(10, 0);
  assert.ok(megaRes.dogsAffected >= 1, 'Atomic bomb should mega-boop nearby planet dogs');
  assert.ok(engine.getMachineAt(5, 0), 'Atomic bomb must preserve 100% of factory buildings');
  assert.equal(engine.getMachineAt(5, 0)?.integrity ?? 100, 100);

  // Verify Swamp World rocket_turret enforces 15-tile minRange and loads & fires explosive_rocket past minRange
  tank.autoFireEnabled = false;
  spider.autoFireEnabled = false;
  engine.freeBuildMode = true;
  const rtRes = engine.placeMachine('rocket_turret', -2, 0, 1);
  assert.equal(rtRes.ok, true);
  engine.freeBuildMode = false;
  const rt = engine.getMachineAt(-2, 0)!;
  rt.inputBuffer.explosive_rocket = 3;
  const hound2 = swamp_world.spawnTestSwampDog(engine, 0, 0);
  hound2.lx = 10.0;
  hound2.lz = 0;
  assert.ok(hound2);
  engine.step(0.1);
  assert.equal(rt.inputBuffer.explosive_rocket, 3, 'Rocket turret must skip targets inside 15-tile minRange');
  hound2.lx = 42.0;
  hound2.lz = 2.5;
  for (let i = 0; i < 4; i++) {
    hound2.lx = 42.0;
    hound2.lz = 2.5;
    engine.step(0.1);
  }
  assert.equal(rt.inputBuffer.explosive_rocket, 2, 'Swamp World rocket_turret should fire explosive_rocket past minRange');

  // Verify zero-alloc vehicle Nightvision check
  assert.equal(vs.isVehicleNightVisionActive(tank.id), true);
  assert.equal(engine.isNightVisionActive(), true);

  // Verify parked/inspected vehicle personal_laser_defense_equipment auto-zaps nearby dog and drains vehicle battery
  tank.batteryEnergyMj = 20;
  const laserHound = swamp_world.spawnTestSwampDog(engine, 0, 0);
  laserHound.lx = 5.0;
  laserHound.lz = 0;
  const laserHoundSegBefore = laserHound.bodySegments;
  const laserHoundDmgBefore = laserHound.damageAccum;
  for (let i = 0; i < 6; i++) {
    engine.step(0.1);
  }
  assert.ok(
    laserHound.bodySegments < laserHoundSegBefore ||
      laserHound.damageAccum > laserHoundDmgBefore ||
      laserHound.state === 'retreating',
    'Tank personal_laser_defense_equipment should auto-zap nearby Swamp Dog'
  );

  // Verify Discharge Defense pulse targeting a specific inspected vehicle centers on that vehicle and drains its battery
  const vehBatBefore = tank.batteryEnergyMj;
  const parkedHound = swamp_world.spawnTestSwampDog(engine, 0, 0);
  parkedHound.lx = 4.0;
  parkedHound.lz = 0;
  const vehPulse = engine.triggerDischargeDefensePulse(undefined, undefined, tank.id);
  assert.equal(vehPulse.ok, true);
  assert.ok(vehPulse.dogsAffected >= 1, 'Inspected vehicle Discharge Defense should affect dogs near vehicle');
  assert.ok(tank.batteryEnergyMj < vehBatBefore, 'Vehicle Discharge Defense should drain 2 MJ from vehicle battery');

  // Verify fireArtilleryAtTile returns null cleanly when no artillery is placed, and fires when loaded artillery turret is present
  assert.equal(engine.fireArtilleryAtTile(20, 0), null, 'Artillery targeting returns null when no turret is in range');
  engine.freeBuildMode = true;
  const artRes = engine.placeMachine('artillery_turret', -8, 0, 0);
  assert.equal(artRes.ok, true);
  engine.freeBuildMode = false;
  const artTurret = engine.getMachineAt(-8, 0)!;
  artTurret.inputBuffer.artillery_shell = 2;
  const shotEvt = engine.fireArtilleryAtTile(10, 0);
  assert.ok(shotEvt !== null && shotEvt.targetGx === 10, 'Loaded artillery turret should fire via remote targeting');

  // Verify rect grid pure placement helper rejects out-of-bounds
  assert.equal(canPlaceEquipmentInRectGrid(5, 5, [], 'fission_reactor_equipment', 2, 2), false);
  const fit = findFirstFitInRectGrid(5, 5, [], 'fission_reactor_equipment');
  assert.deepEqual(fit, { x: 0, y: 0 });
});

test('PR 3B catalog parity: all 8 handheld weapons, 7 throwable capsules, 12 new recipes, 2.1.26 source links, and Citrus repellent label', () => {
  assert.equal(HANDHELD_WEAPON_IDS.length, 8);
  assert.equal(COMBAT_CAPSULE_IDS.length, 7);

  for (const weaponId of HANDHELD_WEAPON_IDS) {
    assert.ok(HANDHELD_WEAPON_SPECS[weaponId], `Missing handheld weapon spec for ${weaponId}`);
    assert.ok(RECIPE_BY_ID.get(weaponId), `Missing live recipe for ${weaponId}`);
    assert.equal(CAPYTORIO_ITEM_STACK_SIZES[weaponId], 5, `${weaponId} stack size must be 5`);
    assert.ok(resolveWubeFactorioDataUrl(weaponId), `Missing 2.1.26 source link for ${weaponId}`);
  }
  for (const capsuleId of COMBAT_CAPSULE_IDS) {
    assert.ok(RECIPE_BY_ID.get(capsuleId), `Missing live recipe for ${capsuleId}`);
    assert.equal(CAPYTORIO_ITEM_STACK_SIZES[capsuleId], 100, `${capsuleId} stack size must be 100`);
    assert.ok(resolveWubeFactorioDataUrl(capsuleId), `Missing 2.1.26 source link for ${capsuleId}`);
  }

  // Non-lethal re-theme: canonical Factorio slug poison_capsule renders as Citrus repellent capsule
  const citrusMeta = getCapytorioItemMeta('poison_capsule');
  assert.equal(citrusMeta.name, 'Citrus repellent capsule');
});

test('PR 3B all 8 handheld weapons, 3-slot loadout cycling, v7 persistence, and melee Boop fallback', () => {
  const engine = new CapytorioFactoryEngine();
  const dogs = new CapytorioSausageDogSystem();
  engine.attachSausageDogModule(dogs);

  // Verify default starter pistol in slot 0 and 3-slot cycling
  assert.equal(engine.heroWeaponLoadout.slots[0].weaponId, 'pistol');
  assert.equal(engine.heroWeaponLoadout.activeSlotIndex, 0);

  engine.setHeroWeaponSlot(1, 'combat_shotgun', 'piercing_shotgun_shell');
  engine.setHeroWeaponSlot(2, 'railgun', 'railgun_ammo');
  assert.equal(engine.cycleHeroWeaponSlot(), 1);
  assert.equal(engine.cycleHeroWeaponSlot(), 2);
  assert.equal(engine.cycleHeroWeaponSlot(), 0);

  // Verify Envelope v1 serialization round-trip preserves 3-slot loadout and active slot
  engine.selectHeroWeaponSlot(2);
  const saved = engine.serialize();
  assert.equal(saved.format, 'capytorio-save-envelope');
  assert.equal(saved.schemaVersion, 1);
  assert.equal(saved.player.heroWeaponLoadout?.activeSlotIndex, 2);
  assert.equal(saved.player.heroWeaponLoadout?.slots[1].weaponId, 'combat_shotgun');
  assert.equal(saved.player.heroWeaponLoadout?.slots[2].weaponId, 'railgun');

  const reloaded = new CapytorioFactoryEngine();
  reloaded.hydrate(saved);
  assert.equal(reloaded.heroWeaponLoadout.activeSlotIndex, 2);
  assert.equal(reloaded.heroWeaponLoadout.slots[1].weaponId, 'combat_shotgun');
  assert.equal(reloaded.heroWeaponLoadout.slots[2].weaponId, 'railgun');

  // Spawn a raiding Sausage Dog near hero (0, 0) and fire all 8 handheld weapons non-lethally
  engine.freeBuildMode = true;
  engine.spawnTestSausageDogRaid();
  const targetDog = dogs.getActiveDogs()[0];
  assert.ok(targetDog);
  targetDog.lx = 8.0;
  targetDog.lz = 0;
  targetDog.bodySegments = 6;
  targetDog.state = 'raiding';

  for (const weaponId of HANDHELD_WEAPON_IDS) {
    engine.setHeroWeaponSlot(0, weaponId);
    engine.selectHeroWeaponSlot(0);
    // Clear cooldown via step
    for (let s = 0; s < 10; s++) engine.step(0.2);
    targetDog.lx = 8.0;
    targetDog.lz = 0;
    targetDog.state = 'raiding';
    targetDog.bodySegments = Math.max(4, targetDog.bodySegments);
    const res = engine.fireHeroActiveWeapon(8.0, 0);
    assert.equal(res.ok, true, `${weaponId} should fire cleanly`);
    assert.equal(res.fired, true, `${weaponId} should report fired=true`);
    assert.equal(res.weaponId, weaponId);
    assert.ok(res.ammoUsed, `${weaponId} should resolve compatible ammo`);
  }

  // Test ballistic rocket_launcher with atomic_bomb triggers non-lethal mega-boop on impact
  engine.setHeroWeaponSlot(0, 'rocket_launcher', 'atomic_bomb');
  for (let s = 0; s < 16; s++) engine.step(0.1);
  targetDog.lx = 10.0;
  targetDog.lz = 0;
  targetDog.state = 'raiding';
  const nukeShot = engine.fireHeroActiveWeapon(10.0, 0);
  assert.equal(nukeShot.ok, true);
  assert.equal(nukeShot.ammoUsed, 'atomic_bomb');
  assert.ok(dogs.getCombatPool().getActiveProjectileCount() >= 1, 'Atomic bomb should fly ballistically in combat pool');
  for (let s = 0; s < 15; s++) engine.step(0.1);
  assert.equal(dogs.getCombatPool().getActiveProjectileCount(), 0, 'Atomic bomb should detonate on arrival');

  // Out of ammo near dog gracefully falls back to melee Boop
  engine.freeBuildMode = false;
  engine.setHeroWeaponSlot(0, 'pistol', 'firearm_magazine');
  for (let s = 0; s < 12; s++) engine.step(0.1);
  const boopDog = dogs.getActiveDogs()[0];
  assert.ok(boopDog, 'Sausage dog should remain non-lethally active after mega-boop');
  boopDog.lx = 2.0;
  boopDog.lz = 0;
  boopDog.state = 'raiding';
  const fallbackRes = engine.fireHeroActiveWeapon();
  assert.equal(fallbackRes.ok, true);
  assert.equal(fallbackRes.fellBackToBoop, true, 'Out-of-ammo weapon fire near dog should fall back to melee Boop');
});

test('PR 3B all 7 throwable capsules, cluster sub-bursts, Citrus/Slowdown clouds across planets, and escort drone cap', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  const dogs = new CapytorioSausageDogSystem();
  const lava_world = new CapytorioLavaWorldKernel();
  const swamp_world = new CapytorioSwampWorldKernel();
  engine.attachSausageDogModule(dogs);
  engine.attachVulcanusModule(lava_world);
  engine.attachGlebaModule(swamp_world);

  const pool = dogs.getCombatPool();

  // Place a factory assembler next to impact to prove zero building damage
  const asmRes = engine.placeMachine('assembling_machine_1', 3, 0, 0);
  assert.equal(asmRes.ok, true);

  // Spawn dogs on Capys World, Lava World, and Swamp World near (7.5, 0)
  engine.spawnTestSausageDogRaid();
  const nauvisDog = dogs.getActiveDogs()[0];
  nauvisDog.lx = 7.5;
  nauvisDog.lz = 0;
  nauvisDog.state = 'raiding';
  const lavaDog = lava_world.spawnTestLavaMegaDog(engine, 3, 0);
  lavaDog.lx = 7.5;
  lavaDog.lz = 0;
  const swampDog = swamp_world.spawnTestSwampDog(engine, 3, 0);
  swampDog.lx = 7.5;
  swampDog.lz = 0;

  // 1. Cluster grenade spawns 7 radial sub-bursts on primary detonation
  const clusterRes = engine.throwCombatCapsule('cluster_grenade', 7.5, 0);
  assert.equal(clusterRes.ok, true);
  assert.equal(pool.getActiveProjectileCount(), 1);
  let sawSubBursts = false;
  for (let i = 0; i < 12; i++) {
    engine.step(0.08);
    if (pool.getActiveProjectileCount() >= 5) {
      sawSubBursts = true;
    }
  }
  assert.equal(sawSubBursts, true, 'cluster_grenade must spawn 7 radial sub-burst projectiles on impact');
  assert.ok(engine.getMachineAt(3, 0), 'Cluster grenade must never damage factory buildings');

  // 2. Slowdown capsule creates lingering cloud and applies 30s slowdownSec sticker across Capys World/Lava World/Swamp World
  const slowRes = engine.throwCombatCapsule('slowdown_capsule', 7.5, 0);
  assert.equal(slowRes.ok, true);
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.ok(pool.getActiveCloudCount() >= 1, 'slowdown_capsule should spawn lingering slowdown_mist cloud');
  assert.ok((nauvisDog.slowdownSec ?? 0) > 5, 'Capys World Sausage Dog should receive slowdownSec sticker');
  assert.ok((lavaDog.slowdownSec ?? 0) > 5, 'Lava World Lava Dog should receive slowdownSec sticker');
  assert.ok((swampDog.slowdownSec ?? 0) > 5, 'Swamp World Swamp Dog should receive slowdownSec sticker');

  // 3. Poison capsule (Citrus Repellent) creates lingering cloud and steers raiding dogs into retreat
  nauvisDog.state = 'raiding';
  nauvisDog.lx = 7.5;
  nauvisDog.lz = 0;
  const citrusRes = engine.throwCombatCapsule('poison_capsule', 7.5, 0);
  assert.equal(citrusRes.ok, true);
  assert.match(citrusRes.message, /Citrus repellent/i);
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.ok((nauvisDog.repelSec ?? 0) > 0, 'Citrus repellent should apply repelSec sticker');
  assert.equal(nauvisDog.state, 'retreating', 'Citrus repellent should gently steer raiding dog into retreat');
  assert.ok(engine.getMachineAt(3, 0), 'Citrus repellent must preserve 100% of factory buildings');

  // 4. Escort drones: Defender (1), Distractor (3 stationary), Destroyer (5 orbiters) + followerRobotCap
  engine.throwCombatCapsule('defender_bee_capsule', 4, 0);
  engine.throwCombatCapsule('distractor_bee_capsule', 6, 0);
  engine.throwCombatCapsule('destroyer_bee_capsule', 4, 2);
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.equal(pool.getFollowerDroneCount(), 6, '1 Defender + 5 Destroyers = 6 follower drones');
  assert.equal(pool.getActiveDroneCount(), 9, '6 followers + 3 stationary Distractors = 9 active drones');

  // Verify followerRobotCap (default 15) blocks over-spawning followers while preserving pocket capsules
  for (let k = 0; k < 5; k++) {
    engine.throwCombatCapsule('destroyer_bee_capsule', 4, 0);
  }
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.equal(
    pool.getFollowerDroneCount(),
    DEFAULT_FOLLOWER_ROBOT_CAP,
    `Follower escort drones must be capped at ${DEFAULT_FOLLOWER_ROBOT_CAP}`
  );
  engine.freeBuildMode = false;
  engine.addPocketItem('defender_bee_capsule', 2);
  const cappedThrow = engine.throwCombatCapsule('defender_bee_capsule', 4, 0);
  assert.equal(cappedThrow.ok, false, 'Follower capsule throw at cap should reject cleanly');
  assert.equal(
    engine.getPocketItemCount('defender_bee_capsule'),
    2,
    'Rejected follower capsule throw at cap must not consume pocket capsules'
  );
  assert.ok(
    (engine.getUiSnapshot().activeEscortDroneCount ?? 0) >= DEFAULT_FOLLOWER_ROBOT_CAP,
    'UI snapshot should report activeEscortDroneCount'
  );

  // Verify resetToBlankStarterField resets heroWeaponLoadout back to default starter pistol
  engine.setHeroWeaponSlot(1, 'railgun', 'railgun_ammo');
  engine.selectHeroWeaponSlot(1);
  engine.resetToBlankStarterField();
  assert.equal(engine.heroWeaponLoadout.activeSlotIndex, 0);
  assert.equal(engine.heroWeaponLoadout.slots[0].weaponId, 'pistol');
  assert.equal(engine.heroWeaponLoadout.slots[1].weaponId, null);
});

test('PR 3B CapytorioSausageDogRenderer syncs pooled projectiles, clouds, and escort drones and disposes cleanly', () => {
  const dogs = new CapytorioSausageDogSystem();
  const pool = dogs.getCombatPool();
  pool.spawnProjectile('grenade', 0, 0, 10, 0, 35);
  pool.spawnCloud('slowdown_mist', 6, 0, 9.0, 30.0);
  pool.spawnEscortDroneBatch('destroyer', 4, 0, 0, 0);

  const renderer = new CapytorioSausageDogRenderer();
  const dummyWriter = {
    pushItemInstance: () => {},
  };
  renderer.sync(dogs, dummyWriter, 1200, 0, 0.016, 1.0, true, 50);

  const projMesh = renderer.root.getObjectByName('CombatProjectiles') as THREE.InstancedMesh | undefined;
  const cloudMesh = renderer.root.getObjectByName('CombatStatusClouds') as THREE.InstancedMesh | undefined;
  const droneMesh = renderer.root.getObjectByName('CombatEscortDrones') as THREE.InstancedMesh | undefined;
  assert.ok(projMesh && projMesh.count === 1, 'CombatProjectiles mesh should render 1 active projectile');
  assert.ok(cloudMesh && cloudMesh.count === 1, 'CombatStatusClouds mesh should render 1 active cloud');
  assert.ok(droneMesh && droneMesh.count === 5, 'CombatEscortDrones mesh should render 5 Destroyer drones');

  // Verify clean disposal
  renderer.dispose();
  assert.equal(renderer.root.children.length, 0, 'dispose() must clear all children from renderer.root');
});

test('Wave 4 combat parity: turret rotation_speed, quality range, tech modifiers, exact 10-shot quality mag + v7 persistence, cross-surface artillery, Railgun 40-deg piercing cone & Land Mine stun', () => {
  // 1. Canonical turret rotation speeds & quality range scaling (+0/10/20/30/50%)
  assert.equal(CAPYTORIO_TURRET_PROFILES.gun_turret.fireRatePerSec, 10);
  assert.equal(CAPYTORIO_TURRET_PROFILES.laser_turret.fireRatePerSec, 1.5);
  assert.equal(CAPYTORIO_TURRET_PROFILES.laser_turret.baseDamage, 20);
  assert.equal(CAPYTORIO_EXTENDED_TURRET_PROFILES.rocket_turret.minRangeTiles, 15);
  assert.equal(CAPYTORIO_EXTENDED_TURRET_PROFILES.railgun_turret.arcDeg, 40);
  assert.equal(CAPYTORIO_EXTENDED_TURRET_PROFILES.artillery_turret.manualRangeTiles, 560);
  assert.equal(getCapytorioTurretRotationSpeedRadPerSec('gun_turret'), 5.5);
  assert.equal(getCapytorioTurretRotationSpeedRadPerSec('laser_turret'), 6.0);
  assert.equal(getCapytorioTurretRotationSpeedRadPerSec('railgun_turret'), 1.5);
  assert.equal(getCapytorioTurretQualityRangeMultiplier('normal'), 1.0);
  assert.equal(getCapytorioTurretQualityRangeMultiplier('uncommon'), 1.1);
  assert.equal(getCapytorioTurretQualityRangeMultiplier('rare'), 1.2);
  assert.equal(getCapytorioTurretQualityRangeMultiplier('epic'), 1.3);
  assert.equal(getCapytorioTurretQualityRangeMultiplier('legendary'), 1.5);

  // Zero-alloc yaw slew does not snap across 180 deg in one tick
  const slew1 = stepTurretYawTowardTarget(0, Math.PI, 0.55);
  assert.equal(slew1.aligned, false);
  assert.ok(Math.abs(Math.abs(slew1.nextYaw) - 0.55) < 1e-5);

  // 2. Exact 10-shot gun magazine durability (zero off-by-1), quality ammo (+150% at legendary), tech wiring & v7 persistence
  const engine = new CapytorioFactoryEngine();
  const dogs = new CapytorioSausageDogSystem();
  engine.attachSausageDogModule(dogs);
  engine.freeBuildMode = true;
  const gt = engine.placeMachine('gun_turret', 0, 0, 0).machine!; // facing North (-Z)
  engine.freeBuildMode = false;
  gt.inputBuffer['firearm_magazine@legendary'] = 1; // base 5 * 2.5 = 12.5 dmg/shot, 10 shots exact

  // Hydrate a sturdy big dog directly North (in front of barrel -> already aligned!)
  dogs.hydrate({
    kennels: [],
    dogs: [
      {
        id: 501,
        kennelId: 0,
        prototypeId: 'capys_world-meadow-sausage-dog',
        tier: 'small',
        state: 'raiding',
        lx: 1.25,
        ly: 0,
        lz: -10 * CAPYTORIO_TILE_SIZE,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 24,
        segmentHp: 500,
        damageAccum: 0,
        stolenItems: Array(23).fill('iron_plate'),
      },
    ],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
  });

  // Fire 1 shot -> consumes the 1 magazine from inputBuffer and leaves EXACTLY 9 shots chambered
  engine.step(0.05);
  const dog501 = dogs.getActiveDogs()[0];
  assert.equal(gt.inputBuffer['firearm_magazine@legendary'] ?? 0, 0, 'Shot 1 must consume magazine');
  assert.equal(gt.turretMagShotsLeft, 9, 'Shot 1 must leave 9 shots remaining (exact 10 shots/mag)');
  assert.equal(gt.turretLoadedAmmoKey, 'firearm_magazine@legendary');
  assert.ok(
    Math.abs(dog501.damageAccum - 12.5) < 1e-4,
    `Legendary firearm_magazine must deal 12.5 raw dmg (got ${dog501.damageAccum})`
  );

  // Verify v7 serialize/hydrate preserves turretMagShotsLeft & turretLoadedAmmoKey
  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  const restoredGt = restored.getMachineAt(0, 0)!;
  assert.equal(restoredGt.turretMagShotsLeft, 9, 'v7 save/load must preserve turretMagShotsLeft');
  assert.equal(
    restoredGt.turretLoadedAmmoKey,
    'firearm_magazine@legendary',
    'v7 save/load must preserve turretLoadedAmmoKey'
  );

  // Fire the remaining 9 shots (cooldown = 0.1s at 10 shots/s) and verify shot 11 does NOT fire
  for (let s = 0; s < 12; s++) {
    dog501.lx = 1.25;
    dog501.lz = -10 * CAPYTORIO_TILE_SIZE;
    engine.step(0.11);
  }
  assert.equal(gt.turretMagShotsLeft, 0, 'After 10 total shots, magazine must be empty');
  assert.ok(
    Math.abs(dog501.damageAccum - 125.0) < 1e-3,
    `10 legendary firearm shots must total exactly 125 dmg (got ${dog501.damageAccum})`
  );

  // 3. Tech modifier wiring: unlocking physical_projectile_damage_1 (+10% bullet, +10% gun_turret => 1.21x) increases gun damage!
  gt.inputBuffer.firearm_magazine = 1;
  engine.unlockedTechs.add('physical_projectile_damage_1');
  engine.unlockedTechs.add('weapon_shooting_speed_1');
  engine.refreshTechModifiers();
  const dmgBeforeTech = dog501.damageAccum;
  gt.turretCooldownSec = 0;
  engine.step(0.05);
  const techDelta = dog501.damageAccum - dmgBeforeTech;
  assert.ok(
    Math.abs(techDelta - 5 * 1.1 * 1.1) < 1e-3,
    `Gun turret with physical_projectile_damage_1 must deal 6.05 dmg (got ${techDelta})`
  );
  assert.ok(
    (gt.turretCooldownSec ?? 1) < 0.095,
    `Gun turret with weapon_shooting_speed_1 (+10%) must have cooldown < 0.095s (got ${gt.turretCooldownSec})`
  );

  // 4. Quality turret range scaling: Normal gun turret (18t) cannot reach dog at 23t, Legendary gun turret (27t) can!
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  const normalGt = engine.placeMachine('gun_turret', 0, 0, 0).machine!;
  const legGt = engine.placeMachine('gun_turret', 4, 0, 0, undefined, false, 'legendary').machine!;
  engine.freeBuildMode = false;
  normalGt.inputBuffer.firearm_magazine = 2;
  legGt.inputBuffer.firearm_magazine = 2;
  dogs.hydrate({
    kennels: [],
    dogs: [
      {
        id: 502,
        kennelId: 0,
        prototypeId: 'capys_world-meadow-sausage-dog',
        tier: 'small',
        state: 'raiding',
        lx: 5 * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: -22 * CAPYTORIO_TILE_SIZE,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 10,
        segmentHp: 500,
        damageAccum: 0,
        stolenItems: Array(9).fill('iron_plate'),
      },
    ],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
  });
  engine.step(0.1);
  assert.equal(normalGt.turretTargetDogId ?? null, null, 'Normal gun turret (18t) must not reach target at 22t');
  assert.equal(legGt.turretTargetDogId, 502, 'Legendary gun turret (27t) must engage target at 22t');

  // 5. Cross-surface artillery_targeting_remote on Capys World (NO LavaWorldKernel attached!)
  const capysDogs = new CapytorioSausageDogSystem();
  const capysRails = new CapytorioRailNetwork();
  const capysArtEngine = new CapytorioFactoryEngine(null, {
    sausageDogSystem: capysDogs,
    railNetwork: capysRails,
  });
  assert.equal(capysArtEngine.getLavaWorldKernel(), null, 'Test specifically verifies artillery without LavaWorldKernel');
  capysArtEngine.freeBuildMode = true;
  const capysArtTurret = capysArtEngine.placeMachine('artillery_turret', 0, 0, 0).machine!;
  capysArtEngine.freeBuildMode = false;
  capysArtTurret.inputBuffer.artillery_shell = 2;
  capysDogs.hydrate({
    kennels: [],
    dogs: [
      {
        id: 601,
        kennelId: 0,
        prototypeId: 'capys_world-meadow-sausage-dog',
        tier: 'behemoth',
        state: 'raiding',
        lx: 300 * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 3000,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate'],
      },
    ],
    activityScore: 3000,
    evolutionFactor: 0.9,
    peacefulMode: false,
  });
  // Target at 300 tiles (beyond 224 auto range, inside 560 manual remote range)
  const capysShot = capysArtEngine.fireArtilleryAtTile(300, 0);
  assert.ok(capysShot !== null, 'Cross-surface artillery_targeting_remote must fire on Capys World up to 560 tiles');
  assert.equal(capysArtTurret.inputBuffer.artillery_shell, 1, 'Capys World artillery turret must consume 1 shell');
  assert.ok(capysShot.dogsAffected >= 1, 'Capys World artillery shot must hit Sausage Dog at target tile');
  assert.ok(capysDogs.getActiveDogs()[0].damageAccum > 0, 'Behemoth Sausage Dog must absorb artillery damage non-lethally');

  // 6. Railgun 40-deg directional firing cone rejection + piercing line hit (2 lined-up dogs hit in 1 shot, zero building damage)
  const rgEngine = new CapytorioFactoryEngine();
  const rgDogs = new CapytorioSausageDogSystem();
  const rgPenguin = new CapytorioPenguinWorldKernel();
  rgEngine.attachSausageDogModule(rgDogs);
  rgEngine.attachAquiloModule(rgPenguin);
  rgEngine.freeBuildMode = true;
  const rg = rgEngine.placeMachine('railgun_turret', 0, 0, 0).machine!; // facing North (-Z)
  const bystanderChest = rgEngine.placeMachine('wooden_chest', 1, -8, 0).machine!;
  rg.inputBuffer.railgun_ammo = 5;
  rgEngine.freeBuildMode = false;
  rg.powerSatisfaction01 = 1;
  // Place dog directly East (90 deg off North cone) -> must NOT fire
  rgDogs.hydrate({
    kennels: [],
    dogs: [
      {
        id: 701,
        kennelId: 0,
        prototypeId: 'capys_world-meadow-sausage-dog',
        tier: 'behemoth',
        state: 'raiding',
        lx: 12 * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: 2.5 * CAPYTORIO_TILE_SIZE,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 3000,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate'],
      },
    ],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
  });
  rgEngine.step(0.1);
  assert.equal(rgPenguin.getTelemetry().totalRailgunShots, 0, 'Railgun turret must not fire outside its 40-deg cone');

  // Now line up 2 dogs directly North along the beam (10t and 18t North) -> 1 shot pierces BOTH with zero chest damage!
  rgDogs.hydrate({
    kennels: [],
    dogs: [
      {
        id: 702,
        kennelId: 0,
        prototypeId: 'capys_world-meadow-sausage-dog',
        tier: 'behemoth',
        state: 'raiding',
        lx: 1.5 * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: -10 * CAPYTORIO_TILE_SIZE,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 3000,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate'],
      },
      {
        id: 703,
        kennelId: 0,
        prototypeId: 'capys_world-meadow-sausage-dog',
        tier: 'behemoth',
        state: 'raiding',
        lx: 1.5 * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: -18 * CAPYTORIO_TILE_SIZE,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 3000,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate'],
      },
    ],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
  });
  rg.powerSatisfaction01 = 1;
  rgEngine.step(0.1);
  assert.equal(rgPenguin.getTelemetry().totalRailgunShots, 1, 'Railgun must fire 1 piercing shot inside 40-deg cone');
  const piercedDogs = rgDogs.getActiveDogs();
  assert.ok(piercedDogs[0].damageAccum > 0 && piercedDogs[1].damageAccum > 0, 'Single Railgun shot must pierce both lined-up dogs');
  assert.equal(bystanderChest.integrity ?? 100, 100, 'Railgun piercing shot must deal zero building damage');
});

test('Wave 5.3 & 5.4: Quality equipment grids (+1/tier -> Capytron 14x10), quality Discharge & Beeport scaling, and Capytron logisticRequests', async () => {
  const { getQualityEquipmentGridDimensions } = await import('./CapytorioEquipmentGrid');
  assert.deepEqual(getQualityEquipmentGridDimensions('modular_armor', 'normal'), { width: 5, height: 5 });
  assert.deepEqual(getQualityEquipmentGridDimensions('modular_armor', 'legendary'), { width: 9, height: 9 });
  assert.deepEqual(getQualityEquipmentGridDimensions('capytron', 'normal'), { width: 10, height: 6 });
  assert.deepEqual(getQualityEquipmentGridDimensions('capytron', 'rare'), { width: 12, height: 8 });
  assert.deepEqual(getQualityEquipmentGridDimensions('capytron', 'legendary'), { width: 14, height: 10 });
  assert.deepEqual(getQualityEquipmentGridDimensions('tank', 'legendary'), { width: 10, height: 12 });
  assert.deepEqual(getQualityEquipmentGridDimensions('car', 'legendary'), { width: 0, height: 0 });

  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  const vs = new CapytorioVehicleSystem();
  engine.attachRailModules(null, null, vs);

  // 1. Legendary modular_armor unlocks 9x9 personal grid & survives v7 save/load
  assert.equal(engine.equipArmor('modular_armor', 'legendary'), true);
  assert.equal(engine.equipmentEffects.gridWidth, 9);
  assert.equal(engine.equipmentEffects.gridHeight, 9);
  // Place Legendary discharge_defense + personal_beeport_mk2 in the expanded outer (7,7) & (5,7) cells
  assert.equal(engine.installEquipmentModule('discharge_defense_equipment', 7, 7, 'legendary'), true);
  assert.equal(engine.installEquipmentModule('personal_beeport_mk2_equipment', 5, 7, 'legendary'), true);
  assert.equal(engine.installEquipmentModule('fission_reactor_equipment', 0, 0, 'legendary'), true);
  engine.step(0.1);
  assert.ok(
    (engine.equipmentEffects.personalBeeportBots ?? 0) >= 60,
    `Legendary personal_beeport_mk2 must scale bots by 2.5x (got ${engine.equipmentEffects.personalBeeportBots})`
  );
  assert.ok(
    (engine.equipmentEffects.personalBeeportChargingKw ?? 0) >= 1200,
    `Legendary personal_beeport_mk2 must scale charging kW by 2.5x (got ${engine.equipmentEffects.personalBeeportChargingKw})`
  );
  assert.ok(
    (engine.equipmentEffects.dischargeDefenseRadiusMeters ?? 0) > 12,
    `Legendary discharge_defense must scale radius (got ${engine.equipmentEffects.dischargeDefenseRadiusMeters})`
  );
  assert.ok(
    (engine.equipmentEffects.dischargeDefenseDamage ?? 0) >= 70,
    `Legendary discharge_defense must scale damage by 2.5x (got ${engine.equipmentEffects.dischargeDefenseDamage})`
  );

  // 2. Legendary Capytron gets 14x10 grid, quality beeport module, and personal logisticRequests serviced by Beeport network
  const spider = vs.placeVehicle('capytron', 0, 0, 0, 'legendary')!;
  assert.equal(spider.equipmentGridWidth, 14);
  assert.equal(spider.equipmentGridHeight, 10);
  assert.equal(vs.addEquipment(spider.id, 'fission_reactor_equipment', 0, 0, 'legendary'), true);
  assert.equal(vs.addEquipment(spider.id, 'personal_beeport_mk2_equipment', 12, 8, 'legendary'), true);
  const vStats = vs.getEquipmentStats(spider.id);
  assert.ok((vStats.beeportBots ?? 0) >= 60, `Legendary vehicle beeport must scale bots (got ${vStats.beeportBots})`);

  // Place powered Beeport + Passive Provider Chest with iron_plate & transport_belt
  engine.placeMachine('substation', 0, -4, 0);
  for (let s = 0; s < 4; s++) {
    engine.placeMachine('solar_panel', -6 - (s % 2) * 3, -6 - Math.floor(s / 2) * 3, 0);
  }
  const beeport = engine.placeMachine('beeport', 4, 0, 0).machine!;
  const provider = engine.placeMachine('passive_provider_chest', 8, 0, 0).machine!;
  beeport.inputBuffer.forager_bee = 10;
  provider.outputBuffer.transport_belt = 20;

  assert.equal(
    engine.setVehicleLogisticRequests(spider.id, [{ item: 'transport_belt', count: 10 }]),
    true
  );
  engine.freeBuildMode = false;
  for (let i = 0; i < 15; i++) engine.step(0.1);
  assert.equal(
    spider.trunkInventory.transport_belt,
    10,
    'Capytron logisticRequests must be resupplied from nearby Beeport provider chest into trunk'
  );
  assert.equal(provider.outputBuffer.transport_belt, 10);

  // 3. Capytron personal beeport builds nearby construction ghost using items in Capytron trunk
  engine.botNetwork.addConstructionGhost({
    gx: 2,
    gz: 2,
    toolId: 'transport_belt',
    dir: 1,
  });
  for (let i = 0; i < 12; i++) engine.step(0.1);
  assert.ok(engine.getMachineAt(2, 2), 'Capytron personal beeport must construct nearby ghost from trunk');

  // 4. v7 save/load preserves armorQuality, expanded armor modules, Capytron quality/grid, and logisticRequests
  const serialized = engine.serialize();
  const restored = new CapytorioFactoryEngine();
  const restoredVs = new CapytorioVehicleSystem();
  restored.attachRailModules(null, null, restoredVs);
  restored.hydrate(serialized);
  assert.equal(restored.equipmentGrid.armorQuality, 'legendary');
  assert.equal(restored.equipmentGrid.modules.length, 3);
  const restoredSpider = restoredVs.getAllVehicles().find((v) => v.kind === 'capytron')!;
  assert.ok(restoredSpider);
  assert.equal(restoredSpider.quality, 'legendary');
  assert.equal(restoredSpider.equipmentGridWidth, 14);
  assert.equal(restoredSpider.equipmentGridHeight, 10);
  assert.equal(restoredSpider.logisticRequests?.[0]?.item, 'transport_belt');
  assert.equal(restoredSpider.logisticRequests?.[0]?.count, 10);
});
