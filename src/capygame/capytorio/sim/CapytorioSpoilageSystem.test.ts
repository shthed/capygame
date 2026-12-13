import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import {
  RECIPE_BY_ID,
  ensureCapytorioCatalogLoaded,
} from '../core/CapytorioData.ts';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from './CapytorioSurfaceState.ts';
import { CapytorioFactoryEngine } from './CapytorioFactoryEngine.ts';
import {
  CapytorioSpoilageSystem,
  getEffectiveSpoilDurationSec,
} from './CapytorioSpoilageSystem.ts';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

test('Factorio parity wave 3: cross-surface spoilage runs on Capys World (Biolab freshness scaling without SwampWorldKernel)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  assert.equal(engine.surfaceId, 'capys_world');
  assert.equal(engine.swampWorldKernel, null, 'SwampWorldKernel must NOT be attached on Capys World');

  engine.placeMachine('substation', 0, -4, 0);
  engine.placeMachine('solar_panel', 4, -4, 0);
  const biolab = engine.placeMachine('biolab', 0, 0, 0).machine!;
  biolab.inputBuffer.agricultural_science_pack = 10;
  // Seed 25% freshness on Capys World Biolab
  engine.spoilageSystem.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 0.25);

  // Research carbon_fiber (consumes agricultural_science_pack directly on Capys World Biolab)
  engine.unlockedTechs.add('agricultural_science_pack');
  engine.unlockedTechs.add('biochamber');
  assert.equal(engine.selectActiveTech('carbon_fiber'), true, 'carbon_fiber must be selectable');

  engine.step(0.1);
  const staleProgress = biolab.craftProgress;
  const freshAfterTick = engine.spoilageSystem.getAgriculturalPackFreshness01(biolab.id);
  assert.ok(
    freshAfterTick < 0.25,
    `Agricultural science pack must actively spoil on Capys World without SwampWorldKernel (got ${freshAfterTick})`
  );

  // Compare against 100% fresh pack on Capys World Biolab
  biolab.craftProgress = 0;
  engine.spoilageSystem.setContainerFreshness01(`m:${biolab.id}:in:agricultural_science_pack`, 1.0);
  engine.step(0.1);
  const freshProgress = biolab.craftProgress;
  assert.ok(
    freshProgress > staleProgress * 3.5,
    `100% fresh pack must advance Capys World Biolab ~4x faster than 25% pack (stale=${staleProgress.toFixed(4)}, fresh=${freshProgress.toFixed(4)})`
  );
});

test('Factorio parity wave 3: per-slot chest stack freshness preserves exact stacks for spoiled_first & freshest_first inserters', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('substation', 0, -4, 0);
  engine.placeMachine('solar_panel', 4, -4, 0);

  const chest = engine.placeMachine('steel_chest', 0, 0, 0).machine!;
  // Insert two distinct freshness stacks of yuzu_mash: 5 at 20% freshness and 5 at 90% freshness
  chest.outputBuffer.yuzu_mash = 10;
  const cKey = CapytorioSpoilageSystem.chestSlotKey(chest.id, 'yuzu_mash');
  engine.spoilageSystem.insertIntoContainerSlots(cKey, 'yuzu_mash', 5, 0.2);
  engine.spoilageSystem.insertIntoContainerSlots(cKey, 'yuzu_mash', 5, 0.9);

  assert.ok(
    Math.abs(engine.spoilageSystem.peekContainerSlotFreshness01(cKey, 'spoiled_first') - 0.2) < 1e-3,
    'spoiled_first peek must report oldest stack (0.20)'
  );
  assert.ok(
    Math.abs(engine.spoilageSystem.peekContainerSlotFreshness01(cKey, 'freshest_first') - 0.9) < 1e-3,
    'freshest_first peek must report freshest stack (0.90)'
  );

  // Place spoiled_first inserter East (1, 0) dropping onto belt at (2, 0)
  const insSpoiled = engine.placeMachine('fast_inserter', 1, 0, 1).machine!;
  insSpoiled.inserterSpoilPriority = 'spoiled_first';
  const beltSpoiled = engine.placeMachine('transport_belt', 2, 0, 1).machine!;

  // Place freshest_first inserter West (-1, 0) dropping onto belt at (-2, 0)
  const insFresh = engine.placeMachine('fast_inserter', -1, 0, 3).machine!;
  insFresh.inserterSpoilPriority = 'freshest_first';
  const beltFresh = engine.placeMachine('transport_belt', -2, 0, 3).machine!;

  for (let i = 0; i < 40; i++) {
    engine.step(0.05);
    if (beltSpoiled.beltItems.length > 0 && beltFresh.beltItems.length > 0) break;
  }

  assert.ok(beltSpoiled.beltItems.length > 0, 'spoiled_first inserter must drop yuzu_mash onto belt');
  assert.ok(beltFresh.beltItems.length > 0, 'freshest_first inserter must drop yuzu_mash onto belt');
  const spoiledDropF = beltSpoiled.beltItems[0].spoilage01 ?? 1;
  const freshDropF = beltFresh.beltItems[0].spoilage01 ?? 1;
  assert.ok(
    spoiledDropF < 0.25,
    `spoiled_first inserter must extract from the 20% stack (got ${spoiledDropF.toFixed(3)})`
  );
  assert.ok(
    freshDropF > 0.85,
    `freshest_first inserter must extract from the 90% stack (got ${freshDropF.toFixed(3)})`
  );
});

