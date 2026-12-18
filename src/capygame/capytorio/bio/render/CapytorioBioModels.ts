/**
 * Procedural 3D model builders for Capytorio's Living Bio-World default theme pack.
 *
 * Preserves canonical 1x1–4x4 tile footprints and hooks directly into
 * `CapytorioInstancedMachineBatcher` animation slots (`assembler`, `furnace`, `inserter`,
 * `static`) so thousands of living bio machines animate smoothly at 60 FPS on GPU instancing.
 */

import * as THREE from 'three';
import type { CapytorioQualityId } from '../../networks/CapytorioQualitySystem';
import { getCapytorioBioQualityScale } from '../CapytorioBioContracts';
import {
  createBioExtendedMachineModel,
  disposeBioExtendedModelCaches,
  isCapytorioBioExtendedModelVariant,
} from './CapytorioBioExtendedModels';
import {
  createBioIndustryMachineModel,
  disposeBioIndustryModelCaches,
  isCapytorioBioIndustryModelVariant,
} from './CapytorioBioIndustryModels';
import {
  createBioFrontierMachineModel,
  disposeBioFrontierModelCaches,
  isCapytorioBioFrontierModelVariant,
} from './CapytorioBioFrontierModels';
import {
  applyBioMaterialMicroBump,
  disposeProceduralPbrTextures,
} from './CapytorioProceduralPbrTextures';

function mergeSimpleIndexedGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < geos.length; i++) {
    const pos = geos[i].getAttribute('position');
    const idx = geos[i].getIndex();
    totalVerts += pos.count;
    totalIndices += idx ? idx.count : pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);
  let vOff = 0;
  let iOff = 0;
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const idx = g.getIndex();
    for (let v = 0; v < pos.count; v++) {
      const dst = (vOff + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      normals[dst] = norm.getX(v);
      normals[dst + 1] = norm.getY(v);
      normals[dst + 2] = norm.getZ(v);
    }
    if (idx) {
      for (let k = 0; k < idx.count; k++) indices[iOff + k] = idx.getX(k) + vOff;
      iOff += idx.count;
    } else {
      for (let k = 0; k < pos.count; k++) indices[iOff + k] = k + vOff;
      iOff += pos.count;
    }
    vOff += pos.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  out.computeBoundingSphere();
  return out;
}

function createSpurGearGeometry(
  teeth: number,
  outerR: number,
  rootR: number,
  hubR: number,
  depth: number
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rim = new THREE.CylinderGeometry(rootR, rootR, depth, Math.max(10, teeth * 2));
  const hub = new THREE.CylinderGeometry(hubR, hubR, depth * 1.4, 8);
  parts.push(rim, hub);
  const toothW = (2 * Math.PI * rootR) / (teeth * 2.4);
  const toothLen = Math.max(0.02, outerR - rootR);
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const t = new THREE.BoxGeometry(toothW, depth * 0.92, toothLen);
    t.translate(0, 0, rootR + toothLen * 0.45);
    t.rotateY(a);
    parts.push(t);
  }
  return mergeSimpleIndexedGeometries(parts);
}

const bioGeoCache = new Map<string, THREE.BufferGeometry>();
const bioMatCache = new Map<string, THREE.MeshStandardMaterial>();

function cachedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = bioGeoCache.get(key);
  if (!g) {
    g = factory();
    bioGeoCache.set(key, g);
  }
  return g;
}

function cachedMat(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  let m = bioMatCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(applyBioMaterialMicroBump(key, params));
    bioMatCache.set(key, m);
  }
  return m;
}

export function disposeBioModelCaches(): void {
  for (const geo of bioGeoCache.values()) geo.dispose();
  bioGeoCache.clear();
  for (const mat of bioMatCache.values()) mat.dispose();
  bioMatCache.clear();
  disposeBioExtendedModelCaches();
  disposeBioIndustryModelCaches();
  disposeBioFrontierModelCaches();
  disposeProceduralPbrTextures();
}

const BIO_MODEL_VARIANTS = new Set<string>([
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'beacon',
  'assembling_machine_1',
  'assembling_machine_2',
  'assembling_machine_3',
  'stone_furnace',
  'steel_furnace',
  'electric_furnace',
  'burner_inserter',
  'inserter',
  'fast_inserter',
  'long_handed_inserter',
  'bulk_inserter',
  'stack_inserter',
  'wooden_chest',
  'iron_chest',
  'steel_chest',
  'active_provider_chest',
  'passive_provider_chest',
  'storage_chest',
  'buffer_chest',
  'requester_chest',
  'beeport',
  'hitch_post',
  'dog_shift_kennel',
  'burner_mining_drill',
  'electric_mining_drill',
  'big_mining_drill',
  'solar_panel',
  'accumulator',
  'lab',
  'underground_belt',
  'fast_underground_belt',
  'express_underground_belt',
  'turbo_underground_belt',
  'splitter',
  'fast_splitter',
  'express_splitter',
  'turbo_splitter',
]);

const BIO_DEDICATED_MESH_KEY_VARIANTS = new Set<string>([
  'assembling_machine_1',
  'assembling_machine_2',
  'assembling_machine_3',
  'burner_inserter',
  'inserter',
  'fast_inserter',
  'long_handed_inserter',
  'bulk_inserter',
  'stack_inserter',
  'wooden_chest',
  'iron_chest',
  'steel_chest',
  'passive_provider_chest',
  'requester_chest',
  'active_provider_chest',
  'storage_chest',
  'buffer_chest',
  'hitch_post',
  'dog_shift_kennel',
  'big_mining_drill',
]);

export function isCapytorioBioModelVariant(variantItemId: string | undefined): boolean {
  return (
    typeof variantItemId === 'string' &&
    (BIO_MODEL_VARIANTS.has(variantItemId) ||
      isCapytorioBioExtendedModelVariant(variantItemId) ||
      isCapytorioBioIndustryModelVariant(variantItemId) ||
      isCapytorioBioFrontierModelVariant(variantItemId))
  );
}

/**
 * Returns true for Bio-World variants whose geometry differs structurally from their
 * base machine type (and therefore must receive their own `meshKey` instead of sharing
 * the base `type` batcher template with other tiers).
 */
export function isCapytorioBioDedicatedMeshKey(variantItemId: string | undefined): boolean {
  return (
    typeof variantItemId === 'string' &&
    (BIO_DEDICATED_MESH_KEY_VARIANTS.has(variantItemId) ||
      isCapytorioBioExtendedModelVariant(variantItemId) ||
      isCapytorioBioIndustryModelVariant(variantItemId) ||
      isCapytorioBioFrontierModelVariant(variantItemId))
  );
}

