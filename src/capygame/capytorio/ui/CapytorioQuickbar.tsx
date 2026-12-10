import React from 'react';
import {
  Copy,
  FlipHorizontal2,
  Package,
  Pipette,
  Rocket,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  isCapytorioFluidId,
  resolveCapytorioItemShape,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  canCapytorioToolFlip,
  resolveCapytorioPlaceableSpec,
  type CapytorioClipboardToolState,
  type CapytorioSelectionShape,
  type CapytorioUiSnapshot,
} from '../sim/CapytorioFactoryEngine';
import { CapytorioSlotTile } from './CapytorioSlotIcon';
import type { CapytorioDrawerTab } from './CapytorioHud';
import {
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_PANEL_FRAME,
  hexToCss,
  type CapytorioSlotTooltipData,
} from './CapytorioTooltip';

export interface CapytorioQuickbarProps {
  snap: CapytorioUiSnapshot;
  drawerTab: CapytorioDrawerTab;
  setDrawerTab: React.Dispatch<React.SetStateAction<CapytorioDrawerTab>>;
  toggleTab: (tab: Exclude<CapytorioDrawerTab, 'none'>) => void;
  recentSlots: string[];
  dirLabel: string;
  onSelectTool: (toolId: string, promoteToRecent?: boolean) => void;
  onToggleInspectPipetteMode?: () => void;
  onCycleInspectMode?: () => void;
  onRotateDir: (ccw?: boolean) => void;
  onFlipDir?: () => void;
  onSetClipboardMode: (mode: CapytorioClipboardToolState, shape?: CapytorioSelectionShape) => void;
  onClearClipboard: () => void;
  onLaunchRocket: () => void;
  onOpenPedia: (entryId: string) => void;
  showSlotTooltip: (el: HTMLElement, data: CapytorioSlotTooltipData) => void;
  hideSlotTooltip: () => void;
}

