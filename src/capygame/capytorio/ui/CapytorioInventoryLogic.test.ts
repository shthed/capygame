import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CAPYTORIO_ALL_RECIPES, CAPYTORIO_RECIPES, buildChestStorageSlots } from '../core/CapytorioData';
import {
  buildCapytorioPediaCatalog,
  filterCapytorioPediaCatalog,
  getCapytorioPediaEntry,
} from '../core/CapytorioPedia';
import {
  expandExternalSearchTerms,
  matchesExpandedSearchTerms,
  matchesExternalSearchAlias,
} from '../core/CapytorioExternalIdCodec';
import { searchCapytorioMap, type CapytorioMapSearchEngineLike } from '../mapgen/CapytorioMapSearch';
import {
  INSPECTOR_TAP_THROUGH_GUARD_MS,
  buildAssemblerCraftingFlowSlots,
  buildUnifiedInventory,
  computeMaxCraftableForRecipe,
  createInspectOpenTapGuard,
  disarmInspectOpenTapGuard,
  filterCraftCatalog,
  findBestCraftRecipeForItem,
  hasInspectModalDetails,
  isRecipeHandCraftable,
  resolveActiveDrawerPediaEntryId,
  resolveCraftRecipeStation,
  resolveInspectedBuildingBuildState,
  shouldSuppressInspectorGhostClick,
  shouldSuppressInspectorHoverTooltip,
} from './CapytorioInventoryLogic';
import {
  createLongPressController,
  installPostLongPressWindowGuard,
  type LongPressTimerHandle,
} from './CapytorioLongPress';
import { resolveContextualHelpPediaTarget } from '../CapytorioStateGuard';

test('Unified Inventory lists buildings and regular items in one pocketItems pool with no duplicates and honors Owned vs All toggle', () => {
  const snap = {
    pocketItems: {
      electric_mining_drill: 4,
      transport_belt: 24,
      inserter: 8,
      steam_engine: 2,
      splitter: 1,
      iron_plate: 40,
      copper_plate: 12,
      iron_ore: 0,
    },
  };

  // Owned only (default): only count > 0 entries appear when search is empty (or whitespace)
  const ownedRes = buildUnifiedInventory(snap, { searchQuery: '', showAllItems: false });
  assert.ok(ownedRes.entries.length > 0);
  assert.equal(
    ownedRes.entries.every((e) => e.count > 0),
    true,
    'Owned filter must show only entries with count > 0'
  );
  assert.equal(ownedRes.ownedCount, ownedRes.entries.length);

  const ownedWhitespaceRes = buildUnifiedInventory(snap, { searchQuery: '   ', showAllItems: false });
  assert.equal(ownedWhitespaceRes.entries.length, ownedRes.entries.length);
  assert.equal(ownedWhitespaceRes.entries.every((e) => e.count > 0), true);

  // Deduplication: 'inserter' appears once with unified pocketItems count 8
  const inserterEntries = ownedRes.entries.filter((e) => e.id === 'inserter');
  assert.equal(inserterEntries.length, 1);
  assert.equal(inserterEntries[0].count, 8);

  // Both placeable buildings (e.g. transport_belt) and regular items (e.g. iron_plate) live in the same unified list
  assert.ok(
    ownedRes.entries.some(
      (e) =>
        e.kind === 'item' &&
        e.id === 'transport_belt' &&
        e.placeable?.baseType === 'belt' &&
        e.count === 24
    )
  );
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

  // Non-empty search ALWAYS returns all matching items (owned + unowned) even when showAllItems is false
  const searchOffs = buildUnifiedInventory(snap, { searchQuery: 'Offs', showAllItems: false });
  assert.ok(
    searchOffs.entries.some((e) => e.id === 'offshore_pump' && e.count === 0),
    'Searching "Offs" while Owned filter is active must return unowned offshore_pump'
  );

  const searchIron = buildUnifiedInventory(snap, { searchQuery: 'iron', showAllItems: false });
  assert.ok(searchIron.entries.some((e) => e.id === 'iron_plate' && e.count === 40));
  assert.ok(
    searchIron.entries.some((e) => e.id === 'iron_ore' && e.count === 0),
    'Searching "iron" while Owned filter is active must include unowned iron items too'
  );
  assert.equal(searchIron.entries[0].count > 0, true, 'Owned matches stay sorted ahead of unowned matches');
});

test('Crafting filter toggles between All unlocked items and currently Craftable items across Logistics, Production, and Intermediate tabs', () => {
  const pocketCraftable = CAPYTORIO_RECIPES.filter((r) => r.pocketCraftable && r.unlockedByDefault);
  const pocketItems = {
    iron_plate: 10,
    copper_plate: 0,
    stone: 0,
  };

  // Iron gear wheel requires 2 iron_plate -> craftable (max 5)
  const gearRecipe = pocketCraftable.find(
    (r) => r.id === 'iron_gear_wheel' || r.result === 'iron_gear_wheel'
  );
  assert.ok(gearRecipe, 'iron_gear_wheel pocket recipe must exist');
  assert.equal(computeMaxCraftableForRecipe(pocketItems, gearRecipe!), 5);

  // Iron chest requires 8 iron_plate -> craftable (max 1); Splitter requires electronic_circuit -> 0
  const ironChestRecipe = pocketCraftable.find((r) => r.id === 'iron_chest');
  const splitterRecipe = pocketCraftable.find((r) => r.id === 'splitter');
  assert.ok(ironChestRecipe && splitterRecipe, 'iron_chest and splitter recipes must exist');
  assert.equal(computeMaxCraftableForRecipe(pocketItems, ironChestRecipe!), 1);
  assert.equal(computeMaxCraftableForRecipe(pocketItems, splitterRecipe!), 0);

  const allLogistics = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'logistics',
    searchQuery: '',
    showOnlyCraftable: false,
  });
  const onlyCraftableLogistics = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'logistics',
    searchQuery: '',
    showOnlyCraftable: true,
  });
  assert.ok(allLogistics.recipes.some((r) => r.id === 'iron_chest'));
  assert.ok(allLogistics.recipes.some((r) => r.id === 'splitter'));
  assert.ok(onlyCraftableLogistics.recipes.some((r) => r.id === 'iron_chest'));
  assert.ok(!onlyCraftableLogistics.recipes.some((r) => r.id === 'splitter'));
  assert.ok(onlyCraftableLogistics.recipes.length < allLogistics.recipes.length);

  // Non-empty crafting search ALWAYS returns all matching recipes across all tabs & craftable/uncraftable states
  const searchOffsCraft = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'logistics',
    searchQuery: 'Offs',
    showOnlyCraftable: true,
  });
  assert.ok(
    searchOffsCraft.recipes.some((r) => r.id === 'offshore_pump'),
    'Searching "Offs" on Logistics tab with Craftable filter active must still return offshore_pump'
  );

  const searchFromLuaTab = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'lua',
    searchQuery: 'splitter',
    showOnlyCraftable: true,
  });
  assert.ok(
    searchFromLuaTab.recipes.some((r) => r.id === 'splitter'),
    'Searching "splitter" on Lua tab with Craftable filter active must still return uncraftable splitter'
  );

  const allProduction = filterCraftCatalog(pocketItems, pocketCraftable, {
    craftGroup: 'production',
    searchQuery: '',
    showOnlyCraftable: false,
  });
  assert.ok(allProduction.recipes.some((r) => r.id === 'electric_mining_drill'));
  assert.ok(allProduction.recipes.some((r) => r.id === 'assembling_machine_1'));
  assert.ok(allProduction.recipes.some((r) => r.id === 'steam_engine'));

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

test('Capypedia search always returns all matching entries across categories and statuses while empty search respects active filters', () => {
  const catalog = buildCapytorioPediaCatalog();
  assert.ok(catalog.length > 20, 'Capypedia catalog must be populated');

  // Empty search respects narrow category & status filters
  const techOnly = filterCapytorioPediaCatalog(catalog, {
    categoryFilter: 'tech',
    statusFilter: 'live',
    searchQuery: '',
  });
  assert.ok(techOnly.length > 0);
  assert.equal(
    techOnly.every((e) => e.category === 'tech' && (e.status ?? 'live') === 'live'),
    true,
    'Empty search must respect categoryFilter and statusFilter'
  );

  // Non-empty search bypasses narrow category & status filters to return all matching entries
  const searchOffs = filterCapytorioPediaCatalog(catalog, {
    categoryFilter: 'tech',
    statusFilter: 'upcoming',
    searchQuery: 'Offs',
  });
  assert.ok(
    searchOffs.some((e) => e.id === 'offshore_pump'),
    'Searching "Offs" in Capypedia while filtered to Tech + Upcoming must still return live offshore_pump'
  );
  assert.equal(
    searchOffs[0]?.id,
    'offshore_pump',
    'Searching "Offs" must rank prefix-matching Offshore pump at index 0'
  );
});

test('Capypedia catalog sorts intelligently by Live-first, category progression, family tiers, and search relevance', () => {
  const catalog = buildCapytorioPediaCatalog();
  assert.ok(catalog.length > 30, 'Expected populated Capypedia catalog');

  // 1. Guide entries remain pinned at indices 0..2
  assert.equal(catalog[0]?.category, 'guide');
  assert.equal(catalog[1]?.category, 'guide');
  assert.equal(catalog[2]?.category, 'guide');

  // 2. All Live entries come before Upcoming Space Age entries in All view
  const firstUpcomingIdx = catalog.findIndex((e) => (e.status ?? 'live') === 'upcoming');
  if (firstUpcomingIdx >= 0) {
    for (let i = 0; i < firstUpcomingIdx; i++) {
      assert.equal(
        catalog[i].status ?? 'live',
        'live',
        `Expected live entry before index ${firstUpcomingIdx}, got ${catalog[i].id} (${catalog[i].status})`
      );
    }
    for (let i = firstUpcomingIdx; i < catalog.length; i++) {
      assert.equal(
        catalog[i].status,
        'upcoming',
        `Expected upcoming entry at/after index ${firstUpcomingIdx}, got ${catalog[i].id} (${catalog[i].status})`
      );
    }
  }

  // 3. Within Live entries, categories progress logically (Guide -> Buildings -> Logistics -> Ores -> Fluids -> Parts -> Science -> Tech -> Planets -> Quality -> World)
  const idxOf = (id: string) => catalog.findIndex((e) => e.id === id);
  assert.ok(idxOf('electric_mining_drill') > 2, 'Buildings must come immediately after Guide entries');
  assert.ok(
    idxOf('electric_mining_drill') < idxOf('transport_belt'),
    'Buildings must precede Logistics'
  );
  assert.ok(idxOf('transport_belt') < idxOf('iron_ore'), 'Logistics must precede Ores');
  assert.ok(idxOf('iron_ore') < idxOf('water'), 'Ores must precede Fluids');
  assert.ok(idxOf('water') < idxOf('iron_plate'), 'Fluids must precede Parts');
  assert.ok(
    idxOf('iron_plate') < idxOf('automation_science_pack'),
    'Parts must precede Science'
  );

  // 4. Within-category family & tier progression
  assert.ok(
    idxOf('iron_plate') < idxOf('uranium_235'),
    'Basic Iron plate must sort before late-game Uranium-235 inside Parts'
  );
  assert.ok(
    idxOf('automation_science_pack') < idxOf('rocket_part'),
    'Automation science pack must sort before Rocket part inside Science'
  );
  assert.ok(
    idxOf('small_electric_pole') < idxOf('medium_electric_pole') &&
      idxOf('medium_electric_pole') < idxOf('big_electric_pole') &&
      idxOf('big_electric_pole') < idxOf('substation'),
    'Electric poles must sort Small -> Medium -> Big -> Substation'
  );
  assert.ok(
    idxOf('quality:normal') < idxOf('quality:uncommon') &&
      idxOf('quality:uncommon') < idxOf('quality:rare') &&
      idxOf('quality:rare') < idxOf('quality:epic') &&
      idxOf('quality:epic') < idxOf('quality:legendary'),
    'Quality tiers must sort ascending from Normal to Legendary'
  );

  // 5. Search relevance ranks exact title matches ahead of prefix and body-only matches
  const pipeResults = filterCapytorioPediaCatalog(catalog, {
    categoryFilter: 'all',
    statusFilter: 'all',
    searchQuery: 'pipe',
  });
  assert.equal(pipeResults[0]?.id, 'pipe', 'Exact search "pipe" must rank Pipe first');
  assert.equal(
    pipeResults[1]?.id,
    'pipe_to_ground',
    'Prefix search "pipe" must rank Pipe to ground second'
  );
});

