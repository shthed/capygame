/**
 * Pure, zero-allocation state machine & kinematics module for CapyGame's
 * seamless Orbit -> Atmosphere -> Ground Touchdown -> Pilot Disembark -> Parked UFO
 * -> Pilot Boarding -> Liftoff -> Orbit flight loop.
 *
 * Designed to be 100% deterministic and unit-testable without Three.js or DOM dependencies.
 */

export type UfoFlightPhase =
  | 'orbit_flight'
  | 'orbital_descent'
  | 'touchdown'
  | 'disembark'
  | 'parked_on_ground'
  | 'boarding'
  | 'liftoff'
  | 'air_flight';

export type UfoFlightMode = 'orbit' | 'local_air';

export type UfoLandingSiteId = 'sanctuary' | 'capytorio';

export type PlanetHemisphereId = 'capytorio' | 'forest';

export const PLANET_HEMISPHERE_YAW_CAPYTORIO = 0;
export const PLANET_HEMISPHERE_YAW_FOREST = Math.PI;

/**
 * Classifies which side of Capy-Earth the orbital camera/UFO is currently positioned over.
 * Capytorio occupies the near hemisphere (orbit yaw centered on 0 rad), while Forest World
 * sits on the opposite side of the planet (orbit yaw centered on ±PI rad, 180° away).
 */
export function resolvePlanetHemisphereFromOrbitYaw(orbitYawRad: number): PlanetHemisphereId {
  if (!Number.isFinite(orbitYawRad)) return 'capytorio';
  let wrapped = ((orbitYawRad + Math.PI) % (Math.PI * 2));
  if (wrapped < 0) wrapped += Math.PI * 2;
  wrapped -= Math.PI;
  return Math.abs(wrapped) > Math.PI * 0.5 ? 'forest' : 'capytorio';
}

export function getTargetOrbitYawForHemisphere(hemisphere: PlanetHemisphereId): number {
  return hemisphere === 'forest'
    ? PLANET_HEMISPHERE_YAW_FOREST
    : PLANET_HEMISPHERE_YAW_CAPYTORIO;
}

export interface UfoLandingSiteSpec {
  id: UfoLandingSiteId;
  padX: number;
  padSurfaceY: number;
  padZ: number;
  padYaw: number;
  disembarkX: number;
  disembarkGroundY: number;
  disembarkZ: number;
}

export const UFO_TOUCHDOWN_DURATION_SEC = 1.35;
export const UFO_DISEMBARK_DURATION_SEC = 0.85;
export const UFO_BOARDING_DURATION_SEC = 0.72;
export const UFO_LIFTOFF_DURATION_SEC = 1.65;
export const UFO_AIR_LIFTOFF_DURATION_SEC = 0.85;

export const UFO_APPROACH_ALTITUDE_OFFSET = 4.6;
export const UFO_AIR_CRUISE_ALTITUDE_Y = 14.0;
export const UFO_LIFTOFF_HANDOFF_ALTITUDE = 24.0;
export const UFO_GROUNDED_FOOT_CLEARANCE = 0.26; // local Y of extended landing feet below vessel origin
export const UFO_COCKPIT_SEAT_OFFSET_Y = 0.42; // world Y offset from resting vessel origin to cockpit seat
export const UFO_BOARDING_PROXIMITY_RADIUS = 5.4;
export const UFO_TOUCH_BOARDING_RADIUS = 3.35;
export const UFO_CLICK_BOARD_MAX_RADIUS = 16.0;

export const UFO_ORBIT_TARGET_LOG_METERS = 7.1; // Planetary orbit framing the globe
export const UFO_ORBIT_DESCENT_ENTRY_MAX_LOG = 7.6; // Clamp deep cosmos smoothly to high orbit
export const UFO_ORBIT_DESCENT_START_LOG = 7.15;
export const UFO_FOREST_APPROACH_LOG_METERS = 0.8;
export const UFO_LIFTOFF_ORBIT_HANDOFF_LOG = 1.18;
export const UFO_CAPYTORIO_MAX_LANDING_ALTITUDE_M = 140; // Camera altitude radius below which UFO is close enough to land
export const UFO_CAPYTORIO_ENTER_ORBIT_MIN_ALTITUDE_M = 0; // Enter Orbit is available immediately upon boarding the UFO at any altitude
export const UFO_CAPYTORIO_PAD_SURFACE_Y = 0.22; // Top deck surface height of the Home Landing Pad at (0, 0)
export const UFO_CAPYTORIO_PAD_SNAP_RADIUS = 4.2; // Radius within which landing near (0, 0) centers neatly onto the 3x3 Landing Pad
export const UFO_CAPYTORIO_AUTO_LAND_PAD_RADIUS = 4.6; // Radius over Landing Pad where zooming in to ground level auto-lands the UFO

export interface UfoFlightState {
  phase: UfoFlightPhase;
  flightMode: UfoFlightMode;
  phaseElapsedSec: number;
  site: UfoLandingSiteSpec;
  vesselScale: number;
  // Starting pose captured at phase handoff for zero-pop continuity
  startVesselX: number;
  startVesselY: number;
  startVesselZ: number;
  startVesselYaw: number;
  // Hero start pose captured when boarding from arbitrary ground position
  heroStartX: number;
  heroStartY: number;
  heroStartZ: number;
  heroStartYaw: number;
  // Target orbit log altitude when launching back to space
  launchTargetLogMeters: number;
  // Local-air fast-travel flight kinematics (zero heap allocations)
  airCruiseAltitudeY: number;
  airPosX: number;
  airPosY: number;
  airPosZ: number;
  airVelX: number;
  airVelZ: number;
  airYaw: number;
  airPitch: number;
  airRoll: number;
  canLandAtCurrentSpot: boolean;
  // One-shot milestone latch flags inside phases
  touchdownImpactEmitted: boolean;
  liftoffIgnitionEmitted: boolean;
}

