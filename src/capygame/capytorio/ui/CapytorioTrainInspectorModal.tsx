import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Fuel,
  Link2,
  MapPin,
  Play,
  Plus,
  Route,
  SlidersHorizontal,
  Square,
  TrainFront,
  Trash2,
  Unlink2,
  X,
  Zap,
} from 'lucide-react';
import {
  getCapytorioArtilleryWagonAmmoStackLimit,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../core/CapytorioData';
import type { CircuitComparator } from '../networks/CapytorioCircuitNetwork';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type {
  CapytorioTrainInterrupt,
  CapytorioTrainInterruptTriggerType,
  CapytorioTrainMode,
  CapytorioTrainQuickPreset,
  CapytorioTrainSchedule,
  CapytorioTrainScheduleStop,
  CapytorioTrainState,
  CapytorioTrainWaitCondition,
  CapytorioTrainWaitConditionType,
} from '../rail/CapytorioRailContracts';
import {
  getQualityCargoWagonSlots,
  getQualityFluidWagonCapacity,
  getRailQualityArtilleryRangeMultiplier,
  getRailQualityStatMultiplier,
  normalizeRailQuality,
} from '../rail/CapytorioRailNetwork';

const PANEL_FRAME =
  'rounded-[3px] bg-[#1f2126] border-2 border-[#3c4049] border-t-[#545966] border-l-[#4c515c] border-b-[#111216] border-r-[#111216] shadow-[0_18px_48px_rgba(0,0,0,0.72)]';

const HEADER_BAR =
  'px-3 py-2 bg-[#2c2f36] border-b-2 border-[#121317] flex items-center justify-between gap-2';

const WELL =
  'rounded-[2px] bg-[#16181c] border border-[#0b0c0e] border-b-[#353942] border-r-[#353942]';

const BTN_IDLE =
  'bg-[#2b2e35] hover:bg-[#393d46] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#e4e6eb]';

const BTN_ACTIVE =
  'bg-[#e58926] hover:bg-[#ef9837] border border-[#f8c173] border-b-[#8b4f0f] border-r-[#8b4f0f] text-[#151618] font-bold';

const QUALITY_BADGE_STYLE: Record<CapytorioQualityId, { label: string; cls: string }> = {
  normal: { label: 'Normal', cls: 'bg-[#1e222a] border-[#475569] text-[#cbd5e1]' },
  uncommon: { label: 'Uncommon', cls: 'bg-[#132a1b] border-[#22c55e] text-[#86efac]' },
  rare: { label: 'Rare', cls: 'bg-[#122238] border-[#3b82f6] text-[#93c5fd]' },
  epic: { label: 'Epic', cls: 'bg-[#251738] border-[#a855f7] text-[#d8b4fe]' },
  legendary: { label: 'Legendary', cls: 'bg-[#33220d] border-[#f59e0b] text-[#fcd34d]' },
};

const WAIT_CONDITION_OPTIONS: ReadonlyArray<{
  type: CapytorioTrainWaitConditionType;
  label: string;
}> = [
  { type: 'full_cargo', label: 'Full Cargo' },
  { type: 'empty_cargo', label: 'Empty Cargo' },
  { type: 'time_passed', label: 'Time Passed (s)' },
  { type: 'inactivity', label: 'Inactivity (s)' },
  { type: 'item_count', label: 'Item Count' },
  { type: 'fluid_count', label: 'Fluid Count' },
  { type: 'circuit_condition', label: 'Circuit' },
];

const INTERRUPT_TRIGGER_OPTIONS: ReadonlyArray<{
  type: CapytorioTrainInterruptTriggerType;
  label: string;
  defaultStation: string;
}> = [
  { type: 'fuel_low', label: 'Fuel < Threshold', defaultStation: 'Refuel Depot' },
  { type: 'cargo_empty', label: 'Cargo Empty', defaultStation: 'Loading Depot' },
  { type: 'cargo_full', label: 'Cargo Full', defaultStation: 'Unload Depot' },
  { type: 'item_count', label: 'Item Count', defaultStation: 'Iron Drop' },
  { type: 'fluid_count', label: 'Fluid Count', defaultStation: 'Fluid Drop' },
  {
    type: 'destination_full_or_no_path',
    label: 'Dest Full / No Path',
    defaultStation: 'Stacker',
  },
  { type: 'circuit_condition', label: 'Circuit Signal', defaultStation: 'Dispatch' },
  { type: 'any_item_wildcard', label: '[Any Item] Wildcard', defaultStation: '[item] Drop' },
  { type: 'any_fluid_wildcard', label: '[Any Fluid] Wildcard', defaultStation: '[fluid] Drop' },
];

type InspectorTab = 'schedule' | 'interrupts' | 'map' | 'stock';

function formatTrainStateLabel(train: CapytorioTrainState): string {
  if (train.holdForBotUpgrade) return 'Waiting for upgrade';
  switch (train.state) {
    case 'moving':
      return 'Moving';
    case 'wait_station':
      return 'At Station';
    case 'wait_signal':
      return 'Wait Signal';
    case 'no_path':
      return 'No Path';
    case 'stopped':
    default:
      return 'Stopped';
  }
}

function formatWaitCondition(wc: CapytorioTrainWaitCondition): string {
  switch (wc.type) {
    case 'full_cargo':
      return 'Full Cargo';
    case 'empty_cargo':
      return 'Empty Cargo';
    case 'time_passed':
      return `Time ${wc.seconds ?? 10}s`;
    case 'inactivity':
      return `Idle ${wc.seconds ?? 5}s`;
    case 'item_count':
      return `${wc.itemId ?? 'iron_ore'} ${wc.comparator ?? '>='} ${wc.count ?? 50}`;
    case 'fluid_count':
      return `${wc.fluidId ?? 'water'} ${wc.comparator ?? '>='} ${wc.count ?? 1000}`;
    case 'circuit_condition':
      return `Circuit ${wc.signalId ?? 'signal_check'} ${wc.comparator ?? '>'} ${wc.count ?? 0}`;
  }
}

function formatInterruptTrigger(intr: CapytorioTrainInterrupt): string {
  switch (intr.triggerType) {
    case 'fuel_low':
      return `Fuel < ${intr.threshold ?? 10}`;
    case 'cargo_empty':
      return 'Cargo Empty';
    case 'cargo_full':
      return 'Cargo Full';
    case 'item_count':
      return `Item ${intr.itemId ?? 'iron_ore'} ${intr.comparator ?? '>='} ${intr.threshold ?? 100}`;
    case 'fluid_count':
      return `Fluid ${intr.fluidId ?? 'water'} ${intr.comparator ?? '>='} ${intr.threshold ?? 5000}`;
    case 'destination_full_or_no_path':
      return 'Dest Full / No Path';
    case 'circuit_condition':
      return `Circuit ${intr.signalId ?? 'signal_check'} ${intr.comparator ?? '>'} ${intr.threshold ?? 0}`;
    case 'any_item_wildcard':
      return '[Any Item] Wildcard';
    case 'any_fluid_wildcard':
      return '[Any Fluid] Wildcard';
  }
}

export interface CapytorioTrainInspectorModalProps {
  train: CapytorioTrainState;
  allTrainStops: ReadonlyArray<{
    id: number;
    name: string;
    trainLimit: number;
    priority?: number;
    gx?: number;
    gz?: number;
    enabled?: boolean;
  }>;
  allTrainGroups?: ReadonlyArray<string>;
  railMapSegments?: ReadonlyArray<{
    id: number;
    gx: number;
    gz: number;
    dir16: number;
    elevated: boolean;
  }>;
  onClose: () => void;
  onSetTrainMode: (trainId: number, mode: CapytorioTrainMode) => void;
  onSetTrainGroup: (trainId: number, groupName: string | null) => void;
  onApplyQuickPreset: (
    trainId: number,
    preset: CapytorioTrainQuickPreset,
    stationA?: string,
    stationB?: string
  ) => void;
  onUpdateTrainSchedule: (trainId: number, schedule: CapytorioTrainSchedule) => void;
  onAddTrainInterrupt: (trainId: number, interrupt: CapytorioTrainInterrupt) => void;
  onRemoveTrainInterrupt: (trainId: number, interruptId: string) => void;
  onAddTemporaryRailStop?: (trainId: number, gx: number, gz: number, waitSeconds?: number) => void;
  onStartGoHereMapPick?: (trainId: number) => void;
  onCancelRollingStockUpgrade?: (trainId: number, carId?: number) => void;
  onSetCargoWagonSlotLimit?: (trainId: number, carId: number, limit: number | null) => void;
  isEmbarked?: boolean;
  onEmbarkTrain?: (trainId: number) => void;
  onDisembarkTrain?: () => void;
  onCoupleTrain?: (trainId: number) => void;
  onDecoupleTrain?: (trainId: number, splitAfterCarIndex: number) => void;
  onRefuelTrain?: (trainId: number) => void;
}

export const CapytorioTrainInspectorModal: React.FC<CapytorioTrainInspectorModalProps> = ({
  train,
  allTrainStops,
  allTrainGroups = [],
  railMapSegments = [],
  onClose,
  onSetTrainMode,
  onSetTrainGroup,
  onApplyQuickPreset,
  onUpdateTrainSchedule,
  onAddTrainInterrupt,
  onRemoveTrainInterrupt,
  onAddTemporaryRailStop,
  onStartGoHereMapPick,
  onCancelRollingStockUpgrade,
  onSetCargoWagonSlotLimit,
  isEmbarked = false,
  onEmbarkTrain,
  onDisembarkTrain,
  onCoupleTrain,
  onDecoupleTrain,
  onRefuelTrain,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('schedule');
  const [groupDraft, setGroupDraft] = useState<string>(train.groupName ?? '');
  const [newStopName, setNewStopName] = useState<string>(allTrainStops[0]?.name ?? '');
  const [newWaitType, setNewWaitType] = useState<CapytorioTrainWaitConditionType>('full_cargo');
  const [newInterruptType, setNewInterruptType] =
    useState<CapytorioTrainInterruptTriggerType>('fuel_low');
  const [newInterruptStation, setNewInterruptStation] = useState<string>('Refuel Depot');
  const [newInterruptThreshold, setNewInterruptThreshold] = useState<number>(10);
  const [newInterruptItemOrSignal, setNewInterruptItemOrSignal] = useState<string>('iron_ore');
  const [newInterruptComparator, setNewInterruptComparator] = useState<CircuitComparator>('>=');
  const [newInterruptWaitSec, setNewInterruptWaitSec] = useState<number>(5);
  const [mobileGoHereTapMode, setMobileGoHereTapMode] = useState<boolean>(false);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setGroupDraft(train.groupName ?? '');
  }, [train.id, train.groupName]);

  useEffect(() => {
    if (!newStopName && allTrainStops.length > 0) {
      setNewStopName(allTrainStops[0].name);
    }
  }, [allTrainStops, newStopName]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const locoCount = train.cars.filter((c) => c.kind === 'locomotive').length;
  const cargoCount = train.cars.filter((c) => c.kind === 'cargo_wagon').length;
  const fluidCount = train.cars.filter((c) => c.kind === 'fluid_wagon').length;
  const artilleryCount = train.cars.filter((c) => c.kind === 'artillery_wagon').length;
  const hasPendingUpgrades = train.cars.some((c) => Boolean(c.markedUpgradeQuality));
  const isAuto = train.mode === 'automatic';

  const uniqueStopNames: string[] = [];
  const seenStops = new Set<string>();
  for (let i = 0; i < allTrainStops.length; i++) {
    const nm = allTrainStops[i].name;
    if (!seenStops.has(nm)) {
      seenStops.add(nm);
      uniqueStopNames.push(nm);
    }
  }

  const handleAddStop = () => {
    const trimmed = newStopName.trim();
    if (!trimmed) return;
    const nextStop: CapytorioTrainScheduleStop = {
      stationName: trimmed,
      waitConditions: [{ type: 'full_cargo' }],
    };
    onUpdateTrainSchedule(train.id, {
      stops: [...train.schedule.stops, nextStop],
      interrupts: train.schedule.interrupts,
    });
  };

  const handleRemoveStop = (idx: number) => {
    onUpdateTrainSchedule(train.id, {
      stops: train.schedule.stops.filter((_, i) => i !== idx),
      interrupts: train.schedule.interrupts,
    });
  };

  const handleAddWaitCondition = (stopIdx: number) => {
    const nextStops = train.schedule.stops.map((s, idx) => {
      if (idx !== stopIdx) return s;
      const cond: CapytorioTrainWaitCondition = {
        type: newWaitType,
        compareType: s.waitConditions.length > 0 ? 'OR' : 'AND',
        seconds: newWaitType === 'time_passed' ? 10 : newWaitType === 'inactivity' ? 5 : undefined,
        count:
          newWaitType === 'item_count'
            ? 50
            : newWaitType === 'fluid_count'
              ? 1000
              : newWaitType === 'circuit_condition'
                ? 1
                : undefined,
        comparator:
          newWaitType === 'item_count' ||
          newWaitType === 'fluid_count' ||
          newWaitType === 'circuit_condition'
            ? '>='
            : undefined,
      };
      return {
        ...s,
        waitConditions: [...s.waitConditions, cond],
      };
    });
    onUpdateTrainSchedule(train.id, {
      stops: nextStops,
      interrupts: train.schedule.interrupts,
    });
  };

  const handleToggleWaitCompare = (stopIdx: number, condIdx: number) => {
    const nextStops: CapytorioTrainScheduleStop[] = train.schedule.stops.map((s, idx) => {
      if (idx !== stopIdx) return s;
      return {
        ...s,
        waitConditions: s.waitConditions.map((c, ci) =>
          ci === condIdx
            ? { ...c, compareType: (c.compareType === 'OR' ? 'AND' : 'OR') as 'AND' | 'OR' }
            : c
        ),
      };
    });
    onUpdateTrainSchedule(train.id, {
      stops: nextStops,
      interrupts: train.schedule.interrupts,
    });
  };

  const handleRemoveWaitCondition = (stopIdx: number, condIdx: number) => {
    const nextStops = train.schedule.stops.map((s, idx) => {
      if (idx !== stopIdx) return s;
      return {
        ...s,
        waitConditions: s.waitConditions.filter((_, ci) => ci !== condIdx),
      };
    });
    onUpdateTrainSchedule(train.id, {
      stops: nextStops,
      interrupts: train.schedule.interrupts,
    });
  };

  const handleAddInterrupt = () => {
    const opt =
      INTERRUPT_TRIGGER_OPTIONS.find((o) => o.type === newInterruptType) ??
      INTERRUPT_TRIGGER_OPTIONS[0];
    const targetStation = newInterruptStation.trim() || opt.defaultStation;
    const intr: CapytorioTrainInterrupt = {
      id: `intr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `${opt.label} -> ${targetStation}`,
      triggerType: newInterruptType,
      threshold: Number.isFinite(newInterruptThreshold) ? newInterruptThreshold : 10,
      ...(newInterruptType === 'item_count'
        ? {
            itemId: (newInterruptItemOrSignal.trim() || 'iron_ore') as CapytorioItemId,
            comparator: newInterruptComparator,
          }
        : {}),
      ...(newInterruptType === 'fluid_count'
        ? {
            fluidId: (newInterruptItemOrSignal.trim() || 'water') as CapytorioFluidId,
            comparator: newInterruptComparator,
          }
        : {}),
      ...(newInterruptType === 'circuit_condition'
        ? {
            signalId: newInterruptItemOrSignal.trim() || 'signal_check',
            comparator: newInterruptComparator,
          }
        : {}),
      targetStationPattern: targetStation,
      waitConditions: [
        { type: 'inactivity', seconds: Math.max(1, Math.floor(newInterruptWaitSec || 5)) },
      ],
      enabled: true,
    };
    onAddTrainInterrupt(train.id, intr);
  };

  // Compute 2D schematic bounds for Map / Go Here canvas
  const computeMapTransform = (w: number, h: number) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < railMapSegments.length; i++) {
      const s = railMapSegments[i];
      if (s.gx < minX) minX = s.gx;
      if (s.gx > maxX) maxX = s.gx;
      if (s.gz < minZ) minZ = s.gz;
      if (s.gz > maxZ) maxZ = s.gz;
    }
    for (let i = 0; i < train.cars.length; i++) {
      const gx = train.cars[i].lx / 2.5;
      const gz = train.cars[i].lz / 2.5;
      if (gx < minX) minX = gx;
      if (gx > maxX) maxX = gx;
      if (gz < minZ) minZ = gz;
      if (gz > maxZ) maxZ = gz;
    }
    if (!Number.isFinite(minX)) {
      minX = -20;
      maxX = 20;
      minZ = -20;
      maxZ = 20;
    }
    const pad = 12;
    const spanX = Math.max(20, maxX - minX + 12);
    const spanZ = Math.max(20, maxZ - minZ + 12);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    return {
      toCanvas: (gx: number, gz: number) => ({
        x: w * 0.5 + (gx - cx) * scale,
        y: h * 0.5 + (gz - cz) * scale,
      }),
      toGrid: (x: number, y: number) => ({
        gx: Math.round(cx + (x - w * 0.5) / scale),
        gz: Math.round(cz + (y - h * 0.5) / scale),
      }),
    };
  };

  useEffect(() => {
    if (activeTab !== 'map') return;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0e1117';
    ctx.fillRect(0, 0, w, h);

    const { toCanvas } = computeMapTransform(w, h);
    // Draw rail segments
    for (let i = 0; i < railMapSegments.length; i++) {
      const s = railMapSegments[i];
      const pt = toCanvas(s.gx, s.gz);
      ctx.fillStyle = s.elevated ? '#38bdf8' : '#64748b';
      ctx.fillRect(pt.x - 1.5, pt.y - 1.5, 3, 3);
    }
    // Draw named train stops
    ctx.font = '10px monospace';
    for (let i = 0; i < allTrainStops.length; i++) {
      const st = allTrainStops[i];
      if (st.gx === undefined || st.gz === undefined) continue;
      const pt = toCanvas(st.gx, st.gz);
      ctx.fillStyle = st.enabled === false ? '#ef4444' : '#f4b054';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e6e8ec';
      ctx.fillText(st.name, pt.x + 6, pt.y + 3);
    }
    // Draw current train cars
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      const pt = toCanvas(car.lx / 2.5, car.lz / 2.5);
      ctx.fillStyle = i === 0 ? '#22c55e' : '#86efac';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, i === 0 ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [activeTab, railMapSegments, allTrainStops, train.cars]);

  const handleSchematicClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onAddTemporaryRailStop) return;
    if (!e.ctrlKey && !e.metaKey && !mobileGoHereTapMode) return;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const { toGrid } = computeMapTransform(canvas.width, canvas.height);
    const { gx, gz } = toGrid(x, y);
    onAddTemporaryRailStop(train.id, gx, gz, 5);
  };

  return (
    <div
      data-testid="capytorio-train-inspector-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Train Inspector: ${train.name}`}
      onClick={(e) => e.stopPropagation()}
      className={`${PANEL_FRAME} w-full max-w-[min(660px,calc(100vw-1rem))] max-h-full flex flex-col overflow-hidden overflow-x-hidden text-[#e6e8ec]`}
    >
      {/* Header */}
      <div className={HEADER_BAR}>
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Route className="w-4 h-4 text-[#f4b054] shrink-0" />
          <span className="text-xs font-bold tracking-wider uppercase text-[#f4b054] truncate">
            {train.name}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-[2px] border text-[9.5px] font-mono shrink-0 ${
              train.holdForBotUpgrade
                ? 'bg-[#33220d] border-[#f59e0b] text-[#fcd34d] font-bold'
                : 'bg-[#14171d] border-[#3a3f4b] text-[#93c5fd]'
            }`}
          >
            {formatTrainStateLabel(train)}
          </span>
          <div className="flex flex-wrap items-center gap-1 text-[9.5px] font-mono text-[#b4bac6]">
            {locoCount > 0 && (
              <span className="px-1 py-0.5 rounded bg-[#2a2217] border border-[#a16207]/60 text-[#fcd34d]">
                Locomotive ×{locoCount}
              </span>
            )}
            {cargoCount > 0 && (
              <span className="px-1 py-0.5 rounded bg-[#1d242d] border border-[#475569] text-[#cbd5e1]">
                Cargo ×{cargoCount}
              </span>
            )}
            {fluidCount > 0 && (
              <span className="px-1 py-0.5 rounded bg-[#142533] border border-[#0284c7]/60 text-[#7dd3fc]">
                Fluid ×{fluidCount}
              </span>
            )}
            {artilleryCount > 0 && (
              <span className="px-1 py-0.5 rounded bg-[#321b18] border border-[#ea580c]/60 text-[#fdba74]">
                Artillery ×{artilleryCount}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {locoCount > 0 && (onEmbarkTrain || onDisembarkTrain) && (
            <button
              type="button"
              data-testid="capytorio-train-inspector-board-btn"
              onClick={() => {
                if (isEmbarked) {
                  onDisembarkTrain?.();
                } else {
                  onEmbarkTrain?.(train.id);
                  onClose();
                }
              }}
              className={`h-7 px-2.5 rounded-[2px] text-[10.5px] font-mono flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                isEmbarked ? BTN_IDLE : BTN_ACTIVE
              }`}
            >
              <TrainFront className="w-3 h-3 shrink-0" />
              <span>{isEmbarked ? 'Exit Train' : 'Board & Drive'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="capytorio-train-mode-toggle"
            aria-pressed={isAuto}
            onClick={() => onSetTrainMode(train.id, isAuto ? 'manual' : 'automatic')}
            className={`h-7 px-2.5 rounded-[2px] text-[10.5px] font-mono flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              isAuto
                ? 'bg-[#204225] hover:bg-[#28542e] border border-[#45b649] text-[#86ef92] font-bold'
                : BTN_IDLE
            }`}
          >
            {isAuto ? (
              <Play className="w-3 h-3 shrink-0" />
            ) : (
              <Square className="w-3 h-3 shrink-0" />
            )}
            <span>{isAuto ? 'Automatic' : 'Manual'}</span>
          </button>

          <button
            type="button"
            aria-label="Close Train Inspector"
            onClick={onClose}
            className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer shrink-0 ${BTN_IDLE}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Accessible Single-Row Tablist */}
      <div
        role="tablist"
        aria-label="Train Inspector sections"
        className="flex items-center gap-0.5 px-2.5 bg-[#23262d] border-b border-[#121317] overflow-x-auto shrink-0 font-mono text-[10.5px]"
      >
        {(
          [
            { id: 'schedule', label: `Schedule (${train.schedule.stops.length})` },
            { id: 'interrupts', label: `Interrupts (${train.schedule.interrupts.length})` },
            { id: 'map', label: 'Map / Go Here' },
            { id: 'stock', label: `Rolling Stock (${train.cars.length})` },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`relative px-2.5 py-2 shrink-0 cursor-pointer transition-colors ${
                selected ? 'text-[#f4b054] font-semibold' : 'text-[#9aa0ac] hover:text-[#e6e8ec]'
              }`}
            >
              <span>{tab.label}</span>
              {selected && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-1 bottom-0 border-b-[3px] border-[#e58926]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Upgrade Hold Status Banner */}
      {(train.holdForBotUpgrade || hasPendingUpgrades) && (
        <div className="px-3 py-1.5 bg-[#2f200b] border-b border-[#8b4f0f] flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
          <span className="text-[#fcd34d] font-semibold">
            {train.holdForBotUpgrade
              ? 'Waiting for upgrade — holding at station until Worker Bee swaps marked car(s)'
              : 'Rolling stock marked for quality upgrade (will hold at next Train Stop)'}
          </span>
          {onCancelRollingStockUpgrade && (
            <button
              type="button"
              onClick={() => onCancelRollingStockUpgrade(train.id)}
              className={`h-6 px-2 rounded-[2px] cursor-pointer ${BTN_IDLE}`}
            >
              Cancel Upgrade
            </button>
          )}
        </div>
      )}

      {/* Scrollable Content */}
      <div
        onWheel={(e) => e.stopPropagation()}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y p-2.5 space-y-2.5 text-[11px]"
      >
        {/* Schedule Tab: Train Group, Quick Presets & Schedule Stops */}
        <div role="tabpanel" hidden={activeTab !== 'schedule'} className="space-y-2.5">
        {/* Train Group & Quick Presets */}
        <div className={`${WELL} p-2 space-y-2`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              htmlFor={`train-group-${train.id}`}
              className="text-[10px] font-mono uppercase text-[#9aa0ac] shrink-0"
            >
              Train Group:
            </label>
            <input
              id={`train-group-${train.id}`}
              type="text"
              data-testid="capytorio-train-group-input"
              value={groupDraft}
              onChange={(e) => setGroupDraft(e.target.value)}
              placeholder="e.g. Iron Ore Haulers"
              className="flex-1 min-w-[110px] h-7 px-2 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[10.5px] font-mono text-[#e6e8ec]"
            />
            {allTrainGroups.length > 0 && (
              <select
                aria-label="Choose existing train group"
                value={allTrainGroups.includes(groupDraft) ? groupDraft : ''}
                onChange={(e) => {
                  const chosen = e.target.value;
                  if (chosen) {
                    setGroupDraft(chosen);
                    onSetTrainGroup(train.id, chosen);
                  }
                }}
                className="h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec] max-w-[130px]"
              >
                <option value="">Groups...</option>
                {allTrainGroups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => onSetTrainGroup(train.id, groupDraft.trim() || null)}
              className={`h-7 px-2 rounded-[2px] text-[10px] font-mono cursor-pointer shrink-0 ${BTN_IDLE}`}
            >
              Apply
            </button>
            {train.groupName && (
              <button
                type="button"
                onClick={() => {
                  setGroupDraft('');
                  onSetTrainGroup(train.id, null);
                }}
                className={`h-7 px-2 rounded-[2px] text-[10px] font-mono cursor-pointer shrink-0 ${BTN_IDLE}`}
              >
                Leave
              </button>
            )}
          </div>

          <div className="space-y-1 border-t border-[#262a33] pt-2">
            <div className="text-[9.5px] font-mono uppercase text-[#9aa0ac]">
              1-Tap Quick Presets
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="capytorio-train-preset-load-unload"
                onClick={() => onApplyQuickPreset(train.id, 'load_unload')}
                className={`h-7 px-2.5 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer ${BTN_ACTIVE}`}
              >
                <Zap className="w-3 h-3 shrink-0" />
                <span>Load Full -&gt; Unload Empty</span>
              </button>

              <button
                type="button"
                data-testid="capytorio-train-preset-refuel"
                onClick={() => onApplyQuickPreset(train.id, 'refuel_interrupt')}
                className={`h-7 px-2.5 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer ${BTN_IDLE}`}
              >
                <Fuel className="w-3 h-3 shrink-0 text-[#f4b054]" />
                <span>+ Refuel Interrupt (Fuel &lt; 10)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Schedule Stops Editor */}
        <div className={`${WELL} p-2 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#f4b054]">
              Schedule Stops ({train.schedule.stops.length})
            </span>
            <span className="text-[9.5px] font-mono text-[#8e95a2]">
              Speed {Math.abs(train.speedMps).toFixed(1)} m/s
            </span>
          </div>

          {train.schedule.stops.length === 0 ? (
            <p className="text-[10px] text-[#8e95a2] font-mono">
              No stops yet. Use a Quick Preset or add a station below.
            </p>
          ) : (
            <div className="space-y-1.5">
              {train.schedule.stops.map((stop, stopIdx) => {
                const isCurrent = stopIdx === train.currentStopIndex && isAuto;
                return (
                  <div
                    key={`${stop.stationName}_${stopIdx}`}
                    className={`p-1.5 rounded-[2px] border space-y-1.5 ${
                      isCurrent
                        ? 'bg-[#22291f] border-[#45b649]/70'
                        : 'bg-[#121418] border-[#2c303a]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0 font-mono">
                        <span className="text-[9.5px] text-[#8e95a2] tabular-nums">
                          #{stopIdx + 1}
                        </span>
                        <span className="text-[11px] font-semibold text-[#e6e8ec] truncate">
                          {stop.stationName}
                        </span>
                        {stop.temporary && (
                          <span className="px-1 py-0.5 rounded bg-[#1e293b] text-[8.5px] text-[#7dd3fc]">
                            TEMP
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveStop(stopIdx)}
                        aria-label={`Remove stop ${stop.stationName}`}
                        className="w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer bg-[#3a1a1a] hover:bg-[#562424] border border-[#8e3a36] text-[#f7a8a3] shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {stop.waitConditions.map((wc, ci) => (
                        <div
                          key={ci}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#1e222b] border border-[#3a404e] text-[9.5px] font-mono"
                        >
                          {ci > 0 && (
                            <button
                              type="button"
                              onClick={() => handleToggleWaitCompare(stopIdx, ci)}
                              className="px-1 rounded bg-[#2d3240] text-[#f4b054] font-bold cursor-pointer"
                            >
                              {wc.compareType ?? 'AND'}
                            </button>
                          )}
                          <span>{formatWaitCondition(wc)}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveWaitCondition(stopIdx, ci)}
                            aria-label="Remove wait condition"
                            className="text-[#9aa0ac] hover:text-[#f87171] cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}

                      <div className="inline-flex items-center gap-1">
                        <select
                          aria-label={`Wait condition type for ${stop.stationName}`}
                          value={newWaitType}
                          onChange={(e) =>
                            setNewWaitType(e.target.value as CapytorioTrainWaitConditionType)
                          }
                          className="h-6 px-1 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[9.5px] font-mono text-[#e6e8ec]"
                        >
                          {WAIT_CONDITION_OPTIONS.map((opt) => (
                            <option key={opt.type} value={opt.type}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleAddWaitCondition(stopIdx)}
                          className={`h-6 px-1.5 rounded-[2px] text-[9.5px] font-mono flex items-center gap-0.5 cursor-pointer ${BTN_IDLE}`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Wait</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add Stop Bar */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#262a33]">
            {uniqueStopNames.length > 0 && (
              <select
                aria-label="Pick existing train stop"
                value={uniqueStopNames.includes(newStopName) ? newStopName : ''}
                onChange={(e) => {
                  if (e.target.value) setNewStopName(e.target.value);
                }}
                className="h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec] max-w-[160px]"
              >
                <option value="">Pick station...</option>
                {uniqueStopNames.map((nm) => (
                  <option key={nm} value={nm}>
                    {nm}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={newStopName}
              onChange={(e) => setNewStopName(e.target.value)}
              placeholder="Station name"
              className="flex-1 min-w-[100px] h-7 px-2 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[10px] font-mono text-[#e6e8ec]"
            />
            <button
              type="button"
              onClick={handleAddStop}
              className={`h-7 px-2 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer shrink-0 ${BTN_IDLE}`}
            >
              <Plus className="w-3 h-3" />
              <span>Add Stop</span>
            </button>
          </div>
        </div>
        </div>

        {/* Interrupts Tab */}
        <div role="tabpanel" hidden={activeTab !== 'interrupts'} className="space-y-2.5">
          <div className={`${WELL} p-2 space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#38bdf8]">
                Interrupts ({train.schedule.interrupts.length})
              </span>
              <span className="text-[9px] font-mono text-[#8e95a2]">
                Evaluated on stop departure · [item] / [fluid] wildcards
              </span>
            </div>

            {train.schedule.interrupts.length === 0 ? (
              <p className="text-[10px] text-[#8e95a2] font-mono">
                No interrupts configured. Add a Fuel Low, Cargo, Circuit, or Wildcard interrupt below.
              </p>
            ) : (
              <div className="space-y-1">
                {train.schedule.interrupts.map((intr) => (
                  <div
                    key={intr.id}
                    className="px-2 py-1 rounded-[2px] bg-[#12151c] border border-[#2d3442] flex items-center justify-between gap-2 font-mono text-[10px]"
                  >
                    <div className="min-w-0">
                      <div className="text-[#e6e8ec] font-semibold truncate">{intr.name}</div>
                      <div className="text-[9px] text-[#9aa0ac] truncate">
                        {formatInterruptTrigger(intr)} -&gt;{' '}
                        <span className="text-[#7dd3fc]">{intr.targetStationPattern}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveTrainInterrupt(train.id, intr.id)}
                      aria-label={`Remove interrupt ${intr.name}`}
                      className="w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer bg-[#3a1a1a] hover:bg-[#562424] border border-[#8e3a36] text-[#f7a8a3] shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <fieldset className="space-y-1.5 pt-2 border-t border-[#262a33]">
              <legend className="text-[9.5px] font-mono uppercase text-[#9aa0ac]">
                Add Schedule Interrupt
              </legend>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Interrupt trigger type"
                  value={newInterruptType}
                  onChange={(e) => {
                    const nextType = e.target.value as CapytorioTrainInterruptTriggerType;
                    setNewInterruptType(nextType);
                    const opt = INTERRUPT_TRIGGER_OPTIONS.find((o) => o.type === nextType);
                    if (opt) setNewInterruptStation(opt.defaultStation);
                  }}
                  className="h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec] max-w-[175px]"
                >
                  {INTERRUPT_TRIGGER_OPTIONS.map((opt) => (
                    <option key={opt.type} value={opt.type}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {(newInterruptType === 'item_count' ||
                  newInterruptType === 'fluid_count' ||
                  newInterruptType === 'circuit_condition') && (
                  <>
                    <input
                      type="text"
                      aria-label="Interrupt item, fluid, or signal ID"
                      value={newInterruptItemOrSignal}
                      onChange={(e) => setNewInterruptItemOrSignal(e.target.value)}
                      placeholder={
                        newInterruptType === 'fluid_count'
                          ? 'fluid_id'
                          : newInterruptType === 'circuit_condition'
                            ? 'signal_id'
                            : 'item_id'
                      }
                      className="w-24 h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec]"
                    />
                    <select
                      aria-label="Interrupt comparator"
                      value={newInterruptComparator}
                      onChange={(e) =>
                        setNewInterruptComparator(e.target.value as CircuitComparator)
                      }
                      className="h-7 px-1 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec]"
                    >
                      <option value=">=">&gt;=</option>
                      <option value=">">&gt;</option>
                      <option value="<=">&lt;=</option>
                      <option value="<">&lt;</option>
                      <option value="=">=</option>
                      <option value="!=">!=</option>
                    </select>
                  </>
                )}
                {(newInterruptType === 'fuel_low' ||
                  newInterruptType === 'item_count' ||
                  newInterruptType === 'fluid_count' ||
                  newInterruptType === 'circuit_condition') && (
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label="Interrupt threshold"
                    value={newInterruptThreshold}
                    onChange={(e) => setNewInterruptThreshold(Number(e.target.value) || 0)}
                    className="w-16 h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec] tabular-nums"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  aria-label="Interrupt target station"
                  value={newInterruptStation}
                  onChange={(e) => setNewInterruptStation(e.target.value)}
                  placeholder="Target station pattern"
                  className="flex-1 min-w-[120px] h-7 px-2 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#38bdf8] focus:outline-none text-[10px] font-mono text-[#e6e8ec]"
                />
                <label className="inline-flex items-center gap-1 text-[9.5px] font-mono text-[#9aa0ac]">
                  <span>Idle(s)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={300}
                    value={newInterruptWaitSec}
                    onChange={(e) => setNewInterruptWaitSec(Math.max(1, Number(e.target.value) || 5))}
                    className="w-12 h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] text-[10px] font-mono text-[#e6e8ec] tabular-nums"
                  />
                </label>
                <button
                  type="button"
                  data-testid="capytorio-train-add-interrupt-btn"
                  onClick={handleAddInterrupt}
                  className={`h-7 px-2.5 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer shrink-0 ${BTN_IDLE}`}
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
            </fieldset>
          </div>
        </div>

        {/* Map / Temporary Go Here Tab */}
        <div role="tabpanel" hidden={activeTab !== 'map'} className="space-y-2.5">
          <div className={`${WELL} p-2 space-y-2`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#38bdf8] flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                <span>Temporary Rail Navigation (5s Stop)</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="capytorio-train-go-here-tap-toggle"
                  onClick={() => setMobileGoHereTapMode((v) => !v)}
                  className={`h-6 px-2 rounded-[2px] text-[9.5px] font-mono flex items-center gap-1 cursor-pointer ${
                    mobileGoHereTapMode ? BTN_ACTIVE : BTN_IDLE
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>{mobileGoHereTapMode ? 'Go Here: ON' : 'Go Here Tap'}</span>
                </button>
                {onStartGoHereMapPick && (
                  <button
                    type="button"
                    data-testid="capytorio-train-go-here-3d-btn"
                    onClick={() => {
                      onStartGoHereMapPick(train.id);
                      onClose();
                    }}
                    className={`h-6 px-2 rounded-[2px] text-[9.5px] font-mono flex items-center gap-1 cursor-pointer ${BTN_IDLE}`}
                  >
                    <MapPin className="w-3 h-3 text-[#38bdf8]" />
                    <span>Pick on 3D Map</span>
                  </button>
                )}
              </div>
            </div>

            <p className="text-[9.5px] font-mono text-[#9aa0ac]">
              Ctrl+Click any track on the schematic below (or enable Go Here Tap on mobile) to
              insert a one-time 5s temporary stop.
            </p>

            <canvas
              ref={mapCanvasRef}
              width={560}
              height={220}
              onClick={handleSchematicClick}
              data-testid="capytorio-train-schematic-canvas"
              className={`w-full h-[220px] rounded-[2px] border border-[#2d3340] bg-[#0b0e14] ${
                mobileGoHereTapMode ? 'cursor-crosshair' : 'cursor-pointer'
              }`}
            />
          </div>
        </div>

        {/* Rolling Stock Tab */}
        <div role="tabpanel" hidden={activeTab !== 'stock'} className="space-y-2.5">
          <div className={`${WELL} p-2 space-y-1.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#c4c9d4]">
                <SlidersHorizontal className="w-3 h-3 text-[#f4b054]" />
                <span>Rolling Stock ({train.cars.length})</span>
              </div>
              <div className="flex items-center gap-1.5">
                {locoCount > 0 && onRefuelTrain && (
                  <button
                    type="button"
                    data-testid="capytorio-train-inspector-refuel-btn"
                    onClick={() => onRefuelTrain(train.id)}
                    className={`h-6 px-2 rounded-[2px] text-[9.5px] font-mono flex items-center gap-1 cursor-pointer ${BTN_IDLE}`}
                  >
                    <Fuel className="w-3 h-3 text-[#f59e0b]" />
                    <span>Refuel</span>
                  </button>
                )}
                {onCoupleTrain && (
                  <button
                    type="button"
                    data-testid="capytorio-train-inspector-couple-btn"
                    onClick={() => onCoupleTrain(train.id)}
                    title="Couple nearby wagon or locomotive on connected track"
                    className={`h-6 px-2 rounded-[2px] text-[9.5px] font-mono flex items-center gap-1 cursor-pointer ${BTN_IDLE}`}
                  >
                    <Link2 className="w-3 h-3 text-[#86ef92]" />
                    <span>Couple Nearby</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1">
              {train.cars.map((car, idx) => {
                const showDecoupleAfter =
                  Boolean(onDecoupleTrain) && idx < train.cars.length - 1;
                const quality = normalizeRailQuality(car.quality);
                const qStyle = QUALITY_BADGE_STYLE[quality];
                const upgradeTarget = car.markedUpgradeQuality
                  ? QUALITY_BADGE_STYLE[normalizeRailQuality(car.markedUpgradeQuality)]
                  : null;
                let carCard: React.ReactNode;

                if (car.kind === 'locomotive') {
                  const fuelEntries = Object.entries(car.fuelInventory ?? {}).filter(
                    ([, qty]) => (qty ?? 0) > 0
                  );
                  const totalFuel = fuelEntries.reduce((s, [, qty]) => s + (qty ?? 0), 0);
                  const burnPct = Math.max(
                    0,
                    Math.min(100, Math.round(((car.fuelEnergyRemainingMj ?? 0) / 8) * 100))
                  );
                  const statMult = getRailQualityStatMultiplier(quality);
                  carCard = (
                    <div className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2c303a] font-mono text-[10px] space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#fcd34d] font-semibold">
                            #{idx + 1} Locomotive
                          </span>
                          <span className={`px-1 py-0.25 rounded border text-[8.5px] ${qStyle.cls}`}>
                            {qStyle.label} ({Math.round(statMult * 100)}%)
                          </span>
                          {upgradeTarget && (
                            <span className="px-1 py-0.25 rounded border bg-[#33220d] border-[#f59e0b] text-[8.5px] text-[#fcd34d]">
                              -&gt; {upgradeTarget.label}
                            </span>
                          )}
                        </div>
                        <span className="text-[#9aa0ac] tabular-nums">
                          Fuel: {totalFuel} · Burn {burnPct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-[1px] bg-[#0b0d10] overflow-hidden">
                        <div
                          className="h-full bg-[#f59e0b]"
                          style={{ width: `${burnPct}%` }}
                        />
                      </div>
                    </div>
                  );
                } else if (car.kind === 'cargo_wagon') {
                  const cargoEntries = Object.entries(car.cargoInventory ?? {}).filter(
                    ([, qty]) => (qty ?? 0) > 0
                  );
                  const totalItems = cargoEntries.reduce((s, [, qty]) => s + (qty ?? 0), 0);
                  const maxSlots = getQualityCargoWagonSlots(quality);
                  const slotLimit = Math.min(maxSlots, car.cargoSlotLimit ?? maxSlots);
                  carCard = (
                    <div className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2c303a] font-mono text-[10px] space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#e6e8ec] font-semibold">
                            #{idx + 1} Cargo Wagon ({totalItems} items)
                          </span>
                          <span className={`px-1 py-0.25 rounded border text-[8.5px] ${qStyle.cls}`}>
                            {qStyle.label}
                          </span>
                          {upgradeTarget && (
                            <span className="px-1 py-0.25 rounded border bg-[#33220d] border-[#f59e0b] text-[8.5px] text-[#fcd34d]">
                              -&gt; {upgradeTarget.label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 tabular-nums">
                          <span className="text-[#9aa0ac]">
                            Slots: {slotLimit}/{maxSlots}
                          </span>
                          {onSetCargoWagonSlotLimit && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onSetCargoWagonSlotLimit(
                                    train.id,
                                    car.id,
                                    Math.max(1, slotLimit - 5)
                                  )
                                }
                                className={`h-5 px-1.5 rounded-[2px] text-[9px] cursor-pointer ${BTN_IDLE}`}
                              >
                                -5
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSetCargoWagonSlotLimit(
                                    train.id,
                                    car.id,
                                    slotLimit >= maxSlots ? null : Math.min(maxSlots, slotLimit + 5)
                                  )
                                }
                                className={`h-5 px-1.5 rounded-[2px] text-[9px] cursor-pointer ${BTN_IDLE}`}
                              >
                                +5
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                } else if (car.kind === 'artillery_wagon') {
                  const shellCount = Math.max(
                    0,
                    Math.floor(car.cargoInventory?.artillery_shell ?? 0)
                  );
                  const shellLimit = getCapytorioArtilleryWagonAmmoStackLimit();
                  const rangeMult = getRailQualityArtilleryRangeMultiplier(quality);
                  const shellPct = Math.max(
                    0,
                    Math.min(100, Math.round((shellCount / shellLimit) * 100))
                  );
                  carCard = (
                    <div className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2c303a] font-mono text-[10px] space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#fdba74] font-semibold">
                            #{idx + 1} Artillery Wagon
                          </span>
                          <span className={`px-1 py-0.25 rounded border text-[8.5px] ${qStyle.cls}`}>
                            {qStyle.label} ({Math.round(rangeMult * 100)}% range)
                          </span>
                          {upgradeTarget && (
                            <span className="px-1 py-0.25 rounded border bg-[#33220d] border-[#f59e0b] text-[8.5px] text-[#fcd34d]">
                              -&gt; {upgradeTarget.label}
                            </span>
                          )}
                        </div>
                        <span className="text-[#9aa0ac] tabular-nums">
                          Shells: {shellCount} / {shellLimit} (1 slot)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-[1px] bg-[#0b0d10] overflow-hidden">
                        <div
                          className="h-full bg-[#fb923c]"
                          style={{ width: `${shellPct}%` }}
                        />
                      </div>
                    </div>
                  );
                } else {
                  const fluidAmt = Math.round(car.fluidAmount ?? 0);
                  const fluidCap = getQualityFluidWagonCapacity(quality);
                  const fluidPct = Math.max(
                    0,
                    Math.min(100, Math.round((fluidAmt / Math.max(1, fluidCap)) * 100))
                  );
                  carCard = (
                    <div className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2c303a] font-mono text-[10px] space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#7dd3fc] font-semibold">
                            #{idx + 1} Fluid Wagon ({car.fluidId ?? 'Empty'})
                          </span>
                          <span className={`px-1 py-0.25 rounded border text-[8.5px] ${qStyle.cls}`}>
                            {qStyle.label}
                          </span>
                          {upgradeTarget && (
                            <span className="px-1 py-0.25 rounded border bg-[#33220d] border-[#f59e0b] text-[8.5px] text-[#fcd34d]">
                              -&gt; {upgradeTarget.label}
                            </span>
                          )}
                        </div>
                        <span className="text-[#9aa0ac] tabular-nums">
                          {fluidAmt.toLocaleString()} / {fluidCap.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-[1px] bg-[#0b0d10] overflow-hidden">
                        <div
                          className="h-full bg-[#38bdf8]"
                          style={{ width: `${fluidPct}%` }}
                        />
                      </div>
                    </div>
                  );
                }

                return (
                  <React.Fragment key={car.id}>
                    {carCard}
                    {showDecoupleAfter && (
                      <div className="flex items-center justify-center py-0.5">
                        <button
                          type="button"
                          data-testid={`capytorio-train-decouple-after-${idx}`}
                          onClick={() => onDecoupleTrain?.(train.id, idx)}
                          className="h-5 px-2 rounded-[2px] text-[9px] font-mono inline-flex items-center gap-1 cursor-pointer bg-[#2a1a1c] hover:bg-[#412327] border border-[#7f363c] text-[#fca5a5]"
                        >
                          <Unlink2 className="w-2.5 h-2.5 shrink-0" />
                          <span>Decouple between #{idx + 1} &amp; #{idx + 2}</span>
                        </button>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
