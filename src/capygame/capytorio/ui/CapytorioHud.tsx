import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Cpu,
  Flame,
  FlipHorizontal2,
  FlipVertical2,
  Hammer,
  Move,
  Package,
  Redo2,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Trees,
  Undo2,
  Wrench,
  Route,
  X,
  Zap,
} from 'lucide-react';
import type {
  BeltNetworkScope,
  BeltPlannerMode,
  BeltPlannerTierMode,
} from '../belt/CapytorioBeltPlannerContracts';
import {
  CAPYTORIO_CHEST_ITEMS_PER_SLOT,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_MODULE_IDS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_RECIPES,
  CAPYTORIO_TILE_SIZE,
  buildChestStorageSlots,
  canMachineCraftRecipe,
  computeEffectiveFuelInventoryCapacity,
  formatCapytorioPowerMw,
  getCapytorioBeeportMaterialSlots,
  getCapytorioBeeportRobotSlots,
  getCapytorioBurntInventoryMaxCount,
  getCapytorioChestSlotCount,
  getCapytorioFootprint,
  getCapytorioFuelInventoryMaxCount,
  getCapytorioItemMeta,
  getCapytorioItemStackSize,
  getCapytorioTurretAllowedAmmoIds,
  getCapytorioTurretAmmoSlotStackLimit,
  isCapytorioAmmoTurretVariant,
  isCapytorioBeeportAllowedItem,
  isCapytorioBurnerMachine,
  isCapytorioFluidId,
  resolveCapytorioItemShape,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioLuaCatalogInfo,
  type CapytorioRecipeGroup,
  type CapytorioRecipeId,
  type CapytorioTechId,
} from '../core/CapytorioData';
import { matchesExternalSearchAlias } from '../core/CapytorioExternalIdCodec';
import type { ElectricNetworkInfoSnapshot } from '../networks/CapytorioElectricNetwork';
import {
  CAPYTORIO_DRILL_OUTPUT_CAP,
  resolveCapytorioPlaceableSpec,
  type CapytorioClipboardToolState,
  type CapytorioDeconstructFilters,
  type CapytorioInserterFilterMode,
  type CapytorioInserterSpoilPriority,
  type CapytorioSelectionShape,
  type CapytorioSplitterPriority,
  type CapytorioTileInspection,
  type CapytorioUiSnapshot,
} from '../sim/CapytorioFactoryEngine';
import {
  canCapytorioToolFlip,
  describeInserterDropLaneBadge,
  isCapytorioInserterToolId,
} from '../core/CapytorioLogisticsMath';
import { normalizeCapytorioTileOverlayKind } from '../networks/CapytorioSurfaceTileLayer';
import type { FactorioBlueprintImportResult } from '../core/CapytorioBlueprintCodec';
import type {
  ApplyCapytorioMapGenOptions,
  CapytorioMapGenConfig,
} from '../core/CapytorioMapExchangeCodec';
import {
  canRequestProgrammaticFocus,
  readDocumentFocusState,
  shouldRunDeferredSearchFocus,
} from '../../engine/FocusGuard';
import {
  CapytorioItemIcon,
  CapytorioMachineIcon,
  CapytorioSlotTile,
  CapytorioWorldIcon,
} from './CapytorioSlotIcon';
const LazyCapytorioEntityInfoPanel = React.lazy(() =>
  import('./CapytorioEntityInfoPanel').then((m) => ({ default: m.CapytorioEntityInfoPanel }))
);
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';

const LazyCapytorioWorldGenDrawer = React.lazy(() =>
  import('./CapytorioWorldGenDrawer').then((m) => ({
    default: m.CapytorioWorldGenDrawer,
  }))
);
const LazyCapytorioTrainInspectorModal = React.lazy(() =>
  import('./CapytorioTrainInspectorModal').then((m) => ({
    default: m.CapytorioTrainInspectorModal,
  }))
);
const LazyCapytorioVehicleHudBar = React.lazy(() =>
  import('./CapytorioVehicleHudBar').then((m) => ({
    default: m.CapytorioVehicleHudBar,
  }))
);
const LazyCapytorioBeltPlannerBar = React.lazy(() =>
  import('./CapytorioBeltPlannerBar').then((m) => ({
    default: m.CapytorioBeltPlannerBar,
  }))
);
const LazyCapytorioRemoteViewBar = React.lazy(() =>
  import('./CapytorioRemoteViewBar').then((m) => ({
    default: m.CapytorioRemoteViewBar,
  }))
);
const LazyCapytorioMapSearchPanel = React.lazy(() =>
  import('./CapytorioMapSearchPanel').then((m) => ({
    default: m.CapytorioMapSearchPanel,
  }))
);
const LazyCapytorioVictoryBanner = React.lazy(() =>
  import('./CapytorioVictoryBanner').then((m) => ({
    default: m.CapytorioVictoryBanner,
  }))
);
import type {
  CapytorioMapSearchCategory,
  CapytorioMapSearchHighlight,
  CapytorioMapSearchPin,
  CapytorioMapSearchResponse,
  CapytorioMapSearchResult,
} from '../mapgen/CapytorioMapSearch';
import type {
  CapytorioTrainInterrupt,
  CapytorioTrainMode,
  CapytorioTrainQuickPreset,
  CapytorioTrainSchedule,
} from '../rail/CapytorioRailContracts';
import {
  CapytorioTooltip,
  DIR_LABELS,
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_HEADER_BAR,
  CAPYTORIO_PANEL_FRAME,
  CAPYTORIO_WELL,
  hexToCss,
  type CapytorioHoverTooltipState,
  type CapytorioSlotTooltipData,
} from './CapytorioTooltip';
import { CapytorioQuickbar } from './CapytorioQuickbar';
import {
  CAPYTORIO_CRAFT_GROUP_TABS,
  CapytorioInventoryCraftDrawer,
} from './CapytorioInventoryCraftDrawer';
import {
  CapytorioEquipmentGridPanel,
  type UnifiedPlacedGridModule,
} from './CapytorioEquipmentGridPanel';
import {
  EQUIPMENT_GRID_SPECS,
  isEquipmentItemId,
  type EquipmentItemId,
} from '../networks/CapytorioEquipmentGrid';
import {
  buildAssemblerCraftingFlowSlots,
  createInspectOpenTapGuard,
  disarmInspectOpenTapGuard,
  hasInspectModalDetails,
  resolveInspectedBuildingBuildState,
  shouldSuppressInspectorGhostClick,
  shouldSuppressInspectorHoverTooltip,
  type InspectOpenTapGuardState,
  type InspectedBuildingBuildState,
} from './CapytorioInventoryLogic';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  resolveTilePediaEntryId,
} from '../CapytorioStateGuard';
import { CapytorioTechDrawer } from './CapytorioTechDrawer';
import { CapytorioBlueprintLibraryDrawer } from './CapytorioBlueprintLibraryDrawer';
import type { LiveTelemetryStore } from '../../components/TelemetryReadout';
import {
  useCapytorioSnapshot,
  type CapytorioUiStore,
} from '../../components/CapytorioUiStore';

const LazyCapytorioBlueprintParamModal = React.lazy(() =>
  import('./CapytorioBlueprintParamModal').then((m) => ({
    default: m.CapytorioBlueprintParamModal,
  }))
);
const LazyCapytorioGraphsModal = React.lazy(() =>
  import('./CapytorioGraphsModal').then((m) => ({
    default: m.CapytorioGraphsModal,
  }))
);

export type CapytorioDrawerTab =
  | 'none'
  | 'inventory'
  | 'craft'
  | 'tech'
  | 'inspect'
  | 'blueprints'
  | 'worldgen';
export type CapytorioCraftGroupTab = CapytorioRecipeGroup | 'lua';

export interface CapytorioHudProps {
  snap?: CapytorioUiSnapshot;
  capytorioUiStore?: CapytorioUiStore;
  isTopBarVisible: boolean;
  telemetryStore?: LiveTelemetryStore;
  onToggleTopBar: () => void;
  onOpenSettings: () => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  isAnatomyExplorerActive?: boolean;
  isAnatomyCutawayActive?: boolean;
  pointerHoverActive: boolean;
  drawerTab: CapytorioDrawerTab;
  setDrawerTab: React.Dispatch<React.SetStateAction<CapytorioDrawerTab>>;
  craftGroup: CapytorioCraftGroupTab;
  setCraftGroup: (group: CapytorioCraftGroupTab) => void;
  selectedCraftRecipeId: string;
  setSelectedCraftRecipeId: (id: string) => void;
  luaCatalogInfo: CapytorioLuaCatalogInfo;
  setLuaCatalogInfo: (info: CapytorioLuaCatalogInfo) => void;
  searchFocusNonce?: number;
  onOpenPedia: (entryId: string, contextInfo?: CapytorioTileInspection | null) => void;
  onSelectedPediaEntryChange?: (entryId: string | null) => void;
  onSelectTool: (toolId: string, promoteToRecent?: boolean) => void;
  onToggleInspectPipetteMode?: () => void;
  onCycleInspectMode?: () => void;
  onMineTileAt: (gx: number, gz: number) => void;
  onInspectTileAt: (gx: number, gz: number) => void;
  onClearInspection: () => void;
  onDemolishMachineAt: (gx: number, gz: number) => void;
  onMoveMachineAt: (gx: number, gz: number) => void;
  onRotateDir: (ccw?: boolean) => void;
  onFlipBlueprintH: () => void;
  onFlipBlueprintV: () => void;
  onActivateLastBlueprint: () => void;
  onSelectBlueprint: (id: string) => void;
  onApplyBlueprintParameters?: (values: Record<string, string>) => void;
  onDeleteBlueprint: (id: string) => void;
  onClearBlueprintLibrary: () => void;
  onBuildSampleStarterMall: () => void;
  onImportFactorioString: (
    raw: string
  ) => Promise<FactorioBlueprintImportResult & { addedIds: string[] }>;
  onExportBlueprintString: (id: string) => Promise<{
    ok: boolean;
    label: string;
    encoded: string;
    entityCount: number;
    error?: string;
  }>;
  onExportFactoryString: () => Promise<{
    ok: boolean;
    label: string;
    encoded: string;
    entityCount: number;
    error?: string;
  }>;
  onExportBlueprintBookString: () => Promise<{
    ok: boolean;
    label: string;
    encoded: string;
    blueprintCount: number;
    entityCount: number;
    error?: string;
  }>;
  onSetClipboardMode: (mode: CapytorioClipboardToolState, shape?: CapytorioSelectionShape) => void;
  onSetDeconstructFilters?: (patch: Partial<CapytorioDeconstructFilters>) => void;
  onClearClipboard: () => void;
  onPlaceBlueprint: () => void;
  clipboardMoveMode?: boolean;
  onToggleClipboardMoveMode?: () => void;
  touchBuildDragEnabled?: boolean;
  onToggleTouchBuildDrag?: () => void;
  pasteConfigModeActive?: boolean;
  onTogglePasteConfigMode?: () => void;
  onSetInspectorCamOffsetZ?: (offsetMeters: number) => void;
  onUndoCut: () => void;
  onUndoAction: () => void;
  onRedoAction: () => void;
  onCollectAllOutputs: () => void;
  onFeedScience: () => void;
  onLaunchRocket: () => void;
  onCraftRecipe: (recipeId: string, count: number, autoEquipResult?: boolean) => void;
  onGrantFreeItem?: (itemId: CapytorioItemId, count?: number) => void;
  onCancelCraftQueueItem: (uid: number) => void;
  onSelectTech: (techId: CapytorioTechId) => void;
  onEnqueueTech?: (techId: CapytorioTechId) => void;
  onRemoveQueuedTech?: (techId: CapytorioTechId) => void;
  onFuelGenerator: (gx: number, gz: number) => void;
  onInsertInputs: (gx: number, gz: number) => void;
  onTakeOutputs: (gx: number, gz: number) => void;
  onTakeLandingPadItems?: (itemId?: CapytorioItemId) => void;
  onDepositLandingPadItems?: (itemId?: CapytorioItemId) => void;
  onTakeKennelItems?: (gx: number, gz: number, itemId?: CapytorioItemId) => void;
  onDepositKennelItems?: (gx: number, gz: number, itemId?: CapytorioItemId) => void;
  onRotateMachineAt: (gx: number, gz: number) => void;
  onFlipDir?: (axis?: 'horizontal' | 'vertical') => void;
  onFlipMachineAt?: (gx: number, gz: number, axis?: 'horizontal' | 'vertical') => void;
  onSelectAssemblerRecipe: (recipeId: CapytorioRecipeId) => void;
  onToggleAltMode: () => void;
  onCopyEntitySettings: (gx: number, gz: number) => void;
  onPasteEntitySettings: (gx: number, gz: number) => void;
  onSetSplitterConfig: (
    gx: number,
    gz: number,
    config: {
      inputPriority?: CapytorioSplitterPriority;
      outputPriority?: CapytorioSplitterPriority;
      filterItem?: CapytorioItemId | null;
    }
  ) => void;
  onSetInserterConfig: (
    gx: number,
    gz: number,
    config: {
      filterMode?: CapytorioInserterFilterMode;
      filters?: CapytorioItemId[];
      stackLimit?: number | null;
      spoilPriority?: CapytorioInserterSpoilPriority;
    }
  ) => void;
  onSetChestSlotLimit: (gx: number, gz: number, slotLimit: number | null) => void;
  onDepositChestItem?: (gx: number, gz: number, itemId: CapytorioItemId, count?: number) => void;
  onWithdrawChestItem?: (gx: number, gz: number, itemId: CapytorioItemId, count?: number) => void;
  onFlushFluidAt?: (gx: number, gz: number, boxIndex?: number) => void;
  onSetPumpFilterAt?: (gx: number, gz: number, fluidId: CapytorioFluidId | null) => void;
  onInstallModule?: (gx: number, gz: number, moduleItemId: CapytorioItemId) => void;
  onRemoveModule?: (gx: number, gz: number, slotIndex: number) => void;
  onSetRecipeQuality?: (quality: string, gx?: number, gz?: number) => void;
  onSetMachineCircuitConfig?: (gx: number, gz: number, patch: Record<string, unknown>) => void;
  onSetLogisticChestConfig?: (gx: number, gz: number, config: Record<string, unknown>) => void;
  onEquipArmor?: (armorId: string | null) => void;
  onInstallEquipmentModule?: (moduleId: string, x?: number, y?: number) => void;
  onRemoveEquipmentModule?: (xOrIndex: number, y?: number) => void;
  onTriggerDischargeDefense?: (vehicleId?: number) => void;
  onRepairMachine?: (gx: number, gz: number) => void;
  onApplyMapGen?: (
    config: CapytorioMapGenConfig,
    resetFactory: boolean,
    options?: ApplyCapytorioMapGenOptions
  ) => void;
  onDownloadSaveBackup?: () => void;
  activePlanetId?: CapytorioPlanetId;
  onFlyToPlanet?: (planetId: CapytorioPlanetId, autoLand?: boolean) => void;
  onToggleRailElevatedLayer?: () => void;
  onConfirmRailGhost?: () => void;
  onRotateRailGhost?: () => void;
  onCancelRailPlanner?: () => void;
  onSetBeltPlannerMode?: (mode: BeltPlannerMode) => void;
  onSetBeltNetworkScope?: (scope: BeltNetworkScope) => void;
  onSetBeltNetworkFilterItem?: (itemId: CapytorioItemId | null) => void;
  onSetBeltPlannerOptions?: (patch: {
    tierMode?: BeltPlannerTierMode;
    replaceExisting?: boolean;
    ghostMode?: boolean;
    chainMode?: boolean;
    fixBroken?: boolean;
    removeUnused?: boolean;
    keepBeltsWithItems?: boolean;
    pruneDeadEndSpurs?: boolean;
  }) => void;
  onSuggestOptimalBelts?: () => void;
  onStartBeltReroute?: () => void;
  onResetBeltPlannerStart?: () => void;
  onTraceMachineBelts?: () => void;
  onUpgradeBeltNetworkTier?: () => void;
  onScanBeltCleanupScreen?: () => void;
  onScanBeltCleanupSurface?: () => void;
  onCycleBeltPlannerElbow?: () => void;
  onSwapBeltPlannerEndpoints?: () => void;
  onConfirmBeltPlanner?: () => void;
  onCancelBeltPlanner?: () => void;
  onSetTrainMode?: (trainId: number, mode: CapytorioTrainMode) => void;
  onSetTrainGroup?: (trainId: number, groupName: string | null) => void;
  onApplyTrainQuickPreset?: (
    trainId: number,
    preset: CapytorioTrainQuickPreset,
    stationA?: string,
    stationB?: string
  ) => void;
  onUpdateTrainSchedule?: (trainId: number, schedule: CapytorioTrainSchedule) => void;
  onAddTrainInterrupt?: (trainId: number, interrupt: CapytorioTrainInterrupt) => void;
  onRemoveTrainInterrupt?: (trainId: number, interruptId: string) => void;
  onRenameTrainStop?: (stopId: number, name: string) => void;
  onSetTrainStopLimit?: (stopId: number, limit: number) => void;
  onUpdateTrainStopConfig?: (
    stopId: number,
    patch: {
      name?: string;
      trainLimit?: number;
      priority?: number;
      enabled?: boolean;
      colorHex?: number;
      circuitBehavior?: import('../networks/CapytorioCircuitNetwork').EntityCircuitBehavior;
    }
  ) => void;
  onAddTemporaryRailStop?: (trainId: number, gx: number, gz: number, waitSeconds?: number) => void;
  onSetGoHerePickTrainId?: (trainId: number | null) => void;
  onCancelRollingStockUpgrade?: (trainId: number, carId?: number) => void;
  onSetCargoWagonSlotLimit?: (trainId: number, carId: number, limit: number | null) => void;
  onEmbarkTrain?: (trainId?: number) => void;
  onDisembarkTrain?: () => void;
  onCoupleTrain?: (trainId?: number) => void;
  onDecoupleTrain?: (trainId?: number, splitAfterCarIndex?: number) => void;
  onRefuelTrain?: (trainId?: number) => void;
  onSetTrainSteerBias?: (bias: -1 | 0 | 1) => void;
  onEmbarkVehicle?: (vehicleId?: number) => void;
  onDisembarkVehicle?: () => void;
  onSetVehicleAutoFire?: (vehicleId: number, enabled: boolean) => void;
  onSetVehicleSelectedWeapon?: (vehicleId: number, weaponIndex: number) => void;
  onFireVehicleManual?: () => void;
  onSetVehicleFireHeld?: (held: boolean) => void;
  onClearCapytronWaypoints?: (vehicleId: number) => void;
  onAddVehicleEquipment?: (
    vehicleId: number,
    itemId: CapytorioItemId,
    gx?: number,
    gy?: number
  ) => void;
  onRemoveVehicleEquipment?: (vehicleId: number, idx: number) => void;
  onBoopShooNearestDog?: (targetDogId?: number) => void;
  onExecuteBioAction?: () => void;
  onSelectHeroWeaponSlot?: (index: 0 | 1 | 2) => void;
  onFireHeroWeaponOrBoop?: () => void;
  onToggleRemoteView?: () => void;
  onOpenRemoteViewSurface?: (surfaceId: string) => void;
  onExitRemoteView?: () => void;
  mapSearchOpen?: boolean;
  onToggleMapSearch?: () => void;
  onCloseMapSearch?: () => void;
  graphsOpen?: boolean;
  onToggleGraphs?: () => void;
  onCloseGraphs?: () => void;
  getStatsHistorySnapshot?: (
    surfaceId: import('../sim/CapytorioSurfaceState').CapytorioSurfaceId,
    windowId: import('../networks/CapytorioStatsHistory').CapytorioStatsWindowId
  ) => import('../networks/CapytorioStatsHistory').CapytorioStatsHistorySnapshot | null;
  listCapytorioSurfaces?: () => import('../sim/CapytorioSurfaceState').CapytorioSurfaceSummary[];
  onSearchMap?: (
    query: string,
    options?: {
      category?: CapytorioMapSearchCategory;
      scanRadiusTiles?: number;
      maxResults?: number;
    }
  ) => CapytorioMapSearchResponse | null;
  onFocusMapTile?: (gx: number, gz: number) => void;
  onRefreshMapPins?: (pins: ReadonlyArray<CapytorioMapSearchPin>) => CapytorioMapSearchPin[];
  onSetMapSearchHighlights?: (highlights: ReadonlyArray<CapytorioMapSearchHighlight>) => void;
  onLoadRocketSiloCargo?: (gx: number, gz: number, itemId: CapytorioItemId, count?: number) => void;
  onLaunchRocketSilo?: (gx: number, gz: number) => void;
  onSetRocketSiloAutoFulfill?: (gx: number, gz: number, enabled: boolean) => void;
  onSetRocketSiloTargetPlatform?: (gx: number, gz: number, platformId: string | null) => void;
  onSetOrbitalRequest?: (gx: number, gz: number, itemId: CapytorioItemId, minCount: number) => void;
  onSetSpacePlatformDestination?: (
    surfaceId: string,
    planetId:
      | CapytorioPlanetId
      | 'solar_system_edge'
      | 'booped_planet'
      | null
  ) => void;
  showToast: (msg: string) => void;
}

const formatElectricEntityName = (variantId: string): string => {
  if (variantId === 'landing_pad') return 'UFO Landing Pad';
  const meta = getCapytorioItemMeta(variantId as CapytorioItemId);
  return meta?.name ?? variantId.replace(/_/g, ' ');
};

