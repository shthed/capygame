/**
 * Pure procedural Three.js geometries, sculpted cliff meshes, conveyor belt decks,
 * canvas PBR textures, and static machine matrix freezer extracted from CapytorioMeshBuilder.
 */
import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  type CapytorioDirection,
} from '../core/CapytorioData';

export const BELT_SURFACE_Y = 0.145;
export const INSERTER_UPPER_ARM_LEN = 1.65;
export const INSERTER_FOREARM_LEN = 1.70;
export const INSERTER_SHOULDER_Y = 0.60;
export const LONG_INSERTER_REACH_SCALE = 1.66;
export const TERRAIN_DECK_BASE_TILES = 128;

const _animPartSetScratch = new Set<THREE.Object3D>();

export function freezeStaticMachineGroupMatrices(group: THREE.Group): void {
  _animPartSetScratch.clear();
  const ud = group.userData;
  const addPart = (p: unknown) => {
    if (p && typeof p === 'object' && 'isObject3D' in (p as object)) {
      _animPartSetScratch.add(p as THREE.Object3D);
    }
  };
  addPart(ud.spinPart);
  if (ud.spinSway && ud.spinPart && typeof ud.spinPart === 'object' && 'children' in (ud.spinPart as object)) {
    const ch = (ud.spinPart as THREE.Object3D).children;
    for (let i = 0; i < ch.length; i++) addPart(ch[i]);
  }
  addPart(ud.gearA);
  addPart(ud.gearB);
  addPart(ud.pressHead);
  addPart(ud.flywheel);
  addPart(ud.gateLeaf);
  addPart(ud.switchBlade);
  addPart(ud.labRingA);
  addPart(ud.labRingB);
  addPart(ud.nuclearCore);
  addPart(ud.siloRocketGroup);
  addPart(ud.splitRotorL);
  addPart(ud.splitRotorR);
  addPart(ud.ladleTrolley);
  addPart(ud.thrusterPlume);
  addPart(ud.refineryFlare);
  const steamPuffs = ud.steamPuffs as THREE.Object3D[] | undefined;
  if (steamPuffs) {
    for (let i = 0; i < steamPuffs.length; i++) addPart(steamPuffs[i]);
  }
  const fireflyMotes = ud.fireflyMotes as THREE.Object3D[] | undefined;
  if (fireflyMotes) {
    for (let i = 0; i < fireflyMotes.length; i++) addPart(fireflyMotes[i]);
  }
  const solarTiltHeads = ud.solarTiltHeads as THREE.Object3D[] | undefined;
  if (solarTiltHeads) {
    for (let i = 0; i < solarTiltHeads.length; i++) addPart(solarTiltHeads[i]);
  }
  // Note: inserter joints (turret/shoulderPivot/elbowPivot/wristPivot/heldMount/jawL/jawR) are
  // explicitly updated via updateMatrix() only when IK pose changes; keep sentry turret auto-updating.
  if (ud.isSentryTurret) {
    addPart(ud.turret);
  }
  const roboDrones = ud.roboDrones as THREE.Object3D[] | undefined;
  if (roboDrones) {
    for (let i = 0; i < roboDrones.length; i++) addPart(roboDrones[i]);
  }
  group.traverse((obj) => {
    obj.updateMatrix();
    if (!_animPartSetScratch.has(obj)) {
      obj.matrixAutoUpdate = false;
    }
  });
  _animPartSetScratch.clear();
}

export function dirToRotY(dir: CapytorioDirection): number {
  return -dir * (Math.PI * 0.5);
}

