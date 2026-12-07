import {
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TECHS,
  RECIPE_BY_ID,
  TECH_BY_ID,
  canMachineCraftRecipe,
  getCapytorioChestSlotCount,
  getCapytorioFootprint,
  isCapytorioFluidId,
  isCapytorioFunctionalInserter,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioTechId,
} from './CapytorioData';
import {
  CAPYTORIO_BELT_MAX_ITEMS_PER_TILE,
  MAX_CAPYTORIO_BLUEPRINT_LIBRARY,
  MAX_CAPYTORIO_SPILLED_ITEMS,
  MAX_RECENT_CAPYTORIO_TOOLS,
  isCapytorioModuleItem,
  resolveCapytorioPlaceableSpec,
  tileKey,
  type CapytorioBlueprintEntry,
  type CapytorioCraftQueueItem,
  type CapytorioEntitySettingsClipboard,
  type CapytorioHistoryEntry,
  type CapytorioMachine,
  type CapytorioSavedBlueprint,
  type CapytorioSerializedState,
  type CapytorioSpilledItem,
} from '../sim/CapytorioFactoryEngine';
import { buildBlueprintLabel, computeBlueprintBounds } from './CapytorioBlueprintService';
import {
  cloneCapytorioMapGenConfig,
  sanitizeCapytorioMapGenConfig,
  type CapytorioMapGenConfig,
} from './FactorioMapExchangeCodec';
import {
  isCapytorioQualityId,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import type {
  CapytorioCircuitNetwork,
} from '../networks/CapytorioCircuitNetwork';
import {
  ARMOR_GRID_DIMENSIONS,
  EQUIPMENT_ITEM_SPECS,
  type ArmorVariantId,
  type EquipmentItemId,
  type PersonalEquipmentGridState,
} from '../networks/CapytorioBotNetwork';
import type {
  CapytorioRailsSerializedData,
  CapytorioVehiclesSerializedData,
} from '../rail/CapytorioRailContracts';
import type {
  CapytorioHandheldWeaponId,
  CapytorioHeroWeaponLoadoutState,
  CapytorioSausageDogsSerializedData,
} from '../dogs/CapytorioDogContracts';
import {
  MAX_RESEARCH_QUEUE_SLOTS,
  isTechMaxedOut,
  migrateAndExpandUnlockedTechs,
} from './CapytorioTechModifiers';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import type {
  CapytorioOrbitalRequest,
  CapytorioRocketSiloPhase,
  CapytorioRocketSiloState,
} from '../space/CapytorioSpaceContracts';
import type { CapytorioSurfaceId } from '../sim/CapytorioSurfaceState';
import {
  deserializeFallenTrees,
  serializeFallenTrees,
  type CapytorioFallenTree,
} from '../dogs/CapytorioFallenTreeSystem';

const VALID_SILO_PHASES: ReadonlySet<string> = new Set<CapytorioRocketSiloPhase>([
  'building',
  'ready',
  'launching',
  'resetting',
]);

const VALID_PLANET_IDS_SERIALIZER: ReadonlySet<string> = new Set<CapytorioPlanetId>([
  'nauvis',
  'vulcanus',
  'gleba',
  'fulgora',
  'aquilo',
]);

export interface CapytorioSerializerHost {
  surfaceId?: CapytorioSurfaceId;
  triggerProgress?: Record<string, number>;
  visitedPlanets?: Set<CapytorioPlanetId>;
  machines: Map<string, CapytorioMachine>;
  occupancyGrid: Map<string, CapytorioMachine>;
  spilledItems: CapytorioSpilledItem[];
  fallenTrees: CapytorioFallenTree[];
  oreRemainingOverrides: Map<string, number>;
  harvestedTrees: Set<string>;
  clearedCliffs?: Set<string>;
  surfaceTileOverlays?: import('../networks/CapytorioSurfaceTileLayer').CapytorioSurfaceTileOverlayMap;
  clearClearedCliffs?(): void;
  markCliffCleared?(gx: number, gz: number): void;
  recentTools: string[];
  pocketItems: Partial<Record<CapytorioItemId, number>>;
  landingPadStorage: Partial<Record<CapytorioItemId, number>>;
  unlockedTechs: Set<CapytorioTechId>;
  activeTechId: CapytorioTechId | null;
  techDelivered: Partial<Record<CapytorioItemId, number>>;
  completedMilestones: Set<string>;
  blueprintLibrary: CapytorioSavedBlueprint[];
  activeBlueprintId: string | null;
  altModeEnabled: boolean;
  rocketLaunches: number;
  researchProductivityLevel?: number;
  repeatableTechLevels?: Record<string, number>;
  researchQueue?: CapytorioTechId[];
  refreshTechModifiers?: () => void;
  totalProduced: number;
  score: number;
  lastReportedScore: number;
  pasteAnchor: { gx: number; gz: number } | null;
  undoStack: CapytorioHistoryEntry[];
  redoStack: CapytorioHistoryEntry[];
  activeHistoryBatch: unknown;
  craftingQueue: CapytorioCraftQueueItem[];
  entitySettingsClipboard: CapytorioEntitySettingsClipboard | null;
  topologyRevision: number;
  circuitNetwork?: CapytorioCircuitNetwork;
  equipmentGrid?: PersonalEquipmentGridState;
  heroWeaponLoadout?: CapytorioHeroWeaponLoadoutState;
  allocateMachineId(): number;
  allocateBeltItemUid(): number;
  allocateSpilledItemUid(): number;
  allocateFallenTreeUid(): number;
  allocateBlueprintUid(): number;
  getRecentTools(): string[];
  canFootprintFit(
    gx: number,
    gz: number,
    width: number,
    height: number,
    ignoreMachine?: CapytorioMachine,
    allowWater?: boolean,
    allowReplaceBelts?: boolean,
    allowReplacePipes?: boolean,
    variantItemId?: string
  ): boolean;
  getMachineModuleSlotLimit(m: CapytorioMachine): number;
  registerMachineOccupancy(m: CapytorioMachine): void;
  getMapGenConfig(): CapytorioMapGenConfig;
  setMapGenConfig(config: CapytorioMapGenConfig): void;
  serializeRails?(): CapytorioRailsSerializedData | undefined;
  serializeVehicles?(): CapytorioVehiclesSerializedData | undefined;
  serializeSausageDogs?(): CapytorioSausageDogsSerializedData | undefined;
  serializePlanetExtensions?(): import('../planets/CapytorioPlanetContracts').CapytorioPlanetSerializedExtensions | undefined;
  hydrateRails?(data: CapytorioRailsSerializedData | undefined): void;
  hydrateVehicles?(data: CapytorioVehiclesSerializedData | undefined): void;
  hydrateSausageDogs?(data: CapytorioSausageDogsSerializedData | undefined): void;
  hydratePlanetExtensions?(
    data: import('../planets/CapytorioPlanetContracts').CapytorioPlanetSerializedExtensions | undefined
  ): void;
  markHydratedAndRecomputePower(): void;
}

function compactItemBufferForSave(
  buf: Partial<Record<CapytorioItemId, number>> | undefined
): Partial<Record<CapytorioItemId, number>> | undefined {
  if (!buf) return undefined;
  let out: Partial<Record<CapytorioItemId, number>> | undefined;
  for (const [k, v] of Object.entries(buf) as Array<[CapytorioItemId, number]>) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      if (!out) out = {};
      out[k] = v;
    }
  }
  return out;
}

