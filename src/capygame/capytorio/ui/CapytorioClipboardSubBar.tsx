import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ClipboardPaste,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Hammer,
  Move,
  Package,
  RotateCcw,
  Route,
  Scissors,
  Trash2,
  Trees,
  Undo2,
  X,
} from 'lucide-react';
import type { BeltPlannerMode } from '../belt/CapytorioBeltPlannerContracts';
import type {
  CapytorioClipboardToolState,
  CapytorioDeconstructFilters,
  CapytorioSelectionShape,
  CapytorioUiSnapshot,
} from '../sim/CapytorioFactoryEngine';
import {
  useCapytorioOptionalSlice,
  type CapytorioUiStore,
} from '../../components/CapytorioUiStore';
import {
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_PANEL_FRAME,
} from './CapytorioTooltip';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface ClipboardSubBarSlice {
  clipboard: CapytorioUiSnapshot['clipboard'];
  beltPlannerMode: BeltPlannerMode | null;
}

export function isClipboardSliceEqual(
  a: ClipboardSubBarSlice | null,
  b: ClipboardSubBarSlice | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.beltPlannerMode !== b.beltPlannerMode) return false;
  const ca = a.clipboard;
  const cb = b.clipboard;
  if (ca === cb) return true;
  const pa = ca.pasteAnchor;
  const pb = cb.pasteAnchor;
  const pasteAnchorEqual =
    pa === pb || (pa !== null && pb !== null && pa.gx === pb.gx && pa.gz === pb.gz);
  const fa = ca.deconstructFilters;
  const fb = cb.deconstructFilters;
  const filtersEqual =
    fa === fb ||
    (fa.buildings === fb.buildings &&
      fa.trees === fb.trees &&
      fa.groundItems === fb.groundItems);
  return (
    ca.toolState === cb.toolState &&
    ca.selectionShape === cb.selectionShape &&
    ca.canUndoCut === cb.canUndoCut &&
    ca.hasRememberedSelection === cb.hasRememberedSelection &&
    ca.count === cb.count &&
    ca.libraryCount === cb.libraryCount &&
    ca.previewCount === cb.previewCount &&
    pasteAnchorEqual &&
    filtersEqual
  );
}

export interface CapytorioClipboardSubBarProps {
  capytorioUiStore?: CapytorioUiStore | null;
  snap?: CapytorioUiSnapshot | null;
  visible: boolean;
  clipboardMoveMode?: boolean;
  onToggleClipboardMoveMode?: () => void;
  onSetClipboardMode: (
    mode: CapytorioClipboardToolState,
    shape?: CapytorioSelectionShape
  ) => void;
  onSetDeconstructFilters?: (patch: Partial<CapytorioDeconstructFilters>) => void;
  onClearClipboard: () => void;
  onPlaceBlueprint: () => void;
  onFlipBlueprintH: () => void;
  onFlipBlueprintV: () => void;
  onRotateDir: (ccw?: boolean) => void;
  onUndoCut: () => void;
  onActivateLastBlueprint: () => void;
  onSetBeltPlannerMode?: (mode: BeltPlannerMode) => void;
  onOpenBlueprintLibrary: () => void;
}