export function isCapytorioBioQualityScaledVariant(variantItemId: string | undefined): boolean {
  return (
    variantItemId === 'small_electric_pole' ||
    variantItemId === 'medium_electric_pole' ||
    variantItemId === 'big_electric_pole' ||
    variantItemId === 'substation' ||
    variantItemId === 'beacon' ||
    variantItemId === 'beeport'
  );
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (rx !== 0 || ry !== 0 || rz !== 0) mesh.rotation.set(rx, ry, rz);
  if (sx !== 1 || sy !== 1 || sz !== 1) mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds an open-top square cast-iron plate mould sitting directly on the meadow ground (`y = 0`)
 * where molten ore pours from the smelter spout and cools into metallic plates.
 */
function addSquarePlateMould(
  parent: THREE.Object3D,
  x: number,
  z: number,
  size: number,
  wallMat: THREE.Material,
  bedMat: THREE.Material
): void {
  const wallT = 0.11;
  const wallH = 0.24;
  const half = size * 0.5 - wallT * 0.5;
  // Dark iron mould bed sitting flush on grass
  addPart(parent, cachedGeo(`bio_mould_bed_${size.toFixed(2)}`, () => new THREE.BoxGeometry(size - wallT, 0.05, size - wallT)), bedMat, x, 0.025, z);
  // Four crisp square perimeter walls framing the molten ingot cavity
  addPart(parent, cachedGeo(`bio_mould_wx_${size.toFixed(2)}`, () => new THREE.BoxGeometry(size, wallH, wallT)), wallMat, x, wallH * 0.5, z - half);
  addPart(parent, cachedGeo(`bio_mould_wx_${size.toFixed(2)}`, () => new THREE.BoxGeometry(size, wallH, wallT)), wallMat, x, wallH * 0.5, z + half);
  addPart(parent, cachedGeo(`bio_mould_wz_${size.toFixed(2)}`, () => new THREE.BoxGeometry(wallT, wallH, size - wallT * 2)), wallMat, x - half, wallH * 0.5, z);
  addPart(parent, cachedGeo(`bio_mould_wz_${size.toFixed(2)}`, () => new THREE.BoxGeometry(wallT, wallH, size - wallT * 2)), wallMat, x + half, wallH * 0.5, z);
}


/**
 * Normalizes a multi-tile bio model authored in native world meters against
 * `resolveMachineVisualScale(sx, sy, sz)` so every building fits its exact tile footprint
 * cleanly with zero oversized overlap onto neighboring belts or inserters.
 */
function normalizeBioModel(root: THREE.Group, sx: number, sy: number, sz: number): THREE.Group {
  const inner = new THREE.Group();
  inner.scale.set(1 / sx, 1 / sy, 1 / sz);
  while (root.children.length > 0) {
    inner.add(root.children[0]);
  }
  root.add(inner);
  return root;
}

export function createBioMachineModel(
  variantItemId: string,
  quality?: CapytorioQualityId | null
): THREE.Group | null {
  if (!isCapytorioBioModelVariant(variantItemId)) return null;
  if (isCapytorioBioExtendedModelVariant(variantItemId)) {
    return createBioExtendedMachineModel(variantItemId);
  }
  if (isCapytorioBioIndustryModelVariant(variantItemId)) {
    return createBioIndustryMachineModel(variantItemId);
  }
  if (isCapytorioBioFrontierModelVariant(variantItemId)) {
    return createBioFrontierMachineModel(variantItemId);
  }
  const root = new THREE.Group();
  const qScale = isCapytorioBioQualityScaledVariant(variantItemId)
    ? getCapytorioBioQualityScale(quality)
    : 1.0;

  // =========================================================================
  // 1. MYCELIUM POWER MUSHROOMS & SPORE-BROADCAST MUSHROOM BEACON
  // =========================================================================
  if (variantItemId === 'small_electric_pole') {
    const stemMat = cachedMat('bio_mush_stem_light', { color: 0xfef3c7, roughness: 0.72 });
    const capMat = cachedMat('bio_mush_cap_cyan', {
      color: 0x2dd4bf,
      emissive: 0x0d9488,
      emissiveIntensity: 0.55,
      roughness: 0.38,
    });
    const gillMat = cachedMat('bio_mush_gill_cyan', {
      color: 0xccfbf1,
      emissive: 0x2dd4bf,
      emissiveIntensity: 0.78,
      roughness: 0.3,
    });
    const spotMat = cachedMat('bio_mush_spot_cream', { color: 0xfefce8, roughness: 0.5 });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    addPart(root, cachedGeo('bio_moss_1x1', () => new THREE.CylinderGeometry(0.58, 0.72, 0.16, 10)), mossMat, 0, 0.08, 0);
    // 3 glowing sprout stalks scaling taller with quality while keeping footprint strictly inside 1x1
    const h = 1.68 * qScale;
    const r = 0.54 * Math.min(1.12, 0.94 + qScale * 0.08);
    addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, 0, h * 0.5, 0, 0, 0, 0, 1, h, 1);
    // Stem veil collar + glowing gill underside + pale cap speckles
    addPart(root, cachedGeo('bio_mush_veil', () => new THREE.TorusGeometry(0.16, 0.045, 6, 10)), stemMat, 0, h * 0.66, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.92, 0, 0, 0, 0, r, r * 0.72, r);
    addPart(root, cachedGeo('bio_gill_disc', () => new THREE.CylinderGeometry(0.88, 0.2, 0.12, 12)), gillMat, 0, h * 0.9, 0, 0, 0, 0, r * 0.96, 1, r * 0.96);
    for (let si = 0; si < 4; si++) {
      const sa = (si / 4) * Math.PI * 2 + 0.35;
      addPart(root, cachedGeo('bio_cap_spot', () => new THREE.SphereGeometry(0.08, 6, 5)), spotMat, Math.cos(sa) * r * 0.58, h * 0.92 + r * 0.48, Math.sin(sa) * r * 0.58, 0, 0, 0, 1, 0.5, 1);
    }
    addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, -0.28, h * 0.32, 0.22, 0.12, 0, 0.22, 0.7, h * 0.62, 0.7);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, -0.36, h * 0.62, 0.26, 0.1, 0, 0.2, r * 0.58, r * 0.45, r * 0.58);
    addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, 0.26, h * 0.26, -0.22, -0.1, 0, -0.2, 0.6, h * 0.5, 0.6);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0.32, h * 0.5, -0.26, -0.1, 0, -0.2, r * 0.5, r * 0.38, r * 0.5);
    if (qScale > 1.05) {
      addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), gillMat, 0, h * 0.78, 0, Math.PI * 0.5, 0, 0, r * 0.78, r * 0.78, 1);
    }
    return root;
  }

  if (variantItemId === 'medium_electric_pole') {
    const stemMat = cachedMat('bio_mush_stem_cream', { color: 0xfde68a, roughness: 0.68 });
    const capMat = cachedMat('bio_mush_cap_amber', {
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.62,
      roughness: 0.34,
    });
    const gillMat = cachedMat('bio_mush_gill_glow', {
      color: 0xe0f2fe,
      emissive: 0x7dd3fc,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    const spotMat = cachedMat('bio_mush_spot_cream', { color: 0xfefce8, roughness: 0.5 });
    const h = 2.48 * qScale;
    const r = 0.8 * Math.min(1.12, 0.94 + qScale * 0.08);
    // Mossy root base + flared root buttresses
    addPart(root, cachedGeo('bio_moss_1x1', () => new THREE.CylinderGeometry(0.58, 0.72, 0.16, 10)), mossMat, 0, 0.08, 0);
    addPart(root, cachedGeo('bio_stalk_m', () => new THREE.CylinderGeometry(0.16, 0.28, 1.0, 10)), stemMat, 0, h * 0.5, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_mush_veil_m', () => new THREE.TorusGeometry(0.24, 0.06, 6, 12)), stemMat, 0, h * 0.68, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.9, 0, 0, 0, 0, r, r * 0.68, r);
    addPart(root, cachedGeo('bio_gill_disc', () => new THREE.CylinderGeometry(0.88, 0.2, 0.14, 12)), gillMat, 0, h * 0.88, 0, 0, 0, 0, r, 1, r);
    for (let si = 0; si < 5; si++) {
      const sa = (si / 5) * Math.PI * 2;
      addPart(root, cachedGeo('bio_cap_spot', () => new THREE.SphereGeometry(0.08, 6, 5)), spotMat, Math.cos(sa) * r * 0.58, h * 0.9 + r * 0.46, Math.sin(sa) * r * 0.58, 0, 0, 0, 1.2, 0.55, 1.2);
    }
    if (qScale > 1.05) {
      addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), gillMat, 0, h * 1.12, 0, Math.PI * 0.5, 0, 0, r * 0.72, r * 0.72, 1);
    }
    return root;
  }

  if (variantItemId === 'big_electric_pole') {
    const stemMat = cachedMat('bio_mush_stem_violet', { color: 0xe9d5ff, roughness: 0.65 });
    const capMat = cachedMat('bio_mush_cap_indigo', {
      color: 0x818cf8,
      emissive: 0x4f46e5,
      emissiveIntensity: 0.65,
      roughness: 0.32,
    });
    const gillMat = cachedMat('bio_mush_gill_indigo', {
      color: 0xe0e7ff,
      emissive: 0x818cf8,
      emissiveIntensity: 0.88,
      roughness: 0.26,
    });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    const spotMat = cachedMat('bio_mush_spot_cream', { color: 0xfefce8, roughness: 0.5 });
    const h = 3.9 * qScale;
    const r = 1.18 * Math.min(1.15, 0.94 + qScale * 0.09);
    // Mossy root mound + radiating root knuckles inside 2x2 footprint
    addPart(root, cachedGeo('bio_moss_2x2', () => new THREE.CylinderGeometry(0.95, 1.28, 0.22, 10)), mossMat, 0, 0.11, 0);
    addPart(root, cachedGeo('bio_stalk_b', () => new THREE.CylinderGeometry(0.24, 0.48, 1.0, 10)), stemMat, 0, h * 0.5, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_mush_veil_b', () => new THREE.TorusGeometry(0.38, 0.08, 6, 12)), stemMat, 0, h * 0.72, 0, Math.PI * 0.5, 0, 0);
    // Tiered spore-relay shelf brackets + glowing gills along the spire
    for (let bi = 0; bi < 3; bi++) {
      const ba = (bi / 3) * Math.PI * 2 + 0.3;
      const by = h * (0.34 + bi * 0.15);
      addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, Math.cos(ba) * 0.42, by, Math.sin(ba) * 0.42, 0, 0, 0, 0.56, 0.22, 0.56);
    }
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.92, 0, 0, 0, 0, r, r * 0.6, r);
    addPart(root, cachedGeo('bio_gill_disc', () => new THREE.CylinderGeometry(0.88, 0.2, 0.14, 12)), gillMat, 0, h * 0.9, 0, 0, 0, 0, r, 1, r);
    for (let si = 0; si < 6; si++) {
      const sa = (si / 6) * Math.PI * 2;
      addPart(root, cachedGeo('bio_cap_spot', () => new THREE.SphereGeometry(0.08, 6, 5)), spotMat, Math.cos(sa) * r * 0.58, h * 0.92 + r * 0.4, Math.sin(sa) * r * 0.58, 0, 0, 0, 1.5, 0.65, 1.5);
    }
    if (qScale > 1.05) {
      addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), gillMat, 0, h * 1.14, 0, Math.PI * 0.5, 0, 0, r * 0.78, r * 0.78, 1);
    }
    return normalizeBioModel(root, 1.92, 1.44, 1.92);
  }

  if (variantItemId === 'substation') {
    const stemMat = cachedMat('bio_mush_stem_elder', { color: 0xfef9c3, roughness: 0.64 });
    const capMat = cachedMat('bio_mush_cap_emerald', {
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 0.7,
      roughness: 0.3,
    });
    const gillMat = cachedMat('bio_mush_gill_emerald', {
      color: 0xa7f3d0,
      emissive: 0x34d399,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    const spotMat = cachedMat('bio_mush_spot_cream', { color: 0xfefce8, roughness: 0.5 });
    const h = 3.15 * qScale;
    const r = 1.68 * Math.min(1.12, 0.94 + qScale * 0.08);
    // Mossy bed + 6 radiating bioluminescent root veins strictly within 2x2 tile bounds
    addPart(root, cachedGeo('bio_moss_2x2', () => new THREE.CylinderGeometry(0.95, 1.28, 0.22, 10)), mossMat, 0, 0.11, 0, 0, 0, 0, 1.32, 1, 1.32);
    for (let ri = 0; ri < 6; ri++) {
      const ra = (ri / 6) * Math.PI * 2;
      addPart(root, cachedGeo('bio_sub_root_vein', () => new THREE.CylinderGeometry(0.08, 0.14, 1.55, 6)), gillMat, Math.cos(ra) * 0.92, 0.14, Math.sin(ra) * 0.92, 0, -ra, -Math.PI * 0.5);
    }
    addPart(root, cachedGeo('bio_stalk_sub', () => new THREE.CylinderGeometry(0.45, 0.72, 1.0, 12)), stemMat, 0, h * 0.48, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_mush_veil_sub', () => new THREE.TorusGeometry(0.58, 0.11, 6, 14)), stemMat, 0, h * 0.66, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.88, 0, 0, 0, 0, r, r * 0.58, r);
    addPart(root, cachedGeo('bio_gill_disc', () => new THREE.CylinderGeometry(0.88, 0.2, 0.14, 12)), gillMat, 0, h * 0.86, 0, 0, 0, 0, r, 1, r);
    for (let si = 0; si < 6; si++) {
      const sa = (si / 6) * Math.PI * 2 + 0.25;
      addPart(root, cachedGeo('bio_cap_spot', () => new THREE.SphereGeometry(0.08, 6, 5)), spotMat, Math.cos(sa) * r * 0.6, h * 0.88 + r * 0.4, Math.sin(sa) * r * 0.6, 0, 0, 0, 1.8, 0.7, 1.8);
    }
    if (qScale > 1.05) {
      addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), gillMat, 0, h * 1.14, 0, Math.PI * 0.5, 0, 0, r * 0.76, r * 0.76, 1);
    }
    // Baby glowcap fairy ring at base
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, Math.cos(a) * 1.15, 0.45, Math.sin(a) * 1.15, 0, 0, 0, 0.75, 0.9, 0.75);
      addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, Math.cos(a) * 1.15, 0.88, Math.sin(a) * 1.15, 0, 0, 0, 0.38, 0.26, 0.38);
    }
    return normalizeBioModel(root, 1.92, 1.44, 1.92);
  }

  if (variantItemId === 'beacon') {
    const stemMat = cachedMat('bio_beacon_stem', { color: 0xf5d0fe, roughness: 0.62 });
    const capMat = cachedMat('bio_beacon_cap', {
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 0.78,
      roughness: 0.26,
    });
    const gillMat = cachedMat('bio_beacon_gill', {
      color: 0xf3e8ff,
      emissive: 0xd8b4fe,
      emissiveIntensity: 0.9,
      roughness: 0.24,
    });
    const ringMat = cachedMat('bio_beacon_spore_ring', {
      color: 0xfde047,
      emissive: 0xfacc15,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    const spotMat = cachedMat('bio_mush_spot_cream', { color: 0xfefce8, roughness: 0.5 });
    const h = 3.25 * qScale;
    const r = 1.92 * Math.min(1.12, 0.94 + qScale * 0.08);
    // Mossy root base + fairy ring of 6 mini bioluminescent sprouts inside 3x3 footprint
    addPart(root, cachedGeo('bio_moss_3x3', () => new THREE.CylinderGeometry(1.68, 2.15, 0.26, 12)), mossMat, 0, 0.13, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, Math.cos(a) * 1.98, 0.42, Math.sin(a) * 1.98, 0, 0, 0, 0.85, 0.84, 0.85);
      addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, Math.cos(a) * 1.98, 0.82, Math.sin(a) * 1.98, 0, 0, 0, 0.42, 0.28, 0.42);
    }
    addPart(root, cachedGeo('bio_stalk_bcn', () => new THREE.CylinderGeometry(0.5, 0.88, 1.0, 12)), stemMat, 0, h * 0.48, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_mush_veil_bcn', () => new THREE.TorusGeometry(0.68, 0.12, 6, 14)), stemMat, 0, h * 0.65, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.88, 0, 0, 0, 0, r, r * 0.54, r);
    addPart(root, cachedGeo('bio_gill_disc', () => new THREE.CylinderGeometry(0.88, 0.2, 0.14, 12)), gillMat, 0, h * 0.86, 0, 0, 0, 0, r * 0.98, 1, r * 0.98);
    for (let si = 0; si < 7; si++) {
      const sa = (si / 7) * Math.PI * 2;
      addPart(root, cachedGeo('bio_cap_spot', () => new THREE.SphereGeometry(0.08, 6, 5)), spotMat, Math.cos(sa) * r * 0.62, h * 0.88 + r * 0.36, Math.sin(sa) * r * 0.62, 0, 0, 0, 2.0, 0.72, 2.0);
    }
    // Live counter-rotating golden & violet spore-broadcast halo rings + spinning crown gem (un-sheared inside normalizeBioModel!)
    const labRingA = addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), ringMat, 0, h * 1.16, 0, Math.PI * 0.5, 0, 0, r * 0.88, r * 0.88, 1);
    labRingA.castShadow = false;
    const labRingB = addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), gillMat, 0, h * 1.28, 0, Math.PI * 0.5 + 0.25, 0, 0.2, r * 0.66, r * 0.66, 1);
    labRingB.castShadow = false;
    const crownGem = addPart(root, cachedGeo('bio_beacon_crown_gem', () => new THREE.OctahedronGeometry(0.42, 0)), ringMat, 0, h * 1.38, 0);
    crownGem.castShadow = false;
    if (qScale > 1.25) {
      addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), ringMat, 0, h * 1.48, 0, Math.PI * 0.5 - 0.18, 0, -0.18, r * 0.5, r * 0.5, 1);
    }
    normalizeBioModel(root, 2.86, 1.72, 2.86);
    root.userData.spinPart = crownGem;
    root.userData.labRingA = labRingA;
    root.userData.labRingB = labRingB;
    root.userData.isBeaconAntennas = true;
    return root;
  }

  // =========================================================================
  // 2. DOG-WORKBENCH ASSEMBLING MACHINES (assembling_machine_1 / 2 / 3)
  // =========================================================================
  if (
    variantItemId === 'assembling_machine_1' ||
    variantItemId === 'assembling_machine_2' ||
    variantItemId === 'assembling_machine_3'
  ) {
    const tier = variantItemId === 'assembling_machine_3' ? 3 : variantItemId === 'assembling_machine_2' ? 2 : 1;
    const benchHex = tier === 3 ? 0x15803d : tier === 2 ? 0x1d4ed8 : 0x92400e;

    const woodMat = cachedMat(`bio_bench_top_${tier}`, { color: 0xb45309, roughness: 0.78 });
    const railWoodMat = cachedMat('bio_stack_rail_wood', { color: 0x78350f, roughness: 0.85 });
    const frameMat = cachedMat(`bio_bench_frame_${tier}`, { color: benchHex, roughness: 0.55, metalness: 0.25 });
    const ironMat = cachedMat('bio_tool_iron', { color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });
    const brassMat = cachedMat('bio_tool_brass', { color: 0xeab308, roughness: 0.35, metalness: 0.65 });
    const blueprintMat = cachedMat('bio_blueprint_scroll', { color: 0x2563eb, roughness: 0.7 });
    const lampMat = cachedMat('bio_bench_lamp', {
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.8,
      roughness: 0.25,
    });

    // Workbench tabletop + 4 sturdy legs planted directly on the meadow grass (zero flat base slab!)
    // Pegboard frames the back (-Z) so the working Sausage Dog sits clearly visible in front (+Z)
    addPart(root, cachedGeo('bio_workbench_top', () => new THREE.BoxGeometry(3.8, 0.26, 1.85)), woodMat, 0, 1.28, -0.55);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.22, 0.26)), frameMat, -1.65, 0.61, -1.25);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.22, 0.26)), frameMat, 1.65, 0.61, -1.25);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.22, 0.26)), frameMat, -1.65, 0.61, 0.15);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.22, 0.26)), frameMat, 1.65, 0.61, 0.15);
    // Back pegboard tool rack + hanging hammer, wrench, and saw silhouettes + vise + blueprint scroll
    addPart(root, cachedGeo('bio_pegboard', () => new THREE.BoxGeometry(3.6, 1.42, 0.14)), frameMat, 0, 2.08, -1.42);
    addPart(
      root,
      cachedGeo('bio_peg_tools_metal', () => {
        const parts: THREE.BufferGeometry[] = [];
        // Hammer head (left)
        const hamHead = new THREE.BoxGeometry(0.36, 0.14, 0.1);
        hamHead.translate(-0.78, 2.42, -1.32);
        // Open-end wrench (center)
        const wrShaft = new THREE.BoxGeometry(0.11, 0.56, 0.06);
        wrShaft.translate(0.0, 2.16, -1.32);
        const wrHead = new THREE.TorusGeometry(0.14, 0.045, 5, 10);
        wrHead.translate(0.0, 2.46, -1.32);
        // Hand saw blade (right)
        const sawBlade = new THREE.BoxGeometry(0.68, 0.2, 0.04);
        sawBlade.rotateZ(-0.18);
        sawBlade.translate(0.86, 2.14, -1.32);
        parts.push(hamHead, wrShaft, wrHead, sawBlade);
        return mergeSimpleIndexedGeometries(parts);
      }),
      ironMat,
      0,
      0,
      0
    );
    addPart(
      root,
      cachedGeo('bio_peg_tools_wood', () => {
        const hamHandle = new THREE.BoxGeometry(0.09, 0.52, 0.07);
        hamHandle.translate(-0.78, 2.12, -1.32);
        const sawGrip = new THREE.BoxGeometry(0.18, 0.24, 0.08);
        sawGrip.translate(0.46, 2.2, -1.32);
        return mergeSimpleIndexedGeometries([hamHandle, sawGrip]);
      }),
      railWoodMat,
      0,
      0,
      0
    );
    addPart(root, cachedGeo('bio_vise', () => new THREE.BoxGeometry(0.55, 0.34, 0.48)), ironMat, -1.28, 1.54, -0.68);
    addPart(root, cachedGeo('bio_bp_scroll', () => new THREE.BoxGeometry(0.92, 0.04, 0.66)), blueprintMat, 1.12, 1.43, -0.65, 0, -0.12, 0);
    // Low rustic wooden sleepers on grass framing the live Input Stack (left) and Output Stack (right)
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, -2.42, 0.045, 0.18);
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, -2.42, 0.045, 0.78);
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, 2.42, 0.045, 0.18);
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, 2.42, 0.045, 0.78);

    // Tier 2 (Cobalt Workshop): tall overhead steel tool gantry frame, dual brass work-lamps & side fluid supply vat/spigot
    if (tier === 2) {
      const copperMat = cachedMat('bio_asm2_copper', { color: 0xc2410c, roughness: 0.36, metalness: 0.62 });
      const fluidGlassMat = cachedMat('bio_asm2_glass', {
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        roughness: 0.2,
      });
      for (const sx of [-1.72, 1.72]) {
        addPart(root, cachedGeo('bio_asm2_pillar', () => new THREE.CylinderGeometry(0.11, 0.13, 3.55, 8)), frameMat, sx, 1.78, -1.35);
        addPart(root, cachedGeo('bio_asm2_arm', () => new THREE.BoxGeometry(0.14, 0.14, 1.45)), frameMat, sx, 3.52, -0.68);
        addPart(root, cachedGeo('bio_asm2_shade', () => new THREE.ConeGeometry(0.28, 0.24, 8)), brassMat, sx * 0.56, 3.36, -0.35);
        addPart(root, cachedGeo('bio_asm2_bulb', () => new THREE.SphereGeometry(0.12, 7, 5)), lampMat, sx * 0.56, 3.22, -0.35);
      }
      addPart(root, cachedGeo('bio_asm2_beam', () => new THREE.BoxGeometry(3.62, 0.20, 0.24)), frameMat, 0, 3.56, -0.05);
      // Side liquid supply vat & brass spigot (signals Assembler 2's fluid recipe capability)
      addPart(root, cachedGeo('bio_asm2_vat', () => new THREE.CylinderGeometry(0.42, 0.45, 1.18, 10)), copperMat, 2.15, 0.62, -0.82);
      addPart(root, cachedGeo('bio_asm2_vat_sight', () => new THREE.CylinderGeometry(0.12, 0.12, 0.72, 8)), fluidGlassMat, 2.15, 0.68, -0.39);
      addPart(root, cachedGeo('bio_asm2_spigot', () => new THREE.CylinderGeometry(0.06, 0.06, 0.56, 7)), brassMat, 1.82, 1.12, -0.82, 0, 0, Math.PI * 0.5);
    }

    // Tier 3 (Master Artisan Pavilion): 4 tall pergola columns, emerald gabled roof rafters, golden guild lanterns & side cabinet
    if (tier === 3) {
      const shingleMat = cachedMat('bio_asm3_shingle', { color: 0x16a34a, roughness: 0.54 });
      const goldTrimMat = cachedMat('bio_asm3_gold', { color: 0xfacc15, roughness: 0.26, metalness: 0.72 });
      const cols: readonly [number, number][] = [
        [-1.95, -1.48],
        [1.95, -1.48],
        [-1.95, 0.28],
        [1.95, 0.28],
      ];
      for (const [cx, cz] of cols) {
        addPart(root, cachedGeo('bio_asm3_col', () => new THREE.CylinderGeometry(0.14, 0.18, 3.72, 8)), railWoodMat, cx, 1.86, cz);
        addPart(root, cachedGeo('bio_asm3_cap', () => new THREE.BoxGeometry(0.36, 0.14, 0.36)), goldTrimMat, cx, 3.68, cz);
      }
      // Pitched gabled emerald pergola roof + golden ridge crest
      addPart(
        root,
        cachedGeo('bio_asm3_roof', () => {
          const slopeF = new THREE.BoxGeometry(4.48, 0.14, 1.38);
          slopeF.rotateX(0.34);
          slopeF.translate(0, 4.02, 0.02);
          const slopeB = new THREE.BoxGeometry(4.48, 0.14, 1.38);
          slopeB.rotateX(-0.34);
          slopeB.translate(0, 4.02, -1.22);
          return mergeSimpleIndexedGeometries([slopeF, slopeB]);
        }),
        shingleMat,
        0,
        0,
        0
      );
      addPart(root, cachedGeo('bio_asm3_ridge', () => new THREE.BoxGeometry(4.62, 0.18, 0.22)), goldTrimMat, 0, 4.28, -0.6);
      addPart(root, cachedGeo('bio_asm3_finial', () => new THREE.OctahedronGeometry(0.28, 0)), goldTrimMat, 0, 4.56, -0.6);
      // Twin hanging golden guild lanterns beneath front eaves + side master tool chest
      for (const lx of [-1.42, 1.42]) {
        addPart(root, cachedGeo('bio_asm3_chain', () => new THREE.CylinderGeometry(0.03, 0.03, 0.42, 5)), goldTrimMat, lx, 3.54, 0.32);
        addPart(root, cachedGeo('bio_asm3_lantern', () => new THREE.OctahedronGeometry(0.22, 0)), lampMat, lx, 3.26, 0.32);
      }
      addPart(root, cachedGeo('bio_asm3_cab', () => new THREE.BoxGeometry(0.76, 1.24, 1.35)), frameMat, -2.28, 0.62, -0.78);
      addPart(root, cachedGeo('bio_asm3_cab_top', () => new THREE.BoxGeometry(0.84, 0.12, 1.44)), goldTrimMat, -2.28, 1.28, -0.78);
    }

    // Normalize static 3x3 workshop geometry to compensate for resolveMachineVisualScale [2.86, 1.72, 2.86]
    normalizeBioModel(root, 2.86, 1.72, 2.86);

    // Animated InstancedMachineBatcher `assembler` hooks placed directly in root space (scaled by [2.86, 1.72, 2.86]):
    // - gearA: spoked toothed brass craft wheel on pegboard (gilded oversized master wheel on Tier 3!)
    // - gearB: toothed steel workshop cog
    // - pressHead: sculpted workshop mallet (head + handle!) offset in Y so st.pressY (~1.66) taps cleanly above workbench
    // - statusLamp: cozy workbench lantern above pegboard (pre-compensated so orb stays spherical!)
    const gearA = addPart(
      root,
      cachedGeo(
        tier === 3 ? 'bio_bench_wheel_t3' : 'bio_bench_wheel',
        () => createSpurGearGeometry(tier === 3 ? 12 : 10, tier === 3 ? 0.22 : 0.18, tier === 3 ? 0.16 : 0.13, 0.05, 0.085)
      ),
      brassMat,
      -0.49,
      1.04,
      -0.43
    );
    const gearB = addPart(
      root,
      cachedGeo('bio_bench_cog', () => createSpurGearGeometry(8, 0.13, 0.095, 0.035, 0.075)),
      ironMat,
      0.46,
      1.28,
      -0.43
    );
    const pressHead = addPart(
      root,
      cachedGeo('bio_dog_mallet', () => {
        const head = new THREE.CylinderGeometry(0.085, 0.085, 0.24, 10);
        head.rotateX(Math.PI * 0.5);
        head.translate(0, -0.62, 0);
        const handle = new THREE.CylinderGeometry(0.026, 0.032, 0.32, 8);
        handle.translate(0, -0.44, 0);
        return mergeSimpleIndexedGeometries([head, handle]);
      }),
      woodMat,
      0.02,
      1.66,
      -0.16
    );
    const statusLamp = addPart(
      root,
      cachedGeo('bio_lamp_bulb', () => {
        const g = new THREE.SphereGeometry(0.24, 10, 8);
        g.scale(1 / 2.86, 1 / 1.72, 1 / 2.86);
        return g;
      }),
      lampMat,
      0,
      1.68,
      -0.48
    );
    root.userData.gearA = gearA;
    root.userData.gearB = gearB;
    root.userData.pressHead = pressHead;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 3. BLACKSMITH DOG FURNACES (stone_furnace / steel_furnace / electric_furnace)
  // =========================================================================
  if (
    variantItemId === 'stone_furnace' ||
    variantItemId === 'steel_furnace' ||
    variantItemId === 'electric_furnace'
  ) {
    const isElec = variantItemId === 'electric_furnace';
    const isSteel = variantItemId === 'steel_furnace';
    // Warm sunlit stone/forged-steel/brushed-iron materials (low metalness so kilns never render black from overhead!)
    const bodyMat = cachedMat(`bio_smelter_body_${variantItemId}`, {
      color: isElec ? 0x6b7c93 : isSteel ? 0x7a7672 : 0x9c8f80,
      roughness: isElec ? 0.52 : isSteel ? 0.58 : 0.86,
      metalness: isElec ? 0.32 : isSteel ? 0.28 : 0.05,
    });
    const trimMat = cachedMat(`bio_smelter_trim_${variantItemId}`, {
      color: isElec ? 0xd97706 : 0xb45309,
      roughness: 0.42,
      metalness: isElec ? 0.58 : 0.35,
    });
    const elecGlowMat = cachedMat('bio_smelter_elec_glow', {
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
    const hearthMat = cachedMat('bio_smelter_hearth', {
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.95,
      roughness: 0.28,
    });
    const mouldWallMat = cachedMat('bio_mould_iron', { color: 0x475569, roughness: 0.52, metalness: 0.48 });
    const mouldBedMat = cachedMat('bio_mould_bed', { color: 0x27272a, roughness: 0.78, metalness: 0.25 });
    const spoutMat = cachedMat('bio_spout_iron', { color: 0x52525b, roughness: 0.48, metalness: 0.52 });

    const kilnX = isElec ? -1.05 : -0.68;
    const kilnZ = isElec ? -0.78 : -0.58;
    const kilnR = isElec ? 1.28 : 0.96;
    const kilnH = isElec ? 2.1 : 1.85;

    let hearthMesh: THREE.Mesh;
    if (isElec) {
      // Chimney-FREE open-top glowing Electric Induction Crucible ringed by copper-vine coils!
      addPart(root, cachedGeo('bio_elec_crucible_base', () => new THREE.CylinderGeometry(kilnR * 0.96, kilnR * 1.06, kilnH * 0.78, 12)), bodyMat, kilnX, kilnH * 0.39, kilnZ);
      addPart(root, cachedGeo('bio_elec_crucible_lip', () => new THREE.TorusGeometry(kilnR * 0.92, 0.2, 8, 16)), bodyMat, kilnX, kilnH * 0.78, kilnZ, Math.PI * 0.5, 0, 0);
      // 3 stacked glowing copper-vine induction coils wrapping the crucible
      for (let ci = 0; ci < 3; ci++) {
        addPart(root, cachedGeo('bio_elec_vine_coil', () => new THREE.TorusGeometry(kilnR * 1.04, 0.1, 6, 16)), trimMat, kilnX, 0.48 + ci * 0.52, kilnZ, Math.PI * 0.5, 0, 0);
      }
      // Twin upright cyan-glowing induction arcs flanking the open crucible
      for (const sx of [-0.88, 0.88]) {
        addPart(root, cachedGeo('bio_elec_coil_post', () => new THREE.CylinderGeometry(0.14, 0.18, 0.88, 8)), trimMat, kilnX + sx, kilnH * 0.96, kilnZ);
        addPart(root, cachedGeo('bio_elec_coil_halo', () => new THREE.TorusGeometry(0.24, 0.055, 6, 12)), elecGlowMat, kilnX + sx, kilnH * 1.12, kilnZ, Math.PI * 0.5, 0, 0);
      }
      // Open-top molten induction pool + front crucible glow window (hooked to hearthMesh!)
      hearthMesh = addPart(
        root,
        cachedGeo('bio_elec_crucible_pool', () => {
          const topPool = new THREE.CylinderGeometry(kilnR * 0.76, kilnR * 0.72, 0.18, 12);
          topPool.translate(0, kilnH * 0.72, 0);
          const frontWin = new THREE.BoxGeometry(0.92, 0.58, 0.24);
          frontWin.translate(0.08, 0.62, kilnR * 0.92);
          return mergeSimpleIndexedGeometries([topPool, frontWin]);
        }),
        hearthMat,
        kilnX,
        0,
        kilnZ
      );
    } else {
      // Domed stone kiln or twin-flue steel forge sitting directly on the meadow grass
      addPart(root, cachedGeo('bio_kiln_2', () => new THREE.CylinderGeometry(kilnR * 0.8, kilnR, kilnH, 12)), bodyMat, kilnX, kilnH * 0.5, kilnZ);
      // Rounded masonry kiln dome cap
      addPart(root, cachedGeo('bio_kiln_dome_cap', () => new THREE.SphereGeometry(kilnR * 0.82, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), bodyMat, kilnX, kilnH * 0.94, kilnZ, 0, 0, 0, 1, 0.72, 1);
      // Tension iron bands around kiln waist
      addPart(root, cachedGeo('bio_kiln_band_2', () => new THREE.TorusGeometry(kilnR * 0.94, 0.085, 6, 14)), trimMat, kilnX, kilnH * 0.45, kilnZ, Math.PI * 0.5, 0, 0);
      if (isSteel) {
        addPart(root, cachedGeo('bio_kiln_band_2', () => new THREE.TorusGeometry(kilnR * 0.94, 0.085, 6, 14)), trimMat, kilnX, kilnH * 0.78, kilnZ, Math.PI * 0.5, 0, 0);
        // Twin angled forged-steel flues + pleated leather/iron bellows
        for (const fx of [-0.36, 0.36]) {
          addPart(root, cachedGeo('bio_steel_flue_pipe', () => new THREE.CylinderGeometry(0.22, 0.28, 1.32, 8)), spoutMat, kilnX + fx, kilnH + 0.66, kilnZ - 0.08, 0, 0, fx * 0.18);
          addPart(root, cachedGeo('bio_steel_flue_hood', () => new THREE.CylinderGeometry(0.32, 0.24, 0.24, 8)), trimMat, kilnX + fx * 1.12, kilnH + 1.34, kilnZ - 0.08);
        }
        // Pleated bellows chamber on left side
        for (let bi = 0; bi < 3; bi++) {
          addPart(root, cachedGeo('bio_steel_bellows_pleat', () => new THREE.BoxGeometry(0.76, 0.14, 0.6)), trimMat, kilnX - 1.02, 0.22 + bi * 0.18, kilnZ + 0.34, 0, 0.24, bi * 0.08);
        }
      } else {
        // Stone Furnace single chimney + cobble hearth apron stones
        addPart(root, cachedGeo('bio_kiln_chimney', () => new THREE.CylinderGeometry(0.28, 0.36, 1.25, 8)), trimMat, kilnX - 0.08, kilnH + 0.62, kilnZ - 0.06);
        for (const cx of [-0.52, 0, 0.52]) {
          addPart(root, cachedGeo('bio_stone_cobble', () => new THREE.DodecahedronGeometry(0.22, 0)), bodyMat, kilnX + cx, 0.12, kilnZ + kilnR + 0.18, 0.3, cx, 0, 1.2, 0.62, 1.1);
        }
      }
      // Glowing molten hearth crucible mouth facing forward-right (hooked to `hearthMesh` for live smelting glow!)
      hearthMesh = addPart(root, cachedGeo('bio_kiln_mouth', () => new THREE.BoxGeometry(0.88, 0.72, 0.34)), hearthMat, kilnX + 0.08, 0.62, kilnZ + kilnR * 0.82);
    }

    // Side cast-iron pouring spout extending from smelter toward the open-top square plate moulds
    const mouldX = isElec ? 0.95 : 0.88;
    const mouldZ1 = isElec ? -0.78 : -0.52;
    const mouldZ2 = isElec ? 0.42 : 0.42;
    const mouldSize = isElec ? 1.02 : 0.84;
    const spoutLen = Math.max(0.75, mouldX - (kilnX + kilnR * 0.65));
    addPart(
      root,
      cachedGeo(`bio_spout_${isElec ? 3 : 2}`, () => new THREE.BoxGeometry(spoutLen, 0.2, 0.34)),
      spoutMat,
      kilnX + kilnR * 0.65 + spoutLen * 0.45,
      1.04,
      mouldZ1,
      0,
      0,
      -0.22
    );
    // Two open-top square cast-iron plate moulds sitting directly on the meadow grass!
    addSquarePlateMould(root, mouldX, mouldZ1, mouldSize, mouldWallMat, mouldBedMat);
    addSquarePlateMould(root, mouldX, mouldZ2, mouldSize, mouldWallMat, mouldBedMat);

    root.userData.hearthMesh = hearthMesh;
    return isElec ? normalizeBioModel(root, 2.86, 1.72, 2.86) : normalizeBioModel(root, 1.92, 1.44, 1.92);
  }

  // =========================================================================
  // 4. FROG / CHAMELEON / BULLFROG INSERTERS (2-bone IK organic grabber!)
  // =========================================================================
  if (
    variantItemId === 'burner_inserter' ||
    variantItemId === 'inserter' ||
    variantItemId === 'fast_inserter' ||
    variantItemId === 'long_handed_inserter' ||
    variantItemId === 'bulk_inserter' ||
    variantItemId === 'stack_inserter'
  ) {
    // Must match INSERTER_UPPER_ARM_LEN (1.65) and INSERTER_FOREARM_LEN (1.70) in CapytorioProceduralGeometry.ts
    const BIO_INSERTER_UPPER_ARM_LEN = 1.65;
    const BIO_INSERTER_FOREARM_LEN = 1.7;
    const isBurner = variantItemId === 'burner_inserter';
    const isFast = variantItemId === 'fast_inserter';
    const isLong = variantItemId === 'long_handed_inserter';
    const isBulk = variantItemId === 'bulk_inserter';
    const isRoyalStack = variantItemId === 'stack_inserter';
    const isWideJaw = isRoyalStack || isBulk;
    const frogHex = isBurner
      ? 0x65a30d
      : isFast
        ? 0x0ea5e9
        : isLong
          ? 0xef4444
          : isRoyalStack
            ? 0xf59e0b
            : isBulk
              ? 0x22c55e
              : 0x4ade80;
    const lilyMat = cachedMat('bio_frog_lilypad', { color: 0x15803d, roughness: 0.75 });
    const stumpMat = cachedMat('bio_frog_stump', { color: 0x78350f, roughness: 0.86 });
    const frogMat = cachedMat(`bio_frog_skin_${frogHex}`, { color: frogHex, roughness: 0.42, metalness: 0.08 });
    const bellyMat = cachedMat('bio_frog_belly', { color: 0xfef9c3, roughness: 0.55 });
    const crownMat = cachedMat('bio_frog_crown_gold', {
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.72,
    });
    const eyeWhiteMat = cachedMat('bio_frog_eye_w', { color: 0xfefce8, roughness: 0.2 });
    const pupilMat = cachedMat('bio_frog_pupil', { color: 0x09090b, roughness: 0.1 });
    const mouthMat = cachedMat('bio_frog_mouth', { color: 0x9f1239, roughness: 0.5 });
    const tongueMat = cachedMat('bio_frog_tongue', {
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.24,
      roughness: 0.26,
    });
    const tongueTipMat = cachedMat('bio_frog_tongue_tip', {
      color: 0xfb7185,
      emissive: 0xf43f5e,
      emissiveIntensity: 0.34,
      roughness: 0.2,
    });
    const burnerPotMat = cachedMat('bio_frog_burner_pot', { color: 0x334155, roughness: 0.65, metalness: 0.35 });
    const emberMat = cachedMat('bio_frog_burner_ember', {
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.95,
      roughness: 0.3,
    });

    // Notched lilypad + mossy wooden stump base (top sits cleanly under turret at y = 0.38)
    addPart(
      root,
      cachedGeo('bio_lily_pad_notched', () => new THREE.CylinderGeometry(0.78, 0.82, 0.1, 14, 1, false, 0.25, Math.PI * 2 - 0.5)),
      lilyMat,
      0,
      0.05,
      0
    );
    addPart(root, cachedGeo('bio_lily_stump', () => new THREE.CylinderGeometry(0.48, 0.56, 0.28, 9)), stumpMat, 0, 0.22, 0);

    // Swiveling Frog / Chameleon / Bullfrog body (`turret` at y = 0.38 facing -Z forward toward IK target!)
    const turret = new THREE.Group();
    turret.position.set(0, 0.38, 0);
    root.add(turret);
    const bodyScale = isRoyalStack ? 1.24 : isBulk ? 1.16 : isLong ? 0.92 : 1.0;
    addPart(
      turret,
      cachedGeo(`bio_frog_body_v2_${variantItemId}`, () => {
        const parts: THREE.BufferGeometry[] = [];
        const torso = new THREE.SphereGeometry(0.45, 10, 8);
        torso.scale(bodyScale * (isBulk ? 1.12 : 1.0), bodyScale * 0.78, bodyScale * 1.12);
        torso.translate(0, 0.22, 0.04);
        parts.push(torso);
        // Crouched frog hind haunches (+Z rear) & webbed feet flanking torso
        for (const sx of [-1, 1]) {
          const thigh = new THREE.SphereGeometry(0.22, 8, 6);
          thigh.scale(0.82 * bodyScale, 0.92 * bodyScale, 1.36 * bodyScale);
          thigh.translate(sx * 0.42 * bodyScale, 0.14 * bodyScale, 0.16 * bodyScale);
          parts.push(thigh);
          const foot = new THREE.BoxGeometry(0.18 * bodyScale, 0.06, 0.26 * bodyScale);
          foot.translate(sx * 0.48 * bodyScale, -0.02, -0.04 * bodyScale);
          parts.push(foot);
        }
        // Wide snout facing -Z forward toward the target belt/machine
        const snout = new THREE.SphereGeometry(0.24, 8, 6);
        snout.scale((isBulk ? 1.5 : 1.25) * bodyScale, 0.52 * bodyScale, 0.78 * bodyScale);
        snout.translate(0, 0.18 * bodyScale, -0.34 * bodyScale);
        parts.push(snout);
        if (isLong) {
          // Chameleon dorsal head crest leaning back (+Z) + curled spiral tail at rear (+Z)
          const crest = new THREE.ConeGeometry(0.18, 0.42, 6);
          crest.rotateX(0.48);
          crest.translate(0, 0.62, 0.12);
          const tail = new THREE.TorusGeometry(0.22, 0.065, 6, 12, Math.PI * 1.45);
          tail.rotateY(Math.PI * 0.5);
          tail.translate(0, 0.18, 0.56);
          parts.push(crest, tail);
        }
        return mergeSimpleIndexedGeometries(parts);
      }),
      frogMat,
      0,
      0,
      0
    );
    // Open rosy mouth cavity on front (-Z) where the grabber tongue emerges
    addPart(
      turret,
      cachedGeo('bio_frog_mouth_open', () => new THREE.SphereGeometry(0.2, 8, 6)),
      mouthMat,
      0,
      0.16 * bodyScale,
      -0.46 * bodyScale,
      0,
      0,
      0,
      1.15 * bodyScale,
      0.55 * bodyScale,
      0.45 * bodyScale
    );
    if (isBurner) {
      // Cozy rear cast-iron coal ember pot strapped on the Burner Toad's back (+Z)
      addPart(turret, cachedGeo('bio_frog_burner_pot_g', () => new THREE.CylinderGeometry(0.16, 0.2, 0.26, 8)), burnerPotMat, 0, 0.44, 0.34);
      addPart(turret, cachedGeo('bio_frog_burner_ember_g', () => new THREE.SphereGeometry(0.13, 7, 5)), emberMat, 0, 0.56, 0.34);
    }
    if (isFast) {
      // Vivid gold racing stripe along the Dart Frog's spine
      addPart(turret, cachedGeo('bio_frog_fast_stripe', () => new THREE.BoxGeometry(0.1, 0.08, 0.56)), crownMat, 0, 0.52, 0.1);
    }
    if (isRoyalStack) {
      // Giant Bullfrog puffed golden vocal sac facing -Z + royal gold crown
      addPart(turret, cachedGeo('bio_bullfrog_sac', () => new THREE.SphereGeometry(0.32, 8, 6)), bellyMat, 0, 0.1, -0.46, 0, 0, 0, 1.15, 0.82, 0.95);
      addPart(turret, cachedGeo('bio_bullfrog_crown', () => new THREE.CylinderGeometry(0.22, 0.16, 0.18, 6)), crownMat, 0, 0.82, -0.04);
    }
    // Bulging frog eyes facing forward (-Z) watching the grabbed item!
    addPart(turret, cachedGeo('bio_frog_eye', () => new THREE.SphereGeometry(0.14, 8, 6)), eyeWhiteMat, -0.22 * bodyScale, 0.54 * bodyScale, -0.24 * bodyScale);
    addPart(turret, cachedGeo('bio_frog_eye', () => new THREE.SphereGeometry(0.14, 8, 6)), eyeWhiteMat, 0.22 * bodyScale, 0.54 * bodyScale, -0.24 * bodyScale);
    addPart(turret, cachedGeo('bio_frog_pup', () => new THREE.SphereGeometry(0.07, 6, 6)), pupilMat, -0.22 * bodyScale, 0.56 * bodyScale, -0.35 * bodyScale);
    addPart(turret, cachedGeo('bio_frog_pup', () => new THREE.SphereGeometry(0.07, 6, 6)), pupilMat, 0.22 * bodyScale, 0.56 * bodyScale, -0.35 * bodyScale);

    // 2-bone IK Organic Sticky Tongue & Grabber Arm
    // Exact geometry parity with Classic IK solver:
    //   turret.y = 0.38, shoulderPivot.y = 0.22 (world shoulder Y = 0.38 + 0.22 * reachScale)
    //   upper arm along +Y (len 1.65), forearm along -Z (len 1.70), wristPivot at (0, 0, -1.70)
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(0, 0.22, 0);
    turret.add(shoulderPivot);
    addPart(
      shoulderPivot,
      cachedGeo('bio_tongue_seg1_v2', () => {
        const parts: THREE.BufferGeometry[] = [];
        const baseOrb = new THREE.SphereGeometry(0.13, 8, 6);
        parts.push(baseOrb);
        const shaft = new THREE.CylinderGeometry(0.082, 0.115, BIO_INSERTER_UPPER_ARM_LEN, 9);
        shaft.translate(0, BIO_INSERTER_UPPER_ARM_LEN * 0.5, 0);
        parts.push(shaft);
        // Organic muscle rings along upper tongue-arm for clear 3/4 silhouette
        for (const ry of [0.46, 0.92, 1.32]) {
          const ring = new THREE.TorusGeometry(0.098, 0.026, 6, 10);
          ring.rotateX(Math.PI * 0.5);
          ring.translate(0, ry, 0);
          parts.push(ring);
        }
        return mergeSimpleIndexedGeometries(parts);
      }),
      tongueMat,
      0,
      0,
      0
    );

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, BIO_INSERTER_UPPER_ARM_LEN, 0);
    shoulderPivot.add(elbowPivot);
    addPart(
      elbowPivot,
      cachedGeo('bio_tongue_seg2_v2', () => {
        const parts: THREE.BufferGeometry[] = [];
        // Smooth spherical elbow knuckle bridging upper arm & forearm with zero gap
        const knuckle = new THREE.SphereGeometry(0.115, 8, 6);
        parts.push(knuckle);
        // Forearm extends strictly along -Z to match analytical 2-bone IK solver!
        const shaft = new THREE.CylinderGeometry(0.068, 0.088, BIO_INSERTER_FOREARM_LEN, 9);
        shaft.rotateX(Math.PI * 0.5);
        shaft.translate(0, 0, -BIO_INSERTER_FOREARM_LEN * 0.5);
        parts.push(shaft);
        for (const rz of [-0.46, -0.94, -1.36]) {
          const ring = new THREE.TorusGeometry(0.082, 0.024, 6, 10);
          ring.translate(0, 0, rz);
          parts.push(ring);
        }
        return mergeSimpleIndexedGeometries(parts);
      }),
      tongueMat,
      0,
      0,
      0
    );

    const wristPivot = new THREE.Group();
    wristPivot.position.set(0, 0, -BIO_INSERTER_FOREARM_LEN);
    elbowPivot.add(wristPivot);
    addPart(
      wristPivot,
      cachedGeo(isWideJaw ? 'bio_tongue_pad_wide_v2' : 'bio_tongue_pad_v2', () => {
        const parts: THREE.BufferGeometry[] = [];
        const pad = new THREE.SphereGeometry(isWideJaw ? 0.19 : 0.15, 9, 7);
        pad.scale(isWideJaw ? 1.35 : 1.15, 0.72, 1.05);
        pad.translate(0, -0.02, 0);
        parts.push(pad);
        const neckRing = new THREE.TorusGeometry(0.095, 0.03, 6, 10);
        neckRing.translate(0, 0, 0.11);
        parts.push(neckRing);
        return mergeSimpleIndexedGeometries(parts);
      }),
      tongueTipMat,
      0,
      0,
      0
    );
    // Curved cupping organic grabber pincers (open wide on reach, clamp tightly around held item!)
    const bioJawGeo = cachedGeo(isWideJaw ? 'bio_tongue_jaw_wide_v2' : 'bio_tongue_jaw_v2', () => {
      const parts: THREE.BufferGeometry[] = [];
      if (isWideJaw) {
        for (const fz of [-0.1, 0.1]) {
          const upper = new THREE.CylinderGeometry(0.045, 0.055, 0.2, 7);
          upper.rotateZ(-0.28);
          upper.translate(-0.03, -0.09, fz);
          const tip = new THREE.CylinderGeometry(0.035, 0.048, 0.18, 7);
          tip.rotateZ(0.38);
          tip.translate(0.015, -0.24, fz);
          parts.push(upper, tip);
        }
        const padBar = new THREE.CylinderGeometry(0.04, 0.04, 0.28, 7);
        padBar.rotateX(Math.PI * 0.5);
        padBar.translate(0.02, -0.29, 0);
        parts.push(padBar);
        return mergeSimpleIndexedGeometries(parts);
      }
      const upper = new THREE.CylinderGeometry(0.042, 0.052, 0.18, 7);
      upper.rotateZ(-0.26);
      upper.translate(-0.025, -0.08, 0);
      const tip = new THREE.CylinderGeometry(0.032, 0.044, 0.17, 7);
      tip.rotateZ(0.36);
      tip.translate(0.012, -0.22, 0);
      const tipBulb = new THREE.SphereGeometry(0.048, 6, 5);
      tipBulb.translate(0.035, -0.28, 0);
      parts.push(upper, tip, tipBulb);
      return mergeSimpleIndexedGeometries(parts);
    });
    const jawX = isWideJaw ? 0.18 : 0.14;
    const jawL = addPart(wristPivot, bioJawGeo, tongueTipMat, -jawX, -0.05, 0);
    const jawR = addPart(wristPivot, bioJawGeo, tongueTipMat, jawX, -0.05, 0, 0, 0, 0, -1, 1, 1);

    const heldMount = new THREE.Group();
    heldMount.position.set(0, -0.28, 0);
    wristPivot.add(heldMount);

    root.userData.turret = turret;
    root.userData.shoulderPivot = shoulderPivot;
    root.userData.elbowPivot = elbowPivot;
    root.userData.wristPivot = wristPivot;
    root.userData.jawL = jawL;
    root.userData.jawR = jawR;
    root.userData.heldMount = heldMount;
    return root;
  }

  // =========================================================================
  // 5. GIANT SNAIL STORAGE & PHEROMONE-BLOSSOM LOGISTIC CHESTS
  // =========================================================================
  if (
    variantItemId === 'wooden_chest' ||
    variantItemId === 'iron_chest' ||
    variantItemId === 'steel_chest' ||
    variantItemId === 'active_provider_chest' ||
    variantItemId === 'passive_provider_chest' ||
    variantItemId === 'storage_chest' ||
    variantItemId === 'buffer_chest' ||
    variantItemId === 'requester_chest'
  ) {
    const shellHex =
      variantItemId === 'active_provider_chest'
        ? 0xa855f7
        : variantItemId === 'passive_provider_chest'
          ? 0xef4444
          : variantItemId === 'storage_chest'
            ? 0xeab308
            : variantItemId === 'buffer_chest'
              ? 0x22c55e
              : variantItemId === 'requester_chest'
                ? 0x3b82f6
                : variantItemId === 'steel_chest'
                  ? 0x94a3b8
                  : variantItemId === 'iron_chest'
                    ? 0x64748b
                    : 0xb45309;
    const isLogistic =
      variantItemId !== 'wooden_chest' &&
      variantItemId !== 'iron_chest' &&
      variantItemId !== 'steel_chest';

    const bodyMat = cachedMat('bio_snail_foot', { color: 0xfef3c7, roughness: 0.7 });
    const shellMat = cachedMat(`bio_snail_shell_${shellHex}`, {
      color: shellHex,
      emissive: isLogistic ? shellHex : 0x000000,
      emissiveIntensity: isLogistic ? 0.35 : 0,
      roughness: 0.35,
      metalness: variantItemId === 'steel_chest' ? 0.55 : 0.12,
    });
    const swirlMat = cachedMat('bio_snail_swirl', { color: 0xfffbeb, roughness: 0.45 });
    const calyxMat = cachedMat('bio_snail_calyx', { color: 0x16a34a, roughness: 0.65 });
    const stamenMat = cachedMat('bio_snail_stamen', {
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    const eyeMat = cachedMat('bio_snail_eye', { color: 0x1c1917, roughness: 0.2 });

    // Soft snail foot & peeking head
    addPart(root, cachedGeo('bio_snail_base', () => new THREE.CapsuleGeometry(0.32, 0.72, 6, 10)), bodyMat, 0, 0.24, 0.12, Math.PI * 0.5, 0, 0);
    // Wiggly eyestalks peeking out front!
    addPart(root, cachedGeo('bio_snail_stalk', () => new THREE.CylinderGeometry(0.035, 0.045, 0.38, 6)), bodyMat, -0.14, 0.52, 0.62, 0.35, 0, 0.18);
    addPart(root, cachedGeo('bio_snail_stalk', () => new THREE.CylinderGeometry(0.035, 0.045, 0.38, 6)), bodyMat, 0.14, 0.52, 0.62, 0.35, 0, -0.18);
    addPart(root, cachedGeo('bio_snail_eye_b', () => new THREE.SphereGeometry(0.06, 6, 6)), eyeMat, -0.18, 0.7, 0.74);
    addPart(root, cachedGeo('bio_snail_eye_b', () => new THREE.SphereGeometry(0.06, 6, 6)), eyeMat, 0.18, 0.7, 0.74);
    // Multi-whorl coiled spiral snail shell (tapered outer whorl + mid-whorl + apex dome!)
    addPart(
      root,
      cachedGeo('bio_snail_shell_coiled', () => {
        const parts: THREE.BufferGeometry[] = [];
        const outerWhorl = new THREE.TorusGeometry(0.42, 0.27, 10, 16);
        outerWhorl.rotateY(Math.PI * 0.5);
        parts.push(outerWhorl);
        const core = new THREE.SphereGeometry(0.46, 12, 10);
        core.scale(0.84, 1.0, 1.02);
        parts.push(core);
        for (const sx of [-0.34, 0.34]) {
          const midWhorl = new THREE.TorusGeometry(0.24, 0.11, 8, 14);
          midWhorl.rotateY(Math.PI * 0.5);
          midWhorl.translate(sx, 0, 0);
          const apex = new THREE.SphereGeometry(0.14, 8, 6);
          apex.translate(sx * 1.24, 0, 0);
          parts.push(midWhorl, apex);
        }
        return mergeSimpleIndexedGeometries(parts);
      }),
      shellMat,
      0,
      0.82,
      -0.14
    );
    // Contrasting cream shell spiral stripe band
    addPart(
      root,
      cachedGeo('bio_snail_spiral_stripe', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-0.36, 0.36]) {
          const ring = new THREE.TorusGeometry(0.32, 0.055, 6, 14);
          ring.rotateY(Math.PI * 0.5);
          ring.translate(sx, 0, 0);
          parts.push(ring);
        }
        const ridge = new THREE.TorusGeometry(0.62, 0.048, 6, 16);
        ridge.rotateY(Math.PI * 0.5);
        parts.push(ridge);
        return mergeSimpleIndexedGeometries(parts);
      }),
      swirlMat,
      0,
      0.82,
      -0.14
    );
    // Sculpted 5-petal glowing pheromone blossoms + green calyx + golden stamen per Logistic Snail role!
    if (isLogistic) {
      addPart(root, cachedGeo('bio_snail_blossom_calyx', () => new THREE.CylinderGeometry(0.22, 0.12, 0.16, 6)), calyxMat, 0, 1.48, -0.14);
      const petalTilt =
        variantItemId === 'active_provider_chest'
          ? 0.52
          : variantItemId === 'passive_provider_chest'
            ? 0.85
            : variantItemId === 'storage_chest'
              ? 1.05
              : variantItemId === 'buffer_chest'
                ? 0.68
                : 0.38;
      const petalCount =
        variantItemId === 'buffer_chest' ? 6 : variantItemId === 'requester_chest' ? 4 : 5;
      addPart(
        root,
        cachedGeo(`bio_snail_blossom_${variantItemId}`, () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let pi = 0; pi < petalCount; pi++) {
            const ang = (pi / petalCount) * Math.PI * 2;
            const petal = new THREE.SphereGeometry(0.16, 7, 5);
            petal.scale(0.68, 1.45, 0.32);
            petal.rotateX(petalTilt);
            petal.translate(0, 0.18, 0.15);
            petal.rotateY(ang);
            parts.push(petal);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        shellMat,
        0,
        1.52,
        -0.14
      );
      addPart(root, cachedGeo('bio_snail_blossom_stamen', () => new THREE.SphereGeometry(0.12, 8, 6)), stamenMat, 0, 1.64, -0.14);
    }
    return root;
  }

  // =========================================================================
  // 6. TIERED GOLDEN BEEHIVE BEEPORT (4x4, quality scales taller + royal crowns!)
  // =========================================================================
  if (variantItemId === 'beeport') {
    const woodMat = cachedMat('bio_hive_stand', { color: 0x78350f, roughness: 0.8 });
    const darkMat = cachedMat('bio_kennel_door', { color: 0x1c1917, roughness: 0.95 });
    const combMat = cachedMat('bio_hive_comb', {
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      roughness: 0.42,
    });
    const honeyMat = cachedMat('bio_hive_honey_glaze', {
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.55,
      roughness: 0.18,
    });
    // Organic mossy tree-stump collar beneath the central skep (zero flat square slab!)
    addPart(root, cachedGeo('bio_hive_stump_ring', () => new THREE.CylinderGeometry(2.35, 2.75, 0.28, 10)), woodMat, 0, 0.14, 0);
    // Central grand hexagonal honeycomb skep tower scaling vertically with quality while staying strictly inside 4x4!
    const h = 3.2 * qScale;
    const r = 1.95 * Math.min(1.1, 0.95 + qScale * 0.06);
    addPart(root, cachedGeo('bio_hive_hex_1', () => new THREE.CylinderGeometry(0.88, 1.0, 1.0, 6)), combMat, 0, 0.24 + h * 0.42, 0, 0, 0, 0, r, h * 0.84, r);
    // Stacked horizontal woven golden skep coil rings + dripping honey beads
    for (let si = 0; si < 3; si++) {
      const sy = 0.24 + h * (0.24 + si * 0.24);
      const sr = r * (0.98 - si * 0.04);
      addPart(root, cachedGeo('bio_hive_skep_ring', () => new THREE.TorusGeometry(1.0, 0.09, 6, 12)), honeyMat, 0, sy, 0, Math.PI * 0.5, 0, 0, sr, sr, 1);
    }
    addPart(root, cachedGeo('bio_hive_dome', () => new THREE.SphereGeometry(1.0, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), honeyMat, 0, 0.24 + h * 0.82, 0, 0, 0, 0, r * 0.92, r * 0.55, r * 0.92);
    // Arched timber bee-landing porch + dark recessed hive entrance slots on 4 cardinal faces
    for (let fi = 0; fi < 4; fi++) {
      const fa = (fi / 4) * Math.PI * 2;
      const dist = r * 0.92;
      addPart(root, cachedGeo('bio_hive_slot', () => new THREE.BoxGeometry(0.72, 0.48, 0.2)), darkMat, Math.sin(fa) * dist, 0.68, Math.cos(fa) * dist, 0, fa, 0);
      addPart(root, cachedGeo('bio_hive_porch', () => new THREE.BoxGeometry(1.08, 0.14, 0.54)), woodMat, Math.sin(fa) * (dist + 0.22), 0.4, Math.cos(fa) * (dist + 0.22), 0, fa, 0);
      addPart(root, cachedGeo('bio_hive_porch_arch', () => new THREE.TorusGeometry(0.46, 0.08, 6, 10, Math.PI)), woodMat, Math.sin(fa) * (dist + 0.12), 0.78, Math.cos(fa) * (dist + 0.12), 0, fa, 0);
      // Dripping golden honey bead beneath the crown rim
      addPart(root, cachedGeo('bio_hive_honey_drop', () => new THREE.SphereGeometry(0.16, 7, 5)), honeyMat, Math.sin(fa + 0.4) * r * 0.92, 0.24 + h * 0.78, Math.cos(fa + 0.4) * r * 0.92, 0, 0, 0, 0.85, 1.55, 0.85);
    }
    // Royal honeycomb crown spire & halo ring for higher-quality Beeports
    if (qScale > 1.05) {
      const spireH = 0.72 * qScale;
      addPart(root, cachedGeo('bio_hive_crown_spire', () => new THREE.ConeGeometry(0.55, 1.0, 6)), honeyMat, 0, 0.24 + h * 0.82 + r * 0.46 + spireH * 0.5, 0, 0, 0, 0, 0.9, spireH, 0.9);
      addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), honeyMat, 0, 0.24 + h * 0.82 + r * 0.42, 0, Math.PI * 0.5, 0, 0, r * 0.75, r * 0.75, 1);
    }
    // Corner nectar/honeycomb turret cells sitting directly on the meadow grass
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      addPart(root, cachedGeo('bio_hive_hex_1', () => new THREE.CylinderGeometry(0.88, 1.0, 1.0, 6)), combMat, Math.cos(a) * 2.15, h * 0.26, Math.sin(a) * 2.15, 0, 0, 0, 0.75, h * 0.52, 0.75);
      addPart(root, cachedGeo('bio_hive_dome', () => new THREE.SphereGeometry(1.0, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), honeyMat, Math.cos(a) * 2.15, h * 0.52, Math.sin(a) * 2.15, 0, 0, 0, 0.7, 0.45, 0.7);
      if (qScale > 1.25) {
        addPart(root, cachedGeo('bio_hive_crown_spire', () => new THREE.ConeGeometry(0.55, 1.0, 6)), honeyMat, Math.cos(a) * 2.15, h * 0.52 + 0.65, Math.sin(a) * 2.15, 0, 0, 0, 0.52, 0.68, 0.52);
      }
    }

    // Normalize 4x4 Hive structure before adding root-space orbiting patrol bees
    normalizeBioModel(root, 3.8, 2.02, 3.8);

    // 6 Orbiting Golden Patrol Bees around the Beehive (wired to userData.roboDrones for live hover animation!)
    const beeBodyMat = cachedMat('bio_hive_patrol_bee', {
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const beeWingMat = cachedMat('bio_hive_patrol_wing', {
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.75,
      roughness: 0.2,
    });
    const roboDrones: THREE.Object3D[] = [];
    for (let d = 0; d < 6; d++) {
      const beeGrp = new THREE.Group();
      const ang = (d / 6) * Math.PI * 2;
      beeGrp.position.set(Math.cos(ang) * 0.78, 1.55 + (d % 2) * 0.14, Math.sin(ang) * 0.78);
      beeGrp.scale.set(1 / 3.8, 1 / 2.02, 1 / 3.8);
      addPart(beeGrp, cachedGeo('bio_patrol_bee_body', () => new THREE.CapsuleGeometry(0.16, 0.3, 4, 8)), beeBodyMat, 0, 0, 0, Math.PI * 0.5, 0, 0);
      addPart(beeGrp, cachedGeo('bio_patrol_bee_wing', () => new THREE.BoxGeometry(0.46, 0.03, 0.18)), beeWingMat, 0, 0.15, 0);
      beeGrp.visible = false;
      root.add(beeGrp);
      roboDrones.push(beeGrp);
    }
    root.userData.roboDrones = roboDrones;
    root.userData.isRadarDish = true;
    return root;
  }

  // =========================================================================
  // 7. MINE-RIM HITCHING POST & COZY DOG SHIFT KENNEL
  // =========================================================================
  if (variantItemId === 'hitch_post') {
    const postMat = cachedMat('bio_hitch_wood', { color: 0x92400e, roughness: 0.82 });
    const ringMat = cachedMat('bio_hitch_gold', { color: 0xfbbf24, roughness: 0.25, metalness: 0.8 });
    const stoneMat = cachedMat('bio_hitch_stone', { color: 0x78716c, roughness: 0.85 });
    const ropeMat = cachedMat('bio_miner_rope', { color: 0xd6b06b, roughness: 0.85 });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    const lanternCapMat = cachedMat('bio_hitch_lantern_cap', {
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.72,
      roughness: 0.3,
    });
    // Mossy cobble cluster base
    addPart(root, cachedGeo('bio_hitch_cobble', () => new THREE.CylinderGeometry(0.46, 0.58, 0.18, 8)), stoneMat, 0, 0.09, -0.35);
    addPart(root, cachedGeo('bio_hitch_moss_pad', () => new THREE.CylinderGeometry(0.62, 0.72, 0.09, 8)), mossMat, 0, 0.045, -0.35);
    addPart(root, cachedGeo('bio_hitch_pole', () => new THREE.CylinderGeometry(0.16, 0.21, 1.62, 8)), postMat, 0, 0.81, -0.35);
    // Wooden cross-brace hook arm + coiled hemp rope + golden hitch ring + glowing mushroom lantern cap
    addPart(root, cachedGeo('bio_hitch_crossbar', () => new THREE.BoxGeometry(0.68, 0.12, 0.14)), postMat, 0, 1.24, -0.35);
    addPart(root, cachedGeo('bio_hitch_rope_wrap', () => new THREE.TorusGeometry(0.22, 0.055, 6, 12)), ropeMat, 0, 0.72, -0.35, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('bio_hitch_rope_wrap', () => new THREE.TorusGeometry(0.22, 0.055, 6, 12)), ropeMat, 0, 0.84, -0.35, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('bio_hitch_ring', () => new THREE.TorusGeometry(0.24, 0.055, 8, 14)), ringMat, 0, 1.08, -0.1);
    addPart(root, cachedGeo('bio_hitch_cap_glow', () => new THREE.SphereGeometry(0.32, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56)), lanternCapMat, 0, 1.58, -0.35, 0, 0, 0, 1.0, 0.72, 1.0);
    return root;
  }

  if (variantItemId === 'dog_shift_kennel') {
    const timberMat = cachedMat('bio_kennel_timber', { color: 0xb45309, roughness: 0.78 });
    const postMat = cachedMat('bio_hitch_wood', { color: 0x78350f, roughness: 0.84 });
    const roofMat = cachedMat('bio_kennel_roof', { color: 0x15803d, roughness: 0.72 });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    const stoneMat = cachedMat('bio_hitch_stone', { color: 0x78716c, roughness: 0.85 });
    const doorMat = cachedMat('bio_kennel_door', { color: 0x1c1917, roughness: 0.95 });
    const bowlMat = cachedMat('bio_kennel_bowl', { color: 0x92400e, roughness: 0.6 });
    const orangeMat = cachedMat('bio_kennel_orange', { color: 0xf97316, roughness: 0.42 });
    const lanternMat = cachedMat('bio_kennel_lantern', {
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    // Mossy cobble entry apron + timber cottage walls with framed corner posts
    addPart(root, cachedGeo('bio_kennel_apron', () => new THREE.CylinderGeometry(1.55, 1.75, 0.14, 10)), stoneMat, 0, 0.07, 2.25, 0, 0, 0, 1.35, 1, 0.65);
    addPart(root, cachedGeo('bio_kennel_body', () => new THREE.BoxGeometry(4.6, 2.2, 4.2)), timberMat, 0, 1.12, 0);
    for (const cx of [-2.28, 2.28]) {
      for (const cz of [-2.08, 2.08]) {
        addPart(root, cachedGeo('bio_kennel_cpost', () => new THREE.BoxGeometry(0.28, 2.32, 0.28)), postMat, cx, 1.16, cz);
      }
    }
    // Pitched shingled gable roof + overhanging eaves + mossy ridge beam + tiny stone chimney
    addPart(
      root,
      cachedGeo('bio_kennel_gable_roof', () => {
        const slopeL = new THREE.BoxGeometry(3.45, 0.26, 5.05);
        slopeL.rotateZ(0.56);
        slopeL.translate(-1.38, 2.94, 0);
        const slopeR = new THREE.BoxGeometry(3.45, 0.26, 5.05);
        slopeR.rotateZ(-0.56);
        slopeR.translate(1.38, 2.94, 0);
        const gableF = new THREE.CylinderGeometry(0.01, 2.45, 1.56, 3);
        gableF.scale(1.0, 1.0, 0.08);
        gableF.translate(0, 2.94, 2.06);
        const gableB = new THREE.CylinderGeometry(0.01, 2.45, 1.56, 3);
        gableB.scale(1.0, 1.0, 0.08);
        gableB.translate(0, 2.94, -2.06);
        return mergeSimpleIndexedGeometries([slopeL, slopeR, gableF, gableB]);
      }),
      roofMat,
      0,
      0,
      0
    );
    addPart(root, cachedGeo('bio_kennel_ridge', () => new THREE.BoxGeometry(0.38, 0.28, 5.22)), mossMat, 0, 3.82, 0);
    addPart(root, cachedGeo('bio_kennel_chimney', () => new THREE.BoxGeometry(0.68, 1.15, 0.68)), stoneMat, -1.45, 3.72, -1.1);
    // Framed recessed dark arched doggy doorway + warm glowing porch lantern overhead
    addPart(root, cachedGeo('bio_kennel_door_frame', () => new THREE.TorusGeometry(0.92, 0.14, 6, 12, Math.PI)), postMat, 0, 0.92, 2.14);
    addPart(root, cachedGeo('bio_kennel_arch', () => new THREE.CylinderGeometry(0.82, 0.82, 0.28, 12)), doorMat, 0, 0.88, 2.04, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('bio_kennel_door_rect', () => new THREE.BoxGeometry(1.64, 0.92, 0.28)), doorMat, 0, 0.46, 2.04);
    addPart(root, cachedGeo('bio_kennel_lantern_g', () => new THREE.SphereGeometry(0.24, 8, 6)), lanternMat, 0, 2.26, 2.38);
    // Welcoming wooden treat bowl heaped with Fresh Oranges beside the doorway!
    addPart(root, cachedGeo('bio_treat_bowl', () => new THREE.CylinderGeometry(0.62, 0.46, 0.26, 10)), bowlMat, 1.78, 0.13, 2.48);
    for (const [ox, oy, oz] of [
      [1.62, 0.3, 2.44],
      [1.92, 0.3, 2.44],
      [1.78, 0.3, 2.64],
      [1.78, 0.46, 2.5],
    ]) {
      addPart(root, cachedGeo('bio_treat_orange', () => new THREE.SphereGeometry(0.18, 7, 5)), orangeMat, ox, oy, oz);
    }
    return root;
  }

  // =========================================================================
  // 8. LIVING BIO SAUSAGE-DOG MINERS (ground-seated hitching posts + ore dig pits, zero flat slabs!)
  // =========================================================================
  if (variantItemId === 'electric_mining_drill') {
    // 3x3 tiles (7.5m x 7.5m, half = 3.75m, output edge z = -3.75m). Normalized against [2.86, 1.72, 2.86].
    const postMat = cachedMat('bio_hitch_wood', { color: 0x92400e, roughness: 0.82 });
    const barkMat = cachedMat('bio_miner_bark', { color: 0x5c3416, roughness: 0.9 });
    const ringMat = cachedMat('bio_hitch_gold', { color: 0xfbbf24, roughness: 0.25, metalness: 0.8 });
    const ropeMat = cachedMat('bio_miner_rope', { color: 0xd6b06b, roughness: 0.85 });
    const stoneMat = cachedMat('bio_hitch_stone', { color: 0x78716c, roughness: 0.85 });
    const pitMat = cachedMat('bio_miner_pit_earth', { color: 0x4b3621, roughness: 0.95 });
    const mossCapMat = cachedMat('bio_miner_moss_cap', {
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.42,
    });

    // Twin carved timber Mine-Rim Hitching Posts straddling output edge (z = -3.15), leaving x=0 open for dog tail & ore output!
    for (const sx of [-0.94, 0.94]) {
      addPart(root, cachedGeo('bio_miner_cobble', () => new THREE.CylinderGeometry(0.36, 0.46, 0.16, 8)), stoneMat, sx, 0.08, -3.15);
      addPart(root, cachedGeo('bio_miner_post', () => new THREE.CylinderGeometry(0.16, 0.21, 1.85, 8)), postMat, sx, 0.92, -3.15);
      addPart(root, cachedGeo('bio_miner_cap_shroom', () => new THREE.SphereGeometry(0.28, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossCapMat, sx, 1.82, -3.15, 0, 0, 0, 1.1, 0.7, 1.1);
    }
    // Overhead wooden hitch arch beam + hanging golden tether ring + coiled hemp rope
    addPart(root, cachedGeo('bio_miner_beam', () => new THREE.CylinderGeometry(0.11, 0.11, 2.08, 8)), barkMat, 0, 1.56, -3.15, 0, 0, Math.PI * 0.5);
    addPart(root, cachedGeo('bio_miner_ring', () => new THREE.TorusGeometry(0.2, 0.045, 8, 12)), ringMat, 0, 1.32, -3.12);
    addPart(root, cachedGeo('bio_miner_rope_coil', () => new THREE.TorusGeometry(0.24, 0.055, 6, 12)), ropeMat, -0.94, 0.65, -3.15, Math.PI * 0.5, 0, 0);

    // Excavated dark-earth ore dig pit + natural rim boulders at far digging end (z = +2.2)
    addPart(root, cachedGeo('bio_miner_pit', () => new THREE.CylinderGeometry(1.18, 1.38, 0.12, 12)), pitMat, 0, 0.05, 2.25);
    const rocks: Array<[number, number, number]> = [
      [-1.12, 0.2, 1.75],
      [1.15, 0.22, 1.95],
      [-0.78, 0.18, 3.05],
      [0.85, 0.17, 2.95],
      [0.05, 0.16, 3.25],
    ];
    for (let i = 0; i < rocks.length; i++) {
      const [rx, ry, rz] = rocks[i];
      addPart(root, cachedGeo('bio_miner_rock', () => new THREE.DodecahedronGeometry(0.28, 0)), stoneMat, rx, ry, rz, i * 0.6, i * 1.1, 0, 1.15, 0.72, 1.0);
    }

    // Normalize 3x3 world-meter props against resolveMachineVisualScale [2.86, 1.72, 2.86]
    normalizeBioModel(root, 2.86, 1.72, 2.86);

    // Swirling kicked-up earth pebble ring centered at the excavated dig pit (z = +2.25 m, wired to batcher drill spinPart!)
    const spinGroup = new THREE.Group();
    spinGroup.position.set(0, 0.14 / 1.72, 2.25 / 2.86);
    const swirlMesh = addPart(
      spinGroup,
      cachedGeo('bio_miner_swirl_ring', () => {
        const g = new THREE.TorusGeometry(0.3, 0.04, 5, 10);
        g.rotateX(Math.PI * 0.5);
        return g;
      }),
      pitMat,
      0,
      0,
      0
    );
    swirlMesh.castShadow = false;
    const clod = addPart(
      spinGroup,
      cachedGeo('bio_miner_dig_clod', () => {
        const g = new THREE.DodecahedronGeometry(0.18, 0);
        g.scale(1 / 2.86, 1 / 1.72, 1 / 2.86);
        return g;
      }),
      stoneMat,
      0.22,
      0.06,
      0.08
    );
    clod.castShadow = false;
    root.add(spinGroup);
    root.userData.spinPart = spinGroup;
    root.userData.spinBaseY = 0.14 / 1.72;

    // Glowing bioluminescent spore-lantern atop the left hitching post (pre-compensated spherical orb!)
    const lampMat = cachedMat('bio_status_lamp', {
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const lamp = addPart(
      root,
      cachedGeo('bio_miner_lamp', () => {
        const g = new THREE.SphereGeometry(0.22, 8, 6);
        g.scale(1 / 2.86, 1 / 1.72, 1 / 2.86);
        return g;
      }),
      lampMat,
      -0.94 / 2.86,
      2.08 / 1.72,
      -3.15 / 2.86
    );
    lamp.castShadow = false;
    root.userData.statusLamp = lamp;
    return root;
  }

  if (variantItemId === 'burner_mining_drill') {
    // 2x2 tiles (5.0m x 5.0m, native [1,1,1]). Asymmetric output at x = -1.25 (flips to +1.25), output edge z = -2.5m.
    const postMat = cachedMat('bio_hitch_wood', { color: 0x92400e, roughness: 0.82 });
    const barkMat = cachedMat('bio_miner_bark', { color: 0x5c3416, roughness: 0.9 });
    const ringMat = cachedMat('bio_hitch_gold', { color: 0xfbbf24, roughness: 0.25, metalness: 0.8 });
    const stoneMat = cachedMat('bio_hitch_stone', { color: 0x78716c, roughness: 0.85 });
    const pitMat = cachedMat('bio_miner_pit_earth', { color: 0x4b3621, roughness: 0.95 });
    const emberMat = cachedMat('bio_hearth_glow', {
      color: 0xfb923c,
      emissive: 0xea580c,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    // Asymmetric output hitching post + lean-to brace + dig-hollow & rubble rocks (centered on output lane x = -1.25)
    const chuteGroup = new THREE.Group();
    chuteGroup.position.set(-1.25, 0, 0);
    addPart(chuteGroup, cachedGeo('bio_bminer_cobble', () => new THREE.CylinderGeometry(0.32, 0.42, 0.14, 8)), stoneMat, -0.58, 0.07, -1.95);
    addPart(chuteGroup, cachedGeo('bio_bminer_post', () => new THREE.CylinderGeometry(0.14, 0.18, 1.48, 8)), postMat, -0.58, 0.74, -1.95);
    addPart(chuteGroup, cachedGeo('bio_bminer_brace', () => new THREE.BoxGeometry(0.12, 1.08, 0.12)), barkMat, -0.58, 0.56, -1.52, -0.58, 0, 0);
    addPart(chuteGroup, cachedGeo('bio_bminer_ring', () => new THREE.TorusGeometry(0.18, 0.042, 6, 10)), ringMat, -0.4, 0.95, -1.95, 0, Math.PI * 0.5, 0);
    addPart(chuteGroup, cachedGeo('bio_bminer_pit', () => new THREE.CylinderGeometry(0.88, 1.05, 0.1, 10)), pitMat, 0, 0.05, 1.35);
    for (const [rx, rz] of [
      [-0.75, 1.82],
      [0.68, 1.75],
      [0.05, 2.08],
    ]) {
      addPart(chuteGroup, cachedGeo('bio_miner_rock', () => new THREE.DodecahedronGeometry(0.24, 0)), stoneMat, rx, 0.14, rz, rx, rz, 0, 1.1, 0.7, 1.0);
    }
    root.add(chuteGroup);
    root.userData.asymmetricChute = chuteGroup;

    // Opposing cozy stone-ringed Coal Campfire Basket with crossed firewood logs warming the miner dog (flips opposite chute!)
    const mirrorPart = new THREE.Group();
    mirrorPart.position.set(1.2, 0, 0);
    addPart(mirrorPart, cachedGeo('bio_bminer_fire_ring', () => new THREE.TorusGeometry(0.68, 0.18, 6, 10)), stoneMat, 0, 0.16, 0.15, Math.PI * 0.5, 0, 0);
    addPart(mirrorPart, cachedGeo('bio_bminer_log', () => new THREE.CylinderGeometry(0.09, 0.1, 1.02, 7)), barkMat, 0, 0.22, 0.15, 0.24, 0.4, Math.PI * 0.5);
    addPart(mirrorPart, cachedGeo('bio_bminer_log', () => new THREE.CylinderGeometry(0.09, 0.1, 1.02, 7)), barkMat, 0, 0.24, 0.15, -0.24, -0.8, Math.PI * 0.5);
    const hearthMesh = addPart(mirrorPart, cachedGeo('bio_bminer_embers', () => new THREE.ConeGeometry(0.54, 0.46, 8)), emberMat, 0, 0.34, 0.15);
    root.add(mirrorPart);
    root.userData.asymmetricMirrorPart = mirrorPart;
    root.userData.hearthMesh = hearthMesh;
    return root;
  }

  if (variantItemId === 'big_mining_drill') {
    // 5x5 tiles (12.5m x 12.5m, native [1,1,1], output edge z = -6.25m, centered x = 0)
    const postMat = cachedMat('bio_big_miner_wood', { color: 0x7c2d12, roughness: 0.8 });
    const barkMat = cachedMat('bio_miner_bark', { color: 0x5c3416, roughness: 0.9 });
    const ringMat = cachedMat('bio_big_miner_gold', { color: 0xfacc15, roughness: 0.22, metalness: 0.85 });
    const stoneMat = cachedMat('bio_hitch_stone', { color: 0x78716c, roughness: 0.85 });
    const pitMat = cachedMat('bio_miner_pit_earth', { color: 0x4b3621, roughness: 0.95 });
    const glowCapMat = cachedMat('bio_big_miner_cap', {
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    const lanternMat = cachedMat('bio_big_miner_lantern', {
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });

    for (const sx of [-1.48, 1.48]) {
      addPart(root, cachedGeo('bio_big_miner_cobble', () => new THREE.CylinderGeometry(0.55, 0.7, 0.24, 8)), stoneMat, sx, 0.12, -5.35);
      addPart(root, cachedGeo('bio_big_miner_post', () => new THREE.CylinderGeometry(0.24, 0.32, 2.75, 8)), postMat, sx, 1.38, -5.35);
      // Diagonal A-frame gantry buttress legs bracing the heavy timber hitch arch
      addPart(root, cachedGeo('bio_big_miner_brace', () => new THREE.BoxGeometry(0.2, 2.25, 0.2)), barkMat, sx * 1.28, 1.05, -4.85, -0.35, 0, sx > 0 ? 0.28 : -0.28);
      addPart(root, cachedGeo('bio_big_miner_cap_g', () => new THREE.SphereGeometry(0.45, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), glowCapMat, sx, 2.72, -5.35, 0, 0, 0, 1.15, 0.72, 1.15);
      // Hanging warm work lanterns flanking the hitch crossbar
      addPart(root, cachedGeo('bio_big_miner_lamp_g', () => new THREE.SphereGeometry(0.26, 8, 6)), lanternMat, sx * 0.68, 2.02, -5.25);
    }
    addPart(root, cachedGeo('bio_big_miner_beam', () => new THREE.CylinderGeometry(0.18, 0.18, 3.45, 8)), postMat, 0, 2.34, -5.35, 0, 0, Math.PI * 0.5);
    addPart(root, cachedGeo('bio_big_miner_ring', () => new THREE.TorusGeometry(0.32, 0.068, 8, 14)), ringMat, 0, 1.92, -5.3);
    const crownLantern = addPart(root, cachedGeo('bio_big_miner_status', () => new THREE.SphereGeometry(0.34, 8, 6)), lanternMat, 0, 2.72, -5.35);
    crownLantern.castShadow = false;

    // Grand excavated mega ore crater + spoil boulder heaps at far digging end (z = +3.55)
    addPart(root, cachedGeo('bio_big_miner_pit', () => new THREE.CylinderGeometry(2.1, 2.45, 0.16, 14)), pitMat, 0, 0.08, 3.55);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.25;
      addPart(root, cachedGeo('bio_big_miner_rock', () => new THREE.DodecahedronGeometry(0.48, 0)), stoneMat, Math.cos(a) * 2.35, 0.32, 3.55 + Math.sin(a) * 2.05, i * 0.5, i * 0.9, 0, 1.25, 0.76, 1.05);
    }
    // Timber crane derrick frame spanning the ore crater + live rotating 4-claw excavator drum (`spinPart`)
    for (const dx of [-2.25, 2.25]) {
      addPart(root, cachedGeo('bio_big_miner_derrick', () => new THREE.CylinderGeometry(0.16, 0.24, 3.65, 7)), barkMat, dx, 1.72, 3.55, 0, 0, dx > 0 ? 0.32 : -0.32);
    }
    addPart(root, cachedGeo('bio_big_miner_dcap', () => new THREE.BoxGeometry(3.45, 0.26, 0.38)), postMat, 0, 3.38, 3.55);
    const steelMat = cachedMat('bio_big_miner_steel', { color: 0x64748b, roughness: 0.38, metalness: 0.72 });
    const excavatorRig = new THREE.Group();
    excavatorRig.position.set(0, 1.45, 3.55);
    addPart(excavatorRig, cachedGeo('bio_big_miner_shaft', () => new THREE.CylinderGeometry(0.18, 0.22, 2.85, 8)), postMat, 0, 0.45, 0);
    addPart(excavatorRig, cachedGeo('bio_big_miner_hub', () => new THREE.CylinderGeometry(0.68, 0.52, 0.56, 10)), ringMat, 0, -0.58, 0);
    for (let bi = 0; bi < 4; bi++) {
      const ba = (bi / 4) * Math.PI * 2;
      addPart(
        excavatorRig,
        cachedGeo('bio_big_miner_claw', () => {
          const g = new THREE.BoxGeometry(0.24, 0.82, 0.95);
          g.rotateX(0.26);
          return g;
        }),
        steelMat,
        Math.cos(ba) * 0.88,
        -0.82,
        Math.sin(ba) * 0.88,
        0,
        -ba,
        0
      );
    }
    root.add(excavatorRig);
    root.userData.spinPart = excavatorRig;
    root.userData.spinBaseY = 1.45;
    root.userData.statusLamp = crownLantern;
    return root;
  }

  // =========================================================================
  // 9. SUN-TRACKING HELIOTROPE SUNFLOWERS (`solar_panel`, 3x3 normalized)
  // =========================================================================
  if (variantItemId === 'solar_panel') {
    const soilMat = cachedMat('bio_sun_soil', { color: 0x5c3d22, roughness: 0.92 });
    const stemMat = cachedMat('bio_sun_stem', { color: 0x15803d, roughness: 0.76 });
    const leafMat = cachedMat('bio_sun_leaf', { color: 0x22c55e, roughness: 0.72 });
    const petalMat = cachedMat('bio_sun_petal', {
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.24,
      roughness: 0.42,
    });
    const seedMat = cachedMat('bio_sun_seed', { color: 0x451a03, roughness: 0.85 });

    const blooms: Array<[number, number, number, number]> = [
      [0, 0, 2.65, 1.15],
      [-1.55, 1.15, 2.05, 0.84],
      [1.55, -1.05, 2.15, 0.88],
      [-1.35, -1.3, 1.72, 0.72],
      [1.42, 1.28, 1.82, 0.76],
    ];
    const petalCrownGeo = cachedGeo('bio_sun_petals_12', () => {
      const parts: THREE.BufferGeometry[] = [];
      for (let pi = 0; pi < 12; pi++) {
        const ang = (pi / 12) * Math.PI * 2;
        const petal = new THREE.SphereGeometry(0.32, 7, 5);
        petal.scale(0.68, 0.22, 1.68);
        petal.translate(0, 0.04 + (pi % 2) * 0.03, 0.82);
        petal.rotateY(ang);
        parts.push(petal);
      }
      return mergeSimpleIndexedGeometries(parts);
    });
    const solarTiltHeads: THREE.Group[] = [];
    for (let bi = 0; bi < blooms.length; bi++) {
      const [bx, bz, h, s] = blooms[bi];
      addPart(root, cachedGeo('bio_sun_mound', () => new THREE.CylinderGeometry(0.42, 0.62, 0.16, 8)), soilMat, bx, 0.08, bz, 0, 0, 0, s, 1, s);
      addPart(root, cachedGeo('bio_sun_stalk', () => new THREE.CylinderGeometry(0.11, 0.16, 1.0, 7)), stemMat, bx, h * 0.5, bz, 0, 0, 0, s, h, s);
      // Paired broad green leaves halfway up each stalk
      addPart(root, cachedGeo('bio_sun_leaf_g', () => new THREE.SphereGeometry(0.42, 7, 5)), leafMat, bx - 0.36 * s, h * 0.48, bz, 0.2, 0, 0.55, 1.2 * s, 0.22 * s, 0.68 * s);
      addPart(root, cachedGeo('bio_sun_leaf_g', () => new THREE.SphereGeometry(0.42, 7, 5)), leafMat, bx + 0.36 * s, h * 0.62, bz, -0.2, 0, -0.55, 1.2 * s, 0.22 * s, 0.68 * s);
      // Sun-tracking blossom pivot group with radial sculpted 12-petal crown + green sepal cup + domed seed disk!
      const headPivot = new THREE.Group();
      headPivot.position.set(bx, h + 0.04, bz);
      headPivot.rotation.set(0.32, bi * 0.4, 0);
      addPart(headPivot, cachedGeo('bio_sun_sepal', () => new THREE.CylinderGeometry(0.74, 0.32, 0.18, 10)), stemMat, 0, -0.06, 0, 0, 0, 0, s, 1, s);
      addPart(headPivot, petalCrownGeo, petalMat, 0, 0.04, 0, 0, 0, 0, s, 1, s);
      addPart(headPivot, cachedGeo('bio_sun_disk', () => new THREE.SphereGeometry(0.68, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52)), seedMat, 0, 0.05, 0, 0, 0, 0, s, 0.38 * s, s);
      root.add(headPivot);
      solarTiltHeads.push(headPivot);
    }
    root.userData.solarTiltHeads = solarTiltHeads;
    return normalizeBioModel(root, 2.86, 1.72, 2.86);
  }

  // =========================================================================
  // 10. FIREFLY-JAR ACCUMULATOR (`accumulator`, 2x2 normalized)
  // =========================================================================
  if (variantItemId === 'accumulator') {
    const stoneMat = cachedMat('bio_hitch_stone', { color: 0x78716c, roughness: 0.85 });
    const lidMat = cachedMat('bio_jar_lid', { color: 0x92400e, roughness: 0.78 });
    const glassMat = cachedMat('bio_jar_glass', {
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.42,
      roughness: 0.14,
      metalness: 0.12,
    });
    // Per-instance material driven live by `m.accumulatorEnergyMj` (disposed by disposeMachineGroupPerInstanceMaterials)
    const accumulatorGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.35,
      roughness: 0.18,
    });
    const sparkMat = cachedMat('bio_firefly_mote', {
      color: 0xfde047,
      emissive: 0xfacc15,
      emissiveIntensity: 1.7,
      roughness: 0.15,
    });

    // Mossy stone ring nest on bare grass (no flat slab)
    addPart(root, cachedGeo('bio_jar_stones', () => new THREE.TorusGeometry(1.42, 0.24, 6, 10)), stoneMat, 0, 0.24, 0, Math.PI * 0.5, 0, 0);
    // Warm glowing firefly swarm core + floating firefly motes inside clear glass mason jar
    const core = addPart(root, cachedGeo('bio_jar_core', () => new THREE.SphereGeometry(0.74, 10, 8)), accumulatorGlowMat, 0, 1.32, 0);
    core.castShadow = false;
    root.userData.accumulatorGlowMat = accumulatorGlowMat;
    const motes: Array<[number, number, number]> = [
      [-0.52, 0.85, 0.42],
      [0.58, 1.65, -0.35],
      [0.32, 1.05, 0.56],
      [-0.45, 1.88, -0.42],
      [0.08, 2.08, 0.34],
    ];
    const fireflyMotes: THREE.Mesh[] = [];
    for (let i = 0; i < motes.length; i++) {
      const mote = addPart(root, cachedGeo('bio_jar_mote', () => new THREE.SphereGeometry(0.14, 6, 6)), sparkMat, motes[i][0], motes[i][1], motes[i][2]);
      mote.castShadow = false;
      mote.userData.moteBaseX = motes[i][0];
      mote.userData.moteBaseY = motes[i][1];
      mote.userData.moteBaseZ = motes[i][2];
      fireflyMotes.push(mote);
    }
    root.userData.fireflyMotes = fireflyMotes;
    addPart(root, cachedGeo('bio_jar_body', () => new THREE.CylinderGeometry(1.22, 1.32, 2.35, 12)), glassMat, 0, 1.32, 0);
    addPart(root, cachedGeo('bio_jar_neck', () => new THREE.CylinderGeometry(0.95, 1.05, 0.32, 12)), lidMat, 0, 2.58, 0);
    addPart(root, cachedGeo('bio_jar_cap', () => new THREE.CylinderGeometry(1.12, 1.08, 0.28, 12)), lidMat, 0, 2.82, 0);
    return normalizeBioModel(root, 1.92, 1.44, 1.92);
  }

  // =========================================================================
  // 11. TREEHOUSE BOTANICAL CONSERVATORY RESEARCH LAB (`lab`, 3x3 normalized)
  // =========================================================================
  if (variantItemId === 'lab') {
    const barkMat = cachedMat('bio_lab_bark', { color: 0x78350f, roughness: 0.86 });
    const deckMat = cachedMat('bio_lab_deck', { color: 0x92400e, roughness: 0.8 });
    const leafMat = cachedMat('bio_sun_leaf', { color: 0x22c55e, roughness: 0.72 });
    const glassMat = cachedMat('bio_lab_glass', {
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.38,
      roughness: 0.14,
      metalness: 0.1,
    });
    const orchidMat = cachedMat('bio_lab_orchid', {
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    });
    const ringMat = cachedMat('bio_lab_spore_ring', {
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });

    // 4 gnarled living tree roots supporting a timber botanical greenhouse ring (zero flat slab!)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      addPart(root, cachedGeo('bio_lab_root', () => new THREE.CylinderGeometry(0.28, 0.44, 1.35, 8)), barkMat, Math.cos(a) * 2.15, 0.65, Math.sin(a) * 2.15, Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22);
      addPart(root, cachedGeo('bio_lab_bush', () => new THREE.SphereGeometry(0.58, 7, 6)), leafMat, Math.cos(a) * 2.45, 0.42, Math.sin(a) * 2.45, 0, 0, 0, 1.2, 0.72, 1.2);
    }
    // Timber conservatory floor deck + perimeter rim + 4 meridian dome ribs
    addPart(root, cachedGeo('bio_lab_floor', () => new THREE.CylinderGeometry(2.26, 2.34, 0.18, 14)), deckMat, 0, 1.12, 0);
    addPart(root, cachedGeo('bio_lab_rim', () => new THREE.TorusGeometry(2.35, 0.24, 8, 16)), barkMat, 0, 1.18, 0, Math.PI * 0.5, 0, 0);
    for (let r = 0; r < 4; r++) {
      addPart(root, cachedGeo('bio_lab_rib', () => new THREE.TorusGeometry(2.33, 0.08, 6, 16, Math.PI)), barkMat, 0, 1.18, 0, 0, (r * Math.PI) / 4, 0);
    }
    // Sunlit faceted glass conservatory dome
    addPart(root, cachedGeo('bio_lab_dome', () => new THREE.SphereGeometry(2.32, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), glassMat, 0, 1.18, 0);

    // Animated orchid core + true circular dual gyro spore rings inside un-sheared world-meter inner space!
    const coreHolder = new THREE.Group();
    coreHolder.position.set(0, 0.97, 0);
    const spinGroup = new THREE.Group();
    spinGroup.position.set(0, 1.18, 0);
    const coreMesh = addPart(spinGroup, cachedGeo('bio_lab_core_orchid', () => new THREE.OctahedronGeometry(0.68, 0)), orchidMat, 0, 0, 0);
    coreMesh.castShadow = false;
    coreHolder.add(spinGroup);
    root.add(coreHolder);

    const labRingA = addPart(root, cachedGeo('bio_lab_gyro_a', () => new THREE.TorusGeometry(1.38, 0.09, 6, 18)), ringMat, 0, 2.15, 0, 0.6, 0, 0);
    labRingA.castShadow = false;
    const labRingB = addPart(root, cachedGeo('bio_lab_gyro_b', () => new THREE.TorusGeometry(1.06, 0.08, 6, 18)), orchidMat, 0, 2.15, 0, -0.6, Math.PI * 0.5, 0);
    labRingB.castShadow = false;

    normalizeBioModel(root, 2.86, 1.72, 2.86);
    root.userData.spinPart = spinGroup;
    root.userData.labRingA = labRingA;
    root.userData.labRingB = labRingB;
    return root;
  }

  // =========================================================================
  // 12. EARTHY MOLE-BURROW UNDERGROUND BELTS (`*underground_belt`, 1x1 native)
  // =========================================================================
  if (
    variantItemId === 'underground_belt' ||
    variantItemId === 'fast_underground_belt' ||
    variantItemId === 'express_underground_belt' ||
    variantItemId === 'turbo_underground_belt'
  ) {
    const moundMat = cachedMat('bio_burrow_mound', { color: 0x5c3d22, roughness: 0.94 });
    const grassCapMat = cachedMat('bio_burrow_grass', { color: 0x3f8c3a, roughness: 0.86 });
    const timberMat = cachedMat('bio_hitch_wood', { color: 0x92400e, roughness: 0.82 });
    const darkMat = cachedMat('bio_kennel_door', { color: 0x1c1917, roughness: 0.95 });
    const tierHex =
      variantItemId === 'turbo_underground_belt'
        ? 0x22c55e
        : variantItemId === 'express_underground_belt'
          ? 0x3b82f6
          : variantItemId === 'fast_underground_belt'
            ? 0xef4444
            : 0xf59e0b;
    const bannerMat = cachedMat(`bio_burrow_tier_${variantItemId}`, { color: tierHex, roughness: 0.45 });
    const arrowMat = cachedMat('bio_splitter_arrow', {
      color: 0xfef08a,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });

    const accentSigns: THREE.Mesh[] = [];
    const buildBurrow = (openDirZ: 1 | -1): THREE.Group => {
      const roleRoot = new THREE.Group();
      // Grassy mole-hill mound pulled cleanly behind the timber arch so zero dirt clips the dark portal!
      addPart(roleRoot, cachedGeo('bio_burrow_hill', () => new THREE.SphereGeometry(1.02, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52)), moundMat, 0, 0.0, -openDirZ * 0.44, 0, 0, 0, 1.0, 0.94, 0.64);
      addPart(roleRoot, cachedGeo('bio_burrow_turf', () => new THREE.SphereGeometry(0.9, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.44)), grassCapMat, 0, 0.22, -openDirZ * 0.46, 0, 0, 0, 0.98, 0.86, 0.6);
      // Recessed dark burrow tunnel vault + sloped subterranean pit ramp + twin timber arch posts opening toward openDirZ
      addPart(roleRoot, cachedGeo('bio_burrow_vault', () => new THREE.CylinderGeometry(0.68, 0.68, 0.66, 10, 1, false, -Math.PI * 0.5, Math.PI)), darkMat, 0, 0.06, openDirZ * 0.20, -Math.PI * 0.5, 0, 0);
      addPart(roleRoot, cachedGeo('bio_burrow_throat', () => new THREE.BoxGeometry(1.18, 0.62, 0.52)), darkMat, 0, 0.34, openDirZ * 0.22);
      // Sloped subterranean entry ramp descending cleanly from sill into the dark tunnel throat
      addPart(roleRoot, cachedGeo('bio_burrow_ramp', () => new THREE.BoxGeometry(1.16, 0.12, 0.76)), darkMat, 0, 0.03, openDirZ * 0.54, -openDirZ * 0.16, 0, 0);
      addPart(roleRoot, cachedGeo('bio_burrow_sill', () => new THREE.BoxGeometry(1.48, 0.14, 0.18)), timberMat, 0, 0.07, openDirZ * 0.88);
      for (const rz of [0.36, 0.62]) {
        addPart(roleRoot, cachedGeo('bio_burrow_step', () => new THREE.BoxGeometry(1.06, 0.06, 0.10)), timberMat, 0, 0.13 - (0.62 - rz) * 0.16, openDirZ * rz);
      }
      addPart(roleRoot, cachedGeo('bio_burrow_post', () => new THREE.CylinderGeometry(0.11, 0.14, 0.76, 7)), timberMat, -0.74, 0.38, openDirZ * 0.54);
      addPart(roleRoot, cachedGeo('bio_burrow_post', () => new THREE.CylinderGeometry(0.11, 0.14, 0.76, 7)), timberMat, 0.74, 0.38, openDirZ * 0.54);
      addPart(roleRoot, cachedGeo('bio_burrow_arch', () => new THREE.TorusGeometry(0.76, 0.14, 6, 12, Math.PI)), timberMat, 0, 0.08, openDirZ * 0.56);
      // Colored tier ribbon sign + directional chevron atop the timber arch!
      const sign = addPart(roleRoot, cachedGeo('bio_burrow_sign', () => new THREE.BoxGeometry(0.88, 0.18, 0.18)), bannerMat, 0, 0.94, openDirZ * 0.56);
      addPart(roleRoot, cachedGeo('bio_burrow_arrow', () => new THREE.ConeGeometry(0.18, 0.38, 4)), arrowMat, 0, 1.12, openDirZ * 0.48, -Math.PI * 0.5, 0, 0);
      accentSigns.push(sign);
      return roleRoot;
    };

    const inputRoot = buildBurrow(1); // Intake burrow opens toward +Z (incoming belt side)
    const outputRoot = buildBurrow(-1); // Output burrow opens toward -Z (outgoing belt side)
    outputRoot.visible = false;
    root.add(inputRoot);
    root.add(outputRoot);
    root.userData.accentMeshes = accentSigns;
    root.userData.tunnelInputRoot = inputRoot;
    root.userData.tunnelOutputRoot = outputRoot;
    root.userData.beltDeckMeshes = [];
    return root;
  }

  // =========================================================================
  // 13. RUSTIC TIMBER DOG-GATE SPLITTERS (`*splitter`, 2x1 native, zero flat slab!)
  // =========================================================================
  if (
    variantItemId === 'splitter' ||
    variantItemId === 'fast_splitter' ||
    variantItemId === 'express_splitter' ||
    variantItemId === 'turbo_splitter'
  ) {
    const timberMat = cachedMat('bio_hitch_wood', { color: 0x92400e, roughness: 0.82 });
    const stoneMat = cachedMat('bio_hitch_stone', { color: 0x78716c, roughness: 0.85 });
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    const brassMat = cachedMat('bio_split_brass', { color: 0xfacc15, roughness: 0.3, metalness: 0.72 });
    const lanternMat = cachedMat('bio_kennel_lantern', {
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const tierHex =
      variantItemId === 'turbo_splitter'
        ? 0x22c55e
        : variantItemId === 'express_splitter'
          ? 0x3b82f6
          : variantItemId === 'fast_splitter'
            ? 0xef4444
            : 0xf59e0b;
    const canopyMat = cachedMat(`bio_splitter_tier_${variantItemId}`, { color: tierHex, roughness: 0.45 });
    const arrowMat = cachedMat('bio_splitter_arrow', {
      color: 0xfef08a,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });

    // 3 rustic timber posts grounded on grass cobbles framing the two open dog-belt archways (`x = -2.32, 0, +2.32`)
    for (const px of [-2.32, 0, 2.32]) {
      addPart(root, cachedGeo('bio_split_cobble', () => new THREE.CylinderGeometry(0.24, 0.32, 0.14, 7)), stoneMat, px, 0.07, 0);
      addPart(root, cachedGeo('bio_split_post', () => new THREE.CylinderGeometry(0.13, 0.16, 1.55, 8)), timberMat, px, 0.78, 0);
    }
    // Diagonal corner knee-braces supporting the overhead archway crossbar
    for (const [bx, rotZ] of [
      [-2.04, -0.78],
      [-0.28, 0.78],
      [0.28, -0.78],
      [2.04, 0.78],
    ]) {
      addPart(root, cachedGeo('bio_split_brace', () => new THREE.BoxGeometry(0.1, 0.44, 0.12)), timberMat, bx, 1.36, 0, 0, 0, rotZ);
    }
    // Warm hanging lanterns flanking the central divider post
    for (const lx of [-0.34, 0.34]) {
      addPart(root, cachedGeo('bio_split_lantern', () => new THREE.SphereGeometry(0.13, 7, 5)), lanternMat, lx, 1.24, 0.18);
    }
    // Overhead carved timber crossbar + pitched gabled tier-colored shingle canopy + mossy ridge
    addPart(root, cachedGeo('bio_split_beam', () => new THREE.BoxGeometry(4.94, 0.22, 0.42)), timberMat, 0, 1.52, 0);
    const canopy = addPart(
      root,
      cachedGeo('bio_split_canopy_gable', () => {
        const slopeF = new THREE.BoxGeometry(4.82, 0.14, 0.62);
        slopeF.rotateX(0.32);
        slopeF.translate(0, 1.78, -0.26);
        const slopeB = new THREE.BoxGeometry(4.82, 0.14, 0.62);
        slopeB.rotateX(-0.32);
        slopeB.translate(0, 1.78, 0.26);
        return mergeSimpleIndexedGeometries([slopeF, slopeB]);
      }),
      canopyMat,
      0,
      0,
      0
    );
    addPart(root, cachedGeo('bio_split_ridge', () => new THREE.BoxGeometry(4.88, 0.12, 0.18)), mossMat, 0, 1.9, 0);
    // Twin brass flagstaff masts + animated breeze-swaying tier guild pennants (`spinPart` + `spinSway`)
    for (const mx of [-2.32, 2.32]) {
      addPart(root, cachedGeo('bio_split_mast', () => new THREE.CylinderGeometry(0.04, 0.05, 0.92, 6)), brassMat, mx, 2.32, 0);
      addPart(root, cachedGeo('bio_split_finial', () => new THREE.SphereGeometry(0.085, 6, 5)), brassMat, mx, 2.80, 0);
    }
    const pennantGroup = new THREE.Group();
    pennantGroup.position.set(0, 2.54, 0);
    const pivotL = new THREE.Group();
    pivotL.position.set(-2.32, 0, 0);
    const penL = addPart(pivotL, cachedGeo('bio_split_pennant', () => new THREE.ConeGeometry(0.24, 0.78, 3)), canopyMat, 0, 0, 0.39, Math.PI * 0.5, 0, 0, 0.22, 1.0, 1.0);
    const pivotR = new THREE.Group();
    pivotR.position.set(2.32, 0, 0);
    const penR = addPart(pivotR, cachedGeo('bio_split_pennant', () => new THREE.ConeGeometry(0.24, 0.78, 3)), canopyMat, 0, 0, 0.39, Math.PI * 0.5, 0, 0, 0.22, 1.0, 1.0);
    pennantGroup.add(pivotL, pivotR);
    root.add(pennantGroup);
    root.userData.spinPart = pennantGroup;
    root.userData.spinSway = true;
    root.userData.accentMeshes = [canopy, penL, penR];
    // Twin bright direction chevrons pointing toward -Z output side over left & right dog lanes
    for (const lx of [-1.25, 1.25]) {
      addPart(root, cachedGeo('bio_split_arrow_g', () => new THREE.ConeGeometry(0.28, 0.56, 4)), arrowMat, lx, 2.04, -0.08, -Math.PI * 0.5, 0, 0);
    }
    return root;
  }

  return null;
}
