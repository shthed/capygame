import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  applyCapytorioLuaPackBundle,
  canRecyclerAcceptOutputItem,
  getCapytorioAgTowerOutputRemainingCapacity,
  getCapytorioBeeportRemainingCapacityForItem,
  getCapytorioRecyclerUsedOutputSlots,
  isCapytorioCatalogHydrated,
  readAllCanonicalLuaPacksFromNodeDisk,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  canCapytorioToolFlip,
  describeInserterDropLaneBadge,
} from '../core/CapytorioLogisticsMath';
import {
  computeFreehandTilePaintSteps,
  computeLinearBuildingDragSteps,
} from '../core/CapytorioSmartDragPlanner';
import {
  CapytorioFactoryEngine,
  resolveCapytorioPlaceableSpec,
} from './CapytorioFactoryEngine';
import {
  HERO_PATH_MAX_WAYPOINTS,
  computeCapytorioHeroPath,
  createHeroPathStepScratch,
  stepHeroPathMovement,
} from './CapytorioHeroPathfinder';
import {
  findSafeTutorialStandTile,
  hasClearHeroLineOfSight,
  isHeroInFootprintOrPlannedSolid,
  routeWalkableHeroPath,
} from '../tutorial/CapytorioTutorialRouters';
import { CapytorioPlayController } from './CapytorioPlayController';
import { CapytorioPowerWireRenderer } from '../render/CapytorioPowerWireRenderer';
import { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem';
import { CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE } from '../dogs/CapytorioTurretCombatMath';
import {
  buildCapytorioSelectionBoxGridCorners,
  projectCapytorioGridPolygonToViewport,
  projectCapytorioSelectionBoxToViewportInto,
  resolveCapytorioCanvasPointerMode,
  resolveCapytorioClipboardPointerAction,
} from '../CapytorioStateGuard';
import {
  CAPYTORIO_UNDERGROUND_IDLE_DRAG_MIN_SEC,
  beginUndergroundBeltTransit,
  createUndergroundBeltTransitState,
  shouldHeroEnterUndergroundBelt,
  stepUndergroundBeltTransit,
} from '../../engine/SurfaceCollisionMath';
import type { CapytorioMapSearchPin } from '../mapgen/CapytorioMapSearch';
import { scanCapytorioResourceTilesInRadius } from '../mapgen/CapytorioTerrainGen';
import { CapytorioZappyWorldKernel } from '../planets/zappy/CapytorioZappyWorldKernel';
import { CapytorioSwampWorldKernel } from '../planets/swamp/CapytorioSwampWorldKernel';

// Hydrate canonical Lua catalog synchronously once if not already hydrated in this worker
if (!isCapytorioCatalogHydrated()) {
  const diskPacks = readAllCanonicalLuaPacksFromNodeDisk();
  if (diskPacks) {
    applyCapytorioLuaPackBundle(diskPacks, 'bundled');
  }
}

function makeTestDog(
  id: number,
  tileX: number,
  tileZ: number,
  stolenItems: CapytorioItemId[],
  state: 'raiding' | 'retreating' = 'raiding'
) {
  return {
    id,
    kennelId: 0,
    prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
    tier: 'small' as const,
    state,
    lx: tileX * CAPYTORIO_TILE_SIZE,
    ly: 0,
    lz: tileZ * CAPYTORIO_TILE_SIZE,
    yaw: 0,
    gaitPhase: 0,
    naturalSegments: 1,
    maxSegments: 24,
    bodySegments: 1 + stolenItems.length,
    segmentHp: 35,
    damageAccum: 0,
    stolenItems: [...stolenItems],
  };
}

function attachPoweredTurretEngine(): {
  engine: CapytorioFactoryEngine;
  dogSys: CapytorioSausageDogSystem;
} {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  const dogSys = new CapytorioSausageDogSystem();
  engine.attachSausageDogModule(dogSys);
  return { engine, dogSys };
}

test('1. Laser turret fires continuously, rapidly pops all stolen items, and stops immediately on retreat', () => {
  const { engine, dogSys } = attachPoweredTurretEngine();
  const placed = engine.placeMachine('laser_turret', 10, 10, 0);
  assert.equal(placed.ok, true);
  const turret = placed.machine!;

  // Hydrate 1 dog in range carrying 4 stolen items
  dogSys.hydrate({
    kennels: [],
    dogs: [makeTestDog(101, 14, 10, ['iron_plate', 'copper_plate', 'coal', 'orange'])],
    activityScore: 50,
    evolutionFactor: 0.05,
    peacefulMode: false,
  });
  const dog = dogSys.getActiveDogs()[0];
  assert.equal(dog.stolenItems.length, 4);
  assert.equal(dog.state, 'raiding');

  // Step continuously in 0.05s increments — after initial rotation_speed slew alignment,
  // beam stays continuously active every tick until retreat
  let activeBeamTicks = 0;
  let slewTicks = 0;
  let retreatTick = -1;
  for (let tick = 0; tick < 160; tick++) {
    engine.step(0.05);
    const activeLasers = dogSys
      .getVfxPool()
      .filter((ev) => ev.active && ev.kind === 'laser' && ev.sourceId === turret.id);
    const curState: string = dog.state;
    if (curState !== 'retreating') {
      if (activeBeamTicks === 0 && activeLasers.length === 0) {
        slewTicks++;
        assert.ok(slewTicks <= 25, `laser turret failed to slew onto target within ${slewTicks} ticks`);
        continue;
      }
      assert.equal(
        activeLasers.length,
        1,
        `expected continuous uninterrupted laser beam while dog is active at tick ${tick}`
      );
      activeBeamTicks++;
    } else if (retreatTick === -1) {
      retreatTick = tick;
      assert.equal(dog.stolenItems.length, 0, 'all stolen items must drop before dog retreats');
      assert.equal(turret.turretTargetDogId, null, 'turret must drop target immediately on retreat');
      assert.equal(activeLasers.length, 0, 'laser beam VFX must extinguish immediately on retreat');
      break;
    }
  }

  assert.ok(slewTicks <= 15, `expected laser turret to slew onto target promptly, took ${slewTicks} ticks`);
  assert.ok(activeBeamTicks >= 10, `expected sustained rapid laser fire ticks, got ${activeBeamTicks}`);
  assert.ok(retreatTick > 0, 'dog must transition into retreating after dropping all items');

  // Further ticks must NOT fire on the retreating dog
  let firedAudioCount = 0;
  for (let i = 0; i < 15; i++) {
    engine.step(0.05, {
      onTurretFire: () => {
        firedAudioCount++;
      },
    });
  }
  assert.equal(firedAudioCount, 0, 'turret must not fire while dog is retreating');
  assert.equal(turret.turretTargetDogId, null);
  const lingeringLasers = dogSys
    .getVfxPool()
    .filter((ev) => ev.active && ev.kind === 'laser' && ev.sourceId === turret.id);
  assert.equal(lingeringLasers.length, 0);
});

test('2. Multiple turrets (lasers and gun turrets) intelligently choose separate targets and ignore retreating dogs', () => {
  const { engine, dogSys } = attachPoweredTurretEngine();
  const l1 = engine.placeMachine('laser_turret', 10, 10, 0).machine!;
  const l2 = engine.placeMachine('laser_turret', 12, 10, 0).machine!;
  const g1 = engine.placeMachine('gun_turret', 14, 10, 0).machine!;

  // 3 active threat dogs in range + 1 already retreating dog closest to the turrets
  dogSys.hydrate({
    kennels: [],
    dogs: [
      makeTestDog(200, 11, 13, [], 'retreating'),
      makeTestDog(201, 11, 15, ['iron_ore', 'iron_ore']),
      makeTestDog(202, 12, 15, ['copper_ore', 'copper_ore']),
      makeTestDog(203, 13, 15, ['coal', 'coal']),
    ],
    activityScore: 50,
    evolutionFactor: 0.05,
    peacefulMode: false,
  });

  engine.step(0.05);

  const chosen = [l1.turretTargetDogId, l2.turretTargetDogId, g1.turretTargetDogId];
  assert.ok(
    chosen.every((id) => id !== null && id !== 200),
    `no turret may target null or the retreating dog: ${JSON.stringify(chosen)}`
  );
  const uniqueTargets = new Set(chosen);
  assert.equal(
    uniqueTargets.size,
    3,
    `3 weapons in range of 3 active threats must choose 3 separate targets, got ${JSON.stringify(chosen)}`
  );
  assert.ok(uniqueTargets.has(201) && uniqueTargets.has(202) && uniqueTargets.has(203));
});

test('3. Deconstruct tool supports Buildings, Trees, and Ground Items toggles independently without touching belt items', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Verify pointer routing supports select_deconstruct
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'select_deconstruct',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: false,
    }),
    'select_box'
  );

  // Place a belt with an iron_plate ON the belt, plus an assembler
  const belt = engine.placeMachine('transport_belt', 20, 20, 1).machine!;
  belt.beltItems.push({
    uid: 99991,
    item: 'iron_plate',
    progress: 0.4,
    lane: 0,
    squish: 0,
    edgeProgress: 0,
  });
  const asm = engine.placeMachine('assembling_machine_1', 23, 20, 0).machine!;
  assert.ok(asm);

  // Spawn fallen ground items on an empty tile nearby (NOT on the belt)
  engine.spawnFallenOrange(21 * CAPYTORIO_TILE_SIZE, 0.05, 22 * CAPYTORIO_TILE_SIZE, 0, 0, 0, 0);
  engine.spawnProtectedRecoveryItem('copper_plate', 22 * CAPYTORIO_TILE_SIZE, 22 * CAPYTORIO_TILE_SIZE);
  assert.equal(engine.spilledItems.length, 2);

  // Find a region containing at least 2 standing trees on Capys World
  let treeMinGx = 0;
  let treeMinGz = 0;
  let foundTrees = 0;
  outer: for (let r = 10; r <= 90; r += 10) {
    for (let gz = -r; gz <= r; gz += 8) {
      for (let gx = -r; gx <= r; gx += 8) {
        let count = 0;
        for (let dz = 0; dz < 8; dz++) {
          for (let dx = 0; dx < 8; dx++) {
            if (engine.hasTreeAt(gx + dx, gz + dz)) count++;
          }
        }
        if (count >= 2) {
          treeMinGx = gx;
          treeMinGz = gz;
          foundTrees = count;
          break outer;
        }
      }
    }
  }
  assert.ok(foundTrees >= 2, 'should find a grove with >= 2 standing trees on Capys World');

  // 3A. Ground-items-only mode collects fallen ground items WITHOUT removing buildings or items on belts
  engine.setClipboardToolMode('select_deconstruct', 'box');
  engine.setDeconstructFilters({ buildings: false, trees: false, groundItems: true });
  const prevCopper = engine.getPocketItemCount('copper_plate');
  const prevOrange = engine.getPocketItemCount('orange');
  const prevIron = engine.getPocketItemCount('iron_plate');
  const groundRes = engine.deconstructInBox(19, 19, 26, 24);
  assert.equal(groundRes.collectedGroundItems, 2);
  assert.equal(groundRes.demolishedBuildings, 0);
  assert.equal(engine.spilledItems.length, 0);
  assert.equal(engine.getPocketItemCount('copper_plate'), prevCopper + 1);
  assert.equal(engine.getPocketItemCount('orange'), prevOrange + 1);
  assert.equal(engine.getPocketItemCount('iron_plate'), prevIron, 'must NOT pick up items from belts');
  assert.equal(belt.beltItems.length, 1, 'belt item must stay untouched on belt');
  assert.ok(engine.getMachineAt(20, 20), 'belt building must remain');
  assert.ok(engine.getMachineAt(23, 20), 'assembler building must remain');

  // 3B. Trees-only mode mass-chops trees (+3 Wood each) without removing buildings
  engine.setDeconstructFilters({ buildings: false, trees: true, groundItems: false });
  const woodBefore = engine.getPocketItemCount('wood');
  const treeRes = engine.deconstructInBox(treeMinGx, treeMinGz, treeMinGx + 7, treeMinGz + 7);
  assert.equal(treeRes.choppedTrees, foundTrees);
  assert.equal(treeRes.demolishedBuildings, 0);
  assert.equal(engine.getPocketItemCount('wood'), woodBefore + foundTrees * 3);

  // 3C. Buildings-only mode demolishes buildings cleanly without switching to paste mode or adding to blueprint library
  engine.setDeconstructFilters({ buildings: true, trees: false, groundItems: false });
  const bpCountBefore = engine.blueprintLibrary.length;
  const bldgRes = engine.deconstructInBox(19, 19, 26, 24);
  assert.equal(bldgRes.demolishedBuildings, 2);
  assert.equal(engine.getMachineAt(20, 20), undefined);
  assert.equal(engine.getMachineAt(23, 20), undefined);
  assert.equal(engine.clipboardToolState, 'select_deconstruct', 'stays in deconstruct mode after drag');
  assert.equal(engine.blueprintLibrary.length, bpCountBefore, 'deconstruct must not clutter blueprint library');
});

