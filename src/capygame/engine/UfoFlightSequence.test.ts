import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS,
  CAPYTORIO_WALK_HOME_STOP_RADIUS,
  UFO_AIR_CRUISE_ALTITUDE_Y,
  UFO_AIR_LIFTOFF_DURATION_SEC,
  UFO_BOARDING_DURATION_SEC,
  UFO_BOARDING_PROXIMITY_RADIUS,
  UFO_CAPYTORIO_ENTER_ORBIT_MIN_ALTITUDE_M,
  UFO_CAPYTORIO_MAX_LANDING_ALTITUDE_M,
  UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG,
  UFO_CAPYTORIO_PAD_SNAP_RADIUS,
  UFO_CAPYTORIO_PAD_SURFACE_Y,
  UFO_DISEMBARK_DURATION_SEC,
  UFO_FOREST_APPROACH_LOG_METERS,
  UFO_LIFTOFF_DURATION_SEC,
  UFO_ORBIT_DESCENT_START_LOG,
  UFO_ORBIT_TARGET_LOG_METERS,
  UFO_TOUCHDOWN_DURATION_SEC,
  UFO_TOUCH_BOARDING_RADIUS,
  beginAirFlightBoarding,
  beginAirFlightFromOrbit,
  beginAirFlightTouchdown,
  beginBoardingSequence,
  beginFinalTouchdown,
  beginOrbitalDescent,
  computeAirFlightAltitudeForCamera,
  computeAirFlightCameraPose,
  computeAirFlightSpeedForAltitude,
  computeCameraPoseForUfoAltitude,
  computeCapytorioAirFlightDistForOrbitLog,
  computeCapytorioOrbitHandoffLogForRadius,
  computeCapytorioWalkSpeedForAltitude,
  computeLandingPadDeployProgress01,
  computeOrbitalAscentLogSpeed,
  computeOrbitalDescentLogSpeed,
  computeRapidUniverseDescentLogSpeed,
  computeUfoApproachY,
  computeUfoCockpitSeatY,
  computeUfoRestingY,
  computeVelocityDynamicFovBoostDeg,
  createAirFlightCameraPoseScratch,
  createCapytorioWalkHomeTargetScratch,
  createUfoFlightSample,
  createUfoFlightState,
  formatUfoAltitudeMeters,
  getUfoLandingSiteSpec,
  shouldAutoLandOverCapytorioPad,
  isNearParkedUfo,
  isUfoCloseEnoughToLand,
  isUfoHighEnoughForOrbit,
  resolveCapytorioWalkHomeTarget,
  resolveRapidUniverseDescentStartLog,
  resolveSmoothDescentStartLog,
  TUTORIAL_IDLE_RESUME_DELAY_SEC,
  TUTORIAL_NEARBY_IDLE_HANDOFF_SEC,
  TUTORIAL_PROXIMITY_PAUSE_DIST_M,
  TUTORIAL_PROXIMITY_RESUME_DIST_M,
  createTutorialInteractiveProximityState,
  resetTutorialInteractiveProximityState,
  setParkedOnGroundImmediate,
  stepAirFlightKinematics,
  stepTutorialInteractiveProximity,
  stepUfoFlightSequence,
} from './UfoFlightSequence.ts';
import {
  CAPYTORIO_BUILDING_CORNER_RADIUS,
  HERO_BUILDING_SQUEEZE_RADIUS,
  HERO_COLLISION_RADIUS,
  HERO_TREE_SQUEEZE_RADIUS,
  CAPYTORIO_INSERTER_IDLE_GRAB_DELAY_SEC,
  UFO_HULL_COLLISION_RADIUS,
  WATER_SWIM_ENTER_DURATION_S,
  WATER_SWIM_EXIT_DURATION_S,
  WATER_SWIM_HEAD_ONLY_SUBMERSION_M,
  WATER_SWIM_SHAKE_DURATION_S,
  beginInserterHeroPickup,
  beginUndergroundBeltTransit,
  computeCapytorioMachineWorldAabb,
  computePoleWeavePose,
  createAabb2DScratch,
  createCirclePushScratch,
  createInserterHeroPickupState,
  createUndergroundBeltTransitState,
  createWaterSwimState,
  evaluatePipeVaultHop,
  isCapytorioJumpablePipeVariant,
  isCapytorioMachineSolid,
  isCapytorioWeavablePoleVariant,
  isTouchingParkedUfo,
  resetInserterHeroPickupState,
  resetUndergroundBeltTransitState,
  resetWaterSwimState,
  resolveCircleAabbPush,
  resolveCircleCirclePush,
  resolveCircleRoundedAabbPush,
  resolveTreeClusterWeavePush,
  stepInserterHeroPickup,
  stepUndergroundBeltTransit,
  stepWaterSwimAnimation,
} from './SurfaceCollisionMath.ts';

test('resolveSmoothDescentStartLog preserves planetary orbit altitude without snapping past planet', () => {
  // Already in planetary orbit (~7.1) or atmosphere (~3.4) -> ZERO warp/teleport!
  assert.equal(resolveSmoothDescentStartLog(7.1), 7.1);
  assert.equal(resolveSmoothDescentStartLog(4.8), 4.8);
  assert.equal(resolveSmoothDescentStartLog(2.4), 2.4);

  // Far deep cosmos (> 7.6) enters smoothly at high planetary orbit (7.15)
  assert.equal(resolveSmoothDescentStartLog(22.0), UFO_ORBIT_DESCENT_START_LOG);
  assert.equal(resolveSmoothDescentStartLog(30.0), UFO_ORBIT_DESCENT_START_LOG);

  // Sub-quantum climbs from near-surface micro scale
  assert.equal(resolveSmoothDescentStartLog(-15.0), -0.35);
});

test('orbital descent and ascent speed profiles decelerate smoothly with zero overshoot', () => {
  const highOrbitSpeed = computeOrbitalDescentLogSpeed(6.8, UFO_FOREST_APPROACH_LOG_METERS);
  const midCloudSpeed = computeOrbitalDescentLogSpeed(2.6, UFO_FOREST_APPROACH_LOG_METERS);
  const flareSpeed = computeOrbitalDescentLogSpeed(1.0, UFO_FOREST_APPROACH_LOG_METERS);
  assert.ok(highOrbitSpeed > midCloudSpeed, 'High orbit should descend faster than mid cloud glide');
  assert.ok(midCloudSpeed > flareSpeed, 'Final approach flare should slow smoothly before pad');
  assert.ok(flareSpeed > 0.3, 'Flare speed stays positive so vessel never stalls before pad');
  assert.equal(computeOrbitalDescentLogSpeed(UFO_FOREST_APPROACH_LOG_METERS, UFO_FOREST_APPROACH_LOG_METERS), 0);

  const lowAscent = computeOrbitalAscentLogSpeed(1.3, UFO_ORBIT_TARGET_LOG_METERS);
  const midAscent = computeOrbitalAscentLogSpeed(4.2, UFO_ORBIT_TARGET_LOG_METERS);
  assert.ok(midAscent > lowAscent, 'Liftoff accelerates smoothly through stratosphere');
  assert.equal(computeOrbitalAscentLogSpeed(UFO_ORBIT_TARGET_LOG_METERS, UFO_ORBIT_TARGET_LOG_METERS), 0);
});

test('full round-trip lifecycle: touchdown -> disembark -> parked -> boarding -> liftoff -> orbit', () => {
  const site = getUfoLandingSiteSpec('sanctuary');
  const scale = 3.85;
  const restY = computeUfoRestingY(site.padSurfaceY, scale);
  const approachY = computeUfoApproachY(site.padSurfaceY, scale);
  const cockpitY = computeUfoCockpitSeatY(site.padSurfaceY, scale);

  const state = createUfoFlightState('orbit_flight', site, scale);
  const sample = createUfoFlightSample();

  beginOrbitalDescent(state, site, scale);
  stepUfoFlightSequence(state, 0.016, sample);
  assert.equal(sample.phase, 'orbital_descent');
  assert.equal(sample.pilotInVesselVisible, true);
  assert.equal(sample.heroVisible, false, 'Ground hero must stay hidden while pilot is flying UFO');

  // Hand off into final touchdown from approach hover
  beginFinalTouchdown(state, site, site.padX + 0.4, approachY, site.padZ - 0.3, 0.1, scale);
  let sawTouchdownEvent = false;
  let sawStartDisembark = false;
  let minVesselY = Infinity;

  const dt = 0.02;
  const touchdownSteps = Math.ceil(UFO_TOUCHDOWN_DURATION_SEC / dt) + 2;
  for (let i = 0; i < touchdownSteps; i++) {
    stepUfoFlightSequence(state, dt, sample);
    assert.ok(Number.isFinite(sample.vesselY) && Number.isFinite(sample.heroY));
    minVesselY = Math.min(minVesselY, sample.vesselY);
    if (sample.justTouchedDown) sawTouchdownEvent = true;
    if (sample.justStartedDisembark) {
      sawStartDisembark = true;
      break;
    }
    // Never show both pilot inside UFO AND hero on ground at the same time!
    assert.notEqual(
      sample.pilotInVesselVisible && sample.heroVisible,
      true,
      'Pilot inside UFO and ground hero must never be simultaneously visible'
    );
  }

  assert.equal(sawTouchdownEvent, true, 'Touchdown impact event must fire before disembark');
  assert.equal(sawStartDisembark, true, 'Touchdown must automatically transition to disembark');
  assert.equal(state.phase, 'disembark');
  assert.ok(minVesselY >= restY - 0.03, 'UFO must not sink beneath landing pad surface');

  // Step through pilot jumping out of the UFO onto the ground
  let maxHeroJumpY = -Infinity;
  let sawFinishedDisembark = false;
  const disembarkSteps = Math.ceil(UFO_DISEMBARK_DURATION_SEC / dt) + 2;
  for (let i = 0; i < disembarkSteps; i++) {
    stepUfoFlightSequence(state, dt, sample);
    maxHeroJumpY = Math.max(maxHeroJumpY, sample.heroY);
    assert.equal(sample.pilotInVesselVisible, false, 'UFO cockpit must be empty while pilot hops out');
    assert.equal(sample.heroVisible, true, 'Hero capybara must be visible during jump out');
    assert.equal(sample.landingGear01, 1, 'Landing struts remain deployed while parked');
    if (sample.justFinishedDisembark) {
      sawFinishedDisembark = true;
      break;
    }
  }

  assert.equal(sawFinishedDisembark, true, 'Disembark must finish cleanly');
  assert.equal(state.phase, 'parked_on_ground');
  assert.equal(sample.controlsLocked, false, 'Player regains movement control once landed');
  assert.ok(maxHeroJumpY > cockpitY + 0.9, 'Pilot jump arc must clear saucer rim');
  assert.ok(Math.abs(sample.heroX - site.disembarkX) < 0.001);
  assert.ok(Math.abs(sample.heroZ - site.disembarkZ) < 0.001);
  assert.equal(sample.heroY, site.disembarkGroundY);

  // Verify UFO stays parked and empty on ground and detects boarding proximity
  stepUfoFlightSequence(state, 0.05, sample);
  assert.equal(sample.phase, 'parked_on_ground');
  assert.equal(sample.vesselVisible, true);
  assert.equal(sample.pilotInVesselVisible, false);
  assert.equal(sample.groundedIdle, true);
  assert.equal(sample.vesselY, restY);
  assert.equal(
    isNearParkedUfo(site.disembarkX, site.disembarkZ, site.padX, site.padZ, UFO_BOARDING_PROXIMITY_RADIUS),
    true,
    'Disembark spot should be within easy boarding proximity of parked UFO'
  );
  assert.equal(
    isNearParkedUfo(site.padX + 12, site.padZ + 12, site.padX, site.padZ, UFO_BOARDING_PROXIMITY_RADIUS),
    false
  );

  // Board parked UFO and launch back to orbit
  const startedBoarding = beginBoardingSequence(
    state,
    site.disembarkX,
    site.disembarkGroundY,
    site.disembarkZ,
    0.4,
    UFO_ORBIT_TARGET_LOG_METERS
  );
  assert.equal(startedBoarding, true);
  assert.equal(state.phase, 'boarding');

  let sawEnteredCockpit = false;
  let maxBoardJumpY = -Infinity;
  const boardingSteps = Math.ceil(UFO_BOARDING_DURATION_SEC / dt) + 2;
  for (let i = 0; i < boardingSteps; i++) {
    stepUfoFlightSequence(state, dt, sample);
    maxBoardJumpY = Math.max(maxBoardJumpY, sample.heroY);
    if (sample.justEnteredCockpit) {
      sawEnteredCockpit = true;
      break;
    }
    assert.equal(sample.pilotInVesselVisible, false);
    assert.equal(sample.heroVisible, true);
  }
  assert.equal(sawEnteredCockpit, true, 'Boarding jump must deliver pilot into cockpit');
  assert.ok(maxBoardJumpY > cockpitY + 0.85, 'Boarding jump must arc into open cockpit');
  assert.equal(state.phase, 'liftoff');
  assert.equal(sample.pilotInVesselVisible, true);
  assert.equal(sample.heroVisible, false);

  // Step through liftoff back into orbit ascent
  let sawIgnition = false;
  let sawOrbitHandoff = false;
  let prevY = restY;
  const liftoffSteps = Math.ceil(UFO_LIFTOFF_DURATION_SEC / dt) + 2;
  for (let i = 0; i < liftoffSteps; i++) {
    stepUfoFlightSequence(state, dt, sample);
    if (sample.justIgnitedLiftoff) sawIgnition = true;
    assert.ok(sample.vesselY >= prevY - 1e-6, 'Liftoff altitude must rise monotonically');
    prevY = sample.vesselY;
    assert.equal(sample.pilotInVesselVisible, true);
    assert.equal(sample.heroVisible, false);
    if (sample.justEnteredOrbitAscent) {
      sawOrbitHandoff = true;
      break;
    }
  }
  assert.equal(sawIgnition, true, 'Liftoff ignition milestone must fire');
  assert.equal(sawOrbitHandoff, true, 'Liftoff must hand off cleanly into orbit ascent');
  assert.equal(state.phase, 'orbit_flight');
  assert.ok(prevY > restY + 20, 'UFO climbs well above ground before seamless orbit handoff');
  assert.equal(sample.landingGear01, 0, 'Landing gear must retract during liftoff');
});

test('setParkedOnGroundImmediate puts UFO cleanly on ground and supports Capytorio site', () => {
  const capySite = getUfoLandingSiteSpec('capytorio');
  const state = createUfoFlightState('orbit_flight');
  const sample = createUfoFlightSample();

  setParkedOnGroundImmediate(state, capySite, 3.85);
  stepUfoFlightSequence(state, 0.016, sample);
  assert.equal(sample.phase, 'parked_on_ground');
  assert.equal(sample.vesselVisible, true);
  assert.equal(sample.pilotInVesselVisible, false);
  assert.equal(sample.landingGear01, 1);
  assert.equal(sample.vesselX, 1200);
  assert.equal(sample.vesselZ, 0);
  assert.equal(sample.vesselY, computeUfoRestingY(UFO_CAPYTORIO_PAD_SURFACE_Y, 3.85));
});

