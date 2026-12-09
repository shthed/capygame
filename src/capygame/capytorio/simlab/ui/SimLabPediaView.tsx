import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FlaskConical,
  ListVideo,
  Loader2,
  Play,
  Search,
  SkipForward,
  Sparkles,
  Square,
  XCircle,
} from 'lucide-react';
import {
  SIMLAB_CATEGORY_LABELS,
  SIMLAB_CURATED_HIGHLIGHTS,
  SIMLAB_SUITES,
  type SimLabCuratedHighlight,
  type SimLabSuiteCategory,
  type SimLabSuiteDescriptor,
} from '../SimLabSuiteRegistry';
import {
  buildInitialTestStatuses,
  loadSimLabSuite,
  verifySimLabSuite,
  type SimLabTestStatus,
} from '../SimLabRunner';
import { AudioService } from '../../../services/AudioService';

export interface SimLabPediaViewProps {
  initialSuiteId?: string | null;
  onWatchTest: (suiteId: string, testIdOrSlug: string) => void;
  onPlaySuitePlaylist: (suiteId: string) => void;
}

const FACTORIO_BTN_IDLE =
  'bg-[#2b2e35] hover:bg-[#393d46] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#e4e6eb]';

const CATEGORY_KEYS: ReadonlyArray<'all' | SimLabSuiteCategory> = [
  'all',
  'core',
  'power_fluid_heat',
  'automation_rails',
  'wildlife',
  'space_age',
  'blueprints_worldgen',
  'tutorials',
];

function buildSimLabShareUrl(suiteId: string, slug?: string): string {
  if (typeof window === 'undefined') {
    return slug ? `#simlab,${suiteId},${slug}` : `#simlab,${suiteId}`;
  }
  const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  return slug ? `${base}#simlab,${suiteId},${slug}` : `${base}#simlab,${suiteId}`;
}

