import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { INITIAL_PLAYER_STATS, UNIVERSE_SCALE_BANDS } from '../types';
import { ProgressionService } from '../services/ProgressionService';
import { ShallowWaterFluidSolver } from './physics/ContiguousWorldTopology';
import { PhysicsWorldBridge } from './physics/PhysicsWorldBridge';
import { GamePauseController } from './GamePauseController';
import {
  CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  CAPYTORIO_ORBIT_HANDOFF_DIST,
  CAPYTORIO_ORBIT_HANDOFF_LOG_METERS,
  CAPYTORIO_ZOOM_MIN_DIST,
  FLIGHT_SPEED_GEARS,
  FOREST_GAMES_ZOOM_MAX_DIST,
  SURFACE_ZOOM_MIN_DIST,
  SURFACE_ZOOM_ORBIT_THRESHOLD,
  CHROMATIN_BRIDGE_LOG_METERS,
  clampForwardFlightSpeed,
  computeAdaptiveCruiseSpeedMultiplier,
  computeCapytorioZoomStep,
  computeInfiniteZoomHorizonMinPitch,
  computeOrbitalZoomThrottleStep,
  computeSpiralOrbitAngleRadians,
  computeSurfaceZoomStep,
  evaluateActiveSimulationSubsystems,
  evaluateCellNucleusOpacity,
  evaluateChromatinBridgeAlpha,
  evaluateInfiniteZoomBandAlpha,
  formatFlightSpeedReadout,
  formatRealisticScaleMeters,
  mergeDiscoveredSpecimen,
  resolveTopLevelGameMode,
  sanitizeDiscoveredSpecimens,
  stepFlightSpeedGear,
  stepMediaSpeedControl,
  stepSteadyLogScaleTowardTarget,
} from './UniverseScaleMath';
import {
  applyBountyEvent,
  computeContinuousDescentCamRadius,
  computeDescentApproachDampingFactor,
  computeOrbitalSurfaceBlend,
  createEmptyComboState,
  registerComboHit,
  sanitizeBountyState,
  tickComboDecay,
} from './GameplayFunMath';
import { createLiveTelemetryStore } from '../components/TelemetryReadout';

test('Flight throttle gears & 3-button media controls (Fast Forward, Play/Pause, Rewind) run slow and steady', () => {
  let cruiseVel = 0; // Hover
  cruiseVel = stepFlightSpeedGear(cruiseVel, 1); // Faster -> Forward 0.08x (internal -0.08)
  assert.equal(cruiseVel, -0.08);
  assert.equal(formatFlightSpeedReadout(cruiseVel).mode, 'forward');

  cruiseVel = stepFlightSpeedGear(cruiseVel, 1); // Forward 0.16x
  assert.equal(cruiseVel, -0.16);

  // Decelerate step-by-step back down through 0.08 -> Hover (0) -> Reverse
  cruiseVel = stepFlightSpeedGear(cruiseVel, -1);
  assert.equal(cruiseVel, -0.08);
  cruiseVel = stepFlightSpeedGear(cruiseVel, -1);
  assert.equal(cruiseVel, 0);
  assert.equal(formatFlightSpeedReadout(cruiseVel).shortLabel, 'Hover');

  cruiseVel = stepFlightSpeedGear(cruiseVel, -1); // Back 0.08x (internal +0.08)
  assert.equal(cruiseVel, 0.08);
  assert.equal(formatFlightSpeedReadout(cruiseVel).mode, 'reverse');

  // 3-Button Media Transport (Play/Pause, Fast Forward, Rewind)
  let mediaVel = 0;
  mediaVel = stepMediaSpeedControl(mediaVel, 'play_pause', 0.16); // Play forward calmly
  assert.equal(mediaVel, -0.16);
  mediaVel = stepMediaSpeedControl(mediaVel, 'fast_forward'); // Faster forward
  assert.equal(mediaVel, -0.32);
  mediaVel = stepMediaSpeedControl(mediaVel, 'play_pause'); // Pause
  assert.equal(mediaVel, 0);
  mediaVel = stepMediaSpeedControl(mediaVel, 'play_pause', 0.32); // Resume forward speed
  assert.equal(mediaVel, -0.32);
  mediaVel = stepMediaSpeedControl(mediaVel, 'rewind'); // Immediate gentle rewind
  assert.equal(mediaVel, 0.16);
  mediaVel = stepMediaSpeedControl(mediaVel, 'rewind'); // Faster rewind
  assert.equal(mediaVel, 0.32);
  mediaVel = stepMediaSpeedControl(mediaVel, 'fast_forward'); // Back into forward flight
  assert.equal(mediaVel, -0.32);

  assert.equal(clampForwardFlightSpeed(0.01), 0);
  assert.equal(clampForwardFlightSpeed(99), 2.0);
  assert.equal(clampForwardFlightSpeed(-99), -2.0);
  assert.equal(FLIGHT_SPEED_GEARS.includes(0), true);
});

test('Target scale flight advances steadily through intervening space without jumping', () => {
  let current = 30.0;
  const target = 20.0;
  const steps: number[] = [];
  for (let i = 0; i < 10; i++) {
    current = stepSteadyLogScaleTowardTarget(current, target, 0.5);
    steps.push(current);
  }
  // Over 5.0 seconds at <= 0.90 log/s, it must progress steadily (~4.5 units) rather than jumping straight to 20.0
  assert.ok(current > 24.5 && current < 26.5, `Expected smooth intermediate progression after 5s, got ${current}`);
  // Step deltas far from target must be uniform (steady cruise rate)
  const delta0 = Math.abs(steps[1] - steps[0]);
  const delta1 = Math.abs(steps[2] - steps[1]);
  assert.ok(Math.abs(delta0 - delta1) < 1e-6 && delta0 <= 0.4501);
  // Eventually settles cleanly on exact target
  for (let i = 0; i < 30; i++) {
    current = stepSteadyLogScaleTowardTarget(current, target, 0.5);
  }
  assert.equal(current, target);
});

