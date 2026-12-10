import type { CapytorioItemId } from '../core/CapytorioData';
import {
  getCapytorioToolFootprint,
  isElevatedRailTool,
} from '../core/CapytorioSimConstants';
import type {
  CircuitWireColor,
  FactorioWireConnectorId,
} from './CapytorioCircuitNetwork';
import type { CapytorioBlueprintEntry } from '../sim/CapytorioFactoryEngine';
import {
  getCapytorioQualityInfo,
  normalizeCapytorioQuality,
  type CapytorioQualityId,
} from './CapytorioQualitySystem';

export const CAPYTORIO_BEEPORT_LOGISTIC_RADIUS = 25; // 50x50 logistic zone
export const CAPYTORIO_BEEPORT_CONSTRUCTION_RADIUS = 55; // 110x110 construction zone
export const CAPYTORIO_BEEPORT_LINK_RANGE = 50; // Adjacent beeports connect within 50 tiles
export const CAPYTORIO_MAX_FLYING_BOTS = 512;

export type LogisticChestKind =
  | 'active_provider_chest'
  | 'passive_provider_chest'
  | 'storage_chest'
  | 'buffer_chest'
  | 'requester_chest';

export interface LogisticRequestSlot {
  item: CapytorioItemId;
  count: number;
  quality?: CapytorioQualityId;
}

export interface LogisticChestConfig {
  requests?: LogisticRequestSlot[];
  requestFromBuffers?: boolean;
  trashUnrequested?: boolean;
  storageFilter?: CapytorioItemId | null;
}

export interface BotNetworkMachineRef {
  id: number;
  variantItemId?: string;
  gx: number;
  gz: number;
  dir?: 0 | 1 | 2 | 3;
  powerSatisfaction01?: number;
  quality?: CapytorioQualityId;
  integrity?: number;
  depleted?: boolean;
  markedForDeconstruction?: boolean;
  markedUpgradeVariant?: CapytorioItemId | null;
  markedUpgradeQuality?: CapytorioQualityId | null;
  logisticConfig?: LogisticChestConfig;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
}

export interface BotConstructionGhost {
  gx: number;
  gz: number;
  toolId: CapytorioItemId;
  dir: 0 | 1 | 2 | 3;
  recipeId?: string;
  flipped?: boolean;
  quality?: CapytorioQualityId;
  configSnapshot?: Partial<CapytorioBlueprintEntry>;
}

export interface PendingGhostWire {
  fromGx: number;
  fromGz: number;
  toGx: number;
  toGz: number;
  color: CircuitWireColor;
  fromConnector?: FactorioWireConnectorId;
  toConnector?: FactorioWireConnectorId;
}

export interface DeconstructionPlannerFilter {
  depletedMinersOnly?: boolean;
  entityVariants?: CapytorioItemId[];
  treesAndRocksOnly?: boolean;
}

export interface UpgradePlannerMapping {
  fromVariant: CapytorioItemId;
  toVariant: CapytorioItemId;
  fromQuality?: CapytorioQualityId;
  toQuality?: CapytorioQualityId;
}

export function isLogisticChestVariant(v: string | undefined): v is LogisticChestKind {
  return (
    v === 'active_provider_chest' ||
    v === 'passive_provider_chest' ||
    v === 'storage_chest' ||
    v === 'buffer_chest' ||
    v === 'requester_chest'
  );
}

// ============================================================================
// PERSONAL EQUIPMENT GRID (Unified 16-Module Spec in CapytorioEquipmentGrid.ts)
// ============================================================================

export {
  ARMOR_GRID_DIMENSIONS,
  ARMOR_VARIANT_IDS,
  EQUIPMENT_GRID_MODULE_IDS,
  EQUIPMENT_GRID_SPECS,
  EQUIPMENT_GRID_SPECS as EQUIPMENT_ITEM_SPECS,
  VEHICLE_GRID_BASE_DIMENSIONS,
  canPlaceEquipmentInGrid,
  canPlaceEquipmentInRectGrid,
  createEmptyPersonalEquipmentEffects,
  findFirstFitInRectGrid,
  getEquipmentGridQualityBonus,
  getQualityEquipmentGridDimensions,
  isEquipmentItemId,
  stepPersonalEquipmentGrid,
  type ArmorVariantId,
  type EquipmentGridHostId,
  type EquipmentItemId,
  type EquipmentItemSpec,
  type PersonalEquipmentGridEffects,
  type PersonalEquipmentGridState,
  type PlacedEquipmentModule,
  type RectGridModuleLike,
} from './CapytorioEquipmentGrid';

// ============================================================================
// ZERO-ALLOCATION SOA FLYING ROBOT & BEEPORT NETWORK
// ============================================================================

export const BOT_TYPE_LOGISTIC = 1;
export const BOT_TYPE_CONSTRUCTION = 2;

export const BOT_STATE_IDLE = 0;
export const BOT_STATE_TO_PICKUP = 1;
export const BOT_STATE_TO_DROPOFF = 2;
export const BOT_STATE_RETURNING = 3;

export interface BotRollingStockUpgradeTarget {
  trainId: number;
  carId: number;
  gx: number;
  gz: number;
  toQuality: CapytorioQualityId;
}

export const BOT_TASK_SUBSTATE_STANDARD = 0;
export const BOT_TASK_SUBSTATE_FORAGE_NECTAR = 1;
export const BOT_TASK_SUBSTATE_HERD_DOG = 2;

