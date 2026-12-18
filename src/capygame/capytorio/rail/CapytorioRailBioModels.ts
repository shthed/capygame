/**
 * Living Bio-World multi-material static BufferGeometry builders for Capytorio Rolling Stock:
 * - Giant Caterpillar / Sled-Dog Express Locomotive (`buildBioLocomotiveGeometries`)
 * - Woven Timber & Acorn-Hull Bio Cargo Wagon (`buildBioCargoWagonGeometries`)
 * - Translucent Honeypot-Ant Fluid Wagon (`buildBioFluidWagonGeometries`)
 *
 * Strictly isolated inside `src/capygame/capytorio/rail/` (`feature-capytorio-rails`)
 * so zero cross-chunk imports leak into `feature-capytorio-3d` or `feature-capytorio-bio-3d`.
 * Local coordinate convention matches `CapytorioRailVehicleModels.ts`:
 * `y = 0` sits on top of rails, `-Z` is strictly forward, `~4.0 m x 14.2 m` (`2x6`) footprint.
 */

import * as THREE from 'three';
import {
  mergeStaticParts,
  pushRailwayBogies,
  type CapytronGeometrySet,
  type CarGeometrySet,
  type CargoWagonGeometrySet,
  type FluidWagonGeometrySet,
  type LocomotiveGeometrySet,
  type StaticGeoPart,
  type TankGeometrySet,
  type TrainStopGeometrySet,
} from './CapytorioRailVehicleModels';

function box(
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): StaticGeoPart {
  return { geo: new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz };
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  segs: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): StaticGeoPart {
  return { geo: new THREE.CylinderGeometry(rt, rb, h, segs), x, y, z, rx, ry, rz };
}

function sph(
  r: number,
  ws: number,
  hs: number,
  x = 0,
  y = 0,
  z = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0
): StaticGeoPart {
  return { geo: new THREE.SphereGeometry(r, ws, hs), x, y, z, sx, sy, sz, rx, ry, rz };
}

function pushBioTimberBogies(
  parts: StaticGeoPart[],
  wheelZOffsets: readonly number[]
): void {
  // Curved oak sled-runners framing the railway wheelsets cleanly above rail top
  parts.push(box(0.28, 0.28, 13.0, -1.26, 0.56, 0));
  parts.push(box(0.28, 0.28, 13.0, 1.26, 0.56, 0));
  parts.push(box(2.5, 0.24, 0.52, 0, 0.62, -4.5));
  parts.push(box(2.5, 0.24, 0.52, 0, 0.62, 0));
  parts.push(box(2.5, 0.24, 0.52, 0, 0.62, 4.5));

  // Wooden spoked railway wheelsets sitting cleanly on the +-0.85m gauge (`y = 0`)
  for (let i = 0; i < wheelZOffsets.length; i++) {
    const wz = wheelZOffsets[i];
    parts.push(cyl(0.12, 0.12, 2.32, 8, 0, 0.42, wz, 0, 0, Math.PI * 0.5));
    parts.push(cyl(0.42, 0.42, 0.24, 12, -0.88, 0.42, wz, 0, 0, Math.PI * 0.5));
    parts.push(cyl(0.42, 0.42, 0.24, 12, 0.88, 0.42, wz, 0, 0, Math.PI * 0.5));
  }
}

/**
 * Giant Caterpillar / Sled-Dog Express Locomotive (`2x6`, ~4.0m x 14.2m, `-Z` forward):
 * plump segmented sled-dog / giant caterpillar body, expressive snout, floppy ears & antennae,
 * oak timber sled-runners & bogies, brass collar/bell harness trim, cozy arched timber cab glass,
 * and glowing firefly headlamp eyes.
 */