export function serializeCapytorioEngineState(
  host: CapytorioSerializerHost
): CapytorioSerializedState {
  const circuitWiresOut =
    host.circuitNetwork && host.circuitNetwork.wires.length > 0
      ? host.circuitNetwork.wires.map((w) => ({ ...w }))
      : undefined;
  const circuitReferencedIds = circuitWiresOut ? new Set<number>() : null;
  if (circuitWiresOut && circuitReferencedIds) {
    for (let i = 0; i < circuitWiresOut.length; i++) {
      const w = circuitWiresOut[i];
      circuitReferencedIds.add(w.machineIdA);
      circuitReferencedIds.add(w.machineIdB);
    }
  }

  const machinesOut: CapytorioSerializedState['machines'] = [];
  for (const m of host.machines.values()) {
    const starterVariant = CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    const resolvedVariant = m.variantItemId ?? starterVariant;
    const defaultTierMult = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[resolvedVariant]?.tierMult ?? 1.0;
    const machineTierMult = m.tierMult ?? defaultTierMult;
    const compactIn = compactItemBufferForSave(m.inputBuffer);
    const compactOut = compactItemBufferForSave(m.outputBuffer);
    const compactBeltItems =
      m.beltItems.length > 0
        ? m.beltItems.map((bi) => ({
            item: bi.item,
            ...(bi.quality && bi.quality !== 'normal' ? { quality: bi.quality } : {}),
            progress: +bi.progress.toFixed(2),
            ...(bi.lane === 1 ? { lane: 1 as const } : {}),
            ...(bi.squish ? { squish: +bi.squish.toFixed(2) } : {}),
            ...(bi.edgeProgress ? { edgeProgress: +bi.edgeProgress.toFixed(2) } : {}),
            ...(bi.stackCount && bi.stackCount > 1 ? { stackCount: Math.min(4, Math.floor(bi.stackCount)) } : {}),
            ...(typeof bi.spoilage01 === 'number' && bi.spoilage01 < 0.999
              ? { spoilage01: +Math.max(0, Math.min(1, bi.spoilage01)).toFixed(3) }
              : {}),
          }))
        : undefined;

    machinesOut.push({
      ...(circuitReferencedIds?.has(m.id) ? { id: m.id } : {}),
      type: m.type,
      ...(resolvedVariant !== starterVariant ? { variantItemId: resolvedVariant } : {}),
      ...(Math.abs(machineTierMult - defaultTierMult) > 1e-4 ? { tierMult: machineTierMult } : {}),
      gx: m.gx,
      gz: m.gz,
      dir: m.dir,
      ...(m.flipped ? { flipped: true } : {}),
      ...(m.recipeId ? { recipeId: m.recipeId } : {}),
      ...(m.recipeQuality && m.recipeQuality !== 'normal' ? { recipeQuality: m.recipeQuality } : {}),
      ...(m.quality && m.quality !== 'normal' ? { quality: m.quality } : {}),
      ...(m.scienceDrainRemainder && m.scienceDrainRemainder > 0.001
        ? { scienceDrainRemainder: +Math.max(0, Math.min(1, m.scienceDrainRemainder)).toFixed(3) }
        : {}),
      ...(m.splitterInputPriority && m.splitterInputPriority !== 'none'
        ? { splitterInputPriority: m.splitterInputPriority }
        : {}),
      ...(m.splitterOutputPriority && m.splitterOutputPriority !== 'none'
        ? { splitterOutputPriority: m.splitterOutputPriority }
        : {}),
      ...(m.splitterFilterItem ? { splitterFilterItem: m.splitterFilterItem } : {}),
      ...(m.inserterFilterMode && m.inserterFilterMode !== 'whitelist'
        ? { inserterFilterMode: m.inserterFilterMode }
        : {}),
      ...(m.inserterFilters && m.inserterFilters.length > 0
        ? { inserterFilters: [...m.inserterFilters] }
        : {}),
      ...(typeof m.inserterStackLimit === 'number'
        ? { inserterStackLimit: m.inserterStackLimit }
        : {}),
      ...(typeof m.chestSlotLimit === 'number' ? { chestSlotLimit: m.chestSlotLimit } : {}),
      ...(m.manualDepositHold ? { manualDepositHold: true } : {}),
      ...(m.modules && m.modules.length > 0 ? { modules: [...m.modules] } : {}),
      ...(typeof m.integrity === 'number' && m.integrity < 100 ? { integrity: m.integrity } : {}),
      ...(typeof m.integrity01 === 'number' && Number.isFinite(m.integrity01) && m.integrity01 < 0.999
        ? { integrity01: +Math.max(0.25, Math.min(1, m.integrity01)).toFixed(3) }
        : {}),
      ...(m.variantItemId === 'accumulator' &&
      typeof m.accumulatorEnergyMj === 'number' &&
      m.accumulatorEnergyMj > 0
        ? { accumulatorEnergyMj: +m.accumulatorEnergyMj.toFixed(3) }
        : {}),
      ...(typeof m.fuelTimer === 'number' && Number.isFinite(m.fuelTimer) && m.fuelTimer > 0.01
        ? { fuelTimer: +m.fuelTimer.toFixed(2) }
        : {}),
      ...(typeof m.temperatureC === 'number' &&
      Number.isFinite(m.temperatureC) &&
      m.temperatureC > 15.1
        ? { temperatureC: +Math.min(1000, m.temperatureC).toFixed(1) }
        : {}),
      ...(m.constantConfig
        ? {
            constantConfig: {
              enabled: m.constantConfig.enabled,
              signals: m.constantConfig.signals.map((s) => ({ ...s })),
            },
          }
        : {}),
      ...(m.arithmeticConfig ? { arithmeticConfig: { ...m.arithmeticConfig } } : {}),
      ...(m.deciderConfig
        ? {
            deciderConfig: {
              conditions: m.deciderConfig.conditions.map((c) => ({ ...c })),
              outputs: m.deciderConfig.outputs.map((o) => ({ ...o })),
            },
          }
        : {}),
      ...(m.selectorConfig ? { selectorConfig: { ...m.selectorConfig } } : {}),
      ...(m.circuitBehavior
        ? {
            circuitBehavior: {
              ...m.circuitBehavior,
              condition: m.circuitBehavior.condition ? { ...m.circuitBehavior.condition } : undefined,
            },
          }
        : {}),
      ...(m.powerSwitchClosed === false ? { powerSwitchClosed: false } : {}),
      ...(m.speakerConfig ? { speakerConfig: { ...m.speakerConfig } } : {}),
      ...(m.displayPanelConfig
        ? {
            displayPanelConfig: {
              ...m.displayPanelConfig,
              ...(m.displayPanelConfig.rules
                ? {
                    rules: m.displayPanelConfig.rules.map((r) => ({
                      ...r,
                      condition: { ...r.condition },
                    })),
                  }
                : {}),
            },
          }
        : {}),
      ...(m.logisticConfig
        ? {
            logisticConfig: {
              requests: m.logisticConfig.requests
                ? m.logisticConfig.requests.map((r) => ({ ...r }))
                : undefined,
              requestFromBuffers: m.logisticConfig.requestFromBuffers,
              trashUnrequested: m.logisticConfig.trashUnrequested,
              storageFilter: m.logisticConfig.storageFilter,
            },
          }
        : {}),
      ...(m.fluidBoxes && m.fluidBoxes.some((fb) => fb.fluidId && fb.amount > 1e-4)
        ? {
            fluidBoxes: m.fluidBoxes.map((fb) => ({
              fluidId: fb.fluidId,
              amount: +Math.max(0, fb.amount).toFixed(2),
              temperature: +Math.max(15, Math.min(1000, fb.temperature)).toFixed(1),
            })),
          }
        : {}),
      ...(m.variantItemId === 'rocket_silo' && m.siloState
        ? {
            siloState: {
              rocketPartsBuilt: Math.max(0, Math.min(50, Math.floor(m.siloState.rocketPartsBuilt))),
              phase: VALID_SILO_PHASES.has(m.siloState.phase) ? m.siloState.phase : 'building',
              ...(typeof m.siloState.launchAnimTimer === 'number' &&
              Number.isFinite(m.siloState.launchAnimTimer) &&
              m.siloState.launchAnimTimer > 0
                ? { launchAnimTimer: +m.siloState.launchAnimTimer.toFixed(2) }
                : {}),
              autoFulfillRequests: Boolean(m.siloState.autoFulfillRequests),
              cargoInventory: { ...m.siloState.cargoInventory },
              ...(m.siloState.targetPlatformId
                ? { targetPlatformId: m.siloState.targetPlatformId }
                : {}),
            },
          }
        : {}),
      ...(m.orbitalRequests && m.orbitalRequests.length > 0
        ? { orbitalRequests: m.orbitalRequests.map((r) => ({ ...r })) }
        : {}),
      ...(compactIn ? { inputBuffer: compactIn } : {}),
      ...(compactOut ? { outputBuffer: compactOut } : {}),
      ...(compactBeltItems ? { beltItems: compactBeltItems } : {}),
    });
  }
  let spilledOut: CapytorioSerializedState['spilledItems'];
  if (host.spilledItems.length > 0) {
    const out: NonNullable<CapytorioSerializedState['spilledItems']> = [];
    // Always preserve protected recovery items first so they are never dropped on serialize
    for (let i = 0; i < host.spilledItems.length; i++) {
      const sp = host.spilledItems[i];
      if (!sp.isProtectedRecovery) continue;
      out.push({
        item: sp.item,
        lx: +sp.lx.toFixed(2),
        y: +sp.y.toFixed(2),
        lz: +sp.lz.toFixed(2),
        ry: +sp.ry.toFixed(2),
        isProtectedRecovery: true,
      });
    }
    for (let i = 0; i < host.spilledItems.length && out.length < MAX_CAPYTORIO_SPILLED_ITEMS; i++) {
      const sp = host.spilledItems[i];
      if (sp.isProtectedRecovery) continue;
      out.push({
        item: sp.item,
        lx: +sp.lx.toFixed(2),
        y: +sp.y.toFixed(2),
        lz: +sp.lz.toFixed(2),
        ry: +sp.ry.toFixed(2),
      });
    }
    if (out.length > 0) {
      spilledOut = out;
    }
  }
  const blueprintsOut =
    host.blueprintLibrary.length > 0
      ? host.blueprintLibrary.slice(0, MAX_CAPYTORIO_BLUEPRINT_LIBRARY).map((bp) => ({
          id: bp.id,
          label: bp.label,
          sourceMode: bp.sourceMode,
          createdAt: bp.createdAt,
          width: bp.width,
          height: bp.height,
          entries: bp.entries.map((e) => ({
            dx: e.dx,
            dz: e.dz,
            toolId: e.toolId,
            baseType: e.baseType,
            dir: e.dir,
            ...(e.flipped ? { flipped: true } : {}),
            ...(e.quality && e.quality !== 'normal' ? { quality: e.quality } : {}),
            ...(e.tunnelType ? { tunnelType: e.tunnelType } : {}),
            ...(e.recipeId ? { recipeId: e.recipeId } : {}),
            ...(e.recipeQuality && e.recipeQuality !== 'normal' ? { recipeQuality: e.recipeQuality } : {}),
            ...(e.splitterInputPriority && e.splitterInputPriority !== 'none'
              ? { splitterInputPriority: e.splitterInputPriority }
              : {}),
            ...(e.splitterOutputPriority && e.splitterOutputPriority !== 'none'
              ? { splitterOutputPriority: e.splitterOutputPriority }
              : {}),
            ...(e.splitterFilterItem ? { splitterFilterItem: e.splitterFilterItem } : {}),
            ...(e.filterQuality && e.filterQuality !== 'normal' ? { filterQuality: e.filterQuality } : {}),
            ...(e.inserterFilterMode && e.inserterFilterMode !== 'whitelist'
              ? { inserterFilterMode: e.inserterFilterMode }
              : {}),
            ...(e.inserterFilters && e.inserterFilters.length > 0
              ? { inserterFilters: [...e.inserterFilters] }
              : {}),
            ...(e.inserterFilterQualities && e.inserterFilterQualities.length > 0
              ? { inserterFilterQualities: [...e.inserterFilterQualities] }
              : {}),
            ...(typeof e.inserterStackLimit === 'number'
              ? { inserterStackLimit: e.inserterStackLimit }
              : {}),
            ...(typeof e.chestSlotLimit === 'number' ? { chestSlotLimit: e.chestSlotLimit } : {}),
            ...(e.modules && e.modules.length > 0 ? { modules: [...e.modules] } : {}),
            ...(e.moduleQualities && e.moduleQualities.length > 0
              ? { moduleQualities: [...e.moduleQualities] }
              : {}),
            ...(e.constantConfig ? { constantConfig: e.constantConfig } : {}),
            ...(e.arithmeticConfig ? { arithmeticConfig: e.arithmeticConfig } : {}),
            ...(e.deciderConfig ? { deciderConfig: e.deciderConfig } : {}),
            ...(e.selectorConfig ? { selectorConfig: e.selectorConfig } : {}),
            ...(e.circuitBehavior ? { circuitBehavior: e.circuitBehavior } : {}),
            ...(e.logisticConfig ? { logisticConfig: e.logisticConfig } : {}),
            ...(e.speakerConfig ? { speakerConfig: e.speakerConfig } : {}),
            ...(e.displayPanelConfig ? { displayPanelConfig: e.displayPanelConfig } : {}),
            ...(typeof e.powerSwitchClosed === 'boolean' ? { powerSwitchClosed: e.powerSwitchClosed } : {}),
            ...(typeof e.lampColorMode === 'number' ? { lampColorMode: e.lampColorMode } : {}),
            ...(e.stationName ? { stationName: e.stationName } : {}),
            ...(typeof e.stationLimit === 'number' ? { stationLimit: e.stationLimit } : {}),
            ...(e.stationColor ? { stationColor: { ...e.stationColor } } : {}),
            ...(e.logisticSectionsMeta && e.logisticSectionsMeta.length > 0
              ? { logisticSectionsMeta: e.logisticSectionsMeta.map((m) => ({ ...m })) }
              : {}),
          })),
          ...(bp.rails && bp.rails.length > 0 ? { rails: bp.rails.map((r) => ({ ...r })) } : {}),
          ...(bp.wires && bp.wires.length > 0 ? { wires: bp.wires.map((w) => ({ ...w })) } : {}),
          ...(bp.tiles && bp.tiles.length > 0 ? { tiles: bp.tiles.map((t) => ({ ...t })) } : {}),
          ...(bp.schedules && bp.schedules.length > 0 ? { schedules: bp.schedules } : {}),
          ...(bp.snapToGrid ? { snapToGrid: { ...bp.snapToGrid } } : {}),
          ...(bp.parameters && bp.parameters.length > 0
            ? { parameters: bp.parameters.map((p) => ({ ...p })) }
            : {}),
          ...(bp.bookPath && bp.bookPath.length > 0 ? { bookPath: [...bp.bookPath] } : {}),
        }))
      : undefined;
  const equipmentGridOut =
    host.equipmentGrid && host.equipmentGrid.armorId
      ? {
          armorId: host.equipmentGrid.armorId,
          modules: host.equipmentGrid.modules.map((mod) => ({ ...mod })),
          storedEnergyMj: +Math.max(0, host.equipmentGrid.storedEnergyMj).toFixed(2),
          ...(typeof host.equipmentGrid.shieldHp === 'number' && host.equipmentGrid.shieldHp > 0
            ? { shieldHp: +Math.max(0, host.equipmentGrid.shieldHp).toFixed(2) }
            : {}),
        }
      : undefined;
  const heroWeaponLoadoutOut: CapytorioHeroWeaponLoadoutState | undefined = host.heroWeaponLoadout
    ? {
        activeSlotIndex: host.heroWeaponLoadout.activeSlotIndex,
        slots: [
          {
            weaponId: host.heroWeaponLoadout.slots[0].weaponId,
            ammoId: host.heroWeaponLoadout.slots[0].ammoId,
          },
          {
            weaponId: host.heroWeaponLoadout.slots[1].weaponId,
            ammoId: host.heroWeaponLoadout.slots[1].ammoId,
          },
          {
            weaponId: host.heroWeaponLoadout.slots[2].weaponId,
            ammoId: host.heroWeaponLoadout.slots[2].ammoId,
          },
        ],
      }
    : undefined;
  const railsOut = host.serializeRails?.();
  const vehiclesOut = host.serializeVehicles?.();
  const sausageDogsOut = host.serializeSausageDogs?.();
  const planetExtensionsOut = host.serializePlanetExtensions?.();
  const triggerProgressEntries = host.triggerProgress
    ? Object.entries(host.triggerProgress).filter(
        ([, val]) => typeof val === 'number' && Number.isFinite(val) && val > 0
      )
    : [];
  const triggerProgressOut =
    triggerProgressEntries.length > 0
      ? Object.fromEntries(triggerProgressEntries.map(([k, v]) => [k, Math.floor(v)]))
      : undefined;
  const visitedPlanetsOut =
    host.visitedPlanets && host.visitedPlanets.size > 0
      ? Array.from(host.visitedPlanets)
      : undefined;
  const surfaceTileOverlaysOut =
    host.surfaceTileOverlays && host.surfaceTileOverlays.size > 0
      ? host.surfaceTileOverlays.exportEntries()
      : undefined;
  let clearedCliffsOut: Array<[number, number]> | undefined;
  if (host.clearedCliffs && host.clearedCliffs.size > 0) {
    clearedCliffsOut = [];
    for (const k of host.clearedCliffs.values()) {
      const comma = k.indexOf(',');
      if (comma > 0) {
        const gx = Number(k.slice(0, comma));
        const gz = Number(k.slice(comma + 1));
        if (Number.isFinite(gx) && Number.isFinite(gz)) {
          clearedCliffsOut.push([Math.round(gx), Math.round(gz)]);
        }
      }
    }
    if (clearedCliffsOut.length === 0) clearedCliffsOut = undefined;
  }
  const recentToolsOut = host.getRecentTools();
  const landingPadOut = compactItemBufferForSave(host.landingPadStorage);
  const pocketOut = compactItemBufferForSave(host.pocketItems) ?? {};
  const techDeliveredOut = compactItemBufferForSave(host.techDelivered) ?? {};
  return {
    version: 7,
    activeSurfaceId: host.surfaceId ?? 'nauvis',
    mapGen: cloneCapytorioMapGenConfig(host.getMapGenConfig()),
    machines: machinesOut,
    ...(circuitWiresOut ? { circuitWires: circuitWiresOut } : {}),
    ...(equipmentGridOut ? { equipmentGrid: equipmentGridOut } : {}),
    ...(heroWeaponLoadoutOut ? { heroWeaponLoadout: heroWeaponLoadoutOut } : {}),
    ...(spilledOut ? { spilledItems: spilledOut } : {}),
    ...(host.fallenTrees.length > 0 ? { fallenTrees: serializeFallenTrees(host.fallenTrees) } : {}),
    ...(railsOut ? { rails: railsOut } : {}),
    ...(vehiclesOut ? { vehicles: vehiclesOut } : {}),
    ...(sausageDogsOut ? { sausageDogs: sausageDogsOut } : {}),
    ...(planetExtensionsOut ? { planetExtensions: planetExtensionsOut } : {}),
    ...(surfaceTileOverlaysOut ? { tileOverlays: surfaceTileOverlaysOut } : {}),
    ...(clearedCliffsOut ? { clearedCliffs: clearedCliffsOut } : {}),
    depletions: Array.from(host.oreRemainingOverrides.entries()),
    ...(host.harvestedTrees.size > 0 ? { harvestedTrees: Array.from(host.harvestedTrees.values()) } : {}),
    ...(recentToolsOut.length > 0 ? { recentTools: recentToolsOut } : {}),
    pocketItems: pocketOut,
    ...(landingPadOut ? { landingPadStorage: landingPadOut } : {}),
    unlockedTechs: Array.from(host.unlockedTechs),
    activeTechId: host.activeTechId,
    techDelivered: techDeliveredOut,
    ...(triggerProgressOut ? { triggerProgress: triggerProgressOut } : {}),
    ...(visitedPlanetsOut ? { visitedPlanets: visitedPlanetsOut } : {}),
    ...(host.completedMilestones.size > 0
      ? { completedMilestones: Array.from(host.completedMilestones) }
      : {}),
    ...(blueprintsOut ? { blueprintLibrary: blueprintsOut } : {}),
    ...(host.altModeEnabled ? {} : { altModeEnabled: false }),
    rocketLaunches: host.rocketLaunches,
    ...(typeof host.researchProductivityLevel === 'number' && host.researchProductivityLevel > 0
      ? { researchProductivityLevel: Math.floor(host.researchProductivityLevel) }
      : {}),
    ...(host.repeatableTechLevels && Object.keys(host.repeatableTechLevels).length > 0
      ? {
          repeatableTechLevels: Object.fromEntries(
            Object.entries(host.repeatableTechLevels).filter(
              ([k, v]) => TECH_BY_ID.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0
            )
          ),
        }
      : {}),
    ...(host.researchQueue && host.researchQueue.length > 0
      ? { researchQueue: host.researchQueue.slice(0, MAX_RESEARCH_QUEUE_SLOTS) }
      : {}),
    totalProduced: host.totalProduced,
    score: host.score,
  };
}

