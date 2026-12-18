/**
 * Detailed Factorio-inspired multi-material static BufferGeometry builders for
 * Capytorio Rolling Stock (Locomotive, Cargo Wagon, Fluid Wagon), Drivable Vehicles
 * (Car, Tank Hull + Rotating Turret, Capytron), and Train Stops.
 *
 * - Runs ONCE during `CapytorioRailRenderer` construction (ZERO per-frame heap allocations).
 * - Local coordinate convention matches `CapytorioRailNetwork` & `CapytorioVehicleSystem`:
 *   `y = 0` sits on top of rails (trains) or meadow ground (vehicles), and `-Z` is strictly forward.
 * - Chunk target: `feature-capytorio-rails`.
 */

import * as THREE from 'three';

export interface StaticGeoPart {
  geo: THREE.BufferGeometry;
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _scale = new THREE.Vector3();

/**
 * Merges an array of transformed primitive BufferGeometries into a single indexed
 * BufferGeometry with transformed vertex positions and outward normals, disposing all
 * temporary source geometries immediately.
 */
export function mergeStaticParts(parts: StaticGeoPart[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    _pos.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    _euler.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'XYZ');
    _quat.setFromEuler(_euler);
    _scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    _m4.compose(_pos, _quat, _scale);
    p.geo.applyMatrix4(_m4);

    const posAttr = p.geo.getAttribute('position');
    const idxAttr = p.geo.getIndex();
    totalVerts += posAttr.count;
    totalIndices += idxAttr ? idxAttr.count : posAttr.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices =
    totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let i = 0; i < parts.length; i++) {
    const geo = parts[i].geo;
    const posAttr = geo.getAttribute('position');
    let normAttr = geo.getAttribute('normal');
    if (!normAttr) {
      geo.computeVertexNormals();
      normAttr = geo.getAttribute('normal');
    }

    const vCount = posAttr.count;
    for (let v = 0; v < vCount; v++) {
      const dst = (vOffset + v) * 3;
      positions[dst] = posAttr.getX(v);
      positions[dst + 1] = posAttr.getY(v);
      positions[dst + 2] = posAttr.getZ(v);
      normals[dst] = normAttr.getX(v);
      normals[dst + 1] = normAttr.getY(v);
      normals[dst + 2] = normAttr.getZ(v);
    }

    const idxAttr = geo.getIndex();
    if (idxAttr) {
      const iCount = idxAttr.count;
      for (let k = 0; k < iCount; k++) {
        indices[iOffset + k] = vOffset + idxAttr.getX(k);
      }
      iOffset += iCount;
    } else {
      for (let k = 0; k < vCount; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += vCount;
    }

    vOffset += vCount;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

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
  sz = 1
): StaticGeoPart {
  return { geo: new THREE.SphereGeometry(r, ws, hs), x, y, z, sx, sy, sz };
}

export function pushRailwayBogies(
  parts: StaticGeoPart[],
  wheelZOffsets: readonly number[]
): void {
  // Bogie side frames (front & rear trucks)
  const frontZ = (wheelZOffsets[0] + wheelZOffsets[wheelZOffsets.length / 2 - 1]) * 0.5;
  const rearZ = (wheelZOffsets[wheelZOffsets.length / 2] + wheelZOffsets[wheelZOffsets.length - 1]) * 0.5;
  const truckLen = Math.abs(wheelZOffsets[wheelZOffsets.length / 2 - 1] - wheelZOffsets[0]) + 1.0;

  for (const tz of [frontZ, rearZ]) {
    parts.push(box(0.26, 0.34, truckLen, -1.16, 0.44, tz));
    parts.push(box(0.26, 0.34, truckLen, 1.16, 0.44, tz));
    parts.push(box(2.1, 0.22, 0.65, 0, 0.48, tz));
  }

  // Flanged railway wheelsets sitting cleanly on the +-0.85m steel rail gauge
  for (let i = 0; i < wheelZOffsets.length; i++) {
    const wz = wheelZOffsets[i];
    // Axle
    parts.push(cyl(0.11, 0.11, 2.25, 8, 0, 0.42, wz, 0, 0, Math.PI * 0.5));
    // Left & right wheel treads + inner flanges
    parts.push(cyl(0.42, 0.42, 0.24, 12, -0.88, 0.42, wz, 0, 0, Math.PI * 0.5));
    parts.push(cyl(0.42, 0.42, 0.24, 12, 0.88, 0.42, wz, 0, 0, Math.PI * 0.5));
  }
}

export interface LocomotiveGeometrySet {
  body: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
}

/**
 * Heavy Factorio-inspired Diesel-Electric Locomotive (`2x6`, ~4.1m x 14.5m, `-Z` forward):
 * sloped cowcatcher, 6 flanged wheel pairs on 2 bogies, tapered armored diesel engine hood,
 * roof cooling fans & twin smokestacks, elevated rear cab with wrap-around glass, and warm headlights.
 */
export function buildLocomotiveGeometries(): LocomotiveGeometrySet {
  const bodyParts: StaticGeoPart[] = [
    // Tapered front nose prow (-Z)
    box(2.75, 1.38, 1.7, 0, 1.48, -5.25),
    box(2.45, 0.46, 1.3, 0, 2.18, -4.9, 0.28, 0, 0),
    // Main long diesel-electric engine hood
    box(3.05, 1.78, 7.2, 0, 1.68, -0.85),
    // Sloped side armor fairings along hood
    box(3.35, 0.68, 6.8, 0, 1.12, -0.9),
    // Elevated rear engineer cab
    box(3.58, 2.38, 3.65, 0, 2.02, 4.35),
    // Overhanging cab roof & brow visor
    box(3.78, 0.24, 4.15, 0, 3.24, 4.28),
    // Rear engine service hood behind cab
    box(2.85, 1.28, 1.05, 0, 1.44, 6.38),
  ];

  const darkParts: StaticGeoPart[] = [
    // Heavy steel underframe deck & side sills
    box(3.82, 0.36, 13.8, 0, 0.68, 0),
    box(3.96, 0.22, 13.5, 0, 0.88, 0),
    // Front & rear buffer beams & couplers
    box(3.7, 0.44, 0.42, 0, 0.68, -7.02),
    box(3.7, 0.44, 0.42, 0, 0.68, 7.02),
    box(0.56, 0.34, 0.72, 0, 0.56, -7.32),
    box(0.56, 0.34, 0.72, 0, 0.56, 7.32),
    // Iconic sloped front cowcatcher / wedge snowplow (-Z), clearing rail top cleanly
    box(3.35, 0.56, 0.72, 0, 0.54, -6.82, 0.44, 0, 0),
    box(2.25, 0.48, 0.58, 0, 0.48, -7.12, 0.44, 0, 0),
    // Side engine louver panels
    box(3.16, 0.76, 2.1, 0, 1.82, -2.55),
    box(3.16, 0.76, 2.1, 0, 1.82, 0.35),
    // Twin roof-mounted cooling fan cowlings (super readable from 68-deg oblique)
    cyl(0.92, 1.02, 0.32, 12, 0, 2.66, -1.75),
    cyl(0.92, 1.02, 0.32, 12, 0, 2.66, 0.65),
    // Dual exhaust smokestacks
    cyl(0.24, 0.28, 0.68, 10, -0.58, 2.86, -3.55),
    cyl(0.24, 0.28, 0.68, 10, 0.58, 2.86, -3.55),
    // Underbelly fuel tank between bogies
    box(2.35, 0.62, 3.6, 0, 0.40, 0),
  ];
  pushRailwayBogies(darkParts, [-5.35, -4.15, -2.95, 2.95, 4.15, 5.35]);

  const trimParts: StaticGeoPart[] = [
    // Side walkway safety handrails (left & right)
    box(0.10, 0.10, 10.2, -1.82, 1.62, -1.2),
    box(0.10, 0.10, 10.2, 1.82, 1.62, -1.2),
    box(0.08, 0.72, 0.08, -1.82, 1.26, -6.1),
    box(0.08, 0.72, 0.08, 1.82, 1.26, -6.1),
    box(0.08, 0.72, 0.08, -1.82, 1.26, -2.2),
    box(0.08, 0.72, 0.08, 1.82, 1.26, -2.2),
    box(0.08, 0.72, 0.08, -1.82, 1.26, 2.0),
    box(0.08, 0.72, 0.08, 1.82, 1.26, 2.0),
    // Front nose safety bumper stripe & buffer caps
    box(2.95, 0.18, 0.22, 0, 1.02, -6.16),
    cyl(0.24, 0.24, 0.26, 10, -1.32, 0.68, -7.28, Math.PI * 0.5, 0, 0),
    cyl(0.24, 0.24, 0.26, 10, 1.32, 0.68, -7.28, Math.PI * 0.5, 0, 0),
    cyl(0.24, 0.24, 0.26, 10, -1.32, 0.68, 7.28, Math.PI * 0.5, 0, 0),
    cyl(0.24, 0.24, 0.26, 10, 1.32, 0.68, 7.28, Math.PI * 0.5, 0, 0),
    // Cooling fan hub & blades inside roof cowlings
    box(1.55, 0.08, 0.22, 0, 2.74, -1.75),
    box(0.22, 0.08, 1.55, 0, 2.74, -1.75),
    box(1.55, 0.08, 0.22, 0, 2.74, 0.65),
    box(0.22, 0.08, 1.55, 0, 2.74, 0.65),
    // Cab roof brass horn & beacon mast
    cyl(0.16, 0.10, 0.52, 8, -0.55, 3.46, 3.35, Math.PI * 0.5, 0, 0),
    cyl(0.16, 0.10, 0.52, 8, 0.55, 3.46, 3.35, Math.PI * 0.5, 0, 0),
  ];

  const glassParts: StaticGeoPart[] = [
    // Front split cab windshield (-Z face of cab)
    box(1.36, 0.78, 0.14, -0.82, 2.66, 2.52),
    box(1.36, 0.78, 0.14, 0.82, 2.66, 2.52),
    // Side cab windows
    box(0.14, 0.76, 2.15, -1.78, 2.64, 4.32),
    box(0.14, 0.76, 2.15, 1.78, 2.64, 4.32),
    // Rear cab window
    box(2.15, 0.68, 0.14, 0, 2.64, 6.18),
  ];

  const glowParts: StaticGeoPart[] = [
    // Twin warm front headlights + central nose cyclops lamp (-Z)
    cyl(0.24, 0.24, 0.18, 10, -0.82, 1.42, -6.14, Math.PI * 0.5, 0, 0),
    cyl(0.24, 0.24, 0.18, 10, 0.82, 1.42, -6.14, Math.PI * 0.5, 0, 0),
    cyl(0.26, 0.26, 0.18, 10, 0, 2.28, -5.52, Math.PI * 0.5, 0, 0),
  ];

  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    trim: mergeStaticParts(trimParts),
    glass: mergeStaticParts(glassParts),
    glow: mergeStaticParts(glowParts),
  };
}

export interface CargoWagonGeometrySet {
  body: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  turretBody?: THREE.BufferGeometry;
  turretDark?: THREE.BufferGeometry;
  turretTrim?: THREE.BufferGeometry;
}

/**
 * Armored Factorio-inspired Cargo Wagon (`2x6`, ~4.0m x 14.2m):
 * steel chassis + 2 bogies + 4 wheel pairs, ribbed ochre freight boxcar,
 * vertical side reinforcement ribs, and 3 sliding brushed-steel roof cargo hatches.
 */
export function buildCargoWagonGeometries(): CargoWagonGeometrySet {
  const bodyParts: StaticGeoPart[] = [
    // Main armored freight hull
    box(3.52, 1.66, 12.9, 0, 1.64, 0),
    // Chamfered upper cargo lip
    box(3.66, 0.22, 13.1, 0, 2.48, 0),
  ];

  const darkParts: StaticGeoPart[] = [
    // Heavy flatbed chassis & end beams
    box(3.78, 0.36, 13.6, 0, 0.66, 0),
    box(3.68, 0.42, 0.38, 0, 0.66, -6.88),
    box(3.68, 0.42, 0.38, 0, 0.66, 6.88),
    box(0.52, 0.32, 0.68, 0, 0.56, -7.18),
    box(0.52, 0.32, 0.68, 0, 0.56, 7.18),
    // 6 vertical armored structural ribs along both sides
    box(3.72, 1.72, 0.26, 0, 1.66, -5.8),
    box(3.72, 1.72, 0.26, 0, 1.66, -3.5),
    box(3.72, 1.72, 0.26, 0, 1.66, -1.15),
    box(3.72, 1.72, 0.26, 0, 1.66, 1.15),
    box(3.72, 1.72, 0.26, 0, 1.66, 3.5),
    box(3.72, 1.72, 0.26, 0, 1.66, 5.8),
    // Recessed hatch surround frames on roof
    box(3.0, 0.14, 3.6, 0, 2.60, -4.1),
    box(3.0, 0.14, 3.6, 0, 2.60, 0),
    box(3.0, 0.14, 3.6, 0, 2.60, 4.1),
  ];
  pushRailwayBogies(darkParts, [-4.85, -3.45, 3.45, 4.85]);

  const trimParts: StaticGeoPart[] = [
    // 3 bright brushed-steel sliding roof hatch doors with central locking bars
    box(2.62, 0.14, 3.15, 0, 2.69, -4.1),
    box(2.62, 0.14, 3.15, 0, 2.69, 0),
    box(2.62, 0.14, 3.15, 0, 2.69, 4.1),
    box(2.75, 0.14, 0.22, 0, 2.78, -4.1),
    box(2.75, 0.14, 0.22, 0, 2.78, 0),
    box(2.75, 0.14, 0.22, 0, 2.78, 4.1),
    // End safety ladders / grab rails
    box(3.66, 0.14, 12.6, 0, 1.05, 0),
  ];

  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    trim: mergeStaticParts(trimParts),
  };
}