test('Factorio parity wave 3: crafting freshness inheritance & result_is_always_fresh catalog flags', () => {
  // Verify Factorio 2.1.26 result_is_always_fresh flags parsed from recipes-space-age.lua
  assert.equal(RECIPE_BY_ID.get('swamp_pup')?.resultIsAlwaysFresh, true);
  assert.equal(RECIPE_BY_ID.get('iron_bacteria_cultivation')?.resultIsAlwaysFresh, true);
  assert.equal(RECIPE_BY_ID.get('copper_bacteria_cultivation')?.resultIsAlwaysFresh, true);
  assert.equal(Boolean(RECIPE_BY_ID.get('yuzu_melon_processing')?.resultIsAlwaysFresh), false);
  assert.equal(Boolean(RECIPE_BY_ID.get('agricultural_science_pack')?.resultIsAlwaysFresh), false);

  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.surfaceId = 'swamp_world';
  engine.surfaceProperties = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.swamp_world;
  engine.placeMachine('substation', 0, -5, 0);
  engine.placeMachine('solar_panel', 5, -5, 0);

  // 1. yuzu_melon_processing inherits freshness (yuzu_melon at 40% -> yuzu_mash at ~40%)
  const bioInherit = engine.placeMachine('biochamber', 0, 0, 0).machine!;
  assert.equal(engine.setAssemblerRecipeAt(0, 0, 'yuzu_melon_processing'), true);
  bioInherit.inputBuffer.yuzu_melon = 4;
  engine.spoilageSystem.setContainerFreshness01(`m:${bioInherit.id}:in:yuzu_melon`, 0.4);

  // 2. iron_bacteria_cultivation has result_is_always_fresh = true (stale inputs -> 100% fresh bacteria!)
  const bioFresh = engine.placeMachine('biochamber', 6, 0, 0).machine!;
  assert.equal(engine.setAssemblerRecipeAt(6, 0, 'iron_bacteria_cultivation'), true);
  bioFresh.inputBuffer.iron_bacteria = 4;
  bioFresh.inputBuffer.bio_nectar = 4;
  engine.spoilageSystem.setContainerFreshness01(`m:${bioFresh.id}:in:iron_bacteria`, 0.25);
  engine.spoilageSystem.setContainerFreshness01(`m:${bioFresh.id}:in:bio_nectar`, 0.25);

  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
    if ((bioInherit.outputBuffer.yuzu_mash ?? 0) > 0 && (bioFresh.outputBuffer.iron_bacteria ?? 0) > 0) {
      break;
    }
  }

  assert.ok((bioInherit.outputBuffer.yuzu_mash ?? 0) > 0, 'yuzu_melon_processing must craft yuzu_mash');
  const mashFresh = engine.spoilageSystem.getMachineOutputFreshness01(bioInherit.id, 'yuzu_mash', false);
  assert.ok(
    mashFresh > 0.32 && mashFresh < 0.45,
    `yuzu_mash must inherit ~40% freshness from yuzu_melon (got ${mashFresh.toFixed(3)})`
  );

  assert.ok((bioFresh.outputBuffer.iron_bacteria ?? 0) > 0, 'iron_bacteria_cultivation must craft iron_bacteria');
  const bactFresh = engine.spoilageSystem.getMachineOutputFreshness01(bioFresh.id, 'iron_bacteria', false);
  assert.ok(
    bactFresh > 0.95,
    `iron_bacteria_cultivation (result_is_always_fresh=true) must produce ~100% fresh output (got ${bactFresh.toFixed(3)})`
  );
});

