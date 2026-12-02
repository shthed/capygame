import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isCapytorioHeatPipeVariant,
  isCapytorioMachineSolid,
} from '../SurfaceCollisionMath';
import {
  HEAT_PIPE_CORE_SURFACE_Y,
  HEAT_PIPE_SURFACE_Y,
  createFootThermalSampleScratch,
  createSafeFootPlacementScratch,
  evaluateHeatPipePointInTile,
  evaluateIdleHotPipeNudge,
  findCoolestFootPlacement,
  type HeatPipeTileLookup,
} from './HeatPipeFootAvoidance';
import {
  CAPY_LIMB_LOWER_LEN,
  CAPY_LIMB_UPPER_LEN,
  FOOT_BL,
  FOOT_FL,
  createAnatomyCutawayScratch,
  createCapySkeletalSimState,
  createLimbIkScratch,
  evaluateAnatomyZoomReveal,
  evaluateCardiacLubDubPulse,
  evaluateCapyLimbFk,
  solveCapyLimb2BoneIk,
  stepCapySkeletalLocomotion,
} from './CapySkeletalLocomotionSolver';
import {
  CAPYTORIO_ANATOMY_ZOOM_MIN_DIST,
  CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  SURFACE_ANATOMY_ZOOM_MIN_DIST,
  computeCapytorioZoomStep,
  computeSurfaceZoomStep,
} from '../UniverseScaleMath';
import {
  capytorioGridToWorldXLite,
  capytorioGridToWorldZLite,
} from '../capytorio/CapytorioStateGuard';

test('heat_pipe is walkable (non-solid) while solid buildings remain colliders', () => {
  assert.equal(isCapytorioHeatPipeVariant('heat_pipe'), true);
  assert.equal(isCapytorioHeatPipeVariant('pipe'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'heat_pipe'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'iron_chest'), true);
  assert.equal(isCapytorioMachineSolid('assembler'), true);
});

test('HeatPipeFootAvoidance matches exact copper hub, 4-way arm, and cool corner pocket geometry', () => {
  const sample = createFootThermalSampleScratch();

  // 1. Hot central glowing core (mask = 15: 4-way connected)
  evaluateHeatPipePointInTile(0.0, 0.0, 680, 15, 0.095, sample);
  assert.equal(sample.isOnMetal, true);
  assert.equal(sample.isOnGlowCore, true);
  assert.equal(sample.isHot, true);
  assert.equal(sample.surfaceY, HEAT_PIPE_CORE_SURFACE_Y);
  assert.ok(sample.heatDanger01 > 0.9, `Expected high danger on 680C core, got ${sample.heatDanger01}`);

  // 2. Cool corner pocket inside a fully 4-way connected hot heat-pipe tile!
  evaluateHeatPipePointInTile(0.96, 0.96, 850, 15, 0.095, sample);
  assert.equal(sample.isOnMetal, false);
  assert.equal(sample.isHot, false);
  assert.equal(sample.surfaceY, 0);
  assert.equal(sample.heatDanger01, 0);

  // 3. Connected East arm (bit 1) vs unconnected West side (bit 3 = 0)
  evaluateHeatPipePointInTile(0.95, 0.0, 560, 2, 0.095, sample);
  assert.equal(sample.isOnMetal, true);
  assert.equal(sample.isHot, true);
  assert.ok(sample.surfaceY >= HEAT_PIPE_SURFACE_Y);

  evaluateHeatPipePointInTile(-0.95, 0.0, 560, 2, 0.095, sample);
  assert.equal(sample.isOnMetal, false);
  assert.equal(sample.isHot, false);
  assert.equal(sample.surfaceY, 0);

  // 4. Cold heat pipe outer copper hub rim (45 C): elevated copper surfaceY (0.16), zero thermal danger
  evaluateHeatPipePointInTile(0.45, 0.45, 45, 15, 0.095, sample);
  assert.equal(sample.isOnMetal, true);
  assert.equal(sample.isHot, false);
  assert.equal(sample.heatDanger01, 0);
  assert.equal(sample.surfaceY, HEAT_PIPE_SURFACE_Y);
});

