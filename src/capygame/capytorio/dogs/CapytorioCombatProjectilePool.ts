/**
 * Zero-allocation Structure-of-Arrays (SoA) combat projectile, lingering cloud,
 * and escort drone pool for Capytorio handheld weapons & throwable capsules.
 *
 * - Strictly non-lethal: every projectile, cloud, and escort drone shrinks
 *   raiding Sausage Dogs / Lava Dogs / Swamp Dogs, pops carried items onto
 *   dry ground via `isProtectedRecovery`, or applies non-lethal status stickers
 *   (`slowdownSec`, `stunSec`, `repelSec`), with zero factory building damage.
 * - Chunk target: `feature-capytorio-dogs` (isolated from `feature-capytorio-sim`
 *   and `worker-capytorio-sim` so chunk sizes stay well below 500 KB).
 */

import type { CapytorioItemId } from '../core/CapytorioData';
import type {
  CapytorioCombatCapsuleId,
  CapytorioCombatCloudKind,
  CapytorioCombatDogTargetOut,
  CapytorioCombatPoolRenderView,
  CapytorioCombatPoolStepContext,
  CapytorioCombatProjectileKind,
  CapytorioCombatProjectilePoolHandle,
  CapytorioDamageType,
  CapytorioEscortDroneKind,
  CapytorioHandheldWeaponId,
} from './CapytorioDogContracts';

export const MAX_COMBAT_PROJECTILES = 128;
export const MAX_COMBAT_CLOUDS = 32;
export const MAX_ESCORT_DRONES = 64;
export const DEFAULT_FOLLOWER_ROBOT_CAP = 15;

// Numeric SoA enum codes for zero-GC storage in Uint8Array
export const PROJ_CODE_GRENADE = 1;
export const PROJ_CODE_CLUSTER_GRENADE = 2;
export const PROJ_CODE_CLUSTER_SUB = 3;
export const PROJ_CODE_POISON_CAPSULE = 4;
export const PROJ_CODE_SLOWDOWN_CAPSULE = 5;
export const PROJ_CODE_ROCKET = 6;
export const PROJ_CODE_EXPLOSIVE_ROCKET = 7;
export const PROJ_CODE_ATOMIC_BOMB = 8;
export const PROJ_CODE_DEFENDER_CAPSULE = 9;
export const PROJ_CODE_DISTRACTOR_CAPSULE = 10;
export const PROJ_CODE_DESTROYER_CAPSULE = 11;

export const CLOUD_CODE_CITRUS_REPELLENT = 1;
export const CLOUD_CODE_SLOWDOWN_MIST = 2;

export const DRONE_CODE_DEFENDER = 1;
export const DRONE_CODE_DISTRACTOR = 2;
export const DRONE_CODE_DESTROYER = 3;

const PROJ_KIND_TO_CODE: Record<CapytorioCombatProjectileKind, number> = {
  grenade: PROJ_CODE_GRENADE,
  cluster_grenade: PROJ_CODE_CLUSTER_GRENADE,
  cluster_sub: PROJ_CODE_CLUSTER_SUB,
  poison_capsule: PROJ_CODE_POISON_CAPSULE,
  slowdown_capsule: PROJ_CODE_SLOWDOWN_CAPSULE,
  rocket: PROJ_CODE_ROCKET,
  explosive_rocket: PROJ_CODE_EXPLOSIVE_ROCKET,
  atomic_bomb: PROJ_CODE_ATOMIC_BOMB,
  defender_bee_capsule: PROJ_CODE_DEFENDER_CAPSULE,
  distractor_bee_capsule: PROJ_CODE_DISTRACTOR_CAPSULE,
  destroyer_bee_capsule: PROJ_CODE_DESTROYER_CAPSULE,
};

const CLOUD_KIND_TO_CODE: Record<CapytorioCombatCloudKind, number> = {
  citrus_repellent: CLOUD_CODE_CITRUS_REPELLENT,
  slowdown_mist: CLOUD_CODE_SLOWDOWN_MIST,
};

const DRONE_KIND_TO_CODE: Record<CapytorioEscortDroneKind, number> = {
  defender: DRONE_CODE_DEFENDER,
  distractor: DRONE_CODE_DISTRACTOR,
  destroyer: DRONE_CODE_DESTROYER,
};

