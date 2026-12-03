/**
 * Non-Lethal Sausage Dog enemy system for Capytorio.
 *
 * Playful, kid-friendly Nauvis Meadow Sausage Dogs live in procedural wild Kennels
 * outside the drop-pod starter clearing and are irresistibly attracted to fallen
 * Fresh oranges (`spilledItems` with `item === 'orange'`) and rolling orange-laden
 * felled trees. Each fallen orange a Sausage Dog snacks on visibly elongates its
 * articulated `QuadrupedGaitSolver` PBD dachshund spine and rides on its back.
 *
 * 100% non-lethal recovery: hero boops and `Gun turret` / `Laser turret` fire
 * cleanly pop every carried orange back onto dry land (`spilledItems`) and send
 * the pup trotting happily back to its Kennel at 1 segment.
 *
 * Zero per-frame heap allocations in hot paths.
 */
import {
  CAPYTORIO_TILE_SIZE,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../CapytorioData';
import {
  HERO_COLLISION_RADIUS,
  createCirclePushScratch,
  rangesOverlap3D,
  resolveCircleAabbPush,
  resolveCircleCirclePush,
  resolveCircleObbPush,
  type CirclePushScratch,
} from '../SurfaceCollisionMath';
import {
  advanceDisplacementCoupledGaitPhase,
  normalizeSignedAngle,
  solveBidirectionalSpinePass,
  solveSpineVerticalCoupling,
} from '../physics/QuadrupedGaitSolver';
import {
  computeFallenTreeMidpoint,
  nudgeFallenTreesFromCircle,
  resolveCircleAgainstFallenTree,
  type CapytorioFallenTree,
} from './CapytorioFallenTreeSystem';
import {
  CAPYTORIO_TURRET_PROFILES,
  computeFactorioAppliedDamage,
  evaluateFlamethrowerConeHit,
  type FlamethrowerConeEvaluation,
} from './CapytorioTurretCombatMath';

const _flameConeScratch: FlamethrowerConeEvaluation = {
  hit: false,
  fluidMultiplier: 0,
  rawDamage: 0,
  appliedDamage: 0,
  buildingDamage: 0,
};

export const MAX_SAUSAGE_DOG_SPINE_NODES = 26; // head + up to 24 torso segments + caboose
export const MAX_ACTIVE_SAUSAGE_DOGS = 12;
export const MAX_SAUSAGE_DOG_KENNELS = 24;
export const SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M = 64.0;
export const SAUSAGE_DOG_TREE_CHASE_RADIUS_M = 28.0;
export const SAUSAGE_DOG_NATURAL_SEGMENTS = 1;
export const SAUSAGE_DOG_MAX_SEGMENTS = 24;
/** Visual scale multiplier matching Meadow Sausage Dogs to the Capybara player's height and bulk (~1.5m tall, ~1.25m wide). */
export const SAUSAGE_DOG_VISUAL_SCALE = 1.85;
/** Kennel visual scale so Capybara-sized Sausage Dogs fit comfortably through the Kennel doorway. */
export const SAUSAGE_DOG_KENNEL_SCALE = 1.45;
export const SAUSAGE_DOG_HEAD_LINK_M = 0.92;
export const SAUSAGE_DOG_SEG_SPACING_M = 1.12;
export const SAUSAGE_DOG_TAIL_LINK_M = 0.86;
/** Supple per-link angular bend limit (~62 deg) allowing sharp corners and tight U-turns without pinching or snapping. */
export const SAUSAGE_DOG_MAX_BEND_RAD = 1.08;
/** Soft elastic angular relaxation per PBD pass (replaces rigid 0.9 snapping so tails never whip unrealistically). */
export const SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE = 0.22;
/** Gentle elastic length compliance around corners and obstacles. */
export const SAUSAGE_DOG_MIN_COMPRESSION_RATIO = 0.88;
export const SAUSAGE_DOG_MAX_STRETCH_RATIO = 1.06;
/** Hard cap on per-pass angular pull distance (meters) so long tails never teleport or whip across frames. */
export const SAUSAGE_DOG_MAX_ANGLE_PULL_M = 0.24;
/** Vertical jump gravity (m/s^2) for playful hops and 3D obstacle/dog climbing arcs. */
export const SAUSAGE_DOG_GRAVITY_MPS2 = 16.5;
/** Target climbing deck heights (meters) when a Sausage Dog jumps onto and climbs over another dog, log, obstacle, or kennel. */
export const SAUSAGE_DOG_CLIMB_OVER_DOG_Y = 0.92;
export const SAUSAGE_DOG_CLIMB_OVER_LOG_Y = 0.72;
export const SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y = 1.25;
export const SAUSAGE_DOG_CLIMB_OVER_KENNEL_Y = 1.55;
/** Per-node vertical collision thickness for dog-over-dog climbing clearance (upper dog at >= lowerY + 0.78m clears cleanly). */
export const SAUSAGE_DOG_CLIMB_CLEARANCE_H = 0.78;
export const SAUSAGE_DOG_MAX_STACK_Y = 2.45;
/** Stalled progress duration (seconds) before initiating bidirectional reverse/forward or 3D jump-climb unstuck recovery. */
export const SAUSAGE_DOG_STUCK_TRIGGER_SEC = 0.45;
/** Solid 3D cylindrical collision radii for Capybara-sized Meadow Sausage Dog head and torso/caboose nodes. */
export const SAUSAGE_DOG_HEAD_RADIUS_M = 0.56;
export const SAUSAGE_DOG_BODY_RADIUS_M = 0.50;
export const SAUSAGE_DOG_HEIGHT_M = 1.48;
/** Oriented solid bounding-box half-extents for wild Sausage Dog Kennels (`2.6 x 2.5 * SAUSAGE_DOG_KENNEL_SCALE`). */
export const SAUSAGE_DOG_KENNEL_HALF_W = 1.3 * SAUSAGE_DOG_KENNEL_SCALE;
export const SAUSAGE_DOG_KENNEL_HALF_D = 1.25 * SAUSAGE_DOG_KENNEL_SCALE;
export const SAUSAGE_DOG_KENNEL_CORNER_R = 0.22;
export const SAUSAGE_DOG_KENNEL_SPAWN_DIST_M = 4.5;
export const HERO_BODY_HEIGHT_M = 1.55;

export type CapytorioSausageDogState =
  | 'patrol'
  | 'chasing_orange'
  | 'chasing_tree'
  | 'nibbling_orange'
  | 'returning_kennel'
  | 'spooked_retreat';

export interface CapytorioSausageDogKennel {
  uid: number;
  gx: number;
  gz: number;
  lx: number;
  lz: number;
  yaw: number;
  spawnCooldownSec: number;
}

export interface CapytorioSausageDog {
  uid: number;
  kennelUid: number;
  homeLx: number;
  homeLz: number;
  lx: number;
  lz: number;
  yaw: number;
  vx: number;
  vz: number;
  state: CapytorioSausageDogState;
  targetOrangeUid: number | null;
  targetTreeUid: number | null;
  targetLx: number;
  targetLz: number;
  stateTimerSec: number;
  patrolAngle: number;
  nibbleTimerSec: number;
  hopHeight: number;
  hopVel: number;
  gaitPhase: number;
  orangeAlert01: number; // 0..1 visual sniff/alert indicator when locked onto fallen oranges
  boopCooldownSec: number;
  segmentHp: number;
  maxSegmentHp: number;
  carriedItems: CapytorioItemId[];
  // Bidirectional unstuck locomotion & 3D climb state
  walkDir: 1 | -1; // +1 = head leads forward, -1 = caboose leads backward in reverse
  stuckTimerSec: number;
  unstuckReverseTimerSec: number;
  unstuckForwardTimerSec: number;
  unstuckSteerSign: -1 | 1;
  unstuckAttemptCount: number;
  climbCooldownSec: number;
  lastProgressX: number;
  lastProgressZ: number;
  intendedSpeed: number;
  intendedDistAccum: number;
  // Pre-allocated 3D articulated PBD spine buffers (zero per-frame heap allocations)
  spineX: Float32Array;
  spineY: Float32Array;
  spineZ: Float32Array;
  spineSupportY: Float32Array;
  spineYaw: Float32Array;
  activeSpineNodes: number; // head (0) + body segments (1..segCount) + caboose
}

export interface CapytorioTurretShotFx {
  fromLx: number;
  fromLz: number;
  toLx: number;
  toLz: number;
  kind: 'gun' | 'laser' | 'flame';
  ageSec: number;
  durationSec: number;
}

export interface CapytorioSpilledItemRef {
  uid: number;
  item: CapytorioItemId;
  lx: number;
  y: number;
  lz: number;
}

export interface CapytorioDefenseTurretRef {
  id: number;
  variantItemId: 'gun_turret' | 'laser_turret' | 'flamethrower_turret';
  lx: number;
  lz: number;
  dir?: CapytorioDirection;
  isPowered: boolean;
  fireCooldownSec: number;
  flameFluidId?: CapytorioFluidId | null;
  flameFluidAmount?: number;
  consumeFlameFluid?: (machineId: number, amount: number) => boolean;
}

export interface CapytorioSausageDogStepContext {
  dt: number;
  peaceful: boolean;
  tutorialPaused: boolean;
  kennelFrequency?: number;
  heroLocalX: number;
  heroLocalY?: number;
  heroLocalZ: number;
  heroRadius?: number;
  spilledItems: CapytorioSpilledItemRef[];
  fallenTrees: CapytorioFallenTree[];
  turrets: CapytorioDefenseTurretRef[];
  isTileWater: (gx: number, gz: number) => boolean;
  isTileSolidMachine: (gx: number, gz: number) => boolean;
  resolveSolidMachinePush?: (lx: number, lz: number, radius: number, out: CirclePushScratch) => boolean;
  resolveStandingTreePush?: (lx: number, lz: number, radius: number, out: CirclePushScratch) => boolean;
  resolveUfoPush?: (lx: number, lz: number, radius: number, out: CirclePushScratch) => boolean;
  hasResourceAt: (gx: number, gz: number) => boolean;
  removeSpilledItemByIndex: (index: number) => void;
  spawnFallenOrange: (
    lx: number,
    y: number,
    lz: number,
    vx: number,
    vy: number,
    vz: number,
    pickupGraceSec?: number
  ) => void;
  onOrangeStolen?: (dog: CapytorioSausageDog) => void;
  onDogBooped?: (dog: CapytorioSausageDog, poppedItem: CapytorioItemId | null) => void;
}

const _claimedOrangeUidsScratch = new Set<number>();
const _treeMidScratch = { x: 0, z: 0 };
const _dogPushScratch = createCirclePushScratch();
const _kennelPushScratch = createCirclePushScratch();
const _steerPushScratch = createCirclePushScratch();
const _dogYieldScratch = createCirclePushScratch();
const _gaitOptionsScratch = {
  hasWalkIntent: false,
  isAirborne: false,
  isSwimming: false,
  strideRadius: 0.35,
};

function getSausageDogNodeRadius(nodeIdx: number): number {
  return nodeIdx === 0 ? SAUSAGE_DOG_HEAD_RADIUS_M : SAUSAGE_DOG_BODY_RADIUS_M;
}
const NO_BOOP_RESULT: {
  booped: boolean;
  poppedItem: CapytorioItemId | null;
  dog: CapytorioSausageDog | null;
} = Object.freeze({
  booped: false,
  poppedItem: null,
  dog: null,
});

function hash2D(a: number, b: number): number {
  const n = Math.sin(a * 127.1 + b * 311.7 + 19.19) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Pure helper computing articulated spine node count from carried items.
 * Node 0 = head, nodes 1..segments = torso segments, last node = caboose.
 */
export function computeSausageDogSpineNodeCount(carriedCount: number): number {
  const segs = Math.max(
    SAUSAGE_DOG_NATURAL_SEGMENTS,
    Math.min(SAUSAGE_DOG_MAX_SEGMENTS, SAUSAGE_DOG_NATURAL_SEGMENTS + Math.max(0, carriedCount))
  );
  return Math.min(MAX_SAUSAGE_DOG_SPINE_NODES, segs + 2);
}

export class CapytorioSausageDogSystem {
  public readonly kennels: CapytorioSausageDogKennel[] = [];
  public readonly dogs: CapytorioSausageDog[] = [];
  public readonly turretShots: CapytorioTurretShotFx[] = [];
  public readonly turretAimYawByMachineId = new Map<number, number>();
  private readonly turretCooldownByMachineId = new Map<number, number>();
  private readonly discoveredKennelKeys = new Set<string>();
  private nextKennelUid = 1;
  private nextDogUid = 1;
  private initialRingGenerated = false;
  private lastKennelSectorCx = Number.NaN;
  private lastKennelSectorCz = Number.NaN;

  public reset(): void {
    this.kennels.length = 0;
    this.dogs.length = 0;
    this.turretShots.length = 0;
    this.turretAimYawByMachineId.clear();
    this.turretCooldownByMachineId.clear();
    this.discoveredKennelKeys.clear();
    this.nextKennelUid = 1;
    this.nextDogUid = 1;
    this.initialRingGenerated = false;
    this.lastKennelSectorCx = Number.NaN;
    this.lastKennelSectorCz = Number.NaN;
  }

  /**
   * Ensures wild Sausage Dog Kennels exist outside the starter drop-pod clearing
   * and across explored meadow sectors around `(centerGx, centerGz)`.
   */
  public ensureKennelsAround(
    centerGx: number,
    centerGz: number,
    isTileWater: (gx: number, gz: number) => boolean,
    isTileSolidMachine: (gx: number, gz: number) => boolean,
    hasResourceAt: (gx: number, gz: number) => boolean,
    kennelFrequency: number = 1.0
  ): void {
    const safeFreq = Number.isFinite(kennelFrequency) ? Math.max(0, kennelFrequency) : 1.0;
    if (safeFreq <= 0) {
      return;
    }

    // 1. Starter outer meadow ring: up to 4 wild Kennels ~15..20 tiles from drop-pod in 4 quadrants
    if (!this.initialRingGenerated) {
      this.initialRingGenerated = true;
      const ringAnchors: ReadonlyArray<[number, number]> = [
        [16, 10],
        [-16, 12],
        [13, -16],
        [-15, -14],
      ];
      const desiredInitial = Math.min(
        ringAnchors.length,
        Math.max(1, Math.round(ringAnchors.length * Math.min(1, safeFreq)))
      );
      for (let i = 0; i < desiredInitial; i++) {
        const [baseGx, baseGz] = ringAnchors[i];
        const spot = this.findDryKennelTile(
          baseGx,
          baseGz,
          isTileWater,
          isTileSolidMachine,
          hasResourceAt
        );
        if (spot) {
          const kennel = this.registerKennel(`ring:${i}`, spot.gx, spot.gz);
          if (kennel && this.dogs.length < desiredInitial) {
            this.spawnDogFromKennel(kennel, i * 1.57 + 0.4);
          }
        }
      }
    }

    // 2. Deterministic outer macro-sector Kennels (scaled by kennelFrequency) as the player explores
    const sectorSize = Math.max(
      18,
      Math.min(60, Math.round(36 / Math.sqrt(Math.max(0.16, safeFreq))))
    );
    const scx = Math.floor(centerGx / sectorSize);
    const scz = Math.floor(centerGz / sectorSize);
    if (scx === this.lastKennelSectorCx && scz === this.lastKennelSectorCz) {
      return;
    }
    this.lastKennelSectorCx = scx;
    this.lastKennelSectorCz = scz;
    for (let sx = scx - 1; sx <= scx + 1; sx++) {
      for (let sz = scz - 1; sz <= scz + 1; sz++) {
        if (this.kennels.length >= MAX_SAUSAGE_DOG_KENNELS) return;
        const cellKey = `${sx},${sz}`;
        if (this.discoveredKennelKeys.has(cellKey)) continue;
        this.discoveredKennelKeys.add(cellKey);
        const h1 = hash2D(sx * 3 + 7, sz * 5 + 11);
        const h2 = hash2D(sx * 11 + 3, sz * 7 + 17);
        const candGx = sx * sectorSize + Math.floor(6 + h1 * (sectorSize - 12));
        const candGz = sz * sectorSize + Math.floor(6 + h2 * (sectorSize - 12));
        // Keep well outside inner starter clearing (inner ring covers radius 14..22)
        if (Math.hypot(candGx, candGz) < 24) continue;
        const spot = this.findDryKennelTile(
          candGx,
          candGz,
          isTileWater,
          isTileSolidMachine,
          hasResourceAt
        );
        if (spot) {
          this.registerKennel(cellKey, spot.gx, spot.gz);
        }
      }
    }
  }

  private findDryKennelTile(
    baseGx: number,
    baseGz: number,
    isTileWater: (gx: number, gz: number) => boolean,
    isTileSolidMachine: (gx: number, gz: number) => boolean,
    hasResourceAt: (gx: number, gz: number) => boolean
  ): { gx: number; gz: number } | null {
    for (let r = 0; r <= 6; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = baseGx + dx;
          const gz = baseGz + dz;
          if (Math.hypot(gx, gz) < 12) continue;
          let clear = true;
          for (let ox = -1; ox <= 1 && clear; ox++) {
            for (let oz = -1; oz <= 1 && clear; oz++) {
              if (
                isTileWater(gx + ox, gz + oz) ||
                isTileSolidMachine(gx + ox, gz + oz) ||
                hasResourceAt(gx + ox, gz + oz)
              ) {
                clear = false;
              }
            }
          }
          if (clear) {
            return { gx, gz };
          }
        }
      }
    }
    return null;
  }

  private registerKennel(
    key: string,
    gx: number,
    gz: number
  ): CapytorioSausageDogKennel | null {
    if (this.kennels.length >= MAX_SAUSAGE_DOG_KENNELS) return null;
    this.discoveredKennelKeys.add(key);
    const lx = gx * CAPYTORIO_TILE_SIZE;
    const lz = gz * CAPYTORIO_TILE_SIZE;
    // Avoid overlapping an existing kennel
    for (let i = 0; i < this.kennels.length; i++) {
      if (Math.hypot(this.kennels[i].lx - lx, this.kennels[i].lz - lz) < 16) {
        return null;
      }
    }
    const kennel: CapytorioSausageDogKennel = {
      uid: this.nextKennelUid++,
      gx,
      gz,
      lx,
      lz,
      yaw: Math.atan2(-lx, -lz),
      spawnCooldownSec: 6.0,
    };
    this.kennels.push(kennel);
    return kennel;
  }

  public spawnDogFromKennel(
    kennel: CapytorioSausageDogKennel,
    initialYaw?: number
  ): CapytorioSausageDog | null {
    if (this.dogs.length >= MAX_ACTIVE_SAUSAGE_DOGS) return null;
    const uid = this.nextDogUid++;
    const yaw = initialYaw ?? kennel.yaw + ((uid % 5) - 2) * 0.28;
    const spawnLx = kennel.lx + Math.sin(yaw) * SAUSAGE_DOG_KENNEL_SPAWN_DIST_M;
    const spawnLz = kennel.lz + Math.cos(yaw) * SAUSAGE_DOG_KENNEL_SPAWN_DIST_M;

    const spineX = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
    const spineY = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
    const spineZ = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
    const spineSupportY = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
    const spineYaw = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
    const activeNodes = computeSausageDogSpineNodeCount(0);
    let distBack = 0;
    for (let n = 0; n < MAX_SAUSAGE_DOG_SPINE_NODES; n++) {
      if (n === 1) {
        distBack += SAUSAGE_DOG_HEAD_LINK_M;
      } else if (n === activeNodes - 1) {
        distBack += SAUSAGE_DOG_TAIL_LINK_M;
      } else if (n > 1) {
        distBack += SAUSAGE_DOG_SEG_SPACING_M;
      }
      spineX[n] = spawnLx - Math.sin(yaw) * distBack;
      spineY[n] = 0;
      spineZ[n] = spawnLz - Math.cos(yaw) * distBack;
      spineSupportY[n] = 0;
      spineYaw[n] = yaw;
    }

    const dog: CapytorioSausageDog = {
      uid,
      kennelUid: kennel.uid,
      homeLx: kennel.lx,
      homeLz: kennel.lz,
      lx: spawnLx,
      lz: spawnLz,
      yaw,
      vx: 0,
      vz: 0,
      state: 'patrol',
      targetOrangeUid: null,
      targetTreeUid: null,
      targetLx: spawnLx + Math.sin(yaw) * 6,
      targetLz: spawnLz + Math.cos(yaw) * 6,
      stateTimerSec: 0,
      patrolAngle: yaw,
      nibbleTimerSec: 0,
      hopHeight: 0,
      hopVel: 0,
      gaitPhase: uid * 1.17,
      orangeAlert01: 0,
      boopCooldownSec: 0,
      segmentHp: 35,
      maxSegmentHp: 35,
      carriedItems: [],
      walkDir: 1,
      stuckTimerSec: 0,
      unstuckReverseTimerSec: 0,
      unstuckForwardTimerSec: 0,
      unstuckSteerSign: (uid & 1) === 0 ? 1 : -1,
      unstuckAttemptCount: 0,
      climbCooldownSec: 0,
      lastProgressX: spawnLx,
      lastProgressZ: spawnLz,
      intendedSpeed: 0,
      intendedDistAccum: 0,
      spineX,
      spineY,
      spineZ,
      spineSupportY,
      spineYaw,
      activeSpineNodes: activeNodes,
    };
    this.dogs.push(dog);
    return dog;
  }

  /**
   * Resolves strict OBB non-penetration for any circle `(lx, lz, radius)` against all wild Kennels.
   * Zero heap allocations.
   */
  public resolveCircleAgainstKennels(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    for (let i = 0; i < this.kennels.length; i++) {
      const k = this.kennels[i];
      if (
        resolveCircleObbPush(
          cx,
          cz,
          radius,
          k.lx,
          k.lz,
          k.yaw,
          SAUSAGE_DOG_KENNEL_HALF_W,
          SAUSAGE_DOG_KENNEL_HALF_D,
          SAUSAGE_DOG_KENNEL_CORNER_R,
          _kennelPushScratch
        )
      ) {
        cx = _kennelPushScratch.x;
        cz = _kennelPushScratch.z;
        lastNx = _kennelPushScratch.nx;
        lastNz = _kennelPushScratch.nz;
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

  /**
   * Resolves strict 3D solid-body non-penetration between an external body cylinder
   * `(lx, lz, radius, [minY, maxY])` (e.g. the Capybara player) and EVERY articulated
   * spine node of every Meadow Sausage Dog. Zero heap allocations.
   */
  public resolveCircleAgainstDogs(
    lx: number,
    lz: number,
    radius: number,
    minY: number,
    maxY: number,
    out: CirclePushScratch,
    allowDogYield: boolean = true
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;

    for (let di = 0; di < this.dogs.length; di++) {
      const dog = this.dogs[di];
      const nodeCount = dog.activeSpineNodes;
      for (let ni = 0; ni < nodeCount; ni++) {
        const nodeMinY = dog.spineY[ni];
        const nodeMaxY = nodeMinY + SAUSAGE_DOG_HEIGHT_M;
        if (!rangesOverlap3D(minY, maxY, nodeMinY, nodeMaxY)) continue;

        const nodeRad = getSausageDogNodeRadius(ni);
        const nx = dog.spineX[ni];
        const nz = dog.spineZ[ni];
        if (resolveCircleCirclePush(cx, cz, radius, nx, nz, nodeRad, _dogYieldScratch)) {
          const pushX = _dogYieldScratch.x - cx;
          const pushZ = _dogYieldScratch.z - cz;
          if (allowDogYield) {
            cx += pushX * 0.72;
            cz += pushZ * 0.72;
            dog.spineX[ni] -= pushX * 0.28;
            dog.spineZ[ni] -= pushZ * 0.28;
            if (ni === 0) {
              dog.lx = dog.spineX[0];
              dog.lz = dog.spineZ[0];
            }
          } else {
            cx = _dogYieldScratch.x;
            cz = _dogYieldScratch.z;
          }
          lastNx = _dogYieldScratch.nx;
          lastNz = _dogYieldScratch.nz;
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

  /**
   * Playfully boops the nearest Sausage Dog within `radius` of `(localX, localZ)` (checking
   * head AND articulated torso nodes so bumping any part of an elongated pup works cleanly),
   * popping 1 carried orange cleanly back onto dry ground (`spilledItems`) and shrinking the dog.
   */
  public boopDogNear(
    localX: number,
    localZ: number,
    radius: number,
    spawnFallenOrange: CapytorioSausageDogStepContext['spawnFallenOrange'],
    onDogBooped?: CapytorioSausageDogStepContext['onDogBooped']
  ): { booped: boolean; poppedItem: CapytorioItemId | null; dog: CapytorioSausageDog | null } {
    let best: CapytorioSausageDog | null = null;
    let bestDistSq = radius * radius;
    for (let i = 0; i < this.dogs.length; i++) {
      const d = this.dogs[i];
      if (d.boopCooldownSec > 0) continue;
      const nodeCount = d.activeSpineNodes;
      for (let ni = 0; ni < nodeCount; ni++) {
        const dx = d.spineX[ni] - localX;
        const dz = d.spineZ[ni] - localZ;
        const distSq = dx * dx + dz * dz;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          best = d;
        }
      }
    }
    if (!best) return NO_BOOP_RESULT;

    const popped = this.popCarriedItemFromDog(best, localX, localZ, spawnFallenOrange);
    best.boopCooldownSec = 0.65;
    best.hopVel = Math.max(best.hopVel, 3.8);
    if (best.carriedItems.length === 0) {
      best.state = 'spooked_retreat';
      best.stateTimerSec = 0;
      best.targetOrangeUid = null;
      best.targetTreeUid = null;
    }
    onDogBooped?.(best, popped);
    return { booped: true, poppedItem: popped, dog: best };
  }

  private popCarriedItemFromDog(
    dog: CapytorioSausageDog,
    awayFromLx: number,
    awayFromLz: number,
    spawnFallenOrange: CapytorioSausageDogStepContext['spawnFallenOrange']
  ): CapytorioItemId | null {
    if (dog.carriedItems.length === 0) return null;
    const item = dog.carriedItems.pop()!;
    dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
    const popNode = Math.min(dog.activeSpineNodes - 1, Math.max(1, dog.carriedItems.length + 1));
    const px = dog.spineX[popNode];
    const pz = dog.spineZ[popNode];
    let dx = px - awayFromLx;
    let dz = pz - awayFromLz;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) {
      dx = Math.cos(dog.yaw);
      dz = -Math.sin(dog.yaw);
    } else {
      dx /= d;
      dz /= d;
    }
    // Pop cleanly onto dry land with brief grace so the player sees it bounce off the dog's back
    spawnFallenOrange(px, 1.32, pz, dx * 2.4, 3.3, dz * 2.4, 0.35);
    return item;
  }

  /**
   * Advances all Kennels, Sausage Dogs, orange attraction, articulated PBD spines,
   * and non-lethal turret defense by `dt` seconds.
   */
  public step(ctx: CapytorioSausageDogStepContext): void {
    const dt = Math.min(0.05, Math.max(0.001, ctx.dt));
    const kennelFreq =
      ctx.kennelFrequency === undefined || !Number.isFinite(ctx.kennelFrequency)
        ? 1.0
        : Math.max(0, ctx.kennelFrequency);

    if (kennelFreq <= 0) {
      if (this.kennels.length > 0 || this.dogs.length > 0) {
        this.reset();
      }
      return;
    }

    // Ensure nearby wild Kennels exist around the player
    const heroGx = Math.round(ctx.heroLocalX / CAPYTORIO_TILE_SIZE);
    const heroGz = Math.round(ctx.heroLocalZ / CAPYTORIO_TILE_SIZE);
    this.ensureKennelsAround(
      heroGx,
      heroGz,
      ctx.isTileWater,
      ctx.isTileSolidMachine,
      ctx.hasResourceAt,
      kennelFreq
    );

    // Decay active turret tracer FX
    for (let i = this.turretShots.length - 1; i >= 0; i--) {
      const s = this.turretShots[i];
      s.ageSec += dt;
      if (s.ageSec >= s.durationSec) {
        this.turretShots.splice(i, 1);
      }
    }

    const inactive = ctx.peaceful || ctx.tutorialPaused;

    // Count fallen oranges for Kennel dispatch responsiveness
    let hasAnyFallenOrange = false;
    let firstOrangeLx = 0;
    let firstOrangeLz = 0;
    for (let i = 0; i < ctx.spilledItems.length; i++) {
      if (ctx.spilledItems[i].item === 'orange') {
        hasAnyFallenOrange = true;
        firstOrangeLx = ctx.spilledItems[i].lx;
        firstOrangeLz = ctx.spilledItems[i].lz;
        break;
      }
    }

    // Maintain up to 2 playful pups per nearby Kennel (and dispatch quickly if oranges drop!)
    if (!inactive && this.dogs.length < MAX_ACTIVE_SAUSAGE_DOGS) {
      for (let ki = 0; ki < this.kennels.length; ki++) {
        const kennel = this.kennels[ki];
        kennel.spawnCooldownSec = Math.max(0, kennel.spawnCooldownSec - dt);
        const distToHero = Math.hypot(kennel.lx - ctx.heroLocalX, kennel.lz - ctx.heroLocalZ);
        const distToOrange = hasAnyFallenOrange
          ? Math.hypot(kennel.lx - firstOrangeLx, kennel.lz - firstOrangeLz)
          : 9999;
        if (distToHero > 86 && distToOrange > 76) continue;

        let ownedCount = 0;
        for (let di = 0; di < this.dogs.length; di++) {
          if (this.dogs[di].kennelUid === kennel.uid) ownedCount++;
        }
        const desiredPerKennel = distToOrange <= 76 ? 2 : 1;
        if (
          ownedCount < desiredPerKennel &&
          (kennel.spawnCooldownSec <= 0 || (hasAnyFallenOrange && ownedCount === 0))
        ) {
          this.spawnDogFromKennel(kennel);
          kennel.spawnCooldownSec = 18.0;
          if (this.dogs.length >= MAX_ACTIVE_SAUSAGE_DOGS) break;
        }
      }
    }

    _claimedOrangeUidsScratch.clear();

    for (let i = 0; i < this.dogs.length; i++) {
      const dog = this.dogs[i];
      dog.stateTimerSec += dt;
      dog.intendedSpeed = 0;
      if (dog.boopCooldownSec > 0) {
        dog.boopCooldownSec = Math.max(0, dog.boopCooldownSec - dt);
      }
      if (dog.climbCooldownSec > 0) {
        dog.climbCooldownSec = Math.max(0, dog.climbCooldownSec - dt);
      }

      // In peaceful / tutorial mode, trot peacefully home to Kennel & snooze
      if (inactive) {
        dog.targetOrangeUid = null;
        dog.targetTreeUid = null;
        dog.orangeAlert01 = Math.max(0, dog.orangeAlert01 - dt * 2.5);
        const dHome = Math.hypot(dog.homeLx - dog.lx, dog.homeLz - dog.lz);
        if (dHome > 4.4) {
          this.steerDogToward(dog, dog.homeLx, dog.homeLz, 3.2, dt, ctx);
        } else {
          dog.walkDir = 1;
          dog.unstuckReverseTimerSec = 0;
          dog.vx *= Math.exp(-8 * dt);
          dog.vz *= Math.exp(-8 * dt);
          dog.state = 'patrol';
        }
        this.updateDogSpineAndGait(dog, dt);
        continue;
      }

      // 1. Spooked retreat back to Kennel (100% non-lethal cooldown)
      if (dog.state === 'spooked_retreat') {
        dog.orangeAlert01 = Math.max(0, dog.orangeAlert01 - dt * 3.0);
        const dHome = Math.hypot(dog.homeLx - dog.lx, dog.homeLz - dog.lz);
        if (dHome <= 4.2 || dog.stateTimerSec >= 12.0) {
          dog.state = 'patrol';
          dog.stateTimerSec = 0;
          dog.walkDir = 1;
          dog.unstuckReverseTimerSec = 0;
        } else {
          this.steerDogToward(dog, dog.homeLx, dog.homeLz, 5.6, dt, ctx);
        }
        this.updateDogSpineAndGait(dog, dt);
        continue;
      }

      // 2. Active nibbling pause after catching a fallen orange
      if (dog.state === 'nibbling_orange') {
        dog.orangeAlert01 = Math.min(1, dog.orangeAlert01 + dt * 4.0);
        dog.nibbleTimerSec -= dt;
        dog.walkDir = 1;
        dog.unstuckReverseTimerSec = 0;
        dog.vx *= Math.exp(-10 * dt);
        dog.vz *= Math.exp(-10 * dt);
        if (dog.nibbleTimerSec <= 0) {
          dog.state = dog.carriedItems.length >= 8 ? 'returning_kennel' : 'patrol';
          dog.stateTimerSec = 0;
        }
        this.updateDogSpineAndGait(dog, dt);
        continue;
      }

      // 3. Fallen Orange Attraction: highest-priority target whenever capacity allows!
      const canCarryMore = dog.carriedItems.length < SAUSAGE_DOG_MAX_SEGMENTS - 1;
      let chosenOrangeIdx = -1;
      if (canCarryMore && ctx.spilledItems.length > 0) {
        chosenOrangeIdx = this.findBestFallenOrangeIndex(
          dog,
          ctx.spilledItems,
          _claimedOrangeUidsScratch
        );
      }

      if (chosenOrangeIdx >= 0) {
        const orange = ctx.spilledItems[chosenOrangeIdx];
        _claimedOrangeUidsScratch.add(orange.uid);
        const wasChasing = dog.state === 'chasing_orange';
        dog.state = 'chasing_orange';
        dog.targetOrangeUid = orange.uid;
        dog.targetTreeUid = null;
        dog.targetLx = orange.lx;
        dog.targetLz = orange.lz;
        dog.orangeAlert01 = Math.min(1, dog.orangeAlert01 + dt * 3.8);

        if (!wasChasing && dog.hopHeight <= 0.01) {
          // Cute excited alert hop when spotting a fallen orange!
          dog.hopVel = Math.max(dog.hopVel, 2.6);
        }

        const dist = Math.hypot(orange.lx - dog.lx, orange.lz - dog.lz);
        if (dist <= 1.55 && orange.y <= 0.95 && dog.spineY[0] <= 0.95) {
          // Chomp & collect the fallen orange onto its elongated sausage back!
          ctx.removeSpilledItemByIndex(chosenOrangeIdx);
          dog.carriedItems.push('orange');
          dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
          this.extendTailNodeForNewSegment(dog);
          dog.state = 'nibbling_orange';
          dog.nibbleTimerSec = 0.32;
          dog.stateTimerSec = 0;
          dog.targetOrangeUid = null;
          dog.walkDir = 1;
          dog.unstuckReverseTimerSec = 0;
          dog.hopVel = Math.max(dog.hopVel, 3.2);
          ctx.onOrangeStolen?.(dog);
        } else {
          // Sprint eagerly toward the fallen orange!
          this.steerDogToward(dog, orange.lx, orange.lz, 4.9, dt, ctx);
        }
        this.nudgeTreesNearDog(dog, ctx);
        this.updateDogSpineAndGait(dog, dt);
        continue;
      }

      // 4. Secondary attraction: playfully chase & bump nearby rolling felled trees that still have oranges!
      let chosenTree: CapytorioFallenTree | null = null;
      if (canCarryMore && ctx.fallenTrees.length > 0) {
        let bestTreeDistSq = SAUSAGE_DOG_TREE_CHASE_RADIUS_M * SAUSAGE_DOG_TREE_CHASE_RADIUS_M;
        for (let ti = 0; ti < ctx.fallenTrees.length; ti++) {
          const ft = ctx.fallenTrees[ti];
          if (ft.orangesRemaining <= 0) continue;
          computeFallenTreeMidpoint(ft, _treeMidScratch);
          const dx = _treeMidScratch.x - dog.lx;
          const dz = _treeMidScratch.z - dog.lz;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestTreeDistSq) {
            bestTreeDistSq = dSq;
            chosenTree = ft;
          }
        }
      }

      if (chosenTree) {
        computeFallenTreeMidpoint(chosenTree, _treeMidScratch);
        dog.state = 'chasing_tree';
        dog.targetOrangeUid = null;
        dog.targetTreeUid = chosenTree.uid;
        dog.targetLx = _treeMidScratch.x;
        dog.targetLz = _treeMidScratch.z;
        dog.orangeAlert01 = Math.min(1, dog.orangeAlert01 + dt * 2.4);
        this.steerDogToward(dog, _treeMidScratch.x, _treeMidScratch.z, 4.2, dt, ctx);
        this.nudgeTreesNearDog(dog, ctx);
        this.updateDogSpineAndGait(dog, dt);
        continue;
      }

      // 5. Return to Kennel if carrying oranges & no more oranges nearby, else patrol around Kennel
      dog.targetOrangeUid = null;
      dog.targetTreeUid = null;
      dog.orangeAlert01 = Math.max(0, dog.orangeAlert01 - dt * 1.8);

      if (dog.carriedItems.length > 0 && (dog.state === 'returning_kennel' || dog.stateTimerSec >= 6.0)) {
        dog.state = 'returning_kennel';
        const dHome = Math.hypot(dog.homeLx - dog.lx, dog.homeLz - dog.lz);
        if (dHome <= 4.3) {
          dog.state = 'patrol';
          dog.stateTimerSec = 0;
        } else {
          this.steerDogToward(dog, dog.homeLx, dog.homeLz, 3.4, dt, ctx);
        }
      } else {
        dog.state = 'patrol';
        const distToTarget = Math.hypot(dog.targetLx - dog.lx, dog.targetLz - dog.lz);
        if (distToTarget < 1.8 || dog.stateTimerSec > 5.5) {
          dog.stateTimerSec = 0;
          dog.patrolAngle += 1.25 + ((dog.uid * 17) % 7) * 0.22;
          const orbitRadius = 6.2 + ((dog.uid * 13) % 5) * 1.4;
          dog.targetLx = dog.homeLx + Math.cos(dog.patrolAngle) * orbitRadius;
          dog.targetLz = dog.homeLz + Math.sin(dog.patrolAngle) * orbitRadius;
        }
        this.steerDogToward(dog, dog.targetLx, dog.targetLz, 2.55, dt, ctx);
      }

      this.nudgeTreesNearDog(dog, ctx);
      this.updateDogSpineAndGait(dog, dt);
    }

    // 5A. True 3D vertical jump, obstacle/dog climbing deck support, and 3D spine arching
    if (this.dogs.length > 0) {
      this.updateAllDogsVerticalClimb(dt, ctx);
    }

    // 5B. Coupled 3D elastic PBD solid-body collision solver across ALL Sausage Dog spine nodes:
    // enforces non-penetration against other dogs, own non-adjacent segments, Capybara player,
    // felled rolling trees, Kennels, standing trees, solid buildings, water, and parked UFO,
    // while allowing elevated jumping/climbing nodes to pass cleanly over lower dogs & obstacles.
    if (this.dogs.length > 0) {
      this.resolveAllDogSolidBodyCollisions(ctx);
    }

    // 5C. Bidirectional unstuck detection: smoothly back up in reverse (caboose-led), turn,
    // or jump & climb over blocking dogs/obstacles when progress stalls.
    if (this.dogs.length > 0) {
      this.updateAllDogsStuckRecovery(dt, ctx);
    }

    // 6. Non-lethal automated turret counterplay (Gun turret & Laser turret)
    if (!inactive && ctx.turrets.length > 0 && this.dogs.length > 0) {
      this.stepTurretCounterplay(dt, ctx);
    } else {
      this.turretAimYawByMachineId.clear();
    }
  }

  private findBestFallenOrangeIndex(
    dog: CapytorioSausageDog,
    spilledItems: CapytorioSpilledItemRef[],
    claimedUids: Set<number>
  ): number {
    const maxDistSq = SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M * SAUSAGE_DOG_ORANGE_SCENT_RADIUS_M;
    let bestUnclaimedIdx = -1;
    let bestUnclaimedScore = maxDistSq;
    let bestAnyIdx = -1;
    let bestAnyDistSq = maxDistSq;

    for (let i = 0; i < spilledItems.length; i++) {
      const sp = spilledItems[i];
      if (sp.item !== 'orange') continue;
      const dx = sp.lx - dog.lx;
      const dz = sp.lz - dog.lz;
      const distSq = dx * dx + dz * dz;
      if (distSq > maxDistSq) continue;

      // Slight stickiness bonus for currently tracked orange so dogs don't jitter
      const stickyFactor = sp.uid === dog.targetOrangeUid ? 0.82 : 1.0;
      const score = distSq * stickyFactor;

      if (distSq < bestAnyDistSq) {
        bestAnyDistSq = distSq;
        bestAnyIdx = i;
      }
      if (!claimedUids.has(sp.uid) && score < bestUnclaimedScore) {
        bestUnclaimedScore = score;
        bestUnclaimedIdx = i;
      }
    }

    return bestUnclaimedIdx >= 0 ? bestUnclaimedIdx : bestAnyIdx;
  }

  private steerDogToward(
    dog: CapytorioSausageDog,
    goalLx: number,
    goalLz: number,
    speed: number,
    dt: number,
    ctx: CapytorioSausageDogStepContext
  ): void {
    // If actively backing out in reverse (caboose-led), run smooth reverse locomotion!
    if (dog.unstuckReverseTimerSec > 0 && dog.spineY[0] <= 0.22) {
      this.steerDogReverse(dog, speed, dt, ctx);
      return;
    }

    dog.walkDir = 1;
    dog.intendedSpeed = speed;

    const dx = goalLx - dog.lx;
    const dz = goalLz - dog.lz;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) {
      dog.intendedSpeed = 0;
      dog.vx *= Math.exp(-8 * dt);
      dog.vz *= Math.exp(-8 * dt);
      return;
    }

    let desiredYaw = Math.atan2(dx, dz);
    // Smooth escape bias when driving forward right after backing out of a jam
    if (dog.unstuckForwardTimerSec > 0) {
      dog.unstuckForwardTimerSec = Math.max(0, dog.unstuckForwardTimerSec - dt);
      // While actively climbing over an obstacle, steer cleanly straight across rather than veering off
      if (dog.spineY[0] <= 0.35 && dog.hopVel <= 0.5) {
        const biasWeight = Math.min(1, dog.unstuckForwardTimerSec / 0.55);
        desiredYaw = normalizeSignedAngle(desiredYaw + dog.unstuckSteerSign * 0.78 * biasWeight);
      }
    }

    const diff = normalizeSignedAngle(desiredYaw - dog.yaw);
    const maxTurn = 5.4 * dt;
    dog.yaw = normalizeSignedAngle(
      dog.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff))
    );

    const stepSpeed = Math.min(speed, dist / Math.max(dt, 0.016));
    let nextLx = dog.lx + Math.sin(dog.yaw) * stepSpeed * dt;
    let nextLz = dog.lz + Math.cos(dog.yaw) * stepSpeed * dt;

    // Obstacle-aware solid steering (respecting 3D climb height when jumping/climbing over obstacles)
    const headY = dog.spineY[0];
    const hitStatic = this.resolveNodeStaticObstacles(
      nextLx,
      nextLz,
      SAUSAGE_DOG_HEAD_RADIUS_M,
      headY,
      ctx,
      _steerPushScratch
    );
    if (hitStatic) {
      nextLx = _steerPushScratch.x;
      nextLz = _steerPushScratch.z;
      const moveX = nextLx - dog.lx;
      const moveZ = nextLz - dog.lz;
      const moved = Math.hypot(moveX, moveZ);
      if (moved < stepSpeed * dt * 0.35) {
        // Gently steer tangentially around obstacle normals (rate-limited yaw, NEVER instant snap!)
        const sideSign = dog.unstuckSteerSign;
        const tangX = -_steerPushScratch.nz * sideSign;
        const tangZ = _steerPushScratch.nx * sideSign;
        const altLx = dog.lx + tangX * stepSpeed * dt;
        const altLz = dog.lz + tangZ * stepSpeed * dt;
        if (
          !this.resolveNodeStaticObstacles(
            altLx,
            altLz,
            SAUSAGE_DOG_HEAD_RADIUS_M,
            headY,
            ctx,
            _steerPushScratch
          )
        ) {
          nextLx = altLx;
          nextLz = altLz;
          const tangYaw = Math.atan2(tangX, tangZ);
          const tangDiff = normalizeSignedAngle(tangYaw - dog.yaw);
          dog.yaw = normalizeSignedAngle(
            dog.yaw + Math.max(-maxTurn, Math.min(maxTurn, tangDiff))
          );
        } else {
          const altLx2 = dog.lx - tangX * stepSpeed * dt;
          const altLz2 = dog.lz - tangZ * stepSpeed * dt;
          if (
            !this.resolveNodeStaticObstacles(
              altLx2,
              altLz2,
              SAUSAGE_DOG_HEAD_RADIUS_M,
              headY,
              ctx,
              _steerPushScratch
            )
          ) {
            nextLx = altLx2;
            nextLz = altLz2;
            const tangYaw2 = Math.atan2(-tangX, -tangZ);
            const tangDiff2 = normalizeSignedAngle(tangYaw2 - dog.yaw);
            dog.yaw = normalizeSignedAngle(
              dog.yaw + Math.max(-maxTurn, Math.min(maxTurn, tangDiff2))
            );
          }
        }
      } else {
        const slideYaw = Math.atan2(moveX, moveZ);
        const slideDiff = normalizeSignedAngle(slideYaw - dog.yaw);
        dog.yaw = normalizeSignedAngle(
          dog.yaw + Math.max(-maxTurn, Math.min(maxTurn, slideDiff))
        );
      }
    }

    dog.vx = (nextLx - dog.lx) / dt;
    dog.vz = (nextLz - dog.lz) / dt;
    dog.lx = nextLx;
    dog.lz = nextLz;
  }

  /**
   * Smooth caboose-led reverse locomotion allowing long Sausage Dogs to walk backward
   * out of tight corners, dead-ends, or tangles without snapping or jackknifing.
   */
  private steerDogReverse(
    dog: CapytorioSausageDog,
    forwardSpeed: number,
    dt: number,
    ctx: CapytorioSausageDogStepContext
  ): void {
    const lastNode = dog.activeSpineNodes - 1;
    dog.walkDir = -1;
    const revSpeed = Math.min(3.4, Math.max(2.0, forwardSpeed * 0.78));
    dog.intendedSpeed = revSpeed;
    dog.unstuckReverseTimerSec = Math.max(0, dog.unstuckReverseTimerSec - dt);

    // Caboose walks backward along -spineYaw[lastNode], gently arcing outward to swing clear
    const currentCabYaw = dog.spineYaw[lastNode];
    const desiredBackMoveYaw = normalizeSignedAngle(
      currentCabYaw + Math.PI + dog.unstuckSteerSign * 0.42
    );
    const curX = dog.spineX[lastNode];
    const curZ = dog.spineZ[lastNode];
    let nextX = curX + Math.sin(desiredBackMoveYaw) * revSpeed * dt;
    let nextZ = curZ + Math.cos(desiredBackMoveYaw) * revSpeed * dt;

    if (
      this.resolveNodeStaticObstacles(
        nextX,
        nextZ,
        SAUSAGE_DOG_BODY_RADIUS_M,
        dog.spineY[lastNode],
        ctx,
        _steerPushScratch
      )
    ) {
      nextX = _steerPushScratch.x;
      nextZ = _steerPushScratch.z;
      const moved = Math.hypot(nextX - curX, nextZ - curZ);
      if (moved < revSpeed * dt * 0.25) {
        // Caboose is also pinned behind — stop reversing and prepare a forward turn or climb-jump!
        dog.unstuckReverseTimerSec = 0;
        dog.walkDir = 1;
        dog.unstuckForwardTimerSec = 0.95;
        dog.lastProgressX = dog.spineX[0];
        dog.lastProgressZ = dog.spineZ[0];
        const climbY = this.probeBlockingClimbTargetY(dog, ctx);
        if (climbY > 0 && dog.climbCooldownSec <= 0) {
          this.triggerDogClimbJump(dog, climbY);
        }
        return;
      }
    }

    const moveX = nextX - curX;
    const moveZ = nextZ - curZ;
    dog.spineX[lastNode] = nextX;
    dog.spineZ[lastNode] = nextZ;
    if (moveX * moveX + moveZ * moveZ > 1e-6) {
      // Keep caboose yaw anatomically forward (opposite backward travel direction), rate-limited
      const targetForwardYaw = normalizeSignedAngle(Math.atan2(-moveX, -moveZ));
      const yawDiff = normalizeSignedAngle(targetForwardYaw - currentCabYaw);
      const maxTurn = 4.2 * dt;
      dog.spineYaw[lastNode] = normalizeSignedAngle(
        currentCabYaw + Math.max(-maxTurn, Math.min(maxTurn, yawDiff))
      );
    }

    dog.vx = moveX / dt;
    dog.vz = moveZ / dt;

    if (dog.unstuckReverseTimerSec <= 0) {
      // Smoothly shift back into forward locomotion with an escape turn bias
      dog.walkDir = 1;
      dog.unstuckForwardTimerSec = 0.95;
      dog.lastProgressX = dog.spineX[0];
      dog.lastProgressZ = dog.spineZ[0];
    }
  }

  /**
   * Launches a realistic 3D forward jump onto and over a blocking Sausage Dog or obstacle.
   */
  public triggerDogClimbJump(dog: CapytorioSausageDog, targetDeckY: number): void {
    const safeDeck = Math.min(SAUSAGE_DOG_MAX_STACK_Y, Math.max(0.55, targetDeckY));
    const neededApex = safeDeck + 0.52;
    const launchVel = Math.sqrt(2 * SAUSAGE_DOG_GRAVITY_MPS2 * neededApex);
    dog.walkDir = 1;
    dog.unstuckReverseTimerSec = 0;
    dog.unstuckForwardTimerSec = 0;
    dog.hopVel = Math.max(dog.hopVel, launchVel);
    dog.climbCooldownSec = 1.15;
    dog.stuckTimerSec = 0;
  }

  /**
   * Probes directly ahead of the Sausage Dog's head (`0.9m..1.65m` forward) to determine whether
   * a climbable dog/log/obstacle is blocking its path. Returns target deck height (> 0), or
   * `-1` if water is ahead (dogs never jump into water), or `0` if nothing climbable is ahead.
   */
  private probeBlockingClimbTargetY(
    dog: CapytorioSausageDog,
    ctx: CapytorioSausageDogStepContext
  ): number {
    const fwdX = Math.sin(dog.yaw);
    const fwdZ = Math.cos(dog.yaw);
    const probeX = dog.lx + fwdX * 1.15;
    const probeZ = dog.lz + fwdZ * 1.15;

    // Never jump into water (check both probe and landing spot beyond obstacle)
    const probeGx = Math.round(probeX / CAPYTORIO_TILE_SIZE);
    const probeGz = Math.round(probeZ / CAPYTORIO_TILE_SIZE);
    const farGx = Math.round((dog.lx + fwdX * 2.8) / CAPYTORIO_TILE_SIZE);
    const farGz = Math.round((dog.lz + fwdZ * 2.8) / CAPYTORIO_TILE_SIZE);
    if (ctx.isTileWater(probeGx, probeGz) || ctx.isTileWater(farGx, farGz)) {
      return -1;
    }

    let bestClimbY = 0;

    // 1. Another Sausage Dog directly blocking in front
    for (let i = 0; i < this.dogs.length; i++) {
      const other = this.dogs[i];
      if (other === dog) continue;
      const oNodes = other.activeSpineNodes;
      for (let nb = 0; nb < oNodes; nb++) {
        const minSep = SAUSAGE_DOG_HEAD_RADIUS_M + getSausageDogNodeRadius(nb) + 0.35;
        const dx = probeX - other.spineX[nb];
        const dz = probeZ - other.spineZ[nb];
        if (dx * dx + dz * dz <= minSep * minSep) {
          const deck = Math.min(
            SAUSAGE_DOG_MAX_STACK_Y,
            other.spineY[nb] + SAUSAGE_DOG_CLIMB_OVER_DOG_Y
          );
          if (deck > bestClimbY) bestClimbY = deck;
        }
      }
    }
    if (bestClimbY > 0) return bestClimbY;

    // 2. Dog's own coiled torso/tail directly blocking its head
    for (let j = 2; j < dog.activeSpineNodes; j++) {
      const minSep = SAUSAGE_DOG_HEAD_RADIUS_M + getSausageDogNodeRadius(j) + 0.28;
      const dx = probeX - dog.spineX[j];
      const dz = probeZ - dog.spineZ[j];
      if (dx * dx + dz * dz <= minSep * minSep) {
        return Math.min(
          SAUSAGE_DOG_MAX_STACK_Y,
          dog.spineY[j] + SAUSAGE_DOG_CLIMB_OVER_DOG_Y * 0.9
        );
      }
    }

    // 3. Felled rolling tree log
    for (let fi = 0; fi < ctx.fallenTrees.length; fi++) {
      if (
        resolveCircleAgainstFallenTree(
          probeX,
          probeZ,
          SAUSAGE_DOG_HEAD_RADIUS_M + 0.25,
          0,
          1.2,
          ctx.fallenTrees[fi],
          _dogPushScratch
        )
      ) {
        return SAUSAGE_DOG_CLIMB_OVER_LOG_Y;
      }
    }

    // 4. Solid factory machines or standing trees
    if (
      (ctx.resolveSolidMachinePush &&
        ctx.resolveSolidMachinePush(probeX, probeZ, SAUSAGE_DOG_HEAD_RADIUS_M + 0.25, _dogPushScratch)) ||
      (ctx.resolveStandingTreePush &&
        ctx.resolveStandingTreePush(probeX, probeZ, SAUSAGE_DOG_HEAD_RADIUS_M + 0.25, _dogPushScratch)) ||
      (!ctx.resolveSolidMachinePush && ctx.isTileSolidMachine(probeGx, probeGz))
    ) {
      return SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y;
    }

    // 5. Wild Kennel edge
    if (
      this.resolveCircleAgainstKennels(
        probeX,
        probeZ,
        SAUSAGE_DOG_HEAD_RADIUS_M + 0.25,
        _dogPushScratch
      )
    ) {
      return SAUSAGE_DOG_CLIMB_OVER_KENNEL_Y;
    }

    return 0;
  }

  /**
   * Computes true 3D per-node climbing support surfaces (other Sausage Dogs, own coiled segments,
   * felled logs, solid obstacles/kennels), integrates jump gravity on the active leader, and
   * arches the full 3D spine via `solveSpineVerticalCoupling`. Zero heap allocations.
   */
  private updateAllDogsVerticalClimb(dt: number, ctx: CapytorioSausageDogStepContext): void {
    const dogCount = this.dogs.length;
    const fallenTrees = ctx.fallenTrees;
    const fallenCount = fallenTrees.length;

    for (let dIdx = 0; dIdx < dogCount; dIdx++) {
      const dog = this.dogs[dIdx];
      const nodeCount = dog.activeSpineNodes;
      const isBack = dog.walkDir < 0;
      const leaderIdx = isBack ? nodeCount - 1 : 0;

      // Sample per-node elevated climb support surface
      for (let ni = 0; ni < nodeCount; ni++) {
        const prevNeighbor = isBack
          ? Math.min(nodeCount - 1, ni + 1)
          : Math.max(0, ni - 1);
        const nodeY = dog.spineY[ni];
        const neighborY = dog.spineY[prevNeighbor];
        const canStepOnto =
          ni === leaderIdx
            ? nodeY >= 0.25 || dog.hopVel > 0.8
            : nodeY >= 0.22 || neighborY >= 0.42;

        if (!canStepOnto) {
          dog.spineSupportY[ni] = 0;
          continue;
        }

        const nx = dog.spineX[ni];
        const nz = dog.spineZ[ni];
        const rNode = getSausageDogNodeRadius(ni);
        let sup = 0;

        // A. Climb onto another Sausage Dog's back
        for (let oIdx = 0; oIdx < dogCount; oIdx++) {
          if (oIdx === dIdx) continue;
          const other = this.dogs[oIdx];
          const oNodes = other.activeSpineNodes;
          for (let nb = 0; nb < oNodes; nb++) {
            const minSep = rNode + getSausageDogNodeRadius(nb) + 0.14;
            const dx = nx - other.spineX[nb];
            const dz = nz - other.spineZ[nb];
            if (dx * dx + dz * dz > minSep * minSep) continue;
            const otherY = other.spineY[nb];
            if (nodeY >= otherY + 0.34 || (ni !== leaderIdx && neighborY >= otherY + 0.45)) {
              const deck = Math.min(
                SAUSAGE_DOG_MAX_STACK_Y,
                otherY + SAUSAGE_DOG_CLIMB_OVER_DOG_Y
              );
              if (deck > sup) sup = deck;
            }
          }
        }

        // B. Climb over own coiled tail/body segments (|ni - nj| >= 2)
        for (let nj = 0; nj < nodeCount; nj++) {
          if (Math.abs(ni - nj) < 2) continue;
          const minSep = rNode + getSausageDogNodeRadius(nj) + 0.10;
          const dx = nx - dog.spineX[nj];
          const dz = nz - dog.spineZ[nj];
          if (dx * dx + dz * dz > minSep * minSep) continue;
          const lowerY = dog.spineY[nj];
          if (nodeY >= lowerY + 0.34 || (ni !== leaderIdx && neighborY >= lowerY + 0.45)) {
            const deck = Math.min(
              SAUSAGE_DOG_MAX_STACK_Y,
              lowerY + SAUSAGE_DOG_CLIMB_OVER_DOG_Y * 0.9
            );
            if (deck > sup) sup = deck;
          }
        }

        // C. Climb over felled rolling logs
        if (fallenCount > 0 && (nodeY >= 0.24 || (ni !== leaderIdx && neighborY >= 0.38))) {
          for (let fi = 0; fi < fallenCount; fi++) {
            if (
              resolveCircleAgainstFallenTree(
                nx,
                nz,
                rNode,
                0,
                1.2,
                fallenTrees[fi],
                _dogPushScratch
              )
            ) {
              if (SAUSAGE_DOG_CLIMB_OVER_LOG_Y > sup) {
                sup = SAUSAGE_DOG_CLIMB_OVER_LOG_Y;
              }
            }
          }
        }

        // D. Climb over solid machines, standing trees, or Kennel edges (NEVER water)
        if (nodeY >= 0.48 || (ni !== leaderIdx && neighborY >= 0.65)) {
          const gx = Math.round(nx / CAPYTORIO_TILE_SIZE);
          const gz = Math.round(nz / CAPYTORIO_TILE_SIZE);
          if (!ctx.isTileWater(gx, gz)) {
            if (
              (ctx.resolveSolidMachinePush &&
                ctx.resolveSolidMachinePush(nx, nz, rNode, _dogPushScratch)) ||
              (ctx.resolveStandingTreePush &&
                ctx.resolveStandingTreePush(nx, nz, rNode, _dogPushScratch)) ||
              (!ctx.resolveSolidMachinePush && ctx.isTileSolidMachine(gx, gz))
            ) {
              if (SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y > sup) {
                sup = SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y;
              }
            }
            if (this.resolveCircleAgainstKennels(nx, nz, rNode, _dogPushScratch)) {
              if (SAUSAGE_DOG_CLIMB_OVER_KENNEL_Y > sup) {
                sup = SAUSAGE_DOG_CLIMB_OVER_KENNEL_Y;
              }
            }
          }
        }

        dog.spineSupportY[ni] = sup;
      }

      // Integrate leader vertical jump & gravity against its local support deck
      const leaderFloor = dog.spineSupportY[leaderIdx];
      if (dog.spineY[leaderIdx] > leaderFloor || dog.hopVel !== 0) {
        dog.hopVel -= SAUSAGE_DOG_GRAVITY_MPS2 * dt;
        dog.spineY[leaderIdx] += dog.hopVel * dt;
        if (dog.spineY[leaderIdx] <= leaderFloor) {
          dog.spineY[leaderIdx] = leaderFloor;
          if (dog.hopVel < 0) dog.hopVel = 0;
        }
      } else {
        dog.spineY[leaderIdx] = leaderFloor;
      }

      // Smoothly couple all trailing spine nodes in 3D along the climbing arch
      solveSpineVerticalCoupling(
        dog.spineX,
        dog.spineY,
        dog.spineZ,
        dog.spineSupportY,
        nodeCount,
        isBack,
        dt,
        SAUSAGE_DOG_SEG_SPACING_M,
        SAUSAGE_DOG_HEAD_LINK_M,
        SAUSAGE_DOG_TAIL_LINK_M,
        0.65
      );

      dog.hopHeight = dog.spineY[0];
    }
  }

  /**
   * Monitors windowed post-collision net travel for every active Sausage Dog and smoothly triggers
   * caboose-led reverse backing-out or 3D jump-and-climb recovery when progress stalls or oscillates.
   */
  private updateAllDogsStuckRecovery(dt: number, ctx: CapytorioSausageDogStepContext): void {
    for (let i = 0; i < this.dogs.length; i++) {
      const dog = this.dogs[i];
      const leaderIdx = dog.walkDir < 0 ? dog.activeSpineNodes - 1 : 0;
      const curX = dog.spineX[leaderIdx];
      const curZ = dog.spineZ[leaderIdx];

      if (dog.intendedSpeed <= 0.4) {
        dog.lastProgressX = curX;
        dog.lastProgressZ = curZ;
        dog.stuckTimerSec = 0;
        dog.intendedDistAccum = 0;
        continue;
      }

      dog.stuckTimerSec += dt;
      dog.intendedDistAccum += dog.intendedSpeed * dt;

      if (dog.stuckTimerSec < SAUSAGE_DOG_STUCK_TRIGGER_SEC) {
        continue;
      }

      const netMoved = Math.hypot(curX - dog.lastProgressX, curZ - dog.lastProgressZ);
      const expected = dog.intendedDistAccum;
      dog.lastProgressX = curX;
      dog.lastProgressZ = curZ;
      dog.stuckTimerSec = 0;
      dog.intendedDistAccum = 0;

      if (netMoved < expected * 0.36) {
        dog.unstuckAttemptCount++;
        dog.unstuckSteerSign = dog.unstuckSteerSign > 0 ? -1 : 1;

        const climbY = this.probeBlockingClimbTargetY(dog, ctx);

        if (dog.walkDir < 0) {
          // Reversing also stalled — switch forward and jump-climb if climbable, else turn out
          dog.walkDir = 1;
          dog.unstuckReverseTimerSec = 0;
          dog.unstuckForwardTimerSec = 0.95;
          dog.lastProgressX = dog.spineX[0];
          dog.lastProgressZ = dog.spineZ[0];
          if (climbY > 0 && dog.climbCooldownSec <= 0) {
            this.triggerDogClimbJump(dog, climbY);
          }
        } else if (
          climbY > 0 &&
          dog.climbCooldownSec <= 0 &&
          (dog.unstuckAttemptCount >= 2 ||
            (climbY <= SAUSAGE_DOG_CLIMB_OVER_DOG_Y &&
              (dog.state === 'chasing_orange' || dog.state === 'chasing_tree')))
        ) {
          // Leap up and climb smoothly over the blocking Sausage Dog, log, or obstacle!
          this.triggerDogClimbJump(dog, climbY);
        } else if (dog.spineY[0] <= 0.18) {
          // Walk backward (caboose-led reverse) to back cleanly out of the jam, then steer forward!
          dog.walkDir = -1;
          dog.unstuckReverseTimerSec =
            0.85 + Math.min(0.65, dog.carriedItems.length * 0.03);
          dog.unstuckForwardTimerSec = 0;
          const cabIdx = dog.activeSpineNodes - 1;
          dog.lastProgressX = dog.spineX[cabIdx];
          dog.lastProgressZ = dog.spineZ[cabIdx];
        }
      } else if (
        netMoved >= expected * 0.55 &&
        dog.unstuckReverseTimerSec <= 0 &&
        dog.spineY[0] <= 0.06
      ) {
        dog.unstuckAttemptCount = 0;
      }
    }
  }

  /**
   * Resolves a single Sausage Dog spine node circle against all rigid static world obstacles:
   * Kennels (OBB), solid factory machines (rounded AABB), standing grove trees (trunk cylinders),
   * water tile shorelines (AABB), and the parked UFO hull. Respects `nodeY` so elevated climbing
   * nodes pass cleanly over climbed obstacles while water remains strictly solid at every height.
   * Zero heap allocations.
   */
  private resolveNodeStaticObstacles(
    lx: number,
    lz: number,
    radius: number,
    nodeY: number,
    ctx: CapytorioSausageDogStepContext,
    out: CirclePushScratch
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;

    const clearsMachines = nodeY >= SAUSAGE_DOG_CLIMB_OVER_OBSTACLE_Y - 0.30;
    const clearsKennels = nodeY >= SAUSAGE_DOG_CLIMB_OVER_KENNEL_Y - 0.35;

    // 1. Wild Sausage Dog Kennels (exact oriented boxes)
    if (!clearsKennels && this.resolveCircleAgainstKennels(cx, cz, radius, _dogPushScratch)) {
      cx = _dogPushScratch.x;
      cz = _dogPushScratch.z;
      lastNx = _dogPushScratch.nx;
      lastNz = _dogPushScratch.nz;
      hitAny = true;
    }

    // 2. Solid factory machines (exact rounded AABBs when available, else tile AABBs)
    if (!clearsMachines && ctx.resolveSolidMachinePush) {
      if (ctx.resolveSolidMachinePush(cx, cz, radius, _dogPushScratch)) {
        cx = _dogPushScratch.x;
        cz = _dogPushScratch.z;
        lastNx = _dogPushScratch.nx;
        lastNz = _dogPushScratch.nz;
        hitAny = true;
      }
    }

    // 3. Standing grove tree trunks
    if (!clearsMachines && ctx.resolveStandingTreePush) {
      if (ctx.resolveStandingTreePush(cx, cz, radius, _dogPushScratch)) {
        cx = _dogPushScratch.x;
        cz = _dogPushScratch.z;
        lastNx = _dogPushScratch.nx;
        lastNz = _dogPushScratch.nz;
        hitAny = true;
      }
    }

    // 4. Parked UFO hull
    if (!clearsKennels && ctx.resolveUfoPush) {
      if (ctx.resolveUfoPush(cx, cz, radius, _dogPushScratch)) {
        cx = _dogPushScratch.x;
        cz = _dogPushScratch.z;
        lastNx = _dogPushScratch.nx;
        lastNz = _dogPushScratch.nz;
        hitAny = true;
      }
    }

    // 5. Water shorelines (ALWAYS solid at every height) and fallback solid machine tiles
    const gx = Math.round(cx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(cz / CAPYTORIO_TILE_SIZE);
    const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const ngx = gx + dx;
        const ngz = gz + dz;
        const blocked =
          ctx.isTileWater(ngx, ngz) ||
          (!clearsMachines && !ctx.resolveSolidMachinePush && ctx.isTileSolidMachine(ngx, ngz));
        if (!blocked) continue;
        const tileCx = ngx * CAPYTORIO_TILE_SIZE;
        const tileCz = ngz * CAPYTORIO_TILE_SIZE;
        if (
          resolveCircleAabbPush(
            cx,
            cz,
            radius,
            tileCx - halfTile,
            tileCz - halfTile,
            tileCx + halfTile,
            tileCz + halfTile,
            _dogPushScratch
          )
        ) {
          cx = _dogPushScratch.x;
          cz = _dogPushScratch.z;
          lastNx = _dogPushScratch.nx;
          lastNz = _dogPushScratch.nz;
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

  /**
   * Coupled multi-iteration elastic PBD solid-body solver enforcing 3D non-penetration across:
   * - Dog vs. Dog (per-node 3D vertical overlap so jumping/climbing dogs pass over lower dogs!)
   * - Dog self-collision (non-adjacent spine nodes `|i - j| >= 2`, per-node 3D vertical overlap)
   * - Dog spine nodes vs. Capybara player cylinder
   * - Dog spine nodes vs. Felled rolling tree capsules
   * - Dog spine nodes vs. Kennels, standing trees, solid buildings, water, and parked UFO
   * Zero per-frame heap allocations.
   */
  private resolveAllDogSolidBodyCollisions(ctx: CapytorioSausageDogStepContext): void {
    const dogCount = this.dogs.length;
    const heroX = ctx.heroLocalX;
    const heroY = ctx.heroLocalY ?? 0;
    const heroZ = ctx.heroLocalZ;
    const heroRad = ctx.heroRadius ?? HERO_COLLISION_RADIUS;
    const heroMaxY = heroY + HERO_BODY_HEIGHT_M;
    const fallenTrees = ctx.fallenTrees;
    const fallenCount = fallenTrees.length;

    const SOLVER_ITERS = 6;
    for (let iter = 0; iter < SOLVER_ITERS; iter++) {
      // A. Per-dog Self-Collision (`|ni - nj| >= 2`, per-node 3D vertical overlap)
      for (let dIdx = 0; dIdx < dogCount; dIdx++) {
        const dog = this.dogs[dIdx];
        const nodeCount = dog.activeSpineNodes;
        for (let i = 0; i < nodeCount; i++) {
          const rI = getSausageDogNodeRadius(i);
          const iMinY = dog.spineY[i];
          const iMaxY = iMinY + SAUSAGE_DOG_CLIMB_CLEARANCE_H;
          for (let j = i + 2; j < nodeCount; j++) {
            const jMinY = dog.spineY[j];
            const jMaxY = jMinY + SAUSAGE_DOG_CLIMB_CLEARANCE_H;
            if (!rangesOverlap3D(iMinY, iMaxY, jMinY, jMaxY)) continue;

            const rJ = getSausageDogNodeRadius(j);
            const minSep = rI + rJ;
            let dx = dog.spineX[i] - dog.spineX[j];
            let dz = dog.spineZ[i] - dog.spineZ[j];
            const distSq = dx * dx + dz * dz;
            if (distSq >= minSep * minSep) continue;

            let dist = Math.sqrt(distSq);
            if (dist < 1e-4) {
              dx = Math.cos(dog.spineYaw[i]);
              dz = -Math.sin(dog.spineYaw[i]);
              dist = 1;
            } else {
              dx /= dist;
              dz /= dist;
            }
            const halfPush = (minSep - dist) * 0.5 + 0.002;
            dog.spineX[i] += dx * halfPush;
            dog.spineZ[i] += dz * halfPush;
            dog.spineX[j] -= dx * halfPush;
            dog.spineZ[j] -= dz * halfPush;
          }
        }
      }

      // B. Dog-vs-Dog spine-node collision (per-node 3D vertical check so climbing dogs clear cleanly)
      for (let aIdx = 0; aIdx < dogCount; aIdx++) {
        const dogA = this.dogs[aIdx];
        const aNodes = dogA.activeSpineNodes;
        const aReach = aNodes * SAUSAGE_DOG_SEG_SPACING_M + SAUSAGE_DOG_HEAD_RADIUS_M;

        for (let bIdx = aIdx + 1; bIdx < dogCount; bIdx++) {
          const dogB = this.dogs[bIdx];
          const bNodes = dogB.activeSpineNodes;
          const maxPairReach =
            aReach + bNodes * SAUSAGE_DOG_SEG_SPACING_M + SAUSAGE_DOG_HEAD_RADIUS_M;
          const hdx = dogA.spineX[0] - dogB.spineX[0];
          const hdz = dogA.spineZ[0] - dogB.spineZ[0];
          if (hdx * hdx + hdz * hdz > maxPairReach * maxPairReach) continue;

          for (let na = 0; na < aNodes; na++) {
            const rA = getSausageDogNodeRadius(na);
            const aMinY = dogA.spineY[na];
            const aMaxY = aMinY + SAUSAGE_DOG_CLIMB_CLEARANCE_H;
            for (let nb = 0; nb < bNodes; nb++) {
              const bMinY = dogB.spineY[nb];
              const bMaxY = bMinY + SAUSAGE_DOG_CLIMB_CLEARANCE_H;
              if (!rangesOverlap3D(aMinY, aMaxY, bMinY, bMaxY)) continue;

              const rB = getSausageDogNodeRadius(nb);
              const minSep = rA + rB;
              let dx = dogA.spineX[na] - dogB.spineX[nb];
              let dz = dogA.spineZ[na] - dogB.spineZ[nb];
              const distSq = dx * dx + dz * dz;
              if (distSq >= minSep * minSep) continue;

              let dist = Math.sqrt(distSq);
              if (dist < 1e-4) {
                const ang = ((dogA.uid * 13 + dogB.uid * 7 + na + nb) % 16) * (Math.PI / 8);
                dx = Math.cos(ang);
                dz = Math.sin(ang);
                dist = 1;
              } else {
                dx /= dist;
                dz /= dist;
              }
              const halfPush = (minSep - dist) * 0.5 + 0.002;
              dogA.spineX[na] += dx * halfPush;
              dogA.spineZ[na] += dz * halfPush;
              dogB.spineX[nb] -= dx * halfPush;
              dogB.spineZ[nb] -= dz * halfPush;
            }
          }
        }
      }

      // C. Hero body, Felled Rolling Trees, Rigid Static Obstacles & Elastic Spine Projection
      for (let dIdx = 0; dIdx < dogCount; dIdx++) {
        const dog = this.dogs[dIdx];
        const nodeCount = dog.activeSpineNodes;

        for (let ni = 0; ni < nodeCount; ni++) {
          const rNode = getSausageDogNodeRadius(ni);
          const nodeY = dog.spineY[ni];
          const nodeMaxY = nodeY + SAUSAGE_DOG_HEIGHT_M;
          let nx = dog.spineX[ni];
          let nz = dog.spineZ[ni];

          if (rangesOverlap3D(nodeY, nodeMaxY, heroY, heroMaxY)) {
            if (resolveCircleCirclePush(nx, nz, rNode, heroX, heroZ, heroRad, _dogPushScratch)) {
              nx = _dogPushScratch.x;
              nz = _dogPushScratch.z;
            }
          }

          if (fallenCount > 0) {
            for (let fi = 0; fi < fallenCount; fi++) {
              const ft = fallenTrees[fi];
              if (
                resolveCircleAgainstFallenTree(
                  nx,
                  nz,
                  rNode,
                  nodeY,
                  nodeMaxY,
                  ft,
                  _dogPushScratch
                )
              ) {
                const pushX = _dogPushScratch.x - nx;
                const pushZ = _dogPushScratch.z - nz;
                nx += pushX * 0.55;
                nz += pushZ * 0.55;
                ft.lx -= pushX * 0.45;
                ft.lz -= pushZ * 0.45;
                ft.settled = false;
              }
            }
          }

          if (this.resolveNodeStaticObstacles(nx, nz, rNode, nodeY, ctx, _dogPushScratch)) {
            nx = _dogPushScratch.x;
            nz = _dogPushScratch.z;
          }

          dog.spineX[ni] = nx;
          dog.spineZ[ni] = nz;
        }

        // Re-project elastic spine link lengths on iterations 0..SOLVER_ITERS-4, leaving the final 3
        // iterations for pure non-penetration convergence across multi-node pinches.
        if (iter < SOLVER_ITERS - 3) {
          dog.lx = dog.spineX[0];
          dog.lz = dog.spineZ[0];
          solveBidirectionalSpinePass(
            dog.spineX,
            dog.spineZ,
            dog.spineYaw,
            nodeCount,
            dog.walkDir < 0,
            SAUSAGE_DOG_SEG_SPACING_M,
            SAUSAGE_DOG_HEAD_LINK_M,
            SAUSAGE_DOG_TAIL_LINK_M,
            SAUSAGE_DOG_MAX_BEND_RAD,
            true,
            SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE,
            SAUSAGE_DOG_MIN_COMPRESSION_RATIO,
            SAUSAGE_DOG_MAX_STRETCH_RATIO,
            SAUSAGE_DOG_MAX_ANGLE_PULL_M
          );
        }
      }
    }

    // Final sync: commit solved head position & align every torso/caboose yaw smoothly along the solved spine
    for (let dIdx = 0; dIdx < dogCount; dIdx++) {
      const dog = this.dogs[dIdx];
      const nodeCount = dog.activeSpineNodes;
      dog.lx = dog.spineX[0];
      dog.lz = dog.spineZ[0];
      if (dog.walkDir < 0) {
        // When reversing, keep head yaw smoothly aligned with the first torso link
        const hdx = dog.spineX[0] - dog.spineX[1];
        const hdz = dog.spineZ[0] - dog.spineZ[1];
        if (hdx * hdx + hdz * hdz > 1e-6) {
          dog.yaw = Math.atan2(hdx, hdz);
          dog.spineYaw[0] = dog.yaw;
        }
      }
      for (let ni = 1; ni < nodeCount; ni++) {
        const dx = dog.spineX[ni - 1] - dog.spineX[ni];
        const dz = dog.spineZ[ni - 1] - dog.spineZ[ni];
        if (dx * dx + dz * dz > 1e-6) {
          dog.spineYaw[ni] = Math.atan2(dx, dz);
        }
      }
    }
  }

  private nudgeTreesNearDog(
    dog: CapytorioSausageDog,
    ctx: CapytorioSausageDogStepContext
  ): void {
    if (ctx.fallenTrees.length === 0) return;
    nudgeFallenTreesFromCircle(
      ctx.fallenTrees,
      dog.lx,
      dog.lz,
      0.85,
      dog.vx,
      dog.vz,
      3.2,
      ctx.spawnFallenOrange
    );
  }

  private extendTailNodeForNewSegment(dog: CapytorioSausageDog): void {
    const n = dog.activeSpineNodes - 1;
    if (n <= 1 || n >= MAX_SAUSAGE_DOG_SPINE_NODES) return;
    const prev = n - 1;
    const yaw = dog.spineYaw[prev];
    dog.spineX[n] = dog.spineX[prev] - Math.sin(yaw) * SAUSAGE_DOG_TAIL_LINK_M;
    dog.spineY[n] = dog.spineY[prev];
    dog.spineZ[n] = dog.spineZ[prev] - Math.cos(yaw) * SAUSAGE_DOG_TAIL_LINK_M;
    dog.spineSupportY[n] = dog.spineSupportY[prev];
    dog.spineYaw[n] = yaw;
  }

  private updateDogSpineAndGait(dog: CapytorioSausageDog, dt: number): void {
    const isBack = dog.walkDir < 0;
    const nodeCount = dog.activeSpineNodes;
    const lastNode = nodeCount - 1;

    let disp = 0;
    if (!isBack) {
      const prevHeadX = dog.spineX[0];
      const prevHeadZ = dog.spineZ[0];
      dog.spineX[0] = dog.lx;
      dog.spineZ[0] = dog.lz;
      dog.spineYaw[0] = dog.yaw;
      disp = Math.hypot(dog.lx - prevHeadX, dog.lz - prevHeadZ);
    } else {
      // Caboose already moved in steerDogReverse; measure its planar travel via vx/vz * dt
      disp = Math.hypot(dog.vx, dog.vz) * dt;
    }

    _gaitOptionsScratch.hasWalkIntent = disp > 0.002;
    _gaitOptionsScratch.isAirborne = dog.hopHeight > 0.08 && dog.spineSupportY[0] <= 0.05;
    _gaitOptionsScratch.isSwimming = false;
    _gaitOptionsScratch.strideRadius = 0.35;
    dog.gaitPhase = advanceDisplacementCoupledGaitPhase(
      dog.gaitPhase,
      disp,
      dt,
      _gaitOptionsScratch
    );

    solveBidirectionalSpinePass(
      dog.spineX,
      dog.spineZ,
      dog.spineYaw,
      nodeCount,
      isBack,
      SAUSAGE_DOG_SEG_SPACING_M,
      SAUSAGE_DOG_HEAD_LINK_M,
      SAUSAGE_DOG_TAIL_LINK_M,
      SAUSAGE_DOG_MAX_BEND_RAD,
      true,
      SAUSAGE_DOG_ELASTIC_BEND_COMPLIANCE,
      SAUSAGE_DOG_MIN_COMPRESSION_RATIO,
      SAUSAGE_DOG_MAX_STRETCH_RATIO,
      SAUSAGE_DOG_MAX_ANGLE_PULL_M
    );

    if (isBack && lastNode > 0) {
      dog.lx = dog.spineX[0];
      dog.lz = dog.spineZ[0];
      dog.yaw = dog.spineYaw[0];
    }
  }

  private stepTurretCounterplay(dt: number, ctx: CapytorioSausageDogStepContext): void {
    for (let ti = 0; ti < ctx.turrets.length; ti++) {
      const turret = ctx.turrets[ti];
      const prevCd = this.turretCooldownByMachineId.get(turret.id) ?? 0;
      const cd = Math.max(0, prevCd - dt);
      this.turretCooldownByMachineId.set(turret.id, cd);
      if (!turret.isPowered) {
        this.turretAimYawByMachineId.delete(turret.id);
        continue;
      }

      const isFlame = turret.variantItemId === 'flamethrower_turret';
      const isLaser = turret.variantItemId === 'laser_turret';
      const rangeM = isFlame
        ? CAPYTORIO_TURRET_PROFILES.flamethrower_turret.rangeTiles * CAPYTORIO_TILE_SIZE
        : isLaser
          ? CAPYTORIO_TURRET_PROFILES.laser_turret.rangeTiles * CAPYTORIO_TILE_SIZE
          : CAPYTORIO_TURRET_PROFILES.gun_turret.rangeTiles * CAPYTORIO_TILE_SIZE;
      const rangeSq = rangeM * rangeM;
      let target: CapytorioSausageDog | null = null;
      let bestDistSq = rangeSq;
      let targetFlameDmg = 0;

      for (let di = 0; di < this.dogs.length; di++) {
        const d = this.dogs[di];
        if (d.state === 'spooked_retreat') continue;
        // Turrets target approaching or orange-hoarding Sausage Dogs
        if (d.carriedItems.length === 0 && d.state !== 'chasing_orange') continue;
        const dx = d.lx - turret.lx;
        const dz = d.lz - turret.lz;
        const distSq = dx * dx + dz * dz;
        if (distSq >= bestDistSq) continue;
        if (isFlame) {
          const cone = evaluateFlamethrowerConeHit(
            turret.lx,
            turret.lz,
            turret.dir ?? 0,
            d.lx,
            d.lz,
            turret.flameFluidId,
            'small',
            CAPYTORIO_TILE_SIZE,
            _flameConeScratch
          );
          if (!cone.hit) continue;
          targetFlameDmg = cone.appliedDamage;
        }
        bestDistSq = distSq;
        target = d;
      }

      if (!target) {
        this.turretAimYawByMachineId.delete(turret.id);
        continue;
      }

      this.turretAimYawByMachineId.set(
        turret.id,
        Math.atan2(target.lx - turret.lx, target.lz - turret.lz)
      );

      if (cd <= 0) {
        if (isFlame) {
          if (turret.consumeFlameFluid && !turret.consumeFlameFluid(turret.id, 0.8)) {
            continue;
          }
          this.turretCooldownByMachineId.set(turret.id, 0.35);
          target.segmentHp -= Math.max(12, targetFlameDmg);
          target.hopVel = Math.max(target.hopVel, 2.4);
          if (this.turretShots.length < 24) {
            this.turretShots.push({
              fromLx: turret.lx,
              fromLz: turret.lz,
              toLx: target.lx,
              toLz: target.lz,
              kind: 'flame',
              ageSec: 0,
              durationSec: 0.22,
            });
          }
        } else {
          this.turretCooldownByMachineId.set(turret.id, isLaser ? 0.55 : 0.42);
          const dmg = computeFactorioAppliedDamage(
            isLaser ? 20 : 18,
            isLaser ? 'laser' : 'physical',
            'small'
          );
          target.segmentHp -= dmg;
          target.hopVel = Math.max(target.hopVel, 2.2);

          if (this.turretShots.length < 24) {
            this.turretShots.push({
              fromLx: turret.lx,
              fromLz: turret.lz,
              toLx: target.lx,
              toLz: target.lz,
              kind: isLaser ? 'laser' : 'gun',
              ageSec: 0,
              durationSec: isLaser ? 0.16 : 0.12,
            });
          }
        }

        if (target.segmentHp <= 0) {
          target.segmentHp = target.maxSegmentHp;
          const popped = this.popCarriedItemFromDog(
            target,
            turret.lx,
            turret.lz,
            ctx.spawnFallenOrange
          );
          if (target.carriedItems.length === 0) {
            target.state = 'spooked_retreat';
            target.stateTimerSec = 0;
            target.targetOrangeUid = null;
            target.targetTreeUid = null;
          }
          ctx.onDogBooped?.(target, popped);
        }
      }
    }
  }
}
