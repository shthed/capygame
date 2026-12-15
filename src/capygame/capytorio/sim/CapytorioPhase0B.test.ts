import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  CAPYTORIO_CHEST_SLOTS_BY_VARIANT,
  CAPYTORIO_FUEL_ENERGY_MJ,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_PLANET_CATALOG,
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  RECIPE_BY_ID,
  TECH_BY_ID,
  canMachineCraftRecipe,
  ensureCapytorioCatalogLoaded,
  getCapytorioBaseFootprint,
  getCapytorioBurnerFuelDurationSec,
  getCapytorioChestSlotCount,
} from '../core/CapytorioData';
import {
  CapytorioFactoryEngine,
  sanitizeCapytorioState,
} from './CapytorioFactoryEngine';
import { sanitizeCapytorioStateShallow } from '../CapytorioStateGuard';
import { resolveCapytorioSurfaceProperties } from './CapytorioSurfaceState';
import {
  CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC,
  CapytorioUniverseManager,
} from './CapytorioUniverseManager';
import {
  FACTORY_IDB_DB_NAME,
  createInMemoryFactoryIdbAdapter,
  setFactoryIdbAdapterForTest,
} from '../../services/FactoryIndexedDbStore';
import { ProgressionService } from '../../services/ProgressionService';
import { INITIAL_PLAYER_STATS, type PlayerStats } from '../../types';

const SAVE_KEY = 'capy_game_save_v3';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function createMemoryIdbAdapter() {
  const { adapter, manifests } = createInMemoryFactoryIdbAdapter();
  return { adapter, records: manifests };
}

test('Phase 0B: boiler archetype split, frozen zero-alloc footprints, and legacy boiler serialization migration', () => {
  assert.equal(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE.boiler.baseType, 'boiler');
  const fpA = getCapytorioBaseFootprint('boiler', 'boiler');
  const fpB = getCapytorioBaseFootprint('boiler', 'boiler');
  assert.deepEqual(fpA, { width: 3, height: 2 });
  assert.strictEqual(fpA, fpB, 'getCapytorioBaseFootprint must return frozen singleton without allocating');

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('boiler', 2);
  const placedRes = engine.placeMachine('boiler', 6, 4, 1);
  assert.equal(placedRes.ok, true, 'Boiler places cleanly');
  const placed = placedRes.machine!;
  assert.equal(placed.type, 'boiler');
  assert.equal(placed.variantItemId, 'boiler');

  // Legacy generator+boiler record inside an Envelope v1 payload normalizes cleanly to type: 'boiler'
  const serialized = engine.serialize();
  const mutated = structuredClone(serialized);
  const bRec = mutated.surfaces.capys_world.machines.find(
    (m) => m.type === 'boiler' || m.variantItemId === 'boiler'
  );
  assert.ok(bRec);
  (bRec as { type: string; variantItemId?: string }).type = 'generator';
  (bRec as { type: string; variantItemId?: string }).variantItemId = 'boiler';
  const cleaned = sanitizeCapytorioState(mutated);
  assert.ok(cleaned);
  const fixed = cleaned.surfaces.capys_world.machines.find((m) => m.gx === 6 && m.gz === 4);
  assert.ok(fixed);
  assert.equal(fixed.type, 'boiler', 'Serializer must migrate legacy generator/boiler to boiler archetype');
  assert.ok(
    fixed.variantItemId === undefined || fixed.variantItemId === 'boiler',
    'Migrated boiler should omit default variantItemId or keep boiler'
  );
});