export interface UfoFlightSample {
  phase: UfoFlightPhase;
  phaseProgress01: number;
  vesselVisible: boolean;
  pilotInVesselVisible: boolean;
  heroVisible: boolean;
  controlsLocked: boolean;
  groundedIdle: boolean;
  landingGear01: number;
  thrusterPower: number;
  // Vessel transform in world space
  vesselX: number;
  vesselY: number;
  vesselZ: number;
  vesselYaw: number;
  vesselPitch: number;
  vesselRoll: number;
  vesselScale: number;
  // Hero transform in world space (meaningful during disembark / boarding)
  heroX: number;
  heroY: number;
  heroZ: number;
  heroYaw: number;
  heroAirborne: boolean;
  heroSquashImpulse: number;
  // Camera guidance weight & focus point
  cameraFocusX: number;
  cameraFocusY: number;
  cameraFocusZ: number;
  // One-shot events triggered on this tick
  justTouchedDown: boolean;
  justStartedDisembark: boolean;
  justFinishedDisembark: boolean;
  justEnteredCockpit: boolean;
  justIgnitedLiftoff: boolean;
  justEnteredOrbitAscent: boolean;
  justEnteredAirFlight: boolean;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function lerpAngle(from: number, to: number, t: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * clamp01(t);
}

export function getUfoLandingSiteSpec(
  siteId: UfoLandingSiteId,
  sanctuaryPadX: number = 9.8,
  sanctuaryPadZ: number = 12.6,
  capytorioOriginX: number = 1200,
  capytorioOriginZ: number = 0
): UfoLandingSiteSpec {
  if (siteId === 'capytorio') {
    return {
      id: 'capytorio',
      padX: capytorioOriginX,
      padSurfaceY: UFO_CAPYTORIO_PAD_SURFACE_Y,
      padZ: capytorioOriginZ,
      padYaw: 0,
      disembarkX: capytorioOriginX,
      disembarkGroundY: 0.0,
      disembarkZ: capytorioOriginZ + 4.35,
    };
  }
  return {
    id: 'sanctuary',
    padX: sanctuaryPadX,
    padSurfaceY: 0.22,
    padZ: sanctuaryPadZ,
    padYaw: Math.PI * 0.25,
    disembarkX: sanctuaryPadX - 3.3,
    disembarkGroundY: 0.0,
    disembarkZ: sanctuaryPadZ + 2.8,
  };
}

export function computeUfoRestingY(padSurfaceY: number, vesselScale: number): number {
  return padSurfaceY + UFO_GROUNDED_FOOT_CLEARANCE * vesselScale;
}

export function computeUfoApproachY(padSurfaceY: number, vesselScale: number): number {
  return computeUfoRestingY(padSurfaceY, vesselScale) + UFO_APPROACH_ALTITUDE_OFFSET;
}

export function computeUfoCockpitSeatY(padSurfaceY: number, vesselScale: number): number {
  return computeUfoRestingY(padSurfaceY, vesselScale) + UFO_COCKPIT_SEAT_OFFSET_Y;
}

/**
 * Smooth space-to-ground orbital descent log-scale speed profile (log-meters/sec).
 * Fast & exhilarating in high orbit, gliding cleanly through clouds, gently flaring into pad approach.
 */
export function computeOrbitalDescentLogSpeed(
  currentLogMeters: number,
  targetLogMeters: number = UFO_FOREST_APPROACH_LOG_METERS
): number {
  const dist = Math.abs(currentLogMeters - targetLogMeters);
  if (dist <= 0.005) return 0;
  // Three blended speed regimes: brisk orbital plunge -> cloud glide -> gentle pad flare
  const highOrbitWeight = smoothstep01(3.2, 5.8, currentLogMeters);
  const finalFlareWeight = 1 - smoothstep01(0.85, 2.05, currentLogMeters);
  const baseSpeed = 1.92 + highOrbitWeight * 0.96 - finalFlareWeight * 0.98;
  // Smooth asymptotic arrival so velocity never overshoots or snaps
  const arrivalCap = Math.max(0.52, dist * 1.85);
  return Math.min(baseSpeed, arrivalCap);
}

/**
 * Smooth liftoff-to-orbit climb velocity profile after handing off from ground liftoff into seamless zoom.
 */
export function computeOrbitalAscentLogSpeed(
  currentLogMeters: number,
  targetLogMeters: number = UFO_ORBIT_TARGET_LOG_METERS
): number {
  const dist = Math.abs(targetLogMeters - currentLogMeters);
  if (dist <= 0.005) return 0;
  const climbWeight = smoothstep01(1.15, 3.6, currentLogMeters);
  const baseSpeed = 1.55 + climbWeight * 1.15;
  const arrivalCap = Math.max(0.45, dist * 1.65);
  return Math.min(baseSpeed, arrivalCap);
}

/**
 * Computes starting log scale when initiating smooth orbital landing from arbitrary cosmic scale.
 * Never skips planetary orbit if already near/inside orbit (<= 7.6); only brings far deep-cosmos
 * views gently to high planetary orbit (7.15) so the player experiences the full orbital descent.
 */
export function resolveSmoothDescentStartLog(currentLogMeters: number): number {
  if (currentLogMeters > UFO_ORBIT_DESCENT_ENTRY_MAX_LOG) {
    return UFO_ORBIT_DESCENT_START_LOG;
  }
  if (currentLogMeters < -1.2) {
    return -0.35;
  }
  return currentLogMeters;
}

/**
 * Computes starting log scale for a rapid universe-to-Capytorio dive from the initial cosmic scene.
 * Preserves high cosmic scales (Multiverse -> Galaxies -> Solar System -> Planet) without snapping
 * so the player visibly races through the entire universe down to the planet surface.
 */
export function resolveRapidUniverseDescentStartLog(currentLogMeters: number): number {
  if (!Number.isFinite(currentLogMeters) || currentLogMeters < UFO_FOREST_APPROACH_LOG_METERS) {
    return UFO_ORBIT_DESCENT_START_LOG;
  }
  return currentLogMeters;
}

/**
 * Rapid universe-to-surface descent speed profile (log-meters/sec).
 * Races smoothly through Multiverse -> Galaxies -> Solar System (~13.5 log-m/s), then seamlessly
 * decelerates into the planetary orbital descent curve as the planet fills the viewport.
 */
export function computeRapidUniverseDescentLogSpeed(
  currentLogMeters: number,
  targetLogMeters: number = UFO_FOREST_APPROACH_LOG_METERS
): number {
  const dist = Math.abs(currentLogMeters - targetLogMeters);
  if (dist <= 0.005) return 0;
  const orbitalSpeed = computeOrbitalDescentLogSpeed(currentLogMeters, targetLogMeters);
  const deepCosmosWeight = smoothstep01(7.1, 11.8, currentLogMeters);
  const ultraCosmosWeight = smoothstep01(16.0, 24.0, currentLogMeters);
  const rapidSpeed = orbitalSpeed + deepCosmosWeight * 7.8 + ultraCosmosWeight * 3.2;
  const arrivalCap = Math.max(0.55, dist * 1.95);
  return Math.min(rapidSpeed, arrivalCap);
}

/**
 * Deterministic deployment progress [0..1] for placing the Capytorio Home Landing Pad
 * right underneath the descending UFO during touchdown before the Capybara disembarks.
 */
export function computeLandingPadDeployProgress01(
  phase: UfoFlightPhase,
  phaseProgress01: number,
  deployPending: boolean
): number {
  if (!deployPending) return 1.0;
  if (phase === 'orbit_flight' || phase === 'orbital_descent') {
    return 0.0;
  }
  if (phase === 'touchdown') {
    return smoothstep01(0.18, 0.86, phaseProgress01);
  }
  return 1.0;
}

export function isNearParkedUfo(
  heroX: number,
  heroZ: number,
  padX: number,
  padZ: number,
  maxRadius: number = UFO_BOARDING_PROXIMITY_RADIUS
): boolean {
  const dx = heroX - padX;
  const dz = heroZ - padZ;
  return dx * dx + dz * dz <= maxRadius * maxRadius;
}

export const CAPYTORIO_WALK_HOME_STOP_RADIUS = 2.95;
export const CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS = 3.15;

export interface CapytorioWalkHomeTargetScratch {
  targetLocalX: number;
  targetLocalZ: number;
  disembarkLocalX: number;
  disembarkLocalZ: number;
  isOnLandingPad: boolean;
}

export function createCapytorioWalkHomeTargetScratch(): CapytorioWalkHomeTargetScratch {
  return {
    targetLocalX: 0,
    targetLocalZ: 0,
    disembarkLocalX: 0,
    disembarkLocalZ: 4.35,
    isOnLandingPad: true,
  };
}

/**
 * Resolves the Capytorio local-space walk-home destination for the hero on foot:
 * routes to wherever the UFO is currently landed (which equals the Landing Pad (0, 0)
 * when parked on the pad, or the landed saucer's coordinates when parked elsewhere).
 * In-flight UFO Home autopilot continues targeting the Landing Pad (0, 0) separately.
 */
export function resolveCapytorioWalkHomeTarget(
  site: UfoLandingSiteSpec,
  originX: number,
  originZ: number,
  out: CapytorioWalkHomeTargetScratch
): CapytorioWalkHomeTargetScratch {
  if (site.id === 'capytorio' && Number.isFinite(site.padX) && Number.isFinite(site.padZ)) {
    const localX = site.padX - originX;
    const localZ = site.padZ - originZ;
    out.targetLocalX = localX;
    out.targetLocalZ = localZ;
    out.disembarkLocalX = Number.isFinite(site.disembarkX) ? site.disembarkX - originX : localX;
    out.disembarkLocalZ = Number.isFinite(site.disembarkZ)
      ? site.disembarkZ - originZ
      : localZ + 4.35;
    out.isOnLandingPad = Math.hypot(localX, localZ) <= UFO_CAPYTORIO_PAD_SNAP_RADIUS;
    return out;
  }
  out.targetLocalX = 0;
  out.targetLocalZ = 0;
  out.disembarkLocalX = 0;
  out.disembarkLocalZ = 4.35;
  out.isOnLandingPad = true;
  return out;
}

export function createUfoFlightState(
  initialPhase: UfoFlightPhase = 'orbit_flight',
  site: UfoLandingSiteSpec = getUfoLandingSiteSpec('sanctuary'),
  vesselScale: number = 3.85
): UfoFlightState {
  const restY = computeUfoRestingY(site.padSurfaceY, vesselScale);
  return {
    phase: initialPhase,
    flightMode: 'orbit',
    phaseElapsedSec: 0,
    site,
    vesselScale,
    startVesselX: site.padX,
    startVesselY: restY,
    startVesselZ: site.padZ,
    startVesselYaw: site.padYaw,
    heroStartX: site.disembarkX,
    heroStartY: site.disembarkGroundY,
    heroStartZ: site.disembarkZ,
    heroStartYaw: site.padYaw,
    launchTargetLogMeters: UFO_ORBIT_TARGET_LOG_METERS,
    airCruiseAltitudeY: UFO_AIR_CRUISE_ALTITUDE_Y,
    airPosX: site.padX,
    airPosY: site.padSurfaceY + UFO_AIR_CRUISE_ALTITUDE_Y,
    airPosZ: site.padZ,
    airVelX: 0,
    airVelZ: 0,
    airYaw: site.padYaw,
    airPitch: 0,
    airRoll: 0,
    canLandAtCurrentSpot: true,
    touchdownImpactEmitted: false,
    liftoffIgnitionEmitted: false,
  };
}

export function createUfoFlightSample(): UfoFlightSample {
  return {
    phase: 'orbit_flight',
    phaseProgress01: 0,
    vesselVisible: true,
    pilotInVesselVisible: true,
    heroVisible: false,
    controlsLocked: false,
    groundedIdle: false,
    landingGear01: 0,
    thrusterPower: 0.5,
    vesselX: 0,
    vesselY: 0,
    vesselZ: 0,
    vesselYaw: 0,
    vesselPitch: 0,
    vesselRoll: 0,
    vesselScale: 3.85,
    heroX: 0,
    heroY: 0,
    heroZ: 0,
    heroYaw: 0,
    heroAirborne: false,
    heroSquashImpulse: 0,
    cameraFocusX: 0,
    cameraFocusY: 0,
    cameraFocusZ: 0,
    justTouchedDown: false,
    justStartedDisembark: false,
    justFinishedDisembark: false,
    justEnteredCockpit: false,
    justIgnitedLiftoff: false,
    justEnteredOrbitAscent: false,
    justEnteredAirFlight: false,
  };
}

export function beginOrbitalDescent(
  state: UfoFlightState,
  site: UfoLandingSiteSpec,
  vesselScale: number = 3.85
): void {
  state.phase = 'orbital_descent';
  state.phaseElapsedSec = 0;
  state.site = site;
  state.vesselScale = vesselScale;
  state.startVesselX = site.padX;
  state.startVesselY = computeUfoApproachY(site.padSurfaceY, vesselScale);
  state.startVesselZ = site.padZ;
  state.startVesselYaw = site.padYaw;
  state.touchdownImpactEmitted = false;
  state.liftoffIgnitionEmitted = false;
}

export function beginFinalTouchdown(
  state: UfoFlightState,
  site: UfoLandingSiteSpec,
  vesselX: number,
  vesselY: number,
  vesselZ: number,
  vesselYaw: number,
  vesselScale: number = 3.85
): void {
  const restY = computeUfoRestingY(site.padSurfaceY, vesselScale);
  state.phase = 'touchdown';
  state.phaseElapsedSec = 0;
  state.site = site;
  state.vesselScale = vesselScale;
  state.startVesselX = vesselX;
  state.startVesselY = Math.max(restY + 0.85, vesselY);
  state.startVesselZ = vesselZ;
  state.startVesselYaw = vesselYaw;
  state.touchdownImpactEmitted = false;
  state.liftoffIgnitionEmitted = false;
}

export function setParkedOnGroundImmediate(
  state: UfoFlightState,
  site: UfoLandingSiteSpec,
  vesselScale: number = 3.85
): void {
  state.phase = 'parked_on_ground';
  state.phaseElapsedSec = 0;
  state.site = site;
  state.vesselScale = vesselScale;
  state.startVesselX = site.padX;
  state.startVesselY = computeUfoRestingY(site.padSurfaceY, vesselScale);
  state.startVesselZ = site.padZ;
  state.startVesselYaw = site.padYaw;
  state.touchdownImpactEmitted = true;
  state.liftoffIgnitionEmitted = false;
}

export function beginBoardingSequence(
  state: UfoFlightState,
  heroX: number,
  heroY: number,
  heroZ: number,
  heroYaw: number,
  launchTargetLogMeters: number = UFO_ORBIT_TARGET_LOG_METERS
): boolean {
  if (state.phase !== 'parked_on_ground') {
    return false;
  }
  state.phase = 'boarding';
  state.flightMode = 'orbit';
  state.phaseElapsedSec = 0;
  state.heroStartX = heroX;
  state.heroStartY = heroY;
  state.heroStartZ = heroZ;
  state.heroStartYaw = heroYaw;
  state.launchTargetLogMeters = launchTargetLogMeters;
  state.liftoffIgnitionEmitted = false;
  return true;
}

/**
 * Initiates local low-altitude fast-travel flight (boarding -> short liftoff -> air_flight).
 * Stays in local planetary airspace and NEVER launches into cosmic orbit.
 */
export function beginAirFlightBoarding(
  state: UfoFlightState,
  heroX: number,
  heroY: number,
  heroZ: number,
  heroYaw: number,
  cruiseAltitudeY: number = UFO_AIR_CRUISE_ALTITUDE_Y
): boolean {
  if (state.phase !== 'parked_on_ground') {
    return false;
  }
  state.phase = 'boarding';
  state.flightMode = 'local_air';
  state.phaseElapsedSec = 0;
  state.heroStartX = heroX;
  state.heroStartY = heroY;
  state.heroStartZ = heroZ;
  state.heroStartYaw = heroYaw;
  state.airCruiseAltitudeY = Math.max(6.0, cruiseAltitudeY);
  state.airPosX = state.site.padX;
  state.airPosY = state.site.padSurfaceY + state.airCruiseAltitudeY;
  state.airPosZ = state.site.padZ;
  state.airVelX = 0;
  state.airVelZ = 0;
  state.airYaw = state.site.padYaw;
  state.airPitch = 0;
  state.airRoll = 0;
  state.canLandAtCurrentSpot = true;
  state.liftoffIgnitionEmitted = false;
  return true;
}

/**
 * Computes fast-travel UFO flight speed (m/s) scaled aggressively with camera altitude so zooming
 * out lets the player cross vast distances rapidly while keeping low-altitude flight precise.
 */
export function computeAirFlightSpeedForAltitude(
  cameraAltitudeRadius: number,
  boostHeld: boolean = false
): number {
  const safeAlt = Number.isFinite(cameraAltitudeRadius) ? Math.max(10, cameraAltitudeRadius) : 35;
  const baseSpeed = Math.min(
    18_000,
    48 + Math.max(0, safeAlt - 22) * 0.85 + Math.max(0, safeAlt - 200) * 0.65
  );
  return boostHeld ? baseSpeed * 1.85 : baseSpeed;
}

/**
 * Scales Capytorio on-foot walking/running speed smoothly upward the higher the camera is above
 * the ground so zoomed-out factory traversal feels brisk while close-up building stays precise.
 */
export function computeCapytorioWalkSpeedForAltitude(
  cameraAltitudeRadiusM: number,
  baseWalkSpeed: number = 10.5
): number {
  const safeBase = Number.isFinite(baseWalkSpeed) && baseWalkSpeed > 0 ? baseWalkSpeed : 10.5;
  const safeAlt = Number.isFinite(cameraAltitudeRadiusM) ? Math.max(12, cameraAltitudeRadiusM) : 26;
  if (safeAlt <= 26) return safeBase;
  // Scale briskly and proportionally with zoomed-out altitude up to a reasonable 24x cap (~252 m/s)
  // so zoomed-out factory traversal feels responsive while keeping the UFO (1,400-18,000 m/s)
  // essential for rapid cross-continent transit.
  const zoomMultiplier = 1 + Math.pow((safeAlt - 26) / 24, 0.88);
  return Math.min(safeBase * 24.0, safeBase * zoomMultiplier);
}

export const TUTORIAL_TRAVEL_ZOOM_TRIGGER_M = 14.0;
export const TUTORIAL_TRAVEL_ZOOM_MAX_DIST = 6.8;
export const TUTORIAL_BUILD_ZOOM_MIN_DIST = 0.9;
export const TUTORIAL_BUILD_ZOOM_MAX_DIST = 1.35;
export const TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST = 1.65;
export const TUTORIAL_AUTO_FRAME_MAX_ZOOM_DIST = 4.2;
export const TUTORIAL_AUTO_FRAME_HISTORY_SEC = 14.0;
export const TUTORIAL_AUTO_FRAME_OUTLIER_M = 72.0;

export interface TutorialTravelZoomResult {
  nextZoomDist: number;
  walkSpeedMetersPerSec: number;
  travelZoomActive: boolean;
}

/**
 * Pure, zero-allocation framing zoom calculator for Capytorio autopilot tutorials.
 * Computes a comfortable oblique zoom distance that frames BOTH the Capybara/current action
 * AND a rolling window of recent tutorial placements (e.g., last 14 s) so the player can always
 * see the full module being built instead of being cramped too close.
 */
export function computeTutorialActionFramingZoomDist(
  currentFramingZoom: number,
  baseFloorZoom: number,
  heroX: number,
  heroZ: number,
  targetX: number,
  targetZ: number,
  hasTarget: boolean,
  recentX: Float32Array,
  recentZ: Float32Array,
  recentTimeSec: Float32Array,
  recentCount: number,
  nowSec: number,
  dtSec: number,
  tutorialSimSpeed: number
): number {
  const safeFloor = Math.max(
    TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
    Math.min(
      TUTORIAL_AUTO_FRAME_MAX_ZOOM_DIST,
      Number.isFinite(baseFloorZoom) && baseFloorZoom > 0
        ? baseFloorZoom
        : TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST
    )
  );
  const safeCur =
    Number.isFinite(currentFramingZoom) && currentFramingZoom > 0
      ? Math.max(safeFloor, currentFramingZoom)
      : safeFloor;

  let minX = heroX;
  let maxX = heroX;
  let minZ = heroZ;
  let maxZ = heroZ;

  if (hasTarget && Number.isFinite(targetX) && Number.isFinite(targetZ)) {
    const td = Math.hypot(targetX - heroX, targetZ - heroZ);
    if (td <= TUTORIAL_AUTO_FRAME_OUTLIER_M) {
      if (targetX < minX) minX = targetX;
      if (targetX > maxX) maxX = targetX;
      if (targetZ < minZ) minZ = targetZ;
      if (targetZ > maxZ) maxZ = targetZ;
    }
  }

  const count = Math.min(recentCount, recentX.length, recentZ.length, recentTimeSec.length);
  for (let i = 0; i < count; i++) {
    const age = nowSec - recentTimeSec[i];
    if (age < 0 || age > TUTORIAL_AUTO_FRAME_HISTORY_SEC) continue;
    const rx = recentX[i];
    const rz = recentZ[i];
    if (Math.hypot(rx - heroX, rz - heroZ) > TUTORIAL_AUTO_FRAME_OUTLIER_M) continue;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (rz < minZ) minZ = rz;
    if (rz > maxZ) maxZ = rz;
  }

  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  // Require enough oblique altitude so the widest axis + comfortable margin fits cleanly on screen
  const spanMeters = Math.max(spanX * 0.72, spanZ * 0.92, Math.hypot(spanX, spanZ) * 0.58);
  const desired = Math.max(
    safeFloor,
    Math.min(TUTORIAL_AUTO_FRAME_MAX_ZOOM_DIST, 1.38 + spanMeters * 0.088)
  );

  const safeDt = Math.max(0.001, Math.min(0.1, dtSec));
  const safeSpeedMult = Math.max(0.5, Math.min(2.2, Number.isFinite(tutorialSimSpeed) ? tutorialSimSpeed : 1));
  const rate = desired > safeCur ? 3.0 : 0.55;
  const blend = 1 - Math.exp(-rate * safeDt * safeSpeedMult);
  return safeCur + (desired - safeCur) * blend;
}

/**
 * Pure, zero-allocation tutorial travel-zoom & speed controller:
 * - Begins walking at normal speed proportional to the live camera zoom-out altitude.
 * - When `userZoomOverride` is true, NEVER overrides the user's chosen zoom distance while still
 *   computing altitude-proportional walking speed from the live camera zoom.
 * - Otherwise, on long walks (`remainingMeters > TUTORIAL_TRAVEL_ZOOM_TRIGGER_M`), smoothly zooms
 *   the oblique camera out (`up to TUTORIAL_TRAVEL_ZOOM_MAX_DIST`) while accelerating walk speed,
 *   and smoothly settles to `buildZoomDist` on arrival.
 */
export function stepTutorialTravelZoomAndWalkSpeed(
  currentZoomDist: number,
  buildZoomDist: number,
  remainingMeters: number,
  travelZoomWasActive: boolean,
  dtSec: number,
  tutorialSimSpeed: number,
  isObliqueCamera: boolean,
  out: TutorialTravelZoomResult,
  userZoomOverride: boolean = false
): TutorialTravelZoomResult {
  const safeDt = Math.max(0.001, Math.min(0.1, dtSec));
  const safeSpeedMult = Math.max(0.1, Math.min(4, tutorialSimSpeed));
  const safeBuildZoom = Math.max(
    TUTORIAL_BUILD_ZOOM_MIN_DIST,
    Math.min(
      TUTORIAL_AUTO_FRAME_MAX_ZOOM_DIST,
      Number.isFinite(buildZoomDist) ? buildZoomDist : TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST
    )
  );
  const safeCurZoom =
    Number.isFinite(currentZoomDist) && currentZoomDist > 0 ? currentZoomDist : safeBuildZoom;
  const rem = Number.isFinite(remainingMeters) ? Math.max(0, remainingMeters) : 0;

  if (userZoomOverride) {
    const effectiveZoomForSpeed = isObliqueCamera ? Math.min(safeCurZoom, 52) : safeBuildZoom;
    const altRadius = Math.max(12, 26.0 * effectiveZoomForSpeed);
    const altitudeWalkSpeed = computeCapytorioWalkSpeedForAltitude(altRadius, 11.5);
    const zoomRatio01 = Math.max(0, Math.min(1, (effectiveZoomForSpeed - 1.15) / 4.2));
    const distRatio01 = Math.max(0, Math.min(1, (rem - 6.0) / 28.0));
    const cruiseBoost = 1.0 + 0.65 * zoomRatio01 * distRatio01;
    const arrivalEase = rem < 5.0 ? 0.72 + 0.28 * (rem / 5.0) : 1.0;

    out.nextZoomDist = safeCurZoom;
    out.walkSpeedMetersPerSec = altitudeWalkSpeed * cruiseBoost * arrivalEase;
    out.travelZoomActive = false;
    return out;
  }

  const engageLongWalk = rem > TUTORIAL_TRAVEL_ZOOM_TRIGGER_M;
  let active = travelZoomWasActive || engageLongWalk;

  const excessM = Math.max(0, rem - 10.0);
  const targetZoom =
    excessM > 0
      ? Math.min(
          TUTORIAL_TRAVEL_ZOOM_MAX_DIST,
          safeBuildZoom + Math.pow(excessM / 13.0, 0.82) * 1.18
        )
      : safeBuildZoom;

  let nextZoom = safeCurZoom;
  if (isObliqueCamera && active) {
    const zoomingOut = targetZoom > safeCurZoom;
    const rate = zoomingOut ? 3.2 : rem > 0 ? 4.4 : 3.8;
    const blend = 1 - Math.exp(-rate * safeDt * Math.max(0.65, Math.min(2.2, safeSpeedMult)));
    nextZoom = safeCurZoom + (targetZoom - safeCurZoom) * blend;
    if (!engageLongWalk && Math.abs(nextZoom - safeBuildZoom) < 0.025) {
      nextZoom = safeBuildZoom;
      active = false;
    }
  } else if (!isObliqueCamera) {
    active = false;
  }

  const effectiveZoomForSpeed = isObliqueCamera
    ? Math.min(nextZoom, 52)
    : Math.min(TUTORIAL_TRAVEL_ZOOM_MAX_DIST, targetZoom);
  const altRadius = Math.max(12, 26.0 * effectiveZoomForSpeed);
  const altitudeWalkSpeed = computeCapytorioWalkSpeedForAltitude(altRadius, 11.5);

  const zoomRatio01 = Math.max(0, Math.min(1, (effectiveZoomForSpeed - safeBuildZoom) / 4.2));
  const distRatio01 = Math.max(0, Math.min(1, (rem - 6.0) / 28.0));
  const cruiseBoost = 1.0 + 0.65 * zoomRatio01 * distRatio01;
  const arrivalEase = rem < 5.0 ? 0.72 + 0.28 * (rem / 5.0) : 1.0;

  out.nextZoomDist = nextZoom;
  out.walkSpeedMetersPerSec = altitudeWalkSpeed * cruiseBoost * arrivalEase;
  out.travelZoomActive = active;
  return out;
}

/**
 * Computes Capytorio tutorial autopilot walking speed so walking always matches normal on-foot
 * `moveSpeed` at `<= 1x` (including `0.1x` / `0.5x` slow-study placement speeds, zoomed-out
 * altitude boosts, upgrades, and exoskeleton equipment) while scaling up on `2x` / `4x` fast-forward.
 */
export function computeTutorialAutopilotWalkSpeed(
  normalMoveSpeed: number,
  tutorialSpeed: number
): number {
  const safeNormal =
    Number.isFinite(normalMoveSpeed) && normalMoveSpeed > 0 ? normalMoveSpeed : 10.5;
  const speedMult =
    Number.isFinite(tutorialSpeed) && tutorialSpeed > 1 ? Math.min(4, tutorialSpeed) : 1;
  return safeNormal * speedMult;
}

/**
 * Returns true when zooming in to ground level while flying the UFO directly over the
 * Capytorio Home Landing Pad should automatically initiate touchdown.
 */
export function shouldAutoLandOverCapytorioPad(
  airPosX: number,
  airPosZ: number,
  padX: number,
  padZ: number,
  currentZoomDist: number,
  nextZoomDist: number,
  minZoomDist: number,
  liveUfoRelY: number,
  maxPadRadius: number = UFO_CAPYTORIO_AUTO_LAND_PAD_RADIUS
): boolean {
  if (
    !Number.isFinite(airPosX) ||
    !Number.isFinite(airPosZ) ||
    !Number.isFinite(liveUfoRelY) ||
    liveUfoRelY > 24
  ) {
    return false;
  }
  const distToPad = Math.hypot(airPosX - padX, airPosZ - padZ);
  if (distToPad > maxPadRadius) return false;
  return currentZoomDist <= minZoomDist + 0.08 || nextZoomDist <= minZoomDist + 0.02;
}

/**
 * Formats UFO height above ground (meters) into a clean, compact HUD readout
 * (e.g. "14 m", "850 m", "1.8 km", "185 km").
 */
export function formatUfoAltitudeMeters(altitudeMeters: number): string {
  if (!Number.isFinite(altitudeMeters) || altitudeMeters <= 0) {
    return '0 m';
  }
  if (altitudeMeters < 999.5) {
    return `${Math.round(altitudeMeters)} m`;
  }
  const km = altitudeMeters / 1000;
  if (km < 99.95) {
    return `${km.toFixed(1)} km`;
  }
  const roundedKm = Math.round(km);
  return `${roundedKm >= 1000 ? roundedKm.toLocaleString('en-US') : roundedKm} km`;
}

export const UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG = Math.log10(26.0 * 430_000);

/**
 * Inverts Capytorio's orbital surface camera radius curve so entering orbit from any
 * air-flight altitude starts at the exact live camera height with zero vertical jump.
 */
export function computeCapytorioOrbitHandoffLogForRadius(
  liveCamRadiusM: number,
  chaseBaseDistM: number = 11.4,
  minSurfaceLog: number = UFO_FOREST_APPROACH_LOG_METERS,
  maxSurfaceLog: number = UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG
): number {
  const safeRadius = Number.isFinite(liveCamRadiusM) ? Math.max(12.0, liveCamRadiusM) : 1_800;
  const logRadius = Math.log10(safeRadius);
  if (logRadius >= maxSurfaceLog) {
    return logRadius;
  }
  const minLogAlt = Math.log10(Math.max(6.0, chaseBaseDistM));
  const denom = Math.max(0.01, maxSurfaceLog - minLogAlt);
  const altFrac = clamp01((logRadius - minLogAlt) / denom);
  return minSurfaceLog + altFrac * (maxSurfaceLog - minSurfaceLog);
}

/**
 * Exact inverse of `computeCapytorioOrbitHandoffLogForRadius`: maps an orbital log-scale
 * altitude back to the matching Capytorio `capytorioObliqueZoomDist` so flying IN from orbit
 * hands off seamlessly into high-altitude `air_flight` at the exact same height with zero jump.
 */
export function computeCapytorioAirFlightDistForOrbitLog(
  orbitLogMeters: number,
  chaseBaseDistM: number = 11.4,
  minSurfaceLog: number = UFO_FOREST_APPROACH_LOG_METERS,
  maxSurfaceLog: number = UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG,
  baseRadiusM: number = 26.0,
  minDist: number = 0.45,
  maxDist: number = 430_000 * 0.97
): number {
  const safeLog = Number.isFinite(orbitLogMeters) ? orbitLogMeters : maxSurfaceLog;
  let altitudeRadiusM: number;
  if (safeLog >= maxSurfaceLog) {
    altitudeRadiusM = Math.pow(10, safeLog);
  } else {
    const minLogAlt = Math.log10(Math.max(6.0, chaseBaseDistM));
    const altFrac = clamp01((safeLog - minSurfaceLog) / Math.max(0.01, maxSurfaceLog - minSurfaceLog));
    altitudeRadiusM = Math.pow(10, minLogAlt + altFrac * (maxSurfaceLog - minLogAlt));
  }
  const rawDist = altitudeRadiusM / Math.max(1.0, baseRadiusM);
  return Math.max(minDist, Math.min(maxDist, rawDist));
}

/**
 * Transitions the UFO seamlessly from orbital flight into active local-air flight at an
 * arbitrary altitude above the surface without teleporting to the ground.
 */
export function beginAirFlightFromOrbit(
  state: UfoFlightState,
  site: UfoLandingSiteSpec,
  airPosX: number,
  airPosZ: number,
  airPosY: number,
  vesselScale: number = 3.85
): void {
  state.phase = 'air_flight';
  state.flightMode = 'local_air';
  state.phaseElapsedSec = 0;
  state.site = site;
  state.vesselScale = vesselScale;
  state.airPosX = Number.isFinite(airPosX) ? airPosX : site.padX;
  state.airPosZ = Number.isFinite(airPosZ) ? airPosZ : site.padZ;
  state.airPosY = Number.isFinite(airPosY)
    ? Math.max(site.padSurfaceY + 6.0, airPosY)
    : site.padSurfaceY + state.airCruiseAltitudeY;
  state.airVelX = 0;
  state.airVelZ = 0;
  state.airYaw = 0;
  state.airPitch = 0;
  state.airRoll = 0;
  state.canLandAtCurrentSpot = false;
  state.touchdownImpactEmitted = false;
  state.liftoffIgnitionEmitted = false;
}

/**
 * Computes target UFO hover altitude above ground (meters) during local-air flight so the UFO
 * stays at exact 1:1 foreground chase distance (~20.5m..22.2m below the lens) at every altitude.
 */
export function computeAirFlightAltitudeForCamera(
  cameraHeightAboveGround: number,
  baseCruiseAltitudeY: number = UFO_AIR_CRUISE_ALTITUDE_Y
): number {
  const safeCamY = Number.isFinite(cameraHeightAboveGround)
    ? Math.max(12, cameraHeightAboveGround)
    : 45;
  const logCam = Math.log10(safeCamY);
  const highAltT = smoothstep01(1.22, 3.05, logCam);
  const desiredGap = Math.min(safeCamY * 0.62, 20.4 + highAltT * 1.8);
  const targetY = safeCamY - desiredGap;
  const minHoverY = Math.min(baseCruiseAltitudeY, safeCamY * 0.45);
  return Math.max(6.0, Math.min(safeCamY - 12.0, Math.max(minHoverY, targetY)));
}

export interface AirFlightCameraPoseScratch {
  camDy: number;
  camDz: number;
  camGap: number;
  camHeightAboveGround: number;
  altitudeRadius: number;
  pitchRad: number;
  ufoTargetRelY: number;
  lookTargetOffsetZ: number;
  ufoScreenDrop: number;
}

export function createAirFlightCameraPoseScratch(): AirFlightCameraPoseScratch {
  return {
    camDy: 30,
    camDz: 7,
    camGap: 20.4,
    camHeightAboveGround: 34.4,
    altitudeRadius: 37,
    pitchRad: 1.19,
    ufoTargetRelY: UFO_AIR_CRUISE_ALTITUDE_Y,
    lookTargetOffsetZ: -5.6,
    ufoScreenDrop: 0,
  };
}

/**
 * Derives the exact camera offset directly from the UFO's LIVE altitude above ground (`ufoRelAltY`)
 * so the camera strictly follows the UFO at every height (6 m -> 234 km) with zero jump or lag.
 * As altitude rises, smoothly lowers the UFO from screen center down to the exact lower-center
 * space chase position (`hudDist = 22.0`, `hudDrop = -7.2`, `-18.12 deg`) so transitioning
 * between atmosphere and orbit keeps the UFO in the exact same screen spot and size.
 */
export function computeCameraPoseForUfoAltitude(
  ufoRelAltY: number,
  baseObliquePitchRad: number,
  out: AirFlightCameraPoseScratch
): AirFlightCameraPoseScratch {
  const safeUfoY = Number.isFinite(ufoRelAltY)
    ? Math.max(6.0, ufoRelAltY)
    : UFO_AIR_CRUISE_ALTITUDE_Y;
  const logUfo = Math.log10(safeUfoY);
  const spaceAlignT = smoothstep01(1.22, 3.05, logUfo);

  // Smoothly pitch from oblique (~68 deg) near ground to near-vertical (1.54 rad = 88.2 deg)
  // matching PlayStyleManager's orbital handoff pitch cap with zero gimbal flip.
  const pitchRad = baseObliquePitchRad + (1.54 - baseObliquePitchRad) * spaceAlignT;
  const sinP = Math.sin(pitchRad);
  const cosP = Math.cos(pitchRad);

  // Match FramePerformanceGovernor.computeVesselOneToOneTransform (hudDist = 22.0, hudDrop = -7.2)
  const dFwd = 22.0;
  const dUp = -7.2 * spaceAlignT;

  // With camera forward F = (0, -sinP, -cosP) and up U = (0, cosP, -sinP):
  // Cam = UFO - dFwd * F - dUp * U guarantees (UFO - Cam) . F = dFwd and (UFO - Cam) . U = dUp.
  const camGap = dFwd * sinP - dUp * cosP;
  const camHeightAboveGround = safeUfoY + camGap;
  const camDz = dFwd * cosP + dUp * sinP;
  const tGround = camHeightAboveGround / Math.max(0.05, sinP);
  const lookTargetOffsetZ = camDz - cosP * tGround;

  const camDy = Math.max(10.0, camHeightAboveGround - 4.0);
  const altitudeRadius = Math.max(12.0, tGround);

  out.camDy = camDy;
  out.camDz = camDz;
  out.camGap = camGap;
  out.camHeightAboveGround = camHeightAboveGround;
  out.altitudeRadius = altitudeRadius;
  out.pitchRad = pitchRad;
  out.ufoTargetRelY = safeUfoY;
  out.lookTargetOffsetZ = lookTargetOffsetZ;
  out.ufoScreenDrop = dUp;
  return out;
}

/**
 * Computes a zero-allocation target camera offset + UFO hover height for a requested Capytorio
 * zoom altitude radius, consistent with `computeCameraPoseForUfoAltitude`.
 */
export function computeAirFlightCameraPose(
  altitudeRadiusM: number,
  baseObliquePitchRad: number,
  out: AirFlightCameraPoseScratch,
  baseCruiseAltitudeY: number = UFO_AIR_CRUISE_ALTITUDE_Y
): AirFlightCameraPoseScratch {
  const safeAlt = Number.isFinite(altitudeRadiusM) ? Math.max(12, altitudeRadiusM) : 45;
  const logAlt = Math.log10(safeAlt);
  const approxAlignT = smoothstep01(1.45, 3.15, logAlt);
  const approxPitch = baseObliquePitchRad + (1.54 - baseObliquePitchRad) * approxAlignT;
  const estCamH = safeAlt * Math.sin(approxPitch);
  const targetUfoY = computeAirFlightAltitudeForCamera(estCamH, baseCruiseAltitudeY);
  return computeCameraPoseForUfoAltitude(targetUfoY, baseObliquePitchRad, out);
}

/**
 * Returns true when the flying UFO camera is close enough to the ground to display
 * the Land UFO button and allow touchdown in Capytorio.
 */
export function isUfoCloseEnoughToLand(
  cameraAltitudeRadiusM: number,
  maxLandingAltitudeM: number = UFO_CAPYTORIO_MAX_LANDING_ALTITUDE_M
): boolean {
  if (!Number.isFinite(cameraAltitudeRadiusM)) return false;
  return cameraAltitudeRadiusM <= maxLandingAltitudeM;
}

/**
 * Returns true when the flying UFO is very high in the sky in Capytorio, revealing
 * the Enter Orbit button to launch into orbital spaceflight.
 */
export function isUfoHighEnoughForOrbit(
  cameraAltitudeRadiusM: number,
  minOrbitAltitudeM: number = UFO_CAPYTORIO_ENTER_ORBIT_MIN_ALTITUDE_M
): boolean {
  if (!Number.isFinite(cameraAltitudeRadiusM)) return false;
  return cameraAltitudeRadiusM >= minOrbitAltitudeM;
}

/**
 * Computes velocity-reactive dynamic camera FOV boost (degrees, `0..5.4°`) for grounded
 * 3rd-person traversal.
 *
 * Returns strictly `0` whenever `suppressDynamicFov` is true (UFO air flight, UFO takeoff /
 * touchdown cinematics, Capytorio oblique tactical/map view, or Anatomy Explorer) so
 * high-speed flight deceleration across the teleport filter threshold (`42 m/s`) or oblique
 * map traversal never bounces the camera projection in and out on start/stop.
 */
export function computeVelocityDynamicFovBoostDeg(
  planarSpeedMps: number,
  verticalSpeedMps: number,
  suppressDynamicFov: boolean
): number {
  if (suppressDynamicFov) return 0;
  const safePlanar = Number.isFinite(planarSpeedMps) && planarSpeedMps > 0 ? planarSpeedMps : 0;
  const safeVert = Number.isFinite(verticalSpeedMps) ? verticalSpeedMps : 0;
  const totalSpeed = Math.hypot(safePlanar, safeVert * 0.55);
  const rawBoost = (totalSpeed - 3.5) * 0.42;
  if (rawBoost <= 0) return 0;
  return rawBoost >= 5.4 ? 5.4 : rawBoost;
}

/**
 * Advances local-air UFO flight kinematics in-place with zero heap allocations.
 */
export function stepAirFlightKinematics(
  state: UfoFlightState,
  inputX: number,
  inputZ: number,
  maxSpeed: number,
  dt: number,
  out: UfoFlightSample,
  targetWorldY?: number
): UfoFlightSample {
  const safeDt = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
  state.phaseElapsedSec += safeDt;

  const mag = Math.hypot(inputX, inputZ);
  const normX = mag > 1 ? inputX / mag : inputX;
  const normZ = mag > 1 ? inputZ / mag : inputZ;

  const targetVx = normX * maxSpeed;
  const targetVz = normZ * maxSpeed;
  const rate = mag > 0.04 ? 7.5 : 5.8;
  const blend = 1 - Math.exp(-rate * safeDt);
  state.airVelX += (targetVx - state.airVelX) * blend;
  state.airVelZ += (targetVz - state.airVelZ) * blend;

  if (Math.hypot(state.airVelX, state.airVelZ) < 0.08 && mag <= 0.04) {
    state.airVelX = 0;
    state.airVelZ = 0;
  }

  state.airPosX += state.airVelX * safeDt;
  state.airPosZ += state.airVelZ * safeDt;

  if (typeof targetWorldY === 'number' && Number.isFinite(targetWorldY)) {
    const groundY = state.site.padSurfaceY;
    const curRelY = Math.max(4.0, state.airPosY - groundY);
    const targetRelY = Math.max(4.0, targetWorldY - groundY);
    const curLog = Math.log10(curRelY);
    const targetLog = Math.log10(targetRelY);
    const altBlend = 1 - Math.exp(-10.0 * safeDt);
    const nextLog = curLog + (targetLog - curLog) * altBlend;
    state.airPosY = groundY + Math.pow(10, nextLog);
  }

  const speed = Math.hypot(state.airVelX, state.airVelZ);
  const speedFrac = maxSpeed > 0.1 ? clamp01(speed / maxSpeed) : 0;
  if (speed > 0.45) {
    // ChronoVesselRig nose / capybara snout faces local -Z and rear thrusters face +Z:
    // R_y(yaw) * (0, 0, -1) = (-sin(yaw), 0, -cos(yaw)), so yaw = atan2(-vx, -vz) faces forward.
    const moveYaw = Math.atan2(-state.airVelX, -state.airVelZ);
    state.airYaw = lerpAngle(state.airYaw, moveYaw, 1 - Math.exp(-8.0 * safeDt));
  }

  // Negative X rotation pitches local -Z nose downward into forward travel.
  const targetPitch = -speedFrac * 0.19;
  const lateralVel =
    speed > 0.45
      ? (Math.cos(state.airYaw) * state.airVelX - Math.sin(state.airYaw) * state.airVelZ) /
        Math.max(1, maxSpeed)
      : 0;
  // Dip local +X right wing downward (negative Z rotation) when banking right.
  const targetRoll = Math.max(-0.26, Math.min(0.26, -lateralVel * 0.45));
  const tiltBlend = 1 - Math.exp(-7.0 * safeDt);
  state.airPitch += (targetPitch - state.airPitch) * tiltBlend;
  state.airRoll += (targetRoll - state.airRoll) * tiltBlend;

  const relAlt = Math.max(0, state.airPosY - state.site.padSurfaceY);
  const hoverBob = Math.sin(state.phaseElapsedSec * 2.8) * Math.min(0.35, 0.16 + relAlt * 0.001);

  out.justTouchedDown = false;
  out.justStartedDisembark = false;
  out.justFinishedDisembark = false;
  out.justEnteredCockpit = false;
  out.justIgnitedLiftoff = false;
  out.justEnteredOrbitAscent = false;
  out.justEnteredAirFlight = false;
  out.heroSquashImpulse = 0;

  out.phase = 'air_flight';
  out.phaseProgress01 = 1;
  out.vesselVisible = true;
  out.pilotInVesselVisible = true;
  out.heroVisible = false;
  out.controlsLocked = false;
  out.groundedIdle = false;
  out.landingGear01 = 0;
  out.thrusterPower = 0.52 + speedFrac * 0.72;
  out.vesselX = state.airPosX;
  out.vesselY = state.airPosY + hoverBob;
  out.vesselZ = state.airPosZ;
  out.vesselYaw = state.airYaw;
  out.vesselPitch = state.airPitch;
  out.vesselRoll = state.airRoll;
  out.vesselScale = state.vesselScale;
  out.heroX = state.airPosX;
  out.heroY = state.airPosY + hoverBob;
  out.heroZ = state.airPosZ;
  out.heroYaw = state.airYaw;
  out.heroAirborne = true;
  out.cameraFocusX = state.airPosX;
  out.cameraFocusY = state.airPosY * 0.45;
  out.cameraFocusZ = state.airPosZ;
  return out;
}

/**
 * Transitions an actively flying local-air UFO into final touchdown at any arbitrary clear
 * landing spot on the map, updating the UFO's parked site coordinates dynamically.
 */
export function beginAirFlightTouchdown(
  state: UfoFlightState,
  padX: number,
  padSurfaceY: number,
  padZ: number,
  disembarkX: number,
  disembarkGroundY: number,
  disembarkZ: number
): boolean {
  if (state.phase !== 'air_flight') {
    return false;
  }
  const nextSite: UfoLandingSiteSpec = {
    id: state.site.id,
    padX,
    padSurfaceY,
    padZ,
    padYaw: state.airYaw,
    disembarkX,
    disembarkGroundY,
    disembarkZ,
  };
  state.airVelX = 0;
  state.airVelZ = 0;
  beginFinalTouchdown(
    state,
    nextSite,
    state.airPosX,
    state.airPosY,
    state.airPosZ,
    state.airYaw,
    state.vesselScale
  );
  return true;
}

/**
 * Advances the ground-side cinematic sequences (`touchdown` -> `disembark` -> `parked_on_ground`,
 * `boarding` -> `liftoff` -> `air_flight` for local fast-travel, or `orbit_flight` for orbital launch)
 * with zero heap allocations.
 */
export function stepUfoFlightSequence(
  state: UfoFlightState,
  dt: number,
  out: UfoFlightSample
): UfoFlightSample {
  const safeDt = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;

  out.justTouchedDown = false;
  out.justStartedDisembark = false;
  out.justFinishedDisembark = false;
  out.justEnteredCockpit = false;
  out.justIgnitedLiftoff = false;
  out.justEnteredOrbitAscent = false;
  out.justEnteredAirFlight = false;
  out.heroSquashImpulse = 0;

  const site = state.site;
  const restY = computeUfoRestingY(site.padSurfaceY, state.vesselScale);
  const cockpitY = computeUfoCockpitSeatY(site.padSurfaceY, state.vesselScale);

  if (state.phase === 'orbit_flight' || state.phase === 'orbital_descent') {
    state.phaseElapsedSec += safeDt;
    out.phase = state.phase;
    out.phaseProgress01 = 0;
    out.vesselVisible = true;
    out.pilotInVesselVisible = true;
    out.heroVisible = false;
    out.controlsLocked = state.phase === 'orbital_descent';
    out.groundedIdle = false;
    out.landingGear01 = 0;
    out.thrusterPower = 0.85;
    out.vesselX = site.padX;
    out.vesselY = computeUfoApproachY(site.padSurfaceY, state.vesselScale);
    out.vesselZ = site.padZ;
    out.vesselYaw = site.padYaw;
    out.vesselPitch = 0;
    out.vesselRoll = 0;
    out.vesselScale = state.vesselScale;
    out.heroX = site.disembarkX;
    out.heroY = site.disembarkGroundY;
    out.heroZ = site.disembarkZ;
    out.heroYaw = site.padYaw;
    out.heroAirborne = false;
    out.cameraFocusX = site.padX;
    out.cameraFocusY = site.padSurfaceY + 1.1;
    out.cameraFocusZ = site.padZ;
    return out;
  }

  if (state.phase === 'touchdown') {
    state.phaseElapsedSec += safeDt;
    const t = clamp01(state.phaseElapsedSec / UFO_TOUCHDOWN_DURATION_SEC);
    const horizEase = easeInOutCubic(Math.min(1, t / 0.72));
    // Smooth flare descent with gentle pneumatic settle onto struts
    const vertEase = easeOutCubic(Math.min(1, t / 0.88));
    const settleCompression =
      t > 0.88 ? Math.sin(((t - 0.88) / 0.12) * Math.PI) * -0.025 : 0;

    const vx = state.startVesselX + (site.padX - state.startVesselX) * horizEase;
    const vz = state.startVesselZ + (site.padZ - state.startVesselZ) * horizEase;
    const vy = Math.max(
      restY - 0.025,
      state.startVesselY + (restY - state.startVesselY) * vertEase + settleCompression
    );

    const gear01 = smoothstep01(0.14, 0.68, t);
    const retroThruster =
      t < 0.85
        ? 0.92 * (1 - smoothstep01(0.55, 0.88, t)) + 0.14
        : 0.14 * (1 - smoothstep01(0.85, 1.0, t)) + 0.04;

    // Gentle leveling flare pitch as saucer brakes to a stop
    const flarePitch = Math.sin(t * Math.PI) * 0.085 * (1 - smoothstep01(0.65, 0.92, t));
    const swayRoll = Math.sin(t * Math.PI * 2.0) * 0.035 * (1 - smoothstep01(0.55, 0.88, t));

    if (!state.touchdownImpactEmitted && t >= 0.88) {
      state.touchdownImpactEmitted = true;
      out.justTouchedDown = true;
    }

    out.phase = 'touchdown';
    out.phaseProgress01 = t;
    out.vesselVisible = true;
    out.pilotInVesselVisible = true;
    out.heroVisible = false;
    out.controlsLocked = true;
    out.groundedIdle = t >= 0.88;
    out.landingGear01 = gear01;
    out.thrusterPower = retroThruster;
    out.vesselX = vx;
    out.vesselY = vy;
    out.vesselZ = vz;
    out.vesselYaw = lerpAngle(state.startVesselYaw, site.padYaw, easeInOutCubic(t));
    out.vesselPitch = flarePitch;
    out.vesselRoll = swayRoll;
    out.vesselScale = state.vesselScale;
    out.heroX = site.padX;
    out.heroY = cockpitY;
    out.heroZ = site.padZ;
    out.heroYaw = Math.atan2(site.disembarkX - site.padX, site.disembarkZ - site.padZ);
    out.heroAirborne = false;
    out.cameraFocusX = vx;
    out.cameraFocusY = vy + 0.35;
    out.cameraFocusZ = vz;

    if (t >= 1) {
      state.phase = 'disembark';
      state.phaseElapsedSec = 0;
      out.justStartedDisembark = true;
      out.phase = 'disembark';
      out.phaseProgress01 = 0;
      out.pilotInVesselVisible = false;
      out.heroVisible = true;
      out.heroAirborne = true;
      out.heroSquashImpulse = 1.6;
    }
    return out;
  }

  if (state.phase === 'disembark') {
    state.phaseElapsedSec += safeDt;
    const t = clamp01(state.phaseElapsedSec / UFO_DISEMBARK_DURATION_SEC);
    const horizT = easeOutCubic(t);
    const hx = site.padX + (site.disembarkX - site.padX) * horizT;
    const hz = site.padZ + (site.disembarkZ - site.padZ) * horizT;
    const linearY = cockpitY + (site.disembarkGroundY - cockpitY) * t;
    const arcLift = Math.sin(t * Math.PI) * 1.85;
    const hy = Math.max(site.disembarkGroundY, linearY + arcLift);
    const jumpYaw = Math.atan2(site.disembarkX - site.padX, site.disembarkZ - site.padZ);

    out.phase = 'disembark';
    out.phaseProgress01 = t;
    out.vesselVisible = true;
    out.pilotInVesselVisible = false;
    out.heroVisible = true;
    out.controlsLocked = true;
    out.groundedIdle = true;
    out.landingGear01 = 1;
    out.thrusterPower = 0.04;
    out.vesselX = site.padX;
    out.vesselY = restY;
    out.vesselZ = site.padZ;
    out.vesselYaw = site.padYaw;
    out.vesselPitch = 0;
    out.vesselRoll = 0;
    out.vesselScale = state.vesselScale;
    out.heroX = hx;
    out.heroY = hy;
    out.heroZ = hz;
    out.heroYaw = jumpYaw;
    out.heroAirborne = t < 0.96;
    // Smoothly blend focus from UFO pad over to the jumping/landing hero
    const focusBlend = easeInOutCubic(t);
    out.cameraFocusX = site.padX + (hx - site.padX) * focusBlend;
    out.cameraFocusY = restY + 0.45 + (hy + 0.9 - (restY + 0.45)) * focusBlend;
    out.cameraFocusZ = site.padZ + (hz - site.padZ) * focusBlend;

    if (t >= 1) {
      state.phase = 'parked_on_ground';
      state.phaseElapsedSec = 0;
      out.phase = 'parked_on_ground';
      out.phaseProgress01 = 1;
      out.controlsLocked = false;
      out.heroX = site.disembarkX;
      out.heroY = site.disembarkGroundY;
      out.heroZ = site.disembarkZ;
      out.heroAirborne = false;
      out.heroSquashImpulse = -2.2;
      out.justFinishedDisembark = true;
    }
    return out;
  }

  if (state.phase === 'parked_on_ground') {
    state.phaseElapsedSec += safeDt;
    out.phase = 'parked_on_ground';
    out.phaseProgress01 = 1;
    out.vesselVisible = true;
    out.pilotInVesselVisible = false;
    out.heroVisible = true;
    out.controlsLocked = false;
    out.groundedIdle = true;
    out.landingGear01 = 1;
    out.thrusterPower = 0.04;
    out.vesselX = site.padX;
    out.vesselY = restY;
    out.vesselZ = site.padZ;
    out.vesselYaw = site.padYaw;
    out.vesselPitch = 0;
    out.vesselRoll = 0;
    out.vesselScale = state.vesselScale;
    out.heroX = site.disembarkX;
    out.heroY = site.disembarkGroundY;
    out.heroZ = site.disembarkZ;
    out.heroYaw = site.padYaw;
    out.heroAirborne = false;
    out.cameraFocusX = site.padX;
    out.cameraFocusY = restY + 0.5;
    out.cameraFocusZ = site.padZ;
    return out;
  }

  if (state.phase === 'boarding') {
    state.phaseElapsedSec += safeDt;
    const t = clamp01(state.phaseElapsedSec / UFO_BOARDING_DURATION_SEC);
    const horizT = easeInOutCubic(t);
    const hx = state.heroStartX + (site.padX - state.heroStartX) * horizT;
    const hz = state.heroStartZ + (site.padZ - state.heroStartZ) * horizT;
    const linearY = state.heroStartY + (cockpitY - state.heroStartY) * t;
    const arcLift = Math.sin(t * Math.PI) * 1.75;
    const hy = Math.max(state.heroStartY, linearY + arcLift);
    const boardYaw =
      Math.hypot(site.padX - state.heroStartX, site.padZ - state.heroStartZ) > 0.05
        ? Math.atan2(site.padX - state.heroStartX, site.padZ - state.heroStartZ)
        : state.heroStartYaw;

    // Pre-spool ventral anti-gravity hum as hero leaps in
    const preSpool = 0.06 + smoothstep01(0.45, 1.0, t) * 0.42;

    out.phase = 'boarding';
    out.phaseProgress01 = t;
    out.vesselVisible = true;
    out.pilotInVesselVisible = false;
    out.heroVisible = true;
    out.controlsLocked = true;
    out.groundedIdle = true;
    out.landingGear01 = 1;
    out.thrusterPower = preSpool;
    out.vesselX = site.padX;
    out.vesselY = restY;
    out.vesselZ = site.padZ;
    out.vesselYaw = site.padYaw;
    out.vesselPitch = 0;
    out.vesselRoll = 0;
    out.vesselScale = state.vesselScale;
    out.heroX = hx;
    out.heroY = hy;
    out.heroZ = hz;
    out.heroYaw = lerpAngle(state.heroStartYaw, boardYaw, Math.min(1, t * 2.5));
    out.heroAirborne = true;
    out.cameraFocusX = hx + (site.padX - hx) * smoothstep01(0.25, 1.0, t);
    out.cameraFocusY = hy + 0.6;
    out.cameraFocusZ = hz + (site.padZ - hz) * smoothstep01(0.25, 1.0, t);

    if (t >= 1) {
      state.phase = 'liftoff';
      state.phaseElapsedSec = 0;
      state.liftoffIgnitionEmitted = false;
      out.phase = 'liftoff';
      out.phaseProgress01 = 0;
      out.pilotInVesselVisible = true;
      out.heroVisible = false;
      out.heroAirborne = false;
      out.justEnteredCockpit = true;
    }
    return out;
  }

  if (state.phase === 'air_flight') {
    return stepAirFlightKinematics(state, 0, 0, 50, safeDt, out);
  }

  // phase === 'liftoff'
  state.phaseElapsedSec += safeDt;

  if (state.flightMode === 'local_air') {
    const t = clamp01(state.phaseElapsedSec / UFO_AIR_LIFTOFF_DURATION_SEC);
    const climbEase = easeInOutCubic(t);
    const targetAirY = site.padSurfaceY + state.airCruiseAltitudeY;
    const vy = restY + (targetAirY - restY) * climbEase;
    const gear01 = 1 - smoothstep01(0.18, 0.65, t);
    const thruster = 0.48 + Math.sin(t * Math.PI) * 0.72 + 0.18 * t;
    const levelPitch = Math.sin(t * Math.PI) * 0.08;

    if (!state.liftoffIgnitionEmitted && t >= 0.08) {
      state.liftoffIgnitionEmitted = true;
      out.justIgnitedLiftoff = true;
    }

    out.phase = 'liftoff';
    out.phaseProgress01 = t;
    out.vesselVisible = true;
    out.pilotInVesselVisible = true;
    out.heroVisible = false;
    out.controlsLocked = true;
    out.groundedIdle = false;
    out.landingGear01 = gear01;
    out.thrusterPower = thruster;
    out.vesselX = site.padX;
    out.vesselY = vy;
    out.vesselZ = site.padZ;
    out.vesselYaw = site.padYaw;
    out.vesselPitch = levelPitch;
    out.vesselRoll = 0;
    out.vesselScale = state.vesselScale;
    out.heroX = site.padX;
    out.heroY = vy;
    out.heroZ = site.padZ;
    out.heroYaw = site.padYaw;
    out.heroAirborne = true;
    out.cameraFocusX = site.padX;
    out.cameraFocusY = vy * 0.45;
    out.cameraFocusZ = site.padZ;

    if (t >= 1) {
      state.phase = 'air_flight';
      state.phaseElapsedSec = 0;
      state.airPosX = site.padX;
      state.airPosY = targetAirY;
      state.airPosZ = site.padZ;
      state.airVelX = 0;
      state.airVelZ = 0;
      state.airYaw = site.padYaw;
      state.airPitch = 0;
      state.airRoll = 0;
      out.phase = 'air_flight';
      out.phaseProgress01 = 1;
      out.controlsLocked = false;
      out.landingGear01 = 0;
      out.justEnteredAirFlight = true;
    }
    return out;
  }

  const t = clamp01(state.phaseElapsedSec / UFO_LIFTOFF_DURATION_SEC);
  const hoverPhase = smoothstep01(0.0, 0.28, t);
  const climbT = clamp01((t - 0.24) / 0.76);
  const climbAccel = climbT * climbT * climbT * 0.65 + climbT * climbT * 0.35;

  const vy = restY + hoverPhase * 0.55 + climbAccel * UFO_LIFTOFF_HANDOFF_ALTITUDE;
  const gear01 = 1 - smoothstep01(0.22, 0.58, t);
  const thruster = 0.52 + smoothstep01(0.0, 0.32, t) * 1.32;
  const climbPitch = smoothstep01(0.24, 0.85, t) * 0.22;
  const gentleYawSpin = site.padYaw + climbAccel * 0.35;

  if (!state.liftoffIgnitionEmitted && t >= 0.08) {
    state.liftoffIgnitionEmitted = true;
    out.justIgnitedLiftoff = true;
  }

  out.phase = 'liftoff';
  out.phaseProgress01 = t;
  out.vesselVisible = true;
  out.pilotInVesselVisible = true;
  out.heroVisible = false;
  out.controlsLocked = true;
  out.groundedIdle = false;
  out.landingGear01 = gear01;
  out.thrusterPower = thruster;
  out.vesselX = site.padX;
  out.vesselY = vy;
  out.vesselZ = site.padZ;
  out.vesselYaw = gentleYawSpin;
  out.vesselPitch = climbPitch;
  out.vesselRoll = 0;
  out.vesselScale = state.vesselScale;
  out.heroX = site.padX;
  out.heroY = vy;
  out.heroZ = site.padZ;
  out.heroYaw = gentleYawSpin;
  out.heroAirborne = true;
  out.cameraFocusX = site.padX;
  out.cameraFocusY = vy + 0.5;
  out.cameraFocusZ = site.padZ;

  if (t >= 1) {
    state.phase = 'orbit_flight';
    state.phaseElapsedSec = 0;
    out.phase = 'orbit_flight';
    out.phaseProgress01 = 1;
    out.justEnteredOrbitAscent = true;
  }
  return out;
}

/** Distance from the active tutorial action (meters) beyond which walking away auto-pauses the tutorial. */
export const TUTORIAL_PROXIMITY_PAUSE_DIST_M = 35;
/** Hysteresis return radius (meters) within which stopping idle automatically resumes a distance-paused tutorial. */
export const TUTORIAL_PROXIMITY_RESUME_DIST_M = 28;
/** Idle duration (seconds) back near the active action before auto-resuming from a distance pause. */
export const TUTORIAL_IDLE_RESUME_DELAY_SEC = 1.0;
/** Brief idle handoff delay (seconds) after local manual roaming before autopilot resumes steering the hero. */
export const TUTORIAL_NEARBY_IDLE_HANDOFF_SEC = 0.65;

export interface TutorialInteractiveProximityState {
  playerManualRoaming: boolean;
  idleSec: number;
}

export type TutorialInteractiveStepAction =
  | 'inactive'
  | 'autopilot'
  | 'manual_move_while_running'
  | 'manual_idle_while_running'
  | 'pause_manual'
  | 'pause_distance'
  | 'paused_distance_wait'
  | 'auto_resume';

export function createTutorialInteractiveProximityState(): TutorialInteractiveProximityState {
  return {
    playerManualRoaming: false,
    idleSec: 0,
  };
}

export function resetTutorialInteractiveProximityState(
  state: TutorialInteractiveProximityState
): void {
  state.playerManualRoaming = false;
  state.idleSec = 0;
}

/**
 * Pure zero-allocation proximity & idle handoff controller for interactive Capytorio tutorials.
 * Lets players freely walk around and inspect nearby machines while the tutorial runs,
 * auto-pauses when they wander too far (> 35 m) from the current action, and automatically
 * resumes once they return within 28 m and remain idle for 1.0 s.
 */
export function stepTutorialInteractiveProximity(
  state: TutorialInteractiveProximityState,
  status: string,
  hasManualMove: boolean,
  isAirborneOrUfo: boolean,
  distToActionM: number,
  dtSec: number
): TutorialInteractiveStepAction {
  const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(0.25, dtSec) : 0;
  const safeDist = Number.isFinite(distToActionM) && distToActionM >= 0 ? distToActionM : 0;

  if (status === 'running') {
    if (isAirborneOrUfo) {
      state.playerManualRoaming = false;
      state.idleSec = 0;
      return 'pause_manual';
    }
    if (hasManualMove) {
      state.playerManualRoaming = true;
      state.idleSec = 0;
      if (safeDist > TUTORIAL_PROXIMITY_PAUSE_DIST_M) {
        return 'pause_distance';
      }
      return 'manual_move_while_running';
    }
    if (state.playerManualRoaming) {
      if (safeDist > TUTORIAL_PROXIMITY_PAUSE_DIST_M) {
        state.idleSec = 0;
        return 'pause_distance';
      }
      state.idleSec += safeDt;
      if (state.idleSec < TUTORIAL_NEARBY_IDLE_HANDOFF_SEC) {
        return 'manual_idle_while_running';
      }
      state.playerManualRoaming = false;
      state.idleSec = 0;
      return 'autopilot';
    }
    return 'autopilot';
  }

  if (status === 'paused_by_distance') {
    if (isAirborneOrUfo) {
      state.playerManualRoaming = false;
      state.idleSec = 0;
      return 'pause_manual';
    }
    if (hasManualMove) {
      state.playerManualRoaming = true;
      state.idleSec = 0;
      return 'paused_distance_wait';
    }
    if (safeDist <= TUTORIAL_PROXIMITY_RESUME_DIST_M) {
      state.idleSec += safeDt;
      if (state.idleSec >= TUTORIAL_IDLE_RESUME_DELAY_SEC) {
        state.playerManualRoaming = false;
        state.idleSec = 0;
        return 'auto_resume';
      }
    } else {
      state.idleSec = 0;
    }
    return 'paused_distance_wait';
  }

  state.playerManualRoaming = false;
  state.idleSec = 0;
  return 'inactive';
}

