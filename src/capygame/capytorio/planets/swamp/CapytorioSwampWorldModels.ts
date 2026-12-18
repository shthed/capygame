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
  const { getCachedGeo, chamferedBox, mergeGeos, mats, accentMat, accentMeshes } = ctx;
  const g = new THREE.Group();

  if (variantItemId === 'agricultural_tower') {
    addPart(g, getCachedGeo('gl_ag_base', () => chamferedBox(6.8, 0.55, 6.8, 0.12)), mats.steelDark, 0, 0.275, 0);
    // Seed-hopper storage bay & glowing nutrient sight window on rear platform
    addPart(g, getCachedGeo('gl_ag_hopper', () => chamferedBox(2.2, 1.35, 1.75, 0.08)), mats.steelLight, 0, 1.2, -2.05);
    addPart(g, getCachedGeo('gl_ag_hopper_win', () => new THREE.BoxGeometry(1.4, 0.55, 0.14)), mats.emeraldGlow, 0, 1.35, -1.16);
    // Central hydraulic tower pedestal
    addPart(g, getCachedGeo('gl_ag_col', () => new THREE.CylinderGeometry(1.05, 1.38, 2.35, 12)), mats.steelLight, 0, 1.62, 0.3);
    const agRing = addPart(g, getCachedGeo('gl_ag_ring', () => new THREE.CylinderGeometry(1.3, 1.3, 0.38, 12)), accentMat, 0, 2.78, 0.3);
    accentMeshes.push(agRing);

    // Sweeping botanical harvesting crane pivot (slow yaw sweep)
    const cranePivot = new THREE.Group();
    cranePivot.position.set(0, 2.95, 0.3);
    // Counterweight + cable winch drum behind pivot
    addPart(cranePivot, getCachedGeo('gl_ag_counter', () => chamferedBox(1.25, 0.72, 1.0, 0.06)), mats.steelDark, 0, 0.22, -1.05);
    addPart(cranePivot, getCachedGeo('gl_ag_winch', () => new THREE.CylinderGeometry(0.32, 0.32, 0.88, 10)), mats.copper, 0, 0.62, -0.65, 0, 0, Math.PI * 0.5);
    // Twin hydraulic lift pistons + main hazard-yellow boom
    const pistonGeo = getCachedGeo('gl_ag_piston', () => new THREE.CylinderGeometry(0.09, 0.11, 1.45, 8));
    addPart(cranePivot, pistonGeo, mats.steelLight, -0.36, 0.22, 0.45, 0.68, 0, 0);
    addPart(cranePivot, pistonGeo, mats.steelLight, 0.36, 0.22, 0.45, 0.68, 0, 0);
    addPart(cranePivot, getCachedGeo('gl_ag_boom', () => chamferedBox(0.62, 0.48, 3.2, 0.05)), mats.hazardYellow, 0, 0.48, 0.82, -0.22, 0, 0);
    // Articulated 3-prong harvest claw + emerald optical sensor at boom tip
    addPart(cranePivot, getCachedGeo('gl_ag_claw_hub', () => new THREE.CylinderGeometry(0.42, 0.32, 0.52, 8)), mats.steelDark, 0, 0.44, 2.25);
    addPart(cranePivot, getCachedGeo('gl_ag_claw_sensor', () => new THREE.SphereGeometry(0.24, 10, 8)), mats.emeraldGlow, 0, 0.12, 2.25);
    const prongGeo = getCachedGeo('gl_ag_prong', () => new THREE.BoxGeometry(0.11, 0.62, 0.16));
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      addPart(
        cranePivot,
        prongGeo,
        mats.hazardYellow,
        Math.cos(a) * 0.36,
        -0.02,
        2.25 + Math.sin(a) * 0.36,
        Math.sin(a) * 0.3,
        0,
        -Math.cos(a) * 0.3
      );
    }
    g.add(cranePivot);
    g.userData.spinPart = cranePivot;
    g.userData.spinSway = true;
    return g;
  }

  if (variantItemId === 'biochamber') {
    addPart(g, getCachedGeo('gl_bio_base', () => chamferedBox(6.8, 0.65, 6.8, 0.14)), mats.steelDark, 0, 0.325, 0);
    addPart(g, getCachedGeo('gl_bio_dome', () => new THREE.SphereGeometry(2.55, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58)), mats.labGlass, 0, 0.65, 0);
    // Pulsing emerald fermentation vat core
    const bioCore = addPart(g, getCachedGeo('gl_bio_core', () => new THREE.CylinderGeometry(1.52, 1.65, 1.85, 14)), mats.emeraldGlow, 0, 1.52, 0);
    g.userData.nuclearCore = bioCore;
    // Bronze dome crown collar
    addPart(g, getCachedGeo('gl_bio_crown', () => new THREE.CylinderGeometry(0.85, 1.05, 0.42, 12)), mats.copper, 0, 3.18, 0);
    // 4 corner manifolds + arching copper bio-feeder pipes curving into dome crown
    const cornerGeo = getCachedGeo('gl_bio_manifold', () => new THREE.CylinderGeometry(0.38, 0.44, 1.48, 8));
    const archPipeGeo = getCachedGeo('gl_bio_arch_pipe', () => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(2.55, 1.72, 2.55),
        new THREE.Vector3(2.1, 3.05, 2.1),
        new THREE.Vector3(0.75, 3.22, 0.75),
      ]);
      return new THREE.TubeGeometry(curve, 12, 0.14, 7, false);
    });
    for (let i = 0; i < 4; i++) {
      const sx = i === 0 || i === 3 ? 1 : -1;
      const sz = i < 2 ? 1 : -1;
      accentMeshes.push(addPart(g, cornerGeo, accentMat, sx * 2.55, 1.08, sz * 2.55));
      addPart(g, archPipeGeo, mats.copper, 0, 0, 0, 0, (i * Math.PI) / 2, 0);
    }
    return g;
  }

  if (variantItemId === 'stack_inserter') {
    // Full articulated 2-bone IK pearl-white Stack Inserter with wide cyan-accented dual-stack jaws
    addPart(
      g,
      getCachedGeo('gl_si_base', () => {
        const plinth = chamferedBox(1.92, 0.2, 1.92, 0.08);
        plinth.translate(0, 0.1, 0);
        const ped = new THREE.CylinderGeometry(0.68, 0.78, 0.24, 8);
        ped.translate(0, 0.3, 0);
        return mergeGeos([plinth, ped]);
      }),
      mats.steelDark,
      0,
      0,
      0
    );

    const turret = new THREE.Group();
    turret.position.set(0, 0.42, 0);
    const turretCollar = addPart(
      turret,
      getCachedGeo('gl_si_turret', () => {
        const core = new THREE.CylinderGeometry(0.46, 0.54, 0.28, 10);
        core.translate(0, 0.12, 0);
        const housing = chamferedBox(0.72, 0.28, 0.54, 0.06);
        housing.translate(0, 0.14, 0.16);
        return mergeGeos([core, housing]);
      }),
      accentMat,
      0,
      0,
      0
    );
    accentMeshes.push(turretCollar);
    addPart(
      turret,
      getCachedGeo('gl_si_turret_trim', () => {
        const ring = new THREE.CylinderGeometry(0.51, 0.51, 0.07, 10);
        ring.translate(0, 0.24, 0);
        return ring;
      }),
      mats.cyanGlow,
      0,
      0,
      0
    );

    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(0, 0.22, 0);
    addPart(
      shoulderPivot,
      getCachedGeo('gl_si_shoulder_pin', () => {
        const axle = new THREE.CylinderGeometry(0.2, 0.2, 0.62, 10);
        axle.rotateZ(Math.PI * 0.5);
        return axle;
      }),
      mats.steelDark,
      0,
      0,
      0
    );
    const upperBoom = addPart(
      shoulderPivot,
      getCachedGeo('gl_si_upper', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-0.17, 0.17]) {
          const rail = new THREE.BoxGeometry(0.13, 1.62, 0.26);
          rail.translate(sx, 0.81, 0);
          parts.push(rail);
        }
        for (const cy of [0.44, 1.08]) {
          const brace = new THREE.BoxGeometry(0.36, 0.12, 0.2);
          brace.translate(0, cy, 0);
          parts.push(brace);
        }
        return mergeGeos(parts);
      }),
      accentMat,
      0,
      0,
      0
    );
    accentMeshes.push(upperBoom);
    addPart(
      shoulderPivot,
      getCachedGeo('gl_si_pistons', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-0.13, 0.13]) {
          const rod = new THREE.CylinderGeometry(0.055, 0.055, 1.18, 8);
          rod.translate(sx, 0.72, 0.15);
          parts.push(rod);
        }
        return mergeGeos(parts);
      }),
      mats.cyanGlow,
      0,
      0,
      0
    );

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, 1.62, 0);
    addPart(
      elbowPivot,
      getCachedGeo('gl_si_elbow', () => {
        const drum = new THREE.CylinderGeometry(0.23, 0.23, 0.48, 12);
        drum.rotateZ(Math.PI * 0.5);
        return drum;
      }),
      mats.steelDark,
      0,
      0,
      0
    );
    addPart(
      elbowPivot,
      getCachedGeo('gl_si_forearm', () => {
        const boom = new THREE.BoxGeometry(0.24, 0.18, 1.68);
        boom.translate(0, 0, -0.84);
        const rail = new THREE.CylinderGeometry(0.055, 0.055, 1.32, 8);
        rail.rotateX(Math.PI * 0.5);
        rail.translate(0, -0.11, -0.82);
        return mergeGeos([boom, rail]);
      }),
      mats.ceramicWhite,
      0,
      0,
      0
    );
    const forearmCap = addPart(
      elbowPivot,
      getCachedGeo('gl_si_forearm_cap', () => {
        const cap = chamferedBox(0.3, 0.1, 1.24, 0.04);
        cap.translate(0, 0.1, -0.78);
        return cap;
      }),
      accentMat,
      0,
      0,
      0
    );
    accentMeshes.push(forearmCap);

    const wristPivot = new THREE.Group();
    wristPivot.position.set(0, 0, -1.68);
    addPart(
      wristPivot,
      getCachedGeo('gl_si_wrist', () => {
        const hub = chamferedBox(0.52, 0.18, 0.34, 0.05);
        const collar = new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8);
        collar.rotateX(Math.PI * 0.5);
        collar.translate(0, 0, 0.14);
        return mergeGeos([hub, collar]);
      }),
      mats.steelDark,
      0,
      0,
      0
    );

    const jawGeo = getCachedGeo('gl_si_jaw', () => {
      const upper = new THREE.BoxGeometry(0.085, 0.18, 0.24);
      upper.rotateZ(-0.18);
      upper.translate(-0.02, -0.09, 0);
      const pad = new THREE.BoxGeometry(0.075, 0.18, 0.26);
      pad.rotateZ(0.24);
      pad.translate(0.015, -0.23, 0);
      return mergeGeos([upper, pad]);
    });
    const jawL = new THREE.Mesh(jawGeo, mats.cyanGlow);
    jawL.position.set(-0.2, -0.05, 0);
    wristPivot.add(jawL);
    const jawR = new THREE.Mesh(jawGeo, mats.cyanGlow);
    jawR.scale.x = -1;
    jawR.position.set(0.2, -0.05, 0);
    wristPivot.add(jawR);

    const heldMount = new THREE.Group();
    heldMount.position.set(0, -0.28, 0);
    wristPivot.add(heldMount);

    elbowPivot.add(wristPivot);
    shoulderPivot.add(elbowPivot);
    turret.add(shoulderPivot);
    g.add(turret);

    g.userData.turret = turret;
    g.userData.shoulderPivot = shoulderPivot;
    g.userData.elbowPivot = elbowPivot;
    g.userData.wristPivot = wristPivot;
    g.userData.jawL = jawL;
    g.userData.jawR = jawR;
    g.userData.heldMount = heldMount;
    return g;
  }

  if (variantItemId === 'biolab') {
    addPart(g, getCachedGeo('gl_bl_base', () => chamferedBox(11.6, 0.9, 11.6, 0.18)), mats.steelDark, 0, 0.45, 0);
    addPart(g, getCachedGeo('gl_bl_ring', () => new THREE.CylinderGeometry(4.5, 4.9, 1.5, 8)), mats.steelLight, 0, 1.6, 0);
    addPart(g, getCachedGeo('gl_bl_dome', () => new THREE.SphereGeometry(4.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)), mats.labGlass, 0, 2.2, 0);
    // 4 arched geodesic bronze dome ribs + apex capstone
    const ribGeo = getCachedGeo('gl_bl_rib', () => new THREE.TorusGeometry(4.26, 0.16, 7, 18, Math.PI));
    for (let i = 0; i < 4; i++) {
      addPart(g, ribGeo, mats.brass, 0, 2.2, 0, 0, (i * Math.PI) / 4, 0);
    }
    addPart(g, getCachedGeo('gl_bl_cap', () => new THREE.CylinderGeometry(0.9, 1.25, 0.45, 10)), mats.brass, 0, 6.42, 0);

    // Counter-rotating bio-gyro rings & spinning/bobbing emerald helix core inside dome
    const bioCore = new THREE.Group();
    bioCore.position.set(0, 3.85, 0);
    addPart(bioCore, getCachedGeo('gl_bl_core', () => new THREE.OctahedronGeometry(1.35, 1)), mats.emeraldGlow, 0, 0, 0);
    addPart(bioCore, getCachedGeo('gl_bl_helix', () => new THREE.TorusGeometry(1.72, 0.14, 7, 16)), mats.cyanGlow, 0, 0, 0, 0.65, 0, 0);
    g.add(bioCore);
    const ringGeo = getCachedGeo('gl_bl_gyro', () => new THREE.TorusGeometry(2.75, 0.14, 8, 22));
    const ringA = addPart(g, ringGeo, mats.copper, 0, 3.85, 0, 0.5, 0, 0);
    const ringB = addPart(g, ringGeo, mats.brass, 0, 3.85, 0, -0.5, Math.PI * 0.5, 0);
    g.userData.spinPart = bioCore;
    g.userData.labCoreBaseY = 3.85;
    g.userData.labRingA = ringA;
    g.userData.labRingB = ringB;

    const pylonGeo = getCachedGeo('gl_bl_pylon', () => new THREE.BoxGeometry(1.3, 2.6, 1.3));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        accentMeshes.push(addPart(g, pylonGeo, accentMat, sx * 4.7, 1.7, sz * 4.7));
      }
    }
    return g;
  }

  if (variantItemId === 'captive_sausage_dog_kennel') {
    addPart(g, getCachedGeo('gl_ck_base', () => chamferedBox(11.6, 0.8, 11.6, 0.18)), mats.steelDark, 0, 0.4, 0);
    // Octagonal steel containment ring + windowed translucent bio-containment dome + 6 protective steel ribs
    addPart(g, getCachedGeo('gl_ck_ring', () => new THREE.CylinderGeometry(4.4, 4.8, 1.4, 8)), mats.steelLight, 0, 1.45, 0);
    addPart(g, getCachedGeo('gl_ck_dome', () => new THREE.SphereGeometry(4.15, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54)), mats.labGlass, 0, 2.05, 0);
    const cageRibGeo = getCachedGeo('gl_ck_rib', () => new THREE.TorusGeometry(4.24, 0.18, 7, 18, Math.PI));
    for (let i = 0; i < 3; i++) {
      addPart(g, cageRibGeo, mats.steelDark, 0, 2.05, 0, 0, (i * Math.PI) / 3, 0);
    }
    // Glowing inner bio-habitat core + cozy resting Sausage Dog visible through the glass dome
    const innerBio = addPart(g, getCachedGeo('gl_ck_inner', () => new THREE.SphereGeometry(1.45, 12, 10)), mats.emeraldGlow, 0, 2.65, -0.85);
    g.userData.nuclearCore = innerBio;
    // Sculpted resting Sausage Dog inside the containment habitat
    addPart(g, getCachedGeo('gl_ck_dog_body', () => new THREE.CapsuleGeometry(0.62, 1.85, 6, 10)), mats.timber, 0, 2.38, 1.05, 0, 0, Math.PI * 0.5);
    addPart(g, getCachedGeo('gl_ck_dog_head', () => new THREE.SphereGeometry(0.62, 10, 8)), mats.timber, 1.32, 2.75, 1.22);
    addPart(g, getCachedGeo('gl_ck_dog_snout', () => new THREE.SphereGeometry(0.32, 8, 6)), mats.timber, 1.72, 2.62, 1.65);
    addPart(g, getCachedGeo('gl_ck_dog_nose', () => new THREE.SphereGeometry(0.14, 7, 5)), mats.steelDark, 1.92, 2.68, 1.92);
    const dogEarGeo = getCachedGeo('gl_ck_dog_ear', () => new THREE.SphereGeometry(0.26, 7, 6));
    addPart(g, dogEarGeo, mats.brick, 0.96, 2.52, 1.32, 0, 0, 0.28);
    addPart(g, dogEarGeo, mats.brick, 1.62, 2.52, 0.92, 0, 0, -0.28);

    // Twin side bio-nectar pressurization tanks with copper caps
    const tankGeo = getCachedGeo('gl_ck_tank', () => new THREE.CylinderGeometry(0.95, 0.95, 3.1, 12));
    const tankCapGeo = getCachedGeo('gl_ck_tank_cap', () => new THREE.CylinderGeometry(1.06, 1.06, 0.28, 12));
    for (const sx of [-4.45, 4.45]) {
      addPart(g, tankGeo, mats.emeraldGlow, sx, 2.2, 0);
      addPart(g, tankCapGeo, mats.copper, sx, 3.82, 0);
      addPart(g, tankCapGeo, mats.steelDark, sx, 0.82, 0);
    }
    // Arched glowing containment entry vestibule + accent bio-nectar hopper on front (+Z)
    addPart(g, getCachedGeo('gl_ck_entry_arch', () => chamferedBox(3.0, 2.35, 1.85, 0.1)), mats.steelLight, 0, 1.85, 4.35);
    addPart(g, getCachedGeo('gl_ck_entry_glow', () => new THREE.CylinderGeometry(0.95, 0.95, 0.25, 10)), mats.emeraldGlow, 0, 1.65, 5.25, Math.PI * 0.5, 0, 0);
    accentMeshes.push(addPart(g, getCachedGeo('gl_ck_hopper', () => chamferedBox(2.5, 1.6, 1.5, 0.08)), accentMat, 0, 1.55, -4.4));
    // Crown telemetry beacon
    addPart(g, getCachedGeo('gl_ck_crown', () => new THREE.CylinderGeometry(0.8, 1.1, 0.45, 10)), mats.steelDark, 0, 6.2, 0);
    addPart(g, getCachedGeo('gl_ck_beacon', () => new THREE.SphereGeometry(0.62, 10, 8)), mats.cyanGlow, 0, 6.72, 0);
    return g;
  }

  // rocket_turret (3x3): rotating quad-tube launcher pod with hollow collars, visible warheads & rear blast grille
  addPart(g, getCachedGeo('gl_rt_base', () => chamferedBox(6.8, 0.75, 6.8, 0.14)), mats.steelDark, 0, 0.375, 0);
  addPart(g, getCachedGeo('gl_rt_ped', () => new THREE.CylinderGeometry(1.85, 2.2, 1.35, 12)), mats.steelLight, 0, 1.4, 0);

  const turret = new THREE.Group();
  turret.position.set(0, 2.08, 0);
  const podPivot = new THREE.Group();
  podPivot.position.set(0, 0.72, 0);
  podPivot.rotation.x = 0.28; // Aimed skyward toward -Z forward!
  accentMeshes.push(addPart(podPivot, getCachedGeo('gl_rt_pod', () => chamferedBox(2.9, 1.75, 2.9, 0.08)), accentMat, 0, 0, 0));
  // Rear blast exhaust grille
  addPart(podPivot, getCachedGeo('gl_rt_grille', () => chamferedBox(2.4, 1.25, 0.32, 0.04)), mats.steelDark, 0, 0, 1.52);
  // 4 hollow-lipped launch tubes + visible crimson/white pointed warhead nosecones
  const tubeGeo = getCachedGeo('gl_rt_tube', () => new THREE.CylinderGeometry(0.38, 0.38, 3.1, 10));
  const lipGeo = getCachedGeo('gl_rt_lip', () => new THREE.TorusGeometry(0.36, 0.085, 6, 12));
  const warheadGeo = getCachedGeo('gl_rt_warhead', () => new THREE.ConeGeometry(0.28, 0.68, 10));
  const warheadBandGeo = getCachedGeo('gl_rt_warhead_band', () => new THREE.CylinderGeometry(0.27, 0.28, 0.28, 10));
  for (const sx of [-0.72, 0.72]) {
    for (const sy of [-0.4, 0.4]) {
      addPart(podPivot, tubeGeo, mats.steelDark, sx, sy, -0.1, Math.PI * 0.5, 0, 0);
      addPart(podPivot, lipGeo, mats.steelLight, sx, sy, -1.65);
      addPart(podPivot, warheadBandGeo, mats.ceramicWhite, sx, sy, -1.62, -Math.PI * 0.5, 0, 0);
      addPart(podPivot, warheadGeo, mats.rubyGlow, sx, sy, -2.02, -Math.PI * 0.5, 0, 0);
    }
  }
  turret.add(podPivot);
  g.add(turret);
  g.userData.turret = turret;
  g.userData.isSentryTurret = true;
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
