/**
 * Real biomechanical Capybara (*Hydrochoerus hydrochaeris*) skeletal kinematics,
 * analytical 2-bone limb IK, world-locked foot placement, hot heat-pipe hopping,
 * physiological cardiopulmonary/nervous oscillation, and anatomy cutaway reveal math.
 *
 * Pure TypeScript (zero Three.js imports, zero per-frame heap allocations) so both
 * the 3D engine and `node:test` suites execute the exact same kinematics.
 */

import {
  createFootThermalSampleScratch,
  createSafeFootPlacementScratch,
  findCoolestFootPlacement,
  sampleFootThermalHazard,
  type HeatPipeTileLookup,
} from './HeatPipeFootAvoidance';

/** Foot index order: 0 = Front-Left, 1 = Front-Right, 2 = Back-Left, 3 = Back-Right */
export const FOOT_FL = 0;
export const FOOT_FR = 1;
export const FOOT_BL = 2;
export const FOOT_BR = 3;

/** Anatomical Capybara hip/shoulder attachment offsets in hero local space (meters, scale = 1). */
export const CAPY_HIP_LOCAL_X = new Float32Array([-0.36, 0.36, -0.37, 0.37]);
export const CAPY_HIP_LOCAL_Y = new Float32Array([0.53, 0.53, 0.53, 0.53]);
export const CAPY_HIP_LOCAL_Z = new Float32Array([0.52, 0.52, -0.48, -0.48]);

/** Segment lengths matching `CapyModelGenerator.buildDetailedLimb` (upper + lower = 0.53m rest drop). */
export const CAPY_LIMB_UPPER_LEN = new Float32Array([0.26, 0.26, 0.265, 0.265]);
export const CAPY_LIMB_LOWER_LEN = new Float32Array([0.27, 0.27, 0.265, 0.265]);

/** Ideal neutral stance paw offsets slightly outside/under shoulder & hip joints. */
const CAPY_STANCE_LOCAL_X = new Float32Array([-0.34, 0.34, -0.35, 0.35]);
const CAPY_STANCE_LOCAL_Z = new Float32Array([0.50, 0.50, -0.46, -0.46]);

export interface LimbIkResult {
  /** Hip/shoulder pitch (X rotation: positive tilts limb backward, negative reaches forward). */
  hipPitch: number;
  /** Hip/shoulder abduction/adduction (Z rotation). */
  hipRoll: number;
  /** Elbow/stifle pitch (X rotation: forelimb bends caudally, hindlimb flexes cranially). */
  kneePitch: number;
  /** Carpal/tarsal ankle pitch (X rotation) keeping paw flush or curled during hot recoil. */
  anklePitch: number;
  /** Toe articulation flex (positive curls toes upward away from scorching metal). */
  toeFlex: number;
  /** Effective muscle activation [0..1] for extensor/flexor anatomical bulging. */
  muscleTension01: number;
}

export interface AnatomyCutawayWeights {
  /** True when camera is close enough (< 7.5m) to mount & animate the internal anatomy rig. */
  active: boolean;
  /** Outer coat & fur opacity [0.06..1.0]. */
  furOpacity: number;
  /** Translucent dermis/skin layer opacity [0..0.46]. */
  skinOpacity: number;
  /** Striated skeletal muscles opacity [0..0.78]. */
  muscleOpacity: number;
  /** Pearly white tendons & ligaments opacity [0..0.95]. */
  tendonOpacity: number;
  /** Articulated bone skeleton opacity [0.28..1.0]. */
  skeletonOpacity: number;
  /** Heart, lungs, diaphragm, liver, stomach, cecum, kidneys opacity [0..1.0]. */
  organsOpacity: number;
  /** Arterial & venous vascular tree + blood boluses opacity [0..1.0]. */
  vascularOpacity: number;
  /** Brain (cerebrum, cerebellum, olfactory bulbs) & central/peripheral nerves opacity [0..1.0]. */
  nervousOpacity: number;
  /** Dominant anatomical depth label for optional micro-HUD readout. */
  layerLabel: string;
}

export interface CapyFootStepEvents {
  /** Bitmask of feet that just emitted a scorching-pipe steam puff this tick (bits 0..3). */
  sizzleFootMask: number;
  /** True when a new reactive hot-pipe body hop launched this tick. */
  hotHopTriggered: boolean;
  /** Max contact temperature across all 4 paws this tick (C). */
  maxPawTempC: number;
  /** Number of paws currently grounded on cool/normal surface. */
  groundedCount: number;
  /** Number of paws currently in thermal distress / hot recoil. */
  hotPawCount: number;
  /** Suggested gentle world-space nudge toward a cool pocket when idle on hot pipes. */
  idleEscapeNudgeX: number;
  idleEscapeNudgeZ: number;
}

export interface CapySkeletalPose {
  // Per-limb solved joint angles (length 4: FL, FR, BL, BR)
  hipPitch: Float32Array;
  hipRoll: Float32Array;
  kneePitch: Float32Array;
  anklePitch: Float32Array;
  toeFlex: Float32Array;
  muscleTension: Float32Array;
  pawPain01: Float32Array;
  pawTempC: Float32Array;
  // Current solved world foot positions (for VFX / steam emission / debug)
  footWorldX: Float32Array;
  footWorldY: Float32Array;
  footWorldZ: Float32Array;
  footLiftHeight: Float32Array;
  footPlanted: Uint8Array;

  // Spine, ribcage, pelvis, shoulder & head skeletal articulation
  bodyOffsetY: number;
  pelvisPitch: number;
  pelvisRoll: number;
  pelvisYaw: number;
  lumbarPitch: number;
  lumbarYaw: number;
  thoraxPitch: number;
  thoraxRoll: number;
  thoraxYaw: number;
  scapulaShiftL: number;
  scapulaShiftR: number;
  neckPitch: number;
  neckYaw: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;

  // Live physiological rhythms for moving internal anatomy
  breathPhase: number;
  ribExpansion01: number;
  heartPhase: number;
  heartBpm: number;
  heartPulse01: number;
  peristalsisPhase: number;
  nerveActivity01: number;

  // Active hot-pipe reactive hop state
  hotHopHeightY: number;
  hotHopPitchRad: number;
  hotHopRollRad: number;
  hotUrgency01: number;
}

