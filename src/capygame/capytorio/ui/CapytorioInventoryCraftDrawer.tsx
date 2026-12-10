import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  reloadCapytorioLuaFromServer,
  resetCustomCapytorioLuaSources,
  resolveCapytorioItemShape,
  setCustomCapytorioLuaSources,
  type CapytorioItemId,
  type CapytorioLuaCatalogInfo,
  type CapytorioRecipeSpec,
} from '../core/CapytorioData';
import type { CapytorioUiSnapshot } from '../sim/CapytorioFactoryEngine';
import { CapytorioSlotTile } from './CapytorioSlotIcon';
import type { CapytorioCraftGroupTab, CapytorioDrawerTab } from './CapytorioHud';
import {
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_HEADER_BAR,
  CAPYTORIO_PANEL_FRAME,
  CAPYTORIO_WELL,
  hexToCss,
  type CapytorioSlotTooltipData,
} from './CapytorioTooltip';
import {
  buildUnifiedInventory,
  computeMaxCraftableForRecipe,
  filterCraftCatalog,
  findBestCraftRecipeForItem,
  isRecipeHandCraftable,
  resolveActiveDrawerPediaEntryId,
  resolveCraftRecipeStation,
} from './CapytorioInventoryLogic';
import {
  CapytorioEquipmentGridPanel,
  type UnifiedPlacedGridModule,
} from './CapytorioEquipmentGridPanel';
import {
  EQUIPMENT_GRID_SPECS,
  isEquipmentItemId,
  type ArmorVariantId,
  type EquipmentItemId,
} from '../networks/CapytorioEquipmentGrid';

export const CAPYTORIO_CRAFT_GROUP_TABS: Array<{ id: CapytorioCraftGroupTab; label: string }> = [
  { id: 'logistics', label: 'Logistics' },
  { id: 'production', label: 'Production' },
  { id: 'intermediate', label: 'Intermediates' },
  { id: 'combat', label: 'Combat' },
  { id: 'science', label: 'Science' },
  { id: 'lua', label: 'Mod .lua' },
];

export interface CapytorioInventoryCraftDrawerProps {
  snap: CapytorioUiSnapshot;
  drawerTab: 'inventory' | 'craft';
  setDrawerTab: React.Dispatch<React.SetStateAction<CapytorioDrawerTab>>;
  effPct: number;
  totalSciInPocket: number;
  craftGroup: CapytorioCraftGroupTab;
  setCraftGroup: (group: CapytorioCraftGroupTab) => void;
  selectedCraftRecipeId: string;
  setSelectedCraftRecipeId: (id: string) => void;
  pocketCraftableRecipes: CapytorioRecipeSpec[];
  luaCatalogInfo: CapytorioLuaCatalogInfo;
  setLuaCatalogInfo: (info: CapytorioLuaCatalogInfo) => void;
  invSearchInputRef: React.RefObject<HTMLInputElement | null>;
  craftSearchInputRef: React.RefObject<HTMLInputElement | null>;
  onCollectAllOutputs: () => void;
  onFeedScience: () => void;
  onSelectTool: (toolId: string, promoteToRecent?: boolean) => void;
  onCraftRecipe: (recipeId: string, count: number, autoEquipResult?: boolean) => void;
  onGrantFreeItem?: (itemId: CapytorioItemId, count?: number) => void;
  onEquipArmor?: (armorId: string | null) => void;
  onInstallEquipmentModule?: (moduleId: string, x?: number, y?: number) => void;
  onRemoveEquipmentModule?: (xOrIndex: number, y?: number) => void;
  onTriggerDischargeDefense?: () => void;
  onOpenPedia: (entryId: string) => void;
  onSelectedPediaEntryChange?: (entryId: string | null) => void;
  showSlotTooltip: (el: HTMLElement, data: CapytorioSlotTooltipData) => void;
  hideSlotTooltip: () => void;
  showToast: (msg: string) => void;
}

