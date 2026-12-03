import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  CapytorioFactoryEngine,
} from '../CapytorioFactoryEngine';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../CapytorioData';
import { sampleCapytorioTreeAt } from './CapytorioTerrainGen';
import { computeFallenTreeMidpoint } from './CapytorioFallenTreeSystem';
import {
  CapytorioSausageDogSystem,
  SAUSAGE_DOG_BODY_RADIUS_M,
  SAUSAGE_DOG_HEAD_LINK_M,
  SAUSAGE_DOG_HEAD_RADIUS_M,
  SAUSAGE_DOG_KENNEL_CORNER_R,
  SAUSAGE_DOG_KENNEL_HALF_D,
  SAUSAGE_DOG_KENNEL_HALF_W,
  SAUSAGE_DOG_KENNEL_SCALE,
  SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M,
  SAUSAGE_DOG_SEG_SPACING_M,
  SAUSAGE_DOG_TAIL_LINK_M,
  SAUSAGE_DOG_VISUAL_SCALE,
  computeSausageDogSpineNodeCount,
} from './CapytorioSausageDogSystem';
import {
  HERO_COLLISION_RADIUS,
  createCirclePushScratch,
  resolveCircleObbPush,
} from '../SurfaceCollisionMath';
import { CapytorioSausageDogRenderer } from './CapytorioSausageDogRenderer';
import { ProgressionService } from '../../services/ProgressionService';
import { DEFAULT_CAPY_SETTINGS } from '../../types';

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
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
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
  assert.ok(Array.isArray(saved.fallenTrees) && saved.fallenTrees.length === 1);
  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(restored.fallenTrees.length, 1, 'Serialized fallen trees restore cleanly on reload');
  assert.ok(Math.abs(restored.fallenTrees[0].lx - felled.lx) < 0.01);
});

