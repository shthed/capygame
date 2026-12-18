/**
 * Zero-allocation Living Bio-World Sausage-Dog Belt Renderer.
 *
 * Replaces mechanical transport belts when `visualTheme === 'bio'`:
 * - Standard / Fast / Express belts (Normal..Epic): TWO parallel wild-identical Sausage Dogs
 *   standing directly on the green meadow grass at the exact belt item lane centers
 *   (`±0.49 m`, matching `BELT_LANE_OFFSET_M`), with cute standing dachshund legs & flat paws,
 *   heads/snouts/glossy noses/eyes/floppy ears/collars at intake ends, undulating bodies
 *   following contiguous belt runs & corners, and wagging tails at output ends!
 * - Highest tier (`turbo_transport_belt` OR `legendary` quality belt): Fuses both lanes
 *   into ONE chunky wide Mega-Sausage-Dog standing directly on the grass spanning both lanes
 *   at once!
 * - Belt items ride directly ON TOP of each dog's back (`y ≈ 0.645 m`).
 *
 * Topology caches cleanly by `engine.topologyRevision` (zero per-frame rebuilds).
 */

import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../../core/CapytorioData';
import type { CapytorioQualityId } from '../../networks/CapytorioQualitySystem';
import {
  getBioCrewProfileForSurface,
  type CapytorioBioCrewProfile,
} from '../CapytorioBioContracts';
import {
  buildPenguinBeakGeometry,
  buildPlanetCrewAccessoryGeometry,
  createPlanetCrewAccessoryMaterial,
  resolveBioPlanetAccessoryKind,
} from './CapytorioBioCrewGear';

/** Matches `BELT_LANE_OFFSET_M` in `CapytorioFactoryEngine.ts` so belt items sit centered on each dog's back. */
export const BIO_DOG_BELT_LANE_OFFSET_M = 0.49;

/** World-Y lift applied to belt items in Bio mode so ore/plates ride visibly on top of standing dog backs. */
export const BIO_DOG_BELT_ITEM_LIFT_Y = 0.50;

export type BioBeltCurveShape = 'straight' | 'curve_from_left' | 'curve_from_right';

const BIO_DOG_BELT_HALF_TILE_M = CAPYTORIO_TILE_SIZE * 0.5; // 1.25 m
const BIO_DOG_BELT_CURVE_INNER_R = BIO_DOG_BELT_HALF_TILE_M - BIO_DOG_BELT_LANE_OFFSET_M; // 0.76 m
const BIO_DOG_BELT_CURVE_OUTER_R = BIO_DOG_BELT_HALF_TILE_M + BIO_DOG_BELT_LANE_OFFSET_M; // 1.74 m
const BIO_DOG_BELT_CURVE_MEGA_R = BIO_DOG_BELT_HALF_TILE_M; // 1.25 m

const INNER_CURVE_LEG_PS = [0.5] as const;
const OUTER_CURVE_LEG_PS = [0.28, 0.72] as const;

const MAX_DOG_BELT_SEGMENTS = 16384;
const MAX_DOG_BELT_CURVE_SEGMENTS = 16384;
const MAX_DOG_BELT_HEADS = 4096;
const MAX_DOG_BELT_TAILS = 4096;
const MAX_DOG_BELT_EARS = MAX_DOG_BELT_HEADS * 2;
const MAX_DOG_BELT_LEGS = 32768;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _curveSample = { wx: 0, wz: 0, tanX: 0, tanZ: 0 };

function evalBioBeltCurveSample(
  curveShape: BioBeltCurveShape,
  baseX: number,
  baseZ: number,
  fwdX: number,
  fwdZ: number,
  rightX: number,
  rightZ: number,
  radius: number,
  progress: number
): void {
  const theta = (1 - progress) * (Math.PI * 0.5);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  if (curveShape === 'curve_from_left') {
    const localX = -BIO_DOG_BELT_HALF_TILE_M + radius * cosT;
    const localZ = -BIO_DOG_BELT_HALF_TILE_M + radius * sinT;
    _curveSample.wx = baseX + rightX * localX - fwdX * localZ;
    _curveSample.wz = baseZ + rightZ * localX - fwdZ * localZ;
    _curveSample.tanX = rightX * sinT + fwdX * cosT;
    _curveSample.tanZ = rightZ * sinT + fwdZ * cosT;
  } else {
    const localX = BIO_DOG_BELT_HALF_TILE_M - radius * cosT;
    const localZ = -BIO_DOG_BELT_HALF_TILE_M + radius * sinT;
    _curveSample.wx = baseX + rightX * localX - fwdX * localZ;
    _curveSample.wz = baseZ + rightZ * localX - fwdZ * localZ;
    _curveSample.tanX = -rightX * sinT + fwdX * cosT;
    _curveSample.tanZ = -rightZ * sinT + fwdZ * cosT;
  }
}

export interface BioBeltMachineLike {
  id: number;
  type: string;
  variantItemId?: string;
  gx: number;
  gz: number;
  dir: 0 | 1 | 2 | 3;
  quality?: CapytorioQualityId;
}

export interface BioBeltDogClassification {
  isMegaDualLane: boolean;
  laneCount: 1 | 2;
  coatColorHex: number;
  collarColorHex: number;
  bellyGlowHex: number;
  rippleSpeed: number;
}

export function classifyBioSausageDogBelt(
  variantItemId: string | undefined,
  quality?: CapytorioQualityId | string | null
): BioBeltDogClassification {
  const isMega = variantItemId === 'turbo_transport_belt' || quality === 'legendary';
  if (isMega) {
    return {
      isMegaDualLane: true,
      laneCount: 1,
      coatColorHex: 0xc87428,
      collarColorHex: variantItemId === 'turbo_transport_belt' ? 0x22c55e : 0xfacc15,
      bellyGlowHex: 0xfef08a,
      rippleSpeed: 11.5,
    };
  }
  if (variantItemId === 'express_transport_belt') {
    return {
      isMegaDualLane: false,
      laneCount: 2,
      coatColorHex: 0xc87428,
      collarColorHex: 0x3b82f6,
      bellyGlowHex: 0x93c5fd,
      rippleSpeed: 8.5,
    };
  }
  if (variantItemId === 'fast_transport_belt') {
    return {
      isMegaDualLane: false,
      laneCount: 2,
      coatColorHex: 0xc87428,
      collarColorHex: 0xef4444,
      bellyGlowHex: 0xfca5a5,
      rippleSpeed: 6.2,
    };
  }
  return {
    isMegaDualLane: false,
    laneCount: 2,
    coatColorHex: 0xd97706,
    collarColorHex: 0xfacc15,
    bellyGlowHex: 0xfde68a,
    rippleSpeed: 4.2,
  };
}

const _beltPaletteScratch = { coatHex: 0xd97706, collarHex: 0xfacc15 };

