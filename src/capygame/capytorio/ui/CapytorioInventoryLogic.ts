import {
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_RECIPES,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  isCapytorioFluidId,
  type CapytorioItemMeta,
  type CapytorioMachineType,
  type CapytorioPlaceableMapping,
  type CapytorioRecipeSpec,
} from '../core/CapytorioData';
import {
  resolveCapytorioPlaceableSpec,
  type CapytorioUiSnapshot,
} from '../sim/CapytorioFactoryEngine';
import { matchesExternalSearchAlias } from '../core/CapytorioExternalIdCodec';
import type { CapytorioCraftGroupTab } from './CapytorioHud';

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

const HOTBAR_SORT_INDEX: ReadonlyMap<string, number> = new Map(
  CAPYTORIO_HOTBAR_ORDER.map((id, index) => [id, index])
);

export interface UnifiedInventoryEntry {
  kind: 'item';
  id: string;
  name: string;
  shortName: string;
  category: string;
  meta: CapytorioItemMeta;
  count: number;
  placeable?: CapytorioPlaceableMapping;
  footprint?: string;
}

export interface UnifiedInventoryResult {
  entries: UnifiedInventoryEntry[];
  ownedCount: number;
  allCount: number;
  totalQuantity: number;
}

export function buildUnifiedInventory(
  snap: Pick<CapytorioUiSnapshot, 'pocketItems'>,
  options: { searchQuery: string; showAllItems: boolean }
): UnifiedInventoryResult {
  const unified: UnifiedInventoryEntry[] = [];
  const seenIds = new Set<string>();

  const catalogItems = Object.values(CAPYTORIO_ITEM_CATALOG);
  for (let i = 0; i < catalogItems.length; i++) {
    const meta = catalogItems[i];
    if (seenIds.has(meta.id)) continue;
    const ownedQty = snap.pocketItems[meta.id] ?? 0;
    if (
      ownedQty <= 0 &&
      (meta.status === 'upcoming' || meta.isFluid)
    ) {
      continue;
    }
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
      count: ownedQty,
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

  // Sort owned items first so switching between Owned and All never jumps existing stacks around,
  // with hotbar starter buildings and placeables prioritized ahead of raw materials and parts.
  unified.sort((a, b) => {
    const aOwned = a.count > 0 ? 0 : 1;
    const bOwned = b.count > 0 ? 0 : 1;
    if (aOwned !== bOwned) return aOwned - bOwned;
    const ca = a.placeable ? INVENTORY_CATEGORY_ORDER.building : (INVENTORY_CATEGORY_ORDER[a.category] ?? 9);
    const cb = b.placeable ? INVENTORY_CATEGORY_ORDER.building : (INVENTORY_CATEGORY_ORDER[b.category] ?? 9);
    if (ca !== cb) return ca - cb;
    if (ca === INVENTORY_CATEGORY_ORDER.building) {
      const ha = HOTBAR_SORT_INDEX.get(a.id);
      const hb = HOTBAR_SORT_INDEX.get(b.id);
      if (ha !== undefined && hb !== undefined) return ha - hb;
      if (ha !== undefined) return -1;
      if (hb !== undefined) return 1;
    }
    return a.name.localeCompare(b.name);
  });

  const needle = options.searchQuery.trim().toLowerCase();
  const entries = unified.filter((entry) => {
    if (!needle) {
      return options.showAllItems || entry.count > 0;
    }
    return (
      entry.name.toLowerCase().includes(needle) ||
      entry.shortName.toLowerCase().includes(needle) ||
      entry.id.toLowerCase().includes(needle) ||
      entry.category.toLowerCase().includes(needle) ||
      matchesExternalSearchAlias(entry.id, needle)
    );
  });

  return {
    entries,
    ownedCount,
    allCount: unified.length,
    totalQuantity,
  };
}

export interface CraftRecipeStationInfo {
  stationId: string;
  stationLabel: string;
  hint: string;
}

export function isRecipeHandCraftable(
  recipe: CapytorioRecipeSpec | undefined,
  freeBuildMode: boolean = false
): boolean {
  if (!recipe) return false;
  if (freeBuildMode) return !isCapytorioFluidId(recipe.result);
  return Boolean(recipe.pocketCraftable);
}

export function resolveCraftRecipeStation(recipe: CapytorioRecipeSpec): CraftRecipeStationInfo {
  const cat = recipe.craftingCategory ?? '';
  if (recipe.station === 'furnace' || cat === 'smelting') {
    return {
      stationId: 'stone_furnace',
      stationLabel: 'Furnace',
      hint: 'Smelt in a Stone, Steel, or Electric furnace',
    };
  }
  if (cat === 'oil-processing') {
    return {
      stationId: 'oil_refinery',
      stationLabel: 'Oil refinery',
      hint: 'Process in an Oil refinery',
    };
  }
  if (cat === 'chemistry') {
    return {
      stationId: 'chemical_plant',
      stationLabel: 'Chemical plant',
      hint: 'Craft in a Chemical plant',
    };
  }
  if (cat === 'crafting-with-fluid') {
    return {
      stationId: 'assembling_machine_2',
      stationLabel: 'Assembling machine 2+',
      hint: 'Craft in Assembling machine 2 or 3 (with fluid)',
    };
  }
  if (cat === 'electronics-with-fluid') {
    return {
      stationId: 'assembling_machine_2',
      stationLabel: 'Assembling machine 2+ / EM plant',
      hint: 'Craft in Assembling machine 2/3 or Electromagnetic plant',
    };
  }
  if (cat === 'centrifuging') {
    return {
      stationId: 'centrifuge',
      stationLabel: 'Centrifuge',
      hint: 'Process in a Centrifuge',
    };
  }
  if (cat === 'recycling') {
    return {
      stationId: 'recycler',
      stationLabel: 'Recycler',
      hint: 'Process in a Recycler',
    };
  }
  if (
    cat === 'metallurgy' ||
    cat === 'metallurgy-or-assembling' ||
    cat === 'crafting-with-fluid-or-metallurgy'
  ) {
    return {
      stationId: 'foundry',
      stationLabel: 'Foundry',
      hint: 'Craft in a Foundry',
    };
  }
  if (cat === 'electromagnetics') {
    return {
      stationId: 'electromagnetic_plant',
      stationLabel: 'Electromagnetic plant',
      hint: 'Craft in an Electromagnetic plant',
    };
  }
  if (cat === 'electronics' || cat === 'electronics-or-assembling') {
    return {
      stationId: 'assembling_machine_1',
      stationLabel: 'Assembling machine / EM plant',
      hint: 'Craft in an Assembling machine or Electromagnetic plant',
    };
  }
  if (cat === 'organic' || cat === 'organic-or-hand-crafting' || cat === 'organic-or-assembling') {
    return {
      stationId: 'biochamber',
      stationLabel: 'Biochamber',
      hint: 'Craft in a Biochamber',
    };
  }
  if (
    cat === 'cryogenics' ||
    cat === 'chemistry-or-cryogenics' ||
    cat === 'cryogenics-or-assembling'
  ) {
    return {
      stationId: 'cryogenic_plant',
      stationLabel: 'Cryogenic plant',
      hint: 'Craft in a Cryogenic plant',
    };
  }
  if (cat === 'crushing') {
    return {
      stationId: 'crusher',
      stationLabel: 'Crusher',
      hint: 'Process in a Crusher',
    };
  }
  if (cat === 'rocket-building') {
    return {
      stationId: 'rocket_silo',
      stationLabel: 'Rocket silo',
      hint: 'Craft inside a Rocket silo',
    };
  }
  if (cat === 'captive-spawner-process') {
    return {
      stationId: 'captive_sausage_dog_kennel',
      stationLabel: 'Captive spawner',
      hint: 'Produce in a Captive spawner',
    };
  }
  return {
    stationId: 'assembling_machine_1',
    stationLabel: 'Assembling machine',
    hint: 'Craft in an Assembling machine',
  };
}

export function findBestCraftRecipeForItem(
  recipes: CapytorioRecipeSpec[],
  itemId: string,
  freeBuildMode: boolean = false
): CapytorioRecipeSpec | undefined {
  let firstMatch: CapytorioRecipeSpec | undefined;
  let firstHandCraftable: CapytorioRecipeSpec | undefined;
  for (let i = 0; i < recipes.length; i++) {
    const rec = recipes[i];
    if (rec.result !== itemId) continue;
    if (rec.id === itemId && isRecipeHandCraftable(rec, freeBuildMode)) {
      return rec;
    }
    if (!firstMatch) firstMatch = rec;
    if (!firstHandCraftable && isRecipeHandCraftable(rec, freeBuildMode)) {
      firstHandCraftable = rec;
    }
  }
  if (firstHandCraftable) return firstHandCraftable;
  const direct = recipes.find((r) => r.id === itemId && r.result === itemId);
  return direct ?? firstMatch;
}

export function computeMaxCraftableForRecipe(
  pocketItems: Partial<Record<string, number>>,
  recipe: CapytorioRecipeSpec,
  freeBuildMode: boolean = false
): number {
  if (!recipe) return 0;
  if (!isRecipeHandCraftable(recipe, freeBuildMode)) return 0;
  if (freeBuildMode) return 50;
  if (recipe.ingredients.length === 0) return 0;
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
    freeBuildMode?: boolean;
  }
): FilteredCraftCatalog {
  const needle = options.searchQuery.trim().toLowerCase();

  const rawRecipes: CapytorioRecipeSpec[] = needle
    ? pocketCraftableRecipes.filter((r) => {
        const outMeta = getCapytorioItemMeta(r.result);
        return (
          r.name.toLowerCase().includes(needle) ||
          r.id.toLowerCase().includes(needle) ||
          r.group.toLowerCase().includes(needle) ||
          outMeta.name.toLowerCase().includes(needle) ||
          outMeta.shortName.toLowerCase().includes(needle) ||
          matchesExternalSearchAlias(r.id, needle) ||
          matchesExternalSearchAlias(r.result, needle)
        );
      })
    : options.craftGroup === 'lua'
      ? []
      : pocketCraftableRecipes.filter((r) => r.group === options.craftGroup);

  const craftableRecipes = rawRecipes.filter(
    (rec) => computeMaxCraftableForRecipe(pocketItems, rec, Boolean(options.freeBuildMode)) > 0
  );

  return {
    recipes: !needle && options.showOnlyCraftable ? craftableRecipes : rawRecipes,
    craftableCount: craftableRecipes.length,
    totalInViewCount: rawRecipes.length,
  };
}