test('Factorio parity wave 3: logistic bot flight spoilage & freshness delivery + v7 save/load with machine ID remapping', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('substation', 0, -4, 0);
  engine.placeMachine('solar_panel', 4, -4, 0);

  // Place and demolish a dummy machine first so IDs shift on reload (verifies serializedMachineIdMap remapping!)
  const dummy = engine.placeMachine('stone_furnace', -10, -10, 0).machine!;
  engine.demolishAt(dummy.gx, dummy.gz);

  const beeport = engine.placeMachine('beeport', 0, 0, 0).machine!;
  beeport.inputBuffer.forager_bee = 4;
  const prov = engine.placeMachine('passive_provider_chest', 5, 0, 0).machine!;
  prov.outputBuffer.yuzu_mash = 10;
  engine.spoilageSystem.insertIntoContainerSlots(
    CapytorioSpoilageSystem.chestSlotKey(prov.id, 'yuzu_mash'),
    'yuzu_mash',
    10,
    0.55
  );
  const req = engine.placeMachine('requester_chest', -5, 0, 0).machine!;
  req.logisticConfig = {
    requests: [{ item: 'yuzu_mash', count: 4 }],
  };

  for (let i = 0; i < 160; i++) {
    engine.step(0.05);
    if ((req.outputBuffer.yuzu_mash ?? 0) >= 4) break;
  }

  assert.ok((req.outputBuffer.yuzu_mash ?? 0) >= 4, 'Logistic bot must deliver yuzu_mash to requester chest');
  const reqKey = CapytorioSpoilageSystem.chestSlotKey(req.id, 'yuzu_mash');
  const deliveredF = engine.spoilageSystem.peekContainerSlotFreshness01(reqKey, 'default');
  assert.ok(
    deliveredF > 0.4 && deliveredF < 0.56,
    `Delivered yuzu_mash must preserve ~0.55 freshness minus flight time (got ${deliveredF.toFixed(3)})`
  );

  // v7 save/load round-trip preserves per-slot stack freshness even when machine IDs are remapped
  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  const restoredReq = restored.getMachineAt(-5, 0)!;
  assert.ok(restoredReq, 'Requester chest must exist after reload');
  const restoredKey = CapytorioSpoilageSystem.chestSlotKey(restoredReq.id, 'yuzu_mash');
  const restoredF = restored.spoilageSystem.peekContainerSlotFreshness01(restoredKey, 'default');
  assert.ok(
    Math.abs(restoredF - deliveredF) < 0.01,
    `v7 save/load must preserve per-slot freshness across machine ID remapping (saved=${deliveredF.toFixed(3)}, restored=${restoredF.toFixed(3)})`
  );

  // Quality spoilage duration scaling sanity check
  const normSec = getEffectiveSpoilDurationSec('yuzu_mash', 'normal');
  const legSec = getEffectiveSpoilDurationSec('yuzu_mash', 'legendary');
  assert.ok(Math.abs(legSec - normSec * 2.5) < 1e-3, 'Legendary spoilables must last 2.5x longer');
});

