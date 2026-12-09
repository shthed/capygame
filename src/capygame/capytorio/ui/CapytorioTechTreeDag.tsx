/**
 * Interactive Pan/Zoom Visual Technology Tree DAG + 7-Slot Research Queue Drawer View.
 * Isolated inside the lazy `feature-capytorio-dag-graphs` Rollup chunk so it never
 * adds to initial boot or `feature-capytorio-hud` weight.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Maximize2, Plus, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CAPYTORIO_ALL_RECIPES,
  CAPYTORIO_TECHS,
  TECH_BY_ID,
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
  type CapytorioTechId,
  type CapytorioTechSpec,
} from '../core/CapytorioData';
import {
  expandExternalSearchTerms,
  matchesExpandedSearchTerms,
  matchesExternalSearchAlias,
} from '../core/CapytorioExternalIdCodec';
import type { CapytorioUiSnapshot } from '../sim/CapytorioFactoryEngine';
import {
  MAX_RESEARCH_QUEUE_SLOTS,
  classifyTechPlanet,
  isTechMaxedOut,
  type CapytorioTechPlanetGroup,
} from '../core/CapytorioTechModifiers';
import {
  TECH_DAG_NODE_H,
  TECH_DAG_NODE_W,
  computeTechDagLayout,
} from '../core/CapytorioTechDagLayout';
import { hasDedicatedCapytorioIcon } from '../icons/CapytorioIconCatalog';
import { CapytorioItemIcon } from './CapytorioSlotIcon';

function resolveDagTechIconItemId(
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

export interface CapytorioTechTreeDagProps {
  snap: CapytorioUiSnapshot;
  searchQuery: string;
  onSelectTech: (techId: CapytorioTechId) => void;
  onEnqueueTech?: (techId: CapytorioTechId) => void;
  onRemoveQueuedTech?: (techId: CapytorioTechId) => void;
  onOpenPedia: (entryId: string) => void;
}

const PLANET_TABS: ReadonlyArray<{ id: 'all' | CapytorioTechPlanetGroup; label: string }> = [
  { id: 'all', label: 'All (275)' },
  { id: 'capys_world', label: 'Capys World' },
  { id: 'space', label: 'Space' },
  { id: 'lava_world', label: 'Lava World' },
  { id: 'zappy_world', label: 'Zappy World' },
  { id: 'swamp_world', label: 'Swamp World' },
  { id: 'penguin_world', label: 'Penguin World' },
];

export const CapytorioTechTreeDag: React.FC<CapytorioTechTreeDagProps> = React.memo(
  ({
    snap,
    searchQuery,
    onSelectTech,
    onEnqueueTech,
    onRemoveQueuedTech,
    onOpenPedia,
  }) => {
    const [planetFilter, setPlanetFilter] = useState<'all' | CapytorioTechPlanetGroup>('all');
    const [selectedNodeId, setSelectedNodeId] = useState<CapytorioTechId | null>(
      snap.activeTechId ?? CAPYTORIO_TECHS[0]?.id ?? null
    );
    const [pan, setPan] = useState({ x: 16, y: 16 });
    const [zoom, setZoom] = useState(0.78);
    const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
      active: false,
      startX: 0,
      startY: 0,
      origX: 0,
      origY: 0,
    });

    const unlockedSet = useMemo(() => new Set(snap.unlockedTechs), [snap.unlockedTechs]);
    const queuedList = snap.researchQueue ?? [];
    const queuedSet = useMemo(() => new Set(queuedList), [queuedList]);
    const repLevels = snap.repeatableTechLevels ?? {};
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

    const filteredTechs = useMemo(() => {
      if (planetFilter === 'all') return CAPYTORIO_TECHS;
      return CAPYTORIO_TECHS.filter((t) => classifyTechPlanet(t) === planetFilter);
    }, [planetFilter]);

    const layout = useMemo(() => computeTechDagLayout(filteredTechs), [filteredTechs]);

    const qNorm = searchQuery.trim().toLowerCase();
    const matchedIds = useMemo(() => {
      if (!qNorm) return null;
      const expandedTerms = expandExternalSearchTerms(qNorm);
      const set = new Set<CapytorioTechId>();
      for (let i = 0; i < layout.nodes.length; i++) {
        const n = layout.nodes[i];
        const s = n.spec;
        let hit =
          s.name.toLowerCase().includes(qNorm) ||
          s.id.toLowerCase().includes(qNorm) ||
          s.effectSummary.toLowerCase().includes(qNorm) ||
          matchesExternalSearchAlias(s.id, qNorm);
        if (!hit && s.unlocksSpaceLocations) {
          for (let r = 0; r < s.unlocksSpaceLocations.length; r++) {
            if (matchesExternalSearchAlias(s.unlocksSpaceLocations[r], qNorm)) {
              hit = true;
              break;
            }
          }
        }
        if (
          !hit &&
          ((s.researchTrigger?.item && matchesExternalSearchAlias(s.researchTrigger.item, qNorm)) ||
            (s.researchTrigger?.entity && matchesExternalSearchAlias(s.researchTrigger.entity, qNorm)))
        ) {
          hit = true;
        }
        if (
          !hit &&
          expandedTerms.length > 1 &&
          (matchesExpandedSearchTerms(s.name, expandedTerms) ||
            matchesExpandedSearchTerms(s.subtitle, expandedTerms) ||
            matchesExpandedSearchTerms(s.effectSummary, expandedTerms))
        ) {
          hit = true;
        }
        if (hit) set.add(n.id);
      }
      return set;
    }, [layout.nodes, qNorm]);

    const handleResetView = useCallback(() => {
      setPan({ x: 16, y: 16 });
      setZoom(0.78);
    }, []);

    const handleJumpToNode = useCallback(
      (techId: CapytorioTechId) => {
        const node = layout.nodeById.get(techId);
        if (!node) return;
        setSelectedNodeId(techId);
        setPan({ x: Math.round(-node.x * zoom + 140), y: Math.round(-node.y * zoom + 110) });
      },
      [layout.nodeById, zoom]
    );

    const handlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest('button')) return;
        dragRef.current = {
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          origX: pan.x,
          origY: pan.y,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      [pan.x, pan.y]
    );

    const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
    }, []);

    const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }
    }, []);

    const viewportRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
      const el = viewportRef.current;
      if (!el) return;
      const onNativeWheel = (e: WheelEvent) => {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.08 : 0.08;
        setZoom((prev) => Math.max(0.32, Math.min(1.45, +(prev + delta).toFixed(2))));
      };
      el.addEventListener('wheel', onNativeWheel, { passive: false });
      return () => el.removeEventListener('wheel', onNativeWheel);
    }, []);

    const selectedSpec = selectedNodeId ? TECH_BY_ID.get(selectedNodeId) ?? null : null;
    const selectedDone = selectedSpec
      ? isTechMaxedOut(selectedSpec, unlockedSet, repLevels)
      : false;
    const selectedPrereqsMet = selectedSpec
      ? selectedSpec.prerequisites.every((p) => unlockedSet.has(p))
      : false;

    return (
      <div
        data-testid="capytorio-tech-dag-view"
        className="flex flex-col flex-1 min-h-0 overflow-hidden bg-[#14171d] overscroll-contain"
      >
        {/* Top Planet Tabs + Zoom Controls */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#2f3440] bg-[#1a1e26] flex-wrap">
          <div className="flex items-center gap-1 flex-wrap" role="tablist" aria-label="Tech Tree Planet Filter">
            {PLANET_TABS.map((tab) => {
              const active = planetFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`capytorio-dag-planet-${tab.id}`}
                  onClick={() => {
                    setPlanetFilter(tab.id);
                    setPan({ x: 16, y: 16 });
                  }}
                  className={`h-6 px-2 rounded-[2px] text-[10px] font-semibold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[#fde047] ${
                    active
                      ? 'bg-[#e58926] text-[#151618]'
                      : 'bg-[#252932] hover:bg-[#343a47] text-[#cbd5e1] border border-[#3a404d]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] font-mono text-[#9aa1ae] tabular-nums mr-1">
              {layout.nodes.length} nodes · {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.32, +(z - 0.12).toFixed(2)))}
              aria-label="Zoom out DAG"
              className="w-6 h-6 rounded-[2px] bg-[#252932] hover:bg-[#343a47] border border-[#3a404d] flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.12).toFixed(2)))}
              aria-label="Zoom in DAG"
              className="w-6 h-6 rounded-[2px] bg-[#252932] hover:bg-[#343a47] border border-[#3a404d] flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset DAG view"
              className="w-6 h-6 rounded-[2px] bg-[#252932] hover:bg-[#343a47] border border-[#3a404d] flex items-center justify-center cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Factorio 2.0 7-Slot Research Queue Strip */}
        <div
          data-testid="capytorio-research-queue-bar"
          className="flex items-center gap-1.5 px-3 py-1.5 border-b border-[#2a2f3a] bg-[#181b22] overflow-x-auto"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#f4b054] shrink-0">
            Queue ({queuedList.length}/{MAX_RESEARCH_QUEUE_SLOTS}):
          </span>
          {snap.activeTechId && (
            <button
              type="button"
              onClick={() => handleJumpToNode(snap.activeTechId!)}
              className="h-6 px-2 rounded-[2px] bg-[#3b2c15] border border-[#f59e0b]/70 text-[#fde68a] text-[10px] font-semibold whitespace-nowrap cursor-pointer shrink-0"
              title="Currently researching"
            >
              Active: {TECH_BY_ID.get(snap.activeTechId)?.name ?? snap.activeTechId}
            </button>
          )}
          {queuedList.length === 0 ? (
            <span className="text-[10px] text-[#7c8493]">
              Click any technology node and press Queue (+) to schedule up to {MAX_RESEARCH_QUEUE_SLOTS} techs.
            </span>
          ) : (
            queuedList.map((qid, idx) => {
              const qt = TECH_BY_ID.get(qid);
              return (
                <div
                  key={qid}
                  className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-[2px] bg-[#162b40] border border-[#38bdf8]/60 text-[#bae6fd] text-[10px] shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => handleJumpToNode(qid)}
                    className="cursor-pointer hover:underline whitespace-nowrap"
                  >
                    {idx + 1}. {qt?.name ?? qid}
                  </button>
                  {onRemoveQueuedTech && (
                    <button
                      type="button"
                      onClick={() => onRemoveQueuedTech(qid)}
                      aria-label={`Remove ${qt?.name ?? qid} from queue`}
                      className="w-4 h-4 rounded-[2px] hover:bg-[#1e3a5f] flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Interactive Pan/Zoom DAG Viewport */}
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="relative flex-1 min-h-[260px] overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none bg-[radial-gradient(#262b36_1px,transparent_1px)] [background-size:18px_18px]"
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
              width: layout.width,
              height: layout.height,
            }}
            className="relative"
          >
            {/* Prerequisite Cubic Bezier Edges */}
            <svg
              width={layout.width}
              height={layout.height}
              className="absolute inset-0 pointer-events-none"
              aria-hidden="true"
            >
              {layout.edges.map((edge) => {
                const fromDone = unlockedSet.has(edge.fromId);
                const toSelected = edge.toId === selectedNodeId || edge.fromId === selectedNodeId;
                const midX = (edge.x1 + edge.x2) * 0.5;
                const d = `M ${edge.x1} ${edge.y1} C ${midX} ${edge.y1}, ${midX} ${edge.y2}, ${edge.x2} ${edge.y2}`;
                return (
                  <path
                    key={`${edge.fromId}->${edge.toId}`}
                    d={d}
                    fill="none"
                    stroke={
                      toSelected
                        ? '#f59e0b'
                        : fromDone
                          ? '#4ade80'
                          : '#475569'
                    }
                    strokeWidth={toSelected ? 2.4 : 1.4}
                    strokeOpacity={toSelected ? 0.95 : fromDone ? 0.55 : 0.35}
                  />
                );
              })}
            </svg>

            {/* Technology Node Cards */}
            {layout.nodes.map((node) => {
              const t = node.spec;
              const isDone = isTechMaxedOut(t, unlockedSet, repLevels);
              const isActive = snap.activeTechId === t.id;
              const isQueued = queuedSet.has(t.id);
              const prereqsMet = t.prerequisites.every((p) => unlockedSet.has(p));
              const isSelected = selectedNodeId === t.id;
              const dimmed = matchedIds !== null && !matchedIds.has(t.id);
              const repLvl = repLevels[t.id] ?? 0;

              let borderCls = 'border-[#3b414f] bg-[#1e222b] text-[#94a3b8]';
              if (isActive) {
                borderCls = 'border-[#f59e0b] bg-[#362814] text-[#fef3c7] ring-1 ring-[#fbbf24]';
              } else if (isDone) {
                borderCls = 'border-[#22c55e]/80 bg-[#152e1e] text-[#dcfce7]';
              } else if (isQueued) {
                borderCls = 'border-[#38bdf8] bg-[#142a3d] text-[#e0f2fe]';
              } else if (prereqsMet) {
                borderCls = 'border-[#84cc16]/70 bg-[#1f2920] text-[#ecfccb]';
              }

              const techIconId = resolveDagTechIconItemId(t, firstUnlockByTech);
              const techIconMeta = getCapytorioItemMeta(techIconId);
              const techIconShape =
                techIconMeta.shape ?? resolveCapytorioItemShape(techIconMeta.id, techIconMeta.category);

              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`capytorio-dag-node-${t.id}`}
                  onClick={() => setSelectedNodeId(t.id)}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: TECH_DAG_NODE_W,
                    height: TECH_DAG_NODE_H,
                  }}
                  className={`absolute rounded-[3px] border px-2 py-1 text-left flex flex-col justify-between cursor-pointer transition-opacity focus-visible:outline-2 focus-visible:outline-[#fde047] ${borderCls} ${
                    isSelected ? 'ring-2 ring-[#fde047] z-10' : ''
                  } ${dimmed ? 'opacity-25' : 'opacity-100'}`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="w-4 h-4 rounded-[2px] bg-[#0f1116]/85 border border-[#323845] flex items-center justify-center shrink-0">
                        <CapytorioItemIcon
                          itemId={techIconId}
                          shape={techIconShape}
                          color={techIconMeta.cssColor}
                          size={13}
                        />
                      </span>
                      <span className="text-[11px] font-bold truncate leading-tight">
                        {t.name}
                      </span>
                    </div>
                    {t.researchTrigger && (
                      <span className="text-[8px] font-mono uppercase px-1 py-0.2 rounded-[2px] bg-[#164e63] text-[#67e8f9] shrink-0">
                        Trig
                      </span>
                    )}
                    {t.repeatable && (
                      <span className="text-[8px] font-mono px-1 py-0.2 rounded-[2px] bg-[#3b2f10] text-[#fde047] shrink-0">
                        {repLvl > 0 ? `Lv ${repLvl}` : '∞'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[9px] opacity-80 truncate">
                    <span className="uppercase font-mono">{node.planet}</span>
                    <span className="truncate">
                      {isActive
                        ? 'Researching'
                        : isDone
                          ? 'Done'
                          : isQueued
                            ? 'Queued'
                            : prereqsMet
                              ? 'Ready'
                              : `${t.prerequisites.length} req`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Node Action Footer */}
        {selectedSpec && (
          <div
            data-testid="capytorio-dag-inspector"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 border-t border-[#323845] bg-[#1b1f28]"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {(() => {
                  const selIconId = resolveDagTechIconItemId(selectedSpec, firstUnlockByTech);
                  const selIconMeta = getCapytorioItemMeta(selIconId);
                  const selIconShape =
                    selIconMeta.shape ??
                    resolveCapytorioItemShape(selIconMeta.id, selIconMeta.category);
                  return (
                    <span className="w-5 h-5 rounded-[2px] bg-[#101216] border border-[#323845] flex items-center justify-center shrink-0">
                      <CapytorioItemIcon
                        itemId={selIconId}
                        shape={selIconShape}
                        color={selIconMeta.cssColor}
                        size={16}
                      />
                    </span>
                  );
                })()}
                <span className="text-xs font-bold text-[#f8fafc]">{selectedSpec.name}</span>
                {selectedSpec.researchTrigger && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#164e63] text-[#a5f3fc]">
                    Trigger: {selectedSpec.researchTrigger.type}
                  </span>
                )}
                {selectedSpec.repeatable && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#3b2f10] text-[#fde047]">
                    Repeatable · Completed Lv {repLevels[selectedSpec.id] ?? 0}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#cbd5e1] truncate">{selectedSpec.effectSummary}</p>
              {Object.keys(selectedSpec.cost).length > 0 && (
                <div className="flex items-center gap-2 mt-0.5 flex-wrap text-[10px] text-[#94a3b8]">
                  {Object.entries(selectedSpec.cost).map(([sciId, qty]) => {
                    const sciMeta = getCapytorioItemMeta(sciId);
                    const sciShape =
                      sciMeta.shape ?? resolveCapytorioItemShape(sciMeta.id, sciMeta.category);
                    return (
                      <span key={sciId} className="inline-flex items-center gap-1 font-mono">
                        <CapytorioItemIcon
                          itemId={sciId}
                          shape={sciShape}
                          color={sciMeta.cssColor}
                          size={13}
                        />
                        <span>
                          {sciMeta.shortName}: {qty}
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!selectedDone && !selectedSpec.researchTrigger && selectedPrereqsMet && (
                <button
                  type="button"
                  onClick={() => onSelectTech(selectedSpec.id)}
                  className="h-7 px-2.5 rounded-[2px] bg-[#e58926] hover:bg-[#ef9837] text-[#151618] text-[11px] font-bold cursor-pointer"
                >
                  Research Now
                </button>
              )}
              {!selectedDone && !selectedSpec.researchTrigger && onEnqueueTech && (
                <button
                  type="button"
                  data-testid="capytorio-dag-enqueue-btn"
                  onClick={() => onEnqueueTech(selectedSpec.id)}
                  className="h-7 px-2.5 rounded-[2px] bg-[#1e3a5f] hover:bg-[#254b7a] border border-[#60a5fa] text-[#dbeafe] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Queue</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenPedia(`tech:${selectedSpec.id}`)}
                className="h-7 px-2 rounded-[2px] bg-[#2a2f3a] hover:bg-[#383f4d] border border-[#4b5263] text-[#e2e8f0] text-[11px] flex items-center gap-1 cursor-pointer"
                title="Open in Capypedia"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Pedia</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);