export function hashTile(gx: number, gz: number): number {
  let h = (gx * 374761393 + gz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

export function mergeSimpleIndexedGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const partIdx = part.index;
    totalVerts += part.attributes.position.count;
    totalIndices += partIdx ? partIdx.count : part.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (let p = 0; p < parts.length; p++) {
    const g = parts[p];
    const posAttr = g.attributes.position;
    const normAttr = g.attributes.normal;
    const uvAttr = g.attributes.uv;
    positions.set(posAttr.array as Float32Array, vOffset * 3);
    if (normAttr) normals.set(normAttr.array as Float32Array, vOffset * 3);
    if (uvAttr) uvs.set(uvAttr.array as Float32Array, vOffset * 2);

    const gIdx = g.index;
    if (gIdx) {
      const idxArr = gIdx.array;
      for (let k = 0; k < idxArr.length; k++) {
        indices[iOffset + k] = idxArr[k] + vOffset;
      }
      iOffset += idxArr.length;
    } else {
      for (let k = 0; k < posAttr.count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += posAttr.count;
    }
    vOffset += posAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

export function groundGeometryBottomAtZero(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  return geo;
}

/**
 * Sculpted 3-tier stratified 3D cliff escarpment block with angular geological rock faces,
 * recessed bedding strata ledges, flared buttress base (extends to y = -0.35 for gap-free
 * anchoring into slopes), overhanging cornice rim, and baked crevice/ledge vertex shading.
 * Normalized vertical span: `[0 .. 1]` (anchored base down to `-0.35`, crest top at `+1.0`).
 */
export function createSculptedCliffEscarpmentGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfW = CAPYTORIO_TILE_SIZE * 0.62;

  // 1. Deeply anchored flared sedimentary base apron (buried below lower ground)
  const lower = new THREE.CylinderGeometry(halfW * 1.06, halfW * 1.38, 0.72, 9, 2, false);
  lower.rotateY(0.24);
  lower.translate(0, 0.08, 0.14);
  parts.push(lower);

  // 2. Craggy middle rock stratum shifted slightly outward toward exposed face (+Z)
  const mid = new THREE.CylinderGeometry(halfW * 0.96, halfW * 1.12, 0.42, 9, 2, false);
  mid.rotateY(0.58);
  mid.translate(0.08, 0.56, 0.06);
  parts.push(mid);

  // 3. Steeply beveled upper rocky cliff shoulder that tucks seamlessly beneath the elevated groundDeck rim
  const upper = new THREE.CylinderGeometry(halfW * 0.44, halfW * 1.04, 0.34, 9, 1, false);
  upper.rotateY(0.18);
  upper.translate(-0.04, 0.84, -0.04);
  parts.push(upper);

  // 4. Sculpted protruding angular rock buttresses along the exposed +Z escarpment wall
  const ribL = new THREE.DodecahedronGeometry(0.68, 1);
  ribL.scale(0.95, 1.05, 0.78);
  ribL.translate(-0.68, 0.36, 0.86);
  parts.push(ribL);

  const ribC = new THREE.DodecahedronGeometry(0.62, 1);
  ribC.scale(1.12, 0.88, 0.76);
  ribC.translate(0.06, 0.54, 0.92);
  parts.push(ribC);

  const ribR = new THREE.DodecahedronGeometry(0.64, 1);
  ribR.scale(0.92, 0.98, 0.74);
  ribR.translate(0.72, 0.30, 0.78);
  parts.push(ribR);

  const merged = mergeSimpleIndexedGeometries(parts);
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const angle = Math.atan2(vz, vx);
    const radial = Math.hypot(vx, vz);
    // Multi-frequency geological fracturing and horizontal sedimentary strata shelves
    const fracture =
      Math.sin(angle * 3.0 + vy * 6.4) * 0.13 +
      Math.cos(angle * 5.0 - vy * 4.1) * 0.09 +
      Math.sin(vx * 2.1 - vz * 1.9 + vy * 3.0) * 0.06;
    if (radial > 0.2) {
      const topTaper = vy > 0.88 ? 0.45 : 1.0;
      const scaleR = 1.0 + fracture * topTaper;
      pos.setX(i, vx * scaleR);
      pos.setZ(i, vz * scaleR);
    }

    // Stratified sedimentary color bands: darker recessed crevices, sunlit ochre/limestone ridges
    const h01 = Math.max(0, Math.min(1, (vy + 0.32) / 1.32));
    const strataWave = Math.sin(vy * 18.0 + fracture * 3.0);
    const strataBand = strataWave > 0.25 ? 1.08 : strataWave < -0.35 ? 0.76 : 0.94;
    const creviceAO = 0.58 + 0.42 * h01;
    const shade = Math.max(0.38, Math.min(1.12, creviceAO * strataBand));
    colArr[i * 3] = shade;
    colArr[i * 3 + 1] = shade * (0.95 + 0.04 * h01);
    colArr[i * 3 + 2] = shade * (0.88 + 0.05 * h01);
  }
  pos.needsUpdate = true;
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Weathered jagged rim-rock outcrop cluster placed sporadically along exposed cliff shoulders
 * to break up silhouettes organically while letting the continuous biome-textured groundDeck
 * form the seamless sunlit plateau top.
 */
export function createSculptedCliffMesaCapGeometry(): THREE.BufferGeometry {
  const c1 = new THREE.DodecahedronGeometry(0.58, 1);
  c1.scale(1.32, 0.54, 0.92);
  c1.translate(-0.24, 0.12, 0.12);

  const c2 = new THREE.DodecahedronGeometry(0.46, 1);
  c2.scale(1.15, 0.62, 0.88);
  c2.translate(0.48, 0.15, -0.06);

  const c3 = new THREE.DodecahedronGeometry(0.36, 0);
  c3.scale(1.25, 0.46, 1.05);
  c3.translate(0.08, 0.08, 0.44);

  const merged = mergeSimpleIndexedGeometries([c1, c2, c3]);
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      1.0 +
      Math.sin(vx * 3.7 + vz * 2.9) * 0.08 +
      Math.cos(vy * 5.3 - vx * 2.1) * 0.06;
    pos.setX(i, vx * n);
    pos.setZ(i, vz * n);
    const topBoost = Math.max(0, Math.min(1, (vy + 0.15) / 0.55));
    const shade = 0.68 + 0.36 * topBoost;
    colArr[i * 3] = shade;
    colArr[i * 3 + 1] = shade * 0.97;
    colArr[i * 3 + 2] = shade * 0.92;
  }
  pos.needsUpdate = true;
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Clustered angular talus boulders and fallen rock scree nestled at the exposed lower foot
 * of outward-facing cliff walls.
 */
export function createSculptedCliffScreeGeometry(): THREE.BufferGeometry {
  const b1 = new THREE.DodecahedronGeometry(0.42, 0);
  b1.scale(1.25, 0.68, 1.05);
  b1.translate(-0.55, 0.16, 0.08);
  const b2 = new THREE.DodecahedronGeometry(0.32, 0);
  b2.scale(1.12, 0.62, 1.18);
  b2.translate(0.46, 0.12, 0.22);
  const b3 = new THREE.DodecahedronGeometry(0.24, 0);
  b3.scale(1.3, 0.54, 0.92);
  b3.translate(0.05, 0.09, -0.18);
  const merged = mergeSimpleIndexedGeometries([b1, b2, b3]);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Industrial steel conveyor scoop bucket (`U`-shaped elevator flight with back wall, bottom
 * cradle lip, left/right side cheeks, and center lane divider) that sprouts and grows out of
 * uphill belts as miner pits deepen and ramps get steeper.
 * Oriented so `-Z` is forward uphill travel direction and `y = 0` sits flush on `BELT_SURFACE_Y`.
 */
export function createBeltBucketScoopGeometry(): THREE.BufferGeometry {
  const bucketW = CAPYTORIO_TILE_SIZE * 0.74;
  const backWall = new THREE.BoxGeometry(bucketW, 0.42, 0.075);
  backWall.rotateX(-0.22);
  backWall.translate(0, 0.20, 0.12);

  const bottomScoop = new THREE.BoxGeometry(bucketW, 0.045, 0.34);
  bottomScoop.translate(0, 0.024, -0.02);

  const cheekL = new THREE.BoxGeometry(0.065, 0.34, 0.34);
  cheekL.translate(-bucketW * 0.5 + 0.032, 0.17, -0.01);

  const cheekR = new THREE.BoxGeometry(0.065, 0.34, 0.34);
  cheekR.translate(bucketW * 0.5 - 0.032, 0.17, -0.01);

  const midRib = new THREE.BoxGeometry(0.05, 0.28, 0.30);
  midRib.translate(0, 0.14, 0.0);

  const frontLip = new THREE.BoxGeometry(bucketW, 0.09, 0.055);
  frontLip.translate(0, 0.065, -0.17);

  const merged = mergeSimpleIndexedGeometries([
    backWall,
    bottomScoop,
    cheekL,
    cheekR,
    midRib,
    frontLip,
  ]);
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    if (vy > 0.31) {
      colArr[i * 3] = 0.98;
      colArr[i * 3 + 1] = 0.78;
      colArr[i * 3 + 2] = 0.18;
    } else {
      const shade = 0.42 + vy * 0.55;
      colArr[i * 3] = shade * 0.92;
      colArr[i * 3 + 1] = shade * 0.96;
      colArr[i * 3 + 2] = shade * 1.04;
    }
  }
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Procedural beveled toothed spur gear lying flat around the Y axis (centered at y = 0).
 */
export function createSpurGearGeometry(
  teeth: number,
  outerR: number,
  rootR: number,
  holeR: number,
  depth: number
): THREE.BufferGeometry {
  const step = (Math.PI * 2) / teeth;
  const s = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.2;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.68;
    const a4 = a0 + step * 0.8;
    if (i === 0) s.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    else s.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    s.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    s.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    s.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    s.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  s.closePath();
  if (holeR > 0.01) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  const gearBody = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: Math.min(0.02, depth * 0.16),
    bevelSize: Math.min(0.016, (outerR - rootR) * 0.16),
    bevelSegments: 1,
  });
  gearBody.rotateX(Math.PI * 0.5);
  gearBody.translate(0, depth * 0.5, 0);

  const hub = new THREE.CylinderGeometry(
    Math.max(holeR + 0.05, rootR * 0.42),
    Math.max(holeR + 0.06, rootR * 0.48),
    depth * 1.45,
    10
  );
  return mergeSimpleIndexedGeometries([gearBody, hub]);
}

/**
 * Chamfered industrial hull block standing upright along Y, centered at (0, 0, 0).
 */
export function createChamferedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  chamfer: number
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const c = Math.min(chamfer, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + c, -hd);
  s.lineTo(hw - c, -hd);
  s.lineTo(hw, -hd + c);
  s.lineTo(hw, hd - c);
  s.lineTo(hw - c, hd);
  s.lineTo(-hw + c, hd);
  s.lineTo(-hw, hd - c);
  s.lineTo(-hw, -hd + c);
  s.closePath();
  const bevel = Math.min(0.035, height * 0.12, c * 0.6);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.04, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cy = (geo.boundingBox.min.y + geo.boundingBox.max.y) * 0.5;
    geo.translate(0, -cy, 0);
  }
  return geo;
}