export function buildBioLocomotiveGeometries(): LocomotiveGeometrySet {
  const bodyParts: StaticGeoPart[] = [
    // Expressive rounded head prow at -Z with cheerful snout & cheeks
    sph(1.48, 14, 10, 0, 1.98, -4.65, 1.08, 0.96, 1.15),
    sph(0.92, 12, 8, 0, 1.56, -5.92, 1.05, 0.72, 1.02),
    // Soft floppy ears / dorsal head crest flanking the cab
    sph(0.62, 10, 8, -1.42, 2.15, -4.25, 0.48, 1.22, 0.88, 0.15, 0, 0.35),
    sph(0.62, 10, 8, 1.42, 2.15, -4.25, 0.48, 1.22, 0.88, 0.15, 0, -0.35),
    // 4 plump segmented caterpillar / sled-dog body segments running toward +Z
    sph(1.62, 14, 10, 0, 1.88, -2.15, 1.08, 0.94, 1.08),
    sph(1.7, 14, 10, 0, 1.96, 0.45, 1.1, 0.98, 1.1),
    sph(1.72, 14, 10, 0, 2.08, 3.15, 1.12, 1.06, 1.14),
    sph(1.48, 12, 10, 0, 1.88, 5.45, 1.04, 0.92, 1.04),
    // Perky wagging tail tuft at +Z
    sph(0.56, 10, 8, 0, 2.55, 6.72, 0.72, 1.18, 0.82, -0.55, 0, 0),
  ];

  const darkParts: StaticGeoPart[] = [
    // Oak sled undercarriage deck, prow plow-runner & couplers
    box(3.56, 0.34, 13.4, 0, 0.72, 0),
    box(3.2, 0.44, 0.46, 0, 0.66, -6.92),
    box(3.2, 0.44, 0.46, 0, 0.66, 6.92),
    box(0.54, 0.32, 0.72, 0, 0.56, -7.26),
    box(0.54, 0.32, 0.72, 0, 0.56, 7.26),
    // Cute dark wet button nose on the snout (-Z)
    sph(0.38, 10, 8, 0, 1.72, -6.72, 1.15, 0.85, 0.82),
    // Twin forward curved antennae stalks
    cyl(0.09, 0.13, 1.15, 8, -0.68, 3.28, -5.05, -0.35, 0, 0.25),
    cyl(0.09, 0.13, 1.15, 8, 0.68, 3.28, -5.05, -0.35, 0, -0.25),
    // Cozy timber canopy roof arch raised cleanly above rear engineer saddle segment
    box(3.32, 0.24, 3.45, 0, 4.02, 3.25),
    box(2.72, 0.16, 3.05, 0, 4.2, 3.25),
    cyl(0.15, 0.18, 1.92, 8, -1.42, 3.04, 1.85),
    cyl(0.15, 0.18, 1.92, 8, 1.42, 3.04, 1.85),
    cyl(0.15, 0.18, 1.92, 8, -1.42, 3.04, 4.65),
    cyl(0.15, 0.18, 1.92, 8, 1.42, 3.04, 4.65),
    // Tucked caterpillar / sled-dog paw pads flanking the sled frame
    sph(0.42, 8, 6, -1.58, 0.82, -3.55, 0.9, 0.68, 1.2),
    sph(0.42, 8, 6, 1.58, 0.82, -3.55, 0.9, 0.68, 1.2),
    sph(0.42, 8, 6, -1.58, 0.82, -0.75, 0.9, 0.68, 1.2),
    sph(0.42, 8, 6, 1.58, 0.82, -0.75, 0.9, 0.68, 1.2),
    sph(0.42, 8, 6, -1.58, 0.82, 2.15, 0.9, 0.68, 1.2),
    sph(0.42, 8, 6, 1.58, 0.82, 2.15, 0.9, 0.68, 1.2),
  ];
  pushBioTimberBogies(darkParts, [-5.35, -4.15, -2.95, 2.95, 4.15, 5.35]);

  const trimParts: StaticGeoPart[] = [
    // Brass collar ring behind head + crown train bell mounted atop collar + twin side harness bells
    { geo: new THREE.TorusGeometry(1.58, 0.14, 7, 16), x: 0, y: 1.92, z: -3.35 },
    cyl(0.07, 0.09, 0.32, 8, 0, 3.58, -3.35),
    cyl(0.16, 0.3, 0.38, 10, 0, 3.82, -3.35),
    sph(0.24, 8, 8, -1.68, 1.82, -3.35),
    sph(0.24, 8, 8, 1.68, 1.82, -3.35),
    // Golden harness straps banding each caterpillar segment
    { geo: new THREE.TorusGeometry(1.66, 0.11, 7, 16), x: 0, y: 1.92, z: -0.85 },
    { geo: new THREE.TorusGeometry(1.72, 0.11, 7, 16), x: 0, y: 2.02, z: 1.75 },
    { geo: new THREE.TorusGeometry(1.58, 0.11, 7, 16), x: 0, y: 1.95, z: 4.55 },
    // Brass side sled harness rails
    box(0.12, 0.12, 10.6, -1.78, 1.52, -0.4),
    box(0.12, 0.12, 10.6, 1.78, 1.52, -0.4),
  ];

  const glassParts: StaticGeoPart[] = [
    // Cozy wrap-around canopy windshield panels on the raised saddle cabin
    box(2.45, 0.72, 0.14, 0, 3.48, 1.78),
    box(0.14, 0.72, 2.45, -1.52, 3.48, 3.25),
    box(0.14, 0.72, 2.45, 1.52, 3.48, 3.25),
    box(2.35, 0.66, 0.14, 0, 3.48, 4.72),
  ];

  const glowParts: StaticGeoPart[] = [
    // Glowing firefly headlamp eyes + glowing antennae lantern tips!
    sph(0.34, 10, 8, -0.78, 2.28, -5.78),
    sph(0.34, 10, 8, 0.78, 2.28, -5.78),
    sph(0.24, 8, 8, -0.86, 3.82, -5.32),
    sph(0.24, 8, 8, 0.86, 3.82, -5.32),
  ];

  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    trim: mergeStaticParts(trimParts),
    glass: mergeStaticParts(glassParts),
    glow: mergeStaticParts(glowParts),
  };
}

/**
 * Woven Timber & Acorn-Hull Bio Cargo Wagon (`2x6`, ~4.0m x 14.2m):
 * warm woven-wicker / acorn-hull freight car cradled on wooden bogies & oak ribs,
 * topped with golden rope harness straps and 3 rounded wooden cargo lids.
 */
export function buildBioCargoWagonGeometries(): CargoWagonGeometrySet {
  const bodyParts: StaticGeoPart[] = [
    // 3 plump woven acorn-basket cargo hulls joined seamlessly along Z
    sph(1.72, 14, 10, 0, 1.76, -4.0, 1.05, 0.78, 1.42),
    sph(1.76, 14, 10, 0, 1.78, 0, 1.06, 0.8, 1.44),
    sph(1.72, 14, 10, 0, 1.76, 4.0, 1.05, 0.78, 1.42),
    // Continuous woven side plank walls
    box(3.38, 1.28, 12.2, 0, 1.56, 0),
  ];

  const darkParts: StaticGeoPart[] = [
    // Oak flatbed carriage, end beams & couplers
    box(3.66, 0.34, 13.4, 0, 0.68, 0),
    box(3.48, 0.42, 0.42, 0, 0.66, -6.85),
    box(3.48, 0.42, 0.42, 0, 0.66, 6.85),
    box(0.52, 0.32, 0.68, 0, 0.56, -7.18),
    box(0.52, 0.32, 0.68, 0, 0.56, 7.18),
    // 6 carved oak timber side staves framing the woven basket hull
    box(3.64, 1.54, 0.28, 0, 1.58, -5.6),
    box(3.64, 1.54, 0.28, 0, 1.58, -3.4),
    box(3.64, 1.54, 0.28, 0, 1.58, -1.15),
    box(3.64, 1.54, 0.28, 0, 1.58, 1.15),
    box(3.64, 1.54, 0.28, 0, 1.58, 3.4),
    box(3.64, 1.54, 0.28, 0, 1.58, 5.6),
  ];
  pushBioTimberBogies(darkParts, [-4.85, -3.45, 3.45, 4.85]);

  const trimParts: StaticGeoPart[] = [
    // Golden woven domed cargo hatch crowns seated cleanly atop each acorn hull
    cyl(0.84, 1.04, 0.24, 12, 0, 3.08, -4.0),
    cyl(0.84, 1.04, 0.24, 12, 0, 3.16, 0),
    cyl(0.84, 1.04, 0.24, 12, 0, 3.08, 4.0),
    sph(0.24, 8, 6, 0, 3.24, -4.0),
    sph(0.24, 8, 6, 0, 3.32, 0),
    sph(0.24, 8, 6, 0, 3.24, 4.0),
    // Golden woven side rails
    box(3.68, 0.16, 12.6, 0, 1.16, 0),
    box(3.68, 0.16, 12.6, 0, 2.18, 0),
  ];

  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    trim: mergeStaticParts(trimParts),
  };
}

