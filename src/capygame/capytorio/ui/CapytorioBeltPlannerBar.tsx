import React, { useEffect, useRef } from 'react';
import {
  ArrowLeftRight,
  ArrowUpCircle,
  Check,
  Ghost,
  Globe,
  HelpCircle,
  Lasso,
  Link2,
  RotateCcw,
  RotateCw,
  Route,
  Scan,
  Scissors,
  Sparkles,
  SquareDashed,
  Wrench,
  X,
} from 'lucide-react';
import type {
  BeltPlannerMode,
  BeltPlannerTierMode,
  BeltPlannerUiSnapshot,
} from '../belt/CapytorioBeltPlannerContracts';
import type { CapytorioSelectionShape } from '../sim/CapytorioFactoryEngine';
import {
  CAPYTORIO_BELT_TIER_SPECS,
  resolveBeltTierSpecById,
} from '../core/CapytorioBeltTiers';

export interface CapytorioBeltPlannerBarProps {
  beltPlanner: BeltPlannerUiSnapshot;
  selectionShape: CapytorioSelectionShape;
  onSetMode: (mode: BeltPlannerMode) => void;
  onSetSelectionShape: (shape: CapytorioSelectionShape) => void;
  onSetOptions: (patch: {
    tierMode?: BeltPlannerTierMode;
    replaceExisting?: boolean;
    ghostMode?: boolean;
    chainMode?: boolean;
    fixBroken?: boolean;
    removeUnused?: boolean;
    keepBeltsWithItems?: boolean;
    pruneDeadEndSpurs?: boolean;
  }) => void;
  onCycleElbow: () => void;
  onSwapEndpoints: () => void;
  onResetStart?: () => void;
  onSuggestOptimal: () => void;
  onUpgradeNetworkTier?: () => void;
  onScanVisibleScreen?: () => void;
  onScanSurface?: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onOpenHelp?: () => void;
}

const TIER_SHORT_CODES: readonly string[] = ['Y', 'R', 'B', 'G'];
const TIER_COLOR_NAMES: readonly string[] = ['Yellow', 'Red', 'Blue', 'Green'];
const TIER_OPTIONS: ReadonlyArray<{ id: BeltPlannerTierMode; label: string; title: string }> = [
  { id: 'auto', label: 'Auto', title: 'Match existing belt tier or highest in pocket' },
  ...CAPYTORIO_BELT_TIER_SPECS.map((spec) => ({
    id: spec.beltToolId,
    label: TIER_SHORT_CODES[spec.tierIndex],
    title: `${TIER_COLOR_NAMES[spec.tierIndex]} ${spec.tierIndex === 0 ? 'Transport' : `${spec.displayName} transport`} belt (${spec.itemsPerSec}/s, span ${spec.maxCenterSpan})`,
  })),
];

function formatTierShortLabel(tier: Exclude<BeltPlannerTierMode, 'auto'>): string {
  return resolveBeltTierSpecById(tier).shortLabel;
}

