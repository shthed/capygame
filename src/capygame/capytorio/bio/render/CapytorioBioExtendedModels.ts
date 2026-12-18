/**
 * Extended procedural 3D model builders for Capytorio's Living Bio-World theme pack (M2).
 *
 * Routed to its own lazy chunk (`feature-capytorio-bio-extended-models`) so
 * `feature-capytorio-bio-models` stays compact and well below the 500 KB budget.
 *
 * Every model sits directly on bare meadow grass (`y = 0`, zero flat concrete/iron base slabs)
 * with warm sunlit albedos (`roughness 0.45..0.90` except translucent dew/glass/glow accents)
 * and matches exact canonical tile footprints & `resolveMachineVisualScale` rules.
 */

import * as THREE from 'three';
import { applyBioMaterialMicroBump } from './CapytorioProceduralPbrTextures';

const extBioGeoCache = new Map<string, THREE.BufferGeometry>();
const extBioMatCache = new Map<string, THREE.MeshStandardMaterial>();

function cachedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = extBioGeoCache.get(key);
  if (!g) {
    g = factory();
    extBioGeoCache.set(key, g);
  }
  return g;
}

function cachedMat(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  let m = extBioMatCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(applyBioMaterialMicroBump(key, params));
    extBioMatCache.set(key, m);
  }
  return m;
}