function resolveBioBeltSurfacePalette(
  baseCls: BioBeltDogClassification,
  variantItemId: string | undefined,
  profile: CapytorioBioCrewProfile,
  out: { coatHex: number; collarHex: number }
): void {
  if (profile.surfaceId === 'capys_world') {
    out.coatHex = baseCls.coatColorHex;
    out.collarHex = baseCls.collarColorHex;
    return;
  }
  if (
    profile.surfaceId === 'penguin_world' &&
    (variantItemId === 'turbo_transport_belt' || variantItemId === 'turbo_splitter')
  ) {
    // Tuxedo-black arctic Mega-Dog coat with crimson arctic collar/saddle blanket matching Penguin World contract
    out.coatHex = 0x111827;
    out.collarHex = 0xdc2626;
    return;
  }
  // Keep every planet crew's natural fur coat while showing belt speed tier via high-contrast saddle harness & collar!
  out.coatHex = profile.coatHex;
  out.collarHex = baseCls.collarColorHex;
}

interface CachedBeltTileEntry {
  gx: number;
  gz: number;
  dir: 0 | 1 | 2 | 3;
  isMega: boolean;
  isIntakeHead: boolean;
  isOutputTail: boolean;
  curveShape: BioBeltCurveShape;
  coatHex: number;
  collarHex: number;
  rippleSpeed: number;
}

const DIR_DX = [0, 1, 0, -1] as const;
const DIR_DZ = [-1, 0, 1, 0] as const;

export class CapytorioSausageDogBeltRenderer {
  public readonly root = new THREE.Group();