export interface ActiveDrawerPediaSelectionInput {
  drawerTab: 'inventory' | 'craft';
  lastInteractedPane: 'inventory' | 'craft' | null;
  selectedInventoryEntryId: string | null;
  selectedTool: string | null;
  detailRecipeResultId: string | null;
  isLuaTab: boolean;
}

export function resolveActiveDrawerPediaEntryId(
  params: ActiveDrawerPediaSelectionInput
): string | null {
  const craftTarget = params.isLuaTab ? null : params.detailRecipeResultId;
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
  craftKind: 'recipe' | 'unavailable';
  recipeId?: string;
  maxCraftable: number;
  canCraft: boolean;
  costSummary: string;
  unavailableReason?: string;
}

export function resolveInspectedBuildingBuildState(
  snap: Pick<
    CapytorioUiSnapshot,
    'pocketItems' | 'unlockedRecipes' | 'craftingQueue'
  > & { freeBuildMode?: boolean },
  machine: { type: CapytorioMachineType; variantItemId?: string }
): InspectedBuildingBuildState {
  const canonicalStarterId = CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machine.type];
  const toolId = machine.variantItemId ?? canonicalStarterId;
  const isVariant = toolId !== canonicalStarterId;
  const resolvedSpec = resolveCapytorioPlaceableSpec(toolId);
  const baseSpec = CAPYTORIO_MACHINE_SPECS[machine.type];
  const displayName = resolvedSpec?.name ?? baseSpec?.name ?? toolId;

  const stockCount = snap.pocketItems[toolId] ?? 0;

  let queuedCount = 0;
  for (let i = 0; i < snap.craftingQueue.length; i++) {
    const q = snap.craftingQueue[i];
    if (q.resultId === toolId) {
      queuedCount += q.remainingCount;
    }
  }

  const matchingRecipes = CAPYTORIO_RECIPES.filter((r) => r.result === toolId);
  const unlockedPocket = snap.freeBuildMode
    ? matchingRecipes[0]
    : matchingRecipes.find((r) => r.pocketCraftable && snap.unlockedRecipes.includes(r.id));
  const anyPocket = matchingRecipes.find((r) => r.pocketCraftable);
  const anyRecipe = unlockedPocket ?? anyPocket ?? matchingRecipes[0];

  const costSummary = snap.freeBuildMode
    ? 'Free Build'
    : anyRecipe
      ? anyRecipe.ingredients
          .map((ing) => `${ing.count} ${getCapytorioItemMeta(ing.item).shortName}`)
          .join(' · ')
      : '';

  if (unlockedPocket) {
    const maxCraftable = computeMaxCraftableForRecipe(
      snap.pocketItems,
      unlockedPocket,
      Boolean(snap.freeBuildMode)
    );
    return {
      toolId,
      machineType: machine.type,
      displayName,
      isVariant,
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
    isVariant,
    stockCount,
    queuedCount,
    craftKind: 'unavailable',
    maxCraftable: 0,
    canCraft: false,
    costSummary,
    unavailableReason,
  };
}

