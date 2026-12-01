/**
 * Pure, zero-allocation orbital flight, gravity-turn insertion, inertial LEO/HEO navigation,
 * and supersonic atmospheric re-entry heat resistance physics for the Capybara UFO.
 *
 * Zero Three.js dependencies so every curve runs identically in WebGL frames and Node.js unit tests.
 */

/**
 * Exact physical radius (meters) of the Capy-Earth / Nauvis planet sphere in world coordinates:
 * `PLANET_BASE_RADIUS (9.0) * 10^(PLANET_CANON_LOG (7.10) - logScale) * (10^logScale / 38.0)`.
 */
export const CAPYTORIO_PLANET_PHYSICAL_RADIUS_M = (9.0 * Math.pow(10, 7.1)) / 38.0; // ~2,981,658.2 m

/**
 * Exact Factorio Nauvis tile count per radian on the curved planet sphere (`1 tile = 2.5 m`).
 * Aligning the orbital shader pyramid to this exact constant guarantees 1:1 scale continuity
 * between Clipmap Ring 5 (327.68 km) and the curved planetary globe from 40 km to deep space.
 */
export const CAPYTORIO_PLANET_TILES_PER_RAD = CAPYTORIO_PLANET_PHYSICAL_RADIUS_M / 2.5; // ~1,192,663.3

export const REENTRY_KARMAN_ALT_M = 155_000;
export const REENTRY_PEAK_HEATING_ALT_M = 62_000;
export const REENTRY_TROPOPAUSE_ALT_M = 12_000;
export const SPEED_OF_SOUND_ATMO_MPS = 310;
export const LEO_CIRCULAR_ORBIT_SPEED_MPS = 7_780;

export type OrbitalFlightPhaseLabel =
  | 'subsonic'
  | 'gravity_turn'
  | 'orbital_cruise'
  | 'entry_interface'
  | 'peak_heating'
  | 'aerobraking'
  | 'deep_space';

export interface OrbitalNavigationState {
  /** Smoothed orbital longitude angular velocity (rad/s) */
  yawVel: number;
  /** Smoothed orbital latitude / inclination angular velocity (rad/s) */
  pitchVel: number;
  /** Smoothed saucer bank roll angle (rad) */
  bankRoll: number;
  /** Smoothed saucer nose pitch offset (rad) */
  bankPitch: number;
  /** Tracked tangential orbital speed (m/s); spins up during gravity turn, bleeds off on re-entry */
  orbitalSpeedMps: number;
  /** Integrated convective plasma bow-shock heat intensity (0..1) */
  reentryHeat01: number;
  /** Effective atmospheric Mach number (0 in vacuum) */
  machNumber: number;
  /** Normalized supersonic aerodynamic drag / dynamic pressure (0..1) */
  aerobrakeDrag01: number;
  /** Vertical descent velocity resistance multiplier (0.34..1.0) during peak supersonic re-entry */
  descentResistanceScale: number;
  /** Subtle aerodynamic micro-buffet amplitude (0..1) during peak heating */
  buffet01: number;
  /** Smooth gravity-turn target camera pitch (rad) */
  gravityTurnPitchTarget: number;
  /** Natural Keplerian prograde angular drift (rad/s) for current altitude */
  keplerianDriftRadPerSec: number;
  /** Current flight / re-entry regime label */
  phase: OrbitalFlightPhaseLabel;
}

export interface OrbitalPhysicsStepInput {
  /** Current logarithmic altitude/scale (`log10(meters)`) */
  logScaleMeters: number;
  /** Physical height above planet surface in meters */
  altitudeMeters: number;
  /** Vertical rate of change in meters/sec (negative = descending into atmosphere, positive = climbing) */
  verticalSpeedMps: number;
  /** Player horizontal steering input (-1..1, +X = right/east) */
  steerX: number;
  /** Player vertical/pitch steering input (-1..1) */
  steerZ: number;
  /** True when the UFO is actively ascending from surface into orbit (gravity turn) */
  isOrbitalAscent: boolean;
  /** True when actively auto-landing toward a hemisphere pad */
  isAutoLanding: boolean;
  /** True when orbiting freely around Capy-Earth (Capytorio or Forest UFO) */
  isPlanetaryOrbit: boolean;
  /** True when flying over the Capytorio hemisphere */
  isCapytorioContext: boolean;
  /** True when an explicit hemisphere 180-deg slew is running */
  isHemisphereSlewing: boolean;
  /** Elapsed time since last manual pointer/mouselook drag (ms) */
  idleLookMs: number;
}