test('SurfaceCollisionMath blocks capybara clipping through parked UFO and solid buildings while keeping belts walkable', () => {
  const push = createCirclePushScratch();
  const capySite = getUfoLandingSiteSpec('capytorio');
  const padX = capySite.padX;
  const padZ = capySite.padZ;

  // Pushing directly into parked UFO center ejects capybara cleanly to rim separation (2.05 + 0.68 = 2.73 m)
  const hitCenter = resolveCircleCirclePush(
    padX + 0.4,
    padZ + 0.3,
    HERO_COLLISION_RADIUS,
    padX,
    padZ,
    UFO_HULL_COLLISION_RADIUS,
    push
  );
  assert.equal(hitCenter, true);
  assert.equal(push.hit, true);
  const sep = Math.hypot(push.x - padX, push.z - padZ);
  assert.ok(
    Math.abs(sep - (HERO_COLLISION_RADIUS + UFO_HULL_COLLISION_RADIUS)) < 1e-6,
    `Expected exact rim separation, got ${sep}`
  );

  // Touching-only boarding radius triggers strictly when touching the UFO rim, NOT at spawn/disembark (4.35 m)
  assert.equal(isTouchingParkedUfo(push.x, push.z, padX, padZ), true);
  assert.equal(isTouchingParkedUfo(padX + 3.1, padZ, padX, padZ), true);
  assert.equal(
    isTouchingParkedUfo(capySite.disembarkX, capySite.disembarkZ, padX, padZ),
    false,
    'Capytorio spawn/disembark in front of the Landing Pad must not trigger Board UFO'
  );
  assert.equal(
    isTouchingParkedUfo(padX + UFO_TOUCH_BOARDING_RADIUS + 0.25, padZ, padX, padZ),
    false
  );

  // Capytorio machine solidness: belts, splitters, underground belts, electric poles & pipes stay traversable
  assert.equal(isCapytorioMachineSolid('belt'), false);
  assert.equal(isCapytorioMachineSolid('splitter'), false);
  assert.equal(isCapytorioMachineSolid('tunnel'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'small_electric_pole'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'medium_electric_pole'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'big_electric_pole'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'substation'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'pipe'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'pipe_to_ground'), false);
  assert.equal(isCapytorioMachineSolid('assembler'), true);
  assert.equal(isCapytorioMachineSolid('furnace'), true);
  assert.equal(isCapytorioMachineSolid('drill'), true);
  assert.equal(isCapytorioMachineSolid('chest'), true);
  assert.equal(isCapytorioMachineSolid('chest', 'iron_chest'), true);

  // Pole weaving & pipe vault-jumping animation math
  assert.equal(isCapytorioWeavablePoleVariant('small_electric_pole'), true);
  assert.equal(isCapytorioWeavablePoleVariant('iron_chest'), false);
  assert.equal(isCapytorioJumpablePipeVariant('pipe'), true);
  assert.equal(isCapytorioJumpablePipeVariant('pipe_to_ground'), true);
  assert.equal(isCapytorioJumpablePipeVariant('boiler'), false);

  const weave = { offsetX: 0, offsetZ: 0, rollRad: 0 };
  assert.equal(computePoleWeavePose(10, 10, 10, 10, 0, weave), true);
  assert.ok(Math.hypot(weave.offsetX, weave.offsetZ) > 0.5, 'Passing pole center applies clear lateral weave sidestep');
  assert.ok(Math.abs(weave.rollRad) > 0.15, 'Passing pole center applies playful torso roll');
  assert.equal(computePoleWeavePose(15, 15, 10, 10, 0, weave), false);
  assert.equal(weave.offsetX, 0);
  assert.equal(weave.rollRad, 0);

  const hop = { heightY: 0, pitchRad: 0 };
  evaluatePipeVaultHop(0, hop);
  assert.equal(hop.heightY, 0);
  evaluatePipeVaultHop(0.5, hop);
  assert.ok(hop.heightY > 0.9, 'Pipe vault apex must clear the pipeline cleanly');
  evaluatePipeVaultHop(1, hop);
  assert.equal(hop.heightY, 0);

  // 3x3 Assembler at grid (2, 2) world AABB blocks both edge approach and deep interior clipping
  const aabb = createAabb2DScratch();
  computeCapytorioMachineWorldAabb(1200, 0, 2, 2, 3, 3, aabb);
  assert.ok(aabb.maxX - aabb.minX > 7.0 && aabb.maxZ - aabb.minZ > 7.0);

  // Approach from west side into west wall
  const edgeHit = resolveCircleAabbPush(
    aabb.minX - 0.2,
    (aabb.minZ + aabb.maxZ) * 0.5,
    HERO_COLLISION_RADIUS,
    aabb.minX,
    aabb.minZ,
    aabb.maxX,
    aabb.maxZ,
    push
  );
  assert.equal(edgeHit, true);
  assert.ok(push.x <= aabb.minX - HERO_COLLISION_RADIUS + 1e-6);

  // Deep interior escape pushes cleanly outside nearest wall
  const interiorHit = resolveCircleAabbPush(
    aabb.minX + 0.4,
    (aabb.minZ + aabb.maxZ) * 0.5,
    HERO_COLLISION_RADIUS,
    aabb.minX,
    aabb.minZ,
    aabb.maxX,
    aabb.maxZ,
    push
  );
  assert.equal(interiorHit, true);
  assert.ok(push.x <= aabb.minX - HERO_COLLISION_RADIUS + 1e-6);
});

test('SurfaceCollisionMath allows capybara to squeeze between adjacent buildings both sideways and diagonally while blocking building centers', () => {
  const push = createCirclePushScratch();
  const originX = 1200;
  const originZ = 0;

  // Helper simulating multi-pass rounded-building collision against a set of grid footprints
  const stepAgainstBuildings = (
    startX: number,
    startZ: number,
    stepDx: number,
    stepDz: number,
    steps: number,
    buildings: ReadonlyArray<{ gx: number; gz: number; w: number; h: number }>
  ): { x: number; z: number } => {
    const aabbs = buildings.map((b) =>
      computeCapytorioMachineWorldAabb(originX, originZ, b.gx, b.gz, b.w, b.h, createAabb2DScratch())
    );
    let x = startX;
    let z = startZ;
    for (let s = 0; s < steps; s++) {
      x += stepDx;
      z += stepDz;
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < aabbs.length; i++) {
          const b = aabbs[i];
          if (
            resolveCircleRoundedAabbPush(
              x,
              z,
              HERO_BUILDING_SQUEEZE_RADIUS,
              b.minX,
              b.minZ,
              b.maxX,
              b.maxZ,
              CAPYTORIO_BUILDING_CORNER_RADIUS,
              push
            )
          ) {
            x = push.x;
            z = push.z;
          }
        }
      }
    }
    return { x, z };
  };

  // 1. Sideways squeeze between two directly adjacent 3x3 Assemblers at (0,0) and (3,0)
  //    Seam lies at x = originX + 2.5 * 2.5 = 1206.25 (between gx=2 right edge and gx=3 left edge)
  const seamX = originX + 2.5 * 2.5;
  const sideBuildings = [
    { gx: 0, gz: 0, w: 3, h: 3 },
    { gx: 3, gz: 0, w: 3, h: 3 },
  ];
  // Start south of the seam slightly off-center (+0.22m) and walk straight North through the 7.5m corridor
  const sideResult = stepAgainstBuildings(seamX + 0.22, originZ + 8.5, 0, -0.2, 65, sideBuildings);
  assert.ok(
    sideResult.z < originZ - 3.0,
    `Capybara should squeeze smoothly sideways between adjacent 3x3 buildings, stopped at z=${sideResult.z}`
  );
  assert.ok(
    Math.abs(sideResult.x - seamX) <= 0.12,
    `Rounded corners should funnel capybara cleanly down seam x=${seamX}, got x=${sideResult.x}`
  );

  // 2. Diagonal squeeze through a 4-way corner of four touching 2x2 Furnaces at (0,0), (2,0), (0,2), (2,2)
  //    Corner junction lies at (originX + 1.5*2.5, originZ + 1.5*2.5) = (1203.75, 3.75)
  const diagCornerX = originX + 1.5 * 2.5;
  const diagCornerZ = originZ + 1.5 * 2.5;
  const quadBuildings = [
    { gx: 0, gz: 0, w: 2, h: 2 },
    { gx: 2, gz: 0, w: 2, h: 2 },
    { gx: 0, gz: 2, w: 2, h: 2 },
    { gx: 2, gz: 2, w: 2, h: 2 },
  ];
  // Diagonal pair (NW and SE) — walk strictly 45 degrees from SW to NE right through the corner gap
  const diagPair = [quadBuildings[0], quadBuildings[3]];
  const diagResult = stepAgainstBuildings(
    diagCornerX - 2.0,
    diagCornerZ + 2.0,
    0.16,
    -0.16,
    30,
    diagPair
  );
  assert.ok(
    diagResult.x > diagCornerX + 1.5 && diagResult.z < diagCornerZ - 1.5,
    `Capybara should squeeze diagonally between corner-touching buildings, got (${diagResult.x}, ${diagResult.z})`
  );

  // Even at the exact 4-way intersection of all 4 buildings, the capybara fits with zero overlap
  const fourWayCheck = stepAgainstBuildings(diagCornerX, diagCornerZ, 0, 0, 1, quadBuildings);
  assert.ok(
    Math.hypot(fourWayCheck.x - diagCornerX, fourWayCheck.z - diagCornerZ) < 1e-6,
    'Capybara fits cleanly at the 4-way junction between four touching buildings'
  );

  // 3. Walking straight into the center of a 1x1 Chest is still firmly blocked
  const chestOnly = [{ gx: 0, gz: 0, w: 1, h: 1 }];
  const blockedResult = stepAgainstBuildings(originX, originZ + 2.5, 0, -0.2, 25, chestOnly);
  const chestAabb = computeCapytorioMachineWorldAabb(
    originX,
    originZ,
    0,
    0,
    1,
    1,
    createAabb2DScratch()
  );
  assert.ok(
    blockedResult.z >= chestAabb.maxZ + HERO_BUILDING_SQUEEZE_RADIUS - 1e-5,
    `Solid building center must still block capybara, got z=${blockedResult.z} vs wall=${chestAabb.maxZ}`
  );
});

test('local-air UFO fast-travel launches into air (never orbit), flies across map, and lands anywhere', () => {
  const startSite = getUfoLandingSiteSpec('capytorio');
  const state = createUfoFlightState('parked_on_ground', startSite, 3.85);
  const sample = createUfoFlightSample();

  const started = beginAirFlightBoarding(
    state,
    startSite.padX - 2.8,
    0,
    startSite.padZ,
    0,
    UFO_AIR_CRUISE_ALTITUDE_Y
  );
  assert.equal(started, true);
  assert.equal(state.phase, 'boarding');
  assert.equal(state.flightMode, 'local_air');

  const dt = 0.02;
  let enteredAirFlight = false;
  let enteredOrbit = false;
  const maxSteps = Math.ceil((UFO_BOARDING_DURATION_SEC + UFO_AIR_LIFTOFF_DURATION_SEC) / dt) + 8;
  for (let i = 0; i < maxSteps; i++) {
    stepUfoFlightSequence(state, dt, sample);
    if (sample.justEnteredOrbitAscent) enteredOrbit = true;
    if (sample.justEnteredAirFlight) {
      enteredAirFlight = true;
      break;
    }
  }
  assert.equal(enteredOrbit, false, 'Local-air UFO takeoff must NEVER transition to orbital space ascent');
  assert.equal(enteredAirFlight, true, 'Local-air UFO takeoff must enter air_flight');
  assert.equal(state.phase, 'air_flight');
  assert.equal(sample.controlsLocked, false);
  assert.equal(sample.pilotInVesselVisible, true);
  assert.equal(sample.heroVisible, false);

  // Speed and hover altitude scale smoothly with camera height so UFO rises into sky when zooming out
  const lowSpeed = computeAirFlightSpeedForAltitude(35, false);
  const highSpeed = computeAirFlightSpeedForAltitude(320, false);
  const boostSpeed = computeAirFlightSpeedForAltitude(320, true);
  assert.ok(highSpeed > lowSpeed * 2, 'Zooming out must increase UFO fast-travel speed');
  assert.ok(boostSpeed > highSpeed * 1.5, 'Boost must accelerate UFO fast-travel speed');

  const lowCamHoverY = computeAirFlightAltitudeForCamera(35);
  const midCamHoverY = computeAirFlightAltitudeForCamera(220);
  const highCamHoverY = computeAirFlightAltitudeForCamera(1200);
  assert.ok(midCamHoverY > lowCamHoverY * 3, 'Zooming out must raise UFO higher into the sky');
  assert.ok(highCamHoverY > midCamHoverY * 4, 'Extreme zoom-out must continue raising UFO relative to camera');
  assert.ok(
    1200 - highCamHoverY >= 12 && 1200 - highCamHoverY <= 60,
    `High-altitude UFO must stay close below the camera lens (12m..60m gap), got ${(1200 - highCamHoverY).toFixed(1)}m`
  );

  // Fly east-northeast across the map for 2 seconds while climbing to high-zoom target altitude
  for (let i = 0; i < 100; i++) {
    stepAirFlightKinematics(state, 1, -0.5, 90, dt, sample, midCamHoverY);
  }
  const travelDist = Math.hypot(
    state.airPosX - startSite.padX,
    state.airPosZ - startSite.padZ
  );
  assert.ok(travelDist > 120, `UFO should fast-travel > 120m in 2s, traveled ${travelDist.toFixed(1)}m`);
  assert.ok(
    Math.abs(state.airPosY - midCamHoverY) < 1.0,
    `UFO altitude should smoothly climb to camera-relative height (${midCamHoverY.toFixed(1)}m), got ${state.airPosY.toFixed(1)}m`
  );

  // Land at the new arbitrary spot on the map
  const newPadX = state.airPosX;
  const newPadZ = state.airPosZ;
  const newDisembarkX = newPadX;
  const newDisembarkZ = newPadZ + 4.35;
  const landingStarted = beginAirFlightTouchdown(
    state,
    newPadX,
    0,
    newPadZ,
    newDisembarkX,
    0,
    newDisembarkZ
  );
  assert.equal(landingStarted, true);
  assert.equal(state.phase, 'touchdown');

  const landSteps = Math.ceil((UFO_TOUCHDOWN_DURATION_SEC + UFO_DISEMBARK_DURATION_SEC) / dt) + 8;
  for (let i = 0; i < landSteps; i++) {
    stepUfoFlightSequence(state, dt, sample);
    if (sample.justFinishedDisembark) break;
  }
  assert.equal(state.phase, 'parked_on_ground');
  assert.ok(Math.abs(state.site.padX - newPadX) < 0.001, 'UFO parked padX must persist at new landing site');
  assert.ok(Math.abs(state.site.padZ - newPadZ) < 0.001, 'UFO parked padZ must persist at new landing site');
  assert.ok(Math.abs(sample.heroX - newDisembarkX) < 0.001);
  assert.ok(Math.abs(sample.heroZ - newDisembarkZ) < 0.001);
});

