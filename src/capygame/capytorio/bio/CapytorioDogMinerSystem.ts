/**
 * Symbiotic Living Bio-World Dog Workforce Shifts, Unlimited-Length Dogs, Treat Buffs,
 * Belly-Rubs, Multi-Bee Dog Herding, Tethered Sausage-Dog Miners (with Traveling-Wave
 * Dorsal Ripple & Slip-Drop Physics), and Deep-Dig Natural Quality Ore Simulation.
 *
 * Strictly zero per-frame heap allocations inside `step()`.
 */

import { CAPYTORIO_TILE_SIZE, type CapytorioItemId } from '../core/CapytorioData';
import type { CapytorioSausageDogEvolutionTier } from '../dogs/CapytorioDogContracts';
import {
  normalizeCapytorioQuality,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import {
  getBioCrewProfileForSurface,
  isCapytorioDogPoweredVariant,
  isCapytorioSausageDogMinerVariant,
  type CapytorioBeeHerdingTether,
  type CapytorioBioActionPrompt,
  type CapytorioBioSerializedState,
  type CapytorioDogWorkerAssignment,
  type CapytorioHeroLeashedDog,
} from './CapytorioBioContracts';

export const MAX_RIPPLE_ORE_CHUNKS = 512;
export const MAX_BEE_HERDING_TETHERS = 64;
export const MAX_DROPPED_QUARRY_CHUNKS = 128;
export const BIO_DEEP_DIG_MAX_DEPTH_M = 3.8;

const BANDANA_PALETTE = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0xec4899] as const;

export const RIPPLE_ORE_ITEM_LIST: readonly CapytorioItemId[] = [
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
  'uranium_ore',
  'tungsten_ore',
  'calcite',
] as const;

const QUALITY_INDEX_TO_ID: readonly CapytorioQualityId[] = [
  'normal',
  'uncommon',
  'rare',
  'epic',
  'legendary',
] as const;

export function pickBandanaColorHex(dogId: number): number {
  return BANDANA_PALETTE[Math.abs(dogId) % BANDANA_PALETTE.length];
}

/**
 * Computes effective work shift endurance (seconds) for a Sausage Dog worker.
 * Longer dogs (no hard length cap!) and Quality Dogs promoted by Royal Jelly Biscuits
 * work proportionally longer marathon shifts before needing to nap/eat fallen fruit.
 */
export function computeDogShiftDurationSec(
  bodySegments: number,
  dogQuality?: CapytorioQualityId | null
): number {
  const segs = Math.max(1, Math.floor(bodySegments));
  const lengthMult = 1.0 + 0.15 * Math.max(0, segs - 1);
  let qualityMult = 1.0;
  switch (dogQuality) {
    case 'uncommon':
      qualityMult = 1.25;
      break;
    case 'rare':
      qualityMult = 1.5;
      break;
    case 'epic':
      qualityMult = 1.8;
      break;
    case 'legendary':
      qualityMult = 2.25;
      break;
    default:
      qualityMult = 1.0;
  }
  return 90.0 * lengthMult * qualityMult;
}

/**
 * Maps a tethered Sausage-Dog Miner's quarry excavation depth (`0..1`, up to `-3.8 m`)
 * directly to all 5 quality tiers (`Normal` through `Legendary`), bypassing late-game
 * quality tech locks when `deepDigQualityEnabled` is true!
 */
export function rollDeepDigOreQuality(
  excavationDepth01: number,
  dogQuality: CapytorioQualityId,
  moduleQualityBonus: number,
  deepDigQualityEnabled: boolean,
  rngRoll01: number
): CapytorioQualityId {
  if (!deepDigQualityEnabled) return 'normal';
  const d = Math.max(0, Math.min(1, excavationDepth01));
  const qBonus =
    dogQuality === 'legendary'
      ? 0.24
      : dogQuality === 'epic'
        ? 0.16
        : dogQuality === 'rare'
          ? 0.1
          : dogQuality === 'uncommon'
            ? 0.05
            : 0;
  const effDepth = Math.min(1, d + qBonus + Math.max(0, moduleQualityBonus) * 0.5);
  const r = Math.max(0, Math.min(0.999999, rngRoll01));

  // Smooth depth strata:
  // 0.75..1.00: deep bedrock unlocks Legendary & rich Epic
  // 0.45..0.75: rich Rare & Epic veins
  // 0.20..0.45: rising Uncommon & Rare seams
  // 0.00..0.20: Normal + early Uncommon flecks
  const pLegendary = effDepth > 0.68 ? Math.min(0.32, (effDepth - 0.68) * 1.0) : 0;
  const pEpic = effDepth > 0.42 ? Math.min(0.34, (effDepth - 0.42) * 0.72) : 0;
  const pRare = effDepth > 0.2 ? Math.min(0.36, (effDepth - 0.2) * 0.65) : 0;
  const pUncommon = Math.min(0.45, 0.08 + effDepth * 0.55);

  if (r < pLegendary) return 'legendary';
  if (r < pLegendary + pEpic) return 'epic';
  if (r < pLegendary + pEpic + pRare) return 'rare';
  if (r < pLegendary + pEpic + pRare + pUncommon) return 'uncommon';
  return 'normal';
}

export function promoteDogQualityTier(current: CapytorioQualityId): CapytorioQualityId {
  switch (current) {
    case 'normal':
      return 'uncommon';
    case 'uncommon':
      return 'rare';
    case 'rare':
      return 'epic';
    case 'epic':
    case 'legendary':
      return 'legendary';
  }
}

