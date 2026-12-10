import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Crosshair,
  Flame,
  FlipHorizontal2,
  FlipVertical2,
  Hammer,
  Hand,
  Move,
  Package,
  Pickaxe,
  RotateCcw,
  Route,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  CAPYTORIO_CHEST_ITEMS_PER_SLOT,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  buildChestStorageSlots,
  formatCapytorioPowerMw,
  getCapytorioChestSlotCount,
  getCapytorioItemMeta,
  getCapytorioTurretAllowedAmmoIds,
  getCapytorioTurretAmmoSlotStackLimit,
  isCapytorioAmmoTurretVariant,
  resolveCapytorioItemShape,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../core/CapytorioData';
import type {
  CapytorioEntitySettingsClipboard,
  CapytorioInspectedMachineDetail,
  CapytorioInserterFilterMode,
  CapytorioInserterSpoilPriority,
  CapytorioSplitterPriority,
  CapytorioTileInspection,
} from '../sim/CapytorioFactoryEngine';
import { resolvePediaIdFromTileInspection } from '../core/CapytorioPediaResolver';
import { formatUfoAltitudeMeters } from '../../engine/UfoFlightSequence';
import { CapytorioCircuitConfigSection } from './CapytorioCircuitConfigSection';
import {
  CapytorioItemIcon,
  CapytorioMachineIcon,
  CapytorioSlotTile,
  CapytorioWorldIcon,
} from './CapytorioSlotIcon';
import { useLiveTelemetry, type LiveTelemetryStore } from '../../components/TelemetryReadout';

const UfoInlineAltitudeLive: React.FC<{ store: LiveTelemetryStore }> = React.memo(({ store }) => {
  const telemetry = useLiveTelemetry(store);
  if (telemetry.ufoFlightPhase === 'air_flight') {
    return (
      <span
        data-testid="ufo-altitude-readout"
        className="text-[#7dd3fc] font-semibold shrink-0 whitespace-nowrap"
      >
        · {formatUfoAltitudeMeters(telemetry.ufoAltitudeMeters ?? 0)}
      </span>
    );
  }
  if (typeof telemetry.viewAltitudeMeters !== 'number' || !Number.isFinite(telemetry.viewAltitudeMeters)) {
    return null;
  }
  return (
    <span
      data-testid="capytorio-view-altitude-readout"
      className="text-[#94a3b8] font-medium shrink-0 whitespace-nowrap"
      title="Current camera view altitude"
    >
      · {formatUfoAltitudeMeters(telemetry.viewAltitudeMeters)}
    </span>
  );
});

const UfoInlineAltitude: React.FC<{ store?: LiveTelemetryStore }> = React.memo(({ store }) => {
  if (!store) return null;
  return <UfoInlineAltitudeLive store={store} />;
});

const DIR_LABELS = ['N', 'E', 'S', 'W'] as const;

const FACTORIO_INFO_FRAME =
  'rounded-[2px] bg-[#1b1d22]/94 border border-[#4a4f5b] border-b-[#0e1014] border-r-[#0e1014] shadow-[0_6px_18px_rgba(0,0,0,0.62)]';

const FACTORIO_INFO_BTN =
  'bg-[#2b2e35] hover:bg-[#3a3f4a] border border-[#4a4f5b] border-b-[#121418] border-r-[#121418] text-[#e4e6eb]';

const FACTORIO_INFO_BTN_AMBER =
  'bg-[#e58926] hover:bg-[#ef9837] border border-[#f8c173] border-b-[#8b4f0f] border-r-[#8b4f0f] text-[#151618] font-bold';

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function getStatusDotClass(status: CapytorioInspectedMachineDetail['status']): string {
  switch (status) {
    case 'Working':
      return 'bg-[#5cd660]';
    case 'Full':
      return 'bg-[#f4b054]';
    case 'No Power':
    case 'No Fuel':
    case 'No Resource':
      return 'bg-[#e85d50]';
    case 'Idle':
    default:
      return 'bg-[#8e95a2]';
  }
}

function getStatusTextClass(status: CapytorioInspectedMachineDetail['status']): string {
  switch (status) {
    case 'Working':
      return 'text-[#7ce680]';
    case 'Full':
      return 'text-[#f4b054]';
    case 'No Power':
    case 'No Fuel':
    case 'No Resource':
      return 'text-[#f2857c]';
    case 'Idle':
    default:
      return 'text-[#b4bac6]';
  }
}

export interface CapytorioEntityInfoPanelProps {
  info: CapytorioTileInspection;
  isPinned: boolean;
  isTopBarVisible: boolean;
  telemetryStore?: LiveTelemetryStore;
  catalogVersion?: number;
  entitySettingsClipboard?: {
    sourceType: CapytorioEntitySettingsClipboard['sourceType'];
    sourceLabel: string;
  } | null;
  pasteConfigModeActive?: boolean;
  onTogglePasteConfigMode?: () => void;
  onSetInspectorCamOffsetZ?: (offsetMeters: number) => void;
  onClearPin: () => void;
  onOpenMachineModal: (gx: number, gz: number) => void;
  onMoveMachineAt?: (gx: number, gz: number) => void;
  onRotateMachineAt: (gx: number, gz: number) => void;
  onFlipMachineAt?: (gx: number, gz: number, axis?: 'horizontal' | 'vertical') => void;
  onDemolishMachineAt: (gx: number, gz: number) => void;
  onMineTileAt: (gx: number, gz: number) => void;
  onTakeOutputs: (gx: number, gz: number) => void;
  onCollectAllOutputs: () => void;
  onOpenPedia: (entryId: string, contextInfo: CapytorioTileInspection) => void;
  onCopyEntitySettings?: (gx: number, gz: number) => void;
  onPasteEntitySettings?: (gx: number, gz: number) => void;
  onSetSplitterConfig?: (
    gx: number,
    gz: number,
    config: {
      inputPriority?: CapytorioSplitterPriority;
      outputPriority?: CapytorioSplitterPriority;
      filterItem?: CapytorioItemId | null;
    }
  ) => void;
  onSetInserterConfig?: (
    gx: number,
    gz: number,
    config: {
      filterMode?: CapytorioInserterFilterMode;
      filters?: CapytorioItemId[];
      stackLimit?: number | null;
      spoilPriority?: CapytorioInserterSpoilPriority;
    }
  ) => void;
  onSetChestSlotLimit?: (gx: number, gz: number, slotLimit: number | null) => void;
  onSetMachineCircuitConfig?: (gx: number, gz: number, patch: Record<string, unknown>) => void;
  onDepositChestItem?: (gx: number, gz: number, itemId: CapytorioItemId, count?: number) => void;
  onWithdrawChestItem?: (gx: number, gz: number, itemId: CapytorioItemId, count?: number) => void;
  selectedTool?: string;
  pocketItems?: Partial<Record<CapytorioItemId, number>>;
  freeBuildMode?: boolean;
  onFlushFluidAt?: (gx: number, gz: number, boxIndex?: number) => void;
  onSetPumpFilterAt?: (gx: number, gz: number, fluidId: CapytorioFluidId | null) => void;
  onSetBeltNetworkScope?: (scope: 'connected' | 'all_map') => void;
  onSetBeltNetworkFilterItem?: (itemId: CapytorioItemId | null) => void;
  onSuggestOptimalBelts?: () => void;
  onStartBeltReroute?: () => void;
  onOpenBeltPlanner?: () => void;
  onJumpToBrokenBelt?: (gx: number, gz: number) => void;
  onTraceMachineBelts?: () => void;
  onToggleMoveMode?: () => void;
  buildingStockCount?: number;
  buildingQueuedCount?: number;
  buildingCanCraft?: boolean;
  buildingCostSummary?: string;
  buildingUnavailableReason?: string;
  onSelectBuildingToPlace?: () => void;
  onCraftBuilding?: () => void;
  onEmbarkVehicle?: (vehicleId: number) => void;
  onOpenTrainInspector?: (trainId: number, gx: number, gz: number) => void;
  spacePlatforms?: ReadonlyArray<{
    surfaceId: string;
    name: string;
    locationPlanetId: string;
    destinationPlanetId: string | null;
    inTransit: boolean;
    transitProgress01: number;
    velocityKmPerSec: number;
    solarPowerPct: number;
    foundationCount: number;
  }>;
  onLoadRocketSiloCargo?: (gx: number, gz: number, itemId: CapytorioItemId, count?: number) => void;
  onLaunchRocketSilo?: (gx: number, gz: number) => void;
  onSetRocketSiloAutoFulfill?: (gx: number, gz: number, enabled: boolean) => void;
  onSetRocketSiloTargetPlatform?: (gx: number, gz: number, platformId: string | null) => void;
  onSetOrbitalRequest?: (gx: number, gz: number, itemId: CapytorioItemId, minCount: number) => void;
  onSetSpacePlatformDestination?: (
    surfaceId: string,
    planetId:
      | 'capys_world'
      | 'lava_world'
      | 'swamp_world'
      | 'zappy_world'
      | 'penguin_world'
      | 'solar_system_edge'
      | 'booped_planet'
      | null
  ) => void;
}