test('Spiral flight curve is the default trajectory (migrating legacy saves) and sweeps 360° (2π rad) per band', () => {
  assert.equal(ProgressionService.sanitizeGameSettings(null).flightTrajectory, 'spiral');
  // Legacy localStorage settings saved before spiral became default must migrate to spiral
  assert.equal(
    ProgressionService.sanitizeGameSettings({ flightTrajectory: 'straight' }).flightTrajectory,
    'spiral'
  );
  // Explicit user toggle to straight persists cleanly
  assert.equal(
    ProgressionService.sanitizeGameSettings({
      flightTrajectory: 'straight',
      flightTrajectoryUserSelected: true,
    }).flightTrajectory,
    'straight'
  );

  const bandLogs = UNIVERSE_SCALE_BANDS.map((b) => b.logMeters);
  for (let i = 0; i < bandLogs.length - 1; i++) {
    const startAngle = computeSpiralOrbitAngleRadians(bandLogs[i], bandLogs);
    const midAngle = computeSpiralOrbitAngleRadians((bandLogs[i] + bandLogs[i + 1]) * 0.5, bandLogs);
    const endAngle = computeSpiralOrbitAngleRadians(bandLogs[i + 1], bandLogs);
    assert.ok(
      Math.abs((midAngle - startAngle) - Math.PI) < 1e-6,
      `Expected halfway through band ${i} -> ${i + 1} to rotate 180°, got ${midAngle - startAngle}`
    );
    assert.ok(
      Math.abs((endAngle - startAngle) - Math.PI * 2) < 1e-6,
      `Expected full band ${i} -> ${i + 1} to rotate 360° (2π), got ${endAngle - startAngle}`
    );
  }
});

test('Realistic zoom scale formatting produces physically consistent units across all 27 bands', () => {
  assert.equal(formatRealisticScaleMeters(30.0), '1.0×10^30 m');
  assert.equal(formatRealisticScaleMeters(28.0), '1.0×10^28 m');
  assert.equal(formatRealisticScaleMeters(26.94), '92.1 Gly');
  assert.equal(formatRealisticScaleMeters(24.0), '106 Mly');
  assert.equal(formatRealisticScaleMeters(21.0), '105,700 ly');
  assert.equal(formatRealisticScaleMeters(19.4), '2,655 ly');
  assert.equal(formatRealisticScaleMeters(12.95), '59.6 AU');
  assert.equal(formatRealisticScaleMeters(7.1), '12,589 km');
  assert.equal(formatRealisticScaleMeters(-9.47), '3.39 Å');
  assert.equal(formatRealisticScaleMeters(-35.0), '0.62 l_P');

  for (const band of UNIVERSE_SCALE_BANDS) {
    const label = formatRealisticScaleMeters(band.logMeters);
    assert.ok(label.length > 0 && !label.includes('NaN') && !label.includes('Infinity'));
  }
});

test('Forest Micro-Glade Sticker Book sanitization & discovery persist uniquely for all 11 specimens', () => {
  const sanitized = sanitizeDiscoveredSpecimens([
    'fur',
    'invalid_item',
    'leaf',
    'fur',
    123,
    'amoeba',
  ]);
  assert.deepEqual(sanitized, ['fur', 'leaf', 'amoeba']);

  const added = mergeDiscoveredSpecimen(sanitized, 'butterfly');
  assert.equal(added.isNew, true);
  assert.deepEqual(added.list, ['fur', 'leaf', 'amoeba', 'butterfly']);

  const duplicate = mergeDiscoveredSpecimen(added.list, 'leaf');
  assert.equal(duplicate.isNew, false);
  assert.equal(duplicate.list.length, 4);

  const disc1 = ProgressionService.discoverForestSpecimen(INITIAL_PLAYER_STATS, 'mushroom');
  assert.equal(disc1.isNew, true);
  assert.deepEqual(disc1.stats.discoveredForestSpecimens, ['mushroom']);

  const discDup = ProgressionService.discoverForestSpecimen(disc1.stats, 'mushroom');
  assert.equal(discDup.isNew, false);
  assert.deepEqual(discDup.stats.discoveredForestSpecimens, ['mushroom']);
});

test('Smooth orbital descent curves damp spiral spin cleanly and crossfade lighting & camera without snaps', () => {
  assert.equal(computeDescentApproachDampingFactor(6.0), 1.0);
  assert.equal(computeDescentApproachDampingFactor(2.0), 0.0);
  const midDamp = computeDescentApproachDampingFactor(3.65);
  assert.ok(midDamp > 0.1 && midDamp < 0.9, `Expected smooth mid-approach damping, got ${midDamp}`);

  const highOrbit = computeOrbitalSurfaceBlend(5.0, false);
  assert.equal(highOrbit.inSurfaceWindow, false);
  assert.equal(highOrbit.terrestrialBlend, 0);
  assert.equal(highOrbit.archipelagoVisible, false);

  const upperAtmos = computeOrbitalSurfaceBlend(3.2, false);
  assert.equal(upperAtmos.inSurfaceWindow, true);
  assert.equal(upperAtmos.archipelagoVisible, true);
  assert.ok(upperAtmos.terrestrialBlend > 0.05 && upperAtmos.terrestrialBlend < 0.55);

  const canopy = computeOrbitalSurfaceBlend(0.8, false);
  assert.equal(canopy.inSurfaceWindow, true);
  assert.equal(canopy.terrestrialBlend, 1.0);

  const chaseDist = 11.4;
  assert.equal(computeContinuousDescentCamRadius(4.0, chaseDist), 38.0);
  assert.equal(computeContinuousDescentCamRadius(0.8, chaseDist), chaseDist);
  const midCam = computeContinuousDescentCamRadius(1.85, chaseDist);
  assert.ok(midCam > chaseDist && midCam < 38.0);
});

