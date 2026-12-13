/**
 * Zero-allocation Alt-Mode badge resolver for Capytorio machines, recipes, filters,
 * chests, splitters, combinators, and fluid entities.
 */
import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  RECIPE_BY_ID,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioSmeltSpec,
  isCapytorioFluidId,
  isCapytorioFunctionalInserter,
  isCapytorioStorageChest,
  resolveCapytorioItemShape,
} from '../core/CapytorioData';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
} from '../sim/CapytorioFactoryEngine';
import type { CapytorioAltBadgeSpec } from './CapytorioAltIconRenderer';

export function populateAltBadgeForItem(
  itemId: string,
  keyPrefix: string,
  blacklist: boolean,
  out: CapytorioAltBadgeSpec
): void {
  const meta = getCapytorioItemMeta(itemId);
  out.key = `${keyPrefix}:${itemId}${blacklist ? ':blk' : ''}`;
  out.accentCss = meta.cssColor;
  out.warn = false;
  out.blacklist = blacklist;
  if (isCapytorioFluidId(itemId)) {
    const fSpec = CAPYTORIO_FLUID_SPECS[itemId];
    out.iconKind = 'fluid';
    out.machineType = '';
    out.variantItemId = itemId;
    out.itemShape = 'flask';
    out.accentCss = fSpec.cssColor;
    return;
  }
  const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[itemId];
  if (placeable) {
    out.iconKind = 'machine';
    out.machineType = placeable.baseType;
    out.variantItemId = itemId;
    out.itemShape = meta.shape ?? resolveCapytorioItemShape(itemId, meta.category);
  } else {
    out.iconKind = 'item';
    out.itemShape = meta.shape ?? resolveCapytorioItemShape(itemId, meta.category);
    out.machineType = '';
    out.variantItemId = itemId;
  }
}

