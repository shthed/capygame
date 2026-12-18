/**
 * Capytorio Milestone 2: Pooled InstancedMesh 3D Renderer for 16-Direction & Elevated
 * Railways, 4x16 Ramps, 3x3 Piers, Train Stops, Emissive Signal Lamps, Articulated
 * Rolling Stock, Drivable Vehicles (Car, Tank + Turret, Capytron + 8-Leg IK),
 * 3-Sleeper Live Hover/Drag Rail Ghosts & Persistent Blueprint Rail Ghosts (PR #69),
 * and Signal Block Color Debug Overlay.
 *
 * - `this.root` is positioned at `(CAPYTORIO_WORLD_ORIGIN_X, 0, CAPYTORIO_WORLD_ORIGIN_Z)`
 *   so all instanced matrices operate cleanly in Capytorio local space with camera-local culling.
 * - ZERO per-frame heap allocations inside sync().
 */

import * as THREE from 'three';
import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../core/CapytorioData';
import type {
  CapytorioRailHoverGhost,
  CapytorioRailNetworkHandle,
  CapytorioRailPlannerPreview,
  CapytorioRailRendererHandle,
  CapytorioRailSignalColor,
  CapytorioTrainJunctionPreview,
  CapytorioVehicleSystemHandle,
} from './CapytorioRailContracts';
import {
  CAPYTORIO_ELEVATED_RAIL_Y,
  CAPYTORIO_GROUND_RAIL_Y,
  CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
  normalizeDir16,
} from './CapytorioRailNetwork';
import type { CapytorioVisualTheme } from '../bio/CapytorioBioContracts';
import { dir16ToYaw, getRailPieceTemplate } from './CapytorioRailGeometry';
import {
  buildCarGeometries,
  buildCargoWagonGeometries,
  buildClassicChainSignalLampGeometry,
  buildClassicChainSignalPostGeometry,
  buildClassicRailRampGeometry,
  buildClassicRailSupportGeometry,
  buildClassicSignalLampGeometry,
  buildClassicSignalPostGeometry,
  buildFluidWagonGeometries,
  buildLocomotiveGeometries,
  buildCapytronGeometries,
  buildTankGeometries,
  buildTrainStopGeometries,
  type CapytronGeometrySet,
  type CarGeometrySet,
  type CargoWagonGeometrySet,
  type FluidWagonGeometrySet,
  type LocomotiveGeometrySet,
  type TankGeometrySet,
  type TrainStopGeometrySet,
} from './CapytorioRailVehicleModels';
import {
  buildBioArtilleryWagonGeometries,
  buildBioCapytronGeometries,
  buildBioCarGeometries,
  buildBioCargoWagonGeometries,
  buildBioChainSignalCapGeometry,
  buildBioChainSignalStemGeometry,
  buildBioFluidWagonGeometries,
  buildBioLocomotiveGeometries,
  buildBioMultiSleeperGeometry,
  buildBioRailRampGeometry,
  buildBioRailSupportGeometry,
  buildBioSignalCapGeometry,
  buildBioSignalStemGeometry,
  buildBioTankGeometries,
  buildBioTrainStopGeometries,
  buildClassicArtilleryWagonGeometries,
} from './CapytorioRailBioModels';
import {
  getBioBarkBumpTexture,
  getBioMossBumpTexture,
  getCachedSignboardTexture,
  getWeatheredMetalBumpTexture,
} from '../bio/render/CapytorioProceduralPbrTextures';

// ---------------------------------------------------------------------------
// Module-Scoped Scratch Math Objects (ZERO allocations in sync())
// ---------------------------------------------------------------------------

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _junctionScratch: CapytorioTrainJunctionPreview = {
  lx: 0,
  ly: 0,
  lz: 0,
  yaw: 0,
  branchBias: 0,
  optionCount: 0,
};

// 8 hip mount offsets in Capytron local space (4 right, 4 left)
const SPIDER_HIP_ANGLES: readonly number[] = [
  0.42, -0.42, 1.02, -1.02, 1.68, -1.68, 2.28, -2.28,
];
const SPIDER_HIP_RADIUS = 1.65;
// Classic locomotive roof cooling fan forward offsets along local -Z (matches cowlings at z = -1.75, +0.65)
const LOCO_FAN_FWD_OFFSETS: readonly number[] = [1.75, -0.65];

// Distinct high-contrast palette for Signal Block debug lines
const BLOCK_DEBUG_COLORS: readonly number[] = [
  0x22d3ee,
  0xf59e0b,
  0x34d399,
  0xf472b6,
  0xa78bfa,
  0xfacc15,
  0x60a5fa,
  0xfb7185,
];

const MAX_BLOCK_LINE_SEGMENTS = 4096;
const ORBITAL_HIDE_ALTITUDE = 420;

const CAP_TIES = 8192;
const CAP_RAILS = 12288;
const CAP_VIADUCTS = 4096;
const CAP_RAMPS = 128;
const CAP_SUPPORTS = 256;
const CAP_STOPS = 128;
const CAP_SIGNALS = 512;
const CAP_LOCOS = 64;
const CAP_WAGONS = 128;
const CAP_VEHICLES = 32;
const CAP_SPIDER_LEGS = 512; // 32 Capytrons * 8 legs * 2 segments
const CAP_SPIDER_JOINTS = 256; // 32 Capytrons * 8 knees / 8 feet

const CAP_PREVIEW_TIES = 1536;
const CAP_PREVIEW_STEELS = 3072;
const CAP_PREVIEW_DECKS = 1536;
const CAP_PREVIEW_RAMPS = 32;
const CAP_PREVIEW_SUPPORTS = 128;
const CAP_BUILD_ARROWS = 64;

const CAP_GHOST_TIES = 4096;
const CAP_GHOST_STEELS = 8192;
const CAP_GHOST_DECKS = 2048;
const CAP_GHOST_RAMPS = 64;
const CAP_GHOST_SUPPORTS = 256;

/**
 * Builds a single BufferGeometry containing 3 wooden railway sleepers spaced evenly across
 * one rail unit along Z (`[-0.82, 0, 0.82]`) so both real tracks and translucent ghost tracks
 * read unmistakably as railway ties.
 */
function mergeRailLocalParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (let i = 0; i < parts.length; i++) {
    const pos = parts[i].getAttribute('position');
    const idx = parts[i].getIndex();
    totalVerts += pos.count;
    totalIdx += idx ? idx.count : pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    const pos = g.getAttribute('position');
    let norm = g.getAttribute('normal');
    if (!norm) {
      g.computeVertexNormals();
      norm = g.getAttribute('normal');
    }
    for (let v = 0; v < pos.count; v++) {
      const dst = (vOff + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      normals[dst] = norm.getX(v);
      normals[dst + 1] = norm.getY(v);
      normals[dst + 2] = norm.getZ(v);
    }
    const idx = g.getIndex();
    if (idx) {
      for (let k = 0; k < idx.count; k++) indices[iOff + k] = vOff + idx.getX(k);
      iOff += idx.count;
    } else {
      for (let k = 0; k < pos.count; k++) indices[iOff + k] = vOff + k;
      iOff += pos.count;
    }
    vOff += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

function createMultiSleeperGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Low tapered crushed-gravel ballast bed underneath the 3 timber ties
  const ballast = new THREE.BoxGeometry(2.54, 0.04, 2.48);
  ballast.translate(0, -0.04, 0);
  parts.push(ballast);
  const offsets = [-0.82, 0, 0.82];
  for (const zOff of offsets) {
    const tie = new THREE.BoxGeometry(2.18, 0.1, 0.34);
    tie.translate(0, 0.01, zOff);
    parts.push(tie);
  }
  return mergeRailLocalParts(parts);
}

function createClassicViaductDeckGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main concrete bridge deck seated flush beneath crushed-gravel ballast
  const deck = new THREE.BoxGeometry(4.4, 0.52, 1.0);
  deck.translate(0, 0.04, 0);
  parts.push(deck);
  // Underside structural box-girder spine
  const girder = new THREE.BoxGeometry(2.6, 0.24, 1.0);
  girder.translate(0, -0.32, 0);
  parts.push(girder);
  // Raised left & right safety parapet curbs
  for (const sx of [-2.06, 2.06]) {
    const curb = new THREE.BoxGeometry(0.28, 0.28, 1.0);
    curb.translate(sx, 0.42, 0);
    parts.push(curb);
  }
  return mergeRailLocalParts(parts);
}

/**
 * Builds a flat, crisp Factorio-style emerald green rail-planner chevron arrow pointing
 * along local `-Z` (matching `dir16ToYaw(dir16)` forward orientation).
 */
function createBuildArrowGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Shape XY lies in XZ after rotateX(-PI/2): +Y in shape maps to -Z in world!
  shape.moveTo(0, 1.75); // Forward tip (-Z)
  shape.lineTo(1.18, 0.35);
  shape.lineTo(0.48, 0.35);
  shape.lineTo(0.48, -0.85);
  shape.lineTo(-0.48, -0.85);
  shape.lineTo(-0.48, 0.35);
  shape.lineTo(-1.18, 0.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI * 0.5);
  return geo;
}

function signalColorHex(color: CapytorioRailSignalColor): number {
  switch (color) {
    case 'red':
      return 0xef4444;
    case 'yellow':
      return 0xfacc15;
    case 'blue':
      return 0x38bdf8;
    case 'green':
    default:
      return 0x22c55e;
  }
}

export class CapytorioRailRenderer implements CapytorioRailRendererHandle {
  public readonly root: THREE.Group;

  private disposed = false;
  private lastStaticRailNetworkRef: CapytorioRailNetworkHandle | null = null;
  private lastStaticTopologyRevision = -1;
  private lastStaticShowSignalBlocks = false;
  private lastGhostRevision = -1;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedInstancedMeshes: THREE.InstancedMesh[] = [];

  // Track infrastructure pools
  private readonly tieInstanced: THREE.InstancedMesh;
  private readonly railBarInstanced: THREE.InstancedMesh;
  private readonly viaductInstanced: THREE.InstancedMesh;
  private readonly rampInstanced: THREE.InstancedMesh;
  private readonly supportInstanced: THREE.InstancedMesh;
  private readonly stopInstanced: THREE.InstancedMesh;
  private readonly stopFrameInstanced: THREE.InstancedMesh;
  private readonly stopSignGroup = new THREE.Group();
  private readonly stopSignGeo: THREE.BufferGeometry;
  private readonly stopSignEntries = new Map<
    number,
    {
      front: THREE.Mesh;
      back: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      rawName: string;
      rawColorHex: number | undefined;
      isBio: boolean;
    }
  >();
  private readonly stopSignSeenKeysScratch = new Set<number>();
  private readonly signalPostInstanced: THREE.InstancedMesh;
  private readonly signalLampInstanced: THREE.InstancedMesh;
  private readonly chainSignalPostInstanced: THREE.InstancedMesh;
  private readonly chainSignalLampInstanced: THREE.InstancedMesh;