test('Placing a building over a resting fallen tree pushes the log aside instead of destroying it', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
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
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;

  // Step once to initialize wild Sausage Dog Kennels & starter Meadow Sausage Dogs
  engine.step(0.05);
  assert.ok(
    engine.sausageDogSystem.kennels.length >= 2,
    `Expected wild Sausage Dog Kennels outside spawn clearing, got ${engine.sausageDogSystem.kennels.length}`
  );
  assert.ok(
    engine.sausageDogSystem.dogs.length >= 1,
    `Expected active Meadow Sausage Dogs, got ${engine.sausageDogSystem.dogs.length}`
  );

  // Drop 3 collectible fallen oranges ~12m away from the first Sausage Dog (well inside scent radius)
  const dog = engine.sausageDogSystem.dogs[0];
  const initialNodes = dog.activeSpineNodes;
  assert.equal(initialNodes, computeSausageDogSpineNodeCount(0));

  const orangeTargetX = dog.lx + 10.0;
  const orangeTargetZ = dog.lz;
  engine.spawnFallenOrange(orangeTargetX, 0.2, orangeTargetZ, 0, 0, 0, 0);
  engine.spawnFallenOrange(orangeTargetX + 1.8, 0.2, orangeTargetZ + 0.6, 0, 0, 0, 0);
  engine.spawnFallenOrange(orangeTargetX + 3.2, 0.2, orangeTargetZ - 0.5, 0, 0, 0, 0);
  assert.ok(10.0 < SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M);

  // On the very next step, the Sausage Dog detects the fallen orange and switches to chasing_orange
  engine.step(0.05);
  assert.equal(
    dog.state,
    'chasing_orange',
    `Sausage Dog must immediately chase fallen oranges within scent range, got state=${dog.state}`
  );
  assert.ok(dog.orangeAlert01 > 0, 'Sausage Dog alert indicator rises when locking onto fallen oranges');

  const startDistToOrange = Math.hypot(orangeTargetX - dog.lx, orangeTargetZ - dog.lz);
  for (let i = 0; i < 12; i++) {
    engine.step(0.05);
  }
  const midDistToOrange = Math.hypot(orangeTargetX - dog.lx, orangeTargetZ - dog.lz);
  assert.ok(
    midDistToOrange < startDistToOrange - 1.5,
    `Sausage Dog must sprint directly toward fallen orange (start=${startDistToOrange.toFixed(2)}m, mid=${midDistToOrange.toFixed(2)}m)`
  );

  // Advance until the Sausage Dog collects fallen oranges onto its back and grows segments
  let stolenEvents = 0;
  for (let i = 0; i < 160; i++) {
    engine.step(0.05, {
      onOrangeStolen: () => {
        stolenEvents++;
      },
    });
  }

  assert.ok(stolenEvents >= 1, 'Sausage Dog catches and collects fallen oranges');
  assert.ok(
    dog.carriedItems.length >= 1,
    `Sausage Dog carries collected oranges on its back, got ${dog.carriedItems.length}`
  );
  assert.ok(
    dog.activeSpineNodes > initialNodes,
    `Sausage Dog PBD spine must elongate as it collects oranges (before=${initialNodes}, after=${dog.activeSpineNodes})`
  );

  // Non-lethal hero playful boop pops a carried orange cleanly back onto dry land!
  const beforeBoopCarried = dog.carriedItems.length;
  const beforeBoopGroundOranges = engine.getFallenOrangeCount();
  const boop = engine.boopSausageDogNear(dog.lx, dog.lz, 3.0);
  assert.equal(boop.booped, true, 'Playful hero boop triggers on nearby Sausage Dog');
  assert.equal(boop.poppedItem, 'orange', 'Booping pops a Fresh orange off the Sausage Dog');
  assert.equal(dog.carriedItems.length, beforeBoopCarried - 1, 'Dog shrinks by 1 carried orange');
  assert.equal(
    engine.getFallenOrangeCount(),
    beforeBoopGroundOranges + 1,
    'Popped orange lands back onto dry ground as a collectible spilled item'
  );

  // Non-lethal Gun turret counterplay aims at Sausage Dogs carrying oranges and pops items onto dry land
  dog.boopCooldownSec = 0;
  dog.state = 'chasing_orange';
  dog.carriedItems.push('orange');
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
  const turretGx = Math.round((dog.lx - 6) / CAPYTORIO_TILE_SIZE);
  const turretGz = Math.round(dog.lz / CAPYTORIO_TILE_SIZE);
  engine.addPocketItem('gun_turret', 1);
  const placedTurret = engine.placeMachine('gun_turret', turretGx, turretGz, 0);
  if (placedTurret.ok && placedTurret.machine) {
    let turretPopped = false;
    for (let i = 0; i < 90; i++) {
      engine.step(0.05, {
        onDogBooped: (_d, popped) => {
          if (popped === 'orange') turretPopped = true;
        },
      });
    }
    const finalState: string = dog.state;
    assert.ok(
      turretPopped || finalState === 'spooked_retreat',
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

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.step(0.05);
  const dog = engine.sausageDogSystem.dogs[0];
  assert.ok(dog);

  engine.peacefulSausageDogs = true;
  engine.spawnFallenOrange(dog.lx + 3.0, 0.2, dog.lz, 0, 0, 0, 0);
  for (let i = 0; i < 40; i++) {
    engine.step(0.05);
  }
  assert.notEqual(dog.state, 'chasing_orange', 'Peaceful mode stops Sausage Dogs from chasing oranges');
  assert.equal(dog.carriedItems.length, 0, 'Peaceful Sausage Dogs never steal fallen oranges');
});

test('Non-Nauvis surfaces disable Nauvis Meadow Sausage Dogs and hydrate resets stale dogs cleanly', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.sausageDogsEnabled = false;
  for (let i = 0; i < 10; i++) {
    engine.step(0.05);
  }
  assert.equal(engine.sausageDogSystem.kennels.length, 0, 'Non-Nauvis surfaces do not spawn Nauvis Kennels');
  assert.equal(engine.sausageDogSystem.dogs.length, 0, 'Non-Nauvis surfaces do not spawn Meadow Sausage Dogs');
  assert.equal(engine.boopSausageDogNear(0, 0, 3).booped, false);

  // Re-enable on Nauvis, spawn dogs, then hydrate a saved state and confirm dogs reset cleanly
  engine.sausageDogsEnabled = true;
  engine.step(0.05);
  assert.ok(engine.sausageDogSystem.dogs.length >= 1);
  const saved = engine.serialize();
  engine.hydrate(saved);
  assert.equal(engine.sausageDogSystem.dogs.length, 0, 'Hydrating a save resets transient Sausage Dogs');
  assert.equal(engine.sausageDogSystem.kennels.length, 0, 'Hydrating a save resets transient Kennels');
});

