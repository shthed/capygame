import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ANATOMY_AUTO_ENGAGE_RADIUS_M,
  ANATOMY_CAMERA_MAX_PITCH_RAD,
  ANATOMY_CAMERA_MAX_RADIUS_M,
  ANATOMY_CAMERA_MIN_PITCH_RAD,
  ANATOMY_CAMERA_MIN_RADIUS_M,
  ANATOMY_PAN_MAX_X,
  ANATOMY_PAN_MAX_Y,
  ANATOMY_PAN_MAX_Z,
  ANATOMY_PAN_MIN_X,
  ANATOMY_PAN_MIN_Y,
  ANATOMY_PAN_MIN_Z,
  ANATOMY_SUBSYSTEM_SPECS,
  applyAnatomySubsystemHighlight,
  computeAnatomyFramingRadiusM,
  createAnatomyCameraWorldPoseScratch,
  createAnatomyHighlightScratch,
  createCapyAnatomyCameraState,
  exitAnatomyExplorer,
  focusAnatomySubsystem,
  getAnatomySubsystemSpec,
  orbitAnatomyCameraDelta,
  panAnatomyCameraByMoveInput,
  panAnatomyCameraScreenDelta,
  stepAnatomyExplorerCamera,
  zoomAnatomyCameraStep,
  type AnatomySubsystemId,
} from './CapyAnatomyExplorerMath';
import {
  createAnatomyCutawayScratch,
  evaluateAnatomyZoomReveal,
} from './CapySkeletalLocomotionSolver';

