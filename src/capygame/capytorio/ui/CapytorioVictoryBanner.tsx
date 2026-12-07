import React from 'react';

export interface CapytorioVictoryBannerProps {
  visible: boolean;
  platformName?: string;
  shatteredDistanceKm?: number;
  promethiumChunks?: number;
  onContinueShatteredPlanet?: () => void;
  onDismiss: () => void;
}

/**
 * Celebratory non-blocking Space Age Victory Banner shown when a Space Platform
 * first reaches the Solar System Edge, with instant one-tap continuation toward
 * the Booped Planet (4,000,000 km) for Promethium science & infinite research.
 */
export const CapytorioVictoryBanner: React.FC<CapytorioVictoryBannerProps> = ({
  visible,
  platformName,
  shatteredDistanceKm = 0,
  promethiumChunks = 0,
  onContinueShatteredPlanet,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      data-testid="capytorio-victory-banner"
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed left-1/2 top-14 z-40 w-[min(92vw,420px)] -translate-x-1/2 rounded-2xl border border-cyan-300/60 bg-slate-950/92 px-4 py-3 text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-widest text-cyan-300">
            Space Age Victory · Solar System Edge Reached
          </div>
          <div className="mt-0.5 text-sm font-bold text-white">
            {platformName ? `${platformName} crossed the Heliopause!` : 'CapySol Heliopause Reached!'}
          </div>
          <p className="mt-1 text-xs leading-snug text-slate-300">
            Your interplanetary factory conquered Lava World, Zappy World, Swamp World, and Penguin World. Continue into
            deep space toward the Booped Planet (4,000,000 km) to harvest Promethium chunks for
            infinite Research productivity.
          </p>
          {(shatteredDistanceKm > 0 || promethiumChunks > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-semibold text-rose-300">
              <span>Shattered Distance: {shatteredDistanceKm.toLocaleString()} km</span>
              <span>Promethium Chunks: {promethiumChunks.toLocaleString()}</span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss Space Age Victory Banner"
          className="shrink-0 rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          Close
        </button>
      </div>
      {onContinueShatteredPlanet && (
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={onContinueShatteredPlanet}
            className="rounded-lg bg-gradient-to-r from-cyan-500 to-rose-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow hover:brightness-110"
          >
            Chart Course to Booped Planet
          </button>
        </div>
      )}
    </div>
  );
};
