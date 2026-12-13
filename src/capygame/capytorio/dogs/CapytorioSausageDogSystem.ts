/**
 * Pure, zero-Three.js, zero-per-frame-allocation simulation engine for Capytorio Milestone 2
 * Non-Lethal Sausage Dogs, Permanent 4x4 Kennels, QuadrupedGaitSolver PBD Spine Growth,
 * Belt Jamming, Underground Belt Suction, 2x1 Splitter Squeeze-Through, Playful Hop-Nip,
 * On-Foot Boop/Shoo, and Turret Shrink-Drop-Flee Counterplay.
 *
 * Chunk target: `feature-capytorio-dogs` (imports ONLY `CapytorioTurretCombatMath`,
 * `QuadrupedGaitSolver` from `capy-shared-core`, and `import type` contracts).
 */

import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import { resolveUndergroundVariantItemId } from '../core/CapytorioBeltTiers';
import {
  hasSimLabObserver,
  notifySimLabStep,
  notifySimLabWorldCreated,
} from '../simlab/SimLabObserver';
import type {
  CapytorioCombatProjectilePoolHandle,
  CapytorioDamageType,
  CapytorioDogBoopResult,
  CapytorioDogOrangeTargetOut,
  CapytorioDogStepContext,
  CapytorioDogTurretDamageResult,
  CapytorioSausageDogBehaviorState,
  CapytorioSausageDogEvolutionTier,
  CapytorioSausageDogKennelState,
  CapytorioSausageDogSnapshot,
  CapytorioSausageDogState,
  CapytorioSausageDogSystemHandle,
  CapytorioSausageDogUndergroundTransitState,
  CapytorioSausageDogsSerializedData,
} from './CapytorioDogContracts';
import { CapytorioCombatProjectilePool } from './CapytorioCombatProjectilePool';
import {
  advanceDisplacementCoupledGaitPhase,
  normalizeSignedAngle,
  SANE_CABOOSE_LINK_DIST,
  SANE_HERO_LINK_DIST,
  SANE_MAX_SPINE_BEND_RAD,
  SANE_SEGMENT_SPACING,
  solveBidirectionalSpinePass,
  solveSpineVerticalCoupling,
} from '../../engine/physics/QuadrupedGaitSolver';
import {
  createCirclePushScratch,
  HERO_COLLISION_RADIUS,
  rangesOverlap3D,
  resolveCircleCirclePush,
  resolveCircleObbPush,
  SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M,
  SAUSAGE_DOG_TREE_SQUEEZE_RADIUS_M,
  type CirclePushScratch,
} from '../../engine/SurfaceCollisionMath';
import { SpatialHashGrid2D } from '../../engine/SpatialHashGrid2D';
import { profSubEnd, profSubStart } from '../../engine/gpu/ProfilerHooks';
import {
  CAPYTORIO_TURRET_PROFILES,
  computeEvolutionFactor,
  computeEvolutionTier,
  computeFactorioAppliedDamage,
  computeKennelMaxActiveDogs,
  computeKennelSpawnCooldownSec,
  computeKennelVisualScale,
  computeNonLethalSegmentOutcome,
  DOG_DIR_DX,
  DOG_DIR_DZ,
  DOG_TILE_SIZE,
  getEvolutionTierStats,
  getKennelStoredItemTotal,
  isKennelChestFullByCount,
  isTargetInTurretRangeAndArc,
  CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE,
  type NonLethalSegmentOutcome,
  sanitizeSausageDogMaxLength,
  SAUSAGE_DOG_DEFAULT_MAX_LENGTH,
  SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT,
  SAUSAGE_DOG_KENNEL_PROTOTYPE,
} from './CapytorioTurretCombatMath';
import { CapytorioDogPhysicsBridge } from './CapytorioDogPhysicsBridge';
import {
  DOG_PHYS_FLAG_FAR_LOD,
  DOG_PHYS_FLAG_REVERSING,
  DOG_PHYS_FLAG_RUN_SPINE,
  DOG_PHYS_HDR_COUNT,
  DOG_PHYS_HDR_DT,
  DOG_PHYS_HDR_FLAGS,
  DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP,
  DOG_PHYS_REC_DOG_ID,
  DOG_PHYS_REC_ELASTIC_COMPLIANCE,
  DOG_PHYS_REC_FLAGS,
  DOG_PHYS_REC_MAX_BEND_RAD,
  DOG_PHYS_REC_NODE_COUNT,
  DOG_PHYS_REC_OUT_MOVED,
  DOG_PHYS_REC_SLOT,
  DOG_PHYS_REC_STEP_DT,
  DOG_PHYS_REC_SUPPORT_Y_OFF,
  DOG_PHYS_REC_X_OFF,
  DOG_PHYS_REC_YAW_OFF,
  DOG_PHYS_REC_Y_OFF,
  DOG_PHYS_REC_Z_OFF,
  dogPhysicsRecordOffset,
} from './CapytorioDogPhysicsKernel';
import {
  computeCapytorioDogPath,
  createDogPathQueryResult,
  DOG_PATH_MAX_WAYPOINTS,
  DOG_PATH_TILE_BLOCKED,
  DOG_PATH_TILE_OPEN,
  DOG_PATH_TILE_SEAM_FALLBACK,
  type DogPathTileClass,
} from './CapytorioDogPathfinder';

const WORKER_PBD_MIN_ACTIVE_DOGS = 5;
const MAX_DOG_ASTAR_PLANS_PER_TICK = 4;
const DOG_UNREACHABLE_SLOTS = 4;
const DOG_UNREACHABLE_TTL_SEC = 12.0;

const _turretTargetScratch = { dogId: 0, lx: 0, lz: 0, distMeters: 0 };
const _orangeTargetScratch: CapytorioDogOrangeTargetOut = { lx: 0, lz: 0 };
const _solidColScratch: CirclePushScratch = createCirclePushScratch();
const _dogPathResultScratch = createDogPathQueryResult();
// Dog-vs-dog broad phase: per-dog XZ spine bounds (minX, maxX, minZ, maxZ) with dirty flags so the
// O(N^2) node-pair test only runs for dogs whose padded bounds overlap. Grown on demand, never per frame.
let _dogPairBounds = new Float64Array(64 * 4);
let _dogPairBoundsDirty = new Uint8Array(64);
let _dogActiveInColPass = new Uint8Array(64);
let _dogMovedNextPass = new Uint8Array(64);
const _nodeNearWallScratch = new Uint8Array(64);
const SAUSAGE_DOG_TARGET_RESCAN_SEC = 0.35;

function refreshDogPairBounds(dogIdx: number, xs: Float32Array, zs: Float32Array, count: number): void {
  let minX = xs[0];
  let maxX = minX;
  let minZ = zs[0];
  let maxZ = minZ;
  for (let n = 1; n < count; n++) {
    const x = xs[n];
    const z = zs[n];
    if (x < minX) minX = x;
    else if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    else if (z > maxZ) maxZ = z;
  }
  const o = dogIdx * 4;
  _dogPairBounds[o] = minX;
  _dogPairBounds[o + 1] = maxX;
  _dogPairBounds[o + 2] = minZ;
  _dogPairBounds[o + 3] = maxZ;
  _dogPairBoundsDirty[dogIdx] = 0;
}
const _NO_SOLID_FOR_CLIMB = (_gx: number, _gz: number): boolean => false;
const _REVERSE_PROBE_ANGLES = new Float32Array([0.55, -0.55, 1.05, -1.05]);
const _STEER_FAN_ANGLES = new Float32Array([0.48, -0.48, 0.96, -0.96, 1.48, -1.48, 2.05, -2.05, 2.55, -2.55]);
const _headStepPushScratch: CirclePushScratch = createCirclePushScratch();
const _headStepOutScratch = { x: 0, z: 0 };
const _linkMidPushScratch: CirclePushScratch = createCirclePushScratch();
export const SAUSAGE_DOG_ORANGE_SCENT_RANGE_TILES = 32;
export const SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M =
  SAUSAGE_DOG_ORANGE_SCENT_RANGE_TILES * DOG_TILE_SIZE;

// Capybara-matched visual & solid-body proportions (PR #65 + PR #67)
export const SAUSAGE_DOG_VISUAL_SCALE = 1.85;
export const SAUSAGE_DOG_KENNEL_SCALE = 1.45;
export const SAUSAGE_DOG_HEAD_LINK_M = 0.92;
export const SAUSAGE_DOG_SEG_SPACING_M = 1.12;
export const SAUSAGE_DOG_TAIL_LINK_M = 0.86;
export const SAUSAGE_DOG_HEAD_RADIUS_M = 0.54;
export const SAUSAGE_DOG_BODY_RADIUS_M = 0.44;
export const SAUSAGE_DOG_HEIGHT_M = 1.5;
export const SAUSAGE_DOG_KENNEL_HALF_W = 3.4;
export const SAUSAGE_DOG_KENNEL_HALF_D = 3.4;
export const SAUSAGE_DOG_KENNEL_CORNER_R = 0.35;

// Elastic sharp-cornering, reverse unstuck walking & 3D dog/obstacle climbing (PR #78)
export const SAUSAGE_DOG_MAX_BEND_RAD = 1.08;
export const SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE = 0.22;
export const SAUSAGE_DOG_MIN_COMPRESSION_RATIO = 0.88;
export const SAUSAGE_DOG_MAX_STRETCH_RATIO = 1.06;
export const SAUSAGE_DOG_MAX_ANGLE_PULL_M = 0.24;
export const SAUSAGE_DOG_GRAVITY_MPS2 = 16.5;
export const SAUSAGE_DOG_CLIMB_OVER_DOG_Y = 0.92;
export const SAUSAGE_DOG_CLIMB_OVER_LOG_Y = 0.72;
export const SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y = 1.25;
export const SAUSAGE_DOG_CLIMB_OVER_KENNEL_Y = 1.55;
export const SAUSAGE_DOG_CLIMB_CLEARANCE_H = 0.78;
export const SAUSAGE_DOG_MAX_STACK_Y = 2.45;
export const SAUSAGE_DOG_STUCK_TRIGGER_SEC = 0.45;

export function computeSausageDogSpineNodeCount(carriedOrStolenCount: number): number {
  const extra = Number.isFinite(carriedOrStolenCount)
    ? Math.max(0, Math.floor(carriedOrStolenCount))
    : 0;
  return Math.min(MAX_SPINE_NODES, Math.max(2, 2 + extra));
}

export const MAX_SAUSAGE_DOGS = 48;
export const MAX_SPINE_NODES = 64;
export const MAX_SAUSAGE_DOG_KENNELS = 64;
export const MAX_SAUSAGE_DOG_VFX_EVENTS = 64;

// Distance LOD: surface dogs farther than ~60 tiles from the hero take a full step only every
// SAUSAGE_DOG_LOD_FAR_STRIDE frames (with the accumulated dt) and skip dog-vs-dog separation.
// Near dogs step every frame exactly as before. Exit radius < enter radius for hysteresis.
export const SAUSAGE_DOG_LOD_FAR_ENTER_M = 60 * DOG_TILE_SIZE;
export const SAUSAGE_DOG_LOD_FAR_EXIT_M = 52 * DOG_TILE_SIZE;
export const SAUSAGE_DOG_LOD_FAR_STRIDE = 4;
export const SAUSAGE_DOG_LOD_MAX_STEP_DT = 0.25;

export const SAUSAGE_DOG_SAFE_STARTER_RADIUS_TILES = 90;
export const SAUSAGE_DOG_BOOP_RANGE_TILES = 3.8;
export const SAUSAGE_DOG_HOP_NIP_RANGE_METERS = 1.65;
export const SAUSAGE_DOG_HOP_NIP_COOLDOWN_SEC = 4.5;
export const SAUSAGE_DOG_SNACK_COOLDOWN_SEC = 0.75;
export const SAUSAGE_DOG_HIT_STUN_SEC = 0.65;
export const SAUSAGE_DOG_SPLITTER_DURATION_SEC = 0.35;
export const SAUSAGE_DOG_KENNEL_FOOTPRINT = SAUSAGE_DOG_KENNEL_PROTOTYPE.footprintTiles;

export function kennelCenterTile(g: number): number {
  return g + (SAUSAGE_DOG_KENNEL_FOOTPRINT - 1) * 0.5;
}

export function kennelCenterLocal(g: number): number {
  return (g + (SAUSAGE_DOG_KENNEL_FOOTPRINT - 1) * 0.5) * DOG_TILE_SIZE;
}

const CHUNK_SIZE_TILES = 16;
const FACTORIO_CHUNK_SIZE_TILES = 32;
const MIN_KENNEL_SPACING_TILES = 22;
const KENNEL_WAKE_ACTIVITY_THRESHOLD = 15;
const KENNEL_POLLUTION_WAKE_UNITS = 24;
export const KENNEL_POLLUTION_ABSORB_PER_SEC = 1.2;
export const KENNEL_POLLUTION_WAVE_THRESHOLD_BASE = 50;
const KENNEL_HERO_PROVOKE_RADIUS_TILES = 24;
const AUTHENTIC_STARTING_AREA_BASE_TILES = 135;
const KENNEL_ARRIVAL_DIST_METERS = 2.6 * DOG_TILE_SIZE;
const KENNEL_NUDGE_OFFSETS = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, -1];

export interface CapytorioDogSpineView {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly yaw: Float32Array;
  readonly supportY: Float32Array;
  nodeCount: number;
}

export type CapytorioDogVfxKind = 'muzzle' | 'laser' | 'flame' | 'boop';

export interface CapytorioDogVfxEvent {
  active: boolean;
  kind: CapytorioDogVfxKind;
  sourceId: number;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  ageSec: number;
  durationSec: number;
  colorHex: number;
  scale: number;
}

// Module-scoped zero-alloc scratch structs & precomputed spiral offsets
const _segmentOutcomeScratch: NonLethalSegmentOutcome = {
  poppedCount: 0,
  remainingStolen: 0,
  nextBodySegments: 1,
  nextDamageAccum: 0,
  enteredRetreat: false,
};

const _pushOutScratch = { x: 0, z: 0, found: false };

// Module-scoped zero-alloc gait options & coil angle offsets (no per-frame literals)
const _GAIT_OPTS_WALK = Object.freeze({
  hasWalkIntent: true,
  isAirborne: false,
  isSwimming: false,
});
const _GAIT_OPTS_IDLE = Object.freeze({
  hasWalkIntent: false,
  isAirborne: false,
  isSwimming: false,
});

// Angles (radians) sampled when coiling an ejected underground dog onto a single dry riverbank
const _COIL_ANGLE_OFFSETS = new Float32Array([
  0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.25, -2.25, 2.7, -2.7, Math.PI,
]);

// Float32-safe world bounds (prevents 1e40 -> Float32 Infinity -> NaN corruption)
const MAX_SAFE_WORLD_COORD_METERS = 1e6;
const MAX_SAFE_TILE_COORD = Math.floor(MAX_SAFE_WORLD_COORD_METERS / DOG_TILE_SIZE);
// Acceptance ceiling for normal hydrated entity/next IDs (1B sequential headroom above 1_000_000_000
// while remaining far below Number.MAX_SAFE_INTEGER). Hostile huge IDs above this ceiling (e.g. 1e30,
// Number.MAX_SAFE_INTEGER) compact down to unused low positive integers (1..N) with full reference remapping.
const MAX_HYDRATED_ENTITY_ID = 2_000_000_000;

const MAX_SPIRAL_RADIUS = 12;
const SPIRAL_OFFSETS_COUNT = (MAX_SPIRAL_RADIUS * 2 + 1) * (MAX_SPIRAL_RADIUS * 2 + 1);
const SPIRAL_DX = new Int8Array(SPIRAL_OFFSETS_COUNT);
const SPIRAL_DZ = new Int8Array(SPIRAL_OFFSETS_COUNT);
const SPIRAL_RING_START = new Int16Array(MAX_SPIRAL_RADIUS + 2);
let SPIRAL_LEN = 0;

(function initSpiralOffsets() {
  let idx = 0;
  SPIRAL_RING_START[0] = 0;
  SPIRAL_DX[idx] = 0;
  SPIRAL_DZ[idx] = 0;
  idx++;
  SPIRAL_RING_START[1] = idx;
  for (let r = 1; r <= MAX_SPIRAL_RADIUS; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        SPIRAL_DX[idx] = dx;
        SPIRAL_DZ[idx] = dz;
        idx++;
      }
    }
    SPIRAL_RING_START[r + 1] = idx;
  }
  SPIRAL_LEN = idx;
})();

function hashChunk01(seed: number, cx: number, cz: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(cx | 0, 0x85ebca6b) ^ Math.imul(cz | 0, 0xc2b2ae35) ^ Math.imul(salt | 0, 0x27d4eb2f)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function packCoords(x: number, z: number): number {
  return ((x + 32768) & 0xffff) * 65536 + ((z + 32768) & 0xffff);
}

function clampFinite(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function clampWorldCoord(v: number, fallback: number = 0): number {
  if (!Number.isFinite(v)) return fallback;
  if (v > MAX_SAFE_WORLD_COORD_METERS) return MAX_SAFE_WORLD_COORD_METERS;
  if (v < -MAX_SAFE_WORLD_COORD_METERS) return -MAX_SAFE_WORLD_COORD_METERS;
  return v;
}

function clampTileCoord(v: number, fallback: number = 0): number {
  if (!Number.isFinite(v)) return fallback;
  const floored = Math.floor(v);
  if (floored > MAX_SAFE_TILE_COORD) return MAX_SAFE_TILE_COORD;
  if (floored < -MAX_SAFE_TILE_COORD) return -MAX_SAFE_TILE_COORD;
  return floored;
}

function swapPopAt<T>(arr: T[], idx: number): void {
  const last = arr.length - 1;
  if (idx < 0 || idx > last) return;
  if (idx < last) arr[idx] = arr[last];
  arr.pop();
}

function sanitizeUndergroundTransit(
  raw: unknown
): CapytorioSausageDogUndergroundTransitState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.entryMachineId !== 'number' ||
    !Number.isFinite(r.entryMachineId) ||
    typeof r.exitMachineId !== 'number' ||
    !Number.isFinite(r.exitMachineId) ||
    typeof r.entryGx !== 'number' ||
    !Number.isFinite(r.entryGx) ||
    typeof r.entryGz !== 'number' ||
    !Number.isFinite(r.entryGz) ||
    typeof r.exitGx !== 'number' ||
    !Number.isFinite(r.exitGx) ||
    typeof r.exitGz !== 'number' ||
    !Number.isFinite(r.exitGz) ||
    typeof r.dir !== 'number' ||
    !Number.isFinite(r.dir) ||
    typeof r.speedMetersPerSec !== 'number' ||
    !Number.isFinite(r.speedMetersPerSec) ||
    typeof r.progressMeters !== 'number' ||
    !Number.isFinite(r.progressMeters) ||
    typeof r.totalSpanMeters !== 'number' ||
    !Number.isFinite(r.totalSpanMeters) ||
    r.totalSpanMeters <= 0
  ) {
    return null;
  }

  const entryGx = clampTileCoord(r.entryGx, 0);
  const entryGz = clampTileCoord(r.entryGz, 0);
  const exitGx = clampTileCoord(r.exitGx, entryGx);
  const exitGz = clampTileCoord(r.exitGz, entryGz);
  const totalSpanMeters = Math.max(0.01, Math.min(MAX_SAFE_WORLD_COORD_METERS, r.totalSpanMeters));
  const speedMetersPerSec = Math.max(1.0, Math.min(100, r.speedMetersPerSec));
  const maxProgress = totalSpanMeters + MAX_SPINE_NODES * SANE_SEGMENT_SPACING + 4;
  const progressMeters = Math.max(0, Math.min(maxProgress, r.progressMeters));
  const variantItemId: CapytorioItemId =
    typeof r.variantItemId === 'string' && r.variantItemId.length > 0
      ? r.variantItemId
      : 'underground_belt';

  return {
    entryMachineId: Math.floor(r.entryMachineId),
    exitMachineId: Math.floor(r.exitMachineId),
    entryGx,
    entryGz,
    exitGx,
    exitGz,
    dir: (Math.floor(r.dir) & 3) as CapytorioDirection,
    variantItemId,
    speedMetersPerSec,
    progressMeters,
    totalSpanMeters,
  };
}

function getLinkLength(frontIdx: number, totalNodes: number): number {
  if (frontIdx === 0) return SANE_HERO_LINK_DIST;
  if (frontIdx === totalNodes - 2) return SANE_CABOOSE_LINK_DIST;
  return SANE_SEGMENT_SPACING;
}

function getCumulativeLinkOffset(nodeIdx: number, totalNodes: number): number {
  let sum = 0;
  for (let i = 0; i < nodeIdx; i++) {
    sum += getLinkLength(i, totalNodes);
  }
  return sum;
}

export class CapytorioSausageDogSystem implements CapytorioSausageDogSystemHandle {
  // Active runtime collections
  private readonly kennels: CapytorioSausageDogKennelState[] = [];
  private readonly dogs: CapytorioSausageDogState[] = [];
  private readonly beltJamPacked = new Set<number>();
  private readonly scannedChunks = new Set<number>();
  private readonly combatPool = new CapytorioCombatProjectilePool();

  // Fixed-slot SoA PBD spine storage (zero per-frame heap allocations)
  private readonly spineX = new Float32Array(MAX_SAUSAGE_DOGS * MAX_SPINE_NODES);
  private readonly spineY = new Float32Array(MAX_SAUSAGE_DOGS * MAX_SPINE_NODES);
  private readonly spineZ = new Float32Array(MAX_SAUSAGE_DOGS * MAX_SPINE_NODES);
  private readonly spineYaw = new Float32Array(MAX_SAUSAGE_DOGS * MAX_SPINE_NODES);
  private readonly spineSupportY = new Float32Array(MAX_SAUSAGE_DOGS * MAX_SPINE_NODES);
  private readonly slotSpineViews: CapytorioDogSpineView[] = [];
  private readonly slotTransitPool: CapytorioSausageDogUndergroundTransitState[] = [];
  private readonly slotUsed = new Uint8Array(MAX_SAUSAGE_DOGS);
  private readonly slotDogs: Array<CapytorioSausageDogState | null> = new Array(
    MAX_SAUSAGE_DOGS
  ).fill(null);
  private readonly dogSlotById = new Map<number, number>();

  // Per-slot internal locomotion & cooldown scratch buffers
  private readonly slotSnackCooldown = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotTunnelCooldown = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotSplitterCooldown = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotHomeLx = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotHomeLz = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotSplitterOutLx = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotSplitterOutLz = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotSplitterOutYaw = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotSplitterOutTileGx = new Int32Array(MAX_SAUSAGE_DOGS);
  private readonly slotSplitterOutTileGz = new Int32Array(MAX_SAUSAGE_DOGS);
  private readonly slotWanderAngle = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotHopVel = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotStuckTimer = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotReverseTimer = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotClimbCooldown = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotSteerSign = new Int8Array(MAX_SAUSAGE_DOGS);
  private readonly slotSteerHoldSec = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotLastProgressX = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotLastProgressZ = new Float32Array(MAX_SAUSAGE_DOGS);
  private lastBoopedDogId: number = -1;
  // Distance LOD per-slot state (far flag with hysteresis, deferred dt, skipped-this-frame flag)
  private readonly slotFarLod = new Uint8Array(MAX_SAUSAGE_DOGS);
  private readonly slotLodPendingDt = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotLodSkipped = new Uint8Array(MAX_SAUSAGE_DOGS);
  // Per-slot raiding target scan cache (throttles findNearestOrangeSource / findNearbyBeltOrItemTarget)
  private readonly slotTargetCooldown = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotTargetLx = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotTargetLz = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotTargetKind = new Uint8Array(MAX_SAUSAGE_DOGS);
  // Per-slot cached A* waypoint path & oscillation-aware progress anchor (zero per-frame allocs)
  private readonly slotPathX = new Float32Array(MAX_SAUSAGE_DOGS * DOG_PATH_MAX_WAYPOINTS);
  private readonly slotPathZ = new Float32Array(MAX_SAUSAGE_DOGS * DOG_PATH_MAX_WAYPOINTS);
  private readonly slotPathLen = new Uint8Array(MAX_SAUSAGE_DOGS);
  private readonly slotPathIdx = new Uint8Array(MAX_SAUSAGE_DOGS);
  private readonly slotPathGoalGx = new Int32Array(MAX_SAUSAGE_DOGS);
  private readonly slotPathGoalGz = new Int32Array(MAX_SAUSAGE_DOGS);
  private readonly slotPathTopologyRev = new Int32Array(MAX_SAUSAGE_DOGS);
  private readonly slotPathReplanCooldown = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotProgressAnchorX = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotProgressAnchorZ = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotProgressAnchorAgeSec = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotUnreachableKeys = new Float64Array(MAX_SAUSAGE_DOGS * DOG_UNREACHABLE_SLOTS);
  private readonly slotUnreachableUntil = new Float64Array(MAX_SAUSAGE_DOGS * DOG_UNREACHABLE_SLOTS);
  private readonly slotUnreachableCursor = new Uint8Array(MAX_SAUSAGE_DOGS);
  private simClockSec = 0;
  private astarPlansThisTick = 0;
  private activePathCtx: CapytorioDogStepContext | null = null;
  private activePathRetreatKennelId = -1;
  private activeBlacklistSlot = -1;
  private readonly classifyTileForDogPathBound: (gx: number, gz: number) => DogPathTileClass = (
    gx,
    gz
  ) => this.classifyTileForDogPath(gx, gz);
  private readonly isTileBlacklistedBound: (gx: number, gz: number) => boolean = (gx, gz) =>
    this.isTargetTileBlacklisted(this.activeBlacklistSlot, gx, gz);
  private lodTick = 0;
  private lastFarLodCount = 0;
  /** Distance LOD for far surface dogs (tests may disable it for exact full-rate stepping). */
  public farLodEnabled = true;
  /** Off-thread PBD spine + dog-vs-dog physics worker (active when > 4 surface dogs & Worker exists). */
  public workerPhysicsEnabled = true;
  private readonly dogPhysicsBridge = new CapytorioDogPhysicsBridge();
  private readonly slotLastStepDt = new Float32Array(MAX_SAUSAGE_DOGS);
  private readonly slotWorkerDeferredSpine = new Uint8Array(MAX_SAUSAGE_DOGS);
  private readonly slotWorkerSeeded = new Uint8Array(MAX_SAUSAGE_DOGS);

  // Preallocated VFX ring buffer
  private readonly vfxPool: CapytorioDogVfxEvent[] = [];
  private vfxWriteCursor = 0;

  // MapGen & evolution state
  private mapSeed = 1337;
  private startingArea = 1.0;
  private kennelFrequency = 1.0;
  private initialRingDiscovered = false;
  private lastDiscoveryChunkX = 0x7fffffff;
  private lastDiscoveryChunkZ = 0x7fffffff;
  private readonly scannedFactorioChunks = new Set<number>();
  private readonly pendingFactorioChunks: number[] = [];
  private pendingFactorioChunkCursor = 0;

  // Spatial hashing broadphase for O(1) dog & kennel queries (zero per-frame allocs)
  private readonly kennelSpatialGrid = new SpatialHashGrid2D(16.0);
  private kennelSpatialGridDirty = true;
  private readonly dogSpatialGrid = new SpatialHashGrid2D(12.0);
  private dogSpatialGridDirty = true;
  private readonly queryKennelIdsScratch: number[] = [];
  private readonly queryDogIdsScratch: number[] = [];
  private readonly queryClimbDogIdsScratch: number[] = [];

  private peacefulMode = false;
  private maxDogLength = SAUSAGE_DOG_DEFAULT_MAX_LENGTH;
  private autopilotPaused = false;
  private activityScore = 0;
  private evolutionFactor = 0;
  private evolutionTier: CapytorioSausageDogEvolutionTier = 'small';
  private totalItemsPopped = 0;
  private totalDogsShooed = 0;
  private nextDogId = 1;
  private nextKennelId = 1;

  constructor() {
    if (hasSimLabObserver()) {
      notifySimLabWorldCreated('dogs', this);
    }
    for (let s = 0; s < MAX_SAUSAGE_DOGS; s++) {
      const start = s * MAX_SPINE_NODES;
      const end = start + MAX_SPINE_NODES;
      this.slotSpineViews.push({
        x: this.spineX.subarray(start, end),
        y: this.spineY.subarray(start, end),
        z: this.spineZ.subarray(start, end),
        yaw: this.spineYaw.subarray(start, end),
        supportY: this.spineSupportY.subarray(start, end),
        nodeCount: 2,
      });
      this.slotTransitPool.push({
        entryMachineId: 0,
        exitMachineId: 0,
        entryGx: 0,
        entryGz: 0,
        exitGx: 0,
        exitGz: 0,
        dir: 0,
        variantItemId: 'underground_belt',
        speedMetersPerSec: 4.125,
        progressMeters: 0,
        totalSpanMeters: DOG_TILE_SIZE,
      });
    }
    for (let i = 0; i < MAX_SAUSAGE_DOG_VFX_EVENTS; i++) {
      this.vfxPool.push({
        active: false,
        kind: 'boop',
        sourceId: -1,
        x0: 0,
        y0: 0,
        z0: 0,
        x1: 0,
        y1: 0,
        z1: 0,
        ageSec: 0,
        durationSec: 0.25,
        colorHex: 0xfbbf24,
        scale: 1,
      });
    }
  }

  public getEffectiveSafeRadiusTiles(): number {
    const safeStartingArea = Number.isFinite(this.startingArea) ? Math.max(0.5, this.startingArea) : 1.0;
    return Math.max(
      SAUSAGE_DOG_SAFE_STARTER_RADIUS_TILES,
      Math.ceil(SAUSAGE_DOG_SAFE_STARTER_RADIUS_TILES * safeStartingArea)
    );
  }

  public getDogSpineViews(dogId: number): Readonly<CapytorioDogSpineView> | null {
    const slot = this.dogSlotById.get(dogId);
    if (slot === undefined) return null;
    return this.slotSpineViews[slot];
  }

  public getVfxPool(): readonly CapytorioDogVfxEvent[] {
    return this.vfxPool;
  }

  public recordTurretVfx(
    kind: CapytorioDogVfxKind,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    durationSec: number,
    colorHex: number,
    scale: number = 1
  ): void {
    const ev = this.vfxPool[this.vfxWriteCursor];
    this.vfxWriteCursor = (this.vfxWriteCursor + 1) % MAX_SAUSAGE_DOG_VFX_EVENTS;
    ev.active = true;
    ev.kind = kind;
    ev.sourceId = -1;
    ev.x0 = x0;
    ev.y0 = y0;
    ev.z0 = z0;
    ev.x1 = x1;
    ev.y1 = y1;
    ev.z1 = z1;
    ev.ageSec = 0;
    ev.durationSec = Math.max(0.05, durationSec);
    ev.colorHex = colorHex;
    ev.scale = scale;
  }

  /**
   * Maintains a single continuous, zero-flicker laser beam VFX slot per turret `sourceId`,
   * updating endpoints live as the target sausage dog moves.
   */
  public upsertLaserBeamVfx(
    sourceId: number,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    durationSec: number,
    colorHex: number,
    scale: number = 1
  ): void {
    let ev: CapytorioDogVfxEvent | null = null;
    for (let i = 0; i < MAX_SAUSAGE_DOG_VFX_EVENTS; i++) {
      const cand = this.vfxPool[i];
      if (cand.active && cand.kind === 'laser' && cand.sourceId === sourceId) {
        ev = cand;
        break;
      }
    }
    if (!ev) {
      ev = this.vfxPool[this.vfxWriteCursor];
      this.vfxWriteCursor = (this.vfxWriteCursor + 1) % MAX_SAUSAGE_DOG_VFX_EVENTS;
    }
    ev.active = true;
    ev.kind = 'laser';
    ev.sourceId = sourceId;
    ev.x0 = x0;
    ev.y0 = y0;
    ev.z0 = z0;
    ev.x1 = x1;
    ev.y1 = y1;
    ev.z1 = z1;
    ev.ageSec = 0;
    ev.durationSec = Math.max(0.05, durationSec);
    ev.colorHex = colorHex;
    ev.scale = scale;
  }

  /** Immediately extinguishes any active continuous laser beam emitted by turret `sourceId`. */
  public clearLaserBeamVfx(sourceId: number): void {
    for (let i = 0; i < MAX_SAUSAGE_DOG_VFX_EVENTS; i++) {
      const ev = this.vfxPool[i];
      if (ev.active && ev.kind === 'laser' && ev.sourceId === sourceId) {
        ev.active = false;
        ev.sourceId = -1;
      }
    }
  }