export interface CapySkeletalSimState {
  initialized: boolean;
  lastHeroX: number;
  lastHeroZ: number;
  lastHeroYaw: number;
  gaitCycle: number;
  // World-locked planted / stepping foot buffers (length 4)
  plantedX: Float32Array;
  plantedY: Float32Array;
  plantedZ: Float32Array;
  stepStartX: Float32Array;
  stepStartY: Float32Array;
  stepStartZ: Float32Array;
  stepTargetX: Float32Array;
  stepTargetY: Float32Array;
  stepTargetZ: Float32Array;
  stepProgress: Float32Array; // 1.0 = planted, [0..1) = swinging
  stepDuration: Float32Array;
  stepArcHeight: Float32Array;
  // Thermal paw dwell & recoil state
  pawHeatExposure: Float32Array;
  pawRecoilTimer: Float32Array;
  pawSizzleCooldown: Float32Array;
  // Full-body reactive hot-pipe hop state
  hotHopActive: boolean;
  hotHopTimer: number;
  hotHopDuration: number;
  hotHopPeakY: number;
  hotHopCooldown: number;
  hotHopSideSign: number;
  // Physiological clocks
  breathPhase: number;
  heartPhase: number;
  peristalsisPhase: number;
  smoothedHeartBpm: number;
  smoothedSpeed: number;
  smoothedPitch: number;
  smoothedRoll: number;
  smoothedBodyY: number;
  // Reusable output pose & event summary
  pose: CapySkeletalPose;
  events: CapyFootStepEvents;
}

export function createLimbIkScratch(): LimbIkResult {
  return {
    hipPitch: 0,
    hipRoll: 0,
    kneePitch: 0,
    anklePitch: 0,
    toeFlex: 0,
    muscleTension01: 0.2,
  };
}

export function createAnatomyCutawayScratch(): AnatomyCutawayWeights {
  return {
    active: false,
    furOpacity: 1,
    skinOpacity: 0,
    muscleOpacity: 0,
    tendonOpacity: 0,
    skeletonOpacity: 0,
    organsOpacity: 0,
    vascularOpacity: 0,
    nervousOpacity: 0,
    layerLabel: 'Coat',
  };
}

export function createCapySkeletalSimState(): CapySkeletalSimState {
  const stepProgress = new Float32Array(4);
  stepProgress.fill(1.0);
  const stepDuration = new Float32Array(4);
  stepDuration.fill(0.18);
  const stepArcHeight = new Float32Array(4);
  stepArcHeight.fill(0.14);
  const footPlanted = new Uint8Array(4);
  footPlanted.fill(1);
  const pawTempC = new Float32Array(4);
  pawTempC.fill(15);

  return {
    initialized: false,
    lastHeroX: 0,
    lastHeroZ: 0,
    lastHeroYaw: 0,
    gaitCycle: 0,
    plantedX: new Float32Array(4),
    plantedY: new Float32Array(4),
    plantedZ: new Float32Array(4),
    stepStartX: new Float32Array(4),
    stepStartY: new Float32Array(4),
    stepStartZ: new Float32Array(4),
    stepTargetX: new Float32Array(4),
    stepTargetY: new Float32Array(4),
    stepTargetZ: new Float32Array(4),
    stepProgress,
    stepDuration,
    stepArcHeight,
    pawHeatExposure: new Float32Array(4),
    pawRecoilTimer: new Float32Array(4),
    pawSizzleCooldown: new Float32Array(4),
    hotHopActive: false,
    hotHopTimer: 0,
    hotHopDuration: 0.34,
    hotHopPeakY: 0.48,
    hotHopCooldown: 0,
    hotHopSideSign: 1,
    breathPhase: 0,
    heartPhase: 0,
    peristalsisPhase: 0,
    smoothedHeartBpm: 96,
    smoothedSpeed: 0,
    smoothedPitch: 0,
    smoothedRoll: 0,
    smoothedBodyY: 0,
    pose: {
      hipPitch: new Float32Array(4),
      hipRoll: new Float32Array(4),
      kneePitch: new Float32Array(4),
      anklePitch: new Float32Array(4),
      toeFlex: new Float32Array(4),
      muscleTension: new Float32Array(4),
      pawPain01: new Float32Array(4),
      pawTempC,
      footWorldX: new Float32Array(4),
      footWorldY: new Float32Array(4),
      footWorldZ: new Float32Array(4),
      footLiftHeight: new Float32Array(4),
      footPlanted,
      bodyOffsetY: 0,
      pelvisPitch: 0,
      pelvisRoll: 0,
      pelvisYaw: 0,
      lumbarPitch: 0,
      lumbarYaw: 0,
      thoraxPitch: 0,
      thoraxRoll: 0,
      thoraxYaw: 0,
      scapulaShiftL: 0,
      scapulaShiftR: 0,
      neckPitch: 0,
      neckYaw: 0,
      headPitch: 0,
      headYaw: 0,
      headRoll: 0,
      breathPhase: 0,
      ribExpansion01: 0.5,
      heartPhase: 0,
      heartBpm: 96,
      heartPulse01: 0,
      peristalsisPhase: 0,
      nerveActivity01: 0.15,
      hotHopHeightY: 0,
      hotHopPitchRad: 0,
      hotHopRollRad: 0,
      hotUrgency01: 0,
    },
    events: {
      sizzleFootMask: 0,
      hotHopTriggered: false,
      maxPawTempC: 15,
      groundedCount: 4,
      hotPawCount: 0,
      idleEscapeNudgeX: 0,
      idleEscapeNudgeZ: 0,
    },
  };
}

const _ikScratch = createLimbIkScratch();
const _thermalScratch = createFootThermalSampleScratch();
const _safePlaceScratch = createSafeFootPlacementScratch();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Analytical 2-bone limb IK solver for real Capybara limb anatomy in hip-local coordinates
 * (`relX` = lateral, `relY` = vertical down is negative, `relZ` = forward +Z):
 *
 * - In Three.js local coordinates where a straight limb hangs down along `-Y` and `+Z` is forward:
 *   Rotating a downward segment `(0, -L, 0)` by `rotX` around `+X` places its tip at:
 *   `y = -L * cos(rotX)`, `z = -L * sin(rotX)`.
 *   Therefore:
 *   - Negative `rotX` swings the limb FORWARD (`+Z`).
 *   - Positive `rotX` swings the limb BACKWARD (`-Z`).
 * - Forelimb anatomy (`isFront = true`):
 *   Humerus angles slightly caudally (`+rotX`), Elbow sits posteriorly (caudal apex), and
 *   Radius/Ulna flexes FORWARD (`kneePitch <= 0`), matching real quadruped forelimbs!
 * - Hindlimb anatomy (`isFront = false`):
 *   Femur angles slightly cranially (`-rotX`), Stifle/Knee sits anteriorly (cranial apex),
 *   and Tibia/Fibula flexes BACKWARD (`kneePitch >= 0`), matching real capybara hindquarters!
 */