export interface BioDogWorkMachineLike {
  id: number;
  variantItemId?: string;
  gx: number;
  gz: number;
  dir: 0 | 1 | 2 | 3;
  quality?: CapytorioQualityId;
  active?: boolean;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
}

export interface BioLiveDogCandidate {
  id: number;
  kennelId: number;
  tier: CapytorioSausageDogEvolutionTier;
  bodySegments: number;
  lx: number;
  ly: number;
  lz: number;
  yaw: number;
  isTamed: boolean;
  stamina01: number;
  dogQuality: CapytorioQualityId;
  honeyGlazeSec: number;
  state: string;
}

export interface DogMinerStepContext {
  dt: number;
  timeSec: number;
  surfaceId: string;
  dogWorkShiftsEnabled: boolean;
  dogLeashMiningEnabled: boolean;
  rippleOrePhysicsEnabled: boolean;
  deepDigQualityEnabled: boolean;
  hasNativeKennels: boolean;
  heroLx: number;
  heroLy: number;
  heroLz: number;
  machines: Iterable<BioDogWorkMachineLike>;
  getMachineById?: (id: number) => BioDogWorkMachineLike | undefined;
  getMachineCenterWorld: (m: BioDogWorkMachineLike, out: { x: number; y: number; z: number }) => void;
  getTerrainHeightAt: (lx: number, lz: number) => number;
  /** Emits a finished ripple ore chunk from the dog's butt onto the output belt/buffer. */
  onRippleOreDelivered?: (
    machineId: number,
    itemId: CapytorioItemId,
    quality: CapytorioQualityId
  ) => void;
  /** Spawns a ballistic bouncing ground ore item when a chunk slips off the dog's back. */
  onRippleOreSlipDrop?: (
    lx: number,
    ly: number,
    lz: number,
    vx: number,
    vy: number,
    vz: number,
    itemId: CapytorioItemId,
    quality: CapytorioQualityId
  ) => void;
  /** Called when a tired dog's stamina reaches 0 and it leaves the machine to trot back to its Kennel. */
  onDogTiredExit?: (assignment: CapytorioDogWorkerAssignment, exitLx: number, exitLz: number) => void;
  /** Called when an assigned workshop/miner dog auto-snacks on a buffered orange or honey treat. */
  onDogEatTreat?: (
    machineId: number,
    treatItem: CapytorioItemId,
    lx: number,
    lz: number
  ) => void;
}

export class CapytorioDogMinerSystem {
  private readonly assignments = new Map<number, CapytorioDogWorkerAssignment>();
  public heroLeashedDog: CapytorioHeroLeashedDog | null = null;
  public starterKennelSpawned = false;

  // Zero-allocation SoA pool for ore chunks physically riding dorsal ripples along tethered dogs
  public readonly chunkActive = new Uint8Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkMachineId = new Int32Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkS = new Float32Array(MAX_RIPPLE_ORE_CHUNKS); // 0 = neck, 1 = butt output
  public readonly chunkLatOffset = new Float32Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkLatVel = new Float32Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkItemIdx = new Uint8Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkQualityIdx = new Uint8Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkWorldX = new Float32Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkWorldY = new Float32Array(MAX_RIPPLE_ORE_CHUNKS);
  public readonly chunkWorldZ = new Float32Array(MAX_RIPPLE_ORE_CHUNKS);
  public activeRippleChunkCount = 0;

  // Dropped quarry chunks remembered per miner so the dog visibly steers back to scoop & re-eat them!
  private readonly droppedActive = new Uint8Array(MAX_DROPPED_QUARRY_CHUNKS);
  private readonly droppedMachineId = new Int32Array(MAX_DROPPED_QUARRY_CHUNKS);
  private readonly droppedLx = new Float32Array(MAX_DROPPED_QUARRY_CHUNKS);
  private readonly droppedLz = new Float32Array(MAX_DROPPED_QUARRY_CHUNKS);
  private readonly droppedItemIdx = new Uint8Array(MAX_DROPPED_QUARRY_CHUNKS);
  private readonly droppedQualityIdx = new Uint8Array(MAX_DROPPED_QUARRY_CHUNKS);

  // Active Bee Dog-Herding golden silk tethers (fixed capacity, zero allocations)
  public readonly beeHerdingTethers: CapytorioBeeHerdingTether[] = [];

  private readonly centerScratch = { x: 0, y: 0, z: 0 };
  private readonly activeMachineIdsScratch: number[] = [];
  private rngState = 0x51a7f3c9;

  constructor() {
    for (let i = 0; i < MAX_BEE_HERDING_TETHERS; i++) {
      this.beeHerdingTethers.push({
        active: false,
        dogId: -1,
        targetMachineId: -1,
        beeCount: 1,
        beeLx: 0,
        beeLy: 2.5,
        beeLz: 0,
        dogLx: 0,
        dogLy: 0.4,
        dogLz: 0,
        quality: 'normal',
      });
    }
  }

  public reset(): void {
    this.assignments.clear();
    this.heroLeashedDog = null;
    this.starterKennelSpawned = false;
    this.rngState = 0x51a7f3c9;
    this.chunkActive.fill(0);
    this.droppedActive.fill(0);
    this.activeRippleChunkCount = 0;
    this.activeMachineIdsScratch.length = 0;
    for (let i = 0; i < this.beeHerdingTethers.length; i++) {
      this.beeHerdingTethers[i].active = false;
    }
  }

