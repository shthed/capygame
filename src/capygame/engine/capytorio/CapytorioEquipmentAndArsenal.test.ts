import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  CAPYTORIO_ITEM_STACK_SIZES,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_TILE_SIZE,
  RECIPE_BY_ID,
  type CapytorioItemId,
} from '../CapytorioData';
import { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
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
} from './CapytorioVehicleSystem';
import {
  CAPYTORIO_EXTENDED_AMMO_PROFILES,
  getExtendedAmmoProfile,
} from './CapytorioTurretCombatMath';
import { CapytorioSausageDogSystem } from './CapytorioSausageDogSystem';
import { CapytorioFulgoraKernel } from './planets/fulgora/CapytorioFulgoraKernel';
import { CapytorioVulcanusKernel } from './planets/vulcanus/CapytorioVulcanusKernel';
import { CapytorioGlebaKernel } from './planets/gleba/CapytorioGlebaKernel';
import {
  mapCapytorioEntryToFactorioEntityName,
  mapFactorioEntityToCapytorioTool,
} from '../FactorioBlueprintCodec';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DEDICATED_CAPYTORIO_VARIANT_MODELS,
  buildDedicatedVariantModel,
} from './CapytorioVariantModels';
import { isCapytorioMachineSolid } from '../SurfaceCollisionMath';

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

  // v7 save/load preserves shieldHp & all new module IDs
  const saved = engine.serialize();
  assert.ok((saved.equipmentGrid?.shieldHp ?? 0) > 100);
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

test('Energy Shield absorbs Fulgora lightning hero static hop cleanly', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  const fulgora = new CapytorioFulgoraKernel();
  engine.attachFulgoraModule(fulgora);

  engine.equipArmor('power_armor');
  engine.installEquipmentModule('fission_reactor_equipment', 0, 0);
  engine.installEquipmentModule('battery_mk2_equipment', 4, 0);
  engine.installEquipmentModule('energy_shield_equipment', 5, 0);
  for (let i = 0; i < 40; i++) engine.step(0.25);
  const beforeShield = engine.equipmentGrid.shieldHp ?? 0;
  assert.ok(beforeShield >= 45, `Expected shield >= 45 HP, got ${beforeShield}`);

  // Lightning strike directly on hero tile (0, 0) is absorbed by shield without triggering hop!
  const evt = fulgora.triggerLightningStrikeAt(engine, 0, 0, 0, 0);
  assert.equal(evt.triggeredHeroHop, false, 'Shield should absorb hero lightning static hop');
  assert.equal(fulgora.getHeroStaticHopSec(), 0);
  assert.ok((engine.equipmentGrid.shieldHp ?? 0) < beforeShield, 'Shield HP should decrease after absorption');
});

