import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  Bot,
  Eye,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  ARMOR_GRID_DIMENSIONS,
  ARMOR_VARIANT_IDS,
  EQUIPMENT_GRID_MODULE_IDS,
  EQUIPMENT_GRID_SPECS,
  canPlaceEquipmentInRectGrid,
  findFirstFitInRectGrid,
  isEquipmentItemId,
  type ArmorVariantId,
  type EquipmentItemId,
  type RectGridModuleLike,
} from '../../engine/capytorio/CapytorioEquipmentGrid';
import {
  getCapytorioItemMeta,
  resolveCapytorioItemShape,
  type CapytorioItemId,
} from '../../engine/CapytorioData';
import { CapytorioItemIcon } from '../CapytorioSlotIcon';
import { FACTORIO_BTN_ACTIVE, FACTORIO_BTN_IDLE } from './CapytorioTooltip';

const EquipmentIcon: React.FC<{ itemId: CapytorioItemId; size?: number }> = ({
  itemId,
  size = 16,
}) => {
  const meta = getCapytorioItemMeta(itemId);
  const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
  return <CapytorioItemIcon itemId={itemId} shape={shape} color={meta.cssColor} size={size} />;
};

export interface UnifiedPlacedGridModule {
  key: string;
  index: number;
  moduleId: EquipmentItemId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CapytorioEquipmentGridStatsSummary {
  powerGenKw: number;
  powerDrawKw: number;
  storedEnergyMj: number;
  batteryCapacityMj: number;
  shieldHp: number;
  maxShieldHp: number;
  walkSpeedMultiplier: number;
  beltImmunityActive: boolean;
  jetpackHoverActive: boolean;
  nightVisionActive: boolean;
  roboportBots: number;
  roboportRadius: number;
  toolbeltBonusSlots: number;
  personalLaserCount: number;
  dischargeDefenseCount: number;
}

export interface CapytorioEquipmentGridPanelProps {
  title: string;
  mode: 'armor' | 'vehicle';
  gridWidth: number;
  gridHeight: number;
  modules: readonly UnifiedPlacedGridModule[];
  stats: CapytorioEquipmentGridStatsSummary;
  pocketItems: Partial<Record<CapytorioItemId, number>>;
  freeBuildMode: boolean;
  equippedArmorId?: ArmorVariantId | null;
  onEquipArmor?: (armorId: ArmorVariantId | null) => void;
  onInstallModule: (moduleId: EquipmentItemId, x?: number, y?: number) => void;
  onRemoveModule: (mod: UnifiedPlacedGridModule) => void;
  onTriggerDischargeDefense?: () => void;
  compact?: boolean;
}

const CATEGORY_BORDER: Record<string, string> = {
  power: 'border-[#f59e0b]/70 bg-[#2a2114]',
  battery: 'border-[#38bdf8]/70 bg-[#142330]',
  mobility: 'border-[#a78bfa]/70 bg-[#211a30]',
  utility: 'border-[#4ade80]/70 bg-[#142a1e]',
  defense: 'border-[#fb7185]/70 bg-[#30161e]',
};

export const CapytorioEquipmentGridPanel: React.FC<CapytorioEquipmentGridPanelProps> = React.memo(
  ({
    title,
    mode,
    gridWidth,
    gridHeight,
    modules,
    stats,
    pocketItems,
    freeBuildMode,
    equippedArmorId = null,
    onEquipArmor,
    onInstallModule,
    onRemoveModule,
    onTriggerDischargeDefense,
    compact = false,
  }) => {
    const [selectedPaletteId, setSelectedPaletteId] = useState<EquipmentItemId | null>(null);
    const [focusedCell, setFocusedCell] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const gridRef = useRef<HTMLDivElement | null>(null);

    const rectModules = useMemo<RectGridModuleLike[]>(
      () => modules.map((m) => ({ x: m.x, y: m.y, w: m.w, h: m.h, moduleId: m.moduleId })),
      [modules]
    );

    const occupiedMap = useMemo(() => {
      const map = new Map<string, UnifiedPlacedGridModule>();
      for (let i = 0; i < modules.length; i++) {
        const m = modules[i];
        for (let dy = 0; dy < m.h; dy++) {
          for (let dx = 0; dx < m.w; dx++) {
            map.set(`${m.x + dx},${m.y + dy}`, m);
          }
        }
      }
      return map;
    }, [modules]);

    const focusCell = useCallback((nx: number, ny: number) => {
      setFocusedCell({ x: nx, y: ny });
      const el = gridRef.current?.querySelector<HTMLButtonElement>(
        `button[data-grid-x="${nx}"][data-grid-y="${ny}"]`
      );
      el?.focus();
    }, []);

    // Edge-aware Arrow-key spatial navigation (never hijacks browser scrolling at grid edges)
    const handleCellKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLButtonElement>, x: number, y: number) => {
        let nx = x;
        let ny = y;
        if (e.key === 'ArrowRight') nx = x + 1;
        else if (e.key === 'ArrowLeft') nx = x - 1;
        else if (e.key === 'ArrowDown') ny = y + 1;
        else if (e.key === 'ArrowUp') ny = y - 1;
        else return;

        if (nx < 0 || ny < 0 || nx >= gridWidth || ny >= gridHeight) {
          return;
        }
        e.preventDefault();
        focusCell(nx, ny);
      },
      [focusCell, gridHeight, gridWidth]
    );

