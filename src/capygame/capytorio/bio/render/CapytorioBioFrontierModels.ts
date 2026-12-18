/**
 * Space Age Planetary & Orbital procedural 3D model builders for Capytorio's
 * Living Bio-World theme pack (Wave 4 / PR 2 — completing 112 / 112 = 100% coverage).
 *
 * Routed to its own lazy chunk (`feature-capytorio-bio-frontier-models`) so every
 * non-vendor chunk stays well under the 500 KB budget.
 *
 * All 17 variants in this module are authored directly in exact native world meters
 * (`resolveMachineVisualScale` returns `[1, 1, 1]`, 1 tile = 2.5 m), seated directly
 * at `y = 0` with zero flat mechanical base slabs, cached procedural BufferGeometries,
 * and zero per-frame allocations.
 */

import * as THREE from 'three';
import { applyBioMaterialMicroBump } from './CapytorioProceduralPbrTextures';

const frtBioGeoCache = new Map<string, THREE.BufferGeometry>();
const frtBioMatCache = new Map<string, THREE.MeshStandardMaterial>();

function cachedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = frtBioGeoCache.get(key);
  if (!g) {
    g = factory();
    frtBioGeoCache.set(key, g);
  }
  return g;
}

function cachedMat(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  let m = frtBioMatCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(applyBioMaterialMicroBump(key, params));
    frtBioMatCache.set(key, m);
  }
  return m;
}

