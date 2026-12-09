import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CapytorioItemShape, CapytorioMachineType } from '../core/CapytorioData';
import { getCanonicalCapytorioIconSvg } from '../icons/CapytorioIconCatalog';
import {
  createLongPressController,
  installPostLongPressWindowGuard,
} from './CapytorioLongPress';

interface CapytorioMachineIconProps {
  machineType: CapytorioMachineType;
  variantItemId?: string;
  color: string;
  size?: number;
  className?: string;
}

export const CapytorioMachineIcon: React.FC<CapytorioMachineIconProps> = React.memo(({
  machineType,
  variantItemId,
  color,
  size = 28,
  className = '',
}) => {
  const icon = useMemo(
    () =>
      getCanonicalCapytorioIconSvg({
        itemId: variantItemId,
        machineType,
        color,
      }),
    [variantItemId, machineType, color]
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox={icon.viewBox}
      fill="none"
      className={className}
      aria-hidden="true"
      // Strictly static internal SVG vector markup from CapytorioIconCatalog (zero user input)
      dangerouslySetInnerHTML={{ __html: icon.innerSvg }}
    />
  );
});

interface CapytorioItemIconProps {
  shape: CapytorioItemShape;
  color: string;
  itemId?: string;
  size?: number;
  className?: string;
}

export const CapytorioItemIcon: React.FC<CapytorioItemIconProps> = React.memo(({
  shape,
  color,
  itemId,
  size = 28,
  className = '',
}) => {
  const icon = useMemo(
    () =>
      getCanonicalCapytorioIconSvg({
        itemId,
        itemShape: shape,
        color,
      }),
    [itemId, shape, color]
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox={icon.viewBox}
      fill="none"
      className={className}
      aria-hidden="true"
      // Strictly static internal SVG vector markup from CapytorioIconCatalog (zero user input)
      dangerouslySetInnerHTML={{ __html: icon.innerSvg }}
    />
  );
});

export interface CapytorioWorldIconProps {
  kind: 'tree' | 'beacon' | 'terrain';
  size?: number;
  className?: string;
}

export const CapytorioWorldIcon: React.FC<CapytorioWorldIconProps> = ({
  kind,
  size = 24,
  className = '',
}) => {
  switch (kind) {
    case 'tree':
      return (
        <svg width={size} height={size} viewBox="2 2 20 20" fill="none" className={className} aria-hidden="true">
          <rect x="10.2" y="14.5" width="3.6" height="6.5" rx="0.8" fill="#7c4a26" stroke="#111317" strokeWidth="1.2" />
          <circle cx="12" cy="10.2" r="6.8" fill="#3da34d" stroke="#111317" strokeWidth="1.4" />
          <circle cx="9.2" cy="9.2" r="1.5" fill="#fb923c" stroke="#111317" strokeWidth="0.9" />
          <circle cx="15" cy="11.2" r="1.5" fill="#fb923c" stroke="#111317" strokeWidth="0.9" />
          <circle cx="12.2" cy="6.6" r="1.3" fill="#facc15" stroke="#111317" strokeWidth="0.9" />
        </svg>
      );
    case 'beacon':
      return (
        <svg width={size} height={size} viewBox="1.5 1.5 21 21" fill="none" className={className} aria-hidden="true">
          <polygon points="6,20 8,16 16,16 18,20" fill="#3a404c" stroke="#111317" strokeWidth="1.3" strokeLinejoin="round" />
          <rect x="10.6" y="7.5" width="2.8" height="9" fill="#9ca3af" stroke="#111317" strokeWidth="1.1" />
          <ellipse cx="12" cy="9.5" rx="4.8" ry="1.6" stroke="#f4b054" strokeWidth="1.4" />
          <polygon points="12,2.5 15.2,6 12,9.2 8.8,6" fill="#38bdf8" stroke="#111317" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      );
    case 'terrain':
    default:
      return (
        <svg width={size} height={size} viewBox="2 2 20 20" fill="none" className={className} aria-hidden="true">
          <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" fill="#4f8b47" stroke="#111317" strokeWidth="1.4" />
          <path d="M8 15.5L9.5 10.5M12 16V9.5M16 15.5L14.5 11" stroke="#86ef92" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M4.5 17H19.5" stroke="#2d5a29" strokeWidth="1.2" />
        </svg>
      );
  }
};

