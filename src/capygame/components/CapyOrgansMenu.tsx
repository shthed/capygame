import React from 'react';
import {
  Activity,
  Brain,
  Compass,
  Eye,
  Heart,
  Move,
  RotateCcw,
  X,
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
  selectedSubsystem: AnatomySubsystemId;
  dragTool: AnatomyDragTool;
  telemetryStore: LiveTelemetryStore;
  onSelectSubsystem: (id: AnatomySubsystemId) => void;
  onChangeDragTool: (tool: AnatomyDragTool) => void;
  onResetView: () => void;
  onCloseMenu: () => void;
  onExitExplorer: () => void;
}

/**
 * Compact, mobile-first 3D Capybara Organs & Biological Subsystems explorer menu.
 * Leaves the central 3D viewport unobstructed so players can watch the intelligent camera
 * fly, orbit, pan, and spotlight living internal systems in real time.
 */
export const CapyOrgansMenu: React.FC<CapyOrgansMenuProps> = React.memo(
  ({
    open,
    selectedSubsystem,
    dragTool,
    telemetryStore,
    onSelectSubsystem,
    onChangeDragTool,
    onResetView,
    onCloseMenu,
    onExitExplorer,
  }) => {
    const telemetry = useLiveTelemetry(telemetryStore);

    if (!open) return null;

    const activeSpec = getAnatomySubsystemSpec(selectedSubsystem);
    const heartBpm = Math.round(telemetry.anatomyHeartBpm ?? 96);
    const pawTemp = telemetry.pawMaxTempC ?? 0;
    const isHotPaws = pawTemp >= 110;

    return (
      <aside
        data-testid="capy-organs-menu"
        aria-label="Capybara Organs and Internal Biology Explorer"
        className="fixed bottom-[calc(5.5rem+var(--sab))] left-[calc(0.5rem+var(--sal))] sm:bottom-auto sm:top-[calc(3.5rem+var(--sat))] z-30 w-[min(calc(100vw-3.75rem),304px)] sm:w-[310px] rounded-2xl bg-zinc-950/92 border border-cyan-400/25 shadow-2xl backdrop-blur-md text-zinc-100 pointer-events-auto overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-white/[0.03]">
          <div className="flex items-center gap-2 min-w-0">
            <Heart className="w-4 h-4 text-rose-400 shrink-0 animate-pulse" />
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-tight text-white truncate">
                Capybara Organs &amp; Biology
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 tabular-nums">
                <span className="text-rose-300">{heartBpm} BPM</span>
                {isHotPaws && (
                  <>
                    <span>·</span>
                    <span className="text-amber-300 font-semibold">
                      Hot Paws {Math.round(pawTemp)}°C
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid="close-organs-menu-btn"
            onClick={onCloseMenu}
            aria-label="Close Organs Menu"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 11 Selectable Subsystems Grid */}
        <div className="p-2.5 grid grid-cols-2 gap-1.5 max-h-[34vh] sm:max-h-[42vh] overflow-y-auto">
          {ANATOMY_SUBSYSTEM_SPECS.map((spec) => {
            const isSelected = spec.id === selectedSubsystem;
            return (
              <button
                key={spec.id}
                type="button"
                data-testid={`organ-subsystem-${spec.id}`}
                aria-pressed={isSelected}
                onClick={() => onSelectSubsystem(spec.id)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left text-[11px] font-medium transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-cyan-500/20 border-cyan-300/70 text-white shadow-sm'
                    : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.09] hover:text-white'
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

        {/* Focused Subsystem Description */}
        <div className="px-3 py-2 border-t border-white/10 bg-black/30">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
            {selectedSubsystem === 'brain' || selectedSubsystem === 'nervous' ? (
              <Brain className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
            ) : (
              <Activity className="w-3.5 h-3.5 shrink-0 text-rose-300" />
            )}
            <span className="truncate">{activeSpec.label}</span>
          </div>
          <p className="mt-0.5 text-[10px] leading-snug text-zinc-300">
            {activeSpec.description}
          </p>
        </div>

        {/* 3D Camera Orbit / Pan Controls */}
        <div className="px-2.5 py-2 border-t border-white/10 flex items-center justify-between gap-1.5 bg-white/[0.02]">
          <div
            role="group"
            aria-label="3D Camera Drag Tool"
            className="flex items-center rounded-lg bg-black/40 p-0.5 border border-white/10"
          >
            <button
              type="button"
              data-testid="anatomy-drag-orbit-btn"
              aria-pressed={dragTool === 'orbit'}
              onClick={() => onChangeDragTool('orbit')}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                dragTool === 'orbit'
                  ? 'bg-cyan-500/30 text-cyan-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Drag to orbit 360 degrees around the selected organ"
            >
              <Compass className="w-3 h-3" />
              Orbit
            </button>
            <button
              type="button"
              data-testid="anatomy-drag-pan-btn"
              aria-pressed={dragTool === 'pan'}
              onClick={() => onChangeDragTool('pan')}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                dragTool === 'pan'
                  ? 'bg-cyan-500/30 text-cyan-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Drag to pan 3D focus across head, heart, viscera & limbs"
            >
              <Move className="w-3 h-3" />
              Pan
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="anatomy-reset-view-btn"
              aria-label="Reset to Full Body Cutaway"
              onClick={onResetView}
              title="Reset to Full Body Cutaway"
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="anatomy-exit-explorer-btn"
              aria-label="Exit Biology Explorer and zoom back out"
              onClick={onExitExplorer}
              title="Exit Biology Explorer and zoom back out"
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-[10px] font-semibold text-amber-200 transition-colors cursor-pointer"
            >
              <Eye className="w-3 h-3" />
              Exit
            </button>
          </div>
        </div>

        <div className="px-3 pb-2 text-[9px] text-zinc-400 flex items-center justify-between gap-2">
          <span>Drag: {dragTool === 'orbit' ? '3D Orbit' : '3D Pan'}</span>
          <span>Right-Drag/Shift: Pan · Pinch/Wheel: Zoom</span>
        </div>
      </aside>
    );
  }
);

CapyOrgansMenu.displayName = 'CapyOrgansMenu';
export default CapyOrgansMenu;