/**
 * Returns true only when an inspected tile has actionable or rich details worth opening in the
 * centered Entity Inspector modal (buildings, UFO Landing Pad, resource deposits, trees, or
 * spilled floor items). Bare terrain tiles such as Meadow Grass or Water stay in the compact
 * top-right info window only.
 */
export function hasInspectModalDetails(
  tile:
    | {
        machine?: unknown | null;
        landingPad?: unknown | null;
        resource?: unknown | null;
        tree?: unknown | null;
        spilledTotalCount?: number;
        train?: unknown | null;
        vehicle?: unknown | null;
        trainStop?: unknown | null;
        railSignal?: unknown | null;
        kennel?: unknown | null;
      }
    | null
    | undefined
): boolean {
  if (!tile) return false;
  return Boolean(
    tile.machine ||
      tile.landingPad ||
      tile.resource ||
      tile.tree ||
      (tile.spilledTotalCount ?? 0) > 0 ||
      tile.train ||
      tile.vehicle ||
      tile.trainStop ||
      tile.railSignal ||
      tile.kennel
  );
}

/**
 * Duration (ms) after opening the Entity Inspector modal during which a trailing synthetic
 * `click` or hover tooltip (synthesized by mobile/touch browsers after the canvas `pointerup`
 * that opened the modal) is suppressed unless a fresh `pointerdown` or `keydown` occurs inside
 * the modal first.
 */
