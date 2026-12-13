import React from 'react';
import {
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
} from '../core/CapytorioData';
import type { CapytorioUiSnapshot } from '../sim/CapytorioFactoryEngine';
import {
  useCapytorioOptionalSlice,
  type CapytorioUiStore,
} from '../../components/CapytorioUiStore';
import { CapytorioItemIcon, CapytorioMachineIcon } from './CapytorioSlotIcon';
import {
  CAPYTORIO_PANEL_FRAME,
  hexToCss,
  type CapytorioSlotTooltipData,
} from './CapytorioTooltip';

const EMPTY_CRAFT_QUEUE: CapytorioUiSnapshot['craftingQueue'] = [];

function isCraftingQueueEqual(
  a: CapytorioUiSnapshot['craftingQueue'],
  b: CapytorioUiSnapshot['craftingQueue']
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;
  const limit = Math.min(8, a.length);
  for (let i = 0; i < limit; i++) {
    const qa = a[i];
    const qb = b[i];
    if (
      qa.uid !== qb.uid ||
      qa.remainingCount !== qb.remainingCount ||
      qa.resultId !== qb.resultId ||
      qa.isIntermediate !== qb.isIntermediate
    ) {
      return false;
    }
    if (i === 0 && Math.round(qa.progress * 100) !== Math.round(qb.progress * 100)) {
      return false;
    }
  }
  return true;
}

export interface CapytorioCraftingQueueStripProps {
  capytorioUiStore?: CapytorioUiStore | null;
  snap?: CapytorioUiSnapshot | null;
  onCancelCraftQueueItem: (uid: number) => void;
  showSlotTooltip: (el: HTMLElement, data: CapytorioSlotTooltipData) => void;
  hideSlotTooltip: () => void;
}

export const CapytorioCraftingQueueStrip: React.FC<CapytorioCraftingQueueStripProps> = React.memo(
  ({ capytorioUiStore, snap = null, onCancelCraftQueueItem, showSlotTooltip, hideSlotTooltip }) => {
    const craftingQueue = useCapytorioOptionalSlice(
      capytorioUiStore,
      snap,
      (s) => s?.craftingQueue ?? EMPTY_CRAFT_QUEUE,
      isCraftingQueueEqual
    );

    if (craftingQueue.length === 0) return null;

    return (
      <div
        data-testid="capytorio-craft-queue"
        aria-label="Hand-Crafting Queue"
        className="fixed bottom-[calc(86px+var(--sab))] left-[calc(0.5rem+var(--sal))] z-30 pointer-events-auto max-w-[calc(100vw-64px)]"
      >
        <div
          className={`${CAPYTORIO_PANEL_FRAME} p-1 flex items-center gap-1 overflow-x-auto no-scrollbar`}
        >
          {craftingQueue.slice(0, 8).map((q, idx) => {
            const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[q.resultId];
            const meta = getCapytorioItemMeta(q.resultId);
            const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
            const color = placeable?.tintHex
              ? hexToCss(placeable.tintHex)
              : meta.cssColor ?? '#f4b054';
            const pct = idx === 0 ? Math.max(0, Math.min(100, Math.round(q.progress * 100))) : 0;
            const queueSubtitle =
              idx === 0
                ? `Crafting · ${pct}%`
                : q.isIntermediate
                  ? 'Auto-Intermediate'
                  : 'Queued';
            return (
              <button
                key={q.uid}
                type="button"
                data-testid={`capytorio-craft-queue-item-${q.resultId}`}
                onClick={() => {
                  hideSlotTooltip();
                  onCancelCraftQueueItem(q.uid);
                }}
                onMouseEnter={(e) =>
                  showSlotTooltip(e.currentTarget, {
                    title: `${q.resultName} ×${q.remainingCount}`,
                    subtitle: queueSubtitle,
                    color,
                    machineType: placeable?.baseType,
                    variantItemId: placeable ? q.resultId : undefined,
                    itemShape: !placeable ? shape : undefined,
                    hint: 'Click to cancel & refund ingredients',
                  })
                }
                onMouseLeave={hideSlotTooltip}
                onFocus={(e) =>
                  showSlotTooltip(e.currentTarget, {
                    title: `${q.resultName} ×${q.remainingCount}`,
                    subtitle: queueSubtitle,
                    color,
                    machineType: placeable?.baseType,
                    variantItemId: placeable ? q.resultId : undefined,
                    itemShape: !placeable ? shape : undefined,
                    hint: 'Click to cancel & refund ingredients',
                  })
                }
                onBlur={hideSlotTooltip}
                aria-label={`${q.resultName} ×${q.remainingCount}${q.isIntermediate ? ' (Auto-Intermediate)' : ''} — Click to cancel & refund`}
                className={`relative w-9 h-9 rounded-[2px] border flex items-center justify-center shrink-0 cursor-pointer overflow-hidden ${
                  idx === 0
                    ? 'bg-[#2a2419] border-[#e58926]'
                    : q.isIntermediate
                      ? 'bg-[#171e26] border-[#38bdf8]/65 hover:border-[#ef4444]'
                      : 'bg-[#171a1f] border-[#4a4f5b] hover:border-[#ef4444]'
                }`}
              >
                {idx === 0 && (
                  <div
                    className="absolute bottom-0 left-0 right-0 bg-[#45b649]/35 pointer-events-none"
                    style={{ height: `${pct}%` }}
                  />
                )}
                <div className="relative z-10 pointer-events-none">
                  {placeable ? (
                    <CapytorioMachineIcon
                      machineType={placeable.baseType}
                      variantItemId={q.resultId}
                      color={color}
                      size={28}
                    />
                  ) : (
                    <CapytorioItemIcon itemId={q.resultId} shape={shape} color={color} size={28} />
                  )}
                </div>
                <span className="z-20 absolute bottom-0 right-0 px-[2px] bg-[#111317]/85 font-mono tabular-nums font-bold text-[8.5px] leading-[1.05] text-[#f4f6f9]">
                  {q.remainingCount}
                </span>
              </button>
            );
          })}
          {craftingQueue.length > 8 && (
            <span className="px-1 font-mono tabular-nums text-[9px] text-[#9aa0ac]">
              +{craftingQueue.length - 8}
            </span>
          )}
        </div>
      </div>
    );
  }
);
