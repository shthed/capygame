/**
 * Pure type-only contracts for Capytorio Milestone 2 Non-Lethal Sausage Dogs,
 * Kennels, Turret Counterplay, Shared 3D Item Pool Writer, and Dog Renderer.
 *
 * INVARIANT: This module MUST contain ONLY `import type`, `export type`, and
 * `export interface` declarations so TypeScript emits ZERO runtime JavaScript
 * bytes and `feature-capytorio-sim` / `feature-capytorio-3d` stay 100% decoupled
 * from the lazy `feature-capytorio-dogs` chunk.
 */

import type * as THREE from 'three';
import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import type { CirclePushScratch } from '../../engine/SurfaceCollisionMath';

export type CapytorioSausageDogEvolutionTier = 'small' | 'medium' | 'big' | 'behemoth';

export type CapytorioSausageDogBehaviorState =
  | 'raiding'
  | 'snacking'
  | 'underground'
  | 'splitter'
  | 'retreating'
  | 'entering_kennel'
  | 'sleeping'
  | 'returning_to_nap'
  | 'foraging_fruit'
  | 'shift_seeking'
  | 'bee_herded';

export type CapytorioDamageType = 'physical' | 'laser' | 'fire' | 'electric' | 'explosion';

export interface CapytorioSausageDogUndergroundTransitState {
  entryMachineId: number;
  exitMachineId: number;
  entryGx: number;
  entryGz: number;
  exitGx: number;
  exitGz: number;
  dir: CapytorioDirection;
  variantItemId: CapytorioItemId;
  speedMetersPerSec: number;
  progressMeters: number;
  totalSpanMeters: number;
}

export interface CapytorioSausageDogKennelState {
  id: number;
  gx: number;
  gz: number;
  factionId: string;
  cooldownSec: number;
  activeDogIds: number[];
  sleeping: boolean;
  /** True for the cozy Starter Friendly Kennel & player-built Shift Kennels (spawns rested tamed bandana dogs). */
  isFriendlyShiftKennel?: boolean;
  /** Stored items deposited by returning Sausage Dogs (acts as a soft-limited chest with no hard overfill cap). */
  storage?: Partial<Record<CapytorioItemId, number>>;
  /** Factorio-style pollution absorbed from this kennel's local 32x32 chunk toward the next raid wave. */
  absorbedPollution?: number;
}

export interface CapytorioSausageDogState {
  id: number;
  kennelId: number;
  prototypeId: string; // e.g. 'capys_world-meadow-sausage-dog'
  tier: CapytorioSausageDogEvolutionTier;
  state: CapytorioSausageDogBehaviorState;
  // Head world-local position & yaw
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  gaitPhase: number;
  // Spine & segment health
  naturalSegments: number;
  maxSegments: number;
  bodySegments: number;
  segmentHp: number;
  damageAccum: number;
  stolenItems: CapytorioItemId[];
  // Optional compact spine snapshot (serialized as flat [x0,z0,x1,z1,...])
  spineCoords?: number[];
  // Active tunnel/splitter/nip/kennel-entry timers
  undergroundTransit?: CapytorioSausageDogUndergroundTransitState | null;
  splitterExitTimerSec?: number;
  nipCooldownSec?: number;
  retreatTimerSec?: number;
  kennelEntryProgress?: number;
  electricSlowSec?: number;
  slowdownSec?: number;
  stunSec?: number;
  repelSec?: number;
  walkDir?: 1 | -1;
  // Living Bio-World: tamed worker bandana dogs, stamina, treats & unbounded fruit growth
  isTamed?: boolean;
  stamina01?: number;
  dogQuality?: 'normal' | 'uncommon' | 'rare' | 'epic' | 'legendary';
  honeyGlazeSec?: number;
  bandanaColorHex?: number;
}

export interface CapytorioSausageDogsSerializedData {
  kennels: CapytorioSausageDogKennelState[];
  dogs: CapytorioSausageDogState[];
  activityScore: number;
  evolutionFactor: number;
  peacefulMode: boolean;
  maxDogLength?: number;
  totalItemsPopped?: number;
  totalDogsShooed?: number;
  nextDogId?: number;
  nextKennelId?: number;
}

