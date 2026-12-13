import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  CapytorioFactoryEngine,
  MAX_CAPYTORIO_SPILLED_ITEMS,
} from '../sim/CapytorioFactoryEngine';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../core/CapytorioData';
import { sampleCapytorioTreeAt } from '../mapgen/CapytorioTerrainGen';
import { computeFallenTreeMidpoint } from './CapytorioFallenTreeSystem';
import {
  CapytorioSausageDogSystem,
  SAUSAGE_DOG_BODY_RADIUS_M,
  SAUSAGE_DOG_CLIMB_OVER_DOG_Y,
  SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y,
  SAUSAGE_DOG_HEAD_LINK_M,
  SAUSAGE_DOG_HEAD_RADIUS_M,
  SAUSAGE_DOG_KENNEL_CORNER_R,
  SAUSAGE_DOG_KENNEL_HALF_D,
  SAUSAGE_DOG_KENNEL_HALF_W,
  SAUSAGE_DOG_KENNEL_SCALE,
  SAUSAGE_DOG_MAX_BEND_RAD,
  SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M,
  SAUSAGE_DOG_SEG_SPACING_M,
  SAUSAGE_DOG_TAIL_LINK_M,
  SAUSAGE_DOG_VISUAL_SCALE,
  computeSausageDogSpineNodeCount,
  kennelCenterLocal,
} from './CapytorioSausageDogSystem';
import type { CapytorioSharedItemPoolWriter } from './CapytorioDogContracts';
import {
  HERO_COLLISION_RADIUS,
  SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M,
  createCirclePushScratch,
  resolveCircleObbPush,
} from '../../engine/SurfaceCollisionMath';
import {
  CapytorioSausageDogRenderer,
  SAUSAGE_DOG_BODY_CENTER_Y,
  SAUSAGE_DOG_BODY_TUBE_RADIUS,
  SAUSAGE_DOG_LEG_HIP_X,
  SAUSAGE_DOG_MILLIPEDE_PHASE_STEP,
  SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS,
  SAUSAGE_DOG_TUBE_RING_VERTS,
  SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN,
  buildSausageDogTubeIndices,
  computeSausageDogSegmentLegPhase,
  evaluateSausageBodyBobY,
} from './CapytorioSausageDogRenderer';
import { ProgressionService } from '../../services/ProgressionService';
import { DEFAULT_CAPY_SETTINGS } from '../../types';
import {
  CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE,
  computeEvolutionFactor,
  computeEvolutionTier,
  computeFactorioAppliedDamage,
  evaluateFlamethrowerConeHit,
  evaluateGateShouldOpen,
  getFlamethrowerFluidMultiplier,
} from './CapytorioTurretCombatMath';
import { createCapytorioMapPreset } from '../core/CapytorioMapExchangeCodec';
import { computeSplitterPortsInto } from '../core/CapytorioLogisticsMath';
import { CapytorioStarterTutorialRunner } from '../tutorial/CapytorioStarterTutorialRunner';
import { CapytorioCoalPowerTutorialRunner } from '../tutorial/CapytorioCoalPowerTutorialRunner';

function createEngineWithDogs(): {
  engine: CapytorioFactoryEngine;
  dogSystem: CapytorioSausageDogSystem;
} {
  const dogSystem = new CapytorioSausageDogSystem();
  const engine = new CapytorioFactoryEngine(null, { sausageDogSystem: dogSystem });
  engine.resetToBlankStarterField();
  return { engine, dogSystem };
}

function findFirstTreeTile(
  engine: CapytorioFactoryEngine,
  minRadius: number = 3,
  maxRadius: number = 60
): { gx: number; gz: number } {
  for (let r = minRadius; r <= maxRadius; r++) {
    for (let gx = -r; gx <= r; gx++) {
      for (let gz = -r; gz <= r; gz++) {
        if (Math.abs(gx) !== r && Math.abs(gz) !== r) continue;
        if (engine.hasTreeAt(gx, gz) && sampleCapytorioTreeAt(gx, gz)) {
          return { gx, gz };
        }
      }
    }
  }
  throw new Error('No tree tile found in search window');
}

test('Chopped trees persist as rolling tree objects, roll across the meadow, and drop collectible Fresh oranges', () => {
  const { engine } = createEngineWithDogs();
  engine.peacefulSausageDogs = true; // Isolate tree rolling + orange collection first

  const tree = findFirstTreeTile(engine);
  const chopperX = (tree.gx - 2) * CAPYTORIO_TILE_SIZE;
  const chopperZ = tree.gz * CAPYTORIO_TILE_SIZE;

  const mined = engine.handMineAt(tree.gx, tree.gz, 2, chopperX, chopperZ);
  assert.equal(mined, 'wood');
  assert.equal(engine.hasTreeAt(tree.gx, tree.gz), false, 'Standing tile is freed for building');
  assert.equal(engine.fallenTrees.length, 1, 'Tree object must NOT be destroyed when chopped');
  assert.equal(engine.getPocketItemCount('wood'), 3);

  const felled = engine.fallenTrees[0];
  const startLx = felled.lx;
  const startLz = felled.lz;
  const initialOrangeDrops = engine.getFallenOrangeCount();
  assert.ok(initialOrangeDrops >= 1, 'Immediate chop shake drops at least 1 collectible orange');

  let impactCount = 0;
  for (let i = 0; i < 160; i++) {
    engine.step(0.05, {
      onTreeGroundImpact: () => {
        impactCount++;
      },
    });
  }

  assert.equal(engine.fallenTrees.length, 1, 'Felled tree remains in the world after rolling and settling');
  assert.equal(felled.hasLanded, true, 'Felled tree topples all the way onto the meadow');
  assert.ok(felled.tipAngle >= Math.PI * 0.49, 'Felled tree lies flat on its side');
  assert.ok(impactCount >= 1, 'Ground impact callback fires when felled tree hits the meadow');
  assert.ok(
    Math.hypot(felled.lx - startLx, felled.lz - startLz) > 0.8,
    `Felled tree must physically roll away from its stump, moved ${Math.hypot(felled.lx - startLx, felled.lz - startLz).toFixed(2)}m`
  );
  assert.ok(
    Math.abs(felled.rollAngle) > 0.5,
    `Felled tree must rotate around its trunk axis while rolling, rollAngle=${felled.rollAngle.toFixed(2)}`
  );

  // Rolling and ground impact drop additional oranges beyond the initial chop drop
  const totalDroppedOranges = engine.getFallenOrangeCount();
  assert.ok(
    totalDroppedOranges >= 2,
    `Expected rolling tree to drop >= 2 collectible oranges, got ${totalDroppedOranges}`
  );

  // Hero nudging the resting tree wakes it up and rolls it further (shaking out any remaining oranges)
  const preNudgeLx = felled.lx;
  const preNudgeLz = felled.lz;
  const mid = { x: 0, z: 0 };
  computeFallenTreeMidpoint(felled, mid);
  const nudged = engine.nudgeFallenTreesFromHero(mid.x - 0.6, mid.z, 5.0, 0);
  assert.equal(nudged, 1, 'Walking into a fallen tree nudges it');
  assert.equal(felled.settled, false, 'Nudged tree wakes up to roll again');
  for (let i = 0; i < 40; i++) {
    engine.step(0.05);
  }
  assert.ok(
    Math.hypot(felled.lx - preNudgeLx, felled.lz - preNudgeLz) > 0.4,
    'Nudged fallen tree continues rolling across the meadow'
  );

  // Fallen oranges can be collected by walking right over them once grace period elapses
  const orangesOnGround = engine.spilledItems.filter((s) => s.item === 'orange');
  assert.ok(orangesOnGround.length >= 2);
  const targetOrange = orangesOnGround[0];
  assert.equal(engine.getPocketItemCount('orange'), 0);
  const picked = engine.collectFromNearbyChestsAndOutputs(targetOrange.lx, targetOrange.lz, 3.8, true);
  assert.ok(picked >= 1, 'Walking over a fallen orange collects it');
  assert.ok(engine.getPocketItemCount('orange') >= 1, 'Collected fallen orange enters player pocket');

  // Save/load round-trip preserves persistent fallen rolling trees
  const saved = engine.serialize();
  assert.ok(
    Array.isArray(saved.surfaces.capys_world.fallenTrees) &&
      saved.surfaces.capys_world.fallenTrees.length === 1
  );
  const restored = new CapytorioFactoryEngine(saved, {
    sausageDogSystem: new CapytorioSausageDogSystem(),
  });
  assert.equal(restored.fallenTrees.length, 1, 'Serialized fallen trees restore cleanly on reload');
  assert.ok(Math.abs(restored.fallenTrees[0].lx - felled.lx) < 0.01);
});

test('Placing a building over a resting fallen tree pushes the log aside instead of destroying it', () => {
  const { engine } = createEngineWithDogs();
  engine.peacefulSausageDogs = true;

  const tree = findFirstTreeTile(engine);
  engine.handMineAt(tree.gx, tree.gz, 2);
  for (let i = 0; i < 80; i++) engine.step(0.05);

  const felled = engine.fallenTrees[0];
  const mid = { x: 0, z: 0 };
  computeFallenTreeMidpoint(felled, mid);
  const gx = Math.round(mid.x / CAPYTORIO_TILE_SIZE);
  const gz = Math.round(mid.z / CAPYTORIO_TILE_SIZE);

  // Place a belt at the resting log's tile — log must survive and be pushed aside
  engine.addPocketItem('transport_belt', 1);
  const placed = engine.placeMachine('transport_belt', gx, gz, 1);
  if (placed.ok) {
    assert.ok(engine.fallenTrees.length >= 1, 'Fallen tree is preserved when a building is placed nearby');
    assert.equal(felled.settled, false, 'Resting fallen tree wakes and rolls away from newly placed building');
  }
});

test('Meadow Sausage Dogs are attracted to fallen oranges, elongate their PBD spine, and yield oranges on boop or turret fire', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  // Step outside safe starter radius to discover wild Kennels, and spawn active raid dogs near hero
  engine.setHeroRuntimeState(120 * CAPYTORIO_TILE_SIZE, 0);
  engine.step(0.05);
  assert.ok(
    dogSystem.getKennels().length >= 1,
    `Expected wild Sausage Dog Kennels outside safe starter clearing, got ${dogSystem.getKennels().length}`
  );

  engine.setHeroRuntimeState(0, 0);
  const spawnedCount = engine.spawnTestSausageDogRaid();
  assert.ok(spawnedCount >= 1, `Expected active Meadow Sausage Dogs, got ${spawnedCount}`);
  const dog = dogSystem.getActiveDogs()[0];
  assert.ok(dog);

  const initialNodes = dogSystem.getDogSpineViews(dog.id)?.nodeCount ?? computeSausageDogSpineNodeCount(0);

  // Drop 3 collectible fallen oranges ~10m away from the first Sausage Dog (well inside scent radius)
  const orangeTargetX = dog.lx + 10.0;
  const orangeTargetZ = dog.lz;
  engine.spawnFallenOrange(orangeTargetX, 0.2, orangeTargetZ, 0, 0, 0, 0);
  engine.spawnFallenOrange(orangeTargetX + 1.8, 0.2, orangeTargetZ + 0.6, 0, 0, 0, 0);
  engine.spawnFallenOrange(orangeTargetX + 3.2, 0.2, orangeTargetZ - 0.5, 0, 0, 0, 0);
  assert.ok(10.0 < SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M);

  const startDistToOrange = Math.hypot(orangeTargetX - dog.lx, orangeTargetZ - dog.lz);
  for (let i = 0; i < 16; i++) {
    engine.step(0.05);
  }
  const midDistToOrange = Math.hypot(orangeTargetX - dog.lx, orangeTargetZ - dog.lz);
  assert.ok(
    midDistToOrange < startDistToOrange - 1.5,
    `Sausage Dog must sprint directly toward fallen orange (start=${startDistToOrange.toFixed(2)}m, mid=${midDistToOrange.toFixed(2)}m)`
  );

  // Advance until the Sausage Dog collects fallen oranges onto its back and grows segments
  for (let i = 0; i < 160; i++) {
    engine.step(0.05);
  }

  assert.ok(
    dog.stolenItems.length >= 1,
    `Sausage Dog carries collected oranges on its back, got ${dog.stolenItems.length}`
  );
  const afterNodes = dogSystem.getDogSpineViews(dog.id)?.nodeCount ?? dog.bodySegments + 1;
  assert.ok(
    afterNodes > initialNodes,
    `Sausage Dog PBD spine must elongate as it collects oranges (before=${initialNodes}, after=${afterNodes})`
  );

  // Non-lethal hero playful boop pops a carried orange cleanly back onto dry land!
  const beforeBoopCarried = dog.stolenItems.length;
  const beforeBoopGroundOranges = engine.getFallenOrangeCount();
  const boop = engine.boopSausageDogNear(dog.lx, dog.lz, 3.0);
  assert.equal(boop.booped, true, 'Playful hero boop triggers on nearby Sausage Dog');
  assert.equal(boop.poppedItem, 'orange', 'Booping pops a Fresh orange off the Sausage Dog');
  assert.ok(dog.stolenItems.length < beforeBoopCarried, 'Dog shrinks after boop pops carried orange(s)');
  assert.ok(
    engine.getFallenOrangeCount() > beforeBoopGroundOranges,
    'Popped orange lands back onto dry ground as a collectible spilled item'
  );

  // Non-lethal Gun turret counterplay aims at Sausage Dogs carrying oranges and pops items onto dry land
  dog.state = 'raiding';
  dog.stolenItems.push('orange');
  dog.bodySegments = Math.max(2, dog.naturalSegments + dog.stolenItems.length);
  const turretGx = Math.round((dog.lx - 6) / CAPYTORIO_TILE_SIZE);
  const turretGz = Math.round(dog.lz / CAPYTORIO_TILE_SIZE);
  engine.addPocketItem('gun_turret', 1);
  const placedTurret = engine.placeMachine('gun_turret', turretGx, turretGz, 0);
  if (placedTurret.ok && placedTurret.machine) {
    placedTurret.machine.inputBuffer.firearm_magazine = 20;
    let turretPopped = false;
    for (let i = 0; i < 120; i++) {
      engine.step(0.05, {
        onDogBoopPop: (_lx, _lz, count) => {
          if (count > 0) turretPopped = true;
        },
      });
    }
    const finalDogState: string = dog.state;
    assert.ok(
      turretPopped || finalDogState === 'retreating' || !dogSystem.getActiveDogs().includes(dog),
      'Gun turret pops carried oranges non-lethally and sends Sausage Dog retreating to its Kennel'
    );
  }
});

test('Peaceful Sausage Dogs setting and tutorial pause prevent Sausage Dogs from chasing fallen oranges', () => {
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioPeacefulSausageDogs, false);
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioPeacefulSausageDogs: true })
      .capytorioPeacefulSausageDogs,
    true
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({}).capytorioPeacefulSausageDogs,
    false
  );

  const { engine, dogSystem } = createEngineWithDogs();
  engine.spawnTestSausageDogRaid();
  const dog = dogSystem.getActiveDogs()[0];
  assert.ok(dog);

  engine.peacefulSausageDogs = true;
  engine.spawnFallenOrange(dog.lx + 3.0, 0.2, dog.lz, 0, 0, 0, 0);
  for (let i = 0; i < 40; i++) {
    engine.step(0.05);
  }
  assert.notEqual(dog.state, 'raiding', 'Peaceful mode stops Sausage Dogs from raiding oranges');
  assert.equal(dog.stolenItems.length, 0, 'Peaceful Sausage Dogs never steal fallen oranges');
});