test('Capytorio UFO air flight gates Land UFO by low altitude + dry land, shows Enter Orbit high in sky, tracks tile below UFO, and supports Home (0,0) autopilot', () => {
  // 1. Altitude band invariants (strictly non-overlapping low landing band vs high-sky orbit band)
  assert.ok(
    UFO_CAPYTORIO_MAX_LANDING_ALTITUDE_M >= 83.2,
    'Default UFO takeoff altitude (~83.2m) must be close enough to land on dry land'
  );
  assert.equal(
    UFO_CAPYTORIO_ENTER_ORBIT_MIN_ALTITUDE_M,
    0,
    'Enter Orbit must be available immediately upon boarding the UFO at any altitude'
  );

  // Close to ground (26m..140m): eligible to land AND immediately eligible for Enter Orbit
  assert.equal(isUfoCloseEnoughToLand(26), true);
  assert.equal(isUfoCloseEnoughToLand(83.2), true);
  assert.equal(isUfoCloseEnoughToLand(UFO_CAPYTORIO_MAX_LANDING_ALTITUDE_M), true);
  assert.equal(isUfoHighEnoughForOrbit(26), true);
  assert.equal(isUfoHighEnoughForOrbit(83.2), true);

  // Mid-altitude & high-altitude cruising (220m..45km): Land UFO hidden, Enter Orbit always available
  assert.equal(isUfoCloseEnoughToLand(220), false);
  assert.equal(isUfoHighEnoughForOrbit(220), true);
  assert.equal(isUfoCloseEnoughToLand(1200), false);
  assert.equal(isUfoHighEnoughForOrbit(1200), true);
  assert.equal(isUfoHighEnoughForOrbit(45_000), true);

  // Non-finite values are safely rejected
  assert.equal(isUfoCloseEnoughToLand(Number.NaN), false);
  assert.equal(isUfoHighEnoughForOrbit(Number.NaN), false);

  // 2. HUD & engine wiring invariants (functional render branches for ufo_prompt / ufo_rail_actions
  //    are asserted via React renderToStaticMarkup in UiMarkupContracts.test.ts)
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const telemetryReadoutSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );
  assert.doesNotMatch(telemetryReadoutSrc, /Fly Over Dry Land to Land/);
  assert.doesNotMatch(telemetryReadoutSrc, /Tap Map to Fast-Travel/);
  assert.doesNotMatch(telemetryReadoutSrc, /Home \(0,0\)/);
  assert.doesNotMatch(telemetryReadoutSrc, /ufo-boost-btn/);

  const managerSrc =
    fs.readFileSync(
      path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.join(repoRoot, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
      'utf8'
    );
  assert.match(managerSrc, /public flyAirFlightUfoHome\(\): boolean/);
  assert.match(managerSrc, /public enterOrbitFromAirFlight\([^)]*\): boolean/);
  assert.match(managerSrc, /isUfoCloseEnoughToLand\(liveAltRadius\)/);
  assert.match(managerSrc, /isUfoHighEnoughForOrbit\(liveAltRadius\)/);
  assert.match(
    managerSrc,
    /if \(!this\.seamlessZoomActive\) \{\s*if \(\s*Math\.abs\(this\.camera\.far - farInfo\.cameraFar\) > 0\.5/,
    'applySurfaceDrawDistanceAndCulling must never clobber camera.far during seamlessZoomActive orbital transitions'
  );
  assert.match(managerSrc, /const ufoGx = worldToCapytorioGridX\(state\.airPosX\)/);
  assert.match(managerSrc, /const ufoGz = worldToCapytorioGridZ\(state\.airPosZ\)/);
  assert.match(managerSrc, /if \(this\.(?:host\.)?ufoFlightState\.phase === 'air_flight'\) return;/);

  const infoPanelSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
    'utf8'
  );
  assert.match(infoPanelSrc, /data-testid="capytorio-info-coords"/);
  assert.match(infoPanelSrc, /hasNonTerrainCompactDetails/);
});

test('high-altitude UFO flight transitions smoothly toward top-down, keeps UFO close & neatly on screen, and accelerates rapidly', () => {
  const baseObliquePitchRad = (68 * Math.PI) / 180;
  const pose = createAirFlightCameraPoseScratch();

  // 1. Speed scales rapidly with altitude for fast map traversal
  const speedLow = computeAirFlightSpeedForAltitude(40, false);
  const speedMid = computeAirFlightSpeedForAltitude(400, false);
  const speedHigh = computeAirFlightSpeedForAltitude(2500, false);
  const speedStrato = computeAirFlightSpeedForAltitude(15_000, false);
  assert.ok(speedMid > speedLow * 4, 'Mid altitude should travel >4x faster than low altitude');
  assert.ok(speedHigh > 2500, `High altitude speed should exceed 2500 m/s, got ${speedHigh}`);
  assert.ok(speedStrato >= 15_000, `Stratosphere speed should reach rapid traversal, got ${speedStrato}`);

  // 2. Camera pitch smoothly rotates from oblique near ground toward near-vertical space alignment (1.54 rad = 88.2 deg)
  computeAirFlightCameraPose(35, baseObliquePitchRad, pose);
  const lowPitchDeg = (pose.pitchRad * 180) / Math.PI;
  computeAirFlightCameraPose(200, baseObliquePitchRad, pose);
  const midPitchDeg = (pose.pitchRad * 180) / Math.PI;
  computeAirFlightCameraPose(1200, baseObliquePitchRad, pose);
  const highPitchDeg = (pose.pitchRad * 180) / Math.PI;
  assert.ok(lowPitchDeg < 78, `Near-ground pitch should stay oblique (<78 deg), got ${lowPitchDeg.toFixed(1)}`);
  assert.ok(midPitchDeg > lowPitchDeg + 6, 'Mid altitude must tilt noticeably steeper toward top-down');
  assert.ok(highPitchDeg >= 87.5 && highPitchDeg <= 88.5, `High altitude must match orbital handoff pitch (~88.2 deg), got ${highPitchDeg.toFixed(2)}`);

  // 3. Across all altitudes (35m..40km), UFO stays at exact 1:1 foreground distance (22m) and shifts smoothly toward bottom-center like space (-7.2m)
  for (const alt of [35, 83, 200, 600, 1200, 5000, 20_000, 40_000]) {
    computeAirFlightCameraPose(alt, baseObliquePitchRad, pose);
    const sinP = Math.sin(pose.pitchRad);
    const cosP = Math.cos(pose.pitchRad);
    // Relative vector (UFO - Cam) = (0, -camGap, -camDz); dot with F = (0, -sinP, -cosP) and U = (0, cosP, -sinP)
    const ufoAlongFwd = pose.camGap * sinP + pose.camDz * cosP;
    const ufoAlongUp = -pose.camGap * cosP + pose.camDz * sinP;
    const screenElevDeg = (Math.atan2(ufoAlongUp, ufoAlongFwd) * 180) / Math.PI;
    assert.ok(
      Math.abs(ufoAlongFwd - 22.0) < 0.05,
      `At alt=${alt}m, UFO must stay at exact space chase distance (22.0m), got ${ufoAlongFwd.toFixed(2)}m`
    );
    assert.ok(
      screenElevDeg >= -18.5 && screenElevDeg <= 0.5,
      `At alt=${alt}m, UFO must transition smoothly from center (0 deg) down to lower-center (-18.1 deg), got ${screenElevDeg.toFixed(2)} deg`
    );
  }
});

test('Capytorio rapid universe descent zooms all the way from Multiverse to planet surface, deploys Landing Pad under UFO at (0,0), and plays Capybara disembark', () => {
  // 1. Default Capytorio landing site is centered directly on the Home Landing Pad at (0,0) deck y=0.22
  const site = getUfoLandingSiteSpec('capytorio');
  assert.equal(site.padX, 1200);
  assert.equal(site.padZ, 0);
  assert.equal(site.padSurfaceY, UFO_CAPYTORIO_PAD_SURFACE_Y);
  assert.equal(site.disembarkX, 1200);
  assert.equal(site.disembarkZ, 4.35);
  assert.ok(UFO_CAPYTORIO_PAD_SNAP_RADIUS >= 2.0);

  // 2. Rapid universe descent preserves deep cosmic starting scales (no snapping past galaxies/solar system)
  assert.equal(resolveRapidUniverseDescentStartLog(30.0), 30.0);
  assert.equal(resolveRapidUniverseDescentStartLog(22.0), 22.0);
  assert.equal(resolveRapidUniverseDescentStartLog(7.1), 7.1);
  assert.equal(resolveRapidUniverseDescentStartLog(-5.0), UFO_ORBIT_DESCENT_START_LOG);

  // Simulate full rapid zoom from Multiverse (log 30) down to Capytorio surface approach (log 0.8)
  let logVal = resolveRapidUniverseDescentStartLog(30.0);
  let elapsedSec = 0;
  let sawGalaxyBand = false;
  let sawSolarSystemBand = false;
  let sawPlanetOrbitBand = false;
  const dt = 1 / 60;
  while (logVal > UFO_FOREST_APPROACH_LOG_METERS + 0.02 && elapsedSec < 12) {
    const speed = computeRapidUniverseDescentLogSpeed(logVal, UFO_FOREST_APPROACH_LOG_METERS);
    logVal = Math.max(UFO_FOREST_APPROACH_LOG_METERS, logVal - speed * dt);
    elapsedSec += dt;
    if (logVal <= 21.5 && logVal >= 19.0) sawGalaxyBand = true;
    if (logVal <= 13.5 && logVal >= 11.0) sawSolarSystemBand = true;
    if (logVal <= 7.2 && logVal >= 5.5) sawPlanetOrbitBand = true;
  }
  assert.ok(sawGalaxyBand, 'Rapid universe descent must visibly pass through galaxy scales');
  assert.ok(sawSolarSystemBand, 'Rapid universe descent must visibly pass through solar system scales');
  assert.ok(sawPlanetOrbitBand, 'Rapid universe descent must visibly pass through planetary orbit');
  assert.ok(
    elapsedSec >= 2.2 && elapsedSec <= 6.0,
    `Rapid universe zoom from log 30 to surface should take 2.2..6.0s, took ${elapsedSec.toFixed(2)}s`
  );

  // 3. Landing Pad deployment stays hidden during orbital descent, deploys during touchdown, and locks at 1 on disembark
  assert.equal(computeLandingPadDeployProgress01('orbital_descent', 0.5, true), 0);
  assert.equal(computeLandingPadDeployProgress01('touchdown', 0.1, true), 0);
  const midDeploy = computeLandingPadDeployProgress01('touchdown', 0.52, true);
  assert.ok(midDeploy > 0.3 && midDeploy < 0.7, `Mid touchdown deploy should animate smoothly, got ${midDeploy}`);
  assert.equal(computeLandingPadDeployProgress01('touchdown', 0.88, true), 1);
  assert.equal(computeLandingPadDeployProgress01('disembark', 0.2, true), 1);
  assert.equal(computeLandingPadDeployProgress01('orbital_descent', 0.0, false), 1);

  // 4. Full Capytorio touchdown -> disembark lands UFO squarely on Landing Pad deck and hops Capybara onto grass
  const state = createUfoFlightState('orbital_descent', site, 3.85);
  const sample = createUfoFlightSample();
  beginFinalTouchdown(state, site, site.padX, computeUfoApproachY(site.padSurfaceY, 3.85), site.padZ, 0, 3.85);
  let sawTouchdown = false;
  let sawDisembarkFinish = false;
  for (let i = 0; i < 240; i++) {
    stepUfoFlightSequence(state, 0.02, sample);
    if (sample.justTouchedDown) {
      sawTouchdown = true;
      assert.equal(
        computeLandingPadDeployProgress01('touchdown', sample.phaseProgress01, true),
        1,
        'Landing Pad must be fully deployed by the moment the UFO touches down'
      );
    }
    if (sample.justFinishedDisembark) {
      sawDisembarkFinish = true;
      break;
    }
  }
  assert.equal(sawTouchdown, true);
  assert.equal(sawDisembarkFinish, true);
  assert.equal(state.phase, 'parked_on_ground');
  assert.equal(sample.vesselX, 1200);
  assert.equal(sample.vesselZ, 0);
  assert.equal(sample.vesselY, computeUfoRestingY(UFO_CAPYTORIO_PAD_SURFACE_Y, 3.85));
  assert.equal(sample.heroX, 1200);
  assert.equal(sample.heroZ, 4.35);

  // 5. Verify UI + Engine + MeshBuilder wiring invariants
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const viewSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /rapidFromUniverse:\s*true/);
  assert.match(viewSrc, /deployLandingPadOnTouchdown:\s*!curScale\.isCapytorioOrbitalFlight/);

  const meshSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/render/CapytorioMeshBuilder.ts'),
    'utf8'
  );
  assert.match(meshSrc, /public setLandingPadDeployProgress\(progress01:\s*number\)/);
});