test('CapytorioSpoilageSystem: cached non-spoilable belt/buffer items stay intact while spoilable & quality items still decay', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // Belt carrying both non-spoilable ore and spoilable normal + legendary yuzu_mash
  const belt = engine.placeMachine('transport_belt', 0, 0, 1).machine!;
  belt.beltItems.push(
    { item: 'iron_ore', lane: 0, progress: 0.2 },
    { item: 'copper_plate@rare', lane: 1, progress: 0.4 },
    { item: 'yuzu_mash', lane: 0, progress: 0.6, spoilage01: 0.5 },
    { item: 'yuzu_mash@legendary', lane: 1, progress: 0.8, spoilage01: 0.5 }
  );

  // Chest holding non-spoilable iron plates alongside spoilable yuzu_mash
  const chest = engine.placeMachine('steel_chest', 4, 0, 0).machine!;
  chest.outputBuffer.iron_plate = 20;
  chest.outputBuffer.yuzu_mash = 5;
  const cKey = CapytorioSpoilageSystem.chestSlotKey(chest.id, 'yuzu_mash');
  engine.spoilageSystem.insertIntoContainerSlots(cKey, 'yuzu_mash', 5, 0.5);

  // Step multiple ticks to exercise the cached raw-key lookup and empty/non-empty container paths
  for (let i = 0; i < 20; i++) {
    engine.step(0.5);
  }

  const ironBeltItem = belt.beltItems.find((it) => it.item === 'iron_ore');
  const rareCopperBeltItem = belt.beltItems.find((it) => it.item === 'copper_plate@rare');
  const normalMashItem = belt.beltItems.find((it) => it.item === 'yuzu_mash');
  const legMashItem = belt.beltItems.find((it) => it.item === 'yuzu_mash@legendary');

  assert.ok(ironBeltItem, 'Non-spoilable belt item must remain on belt');
  assert.equal(ironBeltItem.spoilage01, undefined, 'Non-spoilable belt item must not acquire spoilage01');
  assert.ok(rareCopperBeltItem, 'Non-spoilable quality belt item must remain on belt');
  assert.equal(rareCopperBeltItem.spoilage01, undefined);
  assert.ok(normalMashItem && legMashItem, 'Spoilable belt items must remain on belt before full decay');

  const normalFresh = normalMashItem.spoilage01 ?? 1;
  const legendaryFresh = legMashItem.spoilage01 ?? 1;
  assert.ok(normalFresh < 0.5, `Normal yuzu_mash on belt must decay (got ${normalFresh.toFixed(4)})`);
  assert.ok(legendaryFresh < 0.5, `Legendary yuzu_mash on belt must decay (got ${legendaryFresh.toFixed(4)})`);
  assert.ok(
    legendaryFresh > normalFresh,
    `Legendary yuzu_mash (${legendaryFresh.toFixed(4)}) must decay slower than normal (${normalFresh.toFixed(4)})`
  );

  assert.equal(chest.outputBuffer.iron_plate, 20, 'Non-spoilable chest item must remain intact');
  const chestFresh = engine.spoilageSystem.peekContainerSlotFreshness01(cKey, 'default');
  assert.ok(chestFresh < 0.5, `Spoilable chest item must decay (got ${chestFresh.toFixed(4)})`);
});

test('CapytorioSpoilageSystem: 8-slice idle sweep on large factories wakes immediately when a spoilable item appears and preserves exact elapsed time', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Build >64 non-spoilable machines so the 8-slice idle sweep engages at 60 Hz (dt < 0.049)
  const belts: Array<ReturnType<CapytorioFactoryEngine['placeMachine']>['machine']> = [];
  for (let i = 0; i < 80; i++) {
    const gx = (i % 16) * 2 - 16;
    const gz = Math.floor(i / 16) * 2 - 6;
    const placed = engine.placeMachine('transport_belt', gx, gz, 1).machine!;
    placed.beltItems.push({ item: 'iron_plate', lane: 0, progress: 0.25 });
    belts.push(placed);
  }

  // Step 24 idle 60 Hz ticks with zero spoilables
  for (let i = 0; i < 24; i++) {
    engine.step(1 / 60);
  }

  // Now inject a spoilable item onto the last belt (slice 7) and verify it wakes & decays cleanly
  const targetBelt = belts[belts.length - 1]!;
  targetBelt.beltItems.push({ item: 'yuzu_mash', lane: 1, progress: 0.5, spoilage01: 0.8 });

  // Step 120 60 Hz ticks (2.0s total) -> must detect the spoilable within <=8 ticks and decay consistently
  for (let i = 0; i < 120; i++) {
    engine.step(1 / 60);
  }

  const mash = targetBelt.beltItems.find((it) => it.item === 'yuzu_mash');
  assert.ok(mash, 'Injected spoilable item must remain on belt before full decay');
  const spoilDuration = getEffectiveSpoilDurationSec('yuzu_mash', 'normal');
  const expectedDecay = 2.0 / spoilDuration;
  const actualDecay = 0.8 - (mash.spoilage01 ?? 0.8);
  assert.ok(
    actualDecay > expectedDecay * 0.8 && actualDecay < expectedDecay * 1.25,
    `Spoilable decay over 2.0s at 60 Hz must match exact elapsed time (expected ~${expectedDecay.toFixed(4)}, got ${actualDecay.toFixed(4)})`
  );
});

