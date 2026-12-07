/**
 * Capytorio Milestone 4 — Dedicated 3D Silhouettes for Swamp World Space Age Buildings
 * (isolated inside lazy `feature-capytorio-planet-swamp_world` chunk).
 *
 * All 6 native silhouettes conform strictly to canonical Factorio 2.1.26 footprints
 * (`CAPYTORIO_TILE_SIZE = 2.5 m` per tile) verified by `THREE.Box3`:
 * - `agricultural_tower` (`3x3`): botanical sensor pedestal with articulated harvesting crane boom.
 * - `biochamber` (`3x3`): translucent lime-green organic fermentation dome with bioluminescent vat.
 * - `stack_inserter` (`1x1`): pearl-white dual-piston stacking inserter arm with vertical clamp.
 * - `biolab` (`5x5`): crystalline living dome super-lab with glowing helix core.
 * - `captive_sausage_dog_kennel` (`5x5`): cozy emerald bio-domed kennel with Bio-nectar hopper.
 * - `rocket_turret` (`3x3`): quad-tube vertical-slewing missile launcher turret.
 */

import * as THREE from 'three';
import type { CapytorioMachineType } from '../../core/CapytorioData';
import type { CapytorioVariantBuildContext } from '../../render/CapytorioVariantModels';
import type { CapytorioPlanetModelRegistry } from '../CapytorioPlanetContracts';

export const SWAMP_WORLD_DEDICATED_MODEL_IDS = [
  'agricultural_tower',
  'biochamber',
  'stack_inserter',
  'biolab',
  'captive_sausage_dog_kennel',
  'rocket_turret',
] as const;