test('flying UFO HUD height readout, UFO-locked camera framing across all altitudes, and zero-jump continuous ascent to orbit', () => {
  // 1. Compact height formatter handles ground, meters, kilometers, and non-finite inputs cleanly
  assert.equal(formatUfoAltitudeMeters(0), '0 m');
  assert.equal(formatUfoAltitudeMeters(-5), '0 m');
  assert.equal(formatUfoAltitudeMeters(Number.NaN), '0 m');
  assert.equal(formatUfoAltitudeMeters(14.2), '14 m');
  assert.equal(formatUfoAltitudeMeters(842.7), '843 m');
  assert.equal(formatUfoAltitudeMeters(1_850), '1.9 km');
  assert.equal(formatUfoAltitudeMeters(14_520), '14.5 km');
  assert.equal(formatUfoAltitudeMeters(185_400), '185 km');
  assert.equal(formatUfoAltitudeMeters(12_610_000), '12,610 km');

  // 2. Camera pose derived directly from LIVE UFO height moves UFO smoothly from center (ground) to lower-center (-18.12 deg, matching space) at high altitude
  const baseObliquePitchRad = (68 * Math.PI) / 180;
  const livePose = createAirFlightCameraPoseScratch();
  for (const ufoY of [6, 14, 60, 250, 1_800, 5_000, 25_000, 100_000, 234_000]) {
    computeCameraPoseForUfoAltitude(ufoY, baseObliquePitchRad, livePose);
    const sinP = Math.sin(livePose.pitchRad);
    const cosP = Math.cos(livePose.pitchRad);
    const ufoAlongFwd = livePose.camGap * sinP + livePose.camDz * cosP;
    const ufoAlongUp = -livePose.camGap * cosP + livePose.camDz * sinP;
    assert.ok(
      Math.abs(ufoAlongFwd - 22.0) < 0.05,
      `Camera forward distance to UFO at y=${ufoY}m must equal space hudDist (22.0m), got ${ufoAlongFwd.toFixed(2)}m`
    );
    if (ufoY <= 16) {
      assert.ok(
        Math.abs(ufoAlongUp) <= 0.25,
        `Near ground (y=${ufoY}m), UFO should sit centered on screen, got ufoAlongUp=${ufoAlongUp.toFixed(2)}m`
      );
    } else if (ufoY >= 1_500) {
      assert.ok(
        Math.abs(ufoAlongUp - -7.2) < 0.05,
        `At high altitude (y=${ufoY}m), UFO must match space hudDrop (-7.2m), got ${ufoAlongUp.toFixed(2)}m`
      );
    }
  }

  // 3. Logarithmic climb in stepAirFlightKinematics smoothly ascends without sudden height jumps
  const site = getUfoLandingSiteSpec('capytorio');
  const state = createUfoFlightState('air_flight', site, 3.85);
  state.airPosY = site.padSurfaceY + 14.0;
  const sample = createUfoFlightSample();
  const prevY = state.airPosY;
  stepAirFlightKinematics(state, 0, 0, 50, 1 / 60, sample, site.padSurfaceY + 5_000);
  const firstFrameClimb = state.airPosY - prevY;
  assert.ok(
    firstFrameClimb > 0 && firstFrameClimb < 25,
    `Single 16ms frame climbing from 14m to 5km must smoothly accelerate without jumping hundreds of meters, climbed ${firstFrameClimb.toFixed(2)}m`
  );

  // 4. Orbital handoff log inversion reproduces the exact live camera radius with zero height jump
  const chaseBaseDist = 11.4;
  const minLogAlt = Math.log10(chaseBaseDist);
  const maxSurfaceLog = 5.22;
  for (const liveCamRadius of [1_800, 4_500, 18_000, 90_000, 150_000]) {
    const startLog = computeCapytorioOrbitHandoffLogForRadius(
      liveCamRadius,
      chaseBaseDist,
      UFO_FOREST_APPROACH_LOG_METERS,
      maxSurfaceLog
    );
    const altFrac =
      (startLog - UFO_FOREST_APPROACH_LOG_METERS) /
      (maxSurfaceLog - UFO_FOREST_APPROACH_LOG_METERS);
    const reconstructedRadius = Math.pow(
      10,
      minLogAlt + altFrac * (maxSurfaceLog - minLogAlt)
    );
    const relErr = Math.abs(reconstructedRadius - liveCamRadius) / liveCamRadius;
    assert.ok(
      relErr < 0.001,
      `Orbital handoff at ${liveCamRadius}m must match exact live camera height (<0.1% error), got ${reconstructedRadius.toFixed(1)}m`
    );
  }

  // 5. Verify inline altitude HUD in CapytorioEntityInfoPanel and PlayStyleManager air-flight culling + camera lock wiring
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const infoPanelSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
    'utf8'
  );
  assert.match(infoPanelSrc, /data-testid="ufo-altitude-readout"/);
  assert.match(infoPanelSrc, /data-testid="capytorio-view-altitude-readout"/);
  assert.match(infoPanelSrc, /viewAltitudeMeters/);
  assert.match(infoPanelSrc, /formatUfoAltitudeMeters/);
  const telemetrySrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );
  assert.doesNotMatch(telemetrySrc, /data-testid="ufo-altitude-readout"/);
  assert.doesNotMatch(telemetrySrc, /Tap Map to Fast-Travel/);

  const managerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.match(
    managerSrc,
    /this\.tickUfoAirFlight\(dt\);\s*this\.applySurfaceDrawDistanceAndCulling\(true\);/
  );
  assert.match(managerSrc, /computeCameraPoseForUfoAltitude\(/);
  assert.match(managerSrc, /computeCapytorioOrbitHandoffLogForRadius\(/);
  assert.match(managerSrc, /this\.launchIntoCosmos\([\s\S]*UFO_ORBIT_TARGET_LOG_METERS,\s*siteId,\s*liveStartLog/);
});

test('high-altitude UFO stays solid above 7 km (clipmap depthTest always ON) and flying in from orbit hands off seamlessly into high-altitude air_flight without jumping to ground', () => {
  // 1. Exact round-trip symmetry between outgoing (air_flight -> orbit) and incoming (orbit -> air_flight) altitude math
  const chaseBaseDist = 11.4;
  for (const radiusM of [1_800, 7_200, 35_000, 210_000, 1_500_000, 10_500_000]) {
    const orbitLog = computeCapytorioOrbitHandoffLogForRadius(
      radiusM,
      chaseBaseDist,
      UFO_FOREST_APPROACH_LOG_METERS,
      UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG
    );
    const backDist = computeCapytorioAirFlightDistForOrbitLog(
      orbitLog,
      chaseBaseDist,
      UFO_FOREST_APPROACH_LOG_METERS,
      UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG
    );
    const backRadiusM = backDist * 26.0;
    const relErr = Math.abs(backRadiusM - radiusM) / radiusM;
    assert.ok(
      relErr < 0.002,
      `Round-trip orbit <-> air_flight altitude at ${radiusM}m must match (<0.2%), got ${backRadiusM.toFixed(1)}m`
    );
  }

  // Descending across the unified ~11,180 km orbital boundary hands off into high-altitude low-orbit air_flight (~10,840 km), NEVER ground (~26 m)
  assert.ok(
    UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG < UFO_ORBIT_TARGET_LOG_METERS,
    'Low-orbit handoff ceiling must sit cleanly below orbital parking target (7.10) so planet transfers stay in orbit'
  );
  const boundaryDist = computeCapytorioAirFlightDistForOrbitLog(UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG - 0.002);
  const boundaryAltM = boundaryDist * 26.0;
  assert.ok(
    boundaryAltM >= 10_200_000 && boundaryAltM <= 11_200_000,
    `Orbit entry handoff must begin in high-altitude low-orbit air_flight (~10,200..11,200 km), got ${boundaryAltM.toFixed(1)}m`
  );

  // Foreground UFO remains strictly locked ahead of lens at orbital chase framing even at 11,180 km low orbit
  const highOrbitPose = computeCameraPoseForUfoAltitude(
    11_180_000,
    0.72,
    createAirFlightCameraPoseScratch()
  );
  assert.ok(
    highOrbitPose.camGap >= 21.8 && highOrbitPose.camGap <= 22.4,
    `Expected foreground UFO ~22m ahead of lens in low orbit, got ${highOrbitPose.camGap}`
  );
  assert.ok(
    highOrbitPose.ufoScreenDrop <= -7.1 && highOrbitPose.ufoScreenDrop >= -7.3,
    `Expected foreground UFO drop -7.2m in low orbit, got ${highOrbitPose.ufoScreenDrop}`
  );
  assert.ok(
    Math.abs(highOrbitPose.pitchRad - 1.54) < 0.005,
    `Expected overhead 1.54 rad pitch in low orbit, got ${highOrbitPose.pitchRad}`
  );

  // 2. beginAirFlightFromOrbit preserves high altitude and horizontal anchor without resetting to ground
  const site = getUfoLandingSiteSpec('capytorio');
  const state = createUfoFlightState('orbit_flight', site, 3.85);
  const targetAnchorX = 1480;
  const targetAnchorZ = -320;
  const startAirY = site.padSurfaceY + 226_900;
  beginAirFlightFromOrbit(state, site, targetAnchorX, targetAnchorZ, startAirY, 3.85);
  assert.equal(state.phase, 'air_flight');
  assert.equal(state.flightMode, 'local_air');
  assert.equal(state.airPosX, targetAnchorX);
  assert.equal(state.airPosZ, targetAnchorZ);
  assert.equal(state.airPosY, startAirY);

  // 3. Verify rendering depth-sorting invariants so UFO never turns transparent or disappears between 7 km and 240 km
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const clipmapSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/mapgen/CapytorioPlanetarySurfaceLayer.ts'),
    'utf8'
  );
  assert.doesNotMatch(
    clipmapSrc,
    /wantDepthTest\s*=\s*!isOrbitalComposite/,
    'Clipmap rings must never disable depthTest above 6.5 km (which paints terrain over the flying UFO)'
  );
  assert.match(clipmapSrc, /ring\.material\.depthTest\s*=\s*true/);
  assert.match(clipmapSrc, /ring\.mesh\.renderOrder\s*=\s*cfg\.renderOrder/);

  const simSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/universe/SeamlessUniverseSimulator.ts'),
    'utf8'
  );
  assert.match(simSrc, /compositeUnderCapytorioClipmap/);
  assert.match(simSrc, /stars\.renderOrder\s*=\s*-40/);
  assert.match(simSrc, /planetGlobeMesh\.renderOrder\s*=\s*compositeUnderCapytorioClipmap\s*\?\s*-25\s*:\s*-10/);

  const vesselSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/engine/ChronoVesselRig.ts'),
    'utf8'
  );
  assert.match(vesselSrc, /canopyMesh\.renderOrder\s*=\s*22/);
  assert.match(vesselSrc, /plumeLeft\.renderOrder\s*=\s*21/);

  // 4. Verify PlayStyleManager uses seamless enterAirFlightFromOrbit instead of teleporting to ground
  const managerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.match(managerSrc, /private isCapytorioOrbitAlignedForAirHandoff\(/);
  assert.match(managerSrc, /const maxOrbitPitchCap =\s*solarMapBlend > 0\.05 \|\| isCapytorioSurfaceFlight\s*\?\s*1\.54\s*:\s*1\.18/);
  assert.match(managerSrc, /const capytorioSaucerLevelBlend =/);
  assert.match(managerSrc, /const planetFocalZ = state\.airPosZ \+ liveCamPose\.lookTargetOffsetZ \* orbitFocalBlend/);
  assert.match(managerSrc, /this\.capytorioAutoLandAirDiveActive = true/);
  assert.match(managerSrc, /private enterAirFlightFromOrbit\(/);
  assert.match(managerSrc, /this\.enterAirFlightFromOrbit\(nextLog,\s*activeVelocity\)/);
  assert.match(managerSrc, /this\.enterAirFlightFromOrbit\(nextLog,\s*glideVel\)/);
  assert.match(managerSrc, /this\.enterOrbitFromAirFlight\(true\)/);
});

test('UFO flies forward (-Z nose along velocity), auto-lands over pad on zoom-in, scales walk speed with camera height, caps walk zoom, defaults to Inspect tool, and expands shadow draw distance', async () => {
  const {
    CAPYTORIO_WALK_MAX_ZOOM_DIST,
    CAPYTORIO_ZOOM_MIN_DIST,
    computeCapytorioZoomStep,
  } = await import('./UniverseScaleMath');
  const { CapytorioFactoryEngine } = await import('@capytorio/sim/CapytorioFactoryEngine');

  // 1. UFO forward orientation: local -Z nose = (-sin(yaw), -cos(yaw)) must align with travel direction
  const site = getUfoLandingSiteSpec('capytorio');
  const sample = createUfoFlightSample();
  for (const [inX, inZ, label] of [
    [0, -1, 'North'],
    [0, 1, 'South'],
    [1, 0, 'East'],
    [-1, 0, 'West'],
  ] as const) {
    const state = createUfoFlightState('air_flight', site, 3.85);
    for (let i = 0; i < 60; i++) {
      stepAirFlightKinematics(state, inX, inZ, 60, 1 / 30, sample);
    }
    const noseX = -Math.sin(sample.vesselYaw);
    const noseZ = -Math.cos(sample.vesselYaw);
    const dotForward = noseX * inX + noseZ * inZ;
    assert.ok(
      dotForward > 0.98,
      `Flying ${label}, UFO nose (-Z) must face travel direction (dot > 0.98), got ${dotForward.toFixed(3)}`
    );
    assert.ok(
      sample.vesselPitch < -0.05,
      `Flying ${label}, UFO nose (-Z) should pitch forward/down (negative pitch), got ${sample.vesselPitch.toFixed(3)}`
    );
  }

  // 2. Auto-land triggers when zooming in to ground level directly over the Landing Pad, never away or high up
  assert.equal(
    shouldAutoLandOverCapytorioPad(1200.5, -1.0, 1200, 0, 0.5, 0.45, CAPYTORIO_ZOOM_MIN_DIST, 14),
    true
  );
  assert.equal(
    shouldAutoLandOverCapytorioPad(1215, 0, 1200, 0, 0.45, 0.45, CAPYTORIO_ZOOM_MIN_DIST, 14),
    false,
    'Should not auto-land when UFO is outside the Landing Pad radius'
  );
  assert.equal(
    shouldAutoLandOverCapytorioPad(1200, 0, 1200, 0, 0.45, 0.45, CAPYTORIO_ZOOM_MIN_DIST, 85),
    false,
    'Should not auto-land while UFO is still high in the air'
  );

  // 3. Capytorio on-foot walking speed scales proportionally with zoom-out altitude up to a reasonable cap,
  // while staying well below UFO flight speed so boarding the UFO remains essential for rapid surface transit
  const speedGround = computeCapytorioWalkSpeedForAltitude(26, 10.5);
  const speedMid = computeCapytorioWalkSpeedForAltitude(160, 10.5);
  const speedHigh = computeCapytorioWalkSpeedForAltitude(1_000, 10.5);
  const speedVeryHigh = computeCapytorioWalkSpeedForAltitude(4_000, 10.5);
  assert.equal(speedGround, 10.5);
  assert.ok(speedMid > speedGround * 4.5, `Mid zoom walk speed should be >4.5x ground, got ${speedMid.toFixed(1)}`);
  assert.ok(speedHigh > speedMid * 3.0, `High zoom walk speed should scale up briskly, got ${speedHigh.toFixed(1)}`);
  assert.equal(speedVeryHigh, speedHigh, 'On-foot speed must cap at a reasonable upper limit (~24x base)');
  assert.ok(
    speedHigh * 4.0 < computeAirFlightSpeedForAltitude(1_000),
    'UFO flight must remain >4x faster than max on-foot running speed at 1 km altitude'
  );

  // 4. Walking zoom-out reaches full low-orbit globe view (~12,610 km) cleanly and NEVER jumps to orbit
  assert.ok(
    CAPYTORIO_WALK_MAX_ZOOM_DIST >= 400_000,
    `On-foot Capytorio zoom ceiling must reach full low-orbit globe framing (>= 400,000), got ${CAPYTORIO_WALK_MAX_ZOOM_DIST}`
  );
  let walkDist = 1.0;
  for (let i = 0; i < 40; i++) {
    const step = computeCapytorioZoomStep(walkDist, -0.45, false);
    assert.equal(step.launchToOrbit, false, 'Walking zoom-out must never launch to orbit');
    walkDist = step.nextDistance;
  }
  assert.equal(walkDist, CAPYTORIO_WALK_MAX_ZOOM_DIST);

  // 5. Inspect tool ('mine') is activated by default on fresh start and reset
  const factory = new CapytorioFactoryEngine();
  assert.equal(factory.selectedTool, 'mine');
  factory.equipPlaceableTool('transport_belt');
  assert.equal(factory.selectedTool, 'transport_belt');
  factory.resetToBlankStarterField();
  assert.equal(factory.selectedTool, 'mine');

  // 6. Verify expanded shadow frustum & walking Home button wiring
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const gpuSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/engine/gpu/HardwareGpuEngine.ts'),
    'utf8'
  );
  assert.match(gpuSrc, /shadowFrustumHalfExtent:\s*number\s*=\s*88/);
  const readoutSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );
  assert.match(readoutSrc, /telemetry\.mode === 'capytorio' && telemetry\.ufoFlightPhase === 'parked_on_ground'/);
});