/**
 * Translucent Honeypot-Ant Fluid Wagon (`2x6`, ~4.0m x 14.2m):
 * warm dark-chitin ant head & thorax + 6 tucked legs on a wooden sled carriage,
 * carrying 3 plump oversized translucent honeypot-ant abdomen bulbs (`tanks`)
 * tinted live by `car.fluidId` via `fluidTankInstanced.setColorAt`.
 */
export function buildBioFluidWagonGeometries(): FluidWagonGeometrySet {
  const frameParts: StaticGeoPart[] = [
    // Wooden sled carriage deck & couplers
    box(3.58, 0.34, 13.4, 0, 0.68, 0),
    box(3.48, 0.42, 0.42, 0, 0.66, -6.85),
    box(3.48, 0.42, 0.42, 0, 0.66, 6.85),
    box(0.52, 0.32, 0.68, 0, 0.56, -7.18),
    box(0.52, 0.32, 0.68, 0, 0.56, 7.18),
    // Cute chitin Honeypot-Ant head & thorax tucked at the front (-Z)
    sph(0.76, 10, 8, 0, 1.48, -6.12, 1.08, 0.88, 1.05),
    sph(0.62, 10, 8, 0, 1.36, -5.05, 0.92, 0.82, 1.15),
    // Bent ant antennae
    cyl(0.06, 0.08, 0.88, 6, -0.45, 2.02, -6.55, -0.55, 0, 0.35),
    cyl(0.06, 0.08, 0.88, 6, 0.45, 2.02, -6.55, -0.55, 0, -0.35),
    // 6 tucked chitin ant legs bracing the 3 translucent honeypot abdomen cradles along both sides
    forLeg(-1.58, -4.15),
    forLeg(1.58, -4.15),
    forLeg(-1.66, 0),
    forLeg(1.66, 0),
    forLeg(-1.58, 4.15),
    forLeg(1.58, 4.15),
    // Saddle cradles supporting each honeypot bulb
    box(2.55, 0.48, 0.45, 0, 1.02, -4.15),
    box(2.55, 0.48, 0.45, 0, 1.02, 0),
    box(2.55, 0.48, 0.45, 0, 1.02, 4.15),
  ];
  pushBioTimberBogies(frameParts, [-4.85, -3.45, 3.45, 4.85]);

  const tankParts: StaticGeoPart[] = [];
  const trimParts: StaticGeoPart[] = [
    // Slender vine nectar-bridge connecting the 3 honeypot-ant abdomens overhead
    cyl(0.15, 0.15, 8.8, 8, 0, 3.36, 0.15, Math.PI * 0.5, 0, 0),
    // Side golden nectar guard rails
    box(0.11, 0.11, 12.2, -1.76, 1.44, 0),
    box(0.11, 0.11, 12.2, 1.76, 1.44, 0),
  ];

  // 3 plump translucent Honeypot-Ant abdomen bulbs (tinted live by carried fluid!)
  const bulbs: Array<[number, number]> = [
    [-3.65, 1.48],
    [0.25, 1.62],
    [4.25, 1.54],
  ];
  for (let i = 0; i < bulbs.length; i++) {
    const [bz, rad] = bulbs[i];
    tankParts.push(sph(rad, 16, 12, 0, 2.08, bz, 1.06, 0.94, 1.24));
    // Translucent honeypot abdomen chitin tergite bands & top nectar-dew valve crown
    trimParts.push({
      geo: new THREE.TorusGeometry(rad * 0.98, 0.09, 6, 16),
      x: 0,
      y: 2.08,
      z: bz - 0.65,
      sx: 1.05,
      sy: 0.94,
    });
    trimParts.push({
      geo: new THREE.TorusGeometry(rad * 0.98, 0.09, 6, 16),
      x: 0,
      y: 2.08,
      z: bz + 0.65,
      sx: 1.05,
      sy: 0.94,
    });
    trimParts.push(cyl(0.38, 0.48, 0.28, 10, 0, 3.42, bz));
  }

  return {
    frame: mergeStaticParts(frameParts),
    tanks: mergeStaticParts(tankParts),
    trim: mergeStaticParts(trimParts),
  };
}

function forLeg(x: number, z: number): StaticGeoPart {
  return cyl(0.12, 0.16, 1.45, 7, x, 1.22, z, 0, 0, x < 0 ? 0.55 : -0.55);
}

/**
 * Timber-Tie Mossy Meadow Track (`rail` sleepers): 3 warm weathered cedar sleepers
 * matching canonical spacing (`[-0.82, 0, +0.82]`) and low height (`y <= 0.055`)
 * so the burnished-bronze rail bars sit crisply atop the ties without clipping.
 */
