import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Heart,
  Move,
  RotateCcw,
} from 'lucide-react';
import {
  ANATOMY_SUBSYSTEM_SPECS,
  getAnatomySubsystemSpec,
  type AnatomySubsystemId,
} from '../engine/physics/CapyAnatomyExplorerMath';
import { useLiveTelemetry, type LiveTelemetryStore } from './TelemetryReadout';

export type AnatomyDragTool = 'orbit' | 'pan';

export interface CapyOrgansMenuProps {
  open: boolean;
  expanded: boolean;
  pinnedExpanded: boolean;
  isExplorerActive: boolean;
  selectedSubsystem: AnatomySubsystemId;
  dragTool: AnatomyDragTool;
  telemetryStore: LiveTelemetryStore;
  onToggleByName: () => void;
  onTogglePinnedExpand: () => void;
  onSelectSubsystem: (id: AnatomySubsystemId) => void;
  onChangeDragTool: (tool: AnatomyDragTool) => void;
  onResetView: () => void;
  onExitExplorer: () => void;
}

/**
 * Ultra-compact, mobile-first top-right Capybara Organs & Systems dropdown.
 * Replaces the top-right selected tile info window when zoomed into transparent organs.
 * Tapping the organ name opens a quick-pick list that auto-closes on selection;
 * tapping the down expand chevron pins the list open across selections.
 */