test('CapytorioInventoryCraftDrawer UI guard: unified single inventory, no Machines tab, and tapping tiles selects without auto-crafting', () => {
  const drawerPath = path.resolve(
    process.cwd(),
    'src/capygame/capytorio/ui/CapytorioInventoryCraftDrawer.tsx'
  );
  const src = fs.readFileSync(drawerPath, 'utf8');

  assert.ok(
    !src.includes('Starter Buildings'),
    'Inventory drawer must not separate Starter Buildings from regular inventory'
  );
  assert.ok(
    !src.includes('onCraftMachine'),
    'Inventory drawer must not reference removed onCraftMachine handler'
  );
  assert.ok(
    !src.includes("id: 'machines'"),
    'Crafting drawer must not expose a separate machines tab'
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

  // Verify onCraftRecipe is only invoked from explicit Craft buttons, not crafting grid tile clicks
  const craftPaneStart = src.indexOf("drawerTab === 'craft' ? 'flex' : 'hidden lg:flex'");
  const tileSectionEnd = src.indexOf('capytorio-craft-detail-bar');
  assert.ok(craftPaneStart > 0 && tileSectionEnd > craftPaneStart);
  const gridSection = src.slice(craftPaneStart, tileSectionEnd);
  assert.ok(
    !gridSection.includes('onCraftRecipe('),
    'Tapping crafting grid tiles must only select the item and never auto-craft'
  );
  assert.ok(
    src.includes('capytorio-craft-highlighted-name') && src.includes('hoveredCraftRecipeId'),
    'Crafting drawer must display the currently highlighted (hovered or selected) recipe name prominently'
  );
  assert.ok(
    src.includes('capytorio-inv-detail-bar') && src.includes('capytorio-inv-craft-btn-1'),
    'Inventory drawer must allow crafting the selected pocket-craftable item directly from the Inventory page'
  );
  assert.ok(
    src.includes('onLongPress={') && src.includes('onSelectedPediaEntryChange'),
    'Inventory & crafting drawer must wire long-press Capypedia opening and selected-item Help sync'
  );
  assert.ok(
    src.includes("(craftGroup !== 'lua' || Boolean(craftNeedle))"),
    'Crafting detail/action bar must stay visible when searching Crafting from the .lua tab'
  );
  assert.ok(
    src.includes('showOnlyCraftable && !craftNeedle &&'),
    'Empty-state Show All Recipes button must stay hidden during zero-match Crafting searches'
  );

  const hudSrc =
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );
  assert.ok(
    hudSrc.includes('snap.freeBuildMode && (chestPocketShowAll || Boolean(needle))'),
    'Chest pocket search in Free Build Mode must expand across All Free items whenever a search query is non-empty'
  );
  assert.ok(
    hudSrc.includes('if (needle) setChestPocketSearch(\'\');') &&
      hudSrc.includes('!needle && !chestPocketShowAll') &&
      hudSrc.includes('chestPocketShowAll || Boolean(needle)'),
    'Chest pocket Owned/All Free pills must reflect global search and clear search when clicking Owned'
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
      selectedTool: 'transport_belt',
      detailRecipeResultId: 'iron_gear_wheel',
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
      selectedTool: 'electric_mining_drill',
      detailRecipeResultId: 'iron_gear_wheel',
      isLuaTab: false,
    }),
    'electric_mining_drill'
  );

  // Mobile Crafting tab resolves selected recipe result
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'craft',
      lastInteractedPane: null,
      selectedInventoryEntryId: 'iron_plate',
      selectedTool: 'electric_mining_drill',
      detailRecipeResultId: 'copper_cable',
      isLuaTab: false,
    }),
    'copper_cable'
  );

  // Desktop dual-pane (drawerTab='inventory') after selecting a crafting building recipe
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'inventory',
      lastInteractedPane: 'craft',
      selectedInventoryEntryId: 'iron_plate',
      selectedTool: 'electric_mining_drill',
      detailRecipeResultId: 'stone_furnace',
      isLuaTab: false,
    }),
    'stone_furnace'
  );

  // Mod .lua tab has no crafting entry so falls back to inventory selection
  assert.equal(
    resolveActiveDrawerPediaEntryId({
      drawerTab: 'craft',
      lastInteractedPane: 'craft',
      selectedInventoryEntryId: 'copper_plate',
      selectedTool: 'transport_belt',
      detailRecipeResultId: 'iron_gear_wheel',
      isLuaTab: true,
    }),
    'copper_plate'
  );
});

test('resolveContextualHelpPediaTarget opens Capypedia for inspected building (starter or variant), pinned building, or selected inventory/craft item', () => {
  const genTile = { machine: { type: 'generator', variantItemId: 'steam_engine' } };
  // 1. Building Inspector modal open on Steam engine
  const inspectGen = resolveContextualHelpPediaTarget({
    drawerTab: 'inspect',
    activeDrawerPediaEntryId: null,
    inspectedMachine: { type: 'generator', variantItemId: 'steam_engine' },
    inspectedTile: genTile,
    fallbackEntryId: 'electric_mining_drill',
    fallbackContextInfo: null,
  });
  assert.equal(inspectGen.entryId, 'steam_engine');
  assert.equal(inspectGen.contextInfo, genTile);
  assert.equal(inspectGen.isContextual, true);

  // 2. Building Inspector modal open on a variant building (Steel furnace)
  const variantTile = { machine: { type: 'furnace', variantItemId: 'steel_furnace' } };
  const inspectVariant = resolveContextualHelpPediaTarget({
    drawerTab: 'inspect',
    activeDrawerPediaEntryId: null,
    inspectedMachine: { type: 'furnace', variantItemId: 'steel_furnace' },
    inspectedTile: variantTile,
    fallbackEntryId: 'electric_mining_drill',
    fallbackContextInfo: null,
  });
  assert.equal(inspectVariant.entryId, 'steel_furnace');
  assert.equal(inspectVariant.contextInfo, variantTile);
  assert.equal(inspectVariant.isContextual, true);

  // 3. Pinned building in Entity Info panel while no modal is open
  const pinnedInspect = resolveContextualHelpPediaTarget({
    drawerTab: 'none',
    activeDrawerPediaEntryId: null,
    inspectedMachine: { type: 'assembler', variantItemId: 'assembling_machine_1' },
    inspectedTile: { machine: { type: 'assembler', variantItemId: 'assembling_machine_1' } },
    fallbackEntryId: 'electric_mining_drill',
    fallbackContextInfo: null,
  });
  assert.equal(pinnedInspect.entryId, 'assembling_machine_1');
  assert.equal(pinnedInspect.isContextual, true);

  // 4. Character drawer selected item still wins when inventory/craft is open
  const invSelected = resolveContextualHelpPediaTarget({
    drawerTab: 'inventory',
    activeDrawerPediaEntryId: 'iron_plate',
    inspectedMachine: { type: 'generator', variantItemId: 'steam_engine' },
    inspectedTile: genTile,
    fallbackEntryId: 'electric_mining_drill',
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
    fallbackEntryId: 'transport_belt',
    fallbackContextInfo: genTile,
  });
  assert.equal(fallback.entryId, 'transport_belt');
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

test('resolveInspectedBuildingBuildState computes unified pocketItems stock, recipe craftability, queued count, and locked tech state', () => {
  const baseSnap = {
    pocketItems: {
      transport_belt: 12,
      inserter: 3,
      iron_plate: 20,
      iron_gear_wheel: 10,
      pipe: 10,
      copper_plate: 10,
      stone: 10,
      steel_furnace: 2,
    },
    unlockedRecipes: ['iron_gear_wheel', 'steel_furnace', 'solar_panel', 'steam_engine', 'inserter'],
    craftingQueue: [
      {
        uid: 1,
        kind: 'recipe' as const,
        resultId: 'steam_engine',
        resultName: 'Steam engine',
        remainingCount: 2,
        batchesRemaining: 2,
        progress: 0.2,
        isIntermediate: false,
      },
    ],
  };

  // Starter building with stock in unified pocketItems -> Place More (×3)
  const inserterState = resolveInspectedBuildingBuildState(baseSnap, {
    type: 'inserter',
    variantItemId: 'inserter',
  });
  assert.equal(inserterState.toolId, 'inserter');
  assert.equal(inserterState.stockCount, 3);
  assert.equal(inserterState.craftKind, 'recipe');

  // Starter building (Steam engine) with 0 stock, sufficient ingredients, and 2 queued -> Craft +1 enabled
  const genState = resolveInspectedBuildingBuildState(baseSnap, {
    type: 'generator',
    variantItemId: 'steam_engine',
  });
  assert.equal(genState.toolId, 'steam_engine');
  assert.equal(genState.stockCount, 0);
  assert.equal(genState.queuedCount, 2);
  assert.equal(genState.craftKind, 'recipe');
  assert.equal(genState.canCraft, true);
  assert.ok(genState.maxCraftable >= 1);
  assert.ok(genState.costSummary.length > 0);

  // Starter building with 0 stock and 0 ingredients -> Craft disabled with clear Need reason
  const emptySnap = {
    ...baseSnap,
    pocketItems: {},
    craftingQueue: [],
  };
  const emptyGenState = resolveInspectedBuildingBuildState(emptySnap, {
    type: 'generator',
    variantItemId: 'steam_engine',
  });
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

  // Locked out-of-stock Electric furnace (before advanced_material_processing_2) -> Locked (Tech)
  const lockedElectricFurnace = resolveInspectedBuildingBuildState(
    {
      ...baseSnap,
      pocketItems: { steel_plate: 20, advanced_circuit: 10, stone_brick: 20 },
      unlockedRecipes: ['iron_gear_wheel'],
    },
    { type: 'furnace', variantItemId: 'electric_furnace' }
  );
  assert.equal(lockedElectricFurnace.toolId, 'electric_furnace');
  assert.equal(lockedElectricFurnace.stockCount, 0);
  assert.equal(lockedElectricFurnace.canCraft, false);
  assert.equal(lockedElectricFurnace.unavailableReason, 'Locked (Tech)');

  // Variant building with 0 stock and locked tech -> Craft disabled with Locked (Tech)
  const lockedVariant = resolveInspectedBuildingBuildState(
    { ...baseSnap, pocketItems: { steel_plate: 20, stone_brick: 20 }, unlockedRecipes: [] },
    { type: 'furnace', variantItemId: 'steel_furnace' }
  );
  assert.equal(lockedVariant.stockCount, 0);
  assert.equal(lockedVariant.canCraft, false);
  assert.equal(lockedVariant.unavailableReason, 'Locked (Tech)');
});

test('Capytorio Inspect interaction guard: single tap pins any building in top-right info panel without backdrop click-through flicker', () => {
  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  const managerSrc =
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
      'utf8'
    );
  const infoPanelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
    'utf8'
  );

  // Backdrop must dismiss on direct-target pointerdown, never onClick (which self-dismisses after canvas pointerup)
  assert.match(
    hudSrc,
    /onPointerDown=\{\(e\) => \{\s*if \(e\.target === e\.currentTarget\) \{\s*setDrawerTab\('none'\);\s*\}\s*\}\}/,
    'CapytorioHud modal backdrop must close on direct-target pointerdown to prevent pointerup -> synthetic click flicker'
  );
  // Explicitly inspected tiles stay pinned in the top-right info window even when moving mouse toward the panel
  assert.match(
    hudSrc,
    /const isInfoPinned = inspectedTile !== null;/,
    'CapytorioHud must keep explicitly inspected tiles pinned in the top-right Entity Info panel'
  );
  // PlayStyleManager must treat all buildings uniformly (1st tap selects/pins in top-right, 2nd tap opens full modal)
  assert.ok(
    !managerSrc.includes('const isConfigurableMachine ='),
    'PlayStyleManager must not split Inspect behavior via isConfigurableMachine'
  );
  assert.match(
    managerSrc,
    /openInspectorModal: alreadyInspectingMachine,/,
    'PlayStyleManager must open the full inspector modal uniformly on a second tap of the already-selected building'
  );
  // Belt-like entities in top-right info panel must expose the same Open modal button as other machines
  assert.match(
    infoPanelSrc,
    /m\.type === 'splitter' \? 'capytorio-info-configure-btn' : 'capytorio-info-open-btn'/,
    'CapytorioEntityInfoPanel must expose the Open full inspector button on belts and underground belts'
  );
  // Hold-and-drag with Inspect tool continuously selects tiles under pointer while walking
  const viewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(
    viewSrc,
    /setCapytorioInspectDragActive\(true\)/,
    'CapyGameView must enable live inspect drag-selection when dragging past the 6px threshold'
  );
  assert.match(
    viewSrc,
    /setCapytorioInspectDragActive\(false\)/,
    'CapyGameView must clear inspect drag-selection on pointer release'
  );
  assert.match(
    managerSrc,
    /this\.(?:host\.)?capytorioInspectDragActive &&\s*isInspectHover &&/,
    'PlayStyleManager/CapytorioPlayController must update inspectedTile live during Inspect hold-and-drag'
  );
  assert.match(
    managerSrc,
    /this\.(?:host\.)?capytorioInspectDragActive &&\s*this\.(?:host\.)?hasCapytorioPointerNdc &&/,
    'PlayStyleManager/CapytorioPlayController must continuously re-raycast and select tiles while walking with Inspect held'
  );
});