    const energyPct =
      stats.batteryCapacityMj > 0
        ? Math.min(100, Math.round((stats.storedEnergyMj / stats.batteryCapacityMj) * 100))
        : 0;
    const shieldPct =
      stats.maxShieldHp > 0
        ? Math.min(100, Math.round((stats.shieldHp / stats.maxShieldHp) * 100))
        : 0;

    const handlePaletteClick = (eqId: EquipmentItemId) => {
      const stock = pocketItems[eqId as CapytorioItemId] ?? 0;
      if (!freeBuildMode && stock <= 0) return;
      if (selectedPaletteId === eqId) {
        // Second click auto-fits into grid immediately
        const fit = findFirstFitInRectGrid(gridWidth, gridHeight, rectModules, eqId);
        if (fit) {
          onInstallModule(eqId, fit.x, fit.y);
        }
        return;
      }
      setSelectedPaletteId(eqId);
    };

    const handleQuickInstall = (eqId: EquipmentItemId, e: React.MouseEvent) => {
      e.stopPropagation();
      const stock = pocketItems[eqId as CapytorioItemId] ?? 0;
      if (!freeBuildMode && stock <= 0) return;
      const fit = findFirstFitInRectGrid(gridWidth, gridHeight, rectModules, eqId);
      if (fit) {
        onInstallModule(eqId, fit.x, fit.y);
      }
    };

    const selectedSpec = selectedPaletteId ? EQUIPMENT_GRID_SPECS[selectedPaletteId] : null;
    const cellMinPx = compact ? 24 : 26;