export interface CapytorioSharedItemPoolWriter {
  pushItemInstance(
    itemId: string,
    worldX: number,
    worldY: number,
    worldZ: number,
    rx: number,
    ry: number,
    rz: number,
    scale: number
  ): void;
}

export interface CapytorioDogBeltTarget {
  gx: number;
  gz: number;
  machineId: number;
  kind: 'belt' | 'tunnel' | 'splitter';
  dir: CapytorioDirection;
  variantItemId?: CapytorioItemId;
  hasItem: boolean;
  beltSpeedMetersPerSec: number;
}

export interface CapytorioDogOrangeTargetOut {
  lx: number;
  lz: number;
  itemId?: CapytorioItemId;
}

export interface CapytorioDogStepContext {
  heroLx: number;
  heroLy?: number;
  heroLz: number;
  heroRadius?: number;
  heroInVehicle: boolean;
  factoryActivityScore: number;
  /** Monotonic factory obstacle revision (incremented when buildings, walls, or trees change). */
  topologyRevision?: number;
  /** Net cumulative active factory pollution/emission units (0 when only passive belts/chests exist). */
  pollutionUnits?: number;
  /** Current radial pollution/scent reach in tiles from (0, 0). */
  pollutionRadiusTiles?: number;
  /** Transfers up to `maxAmount` pollution from the 32x32 chunk containing `(gx, gz)` into a Wild Kennel. */
  consumeChunkPollutionForKennel?: (gx: number, gz: number, maxAmount: number) => number;
  /** Reads current pollution concentration in the 32x32 chunk containing `(gx, gz)`. */
  sampleChunkPollutionAt?: (gx: number, gz: number) => number;
  /** Returns packed `[gx0, gz0, ...]` Factorio `enemy-base` spawner tile coordinates inside 32x32 chunk `(cx, cy)`. */
  sampleFactorioBiterSpawnersInChunk?: (cx: number, cy: number) => Int16Array;
  isTileWater: (gx: number, gz: number) => boolean;
  isTileSolidForDogs: (gx: number, gz: number) => boolean;
  /** Optional strict wall/gate tile barrier (stone_wall & gate) separating hard defensive walls from squeezable factory buildings. */
  isTileHardWallForDogs?: (gx: number, gz: number) => boolean;
  /** Optional standing tree lookup so dog A* pathfinding routes smoothly around trees. */
  hasTreeAt?: (gx: number, gz: number) => boolean;
  resolveSolidMachinePush?: (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch,
    buildingSqueezeRadius?: number
  ) => boolean;
  resolveStandingTreePush?: (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch,
    allowWeaveSqueeze?: boolean,
    moveDirX?: number,
    moveDirZ?: number
  ) => boolean;
  resolveUfoPush?: (lx: number, lz: number, radius: number, out: CirclePushScratch) => boolean;
  resolveFallenTreePush?: (
    lx: number,
    lz: number,
    radius: number,
    minY: number,
    maxY: number,
    out: CirclePushScratch
  ) => boolean;
  findNearestOrangeSource?: (
    lx: number,
    lz: number,
    maxDistMeters: number,
    out: CapytorioDogOrangeTargetOut,
    isExcludedTile?: (gx: number, gz: number) => boolean
  ) => boolean;
  findNearbyBeltOrItemTarget: (
    lx: number,
    lz: number,
    searchRadiusTiles: number,
    isExcludedTile?: (gx: number, gz: number) => boolean
  ) => { lx: number; lz: number; gx: number; gz: number; kind: 'belt' | 'spilled' } | null;
  tryStealBeltOrSpilledItemAt: (gx: number, gz: number) => CapytorioItemId | null;
  getBeltTileInfo: (gx: number, gz: number) => CapytorioDogBeltTarget | null;
  findPairedTunnelExit: (
    entryGx: number,
    entryGz: number,
    dir: CapytorioDirection,
    variantItemId: CapytorioItemId
  ) => { machineId: number; gx: number; gz: number; speedMetersPerSec: number } | null;
  isTunnelMachineAlive: (machineId: number) => boolean;
  resolveSplitterOutputTile: (
    splitterMachineId: number
  ) => { gx: number; gz: number; dir: CapytorioDirection } | null;
  spawnProtectedRecoveryItem: (itemId: CapytorioItemId, lx: number, lz: number) => boolean;
  onDogHopNipHero?: (dogId: number, lx: number, lz: number) => void;
  onDogYip?: (lx: number, lz: number) => void;
  onDogTunnelWhoosh?: (lx: number, lz: number) => void;
  onDogBoopPop?: (lx: number, lz: number, poppedCount: number) => void;
  onDogFruitCrunch?: (lx: number, lz: number) => void;
  onKennelItemsChanged?: (kennelId: number, gx: number, gz: number) => void;
}