export interface CapytorioHandheldWeaponSpec {
  id: CapytorioHandheldWeaponId;
  label: string;
  cooldownSec: number;
  rangeMeters: number;
  damageType: CapytorioDamageType;
  baseDamage: number;
  /** Compatible ammo IDs ordered from highest tier to base tier for auto-selection. */
  compatibleAmmo: readonly CapytorioItemId[];
  /** Number of pellets/chains per trigger pull (shotguns, tesla arcs). */
  pelletCount: number;
  /** Whether firing launches a ballistic projectile (rocket launcher). */
  isBallistic: boolean;
  /** Splash radius in meters for AoE weapons (flamethrower cone, explosive rockets). */
  splashRadiusMeters: number;
  /** Optional stun duration in seconds (teslagun). */
  stunSec: number;
  /** Optional piercing count along ray (railgun). */
  pierceCount: number;
  /** VFX trail color hex. */
  vfxColorHex: number;
}

export const HANDHELD_WEAPON_SPECS: Readonly<
  Record<CapytorioHandheldWeaponId, CapytorioHandheldWeaponSpec>
> = {
  pistol: {
    id: 'pistol',
    label: 'Pistol',
    cooldownSec: 0.2,
    rangeMeters: 15,
    damageType: 'physical',
    baseDamage: 12,
    compatibleAmmo: [
      'uranium_rounds_magazine',
      'piercing_rounds_magazine',
      'firearm_magazine',
    ],
    pelletCount: 1,
    isBallistic: false,
    splashRadiusMeters: 0,
    stunSec: 0,
    pierceCount: 1,
    vfxColorHex: 0xfef08a,
  },
  submachine_gun: {
    id: 'submachine_gun',
    label: 'Submachine gun',
    cooldownSec: 0.083,
    rangeMeters: 18,
    damageType: 'physical',
    baseDamage: 14,
    compatibleAmmo: [
      'uranium_rounds_magazine',
      'piercing_rounds_magazine',
      'firearm_magazine',
    ],
    pelletCount: 1,
    isBallistic: false,
    splashRadiusMeters: 0,
    stunSec: 0,
    pierceCount: 1,
    vfxColorHex: 0xfde047,
  },
  shotgun: {
    id: 'shotgun',
    label: 'Shotgun',
    cooldownSec: 0.65,
    rangeMeters: 15,
    damageType: 'physical',
    baseDamage: 10,
    compatibleAmmo: ['piercing_shotgun_shell', 'shotgun_shell'],
    pelletCount: 6,
    isBallistic: false,
    splashRadiusMeters: 2.8,
    stunSec: 0,
    pierceCount: 1,
    vfxColorHex: 0xfb923c,
  },
  combat_shotgun: {
    id: 'combat_shotgun',
    label: 'Combat shotgun',
    cooldownSec: 0.45,
    rangeMeters: 16,
    damageType: 'physical',
    baseDamage: 14,
    compatibleAmmo: ['piercing_shotgun_shell', 'shotgun_shell'],
    pelletCount: 8,
    isBallistic: false,
    splashRadiusMeters: 3.4,
    stunSec: 0,
    pierceCount: 1,
    vfxColorHex: 0xf97316,
  },
  flamethrower: {
    id: 'flamethrower',
    label: 'Flamethrower',
    cooldownSec: 0.14,
    rangeMeters: 16,
    damageType: 'fire',
    baseDamage: 22,
    compatibleAmmo: ['flamethrower_ammo'],
    pelletCount: 1,
    isBallistic: false,
    splashRadiusMeters: 3.2,
    stunSec: 0,
    pierceCount: 1,
    vfxColorHex: 0xf97316,
  },
  rocket_launcher: {
    id: 'rocket_launcher',
    label: 'Rocket launcher',
    cooldownSec: 0.9,
    rangeMeters: 36,
    damageType: 'explosion',
    baseDamage: 160,
    compatibleAmmo: ['atomic_bomb', 'explosive_rocket', 'rocket'],
    pelletCount: 1,
    isBallistic: true,
    splashRadiusMeters: 6.5,
    stunSec: 0,
    pierceCount: 1,
    vfxColorHex: 0xef4444,
  },
  teslagun: {
    id: 'teslagun',
    label: 'Tesla gun',
    cooldownSec: 0.7,
    rangeMeters: 24,
    damageType: 'electric',
    baseDamage: 95,
    compatibleAmmo: ['tesla_ammo'],
    pelletCount: 3,
    isBallistic: false,
    splashRadiusMeters: 6.0,
    stunSec: 1.5,
    pierceCount: 3,
    vfxColorHex: 0x38bdf8,
  },
  railgun: {
    id: 'railgun',
    label: 'Railgun',
    cooldownSec: 1.4,
    rangeMeters: 42,
    damageType: 'physical',
    baseDamage: 320,
    compatibleAmmo: ['railgun_ammo'],
    pelletCount: 1,
    isBallistic: false,
    splashRadiusMeters: 2.2,
    stunSec: 0.4,
    pierceCount: 6,
    vfxColorHex: 0x93c5fd,
  },
};