export interface FluidWagonGeometrySet {
  frame: THREE.BufferGeometry;
  tanks: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
}

/**
 * Factorio-iconic Triple-Tank Pressurized Fluid Wagon (`2x6`, ~4.0m x 14.2m):
 * steel flatbed + bogies + 4 wheel pairs, 3 pressurized fluid-tinted horizontal vessels
 * with domed endcaps, clamping bands, top manway valves, and a shared central manifold pipe.
 */
export function buildFluidWagonGeometries(): FluidWagonGeometrySet {
  const frameParts: StaticGeoPart[] = [
    // Flatbed steel deck & couplers
    box(3.74, 0.36, 13.6, 0, 0.66, 0),
    box(3.68, 0.42, 0.38, 0, 0.66, -6.88),
    box(3.68, 0.42, 0.38, 0, 0.66, 6.88),
    box(0.52, 0.32, 0.68, 0, 0.56, -7.18),
    box(0.52, 0.32, 0.68, 0, 0.56, 7.18),
    // 6 saddle cradles beneath the 3 tanks
    box(2.85, 0.64, 0.42, 0, 1.06, -5.2),
    box(2.85, 0.64, 0.42, 0, 1.06, -3.0),
    box(2.85, 0.64, 0.42, 0, 1.06, -1.1),
    box(2.85, 0.64, 0.42, 0, 1.06, 1.1),
    box(2.85, 0.64, 0.42, 0, 1.06, 3.0),
    box(2.85, 0.64, 0.42, 0, 1.06, 5.2),
  ];
  pushRailwayBogies(frameParts, [-4.85, -3.45, 3.45, 4.85]);

  const tankParts: StaticGeoPart[] = [];
  const trimParts: StaticGeoPart[] = [
    // Central top pressure-equalizer manifold pipe connecting all 3 tanks
    cyl(0.16, 0.16, 10.6, 8, 0, 3.16, 0, Math.PI * 0.5, 0, 0),
    // Side pump-docking handrails
    box(0.10, 0.10, 12.8, -1.78, 1.48, 0),
    box(0.10, 0.10, 12.8, 1.78, 1.48, 0),
  ];

  for (const tz of [-4.1, 0, 4.1]) {
    // Pressurized horizontal cylinder + spherical dome caps (tinted live by carried fluid)
    tankParts.push(cyl(1.24, 1.24, 2.35, 14, 0, 1.94, tz, Math.PI * 0.5, 0, 0));
    tankParts.push(sph(1.24, 12, 8, 0, 1.94, tz - 1.18, 1, 1, 0.48));
    tankParts.push(sph(1.24, 12, 8, 0, 1.94, tz + 1.18, 1, 1, 0.48));

    // Steel clamping straps + top manway dome & pressure valve
    trimParts.push(cyl(1.30, 1.30, 0.18, 14, 0, 1.94, tz - 0.72, Math.PI * 0.5, 0, 0));
    trimParts.push(cyl(1.30, 1.30, 0.18, 14, 0, 1.94, tz + 0.72, Math.PI * 0.5, 0, 0));
    trimParts.push(cyl(0.46, 0.52, 0.34, 10, 0, 3.24, tz));
    trimParts.push(cyl(0.28, 0.28, 0.08, 10, 0, 3.46, tz));
  }

  return {
    frame: mergeStaticParts(frameParts),
    tanks: mergeStaticParts(tankParts),
    trim: mergeStaticParts(trimParts),
  };
}

