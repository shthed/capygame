import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Radar,
  Search,
  X,
} from 'lucide-react';
import {
  CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS,
  type CapytorioMapSearchCategory,
  type CapytorioMapSearchHighlight,
  type CapytorioMapSearchPin,
  type CapytorioMapSearchResponse,
  type CapytorioMapSearchResult,
} from '../mapgen/CapytorioMapSearch';

export interface CapytorioMapSearchPanelProps {
  open: boolean;
  minimized?: boolean;
  onMinimizedChange?: (minimized: boolean) => void;
  surfaceId: string;
  remoteViewActive: boolean;
  pins: ReadonlyArray<CapytorioMapSearchPin>;
  onClose: () => void;
  onSearchMap: (
    query: string,
    options?: {
      category?: CapytorioMapSearchCategory;
      scanRadiusTiles?: number;
      maxResults?: number;
    }
  ) => CapytorioMapSearchResponse | null;
  onFocusTile: (gx: number, gz: number) => void;
  onTogglePin: (result: CapytorioMapSearchResult) => void;
  onRemovePin: (pinId: string) => void;
  onSyncHighlights: (highlights: ReadonlyArray<CapytorioMapSearchHighlight>) => void;
}

const CATEGORY_TABS: ReadonlyArray<{ id: CapytorioMapSearchCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'resource', label: 'Resources' },
  { id: 'building', label: 'Buildings' },
  { id: 'recipe', label: 'Recipes' },
];

function hexToCss(hex: number): string {
  return `#${(hex >>> 0).toString(16).padStart(6, '0')}`;
}

function kindBadgeLabel(kind: CapytorioMapSearchResult['kind']): string {
  switch (kind) {
    case 'resource':
      return 'Patch';
    case 'recipe':
      return 'Recipe';
    case 'chest_item':
      return 'Chest';
    case 'train_stop':
      return 'Stop';
    default:
      return 'Bldg';
  }
}

