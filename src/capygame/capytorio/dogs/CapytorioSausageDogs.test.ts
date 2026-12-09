import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import type {
  CapytorioDamageType,
  CapytorioDogBeltTarget,
  CapytorioDogStepContext,
  CapytorioSharedItemPoolWriter,
} from './CapytorioDogContracts';
import {
  CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS,
  CAPYTORIO_GUN_AMMO_PROFILES,
  CAPYTORIO_TURRET_PROFILES,
  CAPYTORIO_VEHICLE_WEAPON_PROFILES,
  computeEvolutionFactor,
  computeEvolutionTier,
  computeFactorioAppliedDamage,
  computeKennelMaxActiveDogs,
  computeKennelVisualScale,
  computeLaserTurretPowerKw,
  computeNonLethalSegmentOutcome,
  DOG_TILE_SIZE,
  DOG_WORLD_ORIGIN_X,
  DOG_WORLD_ORIGIN_Z,
  evaluateFlamethrowerConeHit,
  evaluateGateShouldOpen,
  getEvolutionTierStats,
  getGunAmmoRawDamage,
  getKennelStoredItemTotal,
  isKennelChestFullByCount,
  isTargetInTurretRangeAndArc,
  CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE,
  sanitizeSausageDogMaxLength,
  SAUSAGE_DOG_DEFAULT_MAX_LENGTH,
  SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT,
  SAUSAGE_DOG_MAX_MAX_LENGTH,
  SAUSAGE_DOG_MIN_MAX_LENGTH,
} from './CapytorioTurretCombatMath';
import { ProgressionService } from '../../services/ProgressionService';
import { DEFAULT_CAPY_SETTINGS } from '../../types';
import {
  CapytorioSausageDogSystem,
  computeSausageDogSpineNodeCount,
  kennelCenterLocal,
  kennelCenterTile,
  MAX_SAUSAGE_DOGS,
  MAX_SPINE_NODES,
  SAUSAGE_DOG_BODY_RADIUS_M,
  SAUSAGE_DOG_BOOP_RANGE_TILES,
  SAUSAGE_DOG_HEAD_RADIUS_M,
  SAUSAGE_DOG_HIT_STUN_SEC,
  SAUSAGE_DOG_KENNEL_FOOTPRINT,
  SAUSAGE_DOG_SAFE_STARTER_RADIUS_TILES,
  SAUSAGE_DOG_SEG_SPACING_M,
  SAUSAGE_DOG_SNACK_COOLDOWN_SEC,
} from './CapytorioSausageDogSystem';
import {
  HERO_COLLISION_RADIUS,
  createCirclePushScratch,
} from '../../engine/SurfaceCollisionMath';
import {
  SANE_CABOOSE_LINK_DIST,
  SANE_HERO_LINK_DIST,
  SANE_SEGMENT_SPACING,
  solveBidirectionalSpinePass,
  solveSpineVerticalCoupling,
} from '../../engine/physics/QuadrupedGaitSolver';
import {
  createDogPhysicsBuffer,
  DOG_PHYS_FLAG_RUN_SPINE,
  DOG_PHYS_HDR_COUNT,
  DOG_PHYS_HDR_DT,
  DOG_PHYS_HDR_FLAGS,
  DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP,
  DOG_PHYS_HDR_OUT_PAIR_SEPS,
  DOG_PHYS_MAX_ANGLE_PULL_M,
  DOG_PHYS_MAX_STRETCH_RATIO,
  DOG_PHYS_MIN_COMPRESSION_RATIO,
  DOG_PHYS_REC_DOG_ID,
  DOG_PHYS_REC_ELASTIC_COMPLIANCE,
  DOG_PHYS_REC_FLAGS,
  DOG_PHYS_REC_MAX_BEND_RAD,
  DOG_PHYS_REC_NODE_COUNT,
  DOG_PHYS_REC_OUT_MOVED,
  DOG_PHYS_REC_SLOT,
  DOG_PHYS_REC_STEP_DT,
  DOG_PHYS_REC_SUPPORT_Y_OFF,
  DOG_PHYS_REC_X_OFF,
  DOG_PHYS_REC_YAW_OFF,
  DOG_PHYS_REC_Y_OFF,
  DOG_PHYS_REC_Z_OFF,
  dogPhysicsRecordOffset,
  stepDogPhysicsBuffer,
} from './CapytorioDogPhysicsKernel';
import { CapytorioDogPhysicsBridge } from './CapytorioDogPhysicsBridge';
import { CapytorioSausageDogRenderer } from './CapytorioSausageDogRenderer';
import {
  CapytorioFactoryEngine,
  capytorioMachineCenterLocalX,
  capytorioMachineCenterLocalZ,
  capytorioMachineCenterWorldX,
  capytorioMachineCenterWorldZ,
  MAX_CAPYTORIO_SPILLED_ITEMS,
} from '../sim/CapytorioFactoryEngine';

function createBaseStepContext(
  overrides: Partial<CapytorioDogStepContext> = {}
): CapytorioDogStepContext {
  return {
    heroLx: 0,
    heroLz: 0,
    heroInVehicle: false,
    factoryActivityScore: 0,
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
    findNearbyBeltOrItemTarget: () => null,
    tryStealBeltOrSpilledItemAt: () => null,
    getBeltTileInfo: () => null,
    findPairedTunnelExit: () => null,
    isTunnelMachineAlive: () => true,
    resolveSplitterOutputTile: () => null,
    spawnProtectedRecoveryItem: () => true,
    ...overrides,
  };
}

test('1. Safe >= 90-tile starter radius Kennel exclusion, startingArea scaling, frequency=0, and zero engine.machines pollution', () => {
  const seeds = [-42, 101, 2026, 99991];
  const startingAreas = [0.5, 1.0, 1.004, 1.5, 2.0];

  for (const seed of seeds) {
    for (const sa of startingAreas) {
      const sys = new CapytorioSausageDogSystem();
      sys.setMapGenConfig(seed, sa, sa === 1.004 && seed === -42 ? 6.0 : 1.5, false);
      sys.step(0.05, createBaseStepContext());

      const expectedMinRadius = Math.max(
        SAUSAGE_DOG_SAFE_STARTER_RADIUS_TILES,
        Math.ceil(SAUSAGE_DOG_SAFE_STARTER_RADIUS_TILES * sa)
      );
      assert.equal(sys.getEffectiveSafeRadiusTiles(), expectedMinRadius);
      if (sa === 1.004) {
        assert.equal(sys.getEffectiveSafeRadiusTiles(), 91);
      }

      const kennels = sys.getKennels();
      assert.ok(
        kennels.length > 0,
        `expected Kennels to seed for seed=${seed}, startingArea=${sa}`
      );
      for (const k of kennels) {
        const centerDist = Math.hypot(kennelCenterTile(k.gx), kennelCenterTile(k.gz));
        assert.ok(
          centerDist >= expectedMinRadius,
          `kennel center (${k.gx},${k.gz}) dist=${centerDist} must be >= ${expectedMinRadius}`
        );
        assert.equal(
          kennelCenterLocal(k.gx),
          capytorioMachineCenterLocalX(k.gx, SAUSAGE_DOG_KENNEL_FOOTPRINT)
        );
        assert.equal(
          kennelCenterLocal(k.gz),
          capytorioMachineCenterLocalZ(k.gz, SAUSAGE_DOG_KENNEL_FOOTPRINT)
        );
        // Every single tile of the 4x4 Kennel footprint must also stay >= expectedMinRadius from origin
        for (let oz = 0; oz < SAUSAGE_DOG_KENNEL_FOOTPRINT; oz++) {
          for (let ox = 0; ox < SAUSAGE_DOG_KENNEL_FOOTPRINT; ox++) {
            const tileDist = Math.hypot(k.gx + ox, k.gz + oz);
            assert.ok(tileDist >= expectedMinRadius);
            assert.equal(sys.getKennelAt(k.gx + ox, k.gz + oz)?.id, k.id);
          }
        }
      }
    }
  }

  // kennelFrequency === 0 yields 0 Kennels
  const zeroSys = new CapytorioSausageDogSystem();
  zeroSys.setMapGenConfig(1337, 1.0, 0, false);
  zeroSys.step(0.05, createBaseStepContext());
  assert.equal(zeroSys.getKennels().length, 0);

  // Kennels are never added to engine.machines (starter machineCount === 0 preserved)
  const dogSys = new CapytorioSausageDogSystem();
  const engine = new CapytorioFactoryEngine(null, { sausageDogSystem: dogSys });
  dogSys.setMapGenConfig(4242, 1.0, 1.5, false);
  dogSys.step(0.05, createBaseStepContext({ isTileWater: (gx, gz) => engine.isTileWater(gx, gz) }));
  assert.ok(dogSys.getKennels().length > 0);
  assert.equal(engine.machines.size, 0, 'Kennels must stay outside engine.machines');
});

test('2. Activity/pollution wave ramp, evolution tiers (small -> medium -> big -> behemoth), and live Peaceful pause/recall without deleting Kennels', () => {
  assert.equal(computeEvolutionTier(computeEvolutionFactor(0)), 'small');
  assert.equal(computeEvolutionTier(computeEvolutionFactor(200)), 'medium');
  assert.equal(computeEvolutionTier(computeEvolutionFactor(650)), 'big');
  assert.equal(computeEvolutionTier(computeEvolutionFactor(3200)), 'behemoth');

  assert.ok(getEvolutionTierStats('behemoth').segmentHp > getEvolutionTierStats('big').segmentHp);
  assert.ok(getEvolutionTierStats('big').segmentHp > getEvolutionTierStats('medium').segmentHp);
  assert.ok(getEvolutionTierStats('medium').segmentHp > getEvolutionTierStats('small').segmentHp);

  const sys = new CapytorioSausageDogSystem();
  sys.setMapGenConfig(777, 1.0, 1.5, false);

  // Low activity (< 15) keeps Kennels snoozing with 0 raids
  sys.step(0.1, createBaseStepContext({ factoryActivityScore: 5 }));
  const initialKennelCount = sys.getKennels().length;
  assert.ok(initialKennelCount > 0);
  assert.equal(sys.getActiveDogs().length, 0);
  assert.ok(sys.getKennels().every((k) => k.sleeping));

  // Ramp activity up to wake Kennels and spawn raiding dogs
  sys.step(0.1, createBaseStepContext({ factoryActivityScore: 220 }));
  assert.equal(sys.getSnapshot().evolutionTier, 'medium');
  assert.ok(sys.getActiveDogs().length > 0, 'active dogs should spawn once activity ramps');
  assert.ok(sys.getActiveDogs().some((d) => d.state === 'raiding'));

  // Live toggle Peaceful ON: recalls all active dogs immediately, puts Kennels to sleep, deletes ZERO Kennels
  sys.setPeacefulMode(true);
  assert.equal(sys.isPeacefulMode(), true);
  assert.equal(sys.getKennels().length, initialKennelCount, 'Kennels must never be deleted');
  assert.ok(sys.getKennels().every((k) => k.sleeping));
  assert.ok(sys.getActiveDogs().every((d) => d.state === 'retreating'));

  // Stepping in peaceful mode spawns zero new dogs
  const activeBefore = sys.getActiveDogs().length;
  sys.step(0.2, createBaseStepContext({ factoryActivityScore: 900 }));
  assert.ok(sys.getActiveDogs().length <= activeBefore);
  assert.ok(sys.getActiveDogs().every((d) => d.state === 'retreating'));

  // Toggle Peaceful OFF: Kennels wake up and resume raiding when ready
  sys.setPeacefulMode(false);
  for (const k of sys.getKennels()) {
    k.cooldownSec = 0;
  }
  sys.step(0.1, createBaseStepContext({ factoryActivityScore: 800 }));
  assert.equal(sys.getSnapshot().evolutionTier, 'big');
  assert.ok(sys.getKennels().some((k) => !k.sleeping));
});

test('3. Autopilot tutorial pause guard recalls dogs and pauses spawns while keeping Kennels intact', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.setMapGenConfig(888, 1.0, 1.2, false);
  sys.step(0.1, createBaseStepContext({ factoryActivityScore: 300 }));
  const kennelCount = sys.getKennels().length;
  assert.ok(kennelCount > 0);
  assert.ok(sys.getActiveDogs().length > 0);

  sys.setAutopilotTutorialActive(true);
  assert.equal(sys.isAutopilotTutorialActive(), true);
  assert.equal(sys.getSnapshot().autopilotPaused, true);
  assert.equal(sys.getKennels().length, kennelCount);
  assert.ok(sys.getKennels().every((k) => k.sleeping));
  assert.ok(sys.getActiveDogs().every((d) => d.state === 'retreating'));

  // spawnTestRaid is also blocked while Autopilot tutorial is active
  const blockedSpawn = sys.spawnTestRaid(0, 0, {
    isTileWater: () => false,
    isTileSolidForDogs: () => false,
  });
  assert.equal(blockedSpawn, 0);

  sys.setAutopilotTutorialActive(false);
  assert.equal(sys.isAutopilotTutorialActive(), false);
});

test('4. Free Build spawnTestRaid spawns raiding dogs on demand on dry non-solid tiles', () => {
  const sys = new CapytorioSausageDogSystem();
  const blockedTiles = new Set(['8,0', '8,1', '0,8']);
  const waterTiles = new Set(['-8,0', '0,-8']);

  const spawned = sys.spawnTestRaid(0, 0, {
    isTileWater: (gx, gz) => waterTiles.has(`${gx},${gz}`),
    isTileSolidForDogs: (gx, gz) => blockedTiles.has(`${gx},${gz}`),
  });
  assert.equal(spawned, 3);
  assert.equal(sys.getActiveDogs().length, 3);
  for (const dog of sys.getActiveDogs()) {
    assert.equal(dog.state, 'raiding');
    const gx = Math.round(dog.lx / DOG_TILE_SIZE);
    const gz = Math.round(dog.lz / DOG_TILE_SIZE);
    assert.equal(waterTiles.has(`${gx},${gz}`), false);
    assert.equal(blockedTiles.has(`${gx},${gz}`), false);
  }

  // Respects peaceful guard
  sys.setPeacefulMode(true);
  assert.equal(
    sys.spawnTestRaid(0, 0, { isTileWater: () => false, isTileSolidForDogs: () => false }),
    0
  );
});

test('5. QuadrupedGaitSolver PBD spine growth (1 + stolenItems), finite coords, and post-PBD push-out from walls, closed gates, machines, and water', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 1,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0,
        ly: 0,
        lz: 0,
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
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // Wall barrier at gx=2 (simulating stone_wall / closed gate / machine) and water at gx=-1
  const isTileSolidForDogs = (gx: number, gz: number) => gx === 2 && Math.abs(gz) <= 5;
  const isTileWater = (gx: number, _gz: number) => gx <= -1;

  const snackQueue: CapytorioItemId[] = ['iron_plate', 'copper_plate', 'electronic_circuit', 'iron_gear_wheel'];

  for (let tick = 0; tick < 20; tick++) {
    sys.step(
      0.2,
      createBaseStepContext({
        heroLx: 15,
        heroLz: 2,
        factoryActivityScore: 50,
        isTileWater,
        isTileSolidForDogs,
        findNearbyBeltOrItemTarget: () => ({ lx: 2.5, lz: 0, gx: 1, gz: 0, kind: 'belt' }),
        tryStealBeltOrSpilledItemAt: (gx, gz) =>
          gx === 1 && gz === 0 && snackQueue.length > 0 ? snackQueue.shift()! : null,
      })
    );
  }

  const dog = sys.getActiveDogs()[0];
  assert.ok(dog);
  assert.equal(dog.stolenItems.length, 4);
  assert.equal(
    dog.bodySegments,
    Math.min(dog.maxSegments, dog.naturalSegments + dog.stolenItems.length)
  );
  assert.equal(dog.bodySegments, 5);

  const spine = sys.getDogSpineViews(dog.id);
  assert.ok(spine);
  assert.equal(spine.nodeCount, 6);
  for (let i = 0; i < spine.nodeCount; i++) {
    assert.ok(Number.isFinite(spine.x[i]), `spine.x[${i}] must be finite`);
    assert.ok(Number.isFinite(spine.y[i]), `spine.y[${i}] must be finite`);
    assert.ok(Number.isFinite(spine.z[i]), `spine.z[${i}] must be finite`);
    const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
    const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
    assert.equal(
      isTileSolidForDogs(gx, gz),
      false,
      `post-PBD push-out must keep node ${i} out of solid tile (${gx},${gz})`
    );
    assert.equal(
      isTileWater(gx, gz),
      false,
      `post-PBD push-out must keep node ${i} out of water tile (${gx},${gz})`
    );
  }
});

test('6. Belt snacking and beltJamTiles registration/unregistration', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 10,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 5 * DOG_TILE_SIZE,
        ly: 0,
        lz: 0,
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
    activityScore: 40,
    evolutionFactor: 0.08,
    peacefulMode: false,
  });

  const beltTileMap = new Map<string, CapytorioDogBeltTarget>([
    [
      '5,0',
      {
        gx: 5,
        gz: 0,
        machineId: 101,
        kind: 'belt',
        dir: 1,
        hasItem: true,
        beltSpeedMetersPerSec: 4.125,
      },
    ],
  ]);
  let itemAvailable = true;

  sys.step(
    0.05,
    createBaseStepContext({
      heroLx: 5 * DOG_TILE_SIZE,
      heroLz: 0,
      getBeltTileInfo: (gx, gz) => beltTileMap.get(`${gx},${gz}`) ?? null,
      findNearbyBeltOrItemTarget: () => ({ lx: 5 * DOG_TILE_SIZE, lz: 0, gx: 5, gz: 0, kind: 'belt' }),
      tryStealBeltOrSpilledItemAt: (gx, gz) => {
        if (gx === 5 && gz === 0 && itemAvailable) {
          itemAvailable = false;
          return 'iron_plate';
        }
        return null;
      },
    })
  );

  assert.equal(sys.isBeltTileJammed('5,0'), true, 'belt tile occupied by dog must be jammed');
  assert.equal(sys.getActiveDogs()[0].stolenItems.length, 1);

  // Move dog off the belt (retreating far away) and verify jam clears cleanly
  const dog = sys.getActiveDogs()[0];
  dog.lx = 20 * DOG_TILE_SIZE;
  dog.lz = 20 * DOG_TILE_SIZE;
  for (let i = 0; i < 6; i++) {
    sys.step(
      0.1,
      createBaseStepContext({
        heroLx: 25 * DOG_TILE_SIZE,
        heroLz: 20 * DOG_TILE_SIZE,
        getBeltTileInfo: (gx, gz) => beltTileMap.get(`${gx},${gz}`) ?? null,
      })
    );
  }
  assert.equal(sys.isBeltTileJammed('5,0'), false, 'belt tile must unjam once dog leaves');
});

test('7. Playful Underground Belt suction (1x/2x/3x speed, segment-by-segment dive & emerge) AND safe mid-transit demolish ejection', () => {
  const tiers: Array<{ variant: CapytorioItemId; speed: number }> = [
    { variant: 'underground_belt', speed: 4.125 },
    { variant: 'fast_underground_belt', speed: 8.25 },
    { variant: 'express_underground_belt', speed: 12.375 },
  ];

  for (const tier of tiers) {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 1,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 2 * DOG_TILE_SIZE,
          ly: 0,
          lz: 0,
          yaw: Math.PI * 0.5, // Facing East (+X, dir=1)
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 4,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: ['iron_plate', 'copper_plate', 'coal'],
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    let whooshes = 0;
    const ctx = createBaseStepContext({
      heroLx: 12 * DOG_TILE_SIZE,
      heroLz: 0,
      getBeltTileInfo: (gx, gz) =>
        gx === 2 && gz === 0
          ? {
              gx: 2,
              gz: 0,
              machineId: 500,
              kind: 'tunnel',
              dir: 1 as CapytorioDirection,
              variantItemId: tier.variant,
              hasItem: false,
              beltSpeedMetersPerSec: tier.speed,
            }
          : null,
      findPairedTunnelExit: (entryGx, entryGz, dir, variant) =>
        entryGx === 2 && entryGz === 0 && dir === 1 && variant === tier.variant
          ? { machineId: 501, gx: 6, gz: 0, speedMetersPerSec: tier.speed }
          : null,
      isTunnelMachineAlive: () => true,
      onDogTunnelWhoosh: () => {
        whooshes++;
      },
    });

    // Step 1: enters tunnel
    sys.step(0.05, ctx);
    const dog = sys.getActiveDogs()[0];
    assert.equal(dog.state, 'underground');
    assert.equal(whooshes, 1);
    assert.equal(dog.undergroundTransit?.speedMetersPerSec, tier.speed);

    // Step 2: mid-transit — head submerged while rear segments still above ground or vice versa
    sys.step(0.2, ctx);
    const spineMid = sys.getDogSpineViews(dog.id)!;
    assert.ok(spineMid.y[0] < -0.35, 'head must be submerged mid-tunnel');
    assert.ok(
      Math.abs(dog.undergroundTransit!.progressMeters - tier.speed * 0.2) < 1e-4,
      'progressMeters must advance at exact belt speed'
    );

    // Step until fully emerged out of exit hood (gx=6)
    let safety = 0;
    while (dog.state === 'underground' && safety < 200) {
      sys.step(0.1, ctx);
      safety++;
    }
    assert.equal(dog.state, 'raiding', `dog must emerge cleanly for ${tier.variant}`);
    assert.equal(dog.undergroundTransit, null);
    assert.ok(dog.lx > 6 * DOG_TILE_SIZE, 'dog must emerge past exit hood');
    assert.equal(dog.ly, 0);
  }

  // Mid-transit demolish safety: demolish exit hood over a water-adjacent span -> safe dry ejection
  const demolishSys = new CapytorioSausageDogSystem();
  demolishSys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 2,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'underground',
        lx: 4 * DOG_TILE_SIZE,
        ly: -0.9,
        lz: 0,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate'],
        undergroundTransit: {
          entryMachineId: 600,
          exitMachineId: 601,
          entryGx: 2,
          entryGz: 0,
          exitGx: 6,
          exitGz: 0,
          dir: 1,
          variantItemId: 'underground_belt',
          speedMetersPerSec: 4.125,
          progressMeters: 5.0,
          totalSpanMeters: 10.0,
        },
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  let yips = 0;
  const waterMid = (gx: number, gz: number) => gx === 4 && gz === 0;
  demolishSys.step(
    0.1,
    createBaseStepContext({
      isTileWater: waterMid,
      isTunnelMachineAlive: (id) => id !== 601, // Exit hood demolished mid-transit!
      onDogYip: () => {
        yips++;
      },
    })
  );

  const ejected = demolishSys.getActiveDogs()[0];
  assert.equal(ejected.state, 'raiding');
  assert.equal(ejected.undergroundTransit, null);
  assert.equal(ejected.ly, 0);
  assert.equal(yips, 1);
  const ejGx = Math.round(ejected.lx / DOG_TILE_SIZE);
  const ejGz = Math.round(ejected.lz / DOG_TILE_SIZE);
  assert.equal(waterMid(ejGx, ejGz), false, 'ejected dog must land on dry tile');
});