test('buildChestStorageSlots packs chest items by authentic Factorio stack sizes (100 plates, 50 ore, 200 circuits) with red-bar locks', () => {
  // 63 iron plates fit cleanly into Slot 1 (stack size 100) rather than splitting into 10-item stacks
  const slots63Plates = buildChestStorageSlots({ iron_plate: 63 }, null);
  assert.equal(slots63Plates.length, 16);
  assert.equal(slots63Plates[0].itemId, 'iron_plate');
  assert.equal(slots63Plates[0].count, 63);
  assert.equal(slots63Plates[1].itemId, null);

  // 250 iron plates pack into 2 full stacks of 100 + 1 stack of 50
  const slots250Plates = buildChestStorageSlots({ iron_plate: 250 }, null);
  assert.equal(slots250Plates[0].count, 100);
  assert.equal(slots250Plates[1].count, 100);
  assert.equal(slots250Plates[2].count, 50);
  assert.equal(slots250Plates[3].itemId, null);

  // 125 coal (stack size 50) + 250 electronic circuits (stack size 200)
  const mixed = buildChestStorageSlots({ coal: 125, electronic_circuit: 250 }, null);
  assert.equal(mixed[0].itemId, 'coal');
  assert.equal(mixed[0].count, 50);
  assert.equal(mixed[1].count, 50);
  assert.equal(mixed[2].count, 25);
  assert.equal(mixed[3].itemId, 'electronic_circuit');
  assert.equal(mixed[3].count, 200);
  assert.equal(mixed[4].count, 50);

  // Red-bar limit of 4 locks slots 5..16 while preserving existing items in slot 5
  const limited = buildChestStorageSlots({ iron_plate: 465 }, 4);
  assert.equal(limited[3].locked, false);
  assert.equal(limited[3].count, 100);
  assert.equal(limited[4].locked, true);
  assert.equal(limited[4].itemId, 'iron_plate');
  assert.equal(limited[4].count, 65);
  assert.equal(limited[15].locked, true);

  // Multi-item + overflow safety: total displayed count always equals total buffered count
  const multi = buildChestStorageSlots({ iron_plate: 750, copper_plate: 650 }, 12);
  const sum = multi.reduce((acc, c) => acc + c.count, 0);
  assert.equal(sum, 1400);

  // Capypedia UI guards: no "Click any entity below" and no "Starter Kit" stat card
  const pediaViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioPediaView.tsx'),
    'utf8'
  );
  const pediaSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/core/CapytorioPedia.ts'),
    'utf8'
  );
  assert.ok(
    !pediaViewSrc.includes('Click any entity below'),
    'CapytorioPediaView must omit "Click any entity below" from the scanned tile banner'
  );
  assert.ok(
    !pediaSrc.includes("label: 'Starter Kit'"),
    'CapytorioPedia must not emit a Starter Kit stat card'
  );
});

test('hasInspectModalDetails blocks bare terrain modals and Assembler Recipe picker only renders for assemblers', () => {
  assert.equal(hasInspectModalDetails(null), false);
  assert.equal(hasInspectModalDetails(undefined), false);
  // Bare terrain (e.g. Meadow Grass, Water) has no modal details
  assert.equal(
    hasInspectModalDetails({
      machine: null,
      landingPad: null,
      resource: null,
      tree: null,
      spilledTotalCount: 0,
    }),
    false
  );
  // Tiles with a building, Landing Pad, ore seam, tree, or spilled items DO have modal details
  assert.equal(hasInspectModalDetails({ machine: { type: 'furnace' } }), true);
  assert.equal(hasInspectModalDetails({ landingPad: { storedTotal: 0 } }), true);
  assert.equal(hasInspectModalDetails({ resource: { id: 'iron_ore' } }), true);
  assert.equal(hasInspectModalDetails({ tree: { name: 'Grove Tree' } }), true);
  assert.equal(hasInspectModalDetails({ spilledTotalCount: 2 }), true);

  const hudSrc =
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );
  const quickbarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioQuickbar.tsx'),
    'utf8'
  );
  assert.ok(
    !hudSrc.includes("(!inspected || inspected.type === 'assembler')"),
    'CapytorioHud must never render Assembler Recipe on non-machine tiles'
  );
  assert.match(
    hudSrc,
    /\{inspected\?\.type === 'assembler' && \(/,
    'CapytorioHud must restrict the Assembler Recipe picker strictly to assembling machines'
  );
  assert.equal(
    quickbarSrc.includes("setDrawerTab('inspect')"),
    false,
    'CapytorioQuickbar must not open the centered inspect modal for bare terrain tiles (Inspect button toggles Inspect / Pipette instead)'
  );
  assert.ok(
    quickbarSrc.includes('onToggleInspectPipetteMode') &&
      quickbarSrc.includes('onCycleInspectMode'),
    'CapytorioQuickbar Inspect button must wire onCycleInspectMode (Inspect -> Pipette -> Unselected)'
  );
  assert.ok(
    quickbarSrc.includes("onSelectTool(selected ? 'none' : toolId, false)"),
    'Re-tapping an already-selected Quickbar item must unselect into Unselected / Move mode'
  );
  assert.equal(
    quickbarSrc.includes("onSelectTool(selected ? 'mine' : toolId, false)"),
    false,
    'Neither placeable nor pocket Quickbar slots may revert to Inspect (mine) on re-tap'
  );
});

test('Free Build Mode unlocks zero-ingredient crafting counts, filterCraftCatalog, and inspected building Free Build state', () => {
  const reactorRecipe = CAPYTORIO_RECIPES.find((r) => r.id === 'nuclear_reactor');
  assert.ok(reactorRecipe, 'nuclear_reactor recipe must exist in CAPYTORIO_RECIPES');

  // Normal mode: empty pocket cannot craft nuclear_reactor
  assert.equal(computeMaxCraftableForRecipe({}, reactorRecipe, false), 0);
  // Free Build Mode: empty pocket can craft up to 50 batches immediately
  assert.equal(computeMaxCraftableForRecipe({}, reactorRecipe, true), 50);

  const normalCraftable = filterCraftCatalog({}, CAPYTORIO_RECIPES, {
    craftGroup: 'production',
    searchQuery: '',
    showOnlyCraftable: true,
    freeBuildMode: false,
  });
  assert.equal(normalCraftable.recipes.length, 0);

  const freeCraftable = filterCraftCatalog({}, CAPYTORIO_RECIPES, {
    craftGroup: 'production',
    searchQuery: '',
    showOnlyCraftable: true,
    freeBuildMode: true,
  });
  assert.ok(
    freeCraftable.recipes.some((r) => r.id === 'nuclear_reactor'),
    'Free Build Mode must mark all production recipes as craftable even with empty pockets'
  );

  // Inspected building build state reflects free placement & free crafting when freeBuildMode is true
  const freeState = resolveInspectedBuildingBuildState(
    {
      pocketItems: {},
      unlockedRecipes: [],
      craftingQueue: [],
      freeBuildMode: true,
    },
    { type: 'assembler', variantItemId: 'assembling_machine_3' }
  );
  assert.ok(freeState);
  assert.equal(freeState.craftKind, 'recipe');
  assert.equal(freeState.canCraft, true);
  assert.equal(freeState.maxCraftable, 50);
  assert.equal(freeState.costSummary, 'Free Build');

  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapySettingsModal.tsx'),
    'utf8'
  );
  const drawerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioInventoryCraftDrawer.tsx'),
    'utf8'
  );
  const quickbarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioQuickbar.tsx'),
    'utf8'
  );
  assert.ok(settingsSrc.includes('settings-capytorio-free-build'));
  assert.ok(drawerSrc.includes('capytorio-free-build-badge'));
  assert.ok(drawerSrc.includes('capytorio-inv-free-grant-10'));
  assert.ok(drawerSrc.includes('capytorio-inv-pin-quickbar'));
  assert.ok(quickbarSrc.includes('capytorio-quickbar-free-badge'));

  const hudSrc =
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );
  const infoPanelSrc =
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioEntityInfoFluidChestSection.tsx'),
      'utf8'
    );
  assert.ok(hudSrc.includes('capytorio-chest-put-selected'));
  assert.ok(!hudSrc.includes('capytorio-chest-deposit-quickbar'));
  assert.ok(hudSrc.includes('capytorio-chest-pocket-toggle'));
  assert.ok(hudSrc.includes('capytorio-chest-take-items-bar'));
  assert.ok(hudSrc.includes('capytorio-chest-limit-toggle'));
  assert.ok(hudSrc.includes('capytorio-chest-pin-selected'));
  assert.ok(hudSrc.includes('Fuel Input'));
  assert.ok(hudSrc.includes('Spent Fuel'));
  assert.ok(infoPanelSrc.includes('capytorio-info-chest-put-selected'));
  assert.ok(!infoPanelSrc.includes('capytorio-info-chest-deposit-bar'));
  assert.ok(infoPanelSrc.includes('capytorio-info-chest-pocket-toggle'));
});