export const CapytorioMapSearchPanel: React.FC<CapytorioMapSearchPanelProps> = ({
  open,
  minimized,
  onMinimizedChange,
  surfaceId,
  remoteViewActive,
  pins,
  onClose,
  onSearchMap,
  onFocusTile,
  onTogglePin,
  onRemovePin,
  onSyncHighlights,
}) => {
  const inputId = useId();
  const panelBodyId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [internalMinimized, setInternalMinimized] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CapytorioMapSearchCategory>('all');
  const [scanRadiusTiles, setScanRadiusTiles] = useState<number>(192);
  const [response, setResponse] = useState<CapytorioMapSearchResponse | null>(null);
  const [activeResultId, setActiveResultId] = useState<string | null>(null);

  const isMinimized = minimized !== undefined ? minimized : internalMinimized;
  const setMinimized = useCallback(
    (next: boolean) => {
      if (minimized === undefined) {
        setInternalMinimized(next);
      }
      onMinimizedChange?.(next);
    },
    [minimized, onMinimizedChange]
  );

  // Reset internal minimized state when search is closed
  useEffect(() => {
    if (!open && minimized === undefined) {
      setInternalMinimized(false);
    }
  }, [open, minimized]);

  const pinnedIdSet = useMemo(() => new Set(pins.map((p) => p.id)), [pins]);

  const runSearch = useCallback(
    (q: string, cat: CapytorioMapSearchCategory, radius: number) => {
      const res = onSearchMap(q, { category: cat, scanRadiusTiles: radius, maxResults: 96 });
      setResponse(res);
    },
    [onSearchMap]
  );

  // Focus input when opened or restored from minimized
  useEffect(() => {
    if (!open || isMinimized) return;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, isMinimized]);

  // Re-run search when panel is open and query, category, radius, or surface changes
  useEffect(() => {
    if (!open) return;
    runSearch(query, category, scanRadiusTiles);
  }, [open, query, category, scanRadiusTiles, surfaceId, runSearch]);

  // Sync 3D pulsing highlights (stays active while minimized so players can inspect results on the map)
  useEffect(() => {
    const highlights: CapytorioMapSearchHighlight[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < pins.length; i++) {
      const p = pins[i];
      const key = `${p.gx},${p.gz}`;
      seen.add(key);
      highlights.push({
        gx: p.gx,
        gz: p.gz,
        radiusTiles: p.radiusTiles,
        colorHex: p.colorHex,
        pinned: true,
      });
    }
    if (open && response && (query.trim().length > 0 || category !== 'all' || activeResultId)) {
      const list = response.results;
      for (
        let i = 0;
        i < list.length && highlights.length < CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS;
        i++
      ) {
        const r = list[i];
        const key = `${r.gx},${r.gz}`;
        if (seen.has(key)) continue;
        seen.add(key);
        highlights.push({
          gx: r.gx,
          gz: r.gz,
          radiusTiles: r.radiusTiles,
          colorHex: r.colorHex,
          pinned: r.id === activeResultId,
        });
      }
    }
    onSyncHighlights(highlights);
  }, [open, response, query, category, activeResultId, pins, onSyncHighlights]);

  const handleJump = useCallback(
    (gx: number, gz: number, id: string) => {
      setActiveResultId(id);
      onFocusTile(gx, gz);
    },
    [onFocusTile]
  );

  const resultsList = response?.results ?? [];
  const activeResultIndex = useMemo(() => {
    if (!activeResultId || resultsList.length === 0) return -1;
    return resultsList.findIndex((r) => r.id === activeResultId);
  }, [activeResultId, resultsList]);

  const handleStepResult = useCallback(
    (delta: -1 | 1) => {
      if (resultsList.length === 0) return;
      const nextIdx =
        activeResultIndex < 0
          ? delta > 0
            ? 0
            : resultsList.length - 1
          : (activeResultIndex + delta + resultsList.length) % resultsList.length;
      const target = resultsList[nextIdx];
      if (target) {
        handleJump(target.gx, target.gz, target.id);
      }
    },
    [activeResultIndex, handleJump, resultsList]
  );

  if (!open && pins.length === 0) {
    return null;
  }

  // Dock cleanly beside the Remote View rail on desktop, or top-left when Remote View is closed
  const panelPositionClass = remoteViewActive
    ? 'left-2 top-[calc(3.5rem+1px)] sm:left-[252px]'
    : 'left-2 top-14';

  const activeCategoryLabel =
    CATEGORY_TABS.find((t) => t.id === category)?.label ?? 'Map Search';
  const minimizedSummaryLabel = query.trim()
    ? query.trim()
    : category !== 'all'
      ? activeCategoryLabel
      : 'Map Search';
  const minimizedAccentHex =
    (activeResultIndex >= 0 ? resultsList[activeResultIndex]?.colorHex : resultsList[0]?.colorHex) ??
    null;
  const minimizedCountBadge =
    activeResultIndex >= 0 && resultsList.length > 0
      ? `${activeResultIndex + 1}/${response?.totalMatched ?? resultsList.length}`
      : response
        ? String(response.totalMatched)
        : '...';

  return (
    <>
      {open && isMinimized && (
        <section
          data-testid="capytorio-map-search-minimized"
          aria-label="Minimized Map Search"
          className={`pointer-events-auto fixed ${panelPositionClass} z-40 inline-flex items-center gap-1 max-w-[calc(100vw-1rem)] rounded-sm border border-sky-400/65 bg-[#1e2127]/95 px-1.5 py-1 text-[#e2e8f0] shadow-[0_8px_22px_rgba(0,0,0,0.68)] backdrop-blur-sm`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onClose();
            }
          }}
        >
          <button
            type="button"
            data-testid="capytorio-map-search-expand-btn"
            aria-expanded={false}
            onClick={() => setMinimized(false)}
            title="Expand Map Search window"
            className="flex min-h-6 min-w-0 items-center gap-1.5 rounded-[2px] px-1 text-left hover:bg-[#2a2f3a] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
          >
            <span className="sr-only">Expand Map Search: </span>
            {minimizedAccentHex !== null && (query.trim().length > 0 || category !== 'all') ? (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                style={{ backgroundColor: hexToCss(minimizedAccentHex) }}
                aria-hidden="true"
              />
            ) : (
              <Search className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            )}
            <span className="max-w-[118px] truncate text-[11px] font-semibold text-slate-100">
              {minimizedSummaryLabel}
            </span>
            <span className="shrink-0 rounded bg-[#14171d] px-1 py-0.5 font-mono text-[9.5px] font-semibold text-sky-200">
              {minimizedCountBadge}
            </span>
            <Maximize2 className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
          </button>

          {resultsList.length > 1 && (
            <div className="flex items-center gap-0.5 shrink-0 border-l border-[#3a3f48] pl-1">
              <button
                type="button"
                data-testid="capytorio-map-search-prev-btn"
                onClick={() => handleStepResult(-1)}
                aria-label="Previous search match"
                title="Jump to previous search match"
                className="h-6 w-6 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="capytorio-map-search-next-btn"
                onClick={() => handleStepResult(1)}
                aria-label="Next search match"
                title="Jump to next search match"
                className="h-6 w-6 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="capytorio-map-search-close-btn"
            onClick={onClose}
            aria-label="Close Map Search"
            title="Close Map Search [Esc]"
            className="h-6 w-6 shrink-0 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </section>
      )}

      {open && !isMinimized && (
        <section
          data-testid="capytorio-map-search-panel"
          aria-label="Map Resource and Factory Search"
          className={`pointer-events-auto fixed ${panelPositionClass} z-40 w-[286px] max-w-[calc(100vw-1rem)] rounded-sm border border-[#4a4f59] bg-[#1e2127]/96 text-[#e2e8f0] shadow-[0_10px_28px_rgba(0,0,0,0.72)] backdrop-blur-sm`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onClose();
            }
          }}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-1.5 border-b border-[#3a3f48] bg-[#262a32] px-2.5 py-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Search className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300 truncate">
                Map Search <span className="hidden sm:inline">[Ctrl+F]</span>
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="capytorio-map-search-wider-btn"
                onClick={() => setScanRadiusTiles((r) => (r >= 320 ? 192 : 320))}
                title={
                  scanRadiusTiles >= 320
                    ? 'Scanning wide radius (320 tiles) — click for standard 192t'
                    : 'Scan wider map area (320-tile radius)'
                }
                className={`h-6 px-1.5 rounded-[2px] border text-[9px] font-mono font-semibold flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
                  scanRadiusTiles >= 320
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-[#4a5160] bg-[#2d323d] text-slate-300 hover:border-sky-400/70'
                }`}
              >
                <Radar className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{scanRadiusTiles}t</span>
              </button>
              <button
                type="button"
                data-testid="capytorio-map-search-minimize-btn"
                aria-expanded={true}
                aria-controls={panelBodyId}
                onClick={() => setMinimized(true)}
                aria-label="Minimize Map Search"
                title="Minimize search window to see results on map"
                className="h-6 w-6 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
              >
                <Minimize2 className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="capytorio-map-search-close-btn"
                onClick={onClose}
                aria-label="Close Map Search"
                title="Close Map Search [Esc]"
                className="h-6 w-6 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div id={panelBodyId} className="p-2 space-y-2">
            {/* Semantic search landmark */}
            <search>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const first = response?.results[0];
                  if (first) handleJump(first.gx, first.gz, first.id);
                }}
                className="relative"
              >
                <label htmlFor={inputId} className="sr-only">
                  Search ore patches, oil, buildings, or active assembler recipes
                </label>
                <input
                  ref={inputRef}
                  id={inputId}
                  name="capytorio-map-search"
                  type="search"
                  data-testid="capytorio-map-search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.nativeEvent.isComposing) {
                      e.preventDefault();
                    }
                  }}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  placeholder="Ore, oil, building, recipe..."
                  className="w-full h-8 pl-2.5 pr-7 rounded-[2px] border border-[#4a5160] bg-[#14171c] text-[12px] text-slate-100 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-sky-400"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear search query"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </form>
            </search>

            {/* Category filter chips */}
            <div className="flex items-center gap-1" role="group" aria-label="Search categories">
              {CATEGORY_TABS.map((tab) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`capytorio-map-search-cat-${tab.id}`}
                    aria-pressed={active}
                    onClick={() => setCategory(tab.id)}
                    className={`flex-1 h-6 px-1.5 rounded-[2px] border text-[10px] font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      active
                        ? 'border-sky-400 bg-sky-500/25 text-white'
                        : 'border-[#3d4350] bg-[#282c35] text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* One-tap resource chips for the active planet */}
            {response && response.quickResources.length > 0 && (
              <div className="flex flex-wrap gap-1" aria-label="Quick resource filters">
                {response.quickResources.map((qr) => {
                  const isSelected = query.trim().toLowerCase() === qr.label.toLowerCase();
                  return (
                    <button
                      key={qr.resourceId}
                      type="button"
                      data-testid={`capytorio-map-search-quick-${qr.resourceId}`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (isSelected) {
                          setQuery('');
                        } else {
                          setCategory('resource');
                          setQuery(qr.label);
                        }
                      }}
                      className={`h-5 px-1.5 rounded-[2px] border text-[9.5px] font-semibold flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                        isSelected
                          ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                          : 'border-[#3a404d] bg-[#232730] text-slate-200 hover:border-sky-400/70'
                      }`}
                      title={`Highlight all ${qr.label} patches (${qr.patchCount})`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: hexToCss(qr.colorHex) }}
                        aria-hidden="true"
                      />
                      <span>{qr.label}</span>
                      <span className="font-mono text-[9px] text-slate-400">{qr.patchCount}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Status summary */}
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-between text-[10px] text-slate-400 px-0.5"
            >
              <span>
                {response
                  ? `${response.totalMatched} match${response.totalMatched === 1 ? '' : 'es'}`
                  : 'Scanning map...'}
              </span>
              <span>Click to jump · Pin to track</span>
            </div>

            {/* Results list */}
            <div
              data-testid="capytorio-map-search-results"
              onWheel={(e) => e.stopPropagation()}
              className="max-h-[42vh] overflow-y-auto overscroll-contain touch-pan-y space-y-1 pr-0.5"
            >
              {response && response.results.length === 0 ? (
                <div className="rounded-sm border border-dashed border-[#3f4552] bg-[#16191f] px-2.5 py-3 text-center text-[10.5px] text-slate-400">
                  No matching resources, buildings, or active recipes within {scanRadiusTiles} tiles.
                  {scanRadiusTiles < 320 && (
                    <button
                      type="button"
                      onClick={() => setScanRadiusTiles(320)}
                      className="mt-1.5 block mx-auto rounded-[2px] border border-sky-400/60 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                    >
                      Scan wider (320t)
                    </button>
                  )}
                </div>
              ) : (
                response?.results.map((item) => {
                  const isPinned = pinnedIdSet.has(item.id);
                  const isActive = activeResultId === item.id;
                  return (
                    <div
                      key={item.id}
                      data-testid={`capytorio-map-search-row-${item.kind}`}
                      className={`flex items-center justify-between gap-1 rounded-[2px] border px-1.5 py-1 ${
                        isActive
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-[#383e4a] bg-[#252932]/90 text-slate-200 hover:border-sky-400/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleJump(item.gx, item.gz, item.id)}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                        title={`Jump Remote View to ${item.title} at (${item.gx}, ${item.gz})`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                          style={{ backgroundColor: hexToCss(item.colorHex) }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-[11px] font-semibold">{item.title}</span>
                            <span className="shrink-0 rounded bg-[#14171d] px-1 py-0.2 text-[8.5px] font-mono uppercase text-slate-400">
                              {kindBadgeLabel(item.kind)}
                            </span>
                          </div>
                          <div className="truncate text-[9.5px] text-slate-400">
                            {item.subtitle} · {item.distanceTiles}t
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-pressed={isPinned}
                        aria-label={isPinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                        title={
                          isPinned
                            ? 'Unpin from watchlist'
                            : 'Pin to watchlist (live remaining count)'
                        }
                        onClick={() => onTogglePin(item)}
                        className={`h-6 w-6 shrink-0 rounded-[2px] border flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                          isPinned
                            ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                            : 'border-[#444b59] bg-[#1e222a] text-slate-400 hover:text-amber-200 hover:border-amber-400/60'
                        }`}
                      >
                        {isPinned ? (
                          <PinOff className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Pin className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* Persistent FFF-426 Pinned Watchlist (stays visible with live remaining ore counts) */}
      {pins.length > 0 && (
        <aside
          data-testid="capytorio-map-pins-watchlist"
          aria-label="Pinned Map Locations"
          className="pointer-events-auto fixed right-2 top-[5.5rem] z-35 w-[212px] max-w-[calc(100vw-1rem)] rounded-sm border border-amber-500/45 bg-[#1b1e24]/92 text-[#e2e8f0] shadow-[0_6px_18px_rgba(0,0,0,0.58)] backdrop-blur-sm"
        >
          <div className="flex items-center justify-between border-b border-[#343944] bg-[#242830] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
            <span className="flex items-center gap-1">
              <Pin className="w-3 h-3" aria-hidden="true" />
              Pinned ({pins.length})
            </span>
          </div>
          <div
            onWheel={(e) => e.stopPropagation()}
            className="max-h-[28vh] overflow-y-auto overscroll-contain touch-pan-y divide-y divide-[#2e333e]"
          >
            {pins.map((pin) => (
              <div
                key={pin.id}
                className="flex items-center justify-between gap-1 px-2 py-1 hover:bg-[#272c36]"
              >
                <button
                  type="button"
                  onClick={() => handleJump(pin.gx, pin.gz, pin.id)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
                  title={`Jump to ${pin.title} (${pin.gx}, ${pin.gz})`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: hexToCss(pin.colorHex) }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[10.5px] font-semibold text-slate-100">
                      {pin.title}
                    </div>
                    <div
                      className={`truncate text-[9.5px] font-mono ${
                        pin.depleted ? 'text-rose-400 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {pin.subtitle}
                    </div>
                  </div>
                  <Crosshair className="w-3 h-3 shrink-0 text-sky-300 opacity-75" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove pin ${pin.title}`}
                  title="Unpin"
                  onClick={() => onRemovePin(pin.id)}
                  className="h-5 w-5 shrink-0 rounded flex items-center justify-center text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </aside>
      )}
    </>
  );
};

export default CapytorioMapSearchPanel;