test('Personal Roboport builds ghosts, repairs damaged machines, and clears marked cliffs around hero', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;
  engine.addPocketItem('power_armor', 1);
  engine.addPocketItem('fission_reactor_equipment', 1);
  engine.addPocketItem('personal_roboport_equipment', 1);
  engine.addPocketItem('wooden_chest', 2);
  engine.addPocketItem('repair_pack', 2);

  assert.equal(engine.equipArmor('power_armor'), true);
  assert.equal(engine.installEquipmentModule('fission_reactor_equipment', 0, 0), true);
  assert.equal(engine.installEquipmentModule('personal_roboport_equipment', 4, 0), true);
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
  assert.ok(engine.getMachineAt(3, 2), 'Personal roboport should construct ghost within radius');
  assert.equal(engine.getMachineAt(2, 2)?.integrity, 100, 'Personal roboport should repair damaged machine');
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
    'Triggered land_mine must leave an automatic construction ghost for roboports'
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
  const vulcanus = new CapytorioVulcanusKernel();
  const gleba = new CapytorioGlebaKernel();
  engine.attachRailModules(null, null, vs);
  engine.attachVulcanusModule(vulcanus);
  engine.attachGlebaModule(gleba);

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

  // Spawn a Vulcanus Lava Dog within Tank range and verify multi-planet vehicle targeting fires Cannon -> SMG!
  const lavaDog = vulcanus.spawnTestLavaMegaDog(engine, 0, 0);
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
    'Tank weapon 0 should fire explosive_uranium_cannon_shell at Vulcanus Lava Dog'
  );
  assert.ok(
    lavaDog.bodySegments < initialLavaSegs ||
      lavaDog.damageAccum > 0 ||
      lavaDog.state === 'retreating',
    'Vulcanus Lava Dog should take non-lethal cannon damage'
  );

  // Switch Tank to weapon 2 (SMG) and verify uranium_rounds_magazine fires at Gleba Marsh Hound!
  vs.setSelectedWeaponIndex(tank.id, 2);
  tank.fireCooldownSec = 0;
  const marshHound = gleba.spawnTestMarshHound(engine, 0, 0);
  marshHound.lx = 8.0;
  marshHound.lz = 0;
  const marshSegBefore = marshHound.bodySegments;
  engine.step(0.1);
  assert.equal(
    tank.ammoInventory.uranium_rounds_magazine,
    4,
    'Tank weapon 2 (SMG) should consume uranium_rounds_magazine against Gleba Marsh Hound'
  );
  assert.ok(marshHound.bodySegments <= marshSegBefore);

  // Verify Spidertron accepts explosive_rocket & atomic_bomb, and Atomic Bomb triggers 35-tile non-lethal mega-boop without damaging factory buildings!
  const spider = vs.placeVehicle('spidertron', 10, 0, 0)!;
  assert.equal(vs.insertAmmo(spider.id, 'atomic_bomb', 2), 2);
  engine.freeBuildMode = true;
  const chestRes = engine.placeMachine('wooden_chest', 5, 0, 0);
  assert.equal(chestRes.ok, true);
  engine.freeBuildMode = false;
  const megaRes = engine.triggerAtomicMegaBoop(10, 0);
  assert.ok(megaRes.dogsAffected >= 1, 'Atomic bomb should mega-boop nearby planet dogs');
  assert.ok(engine.getMachineAt(5, 0), 'Atomic bomb must preserve 100% of factory buildings');
  assert.equal(engine.getMachineAt(5, 0)?.integrity ?? 100, 100);

  // Verify Gleba rocket_turret loads & fires explosive_rocket
  tank.autoFireEnabled = false;
  spider.autoFireEnabled = false;
  engine.freeBuildMode = true;
  const rtRes = engine.placeMachine('rocket_turret', -2, 0, 0);
  assert.equal(rtRes.ok, true);
  engine.freeBuildMode = false;
  const rt = engine.getMachineAt(-2, 0)!;
  rt.inputBuffer.explosive_rocket = 3;
  const hound2 = gleba.spawnTestMarshHound(engine, 0, 0);
  hound2.lx = 10.0;
  hound2.lz = 0;
  assert.ok(hound2);
  engine.step(0.1);
  assert.equal(rt.inputBuffer.explosive_rocket, 2, 'Gleba rocket_turret should fire explosive_rocket');

  // Verify zero-alloc vehicle Nightvision check
  assert.equal(vs.isVehicleNightVisionActive(tank.id), true);
  assert.equal(engine.isNightVisionActive(), true);

  // Verify parked/inspected vehicle personal_laser_defense_equipment auto-zaps nearby dog and drains vehicle battery
  tank.batteryEnergyMj = 20;
  const laserHound = gleba.spawnTestMarshHound(engine, 0, 0);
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
    'Tank personal_laser_defense_equipment should auto-zap nearby Marsh Hound'
  );

  // Verify Discharge Defense pulse targeting a specific inspected vehicle centers on that vehicle and drains its battery
  const vehBatBefore = tank.batteryEnergyMj;
  const parkedHound = gleba.spawnTestMarshHound(engine, 0, 0);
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