test('4. Dropped items and fruit falling from chopped trees onto a belt are picked up and carried by the belt', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Build a 3-tile eastbound transport belt line
  const b0 = engine.placeMachine('transport_belt', 10, 10, 1).machine!;
  const b1 = engine.placeMachine('transport_belt', 11, 10, 1).machine!;
  const b2 = engine.placeMachine('transport_belt', 12, 10, 1).machine!;
  assert.ok(b0 && b1 && b2);

  // Drop a Fresh orange (simulating fruit falling from a chopped tree) above belt b0
  engine.spawnFallenOrange(
    10 * CAPYTORIO_TILE_SIZE,
    1.1,
    10 * CAPYTORIO_TILE_SIZE + 0.35,
    0,
    -0.5,
    0,
    0.5
  );
  assert.equal(engine.spilledItems.length, 1);

  // Step until the orange falls onto belt b0 and rides downstream to b1/b2
  for (let i = 0; i < 45; i++) {
    engine.step(0.05);
  }

  assert.equal(engine.spilledItems.length, 0, 'falling fruit must be picked up off the ground by the belt');
  const totalOrangesOnBelts =
    b0.beltItems.filter((it) => it.item === 'orange').length +
    b1.beltItems.filter((it) => it.item === 'orange').length +
    b2.beltItems.filter((it) => it.item === 'orange').length;
  assert.equal(totalOrangesOnBelts, 1, 'belt line must carry the fallen fruit just like an inserter-placed item');
  assert.ok(
    b1.beltItems.some((it) => it.item === 'orange') || b2.beltItems.some((it) => it.item === 'orange'),
    'fallen fruit must advance downstream along the belt'
  );
});

test('5. Underground belt player suction only triggers when idle and dragged by belt, and moving inside exits from exit belt immediately', () => {
  // Entry predicate checks
  assert.equal(
    shouldHeroEnterUndergroundBelt(true, true, false, 3.0, 0.5),
    false,
    'walking/moving across an underground belt must NEVER suck the player in'
  );
  assert.equal(
    shouldHeroEnterUndergroundBelt(true, false, true, 3.0, 0.5),
    false,
    'belt immunity must prevent underground belt suction'
  );
  assert.equal(
    shouldHeroEnterUndergroundBelt(false, false, false, 3.0, 0.5),
    false,
    'airborne/jumping player must not enter underground belt'
  );
  assert.equal(
    shouldHeroEnterUndergroundBelt(true, false, false, 0, 0.5),
    false,
    'zero belt drag speed must not enter underground belt'
  );
  assert.equal(
    shouldHeroEnterUndergroundBelt(true, false, false, 3.0, CAPYTORIO_UNDERGROUND_IDLE_DRAG_MIN_SEC * 0.5),
    false,
    'must be sitting idle briefly while dragged by belt before entering'
  );
  assert.equal(
    shouldHeroEnterUndergroundBelt(true, false, false, 3.0, CAPYTORIO_UNDERGROUND_IDLE_DRAG_MIN_SEC),
    true,
    'grounded idle player being dragged by belt enters underground belt cleanly'
  );

  // Immediate exit from the exit belt when attempting to move inside an underground belt
  const transit = createUndergroundBeltTransitState();
  const started = beginUndergroundBeltTransit(
    transit,
    101,
    102,
    10,
    10,
    14,
    10,
    24.0,
    25.0,
    36.8,
    25.0,
    1,
    3.75
  );
  assert.equal(started, true);

  // Advance partway underground
  stepUndergroundBeltTransit(transit, 0.35, true, false, false);
  assert.equal(transit.active, true);
  assert.ok(transit.localX < 30, 'player should still be mid-tunnel');

  // Attempt to move -> must immediately emerge at the EXIT belt (endX, endZ)
  stepUndergroundBeltTransit(transit, 0.016, true, false, true);
  assert.equal(transit.active, false);
  assert.equal(transit.justExited, true);
  assert.equal(transit.justAborted, false);
  assert.equal(transit.hiddenUnderground, false);
  assert.equal(transit.localX, 36.8);
  assert.equal(transit.localZ, 25.0);
});

test('6. Map resource search finds ore patches, oil fields, buildings, assemblers by active recipe, chest items, and updates pinned ore live', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Place buildings, active-recipe assemblers, and a chest holding electronic circuits
  const asmGear = engine.placeMachine('assembling_machine_2', 12, 10, 0, 'iron_gear_wheel').machine!;
  const asmCircuit = engine.placeMachine('assembling_machine_2', 16, 10, 0, 'electronic_circuit').machine!;
  const laser = engine.placeMachine('laser_turret', 20, 10, 0).machine!;
  const chest = engine.placeMachine('steel_chest', 24, 10, 0).machine!;
  chest.outputBuffer.electronic_circuit = 150;
  assert.ok(asmGear && asmCircuit && laser && chest);

  // Deterministic synthetic resource tiles for rock-solid patch clustering + depletion tests
  const overrideTiles = [
    // Iron ore patch around (30, 30)
    { gx: 30, gz: 30, resource: 'iron_ore' as const, baseAmount: 1000 },
    { gx: 31, gz: 30, resource: 'iron_ore' as const, baseAmount: 1200 },
    { gx: 30, gz: 31, resource: 'iron_ore' as const, baseAmount: 800 },
    // Spaced Crude oil field around (-20, 15)
    { gx: -20, gz: 15, resource: 'crude_oil' as const, baseAmount: 5000 },
    { gx: -16, gz: 17, resource: 'crude_oil' as const, baseAmount: 7000 },
  ];
  // Seed demo ore overrides so engine.getResourceAt returns exact known richness on those tiles
  const oreMap = (engine as unknown as {
    demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    oreRemainingOverrides: Map<string, number>;
  });
  for (const t of overrideTiles) {
    oreMap.demoOreOverrides.set(`${t.gx},${t.gz}`, {
      resource: t.resource,
      initialAmount: t.baseAmount,
    });
    oreMap.oreRemainingOverrides.set(`${t.gx},${t.gz}`, t.baseAmount);
  }

  // 6A. Search Iron ore patch
  const ironRes = engine.searchMap('iron ore', {
    category: 'resource',
    overrideScannedTiles: overrideTiles,
  });
  assert.ok(ironRes.results.length >= 1);
  const ironPatch = ironRes.results.find((r) => r.resourceId === 'iron_ore')!;
  assert.ok(ironPatch, 'should find clustered Iron ore patch');
  assert.equal(ironPatch.tileCount, 3);
  assert.equal(ironPatch.remainingAmount, 3000);

  // 6B. Search Oil field
  const oilRes = engine.searchMap('oil', {
    category: 'resource',
    overrideScannedTiles: overrideTiles,
  });
  const oilPatch = oilRes.results.find((r) => r.resourceId === 'crude_oil')!;
  assert.ok(oilPatch, 'should find clustered Crude oil field');
  assert.equal(oilPatch.tileCount, 2);
  assert.equal(oilPatch.remainingAmount, 12000);

  // 6C. Search assembler with active recipe ("electronic circuit")
  const recipeRes = engine.searchMap('electronic circuit', {
    category: 'recipe',
    overrideScannedTiles: overrideTiles,
  });
  assert.ok(
    recipeRes.results.some((r) => r.kind === 'recipe' && r.machineId === asmCircuit.id),
    'must find assembler actively crafting Electronic circuit'
  );
  assert.ok(
    !recipeRes.results.some((r) => r.machineId === asmGear.id),
    'must not match Iron gear assembler when searching Electronic circuit'
  );

  // 6D. Search building ("laser turret") and chest contents ("electronic circuit")
  const turretRes = engine.searchMap('laser turret', {
    category: 'building',
    overrideScannedTiles: overrideTiles,
  });
  assert.ok(turretRes.results.some((r) => r.kind === 'building' && r.machineId === laser.id));

  const chestRes = engine.searchMap('electronic circuit', {
    category: 'building',
    overrideScannedTiles: overrideTiles,
  });
  assert.ok(chestRes.results.some((r) => r.kind === 'chest_item' && r.machineId === chest.id));

  // 6E. Live-updating FFF-426 resource pin tracks remaining ore as patch is mined
  const pin: CapytorioMapSearchPin = {
    id: ironPatch.id,
    kind: 'resource',
    title: ironPatch.title,
    subtitle: ironPatch.subtitle,
    resourceId: 'iron_ore',
    gx: ironPatch.gx,
    gz: ironPatch.gz,
    radiusTiles: ironPatch.radiusTiles,
    colorHex: ironPatch.colorHex,
    remainingAmount: ironPatch.remainingAmount,
    tileCount: ironPatch.tileCount,
    minGx: ironPatch.minGx,
    maxGx: ironPatch.maxGx,
    minGz: ironPatch.minGz,
    maxGz: ironPatch.maxGz,
  };

  // Mine 1,000 ore from tile (30,30) -> live pin drops from 3,000 to 2,000
  oreMap.oreRemainingOverrides.set('30,30', 0);
  const refreshed = engine.refreshMapPin(pin);
  assert.equal(refreshed.remainingAmount, 2000);
  assert.equal(refreshed.tileCount, 2);
  assert.equal(refreshed.depleted, false);

  // Deplete all remaining tiles -> live pin reports Depleted
  oreMap.oreRemainingOverrides.set('31,30', 0);
  oreMap.oreRemainingOverrides.set('30,31', 0);
  const depletedPin = engine.refreshMapPin(refreshed);
  assert.equal(depletedPin.remainingAmount, 0);
  assert.equal(depletedPin.depleted, true);
  assert.equal(depletedPin.subtitle, 'Depleted');

  // 6F. Live-updating chest_item pin reflects current item count and preserves chest subtitle
  const chestHit = chestRes.results.find((r) => r.kind === 'chest_item' && r.machineId === chest.id)!;
  const chestPin: CapytorioMapSearchPin = {
    id: chestHit.id,
    kind: 'chest_item',
    title: chestHit.title,
    subtitle: chestHit.subtitle,
    itemId: chestHit.itemId,
    machineId: chestHit.machineId,
    gx: chestHit.gx,
    gz: chestHit.gz,
    radiusTiles: chestHit.radiusTiles,
    colorHex: chestHit.colorHex,
    remainingAmount: chestHit.remainingAmount,
  };
  chest.outputBuffer.electronic_circuit = 42;
  const refreshedChestPin = engine.refreshMapPin(chestPin);
  assert.equal(refreshedChestPin.remainingAmount, 42);
  assert.equal(refreshedChestPin.depleted, false);
  assert.ok(refreshedChestPin.title.includes('42'));
  assert.equal(refreshedChestPin.subtitle, chestHit.subtitle);

  // 6G. Idle recipe pin refresh is idempotent (never grows "(idle) (idle)...")
  const recipeHit = recipeRes.results.find((r) => r.kind === 'recipe' && r.machineId === asmCircuit.id)!;
  asmCircuit.recipeId = undefined;
  let recipePin: CapytorioMapSearchPin = {
    id: recipeHit.id,
    kind: 'recipe',
    title: recipeHit.title,
    subtitle: recipeHit.subtitle,
    recipeId: recipeHit.recipeId,
    machineId: recipeHit.machineId,
    gx: recipeHit.gx,
    gz: recipeHit.gz,
    radiusTiles: recipeHit.radiusTiles,
    colorHex: recipeHit.colorHex,
  };
  for (let i = 0; i < 5; i++) {
    recipePin = engine.refreshMapPin(recipePin);
  }
  assert.equal(recipePin.title, recipeHit.title);
  assert.equal(recipePin.subtitle, 'Idle');
});