export interface CarGeometrySet {
  body: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  turret?: THREE.BufferGeometry;
}

/**
 * Rugged Factorio-inspired Off-Road Factory Car (`2x2`, ~3.0m x 4.9m, `-Z` forward):
 * 4 chunky rubber tires with bright alloy hubcaps, sloped hood, front bullbar,
 * tinted windshield, tubular roll cage, rear spare tire & exhausts, and rotating roof SMG turret.
 */
export function buildCarGeometries(): CarGeometrySet {
  const bodyParts: StaticGeoPart[] = [
    // Sloped front hood (-Z)
    box(2.15, 0.56, 1.75, 0, 0.88, -1.35, 0.12, 0, 0),
    // Armored mid-chassis & side doors
    box(2.38, 0.74, 1.95, 0, 0.90, 0.22),
    // Rear trunk cargo deck (+Z)
    box(2.18, 0.68, 1.28, 0, 0.92, 1.65),
    // Flared front & rear wheel fenders
    box(0.56, 0.16, 1.25, -1.28, 1.16, -1.46),
    box(0.56, 0.16, 1.25, 1.28, 1.16, -1.46),
    box(0.56, 0.16, 1.25, -1.28, 1.16, 1.46),
    box(0.56, 0.16, 1.25, 1.28, 1.16, 1.46),
    // Roof canopy panel
    box(1.92, 0.14, 1.42, 0, 1.92, 0.42),
  ];

  const darkParts: StaticGeoPart[] = [
    // Chassis underbody & radiator grille
    box(2.1, 0.34, 4.3, 0, 0.54, 0),
    box(1.55, 0.38, 0.14, 0, 0.84, -2.24),
    // Front steel bullbar bumper (-Z) & rear bumper (+Z)
    box(2.55, 0.22, 0.26, 0, 0.62, -2.38),
    box(1.65, 0.14, 0.14, 0, 1.02, -2.42),
    box(0.14, 0.46, 0.14, -0.75, 0.82, -2.40),
    box(0.14, 0.46, 0.14, 0.75, 0.82, -2.40),
    box(2.45, 0.24, 0.26, 0, 0.62, 2.34),
    // 4 chunky off-road rubber tires
    cyl(0.56, 0.56, 0.46, 14, -1.32, 0.56, -1.46, 0, 0, Math.PI * 0.5),
    cyl(0.56, 0.56, 0.46, 14, 1.32, 0.56, -1.46, 0, 0, Math.PI * 0.5),
    cyl(0.56, 0.56, 0.46, 14, -1.32, 0.56, 1.46, 0, 0, Math.PI * 0.5),
    cyl(0.56, 0.56, 0.46, 14, 1.32, 0.56, 1.46, 0, 0, Math.PI * 0.5),
    // Rear mounted spare tire (+Z)
    cyl(0.46, 0.46, 0.30, 12, 0, 1.12, 2.38, Math.PI * 0.5, 0, 0),
    // Roll-cage pillars (4 corners)
    cyl(0.06, 0.06, 0.84, 6, -0.92, 1.54, -0.22, -0.34, 0, 0),
    cyl(0.06, 0.06, 0.84, 6, 0.92, 1.54, -0.22, -0.34, 0, 0),
    cyl(0.06, 0.06, 0.76, 6, -0.92, 1.54, 1.08),
    cyl(0.06, 0.06, 0.76, 6, 0.92, 1.54, 1.08),
    // Fixed turret mounting ring on roof
    cyl(0.32, 0.38, 0.14, 10, 0, 2.02, 0.32),
  ];

  // Independently rotating twin-barrel roof SMG turret (pivots at (0, 2.1, 0.32) by v.turretYaw)
  const turretParts: StaticGeoPart[] = [
    cyl(0.24, 0.28, 0.18, 10, 0, 0.06, 0),
    box(0.44, 0.28, 0.58, 0, 0.2, -0.08),
    cyl(0.055, 0.055, 1.15, 8, -0.10, 0.22, -0.82, Math.PI * 0.5, 0, 0),
    cyl(0.055, 0.055, 1.15, 8, 0.10, 0.22, -0.82, Math.PI * 0.5, 0, 0),
  ];

  const glassParts: StaticGeoPart[] = [
    // Sloped tinted front windshield (-Z)
    box(1.74, 0.66, 0.10, 0, 1.52, -0.52, -0.44, 0, 0),
    // Rear cab glass
    box(1.56, 0.52, 0.08, 0, 1.52, 1.08),
  ];

  const trimParts: StaticGeoPart[] = [
    // 4 alloy wheel hubcaps
    cyl(0.28, 0.28, 0.50, 10, -1.32, 0.56, -1.46, 0, 0, Math.PI * 0.5),
    cyl(0.28, 0.28, 0.50, 10, 1.32, 0.56, -1.46, 0, 0, Math.PI * 0.5),
    cyl(0.28, 0.28, 0.50, 10, -1.32, 0.56, 1.46, 0, 0, Math.PI * 0.5),
    cyl(0.28, 0.28, 0.50, 10, 1.32, 0.56, 1.46, 0, 0, Math.PI * 0.5),
    // Twin bright headlights (-Z) & dual rear exhaust tips (+Z)
    cyl(0.18, 0.18, 0.14, 10, -0.78, 0.96, -2.24, Math.PI * 0.5, 0, 0),
    cyl(0.18, 0.18, 0.14, 10, 0.78, 0.96, -2.24, Math.PI * 0.5, 0, 0),
    cyl(0.08, 0.08, 0.34, 8, -0.68, 0.54, 2.46, Math.PI * 0.5, 0, 0),
    cyl(0.08, 0.08, 0.34, 8, 0.68, 0.54, 2.46, Math.PI * 0.5, 0, 0),
  ];

  return {
    body: mergeStaticParts(bodyParts),
    dark: mergeStaticParts(darkParts),
    glass: mergeStaticParts(glassParts),
    trim: mergeStaticParts(trimParts),
    turret: mergeStaticParts(turretParts),
  };
}

