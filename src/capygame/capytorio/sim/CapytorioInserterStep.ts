import {
  CAPYTORIO_BELT_ITEMS_PER_LANE,
  CAPYTORIO_BELT_MAX_ITEMS_PER_TILE,
  isCapytorioModuleItem,
} from '../core/CapytorioSimConstants';
import {
  CAPYTORIO_CHEST_MAX_ITEMS,
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FUEL_PRIORITY_ORDER,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_TILE_SIZE,
  RECIPE_BY_ID,
  canBeeportAcceptItem,
  canChestAcceptItem,
  canRecyclerAcceptOutputItem,
  computeEffectiveChestItemCapacity,
  getCapytorioAgTowerInputRemainingCapacity,
  getCapytorioBeeportMaterialSlots,
  getCapytorioBeeportRobotSlots,
  getCapytorioBurntInventoryMaxCount,
  getCapytorioChestSlotCount,
  getCapytorioFuelInventoryMaxCount,
  getCapytorioFuelInventoryRemainingCapacity,
  getCapytorioInserterFuelRemainingCapacity,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  getCapytorioItemStackSize,
  getCapytorioItemWeightGrams,
  getCapytorioLabSciencePackRemainingCapacity,
  getCapytorioRocketPayloadWeightGrams,
  getCapytorioSmeltSpec,
  getCapytorioTurretAllowedAmmoIds,
  getCapytorioTurretAmmoSlotStackLimit,
  getCapytorioTurretInserterAmmoRemainingCapacity,
  getDefaultAssemblerRecipeId,
  isCapytorioAmmoTurretVariant,
  isCapytorioBurnerMachine,
  isCapytorioChemicalFuelItem,
  isCapytorioFluidId,
  isCapytorioFuelGenerator,
  isCapytorioMachineFuelBufferItem,
  isCapytorioResearchLab,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeBeltSideLoadZoneInto,
  computeInserterBeltDropLane,
  type BeltSideLoadZone,
  type SplitterPortCoords,
} from '../core/CapytorioLogisticsMath';
import { canBeltTileAcceptFrom } from '../core/CapytorioBeltConnectivity';
import {
  decodeQualityItemKey,
  encodeQualityItemKey,
  getCapytorioQualityInfo,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import {
  BELT_LANE_OFFSET_M,
  BELT_SIDE_GLIDE_SEAM_DIST_M,
  CAPYTORIO_BELT_HALF_ITEM_M,
  CAPYTORIO_BELT_ITEM_SPACING_M,
  applyBeltItemSideGlideToPose,
  evalBeltItemLocalPose,
  getBeltCurveShape,
  getBeltLaneArcMeters,
  getBeltLaneCapacity,
} from './CapytorioBeltTransportLine';
import {
  CapytorioSpoilageSystem,
  isSlotTrackedOutputContainer,
  type CapytorioSpoilageSlotExtractResult,
} from './CapytorioSpoilageSystem';
import type { SpatialHashGrid2D } from '../../engine/SpatialHashGrid2D';
import type { CapytorioBioWorldSettings } from '../../types';
import type {
  CapytorioCargoExtractResult,
  CapytorioParkedLocomotiveMatch,
  CapytorioParkedWagonMatch,
  CapytorioRailNetworkHandle,
} from '../rail/CapytorioRailContracts';
import type { CapytorioSausageDogSystemHandle } from '../dogs/CapytorioDogContracts';
import type { CapytorioOrbitalLogisticsHandle } from '../space/CapytorioSpaceContracts';
import type {
  CapytorioBeltCurveShape,
  CapytorioBeltItem,
  CapytorioFactoryEngine,
  CapytorioInserterSpoilPriority,
  CapytorioMachine,
  CapytorioSpilledItem,
  CapytorioStepCallbacks,
} from './CapytorioFactoryEngine';

const _inserterPoseScratch: [number, number, number] = [0, 0, 0];
const _decodeKeyScratch: { itemId: CapytorioItemId; quality: CapytorioQualityId } = {
  itemId: '' as CapytorioItemId,
  quality: 'normal',
};

/**
 * Unified zero-allocation hand-pickup & weighted freshness blender shared by all 7
 * inserter pickup sources (belt first/extra, machines/chests/silos/labs, cargo wagons,
 * landing pads, kennels, and spilled items).
 */
export function takeIntoHand(
  m: CapytorioMachine,
  itemKey: CapytorioItemId,
  takeCount: number,
  heldNow: number,
  isSpoilable: boolean,
  nextFreshness01: number | undefined
): number {
  if (heldNow > 0 && m.holdingItem === itemKey) {
    if (isSpoilable) {
      const prevF = m.holdingSpoilage01 ?? 1.0;
      const nextF = nextFreshness01 ?? 1.0;
      const nextTotal = heldNow + takeCount;
      m.holdingSpoilage01 = Math.max(
        0,
        Math.min(1, (prevF * heldNow + nextF * takeCount) / nextTotal)
      );
    }
    const nextHeld = heldNow + takeCount;
    m.inserterHeldCount = nextHeld;
    return nextHeld;
  }
  m.holdingItem = itemKey;
  m.inserterHeldCount = takeCount;
  m.holdingSpoilage01 = nextFreshness01;
  return takeCount;
}

export interface CapytorioInserterStepHost {
  readonly engine: CapytorioFactoryEngine;
  activeInserterDstKennel: { id: number; gx: number; gz: number } | null;
  readonly activeStepCallbacks: CapytorioStepCallbacks | undefined;
  readonly bioSettings: CapytorioBioWorldSettings;
  readonly boundGetTunnelRole: (m: CapytorioMachine) => 'input' | 'output';
  readonly cargoExtractScratch: CapytorioCargoExtractResult;
  readonly dstCargoWagonScratch: CapytorioParkedWagonMatch;
  readonly dstLocoScratch: CapytorioParkedLocomotiveMatch;
  emittedBioSlurpThisTick: boolean;
  readonly heroLx: number;
  readonly heroLz: number;
  readonly heroPlayfulInserterPose: { readonly active: boolean; readonly inserterId: number };
  readonly landingPadStorage: Partial<Record<CapytorioItemId, number>>;
  nextBeltItemUid: number;
  readonly occupancyGrid: Map<string, CapytorioMachine>;
  readonly orbitalLogistics: CapytorioOrbitalLogisticsHandle | null;
  readonly railNetwork: CapytorioRailNetworkHandle | null;
  readonly sausageDogSystem: CapytorioSausageDogSystemHandle | null;
  readonly sideLoadZoneScratch: BeltSideLoadZone;
  readonly simTickCounter: number;
  readonly spilledItems: CapytorioSpilledItem[];
  readonly spilledQueryScratch: number[];
  readonly spilledSpatialGrid: SpatialHashGrid2D;
  spilledSpatialGridDirty: boolean;
  readonly spoilageSlotExtractScratch: CapytorioSpoilageSlotExtractResult;
  readonly spoilageSystem: CapytorioSpoilageSystem;
  readonly srcCargoWagonScratch: CapytorioParkedWagonMatch;
  readonly topologyRevision: number;
  canLandingPadAcceptItem(): boolean;
  doesInserterAllowItem(m: CapytorioMachine, item: CapytorioItemId): boolean;
  ensureBurnerIgnited(m: CapytorioMachine): boolean;
  getBeltStackHeight(): 1 | 2 | 4;
  getCachedBeltCurveShape(m: CapytorioMachine, topoRev: number): CapytorioBeltCurveShape;
  getEffectiveInserterStack(m: CapytorioMachine): number;
  getMachineAt(gx: number, gz: number): CapytorioMachine | undefined;
  getMachineAutoInsertInputCap(m: CapytorioMachine, baseItem: CapytorioItemId): number;
  getSplitterPortsScratch(m: CapytorioMachine): SplitterPortCoords;
  isLandingPadTile(gx: number, gz: number): boolean;
  isMachineBeltTileJammed(m: CapytorioMachine): boolean;
  isMachineSmeltRecipeAllowed(m: CapytorioMachine, item: CapytorioItemId): boolean;
  markBeltTileExternallyMutated(
    m: CapytorioMachine,
    insertedItem?: CapytorioBeltItem,
    removedItem?: CapytorioBeltItem
  ): void;
  recordLabSciencePackProvided(itemId: CapytorioItemId): void;
  resolveTunnelTopology(m: CapytorioMachine, topoRev: number): void;
  tryAcceptItemIntoLandingPad(item: CapytorioItemId, count?: number): boolean;
  wakeMachineAndNeighbors(m: CapytorioMachine): void;
  wakeMachinesAroundKennel(gx: number, gz: number): void;
}

export class CapytorioInserterStepper {
  constructor(private readonly host: CapytorioInserterStepHost) {}

  public isBeltLaneProgressClear(
    target: CapytorioMachine,
    lane: 0 | 1,
    cand: number,
    minAcceptGapProg: number
  ): boolean {
    for (let i = 0; i < target.beltItems.length; i++) {
      const existing = target.beltItems[i];
      if ((existing.lane ?? 0) !== lane) continue;
      if (Math.abs(existing.progress - cand) < minAcceptGapProg) {
        return false;
      }
    }
    return true;
  }

  public tryAcceptItemIntoTarget(
    target: CapytorioMachine,
    item: CapytorioItemId,
    fromGx: number,
    fromGz: number,
    preferredLane?: 0 | 1,
    initialProgress?: number,
    isInserterDrop: boolean = false,
    stackCount?: number,
    spoilage01?: number,
    sideLoadRemainMeters?: number
  ): boolean {
    const accepted = this.tryAcceptItemIntoTargetCore(
      target,
      item,
      fromGx,
      fromGz,
      preferredLane,
      initialProgress,
      isInserterDrop,
      stackCount,
      spoilage01,
      sideLoadRemainMeters
    );
    if (accepted) {
      this.host.wakeMachineAndNeighbors(target);
    }
    return accepted;
  }

  public tryAcceptItemIntoTargetCore(
    target: CapytorioMachine,
    item: CapytorioItemId,
    fromGx: number,
    fromGz: number,
    preferredLane?: 0 | 1,
    initialProgress?: number,
    isInserterDrop: boolean = false,
    stackCount?: number,
    spoilage01?: number,
    sideLoadRemainMeters?: number
  ): boolean {
    const clampedStack =
      typeof stackCount === 'number' && stackCount > 1
        ? Math.min(4, Math.floor(stackCount))
        : undefined;
    if (target.type === 'splitter') {
      if (this.host.isMachineBeltTileJammed(target)) return false;
      const maxSplitterItems = CAPYTORIO_BELT_MAX_ITEMS_PER_TILE * 2;
      if (target.beltItems.length >= maxSplitterItems) return false;
      const ports = this.host.getSplitterPortsScratch(target);
      const tDx = CAPYTORIO_DIR_DX[target.dir];
      const tDz = CAPYTORIO_DIR_DZ[target.dir];
      const leftInGx = ports.leftGx - tDx;
      const leftInGz = ports.leftGz - tDz;
      const rightInGx = ports.rightGx - tDx;
      const rightInGz = ports.rightGz - tDz;
      const isLeftBehind = fromGx === leftInGx && fromGz === leftInGz;
      const isRightBehind = fromGx === rightInGx && fromGz === rightInGz;
      // Reject head-on belt feed into the front exit ports of a splitter via canonical predicate (L-5)
      if (!isInserterDrop && !canBeltTileAcceptFrom(target, fromGx, fromGz, this.host.boundGetTunnelRole)) {
        return false;
      }

      let side: 0 | 1;
      if (isRightBehind) {
        side = 1;
      } else if (isLeftBehind) {
        side = 0;
      } else {
        const distLeftSq =
          (fromGx - ports.leftGx) * (fromGx - ports.leftGx) +
          (fromGz - ports.leftGz) * (fromGz - ports.leftGz);
        const distRightSq =
          (fromGx - ports.rightGx) * (fromGx - ports.rightGx) +
          (fromGz - ports.rightGz) * (fromGz - ports.rightGz);
        if (distRightSq < distLeftSq) {
          side = 1;
        } else if (distLeftSq < distRightSq) {
          side = 0;
        } else {
          side = preferredLane === 1 ? 1 : 0;
        }
      }

      const primaryLane: 0 | 1 =
        preferredLane === 0 || preferredLane === 1
          ? preferredLane
          : ((target.splitterInputToggle ?? 0) & 1) === 1
            ? 1
            : 0;
      const allowAltLane = !isInserterDrop && preferredLane === undefined;
      const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / CAPYTORIO_TILE_SIZE;
      const minAcceptGapProg = (CAPYTORIO_BELT_ITEM_SPACING_M * 0.96) / CAPYTORIO_TILE_SIZE;
      const isInlineBehind = isLeftBehind || isRightBehind;

      for (let attempt = 0; attempt < (allowAltLane ? 2 : 1); attempt++) {
        const lane: 0 | 1 = attempt === 0 ? primaryLane : primaryLane === 0 ? 1 : 0;
        let trackCount = 0;
        let minExistingProg = Infinity;
        for (let i = 0; i < target.beltItems.length; i++) {
          const existing = target.beltItems[i];
          const exSide: 0 | 1 =
            existing.splitterSide !== undefined
              ? existing.splitterSide
              : existing.lane === 1
                ? 1
                : 0;
          if (exSide !== side || (existing.lane ?? 0) !== lane) continue;
          trackCount++;
          if (existing.progress < minExistingProg) {
            minExistingProg = existing.progress;
          }
        }
        if (trackCount >= CAPYTORIO_BELT_ITEMS_PER_LANE) continue;

        let chosenProgress = -1;
        if (isInlineBehind && initialProgress !== undefined && Number.isFinite(initialProgress)) {
          if (minExistingProg < minAcceptGapProg) continue;
          let prog = Math.max(0.002, Math.min(0.24, initialProgress));
          if (minExistingProg < Infinity) {
            prog = Math.max(0.002, Math.min(prog, minExistingProg - minGapProg));
          }
          chosenProgress = prog;
        } else {
          // FFF-442 Splitter Input Rule: inserter drops ALWAYS enter pre-midpoint (progress < 0.5,
          // splitterRouted = false) on the approached input half so every item passes through
          // splitter filter & output-priority routing.
          const cand0 = isInserterDrop ? 0.22 : isInlineBehind ? 0.06 : 0.22;
          const cand1 = isInserterDrop ? 0.06 : isInlineBehind ? 0.002 : 0.08;
          const cand2 = isInserterDrop ? 0.38 : -1;
          const candCount = cand2 >= 0 ? 3 : 2;
          for (let ci = 0; ci < candCount; ci++) {
            const cand = ci === 0 ? cand0 : ci === 1 ? cand1 : cand2;
            let blocked = false;
            for (let i = 0; i < target.beltItems.length; i++) {
              const existing = target.beltItems[i];
              const exSide: 0 | 1 =
                existing.splitterSide !== undefined
                  ? existing.splitterSide
                  : existing.lane === 1
                    ? 1
                    : 0;
              if (exSide !== side || (existing.lane ?? 0) !== lane) continue;
              if (Math.abs(existing.progress - cand) < minAcceptGapProg) {
                blocked = true;
                break;
              }
            }
            if (!blocked) {
              chosenProgress = cand;
              break;
            }
          }
        }

        if (chosenProgress >= 0) {
          if (preferredLane === undefined) {
            target.splitterInputToggle = ((target.splitterInputToggle ?? 0) + 1) & 1;
          }
          const createdSplitItem: CapytorioBeltItem = {
            uid: this.host.nextBeltItemUid++,
            item,
            progress: isInserterDrop ? Math.min(0.45, chosenProgress) : chosenProgress,
            lane,
            splitterSide: side,
            splitterRouted: false,
            squish: 0,
            edgeProgress: 0,
          };
          if (clampedStack) createdSplitItem.stackCount = clampedStack;
          if (spoilage01 !== undefined) createdSplitItem.spoilage01 = spoilage01;
          target.beltItems.push(createdSplitItem);
          this.host.markBeltTileExternallyMutated(target);
          return true;
        }
      }
      return false;
    }

    if (target.type === 'belt' || target.type === 'tunnel') {
      if (this.host.isMachineBeltTileJammed(target)) return false;
      if (target.beltItems.length >= CAPYTORIO_BELT_MAX_ITEMS_PER_TILE) return false;
      const tDx = CAPYTORIO_DIR_DX[target.dir];
      const tDz = CAPYTORIO_DIR_DZ[target.dir];
      const relX = fromGx - target.gx;
      const relZ = fromGz - target.gz;

      let tunnelRole: 'input' | 'output' = 'input';
      let isPairedTunnelHandoff = false;
      if (target.type === 'tunnel') {
        this.host.resolveTunnelTopology(target, this.host.topologyRevision);
        tunnelRole = target._cachedTunnelRole ?? 'input';
        const partner = target._cachedTunnelPartner;
        isPairedTunnelHandoff = Boolean(
          tunnelRole === 'output' && partner && partner.gx === fromGx && partner.gz === fromGz
        );
      }

      // Reject head-on belt/tunnel feed and rear-bulkhead feed into output tunnels via canonical predicate (L-5)
      if (
        !isInserterDrop &&
        !canBeltTileAcceptFrom(target, fromGx, fromGz, this.host.boundGetTunnelRole, isPairedTunnelHandoff)
      ) {
        return false;
      }
      const rightDx = -tDz;
      const rightDz = tDx;

      const isInlineBehind = isPairedTunnelHandoff || (relX === -tDx && relZ === -tDz);
      const isLeftSide = !isPairedTunnelHandoff && relX === -rightDx && relZ === -rightDz;
      const isRightSide = !isPairedTunnelHandoff && relX === rightDx && relZ === rightDz;

      const targetCurve =
        target.type === 'belt'
          ? this.host.getCachedBeltCurveShape(target, this.host.topologyRevision)
          : 'straight';
      const isCurveEntry =
        (targetCurve === 'curve_from_left' && isLeftSide) ||
        (targetCurve === 'curve_from_right' && isRightSide);
      const isContinuousEntry =
        (target.type === 'belt' && (isInlineBehind || isCurveEntry)) ||
        (target.type === 'tunnel' && (isPairedTunnelHandoff || (isInlineBehind && tunnelRole !== 'output')));

      let primaryLane: 0 | 1;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1)) {
        // FFF-442 explicit inserter lane targeting (far/near on perpendicular, right/left on parallel)
        primaryLane = preferredLane;
      } else if (isInserterDrop && (isLeftSide || isRightSide)) {
        // Canonical Factorio rule: inserters drop onto the FAR lane of perpendicular belts
        primaryLane = isLeftSide ? 1 : 0;
      } else if (!isCurveEntry && isLeftSide) {
        primaryLane = 0;
      } else if (!isCurveEntry && isRightSide) {
        primaryLane = 1;
      } else if (preferredLane === 0 || preferredLane === 1) {
        primaryLane = preferredLane;
      } else if (target.type === 'belt') {
        primaryLane = (target.splitterToggle & 1) as 0 | 1;
        target.splitterToggle = (target.splitterToggle + 1) & 1;
      } else {
        primaryLane = 0;
      }

      const fallbackLane: 0 | 1 = primaryLane === 0 ? 1 : 0;
      const allowAltLane =
        !isInserterDrop && !isCurveEntry && !isLeftSide && !isRightSide && preferredLane === undefined;

      for (let attempt = 0; attempt < (allowAltLane ? 2 : 1); attempt++) {
        const lane: 0 | 1 = attempt === 0 ? primaryLane : fallbackLane;
        const arcMeters = target.type === 'belt' ? getBeltLaneArcMeters(targetCurve, lane) : CAPYTORIO_TILE_SIZE;
        const laneCap = target.type === 'belt' ? getBeltLaneCapacity(targetCurve, lane) : CAPYTORIO_BELT_ITEMS_PER_LANE;
        const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / arcMeters;
        const minAcceptGapProg = (CAPYTORIO_BELT_ITEM_SPACING_M * 0.96) / arcMeters;
        const halfItemProg = CAPYTORIO_BELT_HALF_ITEM_M / arcMeters;
        const endFlushProg = Math.max(0.5, 1.0 - halfItemProg);

        let laneCount = 0;
        let minExistingProg = Infinity;
        for (let i = 0; i < target.beltItems.length; i++) {
          const existing = target.beltItems[i];
          if ((existing.lane ?? 0) !== lane) continue;
          laneCount++;
          if (existing.progress < minExistingProg) {
            minExistingProg = existing.progress;
          }
        }
        if (laneCount >= laneCap) continue;

        if (isContinuousEntry) {
          if (initialProgress !== undefined && Number.isFinite(initialProgress)) {
            if (minExistingProg < minAcceptGapProg) continue;
            let progress = Math.max(0.002, Math.min(0.24, initialProgress));
            if (minExistingProg < Infinity) {
              progress = Math.max(0.002, Math.min(progress, minExistingProg - minGapProg));
            }
            const createdItem: CapytorioBeltItem = {
              uid: this.host.nextBeltItemUid++,
              item,
              progress,
              lane,
              squish: 0,
              edgeProgress: 0,
            };
            if (clampedStack) createdItem.stackCount = clampedStack;
            if (spoilage01 !== undefined) createdItem.spoilage01 = spoilage01;
            target.beltItems.push(createdItem);
            this.host.markBeltTileExternallyMutated(target, createdItem);
            return true;
          }

          const inlineProg = Math.min(0.18, halfItemProg);
          let blocked = false;
          for (let i = 0; i < target.beltItems.length; i++) {
            const existing = target.beltItems[i];
            if ((existing.lane ?? 0) !== lane) continue;
            if (Math.abs(existing.progress - inlineProg) < minAcceptGapProg) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            const createdItem: CapytorioBeltItem = {
              uid: this.host.nextBeltItemUid++,
              item,
              progress: inlineProg,
              lane,
              squish: 0,
              edgeProgress: 0,
            };
            if (clampedStack) createdItem.stackCount = clampedStack;
            if (spoilage01 !== undefined) createdItem.spoilage01 = spoilage01;
            target.beltItems.push(createdItem);
            this.host.markBeltTileExternallyMutated(target, createdItem);
            return true;
          }
          continue;
        }

        let chosenProgress = -1;
        const isPerpBeltSideLoad =
          !isInserterDrop &&
          (isLeftSide || isRightSide) &&
          (preferredLane === 0 || preferredLane === 1);
        if (isPerpBeltSideLoad) {
          // Physical lane-aligned perpendicular side-loading:
          // - Feeder's downstream lane enters at 0.5 + BELT_LANE_OFFSET_M / TILE_SIZE (~0.696)
          // - Feeder's upstream lane enters at 0.5 - BELT_LANE_OFFSET_M / TILE_SIZE (~0.304)
          // Bounded strictly within the incoming lane's zone so items never jump sideways to 0.45
          // or teleport backwards to 0.125 behind the perpendicular feeder belt.
          const zone = computeBeltSideLoadZoneInto(
            isLeftSide,
            preferredLane,
            CAPYTORIO_TILE_SIZE,
            BELT_LANE_OFFSET_M,
            endFlushProg,
            this.host.sideLoadZoneScratch
          );
          if (target.type === 'tunnel') {
            // Side-loading onto an underground belt always places onto its exposed open belt half
            // (rear half ~0.304 on entrance, front half ~0.696 on exit) without teleporting under the hood.
            const laneOffsetProg = BELT_LANE_OFFSET_M / CAPYTORIO_TILE_SIZE;
            if (tunnelRole === 'input') {
              zone.centerProg = 0.5 - laneOffsetProg;
              zone.minProg = 0.22;
              zone.maxProg = 0.46;
            } else {
              zone.centerProg = Math.min(endFlushProg, 0.5 + laneOffsetProg);
              zone.minProg = 0.54;
              zone.maxProg = endFlushProg;
            }
          }
          if (this.isBeltLaneProgressClear(target, lane, zone.centerProg, minAcceptGapProg)) {
            chosenProgress = zone.centerProg;
          } else {
            // Try flush-packing directly behind a blocking item ahead (or just ahead of one behind)
            // strictly inside the incoming lane's physical footprint [zone.minProg, zone.maxProg]
            let bestDist = Infinity;
            for (let i = 0; i < target.beltItems.length; i++) {
              const existing = target.beltItems[i];
              if ((existing.lane ?? 0) !== lane) continue;
              if (Math.abs(existing.progress - zone.centerProg) >= minAcceptGapProg) continue;
              const behindCand = existing.progress - minGapProg;
              if (
                behindCand >= zone.minProg &&
                behindCand <= zone.maxProg &&
                this.isBeltLaneProgressClear(target, lane, behindCand, minAcceptGapProg)
              ) {
                const d = Math.abs(behindCand - zone.centerProg);
                if (d < bestDist) {
                  bestDist = d;
                  chosenProgress = behindCand;
                }
              }
              const aheadCand = existing.progress + minGapProg;
              if (
                aheadCand >= zone.minProg &&
                aheadCand <= zone.maxProg &&
                this.isBeltLaneProgressClear(target, lane, aheadCand, minAcceptGapProg)
              ) {
                const d = Math.abs(aheadCand - zone.centerProg);
                if (d < bestDist) {
                  bestDist = d;
                  chosenProgress = aheadCand;
                }
              }
            }
          }
        } else if (target.type === 'tunnel' && (isLeftSide || isRightSide)) {
          // Non-belt side drop (inserter/drill) onto the exposed open belt half of an underground belt
          const cand0 = tunnelRole === 'output' ? 0.68 : 0.24;
          const cand1 = tunnelRole === 'output' ? 0.86 : 0.08;
          const cand2 = tunnelRole === 'output' ? 0.54 : 0.40;
          for (let ci = 0; ci < 3; ci++) {
            const cand = ci === 0 ? cand0 : ci === 1 ? cand1 : cand2;
            if (this.isBeltLaneProgressClear(target, lane, cand, minAcceptGapProg)) {
              chosenProgress = cand;
              break;
            }
          }
        } else {
          for (let c = 0; c <= laneCap; c++) {
            let cand: number;
            if (c === 0) {
              cand = 0.45;
              if (cand > endFlushProg + 1e-4) continue;
            } else {
              cand = endFlushProg - (c - 1) * minGapProg;
              if (cand > 0.55 || cand < 0.01) continue;
            }
            if (this.isBeltLaneProgressClear(target, lane, cand, minAcceptGapProg)) {
              chosenProgress = cand;
              break;
            }
          }
        }

        if (chosenProgress >= 0) {
          let placedProgress = chosenProgress;
          const createdItem: CapytorioBeltItem = {
            uid: this.host.nextBeltItemUid++,
            item,
            progress: chosenProgress,
            lane,
            squish: 0,
            edgeProgress: 0,
          };
          if (clampedStack) createdItem.stackCount = clampedStack;
          if (spoilage01 !== undefined) createdItem.spoilage01 = spoilage01;
          if (isPerpBeltSideLoad) {
            const remainM =
              sideLoadRemainMeters !== undefined && Number.isFinite(sideLoadRemainMeters)
                ? sideLoadRemainMeters
                : CAPYTORIO_BELT_HALF_ITEM_M;
            const pastFlushM = CAPYTORIO_BELT_HALF_ITEM_M - remainM;
            if (pastFlushM > 1e-5) {
              let maxAdvanceProg = endFlushProg;
              for (let i = 0; i < target.beltItems.length; i++) {
                const existing = target.beltItems[i];
                if ((existing.lane ?? 0) !== lane) continue;
                if (existing.progress > chosenProgress) {
                  const lim = existing.progress - minGapProg;
                  if (lim < maxAdvanceProg) maxAdvanceProg = lim;
                }
              }
              const candProg = chosenProgress + pastFlushM / arcMeters;
              if (candProg > placedProgress) {
                placedProgress =
                  candProg < maxAdvanceProg ? candProg : Math.max(placedProgress, maxAdvanceProg);
                createdItem.progress = placedProgress;
              }
            }
            const totalLateralM = BELT_SIDE_GLIDE_SEAM_DIST_M + remainM;
            if (totalLateralM > 1e-4) {
              createdItem.sideGlideX = isLeftSide ? -totalLateralM : totalLateralM;
              const isDownstream =
                (isLeftSide && preferredLane === 0) || (!isLeftSide && preferredLane === 1);
              const departLocalZ = isDownstream ? -BELT_LANE_OFFSET_M : BELT_LANE_OFFSET_M;
              const targetLocalZ = (0.5 - placedProgress) * CAPYTORIO_TILE_SIZE;
              let glideZ = departLocalZ - targetLocalZ;
              if (remainM < 0) {
                glideZ *= totalLateralM / BELT_SIDE_GLIDE_SEAM_DIST_M;
              }
              if (glideZ > 1e-4 || glideZ < -1e-4) {
                createdItem.sideGlideZ = glideZ;
              }
              createdItem.sideGlideFromLane = preferredLane;
              createdItem.sideGlideTick = this.host.simTickCounter;
            }
          }
          target.beltItems.push(createdItem);
          this.host.markBeltTileExternallyMutated(target, createdItem);
          return true;
        }
      }
      return false;
    }

    if (target.variantItemId === 'beeport') {
      if (!canBeeportAcceptItem(target.inputBuffer, target.outputBuffer, item, 1)) {
        return false;
      }
      target.outputBuffer[item] = (target.outputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (isCapytorioStorageChest(target)) {
      if (
        !canChestAcceptItem(
          target.outputBuffer,
          item,
          1,
          target.chestSlotLimit,
          getCapytorioChestSlotCount(target.variantItemId)
        )
      ) {
        return false;
      }
      target.outputBuffer[item] = (target.outputBuffer[item] ?? 0) + 1;
      if (this.host.spoilageSystem.isItemSpoilable(item)) {
        this.host.spoilageSystem.insertIntoContainerSlots(
          CapytorioSpoilageSystem.chestSlotKey(target.id, item),
          item,
          1,
          spoilage01 ?? 1.0
        );
      }
      return true;
    }

    if (target.variantItemId === 'space_platform_hub') {
      const cluster = this.host.orbitalLogistics?.resolveCargoClusterForMachine(this.host.engine, target);
      const maxSlots = cluster?.totalSlots ?? getCapytorioChestSlotCount('space_platform_hub');
      if (!canChestAcceptItem(target.outputBuffer, item, 1, null, maxSlots)) {
        return false;
      }
      target.outputBuffer[item] = (target.outputBuffer[item] ?? 0) + 1;
      if (this.host.spoilageSystem.isItemSpoilable(item)) {
        this.host.spoilageSystem.insertIntoContainerSlots(
          CapytorioSpoilageSystem.chestSlotKey(target.id, item),
          item,
          1,
          spoilage01 ?? 1.0
        );
      }
      return true;
    }

    if (target.type === 'furnace') {
      if (target.variantItemId === 'recycler') {
        const baseId = decodeQualityItemKey(item, _decodeKeyScratch).itemId;
        if (isCapytorioFluidId(baseId)) return false;
        const cur = target.inputBuffer[item] ?? 0;
        if (cur >= this.host.getMachineAutoInsertInputCap(target, item)) return false;
        target.inputBuffer[item] = cur + 1;
        if (this.host.spoilageSystem.isItemSpoilable(item)) {
          this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
        }
        return true;
      }
      if (isCapytorioBurnerMachine(target) && isCapytorioChemicalFuelItem(item)) {
        if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0) {
          const cur = target.inputBuffer[item] ?? 0;
          target.inputBuffer[item] = cur + 1;
          if (this.host.spoilageSystem.isItemSpoilable(item)) {
            this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
          }
          return true;
        }
      }
      const decoded = decodeQualityItemKey(item, _decodeKeyScratch);
      const spec = getCapytorioSmeltSpec(decoded.itemId);
      if (!spec || !this.host.isMachineSmeltRecipeAllowed(target, spec.recipeId)) return false;
      const cur = target.inputBuffer[item] ?? 0;
      if (cur >= this.host.getMachineAutoInsertInputCap(target, item)) return false;
      target.inputBuffer[item] = cur + 1;
      if (this.host.spoilageSystem.isItemSpoilable(item)) {
        this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (target.type === 'assembler') {
      const recId = target.recipeId ?? getDefaultAssemblerRecipeId();
      const rec = RECIPE_BY_ID.get(recId);
      if (!rec) return false;
      const reqQuality = target.recipeQuality ?? 'normal';
      let needed = false;
      for (let i = 0; i < rec.ingredients.length; i++) {
        const expectedKey = encodeQualityItemKey(rec.ingredients[i].item, reqQuality);
        if (expectedKey === item) {
          needed = true;
          break;
        }
      }
      if (needed) {
        const cur = target.inputBuffer[item] ?? 0;
        if (cur >= this.host.getMachineAutoInsertInputCap(target, item)) return false;
        target.inputBuffer[item] = cur + 1;
        if (this.host.spoilageSystem.isItemSpoilable(item)) {
          this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
        }
        return true;
      }
      // Biochambers burn Nutrients as biological fuel alongside recipe ingredients
      if (target.variantItemId === 'biochamber' && item === 'nutrients') {
        const cur = target.inputBuffer.nutrients ?? 0;
        const cap = Math.max(20, this.host.getMachineAutoInsertInputCap(target, item));
        if (cur >= cap) return false;
        target.inputBuffer.nutrients = cur + 1;
        this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
        return true;
      }
      // Allow inserters to load rocket cargo into a Rocket silo respecting 1,000 kg payload cap
      if (target.variantItemId === 'rocket_silo' && this.host.orbitalLogistics) {
        const ok = this.host.orbitalLogistics.tryInsertSiloCargoItem(target, item, 1);
        if (ok && this.host.spoilageSystem.isItemSpoilable(item)) {
          this.host.spoilageSystem.insertIntoContainerSlots(
            CapytorioSpoilageSystem.siloSlotKey(target.id, item),
            item,
            1,
            spoilage01 ?? 1.0
          );
        }
        return ok;
      }
      return false;
    }

    if (target.variantItemId === 'nuclear_reactor') {
      if (item !== 'uranium_fuel_cell') return false;
      if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) <= 0) return false;
      target.inputBuffer[item] = (target.inputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (target.variantItemId === 'fusion_reactor') {
      if (item !== 'fusion_power_cell') return false;
      const curCells = target.inputBuffer.fusion_power_cell ?? 0;
      if (curCells >= 5) return false;
      target.inputBuffer.fusion_power_cell = curCells + 1;
      return true;
    }

    if (isCapytorioBurnerMachine(target) || isCapytorioFuelGenerator(target)) {
      if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) <= 0) {
        return false;
      }
      const cur = target.inputBuffer[item] ?? 0;
      target.inputBuffer[item] = cur + 1;
      if (this.host.spoilageSystem.isItemSpoilable(item)) {
        this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (isCapytorioResearchLab(target)) {
      if (getCapytorioLabSciencePackRemainingCapacity(target.inputBuffer, item) <= 0) return false;
      const cur = target.inputBuffer[item] ?? 0;
      if (cur >= this.host.getMachineAutoInsertInputCap(target, item)) return false;
      target.inputBuffer[item] = cur + 1;
      this.host.recordLabSciencePackProvided(item);
      if (this.host.spoilageSystem.isItemSpoilable(item)) {
        this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (isCapytorioAmmoTurretVariant(target.variantItemId)) {
      if (
        getCapytorioTurretInserterAmmoRemainingCapacity(
          target.variantItemId,
          target.inputBuffer,
          item
        ) <= 0
      ) {
        return false;
      }
      target.inputBuffer[item] = (target.inputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (target.variantItemId === 'agricultural_tower') {
      if (getCapytorioAgTowerInputRemainingCapacity(target.inputBuffer, item) <= 0) return false;
      const cur = target.inputBuffer[item] ?? 0;
      target.inputBuffer[item] = cur + 1;
      if (this.host.spoilageSystem.isItemSpoilable(item)) {
        this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (target.variantItemId === 'captive_sausage_dog_kennel') {
      if (item !== 'bio_nectar') return false;
      const curBio = target.inputBuffer.bio_nectar ?? 0;
      if (curBio >= 20) return false;
      target.inputBuffer.bio_nectar = curBio + 1;
      this.host.spoilageSystem.blendMachineInputFreshness(target.id, item, curBio, 1, spoilage01 ?? 1.0);
      return true;
    }

    return false;
  }


  public trySelfFuelBurnerInserter(
    m: CapytorioMachine,
    srcM: CapytorioMachine | undefined,
    srcIsLandingPad: boolean
  ): void {
    if (m.fuelTimer > 0.5) return;
    let bufferedFuel = 0;
    for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
      const fid = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
      if (!isCapytorioChemicalFuelItem(fid)) continue;
      bufferedFuel += m.inputBuffer[fid] ?? 0;
    }
    if (bufferedFuel >= 2) return;

    if (srcM) {
      if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
        for (let bi = 0; bi < srcM.beltItems.length; bi++) {
          const item = srcM.beltItems[bi].item;
          if (
            isCapytorioChemicalFuelItem(item) &&
            getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, item) > 0
          ) {
            const bItemFuel = srcM.beltItems[bi];
            const sc = bItemFuel.stackCount ?? 1;
            let removedFuelItem: CapytorioBeltItem | undefined = undefined;
            if (sc > 1) {
              bItemFuel.stackCount = sc - 1;
            } else {
              srcM.beltItems.splice(bi, 1);
              removedFuelItem = bItemFuel;
            }
            this.host.markBeltTileExternallyMutated(srcM, undefined, removedFuelItem);
            m.inputBuffer[item] = (m.inputBuffer[item] ?? 0) + 1;
            this.host.ensureBurnerIgnited(m);
            return;
          }
        }
      } else if (
        srcM.type === 'drill' ||
        srcM.type === 'furnace' ||
        srcM.type === 'assembler' ||
        isCapytorioStorageChest(srcM)
      ) {
        for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
          const fid = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
          if (!isCapytorioChemicalFuelItem(fid)) continue;
          if (getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, fid) <= 0) continue;
          const avail = srcM.outputBuffer[fid] ?? 0;
          if (avail > 0) {
            if (avail <= 1) delete srcM.outputBuffer[fid];
            else srcM.outputBuffer[fid] = avail - 1;
            m.inputBuffer[fid] = (m.inputBuffer[fid] ?? 0) + 1;
            this.host.ensureBurnerIgnited(m);
            return;
          }
        }
      }
    } else if (srcIsLandingPad) {
      for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
        const fid = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
        if (!isCapytorioChemicalFuelItem(fid)) continue;
        if (getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, fid) <= 0) continue;
        const avail = this.host.landingPadStorage[fid] ?? 0;
        if (avail > 0) {
          if (avail <= 1) delete this.host.landingPadStorage[fid];
          else this.host.landingPadStorage[fid] = avail - 1;
          m.inputBuffer[fid] = (m.inputBuffer[fid] ?? 0) + 1;
          this.host.ensureBurnerIgnited(m);
          return;
        }
      }
    }
  }

  public scoreInserterSpoilCandidate(
    itemId: CapytorioItemId,
    freshness01: number | undefined,
    mode: CapytorioInserterSpoilPriority
  ): number {
    const baseId = decodeQualityItemKey(itemId, _decodeKeyScratch).itemId;
    if (baseId === 'spoilage') return -1;
    const meta = getCapytorioItemMeta(baseId);
    const isSpoilable =
      freshness01 !== undefined || (typeof meta.spoilTicks === 'number' && meta.spoilTicks > 0);
    if (isSpoilable) {
      return freshness01 !== undefined && Number.isFinite(freshness01)
        ? Math.max(0, Math.min(1, freshness01))
        : 1.0;
    }
    return mode === 'spoiled_first' ? 2.0 : -0.5;
  }

  /**
   * Zero-allocation check for whether an inserter may purge trash `spoilage` created inside
   * a machine's `inputBuffer` (expired spoilable ingredients or Biochamber `nutrients` fuel),
   * while never stealing `spoilage` from fuel burners (`heating_tower`, boilers, generators) or
   * recipes that consume `spoilage` as an active ingredient (`nutrients_from_spoilage`, `burnt_spoilage`, etc.).
   */
  public canExtractInputTrashSpoilage(src: CapytorioMachine): boolean {
    if ((src.inputBuffer.spoilage ?? 0) <= 0) return false;
    if (isCapytorioMachineFuelBufferItem(src, 'spoilage')) return false;
    if (src.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(src.recipeId ?? getDefaultAssemblerRecipeId());
      if (rec) {
        for (let i = 0; i < rec.ingredients.length; i++) {
          if (rec.ingredients[i].item === 'spoilage') return false;
        }
      }
      return true;
    }
    return src.variantItemId === 'captive_sausage_dog_kennel' || isCapytorioResearchLab(src);
  }

  public canInserterAcceptTargetItem(
    dstTarget: CapytorioMachine | null | undefined,
    dstIsLandingPad: boolean,
    dstCargoWagon: CapytorioParkedWagonMatch | null,
    dstLoco: CapytorioParkedLocomotiveMatch | null,
    item: CapytorioItemId,
    dropFromGx: number,
    dropFromGz: number,
    srcCargoWagon?: CapytorioParkedWagonMatch | null,
    preferredLane?: 0 | 1
  ): boolean {
    if (dstTarget) {
      return this.wouldMachineAccept(dstTarget, item, dropFromGx, dropFromGz, true, preferredLane);
    }
    if (dstIsLandingPad) {
      return this.host.canLandingPadAcceptItem();
    }
    if (dstCargoWagon) {
      if (
        srcCargoWagon &&
        dstCargoWagon.train.id === srcCargoWagon.train.id &&
        dstCargoWagon.car.id === srcCargoWagon.car.id
      ) {
        return false;
      }
      return this.host.railNetwork
        ? this.host.railNetwork.canCargoWagonAcceptItem(dstCargoWagon.train.id, dstCargoWagon.car.id, item)
        : false;
    }
    if (dstLoco) {
      return this.host.railNetwork
        ? this.host.railNetwork.canLocomotiveAcceptFuel(dstLoco.trainId, dstLoco.carId, item)
        : false;
    }
    if (this.host.activeInserterDstKennel && this.host.sausageDogSystem) {
      return !this.host.sausageDogSystem.isKennelFull?.(this.host.activeInserterDstKennel.id);
    }
    return false;
  }


  public wouldMachineAccept(
    target: CapytorioMachine,
    item: CapytorioItemId,
    dropFromGx?: number,
    dropFromGz?: number,
    isInserterDrop: boolean = false,
    preferredLane?: 0 | 1
  ): boolean {
    if (target.type === 'splitter') {
      if (this.host.isMachineBeltTileJammed(target)) return false;
      if (target.beltItems.length >= CAPYTORIO_BELT_MAX_ITEMS_PER_TILE * 2) return false;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1) && dropFromGx !== undefined && dropFromGz !== undefined) {
        const ports = this.host.getSplitterPortsScratch(target);
        const distLeftSq =
          (dropFromGx - ports.leftGx) * (dropFromGx - ports.leftGx) +
          (dropFromGz - ports.leftGz) * (dropFromGz - ports.leftGz);
        const distRightSq =
          (dropFromGx - ports.rightGx) * (dropFromGx - ports.rightGx) +
          (dropFromGz - ports.rightGz) * (dropFromGz - ports.rightGz);
        const side: 0 | 1 = distRightSq < distLeftSq ? 1 : distLeftSq < distRightSq ? 0 : preferredLane;
        let trackCount = 0;
        for (let i = 0; i < target.beltItems.length; i++) {
          const ex = target.beltItems[i];
          const exSide: 0 | 1 = ex.splitterSide !== undefined ? ex.splitterSide : ex.lane === 1 ? 1 : 0;
          if (exSide === side && (ex.lane ?? 0) === preferredLane) trackCount++;
        }
        return trackCount < CAPYTORIO_BELT_ITEMS_PER_LANE;
      }
      return true;
    }
    if (target.type === 'belt') {
      if (this.host.isMachineBeltTileJammed(target)) return false;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1)) {
        const targetCurve = this.host.getCachedBeltCurveShape(target, this.host.topologyRevision);
        const laneCap = getBeltLaneCapacity(targetCurve, preferredLane);
        let laneCount = 0;
        for (let i = 0; i < target.beltItems.length; i++) {
          if ((target.beltItems[i].lane ?? 0) === preferredLane) laneCount++;
        }
        return laneCount < laneCap;
      }
      if (isInserterDrop && dropFromGx !== undefined && dropFromGz !== undefined) {
        const tDx = CAPYTORIO_DIR_DX[target.dir];
        const tDz = CAPYTORIO_DIR_DZ[target.dir];
        const relX = dropFromGx - target.gx;
        const relZ = dropFromGz - target.gz;
        const tRightDx = -tDz;
        const tRightDz = tDx;
        const isLeftSide = relX === -tRightDx && relZ === -tRightDz;
        const isRightSide = relX === tRightDx && relZ === tRightDz;
        if (isLeftSide || isRightSide) {
          const targetLane: 0 | 1 = isLeftSide ? 1 : 0;
          const targetCurve = this.host.getCachedBeltCurveShape(target, this.host.topologyRevision);
          const laneCap = getBeltLaneCapacity(targetCurve, targetLane);
          let laneCount = 0;
          for (let i = 0; i < target.beltItems.length; i++) {
            if ((target.beltItems[i].lane ?? 0) === targetLane) laneCount++;
          }
          return laneCount < laneCap;
        }
      }
      return target.beltItems.length < CAPYTORIO_BELT_MAX_ITEMS_PER_TILE;
    }
    if (target.type === 'tunnel') {
      if (this.host.isMachineBeltTileJammed(target)) return false;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1)) {
        let laneCount = 0;
        for (let i = 0; i < target.beltItems.length; i++) {
          if ((target.beltItems[i].lane ?? 0) === preferredLane) laneCount++;
        }
        return laneCount < CAPYTORIO_BELT_ITEMS_PER_LANE;
      }
      return target.beltItems.length < CAPYTORIO_BELT_MAX_ITEMS_PER_TILE;
    }
    if (target.variantItemId === 'beeport') {
      return canBeeportAcceptItem(target.inputBuffer, target.outputBuffer, item, 1);
    }
    if (isCapytorioStorageChest(target)) {
      return canChestAcceptItem(
        target.outputBuffer,
        item,
        1,
        target.chestSlotLimit,
        getCapytorioChestSlotCount(target.variantItemId)
      );
    }
    if (target.variantItemId === 'space_platform_hub') {
      const cluster = this.host.orbitalLogistics?.resolveCargoClusterForMachine(this.host.engine, target);
      const maxSlots = cluster?.totalSlots ?? getCapytorioChestSlotCount('space_platform_hub');
      return canChestAcceptItem(target.outputBuffer, item, 1, null, maxSlots);
    }
    if (target.type === 'furnace') {
      if (target.variantItemId === 'recycler') {
        const baseId = decodeQualityItemKey(item, _decodeKeyScratch).itemId;
        if (isCapytorioFluidId(baseId)) return false;
        return (target.inputBuffer[item] ?? 0) < this.host.getMachineAutoInsertInputCap(target, item);
      }
      if (isCapytorioBurnerMachine(target) && isCapytorioChemicalFuelItem(item)) {
        if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0) return true;
      }
      const decoded = decodeQualityItemKey(item, _decodeKeyScratch);
      const spec = getCapytorioSmeltSpec(decoded.itemId);
      return (
        Boolean(spec && this.host.isMachineSmeltRecipeAllowed(target, spec.recipeId)) &&
        (target.inputBuffer[item] ?? 0) < this.host.getMachineAutoInsertInputCap(target, item)
      );
    }
    if (target.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(target.recipeId ?? getDefaultAssemblerRecipeId());
      if (!rec) return false;
      const reqQuality = target.recipeQuality ?? 'normal';
      for (let i = 0; i < rec.ingredients.length; i++) {
        if (encodeQualityItemKey(rec.ingredients[i].item, reqQuality) === item) {
          return (target.inputBuffer[item] ?? 0) < this.host.getMachineAutoInsertInputCap(target, item);
        }
      }
      if (target.variantItemId === 'biochamber' && item === 'nutrients') {
        const cap = Math.max(20, this.host.getMachineAutoInsertInputCap(target, item));
        return (target.inputBuffer.nutrients ?? 0) < cap;
      }
      if (target.variantItemId === 'rocket_silo' && this.host.orbitalLogistics) {
        const addWeight = getCapytorioItemWeightGrams(item);
        if (addWeight <= 0) return false;
        const silo = this.host.orbitalLogistics.ensureSiloState(target);
        const curWeight = this.host.orbitalLogistics.computePayloadWeightGrams(silo.cargoInventory);
        return curWeight + addWeight <= getCapytorioRocketPayloadWeightGrams();
      }
      return false;
    }
    if (target.variantItemId === 'nuclear_reactor') {
      if (item !== 'uranium_fuel_cell') return false;
      return getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0;
    }
    if (target.variantItemId === 'fusion_reactor') {
      if (item !== 'fusion_power_cell') return false;
      return (target.inputBuffer.fusion_power_cell ?? 0) < 5;
    }
    if (isCapytorioBurnerMachine(target) || isCapytorioFuelGenerator(target)) {
      return getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0;
    }
    if (isCapytorioResearchLab(target)) {
      return (
        getCapytorioLabSciencePackRemainingCapacity(target.inputBuffer, item) > 0 &&
        (target.inputBuffer[item] ?? 0) < this.host.getMachineAutoInsertInputCap(target, item)
      );
    }
    if (isCapytorioAmmoTurretVariant(target.variantItemId)) {
      return (
        getCapytorioTurretInserterAmmoRemainingCapacity(
          target.variantItemId,
          target.inputBuffer,
          item
        ) > 0
      );
    }
    if (target.variantItemId === 'agricultural_tower') {
      return getCapytorioAgTowerInputRemainingCapacity(target.inputBuffer, item) > 0;
    }
    if (target.variantItemId === 'captive_sausage_dog_kennel') {
      if (item !== 'bio_nectar') return false;
      return (target.inputBuffer.bio_nectar ?? 0) < 20;
    }
    return false;
  }


  public stepInserterMachine(
    m: CapytorioMachine,
    clampedDt: number,
    mPower: number,
    mTierMult: number,
    hasRailTrains: boolean,
    topoRev: number
  ): boolean {
    const poseScratch = _inserterPoseScratch;
        if (mPower <= 0 || m.circuitEnabled === false) return true;
        if (
          this.host.heroPlayfulInserterPose.active &&
          this.host.heroPlayfulInserterPose.inserterId === m.id
        ) {
          return true;
        }
        const iFwdDx = CAPYTORIO_DIR_DX[m.dir];
        const iFwdDz = CAPYTORIO_DIR_DZ[m.dir];
        const iRightDx = -iFwdDz;
        const iRightDz = iFwdDx;
        const reach: 1 | 2 = m.variantItemId === 'long_handed_inserter' ? 2 : 1;
        const srcGx = m.gx - iFwdDx * reach;
        const srcGz = m.gz - iFwdDz * reach;
        const dstGx = m.gx + iFwdDx * reach;
        const dstGz = m.gz + iFwdDz * reach;
        const dropFromGx = dstGx - iFwdDx;
        const dropFromGz = dstGz - iFwdDz;
        const defaultReachDist = CAPYTORIO_TILE_SIZE * (reach - 0.1);
        const curFlipped = Boolean(m.flipped);
        if (m._simTopoRev !== topoRev || m._cachedInsFlipped !== curFlipped) {
          const sM = this.host.getMachineAt(srcGx, srcGz) ?? null;
          const dM = this.host.getMachineAt(dstGx, dstGz) ?? null;
          m._cachedInsSrc = sM;
          m._cachedInsDst = dM;
          m._cachedInsSrcLandingPad = !sM && this.host.isLandingPadTile(srcGx, srcGz);
          m._cachedInsDstLandingPad = !dM && this.host.isLandingPadTile(dstGx, dstGz);
          m._cachedInsFlipped = curFlipped;
          if (dM && (dM.type === 'belt' || dM.type === 'splitter' || dM.type === 'tunnel')) {
            const tDx = CAPYTORIO_DIR_DX[dM.dir];
            const tDz = CAPYTORIO_DIR_DZ[dM.dir];
            const relX = dropFromGx - dstGx;
            const relZ = dropFromGz - dstGz;
            const tRightDx = -tDz;
            const tRightDz = tDx;
            const isLeft = relX === -tRightDx && relZ === -tRightDz;
            const isRight = relX === tRightDx && relZ === tRightDz;
            const dropLane: 0 | 1 = computeInserterBeltDropLane(m.dir, dM.dir, curFlipped);
            m._cachedInsDropLane = dropLane;
            const fCurve = dM.type === 'belt' ? this.host.getCachedBeltCurveShape(dM, topoRev) : 'straight';
            const dropProg = dM.type === 'splitter' ? 0.22 : isLeft || isRight ? 0.45 : 0.22;
            evalBeltItemLocalPose(fCurve, dropLane, dropProg, poseScratch);
            const tgtDx = (dstGx - m.gx) * CAPYTORIO_TILE_SIZE + tRightDx * poseScratch[0] - tDx * poseScratch[1];
            const tgtDz = (dstGz - m.gz) * CAPYTORIO_TILE_SIZE + tRightDz * poseScratch[0] - tDz * poseScratch[1];
            m._cachedInsDropLocalX = iRightDx * tgtDx + iRightDz * tgtDz;
            m._cachedInsDropLocalZ = -(iFwdDx * tgtDx + iFwdDz * tgtDz);
          } else {
            m._cachedInsDropLane = undefined;
            m._cachedInsDropLocalX = 0;
            m._cachedInsDropLocalZ = -defaultReachDist;
          }
          m._simTopoRev = topoRev;
        }
        const srcM = m._cachedInsSrc ?? undefined;
        const dstTarget = m._cachedInsDst ?? undefined;
        const preferredDropLane: 0 | 1 | undefined = m._cachedInsDropLane;
        const spoilPrio = m.inserterSpoilPriority ?? 'none';
        const srcIsLandingPad = Boolean(m._cachedInsSrcLandingPad);
        if (m.variantItemId === 'burner_inserter') {
          this.trySelfFuelBurnerInserter(m, srcM, srcIsLandingPad);
          if (!this.host.ensureBurnerIgnited(m)) return true;
          if (m.inserterPhase && m.inserterPhase !== 'idle_pickup') {
            m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt);
          }
        }
        const dstIsLandingPad = Boolean(m._cachedInsDstLandingPad);
        const srcCargoWagon =
          hasRailTrains && !srcM && !srcIsLandingPad
            ? this.host.railNetwork!.findParkedCargoWagonAt(srcGx, srcGz, this.host.srcCargoWagonScratch)
            : null;
        const dstCargoWagon =
          hasRailTrains && !dstTarget && !dstIsLandingPad
            ? this.host.railNetwork!.findParkedCargoWagonAt(dstGx, dstGz, this.host.dstCargoWagonScratch)
            : null;
        const dstLoco =
          hasRailTrains && !dstTarget && !dstIsLandingPad && !dstCargoWagon
            ? this.host.railNetwork!.findParkedLocomotiveAt(dstGx, dstGz, this.host.dstLocoScratch)
            : null;
        const srcKennel =
          !srcM && !srcIsLandingPad && !srcCargoWagon && this.host.sausageDogSystem
            ? this.host.sausageDogSystem.getKennelAt(srcGx, srcGz)
            : null;
        const dstKennel =
          !dstTarget && !dstIsLandingPad && !dstCargoWagon && !dstLoco && this.host.sausageDogSystem
            ? this.host.sausageDogSystem.getKennelAt(dstGx, dstGz)
            : null;
        this.host.activeInserterDstKennel = dstKennel;
        const hasValidDst = Boolean(
          dstTarget || dstIsLandingPad || dstCargoWagon || dstLoco || dstKennel
        );
        const effectiveStack = this.host.getEffectiveInserterStack(m);
        const insQualityMult =
          !m.quality || m.quality === 'normal' ? 1.0 : getCapytorioQualityInfo(m.quality).statMultiplier;
        const swingSpeed = 2.05 * mTierMult * insQualityMult * mPower;
        const reachSpeed = 4.6 * mTierMult * insQualityMult * mPower;
        const returnSpeed = 2.3 * mTierMult * insQualityMult * mPower;

        if (!m.inserterPhase) {
          m.inserterPhase = m.holdingItem
            ? 'carrying'
            : m.armSwing > 0.01
              ? 'returning'
              : 'idle_pickup';
          m.armExtend = m.holdingItem ? 1.0 : 0;
        } else if (m.inserterPhase === 'idle_pickup' && m.holdingItem) {
          const heldRecover = Math.max(1, m.inserterHeldCount ?? 1);
          m.inserterPhase =
            m.variantItemId === 'stack_inserter' && heldRecover < effectiveStack
              ? 'reaching'
              : 'carrying';
          m.armExtend = 1.0;
        }

        m.dropLocalX = m._cachedInsDropLocalX!;
        m.dropLocalZ = m._cachedInsDropLocalZ!;

        if (m.inserterPhase === 'idle_pickup') {
          m.armSwing = 0;
          m.armExtend = Math.max(0, (m.armExtend ?? 0) - clampedDt * reachSpeed);
          if (!m.holdingItem && hasValidDst) {
            if (srcM) {
              if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
                const srcBeltLen = srcM.beltItems.length;
                if (srcBeltLen > 0) {
                  let chosenBeltIdx = -1;
                  let bestScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
                  let bestInputCount = Infinity;
                  const preferLeastBuffered =
                    spoilPrio === 'none' &&
                    dstTarget != null &&
                    (dstTarget.type === 'lab' || dstTarget.type === 'assembler');
                  const hasFilters = Boolean(m.inserterFilters && m.inserterFilters.length > 0);
                  for (let bi = 0; bi < srcBeltLen; bi++) {
                    const candItem = srcM.beltItems[bi];
                    if (
                      (!hasFilters || this.host.doesInserterAllowItem(m, candItem.item)) &&
                      this.canInserterAcceptTargetItem(
                        dstTarget,
                        dstIsLandingPad,
                        dstCargoWagon,
                        dstLoco,
                        candItem.item,
                        dropFromGx,
                        dropFromGz,
                        undefined,
                        preferredDropLane
                      )
                    ) {
                      if (spoilPrio === 'none') {
                        if (!preferLeastBuffered) {
                          chosenBeltIdx = bi;
                          break;
                        }
                        const curCnt = dstTarget!.inputBuffer[candItem.item] ?? 0;
                        if (curCnt < bestInputCount) {
                          bestInputCount = curCnt;
                          chosenBeltIdx = bi;
                          if (curCnt === 0) break;
                        }
                        continue;
                      }
                      const score = this.scoreInserterSpoilCandidate(
                        candItem.item,
                        candItem.spoilage01,
                        spoilPrio
                      );
                      if (
                        spoilPrio === 'spoiled_first'
                          ? score < bestScore
                          : score > bestScore
                      ) {
                        bestScore = score;
                        chosenBeltIdx = bi;
                      }
                    }
                  }
                  if (chosenBeltIdx !== -1) {
                    const candItem = srcM.beltItems[chosenBeltIdx];
                    if (candItem.uid === undefined) candItem.uid = this.host.nextBeltItemUid++;
                    m.targetBeltUid = candItem.uid;
                    m.pickupLane = candItem.lane === 1 ? 1 : 0;
                    m.inserterPhase = 'reaching';
                    m.armExtend = 0.05;
                  }
                }
              } else if (
                srcM.type === 'drill' ||
                srcM.type === 'furnace' ||
                srcM.type === 'assembler' ||
                srcM.variantItemId === 'nuclear_reactor' ||
                srcM.variantItemId === 'asteroid_collector' ||
                srcM.variantItemId === 'agricultural_tower' ||
                srcM.variantItemId === 'captive_sausage_dog_kennel' ||
                srcM.variantItemId === 'cargo_landing_pad' ||
                srcM.variantItemId === 'space_platform_hub' ||
                srcM.variantItemId === 'landing_pad_unloading_bay' ||
                isCapytorioStorageChest(srcM) ||
                isCapytorioResearchLab(srcM)
              ) {
                const storageSrc =
                  srcM.variantItemId === 'landing_pad_unloading_bay'
                    ? (this.host.orbitalLogistics?.resolveLinkedStorageAnchor(this.host.engine, srcM) ?? null)
                    : srcM;
                if (storageSrc) {
                  let foundStorageCand = false;
                  for (const k in storageSrc.outputBuffer) {
                    const cand = k as CapytorioItemId;
                    if (
                      (storageSrc.outputBuffer[cand] ?? 0) > 0 &&
                      this.host.doesInserterAllowItem(m, cand) &&
                      this.canInserterAcceptTargetItem(
                        dstTarget,
                        dstIsLandingPad,
                        dstCargoWagon,
                        dstLoco,
                        cand,
                        dropFromGx,
                        dropFromGz,
                        undefined,
                        preferredDropLane
                      )
                    ) {
                      m.targetBeltUid = undefined;
                      m.pickupLane = 0;
                      m.pickupLocalX = 0;
                      m.pickupLocalZ = defaultReachDist;
                      m.inserterPhase = 'reaching';
                      m.armExtend = 0.05;
                      foundStorageCand = true;
                      break;
                    }
                  }
                  if (
                    !foundStorageCand &&
                    this.canExtractInputTrashSpoilage(storageSrc) &&
                    this.host.doesInserterAllowItem(m, 'spoilage') &&
                    this.canInserterAcceptTargetItem(
                      dstTarget,
                      dstIsLandingPad,
                      dstCargoWagon,
                      dstLoco,
                      'spoilage',
                      dropFromGx,
                      dropFromGz,
                      undefined,
                      preferredDropLane
                    )
                  ) {
                    m.targetBeltUid = undefined;
                    m.pickupLane = 0;
                    m.pickupLocalX = 0;
                    m.pickupLocalZ = defaultReachDist;
                    m.inserterPhase = 'reaching';
                    m.armExtend = 0.05;
                  }
                }
              }
            } else if (srcCargoWagon && srcCargoWagon.car.cargoInventory) {
              for (const k in srcCargoWagon.car.cargoInventory) {
                const cand = k as CapytorioItemId;
                if (
                  (srcCargoWagon.car.cargoInventory[cand] ?? 0) > 0 &&
                  this.host.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    srcCargoWagon,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = undefined;
                  m.pickupLane = 0;
                  m.pickupLocalX = 0;
                  m.pickupLocalZ = defaultReachDist;
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            } else if (srcIsLandingPad) {
              for (const k in this.host.landingPadStorage) {
                const cand = k as CapytorioItemId;
                if (
                  (this.host.landingPadStorage[cand] ?? 0) > 0 &&
                  this.host.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = undefined;
                  m.pickupLane = 0;
                  m.pickupLocalX = 0;
                  m.pickupLocalZ = defaultReachDist;
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            } else if (srcKennel && srcKennel.storage) {
              for (const k in srcKennel.storage) {
                const cand = k as CapytorioItemId;
                if (
                  (srcKennel.storage[cand] ?? 0) > 0 &&
                  this.host.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = undefined;
                  m.pickupLane = 0;
                  m.pickupLocalX = 0;
                  m.pickupLocalZ = defaultReachDist;
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            } else if (this.host.spilledItems.length > 0) {
              const srcCenterX = srcGx * CAPYTORIO_TILE_SIZE;
              const srcCenterZ = srcGz * CAPYTORIO_TILE_SIZE;
              const halfTile = CAPYTORIO_TILE_SIZE * 0.65;
              const hitCount = this.host.spilledSpatialGrid.queryRectInto(
                srcCenterX - halfTile,
                srcCenterZ - halfTile,
                srcCenterX + halfTile,
                srcCenterZ + halfTile,
                this.host.spilledQueryScratch
              );
              for (let qi = 0; qi < hitCount; qi++) {
                const si = this.host.spilledQueryScratch[qi];
                const sp = this.host.spilledItems[si];
                if (!sp) continue;
                if (
                  sp.y <= 0.35 &&
                  Math.abs(sp.lx - srcCenterX) <= halfTile &&
                  Math.abs(sp.lz - srcCenterZ) <= halfTile &&
                  this.host.doesInserterAllowItem(m, sp.item) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    sp.item,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = -sp.uid;
                  m.pickupLane = 0;
                  const deltaX = sp.lx - m.gx * CAPYTORIO_TILE_SIZE;
                  const deltaZ = sp.lz - m.gz * CAPYTORIO_TILE_SIZE;
                  m.pickupLocalX = iRightDx * deltaX + iRightDz * deltaZ;
                  m.pickupLocalZ = -(iFwdDx * deltaX + iFwdDz * deltaZ);
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            }
          }
        }

        if (m.inserterPhase === 'reaching') {
          m.armSwing = 0;
          const isStackInserter = m.variantItemId === 'stack_inserter';
          const targetHandCount = effectiveStack;
          let heldNow = m.holdingItem ? Math.max(1, m.inserterHeldCount ?? 1) : 0;
          let remaining = Math.max(0, targetHandCount - heldNow);
          let targetReady = heldNow > 0;

          m.armExtend = Math.min(1.0, (m.armExtend ?? 0) + clampedDt * reachSpeed);
          const shouldGrabNow = (m.armExtend ?? 0) >= 1.0 && remaining > 0;

          if (hasValidDst && remaining > 0) {
            if (srcM) {
              if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
                let foundIdx = -1;
                if (spoilPrio === 'none' && !m.holdingItem) {
                  for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                    if (srcM.beltItems[bi].uid === m.targetBeltUid) {
                      foundIdx = bi;
                      break;
                    }
                  }
                }
                if (foundIdx === -1 && srcM.beltItems.length > 0) {
                  let bestScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
                  let bestInputCount = Infinity;
                  const preferLeastBuffered =
                    spoilPrio === 'none' &&
                    !m.holdingItem &&
                    dstTarget != null &&
                    (dstTarget.type === 'lab' || dstTarget.type === 'assembler');
                  for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                    const candItem = srcM.beltItems[bi];
                    if (m.holdingItem && candItem.item !== m.holdingItem) continue;
                    if (
                      this.host.doesInserterAllowItem(m, candItem.item) &&
                      this.canInserterAcceptTargetItem(
                        dstTarget,
                        dstIsLandingPad,
                        dstCargoWagon,
                        dstLoco,
                        candItem.item,
                        dropFromGx,
                        dropFromGz,
                        undefined,
                        preferredDropLane
                      )
                    ) {
                      if (spoilPrio === 'none') {
                        if (!preferLeastBuffered) {
                          foundIdx = bi;
                          m.targetBeltUid = candItem.uid;
                          break;
                        }
                        const curCnt = dstTarget!.inputBuffer[candItem.item] ?? 0;
                        if (curCnt < bestInputCount) {
                          bestInputCount = curCnt;
                          foundIdx = bi;
                          m.targetBeltUid = candItem.uid;
                          if (curCnt === 0) break;
                        }
                        continue;
                      }
                      const score = this.scoreInserterSpoilCandidate(
                        candItem.item,
                        candItem.spoilage01,
                        spoilPrio
                      );
                      if (spoilPrio === 'spoiled_first' ? score < bestScore : score > bestScore) {
                        bestScore = score;
                        foundIdx = bi;
                        m.targetBeltUid = candItem.uid;
                      }
                    }
                  }
                }
                if (foundIdx !== -1) {
                  const bItem = srcM.beltItems[foundIdx];
                  if (
                    (!m.holdingItem || bItem.item === m.holdingItem) &&
                    this.host.doesInserterAllowItem(m, bItem.item) &&
                    this.canInserterAcceptTargetItem(
                      dstTarget,
                      dstIsLandingPad,
                      dstCargoWagon,
                      dstLoco,
                      bItem.item,
                      dropFromGx,
                      dropFromGz,
                      undefined,
                      preferredDropLane
                    )
                  ) {
                    targetReady = true;
                    m.pickupLane = bItem.lane === 1 ? 1 : 0;
                    const sCurve = srcM.type === 'belt' ? this.host.getCachedBeltCurveShape(srcM, topoRev) : 'straight';
                    evalBeltItemLocalPose(sCurve, m.pickupLane, bItem.progress, poseScratch);
                    applyBeltItemSideGlideToPose(bItem, poseScratch);
                    const sDx = CAPYTORIO_DIR_DX[srcM.dir];
                    const sDz = CAPYTORIO_DIR_DZ[srcM.dir];
                    const sRightDx = -sDz;
                    const sRightDz = sDx;
                    const itemWorldDeltaX = (srcGx - m.gx) * CAPYTORIO_TILE_SIZE + sRightDx * poseScratch[0] - sDx * poseScratch[1];
                    const itemWorldDeltaZ = (srcGz - m.gz) * CAPYTORIO_TILE_SIZE + sRightDz * poseScratch[0] - sDz * poseScratch[1];
                    m.pickupLocalX = iRightDx * itemWorldDeltaX + iRightDz * itemWorldDeltaZ;
                    m.pickupLocalZ = -(iFwdDx * itemWorldDeltaX + iFwdDz * itemWorldDeltaZ);

                    if (shouldGrabNow) {
                      const pickedId = bItem.item;
                      const pickedSpoilable = this.host.spoilageSystem.isItemSpoilable(pickedId);
                      const firstSc = bItem.stackCount ?? 1;
                      const takeFirst = Math.min(firstSc, remaining);
                      if (takeFirst > 0) {
                        heldNow = takeIntoHand(m, pickedId, takeFirst, heldNow, pickedSpoilable, bItem.spoilage01);
                        remaining -= takeFirst;
                        let removedFirst: CapytorioBeltItem | undefined = undefined;
                        if (firstSc > takeFirst) {
                          bItem.stackCount = firstSc - takeFirst;
                        } else {
                          srcM.beltItems.splice(foundIdx, 1);
                          removedFirst = bItem;
                        }
                        this.host.markBeltTileExternallyMutated(srcM, undefined, removedFirst);
                      }
                      // Gather additional matching items currently on the belt tile up to targetHandCount
                      for (let bi = srcM.beltItems.length - 1; bi >= 0 && remaining > 0; bi--) {
                        const extraB = srcM.beltItems[bi];
                        if (extraB.item !== pickedId) continue;
                        const sc = extraB.stackCount ?? 1;
                        const takeExtra = Math.min(sc, remaining);
                        if (takeExtra <= 0) continue;
                        heldNow = takeIntoHand(m, pickedId, takeExtra, heldNow, pickedSpoilable, extraB.spoilage01);
                        remaining -= takeExtra;
                        let removedExtra: CapytorioBeltItem | undefined = undefined;
                        if (sc > takeExtra) {
                          extraB.stackCount = sc - takeExtra;
                        } else {
                          srcM.beltItems.splice(bi, 1);
                          removedExtra = extraB;
                        }
                        this.host.markBeltTileExternallyMutated(srcM, undefined, removedExtra);
                      }
                    }
                  }
                }
              } else if (
                srcM.type === 'drill' ||
                srcM.type === 'furnace' ||
                srcM.type === 'assembler' ||
                srcM.variantItemId === 'nuclear_reactor' ||
                srcM.variantItemId === 'asteroid_collector' ||
                srcM.variantItemId === 'agricultural_tower' ||
                srcM.variantItemId === 'captive_sausage_dog_kennel' ||
                srcM.variantItemId === 'cargo_landing_pad' ||
                srcM.variantItemId === 'space_platform_hub' ||
                srcM.variantItemId === 'landing_pad_unloading_bay' ||
                isCapytorioStorageChest(srcM) ||
                isCapytorioResearchLab(srcM)
              ) {
                const storageSrc =
                  srcM.variantItemId === 'landing_pad_unloading_bay'
                    ? (this.host.orbitalLogistics?.resolveLinkedStorageAnchor(this.host.engine, srcM) ?? null)
                    : srcM;
                m.pickupLocalX = 0;
                m.pickupLocalZ = defaultReachDist;
                if (storageSrc) {
                  const isSlotContainer = isSlotTrackedOutputContainer(storageSrc);
                  let chosenCand: CapytorioItemId | null = null;
                  let chosenFreshness: number | undefined = undefined;
                  let chosenFromInput = false;
                  let bestScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
                  for (const k in storageSrc.outputBuffer) {
                    const cand = k as CapytorioItemId;
                    if (m.holdingItem && cand !== m.holdingItem) continue;
                    if (
                      (storageSrc.outputBuffer[cand] ?? 0) > 0 &&
                      this.host.doesInserterAllowItem(m, cand) &&
                      this.canInserterAcceptTargetItem(
                        dstTarget,
                        dstIsLandingPad,
                        dstCargoWagon,
                        dstLoco,
                        cand,
                        dropFromGx,
                        dropFromGz,
                        undefined,
                        preferredDropLane
                      )
                    ) {
                      const bucketFresh = this.host.spoilageSystem.isItemSpoilable(cand)
                        ? this.host.spoilageSystem.getMachineOutputFreshness01(
                            storageSrc.id,
                            cand,
                            isSlotContainer,
                            spoilPrio
                          )
                        : undefined;
                      if (spoilPrio === 'none') {
                        chosenCand = cand;
                        chosenFreshness = bucketFresh;
                        break;
                      }
                      const score = this.scoreInserterSpoilCandidate(cand, bucketFresh, spoilPrio);
                      if (spoilPrio === 'spoiled_first' ? score < bestScore : score > bestScore) {
                        bestScore = score;
                        chosenCand = cand;
                        chosenFreshness = bucketFresh;
                      }
                    }
                  }
                  if (
                    this.canExtractInputTrashSpoilage(storageSrc) &&
                    (!m.holdingItem || m.holdingItem === 'spoilage') &&
                    this.host.doesInserterAllowItem(m, 'spoilage') &&
                    this.canInserterAcceptTargetItem(
                      dstTarget,
                      dstIsLandingPad,
                      dstCargoWagon,
                      dstLoco,
                      'spoilage',
                      dropFromGx,
                      dropFromGz,
                      undefined,
                      preferredDropLane
                    )
                  ) {
                    if (!chosenCand) {
                      chosenCand = 'spoilage';
                      chosenFreshness = undefined;
                      chosenFromInput = true;
                    } else if (spoilPrio !== 'none') {
                      const score = this.scoreInserterSpoilCandidate('spoilage', undefined, spoilPrio);
                      if (spoilPrio === 'spoiled_first' ? score < bestScore : score > bestScore) {
                        bestScore = score;
                        chosenCand = 'spoilage';
                        chosenFreshness = undefined;
                        chosenFromInput = true;
                      }
                    }
                  }
                  if (chosenCand) {
                    targetReady = true;
                    if (shouldGrabNow) {
                      const srcBuf = chosenFromInput
                        ? storageSrc.inputBuffer
                        : storageSrc.outputBuffer;
                      const avail = srcBuf[chosenCand] ?? 0;
                      const take = Math.min(avail, remaining);
                      if (take > 0) {
                        const isSpoil = this.host.spoilageSystem.isItemSpoilable(chosenCand);
                        let takeFresh = chosenFreshness;
                        if (!chosenFromInput && isSlotContainer && isSpoil) {
                          this.host.spoilageSystem.extractFromContainerSlots(
                            CapytorioSpoilageSystem.chestSlotKey(storageSrc.id, chosenCand),
                            chosenCand,
                            take,
                            spoilPrio,
                            this.host.spoilageSlotExtractScratch
                          );
                          takeFresh = this.host.spoilageSlotExtractScratch.freshness01;
                        }
                        heldNow = takeIntoHand(m, chosenCand, take, heldNow, isSpoil, takeFresh);
                        remaining -= take;
                        const nextAvail = avail - take;
                        if (nextAvail <= 0) {
                          delete srcBuf[chosenCand];
                        } else {
                          srcBuf[chosenCand] = nextAvail;
                        }
                      }
                    }
                  }
                }
              }
            } else if (srcCargoWagon && srcCargoWagon.car.cargoInventory) {
              m.pickupLocalX = 0;
              m.pickupLocalZ = defaultReachDist;
              let chosenWagonCand: CapytorioItemId | null = null;
              let bestWagonScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
              for (const k in srcCargoWagon.car.cargoInventory) {
                const cand = k as CapytorioItemId;
                if (m.holdingItem && cand !== m.holdingItem) continue;
                if (
                  (srcCargoWagon.car.cargoInventory[cand] ?? 0) > 0 &&
                  this.host.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    srcCargoWagon,
                    preferredDropLane
                  )
                ) {
                  if (spoilPrio === 'none') {
                    chosenWagonCand = cand;
                    break;
                  }
                  const wFresh = this.host.spoilageSystem.isItemSpoilable(cand)
                    ? this.host.spoilageSystem.peekContainerSlotFreshness01(
                        CapytorioSpoilageSystem.wagonSlotKey(
                          srcCargoWagon.train.id,
                          srcCargoWagon.car.id,
                          cand
                        ),
                        spoilPrio
                      )
                    : undefined;
                  const score = this.scoreInserterSpoilCandidate(cand, wFresh, spoilPrio);
                  if (spoilPrio === 'spoiled_first' ? score < bestWagonScore : score > bestWagonScore) {
                    bestWagonScore = score;
                    chosenWagonCand = cand;
                  }
                }
              }
              if (chosenWagonCand) {
                targetReady = true;
                if (shouldGrabNow) {
                  const ext = this.host.railNetwork!.extractFromCargoWagon(
                    srcCargoWagon.train.id,
                    srcCargoWagon.car.id,
                    chosenWagonCand,
                    remaining,
                    this.host.cargoExtractScratch
                  );
                  if (ext && ext.count > 0) {
                    const isSpoil = this.host.spoilageSystem.isItemSpoilable(ext.itemId);
                    let takeFresh: number | undefined = undefined;
                    if (isSpoil) {
                      this.host.spoilageSystem.extractFromContainerSlots(
                        CapytorioSpoilageSystem.wagonSlotKey(
                          srcCargoWagon.train.id,
                          srcCargoWagon.car.id,
                          ext.itemId
                        ),
                        ext.itemId,
                        ext.count,
                        spoilPrio,
                        this.host.spoilageSlotExtractScratch
                      );
                      takeFresh = this.host.spoilageSlotExtractScratch.freshness01;
                    }
                    heldNow = takeIntoHand(m, ext.itemId, ext.count, heldNow, isSpoil, takeFresh);
                    remaining -= ext.count;
                  }
                }
              }
            } else if (srcIsLandingPad) {
              m.pickupLocalX = 0;
              m.pickupLocalZ = defaultReachDist;
              for (const k in this.host.landingPadStorage) {
                const cand = k as CapytorioItemId;
                if (m.holdingItem && cand !== m.holdingItem) continue;
                const avail = this.host.landingPadStorage[cand] ?? 0;
                if (
                  avail > 0 &&
                  this.host.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  targetReady = true;
                  if (shouldGrabNow) {
                    const take = Math.min(avail, remaining);
                    if (take > 0) {
                      heldNow = takeIntoHand(m, cand, take, heldNow, false, undefined);
                      remaining -= take;
                      const nextAvail = avail - take;
                      if (nextAvail <= 0) delete this.host.landingPadStorage[cand];
                      else this.host.landingPadStorage[cand] = nextAvail;
                    }
                  }
                  break;
                }
              }
            } else if (srcKennel && srcKennel.storage) {
              m.pickupLocalX = 0;
              m.pickupLocalZ = defaultReachDist;
              for (const k in srcKennel.storage) {
                const cand = k as CapytorioItemId;
                if (m.holdingItem && cand !== m.holdingItem) continue;
                if (
                  (srcKennel.storage[cand] ?? 0) > 0 &&
                  this.host.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  targetReady = true;
                  if (shouldGrabNow) {
                    const takenCount =
                      this.host.sausageDogSystem?.takeSingleItemFromKennel?.(srcKennel.id, cand, remaining) ?? 0;
                    if (takenCount > 0) {
                      heldNow = takeIntoHand(m, cand, takenCount, heldNow, false, undefined);
                      remaining -= takenCount;
                      this.host.wakeMachinesAroundKennel(srcKennel.gx, srcKennel.gz);
                    }
                  }
                  break;
                }
              }
            } else if (this.host.spilledItems.length > 0) {
              const targetSpillUid = m.targetBeltUid !== undefined && m.targetBeltUid < 0 ? -m.targetBeltUid : -1;
              const srcCenterX = srcGx * CAPYTORIO_TILE_SIZE;
              const srcCenterZ = srcGz * CAPYTORIO_TILE_SIZE;
              const halfTile = CAPYTORIO_TILE_SIZE * 0.65;
              let foundIdx = -1;
              if (targetSpillUid > 0 && !m.holdingItem) {
                for (let si = 0; si < this.host.spilledItems.length; si++) {
                  if (this.host.spilledItems[si].uid === targetSpillUid) {
                    foundIdx = si;
                    break;
                  }
                }
              }
              if (foundIdx === -1) {
                for (let si = 0; si < this.host.spilledItems.length; si++) {
                  const sp = this.host.spilledItems[si];
                  if (m.holdingItem && sp.item !== m.holdingItem) continue;
                  if (
                    sp.y <= 0.35 &&
                    Math.abs(sp.lx - srcCenterX) <= halfTile &&
                    Math.abs(sp.lz - srcCenterZ) <= halfTile &&
                    this.host.doesInserterAllowItem(m, sp.item) &&
                    this.canInserterAcceptTargetItem(
                      dstTarget,
                      dstIsLandingPad,
                      dstCargoWagon,
                      dstLoco,
                      sp.item,
                      dropFromGx,
                      dropFromGz,
                      undefined,
                      preferredDropLane
                    )
                  ) {
                    foundIdx = si;
                    m.targetBeltUid = -sp.uid;
                    break;
                  }
                }
              }
              if (foundIdx !== -1) {
                const sp = this.host.spilledItems[foundIdx];
                if (
                  (!m.holdingItem || sp.item === m.holdingItem) &&
                  this.host.doesInserterAllowItem(m, sp.item) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    sp.item,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  targetReady = true;
                  const deltaX = sp.lx - m.gx * CAPYTORIO_TILE_SIZE;
                  const deltaZ = sp.lz - m.gz * CAPYTORIO_TILE_SIZE;
                  m.pickupLocalX = iRightDx * deltaX + iRightDz * deltaZ;
                  m.pickupLocalZ = -(iFwdDx * deltaX + iFwdDz * deltaZ);
                  if (shouldGrabNow) {
                    const pickedId = sp.item;
                    heldNow = takeIntoHand(m, pickedId, 1, heldNow, false, undefined);
                    remaining -= 1;
                    this.host.spilledItems.splice(foundIdx, 1);
                    // Gather additional matching spilled items in pickup footprint up to targetHandCount
                    for (let si = this.host.spilledItems.length - 1; si >= 0 && remaining > 0; si--) {
                      const extraSp = this.host.spilledItems[si];
                      if (
                        extraSp.item === pickedId &&
                        extraSp.y <= 0.35 &&
                        Math.abs(extraSp.lx - srcCenterX) <= halfTile &&
                        Math.abs(extraSp.lz - srcCenterZ) <= halfTile
                      ) {
                        heldNow += 1;
                        m.inserterHeldCount = heldNow;
                        remaining -= 1;
                        this.host.spilledItems.splice(si, 1);
                      }
                    }
                    this.host.spilledSpatialGridDirty = true;
                  }
                }
              }
            }
          }

          if (m.holdingItem && heldNow > 0) {
            // Factorio 2.1.26 Space Age: stack_inserter strictly enforces wait_for_full_hand
            // before swinging to drop; all other inserters swing immediately once holding items.
            const handFull = heldNow >= targetHandCount;
            if (!isStackInserter || handFull) {
              m.targetBeltUid = undefined;
              m.inserterPhase = 'carrying';
              m.armExtend = 1.0;
              m.armSwing = 0;
              if (
                !this.host.emittedBioSlurpThisTick &&
                this.host.bioSettings.visualTheme === 'bio' &&
                this.host.activeStepCallbacks?.onBioInserterSlurp
              ) {
                const lx = m.gx * CAPYTORIO_TILE_SIZE;
                const lz = m.gz * CAPYTORIO_TILE_SIZE;
                const dx = lx - this.host.heroLx;
                const dz = lz - this.host.heroLz;
                if (dx * dx + dz * dz < 42 * 42) {
                  this.host.emittedBioSlurpThisTick = true;
                  this.host.activeStepCallbacks.onBioInserterSlurp(lx, lz);
                }
              }
            } else {
              m.armExtend = 1.0;
              m.targetBeltUid = undefined;
            }
          } else if (!targetReady) {
            m.inserterPhase = 'idle_pickup';
            m.armExtend = 0;
            m.targetBeltUid = undefined;
          }
        } else if (m.inserterPhase === 'carrying') {
          if (!m.holdingItem) {
            m.inserterHeldCount = 0;
            m.inserterPhase = 'returning';
          } else {
            m.armSwing = Math.min(1.0, m.armSwing + clampedDt * swingSpeed);
            m.armExtend = 1.0;
            if (m.armSwing >= 1.0 && hasValidDst) {
              let held = Math.max(1, m.inserterHeldCount ?? 1);
              const dstIsBeltLike =
                dstTarget !== undefined &&
                (dstTarget.type === 'belt' || dstTarget.type === 'splitter' || dstTarget.type === 'tunnel');

              if (dstIsBeltLike && dstTarget) {
                const dropCount =
                  m.variantItemId === 'stack_inserter'
                    ? Math.min(held, this.host.getBeltStackHeight())
                    : 1;
                const delivered = this.tryAcceptItemIntoTarget(
                  dstTarget,
                  m.holdingItem,
                  dropFromGx,
                  dropFromGz,
                  preferredDropLane,
                  undefined,
                  true,
                  dropCount,
                  m.holdingSpoilage01
                );
                if (delivered) {
                  held -= dropCount;
                }
              } else {
                const heldIsSpoilable = this.host.spoilageSystem.isItemSpoilable(m.holdingItem);
                let kennelDeposited = false;
                while (held > 0) {
                  const delivered = dstTarget
                    ? this.tryAcceptItemIntoTarget(
                        dstTarget,
                        m.holdingItem,
                        dropFromGx,
                        dropFromGz,
                        preferredDropLane,
                        undefined,
                        true,
                        1,
                        m.holdingSpoilage01
                      )
                    : dstIsLandingPad
                      ? this.host.tryAcceptItemIntoLandingPad(m.holdingItem, 1)
                      : dstCargoWagon
                        ? this.host.railNetwork!.insertIntoCargoWagon(
                            dstCargoWagon.train.id,
                            dstCargoWagon.car.id,
                            m.holdingItem,
                            1
                          ) > 0
                        : dstLoco
                          ? this.host.railNetwork!.insertFuelIntoLocomotive(
                              dstLoco.trainId,
                              dstLoco.carId,
                              m.holdingItem,
                              1
                            ) > 0
                          : dstKennel
                            ? (this.host.sausageDogSystem?.depositItemIntoKennel?.(
                                dstKennel.id,
                                m.holdingItem,
                                1,
                                true
                              ) ?? 0) > 0
                            : false;
                  if (!delivered) break;
                  if (dstCargoWagon && heldIsSpoilable) {
                    this.host.spoilageSystem.insertIntoContainerSlots(
                      CapytorioSpoilageSystem.wagonSlotKey(
                        dstCargoWagon.train.id,
                        dstCargoWagon.car.id,
                        m.holdingItem
                      ),
                      m.holdingItem,
                      1,
                      m.holdingSpoilage01 ?? 1.0
                    );
                  }
                  if (!dstTarget && !dstIsLandingPad && !dstCargoWagon && !dstLoco && dstKennel) {
                    kennelDeposited = true;
                  }
                  held -= 1;
                }
                if (kennelDeposited && dstKennel) {
                  this.host.wakeMachinesAroundKennel(dstKennel.gx, dstKennel.gz);
                }
              }

              if (held <= 0) {
                m.holdingItem = null;
                m.inserterHeldCount = 0;
                m.holdingSpoilage01 = undefined;
                m.armSwing = 1.0;
                m.inserterPhase = 'returning';
              } else {
                m.inserterHeldCount = held;
              }
            }
          }
        } else if (m.inserterPhase === 'returning') {
          m.armSwing = Math.max(0, m.armSwing - clampedDt * returnSpeed);
          m.armExtend = Math.max(0, (m.armExtend ?? 1.0) - clampedDt * returnSpeed * 1.4);
          if (m.armSwing <= 0.001) {
            m.armSwing = 0;
            m.armExtend = 0;
            m.inserterPhase = 'idle_pickup';
          }
        }
    return false;
  }
}
