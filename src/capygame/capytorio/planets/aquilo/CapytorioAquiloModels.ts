/**
 * Dedicated 3D procedural silhouettes for all 4 Aquilo & Endgame Capytorio structures.
 * Isolated inside the lazy `feature-capytorio-planet-aquilo` Rollup chunk.
 *
 * All bounding boxes conform strictly to canonical Factorio 2.1.26 footprints
 * at `CAPYTORIO_TILE_SIZE = 2.5` m/tile:
 * - `cryogenic_plant` (`5x5` = `12.5m x 12.5m`)
 * - `fusion_reactor` (`6x6` = `15.0m x 15.0m`)
 * - `fusion_generator` (`3x5` = `7.5m x 12.5m`)
 * - `railgun_turret` (`3x5` = `7.5m x 12.5m`)
 */

import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE, type CapytorioMachineType } from '../../core/CapytorioData';
import type { CapytorioVariantBuildContext } from '../../render/CapytorioVariantModels';
import type { CapytorioPlanetModelRegistry } from '../CapytorioPlanetContracts';

const AQUILO_DEDICATED_VARIANTS = new Set<string>([
  'cryogenic_plant',
  'fusion_reactor',
  'fusion_generator',
  'railgun_turret',
]);

function addMesh(
  group: THREE.Group,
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
  if (rx !== 0 || ry !== 0 || rz !== 0) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

function buildCryogenicPlantModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 5x5 = 12.5m x 12.5m sub-zero cryo distillation tower & insulated fluoroketone manifold
  const g = new THREE.Group();
  const s = 5 * CAPYTORIO_TILE_SIZE; // 12.5m

  // Insulated frost-trimmed plinth
  addMesh(g, ctx.chamferedBox(s * 0.9, 0.55, s * 0.9), ctx.mats.steelDark, 0, 0.275, 0);
  addMesh(g, ctx.chamferedBox(s * 0.84, 0.25, s * 0.84), ctx.mats.ceramicWhite, 0, 0.65, 0);

  // Twin cryo-distillation columns with cyan frost rings
  const colGeo = ctx.getCachedGeo('aquilo_cryo_col', () => new THREE.CylinderGeometry(1.45, 1.65, 4.4, 16));
  const ringGeo = ctx.getCachedGeo('aquilo_cryo_ring', () => new THREE.TorusGeometry(1.62, 0.16, 10, 20));
  for (const sx of [-2.4, 2.4]) {
    addMesh(g, colGeo, ctx.mats.ceramicWhite, sx, 2.95, -1.3);
    addMesh(g, ringGeo, ctx.mats.cyanGlow, sx, 2.1, -1.3, Math.PI / 2, 0, 0);
    addMesh(g, ringGeo, ctx.mats.cyanGlow, sx, 3.8, -1.3, Math.PI / 2, 0, 0);
  }

  // Front horizontal fluoroketone condenser drum & glass sight chamber
  const drumGeo = ctx.getCachedGeo('aquilo_cryo_drum', () => new THREE.CylinderGeometry(1.25, 1.25, 6.8, 16));
  addMesh(g, drumGeo, ctx.mats.steelLight, 0, 2.0, 2.5, 0, 0, Math.PI / 2);
  addMesh(g, ctx.chamferedBox(3.4, 2.2, 2.4), ctx.mats.labGlass, 0, 2.1, -1.3);
  addMesh(g, ctx.chamferedBox(1.8, 1.4, 1.4), ctx.mats.emeraldGlow, 0, 2.0, -1.3);

  // Overhead heat-exchanger pipe bridge
  addMesh(g, ctx.chamferedBox(6.2, 0.45, 0.7), ctx.mats.copper, 0, 5.1, -1.3);
  return g;
}

function buildFusionReactorModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 6x6 = 15.0m x 15.0m stellarator magnetic plasma torus
  const g = new THREE.Group();
  const s = 6 * CAPYTORIO_TILE_SIZE; // 15.0m

  // Heavy radiation-shielded octagonal deck
  addMesh(g, ctx.chamferedBox(s * 0.9, 0.7, s * 0.9), ctx.mats.steelDark, 0, 0.35, 0);
  addMesh(g, ctx.chamferedBox(s * 0.8, 0.4, s * 0.8), ctx.mats.steelLight, 0, 0.9, 0);

  // Glowing plasma containment torus
  const torusGeo = ctx.getCachedGeo('aquilo_fusion_torus', () => new THREE.TorusGeometry(3.8, 1.15, 14, 28));
  addMesh(g, torusGeo, ctx.mats.cyanGlow, 0, 2.9, 0, Math.PI / 2, 0, 0);

  // 8 Superconducting D-shaped magnetic field coils wrapping the torus
  const coilGeo = ctx.getCachedGeo('aquilo_fusion_coil', () => new THREE.TorusGeometry(1.55, 0.32, 10, 18));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(g, coilGeo, ctx.mats.copper, Math.cos(a) * 3.8, 2.9, Math.sin(a) * 3.8, 0, -a, 0);
  }

  // Central cryogenic injection spire & glowing plasma core beacon
  const coreGeo = ctx.getCachedGeo('aquilo_fusion_core', () => new THREE.CylinderGeometry(1.5, 1.9, 5.4, 16));
  addMesh(g, coreGeo, ctx.mats.steelDark, 0, 3.4, 0);
  const orbGeo = ctx.getCachedGeo('aquilo_fusion_orb', () => new THREE.SphereGeometry(1.15, 16, 12));
  addMesh(g, orbGeo, ctx.mats.cyanGlow, 0, 6.2, 0);

  // Corner fluoroketone & plasma manifolds
  for (const sx of [-4.6, 4.6]) {
    for (const sz of [-4.6, 4.6]) {
      addMesh(g, ctx.chamferedBox(1.8, 2.6, 1.8), ctx.mats.ceramicWhite, sx, 2.0, sz);
    }
  }
  return g;
}

function buildFusionGeneratorModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 3x5 = 7.5m x 12.5m axial MHD plasma turbine
  const g = new THREE.Group();
  const w = 3 * CAPYTORIO_TILE_SIZE; // 7.5m
  const d = 5 * CAPYTORIO_TILE_SIZE; // 12.5m

  // Base chassis
  addMesh(g, ctx.chamferedBox(w * 0.88, 0.6, d * 0.9), ctx.mats.steelDark, 0, 0.3, 0);

  // Axial MHD plasma accelerator barrel
  const barrelGeo = ctx.getCachedGeo('aquilo_fgen_barrel', () => new THREE.CylinderGeometry(1.65, 1.85, d * 0.72, 16));
  addMesh(g, barrelGeo, ctx.mats.steelLight, 0, 2.35, 0, Math.PI / 2, 0, 0);

  // 4 glowing plasma choke coils + copper stator rings along Z
  const ringGeo = ctx.getCachedGeo('aquilo_fgen_ring', () => new THREE.TorusGeometry(1.92, 0.22, 10, 20));
  for (const z of [-3.3, -1.1, 1.1, 3.3]) {
    addMesh(g, ringGeo, ctx.mats.cyanGlow, 0, 2.35, z);
  }

  // Side high-voltage busbars & hot-fluoroketone radiator fins
  for (const sx of [-2.4, 2.4]) {
    addMesh(g, ctx.chamferedBox(0.75, 2.2, d * 0.66), ctx.mats.ceramicWhite, sx, 1.7, 0);
    addMesh(g, ctx.chamferedBox(0.3, 0.45, d * 0.62), ctx.mats.copper, sx, 3.0, 0);
  }
  return g;
}

function buildRailgunTurretModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 3x5 = 7.5m x 12.5m electromagnetic railgun cannon
  const g = new THREE.Group();
  const w = 3 * CAPYTORIO_TILE_SIZE; // 7.5m
  const d = 5 * CAPYTORIO_TILE_SIZE; // 12.5m

  // Armored turntable mount & capacitor base
  addMesh(g, ctx.chamferedBox(w * 0.88, 0.65, d * 0.86), ctx.mats.steelDark, 0, 0.325, 0);
  const baseCyl = ctx.getCachedGeo('aquilo_rg_turntable', () => new THREE.CylinderGeometry(2.5, 2.8, 0.85, 16));
  addMesh(g, baseCyl, ctx.mats.steelLight, 0, 1.05, 0.6);

  // Twin parallel electromagnetic accelerator rails extending forward (-Z)
  for (const sx of [-0.95, 0.95]) {
    addMesh(g, ctx.chamferedBox(0.65, 1.15, d * 0.78), ctx.mats.ceramicWhite, sx, 2.35, -0.5);
    addMesh(g, ctx.chamferedBox(0.22, 0.38, d * 0.74), ctx.mats.cyanGlow, sx * 0.58, 2.35, -0.5);
  }

  // Breech capacitor banks & recoil dampener housing
  addMesh(g, ctx.chamferedBox(3.4, 2.1, 3.0), ctx.mats.steelDark, 0, 2.35, 3.1);
  addMesh(g, ctx.chamferedBox(2.2, 0.5, 1.8), ctx.mats.hazardYellow, 0, 3.55, 3.1);
  return g;
}

export function createAquiloModelRegistry(): CapytorioPlanetModelRegistry {
  return {
    hasDedicatedModel(variantItemId: string): boolean {
      return AQUILO_DEDICATED_VARIANTS.has(variantItemId);
    },
    skipsDefaultPlinth(variantItemId: string): boolean {
      return AQUILO_DEDICATED_VARIANTS.has(variantItemId);
    },
    buildVariantModel(
      variantItemId: string,
      ctx: CapytorioVariantBuildContext,
      _baseType: CapytorioMachineType
    ): THREE.Group | null {
      switch (variantItemId) {
        case 'cryogenic_plant':
          return buildCryogenicPlantModel(ctx);
        case 'fusion_reactor':
          return buildFusionReactorModel(ctx);
        case 'fusion_generator':
          return buildFusionGeneratorModel(ctx);
        case 'railgun_turret':
          return buildRailgunTurretModel(ctx);
        default:
          return null;
      }
    },
  };
}