export function solveCapyLimb2BoneIk(
  relX: number,
  relY: number,
  relZ: number,
  upperLen: number,
  lowerLen: number,
  isFront: boolean,
  isPlanted: boolean,
  hotRecoil01: number,
  out: LimbIkResult
): LimbIkResult {
  // Lateral abduction/adduction angle (rotZ rotates (0, -L, 0) to (+L*sin(r), -L*cos(r), 0))
  const downDist = Math.max(0.08, -relY);
  const hipRoll = clamp(Math.atan2(relX, downDist), -0.46, 0.46);
  const planarY = -Math.hypot(relX, downDist);

  const rawDist = Math.hypot(planarY, relZ);
  const minDist = Math.max(0.12, Math.abs(upperLen - lowerLen) + 0.08);
  const maxDist = (upperLen + lowerLen) * 0.992;
  const dist = clamp(rawDist, minDist, maxDist);

  // Law of cosines for interior knee bend angle `beta` in [0..PI]
  const cosBeta = clamp(
    (upperLen * upperLen + lowerLen * lowerLen - dist * dist) / (2 * upperLen * lowerLen),
    -1,
    1
  );
  const interiorKnee = Math.acos(cosBeta);
  // Deviation from straight limb (0 = straight, PI = fully folded)
  const bendMag = Math.max(0.06, Math.PI - interiorKnee);

  // Angle from straight-down (-Y) to the target vector in YZ plane:
  // tip at (y = -d*cos(a), z = -d*sin(a)) => targetAngle = atan2(-relZ, -planarY)
  const targetAngle = Math.atan2(-relZ, Math.max(0.04, -planarY));

  // Offset angle between hip->foot line and upper segment
  const cosAlpha = clamp(
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist),
    -1,
    1
  );
  const alpha = Math.acos(cosAlpha);

  // Forelimb: elbow bends caudally (upper swings back +alpha, forearm bends forward -bendMag)
  // Hindlimb: stifle bends cranially (upper swings forward -alpha, tibia bends back +bendMag)
  const kneeSign = isFront ? -1 : 1;
  const hipPitch = clamp(targetAngle - kneeSign * alpha, -1.25, 1.25);
  const kneePitch = clamp(kneeSign * bendMag, -1.65, 1.65);

  // Keep paw flat against ground when planted; curl toes/ankle upward when recoiling from heat
  let anklePitch: number;
  if (isPlanted && hotRecoil01 < 0.08) {
    anklePitch = clamp(-(hipPitch + kneePitch) * 0.94, -0.95, 0.95);
  } else {
    const neutralLiftAnkle = -(hipPitch + kneePitch) * 0.58;
    const hotCurl = hotRecoil01 * (isFront ? -0.45 : 0.42);
    anklePitch = clamp(neutralLiftAnkle + hotCurl, -1.15, 1.15);
  }

  const toeFlex = clamp(hotRecoil01 * 0.72 + (isPlanted ? 0 : 0.16), 0, 0.9);
  // Muscle tension rises when limb is flexed under load, extending strongly, or recoiling from heat
  const compressionLoad = isPlanted ? clamp(1.0 - dist / maxDist, 0, 1) * 0.65 : 0.25;
  const muscleTension01 = clamp(0.18 + compressionLoad + hotRecoil01 * 0.62, 0.12, 1.0);

  out.hipPitch = hipPitch;
  out.hipRoll = hipRoll;
  out.kneePitch = kneePitch;
  out.anklePitch = anklePitch;
  out.toeFlex = toeFlex;
  out.muscleTension01 = muscleTension01;
  return out;
}

/**
 * Evaluates exact forward kinematics of the 2-bone limb in hip-local coordinates
 * (useful both for contact verification and unit tests validating IK accuracy).
 */
export function evaluateCapyLimbFk(
  hipPitch: number,
  hipRoll: number,
  kneePitch: number,
  upperLen: number,
  lowerLen: number,
  out: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  const yzDown = upperLen * Math.cos(hipPitch) + lowerLen * Math.cos(hipPitch + kneePitch);
  const z = -(upperLen * Math.sin(hipPitch) + lowerLen * Math.sin(hipPitch + kneePitch));
  out.x = yzDown * Math.sin(hipRoll);
  out.y = -yzDown * Math.cos(hipRoll);
  out.z = z;
  return out;
}

/**
 * Computes physiological double-peak ("lub-dub") ventricular contraction pulse [0..1]
 * from cardiac cycle phase in [0..2*PI).
 */
