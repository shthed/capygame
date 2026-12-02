/**
 * Pure, zero-allocation 3D biological explorer camera math, organ/subsystem catalog,
 * and selective X-ray cutaway/highlight weighting for inspecting the living Capybara.
 *
 * Intentionally free of Three.js imports so browser runtime and `node:test` run identical math.
 */

import type { AnatomyCutawayWeights } from './CapySkeletalLocomotionSolver';

export type AnatomySubsystemId =
  | 'overview'
  | 'brain'
  | 'nervous'
  | 'heart'
  | 'lungs'
  | 'vascular'
  | 'digestive'
  | 'skeleton'
  | 'muscles'
  | 'tendons'
  | 'skin';

export interface AnatomySubsystemSpec {
  id: AnatomySubsystemId;
  label: string;
  shortLabel: string;
  accentHex: string;
  description: string;
  /** Ideal hero-local 3D focus target (meters, scale = 1). */
  focusX: number;
  focusY: number;
  focusZ: number;
  /** Ideal hero-local orbit yaw (rad, 0 = front +Z, PI/2 = right flank +X, -PI/2 = left flank -X). */
  idealYawRad: number;
  /** Ideal camera elevation pitch (rad, positive looks slightly down). */
  idealPitchRad: number;
  /** Ideal camera distance from the focus target (meters). */
  idealRadiusM: number;
}

export const ANATOMY_SUBSYSTEM_SPECS: readonly AnatomySubsystemSpec[] = [
  {
    id: 'overview',
    label: 'Full Body Cutaway',
    shortLabel: 'All',
    accentHex: '#38bdf8',
    description: 'Progressive depth-peeling X-ray across every living system as you zoom in and out.',
    focusX: 0.0,
    focusY: 0.76,
    focusZ: 0.08,
    idealYawRad: 1.08,
    idealPitchRad: 0.28,
    idealRadiusM: 3.5,
  },
  {
    id: 'brain',
    label: 'Brain & Cranium',
    shortLabel: 'Brain',
    accentHex: '#f472b6',
    description: 'Folded cerebrum, balance-coordinating cerebellum, prominent olfactory bulbs, and brainstem.',
    focusX: 0.0,
    focusY: 0.86,
    focusZ: 0.24,
    idealYawRad: 0.88,
    idealPitchRad: 0.26,
    idealRadiusM: 3.2,
  },
  {
    id: 'nervous',
    label: 'Nervous System',
    shortLabel: 'Nerves',
    accentHex: '#22d3ee',
    description: 'Spinal cord, brachial & sciatic nerve plexuses carrying motor commands and hot-paw pain reflexes.',
    focusX: 0.0,
    focusY: 0.80,
    focusZ: 0.12,
    idealYawRad: 1.18,
    idealPitchRad: 0.34,
    idealRadiusM: 3.5,
  },
  {
    id: 'heart',
    label: 'Heart (Cardiac)',
    shortLabel: 'Heart',
    accentHex: '#ef4444',
    description: 'Four-chambered myocardium and aortic arch beating in real lub-dub rhythm synced to exertion.',
    focusX: -0.02,
    focusY: 0.74,
    focusZ: 0.14,
    idealYawRad: -1.08,
    idealPitchRad: 0.22,
    idealRadiusM: 3.2,
  },
  {
    id: 'lungs',
    label: 'Lungs & Diaphragm',
    shortLabel: 'Lungs',
    accentHex: '#fb7185',
    description: 'Ringed trachea, twin inflating spongy lungs, and pumping muscular diaphragm dome.',
    focusX: 0.0,
    focusY: 0.76,
    focusZ: 0.14,
    idealYawRad: 1.12,
    idealPitchRad: 0.24,
    idealRadiusM: 3.3,
  },
  {
    id: 'vascular',
    label: 'Vascular System',
    shortLabel: 'Vessels',
    accentHex: '#f87171',
    description: 'Crimson arterial tree, sapphire venous return, and live flowing blood-cell pulses.',
    focusX: 0.0,
    focusY: 0.76,
    focusZ: 0.10,
    idealYawRad: 1.22,
    idealPitchRad: 0.24,
    idealRadiusM: 3.5,
  },
  {
    id: 'digestive',
    label: 'Digestive & Viscera',
    shortLabel: 'Viscera',
    accentHex: '#f59e0b',
    description: 'Liver, stomach, giant herbivorous hindgut-fermenting capybara cecum, intestines, and kidneys.',
    focusX: 0.0,
    focusY: 0.72,
    focusZ: -0.02,
    idealYawRad: -1.22,
    idealPitchRad: 0.24,
    idealRadiusM: 3.4,
  },
  {
    id: 'skeleton',
    label: 'Skeleton & Joints',
    shortLabel: 'Skeleton',
    accentHex: '#fef3c7',
    description: 'Skull, 14 flexing vertebrae, breathing ribcage, sliding scapulae, pelvis, and 2-bone IK limbs.',
    focusX: 0.0,
    focusY: 0.75,
    focusZ: 0.06,
    idealYawRad: 1.28,
    idealPitchRad: 0.26,
    idealRadiusM: 3.6,
  },
  {
    id: 'muscles',
    label: 'Skeletal Muscles',
    shortLabel: 'Muscles',
    accentHex: '#dc2626',
    description: 'Striated back, jaw, haunch, and limb extensors/flexors bulging under real stance and hop loads.',
    focusX: 0.0,
    focusY: 0.75,
    focusZ: 0.06,
    idealYawRad: 1.24,
    idealPitchRad: 0.24,
    idealRadiusM: 3.6,
  },
  {
    id: 'tendons',
    label: 'Tendons & Ligaments',
    shortLabel: 'Tendons',
    accentHex: '#e7e5e4',
    description: 'Nuchal/supraspinous fascia, patellar, Achilles, and digital flexor tendons pulling taut with every stride.',
    focusX: 0.0,
    focusY: 0.70,
    focusZ: -0.02,
    idealYawRad: 1.32,
    idealPitchRad: 0.22,
    idealRadiusM: 3.5,
  },
  {
    id: 'skin',
    label: 'Skin & Dermis',
    shortLabel: 'Skin',
    accentHex: '#fdba74',
    description: 'Translucent sub-dermal membrane bridging the outer plush fur coat and superficial musculature.',
    focusX: 0.0,
    focusY: 0.76,
    focusZ: 0.08,
    idealYawRad: 1.05,
    idealPitchRad: 0.26,
    idealRadiusM: 3.8,
  },
];

