import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CAPYTORIO_RECIPES } from '../../engine/CapytorioData';
import {
  buildUnifiedInventory,
  computeMaxCraftableForMachine,
  computeMaxCraftableForRecipe,
  filterCraftCatalog,
  resolveActiveDrawerPediaEntryId,
  resolveInspectedBuildingBuildState,
} from './CapytorioInventoryLogic';
import {
  createLongPressController,
  installPostLongPressWindowGuard,
  type LongPressTimerHandle,
} from './CapytorioLongPress';
import { resolveContextualHelpPediaTarget } from '../../engine/capytorio/CapytorioStateGuard';

test('Unified Inventory merges buildings and regular items with no duplicates and honors Owned vs All toggle', () => {
  const snap = {
    pocketMachines: {
      drill: 4,
      belt: 24,
      inserter: 6,
      furnace: 0,
      assembler: 0,
      generator: 2,
      lab: 0,
      splitter: 1,
      tunnel: 0,
      chest: 0,
    },
    pocketItems: {
      iron_plate: 40,
      copper_plate: 12,
      inserter: 2, // overlaps with machine ID 'inserter' -> must merge into a single slot (6 + 2 = 8)
      iron_ore: 0,
    },
  };

  // Owned only (default): only count > 0 entries appear
  const ownedRes = buildUnifiedInventory(snap, { searchQuery: '', showAllItems: false });
  assert.ok(ownedRes.entries.length > 0);
  assert.equal(
    ownedRes.entries.every((e) => e.count > 0),
    true,
    'Owned filter must show only entries with count > 0'
  );
  assert.equal(ownedRes.ownedCount, ownedRes.entries.length);

  // Deduplication: 'inserter' appears once with combined count 8
  const inserterEntries = ownedRes.entries.filter((e) => e.id === 'inserter');
  assert.equal(inserterEntries.length, 1);
  assert.equal(inserterEntries[0].count, 8);

  // Both machines (e.g. belt) and regular items (e.g. iron_plate) live in the same unified list
  assert.ok(ownedRes.entries.some((e) => e.kind === 'machine' && e.id === 'belt' && e.count === 24));
  assert.ok(ownedRes.entries.some((e) => e.kind === 'item' && e.id === 'iron_plate' && e.count === 40));

  // All Items toggle: shows all possible catalog items + buildings, with owned items sorted first
  const allRes = buildUnifiedInventory(snap, { searchQuery: '', showAllItems: true });
  assert.ok(allRes.entries.length > ownedRes.entries.length);
  assert.equal(allRes.entries.length, allRes.allCount);
  const allIds = allRes.entries.map((e) => e.id);
  assert.equal(new Set(allIds).size, allIds.length, 'Unified inventory must contain no duplicate IDs');

  const firstZeroIdx = allRes.entries.findIndex((e) => e.count === 0);
  assert.ok(firstZeroIdx > 0, 'Owned entries must appear before 0-count entries');
  assert.equal(
    allRes.entries.slice(0, firstZeroIdx).every((e) => e.count > 0),
    true
  );

  // Search works across both machines and items seamlessly
  const searchIron = buildUnifiedInventory(snap, { searchQuery: 'iron', showAllItems: false });
  assert.ok(searchIron.entries.some((e) => e.id === 'iron_plate'));
  assert.ok(searchIron.entries.every((e) => e.count > 0));
});

