import React from 'react';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import type { CapytorioUiSnapshot } from '../../engine/CapytorioFactoryEngine';
import type { CapytorioSurfaceId } from '../../engine/capytorio/CapytorioSurfaceState';

const PLANET_ROWS: ReadonlyArray<{
  id: CapytorioPlanetId;
  name: string;
  accent: string;
  solarPct: number;
}> = [
  { id: 'nauvis', name: 'Nauvis', accent: '#34d399', solarPct: 100 },
  { id: 'vulcanus', name: 'Vulcanus', accent: '#fb923c', solarPct: 400 },
  { id: 'gleba', name: 'Gleba', accent: '#a3e635', solarPct: 50 },
  { id: 'fulgora', name: 'Fulgora', accent: '#c084fc', solarPct: 20 },
  { id: 'aquilo', name: 'Aquilo', accent: '#38bdf8', solarPct: 1 },
];

export interface CapytorioRemoteViewBarProps {
  snap: CapytorioUiSnapshot;
  onSelectSurface: (surfaceId: CapytorioSurfaceId) => void;
  onExitRemoteView: () => void;
  onFlyUfoToPlanet?: (planetId: CapytorioPlanetId) => void;
  onOpenMapSearch?: () => void;
}

export const CapytorioRemoteViewBar: React.FC<CapytorioRemoteViewBarProps> = ({
  snap,
  onSelectSurface,
  onExitRemoteView,
  onFlyUfoToPlanet,
  onOpenMapSearch,
}) => {
  const rv = snap.remoteView;
  const viewedId = rv?.viewedSurfaceId ?? snap.surfaceId ?? 'nauvis';
  const physicalId = rv?.physicalSurfaceId ?? 'nauvis';
  const visitedSet = new Set<CapytorioPlanetId>(rv?.visitedPlanets ?? ['nauvis']);
  const unlockedSet = new Set<string>(snap.unlockedTechs ?? []);
  const platforms = snap.spacePlatforms ?? [];

  return (
    <div
      data-testid="capytorio-remote-view-bar"
      className="pointer-events-auto fixed left-2 top-14 z-40 w-[236px] max-w-[calc(100vw-1rem)] rounded-sm border border-[#4a4f59] bg-[#1e2127]/95 text-[#e2e8f0] shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-sm"
    >
      <div className="flex items-center justify-between gap-1.5 border-b border-[#3a3f48] bg-[#262a32] px-2.5 py-1.5">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
            Remote View [M]
          </div>
          <div className="truncate text-[10px] text-slate-400">
            Viewing: <span className="font-semibold text-amber-300">{rv?.viewedSurfaceName ?? viewedId}</span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onOpenMapSearch && (
            <button
              type="button"
              data-testid="capytorio-remote-view-search-btn"
              onClick={onOpenMapSearch}
              className="shrink-0 rounded-sm border border-sky-400/60 bg-sky-500/20 px-1.5 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/30 cursor-pointer"
              title="Search ore patches, oil, buildings, and recipes [Ctrl+F]"
            >
              Find
            </button>
          )}
          <button
            type="button"
            data-testid="capytorio-remote-view-exit-btn"
            onClick={onExitRemoteView}
            className="shrink-0 rounded-sm border border-amber-500/60 bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
            title="Return to your Capybara body (M or Esc)"
          >
            Return [M]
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
                p.id === 'nauvis' ||
                snap.freeBuildMode ||
                unlockedSet.has(`planet_discovery_${p.id}`);
              const visited = p.id === 'nauvis' || visitedSet.has(p.id);
              const canView = p.id === 'nauvis' || snap.freeBuildMode || (discovered && visited);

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
                    disabled={!canView}
                    onClick={() => onSelectSurface(p.id)}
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

        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Space Platforms</span>
            <span className="font-mono text-sky-300">{platforms.length}</span>
          </div>
          {platforms.length === 0 ? (
            <div className="rounded-sm border border-dashed border-[#3f4552] bg-[#181b20] px-2 py-1.5 text-[10px] text-slate-400">
              Launch a Space platform starter pack from a 9x9 Rocket silo to build an orbital platform.
            </div>
          ) : (
            <div className="space-y-1">
              {platforms.map((plat) => {
                const isViewed = viewedId === plat.surfaceId;
                const statusText =
                  plat.inTransit && plat.destinationPlanetId
                    ? `${plat.locationPlanetId} -> ${plat.destinationPlanetId} ${Math.round(plat.transitProgress01 * 100)}% (${Math.round(plat.velocityKmPerSec)} km/s)`
                    : `Orbiting ${plat.locationPlanetId} · ${Math.round(plat.solarPowerPct)}% solar`;
                return (
                  <button
                    key={plat.surfaceId}
                    type="button"
                    data-testid={`remote-surface-${plat.surfaceId}`}
                    onClick={() => onSelectSurface(plat.surfaceId)}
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
          )}
        </div>
      </div>
    </div>
  );
};

export default CapytorioRemoteViewBar;