export function buildBioMultiSleeperGeometry(): THREE.BufferGeometry {
  const parts: StaticGeoPart[] = [];
  const offsets = [-0.82, 0, 0.82];
  for (let i = 0; i < offsets.length; i++) {
    const z = offsets[i];
    // Rounded organic cedar log tie matching classic 2.18m width & low rail clearance
    parts.push(cyl(0.052, 0.06, 2.18, 7, 0, -0.005, z, 0, 0, Math.PI * 0.5));
    // Carved tie-end timber collars (no brown spheres masquerading as green moss)
    parts.push(cyl(0.064, 0.064, 0.14, 7, -0.98, -0.004, z, 0, 0, Math.PI * 0.5));
    parts.push(cyl(0.064, 0.064, 0.14, 7, 0.98, -0.004, z, 0, 0, Math.PI * 0.5));
  }
  return mergeStaticParts(parts);
}

/**
 * Timber Trestle Viaduct Ramp (`rail_ramp`, `4x16`): carved oak ramp deck with raised
 * side timber curbs and cross-tie beams matching exact canonical ramp bounds.
 */
export function buildBioRailRampGeometry(
  rampLength: number,
  elevatedHeight = 3.8
): THREE.BufferGeometry {
  const len = rampLength;
  const parts: StaticGeoPart[] = [
    box(4.55, 0.44, len, 0, -0.02, 0),
    // Carved side oak guard-curbs
    box(0.36, 0.72, len, -2.28, 0.08, 0),
    box(0.36, 0.72, len, 2.28, 0.08, 0),
    // Twin continuous wooden-capped timber guide rails embedded atop the ramp deck (canonical ±0.88m gauge)
    box(0.20, 0.18, len, -0.88, 0.28, 0),
    box(0.20, 0.18, len, 0.88, 0.28, 0),
  ];
  // Embedded oak sleepers spaced evenly along the sloped deck
  const sleeperCount = Math.max(8, Math.round(len / 2.2));
  for (let i = 0; i < sleeperCount; i++) {
    const t = (i + 0.5) / sleeperCount - 0.5;
    parts.push(box(3.75, 0.12, 0.46, 0, 0.21, t * (len - 0.6)));
  }
  // Stepped vertical timber trestle support bents descending underneath the sloped ramp deck
  const pitchAngle = Math.atan2(elevatedHeight, len);
  const cosP = Math.cos(pitchAngle);
  const sinP = Math.sin(pitchAngle);
  for (let bi = 0; bi < 4; bi++) {
    const frac = 0.22 + bi * 0.21; // from lower end toward elevated top
    const zLocal = (0.5 - frac) * len;
    const verticalDrop = elevatedHeight * frac - 0.18;
    if (verticalDrop < 0.45) continue;
    // Transverse trestle cap beam beneath deck
    parts.push(box(4.92, 0.30, 0.56, 0, -0.26, zLocal));
    // Twin vertical oak trestle legs compensated for ramp pitch so legs stand plumb to ground
    const legLen = verticalDrop;
    const legCenterY = -0.26 - legLen * 0.5 * cosP;
    const legCenterZ = zLocal + legLen * 0.5 * sinP;
    for (const sx of [-1.72, 1.72]) {
      parts.push(cyl(0.24, 0.30, legLen, 7, sx, legCenterY, legCenterZ, -pitchAngle, 0, 0));
    }
    // Cross-brace timber tie between the twin trestle legs
    if (legLen > 1.35) {
      parts.push(box(3.52, 0.20, 0.22, 0, legCenterY, legCenterZ, -pitchAngle, 0, 0));
    }
  }
  return mergeStaticParts(parts);
}

/**
 * Root-Arch Viaduct Pillar (`rail_support`, `3x3`): fluted ancient-oak trunk pier with
 * 4 splayed root buttresses at the base and wide arched timber corbel capital on top.
 */
export function buildBioRailSupportGeometry(elevatedHeight: number): THREE.BufferGeometry {
  const h = elevatedHeight;
  const halfH = h * 0.5;
  const parts: StaticGeoPart[] = [
    // Fluted main oak trunk pillar spanning [-halfH, +halfH]
    cyl(1.05, 1.38, h, 9, 0, 0, 0),
    // Top timber corbel cap cradling the elevated track deck
    box(4.15, 0.58, 2.65, 0, halfH - 0.29, 0),
  ];
  // 4 Splayed root buttresses (wide feet splayed out at ground, tapering inward into trunk)
  // + 4 upper arch braces (flaring outward from trunk to cradle the corbel cap)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    parts.push(
      cyl(0.34, 0.62, 2.15, 7, cosA * 1.38, -halfH + 0.96, sinA * 1.38, -sinA * 0.45, 0, cosA * 0.45)
    );
    parts.push(
      cyl(0.28, 0.34, 1.85, 7, cosA * 1.18, halfH - 1.15, sinA * 1.18, sinA * 0.5, 0, -cosA * 0.5)
    );
  }
  return mergeStaticParts(parts);
}

/**
 * Wooden Meadow Whistle-Stop Station (`train_stop`): carved oak shelter signpost
 * with non-emissive wooden signboard & bell on the frame and a warm glowing firefly lantern beacon.
 */
export function buildBioTrainStopGeometries(): TrainStopGeometrySet {
  const frameParts: StaticGeoPart[] = [
    // Grounded timber plinth
    cyl(1.05, 1.25, 0.34, 8, 0, 0.17, 0),
    // Carved oak station mast
    cyl(0.24, 0.34, 4.15, 8, 0, 2.18, 0),
    // Side cantilevered branch arm
    cyl(0.14, 0.18, 1.65, 7, 0.68, 3.85, 0, 0, 0, Math.PI * 0.5),
    // Cozy pitched timber mini shelter roof over the whistle-stop sign
    box(1.35, 0.22, 1.15, -0.35, 4.65, 0, 0, 0, 0.38),
    box(1.35, 0.22, 1.15, 0.58, 4.65, 0, 0, 0, -0.38),
    // Carved wooden whistle-stop signboard & hanging bell (non-emissive!)
    box(1.78, 0.66, 0.32, 0.12, 4.12, 0),
    cyl(0.12, 0.28, 0.32, 8, 0.78, 3.56, 0),
  ];
  const beaconParts: StaticGeoPart[] = [
    // Warm glowing firefly lantern globe only (eliminates blinding neon signboard bleed)
    sph(0.38, 10, 8, 1.32, 3.45, 0, 0.92, 1.14, 0.92),
    sph(0.16, 8, 6, 0.12, 4.86, 0),
  ];
  return {
    beacon: mergeStaticParts(beaconParts),
    frame: mergeStaticParts(frameParts),
  };
}