test('Crafting filter toggles between All unlocked items and currently Craftable items', () => {
  const pocketCraftable = CAPYTORIO_RECIPES.filter((r) => r.pocketCraftable && r.unlockedByDefault);
  const pocketItems = {
    iron_plate: 10,
    copper_plate: 0,
    stone: 0,
  };

  // Iron Gear Wheel requires 2 iron_plate -> craftable (max 5)
  const gearRecipe = pocketCraftable.find((r) => r.id === 'iron_gear' || r.result === 'iron_gear');
  assert.ok(gearRecipe, 'iron_gear pocket recipe must exist');
  assert.equal(computeMaxCraftableForRecipe(pocketItems, gearRecipe!), 5);

  // Supply Chest requires 2 iron_plate -> craftable (max 5); Generator requires copper_plate -> 0
  assert.equal(computeMaxCraftableForMachine(pocketItems, 'chest'), 5);
  assert.equal(computeMaxCraftableForMachine(pocketItems, 'generator'), 0);

  const allBuildings = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'machines',
    searchQuery: '',
    showOnlyCraftable: false,
  });
  const onlyCraftableBuildings = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'machines',
    searchQuery: '',
    showOnlyCraftable: true,
  });
  assert.equal(allBuildings.machines.length, 10);
  assert.ok(onlyCraftableBuildings.machines.includes('chest'));
  assert.ok(!onlyCraftableBuildings.machines.includes('generator'));
  assert.ok(onlyCraftableBuildings.machines.length < allBuildings.machines.length);

  const allIntermediate = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'intermediate',
    searchQuery: '',
    showOnlyCraftable: false,
  });
  const onlyCraftableIntermediate = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'intermediate',
    searchQuery: '',
    showOnlyCraftable: true,
  });
  assert.ok(allIntermediate.recipes.length >= onlyCraftableIntermediate.recipes.length);
  assert.equal(
    onlyCraftableIntermediate.recipes.every(
      (r) => computeMaxCraftableForRecipe(pocketItems, r) > 0
    ),
    true
  );
});

test('CapytorioInventoryCraftDrawer UI guard: no Starter Buildings section and tapping tiles selects without auto-crafting', () => {
  const drawerPath = path.resolve(
    process.cwd(),
    'src/capygame/components/capytorio/CapytorioInventoryCraftDrawer.tsx'
  );
  const src = fs.readFileSync(drawerPath, 'utf8');

  assert.ok(
    !src.includes('Starter Buildings'),
    'Inventory drawer must not separate Starter Buildings from regular inventory'
  );
  assert.ok(
    src.includes('capytorio-inv-filter-owned') && src.includes('capytorio-inv-filter-all'),
    'Inventory drawer must expose Owned vs All Items toggle controls'
  );
  assert.ok(
    src.includes('capytorio-craft-filter-all') && src.includes('capytorio-craft-filter-craftable'),
    'Crafting panel must expose All vs Craftable toggle controls'
  );
  assert.ok(
    !src.includes('onContextMenu'),
    'Crafting tiles must not auto-craft on context menu / long-press'
  );

  // Verify onCraftMachine / onCraftRecipe are only invoked from explicit Craft buttons, not tile clicks
  const tileSectionEnd = src.indexOf('Selected Building Ingredient & Craft Action Bar');
  assert.ok(tileSectionEnd > 0);
  const gridSection = src.slice(0, tileSectionEnd);
  assert.ok(
    !gridSection.includes('onCraftMachine(') && !gridSection.includes('onCraftRecipe('),
    'Tapping crafting grid tiles must only select the item and never auto-craft'
  );
  assert.ok(
    src.includes('onLongPress={') && src.includes('onSelectedPediaEntryChange'),
    'Inventory & crafting drawer must wire long-press Capypedia opening and selected-item Help sync'
  );
});

