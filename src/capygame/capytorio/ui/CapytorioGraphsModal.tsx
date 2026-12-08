import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Droplets, Factory, Search, X, Zap } from 'lucide-react';
import {
  CAPYTORIO_FLUID_SPECS,
  formatCapytorioPowerMw,
  getCapytorioItemMeta,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  expandExternalSearchTerms,
  matchesExpandedSearchTerms,
} from '../core/CapytorioExternalIdCodec';
import {
  STATS_WINDOW_IDS,
  type CapytorioStatsHistorySnapshot,
  type CapytorioStatsWindowId,
  type ThroughputSeriesSnapshot,
} from '../networks/CapytorioStatsHistory';
import type {
  CapytorioSurfaceId,
  CapytorioSurfaceSummary,
} from '../sim/CapytorioSurfaceState';

export interface CapytorioGraphsModalProps {
  activeSurfaceId: CapytorioSurfaceId;
  surfaces: ReadonlyArray<CapytorioSurfaceSummary>;
  getStatsSnapshot: (
    surfaceId: CapytorioSurfaceId,
    windowId: CapytorioStatsWindowId
  ) => CapytorioStatsHistorySnapshot | null;
  onClose: () => void;
}

type GraphCategoryTab = 'electric' | 'items' | 'fluids';

const SERIES_PALETTE = [
  '#4ade80',
  '#38bdf8',
  '#facc15',
  '#f97316',
  '#c084fc',
  '#f472b6',
  '#2dd4bf',
  '#fb7185',
];

function formatRatePerMin(val: number): string {
  if (!Number.isFinite(val) || val <= 0.001) return '0/m';
  if (val >= 1000) return `${(val / 1000).toFixed(1)}k/m`;
  if (val >= 100) return `${Math.round(val)}/m`;
  if (val >= 10) return `${val.toFixed(1)}/m`;
  return `${val.toFixed(2)}/m`;
}

function formatTotalCount(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
  return `${Math.round(val)}`;
}

function formatWindowTimeAgo(bucketsAgo: number, bucketSec: number): string {
  const sec = Math.max(0, bucketsAgo * bucketSec);
  if (sec < 1) return 'now';
  if (sec < 60) return `-${sec.toFixed(sec < 10 ? 1 : 0)}s`;
  const mins = sec / 60;
  return `-${mins.toFixed(mins < 10 ? 1 : 0)}m`;
}

