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
import { CapytorioCraftingQueueStrip } from './CapytorioCraftingQueueStrip';
import { CapytorioClipboardSubBar } from './CapytorioClipboardSubBar';
const LazyCapytorioMachineInspectorModal = React.lazy(() =>
  import('./CapytorioMachineInspectorModal').then((m) => ({
    default: m.CapytorioMachineInspectorModal,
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

type CapytorioHudInnerProps = Omit<CapytorioHudProps, 'snap'> & {
  snap: CapytorioUiSnapshot;
};

const CapytorioHudInner: React.FC<CapytorioHudInnerProps> = React.memo(({
  snap,
  capytorioUiStore,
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
  const invSearchInputRef = useRef<HTMLInputElement | null>(null);
  const craftSearchInputRef = useRef<HTMLInputElement | null>(null);
  const assemblerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const techSearchInputRef = useRef<HTMLInputElement | null>(null);
  const blueprintSearchInputRef = useRef<HTMLInputElement | null>(null);
  const inspectTapGuardRef = useRef<InspectOpenTapGuardState>({
    armed: false,
    openedAtMs: 0,
    hoverSuppressed: false,
  });
  const prevInspectDrawerTabRef = useRef<CapytorioDrawerTab>(drawerTab);
  const [hoverTooltip, setHoverTooltip] = useState<CapytorioHoverTooltipState | null>(null);
  const [victoryBannerDismissed, setVictoryBannerDismissed] = useState(false);

  useEffect(() => {
    setHoverTooltip(null);
  }, [drawerTab]);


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
  const dirLabel = DIR_LABELS[inspected ? inspected.dir : snap.selectedDir] ?? 'E';
  const inspectedTile = snap.inspectedTile;
  const clip = snap.clipboard;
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
  const recentSlots = snap.recentTools.slice(0, 10);

  useLayoutEffect(() => {
    const prevTab = prevInspectDrawerTabRef.current;
    prevInspectDrawerTabRef.current = drawerTab;
    if (drawerTab === 'inspect' && prevTab !== 'inspect') {
      inspectTapGuardRef.current = createInspectOpenTapGuard(Date.now());
    } else if (drawerTab !== 'inspect') {
      inspectTapGuardRef.current = disarmInspectOpenTapGuard(inspectTapGuardRef.current);
    }
  }, [drawerTab]);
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

          {/* MACHINE & UNIVERSAL ENTITY INSPECTOR WINDOW (Lazy slice-subscribed chunk) */}
          {drawerTab === 'inspect' && !inspectedTile?.train && (
            <Suspense fallback={null}>
              <LazyCapytorioMachineInspectorModal
                capytorioUiStore={capytorioUiStore}
                snap={snap}
                drawerTab={drawerTab}
                setDrawerTab={setDrawerTab}
                luaCatalogInfo={luaCatalogInfo}
                searchFocusNonce={searchFocusNonce}
                inspectTapGuardRef={inspectTapGuardRef}
                assemblerSearchInputRef={assemblerSearchInputRef}
                showSlotTooltip={showSlotTooltip}
                hideSlotTooltip={hideSlotTooltip}
                handlePlaceMoreBuilding={handlePlaceMoreBuilding}
                handleCraftMoreBuilding={handleCraftMoreBuilding}
                onOpenPedia={onOpenPedia}
                onSelectTool={onSelectTool}
                onMineTileAt={onMineTileAt}
                onMoveMachineAt={onMoveMachineAt}
                onCollectAllOutputs={onCollectAllOutputs}
                onFuelGenerator={onFuelGenerator}
                onInsertInputs={onInsertInputs}
                onTakeOutputs={onTakeOutputs}
                onTakeLandingPadItems={onTakeLandingPadItems}
                onDepositLandingPadItems={onDepositLandingPadItems}
                onTakeKennelItems={onTakeKennelItems}
                onDepositKennelItems={onDepositKennelItems}
                onRotateMachineAt={onRotateMachineAt}
                onFlipMachineAt={onFlipMachineAt}
                onSelectAssemblerRecipe={onSelectAssemblerRecipe}
                onCopyEntitySettings={onCopyEntitySettings}
                onPasteEntitySettings={onPasteEntitySettings}
                onSetSplitterConfig={onSetSplitterConfig}
                onSetInserterConfig={onSetInserterConfig}
                onSetChestSlotLimit={onSetChestSlotLimit}
                onDepositChestItem={onDepositChestItem}
                onWithdrawChestItem={onWithdrawChestItem}
                onFlushFluidAt={onFlushFluidAt}
                onSetPumpFilterAt={onSetPumpFilterAt}
                onInstallModule={onInstallModule}
                onRemoveModule={onRemoveModule}
                onSetRecipeQuality={onSetRecipeQuality}
                onSetMachineCircuitConfig={onSetMachineCircuitConfig}
                onTriggerDischargeDefense={onTriggerDischargeDefense}
                onRepairMachine={onRepairMachine}
                onRenameTrainStop={onRenameTrainStop}
                onSetTrainStopLimit={onSetTrainStopLimit}
                onUpdateTrainStopConfig={onUpdateTrainStopConfig}
                onEmbarkVehicle={onEmbarkVehicle}
                onSetVehicleAutoFire={onSetVehicleAutoFire}
                onClearCapytronWaypoints={onClearCapytronWaypoints}
                onAddVehicleEquipment={onAddVehicleEquipment}
                onRemoveVehicleEquipment={onRemoveVehicleEquipment}
              />
            </Suspense>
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

      {/* BOTTOM-LEFT REAL-TIME HAND-CRAFTING QUEUE STRIP (Slice-subscribed) */}
      <CapytorioCraftingQueueStrip
        capytorioUiStore={capytorioUiStore}
        snap={snap}
        onCancelCraftQueueItem={onCancelCraftQueueItem}
        showSlotTooltip={showSlotTooltip}
        hideSlotTooltip={hideSlotTooltip}
      />

      {/* CONTEXTUAL CUT / COPY / PASTE SUB-BAR (Slice-subscribed) */}
      <CapytorioClipboardSubBar
        capytorioUiStore={capytorioUiStore}
        snap={snap}
        visible={drawerTab === 'none'}
        clipboardMoveMode={clipboardMoveMode}
        onToggleClipboardMoveMode={onToggleClipboardMoveMode}
        onSetClipboardMode={onSetClipboardMode}
        onSetDeconstructFilters={onSetDeconstructFilters}
        onClearClipboard={onClearClipboard}
        onPlaceBlueprint={onPlaceBlueprint}
        onFlipBlueprintH={onFlipBlueprintH}
        onFlipBlueprintV={onFlipBlueprintV}
        onRotateDir={onRotateDir}
        onUndoCut={onUndoCut}
        onActivateLastBlueprint={onActivateLastBlueprint}
        onSetBeltPlannerMode={onSetBeltPlannerMode}
        onOpenBlueprintLibrary={() => setDrawerTab('blueprints')}
      />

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
    return <CapytorioHudInner {...rest} snap={resolvedSnap} capytorioUiStore={capytorioUiStore} />;
  }
);