test('Task 4 & Task 5: Move-to-ghost wiring, standard-size EntityInfoPanel icon buttons, UI/Text scale sliders, and distortion-free CSS variables', () => {
  const root = process.cwd();
  const infoPanelSrc =
    fs.readFileSync(
      path.resolve(root, 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(root, 'src/capygame/capytorio/ui/CapytorioEntityInfoBeltSection.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(root, 'src/capygame/capytorio/ui/CapytorioEntityInfoFluidChestSection.tsx'),
      'utf8'
    );
  const hudSrc =
    fs.readFileSync(
      path.resolve(root, 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(root, 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );
  const gameViewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const playStyleSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const controllerSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
    'utf8'
  );
  const settingsSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapySettingsModal.tsx'),
    'utf8'
  );
  const cssSrc = fs.readFileSync(path.resolve(root, 'src/index.css'), 'utf8');

  // Task 4: Move button wiring across all layers
  assert.ok(infoPanelSrc.includes('data-testid="capytorio-info-move-btn"'));
  assert.ok(infoPanelSrc.includes('onMoveMachineAt?.') || infoPanelSrc.includes('onMoveMachineAt('));
  assert.ok(hudSrc.includes('onMoveMachineAt={onMoveMachineAt}'));
  assert.ok(hudSrc.includes('data-testid="capytorio-inspect-move-btn"'));
  assert.ok(gameViewSrc.includes('onMoveMachineAt:'));
  assert.ok(gameViewSrc.includes('moveCapytorioMachineAt'));
  assert.ok(playStyleSrc.includes('public moveCapytorioMachineAt('));
  assert.ok(controllerSrc.includes('public moveCapytorioMachineAt('));

  // Task 5a: Standard tactile icon button sizes & 390px-safe layout in CapytorioEntityInfoPanel
  assert.ok(!infoPanelSrc.includes('w-[18px]'), 'No legacy 18px icon buttons may remain');
  assert.ok(!infoPanelSrc.includes('h-[18px]'), 'No legacy 18px compact buttons may remain');
  assert.ok(!infoPanelSrc.includes('w-4 h-4'), 'No legacy 16px header/stack buttons may remain');
  assert.ok(infoPanelSrc.includes('w-7 h-7'), 'Header and action icon buttons must use standard w-7 h-7');
  assert.ok(infoPanelSrc.includes('w-3.5 h-3.5'), 'Standard icon buttons must use w-3.5 h-3.5 icons');
  assert.ok(
    infoPanelSrc.includes('max-w-[calc(100vw-1rem-var(--sal)-var(--sar))]'),
    'Entity info panel must clamp width cleanly for 390px mobile screens'
  );
  assert.ok(
    !infoPanelSrc.includes('bottom-[calc(64px+var(--sab))]') &&
      infoPanelSrc.includes("top-[calc(44px+var(--sat))]") &&
      infoPanelSrc.includes('w-[216px] sm:w-60'),
    'Entity info panel must float compactly in the top-right on mobile instead of blocking bottom controls'
  );
  assert.ok(
    hudSrc.includes('data-testid="capytorio-turret-ammo-inventory"') &&
      hudSrc.includes('qty: activeSelectedPocketQty') &&
      hudSrc.includes('qty: selectedQuickHave'),
    'Inspect modal must expose turret 1-slot ammo inventory and bind +All chest deposits strictly to pocket count'
  );
  assert.ok(
    infoPanelSrc.includes(
      'max-h-[44dvh] sm:max-h-[calc(100dvh-140px-var(--sat)-var(--sab))] overflow-y-auto overscroll-contain touch-pan-y'
    ),
    'Expanded entity info panel body must constrain to 44dvh on mobile and scroll without overlapping bottom controls'
  );
  assert.ok(
    infoPanelSrc.includes('onSetInspectorCamOffsetZ('),
    'Entity info panel must pan 3D camera upward when expanded on compact mobile viewports'
  );

  // Task 5b: Settings UI Size & Text Size sliders visible in both Basic and Advanced modes
  const uiScaleIdx = settingsSrc.indexOf('data-testid="settings-ui-scale"');
  const textScaleIdx = settingsSrc.indexOf('data-testid="settings-text-scale"');
  const resetScaleIdx = settingsSrc.indexOf('data-testid="settings-reset-ui-text-scale"');
  const advBlockIdx = settingsSrc.indexOf('{isAdvancedMode && (');
  assert.ok(uiScaleIdx > 0, 'settings-ui-scale slider must exist');
  assert.ok(textScaleIdx > 0, 'settings-text-scale slider must exist');
  assert.ok(resetScaleIdx > 0, 'settings-reset-ui-text-scale button must exist');
  assert.ok(
    advBlockIdx > uiScaleIdx && advBlockIdx > textScaleIdx && advBlockIdx > resetScaleIdx,
    'Interface & Readability UI/Text scale controls must be visible in both Basic and Advanced modes'
  );

  // Task 5c: CSS variables synced on documentElement with zero WebGL canvas distortion
  assert.ok(gameViewSrc.includes("'--capy-ui-scale'"));
  assert.ok(gameViewSrc.includes("'--capy-text-scale'"));
  assert.ok(gameViewSrc.includes('w-[72px] h-[72px]'), 'Touch joystick outer ring must stay raw px');
  assert.ok(gameViewSrc.includes('w-[24px] h-[24px]'), 'Touch joystick inner thumb must stay raw px');
  assert.ok(
    gameViewSrc.includes('w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45'),
    'Object finder reticle diamond must center via -translate-x-1/2 -translate-y-1/2'
  );
  const canvasHostMatch = gameViewSrc.match(/data-testid="capygame-canvas-container"[\s\S]{0,700}\/>/);
  assert.ok(canvasHostMatch, 'Canvas host container must exist');
  assert.ok(
    !/transform|zoom|--capy-ui-scale|--capy-text-scale/.test(canvasHostMatch[0]),
    'WebGL canvas host must never apply CSS transform/zoom scaling'
  );

  assert.ok(cssSrc.includes('--capy-ui-scale: 1;'));
  assert.ok(cssSrc.includes('--capy-text-scale: 1;'));
  assert.ok(cssSrc.includes('--spacing: calc(0.25rem * var(--capy-ui-scale, 1));'));
  assert.ok(cssSrc.includes('--text-xs: calc(0.75rem * var(--capy-text-scale, 1));'));
  assert.ok(cssSrc.includes('--text-3xl: calc(1.875rem * var(--capy-text-scale, 1));'));
  assert.ok(cssSrc.includes('.text-\\[10px\\]'), 'Arbitrary text-[10px] must scale with --capy-text-scale');
  assert.ok(cssSrc.includes('.sm\\:text-\\[13px\\]'), 'Responsive sm:text-[13px] must scale with --capy-text-scale');
  assert.ok(
    !/html[^{]*\{[^}]*font-size\s*:/.test(cssSrc),
    'src/index.css must never mutate html { font-size }'
  );
});

// lore-guard:allow-interop-fixture:start
test('Original Factorio name search aliases find renamed Capytorio entries across Capypedia, Inventory, Crafting, Techs, Blueprints, Docs, and Map Search', () => {
  // 1. Capypedia search ranking & deep-link resolution
  const catalog = buildCapytorioPediaCatalog();
  const topPedia = (q: string) =>
    filterCapytorioPediaCatalog(catalog, {
      categoryFilter: 'all',
      statusFilter: 'all',
      searchQuery: q,
    });

  assert.equal(topPedia('roboport')[0]?.id, 'beeport', 'Searching "roboport" must rank Beeport #1');
  assert.ok(
    topPedia('personal roboport').some((e) => e.id === 'personal_beeport_equipment'),
    'Searching "personal roboport" must find Personal beeport'
  );
  assert.equal(topPedia('construction robot')[0]?.id, 'worker_bee', 'Searching "construction robot" must rank Worker bee #1');
  assert.equal(topPedia('logistic robot')[0]?.id, 'forager_bee', 'Searching "logistic robot" must rank Forager bee #1');
  assert.equal(topPedia('spidertron')[0]?.id, 'capytron', 'Searching "spidertron" must rank Capytron #1');
  assert.equal(
    topPedia('kovarex')[0]?.id,
    'tech:cascade_enrichment_process',
    'Searching "kovarex" must rank Cascade enrichment process #1'
  );
  assert.equal(topPedia('nauvis')[0]?.id, 'planet:capys_world', 'Searching "nauvis" must rank Capys World #1');
  assert.equal(topPedia('vulcanus')[0]?.id, 'planet:lava_world', 'Searching "vulcanus" must rank Lava World #1');
  assert.equal(topPedia('gleba')[0]?.id, 'planet:swamp_world', 'Searching "gleba" must rank Swamp World #1');
  assert.equal(topPedia('fulgora')[0]?.id, 'planet:zappy_world', 'Searching "fulgora" must rank Zappy World #1');
  assert.equal(topPedia('aquilo')[0]?.id, 'planet:penguin_world', 'Searching "aquilo" must rank Penguin World #1');
  assert.equal(topPedia('shattered planet')[0]?.id, 'planet:booped_planet', 'Searching "shattered planet" must rank Booped Planet #1');
  assert.equal(topPedia('yumako')[0]?.id, 'yuzu_melon', 'Searching "yumako" must rank Yuzu melon #1');
  assert.equal(topPedia('jellynut')[0]?.id, 'lotus_nut', 'Searching "jellynut" must rank Lotus nut #1');
  assert.equal(topPedia('bioflux')[0]?.id, 'bio_nectar', 'Searching "bioflux" must rank Bio-nectar #1');
  assert.equal(topPedia('biter egg')[0]?.id, 'sausage_pup', 'Searching "biter egg" must rank Sausage pup #1');
  assert.equal(topPedia('pentapod egg')[0]?.id, 'swamp_pup', 'Searching "pentapod egg" must rank Swamp pup #1');
  assert.equal(
    topPedia('demolisher')[0]?.id,
    'faction:lava_world_sausage_dog',
    'Searching "demolisher" must rank Lava World Sausage Dog #1'
  );
  assert.ok(
    topPedia('pentapod').some((e) => e.id === 'faction:swamp_dog'),
    'Searching "pentapod" must find Swamp Dog faction'
  );
  assert.equal(getCapytorioPediaEntry('roboport', catalog)?.id, 'beeport');
  assert.equal(getCapytorioPediaEntry('planet:vulcanus', catalog)?.id, 'planet:lava_world');
  assert.equal(
    getCapytorioPediaEntry('tech:kovarex_enrichment_process', catalog)?.id,
    'tech:cascade_enrichment_process'
  );

  // 2. Unified Inventory & Crafting Workbench search
  const invRes = buildUnifiedInventory({ pocketItems: {} }, { searchQuery: 'roboport', showAllItems: false });
  assert.ok(invRes.entries.some((e) => e.id === 'beeport'), 'Inventory search "roboport" must find Beeport');
  assert.ok(
    buildUnifiedInventory({ pocketItems: {} }, { searchQuery: 'construction robot', showAllItems: false }).entries.some(
      (e) => e.id === 'worker_bee'
    ),
    'Inventory search "construction robot" must find Worker bee'
  );
  assert.ok(
    buildUnifiedInventory({ pocketItems: {} }, { searchQuery: 'spidertron', showAllItems: false }).entries.some(
      (e) => e.id === 'capytron'
    ),
    'Inventory search "spidertron" must find Capytron'
  );
  assert.ok(
    buildUnifiedInventory({ pocketItems: {} }, { searchQuery: 'yumako mash', showAllItems: false }).entries.some(
      (e) => e.id === 'yuzu_mash'
    ),
    'Inventory search "yumako mash" must find Yuzu mash'
  );

  const allRecipes = CAPYTORIO_ALL_RECIPES.length > 0 ? CAPYTORIO_ALL_RECIPES : CAPYTORIO_RECIPES;
  assert.ok(
    filterCraftCatalog({}, allRecipes, {
      craftGroup: 'logistics',
      searchQuery: 'kovarex',
      showOnlyCraftable: false,
    }).recipes.some((r) => r.id === 'cascade_enrichment_process'),
    'Craft search "kovarex" must find Cascade enrichment process'
  );
  assert.ok(
    filterCraftCatalog({}, allRecipes, {
      craftGroup: 'logistics',
      searchQuery: 'bioflux',
      showOnlyCraftable: false,
    }).recipes.some((r) => r.id === 'bio_nectar'),
    'Craft search "bioflux" must find Bio-nectar'
  );
  assert.ok(
    filterCraftCatalog({}, allRecipes, {
      craftGroup: 'logistics',
      searchQuery: 'logistic robot',
      showOnlyCraftable: false,
    }).recipes.some((r) => r.id === 'forager_bee'),
    'Craft search "logistic robot" must find Forager bee'
  );

  // 3. Map Search (placed buildings, active recipes, chest contents, custom train stops)
  const fakeMachines = new Map<string, any>([
    [
      '1',
      {
        id: '1',
        type: 'roboport',
        variantItemId: 'beeport',
        gx: 10,
        gz: 12,
        outputBuffer: {},
        inputBuffer: {},
      },
    ],
    [
      '2',
      {
        id: '2',
        type: 'assembler',
        variantItemId: 'centrifuge',
        recipeId: 'cascade_enrichment_process',
        gx: -8,
        gz: 6,
        outputBuffer: {},
        inputBuffer: {},
      },
    ],
    [
      '3',
      {
        id: '3',
        type: 'chest',
        variantItemId: 'steel_chest',
        gx: 4,
        gz: -5,
        outputBuffer: { worker_bee: 25, sausage_pup: 6, yuzu_melon: 40 },
        inputBuffer: {},
      },
    ],
  ]);
  const fakeEngine: CapytorioMapSearchEngineLike = {
    surfaceId: 'capys_world',
    machines: fakeMachines,
    getResourceAt: () => null,
    getMachineFootprint: () => ({ width: 2, height: 2 }),
    railNetwork: {
      getAllTrainStops: () => [{ id: 7, name: 'Lava World Smelter', gx: 30, gz: -14 }],
    },
  };

  assert.ok(
    searchCapytorioMap(fakeEngine, 'roboport', { overrideScannedTiles: [] }).results.some(
      (r) => r.kind === 'building' && r.itemId === 'beeport'
    ),
    'Map search "roboport" must locate placed Beeport'
  );
  assert.ok(
    searchCapytorioMap(fakeEngine, 'kovarex', { overrideScannedTiles: [] }).results.some(
      (r) => r.kind === 'recipe' && r.recipeId === 'cascade_enrichment_process'
    ),
    'Map search "kovarex" must locate active Cascade enrichment process machine'
  );
  assert.ok(
    searchCapytorioMap(fakeEngine, 'construction robot', { overrideScannedTiles: [] }).results.some(
      (r) => r.kind === 'chest_item' && r.itemId === 'worker_bee'
    ),
    'Map search "construction robot" must locate chest storing Worker bees'
  );
  assert.ok(
    searchCapytorioMap(fakeEngine, 'biter egg', { overrideScannedTiles: [] }).results.some(
      (r) => r.kind === 'chest_item' && r.itemId === 'sausage_pup'
    ),
    'Map search "biter egg" must locate chest storing Sausage pups'
  );
  assert.ok(
    searchCapytorioMap(fakeEngine, 'vulcanus', { overrideScannedTiles: [] }).results.some(
      (r) => r.kind === 'train_stop' && r.title === 'Lava World Smelter'
    ),
    'Map search "vulcanus" must locate custom train stop mentioning Lava World'
  );

  // 4. Tech, Blueprint & Capypedia Markdown Doc alias matching
  assert.equal(matchesExternalSearchAlias('bee_flight_speed_3', 'worker robot speed'), true);
  assert.equal(matchesExternalSearchAlias('planet_discovery_lava_world', 'vulcanus'), true);
  assert.equal(matchesExternalSearchAlias('captive_sausage_dog_kennel', 'captive biter spawner'), true);
  assert.equal(
    matchesExpandedSearchTerms('Beeport Starter Mall', expandExternalSearchTerms('roboport')),
    true
  );
  assert.equal(
    matchesExpandedSearchTerms('Bio-nectar processing on Swamp World', expandExternalSearchTerms('bioflux')),
    true
  );
  assert.equal(
    matchesExpandedSearchTerms('Lava World volcanic terrain', expandExternalSearchTerms('vulc')),
    true
  );
});
// lore-guard:allow-interop-fixture:end

test('CapytorioLongPress cancels immediately on second pointer (pinch-zoom/pan), >6px travel, and suppresses ring for first 140ms', async () => {
  const {
    CAPYTORIO_LONG_PRESS_FEEDBACK_DELAY_MS,
    CAPYTORIO_LONG_PRESS_MOVE_TOLERANCE_PX,
    createLongPressController,
  } = await import('./CapytorioLongPress');

  assert.equal(CAPYTORIO_LONG_PRESS_FEEDBACK_DELAY_MS, 140);
  assert.equal(CAPYTORIO_LONG_PRESS_MOVE_TOLERANCE_PX, 6);

  type FakeTask = { id: number; fn: () => void; due: number; cleared: boolean };
  let now = 0;
  let nextId = 1;
  const tasks: FakeTask[] = [];
  const advanceTo = (targetMs: number) => {
    now = targetMs;
    for (const t of tasks) {
      if (!t.cleared && t.due <= now) {
        t.cleared = true;
        t.fn();
      }
    }
  };
  let triggered = 0;
  const feedbackLog: boolean[] = [];
  const ctrl = createLongPressController({
    onTrigger: () => {
      triggered++;
    },
    onFeedbackChange: (active) => {
      feedbackLog.push(active);
    },
    setTimer: (fn, ms) => {
      const task: FakeTask = { id: nextId++, fn, due: now + ms, cleared: false };
      tasks.push(task);
      return task.id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: (handle) => {
      const id = handle as unknown as number;
      const found = tasks.find((t) => t.id === id);
      if (found) found.cleared = true;
    },
  });

  // 1. Suppress visual hold ring for first 140ms, then activate at 140ms, then abort on 2nd finger touch (pinch-zoom)
  ctrl.onPointerDown({ pointerId: 1, pointerType: 'touch', button: 0, clientX: 100, clientY: 100 });
  assert.equal(ctrl.getActivePointerCount(), 1);
  advanceTo(139);
  assert.deepEqual(feedbackLog, [], 'Visual hold ring must stay hidden before 140ms');
  advanceTo(140);
  assert.deepEqual(feedbackLog, [true], 'Visual hold ring appears at 140ms');

  // Second finger touches down -> immediate abort!
  ctrl.onPointerDown({ pointerId: 2, pointerType: 'touch', button: 0, clientX: 200, clientY: 100 });
  assert.equal(ctrl.getActivePointerCount(), 2);
  assert.equal(ctrl.isPressing(), false);
  assert.deepEqual(feedbackLog, [true, false], 'Second finger must immediately clear hold ring');
  advanceTo(600);
  assert.equal(triggered, 0, 'Pinch-zoom second finger must never trigger mine/demolish');
  ctrl.onPointerEnd({ pointerId: 1 });
  ctrl.onPointerEnd({ pointerId: 2 });
  assert.equal(ctrl.getActivePointerCount(), 0);

  // 2. Travel > 6px cancels pending hold cleanly, AND a 2nd finger touching down while Finger 1 is still down must NEVER start a new hold
  ctrl.onPointerDown({ pointerId: 3, pointerType: 'touch', button: 0, clientX: 50, clientY: 50, isPrimary: true });
  ctrl.onPointerMove({ pointerId: 3, clientX: 57, clientY: 50 }); // 7px > 6px
  assert.equal(ctrl.isPressing(), false, 'Moving >6px must cancel pending hold timer');
  ctrl.onPointerDown({ pointerId: 30, pointerType: 'touch', button: 0, clientX: 150, clientY: 50, isPrimary: false });
  assert.equal(ctrl.isPressing(), false, 'Secondary finger touchdown after Finger 1 pan must not start a hold');
  advanceTo(1200);
  assert.equal(triggered, 0, 'Canceled >6px drag + secondary finger must not trigger');
  ctrl.onPointerEnd({ pointerId: 3 });
  ctrl.onPointerEnd({ pointerId: 30 });

  // 3. Clean stationary single-finger hold triggers at 450ms
  ctrl.onPointerDown({ pointerId: 4, pointerType: 'touch', button: 0, clientX: 80, clientY: 80, isPrimary: true });
  ctrl.onPointerMove({ pointerId: 4, clientX: 83, clientY: 82 }); // ~3.6px <= 6px
  advanceTo(1700);
  assert.equal(triggered, 1, 'Stationary single-finger hold must trigger once');
  ctrl.dispose();
});

test('InspectOpenTapGuard suppresses trailing synthetic clicks and phantom hover tooltips until a real interaction or timeout', () => {
  const openedAt = 10_000;
  const armed = createInspectOpenTapGuard(openedAt);
  assert.equal(armed.armed, true);
  assert.equal(armed.hoverSuppressed, true);

  // Immediately after canvas pointerup opens the inspector, mobile compat click (detail >= 1) and hover must be suppressed
  assert.equal(
    shouldSuppressInspectorGhostClick(armed, openedAt + 20, 1),
    true,
    'Synthetic touch/mouse click right after inspector open must be swallowed'
  );
  assert.equal(
    shouldSuppressInspectorGhostClick(armed, openedAt + 120, 2),
    true,
    'Double-tap trailing click inside guard window must be swallowed'
  );
  assert.equal(
    shouldSuppressInspectorHoverTooltip(armed, openedAt + 60),
    true,
    'Phantom touch mouseenter tooltip inside guard window must be suppressed'
  );

  // Keyboard activations / programmatic clicks (detail === 0) must never be blocked
  assert.equal(
    shouldSuppressInspectorGhostClick(armed, openedAt + 10, 0),
    false,
    'Keyboard Enter/Space or programmatic click (detail === 0) must never be suppressed'
  );

  // Guard expires cleanly after INSPECTOR_TAP_THROUGH_GUARD_MS
  assert.equal(
    shouldSuppressInspectorGhostClick(armed, openedAt + INSPECTOR_TAP_THROUGH_GUARD_MS, 1),
    false,
    'Ghost-click guard must expire cleanly after window elapses'
  );
  assert.equal(
    shouldSuppressInspectorHoverTooltip(armed, openedAt + INSPECTOR_TAP_THROUGH_GUARD_MS),
    false,
    'Hover-tooltip guard must expire cleanly after window elapses'
  );

  // Real pointerdown/keydown inside the modal immediately disarms both click and hover suppression
  const disarmed = disarmInspectOpenTapGuard(armed);
  assert.equal(disarmed.armed, false);
  assert.equal(disarmed.hoverSuppressed, false);
  assert.equal(
    shouldSuppressInspectorGhostClick(disarmed, openedAt + 15, 1),
    false,
    'Disarmed guard must allow immediate real clicks inside modal'
  );
  assert.equal(
    shouldSuppressInspectorHoverTooltip(disarmed, openedAt + 15),
    false,
    'Disarmed guard must allow hover tooltips'
  );
});

test('buildAssemblerCraftingFlowSlots maps recipe ingredients, leftover buffers, fluids, and products accurately', () => {
  const beltRecipe = CAPYTORIO_RECIPES.find((r) => r.id === 'transport_belt');
  assert.ok(beltRecipe, 'transport_belt recipe must exist');

  const flow = buildAssemblerCraftingFlowSlots(
    beltRecipe,
    { iron_plate: 5, iron_gear_wheel: 0, copper_plate: 3 },
    { transport_belt: 4, wood: 1 }
  );

  // Required ingredients appear first with live machine counts & ready flags
  const ironSlot = flow.ingredientSlots.find((s) => s.item === 'iron_plate');
  const gearSlot = flow.ingredientSlots.find((s) => s.item === 'iron_gear_wheel');
  const extraIn = flow.ingredientSlots.find((s) => s.item === 'copper_plate');
  assert.ok(ironSlot && ironSlot.inMachine === 5 && ironSlot.ready === true && ironSlot.isExtra === false);
  assert.ok(gearSlot && gearSlot.inMachine === 0 && gearSlot.ready === false && gearSlot.isExtra === false);
  assert.ok(extraIn && extraIn.inMachine === 3 && extraIn.isExtra === true);

  // Output product slot plus leftover output buffer item
  const beltOut = flow.outputSlots.find((s) => s.item === 'transport_belt');
  const extraOut = flow.outputSlots.find((s) => s.item === 'wood');
  assert.ok(beltOut && beltOut.inOutput === 4 && beltOut.yieldCount === beltRecipe.resultCount && beltOut.isExtra === false);
  assert.ok(extraOut && extraOut.inOutput === 1 && extraOut.isExtra === true);
});

test('CapytorioHud assembler inspector wires tap-through capture guard, top Factorio recipe overview, and Change recipe gate', () => {
  const hudSrc =
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );

  // 1. Capture-phase ghost-click guard on inspector dialog
  assert.match(
    hudSrc,
    /onClickCapture=\{[\s\S]*?shouldSuppressInspectorGhostClick\(/,
    'Inspector dialog must swallow trailing synthetic clicks via onClickCapture'
  );
  assert.match(
    hudSrc,
    /onPointerDownCapture=\{[\s\S]*?disarmInspectOpenTapGuard\(/,
    'Inspector dialog must disarm tap-through guard immediately on a real pointerdown inside the dialog'
  );

  // 2. Top Factorio-style recipe overview appears BEFORE Integrity and action controls
  const overviewIdx = hudSrc.indexOf('data-testid="capytorio-assembler-recipe-overview"');
  const changeBtnIdx = hudSrc.indexOf('data-testid="capytorio-assembler-change-recipe-btn"');
  const integrityIdx = hudSrc.indexOf('Integrity:{');
  const pickerIdx = hudSrc.indexOf('data-testid="capytorio-assembler-recipe-picker"');
  assert.ok(overviewIdx > 0, 'Assembler recipe overview testid must exist');
  assert.ok(changeBtnIdx > overviewIdx, 'Change recipe button must live inside the top recipe overview');
  assert.ok(integrityIdx > overviewIdx, 'Assembler recipe overview must appear above Integrity near the top of the info window');
  assert.ok(pickerIdx > 0, 'Select Recipe picker testid must exist');

  // 3. Full recipe list is strictly gated behind assemblerRecipePickerOpen and closes upon selection
  assert.match(
    hudSrc,
    /assemblerRecipePickerOpen \? \([\s\S]*?data-testid="capytorio-assembler-recipe-picker"/,
    'All-recipes picker must only render after Change recipe sets assemblerRecipePickerOpen'
  );
  assert.match(
    hudSrc,
    /onSelectAssemblerRecipe\(rec\.id as CapytorioRecipeId\);\s*setAssemblerRecipePickerOpen\(false\);/,
    'Selecting a recipe from the picker must close the picker back to the assembler overview'
  );
});

test('Smelting and machine-only recipes (Steel plate, Iron plate, Plastic bar, fluids) appear in Crafting menu with station guidance while staying non-hand-craftable', () => {
  const allRecipes = CAPYTORIO_ALL_RECIPES.length > 0 ? CAPYTORIO_ALL_RECIPES : CAPYTORIO_RECIPES;
  const steelPlate = allRecipes.find((r) => r.id === 'steel_plate');
  const steelChest = allRecipes.find((r) => r.id === 'steel_chest');
  const ironPlate = allRecipes.find((r) => r.id === 'iron_plate');
  const sulfuricAcid = allRecipes.find((r) => r.id === 'sulfuric_acid');
  const plasticBar = allRecipes.find((r) => r.id === 'plastic_bar');
  const expressBelt = allRecipes.find((r) => r.id === 'express_transport_belt');
  const basicOil = allRecipes.find((r) => r.id === 'basic_oil_processing');
  const uraniumProc = allRecipes.find((r) => r.id === 'uranium_processing');

  assert.ok(steelPlate, 'steel_plate recipe must exist');
  assert.ok(steelChest, 'steel_chest recipe must exist');
  assert.ok(ironPlate, 'iron_plate recipe must exist');
  assert.ok(sulfuricAcid, 'sulfuric_acid recipe must exist');
  assert.ok(plasticBar, 'plastic_bar recipe must exist');
  assert.ok(expressBelt, 'express_transport_belt recipe must exist');
  assert.ok(basicOil, 'basic_oil_processing recipe must exist');
  assert.ok(uraniumProc, 'uranium_processing recipe must exist');

  // 1. Hand-craftability and max craftable counts
  assert.equal(isRecipeHandCraftable(steelPlate, false), false);
  assert.equal(isRecipeHandCraftable(steelPlate, true), true);
  assert.equal(isRecipeHandCraftable(steelChest, false), true);
  assert.equal(isRecipeHandCraftable(sulfuricAcid, false), false);
  assert.equal(isRecipeHandCraftable(sulfuricAcid, true), false, 'Fluid recipes cannot be free-crafted into pocket');

  assert.equal(
    computeMaxCraftableForRecipe({ iron_plate: 500 }, steelPlate, false),
    0,
    'Smelting steel_plate must never be hand-craftable in normal mode even with abundant iron plates'
  );
  assert.equal(computeMaxCraftableForRecipe({}, steelPlate, true), 50);
  assert.equal(computeMaxCraftableForRecipe({}, sulfuricAcid, true), 0);

  // 2. Searching "Steel" and browsing Intermediates include steel_plate while Craftable filter excludes it
  const unlockedWithSteel = allRecipes.filter(
    (r) =>
      r.unlockedByDefault ||
      r.id === 'steel_plate' ||
      r.id === 'steel_chest' ||
      r.id === 'steel_furnace'
  );
  const steelSearch = filterCraftCatalog(
    { iron_plate: 500, stone_brick: 50 },
    unlockedWithSteel,
    {
      craftGroup: 'intermediate',
      searchQuery: 'Steel',
      showOnlyCraftable: false,
    }
  );
  assert.ok(
    steelSearch.recipes.some((r) => r.id === 'steel_plate'),
    'Searching "Steel" in Crafting must include Steel plate'
  );
  assert.equal(
    steelSearch.recipes[0]?.id,
    'steel_plate',
    'Steel plate must appear first in "Steel" crafting search results'
  );

  const intermediatesAll = filterCraftCatalog(
    { iron_plate: 500, iron_ore: 100 },
    unlockedWithSteel,
    {
      craftGroup: 'intermediate',
      searchQuery: '',
      showOnlyCraftable: false,
    }
  );
  assert.ok(intermediatesAll.recipes.some((r) => r.id === 'steel_plate'));
  assert.ok(intermediatesAll.recipes.some((r) => r.id === 'iron_plate'));

  const intermediatesCraftable = filterCraftCatalog(
    { iron_plate: 500, iron_ore: 100 },
    unlockedWithSteel,
    {
      craftGroup: 'intermediate',
      searchQuery: '',
      showOnlyCraftable: true,
    }
  );
  assert.equal(
    intermediatesCraftable.recipes.some((r) => r.id === 'steel_plate'),
    false,
    'Craftable filter must exclude non-hand-craftable smelting recipes like Steel plate'
  );
  assert.equal(
    intermediatesCraftable.recipes.some((r) => r.id === 'iron_plate'),
    false,
    'Craftable filter must exclude non-hand-craftable smelting recipes like Iron plate'
  );

  // 3. Station resolution for smelting & machine-only categories
  assert.equal(resolveCraftRecipeStation(steelPlate).stationLabel, 'Furnace');
  assert.match(resolveCraftRecipeStation(steelPlate).hint, /Stone, Steel, or Electric furnace/i);
  assert.equal(resolveCraftRecipeStation(basicOil).stationLabel, 'Oil refinery');
  assert.equal(resolveCraftRecipeStation(plasticBar).stationLabel, 'Chemical plant');
  assert.equal(resolveCraftRecipeStation(expressBelt).stationLabel, 'Assembling machine 2+');
  assert.equal(resolveCraftRecipeStation(uraniumProc).stationLabel, 'Centrifuge');

  // 4. Canonical item recipe resolution prefers steel_plate over foundry casting_steel
  const bestSteel = findBestCraftRecipeForItem(allRecipes, 'steel_plate', false);
  assert.equal(bestSteel?.id, 'steel_plate');

  // 5. UI markup contracts in CapytorioHud and CapytorioInventoryCraftDrawer
  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  assert.ok(
    !hudSrc.includes('r.pocketCraftable && unlockedRecipeSet.has(r.id)'),
    'CapytorioHud must pass all unlocked recipes (including smelting/machine-only) to the Crafting drawer'
  );

  const drawerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioInventoryCraftDrawer.tsx'),
    'utf8'
  );
  assert.ok(drawerSrc.includes('data-testid="capytorio-craft-station-badge"'));
  assert.ok(drawerSrc.includes('data-testid="capytorio-craft-machine-only-notice"'));
  assert.ok(drawerSrc.includes('data-testid="capytorio-craft-machine-pedia-btn"'));
  assert.ok(drawerSrc.includes("accent={handCraftable ? (canAfford ? 'craftable' : 'missing') : 'machine'}"));
});

test('Map Search Crude Oil highlights stay vivid and visible when zoomed out, and panel supports minimize/expand while preserving highlights', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    CAPYTORIO_MAP_SEARCH_MAX_ALTITUDE_M,
    CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS,
    CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS,
    computeMapSearchHighlightVisualMetrics,
    getMapSearchResourceColorHex,
  } = await import('../mapgen/CapytorioMapSearch');
  const { CapytorioFactoryEngine } = await import('../sim/CapytorioFactoryEngine');

  // 1. Crude Oil highlight color is vivid electric magenta (not low-contrast pastel lavender)
  assert.equal(getMapSearchResourceColorHex('crude_oil'), 0xf02eff);

  // 2. Single-spot Crude Oil patch (radiusTiles=2.5) scales with altitude up to 36 km without vanishing
  const m = {
    visible: false,
    ringRadiusM: 0,
    haloRadiusM: 0,
    coreRadiusM: 0,
    beaconWidthM: 0,
    beaconHeightM: 0,
    elevationYM: 0,
    ringOpacity: 0,
    haloOpacity: 0,
  };

  // Close-up ground view: zero center spikes, clearly noticeable hollow ring with clean interior framing buildings
  computeMapSearchHighlightVisualMetrics(0.76, 35, false, 0, 2.5, m);
  assert.equal(m.visible, true);
  assert.ok(m.ringRadiusM >= 1.55 && m.ringRadiusM <= 2.0, `close-up 1x1 building circle must stay compact and clearly visible, got ${m.ringRadiusM}`);
  assert.equal(m.coreRadiusM, 0, 'hollow circle must never draw a solid interior core');
  assert.equal(m.beaconHeightM, 0, 'center spikes must be completely removed even close-up');
  assert.ok(
    (m.ringOpacity ?? 0) >= 0.65 && (m.ringOpacity ?? 1) <= 0.8,
    `close-up building ring must be clearly noticeable while staying translucent, got ${m.ringOpacity}`
  );
  assert.ok(
    (m.haloOpacity ?? 0) >= 0.5 && (m.haloOpacity ?? 1) <= 0.68,
    `close-up black rim must provide clean contrast over busy factory tiles, got ${m.haloOpacity}`
  );

  // Mid-low altitude (~150m): rings scale smoothly and gain opacity so building/ore results read easily at a glance
  const at150 = computeMapSearchHighlightVisualMetrics(1.12, 150, false, 0, 2.5, { ...m });
  assert.ok(
    (at150.ringOpacity ?? 0) > (m.ringOpacity ?? 0) && (at150.ringOpacity ?? 0) >= 0.8,
    `mid-low 150m ring must be bold and noticeable, got ${at150.ringOpacity}`
  );
  assert.ok(
    (at150.haloOpacity ?? 0) > (m.haloOpacity ?? 0) && (at150.haloOpacity ?? 0) >= 0.7,
    `mid-low 150m black contrast border must be clear, got ${at150.haloOpacity}`
  );

  // Close-up oil patch still hugs patch cleanly without spikes
  computeMapSearchHighlightVisualMetrics(2.5, 26, false, 0, 2.5, m);
  assert.equal(m.visible, true);
  assert.ok(m.ringRadiusM >= 4.5 && m.ringRadiusM <= 6.5, `close-up ring radius should hug 1-spot oil patch, got ${m.ringRadiusM}`);
  assert.equal(m.beaconHeightM, 0, 'center spikes must never appear on close-up patches');

  // Static ring contract: identical geometry across timeSec values (zero pulsing or animation)
  const t0 = computeMapSearchHighlightVisualMetrics(2.5, 1_500, false, 0.0, 2.5, { ...m });
  const t1 = computeMapSearchHighlightVisualMetrics(2.5, 1_500, false, 0.75, 2.5, { ...m });
  const t2 = computeMapSearchHighlightVisualMetrics(2.5, 1_500, true, 2.35, 2.5, { ...m });
  const t3 = computeMapSearchHighlightVisualMetrics(2.5, 1_500, true, 5.1, 2.5, { ...m });
  assert.equal(t0.ringRadiusM, t1.ringRadiusM, 'unpinned ring radius must not pulse over time');
  assert.equal(t2.ringRadiusM, t3.ringRadiusM, 'pinned ring radius must not pulse over time');

  // Mid & far map zoom-out (1.5 km, 5 km, 20 km, 36 km): crisp hollow vivid circle with open interior,
  // gently shrinking in screen-space angular size at far zoom while growing monotonically in world meters
  const at600 = computeMapSearchHighlightVisualMetrics(2.5, 600, false, 0, 2.5, { ...m });
  assert.ok((at600.ringOpacity ?? 0) >= 0.95, 'zoomed-out map circles must be crisp and vivid');
  assert.ok((at600.haloOpacity ?? 0) >= 0.88, 'zoomed-out map border must be crisp');
  const zoomedAltitudes = [1_500, 5_000, 20_000, CAPYTORIO_MAP_SEARCH_MAX_ALTITUDE_M];
  let prevRadius = at600.ringRadiusM;
  let prevAngular = at600.ringRadiusM / 600;
  for (const alt of zoomedAltitudes) {
    computeMapSearchHighlightVisualMetrics(2.5, alt, false, 0, 2.5, m);
    assert.equal(m.visible, true, `highlight must stay visible at altitude ${alt}m`);
    const angular = m.ringRadiusM / alt;
    assert.ok(
      angular >= 0.0055 && angular <= 0.012,
      `angular radius (${angular.toFixed(5)}) must stay compact and crisp at ${alt}m`
    );
    assert.ok(
      angular <= prevAngular + 1e-6,
      `screen-space angular size must shrink or stabilize as camera zooms far out (${alt}m)`
    );
    assert.ok(
      m.ringRadiusM > prevRadius,
      `ringRadiusM must grow monotonically in world meters as camera zooms out (${alt}m)`
    );
    assert.equal(m.coreRadiusM, 0, `zoomed-out hollow circle at ${alt}m must leave ore/oil visible inside`);
    assert.equal(m.beaconHeightM, 0, `zoomed-out highlight at ${alt}m must have zero center spikes`);
    assert.equal(m.elevationYM, 0.35, 'depthTest:false highlight stays anchored at ground elevation to avoid parallax');
    prevRadius = m.ringRadiusM;
    prevAngular = angular;
  }
  assert.ok(
    prevAngular < (at600.ringRadiusM / 600) * 0.72,
    'far-zoom circles must be noticeably smaller on screen than mid-zoom circles'
  );

  // Pinned / active highlight is slightly larger than unpinned while still staying hollow
  const unpinnedAt3k = computeMapSearchHighlightVisualMetrics(2.5, 3_000, false, 0, 2.5, { ...m });
  const pinnedAt3k = computeMapSearchHighlightVisualMetrics(2.5, 3_000, true, 0, 2.5, { ...m });
  assert.ok(pinnedAt3k.ringRadiusM > unpinnedAt3k.ringRadiusM, 'pinned/active hollow ring must be larger');
  assert.equal(pinnedAt3k.coreRadiusM, 0, 'pinned highlight must also stay hollow inside');

  // Beyond planetary map-view ceiling (orbital globe handoff), highlights hide cleanly
  computeMapSearchHighlightVisualMetrics(2.5, CAPYTORIO_MAP_SEARCH_MAX_ALTITUDE_M + 100, false, 0, 2.5, m);
  assert.equal(m.visible, false);

  // 3. Engine retains up to CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS (4096) simultaneous highlights
  assert.ok(CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS >= 4096);
  const engine = new CapytorioFactoryEngine(null);
  const manyHighlights = Array.from({ length: CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS + 20 }, (_, i) => ({
    gx: i * 4,
    gz: i * 2,
    radiusTiles: 2.5,
    colorHex: 0xf02eff,
    pinned: i === 0,
  }));
  engine.setMapSearchHighlights(manyHighlights);
  assert.equal(engine.mapSearchHighlights.length, CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS);

  // 4. Minimize/expand panel UI, default compact mode, removed radius button, and clear black-bordered hollow rings
  const panelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMapSearchPanel.tsx'),
    'utf8'
  );
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-minimize-btn"'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-minimized"'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-expand-btn"'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-prev-btn"'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-next-btn"'));
  assert.ok(panelSrc.includes('onSubscribeMapSearchUpdates'));
  assert.ok(panelSrc.includes('onSearchStateChange'));
  assert.ok(panelSrc.includes('response.backgroundWorkerActive'));
  assert.ok(panelSrc.includes("useState<CapytorioMapSearchPanelMode>('compact')"));
  assert.ok(
    !panelSrc.includes('capytorio-map-search-wider-btn'),
    'redundant manual radius toggle button (396t) must be removed'
  );
  assert.ok(
    panelSrc.includes('Boolean(effectiveSelectedGroup) ||') &&
      panelSrc.includes("category !== 'all' ||") &&
      panelSrc.includes('if (shouldHighlightResults)'),
    'highlights must stay synced while panel is open & minimized (including when a type group is selected)'
  );
  assert.ok(
    panelSrc.includes('CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS') &&
      panelSrc.includes('CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS'),
    'panel must use massively increased factory search & highlight caps'
  );

  const meshBuilderSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/render/CapytorioMeshBuilder.ts'),
    'utf8'
  );
  assert.ok(meshBuilderSrc.includes('this.mapSearchHaloInstanced = new THREE.InstancedMesh('));
  assert.ok(
    meshBuilderSrc.includes('color: 0x000000') &&
      meshBuilderSrc.includes('RingGeometry(0.74, 1.05') &&
      meshBuilderSrc.includes('RingGeometry(0.8, 0.99'),
    'hollow map search circles must have a crisp noticeable ring and black contrast border'
  );
  assert.ok(
    !meshBuilderSrc.includes('mapSearchCoreInstanced') &&
      !meshBuilderSrc.includes('mapSearchBeaconInstanced'),
    'solid center disc and center spike beacon meshes must be removed'
  );
  assert.ok(meshBuilderSrc.includes('computeMapSearchHighlightVisualMetrics('));

  // 4b. Tapping a single result or pinned result flies the UFO when airborne, or smoothly glides Remote View
  const managerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const controllerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
    'utf8'
  );
  const gameViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.ok(
    managerSrc.includes("this.isUfoAirFlightActive()") &&
      managerSrc.includes('this.setUfoAirFlightDestination(wx, wz)') &&
      managerSrc.includes("return 'ufo';"),
    'focusCapytorioMapTile must steer the UFO toward the clicked/pinned target when airborne'
  );
  assert.ok(
    controllerSrc.includes('private remoteCamTargetLocalX: number | null = null;') &&
      controllerSrc.includes('this.remoteCamTargetLocalX = gx * CAPYTORIO_TILE_SIZE;') &&
      controllerSrc.includes('if (hasManualPan)'),
    'CapytorioPlayController.focusMapTile must smoothly glide Remote View toward the target with manual pan override'
  );
  assert.ok(
    gameViewSrc.includes('Flying UFO to (') && gameViewSrc.includes('Flying Remote View to ('),
    'CapyGameView must display clear UFO vs Remote View fly-to toast notifications'
  );

  // 5. Close Crude Oil wells group together under a single enclosing circle
  const groupedOilRes = searchCapytorioMap(engine, 'oil', {
    category: 'resource',
    centerGx: 0,
    centerGz: 0,
    overrideScannedTiles: [
      { gx: 10, gz: 10, resource: 'crude_oil', baseAmount: 180_000 },
      { gx: 28, gz: 10, resource: 'crude_oil', baseAmount: 220_000 },
      { gx: 90, gz: 10, resource: 'crude_oil', baseAmount: 150_000 },
    ],
  });
  const oilResults = groupedOilRes.results.filter((r) => r.resourceId === 'crude_oil');
  assert.equal(oilResults.length, 2, 'wells 18t apart must merge into 1 field while 60t away stays separate');
  const mergedField = oilResults.find((r) => r.tileCount === 2);
  const isolatedWell = oilResults.find((r) => r.tileCount === 1);
  assert.ok(mergedField, 'expected grouped 2-spot oil field');
  assert.ok(isolatedWell, 'expected isolated 1-spot oil field');
  assert.equal(mergedField.gx, 19, 'grouped oil field circle center must sit at field midpoint');
  assert.equal(mergedField.gz, 10);
  assert.ok(
    mergedField.radiusTiles >= 11,
    `grouped oil field radiusTiles must enclose both wells (halfSpan=9 + pad), got ${mergedField.radiusTiles}`
  );

  // 6. Full visible-map extent coverage, result/time stop caps, worker scan/inject round-trip & 2-level minimize UI
  const {
    CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES,
    CAPYTORIO_MAP_SEARCH_MAX_SCAN_CHUNKS,
    computeVisibleMapSearchBounds,
  } = await import('../mapgen/CapytorioMapSearch');
  const {
    getActiveCapytorioMapGen,
    getCapytorioMapGenRevision,
    injectPrebakedCapytorioResourceChunks,
    scanCapytorioResourceChunksForWorker,
    scanCapytorioResourceTilesInBounds,
  } = await import('../mapgen/CapytorioTerrainGen');

  // Close-up ground view stays at minRadiusTiles without unnecessary expansion
  const nearBounds = computeVisibleMapSearchBounds(26, 58, 16 / 9, (68 * Math.PI) / 180, 192, 2.5);
  assert.equal(nearBounds.halfExtentX, 192);
  assert.equal(nearBounds.halfExtentZ, 192);
  assert.equal(nearBounds.autoExpanded, false);
  assert.equal(nearBounds.clampedToLimit, false);

  // Zoomed-out mobile portrait expands vertical extent to cover full screen while keeping horizontal lean
  const portraitZoomBounds = computeVisibleMapSearchBounds(
    1_600,
    58,
    0.45,
    (82 * Math.PI) / 180,
    192,
    2.5
  );
  assert.equal(portraitZoomBounds.autoExpanded, true);
  assert.equal(portraitZoomBounds.clampedToLimit, false);
  assert.ok(
    portraitZoomBounds.halfExtentZ >= 380 && portraitZoomBounds.halfExtentZ <= 480,
    `portrait zoomed-out vertical extent should cover visible map, got ${portraitZoomBounds.halfExtentZ}`
  );
  assert.ok(
    portraitZoomBounds.halfExtentX < portraitZoomBounds.halfExtentZ,
    'portrait scan box should stay rectangular rather than wasting chunks on off-screen width'
  );

  // Wide 5 km regional zoom covers full visible map extents without prematurely chopping at 468t
  const regionalBounds = computeVisibleMapSearchBounds(
    5_000,
    58,
    0.46,
    (82 * Math.PI) / 180,
    192,
    2.5
  );
  assert.equal(regionalBounds.autoExpanded, true);
  assert.equal(regionalBounds.clampedToLimit, false);
  assert.ok(
    regionalBounds.halfExtentZ >= 1_200,
    `5km regional map zoom must cover full vertical extent (>1200t), got ${regionalBounds.halfExtentZ}`
  );

  // Extreme orbital zoom clamps safely to per-axis max and total chunk ceiling
  const extremeBounds = computeVisibleMapSearchBounds(
    36_000,
    58,
    16 / 9,
    (84 * Math.PI) / 180,
    192,
    2.5
  );
  assert.equal(extremeBounds.autoExpanded, true);
  assert.equal(extremeBounds.clampedToLimit, true);
  assert.ok(extremeBounds.halfExtentX <= CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES);
  assert.ok(extremeBounds.halfExtentZ <= CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES);
  const extremeChunks =
    (Math.ceil((extremeBounds.halfExtentX * 2) / 32) + 1) *
    (Math.ceil((extremeBounds.halfExtentZ * 2) / 32) + 1);
  assert.ok(
    extremeChunks <= CAPYTORIO_MAP_SEARCH_MAX_SCAN_CHUNKS + 512,
    `extreme scan area must stay within safe chunk ceiling, got ${extremeChunks}`
  );

  // Stop conditions: timeBudgetExceeded stops outer scanning cleanly with stoppedReason='time_limit'
  const timeCappedRes = searchCapytorioMap(engine, 'oil', {
    category: 'resource',
    centerGx: 16_000,
    centerGz: 16_000,
    scanHalfExtentX: 512,
    scanHalfExtentZ: 512,
    maxNewChunksPerScan: 0,
    timeBudgetExceeded: true,
  });
  assert.equal(timeCappedRes.stoppedReason, 'time_limit');
  assert.equal(timeCappedRes.pendingScanChunks, 0);

  // Rectangular sparse bounds scanner warms cleanly in budgeted passes with zero duplicate tiles
  const pass1 = scanCapytorioResourceTilesInBounds(0, 0, 96, 160, false, 8);
  const passAll = scanCapytorioResourceTilesInBounds(0, 0, 96, 160, false, Infinity);
  assert.equal(passAll.pendingChunks, 0);
  assert.ok(passAll.tiles.length >= pass1.tiles.length);
  const seenKeys = new Set<string>();
  for (let i = 0; i < passAll.tiles.length; i++) {
    const k = `${passAll.tiles[i].gx},${passAll.tiles[i].gz}`;
    assert.equal(seenKeys.has(k), false, `duplicate tile ${k} in scanCapytorioResourceTilesInBounds`);
    seenKeys.add(k);
  }

  // Wide regional scan must cover full ±1,200t visible area (>5,000 chunks) without silent 961-chunk truncation
  const wideBoundsScan = scanCapytorioResourceTilesInBounds(24_000, 24_000, 1_200, 1_200, false, 0);
  assert.ok(
    wideBoundsScan.totalChunks > 5_000,
    `±1,200t visible map scan must include >5,000 chunks without silent 640t/961-chunk clamp, got ${wideBoundsScan.totalChunks}`
  );
  assert.equal(wideBoundsScan.pendingChunks, wideBoundsScan.totalChunks);
  assert.ok(
    wideBoundsScan.missingChunkCoords.length <= 2_048,
    'missingChunkCoords dispatch buffer stays bounded to nearest 1,024 chunks per wave'
  );

  // Result-limit stop condition: once maxResults matches are already found, stops outer scan cleanly
  scanCapytorioResourceTilesInBounds(0, 0, 256, 256, false, Infinity);
  const resultCappedRes = searchCapytorioMap(engine, '', {
    category: 'resource',
    centerGx: 0,
    centerGz: 0,
    scanHalfExtentX: 1_200,
    scanHalfExtentZ: 1_200,
    maxNewChunksPerScan: 0,
    maxResults: 8,
  });
  assert.equal(resultCappedRes.stoppedReason, 'result_limit');
  assert.ok((resultCappedRes.totalScanChunks ?? 0) > 5_000);

  // Map Search panel must never abort an active visible-map scan on a 5-second timer
  const panelSrcForTimerCheck = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMapSearchPanel.tsx'),
    'utf8'
  );
  assert.equal(
    panelSrcForTimerCheck.includes('CAPYTORIO_MAP_SEARCH_MAX_SCAN_MS'),
    false,
    'CapytorioMapSearchPanel must keep scanning until the whole visible map is searched or max results are found'
  );
  assert.equal(
    panelSrcForTimerCheck.includes('timeBudgetExceeded:'),
    false,
    'CapytorioMapSearchPanel must not pass timeBudgetExceeded to cut off visible-map searches early'
  );
  assert.ok(
    panelSrcForTimerCheck.includes('lastHighlightSigRef'),
    'CapytorioMapSearchPanel must deduplicate onSyncHighlights updates while flying'
  );
  const bridgeSrcForWorkerCheck = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/mapgen/CapytorioTerrainWorkerBridge.ts'),
    'utf8'
  );
  assert.ok(
    bridgeSrcForWorkerCheck.includes('pickResourceScanWorker'),
    'CapytorioTerrainWorkerBridge must route background Map Search scans off Worker 0'
  );

  // Zero-GC per-chunk summary scanner + Union-Find merger parity & fast repeat performance
  const { scanCapytorioChunkResourceSummariesInBounds } = await import(
    '../mapgen/CapytorioTerrainGen'
  );
  const { mergeChunkResourceSummaries } = await import('../mapgen/CapytorioMapSearch');
  const sumPass1 = scanCapytorioChunkResourceSummariesInBounds(0, 0, 256, 256, Infinity);
  assert.equal(sumPass1.pendingChunks, 0);
  assert.ok(sumPass1.summaries.length > 0);
  const summaryT0 = performance.now();
  const sumPass2 = scanCapytorioChunkResourceSummariesInBounds(0, 0, 1_600, 1_600, 0);
  const mergedPatches = mergeChunkResourceSummaries(engine, sumPass2.summaries);
  const elapsedSummaryMs = performance.now() - summaryT0;
  assert.ok(sumPass2.totalChunks > 9_000);
  assert.ok(mergedPatches.length > 0);
  assert.ok(
    elapsedSummaryMs < 250,
    `cached chunk-summary scan + Union-Find merge over >9,000 chunks should stay fast (<250ms), took ${elapsedSummaryMs.toFixed(1)}ms`
  );
  assert.equal(resultCappedRes.pendingScanChunks, 0);
  assert.equal(resultCappedRes.results.length, 8);

  // Zero-stall worker round-trip: maxNewChunks=0 reports missingChunkCoords without evaluating on main thread;
  // worker batch packing produces valid transferable buffers; main-thread injection hydrates uncached chunks cleanly.
  const farUnbaked = scanCapytorioResourceTilesInBounds(4_096, 4_096, 32, 32, false, 0);
  assert.ok(farUnbaked.pendingChunks > 0, 'unbaked far region must report pending chunks under maxNewChunks=0');
  assert.equal(farUnbaked.missingChunkCoords.length, farUnbaked.pendingChunks * 2);
  const packed = scanCapytorioResourceChunksForWorker(
    'capys_world',
    getActiveCapytorioMapGen(),
    Int32Array.from(farUnbaked.missingChunkCoords)
  );
  assert.equal(packed.chunkMeta.length, farUnbaked.pendingChunks * 3);
  assert.equal(packed.packedEntries.length % 3, 0);

  // Simulate separate worker isolate delivering a prebaked chunk at an uncached region (8192, 8192)
  const uncachedRegion = scanCapytorioResourceTilesInBounds(8_192, 8_192, 16, 16, false, 0);
  assert.ok(uncachedRegion.pendingChunks > 0);
  const injectMeta = new Int32Array(uncachedRegion.pendingChunks * 3);
  for (let i = 0; i < uncachedRegion.pendingChunks; i++) {
    injectMeta[i * 3] = uncachedRegion.missingChunkCoords[i * 2];
    injectMeta[i * 3 + 1] = uncachedRegion.missingChunkCoords[i * 2 + 1];
    injectMeta[i * 3 + 2] = i === 0 ? 1 : 0;
  }
  // Resource kind index 4 = crude_oil at local tile (0, 0) with baseAmount 250000
  const injectEntries = new Int32Array([0, 4, 250_000]);
  const injectedCount = injectPrebakedCapytorioResourceChunks(
    getCapytorioMapGenRevision(),
    'capys_world',
    injectMeta,
    injectEntries
  );
  assert.equal(injectedCount, uncachedRegion.pendingChunks);
  const hydratedRegion = scanCapytorioResourceTilesInBounds(8_192, 8_192, 16, 16, false, 0);
  assert.equal(hydratedRegion.pendingChunks, 0);
  assert.equal(hydratedRegion.missingChunkCoords.length, 0);
  assert.ok(
    hydratedRegion.tiles.some((t) => t.resource === 'crude_oil' && t.baseAmount === 250_000),
    'injected prebaked crude_oil tile must be returned immediately on zero-stall main-thread scan'
  );

  // O(1) getScannedResourceRemaining honors richness multiplier
  assert.equal(engine.getScannedResourceRemaining(10, 10, 1000), Math.round(1000 * engine.configOreRichnessMult));

  // 2-level minimize (full / compact / minimized) & compact inventory-matched text search input
  assert.ok(panelSrc.includes("export type CapytorioMapSearchPanelMode = 'full' | 'compact' | 'minimized'"));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-compact-btn"'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-show-list-btn"'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-expand-compact-btn"'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-compact-expand-list-btn"'));
  assert.ok(panelSrc.includes('type="text"') && panelSrc.includes('inputMode="search"'));
  assert.ok(panelSrc.includes('w-full h-6 pl-5 pr-6'));
});