const ElectricNetworkInfoCard: React.FC<{
  network: ElectricNetworkInfoSnapshot;
  poleSupplyArea?: string;
  poleWireReach?: number;
}> = React.memo(({ network, poleSupplyArea, poleWireReach }) => {
  const satPct = Math.round(network.satisfaction01 * 100);
  const satBarColor =
    satPct >= 99 ? 'bg-[#45b649]' : satPct >= 50 ? 'bg-[#e58926]' : 'bg-[#ef4444]';
  const satTextColor =
    satPct >= 99 ? 'text-[#7ce680]' : satPct >= 50 ? 'text-[#f4b054]' : 'text-[#fca5a5]';
  const accPct =
    network.accumulatorCapacityMj > 0
      ? Math.min(100, Math.round((network.accumulatorChargeMj / network.accumulatorCapacityMj) * 100))
      : 0;

  return (
    <div
      data-testid="capytorio-electric-network-panel"
      className="p-2 rounded-[2px] bg-[#121417] border border-[#2b303a] space-y-2 text-[10px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#242830] pb-1">
        <span className="inline-flex items-center gap-1 font-bold uppercase tracking-wider text-[#38bdf8]">
          <Zap className="w-3 h-3 text-[#facc15]" />
          Electric Network #{network.networkId}
        </span>
        <span className="font-mono tabular-nums text-[9.5px] text-[#9aa0ac]">
          {network.poleCount} pole{network.poleCount === 1 ? '' : 's'}
          {network.hasLandingPad ? ' + Hub' : ''} · {network.connectedMachineCount} linked
        </span>
      </div>

      {(poleSupplyArea || poleWireReach) && (
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[9.5px] text-[#c4c9d4]">
          {poleSupplyArea && (
            <span>
              Supply Area: <strong className="text-[#7dd3fc]">{poleSupplyArea}</strong>
            </span>
          )}
          {poleWireReach && (
            <span>
              Wire Reach: <strong className="text-[#f4b054]">{poleWireReach} tiles</strong>
            </span>
          )}
        </div>
      )}

      {/* Satisfaction bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between font-mono tabular-nums">
          <span className="text-[#9aa0ac]">Satisfaction</span>
          <span className={`font-bold ${satTextColor}`}>
            {satPct}% · {formatCapytorioPowerMw(network.totalDemandMw)} /{' '}
            {formatCapytorioPowerMw(network.maxCapacityMw)}
          </span>
        </div>
        <div className="h-2 w-full rounded-[1px] bg-[#0b0d10] border border-[#2b2f38] overflow-hidden">
          <div className={`h-full ${satBarColor}`} style={{ width: `${satPct}%` }} />
        </div>
      </div>

      {/* Accumulator & Solar telemetry */}
      {(network.accumulatorCount > 0 || network.solarMaxMw > 0) && (
        <div className="space-y-1 pt-0.5">
          {network.accumulatorCount > 0 && (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between font-mono tabular-nums text-[9.5px]">
                <span className="text-[#9aa0ac]">
                  Accumulators (×{network.accumulatorCount})
                </span>
                <span className="text-[#7dd3fc] font-bold">
                  {network.accumulatorChargeMj.toFixed(1)} / {network.accumulatorCapacityMj.toFixed(0)}{' '}
                  MJ ({accPct}%)
                  {Math.abs(network.accumulatorFlowMw) >= 0.001
                    ? network.accumulatorFlowMw > 0
                      ? ` · -${formatCapytorioPowerMw(network.accumulatorFlowMw)}`
                      : ` · +${formatCapytorioPowerMw(-network.accumulatorFlowMw)}`
                    : ''}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-[1px] bg-[#0b0d10] border border-[#2b2f38] overflow-hidden">
                <div className="h-full bg-[#38bdf8]" style={{ width: `${accPct}%` }} />
              </div>
            </div>
          )}
          {network.solarMaxMw > 0 && (
            <div className="flex items-center justify-between font-mono tabular-nums text-[9.5px] text-[#fde68a]">
              <span>Solar Daylight Output</span>
              <span>
                {Math.round(network.solarOutput01 * 100)}% sun ·{' '}
                {formatCapytorioPowerMw(network.solarMaxMw)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Production & Consumption breakdown */}
      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#242830]">
        <div className="space-y-0.5 min-w-0">
          <div className="text-[9px] font-mono uppercase tracking-wider text-[#7ce680]">
            Production ({formatCapytorioPowerMw(network.totalSupplyMw)})
          </div>
          {network.producers.length > 0 ? (
            network.producers.slice(0, 5).map((p) => (
              <div
                key={p.variantId}
                className="flex items-center justify-between gap-1 font-mono tabular-nums text-[9px] text-[#dce0e8]"
              >
                <span className="truncate">
                  {formatElectricEntityName(p.variantId)} ×{p.count}
                </span>
                <span className="text-[#7ce680] shrink-0">{formatCapytorioPowerMw(p.maxMw)}</span>
              </div>
            ))
          ) : (
            <div className="text-[9px] text-[#6d7380]">No generators connected</div>
          )}
        </div>
        <div className="space-y-0.5 min-w-0">
          <div className="text-[9px] font-mono uppercase tracking-wider text-[#f4b054]">
            Consumption ({formatCapytorioPowerMw(network.totalDemandMw)})
          </div>
          {network.consumers.length > 0 ? (
            network.consumers.slice(0, 5).map((c) => (
              <div
                key={c.variantId}
                className="flex items-center justify-between gap-1 font-mono tabular-nums text-[9px] text-[#dce0e8]"
              >
                <span className="truncate">
                  {formatElectricEntityName(c.variantId)} ×{c.count}
                </span>
                <span className="text-[#f4b054] shrink-0">{formatCapytorioPowerMw(c.maxMw)}</span>
              </div>
            ))
          ) : (
            <div className="text-[9px] text-[#6d7380]">No active load</div>
          )}
        </div>
      </div>
    </div>
  );
});

type CapytorioHudInnerProps = Omit<CapytorioHudProps, 'snap' | 'capytorioUiStore'> & {
  snap: CapytorioUiSnapshot;
};

const CapytorioHudInner: React.FC<CapytorioHudInnerProps> = React.memo(({
  snap,
  isTopBarVisible,
  telemetryStore,
  isAnatomyExplorerActive = false,
  isAnatomyCutawayActive = false,
  pointerHoverActive,
  drawerTab,
  setDrawerTab,
  craftGroup,
  setCraftGroup,
  selectedCraftRecipeId,
  setSelectedCraftRecipeId,
  luaCatalogInfo,
  setLuaCatalogInfo,
  searchFocusNonce = 0,
  onOpenPedia,
  onSelectedPediaEntryChange,
  onSelectTool,
  onToggleInspectPipetteMode,
  onCycleInspectMode,
  onMineTileAt,
  onInspectTileAt,
  onClearInspection,
  onDemolishMachineAt,
  onMoveMachineAt,
  onRotateDir,
  onFlipBlueprintH,
  onFlipBlueprintV,
  onActivateLastBlueprint,
  onSelectBlueprint,
  onApplyBlueprintParameters,
  onDeleteBlueprint,
  onClearBlueprintLibrary,
  onBuildSampleStarterMall,
  onImportFactorioString,
  onExportBlueprintString,
  onExportFactoryString,
  onExportBlueprintBookString,
  onSetClipboardMode,
  onSetDeconstructFilters,
  onClearClipboard,
  onPlaceBlueprint,
  clipboardMoveMode = false,
  onToggleClipboardMoveMode,
  touchBuildDragEnabled = false,
  onToggleTouchBuildDrag,
  pasteConfigModeActive = false,
  onTogglePasteConfigMode,
  onSetInspectorCamOffsetZ,
  onUndoCut,
  onUndoAction,
  onRedoAction,
  onCollectAllOutputs,
  onFeedScience,
  onLaunchRocket,
  onCraftRecipe,
  onGrantFreeItem,
  onCancelCraftQueueItem,
  onSelectTech,
  onEnqueueTech,
  onRemoveQueuedTech,
  onFuelGenerator,
  onInsertInputs,
  onTakeOutputs,
  onTakeLandingPadItems,
  onDepositLandingPadItems,
  onTakeKennelItems,
  onDepositKennelItems,
  onRotateMachineAt,
  onFlipDir,
  onFlipMachineAt,
  onSelectAssemblerRecipe,
  onCopyEntitySettings,
  onPasteEntitySettings,
  onSetSplitterConfig,
  onSetInserterConfig,
  onSetChestSlotLimit,
  onDepositChestItem,
  onWithdrawChestItem,
  onFlushFluidAt,
  onSetPumpFilterAt,
  onInstallModule,
  onRemoveModule,
  onSetRecipeQuality,
  onSetMachineCircuitConfig,
  onEquipArmor,
  onInstallEquipmentModule,
  onRemoveEquipmentModule,
  onTriggerDischargeDefense,
  onRepairMachine,
  onApplyMapGen,
  onDownloadSaveBackup,
  activePlanetId = 'capys_world',
  onFlyToPlanet,
  onToggleRailElevatedLayer,
  onConfirmRailGhost,
  onRotateRailGhost,
  onCancelRailPlanner,
  onSetBeltPlannerMode,
  onSetBeltNetworkScope,
  onSetBeltNetworkFilterItem,
  onSetBeltPlannerOptions,
  onSuggestOptimalBelts,
  onStartBeltReroute,
  onResetBeltPlannerStart,
  onTraceMachineBelts,
  onUpgradeBeltNetworkTier,
  onScanBeltCleanupScreen,
  onScanBeltCleanupSurface,
  onCycleBeltPlannerElbow,
  onSwapBeltPlannerEndpoints,
  onConfirmBeltPlanner,
  onCancelBeltPlanner,
  onSetTrainMode,
  onSetTrainGroup,
  onApplyTrainQuickPreset,
  onUpdateTrainSchedule,
  onAddTrainInterrupt,
  onRemoveTrainInterrupt,
  onRenameTrainStop,
  onSetTrainStopLimit,
  onUpdateTrainStopConfig,
  onAddTemporaryRailStop,
  onSetGoHerePickTrainId,
  onCancelRollingStockUpgrade,
  onSetCargoWagonSlotLimit,
  onEmbarkTrain,
  onDisembarkTrain,
  onCoupleTrain,
  onDecoupleTrain,
  onRefuelTrain,
  onSetTrainSteerBias,
  onEmbarkVehicle,
  onDisembarkVehicle,
  onSetVehicleAutoFire,
  onSetVehicleSelectedWeapon,
  onFireVehicleManual,
  onSetVehicleFireHeld,
  onClearCapytronWaypoints,
  onAddVehicleEquipment,
  onRemoveVehicleEquipment,
  onBoopShooNearestDog,
  onExecuteBioAction,
  onSelectHeroWeaponSlot,
  onFireHeroWeaponOrBoop,
  onToggleRemoteView,
  onOpenRemoteViewSurface,
  onExitRemoteView,
  mapSearchOpen = false,
  onToggleMapSearch,
  onCloseMapSearch,
  graphsOpen = false,
  onToggleGraphs,
  onCloseGraphs,
  getStatsHistorySnapshot,
  listCapytorioSurfaces,
  onSearchMap,
  onFocusMapTile,
  onRefreshMapPins,
  onSetMapSearchHighlights,
  onLoadRocketSiloCargo,
  onLaunchRocketSilo,
  onSetRocketSiloAutoFulfill,
  onSetRocketSiloTargetPlatform,
  onSetOrbitalRequest,
  onSetSpacePlatformDestination,
  showToast,
}) => {
  const activeSearchSurfaceId = snap.remoteView?.viewedSurfaceId ?? snap.surfaceId ?? 'capys_world';
  const [mapPinsBySurface, setMapPinsBySurface] = useState<Record<string, CapytorioMapSearchPin[]>>({});
  const activeSurfacePins = mapPinsBySurface[activeSearchSurfaceId] ?? [];
  const activeSurfacePinCount = activeSurfacePins.length;

  const handleToggleMapPin = (res: CapytorioMapSearchResult) => {
    setMapPinsBySurface((prev) => {
      const list = prev[activeSearchSurfaceId] ?? [];
      const exists = list.some((p) => p.id === res.id);
      const nextList = exists
        ? list.filter((p) => p.id !== res.id)
        : [
            ...list.slice(-11),
            {
              id: res.id,
              kind: res.kind,
              title: res.title,
              subtitle: res.subtitle,
              itemId: res.itemId,
              recipeId: res.recipeId,
              resourceId: res.resourceId,
              machineId: res.machineId,
              gx: res.gx,
              gz: res.gz,
              radiusTiles: res.radiusTiles,
              colorHex: res.colorHex,
              remainingAmount: res.remainingAmount,
              tileCount: res.tileCount,
              minGx: res.minGx,
              maxGx: res.maxGx,
              minGz: res.minGz,
              maxGz: res.maxGz,
            },
          ];
      return { ...prev, [activeSearchSurfaceId]: nextList };
    });
  };

  const handleRemoveMapPin = (pinId: string) => {
    setMapPinsBySurface((prev) => {
      const list = prev[activeSearchSurfaceId] ?? [];
      return { ...prev, [activeSearchSurfaceId]: list.filter((p) => p.id !== pinId) };
    });
  };

  // Live-update pinned resource counts (FFF-426) every 1.2s while any pin is active on this surface
  useEffect(() => {
    if (!onRefreshMapPins || activeSurfacePinCount === 0) return;
    const timer = window.setInterval(() => {
      setMapPinsBySurface((prev) => {
        const list = prev[activeSearchSurfaceId];
        if (!list || list.length === 0) return prev;
        const refreshed = onRefreshMapPins(list);
        return { ...prev, [activeSearchSurfaceId]: refreshed };
      });
    }, 1200);
    return () => window.clearInterval(timer);
  }, [activeSearchSurfaceId, activeSurfacePinCount, onRefreshMapPins]);

  // Clear 3D search highlights whenever neither search nor pins are active
  useEffect(() => {
    if (!mapSearchOpen && activeSurfacePinCount === 0) {
      onSetMapSearchHighlights?.([]);
    }
  }, [mapSearchOpen, activeSurfacePinCount, activeSearchSurfaceId, onSetMapSearchHighlights]);
  const filterableItems = useMemo(() => {
    const order: Record<string, number> = {
      raw: 0,
      plate: 1,
      intermediate: 2,
      science: 3,
      rocket: 4,
      building: 5,
    };
    return Object.values(CAPYTORIO_ITEM_CATALOG)
      .slice()
      .sort(
        (a, b) =>
          (order[a.category] ?? 9) - (order[b.category] ?? 9) ||
          a.name.localeCompare(b.name)
      );
  }, [luaCatalogInfo.version]);
  const invSearchInputRef = useRef<HTMLInputElement | null>(null);
  const craftSearchInputRef = useRef<HTMLInputElement | null>(null);
  const assemblerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const techSearchInputRef = useRef<HTMLInputElement | null>(null);
  const blueprintSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [assemblerSearchQuery, setAssemblerSearchQuery] = useState('');
  const [assemblerRecipeGroup, setAssemblerRecipeGroup] =
    useState<CapytorioRecipeGroup>('logistics');
  const [assemblerRecipePickerOpen, setAssemblerRecipePickerOpen] = useState(false);
  const inspectTapGuardRef = useRef<InspectOpenTapGuardState>({
    armed: false,
    openedAtMs: 0,
    hoverSuppressed: false,
  });
  const prevInspectDrawerTabRef = useRef<CapytorioDrawerTab>(drawerTab);
  const [hoverTooltip, setHoverTooltip] = useState<CapytorioHoverTooltipState | null>(null);
  const [modulesExpanded, setModulesExpanded] = useState(false);
  const [victoryBannerDismissed, setVictoryBannerDismissed] = useState(false);
  const [chestPocketOpen, setChestPocketOpen] = useState(false);
  const [chestPocketSearch, setChestPocketSearch] = useState('');
  const [chestPocketShowAll, setChestPocketShowAll] = useState(false);
  const [chestLimitMode, setChestLimitMode] = useState(false);
  const [selectedChestItemId, setSelectedChestItemId] = useState<CapytorioItemId | null>(null);
  const [selectedPocketChestItemId, setSelectedPocketChestItemId] =
    useState<CapytorioItemId | null>(null);
  const [trainStopNameDraft, setTrainStopNameDraft] = useState<string>('');
  const clipboardRowRef = useRef<HTMLDivElement | null>(null);
  const clipboardFullWidthRef = useRef<number>(0);
  const clipboardPrevSigRef = useRef<string>('');
  const [clipboardIconOnly, setClipboardIconOnly] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  useEffect(() => {
    setHoverTooltip(null);
  }, [drawerTab]);

  useEffect(() => {
    setTrainStopNameDraft(snap.inspectedTile?.trainStop?.name ?? '');
  }, [snap.inspectedTile?.trainStop?.id, snap.inspectedTile?.trainStop?.name]);

  useEffect(() => {
    setModulesExpanded(false);
    setChestLimitMode(false);
    setSelectedChestItemId(null);
    setSelectedPocketChestItemId(null);
  }, [snap.inspectedMachine?.gx, snap.inspectedMachine?.gz]);

  const showSlotTooltip = (el: HTMLElement, data: CapytorioSlotTooltipData) => {
    if (
      drawerTab === 'inspect' &&
      shouldSuppressInspectorHoverTooltip(inspectTapGuardRef.current, Date.now())
    ) {
      return;
    }
    const r = el.getBoundingClientRect();
    setHoverTooltip({
      ...data,
      anchorRect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
    });
  };

  const hideSlotTooltip = () => {
    setHoverTooltip(null);
  };

  const lastHandledSearchFocusNonceRef = useRef<number>(searchFocusNonce);

  useEffect(() => {
    const docFocus = readDocumentFocusState();
    if (
      !shouldRunDeferredSearchFocus(searchFocusNonce, lastHandledSearchFocusNonceRef.current, {
        hasWindowFocus: docFocus.documentHasFocus,
        documentHasFocus: docFocus.documentHasFocus,
        visibilityState: docFocus.visibilityState,
      })
    ) {
      lastHandledSearchFocusNonceRef.current = searchFocusNonce;
      return;
    }
    lastHandledSearchFocusNonceRef.current = searchFocusNonce;

    if (drawerTab === 'inspect' && snap.inspectedMachine?.type === 'assembler') {
      setAssemblerRecipePickerOpen(true);
    }

    let rafId = 0;
    const focusSearch = () => {
      const latestFocus = readDocumentFocusState();
      if (
        !canRequestProgrammaticFocus({
          hasWindowFocus: latestFocus.documentHasFocus,
          documentHasFocus: latestFocus.documentHasFocus,
          visibilityState: latestFocus.visibilityState,
        })
      ) {
        return true;
      }
      const target =
        drawerTab === 'craft'
          ? craftSearchInputRef.current
          : drawerTab === 'inventory'
            ? invSearchInputRef.current
            : drawerTab === 'inspect'
              ? assemblerSearchInputRef.current
              : drawerTab === 'tech'
                ? techSearchInputRef.current
                : drawerTab === 'blueprints'
                  ? blueprintSearchInputRef.current
                  : null;
      if (target) {
        target.focus();
        target.select();
        return true;
      }
      return false;
    };
    if (!focusSearch()) {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        focusSearch();
      });
    }
    return () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [searchFocusNonce, drawerTab, snap.inspectedMachine?.type]);

  const effPct = Math.round(snap.powerEfficiency * 100);
  const totalSciInPocket = useMemo(
    () =>
      Object.entries(snap.pocketItems).reduce<number>(
        (sum, [id, qty]) =>
          qty && qty > 0 && getCapytorioItemMeta(id).category === 'science' ? sum + qty : sum,
        0
      ),
    [snap.pocketItems]
  );
  const unlockedRecipeSet = useMemo(() => new Set(snap.unlockedRecipes), [snap.unlockedRecipes]);
  const pocketCraftableRecipes = useMemo(
    () =>
      CAPYTORIO_RECIPES.filter((r) =>
        snap.freeBuildMode ? true : unlockedRecipeSet.has(r.id)
      ),
    [snap.freeBuildMode, unlockedRecipeSet, luaCatalogInfo]
  );
  const inspected = snap.inspectedMachine;
  const inspectedType = inspected?.type;
  const inspectedVariant = inspected?.variantItemId;
  const assemblerRecipes = useMemo(
    () =>
      CAPYTORIO_RECIPES.filter((r) => {
        if (r.station !== 'assembler' || (!snap.freeBuildMode && !unlockedRecipeSet.has(r.id)))
          return false;
        if (!inspectedType || inspectedType !== 'assembler') return true;
        return canMachineCraftRecipe(inspectedVariant, r);
      }),
    [snap.freeBuildMode, unlockedRecipeSet, inspectedType, inspectedVariant, luaCatalogInfo]
  );
  const inspectedSpec = inspected
    ? resolveCapytorioPlaceableSpec(inspected.variantItemId ?? inspected.type)
    : null;
  const inspectedBuildState = inspected
    ? resolveInspectedBuildingBuildState(snap, inspected)
    : null;
  const dirLabel = DIR_LABELS[inspected ? inspected.dir : snap.selectedDir] ?? 'E';
  const inspectedTile = snap.inspectedTile;
  const hasMilestone2InspectDetails = Boolean(
    inspectedTile?.train ||
      inspectedTile?.vehicle ||
      inspectedTile?.trainStop ||
      inspectedTile?.railSignal ||
      inspectedTile?.kennel
  );
  const isRailToolSelected =
    snap.selectedTool === 'rail' ||
    snap.selectedTool === 'rail_ramp' ||
    snap.selectedTool === 'rail_support' ||
    snap.selectedTool === 'rail_signal' ||
    snap.selectedTool === 'rail_chain_signal';
  const showVehicleHudBar =
    isRailToolSelected ||
    snap.railGhostLocked ||
    snap.railPreviewSegments > 1 ||
    snap.hasEnterableVehicle ||
    snap.hasEnterableTrain ||
    Boolean(snap.embarkedVehicle) ||
    Boolean(snap.embarkedTrain) ||
    Boolean(snap.nearestBoopDog);
  const activeInfoTarget =
    inspectedTile ?? (pointerHoverActive ? snap.hoveredTileInfo : null);
  const activeInfoBuildState = activeInfoTarget?.machine
    ? resolveInspectedBuildingBuildState(snap, activeInfoTarget.machine)
    : null;
  const isInfoPinned = inspectedTile !== null;

  const handlePlaceMoreBuilding = (state: InspectedBuildingBuildState) => {
    onSelectTool(state.toolId, true);
    setDrawerTab('none');
    showToast(
      snap.freeBuildMode && state.stockCount === 0
        ? `Equipped ${state.displayName} (Free Build)`
        : `Equipped ${state.displayName} (×${state.stockCount})`
    );
  };

  const handleCraftMoreBuilding = (state: InspectedBuildingBuildState) => {
    if (state.craftKind === 'recipe' && state.recipeId) {
      onCraftRecipe(state.recipeId, 1, true);
    }
  };
  const clip = snap.clipboard;
  const isClipboardActive = clip.toolState !== 'off';
  const clipboardLayoutSig = `${clip.toolState}|${clip.canUndoCut ? 1 : 0}|${clip.hasRememberedSelection ? 1 : 0}|${clip.count}|${clip.libraryCount}|${clip.previewCount}|${onToggleClipboardMoveMode ? 1 : 0}`;

  useEffect(() => {
    if (!isClipboardActive || typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    onResize();
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [isClipboardActive]);

  useLayoutEffect(() => {
    if (drawerTab !== 'none' || !isClipboardActive) {
      clipboardFullWidthRef.current = 0;
      clipboardPrevSigRef.current = '';
      if (clipboardIconOnly) setClipboardIconOnly(false);
      return;
    }
    if (clipboardPrevSigRef.current !== clipboardLayoutSig) {
      clipboardPrevSigRef.current = clipboardLayoutSig;
      clipboardFullWidthRef.current = 0;
      if (clipboardIconOnly) {
        setClipboardIconOnly(false);
        return;
      }
    }
    const row = clipboardRowRef.current;
    if (!row) return;
    if (!clipboardIconOnly) {
      const fullNeeded = row.scrollWidth + 44;
      clipboardFullWidthRef.current = fullNeeded;
      if (row.scrollWidth > row.clientWidth + 1) {
        setClipboardIconOnly(true);
      }
    } else if (
      clipboardFullWidthRef.current > 0 &&
      viewportWidth - 62 >= clipboardFullWidthRef.current
    ) {
      setClipboardIconOnly(false);
    }
  }, [drawerTab, isClipboardActive, clipboardLayoutSig, clipboardIconOnly, viewportWidth]);

  const recentSlots = snap.recentTools.slice(0, 10);

  const activeAssemblerRecipeId =
    inspected?.type === 'assembler' ? inspected.recipeId : snap.selectedRecipeId;
  const assemblerGroupTabs = useMemo(
    () =>
      CAPYTORIO_CRAFT_GROUP_TABS.filter(
        (tab): tab is { id: CapytorioRecipeGroup; label: string } =>
          tab.id !== 'lua' && assemblerRecipes.some((r) => r.group === tab.id)
      ),
    [assemblerRecipes]
  );
  const inspectedKey = inspected ? `${inspected.gx},${inspected.gz}` : null;
  useLayoutEffect(() => {
    const prevTab = prevInspectDrawerTabRef.current;
    prevInspectDrawerTabRef.current = drawerTab;
    if (drawerTab === 'inspect' && prevTab !== 'inspect') {
      inspectTapGuardRef.current = createInspectOpenTapGuard(Date.now());
    } else if (drawerTab !== 'inspect') {
      inspectTapGuardRef.current = disarmInspectOpenTapGuard(inspectTapGuardRef.current);
    }
  }, [drawerTab]);
  useEffect(() => {
    setAssemblerRecipePickerOpen(false);
    if (drawerTab !== 'inspect') return;
    setAssemblerSearchQuery('');
    const assigned = assemblerRecipes.find((r) => r.id === activeAssemblerRecipeId);
    if (assigned) {
      setAssemblerRecipeGroup(assigned.group);
    }
    // Sync tab only when opening inspect or switching inspected machine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerTab, inspectedKey]);
  useEffect(() => {
    if (
      drawerTab !== 'inspect' ||
      inspected?.type !== 'assembler' ||
      !assemblerRecipePickerOpen ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        document.activeElement === assemblerSearchInputRef.current &&
        assemblerSearchQuery.length > 0
      ) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      hideSlotTooltip();
      setAssemblerRecipePickerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [drawerTab, inspected?.type, assemblerRecipePickerOpen, assemblerSearchQuery]);
  const effectiveAssemblerGroup: CapytorioRecipeGroup = assemblerGroupTabs.some(
    (t) => t.id === assemblerRecipeGroup
  )
    ? assemblerRecipeGroup
    : assemblerGroupTabs[0]?.id ?? 'logistics';
  const assemblerNeedle = assemblerSearchQuery.trim().toLowerCase();
  const filteredAssemblerRecipes = assemblerNeedle
    ? assemblerRecipes.filter((r) => {
        const outMeta = getCapytorioItemMeta(r.result);
        return (
          r.name.toLowerCase().includes(assemblerNeedle) ||
          r.id.toLowerCase().includes(assemblerNeedle) ||
          r.group.toLowerCase().includes(assemblerNeedle) ||
          outMeta.name.toLowerCase().includes(assemblerNeedle) ||
          outMeta.shortName.toLowerCase().includes(assemblerNeedle) ||
          matchesExternalSearchAlias(r.id, assemblerNeedle) ||
          matchesExternalSearchAlias(r.result, assemblerNeedle)
        );
      })
    : assemblerRecipes.filter((r) => r.group === effectiveAssemblerGroup);
  const activeAssemblerRecipe =
    assemblerRecipes.find((r) => r.id === activeAssemblerRecipeId) ??
    filteredAssemblerRecipes[0] ??
    assemblerRecipes[0];

  const toggleTab = (tab: Exclude<CapytorioDrawerTab, 'none'>) => {
    setDrawerTab((prev) => (prev === tab ? 'none' : tab));
  };

  return (
    <>
      {/* TOP-LEFT COMPACT FACTORIO UNDO / REDO STRIP (Alt moved into Menu & Capytorio Settings) */}
      <div
        data-testid="capytorio-history-bar"
        aria-label="Building Undo and Redo Controls"
        className={`fixed left-[calc(0.5rem+var(--sal))] z-30 pointer-events-auto ${
          isTopBarVisible ? 'top-[calc(48px+var(--sat))]' : 'top-[calc(0.5rem+var(--sat))]'
        }`}
      >
        <div className={`${CAPYTORIO_PANEL_FRAME} p-0.5 flex items-center gap-1 text-[#e6e8ec]`}>
          <button
            type="button"
            data-testid="capytorio-undo-btn"
            disabled={!snap.history.canUndo}
            onClick={onUndoAction}
            title={
              snap.history.canUndo && snap.history.nextUndoLabel
                ? `Undo: ${snap.history.nextUndoLabel} [Ctrl+Z]`
                : 'Nothing to undo [Ctrl+Z]'
            }
            aria-label="Undo last building action"
            className={`h-6 w-7 rounded-[2px] flex items-center justify-center shrink-0 ${
              snap.history.canUndo
                ? `${CAPYTORIO_BTN_IDLE} cursor-pointer`
                : 'bg-[#202228] border border-[#323640] text-[#5c6270] cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
          </button>

          {snap.history.canRedo && (
            <button
              type="button"
              data-testid="capytorio-redo-btn"
              onClick={onRedoAction}
              title={
                snap.history.nextRedoLabel
                  ? `Redo: ${snap.history.nextRedoLabel} [Ctrl+Y]`
                  : 'Redo building action [Ctrl+Y]'
              }
              aria-label="Redo building action"
              className={`h-6 w-7 rounded-[2px] flex items-center justify-center shrink-0 ${CAPYTORIO_BTN_IDLE} cursor-pointer`}
            >
              <Redo2 className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {onToggleRemoteView && (
            <button
              type="button"
              data-testid="capytorio-remote-view-btn"
              onClick={onToggleRemoteView}
              title="Toggle Instant Remote View [M] across CapySol planets & Space Platforms"
              aria-label="Toggle Remote View"
              className={`h-6 px-1.5 rounded-[2px] flex items-center gap-1 shrink-0 text-[10px] font-mono font-semibold cursor-pointer ${
                snap.remoteView?.active ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
              }`}
            >
              <span className="truncate max-w-[56px]">
                {snap.remoteView?.isViewingSpacePlatform
                  ? snap.remoteView.viewedSurfaceName
                  : 'Remote'}
              </span>
              <span className="hidden sm:inline opacity-80">[M]</span>
            </button>
          )}

          {onToggleMapSearch && (
            <button
              type="button"
              data-testid="capytorio-map-search-btn"
              aria-pressed={mapSearchOpen}
              onClick={onToggleMapSearch}
              title="Map Resource & Factory Search — find ore patches, oil, buildings, and active recipes [Ctrl+F]"
              aria-label="Map Search"
              className={`h-6 px-1.5 rounded-[2px] flex items-center gap-1 shrink-0 text-[10px] font-mono font-semibold cursor-pointer ${
                mapSearchOpen ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
              }`}
            >
              <Search className="w-3 h-3 shrink-0 text-[#38bdf8]" aria-hidden="true" />
              <span className="hidden sm:inline">Find</span>
            </button>
          )}

          {onToggleGraphs && (() => {
            const sat01 = Math.max(
              0,
              Math.min(
                1,
                snap.powerDemandMw > 1e-4
                  ? snap.powerSupplyMw / snap.powerDemandMw
                  : snap.powerSupplyMw > 1e-4
                    ? 1
                    : 0
              )
            );
            const satPct = Math.round(sat01 * 100);
            const barColor =
              satPct >= 95 ? 'bg-[#4ade80]' : satPct >= 60 ? 'bg-[#f4b054]' : 'bg-[#f87171]';
            const zapColor =
              satPct >= 95 ? 'text-[#4ade80]' : satPct >= 60 ? 'text-[#f4b054]' : 'text-[#f87171]';
            return (
              <button
                type="button"
                data-testid="capytorio-hud-power-bar"
                aria-pressed={graphsOpen}
                onClick={onToggleGraphs}
                title={`Power & Production Graphs [P] — ${formatCapytorioPowerMw(snap.powerDemandMw)} / ${formatCapytorioPowerMw(snap.powerSupplyMw)} (${satPct}% satisfaction)`}
                aria-label="Open Power and Production Statistics"
                className={`h-6 px-1.5 rounded-[2px] flex items-center gap-1.5 shrink-0 text-[10px] font-mono tabular-nums cursor-pointer ${
                  graphsOpen ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                }`}
              >
                <Zap className={`w-3 h-3 shrink-0 ${graphsOpen ? 'text-[#151618]' : zapColor}`} aria-hidden="true" />
                <span className="whitespace-nowrap">
                  {formatCapytorioPowerMw(snap.powerDemandMw)}/{formatCapytorioPowerMw(snap.powerSupplyMw)}
                </span>
                <span className="hidden xs:inline-block sm:inline-block w-7 h-1.5 rounded-[1px] bg-[#14171d] border border-[#3a404d] overflow-hidden shrink-0">
                  <span className={`block h-full ${barColor}`} style={{ width: `${satPct}%` }} />
                </span>
                <span className="hidden sm:inline opacity-80">[P]</span>
              </button>
            );
          })()}
        </div>
      </div>

      {/* LAZY INSTANT REMOTE VIEW SURFACE RAIL (Mounted ONLY while Remote View [M] is active) */}
      {snap.remoteView?.active && onOpenRemoteViewSurface && onExitRemoteView && (
        <Suspense fallback={null}>
          <LazyCapytorioRemoteViewBar
            snap={snap}
            onSelectSurface={(sid) => onOpenRemoteViewSurface(sid)}
            onExitRemoteView={onExitRemoteView}
            onFlyUfoToPlanet={
              onFlyToPlanet ? (pid) => onFlyToPlanet(pid, false) : undefined
            }
          />
        </Suspense>
      )}

      {/* LAZY MAP RESOURCE & FACTORY SEARCH PANEL + LIVE PIN WATCHLIST (FFF-426) */}
      {(mapSearchOpen || activeSurfacePinCount > 0) &&
        onSearchMap &&
        onFocusMapTile &&
        onCloseMapSearch &&
        onSetMapSearchHighlights && (
          <Suspense fallback={null}>
            <LazyCapytorioMapSearchPanel
              open={mapSearchOpen}
              surfaceId={activeSearchSurfaceId}
              remoteViewActive={Boolean(snap.remoteView?.active)}
              pins={activeSurfacePins}
              onClose={onCloseMapSearch}
              onSearchMap={onSearchMap}
              onFocusTile={onFocusMapTile}
              onTogglePin={handleToggleMapPin}
              onRemovePin={handleRemoveMapPin}
              onSyncHighlights={onSetMapSearchHighlights}
            />
          </Suspense>
        )}

      {/* CELEBRATORY NON-BLOCKING SPACE AGE VICTORY BANNER (Solar System Edge -> Booped Planet) */}
      {!victoryBannerDismissed &&
        snap.spacePlatforms &&
        (() => {
          const edgePlatform = snap.spacePlatforms.find((p) => p.solarSystemEdgeReached);
          if (!edgePlatform) return null;
          return (
            <Suspense fallback={null}>
              <LazyCapytorioVictoryBanner
                visible
                platformName={edgePlatform.name}
                shatteredDistanceKm={edgePlatform.maxShatteredDistanceKm ?? 0}
                promethiumChunks={snap.pocketItems.promethium_asteroid_chunk ?? 0}
                onContinueShatteredPlanet={
                  onSetSpacePlatformDestination
                    ? () => {
                        onSetSpacePlatformDestination(edgePlatform.surfaceId, 'booped_planet');
                        setVictoryBannerDismissed(true);
                      }
                    : undefined
                }
                onDismiss={() => setVictoryBannerDismissed(true)}
              />
            </Suspense>
          );
        })()}

      {/* NON-OBSTRUCTIVE DOCKED FACTORIO WORLD GENERATOR DRAWER (Live 3D terrain remains visible!) */}
      {drawerTab === 'worldgen' && onApplyMapGen && (
        <Suspense fallback={null}>
          <LazyCapytorioWorldGenDrawer
            activeConfig={snap.mapGen}
            activePlanetId={activePlanetId}
            machineCount={snap.machineCount}
            isTopBarVisible={isTopBarVisible}
            onApplyMapGen={onApplyMapGen}
            onFlyToPlanet={onFlyToPlanet}
            onDownloadSaveBackup={onDownloadSaveBackup ?? (() => {})}
            onClose={() => setDrawerTab('none')}
            showToast={showToast}
          />
        </Suspense>
      )}

      {/* CENTERED FACTORIO MODAL LAYER (sits cleanly below the single top line, leaves bottom Quickbar clickable) */}
      {drawerTab !== 'none' &&
        drawerTab !== 'worldgen' &&
        (drawerTab !== 'inspect' ||
          Boolean(inspected || hasInspectModalDetails(inspectedTile) || hasMilestone2InspectDetails)) && (
        <div
          className={`fixed inset-x-0 ${
            isTopBarVisible
              ? 'top-[calc(2.5rem+var(--sat))] pt-2 sm:pt-3'
              : 'top-[var(--sat)] pt-[44px] sm:pt-[46px]'
          } bottom-[calc(124px+var(--sab))] sm:bottom-[calc(78px+var(--sab))] z-20 flex items-center justify-center px-2 pb-2 sm:px-4 sm:pb-4 bg-black/55 pointer-events-auto`}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setDrawerTab('none');
            }
          }}
        >
          {/* CHARACTER INVENTORY & CRAFTING WINDOW */}
          {(drawerTab === 'inventory' || drawerTab === 'craft') && (
            <CapytorioInventoryCraftDrawer
              snap={snap}
              drawerTab={drawerTab}
              setDrawerTab={setDrawerTab}
              effPct={effPct}
              totalSciInPocket={totalSciInPocket}
              craftGroup={craftGroup}
              setCraftGroup={setCraftGroup}
              selectedCraftRecipeId={selectedCraftRecipeId}
              setSelectedCraftRecipeId={setSelectedCraftRecipeId}
              pocketCraftableRecipes={pocketCraftableRecipes}
              luaCatalogInfo={luaCatalogInfo}
              setLuaCatalogInfo={setLuaCatalogInfo}
              invSearchInputRef={invSearchInputRef}
              craftSearchInputRef={craftSearchInputRef}
              onCollectAllOutputs={onCollectAllOutputs}
              onFeedScience={onFeedScience}
              onSelectTool={onSelectTool}
              onCraftRecipe={onCraftRecipe}
              onGrantFreeItem={onGrantFreeItem}
              onEquipArmor={onEquipArmor}
              onInstallEquipmentModule={onInstallEquipmentModule}
              onRemoveEquipmentModule={onRemoveEquipmentModule}
              onTriggerDischargeDefense={onTriggerDischargeDefense}
              onOpenPedia={(entryId) => onOpenPedia(entryId)}
              onSelectedPediaEntryChange={onSelectedPediaEntryChange}
              showSlotTooltip={showSlotTooltip}
              hideSlotTooltip={hideSlotTooltip}
              showToast={showToast}
            />
          )}

          {/* TECHNOLOGY RESEARCH WINDOW */}
          {drawerTab === 'tech' && (
            <CapytorioTechDrawer
              snap={snap}
              effPct={effPct}
              totalSciInPocket={totalSciInPocket}
              techSearchInputRef={techSearchInputRef}
              onFeedScience={onFeedScience}
              onSelectTech={onSelectTech}
              onEnqueueTech={onEnqueueTech}
              onRemoveQueuedTech={onRemoveQueuedTech}
              onOpenPedia={(entryId) => onOpenPedia(entryId)}
              onClose={() => setDrawerTab('none')}
            />
          )}

          {/* 3D MAP GO-HERE PICK BANNER */}
          {snap.goHerePickTrainId !== null && (
            <div className="pointer-events-auto fixed top-14 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-[3px] bg-[#1f2126]/95 border-2 border-[#e58926] text-[#f5f6f8] font-mono text-[11px] flex items-center gap-2.5 shadow-lg">
              <span className="text-[#f4b054] font-bold">
                Go Here (Train #{snap.goHerePickTrainId})
              </span>
              <span className="text-[#c5c9d1]">
                Ctrl+Click or tap any reachable rail track (5s temp stop)
              </span>
              <button
                type="button"
                onClick={() => onSetGoHerePickTrainId?.(null)}
                className={`h-6 px-2 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
              >
                Cancel
              </button>
            </div>
          )}

          {/* TRAIN INSPECTOR MODAL (Lazily Loaded in feature-capytorio-rails) */}
          {drawerTab === 'inspect' && inspectedTile?.train && (
            <Suspense fallback={null}>
              <LazyCapytorioTrainInspectorModal
                train={inspectedTile.train}
                allTrainStops={snap.allTrainStops}
                allTrainGroups={snap.allTrainGroups}
                railMapSegments={snap.railMapSegments}
                onClose={() => setDrawerTab('none')}
                onSetTrainMode={(trainId, mode) => onSetTrainMode?.(trainId, mode)}
                onSetTrainGroup={(trainId, groupName) => onSetTrainGroup?.(trainId, groupName)}
                onApplyQuickPreset={(trainId, preset, stationA, stationB) =>
                  onApplyTrainQuickPreset?.(trainId, preset, stationA, stationB)
                }
                onUpdateTrainSchedule={(trainId, schedule) =>
                  onUpdateTrainSchedule?.(trainId, schedule)
                }
                onAddTrainInterrupt={(trainId, interrupt) =>
                  onAddTrainInterrupt?.(trainId, interrupt)
                }
                onRemoveTrainInterrupt={(trainId, interruptId) =>
                  onRemoveTrainInterrupt?.(trainId, interruptId)
                }
                onAddTemporaryRailStop={(trainId, gx, gz, waitSeconds) =>
                  onAddTemporaryRailStop?.(trainId, gx, gz, waitSeconds)
                }
                onStartGoHereMapPick={(trainId) => {
                  onSetGoHerePickTrainId?.(trainId);
                  setDrawerTab('none');
                }}
                onCancelRollingStockUpgrade={(trainId, carId) =>
                  onCancelRollingStockUpgrade?.(trainId, carId)
                }
                onSetCargoWagonSlotLimit={onSetCargoWagonSlotLimit}
                isEmbarked={snap.embarkedTrain?.id === inspectedTile.train.id}
                onEmbarkTrain={(trainId) => onEmbarkTrain?.(trainId)}
                onDisembarkTrain={() => onDisembarkTrain?.()}
                onCoupleTrain={(trainId) => onCoupleTrain?.(trainId)}
                onDecoupleTrain={(trainId, splitIdx) => onDecoupleTrain?.(trainId, splitIdx)}
                onRefuelTrain={(trainId) => onRefuelTrain?.(trainId)}
              />
            </Suspense>
          )}

          {/* MACHINE & UNIVERSAL ENTITY INSPECTOR WINDOW */}
          {drawerTab === 'inspect' && !inspectedTile?.train && (
            <div
              data-testid="capytorio-drawer-inspect"
              role="dialog"
              aria-label="Factorio Entity Inspector"
              onPointerDownCapture={() => {
                inspectTapGuardRef.current = disarmInspectOpenTapGuard(inspectTapGuardRef.current);
              }}
              onKeyDownCapture={() => {
                inspectTapGuardRef.current = disarmInspectOpenTapGuard(inspectTapGuardRef.current);
              }}
              onPointerMoveCapture={(e) => {
                if (
                  e.pointerType === 'mouse' &&
                  inspectTapGuardRef.current.hoverSuppressed &&
                  Date.now() - inspectTapGuardRef.current.openedAtMs >= 80
                ) {
                  inspectTapGuardRef.current = {
                    ...inspectTapGuardRef.current,
                    hoverSuppressed: false,
                  };
                }
              }}
              onClickCapture={(e) => {
                if (
                  shouldSuppressInspectorGhostClick(
                    inspectTapGuardRef.current,
                    Date.now(),
                    e.detail
                  )
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className={`${CAPYTORIO_PANEL_FRAME} w-full max-w-[680px] max-h-full flex flex-col overflow-hidden text-[#e6e8ec]`}
            >
              <div className={CAPYTORIO_HEADER_BAR}>
                <div className="flex items-center gap-2 min-w-0">
                  {inspected ? (
                    <CapytorioMachineIcon
                      machineType={inspected.type}
                      variantItemId={inspected.variantItemId}
                      color={hexToCss(inspectedSpec?.tintHex ?? CAPYTORIO_MACHINE_SPECS[inspected.type].colorHex)}
                      size={18}
                      className="shrink-0"
                    />
                  ) : inspectedTile?.tree ? (
                    <CapytorioWorldIcon kind="tree" size={18} className="shrink-0" />
                  ) : inspectedTile?.resource ? (
                    (() => {
                      const meta = getCapytorioItemMeta(inspectedTile.resource.id);
                      const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                      return (
                        <CapytorioItemIcon
                          itemId={meta.id}
                          shape={shape}
                          color={meta.cssColor}
                          size={18}
                          className="shrink-0"
                        />
                      );
                    })()
                  ) : inspectedTile?.isBeacon ? (
                    <CapytorioWorldIcon kind="beacon" size={18} className="shrink-0" />
                  ) : (
                    <CapytorioWorldIcon kind="terrain" size={18} className="shrink-0" />
                  )}
                  <span className="text-xs font-bold tracking-wider uppercase text-[#f4b054] truncate">
                    {inspected
                      ? `${inspectedSpec?.name ?? CAPYTORIO_MACHINE_SPECS[inspected.type].name} (${inspected.gx}, ${inspected.gz})`
                      : inspectedTile
                        ? `${inspectedTile.title} (${inspectedTile.gx}, ${inspectedTile.gz})`
                        : 'Entity Inspector'}
                  </span>
                  {inspected && (
                    <span className="text-[10px] font-mono text-[#9aa0ac] shrink-0">
                      Facing {DIR_LABELS[inspected.dir] ?? 'E'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {(inspected || inspectedTile) && (
                    <button
                      type="button"
                      data-testid="capytorio-inspect-pedia-btn"
                      onClick={() => {
                        const entryId = inspected
                          ? inspected.variantItemId ?? inspected.type
                          : inspectedTile
                            ? resolveTilePediaEntryId(inspectedTile)
                            : CAPYPEDIA_ABOUT_ENTRY_ID;
                        onOpenPedia(entryId, inspectedTile);
                      }}
                      title="Open in Capypedia"
                      aria-label="Open inspected entity in Capypedia"
                      className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#f4b054]" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDrawerTab('none')}
                    aria-label="Close Entity Inspector"
                    className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div
                onWheel={(e) => e.stopPropagation()}
                className="p-2.5 space-y-2.5 overflow-y-auto overscroll-contain touch-pan-y"
              >
                {inspected ? (
                  !(inspected.type === 'assembler' && assemblerRecipePickerOpen) && (
                  <div className={`${CAPYTORIO_WELL} p-2.5 space-y-2.5`}>
                    {/* Progress / Burn / Belt Gauge */}
                    {inspectedTile?.machine &&
                    (inspected.type === 'belt' ||
                      inspected.type === 'splitter' ||
                      inspected.type === 'tunnel') ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#c4c9d4]">
                          <span>
                            Items on {inspected.type}:{' '}
                            <strong className="text-[#f4b054]">
                              {inspectedTile.machine.beltItemCount} /{' '}
                              {inspectedTile.machine.beltCapacity}
                            </strong>
                          </span>
                          <span>
                            L {inspectedTile.machine.beltLeftLaneCount}/
                            {inspectedTile.machine.beltLeftLaneCapacity} · R{' '}
                            {inspectedTile.machine.beltRightLaneCount}/
                            {inspectedTile.machine.beltRightLaneCapacity}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-[1px] bg-[#0e1013] border border-[#30343d] overflow-hidden">
                          <div
                            className="h-full bg-[#e58926]"
                            style={{
                              width: `${
                                inspectedTile.machine.beltCapacity > 0
                                  ? Math.min(
                                      100,
                                      Math.round(
                                        (inspectedTile.machine.beltItemCount /
                                          inspectedTile.machine.beltCapacity) *
                                          100
                                      )
                                    )
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                        {inspectedTile.machine.beltItemsByType.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {inspectedTile.machine.beltItemsByType.map((entry) => {
                              const meta = getCapytorioItemMeta(entry.item);
                              const shape =
                                meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                              return (
                                <CapytorioSlotTile
                                  key={entry.item}
                                  compact
                                  label={meta.shortName}
                                  title={`${meta.name}: ${entry.count}`}
                                  count={entry.count}
                                  variantItemId={meta.id}
                                  itemShape={shape}
                                  color={meta.cssColor}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : inspected.type === 'chest' &&
                      inspectedTile?.machine?.isStorageChest !== false ? (
                      (() => {
                        const totalChestSlots = getCapytorioChestSlotCount(inspected.variantItemId);
                        const activeLimit =
                          inspectedTile?.machine?.chestSlotLimit ?? totalChestSlots;
                        const chestMax =
                          inspectedTile?.machine?.chestCapacityItems ??
                          activeLimit * CAPYTORIO_CHEST_ITEMS_PER_SLOT;
                        const fillPct =
                          chestMax > 0
                            ? Math.min(100, Math.round((inspected.outputTotal / chestMax) * 100))
                            : 0;
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#c4c9d4]">
                              <span>
                                Storage:{' '}
                                <strong className="text-[#7ce680]">
                                  {inspected.outputTotal}/{chestMax}
                                </strong>
                              </span>
                              <span className="text-[#f4b054]">
                                {activeLimit}/{totalChestSlots} slots
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-[1px] bg-[#0e1013] border border-[#30343d] overflow-hidden">
                              <div
                                className={
                                  fillPct >= 100 ? 'h-full bg-[#e58926]' : 'h-full bg-[#45b649]'
                                }
                                style={{ width: `${fillPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()
                    ) : inspectedTile?.machine?.isElectricPole && inspectedTile.electricNetwork ? (
                      <ElectricNetworkInfoCard
                        network={inspectedTile.electricNetwork}
                        poleSupplyArea={inspectedTile.machine.poleSupplyArea}
                        poleWireReach={inspectedTile.machine.poleWireReach}
                      />
                    ) : inspectedTile?.machine?.variantItemId === 'accumulator' ? (
                      (() => {
                        const curMj = inspectedTile.machine.accumulatorEnergyMj ?? 0;
                        const capMj = inspectedTile.machine.accumulatorCapacityMj ?? 5.0;
                        const pct = capMj > 0 ? Math.min(100, Math.round((curMj / capMj) * 100)) : 0;
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#7dd3fc]">
                              <span>
                                Stored Charge: {curMj.toFixed(2)} / {capMj.toFixed(0)} MJ ({pct}%)
                              </span>
                              <span>300 kW max</span>
                            </div>
                            <div className="h-2 w-full rounded-[1px] bg-[#0e1013] border border-[#30343d] overflow-hidden">
                              <div className="h-full bg-[#38bdf8]" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })()
                    ) : inspected.type === 'assembler' ? (
                      (() => {
                        const craftPct = Math.round(inspected.craftProgress * 100);
                        const inputCap =
                          inspected.inputCapacity ?? inspectedTile?.machine?.inputCapacity;
                        const inputCapLabel = inputCap
                          ? `${inspected.inputTotal}/${inputCap}`
                          : `${inspected.inputTotal}`;
                        const outputCap =
                          inspected.outputCapacity ?? inspectedTile?.machine?.outputCapacity;
                        const outputCapLabel = outputCap
                          ? `${inspected.outputTotal}/${outputCap}`
                          : `${inspected.outputTotal}`;
                        const flowSlots = buildAssemblerCraftingFlowSlots(
                          activeAssemblerRecipe,
                          inspected.inputBuffer,
                          inspected.outputBuffer,
                          inspectedTile?.machine?.fluidBoxes
                        );
                        const recMeta = activeAssemblerRecipe
                          ? getCapytorioItemMeta(activeAssemblerRecipe.result)
                          : null;
                        const recPlaceable = activeAssemblerRecipe
                          ? CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[activeAssemblerRecipe.result]
                          : undefined;
                        const recShape = recMeta
                          ? recMeta.shape ??
                            resolveCapytorioItemShape(recMeta.id, recMeta.category)
                          : 'gear';
                        const recColor = recPlaceable?.tintHex
                          ? hexToCss(recPlaceable.tintHex)
                          : recMeta?.cssColor ?? '#f4b054';
                        const recFootprint =
                          activeAssemblerRecipe && recPlaceable
                            ? getCapytorioFootprint(
                                recPlaceable.baseType,
                                activeAssemblerRecipe.result
                              )
                            : null;
                        const activeQualityId = inspectedTile?.machine?.recipeQuality ?? 'normal';
                        const activeQualityMeta = (
                          [
                            { id: 'normal', label: 'Normal', color: '#94a3b8' },
                            { id: 'uncommon', label: 'Uncommon', color: '#22c55e' },
                            { id: 'rare', label: 'Rare', color: '#38bdf8' },
                            { id: 'epic', label: 'Epic', color: '#c084fc' },
                            { id: 'legendary', label: 'Legendary', color: '#f59e0b' },
                          ] as const
                        ).find((q) => q.id === activeQualityId);
                        const machineStatus = inspectedTile?.machine?.status;
                        const statusLabel =
                          machineStatus === 'No Power'
                            ? 'No Power'
                            : craftPct > 0 || machineStatus === 'Working'
                              ? 'Working'
                              : machineStatus || 'Idle';
                        const openRecipeTip = (el: HTMLElement) => {
                          if (!activeAssemblerRecipe || !recMeta) return;
                          showSlotTooltip(el, {
                            title: activeAssemblerRecipe.name,
                            subtitle: recPlaceable ? 'Placeable Entity' : recMeta.category,
                            description: recPlaceable
                              ? CAPYTORIO_MACHINE_SPECS[recPlaceable.baseType]?.description
                              : undefined,
                            machineType: recPlaceable?.baseType,
                            variantItemId: activeAssemblerRecipe.result,
                            itemShape: recShape,
                            color: recColor,
                            footprint: recFootprint
                              ? `${recFootprint.width}×${recFootprint.height}`
                              : undefined,
                            stockCount: snap.pocketItems[activeAssemblerRecipe.result] ?? 0,
                            outputCount: activeAssemblerRecipe.resultCount,
                            craftTimeSec: activeAssemblerRecipe.craftTimeSec,
                            ingredients: [
                              ...activeAssemblerRecipe.ingredients.map((i) => ({
                                id: i.item,
                                name: getCapytorioItemMeta(i.item).name,
                                have:
                                  (inspected.inputBuffer[i.item] ?? 0) +
                                  (snap.pocketItems[i.item] ?? 0),
                                need: i.count,
                              })),
                              ...(activeAssemblerRecipe.fluidIngredients?.map((f) => {
                                const fBox = inspectedTile?.machine?.fluidBoxes?.find(
                                  (fb) => fb.fluidId === f.fluid
                                );
                                return {
                                  id: f.fluid,
                                  name: `${getCapytorioItemMeta(f.fluid).name} (Fluid)`,
                                  have: Math.round(fBox?.segmentAmount ?? 0),
                                  need: f.amount,
                                };
                              }) ?? []),
                            ],
                            hint: 'Alt+Click Pedia · Press Change recipe to switch',
                          });
                        };

                        return (
                          <div
                            data-testid="capytorio-assembler-recipe-overview"
                            className="space-y-2"
                          >
                            {machineStatus === 'No Power' && (
                              <div className="px-2 py-1 rounded-[2px] bg-[#3a1616] border border-[#ef4444]/75 text-[#fca5a5] font-mono text-[10px] flex items-center gap-1.5">
                                <Zap className="w-3 h-3 text-[#facc15] shrink-0" aria-hidden="true" />
                                <span>
                                  No Power — place an Electric pole nearby wired to a power source.
                                </span>
                              </div>
                            )}

                            {/* Factorio-Style Recipe Header Row */}
                            <div className="p-2 rounded-[2px] bg-[#121417] border border-[#2b2e35] flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                {activeAssemblerRecipe && recMeta ? (
                                  <CapytorioSlotTile
                                    mini
                                    suppressNativeTitle
                                    testId="capytorio-assembler-active-recipe-icon"
                                    label={recMeta.shortName}
                                    title={`Active Recipe: ${activeAssemblerRecipe.name} (×${activeAssemblerRecipe.resultCount})`}
                                    count={`×${activeAssemblerRecipe.resultCount}`}
                                    selected
                                    machineType={recPlaceable?.baseType}
                                    variantItemId={activeAssemblerRecipe.result}
                                    itemShape={recShape}
                                    color={recColor}
                                    onMouseEnter={(e) => openRecipeTip(e.currentTarget)}
                                    onFocus={(e) => openRecipeTip(e.currentTarget)}
                                    onMouseLeave={hideSlotTooltip}
                                    onBlur={hideSlotTooltip}
                                    onLongPress={() => {
                                      hideSlotTooltip();
                                      onOpenPedia(activeAssemblerRecipe.result);
                                    }}
                                    onClick={(e) => {
                                      if (e.altKey) {
                                        e.preventDefault();
                                        hideSlotTooltip();
                                        onOpenPedia(activeAssemblerRecipe.result);
                                      }
                                    }}
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-[2px] bg-[#0e1013] border border-dashed border-[#3b404c] flex items-center justify-center text-[9px] font-mono text-[#6d7380] shrink-0">
                                    None
                                  </div>
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] font-bold text-[#f4b054] break-words leading-tight">
                                      {activeAssemblerRecipe?.name ?? 'No recipe selected'}
                                    </span>
                                    {snap.maxUnlockedQuality &&
                                      snap.maxUnlockedQuality !== 'normal' &&
                                      activeQualityMeta && (
                                        <span
                                          data-testid="capytorio-assembler-quality-badge"
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#181b21] border border-[#30343e] text-[9px] font-mono text-[#cbd5e1] shrink-0"
                                        >
                                          <span
                                            className="inline-block w-1.5 h-1.5 rounded-full"
                                            style={{ backgroundColor: activeQualityMeta.color }}
                                          />
                                          {activeQualityMeta.label}
                                        </span>
                                      )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9.5px] font-mono tabular-nums text-[#9aa0ac]">
                                    {activeAssemblerRecipe && (
                                      <span>
                                        ×{activeAssemblerRecipe.resultCount} ·{' '}
                                        {activeAssemblerRecipe.craftTimeSec}s
                                      </span>
                                    )}
                                    {typeof inspectedSpec?.tierMult === 'number' && (
                                      <span>Speed {inspectedSpec.tierMult.toFixed(1)}×</span>
                                    )}
                                    <span
                                      className={
                                        machineStatus === 'No Power'
                                          ? 'text-[#fca5a5] font-semibold'
                                          : craftPct > 0 || machineStatus === 'Working'
                                            ? 'text-[#86ef92] font-semibold'
                                            : 'text-[#9aa0ac]'
                                      }
                                    >
                                      {statusLabel}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                data-testid="capytorio-assembler-change-recipe-btn"
                                onClick={() => {
                                  hideSlotTooltip();
                                  setAssemblerRecipePickerOpen(true);
                                }}
                                className={`min-h-[34px] sm:min-h-[28px] px-2.5 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1.5 shrink-0 ${CAPYTORIO_BTN_ACTIVE}`}
                              >
                                <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Change recipe</span>
                              </button>
                            </div>

                            {/* Factorio Crafting Flow: Ingredients -> Progress Bar -> Products */}
                            <div
                              data-testid="capytorio-inspect-buffers"
                              className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(124px,0.8fr)_minmax(0,1fr)] gap-1.5 items-stretch"
                            >
                              {/* Ingredients / Input Buffer */}
                              <div
                                data-testid="capytorio-assembler-crafting-flow"
                                className="order-1 p-1.5 rounded-[2px] bg-[#121417] border border-[#282b33] min-w-0 flex flex-col justify-between"
                              >
                                <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono uppercase text-[#8e95a2] mb-1">
                                  <span className="truncate">Ingredients</span>
                                  <span className="tabular-nums text-[#c4c9d4] shrink-0">
                                    {inputCapLabel}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 min-h-[40px]">
                                  {flowSlots.ingredientSlots.map((slot) => {
                                    const meta = getCapytorioItemMeta(slot.item);
                                    const shape =
                                      meta.shape ??
                                      resolveCapytorioItemShape(slot.item, meta.category);
                                    const pocketQty = snap.pocketItems[slot.item] ?? 0;
                                    const slotCount = slot.isExtra
                                      ? slot.inMachine
                                      : `${slot.inMachine}/${slot.need}`;
                                    const openIngTip = (el: HTMLElement) =>
                                      showSlotTooltip(el, {
                                        title: meta.name,
                                        subtitle: slot.isExtra
                                          ? 'Input Buffer (Unused)'
                                          : 'Recipe Ingredient',
                                        variantItemId: meta.id,
                                        itemShape: shape,
                                        color: meta.cssColor,
                                        stockCount: pocketQty,
                                        ingredients: slot.isExtra
                                          ? undefined
                                          : [
                                              {
                                                id: slot.item,
                                                name: 'In Machine',
                                                have: slot.inMachine,
                                                need: slot.need,
                                              },
                                            ],
                                        hint: 'Alt+Click Pedia',
                                      });
                                    return (
                                      <CapytorioSlotTile
                                        key={`ing-${slot.item}`}
                                        mini
                                        suppressNativeTitle
                                        label={meta.shortName}
                                        title={
                                          slot.isExtra
                                            ? `${meta.name}: ${slot.inMachine} in input`
                                            : `${meta.name}: ${slot.inMachine}/${slot.need} in machine (${pocketQty} in pocket)`
                                        }
                                        count={slotCount}
                                        accent={slot.ready ? 'craftable' : 'none'}
                                        variantItemId={meta.id}
                                        itemShape={shape}
                                        color={meta.cssColor}
                                        onMouseEnter={(e) => openIngTip(e.currentTarget)}
                                        onFocus={(e) => openIngTip(e.currentTarget)}
                                        onMouseLeave={hideSlotTooltip}
                                        onBlur={hideSlotTooltip}
                                        onLongPress={() => {
                                          hideSlotTooltip();
                                          onOpenPedia(meta.id);
                                        }}
                                        onClick={(e) => {
                                          if (e.altKey) {
                                            e.preventDefault();
                                            hideSlotTooltip();
                                            onOpenPedia(meta.id);
                                          }
                                        }}
                                      />
                                    );
                                  })}
                                  {flowSlots.fluidIngredientSlots.map((fSlot) => {
                                    const fMeta = getCapytorioItemMeta(fSlot.fluid);
                                    return (
                                      <span
                                        key={`f-ing-${fSlot.fluid}`}
                                        className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] tabular-nums border inline-flex items-center gap-1 ${
                                          fSlot.ready
                                            ? 'bg-[#122634] border-[#38bdf8]/75 text-[#7dd3fc]'
                                            : 'bg-[#261616] border-[#d9483b]/65 text-[#f2857c]'
                                        }`}
                                      >
                                        <span
                                          className="w-2 h-2 rounded-full shrink-0"
                                          style={{ backgroundColor: fMeta.cssColor }}
                                        />
                                        {fSlot.have}/{fSlot.need} {fMeta.shortName}
                                      </span>
                                    );
                                  })}
                                  {flowSlots.ingredientSlots.length === 0 &&
                                    flowSlots.fluidIngredientSlots.length === 0 && (
                                      <span className="text-[9.5px] text-[#6d7380]">Empty</span>
                                    )}
                                </div>
                              </div>

                              {/* Center: Crafting Progress Bridge */}
                              <div className="order-3 col-span-2 sm:order-2 sm:col-span-1 p-1.5 rounded-[2px] bg-[#101216] border border-[#262a33] min-w-0 flex flex-col justify-center gap-1.5">
                                <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums text-[#c4c9d4]">
                                  <span className="truncate">Craft Progress</span>
                                  <span className="inline-flex items-center gap-1 text-[#86ef92] font-bold shrink-0">
                                    <span>{craftPct}%</span>
                                    <ArrowRight
                                      className="w-3 h-3 text-[#45b649] shrink-0"
                                      aria-hidden="true"
                                    />
                                  </span>
                                </div>
                                <div className="h-2.5 w-full rounded-[1px] bg-[#0a0c0f] border border-[#30343d] overflow-hidden">
                                  <div
                                    className="h-full bg-[#45b649] transition-[width] duration-100"
                                    style={{ width: `${craftPct}%` }}
                                  />
                                </div>
                                <div className="text-[8.5px] font-mono tabular-nums text-[#8e95a2] text-center">
                                  In {inputCapLabel} · Out {outputCapLabel}
                                </div>
                              </div>

                              {/* Right: Products / Output Buffer */}
                              <div className="order-2 sm:order-3 p-1.5 rounded-[2px] bg-[#121417] border border-[#282b33] min-w-0 flex flex-col justify-between">
                                <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono uppercase text-[#8e95a2] mb-1">
                                  <span className="truncate">Products</span>
                                  <span className="tabular-nums text-[#7ce680] shrink-0">
                                    {outputCapLabel}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 min-h-[40px]">
                                  {flowSlots.outputSlots.map((slot) => {
                                    const meta = getCapytorioItemMeta(slot.item);
                                    const shape =
                                      meta.shape ??
                                      resolveCapytorioItemShape(slot.item, meta.category);
                                    const placeable =
                                      CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[slot.item];
                                    const slotColor = placeable?.tintHex
                                      ? hexToCss(placeable.tintHex)
                                      : meta.cssColor;
                                    const badgeText =
                                      slot.inOutput > 0
                                        ? slot.inOutput
                                        : slot.yieldCount > 0
                                          ? `×${slot.yieldCount}`
                                          : 0;
                                    const openOutTip = (el: HTMLElement) =>
                                      showSlotTooltip(el, {
                                        title: meta.name,
                                        subtitle: slot.isExtra
                                          ? 'Output Buffer'
                                          : `Recipe Product (×${slot.yieldCount})`,
                                        machineType: placeable?.baseType,
                                        variantItemId: meta.id,
                                        itemShape: shape,
                                        color: slotColor,
                                        stockCount: slot.inOutput,
                                        outputCount: slot.yieldCount || undefined,
                                        hint: 'Alt+Click Pedia',
                                      });
                                    return (
                                      <CapytorioSlotTile
                                        key={`out-${slot.item}`}
                                        mini
                                        suppressNativeTitle
                                        label={meta.shortName}
                                        title={
                                          slot.isExtra
                                            ? `${meta.name}: ${slot.inOutput} in output`
                                            : `${meta.name}: ${slot.inOutput} in output (yields ×${slot.yieldCount})`
                                        }
                                        count={badgeText}
                                        selected={slot.inOutput > 0}
                                        machineType={placeable?.baseType}
                                        variantItemId={meta.id}
                                        itemShape={shape}
                                        color={slotColor}
                                        onMouseEnter={(e) => openOutTip(e.currentTarget)}
                                        onFocus={(e) => openOutTip(e.currentTarget)}
                                        onMouseLeave={hideSlotTooltip}
                                        onBlur={hideSlotTooltip}
                                        onLongPress={() => {
                                          hideSlotTooltip();
                                          onOpenPedia(meta.id);
                                        }}
                                        onClick={(e) => {
                                          if (e.altKey) {
                                            e.preventDefault();
                                            hideSlotTooltip();
                                            onOpenPedia(meta.id);
                                          }
                                        }}
                                      />
                                    );
                                  })}
                                  {flowSlots.fluidOutputSlots.map((fOut) => {
                                    const fMeta = getCapytorioItemMeta(fOut.fluid);
                                    return (
                                      <span
                                        key={`f-out-${fOut.fluid}`}
                                        className="px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] tabular-nums bg-[#13222e] border border-[#38bdf8]/50 text-[#bae6fd] inline-flex items-center gap-1"
                                      >
                                        <span
                                          className="w-2 h-2 rounded-full shrink-0"
                                          style={{ backgroundColor: fMeta.cssColor }}
                                        />
                                        {fOut.amount} {fMeta.shortName}
                                      </span>
                                    );
                                  })}
                                  {flowSlots.outputSlots.length === 0 &&
                                    flowSlots.fluidOutputSlots.length === 0 && (
                                      <span className="text-[9.5px] text-[#6d7380]">Empty</span>
                                    )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()
                    ) : inspectedTile?.turret ? null : (
                      <div className="space-y-1">
                        {inspectedTile?.machine?.status === 'No Power' && (
                          <div className="px-2 py-1 rounded-[2px] bg-[#3a1616] border border-[#ef4444]/75 text-[#fca5a5] font-mono text-[10px] flex items-center gap-1.5">
                            <Zap className="w-3 h-3 text-[#facc15] shrink-0" />
                            <span>No Power — place an Electric pole nearby wired to a power source.</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#c4c9d4]">
                          <span>
                            {inspected.type === 'boiler'
                              ? inspected.variantItemId === 'heat_exchanger'
                                ? (inspectedTile?.machine?.temperatureC ?? 15) >= 500
                                  ? `Exchanging Heat · 10 MW (${Math.round(inspectedTile?.machine?.temperatureC ?? 500)}°C)`
                                  : `Warming Up · Needs 500°C (${Math.round(inspectedTile?.machine?.temperatureC ?? 15)}°C)`
                                : inspected.variantItemId === 'heating_tower'
                                  ? inspected.fuelTimer > 0
                                    ? `Heating Tower · 40 MW (${inspected.fuelTimer.toFixed(1)}s)`
                                    : 'Heating Tower Idle · Feed Chemical Fuel'
                                  : inspected.fuelTimer > 0
                                    ? `Boiling Steam · 1.8 MW (${inspected.fuelTimer.toFixed(1)}s)`
                                    : 'Boiler Idle · Feed Coal/Wood'
                              : inspected.type === 'generator'
                              ? inspectedTile?.machine?.variantItemId === 'nuclear_reactor'
                                ? inspected.fuelTimer > 0
                                  ? `Fission Active · ${Math.round(inspectedTile?.machine?.heatOutputMw ?? 40)} MW (${inspected.fuelTimer.toFixed(0)}s left)`
                                  : (inspected.outputBuffer.depleted_uranium_fuel_cell ?? 0) >=
                                      getCapytorioBurntInventoryMaxCount(inspected, 'depleted_uranium_fuel_cell')
                                    ? 'Spent Fuel Full · Remove Depleted Cells'
                                    : 'Reactor Idle · Feed Uranium Fuel Cells'
                                : inspectedTile?.machine?.variantItemId === 'solar_panel'
                                  ? `Solar · ${formatCapytorioPowerMw(inspectedTile.machine.powerSupplyMw ?? 0)} (${Math.round((snap.solarOutput01 ?? 1) * 100)}% sun)`
                                  : inspectedTile?.machine?.isFuelGenerator === false
                                    ? `Active · ${formatCapytorioPowerMw(inspectedTile.machine.powerSupplyMw ?? 0)} (Fuel-Free)`
                                    : inspected.fuelTimer > 0
                                      ? `Burning Fuel · ${formatCapytorioPowerMw(inspectedTile?.machine?.powerSupplyMw ?? 0.9)} (${inspected.fuelTimer.toFixed(1)}s)`
                                      : `Idle · ${formatCapytorioPowerMw(inspectedTile?.machine?.powerSupplyMw ?? 0.25)} (Feed Wood/Coal)`
                              : inspected.type === 'drill' && inspected.variantItemId !== 'offshore_pump'
                                ? inspected.variantItemId === 'pumpjack'
                                  ? inspectedTile?.resource
                                    ? `Pumping ${inspectedTile.resource.shortName}: ${Math.round(inspected.craftProgress * 100)}%`
                                    : `Pumping Progress: ${Math.round(inspected.craftProgress * 100)}%`
                                  : inspectedTile?.resource
                                    ? `Mining ${inspectedTile.resource.shortName}: ${Math.round(inspected.craftProgress * 100)}%`
                                    : `Mining Progress: ${Math.round(inspected.craftProgress * 100)}%`
                                : `Craft Progress: ${Math.round(inspected.craftProgress * 100)}%`}
                          </span>
                          <span>
                            In {inspected.inputCapacity ? `${inspected.inputTotal}/${inspected.inputCapacity}` : inspected.inputTotal} · Out{' '}
                            {inspected.outputCapacity ? `${inspected.outputTotal}/${inspected.outputCapacity}` : inspected.outputTotal}
                            {inspected.beltItemCount > 0 ? ` · Belt ${inspected.beltItemCount}` : ''}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-[1px] bg-[#0e1013] border border-[#30343d] overflow-hidden">
                          <div
                            className={
                              inspectedTile?.machine?.variantItemId === 'nuclear_reactor'
                                ? 'h-full bg-[#22c55e]'
                                : inspected.type === 'boiler' || inspected.type === 'generator'
                                  ? 'h-full bg-[#e58926]'
                                  : 'h-full bg-[#45b649]'
                            }
                            style={{
                              width: `${
                                inspected.type === 'boiler'
                                  ? inspected.variantItemId === 'heat_exchanger'
                                    ? Math.min(100, Math.round(((inspectedTile?.machine?.temperatureC ?? 15) / 500) * 100))
                                    : Math.min(100, Math.round((inspected.fuelTimer / 14) * 100))
                                  : inspected.type === 'generator'
                                  ? inspectedTile?.machine?.variantItemId === 'nuclear_reactor'
                                    ? Math.min(100, Math.round((inspected.fuelTimer / 200) * 100))
                                    : inspectedTile?.machine?.variantItemId === 'solar_panel'
                                      ? Math.round((snap.solarOutput01 ?? 1) * 100)
                                      : inspectedTile?.machine?.isFuelGenerator === false
                                        ? 100
                                        : Math.min(100, Math.round((inspected.fuelTimer / 14) * 100))
                                  : Math.round(inspected.craftProgress * 100)
                              }%`,
                            }}
                          />
                        </div>
                        {inspected.type === 'drill' && inspectedTile?.drillResources && (() => {
                          const dr = inspectedTile.drillResources;
                          const isFluidExtractor =
                            inspected.variantItemId === 'pumpjack' ||
                            Boolean(dr.expectedResources[0]?.isFluid);
                          const areaSuffix =
                            dr.areaWidth > dr.footprintWidth
                              ? `${dr.areaWidth}×${dr.areaHeight} area`
                              : `${dr.footprintWidth}×${dr.footprintHeight} footprint`;
                          const tileLabel = dr.inspectedTile.resourceId
                            ? dr.inspectedTile.depleted
                              ? `Tile (${dr.inspectedTile.gx}, ${dr.inspectedTile.gz}): ${dr.inspectedTile.shortName} depleted`
                              : `Tile (${dr.inspectedTile.gx}, ${dr.inspectedTile.gz}): ${dr.inspectedTile.remaining.toLocaleString()} ${dr.inspectedTile.shortName}`
                            : `Tile (${dr.inspectedTile.gx}, ${dr.inspectedTile.gz}): Bare ground`;
                          return (
                            <div
                              data-testid="capytorio-drill-ore-underneath"
                              className="mt-1.5 p-2 rounded-[2px] bg-[#121417] border border-[#2a2e38] space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-[9px] font-mono tabular-nums">
                                <span className="uppercase tracking-wider font-bold text-[#f4b054] truncate">
                                  {isFluidExtractor ? 'Resource Underneath' : 'Ore Underneath'} · {areaSuffix}
                                </span>
                                <span
                                  data-testid="capytorio-drill-ore-total"
                                  className={`shrink-0 font-bold ${
                                    dr.totalRemaining > 0 ? 'text-[#f4b054]' : 'text-[#fca5a5]'
                                  }`}
                                >
                                  {dr.totalRemaining > 0
                                    ? `${dr.totalRemaining.toLocaleString()} (${dr.activeTileCount}/${dr.totalOreTileCount} tiles)`
                                    : 'Depleted'}
                                </span>
                              </div>
                              <div className="flex items-start gap-2.5">
                                <div className="flex-1 min-w-0 space-y-1">
                                  {dr.expectedResources.length > 0 ? (
                                    <ul role="list" className="space-y-1">
                                      {dr.expectedResources.map((entry) => {
                                        const meta = getCapytorioItemMeta(entry.id);
                                        const shape =
                                          meta.shape ?? resolveCapytorioItemShape(entry.id, meta.category);
                                        const pct =
                                          entry.initialTotal > 0
                                            ? Math.max(
                                                0,
                                                Math.min(100, Math.round((entry.remaining / entry.initialTotal) * 100))
                                              )
                                            : 0;
                                        return (
                                          <li key={entry.id} className="space-y-0.5">
                                            <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono tabular-nums">
                                              <span className="inline-flex items-center gap-1 min-w-0 text-[#e4e6eb]">
                                                <CapytorioItemIcon
                                                  itemId={entry.id}
                                                  shape={shape}
                                                  color={entry.cssColor}
                                                  size={13}
                                                />
                                                <span className="truncate">{entry.name}</span>
                                              </span>
                                              <span className="shrink-0 text-[#f4b054] font-semibold">
                                                {entry.remaining.toLocaleString()}{' '}
                                                <span className="text-[#8e95a2] font-normal">({pct}%)</span>
                                              </span>
                                            </div>
                                            <div className="h-1 w-full rounded-[1px] bg-[#0b0d10] overflow-hidden">
                                              <div
                                                className="h-full"
                                                style={{
                                                  width: `${pct}%`,
                                                  backgroundColor: entry.cssColor,
                                                }}
                                              />
                                            </div>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  ) : (
                                    <div className="text-[10px] font-mono text-[#fca5a5]">
                                      No ore remaining inside mining area.
                                    </div>
                                  )}
                                  <div
                                    data-testid="capytorio-drill-inspected-tile-ore"
                                    className="text-[9px] font-mono tabular-nums text-[#9aa0ac] truncate pt-0.5"
                                    title={tileLabel}
                                  >
                                    {tileLabel}
                                  </div>
                                </div>
                                {dr.tiles.length > 0 && (
                                  <div
                                    data-testid="capytorio-drill-ore-grid"
                                    role="img"
                                    aria-label={`Under-drill ore map: ${dr.activeTileCount} active ore tile${dr.activeTileCount === 1 ? '' : 's'} totaling ${dr.totalRemaining.toLocaleString()}`}
                                    className="grid shrink-0 gap-[1.5px] p-[2px] rounded-[2px] bg-[#0b0d10] border border-[#2f343f] w-[62px] h-[62px]"
                                    style={{
                                      gridTemplateColumns: `repeat(${dr.gridWidth}, minmax(0, 1fr))`,
                                    }}
                                  >
                                    {dr.tiles.map((cell) => {
                                      const cellTitle = cell.resourceId
                                        ? cell.depleted
                                          ? `(${cell.gx}, ${cell.gz}) ${getCapytorioItemMeta(cell.resourceId).shortName}: Depleted`
                                          : `(${cell.gx}, ${cell.gz}) ${getCapytorioItemMeta(cell.resourceId).shortName}: ${cell.remaining.toLocaleString()} / ${cell.initialAmount.toLocaleString()}`
                                        : `(${cell.gx}, ${cell.gz}) Bare ground`;
                                      return (
                                        <span
                                          key={`${cell.gx},${cell.gz}`}
                                          title={cellTitle}
                                          className={`block rounded-[1px] ${
                                            cell.isInspectedTile
                                              ? 'ring-1 ring-inset ring-white'
                                              : cell.inFootprint
                                                ? 'ring-1 ring-inset ring-[#f4b054]/45'
                                                : ''
                                          }`}
                                          style={{
                                            backgroundColor: cell.resourceId
                                              ? cell.depleted
                                                ? '#3a2d22'
                                                : (cell.cssColor ?? '#60a5fa')
                                              : cell.inFootprint
                                                ? '#20242c'
                                                : '#14171d',
                                            opacity:
                                              cell.resourceId && !cell.depleted
                                                ? 0.28 + 0.72 * cell.remFrac
                                                : 1,
                                          }}
                                        />
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Compact Horizontal Input / Output / Modules Row (always displayed at static height so layout never jumps) */}
                    {(() => {
                      const isStorageChest =
                        inspected.type === 'chest' &&
                        inspectedTile?.machine?.isStorageChest !== false;
                      const isAssemblerMachine = inspected.type === 'assembler';
                      const isNuclearReactor = inspected.variantItemId === 'nuclear_reactor';
                      const hasBuffers =
                        !isStorageChest &&
                        !isAssemblerMachine &&
                        (isNuclearReactor ||
                          inspected.type === 'furnace' ||
                          inspected.type === 'drill' ||
                          inspected.type === 'lab' ||
                          inspected.type === 'boiler' ||
                          (inspected.type === 'generator' &&
                            inspectedTile?.machine?.isFuelGenerator !== false) ||
                          inspected.inputTotal > 0 ||
                          inspected.outputTotal > 0);
                      const totalSlots = inspectedTile?.machine?.moduleSlots ?? 0;
                      const hasModuleSockets = Boolean(
                        inspectedTile?.machine &&
                          totalSlots > 0 &&
                          onInstallModule &&
                          onRemoveModule
                      );
                      if (!hasBuffers && !hasModuleSockets) return null;

                      const installedModules = inspectedTile?.machine?.modules ?? [];
                      const showModuleDetails = installedModules.length > 0 || modulesExpanded;
                      const gridColsClass =
                        hasBuffers && hasModuleSockets
                          ? 'grid-cols-3'
                          : hasBuffers
                            ? 'grid-cols-2'
                            : 'grid-cols-1';
                      const inputCap =
                        inspected.inputCapacity ??
                        inspectedTile?.machine?.inputCapacity ??
                        (isNuclearReactor
                          ? getCapytorioFuelInventoryMaxCount(inspected, 'uranium_fuel_cell')
                          : inspected.variantItemId !== 'heat_exchanger' &&
                              (isCapytorioBurnerMachine(inspected) ||
                                (inspected.type === 'generator' &&
                                  inspectedTile?.machine?.isFuelGenerator !== false))
                            ? computeEffectiveFuelInventoryCapacity(inspected, inspected.inputBuffer)
                            : undefined);
                      const inputCapLabel = inputCap
                        ? `${inspected.inputTotal}/${inputCap}`
                        : `${inspected.inputTotal}`;
                      const outputCap =
                        inspected.outputCapacity ??
                        inspectedTile?.machine?.outputCapacity ??
                        (isNuclearReactor
                          ? getCapytorioBurntInventoryMaxCount(inspected, 'depleted_uranium_fuel_cell')
                          : inspected.type === 'drill'
                            ? CAPYTORIO_DRILL_OUTPUT_CAP
                            : inspected.type === 'chest'
                              ? inspectedTile?.machine?.chestCapacityItems
                              : undefined);
                      const outputCapLabel = outputCap
                        ? `${inspected.outputTotal}/${outputCap}`
                        : `${inspected.outputTotal}`;

                      return (
                        <div className="space-y-1.5">
                          <div
                            data-testid={isAssemblerMachine ? undefined : 'capytorio-inspect-buffers'}
                            className={`grid ${gridColsClass} gap-1.5`}
                          >
                            {hasBuffers && (
                              <div className="p-1.5 rounded-[2px] bg-[#121417] border border-[#282b33] min-w-0">
                                <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono uppercase text-[#8e95a2] mb-1">
                                  <span className="truncate">
                                    {isNuclearReactor ? 'Fuel Input' : 'Input'}
                                  </span>
                                  <span className="tabular-nums text-[#c4c9d4] shrink-0">
                                    {inputCapLabel}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 min-h-[42px]">
                                  {Object.entries(inspected.inputBuffer).filter(
                                    ([, v]) => (v ?? 0) > 0
                                  ).length > 0 ? (
                                    Object.entries(inspected.inputBuffer)
                                      .filter(([, v]) => (v ?? 0) > 0)
                                      .map(([id, qty]) => {
                                        const meta = getCapytorioItemMeta(id);
                                        const shape =
                                          meta.shape ??
                                          resolveCapytorioItemShape(id, meta.category);
                                        const slotCap =
                                          inspected.type === 'boiler' || isNuclearReactor
                                            ? getCapytorioFuelInventoryMaxCount(inspected, id)
                                            : Math.max(getCapytorioItemStackSize(id), qty ?? 0);
                                        return (
                                          <CapytorioSlotTile
                                            key={id}
                                            compact
                                            label={meta.shortName}
                                            title={`${meta.name}: ${qty}/${slotCap}`}
                                            count={qty}
                                            variantItemId={meta.id}
                                            itemShape={shape}
                                            color={meta.cssColor}
                                          />
                                        );
                                      })
                                  ) : (
                                    <span className="text-[9.5px] text-[#6d7380]">
                                      {isNuclearReactor ? 'No Fuel Cells' : 'Empty'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {hasBuffers && (
                              <div className="p-1.5 rounded-[2px] bg-[#121417] border border-[#282b33] min-w-0">
                                <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono uppercase text-[#8e95a2] mb-1">
                                  <span className="truncate">
                                    {isNuclearReactor
                                      ? 'Spent Fuel'
                                      : inspected.type === 'chest'
                                        ? 'Storage'
                                        : 'Output'}
                                  </span>
                                  <span className="tabular-nums text-[#7ce680] shrink-0">
                                    {outputCapLabel}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 min-h-[42px]">
                                  {Object.entries(inspected.outputBuffer).filter(
                                    ([, v]) => (v ?? 0) > 0
                                  ).length > 0 ? (
                                    Object.entries(inspected.outputBuffer)
                                      .filter(([, v]) => (v ?? 0) > 0)
                                      .map(([id, qty]) => {
                                        const meta = getCapytorioItemMeta(id);
                                        const shape =
                                          meta.shape ??
                                          resolveCapytorioItemShape(id, meta.category);
                                        return (
                                          <CapytorioSlotTile
                                            key={id}
                                            compact
                                            label={meta.shortName}
                                            title={`${meta.name}: ${qty}`}
                                            count={qty}
                                            variantItemId={meta.id}
                                            itemShape={shape}
                                            color={meta.cssColor}
                                          />
                                        );
                                      })
                                  ) : (
                                    <span className="text-[9.5px] text-[#6d7380]">
                                      {isNuclearReactor ? 'No Spent Cells' : 'Empty'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {hasModuleSockets && (
                              <button
                                type="button"
                                data-testid="capytorio-inspect-modules-toggle"
                                aria-expanded={showModuleDetails}
                                onClick={() => setModulesExpanded((prev) => !prev)}
                                className="p-1.5 rounded-[2px] bg-[#121417] border border-[#282b33] hover:border-[#4b505c] min-w-0 text-left flex flex-col cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono uppercase text-[#8e95a2] mb-1 w-full">
                                  <span className="inline-flex items-center gap-0.5 truncate">
                                    {showModuleDetails ? (
                                      <ChevronDown className="w-2.5 h-2.5 text-[#8e95a2] shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-2.5 h-2.5 text-[#8e95a2] shrink-0" />
                                    )}
                                    <Cpu className="w-2.5 h-2.5 text-[#38bdf8] shrink-0" />
                                    <span className="truncate">Mods</span>
                                  </span>
                                  <span className="tabular-nums text-[#f4b054] font-bold shrink-0">
                                    {installedModules.length}/{totalSlots}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 min-h-[42px] w-full">
                                  {installedModules.length > 0 ? (
                                    installedModules.map((modId, idx) => {
                                      const meta = getCapytorioItemMeta(modId);
                                      return (
                                        <span
                                          key={`${modId}-${idx}`}
                                          className="px-1 py-0.5 rounded-[2px] bg-[#1f2937] border border-[#38bdf8]/65 font-mono text-[8.5px] text-[#e6e8ec] truncate max-w-full"
                                        >
                                          {meta.shortName}
                                        </span>
                                      );
                                    })
                                  ) : (
                                    <span className="text-[9.5px] text-[#6d7380]">None</span>
                                  )}
                                </div>
                              </button>
                            )}
                          </div>

                          {hasModuleSockets && showModuleDetails && (
                            <div
                              data-testid="capytorio-inspect-modules"
                              className="p-2 rounded-[2px] bg-[#121417] border border-[#282b33] space-y-1.5 text-[10px]"
                            >
                              <div className="flex flex-wrap items-center gap-1">
                                {Array.from({ length: totalSlots }, (_, idx) => {
                                  const modId = installedModules[idx];
                                  if (modId) {
                                    const meta = getCapytorioItemMeta(modId);
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        data-testid={`capytorio-module-slot-remove-${idx}`}
                                        onClick={() =>
                                          onRemoveModule!(inspected.gx, inspected.gz, idx)
                                        }
                                        title={`Remove ${meta.name} to pocket`}
                                        className="h-6 px-2 rounded-[2px] bg-[#1f2937] hover:bg-[#3a1a1a] border border-[#38bdf8]/65 font-mono text-[10px] text-[#e6e8ec] flex items-center gap-1 cursor-pointer"
                                      >
                                        <span>{meta.shortName}</span>
                                        <X className="w-2.5 h-2.5 text-[#f2857c]" />
                                      </button>
                                    );
                                  }
                                  return (
                                    <span
                                      key={idx}
                                      className="h-6 px-2 rounded-[2px] bg-[#0e1013] border border-dashed border-[#3b404c] font-mono text-[9px] text-[#6d7380] flex items-center"
                                    >
                                      Empty
                                    </span>
                                  );
                                })}
                              </div>
                              {installedModules.length < totalSlots && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {CAPYTORIO_MODULE_IDS.map((modId) => {
                                    const stock = snap.pocketItems[modId] ?? 0;
                                    const activeRec = inspected.recipeId
                                      ? CAPYTORIO_RECIPES.find((r) => r.id === inspected.recipeId)
                                      : undefined;
                                    const isProd = modId.startsWith('productivity_');
                                    const isQual = modId.startsWith('quality_');
                                    const variant = inspected.variantItemId;
                                    let blockReason: string | null = null;
                                    if (variant === 'beacon' && (isProd || isQual)) {
                                      blockReason = 'Beacons only accept Speed and Efficiency modules';
                                    } else if (variant === 'recycler' && isProd) {
                                      blockReason = 'Recyclers do not accept Productivity modules';
                                    } else if (inspected.type === 'assembler' && activeRec) {
                                      if (isQual && activeRec.allowQuality === false) {
                                        blockReason = 'Quality modules are banned on Asteroid reprocessing';
                                      } else if (isProd && activeRec.allowProductivity !== true) {
                                        blockReason = `${activeRec.name} does not accept Productivity modules`;
                                      }
                                    }
                                    const canInstallMod = !blockReason && (stock > 0 || snap.freeBuildMode);
                                    const meta = getCapytorioItemMeta(modId);
                                    return (
                                      <button
                                        key={modId}
                                        type="button"
                                        data-testid={`capytorio-module-install-${modId}`}
                                        disabled={!canInstallMod}
                                        onClick={() =>
                                          onInstallModule!(inspected.gx, inspected.gz, modId)
                                        }
                                        title={
                                          blockReason
                                            ? blockReason
                                            : stock > 0
                                              ? `Install ${meta.name} (${stock} in pocket)`
                                              : snap.freeBuildMode
                                                ? `Install ${meta.name} (Free Build)`
                                                : `Craft ${meta.name} first`
                                        }
                                        className={`px-2 py-0.5 rounded-[2px] font-mono text-[9.5px] ${
                                          canInstallMod
                                            ? `cursor-pointer ${CAPYTORIO_BTN_IDLE}`
                                            : 'opacity-40 cursor-not-allowed bg-[#16181d] border border-[#2b2e35] text-[#6d7380]'
                                        }`}
                                      >
                                        + {meta.shortName} ({stock > 0 ? stock : snap.freeBuildMode ? 'Free' : 0})
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Logistics & Storage Configuration Controls (Splitter / Inserter / Chest) */}
                    {inspectedTile?.machine?.type === 'splitter' && (
                      <div className="p-2 rounded-[2px] bg-[#121417] border border-[#282b33] space-y-2 text-[10px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[#9aa0ac]">Input Priority</span>
                          <div className="flex items-center gap-1">
                            {(['left', 'none', 'right'] as const).map((prio) => (
                              <button
                                key={prio}
                                type="button"
                                onClick={() =>
                                  onSetSplitterConfig(inspected.gx, inspected.gz, {
                                    inputPriority: prio,
                                  })
                                }
                                className={`px-2 py-0.5 rounded-[2px] font-mono cursor-pointer ${
                                  (inspectedTile.machine?.splitterInputPriority ?? 'none') === prio
                                    ? CAPYTORIO_BTN_ACTIVE
                                    : CAPYTORIO_BTN_IDLE
                                }`}
                              >
                                {prio === 'left' ? 'Left' : prio === 'right' ? 'Right' : 'Balanced'}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[#9aa0ac]">Output Priority</span>
                          <div className="flex items-center gap-1">
                            {(['left', 'none', 'right'] as const).map((prio) => (
                              <button
                                key={prio}
                                type="button"
                                onClick={() =>
                                  onSetSplitterConfig(inspected.gx, inspected.gz, {
                                    outputPriority: prio,
                                  })
                                }
                                className={`px-2 py-0.5 rounded-[2px] font-mono cursor-pointer ${
                                  (inspectedTile.machine?.splitterOutputPriority ?? 'none') === prio
                                    ? CAPYTORIO_BTN_ACTIVE
                                    : CAPYTORIO_BTN_IDLE
                                }`}
                              >
                                {prio === 'left' ? 'Left' : prio === 'right' ? 'Right' : 'Balanced'}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[#9aa0ac] shrink-0">Output Filter</span>
                          <select
                            value={inspectedTile.machine.splitterFilterItem ?? ''}
                            onChange={(e) =>
                              onSetSplitterConfig(inspected.gx, inspected.gz, {
                                filterItem: e.target.value ? e.target.value : null,
                              })
                            }
                            className="flex-1 min-w-0 h-6 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec]"
                          >
                            <option value="">None (Balanced Output)</option>
                            {filterableItems.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {inspectedTile?.machine?.type === 'inserter' &&
                      inspectedTile.machine.isFunctionalInserter !== false && (
                      <div className="p-2 rounded-[2px] bg-[#121417] border border-[#282b33] space-y-2 text-[10px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[#9aa0ac]">
                            Filter Mode ·{' '}
                            {inspectedTile.machine.inserterReach === 2 ? '2-Tile Reach' : '1-Tile Reach'}
                          </span>
                          <div className="flex items-center gap-1">
                            {(['whitelist', 'blacklist'] as const).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() =>
                                  onSetInserterConfig(inspected.gx, inspected.gz, { filterMode: mode })
                                }
                                className={`px-2 py-0.5 rounded-[2px] font-mono cursor-pointer ${
                                  (inspectedTile.machine?.inserterFilterMode ?? 'whitelist') === mode
                                    ? CAPYTORIO_BTN_ACTIVE
                                    : CAPYTORIO_BTN_IDLE
                                }`}
                              >
                                {mode === 'whitelist' ? 'Whitelist' : 'Blacklist'}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {(inspectedTile.machine.inserterFilters ?? []).map((fid) => (
                            <button
                              key={fid}
                              type="button"
                              onClick={() =>
                                onSetInserterConfig(inspected.gx, inspected.gz, {
                                  filters: (inspectedTile.machine?.inserterFilters ?? []).filter(
                                    (x) => x !== fid
                                  ),
                                })
                              }
                              className="px-1.5 py-0.5 rounded-[2px] bg-[#242832] hover:bg-[#3a1a1a] border border-[#4a4f5b] font-mono text-[10px] text-[#e6e8ec] flex items-center gap-1 cursor-pointer"
                            >
                              <span>{getCapytorioItemMeta(fid).shortName}</span>
                              <X className="w-2.5 h-2.5 text-[#f2857c]" />
                            </button>
                          ))}
                          {(inspectedTile.machine.inserterFilters ?? []).length < 5 && (
                            <select
                              value=""
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val) return;
                                const cur = inspectedTile.machine?.inserterFilters ?? [];
                                if (!cur.includes(val)) {
                                  onSetInserterConfig(inspected.gx, inspected.gz, {
                                    filters: [...cur, val].slice(0, 5),
                                  });
                                }
                              }}
                              className="h-6 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec]"
                            >
                              <option value="">+ Add Filter...</option>
                              {filterableItems.map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                          <span className="text-[#9aa0ac]">Stack Size Override</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const maxS = inspectedTile.machine?.inserterMaxStack ?? 4;
                                const cur = inspectedTile.machine?.inserterStackLimit ?? maxS;
                                onSetInserterConfig(inspected.gx, inspected.gz, {
                                  stackLimit: Math.max(1, cur - 1),
                                });
                              }}
                              className={`w-6 h-6 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                            >
                              -
                            </button>
                            <span className="px-2 text-[#f4b054] font-bold">
                              {inspectedTile.machine.inserterStackLimit === null ||
                              inspectedTile.machine.inserterStackLimit === undefined
                                ? `Auto (${inspectedTile.machine.inserterMaxStack ?? 1})`
                                : `${inspectedTile.machine.inserterStackLimit} / ${inspectedTile.machine.inserterMaxStack ?? 1}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const maxS = inspectedTile.machine?.inserterMaxStack ?? 4;
                                const cur = inspectedTile.machine?.inserterStackLimit ?? maxS;
                                const next = cur + 1;
                                onSetInserterConfig(inspected.gx, inspected.gz, {
                                  stackLimit: next >= maxS ? null : next,
                                });
                              }}
                              className={`w-6 h-6 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 font-mono">
                          <span className="text-[#9aa0ac]">Spoilage Priority</span>
                          <div className="flex items-center gap-1">
                            {(
                              [
                                ['none', 'None'],
                                ['spoiled_first', 'Spoiled First'],
                                ['freshest_first', 'Freshest First'],
                              ] as const
                            ).map(([mode, label]) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() =>
                                  onSetInserterConfig(inspected.gx, inspected.gz, {
                                    spoilPriority: mode,
                                  })
                                }
                                className={`px-2 py-0.5 rounded-[2px] font-mono cursor-pointer ${
                                  (inspectedTile.machine?.inserterSpoilPriority ?? 'none') === mode
                                    ? CAPYTORIO_BTN_ACTIVE
                                    : CAPYTORIO_BTN_IDLE
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {inspectedTile?.machine?.type === 'chest' &&
                      inspectedTile.machine.isStorageChest !== false && (
                      (() => {
                        const isBeeport = inspected.variantItemId === 'beeport';
                        const effectiveLimitMode = !isBeeport && chestLimitMode;
                        const totalChestSlots = getCapytorioChestSlotCount(inspected.variantItemId);
                        const activeLimit = isBeeport
                          ? totalChestSlots
                          : inspectedTile.machine?.chestSlotLimit ?? totalChestSlots;
                        const chestMax =
                          inspectedTile.machine?.chestCapacityItems ??
                          activeLimit * CAPYTORIO_CHEST_ITEMS_PER_SLOT;
                        const displayBuffer: Partial<Record<CapytorioItemId, number>> = isBeeport
                          ? (() => {
                              const merged: Partial<Record<CapytorioItemId, number>> = {};
                              for (const [k, q] of Object.entries(inspected.outputBuffer)) {
                                const n = Math.floor(q ?? 0);
                                if (n > 0) merged[k as CapytorioItemId] = (merged[k as CapytorioItemId] ?? 0) + n;
                              }
                              for (const [k, q] of Object.entries(inspected.inputBuffer)) {
                                const n = Math.floor(q ?? 0);
                                if (n > 0) merged[k as CapytorioItemId] = (merged[k as CapytorioItemId] ?? 0) + n;
                              }
                              return merged;
                            })()
                          : inspected.outputBuffer;
                        const slotCells = buildChestStorageSlots(
                          displayBuffer,
                          isBeeport ? null : inspectedTile.machine?.chestSlotLimit,
                          totalChestSlots
                        );
                        const storedEntries = Object.entries(displayBuffer).filter(
                          ([, q]) => (q ?? 0) > 0
                        ) as Array<[CapytorioItemId, number]>;
                        const activeSelectedChestId: CapytorioItemId | null =
                          selectedChestItemId && (displayBuffer[selectedChestItemId] ?? 0) > 0
                            ? selectedChestItemId
                            : storedEntries.length > 0
                              ? storedEntries[0][0]
                              : null;
                        const activeSelectedChestQty = activeSelectedChestId
                          ? displayBuffer[activeSelectedChestId] ?? 0
                          : 0;
                        const activeSelectedChestMeta = activeSelectedChestId
                          ? getCapytorioItemMeta(activeSelectedChestId)
                          : null;
                        const activeSelectedPlaceable = activeSelectedChestId
                          ? CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[activeSelectedChestId]
                          : undefined;
                        const activeSelectedShape = activeSelectedChestMeta
                          ? activeSelectedChestMeta.shape ??
                            resolveCapytorioItemShape(
                              activeSelectedChestMeta.id,
                              activeSelectedChestMeta.category
                            )
                          : 'plate';

                        return (
                          <div
                            data-testid="capytorio-chest-storage-grid"
                            className={`p-2 rounded-[2px] bg-[#121417] border space-y-2 text-[10px] ${
                              effectiveLimitMode ? 'border-[#dc2626]' : 'border-[#282b33]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono tabular-nums">
                              <span className="text-[#9aa0ac] uppercase text-[9px] tracking-wide">
                                {isBeeport
                                  ? `Beeport Slots (${getCapytorioBeeportRobotSlots()} Bee · ${getCapytorioBeeportMaterialSlots()} Repair)`
                                  : 'Storage Slots'}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {!isBeeport && (
                                  <button
                                    type="button"
                                    data-testid="capytorio-chest-limit-toggle"
                                    aria-pressed={effectiveLimitMode}
                                    onClick={() => setChestLimitMode((v) => !v)}
                                    title={
                                      effectiveLimitMode
                                        ? 'Exit red-bar slot limit mode'
                                        : 'Mark slots red (do not fill) like Factorio red X'
                                    }
                                    className={`px-2 py-0.5 rounded-[2px] text-[9px] font-semibold border cursor-pointer transition-colors ${
                                      effectiveLimitMode
                                        ? 'bg-[#7f1d1d] border-[#f87171] text-[#fee2e2]'
                                        : 'bg-[#2a1517] hover:bg-[#3f1a1d] border-[#991b1b] text-[#fca5a5]'
                                    }`}
                                  >
                                    {effectiveLimitMode ? '× Done Limiting' : '× Limit Slots'}
                                  </button>
                                )}
                                {!isBeeport && activeLimit < totalChestSlots && (
                                  <button
                                    type="button"
                                    data-testid="capytorio-chest-unlock-all"
                                    onClick={() => {
                                      onSetChestSlotLimit(inspected.gx, inspected.gz, null);
                                      setChestLimitMode(false);
                                    }}
                                    className={`px-1.5 py-0.5 rounded-[2px] text-[9px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                                  >
                                    Unlock All
                                  </button>
                                )}
                                <span className="text-[#f4b054] font-bold">
                                  {isBeeport
                                    ? `${totalChestSlots} slots`
                                    : `${activeLimit}/${totalChestSlots} slots · ${chestMax} max`}
                                </span>
                              </div>
                            </div>
                            <div className="grid grid-cols-8 gap-1">
                              {slotCells.map((cell) => {
                                const meta = cell.itemId ? getCapytorioItemMeta(cell.itemId) : null;
                                const placeable = cell.itemId
                                  ? CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[cell.itemId]
                                  : undefined;
                                const shape = meta
                                  ? meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category)
                                  : 'plate';
                                const isSelectedSlot = Boolean(
                                  !effectiveLimitMode &&
                                    cell.itemId &&
                                    activeSelectedChestId === cell.itemId
                                );
                                const slotTitle = effectiveLimitMode
                                  ? cell.slotNum === 1
                                    ? `Limit chest to 1 active slot (block slots 2–${totalChestSlots})`
                                    : `Block slots ${cell.slotNum}–${totalChestSlots} with red X (allow ${cell.slotNum - 1} slots)`
                                  : meta
                                    ? `${meta.name} (×${cell.count}) — Tap to select`
                                    : cell.locked
                                      ? `Slot ${cell.slotNum}/${totalChestSlots} (Red-bar locked — tap Limit Slots to adjust)`
                                      : `Slot ${cell.slotNum}/${totalChestSlots} (Empty)`;
                                return (
                                  <button
                                    key={cell.slotNum}
                                    type="button"
                                    data-testid={`capytorio-chest-modal-slot-${cell.slotNum}`}
                                    onClick={() => {
                                      hideSlotTooltip();
                                      if (effectiveLimitMode) {
                                        const nextLimit =
                                          cell.slotNum === 1
                                            ? 1
                                            : Math.max(1, cell.slotNum - 1);
                                        onSetChestSlotLimit(inspected.gx, inspected.gz, nextLimit);
                                        setChestLimitMode(false);
                                        return;
                                      }
                                      if (cell.itemId) {
                                        setSelectedChestItemId(cell.itemId);
                                      }
                                    }}
                                    title={slotTitle}
                                    className={`relative h-10 rounded-[2px] font-mono tabular-nums border flex items-center justify-center transition-colors ${
                                      effectiveLimitMode
                                        ? cell.locked
                                          ? 'cursor-pointer bg-[#451414]/85 border-[#dc2626] text-[#fca5a5] hover:border-[#fca5a5]'
                                          : 'cursor-pointer bg-[#23191b] border-[#7f1d1d]/75 text-[#e2e8f0] hover:bg-[#451414]/70 hover:border-[#f87171]'
                                        : cell.locked
                                          ? 'cursor-default bg-[#451414]/85 border-[#b91c1c] text-[#fca5a5]'
                                          : isSelectedSlot
                                            ? 'cursor-pointer bg-[#332718] border-[#f4b054] ring-1 ring-[#f4b054]/80 text-[#fff3d6]'
                                            : cell.itemId
                                              ? 'cursor-pointer bg-[#252932] border-[#4a4f5b] text-[#e2e8f0] hover:border-[#f4b054]'
                                              : 'cursor-default bg-[#1a1d24] border-[#343946] text-[#6d7380]'
                                    }`}
                                  >
                                    <span className="absolute top-0.5 left-1 text-[8px] leading-none opacity-60">
                                      {cell.slotNum}
                                    </span>
                                    {meta ? (
                                      <>
                                        <span className={cell.locked ? 'opacity-45' : ''}>
                                          {placeable ? (
                                            <CapytorioMachineIcon
                                              machineType={placeable.baseType}
                                              variantItemId={meta.id}
                                              color={hexToCss(placeable.tintHex ?? meta.colorHex)}
                                              size={22}
                                            />
                                          ) : (
                                            <CapytorioItemIcon
                                              itemId={meta.id}
                                              shape={shape}
                                              color={meta.cssColor}
                                              size={22}
                                            />
                                          )}
                                        </span>
                                        <span className="absolute bottom-0.5 right-1 text-[10px] font-bold leading-none text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                          {cell.count}
                                        </span>
                                        {cell.locked && (
                                          <span className="absolute top-0.5 right-1 text-[9px] leading-none text-[#fca5a5] font-bold">
                                            ×
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <span className="text-xs font-bold">
                                        {cell.locked ? '×' : ''}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                            <div
                              className={`text-[9px] font-mono ${
                                effectiveLimitMode ? 'text-[#fca5a5] font-semibold' : 'text-[#7c8392]'
                              }`}
                            >
                              {effectiveLimitMode
                                ? 'Limit Mode active: tap the first slot to block with red × (slots from that point onward will not fill).'
                                : isBeeport
                                  ? 'Tap a bee or repair pack above to select it, then use the Take buttons below.'
                                  : 'Tap an item above to select it, then use the Take buttons below. Use × Limit Slots to block slots.'}
                            </div>

                            {(onDepositChestItem || onWithdrawChestItem) && (() => {
                              const selectedQuickId =
                                snap.selectedTool &&
                                snap.selectedTool !== 'none' &&
                                snap.selectedTool !== 'mine' &&
                                snap.selectedTool !== 'demolish' &&
                                !isCapytorioFluidId(snap.selectedTool) &&
                                Boolean(CAPYTORIO_ITEM_CATALOG[snap.selectedTool as CapytorioItemId])
                                  ? (snap.selectedTool as CapytorioItemId)
                                  : null;
                              const selectedQuickMeta = selectedQuickId
                                ? getCapytorioItemMeta(selectedQuickId)
                                : null;
                              const selectedQuickHave = selectedQuickId
                                ? snap.pocketItems[selectedQuickId] ?? 0
                                : 0;
                              const canPutSelectedQuick = Boolean(
                                selectedQuickId &&
                                  (!isBeeport || isCapytorioBeeportAllowedItem(selectedQuickId)) &&
                                  (snap.freeBuildMode || selectedQuickHave > 0)
                              );
                              const needle = chestPocketSearch.trim().toLowerCase();
                              const pocketSource =
                                snap.freeBuildMode && (chestPocketShowAll || Boolean(needle))
                                  ? filterableItems.filter(
                                      (item) =>
                                        !isCapytorioFluidId(item.id) &&
                                        (!isBeeport || isCapytorioBeeportAllowedItem(item.id))
                                    )
                                  : filterableItems.filter(
                                      (item) =>
                                        !isCapytorioFluidId(item.id) &&
                                        (!isBeeport || isCapytorioBeeportAllowedItem(item.id)) &&
                                        (snap.pocketItems[item.id] ?? 0) > 0
                                    );
                              const filteredPocket = needle
                                ? pocketSource
                                    .filter(
                                      (item) =>
                                        item.name.toLowerCase().includes(needle) ||
                                        item.shortName.toLowerCase().includes(needle) ||
                                        item.id.toLowerCase().includes(needle) ||
                                        matchesExternalSearchAlias(item.id, needle)
                                    )
                                    .sort((a, b) => {
                                      const aOwned = (snap.pocketItems[a.id] ?? 0) > 0 ? 1 : 0;
                                      const bOwned = (snap.pocketItems[b.id] ?? 0) > 0 ? 1 : 0;
                                      return bOwned - aOwned;
                                    })
                                : pocketSource;
                              const ownedCount = filterableItems.filter(
                                (item) =>
                                  !isCapytorioFluidId(item.id) &&
                                  (!isBeeport || isCapytorioBeeportAllowedItem(item.id)) &&
                                  (snap.pocketItems[item.id] ?? 0) > 0
                              ).length;

                              const activeSelectedPocketId: CapytorioItemId | null =
                                selectedPocketChestItemId &&
                                (!isBeeport || isCapytorioBeeportAllowedItem(selectedPocketChestItemId)) &&
                                (snap.freeBuildMode ||
                                  (snap.pocketItems[selectedPocketChestItemId] ?? 0) > 0)
                                  ? selectedPocketChestItemId
                                  : null;
                              const activeSelectedPocketMeta = activeSelectedPocketId
                                ? getCapytorioItemMeta(activeSelectedPocketId)
                                : null;
                              const activeSelectedPocketQty = activeSelectedPocketId
                                ? snap.pocketItems[activeSelectedPocketId] ?? 0
                                : 0;
                              const activeSelectedPocketPlaceable = activeSelectedPocketId
                                ? CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[activeSelectedPocketId]
                                : undefined;
                              const activeSelectedPocketShape = activeSelectedPocketMeta
                                ? activeSelectedPocketMeta.shape ??
                                  resolveCapytorioItemShape(
                                    activeSelectedPocketMeta.id,
                                    activeSelectedPocketMeta.category
                                  )
                                : 'plate';
                              const activeSelectedPocketStack = activeSelectedPocketId
                                ? getCapytorioItemStackSize(activeSelectedPocketId)
                                : CAPYTORIO_CHEST_ITEMS_PER_SLOT;
                              const activeSelectedChestStack = activeSelectedChestId
                                ? getCapytorioItemStackSize(activeSelectedChestId)
                                : CAPYTORIO_CHEST_ITEMS_PER_SLOT;

                              return (
                                <div className="pt-2 border-t border-[#282b33] space-y-2">
                                  {/* Selected Chest Item Action Bar (Explicit Take ×1 / ×10 / Stack / All) */}
                                  {activeSelectedChestId && activeSelectedChestMeta && (
                                    <div
                                      data-testid="capytorio-chest-take-items-bar"
                                      className="p-1.5 rounded-[2px] bg-[#181b22] border border-[#f4b054]/45 space-y-1.5 font-mono"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          {activeSelectedPlaceable ? (
                                            <CapytorioMachineIcon
                                              machineType={activeSelectedPlaceable.baseType}
                                              variantItemId={activeSelectedChestMeta.id}
                                              color={hexToCss(
                                                activeSelectedPlaceable.tintHex ??
                                                  activeSelectedChestMeta.colorHex
                                              )}
                                              size={20}
                                            />
                                          ) : (
                                            <CapytorioItemIcon
                                              itemId={activeSelectedChestMeta.id}
                                              shape={activeSelectedShape}
                                              color={activeSelectedChestMeta.cssColor}
                                              size={20}
                                            />
                                          )}
                                          <span className="text-[10px] font-semibold text-[#eef1f5] truncate">
                                            {activeSelectedChestMeta.name}
                                          </span>
                                          <span className="text-[9.5px] text-[#f4b054] font-bold shrink-0">
                                            ×{activeSelectedChestQty}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            data-testid="capytorio-chest-pin-selected"
                                            onClick={() => onSelectTool(activeSelectedChestId, true)}
                                            className={`px-2 py-0.5 rounded-[2px] text-[9px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                                          >
                                            Pin Quick Slot
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => onOpenPedia(activeSelectedChestId)}
                                            className={`px-1.5 py-0.5 rounded-[2px] text-[9px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                                            title={`Open ${activeSelectedChestMeta.name} in Capypedia`}
                                          >
                                            ?
                                          </button>
                                        </div>
                                      </div>
                                      {onWithdrawChestItem && (
                                        <div className="flex flex-wrap items-center gap-1">
                                          <span className="text-[9px] text-[#9aa0ac] mr-0.5">
                                            ← Take:
                                          </span>
                                          {(
                                            [
                                              { key: '1', label: '×1', qty: 1 },
                                              { key: '10', label: '×10', qty: 10 },
                                              {
                                                key: 'stack',
                                                label: `1 Stack (${activeSelectedChestStack})`,
                                                qty: activeSelectedChestStack,
                                              },
                                              { key: 'all', label: 'All', qty: 99999 },
                                            ] as const
                                          ).map((opt) => (
                                            <button
                                              key={opt.key}
                                              type="button"
                                              data-testid={
                                                opt.key === 'stack'
                                                  ? `capytorio-chest-take-item-${activeSelectedChestId}`
                                                  : `capytorio-chest-take-${opt.key}-${activeSelectedChestId}`
                                              }
                                              onClick={() =>
                                                onWithdrawChestItem(
                                                  inspected.gx,
                                                  inspected.gz,
                                                  activeSelectedChestId,
                                                  opt.qty
                                                )
                                              }
                                              className="px-2 py-0.5 rounded-[2px] text-[9px] font-semibold bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/75 text-[#86ef92] cursor-pointer"
                                            >
                                              {opt.label}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* Put Selected Quick Slot Item -> Chest (Explicit ×1 / ×10 / Stack / All) */}
                                  {onDepositChestItem && selectedQuickId && selectedQuickMeta && (
                                    <div
                                      data-testid="capytorio-chest-put-selected-bar"
                                      className="p-1.5 rounded-[2px] bg-[#16181f] border border-[#2f333d] flex flex-wrap items-center justify-between gap-1.5 font-mono"
                                    >
                                      <span className="text-[9.5px] text-[#d5dae3] truncate">
                                        Quick Slot:{' '}
                                        <strong className="text-[#ffd58a]">
                                          {selectedQuickMeta.shortName}
                                        </strong>{' '}
                                        (
                                        {selectedQuickHave > 0
                                          ? selectedQuickHave
                                          : snap.freeBuildMode
                                            ? '∞'
                                            : 0}
                                        )
                                      </span>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {(
                                          [
                                            { key: '1', label: '→ ×1', qty: 1 },
                                            { key: '10', label: '×10', qty: 10 },
                                            {
                                              key: 'stack',
                                              label: '1 Stack',
                                              qty: getCapytorioItemStackSize(selectedQuickId),
                                            },
                                            { key: 'all', label: 'All', qty: selectedQuickHave },
                                          ] as const
                                        ).map((opt) => {
                                          const optDisabled =
                                            !canPutSelectedQuick ||
                                            (opt.key === 'all' && selectedQuickHave <= 0);
                                          return (
                                            <button
                                              key={opt.key}
                                              type="button"
                                              data-testid={
                                                opt.key === 'stack'
                                                  ? 'capytorio-chest-put-selected'
                                                  : `capytorio-chest-put-selected-${opt.key}`
                                              }
                                              disabled={optDisabled}
                                              onClick={() => {
                                                if (optDisabled) return;
                                                onDepositChestItem(
                                                  inspected.gx,
                                                  inspected.gz,
                                                  selectedQuickId,
                                                  opt.qty
                                                );
                                              }}
                                              className={`px-2 py-0.5 rounded-[2px] text-[9px] font-semibold border ${
                                                !optDisabled
                                                  ? 'cursor-pointer bg-[#2a2318] hover:bg-[#3a2f1d] border-[#e58926]/75 text-[#ffd58a]'
                                                  : 'opacity-45 cursor-not-allowed bg-[#16181d] border-[#2b2e35] text-[#6d7380]'
                                              }`}
                                            >
                                              {opt.label}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}

                                  {/* Expandable Current Pocket Inventory -> Chest (Tap to Select, Press Button to Transfer) */}
                                  {onDepositChestItem && (
                                    <div className="space-y-1.5">
                                      <button
                                        type="button"
                                        data-testid="capytorio-chest-pocket-toggle"
                                        onClick={() => setChestPocketOpen((v) => !v)}
                                        className="w-full px-2 py-1.5 rounded-[2px] bg-[#1a1d24] hover:bg-[#232833] border border-[#343946] text-[10px] font-mono text-[#e6e8ec] flex items-center justify-between cursor-pointer"
                                      >
                                        <span className="flex items-center gap-1.5 font-semibold">
                                          {chestPocketOpen ? (
                                            <ChevronDown className="w-3.5 h-3.5 text-[#f4b054]" />
                                          ) : (
                                            <ChevronRight className="w-3.5 h-3.5 text-[#f4b054]" />
                                          )}
                                          <span>Pocket Inventory ({ownedCount} items)</span>
                                        </span>
                                        <span className="text-[9px] text-[#9aa0ac]">
                                          {chestPocketOpen
                                            ? 'Tap tile to select, then transfer'
                                            : 'Expand to move items'}
                                        </span>
                                      </button>

                                      {chestPocketOpen && (
                                        <div
                                          data-testid="capytorio-chest-pocket-panel"
                                          className="p-2 rounded-[2px] bg-[#0e1013] border border-[#2b2e35] space-y-2"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <div className="relative flex-1 min-w-[140px]">
                                              <Search className="w-3 h-3 text-[#8e95a2] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                              <input
                                                type="text"
                                                value={chestPocketSearch}
                                                onChange={(e) =>
                                                  setChestPocketSearch(e.target.value)
                                                }
                                                data-testid="capytorio-chest-pocket-search"
                                                placeholder="Filter inventory..."
                                                className="w-full h-6 pl-5 pr-2 rounded-[2px] bg-[#15181e] border border-[#2f333d] focus:border-[#e58926] outline-none text-[10px] text-[#eef1f5] placeholder-[#6c7382]"
                                              />
                                            </div>
                                            {snap.freeBuildMode && (
                                              <div className="flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  aria-pressed={!needle && !chestPocketShowAll}
                                                  onClick={() => {
                                                    if (needle) setChestPocketSearch('');
                                                    setChestPocketShowAll(false);
                                                  }}
                                                  className={`px-2 py-0.5 rounded-[2px] text-[9px] font-mono cursor-pointer ${
                                                    !needle && !chestPocketShowAll
                                                      ? CAPYTORIO_BTN_ACTIVE
                                                      : CAPYTORIO_BTN_IDLE
                                                  }`}
                                                >
                                                  Owned ({ownedCount})
                                                </button>
                                                <button
                                                  type="button"
                                                  aria-pressed={chestPocketShowAll || Boolean(needle)}
                                                  onClick={() => setChestPocketShowAll(true)}
                                                  className={`px-2 py-0.5 rounded-[2px] text-[9px] font-mono cursor-pointer ${
                                                    chestPocketShowAll || Boolean(needle)
                                                      ? CAPYTORIO_BTN_ACTIVE
                                                      : CAPYTORIO_BTN_IDLE
                                                  }`}
                                                >
                                                  All Free
                                                </button>
                                              </div>
                                            )}
                                          </div>
                                          <div
                                            onWheel={(e) => e.stopPropagation()}
                                            className="grid grid-cols-[repeat(auto-fill,36px)] gap-1 max-h-44 overflow-y-auto overscroll-contain touch-pan-y pr-0.5"
                                          >
                                            {filteredPocket.length > 0 ? (
                                              filteredPocket.map((meta) => {
                                                const qty = snap.pocketItems[meta.id] ?? 0;
                                                const placeable =
                                                  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[meta.id];
                                                const shape =
                                                  meta.shape ??
                                                  resolveCapytorioItemShape(
                                                    meta.id,
                                                    meta.category
                                                  );
                                                const resolvedColor = placeable?.tintHex
                                                  ? hexToCss(placeable.tintHex)
                                                  : meta.cssColor;
                                                const isPocketSelected =
                                                  activeSelectedPocketId === meta.id;
                                                const openTip = (el: HTMLElement) =>
                                                  showSlotTooltip(el, {
                                                    title: meta.name,
                                                    subtitle: placeable
                                                      ? 'Placeable Entity'
                                                      : meta.category,
                                                    machineType: placeable?.baseType,
                                                    variantItemId: meta.id,
                                                    itemShape: shape,
                                                    color: resolvedColor,
                                                    stockCount: qty,
                                                    hint: 'Tap to Select · Hold / Alt+Click Capypedia',
                                                  });
                                                return (
                                                  <CapytorioSlotTile
                                                    key={`modal-pput-${meta.id}`}
                                                    mini
                                                    suppressNativeTitle
                                                    selected={isPocketSelected}
                                                    testId={`capytorio-chest-deposit-pocket-${meta.id}`}
                                                    label={meta.shortName}
                                                    title={`Select ${meta.name}`}
                                                    count={
                                                      qty > 0
                                                        ? qty
                                                        : snap.freeBuildMode
                                                          ? '∞'
                                                          : 0
                                                    }
                                                    dimmed={!snap.freeBuildMode && qty === 0}
                                                    machineType={placeable?.baseType}
                                                    variantItemId={meta.id}
                                                    itemShape={shape}
                                                    color={resolvedColor}
                                                    onMouseEnter={(e) => openTip(e.currentTarget)}
                                                    onFocus={(e) => openTip(e.currentTarget)}
                                                    onMouseLeave={hideSlotTooltip}
                                                    onBlur={hideSlotTooltip}
                                                    onLongPress={() => {
                                                      hideSlotTooltip();
                                                      onOpenPedia(meta.id);
                                                    }}
                                                    onClick={(e) => {
                                                      hideSlotTooltip();
                                                      if (e.altKey) {
                                                        e.preventDefault();
                                                        onOpenPedia(meta.id);
                                                        return;
                                                      }
                                                      setSelectedPocketChestItemId(meta.id);
                                                    }}
                                                  />
                                                );
                                              })
                                            ) : (
                                              <div className="col-span-full text-[9.5px] font-mono text-[#7c8392] py-2 px-1">
                                                {needle
                                                  ? `No pocket items match "${chestPocketSearch}"`
                                                  : 'Pocket inventory is empty.'}
                                              </div>
                                            )}
                                          </div>

                                          {/* Selected Pocket Item Transfer Bar (Explicit Put ×1 / ×10 / Stack / All) */}
                                          {activeSelectedPocketId && activeSelectedPocketMeta ? (
                                            <div
                                              data-testid="capytorio-chest-put-items-bar"
                                              className="p-1.5 rounded-[2px] bg-[#181b22] border border-[#e58926]/65 space-y-1.5 font-mono"
                                            >
                                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                  {activeSelectedPocketPlaceable ? (
                                                    <CapytorioMachineIcon
                                                      machineType={
                                                        activeSelectedPocketPlaceable.baseType
                                                      }
                                                      variantItemId={activeSelectedPocketMeta.id}
                                                      color={hexToCss(
                                                        activeSelectedPocketPlaceable.tintHex ??
                                                          activeSelectedPocketMeta.colorHex
                                                      )}
                                                      size={20}
                                                    />
                                                  ) : (
                                                    <CapytorioItemIcon
                                                      itemId={activeSelectedPocketMeta.id}
                                                      shape={activeSelectedPocketShape}
                                                      color={activeSelectedPocketMeta.cssColor}
                                                      size={20}
                                                    />
                                                  )}
                                                  <span className="text-[10px] font-semibold text-[#eef1f5] truncate">
                                                    {activeSelectedPocketMeta.name}
                                                  </span>
                                                  <span className="text-[9.5px] text-[#ffd58a] font-bold shrink-0">
                                                    ×
                                                    {activeSelectedPocketQty > 0
                                                      ? activeSelectedPocketQty
                                                      : snap.freeBuildMode
                                                        ? '∞'
                                                        : 0}
                                                  </span>
                                                </div>
                                                <div className="flex items-center gap-1">
                                                  <button
                                                    type="button"
                                                    data-testid="capytorio-chest-pin-pocket-selected"
                                                    onClick={() =>
                                                      onSelectTool(activeSelectedPocketId, true)
                                                    }
                                                    className={`px-2 py-0.5 rounded-[2px] text-[9px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                                                  >
                                                    Pin Quick Slot
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      onOpenPedia(activeSelectedPocketId)
                                                    }
                                                    className={`px-1.5 py-0.5 rounded-[2px] text-[9px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                                                    title={`Open ${activeSelectedPocketMeta.name} in Capypedia`}
                                                  >
                                                    ?
                                                  </button>
                                                </div>
                                              </div>
                                              <div className="flex flex-wrap items-center gap-1">
                                                <span className="text-[9px] text-[#9aa0ac] mr-0.5">
                                                  → Put in Chest:
                                                </span>
                                                {(
                                                  [
                                                    { key: '1', label: '+1', qty: 1 },
                                                    { key: '10', label: '+10', qty: 10 },
                                                    {
                                                      key: 'stack',
                                                      label: `+1 Stack (${activeSelectedPocketStack})`,
                                                      qty: activeSelectedPocketStack,
                                                    },
                                                    {
                                                      key: 'all',
                                                      label: '+All',
                                                      qty: activeSelectedPocketQty,
                                                    },
                                                  ] as const
                                                ).map((opt) => {
                                                  const optDisabled =
                                                    opt.key === 'all' &&
                                                    activeSelectedPocketQty <= 0;
                                                  return (
                                                    <button
                                                      key={opt.key}
                                                      type="button"
                                                      disabled={optDisabled}
                                                      data-testid={`capytorio-chest-put-${opt.key}-${activeSelectedPocketId}`}
                                                      title={
                                                        opt.key === 'all'
                                                          ? activeSelectedPocketQty > 0
                                                            ? `Deposit all ${activeSelectedPocketQty} currently in pocket storage`
                                                            : 'No items in pocket storage to deposit'
                                                          : undefined
                                                      }
                                                      onClick={() => {
                                                        if (optDisabled) return;
                                                        onDepositChestItem(
                                                          inspected.gx,
                                                          inspected.gz,
                                                          activeSelectedPocketId,
                                                          opt.qty
                                                        );
                                                      }}
                                                      className={`px-2 py-0.5 rounded-[2px] text-[9px] font-semibold border ${
                                                        !optDisabled
                                                          ? 'cursor-pointer bg-[#2a2318] hover:bg-[#3a2f1d] border-[#e58926]/75 text-[#ffd58a]'
                                                          : 'opacity-45 cursor-not-allowed bg-[#16181d] border-[#2b2e35] text-[#6d7380]'
                                                      }`}
                                                    >
                                                      {opt.label}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          ) : (
                                            <div className="text-[9px] font-mono text-[#7c8392]">
                                              Select an item tile above to choose how many to put into this chest.
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })()
                    )}

                    {/* Non-Lethal Turret Status & 1-Slot Ammo Inventory Card */}
                    {inspectedTile?.turret && (() => {
                      const t = inspectedTile.turret;
                      const isAmmoTurret = isCapytorioAmmoTurretVariant(t.kind);
                      const allowedAmmoIds = isAmmoTurret ? getCapytorioTurretAllowedAmmoIds(t.kind) : [];
                      const defaultAmmoId = allowedAmmoIds[allowedAmmoIds.length - 1] ?? 'firearm_magazine';
                      const loadedMeta = t.ammoItem ? getCapytorioItemMeta(t.ammoItem) : null;
                      const slotCap =
                        t.ammoStackSize ||
                        (isAmmoTurret ? getCapytorioTurretAmmoSlotStackLimit(t.kind, t.ammoItem ?? defaultAmmoId) : 0);
                      const slotCount = t.inventorySize || (isAmmoTurret ? 1 : 0);
                      return (
                        <div className="px-2 py-1.5 rounded-[2px] bg-[#121417] border border-[#2f3644] space-y-2 text-[10px] font-mono tabular-nums">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[#f4b054] font-semibold">
                              <span>Non-Lethal Deterrence Turret</span>
                              <span>
                                Range {t.minRangeTiles > 0 ? `${t.minRangeTiles}–${t.rangeTiles}` : t.rangeTiles} tiles
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[#c4c9d4]">
                              <span>
                                {t.kind === 'laser_turret' || t.kind === 'tesla_turret'
                                  ? t.powerOk
                                    ? 'Power: Connected'
                                    : 'Power: Unpowered'
                                  : t.kind === 'flamethrower_turret'
                                    ? `Fuel: ${Math.round(t.fluidAmount)}/${t.fluidBufferCapacity || 100} ${t.fluidId ?? 'oil'}`
                                    : `Ammo: ${t.ammoCount}/${slotCap} ${loadedMeta?.name ?? 'empty'}`}
                              </span>
                              <span className="text-[#86ef92]">
                                Dogs Shooed: {t.shooCount}
                              </span>
                            </div>
                          </div>

                          {isAmmoTurret && (
                            <div
                              data-testid="capytorio-turret-ammo-inventory"
                              className="pt-2 border-t border-[#282b33] space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 text-[9px]">
                                <span className="text-[#9aa0ac] uppercase tracking-wide">
                                  Ammo Slot (inventory_size: {slotCount})
                                </span>
                                <span className="text-[#f4b054] font-bold">
                                  {t.ammoCount > 0 ? 1 : 0}/{slotCount} slot · {slotCap} max
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <div
                                  data-testid="capytorio-turret-ammo-slot-1"
                                  className={`relative w-11 h-11 rounded-[2px] border flex items-center justify-center shrink-0 ${
                                    loadedMeta
                                      ? 'bg-[#332718] border-[#f4b054] text-[#fff3d6]'
                                      : 'bg-[#1a1d24] border-[#343946] text-[#6d7380]'
                                  }`}
                                  title={
                                    loadedMeta
                                      ? `${loadedMeta.name} (${t.ammoCount}/${slotCap})`
                                      : `Empty ammo slot (0/${slotCap})`
                                  }
                                >
                                  <span className="absolute top-0.5 left-1 text-[8px] leading-none opacity-60">
                                    1
                                  </span>
                                  {loadedMeta ? (
                                    <>
                                      <CapytorioItemIcon
                                        itemId={loadedMeta.id}
                                        shape={
                                          loadedMeta.shape ??
                                          resolveCapytorioItemShape(loadedMeta.id, loadedMeta.category)
                                        }
                                        color={loadedMeta.cssColor}
                                        size={22}
                                      />
                                      <span className="absolute bottom-0.5 right-1 text-[10px] font-bold leading-none text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                        {t.ammoCount}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="text-[8px] uppercase text-[#6d7380]">Ammo</span>
                                  )}
                                </div>

                                {loadedMeta && t.ammoItem && t.ammoCount > 0 && onWithdrawChestItem ? (
                                  <div className="flex-1 min-w-[160px] space-y-1">
                                    <div className="text-[10px] text-[#eef1f5] font-semibold">
                                      {loadedMeta.name}{' '}
                                      <span className="text-[#f4b054]">×{t.ammoCount}</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="text-[9px] text-[#9aa0ac]">← Take:</span>
                                      {(
                                        [
                                          { key: '1', label: '×1', qty: 1 },
                                          { key: '10', label: '×10', qty: 10 },
                                          { key: 'all', label: 'All', qty: 99999 },
                                        ] as const
                                      ).map((opt) => (
                                        <button
                                          key={opt.key}
                                          type="button"
                                          data-testid={`capytorio-turret-take-${opt.key}-${t.ammoItem}`}
                                          onClick={() =>
                                            onWithdrawChestItem(
                                              inspected.gx,
                                              inspected.gz,
                                              t.ammoItem!,
                                              opt.qty
                                            )
                                          }
                                          className="px-2 py-0.5 rounded-[2px] text-[9px] font-semibold bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/75 text-[#86ef92] cursor-pointer"
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-[9.5px] text-[#7c8392]">
                                    Empty 1-slot ammo magazine bay. Load compatible ammo below or feed with an inserter.
                                  </div>
                                )}
                              </div>

                              {onDepositChestItem && (
                                <div className="space-y-1.5 pt-1 border-t border-[#242730]">
                                  <div className="text-[9px] text-[#9aa0ac]">
                                    Load Compatible Ammo into Slot 1:
                                  </div>
                                  <div className="space-y-1">
                                    {[...allowedAmmoIds].reverse().map((ammoId) => {
                                      const ammoMeta = getCapytorioItemMeta(ammoId);
                                      const pocketQty = snap.pocketItems[ammoId] ?? 0;
                                      const stackLimit = getCapytorioTurretAmmoSlotStackLimit(
                                        t.kind,
                                        ammoId
                                      );
                                      const occupiedByOther = Boolean(
                                        t.ammoItem && t.ammoCount > 0 && t.ammoItem !== ammoId
                                      );
                                      const isFull =
                                        t.ammoItem === ammoId && t.ammoCount >= stackLimit;
                                      const canAddAny =
                                        !occupiedByOther &&
                                        !isFull &&
                                        (snap.freeBuildMode || pocketQty > 0);
                                      return (
                                        <div
                                          key={ammoId}
                                          data-testid={`capytorio-turret-load-row-${ammoId}`}
                                          className="p-1.5 rounded-[2px] bg-[#181b22] border border-[#2f333d] flex flex-wrap items-center justify-between gap-1.5"
                                        >
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <CapytorioItemIcon
                                              itemId={ammoMeta.id}
                                              shape={
                                                ammoMeta.shape ??
                                                resolveCapytorioItemShape(
                                                  ammoMeta.id,
                                                  ammoMeta.category
                                                )
                                              }
                                              color={ammoMeta.cssColor}
                                              size={18}
                                            />
                                            <span className="text-[9.5px] text-[#eef1f5] font-semibold truncate">
                                              {ammoMeta.name}
                                            </span>
                                            <span className="text-[9px] text-[#ffd58a] font-bold shrink-0">
                                              ×
                                              {pocketQty > 0
                                                ? pocketQty
                                                : snap.freeBuildMode
                                                  ? '∞'
                                                  : 0}
                                            </span>
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1">
                                            {(
                                              [
                                                { key: '1', label: '+1', qty: 1 },
                                                { key: '10', label: '+10', qty: 10 },
                                                {
                                                  key: 'stack',
                                                  label: `+1 Stack (${stackLimit})`,
                                                  qty: stackLimit,
                                                },
                                                { key: 'all', label: '+All', qty: pocketQty },
                                              ] as const
                                            ).map((opt) => {
                                              const optDisabled =
                                                !canAddAny || (opt.key === 'all' && pocketQty <= 0);
                                              return (
                                                <button
                                                  key={opt.key}
                                                  type="button"
                                                  disabled={optDisabled}
                                                  data-testid={`capytorio-turret-put-${opt.key}-${ammoId}`}
                                                  title={
                                                    occupiedByOther
                                                      ? 'Unload current ammo from Slot 1 before switching ammo type'
                                                      : opt.key === 'all' && pocketQty <= 0
                                                        ? 'No ammo in pocket storage to deposit'
                                                        : undefined
                                                  }
                                                  onClick={() => {
                                                    if (optDisabled) return;
                                                    onDepositChestItem(
                                                      inspected.gx,
                                                      inspected.gz,
                                                      ammoId,
                                                      opt.qty
                                                    );
                                                  }}
                                                  className={`px-2 py-0.5 rounded-[2px] text-[9px] font-semibold border ${
                                                    !optDisabled
                                                      ? 'cursor-pointer bg-[#2a2318] hover:bg-[#3a2f1d] border-[#e58926]/75 text-[#ffd58a]'
                                                      : 'opacity-45 cursor-not-allowed bg-[#16181d] border-[#2b2e35] text-[#6d7380]'
                                                  }`}
                                                >
                                                  {opt.label}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Maintenance / Integrity / Overclock */}
                    {inspectedTile?.machine && (
                      <div className="px-2 py-1.5 rounded-[2px] bg-[#121417] border border-[#282b33] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                        <div className="flex items-center gap-2 text-[#c4c9d4]">
                          <span>
                            Integrity:{' '}
                            <strong className="text-[#86ef92]">
                              {Math.round(inspectedTile.machine.integrity ?? 100)}%
                            </strong>
                          </span>
                          {(inspectedTile.machine.overclockTimer ?? 0) > 0.1 && (
                            <span className="text-[#f4b054]">
                              Overclock +20% ({(inspectedTile.machine.overclockTimer ?? 0).toFixed(0)}s)
                            </span>
                          )}
                        </div>
                        {onRepairMachine && (
                          <button
                            type="button"
                            data-testid="capytorio-inspect-repair-btn"
                            disabled={!snap.freeBuildMode && (snap.pocketItems.repair_pack ?? 0) <= 0}
                            onClick={() => onRepairMachine(inspected.gx, inspected.gz)}
                            title={
                              snap.freeBuildMode && (snap.pocketItems.repair_pack ?? 0) <= 0
                                ? 'Restore integrity and grant 30s +20% speed overclock (Free Build)'
                                : 'Use 1 Repair Pack to restore integrity and grant 30s +20% speed overclock'
                            }
                            className={`px-2 py-0.5 rounded-[2px] flex items-center gap-1 ${
                              (snap.pocketItems.repair_pack ?? 0) > 0 || snap.freeBuildMode
                                ? `cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`
                                : 'opacity-45 cursor-not-allowed bg-[#16181d] border border-[#2b2e35] text-[#6d7380]'
                            }`}
                          >
                            <Wrench className="w-2.5 h-2.5 shrink-0" />
                            <span>
                              Repair / Tune (
                              {(snap.pocketItems.repair_pack ?? 0) > 0
                                ? (snap.pocketItems.repair_pack ?? 0)
                                : snap.freeBuildMode
                                  ? 'Free'
                                  : 0}
                              )
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Thermal Heat Network (Nuclear Reactor / Heat Pipe / Heat Exchanger / Heating Tower) */}
                    {typeof inspectedTile?.machine?.temperatureC === 'number' && (
                      <div
                        data-testid="capytorio-modal-heat"
                        className={`rounded-[2px] p-2 space-y-1 ${CAPYTORIO_WELL}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#fb923c]">
                          <span>
                            Thermal Heat
                            {typeof inspectedTile.machine.heatOutputMw === 'number' &&
                            inspectedTile.machine.heatOutputMw > 0
                              ? ` · ${Math.round(inspectedTile.machine.heatOutputMw)} MW`
                              : ''}
                          </span>
                          <span className="font-mono text-[10px] text-[#fde68a]">
                            {Math.round(inspectedTile.machine.temperatureC)}°C / 1000°C
                            {typeof inspectedTile.machine.heatNeighborBonus === 'number' &&
                            inspectedTile.machine.heatNeighborBonus > 0
                              ? ` · +${Math.round(inspectedTile.machine.heatNeighborBonus * 100)}% neighbor`
                              : typeof inspectedTile.machine.heatLinkedReactors === 'number' &&
                                  inspectedTile.machine.heatLinkedReactors > 0
                                ? ` · ${inspectedTile.machine.heatLinkedReactors} linked (+${inspectedTile.machine.heatLinkedReactors * 100}% when active)`
                                : ''}
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#090b0e] border border-[#2c303a] overflow-hidden">
                          <div
                            className="h-full transition-[width] duration-150"
                            style={{
                              width: `${Math.max(0, Math.min(100, Math.round(((inspectedTile.machine.temperatureC - 15) / 985) * 100)))}%`,
                              backgroundColor:
                                inspectedTile.machine.temperatureC >= 500 ? '#f97316' : '#b45309',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Circuit Network Signals & Combinator Controls */}
                    {inspectedTile?.machine &&
                      (inspectedTile.machine.variantItemId === 'constant_combinator' ||
                        inspectedTile.machine.variantItemId === 'arithmetic_combinator' ||
                        inspectedTile.machine.variantItemId === 'decider_combinator' ||
                        inspectedTile.machine.variantItemId === 'selector_combinator' ||
                        inspectedTile.machine.variantItemId === 'small_lamp' ||
                        inspectedTile.machine.variantItemId === 'power_switch' ||
                        inspectedTile.machine.variantItemId === 'programmable_speaker' ||
                        inspectedTile.machine.variantItemId === 'display_panel' ||
                        (inspectedTile.machine.circuitSignals &&
                          Object.keys(inspectedTile.machine.circuitSignals).length > 0)) && (
                        <div
                          data-testid="capytorio-modal-circuit"
                          className={`rounded-[2px] p-2 space-y-1.5 ${CAPYTORIO_WELL}`}
                        >
                          <div className="flex items-center justify-between gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-[#4ade80]">
                            <span>Circuit Network</span>
                            {inspectedTile.machine.variantItemId === 'constant_combinator' &&
                              onSetMachineCircuitConfig && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cur = inspectedTile.machine?.constantConfig ?? {
                                      enabled: true,
                                      signals: [],
                                    };
                                    onSetMachineCircuitConfig(inspected.gx, inspected.gz, {
                                      constantConfig: { ...cur, enabled: !cur.enabled },
                                    });
                                  }}
                                  className="px-1.5 py-0.5 rounded-[2px] border border-[#3a404d] bg-[#1e232c] text-[9px] text-[#e2e8f0]"
                                >
                                  {inspectedTile.machine.constantConfig?.enabled === false
                                    ? 'Disabled'
                                    : 'Enabled'}
                                </button>
                              )}
                            {inspectedTile.machine.variantItemId === 'power_switch' &&
                              onSetMachineCircuitConfig && (
                                <button
                                  type="button"
                                  data-testid="capytorio-power-switch-toggle"
                                  onClick={() => {
                                    const nextClosed = inspectedTile.machine?.powerSwitchClosed === false;
                                    onSetMachineCircuitConfig(inspected.gx, inspected.gz, {
                                      powerSwitchClosed: nextClosed,
                                    });
                                  }}
                                  className={`px-2 py-0.5 rounded-[2px] border text-[9px] font-bold ${
                                    inspectedTile.machine.powerSwitchClosed !== false
                                      ? 'border-[#22c55e] bg-[#14532d]/60 text-[#86efac]'
                                      : 'border-[#ef4444] bg-[#7f1d1d]/60 text-[#fca5a5]'
                                  }`}
                                >
                                  {inspectedTile.machine.powerSwitchClosed !== false
                                    ? 'Switch: ON (Closed)'
                                    : 'Switch: OFF (Open)'}
                                </button>
                              )}
                            {inspectedTile.machine.variantItemId === 'programmable_speaker' &&
                              onSetMachineCircuitConfig && (
                                <button
                                  type="button"
                                  data-testid="capytorio-speaker-test"
                                  onClick={() => {
                                    onSetMachineCircuitConfig(inspected.gx, inspected.gz, {
                                      triggerSpeakerTest: true,
                                    });
                                  }}
                                  className="px-2 py-0.5 rounded-[2px] border border-[#f59e0b] bg-[#78350f]/50 text-[9px] text-[#fde68a]"
                                >
                                  Test Chime
                                </button>
                              )}
                          </div>
                          {inspectedTile.machine.variantItemId === 'power_switch' && (
                            <div className="text-[9.5px] text-[#cbd5e1]">
                              Bridges adjacent copper power poles within 9m when closed; disconnects grids when open or disabled by circuit condition.
                            </div>
                          )}
                          {inspectedTile.machine.variantItemId === 'programmable_speaker' && (
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] text-[#cbd5e1]">
                              <span>
                                {inspectedTile.machine.speakerConfig?.signalValueIsPitch ? (
                                  <strong className="text-[#38bdf8]">Signal=Pitch</strong>
                                ) : (
                                  <>
                                    Note: <strong className="text-[#fde68a]">MIDI {inspectedTile.machine.speakerConfig?.noteMidi ?? 69}</strong>
                                  </>
                                )}{' '}
                                · <span className="capitalize">{inspectedTile.machine.speakerConfig?.instrumentId ?? 'chime'}</span> ·{' '}
                                {inspectedTile.machine.speakerActive ? 'Active' : 'Standby'}
                              </span>
                              {onSetMachineCircuitConfig && (
                                <div className="flex flex-wrap items-center gap-1">
                                  <button
                                    type="button"
                                    data-testid="capytorio-speaker-signal-pitch"
                                    onClick={() => {
                                      const cur = inspectedTile.machine?.speakerConfig;
                                      onSetMachineCircuitConfig(inspected.gx, inspected.gz, {
                                        speakerConfig: {
                                          enabled: cur?.enabled ?? true,
                                          noteMidi: cur?.noteMidi ?? 69,
                                          signalValueIsPitch: !(cur?.signalValueIsPitch === true),
                                          instrumentId: cur?.instrumentId ?? 'chime',
                                          globalPlayback: cur?.globalPlayback ?? true,
                                          showAlert: cur?.showAlert ?? true,
                                          alertMessage: cur?.alertMessage ?? 'Factory alert',
                                        },
                                      });
                                    }}
                                    className={`px-1.5 py-0.5 rounded-[2px] border text-[9px] ${
                                      inspectedTile.machine.speakerConfig?.signalValueIsPitch
                                        ? 'border-[#38bdf8] bg-[#0c4a6e]/60 text-[#e0f2fe]'
                                        : 'border-[#3a404d] bg-[#1e232c] text-[#e2e8f0]'
                                    }`}
                                  >
                                    Sig=Pitch
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="capytorio-speaker-instrument"
                                    onClick={() => {
                                      const instruments = ['chime', 'piano', 'bass', 'lead', 'alarm', 'drumkit'] as const;
                                      const cur = inspectedTile.machine?.speakerConfig;
                                      const idx = instruments.indexOf((cur?.instrumentId ?? 'chime') as (typeof instruments)[number]);
                                      const nextInst = instruments[(idx + 1) % instruments.length];
                                      onSetMachineCircuitConfig(inspected.gx, inspected.gz, {
                                        speakerConfig: {
                                          enabled: cur?.enabled ?? true,
                                          noteMidi: cur?.noteMidi ?? 69,
                                          signalValueIsPitch: cur?.signalValueIsPitch === true,
                                          instrumentId: nextInst,
                                          globalPlayback: cur?.globalPlayback ?? true,
                                          showAlert: cur?.showAlert ?? true,
                                          alertMessage: cur?.alertMessage ?? 'Factory alert',
                                        },
                                      });
                                    }}
                                    className="px-1.5 py-0.5 rounded-[2px] border border-[#3a404d] bg-[#1e232c] text-[9px] text-[#e2e8f0] capitalize"
                                  >
                                    {inspectedTile.machine.speakerConfig?.instrumentId ?? 'chime'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const notes = [60, 64, 67, 69, 72, 76] as const;
                                      const cur = inspectedTile.machine?.speakerConfig;
                                      const idx = notes.indexOf((cur?.noteMidi ?? 69) as (typeof notes)[number]);
                                      const nextMidi = notes[(idx + 1) % notes.length];
                                      onSetMachineCircuitConfig(inspected.gx, inspected.gz, {
                                        speakerConfig: {
                                          enabled: cur?.enabled ?? true,
                                          noteMidi: nextMidi,
                                          signalValueIsPitch: cur?.signalValueIsPitch === true,
                                          instrumentId: cur?.instrumentId ?? 'chime',
                                          globalPlayback: cur?.globalPlayback ?? true,
                                          showAlert: cur?.showAlert ?? true,
                                          alertMessage: cur?.alertMessage ?? 'Factory alert',
                                        },
                                      });
                                    }}
                                    className="px-1.5 py-0.5 rounded-[2px] border border-[#3a404d] bg-[#1e232c] text-[9px] text-[#e2e8f0]"
                                  >
                                    Cycle Pitch
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                          {inspectedTile.machine.variantItemId === 'display_panel' && (
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] text-[#cbd5e1]">
                              <span>
                                Display:{' '}
                                <strong className="text-[#7dd3fc]">
                                  {inspectedTile.machine.activeDisplayLabel ||
                                    inspectedTile.machine.activeDisplayIcon ||
                                    inspectedTile.machine.displayPanelConfig?.label ||
                                    inspectedTile.machine.displayPanelConfig?.iconItemId ||
                                    'Awaiting signal'}
                                </strong>
                              </span>
                              {onSetMachineCircuitConfig && (
                                <button
                                  type="button"
                                  data-testid="capytorio-display-panel-cycle"
                                  onClick={() => {
                                    const presets = [
                                      { iconItemId: 'iron_plate', label: 'Iron Line' },
                                      { iconItemId: 'copper_plate', label: 'Copper Line' },
                                      { iconItemId: 'electronic_circuit', label: 'Circuits' },
                                      { iconItemId: 'automation_science_pack', label: 'Science' },
                                      { iconItemId: 'uranium_fuel_cell', label: 'Power Grid' },
                                    ];
                                    const curCfg = inspectedTile.machine?.displayPanelConfig;
                                    const curIcon = curCfg?.iconItemId;
                                    const idx = presets.findIndex((p) => p.iconItemId === curIcon);
                                    const next = presets[(idx + 1) % presets.length];
                                    onSetMachineCircuitConfig(inspected.gx, inspected.gz, {
                                      displayPanelConfig: {
                                        ...curCfg,
                                        iconItemId: next.iconItemId,
                                        label: next.label,
                                        showInAltMode: curCfg?.showInAltMode ?? true,
                                      },
                                    });
                                  }}
                                  className="px-1.5 py-0.5 rounded-[2px] border border-[#3a404d] bg-[#1e232c] text-[9px] text-[#e2e8f0]"
                                >
                                  Cycle Icon
                                </button>
                              )}
                            </div>
                          )}
                          {inspectedTile.machine.circuitSignals &&
                          Object.keys(inspectedTile.machine.circuitSignals).length > 0 ? (
                            <div className="flex flex-wrap gap-1 text-[9.5px] font-mono">
                              {Object.entries(inspectedTile.machine.circuitSignals)
                                .slice(0, 12)
                                .map(([sig, val]) => (
                                  <span
                                    key={sig}
                                    className="px-1.5 py-0.5 rounded-[2px] bg-[#111419] border border-[#2c303a] text-[#e2e8f0]"
                                  >
                                    {sig.replace(/^signal_/, '')}: {val}
                                  </span>
                                ))}
                            </div>
                          ) : (
                            <div className="text-[9.5px] text-[#8e95a2]">
                              No active circuit signals on connected red/green wire networks.
                            </div>
                          )}
                        </div>
                      )}

                    {/* Fluid System Gauges & Flush Fluid Controls */}
                    {inspectedTile?.machine?.fluidBoxes &&
                      inspectedTile.machine.fluidBoxes.length > 0 && (
                        <div
                          data-testid="capytorio-modal-fluid-boxes"
                          className={`rounded-[2px] p-2 space-y-1.5 ${CAPYTORIO_WELL}`}
                        >
                          <div className="flex items-center justify-between text-[9.5px] font-bold uppercase tracking-wider text-[#9aa0ac]">
                            <span>Fluid System</span>
                            <span className="font-mono text-[8.5px] text-[#7dd3fc]">
                              {inspectedTile.machine.fluidBoxes.length}{' '}
                              {inspectedTile.machine.fluidBoxes.length === 1 ? 'box' : 'boxes'}
                            </span>
                          </div>
                          {inspectedTile.machine.variantItemId === 'pipe_to_ground' && (
                            <div
                              data-testid="capytorio-modal-ug-pipe-partner"
                              className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums pt-0.5 pb-1 border-b border-[#242730]"
                            >
                              <span className="text-[#9aa0ac]">Linked Pipe</span>
                              {inspectedTile.machine.undergroundPipePartner ? (
                                <span className="text-[#fbbf24] font-semibold">
                                  ({inspectedTile.machine.undergroundPipePartner.gx},{' '}
                                  {inspectedTile.machine.undergroundPipePartner.gz}) ·{' '}
                                  {inspectedTile.machine.undergroundPipePartner.spanTiles}t{' '}
                                  {(['N', 'E', 'S', 'W'] as const)[inspectedTile.machine.undergroundPipePartner.dir]}
                                </span>
                              ) : (
                                <span className="text-[#8e95a2]">Unpaired (max 10t)</span>
                              )}
                            </div>
                          )}
                          <div className="space-y-1.5">
                            {inspectedTile.machine.fluidBoxes.map((fb) => {
                              const pct =
                                fb.capacity > 0
                                  ? Math.max(
                                      0,
                                      Math.min(100, Math.round((fb.amount / fb.capacity) * 100))
                                    )
                                  : 0;
                              const roleLabel =
                                fb.role === 'input'
                                  ? 'Input'
                                  : fb.role === 'output'
                                    ? 'Output'
                                    : fb.role === 'passthrough'
                                      ? 'Passthrough'
                                      : 'Pipe';
                              return (
                                <div key={fb.boxIndex} className="space-y-1">
                                  {fb.hasMixingWarning && (
                                    <div className="px-2 py-1 rounded-[2px] bg-[#3a1a12]/90 border border-[#f97316] text-[9.5px] font-mono text-[#fed7aa] flex items-center justify-between gap-2">
                                      <span className="font-bold text-[#fb923c] animate-pulse">
                                        Fluid Mixing Lock
                                        {fb.mixingConflictFluidName
                                          ? ` (${fb.mixingConflictFluidName})`
                                          : ''}
                                      </span>
                                      {onFlushFluidAt && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onFlushFluidAt(inspected.gx, inspected.gz, fb.boxIndex)
                                          }
                                          className={`px-2 py-0.5 rounded-[2px] text-[9px] font-mono cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                                        >
                                          Flush Conflicting Fluid
                                        </button>
                                      )}
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/60"
                                        style={{ backgroundColor: fb.fluidColor }}
                                      />
                                      <span className="text-[#eef0f4] font-semibold truncate">
                                        {fb.fluidName}
                                      </span>
                                      <span className="text-[8.5px] text-[#8e95a2] shrink-0">
                                        ({roleLabel})
                                      </span>
                                      {fb.filterFluidName && (
                                        <span className="px-1 rounded-[2px] bg-[#1e293b] border border-[#38bdf8]/50 text-[8.5px] text-[#7dd3fc] shrink-0">
                                          {fb.filterFluidName}
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[#c4c9d4] shrink-0">
                                      {Math.round(fb.amount)} / {Math.round(fb.capacity)}
                                      {fb.fluidId ? ` · ${fb.temperature}°C` : ''}
                                    </span>
                                  </div>
                                  <div className="h-2 w-full bg-[#090b0e] border border-[#2c303a] overflow-hidden">
                                    <div
                                      className="h-full transition-[width] duration-150"
                                      style={{
                                        width: `${pct}%`,
                                        backgroundColor: fb.fluidColor,
                                      }}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between gap-2 text-[9px] font-mono tabular-nums text-[#8e95a2]">
                                    <span
                                      className={
                                        fb.overExtent ? 'text-[#f2857c] font-bold' : ''
                                      }
                                    >
                                      {fb.overExtent
                                        ? 'Pipeline exceeds 320×320! Add an inline Pump'
                                        : `Segment total: ${Math.round(fb.segmentAmount)} / ${Math.round(fb.segmentCapacity)}`}
                                    </span>
                                    {onFlushFluidAt && (fb.segmentAmount > 0 || fb.hasMixingWarning) && (
                                      <button
                                        type="button"
                                        data-testid={`capytorio-modal-flush-fluid-btn-${fb.boxIndex}`}
                                        onClick={() =>
                                          onFlushFluidAt(inspected.gx, inspected.gz, fb.boxIndex)
                                        }
                                        className={`px-2 py-0.5 rounded-[2px] text-[9px] font-mono cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                                      >
                                        Flush Pipeline
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                            {inspected.variantItemId === 'pump' && onSetPumpFilterAt && (
                              <div className="pt-1.5 border-t border-[#242730] flex items-center justify-between gap-2 text-[10px] font-mono">
                                <span className="text-[#9aa0ac]">Pump Fluid Filter</span>
                                <select
                                  value={inspectedTile?.machine?.pumpFilterFluidId ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    onSetPumpFilterAt(
                                      inspected.gx,
                                      inspected.gz,
                                      val ? (val as CapytorioFluidId) : null
                                    );
                                  }}
                                  className="h-6 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec]"
                                >
                                  <option value="">Any Fluid (Unfiltered)</option>
                                  {(Object.keys(CAPYTORIO_FLUID_SPECS) as CapytorioFluidId[]).map(
                                    (fid) => (
                                      <option key={fid} value={fid}>
                                        {CAPYTORIO_FLUID_SPECS[fid].name}
                                      </option>
                                    )
                                  )}
                                </select>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {(isCapytorioBurnerMachine(inspected) ||
                        inspected.variantItemId === 'nuclear_reactor' ||
                        (inspected.type === 'generator' &&
                          inspectedTile?.machine?.isFuelGenerator !== false)) && (
                        <button
                          type="button"
                          data-testid="capytorio-inspect-fuel-btn"
                          onClick={() => onFuelGenerator(inspected.gx, inspected.gz)}
                          className={`px-2.5 py-1 rounded-[2px] cursor-pointer flex items-center gap-1 ${CAPYTORIO_BTN_ACTIVE}`}
                        >
                          <Flame className="w-3 h-3 shrink-0" />
                          <span>
                            {inspected.variantItemId === 'nuclear_reactor'
                              ? 'Feed Fuel Cells (+5)'
                              : 'Feed Fuel (+5)'}
                          </span>
                        </button>
                      )}

                      {(inspected.type === 'furnace' ||
                        inspected.type === 'assembler' ||
                        (inspected.type === 'lab' &&
                          inspectedTile?.machine?.isResearchLab !== false)) && (
                        <button
                          type="button"
                          data-testid="capytorio-inspect-load-btn"
                          onClick={() => onInsertInputs(inspected.gx, inspected.gz)}
                          className={`px-2.5 py-1 rounded-[2px] font-semibold cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                        >
                          Load Inputs [F]
                        </button>
                      )}

                      {(inspected.outputTotal > 0 || inspected.beltItemCount > 0) && (
                        <button
                          type="button"
                          data-testid="capytorio-inspect-take-btn"
                          onClick={() => onTakeOutputs(inspected.gx, inspected.gz)}
                          className="px-2.5 py-1 rounded-[2px] bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/75 text-[#86ef92] font-semibold cursor-pointer"
                        >
                          {inspected.type === 'chest' &&
                          inspectedTile?.machine?.isStorageChest !== false
                            ? `Take All (${inspected.outputTotal})`
                            : `Take Outputs (${inspected.outputTotal + inspected.beltItemCount})`}
                        </button>
                      )}

                      {(inspected.type === 'assembler' ||
                        inspected.type === 'splitter' ||
                        (inspected.type === 'inserter' &&
                          inspectedTile?.machine?.isFunctionalInserter !== false) ||
                        (inspected.type === 'chest' &&
                          inspectedTile?.machine?.isStorageChest !== false)) && (
                        <>
                          <button
                            type="button"
                            onClick={() => onCopyEntitySettings(inspected.gx, inspected.gz)}
                            title="Copy entity settings [Shift + Right-Click]"
                            className={`px-2.5 py-1 rounded-[2px] font-mono cursor-pointer flex items-center gap-1 ${CAPYTORIO_BTN_IDLE}`}
                          >
                            <Copy className="w-3 h-3 shrink-0" />
                            <span>Copy Settings</span>
                          </button>
                          {snap.entitySettingsClipboard?.sourceType === inspected.type && (
                            <button
                              type="button"
                              onClick={() => onPasteEntitySettings(inspected.gx, inspected.gz)}
                              title="Paste entity settings [Shift + Left-Click]"
                              className={`px-2.5 py-1 rounded-[2px] font-mono cursor-pointer flex items-center gap-1 ${CAPYTORIO_BTN_ACTIVE}`}
                            >
                              <ClipboardPaste className="w-3 h-3 shrink-0" />
                              <span>Paste Settings</span>
                            </button>
                          )}
                        </>
                      )}

                      <button
                        type="button"
                        data-testid="capytorio-inspect-move-btn"
                        onClick={() => {
                          setDrawerTab('none');
                          onMoveMachineAt(inspected.gx, inspected.gz);
                        }}
                        title="Move building as ghost"
                        className={`px-2.5 py-1 rounded-[2px] font-mono cursor-pointer flex items-center gap-1 ${CAPYTORIO_BTN_IDLE}`}
                      >
                        <Move className="w-3 h-3 shrink-0" />
                        <span>Move</span>
                      </button>

                      <button
                        type="button"
                        data-testid="capytorio-inspect-rotate-btn"
                        onClick={() => onRotateMachineAt(inspected.gx, inspected.gz)}
                        className={`px-2.5 py-1 rounded-[2px] font-mono cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                      >
                        Rotate
                      </button>

                      {inspected.canFlip && onFlipMachineAt && (
                        <button
                          type="button"
                          data-testid="capytorio-inspect-flip-btn"
                          onClick={() => onFlipMachineAt(inspected.gx, inspected.gz)}
                          title="Flip output side [H]"
                          className={`px-2.5 py-1 rounded-[2px] font-mono cursor-pointer flex items-center gap-1 ${
                            inspected.flipped ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                          }`}
                        >
                          <FlipHorizontal2 className="w-3 h-3 shrink-0" />
                          <span>Flip ({inspected.flipped ? 'Right' : 'Left'})</span>
                        </button>
                      )}

                      {inspectedBuildState && inspectedBuildState.stockCount > 0 && (
                        <button
                          type="button"
                          data-testid="capytorio-inspect-place-more-btn"
                          onClick={() => handlePlaceMoreBuilding(inspectedBuildState)}
                          title={`Select ${inspectedBuildState.displayName} from inventory to place more (×${inspectedBuildState.stockCount})`}
                          className="px-2.5 py-1 rounded-[2px] bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/75 text-[#86ef92] font-semibold cursor-pointer flex items-center gap-1"
                        >
                          <Package className="w-3 h-3 shrink-0" />
                          <span>Place More (×{inspectedBuildState.stockCount})</span>
                        </button>
                      )}

                      {inspectedBuildState && inspectedBuildState.stockCount === 0 && (
                        <button
                          type="button"
                          data-testid="capytorio-inspect-craft-more-btn"
                          disabled={!inspectedBuildState.canCraft}
                          onClick={() => handleCraftMoreBuilding(inspectedBuildState)}
                          title={
                            inspectedBuildState.canCraft
                              ? `Craft 1× ${inspectedBuildState.displayName}${inspectedBuildState.costSummary ? ` (${inspectedBuildState.costSummary})` : ''}`
                              : inspectedBuildState.unavailableReason ?? 'Missing ingredients'
                          }
                          className={`px-2.5 py-1 rounded-[2px] font-semibold flex items-center gap-1 border ${
                            inspectedBuildState.canCraft
                              ? 'bg-[#243426] hover:bg-[#2f4532] border-[#45b649]/75 text-[#86ef92] cursor-pointer'
                              : 'bg-[#1a1d22] border-[#2f333d] text-[#7c8391] cursor-not-allowed'
                          }`}
                        >
                          <Hammer className="w-3 h-3 shrink-0" />
                          <span>
                            {inspectedBuildState.canCraft
                              ? inspectedBuildState.queuedCount > 0
                                ? `Craft +1 (${inspectedBuildState.queuedCount} queued)`
                                : 'Craft +1'
                              : inspectedBuildState.queuedCount > 0
                                ? `Crafting (${inspectedBuildState.queuedCount} queued)`
                                : `Craft (${inspectedBuildState.unavailableReason ?? 'No Ingredients'})`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                  )
                ) : inspectedTile ? (
                  <div className={`${CAPYTORIO_WELL} p-2.5 space-y-2 text-[11px]`}>
                    <div className="text-[#c4c9d4]">{inspectedTile.subtitle}</div>

                    {/* Drivable Vehicle Inspector (Car, Tank, Capytron) */}
                    {inspectedTile.vehicle && (
                      <div className="space-y-2 border-t border-[#2b2e35] pt-2 font-mono text-[10px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[#7ce680] font-bold capitalize">
                            {inspectedTile.vehicle.kind} ·{' '}
                            {Math.abs(inspectedTile.vehicle.speedMps).toFixed(1)} m/s
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              data-testid="capytorio-vehicle-drive-btn"
                              onClick={() => {
                                onEmbarkVehicle?.(inspectedTile.vehicle!.id);
                                setDrawerTab('none');
                              }}
                              className={`h-7 px-2.5 rounded-[2px] text-[10px] cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                            >
                              Drive [Enter]
                            </button>
                            <button
                              type="button"
                              aria-pressed={inspectedTile.vehicle.autoFireEnabled}
                              onClick={() =>
                                onSetVehicleAutoFire?.(
                                  inspectedTile.vehicle!.id,
                                  !inspectedTile.vehicle!.autoFireEnabled
                                )
                              }
                              className={`h-7 px-2 rounded-[2px] text-[10px] cursor-pointer ${
                                inspectedTile.vehicle.autoFireEnabled
                                  ? 'bg-[#1e3121] border border-[#45b649] text-[#86ef92] font-semibold'
                                  : CAPYTORIO_BTN_IDLE
                              }`}
                            >
                              Auto-Fire: {inspectedTile.vehicle.autoFireEnabled ? 'ON' : 'OFF'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 text-[9.5px] tabular-nums">
                          <div className="p-1.5 rounded-[2px] bg-[#111318] border border-[#2c303a]">
                            <div className="text-[#8e95a2]">Fuel</div>
                            <div className="text-[#f4b054] font-semibold">
                              {inspectedTile.vehicle.kind === 'capytron'
                                ? 'Fusion'
                                : Object.values(inspectedTile.vehicle.fuelInventory).reduce<number>(
                                    (s, q) => s + (q ?? 0),
                                    0
                                  )}
                            </div>
                          </div>
                          <div className="p-1.5 rounded-[2px] bg-[#111318] border border-[#2c303a]">
                            <div className="text-[#8e95a2]">Ammo</div>
                            <div className="text-[#e6e8ec] font-semibold">
                              {Object.values(inspectedTile.vehicle.ammoInventory).reduce<number>(
                                (s, q) => s + (q ?? 0),
                                0
                              )}
                            </div>
                          </div>
                          <div className="p-1.5 rounded-[2px] bg-[#111318] border border-[#2c303a]">
                            <div className="text-[#8e95a2]">Trunk (80)</div>
                            <div className="text-[#7dd3fc] font-semibold">
                              {Object.values(inspectedTile.vehicle.trunkInventory).reduce<number>(
                                (s, q) => s + (q ?? 0),
                                0
                              )}
                            </div>
                          </div>
                        </div>

                        {inspectedTile.vehicle.equipmentGridWidth > 0 && (() => {
                          const v = inspectedTile.vehicle!;
                          let powerGenKw = 0;
                          let powerDrawKw = 0;
                          let batteryCapacityMj = 0;
                          let maxShieldHp = 0;
                          let walkBonus = 0;
                          let beeportBots = 0;
                          let beeportRadius = 0;
                          let nightVision = false;
                          let toolbeltBonusSlots = 0;
                          let personalLaserCount = 0;
                          let dischargeDefenseCount = 0;
                          let beltImmunity = false;
                          const unifiedMods: UnifiedPlacedGridModule[] = [];
                          for (let i = 0; i < v.equipmentModules.length; i++) {
                            const mod = v.equipmentModules[i];
                            const spec = isEquipmentItemId(mod.moduleId)
                              ? EQUIPMENT_GRID_SPECS[mod.moduleId]
                              : null;
                            if (spec) {
                              powerGenKw += spec.powerGenKw;
                              powerDrawKw += spec.powerDrawKw > 0 ? spec.powerDrawKw : spec.shieldRechargeKw;
                              batteryCapacityMj += spec.batteryCapacityMj;
                              maxShieldHp += spec.shieldHp;
                              walkBonus += spec.walkSpeedBonus;
                              if (spec.beeportBots > 0) {
                                beeportBots += spec.beeportBots;
                                if (spec.beeportRadius > beeportRadius) {
                                  beeportRadius = spec.beeportRadius;
                                }
                              }
                              if (spec.nightVision) nightVision = true;
                              if (spec.beltImmunity) beltImmunity = true;
                              toolbeltBonusSlots += spec.toolbeltBonusSlots;
                              if (spec.laserRangeMeters > 0) personalLaserCount++;
                              if (spec.dischargeRadiusMeters > 0) dischargeDefenseCount++;
                              unifiedMods.push({
                                key: mod.id,
                                index: i,
                                moduleId: spec.id,
                                x: mod.x,
                                y: mod.y,
                                w: mod.w,
                                h: mod.h,
                              });
                            }
                          }
                          const hasPower = powerGenKw > 0 || v.batteryEnergyMj > 0.001;
                          return (
                            <CapytorioEquipmentGridPanel
                              title={`${v.kind === 'capytron' ? 'Capytron' : 'Tank'} Equipment Grid`}
                              mode="vehicle"
                              gridWidth={v.equipmentGridWidth}
                              gridHeight={v.equipmentGridHeight}
                              modules={unifiedMods}
                              stats={{
                                powerGenKw,
                                powerDrawKw,
                                storedEnergyMj: v.batteryEnergyMj,
                                batteryCapacityMj,
                                shieldHp: hasPower ? maxShieldHp : 0,
                                maxShieldHp,
                                walkSpeedMultiplier: hasPower ? 1 + walkBonus : 1,
                                beltImmunityActive: hasPower && beltImmunity,
                                jetpackHoverActive: false,
                                nightVisionActive: hasPower && nightVision,
                                beeportBots: hasPower ? beeportBots : 0,
                                beeportRadius: hasPower ? beeportRadius : 0,
                                toolbeltBonusSlots,
                                personalLaserCount: hasPower ? personalLaserCount : 0,
                                dischargeDefenseCount: hasPower ? dischargeDefenseCount : 0,
                              }}
                              pocketItems={snap.pocketItems}
                              freeBuildMode={snap.freeBuildMode}
                              onInstallModule={(modId: EquipmentItemId, x?: number, y?: number) =>
                                onAddVehicleEquipment?.(v.id, modId as CapytorioItemId, x, y)
                              }
                              onRemoveModule={(mod) => onRemoveVehicleEquipment?.(v.id, mod.index)}
                              onTriggerDischargeDefense={
                                onTriggerDischargeDefense
                                  ? () => onTriggerDischargeDefense(v.id)
                                  : undefined
                              }
                              compact
                            />
                          );
                        })()}

                        {inspectedTile.vehicle.kind === 'capytron' && (
                          <div className="p-2 rounded-[2px] bg-[#111318] border border-[#2c303a] flex items-center justify-between gap-2">
                            <span className="text-[#7dd3fc]">
                              Capytron Remote Waypoints: {inspectedTile.vehicle.waypoints.length}
                            </span>
                            {inspectedTile.vehicle.waypoints.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onClearCapytronWaypoints?.(inspectedTile.vehicle!.id)
                                }
                                className={`h-6 px-2 rounded-[2px] text-[9.5px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                              >
                                Clear Waypoints
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Train Stop 2.0 Configuration (Priority, Limits, Telemetry & Circuit Modes) */}
                    {inspectedTile.trainStop && (() => {
                      const stop = inspectedTile.trainStop;
                      const tel = inspectedTile.trainStopTelemetry;
                      const cb = stop.circuitBehavior ?? {};
                      const priority = stop.priority ?? 50;
                      const patchStop = (
                        patch: Parameters<NonNullable<typeof onUpdateTrainStopConfig>>[1]
                      ) => {
                        onUpdateTrainStopConfig?.(stop.id, patch);
                      };
                      const patchCircuit = (
                        cbPatch: Partial<NonNullable<typeof stop.circuitBehavior>>
                      ) => {
                        patchStop({ circuitBehavior: { ...cb, ...cbPatch } });
                      };
                      return (
                        <div className="space-y-2.5 border-t border-[#2b2e35] pt-2 font-mono text-[10px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              value={trainStopNameDraft}
                              onChange={(e) => setTrainStopNameDraft(e.target.value)}
                              aria-label="Train Stop Station Name"
                              className="flex-1 min-w-[120px] h-7 px-2 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[10.5px] text-[#e6e8ec]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const trimmed = trainStopNameDraft.trim();
                                if (trimmed) {
                                  onRenameTrainStop?.(stop.id, trimmed);
                                }
                              }}
                              className={`h-7 px-2.5 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => patchStop({ enabled: stop.enabled === false })}
                              className={`h-7 px-2 rounded-[2px] cursor-pointer ${
                                stop.enabled === false ? CAPYTORIO_BTN_IDLE : CAPYTORIO_BTN_ACTIVE
                              }`}
                            >
                              {stop.enabled === false ? 'Disabled' : 'Enabled'}
                            </button>
                          </div>

                          {/* Live Telemetry: En-route+Parked Count (C) & Stopped Train ID (T) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded-[2px] bg-[#121418] border border-[#2c303a] tabular-nums">
                            <span className="text-[#9aa0ac]">
                              Trains (C):{' '}
                              <strong className="text-[#f4b054]">
                                {tel?.assignedCount ?? 0} /{' '}
                                {(tel?.effectiveLimit ?? stop.trainLimit) > 0
                                  ? (tel?.effectiveLimit ?? stop.trainLimit)
                                  : '∞'}
                              </strong>
                            </span>
                            <span className="text-[#9aa0ac]">
                              Stopped (T):{' '}
                              <strong className="text-[#7dd3fc]">
                                {tel?.stoppedTrainId != null ? `#${tel.stoppedTrainId}` : 'None'}
                              </strong>
                            </span>
                          </div>

                          {/* Priority (0..255, default 50) */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label
                              htmlFor={`train-stop-priority-${stop.id}`}
                              className="text-[#9aa0ac]"
                            >
                              Priority (0–255):{' '}
                              <strong className="text-[#f4b054]">
                                {tel?.effectivePriority ?? priority}
                              </strong>
                            </label>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => patchStop({ priority: Math.max(0, priority - 10) })}
                                className={`h-6 px-1.5 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                              >
                                -10
                              </button>
                              <input
                                id={`train-stop-priority-${stop.id}`}
                                type="number"
                                inputMode="numeric"
                                min={0}
                                max={255}
                                value={priority}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v)) {
                                    patchStop({ priority: Math.max(0, Math.min(255, Math.floor(v))) });
                                  }
                                }}
                                className="w-14 h-6 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[#e6e8ec] text-center tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => patchStop({ priority: Math.min(255, priority + 10) })}
                                className={`h-6 px-1.5 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                              >
                                +10
                              </button>
                            </div>
                          </div>

                          {/* Train Limit (L) */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[#9aa0ac] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={stop.trainLimit > 0}
                                onChange={(e) =>
                                  onSetTrainStopLimit?.(stop.id, e.target.checked ? 1 : 0)
                                }
                                className="accent-[#e58926]"
                              />
                              <span>
                                Enable Train Limit:{' '}
                                <strong className="text-[#f4b054]">
                                  {stop.trainLimit > 0 ? stop.trainLimit : '∞'}
                                </strong>
                              </span>
                            </label>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onSetTrainStopLimit?.(stop.id, Math.max(0, stop.trainLimit - 1))
                                }
                                className={`h-6 px-2 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                              >
                                -
                              </button>
                              <button
                                type="button"
                                onClick={() => onSetTrainStopLimit?.(stop.id, stop.trainLimit + 1)}
                                className={`h-6 px-2 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() => onSetTrainStopLimit?.(stop.id, 0)}
                                className={`h-6 px-2 rounded-[2px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                              >
                                ∞
                              </button>
                            </div>
                          </div>

                          {/* Circuit Network Modes */}
                          <fieldset className="p-2 rounded-[2px] bg-[#121418] border border-[#2c303a] space-y-1.5">
                            <legend className="px-1 text-[9.5px] font-semibold text-[#9aa0ac] uppercase tracking-wide">
                              Circuit Network Modes
                            </legend>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[9.5px] text-[#cfd3db]">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cb.enableDisable)}
                                  onChange={(e) =>
                                    patchCircuit({
                                      enableDisable: e.target.checked,
                                      condition: cb.condition ?? {
                                        leftSignal: 'signal_check',
                                        comparator: '>',
                                        rightConstant: 0,
                                      },
                                    })
                                  }
                                  className="accent-[#e58926]"
                                />
                                <span>Enable / Disable</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cb.setPriority)}
                                  onChange={(e) =>
                                    patchCircuit({
                                      setPriority: e.target.checked,
                                      prioritySignal: cb.prioritySignal || 'signal_P',
                                    })
                                  }
                                  className="accent-[#e58926]"
                                />
                                <span>Set Priority (P)</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cb.setTrainLimit)}
                                  onChange={(e) =>
                                    patchCircuit({
                                      setTrainLimit: e.target.checked,
                                      trainLimitSignal: cb.trainLimitSignal || 'signal_L',
                                    })
                                  }
                                  className="accent-[#e58926]"
                                />
                                <span>Set Train Limit (L)</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cb.readTrainContents)}
                                  onChange={(e) =>
                                    patchCircuit({ readTrainContents: e.target.checked })
                                  }
                                  className="accent-[#e58926]"
                                />
                                <span>Read Train Contents</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cb.readStoppedTrain)}
                                  onChange={(e) =>
                                    patchCircuit({
                                      readStoppedTrain: e.target.checked,
                                      stoppedTrainSignal: cb.stoppedTrainSignal || 'signal_T',
                                    })
                                  }
                                  className="accent-[#e58926]"
                                />
                                <span>Read Stopped Train (T)</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cb.readTrainCount)}
                                  onChange={(e) =>
                                    patchCircuit({
                                      readTrainCount: e.target.checked,
                                      trainCountSignal: cb.trainCountSignal || 'signal_C',
                                    })
                                  }
                                  className="accent-[#e58926]"
                                />
                                <span>Read Train Count (C)</span>
                              </label>
                            </div>
                          </fieldset>
                        </div>
                      );
                    })()}

                    {/* Rail Signal / Chain Signal Readout */}
                    {inspectedTile.railSignal && (
                      <div className="space-y-1 border-t border-[#2b2e35] pt-2 font-mono text-[10px]">
                        <div className="flex items-center justify-between">
                          <span className="text-[#e6e8ec] font-semibold">
                            {inspectedTile.railSignal.isChain ? 'Rail Chain Signal' : 'Rail Signal'}
                          </span>
                          <span className="uppercase text-[#f4b054] font-bold">
                            {inspectedTile.railSignal.color}
                          </span>
                        </div>
                        <div className="text-[#9aa0ac]">
                          Layer: {inspectedTile.railSignal.elevated ? 'Elevated' : 'Ground'} ·
                          Circuit:{' '}
                          {inspectedTile.railSignal.circuitClosed ? 'Closed (Red)' : 'Open'}
                        </div>
                      </div>
                    )}

                    {/* Cozy Permanent Sausage Dog Kennel Chest */}
                    {inspectedTile.kennel && (
                      <div
                        data-testid="capytorio-kennel-chest"
                        className="space-y-2 border-t border-[#2b2e35] pt-2 font-mono text-[10px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`font-semibold ${
                              inspectedTile.kennelChest?.isFull
                                ? 'text-[#fbbf24]'
                                : 'text-[#f4b054]'
                            }`}
                          >
                            {inspectedTile.kennelChest?.isFull
                              ? 'Kennel Chest FULL — Collect Items!'
                              : inspectedTile.kennel.sleeping
                                ? 'Cozy Sleeping Kennel'
                                : 'Active Kennel'}
                          </span>
                          <span className="text-[#7dd3fc] tabular-nums">
                            {inspectedTile.kennelChest?.isFull
                              ? 'Spawning paused (full)'
                              : `${inspectedTile.kennel.activeDogIds.length} active pup${inspectedTile.kennel.activeDogIds.length === 1 ? '' : 's'}`}
                          </span>
                        </div>
                        {inspectedTile.kennelChest && (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] tabular-nums">
                              <span
                                className={
                                  inspectedTile.kennelChest.isFull
                                    ? 'text-[#fde047] font-bold'
                                    : 'text-[#7ce680] font-bold'
                                }
                              >
                                Chest: {inspectedTile.kennelChest.storedTotal} /{' '}
                                {inspectedTile.kennelChest.softLimit}
                                {inspectedTile.kennelChest.isOverfilled ? ' (Overfilled)' : ''}
                              </span>
                              <span className="text-[#9aa0ac]">
                                Size: {Math.round(inspectedTile.kennelChest.visualScale * 100)}%
                                {!inspectedTile.kennelChest.isFull &&
                                  ` · Cooldown: ${Math.ceil(inspectedTile.kennel.cooldownSec)}s`}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-[2px] bg-[#161920] overflow-hidden border border-[#2b2e35]">
                              <div
                                className={`h-full transition-all ${
                                  inspectedTile.kennelChest.isFull
                                    ? 'bg-[#fbbf24]'
                                    : 'bg-[#7ce680]'
                                }`}
                                style={{
                                  width: `${Math.min(100, inspectedTile.kennelChest.fillPct)}%`,
                                }}
                              />
                            </div>
                            {inspectedTile.kennelChest.items.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {inspectedTile.kennelChest.items.map((entry) => {
                                  const meta = getCapytorioItemMeta(entry.item);
                                  const shape =
                                    meta.shape ??
                                    resolveCapytorioItemShape(meta.id, meta.category);
                                  return (
                                    <CapytorioSlotTile
                                      key={entry.item}
                                      compact
                                      label={meta.shortName}
                                      title={`Click to take ${entry.count} ${meta.name} from Kennel chest`}
                                      count={entry.count}
                                      variantItemId={meta.id}
                                      itemShape={shape}
                                      color={meta.cssColor}
                                      onClick={() =>
                                        onTakeKennelItems
                                          ? onTakeKennelItems(
                                              inspectedTile.gx,
                                              inspectedTile.gz,
                                              entry.item
                                            )
                                          : onTakeOutputs(inspectedTile.gx, inspectedTile.gz)
                                      }
                                    />
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-[10px] text-[#8e95a2]">
                                Kennel chest is empty. Returning Sausage Dogs enter inside and stash
                                carried items here.
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {inspectedTile.resource && (
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="text-[#9aa0ac]">Remaining Ore:</span>
                        <span className="text-[#f4b054] font-bold">
                          {inspectedTile.resource.remaining.toLocaleString()} {inspectedTile.resource.name}
                        </span>
                      </div>
                    )}
                    {inspectedTile.tree && (
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="text-[#9aa0ac]">Harvest Yield:</span>
                        <span className="text-[#ffe4b5] font-bold">
                          +{inspectedTile.tree.yieldCount} Wood (+1 Fresh orange)
                        </span>
                      </div>
                    )}
                    {inspectedTile.spilledTotalCount > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {inspectedTile.spilledItems.map((entry) => {
                          const meta = getCapytorioItemMeta(entry.item);
                          const shape =
                            meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                          return (
                            <CapytorioSlotTile
                              key={entry.item}
                              compact
                              label={meta.shortName}
                              title={`${meta.name}: ${entry.count}`}
                              count={entry.count}
                              variantItemId={meta.id}
                              itemShape={shape}
                              color={meta.cssColor}
                            />
                          );
                        })}
                      </div>
                    )}
                    {inspectedTile.landingPad && (
                      <div
                        data-testid="capytorio-landing-pad-chest"
                        className="space-y-2 border-t border-[#2b2e35] pt-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[10px]">
                          <span className="text-[#38bdf8] font-bold">
                            Base Power: {inspectedTile.landingPad.powerSupplyMw.toFixed(1)} MW
                            (Fuel-Free)
                          </span>
                          <span className="text-[#7ce680] font-bold">
                            Chest: {inspectedTile.landingPad.storedTotal} /{' '}
                            {inspectedTile.landingPad.capacity}
                          </span>
                        </div>
                        {inspectedTile.landingPad.items.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {inspectedTile.landingPad.items.map((entry) => {
                              const meta = getCapytorioItemMeta(entry.item);
                              const shape =
                                meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                              return (
                                <CapytorioSlotTile
                                  key={entry.item}
                                  compact
                                  label={meta.shortName}
                                  title={`Click to take ${entry.count} ${meta.name} into pocket`}
                                  count={entry.count}
                                  variantItemId={meta.id}
                                  itemShape={shape}
                                  color={meta.cssColor}
                                  onClick={() =>
                                    onTakeLandingPadItems
                                      ? onTakeLandingPadItems(entry.item)
                                      : onTakeOutputs(inspectedTile.gx, inspectedTile.gz)
                                  }
                                />
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-[10px] text-[#8e95a2]">
                            Landing Pad chest is empty. Deposit items or point an Inserter at (0,
                            0) to store items here.
                          </p>
                        )}
                      </div>
                    )}
                    {inspectedTile.landingPad && inspectedTile.electricNetwork && (
                      <ElectricNetworkInfoCard
                        network={inspectedTile.electricNetwork}
                        poleSupplyArea="18×18"
                        poleWireReach={18}
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {inspectedTile.kennel &&
                        inspectedTile.kennelChest &&
                        inspectedTile.kennelChest.storedTotal > 0 && (
                          <button
                            type="button"
                            data-testid="capytorio-kennel-take-all-btn"
                            onClick={() =>
                              onTakeKennelItems
                                ? onTakeKennelItems(inspectedTile.gx, inspectedTile.gz)
                                : onTakeOutputs(inspectedTile.gx, inspectedTile.gz)
                            }
                            className={`px-2.5 py-1 rounded-[2px] text-[10px] cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                          >
                            Take All ({inspectedTile.kennelChest.storedTotal})
                          </button>
                        )}
                      {inspectedTile.kennel &&
                        inspectedTile.kennelChest &&
                        !inspectedTile.kennelChest.isFull &&
                        onDepositKennelItems && (
                          <button
                            type="button"
                            data-testid="capytorio-kennel-deposit-btn"
                            onClick={() =>
                              onDepositKennelItems(inspectedTile.gx, inspectedTile.gz)
                            }
                            className={`px-2.5 py-1 rounded-[2px] text-[10px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                          >
                            Store Pocket Items
                          </button>
                        )}
                      {inspectedTile.landingPad && inspectedTile.landingPad.storedTotal > 0 && (
                        <button
                          type="button"
                          data-testid="capytorio-landing-pad-take-all-btn"
                          onClick={() =>
                            onTakeLandingPadItems
                              ? onTakeLandingPadItems()
                              : onTakeOutputs(inspectedTile.gx, inspectedTile.gz)
                          }
                          className={`px-2.5 py-1 rounded-[2px] text-[10px] cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                        >
                          Take All ({inspectedTile.landingPad.storedTotal})
                        </button>
                      )}
                      {inspectedTile.landingPad && onDepositLandingPadItems && (
                        <button
                          type="button"
                          data-testid="capytorio-landing-pad-deposit-btn"
                          onClick={() => onDepositLandingPadItems()}
                          className={`px-2.5 py-1 rounded-[2px] text-[10px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                        >
                          Store Pocket Items
                        </button>
                      )}
                      {((inspectedTile.resource && inspectedTile.resource.handMinable !== false) ||
                        inspectedTile.tree) && (
                        <button
                          type="button"
                          onClick={() => onMineTileAt(inspectedTile.gx, inspectedTile.gz)}
                          className={`px-2.5 py-1 rounded-[2px] text-[10px] cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                        >
                          {inspectedTile.tree ? 'Chop Tree (+3 Wood)' : 'Hand Mine (+2 Ore)'}
                        </button>
                      )}
                      {inspectedTile.spilledTotalCount > 0 && (
                        <button
                          type="button"
                          onClick={onCollectAllOutputs}
                          className={`px-2.5 py-1 rounded-[2px] text-[10px] cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                        >
                          Collect Floor Items
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#9aa0ac] px-1">
                    Click or hover any building, belt, ore seam, grove tree, or tile on the meadow to inspect it.
                  </p>
                )}

                {inspected?.type === 'assembler' && (
                  assemblerRecipePickerOpen ? (
                  <div
                    data-testid="capytorio-assembler-recipe-picker"
                    className={`flex flex-col justify-between gap-2 ${CAPYTORIO_WELL} p-2.5`}
                  >
                    <div className="space-y-2">
                      {/* Header bar with Back button + Select Recipe + Search */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b2e35] pb-1.5">
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-testid="capytorio-assembler-picker-cancel-btn"
                            onClick={() => {
                              hideSlotTooltip();
                              setAssemblerRecipePickerOpen(false);
                            }}
                            className={`min-h-[30px] sm:min-h-[24px] px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 ${CAPYTORIO_BTN_IDLE}`}
                          >
                            <ArrowLeft className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>Back</span>
                          </button>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#f4b054]">
                            Select Recipe
                          </span>
                        </div>
                        <div className="relative flex-1 min-w-[140px] max-w-[220px]">
                          <Search className="w-3 h-3 text-[#8e95a2] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            ref={assemblerSearchInputRef}
                            type="text"
                            value={assemblerSearchQuery}
                            onChange={(e) => setAssemblerSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape' && assemblerSearchQuery) {
                                e.stopPropagation();
                                setAssemblerSearchQuery('');
                              }
                            }}
                            data-testid="capytorio-assembler-search"
                            placeholder="Search recipes [Ctrl+F]..."
                            aria-label="Search Assembler Recipes"
                            className="w-full h-6 pl-5 pr-4 rounded-[2px] bg-[#101216] border border-[#2f333d] focus:border-[#e58926] outline-none text-[10px] text-[#eef1f5] placeholder-[#6c7382]"
                          />
                          {assemblerSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setAssemblerSearchQuery('')}
                              aria-label="Clear assembler recipe search"
                              className="absolute right-1 top-1/2 -translate-y-1/2 text-[#8e95a2] hover:text-[#eef1f5] cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-[#9aa0ac] hidden sm:inline shrink-0">
                          {assemblerNeedle
                            ? `${filteredAssemblerRecipes.length} matches`
                            : `${assemblerRecipes.length} unlocked`}
                        </span>
                      </div>

                      {/* Factorio 2.0 Recipe Quality Picker (inside Select Recipe view once Quality is unlocked) */}
                      {onSetRecipeQuality &&
                        snap.maxUnlockedQuality &&
                        snap.maxUnlockedQuality !== 'normal' && (
                          <div
                            data-testid="capytorio-modal-quality-picker"
                            className="rounded-[2px] p-1.5 bg-[#121417] border border-[#282b33] flex flex-wrap items-center justify-between gap-1.5"
                          >
                            <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#9aa0ac]">
                              Quality
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {(
                                [
                                  { id: 'normal', label: 'Normal', color: '#94a3b8' },
                                  { id: 'uncommon', label: 'Uncommon', color: '#22c55e' },
                                  { id: 'rare', label: 'Rare', color: '#38bdf8' },
                                  { id: 'epic', label: 'Epic', color: '#c084fc' },
                                  { id: 'legendary', label: 'Legendary', color: '#f59e0b' },
                                ] as const
                              ).map((q, qIdx) => {
                                const maxIdx = [
                                  'normal',
                                  'uncommon',
                                  'rare',
                                  'epic',
                                  'legendary',
                                ].indexOf(snap.maxUnlockedQuality ?? 'normal');
                                if (qIdx > maxIdx) return null;
                                const activeQ =
                                  (inspectedTile?.machine?.recipeQuality ?? 'normal') === q.id;
                                return (
                                  <button
                                    key={q.id}
                                    type="button"
                                    data-testid={`capytorio-quality-btn-${q.id}`}
                                    onClick={() =>
                                      onSetRecipeQuality(q.id, inspected.gx, inspected.gz)
                                    }
                                    className={`px-2 py-0.5 rounded-[2px] border text-[9.5px] font-semibold cursor-pointer transition-colors ${
                                      activeQ
                                        ? 'bg-[#3c2a14] border-[#e58926] text-[#ffe4b5]'
                                        : 'bg-[#181b21] border-[#30343e] text-[#cbd5e1] hover:bg-[#232730]'
                                    }`}
                                  >
                                    <span
                                      className="inline-block w-2 h-2 rounded-full mr-1 align-middle"
                                      style={{ backgroundColor: q.color }}
                                    />
                                    {q.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                      {/* Category Tabs matching Crafting workbench */}
                      <div className="flex flex-wrap gap-1">
                        {assemblerGroupTabs.map((tab) => {
                          const active = !assemblerNeedle && effectiveAssemblerGroup === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              data-testid={`capytorio-assembler-tab-${tab.id}`}
                              onClick={() => {
                                setAssemblerSearchQuery('');
                                setAssemblerRecipeGroup(tab.id);
                              }}
                              className={`px-2 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                                active ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Compact 36x36 Recipe Grid matching Crafting workbench */}
                      <div
                        onWheel={(e) => e.stopPropagation()}
                        className="grid grid-cols-[repeat(auto-fill,36px)] gap-1 max-h-[46vh] overflow-y-auto overscroll-contain touch-pan-y pr-0.5"
                      >
                        {filteredAssemblerRecipes.map((rec) => {
                          const outMeta = getCapytorioItemMeta(rec.result);
                          const isSel = activeAssemblerRecipeId === rec.id;
                          const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[rec.result];
                          const shape =
                            outMeta.shape ?? resolveCapytorioItemShape(outMeta.id, outMeta.category);
                          const resolvedColor = placeable?.tintHex
                            ? hexToCss(placeable.tintHex)
                            : outMeta.cssColor;
                          const fp = placeable
                            ? getCapytorioFootprint(placeable.baseType, rec.result)
                            : null;
                          const stockCount = snap.pocketItems[rec.result] ?? 0;
                          const ingEntries = [
                            ...rec.ingredients.map((i) => ({
                              id: i.item,
                              name: getCapytorioItemMeta(i.item).name,
                              have:
                                (inspected?.type === 'assembler'
                                  ? inspected.inputBuffer[i.item] ?? 0
                                  : 0) + (snap.pocketItems[i.item] ?? 0),
                              need: i.count,
                            })),
                            ...(rec.fluidIngredients?.map((f) => {
                              const fBox = inspectedTile?.machine?.fluidBoxes?.find(
                                (fb) => fb.fluidId === f.fluid
                              );
                              return {
                                id: f.fluid,
                                name: `${getCapytorioItemMeta(f.fluid).name} (Fluid)`,
                                have: Math.round(fBox?.segmentAmount ?? 0),
                                need: f.amount,
                              };
                            }) ?? []),
                          ];
                          const hasInputs = ingEntries.every((i) => i.have >= i.need);
                          const openTip = (el: HTMLElement) =>
                            showSlotTooltip(el, {
                              title: rec.name,
                              subtitle: placeable ? 'Placeable Entity' : outMeta.category,
                              description: placeable
                                ? CAPYTORIO_MACHINE_SPECS[placeable.baseType]?.description
                                : undefined,
                              machineType: placeable?.baseType,
                              variantItemId: rec.result,
                              itemShape: shape,
                              color: resolvedColor,
                              footprint: fp ? `${fp.width}×${fp.height}` : undefined,
                              stockCount,
                              outputCount: rec.resultCount,
                              craftTimeSec: rec.craftTimeSec,
                              ingredients: ingEntries,
                              hint: 'Click Assign Recipe · Alt+Click Pedia',
                            });
                          return (
                            <CapytorioSlotTile
                              key={rec.id}
                              mini
                              suppressNativeTitle
                              testId={`capytorio-assembler-recipe-${rec.id}`}
                              label={outMeta.shortName}
                              title={`Assign Assembler Recipe: ${rec.name} (×${rec.resultCount})`}
                              count={`×${rec.resultCount}`}
                              selected={isSel}
                              accent={hasInputs ? 'craftable' : 'none'}
                              machineType={placeable?.baseType}
                              variantItemId={rec.result}
                              itemShape={shape}
                              color={resolvedColor}
                              onMouseEnter={(e) => openTip(e.currentTarget)}
                              onFocus={(e) => openTip(e.currentTarget)}
                              onMouseLeave={hideSlotTooltip}
                              onBlur={hideSlotTooltip}
                              onLongPress={() => {
                                hideSlotTooltip();
                                onOpenPedia(rec.result);
                              }}
                              onClick={(e) => {
                                if (e.altKey) {
                                  e.preventDefault();
                                  hideSlotTooltip();
                                  onOpenPedia(rec.result);
                                  return;
                                }
                                hideSlotTooltip();
                                onSelectAssemblerRecipe(rec.id as CapytorioRecipeId);
                                setAssemblerRecipePickerOpen(false);
                              }}
                            />
                          );
                        })}
                        {assemblerNeedle && filteredAssemblerRecipes.length === 0 && (
                          <div className="col-span-full text-[10px] text-[#7c8391] py-4 text-center">
                            No assembler recipes match "{assemblerSearchQuery}"
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Selected Assembler Recipe Ingredient & Status Bar */}
                    {activeAssemblerRecipe && (
                      <div
                        data-testid="capytorio-assembler-selected-bar"
                        className="pt-2 border-t border-[#2b2e35] flex flex-wrap items-center justify-between gap-2 text-[10px]"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="font-bold text-[#f4b054] truncate">
                            {activeAssemblerRecipe.name}
                          </span>
                          <span className="text-[#9aa0ac] font-mono tabular-nums">
                            ×{activeAssemblerRecipe.resultCount} · {activeAssemblerRecipe.craftTimeSec}s
                          </span>
                          {activeAssemblerRecipe.ingredients.map((ing) => {
                            const inMachine =
                              inspected?.type === 'assembler'
                                ? inspected.inputBuffer[ing.item] ?? 0
                                : 0;
                            const inPocket = snap.pocketItems[ing.item] ?? 0;
                            const have = inMachine + inPocket;
                            const ok = have >= ing.count;
                            return (
                              <span
                                key={ing.item}
                                className={`px-1.5 py-0.5 rounded-[2px] font-mono tabular-nums border ${
                                  ok
                                    ? 'bg-[#162518] border-[#45b649]/65 text-[#86ef92]'
                                    : 'bg-[#261616] border-[#d9483b]/65 text-[#f2857c]'
                                }`}
                              >
                                {have}/{ing.count} {getCapytorioItemMeta(ing.item).shortName}
                              </span>
                            );
                          })}
                          {activeAssemblerRecipe.fluidIngredients?.map((fIng) => {
                            const fMeta = getCapytorioItemMeta(fIng.fluid);
                            const fBox = inspectedTile?.machine?.fluidBoxes?.find(
                              (fb) => fb.fluidId === fIng.fluid
                            );
                            const have = Math.round(fBox?.segmentAmount ?? 0);
                            const ok = have >= fIng.amount;
                            return (
                              <span
                                key={`f-in-${fIng.fluid}`}
                                className={`px-1.5 py-0.5 rounded-[2px] font-mono tabular-nums border flex items-center gap-1 ${
                                  ok
                                    ? 'bg-[#122634] border-[#38bdf8]/75 text-[#7dd3fc]'
                                    : 'bg-[#261616] border-[#d9483b]/65 text-[#f2857c]'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: fMeta.cssColor }}
                                />
                                {have}/{fIng.amount} {fMeta.shortName}
                              </span>
                            );
                          })}
                          {activeAssemblerRecipe.fluidResults &&
                            activeAssemblerRecipe.fluidResults.length > 0 && (
                              <span className="px-1.5 py-0.5 rounded-[2px] font-mono tabular-nums bg-[#13222e] border border-[#38bdf8]/50 text-[#bae6fd]">
                                Out:{' '}
                                {activeAssemblerRecipe.fluidResults
                                  .map(
                                    (fr) =>
                                      `${fr.amount} ${getCapytorioItemMeta(fr.fluid).shortName}`
                                  )
                                  .join(' · ')}
                              </span>
                            )}
                        </div>
                        {inspected?.type === 'assembler' && (
                          <span className="px-1.5 py-0.5 rounded-[2px] bg-[#2a2216] border border-[#e58926]/65 text-[#f4b054] font-mono font-semibold shrink-0">
                            Assigned
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  ) : null
                )}
              </div>
            </div>
          )}

          {/* BLUEPRINT LIBRARY MODAL (Built-in Presets, Factorio 0e... Import/Export, Last 100 Saved) */}
          {drawerTab === 'blueprints' && (
            <CapytorioBlueprintLibraryDrawer
              snap={snap}
              blueprintSearchInputRef={blueprintSearchInputRef}
              onClose={() => setDrawerTab('none')}
              onSelectBlueprint={onSelectBlueprint}
              onDeleteBlueprint={onDeleteBlueprint}
              onClearBlueprintLibrary={onClearBlueprintLibrary}
              onBuildSampleStarterMall={onBuildSampleStarterMall}
              onImportFactorioString={onImportFactorioString}
              onExportBlueprintString={onExportBlueprintString}
              onExportFactoryString={onExportFactoryString}
              onExportBlueprintBookString={onExportBlueprintBookString}
              showToast={showToast}
            />
          )}
        </div>
      )}

      {/* FACTORIO TOP-RIGHT LIVE ENTITY / TILE INFO WINDOW */}
      {drawerTab === 'none' &&
        activeInfoTarget &&
        !isAnatomyExplorerActive &&
        !isAnatomyCutawayActive && (
        <Suspense fallback={null}>
          <LazyCapytorioEntityInfoPanel
            info={activeInfoTarget}
            isPinned={isInfoPinned}
            isTopBarVisible={isTopBarVisible}
            telemetryStore={telemetryStore}
            catalogVersion={luaCatalogInfo.version}
            entitySettingsClipboard={snap.entitySettingsClipboard}
            pasteConfigModeActive={pasteConfigModeActive}
            onTogglePasteConfigMode={onTogglePasteConfigMode}
            onSetInspectorCamOffsetZ={onSetInspectorCamOffsetZ}
            onClearPin={onClearInspection}
            onOpenMachineModal={(gx, gz) => {
              onInspectTileAt(gx, gz);
              setDrawerTab('inspect');
            }}
            onMoveMachineAt={onMoveMachineAt}
            onRotateMachineAt={onRotateMachineAt}
            onFlipMachineAt={onFlipMachineAt}
            onDemolishMachineAt={onDemolishMachineAt}
            onMineTileAt={onMineTileAt}
            onTakeOutputs={onTakeOutputs}
            onCollectAllOutputs={onCollectAllOutputs}
            onOpenPedia={(nextId, ctx) => onOpenPedia(nextId, ctx)}
            onCopyEntitySettings={onCopyEntitySettings}
            onPasteEntitySettings={onPasteEntitySettings}
            onSetSplitterConfig={onSetSplitterConfig}
            onSetInserterConfig={onSetInserterConfig}
            onSetChestSlotLimit={onSetChestSlotLimit}
            onSetMachineCircuitConfig={onSetMachineCircuitConfig}
            onDepositChestItem={onDepositChestItem}
            onWithdrawChestItem={onWithdrawChestItem}
            selectedTool={snap.selectedTool}
            pocketItems={snap.pocketItems}
            freeBuildMode={snap.freeBuildMode}
            onFlushFluidAt={onFlushFluidAt}
            onSetPumpFilterAt={onSetPumpFilterAt}
            onSetBeltNetworkScope={onSetBeltNetworkScope}
            onSetBeltNetworkFilterItem={onSetBeltNetworkFilterItem}
            onSuggestOptimalBelts={onSuggestOptimalBelts}
            onStartBeltReroute={onStartBeltReroute}
            onOpenBeltPlanner={onSetBeltPlannerMode ? () => onSetBeltPlannerMode('route') : undefined}
            onJumpToBrokenBelt={
              onFocusMapTile
                ? (gx, gz) => {
                    onFocusMapTile(gx, gz);
                    showToast(`Focused broken belt at (${gx}, ${gz})`);
                  }
                : undefined
            }
            onTraceMachineBelts={onTraceMachineBelts}
            onToggleMoveMode={() => {
              if (snap.selectedTool === 'none') {
                if (onCycleInspectMode) {
                  onCycleInspectMode();
                } else {
                  onSelectTool('mine', false);
                }
              } else {
                onSelectTool('none', false);
                showToast('Move mode — drag or tap to walk without losing highlight');
              }
            }}
            buildingStockCount={activeInfoBuildState?.stockCount}
            buildingQueuedCount={activeInfoBuildState?.queuedCount}
            buildingCanCraft={activeInfoBuildState?.canCraft}
            buildingCostSummary={activeInfoBuildState?.costSummary}
            buildingUnavailableReason={activeInfoBuildState?.unavailableReason}
            onSelectBuildingToPlace={
              activeInfoBuildState
                ? () => handlePlaceMoreBuilding(activeInfoBuildState)
                : undefined
            }
            onCraftBuilding={
              activeInfoBuildState
                ? () => handleCraftMoreBuilding(activeInfoBuildState)
                : undefined
            }
            onEmbarkVehicle={(vehicleId) => {
              onEmbarkVehicle?.(vehicleId);
            }}
            onOpenTrainInspector={(_trainId, gx, gz) => {
              onInspectTileAt(gx, gz);
              setDrawerTab('inspect');
            }}
            spacePlatforms={snap.spacePlatforms}
            onLoadRocketSiloCargo={onLoadRocketSiloCargo}
            onLaunchRocketSilo={onLaunchRocketSilo}
            onSetRocketSiloAutoFulfill={onSetRocketSiloAutoFulfill}
            onSetRocketSiloTargetPlatform={onSetRocketSiloTargetPlatform}
            onSetOrbitalRequest={onSetOrbitalRequest}
            onSetSpacePlatformDestination={onSetSpacePlatformDestination}
          />
        </Suspense>
      )}

      {/* CONTEXTUAL FLOATING BELT PLAN PILL (When holding any belt / underground belt tool) */}
      {drawerTab === 'none' &&
        onSetBeltPlannerMode &&
        (!snap.beltPlanner || snap.beltPlanner.mode === 'off') &&
        clip.toolState === 'off' &&
        !isAnatomyExplorerActive &&
        !isAnatomyCutawayActive &&
        (snap.selectedTool === 'transport_belt' ||
          snap.selectedTool === 'fast_transport_belt' ||
          snap.selectedTool === 'express_transport_belt' ||
          snap.selectedTool === 'turbo_transport_belt' ||
          snap.selectedTool === 'underground_belt' ||
          snap.selectedTool === 'fast_underground_belt' ||
          snap.selectedTool === 'express_underground_belt' ||
          snap.selectedTool === 'turbo_underground_belt') && (
        <div className="fixed bottom-[122px] sm:bottom-[128px] left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <button
            type="button"
            data-testid="capytorio-belt-tool-planner-pill"
            onClick={() => onSetBeltPlannerMode('route')}
            title="Open Intelligent Belt Planner — Start -> End routing, optimal ghosts, and area cleanup/fix [Alt+B]"
            className="pointer-events-auto h-7 px-2.5 rounded-[3px] bg-[#161920]/95 hover:bg-[#1e3a5f] border border-[#60a5fa]/85 text-[#dbeafe] text-[10.5px] font-semibold flex items-center gap-1.5 shadow-[0_4px_14px_rgba(0,0,0,0.6)] backdrop-blur-sm cursor-pointer transition-colors"
          >
            <Route className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" aria-hidden="true" />
            <span>Belt Plan</span>
            <span className="hidden sm:inline font-mono text-[9px] text-[#93c5fd]">[Alt+B]</span>
          </button>
        </div>
      )}

      {/* CONTEXTUAL LAZY INTELLIGENT BELT PLANNER BAR (Mounted ONLY when active) */}
      {drawerTab === 'none' &&
        snap.beltPlanner &&
        snap.beltPlanner.mode !== 'off' &&
        !isAnatomyExplorerActive &&
        !isAnatomyCutawayActive && (
        <div className="fixed bottom-[122px] sm:bottom-[128px] left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <Suspense fallback={null}>
            <LazyCapytorioBeltPlannerBar
              beltPlanner={snap.beltPlanner}
              selectionShape={clip.selectionShape}
              onSetMode={(mode) => onSetBeltPlannerMode?.(mode)}
              onSetSelectionShape={(shape) => onSetClipboardMode(clip.toolState, shape)}
              onSetOptions={(patch) => onSetBeltPlannerOptions?.(patch)}
              onCycleElbow={() => onCycleBeltPlannerElbow?.()}
              onSwapEndpoints={() => onSwapBeltPlannerEndpoints?.()}
              onResetStart={onResetBeltPlannerStart}
              onSuggestOptimal={() => onSuggestOptimalBelts?.()}
              onUpgradeNetworkTier={onUpgradeBeltNetworkTier}
              onScanVisibleScreen={onScanBeltCleanupScreen}
              onScanSurface={onScanBeltCleanupSurface}
              onConfirm={() => onConfirmBeltPlanner?.()}
              onCancel={() => onCancelBeltPlanner?.()}
              onOpenHelp={() => onOpenPedia('capytorio_belt_planner')}
            />
          </Suspense>
        </div>
      )}

      {/* CONTEXTUAL LAZY RAIL / VEHICLE / BOOP HUD BAR (Mounted ONLY when active) */}
      {drawerTab === 'none' &&
        showVehicleHudBar &&
        !isAnatomyExplorerActive &&
        !isAnatomyCutawayActive && (
        <Suspense fallback={null}>
          <LazyCapytorioVehicleHudBar
            isRailToolActive={isRailToolSelected}
            isRailTrackTool={snap.selectedTool === 'rail'}
            railDir16={snap.railDir16}
            railElevatedLayer={snap.railElevatedLayer}
            railElevatedUnlocked={snap.railElevatedUnlocked}
            railGhostLocked={snap.railGhostLocked}
            railPreviewSegments={snap.railPreviewSegments}
            railPreviewRamps={snap.railPreviewRamps}
            railPreviewSupports={snap.railPreviewSupports}
            railPreviewValid={snap.railPreviewValid}
            railPreviewIsGhost={snap.railPreviewIsGhost}
            railPreviewAffordable={snap.railPreviewAffordable}
            railPreviewReason={snap.railPreviewReason}
            freeBuildMode={snap.freeBuildMode}
            hasEnterableVehicle={snap.hasEnterableVehicle}
            hasEnterableTrain={snap.hasEnterableTrain}
            embarkedVehicle={snap.embarkedVehicle}
            embarkedFuelPct={snap.vehicleSystem?.embarkedFuelPct ?? 0}
            embarkedTrain={snap.embarkedTrain}
            embarkedTrainFuelPct={snap.embarkedTrainFuelPct}
            embarkedTrainCanCouple={snap.embarkedTrainCanCouple}
            embarkedTrainCanDecouple={snap.embarkedTrainCanDecouple}
            embarkedTrainSteerBias={snap.embarkedTrainSteerBias}
            embarkedTrainHasUpcomingJunction={snap.embarkedTrainHasUpcomingJunction}
            nearestBoopDog={snap.nearestBoopDog}
            heroWeaponLoadout={snap.heroWeaponLoadout}
            heroActiveWeaponAmmoCount={snap.heroActiveWeaponAmmoCount ?? 0}
            activeEscortDroneCount={snap.activeEscortDroneCount ?? 0}
            onToggleRailElevatedLayer={() => onToggleRailElevatedLayer?.()}
            onConfirmRailGhost={() => onConfirmRailGhost?.()}
            onRotateRailGhost={() => onRotateRailGhost?.()}
            onCancelRailGhost={() => onCancelRailPlanner?.()}
            onEmbarkVehicle={() => onEmbarkVehicle?.()}
            onEmbarkTrain={() => onEmbarkTrain?.()}
            onDisembarkTrain={() => onDisembarkTrain?.()}
            onCoupleTrain={() => onCoupleTrain?.()}
            onDecoupleTrain={() => onDecoupleTrain?.()}
            onRefuelTrain={() => onRefuelTrain?.()}
            onSetTrainSteerBias={(bias) => onSetTrainSteerBias?.(bias)}
            onInspectEmbarkedTrain={() => {
              const lead = snap.embarkedTrain?.cars[0];
              if (!lead) return;
              const gx = Math.round(lead.lx / CAPYTORIO_TILE_SIZE);
              const gz = Math.round(lead.lz / CAPYTORIO_TILE_SIZE);
              onInspectTileAt(gx, gz);
              setDrawerTab('inspect');
            }}
            onSetVehicleAutoFire={(vehicleId, enabled) =>
              onSetVehicleAutoFire?.(vehicleId, enabled)
            }
            onSelectVehicleWeapon={(vehicleId, weaponIndex) =>
              onSetVehicleSelectedWeapon?.(vehicleId, weaponIndex)
            }
            onFireVehicleManual={() => onFireVehicleManual?.()}
            onSetVehicleFireHeld={(held) => onSetVehicleFireHeld?.(held)}
            onDisembarkVehicle={() => onDisembarkVehicle?.()}
            onClearCapytronWaypoints={(vehicleId) =>
              onClearCapytronWaypoints?.(vehicleId)
            }
            onBoopShooDog={(dogId) => onBoopShooNearestDog?.(dogId)}
            onSelectHeroWeaponSlot={(idx) => onSelectHeroWeaponSlot?.(idx)}
            onFireHeroWeaponOrBoop={() => onFireHeroWeaponOrBoop?.()}
          />
        </Suspense>
      )}

      {/* CONTEXTUAL LIVING BIO-WORLD ACTION PILL (Leash Dog / Tether to Miner / Belly Rub / Feed Treat) */}
      {snap.bioActionPrompt &&
        !isAnatomyExplorerActive &&
        !isAnatomyCutawayActive && (
          <div className="fixed bottom-[calc(94px+var(--sab))] left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
            <button
              type="button"
              data-testid="capytorio-bio-action-pill"
              onClick={() => onExecuteBioAction?.()}
              className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-emerald-950/92 hover:bg-emerald-900/95 border border-emerald-400/75 text-emerald-100 shadow-lg text-xs font-mono font-semibold cursor-pointer transition-colors"
            >
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-300/50 text-[10px] font-bold text-emerald-200">
                {snap.bioActionPrompt.keyHint}
              </span>
              <span>{snap.bioActionPrompt.label}</span>
            </button>
          </div>
        )}

      {/* FULL KENNEL CHEST ALERT PILL (Visual indicator to go collect stashed items) */}
      {(snap.sausageDogs?.fullKennelCount ?? 0) > 0 &&
        snap.sausageDogs?.nearestFullKennelTile &&
        !isAnatomyExplorerActive &&
        !isAnatomyCutawayActive && (
          <div className="fixed top-[calc(58px+var(--sat))] left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
            <button
              type="button"
              data-testid="capytorio-full-kennel-alert"
              onClick={() => {
                const target = snap.sausageDogs?.nearestFullKennelTile;
                if (!target) return;
                onInspectTileAt(target.gx, target.gz);
                setDrawerTab('inspect');
              }}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-950/90 hover:bg-amber-900/95 border border-amber-400/70 text-amber-200 shadow-lg text-[11px] font-mono font-semibold cursor-pointer transition-colors"
            >
              <span className="inline-flex h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              <span>
                {snap.sausageDogs.fullKennelCount === 1
                  ? `Kennel Chest Full (${snap.sausageDogs.nearestFullKennelTile.storedTotal} items at ${snap.sausageDogs.nearestFullKennelTile.gx}, ${snap.sausageDogs.nearestFullKennelTile.gz}) — Collect Items`
                  : `${snap.sausageDogs.fullKennelCount} Kennel Chests Full (${snap.sausageDogs.totalKennelStoredItems ?? 0} items) — Collect Items`}
              </span>
            </button>
          </div>
        )}

      {/* BOTTOM-LEFT REAL-TIME HAND-CRAFTING QUEUE STRIP (Factorio style, click to cancel & refund) */}
      {snap.craftingQueue.length > 0 && (
        <div
          data-testid="capytorio-craft-queue"
          aria-label="Hand-Crafting Queue"
          className="fixed bottom-[calc(86px+var(--sab))] left-[calc(0.5rem+var(--sal))] z-30 pointer-events-auto max-w-[calc(100vw-64px)]"
        >
          <div className={`${CAPYTORIO_PANEL_FRAME} p-1 flex items-center gap-1 overflow-x-auto no-scrollbar`}>
            {snap.craftingQueue.slice(0, 8).map((q, idx) => {
              const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[q.resultId];
              const meta = getCapytorioItemMeta(q.resultId);
              const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
              const color = placeable?.tintHex
                ? hexToCss(placeable.tintHex)
                : meta.cssColor ?? '#f4b054';
              const pct = idx === 0 ? Math.max(0, Math.min(100, Math.round(q.progress * 100))) : 0;
              const queueSubtitle = idx === 0
                ? `Crafting · ${pct}%`
                : q.isIntermediate
                  ? 'Auto-Intermediate'
                  : 'Queued';
              return (
                <button
                  key={q.uid}
                  type="button"
                  data-testid={`capytorio-craft-queue-item-${q.resultId}`}
                  onClick={() => {
                    hideSlotTooltip();
                    onCancelCraftQueueItem(q.uid);
                  }}
                  onMouseEnter={(e) =>
                    showSlotTooltip(e.currentTarget, {
                      title: `${q.resultName} ×${q.remainingCount}`,
                      subtitle: queueSubtitle,
                      color,
                      machineType: placeable?.baseType,
                      variantItemId: placeable ? q.resultId : undefined,
                      itemShape: !placeable ? shape : undefined,
                      hint: 'Click to cancel & refund ingredients',
                    })
                  }
                  onMouseLeave={hideSlotTooltip}
                  onFocus={(e) =>
                    showSlotTooltip(e.currentTarget, {
                      title: `${q.resultName} ×${q.remainingCount}`,
                      subtitle: queueSubtitle,
                      color,
                      machineType: placeable?.baseType,
                      variantItemId: placeable ? q.resultId : undefined,
                      itemShape: !placeable ? shape : undefined,
                      hint: 'Click to cancel & refund ingredients',
                    })
                  }
                  onBlur={hideSlotTooltip}
                  aria-label={`${q.resultName} ×${q.remainingCount}${q.isIntermediate ? ' (Auto-Intermediate)' : ''} — Click to cancel & refund`}
                  className={`relative w-9 h-9 rounded-[2px] border flex items-center justify-center shrink-0 cursor-pointer overflow-hidden ${
                    idx === 0
                      ? 'bg-[#2a2419] border-[#e58926]'
                      : q.isIntermediate
                        ? 'bg-[#171e26] border-[#38bdf8]/65 hover:border-[#ef4444]'
                        : 'bg-[#171a1f] border-[#4a4f5b] hover:border-[#ef4444]'
                  }`}
                >
                  {idx === 0 && (
                    <div
                      className="absolute bottom-0 left-0 right-0 bg-[#45b649]/35 pointer-events-none"
                      style={{ height: `${pct}%` }}
                    />
                  )}
                  <div className="relative z-10 pointer-events-none">
                    {placeable ? (
                      <CapytorioMachineIcon
                        machineType={placeable.baseType}
                        variantItemId={q.resultId}
                        color={color}
                        size={28}
                      />
                    ) : (
                      <CapytorioItemIcon itemId={q.resultId} shape={shape} color={color} size={28} />
                    )}
                  </div>
                  <span className="z-20 absolute bottom-0 right-0 px-[2px] bg-[#111317]/85 font-mono tabular-nums font-bold text-[8.5px] leading-[1.05] text-[#f4f6f9]">
                    {q.remainingCount}
                  </span>
                </button>
              );
            })}
            {snap.craftingQueue.length > 8 && (
              <span className="px-1 font-mono tabular-nums text-[9px] text-[#9aa0ac]">
                +{snap.craftingQueue.length - 8}
              </span>
            )}
          </div>
        </div>
      )}

      {/* CONTEXTUAL CUT / COPY / PASTE SUB-BAR (Visible ONLY when Copy/Paste tool is active) */}
      {drawerTab === 'none' && isClipboardActive && (
        <div
          data-testid="capytorio-clipboard-bar"
          data-compact={clipboardIconOnly ? 'icons' : 'labels'}
          aria-label="Cut Copy Paste Blueprint Controls"
          className="fixed bottom-[calc(86px+var(--sab))] left-[calc(0.5rem+var(--sal))] sm:left-1/2 sm:-translate-x-1/2 z-30 pointer-events-auto max-w-[calc(100vw-58px)] text-[#e6e8ec]"
        >
          <div
            className={`${CAPYTORIO_PANEL_FRAME} ${
              clipboardIconOnly ? 'px-1 py-1 gap-0.5' : 'px-1.5 py-1 gap-1'
            } flex items-center`}
          >
            <div
              ref={clipboardRowRef}
              className={`flex items-center ${
                clipboardIconOnly ? 'gap-0.5' : 'gap-1'
              } overflow-x-auto no-scrollbar min-w-0`}
            >
              {clip.toolState === 'paste' ? (
                <>
                  {/* Primary Place button right up front for positioning + stamping */}
                  <button
                    type="button"
                    data-testid="capytorio-clip-place-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onPlaceBlueprint();
                    }}
                    title={
                      clip.pasteAnchor
                        ? `Place ${clip.count} building${clip.count === 1 ? '' : 's'} at (${clip.pasteAnchor.gx}, ${clip.pasteAnchor.gz}) [Enter]`
                        : `Place ${clip.count} building${clip.count === 1 ? '' : 's'} at ghost position [Enter]`
                    }
                    aria-label={`Place (${clip.count})`}
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2.5'
                    } rounded-[2px] text-[10px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap bg-[#2d7a36] hover:bg-[#379442] border border-[#6be678] border-b-[#153e1a] border-r-[#153e1a] text-[#f0fdf4] shrink-0`}
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Place ({clip.count})</span>}
                  </button>

                  {onToggleClipboardMoveMode && (
                    <button
                      type="button"
                      data-testid="capytorio-clip-move-btn"
                      aria-pressed={clipboardMoveMode}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleClipboardMoveMode();
                      }}
                      title="Move across factory while keeping blueprint ready [WASD / Right-Drag / Drag outside ghost]"
                      aria-label="Move"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        clipboardMoveMode
                          ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                          : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <Move className="w-3.5 h-3.5 shrink-0" />
                      {!clipboardIconOnly && <span>Move</span>}
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="capytorio-clip-rotate-btn"
                    onClick={() => onRotateDir(false)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onRotateDir(true);
                    }}
                    title="Rotate blueprint 90° [R] (Right-click / Shift+R CCW)"
                    aria-label="Rotate 90°"
                    className={`h-6 px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>90°</span>}
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-clip-flip-h-btn"
                    onClick={onFlipBlueprintH}
                    title="Flip blueprint horizontally (East ↔ West) [H]"
                    aria-label="Flip H"
                    className={`h-6 px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Flip H</span>}
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-clip-flip-v-btn"
                    onClick={onFlipBlueprintV}
                    title="Flip blueprint vertically (North ↔ South) [V]"
                    aria-label="Flip V"
                    className={`h-6 px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <FlipVertical2 className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Flip V</span>}
                  </button>

                  {!clipboardIconOnly && (
                    <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                  )}

                  <button
                    type="button"
                    data-testid="capytorio-blueprint-library-btn"
                    onClick={() => setDrawerTab('blueprints')}
                    title="Open Blueprint Library (last 100 copied/cut selections) [B]"
                    aria-label={`Library${clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}`}
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" />
                    {!clipboardIconOnly && (
                      <span>Library{clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-copy-btn"
                    onClick={() => onSetClipboardMode('select_copy', clip.selectionShape)}
                    title="Select new area to copy [Ctrl+C]"
                    aria-label="Copy"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Copy</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-cut-btn"
                    onClick={() => onSetClipboardMode('select_cut', clip.selectionShape)}
                    title="Select new area to cut [Ctrl+X]"
                    aria-label="Cut"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <Scissors className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Cut</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-deconstruct-btn"
                    onClick={() => onSetClipboardMode('select_deconstruct', clip.selectionShape)}
                    title="Select area to deconstruct buildings, trees, or ground items [Alt+D]"
                    aria-label="Deconstruct"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0 text-[#f87171]" />
                    {!clipboardIconOnly && <span>Deconstruct</span>}
                  </button>

                  {onSetBeltPlannerMode && (
                    <button
                      type="button"
                      data-testid="capytorio-belt-planner-btn"
                      aria-pressed={snap.beltPlanner?.mode !== 'off'}
                      onClick={() =>
                        onSetBeltPlannerMode(
                          snap.beltPlanner?.mode && snap.beltPlanner.mode !== 'off'
                            ? 'off'
                            : 'route'
                        )
                      }
                      title="Intelligent Belt Planner — Route Start->End, Optimize Ghosts, Cleanup/Fix [Alt+B]"
                      aria-label="Belt Planner"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        snap.beltPlanner?.mode && snap.beltPlanner.mode !== 'off'
                          ? 'bg-[#2563eb] hover:bg-[#3b82f6] border border-[#93c5fd] text-white font-bold'
                          : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <Route className="w-3.5 h-3.5 shrink-0 text-[#60a5fa]" />
                      {!clipboardIconOnly && <span>Belt Plan</span>}
                    </button>
                  )}

                  {clip.canUndoCut && (
                    <button
                      type="button"
                      data-testid="capytorio-clip-undo-btn"
                      onClick={onUndoCut}
                      title="Restore cut buildings to original tiles"
                      aria-label="Restore"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                    >
                      <Undo2 className="w-3.5 h-3.5 shrink-0" />
                      {!clipboardIconOnly && <span>Restore</span>}
                    </button>
                  )}
                </>
              ) : (
                <>
                  {/* Copy vs Cut vs Deconstruct toggle */}
                  <button
                    type="button"
                    data-testid="capytorio-clip-copy-btn"
                    onClick={() => onSetClipboardMode('select_copy', clip.selectionShape)}
                    title="Copy buildings [Ctrl+C]"
                    aria-label="Copy"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.toolState === 'select_copy' ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Copy</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-cut-btn"
                    onClick={() => onSetClipboardMode('select_cut', clip.selectionShape)}
                    title="Cut & move buildings [Ctrl+X]"
                    aria-label="Cut"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.toolState === 'select_cut'
                        ? 'bg-[#b44b1e] hover:bg-[#c85624] border border-[#f59d6d] border-b-[#5a220a] border-r-[#5a220a] text-[#fff3eb] font-bold'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <Scissors className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Cut</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-deconstruct-btn"
                    onClick={() => onSetClipboardMode('select_deconstruct', clip.selectionShape)}
                    title="Deconstruct buildings, trees, or ground items [Alt+D]"
                    aria-label="Deconstruct"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.toolState === 'select_deconstruct'
                        ? 'bg-[#991b1b] hover:bg-[#b91c1c] border border-[#f87171] border-b-[#450a0a] border-r-[#450a0a] text-[#fef2f2] font-bold'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Deconstruct</span>}
                  </button>

                  {clip.toolState === 'select_deconstruct' && onSetDeconstructFilters && (
                    <>
                      {!clipboardIconOnly && (
                        <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        data-testid="capytorio-deconstruct-buildings-toggle"
                        aria-pressed={clip.deconstructFilters.buildings}
                        onClick={() =>
                          onSetDeconstructFilters({ buildings: !clip.deconstructFilters.buildings })
                        }
                        title="Toggle deconstructing buildings (100% refunded)"
                        aria-label="Deconstruct buildings"
                        className={`h-6 px-1.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          clip.deconstructFilters.buildings
                            ? 'bg-[#7f1d1d] border border-[#f87171] text-[#fee2e2]'
                            : CAPYTORIO_BTN_IDLE
                        }`}
                      >
                        <Hammer className="w-3 h-3 shrink-0" />
                        <span>Bldgs</span>
                      </button>
                      <button
                        type="button"
                        data-testid="capytorio-deconstruct-trees-toggle"
                        aria-pressed={clip.deconstructFilters.trees}
                        onClick={() =>
                          onSetDeconstructFilters({ trees: !clip.deconstructFilters.trees })
                        }
                        title="Toggle mass chopping standing trees"
                        aria-label="Deconstruct trees"
                        className={`h-6 px-1.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          clip.deconstructFilters.trees
                            ? 'bg-[#14532d] border border-[#4ade80] text-[#dcfce7]'
                            : CAPYTORIO_BTN_IDLE
                        }`}
                      >
                        <Trees className="w-3 h-3 shrink-0" />
                        <span>Trees</span>
                      </button>
                      <button
                        type="button"
                        data-testid="capytorio-deconstruct-ground-items-toggle"
                        aria-pressed={clip.deconstructFilters.groundItems}
                        onClick={() =>
                          onSetDeconstructFilters({
                            groundItems: !clip.deconstructFilters.groundItems,
                          })
                        }
                        title="Toggle collecting fallen ground items (never takes items from belts)"
                        aria-label="Collect ground items"
                        className={`h-6 px-1.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          clip.deconstructFilters.groundItems
                            ? 'bg-[#713f12] border border-[#facc15] text-[#fef9c3]'
                            : CAPYTORIO_BTN_IDLE
                        }`}
                      >
                        <Package className="w-3 h-3 shrink-0" />
                        <span>Ground</span>
                      </button>
                    </>
                  )}

                  {!clipboardIconOnly && (
                    <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                  )}

                  {/* Square Box vs Freeform Lasso shape toggle */}
                  <button
                    type="button"
                    data-testid="capytorio-clip-box-btn"
                    onClick={() => onSetClipboardMode(clip.toolState, 'box')}
                    title="Square box drag selection"
                    aria-label="Box selection"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.selectionShape === 'box'
                        ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <rect x="1.5" y="1.5" width="9" height="9" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.5 1.5" />
                    </svg>
                    {!clipboardIconOnly && <span>Box</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-lasso-btn"
                    onClick={() => onSetClipboardMode(clip.toolState, 'lasso')}
                    title="Freeform lasso line selection"
                    aria-label="Lasso selection"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.selectionShape === 'lasso'
                        ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path
                        d="M2.5 8.5C2 4.5 5 2 8.5 2.5C11.5 3 12.5 5.8 11 8.5C9.5 11.2 5.5 11.8 3.5 10.2"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeDasharray="2.2 1.6"
                      />
                      <circle cx="3" cy="10.2" r="1.4" fill="currentColor" />
                    </svg>
                    {!clipboardIconOnly && <span>Lasso</span>}
                  </button>

                  {onToggleClipboardMoveMode && (
                    <button
                      type="button"
                      data-testid="capytorio-clip-move-btn"
                      aria-pressed={clipboardMoveMode}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleClipboardMoveMode();
                      }}
                      title="Move across factory before selecting [WASD / Right-Drag]"
                      aria-label="Move"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        clipboardMoveMode
                          ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                          : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <Move className="w-3.5 h-3.5 shrink-0" />
                      {!clipboardIconOnly && <span>Move</span>}
                    </button>
                  )}

                  {/* Paste remembered selection when not currently pasting */}
                  {clip.hasRememberedSelection && (
                    <>
                      {!clipboardIconOnly && (
                        <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        data-testid="capytorio-clip-paste-btn"
                        onClick={onActivateLastBlueprint}
                        title="Paste last copied/cut selection [Ctrl+V]"
                        aria-label="Paste"
                        className={`h-6 ${
                          clipboardIconOnly ? 'px-1.5' : 'px-2'
                        } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-[#7ce680]" />
                        {!clipboardIconOnly && <span>Paste</span>}
                      </button>
                    </>
                  )}

                  {clip.previewCount > 0 && (
                    <span className="text-[10px] font-mono tabular-nums text-[#38bdf8] font-semibold px-1 whitespace-nowrap">
                      {clipboardIconOnly ? clip.previewCount : `${clip.previewCount} sel`}
                    </span>
                  )}

                  {!clipboardIconOnly && (
                    <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                  )}

                  <button
                    type="button"
                    data-testid="capytorio-blueprint-library-btn"
                    onClick={() => setDrawerTab('blueprints')}
                    title="Open Blueprint Library (last 100 copied/cut selections) [B]"
                    aria-label={`Library${clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}`}
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" />
                    {!clipboardIconOnly && (
                      <span>Library{clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}</span>
                    )}
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              data-testid="capytorio-clip-cancel-btn"
              onClick={onClearClipboard}
              title="Cancel selection / paste [Esc]"
              aria-label="Cancel Cut/Copy/Paste"
              className={`h-6 w-6 rounded-[2px] flex items-center justify-center shrink-0 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* CONTEXTUAL PLACEMENT & TOUCH ACTION PILL (Build Drag · Rotate · Flip H/V · Copy/Paste Config) */}
      {drawerTab === 'none' &&
        snap.clipboard.toolState === 'off' &&
        !isAnatomyExplorerActive &&
        !isAnatomyCutawayActive &&
        (() => {
          const isSurfaceTileTool = normalizeCapytorioTileOverlayKind(snap.selectedTool) !== null;
          const isPlaceableBuildTool =
            snap.selectedTool !== 'none' &&
            snap.selectedTool !== 'mine' &&
            snap.selectedTool !== 'inspect' &&
            snap.selectedTool !== 'demolish' &&
            snap.selectedTool !== 'red_wire' &&
            snap.selectedTool !== 'green_wire' &&
            snap.selectedTool !== 'rail';
          const canFlipTool = canCapytorioToolFlip(snap.selectedTool);
          const isInserterTool = isCapytorioInserterToolId(snap.selectedTool);
          const hoveredDropTarget = activeInfoTarget?.machine ?? null;
          const hoveredBeltDir =
            hoveredDropTarget &&
            (hoveredDropTarget.type === 'belt' ||
              hoveredDropTarget.type === 'splitter' ||
              hoveredDropTarget.type === 'tunnel')
              ? hoveredDropTarget.dir
              : null;
          const placementLaneBadge = isInserterTool
            ? describeInserterDropLaneBadge(
                snap.selectedDir,
                hoveredBeltDir,
                Boolean(snap.selectedFlipped)
              )
            : null;
          const hasSettingsClipboard = Boolean(snap.entitySettingsClipboard);
          const showPill =
            isPlaceableBuildTool ||
            isSurfaceTileTool ||
            canFlipTool ||
            hasSettingsClipboard ||
            pasteConfigModeActive;
          if (!showPill) return null;
          return (
            <div
              data-testid="capytorio-touch-action-pill"
              onWheel={(e) => e.stopPropagation()}
              className={`fixed bottom-[calc(58px+var(--sab))] left-1/2 -translate-x-1/2 z-20 pointer-events-auto max-w-[calc(100vw-1rem-var(--sal)-var(--sar))] ${
                activeInfoTarget ? 'hidden sm:block' : ''
              }`}
            >
              <div
                className={`${CAPYTORIO_PANEL_FRAME} px-1.5 py-1 flex items-center gap-1 overflow-x-auto text-[10px] font-mono`}
              >
                {(isPlaceableBuildTool || isSurfaceTileTool) && onToggleTouchBuildDrag && (
                  <button
                    type="button"
                    data-testid="capytorio-touch-build-drag-btn"
                    aria-pressed={touchBuildDragEnabled}
                    onClick={onToggleTouchBuildDrag}
                    title={
                      touchBuildDragEnabled
                        ? 'Build Drag ON — drag finger to place building rows or paint tiles'
                        : 'Enable touch Build Drag (desktop left-drag always places rows/tiles)'
                    }
                    className={`h-6 px-2 rounded-[2px] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      touchBuildDragEnabled ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <Hammer className="w-3 h-3 shrink-0" />
                    <span>{isSurfaceTileTool ? 'Paint Drag' : 'Build Drag'}</span>
                  </button>
                )}

                {isPlaceableBuildTool && !isSurfaceTileTool && (
                  <button
                    type="button"
                    data-testid="capytorio-touch-rotate-btn"
                    onClick={() => onRotateDir(false)}
                    title="Rotate placement [R]"
                    className={`h-6 px-2 rounded-[2px] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    <span>Rotate</span>
                  </button>
                )}

                {canFlipTool && onFlipDir && (
                  <>
                    <button
                      type="button"
                      data-testid="capytorio-touch-flip-h-btn"
                      onClick={() => onFlipDir('horizontal')}
                      title="Flip horizontal [H]"
                      className={`h-6 px-2 rounded-[2px] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        snap.selectedFlipped ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <FlipHorizontal2 className="w-3 h-3 shrink-0" />
                      <span>Flip H</span>
                    </button>
                    <button
                      type="button"
                      data-testid="capytorio-touch-flip-v-btn"
                      onClick={() => onFlipDir('vertical')}
                      title="Flip vertical [V]"
                      className={`h-6 px-2 rounded-[2px] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                    >
                      <FlipVertical2 className="w-3 h-3 shrink-0" />
                      <span>Flip V</span>
                    </button>
                  </>
                )}

                {placementLaneBadge && (
                  <span
                    data-testid="capytorio-placement-inserter-lane-badge"
                    className="h-6 px-1.5 rounded-[2px] inline-flex items-center bg-[#15181e] border border-[#f4b054]/55 text-[#f4b054] font-semibold whitespace-nowrap shrink-0"
                  >
                    {placementLaneBadge}
                  </span>
                )}

                {hasSettingsClipboard && onTogglePasteConfigMode && (
                  <button
                    type="button"
                    data-testid="capytorio-touch-paste-config-btn"
                    aria-pressed={pasteConfigModeActive}
                    onClick={onTogglePasteConfigMode}
                    title={`Tap matching machines to paste ${snap.entitySettingsClipboard?.sourceLabel ?? 'copied config'} [Shift + LMB]`}
                    className={`h-6 px-2 rounded-[2px] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      pasteConfigModeActive ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <ClipboardPaste className="w-3 h-3 shrink-0" />
                    <span>
                      {pasteConfigModeActive
                        ? `Paste: ${snap.entitySettingsClipboard?.sourceLabel ?? 'Config'}`
                        : 'Paste Config'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}

      {/* SLIM BOTTOM FACTORIO QUICKBAR */}
      <CapytorioQuickbar
        snap={snap}
        drawerTab={drawerTab}
        setDrawerTab={setDrawerTab}
        toggleTab={toggleTab}
        recentSlots={recentSlots}
        dirLabel={dirLabel}
        onSelectTool={onSelectTool}
        onToggleInspectPipetteMode={onToggleInspectPipetteMode}
        onCycleInspectMode={onCycleInspectMode}
        onRotateDir={onRotateDir}
        onFlipDir={onFlipDir}
        onSetClipboardMode={onSetClipboardMode}
        onClearClipboard={onClearClipboard}
        onLaunchRocket={onLaunchRocket}
        onOpenPedia={(entryId) => onOpenPedia(entryId)}
        showSlotTooltip={showSlotTooltip}
        hideSlotTooltip={hideSlotTooltip}
      />

      {/* FACTORIO 2.0 PARAMETERIZED BLUEPRINT MODAL (lazy chunk feature-capytorio-blueprints) */}
      {snap.clipboard.toolState === 'paste' &&
        snap.clipboard.pendingParameters &&
        snap.clipboard.pendingParameters.length > 0 &&
        onApplyBlueprintParameters && (
          <Suspense fallback={null}>
            <LazyCapytorioBlueprintParamModal
              blueprintLabel={snap.clipboard.activeBlueprintLabel ?? 'Parameterized Blueprint'}
              parameters={snap.clipboard.pendingParameters}
              onApply={(vals) => onApplyBlueprintParameters(vals)}
              onCancel={() => onApplyBlueprintParameters({})}
            />
          </Suspense>
        )}

      {/* MILESTONE 5 POWER & PRODUCTION STATISTICS GRAPHS MODAL (lazy feature-capytorio-dag-graphs) */}
      {graphsOpen && getStatsHistorySnapshot && onCloseGraphs && (
        <Suspense fallback={null}>
          <LazyCapytorioGraphsModal
            activeSurfaceId={snap.remoteView?.viewedSurfaceId ?? activePlanetId}
            surfaces={listCapytorioSurfaces ? listCapytorioSurfaces() : []}
            getStatsSnapshot={getStatsHistorySnapshot}
            onClose={onCloseGraphs}
          />
        </Suspense>
      )}

      {/* FLOATING FACTORIO-STYLE ITEM / RECIPE HOVER TOOLTIP */}
      <CapytorioTooltip hoverTooltip={hoverTooltip} />
    </>
  );
});

export const CapytorioHud: React.FC<CapytorioHudProps> = React.memo(
  ({ snap, capytorioUiStore, ...rest }) => {
    const storeSnap = useCapytorioSnapshot(capytorioUiStore, snap ?? null);
    const resolvedSnap = snap ?? storeSnap;
    if (!resolvedSnap) return null;
    return <CapytorioHudInner {...rest} snap={resolvedSnap} />;
  }
);

