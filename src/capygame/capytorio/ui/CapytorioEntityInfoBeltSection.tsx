import React from 'react';
import { Crosshair, Hand, Route, X } from 'lucide-react';
import {
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
  type CapytorioItemMeta,
} from '../core/CapytorioData';
import type {
  CapytorioInspectedMachineDetail,
  CapytorioSplitterPriority,
} from '../sim/CapytorioFactoryEngine';
import { CapytorioItemIcon } from './CapytorioSlotIcon';

const FACTORIO_INFO_BTN =
  'bg-[#2b2e35] hover:bg-[#3a3f4a] border border-[#4a4f5b] border-b-[#121418] border-r-[#121418] text-[#e4e6eb]';

const FACTORIO_INFO_BTN_AMBER =
  'bg-[#e58926] hover:bg-[#ef9837] border border-[#f8c173] border-b-[#8b4f0f] border-r-[#8b4f0f] text-[#151618] font-bold';

export interface CapytorioEntityInfoBeltSectionProps {
  machine: CapytorioInspectedMachineDetail;
  isBeltLike: boolean;
  filterableItems: CapytorioItemMeta[];
  selectedTool?: string;
  onSetSplitterConfig?: (
    gx: number,
    gz: number,
    config: {
      inputPriority?: CapytorioSplitterPriority;
      outputPriority?: CapytorioSplitterPriority;
      filterItem?: string | null;
    }
  ) => void;
  onTraceMachineBelts?: () => void;
  onToggleMoveMode?: () => void;
  onSetBeltNetworkScope?: (scope: 'connected' | 'all_map') => void;
  onSetBeltNetworkFilterItem?: (itemId: string | null) => void;
  onJumpToBrokenBelt?: (gx: number, gz: number) => void;
  onSuggestOptimalBelts?: () => void;
  onStartBeltReroute?: () => void;
}

export const CapytorioEntityInfoBeltSection: React.FC<CapytorioEntityInfoBeltSectionProps> =
  React.memo(
    ({
      machine: m,
      isBeltLike,
      filterableItems,
      selectedTool,
      onSetSplitterConfig,
      onTraceMachineBelts,
      onToggleMoveMode,
      onSetBeltNetworkScope,
      onSetBeltNetworkFilterItem,
      onJumpToBrokenBelt,
      onSuggestOptimalBelts,
      onStartBeltReroute,
    }) => {
      return (
        <>
          {/* Belt Item Count & Lanes */}
          {isBeltLike && (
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
          {!isBeltLike && m.canTraceBelts && !m.beltNetwork && onTraceMachineBelts && (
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
          {m.beltNetwork && (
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
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#22c55e] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Prod {m.beltNetwork.producers}</span>
                </span>
                <span
                  title="Amber in 3D: Intermediaries processing items along this chain (smelters / assemblers)"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#2c200e] border border-[#f59e0b]/60 text-[#fde68a]"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#f59e0b] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Mid {m.beltNetwork.intermediaries}</span>
                </span>
                <span
                  title="Cyan in 3D: Consumers receiving from this belt network (labs / storage / boilers)"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#0f2536] border border-[#38bdf8]/60 text-[#7dd3fc]"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] shrink-0"
                    aria-hidden="true"
                  />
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
        </>
      );
    }
  );