export const ANATOMY_CAMERA_MIN_RADIUS_M = 0.18;
export const ANATOMY_AUTO_ENGAGE_RADIUS_M = 4.5;
export const ANATOMY_CAMERA_MAX_RADIUS_M = 6.2;
export const ANATOMY_CAMERA_MIN_PITCH_RAD = -0.78;
export const ANATOMY_CAMERA_MAX_PITCH_RAD = 1.28;

export const ANATOMY_PAN_MIN_X = -0.85;
export const ANATOMY_PAN_MAX_X = 0.85;
export const ANATOMY_PAN_MIN_Y = 0.0;
export const ANATOMY_PAN_MAX_Y = 1.65;
export const ANATOMY_PAN_MIN_Z = -1.1;
export const ANATOMY_PAN_MAX_Z = 1.6;

export interface CapyAnatomyCameraState {
  /** True when the intelligent 3D anatomical orbit/pan explorer camera owns framing. */
  active: boolean;
  /** Active highlighted/focused organ subsystem ('overview' = continuous depth cutaway). */
  selectedSubsystem: AnatomySubsystemId;
  // Current smoothed spherical orbit around hero-local focus target
  yawRad: number;
  pitchRad: number;
  radiusM: number;
  panX: number;
  panY: number;
  panZ: number;
  // Desired targets (driven by user orbit/pan/zoom or intelligent organ-focus flights)
  targetYawRad: number;
  targetPitchRad: number;
  targetRadiusM: number;
  targetPanX: number;
  targetPanY: number;
  targetPanZ: number;
  /** Subtle pulsing clock [0..2PI) for highlighted organ shimmer. */
  highlightPulseRad: number;
}

export interface AnatomySubsystemHighlightWeights {
  selectedSubsystem: AnatomySubsystemId;
  /** Pulse intensity [0..1] for emissive spotlighting of the selected organ. */
  highlightPulse01: number;
  // Per-organ multipliers [0..1] allowing sub-organ spotlighting inside the viscera & CNS layers
  heartAlphaMult: number;
  lungsAlphaMult: number;
  digestiveAlphaMult: number;
  brainAlphaMult: number;
  nervesAlphaMult: number;
  // Emissive boost [0..1] applied specifically to the focused subsystem
  heartBoost: number;
  lungsBoost: number;
  digestiveBoost: number;
  vascularBoost: number;
  brainBoost: number;
  nervesBoost: number;
  skeletonBoost: number;
  muscleBoost: number;
  tendonBoost: number;
  skinBoost: number;
}