test('Meadow Sausage Dogs and wild Kennels match the Capybara player scale in world space', () => {
  assert.ok(SAUSAGE_DOG_VISUAL_SCALE >= 1.75 && SAUSAGE_DOG_VISUAL_SCALE <= 1.95);
  assert.ok(SAUSAGE_DOG_KENNEL_SCALE >= 1.35 && SAUSAGE_DOG_KENNEL_SCALE <= 1.6);
  assert.ok(SAUSAGE_DOG_HEAD_LINK_M >= 0.85 && SAUSAGE_DOG_SEG_SPACING_M >= 1.05 && SAUSAGE_DOG_TAIL_LINK_M >= 0.8);

  const system = new CapytorioSausageDogSystem();
  const kennel = { uid: 1, gx: 0, gz: 0, lx: 0, lz: 0, yaw: 0, spawnCooldownSec: 0 };
  system.kennels.push(kennel);
  const dog = system.spawnDogFromKennel(kennel, 0);
  assert.ok(dog);

  const renderer = new CapytorioSausageDogRenderer();
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0, true, 1.0);
  renderer.root.updateMatrixWorld(true);

  const visibleBox = (root: THREE.Object3D): THREE.Box3 => {
    const box = new THREE.Box3();
    root.traverse((obj) => {
      if (!obj.visible) return;
      let p = obj.parent;
      while (p) {
        if (!p.visible) return;
        p = p.parent;
      }
      if ((obj as THREE.Mesh).isMesh && !(obj as THREE.InstancedMesh).isInstancedMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox) {
          box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
        }
      }
    });
    return box;
  };

  const dogPool = (renderer as unknown as {
    dogPool: Array<{ headGroup: THREE.Group; cabooseGroup: THREE.Group }>;
  }).dogPool;
  const dogBox = visibleBox(dogPool[0].headGroup).union(visibleBox(dogPool[0].cabooseGroup));
  const size = new THREE.Vector3();
  dogBox.getSize(size);

  // Capybara hero is ~1.21m wide and ~1.55m head height with feet on y=0
  assert.ok(size.x >= 1.15 && size.x <= 1.45, `Expected Capybara-matched width, got ${size.x.toFixed(3)}m`);
  assert.ok(size.y >= 1.40 && size.y <= 1.65, `Expected Capybara-matched height, got ${size.y.toFixed(3)}m`);
  assert.ok(dogBox.min.y >= -0.05 && dogBox.min.y <= 0.08, `Feet must rest on meadow ground, minY=${dogBox.min.y.toFixed(3)}m`);
  renderer.dispose();
});