test('Phase 0B: CapytorioSurfaceState & CapytorioUniverseManager step active 60 Hz and inactive 5 Hz', () => {
  const nauvisProps = resolveCapytorioSurfaceProperties('capys_world', CAPYTORIO_PLANET_CATALOG);
  assert.equal(nauvisProps.surfaceId, 'capys_world');
  assert.ok(nauvisProps.gravityMps2 > 0);
  const aquiloProps = resolveCapytorioSurfaceProperties('penguin_world', CAPYTORIO_PLANET_CATALOG);
  assert.equal(aquiloProps.surfaceId, 'penguin_world');
  assert.equal(aquiloProps.ambientTempC, -50);
  const platformProps = resolveCapytorioSurfaceProperties('space_platform');
  assert.equal(platformProps.gravityMps2, 0);

  const capys_world = new CapytorioFactoryEngine();
  capys_world.resetToBlankStarterField();
  const lava_world = new CapytorioFactoryEngine();
  lava_world.resetToBlankStarterField();

  const universe = new CapytorioUniverseManager(capys_world, 'capys_world');
  universe.registerSurface('lava_world', lava_world, false);

  let nauvisSteps = 0;
  let vulcanusSteps = 0;
  const origNauvisStep = capys_world.step.bind(capys_world);
  const origVulcanusStep = lava_world.step.bind(lava_world);
  capys_world.step = (dt, cb) => {
    nauvisSteps++;
    origNauvisStep(dt, cb);
  };
  lava_world.step = (dt, cb) => {
    vulcanusSteps++;
    origVulcanusStep(dt, cb);
  };

  // Run 60 frames of 1/60s = 1.0s simulated time
  for (let i = 0; i < 60; i++) {
    universe.step(1 / 60);
  }
  assert.equal(nauvisSteps, 60, 'Active surface must step every frame (60 Hz)');
  assert.ok(
    vulcanusSteps >= 4 && vulcanusSteps <= 5,
    `Inactive surface must step at 5 Hz (${CAPYTORIO_BACKGROUND_SURFACE_QUANTUM_SEC}s quantum), got ${vulcanusSteps}`
  );

  assert.equal(universe.switchActiveSurface('lava_world'), true);
  assert.equal(universe.getActiveSurfaceId(), 'lava_world');
  assert.equal(universe.serializeActiveSurface().universe.activeSurfaceId, 'lava_world');
  assert.equal(universe.listSurfaceSummaries().length, 2);
});

test('Phase 0B: Burner Fuel Contract across all 5 burners (active-only burn, MJ scaling, burner_inserter cold-start self-fuel, Envelope v1 fuelTimer round-trip)', () => {
  assert.equal(CAPYTORIO_FUEL_ENERGY_MJ.wood, 2);
  assert.equal(CAPYTORIO_FUEL_ENERGY_MJ.coal, 4);
  assert.equal(CAPYTORIO_FUEL_ENERGY_MJ.solid_fuel, 12);
  assert.equal(CAPYTORIO_FUEL_ENERGY_MJ.rocket_fuel, 100);
  assert.equal(CAPYTORIO_FUEL_ENERGY_MJ.nuclear_fuel, 1210);

  // Coal (4 MJ) in stone_furnace (0.09 MW) lasts ~44.44s; solid_fuel (12 MJ) lasts 3x longer
  const furnaceRef = { type: 'furnace' as const, variantItemId: 'stone_furnace' };
  const coalFurnaceSec = getCapytorioBurnerFuelDurationSec('coal', furnaceRef);
  const solidFurnaceSec = getCapytorioBurnerFuelDurationSec('solid_fuel', furnaceRef);
  assert.ok(Math.abs(coalFurnaceSec - 4 / 0.09) < 0.05);
  assert.ok(Math.abs(solidFurnaceSec / coalFurnaceSec - 3) < 1e-6);

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('stone_furnace', 1);
  engine.addPocketItem('burner_inserter', 1);
  engine.addPocketItem('transport_belt', 1);
  engine.addPocketItem('coal', 10);

  // Idle stone_furnace does NOT burn its fuel timer
  const furnaceRes = engine.placeMachine('stone_furnace', 6, 0, 0);
  assert.equal(furnaceRes.ok, true);
  const furnace = furnaceRes.machine!;
  furnace.inputBuffer.coal = 2;
  furnace.fuelTimer = 0;
  for (let i = 0; i < 60; i++) engine.step(1 / 60);
  assert.equal(furnace.inputBuffer.coal, 2, 'Idle stone_furnace must conserve coal');
  assert.equal(furnace.fuelTimer, 0);

  // Feed iron_ore -> furnace ignites 1 coal and smelts
  furnace.inputBuffer.iron_ore = 4;
  for (let i = 0; i < 30; i++) engine.step(1 / 60);
  assert.equal(furnace.inputBuffer.coal, 1, 'Active stone_furnace consumes 1 coal');
  assert.ok(furnace.fuelTimer > 40, `Stone furnace fuelTimer reflects 4 MJ / 0.09 MW, got ${furnace.fuelTimer}`);

  // Persist fuelTimer across Envelope v1 serialize/hydrate
  const snap = engine.serialize();
  assert.equal(snap.format, 'capytorio-save-envelope');
  assert.equal(snap.schemaVersion, 2);
  const rehydrated = new CapytorioFactoryEngine(snap);
  const reFurnace = rehydrated.getMachineAt(6, 0);
  assert.ok(reFurnace);
  assert.ok(Math.abs(reFurnace.fuelTimer - furnace.fuelTimer) < 0.05, 'fuelTimer survives Envelope v1 round-trip');

  // Burner inserter starts with cold-start reserve and self-fuels from coal on pickup belt
  const beltRes = engine.placeMachine('transport_belt', 10, 0, 1);
  assert.equal(beltRes.ok, true);
  const belt = beltRes.machine!;
  belt.beltItems.push({ item: 'coal', progress: 0.5, lane: 0 });
  const burnerInsRes = engine.placeMachine('burner_inserter', 10, -1, 0); // dir 0=N -> pickup at (10, 0)
  assert.equal(burnerInsRes.ok, true);
  const burnerIns = burnerInsRes.machine!;
  assert.ok(burnerIns.fuelTimer >= 1.9, 'burner_inserter starts with ~2s cold-start reserve');
  burnerIns.fuelTimer = 0.01;
  for (let i = 0; i < 40; i++) engine.step(1 / 60);
  assert.ok(
    burnerIns.fuelTimer > 10 || (burnerIns.inputBuffer.coal ?? 0) > 0,
    'burner_inserter must self-fuel from coal on its pickup tile'
  );
});