  private nextRand01(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x === 0 ? 0x51a7f3c9 : x;
    return ((this.rngState >>> 0) % 1000000) / 1000000;
  }

  public getAssignment(machineId: number): CapytorioDogWorkerAssignment | undefined {
    return this.assignments.get(machineId);
  }

  public getAllAssignments(): IterableIterator<CapytorioDogWorkerAssignment> {
    return this.assignments.values();
  }

  /**
   * Returns true if a machine currently has permission to run under Dog Workforce rules.
   * Non-dog machines, surfaces without native kennels (Space Platforms / barren planets in PR 1),
   * or games with `dogWorkShiftsEnabled === false` always return true.
   */
  public canMachineOperate(
    variantItemId: string | undefined,
    quality: CapytorioQualityId | undefined,
    machineId: number,
    dogWorkShiftsEnabled: boolean,
    hasNativeKennels: boolean,
    bypassForTests: boolean
  ): boolean {
    if (bypassForTests || !dogWorkShiftsEnabled || !hasNativeKennels) return true;
    if (!isCapytorioDogPoweredVariant(variantItemId, quality)) return true;
    const assigned = this.assignments.get(machineId);
    return assigned !== undefined && assigned.stamina01 > 0.001;
  }

  /**
   * Returns effective crafting/smelting/mining speed multiplier for a dog-staffed machine
   * (Honey Glaze Turbo Shift `+40%` + Quality Dog bonus).
   */
  public getDogWorkerSpeedMultiplier(machineId: number): number {
    const a = this.assignments.get(machineId);
    if (!a) return 1.0;
    let mult = 1.0;
    if (a.honeyGlazeSec > 0) mult *= 1.4;
    if (a.dogQuality === 'uncommon') mult *= 1.1;
    else if (a.dogQuality === 'rare') mult *= 1.22;
    else if (a.dogQuality === 'epic') mult *= 1.35;
    else if (a.dogQuality === 'legendary') mult *= 1.55;
    return mult;
  }

  /**
   * Clips the Capybara's physical rope leash onto a live wild or rested Meadow Sausage Dog.
   */
  public leashDogToHero(dog: BioLiveDogCandidate): boolean {
    if (this.heroLeashedDog) return false;
    this.heroLeashedDog = {
      dogId: dog.id,
      tier: dog.tier,
      dogQuality: normalizeCapytorioQuality(dog.dogQuality),
      bodySegments: Math.max(1, Math.floor(dog.bodySegments)),
      stamina01: Math.max(0.25, Math.min(1, dog.stamina01)),
      honeyGlazeSec: Math.max(0, dog.honeyGlazeSec),
      homeKennelId: dog.kennelId,
      bandanaColorHex: pickBandanaColorHex(dog.id),
      lx: dog.lx,
      ly: dog.ly,
      lz: dog.lz,
      yaw: dog.yaw,
    };
    return true;
  }

  public releaseHeroLeash(): CapytorioHeroLeashedDog | null {
    const prev = this.heroLeashedDog;
    this.heroLeashedDog = null;
    return prev;
  }

  /**
   * Assigns a live Sausage Dog (via player leash, physical push, Shift Kennel, or Herding Bee)
   * directly into a vacant dog-powered machine (Miner, Assembler, or Furnace).
   */
  public assignDogToMachine(
    machine: BioDogWorkMachineLike,
    dog: {
      dogId: number;
      tier: CapytorioSausageDogEvolutionTier;
      dogQuality?: CapytorioQualityId;
      bodySegments: number;
      stamina01: number;
      honeyGlazeSec?: number;
      homeKennelId: number;
      bandanaColorHex?: number;
    }
  ): CapytorioDogWorkerAssignment | null {
    if (this.assignments.has(machine.id)) return null;
    const isMiner = isCapytorioSausageDogMinerVariant(machine.variantItemId, machine.quality);
    const dogQuality = normalizeCapytorioQuality(dog.dogQuality);
    const segs = Math.max(1, Math.floor(dog.bodySegments));
    const maxShiftSec = computeDogShiftDurationSec(segs, dogQuality);
    const cx = (machine.gx + 1.5) * CAPYTORIO_TILE_SIZE;
    const cz = (machine.gz + 1.5) * CAPYTORIO_TILE_SIZE;
    const assignment: CapytorioDogWorkerAssignment = {
      machineId: machine.id,
      dogId: dog.dogId,
      dogTier: dog.tier,
      dogQuality,
      bodySegments: segs,
      stamina01: Math.max(0.15, Math.min(1.0, dog.stamina01)),
      maxShiftSec,
      honeyGlazeSec: Math.max(0, dog.honeyGlazeSec ?? 0),
      bellyRubSparkleSec: 0,
      homeKennelId: dog.homeKennelId,
      isMiner,
      excavationDepth01: 0,
      minerTargetGx: machine.gx,
      minerTargetGz: machine.gz,
      minerHeadLx: cx + 2.4,
      minerHeadLy: 0.4,
      minerHeadLz: cz,
      minerWavePhase: 0,
      droppedOreCount: 0,
      reEatTargetIdx: -1,
      bandanaColorHex: dog.bandanaColorHex ?? pickBandanaColorHex(dog.dogId),
    };
    this.assignments.set(machine.id, assignment);
    return assignment;
  }

  public assignHeroLeashedDogToMachine(
    machine: BioDogWorkMachineLike
  ): CapytorioDogWorkerAssignment | null {
    if (!this.heroLeashedDog) return null;
    const assigned = this.assignDogToMachine(machine, this.heroLeashedDog);
    if (assigned) {
      this.heroLeashedDog = null;
    }
    return assigned;
  }

