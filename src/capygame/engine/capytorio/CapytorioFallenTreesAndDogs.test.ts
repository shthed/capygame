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
} from './CapytorioSausageDogSystem';
import {
  HERO_COLLISION_RADIUS,
  createCirclePushScratch,
  resolveCircleObbPush,
} from '../SurfaceCollisionMath';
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
  NAUVIS_MEADOW_SAUSAGE_DOG_PROTOTYPE,
  computeEvolutionFactor,
  computeEvolutionTier,
  computeFactorioAppliedDamage,
  evaluateFlamethrowerConeHit,
  evaluateGateShouldOpen,
  getFlamethrowerFluidMultiplier,
} from './CapytorioTurretCombatMath';
import { createCapytorioMapPreset } from './FactorioMapExchangeCodec';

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

test('Elongated Sausage Dogs render a smooth, seamless continuous tubular body with outward winding, C1 chest/rump joins, and zero buffer reallocation', () => {
  const system = new CapytorioSausageDogSystem();
  const kennel = { uid: 1, gx: 0, gz: 0, lx: 0, lz: 0, yaw: 0, spawnCooldownSec: 0 };
  system.kennels.push(kennel);
  const dog = system.spawnDogFromKennel(kennel, 0);
  assert.ok(dog);

  // Give the Sausage Dog 10 carried oranges (13 spine nodes) arranged along a smooth 120-degree S-curve
  for (let i = 0; i < 10; i++) {
    dog.carriedItems.push('orange');
  }
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
  assert.equal(dog.activeSpineNodes, 13);

  let cx = 12.0;
  let cz = 8.0;
  let heading = 0.2;
  dog.spineX[0] = cx;
  dog.spineZ[0] = cz;
  dog.spineYaw[0] = heading;
  for (let n = 1; n < dog.activeSpineNodes; n++) {
    // Turn steadily right for the first half, then smoothly bend left (S-curve stress test)
    const bend = n <= 6 ? 0.34 : -0.30;
    heading += bend;
    const link =
      n === 1
        ? SAUSAGE_DOG_HEAD_LINK_M
        : n === dog.activeSpineNodes - 1
          ? SAUSAGE_DOG_TAIL_LINK_M
          : SAUSAGE_DOG_SEG_SPACING_M;
    cx -= Math.sin(heading) * link;
    cz -= Math.cos(heading) * link;
    dog.spineX[n] = cx;
    dog.spineZ[n] = cz;
    dog.spineYaw[n] = heading;
  }
  dog.lx = dog.spineX[0];
  dog.lz = dog.spineZ[0];
  dog.yaw = dog.spineYaw[0];
  dog.gaitPhase = 1.35;

  const renderer = new CapytorioSausageDogRenderer();
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.5, true, 1.0);

  const dogPool = (renderer as unknown as {
    dogPool: Array<{
      headGroup: THREE.Group;
      bodyMesh: THREE.Mesh;
      bodyPositions: Float32Array;
      bodyNormals: Float32Array;
      cabooseGroup: THREE.Group;
    }>;
    carriedOrangeInstanced: THREE.InstancedMesh;
  }).dogPool;
  const carriedOrangeInstanced = (renderer as unknown as {
    carriedOrangeInstanced: THREE.InstancedMesh;
  }).carriedOrangeInstanced;

  const vis = dogPool[0];
  assert.equal(vis.bodyMesh.visible, true, 'Continuous body tube mesh must be visible');

  const spans = dog.activeSpineNodes - 1;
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
  const baseCenterY = dog.hopHeight + SAUSAGE_DOG_BODY_CENTER_Y * dogScale;

  // 1. Every active vertex position and normal is finite and normals are unit length
  const totalVerts = expectedRings * SAUSAGE_DOG_TUBE_RING_VERTS;
  for (let v = 0; v < totalVerts; v++) {
    const o = v * 3;
    assert.ok(Number.isFinite(pos[o]) && Number.isFinite(pos[o + 1]) && Number.isFinite(pos[o + 2]));
    const nLen = Math.hypot(norm[o], norm[o + 1], norm[o + 2]);
    assert.ok(Math.abs(nLen - 1.0) < 1e-4, `Vertex ${v} normal must be unit length, got ${nLen}`);
  }

  // 2. First ring sits flush on chest sphere (spine[0]) and final ring sits flush on rump sphere (spine[last])
  const chestX = CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[0];
  const chestZ = CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[0];
  const lastNode = dog.activeSpineNodes - 1;
  const rumpX = CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[lastNode];
  const rumpZ = CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[lastNode];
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

  // 5. Caboose yaw aligns with the tail end of the tube and carried oranges sit centered on top of the spine
  const tailYawExpected = Math.atan2(-prevDirX, -prevDirZ);
  let yawDelta = vis.cabooseGroup.rotation.y - tailYawExpected;
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  assert.ok(
    Math.abs(yawDelta) < 0.18,
    `Caboose yaw must align smoothly with tail tube tangent (delta=${yawDelta.toFixed(3)} rad)`
  );

  assert.equal(carriedOrangeInstanced.count, 10, 'All 10 carried oranges must be rendered');
  const mat = new THREE.Matrix4();
  const oPos = new THREE.Vector3();
  for (let c = 0; c < 10; c++) {
    carriedOrangeInstanced.getMatrixAt(c, mat);
    oPos.setFromMatrixPosition(mat);
    const n = c + 1;
    const expectedX = CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[n];
    const expectedZ = CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[n];
    const expectedY =
      baseCenterY +
      evaluateSausageBodyBobY(dog.gaitPhase, n, spans, dogScale) +
      tubeRadius +
      0.17;
    assert.ok(Math.abs(oPos.x - expectedX) < 1e-3);
    assert.ok(Math.abs(oPos.z - expectedZ) < 1e-3);
    assert.ok(Math.abs(oPos.y - expectedY) < 1e-3);
  }

  // 6. Zero per-frame buffer reallocation across repeated syncs with changing segment counts
  const posRefBefore = vis.bodyMesh.geometry.getAttribute('position').array;
  const normRefBefore = vis.bodyMesh.geometry.getAttribute('normal').array;
  dog.carriedItems.length = 2;
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(2);
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 1.0, true, 1.0);
  assert.equal(vis.bodyMesh.geometry.getAttribute('position').array, posRefBefore);
  assert.equal(vis.bodyMesh.geometry.getAttribute('normal').array, normRefBefore);
  assert.equal(
    vis.bodyMesh.geometry.drawRange.count,
    (dog.activeSpineNodes - 1) * SAUSAGE_DOG_TUBE_SUBDIVS_PER_SPAN * SAUSAGE_DOG_TUBE_RADIAL_SEGMENTS * 6
  );

  renderer.dispose();
});

