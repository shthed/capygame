/**
 * Procedural 3D model builders for Capytorio's Living Bio-World default theme pack.
 *
 * Preserves canonical 1x1–4x4 tile footprints and hooks directly into
 * `CapytorioInstancedMachineBatcher` animation slots (`assembler`, `furnace`, `inserter`,
 * `static`) so thousands of living bio machines animate smoothly at 60 FPS on GPU instancing.
 */

import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE } from '../../core/CapytorioData';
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

function addCozySittingDog(
  parent: THREE.Object3D,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  rotY: number,
  coatHex: number,
  goggleHex: number,
  apronHex?: number
): void {
  const dog = new THREE.Group();
  dog.position.set(offsetX, offsetY, offsetZ);
  dog.rotation.y = rotY;
  parent.add(dog);

  const furMat = cachedMat(`bio_dog_fur_${coatHex}`, {
    color: coatHex,
    roughness: 0.72,
    metalness: 0.05,
  });
  const snoutMat = cachedMat('bio_dog_snout', { color: 0xfde68a, roughness: 0.78 });
  const noseMat = cachedMat('bio_dog_nose', { color: 0x1c1917, roughness: 0.3 });
  const earMat = cachedMat('bio_dog_ear', { color: 0x78350f, roughness: 0.8 });
  const goggleMat = cachedMat(`bio_dog_goggle_${goggleHex}`, {
    color: goggleHex,
    emissive: goggleHex,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.5,
  });

  // Plump seated sausage-dog torso + head + floppy ears + snout + nose + safety goggles
  addPart(dog, cachedGeo('bio_dog_torso', () => new THREE.CapsuleGeometry(0.32, 0.52, 6, 10)), furMat, 0, 0.52, 0, 0.18, 0, 0);
  addPart(dog, cachedGeo('bio_dog_head', () => new THREE.SphereGeometry(0.28, 10, 8)), furMat, 0, 1.02, 0.14);
  addPart(dog, cachedGeo('bio_dog_snout_g', () => new THREE.CylinderGeometry(0.11, 0.15, 0.3, 8)), snoutMat, 0, 0.96, 0.42, Math.PI * 0.5, 0, 0);
  addPart(dog, cachedGeo('bio_dog_nose_g', () => new THREE.SphereGeometry(0.065, 8, 6)), noseMat, 0, 0.99, 0.58);
  addPart(dog, cachedGeo('bio_dog_ear_g', () => new THREE.BoxGeometry(0.1, 0.32, 0.18)), earMat, -0.26, 0.96, 0.12, 0, 0, 0.24);
  addPart(dog, cachedGeo('bio_dog_ear_g', () => new THREE.BoxGeometry(0.1, 0.32, 0.18)), earMat, 0.26, 0.96, 0.12, 0, 0, -0.24);
  // Safety goggles perched over eyes
  addPart(dog, cachedGeo('bio_dog_lens', () => new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10)), goggleMat, -0.1, 1.08, 0.35, Math.PI * 0.5, 0, 0);
  addPart(dog, cachedGeo('bio_dog_lens', () => new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10)), goggleMat, 0.1, 1.08, 0.35, Math.PI * 0.5, 0, 0);
  // Wagging curled tail
  addPart(dog, cachedGeo('bio_dog_tail', () => new THREE.CylinderGeometry(0.05, 0.08, 0.38, 6)), furMat, 0, 0.36, -0.36, -0.75, 0, 0);
  // Optional leather blacksmith/workshop apron
  if (apronHex !== undefined) {
    const apronMat = cachedMat(`bio_apron_${apronHex}`, {
      color: apronHex,
      roughness: 0.85,
      metalness: 0.05,
    });
    addPart(dog, cachedGeo('bio_dog_apron', () => new THREE.BoxGeometry(0.46, 0.52, 0.14)), apronMat, 0, 0.54, 0.28);
  }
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
    const goggleHex = tier === 3 ? 0x4ade80 : tier === 2 ? 0x38bdf8 : 0xfbbf24;
    const coatHex = tier === 3 ? 0xd97706 : tier === 2 ? 0xb45309 : 0xc2410c;

    const woodMat = cachedMat(`bio_bench_top_${tier}`, { color: 0xb45309, roughness: 0.78 });
    const padMat = cachedMat('bio_workshop_sandstone_mat', { color: 0xd6cbb8, roughness: 0.88 });
    const frameMat = cachedMat(`bio_bench_frame_${tier}`, { color: benchHex, roughness: 0.55, metalness: 0.25 });
    const ironMat = cachedMat('bio_tool_iron', { color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });
    const blueprintMat = cachedMat('bio_blueprint_scroll', { color: 0x2563eb, roughness: 0.7 });
    const lampMat = cachedMat('bio_bench_lamp', {
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.8,
      roughness: 0.25,
    });

    // Cozy inset 3x3 sandstone workshop mat so crisp green grass shows between adjacent buildings
    addPart(root, cachedGeo('bio_workshop_pad', () => new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 2.42, 0.14, CAPYTORIO_TILE_SIZE * 2.42)), padMat, 0, 0.07, 0);
    // Workbench tabletop + 4 sturdy legs
    addPart(root, cachedGeo('bio_workbench_top', () => new THREE.BoxGeometry(3.8, 0.26, 1.85)), woodMat, 0, 1.35, 0.55);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.25, 0.26)), frameMat, -1.65, 0.68, 1.25);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.25, 0.26)), frameMat, 1.65, 0.68, 1.25);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.25, 0.26)), frameMat, -1.65, 0.68, -0.15);
    addPart(root, cachedGeo('bio_workbench_leg', () => new THREE.BoxGeometry(0.26, 1.25, 0.26)), frameMat, 1.65, 0.68, -0.15);
    // Back pegboard tool rack + hanging wrench/saw + tabletop vise + blueprint scroll
    const pegboard = addPart(root, cachedGeo('bio_pegboard', () => new THREE.BoxGeometry(3.6, 1.45, 0.14)), frameMat, 0, 2.15, 1.42);
    addPart(root, cachedGeo('bio_vise', () => new THREE.BoxGeometry(0.55, 0.34, 0.48)), ironMat, -1.15, 1.62, 0.52);
    addPart(root, cachedGeo('bio_bp_scroll', () => new THREE.BoxGeometry(0.95, 0.04, 0.7)), blueprintMat, 0.95, 1.5, 0.48, 0, 0.12, 0);
    // Sitting stool + Artisan Sausage Dog sitting right behind the workbench!
    addPart(root, cachedGeo('bio_stool', () => new THREE.CylinderGeometry(0.45, 0.5, 0.65, 10)), woodMat, 0, 0.42, -1.05);
    addCozySittingDog(root, 0, 0.72, -1.02, 0, coatHex, goggleHex, tier >= 2 ? benchHex : undefined);

    // Normalize static 3x3 workshop geometry to compensate for resolveMachineVisualScale [2.86, 1.72, 2.86]
    normalizeBioModel(root, 2.86, 1.72, 2.86);

    // Animated InstancedMachineBatcher `assembler` hooks placed directly in root space (scaled by [2.86, 1.72, 2.86]):
    // - gearA: spinning side flywheel grinder on pegboard
    // - gearB: pegboard cog
    // - pressHead: dog's hammering mallet offset in Y so st.pressY (~1.66) hammers directly onto the workbench!
    // - statusLamp: cozy workbench lantern above pegboard
    const gearA = addPart(root, cachedGeo('bio_bench_wheel', () => new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12)), ironMat, -0.49, 1.04, 0.43);
    const gearB = addPart(root, cachedGeo('bio_bench_cog', () => new THREE.CylinderGeometry(0.1, 0.1, 0.07, 10)), ironMat, 0.46, 1.31, 0.43);
    const pressHead = addPart(
      root,
      cachedGeo('bio_dog_mallet', () => {
        const g = new THREE.BoxGeometry(0.15, 0.16, 0.24);
        g.translate(0, -0.58, 0);
        return g;
      }),
      ironMat,
      0.02,
      1.66,
      0.12
    );
    const statusLamp = addPart(root, cachedGeo('bio_lamp_bulb', () => new THREE.SphereGeometry(0.09, 10, 8)), lampMat, 0, 1.72, 0.48);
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
    const span = isElec ? CAPYTORIO_TILE_SIZE * 2.42 : CAPYTORIO_TILE_SIZE * 1.66;
    const padMat = cachedMat(`bio_forge_pad_mat_${variantItemId}`, {
      color: isElec ? 0x64748b : isSteel ? 0x78716c : 0x9ca3af,
      roughness: 0.86,
      metalness: isElec ? 0.22 : 0.08,
    });
    const bodyMat = cachedMat(`bio_smelter_body_${variantItemId}`, {
      color: isElec ? 0x475569 : isSteel ? 0x57534e : 0x78716c,
      roughness: isElec ? 0.42 : 0.82,
      metalness: isElec ? 0.6 : isSteel ? 0.52 : 0.1,
    });
    const trimMat = cachedMat(`bio_smelter_trim_${variantItemId}`, {
      color: isElec ? 0x38bdf8 : 0x9a3412,
      emissive: isElec ? 0x0284c7 : 0x000000,
      emissiveIntensity: isElec ? 0.45 : 0,
      roughness: 0.45,
      metalness: 0.45,
    });
    const hearthMat = cachedMat('bio_smelter_hearth', {
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    const anvilMat = cachedMat('bio_anvil_dark', { color: 0x1e293b, roughness: 0.4, metalness: 0.8 });

    // Inset cobblestone forge hearth base so adjacent furnaces never merge into a dark slab
    addPart(root, cachedGeo(`bio_forge_pad_${isElec ? 3 : 2}`, () => new THREE.BoxGeometry(span, 0.16, span)), padMat, 0, 0.08, 0);
    // Smelter kiln dome + chimney stack (offset slightly back so Blacksmith Dog stands clearly in front!)
    const kilnR = isElec ? 1.25 : 0.95;
    const kilnH = isElec ? 2.2 : 1.85;
    addPart(root, cachedGeo(`bio_kiln_${isElec ? 3 : 2}`, () => new THREE.CylinderGeometry(kilnR * 0.82, kilnR, kilnH, 10)), bodyMat, -0.35, 0.16 + kilnH * 0.5, -0.35);
    addPart(root, cachedGeo('bio_kiln_chimney', () => new THREE.CylinderGeometry(0.28, 0.36, 1.35, 8)), trimMat, -0.55, kilnH + 0.55, -0.45);
    // Glowing molten hearth crucible mouth (hooked to `hearthMesh` for live smelting glow!)
    const hearthMesh = addPart(root, cachedGeo('bio_kiln_mouth', () => new THREE.BoxGeometry(0.95, 0.72, 0.38)), hearthMat, -0.25, 0.78, kilnR * 0.58 - 0.15);
    // Blacksmith anvil & ingot tray
    addPart(root, cachedGeo('bio_blacksmith_anvil', () => new THREE.BoxGeometry(0.68, 0.42, 0.42)), anvilMat, 0.85, 0.38, 0.65);
    if (isSteel) {
      // Heavy riveted steel bellows & twin-flue hood distinguish Steel Forge from Stone Furnace
      addPart(root, cachedGeo('bio_steel_bellows', () => new THREE.BoxGeometry(0.74, 0.56, 0.62)), trimMat, -1.05, 0.52, 0.35, 0, 0.25, 0);
      addPart(root, cachedGeo('bio_steel_flue_hood', () => new THREE.CylinderGeometry(0.42, 0.3, 0.36, 8)), anvilMat, -0.55, kilnH + 1.25, -0.45);
    }
    // Blacksmith Sausage Dog wearing leather forge apron & bright welder goggles tending the smelter!
    addCozySittingDog(root, isElec ? 1.05 : 0.72, 0.18, 0.25, -Math.PI * 0.35, 0xb45309, 0xf97316, 0x451a03);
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
    const baseW = CAPYTORIO_TILE_SIZE * 3.7;
    addPart(root, cachedGeo('bio_hive_base', () => new THREE.BoxGeometry(baseW, 0.34, baseW)), woodMat, 0, 0.17, 0);
    // Central grand hexagonal honeycomb skep tower scaling vertically with quality!
    const h = 3.2 * qScale;
    const r = 1.95 * Math.min(1.25, 0.92 + qScale * 0.12);
    addPart(root, cachedGeo('bio_hive_hex_1', () => new THREE.CylinderGeometry(0.88, 1.0, 1.0, 6)), combMat, 0, 0.34 + h * 0.42, 0, 0, 0, 0, r, h * 0.84, r);
    addPart(root, cachedGeo('bio_hive_dome', () => new THREE.SphereGeometry(1.0, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), honeyMat, 0, 0.34 + h * 0.82, 0, 0, 0, 0, r * 0.92, r * 0.55, r * 0.92);
    // Corner nectar/honeycomb turret cells
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      addPart(root, cachedGeo('bio_hive_hex_1', () => new THREE.CylinderGeometry(0.88, 1.0, 1.0, 6)), combMat, Math.cos(a) * 2.15, 0.34 + h * 0.26, Math.sin(a) * 2.15, 0, 0, 0, 0.75, h * 0.52, 0.75);
      addPart(root, cachedGeo('bio_hive_dome', () => new THREE.SphereGeometry(1.0, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), honeyMat, Math.cos(a) * 2.15, 0.34 + h * 0.52, Math.sin(a) * 2.15, 0, 0, 0, 0.7, 0.45, 0.7);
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
    const chuteMat = cachedMat('bio_hitch_chute', { color: 0x78716c, roughness: 0.7 });
    addPart(root, cachedGeo('bio_hitch_chute_g', () => new THREE.BoxGeometry(1.6, 0.42, 1.6)), chuteMat, 0, 0.21, 0);
    addPart(root, cachedGeo('bio_hitch_pole', () => new THREE.CylinderGeometry(0.16, 0.2, 1.55, 8)), postMat, 0, 0.95, -0.35);
    addPart(root, cachedGeo('bio_hitch_ring', () => new THREE.TorusGeometry(0.24, 0.055, 8, 14)), ringMat, 0, 1.15, -0.1);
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
