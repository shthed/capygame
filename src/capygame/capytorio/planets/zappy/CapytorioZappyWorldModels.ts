/**
 * Dedicated Factorio 2.1.26 Space Age Zappy World 3D machine silhouettes (`feature-capytorio-planet-zappy_world`).
 *
 * All 4 models (`lightning_rod`, `lightning_collector`, `electromagnetic_plant`, `tesla_turret`)
 * conform strictly to canonical Factorio footprints (tile size `2.5 m`) and are verified by
 * automated `THREE.Box3` footprint guards in `CapytorioPlanetsWave1.test.ts`.
 */

import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE, type CapytorioMachineType } from '../../core/CapytorioData';
import type { CapytorioVariantBuildContext } from '../../render/CapytorioVariantModels';
import type { CapytorioPlanetModelRegistry } from '../CapytorioPlanetContracts';

export const ZAPPY_WORLD_DEDICATED_MODEL_IDS = [
  'lightning_rod',
  'lightning_collector',
  'electromagnetic_plant',
  'tesla_turret',
] as const;

const ZAPPY_WORLD_DEDICATED_SET = new Set<string>(ZAPPY_WORLD_DEDICATED_MODEL_IDS);

function addPart(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    m.rotation.set(rx, ry, rz);
  }
  parent.add(m);
  return m;
}

