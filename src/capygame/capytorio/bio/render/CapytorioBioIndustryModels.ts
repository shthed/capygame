/**
 * Industry, Nuclear/Fusion, Heavy Defense & Circuit procedural 3D model builders
 * for Capytorio's Living Bio-World theme pack (Wave 3 / PR 1).
 *
 * Routed to its own lazy chunk (`feature-capytorio-bio-industry-models`) so every
 * non-vendor chunk stays well under the 500 KB budget.
 *
 * Strict visual-only invariants:
 * - Zero flat concrete/metal base slabs: every structure sits directly on grass, ash,
 *   snow, or platform deck (`y = 0`) via roots, mossy river cobbles, or carved stone feet.
 * - Cached procedural BufferGeometries & shared materials (except per-instance dynamic
 *   color/temperature materials: `heatGlowMat`, `lampBulbMat`, `powerSwitchLedMat`,
 *   `speakerBeaconMat` which CapytorioMeshBuilder updates and disposes per machine).
 * - Exact canonical footprints and `resolveMachineVisualScale` alignment.
 * - Cohesive "Mycelium Logic-Stone" family across all 4 circuit combinators.
 */

import * as THREE from 'three';
import { applyBioMaterialMicroBump } from './CapytorioProceduralPbrTextures';

const indBioGeoCache = new Map<string, THREE.BufferGeometry>();
const indBioMatCache = new Map<string, THREE.MeshStandardMaterial>();

function cachedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = indBioGeoCache.get(key);
  if (!g) {
    g = factory();
    indBioGeoCache.set(key, g);
  }
  return g;
}

function cachedMat(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  let m = indBioMatCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(applyBioMaterialMicroBump(key, params));
    indBioMatCache.set(key, m);
  }
  return m;
}

