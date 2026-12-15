/**
 * Pure zero-allocation orbital & solar-system backdrop math for Capytorio Space Platforms.
 *
 * Computes:
 * - Smooth crossfade weights between parked curved planetary limb, live 3D CapySol solar
 *   system ecliptic transit, Solar System Edge heliopause vista, and Booped Planet fractured limb.
 * - Live bowed interplanetary transfer trajectory position, analytical forward tangent, bow-aligned
 *   heading yaw (`-Z` forward / `+Z` aft thrusters), and real heliocentric Sun direction.
 * - Adaptive depth & framing for orbital limbs and the 3D CapySol solar ecliptic across zoom levels.
 */

import type { CapytorioSpaceLocationId } from '../capytorio/space/CapytorioSpaceContracts';

export type SpacePlatformLimbPhase = 'parked' | 'departing' | 'arriving' | 'none';

export interface SpacePlatformVisualWeights {
  originLimbWeight: number;
  destLimbWeight: number;
  activeLimbId: CapytorioSpaceLocationId | null;
  activeLimbWeight: number;
  activeLimbPhase: SpacePlatformLimbPhase;
  /** 0..1 visibility/prominence of the live 3D CapySol solar system ecliptic below the deck */
  solarEclipticWeight: number;
  /** 0..1 visibility of the fractured/booped glowing world limb */
  boopedLimbWeight: number;
  /** 0..1 icy Kuiper dust / outer-heliopause prominence */
  kuiperDustWeight: number;
  /** 0..1 subtle planetshine hemisphere bounce light strength */
  planetshineWeight: number;
}

export interface SpacePlatformSolarPose {
  shipX: number;
  shipZ: number;
  fwdX: number;
  fwdZ: number;
  routeDist: number;
  /** Y-axis rotation applied to the solar ecliptic so the ship's forward travel points along -Z */
  eclipticRotY: number;
  /** Normalized directional vector toward the CapySol Sun in platform-aligned world space */
  sunDirX: number;
  sunDirY: number;
  sunDirZ: number;
}