test('7. Cross-weapon target spreading (Laser + Tesla) picks separate threats and Rocket turrets skip retreating dogs', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  const zappyWorldKernel = new CapytorioZappyWorldKernel();
  const swampWorldKernel = new CapytorioSwampWorldKernel();
  engine.attachFulgoraModule(zappyWorldKernel);
  engine.attachGlebaModule(swampWorldKernel);

  const dogSys = new CapytorioSausageDogSystem();
  engine.attachSausageDogModule(dogSys);

  // Place a Laser turret and a Tesla turret side by side, plus a Rocket turret
  const laser = engine.placeMachine('laser_turret', 0, 0, 0).machine!;
  const tesla = engine.placeMachine('tesla_turret', 3, 0, 0).machine!;
  const rocket = engine.placeMachine('rocket_turret', -4, 0, 0).machine!;
  assert.ok(laser && tesla && rocket);

  // Two active raiding dogs in range (dog 401 closer to laser, dog 402 slightly farther)
  dogSys.hydrate({
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
    kennels: [],
    dogs: [
      makeTestDog(401, 4, 0, ['iron_plate', 'iron_plate', 'copper_plate', 'copper_plate'], 'raiding'),
      makeTestDog(402, 5, 1, ['iron_plate', 'iron_plate', 'copper_plate', 'copper_plate'], 'raiding'),
    ],
  });

  engine.step(0.1);

  // Laser picks closest dog (401); Tesla shares engine's per-tick target assignment table and picks 402
  const teslaEvents = zappyWorldKernel.drainRecentTeslaZaps();
  assert.ok(teslaEvents.length >= 1, 'Tesla turret should fire');
  assert.equal(laser.turretTargetDogId, 401, 'Laser turret should engage closest threat 401');
  assert.equal(
    teslaEvents[teslaEvents.length - 1].primaryTargetDogId,
    402,
    'Tesla turret must split onto unassigned threat 402 instead of piling onto 401'
  );

  // Now switch all dogs to retreating -> Rocket turret must NOT fire any rockets
  const rocketsBefore = swampWorldKernel.getTelemetry().totalRocketsFired;
  dogSys.hydrate({
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
    kennels: [],
    dogs: [
      makeTestDog(403, -2, 0, [], 'retreating'),
      makeTestDog(404, -1, 1, [], 'retreating'),
    ],
  });
  engine.step(1.5);
  assert.equal(
    swampWorldKernel.getTelemetry().totalRocketsFired,
    rocketsBefore,
    'Rocket turret must never fire on retreating Sausage Dogs'
  );
});

test('8. scanCapytorioResourceTilesInRadius deduplicates cached chunks without double-scanning tiles', () => {
  const tiles = scanCapytorioResourceTilesInRadius(0, 0, 48, true);
  const seen = new Set<string>();
  for (let i = 0; i < tiles.length; i++) {
    const key = `${tiles[i].gx},${tiles[i].gz}`;
    assert.equal(seen.has(key), false, `duplicate scanned resource tile at ${key}`);
    seen.add(key);
  }
});

test('13. Activating copy/cut/paste/deconstruct clears held item in hand and suppresses power-pole wire previews', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Place a power pole nearby so wire preview targets exist when holding another pole
  assert.equal(engine.placeMachine('small_electric_pole', 6, 6, 0).ok, true);
  engine.hoveredGx = 8;
  engine.hoveredGz = 6;
  engine.step(0.05);

  const wireRenderer = new CapytorioPowerWireRenderer();
  const internalWire = wireRenderer as unknown as {
    supplyMesh: THREE.InstancedMesh;
    ghostSupplyMesh: THREE.Mesh;
    previewLines: THREE.LineSegments;
  };

  // Equip small_electric_pole -> power pole supply & wire preview must be active
  assert.equal(engine.equipPlaceableTool('small_electric_pole'), true);
  assert.equal(engine.selectedTool, 'small_electric_pole');
  wireRenderer.sync(engine, 0.016);
  assert.equal(internalWire.ghostSupplyMesh.visible, true, 'holding pole shows ghost supply area');
  assert.equal(internalWire.previewLines.visible, true, 'holding pole shows preview wire connections');

  // Switch to Deconstruct -> held item must clear to 'mine' AND pole preview overlays must hide
  engine.setClipboardToolMode('select_deconstruct', 'box');
  assert.equal(engine.clipboardToolState, 'select_deconstruct');
  assert.equal(engine.selectedTool, 'mine', 'deconstruct tool must clear held item in hand');
  wireRenderer.sync(engine, 0.016);
  assert.equal(internalWire.ghostSupplyMesh.visible, false, 'deconstruct must hide pole ghost supply');
  assert.equal(internalWire.previewLines.visible, false, 'deconstruct must hide pole preview wires');
  assert.equal(internalWire.supplyMesh.visible, false, 'deconstruct must hide pole supply overlay when not hovering/inspecting a pole');

  // Defense-in-depth: even if selectedTool were mutated directly while deconstruct is active, renderer must hide pole previews
  engine.selectedTool = 'small_electric_pole';
  wireRenderer.sync(engine, 0.016);
  assert.equal(internalWire.ghostSupplyMesh.visible, false, 'renderer must suppress ghost supply during clipboard mode');
  assert.equal(internalWire.previewLines.visible, false, 'renderer must suppress preview wires during clipboard mode');

  // Copy, Cut, and Paste activation paths must also clear held item in hand
  engine.equipPlaceableTool('medium_electric_pole');
  engine.setClipboardToolMode('select_copy', 'box');
  assert.equal(engine.selectedTool, 'mine', 'copy tool must clear held item in hand');

  engine.equipPlaceableTool('big_electric_pole');
  engine.setClipboardToolMode('select_cut', 'box');
  assert.equal(engine.selectedTool, 'mine', 'cut tool must clear held item in hand');

  // Copy the pole into blueprint library, equip another pole, then activate Paste -> hand clears
  const copyRes = engine.captureBlueprint(engine.selectMachinesInBox(5, 5, 7, 7), 'copy');
  assert.equal(copyRes.count, 1);
  engine.clearClipboard();
  engine.equipPlaceableTool('substation');
  assert.equal(engine.selectedTool, 'substation');
  assert.equal(engine.activateLastBlueprint(), true);
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.selectedTool, 'mine', 'paste tool must clear held item in hand');

  // Selecting a saved blueprint from library also clears held item in hand
  const bpId = engine.blueprintLibrary[0]?.id;
  assert.ok(bpId);
  engine.clearClipboard();
  engine.equipPlaceableTool('small_electric_pole');
  assert.ok(engine.selectBlueprintFromLibrary(bpId));
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.selectedTool, 'mine', 'selecting blueprint from library must clear held item');

  wireRenderer.dispose();
});

test('14. World-anchored selection box projection keeps starting corner fixed when camera pans via WASD', () => {
  const viewport = { left: 0, top: 0, width: 1280, height: 720 };
  const cam = new THREE.PerspectiveCamera(48, viewport.width / viewport.height, 0.5, 500);
  const vpMat = new THREE.Matrix4();

  const projectBox = (
    camTargetX: number,
    camTargetZ: number,
    startFGx: number,
    startFGz: number,
    endFGx: number,
    endFGz: number
  ) => {
    cam.position.set(
      CAPYTORIO_WORLD_ORIGIN_X + camTargetX,
      26,
      CAPYTORIO_WORLD_ORIGIN_Z + camTargetZ + 14
    );
    cam.lookAt(
      CAPYTORIO_WORLD_ORIGIN_X + camTargetX,
      0,
      CAPYTORIO_WORLD_ORIGIN_Z + camTargetZ
    );
    cam.updateMatrixWorld();
    vpMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const corners = buildCapytorioSelectionBoxGridCorners(startFGx, startFGz, endFGx, endFGz);
    return projectCapytorioGridPolygonToViewport(
      corners,
      vpMat.elements,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      CAPYTORIO_TILE_SIZE,
      0.08,
      viewport
    );
  };

  // Start drag at world (0, 0), end at (2, 1) with camera centered on (0, 0)
  const beforeWasd = projectBox(0, 0, 0, 0, 2, 1);
  assert.equal(beforeWasd.length, 4);

  // Move camera +12m East (+X) and -10m North (-Z) via WASD while keeping world start fixed at (0, 0)
  // and moving cursor's world target to (6, -3)
  const afterWasd = projectBox(12, -10, 0, 0, 6, -3);
  assert.equal(afterWasd.length, 4);
  assert.ok(
    afterWasd[0].x < beforeWasd[0].x - 50,
    'starting world corner must shift left on screen when camera moves East (anchored to ground, not screen)'
  );
  assert.ok(
    afterWasd[0].y > beforeWasd[0].y + 50,
    'starting world corner must shift down on screen when camera moves North (anchored to ground, not screen)'
  );

  // Walk far North (-120m) so the starting corner passes behind the camera near plane -> clean finite clipping
  const farNorth = projectBox(0, -120, 0, 0, 2, -45);
  assert.ok(farNorth.length >= 3, 'near-plane clipping must keep a valid polygon');
  for (const pt of farNorth) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), 'projected coordinates must remain finite');
  }

  // Zero-allocation Into buffer matches exact coordinates and returns 0 when entire box is behind camera
  const outXY = new Float32Array(24);
  const intoCount = projectCapytorioSelectionBoxToViewportInto(
    0,
    0,
    2,
    -45,
    vpMat.elements,
    CAPYTORIO_WORLD_ORIGIN_X,
    CAPYTORIO_WORLD_ORIGIN_Z,
    CAPYTORIO_TILE_SIZE,
    0.08,
    viewport,
    outXY
  );
  assert.equal(intoCount, farNorth.length);
  for (let i = 0; i < intoCount; i++) {
    assert.ok(Math.abs(outXY[i * 2] - farNorth[i].x) < 1e-3);
    assert.ok(Math.abs(outXY[i * 2 + 1] - farNorth[i].y) < 1e-3);
  }
  const fullyBehindCount = projectCapytorioSelectionBoxToViewportInto(
    0,
    20,
    2,
    24,
    vpMat.elements,
    CAPYTORIO_WORLD_ORIGIN_X,
    CAPYTORIO_WORLD_ORIGIN_Z,
    CAPYTORIO_TILE_SIZE,
    0.08,
    viewport,
    outXY
  );
  assert.equal(fullyBehindCount, 0, 'selection entirely behind camera near plane must clip to 0 points');
});