export const HANDHELD_WEAPON_IDS: readonly CapytorioHandheldWeaponId[] = [
  'pistol',
  'submachine_gun',
  'shotgun',
  'combat_shotgun',
  'flamethrower',
  'rocket_launcher',
  'teslagun',
  'railgun',
];

export const COMBAT_CAPSULE_IDS: readonly CapytorioCombatCapsuleId[] = [
  'grenade',
  'cluster_grenade',
  'poison_capsule',
  'slowdown_capsule',
  'defender_bee_capsule',
  'distractor_bee_capsule',
  'destroyer_bee_capsule',
];

const HANDHELD_WEAPON_SET = new Set<string>(HANDHELD_WEAPON_IDS);
const COMBAT_CAPSULE_SET = new Set<string>(COMBAT_CAPSULE_IDS);

export function isHandheldWeaponId(id: string | null | undefined): id is CapytorioHandheldWeaponId {
  return typeof id === 'string' && HANDHELD_WEAPON_SET.has(id);
}

export function isCombatCapsuleId(id: string | null | undefined): id is CapytorioCombatCapsuleId {
  return typeof id === 'string' && COMBAT_CAPSULE_SET.has(id);
}

/** Multiplier applied to weapon base damage by ammo tier. */
export function getAmmoDamageMultiplier(ammoId: CapytorioItemId): number {
  switch (ammoId) {
    case 'uranium_rounds_magazine':
      return 2.6;
    case 'piercing_rounds_magazine':
      return 1.65;
    case 'piercing_shotgun_shell':
      return 1.6;
    case 'explosive_rocket':
      return 1.15;
    case 'atomic_bomb':
      return 6.0;
    default:
      return 1.0;
  }
}

const SCRATCH_DRONE_TARGET: CapytorioCombatDogTargetOut = {
  dogId: -1,
  lx: 0,
  lz: 0,
  distMeters: 0,
};

/**
 * Zero-allocation SoA pool managing ballistic grenades/rockets/capsules,
 * lingering Citrus Repellent / Slowdown Mist clouds, and orbiting/stationary
 * Defender / Distractor / Destroyer escort drones.
 */
export class CapytorioCombatProjectilePool implements CapytorioCombatProjectilePoolHandle {
  // --- Ballistic Projectile SoA ---
  private readonly projActive = new Uint8Array(MAX_COMBAT_PROJECTILES);
  private readonly projKind = new Uint8Array(MAX_COMBAT_PROJECTILES);
  private readonly projStartX = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projStartZ = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projTargetX = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projTargetZ = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projX = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projY = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projZ = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projAge = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projDuration = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projArcHeight = new Float32Array(MAX_COMBAT_PROJECTILES);
  private readonly projDamage = new Float32Array(MAX_COMBAT_PROJECTILES);
  private projCursor = 0;
  private activeProjectileCount = 0;

  // --- Lingering Cloud SoA ---
  private readonly cloudActive = new Uint8Array(MAX_COMBAT_CLOUDS);
  private readonly cloudKind = new Uint8Array(MAX_COMBAT_CLOUDS);
  private readonly cloudX = new Float32Array(MAX_COMBAT_CLOUDS);
  private readonly cloudZ = new Float32Array(MAX_COMBAT_CLOUDS);
  private readonly cloudRadius = new Float32Array(MAX_COMBAT_CLOUDS);
  private readonly cloudAge = new Float32Array(MAX_COMBAT_CLOUDS);
  private readonly cloudDuration = new Float32Array(MAX_COMBAT_CLOUDS);
  private readonly cloudTickAccum = new Float32Array(MAX_COMBAT_CLOUDS);
  private cloudCursor = 0;
  private activeCloudCount = 0;