export interface TankGeometrySet {
  hullArmor: THREE.BufferGeometry;
  hullDark: THREE.BufferGeometry;
  turretArmor: THREE.BufferGeometry;
  turretSteel: THREE.BufferGeometry;
}

/**
 * Heavy Factorio-inspired Tracked Bulldozer Tank (`2x3`, ~4.1m x 6.2m, `-Z` forward):
 * - Hull (`v.yaw`): wide armored caterpillar tracks + 10 road wheels + sprockets,
 *   sloped front glacis armor + tree-clearing dozer prow, side track skirts, rear engine louvers.
 * - Rotating Turret (`v.turretYaw`, mounted at `y = 1.48`): chamfered armored turret body,
 *   heavy gun mantlet, long 4.2m cannon barrel with bore evacuator & muzzle brake,
 *   coaxial flamethrower nozzle, commander's cupola hatch, bustle rack, and radio whip antenna.
 */
export function buildTankGeometries(): TankGeometrySet {
  const hullArmorParts: StaticGeoPart[] = [
    // Main armored lower/upper chassis body
    box(2.72, 1.02, 5.25, 0, 0.94, 0.08),
    // Sloped front glacis armor plate (-Z)
    box(2.68, 0.68, 1.38, 0, 0.94, -2.52, 0.46, 0, 0),
    // Armored upper side track skirts / mudguards
    box(0.92, 0.24, 5.95, -1.66, 1.18, 0),
    box(0.92, 0.24, 5.95, 1.66, 1.18, 0),
    // Sloped front track fender tips
    box(0.88, 0.20, 0.65, -1.66, 1.04, -3.08, 0.45, 0, 0),
    box(0.88, 0.20, 0.65, 1.66, 1.04, -3.08, 0.45, 0, 0),
    // Raised armored driver hatch housing on front deck
    box(1.15, 0.26, 0.95, 0, 1.50, -1.78),
    // Rear armored engine deck cover (+Z)
    box(2.45, 0.28, 1.75, 0, 1.50, 1.82),
    // Circular turret ring collar
    cyl(1.16, 1.24, 0.18, 14, 0, 1.50, -0.08),
  ];

  const hullDarkParts: StaticGeoPart[] = [
    // Left & right continuous armored caterpillar track assemblies
    box(0.76, 0.96, 5.35, -1.66, 0.56, 0),
    box(0.76, 0.96, 5.35, 1.66, 0.56, 0),
    // Rounded front idler drums & rear drive sprockets
    cyl(0.48, 0.48, 0.80, 12, -1.66, 0.58, -2.68, 0, 0, Math.PI * 0.5),
    cyl(0.48, 0.48, 0.80, 12, 1.66, 0.58, -2.68, 0, 0, Math.PI * 0.5),
    cyl(0.48, 0.48, 0.80, 12, -1.66, 0.58, 2.68, 0, 0, Math.PI * 0.5),
    cyl(0.48, 0.48, 0.80, 12, 1.66, 0.58, 2.68, 0, 0, Math.PI * 0.5),
    // Heavy front ramming / tree-clearing dozer prow (-Z)
    box(3.72, 0.52, 0.42, 0, 0.52, -3.26, -0.28, 0, 0),
    // Armored driver vision slit & rear engine radiator grilles
    box(0.84, 0.14, 0.14, 0, 1.54, -2.26),
    box(0.95, 0.12, 1.35, -0.62, 1.66, 1.82),
    box(0.95, 0.12, 1.35, 0.62, 1.66, 1.82),
    // Twin rear armored exhaust mufflers (+Z)
    cyl(0.18, 0.18, 0.86, 8, -0.82, 1.18, 2.86, 0, 0, Math.PI * 0.5),
    cyl(0.18, 0.18, 0.86, 8, 0.82, 1.18, 2.86, 0, 0, Math.PI * 0.5),
  ];
  // 5 visible road wheels per track side
  for (const wz of [-1.9, -0.95, 0, 0.95, 1.9]) {
    hullDarkParts.push(cyl(0.36, 0.36, 0.86, 10, -1.66, 0.40, wz, 0, 0, Math.PI * 0.5));
    hullDarkParts.push(cyl(0.36, 0.36, 0.86, 10, 1.66, 0.40, wz, 0, 0, Math.PI * 0.5));
  }

  // Rotating Tank Turret (origin at turret pivot `(lx, ly + 1.50, lz)`, `-Z` forward)
  const turretArmorParts: StaticGeoPart[] = [
    // Main heavy armored turret body
    box(2.26, 0.86, 2.65, 0, 0.46, 0.12),
    // Tapered front turret cheeks (-Z)
    box(1.96, 0.78, 0.72, 0, 0.44, -1.36),
    // Rear turret bustle counterweight (+Z)
    box(2.05, 0.68, 0.92, 0, 0.50, 1.68),
    // Commander's raised cupola ring & hatch
    cyl(0.50, 0.54, 0.28, 10, 0.52, 0.98, 0.36),
    // Loader's roof hatch plate
    box(0.68, 0.14, 0.68, -0.52, 0.92, 0.28),
  ];

  const turretSteelParts: StaticGeoPart[] = [
    // Heavy armored gun mantlet collar (-Z)
    box(1.36, 0.56, 0.52, 0, 0.46, -1.68),
    // Long heavy main tank cannon barrel extending strictly forward (-Z)
    cyl(0.15, 0.17, 3.85, 12, 0, 0.48, -3.55, Math.PI * 0.5, 0, 0),
    // Mid-barrel bore evacuator / fume extractor bulge
    cyl(0.23, 0.23, 0.72, 12, 0, 0.48, -3.35, Math.PI * 0.5, 0, 0),
    // Slotted heavy muzzle brake at barrel tip
    box(0.42, 0.34, 0.54, 0, 0.48, -5.52),
    // Coaxial flamethrower / heavy MG barrel beside main cannon
    cyl(0.075, 0.075, 1.65, 8, -0.46, 0.46, -2.35, Math.PI * 0.5, 0, 0),
    // Rear bustle ammo stowage bars & commander periscope
    box(1.92, 0.16, 0.16, 0, 0.68, 2.22),
    cyl(0.26, 0.26, 0.12, 8, 0.52, 1.15, 0.36),
    // Tall flexible radio whip antenna at rear-left of turret
    cyl(0.03, 0.05, 1.95, 6, -0.86, 1.65, 1.38),
  ];

  return {
    hullArmor: mergeStaticParts(hullArmorParts),
    hullDark: mergeStaticParts(hullDarkParts),
    turretArmor: mergeStaticParts(turretArmorParts),
    turretSteel: mergeStaticParts(turretSteelParts),
  };
}

