import * as THREE from 'three';
import type { CapytorioItemShape } from '../core/CapytorioData';

export interface ColoredGeometryPart {
  geo: THREE.BufferGeometry;
  /** Hex color in sRGB (converted to linear RGB vertex color). Use 0xffffff for full tier/item tinting. */
  colorHex: number;
  /** 0 = literal vertex color (charcoal/steel/glass/wood), 1 = multiplied by instanceColor / uItemTint. */
  tintMask: number;
}

const _tmpColor = new THREE.Color();

function createChamferedBox(
  w: number,
  h: number,
  d: number,
  bevel: number
): THREE.BufferGeometry {
  const b = Math.min(bevel, w * 0.25, h * 0.25, d * 0.25);
  const hw = w * 0.5 - b;
  const hd = d * 0.5 - b;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hd - b);
  s.lineTo(hw, -hd - b);
  s.quadraticCurveTo(hw + b, -hd - b, hw + b, -hd);
  s.lineTo(hw + b, hd);
  s.quadraticCurveTo(hw + b, hd + b, hw, hd + b);
  s.lineTo(-hw, hd + b);
  s.quadraticCurveTo(-hw - b, hd + b, -hw - b, hd);
  s.lineTo(-hw - b, -hd);
  s.quadraticCurveTo(-hw - b, -hd - b, -hw, -hd - b);
  const extrudeDepth = Math.max(0.01, h - b * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 2,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.center();
  return geo;
}

function makeChevron(
  width: number,
  depth: number,
  thickness: number,
  height: number
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const s = new THREE.Shape();
  // Points toward -Z after rotateX(PI/2) -> shape +Y maps to +Z, so tip at -hd points toward -Z!
  s.moveTo(0, -hd);
  s.lineTo(hw, hd - thickness);
  s.lineTo(hw, hd);
  s.lineTo(0, -hd + thickness);
  s.lineTo(-hw, hd);
  s.lineTo(-hw, hd - thickness);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: height,
    bevelEnabled: false,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.translate(0, height, 0);
  return geo;
}

/**
 * Merges multiple BufferGeometries into a single indexed BufferGeometry carrying
 * `position`, `normal`, `color` (linear RGB), and `aTintMask` (0 = fixed, 1 = tinted),
 * then grounds min.y cleanly at Y = 0 and disposes intermediate part geometries.
 */