export const INSPECTOR_TAP_THROUGH_GUARD_MS = 450;

export interface InspectOpenTapGuardState {
  armed: boolean;
  openedAtMs: number;
  hoverSuppressed: boolean;
}

export function createInspectOpenTapGuard(nowMs: number): InspectOpenTapGuardState {
  return {
    armed: true,
    openedAtMs: nowMs,
    hoverSuppressed: true,
  };
}

export function disarmInspectOpenTapGuard(
  state: InspectOpenTapGuardState
): InspectOpenTapGuardState {
  if (!state.armed && !state.hoverSuppressed) return state;
  return {
    armed: false,
    openedAtMs: state.openedAtMs,
    hoverSuppressed: false,
  };
}

/**
 * Returns true when a capture-phase `click` inside the newly opened Entity Inspector modal
 * should be swallowed because it came from the trailing synthetic click of the canvas tap
 * that opened the modal (no `pointerdown` occurred inside the modal yet).
 *
 * Keyboard activations (`eventDetail === 0`) and programmatic `.click()` calls are never blocked.
 */
export function shouldSuppressInspectorGhostClick(
  state: InspectOpenTapGuardState,
  nowMs: number,
  eventDetail: number
): boolean {
  if (!state.armed) return false;
  if (eventDetail === 0) return false;
  return nowMs - state.openedAtMs < INSPECTOR_TAP_THROUGH_GUARD_MS;
}

/**
 * Returns true when hover tooltips should be suppressed immediately after opening the inspector
 * modal so touch-compat `mouseenter` events under the user's finger do not pop phantom tooltips.
 */
export function shouldSuppressInspectorHoverTooltip(
  state: InspectOpenTapGuardState,
  nowMs: number
): boolean {
  if (!state.hoverSuppressed) return false;
  return nowMs - state.openedAtMs < INSPECTOR_TAP_THROUGH_GUARD_MS;
}