test('15. Equipping/placing items clears current Inspect target and pressing Rotate only rotates the ghost in hand', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Place a belt facing East (dir = 1), then inspect it explicitly
  const beltRes = engine.placeMachine('transport_belt', 10, 10, 1);
  assert.equal(beltRes.ok, true);
  assert.equal(engine.inspectedKey, null, 'placing a belt must clear/not set inspectedKey');
  assert.equal(engine.inspectedTile, null, 'placing a belt must clear/not set inspectedTile');

  engine.inspectTileAt(10, 10);
  assert.equal(engine.inspectedKey, '10,10');
  assert.deepEqual(engine.inspectedTile, { gx: 10, gz: 10 });

  // Equipping a placeable item clears the active Inspect target
  assert.equal(engine.equipPlaceableTool('inserter'), true);
  assert.equal(engine.inspectedKey, null, 'equipping a placeable item must clear inspectedKey');
  assert.equal(engine.inspectedTile, null, 'equipping a placeable item must clear inspectedTile');

  // Re-inspect the belt at (10, 10), then place an inserter at (12, 10) -> placement clears inspection
  engine.inspectTileAt(10, 10);
  assert.equal(engine.inspectedKey, '10,10');
  assert.equal(engine.placeMachine('inserter', 12, 10, 0).ok, true);
  assert.equal(engine.inspectedKey, null, 'placing an item must clear the current Inspect target');
  assert.equal(engine.inspectedTile, null);

  // Pipette on the belt grabs transport_belt in hand and clears Inspect target (no stale inspect pin)
  engine.inspectTileAt(12, 10);
  const pip = engine.pipetteAt(10, 10);
  assert.equal(pip.picked, true);
  assert.equal(pip.tool, 'transport_belt');
  assert.equal(engine.inspectedKey, null, 'pipette must clear Inspect target so R rotates the ghost');

  // Controller rotateCapytorioDirection with a placeable item in hand must rotate ONLY the ghost,
  // never an inspected or hovered placed belt/building
  const mockHost = {
    capytorioEngine: engine,
    capytorioRuntime: {
      resolveCapytorioPlaceableSpec,
      canCapytorioToolFlip,
    },
    markCapytorioDirty: () => {},
    emitCapytorioSnapshot: () => {},
  };
  const controller = new CapytorioPlayController(mockHost as unknown as never);

  // Even if the belt is inspected AND hovered while holding transport_belt, pressing R rotates ONLY the ghost
  engine.equipPlaceableTool('transport_belt');
  engine.inspectTileAt(10, 10);
  engine.hoveredGx = 10;
  engine.hoveredGz = 10;
  engine.selectedDir = 0;
  const beltBefore = engine.getMachineAt(10, 10)!.dir;
  const nextDir = controller.rotateCapytorioDirection(false);
  assert.equal(nextDir, 1, 'ghost direction must advance CW');
  assert.equal(engine.selectedDir, 1);
  assert.equal(
    engine.getMachineAt(10, 10)!.dir,
    beltBefore,
    'pressing R while holding a placeable item must NOT rotate previously inspected or hovered belt'
  );

  // When hand is empty ('mine'), pressing R still rotates the inspected belt as expected
  engine.equipPlaceableTool('mine');
  engine.inspectTileAt(10, 10);
  const rotatedMachineDir = controller.rotateCapytorioDirection(false);
  assert.equal(rotatedMachineDir, ((beltBefore + 1) & 3), 'empty hand R rotates inspected belt');
  assert.equal(engine.getMachineAt(10, 10)!.dir, ((beltBefore + 1) & 3));
});

test('9. CapytorioHeroPathfinder A* routes cleanly around walls/water, snaps blocked goals, and steps with zero allocations', () => {
  const pathX = new Float32Array(HERO_PATH_MAX_WAYPOINTS);
  const pathZ = new Float32Array(HERO_PATH_MAX_WAYPOINTS);

  // 1. Open ground collapses to a single direct waypoint at the exact clicked coordinate
  const directLen = computeCapytorioHeroPath(
    0,
    0,
    11.2,
    4.6,
    () => false,
    pathX,
    pathZ
  );
  assert.equal(directLen, 1, 'Clear straight path should simplify to 1 waypoint');
  assert.ok(Math.abs(pathX[0] - 11.2) < 1e-4);
  assert.ok(Math.abs(pathZ[0] - 4.6) < 1e-4);

  // 2. Vertical wall at gx=3 spanning gz=-3..3 forces A* to detour cleanly around it without touching blocked tiles
  const isWallBlocked = (gx: number, gz: number) => gx === 3 && gz >= -3 && gz <= 3;
  const detourLen = computeCapytorioHeroPath(
    0,
    0,
    12,
    0,
    isWallBlocked,
    pathX,
    pathZ
  );
  assert.ok(detourLen >= 2, `Expected detour waypoints around wall, got ${detourLen}`);
  assert.ok(Math.abs(pathX[detourLen - 1] - 12) < 1e-4);
  assert.ok(Math.abs(pathZ[detourLen - 1] - 0) < 1e-4);

  // Walk the full path with stepHeroPathMovement and verify the hero arrives without ever entering the wall
  const scratch = createHeroPathStepScratch();
  let hx = 0;
  let hz = 0;
  let yaw = 0;
  let idx = 0;
  let arrived = false;
  for (let tick = 0; tick < 200; tick++) {
    stepHeroPathMovement(hx, hz, yaw, pathX, pathZ, detourLen, idx, 12, 0.05, scratch);
    hx = scratch.nextX;
    hz = scratch.nextZ;
    yaw = scratch.yaw;
    idx = scratch.nextIndex;
    const gx = Math.round(hx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(hz / CAPYTORIO_TILE_SIZE);
    assert.equal(isWallBlocked(gx, gz), false, `Hero must not clip into blocked wall tile (${gx},${gz})`);
    if (scratch.arrived) {
      arrived = true;
      break;
    }
  }
  assert.equal(arrived, true, 'Hero must arrive cleanly at destination after detouring around wall');
  assert.ok(Math.hypot(hx - 12, hz) < 0.35);

  // 3. Clicking directly on a blocked wall tile snaps to nearest walkable neighbor
  const snapLen = computeCapytorioHeroPath(
    0,
    0,
    6,
    0,
    isWallBlocked,
    pathX,
    pathZ
  );
  assert.ok(snapLen >= 1, 'Blocked goal should snap to closest walkable neighbor');
  const endGx = Math.round(pathX[snapLen - 1] / CAPYTORIO_TILE_SIZE);
  const endGz = Math.round(pathZ[snapLen - 1] / CAPYTORIO_TILE_SIZE);
  assert.equal(isWallBlocked(endGx, endGz), false, 'Snapped final tile must be walkable');
});

test('10. Smart belt drag preserves perpendicular colliding belts and automatically places paired underground belts', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.addPocketItem('transport_belt', 20);
  engine.addPocketItem('underground_belt', 6);

  // Place a 2-belt North-South crossing bus at gx=6 and gx=7 (facing South dir=2)
  assert.equal(engine.placeMachine('transport_belt', 6, 4, 2).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 6, 5, 2).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 6, 6, 2).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 7, 4, 2).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 7, 5, 2).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 7, 6, 2).ok, true);

  // Smart-drag an East-facing belt line along gz=5 from gx=4 straight across gx=6,7 to gx=9
  engine.selectedTool = 'transport_belt';
  engine.beginHistoryBatch('Smart belt jump');
  const session = engine.createSmartBeltDragSession('transport_belt', 4, 5, true);
  const step = engine.stepSmartBeltDrag(session, 9, 5);
  engine.commitHistoryBatch('Smart belt jump');

  assert.equal(step.changed, true);
  // Both perpendicular crossing belts remain intact facing South!
  assert.equal(engine.getMachineAt(6, 5)?.type, 'belt');
  assert.equal(engine.getMachineAt(6, 5)?.dir, 2, 'First crossing belt must keep South orientation');
  assert.equal(engine.getMachineAt(7, 5)?.type, 'belt');
  assert.equal(engine.getMachineAt(7, 5)?.dir, 2, 'Second crossing belt must keep South orientation');
  // Entry and exit underground belts placed automatically on either side of the crossing bus!
  assert.equal(engine.getMachineAt(5, 5)?.type, 'tunnel', 'Pre-collision tile must auto-convert to entrance underground belt');
  assert.equal(engine.getMachineAt(5, 5)?.dir, 1);
  assert.equal(engine.getMachineAt(8, 5)?.type, 'tunnel', 'Far-side tile must auto-place exit underground belt');
  assert.equal(engine.getMachineAt(8, 5)?.dir, 1);
  assert.equal(engine.getMachineAt(9, 5)?.type, 'belt', 'Regular belt resumes after exit tunnel');
});

test('11. Boop prompt always appears on-foot when in range of any visible sausage dog (raiding, retreating, peaceful) and hides out of range; weapons bar stays hidden', () => {
  const { engine, dogSys } = attachPoweredTurretEngine();
  engine.setHeroRuntimeState(0, 0);

  // Peaceful mode ON with nearby dog -> nearestBoopDog MUST still appear so Boop is always available in range
  dogSys.hydrate({
    kennels: [],
    dogs: [makeTestDog(901, 1, 0, [], 'raiding')],
    activityScore: 10,
    evolutionFactor: 0.01,
    peacefulMode: true,
  });
  const peacefulSnap = engine.getUiSnapshot().nearestBoopDog;
  assert.ok(
    peacefulSnap !== null && peacefulSnap.dogId === 901,
    'Nearby sausage dog in peaceful mode must still expose nearestBoopDog so Boop button appears'
  );

  // Retreating dog nearby (peaceful OFF) -> nearestBoopDog MUST appear
  dogSys.hydrate({
    kennels: [],
    dogs: [makeTestDog(902, 1, 0, [], 'retreating')],
    activityScore: 10,
    evolutionFactor: 0.01,
    peacefulMode: false,
  });
  const retreatingSnap = engine.getUiSnapshot().nearestBoopDog;
  assert.ok(
    retreatingSnap !== null && retreatingSnap.dogId === 902,
    'Retreating sausage dog in range must expose nearestBoopDog'
  );

  // Actively raiding dog in range -> nearestBoopDog MUST be populated
  dogSys.hydrate({
    kennels: [],
    dogs: [makeTestDog(903, 1, 0, [], 'raiding')],
    activityScore: 10,
    evolutionFactor: 0.01,
    peacefulMode: false,
  });
  const boopSnap = engine.getUiSnapshot().nearestBoopDog;
  assert.ok(boopSnap !== null && boopSnap.dogId === 903, 'Raiding dog in range must expose nearestBoopDog');

  // Out-of-range dog -> nearestBoopDog MUST be null
  dogSys.hydrate({
    kennels: [],
    dogs: [makeTestDog(904, 25, 0, [], 'raiding')],
    activityScore: 10,
    evolutionFactor: 0.01,
    peacefulMode: false,
  });
  assert.equal(
    engine.getUiSnapshot().nearestBoopDog,
    null,
    'Out-of-range sausage dog must not expose nearestBoopDog'
  );

  const vehicleHudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioVehicleHudBar.tsx'),
    'utf8'
  );
  assert.equal(
    vehicleHudSrc.includes('data-testid="capytorio-hero-weapon-bar"'),
    false,
    'Weapons menu must remain hidden until combat is finalized'
  );
  assert.ok(
    vehicleHudSrc.includes('data-testid="capytorio-boop-shoo-btn"') &&
      vehicleHudSrc.includes('{showBoop && ('),
    'Vehicle HUD bar must show Boop whenever on-foot and in range of a sausage dog'
  );
});

