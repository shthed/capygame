import {
  CAPYTORIO_CHEST_ITEMS_PER_SLOT,
  CAPYTORIO_FUEL_PRIORITY_ORDER,
  RECIPE_BY_ID,
  TECH_BY_ID,
  canRecyclerAcceptOutputItem,
  doesRecipeMeetSurfaceConditions,
  getCapytorioBurnerFuelDurationSec,
  getCapytorioItemStackSize,
  getCapytorioLabSciencePackDrain,
  getCapytorioLegacyGeneratorFuelDurationSec,
  getCapytorioMachineBaseProductivity,
  getCapytorioRecyclerResultSlots,
  getCapytorioSmeltSpec,
  getDefaultAssemblerRecipeId,
  isCapytorioBurnerMachine,
  isCapytorioFluidId,
  isCapytorioMachineFuelBufferItem,
  isCapytorioResearchLab,
  isCapytorioStorageChest,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioRecipeId,
  type CapytorioRecipeSpec,
  type CapytorioTechId,
  type CapytorioTechSpec,
} from '../core/CapytorioData';
import { CAPYTORIO_DRILL_OUTPUT_CAP } from '../core/CapytorioSimConstants';
import { MAX_RECIPE_PRODUCTIVITY_BONUS } from '../core/CapytorioTechModifiers';
import {
  computeRecyclerSalvageOutputs,
  decodeQualityItemKey,
  encodeQualityItemKey,
  getCapytorioQualityInfo,
  normalizeCapytorioQuality,
  rollCapytorioQualityUpgrade,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import type { MachineFrontEjectCoords } from '../core/CapytorioLogisticsMath';
import type { CapytorioFluidNetwork } from '../networks/CapytorioFluidNetwork';
import type { CapytorioStatsHistory } from '../networks/CapytorioStatsHistory';
import type { CapytorioSurfaceProperties } from './CapytorioSurfaceState';
import type { CapytorioSpoilageSystem } from './CapytorioSpoilageSystem';
import type { CapytorioBioWorldSettings } from '../../types';
import type { CapytorioDogMinerSystem } from '../bio/CapytorioDogMinerSystem';
import type { CapytorioLavaWorldKernelHandle } from '../planets/CapytorioPlanetContracts';
import type {
  CapytorioOrbitalLogisticsHandle,
  CapytorioTriggerEventType,
  CapytorioTriggerTechsHandle,
} from '../space/CapytorioSpaceContracts';
import type {
  CapytorioMachine,
  CapytorioModuleModifiers,
  CapytorioStepCallbacks,
} from './CapytorioFactoryEngine';

const URANIUM_ACID_REQ: readonly { fluid: CapytorioFluidId; amount: number }[] = Object.freeze([
  Object.freeze({ fluid: 'sulfuric_acid' as CapytorioFluidId, amount: 1 }),
]);

const _moduleModScratch: CapytorioModuleModifiers = {
  speedMult: 1,
  powerMult: 1,
  prodBonus: 0,
  qualityBonus: 0,
};

const _decodeKeyScratch: { itemId: CapytorioItemId; quality: CapytorioQualityId } = {
  itemId: '' as CapytorioItemId,
  quality: 'normal',
};

function hasTechScienceCost(tech: CapytorioTechSpec): boolean {
  const cost = tech.cost;
  for (const k in cost) {
    if (Object.prototype.hasOwnProperty.call(cost, k) && (cost[k as CapytorioItemId] ?? 0) > 0) {
      return true;
    }
  }
  return false;
}

export interface CapytorioProductionStepHost {
  readonly activeTechId: CapytorioTechId | null;
  readonly bioDogMinerSystem: CapytorioDogMinerSystem;
  readonly bioSettings: CapytorioBioWorldSettings;
  readonly boundNextSimRandom: () => number;
  readonly demoOreOverrides: Map<string, { resource: CapytorioItemId; initialAmount: number }>;
  readonly drillPickScratch: { gx: number; gz: number; resource: CapytorioItemId | null };
  readonly fluidNetwork: CapytorioFluidNetwork;
  readonly freeBuildMode: boolean;
  readonly lavaWorldKernel: CapytorioLavaWorldKernelHandle | null;
  readonly orbitalLogistics: CapytorioOrbitalLogisticsHandle | null;
  readonly oreFieldRevision: number;
  readonly samplePumpjackFluidFn: (gx: number, gz: number) => CapytorioFluidId | null;
  score: number;
  readonly spoilageSystem: CapytorioSpoilageSystem;
  readonly statsHistory: CapytorioStatsHistory;
  readonly surfaceProperties: CapytorioSurfaceProperties;
  readonly techDelivered: Partial<Record<CapytorioItemId, number>>;
  totalProduced: number;
  readonly triggerTechs: CapytorioTriggerTechsHandle | null;
  canRecipeAcceptQuality(recipeId: CapytorioRecipeId | undefined): boolean;
  checkAndCompleteActiveTech(callbacks?: CapytorioStepCallbacks): void;
  computeMachineModuleModifiers(
    m: CapytorioMachine,
    out?: CapytorioModuleModifiers
  ): CapytorioModuleModifiers;
  countMapValues(rec: Partial<Record<CapytorioItemId, number>>): number;
  depleteOreAt(gx: number, gz: number, amount: number): CapytorioItemId | null;
  emitTriggerEventFast(
    type: CapytorioTriggerEventType,
    targetId: string,
    count: number,
    callbacks?: CapytorioStepCallbacks
  ): void;
  getEffectiveTechCostMultiplier(tech: CapytorioTechSpec): number;
  getLabProductivityBonusFraction(): number;
  getMachineAt(gx: number, gz: number): CapytorioMachine | undefined;
  getMachineFootprint(m: CapytorioMachine): { width: number; height: number };
  getMachineFrontEjectTileScratch(m: CapytorioMachine): MachineFrontEjectCoords;
  getRecipeProductivityBonus(recipeId: string): number;
  isMachineSmeltRecipeAllowed(m: CapytorioMachine, item: CapytorioItemId): boolean;
  isSausageDogMinerVariant(variantId: string | undefined, quality?: CapytorioQualityId): boolean;
  nextSimRandom(): number;
  pickNextOreTileForDrill(
    m: CapytorioMachine,
    fpWidth: number,
    fpHeight: number,
    out: { gx: number; gz: number; resource: CapytorioItemId | null }
  ): boolean;
  recordLabSciencePackProvided(itemId: CapytorioItemId): void;
  rollDeepDigOreQuality(
    depth01: number,
    dogQuality: CapytorioQualityId,
    qualityBonus: number,
    enabled: boolean,
    roll01: number
  ): CapytorioQualityId;
  tryAcceptItemIntoTarget(
    target: CapytorioMachine,
    item: CapytorioItemId,
    dropFromGx: number,
    dropFromGz: number,
    preferredLane?: 0 | 1,
    carryoverProgress?: number,
    isInserterDrop?: boolean,
    stackCount?: number,
    spoilage01?: number,
    initialSideRemainM?: number
  ): boolean;
}

export class CapytorioProductionStepper {
  constructor(private readonly host: CapytorioProductionStepHost) {}

  public getFurnaceOutputCap(
    m: CapytorioMachine,
    resultItemId?: CapytorioItemId,
    resultCount: number = 1
  ): number {
    if (resultItemId) {
      return Math.max(getCapytorioItemStackSize(resultItemId), Math.max(1, resultCount));
    }
    for (const k in m.outputBuffer) {
      if ((m.outputBuffer[k] ?? 0) > 0) {
        return getCapytorioItemStackSize(k);
      }
    }
    for (const k in m.inputBuffer) {
      if ((m.inputBuffer[k] ?? 0) <= 0) continue;
      if (isCapytorioBurnerMachine(m) && isCapytorioMachineFuelBufferItem(m, k)) continue;
      const baseId = decodeQualityItemKey(k, _decodeKeyScratch).itemId;
      const spec = getCapytorioSmeltSpec(baseId);
      if (spec) {
        return getCapytorioItemStackSize(spec.result);
      }
    }
    return CAPYTORIO_CHEST_ITEMS_PER_SLOT;
  }

  public hasRecyclerOutputRoom(
    m: CapytorioMachine,
    recycleBaseItemId?: CapytorioItemId,
    recycleQuality: CapytorioQualityId = 'normal'
  ): boolean {
    if (m.pendingRecyclerSalvage && m.pendingRecyclerSalvage.length > 0) {
      return false;
    }
    const maxSlots = getCapytorioRecyclerResultSlots();
    let usedSlots = 0;
    for (const k in m.outputBuffer) {
      const qty = m.outputBuffer[k] ?? 0;
      if (qty <= 0) continue;
      const stackSize = getCapytorioItemStackSize(k);
      if (qty >= stackSize) {
        return false;
      }
      usedSlots += Math.ceil(qty / stackSize);
    }
    if (usedSlots > maxSlots) {
      return false;
    }
    if (usedSlots >= maxSlots) {
      // When all 12 result slots are occupied, allow continuing only if every expected output
      // at the input's quality tier already has a partial stack in outputBuffer.
      if (!recycleBaseItemId) {
        return false;
      }
      const recRecipe = RECIPE_BY_ID.get(`${recycleBaseItemId}_recycling`);
      if (recRecipe && recRecipe.solidResults && recRecipe.solidResults.length > 0) {
        for (let i = 0; i < recRecipe.solidResults.length; i++) {
          const outKey = encodeQualityItemKey(recRecipe.solidResults[i].item, recycleQuality);
          if ((m.outputBuffer[outKey] ?? 0) <= 0) {
            return false;
          }
        }
        return true;
      }
      const baseRec = RECIPE_BY_ID.get(recycleBaseItemId);
      if (baseRec && baseRec.ingredients.length > 0) {
        for (let i = 0; i < baseRec.ingredients.length; i++) {
          const outKey = encodeQualityItemKey(baseRec.ingredients[i].item, recycleQuality);
          if ((m.outputBuffer[outKey] ?? 0) <= 0) {
            return false;
          }
        }
      } else {
        const selfKey = encodeQualityItemKey(recycleBaseItemId, recycleQuality);
        if ((m.outputBuffer[selfKey] ?? 0) <= 0) {
          return false;
        }
      }
    }
    return true;
  }

  private emitRecyclerSalvageUnit(
    m: CapytorioMachine,
    item: CapytorioItemId,
    quality: CapytorioQualityId,
    count: number,
    recycleFreshness01: number,
    callbacks?: CapytorioStepCallbacks
  ): number {
    if (count <= 0) return 0;
    const outKey = encodeQualityItemKey(item, quality);
    let fitCount = 0;
    if (canRecyclerAcceptOutputItem(m.outputBuffer, outKey, count)) {
      fitCount = count;
    } else if (canRecyclerAcceptOutputItem(m.outputBuffer, outKey, 1)) {
      const curQty = Math.max(0, Math.floor(m.outputBuffer[outKey] ?? 0));
      const stackSize = getCapytorioItemStackSize(outKey);
      fitCount = Math.max(0, Math.min(count, stackSize - curQty));
    }
    if (fitCount <= 0) return 0;
    const prevOut = m.outputBuffer[outKey] ?? 0;
    m.outputBuffer[outKey] = prevOut + fitCount;
    if (this.host.spoilageSystem.isItemSpoilable(outKey)) {
      this.host.spoilageSystem.blendMachineOutputFreshness(
        m.id,
        outKey,
        prevOut,
        fitCount,
        recycleFreshness01
      );
    }
    this.host.totalProduced += fitCount;
    this.host.statsHistory.recordItemProduced(item, fitCount);
    this.host.emitTriggerEventFast('craft-item', item, fitCount, callbacks);
    return fitCount;
  }

  private drainPendingRecyclerSalvage(
    m: CapytorioMachine,
    callbacks?: CapytorioStepCallbacks
  ): boolean {
    const pending = m.pendingRecyclerSalvage;
    if (!pending || pending.length === 0) return true;
    for (let i = 0; i < pending.length; ) {
      const entry = pending[i];
      const emitted = this.emitRecyclerSalvageUnit(
        m,
        entry.item,
        entry.quality,
        entry.count,
        1.0,
        callbacks
      );
      if (emitted >= entry.count) {
        pending.splice(i, 1);
      } else {
        if (emitted > 0) {
          entry.count -= emitted;
        }
        i++;
      }
    }
    if (pending.length === 0) {
      m.pendingRecyclerSalvage = undefined;
      return true;
    }
    return false;
  }

  public isRecyclerOutputAtStackCap(m: CapytorioMachine): boolean {
    if (m.pendingRecyclerSalvage && m.pendingRecyclerSalvage.length > 0) {
      return true;
    }
    const maxSlots = getCapytorioRecyclerResultSlots();
    let usedSlots = 0;
    for (const k in m.outputBuffer) {
      const qty = m.outputBuffer[k] ?? 0;
      if (qty <= 0) continue;
      const stackSize = getCapytorioItemStackSize(k);
      if (qty >= stackSize) {
        return true;
      }
      usedSlots += Math.ceil(qty / stackSize);
    }
    return usedSlots > maxSlots;
  }

  private countBufferForBaseItem(
    buffer: Partial<Record<CapytorioItemId, number>>,
    baseItemId: CapytorioItemId
  ): number {
    let sum = 0;
    for (const k in buffer) {
      const qty = buffer[k] ?? 0;
      if (qty <= 0) continue;
      if (k === baseItemId || decodeQualityItemKey(k, _decodeKeyScratch).itemId === baseItemId) {
        sum += qty;
      }
    }
    return sum;
  }

  public hasAssemblerSolidOutputRoom(m: CapytorioMachine, rec: CapytorioRecipeSpec): boolean {
    if (rec.solidResults && rec.solidResults.length > 0) {
      for (let i = 0; i < rec.solidResults.length; i++) {
        const sr = rec.solidResults[i];
        if (sr.count <= 0) continue;
        const cap = Math.max(getCapytorioItemStackSize(sr.item), sr.count);
        if (this.countBufferForBaseItem(m.outputBuffer, sr.item) + sr.count > cap) {
          return false;
        }
      }
      return true;
    }
    if (!isCapytorioFluidId(rec.result)) {
      const batch = Math.max(1, rec.resultCount);
      const cap = Math.max(getCapytorioItemStackSize(rec.result), batch);
      return this.host.countMapValues(m.outputBuffer) + batch <= cap;
    }
    return true;
  }


  private emitAssemblerSolidOutputs(
    m: CapytorioMachine,
    rec: CapytorioRecipeSpec,
    isManagedSilo: boolean,
    reqQuality: CapytorioQualityId,
    effectiveQualityBonus: number,
    maxUnlockedQuality: CapytorioQualityId,
    craftedFreshness01: number,
    isBonus: boolean,
    callbacks?: CapytorioStepCallbacks
  ): number {
    if (isManagedSilo && this.host.orbitalLogistics) {
      this.host.orbitalLogistics.onSiloRocketPartCrafted(m, rec.resultCount);
      this.host.statsHistory.recordItemProduced('rocket_part', rec.resultCount);
      if (!isBonus) {
        callbacks?.onMilestoneItem?.('rocket_part', rec.resultCount);
      }
      this.host.emitTriggerEventFast('craft-item', 'rocket_part', rec.resultCount, callbacks);
      return rec.resultCount;
    }
    let emitted = 0;
    if (rec.solidResults && rec.solidResults.length > 0) {
      const sharedRoll = this.host.nextSimRandom();
      for (let sr = 0; sr < rec.solidResults.length; sr++) {
        const res = rec.solidResults[sr];
        if (res.count <= 0) continue;
        let hit = true;
        if (
          typeof res.sharedProbabilityMin === 'number' &&
          typeof res.sharedProbabilityMax === 'number'
        ) {
          hit = sharedRoll >= res.sharedProbabilityMin && sharedRoll < res.sharedProbabilityMax;
        } else if (typeof res.probability === 'number' && res.probability < 1) {
          hit = this.host.nextSimRandom() < res.probability;
        }
        if (!hit) continue;
        const outQ =
          effectiveQualityBonus > 0
            ? rollCapytorioQualityUpgrade(
                reqQuality,
                effectiveQualityBonus,
                maxUnlockedQuality,
                this.host.boundNextSimRandom
              )
            : reqQuality;
        const outKey = encodeQualityItemKey(res.item, outQ);
        const prevOut = m.outputBuffer[outKey] ?? 0;
        m.outputBuffer[outKey] = prevOut + res.count;
        if (this.host.spoilageSystem.isItemSpoilable(outKey)) {
          this.host.spoilageSystem.blendMachineOutputFreshness(
            m.id,
            outKey,
            prevOut,
            res.count,
            craftedFreshness01
          );
        }
        this.host.statsHistory.recordItemProduced(res.item, res.count);
        emitted += res.count;
        if (!isBonus) {
          callbacks?.onMilestoneItem?.(res.item, res.count);
        }
        this.host.emitTriggerEventFast('craft-item', res.item, res.count, callbacks);
      }
    } else if (!isCapytorioFluidId(rec.result)) {
      const outQ =
        effectiveQualityBonus > 0
          ? rollCapytorioQualityUpgrade(
              reqQuality,
              effectiveQualityBonus,
              maxUnlockedQuality,
              this.host.boundNextSimRandom
            )
          : reqQuality;
      const outKey = encodeQualityItemKey(rec.result, outQ);
      const prevOut = m.outputBuffer[outKey] ?? 0;
      m.outputBuffer[outKey] = prevOut + rec.resultCount;
      if (this.host.spoilageSystem.isItemSpoilable(outKey)) {
        this.host.spoilageSystem.blendMachineOutputFreshness(
          m.id,
          outKey,
          prevOut,
          rec.resultCount,
          craftedFreshness01
        );
      }
      this.host.statsHistory.recordItemProduced(rec.result, rec.resultCount);
      emitted += rec.resultCount;
      if (!isBonus) {
        callbacks?.onMilestoneItem?.(rec.result, rec.resultCount);
      }
      this.host.emitTriggerEventFast('craft-item', rec.result, rec.resultCount, callbacks);
    }
    return emitted;
  }


  public ensureBurnerIgnited(m: CapytorioMachine): boolean {
    if (m.fuelTimer > 0) return true;
    if (m.variantItemId === 'heat_exchanger') return false;
    const isBurner = isCapytorioBurnerMachine(m);
    for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
      const fuelId = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
      if (!isCapytorioMachineFuelBufferItem(m, fuelId)) continue;
      const cur = m.inputBuffer[fuelId] ?? 0;
      if (cur > 0) {
        if (cur <= 1) delete m.inputBuffer[fuelId];
        else m.inputBuffer[fuelId] = cur - 1;
        this.host.statsHistory.recordItemConsumed(fuelId, 1);
        m.fuelTimer = isBurner
          ? getCapytorioBurnerFuelDurationSec(fuelId, m)
          : getCapytorioLegacyGeneratorFuelDurationSec(fuelId);
        return true;
      }
    }
    return false;
  }

  /**
   * Consumes burner fuel only while a burner machine is actively working (idle burners pause burn).
   */
  public consumeBurnerFuelForActiveStep(
    m: CapytorioMachine,
    dt: number,
    loadScale: number = 1.0
  ): boolean {
    if (!this.ensureBurnerIgnited(m)) return false;
    if (loadScale > 0) {
      m.fuelTimer = Math.max(0, m.fuelTimer - dt * loadScale);
    }
    return true;
  }


  public stepDrillMachine(
    m: CapytorioMachine,
    clampedDt: number,
    craftRate: number,
    mPower: number,
    mTierMult: number,
    miningProdBonus: number,
    maxUnlockedQuality: CapytorioQualityId,
    topoRev: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
        if (m.variantItemId === 'offshore_pump' || m.variantItemId === 'pumpjack') {
          // Offshore pumps (Water) and Pumpjacks (Crude oil / Lithium brine / Sulfuric acid / Fluorine)
          // output directly into their connected fluid segments
          const pumpCircuitOk = m.variantItemId !== 'pumpjack' || m.circuitEnabled !== false;
          if (pumpCircuitOk && (m.variantItemId === 'offshore_pump' || mPower > 0)) {
            const nextProg = m.craftProgress + clampedDt * 0.5;
            if (nextProg >= 1) {
              m.craftProgress = nextProg % 1;
              if (m.variantItemId === 'pumpjack' && this.host.triggerTechs) {
                const geyserFluid = this.host.samplePumpjackFluidFn(m.gx, m.gz);
                if (geyserFluid) {
                  this.host.emitTriggerEventFast('mine-entity', geyserFluid, 1, callbacks);
                }
              }
            } else {
              m.craftProgress = nextProg;
            }
          } else {
            m.craftProgress = 0;
          }
        } else {
          const currentOreFieldSig = (this.host.oreFieldRevision * 131071) + (this.host.demoOreOverrides.size * 1021);
          if (m._simTopoRev !== topoRev || m._cachedOreFieldRev !== currentOreFieldSig) {
            if (!m._cachedOreScanned || m._cachedOreFieldRev !== currentOreFieldSig) {
              const fp = this.host.getMachineFootprint(m);
              const pick = this.host.drillPickScratch;
              const found = this.host.pickNextOreTileForDrill(m, fp.width, fp.height, pick);
              m._cachedOreResource = found ? pick.resource : null;
              m._cachedOreGx = found ? pick.gx : 0;
              m._cachedOreGz = found ? pick.gz : 0;
              m._cachedOreScanned = true;
              m._cachedOreFieldRev = currentOreFieldSig;
            }
            const eject = this.host.getMachineFrontEjectTileScratch(m);
            m._cachedEjectTarget = this.host.getMachineAt(eject.targetGx, eject.targetGz) ?? null;
            m._cachedEjectEdgeGx = eject.edgeGx;
            m._cachedEjectEdgeGz = eject.edgeGz;
            m._simTopoRev = topoRev;
          }
          const oreRes = m._cachedOreResource ?? null;
          m.depleted = !oreRes;
          const bufferedOut = this.host.countMapValues(m.outputBuffer);
          const circuitOk = m.circuitEnabled !== false;
          const canMineHardOre =
            !oreRes ||
            oreRes !== 'tungsten_ore' ||
            (this.host.lavaWorldKernel
              ? this.host.lavaWorldKernel.canDrillMineResource(m.variantItemId, oreRes)
              : m.variantItemId === 'big_mining_drill');
          const needsAcid =
            oreRes === 'uranium_ore' &&
            (m.variantItemId === 'electric_mining_drill' ||
              m.variantItemId === 'big_mining_drill');
          const hasAcid =
            !needsAcid ||
            this.host.fluidNetwork.hasMachineFluidIngredients(m.id, URANIUM_ACID_REQ);
          if (oreRes && canMineHardOre && circuitOk && hasAcid && bufferedOut < CAPYTORIO_DRILL_OUTPUT_CAP) {
            const isBurnerDrill = isCapytorioBurnerMachine(m);
            const hasEnergy = isBurnerDrill
              ? this.consumeBurnerFuelForActiveStep(m, clampedDt)
              : mPower > 0;
            if (hasEnergy) {
              const mods = this.host.computeMachineModuleModifiers(m, _moduleModScratch);
              m.craftProgress += (clampedDt * craftRate * mTierMult * mods.speedMult) / 2.2;
              if (m.craftProgress >= 1.0) {
                m.craftProgress -= 1.0;
                if (needsAcid) {
                  this.host.fluidNetwork.consumeMachineFluidIngredients(
                    m.id,
                    URANIUM_ACID_REQ
                  );
                }
                const drillDrainFactor = this.host.lavaWorldKernel
                  ? this.host.lavaWorldKernel.getDrillResourceDrainMultiplier(m.variantItemId)
                  : m.variantItemId === 'big_mining_drill'
                    ? 0.5
                    : 1.0;
                const drainMult =
                  getCapytorioQualityInfo(m.quality).miningDrillDrainMultiplier * drillDrainFactor;
                const shouldDeplete = drainMult >= 0.999 || this.host.nextSimRandom() < drainMult;
                let mined = shouldDeplete
                  ? this.host.depleteOreAt(m._cachedOreGx!, m._cachedOreGz!, 1)
                  : oreRes;
                if (!mined) {
                  // Neighboring miner may have finished that tile — immediately re-pick across extended + area
                  const fp = this.host.getMachineFootprint(m);
                  const repick = this.host.drillPickScratch;
                  if (this.host.pickNextOreTileForDrill(m, fp.width, fp.height, repick) && repick.resource) {
                    m._cachedOreResource = repick.resource;
                    m._cachedOreGx = repick.gx;
                    m._cachedOreGz = repick.gz;
                    mined = shouldDeplete ? this.host.depleteOreAt(repick.gx, repick.gz, 1) : repick.resource;
                  } else {
                    m._cachedOreResource = null;
                    m.depleted = true;
                  }
                }
                if (!mined) {
                  m._cachedOreScanned = false;
                  m._simTopoRev = -1;
                } else {
                  if (shouldDeplete) {
                    // Rotate target tile cleanly across footprint + outer + tiles so the ground lowers smoothly
                    const fp = this.host.getMachineFootprint(m);
                    const nextPick = this.host.drillPickScratch;
                    const hasMore = this.host.pickNextOreTileForDrill(m, fp.width, fp.height, nextPick);
                    m._cachedOreResource = hasMore ? nextPick.resource : null;
                    m._cachedOreGx = hasMore ? nextPick.gx : 0;
                    m._cachedOreGz = hasMore ? nextPick.gz : 0;
                    m.depleted = !hasMore;
                  }
                  const dogMinerWorker = this.host.isSausageDogMinerVariant(
                    m.variantItemId,
                    m.quality
                  )
                    ? this.host.bioDogMinerSystem.getAssignment(m.id)
                    : undefined;
                  let outQuality: CapytorioQualityId;
                  if (dogMinerWorker && this.host.bioSettings.deepDigQuality) {
                    dogMinerWorker.excavationDepth01 = Math.min(
                      1.0,
                      dogMinerWorker.excavationDepth01 + 0.008
                    );
                    outQuality = this.host.rollDeepDigOreQuality(
                      dogMinerWorker.excavationDepth01,
                      dogMinerWorker.dogQuality,
                      mods.qualityBonus,
                      true,
                      this.host.nextSimRandom()
                    );
                  } else {
                    outQuality =
                      mods.qualityBonus > 0
                        ? rollCapytorioQualityUpgrade(
                            'normal',
                            mods.qualityBonus,
                            maxUnlockedQuality,
                            this.host.boundNextSimRandom
                          )
                        : 'normal';
                  }
                  if (
                    dogMinerWorker &&
                    this.host.bioSettings.rippleOrePhysics &&
                    this.host.bioDogMinerSystem.spawnRippleOreChunk(m.id, mined, outQuality)
                  ) {
                    // Ore chunk physically rides dorsal ripples along the dog's back until it reaches the butt belt!
                    this.host.emitTriggerEventFast('mine-entity', mined, 1, callbacks);
                  } else {
                    const outKey = encodeQualityItemKey(mined, outQuality);
                    m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + 1;
                    this.host.totalProduced += 1;
                    this.host.statsHistory.recordItemProduced(mined, 1);
                    this.host.score += 1;
                    this.host.emitTriggerEventFast('mine-entity', mined, 1, callbacks);
                  }
                  m.productivityProgress += miningProdBonus + mods.prodBonus;
                  if (m.productivityProgress >= 1.0) {
                    if (this.host.countMapValues(m.outputBuffer) + 1 <= CAPYTORIO_DRILL_OUTPUT_CAP) {
                      m.productivityProgress -= 1.0;
                      const prodQuality =
                        mods.qualityBonus > 0
                          ? rollCapytorioQualityUpgrade(
                              'normal',
                              mods.qualityBonus,
                              maxUnlockedQuality,
                              this.host.boundNextSimRandom
                            )
                          : 'normal';
                      const prodKey = encodeQualityItemKey(mined, prodQuality);
                      m.outputBuffer[prodKey] = (m.outputBuffer[prodKey] ?? 0) + 1;
                      this.host.totalProduced += 1;
                      this.host.statsHistory.recordItemProduced(mined, 1);
                      this.host.emitTriggerEventFast('mine-entity', mined, 1, callbacks);
                    } else {
                      m.productivityProgress = Math.min(m.productivityProgress, 1.0);
                    }
                  }
                }
                if (this.host.countMapValues(m.outputBuffer) >= CAPYTORIO_DRILL_OUTPUT_CAP) {
                  m.craftProgress = 0;
                }
              }
            }
          } else {
            m.craftProgress = 0;
          }
          const ejectTarget = m._cachedEjectTarget;
          if (ejectTarget) {
            const edgeGx = m._cachedEjectEdgeGx!;
            const edgeGz = m._cachedEjectEdgeGz!;
            for (const k in m.outputBuffer) {
              const id = k as CapytorioItemId;
              if (
                (m.outputBuffer[id] ?? 0) > 0 &&
                this.host.tryAcceptItemIntoTarget(ejectTarget, id, edgeGx, edgeGz)
              ) {
                m.outputBuffer[id] = (m.outputBuffer[id] ?? 1) - 1;
                if (m.outputBuffer[id]! <= 0) delete m.outputBuffer[id];
                break;
              }
            }
          }
        }
  }

  public stepFurnaceMachine(
    m: CapytorioMachine,
    clampedDt: number,
    craftRate: number,
    mPower: number,
    mTierMult: number,
    prodBonus: number,
    maxUnlockedQuality: CapytorioQualityId,
    topoRev: number,
    callbacks?: CapytorioStepCallbacks
  ): boolean {
        const circuitOk = m.circuitEnabled !== false;
        if (m.variantItemId === 'recycler') {
          if (m.pendingRecyclerSalvage && m.pendingRecyclerSalvage.length > 0) {
            if (!this.drainPendingRecyclerSalvage(m, callbacks)) {
              m.craftProgress = 0;
              return true;
            }
          }
          let recycleKey: CapytorioItemId | null = null;
          for (const k in m.inputBuffer) {
            const id = k as CapytorioItemId;
            if (
              (m.inputBuffer[id] ?? 0) >= 1 &&
              !isCapytorioFluidId(decodeQualityItemKey(id, _decodeKeyScratch).itemId)
            ) {
              recycleKey = id;
              break;
            }
          }
          const decodedRecycle = recycleKey
            ? decodeQualityItemKey(recycleKey, _decodeKeyScratch)
            : null;
          const recycleBaseId = decodedRecycle?.itemId;
          const recycleQuality = decodedRecycle?.quality ?? 'normal';
          if (
            recycleKey &&
            circuitOk &&
            this.hasRecyclerOutputRoom(m, recycleBaseId, recycleQuality) &&
            mPower > 0
          ) {
            const mods = this.host.computeMachineModuleModifiers(m, _moduleModScratch);
            const decodedIn = decodeQualityItemKey(recycleKey, _decodeKeyScratch);
            const baseRec = RECIPE_BY_ID.get(decodedIn.itemId);
            const recycleSec = Math.max(0.25, (baseRec?.craftTimeSec ?? 1.0) / 8);
            m.craftProgress += (clampedDt * craftRate * 0.5 * mods.speedMult) / recycleSec;
            if (m.craftProgress >= 1.0) {
              m.craftProgress -= 1.0;
              const recycleFreshness01 = this.host.spoilageSystem.isItemSpoilable(recycleKey)
                ? this.host.spoilageSystem.getMachineInputFreshness01(m.id, recycleKey)
                : 1.0;
              m.inputBuffer[recycleKey] = (m.inputBuffer[recycleKey] ?? 1) - 1;
              if (m.inputBuffer[recycleKey]! <= 0) delete m.inputBuffer[recycleKey];
              this.host.statsHistory.recordItemConsumed(decodedIn.itemId, 1);
              const salvage = computeRecyclerSalvageOutputs(
                decodedIn.itemId,
                decodedIn.quality,
                mods.qualityBonus,
                maxUnlockedQuality,
                this.host.boundNextSimRandom
              );
              for (let si = 0; si < salvage.length; si++) {
                const sOut = salvage[si];
                const emitted = this.emitRecyclerSalvageUnit(
                  m,
                  sOut.item,
                  sOut.quality,
                  sOut.count,
                  recycleFreshness01,
                  callbacks
                );
                const rem = sOut.count - emitted;
                if (rem > 0) {
                  if (!m.pendingRecyclerSalvage) {
                    m.pendingRecyclerSalvage = [];
                  }
                  m.pendingRecyclerSalvage.push({
                    item: sOut.item,
                    count: rem,
                    quality: sOut.quality,
                  });
                }
              }
              if (
                (m.inputBuffer[recycleKey] ?? 0) < 1 ||
                !this.hasRecyclerOutputRoom(m, decodedIn.itemId, decodedIn.quality)
              ) {
                m.craftProgress = 0;
              }
            }
          } else {
            m.craftProgress = 0;
          }
        } else {
          let activeInput: CapytorioItemId | null = null;
          let activeInputQuality: CapytorioQualityId = 'normal';
          let smeltSpec: { recipeId: CapytorioRecipeId; result: CapytorioItemId; inputCount: number } | undefined;
          for (const k in m.inputBuffer) {
            const id = k as CapytorioItemId;
            const decoded = decodeQualityItemKey(id, _decodeKeyScratch);
            const spec = getCapytorioSmeltSpec(decoded.itemId);
            if (spec && this.host.isMachineSmeltRecipeAllowed(m, spec.recipeId) && (m.inputBuffer[id] ?? 0) >= spec.inputCount) {
              activeInput = id;
              activeInputQuality = decoded.quality;
              smeltSpec = spec;
              break;
            }
          }
          const rec = activeInput && smeltSpec ? RECIPE_BY_ID.get(smeltSpec.recipeId) : undefined;
          const resultCount = rec?.resultCount ?? 1;
          const outCount = this.host.countMapValues(m.outputBuffer);
          const furnaceOutCap = this.getFurnaceOutputCap(m, smeltSpec?.result, resultCount);
          if (activeInput && smeltSpec && circuitOk && outCount + resultCount <= furnaceOutCap) {
            const isBurnerFurnace = isCapytorioBurnerMachine(m);
            const hasEnergy = isBurnerFurnace
              ? this.consumeBurnerFuelForActiveStep(m, clampedDt)
              : mPower > 0;
            if (hasEnergy) {
              const craftSec = rec?.craftTimeSec ?? 1.6;
              const mods = this.host.computeMachineModuleModifiers(m, _moduleModScratch);
              m.craftProgress += (clampedDt * craftRate * mTierMult * mods.speedMult) / craftSec;
              if (m.craftProgress >= 1.0) {
                m.craftProgress -= 1.0;
                m.inputBuffer[activeInput] = (m.inputBuffer[activeInput] ?? smeltSpec.inputCount) - smeltSpec.inputCount;
                if (m.inputBuffer[activeInput]! <= 0) delete m.inputBuffer[activeInput];
                this.host.statsHistory.recordItemConsumed(
                  decodeQualityItemKey(activeInput, _decodeKeyScratch).itemId,
                  smeltSpec.inputCount
                );
                const outQuality =
                  mods.qualityBonus > 0
                    ? rollCapytorioQualityUpgrade(
                        activeInputQuality,
                        mods.qualityBonus,
                        maxUnlockedQuality,
                        this.host.boundNextSimRandom
                      )
                    : activeInputQuality;
                const outKey = encodeQualityItemKey(smeltSpec.result, outQuality);
                m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + resultCount;
                this.host.totalProduced += resultCount;
                this.host.statsHistory.recordItemProduced(smeltSpec.result, resultCount);
                this.host.score += 3 * resultCount;
                this.host.emitTriggerEventFast('craft-item', smeltSpec.result, resultCount, callbacks);
                m.productivityProgress += prodBonus + mods.prodBonus;
                if (m.productivityProgress >= 1.0) {
                  if (this.host.countMapValues(m.outputBuffer) + resultCount <= furnaceOutCap) {
                    m.productivityProgress -= 1.0;
                    const prodQuality =
                      mods.qualityBonus > 0
                        ? rollCapytorioQualityUpgrade(
                            activeInputQuality,
                            mods.qualityBonus,
                            maxUnlockedQuality,
                            this.host.boundNextSimRandom
                          )
                        : activeInputQuality;
                    const prodKey = encodeQualityItemKey(smeltSpec.result, prodQuality);
                    m.outputBuffer[prodKey] = (m.outputBuffer[prodKey] ?? 0) + resultCount;
                    this.host.totalProduced += resultCount;
                    this.host.statsHistory.recordItemProduced(smeltSpec.result, resultCount);
                    this.host.emitTriggerEventFast('craft-item', smeltSpec.result, resultCount, callbacks);
                  } else {
                    m.productivityProgress = Math.min(m.productivityProgress, 1.0);
                  }
                }
                if (
                  this.host.countMapValues(m.outputBuffer) + resultCount > furnaceOutCap ||
                  (m.inputBuffer[activeInput] ?? 0) < smeltSpec.inputCount
                ) {
                  m.craftProgress = 0;
                }
              }
            }
          } else {
            m.craftProgress = 0;
          }
        }
        // Friendly auto-eject onto front-center belt or chest
        if (m._simTopoRev !== topoRev) {
          const eject = this.host.getMachineFrontEjectTileScratch(m);
          const candidate = this.host.getMachineAt(eject.targetGx, eject.targetGz);
          m._cachedEjectTarget =
            candidate &&
            (candidate.type === 'belt' ||
              candidate.type === 'splitter' ||
              isCapytorioStorageChest(candidate) ||
              candidate.type === 'tunnel')
              ? candidate
              : null;
          m._cachedEjectEdgeGx = eject.edgeGx;
          m._cachedEjectEdgeGz = eject.edgeGz;
          m._simTopoRev = topoRev;
        }
        const ejectTarget = m._cachedEjectTarget;
        if (ejectTarget) {
          const edgeGx = m._cachedEjectEdgeGx!;
          const edgeGz = m._cachedEjectEdgeGz!;
          for (const k in m.outputBuffer) {
            const id = k as CapytorioItemId;
            if (
              (m.outputBuffer[id] ?? 0) > 0 &&
              this.host.tryAcceptItemIntoTarget(ejectTarget, id, edgeGx, edgeGz)
            ) {
              m.outputBuffer[id] = (m.outputBuffer[id] ?? 1) - 1;
              if (m.outputBuffer[id]! <= 0) delete m.outputBuffer[id];
              break;
            }
          }
        }
    return false;
  }

  public stepAssemblerMachine(
    m: CapytorioMachine,
    clampedDt: number,
    craftRate: number,
    mPower: number,
    mTierMult: number,
    prodBonus: number,
    maxUnlockedQuality: CapytorioQualityId,
    callbacks?: CapytorioStepCallbacks
  ): void {
        m.circuitIsWorking = false;
        m.circuitRecipeFinishedPulse = false;
        const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
        const circuitOk = m.circuitEnabled !== false;
        const surfaceCondOk = rec ? doesRecipeMeetSurfaceConditions(rec, this.host.surfaceProperties) : false;
        const isManagedSilo =
          m.variantItemId === 'rocket_silo' &&
          rec?.id === 'rocket_part' &&
          this.host.orbitalLogistics !== null;
        const managedSiloState = isManagedSilo
          ? this.host.orbitalLogistics!.ensureSiloState(m)
          : null;
        const siloCanBuildPart =
          !isManagedSilo ||
          (managedSiloState !== null &&
            managedSiloState.phase === 'building' &&
            managedSiloState.rocketPartsBuilt < 50);

        if (rec && circuitOk && surfaceCondOk && siloCanBuildPart) {
          const reqQuality = m.recipeQuality ?? 'normal';
          let hasAll = true;
          for (let j = 0; j < rec.ingredients.length; j++) {
            const ing = rec.ingredients[j];
            const ingKey = encodeQualityItemKey(ing.item, reqQuality);
            if ((m.inputBuffer[ingKey] ?? 0) < ing.count) {
              hasAll = false;
              break;
            }
          }
          if (hasAll && rec.fluidIngredients && rec.fluidIngredients.length > 0) {
            hasAll = this.host.fluidNetwork.hasMachineFluidIngredients(m.id, rec.fluidIngredients);
          }

          const hasSolidResult =
            !isManagedSilo &&
            ((rec.solidResults && rec.solidResults.length > 0) || !isCapytorioFluidId(rec.result));
          const solidRoomOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
          const fluidRoomOk =
            !rec.fluidResults ||
            rec.fluidResults.length === 0 ||
            this.host.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);

          if (hasAll && solidRoomOk) {
            let biochamberFuelOk = true;
            if (m.variantItemId === 'biochamber' && !this.host.freeBuildMode) {
              if (m.fuelTimer <= 0) {
                let reqNutrIng = 0;
                if (reqQuality === 'normal') {
                  for (let j = 0; j < rec.ingredients.length; j++) {
                    if (rec.ingredients[j].item === 'nutrients') {
                      reqNutrIng += rec.ingredients[j].count;
                    }
                  }
                }
                const availNutr = m.inputBuffer.nutrients ?? 0;
                if (availNutr >= reqNutrIng + 1) {
                  if (availNutr <= 1) delete m.inputBuffer.nutrients;
                  else m.inputBuffer.nutrients = availNutr - 1;
                  m.fuelTimer = 4.0; // 2 MJ nutrient / 500 kW Biochamber draw = 4.0s
                } else {
                  biochamberFuelOk = false;
                }
              }
              if (biochamberFuelOk) {
                m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt);
              }
            }
            if (mPower > 0 && biochamberFuelOk) {
              const mods = this.host.computeMachineModuleModifiers(m, _moduleModScratch);
              const effectiveQualityBonus = this.host.canRecipeAcceptQuality(rec.id)
                ? mods.qualityBonus
                : 0;
              if (m.craftProgress < 1.0) {
                m.craftProgress +=
                  (clampedDt * craftRate * mTierMult * mods.speedMult) / rec.craftTimeSec;
                m.circuitIsWorking = true;
              }
              let craftsThisTick = 0;
              while (m.craftProgress >= 1.0 && craftsThisTick < 32) {
                const cycleSolidOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                const cycleFluidOk =
                  !rec.fluidResults ||
                  rec.fluidResults.length === 0 ||
                  this.host.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                let cycleInputsOk = true;
                if (craftsThisTick > 0) {
                  for (let j = 0; j < rec.ingredients.length; j++) {
                    const ing = rec.ingredients[j];
                    const ingKey = encodeQualityItemKey(ing.item, reqQuality);
                    if ((m.inputBuffer[ingKey] ?? 0) < ing.count) {
                      cycleInputsOk = false;
                      break;
                    }
                  }
                  if (cycleInputsOk && rec.fluidIngredients && rec.fluidIngredients.length > 0) {
                    cycleInputsOk = this.host.fluidNetwork.hasMachineFluidIngredients(
                      m.id,
                      rec.fluidIngredients
                    );
                  }
                }
                if (!cycleSolidOk || !cycleFluidOk || !cycleInputsOk) {
                  // Hold at 100% ("Output full") without consuming ingredients or voiding fluids/barrels
                  m.craftProgress = cycleInputsOk ? 1.0 : 0;
                  break;
                }
                craftsThisTick++;
                m.circuitIsWorking = true;
                m.circuitRecipeFinishedPulse = true;
                m.craftProgress -= 1.0;
                let stillHasAll = true;
                let spoilIngWeight = 0;
                let spoilIngFreshSum = 0;
                for (let j = 0; j < rec.ingredients.length; j++) {
                  const ing = rec.ingredients[j];
                  const ingKey = encodeQualityItemKey(ing.item, reqQuality);
                  if (!rec.resultIsAlwaysFresh && this.host.spoilageSystem.isItemSpoilable(ingKey)) {
                    const ingFresh = this.host.spoilageSystem.getMachineInputFreshness01(m.id, ingKey);
                    spoilIngWeight += ing.count;
                    spoilIngFreshSum += ing.count * ingFresh;
                  }
                  m.inputBuffer[ingKey] = (m.inputBuffer[ingKey] ?? ing.count) - ing.count;
                  if (m.inputBuffer[ingKey]! <= 0) delete m.inputBuffer[ingKey];
                  this.host.statsHistory.recordItemConsumed(ing.item, ing.count);
                  if ((m.inputBuffer[ingKey] ?? 0) < ing.count) {
                    stillHasAll = false;
                  }
                }
                const craftedFreshness01 =
                  !rec.resultIsAlwaysFresh && spoilIngWeight > 0
                    ? spoilIngFreshSum / spoilIngWeight
                    : 1.0;
                if (rec.fluidIngredients && rec.fluidIngredients.length > 0) {
                  this.host.fluidNetwork.consumeMachineFluidIngredients(m.id, rec.fluidIngredients);
                  if (stillHasAll) {
                    stillHasAll = this.host.fluidNetwork.hasMachineFluidIngredients(m.id, rec.fluidIngredients);
                  }
                }

                const emittedCount = this.emitAssemblerSolidOutputs(
                  m,
                  rec,
                  isManagedSilo,
                  reqQuality,
                  effectiveQualityBonus,
                  maxUnlockedQuality,
                  craftedFreshness01,
                  false,
                  callbacks
                );
                if (rec.fluidResults && rec.fluidResults.length > 0) {
                  this.host.fluidNetwork.emitMachineFluidResults(m.id, rec.fluidResults);
                  for (let fr = 0; fr < rec.fluidResults.length; fr++) {
                    this.host.emitTriggerEventFast(
                      'craft-fluid',
                      rec.fluidResults[fr].fluid,
                      rec.fluidResults[fr].amount,
                      callbacks
                    );
                  }
                }
                const counted = emittedCount > 0 ? emittedCount : rec.resultCount;
                this.host.totalProduced += counted;
                this.host.score += 6 * counted;

                if (rec.allowProductivity === true) {
                  const machineBaseProd = getCapytorioMachineBaseProductivity(m.variantItemId);
                  const recipeTechProd = this.host.getRecipeProductivityBonus(rec.id);
                  const totalRecipeProd = Math.min(
                    MAX_RECIPE_PRODUCTIVITY_BONUS,
                    prodBonus + mods.prodBonus + machineBaseProd + recipeTechProd
                  );
                  m.productivityProgress += totalRecipeProd;
                  while (m.productivityProgress >= 1.0) {
                    const bonusSolidOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                    const bonusFluidOk =
                      !rec.fluidResults ||
                      rec.fluidResults.length === 0 ||
                      this.host.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                    const bonusSiloOk =
                      !isManagedSilo || (managedSiloState !== null && managedSiloState.rocketPartsBuilt < 50);
                    if (bonusSolidOk && bonusFluidOk && bonusSiloOk) {
                      m.productivityProgress -= 1.0;
                      const bonusEmitted = this.emitAssemblerSolidOutputs(
                        m,
                        rec,
                        isManagedSilo,
                        reqQuality,
                        effectiveQualityBonus,
                        maxUnlockedQuality,
                        craftedFreshness01,
                        true,
                        callbacks
                      );
                      if (rec.fluidResults && rec.fluidResults.length > 0) {
                        this.host.fluidNetwork.emitMachineFluidResults(m.id, rec.fluidResults);
                        for (let fr = 0; fr < rec.fluidResults.length; fr++) {
                          this.host.emitTriggerEventFast(
                            'craft-fluid',
                            rec.fluidResults[fr].fluid,
                            rec.fluidResults[fr].amount,
                            callbacks
                          );
                        }
                      }
                      this.host.totalProduced += bonusEmitted > 0 ? bonusEmitted : rec.resultCount;
                    } else {
                      m.productivityProgress = Math.min(m.productivityProgress, 1.0);
                      break;
                    }
                  }
                } else {
                  m.productivityProgress = 0;
                }

                const nextSolidRoomOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                const nextFluidRoomOk =
                  !rec.fluidResults ||
                  rec.fluidResults.length === 0 ||
                  this.host.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                const nextSiloOk =
                  !isManagedSilo ||
                  (managedSiloState !== null &&
                    managedSiloState.phase === 'building' &&
                    managedSiloState.rocketPartsBuilt < 50);
                if (!nextSolidRoomOk || !nextFluidRoomOk || !stillHasAll || !nextSiloOk) {
                  m.craftProgress = 0;
                  break;
                }
              }
            }
          } else {
            m.craftProgress = 0;
          }
        } else {
          m.craftProgress = 0;
        }
        // Authentic Factorio behavior: Assembling machines never auto-eject solid outputs directly
        // into adjacent chests or belts — finished items stay in `m.outputBuffer` until extracted
        // by an Inserter (e.g., into a Passive provider chest, Iron chest, belt, or downstream machine).
  }

  public stepLabMachine(
    m: CapytorioMachine,
    clampedDt: number,
    craftRate: number,
    mPower: number,
    mTierMult: number,
    labSpeedMult: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
        if (mPower > 0 && this.host.activeTechId && isCapytorioResearchLab(m)) {
          const tech = TECH_BY_ID.get(this.host.activeTechId);
          if (tech && !tech.researchTrigger && hasTechScienceCost(tech)) {
            let consumedPack = false;
            const mods = this.host.computeMachineModuleModifiers(m, _moduleModScratch);
            const isBiolab = m.variantItemId === 'biolab';
            const biolabSpeedMult = isBiolab ? 2.0 : 1.0;
            const labQualityInfo = getCapytorioQualityInfo(m.quality);
            const labDrainMult =
              getCapytorioLabSciencePackDrain(m.variantItemId) *
              labQualityInfo.scienceDrainMultiplier;
            const labCostMult = this.host.getEffectiveTechCostMultiplier(tech);
            for (const sciId in tech.cost) {
              if (!Object.prototype.hasOwnProperty.call(tech.cost, sciId)) continue;
              const baseReq = tech.cost[sciId as CapytorioItemId] ?? 0;
              if (baseReq <= 0) continue;
              const reqCount = labCostMult > 1 ? Math.max(1, Math.round(baseReq * labCostMult)) : baseReq;
              const deliv = this.host.techDelivered[sciId] ?? 0;
              if (deliv >= reqCount) continue;

              let storedSciKey: CapytorioItemId | null = null;
              let storedPackQuality: CapytorioQualityId = 'normal';
              if ((m.inputBuffer[sciId] ?? 0) > 0) {
                storedSciKey = sciId;
              } else {
                const prefixLen = sciId.length;
                for (const rawKey in m.inputBuffer) {
                  if (!Object.prototype.hasOwnProperty.call(m.inputBuffer, rawKey)) continue;
                  if ((m.inputBuffer[rawKey] ?? 0) <= 0) continue;
                  if (
                    rawKey.length > prefixLen + 1 &&
                    rawKey.charCodeAt(prefixLen) === 64 &&
                    rawKey.startsWith(sciId)
                  ) {
                    storedSciKey = rawKey;
                    storedPackQuality = normalizeCapytorioQuality(rawKey.slice(prefixLen + 1));
                    break;
                  }
                }
              }

              if (storedSciKey) {
                const freshnessMult =
                  sciId === 'agricultural_science_pack'
                    ? this.host.spoilageSystem.getAgriculturalPackFreshness01(m.id, storedSciKey)
                    : 1.0;
                const researchProdMult = 1 + this.host.getLabProductivityBonusFraction() + mods.prodBonus;
                m.craftProgress +=
                  (clampedDt *
                    craftRate *
                    labSpeedMult *
                    biolabSpeedMult *
                    mods.speedMult *
                    freshnessMult *
                    researchProdMult) /
                  1.4;
                if (m.craftProgress >= 1.0) {
                  m.craftProgress -= 1.0;
                  const packDurability =
                    getCapytorioQualityInfo(storedPackQuality).sciencePackDurabilityMultiplier;
                  const effectivePackDrain = labDrainMult / packDurability;
                  const prevRem = m.scienceDrainByPack
                    ? (m.scienceDrainByPack[sciId] ?? 0)
                    : (m.scienceDrainRemainder ?? 0);
                  const nextDrain = prevRem + effectivePackDrain;
                  if (!m.scienceDrainByPack) m.scienceDrainByPack = {};
                  if (nextDrain >= 0.9999) {
                    const remAfter = Math.max(0, nextDrain - 1.0);
                    m.scienceDrainByPack[sciId] = remAfter;
                    m.scienceDrainRemainder = remAfter;
                    m.inputBuffer[storedSciKey] = (m.inputBuffer[storedSciKey] ?? 1) - 1;
                    if (m.inputBuffer[storedSciKey]! <= 0) delete m.inputBuffer[storedSciKey];
                    this.host.statsHistory.recordItemConsumed(sciId, 1);
                  } else {
                    m.scienceDrainByPack[sciId] = nextDrain;
                    m.scienceDrainRemainder = nextDrain;
                  }
                  this.host.techDelivered[sciId] = deliv + 1;
                  this.host.recordLabSciencePackProvided(sciId);
                  this.host.score += 25;
                  callbacks?.onMilestoneItem?.(sciId, 1);
                  consumedPack = true;
                }
                break;
              }
            }
            if (consumedPack) {
              this.host.checkAndCompleteActiveTech(callbacks);
            }
          }
        }
  }
}
