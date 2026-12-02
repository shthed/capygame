import * as THREE from 'three';
import type { CapyMeshGroup } from './CapyModelGenerator';
import {
  FOOT_BL,
  FOOT_BR,
  FOOT_FL,
  FOOT_FR,
  type AnatomyCutawayWeights,
  type CapySkeletalPose,
} from './physics/CapySkeletalLocomotionSolver';
import type { AnatomySubsystemHighlightWeights } from './physics/CapyAnatomyExplorerMath';

interface LimbAnatomyNodes {
  skinUpper: THREE.Mesh;
  skinLower: THREE.Mesh;
  boneUpper: THREE.Group;
  boneLower: THREE.Group;
  bonePaw: THREE.Group;
  muscleUpper: THREE.Mesh;
  muscleLower: THREE.Mesh;
  tendonUpper: THREE.Mesh;
  tendonLower: THREE.Mesh;
  vesselArtery: THREE.Mesh;
  vesselVein: THREE.Mesh;
  nerveTrunk: THREE.Mesh;
  nerveLower: THREE.Mesh;
}

interface BloodPulseTrack {
  points: ReadonlyArray<readonly [number, number, number]>;
  isArtery: boolean;
  phaseOffset: number;
  speedMult: number;
}

interface NervePulseTrack {
  points: ReadonlyArray<readonly [number, number, number]>;
  footIndex: number; // -1 = central spine/brain, 0..3 = linked to paw FL/FR/BL/BR
  phaseOffset: number;
}

// Pre-allocated scratch math for zero per-frame heap allocations
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

const ARTERY_PULSE_COLOR = new THREE.Color(0xff2a44);
const VEIN_PULSE_COLOR = new THREE.Color(0x38bdf8);
const MOTOR_NERVE_COLOR = new THREE.Color(0x22d3ee);
const PAIN_NERVE_COLOR = new THREE.Color(0xff6b1a);
const BRAIN_BASE_EMISSIVE = new THREE.Color(0x3b2f63);
const BRAIN_ALERT_EMISSIVE = new THREE.Color(0xf97316);

// Torso blood vessel waypoints in hero local coordinates (torso centered around y=0.74, z=0.04)
const BLOOD_TRACKS: readonly BloodPulseTrack[] = [
  // Dorsal Aorta (heart -> abdomen -> pelvis)
  {
    points: [
      [0.03, 0.72, 0.34],
      [0.02, 0.84, 0.24],
      [0.01, 0.87, 0.02],
      [0.01, 0.84, -0.26],
      [0.0, 0.76, -0.48],
    ],
    isArtery: true,
    phaseOffset: 0.0,
    speedMult: 1.0,
  },
  // Carotid Artery Left (heart -> neck -> cranium)
  {
    points: [
      [-0.02, 0.75, 0.34],
      [-0.07, 0.88, 0.56],
      [-0.09, 1.04, 0.78],
      [-0.06, 1.16, 0.86],
    ],
    isArtery: true,
    phaseOffset: 0.22,
    speedMult: 1.15,
  },
  // Carotid Artery Right (heart -> neck -> cranium)
  {
    points: [
      [0.06, 0.75, 0.34],
      [0.08, 0.88, 0.56],
      [0.09, 1.04, 0.78],
      [0.06, 1.16, 0.86],
    ],
    isArtery: true,
    phaseOffset: 0.62,
    speedMult: 1.15,
  },
  // Left & Right Iliac/Femoral Arteries (pelvis -> hind hips)
  {
    points: [
      [0.0, 0.76, -0.46],
      [-0.18, 0.68, -0.48],
      [-0.34, 0.54, -0.48],
    ],
    isArtery: true,
    phaseOffset: 0.35,
    speedMult: 0.95,
  },
  {
    points: [
      [0.0, 0.76, -0.46],
      [0.18, 0.68, -0.48],
      [0.34, 0.54, -0.48],
    ],
    isArtery: true,
    phaseOffset: 0.85,
    speedMult: 0.95,
  },
  // Left & Right Subclavian/Brachial Arteries (aorta -> front shoulders)
  {
    points: [
      [0.0, 0.80, 0.32],
      [-0.18, 0.70, 0.44],
      [-0.34, 0.54, 0.52],
    ],
    isArtery: true,
    phaseOffset: 0.14,
    speedMult: 1.05,
  },
  {
    points: [
      [0.0, 0.80, 0.32],
      [0.18, 0.70, 0.44],
      [0.34, 0.54, 0.52],
    ],
    isArtery: true,
    phaseOffset: 0.54,
    speedMult: 1.05,
  },
  // Inferior Vena Cava (pelvis -> liver -> right atrium)
  {
    points: [
      [-0.04, 0.73, -0.48],
      [-0.05, 0.77, -0.22],
      [-0.04, 0.78, 0.06],
      [-0.03, 0.74, 0.32],
    ],
    isArtery: false,
    phaseOffset: 0.12,
    speedMult: 0.82,
  },
  // Jugular Veins (cranium -> neck -> heart)
  {
    points: [
      [-0.11, 1.12, 0.82],
      [-0.10, 0.94, 0.60],
      [-0.05, 0.76, 0.36],
    ],
    isArtery: false,
    phaseOffset: 0.45,
    speedMult: 0.86,
  },
  {
    points: [
      [0.11, 1.12, 0.82],
      [0.10, 0.94, 0.60],
      [0.04, 0.76, 0.36],
    ],
    isArtery: false,
    phaseOffset: 0.78,
    speedMult: 0.86,
  },
];

// Neural impulse tracks: brain -> spinal cord -> limb plexuses (reversed when afferent paw pain fires!)
const NERVE_TRACKS: readonly NervePulseTrack[] = [
  // Central Spinal Cord (brainstem -> cervical -> thoracic -> lumbar -> sacrum)
  {
    points: [
      [0, 1.16, 0.82],
      [0, 1.03, 0.66],
      [0, 0.96, 0.42],
      [0, 0.95, 0.12],
      [0, 0.93, -0.22],
      [0, 0.86, -0.54],
    ],
    footIndex: -1,
    phaseOffset: 0.0,
  },
  // Brachial Plexus -> Forelimb Left (FL = 0)
  {
    points: [
      [0, 1.16, 0.82],
      [-0.04, 0.98, 0.56],
      [-0.22, 0.76, 0.54],
      [-0.36, 0.53, 0.52],
    ],
    footIndex: FOOT_FL,
    phaseOffset: 0.15,
  },
  // Brachial Plexus -> Forelimb Right (FR = 1)
  {
    points: [
      [0, 1.16, 0.82],
      [0.04, 0.98, 0.56],
      [0.22, 0.76, 0.54],
      [0.36, 0.53, 0.52],
    ],
    footIndex: FOOT_FR,
    phaseOffset: 0.40,
  },
  // Sciatic Nerve -> Hindlimb Left (BL = 2)
  {
    points: [
      [0, 0.96, 0.40],
      [-0.03, 0.92, -0.15],
      [-0.14, 0.82, -0.46],
      [-0.37, 0.53, -0.48],
    ],
    footIndex: FOOT_BL,
    phaseOffset: 0.65,
  },
  // Sciatic Nerve -> Hindlimb Right (BR = 3)
  {
    points: [
      [0, 0.96, 0.40],
      [0.03, 0.92, -0.15],
      [0.14, 0.82, -0.46],
      [0.37, 0.53, -0.48],
    ],
    footIndex: FOOT_BR,
    phaseOffset: 0.88,
  },
];

