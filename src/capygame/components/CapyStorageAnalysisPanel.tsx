import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type { PlayerStats } from '../types';
import { AudioService } from '../services/AudioService';
import {
  analyzeBrowserSaveStorageAsync,
  compactBrowserSaveStorageAsync,
  formatStorageBytes,
  type StorageAnalysisReport,
} from '../services/SaveStorageAnalyzer';

interface CapyStorageAnalysisPanelProps {
  stats: PlayerStats;
  onExportSurfaceTxt?: (surfaceId: string) => void;
}

export const CapyStorageAnalysisPanel: React.FC<CapyStorageAnalysisPanelProps> = ({
  stats,
  onExportSurfaceTxt,
}) => {
  const [report, setReport] = useState<StorageAnalysisReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [confirmCompact, setConfirmCompact] = useState(false);
  const [compactFeedback, setCompactFeedback] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    capytorio_factory: true,
  });

  const refreshAnalysis = useCallback(async () => {
    setLoading(true);
    try {
      const next = await analyzeBrowserSaveStorageAsync();
      setReport(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAnalysis();
  }, [refreshAnalysis, stats.coins, stats.dna, stats.capytorioFactoryOverflow?.rev]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCompactStorage = async () => {
    setConfirmCompact(false);
    setCompacting(true);
    setCompactFeedback(null);
    AudioService.playUiClick('tap');
    try {
      const result = await compactBrowserSaveStorageAsync();
      await refreshAnalysis();
      if (result.bytesReclaimed > 0) {
        setCompactFeedback(
          `Reclaimed ${formatStorageBytes(result.bytesReclaimed)} (${result.actions.join('; ')})`
        );
      } else {
        setCompactFeedback('Save storage is already compact.');
      }
    } finally {
      setCompacting(false);
    }
  };

  const localPct = report
    ? Math.min(100, Math.round((report.localStorageBytes / report.localStorageBudgetBytes) * 1000) / 10)
    : 0;
  const reclaimableBytes = report?.optimizationHints.totalReclaimableBytes ?? 0;

  return (
    <div
      data-testid="settings-storage-analysis-panel"
      className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-3"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-100">Storage Space Analysis</div>
            <div className="text-[11px] text-zinc-400">
              Exact on-device save footprint across localStorage, IndexedDB &amp; session storage
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {reclaimableBytes >= 64 && !confirmCompact && (
            <button
              type="button"
              data-testid="storage-compact-btn"
              disabled={compacting}
              onClick={() => {
                AudioService.playUiClick('tap');
                setConfirmCompact(true);
              }}
              className="min-h-8 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/35 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {compacting
                  ? 'Compacting...'
                  : `Compact (~${formatStorageBytes(reclaimableBytes)})`}
              </span>
            </button>
          )}
          {reclaimableBytes >= 64 && confirmCompact && (
            <>
              <button
                type="button"
                data-testid="storage-compact-confirm-btn"
                disabled={compacting}
                onClick={() => void handleCompactStorage()}
                className="min-h-8 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Confirm Compact</span>
              </button>
              <button
                type="button"
                data-testid="storage-compact-cancel-btn"
                disabled={compacting}
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setConfirmCompact(false);
                }}
                className="min-h-8 inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                Cancel
              </button>
            </>
          )}
          <button
            type="button"
            data-testid="storage-refresh-btn"
            disabled={loading}
            onClick={() => {
              AudioService.playUiClick('tap');
              void refreshAnalysis();
            }}
            className="min-h-8 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
            title="Refresh storage breakdown"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {compactFeedback && (
        <div
          data-testid="storage-compact-feedback"
          className="px-2.5 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-400/30 text-[11px] text-emerald-200"
        >
          {compactFeedback}
        </div>
      )}

      {/* Summary metrics */}
      {report && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-white/8">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Total Save Data
              </div>
              <div
                data-testid="storage-total-bytes"
                className="text-sm font-mono font-semibold text-zinc-100 tabular-nums mt-0.5"
              >
                {formatStorageBytes(report.totalBytes)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-white/8">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">localStorage</div>
              <div className="text-sm font-mono font-semibold text-sky-200 tabular-nums mt-0.5">
                {formatStorageBytes(report.localStorageBytes)}
              </div>
              <div className="text-[10px] font-mono text-zinc-500 tabular-nums">
                {localPct.toFixed(1)}% of 5 MB budget
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-white/8">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">IndexedDB</div>
              <div className="text-sm font-mono font-semibold text-amber-200 tabular-nums mt-0.5">
                {formatStorageBytes(report.indexedDbBytes)}
              </div>
              <div className="text-[10px] font-mono text-zinc-500 tabular-nums">
                {report.capytorioBreakdown.storageMode === 'indexeddb'
                  ? report.capytorioBreakdown.compressed &&
                    report.capytorioBreakdown.compressionSavingsPct > 0
                    ? `Gzipped · ${report.capytorioBreakdown.compressionSavingsPct}% saved`
                    : 'Compressed store'
                  : 'Standby (>64 KB)'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-white/8">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Browser Origin
              </div>
              <div className="text-sm font-mono font-semibold text-zinc-200 tabular-nums mt-0.5">
                {report.browserQuotaBytes !== null
                  ? formatStorageBytes(report.browserQuotaBytes)
                  : 'N/A'}
              </div>
              <div className="text-[10px] font-mono text-zinc-500 tabular-nums">
                {report.browserUsageBytes !== null
                  ? `${formatStorageBytes(report.browserUsageBytes)} origin total`
                  : 'Estimated quota'}
              </div>
            </div>
          </div>

          {/* Stacked composition bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-zinc-400">
              <span>Save Data Composition</span>
              <span className="font-mono tabular-nums">
                {report.categories.length} storage group{report.categories.length === 1 ? '' : 's'}
              </span>
            </div>
            <div
              className="w-full h-2.5 rounded-full bg-zinc-900 border border-white/8 overflow-hidden flex"
              role="img"
              aria-label={`Total save storage ${formatStorageBytes(report.totalBytes)}`}
            >
              {report.categories
                .filter((c) => c.bytes > 0)
                .map((cat) => (
                  <div
                    key={cat.id}
                    className={`${cat.barColorClass} h-full transition-all`}
                    style={{ width: `${Math.max(1.5, cat.sharePct)}%` }}
                    title={`${cat.label}: ${formatStorageBytes(cat.bytes)} (${cat.sharePct.toFixed(1)}%)`}
                  />
                ))}
            </div>
          </div>

          {/* Detailed breakdown rows */}
          <div
            data-testid="storage-breakdown-list"
            className="rounded-lg bg-zinc-900/60 border border-white/8 divide-y divide-white/6"
          >
            {report.categories.map((cat) => {
              const hasExpandable =
                (cat.subItems && cat.subItems.length > 0) ||
                (cat.id === 'capytorio_factory' && report.capytorioBreakdown.surfaces.length > 0);
              const isExpanded = Boolean(expandedIds[cat.id]);

              return (
                <div key={cat.id} className="p-2.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {hasExpandable ? (
                        <button
                          type="button"
                          onClick={() => toggleExpanded(cat.id)}
                          className="mt-0.5 text-zinc-400 hover:text-zinc-200 cursor-pointer shrink-0"
                          aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${cat.label} breakdown`}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ) : (
                        <span className="w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span
                        className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${cat.dotColorClass}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-zinc-100">{cat.label}</span>
                          <span className="px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/8 text-[9px] font-mono text-zinc-400">
                            {cat.backend}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{cat.detail}</div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-semibold text-zinc-100 tabular-nums">
                        {formatStorageBytes(cat.bytes)}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500 tabular-nums">
                        {cat.sharePct.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  {/* Expandable sub-breakdown */}
                  {hasExpandable && isExpanded && (
                    <div className="pl-7 pr-1 pt-1 space-y-2">
                      {cat.id === 'capytorio_factory' &&
                        report.capytorioBreakdown.surfaces.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80 flex items-center gap-1">
                              <Database className="w-3 h-3" />
                              <span>By Planet / Surface</span>
                            </div>
                            <div className="space-y-1">
                              {report.capytorioBreakdown.surfaces.map((surf) => (
                                <div
                                  key={surf.id}
                                  className="flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <span className="text-zinc-300 truncate">
                                    {surf.label}
                                    {surf.detail ? (
                                      <span className="text-zinc-500"> · {surf.detail}</span>
                                    ) : null}
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono text-zinc-200 tabular-nums">
                                      {formatStorageBytes(surf.bytes)}
                                    </span>
                                    {onExportSurfaceTxt && surf.surfaceId && (
                                      <button
                                        type="button"
                                        data-testid={`storage-export-surface-${surf.surfaceId}`}
                                        onClick={() => {
                                          AudioService.playUiClick('tap');
                                          onExportSurfaceTxt(surf.surfaceId!);
                                        }}
                                        title={`Export ${surf.label} as compact .txt`}
                                        aria-label={`Export ${surf.label} as compact .txt`}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/35 cursor-pointer transition-colors"
                                      >
                                        <Download className="w-2.5 h-2.5 shrink-0" />
                                        <span>.txt</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {cat.subItems && cat.subItems.length > 0 && (
                        <div className="space-y-1">
                          {cat.id === 'capytorio_factory' && (
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                              By Factory Data Type
                            </div>
                          )}
                          <div className="space-y-1">
                            {cat.subItems.map((sub) => (
                              <div
                                key={sub.id}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="text-zinc-400 truncate">
                                  {sub.label}
                                  {sub.detail ? (
                                    <span className="text-zinc-500"> · {sub.detail}</span>
                                  ) : null}
                                </span>
                                <span className="font-mono text-zinc-300 tabular-nums shrink-0">
                                  {formatStorageBytes(sub.bytes)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