test('12. Desktop/mobile HUD polish, Inspect/Pipette mode, blueprint stride, Q/Inspect clipboard clear & WASD smart drag wiring', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();

  // 1. Inspect/Pipette mode flag & blueprint stride helper
  assert.equal(engine.getUiSnapshot().inspectPipetteMode, false);
  engine.inspectPipetteMode = true;
  assert.equal(engine.getUiSnapshot().inspectPipetteMode, true);
  assert.equal(engine.isInHistoryBatch(), false);
  engine.beginHistoryBatch('Test batch');
  assert.equal(engine.isInHistoryBatch(), true);
  engine.commitHistoryBatch('Test batch');
  assert.equal(engine.isInHistoryBatch(), false);

  assert.equal(engine.placeMachine('transport_belt', 2, 2, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 3, 2, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 2, 3, 1).ok, true);
  engine.captureBlueprint(
    [engine.getMachineAt(2, 2)!, engine.getMachineAt(3, 2)!, engine.getMachineAt(2, 3)!],
    'copy'
  );
  assert.deepEqual(
    engine.getActiveBlueprintStride(),
    { width: 2, height: 2 },
    'Active blueprint stride must report bounding box footprint for Factorio-style tiled dragging'
  );

  // 2. Desktop vs mobile paste action routing
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: false,
      pointerType: 'mouse',
      hasLockedPasteAnchor: false,
    }),
    'stamp_blueprint'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: true,
      pointerType: 'touch',
      hasLockedPasteAnchor: false,
    }),
    'position_blueprint'
  );

  // 3. UI layout & control wiring invariants across CapyGameView, CapytorioHud, RemoteViewBar, Quickbar, and Controller
  const root = process.cwd();
  const viewSrc = fs.readFileSync(path.resolve(root, 'src/capygame/components/CapyGameView.tsx'), 'utf8');
  const hudSrc = fs.readFileSync(path.resolve(root, 'src/capygame/capytorio/ui/CapytorioHud.tsx'), 'utf8');
  const remoteSrc = fs.readFileSync(path.resolve(root, 'src/capygame/capytorio/ui/CapytorioRemoteViewBar.tsx'), 'utf8');
  const quickbarSrc = fs.readFileSync(path.resolve(root, 'src/capygame/capytorio/ui/CapytorioQuickbar.tsx'), 'utf8');
  const ctrlSrc = fs.readFileSync(path.resolve(root, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'), 'utf8');

  // Menu reorganization: no mode switcher, no Organs button, Settings first top-left
  assert.equal(viewSrc.includes('data-testid="game-mode-switcher"'), false);
  assert.equal(viewSrc.includes('data-testid="menu-organs-explorer-btn"'), false);
  assert.equal(viewSrc.includes('data-testid="toggle-organs-menu-btn"'), false);
  const menuStart = viewSrc.indexOf('data-testid="top-menu-dropdown"');
  const settingsIdx = viewSrc.indexOf('data-testid="open-settings-btn"', menuStart);
  const pauseIdx = viewSrc.indexOf('data-testid="toggle-pause-btn"', menuStart);
  assert.ok(menuStart > 0 && settingsIdx > menuStart && settingsIdx < pauseIdx, 'Settings button must be first (top-left) inside top-menu-dropdown');

  // Desktop mouse never triggers touch joystick indicator; right-click paths & runs
  assert.ok(viewSrc.includes("if (g.pointerType !== 'mouse') {"));
  assert.ok(viewSrc.includes('commandCapytorioHeroPathToNdc('));
  assert.ok(viewSrc.includes('commandForestHeroWalkToNdc('));
  assert.ok(viewSrc.includes('beginCapytorioBlueprintStampDrag('));

  // Top-left Capys Orbit button removed; Remote View bar cleaned up
  assert.equal(hudSrc.includes('data-testid="capytorio-planet-orbit-btn"'), false);
  assert.equal(remoteSrc.includes('Remote View [M]'), false);
  assert.equal(remoteSrc.includes('data-testid="capytorio-remote-view-search-btn"'), false);
  assert.ok(remoteSrc.includes('{isActivelyRemoteViewing && ('));
  assert.ok(remoteSrc.includes('{platforms.length > 0 && ('));

  // Quickbar status line removed; Inspect/Pipette toggle & FREE badge wired
  assert.equal(quickbarSrc.includes('data-testid="capytorio-selected-status-bar"'), false);
  assert.ok(quickbarSrc.includes('data-testid="capytorio-quickbar-free-badge"'));
  assert.ok(quickbarSrc.includes('data-inspect-mode={inspectPipetteMode ? \'inspect_pipette\' : \'inspect\'}'));

  // Controller clears copy/paste on Q & inspect, and steps WASD smart drag without pointermove
  assert.ok(ctrlSrc.includes("label: 'Cleared copy / paste mode'"));
  assert.ok(ctrlSrc.includes('if (hasSmartDragSession && (heroMoved || (this.host.smartDragFollowActive && smartDragCamMoved)))'));
  assert.ok(ctrlSrc.includes('if (this.blueprintStampDragActive && heroMoved)'));
});

test('13. PR 4B: Linear building drag, freehand tile paint, expanded copy/paste, touch pills, drop-lane badges & modal scroll isolation', () => {
  // 1. Axis-locked footprint-spaced building drag planner
  const asmRow = computeLinearBuildingDragSteps(0, 0, 10, 1, 3, 3, null);
  assert.equal(asmRow.axis, 'x');
  assert.deepEqual(asmRow.tiles, [
    { gx: 0, gz: 0 },
    { gx: 3, gz: 0 },
    { gx: 6, gz: 0 },
    { gx: 9, gz: 0 },
  ]);
  const lockedRow = computeLinearBuildingDragSteps(0, 0, 6, 9, 3, 3, 'x');
  assert.equal(lockedRow.axis, 'x', 'Locked axis must hold X even when cursor drifts in Z');
  assert.deepEqual(lockedRow.tiles, [
    { gx: 0, gz: 0 },
    { gx: 3, gz: 0 },
    { gx: 6, gz: 0 },
  ]);
  const wallColNeg = computeLinearBuildingDragSteps(5, 5, 5, 2, 1, 1, null);
  assert.equal(wallColNeg.axis, 'z');
  assert.deepEqual(wallColNeg.tiles, [
    { gx: 5, gz: 5 },
    { gx: 5, gz: 4 },
    { gx: 5, gz: 3 },
    { gx: 5, gz: 2 },
  ]);

  // 2. Continuous freehand tile paint planner (no gaps on fast cursor sweeps)
  const tileSweep = computeFreehandTilePaintSteps(0, 0, 4, 2);
  assert.equal(tileSweep[0].gx, 0);
  assert.equal(tileSweep[0].gz, 0);
  assert.equal(tileSweep[tileSweep.length - 1].gx, 4);
  assert.equal(tileSweep[tileSweep.length - 1].gz, 2);
  for (let i = 1; i < tileSweep.length; i++) {
    assert.ok(
      Math.max(
        Math.abs(tileSweep[i].gx - tileSweep[i - 1].gx),
        Math.abs(tileSweep[i].gz - tileSweep[i - 1].gz)
      ) <= 1,
      'Freehand tile paint steps must be 8-connected without skipped tiles'
    );
  }

  // 3. Desktop left-drag vs touch Build Drag pointer routing
  const basePtr = {
    button: 0,
    cameraMode: 'oblique' as const,
    selectedTool: 'assembling_machine_1',
    isSmartDragTool: false,
    isLinearBuildTool: true,
    isSurfaceTileTool: false,
    canStartBeltReorient: false,
    hasActiveRailPreview: false,
    hasDemolishableAtCursor: false,
    isUfoAirFlightActive: false,
    isDrivingVehicleOrTrain: false,
    mouselookEnabled: true,
  };
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...basePtr, pointerType: 'mouse' }),
    'linear_build_drag',
    'Desktop left-drag with building tool must use linear_build_drag'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...basePtr, pointerType: 'touch', touchBuildDragEnabled: false }),
    'joystick_move',
    'Touch drag without Build Drag toggle preserves walk gesture'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...basePtr, pointerType: 'touch', touchBuildDragEnabled: true }),
    'linear_build_drag',
    'Touch drag with Build Drag enabled must use linear_build_drag'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...basePtr,
      pointerType: 'mouse',
      selectedTool: 'concrete',
      isLinearBuildTool: false,
      isSurfaceTileTool: true,
    }),
    'tile_paint_drag',
    'Desktop left-drag with surface tile tool must use tile_paint_drag'
  );

  // 4. Live FFF-442 inserter drop-lane badge labels
  assert.equal(describeInserterDropLaneBadge(1, 0, false), 'Far Lane');
  assert.equal(describeInserterDropLaneBadge(1, 0, true), 'Near Lane');
  assert.equal(describeInserterDropLaneBadge(1, 1, false), 'Right Lane');
  assert.equal(describeInserterDropLaneBadge(1, 1, true), 'Left Lane');
  assert.equal(describeInserterDropLaneBadge(1, null, false), 'Right Lane');
  assert.equal(describeInserterDropLaneBadge(1, null, true), 'Left Lane');

  // 5. Expanded entity copy/paste: assembler modules, requester chest logistic slots, pump isolation, combinator config
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  const asmA = engine.placeMachine('assembling_machine_2', 0, 0, 0).machine!;
  const asmB = engine.placeMachine('assembling_machine_2', 4, 0, 0).machine!;
  engine.setAssemblerRecipeAt(0, 0, 'iron_gear_wheel');
  engine.installModuleOnMachine(0, 0, 'speed_module');
  assert.equal(engine.copyEntitySettingsAt(0, 0).ok, true);
  assert.equal(engine.pasteEntitySettingsAt(4, 0).ok, true);
  assert.equal(asmB.recipeId, 'iron_gear_wheel');
  assert.deepEqual(asmB.modules, ['speed_module']);
  assert.ok(asmA);

  // Inserter inspect exposes live inserterDropLaneLabel against perpendicular belt
  engine.placeMachine('transport_belt', 10, 0, 0); // North belt
  engine.placeMachine('inserter', 9, 0, 1); // East inserter dropping onto North belt -> perpendicular
  const insInspectDefault = engine.inspectTileSnapshot(9, 0);
  assert.equal(insInspectDefault.machine?.inserterDropLaneLabel, 'Far Lane');
  engine.flipMachineAt(9, 0, 'vertical');
  const insInspectFlipped = engine.inspectTileSnapshot(9, 0);
  assert.equal(insInspectFlipped.machine?.inserterDropLaneLabel, 'Near Lane');

  // Copying/pasting a flipped East inserter onto another East inserter must preserve dir=1 and copy flipped=true
  const insB = engine.placeMachine('inserter', 9, 4, 1).machine!;
  assert.equal(engine.copyEntitySettingsAt(9, 0).ok, true);
  assert.equal(engine.pasteEntitySettingsAt(9, 4).ok, true);
  assert.equal(insB.dir, 1, 'Pasting flipped onto East inserter must not rotate it 180 deg');
  assert.equal(insB.flipped, true, 'Pasting flipped onto East inserter must copy flipped=true');

  // Pump settings must stay isolated from storage chests
  const pumpA = engine.placeMachine('pump', 14, 0, 1).machine!;
  const pumpB = engine.placeMachine('pump', 14, 4, 1).machine!;
  const chestA = engine.placeMachine('iron_chest', 18, 0, 0).machine!;
  pumpA.pumpFilterFluidId = 'water';
  assert.equal(engine.copyEntitySettingsAt(14, 0).ok, true);
  assert.equal(engine.entitySettingsClipboard?.sourceType, 'pump');
  assert.equal(engine.pasteEntitySettingsAt(18, 0).ok, false, 'Pump clipboard must not paste onto iron chest');
  assert.equal(engine.pasteEntitySettingsAt(14, 4).ok, true, 'Pump clipboard must paste onto another pump');
  assert.equal(pumpB.pumpFilterFluidId, 'water');
  assert.ok(chestA);

  // Requester chest logistic requests copy/paste cleanly and never paste onto non-storage chest-archetype buildings (pipe/wall)
  const reqA = engine.placeMachine('requester_chest', 22, 0, 0).machine!;
  const reqB = engine.placeMachine('requester_chest', 24, 0, 0).machine!;
  engine.placeMachine('pipe', 26, 0, 0);
  reqA.logisticConfig = {
    requests: [{ item: 'iron_plate', count: 50 }],
  };
  assert.equal(engine.copyEntitySettingsAt(22, 0).ok, true);
  assert.equal(engine.pasteEntitySettingsAt(24, 0).ok, true);
  assert.deepEqual(reqB.logisticConfig?.requests, [{ item: 'iron_plate', count: 50 }]);
  assert.equal(
    engine.pasteEntitySettingsAt(26, 0).ok,
    false,
    'Chest settings must not paste onto non-storage pipe sharing chest archetype'
  );

  // 6. Scroll & zoom isolation + touch action pill + header Flip H/V wiring across drawers & modals
  const root = process.cwd();
  const scrollCheckedFiles = [
    'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx',
    'src/capygame/capytorio/ui/CapytorioInventoryCraftDrawer.tsx',
    'src/capygame/capytorio/ui/CapytorioTrainInspectorModal.tsx',
    'src/capygame/capytorio/ui/CapytorioBlueprintLibraryDrawer.tsx',
    'src/capygame/capytorio/ui/CapytorioTechDrawer.tsx',
    'src/capygame/capytorio/ui/CapytorioPediaView.tsx',
    'src/capygame/capytorio/ui/CapytorioMapSearchPanel.tsx',
    'src/capygame/capytorio/ui/CapytorioWorldGenDrawer.tsx',
    'src/capygame/capytorio/ui/CapytorioHud.tsx',
  ];
  for (const rel of scrollCheckedFiles) {
    const src = fs.readFileSync(path.resolve(root, rel), 'utf8');
    assert.ok(src.includes('onWheel={(e) => e.stopPropagation()}'), `${rel} must isolate wheel zoom`);
    assert.ok(src.includes('overscroll-contain touch-pan-y'), `${rel} must isolate touch overscroll/pan`);
  }
  const hudSrc = fs.readFileSync(path.resolve(root, 'src/capygame/capytorio/ui/CapytorioHud.tsx'), 'utf8');
  const infoSrc = fs.readFileSync(path.resolve(root, 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'), 'utf8');
  const viewSrc = fs.readFileSync(path.resolve(root, 'src/capygame/components/CapyGameView.tsx'), 'utf8');
  assert.ok(hudSrc.includes('data-testid="capytorio-touch-action-pill"'));
  assert.ok(hudSrc.includes('data-testid="capytorio-touch-flip-h-btn"'));
  assert.ok(hudSrc.includes('data-testid="capytorio-touch-flip-v-btn"'));
  assert.ok(hudSrc.includes('data-testid="capytorio-touch-paste-config-btn"'));
  assert.ok(infoSrc.includes('data-testid="capytorio-info-header-flip-h-btn"'));
  assert.ok(infoSrc.includes('data-testid="capytorio-info-header-flip-v-btn"'));
  assert.ok(infoSrc.includes('data-testid="capytorio-info-inserter-lane-badge"'));
  assert.ok(viewSrc.includes('data-testid="capytorio-touch-hold-ring"'));
});

