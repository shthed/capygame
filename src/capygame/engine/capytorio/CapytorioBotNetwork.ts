import type { CapytorioItemId } from '../CapytorioData';
import {
  getCapytorioQualityInfo,
  type CapytorioQualityId,
} from './CapytorioQualitySystem';

export const CAPYTORIO_ROBOPORT_LOGISTIC_RADIUS = 25; // 50x50 logistic zone
export const CAPYTORIO_ROBOPORT_CONSTRUCTION_RADIUS = 55; // 110x110 construction zone
export const CAPYTORIO_ROBOPORT_LINK_RANGE = 50; // Adjacent roboports connect within 50 tiles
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
  powerSatisfaction01?: number;
  quality?: CapytorioQualityId;
  integrity?: number;
  depleted?: boolean;
  markedForDeconstruction?: boolean;
  markedUpgradeVariant?: CapytorioItemId | null;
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
}

export interface DeconstructionPlannerFilter {
  depletedMinersOnly?: boolean;
  entityVariants?: CapytorioItemId[];
  treesAndRocksOnly?: boolean;
}

export interface UpgradePlannerMapping {
  fromVariant: CapytorioItemId;
  toVariant: CapytorioItemId;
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
// PERSONAL EQUIPMENT GRID (Modular / Power / Power MK2 / Mech Armor)
// ============================================================================

export type ArmorVariantId =
  | 'modular_armor'
  | 'power_armor'
  | 'power_armor_mk2'
  | 'mech_armor';

export type EquipmentItemId =
  | 'solar_panel_equipment'
  | 'fission_reactor_equipment'
  | 'fusion_reactor_equipment'
  | 'battery_equipment'
  | 'battery_mk2_equipment'
  | 'exoskeleton_equipment'
  | 'belt_immunity_equipment'
  | 'personal_roboport_equipment'
  | 'personal_roboport_mk2_equipment';

export interface EquipmentItemSpec {
  readonly id: EquipmentItemId;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly powerGenKw: number;
  readonly powerDrawKw: number;
  readonly batteryCapacityMj: number;
  readonly walkSpeedBonus: number;
  readonly beltImmunity: boolean;
  readonly roboportBots: number;
  readonly roboportRadius: number;
}

export const ARMOR_GRID_DIMENSIONS: Readonly<Record<ArmorVariantId, { width: number; height: number }>> =
  Object.freeze({
    modular_armor: Object.freeze({ width: 5, height: 5 }),
    power_armor: Object.freeze({ width: 7, height: 7 }),
    power_armor_mk2: Object.freeze({ width: 10, height: 10 }),
    mech_armor: Object.freeze({ width: 10, height: 12 }),
  });

export const EQUIPMENT_ITEM_SPECS: Readonly<Record<EquipmentItemId, EquipmentItemSpec>> =
  Object.freeze({
    solar_panel_equipment: Object.freeze({
      id: 'solar_panel_equipment',
      name: 'Portable solar panel',
      width: 1,
      height: 1,
      powerGenKw: 30,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
    }),
    fission_reactor_equipment: Object.freeze({
      id: 'fission_reactor_equipment',
      name: 'Portable fission reactor',
      width: 4,
      height: 4,
      powerGenKw: 750,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
    }),
    fusion_reactor_equipment: Object.freeze({
      id: 'fusion_reactor_equipment',
      name: 'Portable fusion reactor',
      width: 4,
      height: 4,
      powerGenKw: 2500,
      powerDrawKw: 0,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
    }),
    battery_equipment: Object.freeze({
      id: 'battery_equipment',
      name: 'Personal battery',
      width: 1,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 20,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
    }),
    battery_mk2_equipment: Object.freeze({
      id: 'battery_mk2_equipment',
      name: 'Personal battery MK2',
      width: 1,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 0,
      batteryCapacityMj: 100,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
    }),
    exoskeleton_equipment: Object.freeze({
      id: 'exoskeleton_equipment',
      name: 'Exoskeleton',
      width: 2,
      height: 4,
      powerGenKw: 0,
      powerDrawKw: 200,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0.3,
      beltImmunity: false,
      roboportBots: 0,
      roboportRadius: 0,
    }),
    belt_immunity_equipment: Object.freeze({
      id: 'belt_immunity_equipment',
      name: 'Belt immunity equipment',
      width: 1,
      height: 1,
      powerGenKw: 0,
      powerDrawKw: 100,
      batteryCapacityMj: 0,
      walkSpeedBonus: 0,
      beltImmunity: true,
      roboportBots: 0,
      roboportRadius: 0,
    }),
    personal_roboport_equipment: Object.freeze({
      id: 'personal_roboport_equipment',
      name: 'Personal roboport',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 350,
      batteryCapacityMj: 35,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 10,
      roboportRadius: 15,
    }),
    personal_roboport_mk2_equipment: Object.freeze({
      id: 'personal_roboport_mk2_equipment',
      name: 'Personal roboport MK2',
      width: 2,
      height: 2,
      powerGenKw: 0,
      powerDrawKw: 500,
      batteryCapacityMj: 35,
      walkSpeedBonus: 0,
      beltImmunity: false,
      roboportBots: 25,
      roboportRadius: 20,
    }),
  });

export interface PlacedEquipmentModule {
  id: EquipmentItemId;
  x: number;
  y: number;
  quality?: CapytorioQualityId;
}

export interface PersonalEquipmentGridState {
  armorId: ArmorVariantId | null;
  modules: PlacedEquipmentModule[];
  storedEnergyMj: number;
}

export interface PersonalEquipmentGridEffects {
  gridWidth: number;
  gridHeight: number;
  powerGenKw: number;
  powerDrawKw: number;
  batteryCapacityMj: number;
  storedEnergyMj: number;
  walkSpeedMultiplier: number;
  beltImmunityActive: boolean;
  jetpackHoverActive?: boolean;
  personalRoboportBots: number;
  personalRoboportRadius: number;
}

export function canPlaceEquipmentInGrid(
  state: PersonalEquipmentGridState,
  moduleId: EquipmentItemId,
  x: number,
  y: number
): boolean {
  if (!state.armorId) return false;
  const dims = ARMOR_GRID_DIMENSIONS[state.armorId];
  const spec = EQUIPMENT_ITEM_SPECS[moduleId];
  if (!dims || !spec) return false;
  if (x < 0 || y < 0 || x + spec.width > dims.width || y + spec.height > dims.height) {
    return false;
  }
  for (let i = 0; i < state.modules.length; i++) {
    const existing = state.modules[i];
    const exSpec = EQUIPMENT_ITEM_SPECS[existing.id];
    if (!exSpec) continue;
    const overlapX = x < existing.x + exSpec.width && x + spec.width > existing.x;
    const overlapY = y < existing.y + exSpec.height && y + spec.height > existing.y;
    if (overlapX && overlapY) return false;
  }
  return true;
}

export function stepPersonalEquipmentGrid(
  state: PersonalEquipmentGridState,
  dt: number,
  solarOutput01: number,
  out: PersonalEquipmentGridEffects
): PersonalEquipmentGridEffects {
  const dims = state.armorId ? ARMOR_GRID_DIMENSIONS[state.armorId] : null;
  out.gridWidth = dims ? dims.width : 0;
  out.gridHeight = dims ? dims.height : 0;
  out.powerGenKw = 0;
  out.powerDrawKw = 0;
  out.batteryCapacityMj = 0;
  out.walkSpeedMultiplier = 1.0;
  out.beltImmunityActive = false;
  out.jetpackHoverActive = state.armorId === 'mech_armor';
  out.personalRoboportBots = 0;
  out.personalRoboportRadius = 0;

  if (!dims) {
    state.storedEnergyMj = 0;
    out.storedEnergyMj = 0;
    return out;
  }

  let rawWalkBonus = 0;
  let wantsBeltImmunity = state.armorId === 'mech_armor';
  let maxRoboRadius = 0;

  for (let i = 0; i < state.modules.length; i++) {
    const mod = state.modules[i];
    const spec = EQUIPMENT_ITEM_SPECS[mod.id];
    if (!spec) continue;
    const qMult = getCapytorioQualityInfo(mod.quality).statMultiplier;
    const gen =
      mod.id === 'solar_panel_equipment'
        ? spec.powerGenKw * Math.max(0, Math.min(1, solarOutput01)) * qMult
        : spec.powerGenKw * qMult;
    out.powerGenKw += gen;
    if (spec.roboportBots === 0) {
      out.powerDrawKw += spec.powerDrawKw;
    }
    out.batteryCapacityMj += spec.batteryCapacityMj * qMult;
    rawWalkBonus += spec.walkSpeedBonus * qMult;
    if (spec.beltImmunity) wantsBeltImmunity = true;
    if (spec.roboportBots > 0) {
      out.personalRoboportBots += Math.round(spec.roboportBots * qMult);
      const r = Math.round(spec.roboportRadius * Math.sqrt(qMult));
      if (r > maxRoboRadius) maxRoboRadius = r;
    }
  }

  // Update battery energy in MJ (kW * s / 1000 = MJ)
  const netMj = ((out.powerGenKw - out.powerDrawKw) * Math.max(0, dt)) / 1000;
  state.storedEnergyMj = Math.max(
    0,
    Math.min(Math.max(0.1, out.batteryCapacityMj), state.storedEnergyMj + netMj)
  );
  out.storedEnergyMj = state.storedEnergyMj;

  const hasPower = out.powerGenKw >= out.powerDrawKw || state.storedEnergyMj > 0.01;
  if (hasPower) {
    out.walkSpeedMultiplier = 1.0 + rawWalkBonus;
    out.beltImmunityActive = wantsBeltImmunity;
    out.personalRoboportRadius = maxRoboRadius;
  } else if (state.armorId === 'mech_armor') {
    // Built-in Mech armor flight thruster stays active even with an empty equipment grid
    out.beltImmunityActive = true;
  }
  return out;
}

// ============================================================================
// ZERO-ALLOCATION SOA FLYING ROBOT & ROBOPORT NETWORK
// ============================================================================

export const BOT_TYPE_LOGISTIC = 1;
export const BOT_TYPE_CONSTRUCTION = 2;

export const BOT_STATE_IDLE = 0;
export const BOT_STATE_TO_PICKUP = 1;
export const BOT_STATE_TO_DROPOFF = 2;
export const BOT_STATE_RETURNING = 3;

export interface BotNetworkCallbacks {
  onBuildGhost?: (ghost: BotConstructionGhost) => boolean;
  onDeconstructMachine?: (machineId: number) => boolean;
  onUpgradeMachine?: (machineId: number, toVariant: CapytorioItemId) => boolean;
  onRepairMachine?: (machineId: number) => boolean;
}

export interface BotNetworkSnapshot {
  roboportCount: number;
  activeLogisticBots: number;
  activeConstructionBots: number;
  availableLogisticBots: number;
  availableConstructionBots: number;
  pendingGhosts: number;
}

/**
 * Zero-allocation Structure-of-Arrays (SoA) Logistic & Construction Robot engine:
 * - Connects Roboports within 50 tiles into unified logistic networks (50x50 logistic / 110x110 construction)
 * - Dispatches Logistic bots with authentic Factorio chest priority:
 *     Active provider > Storage / Buffer > Passive provider -> Requester > Buffer > Storage
 * - Dispatches Construction bots to build ghosts, deconstruct marked entities (including 2.1.26 depleted drills),
 *   execute Upgrade Planner swaps, and repair damaged machines.
 */
export class CapytorioBotNetwork {
  // SoA buffers for up to 512 simultaneous flying bots (zero per-frame allocations)
  public readonly maxBots = CAPYTORIO_MAX_FLYING_BOTS;
  public readonly botType = new Uint8Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly botState = new Uint8Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly posX = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly posZ = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetX = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetZ = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly energyMj = new Float32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly homeRoboportId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly sourceMachineId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly targetMachineId = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly carryCount = new Int32Array(CAPYTORIO_MAX_FLYING_BOTS);
  public readonly carryItem: Array<CapytorioItemId | null> = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);
  public readonly taskKind: Array<'logistic' | 'build' | 'deconstruct' | 'upgrade' | 'repair' | null> =
    new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);
  public readonly taskGhost: Array<BotConstructionGhost | null> = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);
  public readonly taskUpgradeVariant: Array<CapytorioItemId | null> = new Array(CAPYTORIO_MAX_FLYING_BOTS).fill(null);

  public readonly pendingGhosts: BotConstructionGhost[] = [];
  public activeBotCount = 0;
  private dispatchAccum = 0;

  private readonly roboportsScratch: BotNetworkMachineRef[] = [];
  private readonly chestsScratch: BotNetworkMachineRef[] = [];
  private readonly machineByIdScratch = new Map<number, BotNetworkMachineRef>();

  public addConstructionGhost(ghost: BotConstructionGhost): boolean {
    for (let i = 0; i < this.pendingGhosts.length; i++) {
      if (this.pendingGhosts[i].gx === ghost.gx && this.pendingGhosts[i].gz === ghost.gz) {
        return false;
      }
    }
    this.pendingGhosts.push(ghost);
    return true;
  }

  public clearGhosts(): void {
    this.pendingGhosts.length = 0;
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
      if (m.gx < minGx || m.gx > maxGx || m.gz < minGz || m.gz > maxGz) continue;
      if (!m.variantItemId) continue;
      for (let i = 0; i < mappings.length; i++) {
        if (mappings[i].fromVariant === m.variantItemId && mappings[i].toVariant !== m.variantItemId) {
          m.markedUpgradeVariant = mappings[i].toVariant;
          marked++;
          break;
        }
      }
    }
    return marked;
  }

  public getSnapshot(machines: Iterable<BotNetworkMachineRef>): BotNetworkSnapshot {
    let roboportCount = 0;
    let availLog = 0;
    let availCon = 0;
    for (const m of machines) {
      if (m.variantItemId === 'roboport') {
        roboportCount++;
        availLog += Math.floor(m.inputBuffer.logistic_robot ?? 0);
        availCon += Math.floor(m.inputBuffer.construction_robot ?? 0);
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
      roboportCount,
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

  private isInAnyRoboportRadius(gx: number, gz: number, radius: number): BotNetworkMachineRef | null {
    for (let i = 0; i < this.roboportsScratch.length; i++) {
      const rp = this.roboportsScratch[i];
      if ((rp.powerSatisfaction01 ?? 1) <= 0) continue;
      if (Math.abs(gx - rp.gx) <= radius && Math.abs(gz - rp.gz) <= radius) {
        return rp;
      }
    }
    return null;
  }

  public step(
    dt: number,
    machines: ReadonlyArray<BotNetworkMachineRef>,
    callbacks?: BotNetworkCallbacks
  ): void {
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0));
    if (safeDt <= 0) return;

    this.dispatchAccum += safeDt;
    const shouldDispatch = this.dispatchAccum >= 0.2;

    // Fast path: when no bots are flying and it's not a 5 Hz dispatch tick, skip the full O(N) factory scan
    if (this.activeBotCount === 0 && !shouldDispatch) {
      return;
    }

    this.roboportsScratch.length = 0;
    this.chestsScratch.length = 0;

    if (this.activeBotCount === 0) {
      // Only scan for roboports/chests first; skip O(N) Map rebuild completely if no roboports exist
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (m.variantItemId === 'roboport') {
          this.roboportsScratch.push(m);
        } else if (isLogisticChestVariant(m.variantItemId)) {
          this.chestsScratch.push(m);
        }
      }
      if (this.roboportsScratch.length === 0) {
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
        if (m.variantItemId === 'roboport') {
          this.roboportsScratch.push(m);
        } else if (isLogisticChestVariant(m.variantItemId)) {
          this.chestsScratch.push(m);
        }
      }
    }

    // 1. Dispatch new logistic & construction tasks at 5 Hz (every 0.2s)
    if (shouldDispatch && this.roboportsScratch.length > 0) {
      this.dispatchAccum = 0;
      this.dispatchLogisticTasks();
      this.dispatchConstructionTasks(machines);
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
      const stepDist = botSpeedTilesPerSec * safeDt;
      this.energyMj[i] = Math.max(0.05, this.energyMj[i] - 0.005 * safeDt);

      if (dist > stepDist && dist > 0.15) {
        this.posX[i] += (dx / dist) * stepDist;
        this.posZ[i] += (dz / dist) * stepDist;
        continue;
      }

      // Arrived at current waypoint
      this.posX[i] = this.targetX[i];
      this.posZ[i] = this.targetZ[i];

      if (state === BOT_STATE_TO_PICKUP) {
        const src = this.machineByIdScratch.get(this.sourceMachineId[i]);
        const dst = this.machineByIdScratch.get(this.targetMachineId[i]);
        const item = this.carryItem[i];
        if (src && dst && item) {
          const avail = Math.floor(src.outputBuffer[item] ?? src.inputBuffer[item] ?? 0);
          const take = Math.min(this.carryCount[i], avail);
          if (take > 0) {
            if ((src.outputBuffer[item] ?? 0) >= take) {
              src.outputBuffer[item] = (src.outputBuffer[item] ?? 0) - take;
              if ((src.outputBuffer[item] ?? 0) <= 0) delete src.outputBuffer[item];
            } else {
              src.inputBuffer[item] = (src.inputBuffer[item] ?? 0) - take;
              if ((src.inputBuffer[item] ?? 0) <= 0) delete src.inputBuffer[item];
            }
            this.carryCount[i] = take;
            this.targetX[i] = dst.gx;
            this.targetZ[i] = dst.gz;
            this.botState[i] = BOT_STATE_TO_DROPOFF;
            continue;
          }
        }
        this.sendBotHome(i);
      } else if (state === BOT_STATE_TO_DROPOFF) {
        const kind = this.taskKind[i];
        if (kind === 'logistic') {
          const dst = this.machineByIdScratch.get(this.targetMachineId[i]);
          const item = this.carryItem[i];
          if (dst && item && this.carryCount[i] > 0) {
            dst.outputBuffer[item] = (dst.outputBuffer[item] ?? 0) + this.carryCount[i];
          }
        } else if (kind === 'build' && this.taskGhost[i]) {
          callbacks?.onBuildGhost?.(this.taskGhost[i]!);
        } else if (kind === 'deconstruct') {
          callbacks?.onDeconstructMachine?.(this.targetMachineId[i]);
        } else if (kind === 'upgrade' && this.taskUpgradeVariant[i]) {
          callbacks?.onUpgradeMachine?.(this.targetMachineId[i], this.taskUpgradeVariant[i]!);
        } else if (kind === 'repair') {
          callbacks?.onRepairMachine?.(this.targetMachineId[i]);
        }
        this.sendBotHome(i);
      } else if (state === BOT_STATE_RETURNING) {
        // Dock back into home roboport (or nearest available roboport)
        const home =
          this.machineByIdScratch.get(this.homeRoboportId[i]) ?? this.roboportsScratch[0];
        if (home) {
          const key: CapytorioItemId =
            this.botType[i] === BOT_TYPE_CONSTRUCTION ? 'construction_robot' : 'logistic_robot';
          home.inputBuffer[key] = (home.inputBuffer[key] ?? 0) + 1;
        }
        this.botState[i] = BOT_STATE_IDLE;
        this.carryItem[i] = null;
        this.carryCount[i] = 0;
        this.taskKind[i] = null;
        this.taskGhost[i] = null;
        this.taskUpgradeVariant[i] = null;
        activeCount--;
      }
    }

    this.activeBotCount = activeCount;
  }

  private sendBotHome(idx: number): void {
    const home =
      this.machineByIdScratch.get(this.homeRoboportId[idx]) ?? this.roboportsScratch[0];
    if (home) {
      this.targetX[idx] = home.gx;
      this.targetZ[idx] = home.gz;
      this.botState[idx] = BOT_STATE_RETURNING;
    } else {
      this.botState[idx] = BOT_STATE_IDLE;
    }
  }

  private checkoutBotFromRoboport(
    rp: BotNetworkMachineRef,
    botKind: 'logistic_robot' | 'construction_robot'
  ): number {
    const avail = Math.floor(rp.inputBuffer[botKind] ?? 0);
    if (avail < 1) return -1;
    const slot = this.findFreeSlot();
    if (slot < 0) return -1;
    rp.inputBuffer[botKind] = avail - 1;
    if ((rp.inputBuffer[botKind] ?? 0) <= 0) delete rp.inputBuffer[botKind];
    this.botType[slot] = botKind === 'construction_robot' ? BOT_TYPE_CONSTRUCTION : BOT_TYPE_LOGISTIC;
    this.posX[slot] = rp.gx;
    this.posZ[slot] = rp.gz;
    this.energyMj[slot] = 1.5;
    this.homeRoboportId[slot] = rp.id;
    return slot;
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

  private dispatchLogisticTasks(): void {
    // 1. Fulfill Requester & Buffer chest requests
    for (let i = 0; i < this.chestsScratch.length; i++) {
      const dst = this.chestsScratch[i];
      if (dst.variantItemId !== 'requester_chest' && dst.variantItemId !== 'buffer_chest') continue;
      const requests = dst.logisticConfig?.requests;
      if (!requests || requests.length === 0) continue;

      const rp = this.isInAnyRoboportRadius(dst.gx, dst.gz, CAPYTORIO_ROBOPORT_LOGISTIC_RADIUS);
      if (!rp || Math.floor(rp.inputBuffer.logistic_robot ?? 0) < 1) continue;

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

        const slot = this.checkoutBotFromRoboport(rp, 'logistic_robot');
        if (slot < 0) return;
        this.botState[slot] = BOT_STATE_TO_PICKUP;
        this.taskKind[slot] = 'logistic';
        this.sourceMachineId[slot] = src.id;
        this.targetMachineId[slot] = dst.id;
        this.carryItem[slot] = req.item;
        this.carryCount[slot] = Math.min(4, need);
        this.targetX[slot] = src.gx;
        this.targetZ[slot] = src.gz;
        break;
      }
    }

    // 2. Push Active Provider excess into Storage chests
    for (let i = 0; i < this.chestsScratch.length; i++) {
      const src = this.chestsScratch[i];
      if (src.variantItemId !== 'active_provider_chest') continue;
      const rp = this.isInAnyRoboportRadius(src.gx, src.gz, CAPYTORIO_ROBOPORT_LOGISTIC_RADIUS);
      if (!rp || Math.floor(rp.inputBuffer.logistic_robot ?? 0) < 1) continue;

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

      const slot = this.checkoutBotFromRoboport(rp, 'logistic_robot');
      if (slot < 0) return;
      this.botState[slot] = BOT_STATE_TO_PICKUP;
      this.taskKind[slot] = 'logistic';
      this.sourceMachineId[slot] = src.id;
      this.targetMachineId[slot] = storageDst.id;
      this.carryItem[slot] = firstItem;
      this.carryCount[slot] = Math.min(4, firstQty);
      this.targetX[slot] = src.gx;
      this.targetZ[slot] = src.gz;
    }
  }

  private dispatchConstructionTasks(machines: ReadonlyArray<BotNetworkMachineRef>): void {
    // 1. Build pending ghosts
    for (let g = this.pendingGhosts.length - 1; g >= 0; g--) {
      const ghost = this.pendingGhosts[g];
      const rp = this.isInAnyRoboportRadius(ghost.gx, ghost.gz, CAPYTORIO_ROBOPORT_CONSTRUCTION_RADIUS);
      if (!rp || Math.floor(rp.inputBuffer.construction_robot ?? 0) < 1) continue;
      const slot = this.checkoutBotFromRoboport(rp, 'construction_robot');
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

      const rp = this.isInAnyRoboportRadius(m.gx, m.gz, CAPYTORIO_ROBOPORT_CONSTRUCTION_RADIUS);
      if (!rp || Math.floor(rp.inputBuffer.construction_robot ?? 0) < 1) continue;
      const slot = this.checkoutBotFromRoboport(rp, 'construction_robot');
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
        m.markedUpgradeVariant = null;
      } else {
        this.taskKind[slot] = 'repair';
      }
    }
  }
}