test('PR 1.2: Stacked pup hatching hatches full stack across belts, slots, buffers, and bots with safe overflow cap (S-2, NEW-2)', () => {
  const sys = new CapytorioSpoilageSystem();
  let hatchCalls = 0;
  const onHatch = (): 'hatch_meadow_dog' => {
    hatchCalls++;
    return 'hatch_meadow_dog';
  };

  // 1. Belt stack of 3 sausage_pup
  const belt: {
    id: number;
    type: string;
    gx: number;
    gz: number;
    beltItems: Array<{ item: 'sausage_pup' | 'spoilage'; stackCount?: number; spoilage01?: number }>;
    inputBuffer: Record<string, number>;
    outputBuffer: Record<string, number>;
  } = {
    id: 1,
    type: 'belt',
    gx: 2,
    gz: 2,
    beltItems: [{ item: 'sausage_pup', stackCount: 3, spoilage01: 0.001 }],
    inputBuffer: {},
    outputBuffer: {},
  };

  // 2. Slot-tracked chest with 4 sausage_pup
  const chest = {
    id: 2,
    type: 'chest',
    variantItemId: 'iron_chest',
    gx: 4,
    gz: 2,
    inputBuffer: {},
    outputBuffer: { sausage_pup: 4 } as Record<string, number>,
  };
  sys.insertIntoContainerSlots(CapytorioSpoilageSystem.chestSlotKey(2, 'sausage_pup'), 'sausage_pup', 4, 0.001);

  // 3. Weighted buffer machine with 15 sausage_pup (exceeds per-event live cap of 12 -> 12 hatch, 3 become spoilage)
  const asm = {
    id: 3,
    type: 'assembler',
    variantItemId: 'assembling_machine_2',
    gx: 6,
    gz: 2,
    inputBuffer: { sausage_pup: 15 } as Record<string, number>,
    outputBuffer: {} as Record<string, number>,
  };
  sys.setContainerFreshness01('m:3:in:sausage_pup', 0.001);

  // 4. Logistic bot carrying 3 sausage_pup
  const botNet = {
    botState: new Uint8Array([2]),
    carryItem: ['sausage_pup' as string | null],
    carryCount: new Int32Array([3]),
    carryFreshness01: new Float32Array([0.001]),
    posX: new Float32Array([8]),
    posZ: new Float32Array([2]),
  };

  sys.step(10, [belt, chest, asm], {}, 0, 0, null, botNet, onHatch);

  assert.equal(belt.beltItems.length, 0, 'Hatched belt pup stack must be removed');
  assert.equal(chest.outputBuffer.sausage_pup ?? 0, 0, 'Hatched chest pup stack must be removed');
  assert.equal(asm.inputBuffer.sausage_pup ?? 0, 0, 'Expired weighted buffer pups must be removed');
  assert.equal(asm.inputBuffer.spoilage ?? 0, 3, 'Remainder above per-event hatch cap must convert to spoilage instead of vanishing');
  assert.equal(botNet.carryItem[0], null, 'Hatched bot pup stack must clear carryItem');
  assert.equal(botNet.carryCount[0], 0, 'Hatched bot pup stack must clear carryCount');
  assert.equal(hatchCalls, 3 + 4 + 12 + 3, 'onHatchEgg must fire for every hatched pup across belt, chest, buffer, and bot');
  assert.equal(sys.totalEggsHatched, 3 + 4 + 12 + 3, 'totalEggsHatched must credit all hatched pups');
});