export interface CapytorioDogBoopResult {
  booped: boolean;
  dogId: number | null;
  poppedItems: CapytorioItemId[];
  sentRetreating: boolean;
}

export interface CapytorioDogTurretDamageResult {
  hit: boolean;
  appliedDamage: number;
  poppedItems: CapytorioItemId[];
  enteredRetreat: boolean;
  remainingSegments: number;
}

export interface CapytorioSausageDogSnapshot {
  kennelCount: number;
  activeDogCount: number;
  raidingDogCount: number;
  retreatingDogCount: number;
  jammedBeltTileCount: number;
  peacefulMode: boolean;
  autopilotPaused: boolean;
  evolutionTier: CapytorioSausageDogEvolutionTier;
  evolutionFactor: number;
  activityScore: number;
  totalItemsPopped: number;
  totalDogsShooed: number;
  /** Number of wild kennels whose chest has reached or exceeded the soft item limit. */
  fullKennelCount?: number;
  /** Total items currently stored across all kennel chests on this surface. */
  totalKennelStoredItems?: number;
  /** Configured maximum sausage dog body segment length (2..63). */
  maxDogLength?: number;
  /** Tile coordinates of the first full kennel (for HUD jump/inspection convenience). */
  nearestFullKennelTile?: { kennelId: number; gx: number; gz: number; storedTotal: number } | null;
}

export type CapytorioDogVfxKind = 'muzzle' | 'laser' | 'flame' | 'boop';