  // --- Escort Drone SoA ---
  private readonly droneActive = new Uint8Array(MAX_ESCORT_DRONES);
  private readonly droneKind = new Uint8Array(MAX_ESCORT_DRONES);
  private readonly droneX = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneY = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneZ = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneAnchorX = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneAnchorZ = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneOrbitAngle = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneOrbitRadius = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneYaw = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneLifeRemaining = new Float32Array(MAX_ESCORT_DRONES);
  private readonly droneFireCooldown = new Float32Array(MAX_ESCORT_DRONES);
  private droneCursor = 0;
  private activeDroneCount = 0;
  private followerDroneCount = 0;
  private followerRobotCap = DEFAULT_FOLLOWER_ROBOT_CAP;

  private readonly renderView: CapytorioCombatPoolRenderView;

  constructor() {
    this.renderView = {
      projActive: this.projActive,
      projKind: this.projKind,
      projX: this.projX,
      projY: this.projY,
      projZ: this.projZ,
      cloudActive: this.cloudActive,
      cloudKind: this.cloudKind,
      cloudX: this.cloudX,
      cloudZ: this.cloudZ,
      cloudRadius: this.cloudRadius,
      cloudAge: this.cloudAge,
      cloudDuration: this.cloudDuration,
      droneActive: this.droneActive,
      droneKind: this.droneKind,
      droneX: this.droneX,
      droneY: this.droneY,
      droneZ: this.droneZ,
      droneYaw: this.droneYaw,
    };
  }

  public setFollowerRobotCap(cap: number): void {
    this.followerRobotCap = Math.max(5, Math.min(MAX_ESCORT_DRONES, Math.floor(cap)));
  }

  public getFollowerRobotCap(): number {
    return this.followerRobotCap;
  }

  public getActiveProjectileCount(): number {
    return this.activeProjectileCount;
  }

  public getActiveCloudCount(): number {
    return this.activeCloudCount;
  }

  public getActiveDroneCount(): number {
    return this.activeDroneCount;
  }

  public getFollowerDroneCount(): number {
    return this.followerDroneCount;
  }

  public getRenderView(): CapytorioCombatPoolRenderView {
    return this.renderView;
  }

  public reset(): void {
    this.projActive.fill(0);
    this.cloudActive.fill(0);
    this.droneActive.fill(0);
    this.activeProjectileCount = 0;
    this.activeCloudCount = 0;
    this.activeDroneCount = 0;
    this.followerDroneCount = 0;
    this.projCursor = 0;
    this.cloudCursor = 0;
    this.droneCursor = 0;
  }

  public spawnProjectile(
    kind: CapytorioCombatProjectileKind,
    startX: number,
    startZ: number,
    targetX: number,
    targetZ: number,
    damage = 35,
    durationSec?: number
  ): boolean {
    const code = PROJ_KIND_TO_CODE[kind];
    if (!code) return false;
    let slot = -1;
    for (let i = 0; i < MAX_COMBAT_PROJECTILES; i++) {
      const idx = (this.projCursor + i) % MAX_COMBAT_PROJECTILES;
      if (this.projActive[idx] === 0) {
        slot = idx;
        this.projCursor = (idx + 1) % MAX_COMBAT_PROJECTILES;
        break;
      }
    }
    if (slot < 0) {
      // Recycle oldest ring slot cleanly
      slot = this.projCursor;
      this.projCursor = (this.projCursor + 1) % MAX_COMBAT_PROJECTILES;
    } else {
      this.activeProjectileCount++;
    }

    const dist = Math.hypot(targetX - startX, targetZ - startZ);
    const isRocket =
      code === PROJ_CODE_ROCKET ||
      code === PROJ_CODE_EXPLOSIVE_ROCKET ||
      code === PROJ_CODE_ATOMIC_BOMB;
    const speed = isRocket ? 28 : code === PROJ_CODE_CLUSTER_SUB ? 12 : 18;
    const flightSec =
      durationSec !== undefined
        ? Math.max(0.08, durationSec)
        : Math.max(0.18, Math.min(1.6, dist / speed));

    this.projActive[slot] = 1;
    this.projKind[slot] = code;
    this.projStartX[slot] = startX;
    this.projStartZ[slot] = startZ;
    this.projTargetX[slot] = targetX;
    this.projTargetZ[slot] = targetZ;
    this.projX[slot] = startX;
    this.projY[slot] = isRocket ? 1.35 : 1.15;
    this.projZ[slot] = startZ;
    this.projAge[slot] = 0;
    this.projDuration[slot] = flightSec;
    this.projArcHeight[slot] = isRocket
      ? Math.min(2.2, dist * 0.06)
      : code === PROJ_CODE_CLUSTER_SUB
        ? 1.9
        : Math.max(1.8, Math.min(5.5, dist * 0.22));
    this.projDamage[slot] = damage;
    return true;
  }