export function hydrateCapytorioEngineState(
  host: CapytorioSerializerHost,
  raw: CapytorioSerializedState
): void {
  // Apply saved Factorio terrain config first so machine footprint & water checks match exact terrain
  host.setMapGenConfig(sanitizeCapytorioMapGenConfig(raw.mapGen));
  host.machines.clear();
  host.occupancyGrid.clear();
  host.spilledItems.length = 0;
  host.fallenTrees.length = 0;
  host.oreRemainingOverrides.clear();
  host.harvestedTrees.clear();
  host.clearClearedCliffs?.();
  host.surfaceTileOverlays?.clear();
  host.pasteAnchor = null;
  host.undoStack.length = 0;
  host.redoStack.length = 0;
  host.activeHistoryBatch = null;
  host.craftingQueue.length = 0;
  host.entitySettingsClipboard = null;
  host.altModeEnabled = typeof raw.altModeEnabled === 'boolean' ? raw.altModeEnabled : true;
  host.topologyRevision++;
  for (const k of Object.keys(host.pocketItems) as CapytorioItemId[]) {
    delete host.pocketItems[k];
  }
  for (const k of Object.keys(host.landingPadStorage) as CapytorioItemId[]) {
    delete host.landingPadStorage[k];
  }

  if (raw.pocketItems) {
    for (const [k, v] of Object.entries(raw.pocketItems) as Array<[CapytorioItemId, number]>) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        host.pocketItems[k] = Math.round(v);
      }
    }
  }
  if (raw.landingPadStorage) {
    for (const [k, v] of Object.entries(raw.landingPadStorage) as Array<[CapytorioItemId, number]>) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        host.landingPadStorage[k] = Math.round(v);
      }
    }
  }
  if (Array.isArray(raw.depletions)) {
    for (let i = 0; i < raw.depletions.length; i++) {
      const pair = raw.depletions[i];
      if (Array.isArray(pair) && typeof pair[0] === 'string' && typeof pair[1] === 'number') {
        host.oreRemainingOverrides.set(pair[0], Math.max(0, Math.round(pair[1])));
      }
    }
  }
  if (Array.isArray(raw.harvestedTrees)) {
    for (let i = 0; i < raw.harvestedTrees.length; i++) {
      if (typeof raw.harvestedTrees[i] === 'string') {
        host.harvestedTrees.add(raw.harvestedTrees[i]);
      }
    }
  }
  if (Array.isArray(raw.clearedCliffs)) {
    for (let i = 0; i < raw.clearedCliffs.length; i++) {
      const pair = raw.clearedCliffs[i];
      if (Array.isArray(pair) && typeof pair[0] === 'number' && typeof pair[1] === 'number') {
        host.markCliffCleared?.(Math.round(pair[0]), Math.round(pair[1]));
      }
    }
  }
  if (host.surfaceTileOverlays) {
    // Hydrate legacy planetExtensions.tileOverlays first, then newer top-level surface tileOverlays
    if (Array.isArray(raw.planetExtensions?.tileOverlays)) {
      host.surfaceTileOverlays.importEntries(raw.planetExtensions.tileOverlays, false);
    }
    if (Array.isArray(raw.tileOverlays)) {
      host.surfaceTileOverlays.importEntries(raw.tileOverlays, false);
    }
  }
  if (Array.isArray(raw.fallenTrees)) {
    deserializeFallenTrees(raw.fallenTrees, host.fallenTrees, () => host.allocateFallenTreeUid());
  }
  if (Array.isArray(raw.recentTools)) {
    const cleaned: string[] = [];
    for (let i = 0; i < raw.recentTools.length && cleaned.length < MAX_RECENT_CAPYTORIO_TOOLS; i++) {
      const tid = raw.recentTools[i];
      if (typeof tid !== 'string') continue;
      const resolved = resolveCapytorioPlaceableSpec(tid);
      const canonical = resolved
        ? resolved.id
        : !isCapytorioFluidId(tid) && Boolean(CAPYTORIO_ITEM_CATALOG[tid])
          ? tid
          : null;
      if (canonical && !cleaned.includes(canonical)) {
        cleaned.push(canonical);
      }
    }
    for (
      let i = 0;
      i < CAPYTORIO_HOTBAR_ORDER.length && cleaned.length < MAX_RECENT_CAPYTORIO_TOOLS;
      i++
    ) {
      if (!cleaned.includes(CAPYTORIO_HOTBAR_ORDER[i])) {
        cleaned.push(CAPYTORIO_HOTBAR_ORDER[i]);
      }
    }
    host.recentTools = cleaned;
  } else {
    host.recentTools = [...CAPYTORIO_HOTBAR_ORDER];
  }
  host.unlockedTechs.clear();
  if (Array.isArray(raw.unlockedTechs)) {
    const migrated = migrateAndExpandUnlockedTechs(raw.unlockedTechs);
    for (const techId of migrated) {
      host.unlockedTechs.add(techId);
    }
  }
  host.completedMilestones.clear();
  if (Array.isArray(raw.completedMilestones)) {
    for (let i = 0; i < raw.completedMilestones.length; i++) {
      if (typeof raw.completedMilestones[i] === 'string') {
        host.completedMilestones.add(raw.completedMilestones[i]);
      }
    }
  }
  let activeTechId: CapytorioTechId | null = null;
  if (raw.activeTechId && TECH_BY_ID.has(raw.activeTechId)) {
    const tech = TECH_BY_ID.get(raw.activeTechId)!;
    if (tech.repeatable || !host.unlockedTechs.has(raw.activeTechId)) {
      activeTechId = raw.activeTechId;
    }
  }
  if (!activeTechId) {
    for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
      const candidate = CAPYTORIO_TECHS[i];
      if (candidate.researchTrigger || Object.keys(candidate.cost).length === 0) continue;
      if (candidate.repeatable || !host.unlockedTechs.has(candidate.id)) {
        activeTechId = candidate.id;
        break;
      }
    }
  }
  host.activeTechId = activeTechId;
  host.techDelivered = {};
  if (raw.techDelivered && typeof raw.techDelivered === 'object') {
    for (const [k, v] of Object.entries(raw.techDelivered) as Array<[CapytorioItemId, number]>) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        host.techDelivered[k] = Math.round(v);
      }
    }
  }
  if (host.triggerProgress) {
    for (const key of Object.keys(host.triggerProgress)) {
      delete host.triggerProgress[key];
    }
    if (raw.triggerProgress && typeof raw.triggerProgress === 'object') {
      for (const [k, v] of Object.entries(raw.triggerProgress)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          host.triggerProgress[k] = Math.floor(v);
        }
      }
    }
  }
  if (host.visitedPlanets) {
    host.visitedPlanets.clear();
    host.visitedPlanets.add('nauvis');
    if (Array.isArray(raw.visitedPlanets)) {
      for (let i = 0; i < raw.visitedPlanets.length; i++) {
        const pid = raw.visitedPlanets[i];
        if (VALID_PLANET_IDS_SERIALIZER.has(pid)) {
          host.visitedPlanets.add(pid);
        }
      }
    }
  }
  host.rocketLaunches =
    typeof raw.rocketLaunches === 'number' && Number.isFinite(raw.rocketLaunches)
      ? Math.max(0, Math.round(raw.rocketLaunches))
      : 0;
  host.researchProductivityLevel =
    typeof raw.researchProductivityLevel === 'number' &&
    Number.isFinite(raw.researchProductivityLevel)
      ? Math.max(0, Math.floor(raw.researchProductivityLevel))
      : 0;
  if (host.repeatableTechLevels) {
    for (const k of Object.keys(host.repeatableTechLevels)) {
      delete host.repeatableTechLevels[k];
    }
    if (raw.repeatableTechLevels && typeof raw.repeatableTechLevels === 'object') {
      for (const [k, v] of Object.entries(raw.repeatableTechLevels)) {
        if (TECH_BY_ID.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
          host.repeatableTechLevels[k] = Math.floor(v);
        }
      }
    }
    if (
      host.researchProductivityLevel > 0 &&
      (host.repeatableTechLevels.research_productivity ?? 0) < host.researchProductivityLevel
    ) {
      host.repeatableTechLevels.research_productivity = host.researchProductivityLevel;
    } else if ((host.repeatableTechLevels.research_productivity ?? 0) > host.researchProductivityLevel) {
      host.researchProductivityLevel = host.repeatableTechLevels.research_productivity;
    }
  }
  if (host.researchQueue) {
    host.researchQueue.length = 0;
    if (Array.isArray(raw.researchQueue)) {
      for (let i = 0; i < raw.researchQueue.length && host.researchQueue.length < MAX_RESEARCH_QUEUE_SLOTS; i++) {
        const tid = raw.researchQueue[i];
        const tSpec = typeof tid === 'string' ? TECH_BY_ID.get(tid) : undefined;
        if (
          tSpec &&
          !host.researchQueue.includes(tid) &&
          !isTechMaxedOut(tSpec, host.unlockedTechs, host.repeatableTechLevels)
        ) {
          host.researchQueue.push(tid);
        }
      }
    }
  }
  host.refreshTechModifiers?.();
  host.totalProduced =
    typeof raw.totalProduced === 'number' && Number.isFinite(raw.totalProduced)
      ? Math.max(0, Math.round(raw.totalProduced))
      : 0;
  host.score =
    typeof raw.score === 'number' && Number.isFinite(raw.score)
      ? Math.max(0, Math.round(raw.score))
      : 0;
  host.lastReportedScore = host.score;

  const sanitizeItemBuffer = (
    rawBuf: Partial<Record<CapytorioItemId, number>> | undefined
  ): Partial<Record<CapytorioItemId, number>> => {
    const out: Partial<Record<CapytorioItemId, number>> = {};
    if (!rawBuf || typeof rawBuf !== 'object') return out;
    for (const [k, v] of Object.entries(rawBuf) as Array<[CapytorioItemId, number]>) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k] = Math.round(v);
      }
    }
    return out;
  };

  // Hydrate sausage dog kennels & planet extensions BEFORE validating machine footprints so machines built on
  // previously cleared kennel/territory tiles are never rejected as colliding with phantom kennels.
  host.hydrateSausageDogs?.(raw.sausageDogs);
  host.hydratePlanetExtensions?.(raw.planetExtensions);

  const serializedMachineIdMap = new Map<number, number>();
  if (Array.isArray(raw.machines)) {
    for (let i = 0; i < raw.machines.length; i++) {
      const sm = raw.machines[i];
      if (
        !sm ||
        typeof sm.gx !== 'number' ||
        !Number.isFinite(sm.gx) ||
        typeof sm.gz !== 'number' ||
        !Number.isFinite(sm.gz)
      ) {
        continue;
      }
      const resolvedType =
        sm.type === 'generator' && sm.variantItemId === 'boiler' ? 'boiler' : sm.type;
      if (!CAPYTORIO_MACHINE_SPECS[resolvedType]) continue;
      let cleanVariant: CapytorioItemId = CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[resolvedType];
      let defaultTierMult = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[cleanVariant]?.tierMult ?? 1.0;
      if (typeof sm.variantItemId === 'string' && sm.variantItemId.length > 0) {
        const mapping = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[sm.variantItemId];
        if (mapping && mapping.baseType === resolvedType) {
          cleanVariant = sm.variantItemId;
          defaultTierMult = mapping.tierMult;
        }
      }
      const cleanTierMult =
        typeof sm.tierMult === 'number' && Number.isFinite(sm.tierMult) && sm.tierMult > 0
          ? Math.min(20, sm.tierMult)
          : defaultTierMult;
      const cleanGx = Math.round(sm.gx);
      const cleanGz = Math.round(sm.gz);
      const cleanDir = ((typeof sm.dir === 'number' && Number.isFinite(sm.dir) ? Math.round(sm.dir) : 1) &
        3) as CapytorioDirection;
      const fp = getCapytorioFootprint(resolvedType, cleanVariant, cleanDir);
      if (
        !host.canFootprintFit(
          cleanGx,
          cleanGz,
          fp.width,
          fp.height,
          undefined,
          cleanVariant === 'offshore_pump' || cleanVariant === 'rail_support',
          false,
          false,
          cleanVariant
        )
      ) {
        continue;
      }
      const candidateRecipe =
        resolvedType === 'assembler' && typeof sm.recipeId === 'string'
          ? RECIPE_BY_ID.get(sm.recipeId)
          : undefined;
      const cleanRecipeId =
        candidateRecipe && canMachineCraftRecipe(cleanVariant, candidateRecipe)
          ? candidateRecipe.id
          : undefined;
      const maxBeltCap =
        resolvedType === 'splitter'
          ? CAPYTORIO_BELT_MAX_ITEMS_PER_TILE * 2
          : CAPYTORIO_BELT_MAX_ITEMS_PER_TILE;
      const functionalInserter = isCapytorioFunctionalInserter({
        type: resolvedType,
        variantItemId: cleanVariant,
      });
      const storageChest = isCapytorioStorageChest({
        type: resolvedType,
        variantItemId: cleanVariant,
      });
      const chestMaxSlots = getCapytorioChestSlotCount(cleanVariant);
      const cleanBeltItems: CapytorioMachine['beltItems'] = [];
      if (Array.isArray(sm.beltItems)) {
        for (let bi = 0; bi < sm.beltItems.length && cleanBeltItems.length < maxBeltCap; bi++) {
          const b = sm.beltItems[bi];
          if (!b || typeof b.item !== 'string' || b.item.length === 0) continue;
          const prog =
            typeof b.progress === 'number' && Number.isFinite(b.progress)
              ? Math.max(0, Math.min(1, b.progress))
              : 0;
          cleanBeltItems.push({
            uid: host.allocateBeltItemUid(),
            item: b.item,
            quality: isCapytorioQualityId(b.quality) ? b.quality : undefined,
            progress: prog,
            lane: b.lane === 1 ? 1 : 0,
            squish: 0,
            edgeProgress:
              typeof b.edgeProgress === 'number' && Number.isFinite(b.edgeProgress)
                ? Math.max(0, Math.min(1, b.edgeProgress))
                : 0,
            ...(typeof b.stackCount === 'number' && Number.isFinite(b.stackCount) && b.stackCount > 1
              ? { stackCount: Math.max(1, Math.min(4, Math.floor(b.stackCount))) }
              : {}),
            ...(typeof b.spoilage01 === 'number' && Number.isFinite(b.spoilage01) && b.spoilage01 < 1
              ? { spoilage01: Math.max(0, Math.min(1, b.spoilage01)) }
              : {}),
          });
        }
      }
      const cleanQuality: CapytorioQualityId | undefined = isCapytorioQualityId(sm.quality)
        ? sm.quality
        : undefined;
      const cleanRecipeQuality: CapytorioQualityId | undefined =
        resolvedType === 'assembler' && isCapytorioQualityId(sm.recipeQuality)
          ? sm.recipeQuality
          : undefined;
      const machine: CapytorioMachine = {
        id: host.allocateMachineId(),
        type: resolvedType,
        variantItemId: cleanVariant,
        tierMult: cleanTierMult,
        gx: cleanGx,
        gz: cleanGz,
        dir: cleanDir,
        flipped: sm.flipped ? true : undefined,
        ...(typeof sm.scienceDrainRemainder === 'number' &&
        Number.isFinite(sm.scienceDrainRemainder) &&
        sm.scienceDrainRemainder > 0
          ? { scienceDrainRemainder: Math.max(0, Math.min(1, sm.scienceDrainRemainder)) }
          : {}),
        recipeId: cleanRecipeId,
        quality: cleanQuality,
        recipeQuality: cleanRecipeQuality,
        craftProgress: 0,
        productivityProgress: 0,
        fuelTimer:
          typeof sm.fuelTimer === 'number' && Number.isFinite(sm.fuelTimer) && sm.fuelTimer > 0
            ? Math.min(3600, sm.fuelTimer)
            : 0,
        temperatureC:
          typeof sm.temperatureC === 'number' && Number.isFinite(sm.temperatureC)
            ? Math.max(15, Math.min(1000, sm.temperatureC))
            : undefined,
        constantConfig:
          sm.constantConfig && Array.isArray(sm.constantConfig.signals)
            ? {
                enabled: sm.constantConfig.enabled !== false,
                signals: sm.constantConfig.signals
                  .filter((s) => s && typeof s.signal === 'string' && typeof s.count === 'number')
                  .slice(0, 32)
                  .map((s) => ({ signal: s.signal, count: Math.trunc(s.count) | 0 })),
              }
            : undefined,
        arithmeticConfig:
          sm.arithmeticConfig && typeof sm.arithmeticConfig.operation === 'string'
            ? { ...sm.arithmeticConfig }
            : undefined,
        deciderConfig:
          sm.deciderConfig && Array.isArray(sm.deciderConfig.conditions)
            ? {
                conditions: sm.deciderConfig.conditions.slice(0, 8).map((c) => ({ ...c })),
                outputs: Array.isArray(sm.deciderConfig.outputs)
                  ? sm.deciderConfig.outputs.slice(0, 8).map((o) => ({
                      signal: o.signal,
                      copyCountFromInput: Boolean(o.copyCountFromInput),
                    }))
                  : [],
              }
            : undefined,
        selectorConfig:
          sm.selectorConfig && typeof sm.selectorConfig.mode === 'string'
            ? { ...sm.selectorConfig }
            : undefined,
        circuitBehavior:
          sm.circuitBehavior && typeof sm.circuitBehavior === 'object'
            ? {
                ...sm.circuitBehavior,
                condition: sm.circuitBehavior.condition
                  ? { ...sm.circuitBehavior.condition }
                  : undefined,
              }
            : undefined,
        powerSwitchClosed: sm.powerSwitchClosed === false ? false : undefined,
        speakerConfig:
          sm.speakerConfig && typeof sm.speakerConfig === 'object'
            ? { ...sm.speakerConfig }
            : undefined,
        displayPanelConfig:
          sm.displayPanelConfig && typeof sm.displayPanelConfig === 'object'
            ? {
                ...sm.displayPanelConfig,
                rules: Array.isArray(sm.displayPanelConfig.rules)
                  ? sm.displayPanelConfig.rules
                      .filter((r) => r && r.condition && typeof r.condition.leftSignal === 'string')
                      .slice(0, 16)
                      .map((r) => ({ ...r, condition: { ...r.condition } }))
                  : undefined,
              }
            : undefined,
        logisticConfig:
          sm.logisticConfig && typeof sm.logisticConfig === 'object'
            ? {
                requests: Array.isArray(sm.logisticConfig.requests)
                  ? sm.logisticConfig.requests
                      .filter((r) => r && typeof r.item === 'string' && typeof r.count === 'number')
                      .slice(0, 24)
                      .map((r) => ({
                        item: r.item,
                        count: Math.max(0, Math.round(r.count)),
                        quality: isCapytorioQualityId(r.quality) ? r.quality : undefined,
                      }))
                  : undefined,
                requestFromBuffers: Boolean(sm.logisticConfig.requestFromBuffers),
                trashUnrequested: Boolean(sm.logisticConfig.trashUnrequested),
                storageFilter:
                  typeof sm.logisticConfig.storageFilter === 'string'
                    ? sm.logisticConfig.storageFilter
                    : null,
              }
            : undefined,
        armSwing: 0,
        armExtend: 0,
        inserterPhase: functionalInserter ? 'idle_pickup' : undefined,
        holdingItem: null,
        splitterToggle: 0,
        splitterInputToggle: 0,
        splitterInputPriority:
          sm.splitterInputPriority === 'left' || sm.splitterInputPriority === 'right'
            ? sm.splitterInputPriority
            : resolvedType === 'splitter'
              ? 'none'
              : undefined,
        splitterOutputPriority:
          sm.splitterOutputPriority === 'left' || sm.splitterOutputPriority === 'right'
            ? sm.splitterOutputPriority
            : resolvedType === 'splitter'
              ? 'none'
              : undefined,
        splitterFilterItem: resolvedType === 'splitter' ? (sm.splitterFilterItem ?? null) : undefined,
        inserterFilterMode:
          functionalInserter
            ? sm.inserterFilterMode === 'blacklist'
              ? 'blacklist'
              : 'whitelist'
            : undefined,
        inserterFilters:
          functionalInserter && Array.isArray(sm.inserterFilters)
            ? sm.inserterFilters.filter((f): f is string => typeof f === 'string' && f.length > 0).slice(0, 5)
            : functionalInserter
              ? []
              : undefined,
        inserterStackLimit:
          functionalInserter &&
          typeof sm.inserterStackLimit === 'number' &&
          Number.isFinite(sm.inserterStackLimit)
            ? Math.max(1, Math.min(12, Math.round(sm.inserterStackLimit)))
            : functionalInserter
              ? null
              : undefined,
        chestSlotLimit:
          storageChest &&
          typeof sm.chestSlotLimit === 'number' &&
          Number.isFinite(sm.chestSlotLimit)
            ? Math.max(1, Math.min(chestMaxSlots, Math.round(sm.chestSlotLimit)))
            : storageChest
              ? null
              : undefined,
        manualDepositHold: storageChest && sm.manualDepositHold === true ? true : undefined,
        modules: undefined,
        integrity:
          typeof sm.integrity === 'number' && Number.isFinite(sm.integrity)
            ? Math.max(10, Math.min(100, Math.round(sm.integrity)))
            : undefined,
        integrity01:
          typeof sm.integrity01 === 'number' &&
          Number.isFinite(sm.integrity01) &&
          sm.integrity01 < 0.999
            ? Math.max(0.25, Math.min(1.0, sm.integrity01))
            : undefined,
        accumulatorEnergyMj:
          cleanVariant === 'accumulator' &&
          typeof sm.accumulatorEnergyMj === 'number' &&
          Number.isFinite(sm.accumulatorEnergyMj)
            ? Math.max(0, Math.min(5.0, sm.accumulatorEnergyMj))
            : cleanVariant === 'accumulator'
              ? 0
              : undefined,
        fluidBoxes: Array.isArray(sm.fluidBoxes)
          ? sm.fluidBoxes.slice(0, 6).map((fb) => {
              const validFluid: CapytorioFluidId | null =
                fb && typeof fb.fluidId === 'string' && isCapytorioFluidId(fb.fluidId)
                  ? fb.fluidId
                  : null;
              const amt =
                validFluid && fb && typeof fb.amount === 'number' && Number.isFinite(fb.amount)
                  ? Math.max(0, Math.min(50000, fb.amount))
                  : 0;
              const temp =
                fb && typeof fb.temperature === 'number' && Number.isFinite(fb.temperature)
                  ? Math.max(15, Math.min(1000, fb.temperature))
                  : 15;
              return { fluidId: amt > 1e-4 ? validFluid : null, amount: amt, temperature: temp };
            })
          : undefined,
        siloState:
          cleanVariant === 'rocket_silo' && sm.siloState && typeof sm.siloState === 'object'
            ? ({
                rocketPartsBuilt:
                  typeof sm.siloState.rocketPartsBuilt === 'number' &&
                  Number.isFinite(sm.siloState.rocketPartsBuilt)
                    ? Math.max(0, Math.min(50, Math.floor(sm.siloState.rocketPartsBuilt)))
                    : 0,
                phase: VALID_SILO_PHASES.has(sm.siloState.phase)
                  ? sm.siloState.phase
                  : 'building',
                launchAnimTimer:
                  typeof sm.siloState.launchAnimTimer === 'number' &&
                  Number.isFinite(sm.siloState.launchAnimTimer) &&
                  sm.siloState.launchAnimTimer > 0
                    ? Math.min(30, sm.siloState.launchAnimTimer)
                    : 0,
                autoFulfillRequests: sm.siloState.autoFulfillRequests !== false,
                cargoInventory: sanitizeItemBuffer(sm.siloState.cargoInventory),
                targetPlatformId:
                  typeof sm.siloState.targetPlatformId === 'string' &&
                  sm.siloState.targetPlatformId.trim().length > 0
                    ? sm.siloState.targetPlatformId.trim().slice(0, 64)
                    : null,
              } satisfies CapytorioRocketSiloState)
            : cleanVariant === 'rocket_silo'
              ? {
                  rocketPartsBuilt: 0,
                  phase: 'building',
                  launchAnimTimer: 0,
                  autoFulfillRequests: true,
                  cargoInventory: {},
                  targetPlatformId: null,
                }
              : undefined,
        orbitalRequests: Array.isArray(sm.orbitalRequests)
          ? sm.orbitalRequests
              .filter(
                (r): r is CapytorioOrbitalRequest =>
                  Boolean(r) &&
                  typeof r.itemId === 'string' &&
                  r.itemId.length > 0 &&
                  typeof r.minCount === 'number' &&
                  Number.isFinite(r.minCount) &&
                  r.minCount > 0
              )
              .slice(0, 32)
              .map((r) => ({
                itemId: r.itemId,
                minCount: Math.max(1, Math.floor(r.minCount)),
                ...(typeof r.maxCount === 'number' &&
                Number.isFinite(r.maxCount) &&
                r.maxCount >= r.minCount
                  ? { maxCount: Math.floor(r.maxCount) }
                  : {}),
                ...(r.importFromPlanet && VALID_PLANET_IDS_SERIALIZER.has(r.importFromPlanet)
                  ? { importFromPlanet: r.importFromPlanet }
                  : {}),
              }))
          : undefined,
        inputBuffer: sanitizeItemBuffer(sm.inputBuffer),
        outputBuffer: sanitizeItemBuffer(sm.outputBuffer),
        beltItems: cleanBeltItems,
      };
      const slotLimit = host.getMachineModuleSlotLimit(machine);
      if (slotLimit > 0 && Array.isArray(sm.modules)) {
        const cleanMods: CapytorioItemId[] = [];
        for (let mi = 0; mi < sm.modules.length && cleanMods.length < slotLimit; mi++) {
          const modId = sm.modules[mi];
          if (typeof modId === 'string' && isCapytorioModuleItem(modId)) {
            cleanMods.push(modId);
          }
        }
        if (cleanMods.length > 0) {
          machine.modules = cleanMods;
        }
      }
      if (typeof sm.id === 'number' && Number.isFinite(sm.id)) {
        serializedMachineIdMap.set(sm.id, machine.id);
      }
      host.machines.set(tileKey(machine.gx, machine.gz), machine);
      host.registerMachineOccupancy(machine);
    }
  }

  if (host.circuitNetwork) {
    host.circuitNetwork.clearAllWires();
    if (Array.isArray(raw.circuitWires)) {
      for (let i = 0; i < raw.circuitWires.length && i < 2048; i++) {
        const w = raw.circuitWires[i];
        if (!w || (w.color !== 'red' && w.color !== 'green' && w.color !== 'copper')) continue;
        const mappedA = serializedMachineIdMap.get(w.machineIdA) ?? w.machineIdA;
        const mappedB = serializedMachineIdMap.get(w.machineIdB) ?? w.machineIdB;
        const connA =
          w.connectorA === 1 ||
          w.connectorA === 2 ||
          w.connectorA === 3 ||
          w.connectorA === 4 ||
          w.connectorA === 5 ||
          w.connectorA === 6
            ? w.connectorA
            : undefined;
        const connB =
          w.connectorB === 1 ||
          w.connectorB === 2 ||
          w.connectorB === 3 ||
          w.connectorB === 4 ||
          w.connectorB === 5 ||
          w.connectorB === 6
            ? w.connectorB
            : undefined;
        if (mappedA !== mappedB || (connA !== undefined && connB !== undefined && connA !== connB)) {
          host.circuitNetwork.connectWire(mappedA, mappedB, w.color, connA, connB);
        }
      }
    }
  }

  if (host.equipmentGrid) {
    host.equipmentGrid.armorId = null;
    host.equipmentGrid.modules.length = 0;
    host.equipmentGrid.storedEnergyMj = 0;
    host.equipmentGrid.shieldHp = 0;
    const rawGrid = raw.equipmentGrid;
    if (
      rawGrid &&
      typeof rawGrid.armorId === 'string' &&
      rawGrid.armorId in ARMOR_GRID_DIMENSIONS
    ) {
      const armorId = rawGrid.armorId as ArmorVariantId;
      const armorSpec = ARMOR_GRID_DIMENSIONS[armorId];
      host.equipmentGrid.armorId = armorId;
      host.equipmentGrid.storedEnergyMj =
        typeof rawGrid.storedEnergyMj === 'number' && Number.isFinite(rawGrid.storedEnergyMj)
          ? Math.max(0, Math.min(5000, rawGrid.storedEnergyMj))
          : 0;
      host.equipmentGrid.shieldHp =
        typeof rawGrid.shieldHp === 'number' && Number.isFinite(rawGrid.shieldHp)
          ? Math.max(0, Math.min(5000, rawGrid.shieldHp))
          : 0;
      if (Array.isArray(rawGrid.modules)) {
        for (let i = 0; i < rawGrid.modules.length && i < 64; i++) {
          const mod = rawGrid.modules[i];
          const spec =
            mod && typeof mod.id === 'string' && mod.id in EQUIPMENT_ITEM_SPECS
              ? EQUIPMENT_ITEM_SPECS[mod.id as EquipmentItemId]
              : undefined;
          if (!spec) continue;
          const x = Math.round(mod.x);
          const y = Math.round(mod.y);
          if (x >= 0 && y >= 0 && x + spec.width <= armorSpec.width && y + spec.height <= armorSpec.height) {
            host.equipmentGrid.modules.push({
              id: spec.id,
              x,
              y,
              quality: isCapytorioQualityId(mod.quality) ? mod.quality : undefined,
            });
          }
        }
      }
    }
  }

  if (host.heroWeaponLoadout) {
    const VALID_WEAPONS: ReadonlySet<string> = new Set([
      'pistol',
      'submachine_gun',
      'shotgun',
      'combat_shotgun',
      'flamethrower',
      'rocket_launcher',
      'teslagun',
      'railgun',
    ]);
    host.heroWeaponLoadout.slots[0] = { weaponId: 'pistol', ammoId: 'firearm_magazine' };
    host.heroWeaponLoadout.slots[1] = { weaponId: null, ammoId: null };
    host.heroWeaponLoadout.slots[2] = { weaponId: null, ammoId: null };
    host.heroWeaponLoadout.activeSlotIndex = 0;
    const rawLoadout = raw.heroWeaponLoadout;
    if (rawLoadout && Array.isArray(rawLoadout.slots)) {
      for (let i = 0; i < 3; i++) {
        const s = rawLoadout.slots[i];
        if (!s || typeof s !== 'object') continue;
        const wId =
          typeof s.weaponId === 'string' && VALID_WEAPONS.has(s.weaponId)
            ? (s.weaponId as CapytorioHandheldWeaponId)
            : null;
        const aId =
          typeof s.ammoId === 'string' && s.ammoId in CAPYTORIO_ITEM_CATALOG
            ? (s.ammoId as CapytorioItemId)
            : null;
        host.heroWeaponLoadout.slots[i] = { weaponId: wId, ammoId: aId };
      }
      if (
        rawLoadout.activeSlotIndex === 0 ||
        rawLoadout.activeSlotIndex === 1 ||
        rawLoadout.activeSlotIndex === 2
      ) {
        host.heroWeaponLoadout.activeSlotIndex = rawLoadout.activeSlotIndex;
      }
    }
  }

  if (Array.isArray(raw.spilledItems)) {
    for (let i = 0; i < raw.spilledItems.length; i++) {
      const sp = raw.spilledItems[i];
      if (!sp) continue;
      const isProtected = Boolean(sp.isProtectedRecovery);
      if (!isProtected && host.spilledItems.length >= MAX_CAPYTORIO_SPILLED_ITEMS) {
        continue;
      }
      if (
        typeof sp.item !== 'string' ||
        typeof sp.lx !== 'number' ||
        !Number.isFinite(sp.lx) ||
        typeof sp.lz !== 'number' ||
        !Number.isFinite(sp.lz)
      ) {
        continue;
      }
      const cleanY =
        typeof sp.y === 'number' && Number.isFinite(sp.y) ? Math.max(0, Math.min(8, sp.y)) : 0;
      const cleanRy = typeof sp.ry === 'number' && Number.isFinite(sp.ry) ? sp.ry : 0;
      host.spilledItems.push({
        uid: host.allocateSpilledItemUid(),
        item: sp.item as CapytorioItemId,
        lx: sp.lx,
        y: cleanY,
        lz: sp.lz,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: cleanRy,
        rz: 0,
        vrx: 0,
        vrz: 0,
        squish: 0,
        settled: cleanY <= 0.01,
        ageSec: 0,
        isProtectedRecovery: isProtected ? true : undefined,
      });
    }
  }

  host.blueprintLibrary = [];
  host.activeBlueprintId = null;
  if (Array.isArray(raw.blueprintLibrary)) {
    for (
      let i = 0;
      i < raw.blueprintLibrary.length &&
      host.blueprintLibrary.length < MAX_CAPYTORIO_BLUEPRINT_LIBRARY;
      i++
    ) {
      const bp = raw.blueprintLibrary[i] as CapytorioSavedBlueprint | undefined;
      if (!bp) continue;
      const rawEntries = Array.isArray(bp.entries) ? bp.entries : [];
      const rawRails = Array.isArray(bp.rails) ? bp.rails : [];
      const rawTiles = Array.isArray(bp.tiles) ? bp.tiles : [];
      if (rawEntries.length === 0 && rawRails.length === 0 && rawTiles.length === 0) continue;
      const cleanEntries: CapytorioBlueprintEntry[] = [];
      for (let j = 0; j < rawEntries.length && cleanEntries.length < 512; j++) {
        const e = rawEntries[j] as Partial<CapytorioBlueprintEntry> | undefined;
        if (
          !e ||
          typeof e.dx !== 'number' ||
          !Number.isFinite(e.dx) ||
          typeof e.dz !== 'number' ||
          !Number.isFinite(e.dz) ||
          typeof e.toolId !== 'string' ||
          typeof e.baseType !== 'string'
        ) {
          continue;
        }
        const resolvedBpType: CapytorioMachineType =
          e.baseType === 'generator' && e.toolId === 'boiler'
            ? 'boiler'
            : (e.baseType as CapytorioMachineType);
        if (!CAPYTORIO_MACHINE_SPECS[resolvedBpType]) {
          continue;
        }
        cleanEntries.push({
          dx: Math.round(e.dx),
          dz: Math.round(e.dz),
          toolId: e.toolId,
          baseType: resolvedBpType,
          dir: ((e.dir ?? 1) & 3) as CapytorioDirection,
          flipped: e.flipped ? true : undefined,
          quality: isCapytorioQualityId(e.quality) ? e.quality : undefined,
          tunnelType: e.tunnelType === 'input' || e.tunnelType === 'output' ? e.tunnelType : undefined,
          recipeId:
            typeof e.recipeId === 'string' &&
            (RECIPE_BY_ID.has(e.recipeId) || e.recipeId.startsWith('parameter_'))
              ? e.recipeId
              : undefined,
          recipeQuality: isCapytorioQualityId(e.recipeQuality) ? e.recipeQuality : undefined,
          splitterInputPriority: e.splitterInputPriority,
          splitterOutputPriority: e.splitterOutputPriority,
          splitterFilterItem: e.splitterFilterItem,
          filterQuality: isCapytorioQualityId(e.filterQuality) ? e.filterQuality : undefined,
          inserterFilterMode: e.inserterFilterMode,
          inserterFilters: Array.isArray(e.inserterFilters)
            ? e.inserterFilters.slice(0, 5)
            : undefined,
          inserterFilterQualities: Array.isArray(e.inserterFilterQualities)
            ? e.inserterFilterQualities.slice(0, 5)
            : undefined,
          inserterStackLimit: e.inserterStackLimit,
          chestSlotLimit: e.chestSlotLimit,
          modules: Array.isArray(e.modules) ? e.modules.slice(0, 16) : undefined,
          moduleQualities: Array.isArray(e.moduleQualities) ? e.moduleQualities.slice(0, 16) : undefined,
          constantConfig: e.constantConfig,
          arithmeticConfig: e.arithmeticConfig,
          deciderConfig: e.deciderConfig,
          selectorConfig: e.selectorConfig,
          circuitBehavior: e.circuitBehavior,
          logisticConfig: e.logisticConfig,
          speakerConfig: e.speakerConfig,
          displayPanelConfig: e.displayPanelConfig,
          powerSwitchClosed: typeof e.powerSwitchClosed === 'boolean' ? e.powerSwitchClosed : undefined,
          lampColorMode: typeof e.lampColorMode === 'number' ? Math.trunc(e.lampColorMode) : undefined,
          stationName: typeof e.stationName === 'string' ? e.stationName.slice(0, 80) : undefined,
          stationLimit: typeof e.stationLimit === 'number' ? Math.max(0, Math.round(e.stationLimit)) : undefined,
          stationColor: e.stationColor,
          logisticSectionsMeta: Array.isArray(e.logisticSectionsMeta)
            ? e.logisticSectionsMeta.slice(0, 16)
            : undefined,
        });
      }
      if (cleanEntries.length === 0 && rawRails.length === 0 && rawTiles.length === 0) continue;
      const bounds = computeBlueprintBounds(cleanEntries, rawRails, rawTiles);
      host.blueprintLibrary.push({
        id:
          typeof bp.id === 'string' && bp.id.trim().length > 0
            ? bp.id.trim().slice(0, 64)
            : `bp_h_${host.allocateBlueprintUid()}`,
        label:
          typeof bp.label === 'string' && bp.label.trim().length > 0
            ? bp.label.trim().slice(0, 80)
            : buildBlueprintLabel(cleanEntries),
        sourceMode:
          bp.sourceMode === 'cut'
            ? 'cut'
            : bp.sourceMode === 'import'
              ? 'import'
              : 'copy',
        createdAt:
          typeof bp.createdAt === 'number' && Number.isFinite(bp.createdAt)
            ? bp.createdAt
            : Date.now(),
        width: bounds.width,
        height: bounds.height,
        entries: cleanEntries,
        ...(rawRails.length > 0 ? { rails: rawRails.slice(0, 512) } : {}),
        ...(Array.isArray(bp.wires) && bp.wires.length > 0 ? { wires: bp.wires.slice(0, 1024) } : {}),
        ...(rawTiles.length > 0 ? { tiles: rawTiles.slice(0, 2048) } : {}),
        ...(Array.isArray(bp.schedules) && bp.schedules.length > 0
          ? { schedules: bp.schedules.slice(0, 64) }
          : {}),
        ...(bp.snapToGrid ? { snapToGrid: { ...bp.snapToGrid } } : {}),
        ...(Array.isArray(bp.parameters) && bp.parameters.length > 0
          ? { parameters: bp.parameters.slice(0, 16) }
          : {}),
        ...(Array.isArray(bp.bookPath) && bp.bookPath.length > 0
          ? { bookPath: bp.bookPath.slice(0, 8) }
          : {}),
      });
    }
  }

  host.hydrateRails?.(raw.rails);
  host.hydrateVehicles?.(raw.vehicles);

  host.markHydratedAndRecomputePower();
}

