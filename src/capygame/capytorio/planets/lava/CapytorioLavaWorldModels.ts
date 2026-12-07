/**
 * Dedicated procedural 3D silhouettes for Lava World Milestone 4 buildings & rolling stock.
 * Isolated inside the lazy `feature-capytorio-planet-lava_world` Rollup chunk so
 * `feature-capytorio-3d` stays lean and well under the 500 kB CI gate.
 *
 * Every model stays strictly within its canonical Factorio 2.1.26 tile footprint (`THREE.Box3` verified):
 * - `foundry` (`5x5`)
 * - `big_mining_drill` (`5x5`)
 * - `turbo_transport_belt` (`1x1`), `turbo_underground_belt` (`1x1`), `turbo_splitter` (`2x1`)
 * - `artillery_turret` (`3x3`)
 * - `artillery_wagon` (`2x6`)
 */

import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE, type CapytorioMachineType } from '../../core/CapytorioData';
import type { CapytorioVariantBuildContext } from '../../render/CapytorioVariantModels';
import type { CapytorioPlanetModelRegistry } from '../CapytorioPlanetContracts';

export const LAVA_WORLD_DEDICATED_MODEL_IDS: ReadonlySet<string> = new Set([
  'foundry',
  'big_mining_drill',
  'turbo_transport_belt',
  'turbo_underground_belt',
  'turbo_splitter',
  'artillery_turret',
  'artillery_wagon',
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
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  group.add(m);
  return m;
}

export function buildVulcanusVariantModel(
  variantItemId: string,
  ctx: CapytorioVariantBuildContext,
  _baseType: CapytorioMachineType
): THREE.Group | null {
  if (!LAVA_WORLD_DEDICATED_MODEL_IDS.has(variantItemId)) return null;
  const { getCachedGeo, chamferedBox, mats, accentMat, accentMeshes } = ctx;
  const T = CAPYTORIO_TILE_SIZE; // 2.5 m
  const group = new THREE.Group();

  if (variantItemId === 'foundry') {
    // 5x5 Foundry (12.5m x 12.5m): slag plinth, twin molten crucibles, glowing lava trough, heavy gantry
    const span = T * 5 * 0.94;
    addMesh(
      group,
      getCachedGeo('vulc_foundry_plinth', () => chamferedBox(span, 0.5, span, 0.08)),
      mats.steelDark,
      0,
      0.25,
      0
    );
    // Twin molten metal crucibles
    const crucibleGeo = getCachedGeo(
      'vulc_foundry_crucible',
      () => new THREE.CylinderGeometry(2.1, 2.4, 3.2, 12)
    );
    addMesh(group, crucibleGeo, mats.steelLight, -2.5, 2.0, -1.2);
    addMesh(group, crucibleGeo, mats.steelLight, 2.5, 2.0, -1.2);
    // Glowing molten magma pools inside crucibles
    const poolGeo = getCachedGeo('vulc_foundry_pool', () => new THREE.CylinderGeometry(1.75, 1.75, 0.22, 12));
    const poolL = addMesh(group, poolGeo, accentMat, -2.5, 3.55, -1.2);
    const poolR = addMesh(group, poolGeo, accentMat, 2.5, 3.55, -1.2);
    accentMeshes.push(poolL, poolR);
    // Front casting mold bed & glowing runner channels
    addMesh(
      group,
      getCachedGeo('vulc_foundry_mold', () => chamferedBox(span * 0.84, 0.75, 3.4, 0.06)),
      mats.concrete,
      0,
      0.85,
      3.1
    );
    const runner = addMesh(
      group,
      getCachedGeo('vulc_foundry_runner', () => new THREE.BoxGeometry(6.2, 0.16, 0.65)),
      accentMat,
      0,
      1.26,
      2.6
    );
    accentMeshes.push(runner);
    // Overhead crane gantry & exhaust stacks
    const colGeo = getCachedGeo('vulc_foundry_col', () => chamferedBox(0.75, 4.6, 0.75, 0.04));
    addMesh(group, colGeo, mats.hazardYellow, -4.6, 2.8, -4.2);
    addMesh(group, colGeo, mats.hazardYellow, 4.6, 2.8, -4.2);
    addMesh(
      group,
      getCachedGeo('vulc_foundry_beam', () => chamferedBox(10.0, 0.65, 0.9, 0.05)),
      mats.hazardYellow,
      0,
      5.0,
      -4.2
    );
    const stackGeo = getCachedGeo('vulc_foundry_stack', () => new THREE.CylinderGeometry(0.45, 0.6, 2.4, 10));
    addMesh(group, stackGeo, mats.steelDark, -3.6, 4.6, 1.4);
    addMesh(group, stackGeo, mats.steelDark, 3.6, 4.6, 1.4);
    return group;
  }

  if (variantItemId === 'big_mining_drill') {
    // 5x5 Big Mining Drill (12.5m x 12.5m): 4 corner outriggers, heavy central tungsten bore & front chute
    const span = T * 5 * 0.92;
    addMesh(
      group,
      getCachedGeo('vulc_bigdrill_frame', () => chamferedBox(span, 0.48, span, 0.08)),
      mats.steelDark,
      0,
      0.24,
      0
    );
    // 4 heavy hydraulic corner towers
    const legGeo = getCachedGeo('vulc_bigdrill_leg', () => chamferedBox(1.5, 3.4, 1.5, 0.06));
    const offset = span * 0.37;
    addMesh(group, legGeo, mats.steelLight, -offset, 2.1, -offset);
    addMesh(group, legGeo, mats.steelLight, offset, 2.1, -offset);
    addMesh(group, legGeo, mats.steelLight, -offset, 2.1, offset);
    addMesh(group, legGeo, mats.steelLight, offset, 2.1, offset);
    // Top rotary drive deck
    addMesh(
      group,
      getCachedGeo('vulc_bigdrill_deck', () => chamferedBox(span * 0.88, 0.9, span * 0.88, 0.08)),
      mats.hazardYellow,
      0,
      3.9,
      0
    );
    // Central tungsten-carbide spiral auger cone
    const auger = addMesh(
      group,
      getCachedGeo('vulc_bigdrill_auger', () => new THREE.CylinderGeometry(1.9, 0.65, 3.4, 12)),
      accentMat,
      0,
      1.9,
      0
    );
    accentMeshes.push(auger);
    // Front ore discharge chute facing -Z (dir = 0)
    addMesh(
      group,
      getCachedGeo('vulc_bigdrill_chute', () => chamferedBox(2.2, 1.1, 2.4, 0.05)),
      mats.steelDark,
      0,
      1.2,
      -span * 0.38
    );
    return group;
  }

  if (variantItemId === 'turbo_transport_belt') {
    // 1x1 Turbo belt (2.5m x 2.5m): reinforced dark tungsten rails + bright green chevron deck
    addMesh(
      group,
      getCachedGeo('vulc_turbo_belt_base', () => new THREE.BoxGeometry(T * 0.92, 0.24, T * 0.96)),
      mats.steelDark,
      0,
      0.12,
      0
    );
    const track = addMesh(
      group,
      getCachedGeo('vulc_turbo_belt_track', () => new THREE.BoxGeometry(T * 0.72, 0.08, T * 0.94)),
      accentMat,
      0,
      0.26,
      0
    );
    accentMeshes.push(track);
    return group;
  }

  if (variantItemId === 'turbo_underground_belt') {
    // 1x1 Turbo underground belt hood
    addMesh(
      group,
      getCachedGeo('vulc_turbo_ug_base', () => new THREE.BoxGeometry(T * 0.92, 0.24, T * 0.94)),
      mats.steelDark,
      0,
      0.12,
      0
    );
    const hood = addMesh(
      group,
      getCachedGeo('vulc_turbo_ug_hood', () => chamferedBox(T * 0.86, 0.95, T * 0.64, 0.05)),
      accentMat,
      0,
      0.66,
      -T * 0.12
    );
    accentMeshes.push(hood);
    return group;
  }

  if (variantItemId === 'turbo_splitter') {
    // 2x1 Turbo splitter (5.0m x 2.5m)
    addMesh(
      group,
      getCachedGeo('vulc_turbo_split_base', () => chamferedBox(T * 1.92, 0.36, T * 0.92, 0.04)),
      mats.steelDark,
      0,
      0.18,
      0
    );
    const bridge = addMesh(
      group,
      getCachedGeo('vulc_turbo_split_bridge', () => chamferedBox(T * 1.82, 0.56, T * 0.44, 0.05)),
      accentMat,
      0,
      0.64,
      0
    );
    accentMeshes.push(bridge);
    return group;
  }

  if (variantItemId === 'artillery_turret') {
    // 3x3 Artillery Turret (7.5m x 7.5m): octagonal concrete bunker, rotating siege breech & long cannon
    const span = T * 3 * 0.92;
    addMesh(
      group,
      getCachedGeo('vulc_arty_base', () => new THREE.CylinderGeometry(span * 0.46, span * 0.5, 0.85, 8)),
      mats.concrete,
      0,
      0.425,
      0
    );
    addMesh(
      group,
      getCachedGeo('vulc_arty_ring', () => new THREE.CylinderGeometry(span * 0.36, span * 0.4, 0.65, 10)),
      mats.steelDark,
      0,
      1.15,
      0
    );
    const turretHousing = addMesh(
      group,
      getCachedGeo('vulc_arty_breech', () => chamferedBox(2.8, 1.45, 3.2, 0.08)),
      accentMat,
      0,
      2.1,
      0.35
    );
    accentMeshes.push(turretHousing);
    // Long elevated siege barrel staying cleanly inside the 7.5m horizontal footprint
    addMesh(
      group,
      getCachedGeo('vulc_arty_barrel', () => new THREE.CylinderGeometry(0.28, 0.38, 4.4, 10)),
      mats.steelLight,
      0,
      3.15,
      -1.35,
      Math.PI * 0.35,
      0,
      0
    );
    return group;
  }

  if (variantItemId === 'artillery_wagon') {
    // 2x6 Artillery Wagon (5.0m x 15.0m): armored rail flatbed + center rotating siege turret
    const w = T * 2 * 0.86;
    const len = T * 6 * 0.92;
    addMesh(
      group,
      getCachedGeo('vulc_artywag_chassis', () => chamferedBox(w, 0.65, len, 0.06)),
      mats.steelDark,
      0,
      0.72,
      0
    );
    // Front & rear bogie trucks
    const bogieGeo = getCachedGeo('vulc_artywag_bogie', () => chamferedBox(w * 0.82, 0.5, 2.8, 0.04));
    addMesh(group, bogieGeo, mats.steelLight, 0, 0.25, -len * 0.33);
    addMesh(group, bogieGeo, mats.steelLight, 0, 0.25, len * 0.33);
    // Armored turret housing & cannon
    const turret = addMesh(
      group,
      getCachedGeo('vulc_artywag_turret', () => chamferedBox(w * 0.72, 1.4, 3.8, 0.08)),
      accentMat,
      0,
      1.72,
      0.4
    );
    accentMeshes.push(turret);
    addMesh(
      group,
      getCachedGeo('vulc_artywag_barrel', () => new THREE.CylinderGeometry(0.26, 0.36, 5.2, 10)),
      mats.steelLight,
      0,
      2.65,
      -2.2,
      Math.PI * 0.42,
      0,
      0
    );
    return group;
  }

  return null;
}

export function createLavaWorldModelRegistry(): CapytorioPlanetModelRegistry {
  return {
    buildVariantModel: buildVulcanusVariantModel,
    hasDedicatedModel(variantItemId: string): boolean {
      return LAVA_WORLD_DEDICATED_MODEL_IDS.has(variantItemId);
    },
    skipsDefaultPlinth(variantItemId: string): boolean {
      return LAVA_WORLD_DEDICATED_MODEL_IDS.has(variantItemId);
    },
  };
}