export function populateCapytorioAltBadgeSpec(
  engine: CapytorioFactoryEngine,
  m: CapytorioMachine,
  out: CapytorioAltBadgeSpec
): boolean {
  out.warn = false;
  out.blacklist = false;
  if (m.variantItemId === 'display_panel' && m.displayPanelConfig?.showInAltMode !== false) {
    const iconId = m.activeDisplayIcon ?? m.displayPanelConfig?.iconItemId;
    if (iconId) {
      populateAltBadgeForItem(iconId, 'display', false, out);
      return true;
    }
  }
  out.machineType = '';
  out.variantItemId = '';

  // High-priority FFF-442 fluid mixing conflict alert
  if (engine.fluidNetwork.hasMixingWarningForMachine(m.id)) {
    const activeFluid = engine.fluidNetwork.getPrimaryFluidIdForMachine(m.id);
    out.key = `warn:fluidmix:${activeFluid ?? 'mix'}`;
    out.iconKind = 'warn_fluid_mix';
    out.variantItemId = activeFluid ?? 'crude_oil';
    out.accentCss = activeFluid ? CAPYTORIO_FLUID_SPECS[activeFluid].cssColor : '#f97316';
    out.warn = true;
    return true;
  }

  // High-priority operational alerts (variant-aware power demand)
  if (getCapytorioMachineBasePowerDemandMw(m) > 0 && engine.powerEfficiency <= 0.05) {
    out.key = 'warn:nopwr';
    out.iconKind = 'warn_power';
    out.accentCss = '#ef4444';
    out.warn = true;
    return true;
  }
  if (m.type === 'boiler' || m.type === 'generator') {
    if (m.variantItemId === 'solar_panel') {
      out.key = 'gen:solar';
      out.iconKind = 'machine';
      out.machineType = 'generator';
      out.variantItemId = 'solar_panel';
      out.accentCss = '#38bdf8';
      return true;
    }
    if (m.variantItemId === 'accumulator') {
      out.key = 'gen:accum';
      out.iconKind = 'machine';
      out.machineType = 'generator';
      out.variantItemId = 'accumulator';
      out.accentCss = '#22d3ee';
      return true;
    }
    if (m.variantItemId === 'nuclear_reactor') {
      out.key = 'gen:nuclear';
      out.iconKind = 'machine';
      out.machineType = 'generator';
      out.variantItemId = 'nuclear_reactor';
      out.accentCss = '#34d399';
      return true;
    }
    if (
      (m.variantItemId === 'steam_engine' || m.variantItemId === 'steam_turbine') &&
      m.hasSteamConnection
    ) {
      if ((m.steamSupplyMw ?? 0) <= 0.001) {
        out.key = 'warn:nosteam';
        out.iconKind = 'warn_steam';
        out.accentCss = '#38bdf8';
        out.warn = true;
        return true;
      }
      out.key = 'fluid:steam';
      out.iconKind = 'fluid';
      out.variantItemId = 'steam';
      out.accentCss = CAPYTORIO_FLUID_SPECS.steam.cssColor;
      return true;
    }
    if (m.fuelTimer <= 0) {
      out.key = 'warn:nofuel';
      out.iconKind = 'warn_fuel';
      out.accentCss = '#f59e0b';
      out.warn = true;
      return true;
    }
  }
  if (m.type === 'drill') {
    if (m.variantItemId === 'offshore_pump') {
      out.key = 'fluid:water';
      out.iconKind = 'fluid';
      out.variantItemId = 'water';
      out.accentCss = CAPYTORIO_FLUID_SPECS.water.cssColor;
      return true;
    }
    const fp = engine.getMachineFootprint(m);
    const ore = engine.findFirstOreInMiningArea(
      m.gx,
      m.gz,
      fp.width,
      fp.height,
      m.variantItemId,
      m.variantItemId === 'pumpjack' ? 'oil' : 'solid'
    );
    if (!ore) {
      out.key = 'warn:noore';
      out.iconKind = 'warn_ore';
      out.accentCss = '#f59e0b';
      out.warn = true;
      return true;
    }
    populateAltBadgeForItem(ore.resource, 'drill', false, out);
    return true;
  }
  if (m.type === 'assembler' && m.recipeId) {
    const rec = RECIPE_BY_ID.get(m.recipeId);
    if (rec) {
      populateAltBadgeForItem(rec.result, 'asm', false, out);
      return true;
    }
  }
  if (m.type === 'furnace') {
    let outItem: string | null = null;
    for (const k in m.outputBuffer) {
      if ((m.outputBuffer[k] ?? 0) > 0) {
        outItem = k;
        break;
      }
    }
    if (!outItem) {
      for (const k in m.inputBuffer) {
        if ((m.inputBuffer[k] ?? 0) > 0) {
          const spec = getCapytorioSmeltSpec(k);
          if (spec) {
            outItem = spec.result;
            break;
          }
        }
      }
    }
    if (outItem) {
      populateAltBadgeForItem(outItem, 'furn', false, out);
      return true;
    }
    return false;
  }
  if (m.type === 'splitter') {
    const inP = m.splitterInputPriority ?? 'none';
    const outP = m.splitterOutputPriority ?? 'none';
    const filt = m.splitterFilterItem ?? null;
    if (!filt && inP === 'none' && outP === 'none') return false;
    if (filt) {
      populateAltBadgeForItem(filt, 'split', false, out);
      return true;
    }
    out.key = 'split:prio';
    out.iconKind = 'prio_split';
    out.accentCss = '#facc15';
    return true;
  }
  if (m.type === 'inserter') {
    if (!isCapytorioFunctionalInserter(m)) return false;
    const filters = m.inserterFilters;
    const hasFilters = Boolean(filters && filters.length > 0);
    const reach = getCapytorioInserterReach(m.variantItemId);
    const stackLim = m.inserterStackLimit ?? null;
    if (!hasFilters && reach < 2 && stackLim === null) return false;
    if (hasFilters && filters) {
      populateAltBadgeForItem(
        filters[0],
        'ins',
        m.inserterFilterMode === 'blacklist',
        out
      );
      return true;
    }
    out.key = reach === 2 ? 'ins:long' : 'ins:stack';
    out.iconKind = reach === 2 ? 'long_inserter' : 'stack_cap';
    out.accentCss = reach === 2 ? '#ef4444' : '#38bdf8';
    return true;
  }
  if (m.type === 'chest') {
    if (m.variantItemId === 'pipe') {
      engine.ensureFluidNetworkSynced();
      if (!engine.fluidNetwork.isPipeAltBadgeAnchor(m.id)) return false;
      const fluidId = engine.fluidNetwork.getPrimaryFluidIdForMachine(m.id);
      if (!fluidId) return false;
      out.key = `fluid:${fluidId}`;
      out.iconKind = 'fluid';
      out.variantItemId = fluidId;
      out.accentCss = CAPYTORIO_FLUID_SPECS[fluidId].cssColor;
      return true;
    }
    if (m.variantItemId === 'pipe_to_ground' || m.variantItemId === 'storage_tank') {
      engine.ensureFluidNetworkSynced();
      const fluidId = engine.fluidNetwork.getPrimaryFluidIdForMachine(m.id);
      if (!fluidId) return false;
      out.key = `fluid:${fluidId}`;
      out.iconKind = 'fluid';
      out.variantItemId = fluidId;
      out.accentCss = CAPYTORIO_FLUID_SPECS[fluidId].cssColor;
      return true;
    }
    if (m.variantItemId === 'pump') {
      engine.ensureFluidNetworkSynced();
      const fluidId = m.pumpFilterFluidId ?? engine.fluidNetwork.getActiveFluidIdForMachine(m.id);
      if (fluidId) {
        out.key = `fluid:${fluidId}`;
        out.iconKind = 'fluid';
        out.variantItemId = fluidId;
        out.accentCss = CAPYTORIO_FLUID_SPECS[fluidId].cssColor;
        return true;
      }
      out.key = 'pump:fluid';
      out.iconKind = 'water';
      out.accentCss = '#38bdf8';
      return true;
    }
    if (m.variantItemId === 'beeport') {
      out.key = 'beeport';
      out.iconKind = 'beeport';
      out.accentCss = '#fb923c';
      return true;
    }
    if (!isCapytorioStorageChest(m)) return false;
    let topItem: string | null = null;
    let topCount = 0;
    for (const k in m.outputBuffer) {
      const c = m.outputBuffer[k] ?? 0;
      if (c > topCount) {
        topCount = c;
        topItem = k;
      }
    }
    const limit = m.chestSlotLimit ?? null;
    if (!topItem && limit === null) return false;
    if (topItem) {
      populateAltBadgeForItem(topItem, 'chest', false, out);
      return true;
    }
    out.key = 'chest:cap';
    out.iconKind = 'chest_cap';
    out.accentCss = '#ef4444';
    return true;
  }
  if (m.type === 'lab') {
    if (m.variantItemId === 'beacon') {
      out.key = 'lab:beacon';
      out.iconKind = 'beacon';
      out.accentCss = '#22d3ee';
      return true;
    }
    if (m.variantItemId === 'radar') {
      out.key = 'lab:radar';
      out.iconKind = 'radar';
      out.accentCss = '#38bdf8';
      return true;
    }
    out.key = 'lab:sci';
    out.iconKind = 'lab_science';
    out.accentCss = '#a855f7';
    return true;
  }
  return false;
}