export function buildFulgoraVariantModel(
  variantItemId: string,
  ctx: CapytorioVariantBuildContext,
  _baseType: CapytorioMachineType
): THREE.Group | null {
  if (!ZAPPY_WORLD_DEDICATED_SET.has(variantItemId)) return null;

  const { getCachedGeo, chamferedBox, mats, accentMat, accentMeshes } = ctx;
  const g = new THREE.Group();
  const T = CAPYTORIO_TILE_SIZE; // 2.5m

  // 1. LIGHTNING ROD (1x1 = 2.5 x 2.5 m)
  if (variantItemId === 'lightning_rod') {
    addPart(
      g,
      getCachedGeo('fulg_rod_base', () => chamferedBox(1.85, 0.36, 1.85, 0.08)),
      mats.steelDark,
      0,
      0.18,
      0
    );
    // Ceramic insulator rings
    for (let i = 0; i < 3; i++) {
      addPart(
        g,
        getCachedGeo(`fulg_rod_ins_${i}`, () => new THREE.CylinderGeometry(0.42 - i * 0.05, 0.48 - i * 0.05, 0.24, 10)),
        mats.ceramicWhite,
        0,
        0.5 + i * 0.34,
        0
      );
    }
    // Tapered copper spire
    addPart(
      g,
      getCachedGeo('fulg_rod_mast', () => new THREE.CylinderGeometry(0.11, 0.26, 3.4, 10)),
      mats.copper,
      0,
      2.4,
      0
    );
    // Violet corona sphere at apex
    const orb = addPart(
      g,
      getCachedGeo('fulg_rod_orb', () => new THREE.SphereGeometry(0.32, 12, 10)),
      accentMat,
      0,
      4.25,
      0
    );
    accentMeshes.push(orb);
    return g;
  }

  // 2. LIGHTNING COLLECTOR (2x2 = 5.0 x 5.0 m)
  if (variantItemId === 'lightning_collector') {
    const W = 2 * T - 0.35; // 4.65m
    addPart(
      g,
      getCachedGeo('fulg_col_base', () => chamferedBox(W, 0.55, W, 0.14)),
      mats.steelDark,
      0,
      0.275,
      0
    );
    // Supercapacitor coil drum
    addPart(
      g,
      getCachedGeo('fulg_col_drum', () => new THREE.CylinderGeometry(1.55, 1.75, 1.35, 14)),
      mats.steelLight,
      0,
      1.2,
      0
    );
    // Copper collector ring + neon violet-cyan halo
    addPart(
      g,
      getCachedGeo('fulg_col_ring', () => new THREE.TorusGeometry(1.65, 0.18, 8, 20)),
      mats.copper,
      0,
      2.2,
      0,
      Math.PI / 2,
      0,
      0
    );
    // Central high-voltage collector mast
    addPart(
      g,
      getCachedGeo('fulg_col_spire', () => new THREE.CylinderGeometry(0.22, 0.44, 3.6, 12)),
      mats.brass,
      0,
      3.55,
      0
    );
    // 4 corner capacitor fins
    const offsets = [
      [-1.55, -1.55],
      [1.55, -1.55],
      [-1.55, 1.55],
      [1.55, 1.55],
    ];
    for (let i = 0; i < offsets.length; i++) {
      addPart(
        g,
        getCachedGeo('fulg_col_fin', () => chamferedBox(0.55, 2.2, 0.55, 0.08)),
        mats.steelDark,
        offsets[i][0],
        1.65,
        offsets[i][1]
      );
    }
    const crown = addPart(
      g,
      getCachedGeo('fulg_col_crown', () => new THREE.SphereGeometry(0.56, 14, 12)),
      mats.cyanGlow,
      0,
      5.5,
      0
    );
    accentMeshes.push(crown);
    return g;
  }

  // 3. ELECTROMAGNETIC PLANT (4x4 = 10.0 x 10.0 m)
  if (variantItemId === 'electromagnetic_plant') {
    const W = 4 * T - 0.5; // 9.5m
    addPart(
      g,
      getCachedGeo('fulg_emp_plinth', () => chamferedBox(W, 0.72, W, 0.18)),
      mats.steelDark,
      0,
      0.36,
      0
    );
    // Heavy copper-enamel coil housing
    addPart(
      g,
      getCachedGeo('fulg_emp_body', () => chamferedBox(W - 1.2, 1.9, W - 1.2, 0.2)),
      mats.steelLight,
      0,
      1.65,
      0
    );
    // Twin vertical toroidal magnetic rings framing levitating core
    addPart(
      g,
      getCachedGeo('fulg_emp_torus', () => new THREE.TorusGeometry(2.55, 0.36, 10, 22)),
      mats.copper,
      0,
      3.8,
      0,
      0,
      Math.PI / 4,
      0
    );
    addPart(
      g,
      getCachedGeo('fulg_emp_torus', () => new THREE.TorusGeometry(2.55, 0.36, 10, 22)),
      mats.copper,
      0,
      3.8,
      0,
      0,
      -Math.PI / 4,
      0
    );
    // Levitating plasma core
    const core = addPart(
      g,
      getCachedGeo('fulg_emp_core', () => new THREE.OctahedronGeometry(1.15, 1)),
      accentMat,
      0,
      3.8,
      0
    );
    accentMeshes.push(core);
    // 4 corner supercapacitor pylons
    const pOff = 3.55;
    const corners = [
      [-pOff, -pOff],
      [pOff, -pOff],
      [-pOff, pOff],
      [pOff, pOff],
    ];
    for (let i = 0; i < corners.length; i++) {
      addPart(
        g,
        getCachedGeo('fulg_emp_pylon', () => new THREE.CylinderGeometry(0.45, 0.58, 3.1, 10)),
        mats.brass,
        corners[i][0],
        2.25,
        corners[i][1]
      );
      const cap = addPart(
        g,
        getCachedGeo('fulg_emp_cap', () => new THREE.SphereGeometry(0.32, 10, 8)),
        mats.cyanGlow,
        corners[i][0],
        3.95,
        corners[i][1]
      );
      accentMeshes.push(cap);
    }
    return g;
  }

  // 4. TESLA TURRET (4x4 = 10.0 x 10.0 m)
  if (variantItemId === 'tesla_turret') {
    const W = 4 * T - 0.6; // 9.4m
    addPart(
      g,
      getCachedGeo('fulg_tesla_base', () => chamferedBox(W, 0.78, W, 0.2)),
      mats.steelDark,
      0,
      0.39,
      0
    );
    // Armored Faraday pedestal
    addPart(
      g,
      getCachedGeo('fulg_tesla_ped', () => new THREE.CylinderGeometry(3.1, 3.8, 1.45, 12)),
      mats.steelLight,
      0,
      1.5,
      0
    );
    // Stacked copper Tesla resonator coil rings
    for (let i = 0; i < 4; i++) {
      addPart(
        g,
        getCachedGeo(`fulg_tesla_ring_${i}`, () => new THREE.TorusGeometry(2.1 - i * 0.25, 0.24, 8, 18)),
        mats.copper,
        0,
        2.6 + i * 0.65,
        0,
        Math.PI / 2,
        0,
        0
      );
    }
    // Central discharge spire
    addPart(
      g,
      getCachedGeo('fulg_tesla_core', () => new THREE.CylinderGeometry(0.42, 0.78, 3.2, 10)),
      mats.brass,
      0,
      3.8,
      0
    );
    // High-voltage arc crown orb
    const orb = addPart(
      g,
      getCachedGeo('fulg_tesla_orb', () => new THREE.SphereGeometry(0.95, 14, 12)),
      mats.cyanGlow,
      0,
      5.95,
      0
    );
    accentMeshes.push(orb);
    return g;
  }

  return null;
}

export function createZappyWorldModelRegistry(): CapytorioPlanetModelRegistry {
  return {
    buildVariantModel: buildFulgoraVariantModel,
    hasDedicatedModel: (variantItemId: string) => ZAPPY_WORLD_DEDICATED_SET.has(variantItemId),
    skipsDefaultPlinth: (variantItemId: string) => ZAPPY_WORLD_DEDICATED_SET.has(variantItemId),
  };
}