export function disposeBioIndustryModelCaches(): void {
  for (const geo of indBioGeoCache.values()) geo.dispose();
  indBioGeoCache.clear();
  for (const mat of indBioMatCache.values()) mat.dispose();
  indBioMatCache.clear();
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
function normalizeIndBioModel(root: THREE.Group, sx: number, sy: number, sz: number): THREE.Group {
  const inner = new THREE.Group();
  inner.scale.set(1 / sx, 1 / sy, 1 / sz);
  while (root.children.length > 0) {
    inner.add(root.children[0]);
  }
  root.add(inner);
  return root;
}

/**
 * Builds the shared "Mycelium Logic-Stone" carved mossy river-slate chassis,
 * copper-vine input/output buds, and glowing firefly-matrix faceplate shared by
 * all 4 circuit combinators (`constant`, `arithmetic`, `decider`, `selector`).
 */
function buildLogicStoneBase(
  root: THREE.Group,
  is1x1: boolean,
  widerScrolls: boolean
): {
  slateMat: THREE.MeshStandardMaterial;
  mossMat: THREE.MeshStandardMaterial;
  copperVineMat: THREE.MeshStandardMaterial;
  plateY: number;
} {
  const slateMat = cachedMat('ind_comb_slate', {
    color: 0x4b5563,
    roughness: 0.82,
    metalness: 0.08,
  });
  const slateTrimMat = cachedMat('ind_comb_slate_trim', {
    color: 0x64748b,
    roughness: 0.74,
    metalness: 0.12,
  });
  const mossMat = cachedMat('ind_comb_moss', {
    color: 0x4d8b31,
    roughness: 0.86,
  });
  const copperVineMat = cachedMat('ind_comb_copper_vine', {
    color: 0xb45309,
    roughness: 0.44,
    metalness: 0.42,
  });
  const matrixBedMat = cachedMat('ind_comb_matrix_bed', {
    color: 0x1e293b,
    emissive: 0x0f172a,
    emissiveIntensity: 0.35,
    roughness: 0.34,
  });
  const fireflyRimMat = cachedMat('ind_comb_firefly_rim', {
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    roughness: 0.32,
  });

  const w = widerScrolls ? 2.02 : 1.84;
  const d = is1x1 ? 1.84 : 4.24;
  const keyTag = is1x1 ? '1x1' : widerScrolls ? '1x2w' : '1x2';

  // Carved stone feet seated directly on grass (y = 0, zero flat metal slab!)
  const footX = w * 0.38;
  const footZ = d * 0.38;
  for (const fx of [-footX, footX]) {
    for (const fz of [-footZ, footZ]) {
      addPart(
        root,
        cachedGeo('ind_comb_foot', () => new THREE.CylinderGeometry(0.24, 0.3, 0.24, 7)),
        slateMat,
        fx,
        0.12,
        fz
      );
      // Soft moss pillow tucked beside each corner stone foot
      addPart(
        root,
        cachedGeo('ind_comb_moss_tuft', () => new THREE.SphereGeometry(0.26, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)),
        mossMat,
        fx * 1.12,
        0.02,
        fz * 1.12,
        0,
        0,
        0,
        1.1,
        0.72,
        1.1
      );
    }
  }

  // Carved mossy river-slate slab body (stepped organic boulder-table profile)
  addPart(
    root,
    cachedGeo(`ind_comb_slab_${keyTag}`, () => new THREE.BoxGeometry(w, 0.44, d)),
    slateMat,
    0,
    0.4,
    0
  );
  addPart(
    root,
    cachedGeo(`ind_comb_bevel_${keyTag}`, () => new THREE.BoxGeometry(w * 0.9, 0.16, d * 0.92)),
    slateTrimMat,
    0,
    0.66,
    0
  );

  // Side carved scrolls for visual family distinction on Selector
  if (widerScrolls) {
    for (const sx of [-w * 0.52, w * 0.52]) {
      addPart(
        root,
        cachedGeo('ind_comb_scroll', () => new THREE.CylinderGeometry(0.18, 0.22, 3.3, 8)),
        slateTrimMat,
        sx,
        0.48,
        0,
        Math.PI * 0.5,
        0,
        0
      );
    }
  }

  // Moss shoulders hugging the flanks of the slate desk
  for (const sx of [-w * 0.47, w * 0.47]) {
    addPart(
      root,
      cachedGeo(`ind_comb_side_moss_${is1x1 ? 's' : 'l'}`, () => new THREE.SphereGeometry(0.32, 7, 5)),
      mossMat,
      sx,
      0.56,
      is1x1 ? 0 : -0.65,
      0,
      0,
      0,
      0.58,
      0.48,
      is1x1 ? 1.55 : 1.75
    );
    if (!is1x1) {
      addPart(
        root,
        cachedGeo('ind_comb_side_moss_b', () => new THREE.SphereGeometry(0.3, 7, 5)),
        mossMat,
        sx,
        0.54,
        0.78,
        0,
        0,
        0,
        0.55,
        0.44,
        1.55
      );
    }
  }

  // Warm recessed firefly-matrix faceplate
  const plateW = w * 0.68;
  const plateD = is1x1 ? 1.02 : 2.18;
  const plateY = 0.77;
  addPart(
    root,
    cachedGeo(`ind_comb_matrix_${keyTag}`, () => new THREE.BoxGeometry(plateW, 0.08, plateD)),
    matrixBedMat,
    0,
    plateY,
    0
  );
  // Corner firefly dew-dots framing the faceplate
  for (const cx of [-plateW * 0.44, plateW * 0.44]) {
    for (const cz of [-plateD * 0.44, plateD * 0.44]) {
      const dot = addPart(
        root,
        cachedGeo('ind_comb_ff_dot', () => new THREE.SphereGeometry(0.065, 6, 5)),
        fireflyRimMat,
        cx,
        plateY + 0.06,
        cz
      );
      dot.castShadow = false;
    }
  }

  // Copper-vine signal terminal buds (output at -Z; input at +Z on 1x2 desks)
  const addVineBud = (zPos: number): void => {
    addPart(
      root,
      cachedGeo('ind_comb_bud_stem', () => new THREE.CylinderGeometry(0.11, 0.16, 0.34, 8)),
      copperVineMat,
      0,
      0.86,
      zPos
    );
    addPart(
      root,
      cachedGeo('ind_comb_bud_ring', () => new THREE.TorusGeometry(0.18, 0.055, 6, 10)),
      copperVineMat,
      0,
      0.98,
      zPos,
      Math.PI * 0.5,
      0,
      0
    );
    // Twin miniature leaf clasps gripping the copper-vine bud
    for (const lx of [-0.22, 0.22]) {
      addPart(
        root,
        cachedGeo('ind_comb_bud_leaf', () => new THREE.SphereGeometry(0.13, 6, 5)),
        mossMat,
        lx,
        0.79,
        zPos,
        0,
        0,
        lx > 0 ? -0.4 : 0.4,
        1.25,
        0.35,
        0.8
      );
    }
  };
  addVineBud(-d * 0.37);
  if (!is1x1) {
    addVineBud(d * 0.37);
  }

  return { slateMat, mossMat, copperVineMat, plateY };
}

/**
 * The 26 machine models built by this module (the 27th PR 1 variant, `heat_pipe`,
 * is rendered as auto-connecting Ember-Root Conduits in `CapytorioFluidPipeRenderer`).
 */
export const CAPYTORIO_BIO_INDUSTRY_MODEL_VARIANTS = new Set<string>([
  // Oil, Chemistry & Atomic Refining (5)
  'pumpjack',
  'oil_refinery',
  'chemical_plant',
  'centrifuge',
  'pump',
  // Nuclear, Thermal & Fusion Power (5; heat_pipe is in CapytorioFluidPipeRenderer)
  'nuclear_reactor',
  'heat_exchanger',
  'heating_tower',
  'fusion_reactor',
  'fusion_generator',
  // Heavy Defense & Fortifications (7)
  'stone_wall',
  'gate',
  'land_mine',
  'rocket_turret',
  'tesla_turret',
  'artillery_turret',
  'railgun_turret',
  // Radar, Circuits, Lighting & Signposts (9)
  'radar',
  'constant_combinator',
  'arithmetic_combinator',
  'decider_combinator',
  'selector_combinator',
  'power_switch',
  'small_lamp',
  'programmable_speaker',
  'display_panel',
]);

export function isCapytorioBioIndustryModelVariant(variantItemId: string | undefined): boolean {
  return typeof variantItemId === 'string' && CAPYTORIO_BIO_INDUSTRY_MODEL_VARIANTS.has(variantItemId);
}

export function createBioIndustryMachineModel(variantItemId: string): THREE.Group | null {
  if (!isCapytorioBioIndustryModelVariant(variantItemId)) return null;
  const root = new THREE.Group();

  // =========================================================================
  // 1. NODDING TAPIR / TIMBER SIPHON WELL (`pumpjack`, 3x3 scaled 2.86x1.72x2.86)
  // =========================================================================
  if (variantItemId === 'pumpjack') {
    const timberMat = cachedMat('ind_pj_timber', { color: 0x7c4a21, roughness: 0.8 });
    const darkBarkMat = cachedMat('ind_pj_bark', { color: 0x4a2c12, roughness: 0.88 });
    const mossMat = cachedMat('ind_pj_moss', { color: 0x4d8b31, roughness: 0.84 });
    const stoneMat = cachedMat('ind_pj_stone', { color: 0x78716c, roughness: 0.88 });
    const oilMat = cachedMat('ind_pj_oil', { color: 0x1e1b2e, roughness: 0.18, metalness: 0.25 });
    const bambooMat = cachedMat('ind_pj_bamboo', { color: 0x65a30d, roughness: 0.68 });
    const amberGlowMat = cachedMat('ind_pj_amber', {
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.72,
      roughness: 0.28,
    });
    const tapirCreamMat = cachedMat('ind_pj_cream', { color: 0xfef3c7, roughness: 0.62 });

    // Stone-ringed natural crude oil spring pool seated directly on grass (y = 0)
    addPart(root, cachedGeo('ind_pj_oil_pool', () => new THREE.CylinderGeometry(1.55, 1.75, 0.16, 14)), oilMat, 0, 0.08, -1.35);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      addPart(
        root,
        cachedGeo('ind_pj_stone', () => new THREE.DodecahedronGeometry(0.42, 0)),
        stoneMat,
        Math.cos(a) * 1.85,
        0.24,
        -1.35 + Math.sin(a) * 1.85,
        0,
        i * 0.65,
        0,
        1.15,
        0.62,
        1.0
      );
    }

    // Grounded mossy A-frame timber derrick legs (front & rear pairs, zero flat slab!)
    for (const sx of [-1.42, 1.42]) {
      addPart(root, cachedGeo('ind_pj_leg_f', () => new THREE.CylinderGeometry(0.18, 0.28, 3.65, 8)), timberMat, sx * 0.72, 1.72, -0.48, 0.22, 0, sx > 0 ? 0.24 : -0.24);
      addPart(root, cachedGeo('ind_pj_leg_b', () => new THREE.CylinderGeometry(0.18, 0.28, 3.65, 8)), timberMat, sx * 0.72, 1.72, 1.18, -0.22, 0, sx > 0 ? 0.24 : -0.24);
      addPart(root, cachedGeo('ind_pj_foot_moss', () => new THREE.SphereGeometry(0.48, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, sx, 0.02, 0.35, 0, 0, 0, 1.1, 0.68, 2.3);
    }
    // Cross timber yoke & bamboo side output conduit matching North/East fluidbox
    addPart(root, cachedGeo('ind_pj_yoke', () => new THREE.CylinderGeometry(0.24, 0.24, 2.05, 10)), darkBarkMat, 0, 3.25, 0.35, 0, 0, Math.PI * 0.5);
    addPart(root, cachedGeo('ind_pj_pipe_out', () => new THREE.CylinderGeometry(0.28, 0.32, 3.2, 10)), bambooMat, 1.68, 0.56, -1.68, Math.PI * 0.5, 0, 0);
    // Rear amber oil sight-flask nestled in mossy roots
    addPart(root, cachedGeo('ind_pj_flask', () => new THREE.SphereGeometry(0.76, 12, 9)), amberGlowMat, 0, 0.88, 1.95, 0, 0, 0, 1.0, 1.15, 0.92);
    addPart(root, cachedGeo('ind_pj_flask_cap', () => new THREE.CylinderGeometry(0.42, 0.52, 0.24, 10)), darkBarkMat, 0, 1.78, 1.95);

    // Native [1,1,1] world meters: animated nodding Tapir-Siphon walking beam (`spinPart`)
    const beamPivot = new THREE.Group();
    beamPivot.position.set(0, 3.35, 0.35);
    // Main carved timber walking beam
    addPart(beamPivot, cachedGeo('ind_pj_beam', () => new THREE.BoxGeometry(0.46, 0.44, 4.65)), timberMat, 0, 0.14, -0.15);
    // Charming sculpted curved tapir-snout siphon head dipping over the oil well (-Z)
    addPart(beamPivot, cachedGeo('ind_pj_head', () => new THREE.SphereGeometry(0.68, 10, 8)), darkBarkMat, 0, 0.16, -2.05, 0, 0, 0, 0.85, 1.12, 1.25);
    for (const ex of [-0.42, 0.42]) {
      addPart(beamPivot, cachedGeo('ind_pj_ear', () => new THREE.SphereGeometry(0.22, 8, 6)), darkBarkMat, ex, 0.78, -1.78, 0, 0, ex > 0 ? -0.35 : 0.35, 0.72, 1.15, 0.65);
      addPart(beamPivot, cachedGeo('ind_pj_eye', () => new THREE.SphereGeometry(0.11, 7, 6)), tapirCreamMat, ex * 1.12, 0.32, -2.42);
    }
    addPart(beamPivot, cachedGeo('ind_pj_snout', () => new THREE.CylinderGeometry(0.18, 0.34, 1.55, 8)), tapirCreamMat, 0, -0.78, -2.25, 0.18, 0, 0);
    // Plunger rod dipping straight down into the oil spring
    addPart(beamPivot, cachedGeo('ind_pj_rod', () => new THREE.CylinderGeometry(0.1, 0.1, 2.55, 8)), bambooMat, 0, -1.85, -1.85);
    // Rear mossy river-stone counterweight saddle (+Z)
    addPart(beamPivot, cachedGeo('ind_pj_counter', () => new THREE.DodecahedronGeometry(0.72, 0)), stoneMat, 0, 0.15, 2.02, 0, 0.5, 0, 0.95, 0.82, 0.85);
    root.add(beamPivot);

    const statusLamp = addPart(root, cachedGeo('ind_pj_lamp', () => new THREE.SphereGeometry(0.24, 8, 6)), amberGlowMat, 0, 3.88, 0.35);
    statusLamp.castShadow = false;
    root.userData.spinPart = beamPivot;
    root.userData.spinBaseY = 3.35;
    root.userData.isPumpjackBeam = true;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 2. ALCHEMIST STILL-GOURD VAT (`oil_refinery`, 5x5 scaled 4.72x2.35x4.72)
  // =========================================================================
  if (variantItemId === 'oil_refinery') {
    const gourdMat = cachedMat('ind_ref_gourd', { color: 0xb45309, roughness: 0.58 });
    const gourdGreenMat = cachedMat('ind_ref_gourd_g', { color: 0x3f8c3a, roughness: 0.64 });
    const copperMat = cachedMat('ind_ref_copper', { color: 0xd97706, roughness: 0.36, metalness: 0.55 });
    const bambooMat = cachedMat('ind_ref_bamboo', { color: 0x65a30d, roughness: 0.66 });
    const stoneMat = cachedMat('ind_ref_stone', { color: 0x7c746a, roughness: 0.88 });
    const mossMat = cachedMat('ind_ref_moss', { color: 0x4d8b31, roughness: 0.84 });
    const amberLensMat = cachedMat('ind_ref_amber', {
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.95,
      roughness: 0.22,
    });
    const darkWoodMat = cachedMat('ind_ref_wood', { color: 0x5c3a1e, roughness: 0.84 });

    // Grounded ring of mossy river-cobble cradles (5x5 = 12.5m x 12.5m, zero flat slab!)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      addPart(
        root,
        cachedGeo('ind_ref_cobble', () => new THREE.DodecahedronGeometry(0.68, 0)),
        stoneMat,
        Math.cos(a) * 5.25,
        0.38,
        Math.sin(a) * 5.05,
        0,
        i * 0.5,
        0,
        1.15,
        0.64,
        1.05
      );
    }
    // 3 Giant Copper-Banded Fermenting Gourds seated directly on moss cushions
    const gourdOffsets: readonly [number, number, number, boolean][] = [
      [-3.05, -0.35, 1.0, false],
      [0.0, 0.85, 1.18, true],
      [3.05, -0.35, 1.0, false],
    ];
    for (const [gx, gz, gs, isCenter] of gourdOffsets) {
      addPart(root, cachedGeo('ind_ref_moss_bed', () => new THREE.SphereGeometry(2.05, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.5)), mossMat, gx, 0.0, gz, 0, 0, 0, gs * 1.05, 0.45, gs * 1.05);
      // Lower gourd belly
      addPart(root, cachedGeo('ind_ref_gourd_bot', () => new THREE.SphereGeometry(1.75, 14, 10)), isCenter ? gourdGreenMat : gourdMat, gx, 1.55 * gs, gz, 0, 0, 0, gs, gs * 0.95, gs);
      // Upper gourd bulb
      addPart(root, cachedGeo('ind_ref_gourd_top', () => new THREE.SphereGeometry(1.18, 12, 9)), isCenter ? gourdGreenMat : gourdMat, gx, 3.25 * gs, gz, 0, 0, 0, gs, gs * 1.08, gs);
      // Copper bands cinching the gourd waist
      addPart(root, cachedGeo('ind_ref_band', () => new THREE.TorusGeometry(1.52, 0.14, 7, 16)), copperMat, gx, 2.25 * gs, gz, Math.PI * 0.5, 0, 0, gs, gs, 1);
      // Glowing amber brew sight-lens embedded in the front of each gourd
      const lens = addPart(root, cachedGeo('ind_ref_lens', () => new THREE.SphereGeometry(0.55, 10, 8)), amberLensMat, gx, 1.65 * gs, gz - 1.55 * gs, 0, 0, 0, 0.85, 0.85, 0.45);
      lens.castShadow = false;
    }

    // 3 Tall ringed bamboo distillation columns at rear (+Z) connected by arched copper condenser tubes
    for (const cx of [-3.35, 0.0, 3.35]) {
      const colH = cx === 0 ? 7.2 : 5.8;
      addPart(root, cachedGeo('ind_ref_col', () => new THREE.CylinderGeometry(0.52, 0.68, 1.0, 10)), bambooMat, cx, colH * 0.5, 3.35, 0, 0, 0, 1, colH, 1);
      addPart(root, cachedGeo('ind_ref_col_cap', () => new THREE.ConeGeometry(0.78, 0.85, 10)), copperMat, cx, colH + 0.38, 3.35);
      // Horizontal copper-vine condenser bridge from gourd to column
      addPart(root, cachedGeo('ind_ref_bridge', () => new THREE.CylinderGeometry(0.18, 0.2, 3.2, 8)), copperMat, cx, 3.65, 1.65, Math.PI * 0.5, 0, 0);
    }
    // Grounded North (-Z) output manifold spanning full x = -5.0, 0, +5.0 ports at PIPE_CENTER_Y = 0.54
    const vineMat = cachedMat('ind_ref_vine', { color: 0x4ca64c, roughness: 0.7 });
    addPart(root, cachedGeo('ind_ref_mani_n', () => new THREE.CylinderGeometry(0.32, 0.32, 10.6, 10)), darkWoodMat, 0, 0.54, -5.0, 0, 0, Math.PI * 0.5);
    for (const px of [-5.0, 0.0, 5.0]) {
      // Cobble pipe cradle under each output port tile center (x = -5, 0, +5, z = -5)
      addPart(root, cachedGeo('ind_ref_port_cradle', () => new THREE.DodecahedronGeometry(0.56, 0)), stoneMat, px, 0.24, -5.0, 0, px, 0, 1.1, 0.55, 1.1);
      addPart(root, cachedGeo('ind_ref_port_ring', () => new THREE.TorusGeometry(0.36, 0.08, 6, 10)), copperMat, px, 0.54, -5.0, 0, 0, 0);
      // Curved living-vine feeder tube sweeping smoothly from each output port into the 3 fermenting gourds
      const targetX = px === 0 ? 0.0 : px < 0 ? -3.05 : 3.05;
      const targetZ = px === 0 ? -0.35 : -1.45;
      addPart(
        root,
        cachedGeo(`ind_ref_out_curve_${px}`, () => {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(px, 0.54, -5.0),
            new THREE.Vector3((px + targetX) * 0.5, 0.78, (-5.0 + targetZ) * 0.5),
            new THREE.Vector3(targetX, 1.05, targetZ),
          ]);
          return new THREE.TubeGeometry(curve, 8, 0.24, 8, false);
        }),
        vineMat,
        0,
        0,
        0
      );
    }
    // Grounded South (+Z) input manifold spanning full x = -2.5, +2.5 ports at PIPE_CENTER_Y = 0.54
    addPart(root, cachedGeo('ind_ref_mani_s', () => new THREE.CylinderGeometry(0.32, 0.32, 6.2, 10)), darkWoodMat, 0, 0.54, 5.0, 0, 0, Math.PI * 0.5);
    for (const px of [-2.5, 2.5]) {
      addPart(root, cachedGeo('ind_ref_port_cradle', () => new THREE.DodecahedronGeometry(0.56, 0)), stoneMat, px, 0.24, 5.0, 0, px, 0, 1.1, 0.55, 1.1);
      addPart(root, cachedGeo('ind_ref_port_ring', () => new THREE.TorusGeometry(0.36, 0.08, 6, 10)), copperMat, px, 0.54, 5.0, 0, 0, 0);
      const colX = px < 0 ? -3.35 : 3.35;
      addPart(
        root,
        cachedGeo(`ind_ref_in_curve_${px}`, () => {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(px, 0.54, 5.0),
            new THREE.Vector3((px + colX) * 0.5, 0.68, 4.15),
            new THREE.Vector3(colX, 0.92, 3.35),
          ]);
          return new THREE.TubeGeometry(curve, 8, 0.24, 8, false);
        }),
        vineMat,
        0,
        0,
        0
      );
    }

    normalizeIndBioModel(root, 4.72, 2.35, 4.72);
    const inner = root.children[0] as THREE.Group;

    // Rotating top copper-leaf vapor condenser wheel (`spinPart`) + status lamp
    const spinner = new THREE.Group();
    spinner.position.set(0, 5.2, 0.85);
    addPart(spinner, cachedGeo('ind_ref_hub', () => new THREE.CylinderGeometry(0.44, 0.44, 0.42, 10)), copperMat, 0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      addPart(spinner, cachedGeo('ind_ref_vane', () => new THREE.BoxGeometry(1.65, 0.14, 0.48)), bambooMat, Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, 0, -a, 0);
    }
    inner.add(spinner);

    const statusLamp = addPart(inner, cachedGeo('ind_ref_lamp', () => new THREE.SphereGeometry(0.36, 8, 6)), amberLensMat, 0, 5.75, 0.85);
    statusLamp.castShadow = false;
    root.userData.spinPart = spinner;
    root.userData.statusLamp = statusLamp;
    root.userData.isRefinery = true;
    return root;
  }

  // =========================================================================
  // 3. MUSHROOM-CAULDRON APOTHECARY (`chemical_plant`, 3x3 scaled 2.86x1.72x2.86)
  // =========================================================================
  if (variantItemId === 'chemical_plant') {
    const rootWoodMat = cachedMat('ind_chem_root', { color: 0x5c3d22, roughness: 0.86 });
    const cauldronMat = cachedMat('ind_chem_caul', { color: 0x3b4252, roughness: 0.65, metalness: 0.28 });
    const mossMat = cachedMat('ind_chem_moss', { color: 0x4d8b31, roughness: 0.84 });
    const brewMat = cachedMat('ind_chem_brew', {
      color: 0x2dd4bf,
      emissive: 0x0d9488,
      emissiveIntensity: 1.05,
      roughness: 0.2,
    });
    const flaskCyanMat = cachedMat('ind_chem_cyan', {
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.62,
      transparent: true,
      opacity: 0.84,
      roughness: 0.18,
    });
    const flaskVioletMat = cachedMat('ind_chem_violet', {
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 0.62,
      transparent: true,
      opacity: 0.84,
      roughness: 0.18,
    });
    const flaskAmberMat = cachedMat('ind_chem_amber', {
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.62,
      transparent: true,
      opacity: 0.84,
      roughness: 0.18,
    });
    const capMat = cachedMat('ind_chem_cap', { color: 0x9f1239, roughness: 0.66 });

    // Grounded mossy stone & root hearth ring (3x3 = 7.5m x 7.5m, zero flat slab!)
    addPart(root, cachedGeo('ind_chem_mound', () => new THREE.SphereGeometry(2.85, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45)), mossMat, 0, 0.0, 0, 0, 0, 0, 1.05, 0.42, 1.05);
    // Central bubbling stone-and-cast-iron apothecary cauldron
    addPart(root, cachedGeo('ind_chem_caul_g', () => new THREE.SphereGeometry(1.72, 14, 10)), cauldronMat, 0, 1.38, 0, 0, 0, 0, 1.0, 0.82, 1.0);
    addPart(root, cachedGeo('ind_chem_rim', () => new THREE.TorusGeometry(1.48, 0.22, 8, 16)), cauldronMat, 0, 2.28, 0, Math.PI * 0.5, 0, 0);
    const brew = addPart(root, cachedGeo('ind_chem_brew_g', () => new THREE.CylinderGeometry(1.36, 1.25, 0.18, 14)), brewMat, 0, 2.24, 0);
    brew.castShadow = false;

    // 3 Bubbling reagent flasks held in twisted root cradles around the cauldron
    const flaskSpecs: readonly [number, number, THREE.MeshStandardMaterial][] = [
      [-2.18, -1.35, flaskCyanMat],
      [2.18, -1.35, flaskVioletMat],
      [0.0, 2.35, flaskAmberMat],
    ];
    for (const [fx, fz, fMat] of flaskSpecs) {
      // Twisted root cradle gripping the flask
      addPart(root, cachedGeo('ind_chem_cradle', () => new THREE.CylinderGeometry(0.48, 0.72, 0.82, 8)), rootWoodMat, fx, 0.41, fz);
      const flask = addPart(root, cachedGeo('ind_chem_flask', () => new THREE.SphereGeometry(0.86, 12, 9)), fMat, fx, 1.48, fz);
      flask.castShadow = false;
      addPart(root, cachedGeo('ind_chem_neck', () => new THREE.CylinderGeometry(0.24, 0.32, 0.78, 8)), fMat, fx, 2.48, fz);
      // Spotted toadstool canopy cap sheltering each flask
      addPart(root, cachedGeo('ind_chem_mcap', () => new THREE.SphereGeometry(0.72, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55)), capMat, fx, 2.86, fz, 0, 0, 0, 1.1, 0.65, 1.1);
      // Curved vine tube bridging radially from flask neck into central cauldron
      const radialYaw = Math.atan2(fx, fz);
      const tube = addPart(
        root,
        cachedGeo('ind_chem_tube', () => new THREE.CylinderGeometry(0.13, 0.13, 1.48, 8)),
        mossMat,
        fx * 0.62,
        2.36,
        fz * 0.62
      );
      tube.rotation.order = 'YXZ';
      tube.rotation.set(Math.PI * 0.5 - 0.16, radialYaw, 0);
    }

    // Grounded corner living-vine feeder manifolds connecting all 4 (x = ±2.5, z = ±2.5, y = 0.54) fluid ports cleanly into the cauldron
    const chemVineMat = cachedMat('ind_ref_vine', { color: 0x4ca64c, roughness: 0.7 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * 2.5;
        const pz = sz * 2.5;
        addPart(
          root,
          cachedGeo(`ind_chem_port_feed_${sx}_${sz}`, () => {
            const curve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(px, 0.54, pz),
              new THREE.Vector3(px * 0.72, 0.64, pz * 0.66),
              new THREE.Vector3(sx * 1.15, 0.86, sz * 0.95),
            ]);
            return new THREE.TubeGeometry(curve, 7, 0.22, 8, false);
          }),
          chemVineMat,
          0,
          0,
          0
        );
      }
    }

    normalizeIndBioModel(root, 2.86, 1.72, 2.86);
    const inner = root.children[0] as THREE.Group;

    // Spinning wooden apothecary stir-paddle (`spinPart`) + status lamp
    const stirrer = new THREE.Group();
    stirrer.position.set(0, 2.65, 0);
    addPart(stirrer, cachedGeo('ind_chem_shaft', () => new THREE.CylinderGeometry(0.14, 0.14, 1.25, 8)), rootWoodMat, 0, 0, 0);
    addPart(stirrer, cachedGeo('ind_chem_blade', () => new THREE.BoxGeometry(1.75, 0.16, 0.34)), rootWoodMat, 0, -0.35, 0);
    addPart(stirrer, cachedGeo('ind_chem_bubble', () => new THREE.SphereGeometry(0.26, 8, 6)), brewMat, 0.55, -0.15, 0.2);
    inner.add(stirrer);

    const statusLamp = addPart(inner, cachedGeo('ind_chem_lamp', () => new THREE.SphereGeometry(0.28, 8, 6)), brewMat, 0, 3.45, 0);
    statusLamp.castShadow = false;
    root.userData.spinPart = stirrer;
    root.userData.statusLamp = statusLamp;
    root.userData.isChemPlant = true;
    return root;
  }

  // =========================================================================
  // 4. WHIRLING NAUTILUS SPORE-SPINNER (`centrifuge`, 3x3 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'centrifuge') {
    const shellMat = cachedMat('ind_cent_shell', { color: 0xd9f99d, roughness: 0.44 });
    const emeraldMat = cachedMat('ind_cent_em', { color: 0x15803d, roughness: 0.54 });
    const barkMat = cachedMat('ind_cent_bark', { color: 0x5c3d22, roughness: 0.85 });
    const mossMat = cachedMat('ind_cent_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const sporeCoreMat = cachedMat('ind_cent_core', {
      color: 0xa3e635,
      emissive: 0x65a30d,
      emissiveIntensity: 1.45,
      roughness: 0.22,
    });

    // Grounded mossy root tripod cradling the centrifuge (3x3 = 7.5m x 7.5m)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('ind_cent_root', () => new THREE.CylinderGeometry(0.24, 0.44, 2.05, 8)), barkMat, Math.cos(a) * 2.15, 0.96, Math.sin(a) * 2.15, Math.sin(a) * 0.52, 0, -Math.cos(a) * 0.52);
      addPart(root, cachedGeo('ind_cent_moss', () => new THREE.SphereGeometry(0.55, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, Math.cos(a) * 2.85, 0.02, Math.sin(a) * 2.85, 0, 0, 0, 1.15, 0.65, 1.15);
    }

    // Twin emerald-and-pearl spiral Nautilus shell chambers flanking the glowing core
    for (const sx of [-1.85, 1.85]) {
      addPart(root, cachedGeo('ind_cent_drum', () => new THREE.CylinderGeometry(1.38, 1.52, 2.25, 14)), emeraldMat, sx, 1.25, 0);
      addPart(root, cachedGeo('ind_cent_spiral_a', () => new THREE.TorusGeometry(1.12, 0.24, 8, 16)), shellMat, sx, 2.42, 0, Math.PI * 0.5, 0, 0);
      addPart(root, cachedGeo('ind_cent_spiral_b', () => new THREE.TorusGeometry(0.62, 0.2, 8, 14)), shellMat, sx, 2.58, 0, Math.PI * 0.5, 0, 0);
      addPart(root, cachedGeo('ind_cent_ring', () => new THREE.TorusGeometry(1.48, 0.14, 7, 16)), barkMat, sx, 1.15, 0, Math.PI * 0.5, 0, 0);
    }

    // Glowing lime-green uranium-spore crystal chamber in center
    const core = addPart(root, cachedGeo('ind_cent_crystal', () => new THREE.OctahedronGeometry(1.08, 1)), sporeCoreMat, 0, 1.85, 0, 0, 0, 0, 0.92, 1.48, 0.92);
    core.castShadow = false;
    addPart(root, cachedGeo('ind_cent_collar', () => new THREE.TorusGeometry(1.18, 0.16, 7, 14)), barkMat, 0, 0.72, 0, Math.PI * 0.5, 0, 0);

    // Fast-spinning spiral spore-vane rotor (`spinPart`) in native world meters
    const rotor = new THREE.Group();
    rotor.position.set(0, 3.15, 0);
    addPart(rotor, cachedGeo('ind_cent_hub', () => new THREE.CylinderGeometry(0.45, 0.52, 0.4, 10)), shellMat, 0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      addPart(rotor, cachedGeo('ind_cent_vane', () => new THREE.SphereGeometry(0.68, 8, 6)), sporeCoreMat, Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15, 0, -a, 0.25, 1.45, 0.26, 0.55);
    }
    root.add(rotor);

    const statusLamp = addPart(root, cachedGeo('ind_cent_lamp', () => new THREE.SphereGeometry(0.32, 8, 6)), sporeCoreMat, 0, 3.68, 0);
    statusLamp.castShadow = false;
    root.userData.spinPart = rotor;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 5. PITCHER-PLANT INLINE BOOSTER (`pump`, 1x2 native [1,1,1], 2.5m x 5.0m)
  // =========================================================================
  if (variantItemId === 'pump') {
    const pitcherMat = cachedMat('ind_pump_pitcher', { color: 0x2e8b3c, roughness: 0.58 });
    const bladderMat = cachedMat('ind_pump_bladder', {
      color: 0x4ade80,
      emissive: 0x15803d,
      emissiveIntensity: 0.38,
      roughness: 0.36,
    });
    const birchMat = cachedMat('ind_pump_birch', { color: 0xb47b44, roughness: 0.74 });
    const mossMat = cachedMat('ind_pump_moss', { color: 0x3f7d20, roughness: 0.86 });
    const leafMat = cachedMat('ind_pump_leaf', { color: 0x65a30d, roughness: 0.64 });

    // Grounded mossy root saddles at front & rear (y = 0, zero flat metal slab!)
    for (const sz of [-1.68, 1.68]) {
      addPart(root, cachedGeo('ind_pump_saddle', () => new THREE.SphereGeometry(0.62, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, 0, 0.0, sz, 0, 0, 0, 1.35, 0.65, 0.92);
    }
    // Flared mossy vine intake/output bells aligned with PIPE_CENTER_Y = 0.54 at z = ±2.36
    for (const sz of [-2.32, 2.32]) {
      addPart(root, cachedGeo('ind_pump_bell', () => new THREE.CylinderGeometry(0.46, 0.54, 0.38, 10)), pitcherMat, 0, 0.54, sz, Math.PI * 0.5, 0, 0);
      addPart(root, cachedGeo('ind_pump_ring_end', () => new THREE.TorusGeometry(0.48, 0.08, 6, 12)), birchMat, 0, 0.54, sz);
    }
    // Pulsing green pitcher-plant inline vine bladder spanning -Z..+Z (low enough at center for dewdrop window at y=1.02)
    addPart(root, cachedGeo('ind_pump_stem', () => new THREE.CylinderGeometry(0.36, 0.38, 4.45, 10)), pitcherMat, 0, 0.54, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('ind_pump_bulb', () => new THREE.SphereGeometry(0.76, 12, 9)), bladderMat, 0, 0.64, 0, 0, 0, 0, 1.05, 0.72, 1.95);
    // 3 Carved wooden compression rings cinching the botanical bladder
    for (const rz of [-1.05, 0.0, 1.05]) {
      addPart(root, cachedGeo('ind_pump_ring', () => new THREE.TorusGeometry(0.68, 0.09, 7, 14)), birchMat, 0, 0.64, rz, 0, 0, 0, 1.08, 0.82, 1);
    }
    // Directional hooded pitcher leaf pointing toward output (-Z)
    addPart(root, cachedGeo('ind_pump_hood', () => new THREE.SphereGeometry(0.48, 8, 6)), leafMat, 0, 1.02, -1.52, -0.35, 0, 0, 1.15, 0.32, 1.35);

    // Spinning wooden leaf-vane booster impeller behind the fluid window (`isPumpImpeller` + `spinPart`)
    const impeller = new THREE.Group();
    impeller.position.set(0, 1.24, 0.85);
    addPart(impeller, cachedGeo('ind_pump_imp_hub', () => new THREE.CylinderGeometry(0.16, 0.2, 0.22, 8)), birchMat, 0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      addPart(impeller, cachedGeo('ind_pump_imp_leaf', () => new THREE.SphereGeometry(0.28, 7, 5)), leafMat, Math.cos(a) * 0.32, 0.02, Math.sin(a) * 0.32, 0, -a, 0, 1.25, 0.26, 0.58);
    }
    root.add(impeller);
    root.userData.spinPart = impeller;
    root.userData.isPumpImpeller = true;
    return root;
  }

  // =========================================================================
  // 6. ANCIENT HEARTWOOD GLOW-SPORE CORE (`nuclear_reactor`, native 5x5 = 12.5m x 12.5m)
  // =========================================================================
  if (variantItemId === 'nuclear_reactor') {
    const heartwoodMat = cachedMat('ind_nuc_wood', { color: 0x4b2e17, roughness: 0.84 });
    const mossMat = cachedMat('ind_nuc_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const stoneMat = cachedMat('ind_nuc_stone', { color: 0x6b7280, roughness: 0.86 });
    const coreMat = cachedMat('ind_nuc_core', {
      color: 0x4ade80,
      emissive: 0x10b981,
      emissiveIntensity: 1.55,
      roughness: 0.18,
    });
    const sporeGlowMat = cachedMat('ind_nuc_spore', {
      color: 0xa7f3d0,
      emissive: 0x34d399,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.82,
      roughness: 0.2,
    });
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.42,
    });

    // Ring of ancient mossy stones & ember-root hearth basin at y = 0 (5x5 = 12.5m x 12.5m)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      addPart(root, cachedGeo('ind_nuc_stone', () => new THREE.DodecahedronGeometry(0.82, 0)), stoneMat, Math.cos(a) * 5.05, 0.54, Math.sin(a) * 5.05, 0, i * 0.5, 0, 1.2, 0.65, 1.0);
    }
    // 8 towering moss-ribbed ancient heartwood root arches cradling the crystalline chamber
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      addPart(root, cachedGeo('ind_nuc_buttress', () => new THREE.CylinderGeometry(0.42, 0.84, 4.9, 8)), heartwoodMat, cosA * 3.85, 2.72, sinA * 3.85, sinA * 0.30, 0, -cosA * 0.30);
      addPart(root, cachedGeo('ind_nuc_moss_rib', () => new THREE.SphereGeometry(0.75, 8, 6)), mossMat, cosA * 4.45, 0.58, sinA * 4.45, 0, 0, 0, 1.25, 0.72, 1.25);
    }
    // Crown ring uniting the ancient root ribs above the core
    addPart(root, cachedGeo('ind_nuc_crown', () => new THREE.TorusGeometry(3.05, 0.46, 9, 20)), heartwoodMat, 0, 4.95, 0, Math.PI * 0.5, 0, 0);
    addPart(root, cachedGeo('ind_nuc_crown_moss', () => new THREE.TorusGeometry(3.25, 0.34, 8, 18)), mossMat, 0, 5.28, 0, Math.PI * 0.5, 0, 0);

    // 4 Ground-level glowing ember-root heat coupling ports on N/E/S/W aligning with heat_pipe!
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      addPart(root, cachedGeo('ind_nuc_hport', () => new THREE.CylinderGeometry(0.38, 0.44, 1.55, 8)), heartwoodMat, cosA * 5.25, 0.44, sinA * 5.25, Math.PI * 0.5, 0, -a + Math.PI * 0.5);
      const hGlow = addPart(root, cachedGeo('ind_nuc_hvein', () => new THREE.BoxGeometry(0.36, 0.14, 1.45)), emberMat, cosA * 5.25, 0.62, sinA * 5.25, 0, -a + Math.PI * 0.5, 0);
      hGlow.castShadow = false;
    }

    // Inner thermal hearth bed beneath the crystal core (`hearthMesh` + `heatGlowMat`)
    const hearth = addPart(root, cachedGeo('ind_nuc_hearth', () => new THREE.CylinderGeometry(2.85, 3.15, 0.36, 16)), emberMat, 0, 0.22, 0);
    hearth.castShadow = false;

    // Pulsing luminous emerald crystalline Heartwood Core (`nuclearCore`, native 5x5 [1,1,1])
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 2.95, 0);
    const crystal = addPart(coreGroup, cachedGeo('ind_nuc_crystal', () => new THREE.OctahedronGeometry(2.05, 1)), coreMat, 0, 0, 0, 0, 0, 0, 0.92, 1.24, 0.92);
    crystal.castShadow = false;
    const halo = addPart(coreGroup, cachedGeo('ind_nuc_halo', () => new THREE.IcosahedronGeometry(2.55, 1)), sporeGlowMat, 0, 0.12, 0);
    halo.castShadow = false;
    root.add(coreGroup);

    const statusLamp = addPart(root, cachedGeo('ind_nuc_lamp', () => new THREE.SphereGeometry(0.45, 8, 6)), coreMat, 0, 5.55, 0);
    statusLamp.castShadow = false;
    root.userData.nuclearCore = coreGroup;
    root.userData.heatGlowMat = emberMat;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 7. HOT-SPRING THERMAL MOSS KETTLE (`heat_exchanger`, 3x2 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'heat_exchanger') {
    const basaltMat = cachedMat('ind_hx_basalt', { color: 0x44403c, roughness: 0.88 });
    const mossMat = cachedMat('ind_hx_moss', { color: 0x4d8b31, roughness: 0.84 });
    const bambooMat = cachedMat('ind_hx_bamboo', { color: 0x65a30d, roughness: 0.68 });
    const springWaterMat = cachedMat('ind_hx_water', {
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.72,
      roughness: 0.18,
    });
    const steamMat = cachedMat('ind_hx_steam', {
      color: 0xf0fdfa,
      emissive: 0x99f6e4,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.76,
      roughness: 0.24,
    });
    const heatGlowMat = new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xea580c,
      emissiveIntensity: 0.45,
      roughness: 0.38,
    });

    // Sculpted basalt thermal hot-spring basin seated directly on bare ground (3x2 = 7.5m x 5.0m)
    addPart(root, cachedGeo('ind_hx_basin', () => new THREE.CylinderGeometry(2.65, 3.05, 1.18, 14)), basaltMat, 0, 0.59, 0, 0, 0, 0, 1.18, 1.0, 0.74);
    // Warm mossy stone boulders hugging the rim
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      addPart(root, cachedGeo('ind_hx_rock', () => new THREE.DodecahedronGeometry(0.54, 0)), i % 2 === 0 ? basaltMat : mossMat, Math.cos(a) * 3.05, 0.44, Math.sin(a) * 1.92, 0, i * 0.7, 0, 1.18, 0.72, 1.0);
    }
    // Glowing steaming turquoise hot-spring pool surface
    const pool = addPart(root, cachedGeo('ind_hx_pool', () => new THREE.CylinderGeometry(2.35, 2.35, 0.16, 14)), springWaterMat, 0, 1.15, 0, 0, 0, 0, 1.14, 1.0, 0.68);
    pool.castShadow = false;
    // Glowing amber thermal moss veins ringing the outer basalt kettle (`heatGlowMat` + `hearthMesh`)
    const thermalRing = addPart(root, cachedGeo('ind_hx_vein', () => new THREE.TorusGeometry(2.74, 0.19, 7, 18)), heatGlowMat, 0, 0.82, 0, Math.PI * 0.5, 0, 0, 1.16, 0.74, 1.0);
    thermalRing.castShadow = false;
    // Steaming ringed bamboo flue & rising animated steam puffs on North side (-Z)
    addPart(root, cachedGeo('ind_hx_flue', () => new THREE.CylinderGeometry(0.42, 0.56, 2.35, 10)), bambooMat, 0, 1.85, -1.25);
    const puffGeo = cachedGeo('ind_hx_puff', () => new THREE.SphereGeometry(0.52, 9, 7));
    const steamPuffs: THREE.Mesh[] = [];
    for (let pi = 0; pi < 3; pi++) {
      const puff = addPart(root, puffGeo, steamMat, 0, 3.08, -1.25);
      puff.castShadow = false;
      puff.userData.puffBaseX = 0;
      puff.userData.puffBaseY = 3.08;
      puff.userData.puffBaseZ = -1.25;
      steamPuffs.push(puff);
    }
    root.userData.steamPuffs = steamPuffs;
    // West & East bamboo water ports + South (+Z) glowing ember-root heat coupling port
    for (const sx of [-3.28, 3.28]) {
      addPart(root, cachedGeo('ind_hx_port', () => new THREE.CylinderGeometry(0.38, 0.44, 0.78, 10)), bambooMat, sx, 0.56, 0.65, 0, 0, Math.PI * 0.5);
    }
    addPart(root, cachedGeo('ind_hx_hstub', () => new THREE.CylinderGeometry(0.32, 0.4, 0.95, 8)), basaltMat, 0, 0.22, 2.12, Math.PI * 0.5, 0, 0);
    const hGlowStub = addPart(root, cachedGeo('ind_hx_hglow', () => new THREE.BoxGeometry(0.32, 0.14, 0.92)), heatGlowMat, 0, 0.38, 2.12);
    hGlowStub.castShadow = false;

    root.userData.heatGlowMat = heatGlowMat;
    return root;
  }

  // =========================================================================
  // 8. VOLCANIC COMPOST KILN TOWER (`heating_tower`, 3x3 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'heating_tower') {
    const clayMat = cachedMat('ind_ht_clay', { color: 0x9a4c2a, roughness: 0.84 });
    const stoneMat = cachedMat('ind_ht_stone', { color: 0x57534e, roughness: 0.88 });
    const mossMat = cachedMat('ind_ht_moss', { color: 0x4d8b31, roughness: 0.84 });
    const barkMat = cachedMat('ind_ht_bark', { color: 0x5c3a1e, roughness: 0.86 });
    const heatGlowMat = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      emissive: 0xf97316,
      emissiveIntensity: 0.55,
      roughness: 0.36,
    });

    // Tapered earthen stone-and-clay kiln chimney seated directly on grass (3x3 = 7.5m x 7.5m)
    addPart(root, cachedGeo('ind_ht_base', () => new THREE.CylinderGeometry(2.35, 2.88, 1.38, 12)), stoneMat, 0, 0.69, 0);
    addPart(root, cachedGeo('ind_ht_chimney', () => new THREE.CylinderGeometry(1.38, 2.15, 2.75, 12)), clayMat, 0, 2.55, 0);
    addPart(root, cachedGeo('ind_ht_rim', () => new THREE.TorusGeometry(1.48, 0.24, 8, 16)), stoneMat, 0, 3.92, 0, Math.PI * 0.5, 0, 0);
    // 4 Mossy diagonal root buttresses + 4 ground-level ember-root heat couplings (N/E/S/W)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const da = a + Math.PI / 4;
      addPart(root, cachedGeo('ind_ht_but', () => new THREE.CylinderGeometry(0.32, 0.52, 2.08, 8)), barkMat, Math.cos(da) * 2.42, 1.18, Math.sin(da) * 2.42, Math.sin(da) * 0.38, 0, -Math.cos(da) * 0.38);
      addPart(root, cachedGeo('ind_ht_moss', () => new THREE.SphereGeometry(0.62, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, Math.cos(da) * 2.95, 0.02, Math.sin(da) * 2.95, 0, 0, 0, 1.15, 0.65, 1.15);
      // Cardinal ember-root heat port
      addPart(root, cachedGeo('ind_ht_port', () => new THREE.CylinderGeometry(0.32, 0.4, 1.25, 8)), barkMat, Math.cos(a) * 3.15, 0.22, Math.sin(a) * 3.15, Math.PI * 0.5, 0, -a + Math.PI * 0.5);
      const pGlow = addPart(root, cachedGeo('ind_ht_pglow', () => new THREE.BoxGeometry(0.32, 0.14, 1.15)), heatGlowMat, Math.cos(a) * 3.15, 0.38, Math.sin(a) * 3.15, 0, -a + Math.PI * 0.5, 0);
      pGlow.castShadow = false;
    }
    // Glowing amber compost hearth grate on front (-Z) + glowing kiln crown ember vent
    const grate = addPart(root, cachedGeo('ind_ht_grate', () => new THREE.BoxGeometry(1.45, 0.92, 0.42)), heatGlowMat, 0, 0.85, -2.55);
    grate.castShadow = false;
    const crownEmber = addPart(root, cachedGeo('ind_ht_crown', () => new THREE.CylinderGeometry(1.18, 1.05, 0.34, 12)), heatGlowMat, 0, 3.96, 0);
    crownEmber.castShadow = false;

    root.userData.heatGlowMat = heatGlowMat;
    return root;
  }

  // =========================================================================
  // 9. STARLIGHT LOTUS BIO-REACTOR (`fusion_reactor`, 6x6 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'fusion_reactor') {
    const basaltMat = cachedMat('ind_fr_basalt', { color: 0x334155, roughness: 0.78 });
    const mossMat = cachedMat('ind_fr_moss', { color: 0x2f7d32, roughness: 0.82 });
    const petalOuterMat = cachedMat('ind_fr_petal_o', {
      color: 0x7e22ce,
      emissive: 0x581c87,
      emissiveIntensity: 0.42,
      roughness: 0.42,
    });
    const petalInnerMat = cachedMat('ind_fr_petal_i', {
      color: 0xe879f9,
      emissive: 0xc026d3,
      emissiveIntensity: 0.85,
      roughness: 0.28,
    });
    const plasmaCoreMat = cachedMat('ind_fr_core', {
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.7,
      roughness: 0.16,
    });

    // Grounded 8-petal basalt & emerald-moss lotus sanctuary (6x6 = 15.0m x 15.0m, zero flat slab!)
    addPart(root, cachedGeo('ind_fr_ring', () => new THREE.TorusGeometry(5.35, 1.05, 9, 24)), basaltMat, 0, 0.62, 0, Math.PI * 0.5, 0, 0, 1, 1, 0.56);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Carved basalt petal buttresses anchoring cleanly at y = 0
      addPart(root, cachedGeo('ind_fr_but', () => new THREE.SphereGeometry(1.85, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), basaltMat, cosA * 5.45, 0.24, sinA * 5.45, 0, -a, 0, 1.32, 0.72, 0.88);
      // Lush moss shoulder cushions between petals
      const ma = a + Math.PI / 8;
      addPart(root, cachedGeo('ind_fr_moss', () => new THREE.SphereGeometry(1.15, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, Math.cos(ma) * 6.35, 0.02, Math.sin(ma) * 6.35, 0, 0, 0, 1.25, 0.72, 1.25);
      // Outer violet-magenta cupped lotus petals curving skyward
      addPart(root, cachedGeo('ind_fr_opetal', () => new THREE.SphereGeometry(2.05, 10, 8)), petalOuterMat, cosA * 3.85, 2.75, sinA * 3.85, sinA * 0.65, -a, -cosA * 0.65, 1.28, 0.34, 0.78);
    }

    // Pulsing Starlight Lotus Core (`nuclearCore`)
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 3.65, 0);
    const orb = addPart(coreGroup, cachedGeo('ind_fr_orb', () => new THREE.IcosahedronGeometry(2.05, 2)), plasmaCoreMat, 0, 0, 0);
    orb.castShadow = false;
    // Inner luminous magenta-cyan lotus crown petals
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = addPart(coreGroup, cachedGeo('ind_fr_ipetal', () => new THREE.SphereGeometry(1.28, 9, 7)), petalInnerMat, Math.cos(a) * 2.25, -0.35, Math.sin(a) * 2.25, Math.sin(a) * 0.5, -a, -Math.cos(a) * 0.5, 1.22, 0.3, 0.68);
      p.castShadow = false;
    }
    root.add(coreGroup);

    // Orbiting crystalline stamen ring (`spinPart`) with 6 luminous stamen nodes so orbital spin is visibly distinct
    const stamenRing = new THREE.Group();
    stamenRing.position.set(0, 3.65, 0);
    stamenRing.rotation.x = 0.14;
    const ringMesh = addPart(stamenRing, cachedGeo('ind_fr_sring', () => new THREE.TorusGeometry(3.25, 0.16, 8, 24)), plasmaCoreMat, 0, 0, 0, Math.PI * 0.5, 0, 0);
    ringMesh.castShadow = false;
    const stamenNodeGeo = cachedGeo('ind_fr_snode', () => new THREE.OctahedronGeometry(0.38, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const node = addPart(stamenRing, stamenNodeGeo, petalInnerMat, Math.cos(a) * 3.25, 0, Math.sin(a) * 3.25);
      node.castShadow = false;
    }
    root.add(stamenRing);

    const statusLamp = addPart(root, cachedGeo('ind_fr_lamp', () => new THREE.SphereGeometry(0.46, 8, 6)), plasmaCoreMat, 0, 6.25, 0);
    statusLamp.castShadow = false;
    root.userData.nuclearCore = coreGroup;
    root.userData.spinPart = stamenRing;
    root.userData.statusLamp = statusLamp;
    return root;
  }

  // =========================================================================
  // 10. BIOLUMINESCENT JELLYFISH PLASMA TURBINE (`fusion_generator`, 3x5 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'fusion_generator') {
    const coralTimberMat = cachedMat('ind_fg_timber', { color: 0x6b4423, roughness: 0.8 });
    const mossMat = cachedMat('ind_fg_moss', { color: 0x2e7d32, roughness: 0.82 });
    const jellyBellMat = cachedMat('ind_fg_bell', {
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.92,
      transparent: true,
      opacity: 0.84,
      roughness: 0.2,
    });
    const jellyAccentMat = cachedMat('ind_fg_accent', {
      color: 0xf472b6,
      emissive: 0xdb2777,
      emissiveIntensity: 1.05,
      roughness: 0.25,
    });
    const coilMat = cachedMat('ind_fg_coil', {
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.35,
      roughness: 0.22,
    });

    // Woven timber-and-moss cradle runners grounded at y = 0 (3x5 = 7.5m x 12.5m, zero flat slab!)
    for (const sx of [-2.45, 2.45]) {
      addPart(root, cachedGeo('ind_fg_runner', () => new THREE.CylinderGeometry(0.28, 0.34, 10.8, 8)), coralTimberMat, sx, 0.32, 0, Math.PI * 0.5, 0, 0);
    }
    for (const sz of [-4.2, -1.4, 1.4, 4.2]) {
      addPart(root, cachedGeo('ind_fg_rib', () => new THREE.TorusGeometry(2.45, 0.22, 8, 16, Math.PI)), coralTimberMat, 0, 0.28, sz);
      addPart(root, cachedGeo('ind_fg_moss', () => new THREE.SphereGeometry(0.65, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, -2.75, 0.02, sz, 0, 0, 0, 1.0, 0.68, 1.25);
      addPart(root, cachedGeo('ind_fg_moss', () => new THREE.SphereGeometry(0.65, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, 2.75, 0.02, sz, 0, 0, 0, 1.0, 0.68, 1.25);
    }
    // 3 Translucent bioluminescent Jellyfish Bell Pods lined along Z
    for (const jz of [-3.35, 0.0, 3.35]) {
      const bell = addPart(root, cachedGeo('ind_fg_bell_g', () => new THREE.SphereGeometry(1.75, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6)), jellyBellMat, 0, 1.85, jz, 0, 0, 0, 1.15, 0.92, 0.92);
      bell.castShadow = false;
      const coreGlow = addPart(root, cachedGeo('ind_fg_jcore', () => new THREE.SphereGeometry(0.88, 10, 8)), jellyAccentMat, 0, 1.65, jz);
      coreGlow.castShadow = false;
      // Trailing glowing plasma-tentacles dipping toward the intake cradle
      for (const tx of [-0.75, 0, 0.75]) {
        const tent = addPart(root, cachedGeo('ind_fg_tent', () => new THREE.CylinderGeometry(0.11, 0.06, 1.15, 6)), jellyAccentMat, tx, 0.85, jz);
        tent.castShadow = false;
      }
    }

    // Spinning axial bioluminescent plasma coil turbine (`flywheel` + `flywheelAxisZ: true`)
    const flywheel = new THREE.Group();
    flywheel.position.set(0, 1.65, -5.25);
    addPart(flywheel, cachedGeo('ind_fg_fw_ring', () => new THREE.TorusGeometry(1.38, 0.18, 8, 18)), coilMat, 0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      addPart(flywheel, cachedGeo('ind_fg_fw_spoke', () => new THREE.BoxGeometry(2.65, 0.16, 0.22)), coralTimberMat, 0, 0, 0, 0, 0, a);
    }
    addPart(flywheel, cachedGeo('ind_fg_fw_hub', () => new THREE.SphereGeometry(0.45, 10, 8)), jellyAccentMat, 0, 0, 0);
    root.add(flywheel);
    root.userData.flywheel = flywheel;
    root.userData.flywheelAxisZ = true;
    return root;
  }

  // =========================================================================
  // 11. LIVING BRIAR & MOSSY COBBLE BASTION (`stone_wall`, 1x1 native [1,1,1])
  // Symmetric 4-way bastion (~1.92m x 1.92m) pairing seamlessly with wallConnectorBioGeo
  // =========================================================================
  if (variantItemId === 'stone_wall') {
    const stoneMat = cachedMat('ind_wall_stone', { color: 0x8c8275, roughness: 0.88 });
    const stoneWarmMat = cachedMat('ind_wall_stone_w', { color: 0xa19585, roughness: 0.86 });
    const hedgeMat = cachedMat('ind_wall_hedge', { color: 0x2f7d32, roughness: 0.82 });
    const briarMat = cachedMat('ind_wall_briar', { color: 0x4d7c0f, roughness: 0.78 });
    const roseMat = cachedMat('ind_wall_rose', { color: 0xfda4af, roughness: 0.56 });

    // Cohesive 4-way symmetric mossy river-stone corner bastion footing (pairs smoothly N-S & E-W)
    addPart(root, cachedGeo('ind_wall_core_stone', () => new THREE.CylinderGeometry(0.84, 0.96, 0.52, 8)), stoneMat, 0, 0.26, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      addPart(
        root,
        cachedGeo('ind_wall_cobble_b', () => new THREE.DodecahedronGeometry(0.44, 0)),
        i % 2 === 0 ? stoneWarmMat : stoneMat,
        Math.cos(a) * 0.58,
        0.34,
        Math.sin(a) * 0.58,
        0,
        i * 0.8,
        0,
        1.12,
        0.78,
        1.12
      );
    }
    // Dense domed thorny living meadow briar crown
    addPart(root, cachedGeo('ind_wall_bush_core', () => new THREE.DodecahedronGeometry(0.76, 1)), hedgeMat, 0, 1.02, 0, 0, 0.3, 0, 1.14, 0.96, 1.14);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      addPart(root, cachedGeo('ind_wall_bush_lobe', () => new THREE.DodecahedronGeometry(0.48, 1)), i % 2 === 0 ? briarMat : hedgeMat, Math.cos(a) * 0.52, 0.96 + (i % 2) * 0.08, Math.sin(a) * 0.52);
    }
    // Delicate pale meadow wild-rose buds perched atop the briar crown
    for (const [rx, rz] of [
      [-0.46, 0.34],
      [0.44, -0.32],
      [0.05, 0.48],
    ]) {
      addPart(root, cachedGeo('ind_wall_rose_g', () => new THREE.SphereGeometry(0.14, 7, 5)), roseMat, rx, 1.56, rz);
    }
    return root;
  }

  // =========================================================================
  // 12. RETRACTING VINE-TRELLIS BIRCH GATE (`gate`, 1x1 native [1,1,1])
  // Tall rail-clearance archway (lintel at y=4.66m, bottom clearance 4.50m > 4.36m Bio Caterpillar Loco!)
  // =========================================================================
  if (variantItemId === 'gate') {
    const birchMat = cachedMat('ind_gate_birch', { color: 0xe7dfd1, roughness: 0.72 });
    const barkMat = cachedMat('ind_gate_bark', { color: 0x6b4423, roughness: 0.84 });
    const mossMat = cachedMat('ind_gate_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const vineMat = cachedMat('ind_gate_vine', { color: 0x65a30d, roughness: 0.74 });
    const lanternMat = cachedMat('ind_gate_lantern', {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.28,
    });

    // Twin tall mossy oak/birch gateposts grounded directly on grass (y = 0..4.64m)
    for (const px of [-1.02, 1.02]) {
      addPart(root, cachedGeo('ind_gate_post_tall', () => new THREE.CylinderGeometry(0.22, 0.30, 4.64, 8)), barkMat, px, 2.32, 0);
      addPart(root, cachedGeo('ind_gate_pmoss', () => new THREE.SphereGeometry(0.38, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, px, 0.02, 0, 0, 0, 0, 1.05, 0.72, 1.25);
      // Climbing vine rings spiraling up each gatepost
      for (const vy of [1.55, 2.85, 4.10]) {
        addPart(root, cachedGeo('ind_gate_vine_ring', () => new THREE.TorusGeometry(0.26, 0.055, 6, 10)), vineMat, px, vy, 0, Math.PI * 0.5 + 0.22, 0, px > 0 ? 0.2 : -0.2);
      }
      // Compact upper corner knee-braces tucked near the posts (bottom >= 4.38m, clear of 4.36m Bio Locomotive!)
      addPart(root, cachedGeo('ind_gate_brace', () => new THREE.BoxGeometry(0.14, 0.36, 0.16)), barkMat, px * 0.86, 4.50, 0, 0, 0, px > 0 ? 0.72 : -0.72);
    }
    // High overhead leafy vine-draped timber arch (bottom edge y = 4.50m -> full Bio Locomotive rail clearance!)
    addPart(root, cachedGeo('ind_gate_lintel', () => new THREE.CylinderGeometry(0.16, 0.16, 2.44, 8)), barkMat, 0, 4.66, 0, 0, 0, Math.PI * 0.5);
    for (const vx of [-0.68, 0, 0.68]) {
      addPart(root, cachedGeo('ind_gate_archleaf', () => new THREE.SphereGeometry(0.32, 7, 5)), mossMat, vx, 4.84, 0, 0, 0, 0, 1.35, 0.55, 0.85);
    }
    // Warm meadow beacon lantern perched cleanly atop the archway crown (never obstructs train clearance!)
    const gateGlow = addPart(root, cachedGeo('ind_gate_glow', () => new THREE.SphereGeometry(0.17, 8, 6)), lanternMat, 0, 5.06, 0);
    gateGlow.castShadow = false;

    // Retractable sliding birch-slat & climbing-vine trellis leaf (`userData.gateLeaf`)
    const gateLeaf = new THREE.Group();
    for (const sx of [-0.54, -0.18, 0.18, 0.54]) {
      addPart(gateLeaf, cachedGeo('ind_gate_slat', () => new THREE.CylinderGeometry(0.085, 0.095, 1.44, 7)), birchMat, sx, 0.74, 0);
    }
    for (const ry of [0.38, 1.10]) {
      addPart(gateLeaf, cachedGeo('ind_gate_rail', () => new THREE.BoxGeometry(1.56, 0.12, 0.18)), barkMat, 0, ry, 0);
    }
    addPart(gateLeaf, cachedGeo('ind_gate_diag', () => new THREE.BoxGeometry(1.52, 0.12, 0.22)), vineMat, 0, 0.74, 0, 0, 0, 0.42);
    root.add(gateLeaf);
    root.userData.gateLeaf = gateLeaf;
    return root;
  }

  // =========================================================================
  // 13. CAMOUFLAGED PUFFBALL SPORE-POPPER (`land_mine`, 1x1 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'land_mine') {
    const cloverMat = cachedMat('ind_mine_clover', { color: 0x3f7d20, roughness: 0.88 });
    const puffMat = cachedMat('ind_mine_puff', { color: 0xd6cfc2, roughness: 0.78 });
    const sporeTipMat = cachedMat('ind_mine_tip', {
      color: 0xfde047,
      emissive: 0xeab308,
      emissiveIntensity: 0.78,
      roughness: 0.34,
    });

    // Low camouflaged meadow clover tuft hugging the ground (y = 0)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      addPart(root, cachedGeo('ind_mine_leaf', () => new THREE.SphereGeometry(0.32, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5)), cloverMat, Math.cos(a) * 0.48, 0.01, Math.sin(a) * 0.48, 0, a, 0, 1.25, 0.42, 0.92);
    }
    // Plump camouflaged puffball spore-popper dome
    addPart(root, cachedGeo('ind_mine_dome', () => new THREE.SphereGeometry(0.56, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)), puffMat, 0, 0.06, 0, 0, 0, 0, 1.12, 0.72, 1.12);
    // Tiny glowing golden sneeze-spore vent at crown
    const vent = addPart(root, cachedGeo('ind_mine_vent', () => new THREE.CylinderGeometry(0.14, 0.2, 0.14, 8)), sporeTipMat, 0, 0.44, 0);
    vent.castShadow = false;
    return root;
  }

  // =========================================================================
  // 14. PINECONE-MORTAR SEED-POD LAUNCHER (`rocket_turret`, 3x3 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'rocket_turret') {
    const barkMat = cachedMat('ind_rt_bark', { color: 0x6b4423, roughness: 0.84 });
    const mossMat = cachedMat('ind_rt_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const stoneMat = cachedMat('ind_rt_stone', { color: 0x78716c, roughness: 0.88 });
    const pineconeMat = cachedMat('ind_rt_cone', { color: 0x92400e, roughness: 0.74 });
    const brassBandMat = cachedMat('ind_rt_band', { color: 0xb45309, roughness: 0.42, metalness: 0.45 });
    const tipMat = cachedMat('ind_rt_tip', {
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.72,
      roughness: 0.32,
    });
    const leafMat = cachedMat('ind_rt_leaf', { color: 0x65a30d, roughness: 0.68 });

    // Grounded mossy root-and-cobble pedestal (3x3 = 7.5m x 7.5m, zero flat slab!)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addPart(root, cachedGeo('ind_rt_stone', () => new THREE.DodecahedronGeometry(0.58, 0)), i % 2 === 0 ? stoneMat : mossMat, Math.cos(a) * 2.45, 0.34, Math.sin(a) * 2.45, 0, i * 0.7, 0, 1.2, 0.65, 1.0);
    }
    addPart(root, cachedGeo('ind_rt_stump', () => new THREE.CylinderGeometry(1.65, 2.25, 1.25, 12)), barkMat, 0, 0.62, 0);
    addPart(root, cachedGeo('ind_rt_collar', () => new THREE.TorusGeometry(1.68, 0.24, 7, 16)), mossMat, 0, 1.18, 0, Math.PI * 0.5, 0, 0);

    // Rotating organic hollowed-oak quad pinecone pod launcher (`turret` + `isSentryTurret`)
    const turret = new THREE.Group();
    turret.position.set(0, 1.35, 0);
    // Sculpted tapered hollowed-oak drum housing + mossy shoulder cowl + coaxial brass binding hoops (aligned upward-forward toward -Z!)
    addPart(turret, cachedGeo('ind_rt_housing', () => new THREE.CylinderGeometry(1.18, 1.36, 2.35, 12)), barkMat, 0, 0.92, 0.12, -Math.PI * 0.5 + 0.14, 0, 0);
    addPart(turret, cachedGeo('ind_rt_cowl', () => new THREE.SphereGeometry(1.32, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, 0, 1.18, 0.36, 0.14, 0, 0, 1.08, 0.72, 1.18);
    for (const hz of [-0.55, 0.65]) {
      addPart(turret, cachedGeo('ind_rt_hoop', () => new THREE.TorusGeometry(1.26, 0.09, 7, 16)), brassBandMat, 0, 0.92 - (hz - 0.12) * 0.14, hz, 0.14, 0, 0);
    }
    // Flanking curved oak-leaf cheek shields
    for (const sx of [-1.42, 1.42]) {
      addPart(turret, cachedGeo('ind_rt_shield', () => new THREE.SphereGeometry(0.98, 9, 7)), leafMat, sx, 0.95, 0.05, 0, 0, sx > 0 ? -0.28 : 0.28, 0.32, 1.18, 1.42);
    }
    // 4 Angled bamboo mortar tubes loaded with glowing-tipped pinecones pointing -Z
    const tubeCoords: readonly [number, number][] = [
      [-0.58, 1.44],
      [0.58, 1.44],
      [-0.58, 0.76],
      [0.58, 0.76],
    ];
    for (const [tx, ty] of tubeCoords) {
      addPart(turret, cachedGeo('ind_rt_tube', () => new THREE.CylinderGeometry(0.32, 0.36, 2.45, 10)), barkMat, tx, ty, -0.58, -Math.PI * 0.5 + 0.22, 0, 0);
      addPart(turret, cachedGeo('ind_rt_pine', () => new THREE.ConeGeometry(0.28, 0.78, 8)), pineconeMat, tx, ty + 0.3, -1.88, -Math.PI * 0.5 + 0.22, 0, 0);
      const glow = addPart(turret, cachedGeo('ind_rt_glow', () => new THREE.SphereGeometry(0.16, 7, 5)), tipMat, tx, ty + 0.38, -2.25);
      glow.castShadow = false;
    }
    root.add(turret);
    root.userData.turret = turret;
    root.userData.isSentryTurret = true;
    return root;
  }

  // =========================================================================
  // 15. STORM-ORCHID ELECTRIC ARC SPIRE (`tesla_turret`, 4x4 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'tesla_turret') {
    const bulbMat = cachedMat('ind_tt_bulb', { color: 0x5b4785, roughness: 0.7 });
    const mossMat = cachedMat('ind_tt_moss', { color: 0x2e7d32, roughness: 0.84 });
    const petalMat = cachedMat('ind_tt_petal', {
      color: 0xa855f7,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.58,
      roughness: 0.36,
    });
    const tendrilMat = cachedMat('ind_tt_tendril', { color: 0x6d28d9, roughness: 0.54 });
    const copperCoilMat = cachedMat('ind_tt_coil', { color: 0xd97706, roughness: 0.36, metalness: 0.5 });
    const orbMat = cachedMat('ind_tt_orb', {
      color: 0x38bdf8,
      emissive: 0x818cf8,
      emissiveIntensity: 1.75,
      roughness: 0.14,
    });

    // Grounded fluted luminous-violet orchid bulb base anchored by coiled storm-roots (4x4 = 10.0m x 10.0m)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('ind_tt_root', () => new THREE.CylinderGeometry(0.32, 0.56, 2.25, 8)), tendrilMat, Math.cos(a) * 2.75, 1.05, Math.sin(a) * 2.75, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      addPart(root, cachedGeo('ind_tt_moss', () => new THREE.SphereGeometry(0.85, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, Math.cos(a) * 3.55, 0.02, Math.sin(a) * 3.55, 0, 0, 0, 1.15, 0.65, 1.15);
    }
    addPart(root, cachedGeo('ind_tt_base', () => new THREE.SphereGeometry(2.35, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), bulbMat, 0, 0.04, 0, 0, 0, 0, 1.08, 1.15, 1.08);
    addPart(root, cachedGeo('ind_tt_stalk', () => new THREE.CylinderGeometry(0.68, 1.15, 2.55, 10)), tendrilMat, 0, 2.65, 0);

    // Rotating Storm-Orchid blossom head (`turret` + `isSentryTurret`)
    const turret = new THREE.Group();
    turret.position.set(0, 3.65, 0);
    // 5 flared bioluminescent violet orchid petals opening forward toward -Z
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      addPart(turret, cachedGeo('ind_tt_opetal', () => new THREE.SphereGeometry(1.45, 10, 8)), petalMat, Math.cos(a) * 1.48, 0.45 + Math.sin(a) * 1.15, -0.35, -0.35, 0, a, 1.25, 0.3, 0.85);
    }
    // 3 crackling coiled focus tendrils wrapped with helical copper coil rings around the radiant stamen orb (-Z)
    const coilGeo = cachedGeo('ind_tt_prong_coil', () => new THREE.TorusGeometry(0.25, 0.06, 6, 12));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const px = Math.cos(a) * 0.92;
      const py = 0.55 + Math.sin(a) * 0.78;
      addPart(turret, cachedGeo('ind_tt_prong', () => new THREE.CylinderGeometry(0.14, 0.24, 2.35, 8)), tendrilMat, px, py, -1.55, Math.PI * 0.5, 0, 0);
      addPart(turret, coilGeo, copperCoilMat, px, py, -1.05, 0.24, 0, 0);
      addPart(turret, coilGeo, copperCoilMat, px, py, -1.75, -0.24, 0, 0);
    }
    const orb = addPart(turret, cachedGeo('ind_tt_stamen', () => new THREE.IcosahedronGeometry(0.95, 1)), orbMat, 0, 0.55, -1.85);
    orb.castShadow = false;
    const halo = addPart(turret, cachedGeo('ind_tt_halo', () => new THREE.TorusGeometry(1.38, 0.1, 7, 18)), orbMat, 0, 0.55, -1.45);
    halo.castShadow = false;
    root.add(turret);
    root.userData.turret = turret;
    root.userData.isSentryTurret = true;
    return root;
  }

  // =========================================================================
  // 16. GIANT ACORN-CATAPULT & BAMBOO CANNON (`artillery_turret`, 3x3 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'artillery_turret') {
    const stoneMat = cachedMat('ind_at_stone', { color: 0x7c746a, roughness: 0.88 });
    const mossMat = cachedMat('ind_at_moss', { color: 0x3f8c3a, roughness: 0.84 });
    const bambooMat = cachedMat('ind_at_bamboo', { color: 0x65a30d, roughness: 0.66 });
    const ironwoodMat = cachedMat('ind_at_wood', { color: 0x5c3a1e, roughness: 0.82 });
    const brassBandMat = cachedMat('ind_at_brass', { color: 0xb45309, roughness: 0.42, metalness: 0.45 });
    const acornMat = cachedMat('ind_at_acorn', { color: 0xa16207, roughness: 0.52 });

    // Heavy mossy carved-stone gun ring seated directly on grass (3x3 = 7.5m x 7.5m, zero flat slab!)
    addPart(root, cachedGeo('ind_at_ring', () => new THREE.CylinderGeometry(2.72, 3.15, 0.96, 14)), stoneMat, 0, 0.48, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addPart(root, cachedGeo('ind_at_moss', () => new THREE.SphereGeometry(0.62, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, Math.cos(a) * 3.1, 0.02, Math.sin(a) * 3.1, 0, 0, 0, 1.15, 0.68, 1.15);
    }

    // Rotating Giant Acorn-Catapult & Bamboo Cannon (`turret` + `isSentryTurret`)
    const turret = new THREE.Group();
    turret.position.set(0, 1.05, 0);
    // Sculpted domed carved-ironwood breech turret house + curved bronze reinforcement ribs & flanking cheek shields
    addPart(turret, cachedGeo('ind_at_hull', () => new THREE.CylinderGeometry(1.52, 1.98, 1.48, 10)), ironwoodMat, 0, 0.74, 0.35, 0, Math.PI / 10, 0, 0.94, 1.0, 1.18);
    addPart(turret, cachedGeo('ind_at_dome', () => new THREE.SphereGeometry(1.56, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), ironwoodMat, 0, 1.42, 0.35, 0, 0, 0, 0.92, 0.55, 1.15);
    addPart(turret, cachedGeo('ind_at_rib', () => new THREE.TorusGeometry(1.62, 0.11, 7, 16)), brassBandMat, 0, 1.38, 0.35, Math.PI * 0.5, 0, 0, 0.94, 1.16, 1.0);
    for (const sx of [-1.42, 1.42]) {
      addPart(turret, cachedGeo('ind_at_cheek', () => new THREE.SphereGeometry(0.92, 9, 7)), mossMat, sx, 0.95, 0.25, 0, 0, sx > 0 ? -0.22 : 0.22, 0.36, 1.05, 1.42);
      // Side bronze trunnion pivot hubs cradling the elevated cannon barrel
      addPart(turret, cachedGeo('ind_at_trunnion', () => new THREE.CylinderGeometry(0.32, 0.36, 0.45, 10)), brassBandMat, sx * 0.62, 1.56, -0.35, 0, 0, Math.PI * 0.5);
    }
    // Rear giant-acorn ammo cradle (+Z)
    addPart(turret, cachedGeo('ind_at_acorn_g', () => new THREE.SphereGeometry(0.76, 10, 8)), acornMat, 0, 2.04, 1.18, 0, 0, 0, 0.92, 0.92, 1.25);
    addPart(turret, cachedGeo('ind_at_acorn_cap', () => new THREE.SphereGeometry(0.84, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.5)), ironwoodMat, 0, 2.04, 1.58, Math.PI * 0.5, 0, 0);
    // Long-range elevated reinforced bamboo cannon barrel pointing up and forward (-Z)
    addPart(turret, cachedGeo('ind_at_barrel', () => new THREE.CylinderGeometry(0.42, 0.58, 5.25, 12)), bambooMat, 0, 1.98, -2.35, -Math.PI * 0.5 + 0.28, 0, 0);
    for (const bz of [-1.05, -2.55, -4.05]) {
      const by = 1.98 + (-bz - 2.35) * 0.28;
      addPart(turret, cachedGeo('ind_at_band', () => new THREE.TorusGeometry(0.5, 0.09, 7, 14)), brassBandMat, 0, by, bz, 0.28, 0, 0);
    }
    root.add(turret);
    root.userData.turret = turret;
    root.userData.isSentryTurret = true;
    return root;
  }

  // =========================================================================
  // 17. CRYSTAL-BEETLE PRISM LANCE (`railgun_turret`, 3x5 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'railgun_turret') {
    const carapaceMat = cachedMat('ind_rg_carapace', {
      color: 0x047857,
      roughness: 0.34,
      metalness: 0.32,
    });
    const darkChitinMat = cachedMat('ind_rg_chitin', { color: 0x1e3a3a, roughness: 0.52, metalness: 0.24 });
    const mossMat = cachedMat('ind_rg_moss', { color: 0x3f8c3a, roughness: 0.84 });
    const barkMat = cachedMat('ind_rg_bark', { color: 0x5c3a1e, roughness: 0.84 });
    const prismMat = cachedMat('ind_rg_prism', {
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.55,
      roughness: 0.14,
    });

    // Grounded armored mossy root-and-carapace cradle (3x5 = 7.5m x 12.5m, zero flat slab!)
    for (const sx of [-2.35, 2.35]) {
      addPart(root, cachedGeo('ind_rg_leg', () => new THREE.CylinderGeometry(0.32, 0.42, 8.8, 8)), barkMat, sx, 0.38, 0.65, Math.PI * 0.5, 0, 0);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(root, cachedGeo('ind_rg_moss', () => new THREE.SphereGeometry(0.75, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, Math.cos(a) * 2.85, 0.02, 0.5 + Math.sin(a) * 3.65, 0, 0, 0, 1.15, 0.65, 1.25);
    }
    addPart(root, cachedGeo('ind_rg_ring', () => new THREE.CylinderGeometry(2.35, 2.75, 1.12, 12)), darkChitinMat, 0, 0.58, 0.65);

    // Rotating Crystal-Beetle Prism Lance (`turret` + `isSentryTurret`)
    const turret = new THREE.Group();
    turret.position.set(0, 1.25, 0.65);
    // Iridescent domed emerald beetle carapace housing + dorsal glowing crystal capacitor spines
    addPart(turret, cachedGeo('ind_rg_shell', () => new THREE.SphereGeometry(2.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)), carapaceMat, 0, 0.42, 0.85, 0, 0, 0, 1.05, 0.92, 1.48);
    for (let ci = 0; ci < 4; ci++) {
      const sp = addPart(turret, cachedGeo('ind_rg_dorsal_crys', () => new THREE.OctahedronGeometry(0.34, 0)), prismMat, 0, 2.28 - ci * 0.14, 0.15 + ci * 0.72, -0.35, 0, 0, 0.62, 1.45, 0.62);
      sp.castShadow = false;
    }
    // Twin sculpted curved converging crystal-beetle pincer mandibles (replacing boxy rails!)
    for (const side of [-1, 1]) {
      // Base mandible root (flares outward from carapace toward -Z)
      addPart(turret, cachedGeo('ind_rg_mand_base', () => new THREE.CylinderGeometry(0.34, 0.48, 2.45, 8)), carapaceMat, side * 1.05, 1.08, -1.25, -Math.PI * 0.5, 0, -side * 0.16);
      // Mid pincer blade curving gently inward toward -Z
      addPart(turret, cachedGeo('ind_rg_mand_mid', () => new THREE.CylinderGeometry(0.24, 0.35, 2.55, 8)), carapaceMat, side * 1.08, 1.10, -3.45, -Math.PI * 0.5, 0, side * 0.14);
      // Tapered inward-hooking mandible horn tip (meets mid front seamlessly at z=-4.53)
      addPart(turret, cachedGeo('ind_rg_mand_tip', () => new THREE.ConeGeometry(0.24, 1.85, 8)), darkChitinMat, side * 0.66, 1.12, -5.42, -Math.PI * 0.5, 0, side * 0.28);
      // Inner glowing crystal prism inlays lining the mandible jaws
      for (const [mz, mx] of [
        [-1.65, 0.82],
        [-3.15, 0.82],
        [-4.55, 0.66],
      ]) {
        const node = addPart(turret, cachedGeo('ind_rg_jaw_crys', () => new THREE.OctahedronGeometry(0.24, 0)), prismMat, side * mx, 1.12, mz, 0, 0, side * 0.4, 0.72, 0.72, 1.85);
        node.castShadow = false;
      }
    }
    // Central levitating prism lance crystal core between the twin curved mandibles
    const coreLance = addPart(turret, cachedGeo('ind_rg_lance', () => new THREE.OctahedronGeometry(0.56, 0)), prismMat, 0, 1.12, -3.35, Math.PI * 0.5, 0, 0, 0.85, 4.8, 0.85);
    coreLance.castShadow = false;
    root.add(turret);
    root.userData.turret = turret;
    root.userData.isSentryTurret = true;
    return root;
  }

  // =========================================================================
  // 18. PERCHED OWL LOOKOUT & FROND DISH (`radar`, 3x3 scaled 2.86x1.72x2.86)
  // =========================================================================
  if (variantItemId === 'radar') {
    const oakMat = cachedMat('ind_rad_oak', { color: 0x6b4423, roughness: 0.86 });
    const mossMat = cachedMat('ind_rad_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const frondMat = cachedMat('ind_rad_frond', {
      color: 0x4ade80,
      roughness: 0.52,
      side: THREE.DoubleSide,
    });
    const owlMat = cachedMat('ind_rad_owl', { color: 0xd6b88d, roughness: 0.72 });
    const owlBeakMat = cachedMat('ind_rad_beak', { color: 0xd97706, roughness: 0.45 });
    const owlEyeMat = cachedMat('ind_rad_eye', {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.15,
      roughness: 0.22,
    });
    const dewMat = cachedMat('ind_rad_dew', {
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.25,
      roughness: 0.16,
    });

    // Grounded gnarled hollow-oak watchtower trunk with mossy root flares (3x3 = 7.5m x 7.5m)
    addPart(root, cachedGeo('ind_rad_trunk', () => new THREE.CylinderGeometry(1.18, 1.78, 3.65, 10)), oakMat, 0, 1.82, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      addPart(root, cachedGeo('ind_rad_root', () => new THREE.CylinderGeometry(0.28, 0.52, 1.95, 8)), oakMat, Math.cos(a) * 1.85, 0.92, Math.sin(a) * 1.85, Math.sin(a) * 0.54, 0, -Math.cos(a) * 0.54);
      addPart(root, cachedGeo('ind_rad_moss', () => new THREE.SphereGeometry(0.65, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, Math.cos(a) * 2.48, 0.02, Math.sin(a) * 2.48, 0, 0, 0, 1.15, 0.68, 1.15);
    }
    // Side lookout branch + cozy perched owl figurine with ear tufts and beak!
    addPart(root, cachedGeo('ind_rad_branch', () => new THREE.CylinderGeometry(0.18, 0.28, 1.95, 8)), oakMat, 1.68, 2.35, -0.35, 0, 0, -1.25);
    addPart(root, cachedGeo('ind_rad_owl_b', () => new THREE.SphereGeometry(0.46, 10, 8)), owlMat, 2.25, 2.86, -0.35, 0, 0, 0, 0.88, 1.18, 0.85);
    addPart(root, cachedGeo('ind_rad_owl_h', () => new THREE.SphereGeometry(0.36, 9, 7)), owlMat, 2.25, 3.45, -0.35);
    addPart(root, cachedGeo('ind_rad_owl_beak', () => new THREE.ConeGeometry(0.08, 0.22, 5)), owlBeakMat, 2.25, 3.36, -0.74, -Math.PI * 0.5, 0, 0);
    for (const ex of [-0.14, 0.14]) {
      const eye = addPart(root, cachedGeo('ind_rad_eye_g', () => new THREE.SphereGeometry(0.09, 6, 5)), owlEyeMat, 2.25 + ex, 3.48, -0.66);
      eye.castShadow = false;
      addPart(root, cachedGeo('ind_rad_owl_tuft', () => new THREE.ConeGeometry(0.08, 0.24, 5)), owlMat, 2.25 + ex * 1.4, 3.78, -0.35, 0, 0, ex > 0 ? -0.35 : 0.35);
    }

    normalizeIndBioModel(root, 2.86, 1.72, 2.86);
    const inner = root.children[0] as THREE.Group;

    // Continuously sweeping botanical parabolic listening frond (`spinPart` + `isRadarDish`)
    const dishGroup = new THREE.Group();
    dishGroup.position.set(0, 3.55, 0);
    addPart(dishGroup, cachedGeo('ind_rad_neck', () => new THREE.CylinderGeometry(0.42, 0.54, 1.15, 8)), oakMat, 0, 0.45, 0);
    // Concave double-sided botanical parabolic listening frond opening forward (-Z) flush with rim
    addPart(dishGroup, cachedGeo('ind_rad_dish', () => new THREE.SphereGeometry(2.05, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45)), frondMat, 0, 1.51, -0.36, Math.PI * 0.5 + 0.16, 0, 0, 1.12, 0.56, 1.0);
    // Structural rim & oak rib backing so the listening frond has crisp depth from every angle
    addPart(dishGroup, cachedGeo('ind_rad_rim', () => new THREE.TorusGeometry(2.05, 0.14, 7, 18)), mossMat, 0, 1.48, -0.18, 0.16, 0, 0, 1.1, 0.92, 1.0);
    addPart(dishGroup, cachedGeo('ind_rad_feed', () => new THREE.CylinderGeometry(0.12, 0.16, 1.65, 8)), oakMat, 0, 1.55, -0.78, Math.PI * 0.5, 0, 0);
    const focal = addPart(dishGroup, cachedGeo('ind_rad_focal', () => new THREE.OctahedronGeometry(0.38, 1)), dewMat, 0, 1.62, -1.62);
    focal.castShadow = false;
    inner.add(dishGroup);

    root.userData.spinPart = dishGroup;
    root.userData.isRadarDish = true;
    return root;
  }

  // =========================================================================
  // 19-22. UNIFIED "MYCELIUM LOGIC-STONE" COMBINATOR FAMILY (4)
  // =========================================================================
  if (variantItemId === 'constant_combinator') {
    const { plateY } = buildLogicStoneBase(root, true, false);
    const cyanCrystalMat = cachedMat('ind_comb_cyan', {
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.55,
      roughness: 0.16,
    });
    // 3 Glowing cyan emitter dew-crystals in a crisp triad on the firefly plate
    const triad: readonly [number, number][] = [
      [0.0, -0.22],
      [-0.3, 0.2],
      [0.3, 0.2],
    ];
    for (const [cx, cz] of triad) {
      const c = addPart(root, cachedGeo('ind_comb_crys', () => new THREE.OctahedronGeometry(0.18, 0)), cyanCrystalMat, cx, plateY + 0.16, cz, 0, 0.4, 0, 0.9, 1.35, 0.9);
      c.castShadow = false;
    }
    return root;
  }

  if (variantItemId === 'arithmetic_combinator') {
    const { plateY } = buildLogicStoneBase(root, false, false);
    const amberGlyphMat = cachedMat('ind_comb_amber', {
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.55,
      roughness: 0.18,
    });
    // Bold glowing amber-gold crossed math bars (`+` / `x`) on the firefly plate
    const barH = addPart(root, cachedGeo('ind_comb_plus_h', () => new THREE.BoxGeometry(0.88, 0.1, 0.22)), amberGlyphMat, 0, plateY + 0.08, -0.25);
    const barV = addPart(root, cachedGeo('ind_comb_plus_v', () => new THREE.BoxGeometry(0.22, 0.1, 0.88)), amberGlyphMat, 0, plateY + 0.08, -0.25);
    const xA = addPart(root, cachedGeo('ind_comb_xbar', () => new THREE.BoxGeometry(0.62, 0.09, 0.16)), amberGlyphMat, 0, plateY + 0.08, 0.58, 0, Math.PI * 0.25, 0);
    const xB = addPart(root, cachedGeo('ind_comb_xbar', () => new THREE.BoxGeometry(0.62, 0.09, 0.16)), amberGlyphMat, 0, plateY + 0.08, 0.58, 0, -Math.PI * 0.25, 0);
    barH.castShadow = false;
    barV.castShadow = false;
    xA.castShadow = false;
    xB.castShadow = false;
    return root;
  }

  if (variantItemId === 'decider_combinator') {
    const { plateY } = buildLogicStoneBase(root, false, false);
    const emeraldGlyphMat = cachedMat('ind_comb_em', {
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 1.55,
      roughness: 0.18,
    });
    const rubyGlyphMat = cachedMat('ind_comb_ruby', {
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 1.5,
      roughness: 0.18,
    });
    // Split emerald / ruby comparison chevron (`<` / `=`) on the firefly plate
    const chevTop = addPart(root, cachedGeo('ind_comb_chev', () => new THREE.BoxGeometry(0.76, 0.1, 0.18)), emeraldGlyphMat, 0, plateY + 0.09, -0.34, 0, 0.46, 0);
    const chevBot = addPart(root, cachedGeo('ind_comb_chev', () => new THREE.BoxGeometry(0.76, 0.1, 0.18)), rubyGlyphMat, 0, plateY + 0.09, 0.02, 0, -0.46, 0);
    const eqA = addPart(root, cachedGeo('ind_comb_eq', () => new THREE.BoxGeometry(0.68, 0.09, 0.14)), emeraldGlyphMat, 0, plateY + 0.08, 0.48);
    const eqB = addPart(root, cachedGeo('ind_comb_eq', () => new THREE.BoxGeometry(0.68, 0.09, 0.14)), rubyGlyphMat, 0, plateY + 0.08, 0.72);
    chevTop.castShadow = false;
    chevBot.castShadow = false;
    eqA.castShadow = false;
    eqB.castShadow = false;
    return root;
  }

  if (variantItemId === 'selector_combinator') {
    // Same Mycelium Logic-Stone family (`1x2` matching canonical Factorio FP_1X2!) with carved side scrolls
    const { plateY } = buildLogicStoneBase(root, false, true);
    const violetDialMat = cachedMat('ind_comb_violet', {
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 1.5,
      roughness: 0.18,
    });
    const cyanNeedleMat = cachedMat('ind_comb_sel_cyan', {
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.6,
      roughness: 0.16,
    });
    // Glowing violet-cyan ring selector dial + crisp leaf index pointer
    const dial = addPart(root, cachedGeo('ind_comb_dial', () => new THREE.TorusGeometry(0.46, 0.09, 7, 16)), violetDialMat, 0, plateY + 0.1, 0, Math.PI * 0.5, 0, 0);
    const hub = addPart(root, cachedGeo('ind_comb_dhub', () => new THREE.CylinderGeometry(0.14, 0.16, 0.14, 8)), cyanNeedleMat, 0, plateY + 0.12, 0);
    const pointer = addPart(root, cachedGeo('ind_comb_needle', () => new THREE.ConeGeometry(0.14, 0.54, 6)), cyanNeedleMat, 0, plateY + 0.14, -0.34, -Math.PI * 0.5, 0, 0);
    dial.castShadow = false;
    hub.castShadow = false;
    pointer.castShadow = false;
    return root;
  }

  // =========================================================================
  // 23. ROOT-BRIDGE MYCELIUM VALVE (`power_switch`, 2x2 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'power_switch') {
    const barkMat = cachedMat('ind_ps_bark', { color: 0x6b4423, roughness: 0.84 });
    const stoneMat = cachedMat('ind_ps_stone', { color: 0x6b7280, roughness: 0.86 });
    const mossMat = cachedMat('ind_ps_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const copperVineMat = cachedMat('ind_ps_copper', { color: 0xd97706, roughness: 0.38, metalness: 0.52 });
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.45,
      roughness: 0.22,
    });

    // Twin mossy stone-and-oak posts grounded directly on grass (2x2 = 5.0m x 5.0m, zero flat slab!)
    for (const px of [-1.42, 1.42]) {
      addPart(root, cachedGeo('ind_ps_foot', () => new THREE.CylinderGeometry(0.68, 0.86, 0.52, 9)), stoneMat, px, 0.26, 0);
      addPart(root, cachedGeo('ind_ps_post', () => new THREE.CylinderGeometry(0.36, 0.48, 1.75, 9)), barkMat, px, 1.25, 0);
      addPart(root, cachedGeo('ind_ps_moss', () => new THREE.SphereGeometry(0.58, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, px, 0.02, 0.42, 0, 0, 0, 1.15, 0.65, 1.15);
      // Copper-vine coil insulators crowning each post
      addPart(root, cachedGeo('ind_ps_coil', () => new THREE.TorusGeometry(0.38, 0.1, 7, 12)), copperVineMat, px, 2.02, 0, Math.PI * 0.5, 0, 0);
      addPart(root, cachedGeo('ind_ps_cap', () => new THREE.SphereGeometry(0.28, 8, 6)), copperVineMat, px, 2.28, 0);
    }
    // Articulated hinged wooden root-lever bridge spanning the twin posts (`switchBlade` animates open/closed!)
    const leverPivot = new THREE.Group();
    leverPivot.position.set(-1.42, 2.05, 0);
    addPart(leverPivot, cachedGeo('ind_ps_lever', () => new THREE.CylinderGeometry(0.16, 0.18, 2.88, 8)), barkMat, 1.42, 0, 0, 0, 0, Math.PI * 0.5);
    addPart(leverPivot, cachedGeo('ind_ps_handle', () => new THREE.CylinderGeometry(0.11, 0.13, 1.05, 8)), copperVineMat, 1.42, 0.33, 0.28, 0.42, 0, 0);
    root.add(leverPivot);
    // Mossy stepping stones beneath the valve bridge + live mycelium state gem (`powerSwitchLedMat`)
    addPart(root, cachedGeo('ind_ps_mid_stone', () => new THREE.CylinderGeometry(0.75, 0.92, 0.36, 9)), stoneMat, 0, 0.18, 0);
    const ledGem = addPart(root, cachedGeo('ind_ps_gem', () => new THREE.OctahedronGeometry(0.34, 1)), ledMat, 0, 0.72, 0.65);
    ledGem.castShadow = false;
    root.userData.powerSwitchLedMat = ledMat;
    root.userData.switchBlade = leverPivot;
    return root;
  }

  // =========================================================================
  // 24. HANGING FIREFLY LANTERN POST (`small_lamp`, 1x1 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'small_lamp') {
    const twigMat = cachedMat('ind_lamp_twig', { color: 0x6b4423, roughness: 0.84 });
    const stoneMat = cachedMat('ind_lamp_stone', { color: 0x78716c, roughness: 0.88 });
    const mossMat = cachedMat('ind_lamp_moss', { color: 0x4d8b31, roughness: 0.82 });
    const leafMat = cachedMat('ind_lamp_leaf', { color: 0x65a30d, roughness: 0.68 });
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfef08a,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    // Mossy stone footing at y = 0 + curved wooden twig shepherd's hook
    addPart(root, cachedGeo('ind_lamp_foot', () => new THREE.DodecahedronGeometry(0.42, 0)), stoneMat, 0, 0.22, -0.22, 0, 0.4, 0, 1.15, 0.62, 1.1);
    addPart(root, cachedGeo('ind_lamp_moss', () => new THREE.SphereGeometry(0.36, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, 0, 0.02, -0.22, 0, 0, 0, 1.25, 0.6, 1.15);
    addPart(root, cachedGeo('ind_lamp_stem', () => new THREE.CylinderGeometry(0.11, 0.16, 1.85, 8)), twigMat, 0, 1.05, -0.22, 0.08, 0, 0);
    addPart(root, cachedGeo('ind_lamp_arm', () => new THREE.CylinderGeometry(0.08, 0.11, 0.72, 7)), twigMat, 0, 1.98, 0.04, 1.15, 0, 0);
    // Curved leaf awning sheltering the hanging glass firefly lantern bulb
    addPart(root, cachedGeo('ind_lamp_cap', () => new THREE.SphereGeometry(0.42, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.52)), leafMat, 0, 1.82, 0.28, 0, 0, 0, 1.05, 0.65, 1.05);
    const bulb = addPart(root, cachedGeo('ind_lamp_bulb', () => new THREE.SphereGeometry(0.3, 10, 8)), lampBulbMat, 0, 1.52, 0.28, 0, 0, 0, 0.92, 1.15, 0.92);
    bulb.castShadow = false;
    root.userData.lampBulbMat = lampBulbMat;
    return root;
  }

  // =========================================================================
  // 25. MORNING-GLORY HORN BLOSSOM (`programmable_speaker`, 1x1 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'programmable_speaker') {
    const logMat = cachedMat('ind_spk_log', { color: 0x6b4423, roughness: 0.86 });
    const mossMat = cachedMat('ind_spk_moss', { color: 0x3f8c3a, roughness: 0.82 });
    const blossomMat = cachedMat('ind_spk_petal', {
      color: 0x8b5cf6,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.35,
      roughness: 0.44,
      side: THREE.DoubleSide,
    });
    const throatMat = cachedMat('ind_spk_throat', {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      roughness: 0.32,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.24,
    });

    // Hollow resonating mossy log drum grounded at y = 0
    addPart(root, cachedGeo('ind_spk_log_g', () => new THREE.CylinderGeometry(0.68, 0.82, 1.05, 10)), logMat, 0, 0.52, 0);
    addPart(root, cachedGeo('ind_spk_moss_g', () => new THREE.SphereGeometry(0.65, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, -0.45, 0.02, 0.25, 0, 0, 0, 1.1, 0.65, 1.2);
    addPart(root, cachedGeo('ind_spk_stem', () => new THREE.CylinderGeometry(0.14, 0.2, 0.85, 8)), mossMat, 0, 1.38, -0.08, 0.16, 0, 0);
    // Giant flared Morning-Glory trumpet blossom tilted upward ~20 deg so glowing golden throat shines toward isometric camera!
    addPart(root, cachedGeo('ind_spk_horn', () => new THREE.ConeGeometry(0.76, 1.18, 12, 1, true)), blossomMat, 0, 2.04, 0.2, -Math.PI * 0.3, 0, 0);
    addPart(root, cachedGeo('ind_spk_core', () => new THREE.SphereGeometry(0.28, 8, 6)), throatMat, 0, 2.12, 0.28);
    // Glowing alert pollen beacon (`speakerBeaconMat`)
    const beacon = addPart(root, cachedGeo('ind_spk_beacon', () => new THREE.SphereGeometry(0.22, 9, 7)), beaconMat, 0, 2.66, -0.14);
    beacon.castShadow = false;
    root.userData.speakerBeaconMat = beaconMat;
    return root;
  }

  // =========================================================================
  // 26. BARK-FRAME LEAF SIGNPOST (`display_panel`, 1x1 native [1,1,1])
  // =========================================================================
  if (variantItemId === 'display_panel') {
    const barkMat = cachedMat('ind_dp_bark', { color: 0x7c4a21, roughness: 0.82 });
    const stoneMat = cachedMat('ind_dp_stone', { color: 0x78716c, roughness: 0.88 });
    const mossMat = cachedMat('ind_dp_moss', { color: 0x4d8b31, roughness: 0.84 });
    const leafCanvasMat = cachedMat('ind_dp_leaf', {
      color: 0xecfccb,
      emissive: 0x84cc16,
      emissiveIntensity: 0.24,
      roughness: 0.48,
    });
    const sproutMat = cachedMat('ind_dp_sprout', { color: 0x65a30d, roughness: 0.66 });

    // Mossy stone footing + twin carved twig legs seated directly on grass (y = 0)
    for (const sx of [-0.62, 0.62]) {
      addPart(root, cachedGeo('ind_dp_stone', () => new THREE.DodecahedronGeometry(0.32, 0)), stoneMat, sx, 0.18, -0.12, 0, sx * 1.3, 0, 1.1, 0.62, 1.0);
      addPart(root, cachedGeo('ind_dp_leg', () => new THREE.CylinderGeometry(0.11, 0.14, 0.88, 7)), barkMat, sx, 0.56, -0.12);
    }
    addPart(root, cachedGeo('ind_dp_moss', () => new THREE.SphereGeometry(0.34, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)), mossMat, 0, 0.02, -0.18, 0, 0, 0, 1.65, 0.55, 0.95);
    // Tilted carved bark signboard frame + sunlit leaf parchment backing
    addPart(root, cachedGeo('ind_dp_frame', () => new THREE.BoxGeometry(1.82, 1.28, 0.22)), barkMat, 0, 1.24, 0.04, -0.32, 0, 0);
    const panelFace = addPart(root, cachedGeo('ind_dp_face', () => new THREE.BoxGeometry(1.48, 0.96, 0.08)), leafCanvasMat, 0, 1.26, 0.14, -0.32, 0, 0);
    panelFace.castShadow = false;
    // Playful corner leaf sprout atop the signboard frame
    addPart(root, cachedGeo('ind_dp_sprout_g', () => new THREE.SphereGeometry(0.24, 7, 5)), sproutMat, 0.78, 1.88, -0.1, 0, 0, -0.5, 1.35, 0.35, 0.72);
    return root;
  }

  return null;
}