  // Stretched dachshund torso capsule bridging each 2.5 m tile seamlessly (`2.16 + 2*0.21 = 2.58 m`)
  private readonly bodyGeo = new THREE.CapsuleGeometry(0.21, 2.16, 6, 10);
  // Short overlapping torso capsule used to bend twin-lane & Mega-Dog belts smoothly around 90° arcs
  private readonly arcBodyGeo = new THREE.CapsuleGeometry(0.21, 0.36, 6, 10);
  private readonly bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
  });
  private readonly bodyMesh: THREE.InstancedMesh;
  private readonly curvedBodyMesh: THREE.InstancedMesh;

  // Wild-identical sculpted dachshund head, snout, nose, eyes, floppy ears, collar, legs, paws & wagging tail
  private readonly headGeo = new THREE.SphereGeometry(0.26, 10, 8);
  private readonly snoutGeo = new THREE.CylinderGeometry(0.088, 0.138, 0.31, 8);
  private readonly noseGeo = new THREE.SphereGeometry(0.056, 7, 6);
  private readonly eyeGeo = new THREE.SphereGeometry(0.04, 6, 5);
  private readonly collarGeo = new THREE.TorusGeometry(0.22, 0.044, 6, 12);
  private readonly harnessGeo = new THREE.CylinderGeometry(
    0.228,
    0.228,
    0.84,
    10,
    1,
    false,
    -Math.PI * 0.62,
    Math.PI * 1.24
  );
  private readonly earGeo = new THREE.CapsuleGeometry(0.058, 0.145, 4, 6);
  private readonly legGeo = new THREE.CapsuleGeometry(0.058, 0.19, 4, 6);
  private readonly pawGeo = new THREE.SphereGeometry(0.068, 6, 5);
  private readonly tailGeo = new THREE.CapsuleGeometry(0.044, 0.24, 4, 6);
  private readonly helmetGeo = new THREE.SphereGeometry(0.45, 10, 8);
  private readonly penguinBeakGeo = buildPenguinBeakGeometry();
  private readonly penguinBellyGeo = new THREE.SphereGeometry(0.24, 10, 8);
  private readonly lavaGearGeo = buildPlanetCrewAccessoryGeometry('lava');
  private readonly swampGearGeo = buildPlanetCrewAccessoryGeometry('swamp');
  private readonly zappyGearGeo = buildPlanetCrewAccessoryGeometry('zappy');

  private readonly darkFurMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    roughness: 0.78,
    metalness: 0.04,
  });
  private readonly pawMat = new THREE.MeshStandardMaterial({
    color: 0x3b1a07,
    roughness: 0.84,
    metalness: 0.03,
  });
  private readonly noseEyeMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.22,
    metalness: 0.15,
  });
  private readonly collarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.1,
  });
  private readonly helmetMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  private readonly penguinBellyMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.64,
    metalness: 0.02,
  });
  private readonly lavaGearMat = createPlanetCrewAccessoryMaterial('lava');
  private readonly swampGearMat = createPlanetCrewAccessoryMaterial('swamp');
  private readonly zappyGearMat = createPlanetCrewAccessoryMaterial('zappy');

  private readonly headMesh: THREE.InstancedMesh;
  private readonly snoutMesh: THREE.InstancedMesh;
  private readonly noseMesh: THREE.InstancedMesh;
  private readonly eyeMesh: THREE.InstancedMesh;
  private readonly collarMesh: THREE.InstancedMesh;
  private readonly harnessMesh: THREE.InstancedMesh;
  private readonly earMesh: THREE.InstancedMesh;
  private readonly legMesh: THREE.InstancedMesh;
  private readonly pawMesh: THREE.InstancedMesh;
  private readonly tailMesh: THREE.InstancedMesh;
  private readonly helmetMesh: THREE.InstancedMesh;
  private readonly penguinBellyMesh: THREE.InstancedMesh;
  private readonly planetGearMesh: THREE.InstancedMesh;

  private readonly allInstanced: THREE.InstancedMesh[];
  private readonly allGeos: THREE.BufferGeometry[];
  private readonly allMats: THREE.Material[];

  private readonly cachedEntries: CachedBeltTileEntry[] = [];
  private lastTopologyRevision = -1;
  private lastSurfaceId: string | null = null;
  private disposed = false;

  public cachedTwinLaneCount = 0;
  public cachedMegaDogCount = 0;
  public cachedCurvedBeltCount = 0;
  public lastRenderedBodyCount = 0;
  public lastRenderedCurvedSegmentCount = 0;
  public lastRenderedHeadCount = 0;
  public lastRenderedLegCount = 0;
  public lastRenderedTailCount = 0;
  public lastRenderedHelmetCount = 0;
  public lastRenderedPenguinBellyCount = 0;
  public lastRenderedPlanetGearCount = 0;

  constructor() {
    this.root.name = 'CapytorioSausageDogBeltRenderer';
    this.bodyGeo.rotateX(Math.PI * 0.5);
    this.arcBodyGeo.rotateX(Math.PI * 0.5);
    this.harnessGeo.rotateX(-Math.PI * 0.5);
    this.headGeo.scale(0.92, 0.88, 1.12);
    this.snoutGeo.rotateX(Math.PI * 0.5);
    this.earGeo.scale(0.55, 1.15, 1.15);
    this.pawGeo.scale(1.05, 0.52, 1.38);
    this.pawGeo.translate(0, 0, 0.025);
    this.tailGeo.rotateX(Math.PI * 0.5);
    this.penguinBellyGeo.scale(0.86, 0.92, 1.18);

    const makeInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      cap: number,
      castShadow: boolean,
      receiveShadow = false
    ): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.frustumCulled = false;
      m.count = 0;
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
      m.userData.ignoreCameraFade = true;
      this.root.add(m);
      return m;
    };

    this.bodyMesh = makeInst(this.bodyGeo, this.bodyMat, MAX_DOG_BELT_SEGMENTS, true, true);
    this.curvedBodyMesh = makeInst(
      this.arcBodyGeo,
      this.bodyMat,
      MAX_DOG_BELT_CURVE_SEGMENTS,
      true,
      true
    );
    this.headMesh = makeInst(this.headGeo, this.bodyMat, MAX_DOG_BELT_HEADS, true, true);
    this.snoutMesh = makeInst(this.snoutGeo, this.bodyMat, MAX_DOG_BELT_HEADS, true, false);
    this.noseMesh = makeInst(this.noseGeo, this.noseEyeMat, MAX_DOG_BELT_HEADS, false, false);
    this.eyeMesh = makeInst(this.eyeGeo, this.noseEyeMat, MAX_DOG_BELT_EARS, false, false);
    this.collarMesh = makeInst(this.collarGeo, this.collarMat, MAX_DOG_BELT_HEADS, false, false);
    this.harnessMesh = makeInst(this.harnessGeo, this.collarMat, MAX_DOG_BELT_SEGMENTS, false, true);
    this.earMesh = makeInst(this.earGeo, this.darkFurMat, MAX_DOG_BELT_EARS, false, false);
    this.legMesh = makeInst(this.legGeo, this.darkFurMat, MAX_DOG_BELT_LEGS, true, false);
    this.pawMesh = makeInst(this.pawGeo, this.pawMat, MAX_DOG_BELT_LEGS, false, false);
    this.tailMesh = makeInst(this.tailGeo, this.bodyMat, MAX_DOG_BELT_TAILS, false, false);
    this.helmetMesh = makeInst(this.helmetGeo, this.helmetMat, MAX_DOG_BELT_HEADS, false, false);
    this.helmetMesh.renderOrder = 3;
    this.penguinBellyMesh = makeInst(
      this.penguinBellyGeo,
      this.penguinBellyMat,
      MAX_DOG_BELT_HEADS,
      false,
      false
    );
    this.planetGearMesh = makeInst(
      this.lavaGearGeo,
      this.lavaGearMat,
      MAX_DOG_BELT_HEADS,
      false,
      false
    );

    this.allInstanced = [
      this.bodyMesh,
      this.curvedBodyMesh,
      this.headMesh,
      this.snoutMesh,
      this.noseMesh,
      this.eyeMesh,
      this.collarMesh,
      this.harnessMesh,
      this.earMesh,
      this.legMesh,
      this.pawMesh,
      this.tailMesh,
      this.helmetMesh,
      this.penguinBellyMesh,
      this.planetGearMesh,
    ];
    this.allGeos = [
      this.bodyGeo,
      this.arcBodyGeo,
      this.headGeo,
      this.snoutGeo,
      this.penguinBeakGeo,
      this.penguinBellyGeo,
      this.lavaGearGeo,
      this.swampGearGeo,
      this.zappyGearGeo,
      this.noseGeo,
      this.eyeGeo,
      this.collarGeo,
      this.harnessGeo,
      this.earGeo,
      this.legGeo,
      this.pawGeo,
      this.tailGeo,
      this.helmetGeo,
    ];
    this.allMats = [
      this.bodyMat,
      this.darkFurMat,
      this.pawMat,
      this.noseEyeMat,
      this.collarMat,
      this.helmetMat,
      this.penguinBellyMat,
      this.lavaGearMat,
      this.swampGearMat,
      this.zappyGearMat,
    ];
  }

  public rebuildTopology(
    machines: Iterable<BioBeltMachineLike>,
    topologyRevision: number,
    surfaceId: string = 'capys_world'
  ): void {
    this.lastTopologyRevision = topologyRevision;
    this.lastSurfaceId = surfaceId;
    const profile = getBioCrewProfileForSurface(surfaceId);
    this.darkFurMat.color.setHex(profile.accentCoatHex);
    this.pawMat.color.setHex(profile.pawHex);
    this.bodyMat.emissive.setHex(profile.stripeEmissiveHex);
    this.bodyMat.emissiveIntensity = profile.emissiveIntensity;
    this.snoutMesh.geometry = profile.isPenguinBody ? this.penguinBeakGeo : this.snoutGeo;
    const accKind = resolveBioPlanetAccessoryKind(surfaceId);
    if (accKind === 'lava') {
      this.planetGearMesh.geometry = this.lavaGearGeo;
      this.planetGearMesh.material = this.lavaGearMat;
    } else if (accKind === 'swamp') {
      this.planetGearMesh.geometry = this.swampGearGeo;
      this.planetGearMesh.material = this.swampGearMat;
    } else if (accKind === 'zappy') {
      this.planetGearMesh.geometry = this.zappyGearGeo;
      this.planetGearMesh.material = this.zappyGearMat;
    }

    this.cachedEntries.length = 0;
    this.cachedTwinLaneCount = 0;
    this.cachedMegaDogCount = 0;
    this.cachedCurvedBeltCount = 0;

    // `feederMap` tracks belts, both halves of splitters, AND tunnels to match `getBeltCurveShape`.
    // `renderMap` tracks only the belt & splitter tiles that render standing Sausage Dogs.
    const feederMap = new Map<string, BioBeltMachineLike>();
    const renderMap = new Map<string, BioBeltMachineLike>();
    for (const m of machines) {
      if (m.type === 'belt') {
        const key = `${m.gx},${m.gz}`;
        feederMap.set(key, m);
        renderMap.set(key, m);
      } else if (m.type === 'splitter') {
        const isVertical = m.dir === 1 || m.dir === 3;
        const secGx = isVertical ? m.gx : m.gx + 1;
        const secGz = isVertical ? m.gz + 1 : m.gz;
        const primaryKey = `${m.gx},${m.gz}`;
        const secKey = `${secGx},${secGz}`;
        const secEntry: BioBeltMachineLike = {
          id: m.id,
          type: 'splitter',
          variantItemId: m.variantItemId,
          gx: secGx,
          gz: secGz,
          dir: m.dir,
          quality: m.quality,
        };
        feederMap.set(primaryKey, m);
        feederMap.set(secKey, secEntry);
        renderMap.set(primaryKey, m);
        renderMap.set(secKey, secEntry);
      } else if (m.type === 'tunnel') {
        feederMap.set(`${m.gx},${m.gz}`, m);
      }
    }

    for (const m of renderMap.values()) {
      const cls = classifyBioSausageDogBelt(
        m.variantItemId === 'fast_splitter'
          ? 'fast_transport_belt'
          : m.variantItemId === 'express_splitter'
            ? 'express_transport_belt'
            : m.variantItemId === 'turbo_splitter'
              ? 'turbo_transport_belt'
              : m.variantItemId,
        m.quality
      );
      resolveBioBeltSurfacePalette(cls, m.variantItemId, profile, _beltPaletteScratch);
      const fwdDx = DIR_DX[m.dir];
      const fwdDz = DIR_DZ[m.dir];
      const rightDx = -fwdDz;
      const rightDz = fwdDx;

      const backNb = feederMap.get(`${m.gx - fwdDx},${m.gz - fwdDz}`);
      const backFeed = Boolean(
        backNb && DIR_DX[backNb.dir] === fwdDx && DIR_DZ[backNb.dir] === fwdDz
      );

      const leftNb = feederMap.get(`${m.gx - rightDx},${m.gz - rightDz}`);
      const leftFeed = Boolean(
        leftNb && DIR_DX[leftNb.dir] === rightDx && DIR_DZ[leftNb.dir] === rightDz
      );

      const rightNb = feederMap.get(`${m.gx + rightDx},${m.gz + rightDz}`);
      const rightFeed = Boolean(
        rightNb && DIR_DX[rightNb.dir] === -rightDx && DIR_DZ[rightNb.dir] === -rightDz
      );

      const curveShape: BioBeltCurveShape =
        m.type === 'belt' && !backFeed && leftFeed !== rightFeed
          ? leftFeed
            ? 'curve_from_left'
            : 'curve_from_right'
          : 'straight';

      const isIntakeHead = !(backFeed || leftFeed || rightFeed);
      const isOutputTail = !feederMap.has(`${m.gx + fwdDx},${m.gz + fwdDz}`);

      if (cls.isMegaDualLane) this.cachedMegaDogCount++;
      else this.cachedTwinLaneCount++;
      if (curveShape !== 'straight') this.cachedCurvedBeltCount++;

      this.cachedEntries.push({
        gx: m.gx,
        gz: m.gz,
        dir: m.dir,
        isMega: cls.isMegaDualLane,
        isIntakeHead,
        isOutputTail,
        curveShape,
        coatHex: _beltPaletteScratch.coatHex,
        collarHex: _beltPaletteScratch.collarHex,
        rippleSpeed: cls.rippleSpeed,
      });
    }
  }

  public sync(params: {
    machines: Iterable<BioBeltMachineLike>;
    topologyRevision: number;
    timeSec: number;
    getTerrainYAtTile: (gx: number, gz: number) => number;
    surfaceId?: string;
  }): void {
    if (this.disposed) return;

    const resolvedSurfaceId = params.surfaceId ?? 'capys_world';
    if (
      params.topologyRevision !== this.lastTopologyRevision ||
      resolvedSurfaceId !== this.lastSurfaceId
    ) {
      this.rebuildTopology(params.machines, params.topologyRevision, resolvedSurfaceId);
    }
    const profile = getBioCrewProfileForSurface(resolvedSurfaceId);
    const isPenguinWorld = profile.isPenguinBody;
    const planetAccKind = resolveBioPlanetAccessoryKind(resolvedSurfaceId);

    let bodyIdx = 0;
    let curvedBodyIdx = 0;
    let harnessIdx = 0;
    let headIdx = 0;
    let eyeIdx = 0;
    let earIdx = 0;
    let legIdx = 0;
    let tailIdx = 0;
    let helmetIdx = 0;
    let penguinBellyIdx = 0;
    let planetGearIdx = 0;
    const t = Number.isFinite(params.timeSec) ? params.timeSec : 0;

    for (let i = 0; i < this.cachedEntries.length; i++) {
      const e = this.cachedEntries[i];
      const baseX = CAPYTORIO_WORLD_ORIGIN_X + e.gx * CAPYTORIO_TILE_SIZE;
      const baseZ = CAPYTORIO_WORLD_ORIGIN_Z + e.gz * CAPYTORIO_TILE_SIZE;
      const groundY = params.getTerrainYAtTile(e.gx, e.gz);
      // dir: 0=North(-Z), 1=East(+X), 2=South(+Z), 3=West(-X)
      const yaw =
        e.dir === 0 ? Math.PI : e.dir === 1 ? Math.PI * 0.5 : e.dir === 2 ? 0 : -Math.PI * 0.5;
      const fwdX = DIR_DX[e.dir];
      const fwdZ = DIR_DZ[e.dir];
      // Canonical engine right vector matching `getBeltCurveShape` & `evalBeltItemLocalPose`
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const waveCoord = e.gx * fwdX + e.gz * fwdZ;
      const wave = Math.sin(t * e.rippleSpeed - waveCoord * 1.65);

      if (e.isMega) {
        if (e.curveShape !== 'straight') {
          // Smooth 90-degree bent Mega-Sausage-Dog along `r = 1.25 m` centerline arc!
          const segCount = 8;
          for (let k = 0; k < segCount; k++) {
            if (curvedBodyIdx >= MAX_DOG_BELT_CURVE_SEGMENTS) break;
            const p = (k + 0.5) / segCount;
            evalBioBeltCurveSample(
              e.curveShape,
              baseX,
              baseZ,
              fwdX,
              fwdZ,
              rightX,
              rightZ,
              BIO_DOG_BELT_CURVE_MEGA_R,
              p
            );
            const segWave = Math.sin(t * e.rippleSpeed - (waveCoord + p) * 1.65);
            const segBulge = 1.0 + Math.max(0, segWave) * 0.12;
            const torsoY = groundY + 0.44 + Math.max(0, segWave) * 0.035;
            const segYaw = Math.atan2(_curveSample.tanX, _curveSample.tanZ);

            _pos.set(_curveSample.wx, torsoY, _curveSample.wz);
            _euler.set(0, segYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(3.35 * segBulge, 1.05 * segBulge, 1.0);
            _mat4.compose(_pos, _quat, _scale);
            this.curvedBodyMesh.setMatrixAt(curvedBodyIdx, _mat4);
            _color.setHex(e.coatHex);
            this.curvedBodyMesh.setColorAt(curvedBodyIdx, _color);
            curvedBodyIdx++;

            if (k === 4 && harnessIdx < MAX_DOG_BELT_SEGMENTS) {
              _scale.set(3.42 * segBulge, 1.08 * segBulge, 0.85);
              _mat4.compose(_pos, _quat, _scale);
              this.harnessMesh.setMatrixAt(harnessIdx, _mat4);
              _color.setHex(e.collarHex);
              this.harnessMesh.setColorAt(harnessIdx, _color);
              harnessIdx++;
            }
          }

          // 2 pairs of stout standing corner legs & flat paws planted cleanly around the bend!
          for (let pi = 0; pi < OUTER_CURVE_LEG_PS.length; pi++) {
            const p = OUTER_CURVE_LEG_PS[pi];
            evalBioBeltCurveSample(
              e.curveShape,
              baseX,
              baseZ,
              fwdX,
              fwdZ,
              rightX,
              rightZ,
              BIO_DOG_BELT_CURVE_MEGA_R,
              p
            );
            const segYaw = Math.atan2(_curveSample.tanX, _curveSample.tanZ);
            const perpRightX = -_curveSample.tanZ;
            const perpRightZ = _curveSample.tanX;
            const pairSign = pi === 0 ? -1 : 1;
            const trot =
              Math.sin(t * e.rippleSpeed * 0.75 + (waveCoord + p) * 1.4 + pairSign * 1.5) * 0.18;
            for (let side = -1; side <= 1; side += 2) {
              if (legIdx >= MAX_DOG_BELT_LEGS) break;
              const lxW = _curveSample.wx + perpRightX * side * 0.52;
              const lzW = _curveSample.wz + perpRightZ * side * 0.52;
              const swing = side * trot;
              _pos.set(lxW, groundY + 0.20, lzW);
              _euler.set(swing, segYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1.55, 1.15, 1.55);
              _mat4.compose(_pos, _quat, _scale);
              this.legMesh.setMatrixAt(legIdx, _mat4);

              _pos.set(
                lxW + _curveSample.tanX * swing * 0.14,
                groundY + 0.045,
                lzW + _curveSample.tanZ * swing * 0.14
              );
              _euler.set(0, segYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1.6, 1.1, 1.65);
              _mat4.compose(_pos, _quat, _scale);
              this.pawMesh.setMatrixAt(legIdx, _mat4);
              legIdx++;
            }
          }
        } else {
          // ONE huge standing dual-lane Mega-Sausage-Dog standing directly on the green grass!
          const bulge = 1.0 + Math.max(0, wave) * 0.12;
          const torsoY = groundY + 0.44 + Math.max(0, wave) * 0.035;
          if (bodyIdx < MAX_DOG_BELT_SEGMENTS) {
            _pos.set(baseX, torsoY, baseZ);
            _euler.set(0, yaw, 0);
            _quat.setFromEuler(_euler);
            // Wide chunky torso (`radius 0.21 * 3.35 = 0.70 m` half-width -> 1.40 m wide spanning both lanes!)
            _scale.set(3.35 * bulge, 1.05 * bulge, 1.08);
            _mat4.compose(_pos, _quat, _scale);
            this.bodyMesh.setMatrixAt(bodyIdx, _mat4);
            _color.setHex(e.coatHex);
            this.bodyMesh.setColorAt(bodyIdx, _color);
            bodyIdx++;

            if (harnessIdx < MAX_DOG_BELT_SEGMENTS) {
              _scale.set(3.42 * bulge, 1.08 * bulge, 1.15);
              _mat4.compose(_pos, _quat, _scale);
              this.harnessMesh.setMatrixAt(harnessIdx, _mat4);
              _color.setHex(e.collarHex);
              this.harnessMesh.setColorAt(harnessIdx, _color);
              harnessIdx++;
            }
          }

          // 4 stout standing dachshund legs + flat paws planted firmly on the grass!
          for (let pair = -1; pair <= 1; pair += 2) {
            const zOff = pair * 0.68;
            const trot = Math.sin(t * e.rippleSpeed * 0.75 + waveCoord * 1.4 + pair * 1.5) * 0.18;
            for (let side = -1; side <= 1; side += 2) {
              if (legIdx >= MAX_DOG_BELT_LEGS) break;
              const lxW = baseX + rightX * side * 0.52 + fwdX * zOff;
              const lzW = baseZ + rightZ * side * 0.52 + fwdZ * zOff;
              const swing = side * trot;
              _pos.set(lxW, groundY + 0.20, lzW);
              _euler.set(swing, yaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1.55, 1.15, 1.55);
              _mat4.compose(_pos, _quat, _scale);
              this.legMesh.setMatrixAt(legIdx, _mat4);

              _pos.set(lxW + fwdX * swing * 0.14, groundY + 0.045, lzW + fwdZ * swing * 0.14);
              _euler.set(0, yaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1.6, 1.1, 1.65);
              _mat4.compose(_pos, _quat, _scale);
              this.pawMesh.setMatrixAt(legIdx, _mat4);
              legIdx++;
            }
          }

          // Wild-identical Mega-Dog Head at intake end (-fwd), facing into the incoming items!
          if (e.isIntakeHead && headIdx < MAX_DOG_BELT_HEADS) {
            const hScale = 1.65;
            const headYaw = yaw + Math.PI;
            const sinH = Math.sin(headYaw);
            const cosH = Math.cos(headYaw);
            const rHX = cosH;
            const rHZ = -sinH;
            const chompPitch = 0.08 + Math.abs(Math.sin(t * 6.5 + i)) * 0.14;
            const hx = baseX - fwdX * 1.12;
            const hy = groundY + (isPenguinWorld ? 0.78 : 0.62);
            const hz = baseZ - fwdZ * 1.12;

            // Tier-colored collar around neck
            _pos.set(baseX - fwdX * 0.92, groundY + 0.48, baseZ - fwdZ * 0.92);
            _euler.set(0.28, headYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(hScale * 1.35, hScale * 1.05, hScale);
            _mat4.compose(_pos, _quat, _scale);
            this.collarMesh.setMatrixAt(headIdx, _mat4);
            _color.setHex(e.collarHex);
            this.collarMesh.setColorAt(headIdx, _color);

            _color.setHex(e.coatHex);
            // Head
            _pos.set(hx, hy, hz);
            _euler.set(chompPitch, headYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(hScale * (isPenguinWorld ? 1.08 : 1.25), hScale, hScale);
            _mat4.compose(_pos, _quat, _scale);
            this.headMesh.setMatrixAt(headIdx, _mat4);
            this.headMesh.setColorAt(headIdx, _color);

            // Tapered snout (or sharp bright-orange triangular beak on Penguin World)
            _pos.set(hx + sinH * 0.24 * hScale, hy - 0.06 * hScale, hz + cosH * 0.24 * hScale);
            _euler.set(chompPitch, headYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(hScale * (isPenguinWorld ? 0.92 : 1.15), hScale * (isPenguinWorld ? 0.85 : 1.0), hScale);
            _mat4.compose(_pos, _quat, _scale);
            this.snoutMesh.setMatrixAt(headIdx, _mat4);
            _color.setHex(profile.surfaceId === 'capys_world' ? e.coatHex : profile.snoutHex);
            this.snoutMesh.setColorAt(headIdx, _color);

            // Shiny black nose (tucked cleanly inside penguin beak on Penguin World)
            _pos.set(hx + sinH * 0.41 * hScale, hy - 0.04 * hScale, hz + cosH * 0.41 * hScale);
            _euler.set(chompPitch, headYaw, 0);
            _quat.setFromEuler(_euler);
            if (isPenguinWorld) {
              _scale.set(0.001, 0.001, 0.001);
            } else {
              _scale.set(hScale, hScale, hScale);
            }
            _mat4.compose(_pos, _quat, _scale);
            this.noseMesh.setMatrixAt(headIdx, _mat4);

            // Snowy tuxedo chest bib on Penguin World
            if (isPenguinWorld && penguinBellyIdx < MAX_DOG_BELT_HEADS) {
              _pos.set(hx + sinH * 0.14 * hScale, groundY + 0.44, hz + cosH * 0.14 * hScale);
              _euler.set(-0.22, headYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(hScale * 1.18, hScale * 1.05, hScale * 1.08);
              _mat4.compose(_pos, _quat, _scale);
              this.penguinBellyMesh.setMatrixAt(penguinBellyIdx++, _mat4);
            }

            // Translucent cyan-glass EVA space helmet on orbital space_platform* surfaces,
            // or planet-specific headwear on Lava / Swamp / Zappy worlds
            if (profile.wearsSpaceHelmet && helmetIdx < MAX_DOG_BELT_HEADS) {
              _pos.set(hx + sinH * 0.12 * hScale, hy + 0.02 * hScale, hz + cosH * 0.12 * hScale);
              _euler.set(chompPitch, headYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(hScale * 1.25, hScale * 1.15, hScale * 1.18);
              _mat4.compose(_pos, _quat, _scale);
              this.helmetMesh.setMatrixAt(helmetIdx++, _mat4);
            } else if (planetAccKind && planetGearIdx < MAX_DOG_BELT_HEADS) {
              _pos.set(hx, hy, hz);
              _euler.set(chompPitch, headYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(hScale * 1.08, hScale * 1.08, hScale * 1.08);
              _mat4.compose(_pos, _quat, _scale);
              this.planetGearMesh.setMatrixAt(planetGearIdx++, _mat4);
            }

            // Eyes & floppy dark ears (or paddling side tuxedo flippers on Penguin World)
            const flipperWave = isPenguinWorld ? Math.sin(t * 7.5 + i) * 0.25 : 0;
            for (let side = -1; side <= 1; side += 2) {
              if (eyeIdx < MAX_DOG_BELT_EARS) {
                _pos.set(
                  hx + rHX * side * 0.16 * hScale + sinH * 0.16 * hScale,
                  hy + 0.06 * hScale,
                  hz + rHZ * side * 0.16 * hScale + cosH * 0.16 * hScale
                );
                _euler.set(chompPitch, headYaw, 0);
                _quat.setFromEuler(_euler);
                _scale.set(hScale, hScale, hScale);
                _mat4.compose(_pos, _quat, _scale);
                this.eyeMesh.setMatrixAt(eyeIdx++, _mat4);
              }
              if (earIdx < MAX_DOG_BELT_EARS) {
                if (isPenguinWorld) {
                  _pos.set(
                    baseX + rHX * side * 0.44 * hScale - fwdX * 0.85,
                    groundY + 0.46,
                    baseZ + rHZ * side * 0.44 * hScale - fwdZ * 0.85
                  );
                  _euler.set(0.35, headYaw, side * (0.62 + flipperWave));
                  _quat.setFromEuler(_euler);
                  _scale.set(hScale * 1.1, hScale * 1.65, hScale * 0.95);
                } else {
                  _pos.set(
                    hx + rHX * side * 0.30 * hScale - sinH * 0.03 * hScale,
                    hy - 0.05 * hScale,
                    hz + rHZ * side * 0.30 * hScale - cosH * 0.03 * hScale
                  );
                  _euler.set(chompPitch, headYaw, side * 0.32);
                  _quat.setFromEuler(_euler);
                  _scale.set(hScale, hScale, hScale);
                }
                _mat4.compose(_pos, _quat, _scale);
                this.earMesh.setMatrixAt(earIdx++, _mat4);
              }
            }
            headIdx++;
          }
        }

        // Wagging tail at output end (+fwd)!
        if (e.isOutputTail && tailIdx < MAX_DOG_BELT_TAILS) {
          const wag = Math.sin(t * 10.5 + i * 1.7) * 0.45;
          _pos.set(baseX + fwdX * 1.24, groundY + 0.56, baseZ + fwdZ * 1.24);
          _euler.set(0.45, yaw + wag, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1.55, 1.55, 1.65);
          _mat4.compose(_pos, _quat, _scale);
          this.tailMesh.setMatrixAt(tailIdx, _mat4);
          _color.setHex(e.coatHex);
          this.tailMesh.setColorAt(tailIdx, _color);
          tailIdx++;
        }
      } else if (e.curveShape !== 'straight') {
        // TWO parallel wild-identical standing Sausage Dogs curving smoothly around 90° arcs (`0.76 m` inner / `1.74 m` outer)!
        for (let laneIdx = 0; laneIdx < 2; laneIdx++) {
          const laneSign = laneIdx === 0 ? -1 : 1;
          const isInner =
            (e.curveShape === 'curve_from_left' && laneIdx === 0) ||
            (e.curveShape === 'curve_from_right' && laneIdx === 1);
          const radius = isInner ? BIO_DOG_BELT_CURVE_INNER_R : BIO_DOG_BELT_CURVE_OUTER_R;
          const segCount = isInner ? 5 : 7;
          const segScaleZ = isInner ? 0.85 : 1.15;
          const midSeg = Math.floor(segCount / 2);

          for (let k = 0; k < segCount; k++) {
            if (curvedBodyIdx >= MAX_DOG_BELT_CURVE_SEGMENTS) break;
            const p = (k + 0.5) / segCount;
            evalBioBeltCurveSample(
              e.curveShape,
              baseX,
              baseZ,
              fwdX,
              fwdZ,
              rightX,
              rightZ,
              radius,
              p
            );
            const segWave = Math.sin(t * e.rippleSpeed - (waveCoord + p) * 1.65 + laneSign * 0.85);
            const laneBulge = 1.0 + Math.max(0, segWave) * 0.12;
            const torsoY = groundY + 0.41 + Math.max(0, segWave) * 0.03;
            const segYaw = Math.atan2(_curveSample.tanX, _curveSample.tanZ);

            _pos.set(_curveSample.wx, torsoY, _curveSample.wz);
            _euler.set(0, segYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(0.98 * laneBulge, 0.94 * laneBulge, segScaleZ);
            _mat4.compose(_pos, _quat, _scale);
            this.curvedBodyMesh.setMatrixAt(curvedBodyIdx, _mat4);
            _color.setHex(e.coatHex);
            this.curvedBodyMesh.setColorAt(curvedBodyIdx, _color);
            curvedBodyIdx++;

            if (k === midSeg && harnessIdx < MAX_DOG_BELT_SEGMENTS) {
              _scale.set(1.03 * laneBulge, 0.99 * laneBulge, 0.72);
              _mat4.compose(_pos, _quat, _scale);
              this.harnessMesh.setMatrixAt(harnessIdx, _mat4);
              _color.setHex(e.collarHex);
              this.harnessMesh.setColorAt(harnessIdx, _color);
              harnessIdx++;
            }
          }

          // Corner dachshund legs & flat paws planted along the curved arc!
          const legPs = isInner ? INNER_CURVE_LEG_PS : OUTER_CURVE_LEG_PS;
          for (let pi = 0; pi < legPs.length; pi++) {
            const p = legPs[pi];
            evalBioBeltCurveSample(
              e.curveShape,
              baseX,
              baseZ,
              fwdX,
              fwdZ,
              rightX,
              rightZ,
              radius,
              p
            );
            const segYaw = Math.atan2(_curveSample.tanX, _curveSample.tanZ);
            const perpRightX = -_curveSample.tanZ;
            const perpRightZ = _curveSample.tanX;
            const pairSign = pi === 0 ? -1 : 1;
            const trot =
              Math.sin(
                t * e.rippleSpeed * 0.85 + (waveCoord + p) * 1.5 + laneSign * 1.1 + pairSign * 1.6
              ) * 0.16;
            for (let side = -1; side <= 1; side += 2) {
              if (legIdx >= MAX_DOG_BELT_LEGS) break;
              const wxL = _curveSample.wx + perpRightX * side * 0.155;
              const wzL = _curveSample.wz + perpRightZ * side * 0.155;
              const swing = side * trot;

              _pos.set(wxL, groundY + 0.175, wzL);
              _euler.set(swing, segYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(0.95, 1.02, 0.95);
              _mat4.compose(_pos, _quat, _scale);
              this.legMesh.setMatrixAt(legIdx, _mat4);

              _pos.set(
                wxL + _curveSample.tanX * swing * 0.1,
                groundY + 0.038,
                wzL + _curveSample.tanZ * swing * 0.1
              );
              _euler.set(0, segYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1.0, 0.95, 1.05);
              _mat4.compose(_pos, _quat, _scale);
              this.pawMesh.setMatrixAt(legIdx, _mat4);
              legIdx++;
            }
          }

          // Cheerful wagging tail at output end (+fwd) if this corner terminates the belt run!
          if (e.isOutputTail && tailIdx < MAX_DOG_BELT_TAILS) {
            const off = laneSign * BIO_DOG_BELT_LANE_OFFSET_M;
            const lx = baseX + rightX * off;
            const lz = baseZ + rightZ * off;
            const wag = Math.sin(t * 11.0 + i * 1.9 + laneSign * 1.2) * 0.45;
            _pos.set(lx + fwdX * 1.22, groundY + 0.50, lz + fwdZ * 1.22);
            _euler.set(0.48, yaw + wag, 0);
            _quat.setFromEuler(_euler);
            _scale.set(0.95, 0.95, 1.05);
            _mat4.compose(_pos, _quat, _scale);
            this.tailMesh.setMatrixAt(tailIdx, _mat4);
            _color.setHex(e.coatHex);
            this.tailMesh.setColorAt(tailIdx, _color);
            tailIdx++;
          }
        }
      } else {
        // TWO parallel wild-identical standing Sausage Dogs side-by-side on the grass at exact ±0.49 m!
        for (let lane = -1; lane <= 1; lane += 2) {
          const off = lane * BIO_DOG_BELT_LANE_OFFSET_M;
          const lx = baseX + rightX * off;
          const lz = baseZ + rightZ * off;
          const laneWave = Math.sin(t * e.rippleSpeed - waveCoord * 1.65 + lane * 0.85);
          const laneBulge = 1.0 + Math.max(0, laneWave) * 0.12;
          const torsoY = groundY + 0.41 + Math.max(0, laneWave) * 0.03;

          if (bodyIdx < MAX_DOG_BELT_SEGMENTS) {
            _pos.set(lx, torsoY, lz);
            _euler.set(0, yaw, 0);
            _quat.setFromEuler(_euler);
            // Diameter = 0.42 m per dog; centers 0.98 m apart -> crisp 0.14 m strip of green grass between twin dogs!
            _scale.set(0.98 * laneBulge, 0.94 * laneBulge, 1.0);
            _mat4.compose(_pos, _quat, _scale);
            this.bodyMesh.setMatrixAt(bodyIdx, _mat4);
            _color.setHex(e.coatHex);
            this.bodyMesh.setColorAt(bodyIdx, _color);
            bodyIdx++;

            if (harnessIdx < MAX_DOG_BELT_SEGMENTS) {
              _scale.set(1.03 * laneBulge, 0.99 * laneBulge, 1.0);
              _mat4.compose(_pos, _quat, _scale);
              this.harnessMesh.setMatrixAt(harnessIdx, _mat4);
              _color.setHex(e.collarHex);
              this.harnessMesh.setColorAt(harnessIdx, _color);
              harnessIdx++;
            }
          }

          // Cute short standing dachshund legs + flat paws directly on the green grass (2 pairs per tile)!
          for (let pair = -1; pair <= 1; pair += 2) {
            const zOff = pair * 0.62;
            const trot = Math.sin(t * e.rippleSpeed * 0.85 + waveCoord * 1.5 + lane * 1.1 + pair * 1.6) * 0.16;
            for (let side = -1; side <= 1; side += 2) {
              if (legIdx >= MAX_DOG_BELT_LEGS) break;
              const wxL = lx + rightX * side * 0.155 + fwdX * zOff;
              const wzL = lz + rightZ * side * 0.155 + fwdZ * zOff;
              const swing = side * trot;

              _pos.set(wxL, groundY + 0.175, wzL);
              _euler.set(swing, yaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(0.95, 1.02, 0.95);
              _mat4.compose(_pos, _quat, _scale);
              this.legMesh.setMatrixAt(legIdx, _mat4);

              _pos.set(wxL + fwdX * swing * 0.1, groundY + 0.038, wzL + fwdZ * swing * 0.1);
              _euler.set(0, yaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1.0, 0.95, 1.05);
              _mat4.compose(_pos, _quat, _scale);
              this.pawMesh.setMatrixAt(legIdx, _mat4);
              legIdx++;
            }
          }

          // Wild-identical Sausage Dog Head at intake end (-fwd) facing incoming items!
          if (e.isIntakeHead && headIdx < MAX_DOG_BELT_HEADS) {
            const hScale = 0.95;
            const headYaw = yaw + Math.PI;
            const sinH = Math.sin(headYaw);
            const cosH = Math.cos(headYaw);
            const rHX = cosH;
            const rHZ = -sinH;
            const chompPitch = 0.08 + Math.abs(Math.sin(t * 6.0 + i + lane)) * 0.12;
            const hx = lx - fwdX * 1.12;
            const hy = groundY + (isPenguinWorld ? 0.70 : 0.56);
            const hz = lz - fwdZ * 1.12;

            // Colored collar joining neck to torso
            _pos.set(lx - fwdX * 0.95, groundY + 0.44, lz - fwdZ * 0.95);
            _euler.set(0.32, headYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(hScale, hScale, hScale);
            _mat4.compose(_pos, _quat, _scale);
            this.collarMesh.setMatrixAt(headIdx, _mat4);
            _color.setHex(e.collarHex);
            this.collarMesh.setColorAt(headIdx, _color);

            _color.setHex(e.coatHex);
            // Head
            _pos.set(hx, hy, hz);
            _euler.set(chompPitch, headYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(hScale, hScale, hScale);
            _mat4.compose(_pos, _quat, _scale);
            this.headMesh.setMatrixAt(headIdx, _mat4);
            this.headMesh.setColorAt(headIdx, _color);

            // Tapered warm snout (or sharp bright-orange triangular beak on Penguin World)
            _pos.set(hx + sinH * 0.23 * hScale, hy - 0.055 * hScale, hz + cosH * 0.23 * hScale);
            _euler.set(chompPitch, headYaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(hScale * (isPenguinWorld ? 0.88 : 1.0), hScale * (isPenguinWorld ? 0.82 : 1.0), hScale);
            _mat4.compose(_pos, _quat, _scale);
            this.snoutMesh.setMatrixAt(headIdx, _mat4);
            _color.setHex(profile.surfaceId === 'capys_world' ? e.coatHex : profile.snoutHex);
            this.snoutMesh.setColorAt(headIdx, _color);

            // Glossy black nose (tucked cleanly inside beak on Penguin World)
            _pos.set(hx + sinH * 0.39 * hScale, hy - 0.035 * hScale, hz + cosH * 0.39 * hScale);
            _euler.set(chompPitch, headYaw, 0);
            _quat.setFromEuler(_euler);
            if (isPenguinWorld) {
              _scale.set(0.001, 0.001, 0.001);
            } else {
              _scale.set(hScale, hScale, hScale);
            }
            _mat4.compose(_pos, _quat, _scale);
            this.noseMesh.setMatrixAt(headIdx, _mat4);

            // Snowy tuxedo chest bib on Penguin World
            if (isPenguinWorld && penguinBellyIdx < MAX_DOG_BELT_HEADS) {
              _pos.set(hx + sinH * 0.14 * hScale, groundY + 0.42, hz + cosH * 0.14 * hScale);
              _euler.set(-0.22, headYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(hScale * 0.96, hScale * 0.96, hScale * 0.96);
              _mat4.compose(_pos, _quat, _scale);
              this.penguinBellyMesh.setMatrixAt(penguinBellyIdx++, _mat4);
            }

            // Translucent cyan-glass EVA space helmet on orbital space_platform* surfaces,
            // or planet-specific headwear on Lava / Swamp / Zappy worlds
            if (profile.wearsSpaceHelmet && helmetIdx < MAX_DOG_BELT_HEADS) {
              _pos.set(hx + sinH * 0.12 * hScale, hy + 0.02 * hScale, hz + cosH * 0.12 * hScale);
              _euler.set(chompPitch, headYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(hScale * 1.12, hScale * 1.12, hScale * 1.12);
              _mat4.compose(_pos, _quat, _scale);
              this.helmetMesh.setMatrixAt(helmetIdx++, _mat4);
            } else if (planetAccKind && planetGearIdx < MAX_DOG_BELT_HEADS) {
              _pos.set(hx, hy, hz);
              _euler.set(chompPitch, headYaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(hScale, hScale, hScale);
              _mat4.compose(_pos, _quat, _scale);
              this.planetGearMesh.setMatrixAt(planetGearIdx++, _mat4);
            }

            // Expressive eyes & floppy dark ears (or paddling tuxedo flippers on Penguin World)
            const flipperWave = isPenguinWorld ? Math.sin(t * 8.0 + i + lane) * 0.25 : 0;
            for (let side = -1; side <= 1; side += 2) {
              if (eyeIdx < MAX_DOG_BELT_EARS) {
                _pos.set(
                  hx + rHX * side * 0.13 * hScale + sinH * 0.16 * hScale,
                  hy + 0.055 * hScale,
                  hz + rHZ * side * 0.13 * hScale + cosH * 0.16 * hScale
                );
                _euler.set(chompPitch, headYaw, 0);
                _quat.setFromEuler(_euler);
                _scale.set(hScale, hScale, hScale);
                _mat4.compose(_pos, _quat, _scale);
                this.eyeMesh.setMatrixAt(eyeIdx++, _mat4);
              }
              if (earIdx < MAX_DOG_BELT_EARS) {
                if (isPenguinWorld) {
                  _pos.set(
                    lx + rHX * side * 0.34 * hScale - fwdX * 0.85,
                    groundY + 0.44,
                    lz + rHZ * side * 0.34 * hScale - fwdZ * 0.85
                  );
                  _euler.set(0.35, headYaw, side * (0.62 + flipperWave));
                  _quat.setFromEuler(_euler);
                  _scale.set(hScale * 1.05, hScale * 1.55, hScale * 0.90);
                } else {
                  _pos.set(
                    hx + rHX * side * 0.24 * hScale - sinH * 0.03 * hScale,
                    hy - 0.055 * hScale,
                    hz + rHZ * side * 0.24 * hScale - cosH * 0.03 * hScale
                  );
                  _euler.set(chompPitch, headYaw, side * 0.30);
                  _quat.setFromEuler(_euler);
                  _scale.set(hScale, hScale, hScale);
                }
                _mat4.compose(_pos, _quat, _scale);
                this.earMesh.setMatrixAt(earIdx++, _mat4);
              }
            }
            headIdx++;
          }

          // Cheerful wagging tail at output end (+fwd)!
          if (e.isOutputTail && tailIdx < MAX_DOG_BELT_TAILS) {
            const wag = Math.sin(t * 11.0 + i * 1.9 + lane * 1.2) * 0.45;
            _pos.set(lx + fwdX * 1.22, groundY + 0.50, lz + fwdZ * 1.22);
            _euler.set(0.48, yaw + wag, 0);
            _quat.setFromEuler(_euler);
            _scale.set(0.95, 0.95, 1.05);
            _mat4.compose(_pos, _quat, _scale);
            this.tailMesh.setMatrixAt(tailIdx, _mat4);
            _color.setHex(e.coatHex);
            this.tailMesh.setColorAt(tailIdx, _color);
            tailIdx++;
          }
        }
      }
    }

    this.lastRenderedBodyCount = bodyIdx;
    this.lastRenderedCurvedSegmentCount = curvedBodyIdx;
    this.lastRenderedHeadCount = headIdx;
    this.lastRenderedLegCount = legIdx;
    this.lastRenderedTailCount = tailIdx;
    this.lastRenderedHelmetCount = helmetIdx;
    this.lastRenderedPenguinBellyCount = penguinBellyIdx;
    this.lastRenderedPlanetGearCount = planetGearIdx;

    this.commitInstanced(this.bodyMesh, bodyIdx, true);
    this.commitInstanced(this.curvedBodyMesh, curvedBodyIdx, true);
    this.commitInstanced(this.harnessMesh, harnessIdx, true);
    this.commitInstanced(this.headMesh, headIdx, true);
    this.commitInstanced(this.snoutMesh, headIdx, true);
    this.commitInstanced(this.noseMesh, headIdx, false);
    this.commitInstanced(this.eyeMesh, eyeIdx, false);
    this.commitInstanced(this.collarMesh, headIdx, true);
    this.commitInstanced(this.earMesh, earIdx, false);
    this.commitInstanced(this.legMesh, legIdx, false);
    this.commitInstanced(this.pawMesh, legIdx, false);
    this.commitInstanced(this.tailMesh, tailIdx, true);
    this.commitInstanced(this.helmetMesh, helmetIdx, false);
    this.commitInstanced(this.penguinBellyMesh, penguinBellyIdx, false);
    this.commitInstanced(this.planetGearMesh, planetGearIdx, false);
  }

  private commitInstanced(mesh: THREE.InstancedMesh, count: number, hasColor: boolean): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (hasColor && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.allInstanced.length; i++) {
      this.allInstanced[i].dispose();
    }
    for (let i = 0; i < this.allGeos.length; i++) {
      this.allGeos[i].dispose();
    }
    for (let i = 0; i < this.allMats.length; i++) {
      this.allMats[i].dispose();
    }
  }
}