  /**
   * Gives affectionate belly-rubs (`[Space]`) to a dog worker inside a machine for an instant
   * morale & stamina burst (`+0.25` stamina01) plus happy wag sparkles.
   */
  public applyBellyRubToMachine(machineId: number): boolean {
    const a = this.assignments.get(machineId);
    if (!a) return false;
    a.stamina01 = Math.min(1.0, a.stamina01 + 0.25);
    a.bellyRubSparkleSec = 2.4;
    return true;
  }

  /**
   * Feeds a treat (`orange`, `honey`, or `royal_jelly_biscuit`) directly to an assigned dog worker.
   */
  public feedTreatToMachineDog(machineId: number, treatItem: CapytorioItemId): boolean {
    const a = this.assignments.get(machineId);
    if (!a) return false;
    if (treatItem === 'orange' || treatItem === ('yuzu_melon' as CapytorioItemId)) {
      a.stamina01 = Math.min(1.0, a.stamina01 + 0.35);
      a.bodySegments += 1; // Unlimited dog growth!
      a.maxShiftSec = computeDogShiftDurationSec(a.bodySegments, a.dogQuality);
      a.bellyRubSparkleSec = 1.6;
      return true;
    }
    if (treatItem === 'honey') {
      a.honeyGlazeSec = Math.max(a.honeyGlazeSec, 180.0);
      a.stamina01 = Math.min(1.0, a.stamina01 + 0.15);
      a.bellyRubSparkleSec = 2.0;
      return true;
    }
    if (treatItem === 'royal_jelly_biscuit') {
      a.dogQuality = promoteDogQualityTier(a.dogQuality);
      a.maxShiftSec = computeDogShiftDurationSec(a.bodySegments, a.dogQuality);
      a.stamina01 = 1.0;
      a.bellyRubSparkleSec = 3.0;
      return true;
    }
    return false;
  }

  /**
   * Spawns a physical ore chunk riding the dorsal wave on a tethered Sausage-Dog Miner's back.
   */
  public spawnRippleOreChunk(
    machineId: number,
    itemId: CapytorioItemId,
    quality: CapytorioQualityId,
    startLatVel: number = 0
  ): boolean {
    let slot = -1;
    for (let i = 0; i < MAX_RIPPLE_ORE_CHUNKS; i++) {
      if (this.chunkActive[i] === 0) {
        slot = i;
        break;
      }
    }
    if (slot < 0) return false;
    const itemIdx = Math.max(0, RIPPLE_ORE_ITEM_LIST.indexOf(itemId));
    const qualityIdx = Math.max(0, QUALITY_INDEX_TO_ID.indexOf(quality));
    this.chunkActive[slot] = 1;
    this.chunkMachineId[slot] = machineId;
    this.chunkS[slot] = 0.02;
    this.chunkLatOffset[slot] = (this.nextRand01() - 0.5) * 0.08;
    this.chunkLatVel[slot] = startLatVel;
    this.chunkItemIdx[slot] = itemIdx;
    this.chunkQualityIdx[slot] = qualityIdx;
    this.activeRippleChunkCount++;
    return true;
  }

  /**
   * Computes how many bees team up to airlift/herd a dog based on its length (1 bee normal,
   * 2 bees for 25+ segments, 3 bees for 50+ segment mega-dogs!).
   */
  public static computeHerdingTeamSize(bodySegments: number): number {
    if (bodySegments >= 50) return 3;
    if (bodySegments >= 25) return 2;
    return 1;
  }

  public setBeeHerdingTether(
    slotIdx: number,
    dogId: number,
    targetMachineId: number,
    beeCount: number,
    beeLx: number,
    beeLy: number,
    beeLz: number,
    dogLx: number,
    dogLy: number,
    dogLz: number,
    quality: CapytorioQualityId
  ): void {
    if (slotIdx < 0 || slotIdx >= this.beeHerdingTethers.length) return;
    const t = this.beeHerdingTethers[slotIdx];
    t.active = true;
    t.dogId = dogId;
    t.targetMachineId = targetMachineId;
    t.beeCount = Math.max(1, Math.min(3, beeCount));
    t.beeLx = beeLx;
    t.beeLy = beeLy;
    t.beeLz = beeLz;
    t.dogLx = dogLx;
    t.dogLy = dogLy;
    t.dogLz = dogLz;
    t.quality = quality;
  }

  public clearBeeHerdingTethers(): void {
    for (let i = 0; i < this.beeHerdingTethers.length; i++) {
      this.beeHerdingTethers[i].active = false;
    }
  }