function resolveSeriesDisplayName(id: string, isFluid: boolean): string {
  if (isFluid) {
    const spec = CAPYTORIO_FLUID_SPECS[id as CapytorioFluidId];
    if (spec?.name) return spec.name;
  } else {
    const meta = getCapytorioItemMeta(id as CapytorioItemId);
    if (meta?.name) return meta.name;
  }
  return id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function buildPolylinePoints(
  values: readonly number[],
  maxVal: number,
  width: number,
  height: number,
  padX: number,
  padY: number
): string {
  const n = values.length;
  if (n === 0) return '';
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const denom = maxVal > 1e-6 ? maxVal : 1;
  if (n === 1) {
    const y = padY + innerH - Math.min(1, Math.max(0, values[0] / denom)) * innerH;
    return `${padX.toFixed(1)},${y.toFixed(1)} ${(padX + innerW).toFixed(1)},${y.toFixed(1)}`;
  }
  const parts = new Array<string>(n);
  for (let i = 0; i < n; i++) {
    const x = padX + (i / (n - 1)) * innerW;
    const y = padY + innerH - Math.min(1, Math.max(0, values[i] / denom)) * innerH;
    parts[i] = `${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return parts.join(' ');
}

interface ChartLineSpec {
  id: string;
  label: string;
  color: string;
  values: readonly number[];
  dashed?: boolean;
  unit: string;
}

const ResponsiveSvgLineChart: React.FC<{
  lines: readonly ChartLineSpec[];
  bucketSec: number;
  yUnit: string;
  emptyLabel: string;
  testId: string;
}> = ({ lines, bucketSec, yUnit, emptyLabel, testId }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 560;
  const height = 168;
  const padX = 44;
  const padY = 14;

  const sampleCount = useMemo(() => {
    let m = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].values.length > m) m = lines[i].values.length;
    }
    return m;
  }, [lines]);

  const maxVal = useMemo(() => {
    let peak = 0;
    for (let i = 0; i < lines.length; i++) {
      const vals = lines[i].values;
      for (let j = 0; j < vals.length; j++) {
        if (vals[j] > peak) peak = vals[j];
      }
    }
    return peak > 1e-6 ? peak * 1.12 : 1;
  }, [lines]);

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (sampleCount <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const t = Math.max(0, Math.min(1, (relX - padX) / (width - padX * 2)));
    const idx = sampleCount <= 1 ? 0 : Math.round(t * (sampleCount - 1));
    setHoverIdx(idx);
  };

  const clampedHover =
    hoverIdx !== null && sampleCount > 0 ? Math.min(sampleCount - 1, Math.max(0, hoverIdx)) : null;
  const hoverX =
    clampedHover !== null
      ? padX +
        (sampleCount <= 1 ? 1 : clampedHover / (sampleCount - 1)) * (width - padX * 2)
      : null;

  const yTicks = [1, 0.5, 0];

  return (
    <div
      data-testid={testId}
      className="relative rounded-[2px] bg-[#111317] border border-[#2c313b] p-1.5 select-none"
    >
      {sampleCount === 0 ? (
        <div className="h-[150px] flex items-center justify-center text-[11px] font-mono text-[#7c8391] text-center px-3">
          {emptyLabel}
        </div>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-[156px] sm:h-[176px] block touch-pan-y cursor-crosshair"
            onPointerMove={handlePointer}
            onPointerDown={handlePointer}
            onPointerLeave={() => setHoverIdx(null)}
            role="img"
            aria-label="Production and power time-series graph"
          >
            {yTicks.map((frac) => {
              const y = padY + (1 - frac) * (height - padY * 2);
              const val = maxVal * frac;
              const label =
                yUnit === 'MW'
                  ? formatCapytorioPowerMw(val)
                  : val >= 100
                    ? `${Math.round(val)}`
                    : val.toFixed(1);
              return (
                <g key={frac}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="#252932"
                    strokeWidth="1"
                    strokeDasharray={frac > 0 ? '3 3' : undefined}
                  />
                  <text
                    x={padX - 4}
                    y={y + 3}
                    textAnchor="end"
                    fill="#8e95a2"
                    fontSize="9"
                    fontFamily="ui-monospace, monospace"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {lines.map((line) => {
              const pts = buildPolylinePoints(line.values, maxVal, width, height, padX, padY);
              if (!pts) return null;
              return (
                <polyline
                  key={line.id}
                  fill="none"
                  stroke={line.color}
                  strokeWidth={line.dashed ? '1.6' : '2'}
                  strokeDasharray={line.dashed ? '4 3' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={pts}
                />
              );
            })}

            {hoverX !== null && (
              <line
                x1={hoverX}
                y1={padY}
                x2={hoverX}
                y2={height - padY}
                stroke="#f4b054"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}
          </svg>

          {clampedHover !== null && (
            <div className="mt-1 px-2 py-1 rounded-[2px] bg-[#181b21] border border-[#343944] flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono tabular-nums">
              <span className="text-[#f4b054] font-semibold">
                {formatWindowTimeAgo(sampleCount - 1 - clampedHover, bucketSec)}
              </span>
              {lines.map((line) => {
                const v = line.values[clampedHover] ?? 0;
                return (
                  <span key={line.id} className="inline-flex items-center gap-1 text-[#dce0e8]">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: line.color }}
                    />
                    <span className="text-[#9aa0ac]">{line.label}:</span>
                    <strong>
                      {line.unit === 'MW'
                        ? formatCapytorioPowerMw(v)
                        : line.unit === 'MJ'
                          ? `${v.toFixed(1)} MJ`
                          : formatRatePerMin(v)}
                    </strong>
                  </span>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const CapytorioGraphsModal: React.FC<CapytorioGraphsModalProps> = React.memo(
  ({ activeSurfaceId, surfaces, getStatsSnapshot, onClose }) => {
    const [selectedSurfaceId, setSelectedSurfaceId] =
      useState<CapytorioSurfaceId>(activeSurfaceId);
    const [activeTab, setActiveTab] = useState<GraphCategoryTab>('electric');
    const [windowId, setWindowId] = useState<CapytorioStatsWindowId>('1m');
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [focusedSeriesId, setFocusedSeriesId] = useState<string | null>(null);
    const [refreshTick, setRefreshTick] = useState<number>(0);

    // Sync selected surface if active surface changes and previously selected surface no longer exists
    useEffect(() => {
      if (surfaces.length > 0 && !surfaces.some((s) => s.surfaceId === selectedSurfaceId)) {
        setSelectedSurfaceId(activeSurfaceId);
      }
    }, [activeSurfaceId, surfaces, selectedSurfaceId]);

    // Live 4 Hz refresh while modal is open
    useEffect(() => {
      const id = window.setInterval(() => {
        setRefreshTick((n) => n + 1);
      }, 250);
      return () => window.clearInterval(id);
    }, []);

    const snapshot = useMemo(
      () => getStatsSnapshot(selectedSurfaceId, windowId),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [getStatsSnapshot, selectedSurfaceId, windowId, refreshTick]
    );

    const expandedTerms = useMemo(
      () => expandExternalSearchTerms(searchQuery),
      [searchQuery]
    );

    const matchesFilter = (id: string, displayName: string, extraAliases = ''): boolean => {
      if (expandedTerms.length === 0) return true;
      const haystack = `${displayName} ${id} ${id.replace(/_/g, ' ')} ${extraAliases}`;
      return matchesExpandedSearchTerms(haystack, expandedTerms);
    };

    const filteredProducers = useMemo(() => {
      if (!snapshot) return [];
      return snapshot.electric.producers.filter((p) =>
        matchesFilter(p.id, p.label, p.searchAliases)
      );
    }, [snapshot, expandedTerms]);

    const filteredConsumers = useMemo(() => {
      if (!snapshot) return [];
      return snapshot.electric.consumers.filter((c) =>
        matchesFilter(c.id, c.label, c.searchAliases)
      );
    }, [snapshot, expandedTerms]);

    const filteredThroughputSeries = useMemo((): ThroughputSeriesSnapshot[] => {
      if (!snapshot) return [];
      const list = activeTab === 'fluids' ? snapshot.fluids : snapshot.items;
      return list.filter((s) =>
        matchesFilter(s.id, resolveSeriesDisplayName(s.id, s.isFluid))
      );
    }, [snapshot, activeTab, expandedTerms]);

    const electricChartLines = useMemo<ChartLineSpec[]>(() => {
      if (!snapshot) return [];
      const out: ChartLineSpec[] = [
        {
          id: 'prod',
          label: 'Production',
          color: '#4ade80',
          values: snapshot.electric.productionMw,
          unit: 'MW',
        },
        {
          id: 'cons',
          label: 'Consumption',
          color: '#f87171',
          values: snapshot.electric.consumptionMw,
          unit: 'MW',
        },
      ];
      return out;
    }, [snapshot]);

    const seriesColorById = useMemo<Map<string, string>>(() => {
      const map = new Map<string, string>();
      for (let i = 0; i < filteredThroughputSeries.length; i++) {
        map.set(filteredThroughputSeries[i].id, SERIES_PALETTE[i % SERIES_PALETTE.length]);
      }
      return map;
    }, [filteredThroughputSeries]);

    const throughputChartLines = useMemo<ChartLineSpec[]>(() => {
      const targetList = focusedSeriesId
        ? filteredThroughputSeries.filter((s) => s.id === focusedSeriesId)
        : filteredThroughputSeries.slice(0, 4);
      const out: ChartLineSpec[] = [];
      for (let i = 0; i < targetList.length; i++) {
        const s = targetList[i];
        const color = seriesColorById.get(s.id) ?? SERIES_PALETTE[i % SERIES_PALETTE.length];
        const name = resolveSeriesDisplayName(s.id, s.isFluid);
        if (s.totalProduced > 0 || s.avgProducedPerMin > 0) {
          out.push({
            id: `${s.id}:prod`,
            label: `${name} (+)`,
            color,
            values: s.producedPerMin,
            unit: '/m',
          });
        }
        if (s.totalConsumed > 0 || s.avgConsumedPerMin > 0) {
          out.push({
            id: `${s.id}:cons`,
            label: `${name} (-)`,
            color,
            values: s.consumedPerMin,
            dashed: true,
            unit: '/m',
          });
        }
      }
      return out;
    }, [filteredThroughputSeries, focusedSeriesId, seriesColorById]);

    const satPct = Math.round((snapshot?.electric.currentSatisfaction01 ?? 1) * 100);
    const satColorClass =
      satPct >= 95 ? 'bg-[#4ade80]' : satPct >= 60 ? 'bg-[#f4b054]' : 'bg-[#f87171]';
    const satTextClass =
      satPct >= 95 ? 'text-[#7ce680]' : satPct >= 60 ? 'text-[#f4b054]' : 'text-[#f87171]';

    const surfaceTabs: Array<{
      surfaceId: CapytorioSurfaceId;
      label: string;
      isActive: boolean;
    }> =
      surfaces.length > 0
        ? surfaces.map((surf) => ({
            surfaceId: surf.surfaceId,
            label: surf.properties.name,
            isActive: surf.isActive,
          }))
        : [
            {
              surfaceId: activeSurfaceId,
              label: activeSurfaceId
                .replace(/_/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase()),
              isActive: true,
            },
          ];

    return (
      <div
        data-testid="capytorio-graphs-modal-backdrop"
        onClick={onClose}
        onWheel={(e) => e.stopPropagation()}
        className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-zinc-950/75 overflow-hidden overscroll-contain"
      >
        <section
          data-testid="capytorio-graphs-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Power and Production Statistics"
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="w-full max-w-[820px] max-h-[88dvh] flex flex-col rounded-[3px] bg-[#1b1e24] border border-[#4a4f5c] shadow-[0_14px_38px_rgba(0,0,0,0.75)] text-[#e6e8ec] overflow-hidden"
        >
          {/* Header Bar */}
          <div className="px-2.5 py-1.5 bg-[#292d36] border-b border-[#111317] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Activity className="w-4 h-4 text-[#f4b054] shrink-0" />
              <h2 className="text-xs sm:text-sm font-bold tracking-tight text-[#f4b054] truncate">
                Power & Production Statistics
              </h2>
              <span className="hidden sm:inline text-[10px] font-mono text-[#8e95a2] px-1 py-0.5 rounded-[2px] bg-[#16181d] border border-[#343944]">
                [P]
              </span>
            </div>
            <button
              type="button"
              data-testid="capytorio-graphs-close-btn"
              onClick={onClose}
              aria-label="Close Power and Production Statistics"
              className="w-7 h-7 rounded-[2px] bg-[#30343e] hover:bg-[#3d4250] border border-[#525866] text-[#e6e8ec] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Surface Selector + Category Tabs + Window Pills */}
          <div className="px-2.5 py-2 bg-[#16191f] border-b border-[#2b303a] space-y-1.5 shrink-0">
            {/* Surface selector tabs */}
            <div
              data-testid="capytorio-graphs-surface-tabs"
              className="flex items-center gap-1 overflow-x-auto pb-0.5"
            >
              {surfaceTabs.map((surf) => {
                const isSel = surf.surfaceId === selectedSurfaceId;
                return (
                  <button
                    key={surf.surfaceId}
                    type="button"
                    data-testid={`capytorio-graphs-surface-${surf.surfaceId}`}
                    onClick={() => {
                      setSelectedSurfaceId(surf.surfaceId);
                      setFocusedSeriesId(null);
                    }}
                    className={`h-6 px-2 rounded-[2px] text-[10px] font-mono whitespace-nowrap shrink-0 cursor-pointer border ${
                      isSel
                        ? 'bg-[#e58926] border-[#f8c173] text-[#151618] font-bold'
                        : 'bg-[#252932] hover:bg-[#323743] border-[#424856] text-[#d5dae3]'
                    }`}
                  >
                    {surf.label}
                    {surf.isActive ? ' *' : ''}
                  </button>
                );
              })}
            </div>

            {/* Category tabs + Time Window pills + Search */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="capytorio-graphs-tab-electric"
                  onClick={() => {
                    setActiveTab('electric');
                    setFocusedSeriesId(null);
                  }}
                  className={`h-7 px-2 rounded-[2px] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer border ${
                    activeTab === 'electric'
                      ? 'bg-[#e58926] border-[#f8c173] text-[#151618]'
                      : 'bg-[#252932] hover:bg-[#323743] border-[#424856] text-[#dce0e8]'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span>Electric</span>
                </button>
                <button
                  type="button"
                  data-testid="capytorio-graphs-tab-items"
                  onClick={() => {
                    setActiveTab('items');
                    setFocusedSeriesId(null);
                  }}
                  className={`h-7 px-2 rounded-[2px] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer border ${
                    activeTab === 'items'
                      ? 'bg-[#e58926] border-[#f8c173] text-[#151618]'
                      : 'bg-[#252932] hover:bg-[#323743] border-[#424856] text-[#dce0e8]'
                  }`}
                >
                  <Factory className="w-3.5 h-3.5 shrink-0" />
                  <span>Items ({snapshot?.items.length ?? 0})</span>
                </button>
                <button
                  type="button"
                  data-testid="capytorio-graphs-tab-fluids"
                  onClick={() => {
                    setActiveTab('fluids');
                    setFocusedSeriesId(null);
                  }}
                  className={`h-7 px-2 rounded-[2px] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer border ${
                    activeTab === 'fluids'
                      ? 'bg-[#e58926] border-[#f8c173] text-[#151618]'
                      : 'bg-[#252932] hover:bg-[#323743] border-[#424856] text-[#dce0e8]'
                  }`}
                >
                  <Droplets className="w-3.5 h-3.5 shrink-0" />
                  <span>Fluids ({snapshot?.fluids.length ?? 0})</span>
                </button>
              </div>

              {/* 5s | 1m | 10m | 1h window pills */}
              <div className="flex items-center gap-1" role="group" aria-label="Time window">
                {STATS_WINDOW_IDS.map((win) => (
                  <button
                    key={win}
                    type="button"
                    data-testid={`capytorio-graphs-window-${win}`}
                    aria-pressed={windowId === win}
                    onClick={() => setWindowId(win)}
                    className={`h-7 px-2 rounded-[2px] text-[10.5px] font-mono cursor-pointer border ${
                      windowId === win
                        ? 'bg-[#38bdf8]/25 border-[#38bdf8] text-[#bae6fd] font-bold'
                        : 'bg-[#252932] hover:bg-[#323743] border-[#424856] text-[#b4bac6]'
                    }`}
                  >
                    {win}
                  </button>
                ))}
              </div>

              {/* Search box with Factorio/Capytorio alias matching */}
              <label className="relative flex-1 min-w-[140px] sm:max-w-[210px]">
                <Search className="w-3.5 h-3.5 text-[#8e95a2] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  data-testid="capytorio-graphs-search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter series / aliases..."
                  aria-label="Filter telemetry series"
                  className="w-full h-7 pl-7 pr-2 rounded-[2px] bg-[#101216] border border-[#3a404d] text-[11px] text-[#e6e8ec] placeholder-[#737b8a] focus:outline-none focus:border-[#f4b054]"
                />
              </label>
            </div>
          </div>

          {/* Scrollable Graph & Breakdown Body */}
          <div
            onWheel={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-2.5 space-y-2.5"
          >
            {activeTab === 'electric' && snapshot && (
              <>
                {/* Satisfaction & Accumulator Summary Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono tabular-nums">
                  <div className="p-2 rounded-[2px] bg-[#14171d] border border-[#2d323c] space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#9aa0ac]">Satisfaction</span>
                      <span className={`font-bold ${satTextClass}`}>{satPct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-[1px] bg-[#252a33] overflow-hidden">
                      <div
                        className={`h-full transition-[width] duration-150 ${satColorClass}`}
                        style={{ width: `${Math.min(100, Math.max(0, satPct))}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-2 rounded-[2px] bg-[#14171d] border border-[#2d323c] flex items-center justify-between text-[10.5px]">
                    <div>
                      <div className="text-[9.5px] text-[#9aa0ac]">Production / Max</div>
                      <div className="font-bold text-[#4ade80]">
                        {formatCapytorioPowerMw(snapshot.electric.currentProductionMw)} /{' '}
                        {formatCapytorioPowerMw(snapshot.electric.currentMaxCapacityMw)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9.5px] text-[#9aa0ac]">Consumption</div>
                      <div className="font-bold text-[#f87171]">
                        {formatCapytorioPowerMw(snapshot.electric.currentConsumptionMw)}
                      </div>
                    </div>
                  </div>

                  <div className="p-2 rounded-[2px] bg-[#14171d] border border-[#2d323c] space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#9aa0ac]">Accumulator Charge</span>
                      <span className="font-bold text-[#38bdf8]">
                        {snapshot.electric.currentAccumulatorMj.toFixed(1)} /{' '}
                        {snapshot.electric.currentAccumulatorCapacityMj.toFixed(0)} MJ
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-[1px] bg-[#252a33] overflow-hidden">
                      <div
                        className="h-full bg-[#38bdf8] transition-[width] duration-150"
                        style={{
                          width: `${
                            snapshot.electric.currentAccumulatorCapacityMj > 0
                              ? Math.min(
                                  100,
                                  (snapshot.electric.currentAccumulatorMj /
                                    snapshot.electric.currentAccumulatorCapacityMj) *
                                    100
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Power Production vs Consumption Curve */}
                <ResponsiveSvgLineChart
                  testId="capytorio-graphs-electric-chart"
                  lines={electricChartLines}
                  bucketSec={snapshot.bucketSec}
                  yUnit="MW"
                  emptyLabel="Collecting electric network samples..."
                />

                {/* Accumulator Charge Curve when accumulators exist */}
                {snapshot.electric.currentAccumulatorCapacityMj > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#9aa0ac]">
                      Accumulator Charge (MJ)
                    </div>
                    <ResponsiveSvgLineChart
                      testId="capytorio-graphs-accumulator-chart"
                      lines={[
                        {
                          id: 'acc_mj',
                          label: 'Stored MJ',
                          color: '#38bdf8',
                          values: snapshot.electric.accumulatorMj,
                          unit: 'MJ',
                        },
                      ]}
                      bucketSec={snapshot.bucketSec}
                      yUnit="MJ"
                      emptyLabel="Collecting accumulator samples..."
                    />
                  </div>
                )}

                {/* Per-Building-Type Production vs Consumption Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-[2px] bg-[#14171d] border border-[#2d323c] p-2 space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#4ade80] font-bold">
                      Production Breakdown
                    </div>
                    {filteredProducers.map((cat) => (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="truncate text-[#dce0e8]">{cat.label}</span>
                        </span>
                        <span className="text-right shrink-0 text-[#b4bac6]">
                          <strong className="text-[#e6e8ec]">
                            {formatCapytorioPowerMw(cat.currentMw)}
                          </strong>{' '}
                          <span className="text-[9.5px] text-[#7c8391]">
                            (avg {formatCapytorioPowerMw(cat.avgMw)})
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-[2px] bg-[#14171d] border border-[#2d323c] p-2 space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#f87171] font-bold">
                      Consumption Breakdown
                    </div>
                    {filteredConsumers.map((cat) => (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="truncate text-[#dce0e8]">{cat.label}</span>
                        </span>
                        <span className="text-right shrink-0 text-[#b4bac6]">
                          <strong className="text-[#e6e8ec]">
                            {formatCapytorioPowerMw(cat.currentMw)}
                          </strong>{' '}
                          <span className="text-[9.5px] text-[#7c8391]">
                            (avg {formatCapytorioPowerMw(cat.avgMw)})
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {(activeTab === 'items' || activeTab === 'fluids') && snapshot && (
              <>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#9aa0ac]">
                  <span>
                    {focusedSeriesId
                      ? `Isolated: ${resolveSeriesDisplayName(focusedSeriesId, activeTab === 'fluids')} (solid = produced, dashed = consumed)`
                      : `Top ${Math.min(4, filteredThroughputSeries.length)} ${activeTab} (/min — solid = produced, dashed = consumed)`}
                  </span>
                  {focusedSeriesId && (
                    <button
                      type="button"
                      onClick={() => setFocusedSeriesId(null)}
                      className="text-[#f4b054] hover:underline cursor-pointer"
                    >
                      Show all
                    </button>
                  )}
                </div>

                <ResponsiveSvgLineChart
                  testId={`capytorio-graphs-${activeTab}-chart`}
                  lines={throughputChartLines}
                  bucketSec={snapshot.bucketSec}
                  yUnit="/m"
                  emptyLabel={
                    filteredThroughputSeries.length > 0
                      ? `Collecting ${windowId} window samples...`
                      : activeTab === 'fluids'
                        ? 'No fluid production or consumption recorded on this surface yet.'
                        : 'No item production or consumption recorded on this surface yet.'
                  }
                />

                {/* Paired Produced vs Consumed Breakdown Tables */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-[2px] bg-[#14171d] border border-[#2d323c] p-2 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#4ade80] font-bold">
                      Production ({activeTab === 'fluids' ? 'fluids/min' : 'items/min'})
                    </div>
                    {filteredThroughputSeries.filter((s) => s.totalProduced > 0).length === 0 ? (
                      <div className="text-[10px] text-[#7c8391] py-2">None matching filter.</div>
                    ) : (
                      filteredThroughputSeries
                        .filter((s) => s.totalProduced > 0)
                        .map((s, idx) => {
                          const isFocused = focusedSeriesId === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() =>
                                setFocusedSeriesId((prev) => (prev === s.id ? null : s.id))
                              }
                              className={`w-full px-1.5 py-1 rounded-[2px] flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-left cursor-pointer border ${
                                isFocused
                                  ? 'bg-[#2a2318] border-[#f4b054]'
                                  : 'bg-[#191d24] hover:bg-[#222731] border-transparent'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      seriesColorById.get(s.id) ??
                                      SERIES_PALETTE[idx % SERIES_PALETTE.length],
                                  }}
                                />
                                <span className="truncate text-[#dce0e8]">
                                  {resolveSeriesDisplayName(s.id, s.isFluid)}
                                </span>
                              </span>
                              <span className="shrink-0 text-right">
                                <strong className="text-[#4ade80]">
                                  {formatRatePerMin(s.avgProducedPerMin)}
                                </strong>{' '}
                                <span className="text-[9.5px] text-[#7c8391]">
                                  ({formatTotalCount(s.totalProduced)})
                                </span>
                              </span>
                            </button>
                          );
                        })
                    )}
                  </div>

                  <div className="rounded-[2px] bg-[#14171d] border border-[#2d323c] p-2 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#f87171] font-bold">
                      Consumption ({activeTab === 'fluids' ? 'fluids/min' : 'items/min'})
                    </div>
                    {filteredThroughputSeries.filter((s) => s.totalConsumed > 0).length === 0 ? (
                      <div className="text-[10px] text-[#7c8391] py-2">None matching filter.</div>
                    ) : (
                      filteredThroughputSeries
                        .filter((s) => s.totalConsumed > 0)
                        .map((s, idx) => {
                          const isFocused = focusedSeriesId === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() =>
                                setFocusedSeriesId((prev) => (prev === s.id ? null : s.id))
                              }
                              className={`w-full px-1.5 py-1 rounded-[2px] flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-left cursor-pointer border ${
                                isFocused
                                  ? 'bg-[#2a2318] border-[#f4b054]'
                                  : 'bg-[#191d24] hover:bg-[#222731] border-transparent'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      seriesColorById.get(s.id) ??
                                      SERIES_PALETTE[idx % SERIES_PALETTE.length],
                                  }}
                                />
                                <span className="truncate text-[#dce0e8]">
                                  {resolveSeriesDisplayName(s.id, s.isFluid)}
                                </span>
                              </span>
                              <span className="shrink-0 text-right">
                                <strong className="text-[#f87171]">
                                  {formatRatePerMin(s.avgConsumedPerMin)}
                                </strong>{' '}
                                <span className="text-[9.5px] text-[#7c8391]">
                                  ({formatTotalCount(s.totalConsumed)})
                                </span>
                              </span>
                            </button>
                          );
                        })
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    );
  }
);