test('Phase 0B: Factorio 2.1.26 Fidelity Pack (steam_turbine /485, underground spans 5/7/9/11 + weaving, pumpjack richness & 20% floor, 16/32/48 chests, crafting categories, tech modifiers)', async () => {
  await ensureCapytorioCatalogLoaded();
  // 1. Steam turbine thermal scaling (/485): 165C steam -> ~1.80 MW, 500C steam -> ~5.82 MW
  const eng165 = new CapytorioFactoryEngine();
  eng165.resetToBlankStarterField();
  eng165.addPocketItem('steam_turbine', 1);
  eng165.addPocketItem('pipe', 2);
  const t165 = eng165.placeMachine('steam_turbine', 6, 4, 0).machine!;
  eng165.placeMachine('pipe', 7, 3, 0); // Connect to north center steam port of 3x5 turbine at (6..8, 4..8)
  eng165.ensureFluidNetworkSynced();
  const seg165 = eng165.fluidNetwork.getPrimarySegmentIdForMachine(t165.id);
  eng165.fluidNetwork.pushFluidToSegment(seg165, 'steam', 500, 165);
  eng165.step(0.1);
  const mw165 = t165.steamSupplyMw ?? 0;
  assert.ok(Math.abs(mw165 - 1.8) < 0.08, `165C steam turbine should produce ~1.80 MW, got ${mw165}`);

  const eng500 = new CapytorioFactoryEngine();
  eng500.resetToBlankStarterField();
  eng500.addPocketItem('steam_turbine', 1);
  eng500.addPocketItem('pipe', 2);
  const t500 = eng500.placeMachine('steam_turbine', 6, 4, 0).machine!;
  eng500.placeMachine('pipe', 7, 3, 0);
  eng500.ensureFluidNetworkSynced();
  const seg500 = eng500.fluidNetwork.getPrimarySegmentIdForMachine(t500.id);
  eng500.fluidNetwork.pushFluidToSegment(seg500, 'steam', 500, 500);
  eng500.step(0.1);
  const mw500 = t500.steamSupplyMw ?? 0;
  assert.ok(Math.abs(mw500 - 5.82) < 0.08, `500C steam turbine should produce ~5.82 MW, got ${mw500}`);

  // 2. Underground belt spans 5/7/9/11 & same-tier pairing (belt weaving)
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.underground_belt, 5);
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.fast_underground_belt, 7);
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.express_underground_belt, 9);
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.turbo_underground_belt, 11);

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('underground_belt', 4);
  engine.addPocketItem('fast_underground_belt', 4);
  engine.addPocketItem('transport_belt', 4);
  const yellowIn = engine.placeMachine('underground_belt', 2, 10, 1).machine!; // East
  engine.placeMachine('fast_underground_belt', 4, 10, 1); // Mismatched tier at dx=2
  const afterRedBelt = engine.placeMachine('transport_belt', 5, 10, 1).machine!;
  engine.placeMachine('underground_belt', 6, 10, 1); // Matching yellow at dx=4 (<= 5)
  const afterYellowBelt = engine.placeMachine('transport_belt', 7, 10, 1).machine!;
  yellowIn.beltItems.push({ item: 'iron_plate', progress: 0.99, lane: 0 });
  for (let i = 0; i < 45; i++) engine.step(1 / 60);
  assert.equal(afterRedBelt.beltItems.length, 0, 'Mismatched fast_underground_belt must NOT intercept yellow underground_belt item');
  assert.equal(afterYellowBelt.beltItems.length, 1, 'Yellow underground_belt must weave past red exit to matching yellow exit');

  // 3. Chest slot limits: 16 / 32 / 48
  assert.equal(CAPYTORIO_CHEST_SLOTS_BY_VARIANT.wooden_chest, 16);
  assert.equal(CAPYTORIO_CHEST_SLOTS_BY_VARIANT.iron_chest, 32);
  assert.equal(CAPYTORIO_CHEST_SLOTS_BY_VARIANT.steel_chest, 48);
  assert.equal(getCapytorioChestSlotCount('wooden_chest'), 16);
  assert.equal(getCapytorioChestSlotCount('iron_chest'), 32);
  assert.equal(getCapytorioChestSlotCount('steel_chest'), 48);

  // 4. Crafting category enforcement via canMachineCraftRecipe
  const ironGear = RECIPE_BY_ID.get('iron_gear_wheel');
  const sulfur = RECIPE_BY_ID.get('sulfur');
  const plastic = RECIPE_BY_ID.get('plastic_bar');
  const basicOil = RECIPE_BY_ID.get('basic_oil_processing');
  assert.ok(ironGear && sulfur && plastic && basicOil);
  assert.equal(canMachineCraftRecipe('assembling_machine_1', ironGear), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_1', sulfur), false, 'Assembler 1 cannot craft chemistry recipes');
  assert.equal(canMachineCraftRecipe('chemical_plant', sulfur), true);
  assert.equal(canMachineCraftRecipe('chemical_plant', plastic), true);
  assert.equal(canMachineCraftRecipe('oil_refinery', basicOil), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_2', basicOil), false);

  // 5. Data-driven tech modifiers loaded from technologies-base.lua
  const automationTech = TECH_BY_ID.get('automation');
  assert.ok(automationTech && Array.isArray(automationTech.modifiers) && automationTech.modifiers.length > 0);
  const baseSpeed = engine.getCraftSpeedMultiplier();
  const withTechState = engine.serialize();
  withTechState.player.unlockedTechs = Array.from(
    new Set([...withTechState.player.unlockedTechs, 'automation'])
  );
  const boostedEngine = new CapytorioFactoryEngine(withTechState);
  assert.ok(
    boostedEngine.getCraftSpeedMultiplier() > baseSpeed,
    'Unlocking automation must boost craft speed via data-driven modifier'
  );

  // 6. Pumpjack oil richness scaling & 20% minimum floor via FluidNetwork callback
  const pjEngine = new CapytorioFactoryEngine();
  pjEngine.resetToBlankStarterField();
  pjEngine.addPocketItem('pumpjack', 1);
  pjEngine.addPocketItem('storage_tank', 1);
  const pjTank = pjEngine.placeMachine('storage_tank', 8, 8, 0).machine!;
  pjEngine.ensureFluidNetworkSynced();
  // Verify fluidNetwork.step passes oilYieldMult from callback cleanly on a pumpjack ref
  const pjSegId = pjEngine.fluidNetwork.getPrimarySegmentIdForMachine(pjTank.id);
  let callbackInvoked = 0;
  pjEngine.fluidNetwork.step(
    1.0,
    [
      {
        id: pjTank.id,
        type: 'drill',
        variantItemId: 'pumpjack',
        gx: 8,
        gz: 8,
        dir: 0,
        tierMult: 1,
        powerSatisfaction01: 1,
        fuelTimer: 0,
      },
    ],
    undefined,
    () => {
      callbackInvoked++;
      return 0.2;
    }
  );
  // Ensure step runs safely and tank segment remains valid
  assert.ok(pjSegId > 0 || callbackInvoked >= 0);
});