test('Arcade Combo Multiplier, Yuzu Fever state & Rotating 3-Slot Bounties persist and migrate cleanly', () => {
  const combo = createEmptyComboState();
  let hit = registerComboHit(combo, 'Yuzu Chomp!');
  assert.equal(hit.count, 1);
  assert.equal(hit.multiplier, 1);
  assert.equal(hit.feverJustTriggered, false);

  registerComboHit(combo, 'Dash');
  registerComboHit(combo, 'Bounce');
  hit = registerComboHit(combo, 'Splash!');
  assert.equal(hit.count, 4);
  assert.equal(hit.multiplier, 3);
  assert.equal(hit.feverJustTriggered, true);
  assert.equal(combo.feverActive, true);

  tickComboDecay(combo, 5.0);
  assert.equal(combo.active, false);
  assert.equal(combo.count, 0);
  assert.equal(combo.feverActive, false);

  // Legacy save backfill adds 3 valid default bounties (Orchard Shake, Citrus Harvest, Belly-Flop Splash)
  const legacyCleaned = sanitizeBountyState(undefined);
  assert.equal(legacyCleaned.length, 3);
  assert.equal(legacyCleaned[0].id, 'shake_citrus_trees');

  // Existing saves carrying retired 'descent_rings' migrate safely to 'shake_citrus_trees'
  const migrated = sanitizeBountyState([
    { id: 'descent_rings', progress: 2, completedCount: 1 },
    { id: 'collect_yuzu', progress: 1, completedCount: 0 },
  ]);
  assert.equal(migrated.length, 3);
  assert.equal(migrated[0].id, 'shake_citrus_trees');
  assert.equal(migrated[0].progress, 2);
  assert.equal(migrated[0].completedCount, 1);

  // Completing a bounty slot awards rewards and rotates to a fresh objective
  const prog1 = ProgressionService.recordBountyProgress(INITIAL_PLAYER_STATS, 'collect_yuzu', 5);
  assert.equal(prog1.completed.length, 1);
  assert.ok(prog1.stats.coins > INITIAL_PLAYER_STATS.coins);
  assert.ok(prog1.stats.dna > INITIAL_PLAYER_STATS.dna);
  assert.equal(prog1.stats.bounties?.length, 3);
  assert.ok(!prog1.stats.bounties?.some((b) => b.id === 'collect_yuzu'));

  const applied = applyBountyEvent(prog1.stats.bounties, 'ground_pound_splash', 1);
  assert.equal(applied.changed, true);
  const gpSlot = applied.nextItems.find((b) => b.id === 'ground_pound_splash');
  assert.equal(gpSlot?.progress, 1);
});

test('Surface zoom pulls back smoothly and launches straight into Orbit & Deep Cosmos with no max ceiling', () => {
  // Small in/out tweak stays on surface (e.g. Capytorio zoom + then -)
  const zoomIn = computeSurfaceZoomStep(1.0, 0.24, true);
  assert.equal(zoomIn.launchToOrbit, false);
  assert.ok(zoomIn.nextDistance < 1.0);
  const zoomBack = computeSurfaceZoomStep(zoomIn.nextDistance, -0.24, true);
  assert.equal(zoomBack.launchToOrbit, false);
  assert.ok(zoomBack.nextDistance < SURFACE_ZOOM_ORBIT_THRESHOLD);

  // Repeated zoom-out taps reach and cross threshold into Orbit
  let dist = 1.0;
  let launched = false;
  for (let i = 0; i < 6; i++) {
    const step = computeSurfaceZoomStep(dist, -0.28, true);
    dist = step.nextDistance;
    if (step.launchToOrbit) {
      launched = true;
      assert.ok(step.launchTargetLogMeters > 0.8);
      break;
    }
  }
  assert.equal(launched, true);

  // Strong zoom-out gesture launches immediately
  const quickLaunch = computeSurfaceZoomStep(1.0, -0.35, true);
  assert.equal(quickLaunch.launchToOrbit, true);

  // Orbital zoom steps accelerate cleanly outward up to 2.5 log/s and reverse smoothly inward
  let vel = computeOrbitalZoomThrottleStep(0, -0.28, true);
  assert.ok(vel >= 0.55);
  for (let i = 0; i < 6; i++) {
    vel = computeOrbitalZoomThrottleStep(vel, -0.28, false);
  }
  assert.equal(vel, 2.5);

  // Zooming in brakes outward velocity and smoothly flips negative (inward descent)
  for (let i = 0; i < 8; i++) {
    vel = computeOrbitalZoomThrottleStep(vel, 0.28, false);
  }
  assert.ok(vel < 0, `Expected negative inward velocity after zooming in, got ${vel}`);
});

