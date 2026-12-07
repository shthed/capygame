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
  getExtendedAmmoProfile,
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

  // Place a Land Mine at (6, 0) -> world (15, 0), move dog onto it, step, and verify trigger + ghost rebuild!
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
  assert.equal(engine.getMachineAt(6, 0), undefined, 'Triggered land_mine should be consumed');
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

  // Verify Swamp World rocket_turret loads & fires explosive_rocket
  tank.autoFireEnabled = false;
  spider.autoFireEnabled = false;
  engine.freeBuildMode = true;
  const rtRes = engine.placeMachine('rocket_turret', -2, 0, 0);
  assert.equal(rtRes.ok, true);
  engine.freeBuildMode = false;
  const rt = engine.getMachineAt(-2, 0)!;
  rt.inputBuffer.explosive_rocket = 3;
  const hound2 = swamp_world.spawnTestSwampDog(engine, 0, 0);
  hound2.lx = 10.0;
  hound2.lz = 0;
  assert.ok(hound2);
  engine.step(0.1);
  assert.equal(rt.inputBuffer.explosive_rocket, 2, 'Swamp World rocket_turret should fire explosive_rocket');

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