export function sanitizeCapytorioSerializedState(
  raw: unknown,
  createEngine: (state: CapytorioSerializedState) => { serialize(): CapytorioSerializedState }
): CapytorioSerializedState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as CapytorioSerializedState;
  if (candidate.version !== 7 || !candidate.mapGen || typeof candidate.mapGen !== 'object') {
    return undefined;
  }
  const eng = createEngine(candidate);
  const cleaned = eng.serialize();
  if (typeof candidate.activeSurfaceId === 'string' && candidate.activeSurfaceId.trim().length > 0) {
    cleaned.activeSurfaceId = candidate.activeSurfaceId.trim();
  }
  if (
    typeof candidate.physicalSurfaceId === 'string' &&
    VALID_PLANET_IDS_SERIALIZER.has(candidate.physicalSurfaceId)
  ) {
    cleaned.physicalSurfaceId = candidate.physicalSurfaceId;
  }
  if (typeof candidate.viewedSurfaceId === 'string' && candidate.viewedSurfaceId.trim().length > 0) {
    cleaned.viewedSurfaceId = candidate.viewedSurfaceId.trim();
  }
  if (candidate.remoteViewActive === true) {
    cleaned.remoteViewActive = true;
  }
  if (Array.isArray(candidate.spacePlatforms) && candidate.spacePlatforms.length > 0) {
    cleaned.spacePlatforms = structuredClone(candidate.spacePlatforms);
  }
  if (candidate.otherSurfaces && typeof candidate.otherSurfaces === 'object') {
    const cleanOthers: Record<string, CapytorioSerializedState> = {};
    let hasOther = false;
    for (const [sid, sub] of Object.entries(candidate.otherSurfaces)) {
      if (sub && typeof sub === 'object' && sub.version === 7 && sub.mapGen && typeof sub.mapGen === 'object') {
        const subEng = createEngine({ ...sub, activeSurfaceId: sid });
        const cleanSub = subEng.serialize();
        cleanSub.activeSurfaceId = sid;
        delete cleanSub.otherSurfaces;
        delete cleanSub.spacePlatforms;
        delete cleanSub.visitedPlanets;
        delete cleanSub.physicalSurfaceId;
        delete cleanSub.viewedSurfaceId;
        delete cleanSub.remoteViewActive;
        cleanOthers[sid] = cleanSub;
        hasOther = true;
      }
    }
    if (hasOther) {
      cleaned.otherSurfaces = cleanOthers;
    }
  }
  return cleaned;
}
