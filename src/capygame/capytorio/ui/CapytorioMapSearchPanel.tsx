import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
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
  CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS,
  CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS,
  CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS,
  type CapytorioMapSearchCategory,
  type CapytorioMapSearchHighlight,
  type CapytorioMapSearchPin,
  type CapytorioMapSearchResponse,
  type CapytorioMapSearchResult,
  type CapytorioMapSearchTypeGroup,
  type CapytorioMapSearchViewportInfo,
} from '../mapgen/CapytorioMapSearch';

export type CapytorioMapSearchPanelMode = 'full' | 'compact' | 'minimized';

export interface CapytorioMapSearchPanelProps {
  open: boolean;
  panelMode?: CapytorioMapSearchPanelMode;
  onPanelModeChange?: (mode: CapytorioMapSearchPanelMode) => void;
  initialQuery?: string;
  initialCategory?: CapytorioMapSearchCategory;
  initialActiveResultId?: string | null;
  initialSelectedGroupKey?: string | null;
  onSearchStateChange?: (state: {
    query: string;
    category: CapytorioMapSearchCategory;
    activeResultId: string | null;
    selectedGroupKey: string | null;
  }) => void;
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
      maxNewChunksPerScan?: number;
      timeBudgetExceeded?: boolean;
    }
  ) => CapytorioMapSearchResponse | null;
  onGetViewportInfo?: (minRadiusTiles?: number) => CapytorioMapSearchViewportInfo | null;
  onSubscribeMapSearchUpdates?: (listener: () => void) => () => void;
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

function formatGroupedChildPrimary(item: CapytorioMapSearchResult): string {
  if (item.kind === 'train_stop') return item.title;
  if (item.kind === 'chest_item') return item.title;
  return item.subtitle;
}

function formatGroupedChildSecondary(item: CapytorioMapSearchResult): string {
  if (item.kind === 'train_stop') {
    return `(${item.gx}, ${item.gz}) · ${item.distanceTiles}t`;
  }
  if (item.kind === 'chest_item') {
    return `${item.subtitle} · ${item.distanceTiles}t`;
  }
  if (item.kind === 'building') {
    const hasCoords = item.subtitle.includes(`(${item.gx}, ${item.gz})`);
    return hasCoords
      ? `${item.distanceTiles}t`
      : `(${item.gx}, ${item.gz}) · ${item.distanceTiles}t`;
  }
  return `${item.distanceTiles}t`;
}