/**
 * Firefly Traffic Toadstool stalk (`rail_signal` stem, centered at y=0, height 1.5m).
 */
export function buildBioSignalStemGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    cyl(0.16, 0.28, 1.48, 8, 0, 0, 0),
    // Cute toadstool veil collar ring below the glowing cap
    { geo: new THREE.TorusGeometry(0.24, 0.06, 6, 10), x: 0, y: 0.44, z: 0, rx: Math.PI * 0.5 },
    // Soft ground flare bulb at base of stalk
    sph(0.32, 8, 6, 0, -0.62, 0, 1.15, 0.65, 1.15),
  ]);
}

/**
 * Firefly Traffic Toadstool glowing cap (`rail_signal` lamp, tinted by live signal color!).
 */
export function buildBioSignalCapGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    {
      geo: new THREE.SphereGeometry(0.54, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
      x: 0,
      y: -0.08,
      z: 0,
      sx: 1.05,
      sy: 0.85,
      sz: 1.05,
    },
    // Glowing gill under-disc so red/yellow/green/blue signal state shines from every angle
    cyl(0.48, 0.22, 0.12, 10, 0, -0.08, 0),
  ]);
}

/**
 * Staggered Twin-Cap Firefly Chain-Signal Toadstool stalk (`rail_chain_signal` stem):
 * taller main stalk paired with a leaning secondary sprout so chain signals are unmistakable
 * from single-cap `rail_signal` posts at medium and far zoom.
 */
export function buildBioChainSignalStemGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    cyl(0.16, 0.27, 1.72, 8, -0.18, 0.12, 0),
    { geo: new THREE.TorusGeometry(0.24, 0.06, 6, 10), x: -0.18, y: 0.64, z: 0, rx: Math.PI * 0.5 },
    cyl(0.12, 0.2, 1.12, 8, 0.34, -0.16, 0.14, 0, 0, -0.22),
    sph(0.42, 8, 6, 0.06, -0.62, 0.04, 1.32, 0.62, 1.05),
  ]);
}

/**
 * Staggered Twin-Cap Firefly Chain-Signal glowing caps (`rail_chain_signal` lamp).
 */
export function buildBioChainSignalCapGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    {
      geo: new THREE.SphereGeometry(0.52, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
      x: -0.18,
      y: 0.12,
      z: 0,
      sx: 1.04,
      sy: 0.86,
      sz: 1.04,
    },
    cyl(0.46, 0.2, 0.11, 10, -0.18, 0.12, 0),
    {
      geo: new THREE.SphereGeometry(0.4, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.6),
      x: 0.44,
      y: -0.44,
      z: 0.14,
      sx: 1.02,
      sy: 0.82,
      sz: 1.02,
    },
    cyl(0.35, 0.16, 0.09, 8, 0.44, -0.44, 0.14),
  ]);
}

/**
 * Classic heavy steel Rail Artillery Wagon (`artillery_wagon`, `2x6`, `-Z` forward).
 */
export function buildClassicArtilleryWagonGeometries(): CargoWagonGeometrySet {
  // Flatbed chassis deck & red armored side skirting (turret slews independently above turntable!)
  const bodyParts: StaticGeoPart[] = [
    box(3.38, 0.34, 12.6, 0, 1.06, 0),
    cyl(1.42, 1.56, 0.24, 14, 0, 1.32, 0.25),
  ];
  const darkParts: StaticGeoPart[] = [
    box(3.72, 0.42, 13.4, 0, 0.72, 0),
    box(3.48, 0.44, 0.42, 0, 0.68, -6.85),
    box(3.48, 0.44, 0.42, 0, 0.68, 6.85),
  ];
  pushRailwayBogies(darkParts, [-5.1, -3.7, 3.7, 5.1]);
  const trimParts: StaticGeoPart[] = [
    box(0.16, 0.18, 12.6, -1.82, 1.05, 0),
    box(0.16, 0.18, 12.6, 1.82, 1.05, 0),
    // 4 deployable corner hydraulic stabilizer outriggers
    box(0.42, 0.72, 0.72, -1.92, 0.42, -4.45),
    box(0.42, 0.72, 0.72, 1.92, 0.42, -4.45),
    box(0.42, 0.72, 0.72, -1.92, 0.42, 4.45),
    box(0.42, 0.72, 0.72, 1.92, 0.42, 4.45),
  ];
  // Slewing crimson breech turret + elevated long steel railway cannon (pivots cleanly at (0, 1.42, 0.25))
  const turretBodyParts: StaticGeoPart[] = [
    box(3.15, 1.48, 5.0, 0, 0.72, 0.95),
    box(2.55, 1.02, 2.25, 0, 0.56, -2.45),
  ];
  const turretDarkParts: StaticGeoPart[] = [
    cyl(0.48, 0.36, 7.6, 12, 0, 1.46, -3.48, Math.PI * 0.5 + 0.18, 0, 0),
    cyl(0.56, 0.56, 0.95, 12, 0, 2.11, -7.08, Math.PI * 0.5 + 0.18, 0, 0),
    cyl(0.5, 0.52, 0.25, 10, -0.75, 1.56, 1.55),
    cyl(0.18, 0.18, 2.4, 8, -0.58, 1.06, -1.98, Math.PI * 0.5 + 0.18, 0, 0),
    cyl(0.18, 0.18, 2.4, 8, 0.58, 1.06, -1.98, Math.PI * 0.5 + 0.18, 0, 0),
  ];
  const turretTrimParts: StaticGeoPart[] = [
    cyl(0.52, 0.52, 0.35, 10, 0, 0.96, -0.68, Math.PI * 0.5 + 0.18, 0, 0),
  ];
  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    trim: mergeStaticParts(trimParts),
    turretBody: mergeStaticParts(turretBodyParts),
    turretDark: mergeStaticParts(turretDarkParts),
    turretTrim: mergeStaticParts(turretTrimParts),
  };
}