test('14. Intelligent hero pathing immediately routes around buildings from squeezed starts and keeps tutorial stand tiles out of the way', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Place a 3x3 solid Assembler at (11..13, 10..12)
  assert.equal(engine.placeMachine('assembling_machine_1', 11, 10, 0).ok, true);

  const isTileBlocked = (gx: number, gz: number): boolean => {
    const m = engine.getMachineAt(gx, gz);
    return Boolean(m && m.type !== 'belt' && m.type !== 'tunnel');
  };

  // 1. Squeezed start right against the West face (floatGx = 10.52 -> rounds to blocked tile 11!)
  // Hero must immediately snap out on its side and path cleanly around the building to (15, 11).
  const pathX = new Float32Array(HERO_PATH_MAX_WAYPOINTS);
  const pathZ = new Float32Array(HERO_PATH_MAX_WAYPOINTS);
  const squeezedLen = computeCapytorioHeroPath(
    10.52 * CAPYTORIO_TILE_SIZE,
    11.0 * CAPYTORIO_TILE_SIZE,
    15.0 * CAPYTORIO_TILE_SIZE,
    11.0 * CAPYTORIO_TILE_SIZE,
    isTileBlocked,
    pathX,
    pathZ
  );
  assert.ok(squeezedLen >= 2, `Expected multi-waypoint detour around 3x3 building, got ${squeezedLen}`);
  const firstWpGx = pathX[0] / CAPYTORIO_TILE_SIZE;
  assert.ok(
    firstWpGx < 10.75,
    `First waypoint must move around West exterior rather than walking into blocked tile 11 (got gx=${firstWpGx.toFixed(2)})`
  );
  for (let i = 0; i < squeezedLen; i++) {
    const wx = Math.round(pathX[i] / CAPYTORIO_TILE_SIZE);
    const wz = Math.round(pathZ[i] / CAPYTORIO_TILE_SIZE);
    assert.equal(isTileBlocked(wx, wz), false, `Waypoint (${wx},${wz}) must never enter solid building`);
  }

  // 2. Sub-tile diagonal corner LOS check must reject grazing the corner of (11..13, 10..12)
  assert.equal(
    hasClearHeroLineOfSight(engine, 10.4, 9.6, 11.6, 10.4, 0.44),
    false,
    'Diagonal corner skim past a solid building must not be treated as clear LOS'
  );
  const tutorialRoute = routeWalkableHeroPath(
    engine,
    { gx: 10, gz: 11 },
    { gx: 15, gz: 11 },
    0,
    2000,
    { x: 10.48, z: 11.0 }
  );
  assert.ok(tutorialRoute.length >= 2, 'Tutorial hero route must immediately detour around solid Assembler');
  for (const pt of tutorialRoute) {
    assert.equal(isTileBlocked(pt.gx, pt.gz), false, `Tutorial waypoint (${pt.gx},${pt.gz}) must not overlap solid Assembler`);
  }

  // 3. Out-of-the-way tutorial stand selection avoids BOTH current footprint and upcoming planned solids
  const upcoming = new Set<string>();
  // Reserve East & South sides as upcoming solid buildings (e.g. next assemblers in the row)
  for (let gx = 20; gx <= 26; gx++) {
    for (let gz = 23; gz <= 26; gz++) {
      upcoming.add(`${gx},${gz}`);
    }
  }
  const stand = findSafeTutorialStandTile(
    engine,
    20,
    20,
    3,
    3,
    21.0,
    21.0,
    7.0,
    upcoming,
    true
  );
  assert.ok(stand, 'Must find a safe exterior stand tile around (20..22, 20..22)');
  if (stand) {
    assert.equal(
      isHeroInFootprintOrPlannedSolid(stand.gx, stand.gz, 20, 20, 3, 3, 0.55, upcoming),
      false,
      `Chosen stand (${stand.gx},${stand.gz}) must lie cleanly outside both current footprint and upcoming planned solids`
    );
  }
});

test('15. Ammo turrets enforce inventory_size = 1 (manual load/withdraw & inserter cap) and chest +All only adds pocket stock even in Free Build Mode', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();

  // 1. Place Gun turret and verify inventory_size = 1 inspection metadata
  engine.addPocketItem('gun_turret', 1);
  engine.addPocketItem('firearm_magazine', 250);
  engine.addPocketItem('piercing_rounds_magazine', 40);
  const placed = engine.placeMachine('gun_turret', 6, 4, 0);
  assert.ok(placed.ok && placed.machine, 'Gun turret must place cleanly');

  const emptyInsp = engine.inspectTileAt(6, 4);
  assert.equal(emptyInsp.turret?.kind, 'gun_turret');
  assert.equal(emptyInsp.turret?.inventorySize, 1);
  assert.equal(emptyInsp.turret?.ammoStackSize, 200);
  assert.equal(emptyInsp.turret?.ammoCount, 0);

  // Manual deposit fills at most 1 stack (200 magazines) into slot 1
  const loaded1 = engine.depositPocketItemToChest(6, 4, 'firearm_magazine', 250);
  assert.equal(loaded1, 200, 'Gun turret inventory_size=1 must cap manual firearm_magazine load at 1 stack (200)');
  assert.equal(engine.getPocketItemCount('firearm_magazine'), 50);

  // Non-ammo items and a second ammo type are rejected while slot 1 is occupied
  engine.addPocketItem('iron_plate', 20);
  assert.equal(engine.depositPocketItemToChest(6, 4, 'iron_plate', 10), 0, 'Gun turret must reject non-ammo items');
  assert.equal(
    engine.depositPocketItemToChest(6, 4, 'piercing_rounds_magazine', 10),
    0,
    'Gun turret inventory_size=1 must reject a second magazine type while slot 1 is occupied'
  );

  // Withdraw all firearm_magazine frees slot 1 so piercing_rounds_magazine can be loaded
  const withdrawn = engine.withdrawChestItemToPocket(6, 4, 'firearm_magazine', 99999);
  assert.equal(withdrawn, 200);
  assert.equal(engine.getPocketItemCount('firearm_magazine'), 250);
  assert.equal(engine.depositPocketItemToChest(6, 4, 'piercing_rounds_magazine', 40), 40);
  assert.equal(engine.inspectTileAt(6, 4).turret?.ammoItem, 'piercing_rounds_magazine');
  assert.equal(engine.inspectTileAt(6, 4).turret?.ammoCount, 40);

  // 2. Beeport has 14 slots (7 robot + 7 repair), and passing pocket count (or 0) in Free Build Mode never mints extra items
  engine.freeBuildMode = true;
  const beeportRes = engine.placeMachine('beeport', 12, 4, 0);
  assert.ok(beeportRes.ok && beeportRes.machine);
  engine.addPocketItem('worker_bee', 150);
  const pocketBees = engine.getPocketItemCount('worker_bee');
  const addedAll = engine.depositPocketItemToChest(12, 4, 'worker_bee', pocketBees);
  assert.equal(addedAll, 150, '+All with 150 worker bees in pocket must only deposit 150 (never fill all 14 slots)');
  assert.equal(beeportRes.machine.outputBuffer.worker_bee, 150);
  assert.equal(engine.getPocketItemCount('worker_bee'), 0);
  assert.equal(
    engine.depositPocketItemToChest(12, 4, 'worker_bee', 0),
    0,
    'Depositing 0 pocket stock must never clamp to 1 even in Free Build Mode'
  );
  assert.equal(beeportRes.machine.outputBuffer.worker_bee, 150);
});