  public spawnCloud(
    kind: CapytorioCombatCloudKind,
    centerX: number,
    centerZ: number,
    radiusMeters = 9.0,
    durationSec = 20.0
  ): boolean {
    const code = CLOUD_KIND_TO_CODE[kind];
    if (!code) return false;
    let slot = -1;
    for (let i = 0; i < MAX_COMBAT_CLOUDS; i++) {
      const idx = (this.cloudCursor + i) % MAX_COMBAT_CLOUDS;
      if (this.cloudActive[idx] === 0) {
        slot = idx;
        this.cloudCursor = (idx + 1) % MAX_COMBAT_CLOUDS;
        break;
      }
    }
    if (slot < 0) {
      slot = this.cloudCursor;
      this.cloudCursor = (this.cloudCursor + 1) % MAX_COMBAT_CLOUDS;
    } else {
      this.activeCloudCount++;
    }

    this.cloudActive[slot] = 1;
    this.cloudKind[slot] = code;
    this.cloudX[slot] = centerX;
    this.cloudZ[slot] = centerZ;
    this.cloudRadius[slot] = Math.max(2.0, radiusMeters);
    this.cloudAge[slot] = 0;
    this.cloudDuration[slot] = Math.max(2.0, durationSec);
    // Fire immediately on first step after spawn
    this.cloudTickAccum[slot] = 0.5;
    return true;
  }

  public spawnEscortDroneBatch(
    kind: CapytorioEscortDroneKind,
    anchorX: number,
    anchorZ: number,
    heroX: number,
    heroZ: number
  ): number {
    const code = DRONE_KIND_TO_CODE[kind];
    if (!code) return 0;
    const isFollower = code === DRONE_CODE_DEFENDER || code === DRONE_CODE_DESTROYER;
    const desiredCount =
      code === DRONE_CODE_DESTROYER ? 5 : code === DRONE_CODE_DISTRACTOR ? 3 : 1;
    const lifetimeSec = code === DRONE_CODE_DESTROYER ? 120 : 45;
    const orbitRadius = code === DRONE_CODE_DESTROYER ? 4.4 : code === DRONE_CODE_DEFENDER ? 3.2 : 2.2;

    let spawned = 0;
    for (let n = 0; n < desiredCount; n++) {
      if (isFollower && this.followerDroneCount >= this.followerRobotCap) {
        break;
      }
      let slot = -1;
      for (let i = 0; i < MAX_ESCORT_DRONES; i++) {
        const idx = (this.droneCursor + i) % MAX_ESCORT_DRONES;
        if (this.droneActive[idx] === 0) {
          slot = idx;
          this.droneCursor = (idx + 1) % MAX_ESCORT_DRONES;
          break;
        }
      }
      if (slot < 0) break;

      const phaseOffset = (n / Math.max(1, desiredCount)) * Math.PI * 2 + this.activeDroneCount * 0.7;
      const cx = isFollower ? heroX : anchorX;
      const cz = isFollower ? heroZ : anchorZ;
      const sx = cx + Math.cos(phaseOffset) * orbitRadius;
      const sz = cz + Math.sin(phaseOffset) * orbitRadius;

      this.droneActive[slot] = 1;
      this.droneKind[slot] = code;
      this.droneX[slot] = sx;
      this.droneY[slot] = code === DRONE_CODE_DESTROYER ? 3.1 : 2.5;
      this.droneZ[slot] = sz;
      this.droneAnchorX[slot] = sx;
      this.droneAnchorZ[slot] = sz;
      this.droneOrbitAngle[slot] = phaseOffset;
      this.droneOrbitRadius[slot] = orbitRadius;
      this.droneYaw[slot] = 0;
      this.droneLifeRemaining[slot] = lifetimeSec;
      this.droneFireCooldown[slot] = 0.15 + n * 0.08;

      this.activeDroneCount++;
      if (isFollower) {
        this.followerDroneCount++;
      }
      spawned++;
    }
    return spawned;
  }