/**
 * Bio Acorn-Mortar Rail Flatcar (`artillery_wagon`, `2x6`, `-Z` forward):
 * woven timber flatcar with carved ironwood breech cradle (`turretDark`), elevated green
 * reinforced-bamboo long-range mortar barrel (`turretBody`), golden giant-acorn shells +
 * brass collar bands & twin side rails (`trim`/`turretTrim`).
 */
export function buildBioArtilleryWagonGeometries(): CargoWagonGeometrySet {
  const bodyParts: StaticGeoPart[] = [
    // Woven bamboo flatbed rim & turntable ring
    cyl(1.42, 1.56, 0.24, 14, 0, 1.04, 0.25),
    box(3.32, 0.2, 12.2, 0, 0.94, 0),
  ];
  const darkParts: StaticGeoPart[] = [
    // Oak flatbed carriage, end beams & couplers
    box(3.68, 0.36, 13.4, 0, 0.68, 0),
    box(3.48, 0.42, 0.42, 0, 0.66, -6.85),
    box(3.48, 0.42, 0.42, 0, 0.66, 6.85),
    box(0.52, 0.32, 0.68, 0, 0.56, -7.18),
    box(0.52, 0.32, 0.68, 0, 0.56, 7.18),
    // Textured dark acorn caps on the rear ammo shells
    sph(0.94, 10, 7, -0.82, 1.82, 4.92, 0.96, 0.96, 0.65),
    sph(0.94, 10, 7, 0.82, 1.82, 4.92, 0.96, 0.96, 0.65),
  ];
  pushBioTimberBogies(darkParts, [-5.1, -3.7, 3.7, 5.1]);
  const trimParts: StaticGeoPart[] = [
    // Warm golden-amber giant acorn ammo bodies racked at rear (+Z)
    sph(0.88, 10, 8, -0.82, 1.82, 4.45, 0.92, 0.92, 1.25),
    sph(0.88, 10, 8, 0.82, 1.82, 4.45, 0.92, 0.92, 1.25),
    // Split left & right brass carriage side rails
    box(0.16, 0.16, 12.6, -1.78, 1.05, 0),
    box(0.16, 0.16, 12.6, 1.78, 1.05, 0),
  ];
  // Slewing Bio bamboo mortar cannon & ironwood breech cradle (pivots at (0, 1.15, 0.25))
  const turretBodyParts: StaticGeoPart[] = [
    cyl(0.62, 0.44, 6.85, 12, 0, 1.8, -3.2, Math.PI * 0.5 + 0.24, 0, 0),
    cyl(0.68, 0.68, 0.28, 12, 0, 1.53, -2.1, Math.PI * 0.5 + 0.24, 0, 0),
    cyl(0.58, 0.58, 0.28, 12, 0, 2.04, -4.2, Math.PI * 0.5 + 0.24, 0, 0),
  ];
  const turretDarkParts: StaticGeoPart[] = [
    box(3.05, 1.48, 4.45, 0, 0.63, 0.5),
    box(0.42, 1.35, 1.65, -1.25, 0.5, -1.5),
    box(0.42, 1.35, 1.65, 1.25, 0.5, -1.5),
  ];
  const turretTrimParts: StaticGeoPart[] = [
    { geo: new THREE.TorusGeometry(0.58, 0.095, 7, 14), x: 0, y: 1.46, z: -1.8, rx: 0.24 },
    { geo: new THREE.TorusGeometry(0.52, 0.095, 7, 14), x: 0, y: 1.97, z: -3.9, rx: 0.24 },
    { geo: new THREE.TorusGeometry(0.47, 0.095, 7, 14), x: 0, y: 2.44, z: -5.9, rx: 0.24 },
  ];
  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    trim: mergeStaticParts(trimParts),
    turretBody: mergeStaticParts(turretBodyParts),
    turretDark: mergeStaticParts(turretDarkParts),
    turretTrim: mergeStaticParts(turretTrimParts),
  };
}

/**
 * Giant Glossy Beetle Buggy (`car`, `2x2`, ~2.8m x 4.8m, `-Z` forward):
 * rounded glossy chestnut-amber beetle wing-case open rover with carved wooden fenders,
 * curved beetle-horn bumper, wooden wheels, leaf-dew windshield, firefly headlights, and rotating bamboo seed-shooter.
 */