export interface AnatomyCameraWorldPose {
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  effectiveRadiusM: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function getAnatomySubsystemSpec(id: AnatomySubsystemId): AnatomySubsystemSpec {
  for (let i = 0; i < ANATOMY_SUBSYSTEM_SPECS.length; i++) {
    if (ANATOMY_SUBSYSTEM_SPECS[i].id === id) return ANATOMY_SUBSYSTEM_SPECS[i];
  }
  return ANATOMY_SUBSYSTEM_SPECS[0];
}

export function createCapyAnatomyCameraState(): CapyAnatomyCameraState {
  const ov = ANATOMY_SUBSYSTEM_SPECS[0];
  return {
    active: false,
    selectedSubsystem: 'overview',
    yawRad: ov.idealYawRad,
    pitchRad: ov.idealPitchRad,
    radiusM: ov.idealRadiusM,
    panX: ov.focusX,
    panY: ov.focusY,
    panZ: ov.focusZ,
    targetYawRad: ov.idealYawRad,
    targetPitchRad: ov.idealPitchRad,
    targetRadiusM: ov.idealRadiusM,
    targetPanX: ov.focusX,
    targetPanY: ov.focusY,
    targetPanZ: ov.focusZ,
    highlightPulseRad: 0,
  };
}

export function createAnatomyHighlightScratch(): AnatomySubsystemHighlightWeights {
  return {
    selectedSubsystem: 'overview',
    highlightPulse01: 0,
    heartAlphaMult: 1,
    lungsAlphaMult: 1,
    digestiveAlphaMult: 1,
    brainAlphaMult: 1,
    nervesAlphaMult: 1,
    heartBoost: 0,
    lungsBoost: 0,
    digestiveBoost: 0,
    vascularBoost: 0,
    brainBoost: 0,
    nervesBoost: 0,
    skeletonBoost: 0,
    muscleBoost: 0,
    tendonBoost: 0,
    skinBoost: 0,
  };
}

export function createAnatomyCameraWorldPoseScratch(): AnatomyCameraWorldPose {
  return {
    camX: 0,
    camY: 0,
    camZ: 0,
    lookX: 0,
    lookY: 0,
    lookZ: 0,
    effectiveRadiusM: 1.5,
  };
}

/**
 * Computes a comfortable viewing radius that keeps the full transparent Capybara body
 * (~2.35 m snout-to-tail) framed nicely on both landscape desktops and narrow portrait phones.
 */
export function computeAnatomyFramingRadiusM(
  baseRadiusM: number,
  viewportAspect?: number,
  maxRadiusM: number = ANATOMY_CAMERA_MAX_RADIUS_M
): number {
  const safeBase = Number.isFinite(baseRadiusM) ? baseRadiusM : 3.5;
  const safeMax = Number.isFinite(maxRadiusM)
    ? Math.max(ANATOMY_CAMERA_MIN_RADIUS_M, maxRadiusM)
    : ANATOMY_CAMERA_MAX_RADIUS_M;
  if (
    viewportAspect === undefined ||
    !Number.isFinite(viewportAspect) ||
    viewportAspect <= 0 ||
    viewportAspect >= 1.0
  ) {
    return clamp(safeBase, ANATOMY_CAMERA_MIN_RADIUS_M, safeMax);
  }
  // At 58 deg vertical FOV, tan(29 deg) ~= 0.5543; preserve >= 1.42 m horizontal half-width
  // so the full transparent Capybara body + head orange fit comfortably inside portrait viewports.
  const safeAspect = clamp(viewportAspect, 0.38, 1.0);
  const portraitFullBodyRadiusM = 1.42 / (0.5543 * safeAspect);
  return clamp(Math.max(safeBase, portraitFullBodyRadiusM), ANATOMY_CAMERA_MIN_RADIUS_M, safeMax);
}

/**
 * Intelligently flies the 3D biology camera to frame and highlight any Capybara subsystem,
 * computing smooth target yaw, pitch, zoom distance, and hero-local 3D focus coordinates.
 */
export function focusAnatomySubsystem(
  state: CapyAnatomyCameraState,
  subsystemId: AnatomySubsystemId,
  seedFromCurrentWorldCam?: {
    camX: number;
    camY: number;
    camZ: number;
    heroWx: number;
    heroWy: number;
    heroWz: number;
    heroYaw: number;
    heroScale: number;
  },
  preserveSeededPose: boolean = false,
  viewportAspect?: number
): void {
  const spec = getAnatomySubsystemSpec(subsystemId);
  let seededLive = false;
  if (
    !state.active &&
    seedFromCurrentWorldCam &&
    Number.isFinite(seedFromCurrentWorldCam.camX) &&
    Number.isFinite(seedFromCurrentWorldCam.camY) &&
    Number.isFinite(seedFromCurrentWorldCam.camZ) &&
    Number.isFinite(seedFromCurrentWorldCam.heroWx) &&
    Number.isFinite(seedFromCurrentWorldCam.heroWy) &&
    Number.isFinite(seedFromCurrentWorldCam.heroWz) &&
    Number.isFinite(seedFromCurrentWorldCam.heroYaw) &&
    Number.isFinite(seedFromCurrentWorldCam.heroScale)
  ) {
    // Seed current spherical coordinates from live camera so the fly-in starts smoothly from where you were!
    const s = clamp(seedFromCurrentWorldCam.heroScale, 0.5, 100);
    const cosY = Math.cos(seedFromCurrentWorldCam.heroYaw);
    const sinY = Math.sin(seedFromCurrentWorldCam.heroYaw);
    const seedPanX = 0;
    const seedPanY = 0.78;
    const seedPanZ = 0.08;
    const seedLookWx =
      seedFromCurrentWorldCam.heroWx + (seedPanX * cosY + seedPanZ * sinY) * s;
    const seedLookWy = seedFromCurrentWorldCam.heroWy + seedPanY * s;
    const seedLookWz =
      seedFromCurrentWorldCam.heroWz + (-seedPanX * sinY + seedPanZ * cosY) * s;
    const dxW = seedFromCurrentWorldCam.camX - seedLookWx;
    const dyW = seedFromCurrentWorldCam.camY - seedLookWy;
    const dzW = seedFromCurrentWorldCam.camZ - seedLookWz;
    // Transform into hero-local coordinates
    const lx = (dxW * cosY - dzW * sinY) / s;
    const ly = dyW / s;
    const lz = (dxW * sinY + dzW * cosY) / s;
    if (Number.isFinite(lx) && Number.isFinite(ly) && Number.isFinite(lz)) {
      const horizRaw = Math.hypot(lx, lz);
      const horiz = Math.max(1e-4, horizRaw);
      const yawRaw = Math.atan2(lx, lz);
      const pitchRaw = clamp(
        Math.atan2(ly, horiz),
        ANATOMY_CAMERA_MIN_PITCH_RAD,
        ANATOMY_CAMERA_MAX_PITCH_RAD
      );
      const radiusRaw = Math.hypot(horizRaw, ly);
      if (Number.isFinite(yawRaw) && Number.isFinite(pitchRaw) && Number.isFinite(radiusRaw)) {
        state.yawRad = yawRaw;
        state.pitchRad = pitchRaw;
        state.radiusM = clamp(radiusRaw, ANATOMY_CAMERA_MIN_RADIUS_M, 120.0);
        state.panX = seedPanX;
        state.panY = seedPanY;
        state.panZ = seedPanZ;
        seededLive = true;
      }
    }
  }

  state.active = true;
  state.selectedSubsystem = spec.id;
  if (preserveSeededPose && seededLive) {
    state.targetYawRad = state.yawRad;
    state.targetPitchRad = state.pitchRad;
    state.targetRadiusM = clamp(
      state.radiusM,
      ANATOMY_CAMERA_MIN_RADIUS_M,
      ANATOMY_CAMERA_MAX_RADIUS_M
    );
    state.targetPanX = state.panX;
    state.targetPanY = state.panY;
    state.targetPanZ = state.panZ;
  } else {
    state.targetYawRad = spec.idealYawRad;
    state.targetPitchRad = spec.idealPitchRad;
    state.targetRadiusM = computeAnatomyFramingRadiusM(spec.idealRadiusM, viewportAspect);
    state.targetPanX = spec.focusX;
    state.targetPanY = spec.focusY;
    state.targetPanZ = spec.focusZ;
  }
}

/**
 * Exits Anatomy Explorer mode cleanly back to standard gameplay camera framing.
 */
export function exitAnatomyExplorer(state: CapyAnatomyCameraState): void {
  state.active = false;
  state.selectedSubsystem = 'overview';
}

/**
 * Orbits the 3D biology camera in hero-local spherical space from screen drag pixels.
 */
export function orbitAnatomyCameraDelta(
  state: CapyAnatomyCameraState,
  deltaPxX: number,
  deltaPxY: number,
  sensitivity: number = 0.0075
): void {
  if (
    !Number.isFinite(deltaPxX) ||
    !Number.isFinite(deltaPxY) ||
    !Number.isFinite(sensitivity) ||
    sensitivity <= 0
  ) {
    return;
  }
  const dYaw = deltaPxX * sensitivity;
  const dPitch = deltaPxY * sensitivity;
  if (!Number.isFinite(dYaw) || !Number.isFinite(dPitch)) return;
  const nextYaw = state.targetYawRad - dYaw;
  if (Number.isFinite(nextYaw)) {
    state.targetYawRad = nextYaw;
  }
  state.targetPitchRad = clamp(
    state.targetPitchRad + dPitch,
    ANATOMY_CAMERA_MIN_PITCH_RAD,
    ANATOMY_CAMERA_MAX_PITCH_RAD
  );
}

/**
 * Pans the 3D focus point inside the Capybara's body along the camera's local right & up basis,
 * automatically scaling pan step with current zoom radius and clamping cleanly inside the body envelope.
 */
export function panAnatomyCameraScreenDelta(
  state: CapyAnatomyCameraState,
  deltaPxX: number,
  deltaPxY: number,
  sensitivity: number = 0.0022
): void {
  if (
    !Number.isFinite(deltaPxX) ||
    !Number.isFinite(deltaPxY) ||
    !Number.isFinite(sensitivity) ||
    sensitivity <= 0
  ) {
    return;
  }
  const scale = Math.max(0.28, state.radiusM) * sensitivity;
  if (!Number.isFinite(scale)) return;
  const cosYaw = Math.cos(state.yawRad);
  const sinYaw = Math.sin(state.yawRad);
  const cosPitch = Math.cos(state.pitchRad);
  const sinPitch = Math.sin(state.pitchRad);

  // Camera right vector in hero-local space (perpendicular to horizontal view direction)
  const rightX = cosYaw;
  const rightZ = -sinYaw;

  // Camera up vector in hero-local space
  const upX = -sinYaw * sinPitch;
  const upY = cosPitch;
  const upZ = -cosYaw * sinPitch;

  // Dragging right moves focus left (natural grab-the-model feel), dragging down moves focus up
  const dx = -deltaPxX * scale;
  const dy = deltaPxY * scale;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;

  state.targetPanX = clamp(
    state.targetPanX + rightX * dx + upX * dy,
    ANATOMY_PAN_MIN_X,
    ANATOMY_PAN_MAX_X
  );
  state.targetPanY = clamp(
    state.targetPanY + upY * dy,
    ANATOMY_PAN_MIN_Y,
    ANATOMY_PAN_MAX_Y
  );
  state.targetPanZ = clamp(
    state.targetPanZ + rightZ * dx + upZ * dy,
    ANATOMY_PAN_MIN_Z,
    ANATOMY_PAN_MAX_Z
  );
}

/**
 * Smoothly pans the 3D anatomy focus target from directional keyboard/pad input
 * (`moveX` in `[-1..1]` right/left, `moveZ` in `[-1..1]` back/forward where `-1` is W/Up)
 * along the camera's local view plane without ever moving the player Capybara.
 */
export function panAnatomyCameraByMoveInput(
  state: CapyAnatomyCameraState,
  moveX: number,
  moveZ: number,
  dt: number,
  speedMetersPerSec: number = 1.15
): void {
  if (
    !Number.isFinite(moveX) ||
    !Number.isFinite(moveZ) ||
    !Number.isFinite(dt) ||
    !Number.isFinite(speedMetersPerSec) ||
    dt <= 0 ||
    speedMetersPerSec <= 0
  ) {
    return;
  }
  const mag = Math.hypot(moveX, moveZ);
  if (mag < 1e-4) return;
  const norm = mag > 1 ? 1 / mag : 1;
  const clampedDt = clamp(dt, 0, 0.08);
  const step = clamp(state.radiusM * 0.72, 0.35, 1.8) * speedMetersPerSec * clampedDt;
  if (!Number.isFinite(step) || step <= 0) return;

  const inputRight = moveX * norm;
  const inputUp = -moveZ * norm;

  const cosYaw = Math.cos(state.yawRad);
  const sinYaw = Math.sin(state.yawRad);
  const cosPitch = Math.cos(state.pitchRad);
  const sinPitch = Math.sin(state.pitchRad);

  const rightX = cosYaw;
  const rightZ = -sinYaw;
  const upX = -sinYaw * sinPitch;
  const upY = cosPitch;
  const upZ = -cosYaw * sinPitch;

  const dx = inputRight * step;
  const dy = inputUp * step;

  state.targetPanX = clamp(
    state.targetPanX + rightX * dx + upX * dy,
    ANATOMY_PAN_MIN_X,
    ANATOMY_PAN_MAX_X
  );
  state.targetPanY = clamp(
    state.targetPanY + upY * dy,
    ANATOMY_PAN_MIN_Y,
    ANATOMY_PAN_MAX_Y
  );
  state.targetPanZ = clamp(
    state.targetPanZ + rightZ * dx + upZ * dy,
    ANATOMY_PAN_MIN_Z,
    ANATOMY_PAN_MAX_Z
  );
}

/**
 * Zooms the 3D biology camera smoothly inward/outward. Returns `true` if zooming outward
 * exceeded `ANATOMY_CAMERA_MAX_RADIUS_M` and should hand off cleanly back to gameplay zoom.
 */
export function zoomAnatomyCameraStep(
  state: CapyAnatomyCameraState,
  delta: number
): boolean {
  if (!Number.isFinite(delta) || delta === 0) return false;
  const rawNext = state.targetRadiusM * Math.exp(-delta * 0.95);
  if (delta < 0 && rawNext > ANATOMY_CAMERA_MAX_RADIUS_M) {
    state.targetRadiusM = ANATOMY_CAMERA_MAX_RADIUS_M;
    return true;
  }
  state.targetRadiusM = clamp(rawNext, ANATOMY_CAMERA_MIN_RADIUS_M, ANATOMY_CAMERA_MAX_RADIUS_M);
  return false;
}

/**
 * Advances damped 3D orbit/pan/zoom camera interpolation and outputs exact world-space
 * camera position and look-at target riding smoothly with the living, moving Capybara.
 */
export function stepAnatomyExplorerCamera(
  state: CapyAnatomyCameraState,
  dt: number,
  heroWx: number,
  heroWy: number,
  heroWz: number,
  heroYaw: number,
  heroScale: number,
  out: AnatomyCameraWorldPose
): AnatomyCameraWorldPose {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.08);
  const blend = 1 - Math.exp(-10.5 * safeDt);
  const safeHeroWx = Number.isFinite(heroWx) ? heroWx : 0;
  const safeHeroWy = Number.isFinite(heroWy) ? heroWy : 0;
  const safeHeroWz = Number.isFinite(heroWz) ? heroWz : 0;
  const safeHeroYaw = Number.isFinite(heroYaw) ? heroYaw : 0;
  const safeHeroScale = Number.isFinite(heroScale) ? heroScale : 1;
  const scale = clamp(safeHeroScale, 0.5, 100);