    return (
      <div
        data-testid={`capytorio-equipment-grid-panel-${mode}`}
        className="rounded-[2px] bg-[#14171d] border border-[#2f3542] p-2 space-y-2 overscroll-contain"
      >
        {/* Header & Armor Selector */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10.5px] font-bold text-[#f4b054] tracking-wide uppercase">
              {title}
            </span>
            {gridWidth > 0 && gridHeight > 0 && (
              <span className="text-[9.5px] text-[#9aa0ac] tabular-nums">
                {gridWidth}×{gridHeight} · {modules.length} mod{modules.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          {stats.dischargeDefenseCount > 0 && onTriggerDischargeDefense && (
            <button
              type="button"
              data-testid="capytorio-equipment-discharge-btn"
              onClick={onTriggerDischargeDefense}
              className="h-6 px-2 rounded-[2px] bg-[#163a5c] hover:bg-[#1e4c78] border border-[#38bdf8] text-[#e0f2fe] text-[9.5px] font-semibold inline-flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f4b054]"
            >
              <Zap className="w-3 h-3 text-[#38bdf8]" />
              <span>Discharge (2 MJ)</span>
            </button>
          )}
        </div>

        {/* Personal Armor Selector */}
        {mode === 'armor' && onEquipArmor && (
          <div className="flex flex-wrap items-center gap-1">
            {ARMOR_VARIANT_IDS.map((armorId) => {
              const dims = ARMOR_GRID_DIMENSIONS[armorId];
              const isEquipped = equippedArmorId === armorId;
              const stock = pocketItems[armorId as CapytorioItemId] ?? 0;
              const canEquip = isEquipped || freeBuildMode || stock > 0;
              return (
                <button
                  key={armorId}
                  type="button"
                  data-testid={`capytorio-armor-btn-${armorId}`}
                  disabled={!canEquip}
                  onClick={() => onEquipArmor(isEquipped ? null : armorId)}
                  className={`min-h-[24px] px-1.5 py-0.5 rounded-[2px] text-[9.5px] inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-[#f4b054] ${
                    isEquipped
                      ? `${FACTORIO_BTN_ACTIVE} cursor-pointer`
                      : canEquip
                        ? `${FACTORIO_BTN_IDLE} cursor-pointer`
                        : 'bg-[#1a1d22] border border-[#2b2f38] text-[#5c6270] cursor-not-allowed'
                  }`}
                >
                  <EquipmentIcon itemId={armorId as CapytorioItemId} size={14} />
                  <span>
                    {getCapytorioItemMeta(armorId as CapytorioItemId).shortName} ({dims.width}×{dims.height})
                  </span>
                  {!isEquipped && !freeBuildMode && (
                    <span className="text-[8.5px] opacity-80">×{stock}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Live Telemetry & Bars */}
        {gridWidth > 0 && gridHeight > 0 ? (
          <>
            <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
              <div className="p-1.5 rounded-[2px] bg-[#101318] border border-[#282d38] space-y-1">
                <div className="flex items-center justify-between text-[#cbd5e1] tabular-nums">
                  <span className="inline-flex items-center gap-1 text-[#9aa0ac]">
                    <BatteryCharging className="w-3 h-3 text-[#38bdf8]" />
                    <span>Power</span>
                  </span>
                  <span>
                    +{Math.round(stats.powerGenKw)} / -{Math.round(stats.powerDrawKw)} kW
                  </span>
                </div>
                <div className="h-1.5 rounded-[1px] bg-[#222733] overflow-hidden">
                  <div
                    className="h-full bg-[#38bdf8] transition-[width] duration-150"
                    style={{ width: `${energyPct}%` }}
                  />
                </div>
                <div className="text-[8.5px] text-[#7dd3fc] tabular-nums">
                  Battery: {stats.storedEnergyMj.toFixed(1)} / {stats.batteryCapacityMj.toFixed(1)} MJ
                </div>
              </div>

              <div className="p-1.5 rounded-[2px] bg-[#101318] border border-[#282d38] space-y-1">
                <div className="flex items-center justify-between text-[#cbd5e1] tabular-nums">
                  <span className="inline-flex items-center gap-1 text-[#9aa0ac]">
                    <Shield className="w-3 h-3 text-[#60a5fa]" />
                    <span>Shield</span>
                  </span>
                  <span>
                    {Math.round(stats.shieldHp)} / {Math.round(stats.maxShieldHp)} HP
                  </span>
                </div>
                <div className="h-1.5 rounded-[1px] bg-[#222733] overflow-hidden">
                  <div
                    className="h-full bg-[#60a5fa] transition-[width] duration-150"
                    style={{ width: `${shieldPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[8.5px] text-[#a7f3d0]">
                  {stats.walkSpeedMultiplier > 1.01 && (
                    <span>+{Math.round((stats.walkSpeedMultiplier - 1) * 100)}% Spd</span>
                  )}
                  {stats.roboportBots > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[#86efac]">
                      <Bot className="w-2.5 h-2.5" />
                      {stats.roboportBots} ({stats.roboportRadius}t)
                    </span>
                  )}
                  {stats.nightVisionActive && (
                    <span className="inline-flex items-center gap-0.5 text-[#bbf7d0]">
                      <Eye className="w-2.5 h-2.5" />
                      NV
                    </span>
                  )}
                  {stats.toolbeltBonusSlots > 0 && (
                    <span className="text-[#fde68a]">+{stats.toolbeltBonusSlots} Slots</span>
                  )}
                  {stats.personalLaserCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[#fca5a5]">
                      <Sparkles className="w-2.5 h-2.5" />
                      Laser×{stats.personalLaserCount}
                    </span>
                  )}
                  {stats.beltImmunityActive && <span className="text-[#c4b5fd]">Belt-Imm</span>}
                  {stats.jetpackHoverActive && <span className="text-[#f4b054]">Jetpack</span>}
                </div>
              </div>
            </div>

            {/* Interactive 2D CSS Grid (role="grid" + roving tabindex + edge-aware Arrow navigation) */}
            <div className="overflow-x-auto pb-0.5 overscroll-contain">
              <div
                ref={gridRef}
                role="grid"
                aria-label={`${title} ${gridWidth} by ${gridHeight} equipment grid`}
                className="relative grid gap-[2px] p-1 rounded-[2px] bg-[#0c0e12] border border-[#2c3240] w-fit"
                style={{
                  gridTemplateColumns: `repeat(${gridWidth}, minmax(${cellMinPx}px, ${cellMinPx}px))`,
                  gridTemplateRows: `repeat(${gridHeight}, minmax(${cellMinPx}px, ${cellMinPx}px))`,
                }}
              >
                {/* Base empty cells */}
                {Array.from({ length: gridHeight }).map((_, y) =>
                  Array.from({ length: gridWidth }).map((__, x) => {
                    const occupant = occupiedMap.get(`${x},${y}`);
                    if (occupant) return null;
                    const canDrop = selectedPaletteId
                      ? canPlaceEquipmentInRectGrid(
                          gridWidth,
                          gridHeight,
                          rectModules,
                          selectedPaletteId,
                          x,
                          y
                        )
                      : false;
                    const isFocused = focusedCell.x === x && focusedCell.y === y;
                    return (
                      <button
                        key={`cell_${x}_${y}`}
                        type="button"
                        role="gridcell"
                        data-grid-x={x}
                        data-grid-y={y}
                        tabIndex={isFocused ? 0 : -1}
                        onFocus={() => setFocusedCell({ x, y })}
                        onKeyDown={(e) => handleCellKeyDown(e, x, y)}
                        onClick={() => {
                          if (selectedPaletteId && canDrop) {
                            onInstallModule(selectedPaletteId, x, y);
                          }
                        }}
                        title={
                          selectedSpec
                            ? canDrop
                              ? `Install ${selectedSpec.name} at (${x}, ${y})`
                              : `${selectedSpec.name} (${selectedSpec.width}×${selectedSpec.height}) does not fit at (${x}, ${y})`
                            : `Empty grid slot (${x}, ${y})`
                        }
                        style={{
                          gridColumn: `${x + 1} / span 1`,
                          gridRow: `${y + 1} / span 1`,
                        }}
                        className={`min-h-[24px] min-w-[24px] rounded-[2px] border text-[8px] transition-colors focus-visible:outline-2 focus-visible:outline-[#f4b054] ${
                          selectedPaletteId
                            ? canDrop
                              ? 'bg-[#153120] hover:bg-[#1f4d32] border-[#4ade80]/60 cursor-pointer'
                              : 'bg-[#151820] border-[#262b36] cursor-not-allowed opacity-70'
                            : 'bg-[#161922] border-[#252a36] hover:border-[#3c4354]'
                        }`}
                      />
                    );
                  })
                )}

                {/* Installed multi-cell equipment modules */}
                {modules.map((mod) => {
                  const spec = isEquipmentItemId(mod.moduleId)
                    ? EQUIPMENT_GRID_SPECS[mod.moduleId]
                    : null;
                  const borderTone = spec ? CATEGORY_BORDER[spec.category] : 'border-[#38bdf8]/60 bg-[#1a2230]';
                  const isFocused = focusedCell.x === mod.x && focusedCell.y === mod.y;
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      role="gridcell"
                      data-grid-x={mod.x}
                      data-grid-y={mod.y}
                      data-testid={`capytorio-eq-cell-${mod.moduleId}-${mod.x}-${mod.y}`}
                      tabIndex={isFocused ? 0 : -1}
                      onFocus={() => setFocusedCell({ x: mod.x, y: mod.y })}
                      onKeyDown={(e) => handleCellKeyDown(e, mod.x, mod.y)}
                      onClick={() => onRemoveModule(mod)}
                      title={`${spec?.name ?? mod.moduleId} (${mod.w}×${mod.h}) at (${mod.x}, ${mod.y}) — Click to remove to pocket`}
                      style={{
                        gridColumn: `${mod.x + 1} / span ${mod.w}`,
                        gridRow: `${mod.y + 1} / span ${mod.h}`,
                      }}
                      className={`min-h-[24px] min-w-[24px] rounded-[2px] border p-0.5 flex flex-col items-center justify-center gap-0.5 overflow-hidden cursor-pointer hover:brightness-125 hover:border-[#f87171] focus-visible:outline-2 focus-visible:outline-[#f4b054] ${borderTone}`}
                    >
                      <EquipmentIcon itemId={mod.moduleId as CapytorioItemId} size={mod.w >= 2 && mod.h >= 2 ? 20 : 14} />
                      {(mod.w >= 2 || mod.h >= 2) && (
                        <span className="text-[8px] leading-none text-[#e6e8ec] font-semibold truncate max-w-full px-0.5">
                          {spec?.shortLabel ?? mod.moduleId}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 16-Module Equipment Palette */}
            <div className="space-y-1 pt-1 border-t border-[#242935]">
              <div className="flex items-center justify-between text-[9px] text-[#9aa0ac]">
                <span>
                  {selectedSpec
                    ? `Selected: ${selectedSpec.name} (${selectedSpec.width}×${selectedSpec.height}) — tap a green grid slot or +Fit`
                    : 'Equipment Palette (16 modules) — tap a module to place or +Fit'}
                </span>
                {selectedPaletteId && (
                  <button
                    type="button"
                    onClick={() => setSelectedPaletteId(null)}
                    className="text-[#f4b054] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {EQUIPMENT_GRID_MODULE_IDS.map((eqId) => {
                  const spec = EQUIPMENT_GRID_SPECS[eqId];
                  const stock = pocketItems[eqId as CapytorioItemId] ?? 0;
                  const hasStock = freeBuildMode || stock > 0;
                  const canFit = findFirstFitInRectGrid(gridWidth, gridHeight, rectModules, eqId) !== null;
                  const isSelected = selectedPaletteId === eqId;
                  return (
                    <div
                      key={eqId}
                      className={`inline-flex items-center rounded-[2px] border text-[9px] ${
                        isSelected
                          ? 'border-[#f4b054] bg-[#2e2315]'
                          : hasStock
                            ? 'border-[#3a404e] bg-[#1e222b]'
                            : 'border-[#252933] bg-[#15181f] opacity-55'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!hasStock}
                        onClick={() => handlePaletteClick(eqId)}
                        title={`${spec.name} (${spec.width}×${spec.height})`}
                        className={`min-h-[24px] px-1.5 py-0.5 inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-[#f4b054] ${
                          hasStock ? 'text-[#e6e8ec] cursor-pointer hover:text-[#f4b054]' : 'text-[#646b78] cursor-not-allowed'
                        }`}
                      >
                        <EquipmentIcon itemId={eqId as CapytorioItemId} size={14} />
                        <span>{spec.shortLabel}</span>
                        <span className="text-[8px] text-[#9aa0ac]">
                          {spec.width}×{spec.height}
                        </span>
                        {!freeBuildMode && (
                          <span className="text-[8px] text-[#7dd3fc] tabular-nums">({stock})</span>
                        )}
                      </button>
                      {hasStock && canFit && (
                        <button
                          type="button"
                          onClick={(e) => handleQuickInstall(eqId, e)}
                          title={`Auto-fit ${spec.name} into first open slot`}
                          className="min-h-[24px] px-1 border-l border-[#343a47] text-[8.5px] font-bold text-[#86efac] hover:bg-[#1f3b28] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f4b054]"
                        >
                          +
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <div className="text-[9.5px] text-[#9aa0ac] py-1">
            {mode === 'armor'
              ? 'Equip Modular Armor (5×5), Power Armor (7×7), Power Armor MK2 (10×10), or Mech Armor (10×12) to unlock your Equipment Grid.'
              : 'This vehicle does not have an equipment grid.'}
          </div>
        )}
      </div>
    );
  }
);