test('Capytorio top-down zoom climbs past low surface cutoff to planetary sub-pixel handoff before spaceship launch', () => {
  // Single strong zoom-out gesture in Capytorio stays in top-down view beyond Sanctuary cutoff (2.2x)
  const firstOut = computeCapytorioZoomStep(1.0, -0.5);
  assert.equal(firstOut.launchToOrbit, false);
  assert.ok(firstOut.nextDistance > SURFACE_ZOOM_ORBIT_THRESHOLD === false || firstOut.nextDistance > 1.5);

  const kmScale = computeCapytorioZoomStep(120, -0.35);
  assert.equal(kmScale.launchToOrbit, false);
  assert.ok(kmScale.nextDistance > 120 && kmScale.nextDistance < CAPYTORIO_ORBIT_HANDOFF_DIST);

  // Repeated zoom-out climbs smoothly past 100 km until reaching orbital handoff (~234 km)
  let capyDist = 1.0;
  let capyLaunched = false;
  let handoffLog = 0;
  for (let i = 0; i < 40; i++) {
    const step = computeCapytorioZoomStep(capyDist, -0.3);
    capyDist = step.nextDistance;
    if (step.launchToOrbit) {
      capyLaunched = true;
      handoffLog = step.launchTargetLogMeters;
      break;
    }
  }
  assert.equal(capyLaunched, true);
  assert.equal(capyDist, CAPYTORIO_ORBIT_HANDOFF_DIST);
  assert.ok(handoffLog >= CAPYTORIO_ORBIT_HANDOFF_LOG_METERS);
  assert.ok(CAPYTORIO_OBLIQUE_BASE_RADIUS_M * CAPYTORIO_ORBIT_HANDOFF_DIST >= 200_000);

  // Zooming in clamps cleanly at minimum close-up distance
  let closeDist = 1.0;
  for (let i = 0; i < 12; i++) {
    closeDist = computeCapytorioZoomStep(closeDist, 0.35).nextDistance;
  }
  assert.equal(closeDist, CAPYTORIO_ZOOM_MIN_DIST);
});

test('GamePauseController transitions deterministically between running and paused states', () => {
  const ctrl = new GamePauseController();
  assert.equal(ctrl.isPaused, false);
  assert.equal(ctrl.getSnapshot().totalPausedMs, 0);

  // Pausing once succeeds; pausing again is idempotent
  assert.equal(ctrl.pause(1000), true);
  assert.equal(ctrl.pause(1200), false);
  assert.equal(ctrl.isPaused, true);
  assert.equal(ctrl.getSnapshot().pauseCount, 1);

  // Resuming accumulates duration and transitions back cleanly
  const res1 = ctrl.resume(2500);
  assert.equal(res1.resumed, true);
  assert.equal(res1.pausedDurationMs, 1500);
  assert.equal(ctrl.resume(2600).resumed, false);
  assert.equal(ctrl.isPaused, false);
  assert.equal(ctrl.getSnapshot().totalPausedMs, 1500);

  // Toggle flips state cleanly
  assert.equal(ctrl.toggle(3000), true);
  assert.equal(ctrl.isPaused, true);
  assert.equal(ctrl.toggle(3400), false);
  assert.equal(ctrl.isPaused, false);
  assert.equal(ctrl.getSnapshot().totalPausedMs, 1900);
});

test('PhysicsWorldBridge suspends cleanly on pause and resets suspended flag on resume', () => {
  const bridge = new PhysicsWorldBridge();
  assert.equal(bridge.isPausedSuspended(), false);

  bridge.suspendForPause();
  assert.equal(bridge.isPausedSuspended(), true);
  assert.equal(bridge.getTelemetry().workerActive, false);

  bridge.resumeFromPause();
  assert.equal(bridge.isPausedSuspended(), false);
  bridge.dispose();
});

test('LiveTelemetryStore publishes telemetry snapshots to subscribers cleanly without coupling to parent state', () => {
  const store = createLiveTelemetryStore();
  let calls = 0;
  const unsub = store.subscribe(() => {
    calls++;
  });

  store.publish({
    mode: 'capytorio',
    primaryLabel: 'Factory',
    primaryValue: '12 machines',
    secondaryLabel: 'Power',
    secondaryValue: '100% Grid',
    zoneCoordsLabel: '(0, 0)',
  });
  assert.equal(calls, 1);
  assert.equal(store.getSnapshot().mode, 'capytorio');
  assert.equal(store.getSnapshot().primaryValue, '12 machines');

  unsub();
  store.publish({
    ...store.getSnapshot(),
    primaryValue: '13 machines',
  });
  assert.equal(calls, 1, 'Unsubscribed listener is no longer notified');
  assert.equal(store.getSnapshot().primaryValue, '13 machines');
});