test('findCoolestFootPlacement steers paws off scorching copper bars into reachable cool pockets', () => {
  const tileWx = capytorioGridToWorldXLite(4);
  const tileWz = capytorioGridToWorldZLite(2);
  const hotLookup: HeatPipeTileLookup = (gx, gz, out) => {
    if (gx === 4 && gz === 2) {
      out.isHeatPipe = true;
      out.temperatureC = 640;
      out.neighborMask = 15; // 4-way connected hot grid
      return true;
    }
    return false;
  };

  const otherFeetX = new Float32Array(4);
  const otherFeetZ = new Float32Array(4);
  const res = createSafeFootPlacementScratch();

  // Ideal foot sits on the outer edge of the hot East arm (local +0.80, +0.44) near the cool NE corner (+0.96, +0.96)
  const idealX = tileWx + 0.80;
  const idealZ = tileWz + 0.44;
  findCoolestFootPlacement(
    idealX,
    idealZ,
    idealX,
    idealZ,
    0.48,
    otherFeetX,
    otherFeetZ,
    FOOT_FL,
    hotLookup,
    res
  );

  assert.equal(res.foundCoolPocket, true, 'Must discover adjacent cool floor pocket within hip reach');
  assert.equal(res.heatDanger01, 0, 'Selected cool pocket must have zero burn danger');
  assert.equal(res.isOnMetal, false, 'Selected cool pocket must stay off hot copper bar');

  // Verify idle hot-pipe nudge directs Capybara off hot copper bar toward cool pocket
  const nudge = { nudgeX: 0, nudgeZ: 0, urgency01: 0 };
  const hasNudge = evaluateIdleHotPipeNudge(tileWx + 0.55, tileWz + 0.55, hotLookup, nudge);
  assert.equal(hasNudge, true);
  assert.ok(nudge.nudgeX > 0.5 && nudge.nudgeZ > 0.5, 'Escape vector should point toward (+X, +Z) cool corner');
});

test('solveCapyLimb2BoneIk matches true forelimb caudal-elbow vs hindlimb cranial-stifle anatomy with <8mm FK accuracy', () => {
  const ik = createLimbIkScratch();
  const fk = { x: 0, y: 0, z: 0 };

  // Forelimb test: elbow bends caudally (kneePitch < 0)
  const fUpper = CAPY_LIMB_UPPER_LEN[FOOT_FL];
  const fLower = CAPY_LIMB_LOWER_LEN[FOOT_FL];
  const foreTargets: ReadonlyArray<readonly [number, number, number]> = [
    [0.0, -0.46, 0.14],
    [-0.08, -0.44, -0.10],
    [0.06, -0.36, 0.18],
  ];
  for (const [tx, ty, tz] of foreTargets) {
    solveCapyLimb2BoneIk(tx, ty, tz, fUpper, fLower, true, true, 0, ik);
    assert.ok(ik.kneePitch < 0, `Forelimb elbow must flex caudally (kneePitch < 0), got ${ik.kneePitch}`);
    evaluateCapyLimbFk(ik.hipPitch, ik.hipRoll, ik.kneePitch, fUpper, fLower, fk);
    const err = Math.hypot(fk.x - tx, fk.y - ty, fk.z - tz);
    assert.ok(err < 0.008, `Forelimb IK error ${err.toFixed(4)}m exceeded 8mm for target (${tx},${ty},${tz})`);
  }

  // Hindlimb test: stifle/knee bends cranially (kneePitch > 0)
  const hUpper = CAPY_LIMB_UPPER_LEN[FOOT_BL];
  const hLower = CAPY_LIMB_LOWER_LEN[FOOT_BL];
  const hindTargets: ReadonlyArray<readonly [number, number, number]> = [
    [0.0, -0.45, -0.12],
    [0.07, -0.42, 0.12],
    [-0.05, -0.34, -0.16],
  ];
  for (const [tx, ty, tz] of hindTargets) {
    solveCapyLimb2BoneIk(tx, ty, tz, hUpper, hLower, false, true, 0, ik);
    assert.ok(ik.kneePitch > 0, `Hindlimb stifle must flex cranially (kneePitch > 0), got ${ik.kneePitch}`);
    evaluateCapyLimbFk(ik.hipPitch, ik.hipRoll, ik.kneePitch, hUpper, hLower, fk);
    const err = Math.hypot(fk.x - tx, fk.y - ty, fk.z - tz);
    assert.ok(err < 0.008, `Hindlimb IK error ${err.toFixed(4)}m exceeded 8mm for target (${tx},${ty},${tz})`);
  }

  // Thermal recoil lifts & curls toes sharply upward and raises muscle tension
  solveCapyLimb2BoneIk(0, -0.32, 0.06, fUpper, fLower, true, false, 1.0, ik);
  assert.ok(ik.toeFlex > 0.65, `Hot recoil should curl toes upward, got ${ik.toeFlex}`);
  assert.ok(ik.muscleTension01 > 0.75, `Hot recoil should spike limb muscle tension, got ${ik.muscleTension01}`);
});