export const CapytorioQuickbar: React.FC<CapytorioQuickbarProps> = React.memo(({
  snap,
  drawerTab,
  setDrawerTab,
  toggleTab,
  recentSlots,
  dirLabel,
  onSelectTool,
  onToggleInspectPipetteMode,
  onCycleInspectMode,
  onRotateDir,
  onFlipDir,
  onSetClipboardMode,
  onClearClipboard,
  onLaunchRocket,
  onOpenPedia,
  showSlotTooltip,
  hideSlotTooltip,
}) => {
  const clip = snap.clipboard;
  const isClipboardActive = clip.toolState !== 'off';
  const inspected = snap.inspectedMachine;
  const inspectedSpec = inspected
    ? resolveCapytorioPlaceableSpec(
        inspected.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[inspected.type]
      )
    : null;
  const inspectPipetteMode = Boolean(snap.inspectPipetteMode);

  return (
    <section
      data-testid="capytorio-build-bar"
      aria-label="Capytorio Factorio Quickbar"
      className="fixed bottom-1.5 hud-safe-bottom hud-safe-quickbar left-1/2 -translate-x-1/2 z-30 pointer-events-auto w-[calc(100vw-12px)] max-w-[780px] text-[#e6e8ec]"
    >
      <div className={`${CAPYTORIO_PANEL_FRAME} overflow-hidden`}>
        <div
          data-testid="capytorio-toolbar"
          className="px-1.5 py-1 bg-[#1d1f24] flex flex-row items-center justify-between gap-1"
        >
          {snap.freeBuildMode && (
            <span
              data-testid="capytorio-quickbar-free-badge"
              title="Free Build Mode is active (unlimited placement)"
              className="px-1 py-0.5 rounded-[2px] bg-amber-500/20 border border-amber-400/60 text-amber-300 font-mono text-[8.5px] font-bold uppercase tracking-wider shrink-0"
            >
              FREE
            </span>
          )}
          {/* LEFT: Compact 36x36px Scrollable Inventory Hotbar Slots */}
          <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
            {recentSlots.map((toolId, slotIdx) => {
              const resolved = resolveCapytorioPlaceableSpec(toolId);
              const hotkey = slotIdx === 9 ? '0' : String(slotIdx + 1);
              if (resolved) {
                const count = snap.pocketItems[resolved.id] ?? 0;
                const selected = !isClipboardActive && snap.selectedTool === toolId;
                const fp = getCapytorioFootprint(resolved.baseType, resolved.id);
                const openBarTip = (el: HTMLElement) =>
                  showSlotTooltip(el, {
                    title: resolved.name,
                    subtitle: `Quickbar [${hotkey}]`,
                    description: resolved.description,
                    machineType: resolved.baseType,
                    variantItemId: resolved.id,
                    color: hexToCss(resolved.tintHex),
                    footprint: `${fp.width}×${fp.height}`,
                    stockCount: count,
                    hint: snap.freeBuildMode
                      ? 'Free Build · Click Equip/Unequip · Hold / Alt+Click Pedia'
                      : 'Click Equip/Unequip · Hold / Alt+Click Pedia',
                  });
                return (
                  <CapytorioSlotTile
                    key={toolId}
                    mini
                    suppressNativeTitle
                    recentSlot
                    testId={`capytorio-tool-${toolId}`}
                    label={resolved.shortName}
                    title={`${resolved.name} [${hotkey}]`}
                    hotkey={hotkey}
                    count={snap.freeBuildMode && count === 0 ? '∞' : count}
                    selected={selected}
                    dimmed={!snap.freeBuildMode && count === 0 && !selected}
                    machineType={resolved.baseType}
                    variantItemId={resolved.id}
                    color={hexToCss(resolved.tintHex)}
                    onMouseEnter={(e) => openBarTip(e.currentTarget)}
                    onFocus={(e) => openBarTip(e.currentTarget)}
                    onMouseLeave={hideSlotTooltip}
                    onBlur={hideSlotTooltip}
                    onLongPress={() => {
                      hideSlotTooltip();
                      onOpenPedia(toolId);
                    }}
                    onClick={(e) => {
                      if (e.altKey) {
                        e.preventDefault();
                        hideSlotTooltip();
                        onOpenPedia(toolId);
                        return;
                      }
                      onSelectTool(selected ? 'none' : toolId, false);
                    }}
                  />
                );
              }
              if (
                isCapytorioFluidId(toolId) ||
                !CAPYTORIO_ITEM_CATALOG[toolId as CapytorioItemId]
              ) {
                return null;
              }
              const meta = getCapytorioItemMeta(toolId as CapytorioItemId);
              const count = snap.pocketItems[meta.id] ?? 0;
              const selected = !isClipboardActive && snap.selectedTool === toolId;
              const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
              const openItemTip = (el: HTMLElement) =>
                showSlotTooltip(el, {
                  title: meta.name,
                  subtitle: `Quickbar Item [${hotkey}]`,
                  variantItemId: meta.id,
                  itemShape: shape,
                  color: meta.cssColor,
                  stockCount: count,
                  hint: 'Click Select/Unequip · Click chest/reactor to insert · Hold Pedia',
                });
              return (
                <CapytorioSlotTile
                  key={toolId}
                  mini
                  suppressNativeTitle
                  recentSlot
                  testId={`capytorio-tool-${toolId}`}
                  label={meta.shortName}
                  title={`${meta.name} [${hotkey}]`}
                  hotkey={hotkey}
                  count={snap.freeBuildMode && count === 0 ? '∞' : count}
                  selected={selected}
                  dimmed={!snap.freeBuildMode && count === 0 && !selected}
                  variantItemId={meta.id}
                  itemShape={shape}
                  color={meta.cssColor}
                  onMouseEnter={(e) => openItemTip(e.currentTarget)}
                  onFocus={(e) => openItemTip(e.currentTarget)}
                  onMouseLeave={hideSlotTooltip}
                  onBlur={hideSlotTooltip}
                  onLongPress={() => {
                    hideSlotTooltip();
                    onOpenPedia(toolId);
                  }}
                  onClick={(e) => {
                    if (e.altKey) {
                      e.preventDefault();
                      hideSlotTooltip();
                      onOpenPedia(toolId);
                      return;
                    }
                    onSelectTool(selected ? 'none' : toolId, false);
                  }}
                />
              );
            })}
          </div>

          <div
            className="w-[2px] h-7 bg-[#111216] border-r border-[#3b3f4a] shrink-0"
            aria-hidden="true"
          />

          {/* RIGHT: Compact Single-Row Icon-Only Commands (Character, Rotate, Inspect, Copy) */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="capytorio-drawer-inventory-btn"
              title="Character (Inventory & Crafting) [I]"
              aria-label="Character Inventory and Crafting"
              onClick={() => {
                if (drawerTab === 'inventory' || drawerTab === 'craft') {
                  setDrawerTab('none');
                } else {
                  toggleTab('inventory');
                }
              }}
              className={`w-8 h-9 sm:w-9 sm:h-9 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${
                drawerTab === 'inventory' || drawerTab === 'craft'
                  ? CAPYTORIO_BTN_ACTIVE
                  : CAPYTORIO_BTN_IDLE
              }`}
            >
              <Package className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-testid="capytorio-rotate-btn"
              title={
                clip.toolState === 'paste'
                  ? 'Rotate Blueprint 90° [R] (Right-click CCW)'
                  : inspected
                    ? `Rotate Selected ${inspectedSpec?.shortName ?? 'Building'} (${dirLabel}) [R] (Right-click CCW)`
                    : `Rotate Placement Direction (${dirLabel}) [R] (Right-click CCW)`
              }
              aria-label={
                clip.toolState === 'paste' ? 'Rotate Blueprint 90°' : `Rotate (${dirLabel})`
              }
              onClick={() => onRotateDir(false)}
              onContextMenu={(e) => {
                e.preventDefault();
                onRotateDir(true);
              }}
              className={`w-8 h-9 sm:w-9 sm:h-9 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${CAPYTORIO_BTN_IDLE}`}
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            {onFlipDir && (canCapytorioToolFlip(snap.selectedTool) || Boolean(inspected?.canFlip)) && (
              <button
                type="button"
                data-testid="capytorio-flip-btn"
                title={
                  inspected?.canFlip
                    ? `Flip ${inspectedSpec?.shortName ?? 'Building'} (${inspected.flipped ? 'Flipped' : 'Default'}) [H] / [V]`
                    : `Flip Placement (${snap.selectedFlipped ? 'Flipped' : 'Default'}) [H] / [V]`
                }
                aria-label="Flip output side"
                onClick={onFlipDir}
                className={`w-8 h-9 sm:w-9 sm:h-9 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${
                  (inspected?.canFlip ? inspected.flipped : snap.selectedFlipped)
                    ? CAPYTORIO_BTN_ACTIVE
                    : CAPYTORIO_BTN_IDLE
                }`}
              >
                <FlipHorizontal2 className="w-4 h-4" />
              </button>
            )}

            {(() => {
              const isInspectToolActive =
                !isClipboardActive &&
                (snap.selectedTool === 'mine' || snap.selectedTool === 'inspect');
              const isUnselectedMoveMode = !isClipboardActive && snap.selectedTool === 'none';
              const isPipetteActive = isInspectToolActive && inspectPipetteMode;
              const inspectMode: 'inspect' | 'inspect_pipette' | 'unselected' =
                isUnselectedMoveMode
                  ? 'unselected'
                  : isPipetteActive
                    ? 'inspect_pipette'
                    : 'inspect';
              return (
                <button
                  type="button"
                  data-testid="capytorio-drawer-inspect-btn"
                  data-inspect-mode={inspectMode}
                  title={
                    isUnselectedMoveMode
                      ? 'Unselected / Move mode — drag to move or tap to walk without inspecting. Tap for Inspect mode'
                      : isPipetteActive
                        ? 'Inspect / Pipette mode — tap a building to pipette it (if in inventory). Tap again for Unselected / Move mode'
                        : 'Inspect mode — tap tiles or buildings to inspect. Tap again while selected for Inspect / Pipette mode'
                  }
                  aria-label={
                    isUnselectedMoveMode
                      ? 'Unselected Move mode (tap to switch to Inspect)'
                      : isPipetteActive
                        ? 'Inspect and Pipette mode (tap to switch to Unselected Move mode)'
                        : 'Inspect mode (tap again to enable Inspect and Pipette)'
                  }
                  aria-pressed={isInspectToolActive}
                  onClick={() => {
                    if (drawerTab === 'inspect') {
                      setDrawerTab('none');
                      return;
                    }
                    if (onCycleInspectMode) {
                      onCycleInspectMode();
                      return;
                    }
                    if (isInspectToolActive) {
                      onToggleInspectPipetteMode?.();
                    } else {
                      onSelectTool('mine');
                    }
                  }}
                  className={`relative w-8 h-9 sm:w-9 sm:h-9 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${
                    drawerTab === 'inspect' || isInspectToolActive
                      ? isPipetteActive
                        ? 'bg-sky-500/30 hover:bg-sky-500/40 border border-sky-300/80 border-b-[#0c2d48] border-r-[#0c2d48] text-sky-100 font-bold'
                        : CAPYTORIO_BTN_ACTIVE
                      : CAPYTORIO_BTN_IDLE
                  }`}
                >
                  {isPipetteActive ? (
                    <Pipette className="w-4 h-4" />
                  ) : (
                    <Search className={`w-4 h-4 ${isUnselectedMoveMode ? 'opacity-55' : ''}`} />
                  )}
                  {isPipetteActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-sky-300 shadow-[0_0_4px_rgba(125,211,252,0.9)]"
                    />
                  )}
                </button>
              );
            })()}

            <button
              type="button"
              data-testid="capytorio-clipboard-btn"
              title="Cut / Copy / Paste & Blueprint Library [Ctrl+C / Ctrl+X / Ctrl+V / B]"
              aria-label="Copy and Blueprints"
              onClick={() => {
                if (isClipboardActive) {
                  onClearClipboard();
                } else {
                  setDrawerTab('none');
                  onSetClipboardMode('select_copy', clip.selectionShape);
                }
              }}
              className={`w-8 h-9 sm:w-9 sm:h-9 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${
                isClipboardActive || drawerTab === 'blueprints'
                  ? CAPYTORIO_BTN_ACTIVE
                  : CAPYTORIO_BTN_IDLE
              }`}
            >
              <Copy className="w-4 h-4" />
            </button>

            {((snap.pocketItems.rocket_part ?? 0) > 0 || snap.hasReadyRocketSilo) && (
              <button
                type="button"
                data-testid="capytorio-launch-rocket-btn"
                title="Launch Rocket"
                aria-label="Launch Rocket"
                onClick={onLaunchRocket}
                className={`w-8 h-9 sm:w-9 sm:h-9 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${CAPYTORIO_BTN_ACTIVE}`}
              >
                <Rocket className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
});