export interface CapytronGeometrySet {
  bodyArmor: THREE.BufferGeometry;
  bodyDark: THREE.BufferGeometry;
  cockpitDome: THREE.BufferGeometry;
}

/**
 * Iconic 8-Legged Capytron Mech Walker (`3x3` carapace, `-Z` forward):
 * octagonal golden armor carapace with rounded Capybara ears and a boxy Capybara snoot turret head,
 * 8 radial hip socket cowlings, 4-tube dorsal rocket launcher pod, rear reactor core, and glowing eyes.
 */
export function buildCapytronGeometries(): CapytronGeometrySet {
  const bodyArmorParts: StaticGeoPart[] = [
    // Octagonal upper armored carapace
    cyl(1.65, 1.95, 0.78, 8, 0, 0.18, 0),
    // Upper shoulder fairing & rear abdomen armor
    cyl(1.22, 1.56, 0.42, 8, 0, 0.64, 0.12),
    box(1.65, 0.46, 1.15, 0, 0.34, 1.32),
    // Boxy Capybara snoot turret prow extending forward (-Z)
    box(1.38, 0.76, 1.24, 0, 0.42, -1.26),
    // Cute rounded Capybara ears perched symmetrically atop the carapace
    sph(0.34, 10, 8, -0.78, 1.12, -0.22, 0.85, 1.1, 0.65),
    sph(0.34, 10, 8, 0.78, 1.12, -0.22, 0.85, 1.1, 0.65),
  ];

  const bodyDarkParts: StaticGeoPart[] = [
    // Gunmetal lower underbelly ring
    cyl(1.72, 1.35, 0.42, 8, 0, -0.32, 0),
    // Dark Capybara nose-pad accent on front of snoot (-Z)
    box(0.56, 0.32, 0.18, 0, 0.32, -1.92),
    // 4-tube dorsal rocket launcher pod angled slightly forward (-Z)
    box(1.28, 0.52, 1.12, 0, 1.02, 0.45, 0.12, 0, 0),
    cyl(0.14, 0.14, 0.45, 8, -0.38, 1.12, -0.18, Math.PI * 0.5, 0, 0),
    cyl(0.14, 0.14, 0.45, 8, -0.13, 1.12, -0.18, Math.PI * 0.5, 0, 0),
    cyl(0.14, 0.14, 0.45, 8, 0.13, 1.12, -0.18, Math.PI * 0.5, 0, 0),
    cyl(0.14, 0.14, 0.45, 8, 0.38, 1.12, -0.18, Math.PI * 0.5, 0, 0),
    // Rear reactor vents
    cyl(0.42, 0.48, 0.46, 8, 0, 0.54, 1.85),
  ];

  // 8 radial armored hip socket cowlings matching SPIDER_HIP_ANGLES
  const hipAngles = [0.42, -0.42, 1.02, -1.02, 1.68, -1.68, 2.28, -2.28];
  for (let i = 0; i < hipAngles.length; i++) {
    const a = hipAngles[i];
    bodyDarkParts.push(
      sph(0.36, 8, 6, -Math.sin(a) * 1.65, -0.05, -Math.cos(a) * 1.65)
    );
  }

  const cockpitDomeParts: StaticGeoPart[] = [
    // Glowing cyan armored cockpit glass canopy + twin optical sensor eyes on snoot sides
    sph(0.88, 12, 8, 0, 0.76, -0.38, 1.0, 0.68, 1.08),
    sph(0.22, 10, 8, -0.44, 0.58, -1.84),
    sph(0.22, 10, 8, 0.44, 0.58, -1.84),
  ];

  return {
    bodyArmor: mergeStaticParts(bodyArmorParts),
    bodyDark: mergeStaticParts(bodyDarkParts),
    cockpitDome: mergeStaticParts(cockpitDomeParts),
  };
}