test('Non-Capys World surfaces disable Capys World Meadow Sausage Dogs and v7 hydrate restores/resets cleanly', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.sausageDogsEnabled = false;
  engine.setHeroRuntimeState(120 * CAPYTORIO_TILE_SIZE, 0);
  for (let i = 0; i < 10; i++) {
    engine.step(0.05);
  }
  assert.equal(dogSystem.getKennels().length, 0, 'Non-Capys World surfaces do not spawn Capys World Kennels');
  assert.equal(dogSystem.getActiveDogs().length, 0, 'Non-Capys World surfaces do not spawn Meadow Sausage Dogs');
  assert.equal(engine.boopSausageDogNear(0, 0, 3).booped, false);

  // Re-enable on Capys World, spawn raid dogs, serialize/hydrate empty vs saved state cleanly
  engine.sausageDogsEnabled = true;
  engine.setHeroRuntimeState(0, 0);
  engine.spawnTestSausageDogRaid();
  assert.ok(dogSystem.getActiveDogs().length >= 1);
  const saved = engine.serialize();
  assert.equal(saved.format, 'capytorio-save-envelope');
  assert.equal(saved.schemaVersion, 2);
  assert.ok(
    saved.surfaces.capys_world.sausageDogs && saved.surfaces.capys_world.sausageDogs.dogs.length >= 1,
    'Envelope v1 save persists active Sausage Dogs'
  );
  const clearedSave = {
    ...saved,
    surfaces: {
      ...saved.surfaces,
      capys_world: { ...saved.surfaces.capys_world, sausageDogs: undefined },
    },
  };
  engine.hydrate(clearedSave);
  assert.equal(dogSystem.getActiveDogs().length, 0, 'Hydrating a save without sausageDogs resets stale dogs cleanly');
  assert.equal(dogSystem.getKennels().length, 0, 'Hydrating a save without sausageDogs resets stale Kennels cleanly');
});

test('Meadow Sausage Dogs and wild Kennels match the Capybara player scale in world space', () => {
  assert.ok(SAUSAGE_DOG_VISUAL_SCALE >= 1.75 && SAUSAGE_DOG_VISUAL_SCALE <= 1.95);
  assert.ok(SAUSAGE_DOG_KENNEL_SCALE >= 1.35 && SAUSAGE_DOG_KENNEL_SCALE <= 1.6);
  assert.ok(SAUSAGE_DOG_HEAD_LINK_M >= 0.85 && SAUSAGE_DOG_SEG_SPACING_M >= 1.05 && SAUSAGE_DOG_TAIL_LINK_M >= 0.8);

  const system = new CapytorioSausageDogSystem();
  system.spawnTestRaid(0, 0, {
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
  });
  const activeDogs = system.getActiveDogs();
  assert.ok(activeDogs.length >= 1);
  // Isolate a single dog facing +Z at origin for exact single-dog Box3 measurement
  const firstDog = activeDogs[0];
  firstDog.lx = 0;
  firstDog.lz = 0;
  firstDog.yaw = 0;
  firstDog.gaitPhase = 0;
  const view = system.getDogSpineViews(firstDog.id);
  assert.ok(view);
  for (let i = 0; i < view.nodeCount; i++) {
    view.x[i] = 0;
    view.y[i] = 0;
    view.z[i] = -i * SAUSAGE_DOG_SEG_SPACING_M;
    view.yaw[i] = 0;
  }
  // Remove other raid dogs so InstancedMesh count reflects only our measured dog
  const rawDogs = system.getActiveDogs() as unknown as Array<typeof firstDog>;
  rawDogs.splice(1);

  const renderer = new CapytorioSausageDogRenderer();
  const noopWriter: CapytorioSharedItemPoolWriter = {
    pushItemInstance: () => {},
  };
  renderer.sync(system, noopWriter, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.05, 0, true, 26);
  renderer.root.updateMatrixWorld(true);

  const dogPartNames = new Set([
    'SausageDogHeads',
    'SausageDogSnouts',
    'SausageDogEars',
    'SausageDogEndHubs',
    'SausageDogLegs',
    'SausageDogTails',
  ]);
  const dogBox = new THREE.Box3();
  const instMat = new THREE.Matrix4();
  renderer.root.traverse((obj) => {
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      if (!dogPartNames.has(obj.name)) return;
      const im = obj as THREE.InstancedMesh;
      im.geometry.computeBoundingBox();
      const baseBox = im.geometry.boundingBox;
      if (!baseBox) return;
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, instMat);
        dogBox.union(baseBox.clone().applyMatrix4(instMat));
      }
      return;
    }
    if ((obj as THREE.Mesh).isMesh && obj.visible && obj.name.startsWith('SausageDogBodyTube_')) {
      const mesh = obj as THREE.Mesh;
      const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      const drawCount = mesh.geometry.drawRange.count;
      const idx = mesh.geometry.getIndex();
      if (posAttr && idx && drawCount > 0) {
        const pt = new THREE.Vector3();
        for (let i = 0; i < drawCount; i++) {
          const vi = idx.getX(i);
          pt.set(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
          dogBox.expandByPoint(pt);
        }
      }
    }
  });

  const size = new THREE.Vector3();
  dogBox.getSize(size);

  // Capybara hero is ~1.21m wide and ~1.55m head height with feet on y=0
  assert.ok(size.x >= 1.15 && size.x <= 1.45, `Expected Capybara-matched width, got ${size.x.toFixed(3)}m`);
  assert.ok(size.y >= 1.40 && size.y <= 1.65, `Expected Capybara-matched height, got ${size.y.toFixed(3)}m`);
  assert.ok(dogBox.min.y >= -0.05 && dogBox.min.y <= 0.08, `Feet must rest on meadow ground, minY=${dogBox.min.y.toFixed(3)}m`);
  renderer.dispose();
});

test('Strict 3D solid-body collisions prevent Sausage Dogs and Capybara from passing through each other, themselves, Kennels, standing trees, or felled logs', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;
  engine.heroLocalX = 120 * CAPYTORIO_TILE_SIZE;
  engine.heroLocalY = 0;
  engine.heroLocalZ = 0;

  // Step once outside safe zone to discover wild Kennels, then spawn raid dogs near (20, 20)
  engine.step(0.05);
  assert.ok(dogSystem.getKennels().length >= 1, 'Need at least 1 Kennel for OBB collision test');

  engine.heroLocalX = 0;
  engine.heroLocalZ = 0;
  engine.spawnTestSausageDogRaid();
  const dogs = dogSystem.getActiveDogs();
  assert.ok(dogs.length >= 2, 'Need at least 2 Sausage Dogs for body-body collision test');

  // 1. Dog-vs-Dog collision: place two elongated (6-orange) dogs crossing head-on in clear meadow
  const dogA = dogs[0];
  const dogB = dogs[1];
  for (let i = 0; i < 6; i++) {
    dogA.stolenItems.push('orange');
    dogB.stolenItems.push('orange');
  }
  dogA.bodySegments = Math.max(dogA.naturalSegments, 1) + dogA.stolenItems.length;
  dogB.bodySegments = Math.max(dogB.naturalSegments, 1) + dogB.stolenItems.length;
  const viewA = dogSystem.getDogSpineViews(dogA.id);
  const viewB = dogSystem.getDogSpineViews(dogB.id);
  assert.ok(viewA && viewB);
  (viewA as { nodeCount: number }).nodeCount = computeSausageDogSpineNodeCount(dogA.stolenItems.length);
  (viewB as { nodeCount: number }).nodeCount = computeSausageDogSpineNodeCount(dogB.stolenItems.length);

  // Arrange dogA along X and dogB crossing straight through dogA along Z
  for (let n = 0; n < viewA.nodeCount; n++) {
    viewA.x[n] = 20 - n * SAUSAGE_DOG_SEG_SPACING_M;
    viewA.z[n] = 20;
    viewA.yaw[n] = Math.PI * 0.5;
  }
  dogA.lx = viewA.x[0];
  dogA.lz = viewA.z[0];
  for (let n = 0; n < viewB.nodeCount; n++) {
    viewB.x[n] = 18;
    viewB.z[n] = 22 - n * SAUSAGE_DOG_SEG_SPACING_M;
    viewB.yaw[n] = 0;
  }
  dogB.lx = viewB.x[0];
  dogB.lz = viewB.z[0];

  for (let i = 0; i < 8; i++) {
    engine.step(0.05);
  }

  for (let na = 0; na < viewA.nodeCount; na++) {
    const rA = na === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
    for (let nb = 0; nb < viewB.nodeCount; nb++) {
      const rB = nb === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
      const d = Math.hypot(viewA.x[na] - viewB.x[nb], viewA.z[na] - viewB.z[nb]);
      assert.ok(
        d >= rA + rB - 0.04,
        `Dog A node ${na} and Dog B node ${nb} must not pass through each other (dist=${d.toFixed(3)}m < ${(rA + rB).toFixed(3)}m)`
      );
    }
  }

  // 2. Dog self-collision: fold dogA's tail right onto its front torso (non-adjacent loop)
  viewA.x[viewA.nodeCount - 1] = viewA.x[1] + 0.05;
  viewA.z[viewA.nodeCount - 1] = viewA.z[1] + 0.05;
  for (let i = 0; i < 6; i++) {
    engine.step(0.05);
  }
  for (let i = 0; i < viewA.nodeCount; i++) {
    const rI = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
    for (let j = i + 2; j < viewA.nodeCount; j++) {
      const rJ = j === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
      const d = Math.hypot(viewA.x[i] - viewA.x[j], viewA.z[i] - viewA.z[j]);
      assert.ok(
        d >= rI + rJ - 0.04,
        `Dog A must not self-intersect between nodes ${i} and ${j} (dist=${d.toFixed(3)}m < ${(rI + rJ).toFixed(3)}m)`
      );
    }
  }

  // 3. Wild Kennel strict OBB non-penetration for BOTH Sausage Dogs and Capybara hero
  const kennel = dogSystem.getKennels()[0];
  const kennelLx = kennelCenterLocal(kennel.gx);
  const kennelLz = kennelCenterLocal(kennel.gz);
  viewA.x[0] = kennelLx;
  viewA.z[0] = kennelLz;
  dogA.lx = kennelLx;
  dogA.lz = kennelLz;
  engine.step(0.05);
  const scratch = createCirclePushScratch();
  for (let n = 0; n < viewA.nodeCount; n++) {
    const rN = n === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
    const stillInside = resolveCircleObbPush(
      viewA.x[n],
      viewA.z[n],
      rN - 0.04,
      kennelLx,
      kennelLz,
      0,
      SAUSAGE_DOG_KENNEL_HALF_W,
      SAUSAGE_DOG_KENNEL_HALF_D,
      SAUSAGE_DOG_KENNEL_CORNER_R,
      scratch
    );
    assert.equal(stillInside, false, `Dog node ${n} must be pushed cleanly outside wild Kennel OBB`);
  }
  const heroHitKennel = engine.resolveKennelPush(kennelLx, kennelLz, HERO_COLLISION_RADIUS, scratch);
  assert.equal(heroHitKennel, true, 'Capybara hero cannot pass inside wild Kennel');
  assert.equal(
    engine.resolveKennelPush(scratch.x, scratch.z, HERO_COLLISION_RADIUS - 0.02, createCirclePushScratch()),
    false,
    'Resolved Capybara hero position sits cleanly outside Kennel OBB'
  );

  // 4. Capybara Hero vs. Sausage Dog 3D collision (blocks on ground, clears mid-jump!)
  const midNodeX = viewA.x[2];
  const midNodeZ = viewA.z[2];
  const groundHit = engine.resolveSausageDogPush(
    midNodeX,
    midNodeZ,
    HERO_COLLISION_RADIUS,
    0,
    1.55,
    scratch,
    false
  );
  assert.equal(groundHit, true, 'Grounded Capybara hero must collide solidly with Sausage Dog body');
  assert.ok(
    Math.hypot(scratch.x - midNodeX, scratch.z - midNodeZ) >= HERO_COLLISION_RADIUS + SAUSAGE_DOG_BODY_RADIUS_M - 0.05,
    'Capybara hero pushed cleanly outside Sausage Dog torso radius'
  );
  const jumpOverHit = engine.resolveSausageDogPush(
    midNodeX,
    midNodeZ,
    HERO_COLLISION_RADIUS,
    2.0,
    3.55,
    scratch,
    false
  );
  assert.equal(jumpOverHit, false, 'Jumping Capybara above Sausage Dog height clears dog cleanly in 3D');

  // 5. Standing Grove Tree strict solid-trunk collision
  const treeTile = findFirstTreeTile(engine);
  const hitTree = engine.resolveStandingTreePush(
    treeTile.gx * CAPYTORIO_TILE_SIZE,
    treeTile.gz * CAPYTORIO_TILE_SIZE,
    HERO_COLLISION_RADIUS,
    scratch
  );
  assert.equal(hitTree, true, 'Standing grove tree trunk blocks hero/dog pass-through');
  assert.equal(
    engine.resolveStandingTreePush(scratch.x, scratch.z, HERO_COLLISION_RADIUS - 0.02, createCirclePushScratch()),
    false,
    'Resolved position sits cleanly outside standing grove tree trunk'
  );

  // 6. Grounded Felled Rolling Tree exact capsule collision (blocks on ground, clears mid-jump)
  engine.handMineAt(treeTile.gx, treeTile.gz, 2);
  for (let i = 0; i < 60; i++) engine.step(0.05);
  assert.ok(engine.fallenTrees.length >= 1);
  const felled = engine.fallenTrees[0];
  const mid = { x: 0, z: 0 };
  computeFallenTreeMidpoint(felled, mid);
  const hitLog = engine.resolveFallenTreePush(mid.x, mid.z, HERO_COLLISION_RADIUS, 0, 1.55, scratch);
  assert.equal(hitLog, true, 'Grounded felled tree capsule blocks hero pass-through');
  const jumpOverLog = engine.resolveFallenTreePush(mid.x, mid.z, HERO_COLLISION_RADIUS, 1.6, 3.15, scratch);
  assert.equal(jumpOverLog, false, 'Jumping Capybara clears lying felled tree cleanly in 3D');
});