test('stepCapySkeletalLocomotion stays calm on cold heat pipes and hops/recoils with elevated heart rate on hot heat pipes', () => {
  const tileWx = capytorioGridToWorldXLite(0);
  const tileWz = capytorioGridToWorldZLite(0);

  // 1. Cold heat pipe grid (40 C): no sizzling, no hot hops, calm heart rate
  const coldLookup: HeatPipeTileLookup = (_gx, _gz, out) => {
    out.isHeatPipe = true;
    out.temperatureC = 40;
    out.neighborMask = 15;
    return true;
  };
  const coldState = createCapySkeletalSimState();
  let coldHopped = false;
  let coldSizzled = false;
  for (let i = 0; i < 45; i++) {
    stepCapySkeletalLocomotion(coldState, {
      dt: 1 / 60,
      heroWx: tileWx,
      heroWy: 0,
      heroWz: tileWz,
      heroYaw: 0,
      heroVelX: 0,
      heroVelZ: 0,
      isAirborne: false,
      isSwimming: false,
      hasWalkIntent: false,
      heatPipeLookup: coldLookup,
    });
    if (coldState.events.hotHopTriggered) coldHopped = true;
    if (coldState.events.sizzleFootMask !== 0) coldSizzled = true;
  }
  assert.equal(coldHopped, false, 'Cold heat pipes (40 C) must not trigger reactive hot hops');
  assert.equal(coldSizzled, false, 'Cold heat pipes (40 C) must not emit steam sizzles');
  assert.ok(coldState.pose.heartBpm < 112, `Expected resting heart rate on cold pipes, got ${coldState.pose.heartBpm}`);

  // 2. Scorching hot heat pipe grid (760 C): reactive hopping, steam sizzles, elevated BPM, and pain reflexes
  const hotLookup: HeatPipeTileLookup = (_gx, _gz, out) => {
    out.isHeatPipe = true;
    out.temperatureC = 760;
    out.neighborMask = 15;
    return true;
  };
  const hotState = createCapySkeletalSimState();
  let hotHopTriggered = false;
  let maxHotHopY = 0;
  let sawSizzle = false;
  let sawPawPain = false;
  for (let i = 0; i < 90; i++) {
    const pose = stepCapySkeletalLocomotion(hotState, {
      dt: 1 / 60,
      heroWx: tileWx,
      heroWy: 0,
      heroWz: tileWz,
      heroYaw: 0,
      heroVelX: 0,
      heroVelZ: 0,
      isAirborne: false,
      isSwimming: false,
      hasWalkIntent: false,
      heatPipeLookup: hotLookup,
    });
    if (hotState.events.hotHopTriggered) hotHopTriggered = true;
    if (pose.hotHopHeightY > maxHotHopY) maxHotHopY = pose.hotHopHeightY;
    if (hotState.events.sizzleFootMask !== 0) sawSizzle = true;
    for (let f = 0; f < 4; f++) {
      if (pose.pawPain01[f] > 0.25) sawPawPain = true;
    }
  }
  assert.equal(hotHopTriggered, true, 'Scorching heat pipes (760 C) must trigger reactive body hops');
  assert.ok(maxHotHopY > 0.35, `Expected visible reactive hop height (>0.35m), got ${maxHotHopY.toFixed(3)}m`);
  assert.equal(sawSizzle, true, 'Scorching heat pipes must emit paw sizzle events');
  assert.equal(sawPawPain, true, 'Scorching heat pipes must fire afferent paw pain signals');
  assert.ok(
    hotState.pose.heartBpm > coldState.pose.heartBpm + 20,
    `Heart rate should elevate significantly under hot-pipe stress (${hotState.pose.heartBpm.toFixed(1)} vs ${coldState.pose.heartBpm.toFixed(1)})`
  );
});