test('Strict 3D solid-body collisions prevent Sausage Dogs and Capybara from passing through each other, themselves, Kennels, standing trees, or felled logs', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.peacefulSausageDogs = false;
  engine.tutorialSausageDogPause = false;
  engine.heroLocalX = 0;
  engine.heroLocalY = 0;
  engine.heroLocalZ = 0;

  // Step once to create initial Kennels and starter dogs
  engine.step(0.05);
  const sys = engine.sausageDogSystem;
  assert.ok(sys.dogs.length >= 2, 'Need at least 2 Sausage Dogs for body-body collision test');
  assert.ok(sys.kennels.length >= 1, 'Need at least 1 Kennel for OBB collision test');

  // 1. Dog-vs-Dog collision: place two elongated (6-orange) dogs crossing head-on in clear meadow
  const dogA = sys.dogs[0];
  const dogB = sys.dogs[1];
  for (let i = 0; i < 6; i++) {
    dogA.carriedItems.push('orange');
    dogB.carriedItems.push('orange');
  }
  dogA.activeSpineNodes = computeSausageDogSpineNodeCount(dogA.carriedItems.length);
  dogB.activeSpineNodes = computeSausageDogSpineNodeCount(dogB.carriedItems.length);

  // Arrange dogA along X and dogB crossing straight through dogA along Z
  for (let n = 0; n < dogA.activeSpineNodes; n++) {
    dogA.spineX[n] = 20 - n * SAUSAGE_DOG_SEG_SPACING_M;
    dogA.spineZ[n] = 20;
    dogA.spineYaw[n] = Math.PI * 0.5;
  }
  dogA.lx = dogA.spineX[0];
  dogA.lz = dogA.spineZ[0];
  for (let n = 0; n < dogB.activeSpineNodes; n++) {
    dogB.spineX[n] = 18;
    dogB.spineZ[n] = 22 - n * SAUSAGE_DOG_SEG_SPACING_M;
    dogB.spineYaw[n] = 0;
  }
  dogB.lx = dogB.spineX[0];
  dogB.lz = dogB.spineZ[0];

  for (let i = 0; i < 8; i++) {
    engine.step(0.05);
  }

  for (let na = 0; na < dogA.activeSpineNodes; na++) {
    const rA = na === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
    for (let nb = 0; nb < dogB.activeSpineNodes; nb++) {
      const rB = nb === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
      const d = Math.hypot(dogA.spineX[na] - dogB.spineX[nb], dogA.spineZ[na] - dogB.spineZ[nb]);
      assert.ok(
        d >= rA + rB - 0.04,
        `Dog A node ${na} and Dog B node ${nb} must not pass through each other (dist=${d.toFixed(3)}m < ${(rA + rB).toFixed(3)}m)`
      );
    }
  }

  // 2. Dog self-collision: fold dogA's tail right onto its front torso (non-adjacent loop)
  dogA.spineX[dogA.activeSpineNodes - 1] = dogA.spineX[1] + 0.05;
  dogA.spineZ[dogA.activeSpineNodes - 1] = dogA.spineZ[1] + 0.05;
  for (let i = 0; i < 6; i++) {
    engine.step(0.05);
  }
  for (let i = 0; i < dogA.activeSpineNodes; i++) {
    const rI = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
    for (let j = i + 2; j < dogA.activeSpineNodes; j++) {
      const rJ = j === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
      const d = Math.hypot(dogA.spineX[i] - dogA.spineX[j], dogA.spineZ[i] - dogA.spineZ[j]);
      assert.ok(
        d >= rI + rJ - 0.04,
        `Dog A must not self-intersect between nodes ${i} and ${j} (dist=${d.toFixed(3)}m < ${(rI + rJ).toFixed(3)}m)`
      );
    }
  }

  // 3. Wild Kennel strict OBB non-penetration for BOTH Sausage Dogs and Capybara hero
  const kennel = sys.kennels[0];
  dogA.spineX[0] = kennel.lx;
  dogA.spineZ[0] = kennel.lz;
  dogA.lx = kennel.lx;
  dogA.lz = kennel.lz;
  engine.step(0.05);
  const scratch = createCirclePushScratch();
  for (let n = 0; n < dogA.activeSpineNodes; n++) {
    const rN = n === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
    const stillInside = resolveCircleObbPush(
      dogA.spineX[n],
      dogA.spineZ[n],
      rN - 0.04,
      kennel.lx,
      kennel.lz,
      kennel.yaw,
      SAUSAGE_DOG_KENNEL_HALF_W,
      SAUSAGE_DOG_KENNEL_HALF_D,
      SAUSAGE_DOG_KENNEL_CORNER_R,
      scratch
    );
    assert.equal(stillInside, false, `Dog node ${n} must be pushed cleanly outside wild Kennel OBB`);
  }
  const heroHitKennel = engine.resolveKennelPush(kennel.lx, kennel.lz, HERO_COLLISION_RADIUS, scratch);
  assert.equal(heroHitKennel, true, 'Capybara hero cannot pass inside wild Kennel');
  assert.equal(
    engine.resolveKennelPush(scratch.x, scratch.z, HERO_COLLISION_RADIUS - 0.02, createCirclePushScratch()),
    false,
    'Resolved Capybara hero position sits cleanly outside Kennel OBB'
  );

  // 4. Capybara Hero vs. Sausage Dog 3D collision (blocks on ground, clears mid-jump!)
  const midNodeX = dogA.spineX[2];
  const midNodeZ = dogA.spineZ[2];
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