function mergeColoredItemParts(parts: ColoredGeometryPart[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  const prepared: Array<{
    pos: THREE.BufferAttribute;
    norm: THREE.BufferAttribute;
    idx: THREE.BufferAttribute | null;
    r: number;
    g: number;
    b: number;
    tintMask: number;
  }> = [];

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = p.geo;
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    const idx = g.getIndex();
    _tmpColor.setHex(p.colorHex);
    prepared.push({
      pos,
      norm,
      idx,
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
      tintMask: p.tintMask,
    });
    totalVerts += pos.count;
    totalIndices += idx ? idx.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const tintMasks = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  let minY = Infinity;

  for (let pIdx = 0; pIdx < prepared.length; pIdx++) {
    const p = prepared[pIdx];
    const count = p.pos.count;
    for (let v = 0; v < count; v++) {
      const x = p.pos.getX(v);
      const y = p.pos.getY(v);
      const z = p.pos.getZ(v);
      if (y < minY) minY = y;
      const out3 = (vOffset + v) * 3;
      positions[out3] = x;
      positions[out3 + 1] = y;
      positions[out3 + 2] = z;
      normals[out3] = p.norm.getX(v);
      normals[out3 + 1] = p.norm.getY(v);
      normals[out3 + 2] = p.norm.getZ(v);
      colors[out3] = p.r;
      colors[out3 + 1] = p.g;
      colors[out3 + 2] = p.b;
      tintMasks[vOffset + v] = p.tintMask;
    }
    if (p.idx) {
      const iCount = p.idx.count;
      for (let k = 0; k < iCount; k++) {
        indices[iOffset + k] = p.idx.getX(k) + vOffset;
      }
      iOffset += iCount;
    } else {
      for (let k = 0; k < count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += count;
    }
    vOffset += count;
  }

  // Ground cleanly at Y = 0
  if (Number.isFinite(minY) && Math.abs(minY) > 1e-6) {
    for (let v = 0; v < totalVerts; v++) {
      positions[v * 3 + 1] -= minY;
    }
  }

  for (let i = 0; i < parts.length; i++) {
    parts[i].geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setAttribute('aTintMask', new THREE.BufferAttribute(tintMasks, 1));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x, y, z);
  return g;
}

function cyl(rt: number, rb: number, h: number, segs: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x, y, z);
  return g;
}

function cbox(w: number, h: number, d: number, b: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = createChamferedBox(w, h, d, b);
  if (x || y || z) g.translate(x, y, z);
  return g;
}

// Shared industrial palette constants (fixed vertex colors when tintMask = 0)
const DARK_CHASSIS = 0x242a34;
const MID_STEEL = 0x525d6e;
const LIGHT_STEEL = 0xcbd5e1;
const BRIGHT_SILVER = 0xe2e8f0;
const RUBBER_BELT = 0x1a1f28;
const BRASS = 0xd99b38;
const COPPER = 0xc86432;
const GLASS = 0xcfe8f8;
const GLOW_ORANGE = 0xf97316;
const HAZARD_YELLOW = 0xfacc15;
const WOOD_BARK = 0x7c4a26;
const WOOD_CUT = 0xd6b07c;
const LEAF_GREEN = 0x45b649;
const TINT_FULL = 0xffffff;
const TINT_SHADE = 0xcfd6e0;

/**
 * Builds a multi-color 3D silhouette calibrated for Factorio's 0.625 m belt lane pitch
 * (`sizeX <= 0.78`, `sizeZ` in `[0.45, 0.72]`, grounded at `Y = 0`) with baked vertex colors
 * and per-vertex `aTintMask` so fixed mechanical details and dynamic tier/item colors render
 * together in a single instanced draw call.
 */
export function createItemShapeGeometry(shape: CapytorioItemShape): THREE.BufferGeometry {
  switch (shape) {
    // =========================================================================
    // 1. LOGISTICS & TRANSPORT BUILDINGS (Belts, Undergrounds, Splitters, Inserters...)
    // =========================================================================
    case 'belt_item': {
      // Unmistakable miniature conveyor belt: steel frame + mid-slate track bed + bold tier-colored rails & twin chevrons
      const chevA = makeChevron(0.38, 0.19, 0.082, 0.045);
      chevA.translate(0, 0.148, -0.12);
      const chevB = makeChevron(0.38, 0.19, 0.082, 0.045);
      chevB.translate(0, 0.148, 0.13);
      return mergeColoredItemParts([
        { geo: cbox(0.64, 0.11, 0.62, 0.02, 0, 0.055, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.42, 0.05, 0.56, 0, 0.128, 0), colorHex: 0x3b4454, tintMask: 0 },
        // Bright steel end rollers
        { geo: cyl(0.055, 0.055, 0.46, 8, 0, 0.10, -0.285, 0, 0, Math.PI * 0.5), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: cyl(0.055, 0.055, 0.46, 8, 0, 0.10, 0.285, 0, 0, Math.PI * 0.5), colorHex: LIGHT_STEEL, tintMask: 0 },
        // Bold tier-colored side guide rails
        { geo: cbox(0.115, 0.12, 0.62, 0.016, -0.265, 0.135, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cbox(0.115, 0.12, 0.62, 0.016, 0.265, 0.135, 0), colorHex: TINT_FULL, tintMask: 1 },
        // Twin raised directional chevrons in bright tier color
        { geo: chevA, colorHex: TINT_FULL, tintMask: 1 },
        { geo: chevB, colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'underground_item': {
      // Miniature underground belt hood: sloped armored canopy + rear mini belt + directional chevron
      const hoodShape = new THREE.Shape();
      hoodShape.moveTo(-0.30, 0);
      hoodShape.lineTo(0.18, 0);
      hoodShape.lineTo(0.18, 0.27);
      hoodShape.lineTo(-0.08, 0.27);
      hoodShape.lineTo(-0.30, 0.12);
      hoodShape.closePath();
      const hood = new THREE.ExtrudeGeometry(hoodShape, { depth: 0.56, bevelEnabled: false });
      hood.translate(0, 0, -0.28);
      hood.rotateY(-Math.PI * 0.5);
      const chev = makeChevron(0.28, 0.14, 0.055, 0.032);
      chev.translate(0, 0.27, -0.04);
      return mergeColoredItemParts([
        { geo: box(0.60, 0.09, 0.60, 0, 0.045, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.44, 0.04, 0.26, 0, 0.10, 0.16), colorHex: RUBBER_BELT, tintMask: 0 },
        { geo: hood, colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.42, 0.16, 0.06, 0, 0.16, 0.16), colorHex: RUBBER_BELT, tintMask: 0 },
        { geo: chev, colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'splitter_item': {
      // Miniature 2-lane splitter: wide twin belt deck + raised central tier-colored sorting bridge
      const chevL = makeChevron(0.19, 0.12, 0.048, 0.025);
      chevL.translate(-0.15, 0.115, -0.17);
      const chevR = makeChevron(0.19, 0.12, 0.048, 0.025);
      chevR.translate(0.15, 0.115, -0.17);
      return mergeColoredItemParts([
        { geo: cbox(0.68, 0.10, 0.58, 0.018, 0, 0.05, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.24, 0.03, 0.54, -0.15, 0.105, 0), colorHex: RUBBER_BELT, tintMask: 0 },
        { geo: box(0.24, 0.03, 0.54, 0.15, 0.105, 0), colorHex: RUBBER_BELT, tintMask: 0 },
        { geo: cbox(0.69, 0.16, 0.24, 0.022, 0, 0.18, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.56, 0.04, 0.10, 0, 0.27, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: chevL, colorHex: TINT_FULL, tintMask: 1 },
        { geo: chevR, colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'inserter_item': {
      // Unmistakable miniature robotic inserter: compact octagonal steel hub + bold tier-colored turret & articulated boom + bright silver claw
      return mergeColoredItemParts([
        // Compact octagonal steel mounting plinth (never reads as a solid dark block)
        { geo: cyl(0.20, 0.22, 0.08, 8, 0, 0.04, 0.08), colorHex: MID_STEEL, tintMask: 0 },
        // Rotating tier-colored shoulder turret
        { geo: cyl(0.16, 0.18, 0.13, 10, 0, 0.135, 0.08), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.085, 0.085, 0.05, 8, 0, 0.21, 0.08), colorHex: DARK_CHASSIS, tintMask: 0 },
        // Bold lower boom leaning backward-upward
        { geo: box(0.115, 0.32, 0.115, 0, 0.30, 0.17, 0.42, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        // Bright silver elbow servo joint
        { geo: cyl(0.08, 0.08, 0.18, 8, 0, 0.44, 0.24, 0, 0, Math.PI * 0.5), colorHex: BRIGHT_SILVER, tintMask: 0 },
        // Bold upper forearm reaching forward
        { geo: box(0.095, 0.095, 0.42, 0, 0.42, 0.03, 0.16, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        // Brass wrist collar + prominent open silver dual-jaw pincer claws
        { geo: cyl(0.065, 0.065, 0.09, 8, 0, 0.37, -0.18, Math.PI * 0.5, 0, 0), colorHex: BRASS, tintMask: 0 },
        { geo: box(0.052, 0.062, 0.18, -0.095, 0.34, -0.26, 0, -0.32, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.052, 0.062, 0.18, 0.095, 0.34, -0.26, 0, 0.32, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
      ]);
    }

    case 'chest_item': {
      // Industrial storage chest with dark corner framing, tinted side panels, recessed lid seam & brass clasp
      return mergeColoredItemParts([
        { geo: cbox(0.54, 0.32, 0.54, 0.03, 0, 0.16, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.57, 0.06, 0.57, 0, 0.26, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.57, 0.05, 0.57, 0, 0.04, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.11, 0.12, 0.06, 0, 0.23, -0.27), colorHex: BRASS, tintMask: 0 },
        { geo: box(0.36, 0.045, 0.36, 0, 0.34, 0), colorHex: MID_STEEL, tintMask: 0 },
      ]);
    }

    case 'electric_pole_item': {
      // Utility power mast lying along belt with crossbar + ceramic insulators
      return mergeColoredItemParts([
        { geo: cyl(0.075, 0.095, 0.60, 8, 0, 0.11, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.54, 0.07, 0.08, 0, 0.16, -0.14), colorHex: MID_STEEL, tintMask: 0 },
        { geo: box(0.36, 0.06, 0.07, 0, 0.15, 0.06), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.048, 0.048, 0.09, 8, -0.22, 0.21, -0.14), colorHex: GLASS, tintMask: 0 },
        { geo: cyl(0.048, 0.048, 0.09, 8, 0.22, 0.21, -0.14), colorHex: GLASS, tintMask: 0 },
        { geo: cyl(0.042, 0.042, 0.08, 8, 0, 0.21, -0.14), colorHex: COPPER, tintMask: 0 },
      ]);
    }

    case 'pipe_item': {
      // Flanged industrial T-pipe conduit
      return mergeColoredItemParts([
        { geo: cyl(0.12, 0.12, 0.56, 10, 0, 0.15, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.16, 0.16, 0.06, 10, 0, 0.15, -0.27, Math.PI * 0.5, 0, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cyl(0.16, 0.16, 0.06, 10, 0, 0.15, 0.27, Math.PI * 0.5, 0, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cyl(0.11, 0.11, 0.28, 10, 0.12, 0.15, 0, 0, 0, Math.PI * 0.5), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: cyl(0.15, 0.15, 0.06, 10, 0.26, 0.15, 0, 0, 0, Math.PI * 0.5), colorHex: MID_STEEL, tintMask: 0 },
      ]);
    }

    case 'pump_item': {
      // Directional pressurized booster pump with end flanges + motor ribs
      return mergeColoredItemParts([
        { geo: box(0.36, 0.07, 0.58, 0, 0.035, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.17, 0.17, 0.44, 10, 0, 0.19, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.20, 0.20, 0.07, 10, 0, 0.19, -0.26, Math.PI * 0.5, 0, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cyl(0.20, 0.20, 0.07, 10, 0, 0.19, 0.26, Math.PI * 0.5, 0, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: box(0.18, 0.10, 0.22, 0, 0.34, 0), colorHex: LIGHT_STEEL, tintMask: 0 },
      ]);
    }

    case 'tank_item': {
      // Industrial storage tank reservoir on dark cradle frame
      return mergeColoredItemParts([
        { geo: cbox(0.56, 0.08, 0.56, 0.02, 0, 0.04, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.25, 0.25, 0.30, 12, 0, 0.22, 0), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: cyl(0.262, 0.262, 0.12, 12, 0, 0.22, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.10, 0.12, 0.07, 8, 0, 0.39, 0), colorHex: BRASS, tintMask: 0 },
      ]);
    }

    case 'rail_item': {
      // Standard-gauge miniature railway track: timber sleepers + twin steel rails
      return mergeColoredItemParts([
        { geo: box(0.56, 0.06, 0.09, 0, 0.03, -0.22), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: box(0.56, 0.06, 0.09, 0, 0.03, 0), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: box(0.56, 0.06, 0.09, 0, 0.03, 0.22), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: box(0.075, 0.085, 0.62, -0.17, 0.095, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.075, 0.085, 0.62, 0.17, 0.095, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.14, 0.06, 0.14, 0, 0.09, 0), colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'train_item': {
      // Streamlined locomotive / rolling-stock miniature with bogies & cab glass
      return mergeColoredItemParts([
        { geo: box(0.38, 0.08, 0.60, 0, 0.07, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.07, 0.07, 0.42, 8, 0, 0.07, -0.19, 0, 0, Math.PI * 0.5), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cyl(0.07, 0.07, 0.42, 8, 0, 0.07, 0.19, 0, 0, Math.PI * 0.5), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cbox(0.36, 0.20, 0.56, 0.03, 0, 0.20, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.30, 0.09, 0.18, 0, 0.27, -0.12), colorHex: GLASS, tintMask: 0 },
        { geo: cyl(0.055, 0.065, 0.08, 8, 0, 0.33, 0.12), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'vehicle_item': {
      // Compact armored factory cruiser / tank / Capytron miniature
      return mergeColoredItemParts([
        { geo: cbox(0.46, 0.14, 0.58, 0.03, 0, 0.11, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.11, 0.14, 0.54, -0.24, 0.09, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.11, 0.14, 0.54, 0.24, 0.09, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cbox(0.32, 0.11, 0.28, 0.025, 0, 0.23, 0.02), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: box(0.24, 0.06, 0.12, 0, 0.24, -0.10), colorHex: GLASS, tintMask: 0 },
      ]);
    }

    // =========================================================================
    // 2. PRODUCTION, POWER, CIRCUIT, SPACE & DEFENSE BUILDINGS
    // =========================================================================
    case 'drill_item': {
      // Mining drill frame + tinted motor hood + exposed bright auger cone
      const cone = new THREE.ConeGeometry(0.15, 0.22, 8);
      cone.rotateX(-Math.PI * 0.5);
      cone.translate(0, 0.16, -0.19);
      return mergeColoredItemParts([
        { geo: cbox(0.52, 0.14, 0.44, 0.025, 0, 0.07, 0.08), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cbox(0.42, 0.16, 0.36, 0.025, 0, 0.22, 0.09), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cone, colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.56, 0.07, 0.10, 0, 0.14, 0.04), colorHex: MID_STEEL, tintMask: 0 },
      ]);
    }

    case 'furnace_item': {
      // Domed smelter kiln + dark iron bands + glowing hearth arch + chimney
      return mergeColoredItemParts([
        { geo: cbox(0.56, 0.10, 0.56, 0.02, 0, 0.05, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.21, 0.26, 0.26, 10, 0, 0.22, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.18, 0.14, 0.10, 0, 0.16, -0.22), colorHex: GLOW_ORANGE, tintMask: 0 },
        { geo: cyl(0.08, 0.09, 0.16, 8, 0.12, 0.38, 0.08), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cyl(0.255, 0.255, 0.045, 10, 0, 0.18, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'assembler_item': {
      // Iconic assembling machine: dark plinth + tinted armor housing + twin brass & silver gears on roof
      return mergeColoredItemParts([
        { geo: cbox(0.58, 0.16, 0.58, 0.03, 0, 0.08, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cbox(0.50, 0.14, 0.50, 0.025, 0, 0.21, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.14, 0.14, 0.06, 8, -0.09, 0.30, 0.04), colorHex: BRASS, tintMask: 0 },
        { geo: cyl(0.10, 0.10, 0.06, 8, 0.12, 0.30, -0.08), colorHex: BRIGHT_SILVER, tintMask: 0 },
      ]);
    }

    case 'chemical_plant_item': {
      // Dual chemical vats + manifold pipe bridge
      return mergeColoredItemParts([
        { geo: cbox(0.56, 0.10, 0.56, 0.02, 0, 0.05, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.14, 0.14, 0.26, 10, -0.13, 0.22, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.14, 0.14, 0.26, 10, 0.13, 0.22, 0), colorHex: GLASS, tintMask: 0 },
        { geo: cyl(0.04, 0.04, 0.28, 8, 0, 0.36, 0, 0, 0, Math.PI * 0.5), colorHex: LIGHT_STEEL, tintMask: 0 },
      ]);
    }

    case 'refinery_item': {
      // Fractional distillation towers + cracking drum + orange flare stack
      return mergeColoredItemParts([
        { geo: cbox(0.60, 0.09, 0.58, 0.02, 0, 0.045, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.11, 0.12, 0.34, 10, -0.16, 0.24, -0.06), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: cyl(0.10, 0.10, 0.26, 10, 0.06, 0.20, 0.08), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.045, 0.05, 0.38, 8, 0.20, 0.27, -0.14), colorHex: MID_STEEL, tintMask: 0 },
        { geo: new THREE.SphereGeometry(0.055, 6, 6).translate(0.20, 0.48, -0.14), colorHex: GLOW_ORANGE, tintMask: 0 },
      ]);
    }

    case 'boiler_item': {
      // Horizontal pressure boiler drum + brass bands + smokestack
      return mergeColoredItemParts([
        { geo: box(0.46, 0.08, 0.58, 0, 0.04, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.19, 0.19, 0.52, 10, 0, 0.21, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.202, 0.202, 0.06, 10, 0, 0.21, -0.12, Math.PI * 0.5, 0, 0), colorHex: BRASS, tintMask: 0 },
        { geo: cyl(0.202, 0.202, 0.06, 10, 0, 0.21, 0.12, Math.PI * 0.5, 0, 0), colorHex: BRASS, tintMask: 0 },
        { geo: cyl(0.065, 0.075, 0.18, 8, 0, 0.40, -0.14), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'turbine_item': {
      // Ribbed steam/fusion turbine generator
      return mergeColoredItemParts([
        { geo: box(0.42, 0.07, 0.60, 0, 0.035, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.17, 0.17, 0.54, 10, 0, 0.20, 0, Math.PI * 0.5, 0, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cyl(0.195, 0.195, 0.16, 10, 0, 0.20, -0.15, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.19, 0.19, 0.05, 10, 0, 0.20, 0.05, Math.PI * 0.5, 0, 0), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: cyl(0.19, 0.19, 0.05, 10, 0, 0.20, 0.18, Math.PI * 0.5, 0, 0), colorHex: LIGHT_STEEL, tintMask: 0 },
      ]);
    }

    case 'solar_panel_item': {
      // Tilted photovoltaic panel frame + crisp cell grid
      return mergeColoredItemParts([
        { geo: box(0.24, 0.08, 0.24, 0, 0.04, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.62, 0.045, 0.58, 0, 0.13, 0, 0.22, 0, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: box(0.54, 0.03, 0.50, 0, 0.155, -0.005, 0.22, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.54, 0.015, 0.03, 0, 0.172, -0.005, 0.22, 0, 0), colorHex: GLASS, tintMask: 0 },
        { geo: box(0.03, 0.015, 0.50, 0, 0.172, -0.005, 0.22, 0, 0), colorHex: GLASS, tintMask: 0 },
      ]);
    }

    case 'accumulator_item': {
      // High-voltage charge bank with glowing coil rings and brass terminals
      return mergeColoredItemParts([
        { geo: cbox(0.52, 0.28, 0.54, 0.03, 0, 0.14, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.55, 0.055, 0.42, 0, 0.10, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.55, 0.055, 0.42, 0, 0.21, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.06, 0.06, 0.10, 8, -0.12, 0.32, 0), colorHex: BRASS, tintMask: 0 },
        { geo: cyl(0.06, 0.06, 0.10, 8, 0.12, 0.32, 0), colorHex: BRASS, tintMask: 0 },
      ]);
    }

    case 'reactor_item': {
      // Heavy containment reactor chassis + radiant glowing core + hazard corners
      return mergeColoredItemParts([
        { geo: cbox(0.58, 0.22, 0.58, 0.04, 0, 0.11, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.19, 0.21, 0.16, 10, 0, 0.24, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: new THREE.SphereGeometry(0.15, 10, 8).translate(0, 0.31, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.11, 0.06, 0.11, -0.22, 0.24, -0.22), colorHex: HAZARD_YELLOW, tintMask: 0 },
        { geo: box(0.11, 0.06, 0.11, 0.22, 0.24, 0.22), colorHex: HAZARD_YELLOW, tintMask: 0 },
      ]);
    }

    case 'lab_item': {
      // Geodesic research laboratory dome over dark octagonal base
      const dome = new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
      dome.translate(0, 0.12, 0);
      return mergeColoredItemParts([
        { geo: cyl(0.28, 0.30, 0.12, 8, 0, 0.06, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: dome, colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.045, 0.055, 0.08, 8, 0, 0.38, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
      ]);
    }

    case 'beacon_item': {
      // Module broadcaster / orchard tower: dark stepped base + glowing transmission halo + spire
      const ring = new THREE.TorusGeometry(0.22, 0.045, 6, 14);
      ring.rotateX(Math.PI * 0.5);
      ring.translate(0, 0.24, 0);
      return mergeColoredItemParts([
        { geo: cbox(0.54, 0.14, 0.54, 0.03, 0, 0.07, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.10, 0.14, 0.22, 8, 0, 0.21, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: ring, colorHex: TINT_FULL, tintMask: 1 },
        { geo: new THREE.OctahedronGeometry(0.09, 0).translate(0, 0.36, 0), colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'combinator_item': {
      // Circuit processor / switch / display panel: dark slate case + bright display + red/green wire terminals
      return mergeColoredItemParts([
        { geo: cbox(0.46, 0.14, 0.58, 0.025, 0, 0.07, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.32, 0.04, 0.34, 0, 0.155, 0.02), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.045, 0.045, 0.08, 8, -0.12, 0.17, -0.20), colorHex: 0xef4444, tintMask: 0 },
        { geo: cyl(0.045, 0.045, 0.08, 8, 0.12, 0.17, -0.20), colorHex: 0x22c55e, tintMask: 0 },
      ]);
    }

    case 'space_structure_item': {
      // Orbital pad / silo / thruster / bay: heavy octagonal steel hull + hazard trim + orbital core
      return mergeColoredItemParts([
        { geo: cyl(0.30, 0.32, 0.14, 8, 0, 0.07, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: cyl(0.24, 0.26, 0.06, 8, 0, 0.16, 0), colorHex: HAZARD_YELLOW, tintMask: 0 },
        { geo: cyl(0.16, 0.18, 0.14, 8, 0, 0.22, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: new THREE.ConeGeometry(0.11, 0.16, 8).translate(0, 0.36, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
      ]);
    }

    case 'beeport_item': {
      // CapyGame signature Beeport: hexagonal golden honeycomb hive + dark hangar plinth + antenna
      return mergeColoredItemParts([
        { geo: cbox(0.58, 0.10, 0.58, 0.025, 0, 0.05, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.24, 0.27, 0.22, 6, 0, 0.20, 0), colorHex: 0xd97706, tintMask: 0 },
        { geo: cyl(0.19, 0.22, 0.08, 6, 0, 0.33, 0), colorHex: HAZARD_YELLOW, tintMask: 0 },
        { geo: cyl(0.03, 0.03, 0.14, 6, 0, 0.42, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: new THREE.SphereGeometry(0.055, 8, 6).translate(0, 0.49, 0), colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'kennel_item': {
      // Cozy Captive Sausage Dog Kennel: warm timber house + dark doorway + pitched tinted roof
      const roof = new THREE.CylinderGeometry(0.02, 0.34, 0.22, 4);
      roof.rotateY(Math.PI * 0.25);
      roof.scale(1.05, 1.0, 1.15);
      roof.translate(0, 0.33, 0);
      return mergeColoredItemParts([
        { geo: cbox(0.46, 0.22, 0.54, 0.02, 0, 0.11, 0), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: box(0.18, 0.15, 0.06, 0, 0.09, -0.26), colorHex: RUBBER_BELT, tintMask: 0 },
        { geo: roof, colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.18, 0.05, 0.05, 0, 0.22, -0.26), colorHex: BRIGHT_SILVER, tintMask: 0 },
      ]);
    }

    case 'turret_item': {
      // Defensive turret: dark base + tinted rotating gun housing + twin metallic barrels
      return mergeColoredItemParts([
        { geo: cbox(0.48, 0.11, 0.48, 0.025, 0, 0.055, 0.04), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cbox(0.36, 0.16, 0.34, 0.03, 0, 0.18, 0.05), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.042, 0.045, 0.32, 8, -0.075, 0.20, -0.15, Math.PI * 0.5, 0, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: cyl(0.042, 0.045, 0.32, 8, 0.075, 0.20, -0.15, Math.PI * 0.5, 0, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
      ]);
    }

    case 'wall_item': {
      // Crenellated fortress wall / blast gate block with battlements
      return mergeColoredItemParts([
        { geo: cbox(0.54, 0.22, 0.56, 0.02, 0, 0.11, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.56, 0.035, 0.58, 0, 0.11, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.16, 0.09, 0.18, -0.17, 0.26, -0.16), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: box(0.16, 0.09, 0.18, 0.17, 0.26, -0.16), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: box(0.16, 0.09, 0.18, -0.17, 0.26, 0.16), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: box(0.16, 0.09, 0.18, 0.17, 0.26, 0.16), colorHex: TINT_SHADE, tintMask: 1 },
      ]);
    }

    case 'radar_item': {
      // Sector radar: dark pedestal + tilted silver dish + tinted receiver horn
      const dish = new THREE.CylinderGeometry(0.24, 0.10, 0.08, 10);
      dish.rotateX(0.65);
      dish.translate(0, 0.26, 0);
      return mergeColoredItemParts([
        { geo: cbox(0.46, 0.12, 0.50, 0.025, 0, 0.06, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.08, 0.10, 0.14, 8, 0, 0.17, 0.04), colorHex: MID_STEEL, tintMask: 0 },
        { geo: dish, colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: cyl(0.035, 0.045, 0.16, 6, 0, 0.33, -0.12, 0.65, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'land_mine_item': {
      // Non-lethal cushioned boop-pad trap: octagonal steel ring + yellow cushion + red cap
      return mergeColoredItemParts([
        { geo: cyl(0.29, 0.31, 0.08, 8, 0, 0.04, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.21, 0.24, 0.09, 10, 0, 0.11, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.09, 0.10, 0.05, 8, 0, 0.17, 0), colorHex: 0xef4444, tintMask: 0 },
      ]);
    }

    // =========================================================================
    // 3. RAW, ORGANIC & CAPY-THEMED RESOURCES
    // =========================================================================
    case 'ore': {
      const main = new THREE.DodecahedronGeometry(0.24, 0);
      main.scale(1.08, 0.86, 1.0);
      main.translate(-0.04, 0.18, 0.02);
      const shardA = new THREE.DodecahedronGeometry(0.165, 0);
      shardA.scale(0.95, 1.15, 0.9);
      shardA.rotateZ(-0.35);
      shardA.translate(0.15, 0.14, -0.09);
      const shardB = new THREE.DodecahedronGeometry(0.145, 0);
      shardB.scale(1.05, 0.78, 0.95);
      shardB.rotateX(0.28);
      shardB.translate(-0.08, 0.11, -0.15);
      return mergeColoredItemParts([
        { geo: main, colorHex: TINT_FULL, tintMask: 1 },
        { geo: shardA, colorHex: TINT_SHADE, tintMask: 1 },
        { geo: shardB, colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'crystal': {
      // Faceted hexagonal crystal cluster (calcite, ice, holmium, lithium, U-235/U-238)
      const c1 = new THREE.CylinderGeometry(0.03, 0.14, 0.44, 6);
      c1.rotateZ(0.14);
      c1.translate(-0.03, 0.22, 0);
      const c2 = new THREE.CylinderGeometry(0.025, 0.115, 0.35, 6);
      c2.rotateZ(-0.30);
      c2.rotateX(0.28);
      c2.translate(0.13, 0.16, 0.17);
      const c3 = new THREE.CylinderGeometry(0.022, 0.105, 0.32, 6);
      c3.rotateX(-0.38);
      c3.translate(-0.09, 0.14, -0.20);
      return mergeColoredItemParts([
        { geo: c1, colorHex: TINT_FULL, tintMask: 1 },
        { geo: c2, colorHex: TINT_SHADE, tintMask: 1 },
        { geo: c3, colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'asteroid_chunk': {
      // Dark pitted space boulder studded with bright tinted ore seams
      const rock = new THREE.IcosahedronGeometry(0.27, 0);
      rock.scale(1.06, 0.84, 1.08);
      rock.translate(0, 0.20, 0);
      const veinA = new THREE.OctahedronGeometry(0.11, 0).translate(0.14, 0.24, -0.12);
      const veinB = new THREE.OctahedronGeometry(0.095, 0).translate(-0.15, 0.22, 0.11);
      const veinC = new THREE.OctahedronGeometry(0.08, 0).translate(0.02, 0.34, 0.04);
      return mergeColoredItemParts([
        { geo: rock, colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: veinA, colorHex: TINT_FULL, tintMask: 1 },
        { geo: veinB, colorHex: TINT_FULL, tintMask: 1 },
        { geo: veinC, colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'seed': {
      // Plump botanical seed pod with vibrant twin green sprout leaves
      const pod = new THREE.SphereGeometry(0.22, 10, 8);
      pod.scale(0.95, 0.82, 1.28);
      pod.translate(0, 0.17, 0.03);
      const leafL = new THREE.SphereGeometry(0.11, 8, 6);
      leafL.scale(1.4, 0.35, 0.75);
      leafL.rotateZ(0.45);
      leafL.translate(-0.12, 0.34, -0.06);
      const leafR = new THREE.SphereGeometry(0.11, 8, 6);
      leafR.scale(1.4, 0.35, 0.75);
      leafR.rotateZ(-0.45);
      leafR.translate(0.12, 0.34, -0.06);
      return mergeColoredItemParts([
        { geo: pod, colorHex: TINT_FULL, tintMask: 1 },
        { geo: leafL, colorHex: LEAF_GREEN, tintMask: 0 },
        { geo: leafR, colorHex: LEAF_GREEN, tintMask: 0 },
      ]);
    }

    case 'wood_log': {
      // Bundled 3 timber logs with bark + pale cut end-grain rings
      return mergeColoredItemParts([
        { geo: cyl(0.11, 0.115, 0.58, 8, -0.115, 0.11, 0, Math.PI * 0.5, 0, 0), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: cyl(0.11, 0.115, 0.58, 8, 0.115, 0.11, 0, Math.PI * 0.5, 0, 0), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: cyl(0.105, 0.11, 0.56, 8, 0, 0.28, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        // End grain caps
        { geo: cyl(0.09, 0.09, 0.60, 8, -0.115, 0.11, 0, Math.PI * 0.5, 0, 0), colorHex: WOOD_CUT, tintMask: 0 },
        { geo: cyl(0.09, 0.09, 0.60, 8, 0.115, 0.11, 0, Math.PI * 0.5, 0, 0), colorHex: WOOD_CUT, tintMask: 0 },
        { geo: cyl(0.085, 0.085, 0.58, 8, 0, 0.28, 0, Math.PI * 0.5, 0, 0), colorHex: WOOD_CUT, tintMask: 0 },
      ]);
    }

    case 'fruit': {
      // Citrus / tropical fruit with crisp green leaf & woody stem
      const body = new THREE.SphereGeometry(0.28, 10, 8);
      body.scale(1.06, 0.88, 1.04);
      body.translate(0, 0.24, 0);
      const leaf = new THREE.SphereGeometry(0.12, 8, 6);
      leaf.scale(1.5, 0.28, 0.8);
      leaf.rotateY(0.5);
      leaf.rotateZ(0.22);
      leaf.translate(0.12, 0.48, -0.04);
      return mergeColoredItemParts([
        { geo: body, colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.025, 0.03, 0.09, 6, 0, 0.49, 0), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: leaf, colorHex: LEAF_GREEN, tintMask: 0 },
      ]);
    }

    case 'fish': {
      // Sleek raw fish with tapered body, forked tail fin, dorsal fin & dark eyes
      const body = new THREE.SphereGeometry(0.18, 10, 8);
      body.scale(0.82, 0.72, 1.55);
      body.translate(0, 0.14, -0.06);
      const tail = new THREE.ConeGeometry(0.16, 0.20, 4);
      tail.scale(0.35, 1.0, 1.0);
      tail.rotateX(-Math.PI * 0.5);
      tail.translate(0, 0.14, 0.23);
      const dorsal = box(0.04, 0.10, 0.18, 0, 0.24, -0.02, -0.25, 0, 0);
      const eyeL = new THREE.SphereGeometry(0.032, 6, 6).translate(-0.10, 0.17, -0.22);
      const eyeR = new THREE.SphereGeometry(0.032, 6, 6).translate(0.10, 0.17, -0.22);
      return mergeColoredItemParts([
        { geo: body, colorHex: TINT_FULL, tintMask: 1 },
        { geo: tail, colorHex: TINT_SHADE, tintMask: 1 },
        { geo: dorsal, colorHex: TINT_SHADE, tintMask: 1 },
        { geo: eyeL, colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: eyeR, colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'pup': {
      // Adorable miniature Sausage Pup / Swamp Pup figurine riding on belts!
      const torso = new THREE.CapsuleGeometry(0.13, 0.24, 5, 8);
      torso.rotateX(Math.PI * 0.5);
      torso.translate(0, 0.18, 0.04);
      const head = new THREE.SphereGeometry(0.135, 8, 8);
      head.scale(0.95, 0.92, 1.15);
      head.translate(0, 0.26, -0.17);
      const nose = new THREE.SphereGeometry(0.04, 6, 6).translate(0, 0.25, -0.31);
      const earL = box(0.055, 0.12, 0.08, -0.12, 0.24, -0.15, 0, 0, 0.22);
      const earR = box(0.055, 0.12, 0.08, 0.12, 0.24, -0.15, 0, 0, -0.22);
      const tail = cyl(0.025, 0.035, 0.14, 6, 0, 0.24, 0.24, -0.65, 0, 0);
      return mergeColoredItemParts([
        { geo: torso, colorHex: TINT_FULL, tintMask: 1 },
        { geo: head, colorHex: TINT_FULL, tintMask: 1 },
        { geo: earL, colorHex: WOOD_BARK, tintMask: 0 },
        { geo: earR, colorHex: WOOD_BARK, tintMask: 0 },
        { geo: nose, colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: tail, colorHex: TINT_SHADE, tintMask: 1 },
        { geo: cyl(0.04, 0.04, 0.11, 6, -0.09, 0.055, -0.07), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: cyl(0.04, 0.04, 0.11, 6, 0.09, 0.055, -0.07), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: cyl(0.04, 0.04, 0.11, 6, -0.09, 0.055, 0.14), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: cyl(0.04, 0.04, 0.11, 6, 0.09, 0.055, 0.14), colorHex: TINT_SHADE, tintMask: 1 },
      ]);
    }

    // =========================================================================
    // 4. PROCESSED INTERMEDIATES, MATERIALS, BARRELS & FLUIDS
    // =========================================================================
    case 'plate': {
      const hw = 0.34;
      const hd = 0.292;
      const s = new THREE.Shape();
      s.moveTo(-hw + 0.035, -hd);
      s.lineTo(hw - 0.035, -hd);
      s.lineTo(hw, -hd + 0.035);
      s.lineTo(hw, hd - 0.035);
      s.lineTo(hw - 0.035, hd);
      s.lineTo(-hw + 0.035, hd);
      s.lineTo(-hw, hd - 0.035);
      s.lineTo(-hw, -hd + 0.035);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: 0.085,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      geo.rotateX(Math.PI * 0.5);
      return mergeColoredItemParts([{ geo, colorHex: TINT_FULL, tintMask: 1 }]);
    }

    case 'steel_beam': {
      // Structural I-beam girder (steel plate, LDS, carbon fiber)
      return mergeColoredItemParts([
        { geo: box(0.42, 0.065, 0.61, 0, 0.032, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.11, 0.14, 0.59, 0, 0.13, 0), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: box(0.42, 0.065, 0.61, 0, 0.22, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.43, 0.03, 0.08, 0, 0.13, -0.18), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.43, 0.03, 0.08, 0, 0.13, 0.18), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'gear': {
      const teeth = 8;
      const rOuter = 0.302;
      const rRoot = 0.218;
      const step = (Math.PI * 2) / teeth;
      const s = new THREE.Shape();
      for (let i = 0; i < teeth; i++) {
        const a0 = i * step;
        const a1 = a0 + step * 0.22;
        const a2 = a0 + step * 0.34;
        const a3 = a0 + step * 0.66;
        const a4 = a0 + step * 0.78;
        if (i === 0) s.moveTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
        else s.lineTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
        s.lineTo(Math.cos(a1) * rRoot, Math.sin(a1) * rRoot);
        s.lineTo(Math.cos(a2) * rOuter, Math.sin(a2) * rOuter);
        s.lineTo(Math.cos(a3) * rOuter, Math.sin(a3) * rOuter);
        s.lineTo(Math.cos(a4) * rRoot, Math.sin(a4) * rRoot);
      }
      s.closePath();
      const hole = new THREE.Path();
      hole.absarc(0, 0, 0.084, 0, Math.PI * 2, true);
      s.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: 0.09,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.012,
        bevelSegments: 1,
      });
      geo.rotateX(Math.PI * 0.5);
      const hub = new THREE.TorusGeometry(0.11, 0.025, 6, 12);
      hub.rotateX(Math.PI * 0.5);
      hub.translate(0, 0.02, 0);
      return mergeColoredItemParts([
        { geo, colorHex: TINT_FULL, tintMask: 1 },
        { geo: hub, colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'rod': {
      // Pair of metallic iron sticks strapped with a dark industrial collar
      return mergeColoredItemParts([
        { geo: cyl(0.068, 0.068, 0.62, 8, -0.09, 0.075, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.068, 0.068, 0.62, 8, 0.09, 0.075, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.065, 0.065, 0.60, 8, 0, 0.175, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: box(0.28, 0.17, 0.08, 0, 0.12, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'coil': {
      // Wound wire coil around dark central spool bobbin
      const outer = new THREE.TorusGeometry(0.222, 0.088, 8, 16);
      outer.rotateX(Math.PI * 0.5);
      outer.translate(0, 0.09, 0);
      return mergeColoredItemParts([
        { geo: outer, colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.11, 0.11, 0.14, 10, 0, 0.08, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'circuit': {
      // Multi-tone PCB: tinted fiberglass board + dark IC processor + gold edge traces + silver cap
      const hw = 0.32;
      const hd = 0.298;
      const s = new THREE.Shape();
      s.moveTo(-hw, -hd);
      s.lineTo(hw - 0.075, -hd);
      s.lineTo(hw, -hd + 0.075);
      s.lineTo(hw, hd);
      s.lineTo(-hw + 0.065, hd);
      s.lineTo(-hw, hd - 0.065);
      s.closePath();
      const board = new THREE.ExtrudeGeometry(s, {
        depth: 0.065,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.01,
        bevelSegments: 1,
      });
      board.rotateX(Math.PI * 0.5);
      board.translate(0, 0.065, 0);
      return mergeColoredItemParts([
        { geo: board, colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.24, 0.07, 0.22, -0.03, 0.10, 0.01), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.055, 0.055, 0.08, 8, 0.17, 0.105, -0.09), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.32, 0.025, 0.05, -0.03, 0.09, -0.15), colorHex: HAZARD_YELLOW, tintMask: 0 },
        { geo: box(0.32, 0.025, 0.05, -0.03, 0.09, 0.17), colorHex: HAZARD_YELLOW, tintMask: 0 },
      ]);
    }

    case 'brick': {
      const base = cbox(0.42, 0.17, 0.61, 0.032, 0, 0.085, 0);
      return mergeColoredItemParts([
        { geo: base, colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.26, 0.035, 0.16, 0, 0.18, -0.14), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: box(0.26, 0.035, 0.16, 0, 0.18, 0.14), colorHex: TINT_SHADE, tintMask: 1 },
      ]);
    }

    case 'soil_tile': {
      // Swamp World cultivated soil tray: dark loam bed + tinted nutrient bulbs + green shoots
      return mergeColoredItemParts([
        { geo: cbox(0.56, 0.11, 0.58, 0.025, 0, 0.055, 0), colorHex: 0x4a3b2c, tintMask: 0 },
        { geo: new THREE.SphereGeometry(0.11, 8, 6).translate(-0.12, 0.15, -0.10), colorHex: TINT_FULL, tintMask: 1 },
        { geo: new THREE.SphereGeometry(0.12, 8, 6).translate(0.13, 0.15, 0.11), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.025, 0.035, 0.13, 6, 0, 0.17, 0), colorHex: LEAF_GREEN, tintMask: 0 },
      ]);
    }

    case 'barrel': {
      // Steel drum with dark reinforcing hoops + bright fluid/contents center stripe!
      const hoopLow = new THREE.TorusGeometry(0.288, 0.022, 6, 14);
      hoopLow.rotateX(Math.PI * 0.5);
      hoopLow.translate(0, 0.13, 0);
      const hoopHigh = new THREE.TorusGeometry(0.288, 0.022, 6, 14);
      hoopHigh.rotateX(Math.PI * 0.5);
      hoopHigh.translate(0, 0.31, 0);
      return mergeColoredItemParts([
        { geo: cyl(0.28, 0.28, 0.44, 12, 0, 0.22, 0), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: cyl(0.286, 0.286, 0.16, 12, 0, 0.22, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: hoopLow, colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: hoopHigh, colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.05, 0.05, 0.05, 8, 0.1, 0.45, -0.08), colorHex: BRASS, tintMask: 0 },
      ]);
    }

    case 'flask': {
      // Round-bottom apothecary/nutrient/fluid vial with clear glass neck + vibrant liquid belly
      const belly = new THREE.SphereGeometry(0.24, 10, 8);
      belly.scale(1.05, 0.88, 1.05);
      belly.translate(0, 0.21, 0);
      return mergeColoredItemParts([
        { geo: belly, colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.095, 0.12, 0.16, 10, 0, 0.44, 0), colorHex: GLASS, tintMask: 0 },
        { geo: cyl(0.125, 0.115, 0.05, 10, 0, 0.52, 0), colorHex: WOOD_CUT, tintMask: 0 },
      ]);
    }

    // =========================================================================
    // 5. SCIENCE, ENERGY, BEES, MODULES, COMBAT & PLANNERS
    // =========================================================================
    case 'science': {
      // Classic Erlenmeyer conical science flask: vibrant glowing liquid base + clear glass neck & metallic rim
      const liquidPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.28, 0.0),
        new THREE.Vector2(0.305, 0.075),
        new THREE.Vector2(0.255, 0.20),
        new THREE.Vector2(0.185, 0.30),
        new THREE.Vector2(0.001, 0.30),
      ];
      const neckPts = [
        new THREE.Vector2(0.185, 0.295),
        new THREE.Vector2(0.108, 0.40),
        new THREE.Vector2(0.102, 0.50),
        new THREE.Vector2(0.145, 0.535),
        new THREE.Vector2(0.075, 0.56),
        new THREE.Vector2(0.001, 0.56),
      ];
      return mergeColoredItemParts([
        { geo: new THREE.LatheGeometry(liquidPts, 12), colorHex: TINT_FULL, tintMask: 1 },
        { geo: new THREE.LatheGeometry(neckPts, 12), colorHex: GLASS, tintMask: 0 },
      ]);
    }

    case 'battery': {
      // Power battery / supercapacitor with dark collar & distinct silver + brass terminals
      return mergeColoredItemParts([
        { geo: cbox(0.42, 0.30, 0.60, 0.04, 0, 0.15, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.43, 0.07, 0.56, 0, 0.32, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.065, 0.072, 0.10, 8, 0, 0.40, -0.15), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: cyl(0.065, 0.072, 0.10, 8, 0, 0.40, 0.15), colorHex: BRASS, tintMask: 0 },
      ]);
    }

    case 'fuel_cell': {
      // Nuclear / Fusion / Rocket high-energy fuel canister: dark armored endcaps + glowing tinted core + cage ribs
      return mergeColoredItemParts([
        { geo: cyl(0.19, 0.19, 0.48, 10, 0, 0.21, 0, Math.PI * 0.5, 0, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.22, 0.22, 0.11, 10, 0, 0.21, -0.25, Math.PI * 0.5, 0, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.22, 0.22, 0.11, 10, 0, 0.21, 0.25, Math.PI * 0.5, 0, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.44, 0.055, 0.44, 0, 0.21, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: box(0.055, 0.42, 0.44, 0, 0.21, 0), colorHex: MID_STEEL, tintMask: 0 },
      ]);
    }

    case 'engine': {
      // V-block mechanical/electric engine with dark block, silver cylinder banks & brass flywheel
      return mergeColoredItemParts([
        { geo: cbox(0.38, 0.20, 0.58, 0.035, 0, 0.10, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.16, 0.16, 0.42, -0.14, 0.24, -0.02, 0, 0, 0.42), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: box(0.16, 0.16, 0.42, 0.14, 0.24, -0.02, 0, 0, -0.42), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: cyl(0.17, 0.17, 0.08, 12, 0, 0.17, 0.26, Math.PI * 0.5, 0, 0), colorHex: BRASS, tintMask: 0 },
      ]);
    }

    case 'bee_bot': {
      // CapyGame signature mechanical Bee (Forager / Worker / Bee frame / Escort drones)
      const body = new THREE.SphereGeometry(0.21, 10, 8);
      body.scale(0.92, 0.85, 1.38);
      body.translate(0, 0.19, 0);
      const stripeA = new THREE.TorusGeometry(0.19, 0.032, 6, 12);
      stripeA.translate(0, 0.19, -0.06);
      const stripeB = new THREE.TorusGeometry(0.18, 0.032, 6, 12);
      stripeB.translate(0, 0.19, 0.09);
      const wingL = new THREE.SphereGeometry(0.125, 8, 6);
      wingL.scale(1.32, 0.22, 0.72);
      wingL.rotateZ(0.28);
      wingL.rotateY(0.22);
      wingL.translate(-0.18, 0.34, 0.02);
      const wingR = new THREE.SphereGeometry(0.125, 8, 6);
      wingR.scale(1.32, 0.22, 0.72);
      wingR.rotateZ(-0.28);
      wingR.rotateY(-0.22);
      wingR.translate(0.18, 0.34, 0.02);
      return mergeColoredItemParts([
        { geo: body, colorHex: TINT_FULL, tintMask: 1 },
        { geo: stripeA, colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: stripeB, colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: wingL, colorHex: GLASS, tintMask: 0 },
        { geo: wingR, colorHex: GLASS, tintMask: 0 },
      ]);
    }

    case 'module': {
      // Dark slotted electronics module cartridge + radiant tinted core + gold pins
      return mergeColoredItemParts([
        { geo: cbox(0.46, 0.13, 0.60, 0.03, 0, 0.065, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cbox(0.28, 0.09, 0.34, 0.02, 0, 0.15, 0.03), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.32, 0.055, 0.09, 0, 0.06, -0.26), colorHex: HAZARD_YELLOW, tintMask: 0 },
        { geo: box(0.06, 0.08, 0.42, -0.19, 0.14, 0.02), colorHex: MID_STEEL, tintMask: 0 },
        { geo: box(0.06, 0.08, 0.42, 0.19, 0.14, 0.02), colorHex: MID_STEEL, tintMask: 0 },
      ]);
    }

    case 'ammo': {
      // Dark ammo magazine box + tinted caliber stripe + brass bullet tips
      const tipA = new THREE.ConeGeometry(0.052, 0.14, 6);
      tipA.rotateX(-Math.PI * 0.5);
      tipA.translate(-0.08, 0.16, -0.24);
      const tipB = new THREE.ConeGeometry(0.052, 0.14, 6);
      tipB.rotateX(-Math.PI * 0.5);
      tipB.translate(0.08, 0.16, -0.24);
      return mergeColoredItemParts([
        { geo: cbox(0.38, 0.17, 0.56, 0.03, 0, 0.085, 0.02), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.41, 0.065, 0.18, 0, 0.12, 0.02), colorHex: TINT_FULL, tintMask: 1 },
        { geo: tipA, colorHex: BRASS, tintMask: 0 },
        { geo: tipB, colorHex: BRASS, tintMask: 0 },
      ]);
    }

    case 'shell': {
      // Heavy pointed cannon / artillery shell
      const nose = new THREE.ConeGeometry(0.145, 0.24, 10);
      nose.rotateX(-Math.PI * 0.5);
      nose.translate(0, 0.16, -0.18);
      return mergeColoredItemParts([
        { geo: cyl(0.145, 0.155, 0.36, 10, 0, 0.16, 0.11, Math.PI * 0.5, 0, 0), colorHex: BRASS, tintMask: 0 },
        { geo: nose, colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.168, 0.168, 0.05, 10, 0, 0.16, 0.28, Math.PI * 0.5, 0, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'rocket_ammo': {
      // Finned rocket / citrus mega-flash warhead
      const nose = new THREE.ConeGeometry(0.13, 0.22, 10);
      nose.rotateX(-Math.PI * 0.5);
      nose.translate(0, 0.15, -0.20);
      return mergeColoredItemParts([
        { geo: cyl(0.125, 0.125, 0.34, 10, 0, 0.15, 0.07, Math.PI * 0.5, 0, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: nose, colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.36, 0.04, 0.14, 0, 0.15, 0.20), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.04, 0.26, 0.14, 0, 0.15, 0.20), colorHex: TINT_FULL, tintMask: 1 },
      ]);
    }

    case 'gun': {
      // Handheld firearm / energy rifle silhouette lying flat on belt
      return mergeColoredItemParts([
        { geo: cbox(0.13, 0.14, 0.34, 0.02, 0, 0.11, 0.04), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.045, 0.048, 0.30, 8, 0, 0.13, -0.17, Math.PI * 0.5, 0, 0), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.10, 0.12, 0.18, 0, 0.09, 0.23, -0.18, 0, 0), colorHex: WOOD_BARK, tintMask: 0 },
        { geo: box(0.09, 0.10, 0.08, -0.05, 0.06, -0.01), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'grenade': {
      const body = new THREE.IcosahedronGeometry(0.245, 0);
      body.scale(0.98, 0.94, 1.06);
      body.translate(0, 0.23, -0.02);
      const ring = new THREE.TorusGeometry(0.075, 0.022, 6, 10);
      ring.translate(0.11, 0.49, -0.02);
      return mergeColoredItemParts([
        { geo: body, colorHex: TINT_FULL, tintMask: 1 },
        { geo: cyl(0.095, 0.115, 0.11, 8, 0, 0.47, -0.02), colorHex: LIGHT_STEEL, tintMask: 0 },
        { geo: box(0.075, 0.24, 0.14, 0, 0.42, 0.19, 0.32, 0, 0), colorHex: MID_STEEL, tintMask: 0 },
        { geo: ring, colorHex: HAZARD_YELLOW, tintMask: 0 },
      ]);
    }

    case 'armor': {
      return mergeColoredItemParts([
        { geo: cbox(0.46, 0.18, 0.60, 0.045, 0, 0.10, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: cbox(0.18, 0.16, 0.25, 0.04, -0.26, 0.14, -0.13), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: cbox(0.18, 0.16, 0.25, 0.04, 0.26, 0.14, -0.13), colorHex: TINT_SHADE, tintMask: 1 },
        { geo: cbox(0.26, 0.08, 0.28, 0.02, 0, 0.21, -0.04), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: cyl(0.06, 0.06, 0.04, 8, 0, 0.25, -0.05), colorHex: GLASS, tintMask: 0 },
      ]);
    }

    case 'capsule': {
      // Two-tone mist capsule (citrus repellent / slowdown honey mist)
      const cap = new THREE.CapsuleGeometry(0.19, 0.22, 6, 10);
      cap.rotateX(Math.PI * 0.5);
      cap.translate(0, 0.20, 0);
      const band = new THREE.TorusGeometry(0.195, 0.032, 6, 14);
      band.translate(0, 0.20, 0);
      return mergeColoredItemParts([
        { geo: cap, colorHex: TINT_FULL, tintMask: 1 },
        { geo: band, colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }

    case 'planner': {
      // Blueprint / planner / targeting remote folio
      return mergeColoredItemParts([
        { geo: cbox(0.48, 0.075, 0.58, 0.02, 0, 0.04, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.09, 0.09, 0.58, -0.20, 0.05, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
        { geo: box(0.26, 0.02, 0.04, 0.04, 0.085, -0.12), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.22, 0.02, 0.04, 0.02, 0.085, 0.0), colorHex: BRIGHT_SILVER, tintMask: 0 },
        { geo: box(0.18, 0.02, 0.04, 0.0, 0.085, 0.12), colorHex: BRIGHT_SILVER, tintMask: 0 },
      ]);
    }

    case 'crate':
    default: {
      // Internal fallback for unknown custom/modded IDs (never used by the 318 canonical items)
      return mergeColoredItemParts([
        { geo: cbox(0.54, 0.28, 0.54, 0.04, 0, 0.15, 0), colorHex: TINT_FULL, tintMask: 1 },
        { geo: box(0.58, 0.06, 0.58, 0, 0.30, 0), colorHex: DARK_CHASSIS, tintMask: 0 },
      ]);
    }
  }
}

export interface ItemShapeMaterialSpec {
  roughness: number;
  metalness: number;
}

const DEFAULT_MAT_SPEC: ItemShapeMaterialSpec = { roughness: 0.48, metalness: 0.42 };

const SHAPE_MATERIAL_SPECS: Readonly<Partial<Record<CapytorioItemShape, ItemShapeMaterialSpec>>> = {
  ore: { roughness: 0.88, metalness: 0.14 },
  crystal: { roughness: 0.24, metalness: 0.22 },
  asteroid_chunk: { roughness: 0.86, metalness: 0.25 },
  seed: { roughness: 0.72, metalness: 0.04 },
  wood_log: { roughness: 0.88, metalness: 0.02 },
  fruit: { roughness: 0.52, metalness: 0.04 },
  fish: { roughness: 0.38, metalness: 0.12 },
  pup: { roughness: 0.76, metalness: 0.02 },
  plate: { roughness: 0.36, metalness: 0.68 },
  steel_beam: { roughness: 0.40, metalness: 0.65 },
  gear: { roughness: 0.34, metalness: 0.74 },
  rod: { roughness: 0.38, metalness: 0.70 },
  coil: { roughness: 0.32, metalness: 0.76 },
  circuit: { roughness: 0.42, metalness: 0.26 },
  brick: { roughness: 0.90, metalness: 0.05 },
  soil_tile: { roughness: 0.92, metalness: 0.02 },
  barrel: { roughness: 0.48, metalness: 0.48 },
  flask: { roughness: 0.20, metalness: 0.08 },
  science: { roughness: 0.18, metalness: 0.10 },
  battery: { roughness: 0.44, metalness: 0.46 },
  fuel_cell: { roughness: 0.34, metalness: 0.48 },
  engine: { roughness: 0.46, metalness: 0.54 },
  bee_bot: { roughness: 0.40, metalness: 0.22 },
  module: { roughness: 0.38, metalness: 0.34 },
  ammo: { roughness: 0.46, metalness: 0.56 },
  shell: { roughness: 0.36, metalness: 0.66 },
  rocket_ammo: { roughness: 0.40, metalness: 0.48 },
  gun: { roughness: 0.44, metalness: 0.58 },
  grenade: { roughness: 0.60, metalness: 0.36 },
  armor: { roughness: 0.46, metalness: 0.52 },
  capsule: { roughness: 0.26, metalness: 0.16 },
  planner: { roughness: 0.64, metalness: 0.08 },
  belt_item: { roughness: 0.50, metalness: 0.34 },
  underground_item: { roughness: 0.48, metalness: 0.38 },
  splitter_item: { roughness: 0.48, metalness: 0.38 },
  inserter_item: { roughness: 0.42, metalness: 0.48 },
  solar_panel_item: { roughness: 0.26, metalness: 0.38 },
  wall_item: { roughness: 0.86, metalness: 0.08 },
  kennel_item: { roughness: 0.78, metalness: 0.06 },
  beeport_item: { roughness: 0.54, metalness: 0.24 },
};

export function getItemShapeMaterialSpec(shape: CapytorioItemShape): ItemShapeMaterialSpec {
  return SHAPE_MATERIAL_SPECS[shape] ?? DEFAULT_MAT_SPEC;
}

const HIGH_TRAFFIC_SHAPES = new Set<CapytorioItemShape>([
  'ore',
  'plate',
  'gear',
  'circuit',
  'science',
  'coil',
  'brick',
  'steel_beam',
  'belt_item',
  'inserter_item',
  'crystal',
  'fruit',
  'wood_log',
  'rod',
]);

const MID_TRAFFIC_SHAPES = new Set<CapytorioItemShape>([
  'battery',
  'fuel_cell',
  'engine',
  'barrel',
  'flask',
  'module',
  'ammo',
  'shell',
  'rocket_ammo',
  'grenade',
  'bee_bot',
  'asteroid_chunk',
  'seed',
  'soil_tile',
  'underground_item',
  'splitter_item',
  'pipe_item',
  'rail_item',
  'wall_item',
  'chest_item',
  'electric_pole_item',
]);

/**
 * Tiered initial per-shape InstancedMesh pool capacities keeping startup GPU buffer memory
 * compact on mobile devices; `Capytorio3DRenderer` dynamically grows any pool on demand
 * (power-of-2 doubling up to `MAX_DYNAMIC_ITEM_SHAPE_CAPACITY`) when dense megabases exceed
 * the initial capacity.
 */
export function getItemShapePoolCapacity(shape: CapytorioItemShape): number {
  if (HIGH_TRAFFIC_SHAPES.has(shape)) return 2048;
  if (MID_TRAFFIC_SHAPES.has(shape)) return 512;
  return 256;
}

/**
 * Creates a PBR material supporting per-vertex `color` + `aTintMask` blended with
 * Three.js `instanceColor` (for InstancedMesh belt/spilled/stolen items) so fixed dark/steel/glass
 * sub-parts and dynamic tier/item colors render together in a single draw call.
 */
export function createMultiToneInstancedItemMaterial(
  shape: CapytorioItemShape
): THREE.MeshStandardMaterial {
  const spec = getItemShapeMaterialSpec(shape);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: spec.roughness,
    metalness: spec.metalness,
    envMapIntensity: 0.52,
  });
  mat.customProgramCacheKey = () => 'capy-multitone-instanced-item-v1';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <color_pars_vertex>',
        'attribute float aTintMask;\n#include <color_pars_vertex>'
      )
      .replace(
        '#include <color_vertex>',
        `
#if defined( USE_COLOR_ALPHA )
  vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
  vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
  vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, aTintMask );
#endif
`
      );
  };
  return mat;
}

/**
 * Creates a cached multi-tone PBR material for non-instanced inserter-held items,
 * applying `uItemTint` strictly where `aTintMask > 0` so held items match on-belt items 1:1.
 */
export function createMultiToneHeldItemMaterial(colorHex: number): THREE.MeshStandardMaterial {
  const tintColor = new THREE.Color(colorHex);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.46,
    metalness: 0.34,
    envMapIntensity: 0.5,
  });
  mat.customProgramCacheKey = () => 'capy-multitone-held-item-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uItemTint = { value: tintColor };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <color_pars_vertex>',
        'attribute float aTintMask;\nuniform vec3 uItemTint;\n#include <color_pars_vertex>'
      )
      .replace(
        '#include <color_vertex>',
        `
vColor = vec3( 1.0 );
#ifdef USE_COLOR
  vColor *= color;
#endif
vColor.xyz *= mix( vec3( 1.0 ), uItemTint, aTintMask );
`
      );
  };
  return mat;
}