test('Earth (Forest Games) and Capys World (Capytorio) are cleanly split into separate planets with zero Forest loading or visibility in Capytorio mode', async () => {
  const {
    CAPYTORIO_SPACE_PLANET_SPECS,
    EARTH_ORBIT_SPEC,
    ORBITAL_PLANET_IDS,
    ORBITAL_PLANET_SPECS,
    resolveOrbitalPlanetFromMarkerId,
  } = await import('./OrbitalFlightPhysics');
  const {
    OPEN_OCEAN_SEABED_Y,
    classifyDistrictAtWorldPos,
    sampleContiguousGroundY,
  } = await import('./physics/ContiguousWorldTopology');
  const { PhysicsWorldBridge } = await import('./physics/PhysicsWorldBridge');

  // 1. Earth (1.00 AU, Forest Games) and Capys World (1.24 AU, Capytorio start) are completely separate planets
  assert.deepEqual([...ORBITAL_PLANET_IDS], ['lava_world', 'earth', 'capys_world', 'swamp_world', 'zappy_world', 'penguin_world']);
  assert.equal(EARTH_ORBIT_SPEC.id, 'earth');
  assert.equal(EARTH_ORBIT_SPEC.isForestWorld, true);
  assert.equal(EARTH_ORBIT_SPEC.isCapytorioWorld, false);
  assert.equal(EARTH_ORBIT_SPEC.semiMajorAu, 1.0);
  assert.equal(CAPYTORIO_SPACE_PLANET_SPECS.capys_world.isForestWorld, false);
  assert.equal(CAPYTORIO_SPACE_PLANET_SPECS.capys_world.isCapytorioWorld, true);
  assert.equal(CAPYTORIO_SPACE_PLANET_SPECS.capys_world.hasForestHemisphere, false);
  assert.notEqual(CAPYTORIO_SPACE_PLANET_SPECS.capys_world.solarPlanetId, EARTH_ORBIT_SPEC.solarPlanetId);
  assert.ok(CAPYTORIO_SPACE_PLANET_SPECS.capys_world.semiMajorAu > EARTH_ORBIT_SPEC.semiMajorAu);
  assert.equal(resolveOrbitalPlanetFromMarkerId('marker_planet_earth'), 'earth');
  assert.equal(resolveOrbitalPlanetFromMarkerId('marker_planet_capys_world'), 'capys_world');
  assert.equal(ORBITAL_PLANET_SPECS.earth.name, 'Earth');
  assert.equal(ORBITAL_PLANET_SPECS.capys_world.name, 'Capys World');

  // 2. Topology & district classification strictly isolate Capytorio (Capys World) and Forest Games (Earth)
  const poolSpec = { x: -8.8, z: 3.0, radius: 5.5, waterY: -0.05 };
  assert.equal(sampleContiguousGroundY(-5, 42.5, poolSpec, 0, 'capytorio'), 0.0);
  assert.equal(sampleContiguousGroundY(-8.8, 3.0, poolSpec, 0, 'capytorio'), 0.0);
  assert.equal(sampleContiguousGroundY(-110, -110, poolSpec, 0, 'capytorio'), 0.0);
  assert.equal(sampleContiguousGroundY(-5000, 0, poolSpec, 0, 'capytorio'), 0.0);
  assert.equal(classifyDistrictAtWorldPos(-5, 42.5, 'capytorio'), 'capytorio');
  assert.equal(classifyDistrictAtWorldPos(-110, -110, 'capytorio'), 'capytorio');

  // In Forest mode on Earth, walking/flying east past wx=500 stays open ocean with no Capytorio continent
  assert.equal(sampleContiguousGroundY(1200, 0, poolSpec, 0, 'sanctuary'), OPEN_OCEAN_SEABED_Y);
  assert.equal(classifyDistrictAtWorldPos(1200, 0, 'sanctuary'), 'sanctuary');

  // 3. PhysicsWorldBridge in Capytorio mode stays deferred when constructed with deferWorkerInit=true and has zero Forest interference
  const deferredBridge = new PhysicsWorldBridge(true);
  assert.equal(deferredBridge.isWorkerInitialized(), false);
  deferredBridge.setHomePoolSpec(poolSpec);
  deferredBridge.syncStaticWorldColliders(
    [{ id: 'forest_tree_1', wx: -5, wz: 42.5, radius: 1.5, height: 4.5, restitution: 0.2, kind: 'tree' }],
    [{ id: 'forest_wall_1', wx: -5, wy: 0.5, wz: 42.5, halfX: 2, halfY: 2, halfZ: 2, restitution: 0.1, friction: 0.5, kind: 'wall' }],
    [{ id: 'yuzu_pad_1', wx: -5, wy: 0, wz: 42.5, radius: 3 }]
  );
  deferredBridge.setActiveDistrict('capytorio');
  const capyStep = deferredBridge.stepContiguousCharacterAndWorld(
    {
      wx: -5,
      wy: 0,
      wz: 42.5,
      vx: 0,
      vy: 0,
      vz: 0,
      desiredMoveVx: 0,
      desiredMoveVz: 0,
      radius: 0.6,
      halfHeight: 0.55,
      gravityScale: 1,
      jumpImpulseY: 0,
      dt: 1 / 60,
    },
    0,
    [{ wx: -5, wz: 42.5, angleY: 0, angularSpeed: 4, halfLen: 5 }]
  );
  assert.equal(capyStep.groundY, 0.0);
  assert.equal(capyStep.inFluid, false);
  assert.equal(capyStep.hitTreeId, null);
  assert.equal(capyStep.trampolineBoostY, 0);
  assert.equal(capyStep.hammerImpulseY, 0);
  assert.equal(capyStep.activeDistrict, 'capytorio');

  // 4. Verify PlayStyleManager strictly isolates Capytorio from Forest loading, ocean leaks & hemisphere hacks
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const managerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.doesNotMatch(managerSrc, /this\.camera\.position\.x >= 680/);
  assert.doesNotMatch(managerSrc, /this\.camera\.position\.x < 680/);
  assert.doesNotMatch(managerSrc, /this\.camera\.position\.x < 450/);
  assert.doesNotMatch(managerSrc, /public orbitToPlanetHemisphere\(/);
  assert.match(managerSrc, /const bootIntoCapytorio =/);
  assert.match(managerSrc, /new PhysicsWorldBridge\(!skipCosmic \|\| bootIntoCapytorio\)/);
  assert.match(managerSrc, /public isForestLoaded\(\): boolean/);
  assert.match(managerSrc, /public flyToOrbitalPlanet\(/);
  assert.match(managerSrc, /if \(this\.activeOrbitalPlanetId !== 'earth'\)\s*\{\s*this\.flyToOrbitalPlanet\('earth', \{ autoLand: true \}\)/);

  // 5. Verify SeamlessUniverseSimulator defines distinct Earth & Capys World planets and hides Earth's Moon on non-Earth planets
  const simSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/universe/SeamlessUniverseSimulator.ts'),
    'utf8'
  );
  assert.match(simSrc, /id: 'earth',\s*orbitalPlanetId: 'earth'/);
  assert.match(simSrc, /id: 'capys_world',\s*orbitalPlanetId: 'capys_world'/);
  assert.match(simSrc, /evaluateUniverseLayerTransitionInto\([\s\S]*?this\.focusedOrbitalPlanetId/);
  assert.match(simSrc, /public setFocusedOrbitalPlanet\(planetId: OrbitalPlanetId\): void/);
  assert.doesNotMatch(simSrc, /planetId === 'capys_world' \? this\.capyEarthBodyMat/);

  // 6. Verify CapyGameView removes legacy hemisphere toggle and wires 6-planet orbital flight (including Earth)
  const viewSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.doesNotMatch(viewSrc, /data-testid="orbit-other-side-btn"/);
  assert.doesNotMatch(viewSrc, /orbitToPlanetHemisphere\(/);
  assert.match(viewSrc, /ORBITAL_PLANET_IDS\.map\(/);
  assert.match(viewSrc, /flyToOrbitalPlanet\(/);
  assert.match(viewSrc, /data-testid="chrono-land-forest-btn"/);
  assert.match(viewSrc, /engageForestLanding\(/);
});

test('Parked UFO never auto-boards on click or [E] key; only the Board UFO button boards, and clicking the UFO on the Launch Pad consistently inspects it', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const managerSrc =
    fs.readFileSync(
      path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.join(repoRoot, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
      'utf8'
    );
  const viewSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const readoutSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );

  // PlayStyleManager must never auto-board on click/tap
  assert.doesNotMatch(
    managerSrc,
    /this\.(?:host\.)?boardParkedUfoForAirFlight\(\)/,
    'PlayStyleManager must not auto-board the UFO on surface or Capytorio clicks'
  );
  assert.match(
    managerSrc,
    /const parkedOnLaunchPad = Math\.abs\(ufoGx\) <= 1 && Math\.abs\(ufoGz\) <= 1;/,
    'Clicking the parked UFO on the Launch Pad must resolve cleanly to Landing Pad (0, 0)'
  );
  assert.match(
    managerSrc,
    /openInspectorModal: parkedOnLaunchPad/,
    'Clicking the parked UFO on the Launch Pad must open the Landing Pad inspector modal'
  );

  // CapyGameView must only call boardParkedUfoForAirFlight() from the explicit onBoardUfo button callback
  const boardCalls = viewSrc.match(/boardParkedUfoForAirFlight\(/g) ?? [];
  assert.equal(
    boardCalls.length,
    1,
    `boardParkedUfoForAirFlight() must only be called by the Board UFO button (found ${boardCalls.length} call sites)`
  );
  assert.match(readoutSrc, /data-testid="board-ufo-btn"/);
  assert.match(readoutSrc, /<span>Board UFO<\/span>/);
});

test('on-foot Home walks back to wherever the UFO is landed while in-flight Home still returns to the Landing Pad', () => {
  const originX = 1200;
  const originZ = 0;
  const scratch = createCapytorioWalkHomeTargetScratch();

  // 1. Default parked UFO on Landing Pad (0, 0)
  const padSite = getUfoLandingSiteSpec('capytorio', 0, 0, originX, originZ);
  resolveCapytorioWalkHomeTarget(padSite, originX, originZ, scratch);
  assert.equal(scratch.targetLocalX, 0);
  assert.equal(scratch.targetLocalZ, 0);
  assert.equal(scratch.disembarkLocalX, 0);
  assert.equal(scratch.disembarkLocalZ, 4.35);
  assert.equal(scratch.isOnLandingPad, true);

  // 2. UFO flown away and landed out in the field at local (100, -50)
  const state = createUfoFlightState('parked_on_ground', padSite, 3.85);
  beginAirFlightBoarding(state, padSite.disembarkX, 0, padSite.disembarkZ, 0);
  const sample = createUfoFlightSample();
  for (let i = 0; i < 60 && state.phase !== 'air_flight'; i++) {
    stepUfoFlightSequence(state, 0.1, sample);
  }
  assert.equal(state.phase, 'air_flight');
  const fieldPadX = originX + 100;
  const fieldPadZ = originZ - 50;
  const fieldDisembarkX = fieldPadX + 4.35;
  const fieldDisembarkZ = fieldPadZ;
  assert.equal(
    beginAirFlightTouchdown(state, fieldPadX, 0, fieldPadZ, fieldDisembarkX, 0, fieldDisembarkZ),
    true
  );
  for (let i = 0; i < 80 && String(state.phase) !== 'parked_on_ground'; i++) {
    stepUfoFlightSequence(state, 0.1, sample);
  }
  assert.equal(String(state.phase), 'parked_on_ground');

  resolveCapytorioWalkHomeTarget(state.site, originX, originZ, scratch);
  assert.ok(Math.abs(scratch.targetLocalX - 100) < 0.001, 'Walk-home target X must match landed UFO');
  assert.ok(Math.abs(scratch.targetLocalZ - -50) < 0.001, 'Walk-home target Z must match landed UFO');
  assert.ok(Math.abs(scratch.disembarkLocalX - 104.35) < 0.001);
  assert.ok(Math.abs(scratch.disembarkLocalZ - -50) < 0.001);
  assert.equal(scratch.isOnLandingPad, false, 'Field-landed UFO must not be classified as Landing Pad');

  // 3. Stop radius sits flush outside saucer hull collision (2.73 m) and strictly inside touch boarding range (3.35 m)
  const hullContactRadius = HERO_COLLISION_RADIUS + UFO_HULL_COLLISION_RADIUS;
  assert.ok(
    CAPYTORIO_WALK_HOME_STOP_RADIUS > hullContactRadius,
    'Stop radius must stay outside solid UFO hull collision radius'
  );
  assert.ok(
    CAPYTORIO_WALK_HOME_STOP_RADIUS < UFO_TOUCH_BOARDING_RADIUS,
    'Stop radius must land flush inside UFO touch-boarding radius so Board UFO is immediately pressable'
  );
  assert.ok(
    CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS >= CAPYTORIO_WALK_HOME_STOP_RADIUS &&
      CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS < UFO_TOUCH_BOARDING_RADIUS &&
      CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS < UFO_BOARDING_PROXIMITY_RADIUS,
    'Already-at radius must sit strictly inside UFO touch-boarding range'
  );

  // 4. PlayStyleManager uses resolveCapytorioWalkHomeTarget on foot, supports Hold-Home fast dive, and keeps Landing Pad target in air_flight
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const managerSrc =
    fs.readFileSync(
      path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.join(repoRoot, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
      'utf8'
    );
  assert.match(
    managerSrc,
    /if \(this\.ufoFlightState\.phase === 'air_flight'\) \{\s*const isCapytorio = this\.ufoFlightState\.site\.id === 'capytorio';\s*this\.ufoAirFlightTargetX = isCapytorio \? CAPYTORIO_WORLD_ORIGIN_X : CHRONO_PAD_X;\s*this\.ufoAirFlightTargetZ = isCapytorio \? CAPYTORIO_WORLD_ORIGIN_Z : CHRONO_PAD_Z;/,
    'Flying-UFO Home autopilot must still fly back to the Landing Pad (0, 0)'
  );
  assert.match(
    managerSrc,
    /public setCapytorioHomeFastDive\(active:\s*boolean\)/,
    'PlayStyleManager must expose setCapytorioHomeFastDive for Hold-Home rapid descent'
  );
  const resolveCalls = managerSrc.match(/resolveCapytorioWalkHomeTarget\(/g) ?? [];
  assert.ok(
    resolveCalls.length >= 2,
    `PlayStyleManager must use resolveCapytorioWalkHomeTarget in both flyAirFlightUfoHome and tick loop (found ${resolveCalls.length})`
  );
});

test('stepWaterSwimAnimation executes entry jump + plop splash, head-only swimming buoyancy, exit jump, and wet-dog fur shake', () => {
  const swim = createWaterSwimState();
  assert.equal(String(swim.phase), 'dry');
  assert.equal(swim.offsetY, 0);

  // 1. Entering water triggers an immediate entry leap, rises above dry ground, and emits a single plop splash
  let enterJumps = 0;
  let plopSplashes = 0;
  let maxEnterY = -Infinity;
  const dt = 0.02;
  const enterSteps = Math.ceil(WATER_SWIM_ENTER_DURATION_S / dt) + 2;
  for (let i = 0; i < enterSteps; i++) {
    stepWaterSwimAnimation(swim, true, true, dt, -0.2, 1.0);
    if (swim.eventEnterJump) enterJumps++;
    if (swim.eventPlopSplash) plopSplashes++;
    if (swim.offsetY > maxEnterY) maxEnterY = swim.offsetY;
    if (String(swim.phase) === 'swimming') break;
  }
  assert.equal(enterJumps, 1, 'Entering water must emit exactly 1 entry jump event');
  assert.equal(plopSplashes, 1, 'Entry dive must emit exactly 1 plop splash event');
  assert.ok(maxEnterY > 0.65, `Entry jump must arc clearly upward before plunging, peak=${maxEnterY.toFixed(2)}m`);
  assert.equal(String(swim.phase), 'swimming', 'After entry dive finishes, state must enter swimming');

  // 2. While swimming, torso is submerged so only the head pokes above water and moving emits wake ripples
  let wakeSplashes = 0;
  const expectedSubmergedY = -0.2 + WATER_SWIM_HEAD_ONLY_SUBMERSION_M;
  for (let i = 0; i < 40; i++) {
    stepWaterSwimAnimation(swim, true, true, dt, -0.2, 1.0);
    if (swim.eventWakeSplash) wakeSplashes++;
    assert.ok(
      Math.abs(swim.offsetY - expectedSubmergedY) < 0.22,
      `Swimming Y (${swim.offsetY.toFixed(2)}) must stay submerged near head-only buoyancy (${expectedSubmergedY.toFixed(2)})`
    );
    assert.ok(swim.pitchRad < -0.1, 'Swimming pose must hold nose gently up above the waterline');
  }
  assert.ok(wakeSplashes >= 2, `Moving through water must emit periodic wake splash droplets (got ${wakeSplashes})`);

  // 3. Stepping onto dry land triggers an exit leap arcing above dry ground and transitions into wet-dog shake
  let exitJumps = 0;
  let shakeStarts = 0;
  let maxExitY = -Infinity;
  const exitSteps = Math.ceil(WATER_SWIM_EXIT_DURATION_S / dt) + 2;
  for (let i = 0; i < exitSteps; i++) {
    stepWaterSwimAnimation(swim, false, true, dt, -0.2, 1.0);
    if (swim.eventExitJump) exitJumps++;
    if (swim.eventShakeStart) shakeStarts++;
    if (swim.offsetY > maxExitY) maxExitY = swim.offsetY;
    if (String(swim.phase) === 'shaking_off') break;
  }
  assert.equal(exitJumps, 1, 'Exiting water must emit 1 exit jump event');
  assert.ok(maxExitY > 0.35, `Exit leap must arc above dry ground, peak=${maxExitY.toFixed(2)}m`);
  assert.equal(String(swim.phase), 'shaking_off', 'Landing on shore must transition directly into wet-dog fur shake');
  assert.equal(shakeStarts, 1, 'Wet-dog fur shake must emit 1 shake start audio event');

  // 4. Wet-dog shake performs a subtle axial body roll both ways (no separate head sway) and flings water droplets, then returns to dry
  let shakeBursts = 0;
  let minRoll = Infinity;
  let maxRoll = -Infinity;
  let maxHeadRoll = 0;
  let maxEarFlap = 0;
  const shakeSteps = Math.ceil(WATER_SWIM_SHAKE_DURATION_S / dt) + 4;
  for (let i = 0; i < shakeSteps; i++) {
    stepWaterSwimAnimation(swim, false, false, dt, -0.2, 1.0);
    if (swim.eventShakeDroplets) shakeBursts++;
    if (swim.rollRad < minRoll) minRoll = swim.rollRad;
    if (swim.rollRad > maxRoll) maxRoll = swim.rollRad;
    maxHeadRoll = Math.max(maxHeadRoll, Math.abs(swim.headRollRad));
    maxEarFlap = Math.max(maxEarFlap, Math.abs(swim.earFlapRad));
    if (String(swim.phase) === 'dry') break;
  }
  assert.equal(String(swim.phase), 'dry', 'After wet-dog shake completes, state must settle cleanly to dry');
  assert.equal(swim.offsetY, 0);
  assert.equal(swim.rollRad, 0);
  assert.equal(swim.headRollRad, 0);
  assert.ok(
    minRoll < -0.15 && maxRoll > 0.15 && Math.abs(minRoll) <= 0.26 && maxRoll <= 0.26,
    `Body must perform a subtle axial roll both ways (${minRoll.toFixed(2)}..${maxRoll.toFixed(2)})`
  );
  assert.equal(maxHeadRoll, 0, 'Head must not add extra side-to-side sway during axial wet-dog roll');
  assert.ok(maxEarFlap > 0.2 && maxEarFlap <= 0.36, `Ears must flutter subtly during roll (max ${maxEarFlap.toFixed(2)})`);
  assert.ok(shakeBursts >= 4, `Wet-dog shake must fling multiple radial water droplet bursts (got ${shakeBursts})`);

  // 5. Re-entering water mid-shake immediately jumps back in cleanly, and resetWaterSwimState clears all fields
  stepWaterSwimAnimation(swim, true, true, dt, -0.2, 1.0);
  assert.equal(String(swim.phase), 'entering_jump');
  resetWaterSwimState(swim);
  assert.equal(String(swim.phase), 'dry');
  assert.equal(swim.offsetY, 0);
});

test('stepUndergroundBeltTransit travels smoothly at exact belt item speed and aborts safely if exit tunnel is deconstructed or escaped', () => {
  const transit = createUndergroundBeltTransitState();
  assert.equal(transit.active, false);

  // 1. Begin a 10m (5-tile) underground transit at Yellow belt item speed (3.75 m/s -> ~2.67s)
  const started = beginUndergroundBeltTransit(
    transit,
    101,
    102,
    0,
    0,
    5,
    0,
    0,
    0,
    10,
    0,
    1,
    3.75
  );
  assert.equal(started, true);
  assert.equal(transit.active, true);

  // After a single 0.05s frame, MUST NOT instantly jump to the end (travels ~0.1875m)
  stepUndergroundBeltTransit(transit, 0.05, true, false);
  assert.equal(transit.active, true, 'Must travel smoothly over time rather than teleporting on frame 1');
  assert.ok(
    transit.localX > 0.1 && transit.localX < 0.35,
    `Expected ~0.1875m progress after 0.05s at 3.75 m/s, got ${transit.localX.toFixed(3)}m`
  );
  assert.ok(transit.offsetY < 0, 'Must dip downward into entry tunnel hood');
  assert.ok(transit.pitchRad > 0.1, 'Must pitch nose-down cleanly into entry ramp');

  // Must disappear completely underground within <= 1.0m of entry hood (never poking head past back of hood)
  let hiddenAtDist = Infinity;
  let sawHidden = false;
  let elapsed = 0.05;
  while (transit.active && elapsed < 4.0) {
    stepUndergroundBeltTransit(transit, 0.05, true, false);
    elapsed += 0.05;
    if (transit.hiddenUnderground) {
      sawHidden = true;
      if (hiddenAtDist === Infinity) hiddenAtDist = transit.traveledM;
    }
  }
  assert.equal(sawHidden, true, 'Must tuck underground during the middle buried span');
  assert.ok(
    hiddenAtDist <= 1.0,
    `Must disappear underground within 1.0m inside the entrance hood (hid at ${hiddenAtDist.toFixed(2)}m)`
  );
  assert.equal(transit.active, false);
  assert.equal(transit.justExited, true);
  assert.equal(transit.justAborted, false);
  assert.equal(transit.hiddenUnderground, false);
  assert.equal(transit.offsetY, 0);
  assert.ok(Math.abs(transit.localX - 10) < 0.001, 'Must emerge cleanly at exit localX');
  assert.ok(
    elapsed >= 2.55 && elapsed <= 2.85,
    `10m at 3.75 m/s must take ~2.67s (got ${elapsed.toFixed(2)}s)`
  );

  // 2. Exit tunnel deconstructed mid-transit -> immediate safe abort (never stuck underground!)
  beginUndergroundBeltTransit(transit, 101, 102, 0, 0, 5, 0, 0, 0, 10, 0, 1, 3.75);
  for (let i = 0; i < 20; i++) {
    stepUndergroundBeltTransit(transit, 0.05, true, false);
  }
  assert.equal(transit.active, true);
  assert.equal(transit.hiddenUnderground, true);

  // Deconstruct exit -> exitStillValid becomes false
  stepUndergroundBeltTransit(transit, 0.05, false, false);
  assert.equal(transit.active, false, 'Must immediately exit underground transit when exit tunnel is deconstructed');
  assert.equal(transit.justAborted, true);
  assert.equal(transit.hiddenUnderground, false, 'Must immediately restore visibility on abort');
  assert.equal(transit.offsetY, 0, 'Must immediately return to surface Y=0 on abort');

  // 3. Emergency Jump/escape (forceEject = true) also aborts cleanly to surface
  beginUndergroundBeltTransit(transit, 101, 102, 0, 0, 5, 0, 0, 0, 10, 0, 1, 7.5);
  stepUndergroundBeltTransit(transit, 0.25, true, false);
  assert.equal(transit.active, true);
  stepUndergroundBeltTransit(transit, 0.05, true, true);
  assert.equal(transit.active, false);
  assert.equal(transit.justAborted, true);
  assert.equal(transit.hiddenUnderground, false);
  resetUndergroundBeltTransitState(transit);
  assert.equal(transit.active, false);
});

test('Playful idle inserter hero pickup state machine: reaches, lifts in polar arc, sets down cleanly, and aborts safely on move or demolish', () => {
  assert.equal(CAPYTORIO_INSERTER_IDLE_GRAB_DELAY_SEC, 5.0);

  const pickup = createInserterHeroPickupState();
  // East-facing inserter at (10, 0), hero idling on West pickup tile (8, 0), empty drop tile at East (12, 0)
  const started = beginInserterHeroPickup(
    pickup,
    77,
    5,
    0,
    1,
    1,
    10,
    0,
    8,
    0,
    0,
    12,
    0,
    1.0
  );
  assert.equal(started, true);
  assert.equal(pickup.active, true);
  assert.equal(pickup.phase, 'reaching');
  assert.equal(pickup.holdingHero, false);

  let sawGrabbed = false;
  let sawPeakLift = 0;
  let sawDropped = false;
  let elapsed = 0;

  while (pickup.active && elapsed < 3.0) {
    stepInserterHeroPickup(pickup, 0.04, true, false);
    elapsed += 0.04;
    if (pickup.justGrabbed) {
      sawGrabbed = true;
      assert.equal(pickup.holdingHero, true);
      assert.equal(pickup.jawClamped, true);
    }
    if (pickup.holdingHero && pickup.heroOffsetY > sawPeakLift) {
      sawPeakLift = pickup.heroOffsetY;
    }
    if (pickup.justDropped) {
      sawDropped = true;
      assert.equal(pickup.holdingHero, false, 'Player must regain freedom immediately upon drop');
      assert.equal(pickup.jawClamped, false);
      assert.ok(Math.abs(pickup.heroLocalX - 12) < 0.001, 'Must set Capybara down on empty drop tile X');
      assert.ok(Math.abs(pickup.heroLocalZ - 0) < 0.001, 'Must set Capybara down on empty drop tile Z');
      assert.equal(pickup.phase, 'returning', 'Empty arm smoothly returns after releasing hero');
    }
  }

  assert.equal(sawGrabbed, true, 'Must clamp and lift Capybara after reaching');
  assert.ok(sawPeakLift > 0.9, `Must lift Capybara visibly off the ground (peak ${sawPeakLift.toFixed(2)}m)`);
  assert.equal(sawDropped, true, 'Must drop Capybara cleanly onto empty destination tile');
  assert.equal(pickup.active, false, 'Must finish returning to idle cleanly');
  assert.equal(pickup.phase, 'idle');

  // 2. Player moves during carrying -> immediately releases & aborts cleanly (never trapped!)
  beginInserterHeroPickup(pickup, 77, 5, 0, 1, 1, 10, 0, 8, 0, 0, 12, 0, 1.0);
  for (let i = 0; i < 12; i++) {
    stepInserterHeroPickup(pickup, 0.05, true, false);
  }
  assert.equal(pickup.holdingHero, true);
  stepInserterHeroPickup(pickup, 0.05, true, true);
  assert.equal(pickup.active, false);
  assert.equal(pickup.holdingHero, false);
  assert.equal(pickup.justAborted, true);
  assert.equal(pickup.heroOffsetY, 0);

  // 3. Inserter demolished mid-carry -> immediate safe abort
  beginInserterHeroPickup(pickup, 78, 5, 0, 1, 2, 10, 0, 6, 0, 0, 14, 0, 1.0);
  for (let i = 0; i < 12; i++) {
    stepInserterHeroPickup(pickup, 0.05, true, false);
  }
  assert.equal(pickup.holdingHero, true);
  stepInserterHeroPickup(pickup, 0.05, false, false);
  assert.equal(pickup.active, false);
  assert.equal(pickup.justAborted, true);

  // 4. Player walks away during reaching -> arm retracts gracefully without aborting or grabbing
  beginInserterHeroPickup(pickup, 79, 5, 0, 1, 1, 10, 0, 8, 0, 0, 12, 0, 1.0);
  stepInserterHeroPickup(pickup, 0.05, true, false);
  assert.equal(pickup.phase, 'reaching');
  stepInserterHeroPickup(pickup, 0.05, true, true);
  assert.equal(pickup.phase, 'returning');
  assert.equal(pickup.holdingHero, false);
  assert.equal(pickup.justAborted, false);
  resetInserterHeroPickupState(pickup);
  assert.equal(pickup.active, false);
});

test('1:1 planet anchor orientation lock, natural gravity-turn orbital insertion, peaceful inertial LEO/HEO piloting, and supersonic re-entry heat resistance', async () => {
  const THREE = await import('three');
  const { buildSurfaceAnchorUpQuaternion } = await import('@universe/SeamlessUniverseSimulator');
  const {
    CAPYTORIO_PLANET_PHYSICAL_RADIUS_M,
    CAPYTORIO_PLANET_TILES_PER_RAD,
    LEO_CIRCULAR_ORBIT_SPEED_MPS,
    computeAtmosphereDensity01,
    computeCircularOrbitalSpeedMps,
    computeKeplerianOrbitAngularSpeed,
    createOrbitalNavigationState,
    evaluateGravityTurnPitchTarget,
    resetOrbitalNavigationState,
    stepOrbitalAndReentryPhysics,
  } = await import('./OrbitalFlightPhysics');

  // 1. Exact orthonormal planet anchor quaternion aligns (east -> +X, normal -> +Y, south -> +Z) with zero twist
  const latRad = (22.5 * Math.PI) / 180;
  const lonRad = (42.0 * Math.PI) / 180;
  const normal = new THREE.Vector3(
    Math.cos(latRad) * Math.sin(lonRad),
    Math.sin(latRad),
    Math.cos(latRad) * Math.cos(lonRad)
  ).normalize();
  const east = new THREE.Vector3(Math.cos(lonRad), 0, -Math.sin(lonRad)).normalize();
  const south = new THREE.Vector3().crossVectors(east, normal).normalize();

  const upQuat = buildSurfaceAnchorUpQuaternion(east, normal, south);
  const alignedEast = east.clone().applyQuaternion(upQuat);
  const alignedUp = normal.clone().applyQuaternion(upQuat);
  const alignedSouth = south.clone().applyQuaternion(upQuat);

  assert.ok(alignedEast.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6, 'Planet east must align exactly to +X');
  assert.ok(alignedUp.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6, 'Planet anchor normal must align exactly to +Y');
  assert.ok(alignedSouth.distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-6, 'Planet south must align exactly to +Z');
  assert.ok(
    Math.abs(CAPYTORIO_PLANET_PHYSICAL_RADIUS_M / 2.5 - CAPYTORIO_PLANET_TILES_PER_RAD) < 1e-3,
    'Physical sphere tiles/radian must match 2.5m tile size exactly'
  );

  // 2. Gravity-turn pitchover sweeps smoothly from overhead atmosphere -> curved-horizon LEO -> serene HEO
  const lowAtmoPitch = evaluateGravityTurnPitchTarget(4.1, true);
  const karmanPitch = evaluateGravityTurnPitchTarget(5.15, true);
  const leoPitch = evaluateGravityTurnPitchTarget(6.25, true);
  const heoPitch = evaluateGravityTurnPitchTarget(7.2, true);
  assert.ok(lowAtmoPitch > 1.2 && lowAtmoPitch < 1.45, `Mid-atmosphere pitch should stay clear (${lowAtmoPitch.toFixed(2)})`);
  assert.ok(karmanPitch < lowAtmoPitch && karmanPitch > leoPitch, 'Kármán pitchover must sit smoothly between atmo and LEO');
  assert.ok(leoPitch > 0.36 && leoPitch < 0.52, `LEO pitch should frame curved horizon (${leoPitch.toFixed(2)})`);
  assert.ok(heoPitch <= leoPitch && heoPitch >= 0.30, `HEO pitch should settle serenely (${heoPitch.toFixed(2)})`);

  // 3. Peaceful Keplerian prograde orbit drift is faster in LEO than HEO and exact 0 in deep space
  const leoDrift = computeKeplerianOrbitAngularSpeed(5.8);
  const heoDrift = computeKeplerianOrbitAngularSpeed(7.2);
  const deepSpaceDrift = computeKeplerianOrbitAngularSpeed(9.5);
  assert.ok(leoDrift > heoDrift && heoDrift > 0.005, 'Keplerian orbital drift must slow smoothly with altitude');
  assert.equal(deepSpaceDrift, 0, 'Deep space outside planetary gravity well must have zero planetary drift');
  assert.ok(computeCircularOrbitalSpeedMps(5.4) > 7_000, 'LEO circular orbital velocity should exceed 7 km/s');
  assert.equal(computeAtmosphereDensity01(200_000), 0, 'Vacuum above Kármán interface must have zero density');
  assert.ok(computeAtmosphereDensity01(55_000) > computeAtmosphereDensity01(95_000), 'Atmosphere density increases smoothly downward');

  // 4. Inertial orbital steering ramps smoothly & settles into tranquil prograde cruise when released
  const nav = createOrbitalNavigationState();
  for (let i = 0; i < 40; i++) {
    stepOrbitalAndReentryPhysics(
      nav,
      {
        logScaleMeters: 6.1,
        altitudeMeters: 1_250_000,
        verticalSpeedMps: 0,
        steerX: 1,
        steerZ: 0,
        isOrbitalAscent: false,
        isAutoLanding: false,
        isPlanetaryOrbit: true,
        isCapytorioContext: true,
        isHemisphereSlewing: false,
        idleLookMs: 0,
      },
      0.03
    );
  }
  const peakManualYawVel = nav.yawVel;
  assert.ok(peakManualYawVel < -0.5, `Manual right steer should smoothly build orbital yaw velocity (${peakManualYawVel.toFixed(3)})`);
  assert.ok(Math.abs(nav.bankRoll) > 0.12, 'UFO should visibly bank during orbital turn');

  for (let i = 0; i < 120; i++) {
    stepOrbitalAndReentryPhysics(
      nav,
      {
        logScaleMeters: 6.1,
        altitudeMeters: 1_250_000,
        verticalSpeedMps: 0,
        steerX: 0,
        steerZ: 0,
        isOrbitalAscent: false,
        isAutoLanding: false,
        isPlanetaryOrbit: true,
        isCapytorioContext: true,
        isHemisphereSlewing: false,
        idleLookMs: 2500,
      },
      0.03
    );
  }
  assert.ok(
    Math.abs(nav.yawVel - -nav.keplerianDriftRadPerSec) < 0.015,
    `Releasing controls in LEO must settle smoothly into Keplerian prograde drift (got ${nav.yawVel.toFixed(4)} vs ${(-nav.keplerianDriftRadPerSec).toFixed(4)})`
  );
  assert.equal(nav.reentryHeat01, 0, 'Vacuum orbit must have zero re-entry heat');

  // 5. Supersonic atmospheric re-entry at orbital velocity (~7.78 km/s) from 160 km -> 8 km
  resetOrbitalNavigationState(nav);
  nav.orbitalSpeedMps = LEO_CIRCULAR_ORBIT_SPEED_MPS;
  let maxHeat = 0;
  let minDescentScale = 1;
  let sawPeakHeatingPhase = false;
  let altM = 160_000;
  for (let step = 0; step < 300; step++) {
    const dt = 0.05;
    const prevAlt = altM;
    if (altM > 8_000) {
      altM = Math.max(8_000, altM * Math.pow(10, -0.18 * nav.descentResistanceScale * dt));
    }
    const vertSpeedMps = (altM - prevAlt) / dt;
    stepOrbitalAndReentryPhysics(
      nav,
      {
        logScaleMeters: Math.log10(altM),
        altitudeMeters: altM,
        verticalSpeedMps: vertSpeedMps,
        steerX: 0,
        steerZ: 0,
        isOrbitalAscent: false,
        isAutoLanding: false,
        isPlanetaryOrbit: true,
        isCapytorioContext: true,
        isHemisphereSlewing: false,
        idleLookMs: 2000,
      },
      dt
    );
    if (nav.reentryHeat01 > maxHeat) maxHeat = nav.reentryHeat01;
    if (nav.descentResistanceScale < minDescentScale) minDescentScale = nav.descentResistanceScale;
    if (nav.phase === 'peak_heating') sawPeakHeatingPhase = true;
  }
  assert.ok(altM <= 12_000, `Re-entry trajectory must reach lower atmosphere (ended at ${altM.toFixed(0)} m)`);
  assert.ok(maxHeat >= 0.55, `Orbital re-entry must reach vivid peak plasma heating (got ${maxHeat.toFixed(3)})`);
  assert.ok(minDescentScale <= 0.72, `Supersonic atmospheric resistance must cushion plunge velocity (got ${minDescentScale.toFixed(3)})`);
  assert.equal(sawPeakHeatingPhase, true, 'Orbital re-entry must pass through peak_heating regime');
  assert.ok(nav.orbitalSpeedMps < 500, `Aerobraking must bleed orbital velocity down below 500 m/s by 8 km (got ${nav.orbitalSpeedMps.toFixed(1)} m/s)`);
  assert.ok(nav.reentryHeat01 < 0.25, `Hull must cool smoothly after aerobraking into dense lower air (got ${nav.reentryHeat01.toFixed(3)})`);

  // 6. Verify ChronoVesselRig & AudioService re-entry hooks exist
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const vesselSrc = fs.readFileSync(path.join(repoRoot, 'src/capygame/engine/ChronoVesselRig.ts'), 'utf8');
  assert.match(vesselSrc, /public setReentryHeat\(/);
  assert.match(vesselSrc, /reentryBowShockMesh/);
  const audioSrc = fs.readFileSync(path.join(repoRoot, 'src/capygame/services/AudioService.ts'), 'utf8');
  assert.match(audioSrc, /public updateReentryAudio\(/);
});

test('Orbital UFO landing into Capytorio keeps PhysicsWorldBridge activeDistrict synced so hero stays grounded at y=0 (never sinking to -1.65m ocean seabed)', async () => {
  const { PhysicsWorldBridge } = await import('./physics/PhysicsWorldBridge');
  // 1. Reproduce the exact failure mode: stepping at Capytorio origin (1200, 0, 4.35)
  //    while activeDistrict is stale ('sanctuary') drops hero below Dry Dirt toward OPEN_OCEAN_SEABED_Y (-1.65m),
  //    whereas syncing activeDistrict='capytorio' keeps hero cleanly grounded at y=0.
  const bridge = new PhysicsWorldBridge();
  try {
    let wyStale = 0;
    let vyStale = 0;
    for (let i = 0; i < 60; i++) {
      const step = bridge.stepContiguousCharacterAndWorld(
        {
          wx: 1200,
          wy: wyStale,
          wz: 4.35,
          vx: 0,
          vy: vyStale,
          vz: 0,
          desiredMoveVx: 0,
          desiredMoveVz: 0,
          radius: 0.68,
          halfHeight: 0.25,
          gravityScale: 1,
          jumpImpulseY: 0,
          dt: 1 / 60,
        },
        0,
        []
      );
      wyStale = step.wy;
      vyStale = step.vy;
    }
    assert.ok(
      wyStale <= -1.2,
      `Stale 'sanctuary' district at wx=1200 reproduces seabed sinking (got wy=${wyStale.toFixed(3)})`
    );

    // Now sync activeDistrict='capytorio' and verify hero stays strictly on top of Dry Dirt at y=0
    bridge.setActiveDistrict('capytorio');
    let wyCapy = 0;
    let vyCapy = 0;
    for (let i = 0; i < 60; i++) {
      const step = bridge.stepContiguousCharacterAndWorld(
        {
          wx: 1200 + i * 0.1,
          wy: wyCapy,
          wz: 4.35,
          vx: 0,
          vy: vyCapy,
          vz: 0,
          desiredMoveVx: 6,
          desiredMoveVz: 0,
          radius: 0.68,
          halfHeight: 0.25,
          gravityScale: 1,
          jumpImpulseY: 0,
          dt: 1 / 60,
        },
        0,
        []
      );
      wyCapy = step.wy;
      vyCapy = step.vy;
      assert.equal(step.wy, 0, 'Capytorio hero must never sink below y=0 Dry Dirt');
      assert.equal(step.grounded, true);
      assert.equal(step.inFluid, false);
      assert.equal(step.activeDistrict, 'capytorio');
    }
  } finally {
    bridge.dispose();
  }

  // 2. Static invariant: every orbital/touchdown/tick path in PlayStyleManager and CapytorioPlayController
  //    must synchronize physicsBridge.setActiveDistrict(...) so activeDistrict can never drift from currentMode.
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const managerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const controllerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
    'utf8'
  );

  const touchdownIdx = managerSrc.indexOf('beginSurfaceTouchdownFromDescent(');
  assert.ok(touchdownIdx >= 0);
  const touchdownBody = managerSrc.slice(touchdownIdx, touchdownIdx + 1600);
  assert.match(touchdownBody, /this\.physicsBridge\?\.setActiveDistrict\(targetMode\)/);

  const unifiedTickIdx = managerSrc.indexOf('private tickContiguousUnifiedWorld(');
  assert.ok(unifiedTickIdx >= 0);
  const unifiedTickBody = managerSrc.slice(unifiedTickIdx, unifiedTickIdx + 300);
  assert.match(unifiedTickBody, /this\.physicsBridge\?\.setActiveDistrict\(this\.currentMode\)/);

  assert.match(
    controllerSrc,
    /this\.host\.physicsBridge\.setActiveDistrict\('capytorio'\);\s*const phys = this\.host\.physicsBridge\.stepContiguousCharacterAndWorld/
  );
});

test('6-planet CapySol specs (Earth + 5 Space Age worlds), 3-phase interplanetary UFO transfers & pressure-scaled atmospheric re-entry', async () => {
  const {
    CAPYTORIO_PLANET_IDS,
    CAPYTORIO_SPACE_PLANET_SPECS,
    INTERPLANETARY_ARRIVAL_ORBIT_LOG,
    ORBITAL_PLANET_IDS,
    ORBITAL_PLANET_SPECS,
    createInterplanetaryFlightState,
    createOrbitalNavigationState,
    resolveCapytorioPlanetFromMarkerId,
    resolveOrbitalPlanetFromMarkerId,
    startInterplanetaryTransfer,
    stepInterplanetaryTransfer,
    stepOrbitalAndReentryPhysics,
  } = await import('./OrbitalFlightPhysics.ts');

  // 1. All 5 Space Age planets & Earth have monotonically increasing AU orbits, clean markers, and zero Forest hemisphere on Capys World
  assert.deepEqual([...CAPYTORIO_PLANET_IDS], ['lava_world', 'capys_world', 'swamp_world', 'zappy_world', 'penguin_world']);
  assert.deepEqual([...ORBITAL_PLANET_IDS], ['lava_world', 'earth', 'capys_world', 'swamp_world', 'zappy_world', 'penguin_world']);
  let prevAu = 0;
  for (const pid of ORBITAL_PLANET_IDS) {
    const spec = ORBITAL_PLANET_SPECS[pid];
    assert.ok(spec.semiMajorAu > prevAu, `${pid} semiMajorAu should increase outward from sun`);
    prevAu = spec.semiMajorAu;
    assert.equal(resolveOrbitalPlanetFromMarkerId(spec.solarMarkerId), pid);
    assert.equal(spec.hasForestHemisphere, false);
    assert.equal(spec.isForestWorld, pid === 'earth');
    assert.equal(spec.isCapytorioWorld, pid !== 'earth');
  }
  for (const pid of CAPYTORIO_PLANET_IDS) {
    const spec = CAPYTORIO_SPACE_PLANET_SPECS[pid];
    assert.equal(resolveCapytorioPlanetFromMarkerId(spec.solarMarkerId), pid);
    assert.equal(spec.hasForestHemisphere, false);
  }
  assert.equal(CAPYTORIO_SPACE_PLANET_SPECS.lava_world.lavaEmissiveStrength, 1.0);
  assert.equal(CAPYTORIO_SPACE_PLANET_SPECS.lava_world.liquidKind, 'lava');
  assert.equal(CAPYTORIO_SPACE_PLANET_SPECS.zappy_world.liquidKind, 'heavy_oil');
  assert.equal(CAPYTORIO_SPACE_PLANET_SPECS.penguin_world.liquidKind, 'ammonia');

  // 2. Interplanetary transfer progresses departure_burn -> heliocentric_cruise (midpoint swap) -> orbital_capture -> arrived
  //    Verify both Capytorio-to-Capytorio (capys_world -> lava_world) AND Capytorio-to-Earth (capys_world -> earth) UFO transfers
  for (const [fromP, toP] of [
    ['capys_world', 'lava_world'],
    ['capys_world', 'earth'],
    ['earth', 'capys_world'],
  ] as const) {
    const transfer = createInterplanetaryFlightState();
    startInterplanetaryTransfer(transfer, fromP, toP, 7.1, INTERPLANETARY_ARRIVAL_ORBIT_LOG);
    assert.equal(transfer.active, true);
    assert.equal(transfer.phase, 'departure_burn');
    assert.equal(transfer.fromPlanet, fromP);
    assert.equal(transfer.toPlanet, toP);

    let sawDeparture = false;
    let sawCruise = false;
    let sawCapture = false;
    let swapCount = 0;
    let peakLog = 0;
    let arrived = false;
    for (let i = 0; i < 400; i++) {
      stepInterplanetaryTransfer(transfer, 0.02);
      peakLog = Math.max(peakLog, transfer.currentLogScale);
      const phase: string = transfer.phase;
      if (phase === 'departure_burn') sawDeparture = true;
      if (phase === 'heliocentric_cruise') sawCruise = true;
      if (phase === 'orbital_capture') sawCapture = true;
      if (transfer.justSwappedPlanet) {
        swapCount++;
        assert.ok(
          transfer.currentLogScale >= 11.0,
          `Planet globe swap must happen high in heliocentric cruise (>= 11.0), got ${transfer.currentLogScale}`
        );
      }
      if (transfer.justArrivedInOrbit) {
        arrived = true;
        break;
      }
    }
    assert.equal(sawDeparture, true);
    assert.equal(sawCruise, true);
    assert.equal(sawCapture, true);
    assert.equal(swapCount, 1, `Planet surface swap must fire exactly once at midpoint (${fromP} -> ${toP})`);
    assert.equal(arrived, true, `Transfer must arrive in orbit (${fromP} -> ${toP})`);
    assert.equal(transfer.active, false);
    assert.equal(transfer.solarFocusT, 1.0);
    assert.ok(peakLog >= 11.35, `Expected heliocentric cruise peak >= 11.35, got ${peakLog}`);
    assert.ok(Math.abs(transfer.currentLogScale - INTERPLANETARY_ARRIVAL_ORBIT_LOG) < 1e-4);
  }

  // 3. Atmospheric re-entry convective heating & aerobraking drag scale physically with planet pressure (Lava World 4000 hPa > Penguin World 300 hPa)
  const navVulcanus = createOrbitalNavigationState();
  const navAquilo = createOrbitalNavigationState();
  navVulcanus.orbitalSpeedMps = 7500;
  navAquilo.orbitalSpeedMps = 7500;
  let peakHeatVulcanus = 0;
  let peakHeatAquilo = 0;
  let peakDragVulcanus = 0;
  let peakDragAquilo = 0;
  for (let i = 0; i < 20; i++) {
    stepOrbitalAndReentryPhysics(
      navVulcanus,
      {
        logScaleMeters: 4.94,
        altitudeMeters: 88_000,
        verticalSpeedMps: -2200,
        steerX: 0,
        steerZ: 0,
        isOrbitalAscent: false,
        isAutoLanding: true,
        isPlanetaryOrbit: true,
        isCapytorioContext: true,
        isHemisphereSlewing: false,
        idleLookMs: 1000,
        atmospherePressureHpa: CAPYTORIO_SPACE_PLANET_SPECS.lava_world.pressureHpa,
      },
      0.05
    );
    stepOrbitalAndReentryPhysics(
      navAquilo,
      {
        logScaleMeters: 4.94,
        altitudeMeters: 88_000,
        verticalSpeedMps: -2200,
        steerX: 0,
        steerZ: 0,
        isOrbitalAscent: false,
        isAutoLanding: true,
        isPlanetaryOrbit: true,
        isCapytorioContext: true,
        isHemisphereSlewing: false,
        idleLookMs: 1000,
        atmospherePressureHpa: CAPYTORIO_SPACE_PLANET_SPECS.penguin_world.pressureHpa,
      },
      0.05
    );
    peakHeatVulcanus = Math.max(peakHeatVulcanus, navVulcanus.reentryHeat01);
    peakHeatAquilo = Math.max(peakHeatAquilo, navAquilo.reentryHeat01);
    peakDragVulcanus = Math.max(peakDragVulcanus, navVulcanus.aerobrakeDrag01);
    peakDragAquilo = Math.max(peakDragAquilo, navAquilo.aerobrakeDrag01);
  }
  assert.ok(
    peakHeatVulcanus > peakHeatAquilo + 0.15,
    `Dense Lava World (4000 hPa) must heat more intensely than thin Penguin World (300 hPa): lava_world=${peakHeatVulcanus.toFixed(3)}, penguin_world=${peakHeatAquilo.toFixed(3)}`
  );
  assert.ok(
    peakDragVulcanus > peakDragAquilo * 3.0,
    `Dense Lava World (4000 hPa) must exert much stronger aerobraking drag than thin Penguin World (300 hPa): lava_world=${peakDragVulcanus.toFixed(3)}, penguin_world=${peakDragAquilo.toFixed(3)}`
  );
});

test('tutorial interactive proximity allows nearby roaming, auto-pauses when walking too far, and auto-resumes when returning and staying idle', () => {
  const state = createTutorialInteractiveProximityState();

  // 1. No manual input while running -> autopilot
  assert.equal(
    stepTutorialInteractiveProximity(state, 'running', false, false, 6, 0.05),
    'autopilot'
  );

  // 2. Manual movement within pause radius keeps tutorial running
  assert.equal(
    stepTutorialInteractiveProximity(state, 'running', true, false, 12, 0.05),
    'manual_move_while_running'
  );
  assert.equal(state.playerManualRoaming, true);

  // 3. Releasing movement nearby holds briefly before handing walking back to autopilot
  assert.equal(
    stepTutorialInteractiveProximity(
      state,
      'running',
      false,
      false,
      12,
      0.2
    ),
    'manual_idle_while_running'
  );
  let handoffAction = 'manual_idle_while_running';
  for (let i = 0; i < 6 && handoffAction !== 'autopilot'; i++) {
    handoffAction = stepTutorialInteractiveProximity(
      state,
      'running',
      false,
      false,
      12,
      0.2
    );
  }
  assert.equal(handoffAction, 'autopilot');
  assert.equal(state.playerManualRoaming, false);

  // 4. Walking past TUTORIAL_PROXIMITY_PAUSE_DIST_M triggers pause_distance
  assert.equal(
    stepTutorialInteractiveProximity(
      state,
      'running',
      true,
      false,
      TUTORIAL_PROXIMITY_PAUSE_DIST_M + 2,
      0.05
    ),
    'pause_distance'
  );

  // 5. While paused_by_distance and still outside resume radius, staying idle never resumes
  for (let i = 0; i < 40; i++) {
    assert.equal(
      stepTutorialInteractiveProximity(
        state,
        'paused_by_distance',
        false,
        false,
        TUTORIAL_PROXIMITY_RESUME_DIST_M + 1.5,
        0.1
      ),
      'paused_distance_wait'
    );
  }
  assert.equal(state.idleSec, 0);

  // 6. Walking back inside resume radius resets idle timer while actively moving
  assert.equal(
    stepTutorialInteractiveProximity(
      state,
      'paused_by_distance',
      true,
      false,
      TUTORIAL_PROXIMITY_RESUME_DIST_M - 4,
      0.2
    ),
    'paused_distance_wait'
  );
  assert.equal(state.idleSec, 0);

  // 7. Staying idle inside resume radius waits for TUTORIAL_IDLE_RESUME_DELAY_SEC then auto-resumes
  assert.equal(
    stepTutorialInteractiveProximity(
      state,
      'paused_by_distance',
      false,
      false,
      TUTORIAL_PROXIMITY_RESUME_DIST_M - 4,
      0.2
    ),
    'paused_distance_wait'
  );
  let resumed = false;
  const maxIdleSteps = Math.ceil(TUTORIAL_IDLE_RESUME_DELAY_SEC / 0.2) + 2;
  for (let i = 0; i < maxIdleSteps; i++) {
    const act = stepTutorialInteractiveProximity(
      state,
      'paused_by_distance',
      false,
      false,
      TUTORIAL_PROXIMITY_RESUME_DIST_M - 4,
      0.2
    );
    if (act === 'auto_resume') {
      resumed = true;
      break;
    }
  }
  assert.equal(resumed, true, 'Returning within resume radius and staying idle must auto-resume');

  // 8. Flying UFO while running triggers manual pause
  assert.equal(
    stepTutorialInteractiveProximity(state, 'running', false, true, 4, 0.05),
    'pause_manual'
  );

  // 9. Explicitly paused or paused_by_input stays inactive and never auto-resumes
  resetTutorialInteractiveProximityState(state);
  assert.equal(
    stepTutorialInteractiveProximity(state, 'paused', false, false, 2, 0.25),
    'inactive'
  );
  assert.equal(
    stepTutorialInteractiveProximity(state, 'paused_by_input', false, false, 2, 0.25),
    'inactive'
  );
  assert.ok(TUTORIAL_NEARBY_IDLE_HANDOFF_SEC > 0);
});

test('Capytorio Undo toast sits cleanly below top-left Undo/Redo bar and tutorials enforce live Inspect tool', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const viewSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /data-testid="capytorio-toast"/);
  assert.match(viewSrc, /isTopBarVisible \? 'top-\[calc\(84px\+var\(--sat\)\)\]' : 'top-\[calc\(44px\+var\(--sat\)\)\]'/);
  assert.match(viewSrc, /data-testid="cosmic-hud"[\s\S]{0,400}isCapytorioGame \|\| \(!toastText && !isAdvancedMode\)[\s\S]{0,60}\? 'hidden'/);

  const directorSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/ui/CapytorioTutorialDirectorBar.tsx'),
    'utf8'
  );
  assert.match(directorSrc, /snapshot\.status === 'paused_by_distance'/);
  assert.match(directorSrc, /Paused · Return to Resume/);

  const controllerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
    'utf8'
  );
  assert.match(controllerSrc, /ensureTutorialInspectToolActive/);
  assert.match(controllerSrc, /stepTutorialInteractiveProximity\(/);
  assert.match(controllerSrc, /pauseByDistance\(\)/);
});

test('resolveTreeClusterWeavePush lets the Capybara weave and squeeze through dense thick-tree clusters without ever getting stuck', () => {
  const scratch = createCirclePushScratch();

  // 1. Walking dead-on into a lone trunk smoothly glides tangentially around it instead of dead-stopping
  const loneX = new Float32Array([0]);
  const loneZ = new Float32Array([0]);
  const loneR = new Float32Array([0.38]);
  let hx = 0;
  let hz = -0.9;
  for (let step = 0; step < 30; step++) {
    hz += 0.08;
    if (
      resolveTreeClusterWeavePush(
        hx,
        hz,
        HERO_TREE_SQUEEZE_RADIUS,
        loneX,
        loneZ,
        loneR,
        1,
        0,
        1,
        scratch
      )
    ) {
      hx = scratch.x;
      hz = scratch.z;
    }
  }
  assert.ok(
    hz > 0.75,
    `Capybara walking straight toward a lone trunk must glide smoothly past it (got hz=${hz.toFixed(3)}, hx=${hx.toFixed(3)})`
  );

  // 2. Tight pinch pair (two trunks only 0.48 m apart) still opens a squeezable gap so the hero passes straight through
  const pairX = new Float32Array([-0.24, 0.24]);
  const pairZ = new Float32Array([0, 0]);
  const pairR = new Float32Array([0.42, 0.42]);
  hx = 0;
  hz = -0.9;
  for (let step = 0; step < 35; step++) {
    hz += 0.08;
    if (
      resolveTreeClusterWeavePush(
        hx,
        hz,
        HERO_TREE_SQUEEZE_RADIUS,
        pairX,
        pairZ,
        pairR,
        2,
        0,
        1,
        scratch
      )
    ) {
      hx = scratch.x;
      hz = scratch.z;
    }
  }
  assert.ok(
    hz > 0.9,
    `Capybara must squeeze smoothly between a tight tree pinch (0.48 m apart), got hz=${hz.toFixed(3)}`
  );

  // 3. Thick 4-tree dense cluster (staggered forest wall) never deadlocks forward progress
  const forestX = new Float32Array([-0.42, 0.36, -0.08, 0.58]);
  const forestZ = new Float32Array([-0.15, -0.1, 0.45, 0.5]);
  const forestR = new Float32Array([0.42, 0.40, 0.44, 0.39]);
  hx = 0.02;
  hz = -1.1;
  for (let step = 0; step < 50; step++) {
    hz += 0.08;
    if (
      resolveTreeClusterWeavePush(
        hx,
        hz,
        HERO_TREE_SQUEEZE_RADIUS,
        forestX,
        forestZ,
        forestR,
        4,
        0,
        1,
        scratch
      )
    ) {
      hx = scratch.x;
      hz = scratch.z;
    }
  }
  assert.ok(
    hz > 1.2,
    `Capybara must weave cleanly through a dense 4-tree thicket without getting stuck, got hz=${hz.toFixed(3)}`
  );
});

test('Boop HUD button is labeled Boop [Space] and supports press-and-hold rapid booping', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const barSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/capytorio/ui/CapytorioVehicleHudBar.tsx'),
    'utf8'
  );
  assert.match(barSrc, /<span>Boop \[Space\]<\/span>/);
  assert.doesNotMatch(barSrc, /<span>Boop \/ Shoo \[Space\]<\/span>/);
  assert.match(barSrc, /onPointerDown=/);
  assert.match(barSrc, /startRapidBoop/);
  assert.match(barSrc, /window\.setInterval/);

  const viewSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /setBoopHeld\(true\)/);
  assert.match(viewSrc, /setBoopHeld\(false\)/);
});

test('stopping UFO mid-air keeps camera FOV and altitude completely steady with zero zoom bounce', () => {
  const site = getUfoLandingSiteSpec('capytorio');
  const sample = createUfoFlightSample();
  const poseScratch = createAirFlightCameraPoseScratch();

  // Simulate cruising above ground at low, medium, and high altitudes (all > 42 m/s),
  // then releasing controls so velocity decelerates across the 42 m/s teleport cutoff to 0.
  for (const relAltM of [25, 180, 2_400]) {
    const state = createUfoFlightState('air_flight', site, 3.85);
    const targetWorldY = site.padSurfaceY + relAltM;
    state.airPosY = targetWorldY;

    const initialPose = computeCameraPoseForUfoAltitude(relAltM, 1.19, poseScratch);
    const initialCamHeight = initialPose.camHeightAboveGround;
    const initialAltRadius = initialPose.altitudeRadius;
    const maxSpeed = computeAirFlightSpeedForAltitude(initialAltRadius, false);
    assert.ok(maxSpeed > 42, `UFO cruising speed at ${relAltM}m should exceed 42 m/s`);

    // 1. Accelerate to cruising speed
    for (let i = 0; i < 60; i++) {
      stepAirFlightKinematics(state, 1, 0, maxSpeed, 1 / 60, sample, targetWorldY);
    }
    const cruiseSpeed = Math.hypot(state.airVelX, state.airVelZ);
    assert.ok(cruiseSpeed > 42, `Expected UFO cruising speed > 42 m/s, got ${cruiseSpeed.toFixed(1)}`);

    // 2. Release controls and decelerate all the way through 42 m/s down to a complete stop
    let prevSpeed = cruiseSpeed;
    let crossedBelow42 = false;
    let dynamicFovOffset = 0;
    for (let i = 0; i < 120; i++) {
      const dt = 1 / 60;
      const prevX = state.airPosX;
      const prevZ = state.airPosZ;
      stepAirFlightKinematics(state, 0, 0, maxSpeed, dt, sample, targetWorldY);
      const liveSpeed = Math.hypot(state.airVelX, state.airVelZ);
      assert.ok(
        liveSpeed <= prevSpeed + 1e-6,
        `UFO deceleration must be monotonic with zero overshoot (${liveSpeed} > ${prevSpeed})`
      );
      prevSpeed = liveSpeed;

      const rawFrameSpeed = Math.hypot(state.airPosX - prevX, state.airPosZ - prevZ) / dt;
      const filteredPlanarSpeed = rawFrameSpeed < 42 ? rawFrameSpeed : 0;
      if (rawFrameSpeed < 42 && rawFrameSpeed > 10) {
        crossedBelow42 = true;
      }

      // Suppressed during UFO air flight -> zero FOV boost even while crossing 42 -> 0 m/s
      const fovBoost = computeVelocityDynamicFovBoostDeg(filteredPlanarSpeed, 0, true);
      dynamicFovOffset += (fovBoost - dynamicFovOffset) * (1 - Math.exp(-7.5 * dt));
      assert.equal(fovBoost, 0, 'UFO air flight must never inject velocity FOV boost');
      assert.equal(dynamicFovOffset, 0, 'Dynamic FOV offset must stay locked at 0 during UFO stop');

      const livePose = computeCameraPoseForUfoAltitude(
        Math.max(6.0, state.airPosY - site.padSurfaceY),
        1.19,
        poseScratch
      );
      assert.ok(
        Math.abs(livePose.camHeightAboveGround - initialCamHeight) < 1e-3,
        `Camera height must stay steady while stopping at ${relAltM}m`
      );
      assert.ok(
        Math.abs(livePose.altitudeRadius - initialAltRadius) < 1e-3,
        `Camera altitude radius must stay steady while stopping at ${relAltM}m`
      );
    }
    assert.equal(crossedBelow42, true, `Deceleration at ${relAltM}m should pass through the 10..42 m/s band`);
    assert.equal(Math.hypot(state.airVelX, state.airVelZ), 0, 'UFO should settle cleanly to 0 m/s');
  }

  // Grounded 3rd-person traversal (suppressDynamicFov = false) preserves smooth +0..+5.4 deg boost
  assert.equal(computeVelocityDynamicFovBoostDeg(2.0, 0, false), 0);
  const sprintBoost = computeVelocityDynamicFovBoostDeg(10.5, 0, false);
  assert.ok(sprintBoost > 2.5 && sprintBoost < 3.5, `Expected ~2.94 deg sprint boost, got ${sprintBoost}`);
  assert.equal(computeVelocityDynamicFovBoostDeg(30.0, 0, false), 5.4);
  assert.equal(computeVelocityDynamicFovBoostDeg(30.0, 0, true), 0);

  // Verify PlayStyleManager wires suppressDynamicFov for UFO air flight, UFO sequences, and Capytorio oblique
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const managerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.match(managerSrc, /this\.isUfoAirFlightActive\(\)\s*\|\|/);
  assert.match(managerSrc, /this\.isUfoSequenceActive\(\)\s*\|\|/);
  assert.match(managerSrc, /computeVelocityDynamicFovBoostDeg\(/);
});