test('16. Factorio 2.1.26 nuances: Beeport 7+7 split slots, Agricultural tower 3+3 slots, Recycler 12 result slots, Lab/Biolab 1-slot-per-pack, and Flamethrower min_range 6 + 100 oil buffer', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;

  // 1. Beeport enforces 7 robot slots (worker_bee/forager_bee -> max 350) + 7 repair_pack slots (max 700), rejecting other items
  engine.addPocketItem('beeport', 1);
  engine.addPocketItem('worker_bee', 400);
  engine.addPocketItem('forager_bee', 100);
  engine.addPocketItem('repair_pack', 800);
  engine.addPocketItem('iron_plate', 50);
  const bpRes = engine.placeMachine('beeport', 4, 4, 0);
  assert.ok(bpRes.ok && bpRes.machine);

  assert.equal(
    engine.depositPocketItemToChest(4, 4, 'iron_plate', 50),
    0,
    'Beeport must reject non-bee, non-repair items like iron_plate'
  );
  assert.equal(
    engine.depositPocketItemToChest(4, 4, 'worker_bee', 400),
    350,
    'Beeport 7 robot slots hold at most 7 * 50 = 350 worker_bees'
  );
  assert.equal(
    engine.depositPocketItemToChest(4, 4, 'forager_bee', 10),
    0,
    'Beeport must reject extra forager_bees when all 7 robot slots are occupied by worker_bees'
  );
  assert.equal(
    engine.depositPocketItemToChest(4, 4, 'repair_pack', 800),
    700,
    'Beeport 7 material slots hold at most 7 * 100 = 700 repair_packs independently of full robot slots'
  );
  assert.equal(engine.withdrawChestItemToPocket(4, 4, 'worker_bee', 100), 100);
  assert.equal(
    engine.depositPocketItemToChest(4, 4, 'forager_bee', 100),
    100,
    'Withdrawing 2 robot slots (100 worker_bees) frees 2 robot slots for 100 forager_bees'
  );

  // 2. Agricultural tower enforces input_inventory_size = 3 (seeds, stack 10 -> max 30) & output_inventory_size = 3 (fruit stack 50 -> max 150)
  engine.addPocketItem('agricultural_tower', 1);
  engine.addPocketItem('yuzu_melon_seed', 40);
  engine.addPocketItem('lotus_nut_seed', 20);
  const agRes = engine.placeMachine('agricultural_tower', 12, 4, 0);
  assert.ok(agRes.ok && agRes.machine);
  assert.equal(
    engine.depositPocketItemToChest(12, 4, 'iron_plate', 10),
    0,
    'Agricultural tower must reject non-seed items'
  );
  assert.equal(
    engine.depositPocketItemToChest(12, 4, 'yuzu_melon_seed', 20),
    20,
    'Agricultural tower accepts 2 slots (20 yuzu_melon_seeds)'
  );
  assert.equal(
    engine.depositPocketItemToChest(12, 4, 'lotus_nut_seed', 20),
    10,
    'Agricultural tower 3rd seed slot accepts only 10 lotus_nut_seeds'
  );
  assert.equal(
    getCapytorioAgTowerOutputRemainingCapacity(agRes.machine.outputBuffer, 'yuzu_melon'),
    150,
    'Empty Agricultural tower output_inventory_size=3 holds 3 * 50 = 150 fruits'
  );
  agRes.machine.outputBuffer.yuzu_melon = 100;
  assert.equal(
    getCapytorioAgTowerOutputRemainingCapacity(agRes.machine.outputBuffer, 'lotus_nut'),
    50,
    'With 2 output slots holding yuzu_melon (100), 1 output slot (50) remains for lotus_nut'
  );
  assert.equal(engine.withdrawChestItemToPocket(12, 4, 'yuzu_melon', 100), 100);

  // 3. Recycler enforces result_inventory_size = 12 distinct output slots
  const recOut: Partial<Record<CapytorioItemId, number>> = {
    iron_gear_wheel: 1,
    solid_fuel: 1,
    concrete: 1,
    ice: 1,
    steel_plate: 1,
    battery: 1,
    stone: 1,
    advanced_circuit: 1,
    copper_cable: 1,
    processing_unit: 1,
    low_density_structure: 1,
    hol_ore: 1,
  };
  assert.equal(getCapytorioRecyclerUsedOutputSlots(recOut), 12);
  assert.equal(
    canRecyclerAcceptOutputItem(recOut, 'iron_gear_wheel', 5),
    true,
    'Recycler can still stack into one of its 12 existing partial result slots'
  );
  assert.equal(
    canRecyclerAcceptOutputItem(recOut, 'iron_plate', 1),
    false,
    'Recycler must reject a 13th distinct output item when all 12 result slots are occupied'
  );

  // 4. Lab / Biolab enforce 1 slot per science pack base type (max 200) and reject conflicting quality in the same slot
  engine.addPocketItem('lab', 1);
  engine.addPocketItem('automation_science_pack', 250);
  engine.addPocketItem('automation_science_pack@rare', 10);
  const labRes = engine.placeMachine('lab', 18, 4, 0);
  assert.ok(labRes.ok && labRes.machine);
  assert.equal(
    engine.depositPocketItemToChest(18, 4, 'automation_science_pack', 250),
    200,
    'Lab holds at most 1 stack (200) of automation_science_pack'
  );
  assert.equal(
    engine.depositPocketItemToChest(18, 4, 'automation_science_pack@rare', 10),
    0,
    'Lab 1-slot-per-pack-type must reject a second quality of automation_science_pack while slot is occupied'
  );
  assert.equal(engine.withdrawChestItemToPocket(18, 4, 'automation_science_pack', 200), 200);
  assert.equal(
    engine.depositPocketItemToChest(18, 4, 'automation_science_pack@rare', 10),
    10,
    'After clearing the slot, rare automation_science_pack can occupy the slot'
  );

  // 5. Flamethrower turret exposes min_range = 6 and fluid_buffer_size = 100 in inspection and rejects targets < 6 tiles
  engine.addPocketItem('flamethrower_turret', 1);
  const flameRes = engine.placeMachine('flamethrower_turret', 24, 4, 0);
  assert.ok(flameRes.ok && flameRes.machine);
  const flameInspect = engine.inspectTileAt(24, 4);
  assert.equal(flameInspect.turret?.minRangeTiles, 6);
  assert.equal(flameInspect.turret?.rangeTiles, 30);
  assert.equal(flameInspect.turret?.fluidBufferCapacity, 100);

  // 6. Dual-buffer Beeport launch: UI-deposited worker_bees in outputBuffer are counted & checked out by CapytorioBotNetwork,
  // and returning bees in inputBuffer remain withdrawable via withdrawChestItemToPocket
  const botSnapBefore = engine.botNetwork.getSnapshot(engine.machines.values());
  assert.equal(
    botSnapBefore.availableConstructionBots,
    250,
    'CapytorioBotNetwork must count UI-deposited worker_bees stored in outputBuffer'
  );
  assert.equal(
    botSnapBefore.availableLogisticBots,
    100,
    'CapytorioBotNetwork must count UI-deposited forager_bees stored in outputBuffer'
  );
  bpRes.machine.powerSatisfaction01 = 1;
  engine.addPocketItem('storage_chest', 1);
  engine.addPocketItem('transport_belt', 5);
  const chestRes = engine.placeMachine('storage_chest', 4, 9, 0);
  assert.ok(chestRes.ok && chestRes.machine);
  chestRes.machine.outputBuffer.transport_belt = 5;
  engine.botNetwork.addConstructionGhost({ gx: 8, gz: 9, toolId: 'transport_belt', dir: 0 });
  engine.botNetwork.step(0.25, Array.from(engine.machines.values()), {
    onBuildGhost: () => true,
  });
  const botSnapAfterLaunch = engine.botNetwork.getSnapshot(engine.machines.values());
  assert.equal(
    botSnapAfterLaunch.activeConstructionBots,
    1,
    'UI-deposited worker_bee in beeport outputBuffer must launch to build queued ghost'
  );
  // Simulate returning bee docking into inputBuffer and verify withdrawal draws cleanly from inputBuffer + outputBuffer
  bpRes.machine.inputBuffer.worker_bee = 3;
  bpRes.machine.outputBuffer.worker_bee = 2;
  assert.equal(
    engine.withdrawChestItemToPocket(4, 4, 'worker_bee', 5),
    5,
    'Withdrawing bees must pull across both outputBuffer and docked inputBuffer'
  );
  assert.equal(bpRes.machine.inputBuffer.worker_bee ?? 0, 0);
  assert.equal(bpRes.machine.outputBuffer.worker_bee ?? 0, 0);

  // 7. NaN / negative count bounds never corrupt capacities or deposit items
  assert.equal(
    engine.depositPocketItemToChest(4, 4, 'worker_bee', Number.NaN),
    0,
    'NaN deposit amount must return 0'
  );
  assert.equal(
    engine.depositPocketItemToChest(4, 4, 'worker_bee', -5),
    0,
    'Negative deposit amount must return 0'
  );
  assert.equal(
    canRecyclerAcceptOutputItem(recOut, 'iron_gear_wheel', Number.NaN),
    false,
    'canRecyclerAcceptOutputItem must reject NaN addCount'
  );
  assert.equal(
    canRecyclerAcceptOutputItem(recOut, 'iron_gear_wheel', -2),
    false,
    'canRecyclerAcceptOutputItem must reject negative addCount'
  );
  assert.equal(
    getCapytorioBeeportRemainingCapacityForItem({ worker_bee: Number.NaN }, { worker_bee: 50 }, 'worker_bee'),
    300,
    'NaN buffer values must be ignored instead of propagating NaN in Beeport capacity math'
  );
});