export const CapyOrgansMenu: React.FC<CapyOrgansMenuProps> = React.memo(
  ({
    open,
    expanded,
    pinnedExpanded,
    isExplorerActive,
    selectedSubsystem,
    dragTool,
    telemetryStore,
    onToggleByName,
    onTogglePinnedExpand,
    onSelectSubsystem,
    onChangeDragTool,
    onResetView,
    onExitExplorer,
  }) => {
    const telemetry = useLiveTelemetry(telemetryStore);

    if (!open) return null;

    const activeSpec = getAnatomySubsystemSpec(selectedSubsystem);
    const heartBpm = Math.round(telemetry.anatomyHeartBpm ?? 96);
    const isSpecificOrganFocused = isExplorerActive && selectedSubsystem !== 'overview';
    const headerLabel = isSpecificOrganFocused ? activeSpec.shortLabel : 'Organs';

    return (
      <aside
        data-testid="capy-organs-menu"
        data-expanded={expanded ? 'true' : 'false'}
        data-pinned={pinnedExpanded ? 'true' : 'false'}
        aria-label="Capybara Organs and Systems Dropdown"
        className="fixed top-[calc(44px+var(--sat))] right-[calc(0.5rem+var(--sar))] [@media(max-height:500px)]:right-[calc(3.25rem+var(--sar))] z-30 flex flex-col w-[158px] sm:w-[172px] max-w-[calc(100vw-1rem-var(--sal)-var(--sar))] max-h-[calc(100dvh-16rem-var(--sat)-var(--sab))] [@media(max-height:500px)]:max-h-[calc(100dvh-8rem-var(--sat)-var(--sab))] rounded-lg bg-[#1e2025]/95 border border-[#4a4f5b] shadow-xl backdrop-blur-md text-zinc-100 pointer-events-auto overflow-hidden select-none"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {/* Ultra-Compact Single-Row Header: Name (Quick-Pick Auto-Close) + Down Chevron (Pin Open) */}
        <div className="shrink-0 flex items-center bg-[#292c34]/95">
          <button
            type="button"
            data-testid="organs-dropdown-toggle-btn"
            aria-expanded={expanded}
            aria-controls="capy-organs-dropdown-list"
            aria-label={expanded ? 'Close Organs list' : 'Pick an organ or system'}
            title={
              expanded
                ? 'Close Organs list'
                : 'Tap to pick an organ (closes automatically after selection)'
            }
            onClick={onToggleByName}
            className="flex-1 min-w-0 flex items-center justify-between gap-1 px-2 py-1 hover:bg-white/[0.07] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {isSpecificOrganFocused ? (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: activeSpec.accentHex,
                    boxShadow: `0 0 6px ${activeSpec.accentHex}`,
                  }}
                />
              ) : (
                <Heart className="w-3 h-3 text-rose-400 shrink-0 animate-pulse" />
              )}
              <span className="text-[10.5px] font-semibold tracking-tight text-cyan-100 truncate leading-none">
                {headerLabel}
              </span>
            </span>
            <span className="text-[9px] font-mono text-rose-300 tabular-nums whitespace-nowrap shrink-0">
              {heartBpm}
            </span>
          </button>

          <button
            type="button"
            data-testid="organs-dropdown-chevron-btn"
            aria-expanded={expanded}
            aria-pressed={pinnedExpanded}
            aria-label={
              expanded ? 'Collapse Organs list' : 'Expand and keep Organs list open'
            }
            title={
              expanded
                ? 'Collapse Organs list'
                : 'Expand Organs list (stays open while picking organs)'
            }
            onClick={onTogglePinnedExpand}
            className={`w-6 h-6 shrink-0 flex items-center justify-center border-l border-white/10 transition-colors cursor-pointer ${
              pinnedExpanded && expanded
                ? 'bg-cyan-500/25 text-cyan-200 hover:bg-cyan-500/35'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {expanded && (
          <div id="capy-organs-dropdown-list" className="min-h-0 flex flex-col border-t border-white/10">
            {/* Compact Single-Column Scrollable List of 11 Subsystems */}
            <div
              role="listbox"
              aria-label="Organs and Biological Systems"
              className="min-h-0 flex-1 max-h-[208px] p-1 space-y-0.5 overflow-y-auto"
            >
              {ANATOMY_SUBSYSTEM_SPECS.map((spec) => {
                const isSelected = spec.id === selectedSubsystem;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    data-testid={`organ-subsystem-${spec.id}`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectSubsystem(spec.id)}
                    className={`w-full flex items-center gap-1.5 px-1.5 py-0.5 rounded text-left text-[10.5px] leading-tight font-medium transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-cyan-500/20 border-cyan-300/65 text-white'
                        : 'bg-white/[0.03] border-transparent text-zinc-200 hover:bg-white/[0.09] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: spec.accentHex,
                        boxShadow: isSelected ? `0 0 6px ${spec.accentHex}` : undefined,
                      }}
                    />
                    <span className="truncate">{spec.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact 2-Line Description (shown when explicitly expanded via down chevron) */}
            {pinnedExpanded && (
              <div className="shrink-0 px-1.5 py-1 border-t border-white/10 bg-black/35">
                <div className="text-[9.5px] font-semibold text-cyan-200 truncate leading-tight">
                  {activeSpec.label}
                </div>
                <p className="mt-0.5 line-clamp-2 text-[9px] leading-tight text-zinc-300">
                  {activeSpec.description}
                </p>
              </div>
            )}

            {/* Ultra-Compact Single-Row Controls: Orbit/Pan, Reset, Exit */}
            <div className="shrink-0 px-1 py-1 border-t border-white/10 flex items-center justify-between gap-0.5 bg-white/[0.02]">
              <div
                role="group"
                aria-label="3D Camera Drag Tool"
                className="flex items-center rounded bg-black/45 p-0.5 border border-white/10"
              >
                <button
                  type="button"
                  data-testid="anatomy-drag-orbit-btn"
                  aria-pressed={dragTool === 'orbit'}
                  onClick={() => onChangeDragTool('orbit')}
                  className={`flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold transition-colors cursor-pointer ${
                    dragTool === 'orbit'
                      ? 'bg-cyan-500/30 text-cyan-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Drag to orbit 360 degrees around the selected organ"
                >
                  <Compass className="w-2.5 h-2.5 shrink-0" />
                  <span>Orbit</span>
                </button>
                <button
                  type="button"
                  data-testid="anatomy-drag-pan-btn"
                  aria-pressed={dragTool === 'pan'}
                  onClick={() => onChangeDragTool('pan')}
                  className={`flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold transition-colors cursor-pointer ${
                    dragTool === 'pan'
                      ? 'bg-cyan-500/30 text-cyan-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Drag to pan 3D focus across head, heart, viscera & limbs"
                >
                  <Move className="w-2.5 h-2.5 shrink-0" />
                  <span>Pan</span>
                </button>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  data-testid="anatomy-reset-view-btn"
                  aria-label="Reset to Full Body Cutaway"
                  onClick={onResetView}
                  title="Reset to Full Body Cutaway"
                  className="p-1 rounded bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  data-testid="anatomy-exit-explorer-btn"
                  aria-label="Exit Biology Explorer and zoom back out"
                  onClick={onExitExplorer}
                  title="Exit Biology Explorer and zoom back out"
                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-[9px] font-semibold text-amber-200 transition-colors cursor-pointer"
                >
                  <Eye className="w-2.5 h-2.5 shrink-0" />
                  <span>Exit</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    );
  }
);

CapyOrgansMenu.displayName = 'CapyOrgansMenu';
export default CapyOrgansMenu;