export const CapytorioInventoryCraftDrawer: React.FC<CapytorioInventoryCraftDrawerProps> = React.memo(({
  snap,
  drawerTab,
  setDrawerTab,
  effPct,
  totalSciInPocket,
  craftGroup,
  setCraftGroup,
  selectedCraftRecipeId,
  setSelectedCraftRecipeId,
  pocketCraftableRecipes,
  luaCatalogInfo,
  setLuaCatalogInfo,
  invSearchInputRef,
  craftSearchInputRef,
  onCollectAllOutputs,
  onFeedScience,
  onSelectTool,
  onCraftRecipe,
  onGrantFreeItem,
  onEquipArmor,
  onInstallEquipmentModule,
  onRemoveEquipmentModule,
  onTriggerDischargeDefense,
  onOpenPedia,
  onSelectedPediaEntryChange,
  showSlotTooltip,
  hideSlotTooltip,
  showToast,
}) => {
  const recipeLuaInputRef = useRef<HTMLInputElement | null>(null);
  const techLuaInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedInventoryEntryId, setSelectedInventoryEntryId] = useState<string | null>(null);
  const [lastInteractedPane, setLastInteractedPane] = useState<'inventory' | 'craft' | null>(null);
  const [focusedInvText, setFocusedInvText] = useState<string | null>(null);
  const [hoveredCraftRecipeId, setHoveredCraftRecipeId] = useState<string | null>(null);
  const [invSearchQuery, setInvSearchQuery] = useState('');
  const [craftSearchQuery, setCraftSearchQuery] = useState('');
  const [showAllInventoryItems, setShowAllInventoryItems] = useState(false);
  const [showOnlyCraftable, setShowOnlyCraftable] = useState(false);
  const [showArmorGridPanel, setShowArmorGridPanel] = useState<boolean>(
    Boolean(snap.equipmentGrid?.armorId)
  );

  const prevSelectedToolRef = useRef(snap.selectedTool);
  useEffect(() => {
    if (prevSelectedToolRef.current !== snap.selectedTool) {
      prevSelectedToolRef.current = snap.selectedTool;
      setSelectedInventoryEntryId(snap.selectedTool);
      if (drawerTab === 'inventory') {
        setLastInteractedPane('inventory');
      }
    }
  }, [snap.selectedTool, drawerTab]);

  const unifiedInventory = useMemo(
    () =>
      buildUnifiedInventory(snap, {
        searchQuery: invSearchQuery,
        showAllItems: showAllInventoryItems,
      }),
    [snap.pocketItems, invSearchQuery, showAllInventoryItems]
  );

  const craftNeedle = craftSearchQuery.trim().toLowerCase();
  const craftCatalog = useMemo(
    () =>
      filterCraftCatalog(snap.pocketItems, pocketCraftableRecipes, {
        craftGroup,
        searchQuery: craftSearchQuery,
        showOnlyCraftable,
        freeBuildMode: snap.freeBuildMode,
      }),
    [
      snap.pocketItems,
      pocketCraftableRecipes,
      craftGroup,
      craftSearchQuery,
      showOnlyCraftable,
      snap.freeBuildMode,
    ]
  );

  const detailRecipe: CapytorioRecipeSpec | undefined =
    craftCatalog.recipes.find((r) => r.id === selectedCraftRecipeId) ??
    craftCatalog.recipes[0] ??
    pocketCraftableRecipes.find((r) => r.id === selectedCraftRecipeId) ??
    pocketCraftableRecipes[0];

  const highlightedRecipe: CapytorioRecipeSpec | undefined =
    (hoveredCraftRecipeId
      ? craftCatalog.recipes.find((r) => r.id === hoveredCraftRecipeId) ??
        pocketCraftableRecipes.find((r) => r.id === hoveredCraftRecipeId)
      : undefined) ?? detailRecipe;

  const activePediaEntryId = useMemo(
    () =>
      resolveActiveDrawerPediaEntryId({
        drawerTab,
        lastInteractedPane,
        selectedInventoryEntryId,
        selectedTool: snap.selectedTool ?? null,
        detailRecipeResultId: detailRecipe?.result ?? null,
        isLuaTab: craftGroup === 'lua' && !craftNeedle,
      }),
    [
      drawerTab,
      lastInteractedPane,
      selectedInventoryEntryId,
      snap.selectedTool,
      detailRecipe?.result,
      craftGroup,
      craftNeedle,
    ]
  );

  useEffect(() => {
    onSelectedPediaEntryChange?.(activePediaEntryId);
  }, [activePediaEntryId, onSelectedPediaEntryChange]);

  useEffect(() => {
    return () => {
      onSelectedPediaEntryChange?.(null);
    };
  }, [onSelectedPediaEntryChange]);

  return (
    <div
      data-testid={`capytorio-drawer-${drawerTab}`}
      role="dialog"
      aria-label="Factorio Character Inventory and Crafting"
      onClick={(e) => e.stopPropagation()}
      className={`${CAPYTORIO_PANEL_FRAME} w-full max-w-[940px] max-h-full flex flex-col overflow-hidden text-[#e6e8ec]`}
    >
      {/* Window Title Bar */}
      <div className={`${CAPYTORIO_HEADER_BAR} flex-wrap`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold tracking-wider uppercase text-[#f4b054] whitespace-nowrap">
            Character
          </span>
          {snap.freeBuildMode && (
            <span
              data-testid="capytorio-free-build-badge"
              className="px-1.5 py-0.5 rounded-[2px] bg-amber-500/20 border border-amber-400/60 text-amber-300 font-mono text-[9px] font-bold uppercase tracking-wider whitespace-nowrap"
            >
              Free Build
            </span>
          )}
          <div className="hidden sm:flex flex-col gap-[2px] w-16 opacity-35" aria-hidden="true">
            <span className="h-[1px] bg-[#9aa0ac]" />
            <span className="h-[1px] bg-[#9aa0ac]" />
            <span className="h-[1px] bg-[#9aa0ac]" />
          </div>
          {/* Mobile / narrow viewport pane switch */}
          <div className="flex lg:hidden items-center gap-1">
            <button
              type="button"
              data-testid="capytorio-character-tab-inventory"
              onClick={() => {
                setLastInteractedPane('inventory');
                setDrawerTab('inventory');
              }}
              className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                drawerTab === 'inventory' ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
              }`}
            >
              Inventory
            </button>
            <button
              type="button"
              data-testid="capytorio-character-tab-craft"
              onClick={() => {
                setLastInteractedPane('craft');
                setDrawerTab('craft');
              }}
              className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                drawerTab === 'craft' ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
              }`}
            >
              Crafting
            </button>
          </div>
          <span
            data-testid="capytorio-power-readout"
            className={`text-[10px] font-mono tabular-nums font-semibold whitespace-nowrap ${
              effPct >= 95
                ? 'text-[#5cd660]'
                : effPct >= 60
                  ? 'text-[#f4b054]'
                  : 'text-[#e85d50]'
            }`}
          >
            {snap.powerSupplyMw.toFixed(1)}/{snap.powerDemandMw.toFixed(1)} MW ({effPct}%)
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            data-testid="capytorio-collect-outputs-btn"
            onClick={onCollectAllOutputs}
            className="h-6 px-2 rounded-[2px] bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/70 text-[#86ef92] text-[10px] font-semibold cursor-pointer whitespace-nowrap"
          >
            Collect{snap.spilledItemCount > 0 ? ` (+${snap.spilledItemCount})` : ' Outputs'}
          </button>
          <button
            type="button"
            data-testid="capytorio-feed-sci-btn"
            onClick={onFeedScience}
            className={`h-6 px-2 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
              totalSciInPocket > 0
                ? 'bg-[#3b2a14] hover:bg-[#4d371a] border border-[#e58926] text-[#ffd58a]'
                : CAPYTORIO_BTN_IDLE
            }`}
          >
            Feed Sci ({totalSciInPocket})
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab('none')}
            aria-label="Close Factorio Window"
            className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Dual-Pane Body */}
      <div
        onWheel={(e) => e.stopPropagation()}
        className="p-2.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 overflow-y-auto overscroll-contain touch-pan-y min-h-0"
      >
        {/* LEFT PANE: Unified Inventory */}
        <div
          className={`${
            drawerTab === 'inventory' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 flex-col gap-2 ${CAPYTORIO_WELL} p-2.5`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#2b2e35] pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#f4b054] shrink-0">
              Inventory
            </span>
            <div className="relative flex-1 max-w-[175px]">
              <Search className="w-3 h-3 text-[#8e95a2] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={invSearchInputRef}
                type="text"
                value={invSearchQuery}
                onChange={(e) => setInvSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && invSearchQuery) {
                    e.stopPropagation();
                    setInvSearchQuery('');
                  }
                }}
                data-testid="capytorio-inventory-search"
                placeholder="Search [Ctrl+F]..."
                aria-label="Search Inventory"
                className="w-full h-5 pl-5 pr-4 rounded-[2px] bg-[#101216] border border-[#2f333d] focus:border-[#e58926] outline-none text-[10px] text-[#eef1f5] placeholder-[#6c7382]"
              />
              {invSearchQuery && (
                <button
                  type="button"
                  onClick={() => setInvSearchQuery('')}
                  aria-label="Clear inventory search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-[#8e95a2] hover:text-[#eef1f5] cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
            <span className="text-[10px] font-mono tabular-nums text-[#9aa0ac] truncate hidden sm:inline">
              {focusedInvText ?? `${unifiedInventory.totalQuantity}`}
            </span>
          </div>

          {/* Owned vs All Items Toggle */}
          {(() => {
            const invNeedle = invSearchQuery.trim();
            const ownedActive = !invNeedle && !showAllInventoryItems;
            const allActive = Boolean(invNeedle) || showAllInventoryItems;
            return (
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div
                  role="group"
                  aria-label="Inventory items filter"
                  className="inline-flex items-center gap-1"
                >
                  <button
                    type="button"
                    data-testid="capytorio-inv-filter-owned"
                    aria-pressed={ownedActive}
                    onClick={() => {
                      if (invNeedle) setInvSearchQuery('');
                      setShowAllInventoryItems(false);
                    }}
                    className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                      ownedActive ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    Owned ({unifiedInventory.ownedCount})
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-inv-filter-all"
                    aria-pressed={allActive}
                    onClick={() => setShowAllInventoryItems(true)}
                    className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                      allActive ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    All Items ({unifiedInventory.allCount})
                  </button>
                  {onEquipArmor && (
                    <button
                      type="button"
                      data-testid="capytorio-armor-grid-toggle-btn"
                      onClick={() => setShowArmorGridPanel((prev) => !prev)}
                      className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                        showArmorGridPanel ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      Armor Grid
                      {snap.equipmentGrid?.armorId
                        ? ` (${snap.equipmentGrid.modules.length})`
                        : ''}
                    </button>
                  )}
                </div>
                <span className="text-[9px] font-mono text-[#8e95a2]">
                  {invNeedle
                    ? `${unifiedInventory.entries.length} matches · All items`
                    : 'Tap Equip · Hold / Alt+Click Capypedia'}
                </span>
              </div>
            );
          })()}

          {/* Unified Personal Armor & Equipment Grid (Modular / Power / MK2 / Mech) */}
          {showArmorGridPanel && onEquipArmor && (
            <div className="mb-2">
              <CapytorioEquipmentGridPanel
                title="Personal Armor Grid"
                mode="armor"
                gridWidth={snap.equipmentEffects?.gridWidth ?? 0}
                gridHeight={snap.equipmentEffects?.gridHeight ?? 0}
                modules={(snap.equipmentGrid?.modules ?? []).map<UnifiedPlacedGridModule>(
                  (m, idx) => {
                    const spec = isEquipmentItemId(m.id) ? EQUIPMENT_GRID_SPECS[m.id] : null;
                    return {
                      key: `peq_${idx}_${m.id}_${m.x}_${m.y}`,
                      index: idx,
                      moduleId: m.id as EquipmentItemId,
                      x: m.x,
                      y: m.y,
                      w: spec?.width ?? 1,
                      h: spec?.height ?? 1,
                    };
                  }
                )}
                stats={{
                  powerGenKw: snap.equipmentEffects?.powerGenKw ?? 0,
                  powerDrawKw: snap.equipmentEffects?.powerDrawKw ?? 0,
                  storedEnergyMj: snap.equipmentEffects?.storedEnergyMj ?? 0,
                  batteryCapacityMj: snap.equipmentEffects?.batteryCapacityMj ?? 0,
                  shieldHp: snap.equipmentEffects?.shieldHp ?? 0,
                  maxShieldHp: snap.equipmentEffects?.maxShieldHp ?? 0,
                  walkSpeedMultiplier: snap.equipmentEffects?.walkSpeedMultiplier ?? 1.0,
                  beltImmunityActive: Boolean(snap.equipmentEffects?.beltImmunityActive),
                  jetpackHoverActive: Boolean(snap.equipmentEffects?.jetpackHoverActive),
                  nightVisionActive: Boolean(snap.equipmentEffects?.nightVisionActive),
                  beeportBots: snap.equipmentEffects?.personalBeeportBots ?? 0,
                  beeportRadius: snap.equipmentEffects?.personalBeeportRadius ?? 0,
                  toolbeltBonusSlots: snap.equipmentEffects?.toolbeltBonusSlots ?? 0,
                  personalLaserCount: snap.equipmentEffects?.personalLaserCount ?? 0,
                  dischargeDefenseCount: snap.equipmentEffects?.dischargeDefenseCount ?? 0,
                }}
                pocketItems={snap.pocketItems}
                freeBuildMode={snap.freeBuildMode}
                equippedArmorId={(snap.equipmentGrid?.armorId as ArmorVariantId | null) ?? null}
                onEquipArmor={(armorId) => onEquipArmor(armorId)}
                onInstallModule={(modId, x, y) => onInstallEquipmentModule?.(modId, x, y)}
                onRemoveModule={(mod) => onRemoveEquipmentModule?.(mod.x, mod.y)}
                onTriggerDischargeDefense={onTriggerDischargeDefense}
                compact
              />
            </div>
          )}

          {/* Single Unified Inventory Grid */}
          <div className="flex-1 min-h-0 flex flex-col">
            {unifiedInventory.entries.length === 0 ? (
              <div className="text-[10px] text-[#8e95a2] py-6 text-center space-y-2">
                <div>
                  {invSearchQuery.trim()
                    ? `No inventory items match "${invSearchQuery}"`
                    : 'No items in your inventory yet.'}
                </div>
                {!showAllInventoryItems && !invSearchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setShowAllInventoryItems(true)}
                    className={`px-2.5 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                  >
                    Show All Items
                  </button>
                )}
              </div>
            ) : (
              <div
                data-testid="capytorio-unified-inventory-grid"
                onWheel={(e) => e.stopPropagation()}
                className="grid grid-cols-[repeat(auto-fill,36px)] gap-1 max-h-[44vh] overflow-y-auto overscroll-contain touch-pan-y pr-0.5"
              >
                {unifiedInventory.entries.map((entry) => {
                  const { meta, count: qty, placeable } = entry;
                  const isEquipped =
                    snap.clipboard.toolState === 'off' && snap.selectedTool === meta.id;
                  const isSelectedInv = selectedInventoryEntryId
                    ? selectedInventoryEntryId === meta.id
                    : isEquipped;
                  const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
                  const resolvedColor = placeable?.tintHex
                    ? hexToCss(placeable.tintHex)
                    : meta.cssColor;
                  const openTip = (el: HTMLElement) => {
                    setFocusedInvText(`${meta.name} ×${qty}`);
                    showSlotTooltip(el, {
                      title: meta.name,
                      subtitle: placeable ? 'Placeable Entity' : meta.category,
                      description: placeable
                        ? CAPYTORIO_MACHINE_SPECS[placeable.baseType]?.description
                        : undefined,
                      machineType: placeable?.baseType,
                      variantItemId: meta.id,
                      itemShape: shape,
                      color: resolvedColor,
                      footprint: entry.footprint,
                      stockCount: qty,
                      hint: placeable
                        ? 'Tap Equip · Hold / Alt+Click Capypedia'
                        : 'Hold / Alt+Click Capypedia',
                    });
                  };
                  return (
                    <CapytorioSlotTile
                      key={`item-${meta.id}`}
                      mini
                      suppressNativeTitle
                      testId={`capytorio-inv-item-${meta.id}`}
                      label={meta.shortName}
                      title={`${meta.name} (×${qty})`}
                      count={qty}
                      selected={isSelectedInv}
                      dimmed={!snap.freeBuildMode && qty === 0 && !isSelectedInv}
                      machineType={placeable?.baseType}
                      variantItemId={meta.id}
                      itemShape={shape}
                      color={resolvedColor}
                      onMouseEnter={(e) => openTip(e.currentTarget)}
                      onFocus={(e) => openTip(e.currentTarget)}
                      onMouseLeave={() => {
                        setFocusedInvText(null);
                        hideSlotTooltip();
                      }}
                      onBlur={() => {
                        setFocusedInvText(null);
                        hideSlotTooltip();
                      }}
                      onLongPress={() => {
                        hideSlotTooltip();
                        onOpenPedia(meta.id);
                      }}
                      onClick={(e) => {
                        if (e.altKey) {
                          e.preventDefault();
                          hideSlotTooltip();
                          onOpenPedia(meta.id);
                          return;
                        }
                        setSelectedInventoryEntryId(meta.id);
                        setLastInteractedPane('inventory');
                        onSelectedPediaEntryChange?.(meta.id);
                        setFocusedInvText(`${meta.name} ×${qty}`);
                        onSelectTool(meta.id, true);
                        showToast(
                          placeable
                            ? `Equipped ${meta.name} into Quickbar Slot 1`
                            : `Pinned ${meta.name} to Quickbar Slot 1`
                        );
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Inventory Item Name & Inline Craft Bar */}
          {(() => {
            const activeInvId =
              selectedInventoryEntryId ??
              (snap.selectedTool &&
              snap.selectedTool !== 'none' &&
              snap.selectedTool !== 'mine' &&
              snap.selectedTool !== 'demolish'
                ? snap.selectedTool
                : null) ??
              unifiedInventory.entries[0]?.meta.id ??
              null;
            if (!activeInvId) return null;
            const activeMeta = getCapytorioItemMeta(activeInvId as CapytorioItemId);
            const activeQty = snap.pocketItems[activeInvId as CapytorioItemId] ?? 0;
            const activePlaceable =
              CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[activeInvId as CapytorioItemId];
            const invRecipe = findBestCraftRecipeForItem(
              pocketCraftableRecipes,
              activeInvId,
              snap.freeBuildMode
            );
            const invHandCraftable = isRecipeHandCraftable(invRecipe, snap.freeBuildMode);
            const invStation = invRecipe ? resolveCraftRecipeStation(invRecipe) : null;
            const maxInvCraft = invRecipe
              ? computeMaxCraftableForRecipe(snap.pocketItems, invRecipe, snap.freeBuildMode)
              : 0;
            const canInvCraft = maxInvCraft > 0;
            return (
              <div
                data-testid="capytorio-inv-detail-bar"
                className="pt-2 border-t border-[#2b2e35] space-y-1.5 text-[10px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                  <span
                    data-testid="capytorio-inv-selected-name"
                    className="text-xs font-bold text-[#f4b054] truncate"
                  >
                    {activeMeta.name}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono tabular-nums text-[#9aa0ac]">
                      In pocket: {activeQty}
                      {invRecipe ? ` · ×${invRecipe.resultCount} · ${invRecipe.craftTimeSec}s` : ''}
                    </span>
                    <button
                      type="button"
                      data-testid="capytorio-inv-pin-quickbar"
                      onClick={() => {
                        onSelectTool(activeInvId, true);
                        showToast(
                          activePlaceable
                            ? `Equipped ${activeMeta.name} into Quickbar Slot 1`
                            : `Pinned ${activeMeta.name} to Quickbar Slot 1`
                        );
                      }}
                      className={`px-2 py-0.5 rounded-[2px] font-mono text-[9.5px] cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                    >
                      {activePlaceable ? 'Equip' : '+ Quick Slot'}
                    </button>
                  </div>
                </div>
                {snap.freeBuildMode && onGrantFreeItem && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="px-1.5 py-0.5 rounded-[2px] bg-amber-500/15 border border-amber-400/50 text-amber-300 font-mono text-[9.5px]">
                      Free Build · Spawn any item
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid="capytorio-inv-free-grant-10"
                        onClick={() => onGrantFreeItem(activeInvId as CapytorioItemId, 10)}
                        className="px-2 py-0.5 rounded-[2px] font-mono font-semibold bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/65 text-amber-200 cursor-pointer"
                      >
                        +10 Free
                      </button>
                      <button
                        type="button"
                        data-testid="capytorio-inv-free-grant-50"
                        onClick={() => onGrantFreeItem(activeInvId as CapytorioItemId, 50)}
                        className="px-2 py-0.5 rounded-[2px] font-mono bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 cursor-pointer"
                      >
                        +50 Free
                      </button>
                    </div>
                  </div>
                )}
                {invRecipe && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {snap.freeBuildMode && invHandCraftable ? (
                        <span className="px-1.5 py-0.5 rounded-[2px] font-mono bg-amber-500/15 border border-amber-400/50 text-amber-300">
                          Free Build · No ingredients needed
                        </span>
                      ) : (
                        <>
                          {invRecipe.ingredients.map((ing) => {
                            const have = snap.pocketItems[ing.item] ?? 0;
                            const ok = have >= ing.count;
                            return (
                              <span
                                key={ing.item}
                                className={`px-1.5 py-0.5 rounded-[2px] font-mono tabular-nums border ${
                                  ok
                                    ? 'bg-[#162518] border-[#45b649]/65 text-[#86ef92]'
                                    : 'bg-[#261616] border-[#d9483b]/65 text-[#f2857c]'
                                }`}
                              >
                                {have}/{ing.count} {getCapytorioItemMeta(ing.item).shortName}
                              </span>
                            );
                          })}
                          {(invRecipe.fluidIngredients ?? []).map((fIng) => (
                            <span
                              key={fIng.fluid}
                              className="px-1.5 py-0.5 rounded-[2px] font-mono tabular-nums border bg-[#12202b] border-sky-400/50 text-sky-300"
                            >
                              {fIng.amount} {getCapytorioItemMeta(fIng.fluid).shortName}
                            </span>
                          ))}
                        </>
                      )}
                    </div>
                    {invHandCraftable ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-testid="capytorio-inv-craft-btn-1"
                          disabled={!canInvCraft}
                          onClick={() => onCraftRecipe(invRecipe.id, 1, true)}
                          className={`px-2.5 py-1 rounded-[2px] font-mono font-semibold border ${
                            canInvCraft
                              ? 'bg-[#243426] hover:bg-[#2f4532] border-[#45b649]/75 text-[#86ef92] cursor-pointer'
                              : 'bg-[#1a1d22] border-[#2f333d] text-[#666d7a] cursor-not-allowed'
                          }`}
                        >
                          {snap.freeBuildMode ? 'Free' : 'Craft'}
                        </button>
                        <button
                          type="button"
                          data-testid="capytorio-inv-craft-btn-5"
                          disabled={!canInvCraft}
                          onClick={() => onCraftRecipe(invRecipe.id, 5, false)}
                          className={`px-2.5 py-1 rounded-[2px] font-mono ${
                            canInvCraft
                              ? `${CAPYTORIO_BTN_ACTIVE} cursor-pointer`
                              : 'bg-[#1a1d22] border border-[#2f333d] text-[#666d7a] cursor-not-allowed'
                          }`}
                        >
                          ×5
                        </button>
                        <button
                          type="button"
                          data-testid="capytorio-inv-craft-btn-all"
                          disabled={!canInvCraft}
                          onClick={() =>
                            onCraftRecipe(invRecipe.id, snap.freeBuildMode ? 50 : 9999, false)
                          }
                          className={`px-2 py-1 rounded-[2px] font-mono ${
                            canInvCraft
                              ? `${CAPYTORIO_BTN_IDLE} cursor-pointer`
                              : 'bg-[#1a1d22] border border-[#2f333d] text-[#666d7a] cursor-not-allowed'
                          }`}
                        >
                          {snap.freeBuildMode
                            ? '×50'
                            : `All${maxInvCraft > 0 ? ` (${maxInvCraft})` : ''}`}
                        </button>
                      </div>
                    ) : (
                      invStation && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-1.5 py-0.5 rounded-[2px] font-mono bg-[#192230] border border-[#4a6280]/75 text-[#a7c4e6]">
                            Made in: {invStation.stationLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenPedia(activeInvId)}
                            className={`px-2 py-0.5 rounded-[2px] font-mono text-[9.5px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                          >
                            Capypedia
                          </button>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* RIGHT PANE: Tabbed Crafting Workbench */}
        <div
          className={`${
            drawerTab === 'craft' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 flex-col justify-between gap-2 ${CAPYTORIO_WELL} p-2.5`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b2e35] pb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#f4b054] shrink-0">
                Crafting
              </span>
              <div className="relative flex-1 min-w-[120px] max-w-[190px]">
                <Search className="w-3 h-3 text-[#8e95a2] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={craftSearchInputRef}
                  type="text"
                  value={craftSearchQuery}
                  onChange={(e) => setCraftSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && craftSearchQuery) {
                      e.stopPropagation();
                      setCraftSearchQuery('');
                    }
                  }}
                  data-testid="capytorio-craft-search"
                  placeholder="Search recipes [Ctrl+F]..."
                  aria-label="Search Crafting Recipes"
                  className="w-full h-5 pl-5 pr-4 rounded-[2px] bg-[#101216] border border-[#2f333d] focus:border-[#e58926] outline-none text-[10px] text-[#eef1f5] placeholder-[#6c7382]"
                />
                {craftSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setCraftSearchQuery('')}
                    aria-label="Clear crafting search"
                    className="absolute right-1 top-1/2 -translate-y-1/2 text-[#8e95a2] hover:text-[#eef1f5] cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
              {(craftGroup !== 'lua' || Boolean(craftNeedle)) && (
                <div
                  role="group"
                  aria-label="Crafting recipes filter"
                  className="inline-flex items-center gap-1 shrink-0"
                >
                  <button
                    type="button"
                    data-testid="capytorio-craft-filter-all"
                    aria-pressed={Boolean(craftNeedle) || !showOnlyCraftable}
                    onClick={() => setShowOnlyCraftable(false)}
                    className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                      Boolean(craftNeedle) || !showOnlyCraftable
                        ? CAPYTORIO_BTN_ACTIVE
                        : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    All ({craftCatalog.totalInViewCount})
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-craft-filter-craftable"
                    aria-pressed={!craftNeedle && showOnlyCraftable}
                    onClick={() => {
                      if (craftNeedle) setCraftSearchQuery('');
                      setShowOnlyCraftable(true);
                    }}
                    className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                      !craftNeedle && showOnlyCraftable ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    Craftable ({craftCatalog.craftableCount})
                  </button>
                </div>
              )}
            </div>

            {/* Category Tabs */}
            <div className="flex flex-wrap gap-1">
              {CAPYTORIO_CRAFT_GROUP_TABS.map((tab) => {
                const active = !craftNeedle && craftGroup === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`capytorio-craft-tab-${tab.id}`}
                    onClick={() => {
                      setCraftSearchQuery('');
                      setCraftGroup(tab.id);
                      if (tab.id !== 'lua') {
                        setLastInteractedPane('craft');
                      } else {
                        // Lazily fetch full raw .lua sources when opening the Mod .lua tab after JSON manifest boot
                        void reloadCapytorioLuaFromServer(false).then((info) => {
                          setLuaCatalogInfo(info);
                        });
                      }
                    }}
                    className={`px-2 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer ${
                      active ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Active Category Grid (Tapping selects the item first; press Craft below to build) */}
            {craftGroup === 'lua' && !craftNeedle ? (
              <div className="p-2.5 rounded-[2px] bg-[#121417] border border-[#2d3038] space-y-2 text-[11px]">
                <div className="font-mono text-[#d4d7de]">
                  Active .lua Catalog:{' '}
                  <span className="text-[#f4b054]">
                    {luaCatalogInfo.sourceMode === 'custom_override'
                      ? 'Custom Upload'
                      : luaCatalogInfo.sourceMode === 'live_server'
                        ? 'Live ./data/capytorio/*.lua'
                        : 'Bundled .lua'}
                  </span>{' '}
                  ({luaCatalogInfo.recipeCount} recipes · {luaCatalogInfo.techCount} techs)
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={recipeLuaInputRef}
                    type="file"
                    accept=".lua,.txt"
                    data-testid="capytorio-upload-recipe-lua-input"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const text = await file.text();
                      const info = setCustomCapytorioLuaSources(text, undefined);
                      setLuaCatalogInfo(info);
                      showToast(`Loaded recipe.lua (${info.recipeCount} recipes)`);
                    }}
                  />
                  <input
                    ref={techLuaInputRef}
                    type="file"
                    accept=".lua,.txt"
                    data-testid="capytorio-upload-tech-lua-input"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const text = await file.text();
                      const info = setCustomCapytorioLuaSources(undefined, text);
                      setLuaCatalogInfo(info);
                      showToast(`Loaded technology.lua (${info.techCount} techs)`);
                    }}
                  />
                  <button
                    type="button"
                    data-testid="capytorio-reload-lua-btn"
                    onClick={async () => {
                      const info = await reloadCapytorioLuaFromServer(true);
                      setLuaCatalogInfo(info);
                      showToast(`Reloaded .lua (${info.recipeCount} recipes)`);
                    }}
                    className={`px-2.5 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                  >
                    Reload .lua
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-upload-recipe-lua-btn"
                    onClick={() => recipeLuaInputRef.current?.click()}
                    className={`px-2.5 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                  >
                    Load recipe.lua
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-upload-tech-lua-btn"
                    onClick={() => techLuaInputRef.current?.click()}
                    className={`px-2.5 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                  >
                    Load tech.lua
                  </button>
                  {luaCatalogInfo.sourceMode === 'custom_override' && (
                    <button
                      type="button"
                      data-testid="capytorio-reset-lua-btn"
                      onClick={async () => {
                        const info = await resetCustomCapytorioLuaSources();
                        setLuaCatalogInfo(info);
                        showToast('Restored default .lua files');
                      }}
                      className="px-2.5 py-1 rounded-[2px] bg-[#3a1c1c] hover:bg-[#4e2424] border border-[#d9483b]/70 text-[#fca5a5] text-[10px] font-semibold cursor-pointer"
                    >
                      Reset .lua
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div
                onWheel={(e) => e.stopPropagation()}
                className="grid grid-cols-[repeat(auto-fill,36px)] gap-1 max-h-[36vh] overflow-y-auto overscroll-contain touch-pan-y pr-0.5"
              >
                {craftCatalog.recipes.map((rec) => {
                  const outMeta = getCapytorioItemMeta(rec.result);
                  const handCraftable = isRecipeHandCraftable(rec, snap.freeBuildMode);
                  const station = resolveCraftRecipeStation(rec);
                  const ingEntries = [
                    ...rec.ingredients.map((i) => ({
                      id: i.item,
                      name: getCapytorioItemMeta(i.item).name,
                      have: snap.pocketItems[i.item] ?? 0,
                      need: i.count,
                    })),
                    ...(rec.fluidIngredients ?? []).map((f) => ({
                      id: f.fluid,
                      name: getCapytorioItemMeta(f.fluid).name,
                      have: 0,
                      need: f.amount,
                      isFluid: true,
                    })),
                  ];
                  const canAfford =
                    computeMaxCraftableForRecipe(snap.pocketItems, rec, snap.freeBuildMode) > 0;
                  const isSelected = detailRecipe?.id === rec.id;
                  const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[rec.result];
                  const shape =
                    outMeta.shape ?? resolveCapytorioItemShape(outMeta.id, outMeta.category);
                  const resolvedColor = placeable?.tintHex
                    ? hexToCss(placeable.tintHex)
                    : outMeta.cssColor;
                  const fp = placeable
                    ? getCapytorioFootprint(placeable.baseType, rec.result)
                    : null;
                  const stockCount = snap.pocketItems[rec.result] ?? 0;
                  const openTip = (el: HTMLElement) =>
                    showSlotTooltip(el, {
                      title: rec.name,
                      subtitle: !handCraftable
                        ? `Made in ${station.stationLabel}`
                        : placeable
                          ? 'Placeable Entity'
                          : outMeta.category,
                      description: placeable
                        ? CAPYTORIO_MACHINE_SPECS[placeable.baseType]?.description
                        : !handCraftable
                          ? `${station.hint}. Cannot be crafted by hand.`
                          : undefined,
                      machineType: placeable?.baseType,
                      variantItemId: rec.result,
                      itemShape: shape,
                      color: resolvedColor,
                      footprint: fp ? `${fp.width}×${fp.height}` : undefined,
                      stockCount,
                      outputCount: rec.resultCount,
                      craftTimeSec: rec.craftTimeSec,
                      ingredients: ingEntries,
                      hint:
                        snap.freeBuildMode && handCraftable
                          ? 'Free Build · Instant zero-cost craft · Hold / Alt+Click Capypedia'
                          : !handCraftable
                            ? `${station.hint} · Hold / Alt+Click Capypedia`
                            : 'Tap Select · Press Craft below · Hold / Alt+Click Capypedia',
                    });
                  return (
                    <CapytorioSlotTile
                      key={rec.id}
                      mini
                      suppressNativeTitle
                      testId={`capytorio-craft-recipe-${rec.id}`}
                      label={outMeta.shortName}
                      title={
                        handCraftable
                          ? `Select ${rec.name} (×${rec.resultCount})`
                          : `Select ${rec.name} (×${rec.resultCount} · Made in ${station.stationLabel})`
                      }
                      count={`×${rec.resultCount}`}
                      selected={isSelected}
                      dimmed={!handCraftable && !isSelected}
                      accent={handCraftable ? (canAfford ? 'craftable' : 'missing') : 'machine'}
                      machineType={placeable?.baseType}
                      variantItemId={rec.result}
                      itemShape={shape}
                      color={resolvedColor}
                      onMouseEnter={(e) => {
                        setHoveredCraftRecipeId(rec.id);
                        openTip(e.currentTarget);
                      }}
                      onFocus={(e) => {
                        setHoveredCraftRecipeId(rec.id);
                        openTip(e.currentTarget);
                      }}
                      onMouseLeave={() => {
                        setHoveredCraftRecipeId((cur) => (cur === rec.id ? null : cur));
                        hideSlotTooltip();
                      }}
                      onBlur={() => {
                        setHoveredCraftRecipeId((cur) => (cur === rec.id ? null : cur));
                        hideSlotTooltip();
                      }}
                      onLongPress={() => {
                        hideSlotTooltip();
                        onOpenPedia(rec.result);
                      }}
                      onClick={(e) => {
                        if (e.altKey) {
                          e.preventDefault();
                          hideSlotTooltip();
                          onOpenPedia(rec.result);
                          return;
                        }
                        setSelectedCraftRecipeId(rec.id);
                        setLastInteractedPane('craft');
                        onSelectedPediaEntryChange?.(rec.result);
                      }}
                    />
                  );
                })}
                {craftCatalog.recipes.length === 0 && (
                  <div className="col-span-full text-[10px] text-[#8e95a2] py-4 text-center space-y-1.5">
                    <div>
                      {craftNeedle
                        ? `No crafting recipes match "${craftSearchQuery}"`
                        : showOnlyCraftable
                          ? 'No craftable items in this category with your current ingredients.'
                          : 'No unlocked recipes in this category.'}
                    </div>
                    {showOnlyCraftable && !craftNeedle && (
                      <button
                        type="button"
                        onClick={() => setShowOnlyCraftable(false)}
                        className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                      >
                        Show All Recipes
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Highlighted / Selected Recipe Name, Ingredients & Craft Action Bar */}
          {highlightedRecipe &&
            detailRecipe &&
            (craftGroup !== 'lua' || Boolean(craftNeedle)) &&
            (() => {
              const shownRecipe = highlightedRecipe;
              const shownHandCraftable = isRecipeHandCraftable(shownRecipe, snap.freeBuildMode);
              const detailHandCraftable = isRecipeHandCraftable(detailRecipe, snap.freeBuildMode);
              const shownStation = resolveCraftRecipeStation(shownRecipe);
              const maxCraftable = computeMaxCraftableForRecipe(
                snap.pocketItems,
                detailRecipe,
                snap.freeBuildMode
              );
              const canCraft = detailHandCraftable && maxCraftable > 0;
              const shownStock = snap.pocketItems[shownRecipe.result] ?? 0;
              const shownPlaceable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[shownRecipe.result];
              const shownFp = shownPlaceable
                ? getCapytorioFootprint(shownPlaceable.baseType, shownRecipe.result)
                : null;
              return (
                <div
                  data-testid="capytorio-craft-detail-bar"
                  className="pt-2 border-t border-[#2b2e35] space-y-1.5 text-[10px]"
                >
                  {/* Dedicated prominent highlighted recipe title line */}
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        data-testid="capytorio-craft-highlighted-name"
                        className="text-xs font-bold text-[#f4b054] truncate"
                      >
                        {shownRecipe.name}
                      </span>
                      {!shownHandCraftable && (
                        <span
                          data-testid="capytorio-craft-station-badge"
                          className="px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] bg-[#192230] border border-[#4a6280]/75 text-[#a7c4e6] whitespace-nowrap shrink-0"
                        >
                          Made in: {shownStation.stationLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-[#9aa0ac] shrink-0">
                      ×{shownRecipe.resultCount} · {shownRecipe.craftTimeSec}s
                      {shownFp ? ` · ${shownFp.width}×${shownFp.height}` : ''}
                      {` · In pocket: ${shownStock}`}
                    </span>
                  </div>

                  {/* Ingredients & Craft / Machine-Only Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {snap.freeBuildMode && shownHandCraftable ? (
                        <span className="px-1.5 py-0.5 rounded-[2px] font-mono bg-amber-500/15 border border-amber-400/50 text-amber-300">
                          Free Build · No ingredients needed
                        </span>
                      ) : (
                        <>
                          {shownRecipe.ingredients.map((ing) => {
                            const have = snap.pocketItems[ing.item] ?? 0;
                            const ok = have >= ing.count;
                            return (
                              <span
                                key={ing.item}
                                className={`px-1.5 py-0.5 rounded-[2px] font-mono tabular-nums border ${
                                  ok
                                    ? 'bg-[#162518] border-[#45b649]/65 text-[#86ef92]'
                                    : 'bg-[#261616] border-[#d9483b]/65 text-[#f2857c]'
                                }`}
                              >
                                {have}/{ing.count} {getCapytorioItemMeta(ing.item).shortName}
                              </span>
                            );
                          })}
                          {(shownRecipe.fluidIngredients ?? []).map((fIng) => (
                            <span
                              key={fIng.fluid}
                              className="px-1.5 py-0.5 rounded-[2px] font-mono tabular-nums border bg-[#12202b] border-sky-400/50 text-sky-300"
                            >
                              {fIng.amount} {getCapytorioItemMeta(fIng.fluid).shortName}
                            </span>
                          ))}
                        </>
                      )}
                    </div>
                    {shownHandCraftable ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-testid="capytorio-craft-btn-1"
                          disabled={!canCraft}
                          onClick={() => onCraftRecipe(detailRecipe.id, 1, true)}
                          className={`px-2.5 py-1 rounded-[2px] font-mono font-semibold border ${
                            canCraft
                              ? 'bg-[#243426] hover:bg-[#2f4532] border-[#45b649]/75 text-[#86ef92] cursor-pointer'
                              : 'bg-[#1a1d22] border-[#2f333d] text-[#666d7a] cursor-not-allowed'
                          }`}
                        >
                          {snap.freeBuildMode ? 'Free' : 'Craft'}
                        </button>
                        <button
                          type="button"
                          data-testid="capytorio-craft-btn-5"
                          disabled={!canCraft}
                          onClick={() => onCraftRecipe(detailRecipe.id, 5, false)}
                          className={`px-2.5 py-1 rounded-[2px] font-mono ${
                            canCraft
                              ? `${CAPYTORIO_BTN_ACTIVE} cursor-pointer`
                              : 'bg-[#1a1d22] border border-[#2f333d] text-[#666d7a] cursor-not-allowed'
                          }`}
                        >
                          ×5
                        </button>
                        <button
                          type="button"
                          data-testid="capytorio-craft-btn-all"
                          disabled={!canCraft}
                          onClick={() =>
                            onCraftRecipe(detailRecipe.id, snap.freeBuildMode ? 50 : 9999, false)
                          }
                          className={`px-2 py-1 rounded-[2px] font-mono ${
                            canCraft
                              ? `${CAPYTORIO_BTN_IDLE} cursor-pointer`
                              : 'bg-[#1a1d22] border border-[#2f333d] text-[#666d7a] cursor-not-allowed'
                          }`}
                        >
                          {snap.freeBuildMode
                            ? '×50'
                            : `All${maxCraftable > 0 ? ` (${maxCraftable})` : ''}`}
                        </button>
                      </div>
                    ) : (
                      <div
                        data-testid="capytorio-craft-machine-only-notice"
                        className="flex flex-wrap items-center gap-1.5 shrink-0"
                      >
                        <span className="text-[10px] font-mono text-[#a7c4e6]">
                          {shownStation.hint} · Cannot hand-craft
                        </span>
                        <button
                          type="button"
                          data-testid="capytorio-craft-machine-pedia-btn"
                          onClick={() => onOpenPedia(detailRecipe.result)}
                          className={`px-2 py-0.5 rounded-[2px] font-mono text-[9.5px] cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                        >
                          Capypedia
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
        </div>
      </div>
    </div>
  );
});