test('Elongated Sausage Dogs render a smooth, seamless continuous tubular body with outward winding, C1 chest/rump joins, and zero buffer reallocation', () => {
  const system = new CapytorioSausageDogSystem();
  system.spawnTestRaid(0, 0, {
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
  });
  const activeDogs = system.getActiveDogs();
  assert.ok(activeDogs.length >= 1);
  const dog = activeDogs[0];
  // Isolate single dog so bodyPool[0] corresponds deterministically to this dog
  (activeDogs as unknown as Array<typeof dog>).splice(1);

  // Give the Sausage Dog 10 stolen oranges (12 spine nodes: head + 10 carried + rump) along an S-curve
  dog.stolenItems.length = 0;
  for (let i = 0; i < 10; i++) {
    dog.stolenItems.push('orange');
  }
  dog.bodySegments = Math.max(1, dog.naturalSegments) + dog.stolenItems.length;
  const nodeCount = computeSausageDogSpineNodeCount(dog.stolenItems.length);
  assert.equal(nodeCount, 12);

  const view = system.getDogSpineViews(dog.id);
  assert.ok(view);
  (view as { nodeCount: number }).nodeCount = nodeCount;

  let cx = 12.0;
  let cz = 8.0;
  let heading = 0.2;
  view.x[0] = cx;
  view.y[0] = 0;
  view.z[0] = cz;
  view.yaw[0] = heading;
  for (let n = 1; n < nodeCount; n++) {
    // Turn steadily right for the first half, then smoothly bend left (S-curve stress test)
    const bend = n <= 6 ? 0.34 : -0.30;
    heading += bend;
    const link =
      n === 1
        ? SAUSAGE_DOG_HEAD_LINK_M
        : n === nodeCount - 1
          ? SAUSAGE_DOG_TAIL_LINK_M
          : SAUSAGE_DOG_SEG_SPACING_M;
    cx -= Math.sin(heading) * link;
    cz -= Math.cos(heading) * link;
    view.x[n] = cx;
    view.y[n] = 0;
    view.z[n] = cz;
    view.yaw[n] = heading;
  }
  dog.lx = view.x[0];
  dog.ly = 0;
  dog.lz = view.z[0];
  dog.yaw = view.yaw[0];
  dog.gaitPhase = 1.35;

  const pushedItems: Array<{ itemId: string; worldX: number; worldY: number; worldZ: number }> = [];
  const writer: CapytorioSharedItemPoolWriter = {
    pushItemInstance(itemId, worldX, worldY, worldZ) {
      pushedItems.push({ itemId, worldX, worldY, worldZ });
    },
  };

  const renderer = new CapytorioSausageDogRenderer();
  renderer.sync(
    system,
    writer,
    CAPYTORIO_WORLD_ORIGIN_X + dog.lx,
    CAPYTORIO_WORLD_ORIGIN_Z + dog.lz,
    0.05,
    0.5,
    true,
    26
  );

  const bodyPool = (renderer as unknown as {
    bodyPool: Array<{
      bodyMesh: THREE.Mesh;
      bodyPositions: Float32Array;
      bodyNormals: Float32Array;
      lastTailYaw: number;
    }>;
  }).bodyPool;

  const vis = bodyPool[0];
  assert.equal(vis.bodyMesh.visible, true, 'Continuous body tube mesh must be visible');

  const spans = nodeCount - 1;
  const expectedRings = spans * SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN + 1;
  const expectedIndices =
    spans * SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN * SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS * 6;
  assert.equal(vis.bodyMesh.geometry.drawRange.start, 0);
  assert.equal(vis.bodyMesh.geometry.drawRange.count, expectedIndices);

  const pos = vis.bodyPositions;
  const norm = vis.bodyNormals;
  const indices = buildSausageDogTubeIndices();
  const dogScale = SAUSAGE_DOG_VISUAL_SCALE;
  const tubeRadius = SAUSAGE_DOG_BODY_TUBE_RADIUS * dogScale;
  const baseCenterY = SAUSAGE_DOG_BODY_CENTER_Y * dogScale;

  // 1. Every active vertex position and normal is finite and normals are unit length
  const totalVerts = expectedRings * SAUSAGE_DOG_TUBE_RING_VERTS;
  for (let v = 0; v < totalVerts; v++) {
    const o = v * 3;
    assert.ok(Number.isFinite(pos[o]) && Number.isFinite(pos[o + 1]) && Number.isFinite(pos[o + 2]));
    const nLen = Math.hypot(norm[o], norm[o + 1], norm[o + 2]);
    assert.ok(Math.abs(nLen - 1.0) < 1e-4, `Vertex ${v} normal must be unit length, got ${nLen}`);
  }

  // 2. First ring sits flush on chest sphere (spine[0]) and final ring sits flush on rump sphere (spine[last])
  const chestX = CAPYTORIO_WORLD_ORIGIN_X + view.x[0];
  const chestZ = CAPYTORIO_WORLD_ORIGIN_Z + view.z[0];
  const lastNode = nodeCount - 1;
  const rumpX = CAPYTORIO_WORLD_ORIGIN_X + view.x[lastNode];
  const rumpZ = CAPYTORIO_WORLD_ORIGIN_Z + view.z[lastNode];
  for (let s = 0; s < SAUSAGE_DOG_TUBE_RING_VERTS; s++) {
    const o0 = s * 3;
    const dChest = Math.hypot(pos[o0] - chestX, pos[o0 + 1] - baseCenterY, pos[o0 + 2] - chestZ);
    assert.ok(
      Math.abs(dChest - tubeRadius) < 1e-3,
      `Front ring vert ${s} must lie flush on chest sphere (dist=${dChest.toFixed(4)} vs ${tubeRadius.toFixed(4)})`
    );

    const oEnd = ((expectedRings - 1) * SAUSAGE_DOG_TUBE_RING_VERTS + s) * 3;
    const dRump = Math.hypot(pos[oEnd] - rumpX, pos[oEnd + 1] - baseCenterY, pos[oEnd + 2] - rumpZ);
    assert.ok(
      Math.abs(dRump - tubeRadius) < 1e-3,
      `Rear ring vert ${s} must lie flush on rump sphere (dist=${dRump.toFixed(4)} vs ${tubeRadius.toFixed(4)})`
    );
  }

  // 3. Smooth ring-to-ring centerline continuity (no stepped offsets, gaps, or reversals)
  let prevCx = chestX;
  let prevCz = chestZ;
  let prevDirX = 0;
  let prevDirZ = 0;
  for (let r = 1; r < expectedRings; r++) {
    let sumX = 0;
    let sumZ = 0;
    for (let s = 0; s < SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS; s++) {
      const o = (r * SAUSAGE_DOG_TUBE_RING_VERTS + s) * 3;
      sumX += pos[o];
      sumZ += pos[o + 2];
    }
    const rCx = sumX / SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS;
    const rCz = sumZ / SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS;
    const stepLen = Math.hypot(rCx - prevCx, rCz - prevCz);
    assert.ok(
      stepLen > 0.14 && stepLen < 0.42,
      `Subdivided ring ${r} step length must stay smooth and uniform, got ${stepLen.toFixed(4)}m`
    );
    const dirX = (rCx - prevCx) / stepLen;
    const dirZ = (rCz - prevCz) / stepLen;
    if (r > 1) {
      const cosTurn = dirX * prevDirX + dirZ * prevDirZ;
      assert.ok(
        cosTurn > 0.94,
        `Consecutive ring tangent turn must stay smooth (<20deg per sub-ring), cos=${cosTurn.toFixed(4)}`
      );
    }
    prevCx = rCx;
    prevCz = rCz;
    prevDirX = dirX;
    prevDirZ = dirZ;
  }

  // 4. Every active triangle has strictly outward-facing winding (FrontSide visible, never inverted)
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const avgN = new THREE.Vector3();
  for (let t = 0; t < expectedIndices; t += 3) {
    const i0 = indices[t] * 3;
    const i1 = indices[t + 1] * 3;
    const i2 = indices[t + 2] * 3;
    vA.set(pos[i0], pos[i0 + 1], pos[i0 + 2]);
    vB.set(pos[i1], pos[i1 + 1], pos[i1 + 2]);
    vC.set(pos[i2], pos[i2 + 1], pos[i2 + 2]);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    faceN.crossVectors(e1, e2).normalize();
    avgN.set(
      norm[i0] + norm[i1] + norm[i2],
      norm[i0 + 1] + norm[i1 + 1] + norm[i2 + 1],
      norm[i0 + 2] + norm[i1 + 2] + norm[i2 + 2]
    ).normalize();
    const dot = faceN.dot(avgN);
    assert.ok(dot > 0.85, `Triangle ${t / 3} must have outward winding, dot=${dot.toFixed(4)}`);
  }

  // 5. Tail yaw aligns with the tail end of the tube and carried oranges sit centered on top of the spine
  const tailYawExpected = Math.atan2(-prevDirX, -prevDirZ);
  let yawDelta = vis.lastTailYaw - tailYawExpected;
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  assert.ok(
    Math.abs(yawDelta) < 0.18,
    `Tail yaw must align smoothly with tail tube tangent (delta=${yawDelta.toFixed(3)} rad)`
  );

  assert.equal(pushedItems.length, 10, 'All 10 carried oranges must be pushed to the shared item pool');
  for (let c = 0; c < 10; c++) {
    const item = pushedItems[c];
    const n = c + 1;
    const expectedX = CAPYTORIO_WORLD_ORIGIN_X + view.x[n];
    const expectedZ = CAPYTORIO_WORLD_ORIGIN_Z + view.z[n];
    const expectedY =
      baseCenterY +
      evaluateSausageBodyBobY(dog.gaitPhase, n, spans, dogScale) +
      tubeRadius +
      0.17;
    assert.ok(Math.abs(item.worldX - expectedX) < 1e-3);
    assert.ok(Math.abs(item.worldZ - expectedZ) < 1e-3);
    assert.ok(Math.abs(item.worldY - expectedY) < 1e-3);
  }

  // 6. Zero per-frame buffer reallocation across repeated syncs with changing segment counts
  const posRefBefore = vis.bodyMesh.geometry.getAttribute('position').array;
  const normRefBefore = vis.bodyMesh.geometry.getAttribute('normal').array;
  dog.stolenItems.length = 2;
  const nextNodeCount = computeSausageDogSpineNodeCount(2);
  (view as { nodeCount: number }).nodeCount = nextNodeCount;
  pushedItems.length = 0;
  renderer.sync(
    system,
    writer,
    CAPYTORIO_WORLD_ORIGIN_X + dog.lx,
    CAPYTORIO_WORLD_ORIGIN_Z + dog.lz,
    0.05,
    1.0,
    true,
    26
  );
  assert.equal(vis.bodyMesh.geometry.getAttribute('position').array, posRefBefore);
  assert.equal(vis.bodyMesh.geometry.getAttribute('normal').array, normRefBefore);
  assert.equal(
    vis.bodyMesh.geometry.drawRange.count,
    (nextNodeCount - 1) * SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN * SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS * 6
  );

  renderer.dispose();
});

test('Flamethrower turret fires pressurized oil cone streams using Factorio combat math and respects MapGen kennelFrequency=0', () => {
  // 1. Pure Factorio resistance, evolution tier, fuel multiplier, cone, and gate math
  assert.equal(getFlamethrowerFluidMultiplier('crude_oil'), 1.0);
  assert.equal(getFlamethrowerFluidMultiplier('heavy_oil'), 1.05);
  assert.equal(getFlamethrowerFluidMultiplier('light_oil'), 1.1);
  assert.equal(computeFactorioAppliedDamage(20, 'fire', 'small'), 20);
  assert.ok(computeFactorioAppliedDamage(20, 'physical', 'behemoth') < 20);
  assert.equal(CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.naturalSegments, 1);
  assert.equal(computeEvolutionTier(computeEvolutionFactor(0)), 'small');
  assert.equal(computeEvolutionTier(0.95), 'behemoth');
  assert.equal(
    evaluateFlamethrowerConeHit(0, 0, 0, 0, -30, 'light_oil').hit,
    true,
    'Target 12 tiles North lies in North-facing cone'
  );
  assert.equal(
    evaluateFlamethrowerConeHit(0, 0, 0, 0, 30, 'light_oil').hit,
    false,
    'Target behind Flamethrower turret is outside cone'
  );
  assert.equal(
    evaluateFlamethrowerConeHit(0, 0, 0, 0, -5, 'light_oil').hit,
    false,
    'Target inside 6-tile min range is outside cone'
  );
  assert.equal(evaluateGateShouldOpen(10, 10, 12, 10), true, 'Gate opens for nearby Capybara');
  assert.equal(evaluateGateShouldOpen(10, 10, 80, 80), false, 'Gate stays closed when Capybara is far');

  // 2. Live Flamethrower turret powered by piped light_oil pops carried oranges non-lethally & consumes oil
  const { engine, dogSystem } = createEngineWithDogs();
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;
  engine.step(0.05);

  engine.addPocketItem('flamethrower_turret', 1);
  engine.addPocketItem('pipe', 1);
  const pipeRes = engine.placeMachine('pipe', 12, 12, 0);
  assert.equal(pipeRes.ok, true);
  engine.ensureFluidNetworkSynced();
  const oilSegId = engine.fluidNetwork.getPrimarySegmentIdForMachine(pipeRes.machine!.id);
  engine.fluidNetwork.pushFluidToSegment(oilSegId, 'light_oil', 80, 25);

  // Place 2x3 Flamethrower turret at (13, 10) facing North (dir=0); rear-left West port at (13, 12) links to pipe (12, 12)
  const ftRes = engine.placeMachine('flamethrower_turret', 13, 10, 0);
  assert.equal(ftRes.ok, true, 'Flamethrower turret places cleanly adjacent to light_oil pipe');
  engine.ensureFluidNetworkSynced();
  const ftSeg = engine.fluidNetwork.getMachineBoxSegment(ftRes.machine!.id, 0);
  assert.ok(ftSeg && ftSeg.fluidId === 'light_oil' && ftSeg.amount >= 50);
  const oilBefore = ftSeg.amount;

  // Position a Sausage Dog carrying oranges 10 tiles North of the Flamethrower turret (inside its North 6..30 tile cone)
  engine.spawnTestSausageDogRaid();
  const dog = dogSystem.getActiveDogs()[0];
  assert.ok(dog);
  const turretCenterX = (13 + 0.5) * CAPYTORIO_TILE_SIZE;
  const turretCenterZ = (10 + 1.0) * CAPYTORIO_TILE_SIZE;
  dog.stolenItems.push('orange', 'orange');
  dog.bodySegments = Math.max(2, dog.naturalSegments + dog.stolenItems.length);
  dog.state = 'raiding';
  dog.lx = turretCenterX;
  dog.lz = turretCenterZ - 25.0; // 10 tiles North (between 6 and 30 tile cone)
  const dogView = dogSystem.getDogSpineViews(dog.id);
  assert.ok(dogView);
  const nodeCount = computeSausageDogSpineNodeCount(dog.stolenItems.length);
  (dogView as { nodeCount: number }).nodeCount = nodeCount;
  for (let n = 0; n < nodeCount; n++) {
    dogView.x[n] = dog.lx;
    dogView.z[n] = dog.lz + n * SAUSAGE_DOG_SEG_SPACING_M;
    dogView.yaw[n] = 0;
  }

  let sawFlameTracer = false;
  let poppedCount = 0;
  for (let i = 0; i < 60; i++) {
    engine.step(0.05, {
      onDogBoopPop: (_lx, _lz, count) => {
        poppedCount += count;
      },
    });
    if (dogSystem.getVfxPool().some((ev) => ev.active && ev.kind === 'flame')) {
      sawFlameTracer = true;
    }
  }
  assert.equal(sawFlameTracer, true, 'Flamethrower turret must fire flame stream tracer FX');
  assert.ok(poppedCount >= 1, 'Flamethrower turret must pop carried oranges non-lethally');
  assert.ok(ftSeg.amount < oilBefore, 'Flamethrower turret must consume pressurized oil when firing');

  // 3. MapGen sausageDogKennelFrequency = 0 disables wild Kennels and Sausage Dogs cleanly
  const noKennelsCfg = createCapytorioMapPreset('default', 123456);
  noKennelsCfg.sausageDogKennelFrequency = 0;
  engine.applyMapGenConfig(noKennelsCfg, true);
  engine.setHeroRuntimeState(120 * CAPYTORIO_TILE_SIZE, 0);
  for (let i = 0; i < 10; i++) {
    engine.step(0.05);
  }
  assert.equal(dogSystem.getKennels().length, 0, 'sausageDogKennelFrequency=0 must spawn zero wild Kennels');
  assert.equal(dogSystem.getActiveDogs().length, 0, 'sausageDogKennelFrequency=0 must spawn zero Sausage Dogs');
});

test('spawnFallenOrange never evicts isProtectedRecovery items under MAX_CAPYTORIO_SPILLED_ITEMS flooding', () => {
  // Case 1: Mixed settled protected item + unprotected spills at cap -> protected item survives
  {
    const engine = new CapytorioFactoryEngine();
    assert.equal(engine.spawnProtectedRecoveryItem('iron_plate', 5, 5), true);
    const protectedItem = engine.spilledItems.find((sp) => sp.isProtectedRecovery);
    assert.ok(protectedItem);
    protectedItem!.settled = true;
    const protectedUid = protectedItem!.uid;

    while (engine.spilledItems.length < MAX_CAPYTORIO_SPILLED_ITEMS) {
      const sp = engine.spawnFallenOrange(10, 0.2, 10, 0, 0, 0, 0);
      sp.settled = true;
    }
    assert.equal(engine.spilledItems.length, MAX_CAPYTORIO_SPILLED_ITEMS);

    engine.spawnFallenOrange(12, 0.2, 12, 0, 0, 0, 0);
    assert.equal(
      engine.spilledItems.some((sp) => sp.uid === protectedUid && sp.isProtectedRecovery),
      true,
      'spawnFallenOrange must never evict a settled protected recovery item'
    );
  }

  // Case 2: All MAX_CAPYTORIO_SPILLED_ITEMS slots are protected recovery items -> 0 protected items evicted
  {
    const engine = new CapytorioFactoryEngine();
    for (let i = 0; i < MAX_CAPYTORIO_SPILLED_ITEMS; i++) {
      assert.equal(engine.spawnProtectedRecoveryItem('copper_plate', 5 + (i % 5) * 0.2, 5), true);
      engine.spilledItems[engine.spilledItems.length - 1].settled = true;
    }
    engine.spawnFallenOrange(15, 0.2, 15, 0, 0, 0, 0);
    const protectedCount = engine.spilledItems.filter((sp) => sp.isProtectedRecovery).length;
    assert.equal(
      protectedCount,
      MAX_CAPYTORIO_SPILLED_ITEMS,
      'spawnFallenOrange must preserve 100% of protected recovery items even when at cap'
    );
  }
});