export function evaluateCardiacLubDubPulse(heartPhaseRad: number): number {
  const u = (((heartPhaseRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
  // Primary ventricular systole ("lub") around u = 0.14
  const d1 = (u - 0.14) / 0.065;
  const lub = Math.exp(-d1 * d1);
  // Secondary atrial/aortic recoil ("dub") around u = 0.34
  const d2 = (u - 0.34) / 0.052;
  const dub = 0.58 * Math.exp(-d2 * d2);
  return clamp(lub + dub, 0, 1);
}

/**
 * Progressive multi-layer biological cutaway reveal driven continuously by camera-to-Capybara
 * distance (meters). Starts gentle X-ray translucency below 7.5 m and peels coat to 0.14-0.18
 * by 3.6-3.8 m (while the entire Capybara still fits comfortably on portrait mobile screens)
 * with every internal living system clearly visible, then peels muscles and bone clearer down
 * to 0.18 m close-up inspection.
 */
export function evaluateAnatomyZoomReveal(
  camDistMeters: number,
  out: AnatomyCutawayWeights
): AnatomyCutawayWeights {
  if (!Number.isFinite(camDistMeters) || camDistMeters >= 7.5) {
    out.active = false;
    out.furOpacity = 1.0;
    out.skinOpacity = 0;
    out.muscleOpacity = 0;
    out.tendonOpacity = 0;
    out.skeletonOpacity = 0;
    out.organsOpacity = 0;
    out.vascularOpacity = 0;
    out.nervousOpacity = 0;
    out.layerLabel = 'Coat';
    return out;
  }

  out.active = true;
  // Coat starts turning translucent below 7.4 m, reaches ~0.14-0.18 by 3.6-3.8 m, and ~0.06 rim closer in
  const furPeelOuter = smoothstep01(7.4, 3.65, camDistMeters);
  const furPeelDeep = smoothstep01(3.6, 1.2, camDistMeters);
  out.furOpacity = 1.0 - furPeelOuter * 0.86 - furPeelDeep * 0.08;

  // Translucent pink-amber dermis peeks gently during early zoom, then clears so organs stay vivid
  const skinIn = smoothstep01(7.35, 4.8, camDistMeters);
  const skinOut = smoothstep01(4.1, 2.2, camDistMeters);
  out.skinOpacity = skinIn * (0.34 - skinOut * 0.28);

  // Striated skeletal muscles reveal strongly by 3.8 m (~0.64), then peel glassy-translucent closer in
  const muscleIn = smoothstep01(6.6, 3.85, camDistMeters);
  const muscleOut = smoothstep01(2.6, 0.72, camDistMeters);
  out.muscleOpacity = muscleIn * (0.64 - muscleOut * 0.52);

  // Pearly white tendons stay brightly readable by 3.8 m (~0.90) across mid-zoom and organ depths
  const tendonIn = smoothstep01(6.2, 3.8, camDistMeters);
  const tendonOut = smoothstep01(0.85, 0.36, camDistMeters);
  out.tendonOpacity = tendonIn * (0.9 - tendonOut * 0.4);

  // Skeleton reveals crisply by 3.8 m (~0.94), then turns crystal-translucent bone at < 0.55 m
  const skelIn = smoothstep01(7.0, 3.8, camDistMeters);
  const skelGlass = smoothstep01(0.85, 0.38, camDistMeters);
  out.skeletonOpacity = skelIn * (0.94 - skelGlass * 0.6);

  // Internal organs reveal early (< 7.3 m) and shine vividly by 3.6-3.8 m (~0.85) through 0.96 close-up
  const organsIn = smoothstep01(7.3, 3.8, camDistMeters);
  const organsCloseBoost = smoothstep01(3.4, 1.8, camDistMeters);
  const organsDeepSoften = smoothstep01(0.5, 0.28, camDistMeters);
  out.organsOpacity = organsIn * (0.85 + organsCloseBoost * 0.11 - organsDeepSoften * 0.26);

  // Arterial/venous vascular tree + blood pulses visible by 3.6-3.8 m (~0.82) and vibrant closer in
  const vascIn = smoothstep01(6.2, 3.8, camDistMeters);
  const vascCloseBoost = smoothstep01(3.4, 1.8, camDistMeters);
  out.vascularOpacity = vascIn * (0.82 + vascCloseBoost * 0.14);

  // Brain (cerebrum, cerebellum, olfactory bulbs) + spinal cord + peripheral nerves clearly visible by 3.6-3.8 m (~0.74-0.76)
  const nerveIn = smoothstep01(5.4, 3.65, camDistMeters);
  const nerveCloseBoost = smoothstep01(3.2, 1.2, camDistMeters);
  out.nervousOpacity = nerveIn * (0.76 + nerveCloseBoost * 0.24);

  if (camDistMeters > 4.5) {
    out.layerLabel = 'X-Ray Coat & Organs';
  } else if (camDistMeters > 2.2) {
    out.layerLabel = 'Organs, Muscles & Skeleton';
  } else if (camDistMeters > 0.85) {
    out.layerLabel = 'Organs & Vascular System';
  } else {
    out.layerLabel = 'Brain & Nervous System';
  }
  return out;
}

export interface CapySkeletalStepParams {
  dt: number;
  heroWx: number;
  heroWy: number;
  heroWz: number;
  heroYaw: number;
  heroVelX: number;
  heroVelZ: number;
  heroScale?: number;
  isAirborne: boolean;
  isSwimming: boolean;
  hasWalkIntent: boolean;
  walkDir?: 1 | -1;
  /** Optional terrain height callback in world coordinates `(wx, wz) -> groundY`. */
  sampleGroundY?: (wx: number, wz: number) => number;
  /** Optional Capytorio heat-pipe thermal tile lookup for hot-foot avoidance & hopping. */
  heatPipeLookup?: HeatPipeTileLookup | null;
}

/**
 * Resets/anchors all 4 paws immediately onto the ground beneath the hero (call on teleport/mode switch).
 */
export function snapCapySkeletalFeetToHero(
  state: CapySkeletalSimState,
  heroWx: number,
  heroWy: number,
  heroWz: number,
  heroYaw: number,
  heroScale: number = 1.0,
  sampleGroundY?: (wx: number, wz: number) => number
): void {
  const cosY = Math.cos(heroYaw);
  const sinY = Math.sin(heroYaw);
  for (let i = 0; i < 4; i++) {
    const lx = CAPY_STANCE_LOCAL_X[i] * heroScale;
    const lz = CAPY_STANCE_LOCAL_Z[i] * heroScale;
    const fx = heroWx + lx * cosY + lz * sinY;
    const fz = heroWz - lx * sinY + lz * cosY;
    const fy = sampleGroundY ? sampleGroundY(fx, fz) : heroWy;
    state.plantedX[i] = fx;
    state.plantedY[i] = fy;
    state.plantedZ[i] = fz;
    state.stepStartX[i] = fx;
    state.stepStartY[i] = fy;
    state.stepStartZ[i] = fz;
    state.stepTargetX[i] = fx;
    state.stepTargetY[i] = fy;
    state.stepTargetZ[i] = fz;
    state.stepProgress[i] = 1.0;
    state.pawHeatExposure[i] = 0;
    state.pawRecoilTimer[i] = 0;
    state.pose.footWorldX[i] = fx;
    state.pose.footWorldY[i] = fy;
    state.pose.footWorldZ[i] = fz;
    state.pose.footPlanted[i] = 1;
    state.pose.footLiftHeight[i] = 0;
    state.pose.pawPain01[i] = 0;
    state.pose.pawTempC[i] = 15;
  }
  state.hotHopActive = false;
  state.hotHopTimer = 0;
  state.hotHopCooldown = 0;
  state.lastHeroX = heroWx;
  state.lastHeroZ = heroWz;
  state.lastHeroYaw = heroYaw;
  state.initialized = true;
}

/**
 * Advances the complete Capybara skeletal, foot-placement, hot heat-pipe avoidance,
 * and physiological simulation by `dt` seconds with zero heap allocations.
 */
export function stepCapySkeletalLocomotion(
  state: CapySkeletalSimState,
  params: CapySkeletalStepParams
): CapySkeletalPose {
  const dt = clamp(Number.isFinite(params.dt) ? params.dt : 0.016, 0.001, 0.08);
  const scale = params.heroScale && params.heroScale > 0.1 ? params.heroScale : 1.0;
  const { heroWx, heroWy, heroWz, heroYaw, isAirborne, isSwimming, hasWalkIntent } = params;
  const walkDir: 1 | -1 = params.walkDir ?? 1;
  const lookup = params.heatPipeLookup ?? null;

  // Snap feet on first tick or large teleport (> 4.5 m)
  const teleportDistSq =
    (heroWx - state.lastHeroX) * (heroWx - state.lastHeroX) +
    (heroWz - state.lastHeroZ) * (heroWz - state.lastHeroZ);
  if (!state.initialized || teleportDistSq > 4.5 * 4.5) {
    snapCapySkeletalFeetToHero(state, heroWx, heroWy, heroWz, heroYaw, scale, params.sampleGroundY);
  }

  const dxMove = heroWx - state.lastHeroX;
  const dzMove = heroWz - state.lastHeroZ;
  const instVelX = Math.abs(params.heroVelX) > 0.02 ? params.heroVelX : dxMove / dt;
  const instVelZ = Math.abs(params.heroVelZ) > 0.02 ? params.heroVelZ : dzMove / dt;
  const planarDisp = Math.hypot(dxMove, dzMove);
  const rawSpeed = Math.hypot(instVelX, instVelZ);
  state.smoothedSpeed += (rawSpeed - state.smoothedSpeed) * (1 - Math.exp(-10 * dt));

  const cosY = Math.cos(heroYaw);
  const sinY = Math.sin(heroYaw);
  // Forward unit vector in world XZ (`heroYaw = atan2(dx, dz)`)
  const fwdX = sinY;
  const fwdZ = cosY;

  const ev = state.events;
  ev.sizzleFootMask = 0;
  ev.hotHopTriggered = false;
  ev.maxPawTempC = 15;
  ev.groundedCount = 0;
  ev.hotPawCount = 0;
  ev.idleEscapeNudgeX = 0;
  ev.idleEscapeNudgeZ = 0;

  if (state.hotHopCooldown > 0) state.hotHopCooldown = Math.max(0, state.hotHopCooldown - dt);

  // Advance gait phase coupled to actual ground displacement
  if (planarDisp > 0.001) {
    state.gaitCycle += planarDisp / Math.max(0.16, 0.28 * scale);
  } else if ((isAirborne || isSwimming) && hasWalkIntent) {
    state.gaitCycle += dt * 7.5;
  }

  // Evaluate each foot's thermal state, stepping triggers, and swing/stance arcs
  let maxUrgency = 0;
  let scorchedFootCount = 0;
  let escapeAccumX = 0;
  let escapeAccumZ = 0;
  let escapeWeight = 0;

  // Count currently swinging feet so normal walk respects quadruped stability
  let swingingCount = 0;
  for (let i = 0; i < 4; i++) {
    if (state.stepProgress[i] < 1.0) swingingCount++;
  }

  const speedLead = clamp(state.smoothedSpeed * 0.085, 0, 0.34 * scale);
  const velDirX = state.smoothedSpeed > 0.15 ? instVelX / Math.max(0.15, rawSpeed) : fwdX * walkDir;
  const velDirZ = state.smoothedSpeed > 0.15 ? instVelZ / Math.max(0.15, rawSpeed) : fwdZ * walkDir;

  // Step threshold tightens when turning/walking slowly and widens at trot speed
  const baseStepThresh = (0.24 + Math.min(0.18, state.smoothedSpeed * 0.022)) * scale;

  for (let i = 0; i < 4; i++) {
    if (state.pawSizzleCooldown[i] > 0) {
      state.pawSizzleCooldown[i] = Math.max(0, state.pawSizzleCooldown[i] - dt);
    }

    const hipLx = CAPY_HIP_LOCAL_X[i] * scale;
    const hipLz = CAPY_HIP_LOCAL_Z[i] * scale;
    const hipWx = heroWx + hipLx * cosY + hipLz * sinY;
    const hipWz = heroWz - hipLx * sinY + hipLz * cosY;

    const stanceLx = CAPY_STANCE_LOCAL_X[i] * scale;
    const stanceLz = CAPY_STANCE_LOCAL_Z[i] * scale;
    const idealX = heroWx + stanceLx * cosY + stanceLz * sinY + velDirX * speedLead;
    const idealZ = heroWz - stanceLx * sinY + stanceLz * cosY + velDirZ * speedLead;

    // Sample heat hazard at currently planted foot spot
    sampleFootThermalHazard(state.plantedX[i], state.plantedZ[i], lookup, _thermalScratch);
    const plantedHeatDanger = _thermalScratch.heatDanger01;
    const plantedTempC = _thermalScratch.temperatureC;
    const plantedPipeY = _thermalScratch.surfaceY;
    if (plantedTempC > ev.maxPawTempC) ev.maxPawTempC = plantedTempC;
    if (plantedHeatDanger > maxUrgency) maxUrgency = plantedHeatDanger;

    if (plantedHeatDanger > 0.05 && !isAirborne && !isSwimming && !state.hotHopActive) {
      escapeAccumX += _thermalScratch.escapeDirX * plantedHeatDanger;
      escapeAccumZ += _thermalScratch.escapeDirZ * plantedHeatDanger;
      escapeWeight += plantedHeatDanger;
    }

    if (isAirborne || isSwimming || state.hotHopActive) {
      // Airborne / Hopping / Swimming: smoothly track ideal safe landing spot ahead
      findCoolestFootPlacement(
        idealX,
        idealZ,
        hipWx,
        hipWz,
        0.46 * scale,
        state.plantedX,
        state.plantedZ,
        i,
        lookup,
        _safePlaceScratch
      );
      const baseGndY = params.sampleGroundY ? params.sampleGroundY(_safePlaceScratch.x, _safePlaceScratch.z) : heroWy;
      state.plantedX[i] = _safePlaceScratch.x;
      state.plantedZ[i] = _safePlaceScratch.z;
      state.plantedY[i] = baseGndY + _safePlaceScratch.surfaceY;
      state.stepProgress[i] = 1.0;
      state.pawHeatExposure[i] = Math.max(0, state.pawHeatExposure[i] - dt * 3.5);
      state.pawRecoilTimer[i] = Math.max(0, state.pawRecoilTimer[i] - dt * 1.4);
    } else if (state.stepProgress[i] < 1.0) {
      // Currently mid-step: advance swing arc toward target
      state.stepProgress[i] = Math.min(1.0, state.stepProgress[i] + dt / Math.max(0.08, state.stepDuration[i]));
      const u = state.stepProgress[i];
      // Smooth cubic ease-in-out horizontally
      const easeU = u * u * (3 - 2 * u);
      const curX = state.stepStartX[i] + (state.stepTargetX[i] - state.stepStartX[i]) * easeU;
      const curZ = state.stepStartZ[i] + (state.stepTargetZ[i] - state.stepStartZ[i]) * easeU;
      const curBaseY = state.stepStartY[i] + (state.stepTargetY[i] - state.stepStartY[i]) * easeU;
      const lift = Math.sin(u * Math.PI) * state.stepArcHeight[i];

      state.pose.footWorldX[i] = curX;
      state.pose.footWorldY[i] = curBaseY + lift;
      state.pose.footWorldZ[i] = curZ;
      state.pose.footLiftHeight[i] = lift;
      state.pose.footPlanted[i] = 0;

      if (u >= 1.0) {
        state.plantedX[i] = state.stepTargetX[i];
        state.plantedY[i] = state.stepTargetY[i];
        state.plantedZ[i] = state.stepTargetZ[i];
        swingingCount = Math.max(0, swingingCount - 1);
      }
      state.pawHeatExposure[i] = Math.max(0, state.pawHeatExposure[i] - dt * 4.0);
    } else {
      // Foot is planted: keep locked to exact world spot (zero ice-skating!)
      const gndY = params.sampleGroundY
        ? params.sampleGroundY(state.plantedX[i], state.plantedZ[i])
        : heroWy;
      state.plantedY[i] = gndY + plantedPipeY;

      // Accumulate thermal discomfort if standing on scorching copper
      if (plantedHeatDanger > 0.05) {
        state.pawHeatExposure[i] = Math.min(1.0, state.pawHeatExposure[i] + dt * (1.8 + plantedHeatDanger * 4.4));
        scorchedFootCount++;
        ev.hotPawCount++;
        if (state.pawSizzleCooldown[i] <= 0 && state.pawHeatExposure[i] > 0.07) {
          ev.sizzleFootMask |= 1 << i;
          state.pawSizzleCooldown[i] = 0.28 + (1 - plantedHeatDanger) * 0.25;
        }
      } else {
        state.pawHeatExposure[i] = Math.max(0, state.pawHeatExposure[i] - dt * 2.8);
      }

      const driftDist = Math.hypot(idealX - state.plantedX[i], idealZ - state.plantedZ[i]);
      const diagonalIdx = i === FOOT_FL ? FOOT_BR : i === FOOT_FR ? FOOT_BL : i === FOOT_BL ? FOOT_FR : FOOT_FL;
      const sameSideIdx = i === FOOT_FL ? FOOT_BL : i === FOOT_BL ? FOOT_FL : i === FOOT_FR ? FOOT_BR : FOOT_FR;
      const sameSideSwinging = state.stepProgress[sameSideIdx] < 0.72;
      const diagSwinging = state.stepProgress[diagonalIdx] < 0.65;

      const hotWantsImmediateStep =
        plantedHeatDanger > 0.05 && state.pawHeatExposure[i] > (0.12 + (1 - plantedHeatDanger) * 0.14);
      const normalWantsStep =
        driftDist > baseStepThresh && !sameSideSwinging && (swingingCount < 2 || driftDist > baseStepThresh * 1.45);

      // Don't lift all 4 feet via walking step unless hot recoil forces an urgent hop-step
      const canStep = hotWantsImmediateStep
        ? swingingCount < 2 || (!diagSwinging && swingingCount < 3)
        : normalWantsStep;

      if (canStep) {
        findCoolestFootPlacement(
          idealX,
          idealZ,
          hipWx,
          hipWz,
          0.46 * scale,
          state.plantedX,
          state.plantedZ,
          i,
          lookup,
          _safePlaceScratch
        );
        const targetGndY = params.sampleGroundY
          ? params.sampleGroundY(_safePlaceScratch.x, _safePlaceScratch.z)
          : heroWy;

        state.stepStartX[i] = state.plantedX[i];
        state.stepStartY[i] = state.plantedY[i];
        state.stepStartZ[i] = state.plantedZ[i];
        state.stepTargetX[i] = _safePlaceScratch.x;
        state.stepTargetY[i] = targetGndY + _safePlaceScratch.surfaceY;
        state.stepTargetZ[i] = _safePlaceScratch.z;
        state.stepProgress[i] = 0.001;
        state.stepDuration[i] = hotWantsImmediateStep
          ? clamp(0.14 - plantedHeatDanger * 0.04, 0.09, 0.16)
          : clamp(0.21 - state.smoothedSpeed * 0.011, 0.10, 0.24);
        state.stepArcHeight[i] = hotWantsImmediateStep
          ? (0.24 + plantedHeatDanger * 0.14) * scale
          : (0.11 + Math.min(0.11, state.smoothedSpeed * 0.014)) * scale;
        if (hotWantsImmediateStep) {
          state.pawRecoilTimer[i] = 0.26;
          if (state.pawSizzleCooldown[i] <= 0) {
            ev.sizzleFootMask |= 1 << i;
            state.pawSizzleCooldown[i] = 0.24;
          }
        }
        swingingCount++;
        state.pose.footPlanted[i] = 0;
        state.pose.footLiftHeight[i] = 0.03 * scale;
        state.pose.footWorldX[i] = state.plantedX[i];
        state.pose.footWorldY[i] = state.plantedY[i] + 0.03 * scale;
        state.pose.footWorldZ[i] = state.plantedZ[i];
      } else {
        // Stay planted (if hot and unable to step yet, do a quick tip-toe micro-lift recoil!)
        const tipToeLift =
          plantedHeatDanger > 0.12 && state.pawHeatExposure[i] > 0.10
            ? Math.abs(Math.sin(state.breathPhase * 6.5 + i * 1.7)) * 0.09 * plantedHeatDanger * scale
            : 0;
        state.pose.footWorldX[i] = state.plantedX[i];
        state.pose.footWorldY[i] = state.plantedY[i] + tipToeLift;
        state.pose.footWorldZ[i] = state.plantedZ[i];
        state.pose.footLiftHeight[i] = tipToeLift;
        state.pose.footPlanted[i] = tipToeLift > 0.025 ? 0 : 1;
        if (state.pose.footPlanted[i]) ev.groundedCount++;
      }
    }

    if (state.pawRecoilTimer[i] > 0) {
      state.pawRecoilTimer[i] = Math.max(0, state.pawRecoilTimer[i] - dt);
    }

    state.pose.pawTempC[i] = plantedTempC;
    state.pose.pawPain01[i] = clamp(
      Math.max(state.pawHeatExposure[i], state.pawRecoilTimer[i] * 3.0),
      0,
      1
    );
  }

  // Trigger a lively full-body hot-pipe hop when stepping onto scorching metal (>=2 hot paws,
  // or walking over hot copper, or lingering on a hot hub where no cool pocket fits all paws)
  const heroCenterSample = sampleFootThermalHazard(heroWx, heroWz, lookup, _thermalScratch, 0.14);
  if (heroCenterSample.heatDanger01 > maxUrgency) {
    maxUrgency = heroCenterSample.heatDanger01;
  }
  if (heroCenterSample.temperatureC > ev.maxPawTempC) {
    ev.maxPawTempC = heroCenterSample.temperatureC;
  }

  if (
    !isAirborne &&
    !isSwimming &&
    !state.hotHopActive &&
    state.hotHopCooldown <= 0 &&
    maxUrgency > 0.08 &&
    (scorchedFootCount >= 2 ||
      (scorchedFootCount >= 1 && (state.smoothedSpeed > 0.7 || heroCenterSample.isHot)))
  ) {
    state.hotHopActive = true;
    state.hotHopTimer = 0.001;
    state.hotHopDuration = clamp(0.35 - maxUrgency * 0.07, 0.24, 0.36);
    state.hotHopPeakY = (0.36 + maxUrgency * 0.34) * scale;
    state.hotHopCooldown = clamp(0.22 - maxUrgency * 0.08, 0.11, 0.24);
    state.hotHopSideSign = -state.hotHopSideSign;
    ev.hotHopTriggered = true;
    // Emit steam & afferent nociceptive pain recoil under whichever paws were scorched on launch
    for (let i = 0; i < 4; i++) {
      if (state.pose.pawPain01[i] > 0.05 || state.pawHeatExposure[i] > 0.05) {
        ev.sizzleFootMask |= 1 << i;
        state.pawRecoilTimer[i] = Math.max(state.pawRecoilTimer[i], 0.30 * maxUrgency);
        state.pose.pawPain01[i] = Math.max(state.pose.pawPain01[i], clamp(0.45 + maxUrgency * 0.55, 0, 1));
      }
    }
  }

  // Evaluate active hot-pipe hop trajectory (parabolic arc with launch crouch & expressive tuck)
  let hotHopY = 0;
  let hotHopPitch = 0;
  let hotHopRoll = 0;
  if (state.hotHopActive) {
    state.hotHopTimer += dt;
    const p = state.hotHopTimer / Math.max(0.12, state.hotHopDuration);
    if (p >= 1.0) {
      state.hotHopActive = false;
      state.hotHopTimer = 0;
    } else {
      const arc = 4 * p * (1 - p); // 0 -> 1 -> 0 smooth parabola
      hotHopY = arc * state.hotHopPeakY;
      // Nose pitches up on spring launch, dips slightly approaching landing
      hotHopPitch = (0.5 - p) * 0.34 * (0.6 + maxUrgency * 0.4);
      // Playful alternating side-lean ("ouch-hop!")
      hotHopRoll = Math.sin(p * Math.PI) * 0.13 * state.hotHopSideSign * (0.5 + maxUrgency * 0.5);
    }
  }

  if (escapeWeight > 0.01 && !hasWalkIntent) {
    const eLen = Math.hypot(escapeAccumX, escapeAccumZ);
    if (eLen > 1e-4) {
      ev.idleEscapeNudgeX = (escapeAccumX / eLen) * clamp(maxUrgency, 0, 1);
      ev.idleEscapeNudgeZ = (escapeAccumZ / eLen) * clamp(maxUrgency, 0, 1);
    }
  }

  // Compute support-plane pitch/roll & skeletal torso drop from the 4 solved foot heights
  const frontAvgY = (state.pose.footWorldY[FOOT_FL] + state.pose.footWorldY[FOOT_FR]) * 0.5;
  const backAvgY = (state.pose.footWorldY[FOOT_BL] + state.pose.footWorldY[FOOT_BR]) * 0.5;
  const leftAvgY = (state.pose.footWorldY[FOOT_FL] + state.pose.footWorldY[FOOT_BL]) * 0.5;
  const rightAvgY = (state.pose.footWorldY[FOOT_FR] + state.pose.footWorldY[FOOT_BR]) * 0.5;
  const avgFootY = (frontAvgY + backAvgY) * 0.5;

  const targetTerrainPitch = clamp(Math.atan2(backAvgY - frontAvgY, 1.0 * scale), -0.36, 0.36);
  const targetTerrainRoll = clamp(Math.atan2(leftAvgY - rightAvgY, 0.72 * scale), -0.32, 0.32);
  const targetBodyLiftY = clamp(avgFootY - heroWy, -0.18 * scale, 0.24 * scale);

  const postureBlend = 1 - Math.exp(-14 * dt);
  state.smoothedPitch += (targetTerrainPitch - state.smoothedPitch) * postureBlend;
  state.smoothedRoll += (targetTerrainRoll - state.smoothedRoll) * postureBlend;
  state.smoothedBodyY += (targetBodyLiftY - state.smoothedBodyY) * postureBlend;

  // Dynamic gait spine bounce & lateral S-curve undulation (real quadruped biomechanics)
  const strideActivity = clamp(state.smoothedSpeed / 6.5, 0, 1);
  const spineWave = Math.sin(state.gaitCycle);
  const doubleWave = Math.sin(state.gaitCycle * 2.0);
  const gaitBob = -0.024 * doubleWave * strideActivity * scale;
  const totalBodyY = heroWy + state.smoothedBodyY + gaitBob + hotHopY;

  // Solve 2-bone analytical IK for all 4 limbs against their true world foot targets!
  for (let i = 0; i < 4; i++) {
    const isFront = i === FOOT_FL || i === FOOT_FR;
    const hipLx = CAPY_HIP_LOCAL_X[i] * scale;
    const hipLy = CAPY_HIP_LOCAL_Y[i] * scale;
    const hipLz = CAPY_HIP_LOCAL_Z[i] * scale;

    let relX: number;
    let relY: number;
    let relZ: number;

    if (isAirborne || isSwimming || state.hotHopActive) {
      // Mid-air hop / swim tuck: tuck limbs expressively underneath body during hot-hop!
      const hopPhase = state.hotHopActive
        ? Math.sin((state.hotHopTimer / Math.max(0.12, state.hotHopDuration)) * Math.PI)
        : 0;
      const swimCycle = Math.sin(state.gaitCycle + (i === FOOT_FL || i === FOOT_BR ? 0 : Math.PI));
      const tuckY = state.hotHopActive
        ? -0.33 + hopPhase * 0.13
        : isSwimming
          ? -0.44 + swimCycle * 0.08
          : -0.42;
      const tuckZ = state.hotHopActive
        ? (isFront ? 0.14 : -0.14) * hopPhase
        : isSwimming
          ? swimCycle * 0.22
          : (isFront ? 0.12 : -0.12);
      relX = 0;
      relY = tuckY * scale;
      relZ = tuckZ * scale;
    } else {
      const hipWx = heroWx + hipLx * cosY + hipLz * sinY;
      const hipWy = totalBodyY + hipLy;
      const hipWz = heroWz - hipLx * sinY + hipLz * cosY;

      // Transform (footWorld - hipWorld) into hero local frame (inverse yaw rotation)
      const dxW = state.pose.footWorldX[i] - hipWx;
      const dyW = state.pose.footWorldY[i] - hipWy;
      const dzW = state.pose.footWorldZ[i] - hipWz;

      relX = dxW * cosY - dzW * sinY;
      relY = dyW;
      relZ = dxW * sinY + dzW * cosY;
    }

    solveCapyLimb2BoneIk(
      relX / scale,
      relY / scale,
      relZ / scale,
      CAPY_LIMB_UPPER_LEN[i],
      CAPY_LIMB_LOWER_LEN[i],
      isFront,
      state.pose.footPlanted[i] === 1 && !state.hotHopActive && !isAirborne,
      state.pose.pawPain01[i],
      _ikScratch
    );

    state.pose.hipPitch[i] = _ikScratch.hipPitch;
    state.pose.hipRoll[i] = _ikScratch.hipRoll;
    state.pose.kneePitch[i] = _ikScratch.kneePitch;
    state.pose.anklePitch[i] = _ikScratch.anklePitch;
    state.pose.toeFlex[i] = _ikScratch.toeFlex;
    state.pose.muscleTension[i] = _ikScratch.muscleTension01;
  }

  // Advance physiological cardiopulmonary, digestive & neural clocks
  const targetHeartBpm = clamp(94 + strideActivity * 46 + maxUrgency * 48, 86, 188);
  state.smoothedHeartBpm += (targetHeartBpm - state.smoothedHeartBpm) * (1 - Math.exp(-3.5 * dt));
  const heartRadPerSec = (state.smoothedHeartBpm / 60) * Math.PI * 2;
  state.heartPhase = (state.heartPhase + dt * heartRadPerSec) % (Math.PI * 2);

  // Capybara respiratory rate ~30 breaths/min resting -> ~68 breaths/min hopping on hot pipes
  const breathHz = 0.52 + strideActivity * 0.36 + maxUrgency * 0.45;
  state.breathPhase = (state.breathPhase + dt * breathHz * Math.PI * 2) % (Math.PI * 2);
  state.peristalsisPhase = (state.peristalsisPhase + dt * 1.45) % (Math.PI * 2);

  const pose = state.pose;
  pose.bodyOffsetY = state.smoothedBodyY + gaitBob;
  pose.hotHopHeightY = hotHopY;
  pose.hotHopPitchRad = hotHopPitch;
  pose.hotHopRollRad = hotHopRoll;
  pose.hotUrgency01 = maxUrgency;

  // Articulated spine segments: pelvis, lumbar flexion, thorax counter-rotation & sliding scapulae
  const hopArch = state.hotHopActive
    ? Math.sin((state.hotHopTimer / Math.max(0.12, state.hotHopDuration)) * Math.PI) * 0.16
    : 0;
  pose.pelvisPitch = state.smoothedPitch * 0.65 - hopArch * 0.8 + doubleWave * 0.03 * strideActivity;
  pose.pelvisRoll = state.smoothedRoll * 0.72 + spineWave * 0.055 * strideActivity;
  pose.pelvisYaw = -spineWave * 0.055 * strideActivity;

  pose.lumbarPitch = hopArch * 1.15 - doubleWave * 0.028 * strideActivity;
  pose.lumbarYaw = spineWave * 0.072 * strideActivity;

  pose.thoraxPitch = state.smoothedPitch * 0.55 + hopArch * 0.45;
  pose.thoraxRoll = state.smoothedRoll * 0.60 - spineWave * 0.038 * strideActivity;
  pose.thoraxYaw = spineWave * 0.048 * strideActivity;

  // Real quadruped sliding scapulae lift dorsally on the weight-bearing forelimb
  pose.scapulaShiftL = (pose.footPlanted[FOOT_FL] ? 0.022 : -0.014) + Math.max(0, -pose.hipPitch[FOOT_FL]) * 0.025;
  pose.scapulaShiftR = (pose.footPlanted[FOOT_FR] ? 0.022 : -0.014) + Math.max(0, -pose.hipPitch[FOOT_FR]) * 0.025;

  // Vestibulo-ocular head stabilization (keeps serene capybara head level while walking,
  // glances nervously down/up when hopping off scorching pipes!)
  const yawDeltaRate = clamp(Math.atan2(Math.sin(heroYaw - state.lastHeroYaw), Math.cos(heroYaw - state.lastHeroYaw)) / dt, -5, 5);
  pose.neckPitch = -pose.thoraxPitch * 0.55 + (maxUrgency > 0.15 ? 0.12 * maxUrgency : 0);
  pose.neckYaw = clamp(yawDeltaRate * 0.08, -0.32, 0.32);
  pose.headPitch = -pose.thoraxPitch * 0.35 - hotHopPitch * 0.45 + (maxUrgency > 0.2 ? 0.16 * maxUrgency * Math.sin(state.breathPhase * 2.5) : 0);
  pose.headYaw = clamp(yawDeltaRate * 0.11 - pose.thoraxYaw * 0.65, -0.38, 0.38);
  pose.headRoll = -pose.thoraxRoll * 0.55;

  pose.breathPhase = state.breathPhase;
  pose.ribExpansion01 = 0.5 + 0.5 * Math.sin(state.breathPhase);
  pose.heartPhase = state.heartPhase;
  pose.heartBpm = state.smoothedHeartBpm;
  pose.heartPulse01 = evaluateCardiacLubDubPulse(state.heartPhase);
  pose.peristalsisPhase = state.peristalsisPhase;
  pose.nerveActivity01 = clamp(0.18 + strideActivity * 0.42 + maxUrgency * 0.65, 0.15, 1.0);

  state.lastHeroX = heroWx;
  state.lastHeroZ = heroWz;
  state.lastHeroYaw = heroYaw;
  return pose;
}