export const SimLabPediaView: React.FC<SimLabPediaViewProps> = ({
  initialSuiteId,
  onWatchTest,
  onPlaySuitePlaylist,
}) => {
  const [category, setCategory] = useState<'all' | SimLabSuiteCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSkipped, setShowSkipped] = useState(false);
  const [expandedSuites, setExpandedSuites] = useState<Record<string, boolean>>(() =>
    initialSuiteId ? { [initialSuiteId]: true } : {}
  );
  const [loadingSuites, setLoadingSuites] = useState<Record<string, boolean>>({});
  const [suiteTests, setSuiteTests] = useState<Record<string, SimLabTestStatus[]>>({});
  const [suiteErrors, setSuiteErrors] = useState<Record<string, string>>({});
  const [verifyingSuiteId, setVerifyingSuiteId] = useState<string | null>(null);
  const [verifyProgress, setVerifyProgress] = useState<{ done: number; total: number } | null>(null);
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [allSuiteIndex, setAllSuiteIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [launchingHighlightId, setLaunchingHighlightId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const ensureSuiteLoaded = useCallback(async (suiteId: string): Promise<SimLabTestStatus[]> => {
    setLoadingSuites((prev) => ({ ...prev, [suiteId]: true }));
    setSuiteErrors((prev) => {
      if (!prev[suiteId]) return prev;
      const next = { ...prev };
      delete next[suiteId];
      return next;
    });
    try {
      const registered = await loadSimLabSuite(suiteId);
      const statuses = buildInitialTestStatuses(suiteId, registered);
      setSuiteTests((prev) => ({ ...prev, [suiteId]: statuses }));
      return statuses;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSuiteErrors((prev) => ({ ...prev, [suiteId]: msg }));
      return [];
    } finally {
      setLoadingSuites((prev) => ({ ...prev, [suiteId]: false }));
    }
  }, []);

  useEffect(() => {
    if (initialSuiteId) {
      setExpandedSuites((prev) => ({ ...prev, [initialSuiteId]: true }));
      void ensureSuiteLoaded(initialSuiteId);
    }
  }, [initialSuiteId, ensureSuiteLoaded]);

  const handleToggleSuite = useCallback(
    (suiteId: string) => {
      AudioService.playUiClick();
      const willOpen = !expandedSuites[suiteId];
      setExpandedSuites((prev) => ({ ...prev, [suiteId]: willOpen }));
      if (willOpen && !suiteTests[suiteId] && !loadingSuites[suiteId]) {
        void ensureSuiteLoaded(suiteId);
      }
    },
    [ensureSuiteLoaded, expandedSuites, loadingSuites, suiteTests]
  );

  const handleVerifySuite = useCallback(async (suiteId: string) => {
    AudioService.playUiClick();
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setVerifyingSuiteId(suiteId);
    setExpandedSuites((prev) => ({ ...prev, [suiteId]: true }));
    setVerifyProgress({ done: 0, total: 1 });

    try {
      await verifySimLabSuite(suiteId, {
        signal: ac.signal,
        onTestComplete: (status, done, total) => {
          if (abortRef.current !== ac) return;
          setVerifyProgress({ done, total });
          setSuiteTests((prev) => {
            const existing = prev[suiteId] ?? [];
            const idx = existing.findIndex((t) => t.testId === status.testId);
            const next = idx >= 0 ? [...existing] : [...existing, status];
            if (idx >= 0) next[idx] = status;
            return { ...prev, [suiteId]: next };
          });
        },
      });
      if (abortRef.current === ac) {
        const registered = await loadSimLabSuite(suiteId);
        setSuiteTests((prev) => ({
          ...prev,
          [suiteId]: buildInitialTestStatuses(suiteId, registered),
        }));
      }
    } catch (err) {
      if (abortRef.current === ac) {
        const msg = err instanceof Error ? err.message : String(err);
        setSuiteErrors((prev) => ({ ...prev, [suiteId]: msg }));
      }
    } finally {
      if (abortRef.current === ac) {
        setVerifyingSuiteId(null);
        setVerifyProgress(null);
      }
    }
  }, []);

  const handleVerifyAllSuites = useCallback(async () => {
    AudioService.playUiClick();
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setVerifyingAll(true);
    setAllSuiteIndex(0);

    try {
      for (let i = 0; i < SIMLAB_SUITES.length; i++) {
        if (ac.signal.aborted || abortRef.current !== ac) break;
        const suite = SIMLAB_SUITES[i];
        setAllSuiteIndex(i + 1);
        setVerifyingSuiteId(suite.id);
        setVerifyProgress({ done: 0, total: 1 });
        try {
          await verifySimLabSuite(suite.id, {
            signal: ac.signal,
            onTestComplete: (status, done, total) => {
              if (abortRef.current !== ac) return;
              setVerifyProgress({ done, total });
              setSuiteTests((prev) => {
                const existing = prev[suite.id] ?? [];
                const idx = existing.findIndex((t) => t.testId === status.testId);
                const next = idx >= 0 ? [...existing] : [...existing, status];
                if (idx >= 0) next[idx] = status;
                return { ...prev, [suite.id]: next };
              });
            },
          });
          if (abortRef.current === ac) {
            const registered = await loadSimLabSuite(suite.id);
            setSuiteTests((prev) => ({
              ...prev,
              [suite.id]: buildInitialTestStatuses(suite.id, registered),
            }));
          }
        } catch (err) {
          if (abortRef.current === ac) {
            const msg = err instanceof Error ? err.message : String(err);
            setSuiteErrors((prev) => ({ ...prev, [suite.id]: msg }));
          }
        }
      }
    } finally {
      if (abortRef.current === ac) {
        setVerifyingAll(false);
        setVerifyingSuiteId(null);
        setVerifyProgress(null);
      }
    }
  }, []);

  const handleStopVerify = useCallback(() => {
    AudioService.playUiClick();
    abortRef.current?.abort();
    setVerifyingAll(false);
    setVerifyingSuiteId(null);
    setVerifyProgress(null);
  }, []);

  const handleLaunchCurated = useCallback(
    async (highlight: SimLabCuratedHighlight) => {
      AudioService.playUiClick();
      setLaunchingHighlightId(highlight.id);
      try {
        const statuses = suiteTests[highlight.suiteId] ?? (await ensureSuiteLoaded(highlight.suiteId));
        const lower = highlight.matchNameSubstr.toLowerCase();
        const match =
          statuses.find((t) => t.name.toLowerCase().includes(lower)) ?? statuses[0];
        if (match) {
          onWatchTest(highlight.suiteId, match.slug);
        }
      } finally {
        setLaunchingHighlightId(null);
      }
    },
    [ensureSuiteLoaded, onWatchTest, suiteTests]
  );

  const handleCopyLink = useCallback((suiteId: string, slug?: string) => {
    AudioService.playUiClick();
    const url = buildSimLabShareUrl(suiteId, slug);
    const key = slug ? `${suiteId}::${slug}` : suiteId;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    }
    setCopiedId(key);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === key ? null : cur));
    }, 1800);
  }, []);

  const filteredSuites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SIMLAB_SUITES.filter((s) => {
      if (category !== 'all' && s.category !== category) return false;
      if (!q) return true;
      if (
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
      ) {
        return true;
      }
      const loaded = suiteTests[s.id];
      return Boolean(loaded?.some((t) => t.name.toLowerCase().includes(q) || t.displayTitle.toLowerCase().includes(q)));
    });
  }, [category, searchQuery, suiteTests]);

  const aggregateStats = useMemo(() => {
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    let totalLoaded = 0;
    for (const list of Object.values(suiteTests)) {
      totalLoaded += list.length;
      for (let i = 0; i < list.length; i++) {
        if (list[i].outcome === 'passed') passed += 1;
        else if (list[i].outcome === 'failed') failed += 1;
        else if (list[i].outcome === 'skipped') skipped += 1;
      }
    }
    return { passed, failed, skipped, totalLoaded };
  }, [suiteTests]);

  return (
    <div className="space-y-4 text-[#e4e6eb]" data-testid="simlab-pedia-view">
      {/* Header Banner */}
      <div className="rounded-lg border border-[#3e4552] bg-[#1a1d24] p-4 shadow-inner">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-emerald-400" />
              <h2 className="text-lg font-bold tracking-tight text-white">
                Capytorio Sim Lab — Live 3D Unit Tests
              </h2>
              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                24 Suites · Unsaved Sandbox
              </span>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-[#b2bac7]">
              Watch Capytorio&apos;s real automated unit tests build machines, run live simulation ticks,
              and verify assertions right inside the 3D engine. Your personal factory save is safely stashed
              and restored the moment you exit.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {verifyingAll || verifyingSuiteId ? (
              <button
                type="button"
                onClick={handleStopVerify}
                className="flex items-center gap-1.5 rounded border border-rose-500/60 bg-rose-600/25 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-600/35"
              >
                <Square className="h-3.5 w-3.5" />
                Stop Verification
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleVerifyAllSuites()}
                className="flex items-center gap-1.5 rounded border border-emerald-500/60 bg-emerald-600/25 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/35"
                data-testid="simlab-verify-all-btn"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Verify All 24 Suites
              </button>
            )}
          </div>
        </div>

        {/* Live Verification Progress & Aggregate Counters */}
        {(verifyingAll || verifyingSuiteId || aggregateStats.totalLoaded > 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-[#2f3542] bg-[#12151b] px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              {verifyingAll && (
                <span className="flex items-center gap-1.5 text-amber-300 font-medium">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Suite {allSuiteIndex}/{SIMLAB_SUITES.length}
                </span>
              )}
              {verifyingSuiteId && verifyProgress && (
                <span className="flex items-center gap-1.5 text-sky-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Running {verifyingSuiteId}: {verifyProgress.done}/{verifyProgress.total}
                </span>
              )}
              <span className="text-emerald-300 font-semibold">
                {aggregateStats.passed} Passed
              </span>
              {aggregateStats.failed > 0 && (
                <span className="text-rose-300 font-semibold">
                  {aggregateStats.failed} Failed
                </span>
              )}
              {aggregateStats.skipped > 0 && (
                <span className="text-slate-400">
                  {aggregateStats.skipped} CI-Only Skipped
                </span>
              )}
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#9aa4b5]">
              <input
                type="checkbox"
                checked={showSkipped}
                onChange={(e) => setShowSkipped(e.target.checked)}
                className="accent-emerald-500"
              />
              Show skipped Node/CI source audits
            </label>
          </div>
        )}
      </div>

      {/* Featured 3D Showcase Strip */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          Featured 3D Test Simulations
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SIMLAB_CURATED_HIGHLIGHTS.map((item) => {
            const busy = launchingHighlightId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => void handleLaunchCurated(item)}
                data-testid={`simlab-featured-${item.id}`}
                className="group flex flex-col justify-between rounded-lg border border-[#3a404d] bg-[#20242c] p-3 text-left transition hover:border-emerald-400/70 hover:bg-[#262b35]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      {item.badge}
                    </span>
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300 group-hover:text-emerald-200">
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      )}
                      Watch 3D
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-white">{item.title}</div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#a5aebd]">{item.summary}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Filter + Search */}
      <div className="flex flex-col gap-2 rounded-lg border border-[#343a46] bg-[#191c22] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8a94a6]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter suites or loaded tests (e.g. boiler, elevated rail, nuclear, dog)..."
            className="w-full rounded border border-[#3f4654] bg-[#101318] py-1.5 pl-8 pr-3 text-xs text-white placeholder-[#7c8698] focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_KEYS.map((key) => {
            const active = category === key;
            const label = key === 'all' ? `All (${SIMLAB_SUITES.length})` : SIMLAB_CATEGORY_LABELS[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  AudioService.playUiClick();
                  setCategory(key);
                }}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border border-emerald-400/70 bg-emerald-600/30 text-emerald-200'
                    : FACTORIO_BTN_IDLE
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* All 24 Suite Cards */}
      <div className="space-y-2">
        {filteredSuites.map((suite: SimLabSuiteDescriptor) => {
          const isOpen = Boolean(expandedSuites[suite.id]);
          const isLoading = Boolean(loadingSuites[suite.id]);
          const isVerifying = verifyingSuiteId === suite.id;
          const loaded = suiteTests[suite.id];
          const error = suiteErrors[suite.id];
          const passedCount = loaded?.filter((t) => t.outcome === 'passed').length ?? 0;
          const failedCount = loaded?.filter((t) => t.outcome === 'failed').length ?? 0;
          const skippedCount = loaded?.filter((t) => t.outcome === 'skipped').length ?? 0;
          const visibleTests = (loaded ?? []).filter((t) => {
            if (!showSkipped && t.outcome === 'skipped') return false;
            const q = searchQuery.trim().toLowerCase();
            if (!q) return true;
            if (
              suite.title.toLowerCase().includes(q) ||
              suite.summary.toLowerCase().includes(q)
            ) {
              return true;
            }
            return t.name.toLowerCase().includes(q) || t.displayTitle.toLowerCase().includes(q);
          });

          return (
            <div
              key={suite.id}
              data-testid={`simlab-suite-${suite.id}`}
              className="rounded-lg border border-[#3a404d] bg-[#1d2027] overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                <button
                  type="button"
                  onClick={() => handleToggleSuite(suite.id)}
                  className="flex min-w-0 flex-1 items-start gap-2 text-left"
                >
                  {isOpen ? (
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[#8c96a8]" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-white">{suite.title}</span>
                      <span className="rounded bg-[#2b303a] px-1.5 py-0.5 text-[10px] text-[#aeb7c6]">
                        {SIMLAB_CATEGORY_LABELS[suite.category]}
                      </span>
                      {suite.isHeavyTutorial && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          Long Autopilot
                        </span>
                      )}
                      {loaded && (
                        <span className="text-[11px] text-[#96a0b2]">
                          {loaded.length} tests
                        </span>
                      )}
                      {passedCount > 0 && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          {passedCount} pass
                        </span>
                      )}
                      {failedCount > 0 && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          {failedCount} fail
                        </span>
                      )}
                      {skippedCount > 0 && (
                        <span className="rounded bg-slate-500/20 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {skippedCount} skip
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#9fa8b8]">{suite.summary}</p>
                  </div>
                </button>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isVerifying || verifyingAll}
                    onClick={() => void handleVerifySuite(suite.id)}
                    data-testid={`simlab-verify-suite-${suite.id}`}
                    className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold ${FACTORIO_BTN_IDLE} disabled:opacity-50`}
                  >
                    {isVerifying ? (
                      <Loader2 className="h-3 w-3 animate-spin text-sky-300" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                    )}
                    Verify Suite
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      AudioService.playUiClick();
                      onPlaySuitePlaylist(suite.id);
                    }}
                    data-testid={`simlab-playlist-suite-${suite.id}`}
                    className="flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-600/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-600/30"
                  >
                    <ListVideo className="h-3 w-3" />
                    Play All 3D
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="border-t border-[#2d323d] bg-[#14171d] px-3 py-2">
                  {isLoading && (
                    <div className="flex items-center gap-2 py-3 text-xs text-sky-300">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading lazy test suite chunk ({suite.sourceFile})...
                    </div>
                  )}
                  {error && (
                    <div className="rounded border border-rose-500/40 bg-rose-950/40 p-2 text-xs text-rose-200">
                      Failed to load suite: {error}
                    </div>
                  )}
                  {!isLoading && !error && loaded && (
                    <div className="space-y-1">
                      {visibleTests.length === 0 ? (
                        <div className="py-2 text-xs text-[#8d96a6]">
                          No matching browser-runnable tests in this view.
                        </div>
                      ) : (
                        visibleTests.map((tc) => {
                          const shareKey = `${suite.id}::${tc.slug}`;
                          return (
                            <div
                              key={tc.testId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#272c36] bg-[#1a1e26] px-2.5 py-1.5 text-xs hover:border-[#3e4656]"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                {tc.outcome === 'passed' ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                ) : tc.outcome === 'failed' ? (
                                  <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                                ) : tc.outcome === 'skipped' ? (
                                  <SkipForward className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                ) : (
                                  <FlaskConical className="h-3.5 w-3.5 shrink-0 text-sky-400/70" />
                                )}
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-[#eef1f6]" title={tc.name}>
                                    {tc.displayTitle}
                                  </div>
                                  {(tc.errorMessage || tc.skipReason || tc.assertionCount > 0) && (
                                    <div className="truncate text-[10px] text-[#909aab]">
                                      {tc.errorMessage
                                        ? `Error: ${tc.errorMessage}`
                                        : tc.skipReason
                                          ? tc.skipReason
                                          : `${tc.passedAssertions}/${tc.assertionCount} assertions · ${tc.durationMs} ms`}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCopyLink(suite.id, tc.slug)}
                                  title="Copy #simlab deep link"
                                  className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] ${FACTORIO_BTN_IDLE}`}
                                >
                                  <Copy className="h-3 w-3" />
                                  {copiedId === shareKey ? 'Copied' : 'Link'}
                                </button>
                                <button
                                  type="button"
                                  disabled={tc.outcome === 'skipped'}
                                  onClick={() => {
                                    AudioService.playUiClick();
                                    onWatchTest(suite.id, tc.slug);
                                  }}
                                  data-testid={`simlab-watch-${suite.id}-${tc.slug}`}
                                  className="flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-600/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-600/35 disabled:opacity-40"
                                >
                                  <Play className="h-3 w-3 fill-current" />
                                  Watch 3D
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SimLabPediaView;