export interface SpacePlatformLimbPlacement {
  sphereRadius: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export interface SpacePlatformSolarPlacement {
  depthY: number;
  solarScale: number;
  posX: number;
  posZ: number;
}

export const SPACE_PLATFORM_TRANSFER_BOW_RATIO = 0.12;
export const SPACE_PLATFORM_SOLAR_ORRERY_GAMMA = 0.38;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function isPlanetaryLimbLocation(loc: CapytorioSpaceLocationId | null | undefined): boolean {
  return Boolean(loc && loc !== 'solar_system_edge');
}

export function createSpacePlatformVisualWeights(): SpacePlatformVisualWeights {
  return {
    originLimbWeight: 1,
    destLimbWeight: 0,
    activeLimbId: 'capys_world',
    activeLimbWeight: 1,
    activeLimbPhase: 'parked',
    solarEclipticWeight: 0,
    boopedLimbWeight: 0,
    kuiperDustWeight: 0,
    planetshineWeight: 1,
  };
}

export function createSpacePlatformSolarPose(): SpacePlatformSolarPose {
  return {
    shipX: 0,
    shipZ: 0,
    fwdX: 0,
    fwdZ: -1,
    routeDist: 1,
    eclipticRotY: 0,
    sunDirX: 0.45,
    sunDirY: 0.72,
    sunDirZ: 0.52,
  };
}

export function createSpacePlatformLimbPlacement(): SpacePlatformLimbPlacement {
  return {
    sphereRadius: 320,
    offsetX: 160,
    offsetY: -360,
    offsetZ: -160,
  };
}

export function createSpacePlatformSolarPlacement(): SpacePlatformSolarPlacement {
  return {
    depthY: 160,
    solarScale: 45,
    posX: 0,
    posZ: 0,
  };
}

/**
 * Computes zero-allocation crossfade weights for orbital limb, live 3D CapySol solar system,
 * Solar System Edge vista, and Booped Planet fractured limb.
 */
export function computeSpacePlatformVisualWeights(
  locationId: CapytorioSpaceLocationId,
  destinationId: CapytorioSpaceLocationId | null,
  inTransit: boolean,
  transitProgress01: number,
  altitudeRadius: number,
  out: SpacePlatformVisualWeights
): SpacePlatformVisualWeights {
  const safeAlt = Number.isFinite(altitudeRadius) ? Math.max(10, altitudeRadius) : 60;
  const p = Number.isFinite(transitProgress01) ? clamp01(transitProgress01) : 0;
  const zoomSolarReveal = smoothstep01(240, 850, safeAlt);

  if (!inTransit || !destinationId || destinationId === locationId) {
    if (locationId === 'solar_system_edge') {
      out.originLimbWeight = 0;
      out.destLimbWeight = 0;
      out.activeLimbId = null;
      out.activeLimbWeight = 0;
      out.activeLimbPhase = 'none';
      out.solarEclipticWeight = 1.0;
      out.boopedLimbWeight = 0;
      out.kuiperDustWeight = 1.0;
      out.planetshineWeight = 0;
      return out;
    }

    const isBooped = locationId === 'booped_planet';
    out.originLimbWeight = 1.0;
    out.destLimbWeight = 0;
    out.activeLimbId = locationId;
    out.activeLimbWeight = 1.0;
    out.activeLimbPhase = 'parked';
    out.solarEclipticWeight = isBooped ? zoomSolarReveal * 0.65 : zoomSolarReveal * 0.55;
    out.boopedLimbWeight = isBooped ? 1.0 : 0;
    out.kuiperDustWeight = isBooped ? 0.65 : locationId === 'penguin_world' ? 0.25 : 0;
    out.planetshineWeight = 1.0;
    return out;
  }

  // Active interplanetary or deep-space transit
  const originHasLimb = isPlanetaryLimbLocation(locationId);
  const destHasLimb = isPlanetaryLimbLocation(destinationId);

  const originLimb = originHasLimb ? 1.0 - smoothstep01(0.0, 0.18, p) : 0;
  const destLimb = destHasLimb ? smoothstep01(0.82, 1.0, p) : 0;

  let activeLimbId: CapytorioSpaceLocationId | null = null;
  let activeLimbWeight = 0;
  let activeLimbPhase: SpacePlatformLimbPhase = 'none';
  if (originLimb >= destLimb && originLimb > 0.005) {
    activeLimbId = locationId;
    activeLimbWeight = originLimb;
    activeLimbPhase = 'departing';
  } else if (destLimb > 0.005) {
    activeLimbId = destinationId;
    activeLimbWeight = destLimb;
    activeLimbPhase = 'arriving';
  }

  // Live 3D CapySol solar system is immediately visible underneath during departure,
  // reaches full prominence in mid-cruise, and gently yields on final orbital capture.
  const departSolar = smoothstep01(0.0, 0.14, p);
  const arriveSolar = 1.0 - smoothstep01(0.86, 1.0, p);
  const baseTransitSolar = Math.max(
    originHasLimb ? lerp(0.28, 1.0, departSolar) : 1.0,
    destHasLimb ? lerp(0.28, 1.0, arriveSolar) : 1.0
  );
  // During departure/arrival, use the narrower window so both ends ease cleanly
  const transitSolar =
    originHasLimb && destHasLimb
      ? lerp(0.26, 1.0, Math.min(departSolar, arriveSolar))
      : originHasLimb
        ? lerp(0.26, 1.0, departSolar)
        : destHasLimb
          ? lerp(0.26, 1.0, arriveSolar)
          : 1.0;
  const solarWeight = clamp01(Math.max(transitSolar, Math.min(baseTransitSolar, zoomSolarReveal * 0.75)));

  const isEdgeRoute =
    locationId === 'solar_system_edge' ||
    destinationId === 'solar_system_edge' ||
    locationId === 'booped_planet' ||
    destinationId === 'booped_planet';
  const kuiper =
    locationId === 'solar_system_edge'
      ? 1.0 - p * 0.45
      : destinationId === 'solar_system_edge'
        ? 0.25 + p * 0.75
        : isEdgeRoute
          ? 0.65
          : 0;

  out.originLimbWeight = originLimb;
  out.destLimbWeight = destLimb;
  out.activeLimbId = activeLimbId;
  out.activeLimbWeight = activeLimbWeight;
  out.activeLimbPhase = activeLimbPhase;
  out.solarEclipticWeight = solarWeight;
  out.boopedLimbWeight = activeLimbId === 'booped_planet' ? activeLimbWeight : 0;
  out.kuiperDustWeight = clamp01(kuiper);
  out.planetshineWeight = activeLimbWeight;
  return out;
}

/**
 * Evaluates a point `(x, z)` along the bowed interplanetary transfer arc between
 * `(ox, oz)` and `(dx, dz)` at normalized parameter `t` in `[0, 1]`.
 */
export function evaluateTransferArcPoint(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  t: number,
  out: { x: number; z: number }
): { x: number; z: number } {
  const ct = clamp01(t);
  const vx = dx - ox;
  const vz = dz - oz;
  const dist = Math.hypot(vx, vz) || 1;
  const perpX = -vz / dist;
  const perpZ = vx / dist;
  const bow = Math.sin(ct * Math.PI) * SPACE_PLATFORM_TRANSFER_BOW_RATIO * dist;
  out.x = ox + vx * ct + perpX * bow;
  out.z = oz + vz * ct + perpZ * bow;
  return out;
}

/**
 * Computes the Space Platform's live solar-system coordinates, bow-aligned ecliptic yaw
 * (`-Z` forward, `+Z` aft thrusters), and normalized CapySol Sun direction vector.
 */
export function evaluateSpacePlatformSolarPose(
  originX: number,
  originZ: number,
  destX: number,
  destZ: number,
  inTransit: boolean,
  transitProgress01: number,
  out: SpacePlatformSolarPose
): SpacePlatformSolarPose {
  const vx = destX - originX;
  const vz = destZ - originZ;
  const rawDist = Math.hypot(vx, vz);
  const dist = rawDist > 1e-4 ? rawDist : 1.0;

  let shipX = originX;
  let shipZ = originZ;
  let tx = -originZ;
  let tz = originX;

  if (inTransit && rawDist > 1e-4) {
    const t = clamp01(transitProgress01);
    const perpX = -vz / dist;
    const perpZ = vx / dist;
    const bow = Math.sin(t * Math.PI) * SPACE_PLATFORM_TRANSFER_BOW_RATIO * dist;
    shipX = originX + vx * t + perpX * bow;
    shipZ = originZ + vz * t + perpZ * bow;

    const bowDeriv = Math.cos(t * Math.PI) * Math.PI * SPACE_PLATFORM_TRANSFER_BOW_RATIO * dist;
    tx = vx + perpX * bowDeriv;
    tz = vz + perpZ * bowDeriv;
  } else {
    // Parked in orbit: align platform forward along prograde orbital tangent around the Sun
    const r = Math.hypot(originX, originZ);
    if (r > 1e-4) {
      tx = -originZ / r;
      tz = originX / r;
    } else {
      tx = 0;
      tz = -1;
    }
  }

  const tLen = Math.hypot(tx, tz) || 1;
  const fwdX = tx / tLen;
  const fwdZ = tz / tLen;

  // Three.js Y-rotation mapping (fwdX, 0, fwdZ) -> (0, 0, -1):
  // x' = x*cos(a) + z*sin(a) = 0, z' = -x*sin(a) + z*cos(a) = -1 => a = atan2(fwdX, -fwdZ)
  const rotY = Math.atan2(fwdX, -fwdZ);
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  // Sun sits at (0, 0) in solar space -> direction from ship to Sun is (-shipX, -shipZ)
  const toSunX = -shipX;
  const toSunZ = -shipZ;
  const rotSunX = toSunX * cosR + toSunZ * sinR;
  const rotSunZ = -toSunX * sinR + toSunZ * cosR;
  const horizLen = Math.hypot(rotSunX, rotSunZ);

  // Lift Sun elevation slightly above ecliptic (y ~ 0.62) so 3D factory machines & hull cast crisp shadows
  let sx = horizLen > 1e-4 ? (rotSunX / horizLen) * 0.78 : 0.45;
  let sy = 0.62;
  let sz = horizLen > 1e-4 ? (rotSunZ / horizLen) * 0.78 : 0.52;
  const sLen = Math.hypot(sx, sy, sz) || 1;
  sx /= sLen;
  sy /= sLen;
  sz /= sLen;

  out.shipX = shipX;
  out.shipZ = shipZ;
  out.fwdX = fwdX;
  out.fwdZ = fwdZ;
  out.routeDist = dist;
  out.eclipticRotY = rotY;
  out.sunDirX = sx;
  out.sunDirY = sy;
  out.sunDirZ = sz;
  return out;
}

/**
 * Computes world-space placement for the sweeping curved orbital planet limb beneath the platform.
 * Guarantees the planet top (including 1.02x Rayleigh atmosphere shell) stays strictly below `y = -18`
 * across all zoom altitudes so the factory deck, asteroids, and thruster plumes never intersect it.
 */
export function computeOrbitalLimbPlacement(
  altitudeRadius: number,
  limbWeight: number,
  phase: SpacePlatformLimbPhase,
  out: SpacePlatformLimbPlacement
): SpacePlatformLimbPlacement {
  const safeAlt = Number.isFinite(altitudeRadius) ? Math.max(12, altitudeRadius) : 60;
  const w = clamp01(limbWeight);
  const zoomReveal = smoothstep01(130, 920, safeAlt);

  // Base radius grows with zoom so at build zoom a sweeping limb frames the upper-right edge,
  // and zooming out reveals more of the full glowing planetary disc
  const baseRadius = Math.max(220, safeAlt * lerp(4.1, 2.25, zoomReveal));
  const transitScale = phase === 'parked' ? 1.0 : lerp(0.24, 1.0, w);
  const sphereRadius = baseRadius * transitScale;

  // Keep atmosphere shell (1.025 * sphereRadius) strictly below deck (y <= -24)
  const clearanceBelowDeck = Math.max(24, safeAlt * 0.34);
  const transitDrop = phase === 'parked' ? 0 : (1.0 - w) * safeAlt * 2.2;
  const offsetY = -(sphereRadius * 1.025 + clearanceBelowDeck + transitDrop);

  // Sweep diagonally behind the upper-right horizon (visible in both portrait mobile & widescreen desktop)
  let offsetX = sphereRadius * lerp(0.54, 0.30, zoomReveal);
  let offsetZ = -sphereRadius * lerp(0.58, 0.24, zoomReveal);

  if (phase === 'departing') {
    // Recede aft (+Z, behind firing thrusters) as ship accelerates away
    const recede = 1.0 - w;
    offsetZ += recede * Math.max(220, safeAlt * 3.8);
    offsetX *= lerp(1.0, 0.35, recede);
  } else if (phase === 'arriving') {
    // Emerge from ahead (-Z, in front of the bow) and swell into the sweeping orbital limb
    const approach = 1.0 - w;
    offsetZ -= approach * Math.max(200, safeAlt * 3.4);
    offsetX *= lerp(1.0, 0.45, approach);
  }

  out.sphereRadius = sphereRadius;
  out.offsetX = offsetX;
  out.offsetY = offsetY;
  out.offsetZ = offsetZ;
  return out;
}

/**
 * Computes adaptive depth, scale, and world position for the live 3D CapySol solar system ecliptic
 * rendered directly below the Space Platform during interplanetary transit (and Solar System Edge).
 */
export function computeSolarEclipticPlacement(
  altitudeRadius: number,
  camWx: number,
  camWz: number,
  pose: SpacePlatformSolarPose,
  isSolarEdgeParked: boolean,
  out: SpacePlatformSolarPlacement
): SpacePlatformSolarPlacement {
  const safeAlt = Number.isFinite(altitudeRadius) ? Math.max(12, altitudeRadius) : 60;
  const zoomWide = smoothstep01(140, 1200, safeAlt);

  // Place solar ecliptic cleanly beneath the deck & asteroids with adaptive depth
  const depthY = Math.max(125, safeAlt * lerp(2.2, 1.55, zoomWide));

  // Scale solar units so at build zoom the active route leg & nearby planets glide visibly under the hull,
  // and zooming further out reveals the full CapySol system & concentric orbits
  const effectiveDist = isSolarEdgeParked
    ? Math.max(8.0, Math.hypot(pose.shipX, pose.shipZ))
    : Math.max(0.85, Math.min(18.0, pose.routeDist));
  const targetSpan = Math.max(230, Math.min(2400, safeAlt * lerp(3.45, 1.65, zoomWide)));
  const rawScale = targetSpan / effectiveDist;
  const solarScale = Math.max(18, Math.min(220, rawScale));

  const cosR = Math.cos(pose.eclipticRotY);
  const sinR = Math.sin(pose.eclipticRotY);
  const rx = (pose.shipX * cosR + pose.shipZ * sinR) * solarScale;
  const rz = (-pose.shipX * sinR + pose.shipZ * cosR) * solarScale;

  // At Solar System Edge, bias slightly aft (+Z) so the distant CapySol system gleams behind the ship
  const edgeBiasZ = isSolarEdgeParked ? depthY * 0.28 : 0;

  out.depthY = depthY;
  out.solarScale = solarScale;
  out.posX = camWx - rx;
  out.posZ = camWz - rz + edgeBiasZ;
  return out;
}

/**
 * Computes directional solar light intensity (in Three.js DirectionalLight units) from orbital solar %,
 * keeping outer-system factories crisp & legible while making inner-system Lava World feel blazingly bright.
 */
export function computeSpacePlatformSunLightIntensity(solarPowerPct: number): number {
  const safePct = Number.isFinite(solarPowerPct) ? Math.max(1, Math.min(1000, solarPowerPct)) : 300;
  // Log curve across 1%..600%: ~1.35 at 1-60% (Penguin/Edge), ~2.05 at 300% (Capys), ~2.55 at 600% (Lava)
  const norm = clamp01(Math.log10(Math.max(10, safePct) / 10) / Math.log10(60));
  return lerp(1.38, 2.55, norm);
}
