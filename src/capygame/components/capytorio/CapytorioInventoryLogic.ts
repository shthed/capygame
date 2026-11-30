import {
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_RECIPES,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  type CapytorioItemMeta,
  type CapytorioMachineType,
  type CapytorioPlaceableMapping,
  type CapytorioRecipeSpec,
} from '../../engine/CapytorioData';
import {
  resolveCapytorioPlaceableSpec,
  type CapytorioUiSnapshot,
} from '../../engine/CapytorioFactoryEngine';
import type { CapytorioCraftGroupTab } from '../CapytorioHud';

const INVENTORY_CATEGORY_ORDER: Record<string, number> = {
  building: 0,
  ore: 1,
  plate: 2,
  logistics: 3,
  production: 4,
  intermediate: 5,
  combat: 6,
  science: 7,
  rocket: 8,
};

export type UnifiedInventoryEntry =
  | {
      kind: 'machine';
      id: CapytorioMachineType;
      name: string;
      shortName: string;
      category: string;
      description: string;
      count: number;
      colorHex: number;
      footprint: string;
    }
  | {
      kind: 'item';
      id: string;
      name: string;
      shortName: string;
      category: string;
      meta: CapytorioItemMeta;
      count: number;
      placeable?: CapytorioPlaceableMapping;
      footprint?: string;
    };

export interface UnifiedInventoryResult {
  entries: UnifiedInventoryEntry[];
  ownedCount: number;
  allCount: number;
  totalQuantity: number;
}

export function buildUnifiedInventory(
  snap: Pick<CapytorioUiSnapshot, 'pocketMachines' | 'pocketItems'>,
  options: { searchQuery: string; showAllItems: boolean }
): UnifiedInventoryResult {
  const unified: UnifiedInventoryEntry[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < CAPYTORIO_HOTBAR_ORDER.length; i++) {
    const mType = CAPYTORIO_HOTBAR_ORDER[i];
    const spec = CAPYTORIO_MACHINE_SPECS[mType];
    if (!spec) continue;
    seenIds.add(mType);
    const count = (snap.pocketMachines[mType] ?? 0) + (snap.pocketItems[mType] ?? 0);
    const fp = getCapytorioFootprint(mType);
    unified.push({
      kind: 'machine',
      id: mType,
      name: spec.name,
      shortName: spec.shortName,
      category: 'building',
      description: spec.description,
      count,
      colorHex: spec.colorHex,
      footprint: `${fp.width}×${fp.height}`,
    });
  }

  const catalogItems = Object.values(CAPYTORIO_ITEM_CATALOG);
  for (let i = 0; i < catalogItems.length; i++) {
    const meta = catalogItems[i];
    if (seenIds.has(meta.id)) continue;
    seenIds.add(meta.id);
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[meta.id];
    const fp = placeable ? getCapytorioFootprint(placeable.baseType, meta.id) : null;
    unified.push({
      kind: 'item',
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      category: meta.category,
      meta,
      count: snap.pocketItems[meta.id] ?? 0,
      placeable,
      footprint: fp ? `${fp.width}×${fp.height}` : undefined,
    });
  }

  const pocketKeys = Object.keys(snap.pocketItems);
  for (let i = 0; i < pocketKeys.length; i++) {
    const id = pocketKeys[i];
    const qty = snap.pocketItems[id] ?? 0;
    if (seenIds.has(id) || qty <= 0) continue;
    seenIds.add(id);
    const meta = getCapytorioItemMeta(id);
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[id];
    const fp = placeable ? getCapytorioFootprint(placeable.baseType, id) : null;
    unified.push({
      kind: 'item',
      id,
      name: meta.name,
      shortName: meta.shortName,
      category: meta.category,
      meta,
      count: qty,
      placeable,
      footprint: fp ? `${fp.width}×${fp.height}` : undefined,
    });
  }

  let ownedCount = 0;
  let totalQuantity = 0;
  for (let i = 0; i < unified.length; i++) {
    const c = unified[i].count;
    if (c > 0) {
      ownedCount++;
      totalQuantity += c;
    }
  }

  // Sort owned items first so switching between Owned and All never jumps existing stacks around
  unified.sort((a, b) => {
    const aOwned = a.count > 0 ? 0 : 1;
    const bOwned = b.count > 0 ? 0 : 1;
    if (aOwned !== bOwned) return aOwned - bOwned;
    const ca = INVENTORY_CATEGORY_ORDER[a.category] ?? 9;
    const cb = INVENTORY_CATEGORY_ORDER[b.category] ?? 9;
    if (ca !== cb) return ca - cb;
    return a.name.localeCompare(b.name);
  });

  const needle = options.searchQuery.trim().toLowerCase();
  const entries = unified.filter((entry) => {
    if (!options.showAllItems && entry.count <= 0) {
      return false;
    }
    if (!needle) return true;
    return (
      entry.name.toLowerCase().includes(needle) ||
      entry.shortName.toLowerCase().includes(needle) ||
      entry.id.toLowerCase().includes(needle) ||
      entry.category.toLowerCase().includes(needle)
    );
  });

  return {
    entries,
    ownedCount,
    allCount: unified.length,
    totalQuantity,
  };
}

