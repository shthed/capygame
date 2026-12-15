import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  getCapytorioPlanetDisplayName,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';
import type { CapytorioUiSnapshot } from '../sim/CapytorioFactoryEngine';
import type { CapytorioSurfaceId } from '../sim/CapytorioSurfaceState';

const PLANET_ROWS: ReadonlyArray<{
  id: CapytorioPlanetId;
  name: string;
  fullName: string;
  accent: string;
  solarPct: number;
}> = [
  { id: 'capys_world', name: getCapytorioPlanetDisplayName('capys_world', true), fullName: getCapytorioPlanetDisplayName('capys_world', false), accent: '#34d399', solarPct: 100 },
  { id: 'lava_world', name: getCapytorioPlanetDisplayName('lava_world', true), fullName: getCapytorioPlanetDisplayName('lava_world', false), accent: '#fb923c', solarPct: 400 },
  { id: 'swamp_world', name: getCapytorioPlanetDisplayName('swamp_world', true), fullName: getCapytorioPlanetDisplayName('swamp_world', false), accent: '#a3e635', solarPct: 50 },
  { id: 'zappy_world', name: getCapytorioPlanetDisplayName('zappy_world', true), fullName: getCapytorioPlanetDisplayName('zappy_world', false), accent: '#c084fc', solarPct: 20 },
  { id: 'penguin_world', name: getCapytorioPlanetDisplayName('penguin_world', true), fullName: getCapytorioPlanetDisplayName('penguin_world', false), accent: '#38bdf8', solarPct: 1 },
];