  /**
   * Evaluates the closest contextual desktop/mobile bio action around the Capybara.
   */
  public evaluateActionPrompt(params: {
    heroLx: number;
    heroLz: number;
    machines: Iterable<BioDogWorkMachineLike>;
    liveDogs: readonly BioLiveDogCandidate[];
    hasHoneyInInventory: boolean;
    hasBiscuitInInventory: boolean;
    dogWorkShiftsEnabled: boolean;
    dogLeashMiningEnabled: boolean;
  }): CapytorioBioActionPrompt | null {
    const { heroLx, heroLz } = params;

    // 1. If Capybara is holding a leashed dog, prioritize assigning/tethering to nearest vacant dog machine!
    if (this.heroLeashedDog) {
      let bestM: BioDogWorkMachineLike | null = null;
      let bestDist = 4.4;
      for (const m of params.machines) {
        if (!isCapytorioDogPoweredVariant(m.variantItemId, m.quality)) continue;
        if (this.assignments.has(m.id)) continue;
        const mx = (m.gx + 1.5) * CAPYTORIO_TILE_SIZE;
        const mz = (m.gz + 1.5) * CAPYTORIO_TILE_SIZE;
        const d = Math.hypot(mx - heroLx, mz - heroLz);
        if (d < bestDist) {
          bestDist = d;
          bestM = m;
        }
      }
      if (bestM) {
        const isMiner = isCapytorioSausageDogMinerVariant(bestM.variantItemId, bestM.quality);
        return {
          kind: isMiner ? 'tether_miner' : 'assign_dog',
          label: isMiner ? 'Tether Dog to Miner' : 'Push Dog into Machine',
          keyHint: 'E',
          machineId: bestM.id,
          worldLx: (bestM.gx + 1.5) * CAPYTORIO_TILE_SIZE,
          worldLz: (bestM.gz + 1.5) * CAPYTORIO_TILE_SIZE,
        };
      }
      return {
        kind: 'release_leash',
        label: 'Release Dog Leash',
        keyHint: 'E',
        dogId: this.heroLeashedDog.dogId,
        worldLx: this.heroLeashedDog.lx,
        worldLz: this.heroLeashedDog.lz,
      };
    }

    // 2. Check nearby live Meadow Sausage Dogs to leash
    if (params.dogLeashMiningEnabled || params.dogWorkShiftsEnabled) {
      let bestDog: BioLiveDogCandidate | null = null;
      let bestDist = 3.8;
      for (let i = 0; i < params.liveDogs.length; i++) {
        const d = params.liveDogs[i];
        if (d.state === 'entering_kennel' || d.state === 'underground') continue;
        const dist = Math.hypot(d.lx - heroLx, d.lz - heroLz);
        if (dist < bestDist) {
          bestDist = dist;
          bestDog = d;
        }
      }
      if (bestDog) {
        return {
          kind: 'leash_dog',
          label: bestDog.isTamed ? 'Leash Rested Dog' : 'Tame & Leash Wild Dog',
          keyHint: 'E',
          dogId: bestDog.id,
          worldLx: bestDog.lx,
          worldLz: bestDog.lz,
        };
      }
    }

    // 3. Check nearby staffed dog-powered machine for Treat Feeding or Belly-Rub!
    let bestStaffed: BioDogWorkMachineLike | null = null;
    let bestStaffedDist = 3.8;
    for (const m of params.machines) {
      if (!this.assignments.has(m.id)) continue;
      const mx = (m.gx + 1.5) * CAPYTORIO_TILE_SIZE;
      const mz = (m.gz + 1.5) * CAPYTORIO_TILE_SIZE;
      const d = Math.hypot(mx - heroLx, mz - heroLz);
      if (d < bestStaffedDist) {
        bestStaffedDist = d;
        bestStaffed = m;
      }
    }
    if (bestStaffed) {
      if (params.hasBiscuitInInventory) {
        return {
          kind: 'feed_treat',
          label: 'Feed Royal Jelly Biscuit',
          keyHint: 'F',
          machineId: bestStaffed.id,
          treatItem: 'royal_jelly_biscuit',
          worldLx: (bestStaffed.gx + 1.5) * CAPYTORIO_TILE_SIZE,
          worldLz: (bestStaffed.gz + 1.5) * CAPYTORIO_TILE_SIZE,
        };
      }
      if (params.hasHoneyInInventory) {
        return {
          kind: 'feed_treat',
          label: 'Feed Honey Glaze (+40%)',
          keyHint: 'F',
          machineId: bestStaffed.id,
          treatItem: 'honey',
          worldLx: (bestStaffed.gx + 1.5) * CAPYTORIO_TILE_SIZE,
          worldLz: (bestStaffed.gz + 1.5) * CAPYTORIO_TILE_SIZE,
        };
      }
      return {
        kind: 'belly_rub',
        label: 'Belly Rub Worker Dog',
        keyHint: 'Space',
        machineId: bestStaffed.id,
        worldLx: (bestStaffed.gx + 1.5) * CAPYTORIO_TILE_SIZE,
        worldLz: (bestStaffed.gz + 1.5) * CAPYTORIO_TILE_SIZE,
      };
    }
    return null;
  }