export interface CapytorioSausageDogSystemHandle {
  step(dt: number, ctx: CapytorioDogStepContext): void;
  isBeltTileJammed(tileKey: string): boolean;
  isBeltTileJammedAt?(gx: number, gz: number): boolean;
  recordTurretVfx(
    kind: CapytorioDogVfxKind,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    durationSec: number,
    colorHex: number,
    scale?: number
  ): void;
  upsertLaserBeamVfx?(
    sourceId: number,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    durationSec: number,
    colorHex: number,
    scale?: number
  ): void;
  clearLaserBeamVfx?(sourceId: number): void;
  findBestTurretTarget(
    turretLx: number,
    turretLz: number,
    turretKind: 'gun_turret' | 'laser_turret' | 'flamethrower_turret',
    facingDir: CapytorioDirection,
    assignedTargetCounts?: ReadonlyMap<number, number>,
    preferredDogId?: number | null,
    facingDir8?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
    rangeScale?: number
  ): { dogId: number; lx: number; lz: number; distMeters: number } | null;
  applyTurretDamage(
    dogId: number,
    rawDamage: number,
    damageType: CapytorioDamageType,
    ctx: Pick<CapytorioDogStepContext, 'spawnProtectedRecoveryItem' | 'onDogYip' | 'onDogBoopPop'>
  ): CapytorioDogTurretDamageResult;
  applyOnFootBoopShoo(
    heroLx: number,
    heroLz: number,
    targetDogId: number | null,
    ctx: Pick<CapytorioDogStepContext, 'spawnProtectedRecoveryItem' | 'onDogYip' | 'onDogBoopPop'>
  ): CapytorioDogBoopResult;
  getNearestDogForBoop(
    heroLx: number,
    heroLz: number,
    maxRangeTiles?: number,
    out?: { dogId: number; distTiles: number; lx: number; lz: number },
    attackingOnly?: boolean
  ): { dogId: number; distTiles: number; lx: number; lz: number } | null;
  spawnTestRaid(
    nearGx: number,
    nearGz: number,
    ctx: Pick<CapytorioDogStepContext, 'isTileWater' | 'isTileSolidForDogs'>
  ): number;
  spawnStarterFriendlyKennel?(
    gx: number,
    gz: number,
    dogCount?: number
  ): CapytorioSausageDogKennelState;
  feedDogFruitUnbounded?(dogId: number, fruitCount?: number): number;
  tameDogById?(dogId: number): boolean;
  detachDogById?(dogId: number): CapytorioSausageDogState | null;
  releaseTiredWorkerDog?(params: {
    dogId: number;
    kennelId: number;
    tier: CapytorioSausageDogEvolutionTier;
    bodySegments: number;
    dogQuality?: 'normal' | 'uncommon' | 'rare' | 'epic' | 'legendary';
    bandanaColorHex?: number;
    exitLx: number;
    exitLz: number;
  }): CapytorioSausageDogState;
  restoreDogFromAbortedHerding?(dogId: number): void;
  setPeacefulMode(peaceful: boolean): void;
  isPeacefulMode(): boolean;
  setMaxDogLength?(maxLength: number): void;
  getMaxDogLength?(): number;
  setAutopilotTutorialActive(active: boolean): void;
  isAutopilotTutorialActive(): boolean;
  setMapGenConfig(
    seed: number,
    startingArea: number,
    kennelFrequency: number,
    peaceful: boolean
  ): void;
  getKennelAt(gx: number, gz: number): CapytorioSausageDogKennelState | null;
  getKennelStoredTotal?(kennelId: number): number;
  isKennelFull?(kennelId: number): boolean;
  depositItemIntoKennel?(
    kennelId: number,
    itemId: CapytorioItemId,
    count?: number,
    respectSoftLimit?: boolean
  ): number;
  withdrawItemFromKennel?(
    kennelId: number,
    itemId?: CapytorioItemId,
    maxAmount?: number
  ): Array<{ item: CapytorioItemId; count: number }>;
  /** Zero-allocation primitive withdrawal for hot-path inserter grabs. */
  takeSingleItemFromKennel?(
    kennelId: number,
    itemId: CapytorioItemId,
    maxAmount?: number
  ): number;
  getActiveDogs(): readonly CapytorioSausageDogState[];
  /** Surface dogs currently in the far distance-LOD band (diagnostics only). */
  getFarLodDogCount?(): number;
  getKennels(): readonly CapytorioSausageDogKennelState[];
  removeWildKennelById?(kennelId: number): CapytorioSausageDogKennelState | null;
  restoreWildKennel?(kennel: CapytorioSausageDogKennelState): void;
  resolveCircleAgainstKennels(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean;
  resolveCircleAgainstDogs(
    lx: number,
    lz: number,
    radius: number,
    minY: number,
    maxY: number,
    out: CirclePushScratch,
    allowDogYield?: boolean
  ): boolean;
  serialize(): CapytorioSausageDogsSerializedData;
  hydrate(data: CapytorioSausageDogsSerializedData | null | undefined): void;
  reset(): void;
  dispose?(): void;
  getSnapshot(): CapytorioSausageDogSnapshot;
  getJammedBeltTileCount?(): number;
  getCombatPool?(): CapytorioCombatProjectilePoolHandle;
  applyDogStatus?(dogId: number, slowdownSec: number, stunSec: number, repelSec: number): boolean;
}

export type CapytorioHandheldWeaponId =
  | 'pistol'
  | 'submachine_gun'
  | 'shotgun'
  | 'combat_shotgun'
  | 'flamethrower'
  | 'rocket_launcher'
  | 'teslagun'
  | 'railgun';

export type CapytorioCombatCapsuleId =
  | 'grenade'
  | 'cluster_grenade'
  | 'poison_capsule'
  | 'slowdown_capsule'
  | 'defender_bee_capsule'
  | 'distractor_bee_capsule'
  | 'destroyer_bee_capsule';

export interface CapytorioHeroWeaponSlot {
  weaponId: CapytorioHandheldWeaponId | null;
  ammoId: CapytorioItemId | null;
}

export interface CapytorioHeroWeaponLoadoutState {
  slots: [CapytorioHeroWeaponSlot, CapytorioHeroWeaponSlot, CapytorioHeroWeaponSlot];
  activeSlotIndex: 0 | 1 | 2;
}

export type CapytorioCombatProjectileKind =
  | 'grenade'
  | 'cluster_grenade'
  | 'cluster_sub'
  | 'poison_capsule'
  | 'slowdown_capsule'
  | 'rocket'
  | 'explosive_rocket'
  | 'atomic_bomb'
  | 'defender_bee_capsule'
  | 'distractor_bee_capsule'
  | 'destroyer_bee_capsule';

export type CapytorioCombatCloudKind = 'citrus_repellent' | 'slowdown_mist';

export type CapytorioEscortDroneKind = 'defender' | 'distractor' | 'destroyer';

export interface CapytorioCombatDogTargetOut {
  dogId: number;
  lx: number;
  lz: number;
  distMeters: number;
}

export interface CapytorioCombatPoolStepContext {
  heroLx: number;
  heroLz: number;
  findNearestDog(
    lx: number,
    lz: number,
    maxRangeMeters: number,
    out: CapytorioCombatDogTargetOut
  ): CapytorioCombatDogTargetOut | null;
  applyDamageToDog(
    dogId: number,
    hintLx: number,
    hintLz: number,
    rawDamage: number,
    damageType: CapytorioDamageType
  ): boolean;
  applyRadialBurst(
    centerLx: number,
    centerLz: number,
    radiusMeters: number,
    rawDamage: number,
    damageType: CapytorioDamageType
  ): number;
  applyRadialStatus(
    centerLx: number,
    centerLz: number,
    radiusMeters: number,
    slowdownSec: number,
    stunSec: number,
    repelSec: number
  ): number;
  triggerAtomicMegaBoop(targetLx: number, targetLz: number): void;
  clearTreesInRadius(centerLx: number, centerLz: number, radiusTiles: number): number;
  recordVfx(
    kind: CapytorioDogVfxKind,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    durationSec: number,
    colorHex: number,
    scale?: number
  ): void;
  onSound?: (kind: 'gun' | 'laser' | 'explosion' | 'capsule', lx: number, lz: number) => void;
  getWeaponDamageMultiplier?: (ammoCategory: string) => number;
  getWeaponSpeedMultiplier?: (ammoCategory: string) => number;
}

export interface CapytorioCombatPoolRenderView {
  readonly projActive: Uint8Array;
  readonly projKind: Uint8Array;
  readonly projX: Float32Array;
  readonly projY: Float32Array;
  readonly projZ: Float32Array;
  readonly cloudActive: Uint8Array;
  readonly cloudKind: Uint8Array;
  readonly cloudX: Float32Array;
  readonly cloudZ: Float32Array;
  readonly cloudRadius: Float32Array;
  readonly cloudAge: Float32Array;
  readonly cloudDuration: Float32Array;
  readonly droneActive: Uint8Array;
  readonly droneKind: Uint8Array;
  readonly droneX: Float32Array;
  readonly droneY: Float32Array;
  readonly droneZ: Float32Array;
  readonly droneYaw: Float32Array;
}

export interface CapytorioCombatProjectilePoolHandle {
  setFollowerRobotCap(cap: number): void;
  getFollowerRobotCap(): number;
  getActiveProjectileCount(): number;
  getActiveCloudCount(): number;
  getActiveDroneCount(): number;
  getFollowerDroneCount(): number;
  getRenderView(): CapytorioCombatPoolRenderView;
  spawnProjectile(
    kind: CapytorioCombatProjectileKind,
    startX: number,
    startZ: number,
    targetX: number,
    targetZ: number,
    damage?: number,
    durationSec?: number
  ): boolean;
  spawnCloud(
    kind: CapytorioCombatCloudKind,
    centerX: number,
    centerZ: number,
    radiusMeters?: number,
    durationSec?: number
  ): boolean;
  spawnEscortDroneBatch(
    kind: CapytorioEscortDroneKind,
    anchorX: number,
    anchorZ: number,
    heroX: number,
    heroZ: number
  ): number;
  step(dt: number, ctx: CapytorioCombatPoolStepContext): void;
  reset(): void;
}

export interface CapytorioSausageDogRendererHandle {
  readonly root: THREE.Group;
  sync(
    dogSystem: CapytorioSausageDogSystemHandle | null,
    itemPoolWriter: CapytorioSharedItemPoolWriter,
    camX: number,
    camZ: number,
    dt: number,
    timeSec: number,
    visible: boolean,
    altitudeRadius: number,
    maxViewRadiusMeters?: number,
    showDogsOverride?: boolean,
    renderItemsOverride?: boolean,
    showIntermediatePaws?: boolean
  ): void;
  dispose(): void;
}
