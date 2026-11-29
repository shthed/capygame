import React from 'react';
import { Check, Hand, Pause, Play, X } from 'lucide-react';
import type {
  StarterTutorialSnapshot,
  StarterTutorialSpeed,
} from '../engine/capytorio/CapytorioStarterTutorialRunner';
import { AudioService } from '../services/AudioService';

export interface CapytorioTutorialDirectorBarProps {
  snapshot: StarterTutorialSnapshot;
  onPause: () => void;
  onResume: () => void;
  onSetSpeed: (speed: StarterTutorialSpeed) => void;
  onTakeOver: () => void;
}

const SPEED_OPTIONS: readonly StarterTutorialSpeed[] = [1, 2, 4];

export const CapytorioTutorialDirectorBar: React.FC<CapytorioTutorialDirectorBarProps> = ({
  snapshot,
  onPause,
  onResume,
  onSetSpeed,
  onTakeOver,
}) => {
  if (snapshot.status === 'idle') return null;

  const isRunning = snapshot.status === 'running';
  const isPaused = snapshot.status === 'paused' || snapshot.status === 'paused_by_input';
  const isCompleted = snapshot.status === 'completed';
  const isBlocked = snapshot.status === 'blocked';
  const pct = Math.round(Math.max(0, Math.min(1, snapshot.progress01)) * 100);

  const statusLabel = isCompleted
    ? 'Complete'
    : isBlocked
      ? 'Paused · Map Issue'
      : snapshot.status === 'paused_by_input'
        ? 'Paused · Manual Control'
        : isPaused
          ? 'Paused'
          : 'Autopilot';

  return (
    <aside
      data-testid="capytorio-autopilot-bar"
      aria-label="Smart Starter Factory Tutorial Autopilot"
      className="fixed top-12 left-2 right-2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[560px] z-30 pointer-events-auto rounded-lg bg-zinc-950/92 backdrop-blur-md border border-white/12 shadow-2xl text-zinc-100 overflow-hidden"
    >
      {/* Hairline progress bar */}
      <div className="h-[2px] w-full bg-white/8">
        <div
          className={`h-full transition-transform duration-200 origin-left ${
            isCompleted ? 'bg-emerald-400' : isBlocked ? 'bg-rose-400' : 'bg-amber-400'
          }`}
          style={{ transform: `scaleX(${Math.max(0.02, snapshot.progress01)})` }}
        />
      </div>

      <div className="px-3 py-2 space-y-1.5">
        {/* Top line: clean unboxed typographic metadata + primary playback actions */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] leading-tight">
            <span
              className={`font-semibold whitespace-nowrap shrink-0 ${
                isCompleted
                  ? 'text-emerald-300'
                  : isBlocked
                    ? 'text-rose-300'
                    : 'text-amber-300'
              }`}
            >
              {statusLabel}
            </span>
            {snapshot.phaseCount > 0 && !isBlocked && (
              <>
                <span aria-hidden="true" className="text-zinc-500">
                  ·
                </span>
                <span className="font-mono tabular-nums text-zinc-300 whitespace-nowrap shrink-0">
                  {snapshot.phaseIndex + 1}/{snapshot.phaseCount}
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-zinc-500">
              ·
            </span>
            <span className="font-semibold text-zinc-100 truncate">
              {snapshot.phaseTitle}
            </span>
          </div>

          <button
            type="button"
            data-testid="autopilot-close-btn"
            onClick={() => {
              AudioService.playUiClick('tap');
              onTakeOver();
            }}
            aria-label="Close Starter Factory Tutorial"
            className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Live sub-action caption & controls row */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p
              data-testid="autopilot-action-detail"
              className="text-xs text-zinc-200 truncate"
              title={snapshot.actionDetail}
            >
              {snapshot.actionDetail}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-400">
              <span>{pct}%</span>
              <span aria-hidden="true">·</span>
              <span>Crafted {snapshot.machinesCrafted}</span>
              <span aria-hidden="true">·</span>
              <span>Built {snapshot.machinesPlaced}</span>
              {snapshot.production.ironGear +
                snapshot.production.transportBelt +
                snapshot.production.inserter >
                0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-300 truncate">
                    Gears {snapshot.production.ironGear} / Belts{' '}
                    {snapshot.production.transportBelt} / Ins {snapshot.production.inserter}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Interactive Controls (single-line, accessible touch targets) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isCompleted && !isBlocked && (
              <>
                <div
                  role="group"
                  aria-label="Autopilot playback speed"
                  className="inline-flex items-center p-0.5 rounded-md bg-white/6 border border-white/10"
                >
                  {SPEED_OPTIONS.map((spd) => {
                    const active = snapshot.speed === spd;
                    return (
                      <button
                        key={spd}
                        type="button"
                        data-testid={`autopilot-speed-${spd}x`}
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          onSetSpeed(spd);
                        }}
                        aria-pressed={active}
                        className={`px-2 py-1 text-[11px] font-mono tabular-nums font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-amber-400 text-zinc-950'
                            : 'text-zinc-300 hover:text-zinc-100'
                        }`}
                      >
                        {spd}x
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  data-testid="autopilot-pause-resume-btn"
                  onClick={() => {
                    AudioService.playUiClick('select');
                    if (isRunning) onPause();
                    else onResume();
                  }}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </>
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="autopilot-takeover-btn"
              onClick={() => {
                AudioService.playUiClick('select');
                onTakeOver();
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isCompleted
                  ? 'bg-emerald-400 hover:bg-emerald-300 text-zinc-950'
                  : 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
              }`}
            >
              {isCompleted ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Keep Playing</span>
                </>
              ) : (
                <>
                  <Hand className="w-3.5 h-3.5" />
                  <span>Take Over</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