test('8. Playful 2x1 Splitter chute squeeze-through emerges along resolved output lane', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 7,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 3 * DOG_TILE_SIZE,
        ly: 0,
        lz: 0,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  let whooshes = 0;
  const ctx = createBaseStepContext({
    heroLx: 10 * DOG_TILE_SIZE,
    heroLz: 1 * DOG_TILE_SIZE,
    getBeltTileInfo: (gx, gz) =>
      gx === 3 && gz === 0
        ? {
            gx: 3,
            gz: 0,
            machineId: 777,
            kind: 'splitter',
            dir: 1 as CapytorioDirection,
            hasItem: false,
            beltSpeedMetersPerSec: 4.125,
          }
        : null,
    resolveSplitterOutputTile: (machineId) =>
      machineId === 777 ? { gx: 4, gz: 1, dir: 1 as CapytorioDirection } : null,
    onDogTunnelWhoosh: () => {
      whooshes++;
    },
  });

  sys.step(0.05, ctx);
  const dog = sys.getActiveDogs()[0];
  assert.equal(dog.state, 'splitter');
  assert.equal(whooshes, 1);

  for (let i = 0; i < 6; i++) {
    sys.step(0.1, ctx);
  }
  assert.equal(dog.state, 'raiding');
  assert.ok(dog.lx > 4 * DOG_TILE_SIZE, 'dog must emerge past splitter output lane X');
  assert.ok(Math.abs(dog.lz - 1 * DOG_TILE_SIZE) < 1.5, 'dog must emerge on resolved output lane Z');
});

test('9. Factorio damage/resistance formula, turret profiles (Gun/Laser/Flamethrower), 120-deg cone, and vehicle weapons', () => {
  // Gun turret ammo raw damages
  assert.equal(CAPYTORIO_GUN_AMMO_PROFILES.firearm_magazine.rawDamage, 5);
  assert.equal(CAPYTORIO_GUN_AMMO_PROFILES.piercing_rounds_magazine.rawDamage, 8);
  assert.equal(CAPYTORIO_GUN_AMMO_PROFILES.uranium_rounds_magazine.rawDamage, 24);
  assert.equal(getGunAmmoRawDamage('firearm_magazine'), 5);
  assert.equal(getGunAmmoRawDamage('piercing_rounds_magazine'), 8);
  assert.equal(getGunAmmoRawDamage('uranium_rounds_magazine'), 24);

  // Small Meadow dog matches Factorio small-biter: 15 HP/seg, physical resistance = 0%, flat = 0
  assert.equal(getEvolutionTierStats('small').segmentHp, 15);
  assert.equal(getEvolutionTierStats('medium').segmentHp, 75);
  assert.equal(getEvolutionTierStats('big').segmentHp, 375);
  assert.equal(getEvolutionTierStats('behemoth').segmentHp, 3000);
  assert.ok(Math.abs(computeFactorioAppliedDamage(5, 'physical', 'small') - 5) < 1e-6);
  assert.ok(Math.abs(computeFactorioAppliedDamage(8, 'physical', 'small') - 8) < 1e-6);
  assert.ok(Math.abs(computeFactorioAppliedDamage(24, 'physical', 'small') - 24) < 1e-6);

  // Behemoth Meadow dog matches Factorio behemoth-biter: physical flat=12, pct=10%
  // -> firearm (5) does 0, piercing (8) does 0, uranium (24) does (24-12)*0.9=10.8
  assert.equal(computeFactorioAppliedDamage(5, 'physical', 'behemoth'), 0);
  assert.equal(computeFactorioAppliedDamage(8, 'physical', 'behemoth'), 0);
  assert.ok(Math.abs(computeFactorioAppliedDamage(24, 'physical', 'behemoth') - 10.8) < 1e-6);

  // Laser turret: 20 laser damage, 0% small laser resist, 24 kW idle + 800 kW burst
  assert.equal(CAPYTORIO_TURRET_PROFILES.laser_turret.baseDamage, 20);
  assert.equal(computeFactorioAppliedDamage(20, 'laser', 'small'), 20);
  assert.equal(computeLaserTurretPowerKw(false), 24);
  assert.equal(computeLaserTurretPowerKw(true), 824);

  // Flamethrower turret: 120-deg forward arc, minRange=6, maxRange=30, oil multipliers, 0% building damage
  assert.equal(CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS.crude_oil, 1.0);
  assert.equal(CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS.heavy_oil, 1.05);
  assert.equal(CAPYTORIO_FLAMETHROWER_FLUID_MULTIPLIERS.light_oil, 1.1);
  assert.equal(CAPYTORIO_TURRET_PROFILES.flamethrower_turret.buildingDamageRatio, 0);

  // Facing East (dir=1, +X): target straight ahead at 12 tiles is inside 120-deg cone
  const hitLight = evaluateFlamethrowerConeHit(0, 0, 1, 12 * DOG_TILE_SIZE, 0, 'light_oil', 'small');
  const hitCrude = evaluateFlamethrowerConeHit(0, 0, 1, 12 * DOG_TILE_SIZE, 0, 'crude_oil', 'small');
  assert.equal(hitLight.hit, true);
  assert.equal(hitLight.buildingDamage, 0);
  assert.ok(hitLight.appliedDamage > hitCrude.appliedDamage);

  // Inside minRange (< 6 tiles) -> blind spot miss
  const tooClose = evaluateFlamethrowerConeHit(0, 0, 1, 3 * DOG_TILE_SIZE, 0, 'light_oil', 'small');
  assert.equal(tooClose.hit, false);

  // Behind turret (-X) or 90-deg off axis -> outside 120-deg forward arc
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, -12 * DOG_TILE_SIZE, 0, 30, 120, 6), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 0, 12 * DOG_TILE_SIZE, 30, 120, 6), false);

  // Vehicle weapons all enforce zero building damage
  assert.equal(CAPYTORIO_VEHICLE_WEAPON_PROFILES.car_smg.buildingDamageRatio, 0);
  assert.equal(CAPYTORIO_VEHICLE_WEAPON_PROFILES.tank_cannon.baseDamage, 200);
  assert.equal(CAPYTORIO_VEHICLE_WEAPON_PROFILES.tank_cannon.buildingDamageRatio, 0);
  assert.equal(CAPYTORIO_VEHICLE_WEAPON_PROFILES.tank_flamethrower.damageType, 'fire');
  assert.equal(CAPYTORIO_VEHICLE_WEAPON_PROFILES.capytron_rocket.damageType, 'explosion');
  assert.equal(CAPYTORIO_VEHICLE_WEAPON_PROFILES.capytron_rocket.rangeTiles, 36);
});

test('10. Non-lethal segment shrink & 100% protected recovery item pop onto dry ground (eviction-immune in real CapytorioFactoryEngine)', () => {
  const engine = new CapytorioFactoryEngine(null);
  const sys = new CapytorioSausageDogSystem();
  engine.attachSausageDogModule(sys);

  // Find a water tile on real Capys World mapgen (or fallback coordinates) to test dry-land rescue
  let waterGx = 0;
  let waterGz = 0;
  let foundWater = false;
  for (let r = 1; r <= 80 && !foundWater; r++) {
    for (let dz = -r; dz <= r && !foundWater; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        if (engine.isTileWater(dx, dz)) {
          waterGx = dx;
          waterGz = dz;
          foundWater = true;
          break;
        }
      }
    }
  }

  // Hydrate a 4-segment dog carrying 3 stolen items right over/beside water
  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 42,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: waterGx * DOG_TILE_SIZE,
        ly: 0,
        lz: waterGz * DOG_TILE_SIZE,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate', 'electronic_circuit'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // Hit with 1 laser shot (20 dmg) -> accumulates, no pop yet
  const r1 = sys.applyTurretDamage(42, 20, 'laser', {
    spawnProtectedRecoveryItem: (item, lx, lz) => engine.spawnProtectedRecoveryItem(item, lx, lz),
  });
  assert.equal(r1.hit, true);
  assert.equal(r1.poppedItems.length, 0);
  assert.equal(r1.enteredRetreat, false);
  assert.equal(r1.remainingSegments, 4);

  // Massive Tank cannon hit (200 physical -> 180 applied on small dog) pops ALL 3 stolen items + sends dog retreating cleanly at 1 segment (NEVER kills!)
  const r2 = sys.applyTurretDamage(42, 200, 'physical', {
    spawnProtectedRecoveryItem: (item, lx, lz) => engine.spawnProtectedRecoveryItem(item, lx, lz),
  });
  assert.equal(r2.hit, true);
  assert.equal(r2.poppedItems.length, 3);
  assert.equal(r2.enteredRetreat, true);
  assert.equal(r2.remainingSegments, 1);
  assert.equal(sys.getActiveDogs()[0].state, 'retreating');
  assert.equal(sys.getActiveDogs()[0].bodySegments, 1);
  assert.equal(sys.getActiveDogs()[0].stolenItems.length, 0);

  // Verify ALL 3 popped items exist in engine.spilledItems with isProtectedRecovery === true and on DRY ground
  const protectedBefore = engine.spilledItems.filter((sp) => sp.isProtectedRecovery === true);
  assert.equal(protectedBefore.length, 3);
  for (const sp of protectedBefore) {
    const gx = Math.round(sp.lx / DOG_TILE_SIZE);
    const gz = Math.round(sp.lz / DOG_TILE_SIZE);
    assert.equal(engine.isTileWater(gx, gz), false, 'protected recovery item must land on dry ground');
  }

  // Flood engine.spilledItems with > MAX_CAPYTORIO_SPILLED_ITEMS (160) regular items via belt spill
  // and prove ZERO protected recovery items are ever evicted!
  engine.freeBuildMode = true;
  engine.placeMachine('transport_belt', 3, 3, 1);
  const belt = engine.machines.get('3,3')!;
  for (let i = 0; i < MAX_CAPYTORIO_SPILLED_ITEMS + 30; i++) {
    belt.beltItems.push({ item: 'coal', lane: 0, progress: 0.99 });
    engine.step(0.1);
  }

  const protectedAfter = engine.spilledItems.filter((sp) => sp.isProtectedRecovery === true);
  assert.equal(
    protectedAfter.length,
    3,
    '100% of protected recovery items must survive MAX_CAPYTORIO_SPILLED_ITEMS eviction'
  );

  // Pure outcome helper edge check: never drops below 1 segment
  const out = computeNonLethalSegmentOutcome(1, 1, 24, 0, 35, 0, 500);
  assert.equal(out.nextBodySegments, 1);
  assert.equal(out.enteredRetreat, true);
  assert.equal(out.poppedCount, 0);
});

test('11. Playful Capybara hop-nip (4.5s cooldown, zero harm) & on-foot Boop/Shoo (<= 3.8 tiles pops 1-2 items & retreats 1-seg pup)', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 15,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0.8,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate', 'coal'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  let hopNipCount = 0;
  const ctx = createBaseStepContext({
    heroLx: 0,
    heroLz: 0,
    heroInVehicle: false,
    onDogHopNipHero: () => {
      hopNipCount++;
    },
  });

  // First step within 1.65 m triggers playful hop-nip
  sys.step(0.05, ctx);
  assert.equal(hopNipCount, 1);

  // Subsequent steps within 4.5s cooldown do NOT spam hop-nip
  sys.step(1.0, ctx);
  sys.step(1.0, ctx);
  assert.equal(hopNipCount, 1);

  // Out-of-range boop (> 3.8 tiles = 9.5 m) returns booped: false
  const farBoop = sys.applyOnFootBoopShoo(50, 50, null, {
    spawnProtectedRecoveryItem: () => true,
  });
  assert.equal(farBoop.booped, false);
  assert.equal(farBoop.dogId, null);

  // In-range boop #1 on dog with 3 stolen items pops 2 items (1 remaining, still raiding)
  const dropped: CapytorioItemId[] = [];
  const near = sys.getNearestDogForBoop(0, 0, SAUSAGE_DOG_BOOP_RANGE_TILES);
  assert.ok(near);
  assert.equal(near.dogId, 15);

  const boop1 = sys.applyOnFootBoopShoo(0, 0, near.dogId, {
    spawnProtectedRecoveryItem: (item) => {
      dropped.push(item);
      return true;
    },
  });
  assert.equal(boop1.booped, true);
  assert.equal(boop1.poppedItems.length, 2);
  assert.equal(boop1.sentRetreating, false);
  assert.equal(sys.getActiveDogs()[0].bodySegments, 2);

  // In-range boop #2 pops final 1 item -> dog shrinks to 1 segment & scamper-retreats home!
  const boop2 = sys.applyOnFootBoopShoo(0, 0, 15, {
    spawnProtectedRecoveryItem: (item) => {
      dropped.push(item);
      return true;
    },
  });
  assert.equal(boop2.booped, true);
  assert.equal(boop2.poppedItems.length, 1);
  assert.equal(boop2.sentRetreating, true);
  assert.equal(sys.getActiveDogs()[0].bodySegments, 1);
  assert.equal(sys.getActiveDogs()[0].state, 'retreating');
  assert.equal(dropped.length, 3);
});

test('12. Wall channeling & Gate opening logic (opens for Capybara, vehicles, trains; never for Sausage Dogs)', () => {
  // Gate at (10, 0) local meters
  assert.equal(evaluateGateShouldOpen(10, 0, 12, 0), true, 'opens for nearby Capybara');
  assert.equal(evaluateGateShouldOpen(10, 0, 100, 100), false, 'closed when Capybara far away');
  assert.equal(
    evaluateGateShouldOpen(10, 0, 100, 100, [{ lx: 11, lz: 1 }]),
    true,
    'opens for approaching Vehicle'
  );
  assert.equal(
    evaluateGateShouldOpen(10, 0, 100, 100, [], [{ lx: 9, lz: -1 }]),
    true,
    'opens for approaching Train'
  );
  assert.equal(
    evaluateGateShouldOpen(10, 0, 100, 100, [{ lx: 50, lz: 50 }], [{ lx: -50, lz: -50 }]),
    false,
    'remains solid closed to Sausage Dogs when no friendly entity is nearby'
  );

  // Wall barrier blocks dog from crossing gx=1 and channels movement along Z
  const sys = new CapytorioSausageDogSystem();
  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 1,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0,
        ly: 0,
        lz: 0,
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

  const isWallOrClosedGate = (gx: number, _gz: number) => gx === 1;
  for (let i = 0; i < 15; i++) {
    sys.step(
      0.1,
      createBaseStepContext({
        heroLx: 10,
        heroLz: 4,
        isTileSolidForDogs: isWallOrClosedGate,
      })
    );
  }
  const dog = sys.getActiveDogs()[0];
  assert.ok(dog.lx < DOG_TILE_SIZE * 0.5, 'solid wall must block dog from crossing gx=1');
  assert.ok(dog.lz > 0.5, 'wall must channel dog smoothly along the free Z axis');
});