test('Map Search groups buildings and recipes by type with exact counts, relevance/count sorting, nearest-first children, and isolated highlight wiring', async () => {
  const {
    CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS,
    searchCapytorioMap,
  } = await import('../mapgen/CapytorioMapSearch');

  const machines = new Map<string, any>();
  let nextId = 1;
  const addMachine = (
    gx: number,
    gz: number,
    type: string,
    variantItemId: string,
    recipeId?: string,
    outputBuffer?: Record<string, number>
  ) => {
    const id = nextId++;
    machines.set(`${gx},${gz}`, {
      id,
      gx,
      gz,
      type,
      variantItemId,
      recipeId,
      outputBuffer: outputBuffer ?? {},
      powerSatisfaction01: 1,
    });
  };

  // Place 140 electric mining drills (> maxResults=128) + 20 belts + 3 assembling machine 1s + 1 rocket silo + 2 chests
  for (let i = 0; i < 140; i++) {
    addMachine(10 + i * 2, 10, 'drill', 'electric_mining_drill');
  }
  for (let i = 0; i < 20; i++) {
    addMachine(i, 4, 'belt', 'transport_belt');
  }
  addMachine(30, 0, 'assembler', 'assembling_machine_1', 'electronic_circuit');
  addMachine(6, 0, 'assembler', 'assembling_machine_1', 'electronic_circuit');
  addMachine(18, 0, 'assembler', 'assembling_machine_1', 'iron_gear_wheel');
  addMachine(90, 0, 'rocket_silo', 'rocket_silo');
  addMachine(12, 6, 'chest', 'steel_chest', undefined, { iron_plate: 250 });
  addMachine(44, 6, 'chest', 'steel_chest', undefined, { iron_plate: 600 });

  const fakeEngine: CapytorioMapSearchEngineLike = {
    surfaceId: 'capys_world',
    machines,
    getResourceAt: () => null,
    getScannedResourceRemaining: (_gx, _gz, base) => base,
    getMachineFootprint: () => ({ width: 2, height: 2 }),
    railNetwork: {
      getAllTrainStops: () => [
        { id: 1, name: 'Iron Outpost', gx: 50, gz: 0 },
        { id: 2, name: 'Copper Hub', gx: 15, gz: 0 },
      ],
    },
  };

  // 1. Buildings tab with empty query: groups by machine type, keeps belts hidden, returns ALL 140 drills
  // (massively raised 4,096 factory result limit, zero terrain chunk scanning), preserves rare 1-item rocket silo,
  // and sorts by count descending then alphabetical tie-break.
  const bldEmpty = searchCapytorioMap(fakeEngine, '', {
    category: 'building',
  });
  assert.equal(bldEmpty.pendingScanChunks, 0, 'Building search must skip terrain chunk scanning for instant results');
  assert.ok(
    !bldEmpty.groups.some((g) => g.groupKey === 'bld:transport_belt'),
    'Bulk connectors (belts) must stay hidden on empty query'
  );
  assert.equal(bldEmpty.groups[0]?.groupKey, 'bld:electric_mining_drill');
  assert.equal(bldEmpty.groups[0]?.totalCount, 140, 'Exact totalCount must not be truncated');
  assert.equal(
    bldEmpty.groups[0]?.items.length,
    140,
    'All 140 drills must be returned for full-factory highlighting under the 4096 factory cap'
  );
  assert.equal(
    bldEmpty.results.length,
    148,
    'All 148 non-belt factory buildings & train stops must be returned without 128 truncation'
  );
  assert.equal(bldEmpty.groups[1]?.groupKey, 'bld:assembling_machine_1');
  assert.equal(bldEmpty.groups[1]?.totalCount, 3);
  // Children inside each group are sorted nearest-first (2x2 footprint centers round +1 tile)
  assert.deepEqual(
    bldEmpty.groups[1]?.items.map((r) => r.distanceTiles),
    [7, 19, 31]
  );
  const siloGroup = bldEmpty.groups.find((g) => g.groupKey === 'bld:rocket_silo');
  assert.ok(siloGroup, 'Rare 1-item Rocket Silo group must remain visible despite 140 drills');
  assert.equal(siloGroup?.totalCount, 1);
  const stopGroup = bldEmpty.groups.find((g) => g.groupKey === 'stop:train_stop');
  assert.ok(stopGroup && stopGroup.totalCount === 2, 'Multiple train stops group under Train stop');
  assert.equal(stopGroup?.items[0]?.title, 'Copper Hub', 'Nearest train stop appears first inside group');

  // 2. Explicitly querying "belt" reveals bulk connectors cleanly grouped into one Transport belt group
  const beltSearch = searchCapytorioMap(fakeEngine, 'belt', {
    category: 'building',
    overrideScannedTiles: [],
  });
  const beltGroup = beltSearch.groups.find((g) => g.groupKey === 'bld:transport_belt');
  assert.ok(beltGroup && beltGroup.totalCount === 20);

  // 3. Recipes tab groups by recipe ID, sorts count descending, and orders machines nearest-first
  const recEmpty = searchCapytorioMap(fakeEngine, '', {
    category: 'recipe',
    overrideScannedTiles: [],
  });
  assert.equal(recEmpty.groups.length, 2);
  assert.equal(recEmpty.groups[0]?.groupKey, 'rec:electronic_circuit');
  assert.equal(recEmpty.groups[0]?.totalCount, 2);
  assert.deepEqual(
    recEmpty.groups[0]?.items.map((r) => r.distanceTiles),
    [7, 31]
  );
  assert.equal(recEmpty.groups[1]?.groupKey, 'rec:iron_gear_wheel');
  assert.equal(recEmpty.groups[1]?.totalCount, 1);

  // 4. All tab with query combines individual resource patches + grouped buildings/recipes/chests
  const allIron = searchCapytorioMap(fakeEngine, 'iron', {
    category: 'all',
    overrideScannedTiles: [{ gx: 8, gz: 8, resource: 'iron_ore', baseAmount: 50_000 }],
  });
  assert.ok(allIron.results.some((r) => r.kind === 'resource' && r.resourceId === 'iron_ore'));
  assert.ok(allIron.groups.some((g) => g.groupKey === 'rec:iron_gear_wheel'));
  assert.ok(allIron.groups.some((g) => g.groupKey === 'chest:iron_plate' && g.totalCount === 2));

  // 5. Verify CapytorioMapSearchPanel wires compact group chips, inline accordion, single-item jump, and isolated highlights
  const panelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMapSearchPanel.tsx'),
    'utf8'
  );
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-group-chips"'));
  assert.ok(panelSrc.includes('data-testid={`capytorio-map-search-group-toggle-${group.groupKey}`}'));
  assert.ok(panelSrc.includes('data-testid="capytorio-map-search-group-children"'));
  assert.ok(panelSrc.includes('data-testid={`capytorio-map-search-group-single-${group.kind}`}'));
  assert.ok(panelSrc.includes('effectiveSelectedGroup ? effectiveSelectedGroup.items : response.results'));
  assert.ok(panelSrc.includes('aria-expanded={isSelected}'));
});