  state.yawRad += shortestAngleDiff(state.yawRad, state.targetYawRad) * blend;
  state.pitchRad += (state.targetPitchRad - state.pitchRad) * blend;
  state.radiusM += (state.targetRadiusM - state.radiusM) * blend;
  state.panX += (state.targetPanX - state.panX) * blend;
  state.panY += (state.targetPanY - state.panY) * blend;
  state.panZ += (state.targetPanZ - state.panZ) * blend;
  state.highlightPulseRad = (state.highlightPulseRad + safeDt * 4.2) % (Math.PI * 2);

  const cosPitch = Math.cos(state.pitchRad);
  const sinPitch = Math.sin(state.pitchRad);
  const offsetLocalX = Math.sin(state.yawRad) * cosPitch * state.radiusM;
  const offsetLocalY = sinPitch * state.radiusM;
  const offsetLocalZ = Math.cos(state.yawRad) * cosPitch * state.radiusM;

  const focusLocalX = state.panX * scale;
  const focusLocalY = state.panY * scale;
  const focusLocalZ = state.panZ * scale;

  const camLocalX = focusLocalX + offsetLocalX * scale;
  const camLocalY = Math.max(0.04, focusLocalY + offsetLocalY * scale);
  const camLocalZ = focusLocalZ + offsetLocalZ * scale;