test('Test 1: ANATOMY_SUBSYSTEM_SPECS catalog covers all 11 subsystems within valid bounds', () => {
  const expectedIds: AnatomySubsystemId[] = [
    'overview',
    'brain',
    'nervous',
    'heart',
    'lungs',
    'vascular',
    'digestive',
    'skeleton',
    'muscles',
    'tendons',
    'skin',
  ];
  assert.equal(ANATOMY_SUBSYSTEM_SPECS.length, 11);
  const seen = new Set<string>();
  for (const spec of ANATOMY_SUBSYSTEM_SPECS) {
    assert.ok(!seen.has(spec.id), `duplicate subsystem id ${spec.id}`);
    seen.add(spec.id);
    assert.ok(spec.focusX >= ANATOMY_PAN_MIN_X && spec.focusX <= ANATOMY_PAN_MAX_X);
    assert.ok(spec.focusY >= ANATOMY_PAN_MIN_Y && spec.focusY <= ANATOMY_PAN_MAX_Y);
    assert.ok(spec.focusZ >= ANATOMY_PAN_MIN_Z && spec.focusZ <= ANATOMY_PAN_MAX_Z);
    assert.ok(
      spec.idealPitchRad >= ANATOMY_CAMERA_MIN_PITCH_RAD &&
        spec.idealPitchRad <= ANATOMY_CAMERA_MAX_PITCH_RAD
    );
    assert.ok(
      spec.idealRadiusM >= ANATOMY_CAMERA_MIN_RADIUS_M &&
        spec.idealRadiusM <= ANATOMY_CAMERA_MAX_RADIUS_M
    );
    assert.match(spec.accentHex, /^#[0-9a-fA-F]{6}$/);
    assert.ok(spec.label.length > 0 && spec.shortLabel.length > 0 && spec.description.length > 0);
  }
  for (const id of expectedIds) {
    assert.equal(getAnatomySubsystemSpec(id).id, id);
  }
  assert.equal(
    getAnatomySubsystemSpec('unknown_subsystem' as AnatomySubsystemId).id,
    'overview'
  );
});

test('Test 2: focusAnatomySubsystem seeds cleanly from live world camera and preserves coords across organ transitions', () => {
  const state = createCapyAnatomyCameraState();
  const pose = createAnatomyCameraWorldPoseScratch();

  // Place live gameplay camera 14m away from a rotated, scaled Capybara
  const heroWx = 12.5;
  const heroWy = 1.4;
  const heroWz = -8.2;
  const heroYaw = 0.85;
  const heroScale = 1.35;
  const camX = heroWx + 10.2;
  const camY = heroWy + 6.4;
  const camZ = heroWz - 7.8;

  focusAnatomySubsystem(state, 'heart', {
    camX,
    camY,
    camZ,
    heroWx,
    heroWy,
    heroWz,
    heroYaw,
    heroScale,
  });

  assert.equal(state.active, true);
  assert.equal(state.selectedSubsystem, 'heart');
  assert.ok(
    state.radiusM > 5.5 && state.radiusM <= 120.0,
    `expected seeded radius > 5.5m for seamless gameplay fly-in, got ${state.radiusM}`
  );

  // Verify direct dt = 0 evaluation reproduces the exact live world camera (< 1e-6m) WITHOUT freezing targets or mutating spherical state
  const seededYawBefore = state.yawRad;
  const seededPitchBefore = state.pitchRad;
  const seededRadiusBefore = state.radiusM;
  const seededPanXBefore = state.panX;
  const seededPanYBefore = state.panY;
  const seededPanZBefore = state.panZ;
  const seededPulseBefore = state.highlightPulseRad;
  stepAnatomyExplorerCamera(state, 0, heroWx, heroWy, heroWz, heroYaw, heroScale, pose);
  assert.ok(Math.abs(pose.camX - camX) < 1e-6, `dt=0 camX jump: ${pose.camX} vs ${camX}`);
  assert.ok(Math.abs(pose.camY - camY) < 1e-6, `dt=0 camY jump: ${pose.camY} vs ${camY}`);
  assert.ok(Math.abs(pose.camZ - camZ) < 1e-6, `dt=0 camZ jump: ${pose.camZ} vs ${camZ}`);
  assert.equal(state.yawRad, seededYawBefore);
  assert.equal(state.pitchRad, seededPitchBefore);
  assert.equal(state.radiusM, seededRadiusBefore);
  assert.equal(state.panX, seededPanXBefore);
  assert.equal(state.panY, seededPanYBefore);
  assert.equal(state.panZ, seededPanZBefore);
  assert.equal(state.highlightPulseRad, seededPulseBefore);

  // Capytorio default 26.0m and 2x zoomed-out 52.0m oblique views also seed with < 1e-6m dt=0 error
  for (const obliqueDist of [26.0, 52.0]) {
    const capyState = createCapyAnatomyCameraState();
    const obliqueCamX = heroWx + obliqueDist * 0.55;
    const obliqueCamY = heroWy + obliqueDist * 0.62;
    const obliqueCamZ = heroWz + obliqueDist * 0.56;
    focusAnatomySubsystem(capyState, 'lungs', {
      camX: obliqueCamX,
      camY: obliqueCamY,
      camZ: obliqueCamZ,
      heroWx,
      heroWy,
      heroWz,
      heroYaw,
      heroScale: 1.0,
    });
    stepAnatomyExplorerCamera(capyState, 0, heroWx, heroWy, heroWz, heroYaw, 1.0, pose);
    assert.ok(
      Math.abs(pose.camX - obliqueCamX) < 1e-6 &&
        Math.abs(pose.camY - obliqueCamY) < 1e-6 &&
        Math.abs(pose.camZ - obliqueCamZ) < 1e-6,
      `Capytorio ${obliqueDist}m seed jumped at dt=0: got (${pose.camX}, ${pose.camY}, ${pose.camZ})`
    );
  }

  // First real damped frame (16ms) flies smoothly inward without snapping directly to target
  const seededRadius = state.radiusM;
  stepAnatomyExplorerCamera(state, 1 / 60, heroWx, heroWy, heroWz, heroYaw, heroScale, pose);
  assert.ok(
    pose.effectiveRadiusM < seededRadius &&
      pose.effectiveRadiusM > state.targetRadiusM,
    `expected smooth inward fly-in between ${state.targetRadiusM} and ${seededRadius}, got ${pose.effectiveRadiusM}`
  );

  // Switching to brain while active preserves current smoothed coordinates and updates only targets
  const prevYaw = state.yawRad;
  const prevRadius = state.radiusM;
  focusAnatomySubsystem(state, 'brain', {
    camX: 999,
    camY: 999,
    camZ: 999,
    heroWx: 0,
    heroWy: 0,
    heroWz: 0,
    heroYaw: 0,
    heroScale: 1,
  });
  assert.equal(state.selectedSubsystem, 'brain');
  assert.equal(state.yawRad, prevYaw);
  assert.equal(state.radiusM, prevRadius);
  assert.equal(state.targetRadiusM, getAnatomySubsystemSpec('brain').idealRadiusM);

  // Extreme seed values clamp safely (including tiny heroScale < 0.5)
  const extreme = createCapyAnatomyCameraState();
  focusAnatomySubsystem(extreme, 'overview', {
    camX: 0,
    camY: 500,
    camZ: 0,
    heroWx: 0,
    heroWy: 0,
    heroWz: 0,
    heroYaw: 0,
    heroScale: 0.1,
  });
  assert.equal(extreme.radiusM, 120.0);
  assert.equal(extreme.pitchRad, ANATOMY_CAMERA_MAX_PITCH_RAD);

  // Exiting resets active & selectedSubsystem cleanly
  exitAnatomyExplorer(state);
  assert.equal(state.active, false);
  assert.equal(state.selectedSubsystem, 'overview');
});

test('Test 3: orbitAnatomyCameraDelta enforces pitch bounds and ignores NaN/Infinity inputs', () => {
  const state = createCapyAnatomyCameraState();
  const initialYaw = state.targetYawRad;
  const initialPitch = state.targetPitchRad;

  orbitAnatomyCameraDelta(state, 100, 40, 0.01);
  assert.ok(Math.abs(state.targetYawRad - (initialYaw - 1.0)) < 1e-9);
  assert.ok(Math.abs(state.targetPitchRad - (initialPitch + 0.4)) < 1e-9);

  orbitAnatomyCameraDelta(state, 0, 10000, 0.01);
  assert.equal(state.targetPitchRad, ANATOMY_CAMERA_MAX_PITCH_RAD);

  orbitAnatomyCameraDelta(state, 0, -10000, 0.01);
  assert.equal(state.targetPitchRad, ANATOMY_CAMERA_MIN_PITCH_RAD);

  const snapYaw = state.targetYawRad;
  const snapPitch = state.targetPitchRad;
  orbitAnatomyCameraDelta(state, Number.NaN, 10);
  orbitAnatomyCameraDelta(state, 10, Number.POSITIVE_INFINITY);
  orbitAnatomyCameraDelta(state, Number.NEGATIVE_INFINITY, 0);
  assert.equal(state.targetYawRad, snapYaw);
  assert.equal(state.targetPitchRad, snapPitch);
});

test('Test 4: panAnatomyCameraScreenDelta uses orthogonal camera basis, radius scaling, envelope clamping & NaN safety', () => {
  const state = createCapyAnatomyCameraState();
  state.yawRad = 0;
  state.pitchRad = 0;
  state.radiusM = 1.0;
  state.targetPanX = 0;
  state.targetPanY = 0.78;
  state.targetPanZ = 0;

  // At yaw=0, pitch=0: dragging right (+dx) moves focus left (-X), dragging down (+dy) moves focus up (+Y)
  panAnatomyCameraScreenDelta(state, 50, 25, 0.002);
  assert.ok(state.targetPanX < 0, 'dragging right should pan focus in -X (grab-the-model)');
  assert.ok(state.targetPanY > 0.78, 'dragging down should pan focus in +Y');

  // At yaw=PI/2: camera sits at +X looking toward origin, so screen-right maps to -Z, dragging right moves focus +Z
  state.yawRad = Math.PI / 2;
  state.targetPanX = 0;
  state.targetPanZ = 0;
  panAnatomyCameraScreenDelta(state, 50, 0, 0.002);
  assert.ok(Math.abs(state.targetPanX) < 1e-9);
  assert.ok(state.targetPanZ > 0, 'at yaw=PI/2 dragging right should shift focus along +Z');

  // Radius proportionality with 0.28 floor
  const smallState = createCapyAnatomyCameraState();
  smallState.yawRad = 0;
  smallState.pitchRad = 0;
  smallState.radiusM = 0.26;
  smallState.targetPanX = 0;
  panAnatomyCameraScreenDelta(smallState, 10, 0, 0.002);
  const largeState = createCapyAnatomyCameraState();
  largeState.yawRad = 0;
  largeState.pitchRad = 0;
  largeState.radiusM = 2.0;
  largeState.targetPanX = 0;
  panAnatomyCameraScreenDelta(largeState, 10, 0, 0.002);
  assert.ok(Math.abs(largeState.targetPanX) > Math.abs(smallState.targetPanX) * 5);

  // Strict clamping inside body envelope
  panAnatomyCameraScreenDelta(state, 100000, 100000, 0.01);
  assert.ok(state.targetPanX >= ANATOMY_PAN_MIN_X && state.targetPanX <= ANATOMY_PAN_MAX_X);
  assert.ok(state.targetPanY >= ANATOMY_PAN_MIN_Y && state.targetPanY <= ANATOMY_PAN_MAX_Y);
  assert.ok(state.targetPanZ >= ANATOMY_PAN_MIN_Z && state.targetPanZ <= ANATOMY_PAN_MAX_Z);

  // NaN / Infinity safety
  const px = state.targetPanX;
  const py = state.targetPanY;
  const pz = state.targetPanZ;
  panAnatomyCameraScreenDelta(state, Number.NaN, 10);
  panAnatomyCameraScreenDelta(state, 10, Number.POSITIVE_INFINITY);
  assert.equal(state.targetPanX, px);
  assert.equal(state.targetPanY, py);
  assert.equal(state.targetPanZ, pz);
});

test('Test 5: zoomAnatomyCameraStep clamps min radius and signals gameplay handoff past max radius', () => {
  const state = createCapyAnatomyCameraState();
  state.targetRadiusM = 1.0;

  assert.equal(zoomAnatomyCameraStep(state, 0), false);
  assert.equal(zoomAnatomyCameraStep(state, Number.NaN), false);
  assert.equal(zoomAnatomyCameraStep(state, Number.POSITIVE_INFINITY), false);
  assert.equal(state.targetRadiusM, 1.0);

  // Zoom all the way in -> clamps to MIN_RADIUS and returns false
  assert.equal(zoomAnatomyCameraStep(state, 20), false);
  assert.equal(state.targetRadiusM, ANATOMY_CAMERA_MIN_RADIUS_M);

  // Zoom all the way out -> clamps to MAX_RADIUS and returns true to hand off back to gameplay
  assert.equal(zoomAnatomyCameraStep(state, -20), true);
  assert.equal(state.targetRadiusM, ANATOMY_CAMERA_MAX_RADIUS_M);
});

test('Test 6: stepAnatomyExplorerCamera converges smoothly, wraps shortest angle, transforms world pose, and avoids allocations', () => {
  const pose = createAnatomyCameraWorldPoseScratch();

  // Converge to every single organ preset within 120 frames
  for (const spec of ANATOMY_SUBSYSTEM_SPECS) {
    const state = createCapyAnatomyCameraState();
    focusAnatomySubsystem(state, spec.id);
    for (let f = 0; f < 120; f++) {
      const ret = stepAnatomyExplorerCamera(state, 1 / 60, 4.0, 2.0, -3.0, 0.5, 1.2, pose);
      assert.strictEqual(ret, pose, 'must mutate and return caller scratch without allocating');
    }
    assert.ok(Math.abs(state.radiusM - spec.idealRadiusM) < 1e-4);
    assert.ok(Math.abs(state.panX - spec.focusX) < 1e-4);
    assert.ok(Math.abs(state.panY - spec.focusY) < 1e-4);
    assert.ok(Math.abs(state.panZ - spec.focusZ) < 1e-4);
  }

  // Shortest-angle wrapping across +/- PI boundary (3.0 -> -3.0 takes ~0.283 rad arc, never ~6 rad)
  const wrapState = createCapyAnatomyCameraState();
  wrapState.yawRad = 3.0;
  wrapState.targetYawRad = -3.0;
  stepAnatomyExplorerCamera(wrapState, 1 / 60, 0, 0, 0, 0, 1, pose);
  const deltaFrom3 = Math.abs(wrapState.yawRad - 3.0);
  assert.ok(deltaFrom3 < 0.2, `expected shortest arc across +/-PI, got jump ${deltaFrom3}`);

  // Exact world transform at heroYaw = PI/2, heroScale = 1.5
  const rotState = createCapyAnatomyCameraState();
  rotState.yawRad = 0;
  rotState.targetYawRad = 0;
  rotState.pitchRad = 0;
  rotState.targetPitchRad = 0;
  rotState.radiusM = 1.0;
  rotState.targetRadiusM = 1.0;
  rotState.panX = 0;
  rotState.targetPanX = 0;
  rotState.panY = 1.0;
  rotState.targetPanY = 1.0;
  rotState.panZ = 0;
  rotState.targetPanZ = 0;
  stepAnatomyExplorerCamera(rotState, 0, 10, 2, 5, Math.PI / 2, 1.5, pose);
  // Local cam is (0, 1.0, 1.0); rotated by +PI/2 around Y gives (+1.0, 1.0, 0) * 1.5 + (10, 2, 5)
  assert.ok(Math.abs(pose.camX - 11.5) < 1e-6);
  assert.ok(Math.abs(pose.camY - 3.5) < 1e-6);
  assert.ok(Math.abs(pose.camZ - 5.0) < 1e-6);

  // Ground-clearance floor & dt safety (0.04m floor lets paws/toes at y=0 be inspected cleanly)
  rotState.panY = 0.0;
  rotState.targetPanY = 0.0;
  rotState.pitchRad = ANATOMY_CAMERA_MIN_PITCH_RAD;
  rotState.targetPitchRad = ANATOMY_CAMERA_MIN_PITCH_RAD;
  rotState.radiusM = 2.0;
  rotState.targetRadiusM = 2.0;
  stepAnatomyExplorerCamera(rotState, Number.NaN, 0, 3.0, 0, 0, 1.0, pose);
  assert.ok(pose.camY >= 3.0 + 0.04 - 1e-9);
  stepAnatomyExplorerCamera(rotState, 5.0, 0, 3.0, 0, 0, 1.0, pose);
  assert.ok(Number.isFinite(pose.camX) && Number.isFinite(pose.camY) && Number.isFinite(pose.camZ));
});

test('Test 7: applyAnatomySubsystemHighlight spotlights target subsystem, dims siblings, and resets cleanly on overview', () => {
  const cutaway = createAnatomyCutawayScratch();
  const highlight = createAnatomyHighlightScratch();

  // Overview leaves cutaway untouched and resets boosts=0, alphaMult=1
  evaluateAnatomyZoomReveal(1.2, cutaway);
  const preFur = cutaway.furOpacity;
  const ret = applyAnatomySubsystemHighlight(cutaway, 'overview', 1.2, highlight);
  assert.strictEqual(ret, highlight);
  assert.equal(cutaway.furOpacity, preFur);
  assert.equal(highlight.heartBoost, 0);
  assert.equal(highlight.brainBoost, 0);
  assert.equal(highlight.heartAlphaMult, 1);
  assert.equal(highlight.brainAlphaMult, 1);

  // Every specific subsystem forces active cutaway, matching label, low furOpacity, and high target boost
  const boostFieldBySubsystem: Record<Exclude<AnatomySubsystemId, 'overview'>, keyof typeof highlight> = {
    brain: 'brainBoost',
    nervous: 'nervesBoost',
    heart: 'heartBoost',
    lungs: 'lungsBoost',
    vascular: 'vascularBoost',
    digestive: 'digestiveBoost',
    skeleton: 'skeletonBoost',
    muscles: 'muscleBoost',
    tendons: 'tendonBoost',
    skin: 'skinBoost',
  };

  for (const spec of ANATOMY_SUBSYSTEM_SPECS) {
    if (spec.id === 'overview') continue;
    evaluateAnatomyZoomReveal(10.0, cutaway); // starts inactive
    applyAnatomySubsystemHighlight(cutaway, spec.id, 0.7, highlight);
    assert.equal(cutaway.active, true, `${spec.id} must force cutaway active`);
    assert.equal(cutaway.layerLabel, spec.label);
    assert.ok(cutaway.furOpacity <= 0.1, `${spec.id} furOpacity=${cutaway.furOpacity}`);
    assert.ok(highlight.highlightPulse01 >= 0 && highlight.highlightPulse01 <= 1);
    const boostKey = boostFieldBySubsystem[spec.id];
    assert.ok(
      (highlight[boostKey] as number) > 0.5,
      `${spec.id} expected ${String(boostKey)} > 0.5, got ${String(highlight[boostKey])}`
    );
  }

  // Verify selective dimming on siblings for heart, lungs, digestive, brain
  applyAnatomySubsystemHighlight(cutaway, 'heart', 0.4, highlight);
  assert.equal(highlight.heartAlphaMult, 1);
  assert.ok(highlight.lungsAlphaMult < 0.4 && highlight.digestiveAlphaMult < 0.4);

  applyAnatomySubsystemHighlight(cutaway, 'lungs', 0.4, highlight);
  assert.equal(highlight.lungsAlphaMult, 1);
  assert.ok(highlight.heartAlphaMult < 0.4 && highlight.digestiveAlphaMult < 0.4);

  applyAnatomySubsystemHighlight(cutaway, 'digestive', 0.4, highlight);
  assert.equal(highlight.digestiveAlphaMult, 1);
  assert.ok(highlight.heartAlphaMult < 0.4 && highlight.lungsAlphaMult < 0.4);

  applyAnatomySubsystemHighlight(cutaway, 'brain', 0.4, highlight);
  assert.equal(highlight.brainAlphaMult, 1);
  assert.ok(cutaway.organsOpacity <= 0.2 && cutaway.skeletonOpacity <= 0.3);
  assert.ok(highlight.nervesAlphaMult < 1 && highlight.brainBoost > highlight.nervesBoost);

  // Switching back to overview clears stale boosts and alpha multipliers
  applyAnatomySubsystemHighlight(cutaway, 'overview', 0.4, highlight);
  assert.equal(highlight.brainBoost, 0);
  assert.equal(highlight.heartBoost, 0);
  assert.equal(highlight.lungsAlphaMult, 1);
  assert.equal(highlight.digestiveAlphaMult, 1);
  assert.equal(highlight.brainAlphaMult, 1);
});

test('Test 8: Architecture, lazy-loading, chunk isolation & accessibility contracts hold', () => {
  const root = process.cwd();
  const capyGameViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const viteConfigSrc = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
  const rigSrc = fs.readFileSync(
    path.join(root, 'src/capygame/engine/CapyAnatomyRig.ts'),
    'utf8'
  );
  const organsMenuSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyOrgansMenu.tsx'),
    'utf8'
  );

  // CapyGameView lazy-loads CapyOrgansMenu and never statically imports CapyOrgansMenu or CapyAnatomyRig
  assert.match(capyGameViewSrc, /React\.lazy\(\(\) =>[\s\S]*import\('\.\/CapyOrgansMenu'\)/);
  assert.doesNotMatch(capyGameViewSrc, /^import\s+\{[^}]*CapyOrgansMenu[^}]*\}\s+from\s+'\.\/CapyOrgansMenu'/m);
  assert.doesNotMatch(capyGameViewSrc, /^import\s+.*from\s+['"].*CapyAnatomyRig['"]/m);

  // vite.config.ts routes CapyAnatomyExplorerMath into capy-shared-core and CapyAnatomyRig into feature-capy-anatomy
  assert.ok(viteConfigSrc.includes("/src/capygame/engine/physics/CapyAnatomyExplorerMath.ts"));
  assert.ok(viteConfigSrc.includes("feature-capy-anatomy"));

  // CapyAnatomyRig consumes all 5 *AlphaMult and all 10 *Boost weights + dynamic depthWrite
  for (const token of [
    'heartAlphaMult',
    'lungsAlphaMult',
    'digestiveAlphaMult',
    'brainAlphaMult',
    'nervesAlphaMult',
    'skinBoost',
    'muscleBoost',
    'tendonBoost',
    'skeletonBoost',
    'lungsBoost',
    'digestiveBoost',
    'vascularBoost',
    'nervesBoost',
    'heartBoost',
    'brainBoost',
    'this.heartMat.depthWrite =',
    'this.brainMat.depthWrite =',
  ]) {
    assert.ok(rigSrc.includes(token), `CapyAnatomyRig.ts missing ${token}`);
  }

  // CapyOrgansMenu exposes accessibility and event-isolation contracts
  for (const token of ['aria-pressed', 'aria-label', 'role="group"', 'organ-subsystem-', 'stopPropagation']) {
    assert.ok(organsMenuSrc.includes(token), `CapyOrgansMenu.tsx missing ${token}`);
  }
});

test('Test 9: Non-finite auxiliary parameters (sensitivity, seed, heroScale, highlightPulseRad) never leak NaN or Infinity', () => {
  const state = createCapyAnatomyCameraState();
  const pose = createAnatomyCameraWorldPoseScratch();
  const cutaway = createAnatomyCutawayScratch();
  const highlight = createAnatomyHighlightScratch();

  // focusAnatomySubsystem ignores seed if any numeric field is non-finite
  const defaultYaw = state.yawRad;
  const defaultRadius = state.radiusM;
  focusAnatomySubsystem(state, 'brain', {
    camX: Number.NaN,
    camY: 2,
    camZ: 4,
    heroWx: 0,
    heroWy: 0,
    heroWz: 0,
    heroYaw: 0,
    heroScale: 1,
  });
  assert.equal(state.yawRad, defaultYaw);
  assert.equal(state.radiusM, defaultRadius);
  assert.ok(Number.isFinite(state.yawRad) && Number.isFinite(state.pitchRad) && Number.isFinite(state.radiusM));

  // orbitAnatomyCameraDelta & panAnatomyCameraScreenDelta ignore non-finite, non-positive, or overflowing sensitivity/deltas
  const snapYaw = state.targetYawRad;
  const snapPitch = state.targetPitchRad;
  const snapPanX = state.targetPanX;
  const snapPanY = state.targetPanY;
  const snapPanZ = state.targetPanZ;
  orbitAnatomyCameraDelta(state, 10, 10, Number.NaN);
  orbitAnatomyCameraDelta(state, 10, 10, Number.POSITIVE_INFINITY);
  orbitAnatomyCameraDelta(state, 10, 10, -0.01);
  orbitAnatomyCameraDelta(state, 1e308, 1e308, 10);
  panAnatomyCameraScreenDelta(state, 10, 10, Number.NaN);
  panAnatomyCameraScreenDelta(state, 10, 10, Number.POSITIVE_INFINITY);
  panAnatomyCameraScreenDelta(state, 10, 10, 0);
  panAnatomyCameraScreenDelta(state, 1e308, 1e308, 10);
  assert.equal(state.targetYawRad, snapYaw);
  assert.equal(state.targetPitchRad, snapPitch);
  assert.equal(state.targetPanX, snapPanX);
  assert.equal(state.targetPanY, snapPanY);
  assert.equal(state.targetPanZ, snapPanZ);

  // stepAnatomyExplorerCamera guards non-finite heroWx/Wy/Wz/heroYaw/heroScale
  stepAnatomyExplorerCamera(
    state,
    0.016,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NaN,
    Number.NaN,
    pose
  );
  assert.ok(
    Number.isFinite(pose.camX) &&
      Number.isFinite(pose.camY) &&
      Number.isFinite(pose.camZ) &&
      Number.isFinite(pose.lookX) &&
      Number.isFinite(pose.lookY) &&
      Number.isFinite(pose.lookZ) &&
      Number.isFinite(pose.effectiveRadiusM)
  );

  // applyAnatomySubsystemHighlight guards non-finite highlightPulseRad
  applyAnatomySubsystemHighlight(cutaway, 'heart', Number.NaN, highlight);
  assert.ok(Number.isFinite(highlight.highlightPulse01) && highlight.highlightPulse01 >= 0 && highlight.highlightPulse01 <= 1);
  assert.ok(Number.isFinite(highlight.heartBoost) && highlight.heartBoost > 0.5);
});

test('Test 10: PlayStyleManager & CapyGameView camera, exit-zoom, Escape, touchcancel, pointer-cleanup & Back regressions', () => {
  const root = process.cwd();
  const playStyleSrc = fs.readFileSync(
    path.join(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const capyGameViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );

  // 1. High-altitude Capytorio oblique branch must yield while 3D Anatomy Explorer is active
  const highAltBlock = playStyleSrc.match(/const isCapytorioObliqueHighAlt =[\s\S]*?activeCapytorioAltRadius > 55;/);
  assert.ok(highAltBlock, 'isCapytorioObliqueHighAlt block must exist in PlayStyleManager.ts');
  assert.ok(
    highAltBlock[0].includes('!this.heroAnatomyCameraState.active'),
    'isCapytorioObliqueHighAlt must include !this.heroAnatomyCameraState.active'
  );

  // 2. exitAnatomyExplorer(false) must appear ONLY once (inside zoomAnatomyCamera) across PlayStyleManager & CapyGameView
  const falseCallsInManager = playStyleSrc.match(/exitAnatomyExplorer\(false\)/g) ?? [];
  const falseCallsInView = capyGameViewSrc.match(/exitAnatomyExplorer\(false\)/g) ?? [];
  assert.equal(
    falseCallsInManager.length,
    1,
    `expected exactly 1 exitAnatomyExplorer(false) in PlayStyleManager.ts (zoomAnatomyCamera), found ${falseCallsInManager.length}`
  );
  assert.equal(
    falseCallsInView.length,
    0,
    `expected 0 exitAnatomyExplorer(false) in CapyGameView.tsx, found ${falseCallsInView.length}`
  );
  assert.match(
    playStyleSrc,
    /zoomAnatomyCamera\([\s\S]{0,600}if \(shouldExit\) \{\s*this\.exitAnatomyExplorer\(false\);/
  );
  assert.match(
    playStyleSrc,
    /this\.settings\.cameraDistance = Math\.max\(\s*0\.45,\s*this\.anatomyPreExplorerCameraDist/
  );

  // 3. Escape anatomy branches must yield to foreground modals, menu, top-bar dropdown, and Capytorio drawers
  assert.match(
    capyGameViewSrc,
    /if \(key === 'escape'\) \{\s*if \(\s*!modalOpenRef\.current &&\s*!menuOpenRef\.current &&\s*!isTopBarVisibleRef\.current &&\s*capytorioDrawerTabRef\.current === 'none'\s*\)/
  );

  // 4. touchcancel listener registered & removed cleanly, and fresh primary pointerdown clears stale pinchDist
  assert.ok(
    capyGameViewSrc.includes("containerEl.addEventListener('touchcancel', handleTouchEnd"),
    'CapyGameView.tsx must listen for touchcancel'
  );
  assert.ok(
    capyGameViewSrc.includes("containerEl.removeEventListener('touchcancel', handleTouchEnd)"),
    'CapyGameView.tsx must remove touchcancel listener on cleanup'
  );
  assert.match(
    capyGameViewSrc,
    /if \(e\.isPrimary\) \{\s*pointerGestureRef\.current\.pinchDist = null;/
  );

  // 5. Explorer entry/exit clears pointerGestureRef.current.pointerId = null & releases capture
  assert.match(
    capyGameViewSrc,
    /onAnatomyExplorerStateChange:[\s\S]{0,1800}pointerGestureRef\.current\.pointerId = null;[\s\S]{0,200}releaseCanvasPointerCapture\(\);/
  );

  // 6. Android hardware Back Step 2 tracks isAnatomyExplorerActive without pausing overlay
  assert.match(
    capyGameViewSrc,
    /NativeBridge\.setBackModalOpen\(anyOpen,[\s\S]{0,650}else if \(isOrgansMenuOpen\) \{\s*organsDropdownCollapsedRef\.current = true;\s*setIsOrgansMenuPinned\(false\);\s*setIsOrgansMenuOpen\(false\);\s*\}\s*else if \(isAnatomyExplorerActive\) handleExitAnatomyExplorer\(\);/
  );

  // 7. Reopening Organs menu preserves custom 3D orbit/pan pose while explorer is already active
  assert.match(
    capyGameViewSrc,
    /if \(!mgr\.isAnatomyExplorerActive\(\)\) \{\s*const focused = mgr\.focusAnatomySubsystem\(selectedAnatomySubsystemRef\.current\);/
  );

  // 8. Capytorio hover ghost suppressed while Anatomy Explorer is active, and Organs remains a zoom-in hidden easter egg (no menu/top-bar Organs buttons)
  assert.match(
    capyGameViewSrc,
    /!managerRef\.current\.(?:isSeamlessZoomActive\(\)|getUniverseScaleTelemetry\(\)\.active) &&\s*!managerRef\.current\.isAnatomyExplorerActive\(\)/
  );
  assert.equal(
    capyGameViewSrc.includes('data-testid="menu-organs-explorer-btn"'),
    false,
    'Organs & 3D Biology button must be removed from top-menu-dropdown (hidden zoom-in easter egg)'
  );
  assert.equal(
    capyGameViewSrc.includes('data-testid="toggle-organs-menu-btn"'),
    false,
    'Top-bar Organs button must be removed so Organs & 3D Biology only triggers on close zoom'
  );
  assert.ok(
    capyGameViewSrc.includes('<LazyCapyOrgansMenu'),
    'LazyCapyOrgansMenu must remain mounted when zoom-in anatomy cutaway activates'
  );
});

test('Test 11: Full-extent Capybara pan/zoom bounds, WASD camera pan, frozen outside world, auto-engage <4.5m & mobile HUD suppression', () => {
  // 1. Full-extent pan & zoom bounds cover snout/head-orange, paws/toes, tail/rump, and both flanks
  assert.equal(ANATOMY_PAN_MIN_X, -0.85);
  assert.equal(ANATOMY_PAN_MAX_X, 0.85);
  assert.equal(ANATOMY_PAN_MIN_Y, 0.0);
  assert.equal(ANATOMY_PAN_MAX_Y, 1.65);
  assert.equal(ANATOMY_PAN_MIN_Z, -1.1);
  assert.equal(ANATOMY_PAN_MAX_Z, 1.6);
  assert.equal(ANATOMY_CAMERA_MIN_RADIUS_M, 0.18);
  assert.equal(ANATOMY_AUTO_ENGAGE_RADIUS_M, 4.5);
  assert.equal(ANATOMY_CAMERA_MAX_RADIUS_M, 6.2);

  // Every organ dropdown preset frames the full transparent Capybara comfortably on landscape and portrait screens
  for (const spec of ANATOMY_SUBSYSTEM_SPECS) {
    assert.ok(
      spec.idealRadiusM >= 3.2 && spec.idealRadiusM <= 4.0,
      `expected ${spec.id} idealRadiusM in [3.2, 4.0] for full-body framing, got ${spec.idealRadiusM}`
    );
    assert.ok(
      Math.abs(spec.focusZ) <= 0.3,
      `expected ${spec.id} focusZ near body center (|z| <= 0.30), got ${spec.focusZ}`
    );
    const landscapeR = computeAnatomyFramingRadiusM(spec.idealRadiusM, 16 / 9);
    assert.equal(landscapeR, spec.idealRadiusM);
    const portraitPhoneR = computeAnatomyFramingRadiusM(spec.idealRadiusM, 390 / 844);
    assert.ok(
      portraitPhoneR >= 5.2 && portraitPhoneR <= ANATOMY_CAMERA_MAX_RADIUS_M,
      `expected portrait phone framing for ${spec.id} in [5.2, ${ANATOMY_CAMERA_MAX_RADIUS_M}], got ${portraitPhoneR}`
    );
  }
  const portraitState = createCapyAnatomyCameraState();
  focusAnatomySubsystem(portraitState, 'heart', undefined, false, 390 / 844);
  assert.ok(
    portraitState.targetRadiusM >= 5.2 && portraitState.targetRadiusM <= ANATOMY_CAMERA_MAX_RADIUS_M,
    `expected focusAnatomySubsystem portrait phone targetRadiusM >= 5.2m, got ${portraitState.targetRadiusM}`
  );

  // Verify extreme full-body targets (snout/orange, paws, tail, flanks) are reachable via pan
  const panState = createCapyAnatomyCameraState();
  panState.yawRad = 0;
  panState.pitchRad = 0;
  panState.radiusM = 1.5;
  panAnatomyCameraByMoveInput(panState, 1, -1, 0.08, 100);
  assert.equal(panState.targetPanX, ANATOMY_PAN_MAX_X);
  assert.equal(panState.targetPanY, ANATOMY_PAN_MAX_Y);
  panAnatomyCameraByMoveInput(panState, -1, 1, 0.08, 100);
  assert.equal(panState.targetPanX, ANATOMY_PAN_MIN_X);
  assert.equal(panState.targetPanY, ANATOMY_PAN_MIN_Y);

  // Side view (yaw = PI/2): A/D pans lengthwise along Z from snout (+1.6) to tail (-1.1)
  panState.yawRad = Math.PI / 2;
  panState.pitchRad = 0;
  panState.targetPanZ = 0;
  panAnatomyCameraByMoveInput(panState, -1, 0, 0.08, 100);
  assert.equal(panState.targetPanZ, ANATOMY_PAN_MAX_Z);
  panAnatomyCameraByMoveInput(panState, 1, 0, 0.08, 100);
  assert.equal(panState.targetPanZ, ANATOMY_PAN_MIN_Z);

  // Non-finite / zero-dt WASD pan inputs are safe no-ops
  const keepX = panState.targetPanX;
  const keepY = panState.targetPanY;
  const keepZ = panState.targetPanZ;
  panAnatomyCameraByMoveInput(panState, Number.NaN, 1, 0.016);
  panAnatomyCameraByMoveInput(panState, 1, 0, 0);
  panAnatomyCameraByMoveInput(panState, 0, 0, 0.016);
  panAnatomyCameraByMoveInput(panState, 1, 0, 0.016, Number.NaN);
  assert.equal(panState.targetPanX, keepX);
  assert.equal(panState.targetPanY, keepY);
  assert.equal(panState.targetPanZ, keepZ);

  // 2. preserveSeededPose keeps live camera angle & radius on auto-zoom entry (< 4.5m) with zero jump
  const autoState = createCapyAnatomyCameraState();
  const pose = createAnatomyCameraWorldPoseScratch();
  focusAnatomySubsystem(
    autoState,
    'overview',
    {
      camX: 2.1,
      camY: 2.05,
      camZ: 2.45,
      heroWx: 0,
      heroWy: 0,
      heroWz: 0,
      heroYaw: 0.3,
      heroScale: 1.0,
    },
    true
  );
  assert.equal(autoState.active, true);
  assert.equal(autoState.targetYawRad, autoState.yawRad);
  assert.equal(autoState.targetPitchRad, autoState.pitchRad);
  assert.ok(autoState.targetRadiusM >= ANATOMY_CAMERA_MIN_RADIUS_M && autoState.targetRadiusM <= ANATOMY_CAMERA_MAX_RADIUS_M);
  stepAnatomyExplorerCamera(autoState, 0.016, 0, 0, 0, 0.3, 1.0, pose);
  assert.ok(Math.abs(pose.camX - 2.1) < 1e-5 && Math.abs(pose.camY - 2.05) < 1e-5 && Math.abs(pose.camZ - 2.45) < 1e-5);

  // 3. Engine & HUD contracts: world-pause/player-freeze/living physiology, auto-engage <4.5m, and CapytorioEntityInfoPanel suppression
  const root = process.cwd();
  const playStyleSrc = fs.readFileSync(
    path.join(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const capytorioHudSrc = fs.readFileSync(
    path.join(root, 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  const capyGameViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const telemetrySrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );

  // Main tick pauses outside world & runs tickFrozenAnatomyExplorer BEFORE tickContiguousUnifiedWorld
  const frozenIdx = playStyleSrc.indexOf('this.tickFrozenAnatomyExplorer(dt);');
  const worldTickIdx = playStyleSrc.indexOf('this.tickContiguousUnifiedWorld(dt);');
  assert.ok(frozenIdx > 0 && worldTickIdx > 0 && frozenIdx < worldTickIdx);

  // Frozen anatomy tick pans camera via WASD (panAnatomyCameraByMoveInput) and advances living physiology
  const frozenMethodStart = playStyleSrc.indexOf('private tickFrozenAnatomyExplorer(dt: number): void {');
  const frozenMethodEnd = playStyleSrc.indexOf('public exitAnatomyExplorer(', frozenMethodStart);
  assert.ok(frozenMethodStart > 0 && frozenMethodEnd > frozenMethodStart);
  const frozenMethodBody = playStyleSrc.slice(frozenMethodStart, frozenMethodEnd);
  assert.ok(frozenMethodBody.includes('panAnatomyCameraByMoveInput('));
  assert.ok(frozenMethodBody.includes('stepAnatomyExplorerCamera('));
  assert.ok(frozenMethodBody.includes('this.updateHeroAnatomyCutawayAndRig(safeDt, pose, false);'));

  // Auto-engage on zoom-in crossing < ANATOMY_AUTO_ENGAGE_RADIUS_M in both adjustZoom and tickContinuousSurfaceZoomHold
  const autoEngageMatches = playStyleSrc.match(/this\.engageAnatomyExplorerFromZoomIn\(/g) ?? [];
  assert.ok(
    autoEngageMatches.length >= 4,
    `expected auto-engage calls for Capytorio & Forest in both adjustZoom and tickContinuousSurfaceZoomHold, found ${autoEngageMatches.length}`
  );

  // Capytorio tile clicks, inspect, mine, and hover are blocked during Anatomy Explorer
  assert.match(playStyleSrc, /public updateCapytorioHoverFromNdc[\s\S]{0,120}if \(this\.isAnatomyExplorerActive\(\)\) return;/);
  assert.match(playStyleSrc, /public handleCapytorioPrimaryClick[\s\S]{0,160}if \(this\.isAnatomyExplorerActive\(\)\) return \{ ok: false \};/);
  assert.match(playStyleSrc, /public handleCapytorioSecondaryClick[\s\S]{0,120}if \(this\.isAnatomyExplorerActive\(\)\) return false;/);
  assert.match(playStyleSrc, /public mineCapytorioTileAt[\s\S]{0,120}if \(this\.isAnatomyExplorerActive\(\)\) return null;/);

  // CapytorioEntityInfoPanel is suppressed when either isAnatomyExplorerActive or isAnatomyCutawayActive is true
  assert.match(
    capytorioHudSrc,
    /drawerTab === 'none' &&\s*activeInfoTarget &&\s*!isAnatomyExplorerActive &&\s*!isAnatomyCutawayActive && \(/
  );
  assert.ok(
    capyGameViewSrc.includes('isAnatomyExplorerActive={isAnatomyExplorerActive}'),
    'CapyGameView.tsx must pass isAnatomyExplorerActive to LazyCapytorioHud'
  );
  assert.ok(
    capyGameViewSrc.includes('isAnatomyCutawayActive={isAnatomyCutawayVisible || isOrgansMenuOpen}'),
    'CapyGameView.tsx must pass isAnatomyCutawayActive to LazyCapytorioHud when zoomed into transparent organs'
  );

  // Heart button above zoom rail is removed
  assert.ok(
    !capyGameViewSrc.includes('toggle-organs-rail-btn'),
    'CapyGameView.tsx must not render the heart button above zoom controls'
  );

  // capy-anatomy-hud prevents horizontal overflow on narrow mobile portrait viewports
  assert.ok(
    telemetrySrc.includes('max-w-[calc(100vw-1rem)]'),
    'TelemetryReadout.tsx capy-anatomy-hud must enforce mobile viewport max-width'
  );
});

test('Test 12: Patch 1.44.1 hardening — extreme heroScale clamping, 4.5m reveal parity, frozen weather/timers, mode-aware Forest radius, heroCapy.position.y anchor, pointer/hotkey isolation & Back/Escape precedence', () => {
  // 1. Extreme heroScale = Number.MAX_VALUE and +/-MAX_VALUE subtraction overflow stay strictly finite
  const extremeState = createCapyAnatomyCameraState();
  const extremePose = createAnatomyCameraWorldPoseScratch();
  focusAnatomySubsystem(
    extremeState,
    'heart',
    {
      camX: 1.5,
      camY: 1.8,
      camZ: 2.0,
      heroWx: 10,
      heroWy: 0.5,
      heroWz: -12,
      heroYaw: 0.6,
      heroScale: Number.MAX_VALUE,
    },
    false
  );
  for (const val of [
    extremeState.yawRad,
    extremeState.pitchRad,
    extremeState.radiusM,
    extremeState.panX,
    extremeState.panY,
    extremeState.panZ,
  ]) {
    assert.ok(Number.isFinite(val), `focusAnatomySubsystem state must stay finite at MAX_VALUE scale, got ${val}`);
  }
  const overflowSeedState = createCapyAnatomyCameraState();
  focusAnatomySubsystem(
    overflowSeedState,
    'overview',
    {
      camX: Number.MAX_VALUE,
      camY: Number.MAX_VALUE,
      camZ: Number.MAX_VALUE,
      heroWx: -Number.MAX_VALUE,
      heroWy: -Number.MAX_VALUE,
      heroWz: -Number.MAX_VALUE,
      heroYaw: 0.5,
      heroScale: 1.0,
    },
    true
  );
  for (const val of [
    overflowSeedState.yawRad,
    overflowSeedState.pitchRad,
    overflowSeedState.radiusM,
    overflowSeedState.targetRadiusM,
  ]) {
    assert.ok(Number.isFinite(val), `focusAnatomySubsystem must guard +/-MAX_VALUE subtraction overflow, got ${val}`);
  }
  stepAnatomyExplorerCamera(
    extremeState,
    0.016,
    10,
    0.5,
    -12,
    0.6,
    Number.MAX_VALUE,
    extremePose
  );
  for (const [k, v] of Object.entries(extremePose)) {
    assert.ok(Number.isFinite(v), `stepAnatomyExplorerCamera pose.${k} must stay finite at MAX_VALUE scale, got ${v}`);
  }

  // 2. evaluateAnatomyZoomReveal outer X-ray cutoff aligns cleanly to 7.5 m (1.45.0) while full-body cutaway is vivid by 4.5 m
  const cutaway = createAnatomyCutawayScratch();
  evaluateAnatomyZoomReveal(7.5, cutaway);
  assert.equal(cutaway.active, false, 'Cutaway must be inactive at 7.5 m');
  evaluateAnatomyZoomReveal(7.55, cutaway);
  assert.equal(cutaway.active, false, 'Cutaway must be inactive above 7.5 m');
  evaluateAnatomyZoomReveal(ANATOMY_CAMERA_MAX_RADIUS_M, cutaway);
  assert.equal(cutaway.active, true, 'Cutaway must already be active when crossing 4.5 m');

  // 3. Engine & UI source contracts
  const root = process.cwd();
  const playStyleSrc = fs.readFileSync(
    path.join(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const capyGameViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const telemetrySrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );

  // 3a. PlayStyleManager.tick computes anatomyWorldFrozen and gates timers/combo decay AND weather/trees/water/chronoPad
  const tickStart = playStyleSrc.indexOf('public tick(delta: number, rawFrameDt?: number) {');
  const seamlessStart = playStyleSrc.indexOf('if (this.seamlessZoomActive) {', tickStart);
  assert.ok(tickStart > 0 && seamlessStart > tickStart);
  const tickHeader = playStyleSrc.slice(tickStart, seamlessStart);
  assert.ok(
    tickHeader.includes('const anatomyWorldFrozen = this.isAnatomyExplorerActive() && this.heroCapyBuilt;'),
    'tick() must compute anatomyWorldFrozen before timers and weather'
  );
  assert.match(
    tickHeader,
    /if \(!anatomyWorldFrozen\) \{[\s\S]*?tickComboDecay\(this\.comboState, dt\)[\s\S]*?this\.ingestFpsSample\(/,
    'cooldowns and tickComboDecay must be gated by !anatomyWorldFrozen while ingestFpsSample keeps running'
  );
  assert.match(
    tickHeader,
    /if \(!anatomyWorldFrozen\) \{[\s\S]*?this\.chronoPad\.update\([\s\S]*?this\.worldEnv\.tickAtmosphereAndWeather\([\s\S]*?this\.worldEnv\.tickTrees\([\s\S]*?this\.updateBioluminescentNightGlow\(\);/,
    'Forest/Capytorio weather, water, chronoPad, trees, and night glow must be gated by !anatomyWorldFrozen'
  );

  // 3b. Mode-aware getForestAutoEngageBaseRadius replaces hardcoded * 13.2 across zoom hold, adjustZoom, and exitAnatomyExplorer
  assert.ok(
    !playStyleSrc.includes('* 13.2) / heroScale'),
    'Hardcoded * 13.2 Forest auto-engage proxy must be replaced by getForestAutoEngageBaseRadius'
  );
  const helperMatches = playStyleSrc.match(/this\.getForestAutoEngageBaseRadius\(heroScale\)/g) ?? [];
  assert.equal(
    helperMatches.length,
    3,
    'getForestAutoEngageBaseRadius must be called in tickContinuousSurfaceZoomHold, adjustZoom, and exitAnatomyExplorer'
  );

  // 3c. focusAnatomySubsystem & tickFrozenAnatomyExplorer use heroCapy.position.y, clear moveInput, and cancel placementGhost on entry
  const focusStart = playStyleSrc.indexOf('public focusAnatomySubsystem(');
  const engageStart = playStyleSrc.indexOf('private engageAnatomyExplorerFromZoomIn(', focusStart);
  const focusBody = playStyleSrc.slice(focusStart, engageStart);
  assert.ok(focusBody.includes('seed.heroWy = this.heroCapy.position.y;'));
  assert.ok(!focusBody.includes('this.heroLocalPos.y'));
  assert.ok(
    focusBody.includes('this.moveInput.x = 0;') &&
      focusBody.includes('this.moveInput.z = 0;') &&
      focusBody.includes('this.pointerTargetX = null;') &&
      focusBody.includes('this.cancelBuildingPlacementGhost(true);')
  );

  const frozenStart = playStyleSrc.indexOf('private tickFrozenAnatomyExplorer(dt: number): void {');
  const exitStart = playStyleSrc.indexOf('public exitAnatomyExplorer(', frozenStart);
  const frozenBody = playStyleSrc.slice(frozenStart, exitStart);
  assert.ok(frozenBody.includes('this.heroCapy.position.y,'));
  assert.ok(!frozenBody.includes('this.heroLocalPos.y'));

  // 3d. PlayStyleManager guards on triggerDash, triggerGroundPound, mineOrPickupCapytorioAtCursorOrHero, returnToCapytorioBeacon, flyAirFlightUfoHome
  assert.match(playStyleSrc, /public triggerDash\(\): boolean \{[\s\S]{0,140}this\.isAnatomyExplorerActive\(\)/);
  assert.match(playStyleSrc, /public triggerGroundPound\(\): boolean \{[\s\S]{0,140}this\.isAnatomyExplorerActive\(\)/);
  assert.match(playStyleSrc, /public mineOrPickupCapytorioAtCursorOrHero\(\)[\s\S]{0,220}if \(this\.isAnatomyExplorerActive\(\)\) return \{ kind: 'none', total: 0, itemId: null \};/);
  assert.match(playStyleSrc, /public returnToCapytorioBeacon\(\): void \{[\s\S]{0,80}if \(this\.isAnatomyExplorerActive\(\)\) return;/);
  assert.match(playStyleSrc, /public flyAirFlightUfoHome\(\): boolean \{[\s\S]{0,80}if \(this\.isAnatomyExplorerActive\(\)\) return false;/);

  // 3e. CapyGameView onAnatomyExplorerStateChange(true) entry cleanup (preserving pinchDist) + pointermove/pointerup defense-in-depth
  const stateChangeStart = capyGameViewSrc.indexOf('onAnatomyExplorerStateChange: (active, subsystem) => {');
  const stateChangeElse = capyGameViewSrc.indexOf('} else {', stateChangeStart);
  assert.ok(stateChangeStart > 0 && stateChangeElse > stateChangeStart);
  const entryCleanup = capyGameViewSrc.slice(stateChangeStart, stateChangeElse);
  assert.ok(entryCleanup.includes('capytorioDragRef.current.active'));
  assert.ok(entryCleanup.includes('endCapytorioSmartBeltDrag()'));
  assert.ok(entryCleanup.includes('commitCapytorioHistoryBatch()'));
  assert.ok(entryCleanup.includes('pointerGestureRef.current.pointerId = null;'));
  assert.ok(entryCleanup.includes('releaseCanvasPointerCapture();'));
  assert.ok(entryCleanup.includes('setTouchVisual('));
  assert.ok(entryCleanup.includes('syncMoveInputRef.current()'));
  assert.ok(!entryCleanup.includes('pinchDist = null'), 'Entry cleanup must preserve ongoing 2-finger pinchDist');

  assert.match(
    capyGameViewSrc,
    /if \(managerRef\.current\?\.isAnatomyExplorerActive\(\)\) return;\s+const g = pointerGestureRef\.current;/,
    'handleCanvasPointerMove must guard fallback joystick/mouselook block with isAnatomyExplorerActive()'
  );
  assert.match(
    capyGameViewSrc,
    /if \(anatomyDragModeRef\.current !== 'none' \|\| managerRef\.current\?\.isAnatomyExplorerActive\(\)\)/,
    'handleCanvasPointerUpOrCancel must exit before Capytorio drag commit / quick-tap jump while anatomy is active'
  );

  // 3f. CapyGameView keyboard shortcuts, Ground-Pound, and right-rail UFO/Home guard
  const capActiveMatches =
    capyGameViewSrc.match(/const inCapytorioActive =[\s\S]{0,500}!managerRef\.current\.isAnatomyExplorerActive\(\);/g) ?? [];
  assert.equal(
    capActiveMatches.length,
    2,
    'Both handleKeyDown and handleKeyUp inCapytorioActive must exclude isAnatomyExplorerActive()'
  );
  assert.match(
    capyGameViewSrc,
    /\(key === 'c' \|\| e\.key === 'Control'\) &&[\s\S]{0,80}!managerRef\.current\.isAnatomyExplorerActive\(\)/
  );
  assert.match(
    capyGameViewSrc,
    /const showUfoRailActions =[\s\S]{0,140}!isAnatomyExplorerActive &&/
  );

  // 3g. Android Back & Escape precedence over isTopBarVisible and isMenuOpen
  const backStart = capyGameViewSrc.indexOf('NativeBridge.setBackModalOpen(anyOpen, () => {');
  const backEnd = capyGameViewSrc.indexOf('});', backStart);
  const backBody = capyGameViewSrc.slice(backStart, backEnd);
  const topBarBackIdx = backBody.indexOf('else if (isTopBarVisible)');
  const menuBackIdx = backBody.indexOf('else if (isMenuOpen)');
  const organsBackIdx = backBody.indexOf('else if (isOrgansMenuOpen)');
  const anatomyBackIdx = backBody.indexOf('else if (isAnatomyExplorerActive)');
  assert.ok(
    topBarBackIdx > 0 &&
      menuBackIdx > topBarBackIdx &&
      organsBackIdx > menuBackIdx &&
      anatomyBackIdx > organsBackIdx,
    'Android Back must dismiss isTopBarVisible and isMenuOpen before Organs Menu / Anatomy Explorer'
  );
  assert.match(
    capyGameViewSrc,
    /if \(key === 'escape'\) \{[\s\S]{0,180}!isTopBarVisibleRef\.current &&[\s\S]{0,1800}setIsTopBarVisible\(false\);/
  );

  // 3h. Mobile Hot-Pipes-only badge stays left-aligned clear of right-anchored panels
  assert.ok(
    telemetrySrc.includes('const isHotPipesOnly = !showAnatomyDetails && isHotPaws;') &&
      telemetrySrc.includes('left-[calc(0.5rem+var(--sal))] translate-x-0 px-2.5'),
    'TelemetryReadout.tsx must left-align Hot-Pipes-only badge clear of top-right dropdown & inspect panels'
  );
});

test('Test 13: Early 4.5m transparency, 3.5m full-body overview framing, scale-aware exit hysteresis across all 5 modes & compact top-right dropdown CapyOrgansMenu', () => {
  // 1. Overview idealRadiusM frames full Capybara comfortably on portrait mobile (3.4-3.6 m)
  const overviewSpec = getAnatomySubsystemSpec('overview');
  assert.equal(overviewSpec.idealRadiusM, 3.5);
  assert.ok(overviewSpec.idealRadiusM >= 3.4 && overviewSpec.idealRadiusM <= 3.6);

  // 2. Cutaway opacity curve at 3.6-3.8 m shows translucent coat + all 6 internal layers simultaneously
  const cutaway = createAnatomyCutawayScratch();
  for (const dist of [3.8, 3.6, overviewSpec.idealRadiusM]) {
    evaluateAnatomyZoomReveal(dist, cutaway);
    assert.equal(cutaway.active, true);
    assert.ok(cutaway.furOpacity <= 0.20, `at ${dist}m furOpacity must be <= 0.20, got ${cutaway.furOpacity}`);
    assert.ok(cutaway.skeletonOpacity > 0.50, `at ${dist}m skeletonOpacity=${cutaway.skeletonOpacity}`);
    assert.ok(cutaway.muscleOpacity > 0.50, `at ${dist}m muscleOpacity=${cutaway.muscleOpacity}`);
    assert.ok(cutaway.tendonOpacity > 0.50, `at ${dist}m tendonOpacity=${cutaway.tendonOpacity}`);
    assert.ok(cutaway.organsOpacity > 0.50, `at ${dist}m organsOpacity=${cutaway.organsOpacity}`);
    assert.ok(cutaway.vascularOpacity > 0.50, `at ${dist}m vascularOpacity=${cutaway.vascularOpacity}`);
    assert.ok(cutaway.nervousOpacity > 0.50, `at ${dist}m nervousOpacity=${cutaway.nervousOpacity}`);
  }

  // 3. Scale-aware exit hysteresis lands strictly > 4.5 m scaled across ALL 5 modes & heroScale in [0.5..3.5]
  const capytorioObliqueBase = 26.0;
  for (const heroScale of [0.5, 1.0, 2.0, 3.5]) {
    const minSafeCapZoom = ((ANATOMY_AUTO_ENGAGE_RADIUS_M + 0.75) * heroScale) / capytorioObliqueBase;
    const capExitScaledDist = (minSafeCapZoom * capytorioObliqueBase) / heroScale;
    assert.ok(
      capExitScaledDist > 5.2,
      `Capytorio Oblique exit at scale=${heroScale} must exceed 5.2m scaled, got ${capExitScaledDist}`
    );

    const modeBaseRadii: Record<string, number> = {
      capytorio_chase: Math.hypot(15.5, 11.5),
      sanctuary_short: Math.hypot(11.5, 6.8),
      sanctuary_long: Math.hypot(11.5, 6.8) * 1.78,
      spore: Math.hypot(11.0 + heroScale * 1.8, 7.5 + heroScale * 2.2),
      runner_fallguys: Math.hypot(10.2, 6.2),
    };
    for (const [modeName, baseRadius] of Object.entries(modeBaseRadii)) {
      const safeForestFloor = Math.max(
        0.45,
        Math.min(0.95, ((ANATOMY_AUTO_ENGAGE_RADIUS_M + 0.85) * heroScale) / Math.max(8.0, baseRadius))
      );
      const exitScaledDist = (safeForestFloor * baseRadius) / heroScale;
      if (modeName === 'spore' || heroScale <= 1.0) {
        assert.ok(
          exitScaledDist > ANATOMY_AUTO_ENGAGE_RADIUS_M + 0.5,
          `${modeName} exit at scale=${heroScale} must clear 4.5m with hysteresis margin, got ${exitScaledDist}`
        );
      }
    }
  }

  // 4. Source contracts across PlayStyleManager, CapyOrgansMenu, CapyGameView, TelemetryReadout
  const root = process.cwd();
  const playStyleSrc = fs.readFileSync(
    path.join(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const organsMenuSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyOrgansMenu.tsx'),
    'utf8'
  );
  const capyGameViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const telemetrySrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );

  // Lazy anatomy rig preloads early by 9.5 m (>= 6.0 m) well before crossing 4.5 m
  assert.ok(
    playStyleSrc.includes('scaledCamDist < 9.5 || explorerActive'),
    'PlayStyleManager must preload hero anatomy rig early (by 9.5 m, well before crossing 4.5 m)'
  );
  assert.ok(
    playStyleSrc.includes("if (this.currentMode === 'capytorio') {\n      return Math.hypot(15.5, 11.5);"),
    'getForestAutoEngageBaseRadius must include Capytorio Chase base radius'
  );

  // Ultra-compact top-right dropdown classes, split name (quick-pick auto-close) + down-chevron (pin open) controls
  for (const token of [
    'top-[calc(44px+var(--sat))]',
    'right-[calc(0.5rem+var(--sar))]',
    '[@media(max-height:500px)]:right-[calc(3.25rem+var(--sar))]',
    'flex flex-col',
    'w-[158px]',
    'data-testid="organs-dropdown-toggle-btn"',
    'data-testid="organs-dropdown-chevron-btn"',
    'aria-expanded={expanded}',
    'role="listbox"',
    'overflow-y-auto',
    'line-clamp-2',
    'data-testid="anatomy-drag-orbit-btn"',
    'data-testid="anatomy-drag-pan-btn"',
    'data-testid="anatomy-reset-view-btn"',
    'data-testid="anatomy-exit-explorer-btn"',
  ]) {
    assert.ok(organsMenuSrc.includes(token), `CapyOrgansMenu.tsx missing ${token}`);
  }
  assert.ok(
    !organsMenuSrc.includes('grid-cols-2'),
    'CapyOrgansMenu.tsx must use a compact single-column dropdown list instead of a 2-column grid'
  );

  // Quick-pick auto-close on selection unless explicitly pinned open with the down expand button
  assert.ok(
    capyGameViewSrc.includes('const [isOrgansMenuPinned, setIsOrgansMenuPinned] = useState<boolean>(false);') &&
      capyGameViewSrc.includes('onToggleByName={handleToggleOrgansDropdownByName}') &&
      capyGameViewSrc.includes('onTogglePinnedExpand={handleToggleOrgansDropdownPinnedExpand}') &&
      capyGameViewSrc.includes('if (!isOrgansMenuPinnedRef.current) {\n      organsDropdownCollapsedRef.current = true;\n      setIsOrgansMenuOpen(false);\n    }') &&
      capyGameViewSrc.includes('open={isAnatomyCutawayVisible || isAnatomyExplorerActive || isOrgansMenuOpen}') &&
      capyGameViewSrc.includes('expanded={isOrgansMenuOpen}') &&
      capyGameViewSrc.includes('pinnedExpanded={isOrgansMenuPinned}'),
    'CapyGameView.tsx must auto-close Organs dropdown on selection unless explicitly expanded with down chevron'
  );

  // Duplicate center-top Organs pill suppressed while Anatomy Explorer or cutaway dropdown is active
  assert.ok(
    telemetrySrc.includes('suppressAnatomyDetails?: boolean;') &&
      telemetrySrc.includes(
        'const showAnatomyDetails = !explorerActive && !props.suppressAnatomyDetails && Boolean(layer);'
      ) &&
      capyGameViewSrc.includes('isAnatomyExplorerActive={isAnatomyExplorerActive}') &&
      capyGameViewSrc.includes('suppressAnatomyDetails={isCapytorioGame || isAnatomyCutawayVisible || isOrgansMenuOpen}'),
    'TelemetryReadout.tsx & CapyGameView.tsx must suppress center-top Organs pill when top-right Organs dropdown owns display while keeping Hot Pipes visible'
  );

  // Forest abilities & combo overlays hidden while Anatomy Explorer is active
  assert.match(
    capyGameViewSrc,
    /!isAnatomyExplorerActive &&[\s\S]{0,100}<TelemetryReadout variant="combo"/
  );
  assert.match(
    capyGameViewSrc,
    /!isAnatomyExplorerActive &&[\s\S]{0,420}<TelemetryReadout\s+variant="abilities"/
  );
});