test('Every Sausage Dog body segment renders its own articulated millipede leg pair with metachronal gait wave and dynamic growth/shrink', () => {
  const system = new CapytorioSausageDogSystem();
  system.spawnTestRaid(0, 0, {
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
  });
  const dogs = system.getActiveDogs();
  assert.ok(dogs.length >= 1);
  const dog = dogs[0];
  (dogs as unknown as Array<typeof dog>).splice(1);
  const view = system.getDogSpineViews(dog.id);
  assert.ok(view);

  const writer: CapytorioSharedItemPoolWriter = {
    pushItemInstance() {},
  };

  const renderer = new CapytorioSausageDogRenderer();
  const internal = renderer as unknown as {
    segmentUpperLegInstanced: THREE.InstancedMesh;
    segmentLowerLegInstanced: THREE.InstancedMesh;
    segmentPawInstanced: THREE.InstancedMesh;
    headMesh: THREE.InstancedMesh;
    snoutMesh: THREE.InstancedMesh;
    noseMesh: THREE.InstancedMesh;
    eyeMesh: THREE.InstancedMesh;
    collarMesh: THREE.InstancedMesh;
    legMesh: THREE.InstancedMesh;
  };

  // 1. 1 carried orange -> 3 spine nodes (head + 1 body segment + caboose) renders 2 body-segment legs + 4 end legs
  dog.stolenItems.length = 0;
  dog.stolenItems.push('orange');
  dog.bodySegments = 2;
  const startNodes = computeSausageDogSpineNodeCount(dog.stolenItems.length);
  assert.equal(startNodes, 3);
  (view as { nodeCount: number }).nodeCount = startNodes;
  for (let n = 0; n < startNodes; n++) {
    view.x[n] = 10.0;
    view.y[n] = 0;
    view.z[n] = 20.0 - n * SAUSAGE_DOG_SEG_SPACING_M;
    view.yaw[n] = 0;
  }
  dog.lx = view.x[0];
  dog.ly = 0;
  dog.lz = view.z[0];
  dog.yaw = 0;
  dog.gaitPhase = 0;

  renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.016, 0, true, 26);
  assert.equal(internal.segmentUpperLegInstanced.count, 2, '1 body segment renders 2 upper legs (left & right)');
  assert.equal(internal.segmentLowerLegInstanced.count, 2, '1 body segment renders 2 lower legs');
  assert.equal(internal.segmentPawInstanced.count, 2, '1 body segment renders 2 paws');
  assert.equal(internal.noseMesh.count, 1, 'Sculpted dachshund renders 1 nose');
  assert.equal(internal.eyeMesh.count, 2, 'Sculpted dachshund renders 2 eyes');
  assert.equal(internal.collarMesh.count, 1, 'Sculpted dachshund renders 1 collar');

  // 2. Grow dog to 10 carried oranges (12 spine nodes = 10 body segments -> 20 segment legs + 4 end legs = 24 total legs)
  dog.stolenItems.length = 0;
  for (let i = 0; i < 10; i++) {
    dog.stolenItems.push('orange');
  }
  dog.bodySegments = 1 + dog.stolenItems.length;
  const grownNodes = computeSausageDogSpineNodeCount(dog.stolenItems.length);
  assert.equal(grownNodes, 12);
  (view as { nodeCount: number }).nodeCount = grownNodes;

  // Lay the dog straight along +Z so lateral X offsets and stride Z offsets are crystal clear
  for (let n = 0; n < grownNodes; n++) {
    view.x[n] = 10.0;
    view.y[n] = 0;
    view.z[n] = 20.0 - n * SAUSAGE_DOG_SEG_SPACING_M;
    view.yaw[n] = 0;
  }
  dog.lx = view.x[0];
  dog.ly = 0;
  dog.lz = view.z[0];
  dog.yaw = 0;
  dog.gaitPhase = 2.1;

  renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.016, 0.4, true, 26);

  const expectedBodySegs = grownNodes - 2; // 10 body segments
  const expectedSegLegs = expectedBodySegs * 2; // 20 segment legs
  assert.equal(internal.segmentUpperLegInstanced.count, expectedSegLegs);
  assert.equal(internal.segmentLowerLegInstanced.count, expectedSegLegs);
  assert.equal(internal.segmentPawInstanced.count, expectedSegLegs);
  assert.equal(internal.legMesh.count, 4);

  // Verify every body segment's left and right hip anchor inside the tube flank and paws extend visibly outside the tube flank
  const dogScale = SAUSAGE_DOG_VISUAL_SCALE;
  const expectedHipLat = SAUSAGE_DOG_LEG_HIP_X * dogScale;
  const bodyTubeRadius = SAUSAGE_DOG_BODY_TUBE_RADIUS * dogScale;
  const mat = new THREE.Matrix4();
  const posL = new THREE.Vector3();
  const posR = new THREE.Vector3();
  const pawL = new THREE.Vector3();
  const pawR = new THREE.Vector3();
  const leftPawZOffsets: number[] = [];

  for (let segIdx = 0; segIdx < expectedBodySegs; segIdx++) {
    const n = segIdx + 1;
    const spineWorldX = CAPYTORIO_WORLD_ORIGIN_X + view.x[n];
    const spineWorldZ = CAPYTORIO_WORLD_ORIGIN_Z + view.z[n];
    const leftInst = segIdx * 2;
    const rightInst = segIdx * 2 + 1;

    internal.segmentUpperLegInstanced.getMatrixAt(leftInst, mat);
    posL.setFromMatrixPosition(mat);
    internal.segmentUpperLegInstanced.getMatrixAt(rightInst, mat);
    posR.setFromMatrixPosition(mat);

    assert.ok(
      Math.abs(posL.x - (spineWorldX - expectedHipLat)) < 1e-3,
      `Segment ${n} left hip X must attach cleanly to left flank`
    );
    assert.ok(
      Math.abs(posR.x - (spineWorldX + expectedHipLat)) < 1e-3,
      `Segment ${n} right hip X must attach cleanly to right flank`
    );

    internal.segmentPawInstanced.getMatrixAt(leftInst, mat);
    pawL.setFromMatrixPosition(mat);
    internal.segmentPawInstanced.getMatrixAt(rightInst, mat);
    pawR.setFromMatrixPosition(mat);

    const leftPawOut = spineWorldX - pawL.x;
    const rightPawOut = pawR.x - spineWorldX;
    assert.ok(
      leftPawOut > bodyTubeRadius && rightPawOut > bodyTubeRadius,
      `Segment ${n} paws must peek outside sausage tube radius (${bodyTubeRadius.toFixed(3)}m), got L=${leftPawOut.toFixed(3)}m R=${rightPawOut.toFixed(3)}m`
    );
    assert.ok(
      pawL.y >= -0.15 && pawL.y <= 0.45 && pawR.y >= -0.15 && pawR.y <= 0.45,
      `Segment ${n} paws must stay grounded near meadow floor, got L=${pawL.y.toFixed(3)}m R=${pawR.y.toFixed(3)}m`
    );

    leftPawZOffsets.push(pawL.z - spineWorldZ);
  }

  // 3. Metachronal (millipede) gait wave: phase lags by SAUSAGE_DOG_MILLIPEDE_PHASE_STEP per node and alternates L/R by PI
  assert.ok(
    Math.abs(
      computeSausageDogSegmentLegPhase(2.1, 1, -1) -
        computeSausageDogSegmentLegPhase(2.1, 2, -1) -
        SAUSAGE_DOG_MILLIPEDE_PHASE_STEP
    ) < 1e-6
  );
  assert.ok(
    Math.abs(
      computeSausageDogSegmentLegPhase(2.1, 1, 1) -
        computeSausageDogSegmentLegPhase(2.1, 1, -1) -
        Math.PI
    ) < 1e-6
  );
  const minZOff = Math.min(...leftPawZOffsets);
  const maxZOff = Math.max(...leftPawZOffsets);
  assert.ok(
    maxZOff - minZOff > 0.12,
    `Body-segment legs must ripple out of phase like a millipede (Z stride spread=${(maxZOff - minZOff).toFixed(3)}m)`
  );

  // 4. Shrinking dog updates instanced leg counts cleanly without reallocating buffers
  const upperMatrixRefBefore = internal.segmentUpperLegInstanced.instanceMatrix.array;
  dog.stolenItems.length = 2;
  const shrunkNodes = computeSausageDogSpineNodeCount(2); // 4 nodes = 2 body segments -> 4 segment legs
  (view as { nodeCount: number }).nodeCount = shrunkNodes;
  renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.016, 0.8, true, 26);
  assert.equal(internal.segmentUpperLegInstanced.count, (shrunkNodes - 2) * 2);
  assert.equal(internal.segmentLowerLegInstanced.count, (shrunkNodes - 2) * 2);
  assert.equal(internal.segmentPawInstanced.count, (shrunkNodes - 2) * 2);
  assert.equal(internal.segmentUpperLegInstanced.instanceMatrix.array, upperMatrixRefBefore);

  // 5. Sleeping/hidden dogs hide all body-segment legs
  dog.state = 'sleeping';
  renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.0, true, 26);
  assert.equal(internal.segmentUpperLegInstanced.count, 0);
  assert.equal(internal.segmentLowerLegInstanced.count, 0);
  assert.equal(internal.segmentPawInstanced.count, 0);

  renderer.dispose();
});

test('Long Sausage Dogs make sharper elastic corners smoothly without unrealistic tail snapping or tube kinking', () => {
  assert.ok(SAUSAGE_DOG_MAX_BEND_RAD >= 1.0, 'Long Sausage Dogs must allow sharper bends (~60 deg/link)');

  const system = new CapytorioSausageDogSystem();
  system.spawnTestRaid(0, 0, {
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
  });
  const dogs = system.getActiveDogs();
  assert.ok(dogs.length >= 1);
  const dog = dogs[0];
  (dogs as unknown as Array<typeof dog>).splice(1);
  const view = system.getDogSpineViews(dog.id);
  assert.ok(view);

  // Grow to a long 15-segment Sausage Dog (17 spine nodes: head + 15 segments + caboose)
  dog.stolenItems.length = 0;
  for (let i = 0; i < 15; i++) {
    dog.stolenItems.push('orange');
  }
  dog.bodySegments = 1 + dog.stolenItems.length;
  dog.maxSegments = Math.max(dog.maxSegments, dog.bodySegments + 2);
  const activeNodes = computeSausageDogSpineNodeCount(dog.stolenItems.length);
  assert.equal(activeNodes, 17);
  (view as { nodeCount: number }).nodeCount = activeNodes;

  // Lay straight along +Z in open meadow
  for (let n = 0; n < activeNodes; n++) {
    view.x[n] = 0;
    view.z[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    view.y[n] = 0;
    view.yaw[n] = 0;
  }
  dog.lx = view.x[0];
  dog.ly = 0;
  dog.lz = view.z[0];
  dog.yaw = 0;

  // Place a target sharply behind-and-right (135 deg hairpin corner) so the long dog carves a tight turn
  const ctx = {
    heroLx: -40,
    heroLy: 0,
    heroLz: -40,
    heroInVehicle: false,
    factoryActivityScore: 20,
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
    findNearestOrangeSource: (_lx: number, _lz: number, _max: number, out: { lx: number; lz: number }) => {
      out.lx = 3.5;
      out.lz = -5.5;
      return true;
    },
    findNearbyBeltOrItemTarget: () => null,
    tryStealBeltOrSpilledItemAt: () => null,
    getBeltTileInfo: () => null,
    findPairedTunnelExit: () => null,
    isTunnelMachineAlive: () => false,
    resolveSplitterOutputTile: () => null,
    spawnProtectedRecoveryItem: () => true,
  };

  let maxNodeJumpPerStep = 0;
  let maxObservedBendRad = 0;
  const prevX = new Float32Array(activeNodes);
  const prevZ = new Float32Array(activeNodes);

  for (let step = 0; step < 36; step++) {
    for (let n = 0; n < activeNodes; n++) {
      prevX[n] = view.x[n];
      prevZ[n] = view.z[n];
    }
    system.step(0.05, ctx);
    for (let n = 0; n < activeNodes; n++) {
      const moved = Math.hypot(view.x[n] - prevX[n], view.z[n] - prevZ[n]);
      if (moved > maxNodeJumpPerStep) maxNodeJumpPerStep = moved;
      if (n >= 2) {
        const ax = view.x[n - 2] - view.x[n - 1];
        const az = view.z[n - 2] - view.z[n - 1];
        const bx = view.x[n - 1] - view.x[n];
        const bz = view.z[n - 1] - view.z[n];
        const aLen = Math.hypot(ax, az);
        const bLen = Math.hypot(bx, bz);
        if (aLen > 1e-4 && bLen > 1e-4) {
          const cos = Math.max(-1, Math.min(1, (ax * bx + az * bz) / (aLen * bLen)));
          const bend = Math.acos(cos);
          if (bend > maxObservedBendRad) maxObservedBendRad = bend;
        }
      }
    }
  }

  assert.ok(
    maxNodeJumpPerStep < 0.65,
    `No spine node may snap/teleport around sharp corners (max step=${maxNodeJumpPerStep.toFixed(3)}m)`
  );
  assert.ok(
    maxObservedBendRad > 0.62,
    `Elastic spine must allow sharper corners than legacy 0.56 rad limit (got ${maxObservedBendRad.toFixed(3)} rad)`
  );

  // Render the sharply cornered body tube and confirm outward winding & smooth finite normals
  const writer: CapytorioSharedItemPoolWriter = { pushItemInstance: () => {} };
  const renderer = new CapytorioSausageDogRenderer();
  renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.016, 0.5, true, 26);
  const vis = (
    renderer as unknown as {
      bodyPool: Array<{
        bodyMesh: THREE.Mesh;
        bodyPositions: Float32Array;
        bodyNormals: Float32Array;
      }>;
    }
  ).bodyPool[0];
  const indices = buildSausageDogTubeIndices();
  const activeIndices = vis.bodyMesh.geometry.drawRange.count;
  assert.ok(activeIndices > 0);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const avgN = new THREE.Vector3();
  for (let t = 0; t < activeIndices; t += 3) {
    const i0 = indices[t] * 3;
    const i1 = indices[t + 1] * 3;
    const i2 = indices[t + 2] * 3;
    vA.set(vis.bodyPositions[i0], vis.bodyPositions[i0 + 1], vis.bodyPositions[i0 + 2]);
    vB.set(vis.bodyPositions[i1], vis.bodyPositions[i1 + 1], vis.bodyPositions[i1 + 2]);
    vC.set(vis.bodyPositions[i2], vis.bodyPositions[i2 + 1], vis.bodyPositions[i2 + 2]);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    faceN.crossVectors(e1, e2).normalize();
    avgN.set(
      vis.bodyNormals[i0] + vis.bodyNormals[i1] + vis.bodyNormals[i2],
      vis.bodyNormals[i0 + 1] + vis.bodyNormals[i1 + 1] + vis.bodyNormals[i2 + 1],
      vis.bodyNormals[i0 + 2] + vis.bodyNormals[i1 + 2] + vis.bodyNormals[i2 + 2]
    ).normalize();
    assert.ok(
      faceN.dot(avgN) > 0.78,
      `Sharply cornered tube triangle ${t / 3} must keep outward winding without kinks (dot=${faceN.dot(avgN).toFixed(3)})`
    );
  }
  renderer.dispose();
});

