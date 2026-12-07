import React from 'react';
import {
  ClipboardPaste,
  Copy,
  FlipHorizontal2,
  Package,
  Rocket,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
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
import {
  CapytorioItemIcon,
  CapytorioMachineIcon,
  CapytorioSlotTile,
} from './CapytorioSlotIcon';
import type { CapytorioDrawerTab } from './CapytorioHud';
import { hasInspectModalDetails } from './CapytorioInventoryLogic';
import {
  DIR_LABELS,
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
  const inspectedTile = snap.inspectedTile;

  const selectedPlaceable =
    !isClipboardActive &&
    snap.selectedTool !== 'mine' &&
    snap.selectedTool !== 'demolish'
      ? resolveCapytorioPlaceableSpec(snap.selectedTool)
      : null;
  const selectedPocketItem =
    !isClipboardActive &&
    !selectedPlaceable &&
    snap.selectedTool !== 'mine' &&
    snap.selectedTool !== 'demolish' &&
    !isCapytorioFluidId(snap.selectedTool) &&
    Boolean(CAPYTORIO_ITEM_CATALOG[snap.selectedTool as CapytorioItemId])
      ? getCapytorioItemMeta(snap.selectedTool as CapytorioItemId)
      : null;
  const selectedStock = selectedPlaceable
    ? snap.pocketItems[selectedPlaceable.id] ?? 0
    : selectedPocketItem
      ? snap.pocketItems[selectedPocketItem.id] ?? 0
      : null;
  const selectedFp = selectedPlaceable
    ? getCapytorioFootprint(
        selectedPlaceable.baseType,
        selectedPlaceable.id,
        snap.selectedDir
      )
    : null;

  let statusName = 'Hand Mine & Inspect';
  let statusMeta = 'Drag to move · Click tile to inspect/mine';
  if (isClipboardActive) {
    if (clip.toolState === 'paste') {
      statusName = `Blueprint Paste (${clip.count})`;
      statusMeta = 'Position ghost · [Enter] Place · [R] Rotate';
    } else if (clip.toolState === 'select_deconstruct') {
      const f = clip.deconstructFilters;
      const targets: string[] = [];
      if (f?.buildings) targets.push('Buildings');
      if (f?.trees) targets.push('Trees');
      if (f?.groundItems) targets.push('Ground items');
      statusName = 'Deconstruct Selection Tool';
      statusMeta =
        targets.length > 0
          ? `Drag box or lasso to remove: ${targets.join(', ')}`
          : 'Enable Buildings, Trees, or Ground items to deconstruct';
    } else if (clip.toolState === 'select_cut') {
      statusName = 'Cut Selection Tool';
      statusMeta = 'Drag box or lasso to cut buildings';
    } else {
      statusName = 'Copy Selection Tool';
      statusMeta = 'Drag box or lasso to copy blueprint';
    }
  } else if (snap.selectedTool === 'demolish') {
    statusName = 'Demolish Tool';
    statusMeta = 'Click or drag to remove (100% refund)';
  } else if (selectedPlaceable) {
    statusName = selectedPlaceable.name;
    statusMeta =
      selectedPlaceable.id === 'substation'
        ? '2×2 · Drag to auto-space (18×18 grid)'
        : selectedPlaceable.id === 'small_electric_pole' ||
            selectedPlaceable.id === 'medium_electric_pole' ||
            selectedPlaceable.id === 'big_electric_pole'
          ? `${selectedFp ? `${selectedFp.width}×${selectedFp.height}` : '1×1'} · Drag to auto-space poles`
          : `${selectedFp ? `${selectedFp.width}×${selectedFp.height}` : '1×1'} · Facing ${DIR_LABELS[snap.selectedDir]}`;
  } else if (selectedPocketItem) {
    statusName = selectedPocketItem.name;
    statusMeta = 'Quick Slot Item · Tap chest or reactor to insert';
  }

  return (
    <section
      data-testid="capytorio-build-bar"
      aria-label="Capytorio Factorio Quickbar"
      className="fixed bottom-1.5 hud-safe-bottom hud-safe-quickbar left-1/2 -translate-x-1/2 z-30 pointer-events-auto w-[calc(100vw-12px)] max-w-[780px] text-[#e6e8ec]"
    >
      <div className={`${CAPYTORIO_PANEL_FRAME} overflow-hidden`}>
        {/* SELECTED ITEM STATUS BAR */}
        <div
          data-testid="capytorio-selected-status-bar"
          className="h-[22px] px-2 bg-[#15171c] border-b border-[#2c303a] flex items-center justify-between gap-2 text-[10.5px] leading-none"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {isClipboardActive ? (
              clip.toolState === 'paste' ? (
                <ClipboardPaste className="w-3 h-3 shrink-0 text-[#7ce680]" />
              ) : clip.toolState === 'select_deconstruct' ? (
                <Trash2 className="w-3 h-3 shrink-0 text-[#f87171]" />
              ) : clip.toolState === 'select_cut' ? (
                <Scissors className="w-3 h-3 shrink-0 text-[#f4b054]" />
              ) : (
                <Copy className="w-3 h-3 shrink-0 text-[#38bdf8]" />
              )
            ) : snap.selectedTool === 'demolish' ? (
              <Trash2 className="w-3 h-3 shrink-0 text-[#f2857c]" />
            ) : selectedPlaceable ? (
              <CapytorioMachineIcon
                machineType={selectedPlaceable.baseType}
                variantItemId={selectedPlaceable.id}
                color={hexToCss(selectedPlaceable.tintHex)}
                size={14}
                className="shrink-0"
              />
            ) : selectedPocketItem ? (
              <CapytorioItemIcon
                shape={
                  selectedPocketItem.shape ??
                  resolveCapytorioItemShape(selectedPocketItem.id, selectedPocketItem.category)
                }
                color={selectedPocketItem.cssColor}
                size={14}
                className="shrink-0"
              />
            ) : (
              <Search className="w-3 h-3 shrink-0 text-[#f4b054]" />
            )}
            <span
              data-testid="capytorio-selected-item-name"
              className="font-bold text-[#f4b054] truncate"
            >
              {statusName}
            </span>
            {snap.freeBuildMode && (
              <span
                data-testid="capytorio-quickbar-free-badge"
                className="px-1 py-[1px] rounded-[2px] bg-amber-500/20 border border-amber-400/60 text-amber-300 font-mono text-[8.5px] font-bold uppercase tracking-wider shrink-0"
              >
                FREE
              </span>
            )}
            <span className="text-[#4a505d] shrink-0" aria-hidden="true">
              ·
            </span>
            {selectedStock !== null ? (
              <span className="font-mono tabular-nums text-[10px] text-[#b4bac6] whitespace-nowrap truncate">
                <span
                  className={
                    selectedStock === 0
                      ? snap.freeBuildMode
                        ? 'text-amber-300 font-semibold'
                        : 'text-[#f2857c] font-semibold'
                      : 'text-[#86ef92] font-semibold'
                  }
                >
                  {selectedStock === 0 && snap.freeBuildMode ? '∞' : `×${selectedStock}`}
                </span>
                {' · '}
                {statusMeta}
              </span>
            ) : (
              <span className="text-[10px] text-[#9aa0ac] truncate">{statusMeta}</span>
            )}
          </div>
          <span className="hidden sm:inline font-mono text-[9.5px] text-[#7c8391] whitespace-nowrap shrink-0">
            Drag: Move · R-Click: Demolish/Clear · [R] Rotate · [Q] Pipette
          </span>
        </div>

        <div
          data-testid="capytorio-toolbar"
          className="px-1.5 py-1 bg-[#1d1f24] flex flex-row items-center justify-between gap-1"
        >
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
                      onSelectTool(selected ? 'mine' : toolId, false);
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
                    onSelectTool(selected ? 'mine' : toolId, false);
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
                    ? `Flip ${inspectedSpec?.shortName ?? 'Building'} Output Side (${inspected.flipped ? 'Right' : 'Left'}) [H]`
                    : `Flip Placement Output Side (${snap.selectedFlipped ? 'Right' : 'Left'}) [H]`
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

            <button
              type="button"
              data-testid="capytorio-drawer-inspect-btn"
              title="Inspect Tile, Resource, Tree, or Building"
              aria-label="Inspect"
              onClick={() => {
                if (drawerTab === 'inspect') {
                  setDrawerTab('none');
                  return;
                }
                if (
                  !isClipboardActive &&
                  snap.selectedTool === 'mine' &&
                  hasInspectModalDetails(inspectedTile)
                ) {
                  setDrawerTab('inspect');
                } else {
                  onSelectTool('mine');
                }
              }}
              className={`w-8 h-9 sm:w-9 sm:h-9 rounded-[2px] cursor-pointer flex items-center justify-center shrink-0 ${
                drawerTab === 'inspect' || (!isClipboardActive && snap.selectedTool === 'mine')
                  ? CAPYTORIO_BTN_ACTIVE
                  : CAPYTORIO_BTN_IDLE
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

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