export function buildBioCarGeometries(): CarGeometrySet {
  const bodyParts: StaticGeoPart[] = [
    // Rounded glossy beetle elytra (split wing-case carapace)
    sph(1.38, 14, 10, 0, 1.02, 0.35, 0.96, 0.68, 1.52),
    // Beetle pronotum / sloped front hood (-Z)
    sph(1.08, 12, 8, 0, 0.92, -1.42, 1.02, 0.56, 0.92),
    // Raised twin wing-case shoulder ridges
    sph(0.55, 10, 8, -0.72, 1.32, 0.72, 0.78, 0.62, 1.65),
    sph(0.55, 10, 8, 0.72, 1.32, 0.72, 0.78, 0.62, 1.65),
  ];

  const darkParts: StaticGeoPart[] = [
    // Carved oak chassis underbody & curved wooden wheel fenders
    box(2.05, 0.3, 4.15, 0, 0.52, 0),
    box(0.58, 0.16, 1.28, -1.3, 1.14, -1.42),
    box(0.58, 0.16, 1.28, 1.3, 1.14, -1.42),
    box(0.58, 0.16, 1.28, -1.3, 1.14, 1.42),
    box(0.58, 0.16, 1.28, 1.3, 1.14, 1.42),
    // Playful curved beetle-mandible prow bumper (-Z, tapered tips curving gently inward)
    cyl(0.11, 0.18, 0.92, 7, -0.58, 0.74, -2.38, -Math.PI * 0.42, 0, -0.28),
    cyl(0.11, 0.18, 0.92, 7, 0.58, 0.74, -2.38, -Math.PI * 0.42, 0, 0.28),
    // 4 chunky wooden-tread meadow buggy wheels seated at y = 0
    cyl(0.56, 0.56, 0.46, 14, -1.32, 0.56, -1.42, 0, 0, Math.PI * 0.5),
    cyl(0.56, 0.56, 0.46, 14, 1.32, 0.56, -1.42, 0, 0, Math.PI * 0.5),
    cyl(0.56, 0.56, 0.46, 14, -1.32, 0.56, 1.42, 0, 0, Math.PI * 0.5),
    cyl(0.56, 0.56, 0.46, 14, 1.32, 0.56, 1.42, 0, 0, Math.PI * 0.5),
    // Cozy twig roll-hoop behind driver cockpit
    { geo: new THREE.TorusGeometry(0.92, 0.09, 7, 14, Math.PI), x: 0, y: 1.32, z: 0.95 },
  ];

  const glassParts: StaticGeoPart[] = [
    // Translucent curved leaf-dew front windshield (-Z)
    box(1.58, 0.56, 0.1, 0, 1.52, -0.68, -0.45, 0, 0),
  ];

  const trimParts: StaticGeoPart[] = [
    // Golden hubcap nuts on all 4 wooden wheels
    cyl(0.26, 0.26, 0.5, 10, -1.32, 0.56, -1.42, 0, 0, Math.PI * 0.5),
    cyl(0.26, 0.26, 0.5, 10, 1.32, 0.56, -1.42, 0, 0, Math.PI * 0.5),
    cyl(0.26, 0.26, 0.5, 10, -1.32, 0.56, 1.42, 0, 0, Math.PI * 0.5),
    cyl(0.26, 0.26, 0.5, 10, 1.32, 0.56, 1.42, 0, 0, Math.PI * 0.5),
    // Twin bright firefly lantern headlights on prow (-Z)
    sph(0.24, 10, 8, -0.78, 0.98, -2.18),
    sph(0.24, 10, 8, 0.78, 0.98, -2.18),
    // Dorsal golden beetle seam stripe
    box(0.14, 0.14, 2.65, 0, 1.94, 0.45),
  ];

  const turretParts: StaticGeoPart[] = [
    cyl(0.22, 0.26, 0.2, 8, 0, 0.06, 0),
    cyl(0.11, 0.14, 1.15, 8, 0, 0.22, -0.58, Math.PI * 0.5, 0, 0),
  ];

  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    glass: mergeStaticParts(glassParts),
    trim: mergeStaticParts(trimParts),
    turret: mergeStaticParts(turretParts),
  };
}

/**
 * Armored Giant Tortoise Crawler (`tank`, `2x3`, ~4.1m x 6.2m, `-Z` forward):
 * domed mosaic tortoise-shell armored hull with sturdy timber-tread crawlers and
 * rotating mossy-shell Acorn-Cannon Turret (turret pivot at `y = 1.50`).
 */