function samplePolyline(
  points: ReadonlyArray<readonly [number, number, number]>,
  t01: number,
  out: THREE.Vector3
): void {
  const n = points.length;
  if (n === 0) {
    out.set(0, 0, 0);
    return;
  }
  if (n === 1) {
    out.set(points[0][0], points[0][1], points[0][2]);
    return;
  }
  const scaled = Math.max(0, Math.min(0.9999, t01)) * (n - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const a = points[idx];
  const b = points[Math.min(n - 1, idx + 1)];
  out.set(
    a[0] + (b[0] - a[0]) * frac,
    a[1] + (b[1] - a[1]) * frac,
    a[2] + (b[2] - a[2]) * frac
  );
}

function createTubeFromWaypoints(
  waypoints: ReadonlyArray<readonly [number, number, number]>,
  radius: number,
  tubularSegments: number = 18,
  radialSegments: number = 6
): THREE.TubeGeometry {
  const curvePts = waypoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(curvePts);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}

/**
 * Living, multi-layered 3D internal Capybara anatomy rig attached directly to `heroCapy`
 * and its articulated head & 4 limb joint hierarchies so every bone, muscle, tendon,
 * organ, vessel, and nerve moves seamlessly with the Capybara's real skeletal motion.
 *
 * Lazily imported on close zoom (< 4.5 m) so cold boot pays 0 KB.
 */
export class CapyAnatomyRig {
  private readonly hero: CapyMeshGroup;
  private readonly torsoAnatomyRoot = new THREE.Group();
  private readonly headAnatomyRoot = new THREE.Group();
  private readonly limbNodes: LimbAnatomyNodes[] = [];

  // Dedicated layer materials whose opacities cross-fade smoothly with camera depth
  private readonly skinMat: THREE.MeshPhysicalMaterial;
  private readonly muscleMat: THREE.MeshPhysicalMaterial;
  private readonly tendonMat: THREE.MeshStandardMaterial;
  private readonly boneMat: THREE.MeshStandardMaterial;
  private readonly skullBoneMat: THREE.MeshStandardMaterial;
  private readonly heartMat: THREE.MeshPhysicalMaterial;
  private readonly lungMat: THREE.MeshPhysicalMaterial;
  private readonly diaphragmMat: THREE.MeshStandardMaterial;
  private readonly liverMat: THREE.MeshPhysicalMaterial;
  private readonly stomachMat: THREE.MeshStandardMaterial;
  private readonly cecumMat: THREE.MeshStandardMaterial;
  private readonly kidneyMat: THREE.MeshStandardMaterial;
  private readonly arteryMat: THREE.MeshStandardMaterial;
  private readonly veinMat: THREE.MeshStandardMaterial;
  private readonly brainMat: THREE.MeshPhysicalMaterial;
  private readonly nerveMat: THREE.MeshStandardMaterial;
  private readonly bloodPulseMat: THREE.MeshBasicMaterial;
  private readonly nervePulseMat: THREE.MeshBasicMaterial;

  // Animated anatomical references
  private readonly vertebrae: THREE.Group[] = [];
  private readonly ribPairs: Array<{ left: THREE.Mesh; right: THREE.Mesh; baseX: number }> = [];
  private readonly sternumMesh: THREE.Mesh;
  private readonly scapulaL: THREE.Mesh;
  private readonly scapulaR: THREE.Mesh;
  private readonly pelvisGroup: THREE.Group;
  private readonly heartGroup: THREE.Group;
  private readonly lungL: THREE.Mesh;
  private readonly lungR: THREE.Mesh;
  private readonly diaphragmMesh: THREE.Mesh;
  private readonly liverGroup: THREE.Group;
  private readonly stomachMesh: THREE.Mesh;
  private readonly cecumGroup: THREE.Group;
  private readonly brainGroup: THREE.Group;
  private readonly torsoMusclesGroup: THREE.Group;
  private readonly torsoTendonsGroup: THREE.Group;
  private readonly skinShellGroup: THREE.Group;
  private readonly vascularGroup: THREE.Group;
  private readonly nervousGroup: THREE.Group;

  // Instanced blood cells & firing neural action potentials
  private readonly bloodPulseMesh: THREE.InstancedMesh;
  private readonly bloodPulseCount: number;
  private readonly nervePulseMesh: THREE.InstancedMesh;
  private readonly nervePulseCount: number;

  // Cached outer fur/coat meshes on the hero so cutaway fades cleanly without traversal
  private readonly outerCoatMeshes: THREE.Mesh[] = [];
  private readonly outerCoatMaterials = new Set<THREE.Material>();
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private attached = false;
  private bloodFlowClock = 0;
  private nerveFlowClock = 0;

  public constructor(hero: CapyMeshGroup) {
    this.hero = hero;
    this.torsoAnatomyRoot.name = 'CapyAnatomyTorsoRoot';
    this.torsoAnatomyRoot.userData.ignoreCameraFade = true;
    this.headAnatomyRoot.name = 'CapyAnatomyHeadRoot';
    this.headAnatomyRoot.userData.ignoreCameraFade = true;

    // 1. Collect hero outer coat meshes (cloning shared leg/muzzle/belly mats if needed so NPCs stay opaque)
    const visitedOuterMats = new Map<THREE.Material, THREE.Material>();
    hero.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj === hero.userData.headOrangeMesh) return;
      if (hero.userData.headStackMeshes?.includes(obj)) return;
      // Leave hat/mutation accessories untouched unless part of capy coat
      let p: THREE.Object3D | null = obj;
      while (p && p !== hero) {
        if (p === hero.userData.hatGroup || p === hero.userData.headOrangeGroup || p === hero.userData.mutationGroup) {
          return;
        }
        p = p.parent;
      }
      if (obj.material && !Array.isArray(obj.material)) {
        let mat = obj.material;
        if (mat.userData?.sharedAsset) {
          const existingClone = visitedOuterMats.get(mat);
          if (existingClone) {
            obj.material = existingClone;
            mat = existingClone;
          } else {
            const nextClone = mat.clone();
            nextClone.userData = { ...mat.userData, sharedAsset: false };
            visitedOuterMats.set(mat, nextClone);
            this.ownedMaterials.push(nextClone);
            obj.material = nextClone;
            mat = nextClone;
          }
        }
        this.outerCoatMaterials.add(mat);
        this.outerCoatMeshes.push(obj);
      }
    });

    // 2. Create anatomical PBR materials
    this.skinMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6a88c,
        emissive: 0x3a1812,
        emissiveIntensity: 0.14,
        roughness: 0.42,
        metalness: 0.0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );
    this.muscleMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xb52b34,
        emissive: 0x3b090e,
        emissiveIntensity: 0.16,
        roughness: 0.46,
        metalness: 0.04,
        clearcoat: 0.28,
        clearcoatRoughness: 0.42,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.tendonMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4eee4,
        emissive: 0x2c261f,
        emissiveIntensity: 0.14,
        roughness: 0.28,
        metalness: 0.08,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.boneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xefe7d6,
        emissive: 0x262018,
        emissiveIntensity: 0.10,
        roughness: 0.50,
        metalness: 0.05,
        transparent: true,
        opacity: 0,
        depthWrite: true,
      })
    );
    this.skullBoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf2ebd9,
        emissive: 0x241e15,
        emissiveIntensity: 0.10,
        roughness: 0.46,
        metalness: 0.05,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.heartMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdc2626,
        emissive: 0x6b0b12,
        emissiveIntensity: 0.36,
        roughness: 0.26,
        metalness: 0.04,
        clearcoat: 0.55,
        transparent: true,
        opacity: 0,
      })
    );
    this.lungMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf48fb1,
        emissive: 0x4d172c,
        emissiveIntensity: 0.18,
        roughness: 0.58,
        metalness: 0.0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.diaphragmMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc24152,
        emissive: 0x3b1018,
        emissiveIntensity: 0.14,
        roughness: 0.52,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.liverMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x7f1d1d,
        emissive: 0x2a0808,
        emissiveIntensity: 0.16,
        roughness: 0.30,
        clearcoat: 0.45,
        transparent: true,
        opacity: 0,
      })
    );
    this.stomachMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97757,
        emissive: 0x35170e,
        emissiveIntensity: 0.12,
        roughness: 0.48,
        transparent: true,
        opacity: 0,
      })
    );
    this.cecumMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc89a6a,
        emissive: 0x2d1f11,
        emissiveIntensity: 0.12,
        roughness: 0.54,
        transparent: true,
        opacity: 0,
      })
    );
    this.kidneyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x881337,
        emissive: 0x2d0713,
        emissiveIntensity: 0.14,
        roughness: 0.34,
        transparent: true,
        opacity: 0,
      })
    );
    this.arteryMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.42,
        roughness: 0.32,
        transparent: true,
        opacity: 0,
      })
    );
    this.veinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.34,
        roughness: 0.34,
        transparent: true,
        opacity: 0,
      })
    );
    this.brainMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf5c6d6,
        emissive: BRAIN_BASE_EMISSIVE.clone(),
        emissiveIntensity: 0.35,
        roughness: 0.42,
        clearcoat: 0.36,
        transparent: true,
        opacity: 0,
      })
    );
    this.nerveMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        transparent: true,
        opacity: 0,
      })
    );
    this.bloodPulseMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.nervePulseMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );

    // 3. Build Sub-dermal Skin Shell
    this.skinShellGroup = new THREE.Group();
    const torsoSkinGeo = this.trackGeo(new THREE.SphereGeometry(0.55, 22, 16));
    torsoSkinGeo.scale(0.95, 0.98, 1.38);
    const torsoSkin = new THREE.Mesh(torsoSkinGeo, this.skinMat);
    torsoSkin.position.set(0, 0.74, 0.04);
    torsoSkin.renderOrder = 4;
    this.skinShellGroup.add(torsoSkin);

    const headSkinGeo = this.trackGeo(new THREE.SphereGeometry(0.365, 20, 14));
    headSkinGeo.scale(0.92, 0.86, 1.14);
    const headSkin = new THREE.Mesh(headSkinGeo, this.skinMat);
    headSkin.position.set(0, 0.14, 0.05);
    headSkin.renderOrder = 4;
    this.headAnatomyRoot.add(headSkin);
    this.torsoAnatomyRoot.add(this.skinShellGroup);

    // 4. Build Articulated Skeleton (Spine, Ribcage, Sternum, Scapulae, Pelvis, Skull)
    const vertebraBodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.044, 0.048, 0.078, 8));
    vertebraBodyGeo.rotateX(Math.PI * 0.5);
    const spineProcessGeo = this.trackGeo(new THREE.BoxGeometry(0.022, 0.088, 0.042));
    const transProcessGeo = this.trackGeo(new THREE.BoxGeometry(0.115, 0.022, 0.032));

    // 14 vertebrae from cervical (z=+0.74) back to sacrum/tail (z=-0.68)
    for (let v = 0; v < 14; v++) {
      const frac = v / 13;
      const z = 0.74 - frac * 1.42;
      // Natural capybara dorsal arch peaking over mid-thorax/lumbar
      const y = 0.96 - Math.pow(frac - 0.38, 2) * 0.28 + (frac < 0.22 ? (0.22 - frac) * 0.45 : 0);
      const vGroup = new THREE.Group();
      vGroup.position.set(0, y, z);
      const body = new THREE.Mesh(vertebraBodyGeo, this.boneMat);
      const spinous = new THREE.Mesh(spineProcessGeo, this.boneMat);
      spinous.position.set(0, 0.055, -0.01);
      spinous.rotation.x = -0.26;
      const transverse = new THREE.Mesh(transProcessGeo, this.boneMat);
      transverse.position.set(0, 0.01, 0);
      vGroup.add(body, spinous, transverse);
      vGroup.userData.baseY = y;
      vGroup.userData.baseZ = z;
      vGroup.userData.frac = frac;
      this.vertebrae.push(vGroup);
      this.torsoAnatomyRoot.add(vGroup);
    }

    // 9 Paired Curved Costal Ribs + Sternum
    for (let r = 0; r < 9; r++) {
      const frac = r / 8;
      const z = 0.52 - frac * 0.64;
      const rx = 0.29 + Math.sin(frac * Math.PI) * 0.13;
      const ry = 0.26 + Math.sin(frac * Math.PI) * 0.08;
      const ribGeoL = this.trackGeo(
        createTubeFromWaypoints(
          [
            [-0.03, 0.94, z],
            [-rx * 0.82, 0.88, z - 0.02],
            [-rx, 0.72, z - 0.04],
            [-rx * 0.68, 0.54, z + 0.02],
            [-0.04, 0.48, z + 0.06],
          ],
          0.014,
          12,
          5
        )
      );
      const ribGeoR = this.trackGeo(
        createTubeFromWaypoints(
          [
            [0.03, 0.94, z],
            [rx * 0.82, 0.88, z - 0.02],
            [rx, 0.72, z - 0.04],
            [rx * 0.68, 0.54, z + 0.02],
            [0.04, 0.48, z + 0.06],
          ],
          0.014,
          12,
          5
        )
      );
      const ribL = new THREE.Mesh(ribGeoL, this.boneMat);
      const ribR = new THREE.Mesh(ribGeoR, this.boneMat);
      this.torsoAnatomyRoot.add(ribL, ribR);
      this.ribPairs.push({ left: ribL, right: ribR, baseX: 0 });
    }

    const sternumGeo = this.trackGeo(new THREE.BoxGeometry(0.065, 0.035, 0.62));
    this.sternumMesh = new THREE.Mesh(sternumGeo, this.boneMat);
    this.sternumMesh.position.set(0, 0.48, 0.25);
    this.torsoAnatomyRoot.add(this.sternumMesh);

    // Sliding Scapulae (shoulder blades)
    const scapulaGeo = this.trackGeo(new THREE.BoxGeometry(0.032, 0.30, 0.20));
    this.scapulaL = new THREE.Mesh(scapulaGeo, this.boneMat);
    this.scapulaL.position.set(-0.34, 0.76, 0.48);
    this.scapulaL.rotation.set(0.28, 0.14, 0.18);
    this.scapulaR = new THREE.Mesh(scapulaGeo, this.boneMat);
    this.scapulaR.position.set(0.34, 0.76, 0.48);
    this.scapulaR.rotation.set(0.28, -0.14, -0.18);
    this.torsoAnatomyRoot.add(this.scapulaL, this.scapulaR);

    // Pelvic Girdle (Ilium wings + Ischium)
    this.pelvisGroup = new THREE.Group();
    this.pelvisGroup.position.set(0, 0.76, -0.46);
    const iliumGeo = this.trackGeo(new THREE.SphereGeometry(0.16, 10, 8));
    iliumGeo.scale(0.55, 1.1, 1.55);
    const iliumL = new THREE.Mesh(iliumGeo, this.boneMat);
    iliumL.position.set(-0.24, 0.02, 0.02);
    iliumL.rotation.z = 0.24;
    const iliumR = new THREE.Mesh(iliumGeo, this.boneMat);
    iliumR.position.set(0.24, 0.02, 0.02);
    iliumR.rotation.z = -0.24;
    const sacrumBridge = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.42, 0.07, 0.14)),
      this.boneMat
    );
    sacrumBridge.position.set(0, 0.08, -0.02);
    this.pelvisGroup.add(iliumL, iliumR, sacrumBridge);
    this.torsoAnatomyRoot.add(this.pelvisGroup);

    // Capybara Skull (Cranium + Zygomatic Arches + Mandible + Hypsodont Rodent Incisors)
    const craniumGeo = this.trackGeo(new THREE.SphereGeometry(0.27, 16, 12));
    craniumGeo.scale(0.92, 0.80, 1.24);
    const cranium = new THREE.Mesh(craniumGeo, this.skullBoneMat);
    cranium.position.set(0, 0.16, 0.02);
    cranium.renderOrder = 3;
    const rostrum = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.24, 0.15, 0.34)),
      this.skullBoneMat
    );
    rostrum.position.set(0, 0.08, 0.35);
    const mandible = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.21, 0.08, 0.36)),
      this.skullBoneMat
    );
    mandible.position.set(0, -0.06, 0.27);
    const zygomaGeo = this.trackGeo(new THREE.TorusGeometry(0.11, 0.022, 6, 12, Math.PI));
    const zygomaL = new THREE.Mesh(zygomaGeo, this.skullBoneMat);
    zygomaL.position.set(-0.22, 0.10, 0.14);
    zygomaL.rotation.y = Math.PI * 0.5;
    const zygomaR = zygomaL.clone();
    zygomaR.position.x = 0.22;
    const skullIncisorGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6));
    const skullIncL = new THREE.Mesh(skullIncisorGeo, this.boneMat);
    skullIncL.position.set(-0.028, 0.01, 0.52);
    skullIncL.rotation.x = 0.26;
    const skullIncR = skullIncL.clone();
    skullIncR.position.x = 0.028;
    this.headAnatomyRoot.add(cranium, rostrum, mandible, zygomaL, zygomaR, skullIncL, skullIncR);

    // 5. Build Torso Skeletal Muscles & Pearly Tendons
    this.torsoMusclesGroup = new THREE.Group();
    this.torsoTendonsGroup = new THREE.Group();

    const epaxialGeo = this.trackGeo(new THREE.CapsuleGeometry(0.11, 0.92, 6, 10));
    epaxialGeo.rotateX(Math.PI * 0.5);
    const epaxialL = new THREE.Mesh(epaxialGeo, this.muscleMat);
    epaxialL.position.set(-0.16, 0.96, 0.02);
    const epaxialR = epaxialL.clone();
    epaxialR.position.x = 0.16;

    const latGeo = this.trackGeo(new THREE.SphereGeometry(0.28, 12, 10));
    latGeo.scale(0.45, 0.85, 1.55);
    const latL = new THREE.Mesh(latGeo, this.muscleMat);
    latL.position.set(-0.42, 0.78, 0.12);
    const latR = latL.clone();
    latR.position.x = 0.42;

    const gluteGeo = this.trackGeo(new THREE.SphereGeometry(0.24, 12, 10));
    gluteGeo.scale(0.85, 0.96, 1.15);
    const gluteL = new THREE.Mesh(gluteGeo, this.muscleMat);
    gluteL.position.set(-0.30, 0.72, -0.46);
    const gluteR = gluteL.clone();
    gluteR.position.x = 0.30;

    const trapGeo = this.trackGeo(new THREE.CapsuleGeometry(0.10, 0.34, 6, 8));
    trapGeo.rotateX(Math.PI * 0.36);
    const trapL = new THREE.Mesh(trapGeo, this.muscleMat);
    trapL.position.set(-0.18, 0.94, 0.56);
    const trapR = trapL.clone();
    trapR.position.x = 0.18;

    const absGeo = this.trackGeo(new THREE.SphereGeometry(0.32, 12, 10));
    absGeo.scale(0.92, 0.32, 1.48);
    const absMesh = new THREE.Mesh(absGeo, this.muscleMat);
    absMesh.position.set(0, 0.46, 0.04);

    this.torsoMusclesGroup.add(epaxialL, epaxialR, latL, latR, gluteL, gluteR, trapL, trapR, absMesh);

    // Jaw Masseter muscles inside head
    const masseterGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 10, 8));
    masseterGeo.scale(0.65, 0.95, 1.25);
    const masseterL = new THREE.Mesh(masseterGeo, this.muscleMat);
    masseterL.position.set(-0.22, -0.02, 0.18);
    const masseterR = masseterL.clone();
    masseterR.position.x = 0.22;
    this.headAnatomyRoot.add(masseterL, masseterR);

    // Supraspinous & nuchal ligament / thoracolumbar fascia tendon sheets
    const nuchalTendon = new THREE.Mesh(
      this.trackGeo(
        createTubeFromWaypoints(
          [
            [0, 1.14, 0.78],
            [0, 1.05, 0.52],
            [0, 1.03, 0.14],
            [0, 1.01, -0.26],
            [0, 0.90, -0.58],
          ],
          0.022,
          16,
          6
        )
      ),
      this.tendonMat
    );
    const lineaAlbaTendon = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.045, 0.02, 0.88)),
      this.tendonMat
    );
    lineaAlbaTendon.position.set(0, 0.43, 0.04);
    this.torsoTendonsGroup.add(nuchalTendon, lineaAlbaTendon);
    this.torsoAnatomyRoot.add(this.torsoMusclesGroup, this.torsoTendonsGroup);

    // 6. Build Living Moving Internal Organs (Heart, Lungs, Trachea, Diaphragm, Liver, Stomach, Cecum, Kidneys)
    // 6a. Heart (4-chambered crimson silhouette + aortic arch)
    this.heartGroup = new THREE.Group();
    this.heartGroup.position.set(-0.04, 0.68, 0.34);
    const ventricles = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.115, 14, 12)),
      this.heartMat
    );
    ventricles.scale.set(0.88, 1.12, 0.95);
    ventricles.rotation.z = 0.24;
    const atria = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.082, 12, 10)),
      this.heartMat
    );
    atria.position.set(0.02, 0.085, 0.02);
    atria.scale.set(1.18, 0.74, 0.92);
    const aorticArch = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.072, 0.022, 6, 12, Math.PI * 1.15)),
      this.arteryMat
    );
    aorticArch.position.set(0.03, 0.11, -0.02);
    aorticArch.rotation.y = Math.PI * 0.5;
    this.heartGroup.add(ventricles, atria, aorticArch);
    this.torsoAnatomyRoot.add(this.heartGroup);

    // 6b. Respiratory System (Ringed Trachea + Lungs + Diaphragm)
    const trachea = new THREE.Mesh(
      this.trackGeo(
        createTubeFromWaypoints(
          [
            [0, 0.95, 0.72],
            [0, 0.82, 0.54],
            [0, 0.76, 0.36],
          ],
          0.026,
          10,
          6
        )
      ),
      this.tendonMat
    );
    this.torsoAnatomyRoot.add(trachea);

    const lungGeo = this.trackGeo(new THREE.SphereGeometry(0.165, 14, 12));
    lungGeo.scale(0.76, 0.92, 1.38);
    this.lungL = new THREE.Mesh(lungGeo, this.lungMat);
    this.lungL.position.set(-0.18, 0.76, 0.24);
    this.lungR = new THREE.Mesh(lungGeo, this.lungMat);
    this.lungR.position.set(0.18, 0.76, 0.24);
    this.torsoAnatomyRoot.add(this.lungL, this.lungR);

    const diaphragmGeo = this.trackGeo(new THREE.SphereGeometry(0.28, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48));
    diaphragmGeo.rotateX(Math.PI * 0.5);
    this.diaphragmMesh = new THREE.Mesh(diaphragmGeo, this.diaphragmMat);
    this.diaphragmMesh.position.set(0, 0.70, 0.04);
    this.torsoAnatomyRoot.add(this.diaphragmMesh);

    // 6c. Digestive & Abdominal Viscera (Liver, Stomach, Giant Capybara Cecum, Coiled Intestines, Kidneys)
    this.liverGroup = new THREE.Group();
    this.liverGroup.position.set(0.06, 0.66, -0.06);
    const liverMain = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.145, 12, 10)),
      this.liverMat
    );
    liverMain.scale.set(1.32, 0.72, 0.84);
    const liverLobe = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.095, 10, 8)),
      this.liverMat
    );
    liverLobe.position.set(-0.12, -0.02, 0.02);
    this.liverGroup.add(liverMain, liverLobe);
    this.torsoAnatomyRoot.add(this.liverGroup);

    const stomachGeo = this.trackGeo(new THREE.CapsuleGeometry(0.095, 0.15, 8, 10));
    stomachGeo.rotateZ(Math.PI * 0.35);
    this.stomachMesh = new THREE.Mesh(stomachGeo, this.stomachMat);
    this.stomachMesh.position.set(-0.12, 0.64, -0.14);
    this.torsoAnatomyRoot.add(this.stomachMesh);

    // Capybara herbivore signature: large spiraled fermenting Cecum + intestinal coils
    this.cecumGroup = new THREE.Group();
    this.cecumGroup.position.set(0, 0.60, -0.32);
    const cecumTube = new THREE.Mesh(
      this.trackGeo(
        createTubeFromWaypoints(
          [
            [-0.14, 0.06, 0.14],
            [-0.22, -0.04, -0.04],
            [-0.08, -0.09, -0.18],
            [0.14, -0.05, -0.14],
            [0.20, 0.04, 0.04],
            [0.06, 0.02, 0.10],
          ],
          0.072,
          20,
          8
        )
      ),
      this.cecumMat
    );
    const gutCoil = new THREE.Mesh(
      this.trackGeo(new THREE.TorusKnotGeometry(0.11, 0.028, 32, 6, 2, 3)),
      this.stomachMat
    );
    gutCoil.position.set(0.02, -0.02, 0.02);
    this.cecumGroup.add(cecumTube, gutCoil);
    this.torsoAnatomyRoot.add(this.cecumGroup);

    // Paired Dorsal Kidneys
    const kidneyGeo = this.trackGeo(new THREE.CapsuleGeometry(0.046, 0.075, 6, 8));
    kidneyGeo.rotateX(Math.PI * 0.5);
    const kidneyL = new THREE.Mesh(kidneyGeo, this.kidneyMat);
    kidneyL.position.set(-0.16, 0.80, -0.26);
    const kidneyR = kidneyL.clone();
    kidneyR.position.x = 0.16;
    this.torsoAnatomyRoot.add(kidneyL, kidneyR);

    // 7. Build Vascular Tree (Arteries + Veins) & Instanced Flowing Blood Cells
    this.vascularGroup = new THREE.Group();
    for (let i = 0; i < BLOOD_TRACKS.length; i++) {
      const tr = BLOOD_TRACKS[i];
      const tube = new THREE.Mesh(
        this.trackGeo(createTubeFromWaypoints(tr.points, tr.isArtery ? 0.016 : 0.015, 16, 5)),
        tr.isArtery ? this.arteryMat : this.veinMat
      );
      this.vascularGroup.add(tube);
    }

    // 4 blood pulses per vascular track = 40 animated erythrocytes/boluses
    const pulsesPerBloodTrack = 4;
    this.bloodPulseCount = BLOOD_TRACKS.length * pulsesPerBloodTrack;
    const bloodPulseGeo = this.trackGeo(new THREE.SphereGeometry(0.024, 6, 6));
    this.bloodPulseMesh = new THREE.InstancedMesh(bloodPulseGeo, this.bloodPulseMat, this.bloodPulseCount);
    this.bloodPulseMesh.frustumCulled = false;
    for (let i = 0; i < this.bloodPulseCount; i++) {
      const tr = BLOOD_TRACKS[Math.floor(i / pulsesPerBloodTrack)];
      this.bloodPulseMesh.setColorAt(i, tr.isArtery ? ARTERY_PULSE_COLOR : VEIN_PULSE_COLOR);
    }
    if (this.bloodPulseMesh.instanceColor) this.bloodPulseMesh.instanceColor.needsUpdate = true;
    this.vascularGroup.add(this.bloodPulseMesh);
    this.torsoAnatomyRoot.add(this.vascularGroup);

    // 8. Build Brain (Cerebrum, Cerebellum, Olfactory Bulbs, Brainstem) & Nervous System
    this.brainGroup = new THREE.Group();
    this.brainGroup.position.set(0, 0.18, 0.04);

    const hemiGeo = this.trackGeo(new THREE.SphereGeometry(0.115, 14, 12));
    hemiGeo.scale(0.84, 0.88, 1.32);
    const hemiL = new THREE.Mesh(hemiGeo, this.brainMat);
    hemiL.position.set(-0.068, 0.02, 0.01);
    const hemiR = new THREE.Mesh(hemiGeo, this.brainMat);
    hemiR.position.set(0.068, 0.02, 0.01);

    // Prominent Capybara Olfactory Bulbs (forward) + Foliated Cerebellum (posterior balance center)
    const olfGeo = this.trackGeo(new THREE.SphereGeometry(0.046, 8, 8));
    olfGeo.scale(0.75, 0.72, 1.35);
    const olfL = new THREE.Mesh(olfGeo, this.brainMat);
    olfL.position.set(-0.042, 0.01, 0.165);
    const olfR = olfL.clone();
    olfR.position.x = 0.042;

    const cerebellum = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.082, 12, 10)),
      this.brainMat
    );
    cerebellum.scale.set(1.25, 0.78, 0.85);
    cerebellum.position.set(0, -0.025, -0.14);

    const brainstem = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.032, 0.026, 0.14, 8)),
      this.nerveMat
    );
    brainstem.position.set(0, -0.09, -0.12);
    brainstem.rotation.x = 0.42;

    // Optic & Trigeminal cranial nerves reaching toward eyes and vibrissae
    const opticL = new THREE.Mesh(
      this.trackGeo(
        createTubeFromWaypoints(
          [
            [-0.04, 0.0, 0.08],
            [-0.18, 0.05, 0.12],
            [-0.29, 0.07, 0.13],
          ],
          0.010,
          8,
          5
        )
      ),
      this.nerveMat
    );
    const opticR = new THREE.Mesh(
      this.trackGeo(
        createTubeFromWaypoints(
          [
            [0.04, 0.0, 0.08],
            [0.18, 0.05, 0.12],
            [0.29, 0.07, 0.13],
          ],
          0.010,
          8,
          5
        )
      ),
      this.nerveMat
    );
    this.brainGroup.add(hemiL, hemiR, olfL, olfR, cerebellum, brainstem, opticL, opticR);
    this.headAnatomyRoot.add(this.brainGroup);

    // Central Spinal Cord + Limb Nerve Plexuses + Firing Action Potentials
    this.nervousGroup = new THREE.Group();
    for (let i = 0; i < NERVE_TRACKS.length; i++) {
      const tr = NERVE_TRACKS[i];
      const nerveMesh = new THREE.Mesh(
        this.trackGeo(createTubeFromWaypoints(tr.points, tr.footIndex === -1 ? 0.020 : 0.012, 16, 5)),
        this.nerveMat
      );
      this.nervousGroup.add(nerveMesh);
    }

    const pulsesPerNerveTrack = 5;
    this.nervePulseCount = NERVE_TRACKS.length * pulsesPerNerveTrack;
    const nervePulseGeo = this.trackGeo(new THREE.SphereGeometry(0.022, 6, 6));
    this.nervePulseMesh = new THREE.InstancedMesh(nervePulseGeo, this.nervePulseMat, this.nervePulseCount);
    this.nervePulseMesh.frustumCulled = false;
    for (let i = 0; i < this.nervePulseCount; i++) {
      this.nervePulseMesh.setColorAt(i, MOTOR_NERVE_COLOR);
    }
    if (this.nervePulseMesh.instanceColor) this.nervePulseMesh.instanceColor.needsUpdate = true;
    this.nervousGroup.add(this.nervePulseMesh);
    this.torsoAnatomyRoot.add(this.nervousGroup);

    // 9. Attach Articulated Limb Anatomy (Bones, Muscles, Tendons, Vessels & Nerves) to all 4 legs!
    const legs: Array<[THREE.Group, boolean]> = [
      [hero.userData.legFL, true],
      [hero.userData.legFR, true],
      [hero.userData.legBL, false],
      [hero.userData.legBR, false],
    ];
    for (let i = 0; i < 4; i++) {
      const [legRoot, isFront] = legs[i];
      this.limbNodes.push(this.buildLimbAnatomy(legRoot, isFront));
    }

    // Attach roots to hero
    hero.add(this.torsoAnatomyRoot);
    hero.userData.head.add(this.headAnatomyRoot);
    this.attached = true;
    this.setVisible(false);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  private buildLimbAnatomy(legRoot: THREE.Group, isFront: boolean): LimbAnatomyNodes {
    const lowerJoint = (legRoot.userData?.lowerJoint as THREE.Group | undefined) ?? legRoot;
    const pawGroup = (legRoot.userData?.pawGroup as THREE.Group | undefined) ?? lowerJoint;

    // Translucent dermis sleeves
    const skinUpper = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.155, 0.125, 0.27, 10)),
      this.skinMat
    );
    skinUpper.position.set(0, -0.135, 0);
    legRoot.add(skinUpper);

    const skinLower = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.105, 0.112, 0.25, 10)),
      this.skinMat
    );
    skinLower.position.set(0, -0.125, 0);
    lowerJoint.add(skinLower);

    // Upper Limb Bone: Humerus (fore) or Femur (hind) with articular condyles
    const boneUpper = new THREE.Group();
    const shaftUpper = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.032, 0.028, 0.25, 8)),
      this.boneMat
    );
    shaftUpper.position.set(0, -0.13, 0);
    const proxCondyle = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.048, 8, 8)),
      this.boneMat
    );
    const distCondyle = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.044, 8, 8)),
      this.boneMat
    );
    distCondyle.position.set(0, -0.255, 0);
    boneUpper.add(shaftUpper, proxCondyle, distCondyle);
    legRoot.add(boneUpper);

    // Lower Limb Bones: twin Radius/Ulna (fore) or Tibia/Fibula + Patella + Calcaneus (hind)
    const boneLower = new THREE.Group();
    const mainLowerBone = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.026, 0.022, 0.24, 8)),
      this.boneMat
    );
    mainLowerBone.position.set(0.012, -0.125, 0.008);
    const twinLowerBone = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.015, 0.013, 0.23, 6)),
      this.boneMat
    );
    twinLowerBone.position.set(-0.020, -0.125, -0.016);
    boneLower.add(mainLowerBone, twinLowerBone);
    if (!isFront) {
      const patella = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.034, 8, 6)),
        this.boneMat
      );
      patella.position.set(0, -0.01, 0.046);
      const calcaneus = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.034, 0.04, 0.085)),
        this.boneMat
      );
      calcaneus.position.set(0, -0.235, -0.042);
      boneLower.add(patella, calcaneus);
    }
    lowerJoint.add(boneLower);

    // Paw Metacarpal / Metatarsal & Phalangeal bone rays (4 front toes, 3 hind toes)
    const bonePaw = new THREE.Group();
    const toeCount = isFront ? 4 : 3;
    const spread = isFront ? 0.19 : 0.17;
    const phalanxGeo = this.trackGeo(new THREE.CylinderGeometry(0.012, 0.010, 0.20, 6));
    phalanxGeo.rotateX(Math.PI * 0.5);
    for (let t = 0; t < toeCount; t++) {
      const frac = t / (toeCount - 1) - 0.5;
      const ray = new THREE.Mesh(phalanxGeo, this.boneMat);
      ray.position.set(frac * spread, 0.005, 0.11);
      ray.rotation.y = -frac * 0.28;
      bonePaw.add(ray);
    }
    pawGroup.add(bonePaw);

    // Flexing Skeletal Muscles (Deltoid/Biceps/Triceps or Quadriceps/Hamstrings + Gastrocnemius)
    const muscleUpper = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.068, 0.14, 6, 8)),
      this.muscleMat
    );
    muscleUpper.position.set(0, -0.12, isFront ? -0.025 : 0.028);
    legRoot.add(muscleUpper);

    const muscleLower = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.048, 0.11, 6, 8)),
      this.muscleMat
    );
    muscleLower.position.set(0, -0.095, isFront ? 0.022 : -0.028);
    lowerJoint.add(muscleLower);

    // Pearly White Tendons (Patellar/Biceps tendon + Achilles/Digital Flexor Tendons)
    const tendonUpper = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.016, 0.014, 0.14, 6)),
      this.tendonMat
    );
    tendonUpper.position.set(0, -0.21, isFront ? -0.036 : 0.036);
    legRoot.add(tendonUpper);

    const tendonLower = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.013, 0.012, 0.21, 6)),
      this.tendonMat
    );
    tendonLower.position.set(0, -0.155, isFront ? 0.028 : -0.042);
    lowerJoint.add(tendonLower);

    // Limb Artery, Vein & Peripheral Nerve Trunks
    const vesselArtery = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.011, 0.009, 0.26, 5)),
      this.arteryMat
    );
    vesselArtery.position.set(0.036, -0.13, 0.012);
    legRoot.add(vesselArtery);

    const vesselVein = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.011, 0.009, 0.26, 5)),
      this.veinMat
    );
    vesselVein.position.set(-0.036, -0.13, -0.010);
    legRoot.add(vesselVein);

    const nerveTrunk = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.009, 0.008, 0.26, 5)),
      this.nerveMat
    );
    nerveTrunk.position.set(0.018, -0.13, -0.032);
    legRoot.add(nerveTrunk);

    const nerveLower = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.008, 0.007, 0.25, 5)),
      this.nerveMat
    );
    nerveLower.position.set(0.016, -0.125, -0.026);
    lowerJoint.add(nerveLower);

    return {
      skinUpper,
      skinLower,
      boneUpper,
      boneLower,
      bonePaw,
      muscleUpper,
      muscleLower,
      tendonUpper,
      tendonLower,
      vesselArtery,
      vesselVein,
      nerveTrunk,
      nerveLower,
    };
  }

  public setVisible(visible: boolean): void {
    this.torsoAnatomyRoot.visible = visible;
    this.headAnatomyRoot.visible = visible;
    for (let i = 0; i < this.limbNodes.length; i++) {
      const n = this.limbNodes[i];
      n.skinUpper.visible = visible;
      n.skinLower.visible = visible;
      n.boneUpper.visible = visible;
      n.boneLower.visible = visible;
      n.bonePaw.visible = visible;
      n.muscleUpper.visible = visible;
      n.muscleLower.visible = visible;
      n.tendonUpper.visible = visible;
      n.tendonLower.visible = visible;
      n.vesselArtery.visible = visible;
      n.vesselVein.visible = visible;
      n.nerveTrunk.visible = visible;
      n.nerveLower.visible = visible;
    }
  }

  /**
   * Synchronizes all internal anatomical layers, cutaway opacities, skeletal flexion,
   * muscle bulging, tendon tension, cardiac lub-dub contractions, respiratory lung/rib
   * expansion, flowing arterial/venous blood pulses, and firing brain/nerve impulses.
   */
  public update(
    dt: number,
    pose: CapySkeletalPose,
    cutaway: AnatomyCutawayWeights,
    highlight?: AnatomySubsystemHighlightWeights
  ): void {
    if (!this.attached) return;

    // 1. Update hero outer coat transparency cleanly
    const isCuttingAway = cutaway.active && cutaway.furOpacity < 0.995;
    for (const mat of this.outerCoatMaterials) {
      const stdMat = mat as THREE.MeshStandardMaterial;
      if (isCuttingAway) {
        if (!stdMat.transparent) {
          stdMat.transparent = true;
          stdMat.needsUpdate = true;
        }
        stdMat.opacity = cutaway.furOpacity;
        stdMat.depthWrite = cutaway.furOpacity > 0.72;
      } else if (stdMat.opacity !== 1.0 || stdMat.transparent) {
        stdMat.opacity = 1.0;
        stdMat.transparent = false;
        stdMat.depthWrite = true;
        stdMat.needsUpdate = true;
      }
    }

    if (!cutaway.active) {
      if (this.torsoAnatomyRoot.visible) this.setVisible(false);
      return;
    }
    if (!this.torsoAnatomyRoot.visible) this.setVisible(true);

    const hHeart = highlight?.heartAlphaMult ?? 1;
    const hLungs = highlight?.lungsAlphaMult ?? 1;
    const hDig = highlight?.digestiveAlphaMult ?? 1;
    const hBrain = highlight?.brainAlphaMult ?? 1;
    const hNerves = highlight?.nervesAlphaMult ?? 1;

    // 2. Apply progressive anatomical layer opacities & selective subsystem spotlight boosts
    this.skinMat.opacity = cutaway.skinOpacity;
    this.skinMat.emissiveIntensity = 0.14 + (highlight?.skinBoost ?? 0) * 0.62;
    this.skinShellGroup.visible = cutaway.skinOpacity > 0.015;

    this.muscleMat.opacity = cutaway.muscleOpacity;
    this.muscleMat.emissiveIntensity = 0.16 + (highlight?.muscleBoost ?? 0) * 0.65;
    this.torsoMusclesGroup.visible = cutaway.muscleOpacity > 0.015;

    this.tendonMat.opacity = cutaway.tendonOpacity;
    this.tendonMat.emissiveIntensity = 0.14 + (highlight?.tendonBoost ?? 0) * 0.85;
    this.torsoTendonsGroup.visible = cutaway.tendonOpacity > 0.015;

    this.boneMat.opacity = cutaway.skeletonOpacity;
    this.boneMat.depthWrite = cutaway.skeletonOpacity > 0.65;
    this.boneMat.emissiveIntensity = 0.10 + (highlight?.skeletonBoost ?? 0) * 0.58;
    // Skull fades extra translucent at deep zoom or when inspecting the brain
    this.skullBoneMat.opacity =
      cutaway.skeletonOpacity *
      (highlight?.selectedSubsystem === 'brain'
        ? 0.24
        : cutaway.nervousOpacity > 0.6
          ? 0.36
          : 0.88);
    this.skullBoneMat.emissiveIntensity = 0.10 + (highlight?.skeletonBoost ?? 0) * 0.45;

    this.heartMat.opacity = cutaway.organsOpacity * hHeart;
    this.heartMat.depthWrite = this.heartMat.opacity > 0.65;
    this.lungMat.opacity = cutaway.organsOpacity * 0.82 * hLungs;
    this.lungMat.emissiveIntensity = 0.18 + (highlight?.lungsBoost ?? 0) * 0.72;
    this.diaphragmMat.opacity = cutaway.organsOpacity * 0.84 * hLungs;
    this.diaphragmMat.emissiveIntensity = 0.14 + (highlight?.lungsBoost ?? 0) * 0.58;
    this.liverMat.opacity = cutaway.organsOpacity * 0.92 * hDig;
    this.liverMat.depthWrite = this.liverMat.opacity > 0.65;
    this.liverMat.emissiveIntensity = 0.16 + (highlight?.digestiveBoost ?? 0) * 0.62;
    this.stomachMat.opacity = cutaway.organsOpacity * 0.90 * hDig;
    this.stomachMat.depthWrite = this.stomachMat.opacity > 0.65;
    this.stomachMat.emissiveIntensity = 0.12 + (highlight?.digestiveBoost ?? 0) * 0.68;
    this.cecumMat.opacity = cutaway.organsOpacity * 0.88 * hDig;
    this.cecumMat.depthWrite = this.cecumMat.opacity > 0.65;
    this.cecumMat.emissiveIntensity = 0.12 + (highlight?.digestiveBoost ?? 0) * 0.65;
    this.kidneyMat.opacity = cutaway.organsOpacity * 0.92 * hDig;
    this.kidneyMat.depthWrite = this.kidneyMat.opacity > 0.65;
    this.kidneyMat.emissiveIntensity = 0.14 + (highlight?.digestiveBoost ?? 0) * 0.62;

    this.arteryMat.opacity = cutaway.vascularOpacity;
    this.arteryMat.depthWrite = this.arteryMat.opacity > 0.65;
    this.arteryMat.emissiveIntensity = 0.42 + (highlight?.vascularBoost ?? 0) * 0.85;
    this.veinMat.opacity = cutaway.vascularOpacity;
    this.veinMat.depthWrite = this.veinMat.opacity > 0.65;
    this.veinMat.emissiveIntensity = 0.34 + (highlight?.vascularBoost ?? 0) * 0.82;
    this.bloodPulseMat.opacity = cutaway.vascularOpacity;
    this.vascularGroup.visible = cutaway.vascularOpacity > 0.015;

    this.brainMat.opacity = cutaway.nervousOpacity * hBrain;
    this.brainMat.depthWrite = this.brainMat.opacity > 0.65;
    this.nerveMat.opacity = cutaway.nervousOpacity * hNerves;
    this.nerveMat.depthWrite = this.nerveMat.opacity > 0.65;
    this.nerveMat.emissiveIntensity = 0.55 + (highlight?.nervesBoost ?? 0) * 0.92;
    this.nervePulseMat.opacity = cutaway.nervousOpacity * hNerves;
    this.brainGroup.visible = cutaway.nervousOpacity * hBrain > 0.015;
    this.nervousGroup.visible = cutaway.nervousOpacity * hNerves > 0.015;

    // 3. Animate Articulated Vertebral Column, Ribcage Breathing, Scapulae & Pelvis
    for (let v = 0; v < this.vertebrae.length; v++) {
      const vert = this.vertebrae[v];
      const frac = vert.userData.frac as number; // 0 = neck, 1 = tail
      const baseY = vert.userData.baseY as number;
      // Lateral S-wave undulation + lumbar arch during hopping
      const lateralBend = Math.sin(frac * Math.PI) * pose.lumbarYaw * 0.48 + (frac - 0.5) * pose.thoraxYaw * 0.25;
      const archLift = Math.sin(frac * Math.PI) * pose.lumbarPitch * 0.26;
      vert.position.x = lateralBend;
      vert.position.y = baseY + archLift;
      vert.rotation.set(
        pose.lumbarPitch * (0.5 - frac) * 0.9,
        pose.lumbarYaw * Math.cos(frac * Math.PI) * 0.8,
        pose.thoraxRoll * (1 - frac) + pose.pelvisRoll * frac
      );
    }

    // Breathing ribcage + sternum expansion
    const ribBreathScaleX = 1.0 + (pose.ribExpansion01 - 0.5) * 0.14;
    const ribBreathScaleY = 1.0 + (pose.ribExpansion01 - 0.5) * 0.08;
    for (let r = 0; r < this.ribPairs.length; r++) {
      const pair = this.ribPairs[r];
      pair.left.scale.set(ribBreathScaleX, ribBreathScaleY, 1.0);
      pair.right.scale.set(ribBreathScaleX, ribBreathScaleY, 1.0);
    }
    this.sternumMesh.position.y = 0.48 - (pose.ribExpansion01 - 0.5) * 0.025;

    // Sliding shoulder blades & articulating pelvis
    this.scapulaL.position.y = 0.76 + pose.scapulaShiftL;
    this.scapulaR.position.y = 0.76 + pose.scapulaShiftR;
    this.pelvisGroup.rotation.set(pose.pelvisPitch, pose.pelvisYaw, pose.pelvisRoll);

    // 4. Animate Beating Heart, Breathing Lungs, Pumping Diaphragm & Peristaltic Viscera
    const heartBeat = pose.heartPulse01;
    const heartScaleXZ = 1.0 + heartBeat * 0.14;
    const heartScaleY = 1.0 - heartBeat * 0.06;
    this.heartGroup.scale.set(heartScaleXZ, heartScaleY, heartScaleXZ);
    this.heartMat.emissiveIntensity =
      0.28 + heartBeat * 0.65 + (highlight?.heartBoost ?? 0) * 0.85;

    const lungInflate = 0.91 + pose.ribExpansion01 * 0.20;
    this.lungL.scale.set(lungInflate, 0.95 + pose.ribExpansion01 * 0.10, lungInflate);
    this.lungR.scale.set(lungInflate, 0.95 + pose.ribExpansion01 * 0.10, lungInflate);
    // Diaphragm domes caudally (back/down) on inhale to draw air in
    this.diaphragmMesh.position.z = 0.04 - (pose.ribExpansion01 - 0.5) * 0.065;
    this.diaphragmMesh.scale.set(1.0, 1.0, 0.92 + (1 - pose.ribExpansion01) * 0.22);

    // Subtle visceral shift & digestive peristalsis
    const peri = Math.sin(pose.peristalsisPhase);
    this.liverGroup.position.z = -0.06 - (pose.ribExpansion01 - 0.5) * 0.032;
    this.stomachMesh.scale.set(1.0 + peri * 0.05, 1.0 - peri * 0.04, 1.0 + peri * 0.05);
    this.cecumGroup.scale.set(1.0 - peri * 0.04, 1.0 + peri * 0.045, 1.0 + Math.cos(pose.peristalsisPhase) * 0.04);

    // 5. Animate Limb Muscles Bulging & Tendons Tautening with Live IK Muscle Tension
    for (let i = 0; i < 4; i++) {
      const node = this.limbNodes[i];
      const t = pose.muscleTension[i];
      const bulge = 0.92 + t * 0.28;
      const shorten = 1.04 - t * 0.10;
      node.muscleUpper.scale.set(bulge, shorten, bulge);
      node.muscleLower.scale.set(0.94 + t * 0.24, 1.03 - t * 0.08, 0.94 + t * 0.24);
      // Tendons pull slightly taut (thinner & longer) under load
      const taut = 1.0 + t * 0.08;
      node.tendonUpper.scale.set(1.0 - t * 0.12, taut, 1.0 - t * 0.12);
      node.tendonLower.scale.set(1.0 - t * 0.12, taut, 1.0 - t * 0.12);

      const showLimbBones = cutaway.skeletonOpacity > 0.015;
      const showLimbNerves = cutaway.nervousOpacity * hNerves > 0.015;
      node.skinUpper.visible = cutaway.skinOpacity > 0.015;
      node.skinLower.visible = cutaway.skinOpacity > 0.015;
      node.boneUpper.visible = showLimbBones;
      node.boneLower.visible = showLimbBones;
      node.bonePaw.visible = showLimbBones;
      node.muscleUpper.visible = cutaway.muscleOpacity > 0.015;
      node.muscleLower.visible = cutaway.muscleOpacity > 0.015;
      node.tendonUpper.visible = cutaway.tendonOpacity > 0.015;
      node.tendonLower.visible = cutaway.tendonOpacity > 0.015;
      node.vesselArtery.visible = cutaway.vascularOpacity > 0.015;
      node.vesselVein.visible = cutaway.vascularOpacity > 0.015;
      node.nerveTrunk.visible = showLimbNerves;
      node.nerveLower.visible = showLimbNerves;
    }

    // 6. Animate Flowing Arterial & Venous Blood Pulses (scaled by live heart BPM!)
    if (this.vascularGroup.visible) {
      const flowSpeed = (pose.heartBpm / 95) * (0.48 + heartBeat * 0.65);
      this.bloodFlowClock = (this.bloodFlowClock + dt * flowSpeed) % 1000;
      const pulsesPerTrack = 4;
      let idx = 0;
      for (let t = 0; t < BLOOD_TRACKS.length; t++) {
        const tr = BLOOD_TRACKS[t];
        for (let p = 0; p < pulsesPerTrack; p++) {
          const u = (this.bloodFlowClock * tr.speedMult + tr.phaseOffset + p / pulsesPerTrack) % 1.0;
          samplePolyline(tr.points, u, _pos);
          const pulseRad = tr.isArtery ? 0.95 + heartBeat * 0.42 : 0.85;
          _quat.identity();
          _scale.setScalar(pulseRad);
          _mat4.compose(_pos, _quat, _scale);
          this.bloodPulseMesh.setMatrixAt(idx, _mat4);
          idx++;
        }
      }
      this.bloodPulseMesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Animate Brain Activity & Firing Action Potentials (motor commands + hot-paw pain reflexes!)
    if (this.nervousGroup.visible || this.brainGroup.visible) {
      const urgency = pose.hotUrgency01;
      this.brainMat.emissive.copy(BRAIN_BASE_EMISSIVE).lerp(BRAIN_ALERT_EMISSIVE, urgency * 0.78);
      this.brainMat.emissiveIntensity =
        0.30 + pose.nerveActivity01 * 0.42 + heartBeat * 0.14 + (highlight?.brainBoost ?? 0) * 0.85;
      const brainBreath = 1.0 + heartBeat * 0.022;
      this.brainGroup.scale.setScalar(brainBreath);

      this.nerveFlowClock = (this.nerveFlowClock + dt * (1.2 + pose.nerveActivity01 * 1.9)) % 1000;
      const pulsesPerTrack = 5;
      let idx = 0;
      for (let t = 0; t < NERVE_TRACKS.length; t++) {
        const tr = NERVE_TRACKS[t];
        const pawPain = tr.footIndex >= 0 ? pose.pawPain01[tr.footIndex] : urgency;
        const isPainReflex = pawPain > 0.18;
        for (let p = 0; p < pulsesPerTrack; p++) {
          const rawU = (this.nerveFlowClock + tr.phaseOffset + p / pulsesPerTrack) % 1.0;
          // Afferent pain flashes race UP from scorched paw (1 -> 0) into spinal cord & brain;
          // Efferent motor signals fire DOWN from brain (0 -> 1) into muscles!
          const u = isPainReflex && p % 2 === 0 ? 1.0 - rawU : rawU;
          samplePolyline(tr.points, u, _pos);
          _quat.identity();
          _scale.setScalar(isPainReflex ? 1.28 : 0.88);
          _mat4.compose(_pos, _quat, _scale);
          this.nervePulseMesh.setMatrixAt(idx, _mat4);
          _color.copy(MOTOR_NERVE_COLOR).lerp(PAIN_NERVE_COLOR, isPainReflex ? Math.min(1, pawPain * 1.25) : 0);
          this.nervePulseMesh.setColorAt(idx, _color);
          idx++;
        }
      }
      this.nervePulseMesh.instanceMatrix.needsUpdate = true;
      if (this.nervePulseMesh.instanceColor) this.nervePulseMesh.instanceColor.needsUpdate = true;
    }

    // Keep unused scratch ref cleanly referenced
    _dummy.position.set(0, 0, 0);
  }

  public dispose(): void {
    if (this.attached) {
      this.hero.remove(this.torsoAnatomyRoot);
      this.hero.userData.head?.remove(this.headAnatomyRoot);
      const legs = [
        this.hero.userData.legFL,
        this.hero.userData.legFR,
        this.hero.userData.legBL,
        this.hero.userData.legBR,
      ];
      for (let i = 0; i < this.limbNodes.length; i++) {
        const n = this.limbNodes[i];
        const legRoot = legs[i];
        const lowerJoint = (legRoot?.userData?.lowerJoint as THREE.Group | undefined) ?? legRoot;
        const pawGroup = (legRoot?.userData?.pawGroup as THREE.Group | undefined) ?? lowerJoint;
        legRoot?.remove(n.skinUpper, n.boneUpper, n.muscleUpper, n.tendonUpper, n.vesselArtery, n.vesselVein, n.nerveTrunk);
        lowerJoint?.remove(n.skinLower, n.boneLower, n.muscleLower, n.tendonLower, n.nerveLower);
        pawGroup?.remove(n.bonePaw);
      }
      this.attached = false;
    }
    for (let i = 0; i < this.ownedGeometries.length; i++) {
      this.ownedGeometries[i].dispose();
    }
    for (let i = 0; i < this.ownedMaterials.length; i++) {
      this.ownedMaterials[i].dispose();
    }
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
  }
}
