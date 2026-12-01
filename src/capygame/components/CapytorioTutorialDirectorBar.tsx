import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FastForward,
  Globe,
  Hand,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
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
  onRetry?: () => void;
  onOpenWorldGen?: () => void;
}

const SPEED_CYCLE: readonly StarterTutorialSpeed[] = [1, 2, 4];

function getNextSpeed(current: StarterTutorialSpeed): StarterTutorialSpeed {
  const idx = SPEED_CYCLE.indexOf(current);
  return SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
}

export const CapytorioTutorialDirectorBar: React.FC<CapytorioTutorialDirectorBarProps> = ({
  snapshot,
  onPause,
  onResume,
  onSetSpeed,
  onTakeOver,
  onRetry,
  onOpenWorldGen,
}) => {
  const [showPhases, setShowPhases] = useState(false);

  if (snapshot.status === 'idle') return null;

  const isRunning = snapshot.status === 'running';
  const isPaused = snapshot.status === 'paused' || snapshot.status === 'paused_by_input';
  const isCompleted = snapshot.status === 'completed';
  const isBlocked = snapshot.status === 'blocked';
  const pct = Math.round(Math.max(0, Math.min(1, snapshot.progress01)) * 100);
  const nextSpeed = getNextSpeed(snapshot.speed);

  const statusLabel = isCompleted
    ? 'Complete'
    : isBlocked
      ? 'Paused · Map Issue'
      : snapshot.status === 'paused_by_input'
        ? 'Paused · Manual Control'
        : isPaused
          ? 'Paused'
          : 'Autopilot';

  const isCoalPower = snapshot.tutorialId === 'coal_power';
  const coalTel = snapshot.coalPower ?? null;
  const totalOutputs =
    snapshot.production.ironGear +
    snapshot.production.transportBelt +
    snapshot.production.inserter +
    snapshot.production.stoneBrick;
  const showOutputStrip =
    !isBlocked &&
    !isCoalPower &&
    (totalOutputs > 0 || snapshot.phaseIndex >= 5 || isCompleted);
  const showCoalTelemetry = !isBlocked && isCoalPower && coalTel !== null;
  const canTogglePhases = !isBlocked && Array.isArray(snapshot.phaseTitles) && snapshot.phaseTitles.length > 0;

  return (
    <aside
      data-testid="capytorio-autopilot-bar"
      aria-label={
        isCoalPower
          ? 'Coal Power Plant Tutorial Autopilot'
          : 'Smart Starter Factory Tutorial Autopilot'
      }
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
        {/* Row 1: Top header — status, step index, phase title, steps toggle & close */}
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

          <div className="flex items-center gap-1 shrink-0">
            {canTogglePhases && (
              <button
                type="button"
                data-testid="autopilot-phases-toggle"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setShowPhases((prev) => !prev);
                }}
                aria-expanded={showPhases}
                aria-label={showPhases ? 'Hide tutorial steps' : 'Show tutorial steps'}
                className="px-1.5 py-0.5 rounded hover:bg-white/10 text-[11px] text-zinc-300 hover:text-zinc-100 inline-flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Steps</span>
                {showPhases ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            )}
            <button
              type="button"
              data-testid="autopilot-close-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                onTakeOver();
              }}
              aria-label={
                isCoalPower ? 'Close Coal Power Tutorial' : 'Close Starter Factory Tutorial'
              }
              className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Full-width live caption & progress/production strip (never squished by buttons) */}
        <div className="min-w-0 space-y-1">
          <p
            data-testid="autopilot-action-detail"
            className="text-xs text-zinc-100 leading-snug break-words"
            title={snapshot.actionDetail}
          >
            {snapshot.actionDetail}
          </p>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
            <span>{pct}%</span>
            <span aria-hidden="true">·</span>
            <span>Crafted {snapshot.machinesCrafted}</span>
            <span aria-hidden="true">·</span>
            <span>Built {snapshot.machinesPlaced}</span>
            {showCoalTelemetry && coalTel && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="autopilot-coal-power-strip"
                  className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <span
                    className={
                      coalTel.waterFlowPerSec > 0 ? 'text-sky-300' : 'text-zinc-500'
                    }
                  >
                    Water {Math.round(coalTel.waterFlowPerSec)}/s
                  </span>
                  <span
                    className={
                      coalTel.steamTempC >= 165 ? 'text-amber-300' : 'text-zinc-500'
                    }
                  >
                    Steam {Math.round(coalTel.steamTempC)}°C
                  </span>
                  <span
                    className={
                      coalTel.steamPowerKw > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    {(coalTel.steamCapacityKw / 1000).toFixed(1)} MW
                  </span>
                  {coalTel.gridLinked && (
                    <span className="text-emerald-300">Grid Linked</span>
                  )}
                </span>
              </>
            )}
            {showOutputStrip && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="autopilot-output-strip"
                  className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <span
                    className={
                      snapshot.production.ironGear > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Gears {snapshot.production.ironGear}
                  </span>
                  <span
                    className={
                      snapshot.production.transportBelt > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Belts {snapshot.production.transportBelt}
                  </span>
                  <span
                    className={
                      snapshot.production.inserter > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Ins {snapshot.production.inserter}
                  </span>
                  <span
                    className={
                      snapshot.production.stoneBrick > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Bricks {snapshot.production.stoneBrick}
                  </span>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Row 3: Dedicated right-aligned controls row with single speed-cycle button */}
        <div
          data-testid="autopilot-controls-row"
          className="pt-1.5 border-t border-white/8 flex items-center justify-end gap-1.5"
        >
          {isBlocked ? (
            <>
              {onRetry && (
                <button
                  type="button"
                  data-testid="autopilot-retry-btn"
                  onClick={() => {
                    AudioService.playUiClick('select');
                    onRetry();
                  }}
                  className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-zinc-950 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
              {onOpenWorldGen && (
                <button
                  type="button"
                  data-testid="autopilot-worldgen-btn"
                  onClick={() => {
                    AudioService.playUiClick('select');
                    onOpenWorldGen();
                  }}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>World Gen</span>
                </button>
              )}
              <button
                type="button"
                data-testid="autopilot-takeover-btn"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  onTakeOver();
                }}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Dismiss</span>
              </button>
            </>
          ) : (
            <>
              {!isCompleted && (
                <>
                  <button
                    type="button"
                    data-testid="autopilot-speed-btn"
                    onClick={() => {
                      AudioService.playUiClick('tap');
                      onSetSpeed(nextSpeed);
                    }}
                    title={`Autopilot speed ${snapshot.speed}x — click to switch to ${nextSpeed}x`}
                    aria-label={`Autopilot speed ${snapshot.speed}x, switch to ${nextSpeed}x`}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums font-semibold border inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      snapshot.speed > 1
                        ? 'bg-amber-400/18 hover:bg-amber-400/28 text-amber-200 border-amber-400/40'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-white/10'
                    }`}
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    <span>{snapshot.speed}x</span>
                  </button>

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
            </>
          )}
        </div>

        {/* Optional collapsible 9-phase checklist */}
        {showPhases && canTogglePhases && (
          <ol
            data-testid="autopilot-phases-list"
            className="pt-1.5 border-t border-white/8 grid grid-cols-1 sm:grid-cols-3 gap-x-3 gap-y-1 text-[11px]"
          >
            {snapshot.phaseTitles.map((title, idx) => {
              const done = isCompleted || idx < snapshot.phaseIndex;
              const active = !isCompleted && idx === snapshot.phaseIndex;
              return (
                <li
                  key={`${idx}-${title}`}
                  className={`flex items-center gap-1.5 min-w-0 ${
                    done
                      ? 'text-emerald-300'
                      : active
                        ? 'text-amber-300 font-semibold'
                        : 'text-zinc-500'
                  }`}
                >
                  <span className="font-mono tabular-nums w-4 shrink-0 text-right">
                    {done ? '✓' : `${idx + 1}.`}
                  </span>
                  <span className="truncate">{title}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </aside>
  );
};