const DEDICATED_SWAMP_WORLD_VARIANTS = new Set<string>(SWAMP_WORLD_DEDICATED_MODEL_IDS);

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
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function buildGlebaVariantModel(
  variantItemId: string,
  ctx: CapytorioVariantBuildContext,
  _baseType: CapytorioMachineType
): THREE.Group | null {
  if (!DEDICATED_SWAMP_WORLD_VARIANTS.has(variantItemId)) return null;
  const { getCachedGeo, chamferedBox, mats, accentMat } = ctx;
  const g = new THREE.Group();

  if (variantItemId === 'agricultural_tower') {
    addPart(g, getCachedGeo('gl_ag_base', () => chamferedBox(6.8, 0.55, 6.8, 0.12)), mats.steelDark, 0, 0.275, 0);
    addPart(g, getCachedGeo('gl_ag_col', () => new THREE.CylinderGeometry(1.0, 1.35, 2.3, 10)), mats.steelLight, 0, 1.6, 0);
    addPart(g, getCachedGeo('gl_ag_ring', () => new THREE.CylinderGeometry(1.25, 1.25, 0.35, 12)), accentMat, 0, 2.75, 0);
    addPart(g, getCachedGeo('gl_ag_boom', () => new THREE.BoxGeometry(0.6, 0.48, 3.8)), mats.hazardYellow, 0, 3.2, 0.75, -0.22, 0, 0);
    addPart(g, getCachedGeo('gl_ag_claw', () => new THREE.CylinderGeometry(0.45, 0.25, 0.75, 8)), mats.emeraldGlow, 0, 3.05, 2.3);
    return g;
  }

  if (variantItemId === 'biochamber') {
    addPart(g, getCachedGeo('gl_bio_base', () => chamferedBox(6.8, 0.65, 6.8, 0.14)), mats.steelDark, 0, 0.325, 0);
    addPart(g, getCachedGeo('gl_bio_dome', () => new THREE.SphereGeometry(2.55, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)), mats.labGlass, 0, 0.65, 0);
    addPart(g, getCachedGeo('gl_bio_core', () => new THREE.CylinderGeometry(1.55, 1.65, 1.8, 12)), mats.emeraldGlow, 0, 1.5, 0);
    const cornerGeo = getCachedGeo('gl_bio_manifold', () => new THREE.CylinderGeometry(0.38, 0.42, 1.45, 8));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addPart(g, cornerGeo, accentMat, sx * 2.55, 1.05, sz * 2.55);
      }
    }
    return g;
  }

  if (variantItemId === 'stack_inserter') {
    addPart(g, getCachedGeo('gl_si_base', () => chamferedBox(1.85, 0.38, 1.85, 0.08)), mats.ceramicWhite, 0, 0.19, 0);
    addPart(g, getCachedGeo('gl_si_turret', () => new THREE.CylinderGeometry(0.56, 0.64, 0.45, 10)), accentMat, 0, 0.58, 0);
    addPart(g, getCachedGeo('gl_si_arm', () => new THREE.BoxGeometry(0.38, 1.1, 0.38)), mats.ceramicWhite, 0, 1.18, -0.1, 0.25, 0, 0);
    addPart(g, getCachedGeo('gl_si_clamp', () => new THREE.BoxGeometry(0.76, 0.28, 0.56)), mats.cyanGlow, 0, 1.68, 0.25);
    return g;
  }

  if (variantItemId === 'biolab') {
    addPart(g, getCachedGeo('gl_bl_base', () => chamferedBox(11.6, 0.9, 11.6, 0.18)), mats.steelDark, 0, 0.45, 0);
    addPart(g, getCachedGeo('gl_bl_ring', () => new THREE.CylinderGeometry(4.5, 4.9, 1.5, 8)), mats.steelLight, 0, 1.6, 0);
    addPart(g, getCachedGeo('gl_bl_dome', () => new THREE.SphereGeometry(4.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)), mats.labGlass, 0, 2.2, 0);
    addPart(g, getCachedGeo('gl_bl_core', () => new THREE.CylinderGeometry(1.5, 1.5, 3.6, 12)), mats.emeraldGlow, 0, 2.9, 0);
    const pylonGeo = getCachedGeo('gl_bl_pylon', () => new THREE.BoxGeometry(1.3, 2.6, 1.3));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addPart(g, pylonGeo, accentMat, sx * 4.7, 1.7, sz * 4.7);
      }
    }
    return g;
  }

  if (variantItemId === 'captive_sausage_dog_kennel') {
    addPart(g, getCachedGeo('gl_ck_base', () => chamferedBox(11.6, 0.8, 11.6, 0.18)), mats.steelDark, 0, 0.4, 0);
    addPart(g, getCachedGeo('gl_ck_hull', () => new THREE.BoxGeometry(8.2, 3.0, 8.2)), mats.steelLight, 0, 2.2, 0);
    addPart(g, getCachedGeo('gl_ck_roof', () => new THREE.CylinderGeometry(4.0, 4.8, 1.5, 8)), mats.emeraldGlow, 0, 4.3, 0);
    addPart(g, getCachedGeo('gl_ck_hopper', () => new THREE.BoxGeometry(2.5, 1.9, 1.8)), accentMat, 0, 1.7, 4.3);
    addPart(g, getCachedGeo('gl_ck_beacon', () => new THREE.SphereGeometry(0.75, 10, 8)), mats.cyanGlow, 0, 5.4, 0);
    return g;
  }

  // rocket_turret (3x3)
  addPart(g, getCachedGeo('gl_rt_base', () => chamferedBox(6.8, 0.75, 6.8, 0.14)), mats.steelDark, 0, 0.375, 0);
  addPart(g, getCachedGeo('gl_rt_ped', () => new THREE.CylinderGeometry(1.85, 2.2, 1.35, 10)), mats.steelLight, 0, 1.4, 0);
  addPart(g, getCachedGeo('gl_rt_pod', () => new THREE.BoxGeometry(2.9, 1.7, 3.1)), accentMat, 0, 2.75, 0, -0.32, 0, 0);
  const tubeGeo = getCachedGeo('gl_rt_tube', () => new THREE.CylinderGeometry(0.36, 0.36, 3.3, 8));
  for (const sx of [-0.72, 0.72]) {
    for (const sy of [-0.4, 0.4]) {
      addPart(g, tubeGeo, mats.steelDark, sx, 2.75 + sy, 0.12, Math.PI * 0.5 - 0.32, 0, 0);
    }
  }
  return g;
}

export function createSwampWorldModelRegistry(): CapytorioPlanetModelRegistry {
  return {
    hasDedicatedModel(variantItemId: string): boolean {
      return DEDICATED_SWAMP_WORLD_VARIANTS.has(variantItemId);
    },
    skipsDefaultPlinth(variantItemId: string): boolean {
      return DEDICATED_SWAMP_WORLD_VARIANTS.has(variantItemId);
    },
    buildVariantModel(
      variantItemId: string,
      ctx: CapytorioVariantBuildContext,
      baseType: CapytorioMachineType
    ): THREE.Group | null {
      return buildGlebaVariantModel(variantItemId, ctx, baseType);
    },
  };
}