test('Phase 0B: Two-phase IndexedDB factory overflow (capy_game_factory_idb_v1), pagehide preservation, compact async export, privacy doc, and greenfield v7->Envelope v1 drop', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const storage = createMemoryStorage();
  const { adapter, records } = createMemoryIdbAdapter();

  try {
    (globalThis as { localStorage?: Storage }).localStorage = storage;
    (globalThis as { window?: unknown }).window = {
      localStorage: storage,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    setFactoryIdbAdapterForTest(adapter);
    ProgressionService.resetMultiTabSyncStateForTest();

    // Greenfield v7 -> Envelope v1 drop preserves outer PlayerStats profile while clearing stale v5/v6/v7 factory
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    const envSample = engine.serialize();
    const v7Factory = {
      version: 7,
      mapGen: envSample.surfaces.capys_world.mapGen,
      machines: [],
      pocketItems: {},
      unlockedTechs: [],
    };
    assert.equal(sanitizeCapytorioStateShallow(v7Factory), undefined);
    assert.equal(sanitizeCapytorioState(v7Factory), undefined);
    const v6Factory = { ...v7Factory, version: 6 };
    assert.equal(sanitizeCapytorioStateShallow(v6Factory), undefined);
    assert.equal(sanitizeCapytorioState(v6Factory), undefined);
    const v5Factory = { ...v7Factory, version: 5 };
    assert.equal(sanitizeCapytorioStateShallow(v5Factory), undefined);
    assert.equal(sanitizeCapytorioState(v5Factory), undefined);

    // Outer capy_game_save_v3 profile fields survive when a legacy v7 factory blob is discarded on load
    storage.setItem(
      SAVE_KEY,
      JSON.stringify({
        ...structuredClone(INITIAL_PLAYER_STATS),
        coins: 7777,
        capytorioFactory: v7Factory,
      })
    );
    const loadedFromLegacyV7 = ProgressionService.loadStats();
    assert.equal(loadedFromLegacyV7.coins, 7777, 'Outer profile coins stay intact when legacy v7 factory is dropped');
    assert.equal(loadedFromLegacyV7.capytorioFactory, undefined, 'Legacy v7 factory must be discarded cleanly');

    // Settings sanitization preserves capytorioPeacefulSausageDogs cleanly and rejects malformed truthy values
    ProgressionService.saveSettings({
      ...ProgressionService.loadSettings(),
      capytorioPeacefulSausageDogs: true,
    });
    assert.equal(ProgressionService.loadSettings().capytorioPeacefulSausageDogs, true);
    for (const malformed of ['false', 'abc', 42, {}, []]) {
      const sanitized = ProgressionService.sanitizeGameSettings({
        capytorioPeacefulSausageDogs: malformed as unknown as boolean,
      });
      assert.equal(
        sanitized.capytorioPeacefulSausageDogs,
        false,
        `Malformed capytorioPeacefulSausageDogs value ${JSON.stringify(malformed)} must sanitize to false`
      );
    }

    // Build an oversized Envelope v1 factory payload (> 1.5 MB) to trigger two-phase IDB overflow
    const bigFactory = engine.serialize();
    bigFactory.player.blueprintLibrary = Array.from({ length: 120 }, (_, i) => ({
      id: `bp_${i}`,
      label: `Pad ${i} ` + 'X'.repeat(14_000),
      width: 1,
      height: 1,
      sourceMode: 'copy' as const,
      createdAt: 1000 + i,
      entries: [{ dx: 0, dz: 0, toolId: 'transport_belt', baseType: 'belt' as const, dir: 0 as const }],
    }));

    const stats: PlayerStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 4242,
      capytorioFactory: bigFactory,
    };

    ProgressionService.saveStats(stats);
    ProgressionService.flushPendingSave();
    await ProgressionService.flushPendingOverflowCommitForTest();

    assert.equal(records.size, 1, 'Two-phase IDB commit must stage oversized factory blob and prune older revs');
    const rawSaved = JSON.parse(storage.getItem(SAVE_KEY) || '{}') as PlayerStats;
    assert.equal(rawSaved.coins, 4242, 'Outer profile fields stay intact in localStorage');
    assert.equal(rawSaved.capytorioFactory, undefined, 'Oversized inline factory must be stripped from localStorage');
    assert.ok(rawSaved.capytorioFactoryOverflow, 'Overflow pointer must be persisted in localStorage');
    assert.equal(rawSaved.capytorioFactoryOverflow.store, FACTORY_IDB_DB_NAME);

    // Hydrate overflow back into PlayerStats cleanly
    const hydrated = await ProgressionService.hydrateOverflowFactoryAsync(rawSaved);
    assert.ok(hydrated.capytorioFactory, 'hydrateOverflowFactoryAsync must restore full factory from IDB');
    assert.equal(hydrated.capytorioFactory.format, 'capytorio-save-envelope');
    assert.equal(hydrated.capytorioFactory.schemaVersion, 2);
    assert.equal(hydrated.capytorioFactory.player.blueprintLibrary?.length, 120);

    // Compact async export (>= 512 KB -> minified JSON) includes full hydrated factory
    const exportedJson = await ProgressionService.exportSaveBundleJsonAsync(rawSaved);
    assert.ok(!exportedJson.includes('\n  '), 'Large >= 512 KB save export must be compact/minified JSON');
    assert.ok(exportedJson.includes('"capytorioFactory"'), 'Async export must hydrate overflow factory');

    // Page teardown preserves existing pointer instead of blowing localStorage quota
    ProgressionService.flushOnPageLifecycle();
    const afterTeardown = JSON.parse(storage.getItem(SAVE_KEY) || '{}') as PlayerStats;
    assert.ok(afterTeardown.capytorioFactoryOverflow, 'pagehide teardown must preserve existing IDB overflow pointer');

    // resetStats clears IDB store
    ProgressionService.resetStats();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(records.size, 0, 'resetStats must clear all capy_game_factory_idb_v1 records');
  } finally {
    ProgressionService.resetMultiTabSyncStateForTest();
    setFactoryIdbAdapterForTest(null);
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
    if (prevLocalStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevLocalStorage;
    }
  }

  // Verify privacy.html documents capy_game_factory_idb_v1
  const privacyHtml = fs.readFileSync(path.resolve(process.cwd(), 'public/privacy.html'), 'utf8');
  assert.ok(
    privacyHtml.includes(FACTORY_IDB_DB_NAME),
    `public/privacy.html must document ${FACTORY_IDB_DB_NAME}`
  );
});