  public isBeltTileJammedAt(gx: number, gz: number): boolean {
    if (this.beltJamPacked.size === 0) return false;
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    return this.beltJamPacked.has(packCoords(Math.floor(gx), Math.floor(gz)));
  }

  public isBeltTileJammed(tileKey: string): boolean {
    if (this.beltJamPacked.size === 0) return false;
    const commaIdx = tileKey.indexOf(',');
    if (commaIdx <= 0 || commaIdx >= tileKey.length - 1) return false;
    const gx = Number(tileKey.slice(0, commaIdx));
    const gz = Number(tileKey.slice(commaIdx + 1));
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    return this.beltJamPacked.has(packCoords(Math.floor(gx), Math.floor(gz)));
  }

  private ensureKennelSpatialGrid(): void {
    if (!this.kennelSpatialGridDirty) return;
    this.kennelSpatialGridDirty = false;
    this.kennelSpatialGrid.clear();
    const baseReach = Math.hypot(SAUSAGE_DOG_KENNEL_HALF_W, SAUSAGE_DOG_KENNEL_HALF_D);
    for (let i = 0; i < this.kennels.length; i++) {
      const k = this.kennels[i];
      const klx = kennelCenterLocal(k.gx);
      const klz = kennelCenterLocal(k.gz);
      const scale = computeKennelVisualScale(getKennelStoredItemTotal(k.storage));
      const reach = baseReach * scale + 0.5;
      this.kennelSpatialGrid.insertAabb(i, klx - reach, klz - reach, klx + reach, klz + reach);
    }
  }

  private ensureDogSpatialGrid(): void {
    if (!this.dogSpatialGridDirty) return;
    this.dogSpatialGridDirty = false;
    this.dogSpatialGrid.clear();
    const pad = SAUSAGE_DOG_HEAD_RADIUS_M + 0.5;
    for (let di = 0; di < this.dogs.length; di++) {
      const dog = this.dogs[di];
      if (
        dog.state === 'sleeping' ||
        dog.state === 'underground' ||
        dog.state === 'entering_kennel'
      ) {
        continue;
      }
      const slot = this.dogSlotById.get(dog.id);
      if (slot === undefined) continue;
      const view = this.slotSpineViews[slot];
      const nodeCount = Math.min(MAX_SPINE_NODES, Math.max(2, view.nodeCount));
      let minX = dog.lx;
      let maxX = dog.lx;
      let minZ = dog.lz;
      let maxZ = dog.lz;
      for (let n = 0; n < nodeCount; n++) {
        const vx = view.x[n];
        const vz = view.z[n];
        if (vx < minX) minX = vx;
        if (vx > maxX) maxX = vx;
        if (vz < minZ) minZ = vz;
        if (vz > maxZ) maxZ = vz;
      }
      this.dogSpatialGrid.insertAabb(di, minX - pad, minZ - pad, maxX + pad, maxZ + pad);
    }
  }

  public findBestTurretTarget(
    turretLx: number,
    turretLz: number,
    turretKind: 'gun_turret' | 'laser_turret' | 'flamethrower_turret',
    facingDir: CapytorioDirection,
    assignedTargetCounts?: ReadonlyMap<number, number>,
    preferredDogId?: number | null,
    facingDir8?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
    rangeScale: number = 1
  ): { dogId: number; lx: number; lz: number; distMeters: number } | null {
    if (this.dogs.length === 0 || !Number.isFinite(turretLx) || !Number.isFinite(turretLz)) {
      return null;
    }
    const profile = CAPYTORIO_TURRET_PROFILES[turretKind];
    if (!profile) return null;

    const safeScale = Number.isFinite(rangeScale) && rangeScale > 0 ? rangeScale : 1;
    const effectiveRangeTiles = profile.rangeTiles * safeScale;
    this.ensureDogSpatialGrid();
    const rangeM = effectiveRangeTiles * DOG_TILE_SIZE + 1.0;
    const hitCount = this.dogSpatialGrid.queryRectInto(
      turretLx - rangeM,
      turretLz - rangeM,
      turretLx + rangeM,
      turretLz + rangeM,
      this.queryDogIdsScratch
    );

    let bestDog: CapytorioSausageDogState | null = null;
    let bestAssigned = Infinity;
    let bestIsPreferred = false;
    let bestDistSq = Infinity;
    for (let qi = 0; qi < hitCount; qi++) {
      const dog = this.dogs[this.queryDogIdsScratch[qi]];
      if (
        !dog ||
        dog.isTamed ||
        dog.state === 'sleeping' ||
        dog.state === 'underground' ||
        dog.state === 'retreating' ||
        dog.state === 'entering_kennel' ||
        dog.state === 'returning_to_nap' ||
        dog.state === 'foraging_fruit' ||
        dog.state === 'shift_seeking' ||
        dog.state === 'bee_herded'
      ) {
        continue;
      }
      if (
        !isTargetInTurretRangeAndArc(
          turretLx,
          turretLz,
          facingDir,
          dog.lx,
          dog.lz,
          effectiveRangeTiles,
          profile.arcDeg,
          profile.minRangeTiles,
          DOG_TILE_SIZE,
          facingDir8
        )
      ) {
        continue;
      }
      const dx = dog.lx - turretLx;
      const dz = dog.lz - turretLz;
      const dSq = dx * dx + dz * dz;
      const assigned = assignedTargetCounts ? (assignedTargetCounts.get(dog.id) ?? 0) : 0;
      const isPreferred = preferredDogId != null && dog.id === preferredDogId;
      // Spread weapons across separate threats first (lowest assigned count);
      // on ties, keep sticky lock on preferredDogId so continuous beams drain one dog until retreat,
      // then prefer the closest threat.
      const better =
        assigned < bestAssigned ||
        (assigned === bestAssigned &&
          ((isPreferred && !bestIsPreferred) ||
            (isPreferred === bestIsPreferred && dSq < bestDistSq)));
      if (better) {
        bestAssigned = assigned;
        bestIsPreferred = isPreferred;
        bestDistSq = dSq;
        bestDog = dog;
      }
    }
    if (!bestDog) return null;
    _turretTargetScratch.dogId = bestDog.id;
    _turretTargetScratch.lx = bestDog.lx;
    _turretTargetScratch.lz = bestDog.lz;
    _turretTargetScratch.distMeters = Math.sqrt(bestDistSq);
    return _turretTargetScratch;
  }

  public setPeacefulMode(peaceful: boolean): void {
    const next = Boolean(peaceful);
    if (this.peacefulMode === next) return;
    this.peacefulMode = next;
    if (next) {
      this.pauseKennelsAndRecallAllDogs();
    } else if (!this.autopilotPaused) {
      this.wakeKennelsIfReady();
    }
  }

  /** Surface dogs currently in the far distance-LOD band (diagnostics). */
  public getFarLodDogCount(): number {
    return this.lastFarLodCount;
  }

  public isPeacefulMode(): boolean {
    return this.peacefulMode;
  }

  public setMaxDogLength(maxLength: number): void {
    const next = sanitizeSausageDogMaxLength(maxLength);
    if (this.maxDogLength === next) return;
    this.maxDogLength = next;
    for (let i = 0; i < this.dogs.length; i++) {
      const dog = this.dogs[i];
      const clampedNext = Math.max(dog.naturalSegments, Math.min(MAX_SPINE_NODES - 1, next));
      const requiredForCargo = Math.min(
        MAX_SPINE_NODES - 1,
        dog.naturalSegments + dog.stolenItems.length
      );
      // Preserve carried items across serialize()/hydrate() and boop shrink while enforcing the new cap.
      dog.maxSegments = Math.max(clampedNext, requiredForCargo);
      const maxStolen = Math.max(0, clampedNext - dog.naturalSegments);
      if (
        (dog.state === 'raiding' || dog.state === 'snacking') &&
        dog.stolenItems.length >= maxStolen
      ) {
        dog.state = 'retreating';
      }
    }
  }

  public getMaxDogLength(): number {
    return this.maxDogLength;
  }

  public setAutopilotTutorialActive(active: boolean): void {
    const next = Boolean(active);
    if (this.autopilotPaused === next) return;
    this.autopilotPaused = next;
    if (next) {
      this.pauseKennelsAndRecallAllDogs();
    } else if (!this.peacefulMode) {
      this.wakeKennelsIfReady();
    }
  }

  public isAutopilotTutorialActive(): boolean {
    return this.autopilotPaused;
  }

  public setMapGenConfig(
    seed: number,
    startingArea: number,
    kennelFrequency: number,
    peaceful: boolean
  ): void {
    const nextSeed = Number.isFinite(seed) ? Math.floor(seed) : 1337;
    const nextStarting = Number.isFinite(startingArea) ? Math.max(0.25, Math.min(6, startingArea)) : 1.0;
    const nextFreq = Number.isFinite(kennelFrequency) ? Math.max(0, Math.min(6, kennelFrequency)) : 1.0;
    const nextPeaceful = Boolean(peaceful);

    const terrainChanged =
      this.mapSeed !== nextSeed ||
      Math.abs(this.startingArea - nextStarting) > 1e-6 ||
      Math.abs(this.kennelFrequency - nextFreq) > 1e-6;

    this.mapSeed = nextSeed;
    this.startingArea = nextStarting;
    this.kennelFrequency = nextFreq;
    this.peacefulMode = nextPeaceful;

    if (terrainChanged) {
      this.clearRuntimeEntities();
      this.scannedChunks.clear();
      this.scannedFactorioChunks.clear();
      this.pendingFactorioChunks.length = 0;
      this.pendingFactorioChunkCursor = 0;
      this.initialRingDiscovered = false;
      this.lastDiscoveryChunkX = 0x7fffffff;
      this.lastDiscoveryChunkZ = 0x7fffffff;
    } else if (nextPeaceful) {
      this.pauseKennelsAndRecallAllDogs();
    } else if (!this.autopilotPaused) {
      this.wakeKennelsIfReady();
    }
  }

  public getKennelAt(gx: number, gz: number): CapytorioSausageDogKennelState | null {
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    for (let i = 0; i < this.kennels.length; i++) {
      const k = this.kennels[i];
      if (
        ix >= k.gx &&
        ix < k.gx + SAUSAGE_DOG_KENNEL_FOOTPRINT &&
        iz >= k.gz &&
        iz < k.gz + SAUSAGE_DOG_KENNEL_FOOTPRINT
      ) {
        return k;
      }
    }
    return null;
  }

  public getKennelStoredTotal(kennelId: number): number {
    const k = this.findKennelById(kennelId);
    if (!k) return 0;
    return getKennelStoredItemTotal(k.storage);
  }

  public isKennelFull(kennelId: number): boolean {
    const k = this.findKennelById(kennelId);
    if (!k) return false;
    return isKennelChestFullByCount(getKennelStoredItemTotal(k.storage));
  }

  /**
   * Deposits items into a Kennel chest.
   * Returning dogs always pass `respectSoftLimit = false` so they can overfill the kennel chest
   * with no hard limit and zero lost items. Manual/inserter deposits may pass `respectSoftLimit = true`.
   */
  public depositItemIntoKennel(
    kennelId: number,
    itemId: CapytorioItemId,
    count: number = 1,
    respectSoftLimit: boolean = false
  ): number {
    if (!itemId || typeof itemId !== 'string') return 0;
    const safeCount = Number.isFinite(count) ? Math.floor(count) : 0;
    if (safeCount <= 0) return 0;
    const k = this.findKennelById(kennelId);
    if (!k) return 0;
    if (!k.storage) k.storage = {};

    let move = safeCount;
    if (respectSoftLimit) {
      const currentTotal = getKennelStoredItemTotal(k.storage);
      const room = Math.max(0, SAUSAGE_DOG_KENNEL_CHEST_SOFT_LIMIT - currentTotal);
      move = Math.min(safeCount, room);
      if (move <= 0) return 0;
    }

    k.storage[itemId] = Math.max(0, Math.floor(k.storage[itemId] ?? 0)) + move;
    this.kennelSpatialGridDirty = true;
    if (isKennelChestFullByCount(getKennelStoredItemTotal(k.storage))) {
      k.sleeping = true;
    }
    return move;
  }

  /**
   * Zero-allocation primitive withdrawal for hot-path inserter grabs.
   * Returns the exact number of items removed from the Kennel chest.
   */
  public takeSingleItemFromKennel(
    kennelId: number,
    itemId: CapytorioItemId,
    maxAmount: number = 1
  ): number {
    if (!itemId || typeof itemId !== 'string') return 0;
    const safeLimit = Number.isFinite(maxAmount) ? Math.floor(maxAmount) : 1;
    if (safeLimit <= 0) return 0;
    const k = this.findKennelById(kennelId);
    if (!k || !k.storage) return 0;
    const stored = Math.max(0, Math.floor(k.storage[itemId] ?? 0));
    if (stored <= 0) return 0;
    const take = Math.min(stored, safeLimit);
    const remaining = stored - take;
    if (remaining <= 0) delete k.storage[itemId];
    else k.storage[itemId] = remaining;
    this.kennelSpatialGridDirty = true;
    return take;
  }

  /**
   * Withdraws stored items from a Kennel chest (either a specific `itemId` up to `maxAmount`,
   * or all stored items when `itemId` is omitted).
   */
  public withdrawItemFromKennel(
    kennelId: number,
    itemId?: CapytorioItemId,
    maxAmount?: number
  ): Array<{ item: CapytorioItemId; count: number }> {
    const k = this.findKennelById(kennelId);
    if (!k || !k.storage) return [];
    const out: Array<{ item: CapytorioItemId; count: number }> = [];
    const safeLimit =
      typeof maxAmount === 'number' && Number.isFinite(maxAmount)
        ? Math.max(1, Math.floor(maxAmount))
        : Infinity;

    if (itemId) {
      const stored = Math.max(0, Math.floor(k.storage[itemId] ?? 0));
      if (stored <= 0) return out;
      const take = Math.min(stored, safeLimit);
      const remaining = stored - take;
      if (remaining <= 0) delete k.storage[itemId];
      else k.storage[itemId] = remaining;
      out.push({ item: itemId, count: take });
    } else {
      let budget = safeLimit;
      for (const key of Object.keys(k.storage) as CapytorioItemId[]) {
        if (budget <= 0) break;
        const stored = Math.max(0, Math.floor(k.storage[key] ?? 0));
        if (stored <= 0) {
          delete k.storage[key];
          continue;
        }
        const take = Math.min(stored, budget);
        const remaining = stored - take;
        if (remaining <= 0) delete k.storage[key];
        else k.storage[key] = remaining;
        out.push({ item: key, count: take });
        if (Number.isFinite(budget)) budget -= take;
      }
    }

    if (out.length > 0) {
      this.kennelSpatialGridDirty = true;
    }
    return out;
  }

  public getActiveDogs(): readonly CapytorioSausageDogState[] {
    return this.dogs;
  }

  public getKennels(): readonly CapytorioSausageDogKennelState[] {
    return this.kennels;
  }

  public removeWildKennelById(kennelId: number): CapytorioSausageDogKennelState | null {
    const idx = this.kennels.findIndex((k) => k.id === kennelId);
    if (idx < 0) return null;
    const [removed] = this.kennels.splice(idx, 1);
    return removed ?? null;
  }

  public restoreWildKennel(kennel: CapytorioSausageDogKennelState): void {
    if (!this.kennels.some((k) => k.id === kennel.id)) {
      this.kennels.push(kennel);
    }
  }

  /**
   * Deterministically discovers dry-land 4x4 Kennels outside the Factorio starting area.
   * When `sampleFactorioBiterSpawnersInChunk` is provided (standard Capys World gameplay), Kennels
   * spawn strictly at genuine Factorio `enemy-base` (`biter-spawner` / `spitter-spawner`)
   * locations outside the starting area — never inside the starting area and never synthetically.
   */
  public discoverKennelsAround(
    centerGx: number,
    centerGz: number,
    isTileWater: (gx: number, gz: number) => boolean,
    sampleFactorioBiterSpawnersInChunk?: (cx: number, cy: number) => Int16Array,
    maxChunksPerCall: number = Infinity
  ): number {
    if (this.kennelFrequency <= 0 || this.kennels.length >= MAX_SAUSAGE_DOG_KENNELS) {
      return 0;
    }
    const safeRadius = this.getEffectiveSafeRadiusTiles();
    let spawned = 0;

    if (sampleFactorioBiterSpawnersInChunk) {
      const safeStartingArea = Number.isFinite(this.startingArea) ? Math.max(0.5, this.startingArea) : 1.0;
      const authenticSafeRadius = Math.max(
        safeRadius,
        Math.round(AUTHENTIC_STARTING_AREA_BASE_TILES * safeStartingArea)
      );

      if (!this.initialRingDiscovered) {
        this.initialRingDiscovered = true;
        const maxRingTiles = Math.min(384, Math.round(authenticSafeRadius + 160));
        const maxC = Math.ceil(maxRingTiles / FACTORIO_CHUNK_SIZE_TILES);
        const candidates: Array<{ cx: number; cy: number; dSq: number }> = [];
        for (let cy = -maxC; cy <= maxC; cy++) {
          for (let cx = -maxC; cx <= maxC; cx++) {
            const cCenterX = (cx + 0.5) * FACTORIO_CHUNK_SIZE_TILES;
            const cCenterZ = (cy + 0.5) * FACTORIO_CHUNK_SIZE_TILES;
            const dist = Math.hypot(cCenterX, cCenterZ);
            if (dist + FACTORIO_CHUNK_SIZE_TILES * 0.8 < authenticSafeRadius) continue;
            if (dist - FACTORIO_CHUNK_SIZE_TILES > maxRingTiles) continue;
            const cKey = packCoords(cx, cy);
            if (this.scannedFactorioChunks.has(cKey)) continue;
            this.scannedFactorioChunks.add(cKey);
            const dxHero = cCenterX - centerGx;
            const dzHero = cCenterZ - centerGz;
            candidates.push({ cx, cy, dSq: dxHero * dxHero + dzHero * dzHero });
          }
        }
        candidates.sort((a, b) => a.dSq - b.dSq);
        for (let i = 0; i < candidates.length; i++) {
          this.pendingFactorioChunks.push(candidates[i].cx, candidates[i].cy);
        }
      }

      const heroFcX = Math.floor(centerGx / FACTORIO_CHUNK_SIZE_TILES);
      const heroFcZ = Math.floor(centerGz / FACTORIO_CHUNK_SIZE_TILES);
      if (
        Math.abs(heroFcX - this.lastDiscoveryChunkX) >= 2 ||
        Math.abs(heroFcZ - this.lastDiscoveryChunkZ) >= 2
      ) {
        this.lastDiscoveryChunkX = heroFcX;
        this.lastDiscoveryChunkZ = heroFcZ;
        const scanR = 4;
        for (let dz = -scanR; dz <= scanR; dz++) {
          for (let dx = -scanR; dx <= scanR; dx++) {
            const cx = heroFcX + dx;
            const cy = heroFcZ + dz;
            const cCenterX = (cx + 0.5) * FACTORIO_CHUNK_SIZE_TILES;
            const cCenterZ = (cy + 0.5) * FACTORIO_CHUNK_SIZE_TILES;
            if (Math.hypot(cCenterX, cCenterZ) + FACTORIO_CHUNK_SIZE_TILES * 0.8 < authenticSafeRadius) {
              continue;
            }
            const cKey = packCoords(cx, cy);
            if (this.scannedFactorioChunks.has(cKey)) continue;
            this.scannedFactorioChunks.add(cKey);
            this.pendingFactorioChunks.push(cx, cy);
          }
        }
      }

      let chunksScanned = 0;
      const limit = Number.isFinite(maxChunksPerCall) ? Math.max(1, Math.floor(maxChunksPerCall)) : Infinity;
      const bootstrapLimit = Number.isFinite(limit) ? Math.max(limit, 96) : Infinity;
      while (
        this.pendingFactorioChunkCursor + 1 < this.pendingFactorioChunks.length &&
        this.kennels.length < MAX_SAUSAGE_DOG_KENNELS &&
        (chunksScanned < limit || (this.kennels.length === 0 && chunksScanned < bootstrapLimit))
      ) {
        const cx = this.pendingFactorioChunks[this.pendingFactorioChunkCursor++];
        const cy = this.pendingFactorioChunks[this.pendingFactorioChunkCursor++];
        spawned += this.trySeedKennelsFromFactorioSpawnersInChunk(
          cx,
          cy,
          authenticSafeRadius,
          isTileWater,
          sampleFactorioBiterSpawnersInChunk
        );
        chunksScanned++;
      }
      if (this.pendingFactorioChunkCursor >= this.pendingFactorioChunks.length) {
        this.pendingFactorioChunks.length = 0;
        this.pendingFactorioChunkCursor = 0;
      }

      return spawned;
    }

    if (!this.initialRingDiscovered) {
      this.initialRingDiscovered = true;
      const maxRingTiles = safeRadius + 72;
      const minChunk = -Math.ceil(maxRingTiles / CHUNK_SIZE_TILES);
      const maxChunk = Math.ceil(maxRingTiles / CHUNK_SIZE_TILES);
      for (let cz = minChunk; cz <= maxChunk; cz++) {
        for (let cx = minChunk; cx <= maxChunk; cx++) {
          if (this.kennels.length >= MAX_SAUSAGE_DOG_KENNELS) break;
          spawned += this.trySeedKennelInChunk(cx, cz, safeRadius, isTileWater);
        }
      }
    }

    const heroCx = Math.floor(centerGx / CHUNK_SIZE_TILES);
    const heroCz = Math.floor(centerGz / CHUNK_SIZE_TILES);
    if (
      Math.abs(heroCx - this.lastDiscoveryChunkX) >= 2 ||
      Math.abs(heroCz - this.lastDiscoveryChunkZ) >= 2
    ) {
      this.lastDiscoveryChunkX = heroCx;
      this.lastDiscoveryChunkZ = heroCz;
      const scanRadiusChunks = 7;
      for (let dz = -scanRadiusChunks; dz <= scanRadiusChunks; dz++) {
        for (let dx = -scanRadiusChunks; dx <= scanRadiusChunks; dx++) {
          if (this.kennels.length >= MAX_SAUSAGE_DOG_KENNELS) break;
          spawned += this.trySeedKennelInChunk(heroCx + dx, heroCz + dz, safeRadius, isTileWater);
        }
      }
    }

    return spawned;
  }

  private trySeedKennelsFromFactorioSpawnersInChunk(
    cx: number,
    cy: number,
    authenticSafeRadius: number,
    isTileWater: (gx: number, gz: number) => boolean,
    sampleFactorioBiterSpawnersInChunk: (cx: number, cy: number) => Int16Array
  ): number {
    const spawners = sampleFactorioBiterSpawnersInChunk(cx, cy);
    if (!spawners || spawners.length < 2) return 0;

    let added = 0;
    for (let si = 0; si + 1 < spawners.length && this.kennels.length < MAX_SAUSAGE_DOG_KENNELS; si += 2) {
      const spGx = spawners[si];
      const spGz = spawners[si + 1];
      if (Math.hypot(spGx, spGz) < authenticSafeRadius) continue;

      let placedGx = 0;
      let placedGz = 0;
      let validSpot = false;
      for (let ni = 0; ni < KENNEL_NUDGE_OFFSETS.length; ni += 2) {
        const candGx = spGx - 2 + KENNEL_NUDGE_OFFSETS[ni];
        const candGz = spGz - 2 + KENNEL_NUDGE_OFFSETS[ni + 1];
        const cGx = kennelCenterTile(candGx);
        const cGz = kennelCenterTile(candGz);
        if (Math.hypot(cGx, cGz) < authenticSafeRadius) continue;

        let dryAndSafe = true;
        for (let oz = 0; oz < SAUSAGE_DOG_KENNEL_FOOTPRINT && dryAndSafe; oz++) {
          for (let ox = 0; ox < SAUSAGE_DOG_KENNEL_FOOTPRINT; ox++) {
            const tx = candGx + ox;
            const tz = candGz + oz;
            if (Math.hypot(tx, tz) < authenticSafeRadius || isTileWater(tx, tz)) {
              dryAndSafe = false;
              break;
            }
          }
        }
        if (!dryAndSafe) continue;

        let tooClose = false;
        for (let i = 0; i < this.kennels.length; i++) {
          const other = this.kennels[i];
          if (Math.hypot(other.gx - candGx, other.gz - candGz) < MIN_KENNEL_SPACING_TILES) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) {
          validSpot = false;
          break;
        }
        placedGx = candGx;
        placedGz = candGz;
        validSpot = true;
        break;
      }

      if (!validSpot) continue;

      this.kennels.push({
        id: this.nextKennelId++,
        gx: placedGx,
        gz: placedGz,
        factionId: 'capys_world-meadow',
        cooldownSec: 0,
        activeDogIds: [],
        sleeping: true,
        storage: {},
      });
      this.kennelSpatialGridDirty = true;
      added++;
    }
    return added;
  }

  private trySeedKennelInChunk(
    cx: number,
    cz: number,
    safeRadius: number,
    isTileWater: (gx: number, gz: number) => boolean
  ): number {
    const cKey = packCoords(cx, cz);
    if (this.scannedChunks.has(cKey)) return 0;
    this.scannedChunks.add(cKey);

    // Quick chunk distance reject before hashing/water checks
    const chunkCenterGx = cx * CHUNK_SIZE_TILES + CHUNK_SIZE_TILES * 0.5;
    const chunkCenterGz = cz * CHUNK_SIZE_TILES + CHUNK_SIZE_TILES * 0.5;
    if (Math.hypot(chunkCenterGx, chunkCenterGz) + CHUNK_SIZE_TILES < safeRadius) {
      return 0;
    }

    const spawnProb = Math.min(0.85, 0.22 * this.kennelFrequency);
    const roll = hashChunk01(this.mapSeed, cx, cz, 11);
    if (roll >= spawnProb) return 0;

    const offsetX = Math.floor(hashChunk01(this.mapSeed, cx, cz, 23) * (CHUNK_SIZE_TILES - SAUSAGE_DOG_KENNEL_FOOTPRINT));
    const offsetZ = Math.floor(hashChunk01(this.mapSeed, cx, cz, 37) * (CHUNK_SIZE_TILES - SAUSAGE_DOG_KENNEL_FOOTPRINT));
    const gx = cx * CHUNK_SIZE_TILES + offsetX;
    const gz = cz * CHUNK_SIZE_TILES + offsetZ;

    // Enforce strict >= safeRadius (and >= 90 tiles) on EVERY tile of the 4x4 Kennel footprint + center
    const centerGx = kennelCenterTile(gx);
    const centerGz = kennelCenterTile(gz);
    if (Math.hypot(centerGx, centerGz) < safeRadius) return 0;

    for (let oz = 0; oz < SAUSAGE_DOG_KENNEL_FOOTPRINT; oz++) {
      for (let ox = 0; ox < SAUSAGE_DOG_KENNEL_FOOTPRINT; ox++) {
        const tx = gx + ox;
        const tz = gz + oz;
        if (Math.hypot(tx, tz) < safeRadius) return 0;
        if (isTileWater(tx, tz)) return 0;
      }
    }

    // Enforce clean inter-kennel spacing
    for (let i = 0; i < this.kennels.length; i++) {
      const other = this.kennels[i];
      if (Math.hypot(other.gx - gx, other.gz - gz) < MIN_KENNEL_SPACING_TILES) {
        return 0;
      }
    }

    const paused = this.peacefulMode || this.autopilotPaused;
    this.kennels.push({
      id: this.nextKennelId++,
      gx,
      gz,
      factionId: 'capys_world-meadow',
      cooldownSec: 0,
      activeDogIds: [],
      sleeping: paused || this.activityScore < KENNEL_WAKE_ACTIVITY_THRESHOLD,
      storage: {},
    });
    this.kennelSpatialGridDirty = true;
    return 1;
  }

  public spawnTestRaid(
    nearGx: number,
    nearGz: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs'>
  ): number {
    if (this.peacefulMode || this.autopilotPaused) return 0;
    const desiredCount = 3;
    const baseGx = Math.round(clampFinite(nearGx, 0));
    const baseGz = Math.round(clampFinite(nearGz, 0));
    const nearestKennel = this.findNearestKennel(baseGx * DOG_TILE_SIZE, baseGz * DOG_TILE_SIZE);

    let spawned = 0;
    for (let attempt = 0; attempt < desiredCount; attempt++) {
      if (this.dogs.length >= MAX_SAUSAGE_DOGS) break;
      const angle = (attempt * Math.PI * 2) / desiredCount + 0.45;
      const candidateGx = baseGx + Math.round(Math.cos(angle) * 8);
      const candidateGz = baseGz + Math.round(Math.sin(angle) * 8);

      const found = this.findNearestValidDryTile(
        candidateGx,
        candidateGz,
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      );
      if (!found) continue;

      const lx = _pushOutScratch.x;
      const lz = _pushOutScratch.z;
      const yaw = Math.atan2(baseGx * DOG_TILE_SIZE - lx, baseGz * DOG_TILE_SIZE - lz);
      const kennelId = nearestKennel ? nearestKennel.id : 0;
      const dog = this.spawnDogInternal(kennelId, lx, lz, yaw);
      if (!dog) break;

      if (nearestKennel) {
        nearestKennel.activeDogIds.push(dog.id);
        nearestKennel.sleeping = false;
      } else {
        // Synthetic far-perimeter retreat anchor >= 96 tiles away when no Kennel exists yet
        const slot = this.dogSlotById.get(dog.id);
        if (slot !== undefined) {
          const outAngle = Math.atan2(lz, lx);
          this.slotHomeLx[slot] = Math.cos(outAngle) * (this.getEffectiveSafeRadiusTiles() + 8) * DOG_TILE_SIZE;
          this.slotHomeLz[slot] = Math.sin(outAngle) * (this.getEffectiveSafeRadiusTiles() + 8) * DOG_TILE_SIZE;
        }
      }
      spawned++;
    }
    // Fallback near center if all radius-8 perimeter points were water/blocked
    if (spawned === 0 && this.dogs.length < MAX_SAUSAGE_DOGS) {
      const found = this.findNearestValidDryTile(
        baseGx,
        baseGz,
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      );
      if (found) {
        const lx = _pushOutScratch.x;
        const lz = _pushOutScratch.z;
        const yaw = Math.atan2(baseGx * DOG_TILE_SIZE - lx, baseGz * DOG_TILE_SIZE - lz);
        const kennelId = nearestKennel ? nearestKennel.id : 0;
        const dog = this.spawnDogInternal(kennelId, lx, lz, yaw);
        if (dog) {
          if (nearestKennel) {
            nearestKennel.activeDogIds.push(dog.id);
            nearestKennel.sleeping = false;
          } else {
            const slot = this.dogSlotById.get(dog.id);
            if (slot !== undefined) {
              const outAngle = Math.atan2(lz, lx);
              this.slotHomeLx[slot] = Math.cos(outAngle) * (this.getEffectiveSafeRadiusTiles() + 8) * DOG_TILE_SIZE;
              this.slotHomeLz[slot] = Math.sin(outAngle) * (this.getEffectiveSafeRadiusTiles() + 8) * DOG_TILE_SIZE;
            }
          }
          spawned++;
        }
      }
    }
    return spawned;
  }