test('Long-press controller opens Capypedia after hold threshold, cancels on scroll drag or quick tap, and suppresses follow-up click/contextmenu', () => {
  type FakeTimer = { id: number; fn: () => void; fireAt: number; cleared: boolean };
  let now = 0;
  let nextId = 1;
  const timers: FakeTimer[] = [];
  const setTimer = (fn: () => void, ms: number): LongPressTimerHandle => {
    const entry: FakeTimer = { id: nextId++, fn, fireAt: now + ms, cleared: false };
    timers.push(entry);
    return entry.id as unknown as LongPressTimerHandle;
  };
  const clearTimer = (handle: LongPressTimerHandle) => {
    const id = handle as unknown as number;
    const found = timers.find((t) => t.id === id);
    if (found) found.cleared = true;
  };
  const advanceBy = (ms: number) => {
    now += ms;
    for (;;) {
      const ready = timers
        .filter((t) => !t.cleared && t.fireAt <= now)
        .sort((a, b) => a.fireAt - b.fireAt);
      if (ready.length === 0) break;
      const next = ready[0];
      next.cleared = true;
      next.fn();
    }
  };

  const triggered: string[] = [];
  const feedbackStates: boolean[] = [];
  let guardInstalls = 0;
  const ctrl = createLongPressController({
    delayMs: 450,
    feedbackDelayMs: 110,
    moveTolerancePx: 10,
    ghostClickWindowMs: 800,
    onTrigger: (pt) => triggered.push(pt),
    onFeedbackChange: (active) => feedbackStates.push(active),
    onInstallPostTriggerGuard: () => {
      guardInstalls++;
    },
    setTimer,
    clearTimer,
  });

  // 1. Quick tap (< 450ms) cancels without triggering or suppressing click
  ctrl.onPointerDown({ pointerId: 1, pointerType: 'touch', button: 0, clientX: 50, clientY: 50 });
  advanceBy(80);
  ctrl.onPointerEnd({ pointerId: 1 });
  advanceBy(500);
  assert.equal(triggered.length, 0);
  assert.equal(feedbackStates.length, 0, 'Quick taps under 110ms must not flash hold feedback');
  assert.equal(ctrl.shouldSuppressClick(), false);

  // 2. Touch scroll drag (> 10px) cancels before triggering
  ctrl.onPointerDown({ pointerId: 2, pointerType: 'touch', button: 0, clientX: 50, clientY: 50 });
  advanceBy(150);
  assert.deepEqual(feedbackStates, [true]);
  ctrl.onPointerMove({ pointerId: 2, clientX: 50, clientY: 65 });
  assert.deepEqual(feedbackStates, [true, false]);
  advanceBy(500);
  assert.equal(triggered.length, 0);

  // 3. Alt+Click and secondary mouse button are ignored
  ctrl.onPointerDown({
    pointerId: 3,
    pointerType: 'mouse',
    button: 0,
    clientX: 10,
    clientY: 10,
    altKey: true,
  });
  ctrl.onPointerDown({ pointerId: 4, pointerType: 'mouse', button: 2, clientX: 10, clientY: 10 });
  advanceBy(500);
  assert.equal(triggered.length, 0);

  // 4. Full 450ms touch hold triggers Capypedia, installs window guard, and suppresses follow-up click & contextmenu
  ctrl.onPointerDown({ pointerId: 5, pointerType: 'touch', button: 0, clientX: 100, clientY: 100 });
  advanceBy(120);
  assert.equal(ctrl.shouldSuppressContextMenu(), true);
  // Small jitter within 10px tolerance does not cancel
  ctrl.onPointerMove({ pointerId: 5, clientX: 105, clientY: 104 });
  advanceBy(330);
  assert.deepEqual(triggered, ['touch']);
  assert.equal(guardInstalls, 1);
  assert.equal(ctrl.shouldSuppressContextMenu(), true);
  assert.equal(ctrl.shouldSuppressClick(), true, 'Must swallow synthetic click after long-press');
  assert.equal(ctrl.shouldSuppressClick(), false, 'Subsequent normal clicks must pass through');

  ctrl.dispose();
});

test('installPostLongPressWindowGuard swallows ghost click/contextmenu and clears on next pointerdown', () => {
  const listeners = new Map<string, Set<(ev: { preventDefault?: () => void; stopPropagation?: () => void }) => void>>();
  const fakeWindow = {
    addEventListener(type: string, fn: (ev: { preventDefault?: () => void; stopPropagation?: () => void }) => void) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: (ev: { preventDefault?: () => void; stopPropagation?: () => void }) => void) {
      listeners.get(type)?.delete(fn);
    },
  };

  let timerFn: (() => void) | null = null;
  let cleared = false;
  installPostLongPressWindowGuard(fakeWindow, {
    durationMs: 800,
    setTimer: (fn) => {
      timerFn = fn;
      return 1 as unknown as LongPressTimerHandle;
    },
    clearTimer: () => {
      cleared = true;
    },
  });

  // Synthetic contextmenu right after trigger is swallowed
  let ctxPrevented = false;
  for (const fn of [...(listeners.get('contextmenu') ?? [])]) {
    fn({ preventDefault: () => { ctxPrevented = true; } });
  }
  assert.equal(ctxPrevented, true);

  // Synthetic click on finger-up is swallowed and cleans up the guard
  let clickPrevented = false;
  let clickStopped = false;
  for (const fn of [...(listeners.get('click') ?? [])]) {
    fn({
      preventDefault: () => { clickPrevented = true; },
      stopPropagation: () => { clickStopped = true; },
    });
  }
  assert.equal(clickPrevented, true);
  assert.equal(clickStopped, true);
  assert.equal(cleared, true);
  assert.equal(listeners.get('click')?.size ?? 0, 0);

  // Second install: a deliberate new pointerdown tears down the guard immediately
  installPostLongPressWindowGuard(fakeWindow, {
    durationMs: 800,
    setTimer: (fn) => {
      timerFn = fn;
      return 2 as unknown as LongPressTimerHandle;
    },
    clearTimer: () => {},
  });
  for (const fn of [...(listeners.get('pointerdown') ?? [])]) {
    fn({});
  }
  assert.equal(listeners.get('click')?.size ?? 0, 0);
  assert.equal(listeners.get('contextmenu')?.size ?? 0, 0);
  assert.ok(timerFn !== null);
});

