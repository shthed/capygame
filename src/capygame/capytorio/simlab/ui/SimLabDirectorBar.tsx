import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FastForward,
  FlaskConical,
  ListChecks,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  StepForward,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type {
  SimLabPlaybackSnapshot,
  SimLabPlaybackSpeed,
} from '../SimLabPlaybackController';
import { AudioService } from '../../../services/AudioService';

export interface SimLabDirectorBarProps {
  snapshot: SimLabPlaybackSnapshot;
  onTogglePause: () => void;
  onStepOnce: () => void;
  onSkipToEnd: () => void;
  onRestart: () => void;
  onSetSpeed: (speed: SimLabPlaybackSpeed) => void;
  onPrevTest: () => void;
  onNextTest: () => void;
  onToggleTinker: () => void;
  onFocusTile: (gx: number, gz: number) => void;
  onOpenBrowser: () => void;
  onExitSandbox: () => void;
}

const SPEEDS: readonly SimLabPlaybackSpeed[] = [0.25, 1, 4, 16];

export const SimLabDirectorBar: React.FC<SimLabDirectorBarProps> = ({
  snapshot,
  onTogglePause,
  onStepOnce,
  onSkipToEnd,
  onRestart,
  onSetSpeed,
  onPrevTest,
  onNextTest,
  onToggleTinker,
  onFocusTile,
  onOpenBrowser,
  onExitSandbox,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<'assertions' | 'log'>('assertions');

  if (!snapshot.active) return null;

  const phaseBadge = (() => {
    if (snapshot.tinkerMode) {
      return { text: 'Tinker Mode (Unsaved)', cls: 'border-amber-400/60 bg-amber-500/20 text-amber-200' };
    }
    if (snapshot.phase === 'complete') {
      if (snapshot.outcome === 'passed') {
        return { text: 'Passed', cls: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200' };
      }
      if (snapshot.outcome === 'failed') {
        return { text: 'Failed', cls: 'border-rose-400/60 bg-rose-500/20 text-rose-200' };
      }
      return { text: 'Skipped', cls: 'border-slate-400/50 bg-slate-500/20 text-slate-200' };
    }
    if (snapshot.phase === 'building') {
      return {
        text: `Building ${snapshot.buildDone}/${Math.max(1, snapshot.buildTotal)}`,
        cls: 'border-sky-400/60 bg-sky-500/20 text-sky-200',
      };
    }
    if (snapshot.phase === 'simulating') {
      return {
        text: `Simulating ${snapshot.simTicksDone}/${Math.max(1, snapshot.simTicksTotal)}`,
        cls: 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200',
      };
    }
    if (snapshot.phase === 'verifying') {
      return {
        text: `Verifying ${snapshot.verifiedAssertionCount}`,
        cls: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
      };
    }
    return { text: 'Loading...', cls: 'border-slate-400/50 bg-slate-500/20 text-slate-200' };
  })();

  const progressPct =
    snapshot.totalSteps > 0
      ? Math.round((snapshot.stepIndex / snapshot.totalSteps) * 100)
      : snapshot.phase === 'complete'
        ? 100
        : 0;

  return (
    <div
      data-testid="simlab-director-bar"
      className="pointer-events-auto fixed left-1/2 top-14 z-[65] w-[min(96vw,700px)] -translate-x-1/2 rounded-xl border border-emerald-400/40 bg-[#141820]/95 text-[#e8ecf4] shadow-2xl backdrop-blur-md"
    >
      {/* Top Row: Title, Phase, Browse & Exit */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b3140] px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <FlaskConical className="h-4 w-4 shrink-0 text-emerald-400" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-xs font-bold text-white sm:text-sm">
                {snapshot.displayTitle}
              </span>
              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${phaseBadge.cls}`}>
                {phaseBadge.text}
              </span>
              {snapshot.playlistActive && (
                <span className="rounded border border-purple-400/50 bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                  Playlist {snapshot.playlistIndex + 1}/{snapshot.playlistTotal}
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-[#9ea8ba]">{snapshot.currentCaption}</div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              AudioService.playUiClick();
              onOpenBrowser();
            }}
            className="rounded border border-[#444c5c] bg-[#252a35] px-2 py-1 text-[11px] font-semibold text-[#dbe2ee] hover:bg-[#323846]"
          >
            Suites
          </button>
          <button
            type="button"
            onClick={() => {
              AudioService.playUiClick();
              onExitSandbox();
            }}
            data-testid="simlab-exit-sandbox-btn"
            className="flex items-center gap-1 rounded border border-rose-500/60 bg-rose-600/25 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-600/40"
          >
            <X className="h-3.5 w-3.5" />
            Restore My Factory
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1 w-full bg-[#1f2430]">
        <div
          className={`h-full transition-all duration-150 ${
            snapshot.outcome === 'failed'
              ? 'bg-rose-500'
              : snapshot.tinkerMode
                ? 'bg-amber-400'
                : 'bg-emerald-400'
          }`}
          style={{ width: `${Math.max(4, progressPct)}%` }}
        />
      </div>

      {/* Transport & Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={!snapshot.hasPrev}
            onClick={() => {
              AudioService.playUiClick();
              onPrevTest();
            }}
            title="Previous Test"
            className="rounded border border-[#3c4352] bg-[#232833] p-1.5 hover:bg-[#303746] disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              AudioService.playUiClick();
              onTogglePause();
            }}
            data-testid="simlab-play-pause-btn"
            className="flex items-center gap-1 rounded border border-emerald-500/60 bg-emerald-600/25 px-2.5 py-1 font-semibold text-emerald-100 hover:bg-emerald-600/40"
          >
            {snapshot.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {snapshot.paused ? 'Play' : 'Pause'}
          </button>
          <button
            type="button"
            disabled={snapshot.tinkerMode}
            onClick={() => {
              AudioService.playUiClick();
              onStepOnce();
            }}
            title="Step 1 Build Action or Sim Tick"
            className="rounded border border-[#3c4352] bg-[#232833] p-1.5 hover:bg-[#303746] disabled:opacity-35"
          >
            <StepForward className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={snapshot.tinkerMode}
            onClick={() => {
              AudioService.playUiClick();
              onSkipToEnd();
            }}
            title="Skip to End & Show Final Verified State"
            className="rounded border border-[#3c4352] bg-[#232833] p-1.5 hover:bg-[#303746] disabled:opacity-35"
          >
            <FastForward className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              AudioService.playUiClick();
              onRestart();
            }}
            title="Restart Clean Test Replay"
            className="rounded border border-[#3c4352] bg-[#232833] p-1.5 hover:bg-[#303746]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!snapshot.hasNext}
            onClick={() => {
              AudioService.playUiClick();
              onNextTest();
            }}
            title="Next Test"
            className="rounded border border-[#3c4352] bg-[#232833] p-1.5 hover:bg-[#303746] disabled:opacity-35"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          {/* Speed Pills */}
          <div className="ml-1 flex items-center overflow-hidden rounded border border-[#3c4352] bg-[#1a1f28]">
            {SPEEDS.map((spd) => {
              const active = snapshot.speed === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  onClick={() => {
                    AudioService.playUiClick();
                    onSetSpeed(spd);
                  }}
                  className={`px-2 py-1 text-[10px] font-bold ${
                    active ? 'bg-sky-600/50 text-white' : 'text-[#9aa4b6] hover:bg-[#2a3140]'
                  }`}
                >
                  {spd}x
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              AudioService.playUiClick();
              onToggleTinker();
            }}
            data-testid="simlab-tinker-btn"
            className={`flex items-center gap-1 rounded border px-2.5 py-1 font-semibold ${
              snapshot.tinkerMode
                ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                : 'border-[#444c5c] bg-[#252a35] text-[#dbe2ee] hover:border-amber-400/60'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            {snapshot.tinkerMode ? 'Tinkering (Unsaved)' : 'Tinker in Sandbox'}
          </button>
          <button
            type="button"
            onClick={() => {
              AudioService.playUiClick();
              setDrawerOpen((o) => !o);
            }}
            className="flex items-center gap-1 rounded border border-[#3c4352] bg-[#232833] px-2 py-1 text-[#c5cede] hover:bg-[#303746]"
          >
            <ListChecks className="h-3.5 w-3.5 text-emerald-400" />
            {snapshot.assertions.length}
            {drawerOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {/* Collapsible Assertions & Step Log Drawer */}
      {drawerOpen && (
        <div className="border-t border-[#2b3140] bg-[#10131a]/95 px-3 py-2">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('assertions')}
                className={`rounded px-2 py-0.5 font-semibold ${
                  activeTab === 'assertions'
                    ? 'bg-emerald-600/30 text-emerald-200'
                    : 'text-[#8e98aa] hover:text-white'
                }`}
              >
                Assertions ({snapshot.assertions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('log')}
                className={`rounded px-2 py-0.5 font-semibold ${
                  activeTab === 'log'
                    ? 'bg-sky-600/30 text-sky-200'
                    : 'text-[#8e98aa] hover:text-white'
                }`}
              >
                Build &amp; Sim Log ({snapshot.log.length})
              </button>
            </div>
            <span className="text-[10px] text-[#7e889b]">
              Click any machine in 3D to inspect · Pan/zoom freely
            </span>
          </div>

          <div className="max-h-36 space-y-1 overflow-y-auto pr-1 text-[11px]">
            {activeTab === 'assertions' ? (
              snapshot.assertions.length === 0 ? (
                <div className="py-1 text-[#828c9f]">
                  {snapshot.phase === 'complete' && snapshot.outcome === 'skipped'
                    ? snapshot.skipReason ?? 'Skipped in browser Sim Lab'
                    : 'Assertions will check off here as the simulation reaches each verification point...'}
                </div>
              ) : (
                snapshot.assertions.map((a) => (
                  <div
                    key={a.index}
                    className={`flex items-start gap-1.5 rounded px-2 py-1 ${
                      a.passed ? 'bg-emerald-950/35 text-emerald-100' : 'bg-rose-950/50 text-rose-100'
                    }`}
                  >
                    {a.passed ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[10px] text-[#8fa0ba]">assert.{a.op} </span>
                      <span>{a.message}</span>
                      {!a.passed && a.errorText && (
                        <div className="mt-0.5 font-mono text-[10px] text-rose-300">{a.errorText}</div>
                      )}
                    </div>
                  </div>
                ))
              )
            ) : snapshot.log.length === 0 ? (
              <div className="py-1 text-[#828c9f]">No steps logged yet.</div>
            ) : (
              snapshot.log.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  disabled={entry.gx === undefined || entry.gz === undefined}
                  onClick={() => {
                    if (entry.gx !== undefined && entry.gz !== undefined) {
                      onFocusTile(entry.gx, entry.gz);
                    }
                  }}
                  className="flex w-full items-center gap-1.5 rounded px-2 py-0.5 text-left hover:bg-[#1b202b] disabled:cursor-default"
                >
                  {entry.kind === 'assertion' ? (
                    entry.passed ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3 w-3 shrink-0 text-rose-400" />
                    )
                  ) : entry.kind === 'sim' ? (
                    <SkipForward className="h-3 w-3 shrink-0 text-indigo-300" />
                  ) : (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                  )}
                  <span className="truncate text-[#d5dce8]">{entry.text}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SimLabDirectorBar;