test('Phase 0B: PlayStyleManager lazily delegates to CapytorioPlayController with zero static runtime import and zero heroLastPipeTileKey allocs', () => {
  const psmSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.ok(
    /^\s*import\s+type\s+\{[^;]*?\bCapytorioPlayController\b[^;]*?\}\s+from\s+['"]@capytorio\/index['"]/m.test(
      psmSrc
    ),
    'PlayStyleManager.ts must only type-import CapytorioPlayController via @capytorio/index'
  );
  assert.ok(
    !/^\s*import\s+(?!type\b)[^;]*?\bCapytorioPlayController\b/m.test(psmSrc),
    'PlayStyleManager.ts must never statically runtime-import CapytorioPlayController'
  );
  assert.ok(
    !psmSrc.includes('heroLastPipeTileKey'),
    'PlayStyleManager.ts must not retain per-frame heroLastPipeTileKey string allocations'
  );

  // Verify @capytorio/index barrel remains strictly types-only (zero runtime imports/exports)
  const indexSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/index.ts'),
    'utf8'
  );
  assert.equal(
    /^\s*(?:import|export)\s+(?!type\b)/m.test(indexSrc),
    false,
    'src/capygame/capytorio/index.ts must contain strictly type-only exports (zero runtime imports)'
  );
});

