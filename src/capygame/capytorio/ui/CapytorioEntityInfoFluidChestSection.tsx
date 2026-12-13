import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  CAPYTORIO_CHEST_ITEMS_PER_SLOT,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  buildChestStorageSlots,
  getCapytorioChestSlotCount,
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioItemMeta,
} from '../core/CapytorioData';
import type {
  CapytorioInspectedMachineDetail,
  CapytorioInserterFilterMode,
  CapytorioInserterSpoilPriority,
} from '../sim/CapytorioFactoryEngine';
import {
  CapytorioItemIcon,
  CapytorioMachineIcon,
  CapytorioSlotTile,
} from './CapytorioSlotIcon';

const DIR_LABELS = ['N', 'E', 'S', 'W'] as const;

const FACTORIO_INFO_BTN =
  'bg-[#2b2e35] hover:bg-[#3a3f4a] border border-[#4a4f5b] border-b-[#121418] border-r-[#121418] text-[#e4e6eb]';

const FACTORIO_INFO_BTN_AMBER =
  'bg-[#e58926] hover:bg-[#ef9837] border border-[#f8c173] border-b-[#8b4f0f] border-r-[#8b4f0f] text-[#151618] font-bold';

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export interface CapytorioEntityInfoFluidChestSectionProps {
  machine: CapytorioInspectedMachineDetail;
  totalStored: number;
  filterableItems: CapytorioItemMeta[];
  selectedTool?: string;
  pocketItems: Partial<Record<CapytorioItemId, number>>;
  freeBuildMode: boolean;
  onFlushFluidAt?: (gx: number, gz: number, boxIndex?: number) => void;
  onSetPumpFilterAt?: (gx: number, gz: number, fluidId: CapytorioFluidId | null) => void;
  onSetInserterConfig?: (
    gx: number,
    gz: number,
    config: {
      filters?: string[];
      filterMode?: CapytorioInserterFilterMode;
      stackLimit?: number | null;
      spoilPriority?: CapytorioInserterSpoilPriority;
    }
  ) => void;
  onSetChestSlotLimit?: (gx: number, gz: number, slotLimit: number | null) => void;
  onDepositChestItem?: (gx: number, gz: number, itemId: CapytorioItemId, qty?: number) => void;
  onWithdrawChestItem?: (gx: number, gz: number, itemId: CapytorioItemId, qty?: number) => void;
}

export const CapytorioEntityInfoFluidChestSection: React.FC<CapytorioEntityInfoFluidChestSectionProps> =
  React.memo(
    ({
      machine: m,
      totalStored,
      filterableItems,
      selectedTool,
      pocketItems,
      freeBuildMode,
      onFlushFluidAt,
      onSetPumpFilterAt,
      onSetInserterConfig,
      onSetChestSlotLimit,
      onDepositChestItem,
      onWithdrawChestItem,
    }) => {
      const [chestPocketOpen, setChestPocketOpen] = useState<boolean>(false);
      const [chestMoveMode, setChestMoveMode] = useState<'1' | '10' | 'stack' | 'all'>('stack');

      return (
        <>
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
                                {chestPocketOpen ? '▾' : '▸'} Pocket Inventory (
                                {ownedPocketEntries.length})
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
        </>
      );
    }
  );