test('17. Hierarchical two-level hero pathfinder routes around massive curved cliffs & lakes across 400+ tiles without getting stuck', () => {
  // Simulate returning Home from (186, -364) -> (0, 0) blocked by a huge curved cliff ridge + lake wall
  // with narrow natural passes at (110, -200) and (-20, -100)
  const isBlocked = (gx: number, gz: number): boolean => {
    // Massive curved cliff arc around z = -200 spanning x = -40..240 except a 6-tile gap at x = 108..113
    const arcZ = -200 + Math.round(Math.sin(gx * 0.025) * 18);
    if (gx >= -40 && gx <= 240 && Math.abs(gz - arcZ) <= 2) {
      if (gx < 108 || gx > 113) return true;
    }
    // Second curved ridge + lake wall around z = -100 spanning x = -15..200 except a 6-tile pass at x = -22..-16
    if (gx >= -15 && gx <= 200 && Math.abs(gz - -100) <= 3) {
      return true;
    }
    return false;
  };

  const outX = new Float32Array(HERO_PATH_MAX_WAYPOINTS);
  const outZ = new Float32Array(HERO_PATH_MAX_WAYPOINTS);
  const meta = { reachedUltimateGoal: false, hasMoreLegs: false, legGoalGx: 0, legGoalGz: 0 };

  let curGx = 186;
  let curGz = -364;
  let legs = 0;
  let totalWaypoints = 0;
  while (legs < 24) {
    legs++;
    const count = computeCapytorioHeroPath(
      curGx * CAPYTORIO_TILE_SIZE,
      curGz * CAPYTORIO_TILE_SIZE,
      0,
      0,
      isBlocked,
      outX,
      outZ,
      HERO_PATH_MAX_WAYPOINTS,
      CAPYTORIO_TILE_SIZE,
      meta
    );
    assert.ok(count > 0, `Leg ${legs} from (${curGx},${curGz}) must find a valid obstacle-free path`);
    totalWaypoints += count;
    // Every single waypoint tile must be walkable (never stepped into cliff/lake!)
    for (let i = 0; i < count; i++) {
      const wgx = Math.round(outX[i] / CAPYTORIO_TILE_SIZE);
      const wgz = Math.round(outZ[i] / CAPYTORIO_TILE_SIZE);
      assert.equal(isBlocked(wgx, wgz), false, `Waypoint (${wgx},${wgz}) must never enter a blocked cliff tile`);
    }
    curGx = Math.round(outX[count - 1] / CAPYTORIO_TILE_SIZE);
    curGz = Math.round(outZ[count - 1] / CAPYTORIO_TILE_SIZE);
    if (meta.reachedUltimateGoal || (curGx === 0 && curGz === 0)) {
      break;
    }
    assert.equal(meta.hasMoreLegs, true, 'Intermediate long-distance leg must flag hasMoreLegs=true');
  }

  assert.equal(curGx, 0, 'Multi-leg hierarchical A* must reach Home X=0');
  assert.equal(curGz, 0, 'Multi-leg hierarchical A* must reach Home Z=0');
  assert.equal(meta.reachedUltimateGoal, true);
  assert.ok(legs >= 2 && legs <= 15, `Expected clean multi-leg chaining, got ${legs} legs (${totalWaypoints} waypoints)`);
});

test('18. Wave 5 inserter parity: bulkInserterBonus (2..12 / 4..16), transport_belt_capacity_1/2, strict stack_inserter wait_for_full_hand, belt multi-pickup, quality speed & v7 hand persistence', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('substation', 0, 0, 0);
  for (let s = 0; s < 4; s++) {
    engine.placeMachine('solar_panel', -6 - (s % 2) * 3, -6 - Math.floor(s / 2) * 3, 0);
  }
  const regIns = engine.placeMachine('fast_inserter', 2, 0, 1).machine!;
  const bulkIns = engine.placeMachine('bulk_inserter', 2, 2, 1).machine!;
  const stackIns = engine.placeMachine('stack_inserter', 2, 4, 1).machine!;
  engine.freeBuildMode = false;

  assert.equal(engine.getEffectiveInserterMaxStack(regIns), 1);
  assert.equal(engine.getEffectiveInserterMaxStack(bulkIns), 2);
  assert.equal(engine.getEffectiveInserterMaxStack(stackIns), 4);
  assert.equal(engine.getBeltStackHeight(), 1, 'Survival belt stack height starts at 1 before belt-capacity techs');

  engine.unlockedTechs.add('bulk_inserter');
  engine.unlockedTechs.add('inserter_capacity_bonus_1');
  engine.unlockedTechs.add('inserter_capacity_bonus_2');
  engine.unlockedTechs.add('inserter_capacity_bonus_3');
  engine.unlockedTechs.add('inserter_capacity_bonus_4');
  engine.unlockedTechs.add('inserter_capacity_bonus_5');
  engine.unlockedTechs.add('inserter_capacity_bonus_6');
  engine.unlockedTechs.add('inserter_capacity_bonus_7');
  engine.unlockedTechs.add('stack_inserter');
  engine.refreshTechModifiers();

  assert.equal(engine.getEffectiveInserterMaxStack(regIns), 3, 'Regular inserters reach stack 3 with capacity bonus 1..7');
  assert.equal(engine.getEffectiveInserterMaxStack(bulkIns), 12, 'Bulk inserter reaches stack 12 with capacity bonus 1..7');
  assert.equal(engine.getEffectiveInserterMaxStack(stackIns), 16, 'Stack inserter reaches stack 16 with capacity bonus 1..7');
  assert.equal(engine.getBeltStackHeight(), 2, 'stack_inserter tech (+1 belt-stack-size-bonus) unlocks height 2');

  engine.unlockedTechs.add('transport_belt_capacity_1');
  engine.refreshTechModifiers();
  assert.equal(engine.getBeltStackHeight(), 4, 'transport_belt_capacity_1 unlocks full 4-high belt stacking');

  // 2. Strict stack_inserter wait_for_full_hand (override stack limit = 4): holds 2/4 in reaching until 2 more arrive
  engine.freeBuildMode = true;
  const srcChest = engine.placeMachine('steel_chest', 6, 0, 0).machine!;
  const strictStack = engine.placeMachine('stack_inserter', 7, 0, 1).machine!;
  const dstBelt = engine.placeMachine('turbo_transport_belt', 8, 0, 1).machine!;
  engine.freeBuildMode = false;
  strictStack.inserterStackLimit = 4;
  srcChest.outputBuffer.iron_plate = 2;

  for (let i = 0; i < 25; i++) engine.step(0.05);
  assert.equal(strictStack.holdingItem, 'iron_plate', 'Stack inserter should hold gathered partial stack');
  assert.equal(strictStack.inserterHeldCount, 2, 'Stack inserter should hold 2/4 waiting for full hand');
  assert.equal(strictStack.inserterPhase, 'reaching', 'Stack inserter must wait in reaching until full hand');
  assert.equal(dstBelt.beltItems.length, 0, 'Stack inserter must not drop partial stack onto belt');

  // Verify v7 save/load round-trip preserves partial hand & stack limit 16
  strictStack.inserterStackLimit = 16;
  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine();
  restored.hydrate(saved);
  const restoredStack = restored.getMachineAt(7, 0)!;
  assert.equal(restoredStack.holdingItem, 'iron_plate');
  assert.equal(restoredStack.inserterHeldCount, 2);
  assert.equal(restoredStack.inserterPhase, 'reaching');
  assert.equal(restoredStack.inserterStackLimit, 16);

  // Restore stack limit 4 and supply remaining 2 plates -> completes hand and drops 4-stack onto belt
  strictStack.inserterStackLimit = 4;
  srcChest.outputBuffer.iron_plate = 2;
  for (let i = 0; i < 30; i++) engine.step(0.05);
  assert.ok(
    dstBelt.beltItems.some((b) => b.item === 'iron_plate' && (b.stackCount ?? 1) === 4),
    `Stack inserter must drop 4-high belt stack once full hand gathered (got ${JSON.stringify(dstBelt.beltItems)})`
  );

  // 3. Belt-to-container multi-item pickup for bulk_inserter (grabs multiple belt items in a single hand!)
  engine.freeBuildMode = true;
  const srcBelt = engine.placeMachine('transport_belt', 6, 4, 1).machine!;
  const beltBulk = engine.placeMachine('bulk_inserter', 7, 4, 1).machine!;
  const dstChest = engine.placeMachine('steel_chest', 8, 4, 0).machine!;
  engine.freeBuildMode = false;
  srcBelt.beltItems.push(
    { item: 'copper_plate', lane: 0, progress: 0.25, stackCount: 1 },
    { item: 'copper_plate', lane: 0, progress: 0.65, stackCount: 1 },
    { item: 'copper_plate', lane: 1, progress: 0.45, stackCount: 1 }
  );
  let maxHeldObserved = 0;
  for (let i = 0; i < 20; i++) {
    engine.step(0.05);
    if (beltBulk.inserterPhase === 'carrying') {
      maxHeldObserved = Math.max(maxHeldObserved, beltBulk.inserterHeldCount ?? 1);
      break;
    }
  }
  assert.equal(maxHeldObserved, 3, 'Bulk inserter must gather multiple belt items in a single hand pickup');
  for (let i = 0; i < 20; i++) engine.step(0.05);
  assert.equal(dstChest.outputBuffer.copper_plate, 3, 'All 3 gathered belt items must land in destination chest');

  // 4. Quality speed scaling (+30%/level -> Legendary 2.5x faster than Normal)
  engine.freeBuildMode = true;
  const normSrc = engine.placeMachine('steel_chest', -4, 4, 0).machine!;
  const normIns = engine.placeMachine('inserter', -3, 4, 1, undefined, undefined, 'normal').machine!;
  const normDst = engine.placeMachine('steel_chest', -2, 4, 0).machine!;
  const legSrc = engine.placeMachine('steel_chest', -4, 6, 0).machine!;
  const legIns = engine.placeMachine('inserter', -3, 6, 1, undefined, undefined, 'legendary').machine!;
  const legDst = engine.placeMachine('steel_chest', -2, 6, 0).machine!;
  engine.freeBuildMode = false;
  normIns.inserterStackLimit = 1;
  legIns.inserterStackLimit = 1;
  normSrc.outputBuffer.iron_plate = 50;
  legSrc.outputBuffer.iron_plate = 50;
  for (let i = 0; i < 80; i++) engine.step(0.05);
  const normMoved = normDst.outputBuffer.iron_plate ?? 0;
  const legMoved = legDst.outputBuffer.iron_plate ?? 0;
  assert.ok(
    legMoved >= Math.floor(normMoved * 2.0) && legMoved > normMoved,
    `Legendary inserter must transfer >2x faster than Normal (normal=${normMoved}, legendary=${legMoved})`
  );

  // 5. Undo-restore of demolished inserter holding items must resume and deliver without deadlocking
  engine.freeBuildMode = true;
  const undoSrc = engine.placeMachine('steel_chest', 6, 8, 0).machine!;
  const undoIns = engine.placeMachine('stack_inserter', 7, 8, 1).machine!;
  const undoDst = engine.placeMachine('steel_chest', 8, 8, 0).machine!;
  engine.freeBuildMode = false;
  undoIns.inserterStackLimit = 4;
  undoSrc.outputBuffer.iron_plate = 2;
  for (let i = 0; i < 20; i++) engine.step(0.05);
  assert.equal(undoIns.holdingItem, 'iron_plate');
  assert.equal(undoIns.inserterHeldCount, 2);
  assert.equal(undoIns.inserterPhase, 'reaching');

  assert.ok(engine.demolishAt(7, 8));
  assert.equal(engine.undoLastAction().ok, true);
  const undoneIns = engine.getMachineAt(7, 8)!;
  assert.equal(undoneIns.holdingItem, 'iron_plate');
  assert.equal(undoneIns.inserterHeldCount, 2);
  assert.equal(undoneIns.inserterPhase, 'reaching', 'Undo restore must preserve reaching phase instead of deadlocking in idle_pickup');

  undoSrc.outputBuffer.iron_plate = 2;
  for (let i = 0; i < 30; i++) engine.step(0.05);
  assert.equal(undoDst.outputBuffer.iron_plate, 4, 'Undone stack_inserter must gather remaining 2 items and deliver all 4');
});