export const CapytorioEntityInfoPanel: React.FC<CapytorioEntityInfoPanelProps> = React.memo(({
  info,
  isPinned,
  isTopBarVisible,
  telemetryStore,
  catalogVersion = 0,
  entitySettingsClipboard,
  pasteConfigModeActive = false,
  onTogglePasteConfigMode,
  onSetInspectorCamOffsetZ,
  onClearPin,
  onOpenMachineModal,
  onMoveMachineAt,
  onRotateMachineAt,
  onFlipMachineAt,
  onDemolishMachineAt,
  onMineTileAt,
  onTakeOutputs,
  onCollectAllOutputs,
  onOpenPedia,
  onCopyEntitySettings,
  onPasteEntitySettings,
  onSetSplitterConfig,
  onSetInserterConfig,
  onSetChestSlotLimit,
  onSetMachineCircuitConfig,
  onDepositChestItem,
  onWithdrawChestItem,
  selectedTool,
  pocketItems = {},
  freeBuildMode = false,
  onFlushFluidAt,
  onSetPumpFilterAt,
  onSetBeltNetworkScope,
  onSetBeltNetworkFilterItem,
  onSuggestOptimalBelts,
  onStartBeltReroute,
  onOpenBeltPlanner,
  onJumpToBrokenBelt,
  onTraceMachineBelts,
  onToggleMoveMode,
  buildingStockCount,
  buildingQueuedCount = 0,
  buildingCanCraft = false,
  buildingCostSummary,
  buildingUnavailableReason,
  onSelectBuildingToPlace,
  onCraftBuilding,
  onEmbarkVehicle,
  onOpenTrainInspector,
  spacePlatforms = [],
  onLoadRocketSiloCargo,
  onLaunchRocketSilo,
  onSetRocketSiloAutoFulfill,
  onSetRocketSiloTargetPlatform,
  onSetOrbitalRequest,
  onSetSpacePlatformDestination,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [chestPocketOpen, setChestPocketOpen] = useState<boolean>(false);
  const [chestMoveMode, setChestMoveMode] = useState<'1' | '10' | 'stack' | 'all'>('stack');
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsCompactViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const m = info.machine;

  // Smoothly pan the 3D camera target upward on <640px portrait screens while configuring a machine
  // so 3D fluid arrows and FFF-442 inserter drop-lane chevrons stay visible above the bottom sheet.
  useEffect(() => {
    if (!onSetInspectorCamOffsetZ) return;
    onSetInspectorCamOffsetZ(isCompactViewport && isExpanded && Boolean(m) ? 3.5 : 0);
    return () => {
      onSetInspectorCamOffsetZ(0);
    };
  }, [isCompactViewport, isExpanded, m, onSetInspectorCamOffsetZ]);

  const machineClipboardSourceType: CapytorioEntitySettingsClipboard['sourceType'] | null =
    !m
      ? null
      : m.type === 'assembler'
        ? 'assembler'
        : m.type === 'splitter'
          ? 'splitter'
          : m.type === 'inserter' && m.isFunctionalInserter !== false
            ? 'inserter'
            : m.variantItemId === 'pump'
              ? 'pump'
              : m.variantItemId === 'constant_combinator' ||
                  m.variantItemId === 'arithmetic_combinator' ||
                  m.variantItemId === 'decider_combinator' ||
                  m.variantItemId === 'selector_combinator'
                ? 'combinator'
                : m.type === 'chest' && m.isStorageChest !== false
                  ? 'chest'
                  : null;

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
      .filter((it) => !it.isFluid)
      .slice()
      .sort(
        (a, b) =>
          (order[a.category] ?? 9) - (order[b.category] ?? 9) ||
          a.name.localeCompare(b.name)
      );
  }, [catalogVersion]);

  const isBeltLike =
    m !== null && (m.type === 'belt' || m.type === 'splitter' || m.type === 'tunnel');
  const inputEntries = m
    ? Object.entries(m.inputBuffer).filter(([, qty]) => (qty ?? 0) > 0)
    : [];
  const outputEntries = m
    ? Object.entries(m.outputBuffer).filter(([, qty]) => (qty ?? 0) > 0)
    : [];
  const totalStored = outputEntries.reduce((sum, [, qty]) => sum + (qty ?? 0), 0);

  const renderIcon = (size: number) => {
    if (m) {
      return (
        <CapytorioMachineIcon
          machineType={m.type}
          variantItemId={m.variantItemId}
          color={hexToCss(m.colorHex)}
          size={size}
          className="shrink-0"
        />
      );
    }
    if (info.tree) {
      return <CapytorioWorldIcon kind="tree" size={size} className="shrink-0" />;
    }
    if (info.resource) {
      const meta = getCapytorioItemMeta(info.resource.id);
      const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
      return (
        <CapytorioItemIcon
          itemId={meta.id}
          shape={shape}
          color={meta.cssColor}
          size={size}
          className="shrink-0"
        />
      );
    }
    if (info.spilledItems.length > 0) {
      const firstMeta = getCapytorioItemMeta(info.spilledItems[0].item);
      const shape =
        firstMeta.shape ?? resolveCapytorioItemShape(firstMeta.id, firstMeta.category);
      return (
        <CapytorioItemIcon
          itemId={firstMeta.id}
          shape={shape}
          color={firstMeta.cssColor}
          size={size}
          className="shrink-0"
        />
      );
    }
    if (info.isBeacon) {
      return <CapytorioWorldIcon kind="beacon" size={size} className="shrink-0" />;
    }
    if (info.liquidKind) {
      const liquidColor =
        info.liquidKind === 'lava'
          ? '#ff5a1f'
          : info.liquidKind === 'heavy_oil'
            ? '#9a3b68'
            : info.liquidKind === 'ammonia'
              ? '#2b6cb0'
              : info.liquidKind === 'marsh'
                ? '#2d9d78'
                : '#38bdf8';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d="M8 1.6C8 1.6 3.1 7.1 3.1 10.3a4.9 4.9 0 0 0 9.8 0C12.9 7.1 8 1.6 8 1.6Z"
            fill={liquidColor}
            stroke="#151820"
            strokeWidth="1.2"
          />
        </svg>
      );
    }
    return <CapytorioWorldIcon kind="terrain" size={size} className="shrink-0" />;
  };

  // Concise readout + standard-size tactile quick-action row for collapsed mode
  const renderCompactSummary = () => {
    if (info.train) {
      const tr = info.train;
      const isAuto = tr.mode === 'automatic';
      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isAuto ? 'bg-[#5cd660]' : 'bg-[#f4b054]'
                }`}
                aria-hidden="true"
              />
              <span className={`font-semibold truncate ${isAuto ? 'text-[#7ce680]' : 'text-[#f4b054]'}`}>
                {isAuto ? 'Automatic' : 'Manual'} · {tr.cars.length}c
              </span>
            </div>
            <span className="text-[#9aa0ac] truncate capitalize">
              {tr.state.replace(/_/g, ' ')}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            <button
              type="button"
              data-testid="capytorio-info-open-btn"
              onClick={() =>
                onOpenTrainInspector
                  ? onOpenTrainInspector(tr.id, info.gx, info.gz)
                  : onOpenMachineModal(info.gx, info.gz)
              }
              title="Open Train Inspector (Schedule, Groups & Interrupts)"
              aria-label="Open Train Inspector"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    if (info.vehicle) {
      const veh = info.vehicle;
      const fuelTotal = Object.values(veh.fuelInventory).reduce<number>(
        (sum, qty) => sum + (qty ?? 0),
        0
      );
      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 min-w-0">
            <span className="text-[#7ce680] font-semibold truncate capitalize">
              {veh.kind} · {Math.abs(veh.speedMps).toFixed(1)}m/s
            </span>
            <span className="text-[#9aa0ac] shrink-0">
              {veh.kind === 'capytron' ? `WP ${veh.waypoints.length}` : `Fuel ${fuelTotal}`}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            <button
              type="button"
              data-testid="capytorio-vehicle-drive-btn"
              onClick={() => onEmbarkVehicle?.(veh.id)}
              title="Board and drive vehicle [Enter]"
              className={`h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center gap-1 shrink-0 whitespace-nowrap ${FACTORIO_INFO_BTN_AMBER}`}
            >
              <span>Drive [Enter]</span>
            </button>
            <button
              type="button"
              data-testid="capytorio-info-open-btn"
              onClick={() => onOpenMachineModal(info.gx, info.gz)}
              title="Open Vehicle Inspector (Fuel, Ammo, Trunk & Equipment Grid)"
              aria-label="Open Vehicle Inspector"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    if (info.trainStop) {
      const ts = info.trainStop;
      const tel = info.trainStopTelemetry;
      const effPrio = tel ? tel.effectivePriority : (ts.priority ?? 50);
      const effLim = tel ? tel.effectiveLimit : ts.trainLimit;
      const assigned = tel ? tel.assignedCount : 0;
      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 min-w-0">
            <span className="text-[#f4b054] font-semibold truncate">{ts.name}</span>
            <span className="text-[#9aa0ac] shrink-0">
              P{effPrio} · {assigned}/{effLim > 0 ? effLim : '∞'}
            </span>
          </div>
          {tel?.stoppedTrainId != null && (
            <div className="px-2 pb-1 text-[9px] text-[#7dd3fc]">
              Stopped Train T=#{tel.stoppedTrainId}
            </div>
          )}
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            <button
              type="button"
              data-testid="capytorio-info-open-btn"
              onClick={() => onOpenMachineModal(info.gx, info.gz)}
              title="Configure Train Stop Priority, Train Limit & Circuit Modes"
              aria-label="Configure Train Stop"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    if (info.railSignal) {
      const sig = info.railSignal;
      const sigDot =
        sig.color === 'green'
          ? 'bg-[#5cd660]'
          : sig.color === 'yellow'
            ? 'bg-[#facc15]'
            : sig.color === 'blue'
              ? 'bg-[#38bdf8]'
              : 'bg-[#e85d50]';
      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${sigDot}`} aria-hidden="true" />
              <span className="text-[#e6e8ec] font-semibold truncate">
                {sig.isChain ? 'Chain' : 'Block'} · {sig.elevated ? 'Elevated' : 'Ground'}
              </span>
            </div>
            <span className="text-[#9aa0ac] shrink-0">
              {sig.circuitClosed ? 'Circuit Closed' : sig.color.toUpperCase()}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            <button
              type="button"
              data-testid="capytorio-info-open-btn"
              onClick={() => onOpenMachineModal(info.gx, info.gz)}
              title="Inspect Rail Signal"
              aria-label="Inspect Rail Signal"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    if (m && isBeltLike) {
      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${getStatusDotClass(m.status)}`}
                aria-hidden="true"
              />
              <span
                data-testid="capytorio-info-belt-count"
                className={`font-bold ${
                  m.beltCapacity > 0 && m.beltItemCount >= m.beltCapacity
                    ? 'text-[#f4b054]'
                    : m.beltItemCount > 0
                      ? 'text-[#7ce680]'
                      : 'text-[#a3aab7]'
                }`}
              >
                {m.beltItemCount}/{m.beltCapacity}
              </span>
            </div>
            <span className="text-[#8e95a2] truncate">
              L{m.beltLeftLaneCount}·R{m.beltRightLaneCount}
            </span>
          </div>
          {m.beltNetwork && (
            <div
              data-testid="capytorio-info-belt-compact-net"
              className="flex items-center justify-between gap-1 px-2 py-0.5 border-t border-[#20242d] bg-[#13161d] text-[8.5px]"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center gap-0.5 text-[#86efac]" title="Producers (Green)">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] shrink-0" aria-hidden="true" />
                  <span>P{m.beltNetwork.producers}</span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[#fde68a]" title="Intermediaries (Amber)">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b] shrink-0" aria-hidden="true" />
                  <span>M{m.beltNetwork.intermediaries}</span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[#7dd3fc]" title="Consumers (Cyan)">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] shrink-0" aria-hidden="true" />
                  <span>C{m.beltNetwork.consumers}</span>
                </span>
              </div>
              {m.beltNetwork.brokenCount > 0 && m.beltNetwork.firstBrokenCoord && onJumpToBrokenBelt ? (
                <button
                  type="button"
                  data-testid="capytorio-info-belt-compact-broken-btn"
                  onClick={() =>
                    onJumpToBrokenBelt(
                      m.beltNetwork!.firstBrokenCoord!.gx,
                      m.beltNetwork!.firstBrokenCoord!.gz
                    )
                  }
                  title="Pan camera to first broken belt in this network"
                  className="px-1 py-0.25 rounded-[2px] bg-[#3b1518] hover:bg-[#5c1e24] border border-[#ef4444]/80 text-[#fca5a5] font-bold cursor-pointer shrink-0"
                >
                  {m.beltNetwork.brokenCount} !
                </button>
              ) : (
                <span className="text-[#64748b] shrink-0">
                  {m.beltNetwork.belts + m.beltNetwork.tunnels + m.beltNetwork.splitters}b
                </span>
              )}
            </div>
          )}
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            {(onStartBeltReroute || onOpenBeltPlanner) && (
              <button
                type="button"
                data-testid="capytorio-info-belt-plan-btn"
                onClick={() => (onStartBeltReroute ? onStartBeltReroute() : onOpenBeltPlanner?.())}
                title="Open Intelligent Belt Planner starting from this belt [Alt+B]"
                aria-label="Open Belt Planner"
                className="h-7 px-1.5 rounded-[2px] flex items-center justify-center gap-1 cursor-pointer shrink-0 bg-[#1e3a5f] hover:bg-[#2563eb] border border-[#60a5fa] text-[#dbeafe] text-[9px] font-semibold"
              >
                <Route className="w-3.5 h-3.5 shrink-0" />
                <span>Plan</span>
              </button>
            )}
            {m.beltNetwork && onToggleMoveMode && (
              <button
                type="button"
                data-testid="capytorio-info-move-mode-btn"
                aria-pressed={selectedTool === 'none'}
                onClick={onToggleMoveMode}
                title={
                  selectedTool === 'none'
                    ? 'Move mode active — drag or tap to roam without losing highlight. Tap to return to Inspect'
                    : 'Switch to Move mode (no tool active) to roam without inspecting new tiles'
                }
                aria-label="Toggle Move mode without changing inspection"
                className={`h-7 px-1.5 rounded-[2px] flex items-center justify-center gap-1 cursor-pointer shrink-0 text-[9px] font-semibold ${
                  selectedTool === 'none'
                    ? 'bg-[#047857] border border-[#6ee7b7] text-white'
                    : FACTORIO_INFO_BTN
                }`}
              >
                <Hand className="w-3.5 h-3.5 shrink-0" />
                <span>Move</span>
              </button>
            )}
            <button
              type="button"
              data-testid={
                m.type === 'splitter' ? 'capytorio-info-configure-btn' : 'capytorio-info-open-btn'
              }
              onClick={() => onOpenMachineModal(m.gx, m.gz)}
              title={
                m.type === 'splitter'
                  ? 'Configure Splitter Priority & Filter'
                  : 'Open full inspector'
              }
              aria-label={m.type === 'splitter' ? 'Configure Splitter' : 'Open full inspector'}
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
            {m.beltItemCount > 0 && (
              <button
                type="button"
                data-testid="capytorio-info-pickup-btn"
                onClick={() => onTakeOutputs(m.gx, m.gz)}
                title={`Pick up ${m.beltItemCount} belt item${m.beltItemCount === 1 ? '' : 's'} [E / F]`}
                aria-label="Pick up items from belt"
                className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
              >
                <Package className="w-3.5 h-3.5" />
              </button>
            )}
            {onMoveMachineAt && (
              <button
                type="button"
                data-testid="capytorio-info-move-btn"
                onClick={() => onMoveMachineAt(m.gx, m.gz)}
                title="Move building as ghost"
                aria-label="Move building"
                className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
              >
                <Move className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              data-testid="capytorio-info-rotate-btn"
              onClick={() => onRotateMachineAt(m.gx, m.gz)}
              title="Rotate [R]"
              aria-label="Rotate building"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="capytorio-info-delete-btn"
              onClick={() => onDemolishMachineAt(m.gx, m.gz)}
              title="Delete & refund [X]"
              aria-label="Delete building"
              className="w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 bg-[#3a1a1a] hover:bg-[#562424] border border-[#8e3a36] text-[#f7a8a3]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    if (m) {
      let compactStat: string = m.status;
      if (info.turret) {
        const t = info.turret;
        const supply =
          t.kind === 'laser_turret'
            ? t.powerOk
              ? 'Powered'
              : 'No Power'
            : t.kind === 'flamethrower_turret'
              ? `${Math.round(t.fluidAmount)} oil`
              : `${t.ammoCount} ammo`;
        compactStat = `${supply} · ${t.rangeTiles}t · Shoo ${t.shooCount}`;
      } else if (m.isElectricPole) {
        const satPct = info.electricNetwork ? Math.round(info.electricNetwork.satisfaction01 * 100) : 0;
        compactStat = `${m.poleSupplyArea ?? '5×5'} · ${satPct}%`;
      } else if (m.type === 'boiler') {
        compactStat = m.fuelTimer > 0 ? `Burn ${m.fuelTimer.toFixed(1)}s` : 'No Fuel';
      } else if (m.type === 'generator') {
        if (m.variantItemId === 'accumulator') {
          compactStat = `${(m.accumulatorEnergyMj ?? 0).toFixed(1)}/${(m.accumulatorCapacityMj ?? 5).toFixed(0)} MJ`;
        } else if (
          (m.variantItemId === 'steam_engine' || m.variantItemId === 'steam_turbine') &&
          m.hasSteamConnection
        ) {
          compactStat =
            m.powerSupplyMw > 0.001 ? formatCapytorioPowerMw(m.powerSupplyMw) : 'No Steam';
        } else {
          compactStat =
            m.isFuelGenerator === false || m.fuelTimer > 0
              ? formatCapytorioPowerMw(m.powerSupplyMw)
              : 'No Fuel';
        }
      } else if (m.type === 'inserter' && m.isFunctionalInserter !== false) {
        compactStat = m.holdingItem
          ? getCapytorioItemMeta(m.holdingItem).shortName
          : m.inserterReach === 2
            ? '2-Tile'
            : m.status;
      } else if (m.variantItemId === 'pipe_to_ground') {
        compactStat = m.undergroundPipePartner
          ? `Linked ${m.undergroundPipePartner.spanTiles}t ${DIR_LABELS[m.undergroundPipePartner.dir]}`
          : 'Unpaired';
      } else if (m.type === 'chest' && m.isStorageChest !== false) {
        const cap =
          m.chestCapacityItems ??
          getCapytorioChestSlotCount(m.variantItemId) * CAPYTORIO_CHEST_ITEMS_PER_SLOT;
        compactStat = `${totalStored}/${cap}`;
      } else if (m.status === 'Working') {
        compactStat = `${Math.round(m.craftProgress * 100)}%`;
      }

      const compactDrillRes = m.type === 'drill' ? info.drillResources ?? null : null;
      const compactPrimaryOre = compactDrillRes?.expectedResources[0] ?? null;
      const compactOreShortCount = compactDrillRes
        ? compactDrillRes.totalRemaining >= 1_000_000
          ? `${(compactDrillRes.totalRemaining / 1_000_000).toFixed(1)}M`
          : compactDrillRes.totalRemaining >= 10_000
            ? `${(compactDrillRes.totalRemaining / 1_000).toFixed(1)}k`
            : compactDrillRes.totalRemaining.toLocaleString()
        : null;

      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 min-w-0">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${getStatusDotClass(m.status)}`}
                aria-hidden="true"
              />
              <span className={`font-semibold truncate ${getStatusTextClass(m.status)}`}>
                {compactStat}
              </span>
            </span>
            {compactDrillRes && (
              <span
                data-testid="capytorio-info-drill-ore"
                title={
                  compactPrimaryOre
                    ? `Ore underneath (${compactDrillRes.areaWidth}×${compactDrillRes.areaHeight}): ${compactDrillRes.expectedResources
                        .map((e) => `${e.name} ${e.remaining.toLocaleString()}`)
                        .join(', ')}`
                    : `Ore underneath (${compactDrillRes.areaWidth}×${compactDrillRes.areaHeight}): Depleted`
                }
                className={`inline-flex items-center gap-1 shrink-0 font-bold ${
                  compactDrillRes.totalRemaining > 0 ? 'text-[#f4b054]' : 'text-[#fca5a5]'
                }`}
              >
                {compactPrimaryOre && (
                  <CapytorioItemIcon
                    itemId={compactPrimaryOre.id}
                    shape={
                      getCapytorioItemMeta(compactPrimaryOre.id).shape ??
                      resolveCapytorioItemShape(
                        compactPrimaryOre.id,
                        getCapytorioItemMeta(compactPrimaryOre.id).category
                      )
                    }
                    color={compactPrimaryOre.cssColor}
                    size={11}
                  />
                )}
                <span>{compactDrillRes.totalRemaining > 0 ? compactOreShortCount : 'Empty'}</span>
              </span>
            )}
          </div>
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            {m.canTraceBelts && onTraceMachineBelts && (
              <button
                type="button"
                data-testid="capytorio-info-trace-belts-btn"
                aria-pressed={Boolean(m.beltNetwork)}
                onClick={onTraceMachineBelts}
                title="Highlight input & output belt networks connected to this machine (Producers Green, Intermediaries Amber, Consumers Cyan)"
                aria-label="Trace connected belts"
                className={`h-7 px-1.5 rounded-[2px] flex items-center justify-center gap-1 cursor-pointer shrink-0 text-[9px] font-semibold ${
                  m.beltNetwork
                    ? 'bg-[#2563eb] border border-[#93c5fd] text-white'
                    : 'bg-[#1e3a5f] hover:bg-[#2563eb] border border-[#60a5fa] text-[#dbeafe]'
                }`}
              >
                <Route className="w-3.5 h-3.5 shrink-0" />
                <span>Belts</span>
              </button>
            )}
            {m.beltNetwork && onToggleMoveMode && (
              <button
                type="button"
                data-testid="capytorio-info-move-mode-btn"
                aria-pressed={selectedTool === 'none'}
                onClick={onToggleMoveMode}
                title={
                  selectedTool === 'none'
                    ? 'Move mode active — drag or tap to roam without losing highlight. Tap to return to Inspect'
                    : 'Switch to Move mode (no tool active) to roam without inspecting new tiles'
                }
                aria-label="Toggle Move mode without changing inspection"
                className={`h-7 px-1.5 rounded-[2px] flex items-center justify-center gap-1 cursor-pointer shrink-0 text-[9px] font-semibold ${
                  selectedTool === 'none'
                    ? 'bg-[#047857] border border-[#6ee7b7] text-white'
                    : FACTORIO_INFO_BTN
                }`}
              >
                <Hand className="w-3.5 h-3.5 shrink-0" />
                <span>Move</span>
              </button>
            )}
            <button
              type="button"
              data-testid="capytorio-info-open-btn"
              onClick={() => onOpenMachineModal(m.gx, m.gz)}
              title="Open machine controls"
              aria-label="Open machine controls"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
            {onMoveMachineAt && (
              <button
                type="button"
                data-testid="capytorio-info-move-btn"
                onClick={() => onMoveMachineAt(m.gx, m.gz)}
                title="Move building as ghost"
                aria-label="Move building"
                className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
              >
                <Move className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              data-testid="capytorio-info-rotate-btn"
              onClick={() => onRotateMachineAt(m.gx, m.gz)}
              title="Rotate [R]"
              aria-label="Rotate building"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            {m.canFlip && onFlipMachineAt && (
              <button
                type="button"
                data-testid="capytorio-info-flip-btn"
                onClick={() => onFlipMachineAt(m.gx, m.gz)}
                title={`Flip output side (${m.flipped ? 'Right' : 'Left'}) [H]`}
                aria-label="Flip output side"
                className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${
                  m.flipped ? FACTORIO_INFO_BTN_AMBER : FACTORIO_INFO_BTN
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              data-testid="capytorio-info-delete-btn"
              onClick={() => onDemolishMachineAt(m.gx, m.gz)}
              title="Delete & refund [X]"
              aria-label="Delete building"
              className="w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 bg-[#3a1a1a] hover:bg-[#562424] border border-[#8e3a36] text-[#f7a8a3]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    if (info.kennel) {
      const k = info.kennel;
      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 min-w-0">
            <span className={k.sleeping ? 'text-[#7dd3fc] font-semibold' : 'text-[#f4b054] font-semibold'}>
              {k.sleeping ? 'Cozy Sleeping' : `${k.activeDogIds.length} Active Pup${k.activeDogIds.length === 1 ? '' : 's'}`}
            </span>
            <span className="text-[#9aa0ac] shrink-0">
              {k.cooldownSec > 0.5 ? `Nap ${Math.ceil(k.cooldownSec)}s` : 'Permanent'}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            <button
              type="button"
              data-testid="capytorio-info-open-btn"
              onClick={() => onOpenMachineModal(info.gx, info.gz)}
              title="Inspect Sausage Dog Kennel"
              aria-label="Inspect Sausage Dog Kennel"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    if (info.resource) {
      return (
        <div className="flex items-center justify-between gap-1.5 px-1.5 py-1 border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <span
            data-testid="capytorio-info-resource-amount"
            className="font-bold text-[#f4b054] truncate"
          >
            {info.resource.remaining.toLocaleString()}
          </span>
          {info.resource.handMinable !== false ? (
            <button
              type="button"
              data-testid="capytorio-info-mine-btn"
              onClick={() => onMineTileAt(info.gx, info.gz)}
              title={`Mine +${info.resource.harvestAmount} [E]`}
              className={`h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center gap-1 shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
            >
              <Pickaxe className="w-3.5 h-3.5 shrink-0" />
              <span>+{info.resource.harvestAmount}</span>
            </button>
          ) : (
            <span
              data-testid="capytorio-info-mine-blocked"
              className="text-[9px] text-[#9fb3c8] truncate max-w-[170px]"
              title={info.resource.blockReason ?? 'Requires a Pumpjack or Mining drill'}
            >
              {info.resource.blockReason ?? 'Use drill / Pumpjack'}
            </span>
          )}
        </div>
      );
    }

    if (info.tree) {
      return (
        <div className="flex items-center justify-between gap-1.5 px-1.5 py-1 border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <span className="text-[#ffe4b5] truncate">+{info.tree.yieldCount} Wood</span>
          <button
            type="button"
            data-testid="capytorio-info-chop-btn"
            onClick={() => onMineTileAt(info.gx, info.gz)}
            title={`Chop tree (+${info.tree.yieldCount}) [E]`}
            className={`h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center gap-1 shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
          >
            <Hammer className="w-3.5 h-3.5 shrink-0" />
            <span>Chop</span>
          </button>
        </div>
      );
    }

    if (info.spilledTotalCount > 0) {
      return (
        <div className="flex items-center justify-between gap-1.5 px-1.5 py-1 border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <span className="text-[#f4b054] font-bold truncate">
            {info.spilledTotalCount} on floor
          </span>
          <button
            type="button"
            data-testid="capytorio-info-collect-btn"
            onClick={onCollectAllOutputs}
            title="Collect spilled items"
            className={`h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center gap-1 shrink-0 ${FACTORIO_INFO_BTN_AMBER}`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>Get</span>
          </button>
        </div>
      );
    }

    if (!m && info.landingPad) {
      return (
        <div className="border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] leading-tight">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1">
            <span className="text-[#38bdf8] font-bold truncate">
              {info.landingPad.powerSupplyMw.toFixed(0)}MW · Box {info.landingPad.storedTotal}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1 px-1.5 py-1 border-t border-[#242730] bg-[#16181d]">
            {info.landingPad.storedTotal > 0 && (
              <button
                type="button"
                data-testid="capytorio-info-take-pad-btn"
                onClick={() => onTakeOutputs(info.gx, info.gz)}
                title="Take all starter items from Landing Pad chest [E]"
                className={`h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
              >
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span>Take</span>
              </button>
            )}
            <button
              type="button"
              data-testid="capytorio-info-open-pad-btn"
              onClick={() => onOpenMachineModal(info.gx, info.gz)}
              title="Open Landing Pad Storage Chest"
              className={`h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center ${FACTORIO_INFO_BTN}`}
            >
              <span>Open</span>
            </button>
          </div>
        </div>
      );
    }

    const isWaterTile =
      info.subtitle.includes('Water') || info.subtitle.includes('Unbuildable');
    const bareTerrainBadge = info.isBeacon
      ? 'Landing Pad'
      : (info.terrainBadge ?? (isWaterTile ? 'Water' : 'Buildable'));
    return (
      <div className="flex items-center justify-between gap-1 px-2 py-1 border-t border-[#2c303a] font-mono tabular-nums text-[9.5px] text-[#9aa0ac] leading-tight">
        <span className="flex items-center gap-1 shrink-0 whitespace-nowrap">
          <span data-testid="capytorio-info-coords">
            ({info.gx},{info.gz})
          </span>
          <UfoInlineAltitude store={telemetryStore} />
        </span>
        <span data-testid="capytorio-info-terrain-badge" className="truncate text-right">
          {bareTerrainBadge}
        </span>
      </div>
    );
  };

  const hasNonTerrainCompactDetails = Boolean(
    m ||
      info.train ||
      info.vehicle ||
      info.trainStop ||
      info.railSignal ||
      info.kennel ||
      info.resource ||
      info.tree ||
      info.spilledTotalCount > 0 ||
      info.landingPad
  );

  return (
    <aside
      data-testid="capytorio-entity-info-panel"
      data-expanded={isExpanded ? 'true' : 'false'}
      aria-label="Factorio Entity Info Window"
      onWheel={(e) => e.stopPropagation()}
      className={`fixed z-30 pointer-events-auto text-[#e6e8ec] select-none transition-[width] duration-150 right-[calc(0.5rem+var(--sar))] max-w-[calc(100vw-1rem-var(--sal)-var(--sar))] ${
        isTopBarVisible ? 'top-[calc(88px+var(--sat))]' : 'top-[calc(44px+var(--sat))]'
      } ${
        isExpanded
          ? 'w-[min(calc(100vw-1rem-var(--sal)-var(--sar)),17.5rem)] sm:w-72'
          : 'w-[216px] sm:w-60'
      }`}
    >
      <div className={`${FACTORIO_INFO_FRAME} overflow-hidden`}>
        {/* Header Bar (Click anywhere on title to expand/collapse) */}
        <div className="px-1.5 py-1 bg-[#292c34] flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? 'Collapse info window' : 'Expand for full details'}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            {renderIcon(15)}
            <span
              data-testid="capytorio-info-title"
              className="text-[10.5px] font-bold tracking-tight text-[#f4b054] truncate leading-none"
            >
              {info.title}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="capytorio-info-pedia-btn"
              onClick={() => onOpenPedia(resolvePediaIdFromTileInspection(info), info)}
              title="Open in Capypedia [Alt + Left-Click]"
              aria-label="Open in Capypedia"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer ${FACTORIO_INFO_BTN}`}
            >
              <BookOpen className="w-3.5 h-3.5 text-[#f4b054]" />
            </button>

            <button
              type="button"
              data-testid="capytorio-info-expand-btn"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? 'Collapse info' : 'Expand info'}
              title={isExpanded ? 'Show less' : 'Show more details'}
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer ${FACTORIO_INFO_BTN}`}
            >
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {isPinned && (
              <button
                type="button"
                data-testid="capytorio-info-clear-btn"
                onClick={onClearPin}
                title="Clear selection"
                aria-label="Clear selection"
                className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer ${FACTORIO_INFO_BTN}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Contextual Header Quick Controls for Inspected Machines (Touch + Desktop parity) */}
        {m && (
          <div
            data-testid="capytorio-info-header-controls"
            className="px-1.5 py-1 bg-[#20232a] border-t border-[#121317] flex flex-wrap items-center gap-1 text-[9px] font-mono"
          >
            <button
              type="button"
              data-testid="capytorio-info-header-rotate-btn"
              onClick={() => onRotateMachineAt(m.gx, m.gz)}
              title="Rotate building [R]"
              aria-label="Rotate building"
              className={`h-6 px-1.5 rounded-[2px] cursor-pointer flex items-center gap-0.5 shrink-0 ${FACTORIO_INFO_BTN}`}
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Rotate</span>
            </button>
            {m.canFlip && onFlipMachineAt && (
              <>
                <button
                  type="button"
                  data-testid="capytorio-info-header-flip-h-btn"
                  onClick={() => onFlipMachineAt(m.gx, m.gz, 'horizontal')}
                  title="Flip horizontal [H]"
                  aria-label="Flip Horizontal"
                  className={`h-6 px-1.5 rounded-[2px] cursor-pointer flex items-center gap-0.5 shrink-0 ${
                    m.flipped ? FACTORIO_INFO_BTN_AMBER : FACTORIO_INFO_BTN
                  }`}
                >
                  <FlipHorizontal2 className="w-3 h-3 shrink-0" />
                  <span>Flip H</span>
                </button>
                <button
                  type="button"
                  data-testid="capytorio-info-header-flip-v-btn"
                  onClick={() => onFlipMachineAt(m.gx, m.gz, 'vertical')}
                  title="Flip vertical [V]"
                  aria-label="Flip Vertical"
                  className={`h-6 px-1.5 rounded-[2px] cursor-pointer flex items-center gap-0.5 shrink-0 ${FACTORIO_INFO_BTN}`}
                >
                  <FlipVertical2 className="w-3 h-3 shrink-0" />
                  <span>Flip V</span>
                </button>
              </>
            )}
            {m.inserterDropLaneLabel && (
              <span
                data-testid="capytorio-info-inserter-lane-badge"
                className="h-6 px-1.5 rounded-[2px] inline-flex items-center bg-[#15181e] border border-[#f4b054]/50 text-[#f4b054] font-semibold whitespace-nowrap shrink-0"
              >
                {m.inserterDropLaneLabel}
              </span>
            )}
            {machineClipboardSourceType && onCopyEntitySettings && onPasteEntitySettings && (
              <>
                <button
                  type="button"
                  data-testid="capytorio-info-header-copy-config-btn"
                  onClick={() => onCopyEntitySettings(m.gx, m.gz)}
                  title="Copy machine settings [Shift + Right-Click]"
                  className={`h-6 px-1.5 rounded-[2px] cursor-pointer flex items-center gap-0.5 shrink-0 ${FACTORIO_INFO_BTN}`}
                >
                  <Copy className="w-3 h-3 shrink-0" />
                  <span>Copy Config</span>
                </button>
                <button
                  type="button"
                  data-testid="capytorio-info-header-paste-config-btn"
                  disabled={!entitySettingsClipboard}
                  onClick={() => {
                    if (entitySettingsClipboard?.sourceType === machineClipboardSourceType) {
                      onPasteEntitySettings(m.gx, m.gz);
                    } else if (onTogglePasteConfigMode) {
                      onTogglePasteConfigMode();
                    }
                  }}
                  title={
                    entitySettingsClipboard?.sourceType === machineClipboardSourceType
                      ? `Paste ${entitySettingsClipboard.sourceLabel} onto this building [Shift + Left-Click]`
                      : entitySettingsClipboard
                        ? `Tap-paste ${entitySettingsClipboard.sourceLabel} onto matching buildings`
                        : 'Copy settings from a building first'
                  }
                  className={`h-6 px-1.5 rounded-[2px] flex items-center gap-0.5 shrink-0 ${
                    pasteConfigModeActive ||
                    entitySettingsClipboard?.sourceType === machineClipboardSourceType
                      ? `cursor-pointer ${FACTORIO_INFO_BTN_AMBER}`
                      : entitySettingsClipboard
                        ? `cursor-pointer ${FACTORIO_INFO_BTN}`
                        : 'opacity-45 cursor-not-allowed bg-[#1f2228] border border-[#343842] text-[#7a818f]'
                  }`}
                >
                  <ClipboardPaste className="w-3 h-3 shrink-0" />
                  <span>Paste Config</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* COLLAPSED: Live tile coordinates + compact summary */}
        {!isExpanded && hasNonTerrainCompactDetails && (
          <div className="px-2 py-0.5 bg-[#15171b] border-t border-[#282b33] flex items-center justify-between gap-1 font-mono tabular-nums text-[9px] text-[#9aa0ac] leading-tight">
            <span className="flex items-center gap-1 shrink-0 whitespace-nowrap">
              <span data-testid="capytorio-info-coords" className="shrink-0 whitespace-nowrap">
                ({info.gx},{info.gz})
              </span>
              <UfoInlineAltitude store={telemetryStore} />
            </span>
            <span className="truncate text-right">
              {info.landingPad
                ? `Base · ${info.landingPad.powerSupplyMw.toFixed(0)}MW`
                : info.isBeacon
                  ? 'Landing Pad'
                  : info.subtitle}
            </span>
          </div>
        )}
        {!isExpanded && renderCompactSummary()}

        {/* EXPANDED: Scrollable high-density Factorio details with standard tactile controls */}
        {isExpanded && (
          <div
            onWheel={(e) => e.stopPropagation()}
            className="border-t border-[#121317] divide-y divide-[#282b33] text-[9.5px] leading-tight max-h-[44dvh] sm:max-h-[calc(100dvh-140px-var(--sat)-var(--sab))] overflow-y-auto overscroll-contain touch-pan-y"
          >
            {/* Coords & Category */}
            <div className="px-1.5 py-0.5 bg-[#15171b] flex items-center justify-between gap-1.5 font-mono tabular-nums text-[8.5px] text-[#9aa0ac]">
              <span className="flex items-center gap-1 shrink-0 whitespace-nowrap">
                <span data-testid="capytorio-info-coords" className="shrink-0 whitespace-nowrap">
                  ({info.gx},{info.gz})
                </span>
                <UfoInlineAltitude store={telemetryStore} />
              </span>
              <span className="truncate text-right">{info.subtitle}</span>
            </div>

            {/* Milestone 2 Expanded Readouts (Train, Vehicle, Train Stop, Rail Signal, Turret, Kennel) */}
            {info.train && (
              <div className="px-1.5 py-1.5 bg-[#14161a] space-y-1 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-[#f4b054]">
                  <span className="font-semibold">{info.train.name}</span>
                  <span>{info.train.mode === 'automatic' ? 'Automatic' : 'Manual'}</span>
                </div>
                <div className="flex items-center justify-between text-[#c4c9d4]">
                  <span>{info.train.cars.length} rolling stock</span>
                  <span>{Math.abs(info.train.speedMps).toFixed(1)} m/s</span>
                </div>
                <div className="text-[#9aa0ac]">
                  Stops: {info.train.schedule.stops.length} · Interrupts:{' '}
                  {info.train.schedule.interrupts.length}
                </div>
              </div>
            )}

            {info.vehicle && (
              <div className="px-1.5 py-1.5 bg-[#14161a] space-y-1 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-[#7ce680]">
                  <span className="font-semibold capitalize">{info.vehicle.kind}</span>
                  <span>Auto-Fire: {info.vehicle.autoFireEnabled ? 'ON' : 'OFF'}</span>
                </div>
                <div className="flex items-center justify-between text-[#c4c9d4]">
                  <span>
                    Trunk:{' '}
                    {Object.values(info.vehicle.trunkInventory).reduce<number>(
                      (s, q) => s + (q ?? 0),
                      0
                    )}
                  </span>
                  {info.vehicle.equipmentGridWidth > 0 && (
                    <span className="text-[#7dd3fc]">
                      Grid {info.vehicle.equipmentGridWidth}×{info.vehicle.equipmentGridHeight} (
                      {info.vehicle.equipmentModules.length})
                    </span>
                  )}
                </div>
                {info.vehicle.kind === 'capytron' && (
                  <div className="text-[#9aa0ac]">
                    Remote Waypoints: {info.vehicle.waypoints.length}
                  </div>
                )}
              </div>
            )}

            {info.trainStop && (
              <div className="px-1.5 py-1.5 bg-[#14161a] space-y-0.5 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-[#f4b054]">
                  <span className="font-semibold truncate">{info.trainStop.name}</span>
                  <span>
                    P{info.trainStopTelemetry?.effectivePriority ?? info.trainStop.priority ?? 50} ·{' '}
                    {info.trainStopTelemetry?.assignedCount ?? 0}/
                    {(info.trainStopTelemetry?.effectiveLimit ?? info.trainStop.trainLimit) > 0
                      ? (info.trainStopTelemetry?.effectiveLimit ?? info.trainStop.trainLimit)
                      : '∞'}
                  </span>
                </div>
                {info.trainStopTelemetry?.stoppedTrainId != null && (
                  <div className="text-[#7dd3fc]">
                    Stopped Train (T): #{info.trainStopTelemetry.stoppedTrainId}
                  </div>
                )}
              </div>
            )}

            {info.railSignal && (
              <div className="px-1.5 py-1.5 bg-[#14161a] space-y-0.5 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-[#e6e8ec]">
                  <span>
                    {info.railSignal.isChain ? 'Chain Signal' : 'Rail Signal'} (
                    {info.railSignal.elevated ? 'Elevated' : 'Ground'})
                  </span>
                  <span className="uppercase text-[#f4b054]">{info.railSignal.color}</span>
                </div>
                {info.railSignal.circuitClosed && (
                  <div className="text-[#f87171]">Closed by circuit network</div>
                )}
              </div>
            )}

            {info.turret && (() => {
              const t = info.turret;
              const isAmmoTurret = isCapytorioAmmoTurretVariant(t.kind);
              const allowedAmmoIds = isAmmoTurret ? getCapytorioTurretAllowedAmmoIds(t.kind) : [];
              const defaultAmmoId = allowedAmmoIds[allowedAmmoIds.length - 1] ?? 'firearm_magazine';
              const slotMax =
                t.ammoStackSize ||
                (isAmmoTurret ? getCapytorioTurretAmmoSlotStackLimit(t.kind, t.ammoItem ?? defaultAmmoId) : 0);
              return (
                <div className="px-1.5 py-1.5 bg-[#14161a] space-y-1 font-mono tabular-nums text-[9px]">
                  <div className="flex items-center justify-between text-[#f4b054]">
                    <span>
                      Range {t.minRangeTiles > 0 ? `${t.minRangeTiles}–${t.rangeTiles}t` : `${t.rangeTiles}t`}
                    </span>
                    <span>Dogs Shooed: {t.shooCount}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[#c4c9d4]">
                    <span className="truncate">
                      {t.kind === 'laser_turret' || t.kind === 'tesla_turret'
                        ? t.powerOk
                          ? 'Electric power connected'
                          : 'Needs electric pole power'
                        : t.kind === 'flamethrower_turret'
                          ? `Oil: ${Math.round(t.fluidAmount)}/${t.fluidBufferCapacity || 100} (${t.fluidId ?? 'none'})`
                          : `Ammo: ${t.ammoCount}/${slotMax} (${t.ammoItem ? getCapytorioItemMeta(t.ammoItem).shortName : 'empty'})`}
                    </span>
                    {isAmmoTurret && (
                      <span className="text-[#f4b054] shrink-0">
                        {t.ammoCount > 0 ? '1' : '0'}/{t.inventorySize || 1} slot
                      </span>
                    )}
                  </div>
                  {isAmmoTurret && m && (onDepositChestItem || onWithdrawChestItem) && (
                    <div
                      data-testid="capytorio-info-turret-ammo-slot"
                      className="pt-1 border-t border-[#282b33] flex flex-wrap items-center gap-1"
                    >
                      {t.ammoItem && t.ammoCount > 0 && onWithdrawChestItem && (
                        <button
                          type="button"
                          data-testid="capytorio-info-turret-take-ammo"
                          onClick={() => onWithdrawChestItem(m.gx, m.gz, t.ammoItem!, 99999)}
                          className="h-6 px-1.5 rounded-[2px] text-[8.5px] font-semibold bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/75 text-[#86ef92] cursor-pointer"
                        >
                          ← Take Ammo ({t.ammoCount})
                        </button>
                      )}
                      {onDepositChestItem &&
                        [...allowedAmmoIds].reverse().map((ammoId) => {
                          const have = pocketItems[ammoId] ?? 0;
                          const slotOccupiedByOther = Boolean(
                            t.ammoItem && t.ammoCount > 0 && t.ammoItem !== ammoId
                          );
                          const stackMax = getCapytorioTurretAmmoSlotStackLimit(t.kind, ammoId);
                          const slotRoom = Math.max(
                            0,
                            stackMax - (t.ammoItem === ammoId ? t.ammoCount : 0)
                          );
                          const isFull = slotRoom <= 0;
                          const canLoad =
                            !slotOccupiedByOther && !isFull && (freeBuildMode || have > 0);
                          if (!canLoad && have <= 0) return null;
                          const ammoMeta = getCapytorioItemMeta(ammoId);
                          const loadQty =
                            have > 0 ? Math.min(have, slotRoom) : Math.min(10, slotRoom);
                          return (
                            <button
                              key={ammoId}
                              type="button"
                              data-testid={`capytorio-info-turret-load-${ammoId}`}
                              disabled={!canLoad}
                              onClick={() => onDepositChestItem(m.gx, m.gz, ammoId, loadQty)}
                              title={
                                slotOccupiedByOther
                                  ? 'Slot 1 holds another ammo type — take existing ammo first'
                                  : `Load ${ammoMeta.name} into turret ammo slot`
                              }
                              className={`h-6 px-1.5 rounded-[2px] text-[8.5px] font-semibold border ${
                                canLoad
                                  ? 'cursor-pointer bg-[#2a2318] hover:bg-[#3a2f1d] border-[#e58926]/75 text-[#ffd58a]'
                                  : 'opacity-45 cursor-not-allowed bg-[#16181d] border-[#2b2e35] text-[#6d7380]'
                              }`}
                            >
                              +{loadQty} {ammoMeta.shortName}
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              );
            })()}

            {info.kennel && (
              <div className="px-1.5 py-1.5 bg-[#14161a] space-y-0.5 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-[#f4b054]">
                  <span>{info.kennel.sleeping ? 'Cozy Sleeping' : 'Active Kennel'}</span>
                  <span>{info.kennel.activeDogIds.length} active</span>
                </div>
                <div className="text-[#9aa0ac]">
                  Permanent meadow den · Cooldown {Math.ceil(info.kennel.cooldownSec)}s
                </div>
              </div>
            )}

            {/* Machine Status & Power */}
            {m && (
              <div className="px-1.5 py-1 flex items-center justify-between gap-1 font-mono tabular-nums">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${getStatusDotClass(m.status)}`}
                    aria-hidden="true"
                  />
                  <span className={`font-semibold truncate ${getStatusTextClass(m.status)}`}>
                    {m.status}
                  </span>
                </div>
                <span className="text-[#a3aab7] shrink-0 text-[9px]">
                  {m.width}×{m.height} · {DIR_LABELS[m.dir] ?? 'E'}
                  {m.isElectricPole
                    ? ` · ${m.poleSupplyArea ?? '5×5'}`
                    : m.type === 'boiler'
                      ? ' · 1.8 MW'
                    : m.type === 'generator'
                      ? m.variantItemId === 'accumulator'
                        ? ` · ${(m.accumulatorEnergyMj ?? 0).toFixed(1)}MJ`
                        : ` · ${formatCapytorioPowerMw(m.powerSupplyMw)}`
                      : m.powerDemandMw > 0
                        ? ` · ${formatCapytorioPowerMw(m.powerDemandMw)}`
                        : ''}
                </span>
              </div>
            )}

            {/* Living Bio-World Beehive Honey, Meadow Harmony & Quality Queen Bees */}
            {m?.bioHiveInfo && (
              <div className="px-1.5 py-1 bg-[#1b1812] border-y border-amber-500/25 space-y-1 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-amber-200">
                  <span>Honey Tank</span>
                  <span className="font-bold">
                    {m.bioHiveInfo.honeyLevel} / {m.bioHiveInfo.honeyCapacity}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400"
                    style={{
                      width: `${Math.min(100, Math.round((m.bioHiveInfo.honeyLevel / Math.max(1, m.bioHiveInfo.honeyCapacity)) * 100))}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[8.5px] text-emerald-300">
                  <span>Harmony +{m.bioHiveInfo.harmonyBonusPct}% ({m.bioHiveInfo.nearbyBloomingTrees} trees)</span>
                  <span className="text-yellow-300">Queens: {m.bioHiveInfo.queenCount}</span>
                </div>
              </div>
            )}

            {/* Living Bio-World Dog Worker Stamina, Length, Treat Buff & Quarry Depth */}
            {m?.bioDogWorkerInfo && (
              <div className="px-1.5 py-1 bg-[#141a16] border-y border-emerald-500/25 space-y-1 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-emerald-200">
                  <span>
                    Dog Worker ({m.bioDogWorkerInfo.bodySegments} seg · {m.bioDogWorkerInfo.dogQuality})
                  </span>
                  <span className="font-bold">
                    {Math.round(m.bioDogWorkerInfo.stamina01 * 100)}% stamina
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400"
                    style={{
                      width: `${Math.min(100, Math.round(m.bioDogWorkerInfo.stamina01 * 100))}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[8.5px] text-amber-200">
                  <span>
                    {m.bioDogWorkerInfo.honeyGlazeSec > 0
                      ? `Honey Glaze +40% (${m.bioDogWorkerInfo.honeyGlazeSec}s)`
                      : 'Tip: Feed Honey or [Space] Belly Rub'}
                  </span>
                  {m.bioDogWorkerInfo.isMiner && (
                    <span className="text-sky-300">
                      Depth {Math.round(m.bioDogWorkerInfo.excavationDepth01 * 100)}%
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Electric Pole Network Compact Summary */}
            {m && m.isElectricPole && info.electricNetwork && (
              <div className="px-1.5 py-1 bg-[#14161a] space-y-1 font-mono tabular-nums text-[9px]">
                <div className="flex items-center justify-between text-[#c4c9d4]">
                  <span>Net #{info.electricNetwork.networkId}</span>
                  <span className="text-[#7dd3fc]">
                    {m.poleSupplyArea ?? '5×5'} · {m.poleWireReach ?? 7.5}m wire
                  </span>
                </div>
                <div className="flex items-center justify-between text-[8.5px]">
                  <span className="text-[#9aa0ac]">Satisfaction</span>
                  <span
                    className={
                      info.electricNetwork.satisfaction01 >= 0.99
                        ? 'text-[#7ce680] font-bold'
                        : info.electricNetwork.satisfaction01 >= 0.5
                          ? 'text-[#f4b054] font-bold'
                          : 'text-[#fca5a5] font-bold'
                    }
                  >
                    {Math.round(info.electricNetwork.satisfaction01 * 100)}% (
                    {formatCapytorioPowerMw(info.electricNetwork.totalDemandMw)}/
                    {formatCapytorioPowerMw(info.electricNetwork.maxCapacityMw)})
                  </span>
                </div>
                <div className="h-1 w-full bg-[#0b0d10] overflow-hidden">
                  <div
                    className={
                      info.electricNetwork.satisfaction01 >= 0.99
                        ? 'h-full bg-[#45b649]'
                        : info.electricNetwork.satisfaction01 >= 0.5
                          ? 'h-full bg-[#e58926]'
                          : 'h-full bg-[#ef4444]'
                    }
                    style={{ width: `${Math.round(info.electricNetwork.satisfaction01 * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Belt Item Count & Lanes */}
            {m && isBeltLike && (
              <div className="px-1.5 py-1 bg-[#14161a] space-y-1">
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="text-[#9aa0ac] text-[9px]">Items on belt</span>
                  <span
                    data-testid="capytorio-info-belt-count"
                    className={`font-bold ${
                      m.beltCapacity > 0 && m.beltItemCount >= m.beltCapacity
                        ? 'text-[#f4b054]'
                        : m.beltItemCount > 0
                          ? 'text-[#7ce680]'
                          : 'text-[#8e95a2]'
                    }`}
                  >
                    {m.beltItemCount} / {m.beltCapacity}
                  </span>
                </div>

                <div className="h-1 w-full bg-[#0b0d10] overflow-hidden">
                  <div
                    className={
                      m.beltCapacity > 0 && m.beltItemCount >= m.beltCapacity
                        ? 'h-full bg-[#e58926]'
                        : 'h-full bg-[#45b649]'
                    }
                    style={{
                      width: `${
                        m.beltCapacity > 0
                          ? Math.min(100, Math.round((m.beltItemCount / m.beltCapacity) * 100))
                          : 0
                      }%`,
                    }}
                  />
                </div>

                <div
                  data-testid="capytorio-info-belt-lanes"
                  className="flex items-center justify-between text-[8.5px] font-mono tabular-nums text-[#9aa0ac]"
                >
                  <span>
                    L {m.beltLeftLaneCount}/{m.beltLeftLaneCapacity} · R {m.beltRightLaneCount}/
                    {m.beltRightLaneCapacity}
                  </span>
                  <span>{m.beltSpeedItemsPerSec}/s</span>
                </div>

                {m.beltItemsByType.length > 0 && (
                  <div className="pt-0.5 border-t border-[#242730] space-y-0.5">
                    {m.beltItemsByType.slice(0, 4).map((entry) => {
                      const meta = getCapytorioItemMeta(entry.item);
                      const shape =
                        meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                      return (
                        <div
                          key={entry.item}
                          className="flex items-center justify-between gap-1 text-[9px]"
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            <CapytorioItemIcon
                              itemId={meta.id}
                              shape={shape}
                              color={meta.cssColor}
                              size={12}
                              className="shrink-0"
                            />
                            <span className="text-[#dce0e8] truncate">{meta.shortName}</span>
                          </div>
                          <span className="font-mono font-bold tabular-nums text-[#f4b054] shrink-0">
                            ×{entry.count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Splitter Priority & Output Filter Controls */}
                {m.type === 'splitter' && onSetSplitterConfig && (
                  <div className="pt-1 border-t border-[#242730] space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] font-mono text-[#9aa0ac]">In Prio</span>
                      <div className="flex items-center gap-1">
                        {(['left', 'none', 'right'] as const).map((prio) => (
                          <button
                            key={prio}
                            type="button"
                            data-testid={`capytorio-splitter-in-${prio}`}
                            onClick={() =>
                              onSetSplitterConfig(m.gx, m.gz, { inputPriority: prio })
                            }
                            className={`h-7 min-w-7 px-2 rounded-[2px] text-[9.5px] font-mono cursor-pointer flex items-center justify-center ${
                              (m.splitterInputPriority ?? 'none') === prio
                                ? FACTORIO_INFO_BTN_AMBER
                                : FACTORIO_INFO_BTN
                            }`}
                          >
                            {prio === 'left' ? 'L' : prio === 'right' ? 'R' : '='}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] font-mono text-[#9aa0ac]">Out Prio</span>
                      <div className="flex items-center gap-1">
                        {(['left', 'none', 'right'] as const).map((prio) => (
                          <button
                            key={prio}
                            type="button"
                            data-testid={`capytorio-splitter-out-${prio}`}
                            onClick={() =>
                              onSetSplitterConfig(m.gx, m.gz, { outputPriority: prio })
                            }
                            className={`h-7 min-w-7 px-2 rounded-[2px] text-[9.5px] font-mono cursor-pointer flex items-center justify-center ${
                              (m.splitterOutputPriority ?? 'none') === prio
                                ? FACTORIO_INFO_BTN_AMBER
                                : FACTORIO_INFO_BTN
                            }`}
                          >
                            {prio === 'left' ? 'L' : prio === 'right' ? 'R' : '='}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <select
                        data-testid="capytorio-splitter-filter-select"
                        value={m.splitterFilterItem ?? ''}
                        onChange={(e) =>
                          onSetSplitterConfig(m.gx, m.gz, {
                            filterItem: e.target.value ? e.target.value : null,
                          })
                        }
                        aria-label="Splitter output filter"
                        className="flex-1 min-w-0 h-7 px-1.5 rounded-[2px] bg-[#0f1115] border border-[#4a4f5b] text-[9.5px] text-[#e6e8ec] font-mono"
                      >
                        <option value="">Filter: None</option>
                        {filterableItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                      {m.splitterFilterItem && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetSplitterConfig(m.gx, m.gz, { filterItem: null })
                          }
                          title="Clear filter"
                          aria-label="Clear filter"
                          className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* End belt-only lane telemetry */}
              </div>
            )}

            {/* Non-Belt Machine quick Trace Belts trigger (before tracing) */}
            {m && !isBeltLike && m.canTraceBelts && !m.beltNetwork && onTraceMachineBelts && (
              <div className="px-1.5 py-1 bg-[#14161a] border-b border-[#242730]">
                <button
                  type="button"
                  data-testid="capytorio-info-expanded-trace-belts-btn"
                  onClick={onTraceMachineBelts}
                  title="Trace & highlight belts connected to this machine (Producers Green, Intermediaries Amber, Consumers Cyan)"
                  className="w-full h-7 px-2 rounded-[2px] text-[9px] font-semibold cursor-pointer flex items-center justify-center gap-1.5 bg-[#1e3a5f] hover:bg-[#2563eb] border border-[#60a5fa] text-[#dbeafe]"
                >
                  <Route className="w-3.5 h-3.5 shrink-0" />
                  <span>Trace Connected Belts</span>
                </button>
              </div>
            )}

            {/* Intelligent Belt Network Inspector & Planner Quick-Actions (for Belts & Traced Machines) */}
            {m && m.beltNetwork && (
              <div
                data-testid="capytorio-info-belt-network"
                className="px-1.5 py-1.5 bg-[#13161d] border-b border-[#242730] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1 text-[9px] font-mono">
                  <span className="text-[#93c5fd] font-semibold">
                    Belt Net ({m.beltNetwork.belts + m.beltNetwork.tunnels + m.beltNetwork.splitters})
                  </span>
                  <div className="flex items-center gap-1">
                    {onToggleMoveMode && (
                      <button
                        type="button"
                        data-testid="capytorio-info-move-mode-btn"
                        aria-pressed={selectedTool === 'none'}
                        onClick={onToggleMoveMode}
                        title={
                          selectedTool === 'none'
                            ? 'Move mode active — drag or tap to roam without losing highlight. Tap to return to Inspect'
                            : 'Switch to Move mode (no tool active) to roam & tap-to-walk without changing inspection'
                        }
                        className={`h-6 px-1.5 rounded-[2px] text-[8.5px] font-mono cursor-pointer inline-flex items-center gap-1 ${
                          selectedTool === 'none'
                            ? 'bg-[#047857] border border-[#6ee7b7] text-white font-bold'
                            : FACTORIO_INFO_BTN
                        }`}
                      >
                        <Hand className="w-3 h-3 shrink-0" />
                        <span>Move</span>
                      </button>
                    )}
                    {onSetBeltNetworkScope && (
                      <button
                        type="button"
                        data-testid="capytorio-belt-net-scope-btn"
                        aria-pressed={m.beltNetwork.scope === 'all_map'}
                        onClick={() =>
                          onSetBeltNetworkScope(
                            m.beltNetwork?.scope === 'all_map' ? 'connected' : 'all_map'
                          )
                        }
                        title="Toggle between this connected belt network and all belts on the map carrying the same item(s)"
                        className={`h-6 px-1.5 rounded-[2px] text-[8.5px] font-mono cursor-pointer ${
                          m.beltNetwork.scope === 'all_map'
                            ? 'bg-[#1d4ed8] border border-[#93c5fd] text-white font-bold'
                            : FACTORIO_INFO_BTN
                        }`}
                      >
                        {m.beltNetwork.scope === 'all_map' ? 'All Map' : 'This Net'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline 3D Color Legend + Producer / Intermediary / Consumer Role Counters */}
                <div className="flex flex-wrap items-center gap-1 text-[8.5px] font-mono tabular-nums">
                  <span
                    title="Green in 3D: Producers feeding this belt network (mines / suppliers)"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#132a1b] border border-[#22c55e]/60 text-[#86efac]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] shrink-0" aria-hidden="true" />
                    <span>Prod {m.beltNetwork.producers}</span>
                  </span>
                  <span
                    title="Amber in 3D: Intermediaries processing items along this chain (smelters / assemblers)"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#2c200e] border border-[#f59e0b]/60 text-[#fde68a]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b] shrink-0" aria-hidden="true" />
                    <span>Mid {m.beltNetwork.intermediaries}</span>
                  </span>
                  <span
                    title="Cyan in 3D: Consumers receiving from this belt network (labs / storage / boilers)"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#0f2536] border border-[#38bdf8]/60 text-[#7dd3fc]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] shrink-0" aria-hidden="true" />
                    <span>Cons {m.beltNetwork.consumers}</span>
                  </span>
                  {m.beltNetwork.brokenCount > 0 &&
                    (m.beltNetwork.firstBrokenCoord && onJumpToBrokenBelt ? (
                      <button
                        type="button"
                        data-testid="capytorio-belt-net-jump-broken-btn"
                        onClick={() =>
                          onJumpToBrokenBelt(
                            m.beltNetwork!.firstBrokenCoord!.gx,
                            m.beltNetwork!.firstBrokenCoord!.gz
                          )
                        }
                        title="Pan camera straight to the first broken belt in this network"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#361316] hover:bg-[#5c1e24] border border-[#ef4444]/80 text-[#fca5a5] font-bold cursor-pointer"
                      >
                        <Crosshair className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>{m.beltNetwork.brokenCount} Broken</span>
                      </button>
                    ) : (
                      <span
                        title="Misoriented or broken belt segments detected in this network"
                        className="px-1.5 py-0.5 rounded-[2px] bg-[#361316] border border-[#ef4444]/70 text-[#fca5a5] font-bold"
                      >
                        {m.beltNetwork.brokenCount} Broken
                      </span>
                    ))}
                </div>

                {/* Dual-lane / multi-item filter pills */}
                {m.beltNetwork.detectedItems.length > 1 && onSetBeltNetworkFilterItem && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      data-testid="capytorio-belt-net-item-all"
                      aria-pressed={m.beltNetwork.filterItemId === null}
                      onClick={() => onSetBeltNetworkFilterItem(null)}
                      className={`h-6 px-1.5 rounded-[2px] text-[8.5px] font-mono cursor-pointer ${
                        m.beltNetwork.filterItemId === null
                          ? FACTORIO_INFO_BTN_AMBER
                          : FACTORIO_INFO_BTN
                      }`}
                    >
                      All
                    </button>
                    {m.beltNetwork.detectedItems.slice(0, 4).map((itemId) => {
                      const iMeta = getCapytorioItemMeta(itemId);
                      const active = m.beltNetwork?.filterItemId === itemId;
                      return (
                        <button
                          key={itemId}
                          type="button"
                          data-testid={`capytorio-belt-net-item-${itemId}`}
                          aria-pressed={active}
                          onClick={() =>
                            onSetBeltNetworkFilterItem(active ? null : itemId)
                          }
                          className={`h-6 px-1.5 rounded-[2px] text-[8.5px] font-mono cursor-pointer truncate max-w-[96px] ${
                            active ? FACTORIO_INFO_BTN_AMBER : FACTORIO_INFO_BTN
                          }`}
                        >
                          {iMeta.shortName}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Quick Planner Actions */}
                {(onSuggestOptimalBelts || onStartBeltReroute) && (
                  <div className="flex items-center gap-1 pt-0.5">
                    {onSuggestOptimalBelts && (
                      <button
                        type="button"
                        data-testid="capytorio-belt-net-suggest-btn"
                        onClick={onSuggestOptimalBelts}
                        title="Show optional suggested ghosts for cleaner / repaired belt paths"
                        className={`flex-1 h-7 px-2 rounded-[2px] text-[9px] font-semibold cursor-pointer flex items-center justify-center gap-1 ${
                          m.beltNetwork.brokenCount > 0
                            ? FACTORIO_INFO_BTN_AMBER
                            : FACTORIO_INFO_BTN
                        }`}
                      >
                        <span>
                          {m.beltNetwork.brokenCount > 0 ? 'Fix / Optimize' : 'Suggest Ghosts'}
                        </span>
                      </button>
                    )}
                    {onStartBeltReroute && (
                      <button
                        type="button"
                        data-testid="capytorio-belt-net-reroute-btn"
                        onClick={onStartBeltReroute}
                        title="Open Belt Planner Route mode starting from this belt"
                        className={`flex-1 h-7 px-2 rounded-[2px] text-[9px] font-semibold cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN}`}
                      >
                        <span>Re-route</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Non-Belt Machine Telemetry */}
            {m && !isBeltLike && (
              <div className="px-1.5 py-1 bg-[#14161a] space-y-1">
                {(m.type === 'furnace' ||
                  m.type === 'assembler' ||
                  m.type === 'drill' ||
                  m.type === 'lab' ||
                  m.type === 'boiler' ||
                  m.type === 'generator') && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between font-mono tabular-nums text-[8.5px] text-[#c4c9d4]">
                      <span className="truncate">
                        {m.type === 'boiler'
                          ? m.fuelTimer > 0
                            ? `Burn ${m.fuelTimer.toFixed(1)}s`
                            : 'Needs fuel'
                          : m.type === 'generator'
                          ? m.variantItemId === 'accumulator'
                            ? 'Charge'
                            : m.isFuelGenerator === false
                              ? 'Fuel-Free'
                              : m.fuelTimer > 0
                                ? `Burn ${m.fuelTimer.toFixed(1)}s`
                                : 'Needs fuel'
                          : m.recipeName ?? m.type}
                      </span>
                      <span className="shrink-0">
                        {m.type === 'boiler'
                          ? '1.8 MW'
                          : m.type === 'generator'
                          ? m.variantItemId === 'accumulator'
                            ? `${(m.accumulatorEnergyMj ?? 0).toFixed(1)}/${(m.accumulatorCapacityMj ?? 5).toFixed(0)} MJ`
                            : formatCapytorioPowerMw(m.powerSupplyMw)
                          : `${Math.round(m.craftProgress * 100)}%`}
                      </span>
                    </div>
                    <div className="h-1 w-full bg-[#0b0d10] overflow-hidden">
                      <div
                        className={
                          m.variantItemId === 'accumulator'
                            ? 'h-full bg-[#38bdf8]'
                            : m.type === 'boiler' || m.type === 'generator'
                              ? 'h-full bg-[#e58926]'
                              : 'h-full bg-[#45b649]'
                        }
                        style={{
                          width: `${
                            m.type === 'boiler'
                              ? Math.min(100, Math.round((m.fuelTimer / 14) * 100))
                              : m.type === 'generator'
                              ? m.variantItemId === 'accumulator'
                                ? Math.min(
                                    100,
                                    Math.round(
                                      ((m.accumulatorEnergyMj ?? 0) /
                                        Math.max(0.1, m.accumulatorCapacityMj ?? 5)) *
                                        100
                                    )
                                  )
                                : m.variantItemId === 'nuclear_reactor'
                                  ? Math.min(100, Math.round((m.fuelTimer / 200) * 100))
                                  : m.isFuelGenerator === false
                                    ? 100
                                    : Math.min(100, Math.round((m.fuelTimer / 14) * 100))
                              : Math.round(m.craftProgress * 100)
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Thermal Heat Network Readout (Nuclear Reactor / Heat Pipe / Heat Exchanger / Heating Tower) */}
                {typeof m.temperatureC === 'number' && (
                  <div
                    data-testid="capytorio-info-heat"
                    className="pt-1 border-t border-[#242730] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono tabular-nums">
                      <span className="text-[#fb923c] font-semibold">
                        Heat
                        {typeof m.heatOutputMw === 'number' && m.heatOutputMw > 0
                          ? ` · ${Math.round(m.heatOutputMw)}MW`
                          : ''}
                      </span>
                      <span className="text-[#fde68a]">
                        {Math.round(m.temperatureC)}°C / 1000°C
                        {typeof m.heatNeighborBonus === 'number' && m.heatNeighborBonus > 0
                          ? ` · +${Math.round(m.heatNeighborBonus * 100)}%`
                          : typeof m.heatLinkedReactors === 'number' && m.heatLinkedReactors > 0
                            ? ` · ${m.heatLinkedReactors} linked`
                            : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#0b0d10] border border-[#2c303a] overflow-hidden">
                      <div
                        className="h-full transition-[width] duration-150"
                        style={{
                          width: `${Math.max(0, Math.min(100, Math.round(((m.temperatureC - 15) / 985) * 100)))}%`,
                          backgroundColor: m.temperatureC >= 500 ? '#f97316' : '#b45309',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Power Switch / Programmable Speaker / Display Panel Status */}
                {(m.variantItemId === 'power_switch' ||
                  m.variantItemId === 'programmable_speaker' ||
                  m.variantItemId === 'display_panel') && (
                  <div
                    data-testid="capytorio-info-circuit-device"
                    className="pt-1 border-t border-[#242730] flex items-center justify-between gap-1 text-[8.5px] font-mono"
                  >
                    {m.variantItemId === 'power_switch' && (() => {
                      const effClosed = m.powerSwitchClosed !== false && m.circuitEnabled !== false;
                      const statusText = effClosed
                        ? 'CLOSED (ON)'
                        : m.powerSwitchClosed !== false && m.circuitEnabled === false
                          ? 'OPEN (CIRCUIT)'
                          : 'OPEN (OFF)';
                      return (
                        <>
                          <span className="text-[#9aa0ac]">Breaker</span>
                          <span
                            className={
                              effClosed ? 'text-[#4ade80] font-bold' : 'text-[#f87171] font-bold'
                            }
                          >
                            {statusText}
                          </span>
                        </>
                      );
                    })()}
                    {m.variantItemId === 'programmable_speaker' && (
                      <>
                        <span className="text-[#9aa0ac]">
                          Speaker ({m.speakerConfig?.signalValueIsPitch ? 'Sig=Pitch' : `MIDI ${m.speakerConfig?.noteMidi ?? 69}`} ·{' '}
                          {m.speakerConfig?.instrumentId ?? 'chime'})
                        </span>
                        <span className={m.speakerActive ? 'text-[#fbbf24] font-bold' : 'text-[#9aa0ac]'}>
                          {m.speakerActive ? 'ACTIVE' : 'STANDBY'}
                        </span>
                      </>
                    )}
                    {m.variantItemId === 'display_panel' && (
                      <>
                        <span className="text-[#9aa0ac]">Display</span>
                        <span className="text-[#7dd3fc] font-semibold truncate">
                          {m.activeDisplayLabel ||
                            m.activeDisplayIcon ||
                            m.displayPanelConfig?.label ||
                            m.displayPanelConfig?.iconItemId ||
                            'Idle'}
                        </span>
                      </>
                    )}
                  </div>
                )}

                {/* Circuit Network Signal Readout */}
                {m.circuitSignals && Object.keys(m.circuitSignals).length > 0 && (
                  <div
                    data-testid="capytorio-info-circuit-signals"
                    className="pt-1 border-t border-[#242730] flex flex-wrap items-center gap-1 text-[8px] font-mono"
                  >
                    <span className="text-[#4ade80] font-semibold">Circuit:</span>
                    {Object.entries(m.circuitSignals)
                      .slice(0, 6)
                      .map(([sig, val]) => (
                        <span
                          key={sig}
                          className="px-1 py-0.5 rounded bg-[#14171d] border border-[#2c303a] text-[#e2e8f0]"
                        >
                          {sig.replace(/^signal_/, '')}: {val}
                        </span>
                      ))}
                  </div>
                )}

                {/* Factorio 2.0 Circuit Network Controls & Combinator Editors */}
                {onSetMachineCircuitConfig && (
                  <CapytorioCircuitConfigSection
                    machine={m}
                    gx={m.gx}
                    gz={m.gz}
                    onSetMachineCircuitConfig={onSetMachineCircuitConfig}
                  />
                )}

                {/* Fluid System Gauges (Factorio 2.0/2.1 FFF-442 Segments, Filters & Mixing Lock) */}
                {m.fluidBoxes && m.fluidBoxes.length > 0 && (
                  <div
                    data-testid="capytorio-info-fluid-boxes"
                    className="pt-1 border-t border-[#242730] space-y-1.5"
                  >
                    {m.variantItemId === 'pipe_to_ground' && (
                      <div
                        data-testid="capytorio-info-ug-pipe-partner"
                        className="flex items-center justify-between gap-1 text-[8.5px] font-mono tabular-nums"
                      >
                        <span className="text-[#9aa0ac]">Linked Pipe</span>
                        {m.undergroundPipePartner ? (
                          <span className="text-[#fbbf24] font-semibold truncate">
                            ({m.undergroundPipePartner.gx}, {m.undergroundPipePartner.gz}) ·{' '}
                            {m.undergroundPipePartner.spanTiles}t{' '}
                            {DIR_LABELS[m.undergroundPipePartner.dir]}
                          </span>
                        ) : (
                          <span className="text-[#8e95a2]">Unpaired</span>
                        )}
                      </div>
                    )}
                    {m.variantItemId === 'pump' && (
                      <div className="space-y-1 pb-1 border-b border-[#242730]">
                        <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono">
                          <span className="text-[#9aa0ac]">Valve</span>
                          <span
                            className={
                              m.circuitEnabled === false || m.status === 'No Power'
                                ? 'text-[#f2857c] font-semibold'
                                : 'text-[#7ce680] font-semibold'
                            }
                          >
                            {m.status === 'No Power'
                              ? 'Sealed (No Power)'
                              : m.circuitEnabled === false
                                ? 'Sealed (Circuit Off)'
                                : 'Active Check Valve'}
                          </span>
                        </div>
                        {onSetPumpFilterAt && (
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[8.5px] font-mono text-[#9aa0ac] shrink-0">
                              Fluid Filter
                            </span>
                            <select
                              data-testid="capytorio-pump-filter-select"
                              aria-label="Pump fluid filter"
                              value={m.pumpFilterFluidId ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                onSetPumpFilterAt(
                                  m.gx,
                                  m.gz,
                                  val ? (val as CapytorioFluidId) : null
                                );
                              }}
                              className="flex-1 min-w-0 h-7 px-1.5 rounded-[2px] bg-[#0f1115] border border-[#4a4f5b] text-[9px] text-[#e6e8ec] font-mono"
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
                    )}
                    {m.fluidBoxes.map((fb) => {
                      const isPipeOrTank =
                        m.variantItemId === 'pipe' ||
                        m.variantItemId === 'pipe_to_ground' ||
                        m.variantItemId === 'storage_tank';
                      const dispAmt = isPipeOrTank ? fb.segmentAmount : fb.amount;
                      const dispCap = isPipeOrTank ? fb.segmentCapacity : fb.capacity;
                      const pct =
                        dispCap > 0
                          ? Math.max(0, Math.min(100, Math.round((dispAmt / dispCap) * 100)))
                          : 0;
                      const roleTag =
                        fb.role === 'input'
                          ? 'IN'
                          : fb.role === 'output'
                            ? 'OUT'
                            : fb.role === 'passthrough'
                              ? 'PASS'
                              : isPipeOrTank
                                ? 'SEG'
                                : 'PIPE';
                      return (
                        <div key={fb.boxIndex} className="space-y-1">
                          {fb.hasMixingWarning && (
                            <div
                              data-testid="capytorio-fluid-mixing-warning"
                              className="px-1.5 py-1 rounded-[2px] bg-[#3a1a12]/90 border border-[#f97316] text-[8.5px] font-mono text-[#fed7aa] space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-[#fb923c] animate-pulse">
                                  Mixing Lock
                                  {fb.mixingConflictFluidName
                                    ? ` (${fb.mixingConflictFluidName})`
                                    : ''}
                                </span>
                              </div>
                              {onFlushFluidAt && (
                                <button
                                  type="button"
                                  data-testid={`capytorio-flush-conflict-btn-${fb.boxIndex}`}
                                  onClick={() => onFlushFluidAt(m.gx, m.gz, fb.boxIndex)}
                                  className={`w-full h-7 px-2 rounded-[2px] text-[9px] font-mono cursor-pointer ${FACTORIO_INFO_BTN_AMBER}`}
                                >
                                  Flush Conflicting Fluid
                                </button>
                              )}
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono tabular-nums">
                            <div className="flex items-center gap-1 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0 border border-black/50"
                                style={{ backgroundColor: fb.fluidColor }}
                              />
                              <span className="text-[#dce0e8] truncate">{fb.fluidName}</span>
                              <span className="text-[7.5px] text-[#8e95a2] shrink-0">
                                {roleTag}
                              </span>
                              {fb.filterFluidName && (
                                <span
                                  data-testid="capytorio-fluid-filter-badge"
                                  className="px-1 rounded-[2px] bg-[#1e293b] border border-[#38bdf8]/50 text-[7.5px] text-[#7dd3fc] shrink-0"
                                >
                                  {fb.filterFluidName}
                                </span>
                              )}
                            </div>
                            <span className="text-[#c4c9d4] shrink-0">
                              {Math.round(dispAmt)}/{Math.round(dispCap)}
                              {fb.fluidId ? ` · ${fb.temperature}°C` : ''}
                            </span>
                          </div>
                          <div className="h-2 w-full bg-[#0b0d10] border border-[#2c303a] overflow-hidden">
                            <div
                              className="h-full transition-[width] duration-150"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: fb.fluidColor,
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[8px] font-mono tabular-nums text-[#8e95a2]">
                            <span className={fb.overExtent ? 'text-[#f2857c] font-bold' : ''}>
                              {fb.overExtent
                                ? 'Extent > 320×320! Add Pump'
                                : isPipeOrTank
                                  ? `${pct}% full · Box ${Math.round(fb.amount)}/${Math.round(fb.capacity)}`
                                  : `Seg ${Math.round(fb.segmentAmount)}/${Math.round(fb.segmentCapacity)}`}
                            </span>
                            {onFlushFluidAt && (fb.segmentAmount > 0 || fb.hasMixingWarning) && (
                              <button
                                type="button"
                                data-testid={`capytorio-flush-fluid-btn-${fb.boxIndex}`}
                                onClick={() => onFlushFluidAt(m.gx, m.gz, fb.boxIndex)}
                                title="Flush connected fluid pipeline"
                                className={`h-7 px-2 rounded-[2px] text-[9px] font-mono cursor-pointer shrink-0 ${FACTORIO_INFO_BTN}`}
                              >
                                Flush Pipeline
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {m.type === 'inserter' && m.isFunctionalInserter !== false && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[9px]">
                      <span className="text-[#9aa0ac]">
                        Holding · {m.inserterReach === 2 ? '2-Tile' : '1-Tile'}
                      </span>
                      <span className="font-mono text-[#ffe4b5] truncate">
                        {m.holdingItem ? getCapytorioItemMeta(m.holdingItem).shortName : 'Empty'}
                      </span>
                    </div>

                    {onSetInserterConfig && (
                      <div className="pt-1 border-t border-[#242730] space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-mono text-[#9aa0ac]">Filter</span>
                          <div className="flex items-center gap-1">
                            {(['whitelist', 'blacklist'] as const).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                data-testid={`capytorio-inserter-mode-${mode}`}
                                onClick={() =>
                                  onSetInserterConfig(m.gx, m.gz, { filterMode: mode })
                                }
                                className={`h-7 px-2 rounded-[2px] text-[9px] font-mono cursor-pointer ${
                                  (m.inserterFilterMode ?? 'whitelist') === mode
                                    ? FACTORIO_INFO_BTN_AMBER
                                    : FACTORIO_INFO_BTN
                                }`}
                              >
                                {mode === 'whitelist' ? 'Allow' : 'Block'}
                              </button>
                            ))}
                          </div>
                        </div>

                        {(m.inserterFilters ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(m.inserterFilters ?? []).map((fid) => {
                              const meta = getCapytorioItemMeta(fid);
                              return (
                                <button
                                  key={fid}
                                  type="button"
                                  onClick={() =>
                                    onSetInserterConfig(m.gx, m.gz, {
                                      filters: (m.inserterFilters ?? []).filter((x) => x !== fid),
                                    })
                                  }
                                  title={`Remove ${meta.name}`}
                                  className="h-7 px-2 rounded-[2px] bg-[#242832] hover:bg-[#3a1a1a] border border-[#4a4f5b] text-[9px] font-mono text-[#e6e8ec] flex items-center gap-1 cursor-pointer"
                                >
                                  <span>{meta.shortName}</span>
                                  <X className="w-3.5 h-3.5 text-[#f2857c]" />
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {(m.inserterFilters ?? []).length < 5 && (
                          <select
                            data-testid="capytorio-inserter-filter-add"
                            value=""
                            onChange={(e) => {
                              const nextId = e.target.value;
                              if (!nextId) return;
                              const cur = m.inserterFilters ?? [];
                              if (!cur.includes(nextId)) {
                                onSetInserterConfig(m.gx, m.gz, {
                                  filters: [...cur, nextId].slice(0, 5),
                                });
                              }
                            }}
                            aria-label="Add inserter filter item"
                            className="w-full h-7 px-1.5 rounded-[2px] bg-[#0f1115] border border-[#4a4f5b] text-[9.5px] text-[#e6e8ec] font-mono"
                          >
                            <option value="">+ Add filter item...</option>
                            {filterableItems.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name}
                              </option>
                            ))}
                          </select>
                        )}

                        <div className="flex items-center justify-between gap-1 font-mono tabular-nums">
                          <span className="text-[9px] text-[#9aa0ac]">Stack</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const maxS = m.inserterMaxStack ?? 4;
                                const cur = m.inserterStackLimit ?? maxS;
                                onSetInserterConfig(m.gx, m.gz, {
                                  stackLimit: Math.max(1, cur - 1),
                                });
                              }}
                              aria-label="Decrease inserter stack limit"
                              className={`w-7 h-7 rounded-[2px] text-[11px] flex items-center justify-center cursor-pointer ${FACTORIO_INFO_BTN}`}
                            >
                              -
                            </button>
                            <span
                              data-testid="capytorio-inserter-stack-val"
                              className="px-1 text-[9px] text-[#f4b054] font-bold"
                            >
                              {m.inserterStackLimit === null || m.inserterStackLimit === undefined
                                ? `Auto (${m.inserterMaxStack ?? 1})`
                                : `${m.inserterStackLimit}/${m.inserterMaxStack ?? 1}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const maxS = m.inserterMaxStack ?? 4;
                                const cur = m.inserterStackLimit ?? maxS;
                                const next = cur + 1;
                                onSetInserterConfig(m.gx, m.gz, {
                                  stackLimit: next >= maxS ? null : next,
                                });
                              }}
                              aria-label="Increase inserter stack limit"
                              className={`w-7 h-7 rounded-[2px] text-[11px] flex items-center justify-center cursor-pointer ${FACTORIO_INFO_BTN}`}
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div
                          data-testid="capytorio-inserter-spoil-priority"
                          className="flex items-center justify-between gap-1"
                        >
                          <span className="text-[9px] font-mono text-[#9aa0ac] shrink-0">
                            Spoil
                          </span>
                          <div className="flex items-center gap-1">
                            {(
                              [
                                ['none', 'None'],
                                ['spoiled_first', 'Spoiled'],
                                ['freshest_first', 'Fresh'],
                              ] as const
                            ).map(([mode, label]) => (
                              <button
                                key={mode}
                                type="button"
                                data-testid={`capytorio-inserter-spoil-${mode}`}
                                onClick={() =>
                                  onSetInserterConfig(m.gx, m.gz, { spoilPriority: mode })
                                }
                                className={`h-7 px-1.5 rounded-[2px] text-[8.5px] font-mono cursor-pointer ${
                                  (m.inserterSpoilPriority ?? 'none') === mode
                                    ? FACTORIO_INFO_BTN_AMBER
                                    : FACTORIO_INFO_BTN
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {m.type === 'chest' && m.isStorageChest !== false && (
                  (() => {
                    const totalChestSlots = getCapytorioChestSlotCount(m.variantItemId);
                    const activeLimit = m.chestSlotLimit ?? totalChestSlots;
                    const chestMax =
                      m.chestCapacityItems ?? activeLimit * CAPYTORIO_CHEST_ITEMS_PER_SLOT;
                    const slotCells = buildChestStorageSlots(
                      m.outputBuffer,
                      m.chestSlotLimit,
                      totalChestSlots
                    );
                    return (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono tabular-nums text-[8.5px]">
                          <span className="text-[#9aa0ac]">Storage · Red Bar</span>
                          <span
                            data-testid="capytorio-chest-slot-limit-val"
                            className="text-[#f4b054] font-bold"
                          >
                            {totalStored}/{chestMax} ({activeLimit}/{totalChestSlots})
                          </span>
                        </div>
                        <div
                          onWheel={(e) => e.stopPropagation()}
                          className="grid grid-cols-8 gap-0.5 max-h-28 overflow-y-auto overscroll-contain touch-pan-y"
                        >
                          {slotCells.map((cell) => {
                            const meta = cell.itemId ? getCapytorioItemMeta(cell.itemId) : null;
                            const placeable = cell.itemId
                              ? CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[cell.itemId]
                              : undefined;
                            const shape = meta
                              ? meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category)
                              : 'plate';
                            const slotTitle = meta
                              ? `${meta.name} (×${cell.count}) — Slot ${cell.slotNum}/${totalChestSlots}${
                                  onSetChestSlotLimit
                                    ? ` · Tap to limit to ${cell.slotNum} slots`
                                    : ''
                                }`
                              : `Slot ${cell.slotNum}/${totalChestSlots} (${
                                  cell.locked ? 'Locked' : 'Empty'
                                })${
                                  onSetChestSlotLimit
                                    ? ` · Tap to allow up to ${cell.slotNum} slots (${
                                        cell.slotNum * CAPYTORIO_CHEST_ITEMS_PER_SLOT
                                      } items)`
                                    : ''
                                }`;
                            return (
                              <button
                                key={cell.slotNum}
                                type="button"
                                data-testid={`capytorio-chest-slot-${cell.slotNum}`}
                                disabled={!onSetChestSlotLimit}
                                onClick={() =>
                                  onSetChestSlotLimit?.(
                                    m.gx,
                                    m.gz,
                                    cell.slotNum === totalChestSlots ? null : cell.slotNum
                                  )
                                }
                                title={slotTitle}
                                className={`relative h-7 rounded-[1px] font-mono tabular-nums border flex items-center justify-center ${
                                  onSetChestSlotLimit ? 'cursor-pointer' : 'cursor-default'
                                } ${
                                  cell.locked
                                    ? 'bg-[#451414]/85 border-[#b91c1c] text-[#fca5a5]'
                                    : cell.itemId
                                      ? 'bg-[#252932] border-[#4a4f5b] text-[#e2e8f0] hover:border-[#f4b054]'
                                      : 'bg-[#1a1d24] border-[#343946] text-[#6d7380] hover:border-[#f4b054]'
                                }`}
                              >
                                {meta ? (
                                  <>
                                    <span className={cell.locked ? 'opacity-45' : ''}>
                                      {placeable ? (
                                        <CapytorioMachineIcon
                                          machineType={placeable.baseType}
                                          variantItemId={meta.id}
                                          color={hexToCss(placeable.tintHex ?? meta.colorHex)}
                                          size={14}
                                        />
                                      ) : (
                                        <CapytorioItemIcon
                                          itemId={meta.id}
                                          shape={shape}
                                          color={meta.cssColor}
                                          size={14}
                                        />
                                      )}
                                    </span>
                                    <span className="absolute bottom-0 right-0.5 text-[7px] font-bold leading-none text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                      {cell.count}
                                    </span>
                                    {cell.locked && (
                                      <span className="absolute top-0 right-0.5 text-[7px] leading-none text-[#fca5a5] font-bold">
                                        ×
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-[7.5px]">
                                    {cell.locked ? '×' : cell.slotNum}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {(onDepositChestItem || onWithdrawChestItem) && (() => {
                          const resolveDepositQty = (id: CapytorioItemId): number | undefined =>
                            chestMoveMode === '1'
                              ? 1
                              : chestMoveMode === '10'
                                ? 10
                                : chestMoveMode === 'all'
                                  ? Math.max(0, Math.floor(pocketItems[id] ?? 0))
                                  : undefined;
                          const resolveWithdrawQty = (): number | undefined =>
                            chestMoveMode === '1'
                              ? 1
                              : chestMoveMode === '10'
                                ? 10
                                : chestMoveMode === 'all'
                                  ? 99999
                                  : undefined;
                          const chestStoredEntries = Object.entries(m.outputBuffer).filter(
                            ([, q]) => (q ?? 0) > 0
                          ) as Array<[CapytorioItemId, number]>;
                          const selectedQuickId =
                            selectedTool &&
                            selectedTool !== 'none' &&
                            selectedTool !== 'mine' &&
                            selectedTool !== 'demolish' &&
                            Boolean(CAPYTORIO_ITEM_CATALOG[selectedTool as CapytorioItemId])
                              ? (selectedTool as CapytorioItemId)
                              : null;
                          const selectedQuickMeta = selectedQuickId
                            ? getCapytorioItemMeta(selectedQuickId)
                            : null;
                          const selectedQuickHave = selectedQuickId
                            ? pocketItems[selectedQuickId] ?? 0
                            : 0;
                          const canPutSelected = Boolean(
                            selectedQuickId &&
                              (chestMoveMode === 'all'
                                ? selectedQuickHave > 0
                                : freeBuildMode || selectedQuickHave > 0)
                          );
                          const ownedPocketEntries = Object.entries(pocketItems)
                            .filter(
                              ([id, q]) =>
                                (q ?? 0) > 0 && Boolean(CAPYTORIO_ITEM_CATALOG[id as CapytorioItemId])
                            )
                            .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)) as Array<[CapytorioItemId, number]>;
                          return (
                            <div className="pt-1 border-t border-[#282b33] space-y-1.5">
                              {/* Transfer Quantity Bar */}
                              <div className="flex items-center justify-between gap-1 font-mono text-[8px]">
                                <span className="text-[#9aa0ac] uppercase tracking-wide">
                                  Move Qty
                                </span>
                                <div className="flex items-center gap-0.5">
                                  {(['1', '10', 'stack', 'all'] as const).map((mode) => (
                                    <button
                                      key={mode}
                                      type="button"
                                      onClick={() => setChestMoveMode(mode)}
                                      className={`h-7 px-1.5 inline-flex items-center justify-center rounded-[1px] cursor-pointer ${
                                        chestMoveMode === mode
                                          ? 'bg-[#e58926] text-[#111317] font-bold'
                                          : 'bg-[#1a1d24] text-[#9aa0ac] border border-[#343946] hover:text-white'
                                      }`}
                                    >
                                      {mode === '1'
                                        ? '×1'
                                        : mode === '10'
                                          ? '×10'
                                          : mode === 'stack'
                                            ? 'Stack'
                                            : 'All'}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Put currently selected bottom Quick Slot item into Chest */}
                              {onDepositChestItem && selectedQuickMeta && (
                                <button
                                  type="button"
                                  data-testid="capytorio-info-chest-put-selected"
                                  disabled={!canPutSelected}
                                  onClick={() => {
                                    if (!selectedQuickId || !canPutSelected) return;
                                    onDepositChestItem(
                                      m.gx,
                                      m.gz,
                                      selectedQuickId,
                                      resolveDepositQty(selectedQuickId)
                                    );
                                  }}
                                  className={`w-full min-h-7 px-1.5 py-1 rounded-[2px] font-mono text-[8.5px] font-semibold border ${
                                    canPutSelected
                                      ? 'cursor-pointer bg-[#2a2318] hover:bg-[#3a2f1d] border-[#e58926]/75 text-[#ffd58a]'
                                      : 'opacity-45 cursor-not-allowed bg-[#16181d] border-[#2b2e35] text-[#6d7380]'
                                  }`}
                                >
                                  → Put {selectedQuickMeta.shortName} (
                                  {selectedQuickHave > 0
                                    ? selectedQuickHave
                                    : freeBuildMode
                                      ? '∞'
                                      : 0}
                                  ) into Chest
                                </button>
                              )}

                              {/* Take specific item from Chest -> Pocket */}
                              {onWithdrawChestItem && chestStoredEntries.length > 0 && (
                                <div className="space-y-1">
                                  <div className="text-[8px] font-mono text-[#86ef92] uppercase tracking-wide">
                                    Take to Pocket
                                  </div>
                                  <div className="grid grid-cols-[repeat(auto-fill,36px)] gap-1">
                                    {chestStoredEntries.map(([id, qty]) => {
                                      const meta = getCapytorioItemMeta(id);
                                      const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[id];
                                      const shape =
                                        meta.shape ??
                                        resolveCapytorioItemShape(meta.id, meta.category);
                                      const resolvedColor = placeable?.tintHex
                                        ? hexToCss(placeable.tintHex)
                                        : meta.cssColor;
                                      return (
                                        <CapytorioSlotTile
                                          key={`take-${id}`}
                                          mini
                                          testId={`capytorio-info-chest-take-${id}`}
                                          label={meta.shortName}
                                          title={`Take ${meta.name} (×${qty}) to pocket`}
                                          count={qty}
                                          accent="craftable"
                                          machineType={placeable?.baseType}
                                          variantItemId={meta.id}
                                          itemShape={shape}
                                          color={resolvedColor}
                                          onClick={() =>
                                            onWithdrawChestItem(m.gx, m.gz, id, resolveWithdrawQty())
                                          }
                                        />
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Expandable Pocket Inventory -> Chest */}
                              {onDepositChestItem && (
                                <div className="space-y-1">
                                  <button
                                    type="button"
                                    data-testid="capytorio-info-chest-pocket-toggle"
                                    onClick={() => setChestPocketOpen((v) => !v)}
                                    className="w-full min-h-7 px-1.5 py-1 rounded-[2px] bg-[#1a1d24] hover:bg-[#242834] border border-[#343946] text-[8.5px] font-mono text-[#dce0e8] flex items-center justify-between cursor-pointer"
                                  >
                                    <span>
                                      {chestPocketOpen ? '▾' : '▸'} Pocket Inventory ({ownedPocketEntries.length})
                                    </span>
                                    <span className="text-[#9aa0ac]">
                                      {chestPocketOpen ? 'Hide' : 'Tap to move'}
                                    </span>
                                  </button>
                                  {chestPocketOpen && (
                                    <div
                                      data-testid="capytorio-info-chest-pocket-panel"
                                      onWheel={(e) => e.stopPropagation()}
                                      className="grid grid-cols-[repeat(auto-fill,36px)] gap-1 max-h-32 overflow-y-auto overscroll-contain touch-pan-y p-1 rounded-[2px] bg-[#101216] border border-[#282b33]"
                                    >
                                      {ownedPocketEntries.length > 0 ? (
                                        ownedPocketEntries.map(([id, qty]) => {
                                          const meta = getCapytorioItemMeta(id);
                                          const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[id];
                                          const shape =
                                            meta.shape ??
                                            resolveCapytorioItemShape(meta.id, meta.category);
                                          const resolvedColor = placeable?.tintHex
                                            ? hexToCss(placeable.tintHex)
                                            : meta.cssColor;
                                          return (
                                            <CapytorioSlotTile
                                              key={`pdep-${id}`}
                                              mini
                                              testId={`capytorio-info-chest-pocket-item-${id}`}
                                              label={meta.shortName}
                                              title={`Move ${meta.name} (×${qty}) from pocket into chest`}
                                              count={qty}
                                              machineType={placeable?.baseType}
                                              variantItemId={meta.id}
                                              itemShape={shape}
                                              color={resolvedColor}
                                              onClick={() =>
                                                onDepositChestItem(m.gx, m.gz, id, resolveDepositQty(id))
                                              }
                                            />
                                          );
                                        })
                                      ) : (
                                        <span className="col-span-full text-[8.5px] font-mono text-[#6d7380] px-1">
                                          Pocket is empty
                                        </span>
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

                {m.variantItemId === 'rocket_silo' && m.siloState && (
                  <div
                    data-testid="capytorio-silo-inspector"
                    className="rounded-[2px] border border-[#3a3f4a] bg-[#161920] p-1.5 space-y-1.5 text-[9.5px]"
                  >
                    <div className="flex items-center justify-between gap-1 font-mono">
                      <span className="text-amber-300 font-semibold">
                        Rocket: {m.siloState.rocketPartsBuilt}/50 parts
                      </span>
                      <span className="uppercase px-1 py-0.5 rounded bg-[#272b34] text-sky-300">
                        {m.siloState.phase}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#0f1116] rounded-[1px] overflow-hidden">
                      <div
                        className="h-full bg-amber-400"
                        style={{ width: `${Math.min(100, Math.round((m.siloState.rocketPartsBuilt / 50) * 100))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between font-mono text-[9px] text-slate-300">
                      <span>Payload:</span>
                      <span>
                        {(m.siloState.payloadWeightGrams / 1000).toFixed(1)} / 1,000 kg
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {onLoadRocketSiloCargo && (
                        <button
                          type="button"
                          onClick={() =>
                            onLoadRocketSiloCargo(m.gx, m.gz, 'space_platform_starter_pack', 1)
                          }
                          className="px-1.5 py-0.5 rounded-[2px] border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 cursor-pointer text-[9px]"
                        >
                          + Starter Pack
                        </button>
                      )}
                      {onSetRocketSiloAutoFulfill && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetRocketSiloAutoFulfill(
                              m.gx,
                              m.gz,
                              !m.siloState!.autoFulfillRequests
                            )
                          }
                          className={`px-1.5 py-0.5 rounded-[2px] border text-[9px] cursor-pointer ${
                            m.siloState.autoFulfillRequests
                              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                              : 'border-[#3a3f4a] bg-[#22262f] text-slate-400'
                          }`}
                        >
                          Auto-Fulfill: {m.siloState.autoFulfillRequests ? 'ON' : 'OFF'}
                        </button>
                      )}
                      {onSetRocketSiloTargetPlatform && spacePlatforms.length > 0 && (
                        <select
                          aria-label="Target Space platform"
                          value={m.siloState.targetPlatformId ?? ''}
                          onChange={(e) =>
                            onSetRocketSiloTargetPlatform(
                              m.gx,
                              m.gz,
                              e.target.value || null
                            )
                          }
                          className="h-5 px-1 rounded-[2px] bg-[#101216] border border-[#3a3f4a] text-[9px] text-slate-200"
                        >
                          <option value="">Auto Platform</option>
                          {spacePlatforms.map((p) => (
                            <option key={p.surfaceId} value={p.surfaceId}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {onLaunchRocketSilo && (
                      <button
                        type="button"
                        data-testid="capytorio-silo-launch-btn"
                        disabled={m.siloState.rocketPartsBuilt < 50 || m.siloState.phase !== 'ready'}
                        onClick={() => onLaunchRocketSilo(m.gx, m.gz)}
                        className={`w-full py-1 rounded-[2px] font-bold uppercase tracking-wider text-[10px] ${
                          m.siloState.rocketPartsBuilt >= 50 && m.siloState.phase === 'ready'
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer'
                            : 'bg-[#262a33] text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {(m.siloState.cargoInventory.space_platform_starter_pack ?? 0) > 0
                          ? 'Launch Starter Pack'
                          : 'Launch to Orbit'}
                      </button>
                    )}
                  </div>
                )}

                {(m.variantItemId === 'cargo_landing_pad' ||
                  m.variantItemId === 'cargo_bay' ||
                  m.variantItemId === 'landing_pad_unloading_bay') && (
                  <div className="rounded-[2px] border border-[#3a3f4a] bg-[#161920] p-1.5 space-y-1 text-[9.5px] font-mono">
                    {m.cargoCluster ? (
                      <>
                        <div className="text-sky-300 font-semibold">
                          Cluster: {m.cargoCluster.totalSlots} slots · {m.cargoCluster.maxDropPods} drop pods
                        </div>
                        <div className="text-[9px] text-slate-400">
                          Linked bays: {m.cargoCluster.attachedCargoBayCount} Cargo ·{' '}
                          {m.cargoCluster.attachedUnloadingBayCount} Unloading
                        </div>
                      </>
                    ) : (
                      <div className="text-amber-300 text-[9px]">
                        Unlinked — place orthogonally adjacent to Cargo landing pad or Space platform hub
                      </div>
                    )}
                    {m.variantItemId === 'cargo_landing_pad' && onSetOrbitalRequest && (
                      <button
                        type="button"
                        onClick={() =>
                          onSetOrbitalRequest(m.gx, m.gz, 'space_science_pack', 200)
                        }
                        className="px-1.5 py-0.5 rounded-[2px] border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 cursor-pointer text-[9px]"
                      >
                        Request 200 Space science
                      </button>
                    )}
                  </div>
                )}

                {m.variantItemId === 'space_platform_hub' && m.spacePlatformSnapshot && (
                  <div className="rounded-[2px] border border-sky-500/40 bg-[#161920] p-1.5 space-y-1.5 text-[9.5px] font-mono">
                    <div className="flex items-center justify-between text-sky-300 font-semibold">
                      <span className="truncate">{m.spacePlatformSnapshot.name}</span>
                      <span>{Math.round(m.spacePlatformSnapshot.solarPowerPct)}% solar</span>
                    </div>
                    <div className="text-[9px] text-slate-300">
                      {m.spacePlatformSnapshot.inTransit && m.spacePlatformSnapshot.destinationPlanetId
                        ? `Transit: ${m.spacePlatformSnapshot.locationPlanetId} -> ${m.spacePlatformSnapshot.destinationPlanetId} (${Math.round(m.spacePlatformSnapshot.transitProgress01 * 100)}% · ${Math.round(m.spacePlatformSnapshot.velocityKmPerSec)} km/s)`
                        : `Orbiting ${m.spacePlatformSnapshot.locationPlanetId} · ${m.spacePlatformSnapshot.foundationCount} tiles · ${m.spacePlatformSnapshot.hubSlotCount} slots`}
                    </div>
                    {onSetSpacePlatformDestination && (
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            'capys_world',
                            'lava_world',
                            'swamp_world',
                            'zappy_world',
                            'penguin_world',
                            'solar_system_edge',
                            'booped_planet',
                          ] as const
                        ).map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() =>
                              onSetSpacePlatformDestination(
                                m.spacePlatformSnapshot!.surfaceId,
                                pid
                              )
                            }
                            className="px-1.5 py-0.5 rounded-[2px] border border-[#3f4654] bg-[#242934] hover:border-sky-400 text-[9px] capitalize text-slate-200 cursor-pointer"
                          >
                            {pid.replace(/_/g, ' ')}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {m.variantItemId === 'asteroid_collector' && (
                  <div className="rounded-[2px] border border-[#3a3f4a] bg-[#161920] p-1.5 text-[9px] font-mono text-amber-200">
                    Asteroid collector · 60 kW · 10-tile sweep radius · 39 slots
                  </div>
                )}

                {m.type !== 'chest' &&
                  (m.type === 'assembler' ||
                    m.type === 'furnace' ||
                    m.type === 'lab' ||
                    m.type === 'boiler' ||
                    (m.type === 'generator' && m.isFuelGenerator !== false) ||
                    inputEntries.length > 0) && (
                  <div className="flex items-center justify-between gap-1 text-[9px] min-h-[16px]">
                    <span className="text-[#8e95a2] font-mono">In</span>
                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      {inputEntries.length > 0 ? (
                        inputEntries.slice(0, 3).map(([id, qty]) => {
                          const meta = getCapytorioItemMeta(id);
                          const shape =
                            meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                          return (
                            <span
                              key={id}
                              className="inline-flex items-center gap-0.5 font-mono tabular-nums text-[#dce0e8]"
                            >
                              <CapytorioItemIcon itemId={meta.id} shape={shape} color={meta.cssColor} size={11} />
                              <span>{qty}</span>
                            </span>
                          );
                        })
                      ) : (
                        <span className="font-mono text-[#6d7380]">Empty</span>
                      )}
                    </div>
                  </div>
                )}

                {!(m.type === 'chest' && m.isStorageChest !== false) &&
                  (m.type === 'assembler' ||
                    m.type === 'furnace' ||
                    m.type === 'drill' ||
                    outputEntries.length > 0) && (
                  <div className="flex items-center justify-between gap-1 text-[9px] min-h-[16px]">
                    <span className="text-[#8e95a2] font-mono">Out</span>
                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      {outputEntries.length > 0 ? (
                        outputEntries.slice(0, 4).map(([id, qty]) => {
                          const meta = getCapytorioItemMeta(id);
                          const shape =
                            meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                          return (
                            <span
                              key={id}
                              className="inline-flex items-center gap-0.5 font-mono tabular-nums text-[#7ce680]"
                            >
                              <CapytorioItemIcon itemId={meta.id} shape={shape} color={meta.cssColor} size={11} />
                              <span>{qty}</span>
                            </span>
                          );
                        })
                      ) : (
                        <span className="font-mono text-[#6d7380]">Empty</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Resource Seam (Standalone or Beneath Drill) */}
            {m?.type === 'drill' && info.drillResources ? (
              <div
                data-testid="capytorio-info-drill-ore-expanded"
                className="px-1.5 py-1.5 bg-[#14161a] space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[#c4c9d4] truncate">
                    {m.variantItemId === 'pumpjack' || info.drillResources.expectedResources[0]?.isFluid
                      ? 'Resource underneath'
                      : 'Ore underneath'}{' '}
                    ({info.drillResources.areaWidth}×{info.drillResources.areaHeight})
                  </span>
                  <span
                    data-testid="capytorio-info-resource-amount"
                    className={`font-mono font-bold tabular-nums shrink-0 ${
                      info.drillResources.totalRemaining > 0 ? 'text-[#f4b054]' : 'text-[#fca5a5]'
                    }`}
                  >
                    {info.drillResources.totalRemaining > 0
                      ? info.drillResources.totalRemaining.toLocaleString()
                      : 'Depleted'}
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0 space-y-0.5">
                    {info.drillResources.expectedResources.length > 0 ? (
                      info.drillResources.expectedResources.map((entry) => {
                        const meta = getCapytorioItemMeta(entry.id);
                        const shape =
                          meta.shape ?? resolveCapytorioItemShape(entry.id, meta.category);
                        return (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between gap-1 text-[8.5px] font-mono tabular-nums"
                          >
                            <span className="inline-flex items-center gap-1 min-w-0 text-[#d1d5db]">
                              <CapytorioItemIcon
                                itemId={entry.id}
                                shape={shape}
                                color={entry.cssColor}
                                size={10}
                              />
                              <span className="truncate">{entry.shortName}</span>
                            </span>
                            <span className="text-[#f4b054] shrink-0">
                              {entry.remaining.toLocaleString()} · {entry.tileCount}t
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-[8.5px] font-mono text-[#fca5a5]">
                        No ore left in range
                      </div>
                    )}
                    <div className="text-[8px] font-mono tabular-nums text-[#8e95a2] truncate">
                      {info.drillResources.inspectedTile.resourceId
                        ? info.drillResources.inspectedTile.depleted
                          ? `Tile (${info.drillResources.inspectedTile.gx}, ${info.drillResources.inspectedTile.gz}): Depleted`
                          : `Tile (${info.drillResources.inspectedTile.gx}, ${info.drillResources.inspectedTile.gz}): ${info.drillResources.inspectedTile.remaining.toLocaleString()}`
                        : `Tile (${info.drillResources.inspectedTile.gx}, ${info.drillResources.inspectedTile.gz}): Bare ground`}
                    </div>
                  </div>
                  {info.drillResources.tiles.length > 0 && (
                    <div
                      role="img"
                      aria-label={`Under-drill ore map: ${info.drillResources.activeTileCount} active tiles`}
                      className="grid shrink-0 gap-[1px] p-[1.5px] rounded-[2px] bg-[#0b0d10] border border-[#2f343f] w-[42px] h-[42px]"
                      style={{
                        gridTemplateColumns: `repeat(${info.drillResources.gridWidth}, minmax(0, 1fr))`,
                      }}
                    >
                      {info.drillResources.tiles.map((cell) => (
                        <span
                          key={`${cell.gx},${cell.gz}`}
                          title={
                            cell.resourceId
                              ? cell.depleted
                                ? `(${cell.gx}, ${cell.gz}) Depleted`
                                : `(${cell.gx}, ${cell.gz}) ${cell.remaining.toLocaleString()}`
                              : `(${cell.gx}, ${cell.gz}) Bare ground`
                          }
                          className={`block rounded-[0.5px] ${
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
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : info.resource ? (
              <div className="px-1.5 py-1 bg-[#14161a] space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[#c4c9d4] truncate">
                    {m ? `Under: ${info.resource.shortName}` : 'Resources'}
                  </span>
                  <span
                    data-testid="capytorio-info-resource-amount"
                    className="font-mono font-bold tabular-nums text-[#f4b054]"
                  >
                    {info.resource.remaining.toLocaleString()}
                  </span>
                </div>
                {!m && (
                  <div className="flex items-center justify-between text-[8.5px] font-mono text-[#8e95a2]">
                    <span>Hand mine</span>
                    <span>+{info.resource.harvestAmount}/tap</span>
                  </div>
                )}
              </div>
            ) : null}

            {/* Wild Citrus Tree */}
            {info.tree && (
              <div className="px-1.5 py-1 bg-[#14161a] flex items-center justify-between gap-1 text-[9px]">
                <span className="inline-flex items-center gap-0.5 text-[#9aa0ac]">
                  <Flame className="w-2.5 h-2.5 text-[#f4b054]" />
                  <span>Fuel yield</span>
                </span>
                <span className="font-mono font-bold text-[#ffe4b5]">
                  ×{info.tree.yieldCount} Wood
                </span>
              </div>
            )}

            {/* Landing Pad Base Power & Starter Chest */}
            {!m && info.landingPad && (
              <div className="px-1.5 py-1 bg-[#14161a] space-y-1">
                <div className="flex items-center justify-between text-[8.5px] font-mono tabular-nums">
                  <span className="text-[#9aa0ac]">Base power</span>
                  <span className="text-[#38bdf8] font-bold">
                    {info.landingPad.powerSupplyMw.toFixed(1)} MW
                  </span>
                </div>
                <div className="flex items-center justify-between text-[8.5px] font-mono tabular-nums">
                  <span className="text-[#9aa0ac]">Starter chest</span>
                  <span className="text-[#7ce680] font-bold">
                    {info.landingPad.storedTotal} / {info.landingPad.capacity}
                  </span>
                </div>
                {info.landingPad.items.length > 0 && (
                  <div className="pt-0.5 border-t border-[#242730] space-y-0.5">
                    {info.landingPad.items.slice(0, 5).map((entry) => {
                      const meta = getCapytorioItemMeta(entry.item);
                      const shape =
                        meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                      return (
                        <div key={entry.item} className="flex items-center justify-between text-[9px]">
                          <span className="inline-flex items-center gap-1 truncate text-[#dce0e8]">
                            <CapytorioItemIcon itemId={meta.id} shape={shape} color={meta.cssColor} size={11} />
                            <span className="truncate">{meta.shortName}</span>
                          </span>
                          <span className="font-mono font-bold text-[#7ce680]">×{entry.count}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Spilled Ground Items */}
            {info.spilledTotalCount > 0 && (
              <div className="px-1.5 py-1 bg-[#14161a] space-y-0.5">
                <div className="flex items-center justify-between text-[8.5px] font-mono text-[#9aa0ac]">
                  <span>On ground</span>
                  <span className="text-[#f4b054] font-bold">{info.spilledTotalCount}</span>
                </div>
                {info.spilledItems.slice(0, 3).map((entry) => {
                  const meta = getCapytorioItemMeta(entry.item);
                  const shape =
                    meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                  return (
                    <div key={entry.item} className="flex items-center justify-between text-[9px]">
                      <span className="inline-flex items-center gap-1 truncate text-[#dce0e8]">
                        <CapytorioItemIcon itemId={meta.id} shape={shape} color={meta.cssColor} size={11} />
                        <span className="truncate">{meta.shortName}</span>
                      </span>
                      <span className="font-mono font-bold text-[#f4b054]">×{entry.count}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Compact Entity Settings Copy/Paste Bar */}
            {m &&
              machineClipboardSourceType &&
              onCopyEntitySettings &&
              onPasteEntitySettings && (
                <div className="px-1.5 py-1 bg-[#14161a] flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="capytorio-info-copy-settings-btn"
                    onClick={() => onCopyEntitySettings(m.gx, m.gz)}
                    title="Copy entity settings [Shift + Right-Click]"
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] font-mono cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${FACTORIO_INFO_BTN}`}
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>Copy S</span>
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-info-paste-settings-btn"
                    disabled={entitySettingsClipboard?.sourceType !== machineClipboardSourceType}
                    onClick={() => onPasteEntitySettings(m.gx, m.gz)}
                    title={
                      entitySettingsClipboard?.sourceType === machineClipboardSourceType
                        ? `Paste ${entitySettingsClipboard.sourceLabel} [Shift + Left-Click]`
                        : 'Copy settings from a matching building first [Shift + RMB]'
                    }
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] font-mono flex items-center justify-center gap-1 whitespace-nowrap ${
                      entitySettingsClipboard?.sourceType === machineClipboardSourceType
                        ? `cursor-pointer ${FACTORIO_INFO_BTN_AMBER}`
                        : 'opacity-45 cursor-not-allowed bg-[#1f2228] border border-[#343842] text-[#7a818f]'
                    }`}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                    <span>Paste S</span>
                  </button>
                </div>
              )}

            {/* Place More / Craft More Building Strip */}
            {m && (onSelectBuildingToPlace || onCraftBuilding) && (
              <div className="px-1.5 py-1 flex items-center gap-1">
                {(buildingStockCount ?? 0) > 0 && onSelectBuildingToPlace ? (
                  <button
                    type="button"
                    data-testid="capytorio-info-place-more-btn"
                    onClick={onSelectBuildingToPlace}
                    title={`Select ${info.title} from inventory to place more (×${buildingStockCount})`}
                    className="flex-1 h-7 px-2 rounded-[2px] text-[9.5px] font-semibold cursor-pointer flex items-center justify-center gap-1 bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/75 text-[#86ef92]"
                  >
                    <Package className="w-3.5 h-3.5 shrink-0" />
                    <span>Place More (×{buildingStockCount})</span>
                  </button>
                ) : onCraftBuilding ? (
                  <button
                    type="button"
                    data-testid="capytorio-info-craft-more-btn"
                    disabled={!buildingCanCraft}
                    onClick={onCraftBuilding}
                    title={
                      buildingCanCraft
                        ? `Craft 1× ${info.title}${buildingCostSummary ? ` (${buildingCostSummary})` : ''}`
                        : buildingUnavailableReason ?? 'Missing ingredients'
                    }
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] font-semibold flex items-center justify-center gap-1 border ${
                      buildingCanCraft
                        ? 'bg-[#243426] hover:bg-[#2f4532] border-[#45b649]/75 text-[#86ef92] cursor-pointer'
                        : 'bg-[#1a1d22] border-[#2f333d] text-[#7c8391] cursor-not-allowed'
                    }`}
                  >
                    <Hammer className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {buildingCanCraft
                        ? buildingQueuedCount > 0
                          ? `Craft +1 (${buildingQueuedCount} queued)`
                          : 'Craft +1'
                        : buildingQueuedCount > 0
                          ? `Crafting (${buildingQueuedCount} queued)`
                          : `Craft (${buildingUnavailableReason ?? 'No Ingredients'})`}
                    </span>
                  </button>
                ) : null}
              </div>
            )}

            {/* Action Strip */}
            {(m ||
              info.train ||
              info.vehicle ||
              info.trainStop ||
              info.railSignal ||
              info.kennel ||
              info.resource ||
              info.tree ||
              info.spilledTotalCount > 0 ||
              info.landingPad) && (
              <div className="px-1.5 py-1 flex items-center gap-1">
                {info.train && (
                  <button
                    type="button"
                    data-testid="capytorio-info-open-btn"
                    onClick={() =>
                      onOpenTrainInspector
                        ? onOpenTrainInspector(info.train!.id, info.gx, info.gz)
                        : onOpenMachineModal(info.gx, info.gz)
                    }
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Train Schedule</span>
                  </button>
                )}

                {info.vehicle && (
                  <>
                    <button
                      type="button"
                      data-testid="capytorio-vehicle-drive-btn"
                      onClick={() => onEmbarkVehicle?.(info.vehicle!.id)}
                      className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                    >
                      <span>Drive [Enter]</span>
                    </button>
                    <button
                      type="button"
                      data-testid="capytorio-info-open-btn"
                      onClick={() => onOpenMachineModal(info.gx, info.gz)}
                      aria-label="Open Vehicle Inspector"
                      className={`w-7 h-7 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${FACTORIO_INFO_BTN}`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </>
                )}

                {!m && !info.train && !info.vehicle && (info.trainStop || info.railSignal || info.kennel) && (
                  <button
                    type="button"
                    data-testid="capytorio-info-open-btn"
                    onClick={() => onOpenMachineModal(info.gx, info.gz)}
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Inspect</span>
                  </button>
                )}

                {m && (
                  <>
                    {isBeltLike && m.beltItemCount > 0 ? (
                      <button
                        type="button"
                        data-testid="capytorio-info-pickup-btn"
                        onClick={() => onTakeOutputs(m.gx, m.gz)}
                        title="Pick up all items on belt [E / F]"
                        className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                      >
                        <Package className="w-3.5 h-3.5 shrink-0" />
                        <span>Pick up ({m.beltItemCount})</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="capytorio-info-open-btn"
                        onClick={() => onOpenMachineModal(m.gx, m.gz)}
                        className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        <span>Open</span>
                      </button>
                    )}
                    {onMoveMachineAt && (
                      <button
                        type="button"
                        data-testid="capytorio-info-move-btn"
                        onClick={() => onMoveMachineAt(m.gx, m.gz)}
                        title="Move building as ghost"
                        aria-label="Move building"
                        className={`w-7 h-7 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${FACTORIO_INFO_BTN}`}
                      >
                        <Move className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="capytorio-info-rotate-btn"
                      onClick={() => onRotateMachineAt(m.gx, m.gz)}
                      title="Rotate [R]"
                      aria-label="Rotate building"
                      className={`h-7 px-2 rounded-[2px] text-[9.5px] font-mono cursor-pointer flex items-center justify-center gap-1 shrink-0 ${FACTORIO_INFO_BTN}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>R</span>
                    </button>
                    {m.canFlip && onFlipMachineAt && (
                      <button
                        type="button"
                        data-testid="capytorio-info-flip-btn"
                        onClick={() => onFlipMachineAt(m.gx, m.gz)}
                        title={`Flip output side (${m.flipped ? 'Right' : 'Left'}) [H]`}
                        aria-label="Flip output side"
                        className={`h-7 px-2 rounded-[2px] text-[9.5px] font-mono cursor-pointer flex items-center justify-center gap-1 shrink-0 ${
                          m.flipped ? FACTORIO_INFO_BTN_AMBER : FACTORIO_INFO_BTN
                        }`}
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{m.flipped ? 'R' : 'L'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="capytorio-info-delete-btn"
                      onClick={() => onDemolishMachineAt(m.gx, m.gz)}
                      title="Delete & refund [X]"
                      aria-label="Delete building"
                      className="w-7 h-7 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 bg-[#3a1a1a] hover:bg-[#562424] border border-[#8e3a36] text-[#f7a8a3]"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </>
                )}

                {!m && info.landingPad && (
                  <>
                    <button
                      type="button"
                      data-testid="capytorio-info-open-pad-btn"
                      onClick={() => onOpenMachineModal(info.gx, info.gz)}
                      className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN}`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                      <span>Open Chest</span>
                    </button>
                    {info.landingPad.storedTotal > 0 && (
                      <button
                        type="button"
                        data-testid="capytorio-info-take-pad-btn"
                        onClick={() => onTakeOutputs(info.gx, info.gz)}
                        className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                      >
                        <Package className="w-3.5 h-3.5 shrink-0" />
                        <span>Take All</span>
                      </button>
                    )}
                  </>
                )}

                {!m && info.resource && info.resource.handMinable !== false && (
                  <button
                    type="button"
                    data-testid="capytorio-info-mine-btn"
                    onClick={() => onMineTileAt(info.gx, info.gz)}
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                  >
                    <Pickaxe className="w-3.5 h-3.5 shrink-0" />
                    <span>Mine (+{info.resource.harvestAmount})</span>
                  </button>
                )}

                {!m && info.tree && (
                  <button
                    type="button"
                    data-testid="capytorio-info-chop-btn"
                    onClick={() => onMineTileAt(info.gx, info.gz)}
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                  >
                    <Hammer className="w-3.5 h-3.5 shrink-0" />
                    <span>Chop (+{info.tree.yieldCount})</span>
                  </button>
                )}

                {!m && info.spilledTotalCount > 0 && (
                  <button
                    type="button"
                    data-testid="capytorio-info-collect-btn"
                    onClick={onCollectAllOutputs}
                    className={`flex-1 h-7 px-2 rounded-[2px] text-[9.5px] cursor-pointer flex items-center justify-center gap-1 ${FACTORIO_INFO_BTN_AMBER}`}
                  >
                    <Package className="w-3.5 h-3.5 shrink-0" />
                    <span>Collect</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
});