  public step(ctx: DogMinerStepContext): void {
    if (!Number.isFinite(ctx.dt) || ctx.dt <= 0) return;
    const dt = Math.min(0.25, ctx.dt);

    // 1. Update physical leash-walked dog trailing happily behind the Capybara
    if (this.heroLeashedDog) {
      const ld = this.heroLeashedDog;
      const targetDist = 1.85;
      const dx = ctx.heroLx - ld.lx;
      const dz = ctx.heroLz - ld.lz;
      const dist = Math.hypot(dx, dz);
      if (dist > targetDist) {
        const pull = Math.min(dist - targetDist, 7.2 * dt);
        const inv = pull / Math.max(1e-5, dist);
        ld.lx += dx * inv;
        ld.lz += dz * inv;
        ld.yaw = Math.atan2(dx, dz);
      }
      ld.ly = ctx.getTerrainHeightAt(ld.lx, ld.lz) + 0.35;
    }

    // 2. Step every staffed dog worker (stamina drain, treat auto-snacking, miner head sweep)
    if (this.assignments.size === 0) {
      this.activeRippleChunkCount = 0;
      return;
    }

    const preferredFruit = getBioCrewProfileForSurface(ctx.surfaceId).preferredFruitItem;
    const stepStaffedMachine = (m: BioDogWorkMachineLike, a: CapytorioDogWorkerAssignment): void => {
      if (a.bellyRubSparkleSec > 0) a.bellyRubSparkleSec = Math.max(0, a.bellyRubSparkleSec - dt);
      if (a.honeyGlazeSec > 0) a.honeyGlazeSec = Math.max(0, a.honeyGlazeSec - dt);

      // Auto-snack on surface preferred fruit (e.g. yuzu_melon on Swamp World), Oranges, or Honey fed into the machine buffer!
      if (a.stamina01 < 0.65) {
        let snackItem: CapytorioItemId | null = null;
        if ((m.inputBuffer[preferredFruit] ?? 0) >= 1) {
          snackItem = preferredFruit;
        } else if (preferredFruit !== 'orange' && (m.inputBuffer.orange ?? 0) >= 1) {
          snackItem = 'orange';
        }
        if (snackItem !== null) {
          const nextCount = (m.inputBuffer[snackItem] ?? 1) - 1;
          if (nextCount <= 0) delete m.inputBuffer[snackItem];
          else m.inputBuffer[snackItem] = nextCount;
          if (this.feedTreatToMachineDog(m.id, snackItem) && ctx.onDogEatTreat) {
            ctx.getMachineCenterWorld(m, this.centerScratch);
            ctx.onDogEatTreat(m.id, snackItem, this.centerScratch.x, this.centerScratch.z);
          }
        }
      }
      if (a.honeyGlazeSec <= 1 && (m.inputBuffer.honey ?? 0) >= 1) {
        m.inputBuffer.honey = (m.inputBuffer.honey ?? 1) - 1;
        if ((m.inputBuffer.honey ?? 0) <= 0) delete m.inputBuffer.honey;
        if (this.feedTreatToMachineDog(m.id, 'honey') && ctx.onDogEatTreat) {
          ctx.getMachineCenterWorld(m, this.centerScratch);
          ctx.onDogEatTreat(m.id, 'honey', this.centerScratch.x, this.centerScratch.z);
        }
      }

      // Stamina drains while actively working (scaled by length-based maxShiftSec)
      if (ctx.dogWorkShiftsEnabled && ctx.hasNativeKennels) {
        const drainRate = (m.active !== false ? 1.0 : 0.2) / Math.max(30, a.maxShiftSec);
        a.stamina01 = Math.max(0, a.stamina01 - drainRate * dt);
        if (a.stamina01 <= 0) {
          ctx.getMachineCenterWorld(m, this.centerScratch);
          this.assignments.delete(m.id);
          this.clearChunksForMachine(m.id);
          ctx.onDogTiredExit?.(a, this.centerScratch.x, this.centerScratch.z);
          return;
        }
      }

      // Tethered Sausage-Dog Miner head steering & traveling dorsal wave phase
      if (a.isMiner) {
        ctx.getMachineCenterWorld(m, this.centerScratch);
        const buttX = this.centerScratch.x;
        const buttZ = this.centerScratch.z;
        const speedMult = this.getDogWorkerSpeedMultiplier(m.id);
        a.minerWavePhase += dt * 4.6 * speedMult;

        // Check if this miner has any bounced dropped ore chunks to turn back and re-eat!
        let targetX = buttX;
        let targetZ = buttZ;
        let reEatSlot = -1;
        for (let di = 0; di < MAX_DROPPED_QUARRY_CHUNKS; di++) {
          if (this.droppedActive[di] === 1 && this.droppedMachineId[di] === m.id) {
            reEatSlot = di;
            break;
          }
        }
        a.reEatTargetIdx = reEatSlot;

        if (reEatSlot >= 0) {
          targetX = this.droppedLx[reEatSlot];
          targetZ = this.droppedLz[reEatSlot];
          const dDrop = Math.hypot(targetX - a.minerHeadLx, targetZ - a.minerHeadLz);
          if (dDrop < 0.75) {
            // Scooped up dropped ore and put it back onto its rippling back!
            this.droppedActive[reEatSlot] = 0;
            a.droppedOreCount = Math.max(0, a.droppedOreCount - 1);
            const itemId = RIPPLE_ORE_ITEM_LIST[this.droppedItemIdx[reEatSlot]] ?? 'iron_ore';
            const quality = QUALITY_INDEX_TO_ID[this.droppedQualityIdx[reEatSlot]] ?? 'normal';
            this.spawnRippleOreChunk(m.id, itemId, quality, 0);
          }
        } else {
          // Sweep naturally across the ore patch (reach scales with unlimited dog length!)
          const dirYaw = m.dir * (Math.PI * 0.5);
          const reachM = Math.min(18.0, 3.2 + Math.min(20, a.bodySegments) * 0.35);
          const sweepYaw = dirYaw + Math.sin(ctx.timeSec * 0.65 + m.id) * 0.52;
          targetX = buttX + Math.sin(sweepYaw) * reachM;
          targetZ = buttZ + Math.cos(sweepYaw) * reachM;
        }

        const dx = targetX - a.minerHeadLx;
        const dz = targetZ - a.minerHeadLz;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          const stepM = Math.min(dist, 5.2 * speedMult * dt);
          const inv = stepM / Math.max(1e-5, dist);
          a.minerHeadLx += dx * inv;
          a.minerHeadLz += dz * inv;
        }
        a.minerHeadLy = ctx.getTerrainHeightAt(a.minerHeadLx, a.minerHeadLz) + 0.36;
      }
    };