export interface TrainStopGeometrySet {
  beacon: THREE.BufferGeometry;
  frame: THREE.BufferGeometry;
}

/**
 * Industrial Railway Train Stop gantry mast, cantilevered canopy shelter, platform curb & glowing amber station beacon sign.
 */
export function buildTrainStopGeometries(): TrainStopGeometrySet {
  const frameParts: StaticGeoPart[] = [
    // Concrete & steel station platform base pad + raised boarding deck
    box(2.35, 0.34, 4.2, 0, 0.17, 0),
    box(0.28, 0.42, 4.2, 1.06, 0.21, 0),
    // Tall twin steel canopy support masts + cross-brace
    box(0.42, 4.15, 0.42, -0.42, 2.18, -1.15),
    box(0.42, 4.15, 0.42, -0.42, 2.18, 1.15),
    box(0.24, 0.26, 2.55, -0.42, 3.65, 0),
    // Cantilevered corrugated steel station canopy roof sloping gently away from track
    box(2.55, 0.22, 3.95, 0.18, 4.28, 0, 0, 0, 0.08),
    box(0.18, 0.32, 3.95, 1.42, 4.34, 0),
    // Trackside cantilevered signal arm + signal lamp hood
    box(1.55, 0.26, 0.34, 0.65, 3.82, 0),
    box(0.55, 0.85, 0.55, 1.28, 3.58, 0),
    // Framed station signboard housing mounted under front canopy eaves
    box(1.95, 0.82, 0.24, 0.18, 4.78, 0),
  ];

  const beaconParts: StaticGeoPart[] = [
    // Glowing amber station signboard face, trackside signal lantern & twin warm platform canopy lamps
    box(1.76, 0.64, 0.3, 0.18, 4.78, 0),
    sph(0.34, 10, 8, 1.28, 3.58, -0.18),
    sph(0.2, 8, 6, 0.62, 4.08, -1.15),
    sph(0.2, 8, 6, 0.62, 4.08, 1.15),
  ];

  return {
    beacon: mergeStaticParts(beaconParts),
    frame: mergeStaticParts(frameParts),
  };
}