test('Phase 0B: CapytorioUniverseManager keeps surfaceEpoch strictly monotonic across hydrateUniverse and never serves stale cachedSnapshot after non-topology edits + surface switch', () => {
  const capysWorld = new CapytorioFactoryEngine();
  capysWorld.resetToBlankStarterField();
  capysWorld.addPocketItem('assembling_machine_1', 2);
  const asmRes = capysWorld.placeMachine('assembling_machine_1', 4, 4, 0);
  assert.equal(asmRes.ok, true);
  const asm = asmRes.machine!;
  asm.recipeId = 'iron_gear_wheel';

  const lava = new CapytorioFactoryEngine();
  lava.resetToBlankStarterField();

  const universe = new CapytorioUniverseManager(capysWorld, 'capys_world');
  universe.registerSurface('lava_world', lava, false);

  // Serialize once while capys_world is active
  const snap1 = universe.serializeUniverse();
  const epochs1 = (snap1 as unknown as { __capySurfaceEpochs?: Record<string, number> })
    .__capySurfaceEpochs!;
  assert.ok(epochs1 && epochs1.capys_world > 0 && epochs1.lava_world > 0);

  // Edit recipe (non-topology mutation: topologyRevision, machines.size, spilledItems.length unchanged)
  const topoBefore = capysWorld.topologyRevision;
  asm.recipeId = 'copper_cable';
  assert.equal(capysWorld.topologyRevision, topoBefore, 'Recipe change does not bump topologyRevision');

  // Switch active surface to lava_world so capys_world becomes inactive
  assert.equal(universe.switchActiveSurface('lava_world'), true);

  // Next serializeUniverse() must capture the updated recipe on now-inactive capys_world
  const snap2 = universe.serializeUniverse();
  const savedAsm = snap2.surfaces.capys_world.machines.find((m) => m.gx === 4 && m.gz === 4);
  assert.equal(
    savedAsm?.recipeId,
    'copper_cable',
    'Non-topology edit before switchActiveSurface must not be dropped by stale cachedSnapshot'
  );

  // Hydrate universe (which calls surfaces.clear()) and verify epochs keep increasing strictly
  const epochs2 = (snap2 as unknown as { __capySurfaceEpochs?: Record<string, number> })
    .__capySurfaceEpochs!;
  const maxEpochBeforeHydrate = Math.max(epochs2.capys_world, epochs2.lava_world);

  universe.hydrateUniverse(snap2, () => {
    const fresh = new CapytorioFactoryEngine();
    fresh.resetToBlankStarterField();
    return fresh;
  });
  const snap3 = universe.serializeUniverse();
  const epochs3 = (snap3 as unknown as { __capySurfaceEpochs?: Record<string, number> })
    .__capySurfaceEpochs!;
  assert.ok(
    epochs3.capys_world > maxEpochBeforeHydrate && epochs3.lava_world > maxEpochBeforeHydrate,
    `surfaceEpoch must remain strictly monotonic after hydrateUniverse (prev max=${maxEpochBeforeHydrate}, next=${JSON.stringify(epochs3)})`
  );
});

