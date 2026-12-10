import React, { Suspense, useMemo, useState } from 'react';
import { GitBranch, List, Plus, RotateCcw, Search, X, Zap } from 'lucide-react';
import {
  CAPYTORIO_ALL_RECIPES,
  CAPYTORIO_TECHS,
  TECH_BY_ID,
  extractBaseItemIdFast,
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
  type CapytorioItemId,
  type CapytorioTechId,
  type CapytorioTechSpec,
} from '../core/CapytorioData';
import type { CapytorioUiSnapshot } from '../sim/CapytorioFactoryEngine';
import { MAX_RESEARCH_QUEUE_SLOTS } from '../core/CapytorioTechModifiers';
import {
  classifyCapytorioTechs,
  describeResearchTrigger,
  filterAndSortCapytorioTechs,
  getVisibleScienceFilterPacks,
  type CapytorioTechSortMode,
  type CapytorioTechStatusFilter,
} from '../core/CapytorioTechListModel';
import { hasDedicatedCapytorioIcon } from '../icons/CapytorioIconCatalog';
import { CapytorioItemIcon } from './CapytorioSlotIcon';
import {
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_HEADER_BAR,
  CAPYTORIO_PANEL_FRAME,
} from './CapytorioTooltip';

function resolveTechIconItemId(
  tech: CapytorioTechSpec,
  firstUnlockByTech: Map<string, string>
): string {
  const unlocked = firstUnlockByTech.get(tech.id);
  if (unlocked && hasDedicatedCapytorioIcon(unlocked)) return unlocked;
  if (tech.researchTrigger?.item && hasDedicatedCapytorioIcon(tech.researchTrigger.item)) {
    return tech.researchTrigger.item;
  }
  if (tech.researchTrigger?.entity && hasDedicatedCapytorioIcon(tech.researchTrigger.entity)) {
    return tech.researchTrigger.entity;
  }
  if (tech.researchTrigger?.fluid && hasDedicatedCapytorioIcon(tech.researchTrigger.fluid)) {
    return tech.researchTrigger.fluid;
  }
  if (hasDedicatedCapytorioIcon(tech.id)) return tech.id;
  const baseId = tech.id.replace(/_\d+$/, '');
  if (baseId && hasDedicatedCapytorioIcon(baseId)) return baseId;
  const costKeys = Object.keys(tech.cost);
  if (costKeys.length > 0) return costKeys[costKeys.length - 1];
  return 'automation_science_pack';
}

const LazyCapytorioTechTreeDag = React.lazy(() =>
  import('./CapytorioTechTreeDag').then((m) => ({ default: m.CapytorioTechTreeDag }))
);

export interface CapytorioTechDrawerProps {
  snap: CapytorioUiSnapshot;
  effPct: number;
  totalSciInPocket: number;
  techSearchInputRef: React.RefObject<HTMLInputElement | null>;
  onFeedScience: () => void;
  onSelectTech: (techId: CapytorioTechId) => void;
  onEnqueueTech?: (techId: CapytorioTechId) => void;
  onRemoveQueuedTech?: (techId: CapytorioTechId) => void;
  onOpenPedia: (entryId: string) => void;
  onClose: () => void;
}