export interface CapytorioRemoteViewBarProps {
  snap: CapytorioUiSnapshot;
  onSelectSurface: (surfaceId: CapytorioSurfaceId) => void;
  onExitRemoteView: () => void;
  onFlyUfoToPlanet?: (planetId: CapytorioPlanetId) => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

export const CapytorioRemoteViewBar: React.FC<CapytorioRemoteViewBarProps> = ({
  snap,
  onSelectSurface,
  onExitRemoteView,
  onFlyUfoToPlanet,
  collapsed,
  onToggleCollapsed,
}) => {
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const isCollapsed = collapsed !== undefined ? collapsed : localCollapsed;
  const handleToggleCollapsed = () => {
    if (onToggleCollapsed) {
      onToggleCollapsed();
    } else {
      setLocalCollapsed((prev) => !prev);
    }
  };

  const rv = snap.remoteView;
  const viewedId = rv?.viewedSurfaceId ?? snap.surfaceId ?? 'capys_world';
  const physicalId = rv?.physicalSurfaceId ?? 'capys_world';
  const isActivelyRemoteViewing = Boolean(
    rv?.isActivelyRemoteViewing ?? viewedId !== physicalId
  );
  const visitedSet = new Set<CapytorioPlanetId>(rv?.visitedPlanets ?? ['capys_world']);
  const unlockedSet = new Set<string>(snap.unlockedTechs ?? []);
  const platforms = snap.spacePlatforms ?? [];
  const activePlatform = viewedId.startsWith('space_platform')
    ? platforms.find((p) => p.surfaceId === viewedId) ?? null
    : null;
  const viewedPlanetRow = PLANET_ROWS.find((p) => p.id === viewedId);
  const viewedAccent = viewedPlanetRow?.accent ?? '#38bdf8';
  const viewedLabel = rv?.viewedSurfaceName ?? viewedPlanetRow?.name ?? viewedId;

  const handleSelectSurface = (surfaceId: CapytorioSurfaceId) => {
    onSelectSurface(surfaceId);
    if (
      collapsed === undefined &&
      typeof window !== 'undefined' &&
      window.innerWidth < 640
    ) {
      setLocalCollapsed(true);
    }
  };

  if (isCollapsed) {
    const transitBadge =
      activePlatform?.inTransit && activePlatform.destinationPlanetId
        ? `${Math.round(activePlatform.transitProgress01 * 100)}%`
        : null;
    return (
      <div
        data-testid="capytorio-remote-view-pill"
        className="pointer-events-auto fixed left-2 top-14 z-40 flex max-w-[calc(100vw-1rem)] items-center gap-1.5 rounded-sm border border-[#4a4f59] bg-[#1e2127]/92 px-2 py-1 text-[10px] text-[#e2e8f0] shadow-[0_6px_18px_rgba(0,0,0,0.6)] backdrop-blur-sm"
      >
        <button
          type="button"
          data-testid="capytorio-remote-view-expand-btn"
          aria-expanded={false}
          aria-label="Show Remote View menu"
          title="Show Remote View planets & space platforms menu"
          onClick={handleToggleCollapsed}
          className="flex min-w-0 items-center gap-1.5 text-left hover:text-amber-200 cursor-pointer"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: viewedAccent }}
          />
          <span className="max-w-[132px] truncate font-semibold text-amber-300">
            {viewedLabel}
          </span>
          {transitBadge && (
            <span className="shrink-0 rounded bg-sky-500/20 px-1 font-mono text-[9px] font-semibold text-sky-200">
              {transitBadge}
            </span>
          )}
          <ChevronDown className="h-3 w-3 shrink-0 text-slate-300" aria-hidden="true" />
        </button>
        {isActivelyRemoteViewing && (
          <button
            type="button"
            data-testid="capytorio-remote-view-exit-btn"
            onClick={onExitRemoteView}
            className="shrink-0 rounded-sm border border-amber-500/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
            title="Return to your Capybara body (M or Esc)"
          >
            Return [M]
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="capytorio-remote-view-bar"
      className="pointer-events-auto fixed left-2 top-14 z-40 w-[236px] max-w-[calc(100vw-1rem)] rounded-sm border border-[#4a4f59] bg-[#1e2127]/95 text-[#e2e8f0] shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-sm"
    >
      <div className="flex items-center justify-between gap-1 border-b border-[#3a3f48] bg-[#262a32] px-2.5 py-1.5">
        <div className="min-w-0 truncate text-[10px] text-slate-400">
          Viewing:{' '}
          <span className="font-semibold text-amber-300">
            {viewedLabel}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {isActivelyRemoteViewing && (
            <button
              type="button"
              data-testid="capytorio-remote-view-exit-btn"
              onClick={onExitRemoteView}
              className="shrink-0 rounded-sm border border-amber-500/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
              title="Return to your Capybara body (M or Esc)"
            >
              Return [M]
            </button>
          )}
          <button
            type="button"
            data-testid="capytorio-remote-view-collapse-btn"
            aria-expanded={true}
            aria-label="Hide Remote View menu"
            title="Hide Remote View menu"
            onClick={handleToggleCollapsed}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-[#4a4f59] bg-[#303540] text-slate-300 hover:border-sky-400/70 hover:text-white cursor-pointer"
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="max-h-[60vh] space-y-2 overflow-y-auto p-2 text-[11px]">
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            CapySol Planets
          </div>
          <div className="space-y-1">
            {PLANET_ROWS.map((p) => {
              const isPhysical = physicalId === p.id;
              const isViewed = viewedId === p.id;
              const discovered =
                p.id === 'capys_world' ||
                snap.freeBuildMode ||
                unlockedSet.has(`planet_discovery_${p.id}`);
              const visited = p.id === 'capys_world' || visitedSet.has(p.id);
              const canView = p.id === 'capys_world' || snap.freeBuildMode || (discovered && visited);

              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-1 rounded-sm border px-2 py-1 ${
                    isViewed
                      ? 'border-sky-400 bg-sky-500/20 text-white'
                      : 'border-[#3a3f48] bg-[#2a2e36]/80 text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`remote-surface-${p.id}`}
                    title={p.fullName}
                    disabled={!canView}
                    onClick={() => handleSelectSurface(p.id)}
                    className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${
                      canView ? 'cursor-pointer hover:text-amber-200' : 'cursor-not-allowed opacity-55'
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: p.accent }}
                    />
                    <span className="truncate font-semibold">{p.name}</span>
                    {isPhysical && (
                      <span className="rounded bg-emerald-500/25 px-1 text-[9px] font-bold text-emerald-300">
                        You
                      </span>
                    )}
                    {!canView && (
                      <span className="text-[9px] text-slate-400">
                        {discovered ? 'Visit first' : 'Locked'}
                      </span>
                    )}
                  </button>
                  {onFlyUfoToPlanet && !isPhysical && (discovered || snap.freeBuildMode) && (
                    <button
                      type="button"
                      onClick={() => onFlyUfoToPlanet(p.id)}
                      className="shrink-0 rounded-sm border border-[#4b5260] bg-[#323742] px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 hover:border-amber-400"
                      title={`Fly UFO to ${p.name}`}
                    >
                      Fly UFO
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {platforms.length > 0 && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Space Platforms</span>
              <span className="font-mono text-sky-300">{platforms.length}</span>
            </div>
            <div className="space-y-1">
              {platforms.map((plat) => {
                const isViewed = viewedId === plat.surfaceId;
                const locLabel = getCapytorioPlanetDisplayName(plat.locationPlanetId, true);
                const destLabel = plat.destinationPlanetId
                  ? getCapytorioPlanetDisplayName(plat.destinationPlanetId, true)
                  : null;
                const statusText =
                  plat.inTransit && destLabel
                    ? `${locLabel} -> ${destLabel} ${Math.round(plat.transitProgress01 * 100)}% (${Math.round(plat.velocityKmPerSec)} km/s)`
                    : `Orbiting ${locLabel} · ${Math.round(plat.solarPowerPct)}% solar`;
                return (
                  <button
                    key={plat.surfaceId}
                    type="button"
                    data-testid={`remote-surface-${plat.surfaceId}`}
                    onClick={() => handleSelectSurface(plat.surfaceId)}
                    className={`w-full rounded-sm border px-2 py-1 text-left ${
                      isViewed
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-[#3a3f48] bg-[#2a2e36]/80 text-slate-200 hover:border-sky-400/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate font-semibold text-sky-200">{plat.name}</span>
                      <span className="shrink-0 font-mono text-[9px] text-slate-300">
                        {plat.foundationCount} tiles
                      </span>
                    </div>
                    <div className="truncate text-[9px] text-slate-400">{statusText}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CapytorioRemoteViewBar;