export function disposeBioExtendedModelCaches(): void {
  for (const geo of extBioGeoCache.values()) geo.dispose();
  extBioGeoCache.clear();
  for (const mat of extBioMatCache.values()) mat.dispose();
  extBioMatCache.clear();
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
 * Wraps world-meter geometry inside an inverse-scale container matching
 * `resolveMachineVisualScale(sx, sy, sz)` so multi-tile models render at exact
 * 1:1 world meters without shearing animated child pivots placed inside `inner`.
 */
function normalizeExtBioModel(root: THREE.Group, sx: number, sy: number, sz: number): THREE.Group {
  const inner = new THREE.Group();
  inner.scale.set(1 / sx, 1 / sy, 1 / sz);
  while (root.children.length > 0) {
    inner.add(root.children[0]);
  }
  root.add(inner);
  return root;
}

function mergeExtGeoParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < parts.length; i++) {
    const pos = parts[i].getAttribute('position');
    const idx = parts[i].getIndex();
    totalVerts += pos.count;
    totalIndices += idx ? idx.count : pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices =
    totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);
  let vOff = 0;
  let iOff = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    const pos = g.getAttribute('position');
    let norm = g.getAttribute('normal');
    if (!norm) {
      g.computeVertexNormals();
      norm = g.getAttribute('normal');
    }
    const vc = pos.count;
    for (let v = 0; v < vc; v++) {
      const dst = (vOff + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      normals[dst] = norm.getX(v);
      normals[dst + 1] = norm.getY(v);
      normals[dst + 2] = norm.getZ(v);
    }
    const idx = g.getIndex();
    if (idx) {
      const ic = idx.count;
      for (let k = 0; k < ic; k++) indices[iOff + k] = vOff + idx.getX(k);
      iOff += ic;
    } else {
      for (let k = 0; k < vc; k++) indices[iOff + k] = vOff + k;
      iOff += vc;
    }
    vOff += vc;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

export const CAPYTORIO_BIO_EXTENDED_MODEL_VARIANTS = new Set<string>([
  'boiler',
  'steam_engine',
  'steam_turbine',
  'offshore_pump',
  'pipe_to_ground',
  'storage_tank',
  'gun_turret',
  'laser_turret',
  'flamethrower_turret',
  'rocket_silo',
]);

export function isCapytorioBioExtendedModelVariant(variantItemId: string | undefined): boolean {
  return typeof variantItemId === 'string' && CAPYTORIO_BIO_EXTENDED_MODEL_VARIANTS.has(variantItemId);
}

export function createBioExtendedMachineModel(variantItemId: string): THREE.Group | null {
  if (!isCapytorioBioExtendedModelVariant(variantItemId)) return null;
  const root = new THREE.Group();

  // =========================================================================
  // 1. COMPOST GEYSER BOILER (`boiler`, 3x2 native [1,1,1], 7.5m x 5.0m)
  // =========================================================================
  if (variantItemId === 'boiler') {
    const mulchMat = cachedMat('ext_boiler_mulch', { color: 0x6b4423, roughness: 0.9 });
    const mossMat = cachedMat('ext_boiler_moss', { color: 0x4d8b31, roughness: 0.84 });
    const timberMat = cachedMat('ext_boiler_timber', { color: 0x92400e, roughness: 0.78 });
    const stoneMat = cachedMat('ext_boiler_stone', { color: 0x8c8275, roughness: 0.86 });
    const bambooMat = cachedMat('ext_boiler_bamboo', { color: 0x65a30d, roughness: 0.68 });
    const steamMat = cachedMat('ext_boiler_steam', {
      color: 0xf0fdf4,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.72,
      roughness: 0.25,
    });
    const hearthMat = cachedMat('ext_boiler_hearth', {
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.25,
      roughness: 0.35,
    });

    // Organic steaming mulch dome seated directly on bare grass (zero flat slab!)
    addPart(
      root,
      cachedGeo('ext_boiler_mound', () => new THREE.SphereGeometry(2.65, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      mulchMat,
      0,
      0.0,
      0.05,
      0,
      0,
      0,
      1.26,
      0.86,
      0.82
    );
    // Lush sunlit mossy shoulder blanket draped over the upper mulch mound
    addPart(
      root,
      cachedGeo('ext_boiler_moss_cap', () => new THREE.SphereGeometry(2.25, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.44)),
      mossMat,
      0,
      0.62,
      -0.08,
      0,
      0,
      0,
      1.22,
      0.78,
      0.76
    );
    // Ring of warm meadow river cobbles anchoring the mulch base cleanly at y = 0
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      addPart(
        root,
        cachedGeo('ext_boiler_cobble', () => new THREE.DodecahedronGeometry(0.46, 0)),
        stoneMat,
        Math.cos(a) * 3.18,
        0.31,
        Math.sin(a) * 2.02,
        0,
        i * 0.7,
        0,
        1.15,
        0.65,
        1.0
      );
    }
    // Timber-braced root arches cradling the compost mound
    for (const bx of [-1.75, 1.75]) {
      addPart(
        root,
        cachedGeo('ext_boiler_rib', () => new THREE.TorusGeometry(1.75, 0.16, 7, 14, Math.PI)),
        timberMat,
        bx,
        0.16,
        0.05,
        0,
        Math.PI * 0.5,
        0
      );
    }
    // Side water passthrough mossy bamboo collars aligned to exact row 1 (z = +1.25) & PIPE_CENTER_Y (0.54)
    for (const sx of [-3.12, 3.12]) {
      addPart(
        root,
        cachedGeo('ext_boiler_side_pipe', () => new THREE.CylinderGeometry(0.36, 0.4, 1.05, 10)),
        bambooMat,
        sx,
        0.54,
        1.25,
        0,
        0,
        Math.PI * 0.5
      );
      addPart(
        root,
        cachedGeo('ext_boiler_side_ring', () => new THREE.TorusGeometry(0.4, 0.08, 6, 12)),
        timberMat,
        sx + (sx > 0 ? 0.36 : -0.36),
        0.54,
        1.25,
        0,
        Math.PI * 0.5,
        0
      );
    }
    // North (-Z) woven steam outlet collar aligned to PIPE_CENTER_Y (0.54)
    addPart(
      root,
      cachedGeo('ext_boiler_steam_out', () => new THREE.CylinderGeometry(0.38, 0.44, 0.92, 10)),
      bambooMat,
      0,
      0.54,
      -2.14,
      Math.PI * 0.5,
      0,
      0
    );
    // Tall timber-and-moss geyser steam chimney rising from the mulch crest
    addPart(
      root,
      cachedGeo('ext_boiler_chimney', () => new THREE.CylinderGeometry(0.56, 0.84, 1.85, 12)),
      timberMat,
      -0.75,
      2.45,
      -0.25
    );
    addPart(
      root,
      cachedGeo('ext_boiler_chimney_rim', () => new THREE.TorusGeometry(0.62, 0.12, 7, 12)),
      mossMat,
      -0.75,
      3.34,
      -0.25,
      Math.PI * 0.5,
      0,
      0
    );
    // Secondary root flue vent on right shoulder
    addPart(
      root,
      cachedGeo('ext_boiler_flue', () => new THREE.CylinderGeometry(0.32, 0.48, 1.35, 10)),
      bambooMat,
      1.25,
      2.18,
      -0.18,
      0,
      0,
      -0.18
    );
    // Rising soft animated steam puffs above the compost geyser chimney
    const steamPuffs: THREE.Mesh[] = [];
    const puffGeo = cachedGeo('ext_boiler_puff_a', () => new THREE.SphereGeometry(0.46, 9, 7));
    for (let pi = 0; pi < 3; pi++) {
      const puff = addPart(root, puffGeo, steamMat, -0.75, 3.65, -0.25);
      puff.castShadow = false;
      puff.userData.puffBaseX = -0.75;
      puff.userData.puffBaseY = 3.65;
      puff.userData.puffBaseZ = -0.25;
      steamPuffs.push(puff);
    }
    root.userData.steamPuffs = steamPuffs;

    // Timber hearth arch + glowing warm compost fermentation core on +Z face (`userData.hearthMesh`)
    addPart(
      root,
      cachedGeo('ext_boiler_hearth_arch', () => new THREE.TorusGeometry(0.95, 0.16, 7, 12, Math.PI)),
      timberMat,
      0,
      0.16,
      1.78
    );
    const hearth = addPart(
      root,
      cachedGeo('ext_boiler_hearth_core', () => new THREE.SphereGeometry(0.76, 10, 8)),
      hearthMat,
      0,
      0.72,
      1.66,
      0,
      0,
      0,
      1.15,
      0.82,
      0.55
    );
    hearth.castShadow = false;
    root.userData.hearthMesh = hearth;
    return root;
  }

  // =========================================================================
  // 2. PUFFBALL STEAM ENGINE (`steam_engine`, 3x5 normalized [2.86, 1.78, 4.72])
  // =========================================================================
  if (variantItemId === 'steam_engine') {
    const timberMat = cachedMat('ext_puff_timber', { color: 0x92400e, roughness: 0.78 });
    const mossMat = cachedMat('ext_puff_moss', { color: 0x4d8b31, roughness: 0.82 });
    const puffCapMat = cachedMat('ext_puff_cap', { color: 0xfde68a, roughness: 0.56 });
    const puffGillMat = cachedMat('ext_puff_gill', { color: 0xd97706, roughness: 0.68 });
    const spotMat = cachedMat('ext_puff_spot', { color: 0xfef9c3, roughness: 0.48 });
    const wheelMat = cachedMat('ext_puff_wheel', { color: 0xb45309, roughness: 0.64 });
    const sporeGlowMat = cachedMat('ext_puff_glow', {
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });

    // Twin mossy timber cradle runners & splayed legs grounded directly on grass (`y = 0`)
    for (const sx of [-2.25, 2.25]) {
      addPart(root, cachedGeo('ext_se_runner', () => new THREE.CylinderGeometry(0.24, 0.28, 10.6, 8)), timberMat, sx, 0.34, 0, Math.PI * 0.5, 0, 0);
      for (const lz of [-4.2, -1.4, 1.4, 4.2]) {
        addPart(root, cachedGeo('ext_se_leg', () => new THREE.CylinderGeometry(0.22, 0.34, 0.92, 8)), mossMat, sx * 1.06, 0.46, lz);
      }
    }
    // Cross timber bolsters holding the 3 giant puffball bellows chambers
    for (const bz of [-3.6, 0, 3.6]) {
      addPart(root, cachedGeo('ext_se_bolster', () => new THREE.BoxGeometry(5.1, 0.36, 0.68)), timberMat, 0, 0.68, bz);
    }
    // North (-Z) & South (+Z) bamboo steam intake/passthrough collars
    for (const pz of [-5.65, 5.65]) {
      addPart(root, cachedGeo('ext_se_port', () => new THREE.CylinderGeometry(0.46, 0.52, 1.15, 10)), mossMat, 0, 0.72, pz, Math.PI * 0.5, 0, 0);
    }

    // 3 plump segmented mushroom-cap puffball bellows domes along Z with timber hoop ribbing
    const caps: Array<[number, number, number]> = [
      [-3.45, 1.75, 1.02],
      [0.0, 2.08, 1.16],
      [3.45, 1.78, 1.04],
    ];
    for (let ci = 0; ci < caps.length; ci++) {
      const [cz, r, sy] = caps[ci];
      // Warm gill base beneath each puffball
      addPart(root, cachedGeo('ext_se_gill', () => new THREE.CylinderGeometry(1.45, 1.18, 0.85, 12)), puffGillMat, 0, 1.15, cz, 0, 0, 0, r / 1.75, 1, r / 1.75);
      // Giant sunlit creamy puffball dome
      addPart(root, cachedGeo('ext_se_dome', () => new THREE.SphereGeometry(1.0, 14, 10)), puffCapMat, 0, 2.18, cz, 0, 0, 0, r * 1.12, r * 0.88 * sy, r * 0.92);
      // Timber rib hoop strapping the bellows
      addPart(root, cachedGeo('ext_se_hoop', () => new THREE.TorusGeometry(1.02, 0.08, 6, 16)), timberMat, 0, 2.18, cz, 0, 0, 0, r * 1.12, r * 0.9, 1);
      // Decorative cream cap spots
      addPart(root, cachedGeo('ext_se_spot', () => new THREE.SphereGeometry(0.32, 8, 6)), spotMat, -0.78, 3.05, cz - 0.35, 0, 0, 0, 1.2, 0.45, 1.1);
      addPart(root, cachedGeo('ext_se_spot', () => new THREE.SphereGeometry(0.32, 8, 6)), spotMat, 0.85, 2.95, cz + 0.42, 0, 0, 0, 1.1, 0.42, 1.0);
    }
    // Glowing amber pressure spore vents atop middle bellows
    const coreVent = addPart(root, cachedGeo('ext_se_vent', () => new THREE.CylinderGeometry(0.45, 0.56, 0.62, 10)), sporeGlowMat, 0, 3.72, 0);
    root.userData.fireboxMesh = coreVent;

    // Native [1,1,1] world meters: attach spinning wooden waterwheel/spore-turbine directly to root
    const flywheel = new THREE.Group();
    flywheel.position.set(-2.68, 2.05, 0.1);
    // Wooden rim + hub + 6 broad organic paddle spokes rotating around X (`flywheel.rotation.x`)
    addPart(flywheel, cachedGeo('ext_se_fw_rim', () => new THREE.TorusGeometry(1.52, 0.16, 8, 18)), wheelMat, 0, 0, 0, 0, Math.PI * 0.5, 0);
    addPart(flywheel, cachedGeo('ext_se_fw_hub', () => new THREE.CylinderGeometry(0.42, 0.42, 0.48, 10)), timberMat, 0, 0, 0, 0, 0, Math.PI * 0.5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(
        flywheel,
        cachedGeo('ext_se_fw_spoke', () => new THREE.BoxGeometry(0.22, 2.92, 0.24)),
        mossMat,
        0,
        0,
        0,
        a,
        0,
        0
      );
      addPart(
        flywheel,
        cachedGeo('ext_se_fw_paddle', () => new THREE.BoxGeometry(0.44, 0.42, 0.48)),
        puffCapMat,
        0,
        Math.cos(a) * 1.54,
        Math.sin(a) * 1.54,
        a,
        0,
        0
      );
    }
    root.add(flywheel);
    root.userData.flywheel = flywheel;
    return root;
  }

  // =========================================================================
  // 3. MULTI-CAP PUFFBALL STEAM TURBINE (`steam_turbine`, 3x5 normalized [2.86, 1.78, 4.72])
  // =========================================================================
  if (variantItemId === 'steam_turbine') {
    const barkMat = cachedMat('ext_st_bark', { color: 0x78350f, roughness: 0.8 });
    const jadeCapMat = cachedMat('ext_st_jade', {
      color: 0x2dd4bf,
      emissive: 0x0f766e,
      emissiveIntensity: 0.42,
      roughness: 0.42,
    });
    const goldCapMat = cachedMat('ext_st_gold', {
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.35,
      roughness: 0.46,
    });
    const mossMat = cachedMat('ext_puff_moss', { color: 0x4d8b31, roughness: 0.82 });
    const bladeMat = cachedMat('ext_st_blade', {
      color: 0xfef08a,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.38,
    });

    // Braided mossy root-arch cradle along Z grounded at y = 0
    for (const sz of [-4.2, -1.4, 1.4, 4.2]) {
      addPart(root, cachedGeo('ext_st_arch', () => new THREE.TorusGeometry(2.35, 0.24, 7, 14, Math.PI)), barkMat, 0, 0.24, sz);
      addPart(root, cachedGeo('ext_st_foot', () => new THREE.DodecahedronGeometry(0.48, 0)), mossMat, -2.35, 0.32, sz, 0, sz, 0, 1.1, 0.65, 1.1);
      addPart(root, cachedGeo('ext_st_foot', () => new THREE.DodecahedronGeometry(0.48, 0)), mossMat, 2.35, 0.32, sz, 0, -sz, 0, 1.1, 0.65, 1.1);
    }
    // Twin side vine bypass ducts
    for (const sx of [-2.42, 2.42]) {
      addPart(root, cachedGeo('ext_st_duct', () => new THREE.CylinderGeometry(0.28, 0.32, 9.6, 8)), mossMat, sx, 1.65, 0, Math.PI * 0.5, 0, 0);
    }
    // 4 tiered glowing golden-jade puffball turbine stages escalating along Z
    const stages: Array<[number, number, boolean]> = [
      [-3.45, 1.55, false],
      [-1.15, 1.88, true],
      [1.35, 2.18, false],
      [3.95, 2.42, true],
    ];
    for (let si = 0; si < stages.length; si++) {
      const [sz, rad, isGold] = stages[si];
      addPart(
        root,
        cachedGeo('ext_st_stage', () => new THREE.SphereGeometry(1.0, 14, 10)),
        isGold ? goldCapMat : jadeCapMat,
        0,
        2.45,
        sz,
        0,
        0,
        0,
        rad,
        rad * 0.92,
        1.15
      );
      addPart(
        root,
        cachedGeo('ext_st_collar', () => new THREE.TorusGeometry(1.02, 0.08, 6, 16)),
        barkMat,
        0,
        2.45,
        sz,
        0,
        0,
        0,
        rad,
        rad * 0.92,
        1
      );
    }
    // Rear glowing exhaust spore crown
    addPart(root, cachedGeo('ext_st_exhaust', () => new THREE.CylinderGeometry(0.75, 1.05, 1.25, 12)), barkMat, 0, 3.85, 1.35);
    addPart(root, cachedGeo('ext_st_crown', () => new THREE.TorusGeometry(0.84, 0.16, 7, 14)), jadeCapMat, 0, 4.48, 1.35, Math.PI * 0.5, 0, 0);

    normalizeExtBioModel(root, 2.86, 1.78, 4.72);
    const inner = root.children[0] as THREE.Group;

    // Front (-Z) golden-petal spore turbine spinning around Z (`flywheelAxisZ = true`)
    const rotor = new THREE.Group();
    rotor.position.set(0, 2.15, -5.05);
    addPart(rotor, cachedGeo('ext_st_hub', () => new THREE.CylinderGeometry(0.46, 0.52, 0.56, 10)), barkMat, 0, 0, 0, Math.PI * 0.5, 0, 0);
    addPart(rotor, cachedGeo('ext_st_rim', () => new THREE.TorusGeometry(1.48, 0.14, 7, 18)), jadeCapMat, 0, 0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(
        rotor,
        cachedGeo('ext_st_blade_g', () => new THREE.BoxGeometry(0.32, 2.75, 0.14)),
        bladeMat,
        0,
        0,
        0,
        0,
        0,
        a
      );
    }
    inner.add(rotor);
    root.userData.flywheel = rotor;
    root.userData.flywheelAxisZ = true;
    return root;
  }

  // =========================================================================
  // 4. FROG/BEAVER SHORELINE WATERWHEEL PUMP (`offshore_pump`, 1x1 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'offshore_pump') {
    const timberMat = cachedMat('ext_op_timber', { color: 0x92400e, roughness: 0.8 });
    const plankMat = cachedMat('ext_op_plank', { color: 0xb45309, roughness: 0.74 });
    const lilyMat = cachedMat('ext_op_lily', { color: 0x22c55e, roughness: 0.62 });
    const reedMat = cachedMat('ext_op_reed', { color: 0x4d8b31, roughness: 0.7 });
    const frogMat = cachedMat('ext_op_frog', { color: 0x4ade80, roughness: 0.54 });
    const bellyMat = cachedMat('ext_op_belly', { color: 0xfef9c3, roughness: 0.65 });
    const eyeMat = cachedMat('ext_op_eye', { color: 0x1c1917, roughness: 0.25 });
    const cheekMat = cachedMat('ext_op_cheek', { color: 0xfb7185, roughness: 0.55 });

    // 4 mossy timber dock pilings (grounded cleanly; shoreline intake plunges gently at +Z)
    for (const [px, pz] of [
      [-0.68, -0.58],
      [0.68, -0.58],
      [-0.68, 0.58],
      [0.68, 0.58],
    ]) {
      addPart(root, cachedGeo('ext_op_piling', () => new THREE.CylinderGeometry(0.11, 0.14, 0.82, 8)), timberMat, px, 0.41, pz);
    }
    // Rustic open-slat wooden dock beams (no solid concrete slab!)
    for (const dz of [-0.46, 0.0, 0.46]) {
      addPart(root, cachedGeo('ext_op_plank_g', () => new THREE.BoxGeometry(1.56, 0.11, 0.34)), plankMat, 0, 0.54, dz);
    }
    // Hollow reed intake plunging at +Z into shoreline water & arching out to -Z pipe port
    addPart(root, cachedGeo('ext_op_intake', () => new THREE.CylinderGeometry(0.24, 0.3, 0.92, 10)), reedMat, 0, 0.14, 0.42);
    addPart(root, cachedGeo('ext_op_outlet', () => new THREE.CylinderGeometry(0.22, 0.24, 1.22, 10)), reedMat, 0, 0.54, -0.44, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('ext_op_collar', () => new THREE.TorusGeometry(0.28, 0.06, 6, 10)), timberMat, 0, 0.54, -1.04);

    // Broad floating lilypad perch + cute cheerful frog pump attendant sitting on the side!
    addPart(root, cachedGeo('ext_op_lily_g', () => new THREE.CylinderGeometry(0.54, 0.56, 0.07, 12)), lilyMat, 0.58, 0.62, 0.28);
    // Frog body + cream belly + bulging cheerful eyes + rosy cheeks + tiny leaf cap
    addPart(root, cachedGeo('ext_op_frog_body', () => new THREE.SphereGeometry(0.28, 10, 8)), frogMat, 0.58, 0.84, 0.28, 0, 0, 0, 1.08, 0.86, 1.12);
    addPart(root, cachedGeo('ext_op_frog_belly', () => new THREE.SphereGeometry(0.2, 8, 6)), bellyMat, 0.58, 0.78, 0.14, 0, 0, 0, 0.95, 0.8, 0.72);
    addPart(root, cachedGeo('ext_op_frog_eye_l', () => new THREE.SphereGeometry(0.085, 8, 6)), bellyMat, 0.45, 1.06, 0.12);
    addPart(root, cachedGeo('ext_op_frog_eye_r', () => new THREE.SphereGeometry(0.085, 8, 6)), bellyMat, 0.71, 1.06, 0.12);
    addPart(root, cachedGeo('ext_op_frog_pupil', () => new THREE.SphereGeometry(0.045, 6, 6)), eyeMat, 0.45, 1.07, 0.06);
    addPart(root, cachedGeo('ext_op_frog_pupil', () => new THREE.SphereGeometry(0.045, 6, 6)), eyeMat, 0.71, 1.07, 0.06);
    addPart(root, cachedGeo('ext_op_frog_cheek', () => new THREE.SphereGeometry(0.055, 6, 5)), cheekMat, 0.36, 0.88, 0.12);
    addPart(root, cachedGeo('ext_op_frog_cheek', () => new THREE.SphereGeometry(0.055, 6, 5)), cheekMat, 0.8, 0.88, 0.12);

    // Spinning wooden horizontal waterwheel / rotary paddle impeller (`userData.spinPart` + `isPumpImpeller = true`)
    const wheel = new THREE.Group();
    wheel.position.set(-0.22, 0.96, 0.14);
    addPart(wheel, cachedGeo('ext_op_hub', () => new THREE.CylinderGeometry(0.18, 0.2, 0.28, 10)), timberMat, 0, 0, 0);
    addPart(wheel, cachedGeo('ext_op_rim', () => new THREE.TorusGeometry(0.52, 0.065, 6, 14)), plankMat, 0, 0, 0, Math.PI * 0.5, 0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(wheel, cachedGeo('ext_op_paddle', () => new THREE.BoxGeometry(0.98, 0.18, 0.08)), plankMat, 0, 0, 0, 0, a, 0);
    }
    root.add(wheel);
    root.userData.spinPart = wheel;
    root.userData.isPumpImpeller = true;
    return root;
  }

  // =========================================================================
  // 5. MOSSY ROOT-ARCH VINE BURROW (`pipe_to_ground`, 1x1 native [1,1,1], static)
  // =========================================================================
  if (variantItemId === 'pipe_to_ground') {
    const soilMat = cachedMat('ext_ugp_soil', { color: 0x5c3d22, roughness: 0.92 });
    const vineMat = cachedMat('ext_ugp_vine', { color: 0x4ca64c, roughness: 0.7 });
    const budMat = cachedMat('ext_ugp_bud', { color: 0x86efac, roughness: 0.58 });

    // 1) Burrow earthen mound + gnarled root arch collar (`meshes[0]`, centered at z = -0.24)
    addPart(
      root,
      cachedGeo('ext_ugp_collar_merged', () => {
        const mound = new THREE.SphereGeometry(0.76, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.5);
        mound.scale(1.05, 0.62, 1.05);
        mound.translate(0, 0.0, -0.24);
        const arch = new THREE.TorusGeometry(0.58, 0.14, 7, 12, Math.PI);
        arch.translate(0, 0.14, -0.24);
        return mergeExtGeoParts([mound, arch]);
      }),
      soilMat,
      0,
      0,
      0
    );

    // 2) Curving hollow living vine elbow + flush mossy end-collar flange (`meshes[1]`, tip at z = +1.27, y = 0.54, r = 0.32)
    addPart(
      root,
      cachedGeo('ext_ugp_elbow_merged', () => {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.1, -0.24),
          new THREE.Vector3(0, 0.52, -0.22),
          new THREE.Vector3(0, 0.54, 0.32),
          new THREE.Vector3(0, 0.54, 0.85),
          new THREE.Vector3(0, 0.54, 1.27),
        ]);
        const tube = new THREE.TubeGeometry(curve, 16, 0.32, 10, false);
        const endFlange = new THREE.CylinderGeometry(0.45, 0.45, 0.14, 12);
        endFlange.rotateX(Math.PI * 0.5);
        endFlange.translate(0, 0.54, 1.18);
        return mergeExtGeoParts([tube, endFlange]);
      }),
      vineMat,
      0,
      0,
      0
    );

    // 3) Sprouting emerald vine leaves framing the burrow & vine arch (`meshes[2]`)
    addPart(
      root,
      cachedGeo('ext_ugp_leaves_merged', () => {
        const ring = new THREE.TorusGeometry(0.54, 0.06, 6, 14);
        ring.rotateX(Math.PI * 0.5);
        ring.translate(0, 0.24, -0.24);
        const leafL = new THREE.SphereGeometry(0.22, 7, 5);
        leafL.scale(1.35, 0.32, 0.72);
        leafL.rotateZ(0.5);
        leafL.rotateY(0.4);
        leafL.translate(-0.34, 0.72, 0.25);
        const leafR = new THREE.SphereGeometry(0.22, 7, 5);
        leafR.scale(1.35, 0.32, 0.72);
        leafR.rotateZ(-0.5);
        leafR.rotateY(-0.4);
        leafR.translate(0.34, 0.68, 0.62);
        return mergeExtGeoParts([ring, leafL, leafR]);
      }),
      budMat,
      0,
      0,
      0
    );
    return root;
  }

  // =========================================================================
  // 6. RIBBED BOTANICAL DEW-GOURD CISTERN (`storage_tank`, 3x3 normalized [2.86, 1.72, 2.86])
  // =========================================================================
  if (variantItemId === 'storage_tank') {
    const gourdMat = cachedMat('ext_tank_gourd', { color: 0x4d9a4a, roughness: 0.56 });
    const ribMat = cachedMat('ext_tank_rib', { color: 0x2f6f3e, roughness: 0.72 });
    const timberMat = cachedMat('ext_tank_timber', { color: 0x92400e, roughness: 0.8 });
    const vineMat = cachedMat('ext_tank_vine', { color: 0x65a30d, roughness: 0.68 });
    const crownMat = cachedMat('ext_tank_crown', { color: 0xd97706, roughness: 0.58 });

    // Braided root-ring cradle sitting on bare grass (zero flat slab!)
    addPart(root, cachedGeo('ext_tank_cradle', () => new THREE.TorusGeometry(2.55, 0.28, 8, 16)), timberMat, 0, 0.28, 0, Math.PI * 0.5, 0, 0);
    // Giant sunlit ribbed botanical dew-gourd reservoir (top reaches ~2.28m so fluid lens sits at 2.38m!)
    addPart(
      root,
      cachedGeo('ext_tank_body', () => new THREE.SphereGeometry(2.58, 16, 12)),
      gourdMat,
      0,
      1.26,
      0,
      0,
      0,
      0,
      1.04,
      0.48,
      1.04
    );
    // 8 raised botanical pumpkin/melon ribs around the dew-gourd perimeter
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addPart(
        root,
        cachedGeo('ext_tank_lobe', () => new THREE.SphereGeometry(0.95, 10, 8)),
        ribMat,
        Math.cos(a) * 1.98,
        1.18,
        Math.sin(a) * 1.98,
        0,
        -a,
        0,
        0.92,
        1.12,
        0.72
      );
    }
    // Braided wooden collar bands wrapping the dew-gourd waist & top blossom crown
    addPart(root, cachedGeo('ext_tank_band', () => new THREE.TorusGeometry(2.68, 0.14, 7, 18)), timberMat, 0, 1.18, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('ext_tank_crown_ring', () => new THREE.TorusGeometry(0.92, 0.16, 7, 14)), crownMat, 0, 2.28, 0, Math.PI * 0.5, 0, 0);
    // Grounded horizontal living-vine feeder elbows strictly at canonical NW (-2.5,-2.5) & SE (+2.5,+2.5) 3x3 tank ports (y = 0.54)
    for (const sign of [-1, 1]) {
      const p = sign * 2.5;
      addPart(root, cachedGeo('ext_tank_corner_hub', () => new THREE.CylinderGeometry(0.38, 0.44, 0.72, 10)), vineMat, p, 0.42, p);
      addPart(root, cachedGeo('ext_tank_corner_feed_x', () => new THREE.CylinderGeometry(0.28, 0.3, 1.05, 8)), vineMat, sign * 2.02, 0.54, p, 0, 0, Math.PI * 0.5);
      addPart(root, cachedGeo('ext_tank_corner_feed_z', () => new THREE.CylinderGeometry(0.28, 0.3, 1.05, 8)), vineMat, p, 0.54, sign * 2.02, Math.PI * 0.5, 0, 0);
      addPart(root, cachedGeo('ext_tank_corner_band', () => new THREE.TorusGeometry(0.38, 0.07, 6, 10)), timberMat, p, 0.54, p, Math.PI * 0.5, 0, 0);
    }
    return normalizeExtBioModel(root, 2.86, 1.72, 2.86);
  }

  // =========================================================================
  // 7. SNAPDRAGON POLLEN-POD TURRET (`gun_turret`, 2x2 normalized [1.92, 1.44, 1.92])
  // =========================================================================
  if (variantItemId === 'gun_turret') {
    const stemMat = cachedMat('ext_gt_stem', { color: 0x2f7d32, roughness: 0.76 });
    const leafMat = cachedMat('ext_gt_leaf', { color: 0x4ade80, roughness: 0.68 });
    const petalMat = cachedMat('ext_gt_petal', { color: 0xf43f5e, roughness: 0.48 });
    const lipMat = cachedMat('ext_gt_lip', { color: 0xfb7185, roughness: 0.46 });
    const pollenMat = cachedMat('ext_gt_pollen', {
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.42,
      roughness: 0.36,
    });
    const stoneMat = cachedMat('ext_boiler_stone', { color: 0x8c8275, roughness: 0.86 });

    // Leafy calyx pedestal rooted on mossy meadow cobbles (zero flat slab!)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('ext_gt_cobble', () => new THREE.DodecahedronGeometry(0.38, 0)), stoneMat, Math.cos(a) * 1.42, 0.25, Math.sin(a) * 1.42, 0, a, 0, 1.1, 0.62, 1.0);
      addPart(root, cachedGeo('ext_gt_calyx_leaf', () => new THREE.SphereGeometry(0.68, 8, 6)), leafMat, Math.cos(a) * 1.25, 0.72, Math.sin(a) * 1.25, 0.25, -a, 0.35, 1.35, 0.28, 0.78);
    }
    addPart(root, cachedGeo('ext_gt_stalk', () => new THREE.CylinderGeometry(0.68, 0.96, 1.18, 10)), stemMat, 0, 0.59, 0);

    normalizeExtBioModel(root, 1.92, 1.44, 1.92);
    const inner = root.children[0] as THREE.Group;

    // Rotating Snapdragon blossom head pointing forward along -Z (`userData.turret` + `isSentryTurret`)
    const turret = new THREE.Group();
    turret.position.set(0, 1.22, 0);
    // Blossom calyx cup + upper & lower snapdragon coral jaws
    addPart(turret, cachedGeo('ext_gt_cup', () => new THREE.SphereGeometry(0.95, 12, 10)), petalMat, 0, 0.48, 0.18, 0, 0, 0, 1.08, 0.92, 1.24);
    addPart(turret, cachedGeo('ext_gt_upper_jaw', () => new THREE.SphereGeometry(0.76, 10, 8)), lipMat, 0, 0.82, -0.58, -0.22, 0, 0, 1.12, 0.52, 1.25);
    addPart(turret, cachedGeo('ext_gt_lower_jaw', () => new THREE.SphereGeometry(0.68, 10, 8)), petalMat, 0, 0.22, -0.56, 0.18, 0, 0, 1.04, 0.44, 1.18);
    // Twin golden pollen-pod barrels emerging from the snapdragon throat toward -Z
    for (const bx of [-0.32, 0.32]) {
      addPart(turret, cachedGeo('ext_gt_barrel', () => new THREE.CylinderGeometry(0.14, 0.18, 1.65, 8)), pollenMat, bx, 0.52, -1.18, Math.PI * 0.5, 0, 0);
      addPart(turret, cachedGeo('ext_gt_tip', () => new THREE.SphereGeometry(0.18, 8, 6)), pollenMat, bx, 0.52, -1.96);
    }
    // Side plump amber pollen-pod ammo berry
    addPart(turret, cachedGeo('ext_gt_hopper', () => new THREE.SphereGeometry(0.48, 9, 8)), pollenMat, 0.92, 0.48, 0.15, 0, 0, 0, 0.86, 0.95, 1.18);
    inner.add(turret);
    root.userData.turret = turret;
    root.userData.isSentryTurret = true;
    return root;
  }

  // =========================================================================
  // 8. DEWDROP PRISM-FLOWER TURRET (`laser_turret`, 2x2 normalized [1.92, 1.44, 1.92])
  // =========================================================================
  if (variantItemId === 'laser_turret') {
    const mossMat = cachedMat('ext_lt_moss', { color: 0x3f8c3a, roughness: 0.8 });
    const lotusMat = cachedMat('ext_lt_lotus', { color: 0x38bdf8, roughness: 0.44 });
    const petalMat = cachedMat('ext_lt_petal', { color: 0x818cf8, roughness: 0.46 });
    const prongMat = cachedMat('ext_lt_prong', { color: 0x0d9488, roughness: 0.52 });
    const dewMat = cachedMat('ext_lt_dew', {
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.86,
      roughness: 0.12,
      metalness: 0.12,
    });

    // Mossy lotus pedestal seated on bare grass (zero flat slab!)
    addPart(root, cachedGeo('ext_lt_base', () => new THREE.CylinderGeometry(1.18, 1.56, 0.68, 10)), mossMat, 0, 0.34, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addPart(root, cachedGeo('ext_lt_lotus_p', () => new THREE.SphereGeometry(0.68, 8, 6)), lotusMat, Math.cos(a) * 1.18, 0.72, Math.sin(a) * 1.18, 0.35, -a, 0.42, 1.18, 0.26, 0.72);
    }
    addPart(root, cachedGeo('ext_lt_neck', () => new THREE.CylinderGeometry(0.56, 0.78, 0.72, 10)), prongMat, 0, 1.02, 0);

    normalizeExtBioModel(root, 1.92, 1.44, 1.92);
    const inner = root.children[0] as THREE.Group;

    // Rotating Dewdrop Prism-Flower head (`userData.turret` + `isSentryTurret`)
    const turret = new THREE.Group();
    turret.position.set(0, 1.36, 0);
    addPart(turret, cachedGeo('ext_lt_crown', () => new THREE.SphereGeometry(0.84, 12, 9)), petalMat, 0, 0.46, 0.16, 0, 0, 0, 1.05, 0.88, 1.15);
    // 3 curved emerald sepal focus prongs framing the radiant prism dewdrop pointing -Z
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      addPart(
        turret,
        cachedGeo('ext_lt_prong_g', () => new THREE.CylinderGeometry(0.11, 0.18, 1.65, 8)),
        prongMat,
        Math.cos(a) * 0.56,
        0.52 + Math.sin(a) * 0.46,
        -0.96,
        Math.PI * 0.5,
        0,
        0
      );
    }
    // Luminous faceted crystal dewdrop prism lens
    const lens = addPart(
      turret,
      cachedGeo('ext_lt_lens', () => new THREE.OctahedronGeometry(0.54, 1)),
      dewMat,
      0,
      0.52,
      -1.15,
      0,
      0,
      0,
      0.92,
      0.92,
      1.42
    );
    lens.castShadow = false;
    inner.add(turret);
    root.userData.turret = turret;
    root.userData.isSentryTurret = true;
    return root;
  }

  // =========================================================================
  // 9. CHAMOMILE MIST-SPRAYER TURRET (`flamethrower_turret`, 2x3 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'flamethrower_turret') {
    const vineMat = cachedMat('ext_ft_vine', { color: 0x3f8c3a, roughness: 0.78 });
    const timberMat = cachedMat('ext_ft_timber', { color: 0x92400e, roughness: 0.8 });
    const podMat = cachedMat('ext_ft_pod', {
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.28,
      roughness: 0.46,
    });
    const whitePetalMat = cachedMat('ext_ft_white', { color: 0xfefce8, roughness: 0.5 });
    const mistGlowMat = cachedMat('ext_ft_mist', {
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });

    // Woven timber-and-vine cradle grounded on bare grass (2x3 = 5.0m x 7.5m, zero flat slab!)
    for (const sx of [-1.72, 1.72]) {
      addPart(root, cachedGeo('ext_ft_rail', () => new THREE.CylinderGeometry(0.22, 0.26, 5.8, 8)), timberMat, sx, 0.26, 0.15, Math.PI * 0.5, 0, 0);
    }
    for (const sz of [-2.0, 0.35, 2.35]) {
      addPart(root, cachedGeo('ext_ft_cross', () => new THREE.CylinderGeometry(0.2, 0.22, 3.85, 8)), timberMat, 0, 0.28, sz, 0, 0, Math.PI * 0.5);
    }
    // Rear lateral mossy vine fluid manifold matching canonical 2x3 rear fluidbox ports (`z = +2.35`)
    addPart(root, cachedGeo('ext_ft_manifold', () => new THREE.CylinderGeometry(0.34, 0.34, 4.46, 10)), vineMat, 0, 0.56, 2.35, 0, 0, Math.PI * 0.5);
    // Twin pressurized golden chamomile nectar-pods at rear (+Z)
    for (const tx of [-1.05, 1.05]) {
      addPart(root, cachedGeo('ext_ft_nectar_pod', () => new THREE.SphereGeometry(0.86, 12, 9)), podMat, tx, 1.15, 1.52, 0, 0, 0, 0.92, 0.92, 1.48);
      addPart(root, cachedGeo('ext_ft_pod_band', () => new THREE.TorusGeometry(0.82, 0.09, 6, 14)), vineMat, tx, 1.15, 1.52);
    }
    // Leafy swivel ring at front-center (`z = -0.65`)
    addPart(root, cachedGeo('ext_ft_ring', () => new THREE.CylinderGeometry(1.18, 1.45, 0.72, 12)), vineMat, 0, 0.52, -0.65);

    // Rotating Chamomile Blossom Mist-Sprayer Head (`userData.turret` + `isSentryTurret`)
    const turret = new THREE.Group();
    turret.position.set(0, 1.0, -0.65);
    // Golden domed chamomile flower center
    addPart(turret, cachedGeo('ext_ft_head', () => new THREE.SphereGeometry(0.98, 12, 10)), podMat, 0, 0.56, 0.08, 0, 0, 0, 1.05, 0.82, 1.12);
    // Ring of crisp sunlit white chamomile petals fanning around the blossom head
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addPart(
        turret,
        cachedGeo('ext_ft_petal_g', () => new THREE.SphereGeometry(0.48, 8, 6)),
        whitePetalMat,
        Math.cos(a) * 1.12,
        0.52,
        0.08 + Math.sin(a) * 1.12,
        0,
        -a,
        0,
        1.45,
        0.24,
        0.64
      );
    }
    // Forward hollow reed mist nozzle & glowing golden mist bell pointing -Z
    addPart(turret, cachedGeo('ext_ft_nozzle', () => new THREE.CylinderGeometry(0.24, 0.32, 2.05, 10)), vineMat, 0, 0.58, -1.32, Math.PI * 0.5, 0, 0);
    addPart(turret, cachedGeo('ext_ft_bell', () => new THREE.CylinderGeometry(0.46, 0.28, 0.42, 12)), mistGlowMat, 0, 0.58, -2.35, Math.PI * 0.5, 0, 0);
    root.add(turret);
    root.userData.turret = turret;
    root.userData.isSentryTurret = true;
    return root;
  }

  // =========================================================================
  // 10. GIANT GLOWING DANDELION ROCKET SILO (`rocket_silo`, 9x9 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'rocket_silo') {
    const soilMat = cachedMat('ext_silo_soil', { color: 0x5c3d22, roughness: 0.92 });
    const mossMat = cachedMat('ext_silo_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const leafMat = cachedMat('ext_silo_leaf', { color: 0x4ade80, roughness: 0.66 });
    const barkMat = cachedMat('ext_silo_bark', { color: 0x78350f, roughness: 0.84 });
    const stoneMat = cachedMat('ext_silo_stone', { color: 0x9c9286, roughness: 0.86 });
    const stalkMat = cachedMat('ext_silo_stalk', { color: 0x86efac, roughness: 0.56 });
    const seedCoreMat = cachedMat('ext_silo_core', {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.35,
      roughness: 0.26,
    });
    const puffGlowMat = cachedMat('ext_silo_puff', {
      color: 0xffffff,
      emissive: 0xfef9c3,
      emissiveIntensity: 1.05,
      transparent: true,
      opacity: 0.88,
      roughness: 0.22,
    });
    const filamentMat = cachedMat('ext_silo_filament', {
      color: 0xfef9c3,
      emissive: 0xfde047,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });

    // Lush circular mossy earth berm & stone ring cradle (9x9 = 22.5m x 22.5m, ZERO flat slab!)
    addPart(root, cachedGeo('ext_silo_ring_earth', () => new THREE.TorusGeometry(8.6, 1.95, 10, 24)), soilMat, 0, 0.96, 0, Math.PI * 0.5, 0, 0, 1, 1, 0.48);
    addPart(root, cachedGeo('ext_silo_ring_moss', () => new THREE.TorusGeometry(8.4, 1.55, 10, 24)), mossMat, 0, 1.55, 0, Math.PI * 0.5, 0, 0, 1, 1, 0.55);
    // Warm glowing fertile seed-pit floor inside the mossy ring
    addPart(root, cachedGeo('ext_silo_pit', () => new THREE.CylinderGeometry(6.8, 7.2, 0.28, 20)), soilMat, 0, 0.14, 0);

    // 8 curved emerald calyx petals + 8 gnarled tree-root buttresses + meadow stones radiating outward
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Gnarled root buttress anchored cleanly onto bare grass around outer rim (offset between petals)
      const rootA = a + Math.PI / 8;
      const cosR = Math.cos(rootA);
      const sinR = Math.sin(rootA);
      addPart(
        root,
        cachedGeo('ext_silo_root_but', () => new THREE.CylinderGeometry(0.46, 0.82, 2.35, 8)),
        barkMat,
        cosR * 9.85,
        1.52,
        sinR * 9.85,
        sinR * 0.42,
        0,
        -cosR * 0.42
      );
      // Curved sunlit emerald calyx petal hugging the launch basin
      addPart(
        root,
        cachedGeo('ext_silo_petal', () => new THREE.SphereGeometry(2.6, 10, 8)),
        leafMat,
        cosA * 8.1,
        2.98,
        sinA * 8.1,
        sinA * 0.36,
        -a,
        -cosA * 0.36,
        1.38,
        0.34,
        0.78
      );
      // Meadow cobble accent around outer perimeter (flat upright seating at y >= 0)
      addPart(
        root,
        cachedGeo('ext_silo_stone_g', () => new THREE.DodecahedronGeometry(0.95, 0)),
        stoneMat,
        cosA * 10.35,
        0.64,
        sinA * 10.35,
        0,
        a,
        0,
        1.15,
        0.65,
        1.0
      );
    }

    // 4 arched flowering timber trellis gantries framing the Giant Dandelion Rocket
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      addPart(root, cachedGeo('ext_silo_gantry_post', () => new THREE.CylinderGeometry(0.48, 0.68, 7.6, 8)), barkMat, cosA * 7.8, 4.2, sinA * 7.8);
      addPart(root, cachedGeo('ext_silo_gantry_arm', () => new THREE.CylinderGeometry(0.28, 0.36, 4.4, 8)), mossMat, cosA * 5.6, 7.2, sinA * 5.6, 0, -a, Math.PI * 0.5);
      addPart(root, cachedGeo('ext_silo_gantry_lantern', () => new THREE.SphereGeometry(0.56, 8, 7)), seedCoreMat, cosA * 3.8, 7.35, sinA * 3.8);
    }

    // Towering Luminous Glowing Dandelion Seedhead Rocket (`userData.siloRocketGroup` + `isRocketSilo`)
    const rocketGroup = new THREE.Group();
    // Tapered glowing emerald-cream dandelion rocket stem + 4 curved leaf stabilizer fins
    addPart(rocketGroup, cachedGeo('ext_silo_r_stalk', () => new THREE.CylinderGeometry(1.18, 1.85, 8.8, 14)), stalkMat, 0, 4.5, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      addPart(
        rocketGroup,
        cachedGeo('ext_silo_r_fin', () => new THREE.SphereGeometry(1.45, 9, 7)),
        leafMat,
        Math.cos(a) * 2.15,
        3.05,
        Math.sin(a) * 2.15,
        0,
        -a,
        0.38,
        1.25,
        1.65,
        0.34
      );
    }
    // Radiant golden central dandelion seed receptacle
    const core = addPart(rocketGroup, cachedGeo('ext_silo_r_core', () => new THREE.SphereGeometry(2.15, 14, 12)), seedCoreMat, 0, 9.8, 0);
    core.castShadow = false;
    // Giant luminous glowing dandelion puffball crown halo
    const puffHalo = addPart(rocketGroup, cachedGeo('ext_silo_r_halo', () => new THREE.IcosahedronGeometry(4.15, 2)), puffGlowMat, 0, 10.6, 0);
    puffHalo.castShadow = false;
    // 14 radiating delicate pappus seed-parachute filaments & stems bursting around the dandelion crown!
    const stemGeo = cachedGeo('ext_silo_r_stem', () => new THREE.CylinderGeometry(0.05, 0.08, 2.55, 5));
    const upVec = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();
    for (let i = 0; i < 14; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 14);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const dx = Math.sin(phi) * Math.cos(theta);
      const dy = Math.cos(phi);
      const dz = Math.sin(phi) * Math.sin(theta);
      const tipX = dx * 4.45;
      const tipY = 10.6 + dy * 4.45;
      const tipZ = dz * 4.45;
      const stem = addPart(rocketGroup, stemGeo, filamentMat, dx * 3.1, 10.6 + dy * 3.1, dz * 3.1);
      dirVec.set(dx, dy, dz).normalize();
      stem.quaternion.setFromUnitVectors(upVec, dirVec);
      stem.castShadow = false;
      const tuft = addPart(rocketGroup, cachedGeo('ext_silo_r_tuft', () => new THREE.SphereGeometry(0.68, 7, 6)), filamentMat, tipX, tipY, tipZ);
      tuft.castShadow = false;
    }

    root.add(rocketGroup);
    root.userData.isRocketSilo = true;
    root.userData.siloRocketGroup = rocketGroup;
    return root;
  }

  return null;
}