test('Flamethrower turret fires pressurized oil cone streams using Factorio combat math and respects MapGen kennelFrequency=0', () => {
  // 1. Pure Factorio resistance, evolution tier, fuel multiplier, cone, and gate math
  assert.equal(getFlamethrowerFluidMultiplier('crude_oil'), 1.0);
  assert.equal(getFlamethrowerFluidMultiplier('heavy_oil'), 1.05);
  assert.equal(getFlamethrowerFluidMultiplier('light_oil'), 1.1);
  assert.equal(computeFactorioAppliedDamage(20, 'fire', 'small'), 18);
  assert.ok(computeFactorioAppliedDamage(20, 'physical', 'behemoth') < 20);
  assert.equal(NAUVIS_MEADOW_SAUSAGE_DOG_PROTOTYPE.naturalSegments, 1);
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
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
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

  // Position a Sausage Dog carrying oranges 12 tiles North of the Flamethrower turret (inside its North cone)
  const dog = engine.sausageDogSystem.dogs[0];
  assert.ok(dog);
  const turretCenterX = (13 + 0.5) * CAPYTORIO_TILE_SIZE;
  const turretCenterZ = (10 + 1.0) * CAPYTORIO_TILE_SIZE;
  dog.carriedItems.push('orange', 'orange');
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
  dog.state = 'chasing_orange';
  dog.lx = turretCenterX;
  dog.lz = turretCenterZ - 25.0; // 10 tiles North (between 6 and 30 tile cone)
  for (let n = 0; n < dog.activeSpineNodes; n++) {
    dog.spineX[n] = dog.lx;
    dog.spineZ[n] = dog.lz + n * SAUSAGE_DOG_SEG_SPACING_M;
    dog.spineYaw[n] = 0;
  }

  let sawFlameTracer = false;
  let poppedCount = 0;
  for (let i = 0; i < 60; i++) {
    engine.step(0.05, {
      onDogBooped: (_d, popped) => {
        if (popped === 'orange') poppedCount++;
      },
    });
    if (engine.sausageDogSystem.turretShots.some((s) => s.kind === 'flame')) {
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
  for (let i = 0; i < 10; i++) {
    engine.step(0.05);
  }
  assert.equal(engine.sausageDogSystem.kennels.length, 0, 'sausageDogKennelFrequency=0 must spawn zero wild Kennels');
  assert.equal(engine.sausageDogSystem.dogs.length, 0, 'sausageDogKennelFrequency=0 must spawn zero Sausage Dogs');
});

test('Every Sausage Dog body segment renders its own articulated millipede leg pair with metachronal gait wave and dynamic growth/shrink', () => {
  const system = new CapytorioSausageDogSystem();
  const kennel = { uid: 1, gx: 0, gz: 0, lx: 0, lz: 0, yaw: 0, spawnCooldownSec: 0 };
  system.kennels.push(kennel);
  const dog = system.spawnDogFromKennel(kennel, 0);
  assert.ok(dog);

  const renderer = new CapytorioSausageDogRenderer();
  const internal = renderer as unknown as {
    segmentUpperLegInstanced: THREE.InstancedMesh;
    segmentLowerLegInstanced: THREE.InstancedMesh;
    segmentPawInstanced: THREE.InstancedMesh;
    dogPool: Array<{
      frontLegLeft: { hipGroup: THREE.Group; kneeGroup: THREE.Group; pawGroup: THREE.Group };
      frontLegRight: { hipGroup: THREE.Group; kneeGroup: THREE.Group; pawGroup: THREE.Group };
      rearLegLeft: { hipGroup: THREE.Group; kneeGroup: THREE.Group; pawGroup: THREE.Group };
      rearLegRight: { hipGroup: THREE.Group; kneeGroup: THREE.Group; pawGroup: THREE.Group };
    }>;
  };

  // 1. Natural 1-segment dog (3 spine nodes: head + 1 body segment + caboose) renders 2 body-segment legs
  assert.equal(dog.activeSpineNodes, 3);
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0, true, 1.0);
  assert.equal(internal.segmentUpperLegInstanced.count, 2, '1 body segment renders 2 upper legs (left & right)');
  assert.equal(internal.segmentLowerLegInstanced.count, 2, '1 body segment renders 2 lower legs');
  assert.equal(internal.segmentPawInstanced.count, 2, '1 body segment renders 2 paws');

  // 2. Grow dog to 10 carried oranges (13 spine nodes = 11 body segments -> 22 segment legs + 2 front + 2 rear = 26 total legs)
  for (let i = 0; i < 10; i++) {
    dog.carriedItems.push('orange');
  }
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
  assert.equal(dog.activeSpineNodes, 13);

  // Lay the dog straight along +Z so lateral X offsets and stride Z offsets are crystal clear
  for (let n = 0; n < dog.activeSpineNodes; n++) {
    dog.spineX[n] = 10.0;
    dog.spineZ[n] = 20.0 - n * SAUSAGE_DOG_SEG_SPACING_M;
    dog.spineYaw[n] = 0;
  }
  dog.lx = dog.spineX[0];
  dog.lz = dog.spineZ[0];
  dog.yaw = 0;
  dog.vx = 0;
  dog.vz = 4.0;
  dog.gaitPhase = 2.1;

  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.4, true, 1.0);

  const expectedBodySegs = dog.activeSpineNodes - 2; // 11 body segments
  const expectedSegLegs = expectedBodySegs * 2; // 22 segment legs
  assert.equal(internal.segmentUpperLegInstanced.count, expectedSegLegs);
  assert.equal(internal.segmentLowerLegInstanced.count, expectedSegLegs);
  assert.equal(internal.segmentPawInstanced.count, expectedSegLegs);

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
    const spineWorldX = CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[n];
    const spineWorldZ = CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[n];
    const leftInst = segIdx * 2;
    const rightInst = segIdx * 2 + 1;

    internal.segmentUpperLegInstanced.getMatrixAt(leftInst, mat);
    posL.setFromMatrixPosition(mat);
    internal.segmentUpperLegInstanced.getMatrixAt(rightInst, mat);
    posR.setFromMatrixPosition(mat);

    // Left and right hips sit symmetrically at +-SAUSAGE_DOG_LEG_HIP_X * dogScale around the spine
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

    // Paws splay cleanly outside the body tube radius so overhead cameras clearly see the millipede legs
    const leftPawOut = spineWorldX - pawL.x;
    const rightPawOut = pawR.x - spineWorldX;
    assert.ok(
      leftPawOut > bodyTubeRadius && rightPawOut > bodyTubeRadius,
      `Segment ${n} paws must peek outside sausage tube radius (${bodyTubeRadius.toFixed(3)}m), got L=${leftPawOut.toFixed(3)}m R=${rightPawOut.toFixed(3)}m`
    );
    // Grounded stride heights stay near meadow floor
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

  // Front and rear legs also animate actively with 2-joint hip/knee articulation
  const vis = internal.dogPool[0];
  assert.ok(
    Math.abs(vis.frontLegLeft.hipGroup.rotation.x - vis.frontLegRight.hipGroup.rotation.x) > 0.05,
    'Front left and right articulated legs must step out of phase'
  );
  assert.ok(
    Math.abs(vis.rearLegLeft.hipGroup.rotation.x - vis.rearLegRight.hipGroup.rotation.x) > 0.05,
    'Rear left and right articulated legs must step out of phase'
  );

  // 4. Shrinking dog updates instanced leg counts cleanly without reallocating buffers
  const upperMatrixRefBefore = internal.segmentUpperLegInstanced.instanceMatrix.array;
  dog.carriedItems.length = 2;
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(2); // 5 nodes = 3 body segments -> 6 segment legs
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.8, true, 1.0);
  assert.equal(internal.segmentUpperLegInstanced.count, 6);
  assert.equal(internal.segmentLowerLegInstanced.count, 6);
  assert.equal(internal.segmentPawInstanced.count, 6);
  assert.equal(internal.segmentUpperLegInstanced.instanceMatrix.array, upperMatrixRefBefore);

  // 5. Removing all dogs hides all body-segment legs
  system.dogs.length = 0;
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 1.0, true, 1.0);
  assert.equal(internal.segmentUpperLegInstanced.count, 0);
  assert.equal(internal.segmentLowerLegInstanced.count, 0);
  assert.equal(internal.segmentPawInstanced.count, 0);

  renderer.dispose();
});