    const getById = ctx.getMachineById;
    if (getById) {
      for (const [mId, a] of this.assignments) {
        const m = getById(mId);
        if (!m) {
          this.assignments.delete(mId);
          this.clearChunksForMachine(mId);
          continue;
        }
        stepStaffedMachine(m, a);
      }
    } else {
      this.activeMachineIdsScratch.length = 0;
      for (const m of ctx.machines) {
        this.activeMachineIdsScratch.push(m.id);
        const a = this.assignments.get(m.id);
        if (!a) continue;
        stepStaffedMachine(m, a);
      }
    }

    // 3. Step all active traveling-wave dorsal ripple ore chunks (zero allocations)
    let activeCount = 0;
    for (let i = 0; i < MAX_RIPPLE_ORE_CHUNKS; i++) {
      if (this.chunkActive[i] === 0) continue;
      const mId = this.chunkMachineId[i];
      const a = this.assignments.get(mId);
      if (!a) {
        this.chunkActive[i] = 0;
        continue;
      }
      // Find machine world center (butt anchor)
      let buttX = a.minerHeadLx - 3.0;
      let buttY = a.minerHeadLy;
      let buttZ = a.minerHeadLz;
      if (getById) {
        const m = getById(mId);
        if (m) {
          ctx.getMachineCenterWorld(m, this.centerScratch);
          buttX = this.centerScratch.x;
          buttY = this.centerScratch.y;
          buttZ = this.centerScratch.z;
        }
      } else {
        for (const m of ctx.machines) {
          if (m.id === mId) {
            ctx.getMachineCenterWorld(m, this.centerScratch);
            buttX = this.centerScratch.x;
            buttY = this.centerScratch.y;
            buttZ = this.centerScratch.z;
            break;
          }
        }
      }

      const speedMult = this.getDogWorkerSpeedMultiplier(mId);
      const s = this.chunkS[i] + dt * 0.52 * speedMult;
      this.chunkS[i] = s;

      // Compute curved spine point + dorsal traveling-wave ripple height
      const invS = 1 - Math.min(1, s);
      const bendAmp = Math.sin(a.minerWavePhase * 0.35 + mId) * 0.72;
      const perpX = -(buttZ - a.minerHeadLz);
      const perpZ = buttX - a.minerHeadLx;
      const spanLen = Math.max(0.5, Math.hypot(perpX, perpZ));
      const nPerpX = perpX / spanLen;
      const nPerpZ = perpZ / spanLen;
      const arch = 4 * s * invS * bendAmp;

      const waveY = 0.22 * Math.sin(s * 14.0 - a.minerWavePhase * 2.2);
      const cx = a.minerHeadLx * invS + buttX * s + nPerpX * (arch + this.chunkLatOffset[i]);
      const cz = a.minerHeadLz * invS + buttZ * s + nPerpZ * (arch + this.chunkLatOffset[i]);
      const baseY = ctx.getTerrainHeightAt(cx, cz);
      const cy = baseY + 0.78 + Math.max(0, waveY);

      this.chunkWorldX[i] = cx;
      this.chunkWorldY[i] = cy;
      this.chunkWorldZ[i] = cz;

      // Physical lateral slip check: sharp curvature or steep quarry slope shakes chunks off the back!
      const curvature = Math.abs(bendAmp) / Math.max(1.2, spanLen * 0.5);
      const slopeSteepness = Math.abs(buttY - a.minerHeadLy) / Math.max(1.0, spanLen);
      const gripBonus =
        a.dogQuality === 'normal' ? 1.0 : 1.35; // Quality dogs have +35% steadier dorsal grip
      const lateralAccel = (curvature * 1.4 + slopeSteepness * 0.9) * Math.sin(a.minerWavePhase * 1.8 + i);
      this.chunkLatVel[i] = this.chunkLatVel[i] * Math.max(0, 1 - 3.2 * dt) + lateralAccel * dt;
      this.chunkLatOffset[i] += this.chunkLatVel[i] * dt;

      const slipThreshold = 0.34 * gripBonus;
      if (
        ctx.rippleOrePhysicsEnabled &&
        s > 0.14 &&
        s < 0.88 &&
        Math.abs(this.chunkLatOffset[i]) > slipThreshold
      ) {
        // Chunk tumbled off the sausage dog's rippling back -> bounces onto ground for re-eating!
        const itemId = RIPPLE_ORE_ITEM_LIST[this.chunkItemIdx[i]] ?? 'iron_ore';
        const quality = QUALITY_INDEX_TO_ID[this.chunkQualityIdx[i]] ?? 'normal';
        const sign = this.chunkLatOffset[i] >= 0 ? 1 : -1;
        const dropLx = cx + nPerpX * sign * 0.65;
        const dropLz = cz + nPerpZ * sign * 0.65;
        this.recordDroppedQuarryChunk(mId, dropLx, dropLz, this.chunkItemIdx[i], this.chunkQualityIdx[i]);
        a.droppedOreCount++;
        ctx.onRippleOreSlipDrop?.(
          cx,
          cy,
          cz,
          nPerpX * sign * 2.1,
          2.6,
          nPerpZ * sign * 2.1,
          itemId,
          quality
        );
        this.chunkActive[i] = 0;
        continue;
      }

      if (s >= 1.0) {
        // Reached the dog's butt hitch post -> delivered cleanly onto the output conveyor belt!
        const itemId = RIPPLE_ORE_ITEM_LIST[this.chunkItemIdx[i]] ?? 'iron_ore';
        const quality = QUALITY_INDEX_TO_ID[this.chunkQualityIdx[i]] ?? 'normal';
        this.chunkActive[i] = 0;
        ctx.onRippleOreDelivered?.(mId, itemId, quality);
        continue;
      }
      activeCount++;
    }
    this.activeRippleChunkCount = activeCount;

