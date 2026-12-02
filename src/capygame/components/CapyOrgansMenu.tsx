import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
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
  selectedSubsystem: AnatomySubsystemId;
  dragTool: AnatomyDragTool;
  telemetryStore: LiveTelemetryStore;
  onToggleExpanded: () => void;
  onSelectSubsystem: (id: AnatomySubsystemId) => void;
  onChangeDragTool: (tool: AnatomyDragTool) => void;
  onResetView: () => void;
  onExitExplorer: () => void;
}

/**
 * Compact, mobile-first top-right dropdown for 3D Capybara Organs & Biological Subsystems.
 * Anchors neatly below the top bar so the center Capybara viewport stays 100% unobstructed.
 */
export const CapyOrgansMenu: React.FC<CapyOrgansMenuProps> = React.memo(
  ({
    open,
    expanded,
    selectedSubsystem,
    dragTool,
    telemetryStore,
    onToggleExpanded,
    onSelectSubsystem,
    onChangeDragTool,
    onResetView,
    onExitExplorer,
  }) => {
    const telemetry = useLiveTelemetry(telemetryStore);

    if (!open) return null;

    const activeSpec = getAnatomySubsystemSpec(selectedSubsystem);
    const heartBpm = Math.round(telemetry.anatomyHeartBpm ?? 96);

    return (
      <aside
        data-testid="capy-organs-menu"
        aria-label="Capybara Organs and Internal Biology Explorer"
        className="fixed top-[calc(3.15rem+var(--sat))] right-[calc(0.625rem+var(--sar))] [@media(max-height:500px)]:right-[calc(3.25rem+var(--sar))] z-30 flex flex-col w-[196px] max-w-[calc(100vw-1.25rem)] max-h-[calc(100dvh-17rem-var(--sat)-var(--sab))] [@media(max-height:500px)]:max-h-[calc(100dvh-8.75rem-var(--sat)-var(--sab))] rounded-xl bg-zinc-950/92 border border-cyan-400/25 shadow-2xl backdrop-blur-md text-zinc-100 pointer-events-auto overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {/* Compact Top-Right Dropdown Header / Toggle */}
        <button
          type="button"
          data-testid="organs-dropdown-toggle-btn"
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse Organs dropdown' : 'Expand Organs dropdown'}
          onClick={onToggleExpanded}
          className="shrink-0 w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white/[0.04] hover:bg-white/[0.08] transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: activeSpec.accentHex,
                boxShadow: `0 0 8px ${activeSpec.accentHex}`,
              }}
            />
            <span className="text-[11px] font-semibold tracking-tight text-white truncate">
              {activeSpec.shortLabel}
            </span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] font-mono text-rose-300 tabular-nums whitespace-nowrap">
              {heartBpm} BPM
            </span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            )}
          </span>
        </button>

        {expanded && (
          <>
            {/* Compact Single-Column Scrollable List of 11 Subsystems */}
            <div className="min-h-0 flex-1 max-h-[256px] p-1.5 space-y-0.5 overflow-y-auto border-t border-white/10">
              {ANATOMY_SUBSYSTEM_SPECS.map((spec) => {
                const isSelected = spec.id === selectedSubsystem;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    data-testid={`organ-subsystem-${spec.id}`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectSubsystem(spec.id)}
                    className={`w-full flex items-center gap-2 px-2 py-1 rounded-lg text-left text-[11px] font-medium transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-cyan-500/20 border-cyan-300/65 text-white shadow-sm'
                        : 'bg-white/[0.03] border-transparent text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: spec.accentHex,
                        boxShadow: isSelected ? `0 0 8px ${spec.accentHex}` : undefined,
                      }}
                    />
                    <span className="truncate">{spec.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact 1-2 Line Active Subsystem Summary */}
            <div className="shrink-0 px-2.5 py-1.5 border-t border-white/10 bg-black/30">
              <div className="text-[10px] font-semibold text-cyan-200 truncate">
                {activeSpec.label}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-zinc-300">
                {activeSpec.description}
              </p>
            </div>

            {/* Single-Row Micro-Controls: Orbit/Pan, Reset, Exit */}
            <div className="shrink-0 px-1.5 py-1.5 border-t border-white/10 flex items-center justify-between gap-1 bg-white/[0.02]">
              <div
                role="group"
                aria-label="3D Camera Drag Tool"
                className="flex items-center rounded-md bg-black/45 p-0.5 border border-white/10"
              >
                <button
                  type="button"
                  data-testid="anatomy-drag-orbit-btn"
                  aria-pressed={dragTool === 'orbit'}
                  onClick={() => onChangeDragTool('orbit')}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                    dragTool === 'orbit'
                      ? 'bg-cyan-500/30 text-cyan-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Drag to orbit 360 degrees around the selected organ"
                >
                  <Compass className="w-3 h-3 shrink-0" />
                  <span>Orbit</span>
                </button>
                <button
                  type="button"
                  data-testid="anatomy-drag-pan-btn"
                  aria-pressed={dragTool === 'pan'}
                  onClick={() => onChangeDragTool('pan')}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                    dragTool === 'pan'
                      ? 'bg-cyan-500/30 text-cyan-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Drag to pan 3D focus across head, heart, viscera & limbs"
                >
                  <Move className="w-3 h-3 shrink-0" />
                  <span>Pan</span>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="anatomy-reset-view-btn"
                  aria-label="Reset to Full Body Cutaway"
                  onClick={onResetView}
                  title="Reset to Full Body Cutaway"
                  className="p-1 rounded-md bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid="anatomy-exit-explorer-btn"
                  aria-label="Exit Biology Explorer and zoom back out"
                  onClick={onExitExplorer}
                  title="Exit Biology Explorer and zoom back out"
                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-[10px] font-semibold text-amber-200 transition-colors cursor-pointer"
                >
                  <Eye className="w-3 h-3 shrink-0" />
                  <span>Exit</span>
                </button>
              </div>
            </div>

            <div className="shrink-0 px-2 pb-1.5 text-[9px] text-zinc-400 truncate text-center">
              {dragTool === 'orbit' ? 'Drag: Orbit' : 'Drag: Pan'} · Pinch/Wheel: Zoom
            </div>
          </>
        )}
      </aside>
    );
  }
);

CapyOrgansMenu.displayName = 'CapyOrgansMenu';
export default CapyOrgansMenu;