  // Rolling stock, track infrastructure & vehicle theme-swappable classic/bio geometry & material sets
  private visualTheme: CapytorioVisualTheme = 'classic';
  private readonly classicTieGeo: THREE.BufferGeometry;
  private readonly bioTieGeo: THREE.BufferGeometry;
  private readonly classicRampGeo: THREE.BufferGeometry;
  private readonly bioRampGeo: THREE.BufferGeometry;
  private readonly classicSupportGeo: THREE.BufferGeometry;
  private readonly bioSupportGeo: THREE.BufferGeometry;
  private readonly classicStopGeos: TrainStopGeometrySet;
  private readonly bioStopGeos: TrainStopGeometrySet;
  private readonly classicSignalPostGeo: THREE.BufferGeometry;
  private readonly bioSignalPostGeo: THREE.BufferGeometry;
  private readonly classicSignalLampGeo: THREE.BufferGeometry;
  private readonly bioSignalLampGeo: THREE.BufferGeometry;
  private readonly classicChainSignalPostGeo: THREE.BufferGeometry;
  private readonly bioChainSignalPostGeo: THREE.BufferGeometry;
  private readonly classicChainSignalLampGeo: THREE.BufferGeometry;
  private readonly bioChainSignalLampGeo: THREE.BufferGeometry;
  private readonly classicLocoGeos: LocomotiveGeometrySet;
  private readonly bioLocoGeos: LocomotiveGeometrySet;
  private readonly classicCargoGeos: CargoWagonGeometrySet;
  private readonly bioCargoGeos: CargoWagonGeometrySet;
  private readonly classicArtilleryGeos: CargoWagonGeometrySet;
  private readonly bioArtilleryGeos: CargoWagonGeometrySet;
  private readonly classicFluidGeos: FluidWagonGeometrySet;
  private readonly bioFluidGeos: FluidWagonGeometrySet;
  private readonly classicCarGeos: CarGeometrySet;
  private readonly bioCarGeos: CarGeometrySet;
  private readonly classicTankGeos: TankGeometrySet;
  private readonly bioTankGeos: TankGeometrySet;
  private readonly classicSpiderGeos: CapytronGeometrySet;
  private readonly bioSpiderGeos: CapytronGeometrySet;
  private readonly classicTieMat: THREE.MeshStandardMaterial;
  private readonly classicRailMat: THREE.MeshStandardMaterial;
  private readonly classicConcreteMat: THREE.MeshStandardMaterial;
  private readonly classicStopMat: THREE.MeshStandardMaterial;
  private readonly classicSignalPostMat: THREE.MeshStandardMaterial;
  private readonly classicLocoMat: THREE.MeshStandardMaterial;
  private readonly classicCargoMat: THREE.MeshStandardMaterial;
  private readonly classicDarkSteelMat: THREE.MeshStandardMaterial;
  private readonly classicTrimMat: THREE.MeshStandardMaterial;
  private readonly classicGlassMat: THREE.MeshStandardMaterial;
  private readonly classicGlowMat: THREE.MeshStandardMaterial;
  private readonly classicFluidTankMat: THREE.MeshStandardMaterial;
  private readonly classicCarMat: THREE.MeshStandardMaterial;
  private readonly classicTankMat: THREE.MeshStandardMaterial;
  private readonly classicTankTurretMat: THREE.MeshStandardMaterial;
  private readonly classicSpiderBodyMat: THREE.MeshStandardMaterial;
  private readonly classicSpiderDomeMat: THREE.MeshStandardMaterial;
  private readonly classicSpiderLegMat: THREE.MeshStandardMaterial;
  private readonly bioTieMat: THREE.MeshStandardMaterial;
  private readonly bioRailMat: THREE.MeshStandardMaterial;
  private readonly bioViaductMat: THREE.MeshStandardMaterial;
  private readonly bioSignalStemMat: THREE.MeshStandardMaterial;
  private readonly bioLocoMat: THREE.MeshStandardMaterial;
  private readonly bioCargoMat: THREE.MeshStandardMaterial;
  private readonly bioTimberMat: THREE.MeshStandardMaterial;
  private readonly bioGoldTrimMat: THREE.MeshStandardMaterial;
  private readonly bioGlassMat: THREE.MeshStandardMaterial;
  private readonly bioGlowMat: THREE.MeshStandardMaterial;
  private readonly bioAntFrameMat: THREE.MeshStandardMaterial;
  private readonly bioFluidTankMat: THREE.MeshStandardMaterial;
  private readonly bioBeetleMat: THREE.MeshStandardMaterial;
  private readonly bioTortoiseMat: THREE.MeshStandardMaterial;
  private readonly bioMossArmorMat: THREE.MeshStandardMaterial;
  private readonly bioBambooMat: THREE.MeshStandardMaterial;
  private readonly locoInstanced: THREE.InstancedMesh;
  private readonly locoDarkInstanced: THREE.InstancedMesh;
  private readonly locoTrimInstanced: THREE.InstancedMesh;
  private readonly locoGlassInstanced: THREE.InstancedMesh;
  private readonly locoGlowInstanced: THREE.InstancedMesh;
  private readonly locoHeadlightInstanced: THREE.InstancedMesh;
  private readonly locoFanInstanced: THREE.InstancedMesh;
  private readonly cargoWagonInstanced: THREE.InstancedMesh;
  private readonly cargoDarkInstanced: THREE.InstancedMesh;
  private readonly cargoTrimInstanced: THREE.InstancedMesh;
  private readonly artilleryWagonInstanced: THREE.InstancedMesh;
  private readonly artilleryDarkInstanced: THREE.InstancedMesh;
  private readonly artilleryTrimInstanced: THREE.InstancedMesh;
  private readonly artilleryTurretBodyInstanced: THREE.InstancedMesh;
  private readonly artilleryTurretDarkInstanced: THREE.InstancedMesh;
  private readonly artilleryTurretTrimInstanced: THREE.InstancedMesh;
  private readonly fluidWagonInstanced: THREE.InstancedMesh;
  private readonly fluidTankInstanced: THREE.InstancedMesh;
  private readonly fluidTrimInstanced: THREE.InstancedMesh;
  private readonly couplerInstanced: THREE.InstancedMesh;

  // Drivable vehicle multi-layer pools
  private readonly carInstanced: THREE.InstancedMesh;
  private readonly carDarkInstanced: THREE.InstancedMesh;
  private readonly carGlassInstanced: THREE.InstancedMesh;
  private readonly carTrimInstanced: THREE.InstancedMesh;
  private readonly carTurretInstanced: THREE.InstancedMesh;
  private readonly tankHullInstanced: THREE.InstancedMesh;
  private readonly tankHullDarkInstanced: THREE.InstancedMesh;
  private readonly tankTurretInstanced: THREE.InstancedMesh;
  private readonly tankTurretSteelInstanced: THREE.InstancedMesh;
  private readonly spiderBodyInstanced: THREE.InstancedMesh;
  private readonly spiderDarkInstanced: THREE.InstancedMesh;
  private readonly spiderDomeInstanced: THREE.InstancedMesh;
  private readonly spiderLegInstanced: THREE.InstancedMesh;
  private readonly spiderKneeInstanced: THREE.InstancedMesh;
  private readonly spiderFootInstanced: THREE.InstancedMesh;

  // Live hover & curved drag preview ghost pools (3-sleeper + twin rails + deck + ramps + piers)
  private readonly previewTieInstanced: THREE.InstancedMesh;
  private readonly previewSteelInstanced: THREE.InstancedMesh;
  private readonly previewDeckInstanced: THREE.InstancedMesh;
  private readonly previewRampInstanced: THREE.InstancedMesh;
  private readonly previewSupportInstanced: THREE.InstancedMesh;
  private readonly buildArrowInstanced: THREE.InstancedMesh;
  private readonly wagonGuideInstanced: THREE.InstancedMesh;
  private readonly wagonGuideOutlinePositions: Float32Array;
  private readonly wagonGuideOutlineColors: Float32Array;
  private readonly wagonGuideOutlineGeometry: THREE.BufferGeometry;
  private readonly wagonGuideOutlines: THREE.LineSegments;

  // Persistent committed blueprint rail ghost pools (rebuilt only on ghostRevision change)
  private readonly ghostTieInstanced: THREE.InstancedMesh;
  private readonly ghostSteelInstanced: THREE.InstancedMesh;
  private readonly ghostDeckInstanced: THREE.InstancedMesh;
  private readonly ghostRampInstanced: THREE.InstancedMesh;
  private readonly ghostSupportInstanced: THREE.InstancedMesh;

  // Signal block debug line overlay (preallocated Float32Arrays)
  private readonly blockLinePositions: Float32Array;
  private readonly blockLineColors: Float32Array;
  private readonly blockLineGeometry: THREE.BufferGeometry;
  private readonly blockLines: THREE.LineSegments;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'CapytorioRailRendererRoot';
    // Align rail renderer local grid space directly with Capytorio Island world origin (PR #69)
    this.root.position.set(CAPYTORIO_WORLD_ORIGIN_X, 0, CAPYTORIO_WORLD_ORIGIN_Z);
    this.root.userData.ignoreCameraFade = true;

    // --- Shared Materials (calibrated low-glare PBR + procedural micro-bump grain) ---
    const barkBumpTex = getBioBarkBumpTexture();
    const mossBumpTex = getBioMossBumpTexture();
    const metalBumpTex = getWeatheredMetalBumpTexture();