export interface BotNetworkCallbacks {
  onBuildGhost?: (ghost: BotConstructionGhost) => boolean;
  onDeconstructMachine?: (machineId: number) => boolean;
  onUpgradeMachine?: (
    machineId: number,
    toVariant: CapytorioItemId,
    toQuality?: CapytorioQualityId
  ) => boolean;
  onUpgradeRollingStock?: (
    trainId: number,
    carId: number,
    toQuality: CapytorioQualityId
  ) => boolean;
  onRepairMachine?: (machineId: number) => boolean;
  onLogisticPickup?: (
    srcMachineId: number,
    item: CapytorioItemId,
    qty: number,
    fromOutputBuffer: boolean
  ) => number;
  onLogisticDropoff?: (
    dstMachineId: number,
    item: CapytorioItemId,
    qty: number,
    freshness01: number
  ) => void;
  /** Living Bio-World: Honey fuel + Meadow Harmony flight speed multiplier for a beeport. */
  getBeeportFlightSpeedMult?: (beeportId: number) => number;
  /** Living Bio-World: Picks highest Quality Queen Bee stocked in a beeport. */
  pickBeeportQuality?: (beeportId: number) => CapytorioQualityId;
  /** Living Bio-World: Deducts a small honey sip when launching a bee sortie. */
  onBeeSortieLaunched?: (beeportId: number) => void;
  /** Living Bio-World: Finds a blooming fruit tree for an idle Forager Bee. */
  findForageFlowerTarget?: (
    beeportId: number,
    beeportGx: number,
    beeportGz: number,
    out: { gx: number; gz: number }
  ) => boolean;
  /** Living Bio-World: Called when a Forager Bee sips nectar & pollinates a blooming tree. */
  onForageFlowerArrived?: (beeportId: number, gx: number, gz: number) => number;
  /** Living Bio-World: Deposits foraged nectar back into the home Beehive. */
  onForageNectarDelivered?: (beeportId: number, nectarUnits: number) => void;
  /** Living Bio-World: Finds a wild/rested dog + vacant dog-powered machine for a Herding Bee. */
  findDogHerdingTarget?: (
    beeportId: number,
    beeportGx: number,
    beeportGz: number,
    out: {
      dogId: number;
      dogGx: number;
      dogGz: number;
      machineId: number;
      machineGx: number;
      machineGz: number;
      teamSize: number;
    }
  ) => boolean;
  /** Living Bio-World: Syncs a herding bee's live golden silk leash position each tick. */
  onBeeHerdingUpdate?: (
    slot: number,
    dogId: number,
    beeGx: number,
    beeGz: number,
    targetMachineId: number,
    quality: CapytorioQualityId,
    teamSize: number
  ) => void;
  /** Living Bio-World: Called when a Herding Bee delivers a dog straight into a vacant machine. */
  onBeeHerdingDelivered?: (dogId: number, targetMachineId: number) => void;
  /** Living Bio-World: Called when a Herding Bee aborts mid-flight so the dog returns to active roaming. */
  onBeeHerdingAborted?: (dogId: number) => void;
}

const BOT_QUALITY_SPEED_MULTS: readonly number[] = [1.0, 1.2, 1.4, 1.65, 2.0];
const BOT_QUALITY_ID_BY_IDX: readonly CapytorioQualityId[] = [
  'normal',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];
const BOT_QUEEN_CARRY_MULTS: readonly number[] = [1, 2, 3, 4, 6];

export interface BotNetworkSnapshot {
  beeportCount: number;
  activeLogisticBots: number;
  activeConstructionBots: number;
  availableLogisticBots: number;
  availableConstructionBots: number;
  pendingGhosts: number;
}

export interface BeeportNetworkStats {
  availableLogistic: number;
  totalLogistic: number;
  availableConstruction: number;
  totalConstruction: number;
}

function ghostsOverlapOnSameLayer(a: BotConstructionGhost, b: BotConstructionGhost): boolean {
  if (isElevatedRailTool(a.toolId) !== isElevatedRailTool(b.toolId)) {
    return false;
  }
  const fpA = getCapytorioToolFootprint(a.toolId, a.dir);
  const fpB = getCapytorioToolFootprint(b.toolId, b.dir);
  return (
    a.gx < b.gx + fpB.width &&
    a.gx + fpA.width > b.gx &&
    a.gz < b.gz + fpB.height &&
    a.gz + fpA.height > b.gz
  );
}

/**
 * Zero-allocation Structure-of-Arrays (SoA) Logistic & Construction Robot engine:
 * - Connects Beeports within 50 tiles into unified logistic networks (50x50 logistic / 110x110 construction)
 * - Dispatches Logistic bots with authentic Factorio chest priority:
 *     Active provider > Storage / Buffer > Passive provider -> Requester > Buffer > Storage
 * - Dispatches Construction bots to build ghosts, deconstruct marked entities (including 2.1.26 depleted drills),
 *   execute Upgrade Planner swaps (machines & stopped rolling stock), and repair damaged machines.
 */