export interface CapytorioSlotTileProps {
  label: string;
  title?: string;
  suppressNativeTitle?: boolean;
  count?: number | string;
  hotkey?: string;
  selected?: boolean;
  dimmed?: boolean;
  accent?: 'none' | 'craftable' | 'missing' | 'amber' | 'machine';
  machineType?: CapytorioMachineType;
  variantItemId?: string;
  itemShape?: CapytorioItemShape;
  color: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onLongPress?: () => void;
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onMouseEnter?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onMouseLeave?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLButtonElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLButtonElement>) => void;
  testId?: string;
  recentSlot?: boolean;
  compact?: boolean;
  mini?: boolean;
  quality?: 'normal' | 'uncommon' | 'rare' | 'epic' | 'legendary';
}

const QUALITY_BADGE_SPECS: Readonly<
  Record<string, { dots: number; color: string; title: string }>
> = {
  uncommon: { dots: 2, color: '#22c55e', title: 'Uncommon' },
  rare: { dots: 3, color: '#38bdf8', title: 'Rare' },
  epic: { dots: 4, color: '#c084fc', title: 'Epic' },
  legendary: { dots: 5, color: '#f59e0b', title: 'Legendary' },
};

function inferQualityFromLabel(label: string, variantItemId?: string): string | null {
  if (variantItemId) {
    const idx = variantItemId.indexOf('@');
    if (idx > 0) {
      const q = variantItemId.slice(idx + 1);
      if (q in QUALITY_BADGE_SPECS) return q;
    }
  }
  if (label.endsWith('(U)') || label.includes('(Uncommon)')) return 'uncommon';
  if (label.endsWith('(R)') || label.includes('(Rare)')) return 'rare';
  if (label.endsWith('(E)') || label.includes('(Epic)')) return 'epic';
  if (label.endsWith('(L)') || label.includes('(Legendary)')) return 'legendary';
  return null;
}