test('Stuck long Sausage Dogs walk backward (caboose-led reverse) and forward to get unstuck with reverse leg gait', () => {
  const system = new CapytorioSausageDogSystem();
  system.spawnTestRaid(0, 0, {
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
  });
  const dogs = system.getActiveDogs();
  assert.ok(dogs.length >= 1);
  const dog = dogs[0];
  (dogs as unknown as Array<typeof dog>).splice(1);
  const view = system.getDogSpineViews(dog.id);
  assert.ok(view);

  dog.stolenItems.length = 0;
  for (let i = 0; i < 6; i++) dog.stolenItems.push('orange');
  dog.bodySegments = 1 + dog.stolenItems.length;
  dog.maxSegments = Math.max(dog.maxSegments, dog.bodySegments + 2);
  const activeNodes = computeSausageDogSpineNodeCount(dog.stolenItems.length);
  (view as { nodeCount: number }).nodeCount = activeNodes;

  for (let n = 0; n < activeNodes; n++) {
    view.x[n] = 0;
    view.z[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    view.y[n] = 0;
    view.yaw[n] = 0;
  }
  dog.lx = view.x[0];
  dog.ly = 0;
  dog.lz = view.z[0];
  dog.yaw = 0;

  // Create a U-shaped water dead-end pocket blocking front (gz >= 1), left (gx <= -1), and right (gx >= 1)
  // while open behind (-Z) so the dog MUST walk backward to escape without jumping into water!
  const ctx = {
    heroLx: -40,
    heroLy: 0,
    heroLz: -40,
    heroInVehicle: false,
    factoryActivityScore: 20,
    isTileWater: (gx: number, gz: number) =>
      gz >= 1 || (gz >= -2 && (gx <= -1 || gx >= 1)),
    isTileSolidForDogs: () => false,
    findNearestOrangeSource: (_lx: number, _lz: number, _max: number, out: { lx: number; lz: number }) => {
      out.lx = 0;
      out.lz = 8.0;
      return true;
    },
    findNearbyBeltOrItemTarget: () => null,
    tryStealBeltOrSpilledItemAt: () => null,
    getBeltTileInfo: () => null,
    findPairedTunnelExit: () => null,
    isTunnelMachineAlive: () => false,
    resolveSplitterOutputTile: () => null,
    spawnProtectedRecoveryItem: () => true,
  };

  let enteredReverse = false;
  let returnedToForward = false;
  let minCabooseZ = view.z[activeNodes - 1];
  const startCabooseZ = minCabooseZ;

  for (let step = 0; step < 75; step++) {
    system.step(0.05, ctx);
    const cabZ = view.z[activeNodes - 1];
    if (cabZ < minCabooseZ) minCabooseZ = cabZ;
    if (dog.walkDir === -1) {
      enteredReverse = true;
    } else if (enteredReverse && dog.walkDir === 1) {
      returnedToForward = true;
    }
    // Dog must NEVER jump into water
    assert.ok(view.y[0] <= 0.45, 'Dog must never climb-jump into water dead-ends');
  }

  assert.equal(enteredReverse, true, 'Stuck long Sausage Dog must smoothly shift into reverse (walkDir = -1)');
  assert.equal(returnedToForward, true, 'After backing out, Sausage Dog must shift cleanly back to forward locomotion');
  assert.ok(
    minCabooseZ < startCabooseZ - 1.2,
    `Reversing caboose must genuinely back out of dead-end (startZ=${startCabooseZ.toFixed(2)}, minZ=${minCabooseZ.toFixed(2)})`
  );

  // Verify renderer reverses leg kinematics when walkDir === -1 vs +1
  const writer: CapytorioSharedItemPoolWriter = { pushItemInstance: () => {} };
  const renderer = new CapytorioSausageDogRenderer();
  const legMesh = renderer.root.getObjectByName('SausageDogLegs') as THREE.InstancedMesh;
  assert.ok(legMesh);
  dog.gaitPhase = 1.1;
  dog.yaw = 0;
  for (let n = 0; n < activeNodes; n++) {
    view.x[n] = 0;
    view.z[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    view.y[n] = 0;
    view.yaw[n] = 0;
  }
  const mFwd = new THREE.Matrix4();
  const mRev = new THREE.Matrix4();
  const eFwd = new THREE.Euler();
  const eRev = new THREE.Euler();

  dog.walkDir = 1;
  renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.016, 0.2, true, 26);
  legMesh.getMatrixAt(0, mFwd);
  eFwd.setFromRotationMatrix(mFwd, 'YXZ');

  dog.walkDir = -1;
  renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.016, 0.2, true, 26);
  legMesh.getMatrixAt(0, mRev);
  eRev.setFromRotationMatrix(mRev, 'YXZ');

  assert.ok(
    Math.abs(eFwd.x - eRev.x) > 0.15 && Math.sign(eFwd.x) !== Math.sign(eRev.x),
    `Reverse walking must invert limb swing direction (fwd=${eFwd.x.toFixed(3)}, rev=${eRev.x.toFixed(3)})`
  );
  renderer.dispose();
});