export class CapytorioBotNetwork {
  // SoA buffers for up to 512 simultaneous flying bots (zero per-frame allocations)
  public readonly maxBots = CAPYTORIO_MAX_FLYING_BOTS;
  public readonly botType = new Uint8Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly botState = new Uint8Array(CAPYTORIO_MAX_FLYING_BOTS);
  /** Quality tier index: 0=normal, 1=uncommon Queen, 2=rare Queen, 3=epic Queen, 4=legendary Queen. */
  public readonly botQuality = new Uint8Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly botTaskSubstate = new Uint8Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly botHerdedDogId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS).fill(-1);
  public readonly botHerdingTeamSize = new Uint8Array(CAPYTORIO_MAX_FLYING_BOTS).fill(1);
  public readonly posX = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly posZ = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetX = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetZ = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly energyMj = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly homeBeeportId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly sourceMachineId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetMachineId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetTrainId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetCarId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly carryCount = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly carryFreshness01 = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS).fill(1.0);
  public readonly carryItem: Array<CapytorioItemId | null> = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);
  public readonly taskKind: Array<
    | 'logistic'
    | 'build'
    | 'deconstruct'
    | 'upgrade'
    | 'upgrade_rolling_stock'
    | 'repair'
    | 'forage_nectar'
    | 'herd_dog'
    | null
  > = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);
  public readonly taskGhost: Array<BotConstructionGhost | null> = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);
  public readonly taskUpgradeVariant: Array<CapytorioItemId | null> = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);
  public readonly taskUpgradeQuality: Array<CapytorioQualityId | null> = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);

  public readonly pendingGhosts: BotConstructionGhost[] = [];
  public readonly pendingGhostWires: PendingGhostWire[] = [];
  public activeBotCount = 0;
  private dispatchAccum = 0;

  private readonly beeportsScratch: BotNetworkMachineRef[] = [];
  private readonly chestsScratch: BotNetworkMachineRef[] = [];
  private readonly machineByIdScratch = new Map<number, BotNetworkMachineRef>();
  private readonly forageTargetScratch = { gx: 0, gz: 0 };
  private readonly herdTargetScratch = {
    dogId: -1,
    dogGx: 0,
    dogGz: 0,
    machineId: -1,
    machineGx: 0,
    machineGz: 0,
    teamSize: 1,
  };

  // Cached 50-tile Chebyshev Union-Find logistic network partition (invalidated on topologyRevision)
  private partitionTopoRev = -1;
  private readonly beeportNetworkById = new Map<number, number>();
  private readonly beeportMembersByNet = new Map<number, BotNetworkMachineRef[]>();
  private readonly providerChestsByNet = new Map<number, BotNetworkMachineRef[]>();
  private readonly logisticContentsScratch = new Map<string, number>();

  public addConstructionGhost(ghost: BotConstructionGhost): boolean {
    for (let i = 0; i < this.pendingGhosts.length; i++) {
      if (ghostsOverlapOnSameLayer(this.pendingGhosts[i], ghost)) {
        return false;
      }
    }
    for (let i = 0; i < this.maxBots; i++) {
      if (this.botState[i] !== BOT_STATE_IDLE && this.taskKind[i] === 'build') {
        const activeGhost = this.taskGhost[i];
        if (activeGhost && ghostsOverlapOnSameLayer(activeGhost, ghost)) {
          return false;
        }
      }
    }
    this.pendingGhosts.push(ghost);
    return true;
  }

  public addPendingGhostWire(wire: PendingGhostWire): boolean {
    for (let i = 0; i < this.pendingGhostWires.length; i++) {
      const w = this.pendingGhostWires[i];
      const sameFwd =
        w.color === wire.color &&
        w.fromGx === wire.fromGx &&
        w.fromGz === wire.fromGz &&
        w.toGx === wire.toGx &&
        w.toGz === wire.toGz &&
        w.fromConnector === wire.fromConnector &&
        w.toConnector === wire.toConnector;
      const sameRev =
        w.color === wire.color &&
        w.fromGx === wire.toGx &&
        w.fromGz === wire.toGz &&
        w.toGx === wire.fromGx &&
        w.toGz === wire.fromGz &&
        w.fromConnector === wire.toConnector &&
        w.toConnector === wire.fromConnector;
      if (sameFwd || sameRev) return false;
    }
    this.pendingGhostWires.push(wire);
    return true;
  }

  public clearGhosts(): void {
    this.pendingGhosts.length = 0;
    this.pendingGhostWires.length = 0;
  }

  private clearBotSlot(idx: number): void {
    this.botState[idx] = BOT_STATE_IDLE;
    this.botType[idx] = 0;
    this.posX[idx] = 0;
    this.posZ[idx] = 0;
    this.targetX[idx] = 0;
    this.targetZ[idx] = 0;
    this.energyMj[idx] = 0;
    this.homeBeeportId[idx] = 0;
    this.sourceMachineId[idx] = 0;
    this.targetMachineId[idx] = 0;
    this.targetTrainId[idx] = 0;
    this.targetCarId[idx] = 0;
    this.carryCount[idx] = 0;
    this.carryFreshness01[idx] = 1.0;
    this.carryItem[idx] = null;
    this.taskKind[idx] = null;
    this.taskGhost[idx] = null;
    this.taskUpgradeVariant[idx] = null;
    this.taskUpgradeQuality[idx] = null;
    this.botQuality[idx] = 0;
    this.botTaskSubstate[idx] = BOT_TASK_SUBSTATE_STANDARD;
    this.botHerdedDogId[idx] = -1;
    this.botHerdingTeamSize[idx] = 1;
  }

  /**
   * Resets all flying bot SoA slots, pending ghosts/wires, and cached partition state.
   * Called on surface reset and before hydrating a saved factory so ghost bots never leak.
   */
  public reset(): void {
    this.clearGhosts();
    for (let i = 0; i < this.maxBots; i++) {
      this.clearBotSlot(i);
    }
    this.activeBotCount = 0;
    this.dispatchAccum = 0;
    this.partitionTopoRev = -1;
    this.beeportsScratch.length = 0;
    this.chestsScratch.length = 0;
    this.machineByIdScratch.clear();
    this.beeportNetworkById.clear();
    this.beeportMembersByNet.clear();
    this.providerChestsByNet.clear();
    this.logisticContentsScratch.clear();
  }

  /**
   * Non-destructively collects in-flight bees, carried logistic cargo, and in-flight
   * construction ghosts so serialization credits them back without losing flying bots.
   */
  public collectInFlightRecovery(): {
    botsByBeeportId: Map<number, { forager_bee: number; worker_bee: number }>;
    carriedByMachineId: Map<number, Record<string, number>>;
    inFlightGhosts: BotConstructionGhost[];
  } {
    const botsByBeeportId = new Map<number, { forager_bee: number; worker_bee: number }>();
    const carriedByMachineId = new Map<number, Record<string, number>>();
    const inFlightGhosts: BotConstructionGhost[] = [];
    for (let i = 0; i < this.maxBots; i++) {
      const state = this.botState[i];
      if (state === BOT_STATE_IDLE) continue;
      const bpId = this.homeBeeportId[i];
      let rec = botsByBeeportId.get(bpId);
      if (!rec) {
        rec = { forager_bee: 0, worker_bee: 0 };
        botsByBeeportId.set(bpId, rec);
      }
      if (this.botType[i] === BOT_TYPE_CONSTRUCTION) {
        rec.worker_bee++;
      } else {
        rec.forager_bee++;
      }
      if (
        state === BOT_STATE_TO_DROPOFF &&
        this.taskKind[i] === 'logistic' &&
        this.carryItem[i] &&
        this.carryCount[i] > 0
      ) {
        const machineId = this.sourceMachineId[i] || this.targetMachineId[i];
        if (machineId > 0) {
          let buf = carriedByMachineId.get(machineId);
          if (!buf) {
            buf = {};
            carriedByMachineId.set(machineId, buf);
          }
          const item = this.carryItem[i]!;
          buf[item] = (buf[item] ?? 0) + this.carryCount[i];
        }
      } else if (state === BOT_STATE_TO_DROPOFF && this.taskKind[i] === 'build' && this.taskGhost[i]) {
        inFlightGhosts.push(this.taskGhost[i]!);
      }
    }
    return { botsByBeeportId, carriedByMachineId, inFlightGhosts };
  }

  /**
   * Marks matching machines inside `[minGx..maxGx, minGz..maxGz]` for construction-bot deconstruction.
   * Supports Factorio 2.1.26 `depletedMinersOnly` filter.
   */
  public applyDeconstructionPlanner(
    machines: Iterable<BotNetworkMachineRef>,
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    filter?: DeconstructionPlannerFilter
  ): number {
    let marked = 0;
    for (const m of machines) {
      if (m.gx < minGx || m.gx > maxGx || m.gz < minGz || m.gz > maxGz) continue;
      if (filter?.depletedMinersOnly && !m.depleted) continue;
      if (
        filter?.entityVariants &&
        filter.entityVariants.length > 0 &&
        (!m.variantItemId || !filter.entityVariants.includes(m.variantItemId))
      ) {
        continue;
      }
      if (!m.markedForDeconstruction) {
        m.markedForDeconstruction = true;
        marked++;
      }
    }
    return marked;
  }

  /**
   * Marks matching machines inside `[minGx..maxGx, minGz..maxGz]` for construction-bot upgrade swaps.
   * Supports both cross-variant upgrades and same-variant quality tier upgrades.
   */
  public applyUpgradePlanner(
    machines: Iterable<BotNetworkMachineRef>,
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    mappings: ReadonlyArray<UpgradePlannerMapping>
  ): number {
    let marked = 0;
    for (const m of machines) {
      if (!m.variantItemId) continue;
      const fp = getCapytorioToolFootprint(m.variantItemId, m.dir ?? 0);
      const overlapsBox =
        m.gx <= maxGx &&
        m.gx + fp.width - 1 >= minGx &&
        m.gz <= maxGz &&
        m.gz + fp.height - 1 >= minGz;
      if (!overlapsBox) continue;
      const currentQuality = normalizeCapytorioQuality(m.quality);
      for (let i = 0; i < mappings.length; i++) {
        const map = mappings[i];
        if (map.fromVariant !== m.variantItemId) continue;
        if (map.fromQuality && normalizeCapytorioQuality(map.fromQuality) !== currentQuality) {
          continue;
        }
        const targetQuality = map.toQuality
          ? normalizeCapytorioQuality(map.toQuality)
          : currentQuality;
        const variantChanged = map.toVariant !== m.variantItemId;
        const qualityChanged = targetQuality !== currentQuality;
        if (!variantChanged && !qualityChanged) continue;
        m.markedUpgradeVariant = map.toVariant;
        m.markedUpgradeQuality = targetQuality;
        marked++;
        break;
      }
    }
    return marked;
  }

  public getSnapshot(machines: Iterable<BotNetworkMachineRef>): BotNetworkSnapshot {
    let beeportCount = 0;
    let availLog = 0;
    let availCon = 0;
    for (const m of machines) {
      if (m.variantItemId === 'beeport') {
        beeportCount++;
        availLog += Math.floor(m.inputBuffer.forager_bee ?? 0) + Math.floor(m.outputBuffer.forager_bee ?? 0);
        availCon += Math.floor(m.inputBuffer.worker_bee ?? 0) + Math.floor(m.outputBuffer.worker_bee ?? 0);
      }
    }
    let activeLog = 0;
    let activeCon = 0;
    for (let i = 0; i < this.maxBots; i++) {
      if (this.botState[i] === BOT_STATE_IDLE) continue;
      if (this.botType[i] === BOT_TYPE_LOGISTIC) activeLog++;
      else if (this.botType[i] === BOT_TYPE_CONSTRUCTION) activeCon++;
    }
    return {
      beeportCount,
      activeLogisticBots: activeLog,
      activeConstructionBots: activeCon,
      availableLogisticBots: availLog,
      availableConstructionBots: availCon,
      pendingGhosts: this.pendingGhosts.length,
    };
  }

  private findFreeSlot(): number {
    for (let i = 0; i < this.maxBots; i++) {
      if (this.botState[i] === BOT_STATE_IDLE) return i;
    }
    return -1;
  }

  private isInAnyBeeportRadius(
    gx: number,
    gz: number,
    radius: number,
    requiredBotKind?: 'forager_bee' | 'worker_bee'
  ): BotNetworkMachineRef | null {
    let fallback: BotNetworkMachineRef | null = null;
    for (let i = 0; i < this.beeportsScratch.length; i++) {
      const rp = this.beeportsScratch[i];
      if ((rp.powerSatisfaction01 ?? 1) <= 0) continue;
      if (Math.abs(gx - rp.gx) <= radius && Math.abs(gz - rp.gz) <= radius) {
        if (!requiredBotKind || this.getAvailableBeeCount(rp, requiredBotKind) >= 1) {
          return rp;
        }
        if (!fallback) fallback = rp;
      }
    }
    return fallback;
  }

  private ensureLogisticNetworkPartition(
    machines: ReadonlyArray<BotNetworkMachineRef>,
    topologyRevision: number
  ): void {
    if (this.partitionTopoRev === topologyRevision) return;
    this.partitionTopoRev = topologyRevision;
    this.beeportNetworkById.clear();
    this.beeportMembersByNet.clear();
    this.providerChestsByNet.clear();

    const bps: BotNetworkMachineRef[] = [];
    const chests: BotNetworkMachineRef[] = [];
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId === 'beeport') {
        bps.push(m);
      } else if (
        m.variantItemId === 'active_provider_chest' ||
        m.variantItemId === 'passive_provider_chest' ||
        m.variantItemId === 'storage_chest' ||
        m.variantItemId === 'buffer_chest'
      ) {
        chests.push(m);
      }
    }
    if (bps.length === 0) return;

    const parent = new Int32Array(bps.length);
    for (let i = 0; i < bps.length; i++) parent[i] = i;
    const find = (x: number): number => {
      let r = x;
      while (parent[r] !== r) r = parent[r];
      let c = x;
      while (parent[c] !== r) {
        const nxt = parent[c];
        parent[c] = r;
        c = nxt;
      }
      return r;
    };
    const union = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    for (let i = 0; i < bps.length; i++) {
      const a = bps[i];
      for (let j = i + 1; j < bps.length; j++) {
        const b = bps[j];
        if (
          Math.abs(a.gx - b.gx) <= CAPYTORIO_BEEPORT_LINK_RANGE &&
          Math.abs(a.gz - b.gz) <= CAPYTORIO_BEEPORT_LINK_RANGE
        ) {
          union(i, j);
        }
      }
    }

    const rootToNetId = new Map<number, number>();
    let nextNetId = 1;
    for (let i = 0; i < bps.length; i++) {
      const root = find(i);
      let netId = rootToNetId.get(root);
      if (netId === undefined) {
        netId = nextNetId++;
        rootToNetId.set(root, netId);
        this.beeportMembersByNet.set(netId, []);
        this.providerChestsByNet.set(netId, []);
      }
      const bp = bps[i];
      this.beeportNetworkById.set(bp.id, netId);
      this.beeportMembersByNet.get(netId)!.push(bp);
    }

    for (let c = 0; c < chests.length; c++) {
      const chest = chests[c];
      let bestNet = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < bps.length; i++) {
        const bp = bps[i];
        const dx = Math.abs(chest.gx - bp.gx);
        const dz = Math.abs(chest.gz - bp.gz);
        if (dx <= CAPYTORIO_BEEPORT_LOGISTIC_RADIUS && dz <= CAPYTORIO_BEEPORT_LOGISTIC_RADIUS) {
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestNet = this.beeportNetworkById.get(bp.id) ?? 0;
          }
        }
      }
      if (bestNet > 0) {
        this.providerChestsByNet.get(bestNet)!.push(chest);
      }
    }
  }

  /**
   * Zero-allocation readout of all provider/storage/buffer chest items belonging to the same
   * 50-tile connected Beeport logistic network as `beeportId`.
   */
  public forEachLogisticNetworkItem(
    beeportId: number,
    machines: ReadonlyArray<BotNetworkMachineRef>,
    topologyRevision: number,
    emitCb: (itemId: string, count: number) => void
  ): void {
    this.ensureLogisticNetworkPartition(machines, topologyRevision);
    const netId = this.beeportNetworkById.get(beeportId);
    if (!netId) return;
    const chests = this.providerChestsByNet.get(netId);
    if (!chests || chests.length === 0) return;

    const totals = this.logisticContentsScratch;
    totals.clear();
    for (let i = 0; i < chests.length; i++) {
      const ch = chests[i];
      for (const k in ch.outputBuffer) {
        const q = Math.floor(ch.outputBuffer[k] ?? 0);
        if (q > 0) totals.set(k, (totals.get(k) ?? 0) + q);
      }
      for (const k in ch.inputBuffer) {
        const q = Math.floor(ch.inputBuffer[k] ?? 0);
        if (q > 0) totals.set(k, (totals.get(k) ?? 0) + q);
      }
    }
    for (const [itemId, count] of totals) {
      if (count > 0) emitCb(itemId, count);
    }
  }

  /**
   * Zero-allocation readout of available & total Forager (logistic) and Worker (construction)
   * bees across the 50-tile connected Beeport network containing `beeportId`.
   */
  public readBeeportNetworkStatsInto(
    beeportId: number,
    machines: ReadonlyArray<BotNetworkMachineRef>,
    topologyRevision: number,
    out: BeeportNetworkStats
  ): boolean {
    this.ensureLogisticNetworkPartition(machines, topologyRevision);
    const netId = this.beeportNetworkById.get(beeportId);
    if (!netId) {
      out.availableLogistic = 0;
      out.totalLogistic = 0;
      out.availableConstruction = 0;
      out.totalConstruction = 0;
      return false;
    }
    const members = this.beeportMembersByNet.get(netId);
    let availLog = 0;
    let availCon = 0;
    if (members) {
      for (let i = 0; i < members.length; i++) {
        const bp = members[i];
        availLog += Math.floor(bp.inputBuffer.forager_bee ?? 0) + Math.floor(bp.outputBuffer.forager_bee ?? 0);
        availCon += Math.floor(bp.inputBuffer.worker_bee ?? 0) + Math.floor(bp.outputBuffer.worker_bee ?? 0);
      }
    }
    let activeLog = 0;
    let activeCon = 0;
    if (this.activeBotCount > 0) {
      for (let b = 0; b < this.maxBots; b++) {
        if (this.botState[b] === BOT_STATE_IDLE) continue;
        const homeNet = this.beeportNetworkById.get(this.homeBeeportId[b]);
        if (homeNet !== netId) continue;
        if (this.botType[b] === BOT_TYPE_LOGISTIC) activeLog++;
        else if (this.botType[b] === BOT_TYPE_CONSTRUCTION) activeCon++;
      }
    }
    out.availableLogistic = availLog;
    out.totalLogistic = availLog + activeLog;
    out.availableConstruction = availCon;
    out.totalConstruction = availCon + activeCon;
    return true;
  }

  public step(
    dt: number,
    machines: ReadonlyArray<BotNetworkMachineRef>,
    callbacks?: BotNetworkCallbacks,
    rollingStockTargets?: ReadonlyArray<BotRollingStockUpgradeTarget>
  ): void {
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0));
    if (safeDt <= 0) return;

    this.dispatchAccum += safeDt;
    const shouldDispatch = this.dispatchAccum >= 0.2;

    // Fast path: when no bots are flying and it's not a 5 Hz dispatch tick, skip the full O(N) factory scan
    if (this.activeBotCount === 0 && !shouldDispatch) {
      return;
    }

    this.beeportsScratch.length = 0;
    this.chestsScratch.length = 0;

    if (this.activeBotCount === 0) {
      // Only scan for beeports/chests first; skip O(N) Map rebuild completely if no beeports exist
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (m.variantItemId === 'beeport') {
          this.beeportsScratch.push(m);
        } else if (isLogisticChestVariant(m.variantItemId)) {
          this.chestsScratch.push(m);
        }
      }
      if (this.beeportsScratch.length === 0) {
        this.dispatchAccum = 0;
        return;
      }
      this.machineByIdScratch.clear();
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        this.machineByIdScratch.set(m.id, m);
      }
    } else {
      this.machineByIdScratch.clear();
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        this.machineByIdScratch.set(m.id, m);
        if (m.variantItemId === 'beeport') {
          this.beeportsScratch.push(m);
        } else if (isLogisticChestVariant(m.variantItemId)) {
          this.chestsScratch.push(m);
        }
      }
    }

    // 1. Dispatch new logistic, construction, and Living Bio-World (forage & dog-herding) tasks at 5 Hz
    if (shouldDispatch && this.beeportsScratch.length > 0) {
      this.dispatchAccum = 0;
      this.dispatchLogisticTasks(callbacks);
      this.dispatchConstructionTasks(machines, rollingStockTargets, callbacks);
      this.dispatchBioForageAndHerdingTasks(callbacks);
    }

    // 2. Step all flying bots in zero-alloc SoA loop
    const botSpeedTilesPerSec = 10.5;
    let activeCount = 0;

    for (let i = 0; i < this.maxBots; i++) {
      const state = this.botState[i];
      if (state === BOT_STATE_IDLE) continue;
      activeCount++;

      const dx = this.targetX[i] - this.posX[i];
      const dz = this.targetZ[i] - this.posZ[i];
      const dist = Math.hypot(dx, dz);
      const qIdx = Math.min(4, this.botQuality[i]);
      const queenSpeed = BOT_QUALITY_SPEED_MULTS[qIdx] ?? 1.0;
      const honeySpeed =
        callbacks?.getBeeportFlightSpeedMult?.(this.homeBeeportId[i]) ?? 1.0;
      const stepDist = botSpeedTilesPerSec * queenSpeed * honeySpeed * safeDt;
      this.energyMj[i] = Math.max(0.05, this.energyMj[i] - 0.005 * safeDt);

      if (dist > stepDist && dist > 0.15) {
        this.posX[i] += (dx / dist) * stepDist;
        this.posZ[i] += (dz / dist) * stepDist;
        if (this.taskKind[i] === 'herd_dog' && state === BOT_STATE_TO_DROPOFF && this.botHerdedDogId[i] >= 0) {
          callbacks?.onBeeHerdingUpdate?.(
            i,
            this.botHerdedDogId[i],
            this.posX[i],
            this.posZ[i],
            this.targetMachineId[i],
            BOT_QUALITY_ID_BY_IDX[qIdx] ?? 'normal',
            this.botHerdingTeamSize[i]
          );
        }
        continue;
      }

      // Arrived at current waypoint
      this.posX[i] = this.targetX[i];
      this.posZ[i] = this.targetZ[i];

      if (state === BOT_STATE_TO_PICKUP) {
        if (this.taskKind[i] === 'forage_nectar') {
          const nectar =
            callbacks?.onForageFlowerArrived?.(
              this.homeBeeportId[i],
              Math.round(this.posX[i]),
              Math.round(this.posZ[i])
            ) ?? 2;
          this.carryCount[i] = Math.max(1, Math.round(nectar));
          this.sendBotHome(i);
          continue;
        }
        if (this.taskKind[i] === 'herd_dog') {
          const dst = this.machineByIdScratch.get(this.targetMachineId[i]);
          if (dst && this.botHerdedDogId[i] >= 0) {
            this.targetX[i] = dst.gx;
            this.targetZ[i] = dst.gz;
            this.botState[i] = BOT_STATE_TO_DROPOFF;
            continue;
          }
          if (this.botHerdedDogId[i] >= 0) {
            callbacks?.onBeeHerdingAborted?.(this.botHerdedDogId[i]);
            this.botHerdedDogId[i] = -1;
          }
          this.sendBotHome(i);
          continue;
        }
        const src = this.machineByIdScratch.get(this.sourceMachineId[i]);
        const dst = this.machineByIdScratch.get(this.targetMachineId[i]);
        const item = this.carryItem[i];
        if (src && dst && item) {
          const avail = Math.floor(src.outputBuffer[item] ?? src.inputBuffer[item] ?? 0);
          const take = Math.min(this.carryCount[i], avail);
          if (take > 0) {
            let fromOutput = false;
            if ((src.outputBuffer[item] ?? 0) >= take) {
              src.outputBuffer[item] = (src.outputBuffer[item] ?? 0) - take;
              if ((src.outputBuffer[item] ?? 0) <= 0) delete src.outputBuffer[item];
              fromOutput = true;
            } else {
              src.inputBuffer[item] = (src.inputBuffer[item] ?? 0) - take;
              if ((src.inputBuffer[item] ?? 0) <= 0) delete src.inputBuffer[item];
            }
            const pickedFresh = callbacks?.onLogisticPickup?.(src.id, item, take, fromOutput);
            this.carryFreshness01[i] =
              typeof pickedFresh === 'number' && Number.isFinite(pickedFresh)
                ? Math.max(0, Math.min(1, pickedFresh))
                : 1.0;
            this.carryCount[i] = take;
            this.targetX[i] = dst.gx;
            this.targetZ[i] = dst.gz;
            this.botState[i] = BOT_STATE_TO_DROPOFF;
            continue;
          }
        }
        if (!this.sendBotHome(i)) activeCount--;
      } else if (state === BOT_STATE_TO_DROPOFF) {
        const kind = this.taskKind[i];
        if (kind === 'logistic') {
          const dst = this.machineByIdScratch.get(this.targetMachineId[i]);
          const item = this.carryItem[i];
          if (dst && item && this.carryCount[i] > 0) {
            dst.outputBuffer[item] = (dst.outputBuffer[item] ?? 0) + this.carryCount[i];
            callbacks?.onLogisticDropoff?.(dst.id, item, this.carryCount[i], this.carryFreshness01[i]);
          }
        } else if (kind === 'herd_dog') {
          if (this.botHerdedDogId[i] >= 0) {
            callbacks?.onBeeHerdingDelivered?.(this.botHerdedDogId[i], this.targetMachineId[i]);
            this.botHerdedDogId[i] = -1;
          }
        } else if (kind === 'build' && this.taskGhost[i]) {
          const ghost = this.taskGhost[i]!;
          this.taskGhost[i] = null;
          const built = callbacks?.onBuildGhost?.(ghost);
          if (built === false) {
            this.addConstructionGhost(ghost);
          }
        } else if (kind === 'deconstruct') {
          callbacks?.onDeconstructMachine?.(this.targetMachineId[i]);
        } else if (kind === 'upgrade' && this.taskUpgradeVariant[i]) {
          const toVariant = this.taskUpgradeVariant[i]!;
          const toQuality = this.taskUpgradeQuality[i] ?? undefined;
          const upgraded = callbacks?.onUpgradeMachine?.(
            this.targetMachineId[i],
            toVariant,
            toQuality
          );
          if (upgraded === false) {
            const targetM = this.machineByIdScratch.get(this.targetMachineId[i]);
            if (targetM && !targetM.markedUpgradeVariant) {
              targetM.markedUpgradeVariant = toVariant;
              targetM.markedUpgradeQuality = toQuality ?? null;
            }
          }
        } else if (kind === 'upgrade_rolling_stock' && this.taskUpgradeQuality[i]) {
          callbacks?.onUpgradeRollingStock?.(
            this.targetTrainId[i],
            this.targetCarId[i],
            this.taskUpgradeQuality[i]!
          );
        } else if (kind === 'repair') {
          callbacks?.onRepairMachine?.(this.targetMachineId[i]);
        }
        if (!this.sendBotHome(i)) activeCount--;
      } else if (state === BOT_STATE_RETURNING) {
        if (this.taskKind[i] === 'forage_nectar' && this.carryCount[i] > 0) {
          callbacks?.onForageNectarDelivered?.(this.homeBeeportId[i], this.carryCount[i]);
        }
        // Dock back into home beeport (or nearest available beeport)
        const home =
          this.machineByIdScratch.get(this.homeBeeportId[i]) ?? this.beeportsScratch[0];
        if (home) {
          const key: CapytorioItemId =
            this.botType[i] === BOT_TYPE_CONSTRUCTION ? 'worker_bee' : 'forager_bee';
          home.inputBuffer[key] = (home.inputBuffer[key] ?? 0) + 1;
        }
        this.clearBotSlot(i);
        activeCount--;
      }
    }

    this.activeBotCount = activeCount;
  }

  private sendBotHome(idx: number): boolean {
    const home =
      this.machineByIdScratch.get(this.homeBeeportId[idx]) ?? this.beeportsScratch[0];
    if (home) {
      this.targetX[idx] = home.gx;
      this.targetZ[idx] = home.gz;
      this.botState[idx] = BOT_STATE_RETURNING;
      return true;
    }
    const ghost = this.taskGhost[idx];
    this.clearBotSlot(idx);
    if (ghost) {
      this.addConstructionGhost(ghost);
    }
    return false;
  }

  private getAvailableBeeCount(
    rp: BotNetworkMachineRef,
    botKind: 'forager_bee' | 'worker_bee'
  ): number {
    return Math.floor(rp.inputBuffer[botKind] ?? 0) + Math.floor(rp.outputBuffer[botKind] ?? 0);
  }

  private checkoutBotFromBeeport(
    rp: BotNetworkMachineRef,
    botKind: 'forager_bee' | 'worker_bee',
    callbacks?: BotNetworkCallbacks
  ): number {
    const availIn = Math.floor(rp.inputBuffer[botKind] ?? 0);
    const availOut = Math.floor(rp.outputBuffer[botKind] ?? 0);
    if (availIn + availOut < 1) return -1;
    const slot = this.findFreeSlot();
    if (slot < 0) return -1;
    if (availIn >= 1) {
      rp.inputBuffer[botKind] = availIn - 1;
      if ((rp.inputBuffer[botKind] ?? 0) <= 0) delete rp.inputBuffer[botKind];
    } else {
      rp.outputBuffer[botKind] = availOut - 1;
      if ((rp.outputBuffer[botKind] ?? 0) <= 0) delete rp.outputBuffer[botKind];
    }
    this.botType[slot] = botKind === 'worker_bee' ? BOT_TYPE_CONSTRUCTION : BOT_TYPE_LOGISTIC;
    const q = callbacks?.pickBeeportQuality?.(rp.id) ?? 'normal';
    this.botQuality[slot] =
      q === 'legendary' ? 4 : q === 'epic' ? 3 : q === 'rare' ? 2 : q === 'uncommon' ? 1 : 0;
    this.botTaskSubstate[slot] = BOT_TASK_SUBSTATE_STANDARD;
    this.botHerdedDogId[slot] = -1;
    this.botHerdingTeamSize[slot] = 1;
    this.posX[slot] = rp.gx;
    this.posZ[slot] = rp.gz;
    this.energyMj[slot] = 1.5;
    this.homeBeeportId[slot] = rp.id;
    callbacks?.onBeeSortieLaunched?.(rp.id);
    return slot;
  }

  private dispatchBioForageAndHerdingTasks(callbacks?: BotNetworkCallbacks): void {
    if (!callbacks?.findForageFlowerTarget && !callbacks?.findDogHerdingTarget) return;
    for (let i = 0; i < this.beeportsScratch.length; i++) {
      const rp = this.beeportsScratch[i];
      if ((rp.powerSatisfaction01 ?? 1) <= 0) continue;

      // 1. Idle Forager Bees -> Blooming fruit trees for Nectar -> Honey + Tree Pollination Drops!
      if (callbacks.findForageFlowerTarget && this.getAvailableBeeCount(rp, 'forager_bee') >= 1) {
        if (callbacks.findForageFlowerTarget(rp.id, rp.gx, rp.gz, this.forageTargetScratch)) {
          const slot = this.checkoutBotFromBeeport(rp, 'forager_bee', callbacks);
          if (slot >= 0) {
            this.botState[slot] = BOT_STATE_TO_PICKUP;
            this.botTaskSubstate[slot] = BOT_TASK_SUBSTATE_FORAGE_NECTAR;
            this.taskKind[slot] = 'forage_nectar';
            this.targetX[slot] = this.forageTargetScratch.gx;
            this.targetZ[slot] = this.forageTargetScratch.gz;
          }
        }
      }

      // 2. Idle Worker/Forager Bees -> Find, leash & lead wild/rested Sausage Dogs back to vacant machines!
      if (callbacks.findDogHerdingTarget) {
        const kind: 'worker_bee' | 'forager_bee' | null =
          this.getAvailableBeeCount(rp, 'worker_bee') >= 1
            ? 'worker_bee'
            : this.getAvailableBeeCount(rp, 'forager_bee') >= 1
              ? 'forager_bee'
              : null;
        if (kind && callbacks.findDogHerdingTarget(rp.id, rp.gx, rp.gz, this.herdTargetScratch)) {
          const slot = this.checkoutBotFromBeeport(rp, kind, callbacks);
          if (slot >= 0) {
            this.botState[slot] = BOT_STATE_TO_PICKUP;
            this.botTaskSubstate[slot] = BOT_TASK_SUBSTATE_HERD_DOG;
            this.taskKind[slot] = 'herd_dog';
            this.botHerdedDogId[slot] = this.herdTargetScratch.dogId;
            this.botHerdingTeamSize[slot] = Math.max(1, Math.min(3, this.herdTargetScratch.teamSize));
            this.targetMachineId[slot] = this.herdTargetScratch.machineId;
            this.targetX[slot] = this.herdTargetScratch.dogGx;
            this.targetZ[slot] = this.herdTargetScratch.dogGz;
          }
        }
      }
    }
  }

  private findProviderChestForItem(
    item: CapytorioItemId,
    excludeId: number,
    allowBuffer: boolean
  ): BotNetworkMachineRef | null {
    // Priority order: active_provider_chest > storage_chest > buffer_chest (if allowed) > passive_provider_chest
    const tiers: LogisticChestKind[] = allowBuffer
      ? ['active_provider_chest', 'storage_chest', 'buffer_chest', 'passive_provider_chest']
      : ['active_provider_chest', 'storage_chest', 'passive_provider_chest'];
    for (let t = 0; t < tiers.length; t++) {
      const kind = tiers[t];
      for (let i = 0; i < this.chestsScratch.length; i++) {
        const c = this.chestsScratch[i];
        if (c.id === excludeId || c.variantItemId !== kind) continue;
        const qty = Math.floor(c.outputBuffer[item] ?? c.inputBuffer[item] ?? 0);
        if (qty > 0) return c;
      }
    }
    return null;
  }

  private dispatchLogisticTasks(callbacks?: BotNetworkCallbacks): void {
    // 1. Fulfill Requester & Buffer chest requests
    for (let i = 0; i < this.chestsScratch.length; i++) {
      const dst = this.chestsScratch[i];
      if (dst.variantItemId !== 'requester_chest' && dst.variantItemId !== 'buffer_chest') continue;
      const requests = dst.logisticConfig?.requests;
      if (!requests || requests.length === 0) continue;

      const rp = this.isInAnyBeeportRadius(dst.gx, dst.gz, CAPYTORIO_BEEPORT_LOGISTIC_RADIUS, 'forager_bee');
      if (!rp || this.getAvailableBeeCount(rp, 'forager_bee') < 1) continue;

      for (let r = 0; r < requests.length; r++) {
        const req = requests[r];
        const current = Math.floor(dst.outputBuffer[req.item] ?? dst.inputBuffer[req.item] ?? 0);
        const need = req.count - current;
        if (need <= 0) continue;

        const allowBuffer =
          dst.variantItemId === 'requester_chest' &&
          Boolean(dst.logisticConfig?.requestFromBuffers);
        const src = this.findProviderChestForItem(req.item, dst.id, allowBuffer);
        if (!src) continue;

        const slot = this.checkoutBotFromBeeport(rp, 'forager_bee', callbacks);
        if (slot < 0) return;
        const maxCarry = 4 * (BOT_QUEEN_CARRY_MULTS[Math.min(4, this.botQuality[slot])] ?? 1);
        this.botState[slot] = BOT_STATE_TO_PICKUP;
        this.taskKind[slot] = 'logistic';
        this.sourceMachineId[slot] = src.id;
        this.targetMachineId[slot] = dst.id;
        this.carryItem[slot] = req.item;
        this.carryCount[slot] = Math.min(maxCarry, need);
        this.targetX[slot] = src.gx;
        this.targetZ[slot] = src.gz;
        break;
      }
    }

    // 2. Push Active Provider excess into Storage chests
    for (let i = 0; i < this.chestsScratch.length; i++) {
      const src = this.chestsScratch[i];
      if (src.variantItemId !== 'active_provider_chest') continue;
      const rp = this.isInAnyBeeportRadius(src.gx, src.gz, CAPYTORIO_BEEPORT_LOGISTIC_RADIUS, 'forager_bee');
      if (!rp || this.getAvailableBeeCount(rp, 'forager_bee') < 1) continue;

      let firstItem: CapytorioItemId | null = null;
      let firstQty = 0;
      for (const k in src.outputBuffer) {
        const q = Math.floor(src.outputBuffer[k] ?? 0);
        if (q > 0) {
          firstItem = k;
          firstQty = q;
          break;
        }
      }
      if (!firstItem) continue;

      let storageDst: BotNetworkMachineRef | null = null;
      for (let j = 0; j < this.chestsScratch.length; j++) {
        const cand = this.chestsScratch[j];
        if (cand.variantItemId !== 'storage_chest') continue;
        const filt = cand.logisticConfig?.storageFilter;
        if (filt && filt !== firstItem) continue;
        storageDst = cand;
        break;
      }
      if (!storageDst) continue;

      const slot = this.checkoutBotFromBeeport(rp, 'forager_bee', callbacks);
      if (slot < 0) return;
      const maxCarry = 4 * (BOT_QUEEN_CARRY_MULTS[Math.min(4, this.botQuality[slot])] ?? 1);
      this.botState[slot] = BOT_STATE_TO_PICKUP;
      this.taskKind[slot] = 'logistic';
      this.sourceMachineId[slot] = src.id;
      this.targetMachineId[slot] = storageDst.id;
      this.carryItem[slot] = firstItem;
      this.carryCount[slot] = Math.min(maxCarry, firstQty);
      this.targetX[slot] = src.gx;
      this.targetZ[slot] = src.gz;
    }
  }

  private dispatchConstructionTasks(
    machines: ReadonlyArray<BotNetworkMachineRef>,
    rollingStockTargets?: ReadonlyArray<BotRollingStockUpgradeTarget>,
    callbacks?: BotNetworkCallbacks
  ): void {
    // 1. Build pending ghosts
    for (let g = this.pendingGhosts.length - 1; g >= 0; g--) {
      const ghost = this.pendingGhosts[g];
      const rp = this.isInAnyBeeportRadius(ghost.gx, ghost.gz, CAPYTORIO_BEEPORT_CONSTRUCTION_RADIUS, 'worker_bee');
      if (!rp || this.getAvailableBeeCount(rp, 'worker_bee') < 1) continue;
      const slot = this.checkoutBotFromBeeport(rp, 'worker_bee', callbacks);
      if (slot < 0) return;
      this.pendingGhosts.splice(g, 1);
      this.botState[slot] = BOT_STATE_TO_DROPOFF;
      this.taskKind[slot] = 'build';
      this.taskGhost[slot] = ghost;
      this.targetX[slot] = ghost.gx;
      this.targetZ[slot] = ghost.gz;
    }

    // 2. Deconstruct, Upgrade, or Repair marked/damaged machines
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const wantsDecon = Boolean(m.markedForDeconstruction);
      const wantsUpgrade = Boolean(m.markedUpgradeVariant);
      const wantsRepair = typeof m.integrity === 'number' && m.integrity < 100;
      if (!wantsDecon && !wantsUpgrade && !wantsRepair) continue;

      const rp = this.isInAnyBeeportRadius(m.gx, m.gz, CAPYTORIO_BEEPORT_CONSTRUCTION_RADIUS, 'worker_bee');
      if (!rp || this.getAvailableBeeCount(rp, 'worker_bee') < 1) continue;
      const slot = this.checkoutBotFromBeeport(rp, 'worker_bee', callbacks);
      if (slot < 0) return;

      this.botState[slot] = BOT_STATE_TO_DROPOFF;
      this.targetMachineId[slot] = m.id;
      this.targetX[slot] = m.gx;
      this.targetZ[slot] = m.gz;

      if (wantsDecon) {
        m.markedForDeconstruction = false;
        this.taskKind[slot] = 'deconstruct';
      } else if (wantsUpgrade) {
        this.taskKind[slot] = 'upgrade';
        this.taskUpgradeVariant[slot] = m.markedUpgradeVariant ?? null;
        this.taskUpgradeQuality[slot] = m.markedUpgradeQuality ?? null;
        m.markedUpgradeVariant = null;
        m.markedUpgradeQuality = null;
      } else {
        this.taskKind[slot] = 'repair';
      }
    }

    // 3. FFF-442 Upgrade Planner swaps on stopped rolling stock held at train stops
    if (rollingStockTargets && rollingStockTargets.length > 0) {
      for (let t = 0; t < rollingStockTargets.length; t++) {
        const target = rollingStockTargets[t];
        let alreadyDispatched = false;
        for (let b = 0; b < this.maxBots; b++) {
          if (
            this.botState[b] !== BOT_STATE_IDLE &&
            this.taskKind[b] === 'upgrade_rolling_stock' &&
            this.targetTrainId[b] === target.trainId &&
            this.targetCarId[b] === target.carId
          ) {
            alreadyDispatched = true;
            break;
          }
        }
        if (alreadyDispatched) continue;

        const rp = this.isInAnyBeeportRadius(
          target.gx,
          target.gz,
          CAPYTORIO_BEEPORT_CONSTRUCTION_RADIUS
        );
        if (!rp || this.getAvailableBeeCount(rp, 'worker_bee') < 1) continue;
        const slot = this.checkoutBotFromBeeport(rp, 'worker_bee', callbacks);
        if (slot < 0) return;

        this.botState[slot] = BOT_STATE_TO_DROPOFF;
        this.taskKind[slot] = 'upgrade_rolling_stock';
        this.targetTrainId[slot] = target.trainId;
        this.targetCarId[slot] = target.carId;
        this.taskUpgradeQuality[slot] = target.toQuality;
        this.targetX[slot] = target.gx;
        this.targetZ[slot] = target.gz;
      }
    }
  }
}