test('13. CapytorioSausageDogRenderer writes stolen items to shared pool with world origin (+1200), aligns 4x4 Kennels (+1.5 tiles), uses YXZ local limb/tail rotation, pre-inits instanceColor, and disposes idempotently', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.hydrate({
    kennels: [
      {
        id: 1,
        gx: 10,
        gz: 20,
        factionId: 'capys_world-meadow',
        cooldownSec: 15,
        activeDogIds: [1],
        sleeping: true,
      },
    ],
    dogs: [
      {
        id: 1,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 4,
        ly: 0,
        lz: 6,
        yaw: Math.PI * 0.5, // Facing East (+X) to prove YXZ sagittal leg & tail pitch
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate'],
      },
    ],
    activityScore: 40,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  sys.recordTurretVfx('laser', 0, 1, 0, 4, 0.5, 6, 0.25, 0xff3b30, 1);
  sys.recordTurretVfx('boop', 4, 0.5, 6, 4, 0.5, 6, 0.3, 0xfbbf24, 1);

  const renderer = new CapytorioSausageDogRenderer();
  assert.ok(renderer.root instanceof THREE.Group);
  assert.ok(renderer.root.children.length > 0);

  // Pre-init instanceColor check BEFORE first sync() (zero frame-1 buffer allocation / shader hitch)
  const coloredMeshNames = [
    'SausageDogHeads',
    'SausageDogEndHubs',
    'SausageDogTails',
    'DogBoopVfx',
  ] as const;
  for (const name of coloredMeshNames) {
    const mesh = renderer.root.getObjectByName(name) as THREE.InstancedMesh;
    assert.ok(mesh, `expected InstancedMesh ${name}`);
    assert.ok(mesh.instanceColor !== null, `${name} must pre-initialize instanceColor in constructor`);
    assert.equal(mesh.instanceColor!.usage, THREE.DynamicDrawUsage);
  }

  const pushed: Array<{ itemId: string; worldX: number; worldY: number; worldZ: number }> = [];
  const writer: CapytorioSharedItemPoolWriter = {
    pushItemInstance(itemId, worldX, worldY, worldZ) {
      pushed.push({ itemId, worldX, worldY, worldZ });
    },
  };

  // Close-up altitude (100 <= 260): renders dogs, kennels, VFX, AND pushes both stolen items with +1200 world origin
  renderer.sync(sys, writer, DOG_WORLD_ORIGIN_X + 4, DOG_WORLD_ORIGIN_Z + 6, 0.016, 1.0, true, 100);
  assert.equal(renderer.root.visible, true);
  assert.equal(pushed.length, 2);
  assert.equal(pushed[0].itemId, 'iron_plate');
  assert.equal(pushed[1].itemId, 'copper_plate');
  assert.ok(
    pushed[0].worldX > DOG_WORLD_ORIGIN_X - 5 && pushed[0].worldX < DOG_WORLD_ORIGIN_X + 20,
    'pushed item worldX must include CAPYTORIO_WORLD_ORIGIN_X (+1200)'
  );

  // Verify exact InstancedMesh, continuous body tube & laser drawRange counts
  const headMesh = renderer.root.getObjectByName('SausageDogHeads') as THREE.InstancedMesh;
  const endHubMesh = renderer.root.getObjectByName('SausageDogEndHubs') as THREE.InstancedMesh;
  const bodyTubeMesh = renderer.root.getObjectByName('SausageDogBodyTube_0') as THREE.Mesh;
  const legMesh = renderer.root.getObjectByName('SausageDogLegs') as THREE.InstancedMesh;
  const tailMesh = renderer.root.getObjectByName('SausageDogTails') as THREE.InstancedMesh;
  const kennelBaseMesh = renderer.root.getObjectByName('SausageDogKennelBases') as THREE.InstancedMesh;
  const kennelRoofMesh = renderer.root.getObjectByName('SausageDogKennelRoofs') as THREE.InstancedMesh;
  const kennelDoorMesh = renderer.root.getObjectByName('SausageDogKennelDoors') as THREE.InstancedMesh;
  const boopRingMesh = renderer.root.getObjectByName('DogBoopVfx') as THREE.InstancedMesh;
  const laserLines = renderer.root.getObjectByName('TurretLaserBeams') as THREE.LineSegments;

  assert.equal(headMesh.count, 1);
  assert.equal(endHubMesh.count, 2);
  assert.equal(bodyTubeMesh.visible, true);
  assert.equal(bodyTubeMesh.geometry.drawRange.count, 3 * 4 * 12 * 6);
  assert.equal(legMesh.count, 4);
  assert.equal(tailMesh.count, 1);
  assert.equal(kennelBaseMesh.count, 1);
  assert.equal(boopRingMesh.count, 1);
  assert.equal(laserLines.geometry.drawRange.count, 2);

  // Verify 4x4 Kennel (gx=10, gz=20) aligns strictly to +1.5-tile center (1228.75, 53.75)
  const expectedWorldX = capytorioMachineCenterWorldX(10, SAUSAGE_DOG_KENNEL_FOOTPRINT);
  const expectedWorldZ = capytorioMachineCenterWorldZ(20, SAUSAGE_DOG_KENNEL_FOOTPRINT);
  assert.equal(expectedWorldX, 1228.75);
  assert.equal(expectedWorldZ, 53.75);

  const matBase = new THREE.Matrix4();
  const matRoof = new THREE.Matrix4();
  const matDoor = new THREE.Matrix4();
  kennelBaseMesh.getMatrixAt(0, matBase);
  kennelRoofMesh.getMatrixAt(0, matRoof);
  kennelDoorMesh.getMatrixAt(0, matDoor);
  assert.ok(Math.abs(matBase.elements[12] - expectedWorldX) < 1e-6);
  assert.ok(Math.abs(matBase.elements[14] - expectedWorldZ) < 1e-6);
  assert.ok(Math.abs(matRoof.elements[12] - expectedWorldX) < 1e-6);
  assert.ok(Math.abs(matRoof.elements[14] - expectedWorldZ) < 1e-6);
  assert.ok(Math.abs(matDoor.elements[12] - expectedWorldX) < 1e-5);
  assert.ok(Math.abs(matDoor.elements[14] - (expectedWorldZ + 3.35)) < 1e-5);

  // Verify East-facing 'YXZ' leg & tail local-space orientation
  const legMat = new THREE.Matrix4();
  legMesh.getMatrixAt(0, legMat);
  assert.ok(
    Math.abs(legMat.elements[4]) > 0.35,
    'East-facing leg must pitch along world +X walking plane under YXZ'
  );
  assert.ok(
    Math.abs(legMat.elements[6]) < 1e-5,
    'East-facing leg must have zero sideways world-Z tilt under YXZ'
  );
  const tailMat = new THREE.Matrix4();
  tailMesh.getMatrixAt(0, tailMat);
  assert.ok(
    tailMat.elements[9] < -0.45,
    'East-facing tail must pitch upward (+0.55 rad local X) under YXZ'
  );

  // Underground dog hides submerged segments and their carried items cleanly
  const dog1 = sys.getActiveDogs()[0];
  const spine1 = sys.getDogSpineViews(dog1.id)!;
  spine1.y[0] = -0.9;
  spine1.y[1] = -0.9;
  spine1.y[2] = 0; // only segment 2 above ground
  pushed.length = 0;
  renderer.sync(sys, writer, DOG_WORLD_ORIGIN_X + 4, DOG_WORLD_ORIGIN_Z + 6, 0.016, 1.05, true, 100);
  assert.equal(pushed.length, 1, 'submerged segment item must be hidden while above-ground segment item renders');
  assert.equal(pushed[0].itemId, 'copper_plate');
  spine1.y[0] = 0;
  spine1.y[1] = 0;

  // Mid altitude (320: > 260 and <= 420): root stays visible, carried items culled
  pushed.length = 0;
  renderer.sync(sys, writer, DOG_WORLD_ORIGIN_X + 4, DOG_WORLD_ORIGIN_Z + 6, 0.016, 1.1, true, 320);
  assert.equal(renderer.root.visible, true);
  assert.equal(pushed.length, 0);

  // Orbital altitude (500 > 420): entire root hidden
  renderer.sync(sys, writer, DOG_WORLD_ORIGIN_X + 4, DOG_WORLD_ORIGIN_Z + 6, 0.016, 1.2, true, 500);
  assert.equal(renderer.root.visible, false);

  // Clean idempotent dispose()
  renderer.dispose();
  assert.equal(renderer.root.children.length, 0);
  assert.doesNotThrow(() => renderer.dispose(), 'second dispose() must be idempotent');
});

test('14. Version 7 serialize/hydrate round-trip standalone AND attached to real CapytorioFactoryEngine', () => {
  const sysA = new CapytorioSausageDogSystem();
  sysA.hydrate({
    kennels: [
      {
        id: 3,
        gx: 96,
        gz: 12,
        factionId: 'capys_world-meadow',
        cooldownSec: 22.5,
        activeDogIds: [9],
        sleeping: true,
      },
    ],
    dogs: [
      {
        id: 9,
        kennelId: 3,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'big',
        state: 'raiding',
        lx: 12.5,
        ly: 0,
        lz: -7.25,
        yaw: 1.1,
        gaitPhase: 3.5,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 70,
        damageAccum: 14.5,
        stolenItems: ['steel_plate', 'electronic_circuit'],
      },
    ],
    activityScore: 680,
    evolutionFactor: 0.6018,
    peacefulMode: false,
    totalItemsPopped: 12,
    totalDogsShooed: 4,
    nextDogId: 10,
    nextKennelId: 4,
  });

  // Standalone round-trip
  const serializedStandalone = sysA.serialize();
  const sysB = new CapytorioSausageDogSystem();
  sysB.hydrate(serializedStandalone);
  assert.equal(sysB.getKennels().length, 1);
  assert.equal(sysB.getKennels()[0].gx, 96);
  assert.equal(sysB.getActiveDogs().length, 1);
  assert.deepEqual(sysB.getActiveDogs()[0].stolenItems, ['steel_plate', 'electronic_circuit']);
  assert.equal(sysB.getSnapshot().totalItemsPopped, 12);
  assert.equal(sysB.getSnapshot().totalDogsShooed, 4);
  assert.equal(sysB.getSnapshot().evolutionTier, 'big');

  // Attached to real CapytorioFactoryEngine (Envelope v1 save round-trip)
  const engineA = new CapytorioFactoryEngine(null);
  engineA.attachSausageDogModule(sysB);
  const savedState = engineA.serialize();
  assert.equal(savedState.format, 'capytorio-save-envelope');
  assert.equal(savedState.schemaVersion, 1);
  assert.ok(savedState.surfaces.capys_world.sausageDogs);

  const sysC = new CapytorioSausageDogSystem();
  const engineB = new CapytorioFactoryEngine(savedState, { sausageDogSystem: sysC });
  assert.equal(engineB.sausageDogSystem, sysC);
  assert.equal(sysC.getKennels().length, 1);
  assert.equal(sysC.getKennels()[0].id, 3);
  assert.equal(sysC.getActiveDogs().length, 1);
  assert.equal(sysC.getActiveDogs()[0].id, 9);
  assert.deepEqual(sysC.getActiveDogs()[0].stolenItems, ['steel_plate', 'electronic_circuit']);
  assert.equal(sysC.getSnapshot().totalItemsPopped, 12);
});

test('15. Zero-item-loss on retreat Kennel arrival, 90s timeout, and Peaceful/Autopilot recall (zero double-drop)', () => {
  // Subtest A: Kennel arrival & 90s timeout flush 100% of stolen items before despawn
  const sysA = new CapytorioSausageDogSystem();
  sysA.farLodEnabled = false; // single-step arrival check; distance LOD is covered by test 28
  const kCenterLx = kennelCenterLocal(100);
  const kCenterLz = kennelCenterLocal(0);
  sysA.hydrate({
    kennels: [
      {
        id: 1,
        gx: 100,
        gz: 0,
        factionId: 'capys_world-meadow',
        cooldownSec: 0,
        activeDogIds: [1, 2],
        sleeping: false,
      },
    ],
    dogs: [
      {
        id: 1,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'retreating',
        lx: kCenterLx,
        ly: 0,
        lz: kCenterLz,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate', 'steel_plate'],
      },
      {
        id: 2,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'retreating',
        lx: 0,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['coal', 'electronic_circuit'],
        retreatTimerSec: 89.95,
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  const recoveredA: CapytorioItemId[] = [];
  let boopPopCallsA = 0;
  const ctxA = createBaseStepContext({
    spawnProtectedRecoveryItem: (item) => {
      recoveredA.push(item);
      return true;
    },
    onDogBoopPop: () => {
      boopPopCallsA++;
    },
  });
  for (let i = 0; i < 40 && sysA.getActiveDogs().length > 0; i++) {
    sysA.step(0.1, ctxA);
  }

  assert.equal(sysA.getActiveDogs().length, 0, 'both retreating dogs must despawn cleanly');
  // Dog 1 enters its Kennel and puts all 3 carried items into the Kennel chest (no ground spill)
  const kennel1 = sysA.getKennels()[0];
  assert.equal(kennel1.storage?.iron_plate, 1);
  assert.equal(kennel1.storage?.copper_plate, 1);
  assert.equal(kennel1.storage?.steel_plate, 1);
  // Dog 2 hits 90s stuck-retreat failsafe far away and flushes 2 items cleanly to dry recovery
  assert.deepEqual(
    recoveredA.slice().sort(),
    ['coal', 'electronic_circuit'],
    '90s timeout dog must flush 100% of stolen items to dry recovery'
  );
  assert.equal(sysA.getSnapshot().totalItemsPopped, 2);
  assert.ok(boopPopCallsA >= 1);

  // Subtest B: Live Peaceful & Autopilot recall flush items immediately with zero double-drop on despawn
  const sysB = new CapytorioSausageDogSystem();
  sysB.farLodEnabled = false; // single-step kennel arrival; distance LOD is covered by test 28
  sysB.hydrate({
    kennels: [
      {
        id: 1,
        gx: 100,
        gz: 0,
        factionId: 'capys_world-meadow',
        cooldownSec: 0,
        activeDogIds: [3],
        sleeping: false,
      },
    ],
    dogs: [
      {
        id: 3,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 10,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_gear_wheel', 'stone'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  const recoveredB: CapytorioItemId[] = [];
  const ctxB = createBaseStepContext({
    spawnProtectedRecoveryItem: (item) => {
      recoveredB.push(item);
      return true;
    },
  });
  sysB.setPeacefulMode(true);
  sysB.step(0.05, ctxB);

  const dogB = sysB.getActiveDogs()[0];
  assert.ok(dogB);
  assert.equal(dogB.state, 'retreating');
  assert.equal(dogB.stolenItems.length, 0);
  assert.equal(dogB.bodySegments, 1);
  assert.deepEqual(recoveredB.slice().sort(), ['iron_gear_wheel', 'stone']);

  // Move to Kennel center and despawn -> zero double-drop
  dogB.lx = kCenterLx;
  dogB.lz = kCenterLz;
  sysB.step(0.05, ctxB);
  assert.equal(sysB.getActiveDogs().length, 0);
  assert.equal(recoveredB.length, 2, 'despawn after Peaceful flush must not double-drop');

  // Autopilot recall flushes immediately too
  const sysC = new CapytorioSausageDogSystem();
  sysC.hydrate({
    kennels: [],
    dogs: [
      {
        id: 4,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 5,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 2,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['copper_cable'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  const recoveredC: CapytorioItemId[] = [];
  sysC.setAutopilotTutorialActive(true);
  sysC.step(
    0.05,
    createBaseStepContext({
      spawnProtectedRecoveryItem: (item) => {
        recoveredC.push(item);
        return true;
      },
    })
  );
  assert.deepEqual(recoveredC, ['copper_cable']);
  assert.equal(sysC.getActiveDogs()[0].stolenItems.length, 0);
});

test('16. Mid-underground Peaceful & Autopilot safe dry-land ejection (zero water/solid nodes, no cross-river split, 100% item conservation)', () => {
  const variants: Array<{ mode: 'peaceful' | 'autopilot'; blockExit: boolean }> = [
    { mode: 'peaceful', blockExit: false },
    { mode: 'autopilot', blockExit: true },
  ];

  for (const variant of variants) {
    const sys = new CapytorioSausageDogSystem();
    const isWater = (gx: number, _gz: number) =>
      (gx >= 1 && gx <= 5) || (variant.blockExit && gx === 6);
    const isSolid = (_gx: number, _gz: number) => false;

    const initialItems: CapytorioItemId[] = Array.from({ length: 8 }, () => 'iron_plate');
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 21,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'underground',
          lx: 7.5,
          ly: -0.9,
          lz: 0,
          yaw: Math.PI * 0.5,
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 9,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: initialItems,
          undergroundTransit: {
            entryMachineId: 10,
            exitMachineId: 11,
            entryGx: 0,
            entryGz: 0,
            exitGx: 6,
            exitGz: 0,
            dir: 1,
            variantItemId: 'underground_belt',
            speedMetersPerSec: 4.125,
            progressMeters: 7.5,
            totalSpanMeters: 15.0,
          },
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    if (variant.mode === 'peaceful') {
      sys.setPeacefulMode(true);
    } else {
      sys.setAutopilotTutorialActive(true);
    }

    // Must remain 'underground' until ctx-aware step() runs safe water/solid ejection
    assert.equal(sys.getActiveDogs()[0].state, 'underground');

    const recovered: Array<{ item: CapytorioItemId; lx: number; lz: number }> = [];
    sys.step(
      0.05,
      createBaseStepContext({
        isTileWater: isWater,
        isTileSolidForDogs: isSolid,
        spawnProtectedRecoveryItem: (item, lx, lz) => {
          recovered.push({ item, lx, lz });
          return true;
        },
      })
    );

    const dog = sys.getActiveDogs()[0];
    assert.equal(dog.state, 'retreating');
    assert.equal(dog.undergroundTransit, null);
    assert.equal(dog.ly, 0);

    const spine = sys.getDogSpineViews(dog.id)!;
    for (let i = 0; i < spine.nodeCount; i++) {
      assert.ok(Number.isFinite(spine.x[i]) && Number.isFinite(spine.z[i]));
      const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
      const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
      assert.equal(isWater(gx, gz), false, `node ${i} at (${gx},${gz}) must not land in water`);
      assert.equal(isSolid(gx, gz), false, `node ${i} at (${gx},${gz}) must not land in solid`);
      if (i >= 1) {
        const linkDist = Math.hypot(spine.x[i] - spine.x[i - 1], spine.z[i] - spine.z[i - 1]);
        assert.ok(linkDist < 3.5, `consecutive spine link ${i} dist=${linkDist} must not split across river`);
      }
    }

    assert.equal(
      dog.stolenItems.length + recovered.length,
      8,
      '100% stolen item conservation required on underground pause ejection'
    );
    for (const rec of recovered) {
      const rgx = Math.round(rec.lx / DOG_TILE_SIZE);
      const rgz = Math.round(rec.lz / DOG_TILE_SIZE);
      assert.equal(isWater(rgx, rgz), false, 'flushed items must drop on dry bank, not river');
    }
  }
});

test('17. Mid-splitter serialize/hydrate no-teleport AND every-tick intermediate solid/water push-out', () => {
  // Subtest A: Mid-splitter serialize/hydrate must NEVER teleport to (0, 0)
  const sys1 = new CapytorioSausageDogSystem();
  sys1.hydrate({
    kennels: [],
    dogs: [
      {
        id: 31,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 100 * DOG_TILE_SIZE,
        ly: 0,
        lz: 40 * DOG_TILE_SIZE,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  const enterCtx = createBaseStepContext({
    heroLx: 105 * DOG_TILE_SIZE,
    heroLz: 40 * DOG_TILE_SIZE,
    getBeltTileInfo: (gx, gz) =>
      gx === 100 && gz === 40
        ? {
            gx: 100,
            gz: 40,
            machineId: 800,
            kind: 'splitter',
            dir: 1 as CapytorioDirection,
            hasItem: false,
            beltSpeedMetersPerSec: 4.125,
          }
        : null,
    resolveSplitterOutputTile: (id) =>
      id === 800 ? { gx: 101, gz: 40, dir: 1 as CapytorioDirection } : null,
  });
  sys1.step(0.05, enterCtx);
  assert.equal(sys1.getActiveDogs()[0].state, 'splitter');

  const saved = sys1.serialize();
  const sys2 = new CapytorioSausageDogSystem();
  sys2.hydrate(saved);
  for (let t = 0; t < 10; t++) {
    sys2.step(0.05, createBaseStepContext({ heroLx: 105 * DOG_TILE_SIZE, heroLz: 40 * DOG_TILE_SIZE }));
  }
  const dog2 = sys2.getActiveDogs()[0];
  assert.equal(dog2.state, 'raiding');
  assert.ok(
    Math.hypot(dog2.lx - 250, dog2.lz - 100) < 15,
    `mid-splitter hydrated dog must stay near (250, 100), got (${dog2.lx}, ${dog2.lz})`
  );

  // Subtest B: Every intermediate splitter tick enforces solid/water push-out
  const sys3 = new CapytorioSausageDogSystem();
  sys3.hydrate({
    kennels: [],
    dogs: [
      {
        id: 32,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 3 * DOG_TILE_SIZE,
        ly: 0,
        lz: 0,
        yaw: Math.PI * 0.5,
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

  const isSolid = (_gx: number, gz: number) => gz === -1;
  const isWater = (_gx: number, gz: number) => gz === 1;
  const splitCtx = createBaseStepContext({
    heroLx: 10 * DOG_TILE_SIZE,
    heroLz: 0,
    isTileSolidForDogs: isSolid,
    isTileWater: isWater,
    getBeltTileInfo: (gx, gz) =>
      gx === 3 && gz === 0
        ? {
            gx: 3,
            gz: 0,
            machineId: 801,
            kind: 'splitter',
            dir: 1 as CapytorioDirection,
            hasItem: false,
            beltSpeedMetersPerSec: 4.125,
          }
        : null,
    resolveSplitterOutputTile: (id) =>
      id === 801 ? { gx: 4, gz: 0, dir: 1 as CapytorioDirection } : null,
  });

  sys3.step(0.05, splitCtx);
  const dog3 = sys3.getActiveDogs()[0];
  assert.equal(dog3.state, 'splitter');

  let intermediateSplitterTicks = 0;
  for (let tick = 0; tick < 12; tick++) {
    if (dog3.state === 'splitter') {
      intermediateSplitterTicks++;
    }
    sys3.step(0.05, splitCtx);
    const spine3 = sys3.getDogSpineViews(dog3.id)!;
    for (let i = 0; i < spine3.nodeCount; i++) {
      const gx = Math.round(spine3.x[i] / DOG_TILE_SIZE);
      const gz = Math.round(spine3.z[i] / DOG_TILE_SIZE);
      assert.equal(isSolid(gx, gz), false, `tick ${tick} node ${i} intruded solid (${gx},${gz})`);
      assert.equal(isWater(gx, gz), false, `tick ${tick} node ${i} intruded water (${gx},${gz})`);
    }
  }
  assert.ok(intermediateSplitterTicks >= 3, 'must observe >= 3 intermediate ticks in splitter state');
});

test('18. Belt snack tail growth immediate push-out AND underground emerging nodes blocked by solid wall / water', () => {
  // Subtest A: Belt snack tail growth push-out on the EXACT snack tick inside a tight 1-tile corridor
  const sysA = new CapytorioSausageDogSystem();
  sysA.hydrate({
    kennels: [],
    dogs: [
      {
        id: 41,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0,
        ly: 0,
        lz: 0,
        yaw: 0, // Rear points toward -Z (solid gz=-1)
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

  const isSolidA = (gx: number, gz: number) => gz === -1 || gx === -1;
  const isWaterA = (_gx: number, gz: number) => gz === 1;
  let snacked = false;
  sysA.step(
    0.05,
    createBaseStepContext({
      heroLx: 0,
      heroLz: 0,
      isTileSolidForDogs: isSolidA,
      isTileWater: isWaterA,
      tryStealBeltOrSpilledItemAt: () => {
        if (!snacked) {
          snacked = true;
          return 'iron_plate';
        }
        return null;
      },
    })
  );

  const dogA = sysA.getActiveDogs()[0];
  assert.equal(dogA.stolenItems.length, 1);
  assert.equal(dogA.bodySegments, 2);
  const spineA = sysA.getDogSpineViews(dogA.id)!;
  for (let i = 0; i < spineA.nodeCount; i++) {
    const gx = Math.round(spineA.x[i] / DOG_TILE_SIZE);
    const gz = Math.round(spineA.z[i] / DOG_TILE_SIZE);
    assert.equal(isSolidA(gx, gz), false, `grown tail node ${i} must not spawn in solid (${gx},${gz})`);
    assert.equal(isWaterA(gx, gz), false, `grown tail node ${i} must not spawn in water (${gx},${gz})`);
  }

  // Subtest B: Underground emerging nodes blocked by solid wall or water at (3, 0)
  for (const obstacleKind of ['solid', 'water'] as const) {
    const sysB = new CapytorioSausageDogSystem();
    const isSolidB = (gx: number, gz: number) => obstacleKind === 'solid' && gx === 3 && gz === 0;
    const isWaterB = (gx: number, gz: number) => obstacleKind === 'water' && gx === 3 && gz === 0;
    sysB.hydrate({
      kennels: [],
      dogs: [
        {
          id: 42,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'underground',
          lx: 4.5,
          ly: -0.9,
          lz: 0,
          yaw: Math.PI * 0.5,
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 8,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: Array.from({ length: 7 }, () => 'iron_plate'),
          undergroundTransit: {
            entryMachineId: 90,
            exitMachineId: 91,
            entryGx: 0,
            entryGz: 0,
            exitGx: 2,
            exitGz: 0,
            dir: 1,
            variantItemId: 'underground_belt',
            speedMetersPerSec: 4.125,
            progressMeters: 4.5,
            totalSpanMeters: 5.0,
          },
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    const dogB = sysB.getActiveDogs()[0];
    let ticks = 0;
    while (dogB.state === 'underground' && ticks < 80) {
      sysB.step(
        0.1,
        createBaseStepContext({
          isTileSolidForDogs: isSolidB,
          isTileWater: isWaterB,
          isTunnelMachineAlive: () => true,
        })
      );
      ticks++;
      const spineB = sysB.getDogSpineViews(dogB.id)!;
      for (let i = 0; i < spineB.nodeCount; i++) {
        assert.ok(Number.isFinite(spineB.x[i]) && Number.isFinite(spineB.z[i]));
        if (spineB.y[i] > -0.35) {
          const gx = Math.round(spineB.x[i] / DOG_TILE_SIZE);
          const gz = Math.round(spineB.z[i] / DOG_TILE_SIZE);
          assert.equal(
            isSolidB(gx, gz),
            false,
            `${obstacleKind}: emerged node ${i} at tick ${ticks} must not clip solid (${gx},${gz})`
          );
          assert.equal(
            isWaterB(gx, gz),
            false,
            `${obstacleKind}: emerged node ${i} at tick ${ticks} must not clip water (${gx},${gz})`
          );
          assert.ok(
            gx < 4,
            `${obstacleKind}: emerged node ${i} must not teleport past 1-tile barrier onto gx=${gx}`
          );
        }
      }
    }
    assert.equal(dogB.state, 'raiding', `${obstacleKind}: dog must finish emerging cleanly`);
  }
});

test('19. Combat math invalid/non-finite/prototype/overflow hardening across arc, damage, gate, and O(1) segment outcome', () => {
  // isTargetInTurretRangeAndArc fails closed on invalid arcDeg, tileSize, minRangeTiles, turretDir, overflow
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, NaN, 0), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, -Infinity, 0), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, Infinity, 0), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, 0, 0), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, -45, 0), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 99999, 99999, 30, 360, 0, NaN), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, 360, 0, 0), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, 360, 0, -2.5), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, 360, 0, Infinity), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 30, 360, NaN), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 10, 0, 10, 360, 15), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, NaN as unknown as CapytorioDirection, 10, 0, 30, 120, 0), false);
  assert.equal(isTargetInTurretRangeAndArc(0, 0, 1, 1e200, 0, 1e200, 360, 0), false);

  // computeFactorioAppliedDamage & getEvolutionTierStats resist prototype keys, unknown types, and +/-Infinity
  const unkType = computeFactorioAppliedDamage(50, 'acid' as unknown as CapytorioDamageType, 'small');
  assert.equal(Number.isFinite(unkType), true);
  assert.equal(unkType, 50);
  const protoType = computeFactorioAppliedDamage(50, 'toString' as unknown as CapytorioDamageType, 'small');
  assert.equal(Number.isFinite(protoType), true);
  assert.equal(protoType, 50);
  assert.equal(
    getEvolutionTierStats('toString' as unknown as 'small').tier,
    'small'
  );
  assert.equal(computeFactorioAppliedDamage(50, 'physical', 'small', undefined, Infinity), 0);
  assert.equal(computeFactorioAppliedDamage(50, 'physical', 'small', Infinity, undefined), 0);
  assert.equal(computeFactorioAppliedDamage(50, 'physical', 'small', -Infinity, -Infinity), 50);
  assert.equal(computeFactorioAppliedDamage(NaN, 'physical', 'small'), 0);
  assert.equal(computeFactorioAppliedDamage(-10, 'physical', 'small'), 0);
  assert.equal(computeFactorioAppliedDamage(Infinity, 'physical', 'small'), 0);

  // evaluateGateShouldOpen fails closed on invalid gate coords / radius / tileSize / overflow / corrupt entries
  assert.equal(evaluateGateShouldOpen(NaN, 0, 0, 0), false);
  assert.equal(evaluateGateShouldOpen(0, 0, 0, 0, null, null, 0), false);
  assert.equal(evaluateGateShouldOpen(0, 0, 0, 0, null, null, -5), false);
  assert.equal(evaluateGateShouldOpen(0, 0, 0, 0, null, null, NaN), false);
  assert.equal(evaluateGateShouldOpen(0, 0, 0, 0, null, null, Infinity), false);
  assert.equal(evaluateGateShouldOpen(0, 0, 0, 0, null, null, 1e200, 2.5), false);
  assert.equal(evaluateGateShouldOpen(0, 0, 0, 0, null, null, 3.2, 0), false);
  assert.equal(evaluateGateShouldOpen(0, 0, 0, 0, null, null, 3.2, -2.5), false);
  assert.equal(
    evaluateGateShouldOpen(
      0,
      0,
      100,
      100,
      [null as unknown as { lx: number; lz: number }, { lx: NaN, lz: 0 }],
      [undefined as unknown as { lx: number; lz: number }]
    ),
    false
  );

  // computeNonLethalSegmentOutcome O(1) division & Float64 sum overflow protection
  const overflowOut = computeNonLethalSegmentOutcome(5, 3, 24, 2, 35, 1e308, 1e308);
  assert.equal(overflowOut.poppedCount, 2);
  assert.equal(overflowOut.remainingStolen, 0);
  assert.equal(overflowOut.enteredRetreat, true);
  assert.equal(overflowOut.nextBodySegments, 3);
  assert.equal(overflowOut.nextDamageAccum, 0);

  const hugeO1 = computeNonLethalSegmentOutcome(10, 1, 24, 1e9, 35, 0, 1e20);
  assert.equal(hugeO1.poppedCount, 1e9);
  assert.equal(hugeO1.remainingStolen, 0);
  assert.equal(hugeO1.enteredRetreat, true);
  assert.equal(hugeO1.nextDamageAccum, 0);
});

test('20. On-foot Boop/Shoo retreats dogs with naturalSegments > 1 cleanly and rejects non-finite hero coords', () => {
  // Subtest A: Empty naturalSegments=3 dog retreats immediately on boop
  const sysA = new CapytorioSausageDogSystem();
  sysA.hydrate({
    kennels: [],
    dogs: [
      {
        id: 12,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 2.5,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 3,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // Non-finite hero coords fail closed
  assert.equal(sysA.getNearestDogForBoop(NaN, 0), null);
  assert.equal(
    sysA.applyOnFootBoopShoo(Infinity, NaN, 12, { spawnProtectedRecoveryItem: () => true }).booped,
    false
  );

  const resA = sysA.applyOnFootBoopShoo(0, 0, 12, {
    spawnProtectedRecoveryItem: () => true,
  });
  assert.equal(resA.booped, true);
  assert.equal(resA.dogId, 12);
  assert.equal(resA.poppedItems.length, 0);
  assert.equal(resA.sentRetreating, true);
  assert.equal(sysA.getActiveDogs()[0].state, 'retreating');
  assert.equal(sysA.getActiveDogs()[0].bodySegments, 3);
  assert.equal(sysA.getSnapshot().totalDogsShooed, 1);

  // Subtest B: naturalSegments=3 dog carrying 1 item pops item -> shrinks to 3 -> retreats immediately
  const sysB = new CapytorioSausageDogSystem();
  sysB.hydrate({
    kennels: [],
    dogs: [
      {
        id: 13,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 2.5,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 3,
        maxSegments: 24,
        bodySegments: 4,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  const poppedB: CapytorioItemId[] = [];
  const resB = sysB.applyOnFootBoopShoo(0, 0, 13, {
    spawnProtectedRecoveryItem: (item) => {
      poppedB.push(item);
      return true;
    },
  });
  assert.equal(resB.booped, true);
  assert.deepEqual(resB.poppedItems, ['iron_plate']);
  assert.deepEqual(poppedB, ['iron_plate']);
  assert.equal(resB.sentRetreating, true);
  assert.equal(sysB.getActiveDogs()[0].bodySegments, 3);
  assert.equal(sysB.getActiveDogs()[0].state, 'retreating');
});

test('21. Hostile hydrate() fuzzing (corrupt undergroundTransit, duplicate IDs / zero slot leaks, clamping) & non-finite ctx.heroLx/Lz', () => {
  // 1) Corrupt undergroundTransit objects never trap dogs underground or produce NaN
  const sys1 = new CapytorioSausageDogSystem();
  sys1.hydrate({
    kennels: [],
    dogs: [
      {
        id: 1,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'underground',
        lx: 5,
        ly: -0.9,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
        undergroundTransit: {} as unknown as never,
      },
      {
        id: 2,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'underground',
        lx: 5,
        ly: -0.9,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
        undergroundTransit: {
          entryGx: NaN,
          exitGx: NaN,
          progressMeters: NaN,
          totalSpanMeters: 0,
        } as unknown as never,
      },
      {
        id: 3,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'underground',
        lx: 5,
        ly: -0.9,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
        undergroundTransit: 'corrupt-string' as unknown as never,
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  for (let t = 0; t < 3; t++) {
    sys1.step(0.05, createBaseStepContext({ isTunnelMachineAlive: () => true }));
  }
  for (const d of sys1.getActiveDogs()) {
    assert.notEqual(d.state, 'underground', 'corrupt undergroundTransit must normalize to surface state');
    assert.ok(Number.isFinite(d.lx) && Number.isFinite(d.ly) && Number.isFinite(d.lz));
    const sp = sys1.getDogSpineViews(d.id)!;
    for (let i = 0; i < sp.nodeCount; i++) {
      assert.ok(Number.isFinite(sp.x[i]) && Number.isFinite(sp.y[i]) && Number.isFinite(sp.z[i]));
    }
  }

  // 2) Duplicate kennel & dog IDs plus non-positive IDs (-99, -42) -> unique compact IDs, zero slot leaks & zero aliasing
  const sys2 = new CapytorioSausageDogSystem();
  sys2.hydrate({
    kennels: [
      { id: 5, gx: 100, gz: 0, factionId: 'capys_world-meadow', cooldownSec: 0, activeDogIds: [], sleeping: true },
      { id: 5, gx: 120, gz: 0, factionId: 'capys_world-meadow', cooldownSec: 0, activeDogIds: [], sleeping: true },
    ],
    dogs: [
      {
        id: 7,
        kennelId: 5,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 10,
        ly: 0,
        lz: 0,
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
        id: 7,
        kennelId: 5,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 20,
        ly: 0,
        lz: 0,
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
        id: -99,
        kennelId: 5,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 30,
        ly: 0,
        lz: 0,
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
        id: -42,
        kennelId: 5,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 40,
        ly: 0,
        lz: 0,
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
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  const kennels2 = sys2.getKennels();
  const dogs2 = sys2.getActiveDogs();
  assert.equal(kennels2.length, 1);
  assert.equal(new Set(kennels2.map((k) => k.id)).size, kennels2.length);
  assert.equal(dogs2.length, 3, 'duplicate ID 7 must deduplicate while distinct non-positive IDs (-99, -42) receive unique compact IDs');
  assert.equal(new Set(dogs2.map((d) => d.id)).size, dogs2.length);
  for (let i = 0; i < dogs2.length; i++) {
    assert.ok(dogs2[i].id >= 1, `hydrated dog[${i}] must have positive ID`);
    for (let j = i + 1; j < dogs2.length; j++) {
      assert.notEqual(
        sys2.getDogSpineViews(dogs2[i].id)!.x,
        sys2.getDogSpineViews(dogs2[j].id)!.x,
        'distinct dogs must never alias the same spine buffer'
      );
    }
  }

  // Despawn all hydrated dogs via timeout, then prove ALL MAX_SAUSAGE_DOGS slots remain available (zero leak)
  for (const d of sys2.getActiveDogs()) {
    d.state = 'retreating';
    d.retreatTimerSec = 95;
  }
  sys2.step(0.1, createBaseStepContext());
  assert.equal(sys2.getActiveDogs().length, 0);
  for (let i = 0; i < 20; i++) {
    sys2.spawnTestRaid(0, 0, { isTileWater: () => false, isTileSolidForDogs: () => false });
  }
  assert.equal(sys2.getActiveDogs().length, MAX_SAUSAGE_DOGS, 'zero slots may leak after duplicate-ID hydrate');

  // 3) Clamping stolenItems, naturalSegments, and 1e40 Float32-overflow coordinates
  const sys3 = new CapytorioSausageDogSystem();
  sys3.hydrate({
    kennels: [],
    dogs: [
      {
        id: 101,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 24,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: Array.from({ length: 100 }, () => 'iron_plate'),
      },
      {
        id: 102,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 5,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 9999,
        maxSegments: 9999,
        bodySegments: 9999,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
      },
      {
        id: 103,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 1e40,
        ly: 0,
        lz: -1e40,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: [],
        spineCoords: [1e40, -1e40, 1e40, -1e40],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  const dogA = sys3.getActiveDogs().find((d) => d.id === 101)!;
  const dogB = sys3.getActiveDogs().find((d) => d.id === 102)!;
  const dogC = sys3.getActiveDogs().find((d) => d.id === 103)!;
  assert.ok(dogA.stolenItems.length <= 23);
  assert.ok(dogA.bodySegments <= 24);
  assert.ok(dogB.naturalSegments <= MAX_SPINE_NODES - 1);
  assert.ok(dogB.maxSegments <= MAX_SPINE_NODES - 1);
  assert.ok(dogB.bodySegments <= MAX_SPINE_NODES - 1);

  for (let t = 0; t < 5; t++) {
    sys3.step(0.05, createBaseStepContext());
  }
  assert.ok(Number.isFinite(dogC.lx) && Number.isFinite(dogC.lz));
  assert.ok(Math.abs(dogC.lx) <= 1e6 && Math.abs(dogC.lz) <= 1e6);
  const spC = sys3.getDogSpineViews(dogC.id)!;
  for (let i = 0; i < spC.nodeCount; i++) {
    assert.ok(Number.isFinite(spC.x[i]) && Number.isFinite(spC.z[i]));
  }

  // 4) Non-finite ctx.heroLx / ctx.heroLz never corrupts dog state or spine
  const sys4 = new CapytorioSausageDogSystem();
  sys4.hydrate({
    kennels: [],
    dogs: [
      {
        id: 201,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 5,
        ly: 0,
        lz: 5,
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
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  for (let t = 0; t < 5; t++) {
    sys4.step(0.05, createBaseStepContext({ heroLx: NaN, heroLz: Infinity }));
  }
  const dog4 = sys4.getActiveDogs()[0];
  assert.ok(Number.isFinite(dog4.lx) && Number.isFinite(dog4.lz));
  const sp4 = sys4.getDogSpineViews(dog4.id)!;
  for (let i = 0; i < sp4.nodeCount; i++) {
    assert.ok(Number.isFinite(sp4.x[i]) && Number.isFinite(sp4.y[i]) && Number.isFinite(sp4.z[i]));
  }
});

test('22. Zero cross-wall push-out teleports (North/West walls, corridor U-turns, dead-end underground pocket), dry retreat flush, and hydrate 1e30 ID clamp', () => {
  // Subtest A: Single 1-tile North wall (gz === -1) + dog at (0, 0) facing South (yaw = 0) snacking 'iron_plate'
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 501,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 0,
          ly: 0,
          lz: 0,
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
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });
    const isSolid = (_gx: number, gz: number) => gz === -1;
    let gave = false;
    sys.step(
      0.05,
      createBaseStepContext({
        heroLx: 0,
        heroLz: 0,
        isTileSolidForDogs: isSolid,
        isTileWater: () => false,
        tryStealBeltOrSpilledItemAt: () => {
          if (!gave) {
            gave = true;
            return 'iron_plate';
          }
          return null;
        },
      })
    );
    const dog = sys.getActiveDogs()[0];
    assert.equal(dog.stolenItems.length, 1);
    const spine = sys.getDogSpineViews(dog.id)!;
    let maxLink = 0;
    for (let i = 0; i < spine.nodeCount; i++) {
      const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
      const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
      assert.ok(gz >= 0, `North wall: node[${i}] jumped across gz=-1 to (${gx},${gz})`);
      assert.equal(isSolid(gx, gz), false, `North wall: node[${i}] landed in solid (${gx},${gz})`);
      if (i > 0) {
        const link = Math.hypot(spine.x[i] - spine.x[i - 1], spine.z[i] - spine.z[i - 1]);
        if (link > maxLink) maxLink = link;
      }
    }
    assert.ok(maxLink <= 1.6, `North wall: maxLink=${maxLink} must be <= 1.6 m`);
  }

  // Subtest B: Single 1-tile West wall (gx === -1) + dog at (0, 0) facing East (yaw = PI/2) snacking 'iron_plate'
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 502,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 0,
          ly: 0,
          lz: 0,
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
    const isSolid = (gx: number, _gz: number) => gx === -1;
    let gave = false;
    sys.step(
      0.05,
      createBaseStepContext({
        heroLx: 0,
        heroLz: 0,
        isTileSolidForDogs: isSolid,
        isTileWater: () => false,
        tryStealBeltOrSpilledItemAt: () => {
          if (!gave) {
            gave = true;
            return 'iron_plate';
          }
          return null;
        },
      })
    );
    const dog = sys.getActiveDogs()[0];
    assert.equal(dog.stolenItems.length, 1);
    const spine = sys.getDogSpineViews(dog.id)!;
    let maxLink = 0;
    for (let i = 0; i < spine.nodeCount; i++) {
      const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
      const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
      assert.ok(gx >= 0, `West wall: node[${i}] jumped across gx=-1 to (${gx},${gz})`);
      assert.equal(isSolid(gx, gz), false, `West wall: node[${i}] landed in solid (${gx},${gz})`);
      if (i > 0) {
        const link = Math.hypot(spine.x[i] - spine.x[i - 1], spine.z[i] - spine.z[i - 1]);
        if (link > maxLink) maxLink = link;
      }
    }
    assert.ok(maxLink <= 1.6, `West wall: maxLink=${maxLink} must be <= 1.6 m`);
  }

  // Subtest C: 1-tile corridor (gz=0 dry, gz=-1 wall, gz=+1 water, gx=-1 wall, gx=6 wall) snacking + U-turn reversal for 120 ticks
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 503,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 0,
          ly: 0,
          lz: 0,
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
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });
    const isSolid = (gx: number, gz: number) => gz === -1 || gx === -1 || gx === 6;
    const isWater = (_gx: number, gz: number) => gz === 1;
    let snacksLeft = 10;
    for (let tick = 0; tick < 120; tick++) {
      // Walk East then U-turn West inside the 1-tile corridor
      const targetGx = tick < 40 ? 5 : 0;
      const targetLx = targetGx * DOG_TILE_SIZE;
      sys.step(
        0.05,
        createBaseStepContext({
          heroLx: targetLx,
          heroLz: 0,
          findNearbyBeltOrItemTarget: () => ({ lx: targetLx, lz: 0, gx: targetGx, gz: 0, kind: 'belt' }),
          isTileSolidForDogs: isSolid,
          isTileWater: isWater,
          tryStealBeltOrSpilledItemAt: () => {
            if (snacksLeft > 0) {
              snacksLeft--;
              return 'iron_plate';
            }
            return null;
          },
        })
      );
      const dog = sys.getActiveDogs()[0];
      const spine = sys.getDogSpineViews(dog.id)!;
      for (let i = 0; i < spine.nodeCount; i++) {
        const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
        const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
        assert.ok(
          gz === 0 && gx >= 0 && gx <= 5,
          `Corridor tick ${tick}: node[${i}] escaped corridor to (${gx},${gz})`
        );
        assert.equal(isSolid(gx, gz), false);
        assert.equal(isWater(gx, gz), false);
      }
    }
  }

  // Subtest D: 11-segment dog emerging from underground belt (0,0)->(2,0) into 3-sided 1-tile dead-end pocket
  {
    const sys = new CapytorioSausageDogSystem();
    const isSolid = (gx: number, gz: number) =>
      gx === 3 || (gx === 2 && (gz === -1 || gz === 1));
    const isWater = (_gx: number, _gz: number) => false;
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 504,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'underground',
          lx: 4.5,
          ly: -0.9,
          lz: 0,
          yaw: Math.PI * 0.5,
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 11,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: Array.from({ length: 10 }, () => 'iron_plate'),
          undergroundTransit: {
            entryMachineId: 910,
            exitMachineId: 911,
            entryGx: 0,
            entryGz: 0,
            exitGx: 2,
            exitGz: 0,
            dir: 1,
            variantItemId: 'underground_belt',
            speedMetersPerSec: 4.125,
            progressMeters: 4.5,
            totalSpanMeters: 5.0,
          },
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    for (let tick = 0; tick < 120; tick++) {
      sys.step(
        0.05,
        createBaseStepContext({
          heroLx: 5 * DOG_TILE_SIZE,
          heroLz: 0,
          isTileSolidForDogs: isSolid,
          isTileWater: isWater,
          isTunnelMachineAlive: () => true,
        })
      );
      const dog = sys.getActiveDogs()[0];
      const spine = sys.getDogSpineViews(dog.id)!;
      for (let i = 0; i < spine.nodeCount; i++) {
        assert.ok(Number.isFinite(spine.x[i]) && Number.isFinite(spine.z[i]));
        if (spine.y[i] <= -0.35) continue;
        const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
        const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
        assert.equal(isSolid(gx, gz), false, `Dead-end tick ${tick} node[${i}] hit solid (${gx},${gz})`);
        assert.ok(gx < 3, `Dead-end tick ${tick} node[${i}] jumped across gx=3 onto (${gx},${gz})`);
        assert.ok(
          !(gx === 2 && (gz <= -2 || gz >= 2)),
          `Dead-end tick ${tick} node[${i}] jumped across pocket wall onto (${gx},${gz})`
        );
      }
    }
  }

  // Subtest E: Hydrate clamps huge 1e30 IDs to <= 1_000_000_000 so subsequent spawns have strictly unique IDs
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [
        {
          id: 1e30,
          gx: 100,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [1e30],
          sleeping: false,
        },
      ],
      dogs: [
        {
          id: 1e30,
          kennelId: 1e30,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 10,
          ly: 0,
          lz: 0,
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
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
      nextDogId: 1e30,
      nextKennelId: 1e30,
    });
    const ser = sys.serialize();
    assert.ok(ser.kennels[0].id <= 1_000_000_000, 'hydrated kennel id must be <= 1e9');
    assert.ok(ser.dogs[0].id <= 1_000_000_000, 'hydrated dog id must be <= 1e9');
    assert.ok((ser.nextKennelId ?? 0) <= 1_000_000_000, 'nextKennelId must be <= 1e9');
    assert.ok((ser.nextDogId ?? 0) <= 1_000_000_000, 'nextDogId must be <= 1e9');
    assert.ok((ser.nextDogId ?? 0) > ser.dogs[0].id, 'nextDogId must strictly exceed max hydrated dog id');

    const spawned = sys.spawnTestRaid(0, 0, {
      isTileWater: () => false,
      isTileSolidForDogs: () => false,
    });
    assert.equal(spawned, 3);
    const activeIds = sys.getActiveDogs().map((d) => d.id);
    assert.equal(new Set(activeIds).size, activeIds.length, 'all spawned dog IDs after 1e30 hydrate must be strictly unique');
  }

  // Subtest F: Retreat 90s timeout flush without spineCoords next to water enforces dry recovery coordinates
  {
    const sys = new CapytorioSausageDogSystem();
    sys.farLodEnabled = false; // single-step arrival flush; distance LOD is covered by test 28
    const kGx = 100;
    const kGz = 0;
    const kCenterLx = kennelCenterLocal(kGx);
    const kCenterLz = kennelCenterLocal(kGz);
    const isWater = (_gx: number, gz: number) => gz <= kGz;
    sys.hydrate({
      kennels: [
        {
          id: 1,
          gx: kGx,
          gz: kGz,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [77],
          sleeping: false,
        },
      ],
      dogs: [
        {
          id: 77,
          kennelId: 1,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'retreating',
          lx: kCenterLx,
          ly: 0,
          lz: kCenterLz,
          yaw: 0, // Straight spine tail extends toward -Z into water gz <= kGz
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 5,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: ['iron_plate', 'copper_plate', 'coal', 'stone'],
          retreatTimerSec: 89.99,
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });
    const drops: Array<{ lx: number; lz: number }> = [];
    sys.step(
      0.05,
      createBaseStepContext({
        isTileWater: isWater,
        isTileSolidForDogs: () => false,
        spawnProtectedRecoveryItem: (_item, lx, lz) => {
          drops.push({ lx, lz });
          return true;
        },
      })
    );
    assert.equal(drops.length, 4);
    for (const drop of drops) {
      const gx = Math.round(drop.lx / DOG_TILE_SIZE);
      const gz = Math.round(drop.lz / DOG_TILE_SIZE);
      assert.equal(isWater(gx, gz), false, `retreat flush drop at (${gx},${gz}) must be strictly dry`);
    }
  }
});

test('23. Diagonal corner-squeeze containment (walls & water diamond cages), mid-splitter wall jump guard, and lossless hostile/boundary hydrate() ID round-trips', () => {
  // Subtest A: Sealed diagonal wall corner, non-45° slide corner, 4-wall diamond cage, and 4-water diamond moat
  {
    const cases: Array<{
      name: string;
      isSolid: (gx: number, gz: number) => boolean;
      isWater: (gx: number, gz: number) => boolean;
      targetLx: number;
      targetLz: number;
      sealedCage: boolean;
      isEscaped: (gx: number, gz: number) => boolean;
    }> = [
      {
        name: 'DiagonalWallCorner_(0,-1)&(-1,0)_45Deg',
        isSolid: (gx, gz) => (gx === 0 && gz === -1) || (gx === -1 && gz === 0),
        isWater: () => false,
        targetLx: -2.5 * DOG_TILE_SIZE,
        targetLz: -2.5 * DOG_TILE_SIZE,
        sealedCage: false,
        isEscaped: (gx, gz) => gx === -1 && gz === -1,
      },
      {
        name: 'DiagonalWallCorner_(1,0)&(0,1)_45Deg',
        isSolid: (gx, gz) => (gx === 1 && gz === 0) || (gx === 0 && gz === 1),
        isWater: () => false,
        targetLx: 2 * DOG_TILE_SIZE,
        targetLz: 2 * DOG_TILE_SIZE,
        sealedCage: false,
        isEscaped: (gx, gz) => gx === 1 && gz === 1,
      },
      {
        name: 'Non45SlideCorner_(0,-1)&(-1,0)',
        isSolid: (gx, gz) => (gx === 0 && gz === -1) || (gx === -1 && gz === 0),
        isWater: () => false,
        targetLx: -2.5 * DOG_TILE_SIZE,
        targetLz: -1.9 * DOG_TILE_SIZE,
        sealedCage: false,
        isEscaped: (gx, gz) => gx === -1 && gz === -1,
      },
      {
        name: 'Sealed4WallDiamondCage',
        isSolid: (gx, gz) =>
          (gx === 0 && gz === -1) ||
          (gx === 0 && gz === 1) ||
          (gx === -1 && gz === 0) ||
          (gx === 1 && gz === 0),
        isWater: () => false,
        targetLx: -2 * DOG_TILE_SIZE,
        targetLz: -2 * DOG_TILE_SIZE,
        sealedCage: true,
        isEscaped: (gx, gz) => gx !== 0 || gz !== 0,
      },
      {
        name: 'Sealed4WaterDiamondMoat',
        isSolid: () => false,
        isWater: (gx, gz) =>
          (gx === 0 && gz === -1) ||
          (gx === 0 && gz === 1) ||
          (gx === -1 && gz === 0) ||
          (gx === 1 && gz === 0),
        targetLx: 2 * DOG_TILE_SIZE,
        targetLz: 2 * DOG_TILE_SIZE,
        sealedCage: true,
        isEscaped: (gx, gz) => gx !== 0 || gz !== 0,
      },
    ];

    for (const c of cases) {
      const sys = new CapytorioSausageDogSystem();
      sys.hydrate({
        kennels: [],
        dogs: [
          {
            id: 601,
            kennelId: 0,
            prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
            tier: 'small',
            state: 'raiding',
            lx: 0,
            ly: 0,
            lz: 0,
            yaw: 0,
            gaitPhase: 0,
            naturalSegments: 1,
            maxSegments: 24,
            bodySegments: 7,
            segmentHp: 35,
            damageAccum: 0,
            stolenItems: Array.from({ length: 6 }, () => 'iron_plate'),
            spineCoords: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          },
        ],
        activityScore: 50,
        evolutionFactor: 0.1,
        peacefulMode: false,
      });

      const prevNodeGx = new Int32Array(16);
      const prevNodeGz = new Int32Array(16);
      for (let tick = 0; tick < 60; tick++) {
        sys.step(
          0.05,
          createBaseStepContext({
            heroLx: c.targetLx,
            heroLz: c.targetLz,
            findNearbyBeltOrItemTarget: () => ({
              lx: c.targetLx,
              lz: c.targetLz,
              gx: Math.round(c.targetLx / DOG_TILE_SIZE),
              gz: Math.round(c.targetLz / DOG_TILE_SIZE),
              kind: 'belt',
            }),
            isTileSolidForDogs: c.isSolid,
            isTileWater: c.isWater,
          })
        );
        const dog = sys.getActiveDogs()[0];
        const spine = sys.getDogSpineViews(dog.id)!;
        for (let i = 0; i < spine.nodeCount; i++) {
          assert.ok(Number.isFinite(spine.x[i]) && Number.isFinite(spine.z[i]));
          const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
          const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
          assert.equal(c.isSolid(gx, gz), false, `${c.name} tick ${tick} node[${i}] hit solid (${gx},${gz})`);
          assert.equal(c.isWater(gx, gz), false, `${c.name} tick ${tick} node[${i}] hit water (${gx},${gz})`);
          if (c.sealedCage) {
            assert.equal(
              c.isEscaped(gx, gz),
              false,
              `${c.name} tick ${tick} node[${i}] squeezed diagonally through corner to (${gx},${gz})`
            );
          } else {
            // Never allow a direct diagonal corner-squeeze transition across the blocked corner tiles
            const squeezedDiag =
              prevNodeGx[i] === 0 && prevNodeGz[i] === 0 && c.isEscaped(gx, gz);
            assert.equal(
              squeezedDiag,
              false,
              `${c.name} tick ${tick} node[${i}] squeezed diagonally from (0,0) to (${gx},${gz})`
            );
          }
          prevNodeGx[i] = gx;
          prevNodeGz[i] = gz;
        }
      }
    }

    // Underground emergence into 3-sided open-corner pocket: walls at (3,0), (2,-1), (2,1) with diagonal target (3,-1)
    {
      const sys = new CapytorioSausageDogSystem();
      const isSolid = (gx: number, gz: number) =>
        (gx === 3 && gz === 0) || (gx === 2 && gz === -1) || (gx === 2 && gz === 1);
      const targetLx = 3 * DOG_TILE_SIZE;
      const targetLz = -1 * DOG_TILE_SIZE;
      sys.hydrate({
        kennels: [],
        dogs: [
          {
            id: 603,
            kennelId: 0,
            prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
            tier: 'small',
            state: 'underground',
            lx: 4.5,
            ly: -0.9,
            lz: 0,
            yaw: Math.PI * 0.5,
            gaitPhase: 0,
            naturalSegments: 1,
            maxSegments: 24,
            bodySegments: 11,
            segmentHp: 35,
            damageAccum: 0,
            stolenItems: Array.from({ length: 10 }, () => 'iron_plate'),
            undergroundTransit: {
              entryMachineId: 920,
              exitMachineId: 921,
              entryGx: 0,
              entryGz: 0,
              exitGx: 2,
              exitGz: 0,
              dir: 1,
              variantItemId: 'underground_belt',
              speedMetersPerSec: 4.125,
              progressMeters: 4.5,
              totalSpanMeters: 5.0,
            },
          },
        ],
        activityScore: 50,
        evolutionFactor: 0.1,
        peacefulMode: false,
      });

      const prevPocketGx = new Int32Array(16).fill(2);
      const prevPocketGz = new Int32Array(16).fill(0);
      for (let tick = 0; tick < 140; tick++) {
        sys.step(
          0.05,
          createBaseStepContext({
            heroLx: targetLx,
            heroLz: targetLz,
            findNearbyBeltOrItemTarget: () => ({
              lx: targetLx,
              lz: targetLz,
              gx: 3,
              gz: -1,
              kind: 'belt',
            }),
            isTileSolidForDogs: isSolid,
            isTileWater: () => false,
            isTunnelMachineAlive: () => true,
          })
        );
        const dog = sys.getActiveDogs()[0];
        const spine = sys.getDogSpineViews(dog.id)!;
        for (let i = 0; i < spine.nodeCount; i++) {
          assert.ok(Number.isFinite(spine.x[i]) && Number.isFinite(spine.z[i]));
          if (spine.y[i] <= -0.35) continue;
          const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
          const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
          assert.equal(
            isSolid(gx, gz),
            false,
            `3-sided open-corner pocket tick ${tick} node[${i}] hit solid (${gx},${gz})`
          );
          const squeezedCorner =
            prevPocketGx[i] === 2 &&
            prevPocketGz[i] === 0 &&
            gx === 3 &&
            (gz === -1 || gz === 1);
          assert.equal(
            squeezedCorner,
            false,
            `3-sided open-corner pocket tick ${tick} node[${i}] squeezed diagonally past corner from (2,0) to (${gx},${gz})`
          );
          prevPocketGx[i] = gx;
          prevPocketGz[i] = gz;
        }
      }
      assert.equal(sys.getActiveDogs()[0].state, 'raiding');
    }

    // Underground demolish ejection (initializeCoiledDrySpine) inside sealed 4-wall diamond cage at (0,0)
    {
      const sys = new CapytorioSausageDogSystem();
      const isSolid = (gx: number, gz: number) =>
        (gx === 0 && gz === -1) ||
        (gx === 0 && gz === 1) ||
        (gx === -1 && gz === 0) ||
        (gx === 1 && gz === 0);
      sys.hydrate({
        kennels: [],
        dogs: [
          {
            id: 604,
            kennelId: 0,
            prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
            tier: 'small',
            state: 'underground',
            lx: 0,
            ly: -0.9,
            lz: 0,
            yaw: Math.PI * 0.25,
            gaitPhase: 0,
            naturalSegments: 1,
            maxSegments: 24,
            bodySegments: 11,
            segmentHp: 35,
            damageAccum: 0,
            stolenItems: Array.from({ length: 10 }, () => 'iron_plate'),
            undergroundTransit: {
              entryMachineId: 930,
              exitMachineId: 931,
              entryGx: 0,
              entryGz: 0,
              exitGx: 2,
              exitGz: 0,
              dir: 1,
              variantItemId: 'underground_belt',
              speedMetersPerSec: 4.125,
              progressMeters: 1.0,
              totalSpanMeters: 5.0,
            },
          },
        ],
        activityScore: 50,
        evolutionFactor: 0.1,
        peacefulMode: false,
      });

      sys.step(
        0.05,
        createBaseStepContext({
          isTileSolidForDogs: isSolid,
          isTileWater: () => false,
          isTunnelMachineAlive: () => false, // Demolish mid-transit -> initializeCoiledDrySpine
        })
      );
      const dog = sys.getActiveDogs()[0];
      assert.equal(dog.state, 'raiding');
      const spine = sys.getDogSpineViews(dog.id)!;
      for (let i = 0; i < spine.nodeCount; i++) {
        const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
        const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
        assert.ok(gx === 0 && gz === 0, `diamond-cage coil node[${i}] escaped to (${gx},${gz})`);
      }
    }
  }

  // Subtest B: Mid-splitter 1-tile wall placed at (1, 0) with large dt = 0.25 -> holds near side & exits splitter cleanly
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 602,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 0,
          ly: 0,
          lz: 0,
          yaw: Math.PI * 0.5,
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 4,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: ['iron_plate', 'iron_plate', 'iron_plate'],
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    let wallPlaced = false;
    const isSolid = (gx: number, gz: number) => wallPlaced && gx === 1 && gz === 0;
    const ctx = createBaseStepContext({
      heroLx: 5 * DOG_TILE_SIZE,
      heroLz: 0,
      isTileSolidForDogs: isSolid,
      isTileWater: () => false,
      getBeltTileInfo: (gx, gz) =>
        gx === 0 && gz === 0
          ? {
              gx: 0,
              gz: 0,
              machineId: 901,
              kind: 'splitter',
              dir: 1 as CapytorioDirection,
              hasItem: false,
              beltSpeedMetersPerSec: 4.125,
            }
          : null,
      resolveSplitterOutputTile: (id) =>
        id === 901 ? { gx: 1, gz: 0, dir: 1 as CapytorioDirection } : null,
    });

    // Enter splitter on tick 0 before wall is placed
    sys.step(0.05, ctx);
    const dog = sys.getActiveDogs()[0];
    assert.equal(dog.state, 'splitter', 'dog must enter splitter state before wall placement');

    // Place solid 1-tile wall at (1, 0) mid-transit and step with large dt = 0.25
    wallPlaced = true;
    sys.step(0.25, ctx);
    assert.equal(dog.state, 'raiding', 'blocked mid-splitter transit must cleanly exit splitter state');
    const spine = sys.getDogSpineViews(dog.id)!;
    for (let i = 0; i < spine.nodeCount; i++) {
      const gx = Math.round(spine.x[i] / DOG_TILE_SIZE);
      const gz = Math.round(spine.z[i] / DOG_TILE_SIZE);
      assert.equal(isSolid(gx, gz), false, `mid-splitter node[${i}] must not enter wall (${gx},${gz})`);
      assert.ok(gx <= 0, `mid-splitter node[${i}] must hold near side (gx<=0), got (${gx},${gz})`);
    }
  }

  // Subtest C: Hostile 1e30 / MAX_SAFE_INTEGER compaction AND boundary 1_000_000_000 lossless serialize()->hydrate() round-trip
  {
    // 1) Hostile 1e30 & MAX_SAFE_INTEGER mixed with normal ID 1 (out of order) + spawnTestRaid + Kennel discovery + re-hydrate
    const sysHostile = new CapytorioSausageDogSystem();
    sysHostile.hydrate({
      kennels: [
        {
          id: 1e30,
          gx: 100,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [1e30, Number.MAX_SAFE_INTEGER],
          sleeping: false,
        },
        {
          id: Number.MAX_SAFE_INTEGER,
          gx: 112,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [],
          sleeping: false,
        },
        {
          id: 1,
          gx: 124,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [1],
          sleeping: false,
        },
      ],
      dogs: [
        {
          id: 1e30,
          kennelId: 1e30,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 10,
          ly: 0,
          lz: 0,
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
          id: Number.MAX_SAFE_INTEGER,
          kennelId: 1e30,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 15,
          ly: 0,
          lz: 0,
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
          id: 1,
          kennelId: 1,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 20,
          ly: 0,
          lz: 0,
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
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
      nextDogId: 1e30,
      nextKennelId: 1e30,
    });

    assert.equal(sysHostile.getKennels().length, 3, 'compaction must preserve all 3 distinct kennels');
    assert.equal(sysHostile.getActiveDogs().length, 3, 'compaction must preserve all 3 distinct dogs');
    // Verify remapped kennelId / activeDogIds stay linked
    const compactedKennel0 = sysHostile.getKennels()[0];
    assert.equal(compactedKennel0.activeDogIds.length, 2, 'compacted kennel activeDogIds must remap both hostile dogs');
    for (const activeId of compactedKennel0.activeDogIds) {
      const linkedDog = sysHostile.getActiveDogs().find((d) => d.id === activeId);
      assert.ok(linkedDog, `remapped activeDogId ${activeId} must resolve to hydrated dog`);
      assert.equal(linkedDog.kennelId, compactedKennel0.id, 'remapped dog.kennelId must match compacted kennel.id');
    }

    // Spawn 3 raid dogs + discover extra kennels, then serialize -> hydrate and confirm 100% retention
    const raidSpawned = sysHostile.spawnTestRaid(0, 0, {
      isTileWater: () => false,
      isTileSolidForDogs: () => false,
    });
    assert.equal(raidSpawned, 3);
    const discovered = sysHostile.discoverKennelsAround(0, 0, () => false);
    assert.ok(discovered > 0, 'post-1e30 discoverKennelsAround must discover new kennels');
    const beforeSer = sysHostile.serialize();
    const sysReloaded = new CapytorioSausageDogSystem();
    sysReloaded.hydrate(beforeSer);
    assert.equal(
      sysReloaded.getActiveDogs().length,
      beforeSer.dogs.length,
      'post-1e30 spawn serialize()->hydrate() must retain 100% of dogs'
    );
    assert.equal(
      sysReloaded.getKennels().length,
      beforeSer.kennels.length,
      'post-1e30 discovery serialize()->hydrate() must retain 100% of kennels'
    );
    assert.equal(
      new Set(sysReloaded.getActiveDogs().map((d) => d.id)).size,
      sysReloaded.getActiveDogs().length,
      'reloaded dog IDs must be strictly unique'
    );
    assert.equal(
      new Set(sysReloaded.getKennels().map((k) => k.id)).size,
      sysReloaded.getKennels().length,
      'reloaded kennel IDs must be strictly unique'
    );

    // 2) Valid boundary nextDogId: 1_000_000_000 -> spawnTestRaid -> serialize() -> hydrate() retains exact IDs
    const sysBoundary = new CapytorioSausageDogSystem();
    sysBoundary.hydrate({
      kennels: [],
      dogs: [],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
      nextDogId: 1_000_000_000,
      nextKennelId: 1_000_000_000,
    });
    assert.equal(
      sysBoundary.spawnTestRaid(0, 0, { isTileWater: () => false, isTileSolidForDogs: () => false }),
      3
    );
    const boundaryBefore = sysBoundary.getActiveDogs().map((d) => d.id);
    assert.deepEqual(boundaryBefore, [1_000_000_000, 1_000_000_001, 1_000_000_002]);
    const sysBoundaryReload = new CapytorioSausageDogSystem();
    sysBoundaryReload.hydrate(sysBoundary.serialize());
    const boundaryAfter = sysBoundaryReload.getActiveDogs().map((d) => d.id);
    assert.deepEqual(
      boundaryAfter,
      [1_000_000_000, 1_000_000_001, 1_000_000_002],
      'boundary nextDogId=1_000_000_000 spawns must round-trip 100% lossless with exact IDs'
    );

    // 3) Ceiling nextDogId: 2_000_000_000 -> spawnTestRaid -> serialize() -> hydrate() retains all 3 dogs with unique IDs
    //    and a follow-up spawnTestRaid + serialize() -> hydrate() retains all 6 dogs with unique IDs
    const sysCeiling = new CapytorioSausageDogSystem();
    sysCeiling.hydrate({
      kennels: [],
      dogs: [],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
      nextDogId: 2_000_000_000,
    });
    assert.equal(
      sysCeiling.spawnTestRaid(0, 0, { isTileWater: () => false, isTileSolidForDogs: () => false }),
      3
    );
    assert.deepEqual(
      sysCeiling.getActiveDogs().map((d) => d.id),
      [2_000_000_000, 2_000_000_001, 2_000_000_002]
    );
    const sysCeilingReload = new CapytorioSausageDogSystem();
    sysCeilingReload.hydrate(sysCeiling.serialize());
    const ceilingAfterIds = sysCeilingReload.getActiveDogs().map((d) => d.id);
    assert.equal(ceilingAfterIds.length, 3, 'ceiling nextDogId spawns must retain 100% of dogs on re-hydrate');
    assert.equal(new Set(ceilingAfterIds).size, 3, 'ceiling re-hydrated dog IDs must be strictly unique');

    assert.equal(
      sysCeilingReload.spawnTestRaid(5, 5, { isTileWater: () => false, isTileSolidForDogs: () => false }),
      3
    );
    const sysCeilingReload2 = new CapytorioSausageDogSystem();
    sysCeilingReload2.hydrate(sysCeilingReload.serialize());
    const ceilingAfterIds2 = sysCeilingReload2.getActiveDogs().map((d) => d.id);
    assert.equal(ceilingAfterIds2.length, 6, 'second ceiling cycle must retain 100% of dogs (6/6)');
    assert.equal(new Set(ceilingAfterIds2).size, 6, 'second ceiling cycle dog IDs must be strictly unique');
  }
});

test('24. Hostile non-positive/sub-1 hydrate() IDs (-5, 0, 0.5) never hijack valid id: 1 or forge activeDogIds/kennelId', () => {
  // Subtest A: Exact non-positive/sub-1 hijack & activeDogIds/kennelId forgery reproduction
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [
        {
          id: 2,
          gx: 100,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [1],
          sleeping: false,
        },
        {
          id: 3,
          gx: 130,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [-5, 0, 0.5],
          sleeping: false,
        },
        {
          id: -5,
          gx: 145,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [-5],
          sleeping: false,
        },
        {
          id: 0,
          gx: 160,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [0],
          sleeping: false,
        },
        {
          id: 0.5,
          gx: 175,
          gz: 0,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [0.5],
          sleeping: false,
        },
        {
          id: 1,
          gx: 190,
          gz: 12,
          factionId: 'capys_world-meadow',
          cooldownSec: 0,
          activeDogIds: [],
          sleeping: false,
        },
      ],
      dogs: [
        {
          id: -5,
          kennelId: -5,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 10,
          ly: 0,
          lz: 0,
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
          id: 0,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 20,
          ly: 0,
          lz: 0,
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
          id: 0.5,
          kennelId: 0.5,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 30,
          ly: 0,
          lz: 0,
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
          id: 1,
          kennelId: 2,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 50,
          ly: 0,
          lz: 0,
          yaw: 0,
          gaitPhase: 0,
          naturalSegments: 1,
          maxSegments: 24,
          bodySegments: 2,
          segmentHp: 35,
          damageAccum: 0,
          stolenItems: ['uranium_235'],
        },
      ],
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
      nextDogId: -5,
      nextKennelId: 0,
    });

    const kennels = sys.getKennels();
    const dogs = sys.getActiveDogs();
    assert.equal(kennels.length, 6, 'all 6 kennels must be preserved without hijack deletion');
    assert.equal(dogs.length, 4, 'all 4 dogs must be preserved without hijack deletion');
    assert.equal(new Set(kennels.map((k) => k.id)).size, 6, 'all hydrated kennel IDs must be strictly unique');
    assert.equal(new Set(dogs.map((d) => d.id)).size, 4, 'all hydrated dog IDs must be strictly unique');

    // Legitimate kennel id: 1 and dog id: 1 must be 100% preserved
    const validKennel1 = kennels.find((k) => k.id === 1);
    assert.ok(validKennel1, 'legitimate kennel id: 1 must be preserved');
    assert.equal(validKennel1.gx, 190);
    assert.equal(validKennel1.gz, 12);

    const validDog1 = dogs.find((d) => d.id === 1);
    assert.ok(validDog1, 'legitimate dog id: 1 must be preserved');
    assert.equal(validDog1.lx, 50);
    assert.equal(validDog1.kennelId, 2);
    assert.deepEqual(validDog1.stolenItems, ['uranium_235']);

    // Corrupt -5, 0, 0.5 kennels and dogs must receive unique compact IDs > 1 (never colliding with 1, 2, 3)
    const corruptKennels = kennels.filter((k) => k.gx === 145 || k.gx === 160 || k.gx === 175);
    assert.equal(corruptKennels.length, 3);
    for (const ck of corruptKennels) {
      assert.ok(ck.id > 3, `corrupt kennel at gx=${ck.gx} must receive unused compact ID > 3, got ${ck.id}`);
      assert.deepEqual(ck.activeDogIds, [], `corrupt kennel at gx=${ck.gx} must not forge activeDogIds`);
    }

    const corruptDogs = dogs.filter((d) => d.lx === 10 || d.lx === 20 || d.lx === 30);
    assert.equal(corruptDogs.length, 3);
    for (const cd of corruptDogs) {
      assert.ok(cd.id > 1, `corrupt dog at lx=${cd.lx} must receive unused compact ID > 1, got ${cd.id}`);
      assert.equal(cd.kennelId, 0, `corrupt dog.kennelId at lx=${cd.lx} must resolve to 0, never forging 1`);
    }

    // Kennel 2 preserves activeDogIds: [1]; Kennel 3 drops [-5, 0, 0.5] to []
    const kennel2 = kennels.find((k) => k.id === 2)!;
    const kennel3 = kennels.find((k) => k.id === 3)!;
    assert.deepEqual(kennel2.activeDogIds, [1], 'legitimate kennel 2 activeDogIds: [1] must be preserved');
    assert.deepEqual(kennel3.activeDogIds, [], 'kennel 3 corrupt activeDogIds [-5, 0, 0.5] must drop cleanly to []');

    // Full serialize() -> hydrate() round-trip must preserve 100% of entities and references
    const ser1 = sys.serialize();
    assert.ok((ser1.nextDogId ?? 0) > Math.max(...dogs.map((d) => d.id)));
    assert.ok((ser1.nextKennelId ?? 0) > Math.max(...kennels.map((k) => k.id)));

    const sys2 = new CapytorioSausageDogSystem();
    sys2.hydrate(ser1);
    const kennels2 = sys2.getKennels();
    const dogs2 = sys2.getActiveDogs();
    assert.equal(kennels2.length, 6, 'round-trip must preserve all 6 kennels');
    assert.equal(dogs2.length, 4, 'round-trip must preserve all 4 dogs');
    assert.deepEqual(
      kennels2.map((k) => ({ id: k.id, gx: k.gx, gz: k.gz, activeDogIds: k.activeDogIds })),
      kennels.map((k) => ({ id: k.id, gx: k.gx, gz: k.gz, activeDogIds: k.activeDogIds }))
    );
    assert.deepEqual(
      dogs2.map((d) => ({ id: d.id, lx: d.lx, kennelId: d.kennelId, stolenItems: d.stolenItems })),
      dogs.map((d) => ({ id: d.id, lx: d.lx, kennelId: d.kennelId, stolenItems: d.stolenItems }))
    );

    // Follow-up spawn must assign strictly unique IDs without colliding with hydrated entities
    const spawned = sys2.spawnTestRaid(0, 0, {
      isTileWater: () => false,
      isTileSolidForDogs: () => false,
    });
    assert.equal(spawned, 3);
    const allIds = sys2.getActiveDogs().map((d) => d.id);
    assert.equal(allIds.length, 7);
    assert.equal(new Set(allIds).size, 7, 'follow-up spawns after non-positive hydrate must remain strictly unique');
  }

  // Subtest B: Mixed hostile matrix (NaN, Infinity, -Infinity, null, string, -5, 0, 0.5, 1e30) + valid id: 1
  {
    const hostileIds: unknown[] = [NaN, Infinity, -Infinity, null, 'abc', -5, 0, 0.5, 1e30, 1];
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: hostileIds.map((rawId, idx) => ({
        id: rawId as number,
        gx: 100 + idx * 10,
        gz: 0,
        factionId: 'capys_world-meadow',
        cooldownSec: 0,
        activeDogIds: idx === 9 ? [1] : [rawId as number],
        sleeping: false,
      })),
      dogs: hostileIds.map((rawId, idx) => ({
        id: rawId as number,
        kennelId: rawId as number,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small' as const,
        state: 'raiding' as const,
        lx: (idx + 1) * 10,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: idx === 9 ? 2 : 1,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: idx === 9 ? ['uranium_235'] : [],
      })),
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    assert.equal(sys.getKennels().length, 10, 'full hostile matrix must retain all 10 kennels');
    assert.equal(sys.getActiveDogs().length, 10, 'full hostile matrix must retain all 10 dogs');
    assert.equal(new Set(sys.getKennels().map((k) => k.id)).size, 10);
    assert.equal(new Set(sys.getActiveDogs().map((d) => d.id)).size, 10);

    const k1 = sys.getKennels().find((k) => k.id === 1);
    const d1 = sys.getActiveDogs().find((d) => d.id === 1);
    assert.ok(k1 && k1.gx === 190, 'valid kennel id: 1 at gx=190 must survive full hostile matrix');
    assert.ok(d1 && d1.lx === 100 && d1.stolenItems[0] === 'uranium_235', 'valid dog id: 1 must survive full hostile matrix');

    // None of the non-positive/non-finite kennels (idx 0..7) may forge activeDogIds: [1]
    for (let idx = 0; idx < 8; idx++) {
      const k = sys.getKennels().find((entry) => entry.gx === 100 + idx * 10)!;
      assert.deepEqual(k.activeDogIds, [], `hostile kennel idx=${idx} must have empty activeDogIds`);
      const d = sys.getActiveDogs().find((entry) => entry.lx === (idx + 1) * 10)!;
      assert.equal(d.kennelId, 0, `hostile dog idx=${idx} must have kennelId === 0`);
    }
    // 1e30 pair (idx 8) must remain cross-linked via remap
    const kHuge = sys.getKennels().find((entry) => entry.gx === 180)!;
    const dHuge = sys.getActiveDogs().find((entry) => entry.lx === 90)!;
    assert.equal(dHuge.kennelId, kHuge.id);
    assert.deepEqual(kHuge.activeDogIds, [dHuge.id]);
  }
});

test('25. Fallen-orange scent attraction prioritizes findNearestOrangeSource (32-tile range) with clean undefined fallback', () => {
  // Subtest A: findNearestOrangeSource present -> attracts raiding dog East toward orange over West belt snack
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 901,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 0,
          ly: 0,
          lz: 0,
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
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    let seenMaxDist = 0;
    const seenOutRefs = new Set<object>();
    const ctx = createBaseStepContext({
      heroLx: -40,
      heroLz: 0,
      findNearestOrangeSource: (lx, lz, maxDistMeters, out) => {
        seenMaxDist = maxDistMeters;
        seenOutRefs.add(out);
        const orangeLx = 25; // East (+10 tiles, well inside 32-tile = 80m scent range)
        const orangeLz = 0;
        if (Math.hypot(orangeLx - lx, orangeLz - lz) <= maxDistMeters) {
          out.lx = orangeLx;
          out.lz = orangeLz;
          out.itemId = 'orange';
          return true;
        }
        return false;
      },
      findNearbyBeltOrItemTarget: () => ({ lx: -20, lz: 0, gx: -8, gz: 0, kind: 'belt' }),
    });

    for (let tick = 0; tick < 20; tick++) {
      sys.step(0.05, ctx);
    }

    const dog = sys.getActiveDogs()[0];
    assert.equal(seenMaxDist, 32 * DOG_TILE_SIZE, 'Orange scent range must be 32 tiles (80m)');
    assert.equal(seenOutRefs.size, 1, 'findNearestOrangeSource must reuse a single zero-alloc out scratch');
    assert.ok(dog.lx > 2.0, `Expected dog to move East toward orange scent, got lx=${dog.lx.toFixed(3)}`);
  }

  // Subtest B: findNearestOrangeSource undefined -> falls back cleanly to findNearbyBeltOrItemTarget (West)
  {
    const sys = new CapytorioSausageDogSystem();
    sys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 902,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'raiding',
          lx: 0,
          ly: 0,
          lz: 0,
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
      activityScore: 50,
      evolutionFactor: 0.1,
      peacefulMode: false,
    });

    const ctx = createBaseStepContext({
      heroLx: 40,
      heroLz: 0,
      findNearestOrangeSource: undefined,
      findNearbyBeltOrItemTarget: () => ({ lx: -20, lz: 0, gx: -8, gz: 0, kind: 'belt' }),
    });

    for (let tick = 0; tick < 20; tick++) {
      sys.step(0.05, ctx);
    }

    const dog = sys.getActiveDogs()[0];
    assert.ok(dog.lx < -2.0, `Expected dog without orange callback to move West toward belt snack, got lx=${dog.lx.toFixed(3)}`);
  }
});

test('26. PR #67 regression guard: Sausage Dog spine resolves solid walls/buildings and Capybara Hero 3D cylinder', () => {
  const dogSystem = new CapytorioSausageDogSystem();
  const engine = new CapytorioFactoryEngine(null, { sausageDogSystem: dogSystem });
  engine.freeBuildMode = true;

  // Subtest A: Solid stone_wall at gx=4, gz=0 (west face at x = 8.75m); dog head placed clipping at x = 8.65m
  assert.equal(engine.placeMachine('stone_wall', 4, 0, 0).ok, true);
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 951,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 8.65,
        ly: 0,
        lz: 0,
        yaw: Math.PI * 0.5,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 2,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // Hero stands on far east side of the wall so dog tries to approach wall
  engine.setHeroRuntimeState(20, 0, 0);
  for (let i = 0; i < 10; i++) {
    engine.step(0.05);
  }
  const wallDog = dogSystem.getActiveDogs()[0];
  assert.ok(wallDog);
  const wallMinX = 4 * DOG_TILE_SIZE - DOG_TILE_SIZE * 0.5; // 8.75m
  const wallMaxX = 4 * DOG_TILE_SIZE + DOG_TILE_SIZE * 0.5; // 11.25m
  const wallMinZ = -DOG_TILE_SIZE * 0.5; // -1.25m
  const wallMaxZ = DOG_TILE_SIZE * 0.5; // +1.25m
  const nearX = Math.max(wallMinX, Math.min(wallMaxX, wallDog.lx));
  const nearZ = Math.max(wallMinZ, Math.min(wallMaxZ, wallDog.lz));
  const wallClearance = Math.hypot(wallDog.lx - nearX, wallDog.lz - nearZ);
  assert.ok(
    wallClearance >= SAUSAGE_DOG_HEAD_RADIUS_M - 0.06,
    `Dog head must keep >= ${(SAUSAGE_DOG_HEAD_RADIUS_M - 0.06).toFixed(2)}m clearance from solid wall (got ${wallClearance.toFixed(3)}m at lx=${wallDog.lx.toFixed(3)}, lz=${wallDog.lz.toFixed(3)})`
  );
  const scratch = createCirclePushScratch();
  assert.equal(
    engine.resolveSolidMachinePush(wallDog.lx, wallDog.lz, SAUSAGE_DOG_HEAD_RADIUS_M - 0.02, scratch),
    false,
    'Resolved dog head must not penetrate solid stone_wall collider'
  );

  // Subtest B: Grounded stationary Capybara Hero at (25, 0, 25) vs overlapping Sausage Dog spine
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 952,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 25.3,
        ly: 0,
        lz: 25.0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 3,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'copper_plate'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });
  const heroDog = dogSystem.getActiveDogs()[0];
  const heroDogView = dogSystem.getDogSpineViews(heroDog.id)!;
  (heroDogView as { nodeCount: number }).nodeCount = computeSausageDogSpineNodeCount(2);
  for (let n = 0; n < heroDogView.nodeCount; n++) {
    heroDogView.x[n] = 25.2 + n * 0.1;
    heroDogView.z[n] = 25.0;
    heroDogView.y[n] = 0;
  }
  engine.setHeroRuntimeState(25.0, 25.0, 0);
  for (let i = 0; i < 5; i++) {
    engine.step(0.05);
  }
  const headHeroDist = Math.hypot(heroDogView.x[0] - 25.0, heroDogView.z[0] - 25.0);
  const bodyHeroDist = Math.hypot(heroDogView.x[1] - 25.0, heroDogView.z[1] - 25.0);
  assert.ok(
    headHeroDist >= HERO_COLLISION_RADIUS + SAUSAGE_DOG_HEAD_RADIUS_M - 0.05,
    `Dog head must stay outside grounded Hero 3D cylinder (got ${headHeroDist.toFixed(3)}m)`
  );
  assert.ok(
    bodyHeroDist >= HERO_COLLISION_RADIUS + SAUSAGE_DOG_BODY_RADIUS_M - 0.05,
    `Dog torso node must stay outside grounded Hero 3D cylinder (got ${bodyHeroDist.toFixed(3)}m)`
  );

  // Subtest C: Hero jumping high overhead (heroLy = 2.0m) does NOT push grounded dog
  for (let n = 0; n < heroDogView.nodeCount; n++) {
    heroDogView.x[n] = 25.0;
    heroDogView.z[n] = 25.0 + n * SAUSAGE_DOG_SEG_SPACING_M;
    heroDogView.y[n] = 0;
  }
  heroDog.lx = 25.0;
  heroDog.lz = 25.0;
  engine.setHeroRuntimeState(25.0, 25.0, 2.0);
  engine.step(0.05);
  assert.ok(
    Math.hypot(heroDogView.x[0] - 25.0, heroDogView.z[0] - 25.0) < 0.8,
    'Jumping hero overhead (heroLy=2.0m) must not collide horizontally with grounded dog'
  );
});

test('27. PR #70 renderer splits above-ground runs during underground belt submersion without bridging the tunnel gap', () => {
  const dogSystem = new CapytorioSausageDogSystem();
  const stolen: CapytorioItemId[] = Array.from({ length: 10 }, () => 'iron_plate');
  dogSystem.hydrate({
    kennels: [],
    dogs: [
      {
        id: 970,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'medium',
        state: 'underground',
        lx: 8.5,
        ly: 0,
        lz: 0,
        yaw: Math.PI * 0.5,
        gaitPhase: 0.4,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 11,
        segmentHp: 60,
        damageAccum: 0,
        stolenItems: stolen,
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.25,
    peacefulMode: false,
  });

  const dog = dogSystem.getActiveDogs()[0];
  const view = dogSystem.getDogSpineViews(dog.id)!;
  (view as { nodeCount: number }).nodeCount = 12;
  // Emerged head run: nodes 0..3 at x = 8.5, 7.4, 6.3, 5.2 (y = 0)
  // Submerged tunnel span: nodes 4..7 at x = 4.0, 3.0, 2.0, 1.0 (y = -0.9)
  // Entering tail run: nodes 8..11 at x = 0.0, -1.1, -2.2, -3.3 (y = 0)
  const xs = [8.5, 7.4, 6.3, 5.2, 4.0, 3.0, 2.0, 1.0, 0.0, -1.1, -2.2, -3.3];
  const ys = [0, 0, 0, 0, -0.9, -0.9, -0.9, -0.9, 0, 0, 0, 0];
  for (let i = 0; i < 12; i++) {
    view.x[i] = xs[i];
    view.y[i] = ys[i];
    view.z[i] = 0;
    view.yaw[i] = Math.PI * 0.5;
  }

  const renderer = new CapytorioSausageDogRenderer();
  const writer: CapytorioSharedItemPoolWriter = {
    pushItemInstance: () => {},
  };

  renderer.sync(dogSystem, writer, DOG_WORLD_ORIGIN_X, DOG_WORLD_ORIGIN_Z, 0.016, 1.0, true, 60);

  const pool = (
    renderer as unknown as {
      bodyPool: Array<{
        bodyMesh: THREE.Mesh;
        bodyPositions: Float32Array;
        bodyNormals: Float32Array;
      }>;
    }
  ).bodyPool;
  const visibleSlots = pool.filter((s) => s.bodyMesh.visible && s.bodyMesh.geometry.drawRange.count > 0);
  assert.equal(
    visibleSlots.length,
    2,
    `Split-submersion dog must render exactly 2 separate tube runs (emerged head + entering tail), got ${visibleSlots.length}`
  );

  // Verify ZERO drawn vertices span across the submerged tunnel gap (1.0m < localX < 4.0m)
  let gapVerts = 0;
  for (const slot of visibleSlots) {
    const idxAttr = slot.bodyMesh.geometry.getIndex()!;
    const drawCount = slot.bodyMesh.geometry.drawRange.count;
    const pos = slot.bodyPositions;
    for (let k = 0; k < drawCount; k++) {
      const vi = idxAttr.getX(k);
      const localX = pos[vi * 3] - DOG_WORLD_ORIGIN_X;
      if (localX > 1.0 && localX < 4.0) {
        gapVerts++;
      }
    }
  }
  assert.equal(
    gapVerts,
    0,
    `Renderer must emit 0 above-ground tube vertices inside the submerged tunnel gap (got ${gapVerts})`
  );

  // Verify zero buffer reallocation across repeated syncs
  const posRef0 = pool[0].bodyPositions;
  const normRef0 = pool[0].bodyNormals;
  renderer.sync(dogSystem, writer, DOG_WORLD_ORIGIN_X, DOG_WORLD_ORIGIN_Z, 0.016, 1.05, true, 60);
  assert.equal(pool[0].bodyPositions, posRef0);
  assert.equal(pool[0].bodyNormals, normRef0);

  renderer.dispose();
});




test('28. Distance LOD: far dogs step on a stride but keep moving and jamming belts; near dogs are identical with LOD on/off; hysteresis', () => {
  const makeDog = (id: number, lx: number, lz: number) => ({
    id,
    kennelId: 0,
    prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
    tier: 'small' as const,
    state: 'raiding' as const,
    lx,
    ly: 0,
    lz,
    yaw: 0,
    gaitPhase: 0,
    naturalSegments: 1,
    maxSegments: 24,
    bodySegments: 1,
    segmentHp: 35,
    damageAccum: 0,
    stolenItems: [],
  });
  const hydrateWith = (sys: CapytorioSausageDogSystem, dogs: ReturnType<typeof makeDog>[]) =>
    sys.hydrate({ kennels: [], dogs, activityScore: 0, evolutionFactor: 0, peacefulMode: false });

  // a) A far dog (80 tiles away) still closes distance toward the hero over time, and is counted as far.
  const farSys = new CapytorioSausageDogSystem();
  hydrateWith(farSys, [makeDog(1, 80 * DOG_TILE_SIZE, 0)]);
  const startDist = 80 * DOG_TILE_SIZE;
  for (let i = 0; i < 120; i++) farSys.step(1 / 60, createBaseStepContext());
  assert.equal(farSys.getFarLodDogCount(), 1);
  const farDog = farSys.getActiveDogs()[0];
  assert.ok(Number.isFinite(farDog.lx) && Number.isFinite(farDog.lz));
  const endDist = Math.hypot(farDog.lx, farDog.lz);
  assert.ok(endDist < startDist - 1, `far dog should keep advancing (start ${startDist}, end ${endDist})`);

  // Far-LOD movement over 2s should roughly match full-rate movement (same total dt, just batched).
  const fullSys = new CapytorioSausageDogSystem();
  fullSys.farLodEnabled = false;
  hydrateWith(fullSys, [makeDog(1, 80 * DOG_TILE_SIZE, 0)]);
  for (let i = 0; i < 120; i++) fullSys.step(1 / 60, createBaseStepContext());
  assert.equal(fullSys.getFarLodDogCount(), 0);
  const fullDist = Math.hypot(fullSys.getActiveDogs()[0].lx, fullSys.getActiveDogs()[0].lz);
  assert.ok(Math.abs(fullDist - endDist) < 1.5, `far LOD travel ${startDist - endDist} vs full ${startDist - fullDist}`);

  // b) A far dog standing on a belt keeps that belt jammed on EVERY frame, including skipped frames.
  const beltSys = new CapytorioSausageDogSystem();
  const beltGx = 100;
  hydrateWith(beltSys, [makeDog(2, beltGx * DOG_TILE_SIZE, 0)]);
  const beltInfo: CapytorioDogBeltTarget = {
    gx: beltGx,
    gz: 0,
    machineId: 501,
    kind: 'belt',
    dir: 1,
    hasItem: false,
    beltSpeedMetersPerSec: 0,
  };
  const beltCtx = createBaseStepContext({
    getBeltTileInfo: (gx, gz) => (gx === beltGx && gz === 0 ? beltInfo : null),
    findNearbyBeltOrItemTarget: () => ({ lx: beltGx * DOG_TILE_SIZE, lz: 0, gx: beltGx, gz: 0, kind: 'belt' }),
  });
  for (let i = 0; i < 8; i++) {
    beltSys.step(1 / 60, beltCtx);
    assert.equal(beltSys.getFarLodDogCount(), 1);
    assert.equal(beltSys.isBeltTileJammed(`${beltGx},0`), true, `belt must stay jammed on frame ${i}`);
  }

  // c) Near dogs (within the LOD radius) behave bit-identically with LOD on vs off.
  const nearOn = new CapytorioSausageDogSystem();
  const nearOff = new CapytorioSausageDogSystem();
  nearOff.farLodEnabled = false;
  const nearDogs = () => [makeDog(3, 10 * DOG_TILE_SIZE, 4 * DOG_TILE_SIZE), makeDog(4, -12 * DOG_TILE_SIZE, 3 * DOG_TILE_SIZE)];
  hydrateWith(nearOn, nearDogs());
  hydrateWith(nearOff, nearDogs());
  for (let i = 0; i < 90; i++) {
    nearOn.step(1 / 60, createBaseStepContext());
    nearOff.step(1 / 60, createBaseStepContext());
  }
  assert.equal(nearOn.getFarLodDogCount(), 0);
  const onDogs = nearOn.getActiveDogs();
  const offDogs = nearOff.getActiveDogs();
  assert.equal(onDogs.length, offDogs.length);
  for (let i = 0; i < onDogs.length; i++) {
    assert.equal(onDogs[i].lx, offDogs[i].lx);
    assert.equal(onDogs[i].lz, offDogs[i].lz);
    const sa = nearOn.getDogSpineViews(onDogs[i].id)!;
    const sb = nearOff.getDogSpineViews(offDogs[i].id)!;
    assert.equal(sa.nodeCount, sb.nodeCount);
    for (let n = 0; n < sa.nodeCount; n++) {
      assert.equal(sa.x[n], sb.x[n]);
      assert.equal(sa.z[n], sb.z[n]);
    }
  }

  // d) Hysteresis: 56 tiles is near when entering, still far after being far, and near again inside 52 tiles.
  const hysSys = new CapytorioSausageDogSystem();
  hydrateWith(hysSys, [makeDog(5, 56 * DOG_TILE_SIZE, 0)]);
  hysSys.step(1 / 60, createBaseStepContext());
  assert.equal(hysSys.getFarLodDogCount(), 0, '56 tiles is inside the 60-tile enter radius');
  const hysDog = hysSys.getActiveDogs()[0];
  hysDog.lx = 70 * DOG_TILE_SIZE;
  hysSys.step(1 / 60, createBaseStepContext());
  assert.equal(hysSys.getFarLodDogCount(), 1, '70 tiles enters the far band');
  hysDog.lx = 56 * DOG_TILE_SIZE;
  hysSys.step(1 / 60, createBaseStepContext());
  assert.equal(hysSys.getFarLodDogCount(), 1, '56 tiles stays far until inside the 52-tile exit radius');
  hysDog.lx = 45 * DOG_TILE_SIZE;
  hysSys.step(1 / 60, createBaseStepContext());
  assert.equal(hysSys.getFarLodDogCount(), 0, '45 tiles returns to full-rate stepping');

  // e) A far retreating dog that reaches its Kennel still despawns (and deposits items into Kennel chest) within one LOD stride.
  const arriveSys = new CapytorioSausageDogSystem();
  arriveSys.hydrate({
    kennels: [
      { id: 1, gx: 100, gz: 0, factionId: 'capys_world-meadow', cooldownSec: 0, activeDogIds: [9], sleeping: false },
    ],
    dogs: [
      {
        ...makeDog(9, kennelCenterLocal(100), kennelCenterLocal(0)),
        kennelId: 1,
        state: 'retreating' as const,
        stolenItems: ['iron_plate'],
      },
    ],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
  });
  const recovered: CapytorioItemId[] = [];
  const arriveCtx = createBaseStepContext({
    spawnProtectedRecoveryItem: (item) => {
      recovered.push(item);
      return true;
    },
  });
  for (let i = 0; i < 4 && arriveSys.getActiveDogs().length > 0; i++) arriveSys.step(1 / 60, arriveCtx);
  assert.equal(arriveSys.getActiveDogs().length, 0, 'far retreating dog must despawn within one stride');
  assert.deepEqual(recovered, [], 'kennel arrival deposits into Kennel chest rather than spilling on ground');
  assert.equal(arriveSys.getKennels()[0].storage?.iron_plate, 1);
});

test('29. Sausage Dog collision pass early-out preserves dog-vs-dog and kennel separation', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.farLodEnabled = false;
  sys.hydrate({
    kennels: [
      { id: 1, gx: 10, gz: 0, factionId: 'capys_world-meadow', cooldownSec: 0, activeDogIds: [1, 2], sleeping: false },
    ],
    dogs: [
      // Two overlapping dogs right next to each other + a third inside a kennel
      {
        id: 1,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0,
        ly: 0,
        lz: 0,
        yaw: 0,
        naturalSegments: 2,
        bodySegments: 4,
        maxSegments: 8,
        stolenItems: ['iron_plate', 'iron_plate'],
        segmentHp: 35,
        damageAccum: 0,
        gaitPhase: 0,
      },
      {
        id: 2,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0.1,
        ly: 0,
        lz: 0.05,
        yaw: Math.PI,
        naturalSegments: 2,
        bodySegments: 4,
        maxSegments: 8,
        stolenItems: ['copper_plate', 'copper_plate'],
        segmentHp: 35,
        damageAccum: 0,
        gaitPhase: 0,
      },
      {
        id: 3,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: kennelCenterLocal(10),
        ly: 0,
        lz: kennelCenterLocal(0),
        yaw: 0,
        naturalSegments: 2,
        bodySegments: 2,
        maxSegments: 8,
        stolenItems: [],
        segmentHp: 35,
        damageAccum: 0,
        gaitPhase: 0,
      },
    ],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
  });

  const ctx = createBaseStepContext();
  for (let i = 0; i < 6; i++) {
    sys.step(1 / 60, ctx);
  }
  const dogs = sys.getActiveDogs();
  const d1 = dogs.find((d) => d.id === 1)!;
  const d2 = dogs.find((d) => d.id === 2)!;
  const d3 = dogs.find((d) => d.id === 3)!;
  const pairDist = Math.hypot(d1.lx - d2.lx, d1.lz - d2.lz);
  assert.ok(pairDist > 0.7, `Overlapping dogs must separate cleanly, got ${pairDist.toFixed(3)}m`);
  const kennelDist = Math.hypot(d3.lx - kennelCenterLocal(10), d3.lz - kennelCenterLocal(0));
  assert.ok(kennelDist > 2.5, `Dog spawned inside kennel must be pushed outside kennel OBB, got ${kennelDist.toFixed(3)}m`);
  sys.dispose();
});

test('CapytorioDogPhysicsKernel: exact PBD spine parity with QuadrupedGaitSolver, dog-vs-dog separation & bridge hygiene', () => {
  const nodeCount = 8;
  const dt = 1 / 60;
  const maxBendRad = 1.08;
  const compliance = 0.22;

  // Build identical initial curved spine for synchronous reference vs flat SoA worker kernel
  const refX = new Float32Array(nodeCount);
  const refY = new Float32Array(nodeCount);
  const refZ = new Float32Array(nodeCount);
  const refYaw = new Float32Array(nodeCount);
  const refSup = new Float32Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    refX[i] = i === 0 ? 1.2 : -i * 0.95;
    refY[i] = i < 2 ? 0.35 : 0;
    refZ[i] = Math.sin(i * 0.45) * 0.6;
    refYaw[i] = 0.25;
    refSup[i] = i === 1 ? 0.2 : 0;
  }

  const buf = createDogPhysicsBuffer();
  buf[DOG_PHYS_HDR_COUNT] = 1;
  buf[DOG_PHYS_HDR_DT] = dt;
  buf[DOG_PHYS_HDR_FLAGS] = 0;
  const rec0 = dogPhysicsRecordOffset(0);
  buf[rec0 + DOG_PHYS_REC_DOG_ID] = 10;
  buf[rec0 + DOG_PHYS_REC_SLOT] = 0;
  buf[rec0 + DOG_PHYS_REC_NODE_COUNT] = nodeCount;
  buf[rec0 + DOG_PHYS_REC_FLAGS] = DOG_PHYS_FLAG_RUN_SPINE;
  buf[rec0 + DOG_PHYS_REC_STEP_DT] = dt;
  buf[rec0 + DOG_PHYS_REC_MAX_BEND_RAD] = maxBendRad;
  buf[rec0 + DOG_PHYS_REC_ELASTIC_COMPLIANCE] = compliance;
  for (let i = 0; i < nodeCount; i++) {
    buf[rec0 + DOG_PHYS_REC_X_OFF + i] = refX[i];
    buf[rec0 + DOG_PHYS_REC_Y_OFF + i] = refY[i];
    buf[rec0 + DOG_PHYS_REC_Z_OFF + i] = refZ[i];
    buf[rec0 + DOG_PHYS_REC_YAW_OFF + i] = refYaw[i];
    buf[rec0 + DOG_PHYS_REC_SUPPORT_Y_OFF + i] = refSup[i];
  }

  // Run synchronous reference
  solveBidirectionalSpinePass(
    refX,
    refZ,
    refYaw,
    nodeCount,
    false,
    SANE_SEGMENT_SPACING,
    SANE_HERO_LINK_DIST,
    SANE_CABOOSE_LINK_DIST,
    maxBendRad,
    true,
    compliance,
    DOG_PHYS_MIN_COMPRESSION_RATIO,
    DOG_PHYS_MAX_STRETCH_RATIO,
    DOG_PHYS_MAX_ANGLE_PULL_M
  );
  solveSpineVerticalCoupling(
    refX,
    refY,
    refZ,
    refSup,
    nodeCount,
    false,
    dt,
    SANE_SEGMENT_SPACING,
    SANE_HERO_LINK_DIST,
    SANE_CABOOSE_LINK_DIST
  );

  // Run worker kernel
  stepDogPhysicsBuffer(buf);
  assert.equal(buf[rec0 + DOG_PHYS_REC_OUT_MOVED], 1);
  for (let i = 0; i < nodeCount; i++) {
    assert.ok(
      Math.abs(buf[rec0 + DOG_PHYS_REC_X_OFF + i] - refX[i]) < 1e-5,
      `Spine X parity mismatch at node ${i}`
    );
    assert.ok(
      Math.abs(buf[rec0 + DOG_PHYS_REC_Y_OFF + i] - refY[i]) < 1e-5,
      `Spine Y parity mismatch at node ${i}`
    );
    assert.ok(
      Math.abs(buf[rec0 + DOG_PHYS_REC_Z_OFF + i] - refZ[i]) < 1e-5,
      `Spine Z parity mismatch at node ${i}`
    );
    assert.ok(
      Math.abs(buf[rec0 + DOG_PHYS_REC_YAW_OFF + i] - refYaw[i]) < 1e-5,
      `Spine yaw parity mismatch at node ${i}`
    );
  }

  // 2. Two overlapping dogs in the SoA buffer separate cleanly across 3 passes with zero NaNs
  const pairBuf = createDogPhysicsBuffer();
  pairBuf[DOG_PHYS_HDR_COUNT] = 2;
  pairBuf[DOG_PHYS_HDR_DT] = dt;
  pairBuf[DOG_PHYS_HDR_FLAGS] = DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP;

  for (let d = 0; d < 2; d++) {
    const rec = dogPhysicsRecordOffset(d);
    pairBuf[rec + DOG_PHYS_REC_DOG_ID] = d + 1;
    pairBuf[rec + DOG_PHYS_REC_SLOT] = d;
    pairBuf[rec + DOG_PHYS_REC_NODE_COUNT] = 4;
    pairBuf[rec + DOG_PHYS_REC_FLAGS] = 0;
    for (let n = 0; n < 4; n++) {
      pairBuf[rec + DOG_PHYS_REC_X_OFF + n] = d * 0.1 + n * 0.9;
      pairBuf[rec + DOG_PHYS_REC_Y_OFF + n] = 0;
      pairBuf[rec + DOG_PHYS_REC_Z_OFF + n] = d * 0.05;
      pairBuf[rec + DOG_PHYS_REC_YAW_OFF + n] = 0;
      pairBuf[rec + DOG_PHYS_REC_SUPPORT_Y_OFF + n] = 0;
    }
  }

  const sepCount = stepDogPhysicsBuffer(pairBuf);
  assert.ok(sepCount > 0, 'Overlapping dogs in worker kernel must generate pair separations');
  assert.equal(pairBuf[DOG_PHYS_HDR_OUT_PAIR_SEPS], sepCount);
  const r0 = dogPhysicsRecordOffset(0);
  const r1 = dogPhysicsRecordOffset(1);
  const headDist = Math.hypot(
    pairBuf[r0 + DOG_PHYS_REC_X_OFF] - pairBuf[r1 + DOG_PHYS_REC_X_OFF],
    pairBuf[r0 + DOG_PHYS_REC_Z_OFF] - pairBuf[r1 + DOG_PHYS_REC_Z_OFF]
  );
  assert.ok(Number.isFinite(headDist) && headDist >= 0.9, `Heads should separate cleanly, got ${headDist.toFixed(3)}m`);

  // 3. Bridge in non-Worker Node environment degrades cleanly without throwing or leaking timers
  const bridge = new CapytorioDogPhysicsBridge();
  assert.equal(bridge.isAvailable(), false);
  assert.equal(bridge.acquireWriteBuffer(), null);
  assert.equal(bridge.takeCompletedBuffer(), null);
  bridge.invalidateGeneration();
  bridge.dispose();
});

test('31. Gameplay option: capytorioMaxSausageDogLength sanitization, live cap enforcement, 63-segment growth & serialization', () => {
  // 1. Default & sanitization bounds (2..63, default 24)
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioMaxSausageDogLength, SAUSAGE_DOG_DEFAULT_MAX_LENGTH);
  assert.equal(sanitizeSausageDogMaxLength(undefined), 24);
  assert.equal(sanitizeSausageDogMaxLength(NaN), 24);
  assert.equal(sanitizeSausageDogMaxLength(-5), SAUSAGE_DOG_MIN_MAX_LENGTH);
  assert.equal(sanitizeSausageDogMaxLength(1), SAUSAGE_DOG_MIN_MAX_LENGTH);
  assert.equal(sanitizeSausageDogMaxLength(200), SAUSAGE_DOG_MAX_MAX_LENGTH);
  assert.equal(sanitizeSausageDogMaxLength(12.6), 13);

  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioMaxSausageDogLength: 8 })
      .capytorioMaxSausageDogLength,
    8
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioMaxSausageDogLength: 999 })
      .capytorioMaxSausageDogLength,
    63
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioMaxSausageDogLength: 0 })
      .capytorioMaxSausageDogLength,
    2
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioMaxSausageDogLength: Number.NaN })
      .capytorioMaxSausageDogLength,
    24
  );

  // 2. Setting maxDogLength = 4 caps newly spawned dogs to 4 segments (3 carried items)
  //    and immediately sends already-full active dogs retreating home without dropping items
  const sys = new CapytorioSausageDogSystem();
  sys.farLodEnabled = false;
  sys.setMaxDogLength(4);
  assert.equal(sys.getMaxDogLength(), 4);
  assert.equal(sys.getSnapshot().maxDogLength, 4);

  sys.hydrate({
    kennels: [
      { id: 1, gx: 100, gz: 0, factionId: 'capys_world-meadow', cooldownSec: 0, activeDogIds: [1], sleeping: false, storage: {} },
    ],
    dogs: [
      {
        id: 1,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0,
        ly: 0,
        lz: 0,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 24,
        bodySegments: 6,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'iron_plate', 'iron_plate', 'iron_plate'],
      },
    ],
    activityScore: 40,
    evolutionFactor: 0.1,
    peacefulMode: false,
    maxDogLength: 24,
  });

  // Lower limit live to 4 while dog 1 is carrying 5 items -> retreats home with all 5 items intact
  sys.setMaxDogLength(4);
  const dog1 = sys.getActiveDogs()[0];
  assert.equal(dog1.maxSegments, 6, 'maxSegments preserves room for already-carried items across save/reload');
  assert.equal(dog1.state, 'retreating', 'already-over-cap dog must retreat home immediately');
  assert.equal(dog1.stolenItems.length, 5, 'lowering max length must not delete already-carried items');

  // Newly spawned raid dog inherits maxDogLength = 4
  const spawned = sys.spawnTestRaid(10, 10, { isTileWater: () => false, isTileSolidForDogs: () => false });
  assert.ok(spawned >= 1);
  const newDog = sys.getActiveDogs().find((d) => d.id !== 1)!;
  assert.equal(newDog.maxSegments, 4);

  // Serialize/hydrate preserves maxDogLength, kennel chest storage, AND all 5 carried items on over-cap dog
  sys.depositItemIntoKennel(1, 'copper_plate', 17, false);
  const saved = sys.serialize();
  assert.equal(saved.maxDogLength, 4);
  assert.equal(saved.kennels[0].storage?.copper_plate, 17);

  const sys2 = new CapytorioSausageDogSystem();
  sys2.hydrate(saved);
  assert.equal(sys2.getMaxDogLength(), 4);
  assert.equal(sys2.getKennelStoredTotal(1), 17);
  const reloadedDog1 = sys2.getActiveDogs().find((d) => d.id === 1)!;
  assert.equal(reloadedDog1.stolenItems.length, 5, 'serialize/hydrate must preserve all 5 carried items after live cap reduction');
  assert.equal(reloadedDog1.state, 'retreating');
  assert.equal(sys2.takeSingleItemFromKennel(1, 'copper_plate', 2), 2);
  assert.equal(sys2.getKennelStoredTotal(1), 15);

  // 3. Max length 63 supports 62 carried items / 64 spine nodes without NaN or OOB
  sys2.setMaxDogLength(63);
  const megaItems: CapytorioItemId[] = [];
  for (let i = 0; i < 62; i++) megaItems.push('iron_plate');
  sys2.hydrate({
    kennels: [{ id: 1, gx: 100, gz: 0, factionId: 'capys_world-meadow', cooldownSec: 0, activeDogIds: [1], sleeping: false }],
    dogs: [
      {
        id: 1,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'behemoth',
        state: 'raiding',
        lx: 20,
        ly: 0,
        lz: 20,
        yaw: 0,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 63,
        bodySegments: 63,
        segmentHp: 110,
        damageAccum: 0,
        stolenItems: megaItems,
      },
    ],
    activityScore: 200,
    evolutionFactor: 1,
    peacefulMode: false,
    maxDogLength: 63,
  });
  sys2.farLodEnabled = false;
  for (let step = 0; step < 8; step++) {
    sys2.step(1 / 60, createBaseStepContext());
  }
  const megaView = sys2.getDogSpineViews(1)!;
  assert.equal(megaView.nodeCount, MAX_SPINE_NODES);
  for (let n = 0; n < megaView.nodeCount; n++) {
    assert.ok(Number.isFinite(megaView.x[n]) && Number.isFinite(megaView.z[n]), `node ${n} must be finite`);
  }
  sys.dispose();
  sys2.dispose();
});

test('32. Kennel doorway entry animation, Kennel chest deposit/withdraw/auto-pickup/inserters, proportional scaling, fuller spawn ramp, soft limit overfill & renderer full beacon', () => {
  // 1. Pure math: proportional scaling, fuller spawn ramp, and soft-limit stop
  assert.equal(computeKennelVisualScale(0), 1.0);
  const sHalf = computeKennelVisualScale(Math.floor(SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT * 0.5));
  const sFull = computeKennelVisualScale(SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT);
  const sOver = computeKennelVisualScale(SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT * 2);
  assert.ok(sHalf > 1.0 && sFull > sHalf && sOver > sFull && sOver <= 1.751);

  assert.equal(computeKennelMaxActiveDogs(1, 0), 1);
  assert.equal(computeKennelMaxActiveDogs(1, 60), 2);
  assert.equal(computeKennelMaxActiveDogs(1, 110), 3);
  assert.equal(computeKennelMaxActiveDogs(1, 175), 4);
  assert.equal(computeKennelMaxActiveDogs(1, SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT), 0);
  assert.equal(computeKennelMaxActiveDogs(3, SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT + 50), 0);
  assert.equal(isKennelChestFullByCount(SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT - 1), false);
  assert.equal(isKennelChestFullByCount(SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT), true);

  // 2. Full dog approaches kennel doorway, enters into the kennel (submerging head -> tail),
  //    disappears inside, and puts all carried items into the kennel chest
  const sys = new CapytorioSausageDogSystem();
  sys.farLodEnabled = false;
  const kGx = 100;
  const kGz = 0;
  const klx = kennelCenterLocal(kGx);
  const klz = kennelCenterLocal(kGz);
  sys.hydrate({
    kennels: [
      {
        id: 1,
        gx: kGx,
        gz: kGz,
        factionId: 'capys_world-meadow',
        cooldownSec: 0,
        activeDogIds: [1],
        sleeping: false,
        storage: {},
      },
    ],
    dogs: [
      {
        id: 1,
        kennelId: 1,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'retreating',
        lx: klx,
        ly: 0,
        lz: klz + 4.8, // Directly in front of the south kennel doorway
        yaw: Math.PI,
        gaitPhase: 0,
        naturalSegments: 1,
        maxSegments: 6,
        bodySegments: 6,
        segmentHp: 35,
        damageAccum: 0,
        stolenItems: ['iron_plate', 'iron_plate', 'copper_plate', 'coal', 'stone'],
      },
    ],
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  let sawEnteringState = false;
  let sawProgressiveSubmersion = false;
  let kennelChangedCount = 0;
  const spilledOnArrival: CapytorioItemId[] = [];
  const stepCtx = createBaseStepContext({
    heroLx: klx,
    heroLz: klz + 15,
    spawnProtectedRecoveryItem: (item) => {
      spilledOnArrival.push(item);
      return true;
    },
    onKennelItemsChanged: () => {
      kennelChangedCount++;
    },
  });

  const renderer = new CapytorioSausageDogRenderer();
  const writer: CapytorioSharedItemPoolWriter = {
    pushItemInstance: () => {},
  };

  for (let tick = 0; tick < 120 && sys.getActiveDogs().length > 0; tick++) {
    sys.step(0.05, stepCtx);
    renderer.sync(sys, writer, klx, klz, 0.05, tick * 0.05, true, 50);
    const active = sys.getActiveDogs();
    if (active.length === 1 && active[0].state === 'entering_kennel') {
      sawEnteringState = true;
      const view = sys.getDogSpineViews(1)!;
      if (view.y[0] <= -0.35 && view.y[view.nodeCount - 1] > -0.35) {
        sawProgressiveSubmersion = true;
      }
    }
  }

  assert.equal(sawEnteringState, true, 'returning dog must transition into entering_kennel state');
  assert.equal(
    sawProgressiveSubmersion,
    true,
    'head must disappear inside the kennel doorway before the tail finishes entering'
  );
  assert.equal(sys.getActiveDogs().length, 0, 'dog must disappear inside kennel upon completion');
  assert.deepEqual(spilledOnArrival, [], 'entering kennel must not spill carried items on ground');
  assert.equal(kennelChangedCount, 1, 'onKennelItemsChanged must fire on kennel chest deposit');
  assert.equal(sys.getKennelStoredTotal(1), 5);
  assert.equal(sys.getKennels()[0].storage?.iron_plate, 2);
  assert.equal(sys.getKennels()[0].storage?.copper_plate, 1);
  assert.equal(sys.getKennels()[0].storage?.coal, 1);
  assert.equal(sys.getKennels()[0].storage?.stone, 1);

  // 3. Fuller kennel spawns more dogs than an empty kennel until reaching soft limit,
  //    then stops spawning new dogs while returning dogs STILL overfill past soft limit (no hard cap!)
  const rampSys = new CapytorioSausageDogSystem();
  rampSys.farLodEnabled = false;
  rampSys.setMapGenConfig(1337, 1.0, 0, false);
  rampSys.hydrate({
    kennels: [
      {
        id: 1,
        gx: 100,
        gz: 0,
        factionId: 'capys_world-meadow',
        cooldownSec: 0,
        activeDogIds: [],
        sleeping: false,
        storage: { iron_plate: 160 }, // 80% full -> base 1 + 3 bonus = 4 dogs!
      },
    ],
    dogs: [],
    activityScore: 100,
    evolutionFactor: 0,
    peacefulMode: false,
  });
  const rampCtx = createBaseStepContext({
    heroLx: kennelCenterLocal(100),
    heroLz: kennelCenterLocal(0) + 12,
    factoryActivityScore: 100,
  });
  for (let i = 0; i < 6; i++) {
    rampSys.step(0.1, rampCtx);
  }
  assert.equal(
    rampSys.getKennels()[0].activeDogIds.length,
    4,
    '80%-full kennel at small tier must spawn 4 dogs (1 base + 3 fullness bonus)'
  );

  // Bring kennel to exact soft limit (200) while 1 retreating dog is still carrying 15 items
  rampSys.depositItemIntoKennel(1, 'iron_plate', 40, false);
  assert.equal(rampSys.getKennelStoredTotal(1), SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT);
  assert.equal(rampSys.isKennelFull(1), true);
  assert.equal(rampSys.getSnapshot().fullKennelCount, 1);

  // Returning dog enters full kennel and overfills it to 215 (NO hard limit!)
  const returningDog = rampSys.getActiveDogs()[0];
  for (let i = 0; i < 15; i++) returningDog.stolenItems.push('copper_plate');
  returningDog.bodySegments = 16;
  returningDog.state = 'retreating';
  returningDog.lx = kennelCenterLocal(100);
  returningDog.lz = kennelCenterLocal(0) + 6.5;

  // Despawn other active dogs cleanly by retreating empty, then step
  const otherDogs = rampSys.getActiveDogs().slice(1);
  for (const od of otherDogs) {
    od.state = 'retreating';
    od.lx = kennelCenterLocal(100);
    od.lz = kennelCenterLocal(0) + 6.5;
  }
  for (let i = 0; i < 200 && rampSys.getActiveDogs().length > 0; i++) {
    rampSys.step(0.05, rampCtx);
  }
  assert.equal(rampSys.getActiveDogs().length, 0);
  assert.equal(
    rampSys.getKennelStoredTotal(1),
    SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT + 15,
    'returning dog must overfill full kennel chest past soft limit with zero hard cap'
  );

  // Full kennel MUST NOT spawn any new dogs even with cooldown=0 and high activity
  rampSys.getKennels()[0].cooldownSec = 0;
  for (let i = 0; i < 10; i++) {
    rampSys.step(0.2, rampCtx);
  }
  assert.equal(rampSys.getActiveDogs().length, 0, 'full kennel must stop spawning dogs');
  assert.equal(rampSys.getSnapshot().fullKennelCount, 1);

  // Renderer displays pulsing full-kennel visual beacon (ring + stem + dot) and suppresses Zzz
  renderer.sync(rampSys, writer, kennelCenterLocal(100), kennelCenterLocal(0), 0.05, 1.5, true, 50);
  const fullRingMesh = renderer.root.getObjectByName('SausageDogKennelFullRings') as THREE.InstancedMesh;
  const fullStemMesh = renderer.root.getObjectByName('SausageDogKennelFullStems') as THREE.InstancedMesh;
  const fullDotMesh = renderer.root.getObjectByName('SausageDogKennelFullDots') as THREE.InstancedMesh;
  const zzzMesh = renderer.root.getObjectByName('SausageDogKennelZzz') as THREE.InstancedMesh;
  assert.equal(fullRingMesh.count, 1, 'full kennel must display pulsing golden ground ring');
  assert.equal(fullStemMesh.count, 1, 'full kennel must display floating exclamation stem');
  assert.equal(fullDotMesh.count, 1, 'full kennel must display floating exclamation dot');
  assert.equal(zzzMesh.count, 0, 'full kennel should display full beacon instead of sleepy Zzz');

  // Withdrawing items below soft limit clears full state and resumes spawning
  const withdrawn = rampSys.withdrawItemFromKennel(1, 'iron_plate', 200);
  assert.equal(withdrawn[0]?.count, 200);
  assert.equal(rampSys.getKennelStoredTotal(1), 15);
  assert.equal(rampSys.isKennelFull(1), false);
  rampSys.getKennels()[0].cooldownSec = 0;
  rampSys.step(0.1, rampCtx);
  assert.ok(rampSys.getActiveDogs().length >= 1, 'emptied kennel must resume spawning dogs');

  // 4. Full CapytorioFactoryEngine integration: inspectTileAt, manual withdraw/deposit,
  //    auto-pickup when walking up, and Inserter extraction from a wild Kennel chest
  const engine = new CapytorioFactoryEngine();
  const engDogs = new CapytorioSausageDogSystem();
  engDogs.farLodEnabled = false;
  engDogs.hydrate({
    kennels: [
      {
        id: 1,
        gx: 20,
        gz: 20,
        factionId: 'capys_world-meadow',
        cooldownSec: 100,
        activeDogIds: [],
        sleeping: true,
        storage: { iron_plate: 205, copper_plate: 10 },
      },
    ],
    dogs: [],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: true,
  });
  engine.attachSausageDogModule(engDogs);

  // Inspecting any tile of the 4x4 kennel exposes full kennelChest details
  const inspected = engine.inspectTileAt(21, 21);
  assert.equal(inspected.primaryKind, 'kennel');
  assert.ok(inspected.kennelChest);
  assert.equal(inspected.kennelChest!.storedTotal, 215);
  assert.equal(inspected.kennelChest!.softLimit, SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT);
  assert.equal(inspected.kennelChest!.isFull, true);
  assert.equal(inspected.kennelChest!.isOverfilled, true);
  assert.ok(inspected.kennelChest!.visualScale > 1.5);
  assert.equal(inspected.kennelChest!.items[0].item, 'iron_plate');
  assert.equal(inspected.kennelChest!.items[0].count, 205);

  // Manual withdraw of a single item type moves it to player pocket
  const pocketCopperBefore = engine.getPocketItemCount('copper_plate');
  const tookCopper = engine.takeKennelItemsToPocket(20, 20, 'copper_plate');
  assert.equal(tookCopper, 10);
  assert.equal(engine.getPocketItemCount('copper_plate'), pocketCopperBefore + 10);
  assert.equal(getKennelStoredItemTotal(engDogs.getKennels()[0].storage), 205);

  // Inserter pointing away from kennel (at (19, 21) facing West -> src=(20,21) kennel, dst=(18,21) wooden_chest)
  // extracts items directly from the kennel chest into the player chest!
  engine.freeBuildMode = true;
  engine.placeMachine('substation', 18, 19, 0);
  engine.placeMachine('solar_panel', 15, 19, 0);
  engine.placeMachine('wooden_chest', 18, 21, 0);
  engine.placeMachine('fast_inserter', 19, 21, 3); // dir 3 = West (-X): pulls from +X (20,21), drops to -X (18,21)
  engine.solarOutput01 = 1.0;
  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
  }
  const dstChest = engine.getMachineAt(18, 21)!;
  const extractedByInserter = dstChest.outputBuffer.iron_plate ?? 0;
  assert.ok(
    extractedByInserter >= 1,
    `Inserter adjacent to Kennel must pull items out of Kennel chest, got ${extractedByInserter}`
  );

  // Walking near kennel with includeChests=false does NOT auto-collect; with includeChests=true DOES auto-collect
  const remainingBeforeWalk = engDogs.getKennelStoredTotal(1);
  assert.ok(remainingBeforeWalk > 0);
  const noAuto = engine.collectFromNearbyChestsAndOutputs(
    kennelCenterLocal(20),
    kennelCenterLocal(20) + 6,
    3.8,
    false
  );
  assert.equal(noAuto, 0);
  assert.equal(engDogs.getKennelStoredTotal(1), remainingBeforeWalk);

  const autoCollected = engine.collectFromNearbyChestsAndOutputs(
    kennelCenterLocal(20),
    kennelCenterLocal(20) + 6,
    3.8,
    true
  );
  assert.equal(autoCollected, remainingBeforeWalk);
  assert.equal(engDogs.getKennelStoredTotal(1), 0);

  // Manual deposit into kennel respects soft limit
  const deposited = engine.depositPocketItemToKennel(20, 20, 'iron_plate', 50);
  assert.equal(deposited, 50);
  assert.equal(engDogs.getKennelStoredTotal(1), 50);

  renderer.dispose();
  sys.dispose();
  rampSys.dispose();
  engDogs.dispose();
});

test('33. Intelligent A* pathing around 3x3 buildings without pacing & unreachable walled-off target blacklisting', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.farLodEnabled = false;
  sys.workerPhysicsEnabled = false;

  // Scenario A: 3x3 solid building between dog at (0,0) and belt at (8,0) -> dog routes cleanly around and steals item
  const engine = new CapytorioFactoryEngine(null, { sausageDogSystem: sys });
  engine.freeBuildMode = true;
  for (let gz = -4; gz <= 4; gz++) {
    for (let gx = -2; gx <= 12; gx++) {
      engine.harvestTreeAt(gx, gz);
    }
  }
  // Place 3x3 assembling_machine_1 centered on (4, 0) (tiles 3..5, -1..1)
  assert.equal(engine.placeMachine('assembling_machine_1', 3, -1, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 8, 0, 1).ok, true);
  const targetBelt = engine.getMachineAt(8, 0)!;
  targetBelt.beltItems.push({ item: 'iron_plate', lane: 0, progress: 0.5 });

  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 3301,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 0,
        ly: 0,
        lz: 0,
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

  // Step up to 8 seconds (160 ticks @ 0.05s); dog should route cleanly around the 3x3 assembler and eat the plate
  for (let t = 0; t < 160; t++) {
    engine.step(0.05);
    if (sys.getActiveDogs()[0].stolenItems.length > 0) break;
  }
  assert.ok(
    sys.getActiveDogs()[0].stolenItems.length >= 1,
    `Dog should route cleanly around 3x3 assembler via A* and eat target belt item (final pos: ${sys.getActiveDogs()[0].lx.toFixed(1)}, ${sys.getActiveDogs()[0].lz.toFixed(1)})`
  );

  // Scenario B: Nearest belt at (6, 0) is completely sealed inside a stone_wall box;
  // alternate reachable belt sits at (-6, 0). Dog must blacklist the walled-off belt and eat the reachable belt!
  const sysB = new CapytorioSausageDogSystem();
  sysB.farLodEnabled = false;
  sysB.workerPhysicsEnabled = false;
  const engineB = new CapytorioFactoryEngine(null, { sausageDogSystem: sysB });
  engineB.freeBuildMode = true;
  for (let gz = -5; gz <= 5; gz++) {
    for (let gx = -9; gx <= 10; gx++) {
      engineB.harvestTreeAt(gx, gz);
    }
  }
  // Wall box around (6, 0): perimeter gx in [4..8], gz in [-2..2]
  for (let gx = 4; gx <= 8; gx++) {
    engineB.placeMachine('stone_wall', gx, -2, 0);
    engineB.placeMachine('stone_wall', gx, 2, 0);
  }
  for (let gz = -1; gz <= 1; gz++) {
    engineB.placeMachine('stone_wall', 4, gz, 0);
    engineB.placeMachine('stone_wall', 8, gz, 0);
  }
  assert.equal(engineB.placeMachine('transport_belt', 6, 0, 1).ok, true);
  engineB.getMachineAt(6, 0)!.beltItems.push({ item: 'copper_plate', lane: 0, progress: 0.5 });

  assert.equal(engineB.placeMachine('transport_belt', -6, 0, 1).ok, true);
  engineB.getMachineAt(-6, 0)!.beltItems.push({ item: 'iron_plate', lane: 0, progress: 0.5 });

  sysB.hydrate({
    kennels: [],
    dogs: [
      {
        id: 3302,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'raiding',
        lx: 1 * DOG_TILE_SIZE, // Closer to walled-off (6,0) than reachable (-6,0)
        ly: 0,
        lz: 0,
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

  for (let t = 0; t < 160; t++) {
    engineB.step(0.05);
    if (sysB.getActiveDogs()[0].stolenItems.length > 0) break;
  }
  const dogB = sysB.getActiveDogs()[0];
  assert.equal(
    dogB.stolenItems.includes('iron_plate'),
    true,
    `Dog must blacklist walled-off (6,0) target and switch to reachable (-6,0) belt (pos=${dogB.lx.toFixed(1)},${dogB.lz.toFixed(1)}, stolen=${dogB.stolenItems.join(',')})`
  );
  sys.dispose();
  sysB.dispose();
});

test('34. Zero head/first-segment stretching while chain-eating in snacking state with >= 6 dogs & worker physics active', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.farLodEnabled = false;
  sys.workerPhysicsEnabled = true;

  // Hydrate 6 active dogs (>= WORKER_PBD_MIN_ACTIVE_DOGS = 5) so worker-physics deferral path is exercised
  const dogs = Array.from({ length: 6 }, (_, i) => ({
    id: 3401 + i,
    kennelId: 0,
    prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
    tier: 'small' as const,
    state: 'raiding' as const,
    lx: i === 0 ? 0 : (12 + i * 4) * DOG_TILE_SIZE,
    ly: 0,
    lz: i === 0 ? 0 : 10 * DOG_TILE_SIZE,
    yaw: Math.PI * 0.5,
    gaitPhase: 0,
    naturalSegments: 1,
    maxSegments: 24,
    bodySegments: 3,
    segmentHp: 35,
    damageAccum: 0,
    stolenItems: ['iron_plate', 'iron_plate'] as CapytorioItemId[],
  }));

  sys.hydrate({
    kennels: [],
    dogs,
    activityScore: 50,
    evolutionFactor: 0.1,
    peacefulMode: false,
  });

  // Simulate an active worker bridge with completedSteps > 0 and interleaved busy/idle ticks
  const internal = sys as unknown as {
    dogPhysicsBridge: {
      isAvailable: () => boolean;
      getCompletedStepCount: () => number;
      isInFlight: () => boolean;
    };
    slotWorkerSeeded: Uint8Array;
  };
  let busyFlip = false;
  internal.dogPhysicsBridge.isAvailable = () => true;
  internal.dogPhysicsBridge.getCompletedStepCount = () => 12;
  internal.dogPhysicsBridge.isInFlight = () => {
    busyFlip = !busyFlip;
    return busyFlip;
  };
  internal.slotWorkerSeeded.fill(1);

  let stolenCount = 0;
  let sawSnacking = false;
  const maxAllowedHeadGap = SANE_HERO_LINK_DIST * 1.2;

  for (let tick = 0; tick < 120; tick++) {
    sys.step(
      0.04,
      createBaseStepContext({
        heroLx: 50 * DOG_TILE_SIZE,
        heroLz: 0,
        findNearbyBeltOrItemTarget: (lx) => {
          const nextGx = Math.round(lx / DOG_TILE_SIZE) + 2;
          return {
            lx: nextGx * DOG_TILE_SIZE,
            lz: 0,
            gx: nextGx,
            gz: 0,
            kind: 'belt',
          };
        },
        tryStealBeltOrSpilledItemAt: (_gx, gz) => {
          if (gz === 0 && stolenCount < 6) {
            stolenCount++;
            return 'iron_plate';
          }
          return null;
        },
      })
    );
    const eater = sys.getActiveDogs().find((d) => d.id === 3401)!;
    if (eater.state === 'snacking') sawSnacking = true;
    const spine = sys.getDogSpineViews(eater.id)!;
    const headToSeg1Dist = Math.hypot(spine.x[0] - spine.x[1], spine.z[0] - spine.z[1]);
    assert.ok(
      headToSeg1Dist <= maxAllowedHeadGap,
      `tick ${tick} (state=${eater.state}, nodes=${spine.nodeCount}) head stretched away from segment[1]: dist=${headToSeg1Dist.toFixed(3)}m > ${maxAllowedHeadGap.toFixed(3)}m`
    );
  }

  assert.equal(sawSnacking, true, 'test must exercise snacking state');
  assert.ok(stolenCount >= 4, `expected chain-eating >= 4 items, got ${stolenCount}`);
  sys.dispose();
});

test('35. Shot & boop hit-stun freezes eating and movement (zero reverse), single gun/laser turret shrinks eating dog to immediate retreat, and renderer handles stun wobble safely', () => {
  assert.equal(SAUSAGE_DOG_SNACK_COOLDOWN_SEC, 0.75);
  assert.equal(SAUSAGE_DOG_HIT_STUN_SEC, 0.65);

  // Part A: Boop stun freezes eating & movement (never triggers caboose reverse) until final item pops -> immediate retreat
  const sys = new CapytorioSausageDogSystem();
  sys.farLodEnabled = false;
  sys.workerPhysicsEnabled = false;
  sys.hydrate({
    kennels: [],
    dogs: [
      {
        id: 3501,
        kennelId: 0,
        prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
        tier: 'small',
        state: 'snacking',
        lx: 0,
        ly: 0,
        lz: 0,
        yaw: 0,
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

  const popped: CapytorioItemId[] = [];
  const boop1 = sys.applyOnFootBoopShoo(0, 0, 3501, {
    spawnProtectedRecoveryItem: (item) => {
      popped.push(item);
      return true;
    },
  });
  assert.equal(boop1.booped, true);
  assert.equal(boop1.poppedItems.length, 2);
  assert.equal(boop1.sentRetreating, false);
  const dog = sys.getActiveDogs()[0];
  assert.ok((dog.stunSec ?? 0) >= SAUSAGE_DOG_HIT_STUN_SEC - 1e-4, 'boop must apply hit-stun');

  // Step 0.55s while stunned on a food-rich belt: must NOT move, must NOT eat, must NOT reverse
  const startLx = dog.lx;
  const startLz = dog.lz;
  let stealAttemptedWhileStunned = false;
  for (let i = 0; i < 11; i++) {
    sys.step(
      0.05,
      createBaseStepContext({
        heroLx: 20,
        heroLz: 20,
        findNearbyBeltOrItemTarget: () => ({ lx: 10, lz: 0, gx: 4, gz: 0, kind: 'belt' }),
        tryStealBeltOrSpilledItemAt: () => {
          stealAttemptedWhileStunned = true;
          return 'copper_plate';
        },
      })
    );
    assert.equal(dog.walkDir, 1, 'stunned dog must never trigger caboose reverse');
  }
  assert.equal(stealAttemptedWhileStunned, false, 'stunned dog must stop eating');
  assert.ok(Math.hypot(dog.lx - startLx, dog.lz - startLz) < 0.01, 'stunned dog must not walk');

  // Render stunned dog to verify zero-error dizzy head-wobble path
  const renderer = new CapytorioSausageDogRenderer();
  const noopPool: CapytorioSharedItemPoolWriter = { pushItemInstance: () => {} };
  renderer.sync(sys, noopPool, DOG_WORLD_ORIGIN_X, DOG_WORLD_ORIGIN_Z, 0.016, 1.25, true, 40);

  // Second boop drops final 2 items -> immediately clears stun and enters retreating
  const boop2 = sys.applyOnFootBoopShoo(0, 0, 3501, {
    spawnProtectedRecoveryItem: (item) => {
      popped.push(item);
      return true;
    },
  });
  assert.equal(boop2.sentRetreating, true);
  assert.equal(dog.state, 'retreating');
  assert.equal(dog.stunSec, 0, 'retreating after losing final item must immediately clear stun');
  assert.equal(popped.length, 4);

  // Part B: Single yellow-ammo Gun Turret (12/s) shrinks an eating dog standing directly on a loaded belt until it retreats!
  for (const turretKind of ['gun_turret', 'laser_turret'] as const) {
    const tSys = new CapytorioSausageDogSystem();
    tSys.farLodEnabled = false;
    tSys.workerPhysicsEnabled = false;
    const eng = new CapytorioFactoryEngine(null, { sausageDogSystem: tSys });
    eng.freeBuildMode = false;
    eng.addPocketItem('iron_plate', 50);
    for (let gz = -4; gz <= 4; gz++) {
      for (let gx = -4; gx <= 6; gx++) eng.harvestTreeAt(gx, gz);
    }
    eng.freeBuildMode = true;
    eng.placeMachine('transport_belt', 0, 0, 1);
    const belt = eng.getMachineAt(0, 0)!;
    belt.beltItems.push({ item: 'iron_plate', lane: 0, progress: 0.5, stackCount: 30 });
    if (turretKind === 'gun_turret') {
      eng.placeMachine('gun_turret', 4, 0, 0);
      eng.freeBuildMode = false;
      const tur = eng.getMachineAt(4, 0)!;
      tur.inputBuffer.firearm_magazine = 20;
    } else {
      eng.placeMachine('substation', 2, 3, 0);
      eng.placeMachine('solar_panel', -1, 3, 0);
      eng.placeMachine('solar_panel', 5, 3, 0);
      eng.placeMachine('laser_turret', 4, 0, 0);
      eng.freeBuildMode = false;
      eng.solarOutput01 = 1.0;
    }

    tSys.hydrate({
      kennels: [],
      dogs: [
        {
          id: 3510,
          kennelId: 0,
          prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier: 'small',
          state: 'snacking',
          lx: 0,
          ly: 0,
          lz: 0,
          yaw: 0,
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

    let sawStunFromTurret = false;
    let retreated = false;
    for (let i = 0; i < 160; i++) {
      eng.step(0.05);
      const d = tSys.getActiveDogs()[0];
      if (!d) {
        retreated = true;
        break;
      }
      if ((d.stunSec ?? 0) > 0) sawStunFromTurret = true;
      if (d.state === 'retreating') {
        retreated = true;
        assert.equal(d.stolenItems.length, 0, `${turretKind} must pop all stolen items before retreat`);
        assert.equal(d.stunSec, 0, `${turretKind} must clear stun immediately upon entering retreat`);
        break;
      }
    }
    assert.equal(sawStunFromTurret, true, `${turretKind} shots must stun the eating dog`);
    assert.equal(retreated, true, `single ${turretKind} must shrink eating dog until empty and retreating`);
    tSys.dispose();
  }

  renderer.dispose();
  sys.dispose();
});

test('36. Real CapytorioFactoryEngine 32x32 chunk pollution holds off early starter raids and wakes kennels via absorbedPollution', () => {
  const sys = new CapytorioSausageDogSystem();
  sys.farLodEnabled = false;
  sys.workerPhysicsEnabled = false;
  const eng = new CapytorioFactoryEngine(null, { sausageDogSystem: sys });
  eng.setHeroRuntimeState(0, 0, 0);

  // Place a wild kennel at frontier distance (150 tiles east)
  sys.hydrate({
    kennels: [
      {
        id: 1,
        gx: 150,
        gz: 0,
        factionId: 'capys_world-meadow',
        cooldownSec: 0,
        activeDogIds: [],
        sleeping: true,
        storage: {},
        absorbedPollution: 0,
      },
    ],
    dogs: [],
    activityScore: 0,
    evolutionFactor: 0,
    peacefulMode: false,
  });

  // Simulate 3 minutes of a small starter burner setup (0.47/s at origin): kennel MUST stay asleep!
  for (let i = 0; i < 1800; i++) {
    eng.pollutionGrid.emitAtTile(4, 4, 0.047);
    eng.step(0.1);
  }
  assert.equal(sys.getActiveDogs().length, 0, 'starter burner setup must not trigger early raids');
  assert.equal(sys.getKennels()[0].sleeping, true, 'outer kennel must stay asleep during starter phase');

  // Now feed sustained pollution into the kennel's chunk -> kennel absorbs pollution (~1.2/s) and wakes once >= 50
  for (let i = 0; i < 700; i++) {
    eng.pollutionGrid.emitAtTile(150, 0, 0.35);
    eng.step(0.1);
    if (sys.getActiveDogs().length > 0) break;
  }
  assert.ok(
    sys.getActiveDogs().length >= 1,
    `kennel must wake and launch a raid wave once local chunk pollution fills absorbedPollution (absorbed=${sys.getKennels()[0].absorbedPollution ?? 0})`
  );

  // Verify absorbedPollution persists through serialize/hydrate round-trip
  sys.getKennels()[0].absorbedPollution = 27.5;
  const saved = sys.serialize();
  const restored = new CapytorioSausageDogSystem();
  restored.hydrate(saved);
  assert.equal(restored.getKennels()[0].absorbedPollution, 27.5);

  sys.dispose();
  restored.dispose();
});