export interface AssemblerIngredientSlot {
  item: string;
  inMachine: number;
  need: number;
  ready: boolean;
  isExtra: boolean;
}

export interface AssemblerFluidIngredientSlot {
  fluid: string;
  have: number;
  need: number;
  ready: boolean;
}

export interface AssemblerOutputSlot {
  item: string;
  inOutput: number;
  yieldCount: number;
  isExtra: boolean;
}

export interface AssemblerFluidOutputSlot {
  fluid: string;
  amount: number;
}

export interface AssemblerCraftingFlowSlots {
  ingredientSlots: AssemblerIngredientSlot[];
  fluidIngredientSlots: AssemblerFluidIngredientSlot[];
  outputSlots: AssemblerOutputSlot[];
  fluidOutputSlots: AssemblerFluidOutputSlot[];
}

/**
 * Resolves the Factorio-style Ingredients -> Progress -> Products slots for an assembling machine
 * inspector card, pairing required recipe ingredients/results with live machine buffer counts and
 * preserving any leftover items still sitting in the input or output buffers.
 */
export function buildAssemblerCraftingFlowSlots(
  recipe: CapytorioRecipeSpec | undefined,
  inputBuffer: Record<string, number | undefined> | undefined,
  outputBuffer: Record<string, number | undefined> | undefined,
  fluidBoxes?: ReadonlyArray<{ fluidId?: string | null; segmentAmount?: number }>
): AssemblerCraftingFlowSlots {
  const safeIn = inputBuffer ?? {};
  const safeOut = outputBuffer ?? {};
  const seenIngredients = new Set<string>();
  const ingredientSlots: AssemblerIngredientSlot[] = [];

  if (recipe) {
    for (const ing of recipe.ingredients) {
      seenIngredients.add(ing.item);
      const inMachine = safeIn[ing.item] ?? 0;
      ingredientSlots.push({
        item: ing.item,
        inMachine,
        need: ing.count,
        ready: inMachine >= ing.count,
        isExtra: false,
      });
    }
  }
  for (const [id, qty] of Object.entries(safeIn)) {
    if (!qty || qty <= 0 || seenIngredients.has(id)) continue;
    ingredientSlots.push({
      item: id,
      inMachine: qty,
      need: 0,
      ready: false,
      isExtra: true,
    });
  }

  const fluidIngredientSlots: AssemblerFluidIngredientSlot[] = (
    recipe?.fluidIngredients ?? []
  ).map((fIng) => {
    const fBox = fluidBoxes?.find((fb) => fb.fluidId === fIng.fluid);
    const have = Math.round(fBox?.segmentAmount ?? 0);
    return {
      fluid: fIng.fluid,
      have,
      need: fIng.amount,
      ready: have >= fIng.amount,
    };
  });

  const seenOutputs = new Set<string>();
  const outputSlots: AssemblerOutputSlot[] = [];
  if (recipe) {
    if (recipe.solidResults && recipe.solidResults.length > 0) {
      for (const sr of recipe.solidResults) {
        if (seenOutputs.has(sr.item)) continue;
        seenOutputs.add(sr.item);
        outputSlots.push({
          item: sr.item,
          inOutput: safeOut[sr.item] ?? 0,
          yieldCount: sr.count,
          isExtra: false,
        });
      }
    } else if (recipe.result) {
      seenOutputs.add(recipe.result);
      outputSlots.push({
        item: recipe.result,
        inOutput: safeOut[recipe.result] ?? 0,
        yieldCount: recipe.resultCount,
        isExtra: false,
      });
    }
  }
  for (const [id, qty] of Object.entries(safeOut)) {
    if (!qty || qty <= 0 || seenOutputs.has(id)) continue;
    outputSlots.push({
      item: id,
      inOutput: qty,
      yieldCount: 0,
      isExtra: true,
    });
  }

  const fluidOutputSlots: AssemblerFluidOutputSlot[] = (recipe?.fluidResults ?? []).map((fr) => ({
    fluid: fr.fluid,
    amount: fr.amount,
  }));

  return {
    ingredientSlots,
    fluidIngredientSlots,
    outputSlots,
    fluidOutputSlots,
  };
}