export const CapytorioMapSearchPanel: React.FC<CapytorioMapSearchPanelProps> = ({
  open,
  panelMode,
  onPanelModeChange,
  initialQuery = '',
  initialCategory = 'all',
  initialActiveResultId = null,
  initialSelectedGroupKey = null,
  onSearchStateChange,
  surfaceId,
  remoteViewActive,
  pins,
  onClose,
  onSearchMap,
  onGetViewportInfo,
  onSubscribeMapSearchUpdates,
  onFocusTile,
  onTogglePin,
  onRemovePin,
  onSyncHighlights,
}) => {
  const inputId = useId();
  const panelBodyId = useId();
  const resultsListId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastScannedViewportRef = useRef<{
    centerGx: number;
    centerGz: number;
    halfExtentX: number;
    halfExtentZ: number;
    factoryRevision?: number;
    lastRefreshMs: number;
  } | null>(null);
  const [internalMode, setInternalMode] = useState<CapytorioMapSearchPanelMode>('compact');
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<CapytorioMapSearchCategory>(initialCategory);
  const [response, setResponse] = useState<CapytorioMapSearchResponse | null>(null);
  const [activeResultId, setActiveResultId] = useState<string | null>(initialActiveResultId);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(initialSelectedGroupKey);
  const [expandedAllGroupKey, setExpandedAllGroupKey] = useState<string | null>(null);

  const effectiveMode: CapytorioMapSearchPanelMode =
    panelMode !== undefined ? panelMode : internalMode;
  const isMinimized = effectiveMode === 'minimized';
  const isCompact = effectiveMode === 'compact';

  const setMode = useCallback(
    (next: CapytorioMapSearchPanelMode) => {
      if (panelMode === undefined) {
        setInternalMode(next);
      }
      onPanelModeChange?.(next);
    },
    [panelMode, onPanelModeChange]
  );

  // Persist current search actions (query, category, selected match & type group) so page refresh restores them
  useEffect(() => {
    onSearchStateChange?.({ query, category, activeResultId, selectedGroupKey });
  }, [query, category, activeResultId, selectedGroupKey, onSearchStateChange]);

  // Clear cached viewport tracking when search is closed (keep remembered mode intact)
  useEffect(() => {
    if (!open) {
      lastScannedViewportRef.current = null;
    }
  }, [open]);

  const pinnedIdSet = useMemo(() => new Set(pins.map((p) => p.id)), [pins]);

  const runSearch = useCallback(
    (q: string, cat: CapytorioMapSearchCategory, vpOverride?: CapytorioMapSearchViewportInfo | null) => {
      const vpNow = vpOverride ?? onGetViewportInfo?.(192) ?? null;
      const maxResults =
        cat === 'resource'
          ? CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS
          : CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS;
      const res = onSearchMap(q, {
        category: cat,
        scanRadiusTiles: 192,
        maxResults,
        maxNewChunksPerScan: 32,
      });
      if (res) {
        lastScannedViewportRef.current = {
          centerGx: res.centerGx ?? vpNow?.centerGx ?? 0,
          centerGz: res.centerGz ?? vpNow?.centerGz ?? 0,
          halfExtentX: res.scanHalfExtentX ?? res.scanRadiusTiles,
          halfExtentZ: res.scanHalfExtentZ ?? res.scanRadiusTiles,
          factoryRevision: vpNow?.factoryRevision,
          lastRefreshMs: performance.now(),
        };
      }
      setResponse(res);
    },
    [onSearchMap, onGetViewportInfo]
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

  // Re-run search when opened or query/category/surface changes
  useEffect(() => {
    if (!open) return;
    runSearch(query, category);
  }, [open, query, category, surfaceId, runSearch]);

  // Refresh results smoothly as background terrain workers deliver pre-scanned resource chunks
  useEffect(() => {
    if (!open || !onSubscribeMapSearchUpdates) return;
    let coalesceTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = onSubscribeMapSearchUpdates(() => {
      if (coalesceTimer !== null) return;
      coalesceTimer = setTimeout(() => {
        coalesceTimer = null;
        runSearch(query, category);
      }, 320);
    });
    return () => {
      unsubscribe();
      if (coalesceTimer !== null) {
        clearTimeout(coalesceTimer);
        coalesceTimer = null;
      }
    };
  }, [open, onSubscribeMapSearchUpdates, query, category, runSearch]);

  // Keep pumping outer visible chunks until the full visible map is scanned or max results are found
  useEffect(() => {
    if (!open) return;
    if (!response || response.stoppedReason || (response.pendingScanChunks ?? 0) <= 0) {
      return;
    }
    const delayMs = response.backgroundWorkerActive ? 950 : 48;
    const timer = setTimeout(() => {
      runSearch(query, category);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [open, response, query, category, runSearch]);

  // Automatically refresh map search: instant (~120 ms, tight pan threshold & live factory revision)
  // when low over the factory or browsing buildings/recipes, and smoothly paced at high UFO altitude.
  useEffect(() => {
    if (!open || !onGetViewportInfo) return;
    const interval = setInterval(() => {
      const vp = onGetViewportInfo(192);
      if (!vp) return;
      const prev = lastScannedViewportRef.current;
      if (!prev) {
        runSearch(query, category, vp);
        return;
      }
      const factoryChanged =
        vp.factoryRevision !== undefined &&
        prev.factoryRevision !== undefined &&
        vp.factoryRevision !== prev.factoryRevision;
      if (factoryChanged) {
        runSearch(query, category, vp);
        return;
      }
      const isFactoryOrLowAlt =
        category === 'building' ||
        category === 'recipe' ||
        (vp.altitudeRadius !== undefined && vp.altitudeRadius <= 600);
      if (isFactoryOrLowAlt) {
        const panThreshold = Math.max(
          4,
          Math.min(20, Math.round(Math.min(vp.halfExtentX, vp.halfExtentZ) * 0.12))
        );
        if (
          Math.abs(vp.centerGx - prev.centerGx) >= panThreshold ||
          Math.abs(vp.centerGz - prev.centerGz) >= panThreshold ||
          Math.abs(vp.halfExtentX - prev.halfExtentX) >= 16 ||
          Math.abs(vp.halfExtentZ - prev.halfExtentZ) >= 16
        ) {
          runSearch(query, category, vp);
        }
        return;
      }
      const now = performance.now();
      if (now - prev.lastRefreshMs < 600) return;
      if (
        Math.abs(vp.centerGx - prev.centerGx) >= 96 ||
        Math.abs(vp.centerGz - prev.centerGz) >= 96 ||
        Math.abs(vp.halfExtentX - prev.halfExtentX) >= 64 ||
        Math.abs(vp.halfExtentZ - prev.halfExtentZ) >= 64
      ) {
        runSearch(query, category, vp);
      }
    }, 120);
    return () => clearInterval(interval);
  }, [open, onGetViewportInfo, query, category, runSearch]);

  const groupsList: ReadonlyArray<CapytorioMapSearchTypeGroup> = useMemo(
    () => response?.groups ?? [],
    [response]
  );

  const resourceResults = useMemo(
    () => (response?.results ?? []).filter((r) => r.kind === 'resource'),
    [response]
  );

  const effectiveSelectedGroup = useMemo(() => {
    if (!selectedGroupKey || groupsList.length === 0) return null;
    return groupsList.find((g) => g.groupKey === selectedGroupKey) ?? null;
  }, [selectedGroupKey, groupsList]);

  const lastHighlightSigRef = useRef<string>('');

  // Sync 3D static hollow ring highlights (stays active in compact & minimized modes so map results stay visible).
  // When a building/recipe type group is selected, isolate map circles strictly to that group's instances.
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
    const shouldHighlightResults =
      open &&
      response &&
      (Boolean(effectiveSelectedGroup) ||
        query.trim().length > 0 ||
        category !== 'all' ||
        Boolean(activeResultId));
    if (shouldHighlightResults) {
      const list = effectiveSelectedGroup ? effectiveSelectedGroup.items : response.results;
      for (
        let i = 0;
        i < list.length && highlights.length < CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS;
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
    let sig = `${highlights.length}`;
    for (let i = 0; i < highlights.length; i++) {
      const h = highlights[i];
      sig += `|${h.gx},${h.gz},${Math.round(h.radiusTiles * 10)},${h.colorHex},${h.pinned ? 1 : 0}`;
    }
    if (sig !== lastHighlightSigRef.current) {
      lastHighlightSigRef.current = sig;
      onSyncHighlights(highlights);
    }
  }, [
    open,
    response,
    effectiveSelectedGroup,
    query,
    category,
    activeResultId,
    pins,
    onSyncHighlights,
  ]);

  const handleJump = useCallback(
    (gx: number, gz: number, id: string) => {
      setActiveResultId(id);
      onFocusTile(gx, gz);
    },
    [onFocusTile]
  );

  const handleSelectGroup = useCallback(
    (group: CapytorioMapSearchTypeGroup) => {
      const isAlreadySelected = selectedGroupKey === group.groupKey;
      if (isAlreadySelected) {
        setSelectedGroupKey(null);
        return;
      }
      setSelectedGroupKey(group.groupKey);
      // Tapping a 1-item group highlights it on the map and jumps straight to it
      if (group.totalCount === 1 && group.items[0]) {
        const only = group.items[0];
        handleJump(only.gx, only.gz, only.id);
      }
    },
    [selectedGroupKey, handleJump]
  );

  const steppableResults = useMemo(
    () => (effectiveSelectedGroup ? effectiveSelectedGroup.items : (response?.results ?? [])),
    [effectiveSelectedGroup, response]
  );
  const activeResultIndex = useMemo(() => {
    if (!activeResultId || steppableResults.length === 0) return -1;
    return steppableResults.findIndex((r) => r.id === activeResultId);
  }, [activeResultId, steppableResults]);

  const handleStepResult = useCallback(
    (delta: -1 | 1) => {
      if (steppableResults.length === 0) return;
      const nextIdx =
        activeResultIndex < 0
          ? delta > 0
            ? 0
            : steppableResults.length - 1
          : (activeResultIndex + delta + steppableResults.length) % steppableResults.length;
      const target = steppableResults[nextIdx];
      if (target) {
        handleJump(target.gx, target.gz, target.id);
      }
    },
    [activeResultIndex, handleJump, steppableResults]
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
  const minimizedSummaryLabel = effectiveSelectedGroup
    ? effectiveSelectedGroup.label
    : query.trim()
      ? query.trim()
      : category !== 'all'
        ? activeCategoryLabel
        : 'Map Search';
  const minimizedAccentHex = effectiveSelectedGroup
    ? effectiveSelectedGroup.colorHex
    : ((activeResultIndex >= 0
        ? steppableResults[activeResultIndex]?.colorHex
        : steppableResults[0]?.colorHex) ?? null);
  const effectiveTotalMatched = effectiveSelectedGroup
    ? effectiveSelectedGroup.totalCount
    : (response?.totalMatched ?? steppableResults.length);
  const minimizedCountBadge =
    activeResultIndex >= 0 && steppableResults.length > 0
      ? `${activeResultIndex + 1}/${effectiveTotalMatched}`
      : response
        ? String(effectiveTotalMatched)
        : '...';

  const effectiveScanRadius = response?.scanRadiusTiles ?? 192;
  const stoppedReason = response?.stoppedReason;
  const pendingScanChunks = response?.pendingScanChunks ?? 0;
  const totalScanChunks = response?.totalScanChunks ?? 0;
  const isWarmingChunks = !stoppedReason && pendingScanChunks > 0;
  const scanProgressPct =
    isWarmingChunks && totalScanChunks > 0
      ? Math.max(0, Math.min(99, Math.round(((totalScanChunks - pendingScanChunks) / totalScanChunks) * 100)))
      : null;

  const showResourceQuickChips =
    Boolean(response && response.quickResources.length > 0) &&
    (category === 'all' || category === 'resource');
  const showGroupQuickChips =
    groupsList.length > 0 &&
    (category === 'building' ||
      category === 'recipe' ||
      (category === 'all' && query.trim().length > 0));
  const hasVisibleEntries = resourceResults.length > 0 || groupsList.length > 0;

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
            data-testid="capytorio-map-search-expand-compact-btn"
            aria-expanded={false}
            onClick={() => setMode('compact')}
            title="Show search bar & resource filters (results list hidden)"
            className="flex min-h-6 min-w-0 items-center gap-1.5 rounded-[2px] px-1 text-left hover:bg-[#2a2f3a] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
          >
            <span className="sr-only">Show Map Search filters: </span>
            {minimizedAccentHex !== null &&
            (Boolean(effectiveSelectedGroup) || query.trim().length > 0 || category !== 'all') ? (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                style={{ backgroundColor: hexToCss(minimizedAccentHex) }}
                aria-hidden="true"
              />
            ) : (
              <Search className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            )}
            <span className="max-w-[112px] truncate text-[11px] font-semibold text-slate-100">
              {minimizedSummaryLabel}
            </span>
            <span className="shrink-0 rounded bg-[#14171d] px-1 py-0.5 font-mono text-[9.5px] font-semibold text-sky-200">
              {minimizedCountBadge}
            </span>
            <ChevronDown className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
          </button>

          {steppableResults.length > 1 && (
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
            data-testid="capytorio-map-search-expand-btn"
            aria-expanded={false}
            onClick={() => setMode('full')}
            aria-label="Expand full Map Search"
            title="Expand full Map Search with results list"
            className="h-6 w-6 shrink-0 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] flex items-center justify-center text-sky-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
          >
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
          </button>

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
          data-mode={effectiveMode}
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
          <div className="flex items-center justify-between gap-1 border-b border-[#3a3f48] bg-[#262a32] px-2 py-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              {isWarmingChunks ? (
                <Radar
                  className="w-3.5 h-3.5 text-sky-300 shrink-0 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Search className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
              )}
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300 truncate">
                Map Search <span className="hidden sm:inline">[Ctrl+F]</span>
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {isCompact ? (
                <button
                  type="button"
                  data-testid="capytorio-map-search-show-list-btn"
                  aria-expanded={false}
                  aria-controls={resultsListId}
                  onClick={() => setMode('full')}
                  aria-label="Show search results list"
                  title="Expand full search results list"
                  className="h-6 w-6 rounded-[2px] border border-sky-400/60 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
                >
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="capytorio-map-search-compact-btn"
                  aria-expanded={true}
                  aria-controls={resultsListId}
                  onClick={() => setMode('compact')}
                  aria-label="Hide search results list"
                  title="Hide results list (keep search bar & filters visible)"
                  className="h-6 w-6 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
                >
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                data-testid="capytorio-map-search-minimize-btn"
                aria-expanded={true}
                aria-controls={panelBodyId}
                onClick={() => setMode('minimized')}
                aria-label="Minimize Map Search"
                title="Minimize to compact top-left bar"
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

          <div id={panelBodyId} className="p-2 space-y-1.5">
            {/* Semantic search landmark (compact inventory-matched text input, single clear button) */}
            <search>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const first = steppableResults[0] ?? groupsList[0]?.items[0];
                  if (first) handleJump(first.gx, first.gz, first.id);
                }}
                className="relative"
              >
                <label htmlFor={inputId} className="sr-only">
                  Search ore patches, oil, buildings, or active assembler recipes
                </label>
                <Search
                  className="w-3 h-3 text-[#8e95a2] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  id={inputId}
                  name="capytorio-map-search"
                  type="text"
                  inputMode="search"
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
                  className="w-full h-6 pl-5 pr-6 rounded-[2px] border border-[#3a404d] bg-[#101216] text-[11px] text-[#eef1f5] placeholder:text-[#6c7382] focus-visible:border-sky-400 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-sky-400"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear search query"
                    onClick={() => {
                      setQuery('');
                      setSelectedGroupKey(null);
                      inputRef.current?.focus();
                    }}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded flex items-center justify-center text-[#8e95a2] hover:text-white cursor-pointer"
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
                    onClick={() => {
                      if (tab.id !== category) {
                        setSelectedGroupKey(null);
                      }
                      setCategory(tab.id);
                    }}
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
            {showResourceQuickChips && response && (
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
                        setSelectedGroupKey(null);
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

            {/* One-tap grouped building & recipe type chips (compact mode & quick filtering) */}
            {showGroupQuickChips && (
              <div
                data-testid="capytorio-map-search-group-chips"
                onWheel={(e) => e.stopPropagation()}
                className="flex flex-wrap gap-1 max-h-[76px] overflow-y-auto overscroll-contain touch-pan-y pr-0.5"
                aria-label="Grouped building and recipe filters"
              >
                {groupsList.map((group) => {
                  const isSelected = effectiveSelectedGroup?.groupKey === group.groupKey;
                  return (
                    <button
                      key={group.groupKey}
                      type="button"
                      data-testid={`capytorio-map-search-group-chip-${group.groupKey}`}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectGroup(group)}
                      className={`h-5 max-w-full px-1.5 rounded-[2px] border text-[9.5px] font-semibold flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                        isSelected
                          ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                          : 'border-[#3a404d] bg-[#232730] text-slate-200 hover:border-sky-400/70'
                      }`}
                      title={
                        isSelected
                          ? `Show all matches (deselect ${group.label})`
                          : `Highlight all ${group.label} (${group.totalCount})`
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: hexToCss(group.colorHex) }}
                        aria-hidden="true"
                      />
                      <span className="truncate max-w-[148px]">{group.label}</span>
                      <span className="font-mono text-[9px] text-slate-400 shrink-0">
                        {group.totalCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Status summary (includes quick match stepper & Show list button when compact) */}
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-between gap-1 text-[10px] text-slate-400 px-0.5"
            >
              <span className="truncate">
                {effectiveSelectedGroup
                  ? `${effectiveSelectedGroup.label} · ${effectiveSelectedGroup.totalCount} match${
                      effectiveSelectedGroup.totalCount === 1 ? '' : 'es'
                    }`
                  : response
                    ? `${response.totalMatched} match${response.totalMatched === 1 ? '' : 'es'}${
                        isWarmingChunks
                          ? scanProgressPct !== null
                            ? ` · scanning ${scanProgressPct}%...`
                            : ' · scanning...'
                          : stoppedReason === 'result_limit'
                            ? ' · max results'
                            : stoppedReason === 'time_limit'
                              ? ' · time limit'
                              : ''
                      }`
                    : 'Scanning map...'}
              </span>
              {isCompact ? (
                <div className="flex items-center gap-1 shrink-0">
                  {steppableResults.length > 1 && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        data-testid="capytorio-map-search-prev-btn"
                        onClick={() => handleStepResult(-1)}
                        aria-label="Previous search match"
                        title="Jump to previous search match"
                        className="h-5 w-5 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] text-slate-200 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                      >
                        <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        data-testid="capytorio-map-search-next-btn"
                        onClick={() => handleStepResult(1)}
                        aria-label="Next search match"
                        title="Jump to next search match"
                        className="h-5 w-5 rounded-[2px] border border-[#4a5160] bg-[#2d323d] hover:bg-[#3a404e] text-slate-200 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                      >
                        <ChevronRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    data-testid="capytorio-map-search-compact-expand-list-btn"
                    onClick={() => setMode('full')}
                    className="h-5 px-1.5 rounded-[2px] border border-sky-400/55 bg-sky-500/15 text-[9.5px] font-semibold text-sky-200 hover:bg-sky-500/25 flex items-center gap-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                  >
                    <span>Results</span>
                    <ChevronDown className="w-2.5 h-2.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <span className="shrink-0">
                  {effectiveSelectedGroup ? 'Click group to collapse' : 'Select type · Pin to track'}
                </span>
              )}
            </div>

            {/* Results list (hidden in Level-1 compact mode so player sees map while switching filters) */}
            {!isCompact && (
              <div
                id={resultsListId}
                data-testid="capytorio-map-search-results"
                onWheel={(e) => e.stopPropagation()}
                className="max-h-[42vh] overflow-y-auto overscroll-contain touch-pan-y space-y-1 pr-0.5"
              >
                {response && !hasVisibleEntries ? (
                  <div className="rounded-sm border border-dashed border-[#3f4552] bg-[#16191f] px-2.5 py-3 text-center text-[10.5px] text-slate-400">
                    No matching resources, buildings, or active recipes in the visible map area ({effectiveScanRadius}t).
                  </div>
                ) : (
                  <>
                    {/* Grouped buildings, recipes, chests, and train stops (inline accordion) */}
                    {groupsList.map((group) => {
                      const isSelected = effectiveSelectedGroup?.groupKey === group.groupKey;
                      const singleItem = group.totalCount === 1 ? group.items[0] : null;
                      if (singleItem) {
                        const isPinned = pinnedIdSet.has(singleItem.id);
                        const isActive = isSelected || activeResultId === singleItem.id;
                        return (
                          <div
                            key={group.groupKey}
                            data-testid={`capytorio-map-search-group-single-${group.kind}`}
                            className={`flex items-center justify-between gap-1 rounded-[2px] border px-1.5 py-1 ${
                              isActive
                                ? 'border-sky-400 bg-sky-500/20 text-white'
                                : 'border-[#383e4a] bg-[#252932]/90 text-slate-200 hover:border-sky-400/60'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectGroup(group)}
                              className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                              title={`Highlight and jump to ${group.label} at (${singleItem.gx}, ${singleItem.gz})`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                                style={{ backgroundColor: hexToCss(group.colorHex) }}
                                aria-hidden="true"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  <span className="truncate text-[11px] font-semibold">
                                    {group.label}
                                  </span>
                                  <span className="shrink-0 rounded bg-[#14171d] px-1 py-0.2 text-[8.5px] font-mono uppercase text-slate-400">
                                    {kindBadgeLabel(group.kind)}
                                  </span>
                                  <span className="shrink-0 rounded bg-[#14171d] px-1 py-0.2 text-[9px] font-mono font-semibold text-sky-200">
                                    1
                                  </span>
                                </div>
                                <div className="truncate text-[9.5px] text-slate-400">
                                  {singleItem.subtitle} · {singleItem.distanceTiles}t
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              aria-pressed={isPinned}
                              aria-label={isPinned ? `Unpin ${singleItem.title}` : `Pin ${singleItem.title}`}
                              title={
                                isPinned
                                  ? 'Unpin from watchlist'
                                  : 'Pin to watchlist (live remaining count)'
                              }
                              onClick={() => onTogglePin(singleItem)}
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
                      }

                      const groupChildrenId = `${resultsListId}-group-${group.groupKey}`;
                      return (
                        <div
                          key={group.groupKey}
                          data-testid={`capytorio-map-search-group-${group.kind}`}
                          className="space-y-1"
                        >
                          <button
                            type="button"
                            data-testid={`capytorio-map-search-group-toggle-${group.groupKey}`}
                            aria-expanded={isSelected}
                            aria-controls={groupChildrenId}
                            onClick={() => handleSelectGroup(group)}
                            className={`flex w-full items-center justify-between gap-1.5 rounded-[2px] border px-1.5 py-1 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                              isSelected
                                ? 'border-sky-400 bg-sky-500/20 text-white'
                                : 'border-[#383e4a] bg-[#252932]/90 text-slate-200 hover:border-sky-400/60'
                            }`}
                            title={
                              isSelected
                                ? `Collapse ${group.label} and show all matches`
                                : `Highlight all ${group.label} (${group.totalCount}) and expand individual results`
                            }
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-1.5">
                              <ChevronRight
                                className={`w-3.5 h-3.5 shrink-0 text-sky-300 motion-safe:transition-transform duration-150 ${
                                  isSelected ? 'rotate-90' : 'rotate-0'
                                }`}
                                aria-hidden="true"
                              />
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                                style={{ backgroundColor: hexToCss(group.colorHex) }}
                                aria-hidden="true"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  <span className="truncate text-[11px] font-semibold">
                                    {group.label}
                                  </span>
                                  <span className="shrink-0 rounded bg-[#14171d] px-1 py-0.2 text-[8.5px] font-mono uppercase text-slate-400">
                                    {kindBadgeLabel(group.kind)}
                                  </span>
                                </div>
                                <div className="truncate text-[9.5px] text-slate-400">
                                  Nearest {group.nearestDistanceTiles}t
                                </div>
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-[#14171d] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                              {group.totalCount}
                            </span>
                          </button>

                          {isSelected && (() => {
                            const showAll = expandedAllGroupKey === group.groupKey;
                            const visibleItems =
                              !showAll && group.items.length > 120
                                ? group.items.slice(0, 120)
                                : group.items;
                            return (
                              <div
                                id={groupChildrenId}
                                data-testid="capytorio-map-search-group-children"
                                className="ml-2 border-l-2 border-sky-400/50 pl-1.5 space-y-1"
                              >
                                {visibleItems.map((item) => {
                                  const isPinned = pinnedIdSet.has(item.id);
                                  const isActive = activeResultId === item.id;
                                  return (
                                    <div
                                      key={item.id}
                                      data-testid={`capytorio-map-search-row-${item.kind}`}
                                      className={`flex items-center justify-between gap-1 rounded-[2px] border px-1.5 py-1 ${
                                        isActive
                                          ? 'border-sky-400 bg-sky-500/20 text-white'
                                          : 'border-[#343a46] bg-[#1c2028]/95 text-slate-200 hover:border-sky-400/60'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => handleJump(item.gx, item.gz, item.id)}
                                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                                        title={`Jump Remote View to ${item.title} at (${item.gx}, ${item.gz})`}
                                      >
                                        <Crosshair
                                          className="w-3 h-3 shrink-0 text-sky-300/80"
                                          aria-hidden="true"
                                        />
                                        <div className="min-w-0 flex-1">
                                          <div className="truncate text-[10.5px] font-medium text-slate-100">
                                            {formatGroupedChildPrimary(item)}
                                          </div>
                                          <div className="truncate text-[9px] text-slate-400">
                                            {formatGroupedChildSecondary(item)}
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
                                })}
                                {!showAll && group.items.length > visibleItems.length ? (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedAllGroupKey(group.groupKey)}
                                    className="w-full rounded-[2px] border border-sky-400/40 bg-sky-500/10 hover:bg-sky-500/20 px-1.5 py-1 text-[9.5px] font-semibold text-sky-200 cursor-pointer"
                                  >
                                    Show all {group.items.length} matches
                                  </button>
                                ) : (
                                  group.totalCount > group.items.length && (
                                    <div className="px-1 py-0.5 text-[9px] text-slate-400">
                                      Showing {group.items.length} nearest of {group.totalCount}
                                    </div>
                                  )
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}

                    {/* Individual resource patches */}
                    {resourceResults.map((item) => {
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
                                <span className="truncate text-[11px] font-semibold">
                                  {item.title}
                                </span>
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
                    })}
                  </>
                )}
              </div>
            )}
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