test('resolveActiveDrawerPediaEntryId picks the active selected inventory or crafting item for Help button', () => {
  // Inventory tab with non-placeable item selected (e.g. iron_plate)
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'inventory',
      lastInteractedPane: 'inventory',
      selectedInventoryEntryId: 'iron_plate',
      selectedTool: 'belt',
      effectiveCraftKind: 'recipe',
      detailMachineType: null,
      detailRecipeResultId: 'iron_gear',
      isLuaTab: false,
    }),
    'iron_plate'
  );

  // Inventory tab before clicking anything falls back to equipped tool
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'inventory',
      lastInteractedPane: null,
      selectedInventoryEntryId: null,
      selectedTool: 'drill',
      effectiveCraftKind: 'recipe',
      detailMachineType: null,
      detailRecipeResultId: 'iron_gear',
      isLuaTab: false,
    }),
    'drill'
  );

  // Mobile Crafting tab resolves selected recipe result
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'craft',
      lastInteractedPane: null,
      selectedInventoryEntryId: 'iron_plate',
      selectedTool: 'drill',
      effectiveCraftKind: 'recipe',
      detailMachineType: null,
      detailRecipeResultId: 'copper_cable',
      isLuaTab: false,
    }),
    'copper_cable'
  );

  // Desktop dual-pane (drawerTab='inventory') after selecting a crafting building
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'inventory',
      lastInteractedPane: 'craft',
      selectedInventoryEntryId: 'iron_plate',
      selectedTool: 'drill',
      effectiveCraftKind: 'machine',
      detailMachineType: 'furnace',
      detailRecipeResultId: null,
      isLuaTab: false,
    }),
    'furnace'
  );

  // Mod .lua tab has no crafting entry so falls back to inventory selection
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'craft',
      lastInteractedPane: 'craft',
      selectedInventoryEntryId: 'copper_plate',
      selectedTool: 'belt',
      effectiveCraftKind: 'recipe',
      detailMachineType: null,
      detailRecipeResultId: 'iron_gear',
      isLuaTab: true,
    }),
    'copper_plate'
  );
});