    const woodTieMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b4f35,
        bumpMap: barkBumpTex ?? undefined,
        bumpScale: 0.036,
        roughness: 0.88,
        metalness: 0.05,
        envMapIntensity: 0.35,
      })
    );
    const steelRailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbe4ef,
        bumpMap: metalBumpTex ?? undefined,
        bumpScale: 0.016,
        roughness: 0.34,
        metalness: 0.62,
        envMapIntensity: 0.55,
      })
    );
    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8d959e,
        bumpMap: mossBumpTex ?? undefined,
        bumpScale: 0.032,
        roughness: 0.85,
        metalness: 0.08,
        envMapIntensity: 0.35,
      })
    );
    const stopMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        emissive: 0x78350f,
        emissiveIntensity: 0.25,
        roughness: 0.45,
        metalness: 0.3,
        envMapIntensity: 0.4,
      })
    );
    const signalPostMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        bumpMap: metalBumpTex ?? undefined,
        bumpScale: 0.02,
        roughness: 0.6,
        metalness: 0.45,
        envMapIntensity: 0.35,
      })
    );
    const signalLampMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.9,
        roughness: 0.3,
        metalness: 0.1,
      })
    );
    const darkSteelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x26303d,
        bumpMap: metalBumpTex ?? undefined,
        bumpScale: 0.024,
        roughness: 0.62,
        metalness: 0.52,
        envMapIntensity: 0.38,
      })
    );
    const chromeTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.32,
        metalness: 0.78,
        envMapIntensity: 0.55,
      })
    );
    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a5f,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.18,
        roughness: 0.16,
        metalness: 0.65,
        envMapIntensity: 0.7,
      })
    );
    const headlightMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xfde047,
        emissiveIntensity: 0.95,
        roughness: 0.2,
        metalness: 0.1,
      })
    );
    const locoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        bumpMap: metalBumpTex ?? undefined,
        bumpScale: 0.022,
        roughness: 0.44,
        metalness: 0.42,
        envMapIntensity: 0.45,
      })
    );
    const cargoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa16c3a,
        bumpMap: barkBumpTex ?? undefined,
        bumpScale: 0.03,
        roughness: 0.66,
        metalness: 0.25,
        envMapIntensity: 0.4,
      })
    );
    const fluidTankMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.34,
        metalness: 0.28,
        envMapIntensity: 0.5,
      })
    );
    const carMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.42,
        metalness: 0.42,
        envMapIntensity: 0.48,
      })
    );
    const tankMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x627052,
        roughness: 0.62,
        metalness: 0.3,
        envMapIntensity: 0.4,
      })
    );
    const tankTurretMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7a8a67,
        roughness: 0.56,
        metalness: 0.32,
        envMapIntensity: 0.44,
      })
    );
    const spiderBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.44,
        metalness: 0.52,
        envMapIntensity: 0.48,
      })
    );
    const spiderDomeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.42,
        roughness: 0.18,
        metalness: 0.45,
        envMapIntensity: 0.65,
      })
    );
    const spiderLegMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.5,
        metalness: 0.62,
        envMapIntensity: 0.45,
      })
    );

    // Crisp translucent preview ghost materials (tinted per-instance via instanceColor)
    const previewTieMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    const previewSteelMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    const previewDeckMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );

    // Persistent committed blueprint rail ghost materials
    const ghostTieMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      })
    );
    const ghostSteelMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    const ghostDeckMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );

    const buildArrowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );

    // Shared 3-sleeper tie, steel bar, deck, ramp, support & build-arrow geometries
    const multiSleeperGeo = this.trackGeo(createMultiSleeperGeometry());
    this.classicTieGeo = multiSleeperGeo;
    this.bioTieGeo = this.trackGeo(buildBioMultiSleeperGeometry());
    const railBarGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.16, 1.0));
    const viaductGeo = this.trackGeo(createClassicViaductDeckGeometry());
    const rampGeo = this.trackGeo(
      buildClassicRailRampGeometry(
        CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE,
        CAPYTORIO_ELEVATED_RAIL_Y
      )
    );
    this.classicRampGeo = rampGeo;
    this.bioRampGeo = this.trackGeo(
      buildBioRailRampGeometry(
        CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE,
        CAPYTORIO_ELEVATED_RAIL_Y
      )
    );
    const supportGeo = this.trackGeo(buildClassicRailSupportGeometry(CAPYTORIO_ELEVATED_RAIL_Y));
    this.classicSupportGeo = supportGeo;
    this.bioSupportGeo = this.trackGeo(buildBioRailSupportGeometry(CAPYTORIO_ELEVATED_RAIL_Y));
    const buildArrowGeo = this.trackGeo(createBuildArrowGeometry());

    // --- Track Infrastructure InstancedMeshes ---
    this.classicTieMat = woodTieMat;
    this.classicRailMat = steelRailMat;
    this.classicConcreteMat = concreteMat;
    this.classicStopMat = stopMat;
    this.classicSignalPostMat = signalPostMat;
    this.tieInstanced = this.createPoolSharedGeo(multiSleeperGeo, woodTieMat, CAP_TIES, false, true);
    this.railBarInstanced = this.createPoolSharedGeo(railBarGeo, steelRailMat, CAP_RAILS, false, true);
    this.viaductInstanced = this.createPoolSharedGeo(viaductGeo, concreteMat, CAP_VIADUCTS, true, true);
    this.rampInstanced = this.createPoolSharedGeo(rampGeo, concreteMat, CAP_RAMPS, true, true);
    this.supportInstanced = this.createPoolSharedGeo(supportGeo, concreteMat, CAP_SUPPORTS, true, true);
    this.classicStopGeos = buildTrainStopGeometries();
    this.bioStopGeos = buildBioTrainStopGeometries();
    this.trackGeo(this.bioStopGeos.beacon);
    this.trackGeo(this.bioStopGeos.frame);
    this.stopInstanced = this.createPool(this.classicStopGeos.beacon, stopMat, CAP_STOPS, true, true);
    this.stopFrameInstanced = this.createPool(this.classicStopGeos.frame, darkSteelMat, CAP_STOPS, true, true);
    this.stopSignGeo = this.trackGeo(new THREE.PlaneGeometry(1.74, 0.62));
    this.stopSignGroup.name = 'CapytorioTrainStopSigns';
    this.root.add(this.stopSignGroup);
    this.classicSignalPostGeo = buildClassicSignalPostGeometry();
    this.bioSignalPostGeo = this.trackGeo(buildBioSignalStemGeometry());
    this.signalPostInstanced = this.createPool(
      this.classicSignalPostGeo,
      signalPostMat,
      CAP_SIGNALS,
      true,
      false
    );
    this.classicSignalLampGeo = buildClassicSignalLampGeometry();
    this.bioSignalLampGeo = this.trackGeo(buildBioSignalCapGeometry());
    this.signalLampInstanced = this.createPool(
      this.classicSignalLampGeo,
      signalLampMat,
      CAP_SIGNALS,
      false,
      false
    );
    this.classicChainSignalPostGeo = buildClassicChainSignalPostGeometry();
    this.bioChainSignalPostGeo = this.trackGeo(buildBioChainSignalStemGeometry());
    this.chainSignalPostInstanced = this.createPool(
      this.classicChainSignalPostGeo,
      signalPostMat,
      CAP_SIGNALS,
      true,
      false
    );
    this.classicChainSignalLampGeo = buildClassicChainSignalLampGeometry();
    this.bioChainSignalLampGeo = this.trackGeo(buildBioChainSignalCapGeometry());
    this.chainSignalLampInstanced = this.createPool(
      this.classicChainSignalLampGeo,
      signalLampMat,
      CAP_SIGNALS,
      false,
      false
    );

    // --- Rolling Stock & Vehicles Multi-Part Classic & Living Bio-World InstancedMeshes ---
    this.classicLocoMat = locoMat;
    this.classicCargoMat = cargoMat;
    this.classicDarkSteelMat = darkSteelMat;
    this.classicTrimMat = chromeTrimMat;
    this.classicGlassMat = glassMat;
    this.classicGlowMat = headlightMat;
    this.classicFluidTankMat = fluidTankMat;
    this.classicCarMat = carMat;
    this.classicTankMat = tankMat;
    this.classicTankTurretMat = tankTurretMat;
    this.classicSpiderBodyMat = spiderBodyMat;
    this.classicSpiderDomeMat = spiderDomeMat;
    this.classicSpiderLegMat = spiderLegMat;

    this.bioTieMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b4423,
        bumpMap: barkBumpTex ?? undefined,
        bumpScale: 0.038,
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    this.bioRailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb47b44,
        bumpMap: metalBumpTex ?? undefined,
        bumpScale: 0.018,
        roughness: 0.42,
        metalness: 0.56,
        envMapIntensity: 0.65,
      })
    );
    this.bioViaductMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7c4a21,
        bumpMap: barkBumpTex ?? undefined,
        bumpScale: 0.036,
        roughness: 0.84,
        metalness: 0.05,
      })
    );
    this.bioSignalStemMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        bumpMap: mossBumpTex ?? undefined,
        bumpScale: 0.024,
        roughness: 0.72,
        metalness: 0.04,
      })
    );
    this.bioLocoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        bumpMap: mossBumpTex ?? undefined,
        bumpScale: 0.026,
        roughness: 0.62,
        metalness: 0.06,
        envMapIntensity: 0.42,
      })
    );
    this.bioCargoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2853e,
        bumpMap: barkBumpTex ?? undefined,
        bumpScale: 0.034,
        roughness: 0.72,
        metalness: 0.05,
        envMapIntensity: 0.36,
      })
    );
    this.bioTimberMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c3a21,
        bumpMap: barkBumpTex ?? undefined,
        bumpScale: 0.038,
        roughness: 0.8,
        metalness: 0.06,
        envMapIntensity: 0.32,
      })
    );
    this.bioGoldTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        roughness: 0.42,
        metalness: 0.28,
        envMapIntensity: 0.5,
      })
    );
    this.bioGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.24,
        transparent: true,
        opacity: 0.62,
        roughness: 0.16,
        metalness: 0.12,
      })
    );
    this.bioGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.25,
        roughness: 0.18,
        metalness: 0.05,
      })
    );
    this.bioAntFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x45261a,
        roughness: 0.56,
        metalness: 0.14,
        envMapIntensity: 0.4,
      })
    );
    this.bioFluidTankMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.84,
        roughness: 0.16,
        metalness: 0.08,
        emissive: 0x111827,
        emissiveIntensity: 0.22,
        envMapIntensity: 0.55,
      })
    );
    this.bioBeetleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9a3412,
        roughness: 0.26,
        metalness: 0.32,
        envMapIntensity: 0.68,
      })
    );
    this.bioTortoiseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4d7c0f,
        roughness: 0.66,
        metalness: 0.08,
        envMapIntensity: 0.42,
      })
    );
    this.bioMossArmorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3f8c3a,
        roughness: 0.72,
        metalness: 0.06,
        envMapIntensity: 0.38,
      })
    );
    this.bioBambooMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x65a30d,
        roughness: 0.64,
        metalness: 0.06,
        envMapIntensity: 0.4,
      })
    );

    this.classicLocoGeos = buildLocomotiveGeometries();
    this.bioLocoGeos = buildBioLocomotiveGeometries();
    this.trackGeo(this.bioLocoGeos.body);
    this.trackGeo(this.bioLocoGeos.dark);
    this.trackGeo(this.bioLocoGeos.trim);
    this.trackGeo(this.bioLocoGeos.glass);
    this.trackGeo(this.bioLocoGeos.glow);
    this.locoInstanced = this.createPool(this.classicLocoGeos.body, locoMat, CAP_LOCOS, true, true);
    this.locoDarkInstanced = this.createPool(this.classicLocoGeos.dark, darkSteelMat, CAP_LOCOS, true, true);
    this.locoTrimInstanced = this.createPool(this.classicLocoGeos.trim, chromeTrimMat, CAP_LOCOS, false, true);
    this.locoGlassInstanced = this.createPool(this.classicLocoGeos.glass, glassMat, CAP_LOCOS, false, false);
    this.locoGlowInstanced = this.createPool(this.classicLocoGeos.glow, headlightMat, CAP_LOCOS, false, false);
    const headlightBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const beamConeGeo = new THREE.ConeGeometry(2.1, 8.8, 12, 1, true);
    beamConeGeo.rotateX(Math.PI * 0.5);
    beamConeGeo.translate(0, 0, -4.4);
    this.locoHeadlightInstanced = this.createPool(beamConeGeo, headlightBeamMat, CAP_LOCOS, false, false);
    const locoFanBladeGeo = new THREE.BoxGeometry(1.48, 0.08, 0.22);
    this.locoFanInstanced = this.createPool(locoFanBladeGeo, chromeTrimMat, CAP_LOCOS * 4, false, false);

    this.classicCargoGeos = buildCargoWagonGeometries();
    this.bioCargoGeos = buildBioCargoWagonGeometries();
    this.trackGeo(this.bioCargoGeos.body);
    this.trackGeo(this.bioCargoGeos.dark);
    this.trackGeo(this.bioCargoGeos.trim);
    this.cargoWagonInstanced = this.createPool(this.classicCargoGeos.body, cargoMat, CAP_WAGONS, true, true);
    this.cargoDarkInstanced = this.createPool(this.classicCargoGeos.dark, darkSteelMat, CAP_WAGONS, true, true);
    this.cargoTrimInstanced = this.createPool(this.classicCargoGeos.trim, chromeTrimMat, CAP_WAGONS, false, true);

    this.classicArtilleryGeos = buildClassicArtilleryWagonGeometries();
    this.bioArtilleryGeos = buildBioArtilleryWagonGeometries();
    this.trackGeo(this.bioArtilleryGeos.body);
    this.trackGeo(this.bioArtilleryGeos.dark);
    this.trackGeo(this.bioArtilleryGeos.trim);
    if (this.bioArtilleryGeos.turretBody) this.trackGeo(this.bioArtilleryGeos.turretBody);
    if (this.bioArtilleryGeos.turretDark) this.trackGeo(this.bioArtilleryGeos.turretDark);
    if (this.bioArtilleryGeos.turretTrim) this.trackGeo(this.bioArtilleryGeos.turretTrim);
    this.artilleryWagonInstanced = this.createPool(this.classicArtilleryGeos.body, this.classicLocoMat, CAP_WAGONS, true, true);
    this.artilleryDarkInstanced = this.createPool(this.classicArtilleryGeos.dark, darkSteelMat, CAP_WAGONS, true, true);
    this.artilleryTrimInstanced = this.createPool(this.classicArtilleryGeos.trim, chromeTrimMat, CAP_WAGONS, false, true);
    this.artilleryTurretBodyInstanced = this.createPool(
      this.classicArtilleryGeos.turretBody ?? this.classicArtilleryGeos.body,
      this.classicLocoMat,
      CAP_WAGONS,
      true,
      true
    );
    this.artilleryTurretDarkInstanced = this.createPool(
      this.classicArtilleryGeos.turretDark ?? this.classicArtilleryGeos.dark,
      darkSteelMat,
      CAP_WAGONS,
      true,
      true
    );
    this.artilleryTurretTrimInstanced = this.createPool(
      this.classicArtilleryGeos.turretTrim ?? this.classicArtilleryGeos.trim,
      chromeTrimMat,
      CAP_WAGONS,
      false,
      true
    );

    this.classicFluidGeos = buildFluidWagonGeometries();
    this.bioFluidGeos = buildBioFluidWagonGeometries();
    this.trackGeo(this.bioFluidGeos.frame);
    this.trackGeo(this.bioFluidGeos.tanks);
    this.trackGeo(this.bioFluidGeos.trim);
    this.fluidWagonInstanced = this.createPool(this.classicFluidGeos.frame, darkSteelMat, CAP_WAGONS, true, true);
    this.fluidTankInstanced = this.createPool(this.classicFluidGeos.tanks, fluidTankMat, CAP_WAGONS, true, true);
    this.fluidTrimInstanced = this.createPool(this.classicFluidGeos.trim, chromeTrimMat, CAP_WAGONS, false, true);
    this.couplerInstanced = this.createPool(
      new THREE.BoxGeometry(0.46, 0.28, 1.0),
      darkSteelMat,
      CAP_WAGONS,
      true,
      true
    );

    // --- Drivable Vehicle Multi-Part Classic & Living Bio-World InstancedMeshes ---
    this.classicCarGeos = buildCarGeometries();
    this.bioCarGeos = buildBioCarGeometries();
    this.trackGeo(this.bioCarGeos.body);
    this.trackGeo(this.bioCarGeos.dark);
    this.trackGeo(this.bioCarGeos.glass);
    this.trackGeo(this.bioCarGeos.trim);
    if (this.bioCarGeos.turret) this.trackGeo(this.bioCarGeos.turret);
    this.carInstanced = this.createPool(this.classicCarGeos.body, carMat, CAP_VEHICLES, true, true);
    this.carDarkInstanced = this.createPool(this.classicCarGeos.dark, darkSteelMat, CAP_VEHICLES, true, true);
    this.carGlassInstanced = this.createPool(this.classicCarGeos.glass, glassMat, CAP_VEHICLES, false, false);
    this.carTrimInstanced = this.createPool(this.classicCarGeos.trim, chromeTrimMat, CAP_VEHICLES, false, true);
    this.carTurretInstanced = this.createPool(
      this.classicCarGeos.turret ?? new THREE.BoxGeometry(0.1, 0.1, 0.1),
      darkSteelMat,
      CAP_VEHICLES,
      true,
      true
    );

    this.classicTankGeos = buildTankGeometries();
    this.bioTankGeos = buildBioTankGeometries();
    this.trackGeo(this.bioTankGeos.hullArmor);
    this.trackGeo(this.bioTankGeos.hullDark);
    this.trackGeo(this.bioTankGeos.turretArmor);
    this.trackGeo(this.bioTankGeos.turretSteel);
    this.tankHullInstanced = this.createPool(this.classicTankGeos.hullArmor, tankMat, CAP_VEHICLES, true, true);
    this.tankHullDarkInstanced = this.createPool(this.classicTankGeos.hullDark, darkSteelMat, CAP_VEHICLES, true, true);
    this.tankTurretInstanced = this.createPool(this.classicTankGeos.turretArmor, tankTurretMat, CAP_VEHICLES, true, true);
    this.tankTurretSteelInstanced = this.createPool(this.classicTankGeos.turretSteel, darkSteelMat, CAP_VEHICLES, true, true);

    this.classicSpiderGeos = buildCapytronGeometries();
    this.bioSpiderGeos = buildBioCapytronGeometries();
    this.trackGeo(this.bioSpiderGeos.bodyArmor);
    this.trackGeo(this.bioSpiderGeos.bodyDark);
    this.trackGeo(this.bioSpiderGeos.cockpitDome);
    this.spiderBodyInstanced = this.createPool(this.classicSpiderGeos.bodyArmor, spiderBodyMat, CAP_VEHICLES, true, true);
    this.spiderDarkInstanced = this.createPool(this.classicSpiderGeos.bodyDark, darkSteelMat, CAP_VEHICLES, true, true);
    this.spiderDomeInstanced = this.createPool(this.classicSpiderGeos.cockpitDome, spiderDomeMat, CAP_VEHICLES, false, false);
    this.spiderLegInstanced = this.createPool(
      new THREE.CylinderGeometry(0.17, 0.13, 1.0, 8),
      spiderLegMat,
      CAP_SPIDER_LEGS,
      true,
      false
    );
    this.spiderKneeInstanced = this.createPool(
      new THREE.SphereGeometry(0.24, 8, 6),
      spiderBodyMat,
      CAP_SPIDER_JOINTS,
      true,
      false
    );
    this.spiderFootInstanced = this.createPool(
      new THREE.CylinderGeometry(0.22, 0.30, 0.16, 8),
      darkSteelMat,
      CAP_SPIDER_JOINTS,
      true,
      false
    );

    // --- Live Hover & Drag Preview Rail Ghost InstancedMeshes (3-sleeper + twin rails) ---
    this.previewTieInstanced = this.createPoolSharedGeo(
      multiSleeperGeo,
      previewTieMat,
      CAP_PREVIEW_TIES,
      false,
      false
    );
    this.previewSteelInstanced = this.createPoolSharedGeo(
      railBarGeo,
      previewSteelMat,
      CAP_PREVIEW_STEELS,
      false,
      false
    );
    this.previewDeckInstanced = this.createPoolSharedGeo(
      viaductGeo,
      previewDeckMat,
      CAP_PREVIEW_DECKS,
      false,
      false
    );
    this.previewRampInstanced = this.createPoolSharedGeo(
      rampGeo,
      previewDeckMat,
      CAP_PREVIEW_RAMPS,
      false,
      false
    );
    this.previewSupportInstanced = this.createPoolSharedGeo(
      supportGeo,
      previewDeckMat,
      CAP_PREVIEW_SUPPORTS,
      false,
      false
    );
    this.buildArrowInstanced = this.createPoolSharedGeo(
      buildArrowGeo,
      buildArrowMat,
      CAP_BUILD_ARROWS,
      false,
      false
    );
    this.buildArrowInstanced.renderOrder = 6;

    // --- Persistent Committed Blueprint Rail Ghost InstancedMeshes ---
    this.ghostTieInstanced = this.createPoolSharedGeo(
      multiSleeperGeo,
      ghostTieMat,
      CAP_GHOST_TIES,
      false,
      false
    );
    this.ghostSteelInstanced = this.createPoolSharedGeo(
      railBarGeo,
      ghostSteelMat,
      CAP_GHOST_STEELS,
      false,
      false
    );
    this.ghostDeckInstanced = this.createPoolSharedGeo(
      viaductGeo,
      ghostDeckMat,
      CAP_GHOST_DECKS,
      false,
      false
    );
    this.ghostRampInstanced = this.createPoolSharedGeo(
      rampGeo,
      ghostDeckMat,
      CAP_GHOST_RAMPS,
      false,
      false
    );
    this.ghostSupportInstanced = this.createPoolSharedGeo(
      supportGeo,
      ghostDeckMat,
      CAP_GHOST_SUPPORTS,
      false,
      false
    );

    // Pre-allocate instanceColor buffers once at construction time (zero lazy alloc in sync())
    _color.setHex(0xffffff);
    this.signalLampInstanced.setColorAt(0, _color);
    this.fluidTankInstanced.setColorAt(0, _color);
    this.previewTieInstanced.setColorAt(0, _color);
    this.previewSteelInstanced.setColorAt(0, _color);
    this.previewDeckInstanced.setColorAt(0, _color);
    this.previewRampInstanced.setColorAt(0, _color);
    this.previewSupportInstanced.setColorAt(0, _color);
    this.buildArrowInstanced.setColorAt(0, _color);

    // --- 7-Tile Rolling-Stock Alignment Placement Guides (up to 5 cars behind hovered stop/signal/wagon) ---
    const wagonGuideGeo = this.trackGeo(
      new THREE.BoxGeometry(2.1 * CAPYTORIO_TILE_SIZE, 0.06, 6.2 * CAPYTORIO_TILE_SIZE)
    );
    const wagonGuideMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    this.wagonGuideInstanced = this.createPoolSharedGeo(wagonGuideGeo, wagonGuideMat, 5, false, false);
    this.wagonGuideInstanced.setColorAt(0, _color);

    // 5 cars * 4 rectangle edges * 2 vertices * 3 floats = 120 floats
    this.wagonGuideOutlinePositions = new Float32Array(5 * 4 * 6);
    this.wagonGuideOutlineColors = new Float32Array(5 * 4 * 6);
    this.wagonGuideOutlineGeometry = this.trackGeo(new THREE.BufferGeometry());
    this.wagonGuideOutlineGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.wagonGuideOutlinePositions, 3)
    );
    this.wagonGuideOutlineGeometry.setAttribute(
      'color',
      new THREE.BufferAttribute(this.wagonGuideOutlineColors, 3)
    );
    this.wagonGuideOutlineGeometry.setDrawRange(0, 0);
    const wagonOutlineMat = this.trackMat(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.wagonGuideOutlines = new THREE.LineSegments(
      this.wagonGuideOutlineGeometry,
      wagonOutlineMat
    );
    this.wagonGuideOutlines.frustumCulled = false;
    this.wagonGuideOutlines.visible = false;

    // --- Signal Block Debug Line Overlay (Zero-Alloc Float32Array buffers) ---
    this.blockLinePositions = new Float32Array(MAX_BLOCK_LINE_SEGMENTS * 6);
    this.blockLineColors = new Float32Array(MAX_BLOCK_LINE_SEGMENTS * 6);
    this.blockLineGeometry = this.trackGeo(new THREE.BufferGeometry());
    this.blockLineGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.blockLinePositions, 3)
    );
    this.blockLineGeometry.setAttribute(
      'color',
      new THREE.BufferAttribute(this.blockLineColors, 3)
    );
    this.blockLineGeometry.setDrawRange(0, 0);
    const blockLineMat = this.trackMat(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.blockLines = new THREE.LineSegments(this.blockLineGeometry, blockLineMat);
    this.blockLines.frustumCulled = false;
    this.blockLines.visible = false;
    this.root.add(this.blockLines);
    this.root.add(this.wagonGuideOutlines);
  }

  public getVisualTheme(): CapytorioVisualTheme {
    return this.visualTheme;
  }

  /**
   * Swaps pre-allocated Classic Diesel/Boxcar/Tanker vs Bio Giant Caterpillar / Sled-Dog Express
   * and Translucent Honeypot-Ant Fluid Wagon pools in O(1) with zero per-frame allocations.
   */
  public setVisualTheme(theme: CapytorioVisualTheme): void {
    const clean: CapytorioVisualTheme = theme === 'bio' ? 'bio' : 'classic';
    if (clean === this.visualTheme) return;
    this.visualTheme = clean;
    this.lastStaticTopologyRevision = -1;
    const isBio = clean === 'bio';

    // Track infrastructure (rail, rail_ramp, rail_support, train_stop, rail_signal, rail_chain_signal)
    this.tieInstanced.geometry = isBio ? this.bioTieGeo : this.classicTieGeo;
    this.tieInstanced.material = isBio ? this.bioTieMat : this.classicTieMat;
    this.railBarInstanced.material = isBio ? this.bioRailMat : this.classicRailMat;
    this.viaductInstanced.material = isBio ? this.bioViaductMat : this.classicConcreteMat;
    this.rampInstanced.geometry = isBio ? this.bioRampGeo : this.classicRampGeo;
    this.rampInstanced.material = isBio ? this.bioViaductMat : this.classicConcreteMat;
    this.supportInstanced.geometry = isBio ? this.bioSupportGeo : this.classicSupportGeo;
    this.supportInstanced.material = isBio ? this.bioTimberMat : this.classicConcreteMat;

    const stopGeos = isBio ? this.bioStopGeos : this.classicStopGeos;
    this.stopInstanced.geometry = stopGeos.beacon;
    this.stopInstanced.material = isBio ? this.bioGlowMat : this.classicStopMat;
    this.stopFrameInstanced.geometry = stopGeos.frame;
    this.stopFrameInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;

    this.signalPostInstanced.geometry = isBio ? this.bioSignalPostGeo : this.classicSignalPostGeo;
    this.signalPostInstanced.material = isBio ? this.bioSignalStemMat : this.classicSignalPostMat;
    this.signalLampInstanced.geometry = isBio ? this.bioSignalLampGeo : this.classicSignalLampGeo;
    this.chainSignalPostInstanced.geometry = isBio
      ? this.bioChainSignalPostGeo
      : this.classicChainSignalPostGeo;
    this.chainSignalPostInstanced.material = isBio
      ? this.bioSignalStemMat
      : this.classicSignalPostMat;
    this.chainSignalLampInstanced.geometry = isBio
      ? this.bioChainSignalLampGeo
      : this.classicChainSignalLampGeo;

    // Rolling stock (locomotive, cargo_wagon, artillery_wagon, fluid_wagon)
    const locoGeos = isBio ? this.bioLocoGeos : this.classicLocoGeos;
    this.locoInstanced.geometry = locoGeos.body;
    this.locoInstanced.material = isBio ? this.bioLocoMat : this.classicLocoMat;
    this.locoDarkInstanced.geometry = locoGeos.dark;
    this.locoDarkInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;
    this.locoTrimInstanced.geometry = locoGeos.trim;
    this.locoTrimInstanced.material = isBio ? this.bioGoldTrimMat : this.classicTrimMat;
    this.locoGlassInstanced.geometry = locoGeos.glass;
    this.locoGlassInstanced.material = isBio ? this.bioGlassMat : this.classicGlassMat;
    this.locoGlowInstanced.geometry = locoGeos.glow;
    this.locoGlowInstanced.material = isBio ? this.bioGlowMat : this.classicGlowMat;

    const cargoGeos = isBio ? this.bioCargoGeos : this.classicCargoGeos;
    this.cargoWagonInstanced.geometry = cargoGeos.body;
    this.cargoWagonInstanced.material = isBio ? this.bioCargoMat : this.classicCargoMat;
    this.cargoDarkInstanced.geometry = cargoGeos.dark;
    this.cargoDarkInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;
    this.cargoTrimInstanced.geometry = cargoGeos.trim;
    this.cargoTrimInstanced.material = isBio ? this.bioGoldTrimMat : this.classicTrimMat;

    const artGeos = isBio ? this.bioArtilleryGeos : this.classicArtilleryGeos;
    this.artilleryWagonInstanced.geometry = artGeos.body;
    this.artilleryWagonInstanced.material = isBio ? this.bioBambooMat : this.classicLocoMat;
    this.artilleryDarkInstanced.geometry = artGeos.dark;
    this.artilleryDarkInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;
    this.artilleryTrimInstanced.geometry = artGeos.trim;
    this.artilleryTrimInstanced.material = isBio ? this.bioGoldTrimMat : this.classicTrimMat;
    if (artGeos.turretBody) this.artilleryTurretBodyInstanced.geometry = artGeos.turretBody;
    this.artilleryTurretBodyInstanced.material = isBio ? this.bioBambooMat : this.classicLocoMat;
    if (artGeos.turretDark) this.artilleryTurretDarkInstanced.geometry = artGeos.turretDark;
    this.artilleryTurretDarkInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;
    if (artGeos.turretTrim) this.artilleryTurretTrimInstanced.geometry = artGeos.turretTrim;
    this.artilleryTurretTrimInstanced.material = isBio ? this.bioGoldTrimMat : this.classicTrimMat;

    const fluidGeos = isBio ? this.bioFluidGeos : this.classicFluidGeos;
    this.fluidWagonInstanced.geometry = fluidGeos.frame;
    this.fluidWagonInstanced.material = isBio ? this.bioAntFrameMat : this.classicDarkSteelMat;
    this.fluidTankInstanced.geometry = fluidGeos.tanks;
    this.fluidTankInstanced.material = isBio ? this.bioFluidTankMat : this.classicFluidTankMat;
    this.fluidTrimInstanced.geometry = fluidGeos.trim;
    this.fluidTrimInstanced.material = isBio ? this.bioGoldTrimMat : this.classicTrimMat;

    // Drivable vehicles (Beetle Buggy car, Armored Tortoise tank, Bamboo Leaf-Strider capytron)
    const carGeos = isBio ? this.bioCarGeos : this.classicCarGeos;
    this.carInstanced.geometry = carGeos.body;
    this.carInstanced.material = isBio ? this.bioBeetleMat : this.classicCarMat;
    this.carDarkInstanced.geometry = carGeos.dark;
    this.carDarkInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;
    this.carGlassInstanced.geometry = carGeos.glass;
    this.carGlassInstanced.material = isBio ? this.bioGlassMat : this.classicGlassMat;
    this.carTrimInstanced.geometry = carGeos.trim;
    this.carTrimInstanced.material = isBio ? this.bioGoldTrimMat : this.classicTrimMat;
    if (carGeos.turret) this.carTurretInstanced.geometry = carGeos.turret;
    this.carTurretInstanced.material = isBio ? this.bioBambooMat : this.classicDarkSteelMat;

    const tankGeos = isBio ? this.bioTankGeos : this.classicTankGeos;
    this.tankHullInstanced.geometry = tankGeos.hullArmor;
    this.tankHullInstanced.material = isBio ? this.bioTortoiseMat : this.classicTankMat;
    this.tankHullDarkInstanced.geometry = tankGeos.hullDark;
    this.tankHullDarkInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;
    this.tankTurretInstanced.geometry = tankGeos.turretArmor;
    this.tankTurretInstanced.material = isBio ? this.bioMossArmorMat : this.classicTankTurretMat;
    this.tankTurretSteelInstanced.geometry = tankGeos.turretSteel;
    this.tankTurretSteelInstanced.material = isBio ? this.bioBambooMat : this.classicDarkSteelMat;

    const spiderGeos = isBio ? this.bioSpiderGeos : this.classicSpiderGeos;
    this.spiderBodyInstanced.geometry = spiderGeos.bodyArmor;
    this.spiderBodyInstanced.material = isBio ? this.bioMossArmorMat : this.classicSpiderBodyMat;
    this.spiderDarkInstanced.geometry = spiderGeos.bodyDark;
    this.spiderDarkInstanced.material = isBio ? this.bioTimberMat : this.classicDarkSteelMat;
    this.spiderDomeInstanced.geometry = spiderGeos.cockpitDome;
    this.spiderDomeInstanced.material = isBio ? this.bioGlassMat : this.classicSpiderDomeMat;
    this.spiderLegInstanced.material = isBio ? this.bioBambooMat : this.classicSpiderLegMat;
    this.spiderKneeInstanced.material = isBio ? this.bioTimberMat : this.classicSpiderBodyMat;
    this.spiderFootInstanced.material = isBio ? this.bioMossArmorMat : this.classicDarkSteelMat;
  }

  public sync(
    railNetwork: CapytorioRailNetworkHandle | null,
    vehicleSystem: CapytorioVehicleSystemHandle | null,
    plannerPreview: CapytorioRailPlannerPreview | null,
    camX: number,
    camZ: number,
    _dt: number,
    _timeSec: number,
    visible: boolean,
    altitudeRadius: number,
    showSignalBlocks: boolean,
    hoverGhost: CapytorioRailHoverGhost | null = null,
    embarkedTrainId: number | null = null,
    showRailsAtAltitude?: boolean
  ): void {
    if (this.disposed) return;
    _dt = Number.isFinite(_dt) && _dt > 0 ? _dt : 0;
    _timeSec = Number.isFinite(_timeSec) ? _timeSec : 0;

    const allowRails = showRailsAtAltitude ?? altitudeRadius <= ORBITAL_HIDE_ALTITUDE;
    if (!visible || !allowRails) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    this.syncRailNetwork(railNetwork, showSignalBlocks, _timeSec);
    this.syncPersistentGhosts(railNetwork);
    this.syncVehicles(vehicleSystem);
    this.syncPlannerPreview(plannerPreview, hoverGhost, _timeSec, railNetwork, embarkedTrainId);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.ownedGeometries.length; i++) {
      this.ownedGeometries[i].dispose();
    }
    for (let i = 0; i < this.ownedMaterials.length; i++) {
      this.ownedMaterials[i].dispose();
    }
    for (const entry of this.stopSignEntries.values()) {
      entry.mat.dispose();
    }
    this.stopSignEntries.clear();
    this.stopSignGroup.clear();

    // Match Capytorio3DRenderer.dispose() contract: avoid double-disposing InstancedMeshes
    // when attached under Capytorio3DRendererRoot (which traverses and disposes them first).
    const attachedTo3DRoot =
      this.root.parent !== null && this.root.parent.name === 'Capytorio3DRendererRoot';
    if (!attachedTo3DRoot) {
      for (let i = 0; i < this.ownedInstancedMeshes.length; i++) {
        this.ownedInstancedMeshes[i].dispose();
      }
    }

    this.root.clear();
  }

  // =========================================================================
  // Internal Pool Builders & Sync Routines (Zero-Allocation)
  // =========================================================================

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  private createPool(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    castShadow: boolean,
    receiveShadow: boolean
  ): THREE.InstancedMesh {
    this.trackGeo(geometry);
    return this.createPoolSharedGeo(geometry, material, capacity, castShadow, receiveShadow);
  }

  private createPoolSharedGeo(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    castShadow: boolean,
    receiveShadow: boolean
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.ownedInstancedMeshes.push(mesh);
    this.root.add(mesh);
    return mesh;
  }

  private syncRailNetwork(
    railNetwork: CapytorioRailNetworkHandle | null,
    showSignalBlocks: boolean,
    timeSec = 0
  ): void {
    const topoRev = railNetwork?.topologyRevision ?? -1;
    const staticDirty =
      railNetwork !== this.lastStaticRailNetworkRef ||
      topoRev === -1 ||
      topoRev !== this.lastStaticTopologyRevision ||
      showSignalBlocks !== this.lastStaticShowSignalBlocks;

    if (staticDirty) {
      this.lastStaticRailNetworkRef = railNetwork;
      this.lastStaticTopologyRevision = topoRev;
      this.lastStaticShowSignalBlocks = showSignalBlocks;

      let tieCount = 0;
      let railBarCount = 0;
      let viaductCount = 0;
      let rampCount = 0;
      let supportCount = 0;
      let stopCount = 0;
      let blockLineCount = 0;

      if (railNetwork) {
        // 1. Rail segments (ground & elevated, straight + Factorio 2.1 radius-13 multi-slice curves)
        const segments = railNetwork.getAllSegments();
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          const tpl = getRailPieceTemplate(seg.dir16, seg.curveEndDir16);
          const y = seg.elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y;
          const slices = tpl.slices;
          const isCurve = slices.length > 1;

          for (let si = 0; si < slices.length; si++) {
            const sl = slices[si];
            const len = sl.lenTiles * CAPYTORIO_TILE_SIZE;
            if (len < 0.01) continue;

            const yaw = sl.yaw;
            const midX = (seg.gx + sl.midRx) * CAPYTORIO_TILE_SIZE;
            const midZ = (seg.gz + sl.midRz) * CAPYTORIO_TILE_SIZE;

            // Parallel steel rails (left & right gauge offset = 0.85 m, slight overlap closes curve miters)
            const rightX = Math.cos(yaw) * 0.85;
            const rightZ = -Math.sin(yaw) * 0.85;
            const railLen = isCurve ? len + 0.24 : len + 0.06;

            if (railBarCount + 2 <= CAP_RAILS) {
              _dummy.position.set(midX - rightX, y + 0.08, midZ - rightZ);
              _dummy.rotation.set(0, yaw, 0);
              _dummy.scale.set(1, 1, railLen);
              _dummy.updateMatrix();
              this.railBarInstanced.setMatrixAt(railBarCount++, _dummy.matrix);

              _dummy.position.set(midX + rightX, y + 0.08, midZ + rightZ);
              _dummy.updateMatrix();
              this.railBarInstanced.setMatrixAt(railBarCount++, _dummy.matrix);
            }

            // Radial 3-sleeper tie clusters spaced smoothly along straight and curved arcs
            if (tieCount < CAP_TIES) {
              const tieScaleZ = isCurve
                ? Math.max(0.68, len / 2.65)
                : Math.max(0.9, len / 2.5);
              _dummy.position.set(midX, y, midZ);
              _dummy.rotation.set(0, yaw, 0);
              _dummy.scale.set(1.35, 1, tieScaleZ);
              _dummy.updateMatrix();
              this.tieInstanced.setMatrixAt(tieCount++, _dummy.matrix);
            }

            // Continuous curved concrete viaduct deck beneath elevated segments
            if (seg.elevated && viaductCount < CAP_VIADUCTS) {
              _dummy.position.set(midX, y - 0.34, midZ);
              _dummy.rotation.set(0, yaw, 0);
              _dummy.scale.set(1, 1, isCurve ? len + 0.72 : len + 0.6);
              _dummy.updateMatrix();
              this.viaductInstanced.setMatrixAt(viaductCount++, _dummy.matrix);
            }
          }

          // Signal block color debug overlay line (follows exact curved polyline)
          if (showSignalBlocks) {
            const poly = tpl.polyRel;
            const segCountPoly = tpl.samplePointCount - 1;
            const bid = Number.isFinite(seg.blockId) ? Math.trunc(seg.blockId!) : 0;
            const colorLen = BLOCK_DEBUG_COLORS.length;
            _color.setHex(BLOCK_DEBUG_COLORS[((bid % colorLen) + colorLen) % colorLen]);
            for (let pi = 0; pi < segCountPoly && blockLineCount < MAX_BLOCK_LINE_SEGMENTS; pi++) {
              const ax = poly[pi * 2];
              const az = poly[pi * 2 + 1];
              const bx = poly[(pi + 1) * 2];
              const bz = poly[(pi + 1) * 2 + 1];
              const base = blockLineCount * 6;
              this.blockLinePositions[base] = (seg.gx + ax) * CAPYTORIO_TILE_SIZE;
              this.blockLinePositions[base + 1] = y + 0.45;
              this.blockLinePositions[base + 2] = (seg.gz + az) * CAPYTORIO_TILE_SIZE;
              this.blockLinePositions[base + 3] = (seg.gx + bx) * CAPYTORIO_TILE_SIZE;
              this.blockLinePositions[base + 4] = y + 0.45;
              this.blockLinePositions[base + 5] = (seg.gz + bz) * CAPYTORIO_TILE_SIZE;

              this.blockLineColors[base] = _color.r;
              this.blockLineColors[base + 1] = _color.g;
              this.blockLineColors[base + 2] = _color.b;
              this.blockLineColors[base + 3] = _color.r;
              this.blockLineColors[base + 4] = _color.g;
              this.blockLineColors[base + 5] = _color.b;
              blockLineCount++;
            }
          }
        }

        // 2. 4x16 Rail Ramps
        const ramps = railNetwork.getAllRamps();
        const rampLenMeters = CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE;
        const rampSlopePitch = Math.atan2(CAPYTORIO_ELEVATED_RAIL_Y, rampLenMeters);
        for (let i = 0; i < ramps.length && rampCount < CAP_RAMPS; i++) {
          const ramp = ramps[i];
          const d = normalizeDir16(ramp.dir16);
          const ux = d === 4 ? 1 : d === 12 ? -1 : 0;
          const uz = d === 8 ? 1 : d === 0 ? -1 : 0;
          const topGx = ramp.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
          const topGz = ramp.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
          const x0 = ramp.gx * CAPYTORIO_TILE_SIZE;
          const z0 = ramp.gz * CAPYTORIO_TILE_SIZE;
          const x1 = topGx * CAPYTORIO_TILE_SIZE;
          const z1 = topGz * CAPYTORIO_TILE_SIZE;
          const yaw = Math.atan2(-(x1 - x0), -(z1 - z0));

          _dummy.position.set((x0 + x1) * 0.5, CAPYTORIO_ELEVATED_RAIL_Y * 0.5, (z0 + z1) * 0.5);
          _dummy.rotation.set(rampSlopePitch, yaw, 0, 'YXZ');
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.rampInstanced.setMatrixAt(rampCount++, _dummy.matrix);
        }

        // 3. 3x3 Rail Supports
        const supports = railNetwork.getAllSupports();
        for (let i = 0; i < supports.length && supportCount < CAP_SUPPORTS; i++) {
          const sup = supports[i];
          const lx = sup.gx * CAPYTORIO_TILE_SIZE;
          const lz = sup.gz * CAPYTORIO_TILE_SIZE;
          _dummy.position.set(lx, CAPYTORIO_ELEVATED_RAIL_Y * 0.5 - 0.25, lz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.supportInstanced.setMatrixAt(supportCount++, _dummy.matrix);
        }

        // 4. Train Stops + Dynamic Canvas Station Nameplates
        const stops = railNetwork.getAllTrainStops();
        const isBioStop = this.visualTheme === 'bio';
        const signLocalX = isBioStop ? 0.12 : 0.18;
        const signLocalY = isBioStop ? 4.12 : 4.78;
        const signHalfZ = isBioStop ? 0.175 : 0.165;
        this.stopSignSeenKeysScratch.clear();

        for (let i = 0; i < stops.length && stopCount < CAP_STOPS; i++) {
          const st = stops[i];
          const lx = st.gx * CAPYTORIO_TILE_SIZE;
          const lz = st.gz * CAPYTORIO_TILE_SIZE;
          const yaw = -st.dir16 * (Math.PI / 8);
          _dummy.position.set(lx, 0, lz);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.stopInstanced.setMatrixAt(stopCount, _dummy.matrix);
          this.stopFrameInstanced.setMatrixAt(stopCount, _dummy.matrix);
          stopCount++;

          const key = st.id;
          this.stopSignSeenKeysScratch.add(key);
          const rawName = st.name || '';
          const rawColorHex = st.colorHex;
          let entry = this.stopSignEntries.get(key);
          if (!entry) {
            const mat = new THREE.MeshBasicMaterial({
              color: 0xffffff,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            });
            const front = new THREE.Mesh(this.stopSignGeo, mat);
            const back = new THREE.Mesh(this.stopSignGeo, mat);
            front.name = `TrainStopSignFront_${st.id}`;
            back.name = `TrainStopSignBack_${st.id}`;
            this.stopSignGroup.add(front, back);
            entry = {
              front,
              back,
              mat,
              rawName: '\0',
              rawColorHex: undefined,
              isBio: !isBioStop,
            };
            this.stopSignEntries.set(key, entry);
          }
          if (
            entry.rawName !== rawName ||
            entry.rawColorHex !== rawColorHex ||
            entry.isBio !== isBioStop
          ) {
            entry.rawName = rawName;
            entry.rawColorHex = rawColorHex;
            entry.isBio = isBioStop;
            const accentHex =
              typeof rawColorHex === 'number' && Number.isFinite(rawColorHex)
                ? `#${(rawColorHex & 0xffffff).toString(16).padStart(6, '0')}`
                : isBioStop
                  ? '#f59e0b'
                  : '#38bdf8';
            const stationName = (rawName || `Stop ${st.id}`).trim();
            const tex = getCachedSignboardTexture(stationName, {
              bgHex: isBioStop ? '#3f2412' : '#0f172a',
              borderHex: isBioStop ? '#b45309' : '#f59e0b',
              textHex: isBioStop ? '#fef3c7' : '#f8fafc',
              accentHex,
            });
            entry.mat.map = tex;
            entry.mat.needsUpdate = true;
            entry.front.userData.signLabel = stationName;
            entry.back.userData.signLabel = stationName;
          }
          const cosY = Math.cos(yaw);
          const sinY = Math.sin(yaw);
          entry.front.position.set(
            lx + signLocalX * cosY + signHalfZ * sinY,
            signLocalY,
            lz - signLocalX * sinY + signHalfZ * cosY
          );
          entry.front.rotation.set(0, yaw, 0);
          entry.back.position.set(
            lx + signLocalX * cosY - signHalfZ * sinY,
            signLocalY,
            lz - signLocalX * sinY - signHalfZ * cosY
          );
          entry.back.rotation.set(0, yaw + Math.PI, 0);
        }

        // Remove signboards for demolished stops
        for (const [key, entry] of this.stopSignEntries) {
          if (!this.stopSignSeenKeysScratch.has(key)) {
            this.stopSignGroup.remove(entry.front, entry.back);
            entry.mat.dispose();
            this.stopSignEntries.delete(key);
          }
        }
      } else {
        for (const entry of this.stopSignEntries.values()) {
          this.stopSignGroup.remove(entry.front, entry.back);
          entry.mat.dispose();
        }
        this.stopSignEntries.clear();
      }

      this.commitInstancedCount(this.tieInstanced, tieCount);
      this.commitInstancedCount(this.railBarInstanced, railBarCount);
      this.commitInstancedCount(this.viaductInstanced, viaductCount);
      this.commitInstancedCount(this.rampInstanced, rampCount);
      this.commitInstancedCount(this.supportInstanced, supportCount);
      this.commitInstancedCount(this.stopInstanced, stopCount);
      this.commitInstancedCount(this.stopFrameInstanced, stopCount);

      if (showSignalBlocks && blockLineCount > 0) {
        this.blockLineGeometry.setDrawRange(0, blockLineCount * 2);
        const posAttr = this.blockLineGeometry.getAttribute('position') as THREE.BufferAttribute;
        const colAttr = this.blockLineGeometry.getAttribute('color') as THREE.BufferAttribute;
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        this.blockLines.visible = true;
      } else {
        this.blockLineGeometry.setDrawRange(0, 0);
        this.blockLines.visible = false;
      }
    } else if (railNetwork && this.stopSignEntries.size > 0) {
      // Zero-allocation live rename / recolor check on stationary frames (setTrainStopConfig does not bump topologyRevision)
      const isBioStop = this.visualTheme === 'bio';
      const stops = railNetwork.getAllTrainStops();
      for (let i = 0; i < stops.length; i++) {
        const st = stops[i];
        const entry = this.stopSignEntries.get(st.id);
        if (!entry) continue;
        const rawName = st.name || '';
        const rawColorHex = st.colorHex;
        if (
          entry.rawName !== rawName ||
          entry.rawColorHex !== rawColorHex ||
          entry.isBio !== isBioStop
        ) {
          entry.rawName = rawName;
          entry.rawColorHex = rawColorHex;
          entry.isBio = isBioStop;
          const accentHex =
            typeof rawColorHex === 'number' && Number.isFinite(rawColorHex)
              ? `#${(rawColorHex & 0xffffff).toString(16).padStart(6, '0')}`
              : isBioStop
                ? '#f59e0b'
                : '#38bdf8';
          const stationName = (rawName || `Stop ${st.id}`).trim();
          const tex = getCachedSignboardTexture(stationName, {
            bgHex: isBioStop ? '#3f2412' : '#0f172a',
            borderHex: isBioStop ? '#b45309' : '#f59e0b',
            textHex: isBioStop ? '#fef3c7' : '#f8fafc',
            accentHex,
          });
          entry.mat.map = tex;
          entry.mat.needsUpdate = true;
          entry.front.userData.signLabel = stationName;
          entry.back.userData.signLabel = stationName;
        }
      }
    }

    let signalCount = 0;
    let chainSignalCount = 0;
    let locoCount = 0;
    let cargoCount = 0;
    let artilleryCount = 0;
    let fluidCount = 0;
    let couplerCount = 0;

    if (railNetwork) {
      // 5. Rail Signals & Chain Signals (distinct geometries for regular vs chain signals)
      const signals = railNetwork.getAllSignals();
      for (let i = 0; i < signals.length; i++) {
        const sig = signals[i];
        const lx = sig.gx * CAPYTORIO_TILE_SIZE;
        const lz = sig.gz * CAPYTORIO_TILE_SIZE;

        const baseY = sig.elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y;
        const yaw = dir16ToYaw(sig.dir16);

        if (sig.isChain) {
          if (chainSignalCount >= CAP_SIGNALS) continue;
          _dummy.position.set(lx, baseY + 0.75, lz);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.chainSignalPostInstanced.setMatrixAt(chainSignalCount, _dummy.matrix);

          _dummy.position.set(lx, baseY + 1.65, lz);
          _dummy.updateMatrix();
          this.chainSignalLampInstanced.setMatrixAt(chainSignalCount, _dummy.matrix);
          _color.setHex(signalColorHex(sig.color));
          this.chainSignalLampInstanced.setColorAt(chainSignalCount, _color);
          chainSignalCount++;
        } else {
          if (signalCount >= CAP_SIGNALS) continue;
          _dummy.position.set(lx, baseY + 0.75, lz);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.signalPostInstanced.setMatrixAt(signalCount, _dummy.matrix);

          _dummy.position.set(lx, baseY + 1.65, lz);
          _dummy.updateMatrix();
          this.signalLampInstanced.setMatrixAt(signalCount, _dummy.matrix);
          _color.setHex(signalColorHex(sig.color));
          this.signalLampInstanced.setColorAt(signalCount, _color);
          signalCount++;
        }
      }

      let locoHeadlightCount = 0;
      let locoFanCount = 0;
      const isBioTheme = this.visualTheme === 'bio';
      // 6. Articulated Rolling Stock (always draw across full factory, detailed multi-layer models)
      const trains = railNetwork.getAllTrains();
      for (let t = 0; t < trains.length; t++) {
        const train = trains[t];
        const trainSpeedAbs = Math.abs(train.speedMps);
        const cars = train.cars;
        for (let c = 0; c < cars.length; c++) {
          const car = cars[c];
          const lx = car.lx;
          const lz = car.lz;
          const basePitch = car.pitch ?? 0;
          const renderYaw = car.reversed ? car.yaw + Math.PI : car.yaw;
          const renderPitch = car.reversed ? -basePitch : basePitch;

          if (car.kind === 'locomotive' && locoCount < CAP_LOCOS) {
            _dummy.position.set(lx, car.ly, lz);
            _dummy.rotation.set(renderPitch, renderYaw, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.locoInstanced.setMatrixAt(locoCount, _dummy.matrix);
            this.locoDarkInstanced.setMatrixAt(locoCount, _dummy.matrix);
            this.locoTrimInstanced.setMatrixAt(locoCount, _dummy.matrix);
            this.locoGlassInstanced.setMatrixAt(locoCount, _dummy.matrix);
            this.locoGlowInstanced.setMatrixAt(locoCount, _dummy.matrix);
            locoCount++;

            // Forward headlight beam cone when locomotive is running
            if (trainSpeedAbs > 0.15 && locoHeadlightCount < CAP_LOCOS) {
              const fwdX = -Math.sin(renderYaw);
              const fwdZ = -Math.cos(renderYaw);
              _dummy.position.set(lx + fwdX * 6.55, car.ly + 1.85, lz + fwdZ * 6.55);
              _dummy.rotation.set(renderPitch - 0.14, renderYaw, 0, 'YXZ');
              _dummy.scale.set(1, 1, 1);
              _dummy.updateMatrix();
              this.locoHeadlightInstanced.setMatrixAt(locoHeadlightCount++, _dummy.matrix);
            }
            // Twin spinning roof cooling fan blades on Classic diesel locomotives
            if (!isBioTheme && locoFanCount + 4 <= CAP_LOCOS * 4) {
              const fwdX = -Math.sin(renderYaw);
              const fwdZ = -Math.cos(renderYaw);
              const fanRate = 3.5 + trainSpeedAbs * 0.45;
              const fanSpin = timeSec * fanRate + t * 1.17 + c * 0.7;
              for (let fi = 0; fi < LOCO_FAN_FWD_OFFSETS.length; fi++) {
                const fzOff = LOCO_FAN_FWD_OFFSETS[fi];
                const fx = lx + fwdX * fzOff;
                const fz = lz + fwdZ * fzOff;
                for (let b = 0; b < 2; b++) {
                  _dummy.position.set(fx, car.ly + 2.74, fz);
                  _dummy.rotation.set(renderPitch, renderYaw + fanSpin + b * (Math.PI * 0.5), 0, 'YXZ');
                  _dummy.scale.set(1, 1, 1);
                  _dummy.updateMatrix();
                  this.locoFanInstanced.setMatrixAt(locoFanCount++, _dummy.matrix);
                }
              }
            }
          } else if (car.kind === 'cargo_wagon' && cargoCount < CAP_WAGONS) {
            _dummy.position.set(lx, car.ly, lz);
            _dummy.rotation.set(renderPitch, renderYaw, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.cargoWagonInstanced.setMatrixAt(cargoCount, _dummy.matrix);
            this.cargoDarkInstanced.setMatrixAt(cargoCount, _dummy.matrix);
            this.cargoTrimInstanced.setMatrixAt(cargoCount, _dummy.matrix);
            cargoCount++;
          } else if (car.kind === 'artillery_wagon' && artilleryCount < CAP_WAGONS) {
            _dummy.position.set(lx, car.ly, lz);
            _dummy.rotation.set(renderPitch, renderYaw, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.artilleryWagonInstanced.setMatrixAt(artilleryCount, _dummy.matrix);
            this.artilleryDarkInstanced.setMatrixAt(artilleryCount, _dummy.matrix);
            this.artilleryTrimInstanced.setMatrixAt(artilleryCount, _dummy.matrix);

            // Independently slewing artillery turret (scans smoothly when parked, locks forward when traveling)
            const fwdX = -Math.sin(renderYaw);
            const fwdZ = -Math.cos(renderYaw);
            const pivotY = isBioTheme ? 1.15 : 1.42;
            const scanOffset =
              trainSpeedAbs < 0.25 ? Math.sin(timeSec * 0.45 + t * 1.3 + c * 2.1) * 0.42 : 0;
            _dummy.position.set(lx - fwdX * 0.25, car.ly + pivotY, lz - fwdZ * 0.25);
            _dummy.rotation.set(renderPitch, renderYaw + scanOffset, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.artilleryTurretBodyInstanced.setMatrixAt(artilleryCount, _dummy.matrix);
            this.artilleryTurretDarkInstanced.setMatrixAt(artilleryCount, _dummy.matrix);
            this.artilleryTurretTrimInstanced.setMatrixAt(artilleryCount, _dummy.matrix);
            artilleryCount++;
          } else if (car.kind === 'fluid_wagon' && fluidCount < CAP_WAGONS) {
            _dummy.position.set(lx, car.ly, lz);
            _dummy.rotation.set(renderPitch, renderYaw, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.fluidWagonInstanced.setMatrixAt(fluidCount, _dummy.matrix);
            this.fluidTankInstanced.setMatrixAt(fluidCount, _dummy.matrix);
            this.fluidTrimInstanced.setMatrixAt(fluidCount, _dummy.matrix);
            const fluidHex =
              car.fluidId && CAPYTORIO_FLUID_SPECS[car.fluidId]
                ? CAPYTORIO_FLUID_SPECS[car.fluidId].colorHex
                : 0xcbd5e1;
            _color.setHex(fluidHex);
            this.fluidTankInstanced.setColorAt(fluidCount, _color);
            fluidCount++;
          }

          // Visible dark-steel coupler drawbar linking adjacent cars in multi-car consists
          if (c > 0 && couplerCount < CAP_WAGONS) {
            const prevCar = cars[c - 1];
            const dx = prevCar.lx - lx;
            const dy = prevCar.ly - car.ly;
            const dz = prevCar.lz - lz;
            const distSq = dx * dx + dy * dy + dz * dz;
            if (distSq > 0.25 && distSq < 256) {
              const dist = Math.sqrt(distSq);
              const couplerLen = Math.max(0.8, Math.min(3.4, dist - 5.2));
              const yaw = Math.atan2(-dx, -dz);
              const horiz = Math.sqrt(dx * dx + dz * dz);
              const couplerPitch = horiz > 1e-4 ? Math.atan2(dy, horiz) : 0;
              _dummy.position.set(
                (prevCar.lx + lx) * 0.5,
                (prevCar.ly + car.ly) * 0.5 + 0.72,
                (prevCar.lz + lz) * 0.5
              );
              _dummy.rotation.set(couplerPitch, yaw, 0, 'YXZ');
              _dummy.scale.set(1, 1, couplerLen);
              _dummy.updateMatrix();
              this.couplerInstanced.setMatrixAt(couplerCount++, _dummy.matrix);
            }
          }
        }
      }
      this.commitInstancedCount(this.locoHeadlightInstanced, locoHeadlightCount);
      this.commitInstancedCount(this.locoFanInstanced, locoFanCount);
    } else {
      this.commitInstancedCount(this.locoHeadlightInstanced, 0);
      this.commitInstancedCount(this.locoFanInstanced, 0);
    }

    this.commitInstancedCount(this.signalPostInstanced, signalCount);
    this.commitInstancedCount(this.signalLampInstanced, signalCount, true);
    this.commitInstancedCount(this.chainSignalPostInstanced, chainSignalCount);
    this.commitInstancedCount(this.chainSignalLampInstanced, chainSignalCount, true);
    this.commitInstancedCount(this.locoInstanced, locoCount);
    this.commitInstancedCount(this.locoDarkInstanced, locoCount);
    this.commitInstancedCount(this.locoTrimInstanced, locoCount);
    this.commitInstancedCount(this.locoGlassInstanced, locoCount);
    this.commitInstancedCount(this.locoGlowInstanced, locoCount);
    this.commitInstancedCount(this.cargoWagonInstanced, cargoCount);
    this.commitInstancedCount(this.cargoDarkInstanced, cargoCount);
    this.commitInstancedCount(this.cargoTrimInstanced, cargoCount);
    this.commitInstancedCount(this.artilleryWagonInstanced, artilleryCount);
    this.commitInstancedCount(this.artilleryDarkInstanced, artilleryCount);
    this.commitInstancedCount(this.artilleryTrimInstanced, artilleryCount);
    this.commitInstancedCount(this.artilleryTurretBodyInstanced, artilleryCount);
    this.commitInstancedCount(this.artilleryTurretDarkInstanced, artilleryCount);
    this.commitInstancedCount(this.artilleryTurretTrimInstanced, artilleryCount);
    this.commitInstancedCount(this.fluidWagonInstanced, fluidCount);
    this.commitInstancedCount(this.fluidTankInstanced, fluidCount, true);
    this.commitInstancedCount(this.fluidTrimInstanced, fluidCount);
    this.commitInstancedCount(this.couplerInstanced, couplerCount);
  }

  private lastGhostNetworkRef: CapytorioRailNetworkHandle | null = null;

  private syncPersistentGhosts(railNetwork: CapytorioRailNetworkHandle | null): void {
    const rev = railNetwork ? railNetwork.ghostRevision : 0;
    if (railNetwork === this.lastGhostNetworkRef && rev === this.lastGhostRevision) return;
    this.lastGhostNetworkRef = railNetwork;
    this.lastGhostRevision = rev;

    let gTieCount = 0;
    let gSteelCount = 0;
    let gDeckCount = 0;
    let gRampCount = 0;
    let gSupportCount = 0;

    if (railNetwork) {
      const ghostRails = railNetwork.getAllGhostRails();
      for (let i = 0; i < ghostRails.length && gTieCount < CAP_GHOST_TIES; i++) {
        const p = ghostRails[i];
        const tpl = getRailPieceTemplate(p.dir16, p.curveEndDir16);
        const y = p.elevated ? CAPYTORIO_ELEVATED_RAIL_Y + 0.06 : CAPYTORIO_GROUND_RAIL_Y + 0.06;
        const slices = tpl.slices;
        const isCurve = slices.length > 1;

        for (let si = 0; si < slices.length && gTieCount < CAP_GHOST_TIES; si++) {
          const sl = slices[si];
          const len = sl.lenTiles * CAPYTORIO_TILE_SIZE;
          if (len < 0.01) continue;

          const yaw = sl.yaw;
          const midX = (p.gx + sl.midRx) * CAPYTORIO_TILE_SIZE;
          const midZ = (p.gz + sl.midRz) * CAPYTORIO_TILE_SIZE;
          const rightX = Math.cos(yaw) * 0.85;
          const rightZ = -Math.sin(yaw) * 0.85;
          const railLen = isCurve ? len + 0.24 : len + 0.06;

          // 3-sleeper ghost ties
          _dummy.position.set(midX, y, midZ);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(
            1.35,
            1,
            isCurve ? Math.max(0.68, len / 2.65) : Math.max(0.9, len / 2.5)
          );
          _dummy.updateMatrix();
          this.ghostTieInstanced.setMatrixAt(gTieCount++, _dummy.matrix);

          // Twin ghost steel rails
          if (gSteelCount + 2 <= CAP_GHOST_STEELS) {
            _dummy.position.set(midX - rightX, y + 0.08, midZ - rightZ);
            _dummy.rotation.set(0, yaw, 0);
            _dummy.scale.set(1, 1, railLen);
            _dummy.updateMatrix();
            this.ghostSteelInstanced.setMatrixAt(gSteelCount++, _dummy.matrix);

            _dummy.position.set(midX + rightX, y + 0.08, midZ + rightZ);
            _dummy.updateMatrix();
            this.ghostSteelInstanced.setMatrixAt(gSteelCount++, _dummy.matrix);
          }

          // Elevated ghost deck
          if (p.elevated && gDeckCount < CAP_GHOST_DECKS) {
            _dummy.position.set(midX, y - 0.34, midZ);
            _dummy.rotation.set(0, yaw, 0);
            _dummy.scale.set(1, 1, isCurve ? len + 0.65 : len + 0.4);
            _dummy.updateMatrix();
            this.ghostDeckInstanced.setMatrixAt(gDeckCount++, _dummy.matrix);
          }
        }
      }

      const ghostRamps = railNetwork.getAllGhostRamps();
      const rampLenMeters = CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE;
      const rampSlopePitch = Math.atan2(CAPYTORIO_ELEVATED_RAIL_Y, rampLenMeters);
      for (let i = 0; i < ghostRamps.length && gRampCount < CAP_GHOST_RAMPS; i++) {
        const ramp = ghostRamps[i];
        const d = normalizeDir16(ramp.dir16);
        const ux = d === 4 ? 1 : d === 12 ? -1 : 0;
        const uz = d === 8 ? 1 : d === 0 ? -1 : 0;
        const topGx = ramp.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const topGz = ramp.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const x0 = ramp.gx * CAPYTORIO_TILE_SIZE;
        const z0 = ramp.gz * CAPYTORIO_TILE_SIZE;
        const x1 = topGx * CAPYTORIO_TILE_SIZE;
        const z1 = topGz * CAPYTORIO_TILE_SIZE;
        const yaw = Math.atan2(-(x1 - x0), -(z1 - z0));

        _dummy.position.set((x0 + x1) * 0.5, CAPYTORIO_ELEVATED_RAIL_Y * 0.5, (z0 + z1) * 0.5);
        _dummy.rotation.set(rampSlopePitch, yaw, 0, 'YXZ');
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.ghostRampInstanced.setMatrixAt(gRampCount++, _dummy.matrix);
      }

      const ghostSupports = railNetwork.getAllGhostSupports();
      for (let i = 0; i < ghostSupports.length && gSupportCount < CAP_GHOST_SUPPORTS; i++) {
        const sup = ghostSupports[i];
        _dummy.position.set(
          sup.gx * CAPYTORIO_TILE_SIZE,
          CAPYTORIO_ELEVATED_RAIL_Y * 0.5 - 0.25,
          sup.gz * CAPYTORIO_TILE_SIZE
        );
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.ghostSupportInstanced.setMatrixAt(gSupportCount++, _dummy.matrix);
      }
    }

    this.commitInstancedCount(this.ghostTieInstanced, gTieCount);
    this.commitInstancedCount(this.ghostSteelInstanced, gSteelCount);
    this.commitInstancedCount(this.ghostDeckInstanced, gDeckCount);
    this.commitInstancedCount(this.ghostRampInstanced, gRampCount);
    this.commitInstancedCount(this.ghostSupportInstanced, gSupportCount);
  }

  private syncVehicles(
    vehicleSystem: CapytorioVehicleSystemHandle | null
  ): void {
    let carCount = 0;
    let tankCount = 0;
    let spiderCount = 0;
    let spiderLegCount = 0;
    let spiderJointCount = 0;

    if (vehicleSystem) {
      const vehicles = vehicleSystem.getAllVehicles();
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const lx = v.lx;
        const lz = v.lz;

        if (v.kind === 'car' && carCount < CAP_VEHICLES) {
          _dummy.position.set(lx, v.ly, lz);
          _dummy.rotation.set(0, v.yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.carInstanced.setMatrixAt(carCount, _dummy.matrix);
          this.carDarkInstanced.setMatrixAt(carCount, _dummy.matrix);
          this.carGlassInstanced.setMatrixAt(carCount, _dummy.matrix);
          this.carTrimInstanced.setMatrixAt(carCount, _dummy.matrix);

          // Rotating roof SMG / seed-shooter turret positioned at local (0, 2.04, 0.32)
          const sinY = Math.sin(v.yaw);
          const cosY = Math.cos(v.yaw);
          _dummy.position.set(lx + sinY * 0.32, v.ly + 2.04, lz + cosY * 0.32);
          _dummy.rotation.set(0, v.turretYaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.carTurretInstanced.setMatrixAt(carCount, _dummy.matrix);
          carCount++;
        } else if (v.kind === 'tank' && tankCount < CAP_VEHICLES) {
          _dummy.position.set(lx, v.ly, lz);
          _dummy.rotation.set(0, v.yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.tankHullInstanced.setMatrixAt(tankCount, _dummy.matrix);
          this.tankHullDarkInstanced.setMatrixAt(tankCount, _dummy.matrix);

          _dummy.position.set(lx, v.ly + 1.50, lz);
          _dummy.rotation.set(0, v.turretYaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.tankTurretInstanced.setMatrixAt(tankCount, _dummy.matrix);
          this.tankTurretSteelInstanced.setMatrixAt(tankCount, _dummy.matrix);
          tankCount++;
        } else if (v.kind === 'capytron' && spiderCount < CAP_VEHICLES) {
          const bodyY = Math.max(1.5, v.ly) + 0.45;
          _dummy.position.set(lx, bodyY, lz);
          _dummy.rotation.set(0, v.yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.spiderBodyInstanced.setMatrixAt(spiderCount, _dummy.matrix);
          this.spiderDarkInstanced.setMatrixAt(spiderCount, _dummy.matrix);
          this.spiderDomeInstanced.setMatrixAt(spiderCount, _dummy.matrix);
          spiderCount++;

          // Render 8 articulated 2-segment IK legs + knee hubs + foot pads from preallocated Float32Array(24)
          const ik = v.ikFootWorldCoords;
          if (ik && ik.length >= 24) {
            for (let leg = 0; leg < 8 && spiderLegCount + 2 <= CAP_SPIDER_LEGS; leg++) {
              const hipAngle = v.yaw + SPIDER_HIP_ANGLES[leg];
              _vecA.set(
                lx - Math.sin(hipAngle) * SPIDER_HIP_RADIUS,
                bodyY - 0.10,
                lz - Math.cos(hipAngle) * SPIDER_HIP_RADIUS
              );
              const base = leg * 3;
              _vecC.set(ik[base], Math.max(0.05, ik[base + 1]), ik[base + 2]);
              // Elevated articulated knee midpoint
              _vecB.set(
                (_vecA.x + _vecC.x) * 0.5,
                Math.max(_vecA.y, _vecC.y) + 1.35,
                (_vecA.z + _vecC.z) * 0.5
              );

              this.writeBoneSegmentMatrix(this.spiderLegInstanced, spiderLegCount++, _vecA, _vecB);
              this.writeBoneSegmentMatrix(this.spiderLegInstanced, spiderLegCount++, _vecB, _vecC);

              if (spiderJointCount < CAP_SPIDER_JOINTS) {
                _dummy.position.copy(_vecB);
                _dummy.rotation.set(0, 0, 0);
                _dummy.scale.set(1, 1, 1);
                _dummy.updateMatrix();
                this.spiderKneeInstanced.setMatrixAt(spiderJointCount, _dummy.matrix);

                _dummy.position.set(_vecC.x, Math.max(0.08, _vecC.y), _vecC.z);
                _dummy.updateMatrix();
                this.spiderFootInstanced.setMatrixAt(spiderJointCount, _dummy.matrix);
                spiderJointCount++;
              }
            }
          }
        }
      }
    }

    this.commitInstancedCount(this.carInstanced, carCount);
    this.commitInstancedCount(this.carDarkInstanced, carCount);
    this.commitInstancedCount(this.carGlassInstanced, carCount);
    this.commitInstancedCount(this.carTrimInstanced, carCount);
    this.commitInstancedCount(this.carTurretInstanced, carCount);
    this.commitInstancedCount(this.tankHullInstanced, tankCount);
    this.commitInstancedCount(this.tankHullDarkInstanced, tankCount);
    this.commitInstancedCount(this.tankTurretInstanced, tankCount);
    this.commitInstancedCount(this.tankTurretSteelInstanced, tankCount);
    this.commitInstancedCount(this.spiderBodyInstanced, spiderCount);
    this.commitInstancedCount(this.spiderDarkInstanced, spiderCount);
    this.commitInstancedCount(this.spiderDomeInstanced, spiderCount);
    this.commitInstancedCount(this.spiderLegInstanced, spiderLegCount);
    this.commitInstancedCount(this.spiderKneeInstanced, spiderJointCount);
    this.commitInstancedCount(this.spiderFootInstanced, spiderJointCount);
  }

  private writeBoneSegmentMatrix(
    mesh: THREE.InstancedMesh,
    index: number,
    start: THREE.Vector3,
    end: THREE.Vector3
  ): void {
    _dirVec.subVectors(end, start);
    const len = _dirVec.length();
    if (len < 1e-4) {
      _dummy.position.copy(start);
      _dummy.quaternion.identity();
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      mesh.setMatrixAt(index, _dummy.matrix);
      return;
    }
    _dirVec.multiplyScalar(1 / len);
    _quat.setFromUnitVectors(_up, _dirVec);
    _dummy.position.set(
      (start.x + end.x) * 0.5,
      (start.y + end.y) * 0.5,
      (start.z + end.z) * 0.5
    );
    _dummy.quaternion.copy(_quat);
    _dummy.scale.set(1, len, 1);
    _dummy.updateMatrix();
    mesh.setMatrixAt(index, _dummy.matrix);
  }

  private pushPreviewRailPiece(
    gx: number,
    gz: number,
    dir16: number,
    elevated: boolean,
    colorHex: number,
    counts: { tie: number; steel: number; deck: number },
    curveEndDir16?: number
  ): void {
    const tpl = getRailPieceTemplate(dir16, curveEndDir16);
    const y = elevated ? CAPYTORIO_ELEVATED_RAIL_Y + 0.1 : CAPYTORIO_GROUND_RAIL_Y + 0.1;
    const slices = tpl.slices;
    const isCurve = slices.length > 1;

    _color.setHex(colorHex);

    for (let si = 0; si < slices.length; si++) {
      const sl = slices[si];
      const len = sl.lenTiles * CAPYTORIO_TILE_SIZE;
      if (len < 0.01) continue;

      const yaw = sl.yaw;
      const midX = (gx + sl.midRx) * CAPYTORIO_TILE_SIZE;
      const midZ = (gz + sl.midRz) * CAPYTORIO_TILE_SIZE;
      const rightX = Math.cos(yaw) * 0.85;
      const rightZ = -Math.sin(yaw) * 0.85;
      const railLen = isCurve ? len + 0.24 : len + 0.06;

      if (counts.tie < CAP_PREVIEW_TIES) {
        _dummy.position.set(midX, y, midZ);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(
          1.35,
          1,
          isCurve ? Math.max(0.68, len / 2.65) : Math.max(0.9, len / 2.5)
        );
        _dummy.updateMatrix();
        this.previewTieInstanced.setMatrixAt(counts.tie, _dummy.matrix);
        this.previewTieInstanced.setColorAt(counts.tie, _color);
        counts.tie++;
      }

      if (counts.steel + 2 <= CAP_PREVIEW_STEELS) {
        _dummy.position.set(midX - rightX, y + 0.08, midZ - rightZ);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, railLen);
        _dummy.updateMatrix();
        this.previewSteelInstanced.setMatrixAt(counts.steel, _dummy.matrix);
        this.previewSteelInstanced.setColorAt(counts.steel, _color);
        counts.steel++;

        _dummy.position.set(midX + rightX, y + 0.08, midZ + rightZ);
        _dummy.updateMatrix();
        this.previewSteelInstanced.setMatrixAt(counts.steel, _dummy.matrix);
        this.previewSteelInstanced.setColorAt(counts.steel, _color);
        counts.steel++;
      }

      if (elevated && counts.deck < CAP_PREVIEW_DECKS) {
        _dummy.position.set(midX, y - 0.34, midZ);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, isCurve ? len + 0.65 : len + 0.4);
        _dummy.updateMatrix();
        this.previewDeckInstanced.setMatrixAt(counts.deck, _dummy.matrix);
        this.previewDeckInstanced.setColorAt(counts.deck, _color);
        counts.deck++;
      }
    }
  }

  private readonly previewCountsScratch = { tie: 0, steel: 0, deck: 0 };

  private syncPlannerPreview(
    preview: CapytorioRailPlannerPreview | null,
    hoverGhost: CapytorioRailHoverGhost | null,
    timeSec: number,
    railNetwork: CapytorioRailNetworkHandle | null,
    embarkedTrainId: number | null
  ): void {
    const counts = this.previewCountsScratch;
    counts.tie = 0;
    counts.steel = 0;
    counts.deck = 0;
    let pRampCount = 0;
    let pSupportCount = 0;
    let arrowCount = 0;

    if (preview) {
      const tintHex = !preview.valid
        ? 0xef4444
        : preview.isGhostPlan
          ? preview.affordable === false
            ? 0xf59e0b
            : 0x60a5fa
          : preview.locked
            ? 0x4ade80
            : 0x38bdf8;

      if (preview.pieces.length > 0) {
        for (let i = 0; i < preview.pieces.length && counts.tie < CAP_PREVIEW_TIES; i++) {
          const p = preview.pieces[i];
          this.pushPreviewRailPiece(
            p.gx,
            p.gz,
            p.dir16,
            p.elevated,
            tintHex,
            counts,
            p.curveEndDir16
          );
        }
      } else if (!preview.valid && preview.endGx !== undefined && preview.endGz !== undefined) {
        // Blocked-path red 3-sleeper feedback ghost directly at target tile
        this.pushPreviewRailPiece(
          preview.endGx,
          preview.endGz,
          preview.endDir16 ?? preview.startDir16 ?? 0,
          Boolean(preview.endElevated),
          0xef4444,
          counts
        );
      } else if (hoverGhost) {
        // Active zero-length drag anchor -> render live 3-sleeper hover ghost right under cursor
        this.pushPreviewRailPiece(
          hoverGhost.gx,
          hoverGhost.gz,
          hoverGhost.dir16,
          hoverGhost.elevated,
          tintHex,
          counts,
          hoverGhost.curveEndDir16
        );
      }

      _color.setHex(tintHex);
      const rampLenMeters = CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE;
      const rampSlopePitch = Math.atan2(CAPYTORIO_ELEVATED_RAIL_Y, rampLenMeters);
      for (let i = 0; i < preview.ramps.length && pRampCount < CAP_PREVIEW_RAMPS; i++) {
        const ramp = preview.ramps[i];
        const d = normalizeDir16(ramp.dir16);
        const ux = d === 4 ? 1 : d === 12 ? -1 : 0;
        const uz = d === 8 ? 1 : d === 0 ? -1 : 0;
        const topGx = ramp.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const topGz = ramp.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const x0 = ramp.gx * CAPYTORIO_TILE_SIZE;
        const z0 = ramp.gz * CAPYTORIO_TILE_SIZE;
        const x1 = topGx * CAPYTORIO_TILE_SIZE;
        const z1 = topGz * CAPYTORIO_TILE_SIZE;
        const yaw = Math.atan2(-(x1 - x0), -(z1 - z0));

        _dummy.position.set((x0 + x1) * 0.5, CAPYTORIO_ELEVATED_RAIL_Y * 0.5, (z0 + z1) * 0.5);
        _dummy.rotation.set(rampSlopePitch, yaw, 0, 'YXZ');
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.previewRampInstanced.setMatrixAt(pRampCount, _dummy.matrix);
        this.previewRampInstanced.setColorAt(pRampCount, _color);
        pRampCount++;
      }

      for (let i = 0; i < preview.supports.length && pSupportCount < CAP_PREVIEW_SUPPORTS; i++) {
        const sup = preview.supports[i];
        _dummy.position.set(
          sup.gx * CAPYTORIO_TILE_SIZE,
          CAPYTORIO_ELEVATED_RAIL_Y * 0.5 - 0.25,
          sup.gz * CAPYTORIO_TILE_SIZE
        );
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.previewSupportInstanced.setMatrixAt(pSupportCount, _dummy.matrix);
        this.previewSupportInstanced.setColorAt(pSupportCount, _color);
        pSupportCount++;
      }
    } else if (hoverGhost && (!hoverGhost.toolKind || hoverGhost.toolKind === 'rail')) {
      // Rail tool equipped without active drag -> crisp cyan 3-sleeper translucent hover ghost
      this.pushPreviewRailPiece(
        hoverGhost.gx,
        hoverGhost.gz,
        hoverGhost.dir16,
        hoverGhost.elevated,
        0x38bdf8,
        counts,
        hoverGhost.curveEndDir16
      );
    }

    // 7-tile rolling-stock alignment footprint guides (up to 5 cars behind hovered stop/signal/wagon)
    let guideCount = 0;
    let outlineVerts = 0;
    const guides = hoverGhost?.wagonGuides;
    if (guides && guides.length > 0) {
      const halfW = 1.05 * CAPYTORIO_TILE_SIZE;
      const halfL = 3.1 * CAPYTORIO_TILE_SIZE;
      const posArr = this.wagonGuideOutlinePositions;
      const colArr = this.wagonGuideOutlineColors;
      const maxGuides = Math.min(5, guides.length);
      for (let gi = 0; gi < maxGuides; gi++) {
        const g = guides[gi];
        const y = g.ly + 0.16;
        _dummy.position.set(g.lx, y, g.lz);
        _dummy.rotation.set(0, g.yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.wagonGuideInstanced.setMatrixAt(guideCount, _dummy.matrix);
        _color.setHex(g.valid ? 0x38bdf8 : 0xf59e0b);
        this.wagonGuideInstanced.setColorAt(guideCount, _color);
        guideCount++;

        const fx = -Math.sin(g.yaw);
        const fz = -Math.cos(g.yaw);
        const rx = Math.cos(g.yaw);
        const rz = -Math.sin(g.yaw);
        const c0x = g.lx + fx * halfL + rx * halfW;
        const c0z = g.lz + fz * halfL + rz * halfW;
        const c1x = g.lx + fx * halfL - rx * halfW;
        const c1z = g.lz + fz * halfL - rz * halfW;
        const c2x = g.lx - fx * halfL - rx * halfW;
        const c2z = g.lz - fz * halfL - rz * halfW;
        const c3x = g.lx - fx * halfL + rx * halfW;
        const c3z = g.lz - fz * halfL + rz * halfW;
        const yLine = y + 0.05;
        const rCol = _color.r;
        const gCol = _color.g;
        const bCol = _color.b;

        outlineVerts = this.writeWagonGuideEdge(posArr, colArr, outlineVerts, c0x, c0z, c1x, c1z, yLine, rCol, gCol, bCol);
        outlineVerts = this.writeWagonGuideEdge(posArr, colArr, outlineVerts, c1x, c1z, c2x, c2z, yLine, rCol, gCol, bCol);
        outlineVerts = this.writeWagonGuideEdge(posArr, colArr, outlineVerts, c2x, c2z, c3x, c3z, yLine, rCol, gCol, bCol);
        outlineVerts = this.writeWagonGuideEdge(posArr, colArr, outlineVerts, c3x, c3z, c0x, c0z, yLine, rCol, gCol, bCol);
      }
    }
    this.commitInstancedCount(this.wagonGuideInstanced, guideCount, true);
    if (outlineVerts > 0) {
      this.wagonGuideOutlineGeometry.setDrawRange(0, outlineVerts);
      (this.wagonGuideOutlineGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.wagonGuideOutlineGeometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      this.wagonGuideOutlines.visible = true;
    } else {
      this.wagonGuideOutlineGeometry.setDrawRange(0, 0);
      this.wagonGuideOutlines.visible = false;
    }

    // Factorio-style pulsing emerald green build arrows on open rail ends & active planner anchor
    const safeTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
    const pulse = 1.0 + 0.08 * Math.sin(safeTimeSec * 5.2);
    const bob = 0.08 * Math.sin(safeTimeSec * 5.2);
    if (hoverGhost && !hoverGhost.locked) {
      const arrows = hoverGhost.buildArrows;
      const hoveredIdx = hoverGhost.hoveredArrowIndex ?? -1;
      if (arrows && arrows.length > 0 && !hoverGhost.activeAnchor) {
        for (let ai = 0; ai < arrows.length && arrowCount < CAP_BUILD_ARROWS; ai++) {
          const arrow = arrows[ai];
          const isHovered = ai === hoveredIdx;
          const yBase = arrow.elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y;
          const yaw = dir16ToYaw(arrow.dir16);
          // Offset arrow slightly outward from the open rail port along its heading
          const fwdX = -Math.sin(yaw);
          const fwdZ = -Math.cos(yaw);
          const scale = isHovered ? 1.24 * pulse : 0.96 * pulse;
          _dummy.position.set(
            arrow.gx * CAPYTORIO_TILE_SIZE + fwdX * 1.45,
            yBase + 0.42 + bob,
            arrow.gz * CAPYTORIO_TILE_SIZE + fwdZ * 1.45
          );
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(scale, 1, scale);
          _dummy.updateMatrix();
          this.buildArrowInstanced.setMatrixAt(arrowCount, _dummy.matrix);
          _color.setHex(isHovered ? 0x86efac : 0x22c55e);
          this.buildArrowInstanced.setColorAt(arrowCount, _color);
          arrowCount++;
        }
      }
      if (hoverGhost.activeAnchor && arrowCount < CAP_BUILD_ARROWS) {
        const anc = hoverGhost.activeAnchor;
        const yBase = anc.elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y;
        const yaw = dir16ToYaw(anc.dir16);
        const scale = 1.18 * pulse;
        _dummy.position.set(
          anc.gx * CAPYTORIO_TILE_SIZE,
          yBase + 0.48 + bob,
          anc.gz * CAPYTORIO_TILE_SIZE
        );
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(scale, 1, scale);
        _dummy.updateMatrix();
        this.buildArrowInstanced.setMatrixAt(arrowCount, _dummy.matrix);
        _color.setHex(0x4ade80);
        this.buildArrowInstanced.setColorAt(arrowCount, _color);
        arrowCount++;
      }
    }

    // Upcoming manual Y-junction branch indicator chevron when driving a locomotive
    if (embarkedTrainId !== null && railNetwork && arrowCount < CAP_BUILD_ARROWS) {
      const junction = railNetwork.getUpcomingManualJunction(embarkedTrainId, _junctionScratch);
      if (junction && junction.optionCount > 1) {
        const scale = 1.35 * pulse;
        _dummy.position.set(junction.lx, junction.ly + 0.58 + bob, junction.lz);
        _dummy.rotation.set(0, junction.yaw, 0);
        _dummy.scale.set(scale, 1, scale);
        _dummy.updateMatrix();
        this.buildArrowInstanced.setMatrixAt(arrowCount, _dummy.matrix);
        _color.setHex(junction.branchBias === 0 ? 0xfacc15 : 0x4ade80);
        this.buildArrowInstanced.setColorAt(arrowCount, _color);
        arrowCount++;
      }
    }

    this.commitInstancedCount(this.previewTieInstanced, counts.tie, true);
    this.commitInstancedCount(this.previewSteelInstanced, counts.steel, true);
    this.commitInstancedCount(this.previewDeckInstanced, counts.deck, true);
    this.commitInstancedCount(this.previewRampInstanced, pRampCount, true);
    this.commitInstancedCount(this.previewSupportInstanced, pSupportCount, true);
    this.commitInstancedCount(this.buildArrowInstanced, arrowCount, true);
  }

  private writeWagonGuideEdge(
    posArr: Float32Array,
    colArr: Float32Array,
    outlineVerts: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    yLine: number,
    rCol: number,
    gCol: number,
    bCol: number
  ): number {
    const base = outlineVerts * 3;
    posArr[base] = ax;
    posArr[base + 1] = yLine;
    posArr[base + 2] = az;
    posArr[base + 3] = bx;
    posArr[base + 4] = yLine;
    posArr[base + 5] = bz;
    colArr[base] = rCol;
    colArr[base + 1] = gCol;
    colArr[base + 2] = bCol;
    colArr[base + 3] = rCol;
    colArr[base + 4] = gCol;
    colArr[base + 5] = bCol;
    return outlineVerts + 2;
  }

  private commitInstancedCount(
    mesh: THREE.InstancedMesh,
    count: number,
    updateColors = false
  ): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (updateColors && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