  public step(dt: number, ctx: CapytorioCombatPoolStepContext): void {
    const safeDt = Math.max(0, Math.min(0.25, dt));
    if (safeDt <= 0) return;

    // 1. Step Ballistic Projectiles
    if (this.activeProjectileCount > 0) {
      for (let i = 0; i < MAX_COMBAT_PROJECTILES; i++) {
        if (this.projActive[i] === 0) continue;
        const age = this.projAge[i] + safeDt;
        const dur = this.projDuration[i];
        this.projAge[i] = age;

        const t = dur > 1e-4 ? Math.min(1, age / dur) : 1;
        const sx = this.projStartX[i];
        const sz = this.projStartZ[i];
        const tx = this.projTargetX[i];
        const tz = this.projTargetZ[i];
        this.projX[i] = sx + (tx - sx) * t;
        this.projZ[i] = sz + (tz - sz) * t;
        this.projY[i] = 1.15 * (1 - t) + 0.35 * t + 4 * this.projArcHeight[i] * t * (1 - t);

        if (t >= 1) {
          const code = this.projKind[i];
          const dmg = this.projDamage[i];
          this.projActive[i] = 0;
          this.activeProjectileCount = Math.max(0, this.activeProjectileCount - 1);
          this.detonateProjectile(code, tx, tz, dmg, ctx);
        }
      }
    }

    // 2. Step Lingering Clouds (Citrus Repellent & Slowdown Mist)
    if (this.activeCloudCount > 0) {
      for (let i = 0; i < MAX_COMBAT_CLOUDS; i++) {
        if (this.cloudActive[i] === 0) continue;
        const age = this.cloudAge[i] + safeDt;
        this.cloudAge[i] = age;
        if (age >= this.cloudDuration[i]) {
          this.cloudActive[i] = 0;
          this.activeCloudCount = Math.max(0, this.activeCloudCount - 1);
          continue;
        }
        const tickAccum = this.cloudTickAccum[i] + safeDt;
        if (tickAccum >= 0.5) {
          this.cloudTickAccum[i] = tickAccum - 0.5;
          const cx = this.cloudX[i];
          const cz = this.cloudZ[i];
          const radius = this.cloudRadius[i];
          const code = this.cloudKind[i];
          if (code === CLOUD_CODE_SLOWDOWN_MIST) {
            ctx.applyRadialStatus(cx, cz, radius, 6.0, 0, 0);
          } else if (code === CLOUD_CODE_CITRUS_REPELLENT) {
            ctx.applyRadialStatus(cx, cz, radius, 0, 0, 4.5);
            ctx.applyRadialBurst(cx, cz, radius, 12, 'physical');
          }
        } else {
          this.cloudTickAccum[i] = tickAccum;
        }
      }
    }

    // 3. Step Escort Drones (Defender, Distractor, Destroyer)
    if (this.activeDroneCount > 0) {
      for (let i = 0; i < MAX_ESCORT_DRONES; i++) {
        if (this.droneActive[i] === 0) continue;
        const life = this.droneLifeRemaining[i] - safeDt;
        const code = this.droneKind[i];
        if (life <= 0) {
          this.droneActive[i] = 0;
          this.activeDroneCount = Math.max(0, this.activeDroneCount - 1);
          if (code === DRONE_CODE_DEFENDER || code === DRONE_CODE_DESTROYER) {
            this.followerDroneCount = Math.max(0, this.followerDroneCount - 1);
          }
          continue;
        }
        this.droneLifeRemaining[i] = life;

        const isFollower = code === DRONE_CODE_DEFENDER || code === DRONE_CODE_DESTROYER;
        const angularSpeed = code === DRONE_CODE_DESTROYER ? 2.1 : 1.7;
        const angle = (this.droneOrbitAngle[i] + safeDt * angularSpeed) % (Math.PI * 2);
        this.droneOrbitAngle[i] = angle;

        if (isFollower) {
          const rad = this.droneOrbitRadius[i];
          const goalX = ctx.heroLx + Math.cos(angle) * rad;
          const goalZ = ctx.heroLz + Math.sin(angle) * rad;
          const lerp = Math.min(1, safeDt * 6.5);
          this.droneX[i] += (goalX - this.droneX[i]) * lerp;
          this.droneZ[i] += (goalZ - this.droneZ[i]) * lerp;
          this.droneY[i] =
            (code === DRONE_CODE_DESTROYER ? 3.05 : 2.55) + Math.sin(angle * 2.0) * 0.22;
        } else {
          // Stationary Distractor hover
          this.droneY[i] = 2.35 + Math.sin(angle * 2.4) * 0.18;
        }

        const cd = this.droneFireCooldown[i] - safeDt;
        if (cd > 0) {
          this.droneFireCooldown[i] = cd;
          continue;
        }

        const range =
          code === DRONE_CODE_DESTROYER ? 20 : code === DRONE_CODE_DISTRACTOR ? 16 : 15;
        const target = ctx.findNearestDog(this.droneX[i], this.droneZ[i], range, SCRATCH_DRONE_TARGET);
        if (!target) {
          this.droneFireCooldown[i] = 0.2;
          continue;
        }

        this.droneYaw[i] = Math.atan2(target.lx - this.droneX[i], target.lz - this.droneZ[i]);

        if (code === DRONE_CODE_DESTROYER) {
          const dmgMult = ctx.getWeaponDamageMultiplier?.('beam') ?? 1;
          const spdMult = Math.max(0.1, ctx.getWeaponSpeedMultiplier?.('beam') ?? 1);
          this.droneFireCooldown[i] = 0.55 / spdMult;
          ctx.applyDamageToDog(target.dogId, target.lx, target.lz, 42 * dmgMult, 'electric');
          ctx.recordVfx(
            'laser',
            this.droneX[i],
            this.droneY[i],
            this.droneZ[i],
            target.lx,
            0.7,
            target.lz,
            0.22,
            0x38bdf8,
            1.15
          );
          ctx.onSound?.('laser', this.droneX[i], this.droneZ[i]);
        } else if (code === DRONE_CODE_DISTRACTOR) {
          const dmgMult = ctx.getWeaponDamageMultiplier?.('laser') ?? 1;
          const spdMult = Math.max(0.1, ctx.getWeaponSpeedMultiplier?.('laser') ?? 1);
          this.droneFireCooldown[i] = 0.6 / spdMult;
          ctx.applyDamageToDog(target.dogId, target.lx, target.lz, 26 * dmgMult, 'laser');
          ctx.recordVfx(
            'laser',
            this.droneX[i],
            this.droneY[i],
            this.droneZ[i],
            target.lx,
            0.7,
            target.lz,
            0.2,
            0xf59e0b,
            1.0
          );
          ctx.onSound?.('laser', this.droneX[i], this.droneZ[i]);
        } else {
          // Defender kinetic shot
          const dmgMult = ctx.getWeaponDamageMultiplier?.('bullet') ?? 1;
          const spdMult = Math.max(0.1, ctx.getWeaponSpeedMultiplier?.('bullet') ?? 1);
          this.droneFireCooldown[i] = 0.45 / spdMult;
          ctx.applyDamageToDog(target.dogId, target.lx, target.lz, 18 * dmgMult, 'physical');
          ctx.recordVfx(
            'muzzle',
            this.droneX[i],
            this.droneY[i],
            this.droneZ[i],
            target.lx,
            0.65,
            target.lz,
            0.14,
            0xfef08a,
            0.85
          );
          ctx.onSound?.('gun', this.droneX[i], this.droneZ[i]);
        }
      }
    }
  }

