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
    m = new THREE.MeshStandardMaterial(params);
    bioMatCache.set(key, m);
  }
  return m;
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
]);

export function isCapytorioBioModelVariant(variantItemId: string | undefined): boolean {
  return typeof variantItemId === 'string' && BIO_MODEL_VARIANTS.has(variantItemId);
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
    const mossMat = cachedMat('bio_moss_ring', { color: 0x365314, roughness: 0.9 });
    addPart(root, cachedGeo('bio_moss_1x1', () => new THREE.CylinderGeometry(0.55, 0.68, 0.16, 10)), mossMat, 0, 0.08, 0);
    // 3 glowing sprout stalks scaling taller with quality while keeping base inside 1x1
    const h = 1.65 * qScale;
    const r = 0.52 * Math.min(1.45, qScale);
    addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, 0, h * 0.5, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.92, 0, 0, 0, 0, r, r * 0.72, r);
    addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, -0.26, h * 0.32, 0.2, 0.12, 0, 0.22, 0.7, h * 0.62, 0.7);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, -0.34, h * 0.62, 0.24, 0.1, 0, 0.2, r * 0.58, r * 0.45, r * 0.58);
    addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, 0.24, h * 0.26, -0.2, -0.1, 0, -0.2, 0.6, h * 0.5, 0.6);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0.3, h * 0.5, -0.24, -0.1, 0, -0.2, r * 0.5, r * 0.38, r * 0.5);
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
    const h = 2.45 * qScale;
    const r = 0.78 * Math.min(1.5, qScale);
    addPart(root, cachedGeo('bio_stalk_m', () => new THREE.CylinderGeometry(0.16, 0.28, 1.0, 10)), stemMat, 0, h * 0.5, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.9, 0, 0, 0, 0, r, r * 0.68, r);
    addPart(root, cachedGeo('bio_gill_disc', () => new THREE.CylinderGeometry(0.88, 0.2, 0.14, 12)), gillMat, 0, h * 0.88, 0, 0, 0, 0, r, 1, r);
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
    const h = 3.85 * qScale;
    const r = 1.15 * Math.min(1.5, qScale);
    addPart(root, cachedGeo('bio_stalk_b', () => new THREE.CylinderGeometry(0.24, 0.48, 1.0, 10)), stemMat, 0, h * 0.5, 0, 0, 0, 0, 1, h, 1);
    // Tiered spore-relay shelf caps along the spire
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.52, 0, 0, 0, 0, r * 0.72, r * 0.32, r * 0.72);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.92, 0, 0, 0, 0, r, r * 0.6, r);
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
    const h = 3.1 * qScale;
    const r = 1.68 * Math.min(1.48, qScale);
    addPart(root, cachedGeo('bio_stalk_sub', () => new THREE.CylinderGeometry(0.45, 0.72, 1.0, 12)), stemMat, 0, h * 0.48, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.88, 0, 0, 0, 0, r, r * 0.58, r);
    addPart(root, cachedGeo('bio_gill_disc', () => new THREE.CylinderGeometry(0.88, 0.2, 0.14, 12)), gillMat, 0, h * 0.86, 0, 0, 0, 0, r, 1, r);
    // Baby glowcap fairy ring at base
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      addPart(root, cachedGeo('bio_stalk_s', () => new THREE.CylinderGeometry(0.11, 0.18, 1.0, 8)), stemMat, Math.cos(a) * 0.92, 0.45, Math.sin(a) * 0.92, 0, 0, 0, 0.75, 0.9, 0.75);
      addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, Math.cos(a) * 0.92, 0.88, Math.sin(a) * 0.92, 0, 0, 0, 0.38, 0.26, 0.38);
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
    const ringMat = cachedMat('bio_beacon_spore_ring', {
      color: 0xfde047,
      emissive: 0xfacc15,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const h = 3.2 * qScale;
    const r = 1.9 * Math.min(1.42, qScale);
    addPart(root, cachedGeo('bio_stalk_bcn', () => new THREE.CylinderGeometry(0.5, 0.85, 1.0, 12)), stemMat, 0, h * 0.48, 0, 0, 0, 0, 1, h, 1);
    addPart(root, cachedGeo('bio_cap_dome', () => new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), capMat, 0, h * 0.88, 0, 0, 0, 0, r, r * 0.52, r);
    // Glowing spore-broadcast halo ring floating around the mushroom crown
    addPart(root, cachedGeo('bio_spore_halo', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)), ringMat, 0, h * 1.15, 0, Math.PI * 0.5, 0, 0, r * 0.85, r * 0.85, 1);
    return normalizeBioModel(root, 2.86, 1.72, 2.86);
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
    // Back pegboard tool rack + tabletop vise + blueprint scroll
    const pegboard = addPart(root, cachedGeo('bio_pegboard', () => new THREE.BoxGeometry(3.6, 1.42, 0.14)), frameMat, 0, 2.08, -1.42);
    addPart(root, cachedGeo('bio_vise', () => new THREE.BoxGeometry(0.55, 0.34, 0.48)), ironMat, -1.28, 1.54, -0.68);
    addPart(root, cachedGeo('bio_bp_scroll', () => new THREE.BoxGeometry(0.92, 0.04, 0.66)), blueprintMat, 1.12, 1.43, -0.65, 0, -0.12, 0);
    // Low rustic wooden sleepers on grass framing the live Input Stack (left) and Output Stack (right)
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, -2.42, 0.045, 0.18);
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, -2.42, 0.045, 0.78);
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, 2.42, 0.045, 0.18);
    addPart(root, cachedGeo('bio_stack_sleeper', () => new THREE.BoxGeometry(1.15, 0.09, 0.16)), railWoodMat, 2.42, 0.045, 0.78);

    // Normalize static 3x3 workshop geometry to compensate for resolveMachineVisualScale [2.86, 1.72, 2.86]
    normalizeBioModel(root, 2.86, 1.72, 2.86);

    // Animated InstancedMachineBatcher `assembler` hooks placed directly in root space (scaled by [2.86, 1.72, 2.86]):
    // - gearA: spinning side flywheel grinder on pegboard
    // - gearB: pegboard cog
    // - pressHead: workshop mallet offset in Y so st.pressY (~1.66) taps cleanly above the workbench
    // - statusLamp: cozy workbench lantern above pegboard
    const gearA = addPart(root, cachedGeo('bio_bench_wheel', () => new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12)), ironMat, -0.49, 1.0, -0.43);
    const gearB = addPart(root, cachedGeo('bio_bench_cog', () => new THREE.CylinderGeometry(0.1, 0.1, 0.07, 10)), ironMat, 0.46, 1.27, -0.43);
    const pressHead = addPart(
      root,
      cachedGeo('bio_dog_mallet', () => {
        const g = new THREE.BoxGeometry(0.14, 0.15, 0.22);
        g.translate(0, -0.62, 0);
        return g;
      }),
      ironMat,
      0.02,
      1.66,
      -0.16
    );
    const statusLamp = addPart(root, cachedGeo('bio_lamp_bulb', () => new THREE.SphereGeometry(0.09, 10, 8)), lampMat, 0, 1.68, -0.48);
    root.userData.gearA = gearA;
    root.userData.gearB = gearB;
    root.userData.pressHead = pressHead;
    root.userData.statusLamp = statusLamp;
    root.userData.accentMeshes = [pegboard];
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
      color: isElec ? 0x38bdf8 : 0xb45309,
      emissive: isElec ? 0x0284c7 : 0x000000,
      emissiveIntensity: isElec ? 0.42 : 0,
      roughness: 0.45,
      metalness: 0.35,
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

    // Smelter kiln dome + chimney sitting directly on the meadow grass (zero flat base slab!)
    const kilnX = isElec ? -1.05 : -0.68;
    const kilnZ = isElec ? -0.78 : -0.58;
    const kilnR = isElec ? 1.28 : 0.96;
    const kilnH = isElec ? 2.25 : 1.85;
    addPart(root, cachedGeo(`bio_kiln_${isElec ? 3 : 2}`, () => new THREE.CylinderGeometry(kilnR * 0.8, kilnR, kilnH, 12)), bodyMat, kilnX, kilnH * 0.5, kilnZ);
    // Stone/iron collar ring around kiln waist
    addPart(root, cachedGeo(`bio_kiln_band_${isElec ? 3 : 2}`, () => new THREE.CylinderGeometry(kilnR * 0.94, kilnR * 0.96, 0.2, 12)), trimMat, kilnX, kilnH * 0.48, kilnZ);
    addPart(root, cachedGeo('bio_kiln_chimney', () => new THREE.CylinderGeometry(0.28, 0.36, 1.25, 8)), trimMat, kilnX - 0.12, kilnH + 0.48, kilnZ - 0.08);
    // Glowing molten hearth crucible mouth facing forward-right (hooked to `hearthMesh` for live smelting glow!)
    const hearthMesh = addPart(root, cachedGeo('bio_kiln_mouth', () => new THREE.BoxGeometry(0.88, 0.72, 0.34)), hearthMat, kilnX + 0.08, 0.62, kilnZ + kilnR * 0.82);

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

    if (isSteel) {
      // Heavy riveted steel bellows & twin-flue hood distinguish Steel Forge from Stone Furnace
      addPart(root, cachedGeo('bio_steel_bellows', () => new THREE.BoxGeometry(0.68, 0.52, 0.56)), trimMat, kilnX - 0.95, 0.36, kilnZ + 0.38, 0, 0.25, 0);
      addPart(root, cachedGeo('bio_steel_flue_hood', () => new THREE.CylinderGeometry(0.42, 0.3, 0.34, 8)), spoutMat, kilnX - 0.12, kilnH + 1.15, kilnZ - 0.08);
    }
    root.userData.hearthMesh = hearthMesh;
    return isElec ? normalizeBioModel(root, 2.86, 1.72, 2.86) : normalizeBioModel(root, 1.92, 1.44, 1.92);
  }

  // =========================================================================
  // 4. FROG / CHAMELEON / BULLFROG INSERTERS (reusing 2-bone IK tongue!)
  // =========================================================================
  if (
    variantItemId === 'burner_inserter' ||
    variantItemId === 'inserter' ||
    variantItemId === 'fast_inserter' ||
    variantItemId === 'long_handed_inserter' ||
    variantItemId === 'bulk_inserter' ||
    variantItemId === 'stack_inserter'
  ) {
    const isLong = variantItemId === 'long_handed_inserter';
    const isStack = variantItemId === 'stack_inserter' || variantItemId === 'bulk_inserter';
    const frogHex =
      variantItemId === 'burner_inserter'
        ? 0x65a30d
        : variantItemId === 'fast_inserter'
          ? 0x0ea5e9
          : isLong
            ? 0xef4444
            : variantItemId === 'stack_inserter'
              ? 0xf59e0b
              : variantItemId === 'bulk_inserter'
                ? 0x22c55e
                : 0x4ade80;
    const lilyMat = cachedMat('bio_frog_lilypad', { color: 0x15803d, roughness: 0.75 });
    const frogMat = cachedMat(`bio_frog_skin_${frogHex}`, { color: frogHex, roughness: 0.42, metalness: 0.08 });
    const eyeWhiteMat = cachedMat('bio_frog_eye_w', { color: 0xfefce8, roughness: 0.2 });
    const pupilMat = cachedMat('bio_frog_pupil', { color: 0x09090b, roughness: 0.1 });
    const tongueMat = cachedMat('bio_frog_tongue', {
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.28,
      roughness: 0.22,
    });

    // Lilypad & mossy stump base
    addPart(root, cachedGeo('bio_lily_base', () => new THREE.CylinderGeometry(0.72, 0.78, 0.16, 12)), lilyMat, 0, 0.08, 0);

    // Swiveling Frog / Chameleon / Bullfrog body (`turret`)
    const turret = new THREE.Group();
    turret.position.set(0, 0.24, 0);
    root.add(turret);
    const bodyScale = isStack ? 1.22 : isLong ? 0.92 : 1.0;
    const frogBody = addPart(turret, cachedGeo('bio_frog_body', () => new THREE.SphereGeometry(0.46, 10, 8)), frogMat, 0, 0.34, 0, 0, 0, 0, bodyScale, bodyScale * 0.82, bodyScale * 1.12);
    // Bulging frog eyes
    addPart(turret, cachedGeo('bio_frog_eye', () => new THREE.SphereGeometry(0.14, 8, 6)), eyeWhiteMat, -0.22 * bodyScale, 0.68 * bodyScale, 0.24 * bodyScale);
    addPart(turret, cachedGeo('bio_frog_eye', () => new THREE.SphereGeometry(0.14, 8, 6)), eyeWhiteMat, 0.22 * bodyScale, 0.68 * bodyScale, 0.24 * bodyScale);
    addPart(turret, cachedGeo('bio_frog_pup', () => new THREE.SphereGeometry(0.07, 6, 6)), pupilMat, -0.22 * bodyScale, 0.7 * bodyScale, 0.35 * bodyScale);
    addPart(turret, cachedGeo('bio_frog_pup', () => new THREE.SphereGeometry(0.07, 6, 6)), pupilMat, 0.22 * bodyScale, 0.7 * bodyScale, 0.35 * bodyScale);

    // 2-bone IK Sticky Tongue (`shoulderPivot` -> `elbowPivot` -> `wristPivot` -> `jawL/jawR`)
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(0, 0.38, 0);
    turret.add(shoulderPivot);
    addPart(shoulderPivot, cachedGeo('bio_tongue_seg1', () => new THREE.CylinderGeometry(0.075, 0.09, 1.55, 8)), tongueMat, 0, 0.78, 0);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, 1.56, 0);
    shoulderPivot.add(elbowPivot);
    addPart(elbowPivot, cachedGeo('bio_tongue_seg2', () => new THREE.CylinderGeometry(0.065, 0.075, 1.58, 8)), tongueMat, 0, 0, 0.78, Math.PI * 0.5, 0, 0);

    const wristPivot = new THREE.Group();
    wristPivot.position.set(0, 0, 1.58);
    elbowPivot.add(wristPivot);
    addPart(wristPivot, cachedGeo('bio_tongue_pad', () => new THREE.SphereGeometry(0.13, 8, 6)), tongueMat, 0, -0.05, 0);
    const jawL = addPart(wristPivot, cachedGeo('bio_tongue_tip_l', () => new THREE.BoxGeometry(0.08, 0.16, 0.14)), tongueMat, -0.08, -0.16, 0);
    const jawR = addPart(wristPivot, cachedGeo('bio_tongue_tip_r', () => new THREE.BoxGeometry(0.08, 0.16, 0.14)), tongueMat, 0.08, -0.16, 0);
    const heldMount = new THREE.Group();
    heldMount.position.set(0, -0.26, 0);
    wristPivot.add(heldMount);

    root.userData.turret = turret;
    root.userData.shoulderPivot = shoulderPivot;
    root.userData.elbowPivot = elbowPivot;
    root.userData.wristPivot = wristPivot;
    root.userData.jawL = jawL;
    root.userData.jawR = jawR;
    root.userData.heldMount = heldMount;
    root.userData.accentMeshes = [frogBody];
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
    const eyeMat = cachedMat('bio_snail_eye', { color: 0x1c1917, roughness: 0.2 });

    // Soft snail foot & peeking head
    addPart(root, cachedGeo('bio_snail_base', () => new THREE.CapsuleGeometry(0.32, 0.72, 6, 10)), bodyMat, 0, 0.24, 0.12, Math.PI * 0.5, 0, 0);
    // Wiggly eyestalks peeking out front!
    addPart(root, cachedGeo('bio_snail_stalk', () => new THREE.CylinderGeometry(0.035, 0.045, 0.38, 6)), bodyMat, -0.14, 0.52, 0.62, 0.35, 0, 0.18);
    addPart(root, cachedGeo('bio_snail_stalk', () => new THREE.CylinderGeometry(0.035, 0.045, 0.38, 6)), bodyMat, 0.14, 0.52, 0.62, 0.35, 0, -0.18);
    addPart(root, cachedGeo('bio_snail_eye_b', () => new THREE.SphereGeometry(0.06, 6, 6)), eyeMat, -0.18, 0.7, 0.74);
    addPart(root, cachedGeo('bio_snail_eye_b', () => new THREE.SphereGeometry(0.06, 6, 6)), eyeMat, 0.18, 0.7, 0.74);
    // Giant coiled spiral shell (main cargo vault!)
    const shellMain = addPart(root, cachedGeo('bio_snail_shell_main', () => new THREE.CylinderGeometry(0.62, 0.62, 0.68, 14)), shellMat, 0, 0.82, -0.14, 0, 0, Math.PI * 0.5);
    addPart(root, cachedGeo('bio_snail_spiral_ring', () => new THREE.TorusGeometry(0.38, 0.09, 8, 16)), swirlMat, -0.35, 0.82, -0.14, 0, Math.PI * 0.5, 0);
    addPart(root, cachedGeo('bio_snail_spiral_ring', () => new THREE.TorusGeometry(0.38, 0.09, 8, 16)), swirlMat, 0.35, 0.82, -0.14, 0, Math.PI * 0.5, 0);
    // Distinct pheromone blossom crowns per Logistic Snail role so players & bees tell them apart at a glance!
    if (variantItemId === 'active_provider_chest') {
      addPart(root, cachedGeo('bio_snail_blossom_active', () => new THREE.ConeGeometry(0.28, 0.42, 6)), shellMat, 0, 1.58, -0.14, Math.PI, 0, 0);
    } else if (variantItemId === 'passive_provider_chest') {
      addPart(root, cachedGeo('bio_snail_blossom_passive', () => new THREE.OctahedronGeometry(0.24, 0)), shellMat, 0, 1.52, -0.14);
    } else if (variantItemId === 'storage_chest') {
      addPart(root, cachedGeo('bio_snail_blossom_storage', () => new THREE.DodecahedronGeometry(0.24, 0)), shellMat, 0, 1.54, -0.14);
    } else if (variantItemId === 'buffer_chest') {
      addPart(root, cachedGeo('bio_snail_blossom_buffer', () => new THREE.TorusKnotGeometry(0.16, 0.055, 24, 6)), shellMat, 0, 1.56, -0.14);
    } else if (variantItemId === 'requester_chest') {
      addPart(root, cachedGeo('bio_snail_blossom_requester', () => new THREE.IcosahedronGeometry(0.25, 0)), shellMat, 0, 1.54, -0.14);
    } else {
      root.userData.accentMeshes = [shellMain];
    }
    return root;
  }

  // =========================================================================
  // 6. TIERED GOLDEN BEEHIVE BEEPORT (4x4, quality grows grander!)
  // =========================================================================
  if (variantItemId === 'beeport') {
    const woodMat = cachedMat('bio_hive_stand', { color: 0x78350f, roughness: 0.8 });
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
    // Central grand hexagonal honeycomb skep tower scaling vertically with quality!
    const h = 3.2 * qScale;
    const r = 1.95 * Math.min(1.25, 0.92 + qScale * 0.12);
    addPart(root, cachedGeo('bio_hive_hex_1', () => new THREE.CylinderGeometry(0.88, 1.0, 1.0, 6)), combMat, 0, 0.24 + h * 0.42, 0, 0, 0, 0, r, h * 0.84, r);
    addPart(root, cachedGeo('bio_hive_dome', () => new THREE.SphereGeometry(1.0, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), honeyMat, 0, 0.24 + h * 0.82, 0, 0, 0, 0, r * 0.92, r * 0.55, r * 0.92);
    // Corner nectar/honeycomb turret cells sitting directly on the meadow grass
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      addPart(root, cachedGeo('bio_hive_hex_1', () => new THREE.CylinderGeometry(0.88, 1.0, 1.0, 6)), combMat, Math.cos(a) * 2.15, h * 0.26, Math.sin(a) * 2.15, 0, 0, 0, 0.75, h * 0.52, 0.75);
      addPart(root, cachedGeo('bio_hive_dome', () => new THREE.SphereGeometry(1.0, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), honeyMat, Math.cos(a) * 2.15, h * 0.52, Math.sin(a) * 2.15, 0, 0, 0, 0.7, 0.45, 0.7);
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
    addPart(root, cachedGeo('bio_hitch_cobble', () => new THREE.CylinderGeometry(0.42, 0.52, 0.18, 8)), stoneMat, 0, 0.09, -0.35);
    addPart(root, cachedGeo('bio_hitch_pole', () => new THREE.CylinderGeometry(0.16, 0.2, 1.55, 8)), postMat, 0, 0.78, -0.35);
    addPart(root, cachedGeo('bio_hitch_ring', () => new THREE.TorusGeometry(0.24, 0.055, 8, 14)), ringMat, 0, 1.05, -0.1);
    return root;
  }

  if (variantItemId === 'dog_shift_kennel') {
    const timberMat = cachedMat('bio_kennel_timber', { color: 0xb45309, roughness: 0.78 });
    const roofMat = cachedMat('bio_kennel_roof', { color: 0x15803d, roughness: 0.72 });
    const doorMat = cachedMat('bio_kennel_door', { color: 0x1c1917, roughness: 0.95 });
    const bowlMat = cachedMat('bio_kennel_bowl', { color: 0xf97316, roughness: 0.45 });
    addPart(root, cachedGeo('bio_kennel_body', () => new THREE.BoxGeometry(4.8, 2.3, 4.4)), timberMat, 0, 1.15, 0);
    addPart(root, cachedGeo('bio_kennel_roof_g', () => new THREE.ConeGeometry(3.9, 1.9, 4)), roofMat, 0, 3.1, 0, 0, Math.PI * 0.25, 0);
    addPart(root, cachedGeo('bio_kennel_arch', () => new THREE.CylinderGeometry(0.82, 0.82, 0.4, 12)), doorMat, 0, 0.85, 2.15, Math.PI * 0.5, 0, 0);
    // Welcoming Fresh Orange treat bowl right beside the doggy door!
    addPart(root, cachedGeo('bio_treat_bowl', () => new THREE.CylinderGeometry(0.55, 0.42, 0.24, 10)), bowlMat, 1.75, 0.12, 2.45);
    return root;
  }

  return null;
}