test('PR 1.2: Inserter-held items spoil on both electric and burner inserters, and demolished otherFreshness keys prune cleanly (S-3, S-12)', () => {
  const sys = new CapytorioSpoilageSystem();
  let hatchCalls = 0;
  const onHatch = (): 'hatch_meadow_dog' => {
    hatchCalls++;
    return 'hatch_meadow_dog';
  };

  const electricInserter = {
    id: 10,
    type: 'inserter',
    variantItemId: 'fast_inserter',
    gx: 1,
    gz: 1,
    holdingItem: 'yuzu_mash' as string | null,
    inserterHeldCount: 2,
    holdingSpoilage01: 0.01,
    inserterPhase: 'carrying' as const,
    inputBuffer: {},
    outputBuffer: {},
  };
  const burnerInserter = {
    id: 11,
    type: 'inserter',
    variantItemId: 'burner_inserter',
    gx: 2,
    gz: 1,
    holdingItem: 'sausage_pup' as string | null,
    inserterHeldCount: 3,
    holdingSpoilage01: 0.001,
    inserterPhase: 'carrying' as 'carrying' | 'returning',
    inputBuffer: {},
    outputBuffer: {},
  };

  // Seed stale otherFreshness key for demolished chest id=999
  sys.setContainerFreshness01('c:999:yuzu_mash', 0.42);
  assert.ok(
    (sys.serialize()?.buckets ?? []).some(([k]) => k === 'c:999:yuzu_mash'),
    'Precondition: stale otherFreshness key is present before prune'
  );

  // Step enough seconds to expire both held items and trigger full-list machine pruning
  sys.step(10, [electricInserter, burnerInserter], {}, 0, 0, null, null, onHatch);

  assert.equal(
    electricInserter.holdingItem,
    'spoilage',
    'Stuck electric inserter must spoil held yuzu_mash into spoilage'
  );
  assert.equal(electricInserter.inserterHeldCount, 2, 'Spoiled held item preserves stack count');
  assert.equal(electricInserter.holdingSpoilage01, undefined);

  assert.equal(burnerInserter.holdingItem, null, 'Hatched pups in burner inserter hand must clear holdingItem');
  assert.equal(burnerInserter.inserterHeldCount, 0);
  assert.equal(burnerInserter.inserterPhase, 'returning', 'Empty inserter claw must transition to returning');
  assert.equal(hatchCalls, 3, 'All 3 held pups in burner inserter hand must hatch');

  // Verify stale demolished machine key was pruned from otherFreshness (S-12)
  assert.equal(
    (sys.serialize()?.buckets ?? []).some(([k]) => k === 'c:999:yuzu_mash'),
    false,
    'Demolished machine key in otherFreshness must be pruned and omitted from serialize()'
  );
});

test('PR 1.2: Downsizing a chest preserves item freshness on overflow refunded to player pocket (S-13)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  assert.equal(engine.placeMachine('steel_chest', 6, 0, 0).ok, true);
  const chest = engine.getMachineAt(6, 0)!;
  // Steel chest has 48 slots; Wooden chest has 16 slots. Put 17 stacks (17 * 50 = 850 yuzu_melon) at 0.25 freshness.
  const stackSize = 50;
  const totalQty = stackSize * 17;
  chest.outputBuffer.yuzu_melon = totalQty;
  engine.spoilageSystem.insertIntoContainerSlots(
    CapytorioSpoilageSystem.chestSlotKey(chest.id, 'yuzu_melon'),
    'yuzu_melon',
    totalQty,
    0.25
  );

  // Downsize steel_chest -> wooden_chest in-place
  assert.equal(engine.placeMachine('wooden_chest', 6, 0, 0).ok, true);
  assert.equal(engine.getPocketItemCount('yuzu_melon'), stackSize, 'Overflow stack must refund to pocket');
  const pocketFresh = engine.spoilageSystem.getPocketFreshness01('yuzu_melon');
  assert.ok(
    Math.abs(pocketFresh - 0.25) < 0.03,
    `Pocket overflow freshness must preserve chest freshness (~0.25), got ${pocketFresh.toFixed(4)}`
  );
});