  const cosH = Math.cos(safeHeroYaw);
  const sinH = Math.sin(safeHeroYaw);

  // Transform hero-local coordinates into world space
  out.lookX = safeHeroWx + focusLocalX * cosH + focusLocalZ * sinH;
  out.lookY = safeHeroWy + focusLocalY;
  out.lookZ = safeHeroWz - focusLocalX * sinH + focusLocalZ * cosH;

  out.camX = safeHeroWx + camLocalX * cosH + camLocalZ * sinH;
  out.camY = safeHeroWy + camLocalY;
  out.camZ = safeHeroWz - camLocalX * sinH + camLocalZ * cosH;
  out.effectiveRadiusM = state.radiusM;
  return out;
}

/**
 * Modulates base depth cutaway opacities and computes selective subsystem highlight boosts
 * when the user focuses a specific organ/system in the Organs menu.
 */
export function applyAnatomySubsystemHighlight(
  cutaway: AnatomyCutawayWeights,
  selectedSubsystem: AnatomySubsystemId,
  highlightPulseRad: number,
  outHighlight: AnatomySubsystemHighlightWeights
): AnatomySubsystemHighlightWeights {
  const safePulseRad = Number.isFinite(highlightPulseRad) ? highlightPulseRad : 0;
  const pulse01 = 0.5 + 0.5 * Math.sin(safePulseRad);
  outHighlight.selectedSubsystem = selectedSubsystem;
  outHighlight.highlightPulse01 = pulse01;
  outHighlight.heartAlphaMult = 1;
  outHighlight.lungsAlphaMult = 1;
  outHighlight.digestiveAlphaMult = 1;
  outHighlight.brainAlphaMult = 1;
  outHighlight.nervesAlphaMult = 1;
  outHighlight.heartBoost = 0;
  outHighlight.lungsBoost = 0;
  outHighlight.digestiveBoost = 0;
  outHighlight.vascularBoost = 0;
  outHighlight.brainBoost = 0;
  outHighlight.nervesBoost = 0;
  outHighlight.skeletonBoost = 0;
  outHighlight.muscleBoost = 0;
  outHighlight.tendonBoost = 0;
  outHighlight.skinBoost = 0;

  if (selectedSubsystem === 'overview') {
    return outHighlight;
  }

  // Ensure anatomy rig is active & clearly exposed whenever a subsystem is explicitly selected
  cutaway.active = true;
  const spec = getAnatomySubsystemSpec(selectedSubsystem);
  cutaway.layerLabel = spec.label;

  switch (selectedSubsystem) {
    case 'skin':
      cutaway.furOpacity = 0.08;
      cutaway.skinOpacity = 0.62;
      cutaway.muscleOpacity = 0.25;
      cutaway.tendonOpacity = 0.22;
      cutaway.skeletonOpacity = 0.28;
      cutaway.organsOpacity = 0.14;
      cutaway.vascularOpacity = 0.18;
      cutaway.nervousOpacity = 0.14;
      outHighlight.skinBoost = 0.65 + pulse01 * 0.35;
      break;

    case 'muscles':
      cutaway.furOpacity = 0.06;
      cutaway.skinOpacity = 0.06;
      cutaway.muscleOpacity = 0.92;
      cutaway.tendonOpacity = 0.65;
      cutaway.skeletonOpacity = 0.55;
      cutaway.organsOpacity = 0.18;
      cutaway.vascularOpacity = 0.22;
      cutaway.nervousOpacity = 0.16;
      outHighlight.muscleBoost = 0.65 + pulse01 * 0.35;
      break;

    case 'tendons':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.04;
      cutaway.muscleOpacity = 0.20;
      cutaway.tendonOpacity = 1.0;
      cutaway.skeletonOpacity = 0.62;
      cutaway.organsOpacity = 0.12;
      cutaway.vascularOpacity = 0.14;
      cutaway.nervousOpacity = 0.14;
      outHighlight.tendonBoost = 0.72 + pulse01 * 0.28;
      break;

    case 'skeleton':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.04;
      cutaway.muscleOpacity = 0.10;
      cutaway.tendonOpacity = 0.35;
      cutaway.skeletonOpacity = 1.0;
      cutaway.organsOpacity = 0.18;
      cutaway.vascularOpacity = 0.18;
      cutaway.nervousOpacity = 0.22;
      outHighlight.skeletonBoost = 0.62 + pulse01 * 0.38;
      break;

    case 'heart':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.03;
      cutaway.muscleOpacity = 0.07;
      cutaway.tendonOpacity = 0.12;
      cutaway.skeletonOpacity = 0.28;
      cutaway.organsOpacity = 1.0;
      cutaway.vascularOpacity = 0.68;
      cutaway.nervousOpacity = 0.18;
      outHighlight.heartAlphaMult = 1.0;
      outHighlight.lungsAlphaMult = 0.24;
      outHighlight.digestiveAlphaMult = 0.20;
      outHighlight.heartBoost = 0.72 + pulse01 * 0.28;
      outHighlight.vascularBoost = 0.25;
      break;

    case 'lungs':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.03;
      cutaway.muscleOpacity = 0.07;
      cutaway.tendonOpacity = 0.55;
      cutaway.skeletonOpacity = 0.30;
      cutaway.organsOpacity = 1.0;
      cutaway.vascularOpacity = 0.28;
      cutaway.nervousOpacity = 0.16;
      outHighlight.heartAlphaMult = 0.35;
      outHighlight.lungsAlphaMult = 1.0;
      outHighlight.digestiveAlphaMult = 0.22;
      outHighlight.lungsBoost = 0.72 + pulse01 * 0.28;
      break;

    case 'digestive':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.03;
      cutaway.muscleOpacity = 0.07;
      cutaway.tendonOpacity = 0.14;
      cutaway.skeletonOpacity = 0.28;
      cutaway.organsOpacity = 1.0;
      cutaway.vascularOpacity = 0.26;
      cutaway.nervousOpacity = 0.16;
      outHighlight.heartAlphaMult = 0.26;
      outHighlight.lungsAlphaMult = 0.22;
      outHighlight.digestiveAlphaMult = 1.0;
      outHighlight.digestiveBoost = 0.72 + pulse01 * 0.28;
      break;

    case 'vascular':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.03;
      cutaway.muscleOpacity = 0.08;
      cutaway.tendonOpacity = 0.14;
      cutaway.skeletonOpacity = 0.26;
      cutaway.organsOpacity = 0.42;
      cutaway.vascularOpacity = 1.0;
      cutaway.nervousOpacity = 0.18;
      outHighlight.heartAlphaMult = 0.92;
      outHighlight.lungsAlphaMult = 0.22;
      outHighlight.digestiveAlphaMult = 0.22;
      outHighlight.vascularBoost = 0.75 + pulse01 * 0.25;
      outHighlight.heartBoost = 0.32;
      break;

    case 'brain':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.03;
      cutaway.muscleOpacity = 0.06;
      cutaway.tendonOpacity = 0.12;
      cutaway.skeletonOpacity = 0.24;
      cutaway.organsOpacity = 0.18;
      cutaway.vascularOpacity = 0.32;
      cutaway.nervousOpacity = 1.0;
      outHighlight.brainAlphaMult = 1.0;
      outHighlight.nervesAlphaMult = 0.78;
      outHighlight.brainBoost = 0.75 + pulse01 * 0.25;
      outHighlight.nervesBoost = 0.35;
      break;

    case 'nervous':
      cutaway.furOpacity = 0.05;
      cutaway.skinOpacity = 0.03;
      cutaway.muscleOpacity = 0.07;
      cutaway.tendonOpacity = 0.14;
      cutaway.skeletonOpacity = 0.26;
      cutaway.organsOpacity = 0.16;
      cutaway.vascularOpacity = 0.18;
      cutaway.nervousOpacity = 1.0;
      outHighlight.brainAlphaMult = 1.0;
      outHighlight.nervesAlphaMult = 1.0;
      outHighlight.brainBoost = 0.48 + pulse01 * 0.22;
      outHighlight.nervesBoost = 0.75 + pulse01 * 0.25;
      break;
  }

  return outHighlight;
}
