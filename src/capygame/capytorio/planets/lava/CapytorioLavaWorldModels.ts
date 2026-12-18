/**
 * Dedicated procedural 3D silhouettes for Lava World Milestone 4 buildings & rolling stock.
 * Isolated inside the lazy `feature-capytorio-planet-lava_world` Rollup chunk so
 * `feature-capytorio-3d` stays lean and well under the 500 kB CI gate.
 *
 * Every model stays strictly within its canonical Factorio 2.1.26 tile footprint (`THREE.Box3` verified):
 * - `foundry` (`5x5`)
 * - `big_mining_drill` (`5x5`)
 * - `artillery_turret` (`3x3`)
 * - `artillery_wagon` (`2x6`)
 * (`turbo_transport_belt`, `turbo_underground_belt`, and `turbo_splitter` inherit the full
 * GPU-instanced Tier-4 green scrolling belt, depth-punched tunnel, and dual-rotor splitter pipelines.)
 */

import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE, type CapytorioMachineType } from '../../core/CapytorioData';
import type { CapytorioVariantBuildContext } from '../../render/CapytorioVariantModels';
import type { CapytorioPlanetModelRegistry } from '../CapytorioPlanetContracts';

export const LAVA_WORLD_DEDICATED_MODEL_IDS: ReadonlySet<string> = new Set([
  'foundry',
  'big_mining_drill',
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
  m.castShadow = true;
  m.receiveShadow = true;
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
    // 5x5 Foundry (12.5m x 12.5m): slag plinth, twin copper-collared crucibles, emissive molten pools, animated ladle trolley
    const span = T * 5 * 0.94;
    addMesh(
      group,
      getCachedGeo('vulc_foundry_plinth', () => chamferedBox(span, 0.5, span, 0.08)),
      mats.steelDark,
      0,
      0.25,
      0
    );
    // Twin molten metal crucibles with copper cooling collars
    const crucibleGeo = getCachedGeo(
      'vulc_foundry_crucible',
      () => new THREE.CylinderGeometry(2.1, 2.4, 3.2, 12)
    );
    const collarGeo = getCachedGeo(
      'vulc_foundry_collar',
      () => new THREE.TorusGeometry(2.26, 0.16, 8, 18)
    );
    const rimGeo = getCachedGeo(
      'vulc_foundry_rim',
      () => new THREE.TorusGeometry(1.98, 0.14, 8, 18)
    );
    for (const sx of [-2.5, 2.5]) {
      addMesh(group, crucibleGeo, mats.steelLight, sx, 2.0, -1.2);
      addMesh(group, collarGeo, mats.copper, sx, 1.55, -1.2, Math.PI * 0.5, 0, 0);
      addMesh(group, collarGeo, mats.copper, sx, 2.65, -1.2, Math.PI * 0.5, 0, 0);
      addMesh(group, rimGeo, mats.steelDark, sx, 3.6, -1.2, Math.PI * 0.5, 0, 0);
    }
    // Emissive glowing molten magma pools inside crucibles (kept emissive, not dulled by accentMat)
    const poolGeo = getCachedGeo('vulc_foundry_pool', () => new THREE.CylinderGeometry(1.78, 1.78, 0.22, 14));
    addMesh(group, poolGeo, mats.rubyGlow, -2.5, 3.55, -1.2);
    addMesh(group, poolGeo, mats.rubyGlow, 2.5, 3.55, -1.2);

    // Side accent heat-shield plates so factory tint still pops
    const shieldGeo = getCachedGeo('vulc_foundry_shield', () => chamferedBox(0.45, 2.2, 4.2, 0.05));
    const shieldL = addMesh(group, shieldGeo, accentMat, -5.2, 1.65, -1.0);
    const shieldR = addMesh(group, shieldGeo, accentMat, 5.2, 1.65, -1.0);
    accentMeshes.push(shieldL, shieldR);

    // Front casting mold bed & glowing runner channels
    addMesh(
      group,
      getCachedGeo('vulc_foundry_mold', () => chamferedBox(span * 0.84, 0.75, 3.4, 0.06)),
      mats.concrete,
      0,
      0.85,
      3.1
    );
    addMesh(
      group,
      getCachedGeo('vulc_foundry_runner', () => new THREE.BoxGeometry(6.4, 0.18, 0.7)),
      mats.rubyGlow,
      0,
      1.26,
      2.6
    );
    // Ingot mold pockets along front apron
    const moldPocketGeo = getCachedGeo('vulc_foundry_pocket', () => chamferedBox(1.3, 0.22, 1.1, 0.03));
    for (const sx of [-2.8, 0, 2.8]) {
      addMesh(group, moldPocketGeo, mats.steelDark, sx, 1.28, 3.9);
    }

    // Overhead crane gantry spanning above twin crucibles + animated pouring ladle trolley
    const colGeo = getCachedGeo('vulc_foundry_col', () => chamferedBox(0.75, 4.9, 0.75, 0.04));
    addMesh(group, colGeo, mats.hazardYellow, -4.6, 2.95, -1.2);
    addMesh(group, colGeo, mats.hazardYellow, 4.6, 2.95, -1.2);
    addMesh(
      group,
      getCachedGeo('vulc_foundry_beam', () => chamferedBox(10.0, 0.62, 0.88, 0.05)),
      mats.hazardYellow,
      0,
      5.2,
      -1.2
    );

    const ladleTrolley = new THREE.Group();
    ladleTrolley.position.set(0, 4.82, -1.2);
    addMesh(
      ladleTrolley,
      getCachedGeo('vulc_foundry_carriage', () => chamferedBox(1.4, 0.42, 1.05, 0.04)),
      mats.steelDark,
      0,
      0.06,
      0
    );
    const yokeGeo = getCachedGeo('vulc_foundry_yoke', () => new THREE.CylinderGeometry(0.08, 0.08, 0.78, 7));
    addMesh(ladleTrolley, yokeGeo, mats.steelDark, -0.56, -0.28, 0);
    addMesh(ladleTrolley, yokeGeo, mats.steelDark, 0.56, -0.28, 0);
    addMesh(
      ladleTrolley,
      getCachedGeo('vulc_foundry_ladle', () => new THREE.CylinderGeometry(0.62, 0.48, 0.85, 10)),
      mats.steelLight,
      0,
      -0.62,
      0
    );
    addMesh(
      ladleTrolley,
      getCachedGeo('vulc_foundry_ladle_glow', () => new THREE.CylinderGeometry(0.5, 0.5, 0.14, 10)),
      mats.rubyGlow,
      0,
      -0.2,
      0
    );
    group.add(ladleTrolley);
    group.userData.ladleTrolley = ladleTrolley;

    // Rear exhaust stacks with flanged crowns
    const stackGeo = getCachedGeo('vulc_foundry_stack', () => new THREE.CylinderGeometry(0.45, 0.6, 2.6, 10));
    const stackCapGeo = getCachedGeo('vulc_foundry_stack_cap', () => new THREE.TorusGeometry(0.48, 0.09, 6, 12));
    for (const sx of [-3.6, 3.6]) {
      addMesh(group, stackGeo, mats.steelDark, sx, 4.2, -4.1);
      addMesh(group, stackCapGeo, mats.copper, sx, 5.45, -4.1, Math.PI * 0.5, 0, 0);
    }
    return group;
  }

  if (variantItemId === 'big_mining_drill') {
    // 5x5 Big Mining Drill (12.5m x 12.5m): 4 corner hydraulic towers, OPEN rotary bore, 4-jaw crusher & spinning tungsten auger
    const span = T * 5 * 0.92;
    addMesh(
      group,
      getCachedGeo('vulc_bigdrill_frame', () => chamferedBox(span, 0.48, span, 0.08)),
      mats.steelDark,
      0,
      0.24,
      0
    );
    // Recessed dark bore pit floor
    addMesh(
      group,
      getCachedGeo('vulc_bigdrill_pit', () => new THREE.CylinderGeometry(2.65, 2.65, 0.12, 14)),
      mats.darkVoid,
      0,
      0.5,
      0
    );
    // 4 heavy hydraulic corner towers + pistons
    const legGeo = getCachedGeo('vulc_bigdrill_leg', () => chamferedBox(1.5, 3.6, 1.5, 0.06));
    const pistonGeo = getCachedGeo('vulc_bigdrill_piston', () => new THREE.CylinderGeometry(0.32, 0.36, 3.2, 8));
    const offset = span * 0.37;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addMesh(group, legGeo, mats.steelLight, sx * offset, 2.2, sz * offset);
        addMesh(group, pistonGeo, mats.copper, sx * (offset - 0.85), 2.1, sz * (offset - 0.85));
      }
    }
    // Open-center perimeter rotary gantry ring (4 perimeter beams framing the spinning tungsten bore!)
    const beamXGeo = getCachedGeo('vulc_bigdrill_beam_x', () => chamferedBox(span * 0.88, 0.85, 1.55, 0.07));
    const beamZGeo = getCachedGeo('vulc_bigdrill_beam_z', () => chamferedBox(1.55, 0.85, span * 0.62, 0.07));
    addMesh(group, beamXGeo, mats.hazardYellow, 0, 3.95, -offset);
    addMesh(group, beamXGeo, mats.hazardYellow, 0, 3.95, offset);
    addMesh(group, beamZGeo, mats.hazardYellow, -offset, 3.95, 0);
    addMesh(group, beamZGeo, mats.hazardYellow, offset, 3.95, 0);

    // 4-jaw tungsten crusher collar framing the central rotary well
    const jawRingGeo = getCachedGeo('vulc_bigdrill_jawring', () => new THREE.TorusGeometry(2.55, 0.24, 8, 20));
    addMesh(group, jawRingGeo, mats.steelDark, 0, 3.65, 0, Math.PI * 0.5, 0, 0);
    const jawGeo = getCachedGeo('vulc_bigdrill_jaw', () => chamferedBox(0.95, 0.65, 1.2, 0.05));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const jaw = addMesh(
        group,
        jawGeo,
        accentMat,
        Math.cos(a) * 2.45,
        3.55,
        Math.sin(a) * 2.45,
        0,
        -a,
        0
      );
      accentMeshes.push(jaw);
    }

    // Spinning central tungsten-carbide rotary drill head + true 3D multi-turn helical spiral auger flight & teeth
    const spinHead = new THREE.Group();
    spinHead.position.set(0, 2.0, 0);
    const auger = addMesh(
      spinHead,
      getCachedGeo('vulc_bigdrill_auger', () => new THREE.CylinderGeometry(1.85, 0.72, 3.4, 10)),
      accentMat,
      0,
      0,
      0
    );
    accentMeshes.push(auger);
    const helixGeo = getCachedGeo('vulc_bigdrill_helix', () => {
      const pts: THREE.Vector3[] = [];
      const turns = 2.75;
      const steps = 36;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ang = t * Math.PI * 2 * turns;
        const y = -1.55 + t * 3.1;
        const rad = 0.78 + t * 1.15;
        pts.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.22, 6, false);
    });
    addMesh(spinHead, helixGeo, mats.steelLight, 0, 0, 0);
    const toothGeo = getCachedGeo('vulc_bigdrill_tooth', () => chamferedBox(0.32, 0.26, 0.42, 0.03));
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 6;
      const ang = t * Math.PI * 2 * 2.75;
      const y = -1.55 + t * 3.1;
      const rad = 0.92 + t * 1.18;
      addMesh(spinHead, toothGeo, mats.copper, Math.cos(ang) * rad, y, Math.sin(ang) * rad, 0, -ang, 0);
    }
    addMesh(
      spinHead,
      getCachedGeo('vulc_bigdrill_cap', () => new THREE.CylinderGeometry(1.1, 1.4, 0.65, 8)),
      mats.steelDark,
      0,
      1.95,
      0
    );
    group.add(spinHead);
    group.userData.spinPart = spinHead;
    group.userData.spinBaseY = 2.0;

    // Front ore discharge chute facing -Z (dir = 0) + status lamp
    addMesh(
      group,
      getCachedGeo('vulc_bigdrill_chute', () => chamferedBox(2.4, 1.15, 2.4, 0.05)),
      mats.steelDark,
      0,
      1.2,
      -span * 0.38
    );
    addMesh(
      group,
      getCachedGeo('vulc_bigdrill_chute_lip', () => chamferedBox(2.1, 0.18, 0.55, 0.03)),
      mats.hazardYellow,
      0,
      1.8,
      -span * 0.45
    );
    const lamp = addMesh(
      group,
      getCachedGeo('vulc_bigdrill_lamp', () => new THREE.SphereGeometry(0.32, 10, 8)),
      mats.statusLampIdle,
      0,
      4.55,
      -offset
    );
    group.userData.statusLamp = lamp;
    return group;
  }

  if (variantItemId === 'artillery_turret') {
    // 3x3 Artillery Turret (7.5m x 7.5m): octagonal concrete bunker, rotating siege breech turret, recoil cylinders & muzzle brake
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
      getCachedGeo('vulc_arty_ring', () => new THREE.CylinderGeometry(span * 0.36, span * 0.4, 0.65, 12)),
      mats.steelDark,
      0,
      1.15,
      0
    );

    const turret = new THREE.Group();
    turret.position.set(0, 1.48, 0);
    const turretHousing = addMesh(
      turret,
      getCachedGeo('vulc_arty_breech', () => chamferedBox(2.8, 1.45, 3.2, 0.08)),
      accentMat,
      0,
      0.62,
      0.35
    );
    accentMeshes.push(turretHousing);
    // Rear ammo bustle & commander hatch
    addMesh(
      turret,
      getCachedGeo('vulc_arty_bustle', () => chamferedBox(2.2, 0.95, 0.85, 0.06)),
      mats.steelDark,
      0,
      0.68,
      2.15
    );
    addMesh(
      turret,
      getCachedGeo('vulc_arty_hatch', () => new THREE.CylinderGeometry(0.45, 0.5, 0.22, 10)),
      mats.steelLight,
      -0.65,
      1.42,
      0.65
    );
    // Twin hydraulic recoil cylinders flanking the cannon breech
    const recoilGeo = getCachedGeo('vulc_arty_recoil', () => new THREE.CylinderGeometry(0.16, 0.18, 1.75, 8));
    for (const sx of [-0.52, 0.52]) {
      addMesh(turret, recoilGeo, mats.copper, sx, 1.05, -0.75, Math.PI * 0.36, 0, 0);
    }
    // Long elevated siege barrel staying cleanly inside the 7.5m horizontal footprint
    addMesh(
      turret,
      getCachedGeo('vulc_arty_barrel', () => new THREE.CylinderGeometry(0.28, 0.38, 4.1, 10)),
      mats.steelLight,
      0,
      1.58,
      -1.22,
      Math.PI * 0.36,
      0,
      0
    );
    // Slotted heavy muzzle brake collar at tip
    addMesh(
      turret,
      getCachedGeo('vulc_arty_brake', () => new THREE.CylinderGeometry(0.4, 0.38, 0.62, 10)),
      mats.steelDark,
      0,
      2.42,
      -3.05,
      Math.PI * 0.36,
      0,
      0
    );
    group.add(turret);
    group.userData.turret = turret;
    group.userData.isSentryTurret = true;
    return group;
  }

  if (variantItemId === 'artillery_wagon') {
    // 2x6 Artillery Wagon (5.0m x 15.0m): armored gunmetal flatbed, stabilizer outriggers, crimson siege turret & muzzle brake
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
    // 4 hydraulic stabilizer outrigger jacks at flatbed corners
    const outriggerGeo = getCachedGeo('vulc_artywag_outrigger', () => chamferedBox(0.42, 0.72, 0.72, 0.04));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addMesh(group, outriggerGeo, mats.hazardYellow, sx * (w * 0.5 - 0.14), 0.42, sz * 4.5);
      }
    }
    // Armored crimson turret housing, recoil cylinders & long siege cannon
    const turret = addMesh(
      group,
      getCachedGeo('vulc_artywag_turret', () => chamferedBox(w * 0.74, 1.45, 3.9, 0.08)),
      accentMat,
      0,
      1.75,
      0.5
    );
    accentMeshes.push(turret);
    const recoilGeo = getCachedGeo('vulc_artywag_recoil', () => new THREE.CylinderGeometry(0.16, 0.18, 2.1, 8));
    for (const sx of [-0.52, 0.52]) {
      addMesh(group, recoilGeo, mats.copper, sx, 2.25, -1.25, Math.PI * 0.42, 0, 0);
    }
    addMesh(
      group,
      getCachedGeo('vulc_artywag_barrel', () => new THREE.CylinderGeometry(0.26, 0.38, 5.2, 10)),
      mats.steelLight,
      0,
      2.65,
      -2.2,
      Math.PI * 0.42,
      0,
      0
    );
    addMesh(
      group,
      getCachedGeo('vulc_artywag_brake', () => new THREE.CylinderGeometry(0.4, 0.38, 0.68, 10)),
      mats.steelDark,
      0,
      3.3,
      -4.72,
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