test('evaluateAnatomyZoomReveal & continuous zoom peel smoothly from coat through early X-ray organ reveal, full-body translucency, and deep brain/nerves', () => {
  const w = createAnatomyCutawayScratch();

  // Normal play distance (>= 7.5m, e.g. default Forest 11.4m / Capytorio 26m): coat 100% opaque, anatomy inactive
  evaluateAnatomyZoomReveal(10.0, w);
  assert.equal(w.active, false);
  assert.equal(w.furOpacity, 1.0);
  assert.equal(w.organsOpacity, 0);
  evaluateAnatomyZoomReveal(7.5, w);
  assert.equal(w.active, false);
  assert.equal(w.layerLabel, 'Coat');

  // Early zoom-in while the full Capybara still fits comfortably on screen (~5.5m & ~4.0m)
  evaluateAnatomyZoomReveal(5.5, w);
  assert.equal(w.active, true);
  assert.equal(w.layerLabel, 'X-Ray Coat & Organs');
  assert.ok(w.furOpacity < 0.85, `Coat should start turning translucent at 5.5m, got ${w.furOpacity}`);
  assert.ok(w.organsOpacity > 0.30, `Internal organs should already begin revealing at 5.5m, got ${w.organsOpacity}`);

  evaluateAnatomyZoomReveal(4.0, w);
  assert.equal(w.active, true);
  assert.equal(w.layerLabel, 'Organs, Muscles & Skeleton');
  assert.ok(w.furOpacity < 0.45, `Coat should be clearly X-ray translucent at 4.0m, got ${w.furOpacity}`);
  assert.ok(w.organsOpacity > 0.78, `Internal organs must be vividly visible at 4.0m while full Capybara fits on screen, got ${w.organsOpacity}`);
  assert.ok(w.skeletonOpacity > 0.65);

  // Full Body Cutaway framing (~3.6-3.8m where the entire Capybara fits on portrait mobile screens):
  // coat is already peeled translucent (<= 0.20) and ALL 6 internal systems are simultaneously clearly visible (>= 0.55)
  for (const fullBodyDist of [3.8, 3.6]) {
    evaluateAnatomyZoomReveal(fullBodyDist, w);
    assert.equal(w.active, true);
    assert.equal(w.layerLabel, 'Organs, Muscles & Skeleton');
    assert.ok(w.furOpacity >= 0.10 && w.furOpacity <= 0.20, `at ${fullBodyDist}m expected translucent fur in [0.10,0.20], got ${w.furOpacity}`);
    assert.ok(w.skeletonOpacity >= 0.55, `at ${fullBodyDist}m expected skeletonOpacity >= 0.55, got ${w.skeletonOpacity}`);
    assert.ok(w.muscleOpacity >= 0.55, `at ${fullBodyDist}m expected muscleOpacity >= 0.55, got ${w.muscleOpacity}`);
    assert.ok(w.tendonOpacity >= 0.55, `at ${fullBodyDist}m expected tendonOpacity >= 0.55, got ${w.tendonOpacity}`);
    assert.ok(w.organsOpacity >= 0.55, `at ${fullBodyDist}m expected organsOpacity >= 0.55, got ${w.organsOpacity}`);
    assert.ok(w.vascularOpacity >= 0.55, `at ${fullBodyDist}m expected vascularOpacity >= 0.55, got ${w.vascularOpacity}`);
    assert.ok(w.nervousOpacity >= 0.55, `at ${fullBodyDist}m expected nervousOpacity >= 0.55, got ${w.nervousOpacity}`);
  }

  // Mid-close Organs & Vascular System depth (~1.55m & ~0.95m)
  evaluateAnatomyZoomReveal(1.55, w);
  assert.equal(w.layerLabel, 'Organs & Vascular System');
  assert.ok(w.tendonOpacity > 0.85);
  assert.ok(w.skeletonOpacity > 0.85);
  assert.ok(w.organsOpacity > 0.90);

  evaluateAnatomyZoomReveal(0.95, w);
  assert.equal(w.layerLabel, 'Organs & Vascular System');
  assert.ok(w.organsOpacity > 0.90);
  assert.ok(w.vascularOpacity > 0.90);
  assert.ok(w.muscleOpacity < 0.35, 'Muscles should turn glassy closer in so organs read crisply');

  // Deep Brain & Nervous System depth (~0.40m)
  evaluateAnatomyZoomReveal(0.40, w);
  assert.equal(w.layerLabel, 'Brain & Nervous System');
  assert.ok(w.nervousOpacity > 0.95);
  assert.ok(w.skeletonOpacity < 0.60, 'Bone skeleton should turn translucent at deep zoom so brain & organs stay clearly visible');

  // Cardiac double-peak lub-dub pulse stays bounded in [0..1] and peaks during systole
  const peakSystole = evaluateCardiacLubDubPulse(0.14 * Math.PI * 2);
  const diastoleRest = evaluateCardiacLubDubPulse(0.75 * Math.PI * 2);
  assert.ok(peakSystole > 0.9 && diastoleRest < 0.05);

  // Continuous on-foot zoom in Capytorio and Forest Games reaches deep anatomy distance (< 0.35m)
  let capDist = 1.0;
  for (let i = 0; i < 30; i++) {
    capDist = computeCapytorioZoomStep(capDist, 0.25, true, CAPYTORIO_ANATOMY_ZOOM_MIN_DIST).nextDistance;
  }
  assert.equal(capDist, CAPYTORIO_ANATOMY_ZOOM_MIN_DIST);
  assert.ok(CAPYTORIO_OBLIQUE_BASE_RADIUS_M * capDist < 0.35, 'Capytorio anatomy zoom must reach inside 0.35m');

  let surfDist = 1.0;
  for (let i = 0; i < 30; i++) {
    surfDist = computeSurfaceZoomStep(surfDist, 0.25, true, false, SURFACE_ANATOMY_ZOOM_MIN_DIST).nextDistance;
  }
  assert.equal(surfDist, SURFACE_ANATOMY_ZOOM_MIN_DIST);
});
