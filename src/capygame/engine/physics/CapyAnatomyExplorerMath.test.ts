import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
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
  createAnatomyCameraWorldPoseScratch,
  createAnatomyHighlightScratch,
  createCapyAnatomyCameraState,
  exitAnatomyExplorer,
  focusAnatomySubsystem,
  getAnatomySubsystemSpec,
  orbitAnatomyCameraDelta,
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
    state.radiusM > 5.5 && state.radiusM <= 22.0,
    `expected seeded radius > 5.5m for seamless gameplay fly-in, got ${state.radiusM}`
  );

  // Verify exact seeded spherical coordinates reconstruct the live world camera with zero jump cut
  const seededCopy = {
    ...state,
    targetYawRad: state.yawRad,
    targetPitchRad: state.pitchRad,
    targetRadiusM: state.radiusM,
    targetPanX: state.panX,
    targetPanY: state.panY,
    targetPanZ: state.panZ,
  };
  stepAnatomyExplorerCamera(seededCopy, 0.001, heroWx, heroWy, heroWz, heroYaw, heroScale, pose);
  assert.ok(Math.abs(pose.camX - camX) < 1e-6, `camX jump: ${pose.camX} vs ${camX}`);
  assert.ok(Math.abs(pose.camY - camY) < 1e-6, `camY jump: ${pose.camY} vs ${camY}`);
  assert.ok(Math.abs(pose.camZ - camZ) < 1e-6, `camZ jump: ${pose.camZ} vs ${camZ}`);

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
  assert.equal(extreme.radiusM, 22.0);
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

  // Ground-clearance floor & dt safety
  rotState.panY = 0.16;
  rotState.targetPanY = 0.16;
  rotState.pitchRad = ANATOMY_CAMERA_MIN_PITCH_RAD;
  rotState.targetPitchRad = ANATOMY_CAMERA_MIN_PITCH_RAD;
  rotState.radiusM = 2.0;
  rotState.targetRadiusM = 2.0;
  stepAnatomyExplorerCamera(rotState, Number.NaN, 0, 3.0, 0, 0, 1.0, pose);
  assert.ok(pose.camY >= 3.0 + 0.08 - 1e-9);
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
