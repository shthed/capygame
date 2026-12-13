import * as THREE from 'three';
import { profCount, profGauge, profSubEnd, profSubStart } from '../../engine/gpu/ProfilerHooks';
import type { CapytorioVisualTheme } from '../../types';
import {
  getCapytorioBioQualityScale,
  getCapytorioQueenBeeStats,
} from '../bio/CapytorioBioContracts';
import { computeTreeBloomPhase } from '../bio/CapytorioBioHoneySystem';
import {
  createBioMachineModel,
  isCapytorioBioDedicatedMeshKey,
  isCapytorioBioModelVariant,
} from '../bio/render/CapytorioBioModels';
import { CapytorioMyceliumRenderer } from '../bio/render/CapytorioMyceliumRenderer';
import { CapytorioBeeConstructionAnimator } from '../bio/render/CapytorioBeeConstructionAnimator';
import { CapytorioDogMinerRenderer } from '../bio/render/CapytorioDogMinerRenderer';
import { CapytorioBioWorkshopRenderer } from '../bio/render/CapytorioBioWorkshopRenderer';
import {
  BIO_DOG_BELT_ITEM_LIFT_Y,
  CapytorioSausageDogBeltRenderer,
} from '../bio/render/CapytorioSausageDogBeltRenderer';

const BIO_BOT_QUALITY_IDS = ['normal', 'uncommon', 'rare', 'epic', 'legendary'] as const;
const BIO_QUALITY_SCALED_VARIANTS = new Set<string>([
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'beacon',
  'beeport',
]);
import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_SHAPES,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  getCapytorioAccumulatorCapacityMj,
  getCapytorioBaseFootprint,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioSmeltSpec,
  isCapytorioFluidId,
  isCapytorioFunctionalInserter,
  isCapytorioStorageChest,
  resolveCapytorioItemShape,
  subscribeCapytorioLuaChanges,
  type CapytorioDirection,
  type CapytorioItemShape,
  type CapytorioMachineType,
} from '../core/CapytorioData';
import { computeInserterDropOffsetInto } from '../core/CapytorioLogisticsMath';
import {
  BELT_LANE_OFFSET_M,
  CapytorioFactoryEngine,
  DIR_DX,
  DIR_DZ,
  canCapytorioToolFlip,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  capytorioMachineCenterWorldX,
  capytorioMachineCenterWorldZ,
  applyBeltItemSideGlideToPose,
  evalBeltItemLocalPose,
  getBeltCurveShape,
  getCapytorioPlacementAnchor,
  getCapytorioToolFootprint,
  isCapytorioInserterToolId,
  resolveCapytorioPlaceableSpec,
  tileKey,
  type CapytorioBlueprintEntry,
  type CapytorioMachine,
  type CapytorioSmartPlacementPreview,
  type CapytorioTerrainSample,
} from '../sim/CapytorioFactoryEngine';
import {
  getCapytorioChunkCliffTileIndices,
  getCapytorioMapGenRevision,
  sampleCapytorioTerrainForDeck,
  sampleCapytorioTreeDetail,
  tryGetCachedCapytorioChunkCliffTileIndices,
  type CapytorioTreeSample,
} from '../mapgen/CapytorioTerrainGen';
import {
  getCapytorioMiningAreaBounds,
  getCapytorioMiningDrillAreaPadding,
  getFactorioCliffOutwardNormal,
  type CapytorioBeltSlopeInfo,
  type CapytorioMiningAreaBounds,
} from '../mapgen/CapytorioTerrainRelief';
import {
  CAPYTORIO_CLIFF_MAX_ALTITUDE_M,
  CAPYTORIO_MAX_ORANGE_BUDGET,
  CAPYTORIO_MAX_ORE_BUDGET,
  CAPYTORIO_MAX_TREE_BUDGET,
  computeCapytorioCliffFrustumBounds,
  computeCapytorioVisibleTileRadius,
  createCapytorioAdaptiveLodState,
  getDetectedDisplayRefreshHz,
  startDisplayRefreshRateProbe,
  stepCapytorioAdaptiveLod,
  type CapytorioAdaptiveLodState,
  type CapytorioAdaptiveLodStepOptions,
  type CapytorioTileWindowBounds,
} from './CapytorioAdaptiveLod';
import { CapytorioInstancedMachineBatcher } from './CapytorioInstancedMachineBatcher';
import { CapytorioGpuBeltItemRenderer } from './CapytorioGpuBeltItemRenderer';
import {
  DEFAULT_CAPYTORIO_LOD_SETTINGS,
  type CapytorioLodSettings,
  type CapytorioLodTelemetrySnapshot,
} from '../../types';
import type {
  CapytorioRailHoverGhost,
  CapytorioRailRendererHandle,
} from '../rail/CapytorioRailContracts';
import type {
  CapytorioSausageDogRendererHandle,
  CapytorioSharedItemPoolWriter,
} from '../dogs/CapytorioDogContracts';
import type { CapytorioSpacePlatformRendererHandle } from '../space/CapytorioSpaceContracts';
import type { CapytorioPlanetModelRegistry } from '../planets/CapytorioPlanetContracts';
import { MAX_CAPYTORIO_FALLEN_TREES } from '../dogs/CapytorioFallenTreeSystem';
import {
  DEDICATED_CAPYTORIO_VARIANT_MODELS,
  buildDedicatedVariantModel,
  variantSkipsDefaultPlinth,
  type CapytorioVariantMaterials,
} from './CapytorioVariantModels';
import { CapytorioPowerWireRenderer } from './CapytorioPowerWireRenderer';
import { CapytorioFluidPipeRenderer } from './CapytorioFluidPipeRenderer';
import { CapytorioBeltOverlayRenderer } from '../belt/CapytorioBeltOverlayRenderer';
import { getMachineFluidBoxTemplates, portEdgeKey } from '../networks/CapytorioFluidNetwork';
import {
  createCapytorioAltitudeLodState,
  evaluateCapytorioAltitudeLod,
  getCapytorioMachineProxyColorHex,
  getCapytorioMachineProxyFootprintInset,
  getCapytorioMachineProxyHeight,
  type CapytorioAltitudeLodEvalContext,
} from '../mapgen/CapytorioOrbitalLodMath';
import { CapytorioPlanetarySurfaceLayer } from '../mapgen/CapytorioPlanetarySurfaceLayer';
import { CAPY_CRISP_OVERLAY_LAYER } from '../../engine/gpu/GpuEngineTypes';
import {
  drawCapytorioAltBadgeToCanvas,
  scheduleCanonicalAltBadgeSvgUpgrade,
  type CapytorioAltBadgeSpec,
} from './CapytorioAltIconRenderer';
import {
  createItemShapeGeometry,
  createMultiToneHeldItemMaterial,
  createMultiToneInstancedItemMaterial,
  getItemShapePoolCapacity,
} from './CapytorioItemModelBuilder';

const TERRAIN_DECK_SEGS = 128;
const TERRAIN_DECK_BASE_TILES = 128;
const TERRAIN_DECK_TILES_PER_SEG = TERRAIN_DECK_BASE_TILES / TERRAIN_DECK_SEGS; // 1 tile/seg -> crisp exact shorelines!
const TERRAIN_DECK_BASE_SIZE = TERRAIN_DECK_BASE_TILES * CAPYTORIO_TILE_SIZE; // 320m at lodStep = 1 (preserved!)
const WATER_SURFACE_Y = -0.20;
const _terrainSampleScratch: CapytorioTerrainSample = {
  type: 'grass',
  isWater: false,
  elevationY: -0.02,
  waterDepth: 0,
  sandBlend: 0,
  moisture: 0.5,
  aux: 0.5,
};
const _railHoverGhostScratch: CapytorioRailHoverGhost = {
  gx: 0,
  gz: 0,
  dir16: 0,
  elevated: false,
};
const _railWagonGuidesScratch: Array<{
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  valid: boolean;
}> = [];
const _treeSampleScratch: CapytorioTreeSample = {
  hasTree: false,
  style: 0,
  offsetX: 0,
  offsetZ: 0,
};
const _beltSlopeScratch: CapytorioBeltSlopeInfo = {
  entryY: 0,
  exitY: 0,
  midY: 0,
  deltaY: 0,
  grade: 0,
  pitchRad: 0,
  lenScale: 1,
  speedMult: 1,
  bucketGrowth01: 0,
};
const _miningAreaOverlayScratch: CapytorioMiningAreaBounds = {
  minGx: 0,
  maxGx: 0,
  minGz: 0,
  maxGz: 0,
  padding: 0,
};
const _oreDepletionScratch = {
  hasSolidOre: false,
  initialAmount: 0,
  remainingAmount: 0,
  remFrac: 1,
  minedFrac: 0,
};

const MAX_ORE_INSTANCES = CAPYTORIO_MAX_ORE_BUDGET;
const MAX_BELT_INSTANCES = 3072;
const MAX_CURVED_BELT_INSTANCES = 1024;
const MAX_BELT_BUCKET_INSTANCES = 2048;
const MAX_BELT_RAMP_SKIRT_INSTANCES = 1024;
const MAX_MINING_AREA_OVERLAY_TILES = 256;
/** Hard upper bounds for dynamically grown factory InstancedMesh pools (compact startup, megabase-ready). */
export const MAX_DYNAMIC_ITEM_SHAPE_CAPACITY = 32768;
export const MAX_DYNAMIC_BELT_CAPACITY = 32768;
export const MAX_DYNAMIC_CURVED_BELT_CAPACITY = 16384;
export const MAX_DYNAMIC_PROXY_MACHINE_CAPACITY = 32768;
const MAX_DYNAMIC_DROP_ARROW_CAPACITY = 8192;
/** Tree/ore prop rescan hysteresis (tiles); the scan radius is padded by the same amount to avoid pop-in. */
const PROP_RESCAN_HYSTERESIS_TILES = 4;
const PROP_CHUNK_SIZE = 16;
const PROP_CHUNK_TILES = PROP_CHUNK_SIZE * PROP_CHUNK_SIZE;
const MAX_CACHED_PROP_CHUNKS = 256;
const PROP_BAKE_MAX_CHUNKS_PER_FRAME = 2;
const PROP_BAKE_BUDGET_MS = 1.5;

const _EMPTY_I32 = new Int32Array(0);
const _EMPTY_F32 = new Float32Array(0);
const _EMPTY_U8 = new Uint8Array(0);
const _EMPTY_U32 = new Uint32Array(0);

// Module-scoped scratch arrays for zero-GC 16x16 prop chunk baking
const _bakeOreGx = new Int32Array(PROP_CHUNK_TILES);
const _bakeOreGz = new Int32Array(PROP_CHUNK_TILES);
const _bakeOreWx = new Float32Array(PROP_CHUNK_TILES);
const _bakeOreWz = new Float32Array(PROP_CHUNK_TILES);
const _bakeOreGroundY = new Float32Array(PROP_CHUNK_TILES);
const _bakeOreHash = new Float32Array(PROP_CHUNK_TILES);
const _bakeOreKind = new Uint8Array(PROP_CHUNK_TILES);
const _bakeOreRichness = new Float32Array(PROP_CHUNK_TILES);
const _bakeOreRemVisual = new Float32Array(PROP_CHUNK_TILES);
const _bakeOreHasDrill = new Uint8Array(PROP_CHUNK_TILES);
const _bakeOrePlateHex = new Uint32Array(PROP_CHUNK_TILES);
const _bakeOreCrystalHex = new Uint32Array(PROP_CHUNK_TILES);

const _bakeTreeGx = new Int32Array(PROP_CHUNK_TILES);
const _bakeTreeGz = new Int32Array(PROP_CHUNK_TILES);
const _bakeTreeX = new Float32Array(PROP_CHUNK_TILES);
const _bakeTreeY = new Float32Array(PROP_CHUNK_TILES);
const _bakeTreeZ = new Float32Array(PROP_CHUNK_TILES);
const _bakeTreeScaleBase = new Float32Array(PROP_CHUNK_TILES);
const _bakeTreeHash = new Float32Array(PROP_CHUNK_TILES);
const _bakeTreeStyle = new Uint8Array(PROP_CHUNK_TILES);
const _bakeTreeCanopyHex = new Uint32Array(PROP_CHUNK_TILES);

interface CachedPropChunk {
  cx: number;
  cz: number;
  surfaceId: string;
  mapGenRev: number;
  topoRev: number;
  clearedCliffsRev: number;
  groundHeightRev: number;
  oreCount: number;
  oreGx: Int32Array;
  oreGz: Int32Array;
  oreWx: Float32Array;
  oreWz: Float32Array;
  oreGroundY: Float32Array;
  oreHash: Float32Array;
  oreKind: Uint8Array;
  oreRichness: Float32Array;
  oreRemVisual: Float32Array;
  oreHasDrill: Uint8Array;
  orePlateHex: Uint32Array;
  oreCrystalHex: Uint32Array;
  treeCount: number;
  treeGx: Int32Array;
  treeGz: Int32Array;
  treeX: Float32Array;
  treeY: Float32Array;
  treeZ: Float32Array;
  treeScaleBase: Float32Array;
  treeHash: Float32Array;
  treeStyle: Uint8Array;
  treeCanopyHex: Uint32Array;
}

const MAX_TREE_INSTANCES = CAPYTORIO_MAX_TREE_BUDGET;
const MAX_TREE_ORANGE_INSTANCES = CAPYTORIO_MAX_ORANGE_BUDGET;
const MAX_CLIFF_INSTANCES = 2048;
const MAX_DYNAMIC_CLIFF_CAPACITY = 16384;
const MAX_CLIFF_SCREE_INSTANCES = 2048;
const MAX_DYNAMIC_CLIFF_SCREE_CAPACITY = 8192;
const CLIFF_SCAN_HYSTERESIS_TILES = 12;
const MAX_BLUEPRINT_GHOST_TILES = 256;
const MAX_ALT_MODE_SPRITES = 2048;
const MAX_INSERTER_DROP_ARROWS = 512;
const BELT_SURFACE_Y = 0.145;
const INSERTER_UPPER_ARM_LEN = 1.65;
const INSERTER_FOREARM_LEN = 1.70;
const INSERTER_SHOULDER_Y = 0.60;
const LONG_INSERTER_REACH_SCALE = 1.66;

// Module-scoped zero-allocation math helpers
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _growWhiteColor = new THREE.Color(0xffffff);
const _cliffViewBoundsScratch: CapytorioTileWindowBounds = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 };
const _viewFrustumScratch = new THREE.Frustum();
const _frustumProjMatrixScratch = new THREE.Matrix4();
const _invCamMatrixScratch = new THREE.Matrix4();
const _cullSphereScratch = new THREE.Sphere();
const _animPartSetScratch = new Set<THREE.Object3D>();
interface CachedItemRenderInfo {
  shape: CapytorioItemShape;
  r: number;
  g: number;
  b: number;
}
interface CachedBeltRenderEntry {
  m: CapytorioMachine;
  wx: number;
  wz: number;
  fwdDx: number;
  fwdDz: number;
  rightDx: number;
  rightDz: number;
  rotY: number;
  hasBuckets: boolean;
}
interface CachedFluidMirrorWatchEntry {
  m: CapytorioMachine;
  lastFlipped: boolean;
}
interface CachedNonBeltRenderEntry {
  key: string;
  m: CapytorioMachine;
  wx: number;
  wz: number;
  fpW: number;
  fpH: number;
  span: number;
  cullRadius: number;
  fwdDx: number;
  fwdDz: number;
  meshKey: string;
  baseSxAbs: number;
  baseSy: number;
  baseSz: number;
  canMirrorFluidX: boolean;
  isPipeOrRail: boolean;
  isFunctionalInserter: boolean;
  isFlamethrower: boolean;
  staticRotY: number;
}
interface MachineRenderSpatialChunk {
  centerX: number;
  centerZ: number;
  radius: number;
  belts: CachedBeltRenderEntry[];
  nonBelts: CachedNonBeltRenderEntry[];
}
const RENDER_SPATIAL_CHUNK_TILES = 16;
const _itemRenderInfoCache = new Map<string, CachedItemRenderInfo>();

function getCachedItemRenderInfo(itemId: string): CachedItemRenderInfo {
  const cached = _itemRenderInfoCache.get(itemId);
  if (cached) return cached;
  const meta = getCapytorioItemMeta(itemId);
  const shape = meta.shape ?? resolveCapytorioItemShape(itemId, meta.category);
  _color.setHex(meta.colorHex);
  const info: CachedItemRenderInfo = { shape, r: _color.r, g: _color.g, b: _color.b };
  if (_itemRenderInfoCache.size < 1024) {
    _itemRenderInfoCache.set(itemId, info);
  }
  return info;
}

/**
 * Writes a uniform-scale YXZ(rx, ry, 0) transform + linear RGB directly into an InstancedMesh's
 * typed arrays (bit-identical to Object3D.updateMatrix() + setMatrixAt + setColorAt, zero trig for flat straight belts).
 */
function writeBeltItemMatrixAndColor(
  instMesh: THREE.InstancedMesh,
  idx: number,
  x: number,
  y: number,
  z: number,
  rx: number,
  cosY: number,
  sinY: number,
  scale: number,
  r: number,
  g: number,
  b: number
): void {
  const matArr = instMesh.instanceMatrix.array as Float32Array;
  const o = idx * 16;
  const cys = cosY * scale;
  const sys = sinY * scale;
  if (rx === 0) {
    matArr[o] = cys;
    matArr[o + 1] = 0;
    matArr[o + 2] = -sys;
    matArr[o + 3] = 0;
    matArr[o + 4] = 0;
    matArr[o + 5] = scale;
    matArr[o + 6] = 0;
    matArr[o + 7] = 0;
    matArr[o + 8] = sys;
    matArr[o + 9] = 0;
    matArr[o + 10] = cys;
    matArr[o + 11] = 0;
  } else {
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    matArr[o] = cys;
    matArr[o + 1] = 0;
    matArr[o + 2] = -sys;
    matArr[o + 3] = 0;
    matArr[o + 4] = sys * sx;
    matArr[o + 5] = cx * scale;
    matArr[o + 6] = cys * sx;
    matArr[o + 7] = 0;
    matArr[o + 8] = sys * cx;
    matArr[o + 9] = -sx * scale;
    matArr[o + 10] = cys * cx;
    matArr[o + 11] = 0;
  }
  matArr[o + 12] = x;
  matArr[o + 13] = y;
  matArr[o + 14] = z;
  matArr[o + 15] = 1;

  if (instMesh.instanceColor) {
    const colArr = instMesh.instanceColor.array as Float32Array;
    const co = idx * 3;
    colArr[co] = r;
    colArr[co + 1] = g;
    colArr[co + 2] = b;
  }
}

/**
 * Bakes local matrices once and disables `matrixAutoUpdate` on all static chassis child meshes
 * inside a pooled composite machine group so `scene.updateMatrixWorld()` skips ~90% of nodes.
 * Animated joints (inserter arms, spinning gears/augers/flywheels/rotors/drones) keep explicit updates.
 */
function freezeStaticMachineGroupMatrices(group: THREE.Group): void {
  _animPartSetScratch.clear();
  const ud = group.userData;
  const addPart = (p: unknown) => {
    if (p && typeof p === 'object' && 'isObject3D' in (p as object)) {
      _animPartSetScratch.add(p as THREE.Object3D);
    }
  };
  addPart(ud.spinPart);
  addPart(ud.gearA);
  addPart(ud.gearB);
  addPart(ud.pressHead);
  addPart(ud.flywheel);
  addPart(ud.gateLeaf);
  addPart(ud.labRingA);
  addPart(ud.labRingB);
  addPart(ud.nuclearCore);
  addPart(ud.siloRocketGroup);
  addPart(ud.splitRotorL);
  addPart(ud.splitRotorR);
  const solarTiltHeads = ud.solarTiltHeads as THREE.Object3D[] | undefined;
  if (solarTiltHeads) {
    for (let i = 0; i < solarTiltHeads.length; i++) addPart(solarTiltHeads[i]);
  }
  // Note: inserter joints (turret/shoulderPivot/elbowPivot/wristPivot/heldMount/jawL/jawR) are
  // explicitly updated via updateMatrix() only when IK pose changes; keep sentry turret auto-updating.
  if (ud.isSentryTurret) {
    addPart(ud.turret);
  }
  const roboDrones = ud.roboDrones as THREE.Object3D[] | undefined;
  if (roboDrones) {
    for (let i = 0; i < roboDrones.length; i++) addPart(roboDrones[i]);
  }
  group.traverse((obj) => {
    obj.updateMatrix();
    if (!_animPartSetScratch.has(obj)) {
      obj.matrixAutoUpdate = false;
    }
  });
  _animPartSetScratch.clear();
}

const DIR_COS_Y: readonly number[] = [1, 0, -1, 0];
const DIR_SIN_Y: readonly number[] = [0, -1, 0, 1];
const _activeKeysScratch = new Set<string>();
const _blueprintStockScratch = new Map<string, number>();
const _blueprintPlannedTilesScratch = new Set<string>();
const _ghostBeltLookup = new Map<string, CapytorioBlueprintEntry>();
const _ghostFluidPortLookup = new Set<string>();
const _ghostUsedCountsByKey = new Map<string, number>();
const _beltTierCounts: [number, number, number] = [0, 0, 0];
const _curvedLeftTierCounts: [number, number, number] = [0, 0, 0];
const _curvedRightTierCounts: [number, number, number] = [0, 0, 0];
const _itemPoseScratch: [number, number, number] = [0, 0, 0];
const _tunnelRampScratch: [number, number] = [0, 0];
type CapytorioBeltCurveShape = 'straight' | 'curve_from_left' | 'curve_from_right';
const _outerBeltItemMachinesScratch: CapytorioMachine[] = [];
const _outerBeltItemWxScratch: number[] = [];
const _outerBeltItemWzScratch: number[] = [];
const _outerBeltItemCurveScratch: CapytorioBeltCurveShape[] = [];
const _dropOffsetScratch = { dx: 0, dz: 0 };
const DIAGONAL_TURRET_FOOTPRINT = { width: 3, height: 3 } as const;
const _shapeCounts = Object.fromEntries(
  CAPYTORIO_ITEM_SHAPES.map((s) => [s, 0])
) as Record<CapytorioItemShape, number>;

const _scaleScratch: [number, number, number] = [1, 1, 1];
const _altBadgeScratch: CapytorioAltBadgeSpec = {
  key: '',
  iconKind: 'item',
  itemShape: 'ore',
  machineType: '',
  variantItemId: '',
  accentCss: '#38bdf8',
  warn: false,
  blacklist: false,
};

function populateAltBadgeForItem(
  itemId: string,
  keyPrefix: string,
  blacklist: boolean,
  out: CapytorioAltBadgeSpec
): void {
  const meta = getCapytorioItemMeta(itemId);
  out.key = `${keyPrefix}:${itemId}${blacklist ? ':blk' : ''}`;
  out.accentCss = meta.cssColor;
  out.warn = false;
  out.blacklist = blacklist;
  if (isCapytorioFluidId(itemId)) {
    const fSpec = CAPYTORIO_FLUID_SPECS[itemId];
    out.iconKind = 'fluid';
    out.machineType = '';
    out.variantItemId = itemId;
    out.itemShape = 'flask';
    out.accentCss = fSpec.cssColor;
    return;
  }
  const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[itemId];
  if (placeable) {
    out.iconKind = 'machine';
    out.machineType = placeable.baseType;
    out.variantItemId = itemId;
    out.itemShape = meta.shape ?? resolveCapytorioItemShape(itemId, meta.category);
  } else {
    out.iconKind = 'item';
    out.itemShape = meta.shape ?? resolveCapytorioItemShape(itemId, meta.category);
    out.machineType = '';
    out.variantItemId = itemId;
  }
}

export function populateCapytorioAltBadgeSpec(
  engine: CapytorioFactoryEngine,
  m: CapytorioMachine,
  out: CapytorioAltBadgeSpec
): boolean {
  out.warn = false;
  out.blacklist = false;
  if (m.variantItemId === 'display_panel' && m.displayPanelConfig?.showInAltMode !== false) {
    const iconId = m.activeDisplayIcon ?? m.displayPanelConfig?.iconItemId;
    if (iconId) {
      populateAltBadgeForItem(iconId, 'display', false, out);
      return true;
    }
  }
  out.machineType = '';
  out.variantItemId = '';

  // High-priority FFF-442 fluid mixing conflict alert
  if (engine.fluidNetwork.hasMixingWarningForMachine(m.id)) {
    const activeFluid = engine.fluidNetwork.getPrimaryFluidIdForMachine(m.id);
    out.key = `warn:fluidmix:${activeFluid ?? 'mix'}`;
    out.iconKind = 'warn_fluid_mix';
    out.variantItemId = activeFluid ?? 'crude_oil';
    out.accentCss = activeFluid ? CAPYTORIO_FLUID_SPECS[activeFluid].cssColor : '#f97316';
    out.warn = true;
    return true;
  }

  // High-priority operational alerts (variant-aware power demand)
  if (getCapytorioMachineBasePowerDemandMw(m) > 0 && engine.powerEfficiency <= 0.05) {
    out.key = 'warn:nopwr';
    out.iconKind = 'warn_power';
    out.accentCss = '#ef4444';
    out.warn = true;
    return true;
  }
  if (m.type === 'boiler' || m.type === 'generator') {
    if (m.variantItemId === 'solar_panel') {
      out.key = 'gen:solar';
      out.iconKind = 'machine';
      out.machineType = 'generator';
      out.variantItemId = 'solar_panel';
      out.accentCss = '#38bdf8';
      return true;
    }
    if (m.variantItemId === 'accumulator') {
      out.key = 'gen:accum';
      out.iconKind = 'machine';
      out.machineType = 'generator';
      out.variantItemId = 'accumulator';
      out.accentCss = '#22d3ee';
      return true;
    }
    if (m.variantItemId === 'nuclear_reactor') {
      out.key = 'gen:nuclear';
      out.iconKind = 'machine';
      out.machineType = 'generator';
      out.variantItemId = 'nuclear_reactor';
      out.accentCss = '#34d399';
      return true;
    }
    if (
      (m.variantItemId === 'steam_engine' || m.variantItemId === 'steam_turbine') &&
      m.hasSteamConnection
    ) {
      if ((m.steamSupplyMw ?? 0) <= 0.001) {
        out.key = 'warn:nosteam';
        out.iconKind = 'warn_steam';
        out.accentCss = '#38bdf8';
        out.warn = true;
        return true;
      }
      out.key = 'fluid:steam';
      out.iconKind = 'fluid';
      out.variantItemId = 'steam';
      out.accentCss = CAPYTORIO_FLUID_SPECS.steam.cssColor;
      return true;
    }
    if (m.fuelTimer <= 0) {
      out.key = 'warn:nofuel';
      out.iconKind = 'warn_fuel';
      out.accentCss = '#f59e0b';
      out.warn = true;
      return true;
    }
  }
  if (m.type === 'drill') {
    if (m.variantItemId === 'offshore_pump') {
      out.key = 'fluid:water';
      out.iconKind = 'fluid';
      out.variantItemId = 'water';
      out.accentCss = CAPYTORIO_FLUID_SPECS.water.cssColor;
      return true;
    }
    const fp = engine.getMachineFootprint(m);
    const ore = engine.findFirstOreInMiningArea(
      m.gx,
      m.gz,
      fp.width,
      fp.height,
      m.variantItemId,
      m.variantItemId === 'pumpjack' ? 'oil' : 'solid'
    );
    if (!ore) {
      out.key = 'warn:noore';
      out.iconKind = 'warn_ore';
      out.accentCss = '#f59e0b';
      out.warn = true;
      return true;
    }
    populateAltBadgeForItem(ore.resource, 'drill', false, out);
    return true;
  }
  if (m.type === 'assembler' && m.recipeId) {
    const rec = RECIPE_BY_ID.get(m.recipeId);
    if (rec) {
      populateAltBadgeForItem(rec.result, 'asm', false, out);
      return true;
    }
  }
  if (m.type === 'furnace') {
    let outItem: string | null = null;
    for (const k in m.outputBuffer) {
      if ((m.outputBuffer[k] ?? 0) > 0) {
        outItem = k;
        break;
      }
    }
    if (!outItem) {
      for (const k in m.inputBuffer) {
        if ((m.inputBuffer[k] ?? 0) > 0) {
          const spec = getCapytorioSmeltSpec(k);
          if (spec) {
            outItem = spec.result;
            break;
          }
        }
      }
    }
    if (outItem) {
      populateAltBadgeForItem(outItem, 'furn', false, out);
      return true;
    }
    return false;
  }
  if (m.type === 'splitter') {
    const inP = m.splitterInputPriority ?? 'none';
    const outP = m.splitterOutputPriority ?? 'none';
    const filt = m.splitterFilterItem ?? null;
    if (!filt && inP === 'none' && outP === 'none') return false;
    if (filt) {
      populateAltBadgeForItem(filt, 'split', false, out);
      return true;
    }
    out.key = 'split:prio';
    out.iconKind = 'prio_split';
    out.accentCss = '#facc15';
    return true;
  }
  if (m.type === 'inserter') {
    if (!isCapytorioFunctionalInserter(m)) return false;
    const filters = m.inserterFilters;
    const hasFilters = Boolean(filters && filters.length > 0);
    const reach = getCapytorioInserterReach(m.variantItemId);
    const stackLim = m.inserterStackLimit ?? null;
    if (!hasFilters && reach < 2 && stackLim === null) return false;
    if (hasFilters && filters) {
      populateAltBadgeForItem(
        filters[0],
        'ins',
        m.inserterFilterMode === 'blacklist',
        out
      );
      return true;
    }
    out.key = reach === 2 ? 'ins:long' : 'ins:stack';
    out.iconKind = reach === 2 ? 'long_inserter' : 'stack_cap';
    out.accentCss = reach === 2 ? '#ef4444' : '#38bdf8';
    return true;
  }
  if (m.type === 'chest') {
    if (m.variantItemId === 'pipe') {
      engine.ensureFluidNetworkSynced();
      if (!engine.fluidNetwork.isPipeAltBadgeAnchor(m.id)) return false;
      const fluidId = engine.fluidNetwork.getPrimaryFluidIdForMachine(m.id);
      if (!fluidId) return false;
      out.key = `fluid:${fluidId}`;
      out.iconKind = 'fluid';
      out.variantItemId = fluidId;
      out.accentCss = CAPYTORIO_FLUID_SPECS[fluidId].cssColor;
      return true;
    }
    if (m.variantItemId === 'pipe_to_ground' || m.variantItemId === 'storage_tank') {
      engine.ensureFluidNetworkSynced();
      const fluidId = engine.fluidNetwork.getPrimaryFluidIdForMachine(m.id);
      if (!fluidId) return false;
      out.key = `fluid:${fluidId}`;
      out.iconKind = 'fluid';
      out.variantItemId = fluidId;
      out.accentCss = CAPYTORIO_FLUID_SPECS[fluidId].cssColor;
      return true;
    }
    if (m.variantItemId === 'pump') {
      engine.ensureFluidNetworkSynced();
      const fluidId = m.pumpFilterFluidId ?? engine.fluidNetwork.getActiveFluidIdForMachine(m.id);
      if (fluidId) {
        out.key = `fluid:${fluidId}`;
        out.iconKind = 'fluid';
        out.variantItemId = fluidId;
        out.accentCss = CAPYTORIO_FLUID_SPECS[fluidId].cssColor;
        return true;
      }
      out.key = 'pump:fluid';
      out.iconKind = 'water';
      out.accentCss = '#38bdf8';
      return true;
    }
    if (m.variantItemId === 'beeport') {
      out.key = 'beeport';
      out.iconKind = 'beeport';
      out.accentCss = '#fb923c';
      return true;
    }
    if (!isCapytorioStorageChest(m)) return false;
    let topItem: string | null = null;
    let topCount = 0;
    for (const k in m.outputBuffer) {
      const c = m.outputBuffer[k] ?? 0;
      if (c > topCount) {
        topCount = c;
        topItem = k;
      }
    }
    const limit = m.chestSlotLimit ?? null;
    if (!topItem && limit === null) return false;
    if (topItem) {
      populateAltBadgeForItem(topItem, 'chest', false, out);
      return true;
    }
    out.key = 'chest:cap';
    out.iconKind = 'chest_cap';
    out.accentCss = '#ef4444';
    return true;
  }
  if (m.type === 'lab') {
    if (m.variantItemId === 'beacon') {
      out.key = 'lab:beacon';
      out.iconKind = 'beacon';
      out.accentCss = '#22d3ee';
      return true;
    }
    if (m.variantItemId === 'radar') {
      out.key = 'lab:radar';
      out.iconKind = 'radar';
      out.accentCss = '#38bdf8';
      return true;
    }
    out.key = 'lab:sci';
    out.iconKind = 'lab_science';
    out.accentCss = '#a855f7';
    return true;
  }
  return false;
}

const REGISTERED_PLANET_MODEL_REGISTRIES: CapytorioPlanetModelRegistry[] = [];

export function registerCapytorioPlanetModelRegistry(registry: CapytorioPlanetModelRegistry): void {
  if (!REGISTERED_PLANET_MODEL_REGISTRIES.includes(registry)) {
    REGISTERED_PLANET_MODEL_REGISTRIES.push(registry);
  }
}

function hasRegisteredPlanetModel(variantItemId?: string): boolean {
  if (!variantItemId) return false;
  for (let i = 0; i < REGISTERED_PLANET_MODEL_REGISTRIES.length; i++) {
    if (REGISTERED_PLANET_MODEL_REGISTRIES[i].hasDedicatedModel(variantItemId)) return true;
  }
  return false;
}

export function resolveMachineMeshKey(
  type: CapytorioMachineType,
  variantItemId?: string,
  visualTheme: CapytorioVisualTheme = 'bio'
): string {
  if (
    variantItemId &&
    (DEDICATED_CAPYTORIO_VARIANT_MODELS.has(variantItemId) ||
      hasRegisteredPlanetModel(variantItemId) ||
      (visualTheme === 'bio' && isCapytorioBioDedicatedMeshKey(variantItemId)))
  ) {
    return variantItemId;
  }
  return type;
}

export function resolveMachineVisualScale(
  type: CapytorioMachineType,
  variantItemId: string | undefined,
  width: number,
  height: number,
  out: [number, number, number]
): void {
  if (
    type === 'splitter' ||
    variantItemId === 'burner_mining_drill' ||
    variantItemId === 'boiler' ||
    variantItemId === 'pump' ||
    variantItemId === 'locomotive' ||
    variantItemId === 'cargo_wagon' ||
    variantItemId === 'fluid_wagon' ||
    variantItemId === 'flamethrower_turret' ||
    variantItemId === 'rail_ramp' ||
    variantItemId === 'rail_support' ||
    variantItemId === 'rail_signal' ||
    variantItemId === 'rail_chain_signal' ||
    variantItemId === 'car' ||
    variantItemId === 'tank' ||
    variantItemId === 'capytron' ||
    variantItemId === 'flamethrower_turret' ||
    variantItemId === 'heat_exchanger' ||
    variantItemId === 'heating_tower' ||
    variantItemId === 'recycler' ||
    variantItemId === 'arithmetic_combinator' ||
    variantItemId === 'decider_combinator' ||
    variantItemId === 'constant_combinator' ||
    variantItemId === 'selector_combinator' ||
    variantItemId === 'power_switch' ||
    variantItemId === 'programmable_speaker' ||
    variantItemId === 'display_panel' ||
    variantItemId === 'rocket_silo' ||
    variantItemId === 'cargo_landing_pad' ||
    variantItemId === 'cargo_bay' ||
    variantItemId === 'landing_pad_unloading_bay' ||
    variantItemId === 'space_platform_hub' ||
    variantItemId === 'asteroid_collector' ||
    variantItemId === 'crusher' ||
    variantItemId === 'thruster' ||
    variantItemId === 'foundry' ||
    variantItemId === 'big_mining_drill' ||
    variantItemId === 'turbo_transport_belt' ||
    variantItemId === 'turbo_underground_belt' ||
    variantItemId === 'turbo_splitter' ||
    variantItemId === 'artillery_turret' ||
    variantItemId === 'artillery_wagon' ||
    variantItemId === 'lightning_rod' ||
    variantItemId === 'lightning_collector' ||
    variantItemId === 'electromagnetic_plant' ||
    variantItemId === 'tesla_turret' ||
    variantItemId === 'agricultural_tower' ||
    variantItemId === 'biochamber' ||
    variantItemId === 'stack_inserter' ||
    variantItemId === 'biolab' ||
    variantItemId === 'captive_sausage_dog_kennel' ||
    variantItemId === 'rocket_turret' ||
    variantItemId === 'cryogenic_plant' ||
    variantItemId === 'fusion_reactor' ||
    variantItemId === 'fusion_generator' ||
    variantItemId === 'railgun_turret'
  ) {
    // Constructed natively at exact local tile proportions
    out[0] = 1.0;
    out[1] = 1.0;
    out[2] = 1.0;
    return;
  }
  const baseFp = getCapytorioBaseFootprint(type, variantItemId);
  const bw = baseFp.width;
  const bh = baseFp.height;
  const axisScale = (tiles: number): number =>
    tiles >= 5 ? 4.72 : tiles === 4 ? 3.8 : tiles === 3 ? 2.86 : tiles === 2 ? 1.92 : 1.0;
  if (bw >= 5 || bh >= 5) {
    out[0] = axisScale(bw);
    out[1] = bw >= 5 && bh >= 5 ? 2.35 : 1.78;
    out[2] = axisScale(bh);
    return;
  }
  const span = Math.max(width, height, bw, bh);
  if (span >= 4) {
    out[0] = axisScale(bw);
    out[1] = 2.02;
    out[2] = axisScale(bh);
  } else if (span >= 3) {
    out[0] = axisScale(bw);
    out[1] = 1.72;
    out[2] = axisScale(bh);
  } else if (span === 2) {
    out[0] = axisScale(bw);
    out[1] = 1.44;
    out[2] = axisScale(bh);
  } else {
    out[0] = 1.0;
    out[1] = 1.0;
    out[2] = 1.0;
  }
}

function shouldMirrorFluidBuildingX(variantItemId?: string): boolean {
  return Boolean(
    variantItemId &&
      variantItemId !== 'burner_mining_drill' &&
      canCapytorioToolFlip(variantItemId) &&
      !isCapytorioInserterToolId(variantItemId)
  );
}

function syncAsymmetricBuildingFlip(group: THREE.Group, flipped: boolean): void {
  const chute = group.userData.asymmetricChute as THREE.Object3D | undefined;
  if (!chute) return;
  if (group.userData.appliedFlipped === flipped) return;
  group.userData.appliedFlipped = flipped;
  const sideSign = flipped ? 1 : -1;
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  chute.position.x = sideSign * halfTile;
  chute.updateMatrix();
  const mirrorPart = group.userData.asymmetricMirrorPart as THREE.Object3D | undefined;
  if (mirrorPart) {
    mirrorPart.position.x = -sideSign * (halfTile * 0.96);
    mirrorPart.updateMatrix();
  }
  const leftPart = group.userData.asymmetricLeftPart as THREE.Object3D | undefined;
  if (leftPart) {
    leftPart.visible = !flipped;
  }
  const rightPart = group.userData.asymmetricRightPart as THREE.Object3D | undefined;
  if (rightPart) {
    rightPart.visible = flipped;
  }
}

function dirToRotY(dir: CapytorioDirection): number {
  return -dir * (Math.PI * 0.5);
}

function hashTile(gx: number, gz: number): number {
  let h = (gx * 374761393 + gz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function mergeSimpleIndexedGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const partIdx = part.index;
    totalVerts += part.attributes.position.count;
    totalIndices += partIdx ? partIdx.count : part.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (let p = 0; p < parts.length; p++) {
    const g = parts[p];
    const posAttr = g.attributes.position;
    const normAttr = g.attributes.normal;
    const uvAttr = g.attributes.uv;
    positions.set(posAttr.array as Float32Array, vOffset * 3);
    if (normAttr) normals.set(normAttr.array as Float32Array, vOffset * 3);
    if (uvAttr) uvs.set(uvAttr.array as Float32Array, vOffset * 2);

    const gIdx = g.index;
    if (gIdx) {
      const idxArr = gIdx.array;
      for (let k = 0; k < idxArr.length; k++) {
        indices[iOffset + k] = idxArr[k] + vOffset;
      }
      iOffset += idxArr.length;
    } else {
      for (let k = 0; k < posAttr.count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += posAttr.count;
    }
    vOffset += posAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

function groundGeometryBottomAtZero(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  return geo;
}

/**
 * Sculpted 3-tier stratified 3D cliff escarpment block with angular geological rock faces,
 * recessed bedding strata ledges, flared buttress base (extends to y = -0.35 for gap-free
 * anchoring into slopes), overhanging cornice rim, and baked crevice/ledge vertex shading.
 * Normalized vertical span: `[0 .. 1]` (anchored base down to `-0.35`, crest top at `+1.0`).
 */
function createSculptedCliffEscarpmentGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfW = CAPYTORIO_TILE_SIZE * 0.62;

  // 1. Deeply anchored flared sedimentary base apron (buried below lower ground)
  const lower = new THREE.CylinderGeometry(halfW * 1.06, halfW * 1.38, 0.72, 9, 2, false);
  lower.rotateY(0.24);
  lower.translate(0, 0.08, 0.14);
  parts.push(lower);

  // 2. Craggy middle rock stratum shifted slightly outward toward exposed face (+Z)
  const mid = new THREE.CylinderGeometry(halfW * 0.96, halfW * 1.12, 0.42, 9, 2, false);
  mid.rotateY(0.58);
  mid.translate(0.08, 0.56, 0.06);
  parts.push(mid);

  // 3. Steeply beveled upper rocky cliff shoulder that tucks seamlessly beneath the elevated groundDeck rim
  const upper = new THREE.CylinderGeometry(halfW * 0.44, halfW * 1.04, 0.34, 9, 1, false);
  upper.rotateY(0.18);
  upper.translate(-0.04, 0.84, -0.04);
  parts.push(upper);

  // 4. Sculpted protruding angular rock buttresses along the exposed +Z escarpment wall
  const ribL = new THREE.DodecahedronGeometry(0.68, 1);
  ribL.scale(0.95, 1.05, 0.78);
  ribL.translate(-0.68, 0.36, 0.86);
  parts.push(ribL);

  const ribC = new THREE.DodecahedronGeometry(0.62, 1);
  ribC.scale(1.12, 0.88, 0.76);
  ribC.translate(0.06, 0.54, 0.92);
  parts.push(ribC);

  const ribR = new THREE.DodecahedronGeometry(0.64, 1);
  ribR.scale(0.92, 0.98, 0.74);
  ribR.translate(0.72, 0.30, 0.78);
  parts.push(ribR);

  const merged = mergeSimpleIndexedGeometries(parts);
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const angle = Math.atan2(vz, vx);
    const radial = Math.hypot(vx, vz);
    // Multi-frequency geological fracturing and horizontal sedimentary strata shelves
    const fracture =
      Math.sin(angle * 3.0 + vy * 6.4) * 0.13 +
      Math.cos(angle * 5.0 - vy * 4.1) * 0.09 +
      Math.sin(vx * 2.1 - vz * 1.9 + vy * 3.0) * 0.06;
    if (radial > 0.2) {
      const topTaper = vy > 0.88 ? 0.45 : 1.0;
      const scaleR = 1.0 + fracture * topTaper;
      pos.setX(i, vx * scaleR);
      pos.setZ(i, vz * scaleR);
    }

    // Stratified sedimentary color bands: darker recessed crevices, sunlit ochre/limestone ridges
    const h01 = Math.max(0, Math.min(1, (vy + 0.32) / 1.32));
    const strataWave = Math.sin(vy * 18.0 + fracture * 3.0);
    const strataBand = strataWave > 0.25 ? 1.08 : strataWave < -0.35 ? 0.76 : 0.94;
    const creviceAO = 0.58 + 0.42 * h01;
    const shade = Math.max(0.38, Math.min(1.12, creviceAO * strataBand));
    colArr[i * 3] = shade;
    colArr[i * 3 + 1] = shade * (0.95 + 0.04 * h01);
    colArr[i * 3 + 2] = shade * (0.88 + 0.05 * h01);
  }
  pos.needsUpdate = true;
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Weathered jagged rim-rock outcrop cluster placed sporadically along exposed cliff shoulders
 * to break up silhouettes organically while letting the continuous biome-textured groundDeck
 * form the seamless sunlit plateau top.
 */
function createSculptedCliffMesaCapGeometry(): THREE.BufferGeometry {
  const c1 = new THREE.DodecahedronGeometry(0.58, 1);
  c1.scale(1.32, 0.54, 0.92);
  c1.translate(-0.24, 0.12, 0.12);

  const c2 = new THREE.DodecahedronGeometry(0.46, 1);
  c2.scale(1.15, 0.62, 0.88);
  c2.translate(0.48, 0.15, -0.06);

  const c3 = new THREE.DodecahedronGeometry(0.36, 0);
  c3.scale(1.25, 0.46, 1.05);
  c3.translate(0.08, 0.08, 0.44);

  const merged = mergeSimpleIndexedGeometries([c1, c2, c3]);
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      1.0 +
      Math.sin(vx * 3.7 + vz * 2.9) * 0.08 +
      Math.cos(vy * 5.3 - vx * 2.1) * 0.06;
    pos.setX(i, vx * n);
    pos.setZ(i, vz * n);
    const topBoost = Math.max(0, Math.min(1, (vy + 0.15) / 0.55));
    const shade = 0.68 + 0.36 * topBoost;
    colArr[i * 3] = shade;
    colArr[i * 3 + 1] = shade * 0.97;
    colArr[i * 3 + 2] = shade * 0.92;
  }
  pos.needsUpdate = true;
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Clustered angular talus boulders and fallen rock scree nestled at the exposed lower foot
 * of outward-facing cliff walls.
 */
function createSculptedCliffScreeGeometry(): THREE.BufferGeometry {
  const b1 = new THREE.DodecahedronGeometry(0.42, 0);
  b1.scale(1.25, 0.68, 1.05);
  b1.translate(-0.55, 0.16, 0.08);
  const b2 = new THREE.DodecahedronGeometry(0.32, 0);
  b2.scale(1.12, 0.62, 1.18);
  b2.translate(0.46, 0.12, 0.22);
  const b3 = new THREE.DodecahedronGeometry(0.24, 0);
  b3.scale(1.3, 0.54, 0.92);
  b3.translate(0.05, 0.09, -0.18);
  const merged = mergeSimpleIndexedGeometries([b1, b2, b3]);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Industrial steel conveyor scoop bucket (`U`-shaped elevator flight with back wall, bottom
 * cradle lip, left/right side cheeks, and center lane divider) that sprouts and grows out of
 * uphill belts as miner pits deepen and ramps get steeper.
 * Oriented so `-Z` is forward uphill travel direction and `y = 0` sits flush on `BELT_SURFACE_Y`.
 */
function createBeltBucketScoopGeometry(): THREE.BufferGeometry {
  const bucketW = CAPYTORIO_TILE_SIZE * 0.74;
  const backWall = new THREE.BoxGeometry(bucketW, 0.42, 0.075);
  backWall.rotateX(-0.22);
  backWall.translate(0, 0.20, 0.12);

  const bottomScoop = new THREE.BoxGeometry(bucketW, 0.045, 0.34);
  bottomScoop.translate(0, 0.024, -0.02);

  const cheekL = new THREE.BoxGeometry(0.065, 0.34, 0.34);
  cheekL.translate(-bucketW * 0.5 + 0.032, 0.17, -0.01);

  const cheekR = new THREE.BoxGeometry(0.065, 0.34, 0.34);
  cheekR.translate(bucketW * 0.5 - 0.032, 0.17, -0.01);

  const midRib = new THREE.BoxGeometry(0.05, 0.28, 0.30);
  midRib.translate(0, 0.14, 0.0);

  const frontLip = new THREE.BoxGeometry(bucketW, 0.09, 0.055);
  frontLip.translate(0, 0.065, -0.17);

  const merged = mergeSimpleIndexedGeometries([
    backWall,
    bottomScoop,
    cheekL,
    cheekR,
    midRib,
    frontLip,
  ]);
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    if (vy > 0.31) {
      colArr[i * 3] = 0.98;
      colArr[i * 3 + 1] = 0.78;
      colArr[i * 3 + 2] = 0.18;
    } else {
      const shade = 0.42 + vy * 0.55;
      colArr[i * 3] = shade * 0.92;
      colArr[i * 3 + 1] = shade * 0.96;
      colArr[i * 3 + 2] = shade * 1.04;
    }
  }
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Procedural beveled toothed spur gear lying flat around the Y axis (centered at y = 0).
 */
function createSpurGearGeometry(
  teeth: number,
  outerR: number,
  rootR: number,
  holeR: number,
  depth: number
): THREE.BufferGeometry {
  const step = (Math.PI * 2) / teeth;
  const s = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.2;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.68;
    const a4 = a0 + step * 0.8;
    if (i === 0) s.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    else s.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    s.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    s.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    s.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    s.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  s.closePath();
  if (holeR > 0.01) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  const gearBody = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: Math.min(0.02, depth * 0.16),
    bevelSize: Math.min(0.016, (outerR - rootR) * 0.16),
    bevelSegments: 1,
  });
  gearBody.rotateX(Math.PI * 0.5);
  gearBody.translate(0, depth * 0.5, 0);

  const hub = new THREE.CylinderGeometry(
    Math.max(holeR + 0.05, rootR * 0.42),
    Math.max(holeR + 0.06, rootR * 0.48),
    depth * 1.45,
    10
  );
  return mergeSimpleIndexedGeometries([gearBody, hub]);
}

/**
 * Chamfered industrial hull block standing upright along Y, centered at (0, 0, 0).
 */
function createChamferedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  chamfer: number
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const c = Math.min(chamfer, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + c, -hd);
  s.lineTo(hw - c, -hd);
  s.lineTo(hw, -hd + c);
  s.lineTo(hw, hd - c);
  s.lineTo(hw - c, hd);
  s.lineTo(-hw + c, hd);
  s.lineTo(-hw, hd - c);
  s.lineTo(-hw, -hd + c);
  s.closePath();
  const bevel = Math.min(0.035, height * 0.12, c * 0.6);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.04, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cy = (geo.boundingBox.min.y + geo.boundingBox.max.y) * 0.5;
    geo.translate(0, -cy, 0);
  }
  return geo;
}

function createBrushedSteelTexture(
  baseHex: string,
  streakHex: string,
  seamHex: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle multi-tone mottled industrial patina across each plate
  for (let i = 0; i < 64; i++) {
    const x = (i * 53 + (i % 7) * 19) % 256;
    const y = (i * 97 + (i % 5) * 23) % 256;
    const r = 14 + (i % 24);
    ctx.fillStyle = i % 2 === 0 ? seamHex : streakHex;
    ctx.globalAlpha = i % 2 === 0 ? 0.06 : 0.04;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine directional brushed-metal streaks (both bright grain and dark micro-scratches)
  for (let i = 0; i < 560; i++) {
    const x = (i * 73) % 256;
    const y = (i * 197 + (i % 7) * 11) % 256;
    const w = 16 + ((i * 29) % 54);
    ctx.fillStyle = i % 3 === 0 ? seamHex : streakHex;
    ctx.globalAlpha = i % 3 === 0 ? 0.09 + (i % 4) * 0.02 : 0.06 + (i % 5) * 0.018;
    ctx.fillRect(x, y, w, i % 5 === 0 ? 1.5 : 1);
  }
  ctx.globalAlpha = 1;

  // 2x2 beveled industrial steel plates with recessed grime halo & highlight lip
  const panels = [
    [0, 0],
    [128, 0],
    [0, 128],
    [128, 128],
  ];
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    // Soft ambient-occlusion shadow inside each seam edge
    const edgeGradTop = ctx.createLinearGradient(px, py, px, py + 12);
    edgeGradTop.addColorStop(0, 'rgba(9, 13, 21, 0.24)');
    edgeGradTop.addColorStop(1, 'rgba(9, 13, 21, 0)');
    ctx.fillStyle = edgeGradTop;
    ctx.fillRect(px + 2, py + 2, 124, 10);

    const edgeGradBot = ctx.createLinearGradient(px, py + 128, px, py + 116);
    edgeGradBot.addColorStop(0, 'rgba(9, 13, 21, 0.28)');
    edgeGradBot.addColorStop(1, 'rgba(9, 13, 21, 0)');
    ctx.fillStyle = edgeGradBot;
    ctx.fillRect(px + 2, py + 116, 124, 10);

    // Subtle brushed highlight bevel along upper-left edge
    ctx.strokeStyle = streakHex;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 3, py + 124);
    ctx.lineTo(px + 3, py + 3);
    ctx.lineTo(px + 124, py + 3);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Deep plate seam grooves
  ctx.strokeStyle = seamHex;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(1.25, 1.25, 253.5, 253.5);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  // Recessed rivet bolts with dark washers and subtle specular crown
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    const pts = [
      [px + 12, py + 12],
      [px + 116, py + 12],
      [px + 12, py + 116],
      [px + 116, py + 116],
    ];
    for (let r = 0; r < pts.length; r++) {
      ctx.fillStyle = 'rgba(9, 13, 21, 0.42)';
      ctx.beginPath();
      ctx.arc(pts[r][0] + 0.8, pts[r][1] + 0.8, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = seamHex;
      ctx.beginPath();
      ctx.arc(pts[r][0], pts[r][1], 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = streakHex;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(pts[r][0] - 0.8, pts[r][1] - 0.8, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createPaintedEnamelOverlayTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Neutral-bright satin enamel base multiplied cleanly by machine accent colors
  ctx.fillStyle = '#dde2e8';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle powder-coat micro-stipple & brushed wear grain
  for (let i = 0; i < 650; i++) {
    const x = (i * 83 + (i % 7) * 13) % 256;
    const y = (i * 157 + (i % 5) * 17) % 256;
    const v = i % 3 === 0 ? 196 + (i % 18) : 226 + (i % 20);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(x, y, i % 4 === 0 ? 18 : 3, 2);
  }
  ctx.globalAlpha = 1;

  // Soft panel seam shading (2x2 riveted enameled hull plates)
  const panels = [
    [0, 0],
    [128, 0],
    [0, 128],
    [128, 128],
  ];
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    // Subtle dark recessed edge shadow
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.24)';
    ctx.lineWidth = 3;
    ctx.strokeRect(px + 1.5, py + 1.5, 125, 125);
    // Faint warm-white highlight along upper bevel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 123);
    ctx.lineTo(px + 4, py + 4);
    ctx.lineTo(px + 123, py + 4);
    ctx.stroke();

    // Painted corner fasteners
    const pts = [
      [px + 12, py + 12],
      [px + 116, py + 12],
      [px + 12, py + 116],
      [px + 116, py + 116],
    ];
    for (let r = 0; r < pts.length; r++) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.beginPath();
      ctx.arc(pts[r][0] + 0.6, pts[r][1] + 0.6, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.beginPath();
      ctx.arc(pts[r][0] - 0.6, pts[r][1] - 0.6, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createIndustrialPlateBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#848484';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle brushed metal micro-grain
  for (let i = 0; i < 480; i++) {
    const x = (i * 89) % 256;
    const y = (i * 151) % 256;
    const v = 108 + ((i * 23) % 44);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 20 + (i % 36), 1.2);
  }

  // Subtle raised plate bevel framing recessed seams
  const panels = [
    [0, 0],
    [128, 0],
    [0, 128],
    [128, 128],
  ];
  ctx.strokeStyle = '#9c9c9c';
  ctx.lineWidth = 2;
  for (let p = 0; p < panels.length; p++) {
    ctx.strokeRect(panels[p][0] + 4, panels[p][1] + 4, 120, 120);
  }

  // Deep recessed plate seams
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(1.5, 1.5, 253, 253);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  // Raised dome rivet bumps with recessed washer moat
  for (let p = 0; p < panels.length; p++) {
    const [px, py] = panels[p];
    const pts = [
      [px + 12, py + 12],
      [px + 116, py + 12],
      [px + 12, py + 116],
      [px + 116, py + 116],
    ];
    for (let r = 0; r < pts.length; r++) {
      ctx.fillStyle = '#404040';
      ctx.beginPath();
      ctx.arc(pts[r][0], pts[r][1], 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e2e2';
      ctx.beginPath();
      ctx.arc(pts[r][0], pts[r][1], 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHazardStripeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 256);

  // Bold 45-degree black industrial warning stripes
  ctx.fillStyle = '#1e293b';
  const stripeW = 32;
  for (let offset = -256; offset < 512; offset += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + stripeW, 0);
    ctx.lineTo(offset + stripeW - 256, 256);
    ctx.lineTo(offset - 256, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle industrial wear speckles
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 160; i++) {
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 3, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.anisotropy = 4;
  return tex;
}

function createKilnBrickTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Dark mortar base
  ctx.fillStyle = '#292524';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rowH = 256 / rows;
  const colW = 256 / cols;
  const brickTones = ['#6b5c52', '#78665a', '#5e524b', '#826b5c', '#63564e'];

  for (let r = 0; r < rows; r++) {
    const xShift = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + xShift;
      const by = r * rowH;
      const tone = brickTones[(r * 7 + c * 3 + 12) % brickTones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(bx + 2.5, by + 2.5, colW - 5, rowH - 5);
      // Warm kiln-fired top highlight
      ctx.fillStyle = 'rgba(255, 224, 190, 0.10)';
      ctx.fillRect(bx + 3, by + 3, colW - 6, 4);
      // Soot shading along lower edge
      ctx.fillStyle = 'rgba(18, 14, 12, 0.18)';
      ctx.fillRect(bx + 3, by + rowH - 7, colW - 6, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  return tex;
}

function createKilnBrickBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Recessed mortar joints
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rowH = 256 / rows;
  const colW = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const xShift = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + xShift;
      const by = r * rowH;
      const shade = 188 + ((r * 13 + c * 17 + 40) % 36);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createFactorioBeltSurfaceTexture(
  chevronHex: string,
  chevronHighlightHex: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep vulcanized charcoal-slate rubber conveyor base (high contrast for both Coal and metallic items)
  ctx.fillStyle = '#353c47';
  ctx.fillRect(0, 0, 512, 512);

  // Two distinct parallel belt track lanes (Left Lane 26..236, Right Lane 276..486)
  ctx.fillStyle = '#2b313b';
  ctx.fillRect(26, 0, 210, 512);
  ctx.fillRect(276, 0, 210, 512);

  // Subtle worn center tracks inside each lane
  ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.fillRect(72, 0, 118, 512);
  ctx.fillRect(322, 0, 118, 512);

  // Fine rubber grain speckles across belt lanes
  for (let i = 0; i < 480; i++) {
    const lx = i % 2 === 0 ? 30 + ((i * 53) % 200) : 280 + ((i * 53) % 200);
    const ly = (i * 137) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(15, 23, 42, 0.25)' : 'rgba(203, 213, 225, 0.07)';
    ctx.fillRect(lx, ly, 3, 2);
  }

  // Recessed dark center spine groove & dark steel outer flange channels
  ctx.fillStyle = '#171c24';
  ctx.fillRect(239, 0, 34, 512);
  ctx.fillRect(0, 0, 22, 512);
  ctx.fillRect(490, 0, 22, 512);

  // Center brushed-steel divider seam down center
  ctx.fillStyle = '#526074';
  ctx.fillRect(252, 0, 8, 512);

  // Tactile Factorio conveyor tread cross-slats & compact edge ticks (8 seamless repeats per tile)
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    ctx.fillStyle = '#1a2029';
    ctx.fillRect(22, y, 217, 6);
    ctx.fillRect(273, y, 217, 6);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.11)';
    ctx.fillRect(22, y + 6, 217, 2);
    ctx.fillRect(273, y + 6, 217, 2);
    // Subtle dark shadow before next slat
    ctx.fillStyle = 'rgba(9, 13, 21, 0.18)';
    ctx.fillRect(22, y + 58, 217, 6);
    ctx.fillRect(273, y + 58, 217, 6);

    // Compact Factorio tier-colored edge ticks along outer belt lip
    ctx.fillStyle = chevronHex;
    ctx.fillRect(4, y + 18, 11, 20);
    ctx.fillRect(497, y + 18, 11, 20);
  }

  // Crisp Factorio-style chevrons (8 per tile repeat) pointing forward toward y=0 (-Z / curve tangent)
  const drawChevron = (cx: number, cy: number, halfW: number, height: number, thick: number) => {
    ctx.fillStyle = 'rgba(9, 13, 21, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - height * 0.5 + 3);
    ctx.lineTo(cx + halfW, cy + height * 0.35 + 3);
    ctx.lineTo(cx + halfW, cy + height * 0.35 + thick + 3);
    ctx.lineTo(cx, cy - height * 0.5 + thick + 3);
    ctx.lineTo(cx - halfW, cy + height * 0.35 + thick + 3);
    ctx.lineTo(cx - halfW, cy + height * 0.35 + 3);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = chevronHex;
    ctx.beginPath();
    ctx.moveTo(cx, cy - height * 0.5);
    ctx.lineTo(cx + halfW, cy + height * 0.35);
    ctx.lineTo(cx + halfW, cy + height * 0.35 + thick);
    ctx.lineTo(cx, cy - height * 0.5 + thick);
    ctx.lineTo(cx - halfW, cy + height * 0.35 + thick);
    ctx.lineTo(cx - halfW, cy + height * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = chevronHighlightHex;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };

  for (let rep = 0; rep < 8; rep++) {
    const cy = rep * 64 + 32;
    drawChevron(131, cy, 38, 22, 10);
    drawChevron(381, cy, 38, 22, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  return tex;
}

function createFactorioBeltBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#929292';
  ctx.fillRect(0, 0, 256, 256);

  // Recessed center divider channel & outer edges
  ctx.fillStyle = '#2d2d2d';
  ctx.fillRect(119, 0, 18, 256);
  ctx.fillRect(0, 0, 11, 256);
  ctx.fillRect(245, 0, 11, 256);

  // Raised ribbed slats matching the 8x repeat of the belt albedo
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    ctx.fillStyle = '#2c2c2c';
    ctx.fillRect(11, y, 108, 4);
    ctx.fillRect(137, y, 108, 4);
    ctx.fillStyle = '#bdbdbd';
    ctx.fillRect(11, y + 4, 108, 3);
    ctx.fillRect(137, y + 4, 108, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  return tex;
}

/**
 * Procedural 90° Factorio curved belt ribbon deck whose UV.x spans cross-section [0..1]
 * and UV.y spans true center-arc distance divided by CAPYTORIO_TILE_SIZE so scroll velocity
 * matches Straight belts 1:1 in world m/s.
 */
function createCurvedBeltDeckGeometry(
  side: 'left' | 'right',
  halfWidth: number,
  yHeight: number
): THREE.BufferGeometry {
  const segs = 14;
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  const rCenter = halfTile;
  const rInner = Math.max(0.12, rCenter - halfWidth);
  const rOuter = rCenter + halfWidth;
  const pivotX = side === 'left' ? -halfTile : halfTile;
  const pivotZ = -halfTile;
  const vMax = (Math.PI * 0.5 * rCenter) / CAPYTORIO_TILE_SIZE; // ~0.7854

  const vertCount = (segs + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(segs * 6);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0 (side entrance) -> 1 (-Z exit)
    const theta = (1 - t) * (Math.PI * 0.5);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const vCoord = t * vMax;

    // U = 0 (left track), U = 1 (right track)
    const rU0 = side === 'left' ? rInner : rOuter;
    const rU1 = side === 'left' ? rOuter : rInner;

    const x0 = side === 'left' ? pivotX + rU0 * cosT : pivotX - rU0 * cosT;
    const z0 = pivotZ + rU0 * sinT;
    const x1 = side === 'left' ? pivotX + rU1 * cosT : pivotX - rU1 * cosT;
    const z1 = pivotZ + rU1 * sinT;

    const vi = i * 2;
    positions[vi * 3] = x0;
    positions[vi * 3 + 1] = yHeight;
    positions[vi * 3 + 2] = z0;
    normals[vi * 3] = 0;
    normals[vi * 3 + 1] = 1;
    normals[vi * 3 + 2] = 0;
    uvs[vi * 2] = 0;
    uvs[vi * 2 + 1] = vCoord;

    positions[(vi + 1) * 3] = x1;
    positions[(vi + 1) * 3 + 1] = yHeight;
    positions[(vi + 1) * 3 + 2] = z1;
    normals[(vi + 1) * 3] = 0;
    normals[(vi + 1) * 3 + 1] = 1;
    normals[(vi + 1) * 3 + 2] = 0;
    uvs[(vi + 1) * 2] = 1;
    uvs[(vi + 1) * 2 + 1] = vCoord;

    if (i < segs) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      const ii = i * 6;
      // Both 'left' and 'right' parameterizations keep (b - a) x (c - a) pointing +Y (upward).
      indices[ii] = a;
      indices[ii + 1] = b;
      indices[ii + 2] = c;
      indices[ii + 3] = c;
      indices[ii + 4] = b;
      indices[ii + 5] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function createCurvedArcBandGeometry(
  side: 'left' | 'right',
  radiusCenter: number,
  bandWidth: number,
  yBottom: number,
  yTop: number
): THREE.BufferGeometry {
  const segs = 14;
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  const pivotX = side === 'left' ? -halfTile : halfTile;
  const pivotZ = -halfTile;
  const rMin = Math.max(0.05, radiusCenter - bandWidth * 0.5);
  const rMax = radiusCenter + bandWidth * 0.5;
  // Ordering rA -> rB mirrors left/right identically to createCurvedBeltDeckGeometry so
  // every face shares identical CCW outward winding for both 'left' and 'right' curves.
  const rA = side === 'left' ? rMin : rMax;
  const rB = side === 'left' ? rMax : rMin;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    u0: number, v0: number, u1: number, v1: number
  ) => {
    const base = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(u0, v0, u1, v0, u0, v1, u1, v1);
    indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  };

  const ptX = (r: number, cosT: number) => (side === 'left' ? pivotX + r * cosT : pivotX - r * cosT);
  const ptZ = (r: number, sinT: number) => pivotZ + r * sinT;

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const theta0 = (1 - t0) * (Math.PI * 0.5);
    const theta1 = (1 - t1) * (Math.PI * 0.5);
    const c0 = Math.cos(theta0);
    const s0 = Math.sin(theta0);
    const c1 = Math.cos(theta1);
    const s1 = Math.sin(theta1);

    const ax0 = ptX(rA, c0);
    const az0 = ptZ(rA, s0);
    const bx0 = ptX(rB, c0);
    const bz0 = ptZ(rB, s0);
    const ax1 = ptX(rA, c1);
    const az1 = ptZ(rA, s1);
    const bx1 = ptX(rB, c1);
    const bz1 = ptZ(rB, s1);

    // Top face (+Y)
    pushQuad(ax0, yTop, az0, bx0, yTop, bz0, ax1, yTop, az1, bx1, yTop, bz1, 0, 1, 0, 0, t0, 1, t1);
    // Bottom face (-Y)
    pushQuad(ax0, yBottom, az0, ax1, yBottom, az1, bx0, yBottom, bz0, bx1, yBottom, bz1, 0, -1, 0, 0, t0, 1, t1);

    // Radial wall normals at midpoint angle
    const thetaMid = (theta0 + theta1) * 0.5;
    const cm = Math.cos(thetaMid);
    const sm = Math.sin(thetaMid);
    // Outward radial unit vector from pivot
    const radOutX = side === 'left' ? cm : -cm;
    const radOutZ = sm;
    // Wall along rB: outward for 'left' (rMax), inward toward pivot for 'right' (rMin)
    const nBx = side === 'left' ? radOutX : -radOutX;
    const nBz = side === 'left' ? radOutZ : -radOutZ;
    pushQuad(bx0, yTop, bz0, bx0, yBottom, bz0, bx1, yTop, bz1, bx1, yBottom, bz1, nBx, 0, nBz, 0, t0, 1, t1);
    // Wall along rA: inward toward pivot for 'left' (rMin), outward for 'right' (rMax)
    const nAx = -nBx;
    const nAz = -nBz;
    pushQuad(ax0, yTop, az0, ax1, yTop, az1, ax0, yBottom, az0, ax1, yBottom, az1, nAx, 0, nAz, 0, t0, 1, t1);

    // Start cap at t = 0 (theta = PI/2, facing backward away from arc entry)
    if (i === 0) {
      const capNx = side === 'left' ? -1 : 1;
      pushQuad(ax0, yTop, az0, ax0, yBottom, az0, bx0, yTop, bz0, bx0, yBottom, bz0, capNx, 0, 0, 0, 0, 1, 1);
    }
    // Exit cap at t = 1 (theta = 0, facing -Z exit)
    if (i === segs - 1) {
      pushQuad(ax1, yTop, az1, bx1, yTop, bz1, ax1, yBottom, az1, bx1, yBottom, bz1, 0, 0, -1, 0, 0, 1, 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

const UNDERGROUND_RAMP_DROP_M = 0.96;
const UNDERGROUND_RAMP_SLOPE_RAD = Math.atan2(UNDERGROUND_RAMP_DROP_M, 1.6);

/**
 * Evaluates vertical offset and pitch angle `[yOffsetM, pitchRad]` for an item riding along an
 * underground belt entrance (`'input'`) or exit (`'output'`) tile (zero allocations).
 * - Entrance (`'input'`): flat open belt `p ∈ [0, 0.24]`, descending ramp `p ∈ [0.24, 0.88]`, deep shaft `p > 0.88`.
 * - Exit (`'output'`): deep shaft `p < 0.12`, ascending ramp `p ∈ [0.12, 0.76]`, flat open belt `p ∈ [0.76, 1.0]`.
 */
export function evalUndergroundBeltItemRampPose(
  role: 'input' | 'output',
  progress: number,
  outOffsetPitch: [number, number]
): void {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  if (role === 'input') {
    if (p <= 0.24) {
      outOffsetPitch[0] = 0;
      outOffsetPitch[1] = 0;
      return;
    }
    if (p >= 0.88) {
      outOffsetPitch[0] = -UNDERGROUND_RAMP_DROP_M;
      outOffsetPitch[1] = -UNDERGROUND_RAMP_SLOPE_RAD * 0.5;
      return;
    }
    const t = (p - 0.24) / (0.88 - 0.24);
    outOffsetPitch[0] = -t * UNDERGROUND_RAMP_DROP_M;
    // Smooth hinge blend near entry lip so items tip cleanly onto the descending ramp
    const hinge = t < 0.12 ? t / 0.12 : 1.0;
    outOffsetPitch[1] = -UNDERGROUND_RAMP_SLOPE_RAD * hinge;
    return;
  }

  // Exit ('output')
  if (p <= 0.12) {
    outOffsetPitch[0] = -UNDERGROUND_RAMP_DROP_M;
    outOffsetPitch[1] = UNDERGROUND_RAMP_SLOPE_RAD * 0.5;
    return;
  }
  if (p >= 0.76) {
    outOffsetPitch[0] = 0;
    outOffsetPitch[1] = 0;
    return;
  }
  const t = (p - 0.12) / (0.76 - 0.12);
  outOffsetPitch[0] = (t - 1.0) * UNDERGROUND_RAMP_DROP_M;
  const hinge = t > 0.88 ? (1.0 - t) / 0.12 : 1.0;
  outOffsetPitch[1] = UNDERGROUND_RAMP_SLOPE_RAD * hinge;
}

/**
 * Builds an upward-facing conveyor belt strip from `(zRear, yRear)` forward toward `(zFront, yFront)`
 * (`zRear > zFront`, traveling toward `-Z`) with continuous scrolling UVs matching `beltDeckGeo`.
 */
function createConveyorDeckStripGeometry(
  width: number,
  zRear: number,
  yRear: number,
  zFront: number,
  yFront: number,
  vStart: number = 0
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const dz = zFront - zRear; // < 0
  const dy = yFront - yRear;
  const len = Math.hypot(dz, dy);
  const invLen = len > 1e-6 ? 1 / len : 1;
  const ny = -dz * invLen;
  const nz = dy * invLen;
  const vEnd = vStart + len / CAPYTORIO_TILE_SIZE;

  const positions = new Float32Array([
    -hw, yRear, zRear,
    hw, yRear, zRear,
    -hw, yFront, zFront,
    hw, yFront, zFront,
  ]);
  const normals = new Float32Array([
    0, ny, nz,
    0, ny, nz,
    0, ny, nz,
    0, ny, nz,
  ]);
  const uvs = new Float32Array([
    0, vStart,
    1, vStart,
    0, vEnd,
    1, vEnd,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  return geo;
}

/**
 * Builds a trapezoidal vertical cheek wall extruded along X (`thickness`), spanning `(z0..z1)`
 * from `y = 0` up to `(y0, y1)` so the underground belt hood slopes cleanly into the ground.
 */
function createSlopedCheekWallGeometry(
  xCenter: number,
  thickness: number,
  zA: number,
  yA: number,
  zB: number,
  yB: number
): THREE.BufferGeometry {
  // Shape in 2D (xShape = z, yShape = y), then rotateY(-PI/2) so +xShape -> +Z and +zExtrude -> -X
  const minZ = Math.min(zA, zB);
  const maxZ = Math.max(zA, zB);
  const yAtMinZ = zA < zB ? yA : yB;
  const yAtMaxZ = zA < zB ? yB : yA;
  const shape = new THREE.Shape();
  shape.moveTo(minZ, 0);
  shape.lineTo(maxZ, 0);
  shape.lineTo(maxZ, yAtMaxZ);
  shape.lineTo(minZ, yAtMinZ);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 1,
  });
  // Center extrusion depth around 0, rotate so shape-X maps to world +Z and extrude-Z maps to world X
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.translate(xCenter, 0, 0);
  return geo;
}

function createLushMeadowGrassTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Neutral-warm textured turf base multiplied by per-vertex biome colors
  // (keeps emerald meadow rich and sunlit sand / turquoise shores vibrant)
  ctx.fillStyle = '#dde3d5';
  ctx.fillRect(0, 0, 512, 512);

  // Soft multi-scale organic moss & clover dapples (wrapped seamlessly across edges)
  for (let i = 0; i < 140; i++) {
    const x = (i * 139 + (i % 9) * 29) % 512;
    const y = (i * 251 + (i % 7) * 31) % 512;
    const rad = 16 + ((i * 19) % 34);
    const tone = i % 3 === 0 ? 'rgba(154, 174, 138, 0.28)' : i % 3 === 1 ? 'rgba(242, 246, 224, 0.24)' : 'rgba(138, 152, 118, 0.22)';
    ctx.fillStyle = tone;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * 512;
        const py = y + oy * 512;
        if (px + rad >= 0 && px - rad <= 512 && py + rad >= 0 && py - rad <= 512) {
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Earthy micro-soil & stone speckles for natural tactile depth
  for (let i = 0; i < 1100; i++) {
    const x = (i * 173 + (i % 11) * 19) % 512;
    const y = (i * 293 + (i % 13) * 17) % 512;
    ctx.fillStyle = i % 4 === 0 ? 'rgba(104, 108, 86, 0.28)' : 'rgba(164, 176, 146, 0.26)';
    ctx.fillRect(x, y, 3 + (i % 3), 2 + (i % 3));
  }

  // Layered organic grass-blade tufts (directional curved micro-strokes)
  ctx.lineCap = 'round';
  for (let i = 0; i < 2400; i++) {
    const x = (i * 197 + (i % 7) * 13) % 512;
    const y = (i * 331 + (i % 5) * 19) % 512;
    const h = 5 + (i % 7);
    const lean = ((i % 5) - 2) * 1.4;
    ctx.strokeStyle =
      i % 5 === 0
        ? 'rgba(244, 248, 226, 0.42)'
        : i % 3 === 0
          ? 'rgba(116, 140, 102, 0.38)'
          : 'rgba(182, 200, 162, 0.36)';
    ctx.lineWidth = i % 4 === 0 ? 1.8 : 1.25;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lean, y - h);
    ctx.stroke();
  }

  // Subtle sunlit wildflower & clover pinpoint flecks
  for (let i = 0; i < 44; i++) {
    const x = (i * 227 + 41) % 496 + 8;
    const y = (i * 359 + 73) % 496 + 8;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 250, 214, 0.55)' : 'rgba(255, 255, 242, 0.42)';
    ctx.beginPath();
    ctx.arc(x, y, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ultra-subtle tile alignment edge & corner surveyor ticks (keeps placement crisp without graph-paper clutter)
  ctx.strokeStyle = 'rgba(20, 34, 18, 0.075)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 510, 510);

  ctx.fillStyle = 'rgba(20, 38, 18, 0.22)';
  ctx.fillRect(0, 0, 16, 3);
  ctx.fillRect(0, 0, 3, 16);
  ctx.fillRect(496, 0, 16, 3);
  ctx.fillRect(509, 0, 3, 16);
  ctx.fillRect(0, 509, 16, 3);
  ctx.fillRect(0, 496, 3, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(TERRAIN_DECK_BASE_TILES, TERRAIN_DECK_BASE_TILES);
  tex.offset.set(0.5, 0.5);
  tex.anisotropy = 8;
  return tex;
}

function createDeckBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#7e7e7e';
  ctx.fillRect(0, 0, 256, 256);

  // Soft mound/clump height undulation
  for (let i = 0; i < 90; i++) {
    const x = (i * 71) % 256;
    const y = (i * 149) % 256;
    const r = 8 + (i % 16);
    const v = i % 2 === 0 ? 150 : 104;
    ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp turf blade micro-relief
  for (let i = 0; i < 2000; i++) {
    const x = (i * 113) % 256;
    const y = (i * 211) % 256;
    const g = 74 + ((i * 41) % 118);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, y, 2, 4);
  }
  ctx.strokeStyle = '#686868';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, 254, 254);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(TERRAIN_DECK_BASE_TILES, TERRAIN_DECK_BASE_TILES);
  tex.offset.set(0.5, 0.5);
  return tex;
}

function createDeckRoughnessTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // High-matte velvety grass (0.86..0.99 roughness variation so ground never looks plastic)
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = (i * 97) % 256;
    const y = (i * 181) % 256;
    const g = 216 + ((i * 29) % 38);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, y, 4 + (i % 6), 4 + (i % 6));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(TERRAIN_DECK_BASE_TILES, TERRAIN_DECK_BASE_TILES);
  tex.offset.set(0.5, 0.5);
  return tex;
}

function createWaterRippleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#c8ecfa';
  ctx.fillRect(0, 0, 256, 256);

  // Seamless periodic multi-directional water ripples & subtle sunlit caustics (neutral-bright so vertexColors tint cleanly)
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const w1 = Math.sin(u * 4 + Math.cos(v * 3) * 1.1);
      const w2 = Math.cos(v * 5 + Math.sin(u * 3 - v * 2) * 0.9);
      const w3 = Math.sin((u * 6 - v * 5) + Math.sin(u * 2) * 0.7);
      const wave = w1 * 0.4 + w2 * 0.35 + w3 * 0.25;
      const glint = Math.pow(Math.max(0, wave), 2.2);
      const r = Math.min(255, Math.round(182 + wave * 18 + glint * 54));
      const g = Math.min(255, Math.round(218 + wave * 14 + glint * 36));
      const b = Math.min(255, Math.round(234 + wave * 10 + glint * 21));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = 4;
  return tex;
}

export class Capytorio3DRenderer {
  public readonly root = new THREE.Group();

  // Endless snapping vertex-colored hydrology terrain mesh & depth-masked animated PBR water mesh
  private groundDeck: THREE.Mesh;
  private groundDeckGeo: THREE.PlaneGeometry;
  private groundEdgeStrip: THREE.Mesh;
  private waterDeck: THREE.Mesh;
  private waterDeckGeo: THREE.PlaneGeometry;
  private waterMaskBuf: Uint8Array;
  private waterMat: THREE.MeshStandardMaterial;
  private waterTex: THREE.CanvasTexture | null = null;
  private deckTex: THREE.CanvasTexture | null = null;
  private deckBumpTex: THREE.CanvasTexture | null = null;
  private deckRoughTex: THREE.CanvasTexture | null = null;
  private lastDeckSnapGx = Number.NaN;
  private lastDeckSnapGz = Number.NaN;
  private lastDeckLodStep = -1;
  private lastDeckMapGenRev = -1;
  private lastTerrainMapGenRev = -1;
  private lastTerrainQualityTier = -1;
  private lastTerrainFruitsEnabled = true;
  private readonly adaptiveLod: CapytorioAdaptiveLodState = createCapytorioAdaptiveLodState();
  private lodSettings: CapytorioLodSettings = { ...DEFAULT_CAPYTORIO_LOD_SETTINGS };
  private readonly adaptiveStepOptionsScratch: CapytorioAdaptiveLodStepOptions = {
    dynamicFpsScaling: true,
    targetFps: 60,
    detectedRefreshHz: 60,
  };
  private readonly altitudeEvalContextScratch: CapytorioAltitudeLodEvalContext = {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: DEFAULT_CAPYTORIO_LOD_SETTINGS,
    adaptiveLod: undefined,
  };

  public setLodSettings(next: CapytorioLodSettings): void {
    this.lodSettings = next;
    startDisplayRefreshRateProbe();
  }

  public visualTheme: CapytorioVisualTheme = 'bio';

  public setVisualTheme(theme: CapytorioVisualTheme): void {
    const clean: CapytorioVisualTheme = theme === 'classic' ? 'classic' : 'bio';
    this.fluidPipeRenderer.setVisualTheme(clean);
    this.railRenderer?.setVisualTheme?.(clean);
    if (clean === this.visualTheme) return;
    this.visualTheme = clean;
    this.instancedMachineBatcher?.resetTemplatesForThemeSwap();
    this.activeMachineGroups.forEach((group) => {
      this.root.remove(group);
      this.disposeMachineGroupPerInstanceMaterials(group);
    });
    this.inactivePoolByType.forEach((pool) => {
      for (let i = 0; i < pool.length; i++) {
        this.disposeMachineGroupPerInstanceMaterials(pool[i]);
      }
    });
    this.ghostPoolByType.forEach((pool) => {
      for (let i = 0; i < pool.length; i++) {
        this.ghostRoot.remove(pool[i]);
        this.disposeMachineGroupPerInstanceMaterials(pool[i]);
      }
    });
    this.activeMachineGroups.clear();
    this.inactivePoolByType.clear();
    this.ghostPoolByType.clear();
    _ghostUsedCountsByKey.clear();
    this.lastStaticBatchEngine = null;
    this.renderSpatialEngine = null;
    this.lastBeltTopoRev = -1;
  }

  private activeSyncEngine: CapytorioFactoryEngine | null = null;
  private readonly myceliumSyncCtx: Parameters<CapytorioMyceliumRenderer['sync']>[0] = {
    edges: [],
    getNetworkSatisfaction01: (netId) =>
      this.activeSyncEngine?.electricNetwork.getNetworkById(netId)?.satisfaction01 ?? 1,
    getTerrainYAtWorld: (wx, wz) =>
      this.activeSyncEngine
        ? this.activeSyncEngine.sampleGroundHeightContinuous(
            (wx - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE,
            (wz - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE
          )
        : 0,
    timeSec: 0,
    brightHighlight: false,
    surfaceId: 'capys_world',
  };
  private readonly beeConstructionSyncCtx: Parameters<CapytorioBeeConstructionAnimator['sync']>[0] = {
    system: null as unknown as CapytorioFactoryEngine['bioBeeConstructionSystem'],
    timeSec: 0,
    showStarterBees: false,
    surfaceId: 'capys_world',
    getTerrainYAtLocal: (lx, lz) =>
      this.activeSyncEngine
        ? this.activeSyncEngine.sampleGroundHeightContinuous(
            lx / CAPYTORIO_TILE_SIZE,
            lz / CAPYTORIO_TILE_SIZE
          )
        : 0,
    createBuildingTemplate: (job) => {
      const spec = resolveCapytorioPlaceableSpec(job.toolId);
      const baseType = spec?.baseType ?? 'assembler';
      const tpl = this.createCompositeMachineMesh(baseType, job.toolId);
      resolveMachineVisualScale(baseType, job.toolId, job.width, job.height, _scaleScratch);
      tpl.scale.set(_scaleScratch[0], _scaleScratch[1], _scaleScratch[2]);
      return tpl;
    },
  };
  private readonly dogMinerSyncCtx: Parameters<CapytorioDogMinerRenderer['sync']>[0] = {
    system: null as unknown as CapytorioFactoryEngine['bioDogMinerSystem'],
    machines: [],
    heroLx: 0,
    heroLy: 0,
    heroLz: 0,
    timeSec: 0,
    dogWorkShiftsEnabled: false,
    hasNativeKennels: true,
    surfaceId: 'capys_world',
    getMachineCenterWorld: (m, out) => {
      const eng = this.activeSyncEngine;
      if (!eng) return;
      const fp = eng.getMachineFootprint(m as CapytorioMachine);
      const cx = (m.gx + (fp.width - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
      const cz = (m.gz + (fp.height - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
      out.x = cx;
      out.y = eng.sampleGroundHeightContinuous(cx / CAPYTORIO_TILE_SIZE, cz / CAPYTORIO_TILE_SIZE);
      out.z = cz;
    },
    getTerrainYAtLocal: (lx, lz) =>
      this.activeSyncEngine
        ? this.activeSyncEngine.sampleGroundHeightContinuous(
            lx / CAPYTORIO_TILE_SIZE,
            lz / CAPYTORIO_TILE_SIZE
          )
        : 0,
    itemPoolWriter: null as unknown as CapytorioSharedItemPoolWriter,
  };
  private readonly bioWorkshopSyncCtx: Parameters<CapytorioBioWorkshopRenderer['sync']>[0] = {
    machines: [],
    dogMinerSystem: null as unknown as CapytorioFactoryEngine['bioDogMinerSystem'],
    itemPoolWriter: null as unknown as CapytorioSharedItemPoolWriter,
    camX: 0,
    camZ: 0,
    timeSec: 0,
    dogWorkShiftsEnabled: false,
    hasNativeKennels: true,
    surfaceId: 'capys_world',
    getMachineFootprint: (m) =>
      this.activeSyncEngine
        ? this.activeSyncEngine.getMachineFootprint(m as CapytorioMachine)
        : { width: 1, height: 1 },
    getTerrainYAtLocal: (lx, lz) =>
      this.activeSyncEngine
        ? this.activeSyncEngine.sampleGroundHeightContinuous(
            lx / CAPYTORIO_TILE_SIZE,
            lz / CAPYTORIO_TILE_SIZE
          )
        : 0,
    maxViewDistMeters: 185,
  };
  private readonly sausageDogBeltSyncCtx: Parameters<CapytorioSausageDogBeltRenderer['sync']>[0] = {
    machines: [],
    topologyRevision: -1,
    timeSec: 0,
    surfaceId: 'capys_world',
    getTerrainYAtTile: (gx, gz) =>
      this.activeSyncEngine ? this.activeSyncEngine.sampleGroundHeightContinuous(gx, gz) : 0,
  };

  public fillLodTelemetry(out: CapytorioLodTelemetrySnapshot): CapytorioLodTelemetrySnapshot {
    out.smoothedFps = Math.round(this.adaptiveLod.smoothedFps);
    out.effectiveTargetFps = this.adaptiveLod.effectiveTargetFps;
    out.detectedRefreshHz = getDetectedDisplayRefreshHz();
    out.qualityTier = this.adaptiveLod.qualityTier;
    out.tierLabel = this.adaptiveLod.tierLabel;
    out.viewDistanceScale = this.adaptiveLod.viewDistanceScale;
    out.dynamicFpsScaling = this.lodSettings.dynamicFpsScaling;
    return out;
  }
  private beaconPillarGroup = new THREE.Group();
  private landingPadRoot: THREE.Group | null = null;
  private landingPadPowerMat: THREE.MeshStandardMaterial | null = null;
  private landingPadDeploy01 = 1.0;
  private landingPadGroundY = 0;

  // Instanced meshes for high-density ores, continuous dual-lane belts, distinct-shape items, and tropical citrus trees
  private orePlateInstanced: THREE.InstancedMesh;
  private oreCrystalInstanced: THREE.InstancedMesh;
  private beltChassisInstanced: THREE.InstancedMesh;
  private beltRailSideInstanced: THREE.InstancedMesh;
  private beltSideBridgeInstanced: THREE.InstancedMesh;
  private beltDeckInstancedByTier: [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh];
  private beltChassisCurveLeftInstanced: THREE.InstancedMesh;
  private beltChassisCurveRightInstanced: THREE.InstancedMesh;
  private beltRailCurveLeftInstanced: THREE.InstancedMesh;
  private beltRailCurveRightInstanced: THREE.InstancedMesh;
  private beltDeckCurveLeftByTier: [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh];
  private beltDeckCurveRightByTier: [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh];
  private beltBucketInstanced: THREE.InstancedMesh;
  private beltRampSkirtInstanced: THREE.InstancedMesh;
  private beltTrackTextures: Array<THREE.CanvasTexture | null> = [];
  private deckMat: THREE.MeshStandardMaterial;
  private coastMat: THREE.MeshStandardMaterial;
  private itemGeosByShape: Record<CapytorioItemShape, THREE.BufferGeometry>;
  private itemInstancedByShape: Record<CapytorioItemShape, THREE.InstancedMesh>;
  /** Preallocated per-shape GPU upload ranges so only the used instance prefix is uploaded each frame. */
  private readonly itemMatUpdateRanges: { start: number; count: number }[] = CAPYTORIO_ITEM_SHAPES.map(() => ({ start: 0, count: 0 }));
  private readonly itemColorUpdateRanges: { start: number; count: number }[] = CAPYTORIO_ITEM_SHAPES.map(() => ({ start: 0, count: 0 }));
  private readonly sharedItemPoolWriter: CapytorioSharedItemPoolWriter;
  private railRenderer: CapytorioRailRendererHandle | null = null;
  private sausageDogRenderer: CapytorioSausageDogRendererHandle | null = null;
  private spacePlatformRenderer: CapytorioSpacePlatformRendererHandle | null = null;
  private treeTrunkInstanced: THREE.InstancedMesh;
  private treeCanopyInstanced: THREE.InstancedMesh;
  private treeOrangeInstanced: THREE.InstancedMesh;
  private treeBlossomInstanced: THREE.InstancedMesh;
  private cliffInstanced: THREE.InstancedMesh;
  private cliffCapInstanced: THREE.InstancedMesh;
  private cliffScreeInstanced: THREE.InstancedMesh;
  private miningAreaOverlayInstanced: THREE.InstancedMesh;
  private lastMiningAreaOverlayCount = 0;
  private lastDeckGroundHeightRev = -1;
  private lastDeckClearedCliffsRev = -1;
  private lastDeckGroundRebuildTimeSec = -999;
  private lastTerrainGroundHeightRev = -1;
  private lastTerrainClearedCliffsRev = -1;
  private lastTerrainGroundRebuildTimeSec = -999;
  private readonly cachedOrePropGx = new Int32Array(MAX_ORE_INSTANCES);
  private readonly cachedOrePropGz = new Int32Array(MAX_ORE_INSTANCES);
  private cachedOrePropCount = 0;
  private lastBeltGroundHeightRev = -1;
  private lastBeltGroundRebuildTimeSec = -999;
  // Per-topology cached belt curve shapes & per-height-revision cached belt slopes (zero per-frame allocations)
  private beltCurveCacheEngine: CapytorioFactoryEngine | null = null;
  private beltCurveCacheTopoRev = -1;
  private readonly beltCurveCache = new Map<number, CapytorioBeltCurveShape>();
  private beltSlopeCacheEngine: CapytorioFactoryEngine | null = null;
  private beltSlopeCacheTopoRev = -1;
  private beltSlopeCacheHeightRev = -1;
  private readonly beltSlopeCache = new Map<number, CapytorioBeltSlopeInfo>();
  private readonly beltSlopePool: CapytorioBeltSlopeInfo[] = [];
  private beltSlopePoolUsed = 0;
  private fallenTreeTrunkInstanced: THREE.InstancedMesh;
  private fallenTreeCanopyInstanced: THREE.InstancedMesh;
  private fallenTreeOrangeInstanced: THREE.InstancedMesh;
  private readonly fallenTreeParentScratch = new THREE.Object3D();
  private readonly fallenTreeRollScratch = new THREE.Object3D();
  private readonly fallenTreeChildScratch = new THREE.Object3D();
  private readonly fallenTreeMatScratch = new THREE.Matrix4();

  // Pooled composite machine groups (keyed by variant meshKey so every building variant has its own pool)
  private readonly activeMachineGroups = new Map<string, THREE.Group>();
  private readonly inactivePoolByType = new Map<string, THREE.Group[]>();
  public readonly instancedMachineBatcher: CapytorioInstancedMachineBatcher;
  private readonly batchedGroundYCache = new Map<number, number>();
  private lastBatchedGroundHeightRev = -1;
  private lastBatchedGroundTopoRev = -1;
  private lastBatchedGroundEngine: CapytorioFactoryEngine | null = null;
  // Spatial 16x16 tile chunk index rebuilt strictly on (engine, topologyRevision) for O(visible) rendering
  private renderSpatialEngine: CapytorioFactoryEngine | null = null;
  private renderSpatialTopoRev = -1;
  private readonly renderSpatialChunks: MachineRenderSpatialChunk[] = [];
  private readonly renderSpatialChunkMap = new Map<number, MachineRenderSpatialChunk>();
  private readonly renderSpatialAllBelts: CachedBeltRenderEntry[] = [];
  private readonly renderSpatialFunctionalInserters: CachedNonBeltRenderEntry[] = [];
  private readonly renderSpatialFluidMirrorWatch: CachedFluidMirrorWatchEntry[] = [];
  private readonly renderSpatialVisibleChunksScratch: MachineRenderSpatialChunk[] = [];
  // Cached static-batch camera & world state so stationary frames skip re-emitting & re-uploading static GPU buffers
  private readonly lastStaticFrustumProjMat = new Float64Array(16);
  private lastStaticBatchValid = false;
  private lastStaticBatchEngine: CapytorioFactoryEngine | null = null;
  private lastStaticBatchTopoRev = -1;
  private lastStaticBatchGroundRev = -1;
  private lastStaticBatchScale = -1;
  private lastStaticBatchUseDetailed = false;
  private lastStaticBatchBlendBand = false;
  private lastStaticBatchTransRadiusSq = -1;
  private lastStaticBatchProxyCamX = Number.NaN;
  private lastStaticBatchProxyCamZ = Number.NaN;
  // Dirty-cached Alt-Mode inserter drop-lane chevrons
  private lastDropArrowEngine: CapytorioFactoryEngine | null = null;
  private lastDropArrowTopoRev = -1;
  private lastDropArrowGroundRev = -1;
  private lastDropArrowScale = -1;
  private lastDropArrowShowAlt = false;
  private lastDropArrowCount = 0;

  // Pooled transparent 3D blueprint ghost models (zero per-frame allocations)
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostPoolByType = new Map<string, THREE.Group[]>();
  private ghostValidPrimaryMat: THREE.MeshStandardMaterial;
  private ghostValidAccentMat: THREE.MeshStandardMaterial;
  private ghostInvalidPrimaryMat: THREE.MeshStandardMaterial;
  private ghostInvalidAccentMat: THREE.MeshStandardMaterial;
  private ghostBeltDeckValidMat: THREE.MeshStandardMaterial;
  private ghostBeltDeckInvalidMat: THREE.MeshStandardMaterial;

  // Reusable belt geometries shared by instanced belts and 3D ghost belts
  private beltChassisGeo: THREE.BufferGeometry;
  private beltSideRailGeo: THREE.BufferGeometry;
  private beltDeckGeo: THREE.BufferGeometry;
  private curvedChassisLeftGeo: THREE.BufferGeometry;
  private curvedChassisRightGeo: THREE.BufferGeometry;
  private curvedRailLeftGeo: THREE.BufferGeometry;
  private curvedRailRightGeo: THREE.BufferGeometry;
  private curvedDeckLeftGeo: THREE.BufferGeometry;
  private curvedDeckRightGeo: THREE.BufferGeometry;
  private readonly beltHalfSpanX = (CAPYTORIO_TILE_SIZE * 0.88) * 0.5 - 0.055;

  // Cursor, directional build ghost, clipboard blueprint ghost & inspector ring
  private cursorGroup = new THREE.Group();
  private cursorFrameMat: THREE.MeshStandardMaterial;
  private ghostArrowMat: THREE.MeshBasicMaterial;
  private ghostArrowOutlineMat: THREE.MeshBasicMaterial;
  private ghostArrowMesh: THREE.Group;
  private ghostArrowSecondary: THREE.Group;
  private ghostArrowSubChevron: THREE.Group;
  private ghostBodyMesh: THREE.Mesh;
  private inspectRingMesh: THREE.Mesh;
  private inspectArrowGroup = new THREE.Group();
  private inspectArrowMat: THREE.MeshBasicMaterial;
  private inspectArrowPrimary: THREE.Group;
  private inspectArrowSecondary: THREE.Group;
  private tunnelLinkBarMat: THREE.MeshBasicMaterial;
  private tunnelLinkBarMesh: THREE.Mesh;
  private readonly smartPreviewScratch: CapytorioSmartPlacementPreview = {
    dir: 1,
    anchorGx: 0,
    anchorGz: 0,
    width: 1,
    height: 1,
    tunnelRole: 'input',
    tunnelPartner: null,
  };
  private tutorialBeaconGroup = new THREE.Group();
  private tutorialBeaconRing: THREE.Mesh;
  private tutorialBeaconPillar: THREE.Mesh;
  private tutorialBeaconMat: THREE.MeshBasicMaterial;
  private bpTileMat: THREE.MeshBasicMaterial;
  private blueprintTileInstanced: THREE.InstancedMesh;
  private lastBlueprintTileCount = 0;
  private mapSearchRingInstanced: THREE.InstancedMesh;
  private mapSearchBeaconInstanced: THREE.InstancedMesh;
  private lastMapSearchHighlightCount = 0;

  // Pooled 3D Alt-Mode sprite badges (zero per-frame allocations)
  private readonly altModeRoot = new THREE.Group();
  private readonly altModeSpritePool: THREE.Sprite[] = [];
  private readonly altModeMatCache = new Map<string, THREE.SpriteMaterial>();
  private readonly altModeTexCache = new Map<string, THREE.CanvasTexture>();
  private readonly altModePlaceholderMat: THREE.SpriteMaterial;
  private activeAltSpriteCount: number = 0;
  private unsubscribeLua: (() => void) | null = null;

  public hasVisibleAltOverlay(): boolean {
    return this.root.visible && this.altModeRoot.visible && this.activeAltSpriteCount > 0;
  }

  // Shared geometries, textures & materials for composite machines
  private sharedMaterials: THREE.Material[] = [];
  private sharedGeometries: THREE.BufferGeometry[] = [];
  private sharedTextures: THREE.Texture[] = [];
  private readonly machineGeoCache = new Map<string, THREE.BufferGeometry>();
  private readonly accentMatCache = new Map<number, THREE.MeshStandardMaterial>();
  private readonly heldItemMatCache = new Map<number, THREE.MeshStandardMaterial>();
  private matSteelDark: THREE.MeshStandardMaterial;
  private matSteelLight: THREE.MeshStandardMaterial;
  private matBrass: THREE.MeshStandardMaterial;
  private matHazardYellow: THREE.MeshStandardMaterial;
  private matBrick: THREE.MeshStandardMaterial;
  private matCopper: THREE.MeshStandardMaterial;
  private matLabGlass: THREE.MeshStandardMaterial;
  private matDarkVoid: THREE.MeshStandardMaterial;
  private matTunnelPitWall: THREE.MeshStandardMaterial;
  private matTunnelArrowYellow: THREE.MeshStandardMaterial;
  private matTunnelPitPunch: THREE.ShaderMaterial;
  private readonly beltDeckMats: THREE.MeshStandardMaterial[] = [];
  private matStatusLampIdle: THREE.MeshStandardMaterial;
  private matStatusLampOn: THREE.MeshStandardMaterial;
  private matFurnaceHearthIdle: THREE.MeshStandardMaterial;
  private matFurnaceHearthActive: THREE.MeshStandardMaterial;
  private matGeneratorFireboxIdle: THREE.MeshStandardMaterial;
  private matGeneratorFireboxActive: THREE.MeshStandardMaterial;
  private matLabCoreIdle: THREE.MeshStandardMaterial;
  private matLabCoreActive: THREE.MeshStandardMaterial;
  private matTimber: THREE.MeshStandardMaterial;
  private matCeramicWhite: THREE.MeshStandardMaterial;
  private matSolarBlue: THREE.MeshStandardMaterial;
  private matCyanGlow: THREE.MeshStandardMaterial;
  private matEmeraldGlow: THREE.MeshStandardMaterial;
  private matRubyGlow: THREE.MeshStandardMaterial;
  private matConcrete: THREE.MeshStandardMaterial;
  private readonly variantMats: CapytorioVariantMaterials;
  private industrialPlateBumpTex: THREE.CanvasTexture | null = null;
  private paintedEnamelTex: THREE.CanvasTexture | null = null;
  private beaconOrb: THREE.Object3D | null = null;
  private beaconDishRing: THREE.Object3D | null = null;

  private lastBeltScrollPhase = 0;
  // Static ore & tree terrain InstancedMesh dirty-cache (skips 3200+ tile scans/uploads per frame)
  private lastTerrainCenterGx = Number.NaN;
  private lastTerrainCenterGz = Number.NaN;
  private lastTerrainRadius = -1;
  private lastTerrainTopoRev = -1;
  private lastTerrainSubPixel = -1;
  // 16x16 tile LRU prop chunk cache & progressive time-sliced baker (eliminates panning spikes)
  private readonly propChunkCache = new Map<number, CachedPropChunk>();
  private propScanPending = false;
  private lastPropChunksBakedCount = 0;
  // Decoupled viewport-wide chunk-indexed cliff dirty-cache
  private lastCliffMinGx = 1;
  private lastCliffMaxGx = 0;
  private lastCliffMinGz = 1;
  private lastCliffMaxGz = 0;
  private lastCliffClearedCliffsRev = -1;
  private lastCliffMapGenRev = -1;
  private lastCliffSubPixel = -1;
  private lastCliffSurfaceId = '';
  private lastCliffDeckSnapGx = Number.NaN;
  private lastCliffDeckSnapGz = Number.NaN;
  private lastCliffDeckHalfTiles = -1;
  private lastCliffShowDeck = false;
  private cliffScanPending = false;
  // Static belt/rail InstancedMesh dirty-cache (skips redundant matrix rebuilds & GPU buffer uploads)
  private lastBeltTopoRev = -1;
  private lastBeltSubPixel = -1;
  private lastUseDetailedBelts = true;

  // Multi-scale orbital clipmap, drifting patchy clouds & simplified 3D proxy instanced meshes
  private readonly altitudeLod = createCapytorioAltitudeLodState();
  public readonly planetarySurfaceLayer: CapytorioPlanetarySurfaceLayer;
  public readonly powerWireRenderer: CapytorioPowerWireRenderer;
  public readonly myceliumRenderer: CapytorioMyceliumRenderer;
  public readonly beeConstructionAnimator: CapytorioBeeConstructionAnimator;
  public readonly dogMinerRenderer: CapytorioDogMinerRenderer;
  public readonly bioWorkshopRenderer: CapytorioBioWorkshopRenderer;
  public readonly sausageDogBeltRenderer: CapytorioSausageDogBeltRenderer;
  public readonly fluidPipeRenderer: CapytorioFluidPipeRenderer;
  public readonly beltOverlayRenderer: CapytorioBeltOverlayRenderer;
  public readonly gpuBeltItemRenderer: CapytorioGpuBeltItemRenderer;
  private proxyMachineInstanced: THREE.InstancedMesh;
  private proxyBeltInstanced: THREE.InstancedMesh;
  private beltLaneRibbonInstanced: THREE.InstancedMesh;
  private inserterDropArrowInstanced: THREE.InstancedMesh;
  private readonly flyingBotInstanced: THREE.InstancedMesh;
  private readonly flyingBeeWingInstanced: THREE.InstancedMesh;
  private readonly flyingQueenCrownInstanced: THREE.InstancedMesh;
  private readonly flyingBeeHelmetInstanced: THREE.InstancedMesh;
  private readonly wildlifeControllers = new Map<
    string,
    import('../planets/CapytorioPlanetContracts').CapytorioSurfaceWildlifeController
  >();
  private readonly wildlifeControllerList: import('../planets/CapytorioPlanetContracts').CapytorioSurfaceWildlifeController[] =
    [];
  private wildlifeRegistrySyncCount = 0;
  private readonly wildlifeIsLiquidCb = (gx: number, gz: number): boolean =>
    sampleCapytorioTerrainForDeck(gx, gz, 1, _terrainSampleScratch).isWater;
  private readonly circuitRedPositions = new Float32Array(2048 * 6);
  private readonly circuitGreenPositions = new Float32Array(2048 * 6);
  private readonly circuitRedLines: THREE.LineSegments;
  private readonly circuitGreenLines: THREE.LineSegments;
  private lastCircuitWireCount = -1;
  private lastCircuitTopoRev = -1;
  private readonly botMatrixScratch = new THREE.Matrix4();
  private readonly botPosScratch = new THREE.Vector3();
  private readonly botQuatScratch = new THREE.Quaternion();
  private readonly botScaleScratch = new THREE.Vector3(1, 1, 1);
  private readonly botEulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly botColorScratch = new THREE.Color();
  private readonly circuitMachinePosScratch = new Map<number, { x: number; z: number }>();
  private lastProxyTopoRev = -1;
  private lastProxyMachinesOn = false;
  private lastProxyBeltsOn = false;
  private lastProxyScale = -1;
  private lastProxyTransRadius = Infinity;
  private lastProxyCamX = Number.NaN;
  private lastProxyCamZ = Number.NaN;
  private readonly autoCullInstancedMeshes: THREE.InstancedMesh[] = [];

  constructor() {
    this.root.name = 'Capytorio3DRendererRoot';
    this.root.userData.ignoreCameraFade = true;

    // Procedural industrial PBR canvas maps (SSR/Node-safe)
    const steelDarkTex = createBrushedSteelTexture('#2d3746', '#55657c', '#18202c');
    const steelLightTex = createBrushedSteelTexture('#7b8799', '#bcc7d6', '#3c495c');
    const paintedEnamelTex = createPaintedEnamelOverlayTexture();
    const plateBumpTex = createIndustrialPlateBumpTexture();
    const hazardTex = createHazardStripeTexture();
    const brickTex = createKilnBrickTexture();
    const brickBumpTex = createKilnBrickBumpTexture();
    this.industrialPlateBumpTex = plateBumpTex;
    this.paintedEnamelTex = paintedEnamelTex;
    if (steelDarkTex) this.sharedTextures.push(steelDarkTex);
    if (steelLightTex) this.sharedTextures.push(steelLightTex);
    if (paintedEnamelTex) this.sharedTextures.push(paintedEnamelTex);
    if (plateBumpTex) this.sharedTextures.push(plateBumpTex);
    if (hazardTex) this.sharedTextures.push(hazardTex);
    if (brickTex) this.sharedTextures.push(brickTex);
    if (brickBumpTex) this.sharedTextures.push(brickBumpTex);

    // 1x1 neutral white texture so bump-only industrial materials share the exact same
    // MeshStandardMaterial (map + bumpMap) WebGL2 program as textured steel/hazard/brick.
    const neutralWhiteTex = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]),
      1,
      1,
      THREE.RGBAFormat
    );
    neutralWhiteTex.colorSpace = THREE.SRGBColorSpace;
    neutralWhiteTex.needsUpdate = true;
    this.sharedTextures.push(neutralWhiteTex);

    // Shared calibrated satin-industrial PBR materials (toned-down IBL glare, tactile brushed micro-relief)
    this.matSteelDark = new THREE.MeshStandardMaterial({
      color: steelDarkTex ? 0xffffff : 0x2d3746,
      map: steelDarkTex ?? null,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.032,
      roughness: 0.74,
      metalness: 0.42,
      envMapIntensity: 0.45,
    });
    this.matSteelLight = new THREE.MeshStandardMaterial({
      color: steelLightTex ? 0xffffff : 0x7b8799,
      map: steelLightTex ?? null,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.028,
      roughness: 0.56,
      metalness: 0.52,
      envMapIntensity: 0.48,
    });
    this.matBrass = new THREE.MeshStandardMaterial({
      color: 0xd98a1c,
      map: neutralWhiteTex,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.02,
      roughness: 0.48,
      metalness: 0.6,
      envMapIntensity: 0.52,
    });
    this.matHazardYellow = new THREE.MeshStandardMaterial({
      color: hazardTex ? 0xffffff : 0xfacc15,
      map: hazardTex ?? null,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.018,
      roughness: 0.58,
      metalness: 0.1,
      envMapIntensity: 0.38,
    });
    this.matBrick = new THREE.MeshStandardMaterial({
      color: brickTex ? 0xffffff : 0x6b5c52,
      map: brickTex ?? null,
      bumpMap: brickBumpTex ?? null,
      bumpScale: 0.075,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.3,
    });
    this.matCopper = new THREE.MeshStandardMaterial({
      color: 0xc8551d,
      map: neutralWhiteTex,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.02,
      roughness: 0.5,
      metalness: 0.58,
      envMapIntensity: 0.52,
    });
    this.matLabGlass = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.36,
      roughness: 0.16,
      metalness: 0.14,
      envMapIntensity: 0.55,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.matDarkVoid = new THREE.MeshStandardMaterial({
      color: 0x0b0f17,
      roughness: 0.96,
      metalness: 0.04,
      envMapIntensity: 0.2,
    });
    this.matTunnelPitWall = new THREE.MeshStandardMaterial({
      color: 0x1e2633,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.03,
      roughness: 0.88,
      metalness: 0.28,
      envMapIntensity: 0.25,
    });
    this.matTunnelArrowYellow = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x854d0e,
      emissiveIntensity: 0.28,
      roughness: 0.48,
      metalness: 0.14,
      envMapIntensity: 0.35,
    });
    this.matTunnelPitPunch = new THREE.ShaderMaterial({
      vertexShader:
        'void main(){vec4 p=vec4(position,1.0);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\nvec4 c=projectionMatrix*modelViewMatrix*p;c.z=c.w*0.9999;gl_Position=c;}',
      fragmentShader: 'void main(){gl_FragColor=vec4(0.0);}',
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
    });
    this.sharedMaterials.push(
      this.matTunnelPitWall,
      this.matTunnelArrowYellow,
      this.matTunnelPitPunch
    );
    this.matStatusLampIdle = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      roughness: 0.3,
      metalness: 0.08,
      envMapIntensity: 0.4,
    });
    this.matStatusLampOn = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 2.15,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 0.4,
    });
    this.matFurnaceHearthIdle = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.45,
      roughness: 0.32,
      envMapIntensity: 0.35,
    });
    this.matFurnaceHearthActive = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xea580c,
      emissiveIntensity: 2.35,
      roughness: 0.25,
      envMapIntensity: 0.35,
    });
    this.matGeneratorFireboxIdle = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.18,
      roughness: 0.32,
      envMapIntensity: 0.35,
    });
    this.matGeneratorFireboxActive = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
      roughness: 0.26,
      envMapIntensity: 0.35,
    });
    this.matLabCoreIdle = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 0.85,
      roughness: 0.22,
      envMapIntensity: 0.45,
    });
    this.matLabCoreActive = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 2.45,
      roughness: 0.2,
      envMapIntensity: 0.45,
    });
    this.matTimber = new THREE.MeshStandardMaterial({
      color: 0x845326,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.32,
    });
    this.matCeramicWhite = new THREE.MeshStandardMaterial({
      color: 0xd4dce6,
      roughness: 0.42,
      metalness: 0.08,
      envMapIntensity: 0.4,
    });
    this.matSolarBlue = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x0f172a,
      emissiveIntensity: 0.35,
      roughness: 0.34,
      metalness: 0.38,
      envMapIntensity: 0.52,
    });
    this.matCyanGlow = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.15,
      roughness: 0.22,
      metalness: 0.12,
      envMapIntensity: 0.45,
    });
    this.matEmeraldGlow = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 2.25,
      roughness: 0.2,
      metalness: 0.12,
      envMapIntensity: 0.45,
    });
    this.matRubyGlow = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.14,
      envMapIntensity: 0.45,
    });
    this.matConcrete = new THREE.MeshStandardMaterial({
      color: 0x737d8c,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.045,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.32,
    });
    this.variantMats = {
      steelDark: this.matSteelDark,
      steelLight: this.matSteelLight,
      brass: this.matBrass,
      hazardYellow: this.matHazardYellow,
      brick: this.matBrick,
      copper: this.matCopper,
      labGlass: this.matLabGlass,
      darkVoid: this.matDarkVoid,
      statusLampIdle: this.matStatusLampIdle,
      statusLampOn: this.matStatusLampOn,
      furnaceHearthIdle: this.matFurnaceHearthIdle,
      timber: this.matTimber,
      ceramicWhite: this.matCeramicWhite,
      solarBlue: this.matSolarBlue,
      cyanGlow: this.matCyanGlow,
      emeraldGlow: this.matEmeraldGlow,
      rubyGlow: this.matRubyGlow,
      concrete: this.matConcrete,
    };
    this.sharedMaterials.push(
      this.matSteelDark,
      this.matSteelLight,
      this.matBrass,
      this.matHazardYellow,
      this.matBrick,
      this.matCopper,
      this.matLabGlass,
      this.matDarkVoid,
      this.matStatusLampIdle,
      this.matStatusLampOn,
      this.matFurnaceHearthIdle,
      this.matFurnaceHearthActive,
      this.matGeneratorFireboxIdle,
      this.matGeneratorFireboxActive,
      this.matLabCoreIdle,
      this.matLabCoreActive,
      this.matTimber,
      this.matCeramicWhite,
      this.matSolarBlue,
      this.matCyanGlow,
      this.matEmeraldGlow,
      this.matRubyGlow,
      this.matConcrete
    );

    // 1. Infinite Snapping Recessed-Basin Terrain Deck (Meadow Grass, Sandy Shores, Lakes, Rivers & Oceans)
    // Subdivided 128x128 mesh with pre-allocated vertex colors & elevation updated ONLY on chunk/LOD snap!
    const deckTex = createLushMeadowGrassTexture();
    const bumpTex = createDeckBumpTexture();
    const roughTex = createDeckRoughnessTexture();
    const waterTex = createWaterRippleTexture();
    this.deckTex = deckTex;
    this.deckBumpTex = bumpTex;
    this.deckRoughTex = roughTex;
    this.waterTex = waterTex;
    if (deckTex) this.sharedTextures.push(deckTex);
    if (bumpTex) this.sharedTextures.push(bumpTex);
    if (roughTex) this.sharedTextures.push(roughTex);
    if (waterTex) this.sharedTextures.push(waterTex);

    const deckGeo = new THREE.PlaneGeometry(
      TERRAIN_DECK_BASE_SIZE,
      TERRAIN_DECK_BASE_SIZE,
      TERRAIN_DECK_SEGS,
      TERRAIN_DECK_SEGS
    );
    deckGeo.rotateX(-Math.PI * 0.5);
    const vertCount = deckGeo.attributes.position.count;
    const colorArray = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      colorArray[i * 3] = 0.215;
      colorArray[i * 3 + 1] = 0.435;
      colorArray[i * 3 + 2] = 0.145;
    }
    deckGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
    this.groundDeckGeo = deckGeo;

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: deckTex ?? null,
      bumpMap: bumpTex ?? null,
      bumpScale: 0.075,
      roughnessMap: roughTex ?? null,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.38,
      transparent: false,
      opacity: 1.0,
    });
    this.deckMat = deckMat;
    this.groundDeck = new THREE.Mesh(deckGeo, deckMat);
    this.groundDeck.position.set(CAPYTORIO_WORLD_ORIGIN_X, 0, CAPYTORIO_WORLD_ORIGIN_Z);
    this.groundDeck.renderOrder = -5;
    this.groundDeck.receiveShadow = true;
    this.groundDeck.userData.ignoreCameraFade = true;
    this.root.add(this.groundDeck);
    this.sharedGeometries.push(deckGeo);
    this.sharedMaterials.push(deckMat);

    // Depth-Masked Shimmering Animated PBR Water Mesh (matching 128x128 grid; dry-land interior drops to -8m
    // so high-altitude zoom-out NEVER suffers depth-buffer bleed over continents!)
    const waterGeo = new THREE.PlaneGeometry(
      TERRAIN_DECK_BASE_SIZE,
      TERRAIN_DECK_BASE_SIZE,
      TERRAIN_DECK_SEGS,
      TERRAIN_DECK_SEGS
    );
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterColorArr = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      waterColorArr[i * 3] = 0.16;
      waterColorArr[i * 3 + 1] = 0.62;
      waterColorArr[i * 3 + 2] = 0.84;
    }
    waterGeo.setAttribute('color', new THREE.BufferAttribute(waterColorArr, 3));
    this.waterDeckGeo = waterGeo;
    this.waterMaskBuf = new Uint8Array(vertCount);

    const waterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: waterTex ?? null,
      bumpMap: waterTex ?? null,
      bumpScale: 0.025,
      roughness: 0.34,
      metalness: 0.04,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      envMapIntensity: 0.65,
    });
    this.waterMat = waterMat;
    this.waterDeck = new THREE.Mesh(waterGeo, waterMat);
    this.waterDeck.position.set(CAPYTORIO_WORLD_ORIGIN_X, 0, CAPYTORIO_WORLD_ORIGIN_Z);
    this.waterDeck.receiveShadow = true;
    this.waterDeck.renderOrder = 2;
    this.waterDeck.userData.ignoreCameraFade = true;
    this.root.add(this.waterDeck);
    this.sharedGeometries.push(waterGeo);
    this.sharedMaterials.push(waterMat);

    // Populate initial terrain deck without blocking main-thread WASM on 25 full chunks:
    // when Web Workers are available, start with a fast coarse overview deck (lodStep=4) and let
    // the first synced worker gameplay chunks upgrade cleanly to lodStep=1 in sync().
    if (typeof Worker !== 'undefined') {
      this.rebuildTerrainDeckGeometry(null, 0, 0, 4);
      this.lastDeckMapGenRev = -1;
    } else {
      this.rebuildTerrainDeckGeometry(null, 0, 0, 1);
    }

    // Legacy straight coast strip kept hidden now that organic procedural ocean shorelines replace it
    const coastGeo = new THREE.BoxGeometry(12, 1.8, 360);
    const coastMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.9,
      metalness: 0.02,
      transparent: false,
      opacity: 1.0,
    });
    this.coastMat = coastMat;
    this.groundEdgeStrip = new THREE.Mesh(coastGeo, coastMat);
    this.groundEdgeStrip.position.set(496, -0.92, 0);
    this.groundEdgeStrip.visible = false;
    this.groundEdgeStrip.receiveShadow = true;
    this.groundEdgeStrip.userData.ignoreCameraFade = true;
    this.root.add(this.groundEdgeStrip);
    this.sharedGeometries.push(coastGeo);
    this.sharedMaterials.push(coastMat);

    // Tall Landmark Landing Beacon at Origin (1200, 0, 0) + perimeter corner pylons
    this.buildLandingBeaconLandmark();
    this.root.add(this.beaconPillarGroup);

    // 2. Instanced Ore Patches (Bed disc + 3D Crystal Cluster)
    const orePlateGeo = new THREE.CylinderGeometry(1.06, 1.16, 0.04, 8);
    const orePlateMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.14,
      envMapIntensity: 0.35,
    });
    this.orePlateInstanced = new THREE.InstancedMesh(orePlateGeo, orePlateMat, MAX_ORE_INSTANCES);
    this.orePlateInstanced.frustumCulled = false;
    this.orePlateInstanced.count = 0;
    this.orePlateInstanced.receiveShadow = true;
    this.orePlateInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.orePlateInstanced);

    // Sculpted 3-shard crystalline ore cluster (single merged instanced geo)
    const oreShardMain = new THREE.ConeGeometry(0.28, 0.78, 6);
    oreShardMain.rotateZ(0.14);
    oreShardMain.translate(0, 0.34, 0);
    const oreShardLeft = new THREE.ConeGeometry(0.21, 0.56, 5);
    oreShardLeft.rotateZ(0.42);
    oreShardLeft.rotateY(0.6);
    oreShardLeft.translate(-0.24, 0.22, 0.12);
    const oreShardRight = new THREE.ConeGeometry(0.19, 0.48, 5);
    oreShardRight.rotateZ(-0.38);
    oreShardRight.rotateX(0.32);
    oreShardRight.translate(0.22, 0.19, -0.14);
    const oreCrystalGeo = groundGeometryBottomAtZero(
      mergeSimpleIndexedGeometries([oreShardMain, oreShardLeft, oreShardRight])
    );
    const oreCrystalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.36,
      envMapIntensity: 0.48,
    });
    this.oreCrystalInstanced = new THREE.InstancedMesh(
      oreCrystalGeo,
      oreCrystalMat,
      MAX_ORE_INSTANCES
    );
    this.oreCrystalInstanced.frustumCulled = false;
    this.oreCrystalInstanced.count = 0;
    this.oreCrystalInstanced.castShadow = true;
    this.oreCrystalInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.oreCrystalInstanced);
    this.sharedGeometries.push(orePlateGeo, oreCrystalGeo);
    this.sharedMaterials.push(orePlateMat, oreCrystalMat);

    // 3. Instanced Continuous Gap-Free Dual-Lane Factorio Transport Belts
    const seamlessBeltLen = CAPYTORIO_TILE_SIZE + 0.02; // Slight 2cm overlap eliminates seams
    const beltWidth = CAPYTORIO_TILE_SIZE * 0.88; // 2.20m wide continuous steel chassis
    const beltChassisGeo = new THREE.BoxGeometry(beltWidth, 0.125, seamlessBeltLen);
    beltChassisGeo.translate(0, 0.0625, 0); // Flush bottom y = 0, deck top y = 0.125
    const beltChassisMat = new THREE.MeshStandardMaterial({
      color: 0x283240,
      map: neutralWhiteTex,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.022,
      roughness: 0.78,
      metalness: 0.34,
      envMapIntensity: 0.4,
    });
    this.beltChassisInstanced = new THREE.InstancedMesh(
      beltChassisGeo,
      beltChassisMat,
      MAX_BELT_INSTANCES
    );
    this.beltChassisInstanced.frustumCulled = false;
    this.beltChassisInstanced.count = 0;
    this.beltChassisInstanced.receiveShadow = true;
    this.beltChassisInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltChassisInstanced);

    // Low-profile Factorio gunmetal steel outer rail flanges (emitted only on non-junction edges)
    const beltSideRailGeo = new THREE.BoxGeometry(0.11, 0.055, seamlessBeltLen);
    beltSideRailGeo.translate(0, 0.145, 0);
    const beltRailMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: neutralWhiteTex,
      bumpMap: plateBumpTex ?? null,
      bumpScale: 0.02,
      roughness: 0.62,
      metalness: 0.44,
      envMapIntensity: 0.45,
    });
    this.beltRailSideInstanced = new THREE.InstancedMesh(
      beltSideRailGeo,
      beltRailMat,
      MAX_BELT_INSTANCES * 2
    );
    this.beltRailSideInstanced.frustumCulled = false;
    this.beltRailSideInstanced.count = 0;
    this.beltRailSideInstanced.castShadow = true;
    this.beltRailSideInstanced.receiveShadow = true;
    this.beltRailSideInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltRailSideInstanced);

    // Flush corner & T-junction side-bridge deck (eliminates the 14cm side gap when perpendicular belts feed in)
    const beltSideBridgeGeo = new THREE.BoxGeometry(0.24, 0.136, beltWidth - 0.12);
    beltSideBridgeGeo.translate(0, 0.068, 0);
    const beltSideBridgeMat = new THREE.MeshStandardMaterial({
      color: 0x303844,
      roughness: 0.72,
      metalness: 0.24,
      envMapIntensity: 0.38,
    });
    this.beltSideBridgeInstanced = new THREE.InstancedMesh(
      beltSideBridgeGeo,
      beltSideBridgeMat,
      MAX_BELT_INSTANCES * 2
    );
    this.beltSideBridgeInstanced.frustumCulled = false;
    this.beltSideBridgeInstanced.count = 0;
    this.beltSideBridgeInstanced.receiveShadow = true;
    this.beltSideBridgeInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltSideBridgeInstanced);

    // Animated industrial steel scoop buckets growing on uphill miner-pit belt ramps
    const beltBucketGeo = createBeltBucketScoopGeometry();
    const beltBucketMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.52,
      envMapIntensity: 0.55,
    });
    this.beltBucketInstanced = new THREE.InstancedMesh(
      beltBucketGeo,
      beltBucketMat,
      MAX_BELT_BUCKET_INSTANCES
    );
    this.beltBucketInstanced.frustumCulled = false;
    this.beltBucketInstanced.count = 0;
    this.beltBucketInstanced.castShadow = true;
    this.beltBucketInstanced.receiveShadow = true;
    this.beltBucketInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltBucketInstanced);

    // Grounded steel ramp truss skirt under noticeably sloped belts so elevated edges never float
    const beltRampSkirtGeo = new THREE.BoxGeometry(beltWidth * 0.94, 0.9, seamlessBeltLen * 0.98);
    beltRampSkirtGeo.translate(0, -0.45, 0);
    const beltRampSkirtMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.82,
      metalness: 0.36,
      envMapIntensity: 0.35,
    });
    this.beltRampSkirtInstanced = new THREE.InstancedMesh(
      beltRampSkirtGeo,
      beltRampSkirtMat,
      MAX_BELT_RAMP_SKIRT_INSTANCES
    );
    this.beltRampSkirtInstanced.frustumCulled = false;
    this.beltRampSkirtInstanced.count = 0;
    this.beltRampSkirtInstanced.receiveShadow = true;
    this.beltRampSkirtInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltRampSkirtInstanced);
    this.sharedGeometries.push(beltBucketGeo, beltRampSkirtGeo);
    this.sharedMaterials.push(beltBucketMat, beltRampSkirtMat);

    // Animated procedural belt deck surface per speed tier (T1 Yellow, T2 Red, T3 Cyan)
    const beltDeckGeo = new THREE.PlaneGeometry(beltWidth - 0.18, seamlessBeltLen);
    beltDeckGeo.rotateX(-Math.PI * 0.5);
    beltDeckGeo.translate(0, 0.138, 0); // Safely 1.3cm above chassis top (0.125) to avoid Z-fighting
    const tierStyles: Array<[string, string]> = [
      ['#facc15', '#fef08a'],
      ['#ef4444', '#fca5a5'],
      ['#06b6d4', '#a5f3fc'],
    ];
    const deckMeshes: THREE.InstancedMesh[] = [];
    const curvedLeftDeckMeshes: THREE.InstancedMesh[] = [];
    const curvedRightDeckMeshes: THREE.InstancedMesh[] = [];
    const curvedChassisLeftGeo = createCurvedArcBandGeometry('left', CAPYTORIO_TILE_SIZE * 0.5, beltWidth, 0, 0.125);
    const curvedChassisRightGeo = createCurvedArcBandGeometry('right', CAPYTORIO_TILE_SIZE * 0.5, beltWidth, 0, 0.125);
    const beltHalfSpanX = beltWidth * 0.5 - 0.055; // 1.045m
    const curvedRailLeftGeo = mergeSimpleIndexedGeometries([
      createCurvedArcBandGeometry('left', CAPYTORIO_TILE_SIZE * 0.5 - beltHalfSpanX, 0.11, 0.118, 0.173),
      createCurvedArcBandGeometry('left', CAPYTORIO_TILE_SIZE * 0.5 + beltHalfSpanX, 0.11, 0.118, 0.173),
    ]);
    const curvedRailRightGeo = mergeSimpleIndexedGeometries([
      createCurvedArcBandGeometry('right', CAPYTORIO_TILE_SIZE * 0.5 - beltHalfSpanX, 0.11, 0.118, 0.173),
      createCurvedArcBandGeometry('right', CAPYTORIO_TILE_SIZE * 0.5 + beltHalfSpanX, 0.11, 0.118, 0.173),
    ]);
    const curvedDeckLeftGeo = createCurvedBeltDeckGeometry('left', (beltWidth - 0.18) * 0.5, 0.138);
    const curvedDeckRightGeo = createCurvedBeltDeckGeometry('right', (beltWidth - 0.18) * 0.5, 0.138);

    this.beltChassisCurveLeftInstanced = new THREE.InstancedMesh(
      curvedChassisLeftGeo,
      beltChassisMat,
      MAX_CURVED_BELT_INSTANCES
    );
    this.beltChassisCurveLeftInstanced.frustumCulled = false;
    this.beltChassisCurveLeftInstanced.count = 0;
    this.beltChassisCurveLeftInstanced.receiveShadow = true;
    this.beltChassisCurveLeftInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltChassisCurveLeftInstanced);

    this.beltChassisCurveRightInstanced = new THREE.InstancedMesh(
      curvedChassisRightGeo,
      beltChassisMat,
      MAX_CURVED_BELT_INSTANCES
    );
    this.beltChassisCurveRightInstanced.frustumCulled = false;
    this.beltChassisCurveRightInstanced.count = 0;
    this.beltChassisCurveRightInstanced.receiveShadow = true;
    this.beltChassisCurveRightInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltChassisCurveRightInstanced);

    this.beltRailCurveLeftInstanced = new THREE.InstancedMesh(
      curvedRailLeftGeo,
      beltRailMat,
      MAX_CURVED_BELT_INSTANCES
    );
    this.beltRailCurveLeftInstanced.frustumCulled = false;
    this.beltRailCurveLeftInstanced.count = 0;
    this.beltRailCurveLeftInstanced.castShadow = true;
    this.beltRailCurveLeftInstanced.receiveShadow = true;
    this.beltRailCurveLeftInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltRailCurveLeftInstanced);

    this.beltRailCurveRightInstanced = new THREE.InstancedMesh(
      curvedRailRightGeo,
      beltRailMat,
      MAX_CURVED_BELT_INSTANCES
    );
    this.beltRailCurveRightInstanced.frustumCulled = false;
    this.beltRailCurveRightInstanced.count = 0;
    this.beltRailCurveRightInstanced.castShadow = true;
    this.beltRailCurveRightInstanced.receiveShadow = true;
    this.beltRailCurveRightInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.beltRailCurveRightInstanced);

    const beltBumpTex = createFactorioBeltBumpTexture();
    if (beltBumpTex) this.sharedTextures.push(beltBumpTex);

    for (let t = 0; t < 3; t++) {
      const tex = createFactorioBeltSurfaceTexture(tierStyles[t][0], tierStyles[t][1]);
      this.beltTrackTextures.push(tex);
      if (tex) this.sharedTextures.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : 0x353c47,
        map: tex ?? null,
        bumpMap: beltBumpTex ?? null,
        bumpScale: 0.035,
        roughness: 0.76,
        metalness: 0.1,
        envMapIntensity: 0.32,
      });
      const mesh = new THREE.InstancedMesh(beltDeckGeo, mat, MAX_BELT_INSTANCES);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.receiveShadow = true;
      mesh.userData.ignoreCameraFade = true;
      this.root.add(mesh);
      deckMeshes.push(mesh);

      const cLeftMesh = new THREE.InstancedMesh(curvedDeckLeftGeo, mat, MAX_CURVED_BELT_INSTANCES);
      cLeftMesh.frustumCulled = false;
      cLeftMesh.count = 0;
      cLeftMesh.receiveShadow = true;
      cLeftMesh.userData.ignoreCameraFade = true;
      this.root.add(cLeftMesh);
      curvedLeftDeckMeshes.push(cLeftMesh);

      const cRightMesh = new THREE.InstancedMesh(curvedDeckRightGeo, mat, MAX_CURVED_BELT_INSTANCES);
      cRightMesh.frustumCulled = false;
      cRightMesh.count = 0;
      cRightMesh.receiveShadow = true;
      cRightMesh.userData.ignoreCameraFade = true;
      this.root.add(cRightMesh);
      curvedRightDeckMeshes.push(cRightMesh);

      this.beltDeckMats.push(mat);
      this.sharedMaterials.push(mat);
    }
    this.beltChassisGeo = beltChassisGeo;
    this.beltSideRailGeo = beltSideRailGeo;
    this.beltDeckGeo = beltDeckGeo;
    this.curvedChassisLeftGeo = curvedChassisLeftGeo;
    this.curvedChassisRightGeo = curvedChassisRightGeo;
    this.curvedRailLeftGeo = curvedRailLeftGeo;
    this.curvedRailRightGeo = curvedRailRightGeo;
    this.curvedDeckLeftGeo = curvedDeckLeftGeo;
    this.curvedDeckRightGeo = curvedDeckRightGeo;
    this.beltDeckInstancedByTier = [deckMeshes[0], deckMeshes[1], deckMeshes[2]];
    this.beltDeckCurveLeftByTier = [curvedLeftDeckMeshes[0], curvedLeftDeckMeshes[1], curvedLeftDeckMeshes[2]];
    this.beltDeckCurveRightByTier = [curvedRightDeckMeshes[0], curvedRightDeckMeshes[1], curvedRightDeckMeshes[2]];
    this.sharedGeometries.push(
      beltChassisGeo,
      beltSideRailGeo,
      beltSideBridgeGeo,
      beltDeckGeo,
      curvedChassisLeftGeo,
      curvedChassisRightGeo,
      curvedRailLeftGeo,
      curvedRailRightGeo,
      curvedDeckLeftGeo,
      curvedDeckRightGeo
    );
    this.sharedMaterials.push(beltChassisMat, beltRailMat, beltSideBridgeMat);

    // 3b. Nested 5-Ring GPU Clipmap + Live Factory Rasterizer + Dual-Stratum Drifting Patchy Clouds
    this.planetarySurfaceLayer = new CapytorioPlanetarySurfaceLayer();
    this.root.add(this.planetarySurfaceLayer.root);
    this.powerWireRenderer = new CapytorioPowerWireRenderer();
    this.root.add(this.powerWireRenderer.root);
    this.myceliumRenderer = new CapytorioMyceliumRenderer();
    this.root.add(this.myceliumRenderer.root);
    this.beeConstructionAnimator = new CapytorioBeeConstructionAnimator();
    this.root.add(this.beeConstructionAnimator.root);
    this.dogMinerRenderer = new CapytorioDogMinerRenderer();
    this.root.add(this.dogMinerRenderer.root);
    this.bioWorkshopRenderer = new CapytorioBioWorkshopRenderer();
    this.root.add(this.bioWorkshopRenderer.root);
    this.sausageDogBeltRenderer = new CapytorioSausageDogBeltRenderer();
    this.root.add(this.sausageDogBeltRenderer.root);
    this.fluidPipeRenderer = new CapytorioFluidPipeRenderer();
    this.fluidPipeRenderer.setVisualTheme(this.visualTheme);
    this.root.add(this.fluidPipeRenderer.root);
    this.beltOverlayRenderer = new CapytorioBeltOverlayRenderer();
    this.root.add(this.beltOverlayRenderer.root);

    // 3b2. Zero-allocation Instanced Flying Worker & Forager Bees + Quality Queen Crowns
    const flyingBotGeo = new THREE.SphereGeometry(0.32, 10, 8);
    flyingBotGeo.scale(0.92, 0.78, 1.38);
    const flyingBotMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.36,
      metalness: 0.18,
      emissive: 0x1c1404,
      emissiveIntensity: 0.35,
    });
    this.flyingBotInstanced = new THREE.InstancedMesh(flyingBotGeo, flyingBotMat, 512);
    this.flyingBotInstanced.frustumCulled = false;
    this.flyingBotInstanced.count = 0;
    this.flyingBotInstanced.visible = false;
    this.root.add(this.flyingBotInstanced);
    this.sharedGeometries.push(flyingBotGeo);
    this.sharedMaterials.push(flyingBotMat);

    const queenCrownGeo = new THREE.ConeGeometry(0.24, 0.32, 5);
    const queenCrownMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xeab308,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.85,
    });
    this.flyingQueenCrownInstanced = new THREE.InstancedMesh(queenCrownGeo, queenCrownMat, 512);
    this.flyingQueenCrownInstanced.frustumCulled = false;
    this.flyingQueenCrownInstanced.count = 0;
    this.flyingQueenCrownInstanced.visible = false;
    this.root.add(this.flyingQueenCrownInstanced);
    this.sharedGeometries.push(queenCrownGeo);
    this.sharedMaterials.push(queenCrownMat);

    const flyingBeeWingGeo = new THREE.BoxGeometry(0.86, 0.04, 0.28);
    flyingBeeWingGeo.translate(0, 0.24, 0.04);
    const flyingBeeWingMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.2,
      metalness: 0.05,
      transparent: true,
      opacity: 0.72,
    });
    this.flyingBeeWingInstanced = new THREE.InstancedMesh(flyingBeeWingGeo, flyingBeeWingMat, 512);
    this.flyingBeeWingInstanced.frustumCulled = false;
    this.flyingBeeWingInstanced.count = 0;
    this.flyingBeeWingInstanced.visible = false;
    this.root.add(this.flyingBeeWingInstanced);
    this.sharedGeometries.push(flyingBeeWingGeo);
    this.sharedMaterials.push(flyingBeeWingMat);

    const flyingBeeHelmetGeo = new THREE.SphereGeometry(0.46, 8, 6);
    const flyingBeeHelmetMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.28,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.flyingBeeHelmetInstanced = new THREE.InstancedMesh(
      flyingBeeHelmetGeo,
      flyingBeeHelmetMat,
      512
    );
    this.flyingBeeHelmetInstanced.frustumCulled = false;
    this.flyingBeeHelmetInstanced.count = 0;
    this.flyingBeeHelmetInstanced.visible = false;
    this.flyingBeeHelmetInstanced.castShadow = false;
    this.flyingBeeHelmetInstanced.receiveShadow = false;
    this.flyingBeeHelmetInstanced.renderOrder = 3;
    this.root.add(this.flyingBeeHelmetInstanced);
    this.sharedGeometries.push(flyingBeeHelmetGeo);
    this.sharedMaterials.push(flyingBeeHelmetMat);

    // 3b3. Pooled Red & Green Circuit Wire LineSegments (zero per-frame allocations)
    const redWireGeo = new THREE.BufferGeometry();
    redWireGeo.setAttribute('position', new THREE.BufferAttribute(this.circuitRedPositions, 3));
    redWireGeo.setDrawRange(0, 0);
    const redWireMat = new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.9 });
    this.circuitRedLines = new THREE.LineSegments(redWireGeo, redWireMat);
    this.circuitRedLines.frustumCulled = false;
    this.circuitRedLines.visible = false;
    this.root.add(this.circuitRedLines);
    this.sharedGeometries.push(redWireGeo);
    this.sharedMaterials.push(redWireMat);

    const greenWireGeo = new THREE.BufferGeometry();
    greenWireGeo.setAttribute('position', new THREE.BufferAttribute(this.circuitGreenPositions, 3));
    greenWireGeo.setDrawRange(0, 0);
    const greenWireMat = new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.9 });
    this.circuitGreenLines = new THREE.LineSegments(greenWireGeo, greenWireMat);
    this.circuitGreenLines.frustumCulled = false;
    this.circuitGreenLines.visible = false;
    this.root.add(this.circuitGreenLines);
    this.sharedGeometries.push(greenWireGeo);
    this.sharedMaterials.push(greenWireMat);

    // 3c. Simplified Single-Draw-Call Stepped Industrial Silhouettes for Regional/High-Altitude View
    const proxyBaseBox = new THREE.BoxGeometry(1.0, 0.56, 1.0);
    proxyBaseBox.translate(0, 0.28, 0);
    const proxyMidBox = new THREE.BoxGeometry(0.84, 0.30, 0.84);
    proxyMidBox.translate(0, 0.71, 0);
    const proxyTopCap = new THREE.BoxGeometry(0.56, 0.14, 0.56);
    proxyTopCap.translate(0, 0.93, 0);
    const proxyMachineGeo = mergeSimpleIndexedGeometries([proxyBaseBox, proxyMidBox, proxyTopCap]);
    proxyBaseBox.dispose();
    proxyMidBox.dispose();
    proxyTopCap.dispose();

    const proxyRoofTex = (() => {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      // Metallic neutral-light base so instanceColor tints cleanly without muddy dark bands
      ctx.fillStyle = '#d4dae2';
      ctx.fillRect(0, 0, 128, 128);
      // Dark steel outer chassis bezel (breaks up adjacent buildings into distinct industrial units)
      ctx.strokeStyle = '#525b66';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, 118, 118);
      // Subtle recessed panel inset & mechanical vent ribs
      ctx.fillStyle = '#bcc5d0';
      ctx.fillRect(16, 16, 96, 96);
      ctx.strokeStyle = '#7b8694';
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 18, 92, 92);
      ctx.fillStyle = '#737d8a';
      for (let y = 30; y <= 88; y += 14) {
        ctx.fillRect(28, y, 36, 5);
      }
      // Subtle metallic hatch/gear hub on opposite half
      ctx.beginPath();
      ctx.arc(86, 64, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#8b95a3';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#5f6875';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(86, 64, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#47505c';
      ctx.fill();
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    })();
    if (proxyRoofTex) this.sharedTextures.push(proxyRoofTex);

    const proxyMachineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: proxyRoofTex ?? null,
      roughness: 0.62,
      metalness: 0.28,
      envMapIntensity: 0.45,
    });
    this.proxyMachineInstanced = new THREE.InstancedMesh(proxyMachineGeo, proxyMachineMat, 4096);
    this.proxyMachineInstanced.frustumCulled = false;
    this.proxyMachineInstanced.count = 0;
    this.proxyMachineInstanced.visible = false;
    this.proxyMachineInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.proxyMachineInstanced);

    const proxyBeltTex = (() => {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#c8c4b8';
      ctx.fillRect(0, 0, 64, 64);
      // Dark steel side rails
      ctx.fillStyle = '#5a626e';
      ctx.fillRect(0, 0, 8, 64);
      ctx.fillRect(56, 0, 8, 64);
      // Ribbed conveyor treads + subtle directional chevron
      ctx.fillStyle = '#9aa0a8';
      for (let y = 4; y < 64; y += 12) {
        ctx.fillRect(10, y, 44, 4);
      }
      ctx.strokeStyle = '#ede4c8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(20, 40);
      ctx.lineTo(32, 24);
      ctx.lineTo(44, 40);
      ctx.stroke();
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    })();
    if (proxyBeltTex) this.sharedTextures.push(proxyBeltTex);

    const proxyBeltGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.84,
      0.16,
      CAPYTORIO_TILE_SIZE + 0.04
    );
    proxyBeltGeo.translate(0, 0.08, 0);
    const proxyBeltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: proxyBeltTex ?? null,
      roughness: 0.68,
      metalness: 0.22,
      envMapIntensity: 0.38,
    });
    this.proxyBeltInstanced = new THREE.InstancedMesh(
      proxyBeltGeo,
      proxyBeltMat,
      MAX_BELT_INSTANCES
    );
    this.proxyBeltInstanced.frustumCulled = false;
    this.proxyBeltInstanced.count = 0;
    this.proxyBeltInstanced.visible = false;
    this.proxyBeltInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.proxyBeltInstanced);
    this.sharedGeometries.push(proxyMachineGeo, proxyBeltGeo);
    this.sharedMaterials.push(proxyMachineMat, proxyBeltMat);

    // 4. Instanced Moving Items (65 multi-color 3D shape archetypes via aTintMask vertex+instance shading)
    const shapeGeos = {} as Record<CapytorioItemShape, THREE.BufferGeometry>;
    const shapePools = {} as Record<CapytorioItemShape, THREE.InstancedMesh>;

    for (let i = 0; i < CAPYTORIO_ITEM_SHAPES.length; i++) {
      const shape = CAPYTORIO_ITEM_SHAPES[i];
      const geo = createItemShapeGeometry(shape);
      const mat = createMultiToneInstancedItemMaterial(shape);
      const poolCapacity = getItemShapePoolCapacity(shape);
      const inst = new THREE.InstancedMesh(geo, mat, poolCapacity);
      inst.frustumCulled = false;
      inst.count = 0;
      inst.visible = false;
      inst.castShadow = true;
      inst.userData.ignoreCameraFade = true;
      _color.setHex(0xffffff);
      inst.setColorAt(0, _color);
      this.root.add(inst);
      shapeGeos[shape] = geo;
      shapePools[shape] = inst;
      this.sharedGeometries.push(geo);
      this.sharedMaterials.push(mat);
    }
    this.itemGeosByShape = shapeGeos;
    this.itemInstancedByShape = shapePools;

    // 4b. GPU-driven vertex-shader belt item pools for steady straight transport lines
    this.gpuBeltItemRenderer = new CapytorioGpuBeltItemRenderer(this.itemGeosByShape);
    this.root.add(this.gpuBeltItemRenderer.root);

    // 4c. Zoomed-out belt lane ribbon strip pool (1 continuous colored strip per occupied lane run)
    const ribbonGeo = new THREE.BoxGeometry(0.42, 0.14, CAPYTORIO_TILE_SIZE * 0.96);
    ribbonGeo.translate(0, 0.07, 0);
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.16,
      envMapIntensity: 0.42,
    });
    this.beltLaneRibbonInstanced = new THREE.InstancedMesh(ribbonGeo, ribbonMat, 2048);
    this.beltLaneRibbonInstanced.frustumCulled = false;
    this.beltLaneRibbonInstanced.count = 0;
    this.beltLaneRibbonInstanced.visible = false;
    this.beltLaneRibbonInstanced.userData.ignoreCameraFade = true;
    _color.setHex(0xffffff);
    this.beltLaneRibbonInstanced.setColorAt(0, _color);
    this.root.add(this.beltLaneRibbonInstanced);
    this.sharedGeometries.push(ribbonGeo);
    this.sharedMaterials.push(ribbonMat);
    // Zero-allocation shared 3D item pool writer reused by CapytorioSausageDogRenderer
    this.sharedItemPoolWriter = {
      pushItemInstance: (
        itemId: string,
        worldX: number,
        worldY: number,
        worldZ: number,
        rx: number,
        ry: number,
        rz: number,
        scale: number
      ): void => {
        const meta = getCapytorioItemMeta(itemId);
        const shape = meta.shape ?? resolveCapytorioItemShape(itemId, meta.category);
        const idx = _shapeCounts[shape];
        const instMesh = this.ensureItemShapePoolCapacity(shape, idx + 1);
        if (idx >= instMesh.instanceMatrix.count) return;
        _dummy.position.set(worldX, worldY, worldZ);
        _dummy.rotation.order = 'YXZ';
        _dummy.rotation.set(rx, ry, rz);
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        instMesh.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(meta.colorHex);
        instMesh.setColorAt(idx, _color);
        _shapeCounts[shape] = idx + 1;
      },
    };

    // 4B. Instanced Tropical Citrus Trees (Flared Lathe trunk + multi-lobed organic crown + ripe oranges)
    const trunkProfile = [
      new THREE.Vector2(0.36, 0.0),
      new THREE.Vector2(0.25, 0.34),
      new THREE.Vector2(0.19, 1.02),
      new THREE.Vector2(0.24, 1.48),
      new THREE.Vector2(0.01, 1.52),
    ];
    const trunkGeo = new THREE.LatheGeometry(trunkProfile, 6);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x6b4423,
      roughness: 0.9,
      metalness: 0.04,
    });
    this.treeTrunkInstanced = new THREE.InstancedMesh(trunkGeo, trunkMat, MAX_TREE_INSTANCES);
    this.treeTrunkInstanced.frustumCulled = false;
    this.treeTrunkInstanced.count = 0;
    this.treeTrunkInstanced.castShadow = true;
    this.treeTrunkInstanced.receiveShadow = true;
    this.treeTrunkInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.treeTrunkInstanced);

    const lobeCenter = new THREE.DodecahedronGeometry(0.86, 0);
    lobeCenter.scale(1.04, 0.88, 1.04);
    lobeCenter.translate(0, 0.16, 0);
    const lobeA = new THREE.IcosahedronGeometry(0.64, 0);
    lobeA.translate(0.46, -0.1, 0.22);
    const lobeB = new THREE.IcosahedronGeometry(0.62, 0);
    lobeB.translate(-0.44, -0.12, 0.24);
    const lobeC = new THREE.IcosahedronGeometry(0.6, 0);
    lobeC.translate(0.02, -0.08, -0.46);
    const canopyGeo = mergeSimpleIndexedGeometries([lobeCenter, lobeA, lobeB, lobeC]);
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.04,
    });
    this.treeCanopyInstanced = new THREE.InstancedMesh(canopyGeo, canopyMat, MAX_TREE_INSTANCES);
    this.treeCanopyInstanced.frustumCulled = false;
    this.treeCanopyInstanced.count = 0;
    this.treeCanopyInstanced.castShadow = true;
    this.treeCanopyInstanced.receiveShadow = true;
    this.treeCanopyInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.treeCanopyInstanced);

    const orangeGeo = new THREE.SphereGeometry(0.19, 7, 6);
    const orangeMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.24,
      roughness: 0.38,
      metalness: 0.08,
    });
    this.treeOrangeInstanced = new THREE.InstancedMesh(
      orangeGeo,
      orangeMat,
      MAX_TREE_ORANGE_INSTANCES
    );
    this.treeOrangeInstanced.frustumCulled = false;
    this.treeOrangeInstanced.count = 0;
    this.treeOrangeInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.treeOrangeInstanced);

    const blossomGeo = new THREE.OctahedronGeometry(0.18, 0);
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfde047,
      emissiveIntensity: 0.48,
      roughness: 0.32,
    });
    this.treeBlossomInstanced = new THREE.InstancedMesh(
      blossomGeo,
      blossomMat,
      MAX_TREE_ORANGE_INSTANCES
    );
    this.treeBlossomInstanced.frustumCulled = false;
    this.treeBlossomInstanced.count = 0;
    this.treeBlossomInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.treeBlossomInstanced);
    this.sharedGeometries.push(blossomGeo);
    this.sharedMaterials.push(blossomMat);

    // Pooled 3-layer sculpted 3D geological cliff escarpments, sunlit mesa caps & talus scree
    // (Capys World limestone, Lava World volcanic basalt, Swamp World mossy shale, Zappy World red sandstone)
    const cliffGeo = createSculptedCliffEscarpmentGeometry();
    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
      envMapIntensity: 0.32,
    });
    const cliffCapGeo = createSculptedCliffMesaCapGeometry();
    const cliffCapMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
      envMapIntensity: 0.34,
    });
    const cliffScreeGeo = createSculptedCliffScreeGeometry();
    const cliffScreeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.04,
      flatShading: true,
      envMapIntensity: 0.28,
    });
    this.sharedGeometries.push(cliffGeo, cliffCapGeo, cliffScreeGeo);
    this.sharedMaterials.push(cliffMat, cliffCapMat, cliffScreeMat);

    this.cliffInstanced = new THREE.InstancedMesh(cliffGeo, cliffMat, MAX_CLIFF_INSTANCES);
    this.cliffInstanced.frustumCulled = false;
    this.cliffInstanced.count = 0;
    this.cliffInstanced.castShadow = true;
    this.cliffInstanced.receiveShadow = true;
    this.cliffInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.cliffInstanced);

    this.cliffCapInstanced = new THREE.InstancedMesh(cliffCapGeo, cliffCapMat, MAX_CLIFF_INSTANCES);
    this.cliffCapInstanced.frustumCulled = false;
    this.cliffCapInstanced.count = 0;
    this.cliffCapInstanced.castShadow = true;
    this.cliffCapInstanced.receiveShadow = true;
    this.cliffCapInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.cliffCapInstanced);

    this.cliffScreeInstanced = new THREE.InstancedMesh(
      cliffScreeGeo,
      cliffScreeMat,
      MAX_CLIFF_SCREE_INSTANCES
    );
    this.cliffScreeInstanced.frustumCulled = false;
    this.cliffScreeInstanced.count = 0;
    this.cliffScreeInstanced.castShadow = false;
    this.cliffScreeInstanced.receiveShadow = true;
    this.cliffScreeInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.cliffScreeInstanced);

    // Extended mining-drill + tile harvest area ground overlay (5x5 electric, 13x13 big mining drill)
    const miningAreaGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.92,
      0.045,
      CAPYTORIO_TILE_SIZE * 0.92
    );
    const miningAreaMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.miningAreaOverlayInstanced = new THREE.InstancedMesh(
      miningAreaGeo,
      miningAreaMat,
      MAX_MINING_AREA_OVERLAY_TILES
    );
    this.miningAreaOverlayInstanced.frustumCulled = false;
    this.miningAreaOverlayInstanced.count = 0;
    this.miningAreaOverlayInstanced.renderOrder = 6;
    this.miningAreaOverlayInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.miningAreaOverlayInstanced);
    this.sharedGeometries.push(miningAreaGeo);
    this.sharedMaterials.push(miningAreaMat);

    // Dynamic InstancedMeshes for felled rolling trees (reusing identical trunk/canopy/orange geometry)
    this.fallenTreeTrunkInstanced = new THREE.InstancedMesh(
      trunkGeo,
      trunkMat,
      MAX_CAPYTORIO_FALLEN_TREES
    );
    this.fallenTreeTrunkInstanced.frustumCulled = false;
    this.fallenTreeTrunkInstanced.count = 0;
    this.fallenTreeTrunkInstanced.castShadow = true;
    this.fallenTreeTrunkInstanced.receiveShadow = true;
    this.fallenTreeTrunkInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.fallenTreeTrunkInstanced);

    this.fallenTreeCanopyInstanced = new THREE.InstancedMesh(
      canopyGeo,
      canopyMat,
      MAX_CAPYTORIO_FALLEN_TREES
    );
    this.fallenTreeCanopyInstanced.frustumCulled = false;
    this.fallenTreeCanopyInstanced.count = 0;
    this.fallenTreeCanopyInstanced.castShadow = true;
    this.fallenTreeCanopyInstanced.receiveShadow = true;
    this.fallenTreeCanopyInstanced.userData.ignoreCameraFade = true;
    _color.setHex(0x2f8f34);
    this.fallenTreeCanopyInstanced.setColorAt(0, _color);
    this.root.add(this.fallenTreeCanopyInstanced);

    this.fallenTreeOrangeInstanced = new THREE.InstancedMesh(
      orangeGeo,
      orangeMat,
      MAX_CAPYTORIO_FALLEN_TREES * 4
    );
    this.fallenTreeOrangeInstanced.frustumCulled = false;
    this.fallenTreeOrangeInstanced.count = 0;
    this.fallenTreeOrangeInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.fallenTreeOrangeInstanced);

    this.sharedGeometries.push(trunkGeo, canopyGeo, orangeGeo);
    this.sharedMaterials.push(trunkMat, canopyMat, orangeMat);

    // 5. Build Ghost, High-Contrast Orientation Arrows & Ground Cursor Overlay
    this.cursorFrameMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const ghostPlateGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.94,
      0.06,
      CAPYTORIO_TILE_SIZE * 0.94
    );
    this.cursorGroup.userData.ignoreCameraFade = true;
    this.ghostBodyMesh = new THREE.Mesh(ghostPlateGeo, this.cursorFrameMat);
    this.ghostBodyMesh.position.y = 0.04;
    this.ghostBodyMesh.userData.ignoreCameraFade = true;
    this.cursorGroup.add(this.ghostBodyMesh);

    // High-contrast flat arrow pointing -Z: wide arrowhead + bold shaft over a dark backing outline
    // so orientation pops unmistakably over grass, concrete, snow, sand, lava, and dark belt steel.
    const buildFlatArrowGeo = (scaleW: number, scaleL: number, thickness: number): THREE.BufferGeometry => {
      const shape = new THREE.Shape();
      const hw = 0.54 * scaleW;
      const sw = 0.22 * scaleW;
      const tipY = 0.66 * scaleL;
      const neckY = 0.02 * scaleL;
      const tailY = -0.62 * scaleL;
      shape.moveTo(0, tipY);
      shape.lineTo(hw, neckY);
      shape.lineTo(sw, neckY);
      shape.lineTo(sw, tailY);
      shape.lineTo(-sw, tailY);
      shape.lineTo(-sw, neckY);
      shape.lineTo(-hw, neckY);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: false,
      });
      // Shape +Y maps to local -Z (forward) after rotateX(-PI/2)
      geo.rotateX(-Math.PI * 0.5);
      return geo;
    };

    const arrowOutlineGeo = buildFlatArrowGeo(1.18, 1.14, 0.035);
    const arrowFillGeo = buildFlatArrowGeo(0.98, 0.98, 0.055);
    arrowFillGeo.translate(0, 0.02, 0);

    this.ghostArrowOutlineMat = new THREE.MeshBasicMaterial({
      color: 0x0b1220,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.ghostArrowMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    });
    this.inspectArrowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });

    const createArrowRig = (fillMat: THREE.Material, scale: number = 1.0): THREE.Group => {
      const rig = new THREE.Group();
      rig.userData.ignoreCameraFade = true;
      const outline = new THREE.Mesh(arrowOutlineGeo, this.ghostArrowOutlineMat);
      outline.renderOrder = 11;
      outline.userData.ignoreCameraFade = true;
      const fill = new THREE.Mesh(arrowFillGeo, fillMat);
      fill.renderOrder = 12;
      fill.userData.ignoreCameraFade = true;
      rig.add(outline);
      rig.add(fill);
      if (scale !== 1.0) rig.scale.setScalar(scale);
      return rig;
    };

    this.ghostArrowMesh = createArrowRig(this.ghostArrowMat, 1.0);
    this.ghostArrowMesh.position.set(0, 0.72, 0);
    this.cursorGroup.add(this.ghostArrowMesh);

    this.ghostArrowSecondary = createArrowRig(this.ghostArrowMat, 1.0);
    this.ghostArrowSecondary.visible = false;
    this.cursorGroup.add(this.ghostArrowSecondary);

    this.ghostArrowSubChevron = createArrowRig(this.ghostArrowMat, 0.72);
    this.ghostArrowSubChevron.visible = false;
    this.cursorGroup.add(this.ghostArrowSubChevron);

    this.root.add(this.cursorGroup);

    // Inspected / recently-rotated existing machine high-contrast orientation arrow rig
    this.inspectArrowGroup.visible = false;
    this.inspectArrowGroup.userData.ignoreCameraFade = true;
    this.inspectArrowPrimary = createArrowRig(this.inspectArrowMat, 0.96);
    this.inspectArrowSecondary = createArrowRig(this.inspectArrowMat, 0.96);
    this.inspectArrowSecondary.visible = false;
    this.inspectArrowGroup.add(this.inspectArrowPrimary);
    this.inspectArrowGroup.add(this.inspectArrowSecondary);
    this.root.add(this.inspectArrowGroup);

    // Glowing elevated connector bar showing underground belt pairing span & direction
    const tunnelLinkBarGeo = new THREE.BoxGeometry(0.32, 0.08, 1.0);
    this.tunnelLinkBarMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.tunnelLinkBarMesh = new THREE.Mesh(tunnelLinkBarGeo, this.tunnelLinkBarMat);
    this.tunnelLinkBarMesh.visible = false;
    this.tunnelLinkBarMesh.renderOrder = 10;
    this.tunnelLinkBarMesh.userData.ignoreCameraFade = true;
    this.root.add(this.tunnelLinkBarMesh);

    this.sharedGeometries.push(ghostPlateGeo, arrowOutlineGeo, arrowFillGeo, tunnelLinkBarGeo);
    this.sharedMaterials.push(
      this.cursorFrameMat,
      this.ghostArrowOutlineMat,
      this.ghostArrowMat,
      this.inspectArrowMat,
      this.tunnelLinkBarMat
    );

    // Inspected machine selection halo
    const ringGeo = new THREE.RingGeometry(1.15, 1.38, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.inspectRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.inspectRingMesh.visible = false;
    this.inspectRingMesh.userData.ignoreCameraFade = true;
    this.root.add(this.inspectRingMesh);

    // Smart Starter-Factory Autopilot target ground beacon (zero per-frame allocations)
    const beaconRingGeo = new THREE.RingGeometry(0.92, 1.32, 28);
    beaconRingGeo.rotateX(-Math.PI * 0.5);
    const beaconPillarGeo = new THREE.CylinderGeometry(0.18, 0.42, 4.4, 16, 1, true);
    beaconPillarGeo.translate(0, 2.2, 0);
    this.tutorialBeaconMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.tutorialBeaconRing = new THREE.Mesh(beaconRingGeo, this.tutorialBeaconMat);
    this.tutorialBeaconRing.position.y = 0.08;
    this.tutorialBeaconRing.userData.ignoreCameraFade = true;
    this.tutorialBeaconPillar = new THREE.Mesh(beaconPillarGeo, this.tutorialBeaconMat);
    this.tutorialBeaconPillar.position.y = 0.08;
    this.tutorialBeaconPillar.userData.ignoreCameraFade = true;
    this.tutorialBeaconGroup.add(this.tutorialBeaconRing, this.tutorialBeaconPillar);
    this.tutorialBeaconGroup.visible = false;
    this.tutorialBeaconGroup.userData.ignoreCameraFade = true;
    this.root.add(this.tutorialBeaconGroup);
    this.sharedGeometries.push(beaconRingGeo, beaconPillarGeo);
    this.sharedMaterials.push(this.tutorialBeaconMat);

    // 6. Pooled Cut/Copy Selection Highlight & Multi-Building 3D Transparent Ghost Items
    const bpTileGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.94,
      0.06,
      CAPYTORIO_TILE_SIZE * 0.94
    );
    const bpTileMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.bpTileMat = bpTileMat;
    this.blueprintTileInstanced = new THREE.InstancedMesh(
      bpTileGeo,
      bpTileMat,
      MAX_BLUEPRINT_GHOST_TILES
    );
    this.blueprintTileInstanced.frustumCulled = false;
    this.blueprintTileInstanced.count = 0;
    this.blueprintTileInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.blueprintTileInstanced);

    // Pooled 3D Map Search Highlight Rings & Beacons (FFF-426 resource/building/recipe highlights)
    const searchRingGeo = new THREE.RingGeometry(0.76, 1.0, 28);
    searchRingGeo.rotateX(-Math.PI * 0.5);
    const searchRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    this.sharedGeometries.push(searchRingGeo);
    this.sharedMaterials.push(searchRingMat);
    this.mapSearchRingInstanced = new THREE.InstancedMesh(searchRingGeo, searchRingMat, 64);
    this.mapSearchRingInstanced.frustumCulled = false;
    this.mapSearchRingInstanced.count = 0;
    this.mapSearchRingInstanced.renderOrder = 24;
    this.mapSearchRingInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.mapSearchRingInstanced);

    const searchBeaconGeo = new THREE.CylinderGeometry(0.28, 0.52, 1.0, 10, 1, true);
    searchBeaconGeo.translate(0, 0.5, 0);
    const searchBeaconMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sharedGeometries.push(searchBeaconGeo);
    this.sharedMaterials.push(searchBeaconMat);
    this.mapSearchBeaconInstanced = new THREE.InstancedMesh(searchBeaconGeo, searchBeaconMat, 64);
    this.mapSearchBeaconInstanced.frustumCulled = false;
    this.mapSearchBeaconInstanced.count = 0;
    this.mapSearchBeaconInstanced.renderOrder = 23;
    this.mapSearchBeaconInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.mapSearchBeaconInstanced);

    this.altModePlaceholderMat = new THREE.SpriteMaterial({
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
    });
    this.altModePlaceholderMat.userData.sharedAsset = true;

    // FFF-442 Off-center yellow drop-lane chevron markers for placed inserters in Alt-mode
    const dropChevronGeo = new THREE.ConeGeometry(0.26, 0.56, 3);
    dropChevronGeo.rotateX(-Math.PI * 0.5);
    const dropChevronMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.sharedGeometries.push(dropChevronGeo);
    this.sharedMaterials.push(dropChevronMat);
    this.inserterDropArrowInstanced = new THREE.InstancedMesh(
      dropChevronGeo,
      dropChevronMat,
      MAX_INSERTER_DROP_ARROWS
    );
    this.inserterDropArrowInstanced.frustumCulled = false;
    this.inserterDropArrowInstanced.count = 0;
    this.inserterDropArrowInstanced.visible = false;
    this.inserterDropArrowInstanced.renderOrder = 18;
    this.inserterDropArrowInstanced.layers.set(CAPY_CRISP_OVERLAY_LAYER);
    this.inserterDropArrowInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.inserterDropArrowInstanced);
    this.autoCullInstancedMeshes.push(this.inserterDropArrowInstanced);

    // Translucent 3D holographic ghost materials for blueprint placement preview
    this.ghostValidPrimaryMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.48,
      roughness: 0.34,
      metalness: 0.22,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.ghostValidAccentMat = new THREE.MeshStandardMaterial({
      color: 0x86efac,
      emissive: 0x22c55e,
      emissiveIntensity: 0.68,
      roughness: 0.26,
      metalness: 0.16,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    });
    this.ghostInvalidPrimaryMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xdc2626,
      emissiveIntensity: 0.5,
      roughness: 0.34,
      metalness: 0.22,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.ghostInvalidAccentMat = new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      emissive: 0xef4444,
      emissiveIntensity: 0.72,
      roughness: 0.26,
      metalness: 0.16,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    });
    this.ghostBeltDeckValidMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.5,
      map: this.beltTrackTextures[0] ?? null,
      roughness: 0.38,
      metalness: 0.15,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
    });
    this.ghostBeltDeckInvalidMat = new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      emissive: 0xdc2626,
      emissiveIntensity: 0.5,
      map: this.beltTrackTextures[0] ?? null,
      roughness: 0.38,
      metalness: 0.15,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
    });
    this.ghostRoot.name = 'CapytorioBlueprintGhostRoot';
    this.ghostRoot.userData.ignoreCameraFade = true;
    this.root.add(this.ghostRoot);

    this.altModeRoot.name = 'CapytorioAltModeRoot';
    this.altModeRoot.userData.ignoreCameraFade = true;
    this.root.add(this.altModeRoot);

    this.sharedGeometries.push(ringGeo, bpTileGeo);
    this.sharedMaterials.push(
      ringMat,
      bpTileMat,
      this.altModePlaceholderMat,
      this.ghostValidPrimaryMat,
      this.ghostValidAccentMat,
      this.ghostInvalidPrimaryMat,
      this.ghostInvalidAccentMat,
      this.ghostBeltDeckValidMat,
      this.ghostBeltDeckInvalidMat
    );

    this.unsubscribeLua = subscribeCapytorioLuaChanges(() => {
      this.clearAltModeBadgeCache();
    });

    // Register only pure count-driven InstancedMesh pools owned by Capytorio3DRenderer so empty
    // belt/blueprint/search pools skip Three.js traversal & shader compilation until populated.
    // Toggle- or LOD-managed pools (e.g. powerWireRenderer.supplyMesh, trees, ores, cliffs) manage
    // their own visibility explicitly so auto-culling never overrides overlays or altitude LODs.
    this.autoCullInstancedMeshes.push(
      this.beltChassisInstanced,
      this.beltRailSideInstanced,
      this.beltSideBridgeInstanced,
      this.beltBucketInstanced,
      this.beltRampSkirtInstanced,
      ...this.beltDeckInstancedByTier,
      this.beltChassisCurveLeftInstanced,
      this.beltChassisCurveRightInstanced,
      this.beltRailCurveLeftInstanced,
      this.beltRailCurveRightInstanced,
      ...this.beltDeckCurveLeftByTier,
      ...this.beltDeckCurveRightByTier,
      this.blueprintTileInstanced,
      this.miningAreaOverlayInstanced,
      this.mapSearchRingInstanced,
      this.mapSearchBeaconInstanced
    );
    for (let i = 0; i < this.autoCullInstancedMeshes.length; i++) {
      this.autoCullInstancedMeshes[i].visible = false;
    }
    this.treeTrunkInstanced.visible = false;
    this.treeCanopyInstanced.visible = false;
    this.treeOrangeInstanced.visible = false;
    this.orePlateInstanced.visible = false;
    this.oreCrystalInstanced.visible = false;
    this.cliffInstanced.visible = false;
    this.cliffCapInstanced.visible = false;
    this.cliffScreeInstanced.visible = false;

    this.instancedMachineBatcher = new CapytorioInstancedMachineBatcher({
      root: this.root,
      materials: {
        instancedAccent: this.getCachedAccentMat(0xffffff),
        statusLampOn: this.matStatusLampOn,
        statusLampIdle: this.matStatusLampIdle,
        furnaceHearthActive: this.matFurnaceHearthActive,
        furnaceHearthIdle: this.matFurnaceHearthIdle,
        beltDeckMats: this.beltDeckMats,
      },
      createTemplate: (type, variantItemId) => this.createCompositeMachineMesh(type, variantItemId),
      disposeTemplate: (template) => this.disposeMachineGroupPerInstanceMaterials(template),
      emitHeldItem: (shape, worldMatrix, colorHex) => {
        const idx = _shapeCounts[shape];
        if (idx >= MAX_DYNAMIC_ITEM_SHAPE_CAPACITY) return;
        const instMesh = this.ensureItemShapePoolCapacity(shape, idx + 1);
        if (idx >= instMesh.instanceMatrix.count) return;
        instMesh.setMatrixAt(idx, worldMatrix);
        _color.setHex(colorHex);
        instMesh.setColorAt(idx, _color);
        _shapeCounts[shape] = idx + 1;
      },
    });
  }

  private syncAutoCulledInstancedVisibility(): void {
    const list = this.autoCullInstancedMeshes;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const shouldShow = m.count > 0;
      if (m.visible !== shouldShow) {
        m.visible = shouldShow;
      }
    }
  }

  /**
   * Ensures an `InstancedMesh` pool can hold at least `minRequired` instances, doubling capacity
   * on demand up to `maxCap` while preserving populated prefix matrices/colors and updating
   * `this.root` + `this.autoCullInstancedMeshes`. Zero allocations in steady state.
   */
  private growInstancedPool(
    current: THREE.InstancedMesh,
    minRequired: number,
    usedCount: number,
    maxCap: number,
    hasInstanceColor: boolean,
    inAutoCull: boolean
  ): THREE.InstancedMesh {
    const curCap = current.instanceMatrix.count;
    if (minRequired <= curCap || curCap >= maxCap) {
      return current;
    }
    let nextCap = curCap > 0 ? curCap : 256;
    while (nextCap < minRequired && nextCap < maxCap) {
      nextCap *= 2;
    }
    if (nextCap > maxCap) {
      nextCap = maxCap;
    }
    const next = new THREE.InstancedMesh(current.geometry, current.material, nextCap);
    next.frustumCulled = current.frustumCulled;
    next.count = 0;
    next.visible = current.visible;
    next.castShadow = current.castShadow;
    next.receiveShadow = current.receiveShadow;
    next.renderOrder = current.renderOrder;
    next.layers.mask = current.layers.mask;
    next.userData.ignoreCameraFade = current.userData.ignoreCameraFade;
    if (hasInstanceColor || current.instanceColor) {
      next.setColorAt(0, _growWhiteColor);
    }

    if (usedCount > 0) {
      (next.instanceMatrix.array as Float32Array).set(
        (current.instanceMatrix.array as Float32Array).subarray(0, usedCount * 16)
      );
      if (current.instanceColor && next.instanceColor) {
        (next.instanceColor.array as Float32Array).set(
          (current.instanceColor.array as Float32Array).subarray(0, usedCount * 3)
        );
      }
    }

    this.root.remove(current);
    current.dispose();
    this.root.add(next);
    if (inAutoCull) {
      const acIdx = this.autoCullInstancedMeshes.indexOf(current);
      if (acIdx >= 0) {
        this.autoCullInstancedMeshes[acIdx] = next;
      }
    }
    return next;
  }

  /**
   * Ensures the InstancedMesh pool for `shape` can hold at least `minRequired` instances,
   * growing in power-of-2 steps up to `MAX_DYNAMIC_ITEM_SHAPE_CAPACITY` while preserving
   * already-written matrices and colors for the current frame. Zero allocations in steady state.
   */
  private ensureItemShapePoolCapacity(
    shape: CapytorioItemShape,
    minRequired: number
  ): THREE.InstancedMesh {
    const current = this.itemInstancedByShape[shape];
    const next = this.growInstancedPool(
      current,
      minRequired,
      _shapeCounts[shape],
      MAX_DYNAMIC_ITEM_SHAPE_CAPACITY,
      true,
      false
    );
    if (next !== current) {
      this.itemInstancedByShape[shape] = next;
    }
    return next;
  }

  private getCachedBeltCurveShape(
    engine: CapytorioFactoryEngine,
    m: CapytorioMachine
  ): CapytorioBeltCurveShape {
    const cached = this.beltCurveCache.get(m.id);
    if (cached !== undefined) return cached;
    const shape = getBeltCurveShape(engine.occupancyGrid, m);
    this.beltCurveCache.set(m.id, shape);
    return shape;
  }

  private getCachedBeltSlopeInfo(
    engine: CapytorioFactoryEngine,
    m: CapytorioMachine
  ): CapytorioBeltSlopeInfo {
    const cached = this.beltSlopeCache.get(m.id);
    if (cached !== undefined) return cached;
    let slot = this.beltSlopePool[this.beltSlopePoolUsed];
    if (!slot) {
      slot = {
        entryY: 0,
        exitY: 0,
        midY: 0,
        deltaY: 0,
        grade: 0,
        pitchRad: 0,
        lenScale: 1,
        speedMult: 1,
        bucketGrowth01: 0,
      };
      this.beltSlopePool.push(slot);
    }
    this.beltSlopePoolUsed++;
    engine.getBeltTileSlopeInfo(m, slot);
    this.beltSlopeCache.set(m.id, slot);
    return slot;
  }

  private emitMachineBeltItems(
    engine: CapytorioFactoryEngine,
    m: CapytorioMachine,
    wx: number,
    wz: number,
    curveShape: CapytorioBeltCurveShape,
    subPixelShrink: number,
    precomputedStraightSlope: CapytorioBeltSlopeInfo | null = null
  ): void {
    const fwdDx = DIR_DX[m.dir];
    const fwdDz = DIR_DZ[m.dir];
    const rightDx = -fwdDz;
    const rightDz = fwdDx;
    const rotY = dirToRotY(m.dir);
    const baseCosY = DIR_COS_Y[m.dir];
    const baseSinY = DIR_SIN_Y[m.dir];
    const isStraightBelt = m.type === 'belt' && curveShape === 'straight';
    const straightSlope = isStraightBelt
      ? precomputedStraightSlope ?? this.getCachedBeltSlopeInfo(engine, m)
      : null;
    const items = m.beltItems;
    for (let bi = 0; bi < items.length; bi++) {
      const bItem = items[bi];
      const info = getCachedItemRenderInfo(bItem.item);
      const shape = info.shape;
      const stackH = bItem.stackCount && bItem.stackCount > 1 ? Math.min(4, bItem.stackCount) : 1;
      const idx = _shapeCounts[shape];
      const instMesh = this.ensureItemShapePoolCapacity(shape, idx + stackH);
      const maxCap = instMesh.instanceMatrix.count;
      if (idx >= maxCap) continue;

      const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
      const edge = bItem.edgeProgress ?? 0;
      let localX: number;
      let localZ: number;
      let tangentYaw: number;
      let rampYOffset = 0;
      let rampPitch = 0;
      let glideTurn = 0;
      if (m.type === 'splitter') {
        const side: 0 | 1 = bItem.splitterSide !== undefined ? bItem.splitterSide : lane;
        let sideOffsetX = (side === 1 ? 1 : -1) * (CAPYTORIO_TILE_SIZE * 0.5);
        if (
          bItem.splitterPrevSide !== undefined &&
          bItem.splitterPrevSide !== side &&
          bItem.progress < 0.64
        ) {
          const prevOffsetX = (bItem.splitterPrevSide === 1 ? 1 : -1) * (CAPYTORIO_TILE_SIZE * 0.5);
          const rawT = (bItem.progress - 0.48) / 0.16;
          const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
          const smoothT = t * t * (3 - 2 * t);
          sideOffsetX = prevOffsetX + (sideOffsetX - prevOffsetX) * smoothT;
        }
        localX = sideOffsetX + (lane === 1 ? BELT_LANE_OFFSET_M : -BELT_LANE_OFFSET_M);
        localZ = (0.5 - bItem.progress) * CAPYTORIO_TILE_SIZE - edge * 0.42;
        tangentYaw = 0;
      } else if (
        isStraightBelt &&
        bItem.sideGlideX === undefined &&
        bItem.sideGlideZ === undefined
      ) {
        localX = lane === 1 ? BELT_LANE_OFFSET_M : -BELT_LANE_OFFSET_M;
        localZ = (0.5 - bItem.progress) * CAPYTORIO_TILE_SIZE - edge * 0.42;
        tangentYaw = 0;
      } else {
        evalBeltItemLocalPose(curveShape, lane, bItem.progress, _itemPoseScratch);
        glideTurn = applyBeltItemSideGlideToPose(bItem, _itemPoseScratch);
        localX = _itemPoseScratch[0];
        localZ = _itemPoseScratch[1] - edge * 0.42;
        tangentYaw = _itemPoseScratch[2];
        if (m.type === 'tunnel') {
          evalUndergroundBeltItemRampPose(
            engine.getTunnelRole(m),
            bItem.progress,
            _tunnelRampScratch
          );
          const rampBlend = 1 - glideTurn;
          rampYOffset = _tunnelRampScratch[0] * rampBlend;
          rampPitch = _tunnelRampScratch[1] * rampBlend;
        }
      }

      const worldX = wx + rightDx * localX - fwdDx * localZ;
      const worldZ = wz + rightDz * localX - fwdDz * localZ;
      let groundY = 0;
      let slopePitch = 0;
      let bucketLift = 0;
      if (straightSlope !== null && glideTurn <= 1e-4) {
        const t = bItem.progress < 0 ? 0 : bItem.progress > 1 ? 1 : bItem.progress;
        groundY = straightSlope.entryY + straightSlope.deltaY * t;
        slopePitch = straightSlope.pitchRad;
        bucketLift = straightSlope.bucketGrowth01 * 0.045;
      } else {
        groundY = engine.sampleGroundHeightWorldLocal(
          worldX - CAPYTORIO_WORLD_ORIGIN_X,
          worldZ - CAPYTORIO_WORLD_ORIGIN_Z
        );
      }
      let bioDogBackLift = 0;
      if (this.visualTheme === 'bio') {
        if (m.type === 'belt' || m.type === 'splitter') {
          bioDogBackLift = BIO_DOG_BELT_ITEM_LIFT_Y;
        } else if (m.type === 'tunnel') {
          // Sit flush at dog-back height (+0.50 m) across the surface entrance/exit lips
          // (p <= 0.24 input / p >= 0.76 output) and smoothly decay to 0 along the burrow ramp
          // so midpoint (p = 0.5) and deep-shaft items descend cleanly underground without a step pop.
          const rawDropT = -rampYOffset / UNDERGROUND_RAMP_DROP_M;
          const dropT = rawDropT < 0 ? 0 : rawDropT > 1 ? 1 : rawDropT;
          const surfaceFactor = 1 - dropT;
          bioDogBackLift =
            BIO_DOG_BELT_ITEM_LIFT_Y * surfaceFactor * surfaceFactor * surfaceFactor;
        }
      }
      const baseWorldY =
        groundY + BELT_SURFACE_Y + bioDogBackLift + rampYOffset + bucketLift - edge * edge * 0.065;
      const rx = slopePitch + rampPitch - edge * 0.85;
      const cosY = tangentYaw === 0 ? baseCosY : Math.cos(rotY + tangentYaw);
      const sinY = tangentYaw === 0 ? baseSinY : Math.sin(rotY + tangentYaw);
      for (let sk = 0; sk < stackH; sk++) {
        const sIdx = _shapeCounts[shape];
        if (sIdx >= maxCap) break;
        writeBeltItemMatrixAndColor(
          instMesh,
          sIdx,
          worldX,
          baseWorldY + sk * 0.14,
          worldZ,
          rx,
          cosY,
          sinY,
          subPixelShrink,
          info.r,
          info.g,
          info.b
        );
        _shapeCounts[shape] = sIdx + 1;
      }
    }
  }

  private clearAltModeBadgeCache(): void {
    for (let i = 0; i < this.altModeSpritePool.length; i++) {
      const sp = this.altModeSpritePool[i];
      sp.material = this.altModePlaceholderMat;
      sp.visible = false;
    }
    this.altModeMatCache.forEach((mat) => mat.dispose());
    this.altModeTexCache.forEach((tex) => tex.dispose());
    this.altModeMatCache.clear();
    this.altModeTexCache.clear();
  }

  private getOrCreateAltModeSprite(idx: number): THREE.Sprite {
    while (this.altModeSpritePool.length <= idx) {
      const sprite = new THREE.Sprite(this.altModePlaceholderMat);
      sprite.visible = false;
      sprite.renderOrder = 12;
      sprite.layers.set(CAPY_CRISP_OVERLAY_LAYER);
      sprite.userData.ignoreCameraFade = true;
      this.altModeRoot.add(sprite);
      this.altModeSpritePool.push(sprite);
    }
    return this.altModeSpritePool[idx];
  }

  private getAltModeMaterial(spec: CapytorioAltBadgeSpec): THREE.SpriteMaterial {
    const key = spec.key;
    const existing = this.altModeMatCache.get(key);
    if (existing) {
      // Refresh LRU recency on hit
      this.altModeMatCache.delete(key);
      this.altModeMatCache.set(key, existing);
      return existing;
    }

    // Enforce 192-entry LRU eviction cap so large factories with >64 distinct recipes/fluids never thrash per-frame
    while (this.altModeMatCache.size >= 192) {
      const oldestKey = this.altModeMatCache.keys().next().value;
      if (oldestKey === undefined) break;
      const evictedMat = this.altModeMatCache.get(oldestKey);
      this.altModeMatCache.delete(oldestKey);
      if (evictedMat) {
        for (let i = 0; i < this.altModeSpritePool.length; i++) {
          const sp = this.altModeSpritePool[i];
          if (sp.material === evictedMat) {
            sp.material = this.altModePlaceholderMat;
            sp.visible = false;
          }
        }
        evictedMat.dispose();
      }
      const evictedTex = this.altModeTexCache.get(oldestKey);
      if (evictedTex) {
        this.altModeTexCache.delete(oldestKey);
        evictedTex.dispose();
      }
    }

    let tex: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      // 256x256 power-of-two canvas rendering crisp Factorio-style icon-only Alt-Mode medallion
      const S = 256;
      const canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        drawCapytorioAltBadgeToCanvas(ctx, S, spec);
        const canvasTex = new THREE.CanvasTexture(canvas);
        canvasTex.colorSpace = THREE.SRGBColorSpace;
        canvasTex.generateMipmaps = true;
        canvasTex.minFilter = THREE.LinearMipmapNearestFilter;
        canvasTex.magFilter = THREE.LinearFilter;
        canvasTex.anisotropy = 4;
        canvasTex.needsUpdate = true;
        tex = canvasTex;
        this.altModeTexCache.set(key, canvasTex);
        scheduleCanonicalAltBadgeSvgUpgrade(ctx, S, spec, () => {
          if (this.altModeTexCache.get(key) === canvasTex) {
            canvasTex.needsUpdate = true;
          }
        });
      }
    }

    const mat = new THREE.SpriteMaterial({
      map: tex ?? null,
      color: tex ? 0xffffff : 0xf8fafc,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.altModeMatCache.set(key, mat);
    return mat;
  }

  private fillAltModeBadge(engine: CapytorioFactoryEngine, m: CapytorioMachine): boolean {
    return populateCapytorioAltBadgeSpec(engine, m, _altBadgeScratch);
  }

  private buildLandingBeaconLandmark(): void {
    // Sculpted Home Landing Pad at origin (0, 0) combining an armored octagonal landing deck,
    // glowing 12 MW starter power-core ring, and an integrated starter supply storage chest.
    const pad = new THREE.Group();
    pad.position.set(CAPYTORIO_WORLD_ORIGIN_X, 0, CAPYTORIO_WORLD_ORIGIN_Z);

    // Low-profile octagonal armored landing deck + bevelled rim
    const deckLower = new THREE.CylinderGeometry(2.38, 2.68, 0.14, 8);
    deckLower.translate(0, 0.07, 0);
    const deckUpper = new THREE.CylinderGeometry(2.02, 2.24, 0.08, 8);
    deckUpper.translate(0, 0.18, 0);
    const baseGeo = mergeSimpleIndexedGeometries([deckLower, deckUpper]);
    const base = new THREE.Mesh(baseGeo, this.matSteelDark);
    base.castShadow = true;
    base.receiveShadow = true;
    pad.add(base);

    // Hazard-striped perimeter safety trim + painted "H" landing pad bars
    const hazardRing = new THREE.CylinderGeometry(2.14, 2.22, 0.04, 8);
    hazardRing.translate(0, 0.16, 0);
    const hLeft = new THREE.BoxGeometry(0.24, 0.03, 1.48);
    hLeft.translate(-0.56, 0.23, 0.08);
    const hRight = new THREE.BoxGeometry(0.24, 0.03, 1.48);
    hRight.translate(0.56, 0.23, 0.08);
    const hCross = new THREE.BoxGeometry(1.12, 0.03, 0.24);
    hCross.translate(0, 0.23, 0.08);
    const hazardGeo = mergeSimpleIndexedGeometries([hazardRing, hLeft, hRight, hCross]);
    const hazardMesh = new THREE.Mesh(hazardGeo, this.matHazardYellow);
    hazardMesh.receiveShadow = true;
    pad.add(hazardMesh);

    // Integrated Starter Supply Storage Chest + 4 perimeter power pylons on pad rim
    const steelParts: THREE.BufferGeometry[] = [];
    const chestBody = new THREE.BoxGeometry(1.18, 0.62, 0.68);
    chestBody.translate(0, 0.49, -1.62);
    steelParts.push(chestBody);
    const chestLid = new THREE.BoxGeometry(1.24, 0.14, 0.74);
    chestLid.translate(0, 0.85, -1.62);
    steelParts.push(chestLid);
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI * 0.5 + Math.PI * 0.25;
      const post = new THREE.CylinderGeometry(0.11, 0.15, 0.42, 6);
      post.translate(Math.cos(ang) * 2.15, 0.34, Math.sin(ang) * 2.15);
      steelParts.push(post);
    }
    const steelGeo = mergeSimpleIndexedGeometries(steelParts);
    const steelMesh = new THREE.Mesh(steelGeo, this.matSteelLight);
    steelMesh.castShadow = true;
    steelMesh.receiveShadow = true;
    pad.add(steelMesh);

    // Copper power bus conduits & chest brass clasps
    const copperParts: THREE.BufferGeometry[] = [];
    const claspL = new THREE.BoxGeometry(0.14, 0.16, 0.08);
    claspL.translate(-0.34, 0.72, -1.26);
    const claspR = new THREE.BoxGeometry(0.14, 0.16, 0.08);
    claspR.translate(0.34, 0.72, -1.26);
    const busL = new THREE.CylinderGeometry(0.06, 0.06, 0.95, 6);
    busL.rotateZ(Math.PI * 0.5);
    busL.translate(-1.05, 0.26, -1.55);
    const busR = new THREE.CylinderGeometry(0.06, 0.06, 0.95, 6);
    busR.rotateZ(Math.PI * 0.5);
    busR.translate(1.05, 0.26, -1.55);
    copperParts.push(claspL, claspR, busL, busR);
    const copperGeo = mergeSimpleIndexedGeometries(copperParts);
    const copperMesh = new THREE.Mesh(copperGeo, this.matCopper);
    pad.add(copperMesh);

    // Glowing cyan power-core perimeter ring (visualizes the 12 MW starter power grid)
    const powerRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.35,
      roughness: 0.16,
      metalness: 0.28,
    });
    const dishGeo = new THREE.TorusGeometry(1.56, 0.055, 8, 32);
    dishGeo.rotateX(Math.PI * 0.5);
    const dish = new THREE.Mesh(dishGeo, powerRingMat);
    dish.position.y = 0.24;
    pad.add(dish);
    this.beaconDishRing = dish;

    // Floating cyan power & supply hologram crystal above the starter chest locker
    const orbGeo = new THREE.OctahedronGeometry(0.24, 0);
    const orb = new THREE.Mesh(orbGeo, powerRingMat);
    orb.position.set(0, 1.32, -1.62);
    pad.add(orb);
    this.beaconOrb = orb;

    this.sharedGeometries.push(baseGeo, hazardGeo, steelGeo, copperGeo, dishGeo, orbGeo);
    this.sharedMaterials.push(powerRingMat);

    this.landingPadRoot = pad;
    this.landingPadPowerMat = powerRingMat;
    this.beaconPillarGroup.add(pad);
    this.beaconPillarGroup.userData.__occluderRoot = this.beaconPillarGroup;
    pad.traverse((node) => {
      node.userData.__occluderRoot = this.beaconPillarGroup;
    });
  }

  /**
   * Controls the smooth deployment animation [0..1] of the Home Landing Pad at (0, 0)
   * when the UFO descends and places the pad on the surface. Zero heap allocations.
   */
  public setLandingPadDeployProgress(progress01: number): void {
    const clamped = !Number.isFinite(progress01)
      ? 1.0
      : progress01 <= 0
        ? 0
        : progress01 >= 1
          ? 1
          : progress01;
    this.landingPadDeploy01 = clamped;
    this.applyLandingPadDeployTransform(true);
  }

  private applyLandingPadDeployTransform(allowVisible: boolean): void {
    const p = this.landingPadDeploy01;
    if (!allowVisible || p <= 0.002) {
      this.beaconPillarGroup.visible = false;
      return;
    }
    this.beaconPillarGroup.visible = true;
    if (!this.landingPadRoot) return;
    if (p >= 0.999) {
      this.landingPadRoot.scale.set(1, 1, 1);
      this.landingPadRoot.position.set(
        CAPYTORIO_WORLD_ORIGIN_X,
        this.landingPadGroundY,
        CAPYTORIO_WORLD_ORIGIN_Z
      );
      if (this.landingPadPowerMat) {
        this.landingPadPowerMat.emissiveIntensity = 1.35;
      }
      return;
    }
    const u = 1 - p;
    const easeOut = 1 - u * u * u;
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const back = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
    const horizScale = Math.max(0.05, back);
    const vertScale = 0.1 + 0.9 * easeOut;
    const dropY = this.landingPadGroundY + 0.48 * (1 - easeOut);
    this.landingPadRoot.scale.set(horizScale, vertScale, horizScale);
    this.landingPadRoot.position.set(CAPYTORIO_WORLD_ORIGIN_X, dropY, CAPYTORIO_WORLD_ORIGIN_Z);
    if (this.landingPadPowerMat) {
      this.landingPadPowerMat.emissiveIntensity = 1.35 + (1 - easeOut) * 3.1;
    }
  }

  private getCachedMachineGeo(
    key: string,
    factory: () => THREE.BufferGeometry
  ): THREE.BufferGeometry {
    let geo = this.machineGeoCache.get(key);
    if (!geo) {
      geo = factory();
      this.machineGeoCache.set(key, geo);
      this.sharedGeometries.push(geo);
    }
    return geo;
  }

  private getCachedAccentMat(colorHex: number): THREE.MeshStandardMaterial {
    let mat = this.accentMatCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        map: this.paintedEnamelTex ?? null,
        bumpMap: this.industrialPlateBumpTex ?? null,
        bumpScale: 0.024,
        roughness: 0.6,
        metalness: 0.14,
        envMapIntensity: 0.4,
      });
      this.accentMatCache.set(colorHex, mat);
      this.sharedMaterials.push(mat);
    }
    return mat;
  }

  private getCachedHeldItemMat(colorHex: number): THREE.MeshStandardMaterial {
    let mat = this.heldItemMatCache.get(colorHex);
    if (!mat) {
      mat = createMultiToneHeldItemMaterial(colorHex);
      this.heldItemMatCache.set(colorHex, mat);
      this.sharedMaterials.push(mat);
    }
    return mat;
  }

  public getPbrCalibrationSummary(): {
    steelDarkRoughness: number;
    steelLightRoughness: number;
    steelLightEnvMapIntensity: number;
    brassRoughness: number;
    copperRoughness: number;
  } {
    return {
      steelDarkRoughness: this.matSteelDark.roughness,
      steelLightRoughness: this.matSteelLight.roughness,
      steelLightEnvMapIntensity: this.matSteelLight.envMapIntensity,
      brassRoughness: this.matBrass.roughness,
      copperRoughness: this.matCopper.roughness,
    };
  }

  /**
   * Returns only the tall Drop-Pod Beacon landmark (when requested in 3D chase camera mode).
   * Low-profile factory floor machines (furnaces, inserters, drills, etc.) are NEVER faded by
   * camera sightline rays, eliminating partial sub-mesh disappearance and shader compile stalls.
   */
  public collectOccluderCandidates(
    out: THREE.Object3D[],
    includeTallLandmark: boolean = true
  ): void {
    if (includeTallLandmark && this.beaconPillarGroup.visible) {
      out.push(this.beaconPillarGroup);
    }
  }

  private acquireMachineGroup(type: CapytorioMachineType, variantItemId?: string): THREE.Group {
    const meshKey = resolveMachineMeshKey(type, variantItemId, this.visualTheme);
    const pool = this.inactivePoolByType.get(meshKey);
    if (pool && pool.length > 0) {
      const g = pool.pop()!;
      g.visible = true;
      g.userData.lastTransformRev = -1;
      g.userData.cachedGroundHeightRev = -1;
      g.userData.cachedGroundEngine = null;
      g.userData.lastIkPhase = Number.NaN;
      return g;
    }
    const created = this.createCompositeMachineMesh(type, variantItemId);
    freezeStaticMachineGroupMatrices(created);
    return created;
  }

  private disposeMachineGroupPerInstanceMaterials(group: THREE.Group): void {
    const heatGlowMat = group.userData.heatGlowMat as THREE.Material | undefined;
    if (heatGlowMat && !heatGlowMat.userData?.sharedAsset) {
      heatGlowMat.dispose();
      delete group.userData.heatGlowMat;
    }
    const lampBulbMat = group.userData.lampBulbMat as THREE.Material | undefined;
    if (lampBulbMat && !lampBulbMat.userData?.sharedAsset) {
      lampBulbMat.dispose();
      delete group.userData.lampBulbMat;
    }
    const accumulatorGlowMat = group.userData.accumulatorGlowMat as THREE.Material | undefined;
    if (accumulatorGlowMat && !accumulatorGlowMat.userData?.sharedAsset) {
      accumulatorGlowMat.dispose();
      delete group.userData.accumulatorGlowMat;
    }
    const powerSwitchLedMat = group.userData.powerSwitchLedMat as THREE.Material | undefined;
    if (powerSwitchLedMat && !powerSwitchLedMat.userData?.sharedAsset) {
      powerSwitchLedMat.dispose();
      delete group.userData.powerSwitchLedMat;
    }
    const speakerBeaconMat = group.userData.speakerBeaconMat as THREE.Material | undefined;
    if (speakerBeaconMat && !speakerBeaconMat.userData?.sharedAsset) {
      speakerBeaconMat.dispose();
      delete group.userData.speakerBeaconMat;
    }
  }

  private releaseMachineGroup(meshKey: string, group: THREE.Group): void {
    group.visible = false;
    this.root.remove(group);
    let pool = this.inactivePoolByType.get(meshKey);
    if (!pool) {
      pool = [];
      this.inactivePoolByType.set(meshKey, pool);
    }
    // Cap pooled inactive machine groups per variant so surface switches / panning never retain unbounded groups
    if (pool.length >= 64) {
      this.disposeMachineGroupPerInstanceMaterials(group);
      return;
    }
    pool.push(group);
  }

  private createCompositeMachineMesh(
    type: CapytorioMachineType,
    variantItemId?: string
  ): THREE.Group {
    const g = new THREE.Group();
    const spec = CAPYTORIO_MACHINE_SPECS[type];
    const meshKey = resolveMachineMeshKey(type, variantItemId, this.visualTheme);
    const variantSpec = variantItemId ? resolveCapytorioPlaceableSpec(variantItemId) : null;
    const initialTint = variantSpec?.tintHex ?? spec.colorHex;
    const accentMat = this.getCachedAccentMat(initialTint);
    const accentMeshes: THREE.Mesh[] = [];
    g.userData.meshKey = meshKey;
    g.userData.machineType = type;
    g.userData.accentMeshes = accentMeshes;
    g.userData.appliedTintHex = initialTint;
    g.userData.__occluderRoot = g;
    g.userData.ignoreCameraFade = true;

    // Living Bio-World default theme pack models (Classic Mechanical theme pack bypasses cleanly!)
    const effectiveBioVariantId =
      variantItemId ??
      (type === 'drill'
        ? 'electric_mining_drill'
        : type === 'lab'
          ? 'lab'
          : type === 'splitter'
            ? 'splitter'
            : type === 'tunnel'
              ? 'underground_belt'
              : type === 'boiler'
                ? 'boiler'
                : type === 'generator'
                  ? 'steam_engine'
                  : undefined);
    if (
      this.visualTheme === 'bio' &&
      effectiveBioVariantId &&
      isCapytorioBioModelVariant(effectiveBioVariantId)
    ) {
      const bioGroup = createBioMachineModel(effectiveBioVariantId);
      if (bioGroup) {
        while (bioGroup.children.length > 0) {
          g.add(bioGroup.children[0]);
        }
        const ud = bioGroup.userData;
        if (ud.gearA) g.userData.gearA = ud.gearA;
        if (ud.gearB) g.userData.gearB = ud.gearB;
        if (ud.pressHead) g.userData.pressHead = ud.pressHead;
        if (ud.spinPart) g.userData.spinPart = ud.spinPart;
        if (ud.spinBaseY !== undefined) g.userData.spinBaseY = ud.spinBaseY;
        if (ud.labRingA) g.userData.labRingA = ud.labRingA;
        if (ud.labRingB) g.userData.labRingB = ud.labRingB;
        if (ud.tunnelInputRoot) g.userData.tunnelInputRoot = ud.tunnelInputRoot;
        if (ud.tunnelOutputRoot) g.userData.tunnelOutputRoot = ud.tunnelOutputRoot;
        if (ud.beltDeckMeshes) g.userData.beltDeckMeshes = ud.beltDeckMeshes;
        if (ud.statusLamp) g.userData.statusLamp = ud.statusLamp;
        if (ud.roboDrones) g.userData.roboDrones = ud.roboDrones;
        if (ud.isRadarDish) g.userData.isRadarDish = ud.isRadarDish;
        if (ud.asymmetricChute) g.userData.asymmetricChute = ud.asymmetricChute;
        if (ud.asymmetricMirrorPart) g.userData.asymmetricMirrorPart = ud.asymmetricMirrorPart;
        if (ud.asymmetricLeftPart) g.userData.asymmetricLeftPart = ud.asymmetricLeftPart;
        if (ud.asymmetricRightPart) g.userData.asymmetricRightPart = ud.asymmetricRightPart;
        if (Array.isArray(ud.accentMeshes)) {
          for (let ai = 0; ai < ud.accentMeshes.length; ai++) {
            accentMeshes.push(ud.accentMeshes[ai] as THREE.Mesh);
          }
        }
        if (ud.hearthMesh) g.userData.hearthMesh = ud.hearthMesh;
        if (ud.fireboxMesh) g.userData.fireboxMesh = ud.fireboxMesh;
        if (ud.flywheel) g.userData.flywheel = ud.flywheel;
        if (ud.flywheelAxisZ) g.userData.flywheelAxisZ = ud.flywheelAxisZ;
        if (ud.isPumpImpeller) g.userData.isPumpImpeller = ud.isPumpImpeller;
        if (ud.isSentryTurret) g.userData.isSentryTurret = ud.isSentryTurret;
        if (ud.isRocketSilo) g.userData.isRocketSilo = ud.isRocketSilo;
        if (ud.siloRocketGroup) g.userData.siloRocketGroup = ud.siloRocketGroup;
        if (ud.solarTiltHeads) g.userData.solarTiltHeads = ud.solarTiltHeads;
        if (ud.accumulatorGlowMat) g.userData.accumulatorGlowMat = ud.accumulatorGlowMat;
        if (ud.gateLeaf) g.userData.gateLeaf = ud.gateLeaf;
        if (ud.nuclearCore) g.userData.nuclearCore = ud.nuclearCore;
        if (ud.heatGlowMat) g.userData.heatGlowMat = ud.heatGlowMat;
        if (ud.lampBulbMat) g.userData.lampBulbMat = ud.lampBulbMat;
        if (ud.powerSwitchLedMat) g.userData.powerSwitchLedMat = ud.powerSwitchLedMat;
        if (ud.speakerBeaconMat) g.userData.speakerBeaconMat = ud.speakerBeaconMat;
        if (ud.labCoreMesh) g.userData.labCoreMesh = ud.labCoreMesh;
        if (ud.isRefinery) g.userData.isRefinery = ud.isRefinery;
        if (ud.isChemPlant) g.userData.isChemPlant = ud.isChemPlant;
        if (ud.isPumpjackBeam) g.userData.isPumpjackBeam = ud.isPumpjackBeam;
        if (ud.turret) g.userData.turret = ud.turret;
        if (ud.shoulderPivot) g.userData.shoulderPivot = ud.shoulderPivot;
        if (ud.elbowPivot) g.userData.elbowPivot = ud.elbowPivot;
        if (ud.wristPivot) g.userData.wristPivot = ud.wristPivot;
        if (ud.jawL) g.userData.jawL = ud.jawL;
        if (ud.jawR) g.userData.jawR = ud.jawR;
        if (ud.heldMount) g.userData.heldMount = ud.heldMount;
        return g;
      }
    }

    // Stepped cast-iron plinth with corner anchor bolts sitting flush on y = 0
    let planetSkipsPlinth = false;
    if (variantItemId) {
      for (let pi = 0; pi < REGISTERED_PLANET_MODEL_REGISTRIES.length; pi++) {
        if (REGISTERED_PLANET_MODEL_REGISTRIES[pi].skipsDefaultPlinth(variantItemId)) {
          planetSkipsPlinth = true;
          break;
        }
      }
    }
    if (
      type !== 'tunnel' &&
      type !== 'splitter' &&
      !variantSkipsDefaultPlinth(variantItemId) &&
      !planetSkipsPlinth
    ) {
      const plinth = new THREE.Mesh(
        this.getCachedMachineGeo('plinth', () => {
              const parts: THREE.BufferGeometry[] = [];
              const lower = createChamferedBoxGeometry(2.12, 0.15, 2.12, 0.16);
              lower.translate(0, 0.075, 0);
              parts.push(lower);
              const upper = createChamferedBoxGeometry(1.94, 0.1, 1.94, 0.14);
              upper.translate(0, 0.195, 0);
              parts.push(upper);
              const boltOff = 0.88;
              for (const bx of [-boltOff, boltOff]) {
                for (const bz of [-boltOff, boltOff]) {
                  const pad = new THREE.CylinderGeometry(0.11, 0.14, 0.16, 6);
                  pad.translate(bx, 0.12, bz);
                  parts.push(pad);
                }
              }
              return mergeSimpleIndexedGeometries(parts);
            }),
        this.matSteelDark
      );
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      g.add(plinth);
    }

    // Dedicated procedural 3D silhouette for distinct placeable building variants (core + lazy planet chunks)
    if (variantItemId) {
      const buildCtx = {
        getCachedGeo: (key: string, builder: () => THREE.BufferGeometry) =>
          this.getCachedMachineGeo(key, builder),
        chamferedBox: (w: number, h: number, d: number, bevel = 0.08) =>
          createChamferedBoxGeometry(w, h, d, bevel),
        mergeGeos: (geos: THREE.BufferGeometry[]) => mergeSimpleIndexedGeometries(geos),
        mats: this.variantMats,
        accentMat,
        accentMeshes,
      };
      if (
        DEDICATED_CAPYTORIO_VARIANT_MODELS.has(variantItemId) &&
        buildDedicatedVariantModel(variantItemId, g, buildCtx)
      ) {
        g.traverse((node) => {
          node.userData.__occluderRoot = g;
          node.userData.ignoreCameraFade = true;
        });
        return g;
      }
      for (let pi = 0; pi < REGISTERED_PLANET_MODEL_REGISTRIES.length; pi++) {
        const planetGroup = REGISTERED_PLANET_MODEL_REGISTRIES[pi].buildVariantModel(
          variantItemId,
          buildCtx,
          type
        );
        if (planetGroup) {
          g.add(planetGroup);
          g.traverse((node) => {
            node.userData.__occluderRoot = g;
            node.userData.ignoreCameraFade = true;
          });
          return g;
        }
      }
    }

    if (type === 'drill') {
      // Heavy A-frame truss mining rig + hydraulic guide pistons + fluted auger + hazard chute
      const frame = new THREE.Mesh(
        this.getCachedMachineGeo('drill_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.74, 0.74]) {
            const legF = new THREE.BoxGeometry(0.18, 1.48, 0.22);
            legF.rotateX(0.14);
            legF.translate(sx, 0.92, -0.34);
            parts.push(legF);

            const legB = new THREE.BoxGeometry(0.18, 1.48, 0.22);
            legB.rotateX(-0.14);
            legB.translate(sx, 0.92, 0.34);
            parts.push(legB);

            const cross = new THREE.BoxGeometry(0.14, 0.14, 0.88);
            cross.translate(sx, 0.78, 0);
            parts.push(cross);

            const piston = new THREE.CylinderGeometry(0.08, 0.08, 1.24, 8);
            piston.translate(sx * 0.72, 0.88, 0);
            parts.push(piston);
          }
          // Floor collar around drill bore
          const boreRing = new THREE.TorusGeometry(0.54, 0.08, 8, 16);
          boreRing.rotateX(Math.PI * 0.5);
          boreRing.translate(0, 0.28, 0);
          parts.push(boreRing);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelLight
      );
      frame.castShadow = true;
      frame.receiveShadow = true;
      g.add(frame);

      const motor = new THREE.Mesh(
        this.getCachedMachineGeo('drill_motor', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Open twin-motor gantry flanking an exposed central drill rotary well
          for (const sx of [-0.66, 0.66]) {
            const pod = createChamferedBoxGeometry(0.56, 0.44, 1.18, 0.1);
            pod.translate(sx, 1.62, 0.04);
            parts.push(pod);
          }
          // Rear bridge deck connecting twin drive pods (leaves center rotary spindle open!)
          const rearBridge = createChamferedBoxGeometry(1.76, 0.34, 0.42, 0.08);
          rearBridge.translate(0, 1.64, 0.52);
          parts.push(rearBridge);
          // Front cross-beam tie
          const frontBeam = createChamferedBoxGeometry(1.72, 0.24, 0.28, 0.06);
          frontBeam.translate(0, 1.62, -0.5);
          parts.push(frontBeam);
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      motor.castShadow = true;
      motor.receiveShadow = true;
      g.add(motor);
      accentMeshes.push(motor);

      const drillTrim = new THREE.Mesh(
        this.getCachedMachineGeo('drill_trim', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Heavy central dark-steel rotary gearbox collar + twin exhaust mufflers
          const wellRing = new THREE.TorusGeometry(0.46, 0.085, 8, 16);
          wellRing.rotateX(Math.PI * 0.5);
          wellRing.translate(0, 1.76, 0);
          parts.push(wellRing);
          for (const sx of [-0.68, 0.68]) {
            const vent = new THREE.BoxGeometry(0.32, 0.1, 0.72);
            vent.translate(sx, 1.88, 0.04);
            parts.push(vent);
          }
          const muffler = new THREE.CylinderGeometry(0.12, 0.14, 0.58, 8);
          muffler.translate(0.62, 2.02, 0.56);
          parts.push(muffler);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelDark
      );
      drillTrim.castShadow = true;
      g.add(drillTrim);

      const augerGroup = new THREE.Group();
      augerGroup.position.set(0, 0.88, 0);
      const augerMesh = new THREE.Mesh(
        this.getCachedMachineGeo('drill_auger', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Tapered fluted drill bit via LatheGeometry
          const bitPts = [
            new THREE.Vector2(0.01, -0.62),
            new THREE.Vector2(0.18, -0.36),
            new THREE.Vector2(0.32, -0.05),
            new THREE.Vector2(0.44, 0.34),
            new THREE.Vector2(0.24, 0.62),
            new THREE.Vector2(0.2, 1.06),
            new THREE.Vector2(0.01, 1.08),
          ];
          parts.push(new THREE.LatheGeometry(bitPts, 10));
          // Stepped helical cutting flight collars
          const flightSpecs: Array<[number, number, number]> = [
            [-0.24, 0.25, 0.055],
            [0.02, 0.35, 0.065],
            [0.28, 0.44, 0.075],
          ];
          for (let i = 0; i < flightSpecs.length; i++) {
            const [fy, fr, ft] = flightSpecs[i];
            const ring = new THREE.TorusGeometry(fr, ft, 6, 14);
            ring.rotateX(Math.PI * 0.5 + 0.16);
            ring.rotateY(i * 1.1);
            ring.translate(0, fy, 0);
            parts.push(ring);
          }
          // Exposed overhead spinning 8-tooth rotary drive wheel visible from oblique camera!
          const topWheel = createSpurGearGeometry(8, 0.44, 0.33, 0.1, 0.14);
          topWheel.translate(0, 1.02, 0);
          parts.push(topWheel);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matBrass
      );
      augerMesh.castShadow = true;
      augerGroup.add(augerMesh);
      g.add(augerGroup);
      g.userData.spinPart = augerGroup;

      const chute = new THREE.Mesh(
        this.getCachedMachineGeo('drill_chute', () => {
          const hood = createChamferedBoxGeometry(0.68, 0.36, 0.66, 0.08);
          hood.translate(0, 0.4, -0.96);
          return hood;
        }),
        this.matHazardYellow
      );
      chute.castShadow = true;
      g.add(chute);

      const mouth = new THREE.Mesh(
        this.getCachedMachineGeo('drill_mouth', () => new THREE.BoxGeometry(0.48, 0.22, 0.1)),
        this.matDarkVoid
      );
      mouth.position.set(0, 0.36, -1.26);
      g.add(mouth);

      const lamp = new THREE.Mesh(
        this.getCachedMachineGeo('machine_status_lamp', () => new THREE.SphereGeometry(0.11, 8, 6)),
        this.matStatusLampOn
      );
      lamp.position.set(0, 2.15, -0.26);
      g.add(lamp);
      g.userData.statusLamp = lamp;
    } else if (type === 'inserter') {
      // Articulated Factorio servo inserter with hydraulic rods + paired pneumatic pincer claws
      // Pooled geometry budget strictly <= 22 across all instances (currently 20 total incl. 8 held shapes)
      const ped = new THREE.Mesh(
        this.getCachedMachineGeo('ins_ped', () => {
          const lower = new THREE.CylinderGeometry(0.64, 0.76, 0.16, 8);
          lower.translate(0, 0.29, 0);
          const flange = new THREE.CylinderGeometry(0.46, 0.54, 0.14, 8);
          flange.translate(0, 0.4, 0);
          return mergeSimpleIndexedGeometries([lower, flange]);
        }),
        this.matSteelLight
      );
      ped.castShadow = true;
      ped.receiveShadow = true;
      g.add(ped);

      const turret = new THREE.Group();
      turret.position.set(0, 0.42, 0);

      const turretCollar = new THREE.Mesh(
        this.getCachedMachineGeo('ins_collar', () => {
          const core = new THREE.CylinderGeometry(0.38, 0.46, 0.24, 8);
          core.translate(0, 0.1, 0);
          const servoPod = createChamferedBoxGeometry(0.56, 0.22, 0.42, 0.06);
          servoPod.translate(0, 0.12, 0.18);
          return mergeSimpleIndexedGeometries([core, servoPod]);
        }),
        accentMat
      );
      turret.add(turretCollar);
      accentMeshes.push(turretCollar);

      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(0, 0.22, 0);

      const shoulderPin = new THREE.Mesh(
        this.getCachedMachineGeo('ins_pin', () => {
          const axle = new THREE.CylinderGeometry(0.17, 0.17, 0.48, 10);
          axle.rotateZ(Math.PI * 0.5);
          return axle;
        }),
        this.matSteelDark
      );
      shoulderPivot.add(shoulderPin);

      // Merged twin upper truss booms + cross-braces (1 shared geo!)
      const upperBoom = new THREE.Mesh(
        this.getCachedMachineGeo('ins_upper', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.13, 0.13]) {
            const rail = new THREE.BoxGeometry(0.1, INSERTER_UPPER_ARM_LEN, 0.22);
            rail.translate(sx, INSERTER_UPPER_ARM_LEN * 0.5, 0);
            parts.push(rail);
          }
          for (const cy of [0.48, 1.12]) {
            const brace = new THREE.BoxGeometry(0.28, 0.1, 0.16);
            brace.translate(0, cy, 0);
            parts.push(brace);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      upperBoom.castShadow = true;
      shoulderPivot.add(upperBoom);
      accentMeshes.push(upperBoom);

      const upperStrut = new THREE.Mesh(
        this.getCachedMachineGeo('ins_strut', () => {
          const cyl = new THREE.CylinderGeometry(0.065, 0.065, 1.18, 8);
          cyl.translate(0, 0.72, 0.12);
          const sleeve = new THREE.CylinderGeometry(0.095, 0.095, 0.52, 8);
          sleeve.translate(0, 0.44, 0.12);
          return mergeSimpleIndexedGeometries([cyl, sleeve]);
        }),
        this.matSteelLight
      );
      shoulderPivot.add(upperStrut);

      const elbowPivot = new THREE.Group();
      elbowPivot.position.set(0, INSERTER_UPPER_ARM_LEN, 0);

      const elbowDrum = new THREE.Mesh(
        this.getCachedMachineGeo('ins_drum', () => {
          const drum = new THREE.CylinderGeometry(0.2, 0.2, 0.38, 12);
          drum.rotateZ(Math.PI * 0.5);
          return drum;
        }),
        this.matSteelDark
      );
      elbowPivot.add(elbowDrum);

      const elbowCap = new THREE.Mesh(
        this.getCachedMachineGeo('ins_cap', () => {
          const cap = new THREE.CylinderGeometry(0.12, 0.12, 0.44, 10);
          cap.rotateZ(Math.PI * 0.5);
          return cap;
        }),
        this.matBrass
      );
      elbowPivot.add(elbowCap);

      const forearm = new THREE.Mesh(
        this.getCachedMachineGeo('ins_forearm', () => {
          const boom = new THREE.BoxGeometry(0.16, 0.15, INSERTER_FOREARM_LEN);
          boom.translate(0, 0, -INSERTER_FOREARM_LEN * 0.5);
          const rod = new THREE.CylinderGeometry(0.045, 0.045, INSERTER_FOREARM_LEN * 0.76, 8);
          rod.rotateX(Math.PI * 0.5);
          rod.translate(0, -0.09, -INSERTER_FOREARM_LEN * 0.48);
          return mergeSimpleIndexedGeometries([boom, rod]);
        }),
        this.matSteelLight
      );
      forearm.castShadow = true;
      elbowPivot.add(forearm);

      const forearmRib = new THREE.Mesh(
        this.getCachedMachineGeo('ins_rib', () => {
          const rib = createChamferedBoxGeometry(0.22, 0.09, 1.24, 0.04);
          rib.translate(0, 0.08, -0.78);
          return rib;
        }),
        accentMat
      );
      elbowPivot.add(forearmRib);
      accentMeshes.push(forearmRib);

      const wristPivot = new THREE.Group();
      wristPivot.position.set(0, 0, -INSERTER_FOREARM_LEN);

      const wristHub = new THREE.Mesh(
        this.getCachedMachineGeo('ins_wrist', () => {
          const hub = createChamferedBoxGeometry(0.36, 0.15, 0.24, 0.04);
          const collar = new THREE.CylinderGeometry(0.1, 0.1, 0.18, 8);
          collar.rotateX(Math.PI * 0.5);
          collar.translate(0, 0, 0.12);
          return mergeSimpleIndexedGeometries([hub, collar]);
        }),
        this.matSteelDark
      );
      wristPivot.add(wristHub);

      // Curved pneumatic pincer claws (shared 1 geo mirrored via scale.x = -1, animated on hold!)
      const jawGeo = this.getCachedMachineGeo('ins_jaw', () => {
        const upperFinger = new THREE.BoxGeometry(0.065, 0.16, 0.14);
        upperFinger.rotateZ(-0.22);
        upperFinger.translate(-0.02, -0.08, 0);
        const lowerTip = new THREE.BoxGeometry(0.055, 0.15, 0.12);
        lowerTip.rotateZ(0.32);
        lowerTip.translate(0.01, -0.21, 0);
        return mergeSimpleIndexedGeometries([upperFinger, lowerTip]);
      });
      const jawL = new THREE.Mesh(jawGeo, this.matBrass);
      jawL.position.set(-0.15, -0.05, 0);
      wristPivot.add(jawL);

      const jawR = new THREE.Mesh(jawGeo, this.matBrass);
      jawR.scale.x = -1;
      jawR.position.set(0.15, -0.05, 0);
      wristPivot.add(jawR);

      // Single shared-geometry held item mesh swapping geometry + cached multi-tone material (16x fewer scene nodes!)
      const defaultHeldMat = this.getCachedHeldItemMat(0xffffff);
      const heldMount = new THREE.Group();
      heldMount.position.set(0, -0.28, 0);
      const heldItemMesh = new THREE.Mesh(this.itemGeosByShape.ore, defaultHeldMat);
      heldItemMesh.visible = false;
      heldMount.add(heldItemMesh);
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
      g.userData.heldItemMesh = heldItemMesh;
      g.userData.lastHeldColorHex = 0xffffff;
    } else if (type === 'furnace') {
      // Domed stoneware brick kiln + merged ironwork bands & twin flanged chimneys + copper coil
      // Strictly 6 pooled geometries (plinth + kiln + ironwork + copper + hearth + port <= 6!)
      const kiln = new THREE.Mesh(
        this.getCachedMachineGeo('furn_kiln', () => {
          const pts = [
            new THREE.Vector2(0.01, 0.22),
            new THREE.Vector2(1.02, 0.22),
            new THREE.Vector2(0.98, 0.72),
            new THREE.Vector2(0.9, 1.24),
            new THREE.Vector2(0.76, 1.56),
            new THREE.Vector2(0.46, 1.78),
            new THREE.Vector2(0.01, 1.82),
          ];
          return new THREE.LatheGeometry(pts, 12);
        }),
        this.matBrick
      );
      kiln.castShadow = true;
      kiln.receiveShadow = true;
      g.add(kiln);

      const ironwork = new THREE.Mesh(
        this.getCachedMachineGeo('furn_ironwork', () => {
          const parts: THREE.BufferGeometry[] = [];
          // 2 heavy forged-iron kiln tension hoops
          for (const [hy, hr] of [
            [0.54, 1.0],
            [1.18, 0.92],
          ]) {
            const band = new THREE.TorusGeometry(hr, 0.045, 6, 16);
            band.rotateX(Math.PI * 0.5);
            band.translate(0, hy, 0);
            parts.push(band);
          }
          // Twin tall flanged smokestacks
          for (const sx of [-0.46, 0.46]) {
            const stack = new THREE.CylinderGeometry(0.17, 0.22, 1.08, 10);
            stack.translate(sx, 1.92, 0.32);
            parts.push(stack);
            const lip = new THREE.CylinderGeometry(0.24, 0.2, 0.12, 10);
            lip.translate(sx, 2.46, 0.32);
            parts.push(lip);
          }
          // Arched cast-iron firebox surround
          const archFrame = new THREE.TorusGeometry(0.42, 0.075, 6, 12, Math.PI);
          archFrame.translate(0, 0.74, -0.94);
          parts.push(archFrame);
          for (const px of [-0.42, 0.42]) {
            const post = new THREE.BoxGeometry(0.14, 0.46, 0.16);
            post.translate(px, 0.52, -0.94);
            parts.push(post);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelDark
      );
      ironwork.castShadow = true;
      g.add(ironwork);

      const hearth = new THREE.Mesh(
        this.getCachedMachineGeo('furn_hearth', () => {
          const box = new THREE.BoxGeometry(0.74, 0.52, 0.18);
          const dome = new THREE.CylinderGeometry(0.37, 0.37, 0.18, 10, 1, false, 0, Math.PI);
          dome.rotateZ(Math.PI * 0.5);
          dome.rotateY(Math.PI * 0.5);
          dome.translate(0, 0.26, 0);
          return mergeSimpleIndexedGeometries([box, dome]);
        }),
        this.matFurnaceHearthIdle
      );
      hearth.position.set(0, 0.54, -0.92);
      g.add(hearth);
      g.userData.hearthMesh = hearth;

      const copperCrown = new THREE.Mesh(
        this.getCachedMachineGeo('furn_ring', () => {
          const ring = new THREE.TorusGeometry(0.74, 0.08, 8, 16);
          ring.rotateX(Math.PI * 0.5);
          ring.translate(0, 1.56, 0);
          const cap = new THREE.CylinderGeometry(0.28, 0.36, 0.22, 10);
          cap.translate(0, 1.88, -0.06);
          return mergeSimpleIndexedGeometries([ring, cap]);
        }),
        this.matCopper
      );
      g.add(copperCrown);

      const furnaceOutPort = new THREE.Mesh(
        this.getCachedMachineGeo('furn_port', () => {
          const apron = createChamferedBoxGeometry(0.72, 0.22, 0.42, 0.06);
          apron.translate(0, 0.28, -1.0);
          return apron;
        }),
        this.matHazardYellow
      );
      g.add(furnaceOutPort);
    } else if (type === 'assembler') {
      // Chamfered heavy industrial chassis + gantry + real toothed meshing spur gears + stamping press
      const hull = new THREE.Mesh(
        this.getCachedMachineGeo('asm_hull', () => {
          const parts: THREE.BufferGeometry[] = [];
          const body = createChamferedBoxGeometry(1.9, 0.96, 1.9, 0.22);
          body.translate(0, 0.72, 0);
          parts.push(body);
          // Side radiator louvre pods
          for (const sx of [-0.94, 0.94]) {
            const pod = createChamferedBoxGeometry(0.22, 0.62, 1.12, 0.06);
            pod.translate(sx, 0.74, 0);
            parts.push(pod);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      hull.castShadow = true;
      hull.receiveShadow = true;
      g.add(hull);
      accentMeshes.push(hull);

      const gantry = new THREE.Mesh(
        this.getCachedMachineGeo('asm_gantry', () => {
          const parts: THREE.BufferGeometry[] = [];
          // 4 heavy corner stanchions
          for (const cx of [-0.78, 0.78]) {
            for (const cz of [-0.78, 0.78]) {
              const post = new THREE.BoxGeometry(0.24, 1.24, 0.24);
              post.translate(cx, 0.84, cz);
              parts.push(post);
            }
          }
          // Overhead gantry cross-beam for stamping press
          const beam = new THREE.BoxGeometry(1.74, 0.18, 0.28);
          beam.translate(0, 1.88, -0.34);
          parts.push(beam);
          for (const sx of [-0.76, 0.76]) {
            const riser = new THREE.BoxGeometry(0.16, 0.56, 0.22);
            riser.translate(sx, 1.62, -0.34);
            parts.push(riser);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelDark
      );
      gantry.castShadow = true;
      g.add(gantry);

      const hood = new THREE.Mesh(
        this.getCachedMachineGeo('asm_hood', () => {
          const deck = createChamferedBoxGeometry(1.5, 0.26, 1.5, 0.16);
          deck.translate(0, 1.34, 0);
          const pressHousing = new THREE.CylinderGeometry(0.2, 0.24, 0.36, 10);
          pressHousing.translate(0, 1.98, -0.34);
          return mergeSimpleIndexedGeometries([deck, pressHousing]);
        }),
        this.matSteelLight
      );
      hood.castShadow = true;
      g.add(hood);

      // True toothed meshing spur gears (10-tooth brass + 8-tooth steel, center distance = 0.76)
      const gearA = new THREE.Mesh(
        this.getCachedMachineGeo('asm_gearA', () => createSpurGearGeometry(10, 0.44, 0.34, 0.1, 0.14)),
        this.matBrass
      );
      gearA.position.set(-0.36, 1.56, 0.26);
      gearA.castShadow = true;
      g.add(gearA);

      const gearB = new THREE.Mesh(
        this.getCachedMachineGeo('asm_gearB', () => createSpurGearGeometry(8, 0.35, 0.26, 0.08, 0.14)),
        this.matSteelLight
      );
      gearB.position.set(0.38, 1.56, 0.26);
      gearB.castShadow = true;
      g.add(gearB);

      // Reciprocating stamping press piston head
      const pressHead = new THREE.Mesh(
        this.getCachedMachineGeo('asm_press', () => {
          const shaft = new THREE.CylinderGeometry(0.09, 0.09, 0.48, 8);
          shaft.translate(0, 0.18, 0);
          const ram = createChamferedBoxGeometry(0.44, 0.14, 0.36, 0.05);
          ram.translate(0, -0.06, 0);
          return mergeSimpleIndexedGeometries([shaft, ram]);
        }),
        this.matCopper
      );
      pressHead.position.set(0, 1.62, -0.34);
      g.add(pressHead);

      const portOut = new THREE.Mesh(
        this.getCachedMachineGeo('asm_port', () => {
          const apron = createChamferedBoxGeometry(0.76, 0.32, 0.34, 0.06);
          apron.translate(0, 0.44, -0.98);
          return apron;
        }),
        this.matHazardYellow
      );
      g.add(portOut);

      const lamp = new THREE.Mesh(
        this.getCachedMachineGeo('machine_status_lamp', () => new THREE.SphereGeometry(0.11, 8, 6)),
        this.matStatusLampOn
      );
      lamp.position.set(0.68, 1.58, -0.64);
      g.add(lamp);

      g.userData.gearA = gearA;
      g.userData.gearB = gearB;
      g.userData.pressHead = pressHead;
      g.userData.statusLamp = lamp;
    } else if (type === 'boiler' || type === 'generator') {
      // Domed horizontal Lathe boiler + iron saddles & spark-arrestor stack + TubeGeometry copper manifold + spoked brass flywheel
      const boiler = new THREE.Mesh(
        this.getCachedMachineGeo('gen_boiler', () => {
          const boilerPts = [
            new THREE.Vector2(0.01, -0.88),
            new THREE.Vector2(0.46, -0.82),
            new THREE.Vector2(0.66, -0.64),
            new THREE.Vector2(0.68, 0.64),
            new THREE.Vector2(0.46, 0.82),
            new THREE.Vector2(0.01, 0.88),
          ];
          const tank = new THREE.LatheGeometry(boilerPts, 14);
          tank.rotateX(Math.PI * 0.5);
          tank.translate(0.06, 1.0, 0);
          const steamDome = new THREE.CylinderGeometry(0.32, 0.38, 0.34, 10);
          steamDome.translate(0.06, 1.72, -0.14);
          return mergeSimpleIndexedGeometries([tank, steamDome]);
        }),
        accentMat
      );
      boiler.castShadow = true;
      boiler.receiveShadow = true;
      g.add(boiler);
      accentMeshes.push(boiler);

      const cradleAndStack = new THREE.Mesh(
        this.getCachedMachineGeo('gen_stack', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Twin mounting saddles + riveted boiler bands + end-cap bolted rings
          for (const sz of [-0.46, 0.46]) {
            const saddle = new THREE.BoxGeometry(1.16, 0.44, 0.22);
            saddle.translate(0.06, 0.44, sz);
            parts.push(saddle);
            const band = new THREE.TorusGeometry(0.69, 0.045, 6, 16);
            band.translate(0.06, 1.0, sz);
            parts.push(band);
          }
          const topSpine = new THREE.BoxGeometry(0.18, 0.12, 1.28);
          topSpine.translate(0.06, 1.66, 0.06);
          parts.push(topSpine);
          const rearHatch = new THREE.CylinderGeometry(0.34, 0.38, 0.14, 10);
          rearHatch.rotateX(Math.PI * 0.5);
          rearHatch.translate(0.06, 1.0, 0.86);
          parts.push(rearHatch);
          // Tall flanged exhaust smokestack + spark arrestor crown
          const stack = new THREE.CylinderGeometry(0.22, 0.28, 1.48, 10);
          stack.translate(0.48, 1.92, 0.46);
          parts.push(stack);
          const cap = new THREE.CylinderGeometry(0.32, 0.24, 0.16, 10);
          cap.translate(0.48, 2.68, 0.46);
          parts.push(cap);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelDark
      );
      cradleAndStack.castShadow = true;
      g.add(cradleAndStack);

      const firebox = new THREE.Mesh(
        this.getCachedMachineGeo('gen_firebox', () => new THREE.BoxGeometry(0.68, 0.44, 0.22)),
        this.matGeneratorFireboxIdle
      );
      firebox.position.set(0.06, 0.64, -0.84);
      g.add(firebox);
      g.userData.fireboxMesh = firebox;

      // Curved TubeGeometry copper steam manifold running from steam dome to turbine flywheel side + pressure gauge
      const pipe = new THREE.Mesh(
        this.getCachedMachineGeo('gen_pipe', () => {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.06, 1.82, -0.14),
            new THREE.Vector3(-0.36, 1.86, -0.14),
            new THREE.Vector3(-0.68, 1.56, -0.06),
            new THREE.Vector3(-0.74, 1.06, 0.14),
          ]);
          const tube = new THREE.TubeGeometry(curve, 14, 0.095, 8, false);
          const flange = new THREE.CylinderGeometry(0.15, 0.15, 0.12, 8);
          flange.rotateZ(Math.PI * 0.5);
          flange.translate(-0.74, 1.02, 0.14);
          const gaugeCap = new THREE.CylinderGeometry(0.22, 0.26, 0.14, 10);
          gaugeCap.translate(0.06, 1.94, -0.14);
          return mergeSimpleIndexedGeometries([tube, flange, gaugeCap]);
        }),
        this.matCopper
      );
      pipe.castShadow = true;
      g.add(pipe);

      // Spoked brass flywheel (rim + 4 radial spokes + hub merged into 1 geo!)
      const flywheel = new THREE.Mesh(
        this.getCachedMachineGeo('gen_flywheel', () => {
          const parts: THREE.BufferGeometry[] = [];
          const rim = new THREE.TorusGeometry(0.58, 0.095, 8, 18);
          rim.rotateY(Math.PI * 0.5);
          parts.push(rim);
          for (let i = 0; i < 4; i++) {
            const spoke = new THREE.BoxGeometry(0.08, 1.08, 0.1);
            spoke.rotateX((i * Math.PI) / 4);
            parts.push(spoke);
          }
          const hub = new THREE.CylinderGeometry(0.18, 0.18, 0.22, 10);
          hub.rotateZ(Math.PI * 0.5);
          parts.push(hub);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matBrass
      );
      flywheel.position.set(-0.88, 1.0, 0.14);
      flywheel.castShadow = true;
      g.add(flywheel);
      g.userData.flywheel = flywheel;

      const hopperLip = new THREE.Mesh(
        this.getCachedMachineGeo('gen_lip', () => {
          const lip = createChamferedBoxGeometry(0.76, 0.18, 0.3, 0.05);
          lip.translate(0.06, 0.34, -0.94);
          return lip;
        }),
        this.matHazardYellow
      );
      g.add(hopperLip);
    } else if (type === 'lab') {
      // Hexagonal research console + perimeter accent pylons + geodesic brass dome ribs + dual counter-rotating gyro rings
      const consoleBase = new THREE.Mesh(
        this.getCachedMachineGeo('lab_base', () => {
          const parts: THREE.BufferGeometry[] = [];
          const lowerHex = new THREE.CylinderGeometry(0.98, 1.08, 0.34, 6);
          lowerHex.translate(0, 0.4, 0);
          parts.push(lowerHex);
          const upperCollar = new THREE.CylinderGeometry(0.9, 0.96, 0.18, 12);
          upperCollar.translate(0, 0.64, 0);
          parts.push(upperCollar);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelLight
      );
      consoleBase.castShadow = true;
      consoleBase.receiveShadow = true;
      g.add(consoleBase);

      const labPylons = new THREE.Mesh(
        this.getCachedMachineGeo('lab_pylons', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 3; i++) {
            const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
            const tower = new THREE.CylinderGeometry(0.14, 0.22, 0.54, 6);
            tower.translate(Math.cos(ang) * 0.94, 0.64, Math.sin(ang) * 0.94);
            parts.push(tower);
            const emitter = new THREE.CylinderGeometry(0.07, 0.14, 0.2, 6);
            emitter.translate(Math.cos(ang) * 0.94, 1.0, Math.sin(ang) * 0.94);
            parts.push(emitter);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      labPylons.castShadow = true;
      g.add(labPylons);
      accentMeshes.push(labPylons);

      // Geodesic brass meridian dome cage
      const domeRibs = new THREE.Mesh(
        this.getCachedMachineGeo('lab_ribs', () => {
          const parts: THREE.BufferGeometry[] = [];
          const eqRing = new THREE.TorusGeometry(0.91, 0.042, 6, 20);
          eqRing.rotateX(Math.PI * 0.5);
          eqRing.translate(0, 0.72, 0);
          parts.push(eqRing);
          for (let i = 0; i < 3; i++) {
            const arc = new THREE.TorusGeometry(0.91, 0.032, 6, 16, Math.PI);
            arc.rotateY((i * Math.PI) / 3);
            arc.translate(0, 0.72, 0);
            parts.push(arc);
          }
          const finial = new THREE.CylinderGeometry(0.08, 0.14, 0.18, 8);
          finial.translate(0, 1.66, 0);
          parts.push(finial);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matBrass
      );
      g.add(domeRibs);

      const core = new THREE.Mesh(
        this.getCachedMachineGeo('lab_core', () => new THREE.OctahedronGeometry(0.36, 0)),
        this.matLabCoreIdle
      );
      core.position.y = 1.18;
      g.add(core);
      g.userData.labCoreMesh = core;

      const labRingA = new THREE.Mesh(
        this.getCachedMachineGeo('lab_ringA', () => new THREE.TorusGeometry(0.56, 0.036, 6, 20)),
        this.matBrass
      );
      labRingA.position.y = 1.18;
      g.add(labRingA);

      const labRingB = new THREE.Mesh(
        this.getCachedMachineGeo('lab_ringB', () => new THREE.TorusGeometry(0.68, 0.03, 6, 20)),
        this.matCopper
      );
      labRingB.position.y = 1.18;
      g.add(labRingB);

      const dome = new THREE.Mesh(
        this.getCachedMachineGeo(
          'lab_dome',
          () => new THREE.SphereGeometry(0.88, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54)
        ),
        this.matLabGlass
      );
      dome.position.y = 0.7;
      dome.renderOrder = 3;
      g.add(dome);

      g.userData.spinPart = core;
      g.userData.labRingA = labRingA;
      g.userData.labRingB = labRingB;
    } else if (type === 'splitter') {
      // Sculpted 2x1 Factorio-style mechanical splitter: full-length open intake/exit conveyor belts,
      // raised sorting hood with clear tunnel mouths so items visibly roll inside, hazard lintels, and twin brass capstans
      const halfSpan = CAPYTORIO_TILE_SIZE * 0.5;
      const beltWidth = CAPYTORIO_TILE_SIZE * 0.88;
      const seamlessLen = CAPYTORIO_TILE_SIZE + 0.02;

      const decks = new THREE.Mesh(
        this.getCachedMachineGeo('split_lane_chassis_2x1', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            // Flush steel belt chassis matching transport belts (top y = 0.125)
            const lane = new THREE.BoxGeometry(beltWidth, 0.125, seamlessLen);
            lane.translate(sx, 0.0625, 0);
            parts.push(lane);
          }
          // Low outer conveyor side rails running full tile length
          const outerRailX = halfSpan + beltWidth * 0.5 - 0.055;
          for (const rx of [-outerRailX, outerRailX]) {
            const rail = new THREE.BoxGeometry(0.11, 0.055, seamlessLen);
            rail.translate(rx, 0.145, 0);
            parts.push(rail);
          }
          // Outer side housing walls ONLY along central sorting bridge (leaving intake/exit belts visibly open)
          for (const wx of [-CAPYTORIO_TILE_SIZE + 0.18, CAPYTORIO_TILE_SIZE - 0.18]) {
            const wall = new THREE.BoxGeometry(0.16, 0.78, 1.24);
            wall.translate(wx, 0.45, 0);
            parts.push(wall);
          }
          // Recessed dark gear wells atop sorting bridge
          for (const sx of [-halfSpan, halfSpan]) {
            const well = new THREE.CylinderGeometry(0.46, 0.48, 0.08, 12);
            well.translate(sx, 0.96, -0.06);
            parts.push(well);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelDark
      );
      decks.receiveShadow = true;
      g.add(decks);

      // Twin animated scrolling conveyor belt decks flush with adjacent belts (y = 0.138)
      const splitBeltDeckGeo = this.getCachedMachineGeo('split_anim_decks_2x1', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-halfSpan, halfSpan]) {
          const strip = createConveyorDeckStripGeometry(
            beltWidth - 0.18,
            seamlessLen * 0.5,
            0.138,
            -seamlessLen * 0.5,
            0.138,
            0
          );
          strip.translate(sx, 0, 0);
          parts.push(strip);
        }
        return mergeSimpleIndexedGeometries(parts);
      });
      const splitBeltDeckMesh = new THREE.Mesh(
        splitBeltDeckGeo,
        this.beltDeckMats[0] ?? this.matSteelDark
      );
      splitBeltDeckMesh.receiveShadow = true;
      g.add(splitBeltDeckMesh);
      g.userData.beltDeckMeshes = [splitBeltDeckMesh];

      // Dark interior sorting-throat shadow inside the central sorting hood (clear mouth opening y = 0.14..0.48)
      const throatVoid = new THREE.Mesh(
        this.getCachedMachineGeo('split_throat_void_2x1', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            const inner = new THREE.BoxGeometry(1.94, 0.34, 0.24);
            inner.translate(sx, 0.31, 0);
            parts.push(inner);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matDarkVoid
      );
      g.add(throatVoid);

      // Raised sorting bridge hood (bottom clearance y = 0.48 so items glide cleanly under the entrance lip)
      const bridge = new THREE.Mesh(
        this.getCachedMachineGeo('split_bridge_2x1', () => {
          const hull = createChamferedBoxGeometry(CAPYTORIO_TILE_SIZE * 2 - 0.24, 0.48, 1.16, 0.12);
          hull.translate(0, 0.72, 0);
          return hull;
        }),
        accentMat
      );
      bridge.castShadow = true;
      bridge.receiveShadow = true;
      g.add(bridge);
      accentMeshes.push(bridge);

      const centerDivider = new THREE.Mesh(
        this.getCachedMachineGeo('split_divider', () => {
          const wall = createChamferedBoxGeometry(0.32, 0.86, 1.32, 0.06);
          wall.translate(0, 0.55, 0);
          const bar = new THREE.CylinderGeometry(0.08, 0.08, CAPYTORIO_TILE_SIZE * 1.6, 8);
          bar.rotateZ(Math.PI * 0.5);
          bar.translate(0, 0.99, 0.2);
          return mergeSimpleIndexedGeometries([wall, bar]);
        }),
        this.matSteelLight
      );
      centerDivider.castShadow = true;
      g.add(centerDivider);

      const hazardLintels = new THREE.Mesh(
        this.getCachedMachineGeo('split_hazard', () => {
          const front = new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 2 - 0.34, 0.15, 0.12);
          front.translate(0, 0.88, -0.58);
          const back = new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 2 - 0.34, 0.15, 0.12);
          back.translate(0, 0.88, 0.58);
          return mergeSimpleIndexedGeometries([front, back]);
        }),
        this.matHazardYellow
      );
      g.add(hazardLintels);

      // Twin animated brass sorting gears/capstans on top of each lane
      const rotorGeo = this.getCachedMachineGeo('split_rotor', () =>
        createSpurGearGeometry(6, 0.4, 0.28, 0.09, 0.12)
      );
      const rotorL = new THREE.Mesh(rotorGeo, this.matBrass);
      rotorL.position.set(-halfSpan, 1.03, -0.06);
      g.add(rotorL);

      const rotorR = new THREE.Mesh(rotorGeo, this.matBrass);
      rotorR.position.set(halfSpan, 1.03, -0.06);
      g.add(rotorR);

      // Twin crisp bright-yellow directional flow arrows atop the splitter bridge pointing -Z (output side)
      const splitArrowBacking = new THREE.Mesh(
        this.getCachedMachineGeo('split_dir_arrow_backing', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            const plate = new THREE.BoxGeometry(0.76, 0.04, 0.86);
            plate.translate(sx, 0.98, -0.02);
            parts.push(plate);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelDark
      );
      g.add(splitArrowBacking);

      const splitDirArrows = new THREE.Mesh(
        this.getCachedMachineGeo('split_dir_arrows', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            const head = new THREE.ConeGeometry(0.32, 0.44, 3);
            head.scale(1.0, 1.0, 0.24);
            head.rotateX(-Math.PI * 0.5);
            head.translate(sx, 1.04, -0.18);
            const shaft = new THREE.BoxGeometry(0.20, 0.06, 0.34);
            shaft.translate(sx, 1.04, 0.16);
            parts.push(head, shaft);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matTunnelArrowYellow
      );
      g.add(splitDirArrows);

      g.userData.splitRotorL = rotorL;
      g.userData.splitRotorR = rotorR;
    } else if (type === 'tunnel') {
      // Factorio-authentic Underground Belt with distinct Entrance ('input') & Exit ('output') silhouettes:
      // - Compact sloped armored hood covering ONLY the underground ~40% of the tile (z ∈ [-1.22, -0.22] / [+0.22, +1.22])
      // - Exposed open belt half + wide-open subterranean shaft (~60% of tile) with flush low framing for side-loading
      // - Deep 0.96m depth-punched subterranean pit with ribbed concrete walls & sloped animated ramp so items visibly descend & emerge
      const beltWidth = CAPYTORIO_TILE_SIZE * 0.88; // 2.20m
      const deckWidth = beltWidth - 0.18; // 2.02m
      const halfTile = CAPYTORIO_TILE_SIZE * 0.5; // 1.25m
      const hoodRoofSlopeRad = Math.atan2(0.84 - 0.28, 1.0); // ~0.510 rad
      const tunnelDeckMeshes: THREE.Mesh[] = [];

      const buildTunnelRoleGroup = (isOutput: boolean): THREE.Group => {
        const sub = new THREE.Group();
        const roleTag = isOutput ? 'out' : 'in';
        const zMouth = isOutput ? 0.22 : -0.22;
        const zBack = isOutput ? 1.22 : -1.22;
        const zHoodMid = (zMouth + zBack) * 0.5;
        const roofPitch = isOutput ? hoodRoofSlopeRad : -hoodRoofSlopeRad;
        const pitMinZ = isOutput ? -0.65 : -1.18;
        const pitMaxZ = isOutput ? 1.18 : 0.65;
        const pitCenterZ = (pitMinZ + pitMaxZ) * 0.5;
        const pitLenZ = pitMaxZ - pitMinZ;
        const rampBottomY = 0.138 - UNDERGROUND_RAMP_DROP_M; // -0.822m

        // 1. Depth-punch portal quad (renderOrder -4, resets terrain depth inside pit opening without stencil)
        const pitPunch = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_pit_punch_${roleTag}`, () => {
            const q = new THREE.PlaneGeometry(2.04, pitLenZ);
            q.rotateX(-Math.PI * 0.5);
            q.translate(0, 0.04, pitCenterZ);
            return q;
          }),
          this.matTunnelPitPunch
        );
        pitPunch.renderOrder = -4;
        pitPunch.castShadow = false;
        pitPunch.receiveShadow = false;
        pitPunch.userData.isGhostHidden = true;
        sub.add(pitPunch);

        // 2. Recessed subterranean pit walls + depth-cue horizontal shoring ribs (renderOrder -3)
        const pitWalls = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_pit_walls_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            for (const wx of [-1.05, 1.05]) {
              const w = new THREE.BoxGeometry(0.08, 1.16, pitLenZ);
              w.translate(wx, -0.48, pitCenterZ);
              parts.push(w);
              // Horizontal concrete/steel depth shoring ribs inside the shaft so downward depth reads clearly
              for (const ribY of [-0.24, -0.58]) {
                const rib = new THREE.BoxGeometry(0.12, 0.055, pitLenZ - 0.06);
                rib.translate(wx > 0 ? 1.0 : -1.0, ribY, pitCenterZ);
                parts.push(rib);
              }
            }
            const hingeZ = isOutput ? -0.65 : 0.65;
            const hingeWall = new THREE.BoxGeometry(2.14, 1.16, 0.08);
            hingeWall.translate(0, -0.48, hingeZ);
            parts.push(hingeWall);
            return mergeSimpleIndexedGeometries(parts);
          }),
          this.matTunnelPitWall
        );
        pitWalls.renderOrder = -3;
        pitWalls.receiveShadow = true;
        pitWalls.userData.isGhostHidden = true;
        sub.add(pitWalls);

        // 3. Deep pitch-black subterranean floor & far tunnel throat cavern (renderOrder -3)
        const pitVoid = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_pit_void_${roleTag}`, () => {
            const floor = new THREE.BoxGeometry(2.14, 0.08, pitLenZ + 0.04);
            floor.translate(0, -1.04, pitCenterZ);
            const throatZ = isOutput ? 1.15 : -1.15;
            const backThroat = new THREE.BoxGeometry(2.04, 1.38, 0.08);
            backThroat.translate(0, -0.34, throatZ);
            return mergeSimpleIndexedGeometries([floor, backThroat]);
          }),
          this.matDarkVoid
        );
        pitVoid.renderOrder = -3;
        pitVoid.userData.isGhostHidden = true;
        sub.add(pitVoid);

        // 4. Steep sloped underground ramp + animated scrolling belt deck descending/ascending into pit (renderOrder -3)
        const flatLen = halfTile + 0.01 - 0.65; // 0.61m
        const rampLen = Math.hypot(1.6, UNDERGROUND_RAMP_DROP_M);
        const rampDeck = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_ramp_deck_${roleTag}`, () =>
            isOutput
              ? createConveyorDeckStripGeometry(deckWidth, 0.95, rampBottomY, -0.65, 0.138, 0)
              : createConveyorDeckStripGeometry(
                  deckWidth,
                  0.65,
                  0.138,
                  -0.95,
                  rampBottomY,
                  flatLen / CAPYTORIO_TILE_SIZE
                )
          ),
          this.beltDeckMats[0] ?? this.matSteelDark
        );
        rampDeck.renderOrder = -3;
        rampDeck.receiveShadow = true;
        sub.add(rampDeck);
        tunnelDeckMeshes.push(rampDeck);

        const rampChassis = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_ramp_chassis_${roleTag}`, () => {
            const slab = new THREE.BoxGeometry(beltWidth - 0.16, 0.1, rampLen);
            slab.rotateX(isOutput ? UNDERGROUND_RAMP_SLOPE_RAD : -UNDERGROUND_RAMP_SLOPE_RAD);
            slab.translate(0, (0.138 + rampBottomY) * 0.5 - 0.065, isOutput ? 0.15 : -0.15);
            return slab;
          }),
          this.matSteelDark
        );
        rampChassis.renderOrder = -3;
        rampChassis.receiveShadow = true;
        sub.add(rampChassis);

        // 5. Open surface belt half + flush low pit-rim trim (zero tall walls on open 60% so side-loading & pit view stay unobstructed)
        const flatBeltChassis = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_open_chassis_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            const flatCenterZ = isOutput ? -0.955 : 0.955;
            const deckBase = new THREE.BoxGeometry(beltWidth, 0.125, flatLen);
            deckBase.translate(0, 0.0625, flatCenterZ);
            parts.push(deckBase);
            // Very low flush pit-rim steel trim along the open pit sides (0.04m high so it never blocks looking down into the shaft!)
            const curbCenterZ = isOutput ? -0.215 : 0.215;
            for (const cx of [-1.06, 1.06]) {
              const curb = new THREE.BoxGeometry(0.1, 0.045, 0.87);
              curb.translate(cx, 0.0225, curbCenterZ);
              parts.push(curb);
            }
            return mergeSimpleIndexedGeometries(parts);
          }),
          this.matSteelDark
        );
        flatBeltChassis.receiveShadow = true;
        sub.add(flatBeltChassis);

        const flatBeltDeck = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_flat_deck_${roleTag}`, () =>
            isOutput
              ? createConveyorDeckStripGeometry(
                  deckWidth,
                  -0.65,
                  0.138,
                  -(halfTile + 0.01),
                  0.138,
                  rampLen / CAPYTORIO_TILE_SIZE
                )
              : createConveyorDeckStripGeometry(deckWidth, halfTile + 0.01, 0.138, 0.65, 0.138, 0)
          ),
          this.beltDeckMats[0] ?? this.matSteelDark
        );
        flatBeltDeck.receiveShadow = true;
        sub.add(flatBeltDeck);
        tunnelDeckMeshes.push(flatBeltDeck);

        // 6. Compact Factorio-shaped sloped armored hood covering ONLY the underground 40% of the tile
        const hoodShell = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_hood_shell_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            // Trapezoidal side cheek armor plates ONLY along hood half (open belt half has zero tall walls!)
            parts.push(createSlopedCheekWallGeometry(-1.04, 0.16, zMouth, 0.84, zBack, 0.28));
            parts.push(createSlopedCheekWallGeometry(1.04, 0.16, zMouth, 0.84, zBack, 0.28));
            // Sloped armored canopy roof (hollow underneath so you look right under the lip into the deep pit)
            const roofLen = Math.hypot(1.0, 0.56) + 0.06;
            const roof = new THREE.BoxGeometry(2.26, 0.1, roofLen);
            roof.rotateX(roofPitch);
            roof.translate(0, 0.57, zHoodMid);
            parts.push(roof);
            // Closed rear underground anchor bulkhead
            const backWall = new THREE.BoxGeometry(2.22, 0.32, 0.14);
            backWall.translate(0, 0.16, isOutput ? 1.18 : -1.18);
            parts.push(backWall);
            return mergeSimpleIndexedGeometries(parts);
          }),
          accentMat
        );
        hoodShell.castShadow = true;
        hoodShell.receiveShadow = true;
        sub.add(hoodShell);
        accentMeshes.push(hoodShell);

        // Structural dark steel hood ribs + recessed dark directional badge plate
        const hoodTrim = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_hood_trim_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            for (const frac of [0.24, 0.76]) {
              const rz = zMouth + (zBack - zMouth) * frac;
              const ry = 0.84 + (0.28 - 0.84) * frac + 0.035;
              const rib = new THREE.BoxGeometry(2.3, 0.055, 0.1);
              rib.rotateX(roofPitch);
              rib.translate(0, ry, rz);
              parts.push(rib);
            }
            const badge = createChamferedBoxGeometry(0.84, 0.055, 0.72, 0.06);
            badge.rotateX(roofPitch);
            badge.translate(0, 0.635, zHoodMid);
            parts.push(badge);
            return mergeSimpleIndexedGeometries(parts);
          }),
          this.matSteelDark
        );
        hoodTrim.castShadow = true;
        sub.add(hoodTrim);

        // Hazard stripe mouth bumper lintel right across the open tunnel mouth lip
        const mouthLintel = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_hood_lintel_${roleTag}`, () => {
            const lintel = createChamferedBoxGeometry(2.18, 0.12, 0.12, 0.03);
            lintel.translate(0, 0.84, isOutput ? 0.24 : -0.24);
            return lintel;
          }),
          this.matHazardYellow
        );
        sub.add(mouthLintel);

        // Crisp solid bright-yellow directional arrow on top of the sloped hood ALWAYS pointing -Z (flow direction!)
        const dirArrow = new THREE.Mesh(
          this.getCachedMachineGeo(`tun_hood_dir_arrow_${roleTag}`, () => {
            const head = new THREE.ConeGeometry(0.40, 0.56, 3);
            head.scale(1.0, 1.0, 0.24);
            head.rotateX(-Math.PI * 0.5);
            head.translate(0, 0, -0.14);
            const shaft = new THREE.BoxGeometry(0.24, 0.065, 0.34);
            shaft.translate(0, 0, 0.20);
            const merged = mergeSimpleIndexedGeometries([head, shaft]);
            merged.rotateX(roofPitch);
            merged.translate(0, 0.72, zHoodMid);
            return merged;
          }),
          this.matTunnelArrowYellow
        );
        sub.add(dirArrow);

        return sub;
      };

      const inputRoot = buildTunnelRoleGroup(false);
      const outputRoot = buildTunnelRoleGroup(true);
      outputRoot.visible = false;
      g.add(inputRoot);
      g.add(outputRoot);
      g.userData.tunnelInputRoot = inputRoot;
      g.userData.tunnelOutputRoot = outputRoot;
      g.userData.beltDeckMeshes = tunnelDeckMeshes;
    } else if (type === 'chest') {
      // Chamfered reinforced supply chest with corner steel brackets, X-braced lid & locking clasp
      const body = new THREE.Mesh(
        this.getCachedMachineGeo('chest_body', () => {
          const parts: THREE.BufferGeometry[] = [];
          const crate = createChamferedBoxGeometry(1.56, 0.84, 1.56, 0.12);
          crate.translate(0, 0.64, 0);
          parts.push(crate);
          // Stamped reinforcement side ribs
          for (const off of [-0.36, 0.36]) {
            const ribZ = new THREE.BoxGeometry(0.12, 0.72, 1.62);
            ribZ.translate(off, 0.64, 0);
            parts.push(ribZ);
            const ribX = new THREE.BoxGeometry(1.62, 0.72, 0.12);
            ribX.translate(0, 0.64, off);
            parts.push(ribX);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      accentMeshes.push(body);

      const brackets = new THREE.Mesh(
        this.getCachedMachineGeo('chest_brackets', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const cx of [-0.74, 0.74]) {
            for (const cz of [-0.74, 0.74]) {
              const corner = new THREE.BoxGeometry(0.18, 0.88, 0.18);
              corner.translate(cx, 0.65, cz);
              parts.push(corner);
            }
          }
          // Heavy dark-steel lid cross-straps + central lock plate visible from overhead
          const strapX = new THREE.BoxGeometry(1.64, 0.08, 0.22);
          strapX.translate(0, 1.29, 0);
          parts.push(strapX);
          const strapZ = new THREE.BoxGeometry(0.22, 0.08, 1.64);
          strapZ.translate(0, 1.29, 0);
          parts.push(strapZ);
          const centerPlate = createChamferedBoxGeometry(0.46, 0.1, 0.46, 0.06);
          centerPlate.translate(0, 1.31, 0);
          parts.push(centerPlate);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matSteelDark
      );
      g.add(brackets);

      const lid = new THREE.Mesh(
        this.getCachedMachineGeo('chest_lid', () => {
          const parts: THREE.BufferGeometry[] = [];
          const cap = createChamferedBoxGeometry(1.66, 0.22, 1.66, 0.14);
          cap.translate(0, 1.16, 0);
          parts.push(cap);
          // Front locking clasp latch
          const clasp = new THREE.BoxGeometry(0.28, 0.28, 0.14);
          clasp.translate(0, 1.04, -0.84);
          parts.push(clasp);
          // Twin rear hinge knuckles
          for (const hx of [-0.46, 0.46]) {
            const hinge = new THREE.CylinderGeometry(0.07, 0.07, 0.22, 8);
            hinge.rotateZ(Math.PI * 0.5);
            hinge.translate(hx, 1.12, 0.84);
            parts.push(hinge);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.matBrass
      );
      lid.castShadow = true;
      g.add(lid);
    }

    // Guarantee every sub-mesh is immune to partial camera occlusion fading
    g.traverse((node) => {
      node.userData.__occluderRoot = g;
      node.userData.ignoreCameraFade = true;
    });

    return g;
  }

  private createGhostMachineGroup(
    type: CapytorioMachineType,
    variantItemId?: string
  ): THREE.Group {
    const primaryMeshes: THREE.Mesh[] = [];
    const accentMeshes: THREE.Mesh[] = [];
    const deckMeshes: THREE.Mesh[] = [];

    if (type === 'belt') {
      const g = new THREE.Group();
      g.userData.machineType = 'belt';
      g.userData.meshKey = 'belt';

      const straight = new THREE.Group();
      const sChassis = new THREE.Mesh(this.beltChassisGeo, this.ghostValidPrimaryMat);
      const sRailL = new THREE.Mesh(this.beltSideRailGeo, this.ghostValidAccentMat);
      sRailL.position.x = -this.beltHalfSpanX;
      const sRailR = new THREE.Mesh(this.beltSideRailGeo, this.ghostValidAccentMat);
      sRailR.position.x = this.beltHalfSpanX;
      const sDeck = new THREE.Mesh(this.beltDeckGeo, this.ghostBeltDeckValidMat);
      straight.add(sChassis, sRailL, sRailR, sDeck);
      primaryMeshes.push(sChassis);
      accentMeshes.push(sRailL, sRailR);
      deckMeshes.push(sDeck);

      const curveLeft = new THREE.Group();
      const clChassis = new THREE.Mesh(this.curvedChassisLeftGeo, this.ghostValidPrimaryMat);
      const clRail = new THREE.Mesh(this.curvedRailLeftGeo, this.ghostValidAccentMat);
      const clDeck = new THREE.Mesh(this.curvedDeckLeftGeo, this.ghostBeltDeckValidMat);
      curveLeft.add(clChassis, clRail, clDeck);
      curveLeft.visible = false;
      primaryMeshes.push(clChassis);
      accentMeshes.push(clRail);
      deckMeshes.push(clDeck);

      const curveRight = new THREE.Group();
      const crChassis = new THREE.Mesh(this.curvedChassisRightGeo, this.ghostValidPrimaryMat);
      const crRail = new THREE.Mesh(this.curvedRailRightGeo, this.ghostValidAccentMat);
      const crDeck = new THREE.Mesh(this.curvedDeckRightGeo, this.ghostBeltDeckValidMat);
      curveRight.add(crChassis, crRail, crDeck);
      curveRight.visible = false;
      primaryMeshes.push(crChassis);
      accentMeshes.push(crRail);
      deckMeshes.push(crDeck);

      g.add(straight, curveLeft, curveRight);
      g.traverse((node) => {
        node.userData.ignoreCameraFade = true;
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.renderOrder = 6;
        }
      });

      g.userData.ghostPrimaryMeshes = primaryMeshes;
      g.userData.ghostAccentMeshes = accentMeshes;
      g.userData.ghostDeckMeshes = deckMeshes;
      g.userData.beltVariants = { straight, curveLeft, curveRight };
      g.userData.ghostValid = true;
      g.visible = false;
      this.ghostRoot.add(g);
      return g;
    }

    if (variantItemId === 'pipe') {
      const g = new THREE.Group();
      g.userData.machineType = type;
      g.userData.meshKey = 'pipe';

      const hubGeo = this.getCachedMachineGeo('ghost_pipe_hub', () => {
        const geo = new THREE.CylinderGeometry(0.44, 0.48, 0.72, 10);
        geo.translate(0, 0.36, 0);
        return geo;
      });
      const armGeo = this.getCachedMachineGeo('ghost_pipe_arm', () => {
        const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
        const armLen = halfTile + 0.04; // 1.29 m -> spans [-1.27, +0.02] matching CapytorioFluidPipeRenderer
        const geo = new THREE.CylinderGeometry(0.32, 0.32, armLen, 10);
        geo.rotateX(Math.PI * 0.5);
        geo.translate(0, 0.54, -halfTile * 0.5);
        return geo;
      });
      const windowGeo = this.getCachedMachineGeo('ghost_pipe_window', () => {
        const geo = new THREE.CylinderGeometry(0.28, 0.3, 0.16, 10);
        geo.translate(0, 0.74, 0);
        return geo;
      });

      const hubMesh = new THREE.Mesh(hubGeo, this.ghostValidPrimaryMat);
      const windowMesh = new THREE.Mesh(windowGeo, this.ghostValidAccentMat);
      g.add(hubMesh, windowMesh);
      primaryMeshes.push(hubMesh);
      accentMeshes.push(windowMesh);

      const pipeGhostArms: THREE.Mesh[] = [];
      for (let d = 0; d < 4; d++) {
        const armMesh = new THREE.Mesh(armGeo, this.ghostValidPrimaryMat);
        armMesh.rotation.y = dirToRotY(d as CapytorioDirection);
        armMesh.visible = false;
        g.add(armMesh);
        primaryMeshes.push(armMesh);
        pipeGhostArms.push(armMesh);
      }

      g.traverse((node) => {
        node.userData.ignoreCameraFade = true;
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.renderOrder = 6;
        }
      });

      g.userData.ghostPrimaryMeshes = primaryMeshes;
      g.userData.ghostAccentMeshes = accentMeshes;
      g.userData.ghostDeckMeshes = deckMeshes;
      g.userData.pipeGhostArms = pipeGhostArms;
      g.userData.ghostValid = true;
      g.visible = false;
      this.ghostRoot.add(g);
      return g;
    }

    const g = this.createCompositeMachineMesh(type, variantItemId);
    const rawAccentMeshes = (g.userData.accentMeshes as THREE.Mesh[] | undefined) ?? [];
    const accentSet = new Set<THREE.Mesh>(rawAccentMeshes);

    // Pose inserter arm leaning forward toward -Z drop direction so ghost orientation is unmistakable
    if (type === 'inserter' && !g.userData.isSentryTurret) {
      const turret = g.userData.turret as THREE.Group | undefined;
      const shoulder = g.userData.shoulderPivot as THREE.Group | undefined;
      const elbow = g.userData.elbowPivot as THREE.Group | undefined;
      const wrist = g.userData.wristPivot as THREE.Group | undefined;
      if (turret) turret.rotation.y = 0;
      if (shoulder) shoulder.rotation.x = -0.45;
      if (elbow) elbow.rotation.x = 0.78;
      if (wrist) wrist.rotation.x = -0.33;
      const heldItemMesh = g.userData.heldItemMesh as THREE.Mesh | undefined;
      if (heldItemMesh) {
        heldItemMesh.visible = false;
        heldItemMesh.userData.isGhostHiddenHeld = true;
      }
    }

    // Hide pooled hovering robo-drones inside transparent blueprint ghosts
    const roboDrones = g.userData.roboDrones as THREE.Object3D[] | undefined;
    if (roboDrones) {
      for (let i = 0; i < roboDrones.length; i++) {
        roboDrones[i].visible = false;
      }
    }

    g.traverse((node) => {
      node.userData.ignoreCameraFade = true;
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.renderOrder = 6;
        if (mesh.userData.isGhostHiddenHeld) return;
        if (mesh.userData.isGhostHidden) {
          mesh.visible = false;
          return;
        }
        const origMat = mesh.material;
        const isAccent =
          accentSet.has(mesh) ||
          origMat === this.matHazardYellow ||
          origMat === this.matBrass ||
          origMat === this.matFurnaceHearthIdle ||
          origMat === this.matGeneratorFireboxIdle ||
          origMat === this.matLabCoreIdle ||
          origMat === this.matStatusLampIdle ||
          origMat === this.matStatusLampOn ||
          origMat === this.matCyanGlow ||
          origMat === this.matEmeraldGlow ||
          origMat === this.matRubyGlow ||
          origMat === this.matCeramicWhite;
        if (isAccent) {
          mesh.material = this.ghostValidAccentMat;
          accentMeshes.push(mesh);
        } else {
          mesh.material = this.ghostValidPrimaryMat;
          primaryMeshes.push(mesh);
        }
      }
    });

    // Dispose any per-instance heat/lamp materials replaced by shared ghost materials
    this.disposeMachineGroupPerInstanceMaterials(g);

    g.userData.ghostPrimaryMeshes = primaryMeshes;
    g.userData.ghostAccentMeshes = accentMeshes;
    g.userData.ghostDeckMeshes = deckMeshes;
    g.userData.ghostValid = true;
    g.visible = false;
    this.ghostRoot.add(g);
    return g;
  }

  private acquireGhostGroup(type: CapytorioMachineType, variantItemId?: string): THREE.Group {
    const meshKey = resolveMachineMeshKey(type, variantItemId, this.visualTheme);
    let pool = this.ghostPoolByType.get(meshKey);
    if (!pool) {
      pool = [];
      this.ghostPoolByType.set(meshKey, pool);
    }
    const idx = _ghostUsedCountsByKey.get(meshKey) ?? 0;
    _ghostUsedCountsByKey.set(meshKey, idx + 1);
    if (idx < pool.length) {
      return pool[idx];
    }
    const created = this.createGhostMachineGroup(type, variantItemId);
    pool.push(created);
    return created;
  }

  private applyGhostMaterialState(group: THREE.Group, valid: boolean): void {
    if (group.userData.ghostValid === valid) return;
    group.userData.ghostValid = valid;
    const primaryMat = valid ? this.ghostValidPrimaryMat : this.ghostInvalidPrimaryMat;
    const accentMat = valid ? this.ghostValidAccentMat : this.ghostInvalidAccentMat;
    const deckMat = valid ? this.ghostBeltDeckValidMat : this.ghostBeltDeckInvalidMat;

    const primaryMeshes = group.userData.ghostPrimaryMeshes as THREE.Mesh[] | undefined;
    if (primaryMeshes) {
      for (let i = 0; i < primaryMeshes.length; i++) {
        primaryMeshes[i].material = primaryMat;
      }
    }
    const accentMeshes = group.userData.ghostAccentMeshes as THREE.Mesh[] | undefined;
    if (accentMeshes) {
      for (let i = 0; i < accentMeshes.length; i++) {
        accentMeshes[i].material = accentMat;
      }
    }
    const deckMeshes = group.userData.ghostDeckMeshes as THREE.Mesh[] | undefined;
    if (deckMeshes) {
      for (let i = 0; i < deckMeshes.length; i++) {
        deckMeshes[i].material = deckMat;
      }
    }
  }

  private getGhostBeltCurveShape(
    gx: number,
    gz: number,
    dir: CapytorioDirection,
    engine: CapytorioFactoryEngine
  ): 'straight' | 'curveLeft' | 'curveRight' {
    const isFeeder = (nx: number, nz: number, expectedDir: CapytorioDirection): boolean => {
      const key = tileKey(nx, nz);
      const bp = _ghostBeltLookup.get(key);
      if (bp) {
        return bp.dir === expectedDir;
      }
      const world = engine.occupancyGrid.get(key);
      if (!world) return false;
      return (
        (world.type === 'belt' || world.type === 'splitter' || world.type === 'tunnel') &&
        world.dir === expectedDir
      );
    };
    const backDir = ((dir + 2) & 3) as CapytorioDirection;
    if (isFeeder(gx + DIR_DX[backDir], gz + DIR_DZ[backDir], dir)) {
      return 'straight';
    }
    const leftSideDir = ((dir + 3) & 3) as CapytorioDirection;
    const rightSideDir = ((dir + 1) & 3) as CapytorioDirection;
    const fedFromLeft = isFeeder(gx + DIR_DX[leftSideDir], gz + DIR_DZ[leftSideDir], rightSideDir);
    const fedFromRight = isFeeder(gx + DIR_DX[rightSideDir], gz + DIR_DZ[rightSideDir], leftSideDir);
    if (fedFromLeft && !fedFromRight) return 'curveLeft';
    if (fedFromRight && !fedFromLeft) return 'curveRight';
    return 'straight';
  }

  public setAutopilotTargetBeacon(
    gx: number | null,
    gz: number | null,
    kind: 'mine' | 'build' | 'smelt' | 'pad' | 'view' = 'build',
    elapsedSec: number = 0
  ): void {
    if (gx === null || gz === null) {
      this.tutorialBeaconGroup.visible = false;
      return;
    }
    this.tutorialBeaconGroup.visible = true;
    this.tutorialBeaconGroup.position.set(
      capytorioGridToWorldX(gx),
      0.02,
      capytorioGridToWorldZ(gz)
    );
    const pulse = 0.92 + 0.14 * Math.sin(elapsedSec * 5.2);
    this.tutorialBeaconRing.scale.set(pulse, 1, pulse);
    this.tutorialBeaconPillar.scale.set(1, 0.85 + 0.2 * Math.sin(elapsedSec * 3.8), 1);
    const hex =
      kind === 'mine'
        ? 0x38bdf8
        : kind === 'smelt'
          ? 0xf97316
          : kind === 'view'
            ? 0x22c55e
            : 0xf59e0b;
    this.tutorialBeaconMat.color.setHex(hex);
    this.tutorialBeaconMat.opacity = 0.36 + 0.16 * (0.5 + 0.5 * Math.sin(elapsedSec * 5.2));
  }

  private lastSyncedEngineRef: CapytorioFactoryEngine | null = null;
  private lastSyncedWaterSurfaceId = '';
  private waterMatBaseOpacity = 0.76;

  private syncWaterMaterialForSurface(surfaceId: string): void {
    if (surfaceId === this.lastSyncedWaterSurfaceId) return;
    this.lastSyncedWaterSurfaceId = surfaceId;
    if (surfaceId === 'lava_world') {
      this.waterMat.emissive.setHex(0xe83b00);
      this.waterMat.emissiveIntensity = 0.62;
      this.waterMat.roughness = 0.45;
      this.waterMat.metalness = 0.04;
      this.waterMat.envMapIntensity = 0.14;
      this.waterMatBaseOpacity = 0.95;
    } else if (surfaceId === 'zappy_world') {
      this.waterMat.emissive.setHex(0x16071c);
      this.waterMat.emissiveIntensity = 0.18;
      this.waterMat.roughness = 0.22;
      this.waterMat.metalness = 0.22;
      this.waterMat.envMapIntensity = 0.42;
      this.waterMatBaseOpacity = 0.94;
    } else if (surfaceId === 'penguin_world') {
      this.waterMat.emissive.setHex(0x05142b);
      this.waterMat.emissiveIntensity = 0.15;
      this.waterMat.roughness = 0.26;
      this.waterMat.metalness = 0.08;
      this.waterMat.envMapIntensity = 0.45;
      this.waterMatBaseOpacity = 0.9;
    } else if (surfaceId === 'swamp_world') {
      this.waterMat.emissive.setHex(0x041e18);
      this.waterMat.emissiveIntensity = 0.12;
      this.waterMat.roughness = 0.3;
      this.waterMat.metalness = 0.05;
      this.waterMat.envMapIntensity = 0.48;
      this.waterMatBaseOpacity = 0.86;
    } else {
      this.waterMat.emissive.setHex(0x000000);
      this.waterMat.emissiveIntensity = 0;
      this.waterMat.roughness = 0.34;
      this.waterMat.metalness = 0.04;
      this.waterMat.envMapIntensity = 0.65;
      this.waterMatBaseOpacity = 0.76;
    }
  }

  private ensureRenderSpatialIndex(engine: CapytorioFactoryEngine): void {
    const topoRev = engine.topologyRevision;
    if (this.renderSpatialEngine === engine && this.renderSpatialTopoRev === topoRev) {
      return;
    }
    this.renderSpatialEngine = engine;
    this.renderSpatialTopoRev = topoRev;
    this.renderSpatialChunks.length = 0;
    this.renderSpatialChunkMap.clear();
    this.renderSpatialAllBelts.length = 0;
    this.renderSpatialFunctionalInserters.length = 0;
    this.renderSpatialFluidMirrorWatch.length = 0;
    this.lastStaticBatchValid = false;

    const halfChunkM = RENDER_SPATIAL_CHUNK_TILES * CAPYTORIO_TILE_SIZE * 0.5;
    const baseChunkRadius = Math.hypot(halfChunkM, halfChunkM) + 12.0;

    for (const [k, m] of engine.machines) {
      const cx = Math.floor(m.gx / RENDER_SPATIAL_CHUNK_TILES);
      const cz = Math.floor(m.gz / RENDER_SPATIAL_CHUNK_TILES);
      const cKey = ((cx + 32768) & 0xffff) | (((cz + 32768) & 0xffff) << 16);
      let chunk = this.renderSpatialChunkMap.get(cKey);
      if (!chunk) {
        chunk = {
          centerX: capytorioGridToWorldX(cx * RENDER_SPATIAL_CHUNK_TILES + RENDER_SPATIAL_CHUNK_TILES * 0.5),
          centerZ: capytorioGridToWorldZ(cz * RENDER_SPATIAL_CHUNK_TILES + RENDER_SPATIAL_CHUNK_TILES * 0.5),
          radius: baseChunkRadius,
          belts: [],
          nonBelts: [],
        };
        this.renderSpatialChunkMap.set(cKey, chunk);
        this.renderSpatialChunks.push(chunk);
      }

      if (m.type === 'belt') {
        const fwdDx = DIR_DX[m.dir];
        const fwdDz = DIR_DZ[m.dir];
        const entry: CachedBeltRenderEntry = {
          m,
          wx: capytorioGridToWorldX(m.gx),
          wz: capytorioGridToWorldZ(m.gz),
          fwdDx,
          fwdDz,
          rightDx: -fwdDz,
          rightDz: fwdDx,
          rotY: dirToRotY(m.dir),
          hasBuckets: false,
        };
        chunk.belts.push(entry);
        this.renderSpatialAllBelts.push(entry);
      } else {
        const fp = engine.getMachineFootprint(m);
        const wx = capytorioMachineCenterWorldX(m.gx, fp.width);
        const wz = capytorioMachineCenterWorldZ(m.gz, fp.height);
        const span = Math.max(fp.width, fp.height);
        const cullRadius = Math.max(10.0, span * CAPYTORIO_TILE_SIZE + 8.0);
        const neededChunkRadius = Math.hypot(wx - chunk.centerX, wz - chunk.centerZ) + cullRadius + 18.0;
        if (neededChunkRadius > chunk.radius) {
          chunk.radius = neededChunkRadius;
        }
        resolveMachineVisualScale(m.type, m.variantItemId, fp.width, fp.height, _scaleScratch);
        const canMirrorFluidX = shouldMirrorFluidBuildingX(m.variantItemId);
        const v = m.variantItemId;
        const isPipeOrRail =
          v === 'pipe' ||
          v === 'heat_pipe' ||
          v === 'rail' ||
          v === 'rail_ramp' ||
          v === 'rail_support' ||
          v === 'rail_signal' ||
          v === 'rail_chain_signal';
        const isFunctionalInserter = m.type === 'inserter' && isCapytorioFunctionalInserter(m);
        const entry: CachedNonBeltRenderEntry = {
          key: k,
          m,
          wx,
          wz,
          fpW: fp.width,
          fpH: fp.height,
          span,
          cullRadius,
          fwdDx: DIR_DX[m.dir],
          fwdDz: DIR_DZ[m.dir],
          meshKey: resolveMachineMeshKey(m.type, v, this.visualTheme),
          baseSxAbs: _scaleScratch[0],
          baseSy: _scaleScratch[1],
          baseSz: _scaleScratch[2],
          canMirrorFluidX,
          isPipeOrRail,
          isFunctionalInserter,
          isFlamethrower: v === 'flamethrower_turret',
          staticRotY: dirToRotY(m.dir),
        };
        chunk.nonBelts.push(entry);
        if (isFunctionalInserter) {
          this.renderSpatialFunctionalInserters.push(entry);
        }
        if (canMirrorFluidX) {
          this.renderSpatialFluidMirrorWatch.push({ m, lastFlipped: Boolean(m.flipped) });
        }
      }
    }
  }

  public getPropChunkCacheStats(): {
    cachedChunks: number;
    pending: boolean;
    lastBakedCount: number;
    treeCount: number;
    oreCount: number;
  } {
    return {
      cachedChunks: this.propChunkCache.size,
      pending: this.propScanPending,
      lastBakedCount: this.lastPropChunksBakedCount,
      treeCount: this.treeTrunkInstanced.count,
      oreCount: this.orePlateInstanced.count,
    };
  }

  public getBeltLaneRibbonCount(): number {
    return this.beltLaneRibbonInstanced.count;
  }

  /**
   * Emits coalesced colored lane ribbon strips across occupied belt runs at wide zoom altitudes
   * where individual 3D belt items shrink below ~4 screen pixels (cuts belt-item instance load ~10x).
   */
  private emitBeltLaneRibbonRun(
    engine: CapytorioFactoryEngine,
    tiles: readonly CapytorioMachine[],
    startIdx: number,
    endIdx: number,
    laneOffX: number,
    itemId: string,
    subPixelShrink: number,
    ribbonCount: number,
    maxRibbons: number,
    itemLiftY: number = 0
  ): number {
    if (ribbonCount >= maxRibbons) return ribbonCount;
    const runLen = endIdx - startIdx + 1;
    const firstTile = tiles[startIdx];
    const lastTile = tiles[endIdx];
    const dir = firstTile.dir;
    const fwdDx = DIR_DX[dir];
    const fwdDz = DIR_DZ[dir];
    const rightDx = -fwdDz;
    const rightDz = fwdDx;
    const midWx =
      (capytorioGridToWorldX(firstTile.gx) + capytorioGridToWorldX(lastTile.gx)) * 0.5 +
      rightDx * laneOffX;
    const midWz =
      (capytorioGridToWorldZ(firstTile.gz) + capytorioGridToWorldZ(lastTile.gz)) * 0.5 +
      rightDz * laneOffX;
    const midY =
      (engine.getTileGroundHeightAt(firstTile.gx, firstTile.gz) +
        engine.getTileGroundHeightAt(lastTile.gx, lastTile.gz)) *
        0.5 +
      BELT_SURFACE_Y +
      itemLiftY;
    this.beltLaneRibbonInstanced = this.growInstancedPool(
      this.beltLaneRibbonInstanced,
      ribbonCount + 1,
      ribbonCount,
      maxRibbons,
      true,
      false
    );
    if (ribbonCount >= this.beltLaneRibbonInstanced.instanceMatrix.count) return ribbonCount;
    _dummy.position.set(midWx, midY, midWz);
    _dummy.rotation.order = 'YXZ';
    _dummy.rotation.set(0, dirToRotY(dir), 0);
    _dummy.scale.set(subPixelShrink, subPixelShrink, runLen * subPixelShrink);
    _dummy.updateMatrix();
    this.beltLaneRibbonInstanced.setMatrixAt(ribbonCount, _dummy.matrix);
    const info = getCachedItemRenderInfo(itemId);
    _color.setRGB(info.r, info.g, info.b);
    this.beltLaneRibbonInstanced.setColorAt(ribbonCount, _color);
    return ribbonCount + 1;
  }

  private syncBeltLaneRibbons(
    engine: CapytorioFactoryEngine,
    subPixelShrink: number,
    hasViewFrustum: boolean,
    itemLiftY: number = 0
  ): void {
    const lines = engine.getBeltTransportLines();
    let ribbonCount = 0;
    const maxRibbons = MAX_DYNAMIC_BELT_CAPACITY;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const tiles = line.tiles;
      const n = tiles.length;
      if (n === 0) continue;

      if (hasViewFrustum) {
        const head = tiles[0];
        const tail = tiles[n - 1];
        const midX = (capytorioGridToWorldX(head.gx) + capytorioGridToWorldX(tail.gx)) * 0.5;
        const midZ = (capytorioGridToWorldZ(head.gz) + capytorioGridToWorldZ(tail.gz)) * 0.5;
        const midY = engine.getTileGroundHeightAt(head.gx, head.gz) + 0.5 + itemLiftY;
        _cullSphereScratch.center.set(midX, midY, midZ);
        _cullSphereScratch.radius = n * CAPYTORIO_TILE_SIZE * 0.5 + 5.0;
        if (!_viewFrustumScratch.intersectsSphere(_cullSphereScratch)) continue;
      }

      const canCoalesce = line.gap.isUniformStraight;
      for (let laneIdx = 0; laneIdx < 2; laneIdx++) {
        const laneOffX = laneIdx === 1 ? BELT_LANE_OFFSET_M : -BELT_LANE_OFFSET_M;
        let runStart = -1;
        let runItemId = '';

        for (let ti = 0; ti < n; ti++) {
          const items = tiles[ti].beltItems;
          let foundItem = '';
          for (let bi = 0; bi < items.length; bi++) {
            const it = items[bi];
            if ((it.lane === 1 ? 1 : 0) === laneIdx) {
              foundItem = it.item;
              break;
            }
          }
          if (foundItem !== '') {
            if (runStart < 0) {
              runStart = ti;
              runItemId = foundItem;
            } else if (!canCoalesce || foundItem !== runItemId) {
              ribbonCount = this.emitBeltLaneRibbonRun(
                engine,
                tiles,
                runStart,
                ti - 1,
                laneOffX,
                runItemId,
                subPixelShrink,
                ribbonCount,
                maxRibbons,
                itemLiftY
              );
              runStart = ti;
              runItemId = foundItem;
            }
          } else if (runStart >= 0) {
            ribbonCount = this.emitBeltLaneRibbonRun(
              engine,
              tiles,
              runStart,
              ti - 1,
              laneOffX,
              runItemId,
              subPixelShrink,
              ribbonCount,
              maxRibbons,
              itemLiftY
            );
            runStart = -1;
            runItemId = '';
          }
        }
        if (runStart >= 0) {
          ribbonCount = this.emitBeltLaneRibbonRun(
            engine,
            tiles,
            runStart,
            n - 1,
            laneOffX,
            runItemId,
            subPixelShrink,
            ribbonCount,
            maxRibbons,
            itemLiftY
          );
        }
      }
    }

    this.beltLaneRibbonInstanced.count = ribbonCount;
    this.beltLaneRibbonInstanced.visible = ribbonCount > 0;
    if (ribbonCount > 0) {
      this.beltLaneRibbonInstanced.instanceMatrix.needsUpdate = true;
      if (this.beltLaneRibbonInstanced.instanceColor) {
        this.beltLaneRibbonInstanced.instanceColor.needsUpdate = true;
      }
    }
  }

  private bakePropChunk(
    engine: CapytorioFactoryEngine,
    cx: number,
    cz: number,
    surfaceId: string,
    mapGenRev: number,
    topoRev: number,
    clearedCliffsRev: number,
    groundHeightRev: number
  ): CachedPropChunk {
    const baseGx = cx * PROP_CHUNK_SIZE;
    const baseGz = cz * PROP_CHUNK_SIZE;
    let oCount = 0;
    let tCount = 0;

    for (let lz = 0; lz < PROP_CHUNK_SIZE; lz++) {
      const gz = baseGz + lz;
      const wz = capytorioGridToWorldZ(gz);
      for (let lx = 0; lx < PROP_CHUNK_SIZE; lx++) {
        const gx = baseGx + lx;
        const wx = capytorioGridToWorldX(gx);
        if (wx < 504) continue; // Keep Forest Island ocean shelf clean
        const h = hashTile(gx, gz);

        const res = engine.getResourceAt(gx, gz);
        if (res) {
          const groundY = engine.getTileGroundHeightAt(gx, gz);
          const meta = getCapytorioItemMeta(res.resource);
          const isOil = res.resource === 'crude_oil';
          const isUranium = res.resource === 'uranium_ore';
          const depState = engine.getOreTileDepletionStateInto(gx, gz, _oreDepletionScratch);
          const remVisual = isOil ? 1.0 : 0.42 + 0.58 * depState.remFrac;
          const richnessFactor = isOil
            ? 1.0
            : Math.max(
                0.56,
                Math.min(1.18, 0.50 + Math.sqrt(Math.max(0, res.richness) / 1600) * 0.54)
              );
          const miner = engine.getMachineAt(gx, gz);
          const hasDrill = miner?.type === 'drill' ? 1 : 0;

          let plateHex: number;
          if (isOil) {
            plateHex = 0x140b1c;
          } else if (isUranium) {
            plateHex = 0x15803d;
          } else {
            _color.setHex(meta.colorHex).multiplyScalar(0.55);
            plateHex = _color.getHex();
          }
          const crystalHex = isOil ? 0x4c1d95 : isUranium ? 0x4ade80 : meta.colorHex;

          _bakeOreGx[oCount] = gx;
          _bakeOreGz[oCount] = gz;
          _bakeOreWx[oCount] = wx;
          _bakeOreWz[oCount] = wz;
          _bakeOreGroundY[oCount] = groundY;
          _bakeOreHash[oCount] = h;
          _bakeOreKind[oCount] = isOil ? 1 : isUranium ? 2 : 0;
          _bakeOreRichness[oCount] = richnessFactor;
          _bakeOreRemVisual[oCount] = remVisual;
          _bakeOreHasDrill[oCount] = hasDrill;
          _bakeOrePlateHex[oCount] = plateHex;
          _bakeOreCrystalHex[oCount] = crystalHex;
          oCount++;
          continue;
        }

        if (engine.hasTreeAt(gx, gz)) {
          const td = sampleCapytorioTreeDetail(gx, gz, _treeSampleScratch);
          const isDry = td.style === 5;
          const scaleBase = isDry ? 0.68 + h * 0.26 : 0.85 + h * 0.32;
          const tx = wx + td.offsetX * CAPYTORIO_TILE_SIZE;
          const tz = wz + td.offsetZ * CAPYTORIO_TILE_SIZE;
          const treeY = engine.sampleGroundHeightContinuous(gx + td.offsetX, gz + td.offsetZ);

          let canopyHex: number;
          if (td.style === 3) {
            canopyHex = h < 0.5 ? 0x9c4529 : 0xb4532a;
          } else if (td.style === 4) {
            canopyHex = h < 0.5 ? 0x7c582b : 0x8f6734;
          } else if (td.style === 5) {
            canopyHex = h < 0.5 ? 0x78674c : 0x8c7a5b;
          } else if (td.style === 2) {
            canopyHex = h < 0.34 ? 0x1f6831 : h < 0.68 ? 0x2b7b35 : 0x398c3a;
          } else {
            canopyHex = h < 0.34 ? 0x22792c : h < 0.68 ? 0x2f8f34 : 0x3da33d;
          }

          _bakeTreeGx[tCount] = gx;
          _bakeTreeGz[tCount] = gz;
          _bakeTreeX[tCount] = tx;
          _bakeTreeY[tCount] = treeY;
          _bakeTreeZ[tCount] = tz;
          _bakeTreeScaleBase[tCount] = scaleBase;
          _bakeTreeHash[tCount] = h;
          _bakeTreeStyle[tCount] = td.style;
          _bakeTreeCanopyHex[tCount] = canopyHex;
          tCount++;
        }
      }
    }

    return {
      cx,
      cz,
      surfaceId,
      mapGenRev,
      topoRev,
      clearedCliffsRev,
      groundHeightRev,
      oreCount: oCount,
      oreGx: oCount > 0 ? _bakeOreGx.slice(0, oCount) : _EMPTY_I32,
      oreGz: oCount > 0 ? _bakeOreGz.slice(0, oCount) : _EMPTY_I32,
      oreWx: oCount > 0 ? _bakeOreWx.slice(0, oCount) : _EMPTY_F32,
      oreWz: oCount > 0 ? _bakeOreWz.slice(0, oCount) : _EMPTY_F32,
      oreGroundY: oCount > 0 ? _bakeOreGroundY.slice(0, oCount) : _EMPTY_F32,
      oreHash: oCount > 0 ? _bakeOreHash.slice(0, oCount) : _EMPTY_F32,
      oreKind: oCount > 0 ? _bakeOreKind.slice(0, oCount) : _EMPTY_U8,
      oreRichness: oCount > 0 ? _bakeOreRichness.slice(0, oCount) : _EMPTY_F32,
      oreRemVisual: oCount > 0 ? _bakeOreRemVisual.slice(0, oCount) : _EMPTY_F32,
      oreHasDrill: oCount > 0 ? _bakeOreHasDrill.slice(0, oCount) : _EMPTY_U8,
      orePlateHex: oCount > 0 ? _bakeOrePlateHex.slice(0, oCount) : _EMPTY_U32,
      oreCrystalHex: oCount > 0 ? _bakeOreCrystalHex.slice(0, oCount) : _EMPTY_U32,
      treeCount: tCount,
      treeGx: tCount > 0 ? _bakeTreeGx.slice(0, tCount) : _EMPTY_I32,
      treeGz: tCount > 0 ? _bakeTreeGz.slice(0, tCount) : _EMPTY_I32,
      treeX: tCount > 0 ? _bakeTreeX.slice(0, tCount) : _EMPTY_F32,
      treeY: tCount > 0 ? _bakeTreeY.slice(0, tCount) : _EMPTY_F32,
      treeZ: tCount > 0 ? _bakeTreeZ.slice(0, tCount) : _EMPTY_F32,
      treeScaleBase: tCount > 0 ? _bakeTreeScaleBase.slice(0, tCount) : _EMPTY_F32,
      treeHash: tCount > 0 ? _bakeTreeHash.slice(0, tCount) : _EMPTY_F32,
      treeStyle: tCount > 0 ? _bakeTreeStyle.slice(0, tCount) : _EMPTY_U8,
      treeCanopyHex: tCount > 0 ? _bakeTreeCanopyHex.slice(0, tCount) : _EMPTY_U32,
    };
  }

  public sync(
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    dt: number,
    timeSec: number,
    visible: boolean,
    altitudeRadius: number = 26,
    cameraQuat?: THREE.Quaternion,
    fovDeg: number = 58,
    viewportHeightPx: number = 1080,
    viewportAspect?: number,
    camera?: THREE.Camera
  ): void {
    timeSec = Number.isFinite(timeSec) ? timeSec : 0;
    dt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const safeAspect =
      typeof viewportAspect === 'number' && Number.isFinite(viewportAspect) && viewportAspect > 0
        ? viewportAspect
        : typeof window !== 'undefined' &&
            Number.isFinite(window.innerWidth) &&
            window.innerWidth > 0 &&
            viewportHeightPx > 0
          ? window.innerWidth / viewportHeightPx
          : 16 / 9;
    const hasViewFrustum = camera !== undefined;
    if (camera) {
      camera.updateMatrixWorld();
      _invCamMatrixScratch.copy(camera.matrixWorld).invert();
      _frustumProjMatrixScratch.multiplyMatrices(camera.projectionMatrix, _invCamMatrixScratch);
      _viewFrustumScratch.setFromProjectionMatrix(_frustumProjMatrixScratch);
    }
    if (engine !== this.lastSyncedEngineRef) {
      this.lastSyncedEngineRef = engine;
      this.lastDeckSnapGx = Number.NaN;
      this.lastDeckClearedCliffsRev = -1;
      this.lastDeckGroundHeightRev = -1;
      this.lastTerrainTopoRev = -1;
      this.lastTerrainClearedCliffsRev = -1;
      this.lastTerrainGroundHeightRev = -1;
      this.propChunkCache.clear();
      this.propScanPending = false;
      this.lastPropChunksBakedCount = 0;
      this.lastCliffClearedCliffsRev = -1;
      this.cliffScanPending = false;
      this.batchedGroundYCache.clear();
      this.lastBatchedGroundHeightRev = -1;
      this.lastBatchedGroundTopoRev = -1;
      this.lastBatchedGroundEngine = null;
      this.lastBeltTopoRev = -1;
      this.lastBeltGroundHeightRev = -1;
      this.lastCircuitTopoRev = -1;
      this.lastCircuitWireCount = -1;
      this.lastProxyTopoRev = -1;
    }
    this.syncWaterMaterialForSurface(engine.surfaceId);
    const isSpacePlatform = engine.surfaceId.startsWith('space_platform');

    // 1. FPS-driven adaptive LOD & view distance governor (only throttles when FPS drops below target)
    this.adaptiveStepOptionsScratch.dynamicFpsScaling = this.lodSettings.dynamicFpsScaling;
    this.adaptiveStepOptionsScratch.targetFps = this.lodSettings.targetFps;
    this.adaptiveStepOptionsScratch.detectedRefreshHz = getDetectedDisplayRefreshHz();
    stepCapytorioAdaptiveLod(this.adaptiveLod, dt, this.adaptiveStepOptionsScratch);

    this.altitudeEvalContextScratch.fovDeg = fovDeg;
    this.altitudeEvalContextScratch.viewportHeightPx = viewportHeightPx;
    this.altitudeEvalContextScratch.lodSettings = this.lodSettings;
    this.altitudeEvalContextScratch.adaptiveLod = this.adaptiveLod;
    const lod = evaluateCapytorioAltitudeLod(
      altitudeRadius,
      this.altitudeLod,
      this.altitudeEvalContextScratch
    );
    const needsClipmapFallback =
      !isSpacePlatform && this.planetarySurfaceLayer.getBakedPlanetMap() === null;
    const effectiveVisible =
      visible &&
      (isSpacePlatform ||
        needsClipmapFallback ||
        lod.clipmapOpacity > 0.004 ||
        lod.groundDeckAlpha > 0.004);
    this.root.visible = effectiveVisible;
    if (!effectiveVisible) return;
    const nextPadY = isSpacePlatform ? 0 : engine.getTileGroundHeightAt(0, 0);
    if (Math.abs(nextPadY - this.landingPadGroundY) > 0.002) {
      this.landingPadGroundY = nextPadY;
      this.applyLandingPadDeployTransform(this.landingPadRoot?.visible ?? true);
    }

    // 1b. Nested 5-ring GPU clipmap (exact Capys World terrain, forests, ores, live factory)
    this.planetarySurfaceLayer.root.visible = !isSpacePlatform;
    if (!isSpacePlatform) {
      profSubStart('capy_sync_surface');
      this.planetarySurfaceLayer.sync(
        engine,
        camX,
        camZ,
        timeSec,
        altitudeRadius,
        lod,
        this.adaptiveLod.qualityTier <= 1
      );
      profSubEnd('capy_sync_surface');
    }

    // 1b2. Lazy Milestone 3 Space Platform orbital renderer (foundation deck, drifting asteroids, thruster plumes, starfield)
    if (this.spacePlatformRenderer) {
      this.spacePlatformRenderer.sync(
        engine.surfaceId,
        engine.spacePlatformEngine,
        engine,
        camX,
        camZ,
        dt,
        timeSec,
        isSpacePlatform && visible
      );
    }

    // 1c. 3D Power Network: Subterranean Mycelium Hyphae in Living Bio-World OR Copper Catenary Wires in Classic Mechanical
    profSubStart('capy_sync_wires_pipes');
    const isBioTheme = this.visualTheme === 'bio';
    this.activeSyncEngine = engine;
    const showPowerWires = lod.showPowerWires;
    this.powerWireRenderer.root.visible = showPowerWires;
    if (showPowerWires) {
      this.powerWireRenderer.sync(engine, dt, cameraQuat, isBioTheme);
    }
    this.myceliumRenderer.root.visible = showPowerWires && isBioTheme;
    if (showPowerWires && isBioTheme) {
      const sel = engine.selectedTool;
      const brightWeb =
        sel === 'small_electric_pole' ||
        sel === 'medium_electric_pole' ||
        sel === 'big_electric_pole' ||
        sel === 'substation' ||
        sel === 'beacon';
      this.myceliumSyncCtx.edges = engine.electricNetwork.wires;
      this.myceliumSyncCtx.timeSec = timeSec;
      this.myceliumSyncCtx.brightHighlight = brightWeb;
      this.myceliumSyncCtx.surfaceId = engine.surfaceId;
      this.myceliumRenderer.sync(this.myceliumSyncCtx);
    }

    // 1c2. Universal 112-Building Physical Bee Construction Animator + Starter Companion Bees
    const showBeeConstruction = visible && (isBioTheme || !isSpacePlatform);
    this.beeConstructionAnimator.root.visible = showBeeConstruction;
    if (showBeeConstruction) {
      this.beeConstructionSyncCtx.system = engine.bioBeeConstructionSystem;
      this.beeConstructionSyncCtx.timeSec = timeSec;
      this.beeConstructionSyncCtx.surfaceId = engine.surfaceId;
      this.beeConstructionSyncCtx.showStarterBees =
        engine.bioSettings.beeConstruction || engine.bioBeeConstructionSystem.jobs.length > 0;
      this.beeConstructionAnimator.sync(this.beeConstructionSyncCtx);
    }

    // 1c3. dogMinerRenderer + bioWorkshopRenderer sync right after sausageDogRenderer (before shared itemInstancedByShape flush)

    // 1c4. Living Bio-World Twin-Lane & Turbo/Legendary Mega-Sausage-Dog Belts!
    const useBioSausageDogBelts = visible && isBioTheme && lod.useDetailedBelts;
    this.sausageDogBeltRenderer.root.visible = useBioSausageDogBelts;
    const showClassicBeltMeshes = !useBioSausageDogBelts;
    this.beltChassisInstanced.visible = showClassicBeltMeshes;
    this.beltRailSideInstanced.visible = showClassicBeltMeshes;
    this.beltSideBridgeInstanced.visible = showClassicBeltMeshes;
    this.beltBucketInstanced.visible = showClassicBeltMeshes;
    this.beltRampSkirtInstanced.visible = showClassicBeltMeshes;
    this.beltChassisCurveLeftInstanced.visible = showClassicBeltMeshes;
    this.beltChassisCurveRightInstanced.visible = showClassicBeltMeshes;
    this.beltRailCurveLeftInstanced.visible = showClassicBeltMeshes;
    this.beltRailCurveRightInstanced.visible = showClassicBeltMeshes;
    for (let t = 0; t < 3; t++) {
      this.beltDeckInstancedByTier[t].visible = showClassicBeltMeshes;
      this.beltDeckCurveLeftByTier[t].visible = showClassicBeltMeshes;
      this.beltDeckCurveRightByTier[t].visible = showClassicBeltMeshes;
    }
    if (useBioSausageDogBelts) {
      this.sausageDogBeltSyncCtx.machines = engine.machines.values();
      this.sausageDogBeltSyncCtx.topologyRevision = engine.topologyRevision;
      this.sausageDogBeltSyncCtx.timeSec = timeSec;
      this.sausageDogBeltSyncCtx.surfaceId = engine.surfaceId;
      this.sausageDogBeltRenderer.sync(this.sausageDogBeltSyncCtx);
    }

    // 1d. Auto-connecting 4-way instanced fluid pipes, sight-glass tints & port overlays (always draw entire factory)
    const showFluidPipes = lod.showFluidPipes;
    this.fluidPipeRenderer.setVisualTheme(this.visualTheme);
    this.railRenderer?.setVisualTheme?.(this.visualTheme);
    this.fluidPipeRenderer.root.visible = showFluidPipes;
    if (showFluidPipes) {
      this.fluidPipeRenderer.sync(engine, camX, camZ, Infinity, timeSec);
    }
    this.beltOverlayRenderer.sync(engine, timeSec, altitudeRadius);
    profSubEnd('capy_sync_wires_pipes');

    // 1e. Zero-allocation Instanced Flying Worker, Forager & Quality Queen Bees
    const botNet = engine.botNetwork;
    const showBots = lod.showFlyingBots && botNet.activeBotCount > 0;
    const showOrbitalBeeHelmets = showBots && isBioTheme && isSpacePlatform;
    this.flyingBotInstanced.visible = showBots;
    this.flyingBeeWingInstanced.visible = showBots;
    this.flyingBeeHelmetInstanced.visible = showOrbitalBeeHelmets;
    this.flyingQueenCrownInstanced.visible = false;
    if (showBots) {
      let visibleBotIdx = 0;
      let visibleCrownIdx = 0;
      for (let bi = 0; bi < botNet.maxBots; bi++) {
        if (botNet.botState[bi] === 0) continue;
        const bx = botNet.posX[bi] * CAPYTORIO_TILE_SIZE;
        const bz = botNet.posZ[bi] * CAPYTORIO_TILE_SIZE;
        const hoverY = 2.65 + Math.sin(timeSec * 5.2 + bi * 1.13) * 0.16;
        const yaw = Math.atan2(
          botNet.targetX[bi] - botNet.posX[bi],
          botNet.targetZ[bi] - botNet.posZ[bi]
        );
        const qStats = getCapytorioQueenBeeStats(
          BIO_BOT_QUALITY_IDS[Math.min(4, botNet.botQuality[bi])]
        );
        const bScale = qStats.bodyScale;
        this.botPosScratch.set(bx, hoverY, bz);
        this.botEulerScratch.set(0, yaw, 0);
        this.botQuatScratch.setFromEuler(this.botEulerScratch);
        this.botScaleScratch.set(bScale, bScale, bScale);
        this.botMatrixScratch.compose(this.botPosScratch, this.botQuatScratch, this.botScaleScratch);
        this.flyingBotInstanced.setMatrixAt(visibleBotIdx, this.botMatrixScratch);
        if (showOrbitalBeeHelmets) {
          this.flyingBeeHelmetInstanced.setMatrixAt(visibleBotIdx, this.botMatrixScratch);
        }
        const wingFlap = 0.65 + Math.abs(Math.sin(timeSec * 36.0 + bi * 1.7)) * 0.55;
        this.botScaleScratch.set(bScale, wingFlap * bScale, bScale);
        this.botMatrixScratch.compose(this.botPosScratch, this.botQuatScratch, this.botScaleScratch);
        this.flyingBeeWingInstanced.setMatrixAt(visibleBotIdx, this.botMatrixScratch);
        if (qStats.isQueen) {
          this.botPosScratch.set(bx, hoverY + 0.36 * bScale, bz);
          this.botScaleScratch.set(bScale * 0.85, bScale * 0.85, bScale * 0.85);
          this.botMatrixScratch.compose(this.botPosScratch, this.botQuatScratch, this.botScaleScratch);
          this.flyingQueenCrownInstanced.setMatrixAt(visibleCrownIdx++, this.botMatrixScratch);
        }
        // Quality Queen Bees shimmer bright royal gold; Worker = bumblebee yellow; Forager = warm amber
        this.botColorScratch.setHex(
          qStats.isQueen ? 0xfde047 : botNet.botType[bi] === 1 ? 0xfacc15 : 0xf59e0b
        );
        this.flyingBotInstanced.setColorAt(visibleBotIdx, this.botColorScratch);
        visibleBotIdx++;
      }
      this.botScaleScratch.set(1, 1, 1);
      this.flyingBotInstanced.count = visibleBotIdx;
      this.flyingBotInstanced.instanceMatrix.needsUpdate = true;
      this.flyingBeeWingInstanced.count = visibleBotIdx;
      this.flyingBeeWingInstanced.instanceMatrix.needsUpdate = true;
      if (showOrbitalBeeHelmets) {
        this.flyingBeeHelmetInstanced.count = visibleBotIdx;
        this.flyingBeeHelmetInstanced.instanceMatrix.needsUpdate = true;
      } else {
        this.flyingBeeHelmetInstanced.count = 0;
      }
      this.flyingQueenCrownInstanced.count = visibleCrownIdx;
      this.flyingQueenCrownInstanced.visible = visibleCrownIdx > 0;
      if (visibleCrownIdx > 0) {
        this.flyingQueenCrownInstanced.instanceMatrix.needsUpdate = true;
      }
      if (this.flyingBotInstanced.instanceColor) {
        this.flyingBotInstanced.instanceColor.needsUpdate = true;
      }
    } else {
      this.flyingBeeHelmetInstanced.count = 0;
    }

    // 1e2. Lazy Planetary Ambient Wildlife (e.g., Penguin World waddling & hopping tuxedo Penguins)
    if (this.wildlifeRegistrySyncCount !== REGISTERED_PLANET_MODEL_REGISTRIES.length) {
      this.wildlifeRegistrySyncCount = REGISTERED_PLANET_MODEL_REGISTRIES.length;
      for (let ri = 0; ri < REGISTERED_PLANET_MODEL_REGISTRIES.length; ri++) {
        const reg = REGISTERED_PLANET_MODEL_REGISTRIES[ri];
        if (!reg.createSurfaceWildlifeController) continue;
        const ctrl = reg.createSurfaceWildlifeController();
        if (ctrl && !this.wildlifeControllers.has(ctrl.planetId)) {
          this.wildlifeControllers.set(ctrl.planetId, ctrl);
          this.wildlifeControllerList.push(ctrl);
          this.root.add(ctrl.root);
        } else if (ctrl) {
          ctrl.dispose();
        }
      }
    }
    if (this.wildlifeControllerList.length > 0) {
      const anchorGx = Math.round((camX - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE);
      const anchorGz = Math.round((camZ - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE);
      for (let wi = 0; wi < this.wildlifeControllerList.length; wi++) {
        const ctrl = this.wildlifeControllerList[wi];
        const showWildlife = visible && !isSpacePlatform && lod.showSausageDogs && engine.surfaceId === ctrl.planetId;
        ctrl.sync(
          timeSec,
          showWildlife,
          anchorGx,
          anchorGz,
          camX,
          camZ,
          this.wildlifeIsLiquidCb,
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z,
          CAPYTORIO_TILE_SIZE
        );
      }
    }

    // 1f. Pooled Red & Green Circuit Wire LineSegments (rebuilt only on wire/topology change)
    const wires = engine.circuitNetwork.wires;
    const showWires = lod.showCircuitWires && wires.length > 0;
    this.circuitRedLines.visible = showWires;
    this.circuitGreenLines.visible = showWires;
    if (
      showWires &&
      (wires.length !== this.lastCircuitWireCount || engine.topologyRevision !== this.lastCircuitTopoRev)
    ) {
      this.lastCircuitWireCount = wires.length;
      this.lastCircuitTopoRev = engine.topologyRevision;
      this.circuitMachinePosScratch.clear();
      for (const m of engine.machines.values()) {
        const fp = engine.getMachineFootprint(m);
        this.circuitMachinePosScratch.set(m.id, {
          x: (m.gx + (fp.width - 1) * 0.5) * CAPYTORIO_TILE_SIZE,
          z: (m.gz + (fp.height - 1) * 0.5) * CAPYTORIO_TILE_SIZE,
        });
      }
      let redVerts = 0;
      let greenVerts = 0;
      for (let wi = 0; wi < wires.length; wi++) {
        const w = wires[wi];
        const a = this.circuitMachinePosScratch.get(w.machineIdA);
        const b = this.circuitMachinePosScratch.get(w.machineIdB);
        if (!a || !b) continue;
        if (w.color === 'red' && redVerts + 2 <= 4096) {
          const base = redVerts * 3;
          this.circuitRedPositions[base] = a.x - 0.14;
          this.circuitRedPositions[base + 1] = 1.28;
          this.circuitRedPositions[base + 2] = a.z;
          this.circuitRedPositions[base + 3] = b.x - 0.14;
          this.circuitRedPositions[base + 4] = 1.28;
          this.circuitRedPositions[base + 5] = b.z;
          redVerts += 2;
        } else if (w.color === 'green' && greenVerts + 2 <= 4096) {
          const base = greenVerts * 3;
          this.circuitGreenPositions[base] = a.x + 0.14;
          this.circuitGreenPositions[base + 1] = 1.22;
          this.circuitGreenPositions[base + 2] = a.z;
          this.circuitGreenPositions[base + 3] = b.x + 0.14;
          this.circuitGreenPositions[base + 4] = 1.22;
          this.circuitGreenPositions[base + 5] = b.z;
          greenVerts += 2;
        }
      }
      const rGeo = this.circuitRedLines.geometry;
      rGeo.setDrawRange(0, redVerts);
      (rGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      const gGeo = this.circuitGreenLines.geometry;
      gGeo.setDrawRange(0, greenVerts);
      (gGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    profSubStart('capy_sync_terrain_props');
    // Close-range tile-exact 128x128 3D groundDeck & animated waterDeck (10 m - 340 m),
    // seamlessly handing off to Ring 0's 1-tile-per-pixel GPU clipmap right underneath.
    // waterDeck relies on groundDeck's depth buffer to mask tucked dry-land vertices (-8 m),
    // so waterDeck MUST fade out and hide before groundDeck disables depthWrite.
    const deckAlpha = lod.groundDeckAlpha;
    const showGroundDeck = !isSpacePlatform && deckAlpha > 0.015;
    const deckDepthWrites = deckAlpha >= 0.985;
    const waterAlpha = deckDepthWrites ? lod.waterDeckAlpha : 0;
    const showWaterDeck = !isSpacePlatform && showGroundDeck && deckDepthWrites && waterAlpha > 0.01;
    this.groundDeck.visible = showGroundDeck;
    this.waterDeck.visible = showWaterDeck;
    this.groundEdgeStrip.visible = false;
    this.applyLandingPadDeployTransform(!isSpacePlatform && altitudeRadius <= 1_800);
    let activeDeckSnapGx = 0;
    let activeDeckSnapGz = 0;
    let activeDeckHalfTiles = 0;
    if (showGroundDeck) {
      const wantTransparent = deckAlpha < 0.995;
      if (this.deckMat.transparent !== wantTransparent) {
        this.deckMat.transparent = wantTransparent;
        this.deckMat.needsUpdate = true;
      }
      this.deckMat.opacity = deckAlpha;
      this.deckMat.depthWrite = deckDepthWrites;
      if (showWaterDeck) {
        this.waterMat.opacity = this.waterMatBaseOpacity * waterAlpha;
      }

      // Keep 3D groundDeck strictly crisp (lodStep 1..2 only); distant vistas use mipmapped clipmap rings!
      const lodStep = lod.groundDeckLodStep;
      const snapTiles = Math.max(8, 8 * lodStep);
      const rawCenterGx = (camX - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE;
      const rawCenterGz = (camZ - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE;
      // Hysteresis: keep the current snap until the camera drifts > 0.75 * snapTiles from it,
      // avoiding rebuild ping-pong when hovering on a half-snap boundary (deck half-width is 64 tiles).
      let snapGx = this.lastDeckSnapGx;
      let snapGz = this.lastDeckSnapGz;
      const deckHyst = snapTiles * 0.75;
      if (
        lodStep !== this.lastDeckLodStep ||
        !Number.isFinite(snapGx) ||
        !Number.isFinite(snapGz) ||
        Math.abs(rawCenterGx - snapGx) > deckHyst ||
        Math.abs(rawCenterGz - snapGz) > deckHyst
      ) {
        snapGx = Math.round(rawCenterGx / snapTiles) * snapTiles;
        snapGz = Math.round(rawCenterGz / snapTiles) * snapTiles;
      }

      const curMapGenRev = getCapytorioMapGenRevision();
      const curGroundHeightRev = engine.groundHeightRevision;
      const deckFullDirty =
        snapGx !== this.lastDeckSnapGx ||
        snapGz !== this.lastDeckSnapGz ||
        lodStep !== this.lastDeckLodStep ||
        curMapGenRev !== this.lastDeckMapGenRev ||
        engine.clearedCliffsRev !== this.lastDeckClearedCliffsRev;
      const deckHeightDirty =
        !deckFullDirty &&
        curGroundHeightRev !== this.lastDeckGroundHeightRev &&
        (this.lastDeckGroundHeightRev < 0 ||
          timeSec - this.lastDeckGroundRebuildTimeSec >= 0.35);
      if (deckFullDirty || deckHeightDirty) {
        profCount('deck_rebuilds');
        this.lastDeckGroundHeightRev = curGroundHeightRev;
        this.lastDeckClearedCliffsRev = engine.clearedCliffsRev;
        this.lastDeckGroundRebuildTimeSec = timeSec;
        this.rebuildTerrainDeckGeometry(engine, snapGx, snapGz, lodStep, deckHeightDirty);
      }

      activeDeckSnapGx = snapGx;
      activeDeckSnapGz = snapGz;
      activeDeckHalfTiles = 64 * lodStep;

      const deckX = capytorioGridToWorldX(snapGx);
      const deckZ = capytorioGridToWorldZ(snapGz);
      this.groundDeck.scale.set(lodStep, 1, lodStep);
      this.groundDeck.position.set(deckX, 0, deckZ);
      this.waterDeck.scale.set(lodStep, 1, lodStep);
      this.waterDeck.position.set(deckX, 0, deckZ);

      if (this.waterTex) {
        const rep = 36 * lodStep;
        if (this.waterTex.repeat.x !== rep) {
          this.waterTex.repeat.set(rep, rep);
        }
        this.waterTex.offset.set((timeSec * 0.042) % 1, (timeSec * 0.026) % 1);
      }
    }

    const subPixelShrink = lod.proxyScale;

    // 2. Progressive 3D tree & ore visibility (trunks/crystals cull cleanly at regional altitude,
    // canopies/plates stay visible mid-range, and baked clipmap rings carry forests/ores to orbit!)
    const showAny3dProps = !isSpacePlatform && (lod.showDetailedTrees || lod.showCanopyOnlyTrees);

    const wantTreeShadows = lod.showTreeShadows;
    if (this.treeTrunkInstanced.castShadow !== wantTreeShadows) {
      this.treeTrunkInstanced.castShadow = wantTreeShadows;
      this.treeCanopyInstanced.castShadow = wantTreeShadows;
      this.cliffInstanced.castShadow = wantTreeShadows;
      this.cliffCapInstanced.castShadow = wantTreeShadows;
    }

    // Determine visible tile window around camera target & dirty-cache static ore/tree instanced buffers
    const centerGx = Math.round((camX - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE);
    const centerGz = Math.round((camZ - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE);
    const terrainTileRadius = showAny3dProps
      ? computeCapytorioVisibleTileRadius(altitudeRadius, this.adaptiveLod, lod.maxTerrainPropAltitudeM)
      : 0;
    const showTreeFruits = !isSpacePlatform && lod.showTreeFruits;

    const curMapGenRevForProps = getCapytorioMapGenRevision();
    const curPropGroundHeightRev = engine.groundHeightRevision;
    // Hysteresis: only rescan once the camera drifts >= N tiles (Chebyshev) from the last scan center;
    // the scan radius below is padded by N so no pop-in occurs. Radius/topology/mapgen/tier/pit height still force a rescan.
    const propsCenterDrifted =
      terrainTileRadius > 0 &&
      (!Number.isFinite(this.lastTerrainCenterGx) ||
        !Number.isFinite(this.lastTerrainCenterGz) ||
        Math.abs(centerGx - this.lastTerrainCenterGx) >= PROP_RESCAN_HYSTERESIS_TILES ||
        Math.abs(centerGz - this.lastTerrainCenterGz) >= PROP_RESCAN_HYSTERESIS_TILES);
    const terrainFullDirty =
      propsCenterDrifted ||
      terrainTileRadius !== this.lastTerrainRadius ||
      engine.topologyRevision !== this.lastTerrainTopoRev ||
      curMapGenRevForProps !== this.lastTerrainMapGenRev ||
      engine.clearedCliffsRev !== this.lastTerrainClearedCliffsRev ||
      this.adaptiveLod.qualityTier !== this.lastTerrainQualityTier ||
      showTreeFruits !== this.lastTerrainFruitsEnabled ||
      Math.abs(subPixelShrink - this.lastTerrainSubPixel) > 0.005;
    const propHeightDirty =
      !terrainFullDirty &&
      curPropGroundHeightRev !== this.lastTerrainGroundHeightRev &&
      (this.lastTerrainGroundHeightRev < 0 ||
        timeSec - this.lastTerrainGroundRebuildTimeSec >= 1.5);

    if (propHeightDirty && this.cachedOrePropCount > 0) {
      // Fast ore-only height refresh: only ore plates & crystals shift during quarry excavation;
      // trees & cliffs stay untouched, avoiding a 25,000-tile full terrain rescan!
      profCount('props_rebuilds');
      this.lastTerrainGroundHeightRev = curPropGroundHeightRev;
      this.lastTerrainGroundRebuildTimeSec = timeSec;
      let oreCount = 0;
      for (let oi = 0; oi < this.cachedOrePropCount; oi++) {
        const gx = this.cachedOrePropGx[oi];
        const gz = this.cachedOrePropGz[oi];
        const res = engine.getResourceAt(gx, gz);
        if (!res) continue;
        const wx = capytorioGridToWorldX(gx);
        const wz = capytorioGridToWorldZ(gz);
        const h = hashTile(gx, gz);
        const groundY = engine.getTileGroundHeightAt(gx, gz);
        const meta = getCapytorioItemMeta(res.resource);
        const isOil = res.resource === 'crude_oil';
        const isUranium = res.resource === 'uranium_ore';
        const depState = engine.getOreTileDepletionStateInto(gx, gz, _oreDepletionScratch);
        const remVisual = isOil ? 1.0 : 0.42 + 0.58 * depState.remFrac;
        const richnessFactor = isOil
          ? 1.0
          : Math.max(0.56, Math.min(1.18, 0.50 + Math.sqrt(Math.max(0, res.richness) / 1600) * 0.54));
        const tileJitterX = isOil ? 0 : (h - 0.5) * 0.34;
        const tileJitterZ = isOil ? 0 : (((h * 11) % 1) - 0.5) * 0.34;

        _dummy.position.set(wx + tileJitterX, groundY + (isOil ? 0.032 : 0.025), wz + tileJitterZ);
        _dummy.rotation.set(0, h * Math.PI * 2, 0);
        if (isOil) {
          _dummy.scale.set(1.22 * subPixelShrink, 0.75 * subPixelShrink, 1.22 * subPixelShrink);
        } else {
          const plateS = richnessFactor * (0.94 + h * 0.16) * subPixelShrink;
          _dummy.scale.set(plateS, (0.7 + 0.6 * remVisual) * subPixelShrink, plateS);
        }
        _dummy.updateMatrix();
        this.orePlateInstanced.setMatrixAt(oreCount, _dummy.matrix);
        if (isOil) {
          _color.setHex(0x140b1c);
        } else if (isUranium) {
          _color.setHex(0x15803d);
        } else {
          _color.setHex(meta.colorHex).multiplyScalar(0.55);
        }
        this.orePlateInstanced.setColorAt(oreCount, _color);

        const miner = engine.getMachineAt(gx, gz);
        const hasDrill = miner?.type === 'drill';
        if (isOil) {
          const oilScale = (hasDrill ? 0.42 : 0.76 + h * 0.28) * subPixelShrink;
          _dummy.position.set(wx, groundY + (hasDrill ? 0.06 : 0.09), wz);
          _dummy.rotation.set(0, h * 6.28, 0);
          _dummy.scale.set(oilScale * 1.45, oilScale * 0.28, oilScale * 1.45);
          _dummy.updateMatrix();
          this.oreCrystalInstanced.setMatrixAt(oreCount, _dummy.matrix);
          _color.setHex(0x4c1d95);
          this.oreCrystalInstanced.setColorAt(oreCount, _color);
        } else {
          const crystalScale =
            (hasDrill ? 0.34 : (0.62 + h * 0.38) * richnessFactor) * remVisual * subPixelShrink;
          _dummy.position.set(
            wx + tileJitterX + (h - 0.5) * 0.34,
            groundY + (hasDrill ? 0.04 : 0.20 * crystalScale),
            wz + tileJitterZ + (((h * 7) % 1) - 0.5) * 0.34
          );
          _dummy.rotation.set(h * 1.1, h * 5.2, h * 0.7);
          _dummy.scale.setScalar(crystalScale);
          _dummy.updateMatrix();
          this.oreCrystalInstanced.setMatrixAt(oreCount, _dummy.matrix);
          _color.setHex(isUranium ? 0x4ade80 : meta.colorHex);
          this.oreCrystalInstanced.setColorAt(oreCount, _color);
        }
        this.cachedOrePropGx[oreCount] = gx;
        this.cachedOrePropGz[oreCount] = gz;
        oreCount++;
      }
      this.cachedOrePropCount = oreCount;
      this.orePlateInstanced.count = oreCount;
      this.orePlateInstanced.instanceMatrix.needsUpdate = true;
      if (this.orePlateInstanced.instanceColor) this.orePlateInstanced.instanceColor.needsUpdate = true;
      this.oreCrystalInstanced.count = oreCount;
      this.oreCrystalInstanced.instanceMatrix.needsUpdate = true;
      if (this.oreCrystalInstanced.instanceColor) this.oreCrystalInstanced.instanceColor.needsUpdate = true;
    } else if (propHeightDirty) {
      this.lastTerrainGroundHeightRev = curPropGroundHeightRev;
      this.lastTerrainGroundRebuildTimeSec = timeSec;
    }

    if (terrainFullDirty || this.propScanPending) {
      profCount('props_rebuilds');
      if (terrainFullDirty) {
        this.lastTerrainCenterGx = centerGx;
        this.lastTerrainCenterGz = centerGz;
        this.lastTerrainRadius = terrainTileRadius;
        this.lastTerrainTopoRev = engine.topologyRevision;
        this.lastTerrainMapGenRev = curMapGenRevForProps;
        this.lastTerrainClearedCliffsRev = engine.clearedCliffsRev;
        this.lastTerrainGroundHeightRev = curPropGroundHeightRev;
        this.lastTerrainGroundRebuildTimeSec = timeSec;
        this.lastTerrainQualityTier = this.adaptiveLod.qualityTier;
        this.lastTerrainFruitsEnabled = showTreeFruits;
        this.lastTerrainSubPixel = subPixelShrink;
      }

      const activeCenterGx = this.lastTerrainCenterGx;
      const activeCenterGz = this.lastTerrainCenterGz;
      const activeRadius = this.lastTerrainRadius;
      const scanTileRadius =
        activeRadius > 0 ? activeRadius + PROP_RESCAN_HYSTERESIS_TILES : 0;

      const maxOres = Math.min(MAX_ORE_INSTANCES, this.adaptiveLod.maxOreBudget);
      const maxTrees = Math.min(MAX_TREE_INSTANCES, this.adaptiveLod.maxTreeBudget);
      let oreCount = 0;
      let treeCount = 0;
      let orangeCount = 0;
      let bakedThisFrame = 0;
      let hadDeferredPropChunks = false;

      if (scanTileRadius > 0) {
        const minTileX = activeCenterGx - scanTileRadius;
        const maxTileX = activeCenterGx + scanTileRadius;
        const minTileZ = activeCenterGz - scanTileRadius;
        const maxTileZ = activeCenterGz + scanTileRadius;
        const minCx = Math.floor(minTileX / PROP_CHUNK_SIZE);
        const maxCx = Math.floor(maxTileX / PROP_CHUNK_SIZE);
        const minCz = Math.floor(minTileZ / PROP_CHUNK_SIZE);
        const maxCz = Math.floor(maxTileZ / PROP_CHUNK_SIZE);
        const centerCx = Math.floor(activeCenterGx / PROP_CHUNK_SIZE);
        const centerCz = Math.floor(activeCenterGz / PROP_CHUNK_SIZE);
        const maxChunkRing = Math.max(
          centerCx - minCx,
          maxCx - centerCx,
          centerCz - minCz,
          maxCz - centerCz
        );
        const surfaceId = engine.surfaceId;
        const curTopoRev = engine.topologyRevision;
        const curCliffRev = engine.clearedCliffsRev;
        const propStartMs = hasViewFrustum ? performance.now() : 0;

        const processPropChunk = (cx: number, cz: number): void => {
          if (cx < minCx || cx > maxCx || cz < minCz || cz > maxCz) return;
          if (oreCount >= maxOres && treeCount >= maxTrees) return;

          const chunkKey = (cx + 32768) * 65536 + (cz + 32768);
          let chunk = this.propChunkCache.get(chunkKey);
          const isValid =
            chunk !== undefined &&
            chunk.surfaceId === surfaceId &&
            chunk.mapGenRev === curMapGenRevForProps &&
            chunk.clearedCliffsRev === curCliffRev &&
            chunk.topoRev === curTopoRev &&
            (chunk.oreCount === 0 || chunk.groundHeightRev === curPropGroundHeightRev);

          if (!isValid) {
            if (
              hasViewFrustum &&
              (bakedThisFrame >= PROP_BAKE_MAX_CHUNKS_PER_FRAME ||
                (bakedThisFrame > 0 && performance.now() - propStartMs >= PROP_BAKE_BUDGET_MS))
            ) {
              hadDeferredPropChunks = true;
              // Keep emitting the previous same-surface/same-seed chunk while its re-bake is queued
              // so placing a machine or mining ore never flashes surrounding trees/ores out of view.
              if (
                chunk === undefined ||
                chunk.surfaceId !== surfaceId ||
                chunk.mapGenRev !== curMapGenRevForProps
              ) {
                return;
              }
            } else {
              chunk = this.bakePropChunk(
                engine,
                cx,
                cz,
                surfaceId,
                curMapGenRevForProps,
                curTopoRev,
                curCliffRev,
                curPropGroundHeightRev
              );
              this.propChunkCache.delete(chunkKey);
              this.propChunkCache.set(chunkKey, chunk);
              if (this.propChunkCache.size > MAX_CACHED_PROP_CHUNKS) {
                const oldestKey = this.propChunkCache.keys().next().value;
                if (oldestKey !== undefined) {
                  this.propChunkCache.delete(oldestKey);
                }
              }
              bakedThisFrame++;
            }
          } else if (chunk !== undefined) {
            // Refresh LRU recency on hit
            this.propChunkCache.delete(chunkKey);
            this.propChunkCache.set(chunkKey, chunk);
          }

          if (!chunk) return;

          // Emit cached ores in chunk
          const cOreCount = chunk.oreCount;
          if (cOreCount > 0 && oreCount < maxOres) {
            const oGx = chunk.oreGx;
            const oGz = chunk.oreGz;
            const oWx = chunk.oreWx;
            const oWz = chunk.oreWz;
            const oY = chunk.oreGroundY;
            const oH = chunk.oreHash;
            const oKind = chunk.oreKind;
            const oRich = chunk.oreRichness;
            const oRem = chunk.oreRemVisual;
            const oDrill = chunk.oreHasDrill;
            const oPlateHex = chunk.orePlateHex;
            const oCrystalHex = chunk.oreCrystalHex;
            for (let i = 0; i < cOreCount && oreCount < maxOres; i++) {
              const gx = oGx[i];
              const gz = oGz[i];
              if (gx < minTileX || gx > maxTileX || gz < minTileZ || gz > maxTileZ) continue;
              const wx = oWx[i];
              const wz = oWz[i];
              const groundY = oY[i];
              const h = oH[i];
              const isOil = oKind[i] === 1;
              const remVisual = oRem[i];
              const richnessFactor = oRich[i];
              const hasDrill = oDrill[i] === 1;
              const tileJitterX = isOil ? 0 : (h - 0.5) * 0.34;
              const tileJitterZ = isOil ? 0 : (((h * 11) % 1) - 0.5) * 0.34;

              _dummy.position.set(
                wx + tileJitterX,
                groundY + (isOil ? 0.032 : 0.025),
                wz + tileJitterZ
              );
              _dummy.rotation.set(0, h * Math.PI * 2, 0);
              if (isOil) {
                _dummy.scale.set(
                  1.22 * subPixelShrink,
                  0.75 * subPixelShrink,
                  1.22 * subPixelShrink
                );
              } else {
                const plateS = richnessFactor * (0.94 + h * 0.16) * subPixelShrink;
                _dummy.scale.set(plateS, (0.7 + 0.6 * remVisual) * subPixelShrink, plateS);
              }
              _dummy.updateMatrix();
              this.orePlateInstanced.setMatrixAt(oreCount, _dummy.matrix);
              _color.setHex(oPlateHex[i]);
              this.orePlateInstanced.setColorAt(oreCount, _color);

              if (isOil) {
                const oilScale = (hasDrill ? 0.42 : 0.76 + h * 0.28) * subPixelShrink;
                _dummy.position.set(wx, groundY + (hasDrill ? 0.06 : 0.09), wz);
                _dummy.rotation.set(0, h * 6.28, 0);
                _dummy.scale.set(oilScale * 1.45, oilScale * 0.28, oilScale * 1.45);
                _dummy.updateMatrix();
                this.oreCrystalInstanced.setMatrixAt(oreCount, _dummy.matrix);
                _color.setHex(oCrystalHex[i]);
                this.oreCrystalInstanced.setColorAt(oreCount, _color);
              } else {
                const crystalScale =
                  (hasDrill ? 0.34 : (0.62 + h * 0.38) * richnessFactor) *
                  remVisual *
                  subPixelShrink;
                _dummy.position.set(
                  wx + tileJitterX + (h - 0.5) * 0.34,
                  groundY + (hasDrill ? 0.04 : 0.20 * crystalScale),
                  wz + tileJitterZ + (((h * 7) % 1) - 0.5) * 0.34
                );
                _dummy.rotation.set(h * 1.1, h * 5.2, h * 0.7);
                _dummy.scale.setScalar(crystalScale);
                _dummy.updateMatrix();
                this.oreCrystalInstanced.setMatrixAt(oreCount, _dummy.matrix);
                _color.setHex(oCrystalHex[i]);
                this.oreCrystalInstanced.setColorAt(oreCount, _color);
              }

              this.cachedOrePropGx[oreCount] = gx;
              this.cachedOrePropGz[oreCount] = gz;
              oreCount++;
            }
          }

          // Emit cached trees in chunk
          const cTreeCount = chunk.treeCount;
          if (cTreeCount > 0 && treeCount < maxTrees) {
            const tGx = chunk.treeGx;
            const tGz = chunk.treeGz;
            const tX = chunk.treeX;
            const tY = chunk.treeY;
            const tZ = chunk.treeZ;
            const tScaleBase = chunk.treeScaleBase;
            const tH = chunk.treeHash;
            const tStyle = chunk.treeStyle;
            const tCanopyHex = chunk.treeCanopyHex;
            for (let i = 0; i < cTreeCount && treeCount < maxTrees; i++) {
              const gx = tGx[i];
              const gz = tGz[i];
              if (gx < minTileX || gx > maxTileX || gz < minTileZ || gz > maxTileZ) continue;
              const tx = tX[i];
              const treeY = tY[i];
              const tz = tZ[i];
              const h = tH[i];
              const style = tStyle[i];
              const isDry = style === 5;
              const treeScale = tScaleBase[i] * subPixelShrink;

              _dummy.position.set(tx, treeY, tz);
              _dummy.rotation.set(0, h * Math.PI * 2, 0);
              _dummy.scale.set(treeScale, treeScale, treeScale);
              _dummy.updateMatrix();
              this.treeTrunkInstanced.setMatrixAt(treeCount, _dummy.matrix);

              _dummy.position.set(tx, treeY + (isDry ? 1.48 : 1.82) * treeScale, tz);
              _dummy.rotation.set(h * 0.3, h * 6.28, 0);
              if (isDry) {
                _dummy.scale.set(treeScale * 0.52, treeScale * 0.38, treeScale * 0.52);
              } else {
                _dummy.scale.set(treeScale, treeScale * 0.88, treeScale);
              }
              _dummy.updateMatrix();
              this.treeCanopyInstanced.setMatrixAt(treeCount, _dummy.matrix);

              _color.setHex(tCanopyHex[i]);
              this.treeCanopyInstanced.setColorAt(treeCount, _color);

              if (
                showTreeFruits &&
                !isDry &&
                style <= 2 &&
                Math.max(Math.abs(gx - activeCenterGx), Math.abs(gz - activeCenterGz)) <= 36 &&
                orangeCount + 3 <= MAX_TREE_ORANGE_INSTANCES
              ) {
                const bloom01 = computeTreeBloomPhase(gx, gz, timeSec);
                for (let oi = 0; oi < 3; oi++) {
                  const oAngle = h * 6.28 + oi * 2.094;
                  const oRad = 0.84 * treeScale;
                  _dummy.position.set(
                    tx + Math.cos(oAngle) * oRad,
                    treeY + (2.08 + (oi % 2) * 0.22) * treeScale,
                    tz + Math.sin(oAngle) * oRad
                  );
                  _dummy.rotation.set(0, 0, 0);
                  _dummy.scale.setScalar(treeScale);
                  _dummy.updateMatrix();
                  this.treeOrangeInstanced.setMatrixAt(orangeCount, _dummy.matrix);
                  if (bloom01 >= 0.25) {
                    const fAngle = oAngle + 0.95;
                    _dummy.position.set(
                      tx + Math.cos(fAngle) * oRad * 1.04,
                      treeY + (2.28 + (oi % 2) * 0.18) * treeScale,
                      tz + Math.sin(fAngle) * oRad * 1.04
                    );
                    _dummy.scale.setScalar(treeScale * (0.75 + bloom01 * 0.45));
                    _dummy.updateMatrix();
                    this.treeBlossomInstanced.setMatrixAt(orangeCount, _dummy.matrix);
                  } else {
                    _dummy.scale.setScalar(0);
                    _dummy.updateMatrix();
                    this.treeBlossomInstanced.setMatrixAt(orangeCount, _dummy.matrix);
                  }
                  orangeCount++;
                }
              }
              treeCount++;
            }
          }
        };

        // Concentric chunk-ring outward scan so nearest props always fill symmetrically first
        processPropChunk(centerCx, centerCz);
        for (let ring = 1; ring <= maxChunkRing; ring++) {
          if (oreCount >= maxOres && treeCount >= maxTrees) break;
          const rMinX = centerCx - ring;
          const rMaxX = centerCx + ring;
          const rMinZ = centerCz - ring;
          const rMaxZ = centerCz + ring;
          for (let cx = rMinX; cx <= rMaxX; cx++) {
            processPropChunk(cx, rMinZ);
            processPropChunk(cx, rMaxZ);
          }
          for (let cz = rMinZ + 1; cz <= rMaxZ - 1; cz++) {
            processPropChunk(rMinX, cz);
            processPropChunk(rMaxX, cz);
          }
        }
      }

      this.propScanPending = hadDeferredPropChunks;
      this.lastPropChunksBakedCount = bakedThisFrame;
      this.cachedOrePropCount = oreCount;
      this.orePlateInstanced.count = oreCount;
      this.orePlateInstanced.instanceMatrix.needsUpdate = true;
      if (this.orePlateInstanced.instanceColor) this.orePlateInstanced.instanceColor.needsUpdate = true;
      this.oreCrystalInstanced.count = oreCount;
      this.oreCrystalInstanced.instanceMatrix.needsUpdate = true;
      if (this.oreCrystalInstanced.instanceColor) this.oreCrystalInstanced.instanceColor.needsUpdate = true;
      this.treeTrunkInstanced.count = treeCount;
      this.treeTrunkInstanced.instanceMatrix.needsUpdate = true;
      this.treeCanopyInstanced.count = treeCount;
      this.treeCanopyInstanced.instanceMatrix.needsUpdate = true;
      if (this.treeCanopyInstanced.instanceColor) this.treeCanopyInstanced.instanceColor.needsUpdate = true;
      this.treeOrangeInstanced.count = orangeCount;
      this.treeOrangeInstanced.instanceMatrix.needsUpdate = true;
      this.treeBlossomInstanced.count = orangeCount;
      this.treeBlossomInstanced.instanceMatrix.needsUpdate = true;
    } else {
      this.lastPropChunksBakedCount = 0;
    }

    // 2b. Decoupled viewport-wide cliff pass: spans the entire projected camera frustum regardless
    // of tree/ore budgets, FPS quality-tier shrinking, aspect ratio, or tilted oblique pitch.
    const maxCliffAltM = Math.max(CAPYTORIO_CLIFF_MAX_ALTITUDE_M, lod.maxTerrainPropAltitudeM);
    const showCliffs =
      !isSpacePlatform && engine.surfaceId !== 'penguin_world' && altitudeRadius <= maxCliffAltM;
    if (showCliffs) {
      computeCapytorioCliffFrustumBounds(
        camX,
        camZ,
        CAPYTORIO_WORLD_ORIGIN_X,
        CAPYTORIO_WORLD_ORIGIN_Z,
        CAPYTORIO_TILE_SIZE,
        altitudeRadius,
        fovDeg,
        safeAspect,
        cameraQuat,
        _cliffViewBoundsScratch
      );
      const cliffWindowMissed =
        _cliffViewBoundsScratch.minGx < this.lastCliffMinGx ||
        _cliffViewBoundsScratch.maxGx > this.lastCliffMaxGx ||
        _cliffViewBoundsScratch.minGz < this.lastCliffMinGz ||
        _cliffViewBoundsScratch.maxGz > this.lastCliffMaxGz;
      const cliffSurface = engine.surfaceId;
      const cliffDirty =
        cliffWindowMissed ||
        engine.clearedCliffsRev !== this.lastCliffClearedCliffsRev ||
        curMapGenRevForProps !== this.lastCliffMapGenRev ||
        cliffSurface !== this.lastCliffSurfaceId ||
        Math.abs(subPixelShrink - this.lastCliffSubPixel) > 0.005 ||
        showGroundDeck !== this.lastCliffShowDeck ||
        (showGroundDeck &&
          (activeDeckSnapGx !== this.lastCliffDeckSnapGx ||
            activeDeckSnapGz !== this.lastCliffDeckSnapGz ||
            activeDeckHalfTiles !== this.lastCliffDeckHalfTiles));

      if (cliffDirty || this.cliffScanPending) {
        const buildMinGx = cliffDirty
          ? _cliffViewBoundsScratch.minGx - CLIFF_SCAN_HYSTERESIS_TILES
          : this.lastCliffMinGx;
        const buildMaxGx = cliffDirty
          ? _cliffViewBoundsScratch.maxGx + CLIFF_SCAN_HYSTERESIS_TILES
          : this.lastCliffMaxGx;
        const buildMinGz = cliffDirty
          ? _cliffViewBoundsScratch.minGz - CLIFF_SCAN_HYSTERESIS_TILES
          : this.lastCliffMinGz;
        const buildMaxGz = cliffDirty
          ? _cliffViewBoundsScratch.maxGz + CLIFF_SCAN_HYSTERESIS_TILES
          : this.lastCliffMaxGz;
        if (cliffDirty) {
          this.lastCliffMinGx = buildMinGx;
          this.lastCliffMaxGx = buildMaxGx;
          this.lastCliffMinGz = buildMinGz;
          this.lastCliffMaxGz = buildMaxGz;
          this.lastCliffClearedCliffsRev = engine.clearedCliffsRev;
          this.lastCliffMapGenRev = curMapGenRevForProps;
          this.lastCliffSurfaceId = cliffSurface;
          this.lastCliffSubPixel = subPixelShrink;
          this.lastCliffShowDeck = showGroundDeck;
          this.lastCliffDeckSnapGx = activeDeckSnapGx;
          this.lastCliffDeckSnapGz = activeDeckSnapGz;
          this.lastCliffDeckHalfTiles = activeDeckHalfTiles;
        }

        const cliffTintBase =
          cliffSurface === 'lava_world'
            ? 0x3f3738
            : cliffSurface === 'swamp_world'
              ? 0x54634b
              : cliffSurface === 'zappy_world'
                ? 0x9c593e
                : 0x8a7964;
        const cliffTintAlt =
          cliffSurface === 'lava_world'
            ? 0x52413d
            : cliffSurface === 'swamp_world'
              ? 0x627354
              : cliffSurface === 'zappy_world'
                ? 0xb56b49
                : 0x9e8a71;
        const cliffScreeTint =
          cliffSurface === 'lava_world'
            ? 0x352e30
            : cliffSurface === 'swamp_world'
              ? 0x485440
              : cliffSurface === 'zappy_world'
                ? 0x874d36
                : 0x756654;

        let cliffCount = 0;
        let cliffCapCount = 0;
        let cliffScreeCount = 0;

        const minChunkX = Math.floor(buildMinGx / 32);
        const maxChunkX = Math.floor(buildMaxGx / 32);
        const minChunkZ = Math.floor(buildMinGz / 32);
        const maxChunkZ = Math.floor(buildMaxGz / 32);
        const totalWindowChunks = (maxChunkX - minChunkX + 1) * (maxChunkZ - minChunkZ + 1);
        const useTimeBudget = hasViewFrustum && totalWindowChunks > 64;
        const cliffStartMs = useTimeBudget ? performance.now() : 0;
        let generatedUncachedChunks = 0;
        let hadDeferredChunks = false;

        const scanCliffChunk = (cx: number, cz: number): void => {
          if (cliffCount >= MAX_DYNAMIC_CLIFF_CAPACITY) return;
          if (cx < minChunkX || cx > maxChunkX || cz < minChunkZ || cz > maxChunkZ) return;
          let cliffIndices = tryGetCachedCapytorioChunkCliffTileIndices(cx, cz);
          if (cliffIndices === null) {
            if (
              useTimeBudget &&
              generatedUncachedChunks >= 2 &&
              performance.now() - cliffStartMs >= 3.5
            ) {
              hadDeferredChunks = true;
              return;
            }
            cliffIndices = getCapytorioChunkCliffTileIndices(cx, cz);
            generatedUncachedChunks++;
          }
          if (cliffIndices.length === 0) return;
          const baseGx = cx * 32;
          const baseGz = cz * 32;
          for (let ci = 0; ci < cliffIndices.length; ci++) {
            const localIdx = cliffIndices[ci];
            const gx = baseGx + (localIdx & 31);
            const gz = baseGz + (localIdx >> 5);
            if (gx < buildMinGx || gx > buildMaxGx || gz < buildMinGz || gz > buildMaxGz) continue;
            const wx = capytorioGridToWorldX(gx);
            if (wx < 504) continue; // Keep Forest Island ocean shelf clean
            const cliffCode = engine.getCliffCodeAt(gx, gz);
            if (cliffCode <= 0) continue;

            // Orient cliff wall directly from Factorio's exact CliffOrientation (1..20 -> high-to-low normal)
            const [fnx, fnz] = getFactorioCliffOutwardNormal(cliffCode);
            const downStepX = Math.round(fnx);
            const downStepZ = Math.round(fnz);
            const downNeighborIsCliff = engine.hasCliffAt(gx + downStepX, gz + downStepZ);
            const cardinalDownBlocked =
              downStepX !== 0 &&
              downStepZ !== 0 &&
              engine.hasCliffAt(gx + downStepX, gz) &&
              engine.hasCliffAt(gx, gz + downStepZ);
            const isFrontEscarpmentTile = !downNeighborIsCliff && !cardinalDownBlocked;
            if (!isFrontEscarpmentTile) continue;

            if (cliffCount >= this.cliffInstanced.instanceMatrix.count) {
              if (cliffCount >= MAX_DYNAMIC_CLIFF_CAPACITY) break;
              this.cliffInstanced = this.growInstancedPool(
                this.cliffInstanced,
                cliffCount + 1,
                cliffCount,
                MAX_DYNAMIC_CLIFF_CAPACITY,
                true,
                false
              );
            }

            const wz = capytorioGridToWorldZ(gz);
            const h = hashTile(gx, gz);
            const groundY = engine.getTileGroundHeightAt(gx, gz);
            const faceYaw = Math.atan2(fnx, fnz) + (h - 0.5) * 0.18;

            // Measure lower valley height immediately downhill of the contour (or lowest adjacent tile)
            const downTileY = engine.getTileGroundHeightAt(gx + downStepX, gz + downStepZ);
            const minNbY = Math.min(
              downTileY,
              engine.getTileGroundHeightAt(gx + 1, gz),
              engine.getTileGroundHeightAt(gx - 1, gz),
              engine.getTileGroundHeightAt(gx, gz + 1),
              engine.getTileGroundHeightAt(gx, gz - 1),
              groundY - 2.6
            );
            let cliffBaseY = Math.min(groundY - 2.2, minNbY - 0.34);
            // Outside 3D groundDeck, Ring 0 clipmap sits flat at y = 0, so extend cliff skirt down cleanly
            if (
              !showGroundDeck ||
              Math.abs(gx - activeDeckSnapGx) >= activeDeckHalfTiles ||
              Math.abs(gz - activeDeckSnapGz) >= activeDeckHalfTiles
            ) {
              cliffBaseY = Math.min(cliffBaseY, -0.35);
            }
            const cliffTopY = groundY - 0.04 + ((h * 5) % 1) * 0.12;
            const cliffSpanY = Math.max(1.95, cliffTopY - cliffBaseY);

            // Project chiseled stratified rock wall along the exposed downhill contour face
            const pushOut = CAPYTORIO_TILE_SIZE * (0.20 + h * 0.06);
            const sx = (1.18 + h * 0.22) * subPixelShrink;
            const sz = (1.08 + ((h * 3) % 1) * 0.18) * subPixelShrink;

            _dummy.position.set(wx + fnx * pushOut, cliffBaseY, wz + fnz * pushOut);
            _dummy.rotation.set(0, faceYaw, 0);
            _dummy.scale.set(sx, cliffSpanY * subPixelShrink, sz);
            _dummy.updateMatrix();
            this.cliffInstanced.setMatrixAt(cliffCount, _dummy.matrix);
            _color.setHex(h < 0.5 ? cliffTintBase : cliffTintAlt);
            this.cliffInstanced.setColorAt(cliffCount, _color);
            cliffCount++;

            // Tucked craggy rim stones strictly hugging the cliff drop-off shoulder (never behind on grass)
            if (h > 0.28 && cliffCapCount < MAX_DYNAMIC_CLIFF_CAPACITY) {
              if (cliffCapCount >= this.cliffCapInstanced.instanceMatrix.count) {
                this.cliffCapInstanced = this.growInstancedPool(
                  this.cliffCapInstanced,
                  cliffCapCount + 1,
                  cliffCapCount,
                  MAX_DYNAMIC_CLIFF_CAPACITY,
                  true,
                  false
                );
              }
              const rimPush = CAPYTORIO_TILE_SIZE * (0.28 + ((h * 7) % 1) * 0.08);
              const cragS = (0.58 + h * 0.28) * subPixelShrink;
              _dummy.position.set(wx + fnx * rimPush, cliffTopY - 0.34, wz + fnz * rimPush);
              _dummy.rotation.set(
                (h - 0.5) * 0.12,
                faceYaw + (h - 0.5) * 0.9,
                (((h * 13) % 1) - 0.5) * 0.12
              );
              _dummy.scale.set(
                cragS * (0.95 + ((h * 3) % 1) * 0.22),
                cragS * (0.68 + ((h * 11) % 1) * 0.32),
                cragS * (0.86 + h * 0.20)
              );
              _dummy.updateMatrix();
              this.cliffCapInstanced.setMatrixAt(cliffCapCount, _dummy.matrix);
              _color.setHex(h < 0.45 ? cliffTintAlt : cliffTintBase);
              this.cliffCapInstanced.setColorAt(cliffCapCount, _color);
              cliffCapCount++;
            }

            // Fallen angular talus scree & boulders nestled at the foot of nearby cliff faces
            const distFromCamTiles = Math.max(Math.abs(gx - centerGx), Math.abs(gz - centerGz));
            if (distFromCamTiles <= 96 && cliffScreeCount < MAX_DYNAMIC_CLIFF_SCREE_CAPACITY) {
              if (cliffScreeCount >= this.cliffScreeInstanced.instanceMatrix.count) {
                this.cliffScreeInstanced = this.growInstancedPool(
                  this.cliffScreeInstanced,
                  cliffScreeCount + 1,
                  cliffScreeCount,
                  MAX_DYNAMIC_CLIFF_SCREE_CAPACITY,
                  true,
                  false
                );
              }
              const screeWorldX = wx + fnx * (CAPYTORIO_TILE_SIZE * 0.84);
              const screeWorldZ = wz + fnz * (CAPYTORIO_TILE_SIZE * 0.84);
              const screeY = engine.sampleGroundHeightContinuous(
                gx + fnx * 0.84,
                gz + fnz * 0.84
              );
              const screeS = (0.80 + h * 0.42) * subPixelShrink;
              _dummy.position.set(screeWorldX, screeY - 0.05, screeWorldZ);
              _dummy.rotation.set(0, faceYaw + (h - 0.5) * 1.2, 0);
              _dummy.scale.set(screeS, screeS * (0.80 + ((h * 11) % 1) * 0.34), screeS);
              _dummy.updateMatrix();
              this.cliffScreeInstanced.setMatrixAt(cliffScreeCount, _dummy.matrix);
              _color.setHex(cliffScreeTint);
              this.cliffScreeInstanced.setColorAt(cliffScreeCount, _color);
              cliffScreeCount++;
            }
          }
        };

        // Concentric outward chunk scan so nearest cliffs materialize immediately on frame 1
        const centerChunkX = Math.max(minChunkX, Math.min(maxChunkX, Math.floor(centerGx / 32)));
        const centerChunkZ = Math.max(minChunkZ, Math.min(maxChunkZ, Math.floor(centerGz / 32)));
        const maxChunkRing = Math.max(
          centerChunkX - minChunkX,
          maxChunkX - centerChunkX,
          centerChunkZ - minChunkZ,
          maxChunkZ - centerChunkZ
        );
        scanCliffChunk(centerChunkX, centerChunkZ);
        for (let r = 1; r <= maxChunkRing && cliffCount < MAX_DYNAMIC_CLIFF_CAPACITY; r++) {
          const x0 = centerChunkX - r;
          const x1 = centerChunkX + r;
          const z0 = centerChunkZ - r;
          const z1 = centerChunkZ + r;
          for (let cx = x0; cx <= x1; cx++) {
            scanCliffChunk(cx, z0);
            scanCliffChunk(cx, z1);
          }
          for (let cz = z0 + 1; cz <= z1 - 1; cz++) {
            scanCliffChunk(x0, cz);
            scanCliffChunk(x1, cz);
          }
        }
        this.cliffScanPending = hadDeferredChunks;

        this.cliffInstanced.count = cliffCount;
        this.cliffInstanced.instanceMatrix.needsUpdate = true;
        if (this.cliffInstanced.instanceColor) this.cliffInstanced.instanceColor.needsUpdate = true;
        this.cliffCapInstanced.count = cliffCapCount;
        this.cliffCapInstanced.instanceMatrix.needsUpdate = true;
        if (this.cliffCapInstanced.instanceColor) this.cliffCapInstanced.instanceColor.needsUpdate = true;
        this.cliffScreeInstanced.count = cliffScreeCount;
        this.cliffScreeInstanced.instanceMatrix.needsUpdate = true;
        if (this.cliffScreeInstanced.instanceColor) {
          this.cliffScreeInstanced.instanceColor.needsUpdate = true;
        }
      }
    } else {
      this.cliffScanPending = false;
    }

    // Apply LOD + non-zero instance-count gating after counts are updated so empty terrain pools
    // never compile shaders and mid-altitude LOD hides are never overridden.
    this.treeTrunkInstanced.visible =
      !isSpacePlatform && lod.showDetailedTrees && this.treeTrunkInstanced.count > 0;
    this.treeCanopyInstanced.visible = showAny3dProps && this.treeCanopyInstanced.count > 0;
    this.treeOrangeInstanced.visible = showTreeFruits && this.treeOrangeInstanced.count > 0;
    this.treeBlossomInstanced.visible = showTreeFruits && this.treeBlossomInstanced.count > 0;
    this.orePlateInstanced.visible = showAny3dProps && this.orePlateInstanced.count > 0;
    this.oreCrystalInstanced.visible =
      !isSpacePlatform && lod.showOreCrystals && this.oreCrystalInstanced.count > 0;
    this.cliffInstanced.visible = showCliffs && this.cliffInstanced.count > 0;
    this.cliffCapInstanced.visible = showCliffs && this.cliffCapInstanced.count > 0;
    this.cliffScreeInstanced.visible = showCliffs && lod.showDetailedTrees && this.cliffScreeInstanced.count > 0;

    // Dynamic felled rolling trees (never destroyed on chop; topple, bounce, roll & shed oranges!)
    const fallenTrees = engine.fallenTrees;
    this.fallenTreeTrunkInstanced.visible = showAny3dProps && fallenTrees.length > 0;
    this.fallenTreeCanopyInstanced.visible = showAny3dProps && fallenTrees.length > 0;
    this.fallenTreeOrangeInstanced.visible = showTreeFruits && fallenTrees.length > 0;
    if (showAny3dProps && fallenTrees.length > 0) {
      const maxFallenDist = Math.max(84, (terrainTileRadius + 8) * CAPYTORIO_TILE_SIZE);
      const camLocalX = camX - CAPYTORIO_WORLD_ORIGIN_X;
      const camLocalZ = camZ - CAPYTORIO_WORLD_ORIGIN_Z;
      let fTreeCount = 0;
      let fOrangeCount = 0;
      const maxFallenOranges = MAX_CAPYTORIO_FALLEN_TREES * 4;

      for (let i = 0; i < fallenTrees.length && fTreeCount < MAX_CAPYTORIO_FALLEN_TREES; i++) {
        const ft = fallenTrees[i];
        if (
          Math.abs(ft.lx - camLocalX) > maxFallenDist ||
          Math.abs(ft.lz - camLocalZ) > maxFallenDist
        ) {
          continue;
        }
        const s = ft.treeScale * subPixelShrink;
        const ftGroundY = engine.sampleGroundHeightWorldLocal(ft.lx, ft.lz);

        // Parent frame: T(wx, y, wz) * Ry(fallYaw) * Rx(tipAngle)
        this.fallenTreeParentScratch.position.set(
          CAPYTORIO_WORLD_ORIGIN_X + ft.lx,
          ftGroundY + ft.y,
          CAPYTORIO_WORLD_ORIGIN_Z + ft.lz
        );
        this.fallenTreeParentScratch.rotation.order = 'YXZ';
        this.fallenTreeParentScratch.rotation.set(ft.tipAngle, ft.fallYaw, 0);
        this.fallenTreeParentScratch.scale.setScalar(s);
        this.fallenTreeParentScratch.updateMatrix();

        // Roll frame around trunk's longitudinal +Y axis (zero-slip roll sign: -ft.rollAngle)
        this.fallenTreeRollScratch.position.set(0, 0, 0);
        this.fallenTreeRollScratch.rotation.set(0, -ft.rollAngle, 0);
        this.fallenTreeRollScratch.scale.set(1, 1, 1);
        this.fallenTreeRollScratch.updateMatrix();

        // Trunk world matrix = Parent * Roll
        this.fallenTreeMatScratch.multiplyMatrices(
          this.fallenTreeParentScratch.matrix,
          this.fallenTreeRollScratch.matrix
        );
        this.fallenTreeTrunkInstanced.setMatrixAt(fTreeCount, this.fallenTreeMatScratch);

        // Canopy local transform inside trunk frame
        this.fallenTreeChildScratch.position.set(0, ft.isDry ? 1.48 : 1.82, 0);
        this.fallenTreeChildScratch.rotation.set(0.18, (ft.uid * 1.37) % 6.28, 0);
        if (ft.isDry) {
          this.fallenTreeChildScratch.scale.set(0.52, 0.38, 0.52);
        } else {
          this.fallenTreeChildScratch.scale.set(1.0, 0.88, 1.0);
        }
        this.fallenTreeChildScratch.updateMatrix();
        _dummy.matrix.multiplyMatrices(
          this.fallenTreeMatScratch,
          this.fallenTreeChildScratch.matrix
        );
        this.fallenTreeCanopyInstanced.setMatrixAt(fTreeCount, _dummy.matrix);
        _color.setHex(ft.canopyHex);
        this.fallenTreeCanopyInstanced.setColorAt(fTreeCount, _color);

        // Render any remaining oranges still clinging to the rolling canopy
        if (showTreeFruits && ft.orangesRemaining > 0) {
          for (let oi = 0; oi < ft.orangesRemaining && fOrangeCount < maxFallenOranges; oi++) {
            const oAngle = (ft.uid * 0.91) + oi * 2.094;
            this.fallenTreeChildScratch.position.set(
              Math.cos(oAngle) * 0.84,
              2.06 + (oi % 2) * 0.2,
              Math.sin(oAngle) * 0.84
            );
            this.fallenTreeChildScratch.rotation.set(0, 0, 0);
            this.fallenTreeChildScratch.scale.set(1, 1, 1);
            this.fallenTreeChildScratch.updateMatrix();
            _dummy.matrix.multiplyMatrices(
              this.fallenTreeMatScratch,
              this.fallenTreeChildScratch.matrix
            );
            this.fallenTreeOrangeInstanced.setMatrixAt(fOrangeCount++, _dummy.matrix);
          }
        }

        fTreeCount++;
      }

      this.fallenTreeTrunkInstanced.count = fTreeCount;
      this.fallenTreeTrunkInstanced.instanceMatrix.needsUpdate = true;
      this.fallenTreeCanopyInstanced.count = fTreeCount;
      this.fallenTreeCanopyInstanced.instanceMatrix.needsUpdate = true;
      if (this.fallenTreeCanopyInstanced.instanceColor) {
        this.fallenTreeCanopyInstanced.instanceColor.needsUpdate = true;
      }
      this.fallenTreeOrangeInstanced.count = fOrangeCount;
      this.fallenTreeOrangeInstanced.instanceMatrix.needsUpdate = true;
    } else {
      this.fallenTreeTrunkInstanced.count = 0;
      this.fallenTreeCanopyInstanced.count = 0;
      this.fallenTreeOrangeInstanced.count = 0;
    }
    profSubEnd('capy_sync_terrain_props');

    // Pulse shared active emissive materials & animate Drop-Pod Beacon once per frame (zero allocations)
    this.matGeneratorFireboxActive.emissiveIntensity = 1.55 + Math.sin(timeSec * 8.0) * 0.35;
    this.matFurnaceHearthActive.emissiveIntensity = 1.65 + Math.sin(timeSec * 6.5) * 0.3;
    if (this.beaconOrb) {
      this.beaconOrb.rotation.y = timeSec * 1.15;
      this.beaconOrb.position.y = 1.32 + Math.sin(timeSec * 2.4) * 0.08;
    }
    if (this.beaconDishRing) {
      this.beaconDishRing.rotation.y = timeSec * 0.45;
    }

    // 3. Synchronize belt chevron UV scroll strictly 1:1 with CapytorioFactoryEngine.beltScrollPhase
    profSubStart('capy_sync_machines');
    this.lastBeltScrollPhase = engine.beltScrollPhase;
    for (let t = 0; t < this.beltTrackTextures.length; t++) {
      const tex = this.beltTrackTextures[t];
      if (tex) {
        const tierMult = t === 0 ? 1.0 : t === 1 ? 2.0 : 3.0;
        // Decreasing offset.y scrolls canvas texture forward along -Z / curved tangent at exact item rate
        tex.offset.y = -((this.lastBeltScrollPhase * tierMult) % 1.0);
      }
    }

    let beltChassisCount = 0;
    let beltRailSideCount = 0;
    let beltSideBridgeCount = 0;
    let beltCurvedLeftCount = 0;
    let beltCurvedRightCount = 0;
    let beltBucketCount = 0;
    let beltRampSkirtCount = 0;
    _beltTierCounts[0] = 0;
    _beltTierCounts[1] = 0;
    _beltTierCounts[2] = 0;
    _curvedLeftTierCounts[0] = 0;
    _curvedLeftTierCounts[1] = 0;
    _curvedLeftTierCounts[2] = 0;
    _curvedRightTierCounts[0] = 0;
    _curvedRightTierCounts[1] = 0;
    _curvedRightTierCounts[2] = 0;
    for (let sIdx = 0; sIdx < CAPYTORIO_ITEM_SHAPES.length; sIdx++) {
      _shapeCounts[CAPYTORIO_ITEM_SHAPES[sIdx]] = 0;
    }
    _activeKeysScratch.clear();

    const useDetailedMachines = lod.useDetailedMachines;
    const useDetailedBelts = lod.useDetailedBelts;
    const curBeltGroundHeightRev = engine.groundHeightRevision;
    // Sync per-topology belt curve cache & per-height-revision belt slope cache (zero per-frame recomputation)
    if (
      engine !== this.beltCurveCacheEngine ||
      engine.topologyRevision !== this.beltCurveCacheTopoRev
    ) {
      this.beltCurveCacheEngine = engine;
      this.beltCurveCacheTopoRev = engine.topologyRevision;
      this.beltCurveCache.clear();
    }
    if (
      engine !== this.beltSlopeCacheEngine ||
      engine.topologyRevision !== this.beltSlopeCacheTopoRev ||
      curBeltGroundHeightRev !== this.beltSlopeCacheHeightRev
    ) {
      this.beltSlopeCacheEngine = engine;
      this.beltSlopeCacheTopoRev = engine.topologyRevision;
      this.beltSlopeCacheHeightRev = curBeltGroundHeightRev;
      this.beltSlopeCache.clear();
      this.beltSlopePoolUsed = 0;
    }
    const beltHeightDirty =
      curBeltGroundHeightRev !== this.lastBeltGroundHeightRev &&
      (this.lastBeltGroundHeightRev < 0 ||
        timeSec - this.lastBeltGroundRebuildTimeSec >= 0.45);
    // Always draw the entire player-built factory (no horizontal distance clipping), so belt meshes only
    // rebuild on topology/LOD/scale/ground-height changes rather than on every camera pan!
    const beltsDirty =
      useDetailedBelts !== this.lastUseDetailedBelts ||
      (useDetailedBelts &&
        (engine.topologyRevision !== this.lastBeltTopoRev ||
          beltHeightDirty ||
          Math.abs(subPixelShrink - this.lastBeltSubPixel) > 0.004));
    if (beltsDirty) {
      profCount('belt_rebuilds');
      this.lastUseDetailedBelts = useDetailedBelts;
      this.lastBeltTopoRev = engine.topologyRevision;
      this.lastBeltGroundHeightRev = curBeltGroundHeightRev;
      this.lastBeltGroundRebuildTimeSec = timeSec;
      this.lastBeltSubPixel = subPixelShrink;
    }

    // 3b. Simplified 3D Stepped Industrial Silhouettes — 1 draw call each, with gradual outer-to-inner handoff!
    const transRadiusBand = Number.isFinite(lod.detailTransitionRadiusM)
      ? Math.max(0, Math.round(lod.detailTransitionRadiusM / 12) * 12)
      : Infinity;
    const isInMachineBlendBand = useDetailedMachines && Number.isFinite(transRadiusBand);
    const transRadiusBandSq = isInMachineBlendBand ? transRadiusBand * transRadiusBand : Infinity;
    const useProxyMachines = lod.useProxyMachines || isInMachineBlendBand;
    const useProxyBelts = lod.useProxyBelts;
    const proxyBlendCamDrifted =
      isInMachineBlendBand &&
      (!Number.isFinite(this.lastProxyCamX) ||
        !Number.isFinite(this.lastProxyCamZ) ||
        Math.abs(camX - this.lastProxyCamX) >= 12 ||
        Math.abs(camZ - this.lastProxyCamZ) >= 12);
    const proxyDirty =
      useProxyMachines !== this.lastProxyMachinesOn ||
      useProxyBelts !== this.lastProxyBeltsOn ||
      transRadiusBand !== this.lastProxyTransRadius ||
      proxyBlendCamDrifted ||
      ((useProxyMachines || useProxyBelts) &&
        (engine.topologyRevision !== this.lastProxyTopoRev ||
          Math.abs(subPixelShrink - this.lastProxyScale) > 0.015));

    if (proxyDirty) {
      profCount('proxy_rebuilds');
      this.lastProxyMachinesOn = useProxyMachines;
      this.lastProxyBeltsOn = useProxyBelts;
      this.lastProxyTransRadius = transRadiusBand;
      this.lastProxyCamX = camX;
      this.lastProxyCamZ = camZ;
      this.lastProxyTopoRev = engine.topologyRevision;
      this.lastProxyScale = subPixelShrink;

      let pMachCount = 0;
      let pBeltCount = 0;
      if (useProxyMachines || useProxyBelts) {
        for (const m of engine.machines.values()) {
          const fp = engine.getMachineFootprint(m);
          const wx = capytorioMachineCenterWorldX(m.gx, fp.width);
          const wz = capytorioMachineCenterWorldZ(m.gz, fp.height);
          const hex = getCapytorioMachineProxyColorHex(m.type, m.variantItemId);
          _color.setHex(hex);
          if (m.type === 'belt') {
            if (useProxyBelts) {
              this.proxyBeltInstanced = this.growInstancedPool(
                this.proxyBeltInstanced,
                pBeltCount + 1,
                pBeltCount,
                MAX_DYNAMIC_BELT_CAPACITY,
                true,
                false
              );
              if (pBeltCount < this.proxyBeltInstanced.instanceMatrix.count) {
                _dummy.position.set(wx, 0, wz);
                _dummy.rotation.set(0, dirToRotY(m.dir), 0);
                _dummy.scale.setScalar(subPixelShrink);
                _dummy.updateMatrix();
                this.proxyBeltInstanced.setMatrixAt(pBeltCount, _dummy.matrix);
                this.proxyBeltInstanced.setColorAt(pBeltCount, _color);
                pBeltCount++;
              }
            }
          } else if (useProxyMachines) {
            if (isInMachineBlendBand) {
              if (
                m.variantItemId === 'pipe' ||
                m.variantItemId === 'heat_pipe' ||
                m.variantItemId === 'rail' ||
                m.variantItemId === 'rail_ramp' ||
                m.variantItemId === 'rail_support' ||
                m.variantItemId === 'rail_signal' ||
                m.variantItemId === 'rail_chain_signal'
              ) {
                continue;
              }
              const cdx = wx - camX;
              const cdz = wz - camZ;
              if (cdx * cdx + cdz * cdz < transRadiusBandSq) {
                continue;
              }
            }
            this.proxyMachineInstanced = this.growInstancedPool(
              this.proxyMachineInstanced,
              pMachCount + 1,
              pMachCount,
              MAX_DYNAMIC_PROXY_MACHINE_CAPACITY,
              true,
              false
            );
            if (pMachCount < this.proxyMachineInstanced.instanceMatrix.count) {
              const ph = getCapytorioMachineProxyHeight(m.type, m.variantItemId);
              const inset = getCapytorioMachineProxyFootprintInset(m.type, m.variantItemId);
              _dummy.position.set(wx, 0, wz);
              _dummy.rotation.set(0, dirToRotY(m.dir), 0);
              _dummy.scale.set(
                fp.width * CAPYTORIO_TILE_SIZE * inset * subPixelShrink,
                ph * subPixelShrink,
                fp.height * CAPYTORIO_TILE_SIZE * inset * subPixelShrink
              );
              _dummy.updateMatrix();
              this.proxyMachineInstanced.setMatrixAt(pMachCount, _dummy.matrix);
              this.proxyMachineInstanced.setColorAt(pMachCount, _color);
              pMachCount++;
            }
          }
        }
      }
      this.proxyMachineInstanced.count = pMachCount;
      this.proxyMachineInstanced.visible = pMachCount > 0;
      this.proxyMachineInstanced.instanceMatrix.needsUpdate = true;
      if (this.proxyMachineInstanced.instanceColor) {
        this.proxyMachineInstanced.instanceColor.needsUpdate = true;
      }
      this.proxyBeltInstanced.count = pBeltCount;
      this.proxyBeltInstanced.visible = pBeltCount > 0;
      this.proxyBeltInstanced.instanceMatrix.needsUpdate = true;
      if (this.proxyBeltInstanced.instanceColor) {
        this.proxyBeltInstanced.instanceColor.needsUpdate = true;
      }
    }

    const beltHalfSpanX = CAPYTORIO_TILE_SIZE * 0.88 * 0.5 - 0.055; // 1.045m from tile center
    const renderItemsAtScale = lod.renderBeltItems;
    const halfFovTan = Math.tan(((fovDeg > 5 ? fovDeg : 58) * Math.PI) / 360);
    const itemScreenPx =
      (0.55 * viewportHeightPx) / (2 * Math.max(1, altitudeRadius) * halfFovTan);
    const useBeltLaneRibbons = renderItemsAtScale && useDetailedBelts && itemScreenPx < 4.0;
    const bioBeltItemLiftY = useBioSausageDogBelts ? BIO_DOG_BELT_ITEM_LIFT_Y : 0;
    const gpuHandledBeltLines = this.gpuBeltItemRenderer.sync(
      engine,
      renderItemsAtScale && !useBeltLaneRibbons,
      subPixelShrink * lod.beltItemScale,
      hasViewFrustum ? _viewFrustumScratch : null,
      bioBeltItemLiftY
    );
    if (useBeltLaneRibbons) {
      this.syncBeltLaneRibbons(engine, subPixelShrink, hasViewFrustum, bioBeltItemLiftY);
    } else if (this.beltLaneRibbonInstanced.count !== 0 || this.beltLaneRibbonInstanced.visible) {
      this.beltLaneRibbonInstanced.count = 0;
      this.beltLaneRibbonInstanced.visible = false;
    }
    const showAltMode = engine.altModeEnabled && lod.showAltMode;
    this.altModeRoot.visible = showAltMode;
    let altSpriteCount = 0;
    let dropArrowCount = 0;
    const nearItemMeters = Math.max(24 * CAPYTORIO_TILE_SIZE, altitudeRadius * 1.15);
    _outerBeltItemMachinesScratch.length = 0;
    _outerBeltItemWxScratch.length = 0;
    _outerBeltItemWzScratch.length = 0;
    _outerBeltItemCurveScratch.length = 0;

    if (
      this.lastBatchedGroundEngine !== engine ||
      this.lastBatchedGroundHeightRev !== curBeltGroundHeightRev ||
      this.lastBatchedGroundTopoRev !== engine.topologyRevision
    ) {
      this.batchedGroundYCache.clear();
      this.lastBatchedGroundEngine = engine;
      this.lastBatchedGroundHeightRev = curBeltGroundHeightRev;
      this.lastBatchedGroundTopoRev = engine.topologyRevision;
      this.lastStaticBatchValid = false;
    }

    this.ensureRenderSpatialIndex(engine);

    // Check whether the static GPU instanced machine buffers are 100% identical to the previous frame
    // (stationary live camera + unchanged engine/topology/height/LOD/scale -> skip re-emitting & re-uploading static pools!).
    let frustumSame = false;
    if (hasViewFrustum) {
      const fpe = _frustumProjMatrixScratch.elements;
      if (this.lastStaticBatchValid) {
        frustumSame = true;
        for (let fi = 0; fi < 16; fi++) {
          if (Math.abs(fpe[fi] - this.lastStaticFrustumProjMat[fi]) > 1e-6) {
            frustumSame = false;
            break;
          }
        }
      }
      if (!frustumSame) {
        for (let fi = 0; fi < 16; fi++) {
          this.lastStaticFrustumProjMat[fi] = fpe[fi];
        }
      }
    }
    // Detect live m.flipped mutations on fluid-mirrorable buildings (even without a topologyRevision bump)
    // so stationary frames immediately invalidate static instanced pools and move flipped buildings cleanly.
    let anyFluidFlipChanged = false;
    const fluidWatch = this.renderSpatialFluidMirrorWatch;
    for (let fwi = 0; fwi < fluidWatch.length; fwi++) {
      const fw = fluidWatch[fwi];
      const curFlipped = Boolean(fw.m.flipped);
      if (curFlipped !== fw.lastFlipped) {
        fw.lastFlipped = curFlipped;
        anyFluidFlipChanged = true;
      }
    }
    const skipStaticBatch =
      hasViewFrustum &&
      frustumSame &&
      !anyFluidFlipChanged &&
      this.lastStaticBatchValid &&
      useDetailedMachines === this.lastStaticBatchUseDetailed &&
      isInMachineBlendBand === this.lastStaticBatchBlendBand &&
      transRadiusBandSq === this.lastStaticBatchTransRadiusSq &&
      engine === this.lastStaticBatchEngine &&
      engine.topologyRevision === this.lastStaticBatchTopoRev &&
      curBeltGroundHeightRev === this.lastStaticBatchGroundRev &&
      Math.abs(subPixelShrink - this.lastStaticBatchScale) <= 1e-5 &&
      (!isInMachineBlendBand ||
        (this.lastProxyCamX === this.lastStaticBatchProxyCamX &&
          this.lastProxyCamZ === this.lastStaticBatchProxyCamZ));
    this.instancedMachineBatcher.beginFrame(skipStaticBatch);
    if (hasViewFrustum) {
      this.lastStaticBatchValid = true;
      this.lastStaticBatchEngine = engine;
      this.lastStaticBatchTopoRev = engine.topologyRevision;
      this.lastStaticBatchGroundRev = curBeltGroundHeightRev;
      this.lastStaticBatchScale = subPixelShrink;
      this.lastStaticBatchUseDetailed = useDetailedMachines;
      this.lastStaticBatchBlendBand = isInMachineBlendBand;
      this.lastStaticBatchTransRadiusSq = transRadiusBandSq;
      this.lastStaticBatchProxyCamX = this.lastProxyCamX;
      this.lastStaticBatchProxyCamZ = this.lastProxyCamZ;
    } else {
      this.lastStaticBatchValid = false;
    }

    if (useDetailedMachines || useDetailedBelts || renderItemsAtScale) {
      // 3c. Select visible 16x16 tile spatial chunks (O(visible) instead of scanning all 1,958+ machines)
      const visChunks = this.renderSpatialVisibleChunksScratch;
      visChunks.length = 0;
      const allChunks = this.renderSpatialChunks;
      if (hasViewFrustum) {
        for (let ci = 0; ci < allChunks.length; ci++) {
          const ch = allChunks[ci];
          _cullSphereScratch.center.set(ch.centerX, 1.5, ch.centerZ);
          _cullSphereScratch.radius = ch.radius;
          if (_viewFrustumScratch.intersectsSphere(_cullSphereScratch)) {
            visChunks.push(ch);
          }
        }
      } else {
        for (let ci = 0; ci < allChunks.length; ci++) {
          visChunks.push(allChunks[ci]);
        }
      }

      // 3d. Belts pass: rebuild all belts only when beltsDirty, otherwise visit only visible chunks (zero per-frame closures)
      const beltPassChunkCount = beltsDirty ? 1 : visChunks.length;
      for (let bci = 0; bci < beltPassChunkCount; bci++) {
        const beltList = beltsDirty ? this.renderSpatialAllBelts : visChunks[bci].belts;
        for (let bli = 0; bli < beltList.length; bli++) {
          const be = beltList[bli];
          const m = be.m;
          const wx = be.wx;
          const wz = be.wz;
          const hasBeltItems =
            renderItemsAtScale &&
            !useBeltLaneRibbons &&
            m.beltItems.length > 0 &&
            !(m._simBeltLineIdx !== undefined && gpuHandledBeltLines.has(m._simBeltLineIdx));
          let beltInView = true;
          if (hasViewFrustum && !beltsDirty) {
            // Fast skip empty belts that have no items and no uphill scoop buckets (skips frustum + curve + slope lookups!)
            if (!hasBeltItems && (!useDetailedBelts || !be.hasBuckets)) {
              continue;
            }
            _cullSphereScratch.center.set(wx, 0.5, wz);
            _cullSphereScratch.radius = 6.5;
            beltInView = _viewFrustumScratch.intersectsSphere(_cullSphereScratch);
            if (!beltInView) {
              continue;
            }
          }
          const fwdDx = be.fwdDx;
          const fwdDz = be.fwdDz;
          const rightDx = be.rightDx;
          const rightDz = be.rightDz;
          const rotY = be.rotY;
          const needsSlopeOrCurve = beltsDirty || hasBeltItems || (useDetailedBelts && be.hasBuckets);
          const curveShape = needsSlopeOrCurve
            ? this.getCachedBeltCurveShape(engine, m)
            : 'straight';
          const tierMult = m.tierMult ?? 1.0;
          const slopeInfo =
            needsSlopeOrCurve && curveShape === 'straight'
              ? this.getCachedBeltSlopeInfo(engine, m)
              : null;
          if (beltsDirty) {
            be.hasBuckets = Boolean(slopeInfo && slopeInfo.bucketGrowth01 > 0.01);
          }
          const machineGroundY = beltsDirty ? engine.getTileGroundHeightAt(m.gx, m.gz) : 0;

        // Animated industrial steel scoop buckets growing proportionally as uphill miner-pit ramps steepen
        if (
          useDetailedBelts &&
          beltInView &&
          slopeInfo &&
          slopeInfo.bucketGrowth01 > 0.01 &&
          beltBucketCount < MAX_BELT_BUCKET_INSTANCES
        ) {
          const bucketsPerTile = 3;
          const bGrowth = slopeInfo.bucketGrowth01;
          const phase = (this.lastBeltScrollPhase * tierMult * slopeInfo.speedMult) % 1.0;
          const bucketPitch = slopeInfo.pitchRad * 0.36;
          const bucketHeightScale = (0.24 + 0.76 * bGrowth) * subPixelShrink;
          const bucketDepthScale = (0.35 + 0.65 * bGrowth) * subPixelShrink;
          for (let bi = 0; bi < bucketsPerTile && beltBucketCount < MAX_BELT_BUCKET_INSTANCES; bi++) {
            const t = (bi / bucketsPerTile + phase + 1.0) % 1.0;
            const edgeFade =
              t < 0.08 ? t / 0.08 : t > 0.92 ? (1.0 - t) / 0.08 : 1.0;
            const localZ = (0.5 - t) * CAPYTORIO_TILE_SIZE;
            const bx = wx - fwdDx * localZ;
            const bz = wz - fwdDz * localZ;
            const by = slopeInfo.entryY + slopeInfo.deltaY * t + BELT_SURFACE_Y;
            _dummy.position.set(bx, by, bz);
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(bucketPitch, rotY, 0);
            _dummy.scale.set(
              subPixelShrink,
              bucketHeightScale * edgeFade,
              bucketDepthScale * edgeFade
            );
            _dummy.updateMatrix();
            this.beltBucketInstanced.setMatrixAt(beltBucketCount, _dummy.matrix);
            beltBucketCount++;
          }
        }

        if (useDetailedBelts && beltsDirty) {
          const tierIdx: 0 | 1 | 2 =
            m.variantItemId === 'express_transport_belt' || tierMult >= 2.8
              ? 2
              : m.variantItemId === 'fast_transport_belt' || tierMult >= 1.8
                ? 1
                : 0;
          const railTint = tierIdx === 2 ? 0x38bdf8 : tierIdx === 1 ? 0xf87171 : 0x717d8e;
          _color.setHex(railTint);

          if (curveShape === 'curve_from_left') {
            _dummy.position.set(wx, machineGroundY, wz);
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(0, rotY, 0);
            _dummy.scale.setScalar(subPixelShrink);
            _dummy.updateMatrix();
            this.beltChassisCurveLeftInstanced = this.growInstancedPool(
              this.beltChassisCurveLeftInstanced,
              beltCurvedLeftCount + 1,
              beltCurvedLeftCount,
              MAX_DYNAMIC_CURVED_BELT_CAPACITY,
              false,
              true
            );
            this.beltRailCurveLeftInstanced = this.growInstancedPool(
              this.beltRailCurveLeftInstanced,
              beltCurvedLeftCount + 1,
              beltCurvedLeftCount,
              MAX_DYNAMIC_CURVED_BELT_CAPACITY,
              true,
              true
            );
            if (beltCurvedLeftCount < this.beltChassisCurveLeftInstanced.instanceMatrix.count) {
              this.beltChassisCurveLeftInstanced.setMatrixAt(beltCurvedLeftCount, _dummy.matrix);
              this.beltRailCurveLeftInstanced.setMatrixAt(beltCurvedLeftCount, _dummy.matrix);
              this.beltRailCurveLeftInstanced.setColorAt(beltCurvedLeftCount, _color);
              beltCurvedLeftCount++;

              const tCount = _curvedLeftTierCounts[tierIdx];
              this.beltDeckCurveLeftByTier[tierIdx] = this.growInstancedPool(
                this.beltDeckCurveLeftByTier[tierIdx],
                tCount + 1,
                tCount,
                MAX_DYNAMIC_CURVED_BELT_CAPACITY,
                false,
                true
              );
              if (tCount < this.beltDeckCurveLeftByTier[tierIdx].instanceMatrix.count) {
                this.beltDeckCurveLeftByTier[tierIdx].setMatrixAt(tCount, _dummy.matrix);
                _curvedLeftTierCounts[tierIdx] = tCount + 1;
              }
            }
          } else if (curveShape === 'curve_from_right') {
            _dummy.position.set(wx, machineGroundY, wz);
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(0, rotY, 0);
            _dummy.scale.setScalar(subPixelShrink);
            _dummy.updateMatrix();
            this.beltChassisCurveRightInstanced = this.growInstancedPool(
              this.beltChassisCurveRightInstanced,
              beltCurvedRightCount + 1,
              beltCurvedRightCount,
              MAX_DYNAMIC_CURVED_BELT_CAPACITY,
              false,
              true
            );
            this.beltRailCurveRightInstanced = this.growInstancedPool(
              this.beltRailCurveRightInstanced,
              beltCurvedRightCount + 1,
              beltCurvedRightCount,
              MAX_DYNAMIC_CURVED_BELT_CAPACITY,
              true,
              true
            );
            if (beltCurvedRightCount < this.beltChassisCurveRightInstanced.instanceMatrix.count) {
              this.beltChassisCurveRightInstanced.setMatrixAt(beltCurvedRightCount, _dummy.matrix);
              this.beltRailCurveRightInstanced.setMatrixAt(beltCurvedRightCount, _dummy.matrix);
              this.beltRailCurveRightInstanced.setColorAt(beltCurvedRightCount, _color);
              beltCurvedRightCount++;

              const tCount = _curvedRightTierCounts[tierIdx];
              this.beltDeckCurveRightByTier[tierIdx] = this.growInstancedPool(
                this.beltDeckCurveRightByTier[tierIdx],
                tCount + 1,
                tCount,
                MAX_DYNAMIC_CURVED_BELT_CAPACITY,
                false,
                true
              );
              if (tCount < this.beltDeckCurveRightByTier[tierIdx].instanceMatrix.count) {
                this.beltDeckCurveRightByTier[tierIdx].setMatrixAt(tCount, _dummy.matrix);
                _curvedRightTierCounts[tierIdx] = tCount + 1;
              }
            }
          } else {
            const beltMidY = slopeInfo ? slopeInfo.midY : machineGroundY;
            const beltPitch = slopeInfo ? slopeInfo.pitchRad : 0;
            const beltLenScale = slopeInfo ? slopeInfo.lenScale : 1;
            _dummy.position.set(wx, beltMidY, wz);
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(beltPitch, rotY, 0);
            _dummy.scale.set(subPixelShrink, subPixelShrink, subPixelShrink * beltLenScale);
            _dummy.updateMatrix();

            this.beltChassisInstanced = this.growInstancedPool(
              this.beltChassisInstanced,
              beltChassisCount + 1,
              beltChassisCount,
              MAX_DYNAMIC_BELT_CAPACITY,
              false,
              true
            );
            if (beltChassisCount < this.beltChassisInstanced.instanceMatrix.count) {
              this.beltChassisInstanced.setMatrixAt(beltChassisCount, _dummy.matrix);
              beltChassisCount++;

              const tCount = _beltTierCounts[tierIdx];
              this.beltDeckInstancedByTier[tierIdx] = this.growInstancedPool(
                this.beltDeckInstancedByTier[tierIdx],
                tCount + 1,
                tCount,
                MAX_DYNAMIC_BELT_CAPACITY,
                false,
                true
              );
              if (tCount < this.beltDeckInstancedByTier[tierIdx].instanceMatrix.count) {
                this.beltDeckInstancedByTier[tierIdx].setMatrixAt(tCount, _dummy.matrix);
                _beltTierCounts[tierIdx] = tCount + 1;
              }

              if (
                slopeInfo &&
                Math.abs(slopeInfo.grade) > 0.05 &&
                beltRampSkirtCount < MAX_BELT_RAMP_SKIRT_INSTANCES
              ) {
                this.beltRampSkirtInstanced.setMatrixAt(beltRampSkirtCount, _dummy.matrix);
                beltRampSkirtCount++;
              }

              // Check perpendicular neighbors feeding into left or right side of this straight/T-junction belt
              const leftNb = engine.getMachineAt(m.gx - rightDx, m.gz - rightDz);
              const leftFeed = Boolean(
                leftNb &&
                  (leftNb.type === 'belt' || leftNb.type === 'splitter' || leftNb.type === 'tunnel' || leftNb.type === 'drill') &&
                  DIR_DX[leftNb.dir] === rightDx &&
                  DIR_DZ[leftNb.dir] === rightDz
              );
              const rightNb = engine.getMachineAt(m.gx + rightDx, m.gz + rightDz);
              const rightFeed = Boolean(
                rightNb &&
                  (rightNb.type === 'belt' || rightNb.type === 'splitter' || rightNb.type === 'tunnel' || rightNb.type === 'drill') &&
                  DIR_DX[rightNb.dir] === -rightDx &&
                  DIR_DZ[rightNb.dir] === -rightDz
              );

              if (!leftFeed) {
                this.beltRailSideInstanced = this.growInstancedPool(
                  this.beltRailSideInstanced,
                  beltRailSideCount + 1,
                  beltRailSideCount,
                  MAX_DYNAMIC_BELT_CAPACITY * 2,
                  true,
                  true
                );
                if (beltRailSideCount < this.beltRailSideInstanced.instanceMatrix.count) {
                  _dummy.position.set(wx - rightDx * beltHalfSpanX, beltMidY, wz - rightDz * beltHalfSpanX);
                  _dummy.rotation.order = 'YXZ';
                  _dummy.rotation.set(beltPitch, rotY, 0);
                  _dummy.scale.set(subPixelShrink, subPixelShrink, subPixelShrink * beltLenScale);
                  _dummy.updateMatrix();
                  this.beltRailSideInstanced.setMatrixAt(beltRailSideCount, _dummy.matrix);
                  this.beltRailSideInstanced.setColorAt(beltRailSideCount, _color);
                  beltRailSideCount++;
                }
              } else {
                this.beltSideBridgeInstanced = this.growInstancedPool(
                  this.beltSideBridgeInstanced,
                  beltSideBridgeCount + 1,
                  beltSideBridgeCount,
                  MAX_DYNAMIC_BELT_CAPACITY * 2,
                  false,
                  true
                );
                if (beltSideBridgeCount < this.beltSideBridgeInstanced.instanceMatrix.count) {
                  _dummy.position.set(wx - rightDx * 1.15, beltMidY, wz - rightDz * 1.15);
                  _dummy.rotation.order = 'YXZ';
                  _dummy.rotation.set(beltPitch, rotY, 0);
                  _dummy.scale.set(subPixelShrink, subPixelShrink, subPixelShrink * beltLenScale);
                  _dummy.updateMatrix();
                  this.beltSideBridgeInstanced.setMatrixAt(beltSideBridgeCount, _dummy.matrix);
                  beltSideBridgeCount++;
                }
              }

              if (!rightFeed) {
                this.beltRailSideInstanced = this.growInstancedPool(
                  this.beltRailSideInstanced,
                  beltRailSideCount + 1,
                  beltRailSideCount,
                  MAX_DYNAMIC_BELT_CAPACITY * 2,
                  true,
                  true
                );
                if (beltRailSideCount < this.beltRailSideInstanced.instanceMatrix.count) {
                  _dummy.position.set(wx + rightDx * beltHalfSpanX, beltMidY, wz + rightDz * beltHalfSpanX);
                  _dummy.rotation.order = 'YXZ';
                  _dummy.rotation.set(beltPitch, rotY, 0);
                  _dummy.scale.set(subPixelShrink, subPixelShrink, subPixelShrink * beltLenScale);
                  _dummy.updateMatrix();
                  this.beltRailSideInstanced.setMatrixAt(beltRailSideCount, _dummy.matrix);
                  this.beltRailSideInstanced.setColorAt(beltRailSideCount, _color);
                  beltRailSideCount++;
                }
              } else {
                this.beltSideBridgeInstanced = this.growInstancedPool(
                  this.beltSideBridgeInstanced,
                  beltSideBridgeCount + 1,
                  beltSideBridgeCount,
                  MAX_DYNAMIC_BELT_CAPACITY * 2,
                  false,
                  true
                );
                if (beltSideBridgeCount < this.beltSideBridgeInstanced.instanceMatrix.count) {
                  _dummy.position.set(wx + rightDx * 1.15, beltMidY, wz + rightDz * 1.15);
                  _dummy.rotation.order = 'YXZ';
                  _dummy.rotation.set(beltPitch, rotY, 0);
                  _dummy.scale.set(subPixelShrink, subPixelShrink, subPixelShrink * beltLenScale);
                  _dummy.updateMatrix();
                  this.beltSideBridgeInstanced.setMatrixAt(beltSideBridgeCount, _dummy.matrix);
                  beltSideBridgeCount++;
                }
              }
            }
          }
        }

        if (hasBeltItems) {
          if (hasViewFrustum && beltsDirty) {
            _cullSphereScratch.center.set(wx, 0.5, wz);
            _cullSphereScratch.radius = 6.5;
            beltInView = _viewFrustumScratch.intersectsSphere(_cullSphereScratch);
          }
          if (beltInView) {
            const itemScale = subPixelShrink * lod.beltItemScale;
            if (Math.abs(wx - camX) <= nearItemMeters && Math.abs(wz - camZ) <= nearItemMeters) {
              this.emitMachineBeltItems(engine, m, wx, wz, curveShape, itemScale, slopeInfo);
            } else {
              _outerBeltItemMachinesScratch.push(m);
              _outerBeltItemWxScratch.push(wx);
              _outerBeltItemWzScratch.push(wz);
              _outerBeltItemCurveScratch.push(curveShape);
            }
          }
        }
        }
      }

      // 3e. Non-belt machines pass across visible spatial chunks only
      for (let ci = 0; ci < visChunks.length; ci++) {
        const cNonBelts = visChunks[ci].nonBelts;
        for (let ni = 0; ni < cNonBelts.length; ni++) {
          const ne = cNonBelts[ni];
          const k = ne.key;
          const m = ne.m;
          const wx = ne.wx;
          const wz = ne.wz;
          const span = ne.span;

          let machineInView = true;
          if (hasViewFrustum) {
            const cullRadius = ne.cullRadius;
            _cullSphereScratch.center.set(wx, 1.5, wz);
            _cullSphereScratch.radius = cullRadius;
            machineInView = _viewFrustumScratch.intersectsSphere(_cullSphereScratch);
            if (!machineInView) {
              const existingGroup = this.activeMachineGroups.get(k);
              if (existingGroup) {
                // Generous hysteresis band (+18m) keeps near-edge groups parked invisibly without pool churn
                _cullSphereScratch.radius = cullRadius + 18.0;
                if (_viewFrustumScratch.intersectsSphere(_cullSphereScratch)) {
                  _activeKeysScratch.add(k);
                  existingGroup.visible = false;
                }
              }
              continue;
            }
          }

          const rotY =
            ne.isFlamethrower && typeof m.turretDir8 === 'number'
              ? -(m.turretDir8 * (Math.PI * 0.25))
              : ne.staticRotY;
          const curveShape: CapytorioBeltCurveShape = 'straight';
          let machineGroundY = 0;
          let hasMachineGroundY = false;

          if (
            useDetailedMachines &&
            !ne.isPipeOrRail &&
            (!isInMachineBlendBand ||
              (wx - this.lastProxyCamX) * (wx - this.lastProxyCamX) +
                (wz - this.lastProxyCamZ) * (wz - this.lastProxyCamZ) <
                transRadiusBandSq)
          ) {
            const meshKey = ne.meshKey;
            let cachedY = this.batchedGroundYCache.get(m.id);
            if (cachedY === undefined) {
              cachedY = engine.getMachineGroundHeight(m);
              this.batchedGroundYCache.set(m.id, cachedY);
            }
            machineGroundY = cachedY;
            hasMachineGroundY = true;

            const bioQScale =
              isBioTheme &&
              m.variantItemId &&
              m.quality &&
              m.quality !== 'normal' &&
              BIO_QUALITY_SCALED_VARIANTS.has(m.variantItemId)
                ? getCapytorioBioQualityScale(m.quality)
                : 1.0;
            const sx =
              (m.flipped && ne.canMirrorFluidX ? -ne.baseSxAbs : ne.baseSxAbs) *
              subPixelShrink *
              bioQScale;
            const sy = ne.baseSy * subPixelShrink * bioQScale;
            const sz = ne.baseSz * subPixelShrink * bioQScale;

            const handledByBatcher = this.instancedMachineBatcher.pushMachine(
              k,
              meshKey,
              m,
              engine,
              wx,
              machineGroundY,
              wz,
              rotY,
              sx,
              sy,
              sz,
              dt,
              timeSec,
              this.lastBeltScrollPhase,
              ne.fpW,
              ne.fpH
            );
            if (!handledByBatcher) {
            _activeKeysScratch.add(k);
            let group = this.activeMachineGroups.get(k);
            if (!group || group.userData.meshKey !== meshKey) {
              if (group) {
                this.releaseMachineGroup(
                  (group.userData.meshKey as string) ?? (group.userData.machineType as string),
                  group
                );
              }
              group = this.acquireMachineGroup(m.type, m.variantItemId);
              group.userData.meshKey = meshKey;
              group.userData.machineType = m.type;
              this.activeMachineGroups.set(k, group);
              this.root.add(group);
            }
        if (!group.visible) group.visible = true;
        if (
          group.position.x !== wx ||
          group.position.y !== machineGroundY ||
          group.position.z !== wz ||
          group.rotation.y !== rotY ||
          group.scale.x !== sx ||
          group.scale.y !== sy ||
          group.scale.z !== sz ||
          group.userData.lastTransformRev !== 1
        ) {
          group.position.set(wx, machineGroundY, wz);
          group.rotation.y = rotY;
          group.scale.set(sx, sy, sz);
          group.updateMatrix();
          group.userData.lastTransformRev = 1;
        }
        syncAsymmetricBuildingFlip(group, Boolean(m.flipped));
        const accentMeshes = group.userData.accentMeshes as THREE.Mesh[] | undefined;
        if (accentMeshes && accentMeshes.length > 0) {
          const tint = m.variantItemId
            ? resolveCapytorioPlaceableSpec(m.variantItemId)?.tintHex ?? CAPYTORIO_MACHINE_SPECS[m.type].colorHex
            : CAPYTORIO_MACHINE_SPECS[m.type].colorHex;
          if (group.userData.appliedTintHex !== tint) {
            const sharedTintMat = this.getCachedAccentMat(tint);
            for (let ai = 0; ai < accentMeshes.length; ai++) {
              accentMeshes[ai].material = sharedTintMat;
            }
            group.userData.appliedTintHex = tint;
          }
        }

        const heatGlowMat = group.userData.heatGlowMat as THREE.MeshStandardMaterial | undefined;
        if (heatGlowMat) {
          const tempC = engine.heatNetwork.getMachineTemperatureC(m.id);
          const heat01 = Math.max(0, Math.min(1, (tempC - 15) / 985));
          heatGlowMat.emissive.setRGB(heat01 * 1.0, heat01 * heat01 * 0.55, heat01 * heat01 * heat01 * 0.18);
          heatGlowMat.emissiveIntensity = heat01 > 0.02 ? 0.35 + heat01 * 2.1 : 0.0;
        }
        const lampBulbMat = group.userData.lampBulbMat as THREE.MeshStandardMaterial | undefined;
        if (lampBulbMat) {
          const lampOn = (m.powerSatisfaction01 ?? 0) > 0.05 && m.circuitEnabled !== false;
          const hex = m.lampColorHex ?? 0xfef08a;
          lampBulbMat.color.setHex(lampOn ? hex : 0x475569);
          lampBulbMat.emissive.setHex(lampOn ? hex : 0x000000);
          lampBulbMat.emissiveIntensity = lampOn ? 1.85 : 0.0;
        }
        const powerSwitchLedMat = group.userData.powerSwitchLedMat as
          | THREE.MeshStandardMaterial
          | undefined;
        if (powerSwitchLedMat) {
          const closed = m.powerSwitchClosed !== false && m.circuitEnabled !== false;
          const hex = closed ? 0x22c55e : 0xef4444;
          powerSwitchLedMat.color.setHex(hex);
          powerSwitchLedMat.emissive.setHex(hex);
          powerSwitchLedMat.emissiveIntensity = closed ? 1.5 : 0.9;
        }
        const speakerBeaconMat = group.userData.speakerBeaconMat as
          | THREE.MeshStandardMaterial
          | undefined;
        if (speakerBeaconMat) {
          const active = m.speakerActive === true;
          const pulse = active ? 1.1 + 0.9 * Math.abs(Math.sin(timeSec * 8)) : 0.2;
          speakerBeaconMat.emissive.setHex(active ? 0xf59e0b : 0x78350f);
          speakerBeaconMat.emissiveIntensity = pulse;
        }
        const accumulatorGlowMat = group.userData.accumulatorGlowMat as
          | THREE.MeshStandardMaterial
          | undefined;
        if (accumulatorGlowMat) {
          const capMj = Math.max(0.01, getCapytorioAccumulatorCapacityMj(m.quality));
          const rawAccMj = m.accumulatorEnergyMj;
          const fill01 =
            typeof rawAccMj === 'number' && Number.isFinite(rawAccMj)
              ? Math.max(0, Math.min(1, rawAccMj / capMj))
              : 0;
          const shimmer = Math.sin(timeSec * 3.6 + m.id * 1.17) * (0.06 + fill01 * 0.14);
          accumulatorGlowMat.emissive.setRGB(
            0.22 + fill01 * 0.18,
            0.48 + fill01 * 0.34,
            0.18 + fill01 * 0.8
          );
          accumulatorGlowMat.emissiveIntensity = Math.max(0.18, 0.24 + fill01 * 2.15 + shimmer);
        }
        const solarTiltHeads = group.userData.solarTiltHeads as THREE.Object3D[] | undefined;
        if (solarTiltHeads && solarTiltHeads.length > 0) {
          const rawSun = engine.solarOutput01;
          const sun01 =
            typeof rawSun === 'number' && Number.isFinite(rawSun)
              ? Math.max(0, Math.min(1, rawSun))
              : 1;
          const baseTiltX = 0.68 - sun01 * 0.53;
          for (let hi = 0; hi < solarTiltHeads.length; hi++) {
            const head = solarTiltHeads[hi];
            head.rotation.x = baseTiltX + Math.sin(timeSec * 1.35 + m.id + hi * 0.9) * 0.045;
            head.rotation.y = hi * 0.4 + Math.sin(timeSec * 0.75 + m.id * 0.5 + hi) * 0.08;
          }
        }
        if (group.userData.isRocketSilo && group.userData.siloRocketGroup) {
          const rocketGroup = group.userData.siloRocketGroup as THREE.Object3D;
          const siloState = m.siloState;
          const phase = siloState?.phase ?? 'building';
          const rawParts = siloState?.rocketPartsBuilt;
          const parts01 =
            typeof rawParts === 'number' && Number.isFinite(rawParts)
              ? Math.max(0, Math.min(1, rawParts / 50))
              : 0;
          if (phase === 'launching') {
            const rawLaunch = siloState?.launchAnimTimer;
            const launchT =
              typeof rawLaunch === 'number' && Number.isFinite(rawLaunch)
                ? Math.max(0, Math.min(1, 1 - rawLaunch / 4.5))
                : 0;
            rocketGroup.position.y = launchT * launchT * 42.0;
            rocketGroup.rotation.z = Math.sin(timeSec * 9.0 + m.id) * 0.025;
            rocketGroup.rotation.x = Math.cos(timeSec * 8.2 + m.id) * 0.025;
          } else if (phase === 'ready') {
            rocketGroup.position.y = Math.sin(timeSec * 1.8 + m.id) * 0.18;
            rocketGroup.rotation.z = Math.sin(timeSec * 1.2 + m.id) * 0.045;
            rocketGroup.rotation.x = Math.cos(timeSec * 1.0 + m.id) * 0.032;
          } else {
            // Nestled inside the petal cradle at 0 parts and rising grandly as parts build to 50/50
            rocketGroup.position.y = -2.2 * (1 - parts01);
            rocketGroup.rotation.z = Math.sin(timeSec * 0.9 + m.id) * 0.03;
            rocketGroup.rotation.x = Math.cos(timeSec * 0.8 + m.id) * 0.02;
          }
        }

        // Zero-allocation mechanical animations & 2-bone analytical inserter IK
        if (group.userData.isPumpImpeller && group.userData.spinPart) {
          const impeller = group.userData.spinPart as THREE.Object3D;
          const speed = Math.max(0.25, engine.powerEfficiency);
          impeller.rotation.y = timeSec * 6.0 * speed;
        } else if (group.userData.isSentryTurret && group.userData.turret) {
          const turret = group.userData.turret as THREE.Object3D;
          if (
            (m.turretTargetDogId != null || (m.turretFiringTimer ?? 0) > 0) &&
            typeof m.turretAimYaw === 'number'
          ) {
            turret.rotation.y = m.turretAimYaw - rotY;
          } else {
            turret.rotation.y = Math.sin(timeSec * 0.9 + m.id * 1.73) * 0.85;
          }
        } else if (m.variantItemId === 'gate' && group.userData.gateLeaf) {
          (group.userData.gateLeaf as THREE.Object3D).position.y = -(m.gateOpen01 ?? 0) * 1.28;
        } else if (group.userData.isRadarDish) {
          if (group.userData.spinPart) {
            (group.userData.spinPart as THREE.Object3D).rotation.y =
              timeSec * (1.35 * Math.max(0.2, engine.powerEfficiency));
          }
          const roboDrones = group.userData.roboDrones as THREE.Object3D[] | undefined;
          if (roboDrones) {
            const fleet = engine.getBeeportFleetCount(m);
            const activeDrones = fleet < roboDrones.length ? fleet : roboDrones.length;
            for (let di = 0; di < roboDrones.length; di++) {
              const drone = roboDrones[di];
              if (di < activeDrones) {
                drone.visible = true;
                const phase = timeSec * (0.95 + di * 0.22) + di * 1.57 + m.id * 0.43;
                const radius = 0.72 + (di % 2) * 0.24;
                const dx = Math.cos(phase) * radius;
                const dz = Math.sin(phase * 1.5) * (radius * 0.76);
                drone.position.set(dx, 1.55 + Math.sin(phase * 2.1) * 0.14 + di * 0.08, dz);
                drone.rotation.y = Math.atan2(-Math.sin(phase), Math.cos(phase * 1.5) * 1.5);
              } else {
                drone.visible = false;
              }
            }
          }
        } else if (group.userData.isBeaconAntennas) {
          const beaconRate = Math.max(0.25, engine.powerEfficiency);
          const ringA = group.userData.labRingA as THREE.Object3D | undefined;
          const ringB = group.userData.labRingB as THREE.Object3D | undefined;
          const emitter = group.userData.spinPart as THREE.Object3D | undefined;
          if (ringA) {
            ringA.rotation.x = 0.55;
            ringA.rotation.y = timeSec * 2.4 * beaconRate;
          }
          if (ringB) {
            ringB.rotation.z = -0.55;
            ringB.rotation.y = -timeSec * 3.1 * beaconRate;
          }
          if (emitter) {
            emitter.rotation.y = timeSec * 2.0 * beaconRate;
          }
        } else if (m.type === 'drill' && (group.userData.spinPart || group.userData.hearthMesh)) {
          const animDt = Math.min(0.1, Math.max(0, dt));
          const isBurnerDrill = m.variantItemId === 'burner_mining_drill';
          const drillEnergy = isBurnerDrill
            ? m.fuelTimer > 0
              ? 1.0
              : 0.0
            : (m.powerSatisfaction01 ?? engine.powerEfficiency);
          const drillWorking = m.craftProgress > 0.005 && drillEnergy > 0.05;
          if (group.userData.spinPart) {
            const auger = group.userData.spinPart as THREE.Object3D;
            const baseY = (group.userData.spinBaseY as number | undefined) ?? 0.88;
            if (drillWorking) {
              const augerAngle =
                ((group.userData.augerAngle as number) || 0) + animDt * 5.8 * drillEnergy;
              group.userData.augerAngle = augerAngle;
              if (group.userData.isPumpjackBeam) {
                auger.rotation.x = Math.sin(augerAngle * 0.55) * 0.22;
                auger.position.y = baseY;
              } else {
                auger.rotation.y = augerAngle;
                auger.position.y = baseY + Math.sin(timeSec * 14.0) * 0.045 * drillEnergy;
              }
            } else {
              if (group.userData.isPumpjackBeam) auger.rotation.x = 0;
              auger.position.y = baseY;
            }
          }
          const lamp = group.userData.statusLamp as THREE.Mesh | undefined;
          if (lamp) {
            const desiredLamp = drillWorking ? this.matStatusLampOn : this.matStatusLampIdle;
            if (lamp.material !== desiredLamp) lamp.material = desiredLamp;
          }
          const hearthMesh = group.userData.hearthMesh as THREE.Mesh | undefined;
          if (hearthMesh) {
            const desiredHearth =
              m.fuelTimer > 0 ? this.matFurnaceHearthActive : this.matFurnaceHearthIdle;
            if (hearthMesh.material !== desiredHearth) hearthMesh.material = desiredHearth;
          }
        } else if (m.type === 'assembler') {
          const animDt = Math.min(0.1, Math.max(0, dt));
          const speedMult = engine.getCraftSpeedMultiplier() * engine.powerEfficiency;
          const isWorking = m.craftProgress > 0.005 && speedMult > 0.05;
          if (isWorking) {
            const gearAngle = ((group.userData.gearAngle as number) || 0) + animDt * 3.2 * speedMult;
            const pressPhase = ((group.userData.pressPhase as number) || 0) + animDt * 5.2 * speedMult;
            group.userData.gearAngle = gearAngle;
            group.userData.pressPhase = pressPhase;
            if (group.userData.gearA) (group.userData.gearA as THREE.Object3D).rotation.y = gearAngle;
            // Exact 10:8 gear tooth meshing ratio
            if (group.userData.gearB) (group.userData.gearB as THREE.Object3D).rotation.y = -gearAngle * 1.25 + 0.24;
            if (group.userData.spinPart) (group.userData.spinPart as THREE.Object3D).rotation.y = gearAngle;
            if (group.userData.pressHead) {
              const pressObj = group.userData.pressHead as THREE.Object3D;
              const stroke = Math.pow(Math.max(0, Math.sin(pressPhase)), 2);
              pressObj.position.y = 1.66 - stroke * 0.16;
            }
          } else if (group.userData.pressHead) {
            (group.userData.pressHead as THREE.Object3D).position.y = 1.66;
          }
          const lamp = group.userData.statusLamp as THREE.Mesh | undefined;
          if (lamp) {
            const desiredLamp = isWorking ? this.matStatusLampOn : this.matStatusLampIdle;
            if (lamp.material !== desiredLamp) lamp.material = desiredLamp;
          }
        } else if (m.type === 'boiler' || m.type === 'generator') {
          const genActive = m.hasSteamConnection
            ? (m.steamSupplyMw ?? 0) > 0.001
            : m.fuelTimer > 0;
          if (group.userData.flywheel) {
            const genRate = genActive ? 7.5 : 1.4;
            const fw = group.userData.flywheel as THREE.Object3D;
            if (group.userData.flywheelAxisZ) {
              fw.rotation.z = timeSec * genRate;
            } else {
              fw.rotation.x = timeSec * genRate;
            }
          }
          if (group.userData.spinPart) {
            const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
            (group.userData.spinPart as THREE.Object3D).rotation.y =
              safeTime * (genActive ? 1.8 : 0.45);
          }
          if (group.userData.nuclearCore) {
            const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
            const pulse = 1 + Math.sin(safeTime * 2.8 + m.id) * 0.032;
            (group.userData.nuclearCore as THREE.Object3D).scale.set(pulse, 1, pulse);
          }
          const fireboxMesh = (group.userData.fireboxMesh ?? group.userData.hearthMesh) as
            | THREE.Mesh
            | undefined;
          if (fireboxMesh) {
            const desiredMat = genActive
              ? this.matGeneratorFireboxActive
              : this.matGeneratorFireboxIdle;
            if (fireboxMesh.material !== desiredMat) {
              fireboxMesh.material = desiredMat;
            }
          }
        } else if (m.type === 'lab' && group.userData.spinPart) {
          const labActive = m.craftProgress > 0.01;
          const core = group.userData.spinPart as THREE.Object3D;
          core.rotation.y = timeSec * (labActive ? 4.8 : 2.2);
          core.position.y = 1.18 + Math.sin(timeSec * 3.2) * 0.07;
          const ringA = group.userData.labRingA as THREE.Object3D | undefined;
          if (ringA) {
            ringA.rotation.x = timeSec * (labActive ? 2.6 : 1.1);
            ringA.rotation.y = timeSec * (labActive ? 1.8 : 0.7);
          }
          const ringB = group.userData.labRingB as THREE.Object3D | undefined;
          if (ringB) {
            ringB.rotation.x = -timeSec * (labActive ? 1.9 : 0.85) + 0.8;
            ringB.rotation.z = timeSec * (labActive ? 2.4 : 0.95);
          }
          const coreMesh = group.userData.labCoreMesh as THREE.Mesh | undefined;
          if (coreMesh) {
            const desiredMat = labActive ? this.matLabCoreActive : this.matLabCoreIdle;
            if (coreMesh.material !== desiredMat) {
              coreMesh.material = desiredMat;
            }
          }
        } else if (m.type === 'splitter') {
          const splitSpin = this.lastBeltScrollPhase * Math.PI * 2;
          if (group.userData.splitRotorL) {
            (group.userData.splitRotorL as THREE.Object3D).rotation.y = splitSpin;
          }
          if (group.userData.splitRotorR) {
            (group.userData.splitRotorR as THREE.Object3D).rotation.y = -splitSpin;
          }
          const beltDeckMeshes = group.userData.beltDeckMeshes as THREE.Mesh[] | undefined;
          if (beltDeckMeshes && this.beltDeckMats.length > 0) {
            const tierMult = m.tierMult ?? 1.0;
            const tierIdx = tierMult >= 2.8 ? 2 : tierMult >= 1.8 ? 1 : 0;
            const targetMat = this.beltDeckMats[tierIdx] ?? this.beltDeckMats[0];
            if (group.userData.appliedBeltDeckTier !== tierIdx) {
              for (let di = 0; di < beltDeckMeshes.length; di++) {
                beltDeckMeshes[di].material = targetMat;
              }
              group.userData.appliedBeltDeckTier = tierIdx;
            }
          }
        } else if (m.type === 'tunnel') {
          const isOutput = engine.getTunnelRole(m) === 'output';
          const inputRoot = group.userData.tunnelInputRoot as THREE.Object3D | undefined;
          const outputRoot = group.userData.tunnelOutputRoot as THREE.Object3D | undefined;
          if (inputRoot && inputRoot.visible !== !isOutput) {
            inputRoot.visible = !isOutput;
          }
          if (outputRoot && outputRoot.visible !== isOutput) {
            outputRoot.visible = isOutput;
          }
          const beltDeckMeshes = group.userData.beltDeckMeshes as THREE.Mesh[] | undefined;
          if (beltDeckMeshes && this.beltDeckMats.length > 0) {
            const tierMult = m.tierMult ?? 1.0;
            const tierIdx = tierMult >= 2.8 ? 2 : tierMult >= 1.8 ? 1 : 0;
            const targetMat = this.beltDeckMats[tierIdx] ?? this.beltDeckMats[0];
            if (group.userData.appliedBeltDeckTier !== tierIdx) {
              for (let di = 0; di < beltDeckMeshes.length; di++) {
                beltDeckMeshes[di].material = targetMat;
              }
              group.userData.appliedBeltDeckTier = tierIdx;
            }
          }
        } else if (m.type === 'inserter' && group.userData.turret) {
          const turret = group.userData.turret as THREE.Object3D;
          const shoulderPivot = group.userData.shoulderPivot as THREE.Object3D | undefined;
          const elbowPivot = group.userData.elbowPivot as THREE.Object3D | undefined;
          const wristPivot = group.userData.wristPivot as THREE.Object3D | undefined;
          const heldMount = group.userData.heldMount as THREE.Object3D | undefined;
          const reachTiles = getCapytorioInserterReach(m.variantItemId);
          const reachScale = reachTiles === 2 ? LONG_INSERTER_REACH_SCALE : 1.0;

          const playfulHeroPose =
            engine.heroPlayfulInserterPose.active &&
            engine.heroPlayfulInserterPose.inserterId === m.id
              ? engine.heroPlayfulInserterPose
              : null;

          // Compute exact world-local target (tgtX, yWrist, tgtZ) in inserter's local space (-Z forward)
          const phase = m.inserterPhase ?? (m.holdingItem ? 'carrying' : m.armSwing > 0.01 ? 'returning' : 'idle_pickup');
          const defaultDist = reachTiles * CAPYTORIO_TILE_SIZE - 0.15;
          const idleDist = 1.45 * reachScale;
          const px = m.pickupLocalX ?? 0;
          const pz = m.pickupLocalZ ?? defaultDist;
          const dx = m.dropLocalX ?? 0;
          const dz = m.dropLocalZ ?? -defaultDist;
          const curArmSwing = m.armSwing ?? 0;
          const curArmExtend = m.armExtend ?? 0;

          const ud = group.userData;
          const ikUnchanged =
            !playfulHeroPose &&
            ud.lastIkPlayful === false &&
            ud.lastIkPhase === phase &&
            ud.lastIkSwing === curArmSwing &&
            ud.lastIkExtend === curArmExtend &&
            ud.lastIkReach === reachScale &&
            ud.lastIkPx === px &&
            ud.lastIkPz === pz &&
            ud.lastIkDx === dx &&
            ud.lastIkDz === dz;

          if (!ikUnchanged) {
            ud.lastIkPlayful = Boolean(playfulHeroPose);
            ud.lastIkPhase = phase;
            ud.lastIkSwing = curArmSwing;
            ud.lastIkExtend = curArmExtend;
            ud.lastIkReach = reachScale;
            ud.lastIkPx = px;
            ud.lastIkPz = pz;
            ud.lastIkDx = dx;
            ud.lastIkDz = dz;

            if (turret.scale.x !== reachScale) {
              turret.scale.setScalar(reachScale);
              if (heldMount) {
                heldMount.scale.setScalar(1.0 / reachScale);
                heldMount.updateMatrix();
              }
            }

            let tgtX = 0;
            let tgtZ = idleDist;
            let yWrist = 0.96 + (reachScale - 1.0) * 0.45;

            if (playfulHeroPose) {
              tgtX = playfulHeroPose.armLocalX;
              yWrist = playfulHeroPose.armLocalY;
              tgtZ = playfulHeroPose.armLocalZ;
            } else if (phase === 'idle_pickup') {
              const relax = 1.0 - curArmExtend;
              tgtX = px * (1 - relax);
              tgtZ = idleDist + (pz - idleDist) * (1 - relax);
              yWrist = (0.96 + (reachScale - 1.0) * 0.45) - (1 - relax) * 0.54;
            } else if (phase === 'reaching') {
              const eRaw = curArmExtend;
              const e = eRaw * eRaw * (3 - 2 * eRaw);
              tgtX = px * e;
              tgtZ = idleDist + (pz - idleDist) * e;
              yWrist = (0.96 + (reachScale - 1.0) * 0.45) + (0.40 - (0.96 + (reachScale - 1.0) * 0.45)) * e;
            } else if (phase === 'carrying') {
              const s = curArmSwing < 0 ? 0 : curArmSwing > 1 ? 1 : curArmSwing;
              const aStart = Math.atan2(-px, -pz);
              const aEnd = Math.atan2(-dx, -dz);
              let da = aEnd - aStart;
              while (da > Math.PI) da -= Math.PI * 2;
              while (da < -Math.PI) da += Math.PI * 2;
              const rStart = Math.hypot(px, pz);
              const rEnd = Math.hypot(dx, dz);
              const curAng = aStart + da * s;
              const curRad = rStart + (rEnd - rStart) * s;
              tgtX = -Math.sin(curAng) * curRad;
              tgtZ = -Math.cos(curAng) * curRad;
              yWrist = 0.40 + Math.sin(s * Math.PI) * (0.72 * reachScale);
            } else {
              // 'returning': sweep smoothly from drop (1) back to idle hover (0) empty
              const s = curArmSwing < 0 ? 0 : curArmSwing > 1 ? 1 : curArmSwing;
              const aStart = Math.atan2(0, -idleDist);
              const aEnd = Math.atan2(-dx, -dz);
              let da = aEnd - aStart;
              while (da > Math.PI) da -= Math.PI * 2;
              while (da < -Math.PI) da += Math.PI * 2;
              const rStart = idleDist;
              const rEnd = Math.hypot(dx, dz);
              const curAng = aStart + da * s;
              const curRad = rStart + (rEnd - rStart) * s;
              tgtX = -Math.sin(curAng) * curRad;
              tgtZ = -Math.cos(curAng) * curRad;
              yWrist = 0.40 + Math.sin(s * Math.PI) * (0.48 * reachScale) + (1 - s) * 0.56;
            }

            turret.rotation.y = Math.atan2(-tgtX, -tgtZ);
            turret.updateMatrix();

            if (shoulderPivot && elbowPivot && wristPivot) {
              const shoulderWorldY = 0.38 + 0.22 * reachScale;
              const rTarget = Math.max(0.45, Math.min(3.26, Math.hypot(tgtX, tgtZ) / reachScale));
              const dy = (yWrist - shoulderWorldY) / reachScale;
              const dist = Math.min(3.28, Math.max(0.35, Math.hypot(rTarget, dy)));
              const l1 = INSERTER_UPPER_ARM_LEN;
              const l2 = INSERTER_FOREARM_LEN;
              const alpha = Math.atan2(dy, rTarget);
              const cosBeta = Math.max(-0.98, Math.min(0.98, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
              const beta = Math.acos(cosBeta);
              const phi1 = alpha + beta;

              const sRotX = phi1 - Math.PI * 0.5;
              const endR = l1 * Math.cos(phi1);
              const endY = l1 * Math.sin(phi1);
              const phi2 = Math.atan2(dy - endY, rTarget - endR);

              shoulderPivot.rotation.x = sRotX;
              elbowPivot.rotation.x = phi2 - sRotX;
              wristPivot.rotation.x = -phi2;
              shoulderPivot.updateMatrix();
              elbowPivot.updateMatrix();
              wristPivot.updateMatrix();
            }
          }

          const heldItemMesh = group.userData.heldItemMesh as THREE.Mesh | undefined;
          if (heldItemMesh) {
            if (m.holdingItem && !playfulHeroPose) {
              if (ud.lastHeldItemId !== m.holdingItem || !heldItemMesh.visible) {
                ud.lastHeldItemId = m.holdingItem;
                const meta = getCapytorioItemMeta(m.holdingItem);
                const activeShape = meta.shape ?? resolveCapytorioItemShape(m.holdingItem, meta.category);
                const activeGeo = this.itemGeosByShape[activeShape];
                const activeMat = this.getCachedHeldItemMat(meta.colorHex);
                if (heldItemMesh.geometry !== activeGeo) {
                  heldItemMesh.geometry = activeGeo;
                }
                if (heldItemMesh.material !== activeMat) {
                  heldItemMesh.material = activeMat;
                }
                heldItemMesh.visible = true;
              }
            } else if (heldItemMesh.visible) {
              heldItemMesh.visible = false;
              ud.lastHeldItemId = null;
            }
          }

          const jawL = group.userData.jawL as THREE.Object3D | undefined;
          const jawR = group.userData.jawR as THREE.Object3D | undefined;
          if (jawL && jawR) {
            const clampingHero = Boolean(playfulHeroPose?.jawClamped);
            const clamped = clampingHero || m.holdingItem !== null;
            const jawState = clampingHero ? 2 : clamped ? 1 : 0;
            if (ud.lastJawState !== jawState) {
              ud.lastJawState = jawState;
              const jawOffset = clampingHero ? 0.145 : clamped ? 0.115 : 0.165;
              jawL.position.x = -jawOffset;
              jawR.position.x = jawOffset;
              jawL.rotation.z = clamped ? 0.18 : -0.12;
              jawR.rotation.z = clamped ? -0.18 : 0.12;
              jawL.updateMatrix();
              jawR.updateMatrix();
            }
          }
        } else if (m.type === 'furnace' && group.userData.hearthMesh) {
          const hearthMesh = group.userData.hearthMesh as THREE.Mesh;
          const desiredMat =
            m.craftProgress > 0.01 ? this.matFurnaceHearthActive : this.matFurnaceHearthIdle;
          if (hearthMesh.material !== desiredMat) {
            hearthMesh.material = desiredMat;
          }
        } else if (m.type === 'chest') {
          // Locomotive roof radiator fans (zero allocation)
          if (group.userData.gearA) {
            (group.userData.gearA as THREE.Object3D).rotation.y = timeSec * 4.8;
          }
          if (group.userData.gearB) {
            (group.userData.gearB as THREE.Object3D).rotation.y = -timeSec * 4.8;
          }
        }
        }
      }

      // 3D Alt-Mode pooled icon-only badge sprite (zero per-frame allocations)
      if (showAltMode && altSpriteCount < MAX_ALT_MODE_SPRITES) {
        if (this.fillAltModeBadge(engine, m)) {
          const sprite = this.getOrCreateAltModeSprite(altSpriteCount);
          const mat = this.getAltModeMaterial(_altBadgeScratch);
          if (sprite.material !== mat) {
            sprite.material = mat;
          }
          const badgeSpan = ne.span;
          const isPipeFluid =
            m.variantItemId === 'pipe' || m.variantItemId === 'pipe_to_ground';
          const badgeY = isPipeFluid
            ? 1.48
            : badgeSpan >= 3
              ? 3.55
              : badgeSpan === 2
                ? 2.85
                : m.type === 'splitter'
                  ? 1.85
                  : 1.75;
          const pulseScale =
            _altBadgeScratch.iconKind === 'warn_fluid_mix'
              ? 1.0 + 0.16 * Math.sin(timeSec * 8.0)
              : 1.0;
          const badgeSize =
            (isPipeFluid ? 1.04 : badgeSpan >= 3 ? 1.88 : badgeSpan === 2 ? 1.54 : 1.18) *
            subPixelShrink *
            pulseScale;
          if (!hasMachineGroundY) {
            let cachedY = this.batchedGroundYCache.get(m.id);
            if (cachedY === undefined) {
              cachedY = engine.getMachineGroundHeight(m);
              this.batchedGroundYCache.set(m.id, cachedY);
            }
            machineGroundY = cachedY;
            hasMachineGroundY = true;
          }
          sprite.position.set(wx, machineGroundY + badgeY, wz);
          sprite.scale.set(badgeSize, badgeSize, 1);
          sprite.visible = true;
          altSpriteCount++;
        }
      }

      // Render rigid 1:1 items riding along straight, curved, or 2x1 splitter lanes (zero shape distortion).
      // Emit near-camera belts immediately and defer outer-ring belts so nearby items always fill the pool first.
      if (renderItemsAtScale && !useBeltLaneRibbons && m.beltItems.length > 0) {
        const itemScale = subPixelShrink * lod.beltItemScale;
        if (Math.abs(wx - camX) <= nearItemMeters && Math.abs(wz - camZ) <= nearItemMeters) {
          this.emitMachineBeltItems(engine, m, wx, wz, curveShape, itemScale);
        } else {
          _outerBeltItemMachinesScratch.push(m);
          _outerBeltItemWxScratch.push(wx);
          _outerBeltItemWzScratch.push(wz);
          _outerBeltItemCurveScratch.push(curveShape);
        }
      }
        }
      }
    const outerItemScale = subPixelShrink * lod.beltItemScale;
    for (let oi = 0; oi < _outerBeltItemMachinesScratch.length; oi++) {
      this.emitMachineBeltItems(
        engine,
        _outerBeltItemMachinesScratch[oi],
        _outerBeltItemWxScratch[oi],
        _outerBeltItemWzScratch[oi],
        _outerBeltItemCurveScratch[oi],
        outerItemScale
      );
    }
    _outerBeltItemMachinesScratch.length = 0;
    _outerBeltItemWxScratch.length = 0;
    _outerBeltItemWzScratch.length = 0;
    _outerBeltItemCurveScratch.length = 0;
    }
    this.instancedMachineBatcher.endFrame();

    // FFF-442 Off-center yellow drop-lane chevron for placed inserters in Alt-mode (dirty-cached across frames!)
    const dropArrowsDirty =
      showAltMode !== this.lastDropArrowShowAlt ||
      (showAltMode &&
        (engine !== this.lastDropArrowEngine ||
          engine.topologyRevision !== this.lastDropArrowTopoRev ||
          curBeltGroundHeightRev !== this.lastDropArrowGroundRev ||
          Math.abs(subPixelShrink - this.lastDropArrowScale) > 0.004));
    if (dropArrowsDirty) {
      this.lastDropArrowShowAlt = showAltMode;
      this.lastDropArrowEngine = engine;
      this.lastDropArrowTopoRev = engine.topologyRevision;
      this.lastDropArrowGroundRev = curBeltGroundHeightRev;
      this.lastDropArrowScale = subPixelShrink;
      if (showAltMode) {
        const funcIns = this.renderSpatialFunctionalInserters;
        for (let ii = 0; ii < funcIns.length; ii++) {
          const ie = funcIns[ii];
          const im = ie.m;
          this.inserterDropArrowInstanced = this.growInstancedPool(
            this.inserterDropArrowInstanced,
            dropArrowCount + 1,
            dropArrowCount,
            MAX_DYNAMIC_DROP_ARROW_CAPACITY,
            false,
            true
          );
          if (dropArrowCount < this.inserterDropArrowInstanced.instanceMatrix.count) {
            const reach = getCapytorioInserterReach(im.variantItemId);
            const tgtGx = im.gx + ie.fwdDx * reach;
            const tgtGz = im.gz + ie.fwdDz * reach;
            const tgtMachine = engine.getMachineAt(tgtGx, tgtGz);
            const tgtBeltDir =
              tgtMachine &&
              (tgtMachine.type === 'belt' ||
                tgtMachine.type === 'tunnel' ||
                tgtMachine.type === 'splitter')
                ? tgtMachine.dir
                : null;
            computeInserterDropOffsetInto(
              im.dir,
              tgtBeltDir,
              Boolean(im.flipped),
              CAPYTORIO_TILE_SIZE,
              _dropOffsetScratch
            );
            const dropGroundY = engine.getTileGroundHeightAt(tgtGx, tgtGz);
            _dummy.position.set(
              capytorioGridToWorldX(tgtGx) + _dropOffsetScratch.dx,
              dropGroundY + 0.38,
              capytorioGridToWorldZ(tgtGz) + _dropOffsetScratch.dz
            );
            _dummy.rotation.set(0, ie.staticRotY, 0);
            _dummy.scale.setScalar(subPixelShrink);
            _dummy.updateMatrix();
            this.inserterDropArrowInstanced.setMatrixAt(dropArrowCount, _dummy.matrix);
            dropArrowCount++;
          }
        }
        this.lastDropArrowCount = dropArrowCount;
        this.inserterDropArrowInstanced.count = dropArrowCount;
        this.inserterDropArrowInstanced.visible = dropArrowCount > 0;
        if (dropArrowCount > 0) {
          this.inserterDropArrowInstanced.instanceMatrix.needsUpdate = true;
        }
      } else {
        this.lastDropArrowCount = 0;
        this.inserterDropArrowInstanced.count = 0;
        this.inserterDropArrowInstanced.visible = false;
      }
    } else {
      this.inserterDropArrowInstanced.visible = showAltMode && this.lastDropArrowCount > 0;
    }

    // Hide unused pooled Alt-Mode sprites
    this.activeAltSpriteCount = altSpriteCount;
    for (let i = altSpriteCount; i < this.altModeSpritePool.length; i++) {
      this.altModeSpritePool[i].visible = false;
    }

    // Render spilled belt-end items tumbling and resting on the Capytorio meadow (rigid uniform scale, 0 extra draw calls)
    if (renderItemsAtScale && engine.spilledItems.length > 0) {
      for (let si = 0; si < engine.spilledItems.length; si++) {
        const sp = engine.spilledItems[si];
        const meta = getCapytorioItemMeta(sp.item);
        const shape = meta.shape ?? resolveCapytorioItemShape(sp.item, meta.category);
        const idx = _shapeCounts[shape];
        const instMesh = this.ensureItemShapePoolCapacity(shape, idx + 1);
        if (idx >= instMesh.instanceMatrix.count) continue;

        const spGroundY = engine.sampleGroundHeightWorldLocal(sp.lx, sp.lz);
        _dummy.position.set(
          CAPYTORIO_WORLD_ORIGIN_X + sp.lx,
          spGroundY + sp.y + 0.015,
          CAPYTORIO_WORLD_ORIGIN_Z + sp.lz
        );
        _dummy.rotation.order = 'YXZ';
        _dummy.rotation.set(sp.rx, sp.ry, sp.rz);
        _dummy.scale.setScalar(subPixelShrink);
        _dummy.updateMatrix();
        instMesh.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(meta.colorHex);
        instMesh.setColorAt(idx, _color);
        _shapeCounts[shape] = idx + 1;
      }
    }

    // Release out-of-range or demolished composite machine groups back to pool
    for (const [k, group] of this.activeMachineGroups) {
      if (!_activeKeysScratch.has(k)) {
        this.releaseMachineGroup(
          (group.userData.meshKey as string) ?? (group.userData.machineType as string),
          group
        );
        this.activeMachineGroups.delete(k);
      }
    }

    this.beltBucketInstanced.count = beltBucketCount;
    if (beltBucketCount > 0) {
      this.beltBucketInstanced.instanceMatrix.needsUpdate = true;
    }

    if (beltsDirty) {
      this.beltChassisInstanced.count = beltChassisCount;
      this.beltChassisInstanced.instanceMatrix.needsUpdate = true;
      this.beltRailSideInstanced.count = beltRailSideCount;
      this.beltRailSideInstanced.instanceMatrix.needsUpdate = true;
      if (this.beltRailSideInstanced.instanceColor) {
        this.beltRailSideInstanced.instanceColor.needsUpdate = true;
      }
      this.beltSideBridgeInstanced.count = beltSideBridgeCount;
      this.beltSideBridgeInstanced.instanceMatrix.needsUpdate = true;
      this.beltRampSkirtInstanced.count = beltRampSkirtCount;
      this.beltRampSkirtInstanced.instanceMatrix.needsUpdate = true;

      this.beltChassisCurveLeftInstanced.count = beltCurvedLeftCount;
      this.beltChassisCurveLeftInstanced.instanceMatrix.needsUpdate = true;
      this.beltChassisCurveRightInstanced.count = beltCurvedRightCount;
      this.beltChassisCurveRightInstanced.instanceMatrix.needsUpdate = true;
      this.beltRailCurveLeftInstanced.count = beltCurvedLeftCount;
      this.beltRailCurveLeftInstanced.instanceMatrix.needsUpdate = true;
      if (this.beltRailCurveLeftInstanced.instanceColor) {
        this.beltRailCurveLeftInstanced.instanceColor.needsUpdate = true;
      }
      this.beltRailCurveRightInstanced.count = beltCurvedRightCount;
      this.beltRailCurveRightInstanced.instanceMatrix.needsUpdate = true;
      if (this.beltRailCurveRightInstanced.instanceColor) {
        this.beltRailCurveRightInstanced.instanceColor.needsUpdate = true;
      }

      for (let t = 0; t < 3; t++) {
        const dm = this.beltDeckInstancedByTier[t];
        dm.count = _beltTierCounts[t];
        dm.instanceMatrix.needsUpdate = true;

        const clm = this.beltDeckCurveLeftByTier[t];
        clm.count = _curvedLeftTierCounts[t];
        clm.instanceMatrix.needsUpdate = true;

        const crm = this.beltDeckCurveRightByTier[t];
        crm.count = _curvedRightTierCounts[t];
        crm.instanceMatrix.needsUpdate = true;
      }
    }

    // Re-apply classic mechanical belt visibility AFTER any `growInstancedPool()` reallocations above
    // so Living Bio-World Sausage-Dog Belts stand cleanly on bare grass with zero dark-grey belt tracks!
    this.beltChassisInstanced.visible = showClassicBeltMeshes;
    this.beltRailSideInstanced.visible = showClassicBeltMeshes;
    this.beltSideBridgeInstanced.visible = showClassicBeltMeshes;
    this.beltBucketInstanced.visible = showClassicBeltMeshes;
    this.beltRampSkirtInstanced.visible = showClassicBeltMeshes;
    this.beltChassisCurveLeftInstanced.visible = showClassicBeltMeshes;
    this.beltChassisCurveRightInstanced.visible = showClassicBeltMeshes;
    this.beltRailCurveLeftInstanced.visible = showClassicBeltMeshes;
    this.beltRailCurveRightInstanced.visible = showClassicBeltMeshes;
    for (let t = 0; t < 3; t++) {
      this.beltDeckInstancedByTier[t].visible = showClassicBeltMeshes;
      this.beltDeckCurveLeftByTier[t].visible = showClassicBeltMeshes;
      this.beltDeckCurveRightByTier[t].visible = showClassicBeltMeshes;
    }

    profSubEnd('capy_sync_machines');

    // Sync attached Milestone 2 sub-renderers BEFORE flushing shared itemInstancedByShape GPU buffers
    profSubStart('capy_sync_rail_dogs');
    if (this.sausageDogRenderer) {
      const dogViewRadiusM = lod.maxDogCullDistM;
      this.sausageDogRenderer.sync(
        engine.sausageDogSystem,
        this.sharedItemPoolWriter,
        camX,
        camZ,
        dt,
        timeSec,
        visible && !isSpacePlatform,
        altitudeRadius,
        dogViewRadiusM,
        lod.showSausageDogs,
        lod.renderBeltItems,
        lod.showDogIntermediatePaws
      );
    }
    const hasNativeBioKennels = engine.hasNativeBioShiftKennels();
    const bioVisibleNow = visible && isBioTheme;
    this.dogMinerRenderer.root.visible = bioVisibleNow;
    this.bioWorkshopRenderer.root.visible = bioVisibleNow;
    if (bioVisibleNow) {
      this.dogMinerSyncCtx.system = engine.bioDogMinerSystem;
      this.dogMinerSyncCtx.machines = engine.machines.values();
      this.dogMinerSyncCtx.heroLx = engine.heroLocalX;
      this.dogMinerSyncCtx.heroLy = engine.sampleGroundHeightContinuous(
        engine.heroLocalX / CAPYTORIO_TILE_SIZE,
        engine.heroLocalZ / CAPYTORIO_TILE_SIZE
      );
      this.dogMinerSyncCtx.heroLz = engine.heroLocalZ;
      this.dogMinerSyncCtx.timeSec = timeSec;
      const effectiveDogWorkShifts =
        engine.bioSettings.dogWorkShifts && (!engine.bioDogShiftBypass || engine.bioTutorialActive);
      this.dogMinerSyncCtx.dogWorkShiftsEnabled = effectiveDogWorkShifts;
      this.dogMinerSyncCtx.hasNativeKennels = hasNativeBioKennels;
      this.dogMinerSyncCtx.surfaceId = engine.surfaceId;
      this.dogMinerSyncCtx.itemPoolWriter = this.sharedItemPoolWriter;
      this.dogMinerRenderer.sync(this.dogMinerSyncCtx);

      this.bioWorkshopSyncCtx.machines = engine.machines.values();
      this.bioWorkshopSyncCtx.dogMinerSystem = engine.bioDogMinerSystem;
      this.bioWorkshopSyncCtx.itemPoolWriter = this.sharedItemPoolWriter;
      this.bioWorkshopSyncCtx.camX = camX;
      this.bioWorkshopSyncCtx.camZ = camZ;
      this.bioWorkshopSyncCtx.timeSec = timeSec;
      this.bioWorkshopSyncCtx.dogWorkShiftsEnabled = effectiveDogWorkShifts;
      this.bioWorkshopSyncCtx.hasNativeKennels = hasNativeBioKennels;
      this.bioWorkshopSyncCtx.surfaceId = engine.surfaceId;
      this.bioWorkshopSyncCtx.maxViewDistMeters = Math.min(220, Math.max(95, lod.maxDogCullDistM));
      this.bioWorkshopRenderer.sync(this.bioWorkshopSyncCtx);
    }
    if (this.railRenderer) {
      const st = engine.clipboardToolState === 'off' ? engine.selectedTool : 'mine';
      const showSignalBlocks =
        engine.showRailSignalBlocks ||
        st === 'rail' ||
        st === 'rail_ramp' ||
        st === 'rail_support' ||
        st === 'rail_signal' ||
        st === 'rail_chain_signal' ||
        st === 'train_stop';
      const isRailHoverTool =
        engine.selectedTool === 'rail' && engine.clipboardToolState === 'off';
      const isWagonGuideHoverTool =
        engine.clipboardToolState === 'off' &&
        (st === 'train_stop' ||
          st === 'rail_signal' ||
          st === 'rail_chain_signal' ||
          st === 'locomotive' ||
          st === 'cargo_wagon' ||
          st === 'fluid_wagon' ||
          st === 'artillery_wagon');
      if (isRailHoverTool) {
        const hoverElevated =
          engine.railElevatedLayer && engine.isElevatedRailsUnlocked();
        _railHoverGhostScratch.toolKind = 'rail';
        _railHoverGhostScratch.wagonGuides = undefined;
        if (engine.railPlanner && engine.railNetwork) {
          const snapped = engine.railPlanner.snapSinglePiece(
            engine.hoveredGx,
            engine.hoveredGz,
            engine.railDir16,
            hoverElevated,
            engine.railNetwork
          );
          _railHoverGhostScratch.gx = snapped.gx;
          _railHoverGhostScratch.gz = snapped.gz;
          _railHoverGhostScratch.dir16 = snapped.dir16;
          _railHoverGhostScratch.elevated = snapped.elevated;
          _railHoverGhostScratch.kind = snapped.kind;
          _railHoverGhostScratch.curveEndDir16 = snapped.curveEndDir16;
        } else {
          _railHoverGhostScratch.gx = Math.round(engine.hoveredGx / 2) * 2;
          _railHoverGhostScratch.gz = Math.round(engine.hoveredGz / 2) * 2;
          _railHoverGhostScratch.dir16 = engine.railDir16;
          _railHoverGhostScratch.elevated = hoverElevated;
          _railHoverGhostScratch.kind = undefined;
          _railHoverGhostScratch.curveEndDir16 = undefined;
        }
        if (engine.railNetwork) {
          const arrows = engine.railNetwork.getBuildArrowsNear(
            engine.hoveredGx,
            engine.hoveredGz,
            hoverElevated,
            9.5
          );
          _railHoverGhostScratch.buildArrows = arrows;
          let hoveredIdx = -1;
          let bestDSq = 3.2 * 3.2;
          for (let ai = 0; ai < arrows.length; ai++) {
            const a = arrows[ai];
            const dSq =
              (a.gx - engine.hoveredGx) * (a.gx - engine.hoveredGx) +
              (a.gz - engine.hoveredGz) * (a.gz - engine.hoveredGz);
            if (dSq <= bestDSq) {
              bestDSq = dSq;
              hoveredIdx = ai;
            }
          }
          _railHoverGhostScratch.hoveredArrowIndex = hoveredIdx;
        } else {
          _railHoverGhostScratch.buildArrows = undefined;
          _railHoverGhostScratch.hoveredArrowIndex = -1;
        }
        _railHoverGhostScratch.activeAnchor = engine.activeRailPlannerAnchor;
        _railHoverGhostScratch.locked = engine.railGhostLocked;
      } else if (isWagonGuideHoverTool && engine.railNetwork) {
        const hoverElevated =
          st !== 'train_stop' && engine.railElevatedLayer && engine.isElevatedRailsUnlocked();
        const guideDir16 =
          st === 'train_stop' ? (engine.selectedDir & 3) * 4 : engine.railDir16;
        engine.railNetwork.computeWagonAlignmentGuides(
          st,
          engine.hoveredGx,
          engine.hoveredGz,
          guideDir16,
          hoverElevated,
          _railWagonGuidesScratch
        );
        _railHoverGhostScratch.gx = engine.hoveredGx;
        _railHoverGhostScratch.gz = engine.hoveredGz;
        _railHoverGhostScratch.dir16 = guideDir16;
        _railHoverGhostScratch.elevated = hoverElevated;
        _railHoverGhostScratch.kind = undefined;
        _railHoverGhostScratch.curveEndDir16 = undefined;
        _railHoverGhostScratch.toolKind = st;
        _railHoverGhostScratch.wagonGuides = _railWagonGuidesScratch;
        _railHoverGhostScratch.buildArrows = undefined;
        _railHoverGhostScratch.hoveredArrowIndex = -1;
        _railHoverGhostScratch.activeAnchor = null;
        _railHoverGhostScratch.locked = false;
      }
      this.railRenderer.sync(
        engine.railNetwork,
        engine.vehicleSystem,
        engine.activeRailPlannerPreview,
        camX,
        camZ,
        dt,
        timeSec,
        visible,
        altitudeRadius,
        showSignalBlocks,
        isRailHoverTool || (isWagonGuideHoverTool && _railWagonGuidesScratch.length > 0)
          ? _railHoverGhostScratch
          : null,
        engine.embarkedTrainId,
        lod.showRailsAndVehicles
      );
    }

    profSubEnd('capy_sync_rail_dogs');

    let itemsDrawn = 0;
    for (let sIdx = 0; sIdx < CAPYTORIO_ITEM_SHAPES.length; sIdx++) {
      const shape = CAPYTORIO_ITEM_SHAPES[sIdx];
      const inst = this.itemInstancedByShape[shape];
      const nextCount = _shapeCounts[shape];
      if (nextCount === 0) {
        // Empty this frame: skip the buffer upload and hide so draw + shadow passes skip it entirely.
        if (inst.count !== 0 || inst.visible) {
          inst.count = 0;
          inst.visible = false;
        }
        continue;
      }
      inst.count = nextCount;
      inst.visible = true;
      itemsDrawn += nextCount;
      // Upload only the used prefix of each shape's dynamic pool via preallocated ranges (no per-frame allocation).
      const matRange = this.itemMatUpdateRanges[sIdx];
      matRange.count = nextCount * 16;
      inst.instanceMatrix.updateRanges.length = 0;
      inst.instanceMatrix.updateRanges.push(matRange);
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) {
        const colRange = this.itemColorUpdateRanges[sIdx];
        colRange.count = nextCount * 3;
        inst.instanceColor.updateRanges.length = 0;
        inst.instanceColor.updateRanges.push(colRange);
        inst.instanceColor.needsUpdate = true;
      }
    }
    profGauge('belt_items_drawn', itemsDrawn);

    // 4. Update Cursor Hover Tile, Selection Highlights & Multi-Building Paste Ghost
    profSubStart('capy_sync_cursor');
    const showCursorAndRing = altitudeRadius <= 650;
    const isPasteMode = engine.clipboardToolState === 'paste' && engine.clipboard !== null && engine.clipboard.entries.length > 0;
    const isSelectMode =
      engine.clipboardToolState === 'select_copy' ||
      engine.clipboardToolState === 'select_cut' ||
      engine.clipboardToolState === 'select_deconstruct';
    const hasRailPlannerPreview = engine.activeRailPlannerPreview !== null;
    const isRailHoverGhost = !isSelectMode && !isPasteMode && engine.selectedTool === 'rail';
    const isUnselectedMoveMode = !isSelectMode && !isPasteMode && engine.selectedTool === 'none';

    this.cursorGroup.visible =
      showCursorAndRing &&
      !isPasteMode &&
      !hasRailPlannerPreview &&
      !isRailHoverGhost &&
      !isUnselectedMoveMode;
    this.ghostArrowSecondary.visible = false;
    this.ghostArrowSubChevron.visible = false;
    this.tunnelLinkBarMesh.visible = false;
    let tunnelLinkShownByGhost = false;
    let singleHoverGhostBaseType: CapytorioMachineType | null = null;
    let singleHoverGhostVariantId: string | undefined = undefined;
    let singleHoverWx = 0;
    let singleHoverWz = 0;
    let singleHoverY = 0;
    let singleHoverDir: CapytorioDirection = engine.selectedDir;
    let singleHoverValid = false;
    let singleHoverAnchorGx = engine.hoveredGx;
    let singleHoverAnchorGz = engine.hoveredGz;
    let singleHoverFpWidth = 1;
    let singleHoverFpHeight = 1;
    let singleHoverTunnelRole: 'input' | 'output' = 'input';
    let singleHoverIs8WayTurret = false;

    if (
      isSelectMode ||
      engine.selectedTool === 'demolish' ||
      engine.selectedTool === 'mine' ||
      engine.selectedTool === 'inspect' ||
      engine.selectedTool === 'none'
    ) {
      const hWx = capytorioGridToWorldX(engine.hoveredGx);
      const hWz = capytorioGridToWorldZ(engine.hoveredGz);
      const hoverY = engine.getTileGroundHeightAt(engine.hoveredGx, engine.hoveredGz);
      this.cursorGroup.position.set(hWx, hoverY + 0.02, hWz);
      this.cursorGroup.rotation.y = 0;
      this.ghostBodyMesh.scale.set(1, 1, 1);
      if (isSelectMode) {
        const isCut = engine.clipboardToolState === 'select_cut';
        const isDeconstruct = engine.clipboardToolState === 'select_deconstruct';
        this.cursorFrameMat.color.setHex(isDeconstruct ? 0xef4444 : isCut ? 0xf97316 : 0x38bdf8);
        this.cursorFrameMat.emissive.setHex(isDeconstruct ? 0xdc2626 : isCut ? 0xc2410c : 0x0284c7);
      } else if (engine.selectedTool === 'demolish') {
        this.cursorFrameMat.color.setHex(0xef4444);
        this.cursorFrameMat.emissive.setHex(0xdc2626);
      } else {
        this.cursorFrameMat.color.setHex(0xfacc15);
        this.cursorFrameMat.emissive.setHex(0xca8a04);
      }
      this.ghostArrowMesh.visible = false;
    } else {
      const resolvedGhost = resolveCapytorioPlaceableSpec(engine.selectedTool);
      const is8WayGhostTurret = engine.selectedTool === 'flamethrower_turret';
      const preview = engine.resolveSmartPlacementPreviewInto(
        engine.selectedTool,
        engine.hoveredGx,
        engine.hoveredGz,
        this.smartPreviewScratch
      );
      const effectiveDir = preview.dir;
      const fpWidth =
        is8WayGhostTurret && (engine.selectedTurretDir8 & 1) === 1
          ? DIAGONAL_TURRET_FOOTPRINT.width
          : preview.width;
      const fpHeight =
        is8WayGhostTurret && (engine.selectedTurretDir8 & 1) === 1
          ? DIAGONAL_TURRET_FOOTPRINT.height
          : preview.height;
      const anchorGx = preview.anchorGx;
      const anchorGz = preview.anchorGz;
      const hWx = capytorioMachineCenterWorldX(anchorGx, fpWidth);
      const hWz = capytorioMachineCenterWorldZ(anchorGz, fpHeight);
      const ghostY = engine.sampleGroundHeightContinuous(
        anchorGx + (fpWidth - 1) * 0.5,
        anchorGz + (fpHeight - 1) * 0.5
      );
      this.cursorGroup.position.set(hWx, ghostY + 0.02, hWz);
      this.cursorGroup.rotation.y = 0;
      this.ghostBodyMesh.scale.set(fpWidth, 1, fpHeight);

      const allowWater = engine.selectedTool === 'offshore_pump';
      const allowReplaceBelts =
        resolvedGhost?.baseType === 'splitter' || resolvedGhost?.baseType === 'tunnel';
      const canReplaceChest = engine.canFastReplaceChestAt(
        anchorGx,
        anchorGz,
        engine.selectedTool
      );
      const existingAtHover = engine.getMachineAt(engine.hoveredGx, engine.hoveredGz);
      const existingSameTool = Boolean(
        resolvedGhost &&
          existingAtHover &&
          existingAtHover.type === resolvedGhost.baseType &&
          (existingAtHover.variantItemId ?? existingAtHover.type) === resolvedGhost.id
      );
      const fits =
        canReplaceChest ||
        existingSameTool ||
        engine.canFootprintFit(
          anchorGx,
          anchorGz,
          fpWidth,
          fpHeight,
          undefined,
          allowWater,
          allowReplaceBelts
        );
      const validDrill =
        allowWater ||
        resolvedGhost?.baseType !== 'drill' ||
        engine.findFirstOreInMiningArea(
          anchorGx,
          anchorGz,
          fpWidth,
          fpHeight,
          engine.selectedTool,
          engine.selectedTool === 'pumpjack' ? 'oil' : 'solid'
        ) !== null;
      const validPlace = fits && validDrill;
      this.cursorFrameMat.color.setHex(validPlace ? 0x22c55e : 0xef4444);
      this.cursorFrameMat.emissive.setHex(validPlace ? 0x16a34a : 0xb91c1c);
      this.ghostArrowMat.color.setHex(validPlace ? 0xfde047 : 0xff4d4f);

      const dirRotY = dirToRotY(effectiveDir);
      if (existingSameTool) {
        // When hovering an existing identical machine (tap to rotate), hide duplicate ghost arrow
        // because Step 5 renders the crisp existing-machine rotation arrow cleanly above it.
        this.ghostArrowMesh.visible = false;
      } else if (isCapytorioInserterToolId(engine.selectedTool)) {
        const reach = getCapytorioInserterReach(engine.selectedTool);
        const tgtGx = anchorGx + DIR_DX[effectiveDir] * reach;
        const tgtGz = anchorGz + DIR_DZ[effectiveDir] * reach;
        const tgtMachine = engine.getMachineAt(tgtGx, tgtGz);
        const tgtBeltDir =
          tgtMachine &&
          (tgtMachine.type === 'belt' ||
            tgtMachine.type === 'tunnel' ||
            tgtMachine.type === 'splitter')
            ? tgtMachine.dir
            : null;
        computeInserterDropOffsetInto(
          effectiveDir,
          tgtBeltDir,
          engine.selectedFlipped,
          CAPYTORIO_TILE_SIZE,
          _dropOffsetScratch
        );
        this.ghostArrowMesh.position.set(
          DIR_DX[effectiveDir] * reach * CAPYTORIO_TILE_SIZE + _dropOffsetScratch.dx,
          0.74,
          DIR_DZ[effectiveDir] * reach * CAPYTORIO_TILE_SIZE + _dropOffsetScratch.dz
        );
        this.ghostArrowMesh.rotation.y = dirRotY;
        this.ghostArrowMesh.visible = true;
      } else if (is8WayGhostTurret) {
        const yaw = -(engine.selectedTurretDir8 * (Math.PI * 0.25));
        const arrowOffset = Math.max(fpWidth, fpHeight) * CAPYTORIO_TILE_SIZE * 0.28;
        this.ghostArrowMesh.position.set(
          -Math.sin(yaw) * arrowOffset,
          0.92,
          -Math.cos(yaw) * arrowOffset
        );
        this.ghostArrowMesh.rotation.y = yaw;
        this.ghostArrowMesh.visible = true;
      } else if (resolvedGhost?.baseType === 'splitter') {
        // Twin side-by-side high-contrast arrows centered over BOTH left and right splitter channels
        const rightDx = -DIR_DZ[effectiveDir];
        const rightDz = DIR_DX[effectiveDir];
        const laneOff = CAPYTORIO_TILE_SIZE * 0.5;
        const fwdOff = 0.22;
        this.ghostArrowMesh.position.set(
          -rightDx * laneOff + DIR_DX[effectiveDir] * fwdOff,
          1.26,
          -rightDz * laneOff + DIR_DZ[effectiveDir] * fwdOff
        );
        this.ghostArrowMesh.rotation.y = dirRotY;
        this.ghostArrowMesh.visible = true;
        this.ghostArrowSecondary.position.set(
          rightDx * laneOff + DIR_DX[effectiveDir] * fwdOff,
          1.26,
          rightDz * laneOff + DIR_DZ[effectiveDir] * fwdOff
        );
        this.ghostArrowSecondary.rotation.y = dirRotY;
        this.ghostArrowSecondary.visible = true;
      } else if (resolvedGhost?.baseType === 'tunnel') {
        // High-contrast arrow above hood + role-positioned chevron on the open belt half
        const isOut = preview.tunnelRole === 'output';
        const fwdDx = DIR_DX[effectiveDir];
        const fwdDz = DIR_DZ[effectiveDir];
        const hoodOff = isOut ? -0.35 : 0.35;
        const openOff = isOut ? 0.72 : -0.72;
        this.ghostArrowMesh.position.set(fwdDx * hoodOff, 1.18, fwdDz * hoodOff);
        this.ghostArrowMesh.rotation.y = dirRotY;
        this.ghostArrowMesh.visible = true;
        this.ghostArrowSubChevron.position.set(fwdDx * openOff, 0.58, fwdDz * openOff);
        this.ghostArrowSubChevron.rotation.y = dirRotY;
        this.ghostArrowSubChevron.visible = true;
        if (preview.tunnelPartner && showCursorAndRing && !isPasteMode && !hasRailPlannerPreview) {
          const pWx = capytorioGridToWorldX(preview.tunnelPartner.gx);
          const pWz = capytorioGridToWorldZ(preview.tunnelPartner.gz);
          const pY = engine.getMachineGroundHeight(preview.tunnelPartner);
          const spanLen = Math.hypot(pWx - hWx, pWz - hWz);
          if (spanLen > 0.1) {
            this.tunnelLinkBarMat.color.setHex(validPlace ? 0xfde047 : 0xff4d4f);
            this.tunnelLinkBarMesh.position.set(
              (hWx + pWx) * 0.5,
              Math.max(ghostY, pY) + 0.78,
              (hWz + pWz) * 0.5
            );
            this.tunnelLinkBarMesh.rotation.set(0, dirRotY, 0);
            this.tunnelLinkBarMesh.scale.set(1, 1, spanLen);
            this.tunnelLinkBarMesh.visible = true;
            tunnelLinkShownByGhost = true;
          }
        }
      } else if (resolvedGhost?.baseType === 'belt') {
        this.ghostArrowMesh.position.set(0, 0.68, 0);
        this.ghostArrowMesh.rotation.y = dirRotY;
        this.ghostArrowMesh.visible = true;
      } else {
        const arrowOffset = Math.max(fpWidth, fpHeight) * CAPYTORIO_TILE_SIZE * 0.24;
        let lateralArrowX = 0;
        let lateralArrowZ = 0;
        if (engine.selectedTool === 'burner_mining_drill') {
          const sideSign = engine.selectedFlipped ? 1 : -1;
          const sideDist = CAPYTORIO_TILE_SIZE * 0.5;
          lateralArrowX = -DIR_DZ[effectiveDir] * sideSign * sideDist;
          lateralArrowZ = DIR_DX[effectiveDir] * sideSign * sideDist;
        }
        this.ghostArrowMesh.position.set(
          DIR_DX[effectiveDir] * arrowOffset + lateralArrowX,
          0.92,
          DIR_DZ[effectiveDir] * arrowOffset + lateralArrowZ
        );
        this.ghostArrowMesh.rotation.y = dirRotY;
        this.ghostArrowMesh.visible = true;
      }

      if (resolvedGhost && !existingSameTool) {
        singleHoverGhostBaseType = resolvedGhost.baseType;
        singleHoverGhostVariantId = resolvedGhost.id;
        singleHoverWx = hWx;
        singleHoverWz = hWz;
        singleHoverY = ghostY;
        singleHoverDir = effectiveDir;
        singleHoverValid = validPlace;
        singleHoverAnchorGx = anchorGx;
        singleHoverAnchorGz = anchorGz;
        singleHoverFpWidth = fpWidth;
        singleHoverFpHeight = fpHeight;
        singleHoverTunnelRole = preview.tunnelRole;
        singleHoverIs8WayTurret = is8WayGhostTurret;
      }
    }

    // 4b. Pooled 3D Selection Footprint & Transparent 3D Blueprint Ghost Items (zero per-frame allocations)
    for (const meshKey of this.ghostPoolByType.keys()) {
      _ghostUsedCountsByKey.set(meshKey, 0);
    }

    let bpTileCount = 0;
    if (showCursorAndRing && isPasteMode && engine.clipboard) {
      this.bpTileMat.opacity = 0.22;
      _blueprintStockScratch.clear();
      _blueprintPlannedTilesScratch.clear();
      _ghostBeltLookup.clear();
      _ghostFluidPortLookup.clear();
      const entries = engine.clipboard.entries;
      const anchorGx = engine.pasteAnchor ? engine.pasteAnchor.gx : engine.hoveredGx;
      const anchorGz = engine.pasteAnchor ? engine.pasteAnchor.gz : engine.hoveredGz;

      // First pass: index belt-compatible blueprint entries (including all tiles of 2x1 splitters)
      // and detect whether any blueprint entry is a regular `pipe` needing neighbor-mask arms
      let hasPipeGhost = false;
      for (let i = 0; i < entries.length && i < MAX_BLUEPRINT_GHOST_TILES; i++) {
        const entry = entries[i];
        const eVariant = resolveCapytorioPlaceableSpec(entry.toolId)?.id ?? entry.toolId;
        if (eVariant === 'pipe') {
          hasPipeGhost = true;
        }
        if (
          entry.baseType === 'belt' ||
          entry.baseType === 'splitter' ||
          entry.baseType === 'tunnel'
        ) {
          const efp = getCapytorioToolFootprint(entry.toolId, entry.dir);
          for (let ox = 0; ox < efp.width; ox++) {
            for (let oz = 0; oz < efp.height; oz++) {
              _ghostBeltLookup.set(tileKey(anchorGx + entry.dx + ox, anchorGz + entry.dz + oz), entry);
            }
          }
        }
      }
      if (hasPipeGhost) {
        engine.ensureFluidNetworkSynced();
        for (let i = 0; i < entries.length && i < MAX_BLUEPRINT_GHOST_TILES; i++) {
          const entry = entries[i];
          const eVariant = resolveCapytorioPlaceableSpec(entry.toolId)?.id ?? entry.toolId;
          const fluidTpls = getMachineFluidBoxTemplates(
            entry.baseType,
            eVariant,
            anchorGx + entry.dx,
            anchorGz + entry.dz,
            entry.dir,
            entry.recipeId,
            engine.surfaceId,
            eVariant === 'electric_mining_drill' || eVariant === 'big_mining_drill'
              ? engine.doesMiningDrillRequireFluid(
                  anchorGx + entry.dx,
                  anchorGz + entry.dz,
                  eVariant
                )
              : true,
            Boolean(entry.flipped),
            eVariant === 'flamethrower_turret' ? entry.turretDir8 : undefined
          );
          for (let ti = 0; ti < fluidTpls.length; ti++) {
            const ports = fluidTpls[ti].ports;
            for (let pi = 0; pi < ports.length; pi++) {
              const p = ports[pi];
              _ghostFluidPortLookup.add(portEdgeKey(p.gx, p.gz, p.outDir));
            }
          }
        }
      }

      for (let i = 0; i < entries.length && bpTileCount < MAX_BLUEPRINT_GHOST_TILES; i++) {
        const entry = entries[i];
        const gx = anchorGx + entry.dx;
        const gz = anchorGz + entry.dz;
        const efp =
          entry.toolId === 'flamethrower_turret' &&
          entry.turretDir8 !== undefined &&
          (entry.turretDir8 & 1) === 1
            ? DIAGONAL_TURRET_FOOTPRINT
            : getCapytorioToolFootprint(entry.toolId, entry.dir);
        const existingAt = engine.machines.get(tileKey(gx, gz));
        let selfOverlaps = false;
        for (let ox = 0; ox < efp.width && !selfOverlaps; ox++) {
          for (let oz = 0; oz < efp.height; oz++) {
            if (_blueprintPlannedTilesScratch.has(tileKey(gx + ox, gz + oz))) {
              selfOverlaps = true;
              break;
            }
          }
        }
        const entryVariant = resolveCapytorioPlaceableSpec(entry.toolId)?.id ?? entry.toolId;
        const canOverlayExisting =
          (Boolean(existingAt) && engine.canFastReplaceChestAt(gx, gz, entry.toolId)) ||
          (engine.clipboard.mode !== 'cut' &&
            Boolean(existingAt) &&
            existingAt!.type === entry.baseType &&
            (entry.baseType === 'assembler' ||
              entry.baseType === 'splitter' ||
              (entry.baseType === 'inserter' &&
                isCapytorioFunctionalInserter(existingAt!) &&
                isCapytorioFunctionalInserter({ type: entry.baseType, variantItemId: entryVariant })) ||
              (entry.baseType === 'chest' &&
                isCapytorioStorageChest(existingAt!) &&
                isCapytorioStorageChest({ type: entry.baseType, variantItemId: entryVariant }))));
        let valid = !selfOverlaps;
        if (valid && canOverlayExisting) {
          valid = true;
        } else if (
          !valid ||
          !engine.canFootprintFit(
            gx,
            gz,
            efp.width,
            efp.height,
            undefined,
            entry.toolId === 'offshore_pump',
            entry.baseType === 'splitter'
          )
        ) {
          valid = false;
        } else {
          if (
            entry.baseType === 'drill' &&
            entry.toolId !== 'offshore_pump' &&
            !engine.findFirstOreInMiningArea(
              gx,
              gz,
              efp.width,
              efp.height,
              entry.toolId,
              entry.toolId === 'pumpjack' ? 'oil' : 'solid'
            )
          ) {
            valid = false;
          } else {
            const spec = resolveCapytorioPlaceableSpec(entry.toolId);
            if (!spec) {
              valid = false;
            } else if (!engine.freeBuildMode) {
              const stockKey = spec.id;
              const used = _blueprintStockScratch.get(stockKey) ?? 0;
              const avail = engine.getPocketItemCount(spec.id);
              if (avail - used < 1) {
                valid = false;
              } else {
                _blueprintStockScratch.set(stockKey, used + 1);
              }
            }
          }
        }
        if (valid) {
          for (let ox = 0; ox < efp.width; ox++) {
            for (let oz = 0; oz < efp.height; oz++) {
              _blueprintPlannedTilesScratch.add(tileKey(gx + ox, gz + oz));
            }
          }
        }
        const wx = capytorioMachineCenterWorldX(gx, efp.width);
        const wz = capytorioMachineCenterWorldZ(gz, efp.height);
        const bpGroundY = engine.sampleGroundHeightContinuous(
          gx + (efp.width - 1) * 0.5,
          gz + (efp.height - 1) * 0.5
        );
        _dummy.position.set(wx, bpGroundY + 0.04, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(efp.width, 1, efp.height);
        _dummy.updateMatrix();
        this.blueprintTileInstanced.setMatrixAt(bpTileCount, _dummy.matrix);
        _color.setHex(valid ? 0x22c55e : 0xef4444);
        this.blueprintTileInstanced.setColorAt(bpTileCount, _color);
        bpTileCount++;

        const ghostGroup = this.acquireGhostGroup(entry.baseType, entry.toolId);
        resolveMachineVisualScale(
          entry.baseType,
          entry.toolId,
          efp.width,
          efp.height,
          _scaleScratch
        );
        ghostGroup.position.set(wx, bpGroundY, wz);
        const pipeGhostArms = ghostGroup.userData.pipeGhostArms as THREE.Mesh[] | undefined;
        if (pipeGhostArms) {
          // Regular pipe arms are indexed in world cardinal directions (N=0, E=1, S=2, W=3)
          ghostGroup.rotation.set(0, 0, 0);
          const mask = engine.fluidNetwork.computePipePreviewNeighborMask(
            gx,
            gz,
            _ghostFluidPortLookup
          );
          for (let d = 0; d < 4; d++) {
            pipeGhostArms[d].visible = (mask & (1 << d)) !== 0;
          }
        } else {
          const ghostRotY =
            entry.toolId === 'flamethrower_turret' && typeof entry.turretDir8 === 'number'
              ? -(entry.turretDir8 * (Math.PI * 0.25))
              : dirToRotY(entry.dir);
          ghostGroup.rotation.set(0, ghostRotY, 0);
        }
        const ghostMirrorX = entry.flipped && shouldMirrorFluidBuildingX(entry.toolId) ? -1 : 1;
        ghostGroup.scale.set(
          ghostMirrorX * _scaleScratch[0] * subPixelShrink,
          _scaleScratch[1] * subPixelShrink,
          _scaleScratch[2] * subPixelShrink
        );
        syncAsymmetricBuildingFlip(ghostGroup, Boolean(entry.flipped));
        if (entry.baseType === 'belt') {
          const shape = this.getGhostBeltCurveShape(gx, gz, entry.dir, engine);
          const variants = ghostGroup.userData.beltVariants as
            | { straight: THREE.Group; curveLeft: THREE.Group; curveRight: THREE.Group }
            | undefined;
          if (variants) {
            variants.straight.visible = shape === 'straight';
            variants.curveLeft.visible = shape === 'curveLeft';
            variants.curveRight.visible = shape === 'curveRight';
          }
        }
        this.applyGhostMaterialState(ghostGroup, valid);
        ghostGroup.visible = true;
      }
    } else if (
      showCursorAndRing &&
      isSelectMode &&
      (engine.previewSelectedKeys.size > 0 || engine.previewSelectedExtraTiles.size > 0)
    ) {
      this.bpTileMat.opacity = 0.46;
      const selColor =
        engine.clipboardToolState === 'select_deconstruct'
          ? 0xef4444
          : engine.clipboardToolState === 'select_cut'
            ? 0xf97316
            : 0x38bdf8;
      for (const key of engine.previewSelectedKeys) {
        if (bpTileCount >= MAX_BLUEPRINT_GHOST_TILES) break;
        const m = engine.machines.get(key);
        if (!m) continue;
        const mfp = engine.getMachineFootprint(m);
        const wx = capytorioMachineCenterWorldX(m.gx, mfp.width);
        const wz = capytorioMachineCenterWorldZ(m.gz, mfp.height);
        const selGroundY = engine.getMachineGroundHeight(m);
        _dummy.position.set(wx, selGroundY + 0.08, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(mfp.width, 1, mfp.height);
        _dummy.updateMatrix();
        this.blueprintTileInstanced.setMatrixAt(bpTileCount, _dummy.matrix);
        _color.setHex(selColor);
        this.blueprintTileInstanced.setColorAt(bpTileCount, _color);
        bpTileCount++;
      }
      for (const key of engine.previewSelectedExtraTiles) {
        if (bpTileCount >= MAX_BLUEPRINT_GHOST_TILES) break;
        const comma = key.indexOf(',');
        if (comma <= 0) continue;
        const gx = Number(key.slice(0, comma));
        const gz = Number(key.slice(comma + 1));
        if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
        const extraGroundY = engine.getTileGroundHeightAt(gx, gz);
        _dummy.position.set(capytorioGridToWorldX(gx), extraGroundY + 0.09, capytorioGridToWorldZ(gz));
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.blueprintTileInstanced.setMatrixAt(bpTileCount, _dummy.matrix);
        _color.setHex(selColor);
        this.blueprintTileInstanced.setColorAt(bpTileCount, _color);
        bpTileCount++;
      }
    } else if (
      showCursorAndRing &&
      !isPasteMode &&
      !isSelectMode &&
      !hasRailPlannerPreview &&
      !isRailHoverGhost &&
      singleHoverGhostBaseType !== null
    ) {
      const ghostGroup = this.acquireGhostGroup(
        singleHoverGhostBaseType,
        singleHoverGhostVariantId
      );
      resolveMachineVisualScale(
        singleHoverGhostBaseType,
        singleHoverGhostVariantId,
        singleHoverFpWidth,
        singleHoverFpHeight,
        _scaleScratch
      );
      ghostGroup.position.set(singleHoverWx, singleHoverY, singleHoverWz);
      const pipeGhostArms = ghostGroup.userData.pipeGhostArms as THREE.Mesh[] | undefined;
      if (pipeGhostArms) {
        engine.ensureFluidNetworkSynced();
        _ghostFluidPortLookup.clear();
        ghostGroup.rotation.set(0, 0, 0);
        const mask = engine.fluidNetwork.computePipePreviewNeighborMask(
          singleHoverAnchorGx,
          singleHoverAnchorGz,
          _ghostFluidPortLookup
        );
        for (let d = 0; d < 4; d++) {
          pipeGhostArms[d].visible = (mask & (1 << d)) !== 0;
        }
      } else {
        const ghostRotY = singleHoverIs8WayTurret
          ? -(engine.selectedTurretDir8 * (Math.PI * 0.25))
          : dirToRotY(singleHoverDir);
        ghostGroup.rotation.set(0, ghostRotY, 0);
      }
      const ghostMirrorX =
        engine.selectedFlipped && shouldMirrorFluidBuildingX(singleHoverGhostVariantId) ? -1 : 1;
      ghostGroup.scale.set(
        ghostMirrorX * _scaleScratch[0],
        _scaleScratch[1],
        _scaleScratch[2]
      );
      syncAsymmetricBuildingFlip(ghostGroup, engine.selectedFlipped);
      if (singleHoverGhostBaseType === 'belt') {
        _ghostBeltLookup.clear();
        const shape = this.getGhostBeltCurveShape(
          singleHoverAnchorGx,
          singleHoverAnchorGz,
          singleHoverDir,
          engine
        );
        const variants = ghostGroup.userData.beltVariants as
          | { straight: THREE.Group; curveLeft: THREE.Group; curveRight: THREE.Group }
          | undefined;
        if (variants) {
          variants.straight.visible = shape === 'straight';
          variants.curveLeft.visible = shape === 'curveLeft';
          variants.curveRight.visible = shape === 'curveRight';
        }
      } else if (singleHoverGhostBaseType === 'tunnel') {
        const isOut = singleHoverTunnelRole === 'output';
        const inputRoot = ghostGroup.userData.tunnelInputRoot as THREE.Object3D | undefined;
        const outputRoot = ghostGroup.userData.tunnelOutputRoot as THREE.Object3D | undefined;
        if (inputRoot) inputRoot.visible = !isOut;
        if (outputRoot) outputRoot.visible = isOut;
      }
      this.applyGhostMaterialState(ghostGroup, singleHoverValid);
      ghostGroup.visible = true;
    }

    // Hide any unused pooled transparent 3D ghost models
    for (const [meshKey, pool] of this.ghostPoolByType) {
      const used = _ghostUsedCountsByKey.get(meshKey) ?? 0;
      for (let i = used; i < pool.length; i++) {
        pool[i].visible = false;
      }
    }

    if (bpTileCount > 0 || this.lastBlueprintTileCount > 0) {
      this.blueprintTileInstanced.count = bpTileCount;
      this.blueprintTileInstanced.instanceMatrix.needsUpdate = true;
      if (this.blueprintTileInstanced.instanceColor) {
        this.blueprintTileInstanced.instanceColor.needsUpdate = true;
      }
      this.lastBlueprintTileCount = bpTileCount;
    }

    // 4b. Map Resource & Factory Search Highlights / Pinned Beacons (FFF-426)
    const searchHighlights = engine.mapSearchHighlights;
    const searchCount =
      altitudeRadius <= 2800 && searchHighlights && searchHighlights.length > 0
        ? Math.min(64, searchHighlights.length)
        : 0;
    if (searchCount > 0 || this.lastMapSearchHighlightCount > 0) {
      const altScale = Math.max(1.0, Math.min(4.5, altitudeRadius / 110));
      const pulse = 1.0 + 0.14 * Math.sin(timeSec * 5.2);
      for (let i = 0; i < searchCount; i++) {
        const h = searchHighlights[i];
        const wx = capytorioGridToWorldX(h.gx);
        const wz = capytorioGridToWorldZ(h.gz);
        const ringRadiusM =
          Math.max(2.2, Math.max(h.radiusTiles, 1.4) * CAPYTORIO_TILE_SIZE * 0.78) *
          pulse *
          Math.max(1.0, altScale * 0.65);
        _dummy.position.set(wx, 0.35 + altScale * 0.25, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(ringRadiusM, 1, ringRadiusM);
        _dummy.updateMatrix();
        this.mapSearchRingInstanced.setMatrixAt(i, _dummy.matrix);
        _color.setHex(h.colorHex || 0x38bdf8);
        this.mapSearchRingInstanced.setColorAt(i, _color);

        const beaconH = (h.pinned ? 14 : 9) * altScale;
        const beaconW = (h.pinned ? 1.25 : 0.85) * Math.max(1.0, altScale * 0.7);
        _dummy.position.set(wx, 0.2, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(beaconW, beaconH, beaconW);
        _dummy.updateMatrix();
        this.mapSearchBeaconInstanced.setMatrixAt(i, _dummy.matrix);
        this.mapSearchBeaconInstanced.setColorAt(i, _color);
      }
      this.mapSearchRingInstanced.count = searchCount;
      this.mapSearchBeaconInstanced.count = searchCount;
      this.mapSearchRingInstanced.instanceMatrix.needsUpdate = true;
      this.mapSearchBeaconInstanced.instanceMatrix.needsUpdate = true;
      if (this.mapSearchRingInstanced.instanceColor) {
        this.mapSearchRingInstanced.instanceColor.needsUpdate = true;
      }
      if (this.mapSearchBeaconInstanced.instanceColor) {
        this.mapSearchBeaconInstanced.instanceColor.needsUpdate = true;
      }
      this.lastMapSearchHighlightCount = searchCount;
    }

    // 5. Universal Inspected Tile / Entity Selection Halo + Extended Mining-Drill + Tile Overlay
    let miningOverlayCount = 0;
    if (showCursorAndRing) {
      let inspGx: number | null = null;
      let inspGz: number | null = null;
      if (engine.inspectedTile) {
        inspGx = engine.inspectedTile.gx;
        inspGz = engine.inspectedTile.gz;
      } else if (engine.inspectedKey) {
        const insp = engine.machines.get(engine.inspectedKey);
        if (insp) {
          inspGx = insp.gx;
          inspGz = insp.gz;
        }
      }
      const inspMachine =
        inspGx !== null && inspGz !== null ? engine.getMachineAt(inspGx, inspGz) ?? null : null;
      if (inspGx !== null && inspGz !== null) {
        if (inspMachine) {
          const ifp = engine.getMachineFootprint(inspMachine);
          const inspY = engine.getMachineGroundHeight(inspMachine);
          this.inspectRingMesh.visible = true;
          this.inspectRingMesh.position.set(
            capytorioMachineCenterWorldX(inspMachine.gx, ifp.width),
            inspY + 0.06,
            capytorioMachineCenterWorldZ(inspMachine.gz, ifp.height)
          );
          this.inspectRingMesh.scale.set(
            ifp.width >= 2 ? ifp.width * 0.94 : 1,
            1,
            ifp.height >= 2 ? ifp.height * 0.94 : 1
          );
        } else {
          const inspY = engine.getTileGroundHeightAt(inspGx, inspGz);
          this.inspectRingMesh.visible = true;
          this.inspectRingMesh.position.set(
            capytorioGridToWorldX(inspGx),
            inspY + 0.06,
            capytorioGridToWorldZ(inspGz)
          );
          this.inspectRingMesh.scale.set(1, 1, 1);
        }
      } else {
        this.inspectRingMesh.visible = false;
      }

      // High-contrast orientation arrow overlay for existing machines when inspected,
      // just rotated (within 2.4s), or hovered directly with inspect/mine/same tool.
      let arrowTargetMachine: CapytorioMachine | null = null;
      let isRecentlyRotated = false;
      const nowMs = Date.now();
      if (
        engine.lastRotatedMachineId !== null &&
        engine.lastRotatedMachineKey !== null &&
        nowMs - engine.lastRotatedAtMs <= 2400
      ) {
        const rotM = engine.machines.get(engine.lastRotatedMachineKey) ?? null;
        if (rotM && rotM.id === engine.lastRotatedMachineId) {
          arrowTargetMachine = rotM;
          isRecentlyRotated = true;
        }
      }
      if (!arrowTargetMachine && inspMachine) {
        arrowTargetMachine = inspMachine;
      }
      if (!arrowTargetMachine && !isPasteMode && !isSelectMode) {
        const hoverM = engine.getMachineAt(engine.hoveredGx, engine.hoveredGz) ?? null;
        if (hoverM) {
          const hoveredTool = resolveCapytorioPlaceableSpec(engine.selectedTool);
          const sameHoverTool = Boolean(
            hoveredTool &&
              hoverM.type === hoveredTool.baseType &&
              (hoverM.variantItemId ?? hoverM.type) === hoveredTool.id
          );
          if (
            engine.selectedTool === 'mine' ||
            engine.selectedTool === 'inspect' ||
            sameHoverTool
          ) {
            arrowTargetMachine = hoverM;
          }
        }
      }

      const isDirectionalMachine = Boolean(
        arrowTargetMachine &&
          (arrowTargetMachine.type === 'belt' ||
            arrowTargetMachine.type === 'splitter' ||
            arrowTargetMachine.type === 'tunnel' ||
            arrowTargetMachine.type === 'inserter' ||
            arrowTargetMachine.type === 'drill' ||
            arrowTargetMachine.variantItemId === 'pump' ||
            arrowTargetMachine.variantItemId === 'offshore_pump')
      );
      if (arrowTargetMachine && isDirectionalMachine) {
        const afp = engine.getMachineFootprint(arrowTargetMachine);
        const aWx = capytorioMachineCenterWorldX(arrowTargetMachine.gx, afp.width);
        const aWz = capytorioMachineCenterWorldZ(arrowTargetMachine.gz, afp.height);
        const aY = engine.getMachineGroundHeight(arrowTargetMachine);
        const aRotY = dirToRotY(arrowTargetMachine.dir);
        this.inspectArrowGroup.position.set(aWx, aY, aWz);
        this.inspectArrowGroup.visible = true;
        this.inspectArrowMat.color.setHex(isRecentlyRotated ? 0xfde047 : 0x38bdf8);
        this.inspectArrowSecondary.visible = false;

        if (arrowTargetMachine.type === 'splitter') {
          const rDx = -DIR_DZ[arrowTargetMachine.dir];
          const rDz = DIR_DX[arrowTargetMachine.dir];
          const laneOff = CAPYTORIO_TILE_SIZE * 0.5;
          const fwdOff = 0.22;
          this.inspectArrowPrimary.position.set(
            -rDx * laneOff + DIR_DX[arrowTargetMachine.dir] * fwdOff,
            1.3,
            -rDz * laneOff + DIR_DZ[arrowTargetMachine.dir] * fwdOff
          );
          this.inspectArrowPrimary.rotation.y = aRotY;
          this.inspectArrowSecondary.position.set(
            rDx * laneOff + DIR_DX[arrowTargetMachine.dir] * fwdOff,
            1.3,
            rDz * laneOff + DIR_DZ[arrowTargetMachine.dir] * fwdOff
          );
          this.inspectArrowSecondary.rotation.y = aRotY;
          this.inspectArrowSecondary.visible = true;
        } else if (arrowTargetMachine.type === 'tunnel') {
          const isOut = engine.getTunnelRole(arrowTargetMachine) === 'output';
          const fwdOff = isOut ? -0.3 : 0.3;
          this.inspectArrowPrimary.position.set(
            DIR_DX[arrowTargetMachine.dir] * fwdOff,
            1.24,
            DIR_DZ[arrowTargetMachine.dir] * fwdOff
          );
          this.inspectArrowPrimary.rotation.y = aRotY;
          if (!tunnelLinkShownByGhost) {
            const partner = engine.getTunnelPartner(arrowTargetMachine);
            if (partner) {
              const pWx = capytorioGridToWorldX(partner.gx);
              const pWz = capytorioGridToWorldZ(partner.gz);
              const pY = engine.getMachineGroundHeight(partner);
              const spanLen = Math.hypot(pWx - aWx, pWz - aWz);
              if (spanLen > 0.1) {
                this.tunnelLinkBarMat.color.setHex(isRecentlyRotated ? 0xfde047 : 0x38bdf8);
                this.tunnelLinkBarMesh.position.set(
                  (aWx + pWx) * 0.5,
                  Math.max(aY, pY) + 0.78,
                  (aWz + pWz) * 0.5
                );
                this.tunnelLinkBarMesh.rotation.set(0, aRotY, 0);
                this.tunnelLinkBarMesh.scale.set(1, 1, spanLen);
                this.tunnelLinkBarMesh.visible = true;
              }
            }
          }
        } else if (arrowTargetMachine.type === 'belt') {
          this.inspectArrowPrimary.position.set(0, 0.72, 0);
          this.inspectArrowPrimary.rotation.y = aRotY;
        } else {
          const off = Math.max(afp.width, afp.height) * CAPYTORIO_TILE_SIZE * 0.24;
          this.inspectArrowPrimary.position.set(
            DIR_DX[arrowTargetMachine.dir] * off,
            1.02,
            DIR_DZ[arrowTargetMachine.dir] * off
          );
          this.inspectArrowPrimary.rotation.y = aRotY;
        }
      } else {
        this.inspectArrowGroup.visible = false;
      }

      // Highlight extended + harvest tiles whenever placing, hovering, or inspecting a mining drill
      let drillGx = 0;
      let drillGz = 0;
      let drillW = 0;
      let drillH = 0;
      let drillVariant: string | undefined;
      if (
        !isSelectMode &&
        !isPasteMode &&
        getCapytorioMiningDrillAreaPadding(engine.selectedTool) > 0
      ) {
        const dfp = getCapytorioToolFootprint(engine.selectedTool, engine.selectedDir);
        const anchor = getCapytorioPlacementAnchor(
          engine.hoveredGx,
          engine.hoveredGz,
          engine.selectedTool,
          engine.selectedDir
        );
        drillGx = anchor.gx;
        drillGz = anchor.gz;
        drillW = dfp.width;
        drillH = dfp.height;
        drillVariant = engine.selectedTool;
      } else {
        const hoverMachine = engine.getMachineAt(engine.hoveredGx, engine.hoveredGz) ?? null;
        const focusDrill =
          hoverMachine &&
          hoverMachine.type === 'drill' &&
          getCapytorioMiningDrillAreaPadding(hoverMachine.variantItemId) > 0
            ? hoverMachine
            : inspMachine &&
                inspMachine.type === 'drill' &&
                getCapytorioMiningDrillAreaPadding(inspMachine.variantItemId) > 0
              ? inspMachine
              : null;
        if (focusDrill) {
          const dfp = engine.getMachineFootprint(focusDrill);
          drillGx = focusDrill.gx;
          drillGz = focusDrill.gz;
          drillW = dfp.width;
          drillH = dfp.height;
          drillVariant = focusDrill.variantItemId;
        }
      }

      if (drillVariant && drillW > 0 && drillH > 0) {
        const bounds = getCapytorioMiningAreaBounds(
          drillGx,
          drillGz,
          drillW,
          drillH,
          drillVariant,
          _miningAreaOverlayScratch
        );
        for (let tx = bounds.minGx; tx <= bounds.maxGx; tx++) {
          for (let tz = bounds.minGz; tz <= bounds.maxGz; tz++) {
            if (miningOverlayCount >= MAX_MINING_AREA_OVERLAY_TILES) break;
            const inCore =
              tx >= drillGx && tx < drillGx + drillW && tz >= drillGz && tz < drillGz + drillH;
            if (inCore) continue; // Show the outer + harvest ring cleanly around the drill footprint
            const ty = engine.getTileGroundHeightAt(tx, tz);
            const ore = engine.getResourceAt(tx, tz);
            const hasSolidOre = Boolean(ore && ore.resource !== 'crude_oil');
            _dummy.position.set(
              capytorioGridToWorldX(tx),
              ty + 0.11,
              capytorioGridToWorldZ(tz)
            );
            _dummy.rotation.set(0, 0, 0);
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.miningAreaOverlayInstanced.setMatrixAt(miningOverlayCount, _dummy.matrix);
            // Bright emerald on gatherable ore tiles (including under adjacent buildings!), soft mint on empty + tiles
            _color.setHex(hasSolidOre ? 0x10b981 : 0x38bdf8);
            this.miningAreaOverlayInstanced.setColorAt(miningOverlayCount, _color);
            miningOverlayCount++;
          }
        }
      }
    } else {
      this.inspectRingMesh.visible = false;
      this.inspectArrowGroup.visible = false;
    }

    if (miningOverlayCount > 0 || this.lastMiningAreaOverlayCount > 0) {
      this.miningAreaOverlayInstanced.count = miningOverlayCount;
      this.miningAreaOverlayInstanced.instanceMatrix.needsUpdate = true;
      if (this.miningAreaOverlayInstanced.instanceColor) {
        this.miningAreaOverlayInstanced.instanceColor.needsUpdate = true;
      }
      this.lastMiningAreaOverlayCount = miningOverlayCount;
    }
    profSubEnd('capy_sync_cursor');
    this.syncAutoCulledInstancedVisibility();
    if (!showClassicBeltMeshes) {
      this.beltChassisInstanced.visible = false;
      this.beltRailSideInstanced.visible = false;
      this.beltSideBridgeInstanced.visible = false;
      this.beltBucketInstanced.visible = false;
      this.beltRampSkirtInstanced.visible = false;
      this.beltChassisCurveLeftInstanced.visible = false;
      this.beltChassisCurveRightInstanced.visible = false;
      this.beltRailCurveLeftInstanced.visible = false;
      this.beltRailCurveRightInstanced.visible = false;
      for (let t = 0; t < 3; t++) {
        this.beltDeckInstancedByTier[t].visible = false;
        this.beltDeckCurveLeftByTier[t].visible = false;
        this.beltDeckCurveRightByTier[t].visible = false;
      }
    }
  }

  /**
   * Re-samples the 128x128 terrain vertex height & biome color buffers around (snapGx, snapGz)
   * with zero heap allocations. Called when camera snaps to a new chunk, zoom LOD step, or when
   * live mining excavation / cliff clearing modifies the 3D ground relief.
   */
  private rebuildTerrainDeckGeometry(
    engine: CapytorioFactoryEngine | null,
    snapGx: number,
    snapGz: number,
    lodStep: number,
    heightOnly: boolean = false
  ): void {
    this.lastDeckSnapGx = snapGx;
    this.lastDeckSnapGz = snapGz;
    this.lastDeckLodStep = lodStep;
    this.lastDeckMapGenRev = getCapytorioMapGenRevision();

    const posAttr = this.groundDeckGeo.attributes.position as THREE.BufferAttribute;
    const colAttr = this.groundDeckGeo.attributes.color as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;
    const wPosAttr = this.waterDeckGeo.attributes.position as THREE.BufferAttribute;
    const wColAttr = this.waterDeckGeo.attributes.color as THREE.BufferAttribute;
    const wPosArr = wPosAttr.array as Float32Array;
    const wColArr = wColAttr.array as Float32Array;
    const mask = this.waterMaskBuf;

    const cols = TERRAIN_DECK_SEGS + 1;
    const halfSegs = TERRAIN_DECK_SEGS * 0.5;
    const tileStep = lodStep * TERRAIN_DECK_TILES_PER_SEG;
    const useDetailedEngineHeight = engine !== null && lodStep <= 2;

    // Fast height-only patch path: when only ore pit depths changed (same snap, lodStep, mapGen, cliffs),
    // skip all 16,641 biome noise samples & water mask passes and patch only modified dry vertices in O(1)!
    if (heightOnly && useDetailedEngineHeight) {
      let anyVertChanged = false;
      for (let iz = 0; iz <= TERRAIN_DECK_SEGS; iz++) {
        const gz = snapGz + (iz - halfSegs) * tileStep;
        const rowOffset = iz * cols;
        for (let ix = 0; ix <= TERRAIN_DECK_SEGS; ix++) {
          const vi = rowOffset + ix;
          if (mask[vi] === 1) continue;
          const gx = snapGx + (ix - halfSegs) * tileStep;
          const nextY = engine.getTileGroundHeightAt(gx, gz);
          const pIdx = vi * 3;
          if (Math.abs(nextY - posArr[pIdx + 1]) > 1e-4) {
            posArr[pIdx + 1] = nextY;
            anyVertChanged = true;
            const oreState = engine.getOreTileDepletionStateInto(gx, gz, _oreDepletionScratch);
            if (oreState.hasSolidOre && oreState.minedFrac > 0.02) {
              const sample = sampleCapytorioTerrainForDeck(gx, gz, lodStep, _terrainSampleScratch);
              const mottling =
                Math.sin(gx * 0.17 + 0.4) * Math.cos(gz * 0.15 - 0.7) * 0.45 +
                Math.sin((gx + gz) * 0.07) * 0.35 +
                Math.cos((gx * 0.29 - gz * 0.23) + 1.1) * 0.2;
              const heightTint = Math.max(-0.07, Math.min(0.08, nextY * 0.045));
              const mDelta = mottling * 0.028 + heightTint;
              let r = Math.max(0.05, Math.min(0.95, (sample.colorR ?? 0.27) + mDelta));
              let g = Math.max(0.05, Math.min(0.95, (sample.colorG ?? 0.44) + mDelta));
              let b = Math.max(0.05, Math.min(0.95, (sample.colorB ?? 0.16) + mDelta * 0.65));
              const pitMix = Math.min(0.82, oreState.minedFrac * 0.85);
              const pitDepthShade = Math.max(0.58, 1.0 - oreState.minedFrac * 0.36);
              colArr[pIdx] = (r * (1 - pitMix) + 0.34 * pitMix) * pitDepthShade;
              colArr[pIdx + 1] = (g * (1 - pitMix) + 0.28 * pitMix) * pitDepthShade;
              colArr[pIdx + 2] = (b * (1 - pitMix) + 0.22 * pitMix) * pitDepthShade;
            }
          }
        }
      }
      if (anyVertChanged) {
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        this.groundDeckGeo.computeVertexNormals();
      }
      return;
    }
    const surfaceId = engine?.surfaceId ?? 'capys_world';
    // Planet-specific rock strata colors for steep cliff slopes & exposed quarry walls
    const cliffRockR =
      surfaceId === 'lava_world' ? 0.24 : surfaceId === 'swamp_world' ? 0.30 : surfaceId === 'zappy_world' ? 0.58 : 0.48;
    const cliffRockG =
      surfaceId === 'lava_world' ? 0.21 : surfaceId === 'swamp_world' ? 0.35 : surfaceId === 'zappy_world' ? 0.34 : 0.42;
    const cliffRockB =
      surfaceId === 'lava_world' ? 0.22 : surfaceId === 'swamp_world' ? 0.27 : surfaceId === 'zappy_world' ? 0.24 : 0.34;

    for (let iz = 0; iz <= TERRAIN_DECK_SEGS; iz++) {
      const gz = snapGz + (iz - halfSegs) * tileStep;
      const rowOffset = iz * cols;
      for (let ix = 0; ix <= TERRAIN_DECK_SEGS; ix++) {
        const gx = snapGx + (ix - halfSegs) * tileStep;
        const sample = sampleCapytorioTerrainForDeck(gx, gz, lodStep, _terrainSampleScratch);
        const vi = rowOffset + ix;
        const pIdx = vi * 3;

        const vertY =
          useDetailedEngineHeight && !sample.isWater
            ? engine.getTileGroundHeightAt(gx, gz)
            : sample.elevationY;
        posArr[pIdx + 1] = vertY;
        mask[vi] = sample.isWater ? 1 : 0;

        let r: number;
        let g: number;
        let b: number;
        let wr = 0.24;
        let wg = 0.72;
        let wb = 0.86;

        if (sample.isWater) {
          const d = sample.waterDepth;
          const lKind = sample.liquidKind ?? 'water';
          if (lKind === 'lava') {
            // Glowing molten lava river/lake on Lava World (rich crimson-orange crust -> fiery incandescent core)
            const t = Math.min(1, d);
            r = 0.68 * (1 - t) + 1.0 * t;
            g = 0.14 * (1 - t) + 0.36 * t;
            b = 0.02 * (1 - t) + 0.04 * t;
            wr = 0.78 * (1 - t) + 1.0 * t;
            wg = 0.18 * (1 - t) + 0.42 * t;
            wb = 0.02 * (1 - t) + 0.05 * t;
          } else if (lKind === 'heavy_oil') {
            // Iridescent dark burgundy-violet heavy oil sea on Zappy World
            const t = Math.min(1, d);
            r = 0.22 * (1 - t) + 0.11 * t;
            g = 0.10 * (1 - t) + 0.05 * t;
            b = 0.16 * (1 - t) + 0.10 * t;
            wr = 0.30 * (1 - t) + 0.16 * t;
            wg = 0.14 * (1 - t) + 0.08 * t;
            wb = 0.24 * (1 - t) + 0.15 * t;
          } else if (lKind === 'ammonia') {
            // Sub-zero midnight indigo ammoniacal ocean & cyan brash ice on Penguin World
            const t = Math.min(1, d);
            r = 0.14 * (1 - t) + 0.03 * t;
            g = 0.28 * (1 - t) + 0.05 * t;
            b = 0.40 * (1 - t) + 0.13 * t;
            wr = 0.20 * (1 - t) + 0.05 * t;
            wg = 0.38 * (1 - t) + 0.10 * t;
            wb = 0.54 * (1 - t) + 0.24 * t;
          } else if (lKind === 'marsh') {
            // Bioluminescent emerald-teal wetland & deep marsh lake on Swamp World
            const t = Math.min(1, d);
            r = (sample.colorR ?? 0.16) * (1 - t * 0.55);
            g = (sample.colorG ?? 0.36) * (1 - t * 0.45);
            b = (sample.colorB ?? 0.30) * (1 - t * 0.35);
            wr = Math.min(0.85, r * 1.15 + 0.05);
            wg = Math.min(0.9, g * 1.2 + 0.08);
            wb = Math.min(0.9, b * 1.15 + 0.08);
          } else if (sample.type === 'ocean') {
            const t = Math.min(1, Math.max(0, (d - 0.35) / 0.65));
            r = 0.06 * (1 - t) + 0.02 * t;
            g = 0.32 * (1 - t) + 0.12 * t;
            b = 0.52 * (1 - t) + 0.30 * t;
            wr = 0.10 * (1 - t) + 0.04 * t;
            wg = 0.46 * (1 - t) + 0.24 * t;
            wb = 0.74 * (1 - t) + 0.54 * t;
          } else {
            const t = Math.min(1, d);
            r = 0.11 * (1 - t) + 0.05 * t;
            g = 0.46 * (1 - t) + 0.28 * t;
            b = 0.64 * (1 - t) + 0.50 * t;
            wr = 0.16 * (1 - t) + 0.09 * t;
            wg = 0.62 * (1 - t) + 0.46 * t;
            wb = 0.84 * (1 - t) + 0.74 * t;
          }
        } else {
          // Exact factorio-mapgen tile albedo with subtle natural surface mottling & 3D relief shading
          const mottling =
            Math.sin(gx * 0.17 + 0.4) * Math.cos(gz * 0.15 - 0.7) * 0.45 +
            Math.sin((gx + gz) * 0.07) * 0.35 +
            Math.cos((gx * 0.29 - gz * 0.23) + 1.1) * 0.2;
          const heightTint = Math.max(-0.07, Math.min(0.08, vertY * 0.045));
          const mDelta = mottling * 0.028 + heightTint;
          r = Math.max(0.05, Math.min(0.95, (sample.colorR ?? 0.27) + mDelta));
          g = Math.max(0.05, Math.min(0.95, (sample.colorG ?? 0.44) + mDelta));
          b = Math.max(0.05, Math.min(0.95, (sample.colorB ?? 0.16) + mDelta * 0.65));

          if (useDetailedEngineHeight) {
            // Keep interior elevated cliff plateaus biome-textured while blending exposed cliff edges into rock strata
            if (engine.hasCliffAt(gx, gz)) {
              const allFourCliff =
                engine.hasCliffAt(gx + 1, gz) &&
                engine.hasCliffAt(gx - 1, gz) &&
                engine.hasCliffAt(gx, gz + 1) &&
                engine.hasCliffAt(gx, gz - 1);
              const rockMix = allFourCliff ? 0.16 : 0.62;
              r = r * (1 - rockMix) + cliffRockR * rockMix;
              g = g * (1 - rockMix) + cliffRockG * rockMix;
              b = b * (1 - rockMix) + cliffRockB * rockMix;
            }
            // Shift excavated ore pits progressively toward rich exposed quarry earth & bedrock
            const oreState = engine.getOreTileDepletionStateInto(gx, gz, _oreDepletionScratch);
            if (oreState.hasSolidOre && oreState.minedFrac > 0.02) {
              const pitMix = Math.min(0.82, oreState.minedFrac * 0.85);
              const pitDepthShade = Math.max(0.58, 1.0 - oreState.minedFrac * 0.36);
              r = (r * (1 - pitMix) + 0.34 * pitMix) * pitDepthShade;
              g = (g * (1 - pitMix) + 0.28 * pitMix) * pitDepthShade;
              b = (b * (1 - pitMix) + 0.22 * pitMix) * pitDepthShade;
            }
          }
          // Subtle shoreline highlight on the tucked 1-ring shoreline vertices
          wr = 0.46;
          wg = 0.84;
          wb = 0.88;
        }

        colArr[pIdx] = r;
        colArr[pIdx + 1] = g;
        colArr[pIdx + 2] = b;
        wColArr[pIdx] = wr;
        wColArr[pIdx + 1] = wg;
        wColArr[pIdx + 2] = wb;
      }
    }

    // Pass 2: Place waterDeck at WATER_SURFACE_Y over all water vertices and their 1-ring shoreline edge,
    // and drop strictly dry-land interior vertices to -8.0m so water NEVER depth-bleeds over continents at any zoom!
    for (let iz = 0; iz <= TERRAIN_DECK_SEGS; iz++) {
      const rowOffset = iz * cols;
      const zMin = iz > 0 ? iz - 1 : 0;
      const zMax = iz < TERRAIN_DECK_SEGS ? iz + 1 : TERRAIN_DECK_SEGS;
      for (let ix = 0; ix <= TERRAIN_DECK_SEGS; ix++) {
        const vi = rowOffset + ix;
        let nearWater = mask[vi] === 1;
        if (!nearWater) {
          const xMin = ix > 0 ? ix - 1 : 0;
          const xMax = ix < TERRAIN_DECK_SEGS ? ix + 1 : TERRAIN_DECK_SEGS;
          for (let nz = zMin; nz <= zMax && !nearWater; nz++) {
            const nRow = nz * cols;
            for (let nx = xMin; nx <= xMax; nx++) {
              if (mask[nRow + nx] === 1) {
                nearWater = true;
                break;
              }
            }
          }
        }
        wPosArr[vi * 3 + 1] = nearWater ? WATER_SURFACE_Y : -8.0;
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    wPosAttr.needsUpdate = true;
    wColAttr.needsUpdate = true;
    this.groundDeckGeo.computeVertexNormals();

    const tileRepeat = TERRAIN_DECK_BASE_TILES * lodStep;
    if (this.deckTex) {
      this.deckTex.repeat.set(tileRepeat, tileRepeat);
    }
    if (this.deckBumpTex) {
      this.deckBumpTex.repeat.set(tileRepeat, tileRepeat);
    }
    if (this.deckRoughTex) {
      this.deckRoughTex.repeat.set(tileRepeat, tileRepeat);
    }
  }

  public attachRailRenderer(renderer: CapytorioRailRendererHandle | null): void {
    if (this.railRenderer && this.railRenderer !== renderer) {
      this.root.remove(this.railRenderer.root);
    }
    this.railRenderer = renderer;
    if (renderer) {
      renderer.setVisualTheme?.(this.visualTheme);
      if (renderer.root.parent !== this.root) {
        this.root.add(renderer.root);
      }
    }
  }

  public attachSausageDogRenderer(renderer: CapytorioSausageDogRendererHandle | null): void {
    if (this.sausageDogRenderer && this.sausageDogRenderer !== renderer) {
      this.root.remove(this.sausageDogRenderer.root);
    }
    this.sausageDogRenderer = renderer;
    if (renderer && renderer.root.parent !== this.root) {
      this.root.add(renderer.root);
    }
  }

  public hasRailRenderer(): boolean {
    return this.railRenderer !== null;
  }

  public hasSpacePlatformRenderer(): boolean {
    return this.spacePlatformRenderer !== null;
  }

  public attachSpacePlatformRenderer(
    renderer: CapytorioSpacePlatformRendererHandle | null
  ): void {
    if (this.spacePlatformRenderer && this.spacePlatformRenderer !== renderer) {
      this.root.remove(this.spacePlatformRenderer.root);
    }
    this.spacePlatformRenderer = renderer;
    if (renderer && renderer.root.parent !== this.root) {
      this.root.add(renderer.root);
    }
  }

  public dispose(): void {
    this.unsubscribeLua?.();
    this.unsubscribeLua = null;
    for (let wi = 0; wi < this.wildlifeControllerList.length; wi++) {
      this.wildlifeControllerList[wi].dispose();
    }
    this.wildlifeControllerList.length = 0;
    this.wildlifeControllers.clear();
    this.planetarySurfaceLayer.dispose();
    this.instancedMachineBatcher.dispose();
    this.gpuBeltItemRenderer.dispose();
    this.batchedGroundYCache.clear();
    // Dispose bio sub-renderers and detach before root.traverse so every InstancedMesh disposes once
    this.root.remove(this.myceliumRenderer.root);
    this.myceliumRenderer.dispose();
    this.root.remove(this.beeConstructionAnimator.root);
    this.beeConstructionAnimator.dispose();
    this.root.remove(this.dogMinerRenderer.root);
    this.dogMinerRenderer.dispose();
    this.root.remove(this.bioWorkshopRenderer.root);
    this.bioWorkshopRenderer.dispose();
    this.root.remove(this.sausageDogBeltRenderer.root);
    this.sausageDogBeltRenderer.dispose();
    this.propChunkCache.clear();
    this.propScanPending = false;
    this.renderSpatialChunks.length = 0;
    this.renderSpatialChunkMap.clear();
    this.renderSpatialAllBelts.length = 0;
    this.renderSpatialFunctionalInserters.length = 0;
    this.renderSpatialVisibleChunksScratch.length = 0;
    this.renderSpatialEngine = null;
    this.lastStaticBatchEngine = null;
    this.lastDropArrowEngine = null;
    this.root.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        (obj as THREE.InstancedMesh).dispose();
      }
    });
    for (let i = 0; i < this.sharedGeometries.length; i++) {
      this.sharedGeometries[i].dispose();
    }
    this.sharedGeometries.length = 0;
    for (let i = 0; i < this.sharedMaterials.length; i++) {
      this.sharedMaterials[i].dispose();
    }
    this.sharedMaterials.length = 0;
    for (let i = 0; i < this.sharedTextures.length; i++) {
      this.sharedTextures[i].dispose();
    }
    this.sharedTextures.length = 0;
    this.altModeMatCache.forEach((mat) => mat.dispose());
    this.altModeTexCache.forEach((tex) => tex.dispose());
    this.altModeMatCache.clear();
    this.altModeTexCache.clear();
    this.altModeSpritePool.length = 0;
    this.activeMachineGroups.forEach((group) => {
      this.disposeMachineGroupPerInstanceMaterials(group);
    });
    this.inactivePoolByType.forEach((pool) => {
      for (let i = 0; i < pool.length; i++) {
        this.disposeMachineGroupPerInstanceMaterials(pool[i]);
      }
    });
    this.activeMachineGroups.clear();
    this.inactivePoolByType.clear();
    this.ghostPoolByType.clear();
    this.machineGeoCache.clear();
    this.accentMatCache.clear();
    this.heldItemMatCache.clear();
    this.powerWireRenderer.dispose();
    this.fluidPipeRenderer.dispose();
    this.beltOverlayRenderer.dispose();
    this.railRenderer?.dispose();
    this.railRenderer = null;
    this.sausageDogRenderer?.dispose();
    this.sausageDogRenderer = null;
    this.spacePlatformRenderer?.dispose();
    this.spacePlatformRenderer = null;
    this.root.clear();
  }
}