    // 4. Prune demolished machines cleanly (already pruned in O(assignments) when getById is supplied)
    if (!getById && this.assignments.size > 0) {
      for (const id of this.assignments.keys()) {
        if (!this.activeMachineIdsScratch.includes(id)) {
          this.assignments.delete(id);
          this.clearChunksForMachine(id);
        }
      }
    }
  }

  private recordDroppedQuarryChunk(
    machineId: number,
    lx: number,
    lz: number,
    itemIdx: number,
    qualityIdx: number
  ): void {
    for (let i = 0; i < MAX_DROPPED_QUARRY_CHUNKS; i++) {
      if (this.droppedActive[i] === 0) {
        this.droppedActive[i] = 1;
        this.droppedMachineId[i] = machineId;
        this.droppedLx[i] = lx;
        this.droppedLz[i] = lz;
        this.droppedItemIdx[i] = itemIdx;
        this.droppedQualityIdx[i] = qualityIdx;
        return;
      }
    }
  }

  private clearChunksForMachine(machineId: number): void {
    for (let i = 0; i < MAX_RIPPLE_ORE_CHUNKS; i++) {
      if (this.chunkActive[i] === 1 && this.chunkMachineId[i] === machineId) {
        this.chunkActive[i] = 0;
      }
    }
    for (let i = 0; i < MAX_DROPPED_QUARRY_CHUNKS; i++) {
      if (this.droppedActive[i] === 1 && this.droppedMachineId[i] === machineId) {
        this.droppedActive[i] = 0;
      }
    }
  }

  public serialize(): Pick<
    CapytorioBioSerializedState,
    'dogWorkers' | 'heroLeashedDog' | 'starterKennelSpawned' | 'dogMinerRngState'
  > {
    const dogWorkers: NonNullable<CapytorioBioSerializedState['dogWorkers']> = [];
    for (const a of this.assignments.values()) {
      dogWorkers.push({
        machineId: a.machineId,
        dogId: a.dogId,
        dogTier: a.dogTier,
        dogQuality: a.dogQuality,
        bodySegments: a.bodySegments,
        stamina01: Math.round(a.stamina01 * 1000) / 1000,
        honeyGlazeSec: Math.round(a.honeyGlazeSec * 10) / 10,
        homeKennelId: a.homeKennelId,
        isMiner: a.isMiner,
        excavationDepth01: Math.round(a.excavationDepth01 * 1000) / 1000,
        bandanaColorHex: a.bandanaColorHex,
      });
    }
    const rngVal = this.rngState >>> 0;
    return {
      dogWorkers,
      heroLeashedDog: this.heroLeashedDog ? { ...this.heroLeashedDog } : null,
      starterKennelSpawned: this.starterKennelSpawned,
      ...(rngVal !== 0x51a7f3c9 ? { dogMinerRngState: rngVal } : {}),
    };
  }

  public hydrate(
    raw: Pick<
      CapytorioBioSerializedState,
      'dogWorkers' | 'heroLeashedDog' | 'starterKennelSpawned' | 'dogMinerRngState'
    >
  ): void {
    this.reset();
    if (!raw) return;
    this.starterKennelSpawned = Boolean(raw.starterKennelSpawned);
    if (
      typeof raw.dogMinerRngState === 'number' &&
      Number.isFinite(raw.dogMinerRngState) &&
      (raw.dogMinerRngState >>> 0) !== 0
    ) {
      this.rngState = raw.dogMinerRngState >>> 0;
    }
    if (raw.heroLeashedDog && typeof raw.heroLeashedDog.dogId === 'number') {
      this.heroLeashedDog = { ...raw.heroLeashedDog };
    }
    if (Array.isArray(raw.dogWorkers)) {
      for (let i = 0; i < raw.dogWorkers.length; i++) {
        const w = raw.dogWorkers[i];
        if (!w || typeof w.machineId !== 'number') continue;
        const dogQuality = normalizeCapytorioQuality(w.dogQuality);
        const segs = Math.max(1, Math.floor(w.bodySegments ?? 1));
        this.assignments.set(w.machineId, {
          machineId: w.machineId,
          dogId: w.dogId,
          dogTier: w.dogTier ?? 'small',
          dogQuality,
          bodySegments: segs,
          stamina01: Math.max(0.05, Math.min(1, w.stamina01 ?? 1)),
          maxShiftSec: computeDogShiftDurationSec(segs, dogQuality),
          honeyGlazeSec: Math.max(0, w.honeyGlazeSec ?? 0),
          bellyRubSparkleSec: 0,
          homeKennelId: w.homeKennelId ?? 1,
          isMiner: Boolean(w.isMiner),
          excavationDepth01: Math.max(0, Math.min(1, w.excavationDepth01 ?? 0)),
          minerTargetGx: 0,
          minerTargetGz: 0,
          minerHeadLx: 0,
          minerHeadLy: 0.4,
          minerHeadLz: 0,
          minerWavePhase: 0,
          droppedOreCount: 0,
          reEatTargetIdx: -1,
          bandanaColorHex: w.bandanaColorHex ?? pickBandanaColorHex(w.dogId),
        });
      }
    }
  }
}