  public step(dt: number, ctx: CapytorioDogStepContext): void {
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.25, dt)) : 0;
    if (hasSimLabObserver() && safeDt > 0) {
      notifySimLabStep('dogs', this, safeDt);
    }
    const safeHeroLx = clampWorldCoord(ctx.heroLx, 0);
    const safeHeroLz = clampWorldCoord(ctx.heroLz, 0);
    this.activityScore = Math.max(0, clampFinite(ctx.factoryActivityScore, this.activityScore));
    this.evolutionFactor = computeEvolutionFactor(this.activityScore);
    this.evolutionTier = computeEvolutionTier(this.evolutionFactor);

    // Step VFX decay pool (zero allocations)
    for (let i = 0; i < MAX_SAUSAGE_DOG_VFX_EVENTS; i++) {
      const ev = this.vfxPool[i];
      if (!ev.active) continue;
      ev.ageSec += safeDt;
      if (ev.ageSec >= ev.durationSec) {
        ev.active = false;
      }
    }

    this.simClockSec += safeDt;
    this.astarPlansThisTick = 0;

    // Discover frontier Kennels outside the authentic Factorio starting area (batched per tick to prevent stalls)
    profSubStart('capy_dogs_kennels');
    const heroGx = Math.round(safeHeroLx / DOG_TILE_SIZE);
    const heroGz = Math.round(safeHeroLz / DOG_TILE_SIZE);
    this.discoverKennelsAround(
      heroGx,
      heroGz,
      ctx.isTileWater,
      ctx.sampleFactorioBiterSpawnersInChunk,
      8
    );

    const paused = this.peacefulMode || this.autopilotPaused;
    const tierStats = getEvolutionTierStats(this.evolutionTier);
    const hasChunkPollution = typeof ctx.consumeChunkPollutionForKennel === 'function';
    const hasPollutionGating =
      typeof ctx.pollutionUnits === 'number' && typeof ctx.pollutionRadiusTiles === 'number';
    const pollutionUnits = hasPollutionGating ? (ctx.pollutionUnits as number) : 0;
    const pollutionRadiusTiles = hasPollutionGating ? (ctx.pollutionRadiusTiles as number) : 0;
    const waveThreshold = KENNEL_POLLUTION_WAVE_THRESHOLD_BASE * (1 + this.evolutionFactor * 0.5);

    // Update Kennels & Factorio-authentic chunk-pollution-gated raid waves
    for (let ki = 0; ki < this.kennels.length; ki++) {
      const k = this.kennels[ki];
      // Prune inactive dog IDs in-place (zero allocations)
      for (let di = k.activeDogIds.length - 1; di >= 0; di--) {
        if (!this.dogSlotById.has(k.activeDogIds[di])) {
          swapPopAt(k.activeDogIds, di);
        }
      }

      if (k.cooldownSec > 0) {
        k.cooldownSec = Math.max(0, k.cooldownSec - safeDt);
      }

      const storedTotal = getKennelStoredItemTotal(k.storage);
      const chestFull = isKennelChestFullByCount(storedTotal);

      if (paused || chestFull) {
        k.sleeping = true;
        continue;
      }

      const kennelCenterLx = kennelCenterLocal(k.gx);
      const kennelCenterLz = kennelCenterLocal(k.gz);
      const kennelCenterGx = Math.round(kennelCenterTile(k.gx));
      const kennelCenterGz = Math.round(kennelCenterTile(k.gz));
      const distToHeroTiles =
        Math.hypot(kennelCenterLx - safeHeroLx, kennelCenterLz - safeHeroLz) / DOG_TILE_SIZE;
      const distToOriginTiles = Math.hypot(kennelCenterLx, kennelCenterLz) / DOG_TILE_SIZE;
      const heroProvoked = distToHeroTiles <= KENNEL_HERO_PROVOKE_RADIUS_TILES;
      let pollutionTriggered = false;

      if (hasChunkPollution) {
        const absorbCap = KENNEL_POLLUTION_ABSORB_PER_SEC * safeDt;
        const absorbed = ctx.consumeChunkPollutionForKennel!(kennelCenterGx, kennelCenterGz, absorbCap);
        if (absorbed > 0) {
          k.absorbedPollution = Math.min(waveThreshold * 4, (k.absorbedPollution ?? 0) + absorbed);
        }
        pollutionTriggered = (k.absorbedPollution ?? 0) >= waveThreshold;
        if (k.cooldownSec > 0 || (!pollutionTriggered && !heroProvoked)) {
          k.sleeping = true;
          continue;
        }
      } else if (hasPollutionGating) {
        const pollutionReached =
          pollutionUnits >= KENNEL_POLLUTION_WAKE_UNITS &&
          distToOriginTiles <= pollutionRadiusTiles;
        if (k.cooldownSec > 0 || (!pollutionReached && !heroProvoked)) {
          k.sleeping = true;
          continue;
        }
      } else if (k.cooldownSec > 0 || this.activityScore < KENNEL_WAKE_ACTIVITY_THRESHOLD) {
        k.sleeping = true;
        continue;
      }

      k.sleeping = false;
      const effectiveMaxDogs = computeKennelMaxActiveDogs(tierStats.maxDogsPerKennel, storedTotal);
      if (
        k.activeDogIds.length < effectiveMaxDogs &&
        this.dogs.length < MAX_SAUSAGE_DOGS
      ) {
        if (distToHeroTiles <= 260 || distToOriginTiles <= 360) {
          const kScale = computeKennelVisualScale(storedTotal);
          const spawnGx = kennelCenterGx;
          const spawnGz = Math.ceil(
            kennelCenterTile(k.gz) + (SAUSAGE_DOG_KENNEL_HALF_D * kScale + 1.4) / DOG_TILE_SIZE
          );
          if (
            this.findNearestValidDryTile(
              spawnGx,
              spawnGz,
              ctx.isTileWater,
              ctx.isTileSolidForDogs
            )
          ) {
            const lx = _pushOutScratch.x;
            const lz = _pushOutScratch.z;
            const yaw = Math.atan2(safeHeroLx - lx, safeHeroLz - lz);
            const spawnedDog = this.spawnDogInternal(k.id, lx, lz, yaw);
            if (spawnedDog) {
              k.activeDogIds.push(spawnedDog.id);
              if (hasChunkPollution && pollutionTriggered) {
                const perDogCost = waveThreshold / Math.max(1, effectiveMaxDogs);
                k.absorbedPollution = Math.max(0, (k.absorbedPollution ?? 0) - perDogCost);
              }
              if (k.activeDogIds.length >= effectiveMaxDogs) {
                k.cooldownSec = computeKennelSpawnCooldownSec(
                  CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.kennelCooldownSec,
                  this.evolutionFactor,
                  storedTotal
                );
              }
            }
          }
        }
      }
    }
    profSubEnd('capy_dogs_kennels');

    // Apply previous frame's off-thread PBD spine + dog-vs-dog separation buffer (if ready)
    const appliedWorkerPairSep = this.applyCompletedWorkerPhysics(ctx);
    this.slotWorkerDeferredSpine.fill(0);

    // Clear and rebuild belt jam tile registry for this tick
    profSubStart('capy_dogs_step');
    this.beltJamPacked.clear();
    this.lodTick = (this.lodTick + 1) % SAUSAGE_DOG_LOD_FAR_STRIDE;
    let farLodCount = 0;
    let surfaceDogCount = 0;
    for (let i = 0; i < this.dogs.length; i++) {
      if (CapytorioSausageDogSystem.isSurfaceSpineState(this.dogs[i].state)) surfaceDogCount++;
    }
    const deferSpineToWorker =
      this.workerPhysicsEnabled &&
      surfaceDogCount >= WORKER_PBD_MIN_ACTIVE_DOGS &&
      this.dogPhysicsBridge.isAvailable() &&
      !this.dogPhysicsBridge.isInFlight() &&
      this.dogPhysicsBridge.getCompletedStepCount() > 0;
    if (!deferSpineToWorker && this.dogPhysicsBridge.isInFlight()) {
      // Main thread is solving synchronously this tick; drop the lagging in-flight worker result
      // so it cannot rubber-band spines backwards on a later frame.
      this.dogPhysicsBridge.invalidateInFlightGeneration();
    }

    // Step active dogs in reverse so kennel return removal is safe in-place
    for (let di = this.dogs.length - 1; di >= 0; di--) {
      const dog = this.dogs[di];
      const slot = this.dogSlotById.get(dog.id);
      if (slot === undefined) continue;
      this.slotLodSkipped[slot] = 0;

      if (dog.nipCooldownSec !== undefined && dog.nipCooldownSec > 0) {
        dog.nipCooldownSec = Math.max(0, dog.nipCooldownSec - safeDt);
      }
      if (this.slotSnackCooldown[slot] > 0) {
        this.slotSnackCooldown[slot] = Math.max(0, this.slotSnackCooldown[slot] - safeDt);
      }
      if (this.slotTunnelCooldown[slot] > 0) {
        this.slotTunnelCooldown[slot] = Math.max(0, this.slotTunnelCooldown[slot] - safeDt);
      }
      if (this.slotSplitterCooldown[slot] > 0) {
        this.slotSplitterCooldown[slot] = Math.max(0, this.slotSplitterCooldown[slot] - safeDt);
      }
      if (this.slotClimbCooldown[slot] > 0) {
        this.slotClimbCooldown[slot] = Math.max(0, this.slotClimbCooldown[slot] - safeDt);
      }

      if (dog.state === 'entering_kennel') {
        this.stepEnteringKennelDog(dog, di, slot, safeDt, ctx);
        continue;
      }

      if (paused) {
        if (dog.state === 'underground') {
          this.ejectDogFromUnderground(dog, slot, ctx, true);
        } else if (dog.state !== 'retreating' && dog.state !== 'sleeping') {
          dog.state = 'retreating';
          dog.splitterExitTimerSec = 0;
        }
        if (dog.stolenItems.length > 0) {
          this.enforcePostPbdSolidAndWaterPushOut(dog, slot, this.getDogNodeCount(dog), ctx);
          this.flushAllStolenItemsToProtectedRecovery(dog, slot, ctx);
        }
      }

      if (dog.state === 'sleeping') {
        continue;
      }

      if (dog.state === 'underground') {
        this.stepUndergroundDog(dog, slot, safeDt, ctx, paused);
        continue;
      }

      if (dog.state === 'splitter') {
        this.stepSplitterDog(dog, slot, safeDt, ctx, paused);
        continue;
      }

      let stepDt = safeDt;
      if (this.farLodEnabled) {
        const distHeroSq = (dog.lx - safeHeroLx) * (dog.lx - safeHeroLx) + (dog.lz - safeHeroLz) * (dog.lz - safeHeroLz);
        const wasFar = this.slotFarLod[slot] === 1;
        const farR = wasFar ? SAUSAGE_DOG_LOD_FAR_EXIT_M : SAUSAGE_DOG_LOD_FAR_ENTER_M;
        const isFar = Number.isFinite(distHeroSq) && distHeroSq > farR * farR;
        this.slotFarLod[slot] = isFar ? 1 : 0;
        if (isFar) {
          farLodCount++;
          if ((slot + this.lodTick) % SAUSAGE_DOG_LOD_FAR_STRIDE !== 0) {
            this.slotLodPendingDt[slot] = Math.min(
              SAUSAGE_DOG_LOD_MAX_STEP_DT,
              this.slotLodPendingDt[slot] + safeDt
            );
            this.slotLodSkipped[slot] = 1;
            if (!paused) {
              this.registerDogBeltJam(slot, this.slotSpineViews[slot].nodeCount, ctx);
            }
            continue;
          }
        }
        // Step frame (or a dog that just turned near): flush any deferred dt into this step.
        if (this.slotLodPendingDt[slot] > 0) {
          stepDt = Math.min(SAUSAGE_DOG_LOD_MAX_STEP_DT, this.slotLodPendingDt[slot] + safeDt);
          this.slotLodPendingDt[slot] = 0;
        }
      } else {
        this.slotFarLod[slot] = 0;
        this.slotLodPendingDt[slot] = 0;
      }

      const removed = this.stepSurfaceDog(
        dog,
        di,
        slot,
        stepDt,
        ctx,
        paused,
        safeHeroLx,
        safeHeroLz,
        deferSpineToWorker
      );
      if (removed) continue;
    }
    this.lastFarLodCount = farLodCount;
    profSubEnd('capy_dogs_step');

    // Catch any deferred-worker or growth link stretch before final solid-body separation
    this.enforceSpineLinkIntegrity(ctx);

    // Strict 3D solid-body separation pass (PR #67): dog-vs-dog, self-collision, kennels, trees, felled logs & UFO
    profSubStart('capy_dogs_collisions');
    this.resolveSolidBodyCollisions(ctx, appliedWorkerPairSep);
    this.dogSpatialGridDirty = true;
    profSubEnd('capy_dogs_collisions');

    // Dispatch next ping-pong buffer to the Sausage Dog PBD physics worker when busy
    if (
      this.workerPhysicsEnabled &&
      surfaceDogCount >= WORKER_PBD_MIN_ACTIVE_DOGS &&
      this.dogPhysicsBridge.isAvailable()
    ) {
      this.dispatchWorkerPhysics(safeDt);
    }
  }

  private static isSurfaceSpineState(state: CapytorioSausageDogBehaviorState): boolean {
    return (
      state === 'raiding' ||
      state === 'snacking' ||
      state === 'retreating' ||
      state === 'shift_seeking' ||
      state === 'returning_to_nap' ||
      state === 'bee_herded'
    );
  }

  /**
   * Guarantees that no surface dog renders with a detached head or over-stretched body link
   * after deferred worker ticks or growth/shrink mutations.
   */
  private enforceSpineLinkIntegrity(ctx: CapytorioDogStepContext): void {
    const headMaxDist = SANE_HERO_LINK_DIST * 1.18;
    const headMaxDistSq = headMaxDist * headMaxDist;
    for (let di = 0; di < this.dogs.length; di++) {
      const dog = this.dogs[di];
      if (!CapytorioSausageDogSystem.isSurfaceSpineState(dog.state)) continue;
      const slot = this.dogSlotById.get(dog.id);
      if (slot === undefined) continue;
      const view = this.slotSpineViews[slot];
      const nodeCount = Math.min(MAX_SPINE_NODES, Math.max(2, view.nodeCount));
      let needsSolve = false;
      const dx0 = view.x[0] - view.x[1];
      const dz0 = view.z[0] - view.z[1];
      if (dx0 * dx0 + dz0 * dz0 > headMaxDistSq) {
        needsSolve = true;
      } else {
        for (let n = 2; n < nodeCount; n++) {
          const restLen = n === nodeCount - 1 ? SANE_CABOOSE_LINK_DIST : SANE_SEGMENT_SPACING;
          const limit = restLen * 1.18;
          const dx = view.x[n - 1] - view.x[n];
          const dz = view.z[n - 1] - view.z[n];
          if (dx * dx + dz * dz > limit * limit) {
            needsSolve = true;
            break;
          }
        }
      }
      if (!needsSolve) continue;

      const isReversing = dog.walkDir === -1;
      solveBidirectionalSpinePass(
        view.x,
        view.z,
        view.yaw,
        nodeCount,
        isReversing,
        SANE_SEGMENT_SPACING,
        SANE_HERO_LINK_DIST,
        SANE_CABOOSE_LINK_DIST,
        SAUSAGE_DOG_MAX_BEND_RAD,
        !isReversing,
        SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE,
        SAUSAGE_DOG_MIN_COMPRESSION_RATIO,
        SAUSAGE_DOG_MAX_STRETCH_RATIO,
        SAUSAGE_DOG_MAX_ANGLE_PULL_M
      );
      this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
      dog.lx = view.x[0];
      dog.lz = view.z[0];
      dog.ly = view.y[0];
      this.slotWorkerDeferredSpine[slot] = 0;
    }
  }

  private applyCompletedWorkerPhysics(ctx: CapytorioDogStepContext): boolean {
    const buf = this.dogPhysicsBridge.takeCompletedBuffer();
    if (!buf) return false;
    const count = Math.max(0, Math.min(MAX_SAUSAGE_DOGS, buf[DOG_PHYS_HDR_COUNT] | 0));
    const didPairSep = (buf[DOG_PHYS_HDR_FLAGS] & DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP) !== 0;

    for (let i = 0; i < count; i++) {
      const recOff = dogPhysicsRecordOffset(i);
      const dogId = buf[recOff + DOG_PHYS_REC_DOG_ID] | 0;
      const slot = this.dogSlotById.get(dogId);
      if (slot === undefined) continue;
      if ((buf[recOff + DOG_PHYS_REC_OUT_MOVED] | 0) === 0) {
        this.slotWorkerSeeded[slot] = 1;
        continue;
      }
      const dog = this.slotDogs[slot];
      if (!dog || dog.id !== dogId || !CapytorioSausageDogSystem.isSurfaceSpineState(dog.state)) {
        continue;
      }

      const view = this.slotSpineViews[slot];
      const recNodes = buf[recOff + DOG_PHYS_REC_NODE_COUNT] | 0;
      const nodeCount = this.getDogNodeCount(dog);
      if (recNodes !== nodeCount || nodeCount < 2 || nodeCount > MAX_SPINE_NODES) {
        this.slotWorkerSeeded[slot] = 0;
        continue;
      }

      const xOff = recOff + DOG_PHYS_REC_X_OFF;
      const yOff = recOff + DOG_PHYS_REC_Y_OFF;
      const zOff = recOff + DOG_PHYS_REC_Z_OFF;
      const yawOff = recOff + DOG_PHYS_REC_YAW_OFF;

      // Apply bounded pair-separation push to head if finite and reasonable
      const wx0 = buf[xOff];
      const wz0 = buf[zOff];
      if (
        didPairSep &&
        Number.isFinite(wx0) &&
        Number.isFinite(wz0) &&
        Math.hypot(wx0 - view.x[0], wz0 - view.z[0]) <= 1.5
      ) {
        view.x[0] = wx0;
        view.z[0] = wz0;
        dog.lx = wx0;
        dog.lz = wz0;
      }

      for (let n = 1; n < nodeCount; n++) {
        const wx = buf[xOff + n];
        const wy = buf[yOff + n];
        const wz = buf[zOff + n];
        const wyaw = buf[yawOff + n];
        if (
          Number.isFinite(wx) &&
          Number.isFinite(wy) &&
          Number.isFinite(wz) &&
          Number.isFinite(wyaw)
        ) {
          view.x[n] = wx;
          view.y[n] = wy;
          view.z[n] = wz;
          view.yaw[n] = wyaw;
        }
      }

      this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
      this.slotWorkerSeeded[slot] = 1;
    }

    this.dogPhysicsBridge.releaseBuffer(buf);
    return didPairSep;
  }

  private dispatchWorkerPhysics(dt: number): void {
    const buf = this.dogPhysicsBridge.acquireWriteBuffer();
    if (!buf) return;
    let packed = 0;
    for (let di = 0; di < this.dogs.length && packed < MAX_SAUSAGE_DOGS; di++) {
      const dog = this.dogs[di];
      if (!CapytorioSausageDogSystem.isSurfaceSpineState(dog.state)) continue;
      const slot = this.dogSlotById.get(dog.id);
      if (slot === undefined) continue;
      const view = this.slotSpineViews[slot];
      const nodeCount = Math.min(MAX_SPINE_NODES, Math.max(2, view.nodeCount));
      const recOff = dogPhysicsRecordOffset(packed);

      buf[recOff + DOG_PHYS_REC_DOG_ID] = dog.id;
      buf[recOff + DOG_PHYS_REC_SLOT] = slot;
      buf[recOff + DOG_PHYS_REC_NODE_COUNT] = nodeCount;
      let flags = 0;
      if (dog.walkDir === -1) flags |= DOG_PHYS_FLAG_REVERSING;
      if (this.slotFarLod[slot] === 1) flags |= DOG_PHYS_FLAG_FAR_LOD;
      if (this.slotWorkerDeferredSpine[slot] === 1) flags |= DOG_PHYS_FLAG_RUN_SPINE;
      buf[recOff + DOG_PHYS_REC_FLAGS] = flags;
      buf[recOff + DOG_PHYS_REC_STEP_DT] = this.slotLastStepDt[slot] > 0 ? this.slotLastStepDt[slot] : dt;
      buf[recOff + DOG_PHYS_REC_MAX_BEND_RAD] = SAUSAGE_DOG_MAX_BEND_RAD;
      buf[recOff + DOG_PHYS_REC_ELASTIC_COMPLIANCE] = SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE;
      buf[recOff + DOG_PHYS_REC_OUT_MOVED] = 0;

      const xOff = recOff + DOG_PHYS_REC_X_OFF;
      const yOff = recOff + DOG_PHYS_REC_Y_OFF;
      const zOff = recOff + DOG_PHYS_REC_Z_OFF;
      const yawOff = recOff + DOG_PHYS_REC_YAW_OFF;
      const supOff = recOff + DOG_PHYS_REC_SUPPORT_Y_OFF;
      for (let n = 0; n < nodeCount; n++) {
        buf[xOff + n] = view.x[n];
        buf[yOff + n] = view.y[n];
        buf[zOff + n] = view.z[n];
        buf[yawOff + n] = view.yaw[n];
        buf[supOff + n] = view.supportY[n];
      }
      packed++;
    }

    if (packed < WORKER_PBD_MIN_ACTIVE_DOGS) {
      this.dogPhysicsBridge.releaseBuffer(buf);
      return;
    }

    buf[DOG_PHYS_HDR_COUNT] = packed;
    buf[DOG_PHYS_HDR_DT] = dt;
    buf[DOG_PHYS_HDR_FLAGS] = DOG_PHYS_HDR_FLAG_RUN_PAIR_SEP;
    this.dogPhysicsBridge.dispatchBuffer(buf);
  }

  public resolveCircleAgainstKennels(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean {
    if (this.kennels.length === 0) {
      out.x = lx;
      out.z = lz;
      out.hit = false;
      out.nx = 0;
      out.nz = 0;
      return false;
    }
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    const baseDiag = Math.hypot(SAUSAGE_DOG_KENNEL_HALF_W, SAUSAGE_DOG_KENNEL_HALF_D);
    this.ensureKennelSpatialGrid();
    const qPad = radius + 0.5;
    const hitCount = this.kennelSpatialGrid.queryRectInto(
      cx - qPad,
      cz - qPad,
      cx + qPad,
      cz + qPad,
      this.queryKennelIdsScratch
    );
    for (let qi = 0; qi < hitCount; qi++) {
      const k = this.kennels[this.queryKennelIdsScratch[qi]];
      if (!k) continue;
      const klx = kennelCenterLocal(k.gx);
      const klz = kennelCenterLocal(k.gz);
      const kScale = computeKennelVisualScale(getKennelStoredItemTotal(k.storage));
      const halfW = SAUSAGE_DOG_KENNEL_HALF_W * kScale;
      const halfD = SAUSAGE_DOG_KENNEL_HALF_D * kScale;
      const kennelReach = radius + baseDiag * kScale;
      const kdx = cx - klx;
      const kdz = cz - klz;
      if (kdx >= kennelReach || kdx <= -kennelReach || kdz >= kennelReach || kdz <= -kennelReach) {
        continue;
      }
      if (
        resolveCircleObbPush(
          cx,
          cz,
          radius,
          klx,
          klz,
          0,
          halfW,
          halfD,
          SAUSAGE_DOG_KENNEL_CORNER_R * kScale,
          _solidColScratch
        )
      ) {
        cx = _solidColScratch.x;
        cz = _solidColScratch.z;
        lastNx = _solidColScratch.nx;
        lastNz = _solidColScratch.nz;
        hitAny = true;
      }
    }
    out.x = cx;
    out.z = cz;
    out.hit = hitAny;
    out.nx = lastNx;
    out.nz = lastNz;
    return hitAny;
  }

  public resolveCircleAgainstDogs(
    lx: number,
    lz: number,
    radius: number,
    minY: number,
    maxY: number,
    out: CirclePushScratch,
    allowDogYield: boolean = true
  ): boolean {
    if (this.dogs.length === 0 || maxY < 0 || minY > SAUSAGE_DOG_HEIGHT_M) {
      out.x = lx;
      out.z = lz;
      out.hit = false;
      out.nx = 0;
      out.nz = 0;
      return false;
    }
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    this.ensureDogSpatialGrid();
    const qPad = radius + 0.5;
    const hitCount = this.dogSpatialGrid.queryRectInto(
      cx - qPad,
      cz - qPad,
      cx + qPad,
      cz + qPad,
      this.queryDogIdsScratch
    );
    for (let qi = 0; qi < hitCount; qi++) {
      const dog = this.dogs[this.queryDogIdsScratch[qi]];
      if (
        !dog ||
        dog.state === 'sleeping' ||
        dog.state === 'underground' ||
        dog.state === 'splitter' ||
        dog.state === 'entering_kennel'
      ) {
        continue;
      }
      const slot = this.dogSlotById.get(dog.id);
      if (slot === undefined) continue;
      const view = this.slotSpineViews[slot];
      const nodeCount = Math.min(MAX_SPINE_NODES, Math.max(2, view.nodeCount));
      for (let n = 0; n < nodeCount; n++) {
        if (view.y[n] <= -0.35) continue;
        const rNode = n === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
        if (
          resolveCircleCirclePush(cx, cz, radius, view.x[n], view.z[n], rNode, _solidColScratch)
        ) {
          const pushDx = _solidColScratch.x - cx;
          const pushDz = _solidColScratch.z - cz;
          if (allowDogYield) {
            cx += pushDx * 0.65;
            cz += pushDz * 0.65;
            view.x[n] -= pushDx * 0.35;
            view.z[n] -= pushDz * 0.35;
            this.dogSpatialGridDirty = true;
            if (n === 0) {
              dog.lx = view.x[0];
              dog.lz = view.z[0];
            }
          } else {
            cx = _solidColScratch.x;
            cz = _solidColScratch.z;
          }
          lastNx = _solidColScratch.nx;
          lastNz = _solidColScratch.nz;
          hitAny = true;
        }
      }
    }
    out.x = cx;
    out.z = cz;
    out.hit = hitAny;
    out.nx = lastNx;
    out.nz = lastNz;
    return hitAny;
  }

  private applySolidMachinePushOut(
    curX: number,
    curZ: number,
    pushX: number,
    pushZ: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs' | 'isTileHardWallForDogs'>,
    arrX: Float32Array,
    arrZ: Float32Array,
    idx: number,
    hasPrev: boolean
  ): boolean {
    if (!Number.isFinite(pushX) || !Number.isFinite(pushZ)) return false;
    const hardWall = ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs;
    const pad = 0.42;
    const clampPad = pad + 1e-3;
    const curGx = Math.round(curX / DOG_TILE_SIZE);
    const curGz = Math.round(curZ / DOG_TILE_SIZE);
    let nx = pushX;
    let nz = pushZ;
    let gx = Math.round(nx / DOG_TILE_SIZE);
    let gz = Math.round(nz / DOG_TILE_SIZE);

    // If a corner push-out nudged slightly across a shoreline water boundary while the
    // starting tile is dry, clamp back inside the dry tile along the water-crossing axis
    // instead of dropping the solid-machine push-out altogether.
    if (
      ctx.isTileWater(gx, gz) &&
      !ctx.isTileWater(curGx, curGz) &&
      !hardWall(curGx, curGz)
    ) {
      if (gx !== curGx && ctx.isTileWater(gx, curGz)) {
        nx =
          gx < curGx
            ? Math.max(nx, (curGx - 0.5) * DOG_TILE_SIZE + clampPad)
            : Math.min(nx, (curGx + 0.5) * DOG_TILE_SIZE - clampPad);
      }
      if (gz !== curGz && ctx.isTileWater(curGx, gz)) {
        nz =
          gz < curGz
            ? Math.max(nz, (curGz - 0.5) * DOG_TILE_SIZE + clampPad)
            : Math.min(nz, (curGz + 0.5) * DOG_TILE_SIZE - clampPad);
      }
      gx = Math.round(nx / DOG_TILE_SIZE);
      gz = Math.round(nz / DOG_TILE_SIZE);
    }

    if (hardWall(gx, gz) || ctx.isTileWater(gx, gz)) {
      return false;
    }

    // Clamp away from any orthogonal water neighbor of (gx, gz) so shoreline-pinched nodes
    // stay BOTH outside the solid machine AABB AND outside the 0.42 m water pad instead of
    // silently dropping the wall push-out when curX/curZ was already near water.
    const dx = nx - curX;
    const dz = nz - curZ;
    if (ctx.isTileWater(gx - 1, gz)) {
      const minX = (gx - 0.5) * DOG_TILE_SIZE + clampPad;
      if (nx < minX) nx = minX;
    }
    if (ctx.isTileWater(gx + 1, gz)) {
      const maxX = (gx + 0.5) * DOG_TILE_SIZE - clampPad;
      if (nx > maxX) nx = maxX;
    }
    if (ctx.isTileWater(gx, gz - 1)) {
      const minZ = (gz - 0.5) * DOG_TILE_SIZE + clampPad;
      if (nz < minZ) nz = minZ;
    }
    if (ctx.isTileWater(gx, gz + 1)) {
      const maxZ = (gz + 0.5) * DOG_TILE_SIZE - clampPad;
      if (nz > maxZ) nz = maxZ;
    }

    // Clamp away from diagonal corner water tiles along the axis perpendicular to the primary
    // solid-machine push direction so we never undo the wall push-out.
    const gxMin = Math.round((nx - pad) / DOG_TILE_SIZE);
    const gxMax = Math.round((nx + pad) / DOG_TILE_SIZE);
    const gzMin = Math.round((nz - pad) / DOG_TILE_SIZE);
    const gzMax = Math.round((nz + pad) / DOG_TILE_SIZE);
    const pushPrimarilyX = Math.abs(dx) >= Math.abs(dz);
    if (gxMin !== gx && gzMin !== gz && ctx.isTileWater(gxMin, gzMin)) {
      if (pushPrimarilyX) {
        const minZ = (gz - 0.5) * DOG_TILE_SIZE + clampPad;
        if (nz < minZ) nz = minZ;
      } else {
        const minX = (gx - 0.5) * DOG_TILE_SIZE + clampPad;
        if (nx < minX) nx = minX;
      }
    }
    if (gxMax !== gx && gzMin !== gz && ctx.isTileWater(gxMax, gzMin)) {
      if (pushPrimarilyX) {
        const minZ = (gz - 0.5) * DOG_TILE_SIZE + clampPad;
        if (nz < minZ) nz = minZ;
      } else {
        const maxX = (gx + 0.5) * DOG_TILE_SIZE - clampPad;
        if (nx > maxX) nx = maxX;
      }
    }
    if (gxMin !== gx && gzMax !== gz && ctx.isTileWater(gxMin, gzMax)) {
      if (pushPrimarilyX) {
        const maxZ = (gz + 0.5) * DOG_TILE_SIZE - clampPad;
        if (nz > maxZ) nz = maxZ;
      } else {
        const minX = (gx - 0.5) * DOG_TILE_SIZE + clampPad;
        if (nx < minX) nx = minX;
      }
    }
    if (gxMax !== gx && gzMax !== gz && ctx.isTileWater(gxMax, gzMax)) {
      if (pushPrimarilyX) {
        const maxZ = (gz + 0.5) * DOG_TILE_SIZE - clampPad;
        if (nz > maxZ) nz = maxZ;
      } else {
        const maxX = (gx + 0.5) * DOG_TILE_SIZE - clampPad;
        if (nx > maxX) nx = maxX;
      }
    }

    gx = Math.round(nx / DOG_TILE_SIZE);
    gz = Math.round(nz / DOG_TILE_SIZE);
    if (hardWall(gx, gz) || ctx.isTileWater(gx, gz)) {
      return false;
    }

    if (
      gx !== curGx &&
      gz !== curGz &&
      (hardWall(gx, curGz) ||
        ctx.isTileWater(gx, curGz) ||
        hardWall(curGx, gz) ||
        ctx.isTileWater(curGx, gz))
    ) {
      return false;
    }
    if (this.isSegmentBlockedForDog(curX, curZ, nx, nz, ctx.isTileWater, hardWall)) {
      return false;
    }
    if (
      hasPrev &&
      this.isSegmentBlockedForDog(
        arrX[idx - 1],
        arrZ[idx - 1],
        nx,
        nz,
        ctx.isTileWater,
        hardWall
      ) &&
      !this.isSegmentBlockedForDog(
        arrX[idx - 1],
        arrZ[idx - 1],
        curX,
        curZ,
        ctx.isTileWater,
        hardWall
      )
    ) {
      return false;
    }
    arrX[idx] = nx;
    arrZ[idx] = nz;
    return true;
  }

  private tryApplySolidPush(
    curX: number,
    curZ: number,
    dx: number,
    dz: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs' | 'isTileHardWallForDogs'>,
    arrX: Float32Array,
    arrZ: Float32Array,
    idx: number,
    enforceSolidTilePad: boolean = true
  ): void {
    if (!enforceSolidTilePad) {
      this.applySolidMachinePushOut(
        curX,
        curZ,
        curX + dx,
        curZ + dz,
        ctx,
        arrX,
        arrZ,
        idx,
        idx > 0
      );
      return;
    }
    const hardWall = ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs;
    const nx = curX + dx;
    const nz = curZ + dz;
    const curGx = Math.round(curX / DOG_TILE_SIZE);
    const curGz = Math.round(curZ / DOG_TILE_SIZE);
    const gx = Math.round(nx / DOG_TILE_SIZE);
    const gz = Math.round(nz / DOG_TILE_SIZE);
    if (hardWall(gx, gz) || ctx.isTileWater(gx, gz)) return;
    const pad = 0.42;
    const gxMin = Math.round((nx - pad) / DOG_TILE_SIZE);
    const gxMax = Math.round((nx + pad) / DOG_TILE_SIZE);
    const gzMin = Math.round((nz - pad) / DOG_TILE_SIZE);
    const gzMax = Math.round((nz + pad) / DOG_TILE_SIZE);
    if (
      ctx.isTileWater(gxMin, gzMin) ||
      ctx.isTileWater(gxMax, gzMin) ||
      ctx.isTileWater(gxMin, gzMax) ||
      ctx.isTileWater(gxMax, gzMax) ||
      hardWall(gxMin, gzMin) ||
      hardWall(gxMax, gzMin) ||
      hardWall(gxMin, gzMax) ||
      hardWall(gxMax, gzMax)
    ) {
      return;
    }
    if (
      gx !== curGx &&
      gz !== curGz &&
      ((hardWall(gx, curGz) || ctx.isTileWater(gx, curGz)) ||
        (hardWall(curGx, gz) || ctx.isTileWater(curGx, gz)))
    ) {
      return;
    }
    if (this.isSegmentBlockedForDog(curX, curZ, nx, nz, ctx.isTileWater, hardWall)) {
      return;
    }
    if (
      idx > 0 &&
      this.isSegmentBlockedForDog(
        arrX[idx - 1],
        arrZ[idx - 1],
        nx,
        nz,
        ctx.isTileWater,
        hardWall
      )
    ) {
      return;
    }
    arrX[idx] = nx;
    arrZ[idx] = nz;
  }

  private resolveSolidBodyCollisions(
    ctx: CapytorioDogStepContext,
    skipDogPairSep: boolean = false
  ): void {
    const dogCount = this.dogs.length;
    if (dogCount === 0) return;
    if (_dogPairBoundsDirty.length < dogCount) {
      const cap = Math.max(dogCount, _dogPairBoundsDirty.length * 2);
      _dogPairBounds = new Float64Array(cap * 4);
      _dogPairBoundsDirty = new Uint8Array(cap);
      _dogActiveInColPass = new Uint8Array(cap);
      _dogMovedNextPass = new Uint8Array(cap);
    }
    // Any node pair closer than rA + rB has |dx| and |dz| below this pad, so a bounds gap >= pad is an exact reject.
    const pairPad = 2 * Math.max(SAUSAGE_DOG_HEAD_RADIUS_M, SAUSAGE_DOG_BODY_RADIUS_M);
    const checkHero = !ctx.heroInVehicle && Number.isFinite(ctx.heroLx) && Number.isFinite(ctx.heroLz);
    const safeHeroLx = checkHero ? ctx.heroLx : 0;
    const safeHeroLz = checkHero ? ctx.heroLz : 0;
    const heroMinY = Number.isFinite(ctx.heroLy) ? (ctx.heroLy as number) : 0;
    const heroMaxY = heroMinY + 1.55;
    const heroRad =
      Number.isFinite(ctx.heroRadius) && (ctx.heroRadius as number) > 0
        ? (ctx.heroRadius as number)
        : HERO_COLLISION_RADIUS;
    const heroDogReach = heroRad + SAUSAGE_DOG_HEAD_RADIUS_M;
    const kennelDogReach =
      SAUSAGE_DOG_HEAD_RADIUS_M + Math.hypot(SAUSAGE_DOG_KENNEL_HALF_W, SAUSAGE_DOG_KENNEL_HALF_D);

    _dogPairBoundsDirty.fill(1, 0, dogCount);
    _dogActiveInColPass.fill(1, 0, dogCount);

    for (let pass = 0; pass < 3; pass++) {
      _dogMovedNextPass.fill(0, 0, dogCount);
      let anyMovedThisPass = false;

      // 1. Dog-vs-Dog spine node separation (skipped when already resolved off-thread in the physics worker)
      for (let ia = 0; !skipDogPairSep && ia < dogCount; ia++) {
        const dogA = this.dogs[ia];
        if (
          dogA.state === 'sleeping' ||
          dogA.state === 'underground' ||
          dogA.state === 'splitter' ||
          dogA.state === 'entering_kennel'
        ) {
          continue;
        }
        const slotA = this.dogSlotById.get(dogA.id);
        if (slotA === undefined) continue;
        // Distance LOD: far dogs skip dog-vs-dog separation entirely (both as A and as B).
        if (this.slotFarLod[slotA] === 1) continue;
        const viewA = this.slotSpineViews[slotA];
        const countA = Math.min(MAX_SPINE_NODES, Math.max(2, viewA.nodeCount));
        const activeA = pass === 0 || _dogActiveInColPass[ia] !== 0;

        for (let ib = ia + 1; ib < dogCount; ib++) {
          if (!activeA && _dogActiveInColPass[ib] === 0) continue;
          const dogB = this.dogs[ib];
          if (
            dogB.state === 'sleeping' ||
            dogB.state === 'underground' ||
            dogB.state === 'splitter' ||
            dogB.state === 'entering_kennel'
          ) {
            continue;
          }
          const slotB = this.dogSlotById.get(dogB.id);
          if (slotB === undefined) continue;
          if (this.slotFarLod[slotB] === 1) continue;
          const viewB = this.slotSpineViews[slotB];
          const countB = Math.min(MAX_SPINE_NODES, Math.max(2, viewB.nodeCount));

          if (_dogPairBoundsDirty[ia] === 1) {
            refreshDogPairBounds(ia, viewA.x, viewA.z, countA);
          }
          if (_dogPairBoundsDirty[ib] === 1) {
            refreshDogPairBounds(ib, viewB.x, viewB.z, countB);
          }
          const ao = ia * 4;
          const bo = ib * 4;
          if (
            _dogPairBounds[bo] - _dogPairBounds[ao + 1] >= pairPad ||
            _dogPairBounds[ao] - _dogPairBounds[bo + 1] >= pairPad ||
            _dogPairBounds[bo + 2] - _dogPairBounds[ao + 3] >= pairPad ||
            _dogPairBounds[ao + 2] - _dogPairBounds[bo + 3] >= pairPad
          ) {
            continue;
          }

          for (let na = 0; na < countA; na++) {
            const rA = na === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
            const aMinY = Math.max(0, viewA.y[na]);
            const aMaxY = aMinY + SAUSAGE_DOG_CLIMB_CLEARANCE_H;
            for (let nb = 0; nb < countB; nb++) {
              const bMinY = Math.max(0, viewB.y[nb]);
              const bMaxY = bMinY + SAUSAGE_DOG_CLIMB_CLEARANCE_H;
              if (aMinY >= bMaxY || bMinY >= aMaxY) continue;
              const rB = nb === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
              const minD = rA + rB;
              const dx = viewA.x[na] - viewB.x[nb];
              const dz = viewA.z[na] - viewB.z[nb];
              const distSq = dx * dx + dz * dz;
              if (distSq >= minD * minD) continue;
              let nx = 1;
              let nz = 0;
              let dist = 0;
              if (distSq > 1e-8) {
                dist = Math.sqrt(distSq);
                nx = dx / dist;
                nz = dz / dist;
              }
              const halfPush = (minD - dist) * 0.52;
              _dogPairBoundsDirty[ia] = 1;
              _dogPairBoundsDirty[ib] = 1;
              _dogActiveInColPass[ia] = 1;
              _dogActiveInColPass[ib] = 1;
              _dogMovedNextPass[ia] = 1;
              _dogMovedNextPass[ib] = 1;
              anyMovedThisPass = true;
              this.tryApplySolidPush(
                viewA.x[na],
                viewA.z[na],
                nx * halfPush,
                nz * halfPush,
                ctx,
                viewA.x,
                viewA.z,
                na
              );
              this.tryApplySolidPush(
                viewB.x[nb],
                viewB.z[nb],
                -nx * halfPush,
                -nz * halfPush,
                ctx,
                viewB.x,
                viewB.z,
                nb
              );
            }
          }
        }
      }

      // 2. Dog self-collision + Kennel OBB + Standing Trees + Felled Logs + UFO
      for (let di = 0; di < dogCount; di++) {
        if (pass > 0 && _dogActiveInColPass[di] === 0) continue;
        const dog = this.dogs[di];
        if (
          dog.state === 'sleeping' ||
          dog.state === 'underground' ||
          dog.state === 'splitter' ||
          dog.state === 'entering_kennel'
        ) {
          continue;
        }
        const slot = this.dogSlotById.get(dog.id);
        if (slot === undefined) continue;
        // Distance LOD: a far dog that skipped its step this frame has not moved, so skip its resolves.
        if (this.slotLodSkipped[slot] === 1) continue;
        const view = this.slotSpineViews[slot];
        const nodeCount = Math.min(MAX_SPINE_NODES, Math.max(2, view.nodeCount));
        let dogMoved = false;

        // 2a. Non-adjacent spine node self-collision (j >= i + 2; never crosses walls or water,
        // and yields softly when coiled inside tight walled/water corridors so 1-tile dead-end pockets hold).
        // Precompute near-wall/water flags once per node (O(N) instead of O(N^2)).
        const hardWallCol = ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs;
        let anyOpenNode = false;
        for (let n = 0; n < nodeCount; n++) {
          const nGx = Math.round(view.x[n] / DOG_TILE_SIZE);
          const nGz = Math.round(view.z[n] / DOG_TILE_SIZE);
          const nearBlocked =
            hardWallCol(nGx + 1, nGz) ||
            hardWallCol(nGx - 1, nGz) ||
            hardWallCol(nGx, nGz + 1) ||
            hardWallCol(nGx, nGz - 1) ||
            ctx.isTileWater(nGx + 1, nGz) ||
            ctx.isTileWater(nGx - 1, nGz) ||
            ctx.isTileWater(nGx, nGz + 1) ||
            ctx.isTileWater(nGx, nGz - 1);
          _nodeNearWallScratch[n] = nearBlocked ? 1 : 0;
          if (!nearBlocked) anyOpenNode = true;
        }

        if (anyOpenNode) {
          for (let i = 0; i < nodeCount; i++) {
            if (_nodeNearWallScratch[i] !== 0) continue;
            const rI = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
            for (let j = i + 2; j < nodeCount; j++) {
              if (_nodeNearWallScratch[j] !== 0) continue;
              const rJ = j === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
              const minD = rI + rJ;
              const dx = view.x[i] - view.x[j];
              const dz = view.z[i] - view.z[j];
              const distSq = dx * dx + dz * dz;
              if (distSq >= minD * minD) continue;
              let nx = 1;
              let nz = 0;
              let dist = 0;
              if (distSq > 1e-8) {
                dist = Math.sqrt(distSq);
                nx = dx / dist;
                nz = dz / dist;
              }
              const halfPush = (minD - dist) * 0.52;
              dogMoved = true;
              this.tryApplySolidPush(
                view.x[i],
                view.z[i],
                nx * halfPush,
                nz * halfPush,
                ctx,
                view.x,
                view.z,
                i
              );
              this.tryApplySolidPush(
                view.x[j],
                view.z[j],
                -nx * halfPush,
                -nz * halfPush,
                ctx,
                view.x,
                view.z,
                j
              );
            }
          }
        }

        // Refresh dog XZ AABB for exact Hero & Kennel broadphase skips
        if (dogMoved || _dogPairBoundsDirty[di] === 1) {
          refreshDogPairBounds(di, view.x, view.z, nodeCount);
        }
        const bo = di * 4;
        const dMinX = _dogPairBounds[bo];
        const dMaxX = _dogPairBounds[bo + 1];
        const dMinZ = _dogPairBounds[bo + 2];
        const dMaxZ = _dogPairBounds[bo + 3];
        const dogNearHero =
          checkHero &&
          safeHeroLx >= dMinX - heroDogReach &&
          safeHeroLx <= dMaxX + heroDogReach &&
          safeHeroLz >= dMinZ - heroDogReach &&
          safeHeroLz <= dMaxZ + heroDogReach;
        let dogNearAnyKennel = false;
        if (this.kennels.length > 0) {
          this.ensureKennelSpatialGrid();
          dogNearAnyKennel =
            this.kennelSpatialGrid.queryRectInto(
              dMinX - kennelDogReach,
              dMinZ - kennelDogReach,
              dMaxX + kennelDogReach,
              dMaxZ + kennelDogReach,
              this.queryKennelIdsScratch
            ) > 0;
        }

        // 2b. Hero 3D cylinder + Kennel OBB + Standing Trees + Felled Logs + UFO + Solid Machines per spine node
        for (let n = 0; n < nodeCount; n++) {
          const rN = n === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
          if (dogNearHero) {
            const dogMinY = Math.max(0, view.y[n]);
            const dogMaxY = dogMinY + SAUSAGE_DOG_HEIGHT_M;
            if (
              rangesOverlap3D(dogMinY, dogMaxY, heroMinY, heroMaxY) &&
              resolveCircleCirclePush(
                view.x[n],
                view.z[n],
                rN,
                safeHeroLx,
                safeHeroLz,
                heroRad,
                _solidColScratch
              )
            ) {
              dogMoved = true;
              this.tryApplySolidPush(
                view.x[n],
                view.z[n],
                _solidColScratch.x - view.x[n],
                _solidColScratch.z - view.z[n],
                ctx,
                view.x,
                view.z,
                n
              );
            }
          }
          if (dogNearAnyKennel) {
            if (this.resolveCircleAgainstKennels(view.x[n], view.z[n], rN, _solidColScratch)) {
              view.x[n] = _solidColScratch.x;
              view.z[n] = _solidColScratch.z;
              dogMoved = true;
            }
          }
          if (
            ctx.resolveStandingTreePush &&
            ctx.resolveStandingTreePush(
              view.x[n],
              view.z[n],
              SAUSAGE_DOG_TREE_SQUEEZE_RADIUS_M,
              _solidColScratch,
              true,
              Math.sin(dog.yaw),
              Math.cos(dog.yaw)
            )
          ) {
            dogMoved = true;
            this.tryApplySolidPush(
              view.x[n],
              view.z[n],
              _solidColScratch.x - view.x[n],
              _solidColScratch.z - view.z[n],
              ctx,
              view.x,
              view.z,
              n
            );
          }
          if (
            ctx.resolveFallenTreePush &&
            ctx.resolveFallenTreePush(
              view.x[n],
              view.z[n],
              rN,
              0,
              SAUSAGE_DOG_HEIGHT_M,
              _solidColScratch
            )
          ) {
            dogMoved = true;
            this.tryApplySolidPush(
              view.x[n],
              view.z[n],
              _solidColScratch.x - view.x[n],
              _solidColScratch.z - view.z[n],
              ctx,
              view.x,
              view.z,
              n
            );
          }
          if (
            ctx.resolveUfoPush &&
            ctx.resolveUfoPush(view.x[n], view.z[n], rN, _solidColScratch)
          ) {
            dogMoved = true;
            this.tryApplySolidPush(
              view.x[n],
              view.z[n],
              _solidColScratch.x - view.x[n],
              _solidColScratch.z - view.z[n],
              ctx,
              view.x,
              view.z,
              n
            );
          }
          if (
            ctx.resolveSolidMachinePush &&
            ctx.resolveSolidMachinePush(
              view.x[n],
              view.z[n],
              rN,
              _solidColScratch,
              SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M
            )
          ) {
            dogMoved = true;
            this.tryApplySolidPush(
              view.x[n],
              view.z[n],
              _solidColScratch.x - view.x[n],
              _solidColScratch.z - view.z[n],
              ctx,
              view.x,
              view.z,
              n,
              false
            );
          }
        }

        if (dogMoved) {
          _dogPairBoundsDirty[di] = 1;
          _dogMovedNextPass[di] = 1;
          anyMovedThisPass = true;
        }
        dog.lx = view.x[0];
        dog.lz = view.z[0];
        dog.ly = view.y[0];
      }

      if (!anyMovedThisPass) break;
      for (let i = 0; i < dogCount; i++) {
        _dogActiveInColPass[i] = _dogMovedNextPass[i];
      }
    }
  }

  private stepUndergroundDog(
    dog: CapytorioSausageDogState,
    slot: number,
    dt: number,
    ctx: CapytorioDogStepContext,
    paused: boolean
  ): void {
    const transit = dog.undergroundTransit;
    if (
      !transit ||
      !Number.isFinite(transit.entryGx) ||
      !Number.isFinite(transit.entryGz) ||
      !Number.isFinite(transit.exitGx) ||
      !Number.isFinite(transit.exitGz) ||
      !Number.isFinite(transit.progressMeters) ||
      !Number.isFinite(transit.totalSpanMeters) ||
      transit.totalSpanMeters <= 0 ||
      !ctx.isTunnelMachineAlive(transit.entryMachineId) ||
      !ctx.isTunnelMachineAlive(transit.exitMachineId)
    ) {
      this.ejectDogFromUnderground(dog, slot, ctx, paused);
      return;
    }

    const view = this.slotSpineViews[slot];
    const nodeCount = this.getDogNodeCount(dog);
    view.nodeCount = nodeCount;

    const speed = Math.max(1.0, clampFinite(transit.speedMetersPerSec, 4.125));
    transit.progressMeters += speed * dt;

    const dirIdx = (Math.floor(clampFinite(transit.dir, 0)) & 3) as CapytorioDirection;
    const dx = DOG_DIR_DX[dirIdx];
    const dz = DOG_DIR_DZ[dirIdx];
    const entryLx = transit.entryGx * DOG_TILE_SIZE;
    const entryLz = transit.entryGz * DOG_TILE_SIZE;
    const exitLx = transit.exitGx * DOG_TILE_SIZE;
    const exitLz = transit.exitGz * DOG_TILE_SIZE;
    const totalSpan = Math.max(0.01, transit.totalSpanMeters);
    const tunnelYaw = Math.atan2(dx, dz);

    const tailOffset = getCumulativeLinkOffset(nodeCount - 1, nodeCount);
    const maxRawPast = Math.max(0, transit.progressMeters - totalSpan);
    const maxClearPast = this.computeMaxClearRayMeters(
      transit.exitGx,
      transit.exitGz,
      dx,
      dz,
      maxRawPast,
      ctx
    );
    const maxClearPre = this.computeMaxClearRayMeters(
      transit.entryGx,
      transit.entryGz,
      -dx,
      -dz,
      tailOffset,
      ctx
    );

    // Precompute orthogonal deflection along the clear near-side of any obstacle ahead of exit
    const halfSafe = DOG_TILE_SIZE * 0.44;
    const maxOverflow = Math.max(0, maxRawPast - maxClearPast);
    let deflectDx = 0;
    let deflectDz = 0;
    let deflectMax = 0;
    let deflectYaw = tunnelYaw;
    if (maxOverflow > 0) {
      const clearSteps = Math.floor(maxClearPast / DOG_TILE_SIZE);
      const anchorGx = transit.exitGx + dx * clearSteps;
      const anchorGz = transit.exitGz + dz * clearSteps;
      const leftMax = this.computeMaxClearRayMeters(anchorGx, anchorGz, -dz, dx, maxOverflow, ctx);
      if (leftMax > halfSafe) {
        deflectDx = -dz;
        deflectDz = dx;
        deflectMax = leftMax;
        deflectYaw = Math.atan2(deflectDx, deflectDz);
      } else {
        const rightMax = this.computeMaxClearRayMeters(anchorGx, anchorGz, dz, -dx, maxOverflow, ctx);
        if (rightMax > halfSafe) {
          deflectDx = dz;
          deflectDz = -dx;
          deflectMax = rightMax;
          deflectYaw = Math.atan2(deflectDx, deflectDz);
        }
      }
    }

    const sX = view.x;
    const sY = view.y;
    const sZ = view.z;
    const sYaw = view.yaw;

    for (let i = 0; i < nodeCount; i++) {
      const offsetBehind = getCumulativeLinkOffset(i, nodeCount);
      const d = transit.progressMeters - offsetBehind;
      if (d < 0) {
        const clampedBehind = Math.min(-d, maxClearPre);
        sX[i] = entryLx - dx * clampedBehind;
        sZ[i] = entryLz - dz * clampedBehind;
        sY[i] = 0;
        sYaw[i] = tunnelYaw;
      } else if (d <= totalSpan) {
        const t = d / totalSpan;
        sX[i] = entryLx + (exitLx - entryLx) * t;
        sZ[i] = entryLz + (exitLz - entryLz) * t;
        sY[i] = -0.9;
        sYaw[i] = tunnelYaw;
      } else {
        const rawPast = d - totalSpan;
        if (rawPast <= maxClearPast) {
          sX[i] = exitLx + dx * rawPast;
          sZ[i] = exitLz + dz * rawPast;
          sYaw[i] = tunnelYaw;
        } else {
          const overflow = rawPast - maxClearPast;
          const sideDist = Math.min(overflow, deflectMax);
          sX[i] = exitLx + dx * maxClearPast + deflectDx * sideDist;
          sZ[i] = exitLz + dz * maxClearPast + deflectDz * sideDist;
          sYaw[i] = deflectMax > 0 ? deflectYaw : tunnelYaw;
        }
        sY[i] = 0;
      }
    }

    this.enforceSurfaceOnlySolidAndWaterPushOut(dog, slot, nodeCount, ctx);
    dog.yaw = sYaw[0];
    dog.gaitPhase = advanceDisplacementCoupledGaitPhase(
      dog.gaitPhase,
      speed * dt,
      dt,
      _GAIT_OPTS_WALK
    );

    if (transit.progressMeters >= totalSpan + tailOffset + 0.35) {
      dog.undergroundTransit = null;
      dog.ly = 0;
      for (let i = 0; i < nodeCount; i++) {
        sY[i] = 0;
      }
      dog.state = paused ? 'retreating' : 'raiding';
      this.slotTunnelCooldown[slot] = 0.7;
      this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
    }
  }

  private ejectDogFromUnderground(
    dog: CapytorioSausageDogState,
    slot: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs' | 'onDogYip'>,
    paused: boolean
  ): void {
    const transit = dog.undergroundTransit;
    const refGx = Math.round(
      clampWorldCoord(
        dog.lx,
        transit && Number.isFinite(transit.entryGx) ? transit.entryGx * DOG_TILE_SIZE : 0
      ) / DOG_TILE_SIZE
    );
    const refGz = Math.round(
      clampWorldCoord(
        dog.lz,
        transit && Number.isFinite(transit.entryGz) ? transit.entryGz * DOG_TILE_SIZE : 0
      ) / DOG_TILE_SIZE
    );

    let safeLx = clampWorldCoord(refGx * DOG_TILE_SIZE, 0);
    let safeLz = clampWorldCoord(refGz * DOG_TILE_SIZE, 0);
    if (this.findNearestValidDryTile(refGx, refGz, ctx.isTileWater, ctx.isTileSolidForDogs)) {
      safeLx = _pushOutScratch.x;
      safeLz = _pushOutScratch.z;
    } else if (
      transit &&
      Number.isFinite(transit.exitGx) &&
      Number.isFinite(transit.exitGz) &&
      this.findNearestValidDryTile(
        Math.round(transit.exitGx),
        Math.round(transit.exitGz),
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      )
    ) {
      safeLx = _pushOutScratch.x;
      safeLz = _pushOutScratch.z;
    } else if (
      transit &&
      Number.isFinite(transit.entryGx) &&
      Number.isFinite(transit.entryGz) &&
      this.findNearestValidDryTile(
        Math.round(transit.entryGx),
        Math.round(transit.entryGz),
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      )
    ) {
      safeLx = _pushOutScratch.x;
      safeLz = _pushOutScratch.z;
    }

    dog.lx = safeLx;
    dog.ly = 0;
    dog.lz = safeLz;
    dog.yaw = normalizeSignedAngle(clampFinite(dog.yaw, 0));
    dog.undergroundTransit = null;
    dog.splitterExitTimerSec = 0;
    dog.state = paused ? 'retreating' : 'raiding';
    this.slotTunnelCooldown[slot] = 0.7;

    const nodeCount = this.getDogNodeCount(dog);
    this.initializeCoiledDrySpine(slot, dog.lx, dog.lz, dog.yaw, nodeCount, ctx);
    this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
    ctx.onDogYip?.(dog.lx, dog.lz);
  }

  private stepSplitterDog(
    dog: CapytorioSausageDogState,
    slot: number,
    dt: number,
    ctx: CapytorioDogStepContext,
    paused: boolean
  ): void {
    dog.lx = clampWorldCoord(dog.lx, 0);
    dog.lz = clampWorldCoord(dog.lz, 0);

    // Immediately abort splitter squeeze if the chosen immediate output tile became solid or water mid-squeeze
    const outTileGx = this.slotSplitterOutTileGx[slot];
    const outTileGz = this.slotSplitterOutTileGz[slot];
    if (ctx.isTileSolidForDogs(outTileGx, outTileGz) || ctx.isTileWater(outTileGx, outTileGz)) {
      const nodeCount = this.getDogNodeCount(dog);
      this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
      this.enforceSurfaceSolidMachinePushOut(dog, slot, nodeCount, ctx);
      dog.state = paused ? 'retreating' : 'raiding';
      dog.splitterExitTimerSec = 0;
      this.slotSplitterCooldown[slot] = 0.7;
      return;
    }

    const remaining = Math.max(0, (dog.splitterExitTimerSec ?? SAUSAGE_DOG_SPLITTER_DURATION_SEC) - dt);
    dog.splitterExitTimerSec = remaining;

    const targetLx = clampWorldCoord(this.slotSplitterOutLx[slot], dog.lx);
    const targetLz = clampWorldCoord(this.slotSplitterOutLz[slot], dog.lz);
    const targetYaw = normalizeSignedAngle(clampFinite(this.slotSplitterOutYaw[slot], dog.yaw));

    const alpha = remaining <= 1e-4 ? 1 : Math.min(1, dt / (remaining + dt));
    const prevLx = dog.lx;
    const prevLz = dog.lz;
    const nextLx = dog.lx + (targetLx - dog.lx) * alpha;
    const nextLz = dog.lz + (targetLz - dog.lz) * alpha;
    let blockedMidSplitter = false;
    if (
      !this.isSegmentBlockedForDog(
        prevLx,
        prevLz,
        nextLx,
        nextLz,
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      )
    ) {
      dog.lx = nextLx;
      dog.lz = nextLz;
    } else if (
      Math.abs(targetLz - prevLz) >= DOG_TILE_SIZE * 0.35 &&
      !this.isSegmentBlockedForDog(
        prevLx,
        prevLz,
        prevLx,
        nextLz,
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      ) &&
      !this.isSegmentBlockedForDog(
        prevLx,
        targetLz,
        targetLx,
        targetLz,
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      )
    ) {
      // Cross-lane squeeze inside a 2x1 East/West splitter chute: slide laterally
      // onto the open output lane before advancing past a wall blocking the other lane.
      dog.lx = prevLx;
      dog.lz = nextLz;
    } else if (
      Math.abs(targetLx - prevLx) >= DOG_TILE_SIZE * 0.35 &&
      !this.isSegmentBlockedForDog(
        prevLx,
        prevLz,
        nextLx,
        prevLz,
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      ) &&
      !this.isSegmentBlockedForDog(
        targetLx,
        prevLz,
        targetLx,
        targetLz,
        ctx.isTileWater,
        ctx.isTileSolidForDogs
      )
    ) {
      // Cross-lane squeeze inside a 2x1 North/South splitter chute.
      dog.lx = nextLx;
      dog.lz = prevLz;
    } else {
      dog.lx = prevLx;
      dog.lz = prevLz;
      blockedMidSplitter = true;
    }
    dog.ly = 0;
    dog.yaw = normalizeSignedAngle(dog.yaw + normalizeSignedAngle(targetYaw - dog.yaw) * Math.min(1, dt * 14));

    const disp = Math.hypot(dog.lx - prevLx, dog.lz - prevLz);
    dog.gaitPhase = advanceDisplacementCoupledGaitPhase(
      dog.gaitPhase,
      disp,
      dt,
      _GAIT_OPTS_WALK
    );

    const nodeCount = this.getDogNodeCount(dog);
    const view = this.slotSpineViews[slot];
    view.nodeCount = nodeCount;
    view.x[0] = dog.lx;
    view.y[0] = 0;
    view.z[0] = dog.lz;
    view.yaw[0] = dog.yaw;
    for (let i = 0; i < nodeCount; i++) {
      view.supportY[i] = 0;
    }

    solveBidirectionalSpinePass(
      view.x,
      view.z,
      view.yaw,
      nodeCount,
      false,
      SANE_SEGMENT_SPACING,
      SANE_HERO_LINK_DIST,
      SANE_CABOOSE_LINK_DIST,
      SANE_MAX_SPINE_BEND_RAD,
      true
    );
    solveSpineVerticalCoupling(
      view.x,
      view.y,
      view.z,
      view.supportY,
      nodeCount,
      false,
      dt,
      SANE_SEGMENT_SPACING,
      SANE_HERO_LINK_DIST,
      SANE_CABOOSE_LINK_DIST
    );

    // Enforce tile-center + rounded-AABB solid & water push-out on EVERY splitter tick
    // so cross-lane slides next to walled lanes never clip adjacent wall faces.
    this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
    this.enforceSurfaceSolidMachinePushOut(dog, slot, nodeCount, ctx);

    if (blockedMidSplitter || remaining <= 0) {
      dog.state = paused ? 'retreating' : 'raiding';
      dog.splitterExitTimerSec = 0;
      this.slotSplitterCooldown[slot] = 0.7;
    }
  }

  private completeKennelDeposit(
    dog: CapytorioSausageDogState,
    dogIndex: number,
    homeKennel: CapytorioSausageDogKennelState,
    ctx: Pick<CapytorioDogStepContext, 'onDogYip' | 'onKennelItemsChanged'>
  ): void {
    let depositedCount = 0;
    if (dog.stolenItems.length > 0) {
      if (!homeKennel.storage) homeKennel.storage = {};
      for (let i = 0; i < dog.stolenItems.length; i++) {
        const item = dog.stolenItems[i];
        if (!item) continue;
        homeKennel.storage[item] = Math.max(0, Math.floor(homeKennel.storage[item] ?? 0)) + 1;
        depositedCount++;
      }
      dog.stolenItems.length = 0;
      dog.bodySegments = Math.max(1, Math.min(dog.maxSegments, dog.naturalSegments));
      this.kennelSpatialGridDirty = true;
    }

    const idx = homeKennel.activeDogIds.indexOf(dog.id);
    if (idx >= 0) swapPopAt(homeKennel.activeDogIds, idx);

    const nextStoredTotal = getKennelStoredItemTotal(homeKennel.storage);
    if (isKennelChestFullByCount(nextStoredTotal)) {
      homeKennel.sleeping = true;
    } else if (homeKennel.activeDogIds.length === 0) {
      homeKennel.cooldownSec = Math.max(
        homeKennel.cooldownSec,
        computeKennelSpawnCooldownSec(
          CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.kennelCooldownSec,
          this.evolutionFactor,
          nextStoredTotal
        ) * 0.45
      );
      homeKennel.sleeping = true;
    }

    if (depositedCount > 0) {
      ctx.onDogYip?.(kennelCenterLocal(homeKennel.gx), kennelCenterLocal(homeKennel.gz));
      ctx.onKennelItemsChanged?.(homeKennel.id, homeKennel.gx, homeKennel.gz);
    }

    this.removeDogAt(dogIndex);
  }

  private stepEnteringKennelDog(
    dog: CapytorioSausageDogState,
    dogIndex: number,
    slot: number,
    dt: number,
    ctx: CapytorioDogStepContext
  ): boolean {
    const homeKennel = this.findKennelById(dog.kennelId);
    const nodeCount = this.getDogNodeCount(dog);
    if (!homeKennel) {
      if (dog.stolenItems.length > 0) {
        this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
        this.flushAllStolenItemsToProtectedRecovery(dog, slot, ctx);
      }
      this.removeDogAt(dogIndex);
      return true;
    }

    const view = this.slotSpineViews[slot];
    view.nodeCount = nodeCount;
    const klx = kennelCenterLocal(homeKennel.gx);
    const klz = kennelCenterLocal(homeKennel.gz);
    const kScale = computeKennelVisualScale(getKennelStoredItemTotal(homeKennel.storage));
    const halfW = SAUSAGE_DOG_KENNEL_HALF_W * kScale;
    const halfD = SAUSAGE_DOG_KENNEL_HALF_D * kScale;
    const doorLx = klx;
    const doorLz = klz + 3.35 * kScale;

    const tierStats = getEvolutionTierStats(dog.tier);
    const speed = tierStats.moveSpeed * 1.35 + Math.min(4.0, nodeCount * 0.08);
    const stepDist = speed * dt;
    dog.kennelEntryProgress = (dog.kennelEntryProgress ?? 0) + stepDist;

    // Guide head smoothly into the south doorway and straight north inside the kennel
    if (dog.lz > doorLz - 0.1) {
      const dx = doorLx - dog.lx;
      const dz = doorLz - 0.35 - dog.lz;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        const move = Math.min(stepDist, dist);
        dog.lx += (dx / dist) * move;
        dog.lz += (dz / dist) * move;
        dog.yaw = Math.atan2(dx, dz);
      } else {
        dog.lx = doorLx;
        dog.lz = doorLz - 0.35;
        dog.yaw = Math.PI;
      }
    } else {
      const alignX = doorLx - dog.lx;
      const maxLateral = Math.min(Math.abs(alignX), stepDist * 0.6);
      if (Math.abs(alignX) > 1e-4) {
        dog.lx += Math.sign(alignX) * maxLateral;
      }
      dog.lz -= stepDist;
      dog.yaw = Math.PI;
    }

    view.x[0] = dog.lx;
    view.z[0] = dog.lz;
    view.yaw[0] = dog.yaw;

    solveBidirectionalSpinePass(
      view.x,
      view.z,
      view.yaw,
      nodeCount,
      false,
      SANE_SEGMENT_SPACING,
      SANE_HERO_LINK_DIST,
      SANE_CABOOSE_LINK_DIST,
      SAUSAGE_DOG_MAX_BEND_RAD,
      true,
      SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE
    );

    dog.gaitPhase = advanceDisplacementCoupledGaitPhase(
      dog.gaitPhase,
      stepDist,
      dt,
      _GAIT_OPTS_WALK
    );

    const totalSpineLen = getCumulativeLinkOffset(nodeCount - 1, nodeCount);
    const progress = dog.kennelEntryProgress ?? 0;
    let allInside = true;
    for (let i = 0; i < nodeCount; i++) {
      const nx = view.x[i];
      const nz = view.z[i];
      const nodeOffset = getCumulativeLinkOffset(i, nodeCount);
      const insideOrPastDoor =
        (nz <= doorLz - 0.1 && Math.abs(nx - klx) <= halfW + 1.8) ||
        (Math.abs(nx - klx) <= halfW + 0.25 && Math.abs(nz - klz) <= halfD + 0.25) ||
        progress >= nodeOffset + 3.2;
      if (insideOrPastDoor) {
        view.y[i] = -1.2;
      } else {
        view.y[i] = 0;
        allInside = false;
      }
    }
    dog.ly = view.y[0];

    if (allInside || progress >= totalSpineLen + 6.0) {
      this.completeKennelDeposit(dog, dogIndex, homeKennel, ctx);
      return true;
    }

    return false;
  }

  private resetSlotNavigationState(slot: number, lx: number, lz: number): void {
    this.slotPathLen[slot] = 0;
    this.slotPathIdx[slot] = 0;
    this.slotPathGoalGx[slot] = 0x7fffffff;
    this.slotPathGoalGz[slot] = 0x7fffffff;
    this.slotPathTopologyRev[slot] = -1;
    this.slotPathReplanCooldown[slot] = 0;
    this.slotProgressAnchorX[slot] = lx;
    this.slotProgressAnchorZ[slot] = lz;
    this.slotProgressAnchorAgeSec[slot] = 0;
    this.clearSlotBlacklist(slot);
  }

  private clearSlotBlacklist(slot: number): void {
    const base = slot * DOG_UNREACHABLE_SLOTS;
    for (let i = 0; i < DOG_UNREACHABLE_SLOTS; i++) {
      this.slotUnreachableUntil[base + i] = 0;
      this.slotUnreachableKeys[base + i] = 0;
    }
    this.slotUnreachableCursor[slot] = 0;
  }

  private blacklistTargetForSlot(slot: number, gx: number, gz: number): void {
    const key = packCoords(gx, gz);
    const base = slot * DOG_UNREACHABLE_SLOTS;
    const until = this.simClockSec + DOG_UNREACHABLE_TTL_SEC;
    for (let i = 0; i < DOG_UNREACHABLE_SLOTS; i++) {
      if (this.slotUnreachableKeys[base + i] === key && this.slotUnreachableUntil[base + i] > this.simClockSec) {
        this.slotUnreachableUntil[base + i] = until;
        return;
      }
    }
    const cur = this.slotUnreachableCursor[slot] % DOG_UNREACHABLE_SLOTS;
    this.slotUnreachableKeys[base + cur] = key;
    this.slotUnreachableUntil[base + cur] = until;
    this.slotUnreachableCursor[slot] = (cur + 1) % DOG_UNREACHABLE_SLOTS;
  }

  private isTargetTileBlacklisted(slot: number, gx: number, gz: number): boolean {
    if (slot < 0 || slot >= MAX_SAUSAGE_DOGS) return false;
    const key = packCoords(gx, gz);
    const base = slot * DOG_UNREACHABLE_SLOTS;
    const now = this.simClockSec;
    for (let i = 0; i < DOG_UNREACHABLE_SLOTS; i++) {
      if (this.slotUnreachableUntil[base + i] > now && this.slotUnreachableKeys[base + i] === key) {
        return true;
      }
    }
    return false;
  }

  private classifyTileForDogPath(gx: number, gz: number): DogPathTileClass {
    const ctx = this.activePathCtx;
    if (!ctx) return DOG_PATH_TILE_OPEN;
    if (ctx.isTileWater(gx, gz)) return DOG_PATH_TILE_BLOCKED;
    const hardWall = ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs;
    if (hardWall(gx, gz)) return DOG_PATH_TILE_BLOCKED;

    // Avoid walking through wild kennel footprints (routes retreating dogs smoothly around to the south door)
    for (let ki = 0; ki < this.kennels.length; ki++) {
      const k = this.kennels[ki];
      if (
        gx >= k.gx &&
        gx < k.gx + SAUSAGE_DOG_KENNEL_FOOTPRINT &&
        gz >= k.gz &&
        gz < k.gz + SAUSAGE_DOG_KENNEL_FOOTPRINT
      ) {
        return DOG_PATH_TILE_BLOCKED;
      }
    }

    if (ctx.isTileSolidForDogs(gx, gz)) {
      if (!ctx.resolveSolidMachinePush) {
        return DOG_PATH_TILE_BLOCKED;
      }
      // Building edge adjacent to open ground stays available only as a high-cost seam fallback;
      // deep interior tiles of multi-tile buildings are strictly blocked.
      const hasOpenNeighbor =
        (!ctx.isTileSolidForDogs(gx + 1, gz) && !ctx.isTileWater(gx + 1, gz)) ||
        (!ctx.isTileSolidForDogs(gx - 1, gz) && !ctx.isTileWater(gx - 1, gz)) ||
        (!ctx.isTileSolidForDogs(gx, gz + 1) && !ctx.isTileWater(gx, gz + 1)) ||
        (!ctx.isTileSolidForDogs(gx, gz - 1) && !ctx.isTileWater(gx, gz - 1));
      return hasOpenNeighbor ? DOG_PATH_TILE_SEAM_FALLBACK : DOG_PATH_TILE_BLOCKED;
    }

    if (ctx.hasTreeAt?.(gx, gz)) {
      return DOG_PATH_TILE_SEAM_FALLBACK;
    }
    return DOG_PATH_TILE_OPEN;
  }

  private stepSurfaceDog(
    dog: CapytorioSausageDogState,
    dogIndex: number,
    slot: number,
    dt: number,
    ctx: CapytorioDogStepContext,
    paused: boolean,
    safeHeroLx: number,
    safeHeroLz: number,
    deferSpineToWorker: boolean = false
  ): boolean {
    this.slotLastStepDt[slot] = dt;
    dog.lx = clampWorldCoord(dog.lx, 0);
    dog.lz = clampWorldCoord(dog.lz, 0);

    const tierStats = getEvolutionTierStats(dog.tier);
    if ((dog.electricSlowSec ?? 0) > 0) {
      dog.electricSlowSec = Math.max(0, (dog.electricSlowSec ?? 0) - dt);
    }
    if ((dog.slowdownSec ?? 0) > 0) {
      dog.slowdownSec = Math.max(0, (dog.slowdownSec ?? 0) - dt);
    }
    if ((dog.stunSec ?? 0) > 0) {
      dog.stunSec = Math.max(0, (dog.stunSec ?? 0) - dt);
    }
    if ((dog.repelSec ?? 0) > 0) {
      dog.repelSec = Math.max(0, (dog.repelSec ?? 0) - dt);
      if (dog.state === 'raiding' || dog.state === 'snacking') {
        dog.state = 'retreating';
        dog.retreatTimerSec = 0;
        this.slotPathLen[slot] = 0;
      }
    }
    const isReturningToNap = dog.state === 'returning_to_nap';
    const isRetreating = dog.state === 'retreating' || isReturningToNap;
    const isStunned = (dog.stunSec ?? 0) > 0;
    const statusSpeedMult =
      isStunned
        ? 0.0
        : (dog.slowdownSec ?? 0) > 0
          ? 0.25
          : (dog.electricSlowSec ?? 0) > 0
            ? 0.5
            : 1.0;
    const moveSpeed = tierStats.moveSpeed * (isRetreating ? 1.25 : 1.0) * statusSpeedMult;

    const topologyRev = ctx.topologyRevision ?? 0;
    if (this.slotPathTopologyRev[slot] !== topologyRev) {
      this.slotPathLen[slot] = 0;
      this.slotPathIdx[slot] = 0;
      this.slotPathTopologyRev[slot] = topologyRev;
      this.clearSlotBlacklist(slot);
    }
    if (this.slotPathReplanCooldown[slot] > 0) {
      this.slotPathReplanCooldown[slot] = Math.max(0, this.slotPathReplanCooldown[slot] - dt);
    }

    let targetLx = safeHeroLx;
    let targetLz = safeHeroLz;
    let hasFoodTarget = false;

    if (isRetreating) {
      dog.retreatTimerSec = (dog.retreatTimerSec ?? 0) + dt;
      const homeKennel =
        this.findKennelById(dog.kennelId) ??
        (isReturningToNap ? this.findNearestKennel(dog.lx, dog.lz) : null);
      if (homeKennel) {
        const klx = kennelCenterLocal(homeKennel.gx);
        const klz = kennelCenterLocal(homeKennel.gz);
        const kScale = computeKennelVisualScale(getKennelStoredItemTotal(homeKennel.storage));
        const halfW = SAUSAGE_DOG_KENNEL_HALF_W * kScale;
        const doorLz = klz + 3.35 * kScale;

        const distCenter = Math.hypot(klx - dog.lx, klz - dog.lz);
        const distDoor = Math.hypot(klx - dog.lx, doorLz + 0.5 - dog.lz);
        const doorArrivalDist = Math.max(2.4, 1.9 * kScale);
        const perimeterArrivalDist = Math.max(KENNEL_ARRIVAL_DIST_METERS, halfW + 2.4);

        const arrivedAtDoor = Number.isFinite(distDoor) && distDoor <= doorArrivalDist;
        const arrivedAtPerimeter =
          Number.isFinite(distCenter) &&
          distCenter <= perimeterArrivalDist &&
          (dog.lz >= doorLz - 1.2 || distCenter <= halfW + 1.0 || (dog.retreatTimerSec ?? 0) >= 6);

        if (isReturningToNap && (arrivedAtDoor || arrivedAtPerimeter || (dog.retreatTimerSec ?? 0) >= 45)) {
          // Rested nap complete! Recharge stamina to 100% and step outside ready for the next shift or Bee Herding.
          dog.kennelId = homeKennel.id;
          dog.stamina01 = 1.0;
          dog.state = 'shift_seeking';
          dog.retreatTimerSec = 0;
          this.slotPathLen[slot] = 0;
          dog.lx = klx;
          dog.lz = doorLz + 2.2;
          return false;
        }

        if ((dog.retreatTimerSec ?? 0) >= 90) {
          // 90s stuck-retreat failsafe: flush items safely to dry ground so zero items are ever lost
          if (dog.stolenItems.length > 0) {
            this.enforcePostPbdSolidAndWaterPushOut(dog, slot, this.getDogNodeCount(dog), ctx);
            this.flushAllStolenItemsToProtectedRecovery(dog, slot, ctx);
          }
          const idx = homeKennel.activeDogIds.indexOf(dog.id);
          if (idx >= 0) swapPopAt(homeKennel.activeDogIds, idx);
          this.removeDogAt(dogIndex);
          return true;
        }

        if (arrivedAtDoor || arrivedAtPerimeter) {
          if (this.slotFarLod[slot] === 1) {
            // Far off-screen dog completes kennel entry & chest deposit immediately within its LOD stride
            this.completeKennelDeposit(dog, dogIndex, homeKennel, ctx);
            return true;
          }
          dog.state = 'entering_kennel';
          dog.kennelEntryProgress = 0;
          return this.stepEnteringKennelDog(dog, dogIndex, slot, dt, ctx);
        }

        // Aim cleanly for the kennel's south doorway (A* routes around the kennel body)
        targetLx = klx;
        targetLz = doorLz + 0.8;
      } else {
        targetLx = clampWorldCoord(this.slotHomeLx[slot], dog.lx);
        targetLz = clampWorldCoord(this.slotHomeLz[slot], dog.lz);
        const distHome = Math.hypot(targetLx - dog.lx, targetLz - dog.lz);
        if (
          isReturningToNap &&
          ((Number.isFinite(distHome) && distHome <= KENNEL_ARRIVAL_DIST_METERS) ||
            (dog.retreatTimerSec ?? 0) >= 20)
        ) {
          dog.stamina01 = 1.0;
          dog.state = 'shift_seeking';
          dog.retreatTimerSec = 0;
          this.slotPathLen[slot] = 0;
          return false;
        }
        if (
          (Number.isFinite(distHome) && distHome <= KENNEL_ARRIVAL_DIST_METERS) ||
          (dog.retreatTimerSec ?? 0) >= 90
        ) {
          if (dog.stolenItems.length > 0) {
            this.enforcePostPbdSolidAndWaterPushOut(dog, slot, this.getDogNodeCount(dog), ctx);
            this.flushAllStolenItemsToProtectedRecovery(dog, slot, ctx);
          }
          this.removeDogAt(dogIndex);
          return true;
        }
      }
    } else if (!isStunned) {
      if (this.slotTargetCooldown[slot] > 0) {
        this.slotTargetCooldown[slot] -= dt;
      }
      const cachedHasTarget = this.slotTargetKind[slot] === 1;
      const cachedDistSq = cachedHasTarget
        ? (this.slotTargetLx[slot] - dog.lx) * (this.slotTargetLx[slot] - dog.lx) +
          (this.slotTargetLz[slot] - dog.lz) * (this.slotTargetLz[slot] - dog.lz)
        : Infinity;
      const nearCachedTarget = cachedHasTarget && cachedDistSq <= 6.25;
      if (this.slotTargetCooldown[slot] <= 0 || nearCachedTarget) {
        this.activeBlacklistSlot = slot;
        let candLx = 0;
        let candLz = 0;
        let foundCand = false;
        const hasOrangeTarget =
          ctx.findNearestOrangeSource?.(
            dog.lx,
            dog.lz,
            SAUSAGE_DOG_ORANGE_SCENT_RANGE_TILES * DOG_TILE_SIZE,
            _orangeTargetScratch,
            this.isTileBlacklistedBound
          ) === true;
        if (
          hasOrangeTarget &&
          Number.isFinite(_orangeTargetScratch.lx) &&
          Number.isFinite(_orangeTargetScratch.lz) &&
          !this.isTargetTileBlacklisted(
            slot,
            Math.round(_orangeTargetScratch.lx / DOG_TILE_SIZE),
            Math.round(_orangeTargetScratch.lz / DOG_TILE_SIZE)
          )
        ) {
          candLx = clampWorldCoord(_orangeTargetScratch.lx, safeHeroLx);
          candLz = clampWorldCoord(_orangeTargetScratch.lz, safeHeroLz);
          foundCand = true;
        } else {
          const beltOrItem = ctx.findNearbyBeltOrItemTarget(
            dog.lx,
            dog.lz,
            36,
            this.isTileBlacklistedBound
          );
          if (
            beltOrItem &&
            Number.isFinite(beltOrItem.lx) &&
            Number.isFinite(beltOrItem.lz) &&
            !this.isTargetTileBlacklisted(slot, beltOrItem.gx, beltOrItem.gz)
          ) {
            candLx = clampWorldCoord(beltOrItem.lx, safeHeroLx);
            candLz = clampWorldCoord(beltOrItem.lz, safeHeroLz);
            foundCand = true;
          }
        }
        this.activeBlacklistSlot = -1;

        if (foundCand) {
          // Target hysteresis: keep current un-blacklisted target unless the new candidate is
          // significantly closer (> 20%) or we arrived near the previous target.
          const curGx = Math.round(this.slotTargetLx[slot] / DOG_TILE_SIZE);
          const curGz = Math.round(this.slotTargetLz[slot] / DOG_TILE_SIZE);
          const keepCurrent =
            cachedHasTarget &&
            !nearCachedTarget &&
            !this.isTargetTileBlacklisted(slot, curGx, curGz) &&
            (candLx - dog.lx) * (candLx - dog.lx) + (candLz - dog.lz) * (candLz - dog.lz) >
              cachedDistSq * 0.64;
          if (!keepCurrent) {
            this.slotTargetLx[slot] = candLx;
            this.slotTargetLz[slot] = candLz;
            this.slotTargetKind[slot] = 1;
          }
        } else {
          this.slotTargetKind[slot] = 0;
        }
        this.slotTargetCooldown[slot] = SAUSAGE_DOG_TARGET_RESCAN_SEC;
      }
      if (this.slotTargetKind[slot] === 1) {
        targetLx = this.slotTargetLx[slot];
        targetLz = this.slotTargetLz[slot];
        hasFoodTarget = true;
      } else {
        // Gentle playful meander toward hero/factory
        this.slotWanderAngle[slot] += dt * 0.65;
        targetLx = safeHeroLx + Math.cos(this.slotWanderAngle[slot]) * 4.0;
        targetLz = safeHeroLz + Math.sin(this.slotWanderAngle[slot]) * 4.0;
      }
    }

    targetLx = clampWorldCoord(targetLx, dog.lx);
    targetLz = clampWorldCoord(targetLz, dog.lz);

    const nodeCount = this.getDogNodeCount(dog);
    const view = this.slotSpineViews[slot];
    const prevNodeCount = view.nodeCount;
    view.nodeCount = nodeCount;

    if (dog.walkDir !== -1) dog.walkDir = 1;

    // 1) Compute current 3D vertical climb height & deck support for head node
    const prevHeadY = Math.max(0, Number.isFinite(view.y[0]) ? view.y[0] : dog.ly);
    const headSupportY = this.computeNodeClimbSupportY(dog.id, dog.lx, dog.lz, prevHeadY, ctx);
    let headY = prevHeadY;
    if (this.slotHopVel[slot] > 0 || headY > headSupportY + 0.001) {
      this.slotHopVel[slot] -= SAUSAGE_DOG_GRAVITY_MPS2 * dt;
      headY += this.slotHopVel[slot] * dt;
      if (headY <= headSupportY) {
        headY = headSupportY;
        this.slotHopVel[slot] = 0;
      } else if (headY > SAUSAGE_DOG_MAX_STACK_Y) {
        headY = SAUSAGE_DOG_MAX_STACK_Y;
        if (this.slotHopVel[slot] > 0) this.slotHopVel[slot] = 0;
      }
    } else {
      headY = headSupportY;
    }

    // While airborne / climbing over solid non-water obstacles, dry solid tiles are passable (water is ALWAYS blocked).
    // On the ground, stone walls and gates stay 100% impenetrable tile barriers while regular factory buildings use
    // continuous rounded-AABB collision with SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M.
    const hardWall = ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs;
    const clearsDryObstacles = headY >= SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y - 0.30;
    const solidCheckForHead = clearsDryObstacles ? _NO_SOLID_FOR_CLIMB : hardWall;

    const toGoalDist = Math.hypot(targetLx - dog.lx, targetLz - dog.lz);
    let steerTargetLx = targetLx;
    let steerTargetLz = targetLz;
    let planarDisp = 0;
    let isReversing = dog.walkDir === -1;

    if (isStunned) {
      // Stunned dogs freeze cleanly in place: stop moving, stop eating, and never trigger stuck-reverse
      dog.walkDir = 1;
      isReversing = false;
      this.slotReverseTimer[slot] = 0;
      this.slotStuckTimer[slot] = 0;
      this.slotProgressAnchorX[slot] = dog.lx;
      this.slotProgressAnchorZ[slot] = dog.lz;
      this.slotProgressAnchorAgeSec[slot] = 0;
    } else {
      // 2) Cached A* waypoint planning around buildings, walls, gates, water, kennels, and trees
      if (!isReversing && toGoalDist > 1.2) {
        const goalGx = Math.round(targetLx / DOG_TILE_SIZE);
        const goalGz = Math.round(targetLz / DOG_TILE_SIZE);
        const goalMoved =
          Math.abs(goalGx - this.slotPathGoalGx[slot]) +
            Math.abs(goalGz - this.slotPathGoalGz[slot]) >=
          2;
        const pathEmpty = this.slotPathLen[slot] === 0 || this.slotPathIdx[slot] >= this.slotPathLen[slot];
        const needsReplan =
          pathEmpty || (goalMoved && this.slotPathReplanCooldown[slot] <= 0);
        const budget = pathEmpty ? MAX_DOG_ASTAR_PLANS_PER_TICK + 2 : MAX_DOG_ASTAR_PLANS_PER_TICK;

        if (needsReplan && this.astarPlansThisTick < budget) {
          this.astarPlansThisTick++;
          this.activePathCtx = ctx;
          this.activePathRetreatKennelId = isRetreating ? dog.kennelId : -1;
          const pathOffset = slot * DOG_PATH_MAX_WAYPOINTS;
          const res = computeCapytorioDogPath(
            dog.lx,
            dog.lz,
            targetLx,
            targetLz,
            this.classifyTileForDogPathBound,
            this.slotPathX,
            this.slotPathZ,
            pathOffset,
            DOG_PATH_MAX_WAYPOINTS,
            _dogPathResultScratch,
            DOG_TILE_SIZE
          );
          this.activePathCtx = null;
          this.activePathRetreatKennelId = -1;

          this.slotPathGoalGx[slot] = goalGx;
          this.slotPathGoalGz[slot] = goalGz;
          this.slotPathReplanCooldown[slot] = 0.6;

          if (hasFoodTarget && !res.reachedGoal && res.remainingGoalDistTiles > 2.5) {
            // Food target is completely walled off / across water -> blacklist & pick an alternate target
            this.blacklistTargetForSlot(slot, goalGx, goalGz);
            this.slotTargetKind[slot] = 0;
            this.slotTargetCooldown[slot] = 0;
            this.slotPathLen[slot] = 0;
            this.slotPathIdx[slot] = 0;
          } else {
            this.slotPathLen[slot] = res.waypointCount;
            this.slotPathIdx[slot] = 0;
          }
        }

        // Advance active waypoint cursor along cached A* path
        const pathLen = this.slotPathLen[slot];
        const pathOffset = slot * DOG_PATH_MAX_WAYPOINTS;
        let wpIdx = this.slotPathIdx[slot];
        while (wpIdx < pathLen) {
          const wx = this.slotPathX[pathOffset + wpIdx];
          const wz = this.slotPathZ[pathOffset + wpIdx];
          const arrivalR = wpIdx === pathLen - 1 ? 0.55 : 1.15;
          if (Math.hypot(wx - dog.lx, wz - dog.lz) <= arrivalR) {
            wpIdx++;
          } else {
            break;
          }
        }
        this.slotPathIdx[slot] = wpIdx;
        if (wpIdx < pathLen) {
          steerTargetLx = this.slotPathX[pathOffset + wpIdx];
          steerTargetLz = this.slotPathZ[pathOffset + wpIdx];
        }
      }

      const toTargetX = steerTargetLx - dog.lx;
      const toTargetZ = steerTargetLz - dog.lz;
      const toTargetDist = Math.hypot(toTargetX, toTargetZ);
      const prevLx = dog.lx;
      const prevLz = dog.lz;

      if (isReversing && nodeCount >= 2 && dt > 0) {
        // Caboose-led reverse backing out of tight dead-ends (never jumps into water)
        this.slotReverseTimer[slot] = Math.max(0, this.slotReverseTimer[slot] - dt);
        const lastIdx = nodeCount - 1;
        const cabPrevX = view.x[lastIdx];
        const cabPrevZ = view.z[lastIdx];
        const tailYaw = Number.isFinite(view.yaw[lastIdx]) ? view.yaw[lastIdx] : dog.yaw;
        const backDirX = -Math.sin(tailYaw);
        const backDirZ = -Math.cos(tailYaw);
        const revStep = Math.max(2.6, moveSpeed * 0.92) * dt;
        const candCabX = cabPrevX + backDirX * revStep;
        const candCabZ = cabPrevZ + backDirZ * revStep;

        let movedRev = false;
        if (this.resolveDogHeadStep(cabPrevX, cabPrevZ, candCabX, candCabZ, ctx, hardWall, isRetreating)) {
          view.x[lastIdx] = _headStepOutScratch.x;
          view.z[lastIdx] = _headStepOutScratch.z;
          movedRev = true;
        } else {
          for (let ai = 0; ai < _REVERSE_PROBE_ANGLES.length; ai++) {
            const altYaw = tailYaw + _REVERSE_PROBE_ANGLES[ai];
            const ax = cabPrevX - Math.sin(altYaw) * revStep;
            const az = cabPrevZ - Math.cos(altYaw) * revStep;
            if (this.resolveDogHeadStep(cabPrevX, cabPrevZ, ax, az, ctx, hardWall, isRetreating)) {
              view.x[lastIdx] = _headStepOutScratch.x;
              view.z[lastIdx] = _headStepOutScratch.z;
              view.yaw[lastIdx] = normalizeSignedAngle(altYaw);
              movedRev = true;
              break;
            }
          }
        }

        planarDisp = Math.hypot(view.x[lastIdx] - cabPrevX, view.z[lastIdx] - cabPrevZ);
        if (this.slotReverseTimer[slot] <= 0 || !movedRev) {
          dog.walkDir = 1;
          isReversing = false;
          this.slotReverseTimer[slot] = 0;
          this.slotStuckTimer[slot] = 0;
          // Preserve & flip detour sign + force fresh A* replan instead of walking back into the same pocket
          this.slotSteerSign[slot] = this.slotSteerSign[slot] >= 0 ? -1 : 1;
          this.slotSteerHoldSec[slot] = 0.65;
          this.slotPathLen[slot] = 0;
          this.slotPathIdx[slot] = 0;
          this.slotPathReplanCooldown[slot] = 0;
          this.slotLastProgressX[slot] = view.x[0];
          this.slotLastProgressZ[slot] = view.z[0];
          this.slotProgressAnchorX[slot] = view.x[0];
          this.slotProgressAnchorZ[slot] = view.z[0];
          this.slotProgressAnchorAgeSec[slot] = 0;
        }
      } else if (Number.isFinite(toTargetDist) && toTargetDist > 0.05 && dt > 0) {
        if (this.slotSteerHoldSec[slot] > 0) {
          this.slotSteerHoldSec[slot] = Math.max(0, this.slotSteerHoldSec[slot] - dt);
        }
        const stepDist = Math.min(toTargetDist, moveSpeed * dt);
        const dirX = toTargetX / toTargetDist;
        const dirZ = toTargetZ / toTargetDist;
        const candX = dog.lx + dirX * stepDist;
        const candZ = dog.lz + dirZ * stepDist;

        const directOk = this.resolveDogHeadStep(
          prevLx,
          prevLz,
          candX,
          candZ,
          ctx,
          solidCheckForHead,
          isRetreating
        );
        const directRx = _headStepOutScratch.x;
        const directRz = _headStepOutScratch.z;
        const directFwd = directOk ? (directRx - prevLx) * dirX + (directRz - prevLz) * dirZ : -1;
        const directDisp = directOk ? Math.hypot(directRx - prevLx, directRz - prevLz) : 0;

        // Verify a 2.2 m lookahead directly toward the active waypoint before breaking out of a committed turn
        let directLookClear = directOk && directFwd >= stepDist * 0.55;
        if (directLookClear && this.slotSteerHoldSec[slot] > 0) {
          const probeD = Math.min(toTargetDist, 2.2);
          const px = prevLx + dirX * probeD;
          const pz = prevLz + dirZ * probeD;
          if (this.resolveDogHeadStep(prevLx, prevLz, px, pz, ctx, solidCheckForHead, isRetreating)) {
            const probeFwd =
              (_headStepOutScratch.x - prevLx) * dirX + (_headStepOutScratch.z - prevLz) * dirZ;
            if (probeFwd >= probeD * 0.85) {
              this.slotSteerHoldSec[slot] = 0;
            } else {
              directLookClear = false;
            }
          } else {
            directLookClear = false;
          }
        }

        if (directLookClear && this.slotSteerHoldSec[slot] <= 0) {
          dog.lx = directRx;
          dog.lz = directRz;
        } else {
          // Anti-oscillation steering fan for dynamic obstacles (dogs, newly built machines, trees, UFO)
          const baseYaw = Math.atan2(dirX, dirZ);
          const prefSign = this.slotSteerSign[slot];
          const probeDist = Math.min(Math.max(stepDist * 3.0, 2.4), Math.max(stepDist, toTargetDist));
          let bestScore = -Infinity;
          let bestX = prevLx;
          let bestZ = prevLz;
          let bestSign = 0;

          for (let fi = 0; fi < _STEER_FAN_ANGLES.length; fi++) {
            const rawAng = _STEER_FAN_ANGLES[fi];
            const ang = prefSign < 0 ? -rawAng : rawAng;
            const tryYaw = baseYaw + ang;
            const sdx = Math.sin(tryYaw);
            const sdz = Math.cos(tryYaw);
            const sx = prevLx + sdx * stepDist;
            const sz = prevLz + sdz * stepDist;
            if (
              !this.resolveDogHeadStep(prevLx, prevLz, sx, sz, ctx, solidCheckForHead, isRetreating)
            ) {
              continue;
            }
            const rx = _headStepOutScratch.x;
            const rz = _headStepOutScratch.z;
            const moved = Math.hypot(rx - prevLx, rz - prevLz);
            if (moved < stepDist * 0.36) continue;

            let lookRatio = 0.2;
            const lxProbe = prevLx + sdx * probeDist;
            const lzProbe = prevLz + sdz * probeDist;
            if (
              this.resolveDogHeadStep(
                prevLx,
                prevLz,
                lxProbe,
                lzProbe,
                ctx,
                solidCheckForHead,
                isRetreating
              )
            ) {
              const lookMoved =
                (_headStepOutScratch.x - prevLx) * sdx + (_headStepOutScratch.z - prevLz) * sdz;
              lookRatio = Math.max(0, Math.min(1.1, lookMoved / Math.max(0.05, probeDist)));
            }
            const sign = ang >= 0 ? 1 : -1;
            const alignBonus = (moved / Math.max(1e-4, stepDist)) * 0.65;
            const targetBonus =
              (((rx - prevLx) * dirX + (rz - prevLz) * dirZ) / Math.max(1e-4, stepDist)) * 0.45;
            // Strong side commitment outweighs opposite-side angle bias so dogs never ping-pong
            const commitBonus = prefSign !== 0 && sign === prefSign ? 0.65 : 0;
            const anglePenalty = Math.abs(ang) * 0.22;
            const score = lookRatio * 1.2 + alignBonus + targetBonus + commitBonus - anglePenalty;

            if (score > bestScore) {
              bestScore = score;
              bestX = rx;
              bestZ = rz;
              bestSign = sign;
            }
          }

          if (bestScore > -Infinity) {
            dog.lx = bestX;
            dog.lz = bestZ;
            if (bestSign !== 0) {
              this.slotSteerSign[slot] = bestSign;
              this.slotSteerHoldSec[slot] = 0.65;
            }
          } else if (directOk && directDisp > 1e-4) {
            dog.lx = directRx;
            dog.lz = directRz;
          } else if (
            this.resolveDogHeadStep(prevLx, prevLz, candX, prevLz, ctx, solidCheckForHead, isRetreating)
          ) {
            dog.lx = _headStepOutScratch.x;
            dog.lz = _headStepOutScratch.z;
          } else if (
            this.resolveDogHeadStep(prevLx, prevLz, prevLx, candZ, ctx, solidCheckForHead, isRetreating)
          ) {
            dog.lx = _headStepOutScratch.x;
            dog.lz = _headStepOutScratch.z;
          }
        }

        const movedDx = dog.lx - prevLx;
        const movedDz = dog.lz - prevLz;
        planarDisp = Math.hypot(movedDx, movedDz);

        if (planarDisp > 1e-4) {
          const desiredYaw = Math.atan2(movedDx, movedDz);
          const yawDiff = normalizeSignedAngle(desiredYaw - dog.yaw);
          dog.yaw = normalizeSignedAngle(dog.yaw + yawDiff * Math.min(1, dt * 10));
        } else if (Number.isFinite(toTargetDist) && toTargetDist > 0.1) {
          const desiredYaw = Math.atan2(toTargetX, toTargetZ);
          const yawDiff = normalizeSignedAngle(desiredYaw - dog.yaw);
          dog.yaw = normalizeSignedAngle(dog.yaw + yawDiff * Math.min(1, dt * 6));
        }

        // Oscillation-aware progress anchor: detects back-and-forth pacing even when per-tick step >= 0.35 m
        if (toGoalDist > 1.2 && headY <= 0.08) {
          this.slotProgressAnchorAgeSec[slot] += dt;
          const netProgress = Math.hypot(
            dog.lx - this.slotProgressAnchorX[slot],
            dog.lz - this.slotProgressAnchorZ[slot]
          );
          if (netProgress >= 1.25) {
            this.slotProgressAnchorX[slot] = dog.lx;
            this.slotProgressAnchorZ[slot] = dog.lz;
            this.slotProgressAnchorAgeSec[slot] = 0;
          } else if (this.slotProgressAnchorAgeSec[slot] >= 1.35) {
            // Dog paced without net progress: force immediate A* replan (and blacklist blocked food target)
            this.slotProgressAnchorX[slot] = dog.lx;
            this.slotProgressAnchorZ[slot] = dog.lz;
            this.slotProgressAnchorAgeSec[slot] = 0;
            this.slotPathLen[slot] = 0;
            this.slotPathIdx[slot] = 0;
            this.slotPathReplanCooldown[slot] = 0;
            if (hasFoodTarget) {
              this.blacklistTargetForSlot(
                slot,
                Math.round(targetLx / DOG_TILE_SIZE),
                Math.round(targetLz / DOG_TILE_SIZE)
              );
              this.slotTargetKind[slot] = 0;
              this.slotTargetCooldown[slot] = 0;
            }
          }
        } else {
          this.slotProgressAnchorX[slot] = dog.lx;
          this.slotProgressAnchorZ[slot] = dog.lz;
          this.slotProgressAnchorAgeSec[slot] = 0;
        }

        // Detect hard stall for 3D dog-climb jump, A* replan, or caboose-led reverse backing-out
        if (toGoalDist > 0.85 && headY <= 0.08) {
          const progressDist = Math.hypot(
            dog.lx - this.slotLastProgressX[slot],
            dog.lz - this.slotLastProgressZ[slot]
          );
          if (progressDist >= 0.35) {
            this.slotLastProgressX[slot] = dog.lx;
            this.slotLastProgressZ[slot] = dog.lz;
            this.slotStuckTimer[slot] = 0;
          } else {
            this.slotStuckTimer[slot] += dt;
            if (this.slotStuckTimer[slot] >= SAUSAGE_DOG_STUCK_TRIGGER_SEC) {
              const probeX = dog.lx + dirX * 1.45;
              const probeZ = dog.lz + dirZ * 1.45;
              const waterAhead = ctx.isTileWater(
                Math.round(probeX / DOG_TILE_SIZE),
                Math.round(probeZ / DOG_TILE_SIZE)
              );
              const blockingDogDeckY = waterAhead
                ? 0
                : this.findBlockingDogClimbY(dog.id, probeX, probeZ);
              if (!waterAhead && blockingDogDeckY > 0 && this.slotClimbCooldown[slot] <= 0) {
                this.triggerDogClimbJump(dog, blockingDogDeckY);
                headY = Math.max(headY, view.y[0]);
                this.slotStuckTimer[slot] = 0;
              } else if (waterAhead || this.slotStuckTimer[slot] >= SAUSAGE_DOG_STUCK_TRIGGER_SEC * 1.5) {
                // Force replan on exit & shift cleanly into caboose-led reverse to escape tight pocket
                this.slotPathLen[slot] = 0;
                this.slotPathIdx[slot] = 0;
                dog.walkDir = -1;
                isReversing = true;
                this.slotReverseTimer[slot] = 1.0;
                this.slotStuckTimer[slot] = 0;
              }
            }
          }
        } else {
          this.slotLastProgressX[slot] = dog.lx;
          this.slotLastProgressZ[slot] = dog.lz;
          this.slotStuckTimer[slot] = 0;
        }
      }
    }

    dog.ly = headY;
    dog.gaitPhase = advanceDisplacementCoupledGaitPhase(
      dog.gaitPhase,
      isStunned ? 0 : planarDisp,
      dt,
      !isStunned && Number.isFinite(toGoalDist) && toGoalDist > 0.05 ? _GAIT_OPTS_WALK : _GAIT_OPTS_IDLE
    );

    // Solve QuadrupedGaitSolver elastic PBD spine in-place (zero allocations)
    if (!isReversing) {
      view.x[0] = dog.lx;
      view.y[0] = headY;
      view.z[0] = dog.lz;
      view.yaw[0] = dog.yaw;
    }
    for (let i = 0; i < nodeCount; i++) {
      view.supportY[i] =
        i === 0
          ? headSupportY
          : this.computeNodeClimbSupportY(dog.id, view.x[i], view.z[i], Math.max(0, view.y[i]), ctx);
    }

    const canDeferSpine =
      deferSpineToWorker &&
      CapytorioSausageDogSystem.isSurfaceSpineState(dog.state) &&
      !isReversing &&
      !isStunned &&
      dt <= 0.05 &&
      this.slotFarLod[slot] === 0 &&
      this.slotWorkerSeeded[slot] === 1 &&
      prevNodeCount === nodeCount;

    if (canDeferSpine) {
      this.slotWorkerDeferredSpine[slot] = 1;
    } else {
      solveBidirectionalSpinePass(
        view.x,
        view.z,
        view.yaw,
        nodeCount,
        isReversing,
        SANE_SEGMENT_SPACING,
        SANE_HERO_LINK_DIST,
        SANE_CABOOSE_LINK_DIST,
        SAUSAGE_DOG_MAX_BEND_RAD,
        !isReversing,
        SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE,
        SAUSAGE_DOG_MIN_COMPRESSION_RATIO,
        SAUSAGE_DOG_MAX_STRETCH_RATIO,
        SAUSAGE_DOG_MAX_ANGLE_PULL_M
      );
      if (isReversing) {
        dog.lx = view.x[0];
        dog.lz = view.z[0];
        dog.yaw = view.yaw[0];
      }
      solveSpineVerticalCoupling(
        view.x,
        view.y,
        view.z,
        view.supportY,
        nodeCount,
        isReversing,
        dt,
        SANE_SEGMENT_SPACING,
        SANE_HERO_LINK_DIST,
        SANE_CABOOSE_LINK_DIST
      );

      // Post-PBD solid & water push-out guarantees NO spine node intrudes into walls, gates, machines, or water
      this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nodeCount, ctx);
    }

    // Belt, tunnel, splitter, snacking & hop-nip interactions (suppressed when paused, retreating, or stunned)
    const headGx = Math.round(dog.lx / DOG_TILE_SIZE);
    const headGz = Math.round(dog.lz / DOG_TILE_SIZE);

    if (!paused && !isRetreating && !isStunned) {
      const headBeltInfo = ctx.getBeltTileInfo(headGx, headGz);

      // 1) Playful Underground Belt suction (reuses preallocated slotTransitPool — zero alloc)
      if (
        headBeltInfo &&
        headBeltInfo.kind === 'tunnel' &&
        this.slotTunnelCooldown[slot] <= 0
      ) {
        const dirIdx = (headBeltInfo.dir & 3) as CapytorioDirection;
        const fdx = DOG_DIR_DX[dirIdx];
        const fdz = DOG_DIR_DZ[dirIdx];
        const dot = Math.sin(dog.yaw) * fdx + Math.cos(dog.yaw) * fdz;
        const variantId: CapytorioItemId = resolveUndergroundVariantItemId(headBeltInfo.variantItemId);
        const exit = ctx.findPairedTunnelExit(headGx, headGz, headBeltInfo.dir, variantId);
        if (exit && dot >= -0.35) {
          const spanMeters = Math.max(
            DOG_TILE_SIZE,
            Math.hypot(exit.gx - headGx, exit.gz - headGz) * DOG_TILE_SIZE
          );
          const transit = this.slotTransitPool[slot];
          transit.entryMachineId = headBeltInfo.machineId;
          transit.exitMachineId = exit.machineId;
          transit.entryGx = headGx;
          transit.entryGz = headGz;
          transit.exitGx = exit.gx;
          transit.exitGz = exit.gz;
          transit.dir = headBeltInfo.dir;
          transit.variantItemId = variantId;
          transit.speedMetersPerSec = Math.max(
            1.0,
            exit.speedMetersPerSec || headBeltInfo.beltSpeedMetersPerSec || 4.125
          );
          transit.progressMeters = 0;
          transit.totalSpanMeters = spanMeters;
          dog.undergroundTransit = transit;
          dog.state = 'underground';
          this.slotPathLen[slot] = 0;
          this.enforceSurfaceSolidMachinePushOut(dog, slot, this.getDogNodeCount(dog), ctx);
          ctx.onDogTunnelWhoosh?.(dog.lx, dog.lz);
          return false;
        }
      }

      // 2) Playful 2x1 Splitter chute squeeze-through
      if (
        headBeltInfo &&
        headBeltInfo.kind === 'splitter' &&
        this.slotSplitterCooldown[slot] <= 0
      ) {
        const outTile = ctx.resolveSplitterOutputTile(headBeltInfo.machineId);
        if (outTile) {
          const outDir = (outTile.dir & 3) as CapytorioDirection;
          const odx = DOG_DIR_DX[outDir];
          const odz = DOG_DIR_DZ[outDir];
          this.slotSplitterOutTileGx[slot] = outTile.gx;
          this.slotSplitterOutTileGz[slot] = outTile.gz;
          this.slotSplitterOutLx[slot] = (outTile.gx + odx * 0.75) * DOG_TILE_SIZE;
          this.slotSplitterOutLz[slot] = (outTile.gz + odz * 0.75) * DOG_TILE_SIZE;
          this.slotSplitterOutYaw[slot] = Math.atan2(odx, odz);
          dog.state = 'splitter';
          dog.splitterExitTimerSec = SAUSAGE_DOG_SPLITTER_DURATION_SEC;
          this.slotPathLen[slot] = 0;
          this.enforceSurfaceSolidMachinePushOut(dog, slot, this.getDogNodeCount(dog), ctx);
          ctx.onDogTunnelWhoosh?.(dog.lx, dog.lz);
          return false;
        }
      }

      // 3) Belt & ground item snacking -> linear Snake-like PBD spine growth
      // Living Bio-World: tamed bandana dogs never raid belts, and eating fallen ripe fruit
      // recharges stamina and grows bodySegments with NO hard length cap!
      const effectiveMaxSegments = Math.max(
        dog.naturalSegments,
        Math.min(dog.maxSegments, this.maxDogLength)
      );
      const maxStolen = Math.max(0, effectiveMaxSegments - dog.naturalSegments);
      if (this.slotSnackCooldown[slot] <= 0 && !dog.isTamed && dog.stolenItems.length < maxStolen) {
        const stolen = ctx.tryStealBeltOrSpilledItemAt(headGx, headGz);
        if (stolen) {
          const prevGrowNodes = this.getDogNodeCount(dog);
          const isFruit =
            stolen === 'orange' ||
            (stolen as string) === 'yuzu_melon' ||
            (stolen as string) === 'lotus_nut';
          dog.stolenItems.push(stolen);
          if (isFruit) {
            dog.stamina01 = Math.min(1.0, (dog.stamina01 ?? 0.65) + 0.35);
            // Unbounded length growth when eating fallen ripe fruit!
            dog.bodySegments += 1;
            dog.maxSegments = Math.max(dog.maxSegments, dog.bodySegments);
            ctx.onDogFruitCrunch?.(dog.lx, dog.lz);
          } else {
            dog.bodySegments = Math.max(
              dog.bodySegments,
              Math.min(dog.maxSegments, dog.naturalSegments + dog.stolenItems.length)
            );
          }
          const nextNodeCount = this.getDogNodeCount(dog);
          if (nextNodeCount > prevGrowNodes) {
            this.appendSpineTailNodes(slot, prevGrowNodes, nextNodeCount);
            solveBidirectionalSpinePass(
              view.x,
              view.z,
              view.yaw,
              nextNodeCount,
              false,
              SANE_SEGMENT_SPACING,
              SANE_HERO_LINK_DIST,
              SANE_CABOOSE_LINK_DIST,
              SAUSAGE_DOG_MAX_BEND_RAD,
              true,
              SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE,
              SAUSAGE_DOG_MIN_COMPRESSION_RATIO,
              SAUSAGE_DOG_MAX_STRETCH_RATIO,
              SAUSAGE_DOG_MAX_ANGLE_PULL_M
            );
            this.enforcePostPbdSolidAndWaterPushOut(dog, slot, nextNodeCount, ctx);
            this.slotWorkerSeeded[slot] = 0;
            this.slotWorkerDeferredSpine[slot] = 0;
          }
          this.slotSnackCooldown[slot] = SAUSAGE_DOG_SNACK_COOLDOWN_SEC;
          this.slotTargetCooldown[slot] = 0;
          dog.state = !isFruit && dog.stolenItems.length >= maxStolen ? 'retreating' : 'snacking';
          if (dog.state === 'retreating') {
            this.slotPathLen[slot] = 0;
          }
          ctx.onDogYip?.(dog.lx, dog.lz);
        } else if (dog.state === 'snacking') {
          dog.state = 'raiding';
        }
      }

      // 4) Playful Capybara hop-nip (zero harm, 4.5s cooldown)
      if (!ctx.heroInVehicle && (dog.nipCooldownSec ?? 0) <= 0) {
        const distHero = Math.hypot(dog.lx - safeHeroLx, dog.lz - safeHeroLz);
        if (Number.isFinite(distHero) && distHero <= SAUSAGE_DOG_HOP_NIP_RANGE_METERS) {
          dog.nipCooldownSec = SAUSAGE_DOG_HOP_NIP_COOLDOWN_SEC;
          ctx.onDogHopNipHero?.(dog.id, dog.lx, dog.lz);
          ctx.onDogYip?.(dog.lx, dog.lz);
        }
      }
    }

    // 5) Register all regular belt tiles physically occupied by this dog's surface spine
    // (suppressed while paused / Peaceful / Autopilot tutorial so retreating dogs never jam belts)
    const finalNodeCount = this.getDogNodeCount(dog);
    view.nodeCount = finalNodeCount;
    if (!paused) {
      this.registerDogBeltJam(slot, finalNodeCount, ctx);
    }

    return false;
  }

  /** Adds every regular belt tile under this dog's surface spine to the per-tick belt-jam registry. */
  private registerDogBeltJam(slot: number, nodeCount: number, ctx: CapytorioDogStepContext): void {
    const view = this.slotSpineViews[slot];
    for (let i = 0; i < nodeCount; i++) {
      if (view.y[i] <= -0.35) continue;
      const ngx = Math.round(view.x[i] / DOG_TILE_SIZE);
      const ngz = Math.round(view.z[i] / DOG_TILE_SIZE);
      const bInfo = ctx.getBeltTileInfo(ngx, ngz);
      if (bInfo && bInfo.kind === 'belt') {
        this.beltJamPacked.add(packCoords(ngx, ngz));
      }
    }
  }

  public applyTurretDamage(
    dogId: number,
    rawDamage: number,
    damageType: CapytorioDamageType,
    ctx: Pick<CapytorioDogStepContext, 'spawnProtectedRecoveryItem' | 'onDogYip' | 'onDogBoopPop'>
  ): CapytorioDogTurretDamageResult {
    const dog = this.findDogById(dogId);
    if (
      !dog ||
      dog.state === 'underground' ||
      dog.state === 'sleeping' ||
      dog.state === 'retreating' ||
      dog.state === 'entering_kennel'
    ) {
      return {
        hit: false,
        appliedDamage: 0,
        poppedItems: [],
        enteredRetreat: false,
        remainingSegments: dog ? dog.bodySegments : 0,
      };
    }

    const appliedDamage = computeFactorioAppliedDamage(rawDamage, damageType, dog.tier);
    if (damageType === 'electric') {
      dog.electricSlowSec = Math.max(dog.electricSlowSec ?? 0, 2.0);
    }
    const out = computeNonLethalSegmentOutcome(
      dog.bodySegments,
      dog.naturalSegments,
      dog.maxSegments,
      dog.stolenItems.length,
      dog.segmentHp,
      dog.damageAccum,
      appliedDamage,
      _segmentOutcomeScratch
    );

    const poppedItems: CapytorioItemId[] = [];
    const slot = this.dogSlotById.get(dog.id);
    const view = slot !== undefined ? this.slotSpineViews[slot] : null;

    for (let p = 0; p < out.poppedCount; p++) {
      const item = dog.stolenItems.pop();
      if (!item) break;
      const dropNodeIdx = view ? Math.max(0, Math.min(view.nodeCount - 1, dog.stolenItems.length + 1)) : 0;
      const dropLx = view ? view.x[dropNodeIdx] : dog.lx;
      const dropLz = view ? view.z[dropNodeIdx] : dog.lz;
      ctx.spawnProtectedRecoveryItem(item, dropLx, dropLz);
      poppedItems.push(item);
      this.totalItemsPopped++;
    }

    dog.bodySegments = out.nextBodySegments;
    dog.damageAccum = out.nextDamageAccum;
    if (view) {
      const nextNodes = this.getDogNodeCount(dog);
      if (view.nodeCount !== nextNodes && slot !== undefined) {
        this.slotWorkerSeeded[slot] = 0;
        this.slotWorkerDeferredSpine[slot] = 0;
      }
      view.nodeCount = nextNodes;
    }

    if (out.enteredRetreat) {
      dog.state = 'retreating';
      dog.stunSec = 0;
      if (slot !== undefined) {
        this.slotPathLen[slot] = 0;
        this.slotPathIdx[slot] = 0;
      }
      this.totalDogsShooed++;
      ctx.onDogYip?.(dog.lx, dog.lz);
    } else if (appliedDamage > 0) {
      dog.stunSec = Math.max(dog.stunSec ?? 0, SAUSAGE_DOG_HIT_STUN_SEC);
      dog.walkDir = 1;
      if (slot !== undefined) {
        this.slotReverseTimer[slot] = 0;
        this.slotStuckTimer[slot] = 0;
      }
    }

    if (poppedItems.length > 0) {
      ctx.onDogBoopPop?.(dog.lx, dog.lz, poppedItems.length);
      this.recordTurretVfx('boop', dog.lx, 0.55, dog.lz, dog.lx, 0.55, dog.lz, 0.35, 0xfbbf24, 1.0);
    }

    return {
      hit: true,
      appliedDamage,
      poppedItems,
      enteredRetreat: out.enteredRetreat,
      remainingSegments: dog.bodySegments,
    };
  }

  public getNearestDogForBoop(
    heroLx: number,
    heroLz: number,
    maxRangeTiles: number = SAUSAGE_DOG_BOOP_RANGE_TILES,
    out?: { dogId: number; distTiles: number; lx: number; lz: number },
    attackingOnly: boolean = false
  ): { dogId: number; distTiles: number; lx: number; lz: number } | null {
    if (!Number.isFinite(heroLx) || !Number.isFinite(heroLz)) return null;
    if (attackingOnly && this.peacefulMode) return null;
    const safeRange = Number.isFinite(maxRangeTiles) ? Math.max(0.5, maxRangeTiles) : SAUSAGE_DOG_BOOP_RANGE_TILES;
    const maxMeters = safeRange * DOG_TILE_SIZE;
    let bestActiveDog: CapytorioSausageDogState | null = null;
    let bestActiveDist = Infinity;
    let bestFallbackDog: CapytorioSausageDogState | null = null;
    let bestFallbackDist = Infinity;

    for (let i = 0; i < this.dogs.length; i++) {
      const dog = this.dogs[i];
      if (
        dog.state === 'underground' ||
        dog.state === 'sleeping' ||
        dog.state === 'entering_kennel'
      ) {
        continue;
      }
      if (
        attackingOnly &&
        dog.state !== 'raiding' &&
        dog.state !== 'snacking' &&
        dog.state !== 'splitter'
      ) {
        continue;
      }
      const d = this.computeMinDistToDogMeters(dog, heroLx, heroLz);
      if (d > maxMeters) continue;
      const needsBoop = dog.state !== 'retreating' || dog.stolenItems.length > 0;
      if (needsBoop && d < bestActiveDist) {
        bestActiveDist = d;
        bestActiveDog = dog;
      }
      if (d < bestFallbackDist) {
        bestFallbackDist = d;
        bestFallbackDog = dog;
      }
    }

    const bestDog = bestActiveDog ?? bestFallbackDog;
    const bestDistMeters = bestActiveDog ? bestActiveDist : bestFallbackDist;
    if (!bestDog) return null;
    if (out) {
      out.dogId = bestDog.id;
      out.distTiles = bestDistMeters / DOG_TILE_SIZE;
      out.lx = bestDog.lx;
      out.lz = bestDog.lz;
      return out;
    }
    return {
      dogId: bestDog.id,
      distTiles: bestDistMeters / DOG_TILE_SIZE,
      lx: bestDog.lx,
      lz: bestDog.lz,
    };
  }

  public applyOnFootBoopShoo(
    heroLx: number,
    heroLz: number,
    targetDogId: number | null,
    ctx: Pick<CapytorioDogStepContext, 'spawnProtectedRecoveryItem' | 'onDogYip' | 'onDogBoopPop'>
  ): CapytorioDogBoopResult {
    if (!Number.isFinite(heroLx) || !Number.isFinite(heroLz)) {
      return {
        booped: false,
        dogId: null,
        poppedItems: [],
        sentRetreating: false,
      };
    }

    const maxRangeMeters = SAUSAGE_DOG_BOOP_RANGE_TILES * DOG_TILE_SIZE;
    let targetDog: CapytorioSausageDogState | null = null;

    if (targetDogId !== null) {
      const candidate = this.findDogById(targetDogId);
      if (
        candidate &&
        candidate.state !== 'underground' &&
        candidate.state !== 'sleeping' &&
        candidate.state !== 'entering_kennel' &&
        this.computeMinDistToDogMeters(candidate, heroLx, heroLz) <= maxRangeMeters
      ) {
        targetDog = candidate;
      }
    } else {
      // Prioritize un-shooed or item-carrying raiders first so holding Boop sweeps through
      // every nearby Sausage Dog; once all nearby dogs are retreating, cycle round-robin across
      // all nearby dogs rather than repeatedly booping the exact same pup.
      let bestActive: CapytorioSausageDogState | null = null;
      let bestActiveDist = Infinity;
      let bestOther: CapytorioSausageDogState | null = null;
      let bestOtherDist = Infinity;
      let bestAny: CapytorioSausageDogState | null = null;
      let bestAnyDist = Infinity;
      for (let i = 0; i < this.dogs.length; i++) {
        const candidate = this.dogs[i];
        if (
          candidate.state === 'underground' ||
          candidate.state === 'sleeping' ||
          candidate.state === 'entering_kennel'
        ) {
          continue;
        }
        const dist = this.computeMinDistToDogMeters(candidate, heroLx, heroLz);
        if (dist > maxRangeMeters) continue;
        const needsBoop = candidate.state !== 'retreating' || candidate.stolenItems.length > 0;
        if (needsBoop && dist < bestActiveDist) {
          bestActiveDist = dist;
          bestActive = candidate;
        }
        if (candidate.id !== this.lastBoopedDogId && dist < bestOtherDist) {
          bestOtherDist = dist;
          bestOther = candidate;
        }
        if (dist < bestAnyDist) {
          bestAnyDist = dist;
          bestAny = candidate;
        }
      }
      targetDog = bestActive ?? bestOther ?? bestAny;
    }

    if (!targetDog) {
      return {
        booped: false,
        dogId: null,
        poppedItems: [],
        sentRetreating: false,
      };
    }
    this.lastBoopedDogId = targetDog.id;

    const poppedItems: CapytorioItemId[] = [];
    const slot = this.dogSlotById.get(targetDog.id);
    const view = slot !== undefined ? this.slotSpineViews[slot] : null;

    if (targetDog.stolenItems.length > 0) {
      const toPop = Math.min(targetDog.stolenItems.length, targetDog.stolenItems.length >= 2 ? 2 : 1);
      for (let p = 0; p < toPop; p++) {
        const item = targetDog.stolenItems.pop();
        if (!item) break;
        const dropIdx = view ? Math.max(0, Math.min(view.nodeCount - 1, targetDog.stolenItems.length + 1)) : 0;
        const dropLx = view ? view.x[dropIdx] : targetDog.lx;
        const dropLz = view ? view.z[dropIdx] : targetDog.lz;
        ctx.spawnProtectedRecoveryItem(item, dropLx, dropLz);
        poppedItems.push(item);
        this.totalItemsPopped++;
      }
      targetDog.bodySegments = Math.max(
        1,
        Math.min(targetDog.maxSegments, targetDog.naturalSegments + targetDog.stolenItems.length)
      );
      targetDog.damageAccum = 0;
      if (view) {
        const nextNodes = this.getDogNodeCount(targetDog);
        if (view.nodeCount !== nextNodes && slot !== undefined) {
          this.slotWorkerSeeded[slot] = 0;
          this.slotWorkerDeferredSpine[slot] = 0;
        }
        view.nodeCount = nextNodes;
      }
    }

    let sentRetreating = false;
    if (
      targetDog.stolenItems.length === 0 &&
      targetDog.bodySegments <= Math.max(1, targetDog.naturalSegments)
    ) {
      if (targetDog.state !== 'retreating') {
        targetDog.state = 'retreating';
        this.totalDogsShooed++;
      }
      targetDog.stunSec = 0;
      if (slot !== undefined) {
        this.slotPathLen[slot] = 0;
        this.slotPathIdx[slot] = 0;
      }
      sentRetreating = true;
    } else {
      targetDog.stunSec = Math.max(targetDog.stunSec ?? 0, SAUSAGE_DOG_HIT_STUN_SEC);
      targetDog.walkDir = 1;
      if (slot !== undefined) {
        this.slotReverseTimer[slot] = 0;
        this.slotStuckTimer[slot] = 0;
      }
    }

    this.recordTurretVfx(
      'boop',
      targetDog.lx,
      0.6,
      targetDog.lz,
      targetDog.lx,
      0.6,
      targetDog.lz,
      0.42,
      0xf472b6,
      1.25
    );
    if (poppedItems.length > 0) {
      ctx.onDogBoopPop?.(targetDog.lx, targetDog.lz, poppedItems.length);
    }
    ctx.onDogYip?.(targetDog.lx, targetDog.lz);

    return {
      booped: true,
      dogId: targetDog.id,
      poppedItems,
      sentRetreating,
    };
  }

  public serialize(): CapytorioSausageDogsSerializedData {
    const kennelsOut: CapytorioSausageDogKennelState[] = this.kennels.map((k) => {
      const cleanStorage: Partial<Record<CapytorioItemId, number>> = {};
      if (k.storage) {
        for (const key in k.storage) {
          const qty = k.storage[key as CapytorioItemId];
          if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
            cleanStorage[key as CapytorioItemId] = Math.floor(qty);
          }
        }
      }
      return {
        id: k.id,
        gx: k.gx,
        gz: k.gz,
        factionId: k.factionId,
        cooldownSec: Math.round(k.cooldownSec * 100) / 100,
        activeDogIds: k.activeDogIds.slice(),
        sleeping: k.sleeping,
        storage: cleanStorage,
        ...(typeof k.absorbedPollution === 'number' &&
        Number.isFinite(k.absorbedPollution) &&
        k.absorbedPollution > 0
          ? { absorbedPollution: Math.round(k.absorbedPollution * 100) / 100 }
          : {}),
      };
    });

    const dogsOut: CapytorioSausageDogState[] = this.dogs.map((d) => {
      const slot = this.dogSlotById.get(d.id);
      const view = slot !== undefined ? this.slotSpineViews[slot] : null;
      const nodeCount = this.getDogNodeCount(d);
      const spineCoords: number[] = [];
      if (view) {
        for (let i = 0; i < nodeCount; i++) {
          spineCoords.push(Math.round(view.x[i] * 1000) / 1000);
          spineCoords.push(Math.round(view.z[i] * 1000) / 1000);
        }
      }
      return {
        id: d.id,
        kennelId: d.kennelId,
        prototypeId: d.prototypeId,
        tier: d.tier,
        state: d.state,
        lx: Math.round(d.lx * 1000) / 1000,
        ly: Math.round(d.ly * 1000) / 1000,
        lz: Math.round(d.lz * 1000) / 1000,
        yaw: Math.round(d.yaw * 10000) / 10000,
        gaitPhase: Math.round(d.gaitPhase * 10000) / 10000,
        naturalSegments: d.naturalSegments,
        maxSegments: d.maxSegments,
        bodySegments: d.bodySegments,
        segmentHp: d.segmentHp,
        damageAccum: Math.round(d.damageAccum * 1000) / 1000,
        stolenItems: d.stolenItems.slice(),
        spineCoords,
        undergroundTransit: d.undergroundTransit ? { ...d.undergroundTransit } : null,
        splitterExitTimerSec: d.splitterExitTimerSec ?? 0,
        nipCooldownSec: d.nipCooldownSec ?? 0,
        retreatTimerSec: d.retreatTimerSec ?? 0,
        ...(d.kennelEntryProgress && d.kennelEntryProgress > 0
          ? { kennelEntryProgress: Math.round(d.kennelEntryProgress * 1000) / 1000 }
          : {}),
      };
    });

    return {
      kennels: kennelsOut,
      dogs: dogsOut,
      activityScore: Math.round(this.activityScore * 100) / 100,
      evolutionFactor: Math.round(this.evolutionFactor * 10000) / 10000,
      peacefulMode: this.peacefulMode,
      maxDogLength: this.maxDogLength,
      totalItemsPopped: this.totalItemsPopped,
      totalDogsShooed: this.totalDogsShooed,
      nextDogId: this.nextDogId,
      nextKennelId: this.nextKennelId,
    };
  }

  public hydrate(data: CapytorioSausageDogsSerializedData | null | undefined): void {
    this.reset();
    if (!data || typeof data !== 'object') return;

    this.activityScore = Math.max(0, clampFinite(data.activityScore, 0));
    this.evolutionFactor = Number.isFinite(data.evolutionFactor)
      ? Math.max(0, Math.min(1, data.evolutionFactor))
      : computeEvolutionFactor(this.activityScore);
    this.evolutionTier = computeEvolutionTier(this.evolutionFactor);
    this.peacefulMode = Boolean(data.peacefulMode);
    this.maxDogLength = sanitizeSausageDogMaxLength(data.maxDogLength);
    this.totalItemsPopped = Math.max(0, Math.floor(clampFinite(data.totalItemsPopped ?? 0, 0)));
    this.totalDogsShooed = Math.max(0, Math.floor(clampFinite(data.totalDogsShooed ?? 0, 0)));

    let maxKennelId = 0;
    const kennelIdRemap = new Map<number, number>();
    const rawKennelActiveDogIds: number[][] = [];
    if (Array.isArray(data.kennels)) {
      const reservedKennelIds = new Set<number>();
      for (let i = 0; i < data.kennels.length; i++) {
        const raw = data.kennels[i];
        if (!raw || typeof raw !== 'object') continue;
        if (typeof raw.id === 'number' && Number.isFinite(raw.id)) {
          const floored = Math.floor(raw.id);
          if (floored >= 1 && floored <= MAX_HYDRATED_ENTITY_ID) {
            reservedKennelIds.add(floored);
          }
        }
      }

      const seenKennelIds = new Set<number>();
      const seenRawHostileKennelIds = new Set<number>();
      let nextCompactKennelId = 1;
      for (let i = 0; i < data.kennels.length && this.kennels.length < MAX_SAUSAGE_DOG_KENNELS; i++) {
        const raw = data.kennels[i];
        if (!raw || typeof raw !== 'object') continue;
        let id: number;
        if (typeof raw.id === 'number' && Number.isFinite(raw.id)) {
          const floored = Math.floor(raw.id);
          if (floored >= 1 && floored <= MAX_HYDRATED_ENTITY_ID) {
            id = floored;
            if (seenKennelIds.has(id)) continue;
          } else if (floored > MAX_HYDRATED_ENTITY_ID) {
            if (seenRawHostileKennelIds.has(floored)) continue;
            seenRawHostileKennelIds.add(floored);
            while (reservedKennelIds.has(nextCompactKennelId) || seenKennelIds.has(nextCompactKennelId)) {
              nextCompactKennelId++;
            }
            id = nextCompactKennelId++;
            kennelIdRemap.set(floored, id);
          } else {
            while (reservedKennelIds.has(nextCompactKennelId) || seenKennelIds.has(nextCompactKennelId)) {
              nextCompactKennelId++;
            }
            id = nextCompactKennelId++;
          }
        } else {
          while (reservedKennelIds.has(nextCompactKennelId) || seenKennelIds.has(nextCompactKennelId)) {
            nextCompactKennelId++;
          }
          id = nextCompactKennelId++;
        }
        seenKennelIds.add(id);
        if (id > maxKennelId) maxKennelId = id;
        rawKennelActiveDogIds.push(
          Array.isArray(raw.activeDogIds)
            ? raw.activeDogIds.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
            : []
        );
        const sanitizedStorage: Partial<Record<CapytorioItemId, number>> = {};
        if (raw.storage && typeof raw.storage === 'object' && !Array.isArray(raw.storage)) {
          for (const [kItem, kQty] of Object.entries(raw.storage)) {
            if (
              typeof kItem === 'string' &&
              kItem.length > 0 &&
              typeof kQty === 'number' &&
              Number.isFinite(kQty) &&
              kQty >= 1
            ) {
              sanitizedStorage[kItem as CapytorioItemId] = Math.floor(kQty);
            }
          }
        }
        this.kennels.push({
          id,
          gx: clampTileCoord(raw.gx, 100),
          gz: clampTileCoord(raw.gz, 0),
          factionId: typeof raw.factionId === 'string' && raw.factionId ? raw.factionId : 'capys_world-meadow',
          cooldownSec: Math.max(0, clampFinite(raw.cooldownSec, 0)),
          activeDogIds: [],
          sleeping: Boolean(raw.sleeping) || isKennelChestFullByCount(getKennelStoredItemTotal(sanitizedStorage)),
          storage: sanitizedStorage,
          ...(typeof raw.absorbedPollution === 'number' &&
          Number.isFinite(raw.absorbedPollution) &&
          raw.absorbedPollution > 0
            ? { absorbedPollution: Math.min(10_000, raw.absorbedPollution) }
            : {}),
        });
      }
      if (this.kennels.length > 0) {
        this.initialRingDiscovered = true;
      }
      this.kennelSpatialGridDirty = true;
    }

    let maxDogId = 0;
    const dogIdRemap = new Map<number, number>();
    if (Array.isArray(data.dogs)) {
      const reservedDogIds = new Set<number>();
      for (let i = 0; i < data.dogs.length; i++) {
        const raw = data.dogs[i];
        if (!raw || typeof raw !== 'object') continue;
        if (typeof raw.id === 'number' && Number.isFinite(raw.id)) {
          const floored = Math.floor(raw.id);
          if (floored >= 1 && floored <= MAX_HYDRATED_ENTITY_ID) {
            reservedDogIds.add(floored);
          }
        }
      }

      const seenDogIds = new Set<number>();
      const seenRawHostileDogIds = new Set<number>();
      let nextCompactDogId = 1;
      for (let i = 0; i < data.dogs.length && this.dogs.length < MAX_SAUSAGE_DOGS; i++) {
        const raw = data.dogs[i];
        if (!raw || typeof raw !== 'object') continue;
        let id: number;
        let hostileRawId: number | null = null;
        let usedCompactId = false;
        if (typeof raw.id === 'number' && Number.isFinite(raw.id)) {
          const floored = Math.floor(raw.id);
          if (floored >= 1 && floored <= MAX_HYDRATED_ENTITY_ID) {
            id = floored;
            if (seenDogIds.has(id)) continue;
          } else if (floored > MAX_HYDRATED_ENTITY_ID) {
            if (seenRawHostileDogIds.has(floored)) continue;
            hostileRawId = floored;
            while (reservedDogIds.has(nextCompactDogId) || seenDogIds.has(nextCompactDogId)) {
              nextCompactDogId++;
            }
            id = nextCompactDogId;
            usedCompactId = true;
          } else {
            while (reservedDogIds.has(nextCompactDogId) || seenDogIds.has(nextCompactDogId)) {
              nextCompactDogId++;
            }
            id = nextCompactDogId;
            usedCompactId = true;
          }
        } else {
          while (reservedDogIds.has(nextCompactDogId) || seenDogIds.has(nextCompactDogId)) {
            nextCompactDogId++;
          }
          id = nextCompactDogId;
          usedCompactId = true;
        }

        const slot = this.allocateSlot();
        if (slot < 0) break;
        if (hostileRawId !== null) {
          seenRawHostileDogIds.add(hostileRawId);
          dogIdRemap.set(hostileRawId, id);
        }
        if (usedCompactId) {
          nextCompactDogId = id + 1;
        }
        seenDogIds.add(id);
        if (id > maxDogId) maxDogId = id;

        const tier: CapytorioSausageDogEvolutionTier =
          raw.tier === 'medium' || raw.tier === 'big' || raw.tier === 'behemoth' ? raw.tier : 'small';
        const tierStats = getEvolutionTierStats(tier);
        const naturalSegments = Math.max(
          1,
          Math.min(MAX_SPINE_NODES - 1, Math.floor(clampFinite(raw.naturalSegments, tierStats.naturalSegments)))
        );
        const maxSegments = Math.max(
          naturalSegments,
          Math.min(MAX_SPINE_NODES - 1, Math.floor(clampFinite(raw.maxSegments, this.maxDogLength)))
        );
        const maxStolen = Math.max(0, maxSegments - naturalSegments);
        const filteredStolen: CapytorioItemId[] = Array.isArray(raw.stolenItems)
          ? raw.stolenItems.filter((item): item is string => typeof item === 'string' && item.length > 0)
          : [];
        const stolenItems: CapytorioItemId[] =
          filteredStolen.length > maxStolen ? filteredStolen.slice(0, maxStolen) : filteredStolen;
        const bodySegments = Math.max(1, Math.min(maxSegments, naturalSegments + stolenItems.length));

        const rawValidState: CapytorioSausageDogBehaviorState =
          raw.state === 'raiding' ||
          raw.state === 'snacking' ||
          raw.state === 'underground' ||
          raw.state === 'splitter' ||
          raw.state === 'retreating' ||
          raw.state === 'entering_kennel' ||
          raw.state === 'sleeping'
            ? raw.state
            : 'raiding';
        let validState: CapytorioSausageDogBehaviorState =
          rawValidState === 'splitter' ? 'raiding' : rawValidState;

        const sanitizedTransit =
          validState === 'underground' ? sanitizeUndergroundTransit(raw.undergroundTransit) : null;
        let pooledTransit: CapytorioSausageDogUndergroundTransitState | null = null;
        if (sanitizedTransit) {
          const poolEntry = this.slotTransitPool[slot];
          poolEntry.entryMachineId = sanitizedTransit.entryMachineId;
          poolEntry.exitMachineId = sanitizedTransit.exitMachineId;
          poolEntry.entryGx = sanitizedTransit.entryGx;
          poolEntry.entryGz = sanitizedTransit.entryGz;
          poolEntry.exitGx = sanitizedTransit.exitGx;
          poolEntry.exitGz = sanitizedTransit.exitGz;
          poolEntry.dir = sanitizedTransit.dir;
          poolEntry.variantItemId = sanitizedTransit.variantItemId;
          poolEntry.speedMetersPerSec = sanitizedTransit.speedMetersPerSec;
          poolEntry.progressMeters = sanitizedTransit.progressMeters;
          poolEntry.totalSpanMeters = sanitizedTransit.totalSpanMeters;
          pooledTransit = poolEntry;
        } else if (validState === 'underground') {
          validState = 'raiding';
        }

        const safeLx = clampWorldCoord(raw.lx, 0);
        const safeLz = clampWorldCoord(raw.lz, 0);
        const safeLy =
          validState === 'underground' || validState === 'entering_kennel'
            ? Math.max(-2, Math.min(2, clampFinite(raw.ly, -0.9)))
            : 0;
        const safeYaw = normalizeSignedAngle(clampFinite(raw.yaw, 0));

        let mappedKennelId = 0;
        if (typeof raw.kennelId === 'number' && Number.isFinite(raw.kennelId)) {
          const flooredKennelId = Math.floor(raw.kennelId);
          if (flooredKennelId > MAX_HYDRATED_ENTITY_ID) {
            mappedKennelId = kennelIdRemap.get(flooredKennelId) ?? 0;
          } else if (flooredKennelId >= 1) {
            mappedKennelId = flooredKennelId;
          }
        }

        const dog: CapytorioSausageDogState = {
          id,
          kennelId: mappedKennelId,
          prototypeId:
            typeof raw.prototypeId === 'string' && raw.prototypeId
              ? raw.prototypeId
              : CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
          tier,
          state: validState,
          lx: safeLx,
          ly: safeLy,
          lz: safeLz,
          yaw: safeYaw,
          gaitPhase: clampWorldCoord(raw.gaitPhase, 0),
          naturalSegments,
          maxSegments,
          bodySegments,
          segmentHp: Math.max(1, clampFinite(raw.segmentHp, tierStats.segmentHp)),
          damageAccum: Math.max(0, clampFinite(raw.damageAccum, 0)),
          stolenItems,
          undergroundTransit: pooledTransit,
          splitterExitTimerSec: 0,
          nipCooldownSec: Math.max(0, clampFinite(raw.nipCooldownSec ?? 0, 0)),
          retreatTimerSec: Math.max(0, clampFinite(raw.retreatTimerSec ?? 0, 0)),
          kennelEntryProgress: Math.max(0, clampFinite(raw.kennelEntryProgress ?? 0, 0)),
        };

        this.dogs.push(dog);
        this.dogSlotById.set(dog.id, slot);
        this.slotDogs[slot] = dog;
        this.slotSnackCooldown[slot] = 0;
        this.slotTunnelCooldown[slot] = 0;
        this.slotSplitterCooldown[slot] = 0;
        this.slotSplitterOutLx[slot] = dog.lx;
        this.slotSplitterOutLz[slot] = dog.lz;
        this.slotSplitterOutYaw[slot] = dog.yaw;
        this.slotSplitterOutTileGx[slot] = Math.round(dog.lx / DOG_TILE_SIZE);
        this.slotSplitterOutTileGz[slot] = Math.round(dog.lz / DOG_TILE_SIZE);
        this.slotWanderAngle[slot] = (id * 1.618) % (Math.PI * 2);
        this.slotHopVel[slot] = 0;
        this.slotStuckTimer[slot] = 0;
        this.slotReverseTimer[slot] = 0;
        this.slotClimbCooldown[slot] = 0;
        this.slotSteerSign[slot] = 0;
        this.slotSteerHoldSec[slot] = 0;
        this.slotFarLod[slot] = 0;
        this.slotLodPendingDt[slot] = 0;
        this.slotLodSkipped[slot] = 0;
        this.slotTargetCooldown[slot] = 0;
        this.slotTargetKind[slot] = 0;
        this.slotLastProgressX[slot] = dog.lx;
        this.slotLastProgressZ[slot] = dog.lz;
        this.resetSlotNavigationState(slot, dog.lx, dog.lz);

        const homeKennel = this.findKennelById(dog.kennelId);
        if (homeKennel) {
          this.slotHomeLx[slot] = kennelCenterLocal(homeKennel.gx);
          this.slotHomeLz[slot] = kennelCenterLocal(homeKennel.gz);
        } else {
          this.slotHomeLx[slot] = (this.getEffectiveSafeRadiusTiles() + 8) * DOG_TILE_SIZE;
          this.slotHomeLz[slot] = 0;
        }

        const nodeCount = this.getDogNodeCount(dog);
        this.initializeStraightSpine(slot, dog.lx, dog.lz, dog.yaw, nodeCount);
        if (Array.isArray(raw.spineCoords) && raw.spineCoords.length >= 4) {
          const view = this.slotSpineViews[slot];
          const pairs = Math.min(nodeCount, Math.floor(raw.spineCoords.length / 2));
          for (let p = 0; p < pairs; p++) {
            const px = raw.spineCoords[p * 2];
            const pz = raw.spineCoords[p * 2 + 1];
            if (Number.isFinite(px) && Number.isFinite(pz)) {
              view.x[p] = clampWorldCoord(px, dog.lx);
              view.z[p] = clampWorldCoord(pz, dog.lz);
              view.y[p] = dog.ly;
            }
          }
          for (let p = 1; p < pairs; p++) {
            const ddx = view.x[p - 1] - view.x[p];
            const ddz = view.z[p - 1] - view.z[p];
            if (ddx * ddx + ddz * ddz > 1e-6) {
              view.yaw[p] = Math.atan2(ddx, ddz);
            }
          }
        }
      }
    }

    // Finalize kennel activeDogIds references using compacted dog IDs
    for (let k = 0; k < this.kennels.length; k++) {
      const rawIds = rawKennelActiveDogIds[k];
      if (!rawIds || rawIds.length === 0) continue;
      const seenActive = new Set<number>();
      const mappedIds: number[] = [];
      for (let j = 0; j < rawIds.length; j++) {
        const rawDogId = rawIds[j];
        const flooredDogId = Math.floor(rawDogId);
        let mappedId: number | null = null;
        if (flooredDogId > MAX_HYDRATED_ENTITY_ID) {
          mappedId = dogIdRemap.get(flooredDogId) ?? null;
        } else if (flooredDogId >= 1) {
          mappedId = flooredDogId;
        }
        if (mappedId !== null && !seenActive.has(mappedId)) {
          seenActive.add(mappedId);
          mappedIds.push(mappedId);
        }
      }
      this.kennels[k].activeDogIds = mappedIds;
    }

    const rawNextKennelId = data.nextKennelId;
    this.nextKennelId =
      typeof rawNextKennelId === 'number' &&
      Number.isFinite(rawNextKennelId) &&
      Math.floor(rawNextKennelId) > maxKennelId &&
      Math.floor(rawNextKennelId) <= MAX_HYDRATED_ENTITY_ID
        ? Math.floor(rawNextKennelId)
        : maxKennelId + 1;

    const rawNextDogId = data.nextDogId;
    this.nextDogId =
      typeof rawNextDogId === 'number' &&
      Number.isFinite(rawNextDogId) &&
      Math.floor(rawNextDogId) > maxDogId &&
      Math.floor(rawNextDogId) <= MAX_HYDRATED_ENTITY_ID
        ? Math.floor(rawNextDogId)
        : maxDogId + 1;

    if (this.peacefulMode || this.autopilotPaused) {
      this.pauseKennelsAndRecallAllDogs();
    }
    this.dogSpatialGridDirty = true;
    this.kennelSpatialGridDirty = true;
  }

  public reset(): void {
    this.dogPhysicsBridge.invalidateGeneration();
    this.slotWorkerSeeded.fill(0);
    this.slotWorkerDeferredSpine.fill(0);
    this.slotPathLen.fill(0);
    this.slotPathIdx.fill(0);
    this.slotPathTopologyRev.fill(-1);
    this.slotPathReplanCooldown.fill(0);
    this.slotProgressAnchorAgeSec.fill(0);
    this.slotUnreachableUntil.fill(0);
    this.slotUnreachableKeys.fill(0);
    this.slotUnreachableCursor.fill(0);
    this.simClockSec = 0;
    this.astarPlansThisTick = 0;
    this.clearRuntimeEntities();
    this.maxDogLength = SAUSAGE_DOG_DEFAULT_MAX_LENGTH;
    this.autopilotPaused = false;
    this.scannedChunks.clear();
    this.scannedFactorioChunks.clear();
    this.pendingFactorioChunks.length = 0;
    this.pendingFactorioChunkCursor = 0;
    this.initialRingDiscovered = false;
    this.lastDiscoveryChunkX = 0x7fffffff;
    this.lastDiscoveryChunkZ = 0x7fffffff;
    this.activityScore = 0;
    this.evolutionFactor = 0;
    this.evolutionTier = 'small';
    this.totalItemsPopped = 0;
    this.totalDogsShooed = 0;
    this.nextDogId = 1;
    this.nextKennelId = 1;
    this.combatPool.reset();
  }

  public getCombatPool(): CapytorioCombatProjectilePoolHandle {
    return this.combatPool;
  }

  public applyDogStatus(
    dogId: number,
    slowdownSec: number,
    stunSec: number,
    repelSec: number
  ): boolean {
    for (let i = 0; i < this.dogs.length; i++) {
      const dog = this.dogs[i];
      if (dog.id !== dogId) continue;
      if (slowdownSec > 0) {
        dog.slowdownSec = Math.max(dog.slowdownSec ?? 0, slowdownSec);
      }
      if (stunSec > 0) {
        dog.stunSec = Math.max(dog.stunSec ?? 0, stunSec);
      }
      if (repelSec > 0) {
        dog.repelSec = Math.max(dog.repelSec ?? 0, repelSec);
        if (dog.state === 'raiding' || dog.state === 'snacking') {
          dog.state = 'retreating';
          dog.retreatTimerSec = 0;
        }
      }
      return true;
    }
    return false;
  }

  public dispose(): void {
    this.dogPhysicsBridge.dispose();
    this.slotWorkerSeeded.fill(0);
    this.slotWorkerDeferredSpine.fill(0);
  }

  public getJammedBeltTileCount(): number {
    return this.beltJamPacked.size;
  }

  public getSnapshot(): CapytorioSausageDogSnapshot {
    let raidingDogCount = 0;
    let retreatingDogCount = 0;
    for (let i = 0; i < this.dogs.length; i++) {
      const st = this.dogs[i].state;
      if (st === 'retreating' || st === 'entering_kennel') retreatingDogCount++;
      else if (st !== 'sleeping') raidingDogCount++;
    }
    let fullKennelCount = 0;
    let totalKennelStoredItems = 0;
    let nearestFullKennelTile: { kennelId: number; gx: number; gz: number; storedTotal: number } | null =
      null;
    for (let i = 0; i < this.kennels.length; i++) {
      const k = this.kennels[i];
      const storedTotal = getKennelStoredItemTotal(k.storage);
      totalKennelStoredItems += storedTotal;
      if (isKennelChestFullByCount(storedTotal)) {
        fullKennelCount++;
        if (!nearestFullKennelTile || storedTotal > nearestFullKennelTile.storedTotal) {
          nearestFullKennelTile = { kennelId: k.id, gx: k.gx, gz: k.gz, storedTotal };
        }
      }
    }
    return {
      kennelCount: this.kennels.length,
      activeDogCount: this.dogs.length,
      raidingDogCount,
      retreatingDogCount,
      jammedBeltTileCount: this.beltJamPacked.size,
      peacefulMode: this.peacefulMode,
      autopilotPaused: this.autopilotPaused,
      evolutionTier: this.evolutionTier,
      evolutionFactor: this.evolutionFactor,
      activityScore: this.activityScore,
      totalItemsPopped: this.totalItemsPopped,
      totalDogsShooed: this.totalDogsShooed,
      fullKennelCount,
      totalKennelStoredItems,
      maxDogLength: this.maxDogLength,
      nearestFullKennelTile,
    };
  }

  // --- Internal Helpers ---

  private clearRuntimeEntities(): void {
    this.kennels.length = 0;
    this.dogs.length = 0;
    this.beltJamPacked.clear();
    this.dogSlotById.clear();
    this.slotUsed.fill(0);
    this.slotDogs.fill(null);
    this.kennelSpatialGridDirty = true;
    this.dogSpatialGridDirty = true;
    for (let i = 0; i < MAX_SAUSAGE_DOG_VFX_EVENTS; i++) {
      this.vfxPool[i].active = false;
    }
  }

  private pauseKennelsAndRecallAllDogs(): void {
    this.beltJamPacked.clear();
    for (let i = 0; i < this.kennels.length; i++) {
      this.kennels[i].sleeping = true;
    }
    for (let i = 0; i < this.dogs.length; i++) {
      const dog = this.dogs[i];
      if (dog.state === 'sleeping' || dog.state === 'entering_kennel') continue;
      // Leave 'underground' dogs in 'underground' so the next ctx-aware step() safely
      // runs ejectDogFromUnderground(dog, slot, ctx, true) with water/solid checks.
      if (dog.state === 'underground') continue;
      dog.splitterExitTimerSec = 0;
      dog.state = 'retreating';
    }
  }

  private flushAllStolenItemsToProtectedRecovery(
    dog: CapytorioSausageDogState,
    slot: number,
    ctx: Pick<CapytorioDogStepContext, 'spawnProtectedRecoveryItem' | 'onDogBoopPop'>
  ): number {
    if (dog.stolenItems.length === 0) return 0;
    const view = this.slotSpineViews[slot];
    const fallbackLx = clampWorldCoord(dog.lx, 0);
    const fallbackLz = clampWorldCoord(dog.lz, 0);
    let poppedCount = 0;

    while (dog.stolenItems.length > 0) {
      const item = dog.stolenItems.pop();
      if (!item) break;
      const dropIdx = view
        ? Math.max(0, Math.min(view.nodeCount - 1, dog.stolenItems.length + 1))
        : 0;
      const useView = view && view.y[dropIdx] > -0.35;
      const dropLx = useView ? clampWorldCoord(view.x[dropIdx], fallbackLx) : fallbackLx;
      const dropLz = useView ? clampWorldCoord(view.z[dropIdx], fallbackLz) : fallbackLz;
      ctx.spawnProtectedRecoveryItem(item, dropLx, dropLz);
      this.totalItemsPopped++;
      poppedCount++;
    }

    dog.bodySegments = Math.max(1, Math.min(dog.maxSegments, dog.naturalSegments));
    dog.damageAccum = 0;
    if (view) {
      view.nodeCount = this.getDogNodeCount(dog);
    }
    if (poppedCount > 0) {
      ctx.onDogBoopPop?.(fallbackLx, fallbackLz, poppedCount);
      this.recordTurretVfx(
        'boop',
        fallbackLx,
        0.55,
        fallbackLz,
        fallbackLx,
        0.55,
        fallbackLz,
        0.35,
        0xfbbf24,
        1.0
      );
    }
    return poppedCount;
  }

  private wakeKennelsIfReady(): void {
    for (let i = 0; i < this.kennels.length; i++) {
      const k = this.kennels[i];
      if (isKennelChestFullByCount(getKennelStoredItemTotal(k.storage))) {
        k.sleeping = true;
        continue;
      }
      if (k.cooldownSec <= 0 && this.activityScore >= KENNEL_WAKE_ACTIVITY_THRESHOLD) {
        k.sleeping = false;
      }
    }
  }

  private allocateSlot(): number {
    for (let s = 0; s < MAX_SAUSAGE_DOGS; s++) {
      if (this.slotUsed[s] === 0) {
        this.slotUsed[s] = 1;
        return s;
      }
    }
    return -1;
  }

  private spawnDogInternal(
    kennelId: number,
    lx: number,
    lz: number,
    yaw: number
  ): CapytorioSausageDogState | null {
    const slot = this.allocateSlot();
    if (slot < 0) return null;

    const stats = getEvolutionTierStats(this.evolutionTier);
    const id = this.nextDogId++;
    const safeLx = clampWorldCoord(lx, 0);
    const safeLz = clampWorldCoord(lz, 0);
    const safeYaw = normalizeSignedAngle(clampFinite(yaw, 0));
    const maxSegments = Math.max(stats.naturalSegments, this.maxDogLength);

    const dog: CapytorioSausageDogState = {
      id,
      kennelId,
      prototypeId: CAPYS_WORLD_MEADOW_SAUSAGE_DOG_PROTOTYPE.id,
      tier: this.evolutionTier,
      state: 'raiding',
      lx: safeLx,
      ly: 0,
      lz: safeLz,
      yaw: safeYaw,
      gaitPhase: 0,
      naturalSegments: stats.naturalSegments,
      maxSegments,
      bodySegments: stats.naturalSegments,
      segmentHp: stats.segmentHp,
      damageAccum: 0,
      stolenItems: [],
      undergroundTransit: null,
      splitterExitTimerSec: 0,
      nipCooldownSec: 0,
      retreatTimerSec: 0,
    };

    this.dogs.push(dog);
    this.dogSlotById.set(id, slot);
    this.slotDogs[slot] = dog;
    this.slotSnackCooldown[slot] = 0;
    this.slotTunnelCooldown[slot] = 0;
    this.slotSplitterCooldown[slot] = 0;
    this.slotSplitterOutLx[slot] = safeLx;
    this.slotSplitterOutLz[slot] = safeLz;
    this.slotSplitterOutYaw[slot] = safeYaw;
    this.slotSplitterOutTileGx[slot] = Math.round(safeLx / DOG_TILE_SIZE);
    this.slotSplitterOutTileGz[slot] = Math.round(safeLz / DOG_TILE_SIZE);
    this.slotWanderAngle[slot] = (id * 2.39996) % (Math.PI * 2);
    this.slotHopVel[slot] = 0;
    this.slotStuckTimer[slot] = 0;
    this.slotReverseTimer[slot] = 0;
    this.slotClimbCooldown[slot] = 0;
    this.slotSteerSign[slot] = 0;
    this.slotSteerHoldSec[slot] = 0;
    this.slotFarLod[slot] = 0;
    this.slotLodPendingDt[slot] = 0;
    this.slotLodSkipped[slot] = 0;
    this.slotWorkerSeeded[slot] = 0;
    this.slotWorkerDeferredSpine[slot] = 0;
    this.slotLastStepDt[slot] = 0;
    this.slotTargetCooldown[slot] = 0;
    this.slotTargetKind[slot] = 0;
    this.slotLastProgressX[slot] = safeLx;
    this.slotLastProgressZ[slot] = safeLz;
    this.resetSlotNavigationState(slot, safeLx, safeLz);

    const k = this.findKennelById(kennelId);
    if (k) {
      this.slotHomeLx[slot] = kennelCenterLocal(k.gx);
      this.slotHomeLz[slot] = kennelCenterLocal(k.gz);
    } else {
      this.slotHomeLx[slot] = safeLx;
      this.slotHomeLz[slot] = safeLz;
    }

    this.initializeStraightSpine(slot, safeLx, safeLz, safeYaw, this.getDogNodeCount(dog));
    this.dogSpatialGridDirty = true;
    return dog;
  }

  private removeDogAt(dogIndex: number): void {
    const dog = this.dogs[dogIndex];
    const slot = this.dogSlotById.get(dog.id);
    if (slot !== undefined) {
      this.slotUsed[slot] = 0;
      this.slotDogs[slot] = null;
      this.dogSlotById.delete(dog.id);
    }
    swapPopAt(this.dogs, dogIndex);
    this.dogSpatialGridDirty = true;
  }

  private getDogNodeCount(dog: CapytorioSausageDogState): number {
    return Math.min(MAX_SPINE_NODES, Math.max(2, dog.bodySegments + 1));
  }

  private initializeStraightSpine(
    slot: number,
    headLx: number,
    headLz: number,
    yaw: number,
    nodeCount: number
  ): void {
    const view = this.slotSpineViews[slot];
    view.nodeCount = nodeCount;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let distBehind = 0;
    for (let i = 0; i < nodeCount; i++) {
      if (i > 0) {
        distBehind += getLinkLength(i - 1, nodeCount);
      }
      view.x[i] = headLx - fx * distBehind;
      view.y[i] = 0;
      view.z[i] = headLz - fz * distBehind;
      view.yaw[i] = yaw;
      view.supportY[i] = 0;
    }
  }

  private initializeCoiledDrySpine(
    slot: number,
    headLx: number,
    headLz: number,
    yaw: number,
    nodeCount: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs'>
  ): void {
    const view = this.slotSpineViews[slot];
    view.nodeCount = nodeCount;
    const safeHeadLx = clampWorldCoord(headLx, 0);
    const safeHeadLz = clampWorldCoord(headLz, 0);
    const safeYaw = normalizeSignedAngle(clampFinite(yaw, 0));
    const halfSafe = DOG_TILE_SIZE * 0.44;

    view.x[0] = safeHeadLx;
    view.y[0] = 0;
    view.z[0] = safeHeadLz;
    view.yaw[0] = safeYaw;
    view.supportY[0] = 0;

    for (let i = 1; i < nodeCount; i++) {
      const prevX = view.x[i - 1];
      const prevZ = view.z[i - 1];
      const prevYaw = view.yaw[i - 1];
      const linkLen = getLinkLength(i - 1, nodeCount);

      let placed = false;
      for (let a = 0; a < _COIL_ANGLE_OFFSETS.length; a++) {
        const candYaw = normalizeSignedAngle(prevYaw + _COIL_ANGLE_OFFSETS[a]);
        const candX = prevX - Math.sin(candYaw) * linkLen;
        const candZ = prevZ - Math.cos(candYaw) * linkLen;
        if (
          !this.isSegmentBlockedForDog(
            prevX,
            prevZ,
            candX,
            candZ,
            ctx.isTileWater,
            ctx.isTileSolidForDogs
          )
        ) {
          view.x[i] = candX;
          view.y[i] = 0;
          view.z[i] = candZ;
          view.yaw[i] = candYaw;
          view.supportY[i] = 0;
          placed = true;
          break;
        }
      }

      if (!placed) {
        // 1x1 isolated dry island fallback: coil tightly inside the ejected safe tile center
        const headTileCenterX = Math.round(safeHeadLx / DOG_TILE_SIZE) * DOG_TILE_SIZE;
        const headTileCenterZ = Math.round(safeHeadLz / DOG_TILE_SIZE) * DOG_TILE_SIZE;
        const angle = safeYaw + Math.PI + i * 0.85;
        const radius = Math.min(halfSafe * 0.85, 0.18 + (i % 4) * 0.22);
        const cx = headTileCenterX + Math.sin(angle) * radius;
        const cz = headTileCenterZ + Math.cos(angle) * radius;
        view.x[i] = cx;
        view.y[i] = 0;
        view.z[i] = cz;
        view.yaw[i] = normalizeSignedAngle(Math.atan2(prevX - cx, prevZ - cz));
        view.supportY[i] = 0;
      }
    }
  }

  private appendSpineTailNodes(slot: number, prevCount: number, nextCount: number): void {
    const view = this.slotSpineViews[slot];
    view.nodeCount = nextCount;
    const lastIdx = Math.max(0, prevCount - 1);
    let curX = view.x[lastIdx];
    let curZ = view.z[lastIdx];
    const tailYaw = view.yaw[lastIdx];
    const fx = Math.sin(tailYaw);
    const fz = Math.cos(tailYaw);

    for (let i = prevCount; i < nextCount; i++) {
      const linkLen = getLinkLength(i - 1, nextCount);
      curX -= fx * linkLen;
      curZ -= fz * linkLen;
      view.x[i] = curX;
      view.y[i] = 0;
      view.z[i] = curZ;
      view.yaw[i] = tailYaw;
      view.supportY[i] = 0;
    }
  }

  private computeMaxClearRayMeters(
    startGx: number,
    startGz: number,
    stepDx: number,
    stepDz: number,
    maxDesiredMeters: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs'>
  ): number {
    if (!Number.isFinite(maxDesiredMeters) || maxDesiredMeters <= 0) return 0;
    if (ctx.isTileSolidForDogs(startGx, startGz) || ctx.isTileWater(startGx, startGz)) {
      return 0;
    }
    const halfSafe = DOG_TILE_SIZE * 0.44;
    const maxSteps = Math.min(32, Math.ceil(maxDesiredMeters / DOG_TILE_SIZE) + 1);
    for (let k = 1; k <= maxSteps; k++) {
      const gx = startGx + stepDx * k;
      const gz = startGz + stepDz * k;
      if (ctx.isTileSolidForDogs(gx, gz) || ctx.isTileWater(gx, gz)) {
        return Math.min(maxDesiredMeters, (k - 1) * DOG_TILE_SIZE + halfSafe);
      }
    }
    return maxDesiredMeters;
  }

  private resolveDogHeadStep(
    prevX: number,
    prevZ: number,
    candX: number,
    candZ: number,
    ctx: Pick<
      CapytorioDogStepContext,
      | 'isTileWater'
      | 'isTileSolidForDogs'
      | 'isTileHardWallForDogs'
      | 'resolveSolidMachinePush'
      | 'resolveStandingTreePush'
      | 'resolveUfoPush'
    >,
    solidCheckForHead: (gx: number, gz: number) => boolean,
    isRetreating: boolean = false
  ): boolean {
    if (
      this.isSegmentBlockedForDog(prevX, prevZ, candX, candZ, ctx.isTileWater, solidCheckForHead)
    ) {
      return false;
    }
    let rx = candX;
    let rz = candZ;
    if (solidCheckForHead !== _NO_SOLID_FOR_CLIMB) {
      let pushed = false;
      if (ctx.resolveSolidMachinePush) {
        for (let pass = 0; pass < 3; pass++) {
          if (
            ctx.resolveSolidMachinePush(
              rx,
              rz,
              SAUSAGE_DOG_HEAD_RADIUS_M,
              _headStepPushScratch,
              SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M
            )
          ) {
            rx = _headStepPushScratch.x;
            rz = _headStepPushScratch.z;
            pushed = true;
          } else {
            break;
          }
        }
      }
      if (ctx.resolveStandingTreePush) {
        const mdx = rx - prevX;
        const mdz = rz - prevZ;
        if (
          ctx.resolveStandingTreePush(
            rx,
            rz,
            SAUSAGE_DOG_HEAD_RADIUS_M * 0.9,
            _headStepPushScratch,
            true,
            mdx,
            mdz
          )
        ) {
          rx = _headStepPushScratch.x;
          rz = _headStepPushScratch.z;
          pushed = true;
        }
      }
      if (ctx.resolveUfoPush && ctx.resolveUfoPush(rx, rz, SAUSAGE_DOG_HEAD_RADIUS_M, _headStepPushScratch)) {
        rx = _headStepPushScratch.x;
        rz = _headStepPushScratch.z;
        pushed = true;
      }
      if (!isRetreating && this.kennels.length > 0 && this.resolveCircleAgainstKennels(rx, rz, SAUSAGE_DOG_HEAD_RADIUS_M, _headStepPushScratch)) {
        rx = _headStepPushScratch.x;
        rz = _headStepPushScratch.z;
        pushed = true;
      }
      if (pushed) {
        if (this.isSegmentBlockedForDog(prevX, prevZ, rx, rz, ctx.isTileWater, solidCheckForHead)) {
          return false;
        }
      }
      // Guard against long probe rays tunneling straight across the interior of a regular building
      const stepDx = rx - prevX;
      const stepDz = rz - prevZ;
      if (ctx.resolveSolidMachinePush && stepDx * stepDx + stepDz * stepDz > 0.35 * 0.35) {
        const midX = (prevX + rx) * 0.5;
        const midZ = (prevZ + rz) * 0.5;
        if (
          ctx.resolveSolidMachinePush(
            midX,
            midZ,
            SAUSAGE_DOG_HEAD_RADIUS_M,
            _headStepPushScratch,
            SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M
          )
        ) {
          const mdx = _headStepPushScratch.x - midX;
          const mdz = _headStepPushScratch.z - midZ;
          if (mdx * mdx + mdz * mdz > 0.36 * 0.36) {
            return false;
          }
        }
      }
    }
    _headStepOutScratch.x = rx;
    _headStepOutScratch.z = rz;
    return true;
  }

  private enforceSurfaceOnlySolidAndWaterPushOut(
    dog: CapytorioSausageDogState,
    slot: number,
    nodeCount: number,
    ctx: Pick<
      CapytorioDogStepContext,
      'isTileWater' | 'isTileSolidForDogs' | 'isTileHardWallForDogs' | 'resolveSolidMachinePush'
    >
  ): void {
    const view = this.slotSpineViews[slot];
    const sX = view.x;
    const sZ = view.z;
    const sY = view.y;
    const fallbackLx = clampWorldCoord(dog.lx, 0);
    const fallbackLz = clampWorldCoord(dog.lz, 0);
    const tileSolid = ctx.resolveSolidMachinePush
      ? (ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs)
      : ctx.isTileSolidForDogs;

    for (let i = 0; i < nodeCount; i++) {
      if (!Number.isFinite(sY[i])) {
        sY[i] = 0;
      }
      if (sY[i] <= -0.35) continue;
      if (!Number.isFinite(sX[i]) || !Number.isFinite(sZ[i])) {
        sX[i] = fallbackLx;
        sZ[i] = fallbackLz;
      } else {
        sX[i] = clampWorldCoord(sX[i], fallbackLx);
        sZ[i] = clampWorldCoord(sZ[i], fallbackLz);
      }
      const hasPrev = i > 0 && sY[i - 1] > -0.35;
      const gx = Math.round(sX[i] / DOG_TILE_SIZE);
      const gz = Math.round(sZ[i] / DOG_TILE_SIZE);
      const nodeBlocked = tileSolid(gx, gz) || ctx.isTileWater(gx, gz);
      const segBlocked =
        hasPrev &&
        !nodeBlocked &&
        this.isSegmentBlockedForDog(
          sX[i - 1],
          sZ[i - 1],
          sX[i],
          sZ[i],
          ctx.isTileWater,
          tileSolid
        );
      if (nodeBlocked || segBlocked) {
        if (
          this.findNearestValidDryPoint(
            gx,
            gz,
            sX[i],
            sZ[i],
            hasPrev ? sX[i - 1] : sX[i],
            hasPrev ? sZ[i - 1] : sZ[i],
            hasPrev,
            ctx.isTileWater,
            tileSolid
          )
        ) {
          sX[i] = _pushOutScratch.x;
          sZ[i] = _pushOutScratch.z;
        }
      }

    }

    this.enforceSurfaceSolidMachinePushOut(dog, slot, nodeCount, ctx);
  }

  private enforceSurfaceSolidMachinePushOut(
    dog: CapytorioSausageDogState,
    slot: number,
    nodeCount: number,
    ctx: Pick<
      CapytorioDogStepContext,
      'isTileWater' | 'isTileSolidForDogs' | 'isTileHardWallForDogs' | 'resolveSolidMachinePush'
    >
  ): void {
    const view = this.slotSpineViews[slot];
    const sX = view.x;
    const sZ = view.z;
    const sY = view.y;
    if (ctx.resolveSolidMachinePush) {
      for (let pass = 0; pass < 3; pass++) {
        let pushedAny = false;
        for (let i = 0; i < nodeCount; i++) {
          if (sY[i] <= -0.35) continue;
          const rN = i === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
          if (
            ctx.resolveSolidMachinePush(
              sX[i],
              sZ[i],
              rN,
              _solidColScratch,
              SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M
            )
          ) {
            if (
              this.applySolidMachinePushOut(
                sX[i],
                sZ[i],
                _solidColScratch.x,
                _solidColScratch.z,
                ctx,
                sX,
                sZ,
                i,
                i > 0 && sY[i - 1] > -0.35
              )
            ) {
              pushedAny = true;
            }
          }
          // Check link midpoint so elongated spines wrap smoothly around building corners
          // without cutting across the corner interior while threading 0.48 m building seams.
          if (i > 0 && sY[i - 1] > -0.35) {
            const midX = (sX[i - 1] + sX[i]) * 0.5;
            const midZ = (sZ[i - 1] + sZ[i]) * 0.5;
            if (
              ctx.resolveSolidMachinePush(
                midX,
                midZ,
                SAUSAGE_DOG_BODY_RADIUS_M,
                _linkMidPushScratch,
                SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M
              )
            ) {
              const mdx = _linkMidPushScratch.x - midX;
              const mdz = _linkMidPushScratch.z - midZ;
              if (mdx * mdx + mdz * mdz > 1e-6) {
                if (
                  this.applySolidMachinePushOut(
                    sX[i],
                    sZ[i],
                    sX[i] + mdx * 0.85,
                    sZ[i] + mdz * 0.85,
                    ctx,
                    sX,
                    sZ,
                    i,
                    true
                  )
                ) {
                  pushedAny = true;
                }
              }
            }
          }
        }
        if (!pushedAny) break;
      }
    }

    dog.lx = sX[0];
    dog.ly = sY[0];
    dog.lz = sZ[0];
  }

  /**
   * Launches a realistic 3D climb-jump so a Sausage Dog arches onto and over
   * another Sausage Dog, fallen log, or solid dry factory obstacle.
   */
  public triggerDogClimbJump(dog: CapytorioSausageDogState, targetDeckY: number): void {
    const slot = this.dogSlotById.get(dog.id);
    if (slot === undefined) return;
    const clampedTarget = Math.max(
      0.4,
      Math.min(SAUSAGE_DOG_MAX_STACK_Y, Number.isFinite(targetDeckY) ? targetDeckY : SAUSAGE_DOG_CLIMB_OVER_DOG_Y)
    );
    const view = this.slotSpineViews[slot];
    const startY = Math.max(0, Number.isFinite(view.y[0]) ? view.y[0] : dog.ly);
    const neededRise = Math.max(0.45, clampedTarget + 0.35 - startY);
    this.slotHopVel[slot] = Math.sqrt(2 * SAUSAGE_DOG_GRAVITY_MPS2 * neededRise);
    this.slotClimbCooldown[slot] = 1.25;
    this.slotReverseTimer[slot] = 0;
    dog.walkDir = 1;
    view.y[0] = Math.max(startY, Math.min(clampedTarget, startY + 0.28));
    dog.ly = view.y[0];
  }

  private findBlockingDogClimbY(selfDogId: number, probeX: number, probeZ: number): number {
    let bestY = 0;
    const minDist = SAUSAGE_DOG_HEAD_RADIUS_M + SAUSAGE_DOG_BODY_RADIUS_M + 0.55;
    const minDistSq = minDist * minDist;
    this.ensureDogSpatialGrid();
    const hitCount = this.dogSpatialGrid.queryRectInto(
      probeX - minDist,
      probeZ - minDist,
      probeX + minDist,
      probeZ + minDist,
      this.queryClimbDogIdsScratch
    );
    for (let hi = 0; hi < hitCount; hi++) {
      const other = this.dogs[this.queryClimbDogIdsScratch[hi]];
      if (
        !other ||
        other.id === selfDogId ||
        other.state === 'sleeping' ||
        other.state === 'underground' ||
        other.state === 'splitter'
      ) {
        continue;
      }
      const otherSlot = this.dogSlotById.get(other.id);
      if (otherSlot === undefined) continue;
      const otherView = this.slotSpineViews[otherSlot];
      const count = Math.min(MAX_SPINE_NODES, Math.max(2, otherView.nodeCount));
      for (let n = 0; n < count; n++) {
        const dx = probeX - otherView.x[n];
        const dz = probeZ - otherView.z[n];
        if (dx * dx + dz * dz <= minDistSq) {
          const deckY = Math.min(
            SAUSAGE_DOG_MAX_STACK_Y,
            Math.max(0, otherView.y[n]) + SAUSAGE_DOG_CLIMB_OVER_DOG_Y
          );
          if (deckY > bestY) bestY = deckY;
        }
      }
    }
    return bestY;
  }

  private computeNodeClimbSupportY(
    selfDogId: number,
    nx: number,
    nz: number,
    currentY: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs' | 'isTileHardWallForDogs'>
  ): number {
    const gx = Math.round(nx / DOG_TILE_SIZE);
    const gz = Math.round(nz / DOG_TILE_SIZE);
    if (ctx.isTileWater(gx, gz)) return 0;

    let sup = 0;
    const hardWall = ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs;
    if (currentY >= SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y - 0.35 && hardWall(gx, gz)) {
      sup = SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y;
    }

    if (currentY >= 0.25) {
      const checkRad = SAUSAGE_DOG_BODY_RADIUS_M * 2 + 0.35;
      const checkRadSq = checkRad * checkRad;
      this.ensureDogSpatialGrid();
      const hitCount = this.dogSpatialGrid.queryRectInto(
        nx - checkRad,
        nz - checkRad,
        nx + checkRad,
        nz + checkRad,
        this.queryClimbDogIdsScratch
      );
      for (let hi = 0; hi < hitCount; hi++) {
        const other = this.dogs[this.queryClimbDogIdsScratch[hi]];
        if (
          !other ||
          other.id === selfDogId ||
          other.state === 'sleeping' ||
          other.state === 'underground' ||
          other.state === 'splitter'
        ) {
          continue;
        }
        const otherSlot = this.dogSlotById.get(other.id);
        if (otherSlot === undefined) continue;
        const otherView = this.slotSpineViews[otherSlot];
        const count = Math.min(MAX_SPINE_NODES, Math.max(2, otherView.nodeCount));
        for (let nb = 0; nb < count; nb++) {
          const otherY = Math.max(0, otherView.y[nb]);
          if (currentY + 0.15 < otherY + SAUSAGE_DOG_CLIMB_OVER_DOG_Y * 0.45) continue;
          const dx = nx - otherView.x[nb];
          const dz = nz - otherView.z[nb];
          if (dx * dx + dz * dz <= checkRadSq) {
            const deckY = Math.min(SAUSAGE_DOG_MAX_STACK_Y, otherY + SAUSAGE_DOG_CLIMB_OVER_DOG_Y);
            if (deckY > sup) sup = deckY;
          }
        }
      }
    }

    return sup;
  }

  private enforcePostPbdSolidAndWaterPushOut(
    dog: CapytorioSausageDogState,
    slot: number,
    nodeCount: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs' | 'isTileHardWallForDogs'>
  ): void {
    const view = this.slotSpineViews[slot];
    const sX = view.x;
    const sZ = view.z;
    const sY = view.y;
    const fallbackLx = clampWorldCoord(dog.lx, 0);
    const fallbackLz = clampWorldCoord(dog.lz, 0);
    const hardWall = ctx.isTileHardWallForDogs ?? ctx.isTileSolidForDogs;

    for (let i = 0; i < nodeCount; i++) {
      if (!Number.isFinite(sX[i]) || !Number.isFinite(sZ[i])) {
        sX[i] = fallbackLx;
        sZ[i] = fallbackLz;
      } else {
        sX[i] = clampWorldCoord(sX[i], fallbackLx);
        sZ[i] = clampWorldCoord(sZ[i], fallbackLz);
      }
      if (!Number.isFinite(sY[i])) {
        sY[i] = 0;
      }
      const hasPrev = i > 0;
      const gx = Math.round(sX[i] / DOG_TILE_SIZE);
      const gz = Math.round(sZ[i] / DOG_TILE_SIZE);
      const nodeClearsDrySolid = sY[i] >= SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y - 0.30;
      const solidPred = nodeClearsDrySolid ? _NO_SOLID_FOR_CLIMB : hardWall;
      const nodeBlocked = solidPred(gx, gz) || ctx.isTileWater(gx, gz);
      const segBlocked =
        hasPrev &&
        !nodeBlocked &&
        this.isSegmentBlockedForDog(
          sX[i - 1],
          sZ[i - 1],
          sX[i],
          sZ[i],
          ctx.isTileWater,
          solidPred
        );
      if (nodeBlocked || segBlocked) {
        if (
          this.findNearestValidDryPoint(
            gx,
            gz,
            sX[i],
            sZ[i],
            hasPrev ? sX[i - 1] : sX[i],
            hasPrev ? sZ[i - 1] : sZ[i],
            hasPrev,
            ctx.isTileWater,
            solidPred
          )
        ) {
          sX[i] = _pushOutScratch.x;
          sZ[i] = _pushOutScratch.z;
        }
      }
    }

    dog.lx = sX[0];
    dog.lz = sZ[0];
    dog.ly = sY[0];
  }

  private isSegmentBlockedForDog(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    isTileWater: (gx: number, gz: number) => boolean,
    isTileSolidForDogs: (gx: number, gz: number) => boolean
  ): boolean {
    if (
      !Number.isFinite(ax) ||
      !Number.isFinite(az) ||
      !Number.isFinite(bx) ||
      !Number.isFinite(bz)
    ) {
      return true;
    }
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (!Number.isFinite(dist)) return true;
    if (dist > DOG_TILE_SIZE * 8) return true;

    const steps =
      dist > DOG_TILE_SIZE * 1.5
        ? Math.min(24, Math.max(4, Math.ceil(dist / (DOG_TILE_SIZE * 0.35))))
        : 4;
    let prevGx = Math.round(ax / DOG_TILE_SIZE);
    let prevGz = Math.round(az / DOG_TILE_SIZE);

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const mx = ax + dx * t;
      const mz = az + dz * t;
      const gx = Math.round(mx / DOG_TILE_SIZE);
      const gz = Math.round(mz / DOG_TILE_SIZE);
      if (isTileWater(gx, gz) || isTileSolidForDogs(gx, gz)) {
        return true;
      }
      if (gx !== prevGx && gz !== prevGz) {
        if (
          isTileWater(gx, prevGz) ||
          isTileSolidForDogs(gx, prevGz) ||
          isTileWater(prevGx, gz) ||
          isTileSolidForDogs(prevGx, gz)
        ) {
          return true;
        }
      }
      prevGx = gx;
      prevGz = gz;
    }
    return false;
  }

  private findNearestValidDryPoint(
    baseGx: number,
    baseGz: number,
    refX: number,
    refZ: number,
    prevValidX: number,
    prevValidZ: number,
    hasPrev: boolean,
    isTileWater: (gx: number, gz: number) => boolean,
    isTileSolidForDogs: (gx: number, gz: number) => boolean,
    maxRadius: number = 6
  ): boolean {
    const halfSafe = DOG_TILE_SIZE * 0.44;
    const clampedMaxRadius = Math.max(0, Math.min(MAX_SPIRAL_RADIUS, maxRadius));

    if (hasPrev && Number.isFinite(prevValidX) && Number.isFinite(prevValidZ)) {
      const prevGx = Math.round(prevValidX / DOG_TILE_SIZE);
      const prevGz = Math.round(prevValidZ / DOG_TILE_SIZE);

      // Clamp target reference reach from prevValid so far-side PBD overshoots pull cleanly
      // onto the near-side edge rather than stretching across tiles.
      let targetRefX = refX;
      let targetRefZ = refZ;
      const toRefX = refX - prevValidX;
      const toRefZ = refZ - prevValidZ;
      const toRefDist = Math.hypot(toRefX, toRefZ);
      const maxRefReach = DOG_TILE_SIZE * 0.55;
      if (Number.isFinite(toRefDist) && toRefDist > maxRefReach) {
        const scale = maxRefReach / toRefDist;
        targetRefX = prevValidX + toRefX * scale;
        targetRefZ = prevValidZ + toRefZ * scale;
      }

      // Evaluate ALL 9 tiles in the 3x3 neighborhood of prevValid (rings 0 + 1)
      // to eliminate row-major North/West spiral bias and guarantee unobstructed continuity.
      let bestScore = Infinity;
      let bestX = prevValidX;
      let bestZ = prevValidZ;
      let foundUnobstructed = false;

      const neighborhoodEnd = SPIRAL_RING_START[2];
      for (let k = 0; k < neighborhoodEnd; k++) {
        const tx = prevGx + SPIRAL_DX[k];
        const tz = prevGz + SPIRAL_DZ[k];
        if (isTileWater(tx, tz) || isTileSolidForDogs(tx, tz)) continue;

        const centerX = tx * DOG_TILE_SIZE;
        const centerZ = tz * DOG_TILE_SIZE;
        const candX = Math.max(centerX - halfSafe, Math.min(centerX + halfSafe, targetRefX));
        const candZ = Math.max(centerZ - halfSafe, Math.min(centerZ + halfSafe, targetRefZ));

        if (
          this.isSegmentBlockedForDog(
            prevValidX,
            prevValidZ,
            candX,
            candZ,
            isTileWater,
            isTileSolidForDogs
          )
        ) {
          continue;
        }

        const dxRef = candX - targetRefX;
        const dzRef = candZ - targetRefZ;
        const dxPrev = candX - prevValidX;
        const dzPrev = candZ - prevValidZ;
        const score = dxRef * dxRef + dzRef * dzRef + 1e-4 * (dxPrev * dxPrev + dzPrev * dzPrev);
        if (score < bestScore) {
          bestScore = score;
          bestX = candX;
          bestZ = candZ;
          foundUnobstructed = true;
        }
      }

      if (foundUnobstructed) {
        _pushOutScratch.x = bestX;
        _pushOutScratch.z = bestZ;
        _pushOutScratch.found = true;
        return true;
      }

      // Fallback when prevValid's tile itself is valid (e.g., 1x1 dry island)
      if (!isTileWater(prevGx, prevGz) && !isTileSolidForDogs(prevGx, prevGz)) {
        const centerX = prevGx * DOG_TILE_SIZE;
        const centerZ = prevGz * DOG_TILE_SIZE;
        _pushOutScratch.x = Math.max(centerX - halfSafe, Math.min(centerX + halfSafe, prevValidX));
        _pushOutScratch.z = Math.max(centerZ - halfSafe, Math.min(centerZ + halfSafe, prevValidZ));
        _pushOutScratch.found = true;
        return true;
      }
    }

    // Full-ring minimum-distance search around (baseGx, baseGz) (for head i === 0 or no valid prev).
    // Evaluates ALL tiles in ring r before terminating to eliminate North/West bias.
    for (let r = 0; r <= clampedMaxRadius; r++) {
      const ringStart = SPIRAL_RING_START[r];
      const ringEnd = SPIRAL_RING_START[r + 1];
      let bestDistSq = Infinity;
      let bestX = 0;
      let bestZ = 0;
      let foundInRing = false;

      for (let k = ringStart; k < ringEnd; k++) {
        const tx = baseGx + SPIRAL_DX[k];
        const tz = baseGz + SPIRAL_DZ[k];
        if (isTileWater(tx, tz) || isTileSolidForDogs(tx, tz)) continue;

        const centerX = tx * DOG_TILE_SIZE;
        const centerZ = tz * DOG_TILE_SIZE;
        const candX = Math.max(centerX - halfSafe, Math.min(centerX + halfSafe, refX));
        const candZ = Math.max(centerZ - halfSafe, Math.min(centerZ + halfSafe, refZ));

        const dx = candX - refX;
        const dz = candZ - refZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestX = candX;
          bestZ = candZ;
          foundInRing = true;
        }
      }

      if (foundInRing) {
        _pushOutScratch.x = bestX;
        _pushOutScratch.z = bestZ;
        _pushOutScratch.found = true;
        return true;
      }
    }

    _pushOutScratch.found = false;
    return false;
  }

  private findNearestValidDryTile(
    baseGx: number,
    baseGz: number,
    isTileWater: (gx: number, gz: number) => boolean,
    isTileSolidForDogs: (gx: number, gz: number) => boolean
  ): boolean {
    for (let i = 0; i < SPIRAL_LEN; i++) {
      const gx = baseGx + SPIRAL_DX[i];
      const gz = baseGz + SPIRAL_DZ[i];
      if (!isTileWater(gx, gz) && !isTileSolidForDogs(gx, gz)) {
        _pushOutScratch.x = gx * DOG_TILE_SIZE;
        _pushOutScratch.z = gz * DOG_TILE_SIZE;
        _pushOutScratch.found = true;
        return true;
      }
    }
    _pushOutScratch.found = false;
    return false;
  }

  private computeMinDistToDogMeters(
    dog: CapytorioSausageDogState,
    px: number,
    pz: number
  ): number {
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return Infinity;
    let minDistSq = (dog.lx - px) * (dog.lx - px) + (dog.lz - pz) * (dog.lz - pz);
    const slot = this.dogSlotById.get(dog.id);
    if (slot !== undefined) {
      const view = this.slotSpineViews[slot];
      for (let i = 1; i < view.nodeCount; i++) {
        if (view.y[i] <= -0.35) continue;
        const dx = view.x[i] - px;
        const dz = view.z[i] - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDistSq) minDistSq = dSq;
      }
    }
    return Math.sqrt(minDistSq);
  }

  private findDogById(dogId: number): CapytorioSausageDogState | null {
    for (let i = 0; i < this.dogs.length; i++) {
      if (this.dogs[i].id === dogId) return this.dogs[i];
    }
    return null;
  }

  private findKennelById(kennelId: number): CapytorioSausageDogKennelState | null {
    if (kennelId <= 0) return null;
    for (let i = 0; i < this.kennels.length; i++) {
      if (this.kennels[i].id === kennelId) return this.kennels[i];
    }
    return null;
  }

  private findNearestKennel(lx: number, lz: number): CapytorioSausageDogKennelState | null {
    let best: CapytorioSausageDogKennelState | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.kennels.length; i++) {
      const k = this.kennels[i];
      const kx = kennelCenterLocal(k.gx);
      const kz = kennelCenterLocal(k.gz);
      const dSq = (kx - lx) * (kx - lx) + (kz - lz) * (kz - lz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = k;
      }
    }
    return best;
  }

  /**
   * Living Bio-World: Spawns the cozy Starter Friendly Meadow Kennel near the UFO Landing Pad
   * with `dogCount` rested, bandana-wearing tamed Meadow Sausage Dogs ready for minute-1 shifts!
   */
  public spawnStarterFriendlyKennel(
    gx: number,
    gz: number,
    dogCount: number = 5
  ): CapytorioSausageDogKennelState {
    const kennelId = this.nextKennelId++;
    const kennel: CapytorioSausageDogKennelState = {
      id: kennelId,
      gx,
      gz,
      factionId: 'capy_meadow_friendly',
      cooldownSec: 0,
      activeDogIds: [],
      sleeping: false,
      isFriendlyShiftKennel: true,
      storage: { orange: 12 },
      absorbedPollution: 0,
    };
    this.kennels.push(kennel);
    this.kennelSpatialGridDirty = true;

    const klx = kennelCenterLocal(gx);
    const klz = kennelCenterLocal(gz);
    const palette = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0xec4899];
    const count = Math.max(1, Math.min(8, Math.floor(dogCount)));
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const lx = klx + Math.cos(ang) * 4.2;
      const lz = klz + Math.sin(ang) * 4.2;
      const dog = this.spawnDogInternal(kennelId, lx, lz, ang);
      if (!dog) break;
      dog.state = 'shift_seeking';
      dog.naturalSegments = 2;
      dog.maxSegments = 1024;
      dog.bodySegments = 2 + (i % 2);
      dog.isTamed = true;
      dog.stamina01 = 1.0;
      dog.dogQuality = 'normal';
      dog.honeyGlazeSec = 0;
      dog.bandanaColorHex = palette[i % palette.length];
      const spawnedSlot = this.dogSlotById.get(dog.id);
      if (spawnedSlot !== undefined) {
        const prevNodes = this.slotSpineViews[spawnedSlot].nodeCount;
        const nextNodes = this.getDogNodeCount(dog);
        if (nextNodes > prevNodes) {
          this.appendSpineTailNodes(spawnedSlot, prevNodes, nextNodes);
        }
      }
      kennel.activeDogIds.push(dog.id);
    }
    return kennel;
  }

  /**
   * Living Bio-World: Feeds a live Sausage Dog a ripe fruit directly (recharging stamina +0.35
   * and growing `bodySegments` with NO hard length cap!).
   */
  public feedDogFruitUnbounded(dogId: number, fruitCount: number = 1): number {
    const dog = this.findDogById(dogId);
    if (!dog) return 0;
    const count = Math.max(1, Math.floor(fruitCount));
    dog.bodySegments += count;
    dog.maxSegments = Math.max(dog.maxSegments, dog.bodySegments);
    dog.stamina01 = Math.min(1.0, (dog.stamina01 ?? 0.5) + 0.35 * count);
    dog.isTamed = true;
    if (!dog.bandanaColorHex) {
      dog.bandanaColorHex = 0x22c55e;
    }
    const slot = this.dogSlotById.get(dogId);
    if (slot !== undefined) {
      const prevNodes = this.slotSpineViews[slot].nodeCount;
      const nextNodes = this.getDogNodeCount(dog);
      if (nextNodes > prevNodes) {
        this.appendSpineTailNodes(slot, prevNodes, nextNodes);
      }
    }
    return dog.bodySegments;
  }

  /**
   * Living Bio-World: Tames a wild Sausage Dog into a friendly bandana-wearing worker dog.
   */
  public tameDogById(dogId: number): boolean {
    const dog = this.findDogById(dogId);
    if (!dog) return false;
    dog.isTamed = true;
    dog.stamina01 = Math.max(0.5, dog.stamina01 ?? 1.0);
    if (!dog.bandanaColorHex) {
      dog.bandanaColorHex = 0x3b82f6;
    }
    if (dog.state === 'raiding' || dog.state === 'snacking') {
      dog.state = 'shift_seeking';
    }
    return true;
  }

  /**
   * Living Bio-World: Detaches a live dog from free roaming (when leashed by the Capybara,
   * pushed into a machine, or delivered by a Herding Bee) and returns its state snapshot.
   */
  public detachDogById(dogId: number): CapytorioSausageDogState | null {
    const idx = this.dogs.findIndex((d) => d.id === dogId);
    if (idx < 0) return null;
    const [removed] = this.dogs.splice(idx, 1);
    const k = this.findKennelById(removed.kennelId);
    if (k) {
      const kIdx = k.activeDogIds.indexOf(dogId);
      if (kIdx >= 0) k.activeDogIds.splice(kIdx, 1);
    }
    const slot = this.dogSlotById.get(dogId);
    if (slot !== undefined) {
      this.slotUsed[slot] = 0;
      this.slotDogs[slot] = null;
      this.dogSlotById.delete(dogId);
    }
    this.dogSpatialGridDirty = true;
    return removed;
  }

  /**
   * Living Bio-World: Releases a tired dog worker out of a machine so it visibly trots back
   * across the factory to eat fallen fruit and nap inside its nearest Kennel!
   */
  public releaseTiredWorkerDog(params: {
    dogId: number;
    kennelId: number;
    tier: CapytorioSausageDogEvolutionTier;
    bodySegments: number;
    dogQuality?: 'normal' | 'uncommon' | 'rare' | 'epic' | 'legendary';
    bandanaColorHex?: number;
    exitLx: number;
    exitLz: number;
  }): CapytorioSausageDogState {
    const safeExitLx = clampWorldCoord(params.exitLx, 0);
    const safeExitLz = clampWorldCoord(params.exitLz, 0);
    const nearestK =
      this.findKennelById(params.kennelId) ?? this.findNearestKennel(safeExitLx, safeExitLz);
    let spawned = this.spawnDogInternal(
      nearestK?.id ?? params.kennelId,
      safeExitLx,
      safeExitLz,
      0
    );
    if (!spawned && this.dogs.length > 0) {
      // Pool full (MAX_SAUSAGE_DOGS): evict the farthest wild dog (or farthest sleeping/returning dog)
      // so the released worker always receives a valid physics slot instead of a slotless zombie entry.
      let evictIdx = -1;
      let evictScore = -Infinity;
      for (let i = 0; i < this.dogs.length; i++) {
        const cand = this.dogs[i];
        const dx = cand.lx - safeExitLx;
        const dz = cand.lz - safeExitLz;
        const distSq = dx * dx + dz * dz;
        const wildBonus = cand.isTamed ? 0 : 1e12;
        const score = wildBonus + distSq;
        if (score > evictScore) {
          evictScore = score;
          evictIdx = i;
        }
      }
      if (evictIdx >= 0) {
        const evicted = this.dogs[evictIdx];
        const evKennel = this.findKennelById(evicted.kennelId);
        if (evKennel) {
          const kIdx = evKennel.activeDogIds.indexOf(evicted.id);
          if (kIdx >= 0) evKennel.activeDogIds.splice(kIdx, 1);
        }
        this.removeDogAt(evictIdx);
        spawned = this.spawnDogInternal(
          nearestK?.id ?? params.kennelId,
          safeExitLx,
          safeExitLz,
          0
        );
      }
    }
    const dog: CapytorioSausageDogState = spawned!;
    const safeBodySegments = Math.max(
      1,
      Number.isFinite(params.bodySegments) ? Math.floor(params.bodySegments) : 1
    );
    dog.tier = params.tier;
    dog.state = 'returning_to_nap';
    dog.maxSegments = Math.max(1024, safeBodySegments);
    dog.bodySegments = safeBodySegments;
    dog.isTamed = true;
    dog.stamina01 = 0;
    dog.dogQuality = params.dogQuality ?? 'normal';
    dog.honeyGlazeSec = 0;
    dog.bandanaColorHex = params.bandanaColorHex ?? 0xf59e0b;
    const slot = this.dogSlotById.get(dog.id);
    if (slot !== undefined) {
      const prevNodes = this.slotSpineViews[slot].nodeCount;
      const nextNodes = this.getDogNodeCount(dog);
      if (nextNodes > prevNodes) {
        this.appendSpineTailNodes(slot, prevNodes, nextNodes);
      } else if (nextNodes < prevNodes) {
        this.slotSpineViews[slot].nodeCount = nextNodes;
      }
    }
    if (nearestK && !nearestK.activeDogIds.includes(dog.id)) {
      nearestK.activeDogIds.push(dog.id);
    }
    this.dogSpatialGridDirty = true;
    return dog;
  }

  /**
   * Living Bio-World: Restores a dog back to normal roaming if a Herding Bee aborts
   * or if the target workshop was demolished/filled mid-flight.
   */
  public restoreDogFromAbortedHerding(dogId: number): void {
    const dog = this.findDogById(dogId);
    if (!dog) return;
    if (dog.state === 'bee_herded') {
      dog.state = dog.isTamed ? 'shift_seeking' : 'raiding';
    }
  }
}