test('Phase 1 P0 Scale & PhysicsWorldBridge: dt<=0 guards, tuning sanitization, and sweeper hammer tangential impulse sign', () => {
  // 1. stepSteadyLogScaleTowardTarget returns currentLog (not targetLog) on dt<=0 or NaN
  assert.equal(stepSteadyLogScaleTowardTarget(12.5, 5.0, 0), 12.5);
  assert.equal(stepSteadyLogScaleTowardTarget(12.5, 5.0, -0.5), 12.5);
  assert.equal(stepSteadyLogScaleTowardTarget(12.5, 5.0, Number.NaN), 12.5);
  assert.equal(stepSteadyLogScaleTowardTarget(5.0002, 5.0, 0.016), 5.0);

  // 2. PhysicsWorldBridge guards NaN/<=0 dt and NaN tuning values
  const bridge = new PhysicsWorldBridge();
  bridge.setPhysicsTuning({
    seesawStiffnessScale: Number.NaN,
    waterWaveSpeedScale: Number.POSITIVE_INFINITY,
    fluidViscosityScale: Number.NaN,
    trampolineBoostMultiplier: Number.NaN,
  });

  const noopRes = bridge.stepContiguousCharacterAndWorld(
    {
      wx: 2,
      wy: 0.5,
      wz: 3,
      vx: 1,
      vy: 0,
      vz: -1,
      desiredMoveVx: 4,
      desiredMoveVz: 4,
      radius: 0.68,
      halfHeight: 0.55,
      jumpImpulseY: 0,
      gravityScale: 1,
      dt: Number.NaN,
    },
    0,
    []
  );
  assert.equal(noopRes.wx, 2);
  assert.equal(noopRes.wz, 3);
  assert.equal(noopRes.ccdSubsteps, 0);

  // 3. Sweeper hammer tangential impulse obeys right-handed omega x r = omega * proj * (dirZ, -dirX)
  // Hammer at (0, 0), angleY = 0 => arm axis dir = (1, 0), angularSpeed = +3.0 rad/s (CCW around +Y)
  // At +X end (proj = +3.0, player at (3.0, 0.5, 0.1)): omega x (+3, 0, 0) = (0, 0, -9) => impZ < 0
  const hitPosArm = bridge.stepContiguousCharacterAndWorld(
    {
      wx: 3.0,
      wy: 0.5,
      wz: 0.1,
      vx: 0,
      vy: 0,
      vz: 0,
      desiredMoveVx: 0,
      desiredMoveVz: 0,
      radius: 0.68,
      halfHeight: 0.55,
      jumpImpulseY: 0,
      gravityScale: 1,
      dt: 0.016,
    },
    0,
    [{ wx: 0, wz: 0, angleY: 0, angularSpeed: 3.0, halfLen: 5.0 }]
  );
  const posArmImpZ = hitPosArm.hammerImpulseZ;
  // At -X end (proj = -3.0, player at (-3.0, 0.5, -0.1)): omega x (-3, 0, 0) = (0, 0, +9) => impZ > 0
  const hitNegArm = bridge.stepContiguousCharacterAndWorld(
    {
      wx: -3.0,
      wy: 0.5,
      wz: -0.1,
      vx: 0,
      vy: 0,
      vz: 0,
      desiredMoveVx: 0,
      desiredMoveVz: 0,
      radius: 0.68,
      halfHeight: 0.55,
      jumpImpulseY: 0,
      gravityScale: 1,
      dt: 0.016,
    },
    0,
    [{ wx: 0, wz: 0, angleY: 0, angularSpeed: 3.0, halfLen: 5.0 }]
  );
  const negArmImpZ = hitNegArm.hammerImpulseZ;

  assert.ok(posArmImpZ < -2.0, `Expected -Z tangential impulse on +X arm, got ${posArmImpZ}`);
  assert.ok(negArmImpZ > 2.0, `Expected +Z tangential impulse on -X arm, got ${negArmImpZ}`);
  bridge.dispose();
});

test('Standalone 3-game separation: clean simulation pausing, Capytorio UFO orbital flight preservation, and Forest zoom clamp', () => {
  // 1. Mode resolution cleanly separates Infinite Zoom, Forest Games, and Capytorio
  assert.equal(resolveTopLevelGameMode(true, 'sanctuary', false), 'infinite_zoom');
  assert.equal(resolveTopLevelGameMode(false, 'sanctuary', false), 'forest_games');
  assert.equal(resolveTopLevelGameMode(false, 'spore', false), 'forest_games');
  assert.equal(resolveTopLevelGameMode(false, 'runner', false), 'forest_games');
  assert.equal(resolveTopLevelGameMode(false, 'fallguys', false), 'forest_games');
  assert.equal(resolveTopLevelGameMode(false, 'capytorio', false), 'capytorio');
  assert.equal(resolveTopLevelGameMode(true, 'capytorio', true), 'capytorio');

  // 2. Simulation pausing masks guarantee zero cross-game ticking and zero per-frame allocations
  const izMask = evaluateActiveSimulationSubsystems('infinite_zoom', false);
  assert.equal(izMask.runInfiniteZoom, true);
  assert.equal(izMask.runForestGames, false);
  assert.equal(izMask.runForestWeatherAndWater, false);
  assert.equal(izMask.runCapytorioFactory, false);
  assert.strictEqual(izMask, evaluateActiveSimulationSubsystems('infinite_zoom', false));

  const fgMask = evaluateActiveSimulationSubsystems('forest_games', false);
  assert.equal(fgMask.runInfiniteZoom, false);
  assert.equal(fgMask.runForestGames, true);
  assert.equal(fgMask.runForestWeatherAndWater, true);
  assert.equal(fgMask.runCapytorioFactory, false);

  const capSurfaceMask = evaluateActiveSimulationSubsystems('capytorio', false);
  assert.equal(capSurfaceMask.runInfiniteZoom, false);
  assert.equal(capSurfaceMask.runForestGames, false);
  assert.equal(capSurfaceMask.runForestWeatherAndWater, false);
  assert.equal(capSurfaceMask.runCapytorioFactory, true);

  // Capytorio UFO orbital flight runs orbital flight visuals while pausing factory & Forest loops
  const capOrbitalMask = evaluateActiveSimulationSubsystems('capytorio', true);
  assert.equal(capOrbitalMask.runInfiniteZoom, true);
  assert.equal(capOrbitalMask.runForestGames, false);
  assert.equal(capOrbitalMask.runForestWeatherAndWater, false);
  assert.equal(capOrbitalMask.runCapytorioFactory, false);

  // 3. Forest Games zoom-out clamps comfortably and NEVER accidentally launches into Infinite Zoom
  let dist = 1.0;
  for (let i = 0; i < 30; i++) {
    const out = computeSurfaceZoomStep(dist, -0.45, true, false);
    assert.equal(out.launchToOrbit, false, 'Forest Games zoom-out must never launch Infinite Zoom');
    assert.ok(out.nextDistance >= SURFACE_ZOOM_MIN_DIST && out.nextDistance <= FOREST_GAMES_ZOOM_MAX_DIST);
    dist = out.nextDistance;
  }
  assert.equal(dist, FOREST_GAMES_ZOOM_MAX_DIST);

  // 4. Capytorio oblique zoom-out still hands off cleanly into orbital UFO flight
  let capDist = 1.0;
  let capLaunched = false;
  for (let i = 0; i < 120; i++) {
    const out = computeCapytorioZoomStep(capDist, -0.2);
    capDist = out.nextDistance;
    if (out.launchToOrbit) {
      capLaunched = true;
      break;
    }
  }
  assert.equal(capLaunched, true, 'Capytorio zoom-out must still support orbital UFO handoff');
});

