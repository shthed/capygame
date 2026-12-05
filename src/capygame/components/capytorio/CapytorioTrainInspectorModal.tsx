import React, { useEffect, useState } from 'react';
import {
  Fuel,
  Link2,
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
} from '../../engine/capytorio/CapytorioRailContracts';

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
  { type: 'fuel_low', label: 'Fuel Low (< 10)', defaultStation: 'Refuel' },
  {
    type: 'destination_full_or_no_path',
    label: 'Dest Full / No Path',
    defaultStation: 'Depot',
  },
  { type: 'circuit_condition', label: 'Circuit Signal', defaultStation: 'Dispatch' },
  { type: 'any_item_wildcard', label: '[Any Item] Wildcard', defaultStation: '[item] Drop' },
  { type: 'any_fluid_wildcard', label: '[Any Fluid] Wildcard', defaultStation: '[fluid] Drop' },
];

function formatTrainStateLabel(state: CapytorioTrainState['state']): string {
  switch (state) {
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
  allTrainStops: ReadonlyArray<{ id: number; name: string; trainLimit: number }>;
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
  onClose,
  onSetTrainMode,
  onSetTrainGroup,
  onApplyQuickPreset,
  onUpdateTrainSchedule,
  onAddTrainInterrupt,
  onRemoveTrainInterrupt,
  onSetCargoWagonSlotLimit,
  isEmbarked = false,
  onEmbarkTrain,
  onDisembarkTrain,
  onCoupleTrain,
  onDecoupleTrain,
  onRefuelTrain,
}) => {
  const [groupDraft, setGroupDraft] = useState<string>(train.groupName ?? '');
  const [newStopName, setNewStopName] = useState<string>(allTrainStops[0]?.name ?? '');
  const [newWaitType, setNewWaitType] = useState<CapytorioTrainWaitConditionType>('full_cargo');
  const [newInterruptType, setNewInterruptType] =
    useState<CapytorioTrainInterruptTriggerType>('fuel_low');
  const [newInterruptStation, setNewInterruptStation] = useState<string>('Refuel');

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
      threshold: newInterruptType === 'fuel_low' ? 10 : 0,
      targetStationPattern: targetStation,
      waitConditions: [{ type: 'inactivity', seconds: 5 }],
      enabled: true,
    };
    onAddTrainInterrupt(train.id, intr);
  };

  return (
    <div
      data-testid="capytorio-train-inspector-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Train Inspector: ${train.name}`}
      onClick={(e) => e.stopPropagation()}
      className={`${PANEL_FRAME} w-full max-w-[min(640px,calc(100vw-1rem))] max-h-full flex flex-col overflow-hidden overflow-x-hidden text-[#e6e8ec]`}
    >
      {/* Header */}
      <div className={HEADER_BAR}>
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Route className="w-4 h-4 text-[#f4b054] shrink-0" />
          <span className="text-xs font-bold tracking-wider uppercase text-[#f4b054] truncate">
            {train.name}
          </span>
          <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14171d] border border-[#3a3f4b] text-[9.5px] font-mono text-[#93c5fd] shrink-0">
            {formatTrainStateLabel(train.state)}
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

      {/* Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2.5 space-y-2.5 text-[11px]">
        {/* Train Group & Quick Presets */}
        <div className={`${WELL} p-2 space-y-2`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono uppercase text-[#9aa0ac] shrink-0">
              Train Group:
            </span>
            <input
              type="text"
              data-testid="capytorio-train-group-input"
              value={groupDraft}
              onChange={(e) => setGroupDraft(e.target.value)}
              placeholder="e.g. Iron Hauler"
              className="flex-1 min-w-[110px] h-7 px-2 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[10.5px] font-mono text-[#e6e8ec]"
            />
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

        {/* Interrupts Editor */}
        <div className={`${WELL} p-2 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#38bdf8]">
              Interrupts ({train.schedule.interrupts.length})
            </span>
            <span className="text-[9px] font-mono text-[#8e95a2]">
              Supports [item] / [fluid] wildcards
            </span>
          </div>

          {train.schedule.interrupts.length === 0 ? (
            <p className="text-[10px] text-[#8e95a2] font-mono">
              No interrupts configured. Add a Fuel Low or Wildcard interrupt below.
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

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#262a33]">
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
            <input
              type="text"
              value={newInterruptStation}
              onChange={(e) => setNewInterruptStation(e.target.value)}
              placeholder="Target station pattern"
              className="flex-1 min-w-[100px] h-7 px-2 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#38bdf8] focus:outline-none text-[10px] font-mono text-[#e6e8ec]"
            />
            <button
              type="button"
              onClick={handleAddInterrupt}
              className={`h-7 px-2 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer shrink-0 ${BTN_IDLE}`}
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Rolling Stock Summary & Coupler Controls */}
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
                carCard = (
                  <div className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2c303a] font-mono text-[10px] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#fcd34d] font-semibold">
                        #{idx + 1} Locomotive
                      </span>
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
                const slotLimit = car.cargoSlotLimit ?? 40;
                carCard = (
                  <div className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2c303a] font-mono text-[10px] space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[#e6e8ec] font-semibold">
                        #{idx + 1} Cargo Wagon ({totalItems} items)
                      </span>
                      <div className="flex items-center gap-1 tabular-nums">
                        <span className="text-[#9aa0ac]">Slots: {slotLimit}/40</span>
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
                                  slotLimit >= 40 ? null : Math.min(40, slotLimit + 5)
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
              } else {
                const fluidAmt = Math.round(car.fluidAmount ?? 0);
                const fluidPct = Math.max(0, Math.min(100, Math.round((fluidAmt / 50000) * 100)));
                carCard = (
                  <div className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2c303a] font-mono text-[10px] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#7dd3fc] font-semibold">
                        #{idx + 1} Fluid Wagon ({car.fluidId ?? 'Empty'})
                      </span>
                      <span className="text-[#9aa0ac] tabular-nums">
                        {fluidAmt.toLocaleString()} / 50,000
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
  );
};