export function computeMaxCraftableForMachine(
  pocketItems: Partial<Record<string, number>>,
  mType: CapytorioMachineType
): number {
  const spec = CAPYTORIO_MACHINE_SPECS[mType];
  if (!spec) return 0;
  const entries = Object.entries(spec.craftCost);
  if (entries.length === 0) return 0;
  let maxBatches = Number.POSITIVE_INFINITY;
  for (let i = 0; i < entries.length; i++) {
    const [itemId, need] = entries[i];
    const req = need ?? 0;
    if (req <= 0) continue;
    const have = pocketItems[itemId] ?? 0;
    const possible = Math.floor(have / req);
    if (possible < maxBatches) maxBatches = possible;
  }
  return Number.isFinite(maxBatches) ? Math.max(0, maxBatches) : 0;
}

export function computeMaxCraftableForRecipe(
  pocketItems: Partial<Record<string, number>>,
  recipe: CapytorioRecipeSpec
): number {
  if (!recipe || recipe.ingredients.length === 0) return 0;
  let maxBatches = Number.POSITIVE_INFINITY;
  for (let i = 0; i < recipe.ingredients.length; i++) {
    const ing = recipe.ingredients[i];
    if (ing.count <= 0) continue;
    const have = pocketItems[ing.item] ?? 0;
    const possible = Math.floor(have / ing.count);
    if (possible < maxBatches) maxBatches = possible;
  }
  return Number.isFinite(maxBatches) ? Math.max(0, maxBatches) : 0;
}

export interface FilteredCraftCatalog {
  machines: CapytorioMachineType[];
  recipes: CapytorioRecipeSpec[];
  craftableCount: number;
  totalInViewCount: number;
}

export function filterCraftCatalog(
  pocketItems: Partial<Record<string, number>>,
  pocketCraftableRecipes: CapytorioRecipeSpec[],
  options: {
    craftGroup: CapytorioCraftGroupTab;
    searchQuery: string;
    showOnlyCraftable: boolean;
  }
): FilteredCraftCatalog {
  const needle = options.searchQuery.trim().toLowerCase();

  const rawMachines: CapytorioMachineType[] = needle
    ? CAPYTORIO_HOTBAR_ORDER.filter((mType) => {
        const spec = CAPYTORIO_MACHINE_SPECS[mType];
        return (
          spec.name.toLowerCase().includes(needle) ||
          spec.shortName.toLowerCase().includes(needle) ||
          mType.toLowerCase().includes(needle)
        );
      })
    : options.craftGroup === 'machines'
      ? [...CAPYTORIO_HOTBAR_ORDER]
      : [];

  const rawRecipes: CapytorioRecipeSpec[] = needle
    ? pocketCraftableRecipes.filter((r) => {
        const outMeta = getCapytorioItemMeta(r.result);
        return (
          r.name.toLowerCase().includes(needle) ||
          r.id.toLowerCase().includes(needle) ||
          r.group.toLowerCase().includes(needle) ||
          outMeta.name.toLowerCase().includes(needle) ||
          outMeta.shortName.toLowerCase().includes(needle)
        );
      })
    : options.craftGroup === 'machines' || options.craftGroup === 'lua'
      ? []
      : pocketCraftableRecipes.filter((r) => r.group === options.craftGroup);

  const craftableMachines = rawMachines.filter(
    (mType) => computeMaxCraftableForMachine(pocketItems, mType) > 0
  );
  const craftableRecipes = rawRecipes.filter(
    (rec) => computeMaxCraftableForRecipe(pocketItems, rec) > 0
  );

  return {
    machines: options.showOnlyCraftable ? craftableMachines : rawMachines,
    recipes: options.showOnlyCraftable ? craftableRecipes : rawRecipes,
    craftableCount: craftableMachines.length + craftableRecipes.length,
    totalInViewCount: rawMachines.length + rawRecipes.length,
  };
}

export interface ActiveDrawerPediaSelectionInput {
  drawerTab: 'inventory' | 'craft';
  lastInteractedPane: 'inventory' | 'craft' | null;
  selectedInventoryEntryId: string | null;
  selectedTool: string | null;
  effectiveCraftKind: 'machine' | 'recipe';
  detailMachineType: string | null;
  detailRecipeResultId: string | null;
  isLuaTab: boolean;
}