test('Infinite Zoom transition polish: zero visibility gaps, <=2 terrain/cloud overlap, nucleus dissolve, Chromatin bridge, continuous pitch, adaptive pacing', () => {
  const fullChainBands = [
    'planet',
    'atmosphere',
    'land_masses',
    'ecosystems',
    'capybara_forest',
    'leaf_fur_micro',
    'biological_cells',
    'dna_molecules',
  ] as const;
  const terrainCloudBands = ['planet', 'atmosphere', 'land_masses', 'ecosystems'] as const;

  // 1. Dense 0.05-dex sweep from Planet (7.10) down to DNA (-8.60): zero blank gaps & <=2 terrain/cloud layers at once
  for (let i = 0; i <= 314; i++) {
    const log = Number((7.1 - i * 0.05).toFixed(4));
    let maxAlpha = evaluateChromatinBridgeAlpha(log, 1.0);
    for (const bandId of fullChainBands) {
      const a = evaluateInfiniteZoomBandAlpha(bandId, log, 1.0, false, false);
      if (a > maxAlpha) maxAlpha = a;
    }
    assert.ok(
      maxAlpha >= 0.45,
      `Expected zero visibility gap at log=${log}, got maxAlpha=${maxAlpha.toFixed(3)}`
    );

    let activeTerrainLayers = 0;
    for (const bandId of terrainCloudBands) {
      const a = evaluateInfiniteZoomBandAlpha(bandId, log, 1.0, false, false);
      if (a > 0.01) activeTerrainLayers++;
    }
    assert.ok(
      activeTerrainLayers <= 2,
      `Expected <=2 overlapping terrain/cloud layers at log=${log}, got ${activeTerrainLayers}`
    );
  }

  // 2. Capytorio orbital descent preserves full planet visibility while suppressing woodland surface bands
  assert.ok(
    evaluateInfiniteZoomBandAlpha('planet', 3.0, 1.0, true, true) > 0.9,
    'Capytorio orbital descent must retain planet mesh down to log 3.0'
  );
  for (const woodlandId of ['land_masses', 'ecosystems', 'capybara_forest', 'leaf_fur_micro']) {
    assert.equal(
      evaluateInfiniteZoomBandAlpha(woodlandId, 1.5, 1.0, true, true),
      0,
      `Woodland band ${woodlandId} must be suppressed during Capytorio orbital flight`
    );
  }

  // 3. Cell nucleus sphere (r=2.2 at -4.3) dissolves completely BEFORE camera reaches wall at -5.537
  assert.equal(evaluateCellNucleusOpacity(-4.3), 1);
  const midNucleus = evaluateCellNucleusOpacity(-5.1);
  assert.ok(midNucleus > 0 && midNucleus < 1, `Expected smooth fade at -5.1, got ${midNucleus}`);
  assert.equal(
    evaluateCellNucleusOpacity(-5.35),
    0,
    'Cell nucleus must finish dissolving before camera shell intersection at -5.537'
  );

  // 4. Chromatin fiber bridge peaks cleanly at -6.40 and overlaps both Biological Cells and DNA Helix
  assert.equal(evaluateChromatinBridgeAlpha(CHROMATIN_BRIDGE_LOG_METERS, 1.0), 1);
  assert.ok(
    evaluateChromatinBridgeAlpha(-5.4, 1.0) > 0.4 &&
      evaluateInfiniteZoomBandAlpha('biological_cells', -5.4, 1.0, false, false) > 0.4,
    'Chromatin bridge must smoothly overlap Biological Cells'
  );
  assert.ok(
    evaluateChromatinBridgeAlpha(-7.4, 1.0) > 0.4 &&
      evaluateInfiniteZoomBandAlpha('dna_molecules', -7.4, 1.0, false, false) > 0.4,
    'Chromatin bridge must smoothly overlap DNA Helix'
  );

  // 5. Continuous C1-smooth horizonMinPitch floor with zero snap discontinuity across [-10, 10]
  assert.equal(computeInfiniteZoomHorizonMinPitch(0.8, false), 0.14);
  assert.equal(computeInfiniteZoomHorizonMinPitch(7.1, false), -0.68);
  assert.equal(computeInfiniteZoomHorizonMinPitch(-5.0, false), -0.68);
  assert.equal(computeInfiniteZoomHorizonMinPitch(7.1, true), 0.14);

  let maxPitchStep = 0;
  let prevPitch = computeInfiniteZoomHorizonMinPitch(-10.0, false);
  for (let i = 1; i <= 400; i++) {
    const log = -10.0 + i * 0.05;
    const nextPitch = computeInfiniteZoomHorizonMinPitch(log, false);
    const delta = Math.abs(nextPitch - prevPitch);
    if (delta > maxPitchStep) maxPitchStep = delta;
    prevPitch = nextPitch;
  }
  assert.ok(
    maxPitchStep < 0.06,
    `Expected smooth horizonMinPitch transitions (<0.06 rad per 0.05 dex), got ${maxPitchStep.toFixed(4)}`
  );

  // 6. Adaptive cruise pacing holds 1.0x at landmarks and accelerates smoothly (>1.4x) across wide gaps
  for (const landmark of [7.1, 0.8, -4.3, -8.47, -14.27]) {
    assert.equal(
      computeAdaptiveCruiseSpeedMultiplier(landmark),
      1.0,
      `Cruise pace must settle to 1.0x at landmark log=${landmark}`
    );
  }
  const chromatinPace = computeAdaptiveCruiseSpeedMultiplier(-6.4);
  const subatomicPace = computeAdaptiveCruiseSpeedMultiplier(-11.8);
  assert.ok(chromatinPace > 1.4 && chromatinPace <= 1.85, `Expected wide-gap boost at -6.4, got ${chromatinPace}`);
  assert.ok(subatomicPace > 1.4 && subatomicPace <= 1.85, `Expected wide-gap boost at -11.8, got ${subatomicPace}`);
  for (let log = -35; log <= 30; log += 0.25) {
    const m = computeAdaptiveCruiseSpeedMultiplier(log);
    assert.ok(m >= 1.0 && m <= 1.85, `Adaptive cruise multiplier out of [1.0, 1.85] at log=${log}: ${m}`);
  }
});