test('Long Sausage Dogs make sharper elastic corners smoothly without unrealistic tail snapping or tube kinking', () => {
  assert.ok(SAUSAGE_DOG_MAX_BEND_RAD >= 1.0, 'Long Sausage Dogs must allow sharper bends (~60 deg/link)');

  const system = new CapytorioSausageDogSystem();
  const kennel = { uid: 1, gx: -12, gz: -12, lx: -30, lz: -30, yaw: 0, spawnCooldownSec: 0 };
  system.kennels.push(kennel);
  const dog = system.spawnDogFromKennel(kennel, 0);
  assert.ok(dog);

  // Grow to a long 15-segment Sausage Dog (17 spine nodes)
  for (let i = 0; i < 14; i++) {
    dog.carriedItems.push('orange');
  }
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
  assert.equal(dog.activeSpineNodes, 17);

  // Lay straight along +Z in open meadow
  for (let n = 0; n < dog.activeSpineNodes; n++) {
    dog.spineX[n] = 0;
    dog.spineZ[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    dog.spineY[n] = 0;
    dog.spineYaw[n] = 0;
  }
  dog.lx = dog.spineX[0];
  dog.lz = dog.spineZ[0];
  dog.yaw = 0;
  dog.lastProgressX = dog.lx;
  dog.lastProgressZ = dog.lz;

  // Place a target sharply behind-and-right (135 deg hairpin corner) so the long dog carves a tight turn
  const spilled = [{ uid: 99, item: 'orange' as const, lx: 3.5, y: 0.2, lz: -5.5 }];
  const ctx = {
    dt: 0.05,
    peaceful: false,
    tutorialPaused: false,
    heroLocalX: -40,
    heroLocalY: 0,
    heroLocalZ: -40,
    spilledItems: spilled,
    fallenTrees: [],
    turrets: [],
    isTileWater: () => false,
    isTileSolidMachine: () => false,
    hasResourceAt: () => false,
    removeSpilledItemByIndex: (idx: number) => {
      spilled.splice(idx, 1);
    },
    spawnFallenOrange: () => {},
  };

  let maxNodeJumpPerStep = 0;
  let maxObservedBendRad = 0;
  const prevX = new Float32Array(dog.activeSpineNodes);
  const prevZ = new Float32Array(dog.activeSpineNodes);

  for (let step = 0; step < 36; step++) {
    for (let n = 0; n < dog.activeSpineNodes; n++) {
      prevX[n] = dog.spineX[n];
      prevZ[n] = dog.spineZ[n];
    }
    system.step(ctx);
    for (let n = 0; n < dog.activeSpineNodes; n++) {
      const moved = Math.hypot(dog.spineX[n] - prevX[n], dog.spineZ[n] - prevZ[n]);
      if (moved > maxNodeJumpPerStep) maxNodeJumpPerStep = moved;
      if (n >= 2) {
        const ax = dog.spineX[n - 2] - dog.spineX[n - 1];
        const az = dog.spineZ[n - 2] - dog.spineZ[n - 1];
        const bx = dog.spineX[n - 1] - dog.spineX[n];
        const bz = dog.spineZ[n - 1] - dog.spineZ[n];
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
  const renderer = new CapytorioSausageDogRenderer();
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.5, true, 1.0);
  const vis = (
    renderer as unknown as {
      dogPool: Array<{
        bodyMesh: THREE.Mesh;
        bodyPositions: Float32Array;
        bodyNormals: Float32Array;
      }>;
    }
  ).dogPool[0];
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
  const kennel = { uid: 1, gx: -10, gz: -10, lx: -25, lz: -25, yaw: 0, spawnCooldownSec: 0 };
  system.kennels.push(kennel);
  const dog = system.spawnDogFromKennel(kennel, 0);
  assert.ok(dog);

  for (let i = 0; i < 6; i++) dog.carriedItems.push('orange');
  dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
  for (let n = 0; n < dog.activeSpineNodes; n++) {
    dog.spineX[n] = 0;
    dog.spineZ[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    dog.spineY[n] = 0;
    dog.spineYaw[n] = 0;
  }
  dog.lx = dog.spineX[0];
  dog.lz = dog.spineZ[0];
  dog.yaw = 0;
  dog.lastProgressX = dog.lx;
  dog.lastProgressZ = dog.lz;

  // Create a U-shaped water dead-end pocket blocking front (gz >= 1), left (gx <= -1), and right (gx >= 1)
  // while open behind (-Z) so the dog MUST walk backward to escape without jumping into water!
  const ctx = {
    dt: 0.05,
    peaceful: false,
    tutorialPaused: false,
    heroLocalX: -40,
    heroLocalY: 0,
    heroLocalZ: -40,
    spilledItems: [{ uid: 77, item: 'orange' as const, lx: 0, y: 0.2, lz: 8.0 }],
    fallenTrees: [],
    turrets: [],
    isTileWater: (gx: number, gz: number) =>
      gz >= 1 || (gz >= -2 && (gx <= -1 || gx >= 1)),
    isTileSolidMachine: () => false,
    hasResourceAt: () => false,
    removeSpilledItemByIndex: () => {},
    spawnFallenOrange: () => {},
  };

  let enteredReverse = false;
  let returnedToForward = false;
  let minCabooseZ = dog.spineZ[dog.activeSpineNodes - 1];
  const startCabooseZ = minCabooseZ;

  for (let step = 0; step < 75; step++) {
    system.step(ctx);
    const cabZ = dog.spineZ[dog.activeSpineNodes - 1];
    if (cabZ < minCabooseZ) minCabooseZ = cabZ;
    if (dog.walkDir === -1) {
      enteredReverse = true;
    } else if (enteredReverse && dog.walkDir === 1) {
      returnedToForward = true;
    }
    // Dog must NEVER jump into water
    assert.ok(dog.spineY[0] <= 0.45, 'Dog must never climb-jump into water dead-ends');
  }

  assert.equal(enteredReverse, true, 'Stuck long Sausage Dog must smoothly shift into reverse (walkDir = -1)');
  assert.equal(returnedToForward, true, 'After backing out, Sausage Dog must shift cleanly back to forward locomotion');
  assert.ok(
    minCabooseZ < startCabooseZ - 1.2,
    `Reversing caboose must genuinely back out of dead-end (startZ=${startCabooseZ.toFixed(2)}, minZ=${minCabooseZ.toFixed(2)})`
  );

  // Verify renderer reverses leg kinematics when walkDir === -1 vs +1
  const renderer = new CapytorioSausageDogRenderer();
  const vis = (
    renderer as unknown as {
      dogPool: Array<{ frontLegLeft: { hipGroup: THREE.Group } }>;
    }
  ).dogPool[0];
  dog.gaitPhase = 1.1;
  dog.vx = 0;
  dog.vz = 3.0;
  dog.walkDir = 1;
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.2, true, 1.0);
  const fwdHipPitch = vis.frontLegLeft.hipGroup.rotation.x;
  dog.walkDir = -1;
  renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dog.lx, CAPYTORIO_WORLD_ORIGIN_Z + dog.lz, 0.2, true, 1.0);
  const revHipPitch = vis.frontLegLeft.hipGroup.rotation.x;
  assert.ok(
    Math.abs(fwdHipPitch - revHipPitch) > 0.15 && Math.sign(fwdHipPitch) !== Math.sign(revHipPitch),
    `Reverse walking must invert limb swing direction (fwd=${fwdHipPitch.toFixed(3)}, rev=${revHipPitch.toFixed(3)})`
  );
  renderer.dispose();
});

test('Sausage Dogs realistically jump onto and climb over other Sausage Dogs and solid obstacles in 3D to get unstuck', () => {
  const system = new CapytorioSausageDogSystem();
  const kennel = { uid: 1, gx: -12, gz: -12, lx: -30, lz: -30, yaw: 0, spawnCooldownSec: 0 };
  system.kennels.push(kennel);

  // Dog A (climber) heading +Z toward a fallen orange across Dog B
  const dogA = system.spawnDogFromKennel(kennel, 0);
  // Dog B (barrier) stretched horizontally across X at z = 1.35 directly blocking Dog A
  const dogB = system.spawnDogFromKennel(kennel, Math.PI * 0.5);
  assert.ok(dogA && dogB);

  for (let i = 0; i < 6; i++) {
    dogA.carriedItems.push('orange');
    dogB.carriedItems.push('orange');
  }
  dogA.activeSpineNodes = computeSausageDogSpineNodeCount(dogA.carriedItems.length);
  dogB.activeSpineNodes = computeSausageDogSpineNodeCount(dogB.carriedItems.length);

  for (let n = 0; n < dogA.activeSpineNodes; n++) {
    dogA.spineX[n] = 0;
    dogA.spineZ[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    dogA.spineY[n] = 0;
    dogA.spineYaw[n] = 0;
  }
  dogA.lx = dogA.spineX[0];
  dogA.lz = dogA.spineZ[0];
  dogA.yaw = 0;
  dogA.lastProgressX = dogA.lx;
  dogA.lastProgressZ = dogA.lz;

  for (let n = 0; n < dogB.activeSpineNodes; n++) {
    dogB.spineX[n] = 3.2 - n * SAUSAGE_DOG_SEG_SPACING_M;
    dogB.spineZ[n] = 1.35;
    dogB.spineY[n] = 0;
    dogB.spineYaw[n] = Math.PI * 0.5;
  }
  dogB.lx = dogB.spineX[0];
  dogB.lz = dogB.spineZ[0];
  dogB.yaw = Math.PI * 0.5;
  // Keep Dog B nibbling in place as a live sausage barrier
  dogB.state = 'nibbling_orange';
  dogB.nibbleTimerSec = 5.0;

  const spilledA = [{ uid: 501, item: 'orange' as const, lx: 0, y: 0.2, lz: 7.5 }];
  const ctx = {
    dt: 0.05,
    peaceful: false,
    tutorialPaused: false,
    heroLocalX: -40,
    heroLocalY: 0,
    heroLocalZ: -40,
    spilledItems: spilledA,
    fallenTrees: [],
    turrets: [],
    isTileWater: () => false,
    isTileSolidMachine: () => false,
    hasResourceAt: () => false,
    removeSpilledItemByIndex: (idx: number) => {
      spilledA.splice(idx, 1);
    },
    spawnFallenOrange: () => {},
  };

  let peakHeadY = 0;
  let peakMidBodyY = 0;
  let crossedOverDogB = false;

  const renderer = new CapytorioSausageDogRenderer();
  let renderedArchVerified = false;

  for (let step = 0; step < 90; step++) {
    system.step(ctx);
    if (dogA.spineY[0] > peakHeadY) peakHeadY = dogA.spineY[0];
    if (dogA.spineY[2] > peakMidBodyY) peakMidBodyY = dogA.spineY[2];
    if (dogA.lz > 2.6) crossedOverDogB = true;

    // Verify 3D arched body tube, head pitch, and lifted millipede legs mid-climb
    if (!renderedArchVerified && dogA.spineY[0] >= SAUSAGE_DOG_CLIMB_OVER_DOG_Y * 0.8 && dogA.spineY[2] > 0.2) {
      renderer.sync(system, CAPYTORIO_WORLD_ORIGIN_X + dogA.lx, CAPYTORIO_WORLD_ORIGIN_Z + dogA.lz, step * 0.05, true, 1.0);
      const internal = renderer as unknown as {
        dogPool: Array<{
          headGroup: THREE.Group;
          bodyPositions: Float32Array;
          bodyMesh: THREE.Mesh;
        }>;
      };
      const visA = internal.dogPool[0];
      assert.ok(visA.headGroup.position.y >= SAUSAGE_DOG_CLIMB_OVER_DOG_Y * 0.8);
      assert.ok(Math.abs(visA.headGroup.rotation.x) > 0.01, 'Climbing head must pitch along 3D arch slope');
      let maxTubeY = -Infinity;
      const vertCount = visA.bodyMesh.geometry.drawRange.count > 0 ? dogA.activeSpineNodes * 4 * 13 : 0;
      for (let v = 0; v < vertCount; v++) {
        const y = visA.bodyPositions[v * 3 + 1];
        if (y > maxTubeY) maxTubeY = y;
      }
      assert.ok(
        maxTubeY > SAUSAGE_DOG_BODY_CENTER_Y * SAUSAGE_DOG_VISUAL_SCALE + 0.65,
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
    dogA.spineY[0] <= 0.15,
    `Dog A must land smoothly back on meadow ground after climbing over (endY=${dogA.spineY[0].toFixed(3)}m)`
  );

  // Also verify jumping and climbing cleanly over a solid factory obstacle when triggered
  const dogC = dogA;
  dogC.lx = 0;
  dogC.lz = 0;
  dogC.yaw = 0;
  for (let n = 0; n < dogC.activeSpineNodes; n++) {
    dogC.spineX[n] = 0;
    dogC.spineZ[n] = -n * SAUSAGE_DOG_SEG_SPACING_M;
    dogC.spineY[n] = 0;
    dogC.spineSupportY[n] = 0;
    dogC.spineYaw[n] = 0;
  }
  dogC.hopVel = 0;
  dogC.climbCooldownSec = 0;
  system.triggerDogClimbJump(dogC, SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y);

  const spilledObs = [{ uid: 502, item: 'orange' as const, lx: 0, y: 0.2, lz: 8.5 }];
  const obsCtx = {
    ...ctx,
    spilledItems: spilledObs,
    removeSpilledItemByIndex: (idx: number) => {
      spilledObs.splice(idx, 1);
    },
    isTileSolidMachine: (gx: number, gz: number) => gx === 0 && gz === 1,
  };
  let peakObsY = 0;
  for (let step = 0; step < 50; step++) {
    system.step(obsCtx);
    if (dogC.spineY[0] > peakObsY) peakObsY = dogC.spineY[0];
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