export const CapytorioClipboardSubBar: React.FC<CapytorioClipboardSubBarProps> = React.memo(
  ({
    capytorioUiStore,
    snap: fallbackSnap = null,
    visible,
    clipboardMoveMode = false,
    onToggleClipboardMoveMode,
    onSetClipboardMode,
    onSetDeconstructFilters,
    onClearClipboard,
    onPlaceBlueprint,
    onFlipBlueprintH,
    onFlipBlueprintV,
    onRotateDir,
    onUndoCut,
    onActivateLastBlueprint,
    onSetBeltPlannerMode,
    onOpenBlueprintLibrary,
  }) => {
    const slice = useCapytorioOptionalSlice(
      capytorioUiStore,
      fallbackSnap,
      (s): ClipboardSubBarSlice | null =>
        s ? { clipboard: s.clipboard, beltPlannerMode: s.beltPlanner?.mode ?? null } : null,
      isClipboardSliceEqual
    );

    const clipboardRowRef = useRef<HTMLDivElement | null>(null);
    const clipboardFullWidthRef = useRef<number>(0);
    const clipboardPrevSigRef = useRef<string>('');
    const [clipboardIconOnly, setClipboardIconOnly] = useState(false);
    const [viewportWidth, setViewportWidth] = useState<number>(() =>
      typeof window !== 'undefined' ? window.innerWidth : 1024
    );

    const clip = slice?.clipboard ?? null;
    const isClipboardActive = Boolean(clip && clip.toolState !== 'off');
    const clipboardLayoutSig = clip
      ? `${clip.toolState}|${clip.canUndoCut ? 1 : 0}|${clip.hasRememberedSelection ? 1 : 0}|${clip.count}|${clip.libraryCount}|${clip.previewCount}|${onToggleClipboardMoveMode ? 1 : 0}`
      : '';

    useEffect(() => {
      if (!isClipboardActive || typeof window === 'undefined') return;
      const onResize = () => setViewportWidth(window.innerWidth);
      onResize();
      window.addEventListener('resize', onResize, { passive: true });
      return () => window.removeEventListener('resize', onResize);
    }, [isClipboardActive]);

    useIsomorphicLayoutEffect(() => {
      if (!visible || !isClipboardActive) {
        clipboardFullWidthRef.current = 0;
        clipboardPrevSigRef.current = '';
        if (clipboardIconOnly) setClipboardIconOnly(false);
        return;
      }
      if (clipboardPrevSigRef.current !== clipboardLayoutSig) {
        clipboardPrevSigRef.current = clipboardLayoutSig;
        clipboardFullWidthRef.current = 0;
        if (clipboardIconOnly) {
          setClipboardIconOnly(false);
          return;
        }
      }
      const row = clipboardRowRef.current;
      if (!row) return;
      if (!clipboardIconOnly) {
        const fullNeeded = row.scrollWidth + 44;
        clipboardFullWidthRef.current = fullNeeded;
        if (row.scrollWidth > row.clientWidth + 1) {
          setClipboardIconOnly(true);
        }
      } else if (
        clipboardFullWidthRef.current > 0 &&
        viewportWidth - 62 >= clipboardFullWidthRef.current
      ) {
        setClipboardIconOnly(false);
      }
    }, [visible, isClipboardActive, clipboardLayoutSig, clipboardIconOnly, viewportWidth]);

    if (!visible || !isClipboardActive || !clip) return null;

    const snap = { beltPlanner: slice?.beltPlannerMode ? { mode: slice.beltPlannerMode } : undefined };
    const setDrawerTab = (tab: string) => {
      if (tab === 'blueprints') onOpenBlueprintLibrary();
    };

    return (
        <div
          data-testid="capytorio-clipboard-bar"
          data-compact={clipboardIconOnly ? 'icons' : 'labels'}
          aria-label="Cut Copy Paste Blueprint Controls"
          className="fixed bottom-[calc(86px+var(--sab))] left-[calc(0.5rem+var(--sal))] sm:left-1/2 sm:-translate-x-1/2 z-30 pointer-events-auto max-w-[calc(100vw-58px)] text-[#e6e8ec]"
        >
          <div
            className={`${CAPYTORIO_PANEL_FRAME} ${
              clipboardIconOnly ? 'px-1 py-1 gap-0.5' : 'px-1.5 py-1 gap-1'
            } flex items-center`}
          >
            <div
              ref={clipboardRowRef}
              className={`flex items-center ${
                clipboardIconOnly ? 'gap-0.5' : 'gap-1'
              } overflow-x-auto no-scrollbar min-w-0`}
            >
              {clip.toolState === 'paste' ? (
                <>
                  {/* Primary Place button right up front for positioning + stamping */}
                  <button
                    type="button"
                    data-testid="capytorio-clip-place-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onPlaceBlueprint();
                    }}
                    title={
                      clip.pasteAnchor
                        ? `Place ${clip.count} building${clip.count === 1 ? '' : 's'} at (${clip.pasteAnchor.gx}, ${clip.pasteAnchor.gz}) [Enter]`
                        : `Place ${clip.count} building${clip.count === 1 ? '' : 's'} at ghost position [Enter]`
                    }
                    aria-label={`Place (${clip.count})`}
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2.5'
                    } rounded-[2px] text-[10px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap bg-[#2d7a36] hover:bg-[#379442] border border-[#6be678] border-b-[#153e1a] border-r-[#153e1a] text-[#f0fdf4] shrink-0`}
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Place ({clip.count})</span>}
                  </button>

                  {onToggleClipboardMoveMode && (
                    <button
                      type="button"
                      data-testid="capytorio-clip-move-btn"
                      aria-pressed={clipboardMoveMode}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleClipboardMoveMode();
                      }}
                      title="Move across factory while keeping blueprint ready [WASD / Right-Drag / Drag outside ghost]"
                      aria-label="Move"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        clipboardMoveMode
                          ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                          : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <Move className="w-3.5 h-3.5 shrink-0" />
                      {!clipboardIconOnly && <span>Move</span>}
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="capytorio-clip-rotate-btn"
                    onClick={() => onRotateDir(false)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onRotateDir(true);
                    }}
                    title="Rotate blueprint 90° [R] (Right-click / Shift+R CCW)"
                    aria-label="Rotate 90°"
                    className={`h-6 px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>90°</span>}
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-clip-flip-h-btn"
                    onClick={onFlipBlueprintH}
                    title="Flip blueprint horizontally (East ↔ West) [H]"
                    aria-label="Flip H"
                    className={`h-6 px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Flip H</span>}
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-clip-flip-v-btn"
                    onClick={onFlipBlueprintV}
                    title="Flip blueprint vertically (North ↔ South) [V]"
                    aria-label="Flip V"
                    className={`h-6 px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <FlipVertical2 className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Flip V</span>}
                  </button>

                  {!clipboardIconOnly && (
                    <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                  )}

                  <button
                    type="button"
                    data-testid="capytorio-blueprint-library-btn"
                    onClick={() => setDrawerTab('blueprints')}
                    title="Open Blueprint Library (last 100 copied/cut selections) [B]"
                    aria-label={`Library${clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}`}
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" />
                    {!clipboardIconOnly && (
                      <span>Library{clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-copy-btn"
                    onClick={() => onSetClipboardMode('select_copy', clip.selectionShape)}
                    title="Select new area to copy [Ctrl+C]"
                    aria-label="Copy"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Copy</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-cut-btn"
                    onClick={() => onSetClipboardMode('select_cut', clip.selectionShape)}
                    title="Select new area to cut [Ctrl+X]"
                    aria-label="Cut"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <Scissors className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Cut</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-deconstruct-btn"
                    onClick={() => onSetClipboardMode('select_deconstruct', clip.selectionShape)}
                    title="Select area to deconstruct buildings, trees, or ground items [Alt+D]"
                    aria-label="Deconstruct"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0 text-[#f87171]" />
                    {!clipboardIconOnly && <span>Deconstruct</span>}
                  </button>

                  {onSetBeltPlannerMode && (
                    <button
                      type="button"
                      data-testid="capytorio-belt-planner-btn"
                      aria-pressed={Boolean(snap.beltPlanner?.mode && snap.beltPlanner.mode !== 'off')}
                      onClick={() =>
                        onSetBeltPlannerMode(
                          snap.beltPlanner?.mode && snap.beltPlanner.mode !== 'off'
                            ? 'off'
                            : 'route'
                        )
                      }
                      title="Intelligent Belt Planner — Route Start->End, Optimize Ghosts, Cleanup/Fix [Alt+B]"
                      aria-label="Belt Planner"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        snap.beltPlanner?.mode && snap.beltPlanner.mode !== 'off'
                          ? 'bg-[#2563eb] hover:bg-[#3b82f6] border border-[#93c5fd] text-white font-bold'
                          : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <Route className="w-3.5 h-3.5 shrink-0 text-[#60a5fa]" />
                      {!clipboardIconOnly && <span>Belt Plan</span>}
                    </button>
                  )}

                  {clip.canUndoCut && (
                    <button
                      type="button"
                      data-testid="capytorio-clip-undo-btn"
                      onClick={onUndoCut}
                      title="Restore cut buildings to original tiles"
                      aria-label="Restore"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                    >
                      <Undo2 className="w-3.5 h-3.5 shrink-0" />
                      {!clipboardIconOnly && <span>Restore</span>}
                    </button>
                  )}
                </>
              ) : (
                <>
                  {/* Copy vs Cut vs Deconstruct toggle */}
                  <button
                    type="button"
                    data-testid="capytorio-clip-copy-btn"
                    onClick={() => onSetClipboardMode('select_copy', clip.selectionShape)}
                    title="Copy buildings [Ctrl+C]"
                    aria-label="Copy"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.toolState === 'select_copy' ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Copy</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-cut-btn"
                    onClick={() => onSetClipboardMode('select_cut', clip.selectionShape)}
                    title="Cut & move buildings [Ctrl+X]"
                    aria-label="Cut"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.toolState === 'select_cut'
                        ? 'bg-[#b44b1e] hover:bg-[#c85624] border border-[#f59d6d] border-b-[#5a220a] border-r-[#5a220a] text-[#fff3eb] font-bold'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <Scissors className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Cut</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-deconstruct-btn"
                    onClick={() => onSetClipboardMode('select_deconstruct', clip.selectionShape)}
                    title="Deconstruct buildings, trees, or ground items [Alt+D]"
                    aria-label="Deconstruct"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.toolState === 'select_deconstruct'
                        ? 'bg-[#991b1b] hover:bg-[#b91c1c] border border-[#f87171] border-b-[#450a0a] border-r-[#450a0a] text-[#fef2f2] font-bold'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    {!clipboardIconOnly && <span>Deconstruct</span>}
                  </button>

                  {clip.toolState === 'select_deconstruct' && onSetDeconstructFilters && (
                    <>
                      {!clipboardIconOnly && (
                        <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        data-testid="capytorio-deconstruct-buildings-toggle"
                        aria-pressed={clip.deconstructFilters.buildings}
                        onClick={() =>
                          onSetDeconstructFilters({ buildings: !clip.deconstructFilters.buildings })
                        }
                        title="Toggle deconstructing buildings (100% refunded)"
                        aria-label="Deconstruct buildings"
                        className={`h-6 px-1.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          clip.deconstructFilters.buildings
                            ? 'bg-[#7f1d1d] border border-[#f87171] text-[#fee2e2]'
                            : CAPYTORIO_BTN_IDLE
                        }`}
                      >
                        <Hammer className="w-3 h-3 shrink-0" />
                        <span>Bldgs</span>
                      </button>
                      <button
                        type="button"
                        data-testid="capytorio-deconstruct-trees-toggle"
                        aria-pressed={clip.deconstructFilters.trees}
                        onClick={() =>
                          onSetDeconstructFilters({ trees: !clip.deconstructFilters.trees })
                        }
                        title="Toggle mass chopping standing trees"
                        aria-label="Deconstruct trees"
                        className={`h-6 px-1.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          clip.deconstructFilters.trees
                            ? 'bg-[#14532d] border border-[#4ade80] text-[#dcfce7]'
                            : CAPYTORIO_BTN_IDLE
                        }`}
                      >
                        <Trees className="w-3 h-3 shrink-0" />
                        <span>Trees</span>
                      </button>
                      <button
                        type="button"
                        data-testid="capytorio-deconstruct-ground-items-toggle"
                        aria-pressed={clip.deconstructFilters.groundItems}
                        onClick={() =>
                          onSetDeconstructFilters({
                            groundItems: !clip.deconstructFilters.groundItems,
                          })
                        }
                        title="Toggle collecting fallen ground items (never takes items from belts)"
                        aria-label="Collect ground items"
                        className={`h-6 px-1.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          clip.deconstructFilters.groundItems
                            ? 'bg-[#713f12] border border-[#facc15] text-[#fef9c3]'
                            : CAPYTORIO_BTN_IDLE
                        }`}
                      >
                        <Package className="w-3 h-3 shrink-0" />
                        <span>Ground</span>
                      </button>
                    </>
                  )}

                  {!clipboardIconOnly && (
                    <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                  )}

                  {/* Square Box vs Freeform Lasso shape toggle */}
                  <button
                    type="button"
                    data-testid="capytorio-clip-box-btn"
                    onClick={() => onSetClipboardMode(clip.toolState, 'box')}
                    title="Square box drag selection"
                    aria-label="Box selection"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.selectionShape === 'box'
                        ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <rect x="1.5" y="1.5" width="9" height="9" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.5 1.5" />
                    </svg>
                    {!clipboardIconOnly && <span>Box</span>}
                  </button>

                  <button
                    type="button"
                    data-testid="capytorio-clip-lasso-btn"
                    onClick={() => onSetClipboardMode(clip.toolState, 'lasso')}
                    title="Freeform lasso line selection"
                    aria-label="Lasso selection"
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      clip.selectionShape === 'lasso'
                        ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path
                        d="M2.5 8.5C2 4.5 5 2 8.5 2.5C11.5 3 12.5 5.8 11 8.5C9.5 11.2 5.5 11.8 3.5 10.2"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeDasharray="2.2 1.6"
                      />
                      <circle cx="3" cy="10.2" r="1.4" fill="currentColor" />
                    </svg>
                    {!clipboardIconOnly && <span>Lasso</span>}
                  </button>

                  {onToggleClipboardMoveMode && (
                    <button
                      type="button"
                      data-testid="capytorio-clip-move-btn"
                      aria-pressed={clipboardMoveMode}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleClipboardMoveMode();
                      }}
                      title="Move across factory before selecting [WASD / Right-Drag]"
                      aria-label="Move"
                      className={`h-6 ${
                        clipboardIconOnly ? 'px-1.5' : 'px-2'
                      } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        clipboardMoveMode
                          ? 'bg-[#2a3b4d] border border-[#38bdf8] text-[#bae6fd]'
                          : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <Move className="w-3.5 h-3.5 shrink-0" />
                      {!clipboardIconOnly && <span>Move</span>}
                    </button>
                  )}

                  {/* Paste remembered selection when not currently pasting */}
                  {clip.hasRememberedSelection && (
                    <>
                      {!clipboardIconOnly && (
                        <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        data-testid="capytorio-clip-paste-btn"
                        onClick={onActivateLastBlueprint}
                        title="Paste last copied/cut selection [Ctrl+V]"
                        aria-label="Paste"
                        className={`h-6 ${
                          clipboardIconOnly ? 'px-1.5' : 'px-2'
                        } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-[#7ce680]" />
                        {!clipboardIconOnly && <span>Paste</span>}
                      </button>
                    </>
                  )}

                  {clip.previewCount > 0 && (
                    <span className="text-[10px] font-mono tabular-nums text-[#38bdf8] font-semibold px-1 whitespace-nowrap">
                      {clipboardIconOnly ? clip.previewCount : `${clip.previewCount} sel`}
                    </span>
                  )}

                  {!clipboardIconOnly && (
                    <div className="w-[1px] h-4 bg-[#3b3f4a] mx-0.5 shrink-0" aria-hidden="true" />
                  )}

                  <button
                    type="button"
                    data-testid="capytorio-blueprint-library-btn"
                    onClick={() => setDrawerTab('blueprints')}
                    title="Open Blueprint Library (last 100 copied/cut selections) [B]"
                    aria-label={`Library${clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}`}
                    className={`h-6 ${
                      clipboardIconOnly ? 'px-1.5' : 'px-2'
                    } rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" />
                    {!clipboardIconOnly && (
                      <span>Library{clip.libraryCount > 0 ? ` (${clip.libraryCount})` : ''}</span>
                    )}
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              data-testid="capytorio-clip-cancel-btn"
              onClick={onClearClipboard}
              title="Cancel selection / paste [Esc]"
              aria-label="Cancel Cut/Copy/Paste"
              className={`h-6 w-6 rounded-[2px] flex items-center justify-center shrink-0 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
    );
  }
);