export function resolveActiveDrawerPediaEntryId(
  params: ActiveDrawerPediaSelectionInput
): string | null {
  const craftTarget = params.isLuaTab
    ? null
    : params.effectiveCraftKind === 'machine'
      ? params.detailMachineType
      : params.detailRecipeResultId;
  const inventoryTarget = params.selectedInventoryEntryId || params.selectedTool || null;

  if (params.lastInteractedPane === 'craft' && craftTarget) {
    return craftTarget;
  }
  if (params.lastInteractedPane === 'inventory' && inventoryTarget) {
    return inventoryTarget;
  }

  if (params.drawerTab === 'craft') {
    return craftTarget ?? inventoryTarget;
  }
  return inventoryTarget ?? craftTarget;
}

export interface InspectedBuildingBuildState {
  toolId: string;
  machineType: CapytorioMachineType;
  displayName: string;
  isVariant: boolean;
  stockCount: number;
  queuedCount: number;
  craftKind: 'machine' | 'recipe' | 'unavailable';
  recipeId?: string;
  maxCraftable: number;
  canCraft: boolean;
  costSummary: string;
  unavailableReason?: string;
}

export function resolveInspectedBuildingBuildState(
  snap: Pick<
    CapytorioUiSnapshot,
    'pocketMachines' | 'pocketItems' | 'unlockedRecipes' | 'craftingQueue'
  >,
  machine: { type: CapytorioMachineType; variantItemId?: string }
): InspectedBuildingBuildState {
  const isVariant = Boolean(machine.variantItemId && machine.variantItemId !== machine.type);
  const toolId = isVariant ? machine.variantItemId! : machine.type;
  const resolvedSpec = resolveCapytorioPlaceableSpec(toolId);
  const baseSpec = CAPYTORIO_MACHINE_SPECS[machine.type];
  const displayName = resolvedSpec?.name ?? baseSpec?.name ?? toolId;

  const stockCount = isVariant
    ? snap.pocketItems[toolId] ?? 0
    : (snap.pocketMachines[machine.type] ?? 0) + (snap.pocketItems[machine.type] ?? 0);

  let queuedCount = 0;
  for (let i = 0; i < snap.craftingQueue.length; i++) {
    const q = snap.craftingQueue[i];
    if (q.resultId === toolId) {
      queuedCount += q.remainingCount;
    }
  }

  if (!isVariant) {
    const costEntries = Object.entries(baseSpec?.craftCost ?? {}).filter(
      ([, amt]) => (amt ?? 0) > 0
    );
    const costSummary = costEntries
      .map(([id, amt]) => `${amt} ${getCapytorioItemMeta(id).shortName}`)
      .join(' · ');
    const maxCraftable = computeMaxCraftableForMachine(snap.pocketItems, machine.type);
    return {
      toolId,
      machineType: machine.type,
      displayName,
      isVariant: false,
      stockCount,
      queuedCount,
      craftKind: 'machine',
      maxCraftable,
      canCraft: maxCraftable > 0,
      costSummary,
      unavailableReason: maxCraftable > 0 ? undefined : costSummary ? `Need ${costSummary}` : 'Missing ingredients',
    };
  }

  const matchingRecipes = CAPYTORIO_RECIPES.filter((r) => r.result === toolId);
  const unlockedPocket = matchingRecipes.find(
    (r) => r.pocketCraftable && snap.unlockedRecipes.includes(r.id)
  );
  const anyPocket = matchingRecipes.find((r) => r.pocketCraftable);
  const anyRecipe = unlockedPocket ?? anyPocket ?? matchingRecipes[0];

  const costSummary = anyRecipe
    ? anyRecipe.ingredients
        .map((ing) => `${ing.count} ${getCapytorioItemMeta(ing.item).shortName}`)
        .join(' · ')
    : '';

  if (unlockedPocket) {
    const maxCraftable = computeMaxCraftableForRecipe(snap.pocketItems, unlockedPocket);
    return {
      toolId,
      machineType: machine.type,
      displayName,
      isVariant: true,
      stockCount,
      queuedCount,
      craftKind: 'recipe',
      recipeId: unlockedPocket.id,
      maxCraftable,
      canCraft: maxCraftable > 0,
      costSummary,
      unavailableReason: maxCraftable > 0 ? undefined : costSummary ? `Need ${costSummary}` : 'Missing ingredients',
    };
  }

  const unavailableReason = anyPocket
    ? 'Locked (Tech)'
    : anyRecipe
      ? 'Assembler only'
      : 'Not craftable';

  return {
    toolId,
    machineType: machine.type,
    displayName,
    isVariant: true,
    stockCount,
    queuedCount,
    craftKind: 'unavailable',
    maxCraftable: 0,
    canCraft: false,
    costSummary,
    unavailableReason,
  };
}