function clamp(v: number, min: number, max: number): number {
  return v <= min ? min : v >= max ? max : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function createOrbitalNavigationState(): OrbitalNavigationState {
  return {
    yawVel: 0,
    pitchVel: 0,
    bankRoll: 0,
    bankPitch: 0,
    orbitalSpeedMps: 0,
    reentryHeat01: 0,
    machNumber: 0,
    aerobrakeDrag01: 0,
    descentResistanceScale: 1.0,
    buffet01: 0,
    gravityTurnPitchTarget: 0.44,
    keplerianDriftRadPerSec: 0,
    phase: 'subsonic',
  };
}

export function resetOrbitalNavigationState(state: OrbitalNavigationState): void {
  state.yawVel = 0;
  state.pitchVel = 0;
  state.bankRoll = 0;
  state.bankPitch = 0;
  state.orbitalSpeedMps = 0;
  state.reentryHeat01 = 0;
  state.machNumber = 0;
  state.aerobrakeDrag01 = 0;
  state.descentResistanceScale = 1.0;
  state.buffet01 = 0;
  state.gravityTurnPitchTarget = 0.44;
  state.keplerianDriftRadPerSec = 0;
  state.phase = 'subsonic';
}

/**
 * Exponential atmospheric density profile `rho(h) in [0, 1]` from sea level to Kármán interface (155 km).
 * Uses a realistic upper-atmosphere scale height (~13.5 km) so max-Q and peak convective heating
 * occur naturally between 42 km and 85 km during orbital re-entry.
 */
export function computeAtmosphereDensity01(altitudeMeters: number): number {
  if (!Number.isFinite(altitudeMeters) || altitudeMeters >= REENTRY_KARMAN_ALT_M) {
    return 0;
  }
  if (altitudeMeters <= 0) {
    return 1;
  }
  // Smooth exponential decay + clean C1 taper to exact 0 at 155 km
  const expDensity = Math.exp(-altitudeMeters / 13_800);
  const topTaper = 1.0 - smoothstep01(118_000, REENTRY_KARMAN_ALT_M, altitudeMeters);
  return clamp01(expDensity * topTaper);
}

/**
 * Circular Keplerian orbital velocity (m/s) as a function of log-scale altitude.
 * ~7.78 km/s in Low Orbit (180..400 km), tapering smoothly as sqrt(R / (R + h)) toward High Orbit
 * and fading gently to 0 outside the planetary gravity well (log > 8.1).
 */
export function computeCircularOrbitalSpeedMps(logScaleMeters: number): number {
  if (!Number.isFinite(logScaleMeters) || logScaleMeters < 4.55 || logScaleMeters > 8.25) {
    return 0;
  }
  const altM = Math.pow(10, logScaleMeters);
  const rPlanet = 6_371_000;
  const keplerSpeed = LEO_CIRCULAR_ORBIT_SPEED_MPS * Math.sqrt(rPlanet / (rPlanet + Math.max(0, altM - 160_000)));
  const lowerEngage = smoothstep01(4.55, 5.18, logScaleMeters);
  const upperEscape = 1.0 - smoothstep01(7.65, 8.25, logScaleMeters);
  return keplerSpeed * lowerEngage * upperEscape;
}

/**
 * Peaceful natural prograde orbital angular speed (rad/s) around Capy-Earth.
 * Faster and more dramatic in Low Orbit (~0.044 rad/s) so continents & clouds glide beneath
 * the saucer, slower and serene in High Orbit (~0.012 rad/s), and exact 0 in deep space.
 */
export function computeKeplerianOrbitAngularSpeed(logScaleMeters: number): number {
  if (!Number.isFinite(logScaleMeters) || logScaleMeters < 5.05 || logScaleMeters > 7.95) {
    return 0;
  }
  const enterOrbit = smoothstep01(5.05, 5.55, logScaleMeters);
  const exitOrbit = 1.0 - smoothstep01(7.35, 7.95, logScaleMeters);
  // Smooth Keplerian decrease with altitude: 0.044 rad/s at log 5.6 -> 0.013 rad/s at log 7.1
  const altT = clamp01((logScaleMeters - 5.45) / (7.35 - 5.45));
  const rate = 0.046 * Math.pow(1.0 - altT * 0.62, 1.35) + 0.008;
  return rate * enterOrbit * exitOrbit;
}

/**
 * Natural gravity-turn camera pitch profile (rad) from surface climb through Low/High Orbit.
 * Avoids jarring overhead-to-horizon snaps by arcing gracefully from looking down over the factory
 * (~1.36 rad in mid-atmosphere) into a sweeping curved-horizon orbital cruise (~0.42 rad in LEO,
 * ~0.34 rad in High Orbit).
 */
export function evaluateGravityTurnPitchTarget(
  logScaleMeters: number,
  isCapytorioContext: boolean
): number {
  if (!Number.isFinite(logScaleMeters)) return 0.36;
  if (!isCapytorioContext) {
    // Gentle terrestrial-to-space horizon curve for Forest / Infinite Zoom
    const lowW = smoothstep01(5.6, 4.3, logScaleMeters) * smoothstep01(-3.4, -2.0, logScaleMeters);
    return 0.31 + lowW * 0.09;
  }
  // Capytorio gravity-turn arc:
  // - Lower/mid atmosphere (log <= 4.35 / ~22 km): crisp factory & continent view (~1.16 -> 1.32 rad)
  // - Stratosphere -> Kármán pitchover (log 4.35 -> 5.45): begins rolling gracefully toward curved horizon
  // - LEO circularization (log 5.45 -> 6.35): sweeping low-orbit horizon chase (0.44 rad / ~25 deg)
  // - High orbit / planetary framing (log 6.35 -> 7.25): serene globe overview (0.34 rad / ~19.5 deg)
  const lowClimb = 1.12 + 0.24 * smoothstep01(1.3, 4.15, logScaleMeters);
  const pitchoverT = smoothstep01(4.45, 6.25, logScaleMeters);
  const highOrbitT = smoothstep01(6.25, 7.35, logScaleMeters);
  const leoPitch = 0.44;
  const heoPitch = 0.34;
  const orbitalPitch = leoPitch + (heoPitch - leoPitch) * highOrbitT;
  return lowClimb + (orbitalPitch - lowClimb) * pitchoverT;
}

/**
 * Advances inertial orbital piloting, gravity-turn orbital velocity insertion, and supersonic
 * atmospheric re-entry convective heating + aerobraking drag resistance in-place (0 allocations).
 */
export function stepOrbitalAndReentryPhysics(
  state: OrbitalNavigationState,
  input: OrbitalPhysicsStepInput,
  dt: number
): OrbitalNavigationState {
  const safeDt = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
  const logVal = Number.isFinite(input.logScaleMeters) ? input.logScaleMeters : 5.5;
  const altM = Number.isFinite(input.altitudeMeters)
    ? Math.max(0, input.altitudeMeters)
    : Math.pow(10, Math.max(0, logVal));
  const vertSpeed = Number.isFinite(input.verticalSpeedMps) ? input.verticalSpeedMps : 0;

  // 1. Gravity-turn pitch target & natural Keplerian orbital angular speed
  state.gravityTurnPitchTarget = evaluateGravityTurnPitchTarget(logVal, input.isCapytorioContext);
  const keplerDrift = input.isPlanetaryOrbit ? computeKeplerianOrbitAngularSpeed(logVal) : 0;
  state.keplerianDriftRadPerSec = keplerDrift;

  // 2. Smooth inertial orbital steering (peaceful weightless aerospace feel in LEO & HEO)
  const steerX = clamp(Number.isFinite(input.steerX) ? input.steerX : 0, -1, 1);
  const steerZ = clamp(Number.isFinite(input.steerZ) ? input.steerZ : 0, -1, 1);
  const manualSteering = Math.abs(steerX) > 0.03 || Math.abs(steerZ) > 0.03;

  // Altitude-adaptive steering responsiveness: gentler in crisp LEO so continents glide peacefully
  const leoCalmFactor = 0.72 + 0.28 * smoothstep01(5.4, 7.2, logVal);
  const maxYawRate = 1.28 * leoCalmFactor;
  const maxPitchRate = 0.84 * leoCalmFactor;

  // Natural prograde orbital cruise engages gently when orbiting freely and not auto-landing/slewing
  const freeProgradeAllowed =
    input.isPlanetaryOrbit &&
    !input.isAutoLanding &&
    !input.isHemisphereSlewing &&
    logVal >= 5.15 &&
    logVal <= 7.9;
  const idleCalmWeight = smoothstep01(450, 1800, input.idleLookMs);
  const gravityTurnProgradeBoost =
    input.isOrbitalAscent && logVal >= 4.75 && logVal <= 6.85
      ? 0.065 * smoothstep01(4.75, 5.55, logVal) * (1.0 - smoothstep01(6.35, 7.05, logVal))
      : 0;

  let targetYawVel = -steerX * maxYawRate;
  if (!manualSteering && freeProgradeAllowed) {
    targetYawVel = -(keplerDrift * (0.45 + 0.55 * idleCalmWeight) + gravityTurnProgradeBoost);
  } else if (gravityTurnProgradeBoost > 0 && !manualSteering) {
    targetYawVel = -gravityTurnProgradeBoost;
  }
  const targetPitchVel = steerZ * maxPitchRate;

  const yawDamp = manualSteering ? 4.6 : 2.3;
  const pitchDamp = manualSteering ? 5.0 : 3.1;
  state.yawVel = damp(state.yawVel, targetYawVel, yawDamp, safeDt);
  state.pitchVel = damp(state.pitchVel, targetPitchVel, pitchDamp, safeDt);

  if (!manualSteering && !freeProgradeAllowed && Math.abs(state.yawVel) < 1e-4) {
    state.yawVel = 0;
  }
  if (!manualSteering && Math.abs(state.pitchVel) < 1e-4) {
    state.pitchVel = 0;
  }

  // 3. Track physical orbital velocity & gravity-turn insertion spin-up
  const circularSpeedMps = input.isPlanetaryOrbit ? computeCircularOrbitalSpeedMps(logVal) : 0;
  const rho = computeAtmosphereDensity01(altM);

  if (altM >= REENTRY_KARMAN_ALT_M) {
    // In vacuum / planetary orbit: smoothly maintain Keplerian orbital speed
    const orbitSpinRate = input.isOrbitalAscent ? 2.4 : 1.6;
    state.orbitalSpeedMps = damp(state.orbitalSpeedMps, circularSpeedMps, orbitSpinRate, safeDt);
  } else if (vertSpeed > 25 || input.isOrbitalAscent) {
    // Ascending through upper atmosphere (gravity turn): smoothly spin up toward orbital speed
    // without triggering re-entry heat shield on ascent unless plunging back down
    const climbTarget = circularSpeedMps * smoothstep01(4.45, 5.25, logVal);
    state.orbitalSpeedMps = damp(state.orbitalSpeedMps, climbTarget, 1.8, safeDt);
  } else if (rho > 1e-4) {
    // Inside atmosphere during re-entry or low-orbit skim: apply real aerodynamic drag to orbital speed!
    // At 70 km (rho ~ 0.0063), bleed rate ~0.18/s -> slows gracefully through max-Q;
    // At 35 km (rho ~ 0.079), strong aerobraking rapidly decelerates saucer to calm subsonic flight!
    const dragBleedRate = rho * (12.0 + (state.orbitalSpeedMps / 1_400) * 6.5);
    state.orbitalSpeedMps *= Math.exp(-dragBleedRate * safeDt);
    if (state.orbitalSpeedMps < 15) state.orbitalSpeedMps = 0;
  }

  // 4. Supersonic Atmospheric Re-entry Convective Heating & Heat Resistance (Aerobraking)
  const descentSpeedMps = Math.max(0, -vertSpeed);
  const isReenteringOrSkimming =
    altM < REENTRY_KARMAN_ALT_M &&
    altM > REENTRY_TROPOPAUSE_ALT_M * 0.45 &&
    (descentSpeedMps > 45 || state.orbitalSpeedMps > 950);

  // Effective hypersonic airflow velocity across the saucer's ventral heat shield
  const effectiveAirSpeedMps =
    rho > 1e-5 ? Math.hypot(state.orbitalSpeedMps, descentSpeedMps * 1.15) : 0;
  const mach = effectiveAirSpeedMps / SPEED_OF_SOUND_ATMO_MPS;
  state.machNumber = rho > 1e-5 ? mach : 0;

  let targetHeat = 0;
  let dragIntensity = 0;
  if (isReenteringOrSkimming && rho > 1e-5 && mach > 2.2) {
    // Sutton-Graves inspired convective stagnation heating: q ~ sqrt(rho) * (v / vRef)^2.35
    // Calibrated so a 7.7 km/s LEO re-entry peaks smoothly at ~0.92..1.0 between 50 km and 82 km!
    const speedRatio = clamp((mach - 2.0) / 14.5, 0, 1.5);
    const descentBias = descentSpeedMps > 35 ? 1.0 : 0.45; // descending plunge heats harder than shallow graze
    const rawHeat = Math.sqrt(rho) * Math.pow(speedRatio, 1.9) * 8.6 * descentBias;
    targetHeat = clamp01(rawHeat);

    // Dynamic pressure / supersonic resistance: q_dyn ~ rho * v^2
    const rawDrag = rho * Math.pow(clamp(mach / 12.0, 0, 2.2), 1.8) * 14.0;
    dragIntensity = clamp01(rawDrag);
  }

  // Thermal mass integration: heats briskly on plunge, glows & cools gracefully after aerobraking
  const heatLambda = targetHeat > state.reentryHeat01 ? 3.8 : 1.75;
  state.reentryHeat01 = damp(state.reentryHeat01, targetHeat, heatLambda, safeDt);
  if (state.reentryHeat01 < 0.002 && targetHeat === 0) {
    state.reentryHeat01 = 0;
  }

  state.aerobrakeDrag01 = damp(state.aerobrakeDrag01, dragIntensity, 4.5, safeDt);
  if (state.aerobrakeDrag01 < 0.002 && dragIntensity === 0) {
    state.aerobrakeDrag01 = 0;
  }

  // Supersonic atmospheric resistance cushions rapid downward plunge during peak heating
  // (max ~58% descent cushioning so you tangibly feel the dense atmosphere catching the UFO without stalling)
  const resistanceFactor = 1.0 - 0.58 * clamp01(state.aerobrakeDrag01 * 0.72 + state.reentryHeat01 * 0.45);
  state.descentResistanceScale = clamp(resistanceFactor, 0.38, 1.0);

  // Subtle aerodynamic micro-buffet during peak heating (calm & zero in orbit and below clouds)
  state.buffet01 = clamp01(state.reentryHeat01 * 0.75 + state.aerobrakeDrag01 * 0.35);

  // 5. Smooth saucer banking roll & nose lead for peaceful cinematic piloting
  const desiredBankRoll = clamp(state.yawVel * 0.34, -0.42, 0.42);
  const desiredBankPitch = clamp(
    state.pitchVel * 0.28 + state.reentryHeat01 * 0.22 - (input.isOrbitalAscent ? 0.14 : 0),
    -0.36,
    0.38
  );
  state.bankRoll = damp(state.bankRoll, desiredBankRoll, 5.5, safeDt);
  state.bankPitch = damp(state.bankPitch, desiredBankPitch, 5.5, safeDt);

  // 6. Classify flight phase for clean telemetry & audio modulation
  if (logVal > 8.0) {
    state.phase = 'deep_space';
  } else if (state.reentryHeat01 >= 0.42) {
    state.phase = 'peak_heating';
  } else if (state.reentryHeat01 >= 0.1) {
    state.phase = descentSpeedMps > 40 ? 'entry_interface' : 'aerobraking';
  } else if (input.isOrbitalAscent && logVal >= 4.2 && logVal <= 6.5) {
    state.phase = 'gravity_turn';
  } else if (input.isPlanetaryOrbit && logVal >= 5.15) {
    state.phase = 'orbital_cruise';
  } else {
    state.phase = 'subsonic';
  }

  return state;
}
