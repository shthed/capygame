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
  type CargoWagonGeometrySet,
  type FluidWagonGeometrySet,
  type LocomotiveGeometrySet,
  type StaticGeoPart,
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
    // Brass collar ring behind head & dangling collar bell
    { geo: new THREE.TorusGeometry(1.58, 0.14, 7, 16), x: 0, y: 1.92, z: -3.35 },
    sph(0.32, 8, 8, 0, 0.95, -5.45),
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