export const CapytorioBeltPlannerBar: React.FC<CapytorioBeltPlannerBarProps> = ({
  beltPlanner,
  selectionShape,
  onSetMode,
  onSetSelectionShape,
  onSetOptions,
  onCycleElbow,
  onSwapEndpoints,
  onResetStart,
  onSuggestOptimal,
  onUpgradeNetworkTier,
  onScanVisibleScreen,
  onScanSurface,
  onConfirm,
  onCancel,
  onOpenHelp,
}) => {
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  // Roving-tabindex fallback when native `focusgroup` is not supported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button[type="button"]'));

    const init = () => {
      const items = getItems();
      items.forEach((b, idx) => {
        b.tabIndex = idx === 0 ? 0 : -1;
      });
    };
    init();

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      const items = getItems();
      if (target && items.includes(target as HTMLButtonElement)) {
        items.forEach((b) => {
          b.tabIndex = b === target ? 0 : -1;
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') {
        return;
      }
      const items = getItems();
      if (items.length === 0) return;
      const curIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (curIdx < 0) return;
      let nextIdx = curIdx;
      if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % items.length;
      else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + items.length) % items.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = items.length - 1;
      e.preventDefault();
      items.forEach((b, i) => {
        b.tabIndex = i === nextIdx ? 0 : -1;
      });
      items[nextIdx].focus();
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [
    beltPlanner.mode,
    beltPlanner.hasStartSnap,
    beltPlanner.hasRoutePreview,
    beltPlanner.hasCleanupPreview,
    beltPlanner.upgradeableNetworkCount,
  ]);

  if (beltPlanner.mode === 'off') return null;

  const isRoute = beltPlanner.mode === 'route';
  const isOptimize = beltPlanner.mode === 'optimize';
  const isCleanup = beltPlanner.mode === 'cleanup';

  const canApplyRoute =
    (isRoute || isOptimize) &&
    beltPlanner.hasRoutePreview &&
    beltPlanner.routePreviewValid &&
    beltPlanner.routePieceCount > 0;

  const cleanupActionable =
    beltPlanner.cleanupSummary
      ? beltPlanner.cleanupSummary.actionableFixes + beltPlanner.cleanupSummary.actionableRemovals
      : 0;
  const canApplyCleanup = isCleanup && beltPlanner.hasCleanupPreview && cleanupActionable > 0;
  const canApply = canApplyRoute || canApplyCleanup;

  // Compact human-readable status message for both sighted players and screen readers
  let statusText = '';
  let statusTone = 'text-[#93c5fd]';

  if (isRoute) {
    if (!beltPlanner.hasStartSnap) {
      statusText = 'Tap Start or drag Start -> End on any tile, belt, or machine';
    } else if (!beltPlanner.hasRoutePreview) {
      statusText = `Start: ${beltPlanner.startLabel ?? 'Selected'} — tap or drag to End goal`;
    } else if (!beltPlanner.routePreviewValid) {
      statusText = beltPlanner.routePreviewReason ?? 'No valid belt path found';
      statusTone = 'text-[#fca5a5]';
    } else {
      const parts: string[] = [`${beltPlanner.routePieceCount} pcs`];
      if (beltPlanner.routeTunnelCount > 0) parts.push(`${beltPlanner.routeTunnelCount} UG`);
      if (beltPlanner.routeRemoveCount > 0) parts.push(`replace ${beltPlanner.routeRemoveCount}`);
      if (beltPlanner.routeSavingsTiles > 0) parts.push(`-${beltPlanner.routeSavingsTiles} tiles`);
      if (beltPlanner.routeSavingsTurns > 0) parts.push(`-${beltPlanner.routeSavingsTurns} turns`);
      if (beltPlanner.routePreviewIsGhost) {
        if (beltPlanner.routeMissingBelts > 0 || beltPlanner.routeMissingUndergrounds > 0) {
          parts.push(
            `short ${beltPlanner.routeMissingBelts}b/${beltPlanner.routeMissingUndergrounds}ug (bots)`
          );
          statusTone = 'text-[#fde68a]';
        } else {
          parts.push('Ghost');
          statusTone = 'text-[#93c5fd]';
        }
      } else if (beltPlanner.routePreviewLocked) {
        parts.push('tap elsewhere to move End');
        statusTone = 'text-[#86efac]';
      }
      statusText = parts.join(' · ');
    }
  } else if (isOptimize) {
    if (beltPlanner.hasRoutePreview && beltPlanner.routePreviewValid) {
      const parts: string[] = [`${beltPlanner.routePieceCount} ghosts`];
      if (beltPlanner.routeSavingsTiles > 0) parts.push(`-${beltPlanner.routeSavingsTiles} tiles`);
      if (beltPlanner.routeSavingsTurns > 0) parts.push(`-${beltPlanner.routeSavingsTurns} turns`);
      if (beltPlanner.routeFixedBrokenCount > 0) {
        parts.push(`${beltPlanner.routeFixedBrokenCount} broken fixed`);
      }
      statusText = parts.join(' · ');
      statusTone = 'text-[#86efac]';
    } else if (beltPlanner.optimizeStatus === 'clean') {
      statusText = `Optimal · 0 issues across ${beltPlanner.activeNetworkBeltCount} belt${beltPlanner.activeNetworkBeltCount === 1 ? '' : 's'}`;
      statusTone = 'text-[#86efac]';
    } else {
      statusText = 'Tap any belt to inspect & suggest cleaner optimal ghosts';
      statusTone = 'text-[#cbd5e1]';
    }
  } else if (isCleanup) {
    if (beltPlanner.hasCleanupPreview && beltPlanner.cleanupSummary) {
      const s = beltPlanner.cleanupSummary;
      const parts: string[] = [
        `Fix ${s.actionableFixes}/${s.totalBroken} broken`,
        `Remove ${s.actionableRemovals}/${s.totalUnused} unused`,
      ];
      if (s.protectedWithItems > 0) {
        parts.push(`${s.protectedWithItems} w/ items kept`);
      }
      statusText = parts.join(' · ');
      statusTone = cleanupActionable > 0 ? 'text-[#fde68a]' : 'text-[#86efac]';
    } else {
      statusText = `Drag ${selectionShape === 'lasso' ? 'Lasso' : 'Box'}, or tap Screen / Surface to scan belts`;
      statusTone = 'text-[#cbd5e1]';
    }
  }

  const baseBtn =
    'min-h-[26px] min-w-[26px] px-2 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#f4b054]';
  const idleBtn =
    'bg-[#2b2e37] hover:bg-[#383d4a] border border-[#4a4f5c] text-[#dbe2ee] aria-[pressed=true]:bg-[#2563eb] aria-[pressed=true]:border-[#93c5fd] aria-[pressed=true]:text-white';
  const modeActiveBtn =
    'bg-[#2563eb] hover:bg-[#3b82f6] border border-[#93c5fd] text-white font-bold';

  return (
    <div
      data-testid="capytorio-belt-planner-bar"
      className="pointer-events-auto flex flex-col items-center gap-1 max-w-[96vw]"
    >
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Intelligent Belt Planner"
        {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
        className="flex flex-wrap items-center justify-center gap-1 px-2 py-1 rounded-[3px] bg-[#161920]/95 border border-[#4b5563] shadow-[0_6px_18px_rgba(0,0,0,0.65)] backdrop-blur-sm"
      >
        {/* Mode Switcher */}
        <div role="group" aria-label="Belt Planner Modes" className="flex items-center gap-1">
          <button
            type="button"
            data-testid="capytorio-belt-mode-route"
            aria-pressed={isRoute}
            onClick={() => onSetMode('route')}
            title="Route Start to End (with smart snapping, drag preview, undergrounds, and optional replace)"
            className={`${baseBtn} ${isRoute ? modeActiveBtn : idleBtn}`}
          >
            <Route className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Route</span>
          </button>
          <button
            type="button"
            data-testid="capytorio-belt-mode-optimize"
            aria-pressed={isOptimize}
            onClick={() => {
              onSetMode('optimize');
              onSuggestOptimal();
            }}
            title="Suggest optional optimal ghosts or upgrade network belt tier"
            className={`${baseBtn} ${isOptimize ? modeActiveBtn : idleBtn}`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Optimize</span>
          </button>
          <button
            type="button"
            data-testid="capytorio-belt-mode-cleanup"
            aria-pressed={isCleanup}
            onClick={() => onSetMode('cleanup')}
            title="Scan an area, screen, or surface to fix misoriented belts and remove unused belts"
            className={`${baseBtn} ${isCleanup ? modeActiveBtn : idleBtn}`}
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Cleanup / Fix</span>
          </button>
        </div>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-4 border-l border-[#3f4552] mx-0.5 shrink-0"
        />

        {/* Mode-specific controls */}
        {(isRoute || isOptimize) && (
          <div role="group" aria-label="Belt Route Options" className="flex flex-wrap items-center gap-1">
            {/* Belt tier selector */}
            <div role="group" aria-label="Belt Tier" className="flex items-center gap-0.5">
              {TIER_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`capytorio-belt-tier-${t.id}`}
                  aria-pressed={beltPlanner.tierMode === t.id}
                  onClick={() => onSetOptions({ tierMode: t.id })}
                  title={t.title}
                  className={`${baseBtn} px-1.5 font-mono text-[9.5px] ${
                    beltPlanner.tierMode === t.id
                      ? 'bg-[#b45309] border border-[#fbbf24] text-[#fef3c7]'
                      : idleBtn
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {isRoute && (
              <>
                <button
                  type="button"
                  data-testid="capytorio-belt-replace-toggle"
                  aria-pressed={beltPlanner.replaceExisting}
                  onClick={() =>
                    onSetOptions({ replaceExisting: !beltPlanner.replaceExisting })
                  }
                  title="Intelligently replace existing belts along the Start-to-End section (100% refunded)"
                  className={`${baseBtn} ${
                    beltPlanner.replaceExisting
                      ? 'bg-[#065f46] border border-[#34d399] text-[#d1fae5]'
                      : idleBtn
                  }`}
                >
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  data-testid="capytorio-belt-chain-toggle"
                  aria-pressed={beltPlanner.chainMode}
                  onClick={() => onSetOptions({ chainMode: !beltPlanner.chainMode })}
                  title="Chain mode: after Apply, automatically continue the next belt segment from the End tile"
                  className={`${baseBtn} ${
                    beltPlanner.chainMode
                      ? 'bg-[#0e7490] border border-[#38bdf8] text-[#e0f2fe]'
                      : idleBtn
                  }`}
                >
                  <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Chain</span>
                </button>
                <button
                  type="button"
                  data-testid="capytorio-belt-elbow-btn"
                  onClick={onCycleElbow}
                  title="Cycle route elbow preference (Auto / X-first / Z-first) [R]"
                  className={`${baseBtn} ${idleBtn}`}
                >
                  <RotateCw className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="font-mono uppercase">{beltPlanner.elbowBias}</span>
                </button>
                {beltPlanner.hasStartSnap && beltPlanner.endLabel && (
                  <button
                    type="button"
                    data-testid="capytorio-belt-swap-btn"
                    onClick={onSwapEndpoints}
                    title="Reverse belt flow (swap Start and End goals)"
                    aria-label="Swap Start and End"
                    className={`${baseBtn} ${idleBtn}`}
                  >
                    <ArrowLeftRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </button>
                )}
                {beltPlanner.hasStartSnap && onResetStart && (
                  <button
                    type="button"
                    data-testid="capytorio-belt-reset-start-btn"
                    onClick={onResetStart}
                    title="Reset Start anchor so your next tap picks a fresh Start tile"
                    className={`${baseBtn} ${idleBtn}`}
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </>
            )}

            {isOptimize && (
              <>
                {beltPlanner.optimizeStatus === 'clean' && (
                  <span
                    data-testid="capytorio-belt-optimize-clean-badge"
                    className="min-h-[26px] px-2 rounded-[2px] text-[10px] font-bold flex items-center gap-1 bg-[#064e3b] border border-[#34d399] text-[#a7f3d0] whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Optimal · 0 issues</span>
                  </span>
                )}
                {onUpgradeNetworkTier &&
                  beltPlanner.upgradeableNetworkCount > 0 &&
                  beltPlanner.upgradeTargetTier && (
                    <button
                      type="button"
                      data-testid="capytorio-belt-upgrade-tier-btn"
                      onClick={onUpgradeNetworkTier}
                      title={`Upgrade ${beltPlanner.upgradeableNetworkCount} belt/tunnel/splitter piece${beltPlanner.upgradeableNetworkCount === 1 ? '' : 's'} in this network to ${formatTierShortLabel(beltPlanner.upgradeTargetTier)} (100% refunded, single Ctrl+Z Undo)`}
                      className={`${baseBtn} bg-[#92400e] hover:bg-[#b45309] border border-[#fbbf24] text-[#fef3c7]`}
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Upgrade {beltPlanner.upgradeableNetworkCount} -&gt;{' '}
                        {formatTierShortLabel(beltPlanner.upgradeTargetTier)}
                      </span>
                    </button>
                  )}
              </>
            )}

            <button
              type="button"
              data-testid="capytorio-belt-ghost-toggle"
              aria-pressed={beltPlanner.ghostMode}
              onClick={() => onSetOptions({ ghostMode: !beltPlanner.ghostMode })}
              title="Ghost Mode: place visible construction ghosts for Worker Bees instead of immediate build [Shift]"
              className={`${baseBtn} ${
                beltPlanner.ghostMode
                  ? 'bg-[#1d4ed8] border border-[#60a5fa] text-[#dbeafe]'
                  : idleBtn
              }`}
            >
              <Ghost className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Ghost</span>
            </button>
          </div>
        )}

        {isCleanup && (
          <div role="group" aria-label="Area Cleanup Options" className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="capytorio-belt-cleanup-box"
              aria-pressed={selectionShape === 'box'}
              onClick={() => onSetSelectionShape('box')}
              title="Box area select"
              className={`${baseBtn} ${selectionShape === 'box' ? modeActiveBtn : idleBtn}`}
            >
              <SquareDashed className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Box</span>
            </button>
            <button
              type="button"
              data-testid="capytorio-belt-cleanup-lasso"
              aria-pressed={selectionShape === 'lasso'}
              onClick={() => onSetSelectionShape('lasso')}
              title="Freehand lasso area select"
              className={`${baseBtn} ${selectionShape === 'lasso' ? modeActiveBtn : idleBtn}`}
            >
              <Lasso className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Lasso</span>
            </button>

            {onScanVisibleScreen && (
              <button
                type="button"
                data-testid="capytorio-belt-cleanup-scan-screen-btn"
                onClick={onScanVisibleScreen}
                title="1-tap scan all belts currently visible on screen"
                className={`${baseBtn} bg-[#1e3a5f] hover:bg-[#1d4ed8] border border-[#60a5fa] text-[#dbeafe]`}
              >
                <Scan className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Screen</span>
              </button>
            )}
            {onScanSurface && (
              <button
                type="button"
                data-testid="capytorio-belt-cleanup-scan-surface-btn"
                onClick={onScanSurface}
                title="1-tap scan every belt on the entire surface"
                className={`${baseBtn} bg-[#1e3a5f] hover:bg-[#1d4ed8] border border-[#60a5fa] text-[#dbeafe]`}
              >
                <Globe className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Surface</span>
              </button>
            )}

            <span
              role="separator"
              aria-orientation="vertical"
              className="h-4 border-l border-[#3f4552] mx-0.5 shrink-0"
            />

            <button
              type="button"
              data-testid="capytorio-belt-cleanup-fix-toggle"
              aria-pressed={beltPlanner.cleanupFixBroken}
              onClick={() =>
                onSetOptions({ fixBroken: !beltPlanner.cleanupFixBroken })
              }
              title="Auto-rotate misoriented belts, broken turns, reversed lines, and unpaired tunnels"
              className={`${baseBtn} ${
                beltPlanner.cleanupFixBroken
                  ? 'bg-[#92400e] border border-[#fbbf24] text-[#fef3c7]'
                  : idleBtn
              }`}
            >
              <span>Fix Broken</span>
            </button>
            <button
              type="button"
              data-testid="capytorio-belt-cleanup-unused-toggle"
              aria-pressed={beltPlanner.cleanupRemoveUnused}
              onClick={() =>
                onSetOptions({ removeUnused: !beltPlanner.cleanupRemoveUnused })
              }
              title="Remove unused disconnected belt clusters (100% refunded)"
              className={`${baseBtn} ${
                beltPlanner.cleanupRemoveUnused
                  ? 'bg-[#991b1b] border border-[#f87171] text-[#fee2e2]'
                  : idleBtn
              }`}
            >
              <span>Remove Unused</span>
            </button>
            <button
              type="button"
              data-testid="capytorio-belt-cleanup-spurs-toggle"
              aria-pressed={beltPlanner.cleanupPruneSpurs}
              onClick={() =>
                onSetOptions({ pruneDeadEndSpurs: !beltPlanner.cleanupPruneSpurs })
              }
              title="Also prune empty dead-end belt stubs attached to live lines (respects Keep w/ Items)"
              className={`${baseBtn} ${
                beltPlanner.cleanupPruneSpurs
                  ? 'bg-[#991b1b] border border-[#fca5a5] text-[#fee2e2]'
                  : idleBtn
              }`}
            >
              <Scissors className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Spurs</span>
            </button>
            <button
              type="button"
              data-testid="capytorio-belt-cleanup-keep-items-toggle"
              aria-pressed={beltPlanner.cleanupKeepBeltsWithItems}
              onClick={() =>
                onSetOptions({
                  keepBeltsWithItems: !beltPlanner.cleanupKeepBeltsWithItems,
                })
              }
              title="Safety guard: keep disconnected belts & spurs that still hold items"
              className={`${baseBtn} ${
                beltPlanner.cleanupKeepBeltsWithItems
                  ? 'bg-[#065f46] border border-[#34d399] text-[#d1fae5]'
                  : idleBtn
              }`}
            >
              <span>Keep w/ Items</span>
            </button>
          </div>
        )}

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-4 border-l border-[#3f4552] mx-0.5 shrink-0"
        />

        {/* Primary Commit / Cancel Actions */}
        <div role="group" aria-label="Apply or Cancel" className="flex items-center gap-1">
          <button
            type="button"
            data-testid="capytorio-belt-apply-btn"
            aria-disabled={!canApply}
            onClick={() => {
              if (!canApply) return;
              onConfirm();
            }}
            title={canApply ? 'Apply planned belt changes [Enter]' : 'Select a valid belt preview first'}
            className={`${baseBtn} ${
              canApply
                ? beltPlanner.routePreviewIsGhost && (isRoute || isOptimize)
                  ? 'bg-[#1d4ed8] hover:bg-[#2563eb] border border-[#93c5fd] text-white font-bold'
                  : 'bg-[#15803d] hover:bg-[#16a34a] border border-[#4ade80] text-white font-bold'
                : 'bg-[#1f242d] border border-[#374151] text-[#64748b] cursor-not-allowed'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isCleanup
                ? 'Apply [Enter]'
                : beltPlanner.routePreviewIsGhost
                  ? 'Place Ghosts [Enter]'
                  : 'Apply [Enter]'}
            </span>
          </button>

          <button
            type="button"
            data-testid="capytorio-belt-cancel-btn"
            onClick={onCancel}
            title="Clear preview or exit Belt Planner [Esc]"
            aria-label="Cancel Belt Planner"
            className={`${baseBtn} bg-[#2b2e37] hover:bg-[#3f2328] border border-[#525866] hover:border-[#f87171] text-[#e2e8f0]`}
          >
            <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>

          {onOpenHelp && (
            <button
              type="button"
              data-testid="capytorio-belt-help-btn"
              onClick={onOpenHelp}
              title="Open Intelligent Belt Planner guide in Capypedia"
              aria-label="Belt Planner Help"
              className={`${baseBtn} bg-[#2b2e37] hover:bg-[#1e3a5f] border border-[#525866] hover:border-[#60a5fa] text-[#93c5fd]`}
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Live status readout outside role="toolbar" for accessible feedback */}
      <p
        role="status"
        data-testid="capytorio-belt-planner-status"
        className={`px-2.5 py-0.5 rounded-[2px] bg-[#0f1218]/90 border border-[#334155]/80 font-mono text-[10px] leading-tight ${statusTone}`}
      >
        {statusText}
      </p>
    </div>
  );
};