/**
 * Classic multi-part Concrete Viaduct Rail Ramp (`rail_ramp`, `4x16`):
 * sloped bridge deck with raised concrete side parapet curbs, stepped abutment piers,
 * transverse sleepers, and embedded twin steel rails along the incline.
 */
export function buildClassicRailRampGeometry(
  rampLength: number,
  elevatedHeight: number
): THREE.BufferGeometry {
  const len = rampLength;
  const parts: StaticGeoPart[] = [
    // Main inclined concrete deck slab
    box(4.8, 0.52, len, 0, -0.02, 0),
    // Raised concrete side parapet guard-curbs
    box(0.38, 0.84, len, -2.38, 0.16, 0),
    box(0.38, 0.84, len, 2.38, 0.16, 0),
    // Embedded twin steel rails running along the ramp incline
    box(0.18, 0.18, len, -0.88, 0.34, 0),
    box(0.18, 0.18, len, 0.88, 0.34, 0),
  ];
  // Embedded sleepers along the ramp surface
  const sleeperCount = 14;
  for (let i = 0; i < sleeperCount; i++) {
    const z = -len * 0.46 + (i / (sleeperCount - 1)) * (len * 0.92);
    parts.push(box(2.35, 0.1, 0.36, 0, 0.26, z));
  }
  // Stepped underside concrete piers descending from deck toward ground along the rising half
  for (let i = 0; i < 4; i++) {
    const frac = 0.22 + i * 0.22; // 0.22..0.88 from low end (+Z) toward high end (-Z)
    const z = (0.5 - frac) * len;
    const pierH = Math.max(0.55, frac * elevatedHeight * 0.92);
    parts.push(box(3.8, pierH, 1.05, 0, -pierH * 0.5 - 0.18, z));
  }
  return mergeStaticParts(parts);
}

