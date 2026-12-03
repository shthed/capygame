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
import { CAPYTORIO_TILE_SIZE, type CapytorioItemId } from '../CapytorioData';
import {
  advanceDisplacementCoupledGaitPhase,
  normalizeSignedAngle,
  solveBidirectionalSpinePass,
} from '../physics/QuadrupedGaitSolver';
import {
  computeFallenTreeMidpoint,
  nudgeFallenTreesFromCircle,
  type CapytorioFallenTree,
} from './CapytorioFallenTreeSystem';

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
  // Pre-allocated articulated PBD spine buffers (zero per-frame heap allocations)
  spineX: Float32Array;
  spineZ: Float32Array;
  spineYaw: Float32Array;
  activeSpineNodes: number; // head (0) + body segments (1..segCount) + caboose
}

export interface CapytorioTurretShotFx {
  fromLx: number;
  fromLz: number;
  toLx: number;
  toLz: number;
  kind: 'gun' | 'laser';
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
  variantItemId: 'gun_turret' | 'laser_turret';
  lx: number;
  lz: number;
  isPowered: boolean;
  fireCooldownSec: number;
}

export interface CapytorioSausageDogStepContext {
  dt: number;
  peaceful: boolean;
  tutorialPaused: boolean;
  heroLocalX: number;
  heroLocalZ: number;
  spilledItems: CapytorioSpilledItemRef[];
  fallenTrees: CapytorioFallenTree[];
  turrets: CapytorioDefenseTurretRef[];
  isTileWater: (gx: number, gz: number) => boolean;
  isTileSolidMachine: (gx: number, gz: number) => boolean;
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
const _gaitOptionsScratch = {
  hasWalkIntent: false,
  isAirborne: false,
  isSwimming: false,
  strideRadius: 0.35,
};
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
    hasResourceAt: (gx: number, gz: number) => boolean
  ): void {
    // 1. Starter outer meadow ring: 4 wild Kennels ~15..20 tiles from drop-pod in 4 quadrants
    if (!this.initialRingGenerated) {
      this.initialRingGenerated = true;
      const ringAnchors: ReadonlyArray<[number, number]> = [
        [16, 10],
        [-16, 12],
        [13, -16],
        [-15, -14],
      ];
      for (let i = 0; i < ringAnchors.length; i++) {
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
          if (kennel && this.dogs.length < 4) {
            this.spawnDogFromKennel(kennel, i * 1.57 + 0.4);
          }
        }
      }
    }

    // 2. Deterministic outer macro-sector Kennels (36-tile sectors) as the player explores
    const sectorSize = 36;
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
    const spawnLx = kennel.lx + Math.sin(yaw) * 3.0;
    const spawnLz = kennel.lz + Math.cos(yaw) * 3.0;

    const spineX = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
    const spineZ = new Float32Array(MAX_SAUSAGE_DOG_SPINE_NODES);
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
      spineZ[n] = spawnLz - Math.cos(yaw) * distBack;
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
      spineX,
      spineZ,
      spineYaw,
      activeSpineNodes: activeNodes,
    };
    this.dogs.push(dog);
    return dog;
  }

  /**
   * Playfully boops the nearest Sausage Dog carrying items within `radius` of `(localX, localZ)`,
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
      const dx = d.lx - localX;
      const dz = d.lz - localZ;
      const distSq = dx * dx + dz * dz;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        best = d;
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

    // Ensure nearby wild Kennels exist around the player
    const heroGx = Math.round(ctx.heroLocalX / CAPYTORIO_TILE_SIZE);
    const heroGz = Math.round(ctx.heroLocalZ / CAPYTORIO_TILE_SIZE);
    this.ensureKennelsAround(
      heroGx,
      heroGz,
      ctx.isTileWater,
      ctx.isTileSolidMachine,
      ctx.hasResourceAt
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
      if (dog.boopCooldownSec > 0) {
        dog.boopCooldownSec = Math.max(0, dog.boopCooldownSec - dt);
      }

      // Vertical playful hop physics
      if (dog.hopHeight > 0 || dog.hopVel !== 0) {
        dog.hopVel -= 14.5 * dt;
        dog.hopHeight += dog.hopVel * dt;
        if (dog.hopHeight <= 0) {
          dog.hopHeight = 0;
          dog.hopVel = 0;
        }
      }

      // In peaceful / tutorial mode, trot peacefully home to Kennel & snooze
      if (inactive) {
        dog.targetOrangeUid = null;
        dog.targetTreeUid = null;
        dog.orangeAlert01 = Math.max(0, dog.orangeAlert01 - dt * 2.5);
        const dHome = Math.hypot(dog.homeLx - dog.lx, dog.homeLz - dog.lz);
        if (dHome > 3.2) {
          this.steerDogToward(dog, dog.homeLx, dog.homeLz, 3.2, dt, ctx);
        } else {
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
        if (dHome <= 2.8 || dog.stateTimerSec >= 12.0) {
          dog.state = 'patrol';
          dog.stateTimerSec = 0;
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
          dog.hopVel = 2.6;
        }

        const dist = Math.hypot(orange.lx - dog.lx, orange.lz - dog.lz);
        if (dist <= 1.55 && orange.y <= 0.95) {
          // Chomp & collect the fallen orange onto its elongated sausage back!
          ctx.removeSpilledItemByIndex(chosenOrangeIdx);
          dog.carriedItems.push('orange');
          dog.activeSpineNodes = computeSausageDogSpineNodeCount(dog.carriedItems.length);
          this.extendTailNodeForNewSegment(dog);
          dog.state = 'nibbling_orange';
          dog.nibbleTimerSec = 0.32;
          dog.stateTimerSec = 0;
          dog.targetOrangeUid = null;
          dog.hopVel = 3.2;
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
        if (dHome <= 3.0) {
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
          const orbitRadius = 5.5 + ((dog.uid * 13) % 5) * 1.3;
          dog.targetLx = dog.homeLx + Math.cos(dog.patrolAngle) * orbitRadius;
          dog.targetLz = dog.homeLz + Math.sin(dog.patrolAngle) * orbitRadius;
        }
        this.steerDogToward(dog, dog.targetLx, dog.targetLz, 2.55, dt, ctx);
      }

      this.nudgeTreesNearDog(dog, ctx);
      this.updateDogSpineAndGait(dog, dt);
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
    const dx = goalLx - dog.lx;
    const dz = goalLz - dog.lz;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) {
      dog.vx *= Math.exp(-8 * dt);
      dog.vz *= Math.exp(-8 * dt);
      return;
    }

    const desiredYaw = Math.atan2(dx, dz);
    const diff = normalizeSignedAngle(desiredYaw - dog.yaw);
    const maxTurn = 6.2 * dt;
    dog.yaw = normalizeSignedAngle(
      dog.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff))
    );

    const stepSpeed = Math.min(speed, dist / Math.max(dt, 0.016));
    let nextLx = dog.lx + Math.sin(dog.yaw) * stepSpeed * dt;
    let nextLz = dog.lz + Math.cos(dog.yaw) * stepSpeed * dt;

    // Avoid deep water & solid factory buildings cleanly by sliding tangentially
    const nextGx = Math.round(nextLx / CAPYTORIO_TILE_SIZE);
    const nextGz = Math.round(nextLz / CAPYTORIO_TILE_SIZE);
    if (ctx.isTileWater(nextGx, nextGz) || ctx.isTileSolidMachine(nextGx, nextGz)) {
      const sideSign = (dog.uid & 1) === 0 ? 1 : -1;
      const altYaw = dog.yaw + sideSign * 1.15;
      const altLx = dog.lx + Math.sin(altYaw) * stepSpeed * dt;
      const altLz = dog.lz + Math.cos(altYaw) * stepSpeed * dt;
      const altGx = Math.round(altLx / CAPYTORIO_TILE_SIZE);
      const altGz = Math.round(altLz / CAPYTORIO_TILE_SIZE);
      if (!ctx.isTileWater(altGx, altGz) && !ctx.isTileSolidMachine(altGx, altGz)) {
        nextLx = altLx;
        nextLz = altLz;
        dog.yaw = normalizeSignedAngle(altYaw);
      } else {
        const altYaw2 = dog.yaw - sideSign * 1.15;
        const altLx2 = dog.lx + Math.sin(altYaw2) * stepSpeed * dt;
        const altLz2 = dog.lz + Math.cos(altYaw2) * stepSpeed * dt;
        const altGx2 = Math.round(altLx2 / CAPYTORIO_TILE_SIZE);
        const altGz2 = Math.round(altLz2 / CAPYTORIO_TILE_SIZE);
        if (!ctx.isTileWater(altGx2, altGz2) && !ctx.isTileSolidMachine(altGx2, altGz2)) {
          nextLx = altLx2;
          nextLz = altLz2;
          dog.yaw = normalizeSignedAngle(altYaw2);
        } else {
          nextLx = dog.lx;
          nextLz = dog.lz;
        }
      }
    }

    dog.vx = (nextLx - dog.lx) / dt;
    dog.vz = (nextLz - dog.lz) / dt;
    dog.lx = nextLx;
    dog.lz = nextLz;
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
    dog.spineX[n] = dog.spineX[prev] - Math.sin(yaw) * SAUSAGE_DOG_SEG_SPACING_M;
    dog.spineZ[n] = dog.spineZ[prev] - Math.cos(yaw) * SAUSAGE_DOG_SEG_SPACING_M;
    dog.spineYaw[n] = yaw;
  }

  private updateDogSpineAndGait(dog: CapytorioSausageDog, dt: number): void {
    const prevHeadX = dog.spineX[0];
    const prevHeadZ = dog.spineZ[0];
    dog.spineX[0] = dog.lx;
    dog.spineZ[0] = dog.lz;
    dog.spineYaw[0] = dog.yaw;

    const disp = Math.hypot(dog.lx - prevHeadX, dog.lz - prevHeadZ);
    _gaitOptionsScratch.hasWalkIntent = disp > 0.002;
    _gaitOptionsScratch.isAirborne = dog.hopHeight > 0.08;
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
      dog.activeSpineNodes,
      false,
      SAUSAGE_DOG_SEG_SPACING_M,
      SAUSAGE_DOG_HEAD_LINK_M,
      SAUSAGE_DOG_TAIL_LINK_M,
      0.56,
      true
    );
  }

  private stepTurretCounterplay(dt: number, ctx: CapytorioSausageDogStepContext): void {
    for (let ti = 0; ti < ctx.turrets.length; ti++) {
      const turret = ctx.turrets[ti];
      const prevCd = this.turretCooldownByMachineId.get(turret.id) ?? 0;
      const cd = Math.max(0, prevCd - dt);
      this.turretCooldownByMachineId.set(turret.id, cd);
      if (!turret.isPowered) continue;

      const rangeM = turret.variantItemId === 'laser_turret' ? 48.0 : 36.0;
      const rangeSq = rangeM * rangeM;
      let target: CapytorioSausageDog | null = null;
      let bestDistSq = rangeSq;

      for (let di = 0; di < this.dogs.length; di++) {
        const d = this.dogs[di];
        if (d.state === 'spooked_retreat') continue;
        // Turrets target approaching or orange-hoarding Sausage Dogs
        if (d.carriedItems.length === 0 && d.state !== 'chasing_orange') continue;
        const dx = d.lx - turret.lx;
        const dz = d.lz - turret.lz;
        const distSq = dx * dx + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          target = d;
        }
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
        const isLaser = turret.variantItemId === 'laser_turret';
        this.turretCooldownByMachineId.set(turret.id, isLaser ? 0.55 : 0.42);
        const dmg = isLaser ? 20 : 18;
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