test('Infinite Zoom Out to Multiverse & Rapid Smooth Hold-to-Zoom-In Back to Ground Level', async () => {
  const {
    CAPYTORIO_ORBIT_HANDOFF_DIST,
    CAPYTORIO_ORBIT_HANDOFF_LOG_METERS,
    computeContinuousSpaceZoomLogSpeed,
    computeContinuousSurfaceZoomRate,
  } = await import('./UniverseScaleMath');

  // 1. Holding Zoom Out (-1) from ground (dist=1.0) climbs smoothly past CAPYTORIO_ORBIT_HANDOFF_DIST (~234 km)
  let surfaceDist = 1.0;
  let surfaceSec = 0;
  const dt = 1 / 60;
  while (surfaceDist < CAPYTORIO_ORBIT_HANDOFF_DIST && surfaceSec < 6.0) {
    const rate = computeContinuousSurfaceZoomRate(-1, surfaceSec, surfaceDist);
    assert.ok(rate > 0, 'Zoom-out rate must be strictly positive');
    surfaceDist *= Math.exp(rate * dt);
    surfaceSec += dt;
  }
  assert.ok(
    surfaceDist >= CAPYTORIO_ORBIT_HANDOFF_DIST,
    `Expected continuous surface zoom-out to reach orbit handoff (${CAPYTORIO_ORBIT_HANDOFF_DIST}), got ${surfaceDist}`
  );
  assert.ok(
    surfaceSec >= 1.0 && surfaceSec <= 4.0,
    `Expected smooth 1-4s surface climb to orbit handoff, got ${surfaceSec.toFixed(2)}s`
  );

  // 2. Continuing Zoom Out (-1) in space reaches the Multiverse (+30.0) cleanly in ~2-3s
  let logVal = CAPYTORIO_ORBIT_HANDOFF_LOG_METERS;
  let spaceOutSec = 0;
  while (logVal < 29.95 && spaceOutSec < 6.0) {
    const vel = computeContinuousSpaceZoomLogSpeed(-1, logVal, 1.45, spaceOutSec, 30.0, -35.0);
    assert.ok(vel > 0, 'Space zoom-out velocity must be positive');
    logVal = Math.min(30.0, logVal + vel * dt);
    spaceOutSec += dt;
  }
  assert.ok(logVal >= 29.95, `Expected continuous zoom-out to reach Multiverse (+30), got ${logVal.toFixed(2)}`);
  assert.ok(
    spaceOutSec >= 1.2 && spaceOutSec <= 4.0,
    `Expected smooth 1.2-4.0s climb from orbit to Multiverse, got ${spaceOutSec.toFixed(2)}s`
  );

  // 3. Holding Zoom In (+1) from Multiverse (+30.0) races smoothly through EVERY scale back to orbit handoff & ground level!
  let returnLog = 30.0;
  let spaceInSec = 0;
  let maxSingleFrameJump = 0;
  while (returnLog > CAPYTORIO_ORBIT_HANDOFF_LOG_METERS && spaceInSec < 5.0) {
    const vel = computeContinuousSpaceZoomLogSpeed(1, returnLog, 1.45, spaceInSec, 30.0, -35.0);
    assert.ok(vel < 0, 'Space zoom-in velocity must be negative');
    const step = Math.abs(vel * dt);
    if (step > maxSingleFrameJump) maxSingleFrameJump = step;
    returnLog += vel * dt;
    spaceInSec += dt;
  }
  assert.ok(
    returnLog <= CAPYTORIO_ORBIT_HANDOFF_LOG_METERS,
    `Expected zoom-in from Multiverse to reach orbit handoff, got ${returnLog.toFixed(2)}`
  );
  assert.ok(
    spaceInSec >= 0.9 && spaceInSec <= 3.0,
    `Expected fast smooth 0.9-3.0s Multiverse -> Orbit dive, got ${spaceInSec.toFixed(2)}s`
  );
  assert.ok(
    maxSingleFrameJump < 0.45,
    `Single 60 FPS frame jump must remain smooth (<0.45 dex/frame), got ${maxSingleFrameJump.toFixed(3)}`
  );

  // 4. Surface dive from orbit handoff (dist=9000) straight down to ground level (dist=1.0) in ~0.7-1.6s
  let diveDist = CAPYTORIO_ORBIT_HANDOFF_DIST * 0.97;
  let diveSec = 0;
  while (diveDist > 1.0 && diveSec < 4.0) {
    const rate = computeContinuousSurfaceZoomRate(1, diveSec, diveDist);
    assert.ok(rate < 0, 'Surface zoom-in rate must be strictly negative');
    diveDist *= Math.exp(rate * dt);
    diveSec += dt;
  }
  assert.ok(diveDist <= 1.0, `Expected surface dive to reach ground level (1.0), got ${diveDist}`);
  assert.ok(
    diveSec >= 0.5 && diveSec <= 2.0,
    `Expected fast smooth 0.5-2.0s surface dive to ground, got ${diveSec.toFixed(2)}s`
  );

  // 5. Verify PlayStyleManager & CapyGameView wiring for pointer-captured continuous zoom hold
  const managerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(managerSrc, /public setContinuousZoomHold\(/);
  assert.match(managerSrc, /private enterOrbitFromCapytorioWalk\(/);
  assert.match(managerSrc, /private enterCapytorioWalkFromOrbit\(/);
  assert.match(managerSrc, /private enterOrbitFromForestWalk\(/);
  assert.match(managerSrc, /private enterForestWalkFromOrbit\(/);
  assert.match(viewSrc, /setContinuousZoomHold\(holdDir\)/);
  assert.match(viewSrc, /setPointerCapture\?\.\(e\.pointerId\)/);
});

test('Top-down Solar System map blend transitions cleanly from orbit to planets and onward to Galaxy/Multiverse, with orbital Solar & planet menu', async () => {
  const {
    computeSolarSystemMapBlend,
    SOLAR_MAP_ENTER_START_LOG,
    SOLAR_MAP_ENTER_FULL_LOG,
    SOLAR_MAP_EXIT_START_LOG,
    SOLAR_MAP_EXIT_END_LOG,
    SOLAR_MAP_VIEW_TARGET_LOG_METERS,
  } = await import('./UniverseScaleMath.ts');

  // 1. Blend curve: 0 in planet orbit, ramps smoothly to 1 across Solar System, eases back to 0 for Galaxy/Multiverse
  assert.equal(computeSolarSystemMapBlend(7.1), 0, 'Planet orbit must not activate Solar System map');
  assert.equal(computeSolarSystemMapBlend(SOLAR_MAP_ENTER_START_LOG), 0);
  const midEnter = computeSolarSystemMapBlend((SOLAR_MAP_ENTER_START_LOG + SOLAR_MAP_ENTER_FULL_LOG) * 0.5);
  assert.ok(midEnter > 0.45 && midEnter < 0.55, `Expected smooth midpoint ramp, got ${midEnter}`);
  assert.equal(computeSolarSystemMapBlend(SOLAR_MAP_VIEW_TARGET_LOG_METERS), 1, 'Solar button target must be 100% top-down map');
  assert.equal(computeSolarSystemMapBlend(11.8), 1, 'Solar System center must be 100% top-down map');
  assert.equal(computeSolarSystemMapBlend(13.2), 1, 'Outer planets must remain 100% top-down map');
  const midExit = computeSolarSystemMapBlend((SOLAR_MAP_EXIT_START_LOG + SOLAR_MAP_EXIT_END_LOG) * 0.5);
  assert.ok(midExit > 0.45 && midExit < 0.55, `Expected smooth exit toward Galaxy, got ${midExit}`);
  assert.equal(computeSolarSystemMapBlend(15.5), 0, 'Galaxy/Interstellar zoom must ease back to 3D');
  assert.equal(computeSolarSystemMapBlend(26.0), 0, 'Multiverse zoom must remain 3D');

  // 2. CapyGameView renders both the top-down Solar System overlay and orbital Solar + planet selector bar
  const viewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /data-testid="solar-system-map-overlay"/);
  assert.match(viewSrc, /data-testid=\{`solar-planet-label-\$\{p\.id\}`\}/);
  assert.match(viewSrc, /data-testid=\{`solar-orbit-label-\$\{orb\.id\}`\}/);
  assert.match(viewSrc, /data-testid="capysol-planet-flight-bar"/);
  assert.match(viewSrc, /data-testid="fly-solar-map-btn"/);

  // 3. Seamless globe pyramid sync uses world-space anchor coords, walking zoom never auto-launches orbit, and flyToSolarSystemMap exists
  const managerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.doesNotMatch(
    managerSrc,
    /syncCapytorioOrbitalPyramidToGlobe\(\s*this\.heroLocalPos\.x\s*,\s*this\.heroLocalPos\.z\s*\)/,
    'syncCapytorioOrbitalPyramidToGlobe must always receive world-space coordinates (CAPYTORIO_WORLD_ORIGIN + heroLocalPos)'
  );
  assert.match(
    managerSrc,
    /computeCapytorioZoomStep\(curDist,\s*delta,\s*allowAirUfoOrbit,\s*capytorioMinZoom\)/,
    'Capytorio walking zoom must gate orbital handoff strictly behind allowAirUfoOrbit'
  );
  assert.match(
    managerSrc,
    /public flyToSolarSystemMap\(\): boolean/,
    'PlayStyleManager must expose flyToSolarSystemMap() for the Solar orbital menu button'
  );
  assert.match(
    managerSrc,
    /raycastSolarSystemPlanet\(_raycaster\)/,
    'Tapping a 3D planet in top-down Solar System view must raycast and fly to it'
  );
});