export function buildBioTankGeometries(): TankGeometrySet {
  const hullArmorParts: StaticGeoPart[] = [
    // Domed mosaic armored tortoise-shell carapace hull
    {
      geo: new THREE.SphereGeometry(2.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      x: 0,
      y: 0.42,
      z: 0.05,
      sx: 0.92,
      sy: 0.78,
      sz: 1.48,
    },
    // Sculpted hexagonal scute armor plates crowning the tortoise back
    cyl(1.22, 1.38, 0.34, 6, 0, 1.56, -0.08),
    // Friendly armored tortoise head prow extending forward (-Z)
    sph(0.78, 10, 8, 0, 0.88, -2.92, 0.95, 0.76, 1.15),
    // Side armored leaf-skirts covering the crawler treads
    box(0.86, 0.26, 5.75, -1.66, 1.16, 0),
    box(0.86, 0.26, 5.75, 1.66, 1.16, 0),
  ];

  const hullDarkParts: StaticGeoPart[] = [
    // Left & right carved oak-timber crawler treads + 10 stout wooden bogie rollers
    box(0.74, 0.94, 5.3, -1.66, 0.55, 0),
    box(0.74, 0.94, 5.3, 1.66, 0.55, 0),
    cyl(0.46, 0.46, 0.78, 12, -1.66, 0.56, -2.65, 0, 0, Math.PI * 0.5),
    cyl(0.46, 0.46, 0.78, 12, 1.66, 0.56, -2.65, 0, 0, Math.PI * 0.5),
    cyl(0.46, 0.46, 0.78, 12, -1.66, 0.56, 2.65, 0, 0, Math.PI * 0.5),
    cyl(0.46, 0.46, 0.78, 12, 1.66, 0.56, 2.65, 0, 0, Math.PI * 0.5),
    // Heavy root-wood ramming prow bar (-Z)
    box(3.65, 0.44, 0.38, 0, 0.48, -3.22, -0.25, 0, 0),
    // Stubby tortoise tail (+Z)
    sph(0.38, 8, 6, 0, 0.72, 3.05, 0.85, 0.75, 1.25),
  ];
  for (const wz of [-1.85, -0.92, 0, 0.92, 1.85]) {
    hullDarkParts.push(cyl(0.35, 0.35, 0.84, 10, -1.66, 0.39, wz, 0, 0, Math.PI * 0.5));
    hullDarkParts.push(cyl(0.35, 0.35, 0.84, 10, 1.66, 0.39, wz, 0, 0, Math.PI * 0.5));
  }

  // Rotating Tortoise-Shell Acorn-Cannon Turret (`-Z` forward, pivot at y = 1.50)
  const turretArmorParts: StaticGeoPart[] = [
    // Domed mossy carapace turret house
    {
      geo: new THREE.SphereGeometry(1.42, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.6),
      x: 0,
      y: 0.14,
      z: 0.15,
      sx: 0.96,
      sy: 0.78,
      sz: 1.15,
    },
    // Rear acorn bustle cradle (+Z)
    sph(0.75, 10, 8, 0, 0.58, 1.48, 1.05, 0.75, 0.88),
    // Commander's leafy cupola hatch
    cyl(0.48, 0.54, 0.28, 10, 0.48, 0.98, 0.3),
  ];

  const turretSteelParts: StaticGeoPart[] = [
    // Ironwood gun mantlet & long reinforced-bamboo Acorn Cannon barrel pointing -Z
    box(1.24, 0.54, 0.56, 0, 0.5, -1.38),
    cyl(0.25, 0.2, 3.75, 12, 0, 0.52, -3.35, Math.PI * 0.5, 0, 0),
    // Bamboo node rings + flared acorn-launcher muzzle bell (opening cleanly toward -Z)
    { geo: new THREE.TorusGeometry(0.26, 0.06, 6, 12), x: 0, y: 0.52, z: -2.45 },
    { geo: new THREE.TorusGeometry(0.24, 0.06, 6, 12), x: 0, y: 0.52, z: -3.75 },
    cyl(0.24, 0.34, 0.48, 10, 0, 0.52, -5.25, Math.PI * 0.5, 0, 0),
    // Side reed twig antenna
    cyl(0.035, 0.055, 1.85, 6, -0.82, 1.55, 1.25),
  ];

  return {
    hullArmor: mergeStaticParts(hullArmorParts),
    hullDark: mergeStaticParts(hullDarkParts),
    turretArmor: mergeStaticParts(turretArmorParts),
    turretSteel: mergeStaticParts(turretSteelParts),
  };
}

/**
 * Bamboo-Legged Leaf-Strider Capytron (`capytron`, `3x3` carapace, `-Z` forward):
 * plump mossy botanical dome carapace with leafy capybara ears & rounded botanical snoot,
 * carved dark-bark hip sockets & pinecone seed-pod launcher, and glowing dewdrop dome.
 */
export function buildBioCapytronGeometries(): CapytronGeometrySet {
  const bodyArmorParts: StaticGeoPart[] = [
    // Plump mossy botanical dome carapace
    sph(1.92, 16, 12, 0, 0.25, 0.06, 1.04, 0.62, 1.08),
    // Lush shoulder leaf collar petals
    sph(1.32, 12, 8, 0, 0.58, 0.18, 1.05, 0.45, 1.05),
    // Rounded Capybara mossy snoot prow extending forward (-Z)
    sph(0.95, 12, 9, 0, 0.38, -1.42, 0.92, 0.72, 1.05),
    // Cute leafy Capybara ears perched symmetrically atop the botanical carapace
    sph(0.4, 10, 8, -0.84, 1.15, -0.24, 0.85, 1.15, 0.65),
    sph(0.4, 10, 8, 0.84, 1.15, -0.24, 0.85, 1.15, 0.65),
  ];

  const bodyDarkParts: StaticGeoPart[] = [
    // Carved ironwood underbelly ring
    cyl(1.68, 1.32, 0.42, 10, 0, -0.32, 0),
    // Cute dark button nose pad & glossy dark eyes on snoot (-Z)
    sph(0.32, 8, 6, 0, 0.34, -2.28, 1.25, 0.78, 0.65),
    sph(0.22, 10, 8, -0.48, 0.58, -2.05),
    sph(0.22, 10, 8, 0.48, 0.58, -2.05),
    // 4-tube dorsal bamboo pinecone-pod launcher rack
    box(1.32, 0.48, 1.12, 0, 1.04, 0.52, 0.12, 0, 0),
    cyl(0.14, 0.16, 0.52, 8, -0.38, 1.14, -0.14, Math.PI * 0.5, 0, 0),
    cyl(0.14, 0.16, 0.52, 8, -0.13, 1.14, -0.14, Math.PI * 0.5, 0, 0),
    cyl(0.14, 0.16, 0.52, 8, 0.13, 1.14, -0.14, Math.PI * 0.5, 0, 0),
    cyl(0.14, 0.16, 0.52, 8, 0.38, 1.14, -0.14, Math.PI * 0.5, 0, 0),
    // Rear hollow-oak tail tuft
    sph(0.46, 8, 6, 0, 0.48, 1.95, 0.95, 0.85, 1.15),
  ];

  // 8 radial gnarled-wood hip socket knots matching SPIDER_HIP_ANGLES
  const hipAngles = [0.42, -0.42, 1.02, -1.02, 1.68, -1.68, 2.28, -2.28];
  for (let i = 0; i < hipAngles.length; i++) {
    const a = hipAngles[i];
    bodyDarkParts.push(
      sph(0.38, 8, 6, -Math.sin(a) * 1.65, -0.05, -Math.cos(a) * 1.65)
    );
  }

  const cockpitDomeParts: StaticGeoPart[] = [
    // Luminous dewdrop conservatory cockpit dome
    sph(0.92, 12, 8, 0, 0.82, -0.36, 1.0, 0.72, 1.08),
  ];

  return {
    bodyArmor: mergeStaticParts(bodyArmorParts),
    bodyDark: mergeStaticParts(bodyDarkParts),
    cockpitDome: mergeStaticParts(cockpitDomeParts),
  };
}