export const CapytorioTechDrawer: React.FC<CapytorioTechDrawerProps> = React.memo(({
  snap,
  effPct,
  totalSciInPocket,
  techSearchInputRef,
  onFeedScience,
  onSelectTech,
  onEnqueueTech,
  onRemoveQueuedTech,
  onOpenPedia,
  onClose,
}) => {
  const [techSearchQuery, setTechSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'dag'>('list');
  const [statusFilter, setStatusFilter] = useState<CapytorioTechStatusFilter>('all');
  const [sortMode, setSortMode] = useState<CapytorioTechSortMode>('smart');
  const [selectedSciencePacks, setSelectedSciencePacks] = useState<CapytorioItemId[]>([]);
  const [triggerOnly, setTriggerOnly] = useState(false);

  const activeTech = snap.activeTechId ? TECH_BY_ID.get(snap.activeTechId) : null;
  const researchQueue = snap.researchQueue ?? [];
  const repeatableLevels = snap.repeatableTechLevels ?? {};
  const labAvailableSciencePacks = snap.labAvailableSciencePacks ?? [];

  const labAvailableSet = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < labAvailableSciencePacks.length; i++) {
      set.add(extractBaseItemIdFast(labAvailableSciencePacks[i]));
    }
    return set;
  }, [labAvailableSciencePacks]);

  const firstUnlockByTech = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < CAPYTORIO_ALL_RECIPES.length; i++) {
      const rec = CAPYTORIO_ALL_RECIPES[i];
      if (rec.requiredTechId && !map.has(rec.requiredTechId)) {
        map.set(rec.requiredTechId, rec.result);
      }
    }
    return map;
  }, []);

  const { items: classifiedTechs, counts: statusCounts } = useMemo(
    () =>
      classifyCapytorioTechs({
        unlockedTechs: snap.unlockedTechs,
        activeTechId: snap.activeTechId,
        researchQueue,
        repeatableTechLevels: repeatableLevels,
        labAvailableSciencePacks,
      }),
    [
      snap.unlockedTechs,
      snap.activeTechId,
      researchQueue,
      repeatableLevels,
      labAvailableSciencePacks,
    ]
  );

  const visibleScienceFilterPacks = useMemo(
    () =>
      getVisibleScienceFilterPacks({
        unlockedTechs: snap.unlockedTechs,
        labAvailableSciencePacks,
        selectedSciencePacks,
      }),
    [snap.unlockedTechs, labAvailableSciencePacks, selectedSciencePacks]
  );

  const displayedTechs = useMemo(
    () =>
      filterAndSortCapytorioTechs(classifiedTechs, {
        searchQuery: techSearchQuery,
        statusFilter,
        sortMode,
        selectedSciencePacks,
        triggerOnly,
      }),
    [classifiedTechs, techSearchQuery, statusFilter, sortMode, selectedSciencePacks, triggerOnly]
  );

  const hasActiveFilters =
    statusFilter !== 'all' ||
    sortMode !== 'smart' ||
    selectedSciencePacks.length > 0 ||
    triggerOnly ||
    techSearchQuery.trim().length > 0;

  const toggleSciencePackFilter = (packId: CapytorioItemId) => {
    setTriggerOnly(false);
    setSelectedSciencePacks((prev) =>
      prev.includes(packId) ? prev.filter((id) => id !== packId) : [...prev, packId]
    );
  };

  const toggleTriggerFilter = () => {
    setTriggerOnly((prev) => {
      const next = !prev;
      if (next) setSelectedSciencePacks([]);
      return next;
    });
  };

  const resetFilters = () => {
    setTechSearchQuery('');
    setStatusFilter('all');
    setSortMode('smart');
    setSelectedSciencePacks([]);
    setTriggerOnly(false);
  };

  return (
    <div
      data-testid="capytorio-drawer-tech"
      role="dialog"
      aria-label="Factorio Technology Research"
      onClick={(e) => e.stopPropagation()}
      className={`${CAPYTORIO_PANEL_FRAME} w-full ${
        viewMode === 'dag' ? 'max-w-[1100px] h-[82vh]' : 'max-w-[860px]'
      } max-h-full flex flex-col overflow-hidden text-[#e6e8ec]`}
    >
      <div className={CAPYTORIO_HEADER_BAR}>
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-bold tracking-wider uppercase text-[#f4b054]">
            Technology
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[#9da4b2]">
            {snap.unlockedTechs.length}/{CAPYTORIO_TECHS.length}
          </span>
          {activeTech && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-medium text-[#e4e6eb] truncate">
                {activeTech.name}
              </span>
              <div className="w-20 sm:w-24 h-2.5 rounded-[1px] bg-[#121317] border border-[#3a3e48] overflow-hidden shrink-0">
                <div
                  className="h-full bg-[#45b649]"
                  style={{ width: `${Math.round(snap.activeTechProgress * 100)}%` }}
                />
              </div>
              <span className="text-[10px] font-mono tabular-nums text-[#86ef92]">
                {Math.round(snap.activeTechProgress * 100)}%
              </span>
            </div>
          )}
          <span
            className={`hidden md:inline text-[10px] font-mono tabular-nums font-semibold whitespace-nowrap ${
              effPct >= 95
                ? 'text-[#5cd660]'
                : effPct >= 60
                  ? 'text-[#f4b054]'
                  : 'text-[#e85d50]'
            }`}
          >
            · {snap.powerSupplyMw.toFixed(1)}/{snap.powerDemandMw.toFixed(1)} MW
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded-[2px] border border-[#2f333d] bg-[#101216] p-0.5">
            <button
              type="button"
              data-testid="capytorio-tech-view-list"
              onClick={() => setViewMode('list')}
              title="List view"
              className={`h-5 px-1.5 rounded-[1px] text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#e58926] text-[#151618]'
                  : 'text-[#9da4b2] hover:text-[#eef1f5]'
              }`}
            >
              <List className="w-3 h-3" />
              <span className="hidden sm:inline">List</span>
            </button>
            <button
              type="button"
              data-testid="capytorio-tech-view-dag"
              onClick={() => setViewMode('dag')}
              title="Visual Technology DAG Tree (275 nodes)"
              className={`h-5 px-1.5 rounded-[1px] text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                viewMode === 'dag'
                  ? 'bg-[#e58926] text-[#151618]'
                  : 'text-[#9da4b2] hover:text-[#eef1f5]'
              }`}
            >
              <GitBranch className="w-3 h-3" />
              <span className="hidden sm:inline">DAG Tree</span>
            </button>
          </div>
          <div className="relative w-28 sm:w-40">
            <Search className="w-3 h-3 text-[#8e95a2] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={techSearchInputRef}
              type="text"
              value={techSearchQuery}
              onChange={(e) => setTechSearchQuery(e.target.value)}
              data-testid="capytorio-tech-search"
              placeholder="Search tech [Ctrl+F]..."
              aria-label="Search Technology"
              className="w-full h-6 pl-5 pr-4 rounded-[2px] bg-[#101216] border border-[#2f333d] focus:border-[#e58926] outline-none text-[10px] text-[#eef1f5] placeholder-[#6c7382]"
            />
            {techSearchQuery && (
              <button
                type="button"
                onClick={() => setTechSearchQuery('')}
                aria-label="Clear tech search"
                className="absolute right-1 top-1/2 -translate-y-1/2 text-[#8e95a2] hover:text-[#eef1f5] cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            data-testid="capytorio-feed-sci-btn"
            onClick={onFeedScience}
            className={`h-6 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
              totalSciInPocket > 0 ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
            }`}
          >
            Feed Sci ({totalSciInPocket})
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Technology Window"
            className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {viewMode === 'list' && researchQueue.length > 0 && (
        <div className="px-2.5 py-1.5 border-b border-[#2b2e35] bg-[#14161b] flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-mono uppercase text-[#9da4b2] shrink-0">
            Queue ({researchQueue.length}/{MAX_RESEARCH_QUEUE_SLOTS}):
          </span>
          {researchQueue.map((qId, idx) => {
            const qTech = TECH_BY_ID.get(qId);
            return (
              <span
                key={`${qId}-${idx}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#2a2216] border border-[#e58926]/50 text-[10px] text-[#fde0a6]"
              >
                <span className="font-mono text-[9px] text-[#f4b054]">#{idx + 1}</span>
                <span>{qTech?.name ?? qId}</span>
                {onRemoveQueuedTech && (
                  <button
                    type="button"
                    onClick={() => onRemoveQueuedTech(qId)}
                    aria-label={`Remove ${qTech?.name ?? qId} from research queue`}
                    className="text-[#c8ccd6] hover:text-white cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {viewMode === 'list' && (
        <div
          data-testid="capytorio-tech-filter-bar"
          className="px-2.5 py-1.5 border-b border-[#2b2e35] bg-[#14161b] flex flex-col gap-1.5 shrink-0"
        >
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <select
                data-testid="capytorio-tech-status-filter"
                aria-label="Filter by research status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as CapytorioTechStatusFilter)}
                className="h-6 px-1.5 rounded-[2px] bg-[#101216] border border-[#2f333d] focus:border-[#e58926] outline-none text-[10px] font-mono text-[#e4e6eb] cursor-pointer [color-scheme:dark]"
              >
                <option value="all">All ({statusCounts.all})</option>
                <option value="ready">Ready ({statusCounts.ready})</option>
                <option value="need_science">Need Sci ({statusCounts.need_science})</option>
                <option value="locked">Locked ({statusCounts.locked})</option>
                <option value="done">Done ({statusCounts.done})</option>
              </select>
              <select
                data-testid="capytorio-tech-sort-select"
                aria-label="Sort technologies"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as CapytorioTechSortMode)}
                className="h-6 px-1.5 rounded-[2px] bg-[#101216] border border-[#2f333d] focus:border-[#e58926] outline-none text-[10px] font-mono text-[#e4e6eb] cursor-pointer [color-scheme:dark]"
              >
                <option value="smart">Sort: Smart</option>
                <option value="cost_asc">Sort: Cost ↑</option>
                <option value="cost_desc">Sort: Cost ↓</option>
                <option value="name_asc">Sort: Name A–Z</option>
                <option value="catalog">Sort: Catalog</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                data-testid="capytorio-tech-match-count"
                className="text-[10px] font-mono tabular-nums text-[#9da4b2]"
              >
                {displayedTechs.length}/{CAPYTORIO_TECHS.length}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  data-testid="capytorio-tech-filter-reset"
                  onClick={resetFilters}
                  title="Reset research filters and sorting"
                  className="h-6 px-1.5 rounded-[2px] bg-[#252830] hover:bg-[#3a3e48] border border-[#3a3e48] text-[10px] font-mono text-[#f4b054] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter by science pack"
            onWheel={(e) => e.stopPropagation()}
            className="flex items-center gap-1 overflow-x-auto touch-pan-x pb-0.5"
          >
            <button
              type="button"
              data-testid="capytorio-tech-sci-filter-trigger"
              aria-pressed={triggerOnly}
              onClick={toggleTriggerFilter}
              title="Filter to trigger technologies (craft/build/mine)"
              className={`min-h-[26px] px-2 rounded-[2px] border text-[10px] font-mono inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                triggerOnly
                  ? 'bg-[#193045] border-sky-400 text-sky-200'
                  : 'bg-[#101216] hover:bg-[#1e2128] border-[#2f333d] text-[#9da4b2]'
              }`}
            >
              <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Trigger</span>
            </button>
            {visibleScienceFilterPacks.map((packId) => {
              const sciMeta = getCapytorioItemMeta(packId);
              const sciShape =
                sciMeta.shape ?? resolveCapytorioItemShape(sciMeta.id, sciMeta.category);
              const isSelected = selectedSciencePacks.includes(packId);
              const isSupplied = labAvailableSet.has(packId);
              return (
                <button
                  key={packId}
                  type="button"
                  data-testid={`capytorio-tech-sci-filter-${packId}`}
                  aria-pressed={isSelected}
                  aria-label={
                    isSupplied
                      ? `${sciMeta.name} (supplied to labs)`
                      : `${sciMeta.name} (not yet supplied to labs)`
                  }
                  title={
                    isSupplied
                      ? `${sciMeta.name} — Supplied to labs`
                      : `${sciMeta.name} — Not yet supplied to labs`
                  }
                  onClick={() => toggleSciencePackFilter(packId)}
                  className={`relative min-w-[28px] min-h-[26px] px-1.5 rounded-[2px] border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#3b2913] border-[#e58926] ring-1 ring-[#e58926]/50'
                      : isSupplied
                        ? 'bg-[#101216] hover:bg-[#1e2128] border-[#3a404c]'
                        : 'bg-[#101216]/70 hover:bg-[#1a1c22] border-[#262930] opacity-65'
                  }`}
                >
                  <CapytorioItemIcon
                    itemId={packId}
                    shape={sciShape}
                    color={sciMeta.cssColor}
                    size={16}
                  />
                  <span
                    aria-hidden="true"
                    className={`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${
                      isSupplied ? 'bg-[#5cd660]' : 'bg-[#6b7280]/70'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'dag' ? (
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center p-8 text-xs text-[#9da4b2]">
              Loading 275-node Technology DAG...
            </div>
          }
        >
          <LazyCapytorioTechTreeDag
            snap={snap}
            searchQuery={techSearchQuery}
            onSelectTech={onSelectTech}
            onEnqueueTech={onEnqueueTech}
            onRemoveQueuedTech={onRemoveQueuedTech}
            onOpenPedia={onOpenPedia}
          />
        </Suspense>
      ) : displayedTechs.length === 0 ? (
        <div
          onWheel={(e) => e.stopPropagation()}
          className="p-6 overflow-y-auto overscroll-contain touch-pan-y flex flex-col items-center justify-center gap-2 text-center text-[#9da4b2]"
        >
          <p className="text-xs font-medium text-[#d4d7de]">
            No technologies match the current filters.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className={`h-7 px-3 rounded-[2px] text-[11px] font-semibold cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div
          onWheel={(e) => e.stopPropagation()}
          className="p-2.5 overflow-y-auto overscroll-contain touch-pan-y grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
        >
          {displayedTechs.map((item) => {
            const {
              tech,
              status,
              completed,
              isMaxed,
              isActive,
              queueIndex: queueIdx,
              prereqsMet,
              missingSciencePacks,
            } = item;
            const isQueued = queueIdx >= 0;
            const isNeedSci = status === 'need_science';
            const repLevel = repeatableLevels[tech.id] ?? (completed && tech.repeatable ? 1 : 0);
            const trigger = tech.researchTrigger;
            const triggerTarget = trigger ? Math.max(1, Math.floor(trigger.count ?? 1)) : 0;
            const triggerCurrent = trigger
              ? completed
                ? triggerTarget
                : Math.min(triggerTarget, snap.triggerProgress?.[tech.id] ?? 0)
              : 0;
            const costEntries = Object.entries(tech.cost);
            const techIconId = resolveTechIconItemId(tech, firstUnlockByTech);
            const techIconMeta = getCapytorioItemMeta(techIconId);
            const techIconShape =
              techIconMeta.shape ?? resolveCapytorioItemShape(techIconMeta.id, techIconMeta.category);
            return (
              <div
                key={tech.id}
                data-testid={`capytorio-tech-${tech.id}`}
                data-tech-status={status}
                title={
                  isNeedSci
                    ? `${tech.name} — Missing lab science (${missingSciencePacks
                        .map((id) => getCapytorioItemMeta(id).name)
                        .join(', ')}) · Click to select anyway · Alt+Click Pedia`
                    : `${tech.name} — Click research · Alt+Click Pedia`
                }
                onClick={(e) => {
                  if (e.altKey) {
                    e.preventDefault();
                    onOpenPedia(`tech:${tech.id}`);
                    return;
                  }
                  onSelectTech(tech.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTech(tech.id);
                  }
                }}
                className={`p-2.5 rounded-[2px] border text-left cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#3b2913] border-[#e58926] text-[#ffe4b5]'
                    : isQueued
                      ? 'bg-[#2a2216] border-[#d69e2e]/80 text-[#fde0a6]'
                      : isMaxed
                        ? 'bg-[#17281a] border-[#45b649]/70 text-[#9df2a5]'
                        : isNeedSci
                          ? 'bg-[#171519] hover:bg-[#221d21] border-[#6b3c27] text-[#b4b9c6]'
                          : prereqsMet
                            ? 'bg-[#16181c] hover:bg-[#23262d] border-[#3d414b] text-[#e4e6eb]'
                            : 'bg-[#121417] border-[#262930] text-[#7c8391]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-5 h-5 rounded-[2px] bg-[#101216]/90 border border-[#2f333d] flex items-center justify-center shrink-0">
                      <CapytorioItemIcon
                        itemId={techIconId}
                        shape={techIconShape}
                        color={techIconMeta.cssColor}
                        size={16}
                      />
                    </span>
                    <span className="text-[11px] font-bold truncate">{tech.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {tech.repeatable && (
                      <span className="text-[9px] font-mono px-1 py-0.5 rounded-[2px] bg-[#2a233b] text-[#d6bcfa]">
                        {typeof tech.maxLevel === 'number' ? `Lv ${repLevel}/${tech.maxLevel}` : `Lv ${repLevel}`}
                      </span>
                    )}
                    {onEnqueueTech && !isActive && !isQueued && !isMaxed && !trigger && (
                      <button
                        type="button"
                        data-testid={`capytorio-tech-queue-${tech.id}`}
                        title="Add to 7-slot research queue (auto-queues unmet prerequisites)"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEnqueueTech(tech.id);
                        }}
                        className="h-4 px-1 rounded-[2px] bg-[#252830] hover:bg-[#3a3e48] text-[#f4b054] text-[9px] font-mono inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-2.5 h-2.5" />Q
                      </button>
                    )}
                    <span
                      className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-[2px] shrink-0 ${
                        isActive
                          ? 'bg-[#e58926] text-[#151618]'
                          : isQueued
                            ? 'bg-[#d69e2e] text-[#151618]'
                            : isMaxed
                              ? 'bg-[#214226] text-[#86ef92]'
                              : isNeedSci
                                ? 'bg-[#4a2318] text-[#fca5a5]'
                                : prereqsMet && trigger
                                  ? 'bg-sky-500/25 text-sky-300'
                                  : prereqsMet
                                    ? 'bg-[#2b2e35] text-[#d4d7de]'
                                    : 'bg-[#1a1c21] text-[#6d7380]'
                      }`}
                    >
                      {isActive
                        ? trigger
                          ? 'Tracking'
                          : 'Active'
                        : isQueued
                          ? `Q#${queueIdx + 1}`
                          : isMaxed
                            ? 'Done'
                            : isNeedSci
                              ? 'Need Sci'
                              : prereqsMet
                                ? trigger
                                  ? 'Trigger'
                                  : 'Start'
                                : 'Locked'}
                    </span>
                  </div>
                </div>
                <div className="text-[10px] text-[#a3aab7] truncate mt-1">{tech.effectSummary}</div>
                {trigger ? (
                  <div className="mt-1 space-y-1">
                    <div className="text-[9px] font-mono text-sky-300 truncate">
                      Trigger: {describeResearchTrigger(trigger)} ({triggerCurrent}/{triggerTarget})
                    </div>
                    {!completed && triggerCurrent > 0 && (
                      <div className="w-full h-1 bg-[#121317] rounded-[1px] overflow-hidden">
                        <div
                          className="h-full bg-sky-400"
                          style={{ width: `${Math.round((triggerCurrent / triggerTarget) * 100)}%` }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] font-mono text-[#f4b054] mt-1">
                    {costEntries.map(([id, amt]) => {
                      const sciMeta = getCapytorioItemMeta(id);
                      const sciShape =
                        sciMeta.shape ?? resolveCapytorioItemShape(sciMeta.id, sciMeta.category);
                      const isMissingInLabs = !isMaxed && !labAvailableSet.has(extractBaseItemIdFast(id));
                      return (
                        <span
                          key={id}
                          title={
                            isMissingInLabs
                              ? `${amt}× ${sciMeta.name} — Not yet supplied to labs`
                              : `${amt}× ${sciMeta.name}`
                          }
                          className={`inline-flex items-center gap-0.5 tabular-nums ${
                            isMissingInLabs
                              ? 'text-[#f87171] bg-[#3a1717]/60 ring-1 ring-[#ef4444]/40 px-1 rounded-[2px]'
                              : ''
                          }`}
                        >
                          <CapytorioItemIcon
                            itemId={id}
                            shape={sciShape}
                            color={sciMeta.cssColor}
                            size={12}
                          />
                          <span>{amt}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

