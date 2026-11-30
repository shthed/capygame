import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import type { CrossTabConflictState } from '../../services/ProgressionService';

export interface CapySaveConflictBannerProps {
  conflict: CrossTabConflictState | null;
  onLoadLatestSave: () => void;
  onKeepPlayingHere: () => void;
}

export const CapySaveConflictBanner: React.FC<CapySaveConflictBannerProps> = ({
  conflict,
  onLoadLatestSave,
  onKeepPlayingHere,
}) => {
  const [confirmingTakeover, setConfirmingTakeover] = useState(false);

  useEffect(() => {
    setConfirmingTakeover(false);
  }, [conflict?.remoteMeta.rev, conflict?.active]);

  if (!conflict || !conflict.active) return null;

  const isReset = conflict.reason === 'external_reset';
  const headline = isReset
    ? 'Save data deleted in another tab'
    : 'Save updated in another tab';
  const description = isReset
    ? 'Autosave is paused here so deleted save data is not resurrected. Load the fresh reset state or explicitly keep playing with this tab’s progress.'
    : 'Autosave is paused in this tab to prevent overwriting newer progress saved in another tab.';

  return (
    <div
      data-testid="save-conflict-banner"
      role="alert"
      aria-live="assertive"
      className="fixed top-[calc(2.75rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-50 w-[min(calc(100vw-1rem),34rem)] pointer-events-auto"
    >
      <div className="rounded-xl border border-amber-400/45 bg-zinc-950/95 backdrop-blur-md shadow-2xl px-3.5 py-2.5 text-zinc-100 space-y-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-300">
            <AlertTriangle className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-xs sm:text-sm font-semibold text-amber-200 leading-snug">
              {headline}
            </div>
            <p className="text-[11px] sm:text-xs text-zinc-300 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        {!confirmingTakeover ? (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              data-testid="save-conflict-keep-here-btn"
              onClick={() => setConfirmingTakeover(true)}
              className="min-h-8 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/15 transition-colors cursor-pointer"
            >
              Keep Playing Here
            </button>
            <button
              type="button"
              data-testid="save-conflict-load-latest-btn"
              onClick={onLoadLatestSave}
              className="min-h-8 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/50 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Load Latest Save</span>
            </button>
          </div>
        ) : (
          <div
            data-testid="save-conflict-confirm-box"
            className="rounded-lg border border-rose-400/35 bg-rose-950/35 px-3 py-2 space-y-2"
          >
            <div className="flex items-start gap-2 text-[11px] sm:text-xs text-rose-100 leading-relaxed">
              <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Replace the other tab&apos;s saved progress with this tab&apos;s current state? The other tab will pause autosaving.
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="save-conflict-cancel-replace-btn"
                onClick={() => setConfirmingTakeover(false)}
                className="min-h-8 px-2.5 py-1 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/15 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="save-conflict-confirm-replace-btn"
                onClick={() => {
                  setConfirmingTakeover(false);
                  onKeepPlayingHere();
                }}
                className="min-h-8 px-3 py-1 rounded-lg text-xs font-semibold bg-amber-500/25 hover:bg-amber-500/35 text-amber-100 border border-amber-400/55 transition-colors cursor-pointer"
              >
                Confirm &amp; Replace Save
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