test('resolveContextualHelpPediaTarget opens Capypedia for inspected building (base or variant), pinned building, or selected inventory/craft item', () => {
  const genTile = { machine: { type: 'generator' } };
  // 1. Building Inspector modal open on Coal Steam Generator
  const inspectGen = resolveContextualHelpPediaTarget({
    drawerTab: 'inspect',
    activeDrawerPediaEntryId: null,
    inspectedMachine: { type: 'generator' },
    inspectedTile: genTile,
    fallbackEntryId: 'drill',
    fallbackContextInfo: null,
  });
  assert.equal(inspectGen.entryId, 'generator');
  assert.equal(inspectGen.contextInfo, genTile);
  assert.equal(inspectGen.isContextual, true);

  // 2. Building Inspector modal open on a variant building (Steel Furnace)
  const variantTile = { machine: { type: 'furnace', variantItemId: 'steel_furnace' } };
  const inspectVariant = resolveContextualHelpPediaTarget({
    drawerTab: 'inspect',
    activeDrawerPediaEntryId: null,
    inspectedMachine: { type: 'furnace', variantItemId: 'steel_furnace' },
    inspectedTile: variantTile,
    fallbackEntryId: 'drill',
    fallbackContextInfo: null,
  });
  assert.equal(inspectVariant.entryId, 'steel_furnace');
  assert.equal(inspectVariant.contextInfo, variantTile);
  assert.equal(inspectVariant.isContextual, true);

  // 3. Pinned building in Entity Info panel while no modal is open
  const pinnedInspect = resolveContextualHelpPediaTarget({
    drawerTab: 'none',
    activeDrawerPediaEntryId: null,
    inspectedMachine: { type: 'assembler' },
    inspectedTile: { machine: { type: 'assembler' } },
    fallbackEntryId: 'drill',
    fallbackContextInfo: null,
  });
  assert.equal(pinnedInspect.entryId, 'assembler');
  assert.equal(pinnedInspect.isContextual, true);

  // 4. Character drawer selected item still wins when inventory/craft is open
  const invSelected = resolveContextualHelpPediaTarget({
    drawerTab: 'inventory',
    activeDrawerPediaEntryId: 'iron_plate',
    inspectedMachine: { type: 'generator' },
    inspectedTile: genTile,
    fallbackEntryId: 'drill',
    fallbackContextInfo: null,
  });
  assert.equal(invSelected.entryId, 'iron_plate');
  assert.equal(invSelected.contextInfo, null);
  assert.equal(invSelected.isContextual, true);

  // 5. Nothing inspected or selected defaults to About when fallbackEntryId is omitted/empty/null
  const defaultAbout = resolveContextualHelpPediaTarget({
    drawerTab: 'none',
    activeDrawerPediaEntryId: null,
    inspectedMachine: null,
    inspectedTile: null,
    fallbackEntryId: null,
    fallbackContextInfo: null,
  });
  assert.equal(defaultAbout.entryId, 'about');
  assert.equal(defaultAbout.contextInfo, null);
  assert.equal(defaultAbout.isContextual, false);

  const emptyFallbackAbout = resolveContextualHelpPediaTarget({
    drawerTab: 'none',
    activeDrawerPediaEntryId: null,
    inspectedMachine: null,
    inspectedTile: null,
    fallbackEntryId: '   ',
    fallbackContextInfo: null,
  });
  assert.equal(emptyFallbackAbout.entryId, 'about');
  assert.equal(emptyFallbackAbout.contextInfo, null);
  assert.equal(emptyFallbackAbout.isContextual, false);

  // 6. Explicit non-empty fallbackEntryId is still honored when nothing is contextual
  const fallback = resolveContextualHelpPediaTarget({
    drawerTab: 'none',
    activeDrawerPediaEntryId: null,
    inspectedMachine: null,
    inspectedTile: null,
    fallbackEntryId: 'belt',
    fallbackContextInfo: genTile,
  });
  assert.equal(fallback.entryId, 'belt');
  assert.equal(fallback.contextInfo, genTile);
  assert.equal(fallback.isContextual, false);

  // 7. Whitespace-only activeDrawerPediaEntryId in inventory/craft falls back to About (non-contextual)
  for (const drawerTab of ['inventory', 'craft'] as const) {
    const blankDrawer = resolveContextualHelpPediaTarget({
      drawerTab,
      activeDrawerPediaEntryId: '   ',
      inspectedMachine: null,
      inspectedTile: null,
      fallbackEntryId: null,
      fallbackContextInfo: null,
    });
    assert.equal(blankDrawer.entryId, 'about');
    assert.equal(blankDrawer.contextInfo, null);
    assert.equal(blankDrawer.isContextual, false);
  }

  // Valid drawer ID with surrounding whitespace is trimmed cleanly
  const paddedDrawer = resolveContextualHelpPediaTarget({
    drawerTab: 'inventory',
    activeDrawerPediaEntryId: '  iron_plate  ',
    inspectedMachine: null,
    inspectedTile: null,
    fallbackEntryId: null,
    fallbackContextInfo: null,
  });
  assert.equal(paddedDrawer.entryId, 'iron_plate');
  assert.equal(paddedDrawer.contextInfo, null);
  assert.equal(paddedDrawer.isContextual, true);

  // 8. Guide fallbacks ('about' / 'tutorials') always clear stale non-null fallbackContextInfo
  const staleAboutFallback = resolveContextualHelpPediaTarget({
    drawerTab: 'none',
    activeDrawerPediaEntryId: null,
    inspectedMachine: null,
    inspectedTile: null,
    fallbackEntryId: null,
    fallbackContextInfo: genTile,
  });
  assert.equal(staleAboutFallback.entryId, 'about');
  assert.equal(staleAboutFallback.contextInfo, null);
  assert.equal(staleAboutFallback.isContextual, false);

  const staleTutorialsFallback = resolveContextualHelpPediaTarget({
    drawerTab: 'none',
    activeDrawerPediaEntryId: null,
    inspectedMachine: null,
    inspectedTile: null,
    fallbackEntryId: 'tutorials',
    fallbackContextInfo: genTile,
  });
  assert.equal(staleTutorialsFallback.entryId, 'tutorials');
  assert.equal(staleTutorialsFallback.contextInfo, null);
  assert.equal(staleTutorialsFallback.isContextual, false);
});