  private detonateProjectile(
    code: number,
    tx: number,
    tz: number,
    damage: number,
    ctx: CapytorioCombatPoolStepContext
  ): void {
    switch (code) {
      case PROJ_CODE_GRENADE:
        ctx.applyRadialBurst(tx, tz, 6.5, damage, 'explosion');
        ctx.clearTreesInRadius(tx, tz, 2);
        ctx.recordVfx('boop', tx, 0.7, tz, tx, 1.3, tz, 0.34, 0xf97316, 2.2);
        ctx.onSound?.('explosion', tx, tz);
        break;
      case PROJ_CODE_CLUSTER_GRENADE: {
        ctx.applyRadialBurst(tx, tz, 6.5, damage, 'explosion');
        ctx.clearTreesInRadius(tx, tz, 2);
        ctx.recordVfx('boop', tx, 0.7, tz, tx, 1.4, tz, 0.36, 0xef4444, 2.4);
        ctx.onSound?.('explosion', tx, tz);
        // Spawn 7 radial sub-grenade bursts matching Factorio 2.1 cluster-grenade
        for (let k = 0; k < 7; k++) {
          const theta = (k / 7) * Math.PI * 2;
          const subX = tx + Math.cos(theta) * 3.8;
          const subZ = tz + Math.sin(theta) * 3.8;
          this.spawnProjectile('cluster_sub', tx, tz, subX, subZ, damage, 0.28 + (k % 2) * 0.06);
        }
        break;
      }
      case PROJ_CODE_CLUSTER_SUB:
        ctx.applyRadialBurst(tx, tz, 4.5, damage, 'explosion');
        ctx.clearTreesInRadius(tx, tz, 1);
        ctx.recordVfx('boop', tx, 0.55, tz, tx, 1.1, tz, 0.28, 0xfb923c, 1.65);
        break;
      case PROJ_CODE_POISON_CAPSULE:
        this.spawnCloud('citrus_repellent', tx, tz, 9.0, 20.0);
        ctx.applyRadialStatus(tx, tz, 9.0, 0, 0, 5.0);
        ctx.recordVfx('boop', tx, 0.65, tz, tx, 1.2, tz, 0.42, 0xa3e635, 2.8);
        ctx.onSound?.('capsule', tx, tz);
        break;
      case PROJ_CODE_SLOWDOWN_CAPSULE:
        this.spawnCloud('slowdown_mist', tx, tz, 9.0, 30.0);
        ctx.applyRadialStatus(tx, tz, 9.0, 30.0, 0, 0);
        ctx.recordVfx('boop', tx, 0.65, tz, tx, 1.2, tz, 0.42, 0x38bdf8, 2.8);
        ctx.onSound?.('capsule', tx, tz);
        break;
      case PROJ_CODE_DEFENDER_CAPSULE:
        this.spawnEscortDroneBatch('defender', tx, tz, ctx.heroLx, ctx.heroLz);
        ctx.recordVfx('boop', tx, 1.0, tz, tx, 1.4, tz, 0.3, 0x22c55e, 1.5);
        ctx.onSound?.('capsule', tx, tz);
        break;
      case PROJ_CODE_DISTRACTOR_CAPSULE:
        this.spawnEscortDroneBatch('distractor', tx, tz, ctx.heroLx, ctx.heroLz);
        ctx.recordVfx('boop', tx, 1.0, tz, tx, 1.4, tz, 0.3, 0xf59e0b, 1.7);
        ctx.onSound?.('capsule', tx, tz);
        break;
      case PROJ_CODE_DESTROYER_CAPSULE:
        this.spawnEscortDroneBatch('destroyer', tx, tz, ctx.heroLx, ctx.heroLz);
        ctx.recordVfx('boop', tx, 1.0, tz, tx, 1.5, tz, 0.32, 0x38bdf8, 1.9);
        ctx.onSound?.('capsule', tx, tz);
        break;
      case PROJ_CODE_ROCKET:
        ctx.applyRadialBurst(tx, tz, 2.8, damage, 'explosion');
        ctx.recordVfx('boop', tx, 0.7, tz, tx, 1.2, tz, 0.28, 0xf97316, 1.7);
        ctx.onSound?.('explosion', tx, tz);
        break;
      case PROJ_CODE_EXPLOSIVE_ROCKET:
        ctx.applyRadialBurst(tx, tz, 6.5, damage, 'explosion');
        ctx.clearTreesInRadius(tx, tz, 2);
        ctx.recordVfx('boop', tx, 0.7, tz, tx, 1.4, tz, 0.36, 0xef4444, 2.4);
        ctx.onSound?.('explosion', tx, tz);
        break;
      case PROJ_CODE_ATOMIC_BOMB:
        ctx.triggerAtomicMegaBoop(tx, tz);
        ctx.recordVfx('boop', tx, 1.2, tz, tx, 3.2, tz, 0.9, 0x4ade80, 7.5);
        ctx.onSound?.('explosion', tx, tz);
        break;
      default:
        break;
    }
  }
}