/**
 * Classic Industrial Concrete Viaduct Pillar (`rail_support`, `3x3`):
 * stepped footing pad, flared twin-ribbed concrete pier, and T-beam bridge cap girder.
 */
export function buildClassicRailSupportGeometry(elevatedHeight: number): THREE.BufferGeometry {
  const h = elevatedHeight;
  const halfH = h * 0.5;
  const parts: StaticGeoPart[] = [
    // Wide concrete foundation footing seated at bottom (-halfH)
    box(4.4, 0.62, 4.4, 0, -halfH + 0.31, 0),
    // Central octagonal structural pier column
    cyl(1.12, 1.38, h - 0.5, 8, 0, -0.05, 0),
    // Twin flared structural vertical side ribs
    box(3.1, h - 1.1, 0.72, 0, -0.1, 0),
    box(0.72, h - 1.1, 3.1, 0, -0.1, 0),
    // Wide cantilevered T-beam bridge cap girder & bearing pads at top (+halfH)
    box(5.4, 0.72, 2.85, 0, halfH - 0.36, 0),
    box(1.1, 0.24, 2.1, -1.65, halfH + 0.08, 0),
    box(1.1, 0.24, 2.1, 1.65, halfH + 0.08, 0),
  ];
  return mergeStaticParts(parts);
}

/**
 * Classic Block Rail Signal post (`rail_signal`, centered at y=0, height 1.5m):
 * concrete footing, steel mast, and vertical hooded 3-lens semaphore visor.
 */
export function buildClassicSignalPostGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    box(0.88, 0.22, 0.88, 0, -0.64, 0),
    cyl(0.14, 0.2, 1.44, 8, 0, 0.02, 0),
    // Vertical semaphore hood housing
    box(0.56, 0.78, 0.42, 0, 0.88, -0.04),
    // Top weather visor overhang
    box(0.62, 0.08, 0.54, 0, 1.28, 0.06),
  ]);
}

/**
 * Classic Block Rail Signal lamp (`rail_signal`, centered at baseY + 1.65).
 */
export function buildClassicSignalLampGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    sph(0.3, 10, 8, 0, 0, 0.12),
    cyl(0.24, 0.24, 0.14, 10, 0, 0.32, 0),
  ]);
}

/**
 * Classic Chain Rail Signal post (`rail_chain_signal`, centered at y=0):
 * distinct wider twin-arm T-gantry mast with twin visors so Chain Signals are unmistakable
 * from regular Block Rail Signals at a glance.
 */
export function buildClassicChainSignalPostGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    box(1.06, 0.24, 0.92, 0, -0.63, 0),
    cyl(0.15, 0.22, 1.62, 8, 0, 0.1, 0),
    // Horizontal T-crossbar gantry holding twin signal heads
    box(1.38, 0.18, 0.26, 0, 0.82, 0),
    box(0.46, 0.58, 0.4, -0.52, 0.92, -0.04),
    box(0.46, 0.58, 0.4, 0.52, 0.92, -0.04),
    // Elevated top crown dome pedestal
    cyl(0.16, 0.2, 0.36, 8, 0, 1.06, 0),
  ]);
}

/**
 * Classic Chain Rail Signal twin-lens + top beacon dome (`rail_chain_signal`).
 */
export function buildClassicChainSignalLampGeometry(): THREE.BufferGeometry {
  return mergeStaticParts([
    sph(0.24, 10, 8, -0.52, 0.04, 0.12),
    sph(0.24, 10, 8, 0.52, 0.04, 0.12),
    sph(0.26, 10, 8, 0, 0.44, 0),
  ]);
}