test('resolveInspectedBuildingBuildState computes inventory stock, craftability, queued count, and variant recipe state', () => {
  const baseSnap = {
    pocketMachines: {
      drill: 0,
      belt: 12,
      inserter: 2,
      furnace: 0,
      assembler: 0,
      generator: 0,
      lab: 0,
      splitter: 0,
      tunnel: 0,
      chest: 0,
    },
    pocketItems: {
      iron_plate: 20,
      copper_plate: 10,
      stone: 10,
      inserter: 1,
      steel_furnace: 2,
    },
    unlockedRecipes: ['iron_gear', 'steel_furnace', 'solar_panel'],
    craftingQueue: [
      {
        uid: 1,
        kind: 'machine' as const,
        resultId: 'generator',
        resultName: 'Coal Steam Generator',
        remainingCount: 2,
        batchesRemaining: 2,
        progress: 0.2,
        isIntermediate: false,
      },
    ],
  };

  // Base building with stock across pocketMachines + pocketItems -> Place More (×3)
  const inserterState = resolveInspectedBuildingBuildState(baseSnap, { type: 'inserter' });
  assert.equal(inserterState.toolId, 'inserter');
  assert.equal(inserterState.stockCount, 3);
  assert.equal(inserterState.isVariant, false);

  // Base building with 0 stock, sufficient ingredients, and 2 queued -> Craft +1 enabled
  const genState = resolveInspectedBuildingBuildState(baseSnap, { type: 'generator' });
  assert.equal(genState.toolId, 'generator');
  assert.equal(genState.stockCount, 0);
  assert.equal(genState.queuedCount, 2);
  assert.equal(genState.craftKind, 'machine');
  assert.equal(genState.canCraft, true);
  assert.ok(genState.maxCraftable >= 1);
  assert.ok(genState.costSummary.length > 0);

  // Base building with 0 stock and 0 ingredients -> Craft disabled with clear Need reason
  const emptySnap = {
    ...baseSnap,
    pocketItems: {},
    craftingQueue: [],
  };
  const emptyGenState = resolveInspectedBuildingBuildState(emptySnap, { type: 'generator' });
  assert.equal(emptyGenState.stockCount, 0);
  assert.equal(emptyGenState.canCraft, false);
  assert.ok(emptyGenState.unavailableReason?.startsWith('Need '));

  // Variant building in inventory -> Place More (×2)
  const steelFurnaceInStock = resolveInspectedBuildingBuildState(baseSnap, {
    type: 'furnace',
    variantItemId: 'steel_furnace',
  });
  assert.equal(steelFurnaceInStock.toolId, 'steel_furnace');
  assert.equal(steelFurnaceInStock.isVariant, true);
  assert.equal(steelFurnaceInStock.stockCount, 2);

  // Variant building with 0 stock and locked tech -> Craft disabled with Locked (Tech)
  const lockedVariant = resolveInspectedBuildingBuildState(
    { ...baseSnap, pocketItems: { steel_plate: 20, stone_brick: 20 }, unlockedRecipes: [] },
    { type: 'furnace', variantItemId: 'steel_furnace' }
  );
  assert.equal(lockedVariant.stockCount, 0);
  assert.equal(lockedVariant.canCraft, false);
  assert.equal(lockedVariant.unavailableReason, 'Locked (Tech)');
});