export function createBrushedSteelTexture(
  baseHex: string,
  streakHex: string,
  seamHex: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle multi-tone mottled industrial patina across each plate
  for (let i = 0; i < 64; i++) {
    const x = (i * 53 + (i % 7) * 19) % 256;
    const y = (i * 97 + (i % 5) * 23) % 256;
    const r = 14 + (i % 24);
    ctx.fillStyle = i % 2 === 0 ? seamHex : streakHex;
    ctx.globalAlpha = i % 2 === 0 ? 0.06 : 0.04;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine directional brushed-metal streaks (both bright grain and dark micro-scratches)
  for (let i = 0; i < 560; i++) {
    const x = (i * 73) % 256;
    const y = (i * 197 + (i % 7) * 11) % 256;
    const w = 16 + ((i * 29) % 54);
    ctx.fillStyle = i % 3 === 0 ? seamHex : streakHex;
    ctx.globalAlpha = i % 3 === 0 ? 0.09 + (i % 4) * 0.02 : 0.06 + (i % 5) * 0.018;
    ctx.fillRect(x, y, w, i % 5 === 0 ? 1.5 : 1);
  }
  ctx.globalAlpha = 1;

  // 2x2 beveled industrial steel plates with recessed grime halo & highlight lip
  const panels = [
    [0, 0],
    [128, 0],
    [0, 128],
    [128, 128],
  ];
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    // Soft ambient-occlusion shadow inside each seam edge
    const edgeGradTop = ctx.createLinearGradient(px, py, px, py + 12);
    edgeGradTop.addColorStop(0, 'rgba(9, 13, 21, 0.24)');
    edgeGradTop.addColorStop(1, 'rgba(9, 13, 21, 0)');
    ctx.fillStyle = edgeGradTop;
    ctx.fillRect(px + 2, py + 2, 124, 10);

    const edgeGradBot = ctx.createLinearGradient(px, py + 128, px, py + 116);
    edgeGradBot.addColorStop(0, 'rgba(9, 13, 21, 0.28)');
    edgeGradBot.addColorStop(1, 'rgba(9, 13, 21, 0)');
    ctx.fillStyle = edgeGradBot;
    ctx.fillRect(px + 2, py + 116, 124, 10);

    // Subtle brushed highlight bevel along upper-left edge
    ctx.strokeStyle = streakHex;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 3, py + 124);
    ctx.lineTo(px + 3, py + 3);
    ctx.lineTo(px + 124, py + 3);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Deep plate seam grooves
  ctx.strokeStyle = seamHex;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(1.25, 1.25, 253.5, 253.5);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  // Recessed rivet bolts with dark washers and subtle specular crown
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    const pts = [
      [px + 12, py + 12],
      [px + 116, py + 12],
      [px + 12, py + 116],
      [px + 116, py + 116],
    ];
    for (let r = 0; r < pts.length; r++) {
      ctx.fillStyle = 'rgba(9, 13, 21, 0.42)';
      ctx.beginPath();
      ctx.arc(pts[r][0] + 0.8, pts[r][1] + 0.8, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = seamHex;
      ctx.beginPath();
      ctx.arc(pts[r][0], pts[r][1], 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = streakHex;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(pts[r][0] - 0.8, pts[r][1] - 0.8, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createPaintedEnamelOverlayTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Neutral-bright satin enamel base multiplied cleanly by machine accent colors
  ctx.fillStyle = '#dde2e8';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle powder-coat micro-stipple & brushed wear grain
  for (let i = 0; i < 650; i++) {
    const x = (i * 83 + (i % 7) * 13) % 256;
    const y = (i * 157 + (i % 5) * 17) % 256;
    const v = i % 3 === 0 ? 196 + (i % 18) : 226 + (i % 20);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(x, y, i % 4 === 0 ? 18 : 3, 2);
  }
  ctx.globalAlpha = 1;

  // Soft panel seam shading (2x2 riveted enameled hull plates)
  const panels = [
    [0, 0],
    [128, 0],
    [0, 128],
    [128, 128],
  ];
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    // Subtle dark recessed edge shadow
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.24)';
    ctx.lineWidth = 3;
    ctx.strokeRect(px + 1.5, py + 1.5, 125, 125);
    // Faint warm-white highlight along upper bevel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 123);
    ctx.lineTo(px + 4, py + 4);
    ctx.lineTo(px + 123, py + 4);
    ctx.stroke();

    // Painted corner fasteners
    const pts = [
      [px + 12, py + 12],
      [px + 116, py + 12],
      [px + 12, py + 116],
      [px + 116, py + 116],
    ];
    for (let r = 0; r < pts.length; r++) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.beginPath();
      ctx.arc(pts[r][0] + 0.6, pts[r][1] + 0.6, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.beginPath();
      ctx.arc(pts[r][0] - 0.6, pts[r][1] - 0.6, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createIndustrialPlateBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#848484';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle brushed metal micro-grain
  for (let i = 0; i < 480; i++) {
    const x = (i * 89) % 256;
    const y = (i * 151) % 256;
    const v = 108 + ((i * 23) % 44);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 20 + (i % 36), 1.2);
  }

  // Subtle raised plate bevel framing recessed seams
  const panels = [
    [0, 0],
    [128, 0],
    [0, 128],
    [128, 128],
  ];
  ctx.strokeStyle = '#9c9c9c';
  ctx.lineWidth = 2;
  for (let p = 0; p < panels.length; p++) {
    ctx.strokeRect(panels[p][0] + 4, panels[p][1] + 4, 120, 120);
  }

  // Deep recessed plate seams
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(1.5, 1.5, 253, 253);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  // Raised dome rivet bumps with recessed washer moat
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    const pts = [
      [px + 12, py + 12],
      [px + 116, py + 12],
      [px + 12, py + 116],
      [px + 116, py + 116],
    ];
    for (let r = 0; r < pts.length; r++) {
      ctx.fillStyle = '#404040';
      ctx.beginPath();
      ctx.arc(pts[r][0], pts[r][1], 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e2e2';
      ctx.beginPath();
      ctx.arc(pts[r][0], pts[r][1], 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createHazardStripeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 256);

  // Bold 45-degree black industrial warning stripes
  ctx.fillStyle = '#1e293b';
  const stripeW = 32;
  for (let offset = -256; offset < 512; offset += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + stripeW, 0);
    ctx.lineTo(offset + stripeW - 256, 256);
    ctx.lineTo(offset - 256, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle industrial wear speckles
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 160; i++) {
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 3, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.anisotropy = 4;
  return tex;
}

export function createKilnBrickTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Dark mortar base
  ctx.fillStyle = '#292524';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rowH = 256 / rows;
  const colW = 256 / cols;
  const brickTones = ['#6b5c52', '#78665a', '#5e524b', '#826b5c', '#63564e'];

  for (let r = 0; r < rows; r++) {
    const xShift = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + xShift;
      const by = r * rowH;
      const tone = brickTones[(r * 7 + c * 3 + 12) % brickTones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(bx + 2.5, by + 2.5, colW - 5, rowH - 5);
      // Warm kiln-fired top highlight
      ctx.fillStyle = 'rgba(255, 224, 190, 0.10)';
      ctx.fillRect(bx + 3, by + 3, colW - 6, 4);
      // Soot shading along lower edge
      ctx.fillStyle = 'rgba(18, 14, 12, 0.18)';
      ctx.fillRect(bx + 3, by + rowH - 7, colW - 6, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  return tex;
}

export function createKilnBrickBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Recessed mortar joints
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rowH = 256 / rows;
  const colW = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const xShift = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + xShift;
      const by = r * rowH;
      const shade = 188 + ((r * 13 + c * 17 + 40) % 36);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createSolarCellTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep photovoltaic blue wafer background
  ctx.fillStyle = '#173ca8';
  ctx.fillRect(0, 0, 128, 128);
  const cells = 4;
  const cellW = 128 / cells;
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const x = c * cellW;
      const y = r * cellW;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#1d4ed8' : '#1e40af';
      ctx.fillRect(x + 2, y + 2, cellW - 4, cellW - 4);
      // Subtle diagonal crystal sheen
      ctx.fillStyle = 'rgba(147, 197, 253, 0.14)';
      ctx.fillRect(x + 3, y + 3, cellW - 6, 5);
      // Fine silver collector busbars
      ctx.fillStyle = 'rgba(203, 213, 225, 0.55)';
      ctx.fillRect(x + cellW * 0.33, y + 2, 1.2, cellW - 4);
      ctx.fillRect(x + cellW * 0.67, y + 2, 1.2, cellW - 4);
    }
  }
  // Crisp silver cell grid seams
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  for (let i = 0; i <= cells; i++) {
    const p = i * cellW;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 128);
    ctx.moveTo(0, p);
    ctx.lineTo(128, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  return tex;
}

export function createWoodGrainTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(0, 0, 128, 128);
  const planks = 4;
  const plankH = 128 / planks;
  const plankTones = ['#925e2e', '#7e4f24', '#8b5728', '#996432'];
  for (let p = 0; p < planks; p++) {
    const y = p * plankH;
    ctx.fillStyle = plankTones[p % plankTones.length];
    ctx.fillRect(0, y + 1, 128, plankH - 2);
    // Warm woodgrain streaks
    for (let g = 0; g < 6; g++) {
      ctx.fillStyle = g % 2 === 0 ? 'rgba(69, 34, 12, 0.16)' : 'rgba(254, 215, 170, 0.10)';
      ctx.fillRect(0, y + 3 + g * 4.5, 128, 2);
    }
    // Plank groove seam
    ctx.fillStyle = 'rgba(42, 22, 8, 0.55)';
    ctx.fillRect(0, y, 128, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createConcreteMasonryTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#7c8796';
  ctx.fillRect(0, 0, 128, 128);
  // Subtle aggregate speckle
  for (let i = 0; i < 240; i++) {
    const x = (i * 47) % 128;
    const y = (i * 83 + Math.floor(i / 8) * 19) % 128;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.10)';
    ctx.fillRect(x, y, 2, 2);
  }
  // Poured-concrete panel expansion joints
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 62, 62);
  ctx.strokeRect(65, 1, 62, 62);
  ctx.strokeRect(1, 65, 62, 62);
  ctx.strokeRect(65, 65, 62, 62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  return tex;
}

export function createFactorioBeltSurfaceTexture(
  chevronHex: string,
  chevronHighlightHex: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep vulcanized charcoal-slate rubber conveyor base (high contrast for both Coal and metallic items)
  ctx.fillStyle = '#353c47';
  ctx.fillRect(0, 0, 512, 512);

  // Two distinct parallel belt track lanes (Left Lane 26..236, Right Lane 276..486)
  ctx.fillStyle = '#2b313b';
  ctx.fillRect(26, 0, 210, 512);
  ctx.fillRect(276, 0, 210, 512);

  // Subtle worn center tracks inside each lane
  ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.fillRect(72, 0, 118, 512);
  ctx.fillRect(322, 0, 118, 512);

  // Fine rubber grain speckles across belt lanes
  for (let i = 0; i < 480; i++) {
    const lx = i % 2 === 0 ? 30 + ((i * 53) % 200) : 280 + ((i * 53) % 200);
    const ly = (i * 137) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(15, 23, 42, 0.25)' : 'rgba(203, 213, 225, 0.07)';
    ctx.fillRect(lx, ly, 3, 2);
  }

  // Recessed dark center spine groove & dark steel outer flange channels
  ctx.fillStyle = '#171c24';
  ctx.fillRect(239, 0, 34, 512);
  ctx.fillRect(0, 0, 22, 512);
  ctx.fillRect(490, 0, 22, 512);

  // Center brushed-steel divider seam down center
  ctx.fillStyle = '#526074';
  ctx.fillRect(252, 0, 8, 512);

  // Tactile Factorio conveyor tread cross-slats & compact edge ticks (8 seamless repeats per tile)
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    ctx.fillStyle = '#1a2029';
    ctx.fillRect(22, y, 217, 6);
    ctx.fillRect(273, y, 217, 6);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.11)';
    ctx.fillRect(22, y + 6, 217, 2);
    ctx.fillRect(273, y + 6, 217, 2);
    // Subtle dark shadow before next slat
    ctx.fillStyle = 'rgba(9, 13, 21, 0.18)';
    ctx.fillRect(22, y + 58, 217, 6);
    ctx.fillRect(273, y + 58, 217, 6);

    // Compact Factorio tier-colored edge ticks along outer belt lip
    ctx.fillStyle = chevronHex;
    ctx.fillRect(4, y + 18, 11, 20);
    ctx.fillRect(497, y + 18, 11, 20);
  }

  // Crisp Factorio-style chevrons (8 per tile repeat) pointing forward toward y=0 (-Z / curve tangent)
  const drawChevron = (cx: number, cy: number, halfW: number, height: number, thick: number) => {
    ctx.fillStyle = 'rgba(9, 13, 21, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - height * 0.5 + 3);
    ctx.lineTo(cx + halfW, cy + height * 0.35 + 3);
    ctx.lineTo(cx + halfW, cy + height * 0.35 + thick + 3);
    ctx.lineTo(cx, cy - height * 0.5 + thick + 3);
    ctx.lineTo(cx - halfW, cy + height * 0.35 + thick + 3);
    ctx.lineTo(cx - halfW, cy + height * 0.35 + 3);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = chevronHex;
    ctx.beginPath();
    ctx.moveTo(cx, cy - height * 0.5);
    ctx.lineTo(cx + halfW, cy + height * 0.35);
    ctx.lineTo(cx + halfW, cy + height * 0.35 + thick);
    ctx.lineTo(cx, cy - height * 0.5 + thick);
    ctx.lineTo(cx - halfW, cy + height * 0.35 + thick);
    ctx.lineTo(cx - halfW, cy + height * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = chevronHighlightHex;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };

  for (let rep = 0; rep < 8; rep++) {
    const cy = rep * 64 + 32;
    drawChevron(131, cy, 38, 22, 10);
    drawChevron(381, cy, 38, 22, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  return tex;
}

export function createFactorioBeltBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#929292';
  ctx.fillRect(0, 0, 256, 256);

  // Recessed center divider channel & outer edges
  ctx.fillStyle = '#2d2d2d';
  ctx.fillRect(119, 0, 18, 256);
  ctx.fillRect(0, 0, 11, 256);
  ctx.fillRect(245, 0, 11, 256);

  // Raised ribbed slats matching the 8x repeat of the belt albedo
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    ctx.fillStyle = '#2c2c2c';
    ctx.fillRect(11, y, 108, 4);
    ctx.fillRect(137, y, 108, 4);
    ctx.fillStyle = '#bdbdbd';
    ctx.fillRect(11, y + 4, 108, 3);
    ctx.fillRect(137, y + 4, 108, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  return tex;
}

/**
 * Procedural 90° Factorio curved belt ribbon deck whose UV.x spans cross-section [0..1]
 * and UV.y spans true center-arc distance divided by CAPYTORIO_TILE_SIZE so scroll velocity
 * matches Straight belts 1:1 in world m/s.
 */
export function createCurvedBeltDeckGeometry(
  side: 'left' | 'right',
  halfWidth: number,
  yHeight: number
): THREE.BufferGeometry {
  const segs = 14;
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  const rCenter = halfTile;
  const rInner = Math.max(0.12, rCenter - halfWidth);
  const rOuter = rCenter + halfWidth;
  const pivotX = side === 'left' ? -halfTile : halfTile;
  const pivotZ = -halfTile;
  const vMax = (Math.PI * 0.5 * rCenter) / CAPYTORIO_TILE_SIZE; // ~0.7854

  const vertCount = (segs + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(segs * 6);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0 (side entrance) -> 1 (-Z exit)
    const theta = (1 - t) * (Math.PI * 0.5);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const vCoord = t * vMax;

    // U = 0 (left track), U = 1 (right track)
    const rU0 = side === 'left' ? rInner : rOuter;
    const rU1 = side === 'left' ? rOuter : rInner;

    const x0 = side === 'left' ? pivotX + rU0 * cosT : pivotX - rU0 * cosT;
    const z0 = pivotZ + rU0 * sinT;
    const x1 = side === 'left' ? pivotX + rU1 * cosT : pivotX - rU1 * cosT;
    const z1 = pivotZ + rU1 * sinT;

    const vi = i * 2;
    positions[vi * 3] = x0;
    positions[vi * 3 + 1] = yHeight;
    positions[vi * 3 + 2] = z0;
    normals[vi * 3] = 0;
    normals[vi * 3 + 1] = 1;
    normals[vi * 3 + 2] = 0;
    uvs[vi * 2] = 0;
    uvs[vi * 2 + 1] = vCoord;

    positions[(vi + 1) * 3] = x1;
    positions[(vi + 1) * 3 + 1] = yHeight;
    positions[(vi + 1) * 3 + 2] = z1;
    normals[(vi + 1) * 3] = 0;
    normals[(vi + 1) * 3 + 1] = 1;
    normals[(vi + 1) * 3 + 2] = 0;
    uvs[(vi + 1) * 2] = 1;
    uvs[(vi + 1) * 2 + 1] = vCoord;

    if (i < segs) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      const ii = i * 6;
      // Both 'left' and 'right' parameterizations keep (b - a) x (c - a) pointing +Y (upward).
      indices[ii] = a;
      indices[ii + 1] = b;
      indices[ii + 2] = c;
      indices[ii + 3] = c;
      indices[ii + 4] = b;
      indices[ii + 5] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export function createCurvedArcBandGeometry(
  side: 'left' | 'right',
  radiusCenter: number,
  bandWidth: number,
  yBottom: number,
  yTop: number
): THREE.BufferGeometry {
  const segs = 14;
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  const pivotX = side === 'left' ? -halfTile : halfTile;
  const pivotZ = -halfTile;
  const rMin = Math.max(0.05, radiusCenter - bandWidth * 0.5);
  const rMax = radiusCenter + bandWidth * 0.5;
  // Ordering rA -> rB mirrors left/right identically to createCurvedBeltDeckGeometry so
  // every face shares identical CCW outward winding for both 'left' and 'right' curves.
  const rA = side === 'left' ? rMin : rMax;
  const rB = side === 'left' ? rMax : rMin;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    u0: number, v0: number, u1: number, v1: number
  ) => {
    const base = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(u0, v0, u1, v0, u0, v1, u1, v1);
    indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  };

  const ptX = (r: number, cosT: number) => (side === 'left' ? pivotX + r * cosT : pivotX - r * cosT);
  const ptZ = (r: number, sinT: number) => pivotZ + r * sinT;

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const theta0 = (1 - t0) * (Math.PI * 0.5);
    const theta1 = (1 - t1) * (Math.PI * 0.5);
    const c0 = Math.cos(theta0);
    const s0 = Math.sin(theta0);
    const c1 = Math.cos(theta1);
    const s1 = Math.sin(theta1);

    const ax0 = ptX(rA, c0);
    const az0 = ptZ(rA, s0);
    const bx0 = ptX(rB, c0);
    const bz0 = ptZ(rB, s0);
    const ax1 = ptX(rA, c1);
    const az1 = ptZ(rA, s1);
    const bx1 = ptX(rB, c1);
    const bz1 = ptZ(rB, s1);

    // Top face (+Y)
    pushQuad(ax0, yTop, az0, bx0, yTop, bz0, ax1, yTop, az1, bx1, yTop, bz1, 0, 1, 0, 0, t0, 1, t1);
    // Bottom face (-Y)
    pushQuad(ax0, yBottom, az0, ax1, yBottom, az1, bx0, yBottom, bz0, bx1, yBottom, bz1, 0, -1, 0, 0, t0, 1, t1);

    // Radial wall normals at midpoint angle
    const thetaMid = (theta0 + theta1) * 0.5;
    const cm = Math.cos(thetaMid);
    const sm = Math.sin(thetaMid);
    // Outward radial unit vector from pivot
    const radOutX = side === 'left' ? cm : -cm;
    const radOutZ = sm;
    // Wall along rB: outward for 'left' (rMax), inward toward pivot for 'right' (rMin)
    const nBx = side === 'left' ? radOutX : -radOutX;
    const nBz = side === 'left' ? radOutZ : -radOutZ;
    pushQuad(bx0, yTop, bz0, bx0, yBottom, bz0, bx1, yTop, bz1, bx1, yBottom, bz1, nBx, 0, nBz, 0, t0, 1, t1);
    // Wall along rA: inward toward pivot for 'left' (rMin), outward for 'right' (rMax)
    const nAx = -nBx;
    const nAz = -nBz;
    pushQuad(ax0, yTop, az0, ax1, yTop, az1, ax0, yBottom, az0, ax1, yBottom, az1, nAx, 0, nAz, 0, t0, 1, t1);

    // Start cap at t = 0 (theta = PI/2, facing backward away from arc entry)
    if (i === 0) {
      const capNx = side === 'left' ? -1 : 1;
      pushQuad(ax0, yTop, az0, ax0, yBottom, az0, bx0, yTop, bz0, bx0, yBottom, bz0, capNx, 0, 0, 0, 0, 1, 1);
    }
    // Exit cap at t = 1 (theta = 0, facing -Z exit)
    if (i === segs - 1) {
      pushQuad(ax1, yTop, az1, bx1, yTop, bz1, ax1, yBottom, az1, bx1, yBottom, bz1, 0, 0, -1, 0, 0, 1, 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export const UNDERGROUND_RAMP_DROP_M = 0.96;
export const UNDERGROUND_RAMP_SLOPE_RAD = Math.atan2(UNDERGROUND_RAMP_DROP_M, 1.6);

/**
 * Evaluates vertical offset and pitch angle `[yOffsetM, pitchRad]` for an item riding along an
 * underground belt entrance (`'input'`) or exit (`'output'`) tile (zero allocations).
 * - Entrance (`'input'`): flat open belt `p ∈ [0, 0.24]`, descending ramp `p ∈ [0.24, 0.88]`, deep shaft `p > 0.88`.
 * - Exit (`'output'`): deep shaft `p < 0.12`, ascending ramp `p ∈ [0.12, 0.76]`, flat open belt `p ∈ [0.76, 1.0]`.
 */
export function evalUndergroundBeltItemRampPose(
  role: 'input' | 'output',
  progress: number,
  outOffsetPitch: [number, number]
): void {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  if (role === 'input') {
    if (p <= 0.24) {
      outOffsetPitch[0] = 0;
      outOffsetPitch[1] = 0;
      return;
    }
    if (p >= 0.88) {
      outOffsetPitch[0] = -UNDERGROUND_RAMP_DROP_M;
      outOffsetPitch[1] = -UNDERGROUND_RAMP_SLOPE_RAD * 0.5;
      return;
    }
    const t = (p - 0.24) / (0.88 - 0.24);
    outOffsetPitch[0] = -t * UNDERGROUND_RAMP_DROP_M;
    // Smooth hinge blend near entry lip so items tip cleanly onto the descending ramp
    const hinge = t < 0.12 ? t / 0.12 : 1.0;
    outOffsetPitch[1] = -UNDERGROUND_RAMP_SLOPE_RAD * hinge;
    return;
  }

  // Exit ('output')
  if (p <= 0.12) {
    outOffsetPitch[0] = -UNDERGROUND_RAMP_DROP_M;
    outOffsetPitch[1] = UNDERGROUND_RAMP_SLOPE_RAD * 0.5;
    return;
  }
  if (p >= 0.76) {
    outOffsetPitch[0] = 0;
    outOffsetPitch[1] = 0;
    return;
  }
  const t = (p - 0.12) / (0.76 - 0.12);
  outOffsetPitch[0] = (t - 1.0) * UNDERGROUND_RAMP_DROP_M;
  const hinge = t > 0.88 ? (1.0 - t) / 0.12 : 1.0;
  outOffsetPitch[1] = UNDERGROUND_RAMP_SLOPE_RAD * hinge;
}

/**
 * Builds an upward-facing conveyor belt strip from `(zRear, yRear)` forward toward `(zFront, yFront)`
 * (`zRear > zFront`, traveling toward `-Z`) with continuous scrolling UVs matching `beltDeckGeo`.
 */
export function createConveyorDeckStripGeometry(
  width: number,
  zRear: number,
  yRear: number,
  zFront: number,
  yFront: number,
  vStart: number = 0
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const dz = zFront - zRear; // < 0
  const dy = yFront - yRear;
  const len = Math.hypot(dz, dy);
  const invLen = len > 1e-6 ? 1 / len : 1;
  const ny = -dz * invLen;
  const nz = dy * invLen;
  const vEnd = vStart + len / CAPYTORIO_TILE_SIZE;

  const positions = new Float32Array([
    -hw, yRear, zRear,
    hw, yRear, zRear,
    -hw, yFront, zFront,
    hw, yFront, zFront,
  ]);
  const normals = new Float32Array([
    0, ny, nz,
    0, ny, nz,
    0, ny, nz,
    0, ny, nz,
  ]);
  const uvs = new Float32Array([
    0, vStart,
    1, vStart,
    0, vEnd,
    1, vEnd,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  return geo;
}

/**
 * Builds a trapezoidal vertical cheek wall extruded along X (`thickness`), spanning `(z0..z1)`
 * from `y = 0` up to `(y0, y1)` so the underground belt hood slopes cleanly into the ground.
 */
export function createSlopedCheekWallGeometry(
  xCenter: number,
  thickness: number,
  zA: number,
  yA: number,
  zB: number,
  yB: number
): THREE.BufferGeometry {
  // Shape in 2D (xShape = z, yShape = y), then rotateY(-PI/2) so +xShape -> +Z and +zExtrude -> -X
  const minZ = Math.min(zA, zB);
  const maxZ = Math.max(zA, zB);
  const yAtMinZ = zA < zB ? yA : yB;
  const yAtMaxZ = zA < zB ? yB : yA;
  const shape = new THREE.Shape();
  shape.moveTo(minZ, 0);
  shape.lineTo(maxZ, 0);
  shape.lineTo(maxZ, yAtMaxZ);
  shape.lineTo(minZ, yAtMinZ);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 1,
  });
  // Center extrusion depth around 0, rotate so shape-X maps to world +Z and extrude-Z maps to world X
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.translate(xCenter, 0, 0);
  return geo;
}

export function createLushMeadowGrassTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Neutral-warm textured turf base multiplied by per-vertex biome colors
  // (keeps emerald meadow rich and sunlit sand / turquoise shores vibrant)
  ctx.fillStyle = '#dde3d5';
  ctx.fillRect(0, 0, 512, 512);

  // Soft multi-scale organic moss & clover dapples (wrapped seamlessly across edges)
  for (let i = 0; i < 140; i++) {
    const x = (i * 139 + (i % 9) * 29) % 512;
    const y = (i * 251 + (i % 7) * 31) % 512;
    const rad = 16 + ((i * 19) % 34);
    const tone = i % 3 === 0 ? 'rgba(154, 174, 138, 0.28)' : i % 3 === 1 ? 'rgba(242, 246, 224, 0.24)' : 'rgba(138, 152, 118, 0.22)';
    ctx.fillStyle = tone;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * 512;
        const py = y + oy * 512;
        if (px + rad >= 0 && px - rad <= 512 && py + rad >= 0 && py - rad <= 512) {
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Earthy micro-soil & stone speckles for natural tactile depth
  for (let i = 0; i < 1100; i++) {
    const x = (i * 173 + (i % 11) * 19) % 512;
    const y = (i * 293 + (i % 13) * 17) % 512;
    ctx.fillStyle = i % 4 === 0 ? 'rgba(104, 108, 86, 0.28)' : 'rgba(164, 176, 146, 0.26)';
    ctx.fillRect(x, y, 3 + (i % 3), 2 + (i % 3));
  }

  // Layered organic grass-blade tufts (directional curved micro-strokes)
  ctx.lineCap = 'round';
  for (let i = 0; i < 2400; i++) {
    const x = (i * 197 + (i % 7) * 13) % 512;
    const y = (i * 331 + (i % 5) * 19) % 512;
    const h = 5 + (i % 7);
    const lean = ((i % 5) - 2) * 1.4;
    ctx.strokeStyle =
      i % 5 === 0
        ? 'rgba(244, 248, 226, 0.42)'
        : i % 3 === 0
          ? 'rgba(116, 140, 102, 0.38)'
          : 'rgba(182, 200, 162, 0.36)';
    ctx.lineWidth = i % 4 === 0 ? 1.8 : 1.25;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lean, y - h);
    ctx.stroke();
  }

  // Subtle sunlit wildflower & clover pinpoint flecks
  for (let i = 0; i < 44; i++) {
    const x = (i * 227 + 41) % 496 + 8;
    const y = (i * 359 + 73) % 496 + 8;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 250, 214, 0.55)' : 'rgba(255, 255, 242, 0.42)';
    ctx.beginPath();
    ctx.arc(x, y, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ultra-subtle tile alignment edge & corner surveyor ticks (keeps placement crisp without graph-paper clutter)
  ctx.strokeStyle = 'rgba(20, 34, 18, 0.075)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 510, 510);

  ctx.fillStyle = 'rgba(20, 38, 18, 0.22)';
  ctx.fillRect(0, 0, 16, 3);
  ctx.fillRect(0, 0, 3, 16);
  ctx.fillRect(496, 0, 16, 3);
  ctx.fillRect(509, 0, 3, 16);
  ctx.fillRect(0, 509, 16, 3);
  ctx.fillRect(0, 496, 3, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(TERRAIN_DECK_BASE_TILES, TERRAIN_DECK_BASE_TILES);
  tex.offset.set(0.5, 0.5);
  tex.anisotropy = 8;
  return tex;
}

export function createDeckBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#7e7e7e';
  ctx.fillRect(0, 0, 256, 256);

  // Soft mound/clump height undulation
  for (let i = 0; i < 90; i++) {
    const x = (i * 71) % 256;
    const y = (i * 149) % 256;
    const r = 8 + (i % 16);
    const v = i % 2 === 0 ? 150 : 104;
    ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp turf blade micro-relief
  for (let i = 0; i < 2000; i++) {
    const x = (i * 113) % 256;
    const y = (i * 211) % 256;
    const g = 74 + ((i * 41) % 118);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, y, 2, 4);
  }
  ctx.strokeStyle = '#686868';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, 254, 254);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(TERRAIN_DECK_BASE_TILES, TERRAIN_DECK_BASE_TILES);
  tex.offset.set(0.5, 0.5);
  return tex;
}

export function createDeckRoughnessTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // High-matte velvety grass (0.86..0.99 roughness variation so ground never looks plastic)
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = (i * 97) % 256;
    const y = (i * 181) % 256;
    const g = 216 + ((i * 29) % 38);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, y, 4 + (i % 6), 4 + (i % 6));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(TERRAIN_DECK_BASE_TILES, TERRAIN_DECK_BASE_TILES);
  tex.offset.set(0.5, 0.5);
  return tex;
}

export function createWaterRippleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#c8ecfa';
  ctx.fillRect(0, 0, 256, 256);

  // Seamless periodic multi-directional water ripples & subtle sunlit caustics (neutral-bright so vertexColors tint cleanly)
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const w1 = Math.sin(u * 4 + Math.cos(v * 3) * 1.1);
      const w2 = Math.cos(v * 5 + Math.sin(u * 3 - v * 2) * 0.9);
      const w3 = Math.sin((u * 6 - v * 5) + Math.sin(u * 2) * 0.7);
      const wave = w1 * 0.4 + w2 * 0.35 + w3 * 0.25;
      const glint = Math.pow(Math.max(0, wave), 2.2);
      const r = Math.min(255, Math.round(182 + wave * 18 + glint * 54));
      const g = Math.min(255, Math.round(218 + wave * 14 + glint * 36));
      const b = Math.min(255, Math.round(234 + wave * 10 + glint * 21));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = 4;
  return tex;
}