export const CapytorioSlotTile: React.FC<CapytorioSlotTileProps> = React.memo(({
  label,
  title,
  suppressNativeTitle = false,
  count,
  hotkey,
  selected = false,
  dimmed = false,
  accent = 'none',
  machineType,
  variantItemId,
  itemShape = 'crate',
  color,
  onClick,
  onLongPress,
  onContextMenu,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  testId,
  recentSlot = false,
  compact = false,
  mini = false,
  quality,
}) => {
  const [isLongPressing, setIsLongPressing] = useState(false);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;

  const longPressCtrl = useMemo(
    () =>
      createLongPressController({
        onFeedbackChange: (active) => setIsLongPressing(active),
        onInstallPostTriggerGuard: () => installPostLongPressWindowGuard(),
        onTrigger: (pointerType) => {
          if (
            pointerType === 'touch' &&
            typeof navigator !== 'undefined' &&
            typeof navigator.vibrate === 'function'
          ) {
            try {
              navigator.vibrate(18);
            } catch {
              // Ignore vibration restrictions when unsupported
            }
          }
          onLongPressRef.current?.();
        },
      }),
    []
  );

  useEffect(() => {
    return () => {
      longPressCtrl.dispose();
    };
  }, [longPressCtrl]);
  const isSquareCompact = compact || mini;
  const accentBorder = selected
    ? 'bg-[#3c2a14] border-[#e58926] border-t-[#f6be68] border-l-[#f6be68] shadow-[inset_0_0_0_1px_rgba(229,137,38,0.45)]'
    : accent === 'craftable'
      ? 'bg-[#171a18] hover:bg-[#232924] border-[#2e4c30] border-t-[#111316] border-l-[#111316] border-b-[#45b649]'
      : accent === 'missing'
        ? 'bg-[#171517] hover:bg-[#221d1e] border-[#3c2525] border-t-[#111316] border-l-[#111316] border-b-[#9a352c]'
        : accent === 'machine'
          ? 'bg-[#14171d] hover:bg-[#1e242e] border-[#2d3748] border-t-[#111316] border-l-[#111316] border-b-[#607b9d]'
          : 'bg-[#141619] hover:bg-[#23262d] border-[#0c0d10] border-b-[#3c4049] border-r-[#3c4049]';

  const iconSize = mini ? 30 : compact ? 36 : 30;

  return (
    <button
      type="button"
      data-testid={testId}
      data-capytorio-recent-slot={recentSlot ? 'true' : undefined}
      title={suppressNativeTitle ? undefined : title ?? label}
      aria-label={title ?? label}
      onPointerDown={
        onLongPress
          ? (e) => {
              longPressCtrl.onPointerDown({
                pointerId: e.pointerId,
                pointerType: e.pointerType,
                button: e.button,
                clientX: e.clientX,
                clientY: e.clientY,
                altKey: e.altKey,
              });
            }
          : undefined
      }
      onPointerMove={
        onLongPress
          ? (e) => {
              longPressCtrl.onPointerMove({
                pointerId: e.pointerId,
                clientX: e.clientX,
                clientY: e.clientY,
              });
            }
          : undefined
      }
      onPointerUp={
        onLongPress
          ? (e) => {
              longPressCtrl.onPointerEnd({ pointerId: e.pointerId });
            }
          : undefined
      }
      onPointerCancel={
        onLongPress
          ? (e) => {
              longPressCtrl.onPointerEnd({ pointerId: e.pointerId });
            }
          : undefined
      }
      onPointerLeave={
        onLongPress
          ? (e) => {
              longPressCtrl.onPointerEnd({ pointerId: e.pointerId });
            }
          : undefined
      }
      onClick={(e) => {
        if (onLongPress && longPressCtrl.shouldSuppressClick()) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        onClick?.(e);
      }}
      onContextMenu={(e) => {
        if (onLongPress && longPressCtrl.shouldSuppressContextMenu()) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        onContextMenu?.(e);
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      data-long-pressing={isLongPressing ? 'true' : undefined}
      className={`relative select-none [-webkit-touch-callout:none] rounded-[2px] border flex flex-col items-center justify-center shrink-0 transition-colors overflow-hidden ${
        mini
          ? 'w-9 h-9'
          : compact
            ? 'w-11 h-11'
            : 'w-full h-[52px] px-0.5 pt-0.5 pb-0.5 justify-between'
      } ${onClick || onLongPress ? 'cursor-pointer' : 'cursor-default'} ${accentBorder} ${
        isLongPressing ? 'ring-1 ring-[#f4b054] border-[#f4b054]' : ''
      } ${dimmed ? 'opacity-50' : ''}`}
    >
      {hotkey && (
        <span
          className={`z-10 absolute top-0 left-0 px-[2px] rounded-br-[2px] bg-[#111317]/75 font-mono font-bold leading-[1.05] text-[#d0d5df] ${
            mini ? 'text-[8px]' : 'text-[9px]'
          }`}
        >
          {hotkey}
        </span>
      )}

      <div className="flex items-center justify-center pointer-events-none my-auto">
        {machineType ? (
          <CapytorioMachineIcon
            machineType={machineType}
            variantItemId={variantItemId}
            color={color}
            size={iconSize}
          />
        ) : (
          <CapytorioItemIcon shape={itemShape} color={color} itemId={variantItemId} size={iconSize} />
        )}
      </div>

      {!isSquareCompact && (
        <span className="z-10 w-full text-center text-[9px] font-medium leading-none truncate text-[#e4e8f0] drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
          {label}
        </span>
      )}

      {count !== undefined && (
        <span
          className={`z-10 absolute ${
            isSquareCompact ? 'bottom-0 right-0' : 'top-0 right-0'
          } px-[2px] rounded-[1px] bg-[#111317]/80 ${
            mini ? 'text-[8.5px]' : 'text-[9.5px]'
          } font-mono font-bold tabular-nums leading-[1.05] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] ${
            selected
              ? 'text-[#ffe4b5]'
              : accent === 'craftable'
                ? 'text-[#6ee772]'
                : accent === 'missing'
                  ? 'text-[#f2857c]'
                  : 'text-[#f4f6f9]'
          }`}
        >
          {count}
        </span>
      )}

      {(() => {
        const qId = quality && quality !== 'normal' ? quality : inferQualityFromLabel(label, variantItemId);
        const qSpec = qId ? QUALITY_BADGE_SPECS[qId] : undefined;
        if (!qSpec) return null;
        return (
          <span
            aria-label={`${qSpec.title} quality`}
            className="z-10 absolute bottom-[2px] left-[2px] flex items-center gap-[1.5px] px-[2px] py-[1px] rounded-[2px] bg-[#0b0d10]/85 pointer-events-none"
          >
            {Array.from({ length: qSpec.dots }).map((_, idx) => (
              <span
                key={idx}
                className="w-[3.5px] h-[3.5px] rounded-full"
                style={{ backgroundColor: qSpec.color }}
              />
            ))}
          </span>
        );
      })()}

      {isLongPressing && (
        <span
          aria-hidden="true"
          className="capy-long-press-bar pointer-events-none z-20 absolute inset-x-0 bottom-0 h-[3px] bg-[#f4b054] shadow-[0_0_6px_rgba(244,176,84,0.9)]"
        />
      )}
    </button>
  );
});