test('Sausage Dogs realistically jump onto and climb over other Sausage Dogs and solid obstacles in 3D to get unstuck', () => {
  const system = new CapytorioSausageDogSystem();
  system.spawnTestRaid(0, 0, {
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
  });
  const dogs = system.getActiveDogs();
  if (dogs.length < 2) {
    system.spawnTestRaid(5, 5, {
      isTileWater: () => false,
      isTileSolidForDogs: () => false,
    });
  }
  assert.ok(dogs.length >= 2);
  const dogA = dogs[0];
  const dogB = dogs[1];
  (dogs as unknown as Array<typeof dogA>).splice(2);
  const viewA = system.getDogSpineViews(dogA.id);
  const viewB = system.getDogSpineViews(dogB.id);
  assert.ok(viewA && viewB);

  for (const d of [dogA, dogB]) {
    d.stolenItems.length = 0;
    for (let i = 0; i < 6; i++) d.stolenItems.push('orange');
    d.bodySegments = 1 + d.stolenItems.length;
    d.maxSegments = Math.max(d.maxSegments, d.bodySegments + 2);
  }
  const nodesA = computeSausageDogSpineNodeCount(dogA.stolenItems.length);
  const nodesB = computeSausageDogSpineNodeCount(dogB.stolenItems.length);
  (viewA as { nodeCount: number }).nodeCount = nodesA;
  (viewB as { nodeCount: number }).nodeCount = nodesB;

  for (let n = 0; n < nodesA; n++) {
    viewA.x[n] = 0;
    viewA.z[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    viewA.y[n] = 0;
    viewA.yaw[n] = 0;
  }
  dogA.lx = viewA.x[0];
  dogA.ly = 0;
  dogA.lz = viewA.z[0];
  dogA.yaw = 0;

  const placeDogBBarrier = (): void => {
    for (let n = 0; n < nodesB; n++) {
      viewB.x[n] = 3.2 - n * SAUSAGE_DOG_SEG_SPACING_M;
      viewB.z[n] = 1.35;
      viewB.y[n] = 0;
      viewB.yaw[n] = Math.PI * 0.5;
    }
    dogB.lx = viewB.x[0];
    dogB.ly = 0;
    dogB.lz = viewB.z[0];
    dogB.yaw = Math.PI * 0.5;
  };
  placeDogBBarrier();

  const ctx = {
    heroLx: -40,
    heroLy: 0,
    heroLz: -40,
    heroInVehicle: false,
    factoryActivityScore: 20,
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
    findNearestOrangeSource: (lx: number, _lz: number, _max: number, out: { lx: number; lz: number }) => {
      if (Math.abs(lx) < 1.5) {
        out.lx = 0;
        out.lz = 7.5;
        return true;
      }
      return false;
    },
    findNearbyBeltOrItemTarget: () => null,
    tryStealBeltOrSpilledItemAt: () => null,
    getBeltTileInfo: () => null,
    findPairedTunnelExit: () => null,
    isTunnelMachineAlive: () => false,
    resolveSplitterOutputTile: () => null,
    spawnProtectedRecoveryItem: () => true,
  };

  let peakHeadY = 0;
  let peakMidBodyY = 0;
  let crossedOverDogB = false;

  const writer: CapytorioSharedItemPoolWriter = { pushItemInstance: () => {} };
  const renderer = new CapytorioSausageDogRenderer();
  let renderedArchVerified = false;

  for (let step = 0; step < 90; step++) {
    placeDogBBarrier();
    system.step(0.05, ctx);
    if (viewA.y[0] > peakHeadY) peakHeadY = viewA.y[0];
    if (viewA.y[2] > peakMidBodyY) peakMidBodyY = viewA.y[2];
    if (dogA.lz > 2.6) crossedOverDogB = true;

    // Verify 3D arched body tube and head pitch mid-climb
    if (!renderedArchVerified && viewA.y[0] >= SAUSAGE_DOG_CLIMB_OVER_DOG_Y * 0.8 && viewA.y[2] > 0.2) {
      renderer.sync(system, writer, CAPYTORIO_WORLD_ORIGIN_X + dogA.lx, CAPYTORIO_WORLD_ORIGIN_Z + dogA.lz, 0.016, step * 0.05, true, 26);
      const internal = renderer as unknown as {
        headMesh: THREE.InstancedMesh;
        bodyPool: Array<{
          bodyPositions: Float32Array;
          bodyMesh: THREE.Mesh;
        }>;
      };
      const headMat = new THREE.Matrix4();
      const headEuler = new THREE.Euler();
      internal.headMesh.getMatrixAt(0, headMat);
      headEuler.setFromRotationMatrix(headMat, 'YXZ');
      assert.ok(headMat.elements[13] >= SAUSAGE_DOG_CLIMB_OVER_DOG_Y * 0.8);
      assert.ok(Math.abs(headEuler.x) > 0.01, 'Climbing head must pitch along 3D arch slope');
      const visA = internal.bodyPool[0];
      const ringVerts = SAUSAGE_DOG_TUBE_RING_VERTS;
      const totalRings = (nodesA - 1) * SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN + 1;
      let headRingAvgY = 0;
      let tailRingAvgY = 0;
      const tailRingBase = (totalRings - 1) * ringVerts;
      for (let s = 0; s < SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS; s++) {
        headRingAvgY += visA.bodyPositions[s * 3 + 1];
        tailRingAvgY += visA.bodyPositions[(tailRingBase + s) * 3 + 1];
      }
      headRingAvgY /= SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS;
      tailRingAvgY /= SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS;
      const baseCenterY = SAUSAGE_DOG_BODY_CENTER_Y * SAUSAGE_DOG_VISUAL_SCALE;
      assert.ok(
        Math.abs(headRingAvgY - (baseCenterY + Math.max(0, viewA.y[0]))) < 0.08,
        `Tube head ring must attach cleanly to chest height sY[0] (ringY=${headRingAvgY.toFixed(3)}, expected=${(baseCenterY + Math.max(0, viewA.y[0])).toFixed(3)})`
      );
      assert.ok(
        Math.abs(tailRingAvgY - (baseCenterY + Math.max(0, viewA.y[nodesA - 1]))) < 0.08,
        `Tube tail ring must attach cleanly to rump height sY[last] without detaching (ringY=${tailRingAvgY.toFixed(3)}, expected=${(baseCenterY + Math.max(0, viewA.y[nodesA - 1])).toFixed(3)})`
      );
      let maxTubeY = -Infinity;
      const vertCount = visA.bodyMesh.geometry.drawRange.count > 0 ? totalRings * ringVerts : 0;
      for (let v = 0; v < vertCount; v++) {
        const y = visA.bodyPositions[v * 3 + 1];
        if (y > maxTubeY) maxTubeY = y;
      }
      assert.ok(
        maxTubeY > baseCenterY + 0.65,
        `3D body tube must arch visibly upward while climbing (maxTubeY=${maxTubeY.toFixed(3)}m)`
      );
      renderedArchVerified = true;
    }
  }
  renderer.dispose();

  assert.equal(renderedArchVerified, true, 'Mid-climb 3D arched tube & pitch verification must execute');
  assert.ok(
    peakHeadY >= SAUSAGE_DOG_CLIMB_OVER_DOG_Y,
    `Dog A must jump high enough to climb onto Dog B (peakHeadY=${peakHeadY.toFixed(3)}m)`
  );
  assert.ok(
    peakMidBodyY >= 0.35,
    `Dog A trailing torso segments must arch up over Dog B in 3D (peakMidBodyY=${peakMidBodyY.toFixed(3)}m)`
  );
  assert.equal(crossedOverDogB, true, 'Dog A must climb cleanly over Dog B to the far side');
  assert.ok(
    viewA.y[0] <= 0.15,
    `Dog A must land smoothly back on meadow ground after climbing over (endY=${viewA.y[0].toFixed(3)}m)`
  );

  // Also verify jumping and climbing cleanly over a solid factory obstacle when triggered
  const dogC = dogA;
  dogC.lx = 0;
  dogC.lz = 0;
  dogC.ly = 0;
  dogC.yaw = 0;
  for (let n = 0; n < nodesA; n++) {
    viewA.x[n] = 0;
    viewA.z[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    viewA.y[n] = 0;
    viewA.supportY[n] = 0;
    viewA.yaw[n] = 0;
  }
  system.triggerDogClimbJump(dogC, SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y);

  const obsCtx = {
    ...ctx,
    findNearestOrangeSource: (_lx: number, _lz: number, _max: number, out: { lx: number; lz: number }) => {
      out.lx = 0;
      out.lz = 8.5;
      return true;
    },
    isTileSolidForDogs: (gx: number, gz: number) => gx === 0 && gz === 1,
  };
  let peakObsY = 0;
  for (let step = 0; step < 50; step++) {
    system.step(0.05, obsCtx);
    if (viewA.y[0] > peakObsY) peakObsY = viewA.y[0];
  }
  assert.ok(
    peakObsY >= SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y,
    `Dog must vault above solid obstacle deck height (peakObsY=${peakObsY.toFixed(3)}m)`
  );
  assert.ok(
    dogC.lz > 3.5,
    `Dog must climb cleanly over the solid machine obstacle to the far side (endZ=${dogC.lz.toFixed(2)}m)`
  );
});

function findDryClearBlock(
  engine: CapytorioFactoryEngine,
  width: number,
  height: number
): { gx: number; gz: number } {
  for (let gz = -24; gz <= 24; gz++) {
    for (let gx = -24; gx <= 24; gx++) {
      let ok = true;
      for (let dx = 0; dx < width && ok; dx++) {
        for (let dz = 0; dz < height && ok; dz++) {
          if (
            engine.isTileWater(gx + dx, gz + dz) ||
            engine.hasTreeAt(gx + dx, gz + dz) ||
            engine.getMachineAt(gx + dx, gz + dz)
          ) {
            ok = false;
          }
        }
      }
      if (ok) return { gx, gz };
    }
  }
  throw new Error(`Could not find dry clear ${width}x${height} block`);
}

test('Belt jamming blocks upstream belts and inserters via zero-alloc numeric set, and clears immediately when Peaceful or Autopilot-paused', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  const base = findDryClearBlock(engine, 6, 5);
  const bx = base.gx + 1;
  const bz = base.gz + 1;

  // Upstream belt (bx, bz) -> jammed belt (bx+1, bz), plus burner inserter at (bx+1, bz+1) facing North
  // picking iron_plate from Iron chest at (bx+1, bz+2) and dropping onto (bx+1, bz).
  assert.equal(engine.placeMachine('transport_belt', bx, bz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', bx + 1, bz, 1).ok, true);
  assert.equal(engine.placeMachine('burner_inserter', bx + 1, bz + 1, 0).ok, true);
  assert.equal(engine.placeMachine('iron_chest', bx + 1, bz + 2, 0).ok, true);

  const beltUp = engine.getMachineAt(bx, bz)!;
  const beltJammed = engine.getMachineAt(bx + 1, bz)!;
  const inserter = engine.getMachineAt(bx + 1, bz + 1)!;
  const chest = engine.getMachineAt(bx + 1, bz + 2)!;

  inserter.inputBuffer.coal = 5;
  chest.outputBuffer.iron_plate = 10;

  // Place a raiding Sausage Dog squarely on belt (bx+1, bz) and verify zero-alloc jam registration
  dogSystem.hydrate({
    kennels: [
      {
        id: 1,
        gx: bx + 20,
        gz: bz,
        factionId: 'capys_world-meadow',
        cooldownSec: 20,
        activeDogIds: [1],
        sleeping: false,
      },
    ],
    dogs: [
      {
        id: 1,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: (bx + 1) * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: bz * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // First step populates beltJamPacked for (bx+1, bz); then load upstream belt and chest
  engine.setHeroRuntimeState((bx + 1) * CAPYTORIO_TILE_SIZE, bz * CAPYTORIO_TILE_SIZE);
  engine.step(0.05);

  assert.equal(dogSystem.isBeltTileJammedAt(bx + 1, bz), true, 'numeric isBeltTileJammedAt must report jammed tile');
  assert.equal(
    dogSystem.isBeltTileJammed(`${bx + 1},${bz}`),
    true,
    'string isBeltTileJammed compatibility method must match numeric set'
  );
  assert.equal(dogSystem.getSnapshot().jammedBeltTileCount >= 1, true);

  beltUp.beltItems.push({ uid: 9001, item: 'iron_plate', progress: 0.96, lane: 0 });
  const chestBefore = chest.outputBuffer.iron_plate ?? 0;

  // Step multiple ticks while dog jams (bx+1, bz): upstream belt & inserter must NEVER stuff items onto jammed tile
  for (let i = 0; i < 8; i++) {
    const dog = dogSystem.getActiveDogs()[0];
    dog.lx = (bx + 1) * CAPYTORIO_TILE_SIZE;
    dog.lz = bz * CAPYTORIO_TILE_SIZE;
    engine.step(0.05);
  }
  assert.equal(
    beltJammed.beltItems.length,
    0,
    'upstream belt and inserter must NOT insert items onto a dog-jammed belt tile'
  );
  assert.equal(
    beltUp.beltItems.length,
    1,
    'upstream belt item must remain held back behind jammed belt tile'
  );
  assert.equal(
    chest.outputBuffer.iron_plate,
    chestBefore,
    'inserter must NOT pull from chest while drop target belt tile is jammed'
  );

  // Toggling Peaceful mode MUST immediately clear beltJamPacked even before stepping,
  // and keep jammedBeltTileCount === 0 while retreating dogs cross belts
  engine.peacefulSausageDogs = true;
  assert.equal(
    dogSystem.getSnapshot().jammedBeltTileCount,
    0,
    'Peaceful mode must clear belt jams immediately before next step'
  );
  for (let i = 0; i < 6; i++) {
    const dog = dogSystem.getActiveDogs()[0];
    if (dog) {
      dog.lx = (bx + 1) * CAPYTORIO_TILE_SIZE;
      dog.lz = bz * CAPYTORIO_TILE_SIZE;
    }
    engine.step(0.05);
    assert.equal(
      dogSystem.getSnapshot().jammedBeltTileCount,
      0,
      'Peaceful retreating dog walking across belts must never jam belts'
    );
  }
  assert.ok(
    beltJammed.beltItems.length >= 1 || engine.getMachineAt(bx, bz)!.beltItems.length === 0,
    'un-jammed belt must immediately resume accepting upstream belt items'
  );

  // Same guarantee for Autopilot tutorial pause
  engine.peacefulSausageDogs = false;
  const dog2 = dogSystem.getActiveDogs()[0];
  if (dog2) {
    dog2.state = 'raiding';
    dog2.lx = (bx + 1) * CAPYTORIO_TILE_SIZE;
    dog2.lz = bz * CAPYTORIO_TILE_SIZE;
  }
  engine.step(0.05);
  assert.equal(dogSystem.isBeltTileJammedAt(bx + 1, bz), true);
  engine.tutorialSausageDogPause = true;
  assert.equal(
    dogSystem.getSnapshot().jammedBeltTileCount,
    0,
    'Autopilot tutorial pause must clear belt jams immediately'
  );
  engine.step(0.05);
  assert.equal(
    dogSystem.getSnapshot().jammedBeltTileCount,
    0,
    'Autopilot paused retreating dog must keep beltJamPacked strictly empty'
  );
});

test('Consecutive collinear underground belt pairs enforce upstream chain parity so Exit1 never falsely sucks dogs into Entry2', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  const base = findDryClearBlock(engine, 12, 3);
  const y = base.gz + 1;
  const x0 = base.gx + 1;

  // Pair 1: Entry1 (x0, y) -> Exit1 (x0+3, y); 2-tile surface gap; Pair 2: Entry2 (x0+6, y) -> Exit2 (x0+9, y)
  // Notice dist(Exit1, Entry2) = 3 <= maxSpan(5), which previously fooled naive forward-only scanning!
  assert.equal(engine.placeMachine('underground_belt', x0, y, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', x0 + 3, y, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', x0 + 6, y, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', x0 + 9, y, 1).ok, true);

  // 1. Place dog facing East directly on Exit1 (x0+3, y) -> MUST NOT enter underground state!
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 21,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: (x0 + 3) * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: y * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  engine.setHeroRuntimeState((x0 + 10) * CAPYTORIO_TILE_SIZE, y * CAPYTORIO_TILE_SIZE);
  engine.step(0.05);
  const dogOnExit1 = dogSystem.getActiveDogs()[0];
  assert.notEqual(
    dogOnExit1.state,
    'underground',
    'Exit1 (odd upstream parity) must NEVER suck a dog across the surface gap into Entry2'
  );

  // 2. Place dog facing East directly on Entry2 (x0+6, y) -> MUST pair cleanly with Exit2 (x0+9, y)!
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 22,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: (x0 + 6) * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: y * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  engine.step(0.05);
  const dogOnEntry2 = dogSystem.getActiveDogs()[0];
  assert.equal(dogOnEntry2.state, 'underground', 'Entry2 (even upstream parity) must suck dog underground');
  assert.equal(dogOnEntry2.undergroundTransit?.entryGx, x0 + 6);
  assert.equal(dogOnEntry2.undergroundTransit?.exitGx, x0 + 9);
});

test('Splitter dog chute rejects both-blocked exits without toggling, falls back to open lane when prioritized lane is blocked, and honors splitterOutputPriority', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  const base = findDryClearBlock(engine, 6, 5);
  const sx = base.gx + 2;
  const sz = base.gz + 1;
  assert.equal(engine.placeMachine('splitter', sx, sz, 1).ok, true);
  const splitter = engine.getMachineAt(sx, sz)!;
  const ports = computeSplitterPortsInto(splitter.gx, splitter.gz, splitter.dir, {
    leftGx: 0,
    leftGz: 0,
    rightGx: 0,
    rightGz: 0,
    leftOutGx: 0,
    leftOutGz: 0,
    rightOutGx: 0,
    rightOutGz: 0,
  });

  // 1. Both output tiles blocked by Stone walls -> dog never enters splitter, toggle never mutates, zero whoosh SFX
  assert.equal(engine.placeMachine('stone_wall', ports.leftOutGx, ports.leftOutGz, 0).ok, true);
  assert.equal(engine.placeMachine('stone_wall', ports.rightOutGx, ports.rightOutGz, 0).ok, true);
  splitter.splitterToggle = 0;

  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 31,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: sx * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: sz * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  let whooshes = 0;
  engine.setHeroRuntimeState((sx + 5) * CAPYTORIO_TILE_SIZE, sz * CAPYTORIO_TILE_SIZE);
  engine.step(0.05, {
    onDogTunnelWhoosh: () => {
      whooshes++;
    },
  });
  assert.notEqual(dogSystem.getActiveDogs()[0].state, 'splitter', 'both-blocked splitter must reject dog entry');
  assert.equal(splitter.splitterToggle, 0, 'both-blocked splitter must NOT mutate splitterToggle');
  assert.equal(whooshes, 0, 'both-blocked splitter must NOT fire whoosh SFX');

  // 2. Single-blocked fallback: unblock RIGHT output, keep LEFT blocked, set priority='left' -> must fall back to RIGHT!
  engine.demolishAt(ports.rightOutGx, ports.rightOutGz);
  splitter.splitterOutputPriority = 'left';
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 32,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: sx * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: sz * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  engine.step(0.05);
  assert.equal(dogSystem.getActiveDogs()[0].state, 'splitter', 'single-open splitter must accept dog');
  for (let i = 0; i < 12 && dogSystem.getActiveDogs()[0].state === 'splitter'; i++) {
    engine.step(0.05);
  }
  const emergedRight = dogSystem.getActiveDogs()[0];
  assert.equal(
    Math.round(emergedRight.lz / CAPYTORIO_TILE_SIZE),
    ports.rightOutGz,
    'single-blocked splitter must fall back to the open right lane even when priority points to blocked left'
  );

  // 3. Both outputs open: honor splitterOutputPriority 'left' and 'right' without mutating splitterToggle
  engine.demolishAt(ports.leftOutGx, ports.leftOutGz);
  for (const prio of ['left', 'right'] as const) {
    splitter.splitterOutputPriority = prio;
    splitter.splitterToggle = 0;
    dogSystem.hydrate({
      kennels: [],
      dogs: [
        {
          id: prio === 'left' ? 33 : 34,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: sx * CAPYTORIO_TILE_SIZE,
          ly: 0,
          lz: sz * CAPYTORIO_TILE_SIZE,
          yaw: Math.PI * 0.5,
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 1,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: [],
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });
    engine.step(0.05);
    assert.equal(dogSystem.getActiveDogs()[0].state, 'splitter');
    assert.equal(splitter.splitterToggle, 0, `priority='${prio}' must not mutate splitterToggle`);
    for (let i = 0; i < 12 && dogSystem.getActiveDogs()[0].state === 'splitter'; i++) {
      engine.step(0.05);
    }
    const expectedGz = prio === 'left' ? ports.leftOutGz : ports.rightOutGz;
    assert.equal(
      Math.round(dogSystem.getActiveDogs()[0].lz / CAPYTORIO_TILE_SIZE),
      expectedGz,
      `priority='${prio}' must route dog to ${prio} output lane`
    );
  }
});

test('engine.isGateOpen(m) allows Hero/Vehicles/Smart-Drag through open Gates while remaining strictly solid for Sausage Dogs', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  const base = findDryClearBlock(engine, 5, 5);
  const gx = base.gx + 2;
  const gz = base.gz + 2;
  assert.equal(engine.placeMachine('gate', gx, gz, 0).ok, true);
  const gate = engine.getMachineAt(gx, gz)!;

  // 1. Hero far away + Sausage Dog right next to Gate -> Gate stays CLOSED
  engine.setHeroRuntimeState((gx + 30) * CAPYTORIO_TILE_SIZE, gz * CAPYTORIO_TILE_SIZE);
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 41,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: (gx - 1) * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: gz * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  for (let i = 0; i < 10; i++) engine.step(0.05);
  assert.equal(engine.isGateOpen(gate), false, 'Gate must NOT open for Sausage Dogs');
  assert.equal(engine.isTileSolidForVehicles(gx, gz), true, 'Closed Gate blocks Vehicles');
  assert.equal(engine.isTileSolidForDogs(gx, gz), true, 'Closed Gate blocks Sausage Dogs');

  // 2. Hero approaches Gate -> Gate opens smoothly (isGateOpen === true), Vehicles/Smart-Drag pass, Dogs stay blocked!
  engine.setHeroRuntimeState((gx + 1) * CAPYTORIO_TILE_SIZE, gz * CAPYTORIO_TILE_SIZE);
  for (let i = 0; i < 15; i++) engine.step(0.05);
  assert.equal(engine.isGateOpen(gate), true, 'Gate must open for nearby Capybara Hero');
  assert.equal(engine.isTileSolidForVehicles(gx, gz), false, 'Open Gate is passable for Vehicles');
  assert.equal(engine.isTileSolidForDogs(gx, gz), true, 'Open Gate remains strictly solid for Sausage Dogs');
  assert.equal(
    engine.resolveSolidMachinePush(
      gx * CAPYTORIO_TILE_SIZE,
      gz * CAPYTORIO_TILE_SIZE,
      SAUSAGE_DOG_HEAD_RADIUS_M,
      createCirclePushScratch()
    ),
    true,
    'Open Gate rounded-AABB push-out remains strictly solid for Sausage Dogs'
  );
  assert.equal(engine.isGateOpen(null), false);
});

test('Starter and Coal Power tutorial runners sync tutorialSausageDogPause across pause/undo/reset, and occupancy updates mark machineListDirty', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.peacefulSausageDogs = false;
  const host = {
    getHeroLocalPos(out: { x: number; z: number }) {
      out.x = engine.heroLocalX;
      out.z = engine.heroLocalZ;
    },
  };

  // 1. Starter Tutorial Runner lifecycle
  const starter = new CapytorioStarterTutorialRunner(engine, host);
  const startSnap = starter.start();
  assert.equal(startSnap.status, 'running');
  assert.equal(engine.tutorialSausageDogPause, true, 'running Starter tutorial pauses Sausage Dogs');
  assert.equal(dogSystem.isAutopilotTutorialActive(), true);

  starter.pause();
  assert.equal(starter.getStatus(), 'paused');
  assert.equal(engine.tutorialSausageDogPause, false, 'pause() must clear tutorialSausageDogPause');

  starter.resume();
  assert.equal(engine.tutorialSausageDogPause, true, 'resume() must re-enable tutorialSausageDogPause');

  starter.pauseByManualInput();
  assert.equal(starter.getStatus(), 'paused_by_input');
  assert.equal(engine.tutorialSausageDogPause, false, 'pauseByManualInput() must clear tutorialSausageDogPause');

  // Resume, place a quick building via engine to ensure undo stack has an entry, then undoLastStep()
  starter.resume();
  assert.equal(engine.tutorialSausageDogPause, true);
  engine.freeBuildMode = true;
  const clearTile = findDryClearBlock(engine, 2, 2);
  assert.equal(engine.placeMachine('transport_belt', clearTile.gx, clearTile.gz, 0).ok, true);
  const undoRes = starter.undoLastStep();
  assert.equal(undoRes.ok, true);
  assert.equal(starter.getStatus(), 'paused');
  assert.equal(engine.tutorialSausageDogPause, false, 'undoLastStep() must clear tutorialSausageDogPause');

  // Resume and then resetToBlankStarterField() -> dogSystem.reset() MUST clear autopilotPaused!
  starter.resume();
  assert.equal(engine.tutorialSausageDogPause, true);
  engine.resetToBlankStarterField();
  assert.equal(
    engine.tutorialSausageDogPause,
    false,
    'resetToBlankStarterField() must clear dogSystem.autopilotPaused'
  );
  assert.equal(dogSystem.isAutopilotTutorialActive(), false);

  // 2. Coal Power Tutorial Runner lifecycle
  const coal = new CapytorioCoalPowerTutorialRunner(engine, host);
  const coalSnap = coal.start();
  assert.equal(coalSnap.status, 'running');
  assert.equal(engine.tutorialSausageDogPause, true, 'running Coal Power tutorial pauses Sausage Dogs');

  coal.pause();
  assert.equal(engine.tutorialSausageDogPause, false, 'Coal Power pause() must clear tutorialSausageDogPause');

  coal.resume();
  assert.equal(engine.tutorialSausageDogPause, true);

  coal.pauseByManualInput();
  assert.equal(
    engine.tutorialSausageDogPause,
    false,
    'Coal Power pauseByManualInput() must clear tutorialSausageDogPause'
  );

  coal.resume();
  coal.stop();
  assert.equal(engine.tutorialSausageDogPause, false, 'Coal Power stop() must clear tutorialSausageDogPause');

  // 3. Blocker 1: rotateMachineAt dirties machineListDirty via occupancy register/unregister
  engine.freeBuildMode = true;
  const rotBlock = findDryClearBlock(engine, 4, 4);
  assert.equal(engine.placeMachine('splitter', rotBlock.gx + 1, rotBlock.gz + 1, 0).ok, true);
  engine.step(0.05); // flushes machineListDirty to false
  assert.equal(
    (engine as unknown as { machineListDirty: boolean }).machineListDirty,
    false,
    'step() should flush machineListDirty'
  );
  assert.equal(engine.rotateMachineAt(rotBlock.gx + 1, rotBlock.gz + 1), 1);
  assert.equal(
    (engine as unknown as { machineListDirty: boolean }).machineListDirty,
    true,
    'rotateMachineAt() must set machineListDirty via occupancy update'
  );
});

test('Underground exit emerged surface nodes maintain full rounded-AABB wall clearance on every emergence tick', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  const base = findDryClearBlock(engine, 7, 5);
  const entryGx = base.gx + 1;
  const exitGx = base.gx + 3;
  const wallGx = base.gx + 4;
  const gz = base.gz + 2;

  assert.equal(engine.placeMachine('underground_belt', entryGx, gz, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', exitGx, gz, 1).ok, true);
  assert.equal(engine.placeMachine('stone_wall', wallGx, gz, 0).ok, true);
  const entryM = engine.getMachineAt(entryGx, gz)!;
  const exitM = engine.getMachineAt(exitGx, gz)!;
  const wallMinX = wallGx * CAPYTORIO_TILE_SIZE - CAPYTORIO_TILE_SIZE * 0.5;

  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 51,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'underground',
        lx: exitGx * CAPYTORIO_TILE_SIZE - 0.5,
        ly: -0.9,
        lz: gz * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 6,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate', 'iron_plate', 'iron_plate'],
        undergroundTransit: {
          entryMachineId: entryM.id,
          exitMachineId: exitM.id,
          entryGx,
          entryGz: gz,
          exitGx,
          exitGz: gz,
          dir: 1,
          variantItemId: 'underground_belt',
          speedMetersPerSec: 4.125,
          progressMeters: 4.5,
          totalSpanMeters: (exitGx - entryGx) * CAPYTORIO_TILE_SIZE,
        },
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  engine.setHeroRuntimeState((wallGx + 3) * CAPYTORIO_TILE_SIZE, gz * CAPYTORIO_TILE_SIZE);
  const pushScratch = createCirclePushScratch();
  let sawUndergroundTick = false;
  for (let tick = 0; tick < 80; tick++) {
    engine.step(0.05);
    const dog = dogSystem.getActiveDogs()[0];
    if (dog.state === 'underground') sawUndergroundTick = true;
    const spine = dogSystem.getDogSpineViews(dog.id)!;
    for (let i = 0; i < spine.nodeCount; i++) {
      if (spine.y[i] <= -0.35) continue;
      const rN = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
      assert.equal(
        engine.resolveSolidMachinePush(spine.x[i], spine.z[i], rN - 1e-3, pushScratch),
        false,
        `tick ${tick} emerged node[${i}] clipped adjacent solid wall rounded-AABB at (${spine.x[i].toFixed(3)}, ${spine.z[i].toFixed(3)})`
      );
      const sameRow = Math.abs(spine.z[i] - gz * CAPYTORIO_TILE_SIZE) < CAPYTORIO_TILE_SIZE * 0.3;
      if (sameRow) {
        assert.ok(
          spine.x[i] <= wallMinX - rN + 1e-3,
          `tick ${tick} emerged node[${i}] clipped wall flat face (x=${spine.x[i].toFixed(3)} > max ${(wallMinX - rN).toFixed(3)})`
        );
      }
    }
    if (dog.state !== 'underground' && tick > 15) break;
  }
  assert.equal(sawUndergroundTick, true, 'must observe intermediate underground emergence ticks');
});

test('Splitter cross-lane slide next to walled output lane reaches open lane with zero wall AABB penetration across all 4 cardinal directions', () => {
  const pushScratch = createCirclePushScratch();
  const portsScratch = {
    leftGx: 0,
    leftGz: 0,
    rightGx: 0,
    rightGz: 0,
    leftOutGx: 0,
    leftOutGz: 0,
    rightOutGx: 0,
    rightOutGz: 0,
  };
  const dirDx = [0, 1, 0, -1] as const;
  const dirDz = [-1, 0, 1, 0] as const;

  for (let dir = 0; dir < 4; dir++) {
    for (const wallSide of ['left', 'right'] as const) {
      const { engine, dogSystem } = createEngineWithDogs();
      engine.freeBuildMode = true;
      engine.peacefulSausageDogs = false;
      engine.tutorialSausageDogPause = false;

      const base = findDryClearBlock(engine, 9, 9);
      const sx = base.gx + 4;
      const sz = base.gz + 4;
      assert.equal(
        engine.placeMachine('splitter', sx, sz, dir as 0 | 1 | 2 | 3).ok,
        true,
        `place splitter dir=${dir}`
      );
      const splitter = engine.getMachineAt(sx, sz)!;
      const ports = computeSplitterPortsInto(splitter.gx, splitter.gz, splitter.dir, portsScratch);

      const wallGx = wallSide === 'left' ? ports.leftOutGx : ports.rightOutGx;
      const wallGz = wallSide === 'left' ? ports.leftOutGz : ports.rightOutGz;
      const openOutGx = wallSide === 'left' ? ports.rightOutGx : ports.leftOutGx;
      const openOutGz = wallSide === 'left' ? ports.rightOutGz : ports.leftOutGz;
      const entryGx = wallSide === 'left' ? ports.leftGx : ports.rightGx;
      const entryGz = wallSide === 'left' ? ports.leftGz : ports.rightGz;

      assert.equal(engine.placeMachine('stone_wall', wallGx, wallGz, 0).ok, true);
      splitter.splitterOutputPriority = wallSide;

      const yaw = Math.atan2(dirDx[dir], dirDz[dir]);
      // Start near the forward edge of the walled splitter tile to stress-test AABB clearance
      const startLx = (entryGx + dirDx[dir] * 0.3) * CAPYTORIO_TILE_SIZE;
      const startLz = (entryGz + dirDz[dir] * 0.3) * CAPYTORIO_TILE_SIZE;
      dogSystem.hydrate({
        kennels: [],
        dogs: [
          {
            id: 60 + dir * 2 + (wallSide === 'right' ? 1 : 0),
            kennelId: 0,
            prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
            tier: 'small',
            state: 'raiding',
            lx: startLx,
            ly: 0,
            lz: startLz,
            yaw,
            gaitPhase: 0,
            naturalSegments: 1,
            maxSegments: 24,
            bodySegments: 5,
            segmentHp: 35,
            damageAccum: 0,
            stolenItems: ['iron_plate', 'iron_plate', 'iron_plate', 'iron_plate'],
          },
        ],
        activityScore: 50,
        evolutionFactor: 0.1,
        peacefulMode: false,
      });

      engine.setHeroRuntimeState(
        (openOutGx + dirDx[dir] * 4) * CAPYTORIO_TILE_SIZE,
        (openOutGz + dirDz[dir] * 4) * CAPYTORIO_TILE_SIZE
      );

      let enteredSplitter = false;
      let exitedSplitter = false;
      let reachedOpenLane = false;
      for (let tick = 0; tick < 20; tick++) {
        engine.step(0.05);
        const dog = dogSystem.getActiveDogs()[0];
        if (dog.state === 'splitter') enteredSplitter = true;
        else if (enteredSplitter && !exitedSplitter) {
          exitedSplitter = true;
          const outGx = Math.round(dog.lx / CAPYTORIO_TILE_SIZE);
          const outGz = Math.round(dog.lz / CAPYTORIO_TILE_SIZE);
          const lateralMatch =
            dir === 0 || dir === 2 ? outGx === openOutGx : outGz === openOutGz;
          reachedOpenLane = lateralMatch;
        }

        const spine = dogSystem.getDogSpineViews(dog.id)!;
        for (let i = 0; i < spine.nodeCount; i++) {
          const rN = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
          assert.equal(
            engine.resolveSolidMachinePush(spine.x[i], spine.z[i], rN - 1e-3, pushScratch),
            false,
            `dir=${dir} wallSide=${wallSide} tick=${tick} state=${dog.state} node[${i}] clipped wall AABB at (${spine.x[i].toFixed(3)}, ${spine.z[i].toFixed(3)})`
          );
        }
        if (exitedSplitter) break;
      }

      assert.equal(enteredSplitter, true, `dir=${dir} wallSide=${wallSide}: must enter splitter`);
      assert.equal(exitedSplitter, true, `dir=${dir} wallSide=${wallSide}: must exit splitter`);
      assert.equal(
        reachedOpenLane,
        true,
        `dir=${dir} wallSide=${wallSide}: must reach open output lane without snagging`
      );
    }
  }
});

test('Mid-squeeze walling of chosen splitter output lane immediately aborts splitter state with zero wall AABB penetration', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  const base = findDryClearBlock(engine, 8, 8);
  const sx = base.gx + 3;
  const sz = base.gz + 3;
  assert.equal(engine.placeMachine('splitter', sx, sz, 0).ok, true);
  const splitter = engine.getMachineAt(sx, sz)!;
  splitter.splitterOutputPriority = 'left';
  const ports = computeSplitterPortsInto(splitter.gx, splitter.gz, splitter.dir, {
    leftGx: 0,
    leftGz: 0,
    rightGx: 0,
    rightGz: 0,
    leftOutGx: 0,
    leftOutGz: 0,
    rightOutGx: 0,
    rightOutGz: 0,
  });

  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 71,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: ports.leftGx * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: ports.leftGz * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 5,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate', 'iron_plate'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  engine.setHeroRuntimeState(ports.leftOutGx * CAPYTORIO_TILE_SIZE, (ports.leftOutGz - 4) * CAPYTORIO_TILE_SIZE);

  // Enter splitter and advance 2 ticks mid-squeeze before walling the chosen left output tile
  engine.step(0.05);
  assert.equal(dogSystem.getActiveDogs()[0].state, 'splitter', 'dog must enter splitter state');
  engine.step(0.05);
  assert.equal(dogSystem.getActiveDogs()[0].state, 'splitter', 'dog must still be mid-squeeze');

  // Place Stone wall directly on the chosen output tile mid-squeeze
  assert.equal(engine.placeMachine('stone_wall', ports.leftOutGx, ports.leftOutGz, 0).ok, true);

  const pushScratch = createCirclePushScratch();
  for (let tick = 0; tick < 12; tick++) {
    engine.step(0.05);
    const dog = dogSystem.getActiveDogs()[0];
    if (tick === 0) {
      assert.notEqual(
        dog.state,
        'splitter',
        'mid-squeeze walling of chosen output lane must abort splitter state immediately on next tick'
      );
    }
    const spine = dogSystem.getDogSpineViews(dog.id)!;
    for (let i = 0; i < spine.nodeCount; i++) {
      const rN = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
      assert.equal(
        engine.resolveSolidMachinePush(spine.x[i], spine.z[i], rN - 1e-3, pushScratch),
        false,
        `mid-squeeze wall tick=${tick} node[${i}] clipped newly placed wall AABB at (${spine.x[i].toFixed(3)}, ${spine.z[i].toFixed(3)})`
      );
    }
  }
});

test('Shoreline-pinched wall push-out maintains zero wall AABB penetration and zero water tile entry across emergence and raiding', () => {
  const { engine, dogSystem } = createEngineWithDogs();
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  // Locate a deterministic dry exit tile with shoreline water immediately North (gz - 1)
  // and dry space to the West, East, and South (default map includes (-8, -51) with water at (-8, -52)).
  let exitGx = -8;
  let exitGz = -51;
  const isPinchSite = (gx: number, gz: number): boolean =>
    !engine.isTileWater(gx, gz) &&
    !engine.isTileWater(gx - 2, gz) &&
    !engine.isTileWater(gx - 1, gz) &&
    !engine.isTileWater(gx + 1, gz) &&
    !engine.isTileWater(gx, gz + 1) &&
    engine.isTileWater(gx, gz - 1);

  if (!isPinchSite(exitGx, exitGz)) {
    let found = false;
    for (let r = 5; r <= 90 && !found; r++) {
      for (let gx = -r; gx <= r && !found; gx++) {
        for (let gz = -r; gz <= r && !found; gz++) {
          if (Math.abs(gx) !== r && Math.abs(gz) !== r) continue;
          if (isPinchSite(gx, gz)) {
            exitGx = gx;
            exitGz = gz;
            found = true;
          }
        }
      }
    }
    assert.equal(found, true, 'must locate a dry tile bordering North shoreline water');
  }

  const entryGx = exitGx - 2;
  assert.equal(engine.placeMachine('underground_belt', entryGx, exitGz, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', exitGx, exitGz, 1).ok, true);
  assert.equal(engine.placeMachine('stone_wall', exitGx + 1, exitGz, 0).ok, true);
  assert.equal(engine.placeMachine('stone_wall', exitGx, exitGz + 1, 0).ok, true);
  const entryM = engine.getMachineAt(entryGx, exitGz)!;
  const exitM = engine.getMachineAt(exitGx, exitGz)!;

  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 81,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'underground',
        lx: exitGx * CAPYTORIO_TILE_SIZE - 0.5,
        ly: -0.9,
        lz: exitGz * CAPYTORIO_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 6,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate', 'iron_plate', 'iron_plate'],
        undergroundTransit: {
          entryMachineId: entryM.id,
          exitMachineId: exitM.id,
          entryGx,
          entryGz: exitGz,
          exitGx,
          exitGz,
          dir: 1,
          variantItemId: 'underground_belt',
          speedMetersPerSec: 4.125,
          progressMeters: 4.5,
          totalSpanMeters: (exitGx - entryGx) * CAPYTORIO_TILE_SIZE,
        },
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // Pull the emerged dog Northeast toward the pinched East wall + North shoreline water corner
  engine.setHeroRuntimeState(
    (exitGx + 3) * CAPYTORIO_TILE_SIZE,
    (exitGz - 2) * CAPYTORIO_TILE_SIZE
  );

  const pushScratch = createCirclePushScratch();
  let sawPostEmergenceRaiding = false;
  for (let tick = 0; tick < 90; tick++) {
    engine.step(0.05);
    const dog = dogSystem.getActiveDogs()[0];
    if (dog.state === 'raiding') sawPostEmergenceRaiding = true;
    const spine = dogSystem.getDogSpineViews(dog.id)!;
    for (let i = 0; i < spine.nodeCount; i++) {
      if (spine.y[i] <= -0.35) continue;
      const ngx = Math.round(spine.x[i] / CAPYTORIO_TILE_SIZE);
      const ngz = Math.round(spine.z[i] / CAPYTORIO_TILE_SIZE);
      assert.equal(
        engine.isTileWater(ngx, ngz),
        false,
        `pinch tick=${tick} state=${dog.state} node[${i}] entered water tile (${ngx},${ngz})`
      );
      const rN = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
      assert.equal(
        engine.resolveSolidMachinePush(spine.x[i], spine.z[i], rN - 1e-3, pushScratch),
        false,
        `pinch tick=${tick} state=${dog.state} node[${i}] clipped wall AABB at (${spine.x[i].toFixed(3)}, ${spine.z[i].toFixed(3)})`
      );
    }
  }
  assert.equal(sawPostEmergenceRaiding, true, 'dog must emerge and run post-emergence raiding ticks');
});

test('Sausage Dogs squeeze cleanly sideways between adjacent 3x3 Assemblers and diagonally between corner-touching 2x2 Furnaces, while stone walls stay 100% impenetrable', () => {
  const dogSystem = new CapytorioSausageDogSystem();
  dogSystem.farLodEnabled = false;
  dogSystem.workerPhysicsEnabled = false;
  const engine = new CapytorioFactoryEngine(null, { sausageDogSystem: dogSystem });
  engine.freeBuildMode = true;

  // Subtest A: Two adjacent 3x3 Assembling Machines placed side-by-side along X at gx=6..8 and gx=9..11, gz=2..4.
  // Their shared seam lies at local X = 8.5 * 2.5 = 21.25 m with a 0.48 m passable corridor!
  assert.equal(engine.placeMachine('assembler', 6, 2, 0).ok, true);
  assert.equal(engine.placeMachine('assembler', 9, 2, 0).ok, true);

  const seamX = 8.5 * CAPYTORIO_TILE_SIZE; // 21.25 m
  const startZ = 0.2 * CAPYTORIO_TILE_SIZE; // North of both assemblers
  const goalZ = 6.2 * CAPYTORIO_TILE_SIZE; // South of both assemblers

  // Start slightly off-center facing the left assembler face so steering must find and enter the seam!
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 7101,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: seamX - 1.1,
        ly: 0,
        lz: startZ,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 2,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate'],
      },
    ],
    activityScore: 80,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // Put hero directly south of the seam so the dog squeezes between the two 3x3 Assemblers
  engine.setHeroRuntimeState(seamX, goalZ, 0);
  const pushScratch = createCirclePushScratch();
  let crossedThroughSeam = false;
  for (let tick = 0; tick < 160; tick++) {
    engine.step(0.05);
    const dog = dogSystem.getActiveDogs()[0];
    assert.ok(dog);
    const spine = dogSystem.getDogSpineViews(dog.id)!;
    // Verify zero clipping inside either 3x3 Assembler's collision box
    for (let i = 0; i < spine.nodeCount; i++) {
      assert.equal(
        engine.resolveSolidMachinePush(
          spine.x[i],
          spine.z[i],
          SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M - 0.02,
          pushScratch,
          SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M - 0.02
        ),
        false,
        `Tick ${tick} node[${i}] clipped inside Assembler at (${spine.x[i].toFixed(2)}, ${spine.z[i].toFixed(2)})`
      );
    }
    if (dog.lz > 5.0 * CAPYTORIO_TILE_SIZE && Math.abs(dog.lx - seamX) < 3.0) {
      crossedThroughSeam = true;
      break;
    }
  }
  assert.equal(
    crossedThroughSeam,
    true,
    `Sausage Dog must steer into and squeeze cleanly through the 0.48 m seam between two adjacent 3x3 Assemblers (ended at lx=${dogSystem.getActiveDogs()[0]?.lx.toFixed(2)}, lz=${dogSystem.getActiveDogs()[0]?.lz.toFixed(2)})`
  );

  // Subtest B: Diagonal corner-touching 2x2 Stone Furnaces at (6..7, 2..3) and (8..9, 4..5).
  // Diagonal corner meets at (7.5 * 2.5, 3.5 * 2.5) with a 0.91 m rounded-corner squeeze gap!
  const dogSystemB = new CapytorioSausageDogSystem();
  dogSystemB.farLodEnabled = false;
  dogSystemB.workerPhysicsEnabled = false;
  const engineB = new CapytorioFactoryEngine(null, { sausageDogSystem: dogSystemB });
  engineB.freeBuildMode = true;
  for (let dz = 0; dz <= 6; dz++) {
    for (let dx = 4; dx <= 11; dx++) {
      engineB.harvestTreeAt(dx, dz);
    }
  }
  assert.equal(engineB.placeMachine('furnace', 6, 0, 0).ok, true);
  assert.equal(engineB.placeMachine('furnace', 9, 3, 0).ok, true);
  const diagCornerX = 8.5 * CAPYTORIO_TILE_SIZE;
  const diagCornerZ = 2.5 * CAPYTORIO_TILE_SIZE;

  dogSystemB.hydrate({
    kennels: [],
    dogs: [
      {
        id: 7102,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: diagCornerX + 2.8,
        ly: 0,
        lz: diagCornerZ - 2.8,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 80,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  engineB.setHeroRuntimeState(diagCornerX - 3.6, diagCornerZ + 3.6, 0);
  let squeezedDiagonal = false;
  for (let tick = 0; tick < 120; tick++) {
    engineB.step(0.05);
    const dog = dogSystemB.getActiveDogs()[0];
    if (dog.lx < diagCornerX - 1.5 && dog.lz > diagCornerZ + 1.5) {
      squeezedDiagonal = true;
      break;
    }
  }
  assert.equal(
    squeezedDiagonal,
    true,
    `Sausage Dog must squeeze diagonally between corner-touching 2x2 Furnaces (ended at lx=${dogSystemB.getActiveDogs()[0]?.lx.toFixed(2)}, lz=${dogSystemB.getActiveDogs()[0]?.lz.toFixed(2)})`
  );

  // Subtest C: Solid defensive stone_wall line remains 100% impenetrable (no squeezing between adjacent stone walls!)
  const dogSystemC = new CapytorioSausageDogSystem();
  dogSystemC.farLodEnabled = false;
  dogSystemC.workerPhysicsEnabled = false;
  const engineC = new CapytorioFactoryEngine(null, { sausageDogSystem: dogSystemC });
  engineC.freeBuildMode = true;
  const wBaseGx = 8;
  const wBaseGz = 3;
  for (let wx = -3; wx <= 3; wx++) {
    engineC.harvestTreeAt(wBaseGx + wx, wBaseGz);
    assert.equal(engineC.placeMachine('stone_wall', wBaseGx + wx, wBaseGz, 0).ok, true);
  }
  dogSystemC.hydrate({
    kennels: [],
    dogs: [
      {
        id: 7103,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: wBaseGx * CAPYTORIO_TILE_SIZE,
        ly: 0,
        lz: (wBaseGz - 1.5) * CAPYTORIO_TILE_SIZE,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 80,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  engineC.setHeroRuntimeState(wBaseGx * CAPYTORIO_TILE_SIZE, (wBaseGz + 2) * CAPYTORIO_TILE_SIZE, 0);
  const wallNorthFaceZ = (wBaseGz - 0.5) * CAPYTORIO_TILE_SIZE;
  const wallSouthFaceZ = (wBaseGz + 0.5) * CAPYTORIO_TILE_SIZE;
  const wallWestFaceX = (wBaseGx - 3.5) * CAPYTORIO_TILE_SIZE;
  const wallEastFaceX = (wBaseGx + 3.5) * CAPYTORIO_TILE_SIZE;
  for (let tick = 0; tick < 50; tick++) {
    engineC.step(0.05);
    const dog = dogSystemC.getActiveDogs()[0];
    const inWallXSpan = dog.lx > wallWestFaceX + 0.1 && dog.lx < wallEastFaceX - 0.1;
    const insideWallZBand = dog.lz >= wallNorthFaceZ && dog.lz <= wallSouthFaceZ;
    assert.equal(
      inWallXSpan && insideWallZBand,
      false,
      `Sausage Dog must NEVER squeeze through an intact stone_wall line (tick=${tick}, lx=${dog.lx.toFixed(2)}, lz=${dog.lz.toFixed(2)}, wallFace=${wallNorthFaceZ.toFixed(2)})`
    );
  }
});

test('Rapid multi-dog Boop sweeps across all nearby Sausage Dogs instead of stalling on one already-retreating dog', () => {
  const dogSystem = new CapytorioSausageDogSystem();
  dogSystem.farLodEnabled = false;
  dogSystem.workerPhysicsEnabled = false;
  const engine = new CapytorioFactoryEngine(null, { sausageDogSystem: dogSystem });
  engine.freeBuildMode = true;

  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 8201,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 1.5,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 2,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate'],
      },
      {
        id: 8202,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 3.0,
        ly: 0,
        lz: 0.5,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
      {
        id: 8203,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 4.5,
        ly: 0,
        lz: -0.5,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 2,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['copper_plate'],
      },
    ],
    activityScore: 80,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  engine.setHeroRuntimeState(0, 0, 0);
  const boopedIds = new Set<number>();
  for (let i = 0; i < 6; i++) {
    const res = engine.boopShooSausageDog(null);
    assert.ok(res && res.booped && res.dogId !== null, `Boop #${i + 1} must succeed`);
    boopedIds.add(res.dogId);
  }
  assert.equal(boopedIds.size, 3, 'Holding Boop must sweep across all 3 nearby Sausage Dogs');
  for (const dog of dogSystem.getActiveDogs()) {
    assert.equal(dog.stolenItems.length, 0, `Dog #${dog.id} must have dropped all stolen items`);
    assert.equal(dog.state, 'retreating', `Dog #${dog.id} must be retreating after rapid Boop sweep`);
  }
});

test('Phase 4 Audit 2: SausageDogSystem detach dirty flag, full-pool releaseTiredWorkerDog slot safety, and NaN kernel guard', async () => {
  const {
    createDogPhysicsBuffer,
    dogPhysicsRecordOffset,
    stepDogPhysicsBuffer,
    DOG_PHYS_HDR_COUNT,
    DOG_PHYS_HDR_FLAGS,
    DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP,
    DOG_PHYS_REC_DOG_ID,
    DOG_PHYS_REC_NODE_COUNT,
    DOG_PHYS_REC_X_OFF,
    DOG_PHYS_REC_Y_OFF,
    DOG_PHYS_REC_Z_OFF,
  } = await import('./CapytorioDogPhysicsKernel');

  // 1. detachDogById marks dogSpatialGridDirty and clears slotDogs
  const dogSys = new CapytorioSausageDogSystem();
  const kennel = dogSys.spawnStarterFriendlyKennel(4, 4, 2);
  const dogsBefore = dogSys.getActiveDogs();
  assert.equal(dogsBefore.length, 2);
  // Starter kennel dogs must have spine nodes synced to bodySegments + 1
  for (const d of dogsBefore) {
    const view = dogSys.getDogSpineViews(d.id);
    assert.ok(view, 'Starter dog must have a valid spine view');
    assert.equal(view.nodeCount, d.bodySegments + 1, 'Starter dog spine nodeCount must match bodySegments + 1');
  }
  const sysInternal = dogSys as unknown as {
    dogSpatialGridDirty: boolean;
    dogSlotById: Map<number, number>;
    slotDogs: Array<unknown>;
  };
  sysInternal.dogSpatialGridDirty = false;
  const detachedId = dogsBefore[0].id;
  const detachedSlot = sysInternal.dogSlotById.get(detachedId)!;
  const detached = dogSys.detachDogById(detachedId);
  assert.ok(detached);
  assert.equal(sysInternal.dogSpatialGridDirty, true, 'detachDogById must mark dogSpatialGridDirty');
  assert.equal(sysInternal.slotDogs[detachedSlot], null, 'detachDogById must clear slotDogs entry');

  // 2. releaseTiredWorkerDog at full 48-dog capacity evicts instead of creating a slotless zombie,
  // clamps non-finite coordinates, and syncs spine tail nodes
  for (let i = 0; i < 60; i++) {
    dogSys.spawnStarterFriendlyKennel(12 + (i % 6) * 6, 12 + Math.floor(i / 6) * 6, 4);
  }
  assert.equal(dogSys.getActiveDogs().length, 48, 'Pool should saturate at MAX_SAUSAGE_DOGS (48)');
  const released = dogSys.releaseTiredWorkerDog({
    dogId: 99999,
    kennelId: kennel.id,
    tier: 'medium',
    bodySegments: 7,
    exitLx: Number.NaN,
    exitLz: Number.POSITIVE_INFINITY,
  });
  assert.equal(dogSys.getActiveDogs().length, 48, 'Pool must never exceed 48 via slotless zombie push');
  assert.equal(Number.isFinite(released.lx) && Number.isFinite(released.lz), true, 'exitLx/exitLz must be clamped finite');
  const releasedView = dogSys.getDogSpineViews(released.id);
  assert.ok(releasedView, 'Released worker dog must own a valid physics slot');
  assert.equal(releasedView.nodeCount, 8, 'Released worker dog spine nodeCount must match bodySegments + 1');

  // 3. stepDogPhysicsBuffer must ignore NaN coordinates without corrupting neighbor dogs
  const buf = createDogPhysicsBuffer();
  buf[DOG_PHYS_HDR_COUNT] = 2;
  buf[DOG_PHYS_HDR_FLAGS] = DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP;
  const r0 = dogPhysicsRecordOffset(0);
  buf[r0 + DOG_PHYS_REC_DOG_ID] = 1;
  buf[r0 + DOG_PHYS_REC_NODE_COUNT] = 2;
  buf[r0 + DOG_PHYS_REC_X_OFF] = Number.NaN;
  buf[r0 + DOG_PHYS_REC_Y_OFF] = 0;
  buf[r0 + DOG_PHYS_REC_Z_OFF] = Number.NaN;
  buf[r0 + DOG_PHYS_REC_X_OFF + 1] = Number.NaN;
  buf[r0 + DOG_PHYS_REC_Y_OFF + 1] = 0;
  buf[r0 + DOG_PHYS_REC_Z_OFF + 1] = Number.NaN;

  const r1 = dogPhysicsRecordOffset(1);
  buf[r1 + DOG_PHYS_REC_DOG_ID] = 2;
  buf[r1 + DOG_PHYS_REC_NODE_COUNT] = 2;
  buf[r1 + DOG_PHYS_REC_X_OFF] = 10;
  buf[r1 + DOG_PHYS_REC_Y_OFF] = 0;
  buf[r1 + DOG_PHYS_REC_Z_OFF] = 10;
  buf[r1 + DOG_PHYS_REC_X_OFF + 1] = 11;
  buf[r1 + DOG_PHYS_REC_Y_OFF + 1] = 0;
  buf[r1 + DOG_PHYS_REC_Z_OFF + 1] = 10;

  const seps = stepDogPhysicsBuffer(buf);
  assert.equal(seps, 0, 'NaN dog record must not trigger bogus pair separations');
  assert.equal(buf[r1 + DOG_PHYS_REC_X_OFF], 10, 'Healthy neighbor dog must remain untouched');
  assert.equal(buf[r1 + DOG_PHYS_REC_Z_OFF], 10, 'Healthy neighbor dog Z must remain untouched');

  // 4. Spatial-hashed resolveFallenTreePush matches exact geometry and skips distant logs
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.fallenTrees.push(
    {
      uid: 501,
      originGx: 0,
      originGz: 0,
      lx: 20,
      y: 0,
      lz: 20,
      vx: 0,
      vy: 0,
      vz: 0,
      fallYaw: 0,
      tipAngle: Math.PI * 0.5,
      tipVel: 0,
      rollAngle: 0,
      rollVel: 0,
      yawVel: 0,
      style: 1,
      treeScale: 1,
      canopyHex: 0x3b7a3a,
      isDry: false,
      orangesRemaining: 0,
      rollDropAccum: 0,
      hasLanded: true,
      settled: true,
      ageSec: 3,
      nudgeCooldownSec: 0,
    },
    {
      uid: 502,
      originGx: 50,
      originGz: 50,
      lx: 200,
      y: 0,
      lz: 200,
      vx: 0,
      vy: 0,
      vz: 0,
      fallYaw: 0,
      tipAngle: Math.PI * 0.5,
      tipVel: 0,
      rollAngle: 0,
      rollVel: 0,
      yawVel: 0,
      style: 1,
      treeScale: 1,
      canopyHex: 0x3b7a3a,
      isDry: false,
      orangesRemaining: 0,
      rollDropAccum: 0,
      hasLanded: true,
      settled: true,
      ageSec: 3,
      nudgeCooldownSec: 0,
    }
  );
  const scratch = createCirclePushScratch();
  assert.equal(engine.resolveFallenTreePush(20, 20.5, 0.7, 0, 1.5, scratch), true);
  assert.equal(engine.resolveFallenTreePush(80, 80, 0.7, 0, 1.5, scratch), false);

  // 5. Hydrating a snapshot with the exact same fallen-tree count at different coordinates
  // must invalidate fallenTreeSpatialGrid so settled logs at the new locations collide immediately
  const relocatedEngine = new CapytorioFactoryEngine();
  relocatedEngine.resetToBlankStarterField();
  relocatedEngine.fallenTrees.push(
    { ...engine.fallenTrees[0], uid: 601, lx: 100, lz: 100 },
    { ...engine.fallenTrees[1], uid: 602, lx: 260, lz: 260 }
  );
  const relocatedSave = relocatedEngine.serialize();
  engine.hydrate(relocatedSave);
  assert.equal(
    engine.resolveFallenTreePush(100, 100.5, 0.7, 0, 1.5, scratch),
    true,
    'hydrate() must invalidate fallenTreeSpatialGrid even when fallenTrees.length is unchanged'
  );
  assert.equal(
    engine.resolveFallenTreePush(20, 20.5, 0.7, 0, 1.5, scratch),
    false,
    'hydrate() must clear old fallenTreeSpatialGrid entries'
  );
  const relocatedSurface = relocatedEngine.serializeSurface();
  relocatedSurface.fallenTrees = (relocatedSurface.fallenTrees ?? []).map((ft, idx) =>
    idx === 0 ? { ...ft, lx: 140, lz: 140 } : ft
  );
  engine.hydrateSurface(relocatedSurface);
  assert.equal(
    engine.resolveFallenTreePush(140, 140.5, 0.7, 0, 1.5, scratch),
    true,
    'hydrateSurface() must invalidate fallenTreeSpatialGrid even when fallenTrees.length is unchanged'
  );
});