export function disposeBioFrontierModelCaches(): void {
  for (const geo of frtBioGeoCache.values()) geo.dispose();
  frtBioGeoCache.clear();
  for (const mat of frtBioMatCache.values()) mat.dispose();
  frtBioMatCache.clear();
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
 * The 17 Space Age Planet & Orbital building models built by this module
 * (paired with 10 Bio Rail/Vehicle skins in `CapytorioRailBioModels.ts` = 27 PR 2 variants).
 */
export const CAPYTORIO_BIO_FRONTIER_MODEL_VARIANTS = new Set<string>([
  // Space Age Planets (10)
  'foundry',
  'recycler',
  'electromagnetic_plant',
  'lightning_rod',
  'lightning_collector',
  'biochamber',
  'agricultural_tower',
  'biolab',
  'captive_sausage_dog_kennel',
  'cryogenic_plant',
  // Orbital & Interplanetary Logistics (7)
  'cargo_landing_pad',
  'cargo_bay',
  'landing_pad_unloading_bay',
  'space_platform_hub',
  'asteroid_collector',
  'crusher',
  'thruster',
]);

export function isCapytorioBioFrontierModelVariant(variantItemId: string | undefined): boolean {
  return typeof variantItemId === 'string' && CAPYTORIO_BIO_FRONTIER_MODEL_VARIANTS.has(variantItemId);
}

export function createBioFrontierMachineModel(variantItemId: string): THREE.Group | null {
  if (!isCapytorioBioFrontierModelVariant(variantItemId)) return null;
  const root = new THREE.Group();

  // =========================================================================
  // 1. MAGMA-TORTOISE BASALT FORGE (`foundry`, Lava 5x5 = 12.5m x 12.5m)
  // =========================================================================
  if (variantItemId === 'foundry') {
    const obsidianMat = cachedMat('frt_fnd_obs', { color: 0x4a4340, roughness: 0.76 });
    const basaltMat = cachedMat('frt_fnd_basalt', { color: 0x57534e, roughness: 0.84 });
    const magmaMat = cachedMat('frt_fnd_magma', {
      color: 0xfde047,
      emissive: 0xf97316,
      emissiveIntensity: 1.65,
      roughness: 0.22,
    });
    const emberShellMat = cachedMat('frt_fnd_ember', {
      color: 0x9a3412,
      emissive: 0xc2410c,
      emissiveIntensity: 0.58,
      roughness: 0.62,
    });
    const copperMat = cachedMat('frt_fnd_copper', { color: 0xd97706, roughness: 0.38, metalness: 0.48 });

    // 4 Sturdy basalt tortoise legs anchored cleanly at y = 0 (zero flat slab!)
    for (const [lx, lz] of [
      [-3.95, -3.55],
      [3.95, -3.55],
      [-3.95, 3.55],
      [3.95, 3.55],
    ]) {
      addPart(root, cachedGeo('frt_fnd_leg', () => new THREE.CylinderGeometry(0.95, 1.25, 1.55, 8)), basaltMat, lx, 0.78, lz);
    }
    // Warm volcanic basalt tortoise-shell kiln dome (lightened so silhouette pops against Lava World ash!)
    addPart(root, cachedGeo('frt_fnd_shell', () => new THREE.SphereGeometry(5.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)), obsidianMat, 0, 0.52, 0, 0, 0, 0, 1.05, 0.88, 1.08);
    // Glowing molten lava vein ring + radial magma channels tracing the tortoise shell scutes
    const veinRing = addPart(root, cachedGeo('frt_fnd_vein_ring', () => new THREE.TorusGeometry(4.48, 0.18, 7, 22)), magmaMat, 0, 2.38, 0, Math.PI * 0.5, 0, 0, 1.04, 1.06, 1.0);
    veinRing.castShadow = false;
    // Glowing mosaic ember scute ribs + magma fissures around the tortoise shell
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('frt_fnd_scute', () => new THREE.DodecahedronGeometry(1.55, 0)), emberShellMat, Math.cos(a) * 3.85, 2.72, Math.sin(a) * 3.85, 0, a, 0, 1.15, 0.48, 1.0);
      const fissure = addPart(root, cachedGeo('frt_fnd_fissure', () => new THREE.BoxGeometry(2.65, 0.14, 0.18)), magmaMat, Math.cos(a + Math.PI / 6) * 2.95, 3.65, Math.sin(a + Math.PI / 6) * 2.95, 0, -(a + Math.PI / 6), -0.58);
      fissure.castShadow = false;
    }
    // Tortoise snout furnace kiln opening at front (-Z) pouring glowing golden magma into a stone crucible!
    addPart(root, cachedGeo('frt_fnd_head', () => new THREE.SphereGeometry(1.55, 10, 8)), basaltMat, 0, 1.65, -4.95, 0, 0, 0, 0.95, 0.78, 1.25);
    const stream = addPart(root, cachedGeo('frt_fnd_pour', () => new THREE.CylinderGeometry(0.45, 0.62, 1.45, 10)), magmaMat, 0, 0.85, -5.25);
    stream.castShadow = false;
    const pool = addPart(root, cachedGeo('frt_fnd_pool', () => new THREE.CylinderGeometry(1.85, 2.15, 0.32, 12)), magmaMat, 0, 0.16, -4.95);
    pool.castShadow = false;
    // Glowing open volcanic crown caldera
    const caldera = addPart(root, cachedGeo('frt_fnd_cald', () => new THREE.CylinderGeometry(1.95, 2.25, 0.42, 14)), magmaMat, 0, 4.78, 0);
    caldera.castShadow = false;

    // Rotating copper-vine casting ladle boom sweeping over the caldera (`spinPart`) + statusLamp
    const spinner = new THREE.Group();
    spinner.position.set(0, 5.25, 0);
    // Central copper pivot collar + cantilevered pouring boom + rear basalt counterweight
    addPart(spinner, cachedGeo('frt_fnd_hub', () => new THREE.CylinderGeometry(0.58, 0.72, 0.75, 10)), copperMat, 0, 0, 0);
    addPart(spinner, cachedGeo('frt_fnd_boom', () => new THREE.BoxGeometry(4.15, 0.28, 0.38)), copperMat, 0.45, 0.22, 0);
    addPart(spinner, cachedGeo('frt_fnd_counter', () => new THREE.BoxGeometry(0.95, 0.68, 0.78)), basaltMat, -1.65, 0.18, 0);
    // Hanging molten-metal pouring ladle bucket at tip of boom
    addPart(spinner, cachedGeo('frt_fnd_ladle_pot', () => new THREE.CylinderGeometry(0.68, 0.48, 0.85, 10)), copperMat, 2.35, -0.22, 0);
    const ladleGlow = addPart(spinner, cachedGeo('frt_fnd_ladle_magma', () => new THREE.CylinderGeometry(0.56, 0.56, 0.16, 10)), magmaMat, 2.35, 0.22, 0);
    ladleGlow.castShadow = false;
    root.add(spinner);

    const statusLamp = addPart(root, cachedGeo('frt_fnd_lamp', () => new THREE.SphereGeometry(0.42, 8, 6)), magmaMat, 0, 5.88, 0);
    statusLamp.castShadow = false;
    root.userData.spinPart = spinner;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 2. TERMITE / BEETLE JAW SCRAP MILL (`recycler`, Zappy `furnace`, 2x4 = 5.0m x 10.0m)
  // =========================================================================
  if (variantItemId === 'recycler') {
    const chitinMat = cachedMat('frt_rec_chitin', { color: 0x6d28d9, roughness: 0.46, metalness: 0.22 });
    const timberMat = cachedMat('frt_rec_timber', { color: 0x78350f, roughness: 0.82 });
    const jawMat = cachedMat('frt_rec_jaw', { color: 0xe2e8f0, roughness: 0.42 });
    const mossMat = cachedMat('frt_rec_moss', { color: 0x3f8c3a, roughness: 0.84 });
    const glowMat = cachedMat('frt_rec_glow', {
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.95,
      roughness: 0.3,
    });

    // Timber sled runners & mossy feet seated cleanly at y = 0 (2x4 = 5.0m x 10.0m)
    for (const sx of [-1.72, 1.72]) {
      addPart(root, cachedGeo('frt_rec_rail', () => new THREE.CylinderGeometry(0.24, 0.3, 8.8, 8)), timberMat, sx, 0.28, 0, Math.PI * 0.5, 0, 0);
      for (const sz of [-3.2, 0, 3.2]) {
        addPart(root, cachedGeo('frt_rec_moss', () => new THREE.SphereGeometry(0.45, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5)), mossMat, sx * 1.12, 0.02, sz, 0, 0, 0, 1.0, 0.65, 1.25);
      }
    }
    // Arched vibrant violet beetle-carapace body shell cradling the scrap crusher
    addPart(root, cachedGeo('frt_rec_carapace', () => new THREE.SphereGeometry(2.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54)), chitinMat, 0, 0.38, 0.45, 0, 0, 0, 1.0, 0.96, 1.95);
    // Rear timber intake hopper (+Z) & front wooden output sorting chute (-Z)
    addPart(root, cachedGeo('frt_rec_hopper', () => new THREE.CylinderGeometry(1.45, 1.05, 1.15, 8)), timberMat, 0, 1.68, 2.55);
    addPart(root, cachedGeo('frt_rec_chute', () => new THREE.BoxGeometry(2.05, 0.82, 2.25)), timberMat, 0, 0.72, -3.25);
    // Twin curved chitin beetle mandibles lined with serrated inner crushing teeth
    const toothGeo = cachedGeo('frt_rec_tooth', () => new THREE.ConeGeometry(0.16, 0.44, 5));
    for (const sx of [-1.15, 1.15]) {
      addPart(root, cachedGeo('frt_rec_jaw_g', () => new THREE.ConeGeometry(0.42, 2.05, 7)), jawMat, sx, 1.42, -1.65, -Math.PI * 0.48, 0, sx > 0 ? 0.34 : -0.34);
      for (let ti = 0; ti < 3; ti++) {
        addPart(root, toothGeo, jawMat, sx * 0.72, 1.42, -1.15 - ti * 0.45, 0, 0, sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      }
    }
    // Active glowing scrap-munching toothed roller (`hearthMesh` + `spinPart` animated in furnace branch!)
    const crusherRoller = new THREE.Group();
    crusherRoller.position.set(0, 1.38, -0.45);
    const hearth = addPart(crusherRoller, cachedGeo('frt_rec_hearth', () => new THREE.CylinderGeometry(0.78, 0.78, 2.25, 10)), glowMat, 0, 0, 0, 0, 0, Math.PI * 0.5);
    hearth.castShadow = false;
    const cleatGeo = cachedGeo('frt_rec_cleat', () => new THREE.BoxGeometry(2.15, 0.22, 0.22));
    for (let ci = 0; ci < 4; ci++) {
      const ca = (ci * Math.PI) / 2;
      addPart(crusherRoller, cleatGeo, jawMat, 0, Math.cos(ca) * 0.82, Math.sin(ca) * 0.82, ca, 0, 0);
    }
    root.add(crusherRoller);
    root.userData.hearthMesh = hearth;
    root.userData.spinPart = crusherRoller;
    return root;
  }

  // =========================================================================
  // 3. STORM-LOTUS MAGNETIC COIL GROVE (`electromagnetic_plant`, Zappy 4x4 = 10.0m x 10.0m)
  // =========================================================================
  if (variantItemId === 'electromagnetic_plant') {
    const basaltMat = cachedMat('frt_em_basalt', { color: 0x312e81, roughness: 0.72 });
    const copperVineMat = cachedMat('frt_em_copper', { color: 0xd97706, roughness: 0.34, metalness: 0.58 });
    const petalMat = cachedMat('frt_em_petal', {
      color: 0xc026d3,
      emissive: 0x86198f,
      emissiveIntensity: 0.65,
      roughness: 0.34,
    });
    const fulguriteMat = cachedMat('frt_em_crystal', {
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.55,
      roughness: 0.14,
    });

    // Grounded 6-petal fulgurite-basalt storm lotus cradle at y = 0 (4x4 = 10.0m x 10.0m)
    addPart(root, cachedGeo('frt_em_base', () => new THREE.CylinderGeometry(3.25, 3.85, 0.92, 12)), basaltMat, 0, 0.46, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('frt_em_petal_g', () => new THREE.SphereGeometry(1.68, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), petalMat, Math.cos(a) * 3.45, 0.25, Math.sin(a) * 3.45, 0, -a, 0, 1.25, 0.72, 0.85);
      // Coiled copper-vine pillar rising around perimeter
      addPart(root, cachedGeo('frt_em_post', () => new THREE.CylinderGeometry(0.24, 0.36, 3.4, 8)), copperVineMat, Math.cos(a) * 2.85, 1.95, Math.sin(a) * 2.85);
    }
    // Floating luminous fulgurite crystal spire in center
    const spire = addPart(root, cachedGeo('frt_em_spire', () => new THREE.OctahedronGeometry(1.42, 1)), fulguriteMat, 0, 2.85, 0, 0, 0, 0, 0.88, 1.55, 0.88);
    spire.castShadow = false;

    // Orbiting tilted copper-vine magnetic coil rings (`spinPart`) + statusLamp
    const coils = new THREE.Group();
    coils.position.set(0, 2.85, 0);
    addPart(coils, cachedGeo('frt_em_ring_a', () => new THREE.TorusGeometry(2.55, 0.18, 8, 22)), copperVineMat, 0, 0, 0, 0.45, 0, 0);
    addPart(coils, cachedGeo('frt_em_ring_b', () => new THREE.TorusGeometry(2.15, 0.14, 8, 20)), fulguriteMat, 0, 0, 0, -0.55, 0.4, 0);
    root.add(coils);

    const statusLamp = addPart(root, cachedGeo('frt_em_lamp', () => new THREE.SphereGeometry(0.36, 8, 6)), fulguriteMat, 0, 5.25, 0);
    statusLamp.castShadow = false;
    root.userData.spinPart = coils;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 4. COPPER-TIPPED STORM-REED CACTUS (`lightning_rod`, Zappy 1x1 = 2.5m x 2.5m)
  // =========================================================================
  if (variantItemId === 'lightning_rod') {
    const reedMat = cachedMat('frt_lr_reed', { color: 0x166534, roughness: 0.72 });
    const stoneMat = cachedMat('frt_lr_stone', { color: 0x57534e, roughness: 0.88 });
    const copperMat = cachedMat('frt_lr_copper', { color: 0xd97706, roughness: 0.34, metalness: 0.56 });
    const sparkMat = cachedMat('frt_lr_spark', {
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.55,
      roughness: 0.14,
    });

    // Grounded cobble ring + slender fluted storm-reed cactus (y = 0)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      addPart(root, cachedGeo('frt_lr_rock', () => new THREE.DodecahedronGeometry(0.32, 0)), stoneMat, Math.cos(a) * 0.56, 0.18, Math.sin(a) * 0.56, 0, a, 0, 1.15, 0.62, 1.0);
    }
    addPart(root, cachedGeo('frt_lr_stalk', () => new THREE.CylinderGeometry(0.24, 0.38, 3.65, 8)), reedMat, 0, 1.82, 0);
    // Cute cactus side arms
    addPart(root, cachedGeo('frt_lr_arm', () => new THREE.CylinderGeometry(0.14, 0.18, 0.85, 7)), reedMat, 0.44, 2.05, 0, 0, 0, -0.55);
    addPart(root, cachedGeo('frt_lr_arm_l', () => new THREE.CylinderGeometry(0.14, 0.18, 0.72, 7)), reedMat, -0.42, 1.55, 0, 0, 0, 0.58);
    // Coiled copper lightning needle tip + glowing spark dewdrop
    addPart(root, cachedGeo('frt_lr_coil', () => new THREE.TorusGeometry(0.32, 0.08, 6, 12)), copperMat, 0, 3.55, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('frt_lr_tip', () => new THREE.ConeGeometry(0.14, 0.95, 8)), copperMat, 0, 4.12, 0);
    const spark = addPart(root, cachedGeo('frt_lr_orb', () => new THREE.OctahedronGeometry(0.24, 1)), sparkMat, 0, 4.68, 0);
    spark.castShadow = false;
    return root;
  }

  // =========================================================================
  // 5. BIOLUMINESCENT STORM-UMBRELLA TREE (`lightning_collector`, Zappy 2x2 = 5.0m x 5.0m)
  // =========================================================================
  if (variantItemId === 'lightning_collector') {
    const barkMat = cachedMat('frt_lc_bark', { color: 0x3b2f4d, roughness: 0.82 });
    const canopyMat = cachedMat('frt_lc_canopy', {
      color: 0x7c3aed,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.45,
      roughness: 0.46,
    });
    const copperMat = cachedMat('frt_lc_copper', { color: 0xd97706, roughness: 0.36, metalness: 0.54 });
    const capGlowMat = cachedMat('frt_lc_glow', {
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.45,
      roughness: 0.18,
    });

    // Grounded glowing root capacitors + gnarled dark umbrella trunk (2x2 = 5.0m x 5.0m)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('frt_lc_root', () => new THREE.SphereGeometry(0.58, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5)), barkMat, Math.cos(a) * 1.42, 0.02, Math.sin(a) * 1.42, 0, -a, 0, 1.45, 0.72, 0.85);
      const cap = addPart(root, cachedGeo('frt_lc_rcap', () => new THREE.OctahedronGeometry(0.3, 0)), capGlowMat, Math.cos(a) * 1.75, 0.34, Math.sin(a) * 1.75);
      cap.castShadow = false;
    }
    addPart(root, cachedGeo('frt_lc_trunk', () => new THREE.CylinderGeometry(0.46, 0.78, 3.85, 10)), barkMat, 0, 1.92, 0);
    // Wide storm-umbrella canopy dome woven with copper lightning ribs
    addPart(root, cachedGeo('frt_lc_dome', () => new THREE.SphereGeometry(2.35, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.46)), canopyMat, 0, 3.35, 0, 0, 0, 0, 1.05, 0.65, 1.05);
    addPart(root, cachedGeo('frt_lc_rim', () => new THREE.TorusGeometry(2.32, 0.14, 7, 20)), copperMat, 0, 3.48, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('frt_lc_spire', () => new THREE.ConeGeometry(0.24, 1.45, 8)), copperMat, 0, 5.25, 0);
    const orb = addPart(root, cachedGeo('frt_lc_orb', () => new THREE.OctahedronGeometry(0.42, 1)), capGlowMat, 0, 6.05, 0);
    orb.castShadow = false;
    return root;
  }

  // =========================================================================
  // 6. LUMINOUS PITCHER-POD FERMENTER (`biochamber`, Swamp 3x3 = 7.5m x 7.5m)
  // =========================================================================
  if (variantItemId === 'biochamber') {
    const vineMat = cachedMat('frt_bc_vine', { color: 0x3f6212, roughness: 0.78 });
    const stoneMat = cachedMat('frt_bc_stone', { color: 0x57534e, roughness: 0.88 });
    const podMat = cachedMat('frt_bc_pod', {
      color: 0x84cc16,
      emissive: 0x4d7c0f,
      emissiveIntensity: 0.78,
      transparent: true,
      opacity: 0.84,
      roughness: 0.22,
    });
    const nutrientMat = cachedMat('frt_bc_nutr', {
      color: 0xfef08a,
      emissive: 0xeab308,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });

    // Grounded mossy stone tripod & vine root ribs (3x3 = 7.5m x 7.5m)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('frt_bc_stone_g', () => new THREE.DodecahedronGeometry(0.58, 0)), stoneMat, Math.cos(a) * 2.55, 0.34, Math.sin(a) * 2.55, 0, a, 0, 1.15, 0.65, 1.0);
      addPart(root, cachedGeo('frt_bc_rib', () => new THREE.TorusGeometry(2.15, 0.16, 7, 14, Math.PI * 0.75)), vineMat, 0, 1.85, 0, 0, a, 0.35);
    }
    // Translucent emerald-gold organic incubator pod
    const pod = addPart(root, cachedGeo('frt_bc_pod_g', () => new THREE.SphereGeometry(2.15, 14, 10)), podMat, 0, 2.25, 0, 0, 0, 0, 1.02, 1.06, 1.02);
    pod.castShadow = false;
    addPart(root, cachedGeo('frt_bc_crown', () => new THREE.TorusGeometry(1.18, 0.22, 7, 16)), vineMat, 0, 4.18, 0, Math.PI * 0.5, 0, 0);

    // Spinning golden nutrient fermenter vortex (`spinPart`) + statusLamp
    const vortex = new THREE.Group();
    vortex.position.set(0, 2.25, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const orb = addPart(vortex, cachedGeo('frt_bc_vorb', () => new THREE.SphereGeometry(0.48, 9, 7)), nutrientMat, Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
      orb.castShadow = false;
    }
    root.add(vortex);

    const statusLamp = addPart(root, cachedGeo('frt_bc_lamp', () => new THREE.SphereGeometry(0.36, 8, 6)), nutrientMat, 0, 4.55, 0);
    statusLamp.castShadow = false;
    root.userData.spinPart = vortex;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 7. SWIVELING VINE-ARM ORCHARD CRANE (`agricultural_tower`, Swamp 3x3 = 7.5m x 7.5m)
  // =========================================================================
  if (variantItemId === 'agricultural_tower') {
    const trunkMat = cachedMat('frt_ag_trunk', { color: 0x6b4423, roughness: 0.86 });
    const mossMat = cachedMat('frt_ag_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const leafMat = cachedMat('frt_ag_leaf', { color: 0x65a30d, roughness: 0.62 });
    const fruitMat = cachedMat('frt_ag_fruit', {
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      roughness: 0.36,
    });

    // Hollow timber tree trunk grounded on mossy roots (3x3 = 7.5m x 7.5m)
    addPart(root, cachedGeo('frt_ag_trunk_g', () => new THREE.CylinderGeometry(1.12, 1.72, 3.45, 10)), trunkMat, 0, 1.72, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      addPart(root, cachedGeo('frt_ag_moss_g', () => new THREE.SphereGeometry(0.75, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5)), mossMat, Math.cos(a) * 2.15, 0.02, Math.sin(a) * 2.15, 0, -a, 0, 1.25, 0.68, 1.0);
    }
    // Lush orchard leaf collar around the upper trunk
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('frt_ag_collar', () => new THREE.SphereGeometry(0.92, 8, 6)), leafMat, Math.cos(a) * 1.45, 3.25, Math.sin(a) * 1.45, 0, -a, 0, 1.15, 0.45, 0.85);
    }

    // Swiveling articulated leafy vine harvester crane arm (`spinPart` + `isRadarDish` gentle sweep)
    // Connected joints: hub (0, 0.42, 0) -> boom -> elbow (0, 2.27, -2.91) -> forearm -> claw (0, 0.85, -4.15)
    const crane = new THREE.Group();
    crane.position.set(0, 3.55, 0);
    addPart(crane, cachedGeo('frt_ag_hub', () => new THREE.CylinderGeometry(0.68, 0.82, 0.65, 10)), trunkMat, 0, 0.32, 0);
    addPart(crane, cachedGeo('frt_ag_boom', () => new THREE.CylinderGeometry(0.22, 0.3, 3.45, 8)), trunkMat, 0, 1.34, -1.46, -Math.PI * 0.32, 0, 0);
    addPart(crane, cachedGeo('frt_ag_elbow', () => new THREE.SphereGeometry(0.32, 8, 6)), mossMat, 0, 2.27, -2.91);
    addPart(crane, cachedGeo('frt_ag_fore', () => new THREE.CylinderGeometry(0.16, 0.22, 1.92, 8)), mossMat, 0, 1.56, -3.53, -Math.PI * 0.77, 0, 0);
    addPart(crane, cachedGeo('frt_ag_claw', () => new THREE.SphereGeometry(0.45, 8, 6)), leafMat, 0, 0.85, -4.15, 0, 0, 0, 1.25, 0.55, 1.25);
    const lantern = addPart(crane, cachedGeo('frt_ag_fruit_g', () => new THREE.SphereGeometry(0.32, 8, 6)), fruitMat, 0, 0.48, -4.15);
    lantern.castShadow = false;
    root.add(crane);
    root.userData.spinPart = crane;
    root.userData.isRadarDish = true;
    return root;
  }

  // =========================================================================
  // 8. GRAND LIVING CANOPY CONSERVATORY DOME (`biolab`, Swamp `lab`, 5x5 = 12.5m x 12.5m)
  // =========================================================================
  if (variantItemId === 'biolab') {
    const oakMat = cachedMat('frt_bl_oak', { color: 0x5c3a1e, roughness: 0.82 });
    const stoneMat = cachedMat('frt_bl_stone', { color: 0x78716c, roughness: 0.86 });
    const mossMat = cachedMat('frt_bl_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const glassDomeMat = cachedMat('frt_bl_glass', {
      color: 0xa7f3d0,
      emissive: 0x10b981,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.42,
      roughness: 0.14,
    });
    const coreMat = cachedMat('frt_bl_core', {
      color: 0xd9f99d,
      emissive: 0x84cc16,
      emissiveIntensity: 1.5,
      roughness: 0.18,
    });
    const ringMat = cachedMat('frt_bl_ring', {
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.15,
      roughness: 0.24,
    });

    // Ring of mossy river boulders & curved ancient-oak conservatory ribs seated at y = 0
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      addPart(root, cachedGeo('frt_bl_stone_g', () => new THREE.DodecahedronGeometry(0.75, 0)), i % 2 === 0 ? stoneMat : mossMat, Math.cos(a) * 5.25, 0.42, Math.sin(a) * 5.25, 0, a, 0, 1.2, 0.65, 1.0);
    }
    // Scale oak arches vertically (sy = 1.18) to frame the exterior of the glass dome cleanly to y = 6.09m
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      addPart(root, cachedGeo('frt_bl_arch', () => new THREE.TorusGeometry(4.95, 0.24, 8, 22, Math.PI)), oakMat, 0, 0.25, 0, 0, a, 0, 1.0, 1.18, 1.0);
    }
    // Towering translucent crystal-veined greenhouse conservatory dome (apex y = 5.86m)
    const dome = addPart(root, cachedGeo('frt_bl_dome', () => new THREE.SphereGeometry(4.78, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), glassDomeMat, 0, 0.22, 0, 0, 0, 0, 1.0, 1.18, 1.0);
    dome.castShadow = false;
    addPart(root, cachedGeo('frt_bl_finial', () => new THREE.SphereGeometry(0.62, 9, 7)), oakMat, 0, 6.08, 0);

    // Floating botanical spore heart (`spinPart` + `labCoreMesh`) + dual gyro spore rings (`labRingA`, `labRingB`)
    // Centered at y = 2.75m (max gyro extent 2.75 + 2.36 = 5.11m < 5.86m dome apex at all angles!)
    const corePivot = new THREE.Group();
    corePivot.position.set(0, 1.18, 0);
    const coreCrystal = addPart(corePivot, cachedGeo('frt_bl_crys', () => new THREE.IcosahedronGeometry(1.12, 1)), coreMat, 0, 1.57, 0);
    coreCrystal.castShadow = false;
    root.add(corePivot);

    const ringA = addPart(root, cachedGeo('frt_bl_ra', () => new THREE.TorusGeometry(1.85, 0.12, 7, 22)), ringMat, 0, 2.75, 0);
    ringA.castShadow = false;
    const ringB = addPart(root, cachedGeo('frt_bl_rb', () => new THREE.TorusGeometry(2.25, 0.11, 7, 24)), coreMat, 0, 2.75, 0);
    ringB.castShadow = false;

    root.userData.spinPart = corePivot;
    root.userData.labCoreMesh = coreCrystal;
    root.userData.labRingA = ringA;
    root.userData.labRingB = ringB;
    return root;
  }

  // =========================================================================
  // 9. ROYAL MEADOW DOGHOUSE SANCTUARY (`captive_sausage_dog_kennel`, 5x5 = 12.5m x 12.5m)
  // =========================================================================
  if (variantItemId === 'captive_sausage_dog_kennel') {
    const timberMat = cachedMat('frt_dk_timber', { color: 0x92400e, roughness: 0.78 });
    const roofMossMat = cachedMat('frt_dk_roof', { color: 0x2f7d32, roughness: 0.8 });
    const stoneMat = cachedMat('frt_dk_stone', { color: 0x8c8275, roughness: 0.88 });
    const darkDoorMat = cachedMat('frt_dk_door', { color: 0x1e1b18, roughness: 0.92 });
    const bowlMat = cachedMat('frt_dk_bowl', { color: 0xea580c, roughness: 0.48 });
    const orangeMat = cachedMat('frt_dk_orange', { color: 0xf97316, roughness: 0.42 });
    const heartLanternMat = cachedMat('frt_dk_heart', {
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 1.4,
      roughness: 0.22,
    });
    const goldMat = cachedMat('frt_dk_gold', { color: 0xfacc15, roughness: 0.34, metalness: 0.42 });

    // Grounded cobble hearth apron & cozy grand timber A-frame doghouse lodge (5x5 = 12.5m x 12.5m)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      addPart(root, cachedGeo('frt_dk_stone_g', () => new THREE.DodecahedronGeometry(0.72, 0)), stoneMat, Math.cos(a) * 4.85, 0.38, Math.sin(a) * 4.65, 0, a, 0, 1.2, 0.62, 1.0);
    }
    // Cozy timber cabin walls + enclosed triangular A-frame gable end-walls (closes hollow attic holes!)
    addPart(root, cachedGeo('frt_dk_walls', () => new THREE.BoxGeometry(7.2, 3.2, 7.6)), timberMat, 0, 1.6, 0.4);
    const gableGeo = cachedGeo('frt_dk_gable', () => {
      const shape = new THREE.Shape();
      shape.moveTo(-3.55, 0);
      shape.lineTo(3.55, 0);
      shape.lineTo(0, 2.55);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: false });
      geo.translate(0, 0, -0.18);
      return geo;
    });
    addPart(root, gableGeo, timberMat, 0, 3.16, -3.22);
    addPart(root, gableGeo, timberMat, 0, 3.16, 4.02);
    // Moss-shingled pitched A-frame gable roof
    addPart(root, cachedGeo('frt_dk_roof_l', () => new THREE.BoxGeometry(5.35, 0.46, 8.85)), roofMossMat, -2.15, 4.35, 0.4, 0, 0, 0.62);
    addPart(root, cachedGeo('frt_dk_roof_r', () => new THREE.BoxGeometry(5.35, 0.46, 8.85)), roofMossMat, 2.15, 4.35, 0.4, 0, 0, -0.62);
    addPart(root, cachedGeo('frt_dk_ridge', () => new THREE.CylinderGeometry(0.32, 0.32, 9.1, 8)), timberMat, 0, 5.82, 0.4, Math.PI * 0.5, 0, 0);
    // Warm arched doghouse entryway on front (-Z) + peeking cozy Sausage Dog!
    addPart(root, cachedGeo('frt_dk_arch', () => new THREE.CylinderGeometry(1.45, 1.45, 0.45, 12)), darkDoorMat, 0, 1.35, -3.35, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('frt_dk_door_b', () => new THREE.BoxGeometry(2.9, 1.35, 0.45)), darkDoorMat, 0, 0.68, -3.35);
    const dogCoatMat = cachedMat('frt_dk_dog_coat', { color: 0xc27834, roughness: 0.72 });
    const dogEarMat = cachedMat('frt_dk_dog_ear', { color: 0x6b3a17, roughness: 0.78 });
    addPart(root, cachedGeo('frt_dk_dog_head', () => new THREE.SphereGeometry(0.68, 10, 8)), dogCoatMat, 0, 1.18, -3.55, 0, 0, 0, 0.96, 0.9, 1.1);
    addPart(root, cachedGeo('frt_dk_dog_snout', () => new THREE.SphereGeometry(0.36, 8, 6)), dogCoatMat, 0, 1.02, -4.18, 0, 0, 0, 0.92, 0.72, 1.25);
    addPart(root, cachedGeo('frt_dk_dog_nose', () => new THREE.SphereGeometry(0.14, 7, 6)), darkDoorMat, 0, 1.08, -4.58);
    const dogEarGeo = cachedGeo('frt_dk_dog_ear_g', () => new THREE.SphereGeometry(0.28, 7, 6));
    addPart(root, dogEarGeo, dogEarMat, -0.62, 0.96, -3.52, 0.1, 0, 0.25, 0.5, 1.45, 0.75);
    addPart(root, dogEarGeo, dogEarMat, 0.62, 0.96, -3.52, 0.1, 0, -0.25, 0.5, 1.45, 0.75);
    const dogPawGeo = cachedGeo('frt_dk_dog_paw', () => new THREE.SphereGeometry(0.24, 7, 6));
    addPart(root, dogPawGeo, dogCoatMat, -0.45, 0.22, -3.88, 0, 0, 0, 0.95, 0.62, 1.25);
    addPart(root, dogPawGeo, dogCoatMat, 0.45, 0.22, -3.88, 0, 0, 0, 0.95, 0.62, 1.25);
    // Glowing heart-lantern hanging under the front eave!
    const heart = addPart(root, cachedGeo('frt_dk_lantern', () => new THREE.SphereGeometry(0.55, 10, 8)), heartLanternMat, 0, 3.65, -3.95, 0, 0, 0, 1.05, 1.15, 0.72);
    heart.castShadow = false;
    // Giant orange-treat feeding bowl beside the front door
    addPart(root, cachedGeo('frt_dk_bowl_g', () => new THREE.CylinderGeometry(1.15, 1.35, 0.58, 12)), bowlMat, 2.45, 0.29, -4.45);
    for (const [ox, oz] of [[2.15, -4.35], [2.75, -4.4], [2.45, -4.72]]) {
      addPart(root, cachedGeo('frt_dk_fruit', () => new THREE.SphereGeometry(0.36, 8, 6)), orangeMat, ox, 0.68, oz);
    }
    // Animated golden roof bone weathervane (sways gently in the breeze via spinPart + spinSway!)
    addPart(root, cachedGeo('frt_dk_vane_p', () => new THREE.CylinderGeometry(0.1, 0.12, 1.35, 7)), goldMat, 0, 6.45, 0.4);
    const vanePivot = new THREE.Group();
    vanePivot.position.set(0, 6.95, 0.4);
    addPart(vanePivot, cachedGeo('frt_dk_vane_b', () => new THREE.BoxGeometry(1.75, 0.24, 0.24)), goldMat, 0, 0, 0);
    const knobGeo = cachedGeo('frt_dk_vane_knob', () => new THREE.SphereGeometry(0.2, 7, 6));
    for (const kx of [-0.88, 0.88]) {
      addPart(vanePivot, knobGeo, goldMat, kx, 0.13, 0);
      addPart(vanePivot, knobGeo, goldMat, kx, -0.13, 0);
    }
    root.add(vanePivot);
    root.userData.spinPart = vanePivot;
    root.userData.spinSway = true;
    return root;
  }

  // =========================================================================
  // 10. FROST-IGLOO ICE-CRYSTAL ALEMBIC (`cryogenic_plant`, Penguin 5x5 = 12.5m x 12.5m)
  // =========================================================================
  if (variantItemId === 'cryogenic_plant') {
    const slateMat = cachedMat('frt_cryo_slate', { color: 0x334155, roughness: 0.84 });
    const doorwayMat = cachedMat('frt_cryo_door', { color: 0x0f172a, roughness: 0.92 });
    const iceMat = cachedMat('frt_cryo_ice', {
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.82,
      roughness: 0.16,
    });
    const pineMat = cachedMat('frt_cryo_pine', { color: 0x1e5a42, roughness: 0.78 });
    const cryoCoreMat = cachedMat('frt_cryo_core', {
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.5,
      roughness: 0.14,
    });

    // Grounded frost-slate boulders & pine-bough cooling wreath (5x5 = 12.5m x 12.5m)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      addPart(root, cachedGeo('frt_cryo_rock', () => new THREE.DodecahedronGeometry(0.75, 0)), slateMat, Math.cos(a) * 5.05, 0.42, Math.sin(a) * 5.05, 0, a, 0, 1.2, 0.65, 1.0);
    }
    // Sculpted translucent glacial-ice igloo dome + entrance frost tunnel (-Z) with dark recessed igloo doorway
    const igloo = addPart(root, cachedGeo('frt_cryo_dome', () => new THREE.SphereGeometry(4.25, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), iceMat, 0, 0.18, 0, 0, 0, 0, 1.0, 0.96, 1.0);
    igloo.castShadow = false;
    addPart(root, cachedGeo('frt_cryo_tunnel', () => new THREE.CylinderGeometry(1.22, 1.38, 2.45, 10)), iceMat, 0, 1.38, -4.15, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('frt_cryo_doorway', () => new THREE.CylinderGeometry(0.92, 0.92, 0.35, 10)), doorwayMat, 0, 1.18, -5.25, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('frt_cryo_door_base', () => new THREE.BoxGeometry(1.82, 1.05, 0.34)), doorwayMat, 0, 0.58, -5.25);
    // Frosty pine-bough cooling coils ringing the igloo waist + 4 crystalline ice condenser spires
    addPart(root, cachedGeo('frt_cryo_coil', () => new THREE.TorusGeometry(4.25, 0.34, 8, 22)), pineMat, 0, 1.55, 0, Math.PI * 0.5, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const spire = addPart(root, cachedGeo('frt_cryo_spire', () => new THREE.ConeGeometry(0.68, 3.65, 6)), cryoCoreMat, Math.cos(a) * 3.85, 2.25, Math.sin(a) * 3.85);
      spire.castShadow = false;
    }

    // Spinning snowflake crystal impeller crown (`spinPart`) + statusLamp
    const snowStar = new THREE.Group();
    snowStar.position.set(0, 4.65, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const bar = addPart(snowStar, cachedGeo('frt_cryo_sbar', () => new THREE.BoxGeometry(3.2, 0.24, 0.28)), cryoCoreMat, 0, 0, 0, 0, a, 0);
      bar.castShadow = false;
    }
    root.add(snowStar);

    const statusLamp = addPart(root, cachedGeo('frt_cryo_lamp', () => new THREE.OctahedronGeometry(0.45, 1)), cryoCoreMat, 0, 5.25, 0);
    statusLamp.castShadow = false;
    root.userData.spinPart = snowStar;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 11. GIANT MEADOW LILY-PAD CLEARING (`cargo_landing_pad`, 8x8 = 20.0m x 20.0m)
  // =========================================================================
  if (variantItemId === 'cargo_landing_pad') {
    const lilyMat = cachedMat('frt_clp_lily', { color: 0x2e8b3c, roughness: 0.72 });
    const lilyRimMat = cachedMat('frt_clp_rim', { color: 0x4ade80, roughness: 0.62 });
    const lilyVeinMat = cachedMat('frt_clp_vein', { color: 0x86efac, roughness: 0.56 });
    const notchMat = cachedMat('frt_clp_notch', { color: 0x1e3a2f, roughness: 0.85 });
    const stoneMat = cachedMat('frt_clp_stone', { color: 0x8c8275, roughness: 0.88 });
    const timberMat = cachedMat('frt_clp_timber', { color: 0x6b4423, roughness: 0.84 });
    const nectarMat = cachedMat('frt_clp_nectar', {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });

    // Broad organic meadow lily-pad clearing with iconic V-notch cutout (thetaLength < 2*PI!)
    addPart(
      root,
      cachedGeo('frt_clp_pad', () => new THREE.CylinderGeometry(8.6, 9.15, 0.34, 24, 1, false, 0.16, Math.PI * 2 - 0.32)),
      lilyMat,
      0,
      0.17,
      0
    );
    // Subtle dark V-notch cleft edge markers & raised curled outer rim
    addPart(root, cachedGeo('frt_clp_ring', () => new THREE.TorusGeometry(8.45, 0.42, 8, 26, Math.PI * 2 - 0.32)), lilyRimMat, 0, 0.36, 0, Math.PI * 0.5, 0, -Math.PI * 0.5 + 0.16, 1, 1, 0.55);
    addPart(root, cachedGeo('frt_clp_notch_fill', () => new THREE.ConeGeometry(1.45, 4.4, 3)), notchMat, 0, 0.12, 6.75, -Math.PI * 0.5, 0, 0, 1.0, 1.0, 0.12);
    // 7 Radiating raised pale-green lily-pad leaf veins fanning outward from center
    const veinGeo = cachedGeo('frt_clp_vein_g', () => new THREE.BoxGeometry(0.28, 0.12, 7.65));
    for (let i = 0; i < 7; i++) {
      const a = 0.42 + (i / 6) * (Math.PI * 2 - 0.84);
      addPart(root, veinGeo, lilyVeinMat, Math.sin(a) * 4.15, 0.38, Math.cos(a) * 4.15, 0, a, 0);
    }
    // Inner golden nectar bullseye touchdown ring
    const innerRing = addPart(root, cachedGeo('frt_clp_target', () => new THREE.TorusGeometry(4.25, 0.24, 7, 24)), nectarMat, 0, 0.4, 0, Math.PI * 0.5, 0, 0, 1, 1, 0.45);
    innerRing.castShadow = false;
    // 8 Curved mossy stones & 4 glowing nectar beacon lantern posts guiding drop-pods
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addPart(root, cachedGeo('frt_clp_stone_g', () => new THREE.DodecahedronGeometry(0.95, 0)), stoneMat, Math.cos(a) * 9.25, 0.48, Math.sin(a) * 9.25, 0, a, 0, 1.25, 0.65, 1.0);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      addPart(root, cachedGeo('frt_clp_post', () => new THREE.CylinderGeometry(0.28, 0.42, 2.85, 8)), timberMat, Math.cos(a) * 8.45, 1.42, Math.sin(a) * 8.45);
      const beacon = addPart(root, cachedGeo('frt_clp_lantern', () => new THREE.SphereGeometry(0.68, 10, 8)), nectarMat, Math.cos(a) * 8.45, 3.05, Math.sin(a) * 8.45);
      beacon.castShadow = false;
    }
    return root;
  }

  // =========================================================================
  // 12. GIANT ACORN-SILO CARGO VAULT (`cargo_bay`, 4x4 = 10.0m x 10.0m)
  // =========================================================================
  if (variantItemId === 'cargo_bay') {
    const acornMat = cachedMat('frt_cb_acorn', { color: 0xb47b44, roughness: 0.58 });
    const capMat = cachedMat('frt_cb_cap', { color: 0x5c3a1e, roughness: 0.84 });
    const mossMat = cachedMat('frt_cb_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const goldBandMat = cachedMat('frt_cb_gold', { color: 0xd97706, roughness: 0.4, metalness: 0.42 });

    // Grounded mossy stone & timber cradle feet (4x4 = 10.0m x 10.0m)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      addPart(root, cachedGeo('frt_cb_foot', () => new THREE.CylinderGeometry(0.68, 0.92, 1.15, 8)), capMat, Math.cos(a) * 3.45, 0.58, Math.sin(a) * 3.45);
      addPart(root, cachedGeo('frt_cb_moss_g', () => new THREE.SphereGeometry(0.85, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5)), mossMat, Math.cos(a) * 4.05, 0.02, Math.sin(a) * 4.05, 0, 0, 0, 1.15, 0.68, 1.15);
    }
    // Giant domed oak-acorn storage vault hull
    addPart(root, cachedGeo('frt_cb_hull', () => new THREE.SphereGeometry(3.85, 16, 12)), acornMat, 0, 2.75, 0, 0, 0, 0, 1.0, 0.72, 1.0);
    // Textured acorn cap cupola + woody stem finial
    addPart(root, cachedGeo('frt_cb_cupola', () => new THREE.SphereGeometry(4.02, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.44)), capMat, 0, 3.05, 0, 0, 0, 0, 1.02, 0.75, 1.02);
    addPart(root, cachedGeo('frt_cb_band', () => new THREE.TorusGeometry(3.92, 0.24, 8, 22)), goldBandMat, 0, 3.05, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('frt_cb_stem', () => new THREE.CylinderGeometry(0.28, 0.42, 1.25, 8)), capMat, 0, 6.25, 0, 0.16, 0, 0);
    return root;
  }

  // =========================================================================
  // 13. TIMBER-ARCH CHUTE HOPPER (`landing_pad_unloading_bay`, 4x5 = 10.0m x 12.5m)
  // =========================================================================
  if (variantItemId === 'landing_pad_unloading_bay') {
    const oakMat = cachedMat('frt_ub_oak', { color: 0x6b4423, roughness: 0.82 });
    const bambooMat = cachedMat('frt_ub_bamboo', { color: 0xd97706, roughness: 0.62 });
    const mossMat = cachedMat('frt_ub_moss', { color: 0x3f8c3a, roughness: 0.84 });
    const stoneMat = cachedMat('frt_ub_stone', { color: 0x78716c, roughness: 0.88 });
    const amberMat = cachedMat('frt_ub_amber', {
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.0,
      roughness: 0.26,
    });

    // 4 Massive timber-arch legs seated on river cobbles at y = 0 (4x5 = 10.0m x 12.5m)
    for (const [px, pz] of [
      [-3.75, -4.45],
      [3.75, -4.45],
      [-3.75, 4.45],
      [3.75, 4.45],
    ]) {
      addPart(root, cachedGeo('frt_ub_stone_g', () => new THREE.DodecahedronGeometry(0.85, 0)), stoneMat, px, 0.46, pz, 0, px, 0, 1.2, 0.65, 1.1);
      addPart(root, cachedGeo('frt_ub_post', () => new THREE.CylinderGeometry(0.42, 0.56, 3.85, 8)), oakMat, px, 2.05, pz);
      addPart(root, cachedGeo('frt_ub_moss_g', () => new THREE.SphereGeometry(0.75, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5)), mossMat, px * 1.08, 0.02, pz, 0, 0, 0, 1.1, 0.65, 1.15);
    }
    // Overhead mossy timber-arch canopy beams
    for (const pz of [-4.45, 0, 4.45]) {
      addPart(root, cachedGeo('frt_ub_arch', () => new THREE.TorusGeometry(3.75, 0.34, 8, 18, Math.PI)), oakMat, 0, 2.85, pz);
    }
    // Central woven bamboo cargo-pod funnel chute + downhill output slide toward -Z
    addPart(root, cachedGeo('frt_ub_hopper', () => new THREE.CylinderGeometry(3.15, 1.65, 2.25, 10)), bambooMat, 0, 2.55, 0.55);
    addPart(root, cachedGeo('frt_ub_slide', () => new THREE.BoxGeometry(3.05, 0.48, 4.85)), oakMat, 0, 1.02, -3.15, -0.24, 0, 0);
    const guideGlow = addPart(root, cachedGeo('frt_ub_glow', () => new THREE.SphereGeometry(0.45, 8, 6)), amberMat, 0, 6.65, -4.45);
    guideGlow.castShadow = false;
    return root;
  }

  // =========================================================================
  // 14. GLASS-DOMED ORBITAL TERRARIUM CORE (`space_platform_hub`, 8x8 = 20.0m x 20.0m)
  // =========================================================================
  if (variantItemId === 'space_platform_hub') {
    const hullSlateMat = cachedMat('frt_sph_hull', { color: 0x475569, roughness: 0.72, metalness: 0.22 });
    const goldRibMat = cachedMat('frt_sph_gold', { color: 0xf59e0b, roughness: 0.34, metalness: 0.54 });
    const grassMat = cachedMat('frt_sph_grass', { color: 0x4d8b31, roughness: 0.84 });
    const trunkMat = cachedMat('frt_sph_trunk', { color: 0x6b4423, roughness: 0.84 });
    const canopyMat = cachedMat('frt_sph_canopy', { color: 0x22c55e, roughness: 0.72 });
    const glassDomeMat = cachedMat('frt_sph_glass', {
      color: 0xbae6fd,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.26,
      transparent: true,
      opacity: 0.36,
      roughness: 0.12,
    });
    const sunCoreMat = cachedMat('frt_sph_sun', {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.65,
      roughness: 0.16,
    });

    // Grounded curved slate-and-gold orbital docking ring seated at y = 0 (8x8 = 20.0m x 20.0m)
    addPart(root, cachedGeo('frt_sph_ring', () => new THREE.TorusGeometry(7.95, 1.05, 10, 28)), hullSlateMat, 0, 0.72, 0, Math.PI * 0.5, 0, 0, 1, 1, 0.65);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addPart(root, cachedGeo('frt_sph_clamp', () => new THREE.BoxGeometry(1.65, 1.15, 2.25)), goldRibMat, Math.cos(a) * 8.65, 0.58, Math.sin(a) * 8.65, 0, -a + Math.PI * 0.5, 0);
    }
    // Lush miniature meadow terrarium hill inside the EVA dome!
    addPart(root, cachedGeo('frt_sph_hill', () => new THREE.SphereGeometry(7.25, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45)), grassMat, 0, 0.12, 0, 0, 0, 0, 1.0, 0.34, 1.0);
    // Miniature meadow grove of 3 oak/citrus trees inside the terrarium
    for (const [tx, tz, ts] of [
      [-2.4, -1.6, 1.15],
      [2.6, -0.8, 0.95],
      [-0.4, 2.5, 1.05],
    ]) {
      addPart(root, cachedGeo('frt_sph_tree_t', () => new THREE.CylinderGeometry(0.28, 0.42, 2.25, 8)), trunkMat, tx, 2.45 * ts, tz, 0, 0, 0, ts, ts, ts);
      addPart(root, cachedGeo('frt_sph_tree_c', () => new THREE.DodecahedronGeometry(1.45, 1)), canopyMat, tx, 3.85 * ts, tz, 0, tx, 0, ts, ts * 0.85, ts);
    }
    // Radiant golden terrarium sun-core hanging at the dome apex
    const sunCore = addPart(root, cachedGeo('frt_sph_sun_g', () => new THREE.SphereGeometry(1.32, 12, 10)), sunCoreMat, 0, 6.45, 0);
    sunCore.castShadow = false;
    // Faceted translucent EVA glass dome reinforced with golden honeycomb meridian ribs
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      addPart(root, cachedGeo('frt_sph_rib', () => new THREE.TorusGeometry(7.75, 0.22, 7, 26, Math.PI)), goldRibMat, 0, 0.85, 0, 0, a, 0);
    }
    const evaDome = addPart(root, cachedGeo('frt_sph_dome', () => new THREE.SphereGeometry(7.62, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), glassDomeMat, 0, 0.85, 0);
    evaDome.castShadow = false;
    // Rotating golden equatorial orbital stabilizer ring with 6 sun-beacon nodes (`spinPart` + `isOrbitalRing`)
    const orbitalRing = new THREE.Group();
    orbitalRing.position.set(0, 3.85, 0);
    addPart(orbitalRing, cachedGeo('frt_sph_orb_ring', () => new THREE.TorusGeometry(8.48, 0.24, 8, 32)), goldRibMat, 0, 0, 0, Math.PI * 0.5, 0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const node = addPart(orbitalRing, cachedGeo('frt_sph_orb_node', () => new THREE.OctahedronGeometry(0.54, 0)), sunCoreMat, Math.cos(a) * 8.48, 0, Math.sin(a) * 8.48);
      node.castShadow = false;
    }
    root.add(orbitalRing);
    root.userData.spinPart = orbitalRing;
    root.userData.isOrbitalRing = true;
    return root;
  }

  // =========================================================================
  // 15. SPACE-HELMETED CHAMELEON GRABBER POD (`asteroid_collector`, 3x3 = 7.5m x 7.5m)
  // =========================================================================
  if (variantItemId === 'asteroid_collector') {
    const hullMat = cachedMat('frt_ac_hull', { color: 0x475569, roughness: 0.68 });
    const chamMat = cachedMat('frt_ac_cham', { color: 0x22c55e, roughness: 0.54 });
    const tongueMat = cachedMat('frt_ac_tongue', {
      color: 0xf472b6,
      emissive: 0xdb2777,
      emissiveIntensity: 0.72,
      roughness: 0.28,
    });
    const glassMat = cachedMat('frt_ac_glass', {
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.45,
      roughness: 0.14,
    });
    const goldMat = cachedMat('frt_ac_gold', { color: 0xf59e0b, roughness: 0.38, metalness: 0.46 });

    // Grounded vine-wrapped docking tripod feet at y = 0 (3x3 = 7.5m x 7.5m)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      addPart(root, cachedGeo('frt_ac_foot', () => new THREE.BoxGeometry(1.15, 0.75, 1.55)), hullMat, Math.cos(a) * 2.55, 0.38, Math.sin(a) * 2.55, 0, -a, 0);
    }
    addPart(root, cachedGeo('frt_ac_collar', () => new THREE.CylinderGeometry(2.15, 2.55, 0.85, 12)), goldMat, 0, 0.55, 0);

    // Scanning space-chameleon grabber turret (`spinPart` + `isRadarDish` sweep!)
    const podHead = new THREE.Group();
    podHead.position.set(0, 1.05, 0);
    // Cute emerald chameleon body + big expressive turret eyes with glossy dark pupils inside the EVA bubble
    const pupilMat = cachedMat('frt_ac_pupil', { color: 0x0f172a, roughness: 0.25 });
    addPart(podHead, cachedGeo('frt_ac_body', () => new THREE.SphereGeometry(1.38, 12, 9)), chamMat, 0, 0.95, 0.15, 0, 0, 0, 0.95, 0.85, 1.18);
    for (const ex of [-0.62, 0.62]) {
      addPart(podHead, cachedGeo('frt_ac_eye', () => new THREE.SphereGeometry(0.38, 8, 6)), goldMat, ex, 1.38, -0.78);
      addPart(podHead, cachedGeo('frt_ac_pupil_g', () => new THREE.SphereGeometry(0.17, 7, 5)), pupilMat, ex * 1.05, 1.4, -1.11);
    }
    // Pressurized translucent EVA glass bubble helmet
    const bubble = addPart(podHead, cachedGeo('frt_ac_bubble', () => new THREE.SphereGeometry(2.05, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62)), glassMat, 0, 0.82, 0);
    bubble.castShadow = false;
    // Twin extendable sticky bio-tendril grabber arms reaching inward directly to the tongue pads (-Z)
    for (const sx of [-1.25, 1.25]) {
      addPart(podHead, cachedGeo('frt_ac_arm', () => new THREE.CylinderGeometry(0.14, 0.18, 2.55, 8)), chamMat, sx, 0.85, -1.75, Math.PI * 0.5, 0, sx > 0 ? -0.22 : 0.22);
      const pad = addPart(podHead, cachedGeo('frt_ac_pad', () => new THREE.SphereGeometry(0.36, 8, 6)), tongueMat, sx * 0.78, 0.85, -3.0);
      pad.castShadow = false;
    }
    root.add(podHead);
    root.userData.spinPart = podHead;
    root.userData.isRadarDish = true;
    return root;
  }

  // =========================================================================
  // 16. PRESSURIZED BEETLE-MANDIBLE SPACE CRUSHER (`crusher`, 2x3 = 5.0m x 7.5m)
  // =========================================================================
  if (variantItemId === 'crusher') {
    const carapaceMat = cachedMat('frt_cr_shell', { color: 0x0f766e, roughness: 0.42, metalness: 0.28 });
    const slateMat = cachedMat('frt_cr_slate', { color: 0x334155, roughness: 0.78 });
    const jawMat = cachedMat('frt_cr_jaw', { color: 0xf59e0b, roughness: 0.36, metalness: 0.38 });
    const glassMat = cachedMat('frt_cr_glass', {
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.42,
      roughness: 0.14,
    });
    const glowMat = cachedMat('frt_cr_glow', {
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });

    // Grounded armored slate beetle-feet frame at y = 0 (2x3 = 5.0m x 7.5m)
    for (const sx of [-1.72, 1.72]) {
      addPart(root, cachedGeo('frt_cr_rail', () => new THREE.CylinderGeometry(0.28, 0.34, 6.2, 8)), slateMat, sx, 0.32, 0, Math.PI * 0.5, 0, 0);
    }
    // Glossy teal beetle-carapace body + EVA pressurized canopy dome
    addPart(root, cachedGeo('frt_cr_body', () => new THREE.SphereGeometry(2.02, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)), carapaceMat, 0, 0.32, 0.45, 0, 0, 0, 1.02, 0.85, 1.48);
    const canopy = addPart(root, cachedGeo('frt_cr_canopy', () => new THREE.SphereGeometry(1.85, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.5)), glassMat, 0, 1.38, -0.35, 0, 0, 0, 1.0, 0.85, 1.35);
    canopy.castShadow = false;
    // Heavy front twin beetle mandibles with serrated inner teeth pinching around the crusher mouth (-Z)
    const toothGeo = cachedGeo('frt_cr_tooth', () => new THREE.ConeGeometry(0.15, 0.42, 5));
    for (const sx of [-1.12, 1.12]) {
      addPart(root, cachedGeo('frt_cr_mand', () => new THREE.ConeGeometry(0.42, 2.25, 7)), jawMat, sx, 0.95, -2.55, -Math.PI * 0.5, 0, sx > 0 ? 0.32 : -0.32);
      for (let ti = 0; ti < 3; ti++) {
        addPart(root, toothGeo, jawMat, sx * 0.66, 0.95, -1.95 - ti * 0.42, 0, 0, sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      }
    }

    // Spinning crossed-bar twin-jaw pulverizer wheel inside the pressurized canopy (`spinPart`) + statusLamp
    const mill = new THREE.Group();
    mill.position.set(0, 1.55, -0.35);
    addPart(mill, cachedGeo('frt_cr_wheel', () => new THREE.TorusGeometry(0.95, 0.22, 7, 14)), jawMat, 0, 0, 0, Math.PI * 0.5, 0, 0);
    const barGeo = cachedGeo('frt_cr_bar', () => new THREE.BoxGeometry(1.85, 0.24, 0.34));
    addPart(mill, barGeo, carapaceMat, 0, 0, 0);
    addPart(mill, barGeo, carapaceMat, 0, 0, 0, 0, Math.PI * 0.5, 0);
    root.add(mill);

    const statusLamp = addPart(root, cachedGeo('frt_cr_lamp', () => new THREE.SphereGeometry(0.32, 8, 6)), glowMat, 0, 2.95, 0.55);
    statusLamp.castShadow = false;
    root.userData.spinPart = mill;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 17. FIREFLY-PLASMA BLOSSOM NOZZLE (`thruster`, 4x5 = 10.0m x 12.5m)
  // =========================================================================
  if (variantItemId === 'thruster') {
    const rootTimberMat = cachedMat('frt_th_root', { color: 0x5c3a1e, roughness: 0.82 });
    const coralMat = cachedMat('frt_th_coral', {
      color: 0xf43f5e,
      emissive: 0x9f1239,
      emissiveIntensity: 0.38,
      roughness: 0.46,
      side: THREE.DoubleSide,
    });
    const goldMat = cachedMat('frt_th_gold', { color: 0xf59e0b, roughness: 0.38, metalness: 0.45 });
    const plasmaMat = cachedMat('frt_th_plasma', {
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.75,
      roughness: 0.14,
    });
    const fireflyMat = cachedMat('frt_th_ff', {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.18,
    });

    // Grounded carved root mounting struts & vertical timber cradles at y = 0 (4x5 = 10.0m x 12.5m)
    for (const sx of [-2.85, 2.85]) {
      addPart(root, cachedGeo('frt_th_strut', () => new THREE.CylinderGeometry(0.42, 0.56, 7.6, 8)), rootTimberMat, sx, 0.48, -1.25, Math.PI * 0.5, 0, 0);
      addPart(root, cachedGeo('frt_th_leg', () => new THREE.CylinderGeometry(0.36, 0.48, 3.2, 8)), rootTimberMat, sx * 0.88, 1.65, -2.25);
      addPart(root, cachedGeo('frt_th_leg', () => new THREE.CylinderGeometry(0.36, 0.48, 3.2, 8)), rootTimberMat, sx * 0.88, 1.65, 0.65);
    }
    // Forward fuel-bulb chamber (-Z) banded with golden nectar rings
    addPart(root, cachedGeo('frt_th_chamber', () => new THREE.SphereGeometry(2.65, 14, 10)), rootTimberMat, 0, 3.55, -2.45, 0, 0, 0, 1.15, 0.88, 1.15);
    addPart(root, cachedGeo('frt_th_band', () => new THREE.TorusGeometry(2.75, 0.24, 8, 20)), goldMat, 0, 3.55, -0.85);
    // Flared coral-petal thruster nozzle bell opening cleanly toward +Z exhaust (r=2.05 throat -> r=3.35 lip)
    addPart(root, cachedGeo('frt_th_bell', () => new THREE.CylinderGeometry(3.35, 2.05, 5.2, 14, 1, true)), coralMat, 0, 3.55, 2.25, Math.PI * 0.5, 0, 0);
    // 6 sculpted coral blossom petals hugging the circular flared +Z lip cleanly above ground
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('frt_th_petal', () => new THREE.SphereGeometry(1.12, 9, 7)), coralMat, Math.cos(a) * 3.05, 3.55 + Math.sin(a) * 2.85, 4.45, 0, 0, a, 0.45, 1.05, 1.35);
    }
    // Radiant cyan-gold firefly-plasma exhaust core & pulsing exhaust plume inside the blossom bell
    const core = addPart(root, cachedGeo('frt_th_core', () => new THREE.ConeGeometry(2.05, 4.0, 12)), plasmaMat, 0, 3.55, 3.35, Math.PI * 0.5, 0, 0);
    core.castShadow = false;
    const plume = addPart(root, cachedGeo('frt_th_plume', () => new THREE.SphereGeometry(1.18, 10, 8)), fireflyMat, 0, 3.55, 4.85, 0, 0, 0, 1.0, 1.0, 1.45);
    plume.castShadow = false;
    root.userData.thrusterPlume = plume;
    root.userData.thrusterPlumeAxisZ = true;
    return root;
  }

  return null;
}
