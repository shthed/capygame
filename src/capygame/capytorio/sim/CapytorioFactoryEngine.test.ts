import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  Capytorio3DRenderer,
  evalUndergroundBeltItemRampPose,
  populateCapytorioAltBadgeSpec,
} from '../render/CapytorioMeshBuilder';
import type { CapytorioAltBadgeSpec } from '../render/CapytorioAltIconRenderer';
import {
  resolveCapytorioCanvasPointerMode,
  resolveCapytorioClipboardPointerAction,
  sanitizeCapytorioStateShallow,
  shouldUseCanvasMouseDragMouselook,
} from '../CapytorioStateGuard';
import {
  computeCapytorioAmbientMix,
  selectCapytorioPlacementProfile,
} from '../../services/AudioService';
import {
  BELT_CURVE_INNER_ARC_M,
  BELT_CURVE_OUTER_ARC_M,
  CAPYTORIO_BELT_ITEMS_PER_LANE,
  CAPYTORIO_BELT_ITEM_SPACING_M,
  CAPYTORIO_BELT_MAX_ITEMS_PER_TILE,
  CapytorioFactoryEngine,
  DIR_DX,
  DIR_DZ,
  MAX_CAPYTORIO_BLUEPRINT_LIBRARY,
  MAX_CAPYTORIO_SPILLED_ITEMS,
  MAX_RECENT_CAPYTORIO_TOOLS,
  applyBeltItemSideGlideToPose,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  evalBeltItemLocalPose,
  getBeltCurveShape,
  getBeltLaneArcMeters,
  getBeltLaneCapacity,
  isCapytorioWaterTerrain,
  resolveCapytorioPlaceableSpec,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
  sampleCapytorioTerrainDetail,
  sampleCapytorioTreeAt,
  sanitizeCapytorioState,
  tileKey,
  worldToCapytorioGridX,
  worldToCapytorioGridZ,
} from './CapytorioFactoryEngine';
import {
  createSampleStarterMallBlueprint,
  decodeFactorioBlueprintString,
  encodeFactorioBlueprintBookString,
  encodeFactorioBlueprintString,
  getSampleStarterMallAbsoluteEntries,
} from '../core/CapytorioBlueprintCodec';
import {
  CAPYTORIO_BEACON_SPEC,
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FUEL_ENERGY_MJ,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_ITEM_SHAPES,
  CAPYTORIO_LANDING_PAD_STARTER_ITEMS,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_MODULE_EFFECTS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_RECIPES,
  CAPYTORIO_STARTER_POCKET_BUILDINGS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TECHS,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  TECH_BY_ID,
  canMachineCraftRecipe,
  CAPYTORIO_LUA_PACK_FILES,
  applyCapytorioLuaPackBundle,
  applyCapytorioLuaSources,
  doesBeaconCoverMachine,
  getCapytorioBurnerFuelDurationSec,
  getCapytorioLegacyGeneratorFuelDurationSec,
  readAllCanonicalLuaPacksFromNodeDisk,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  getCapytorioSmeltSpec,
  type CapytorioMachineType,
} from '../core/CapytorioData';
import { DEDICATED_CAPYTORIO_VARIANT_MODELS } from '../render/CapytorioVariantModels';
import { parseCapytorioLuaCatalog } from '../core/CapytorioLuaParser';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
  buildCapytorioPediaCatalog,
  getCapytorioPediaEntry,
  resolvePediaIdFromTileInspection,
} from '../core/CapytorioPedia';
import { CAPYGAME_TUTORIALS } from '../../engine/TutorialCatalog';
import {
  buildUnifiedInventory,
  filterCraftCatalog,
} from '../ui/CapytorioInventoryLogic';

test('Capytorio loads canonical recipe.lua and technology.lua directly with zero duplication', () => {
  assert.equal(CAPYTORIO_RECIPES.length, 335, `expected 335 live Factorio 2.1.26 recipes (317 explicit + 18 barrel), got ${CAPYTORIO_RECIPES.length}`);
  assert.equal(CAPYTORIO_TECHS.length, 275, `expected 275 Factorio 2.1.26 technologies, got ${CAPYTORIO_TECHS.length}`);
  assert.equal(Object.keys(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE).length, 112);
  assert.equal(RECIPE_BY_ID.get('iron_plate')?.station, 'furnace');
  assert.equal(RECIPE_BY_ID.get('metallurgic_science_pack')?.requiredTechId, 'metallurgic_science_pack');
  assert.equal(RECIPE_BY_ID.get('electromagnetic_science_pack')?.requiredTechId, 'electromagnetic_science_pack');
  assert.equal(RECIPE_BY_ID.get('metallurgic_science_pack')?.unlockedByDefault, false);
  assert.equal(RECIPE_BY_ID.get('rocket_part')?.requiredTechId, 'rocket_silo');
  assert.equal(TECH_BY_ID.get('rocket_part_productivity')?.repeatable, true);
  assert.equal(getCapytorioSmeltSpec('iron_ore')?.result, 'iron_plate');
});

test('Capytorio Lua parser supports Factorio 1.1 & 2.0 data:extend mods and procedural items', () => {
  const customRecipeLua = `
    --[[ External mod recipe overrides ]]
    local speed_mult = 2.0
    data:extend({
      {
        type = "recipe",
        name = "smelt_titanium",
        category = "smelting",
        energy_required = 1.5,
        ingredients = { {"yuzu_sap", 1} },
        result = "titanium-plate",
        result_count = 2
      },
      {
        type = "recipe",
        name = "quantum-science",
        category = "crafting",
        enabled = false,
        energy_required = speed_mult,
        ingredients = {
          { type = "item", name = "titanium-plate", amount = 1 },
          { type = "item", name = "iron-plate", amount = 1 }
        },
        results = {
          { type = "item", name = "quantum-science-pack", amount = 1 }
        }
      }
    })
  `;
  const customTechLua = `
    data:extend({
      {
        type = "technology",
        name = "quantum-age",
        capytorio_label = "Quantum Capy Age",
        prerequisites = {},
        effects = {
          { type = "unlock-recipe", recipe = "quantum-science" }
        },
        unit = {
          count = 2,
          ingredients = { { "quantum-science-pack", 1 } },
          time = 10
        }
      }
    })
  `;

  const parsed = parseCapytorioLuaCatalog(customRecipeLua, customTechLua);
  assert.equal(parsed.recipes.length, 2);
  assert.equal(parsed.techs.length, 1);
  assert.equal(parsed.recipes[0].result, 'titanium_plate');
  assert.equal(parsed.recipes[0].resultCount, 2);
  assert.equal(parsed.recipes[1].requiredTechId, 'quantum_age');
  assert.equal(parsed.items.quantum_science_pack.category, 'science');
  assert.deepEqual(parsed.techs[0].cost, { quantum_science_pack: 2 });

  // Live apply + test engine smelting with custom recipe.lua + restore canonical 10-pack catalog
  const origPacks = readAllCanonicalLuaPacksFromNodeDisk();
  if (!origPacks && !(typeof process !== 'undefined' && Boolean(process.versions?.node))) {
    return;
  }
  assert.ok(origPacks, 'Canonical 10 .lua packs must exist on disk');

  try {
    applyCapytorioLuaSources(customRecipeLua, customTechLua, 'custom_override');
    const engine = new CapytorioFactoryEngine();
    assert.equal(getCapytorioItemMeta('titanium_plate').category, 'plate');
    assert.equal(getCapytorioSmeltSpec('yuzu_sap')?.result, 'titanium_plate');

    assert.equal(engine.placeMachine('electric_furnace', 0, 0, 1).ok, true);
    engine.machines.get(tileKey(0, 0))!.inputBuffer.yuzu_sap = 1;
    for (let i = 0; i < 120; i++) engine.step(0.05);
    assert.equal(engine.machines.get(tileKey(0, 0))!.outputBuffer.titanium_plate, 2);
  } finally {
    applyCapytorioLuaPackBundle(origPacks, 'bundled');
  }
});

test('Capytorio spawns as a blank starter ore field with generous starter kit', () => {
  const engine = new CapytorioFactoryEngine();
  assert.equal(engine.machines.size, 0, 'arrives on an empty field to build from scratch');
  assert.equal(engine.getPocketItemCount('electric_mining_drill'), 4);
  assert.equal(engine.getPocketItemCount('transport_belt'), 24);
  assert.equal(engine.getPocketItemCount('inserter'), 8);
  assert.equal(engine.getPocketItemCount('electric_furnace'), 4);
  assert.equal(engine.getPocketItemCount('assembling_machine_1'), 2);
  assert.equal(engine.getPocketItemCount('steam_engine'), 2);
  assert.equal(engine.getPocketItemCount('lab'), 1);
  assert.equal(engine.getPocketItemCount('splitter'), 2);
  assert.equal(engine.getPocketItemCount('underground_belt'), 2);
  assert.equal(engine.getPocketItemCount('iron_chest'), 2);
  assert.equal(engine.getLandingPadItemCount('electric_furnace'), 16);
  assert.equal(engine.getLandingPadItemCount('iron_plate'), 420);
  assert.equal(engine.getLandingPadItemCount('copper_plate'), 140);
  assert.equal(engine.getLandingPadItemCount('iron_gear_wheel'), 200);
  assert.equal(engine.getLandingPadItemCount('electronic_circuit'), 140);
  assert.equal(engine.getLandingPadItemCount('stone'), 40);
  assert.equal(engine.getLandingPadItemCount('coal'), 20);
  assert.equal(engine.powerSupplyMw, 40);

  // Center landing tile is clean build ground; genuine factorio-mapgen Capys World spawns all 4 starter resources around origin
  assert.equal(sampleCapytorioBaseResource(0, 0), null);
  const starterFound = new Set<string>();
  for (let gx = -128; gx <= 128; gx += 2) {
    for (let gz = -128; gz <= 128; gz += 2) {
      const res = sampleCapytorioBaseResource(gx, gz);
      if (res) starterFound.add(res.resource);
    }
  }
  for (const r of ['iron_ore', 'copper_ore', 'coal', 'stone']) {
    assert.equal(starterFound.has(r), true, `Capys World starting area must include ${r}`);
  }
});

test('Capytorio provides infinite unbounded procedural ore chunks far from origin', () => {
  let foundFarChunkOre = false;
  for (let gx = 160; gx <= 480; gx += 2) {
    for (let gz = -240; gz <= 240; gz += 2) {
      const sample = sampleCapytorioBaseResource(gx, gz);
      if (sample) {
        foundFarChunkOre = true;
        assert.ok(sample.initialAmount >= 1);
        break;
      }
    }
    if (foundFarChunkOre) break;
  }
  assert.equal(foundFarChunkOre, true, 'far away Capys World chunks should contain procedural ore seams');

  const engine = new CapytorioFactoryEngine();
  // Locate a dry land tile far across the far hemisphere (avoiding procedural oceans/lakes/rivers)
  let farDryGx = 250;
  let farDryGz = -180;
  let foundFarDry = false;
  for (let gx = 240; gx <= 290 && !foundFarDry; gx++) {
    for (let gz = -200; gz <= -150 && !foundFarDry; gz++) {
      if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) {
        farDryGx = gx;
        farDryGz = gz;
        foundFarDry = true;
      }
    }
  }
  assert.equal(foundFarDry, true, 'far hemisphere should contain buildable dry continents');
  // Verify machines can be placed arbitrarily far across the far hemisphere without clamping
  const beltFar = engine.placeMachine('belt', farDryGx, farDryGz, 1);
  assert.equal(beltFar.ok, true);
  assert.equal(worldToCapytorioGridX(capytorioGridToWorldX(250)), 250);
  assert.equal(worldToCapytorioGridZ(capytorioGridToWorldZ(-180)), -180);
  assert.equal(capytorioGridToWorldX(0), CAPYTORIO_WORLD_ORIGIN_X);
  assert.equal(capytorioGridToWorldZ(0), CAPYTORIO_WORLD_ORIGIN_Z);
});

test('Capytorio hand-mining, full Drill -> Belt -> Furnace -> Chest automation, and 100% demolish refund', () => {
  const engine = new CapytorioFactoryEngine();
  // Locate an authentic factorio-mapgen starter iron_ore tile with dry buildable space to the East
  let oreGx = 0;
  let oreGz = 0;
  let foundIron = false;
  for (let gx = -48; gx <= 48 && !foundIron; gx++) {
    for (let gz = -48; gz <= 48 && !foundIron; gz++) {
      if (engine.getResourceAt(gx, gz)?.resource !== 'iron_ore') continue;
      let clearEast = true;
      for (let ex = gx - 1; ex <= gx + 9 && clearEast; ex++) {
        for (let ez = gz - 4; ez <= gz + 3 && clearEast; ez++) {
          if (isCapytorioWaterTerrain(sampleCapytorioTerrain(ex, ez))) clearEast = false;
        }
      }
      if (clearEast) {
        oreGx = gx;
        oreGz = gz;
        foundIron = true;
      }
    }
  }
  assert.equal(foundIron, true, 'Found starter iron_ore tile on Capys World');
  assert.equal(engine.getResourceAt(oreGx, oreGz)?.resource, 'iron_ore');

  const mined = engine.handMineAt(oreGx, oreGz, 3);
  assert.equal(mined, 'iron_ore');
  assert.equal(engine.getPocketItemCount('iron_ore'), 3);

  // Drill on non-ore tile fails gracefully with helpful message
  const badDrill = engine.placeMachine('electric_mining_drill', 0, 0, 1);
  assert.equal(badDrill.ok, false);

  // Build 3x3 Electric mining drill centered on (oreGx, oreGz) facing East (+X) -> ejects at (dGx+3, dGz+1)
  // -> Belt -> Belt -> 3x3 Electric furnace (dGx+5, dGz) -> Iron chest (dGx+8, dGz+1)
  const dGx = oreGx - 1;
  const dGz = oreGz - 1;
  const belt1Gx = dGx + 3;
  const belt1Gz = dGz + 1;
  const chestGx = dGx + 8;
  const chestGz = dGz + 1;
  assert.equal(engine.placeMachine('electric_mining_drill', dGx, dGz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', belt1Gx, belt1Gz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', dGx + 4, dGz + 1, 1).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', dGx + 5, dGz, 1).ok, true);
  assert.equal(engine.placeMachine('iron_chest', chestGx, chestGz, 1).ok, true);
  assert.equal(engine.placeMachine('steam_engine', dGx + 5, dGz - 3, 1).ok, true);

  // Clicking an existing belt rotates it instead of erroring
  const rotateRes = engine.placeMachine('transport_belt', belt1Gx, belt1Gz, 1);
  assert.equal(rotateRes.ok, true);
  assert.equal(rotateRes.machine?.dir, 2);
  // Rotate 3 more times back to East (1)
  engine.rotateMachineAt(belt1Gx, belt1Gz);
  engine.rotateMachineAt(belt1Gx, belt1Gz);
  engine.rotateMachineAt(belt1Gx, belt1Gz);
  assert.equal(engine.machines.get(tileKey(belt1Gx, belt1Gz))?.dir, 1);

  // Simulate 16 seconds of factory execution
  for (let i = 0; i < 320; i++) {
    engine.step(0.05);
  }

  const chest = engine.machines.get(tileKey(chestGx, chestGz));
  assert.ok(chest, 'chest exists');
  assert.ok((chest.outputBuffer.iron_plate ?? 0) >= 1, 'smelted iron plates arrived in chest');
  assert.ok(engine.getTotalProduced() >= 2);
  assert.ok(engine.getScore() > 50);

  // Auto-collect nearby chest empties plates into pocket
  const collected = engine.collectFromNearbyChestsAndOutputs(
    chestGx * CAPYTORIO_TILE_SIZE,
    chestGz * CAPYTORIO_TILE_SIZE
  );
  assert.ok(collected >= 1);
  assert.ok(engine.getPocketItemCount('iron_plate') >= 1);

  // Demolish returns the Electric furnace to pocket cleanly (works from any sub-tile!)
  const prevFurnaces = engine.getPocketItemCount('electric_furnace');
  assert.equal(engine.demolishAt(dGx + 6, dGz + 1), 'furnace');
  assert.equal(engine.getPocketItemCount('electric_furnace'), prevFurnaces + 1);
});

test('Capytorio Splitters, Underground belts, Inserters, Labs & Tech Unlock', () => {
  const engine = new CapytorioFactoryEngine();
  const completedTechs: string[] = [];

  // Test 2x1 (1x2 East-facing) Splitter dual-lane round-robin & Underground belt jump across 3 tiles
  assert.equal(engine.placeMachine('transport_belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 4, 0, 1).ok, true);
  assert.equal(engine.placeMachine('splitter', 5, 0, 1).ok, true);
  assert.equal(engine.placeMachine('iron_chest', 6, 0, 1).ok, true);
  assert.equal(engine.placeMachine('iron_chest', 6, 1, 1).ok, true);

  // Seed 6 copper ores onto belt (0,0) and step across entry tunnel -> exit tunnel -> splitter -> chests
  for (let n = 0; n < 6; n++) {
    const startBelt = engine.machines.get(tileKey(0, 0))!;
    startBelt.beltItems.push({ item: 'copper_ore', progress: 0.99 });
    engine.wakeMachine(startBelt);
    for (let s = 0; s < 45; s++) {
      engine.step(0.05);
    }
  }
  const cLeft = engine.machines.get(tileKey(6, 0))!.outputBuffer.copper_ore ?? 0;
  const cRight = engine.machines.get(tileKey(6, 1))!.outputBuffer.copper_ore ?? 0;
  assert.equal(cLeft + cRight, 6, 'all items jumped underground belt and split evenly across 2x1 outputs');
  assert.equal(cLeft, 3, 'left output lane gets 3 items');
  assert.equal(cRight, 3, 'right output lane gets 3 items');

  // Power with 3x5 Steam engine + Coal so 3x3 Assembling machine + Inserter + 3x3 Lab run at full efficiency
  assert.equal(engine.placeMachine('steam_engine', -7, 3, 0).ok, true);
  engine.machines.get(tileKey(-7, 3))!.inputBuffer.coal = 4;

  // Test 3x3 Assembling machine (-3,3..-1,5) -> Inserter (0,4) -> 3x3 Lab (1,3..3,5) -> Automation completion
  assert.equal(engine.placeMachine('assembling_machine_1', -3, 3, 1, 'automation_science_pack').ok, true);
  const asm = engine.machines.get(tileKey(-3, 3))!;
  asm.inputBuffer.copper_plate = 8;
  asm.inputBuffer.iron_gear_wheel = 8;

  // Inserter picking from Assembler sub-tile (-1,4) into Lab sub-tile (1,4)
  assert.equal(engine.placeMachine('inserter', 0, 4, 1).ok, true);
  assert.equal(engine.placeMachine('lab', 1, 3, 1).ok, true);

  const callbacks = {
    onTechCompleted: (techId: string) => {
      completedTechs.push(techId);
    },
  };

  for (let s = 0; s < 500; s++) {
    engine.step(0.05, callbacks);
  }

  assert.ok(engine.powerSupplyMw >= 6.0, 'steam engine boosts supply to 6 MW');
  assert.equal(completedTechs.includes('automation'), true);
  assert.equal(engine.isRecipeUnlocked('long_handed_inserter'), true);

  // Serialization & Hydration round trip
  const json = JSON.parse(JSON.stringify(engine.serialize()));
  const sanitized = sanitizeCapytorioState(json);
  assert.ok(sanitized);
  const restored = new CapytorioFactoryEngine(sanitized);
  assert.equal(restored.machines.size, engine.machines.size);
  assert.equal(restored.isRecipeUnlocked('long_handed_inserter'), true);
});

test('Capytorio belt momentum pushes hero vector without allocation', () => {
  const engine = new CapytorioFactoryEngine();
  engine.placeMachine('transport_belt', 2, -1, 0); // North (-Z)
  const out: [number, number] = [0, 0];
  const onBelt = engine.getBeltMomentumAtLocalPos(2 * CAPYTORIO_TILE_SIZE, -1 * CAPYTORIO_TILE_SIZE, out);
  assert.equal(onBelt, true);
  assert.equal(out[0], 0);
  assert.ok(out[1] < -1.0, 'North belt pushes in -Z direction');
});

test('Capytorio drag belt-painting aligns corners, pipette samples recipes, manual fuel boosts generator 0.9MW & rocket launches', () => {
  const engine = new CapytorioFactoryEngine();

  // 1. Drag-place L-shaped belt line: (0,0) -> (1,0) -> (2,0) -> (2,1)
  const d0 = engine.placeMachineDuringDrag('transport_belt', 0, 0, null, null, false);
  assert.equal(d0.ok, true);
  const d1 = engine.placeMachineDuringDrag('transport_belt', 1, 0, 0, 0, true);
  assert.equal(d1.ok, true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.dir, 1, 'origin belt turns East toward (1,0)');
  assert.equal(engine.machines.get(tileKey(1, 0))?.dir, 1, 'second belt faces East');
  // Attempting drag onto occupied tile skips cleanly without rotating existing belt
  const dup = engine.placeMachineDuringDrag('transport_belt', 1, 0, 0, 0, false);
  assert.equal(dup.ok, false);
  assert.equal(engine.machines.get(tileKey(1, 0))?.dir, 1, 'occupied belt dir stays intact');
  // Turn South from (2,0) -> (2,1)
  const d2 = engine.placeMachineDuringDrag('transport_belt', 2, 0, 1, 0, true);
  assert.equal(d2.ok, true);
  const d3 = engine.placeMachineDuringDrag('transport_belt', 2, 1, 2, 0, true);
  assert.equal(d3.ok, true);
  assert.equal(engine.machines.get(tileKey(2, 0))?.dir, 2, 'corner tile automatically points South');
  assert.equal(engine.machines.get(tileKey(2, 1))?.dir, 2, 'end tile faces South');

  // 2. Landing Pad at (0, 0) provides 40.0 MW base power & holds starter materials; placing a
  // Steam engine adds +0.25 MW idle and surges to Factorio 0.9 MW when fueled with Coal from the pad.
  assert.equal(engine.placeMachine('steam_engine', 4, 0, 0).ok, true);
  assert.equal(engine.powerSupplyMw, 40.25);
  assert.ok(engine.takeLandingPadItemsToPocket() > 0, 'Starter supplies live in Landing Pad chest');
  const coalLoaded = engine.insertPocketFuelToGenerator(4, 0, 5);
  assert.equal(coalLoaded, 5);
  assert.equal(engine.powerSupplyMw, 40.9);
  assert.ok((engine.machines.get(tileKey(4, 0))?.fuelTimer ?? 0) > 0);

  // 3. Place 3x3 Assembling machine at (8, 0) with 'copper_cable', test Smart Pipette [Q], manual Load Inputs [F], & Take Outputs
  assert.equal(engine.placeMachine('assembling_machine_1', 8, 0, 2, 'copper_cable').ok, true);
  engine.selectedTool = 'mine';
  const pick = engine.pipetteAt(9, 1); // Sub-tile inside 3x3 assembler!
  assert.equal(pick.picked, true);
  assert.equal(pick.tool, 'assembling_machine_1');
  assert.equal(engine.selectedRecipeId, 'copper_cable');

  const emptyPick = engine.pipetteAt(99, 99);
  assert.equal(emptyPick.picked, false);
  assert.equal(engine.selectedTool, 'mine');

  const movedIn = engine.insertPocketInputsForMachine(8, 0, 2);
  assert.equal(movedIn, 2);
  for (let i = 0; i < 60; i++) engine.step(0.05);
  const takenOut = engine.takeMachineOutputsToPocket(8, 0);
  assert.ok(takenOut >= 2);
  assert.ok(engine.getPocketItemCount('copper_cable') >= 2);

  // 4. Milestones progress automatically & Manual Rocket Launch grants +15% productivity
  const milestones = engine.evaluateMilestones();
  const beltMs = milestones.find((ms) => ms.id === 'lay_belts');
  assert.equal(beltMs?.completed, true);

  engine.addPocketItem('rocket_part', 1);
  const launchRes = engine.launchRocketManual();
  assert.equal(launchRes.ok, true);
  assert.equal(launchRes.rocketLaunches, 1);
  assert.equal(engine.getPocketItemCount('rocket_part'), 0);
  assert.ok(engine.getProductivityBonusFraction() >= 0.15);

  const rehydrated = new CapytorioFactoryEngine(engine.serialize());
  assert.equal(rehydrated.getRocketLaunches(), 1);
  assert.equal(
    rehydrated.evaluateMilestones().find((ms) => ms.id === 'launch_rocket')?.completed,
    true
  );
});

test('Capytorio grove trees yield Wood (+ bonus Fresh orange), fuel Steam engines, and milestone/tech callbacks grant zero CapyCoins', () => {
  const engine = new CapytorioFactoryEngine();

  // Locate a deterministic factorio-mapgen tree around the Capys World starting area
  let treeGx = 0;
  let treeGz = 0;
  let found = false;
  for (let gx = -80; gx <= 80 && !found; gx++) {
    for (let gz = -80; gz <= 80 && !found; gz++) {
      if (sampleCapytorioTreeAt(gx, gz)) {
        treeGx = gx;
        treeGz = gz;
        found = true;
      }
    }
  }
  assert.equal(found, true, 'expected deterministic Capys World trees');
  assert.equal(engine.hasTreeAt(treeGx, treeGz), true);
  assert.equal(engine.getPocketItemCount('wood'), 0);
  assert.equal(engine.getPocketItemCount('orange'), 0);

  // Hand-mining tree awards +3 Wood, keeps the tree object as a rolling fallen tree, and drops collectible Fresh oranges
  const mined = engine.handMineAt(treeGx, treeGz, 2);
  assert.equal(mined, 'wood');
  assert.equal(engine.getPocketItemCount('wood'), 3);
  assert.equal(engine.hasTreeAt(treeGx, treeGz), false);
  assert.equal(engine.fallenTrees.length, 1, 'Chopped tree must persist as a rolling fallen tree object');
  assert.ok(engine.getFallenOrangeCount() >= 1, 'Chopping a tree must drop collectible Fresh oranges onto the ground');
  // Collect the fallen orange into pocket so steam engine fuel test below runs with wood + orange
  engine.collectAllChestsAndOutputs();
  assert.ok(engine.getPocketItemCount('orange') >= 1, 'Collected fallen orange enters pocket');
  const collectedOranges = engine.getPocketItemCount('orange');

  // Fuel Steam engine cleanly: 20 coal occupies the single shared fuel slot without mixing wood/orange,
  // and clearing the slot lets wood load cleanly.
  assert.ok(engine.takeLandingPadItemsToPocket('coal') >= 20);
  assert.equal(engine.placeMachine('steam_engine', 4, 0, 1).ok, true);
  const loadedFuel = engine.insertPocketFuelToGenerator(4, 0, 30);
  assert.equal(loadedFuel, 20, `expected 20 coal to fill the 1-slot Steam engine without mixing wood/orange, got ${loadedFuel}`);
  assert.equal(engine.getPocketItemCount('wood'), 3, 'wood remains in pocket while coal occupies slot 1');
  assert.equal(engine.getPocketItemCount('orange'), collectedOranges, 'orange remains in pocket while coal occupies slot 1');
  const steamGen = engine.getMachineAt(4, 0)!;
  delete steamGen.inputBuffer.coal;
  assert.equal(engine.insertPocketFuelToGenerator(4, 0, 10), 3, 'wood loads cleanly once the single fuel slot is empty');
  assert.equal(engine.getPocketItemCount('wood'), 0);
  delete steamGen.inputBuffer.wood;
  assert.equal(engine.insertPocketFuelToGenerator(4, 0, 10), collectedOranges, 'orange loads cleanly once the single fuel slot is empty');
  assert.equal(engine.getPocketItemCount('orange'), 0);

  // Place a drill on a real starter iron tile & test tree auto-harvest on building placement
  let drillPlaced = false;
  for (let gx = -48; gx <= 48 && !drillPlaced; gx++) {
    for (let gz = -48; gz <= 48 && !drillPlaced; gz++) {
      if (engine.getResourceAt(gx, gz)?.resource === 'iron_ore') {
        if (engine.placeMachine('electric_mining_drill', gx, gz, 1).ok) drillPlaced = true;
      }
    }
  }
  assert.equal(drillPlaced, true, 'Placed drill on Capys World iron_ore');
  let treeGx2 = 0;
  let treeGz2 = 0;
  let found2 = false;
  for (let gx = -80; gx <= 80 && !found2; gx++) {
    for (let gz = -80; gz <= 80 && !found2; gz++) {
      if ((gx !== treeGx || gz !== treeGz) && sampleCapytorioTreeAt(gx, gz)) {
        treeGx2 = gx;
        treeGz2 = gz;
        found2 = true;
      }
    }
  }
  assert.equal(found2, true);
  const fallenBeforeBelt = engine.fallenTrees.length;
  assert.equal(engine.placeMachine('transport_belt', treeGx2, treeGz2, 1).ok, true);
  assert.equal(engine.hasTreeAt(treeGx2, treeGz2), false);
  assert.equal(engine.getPocketItemCount('wood'), 3);
  assert.equal(engine.fallenTrees.length, fallenBeforeBelt + 1, 'Tree cleared by building becomes rolling fallen tree');
  assert.ok(engine.getFallenOrangeCount() >= 1, 'Cleared tree drops collectible orange onto ground');

  const milestoneCoins: number[] = [];
  engine.evaluateMilestones({
    onMilestoneCompleted: (_id, _label, rewardCoins) => {
      milestoneCoins.push(rewardCoins);
    },
  });
  assert.ok(milestoneCoins.length >= 2, `expected at least 2 milestones completed, got ${milestoneCoins.length}`);
  assert.ok(
    milestoneCoins.every((c) => c === 0),
    `expected zero CapyCoins in Capytorio milestone callbacks, got ${JSON.stringify(milestoneCoins)}`
  );
});

test('Capytorio supports 10-slot Recent-Items Quickbar & Factorio placeable entities with 100% demolish refund', () => {
  const engine = new CapytorioFactoryEngine();
  assert.equal(engine.getRecentTools().length, MAX_RECENT_CAPYTORIO_TOOLS);
  assert.equal(MAX_RECENT_CAPYTORIO_TOOLS, 10);

  // Resolve expanded Factorio entities
  const fastBeltSpec = resolveCapytorioPlaceableSpec('fast_transport_belt');
  assert.ok(fastBeltSpec);
  assert.equal(fastBeltSpec.baseType, 'belt');
  assert.equal(fastBeltSpec.tierMult, 2.0);

  // Add raw items & place fast_transport_belt
  engine.addPocketItem('iron_plate', 20);
  engine.addPocketItem('iron_gear_wheel', 20);
  // Equip directly after adding item to pocket
  engine.addPocketItem('fast_transport_belt', 2);
  assert.equal(engine.equipPlaceableTool('fast_transport_belt', true), true);
  assert.equal(engine.getRecentTools()[0], 'fast_transport_belt');
  assert.equal(engine.getRecentTools().length, 10);

  const placedFast = engine.placeMachine('fast_transport_belt', 1, 0, 1);
  assert.equal(placedFast.ok, true);
  assert.equal(placedFast.machine?.variantItemId, 'fast_transport_belt');
  assert.equal(placedFast.machine?.tierMult, 2.0);
  assert.equal(engine.getPocketItemCount('fast_transport_belt'), 1);

  // Demolish refunds exact variant item to pocket
  assert.equal(engine.demolishAt(1, 0), 'belt');
  assert.equal(engine.getPocketItemCount('fast_transport_belt'), 2);

  // Serialization preserves recentTools & variantItemId
  assert.equal(engine.placeMachine('fast_transport_belt', 2, 0, 1).ok, true);
  const roundTrip = new CapytorioFactoryEngine(engine.serialize());
  assert.equal(roundTrip.getRecentTools().length, 10);
  assert.equal(roundTrip.getRecentTools()[0], 'fast_transport_belt');
  assert.equal(roundTrip.machines.get(tileKey(2, 0))?.variantItemId, 'fast_transport_belt');
});

test('Capytorio pocket crafting shared building IDs (inserter/splitter/lab) credits unified pocketItems quickbar count', () => {
  const engine = new CapytorioFactoryEngine();
  const prevInserters = engine.getPlaceableToolCount('inserter');
  assert.equal(prevInserters, 8);
  engine.takeLandingPadItemsToPocket();
  assert.equal(engine.pocketCraftRecipe('inserter', 1), true);
  assert.equal(engine.getPocketItemCount('inserter'), prevInserters + 1);
  assert.equal(engine.getPlaceableToolCount('inserter'), prevInserters + 1);
  assert.equal(engine.getRecentTools()[0], 'inserter');
});

test('Capytorio dual-lane belts side-load left/right lanes independently and preserve lanes across flow & save/load', () => {
  const engine = new CapytorioFactoryEngine();

  // Main belt line heading East (+X): (0,0) -> (1,0) -> (2,0)
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 2, 0, 1).ok, true);

  // Side-feeding belts into (1,0):
  // For East (dir=1, +X), North (1,-1) is LEFT side -> feeds lane 0; South (1,1) is RIGHT side -> feeds lane 1
  assert.equal(engine.placeMachine('belt', 1, -1, 2).ok, true); // Facing South (+Z) into (1,0)
  assert.equal(engine.placeMachine('belt', 1, 1, 0).ok, true);  // Facing North (-Z) into (1,0)

  const leftFeeder = engine.machines.get(tileKey(1, -1))!;
  const rightFeeder = engine.machines.get(tileKey(1, 1))!;
  leftFeeder.beltItems.push({ item: 'iron_ore', progress: 0.99, lane: 0 });
  rightFeeder.beltItems.push({ item: 'coal', progress: 0.99, lane: 0 });

  for (let i = 0; i < 2; i++) {
    engine.step(0.05);
  }

  const midBelt = engine.machines.get(tileKey(1, 0))!;
  const leftLaneItem = midBelt.beltItems.find((b) => b.item === 'iron_ore');
  const rightLaneItem = midBelt.beltItems.find((b) => b.item === 'coal');
  assert.equal(leftLaneItem?.lane, 0, 'North side-feeder enters left lane (0)');
  assert.equal(rightLaneItem?.lane, 1, 'South side-feeder enters right lane (1)');

  // Verify 4-item capacity (2 per lane) and lane preservation flowing downstream to (2,0)
  for (let i = 0; i < 24; i++) {
    engine.step(0.05);
  }
  const endBelt = engine.machines.get(tileKey(2, 0))!;
  assert.equal(endBelt.beltItems.find((b) => b.item === 'iron_ore')?.lane, 0);
  assert.equal(endBelt.beltItems.find((b) => b.item === 'coal')?.lane, 1);

  // Fill remaining slots on (2,0) up to 4 items total (2 left + 2 right) via serialize/hydrate round-trip
  endBelt.beltItems = [
    { item: 'iron_ore', progress: 0.9, lane: 0 },
    { item: 'iron_plate', progress: 0.4, lane: 0 },
    { item: 'coal', progress: 0.85, lane: 1 },
    { item: 'copper_plate', progress: 0.35, lane: 1 },
  ];
  const roundTrip = new CapytorioFactoryEngine(engine.serialize());
  const restoredEnd = roundTrip.machines.get(tileKey(2, 0))!;
  assert.equal(restoredEnd.beltItems.length, 4);
  assert.equal(restoredEnd.beltItems.filter((b) => b.lane === 0).length, 2);
  assert.equal(restoredEnd.beltItems.filter((b) => b.lane === 1).length, 2);
});

test('Capytorio assigns distinct 3D shape archetypes and contrasting colors across key item classes', () => {
  const shapes = new Map<string, string>();
  const colors = new Map<string, number>();
  const sampleIds = [
    'iron_ore',
    'coal',
    'wood',
    'iron_plate',
    'copper_plate',
    'iron_gear_wheel',
    'copper_cable',
    'electronic_circuit',
    'advanced_circuit',
    'automation_science_pack',
    'logistic_science_pack',
    'orange',
    'assembling_machine_1',
    'transport_belt',
    'underground_belt',
    'splitter',
    'inserter',
  ];

  for (const id of sampleIds) {
    const meta = getCapytorioItemMeta(id);
    shapes.set(id, meta.shape ?? 'crate');
    colors.set(id, meta.colorHex);
  }

  assert.equal(shapes.get('iron_ore'), 'ore');
  assert.equal(shapes.get('wood'), 'wood_log');
  assert.equal(shapes.get('iron_plate'), 'plate');
  assert.equal(shapes.get('iron_gear_wheel'), 'gear');
  assert.equal(shapes.get('copper_cable'), 'coil');
  assert.equal(shapes.get('electronic_circuit'), 'circuit');
  assert.equal(shapes.get('automation_science_pack'), 'science');
  assert.equal(shapes.get('orange'), 'fruit');
  assert.equal(shapes.get('assembling_machine_1'), 'assembler_item');
  assert.equal(shapes.get('transport_belt'), 'belt_item');
  assert.equal(shapes.get('underground_belt'), 'underground_item');
  assert.equal(shapes.get('splitter'), 'splitter_item');
  assert.equal(shapes.get('inserter'), 'inserter_item');

  // Ensure visually distinct colors for commonly mixed items
  assert.notEqual(colors.get('iron_ore'), colors.get('coal'));
  assert.notEqual(colors.get('iron_plate'), colors.get('copper_plate'));
  assert.notEqual(colors.get('electronic_circuit'), colors.get('advanced_circuit'));
  assert.notEqual(colors.get('automation_science_pack'), colors.get('logistic_science_pack'));
});

test('Factorio belt 90-degree corner curving, dynamic T-merge un-curving, and concentric arc lane conservation', () => {
  const engine = new CapytorioFactoryEngine();

  // South feeder at (0, -1) dir=2 (+Z) feeding corner (0, 0) dir=1 (East +X) -> curve_from_left
  assert.equal(engine.placeMachine('belt', 0, -1, 2).ok, true);
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 0, 1).ok, true);

  const corner = engine.machines.get(tileKey(0, 0))!;
  assert.equal(getBeltCurveShape(engine.machines, corner), 'curve_from_left');

  // Verify concentric inner/outer arc pose continuity at entry (progress=0) and exit (progress=1)
  const poseOut: [number, number, number] = [0, 0, 0];
  evalBeltItemLocalPose('curve_from_left', 0, 0.0, poseOut);
  assert.ok(Math.abs(poseOut[0] - (-CAPYTORIO_TILE_SIZE * 0.5)) < 1e-4, 'Left-side entry sits at -X edge');
  evalBeltItemLocalPose('curve_from_left', 0, 1.0, poseOut);
  assert.ok(Math.abs(poseOut[1] - (-CAPYTORIO_TILE_SIZE * 0.5)) < 1e-4, 'Exit sits at -Z (local forward)');
  assert.ok(Math.abs(poseOut[0] - (-0.49)) < 1e-4, 'Lane 0 exits at -0.49m');

  // Feed items on both lanes through the curve and assert identical lane conservation + 1:1 beltScrollPhase
  const feeder = engine.machines.get(tileKey(0, -1))!;
  feeder.beltItems.push({ item: 'iron_ore', progress: 0.99, lane: 0 });
  feeder.beltItems.push({ item: 'copper_ore', progress: 0.99, lane: 1 });
  const prevPhase = engine.beltScrollPhase;
  assert.ok(Math.abs(getBeltLaneArcMeters('curve_from_left', 0) - BELT_CURVE_INNER_ARC_M) < 1e-4);
  assert.ok(Math.abs(getBeltLaneArcMeters('curve_from_left', 1) - BELT_CURVE_OUTER_ARC_M) < 1e-4);
  assert.ok(getBeltLaneArcMeters('curve_from_left', 1) > BELT_CURVE_INNER_ARC_M);

  for (let i = 0; i < 36; i++) {
    engine.step(0.05);
  }
  assert.ok(engine.beltScrollPhase > prevPhase + 0.5);
  const downstream = engine.machines.get(tileKey(1, 0))!;
  assert.equal(downstream.beltItems.find((b) => b.item === 'iron_ore')?.lane, 0);
  assert.equal(downstream.beltItems.find((b) => b.item === 'copper_ore')?.lane, 1);

  // Adding a straight rear feeder at (-1, 0) dir=1 un-curves (0, 0) into a straight T-merge
  assert.equal(engine.placeMachine('belt', -1, 0, 1).ok, true);
  assert.equal(getBeltCurveShape(engine.machines, corner), 'straight');

  // Demolishing the rear feeder restores the 90-degree corner dynamically
  assert.equal(engine.demolishAt(-1, 0), 'belt');
  assert.equal(getBeltCurveShape(engine.machines, corner), 'curve_from_left');

  // Adding an opposite right-side feeder (0, 1) dir=0 (North) also keeps it a straight T-junction
  assert.equal(engine.placeMachine('belt', 0, 1, 0).ok, true);
  assert.equal(getBeltCurveShape(engine.machines, corner), 'straight');

  // Demolishing left feeder (0, -1) leaves only right feeder -> curve_from_right
  assert.equal(engine.demolishAt(0, -1), 'belt');
  assert.equal(getBeltCurveShape(engine.machines, corner), 'curve_from_right');
});

test('Capytorio inserters track exact lane coordinates with 4-phase object permanence (no belt item pop)', () => {
  const engine = new CapytorioFactoryEngine();

  // Vertical belt at (0, 1) going North (-Z), inserter at (0, 0) facing North (-Z, picks from South +Z -> drops North -Z),
  // perpendicular destination belt at (0, -1) going East (+X, dir=1).
  assert.equal(engine.placeMachine('belt', 0, 1, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', 0, 0, 0).ok, true);
  assert.equal(engine.placeMachine('belt', 0, -1, 1).ok, true);

  const srcBelt = engine.machines.get(tileKey(0, 1))!;
  const inserter = engine.machines.get(tileKey(0, 0))!;
  const dstBelt = engine.machines.get(tileKey(0, -1))!;
  srcBelt.beltItems.push({ item: 'iron_plate', progress: 0.48, lane: 1 });

  // Step 1: inserter locks onto target belt item UID and reaches out WITHOUT removing it yet
  engine.step(0.05);
  assert.equal(inserter.inserterPhase, 'reaching');
  assert.equal(inserter.holdingItem, null);
  assert.equal(srcBelt.beltItems.length, 1, 'Item remains on belt while inserter reaches toward it');
  assert.ok((inserter.armExtend ?? 0) > 0 && (inserter.armExtend ?? 0) < 1);
  assert.equal(inserter.pickupLane, 1);

  // Advance until physical contact lifts the item off the belt cleanly into holdingItem
  let lifted = false;
  for (let i = 0; i < 15; i++) {
    engine.step(0.05);
    if (String(inserter.inserterPhase) === 'carrying' && inserter.holdingItem === 'iron_plate') {
      lifted = true;
      break;
    }
  }
  assert.equal(lifted, true);
  assert.equal(srcBelt.beltItems.length, 0, 'Item leaves belt only at physical claw grab contact');

  // Advance until inserter drops onto perpendicular belt far lane (East belt approached from South drops onto lane 0 = North/Left)
  let releasedToReturn = false;
  for (let i = 0; i < 20; i++) {
    engine.step(0.05);
    if (String(inserter.inserterPhase) === 'returning') {
      releasedToReturn = true;
      break;
    }
  }
  assert.equal(releasedToReturn, true);
  assert.equal(inserter.holdingItem, null);
  assert.equal(dstBelt.beltItems.length, 1);
  assert.equal(dstBelt.beltItems[0].lane, 0, 'Factorio perpendicular inserter drop places onto far lane');
  engine.step(0.05);
  assert.ok(inserter.armSwing > 0 && inserter.armSwing < 1, 'Arm swings smoothly back instead of snapping');

  // Settles back cleanly into idle_pickup
  for (let i = 0; i < 24; i++) {
    engine.step(0.05);
  }
  assert.equal(inserter.inserterPhase, 'idle_pickup');
  assert.equal(inserter.armSwing, 0);
});

test('Capytorio belts hold canonical Factorio capacity (4/lane, 8/tile), pack flush with zero gaps across tile seams, and never deform items', () => {
  const engine = new CapytorioFactoryEngine();
  assert.equal(engine.beltEndSpillEnabled, false, 'Belt end item spill must be disabled by default');
  assert.equal(CAPYTORIO_BELT_ITEMS_PER_LANE, 4);
  assert.equal(CAPYTORIO_BELT_MAX_ITEMS_PER_TILE, 8);
  assert.equal(getBeltLaneCapacity('straight', 0), 4);
  assert.equal(getBeltLaneCapacity('straight', 1), 4);
  assert.equal(getBeltLaneCapacity('curve_from_left', 0), 2);
  assert.equal(getBeltLaneCapacity('curve_from_left', 1), 4);

  // 2-tile straight belt East: (0,0) -> (1,0) with open end at (1,0)
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 0, 1).ok, true);

  const b0 = engine.machines.get(tileKey(0, 0))!;
  const b1 = engine.machines.get(tileKey(1, 0))!;
  // Feed 6 copper plates on lane 0 and 4 iron plates on lane 1
  b1.beltItems.push({ item: 'copper_plate', progress: 0.875, lane: 0 });
  b1.beltItems.push({ item: 'copper_plate', progress: 0.60, lane: 0 });
  b1.beltItems.push({ item: 'copper_plate', progress: 0.30, lane: 0 });
  b0.beltItems.push({ item: 'copper_plate', progress: 0.90, lane: 0 });
  b0.beltItems.push({ item: 'copper_plate', progress: 0.55, lane: 0 });
  b0.beltItems.push({ item: 'copper_plate', progress: 0.20, lane: 0 });

  b1.beltItems.push({ item: 'iron_plate', progress: 0.85, lane: 1 });
  b1.beltItems.push({ item: 'iron_plate', progress: 0.50, lane: 1 });
  b0.beltItems.push({ item: 'iron_plate', progress: 0.80, lane: 1 });
  b0.beltItems.push({ item: 'iron_plate', progress: 0.35, lane: 1 });

  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
  }

  // With spill disabled by default, zero items fall off and end belt packs 100% full (4 left + 4 right = 8)
  assert.equal(engine.spilledItems.length, 0);
  const b1Lane0 = b1.beltItems.filter((b) => b.lane === 0).sort((a, b) => b.progress - a.progress);
  const b1Lane1 = b1.beltItems.filter((b) => b.lane === 1).sort((a, b) => b.progress - a.progress);
  const b0Lane0 = b0.beltItems.filter((b) => b.lane === 0).sort((a, b) => b.progress - a.progress);

  assert.equal(b1Lane0.length, 4, 'Straight belt lane 0 holds exactly 4 Factorio items');
  assert.equal(b1Lane1.length, 4, 'Straight belt lane 1 holds exactly 4 Factorio items');
  assert.equal(b1.beltItems.length, 8, 'Straight belt tile holds exactly 8 Factorio items total');
  assert.equal(b0Lane0.length, 2, 'Remaining 2 lane-0 items back up seamlessly onto upstream belt');

  // Verify exact touching 0.25-tile (0.625 m) slot positions with zero gaps and zero shape squish
  const expectedSlots = [0.875, 0.625, 0.375, 0.125];
  for (let idx = 0; idx < 4; idx++) {
    assert.ok(
      Math.abs(b1Lane0[idx].progress - expectedSlots[idx]) < 1e-3,
      `Lane 0 slot ${idx} expected ${expectedSlots[idx]}, got ${b1Lane0[idx].progress}`
    );
    assert.equal(b1Lane0[idx].squish ?? 0, 0, 'Belt items stay rigid (squish === 0)');
    assert.equal(b1Lane0[idx].edgeProgress ?? 0, 0, 'No edge overhang when spill is disabled');
  }

  // Verify zero-gap cross-tile seam continuity: b0 leading item (0.875) touches b1 trailing item (0.125)
  const crossSeamDistMeters = ((1.0 - b0Lane0[0].progress) + b1Lane0[3].progress) * CAPYTORIO_TILE_SIZE;
  assert.ok(
    Math.abs(crossSeamDistMeters - CAPYTORIO_BELT_ITEM_SPACING_M) < 1e-3,
    `Cross-tile seam spacing must equal ${CAPYTORIO_BELT_ITEM_SPACING_M}m, got ${crossSeamDistMeters}m`
  );
  assert.ok(Math.abs(b0Lane0[0].progress - 0.875) < 1e-3);
  assert.ok(Math.abs(b0Lane0[1].progress - 0.625) < 1e-3);

  // Serialization & hydration preserves all 8 items per belt tile
  const roundTrip = new CapytorioFactoryEngine(engine.serialize());
  assert.equal(roundTrip.machines.get(tileKey(1, 0))?.beltItems.length, 8);
});

test('Capytorio optional belt-end spill-off tips items off open ends, bounces to ground, and supports hero, inserter, collect-all & save round-trip', () => {
  const engine = new CapytorioFactoryEngine();
  engine.beltEndSpillEnabled = true;

  // Open-ended East belt at (0,0)
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  const belt = engine.machines.get(tileKey(0, 0))!;
  belt.beltItems.push({ item: 'copper_plate', progress: 0.96, lane: 0 });
  belt.beltItems.push({ item: 'iron_gear_wheel', progress: 0.52, lane: 0 });

  // Step a little to verify overhang edgeProgress rises before detaching
  engine.step(0.05);
  engine.step(0.05);
  assert.ok(
    (belt.beltItems[0]?.edgeProgress ?? 0) > 0 || engine.spilledItems.length > 0,
    'Leading item tips over the open belt lip'
  );

  // Step until both items spill off, arc through gravity, bounce, and settle on the ground
  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
  }
  assert.equal(belt.beltItems.length, 0, 'Both items fell off the open belt end');
  assert.equal(engine.spilledItems.length, 2, 'Two spilled items resting on the ground');
  for (const sp of engine.spilledItems) {
    assert.ok(sp.lx > CAPYTORIO_TILE_SIZE * 0.5, 'Spilled items launched past East belt lip');
    assert.equal(sp.y, 0, 'Spilled items settled on ground plane y=0');
    assert.equal(sp.settled, true);
  }

  // Verify serialization/hydration round-trip preserves spilled items
  const snap = engine.getUiSnapshot();
  assert.equal(snap.spilledItemCount, 2);
  assert.equal(snap.beltEndSpillEnabled, true);
  const roundTrip = new CapytorioFactoryEngine(engine.serialize());
  assert.equal(roundTrip.spilledItems.length, 2);

  // Verify hero walk-over auto-collect picks up nearby spilled items
  const firstSpill = roundTrip.spilledItems[0];
  const prevCount = roundTrip.getPocketItemCount(firstSpill.item);
  const walkedCollected = roundTrip.collectFromNearbyChestsAndOutputs(firstSpill.lx, firstSpill.lz, 0.25);
  assert.ok(walkedCollected >= 1);
  assert.ok(roundTrip.getPocketItemCount(firstSpill.item) >= prevCount + 1);

  // Verify Inserter facing an empty ground tile with spilled item picks it up into a chest!
  const engine2 = new CapytorioFactoryEngine();
  engine2.beltEndSpillEnabled = true;
  // Open belt at (0,0) East spills onto tile (1,0); inserter at (2,0) East picks from (1,0) -> chest at (3,0)
  assert.equal(engine2.placeMachine('transport_belt', 0, 0, 1).ok, true);
  assert.equal(engine2.placeMachine('inserter', 2, 0, 1).ok, true);
  assert.equal(engine2.placeMachine('iron_chest', 3, 0, 1).ok, true);
  engine2.machines.get(tileKey(0, 0))!.beltItems.push({ item: 'iron_plate', progress: 0.99, lane: 0 });
  for (let i = 0; i < 90; i++) {
    engine2.step(0.05);
  }
  const chest = engine2.machines.get(tileKey(3, 0))!;
  assert.equal(chest.outputBuffer.iron_plate ?? 0, 1, 'Inserter picked up spilled item from ground into chest');
  assert.equal(engine2.spilledItems.length, 0);

  // Verify Collect Outputs sweeps remaining spilled items
  const engine3 = new CapytorioFactoryEngine();
  engine3.beltEndSpillEnabled = true;
  assert.equal(engine3.placeMachine('transport_belt', 0, 0, 1).ok, true);
  engine3.machines.get(tileKey(0, 0))!.beltItems.push({ item: 'coal', progress: 0.99, lane: 1 });
  for (let i = 0; i < 40; i++) {
    engine3.step(0.05);
  }
  assert.equal(engine3.spilledItems.length, 1);
  const coalBefore = engine3.getPocketItemCount('coal');
  const swept = engine3.collectAllChestsAndOutputs();
  assert.equal(swept, 1);
  assert.equal(engine3.spilledItems.length, 0);
  assert.equal(engine3.getPocketItemCount('coal'), coalBefore + 1);
});

test('Capytorio3DRenderer: low-profile machines are immune to camera-fade, share pooled geometries, and track topologyRevision', () => {
  const engine = new CapytorioFactoryEngine();

  const rev0 = engine.topologyRevision;
  // Place 3 non-overlapping 3x3 electric furnaces spaced by 3 tiles along Z
  assert.equal(engine.placeMachine('electric_furnace', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 0, 3, 1).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 0, 6, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', -1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', -1, 3, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', 3, 0, 1).ok, true);
  assert.ok(engine.topologyRevision >= rev0 + 6, 'topologyRevision increments on each placement');

  const revBeforeRotate = engine.topologyRevision;
  assert.notEqual(engine.rotateMachineAt(-1, 0), null);
  assert.equal(engine.topologyRevision, revBeforeRotate + 1, 'topologyRevision increments on rotate');

  const renderer3d = new Capytorio3DRenderer();
  try {
    renderer3d.sync(
      engine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      0.016,
      1.25,
      true,
      26
    );

    // 1. Oblique mode (includeTallLandmark=false) yields zero occluders; chase mode yields ONLY beaconPillarGroup
    const obliqueOccluders: THREE.Object3D[] = [];
    renderer3d.collectOccluderCandidates(obliqueOccluders, false);
    assert.equal(obliqueOccluders.length, 0, 'Oblique top-down camera never fades Capytorio structures');

    const chaseOccluders: THREE.Object3D[] = [];
    renderer3d.collectOccluderCandidates(chaseOccluders, true);
    assert.equal(chaseOccluders.length, 1, '3D chase camera only exposes the tall Drop-Pod Beacon landmark');
    assert.equal(
      chaseOccluders[0].userData.__occluderRoot,
      chaseOccluders[0],
      'Beacon landmark carries self __occluderRoot so sub-parts never vanish independently'
    );

    // 2. Every placed furnace & inserter sub-mesh carries ignoreCameraFade=true and shares pooled geometries
    const machineGroups: THREE.Group[] = [];
    for (const child of renderer3d.root.children) {
      if (child instanceof THREE.Group && child.userData.machineType) {
        machineGroups.push(child);
      }
    }
    assert.equal(machineGroups.length, 6, 'All 6 placed machines synced into 3D scene');

    const furnaceGeos = new Set<THREE.BufferGeometry>();
    const inserterGeos = new Set<THREE.BufferGeometry>();
    for (const grp of machineGroups) {
      assert.equal(grp.userData.ignoreCameraFade, true);
      assert.equal(grp.userData.__occluderRoot, grp);
      grp.traverse((node) => {
        assert.equal(node.userData.ignoreCameraFade, true, 'Every machine sub-mesh resists partial fade');
        assert.equal(node.userData.__occluderRoot, grp, 'Every machine sub-mesh points to its parent group');
        if (node instanceof THREE.Mesh) {
          if (grp.userData.machineType === 'furnace') furnaceGeos.add(node.geometry);
          if (grp.userData.machineType === 'inserter') inserterGeos.add(node.geometry);
        }
      });
    }
    // 3 furnaces share exact same 6 cached geometries (plinth, kiln, chimney, hearth, capRing, outPort)
    assert.ok(furnaceGeos.size <= 6, `Expected <=6 shared furnace geometries across 3 furnaces, got ${furnaceGeos.size}`);
    // 3 inserters share plinth + inserter parts + 16 held-item shapes (never multiplied by 3!)
    assert.ok(inserterGeos.size <= 32, `Expected pooled inserter geometries, got ${inserterGeos.size}`);

    // 3. Ground deck stays opaque at normal factory altitude for clean early-Z and SSAO depth
    const deckMesh = renderer3d.root.children.find(
      (c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry
    ) as THREE.Mesh | undefined;
    assert.ok(deckMesh, 'Ground deck mesh exists');
    const deckMat = deckMesh.material as THREE.MeshStandardMaterial;
    assert.equal(deckMat.transparent, false, 'Ground deck renders in opaque pass at normal altitude');
    assert.equal(deckMat.depthWrite, true, 'Ground deck writes to hardware depth buffer');
  } finally {
    renderer3d.dispose();
  }
});

test('Capytorio universal tile inspection reports belt item counts/lanes, ore richness, trees, drills on ore, spilled items, beacon, and terrain', () => {
  const engine = new CapytorioFactoryEngine();

  // 1. Straight belt with mixed items across left & right lanes
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 0, 1).ok, true);
  const straightBelt = engine.machines.get(tileKey(0, 0))!;
  straightBelt.beltItems.push(
    { item: 'iron_ore', progress: 0.85, lane: 0 },
    { item: 'iron_ore', progress: 0.55, lane: 0 },
    { item: 'copper_plate', progress: 0.25, lane: 0 },
    { item: 'coal', progress: 0.75, lane: 1 },
    { item: 'coal', progress: 0.45, lane: 1 }
  );

  const beltInfo = engine.inspectTileAt(0, 0);
  assert.equal(beltInfo.primaryKind, 'machine');
  assert.equal(beltInfo.title, 'Transport belt');
  assert.ok(beltInfo.machine);
  assert.equal(beltInfo.machine!.beltItemCount, 5);
  assert.equal(beltInfo.machine!.beltCapacity, 8);
  assert.equal(beltInfo.machine!.beltLeftLaneCount, 3);
  assert.equal(beltInfo.machine!.beltRightLaneCount, 2);
  assert.equal(beltInfo.machine!.beltLeftLaneCapacity, 4);
  assert.equal(beltInfo.machine!.beltRightLaneCapacity, 4);
  assert.equal(beltInfo.machine!.beltCurveShape, 'straight');
  assert.equal(beltInfo.machine!.status, 'Working');
  assert.deepEqual(beltInfo.machine!.beltItemsByType, [
    { item: 'coal', count: 2 },
    { item: 'iron_ore', count: 2 },
    { item: 'copper_plate', count: 1 },
  ]);

  // Verify curved belt reports canonical capacity 6 (2 inner + 4 outer)
  assert.equal(engine.placeMachine('belt', 1, 1, 2).ok, true);
  const curveTarget = engine.machines.get(tileKey(1, 0))!;
  curveTarget.dir = 2; // East belt (0,0) feeds into South belt (1,0) -> curve_from_right
  const curvedInfo = engine.inspectTileSnapshot(1, 0);
  assert.equal(curvedInfo.machine?.beltCurveShape, 'curve_from_right');
  assert.equal(curvedInfo.machine?.beltCapacity, 6);

  // 2. Find an untouched ground ore patch & inspect it directly, then place a Mining Drill on top
  let oreGx = 0;
  let oreGz = 0;
  let foundOre = false;
  for (let gx = -14; gx <= 14 && !foundOre; gx++) {
    for (let gz = -14; gz <= 14 && !foundOre; gz++) {
      if (!engine.machines.has(tileKey(gx, gz)) && engine.getResourceAt(gx, gz)) {
        oreGx = gx;
        oreGz = gz;
        foundOre = true;
      }
    }
  }
  assert.equal(foundOre, true, 'Found a ground ore tile in starter field');
  const oreInfo = engine.inspectTileAt(oreGx, oreGz);
  assert.equal(oreInfo.primaryKind, 'resource');
  assert.ok(oreInfo.resource && oreInfo.resource.remaining > 0);
  assert.equal(oreInfo.machine, null);
  assert.equal(engine.inspectedKey, null, 'Non-machine inspected tile does not set inspectedKey');
  assert.deepEqual(engine.inspectedTile, { gx: oreGx, gz: oreGz });

  const initialRemaining = oreInfo.resource!.remaining;
  assert.equal(engine.placeMachine('drill', oreGx, oreGz, 1).ok, true);
  const drillOnOreInfo = engine.inspectTileSnapshot(oreGx, oreGz);
  assert.equal(drillOnOreInfo.primaryKind, 'machine');
  assert.equal(drillOnOreInfo.machine?.type, 'drill');
  assert.equal(drillOnOreInfo.resource?.remaining, initialRemaining, 'Drill inspection preserves underlying ore richness');

  // 3. Find a Wild Citrus Tree and inspect it without destroying it
  let treeGx = 0;
  let treeGz = 0;
  let foundTree = false;
  for (let gx = -80; gx <= 80 && !foundTree; gx++) {
    for (let gz = -80; gz <= 80 && !foundTree; gz++) {
      if (engine.hasTreeAt(gx, gz)) {
        treeGx = gx;
        treeGz = gz;
        foundTree = true;
      }
    }
  }
  assert.equal(foundTree, true, 'Found a Wild Tree');
  const treeInfo = engine.inspectTileAt(treeGx, treeGz);
  assert.equal(treeInfo.primaryKind, 'tree');
  assert.equal(treeInfo.title, 'Wild Tree');
  assert.equal(treeInfo.tree?.yieldItem, 'wood');
  assert.equal(treeInfo.tree?.yieldCount, 3);
  assert.equal(engine.hasTreeAt(treeGx, treeGz), true, 'Inspecting tree does not destroy it');

  // 4. Inspect spilled items on an empty meadow tile
  let emptyGx = 0;
  let emptyGz = 0;
  let foundEmpty = false;
  for (let gx = -10; gx <= 10 && !foundEmpty; gx++) {
    for (let gz = -10; gz <= 10 && !foundEmpty; gz++) {
      if (
        !engine.machines.has(tileKey(gx, gz)) &&
        !engine.getResourceAt(gx, gz) &&
        !engine.hasTreeAt(gx, gz) &&
        !engine.isBeaconTile(gx, gz)
      ) {
        emptyGx = gx;
        emptyGz = gz;
        foundEmpty = true;
      }
    }
  }
  assert.equal(foundEmpty, true);
  const terrainInfo = engine.inspectTileSnapshot(emptyGx, emptyGz);
  assert.equal(terrainInfo.primaryKind, 'terrain');
  assert.ok(
    ['Lush Meadow', 'Meadow Grass', 'Dry Dirt', 'Arid Dirt', 'Golden Sand', 'Red Desert'].includes(
      terrainInfo.title
    ),
    `Expected dry land biome title, got ${terrainInfo.title}`
  );

  engine.spilledItems.push(
    {
      uid: 9001,
      item: 'iron_plate',
      lx: emptyGx * CAPYTORIO_TILE_SIZE,
      y: 0,
      lz: emptyGz * CAPYTORIO_TILE_SIZE,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vrz: 0,
      squish: 0,
      settled: true,
      ageSec: 1,
    },
    {
      uid: 9002,
      item: 'iron_plate',
      lx: emptyGx * CAPYTORIO_TILE_SIZE + 0.2,
      y: 0,
      lz: emptyGz * CAPYTORIO_TILE_SIZE - 0.1,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vrz: 0,
      squish: 0,
      settled: true,
      ageSec: 1,
    }
  );
  const spilledInfo = engine.inspectTileSnapshot(emptyGx, emptyGz);
  assert.equal(spilledInfo.primaryKind, 'spilled');
  assert.equal(spilledInfo.spilledTotalCount, 2);
  assert.deepEqual(spilledInfo.spilledItems, [{ item: 'iron_plate', count: 2 }]);

  // 5. Inspect Home Landing Pad at (0, 0) on a clean pad tile
  const padEngine = new CapytorioFactoryEngine();
  const beaconInfo = padEngine.inspectTileSnapshot(0, 0);
  assert.equal(beaconInfo.primaryKind, 'beacon');
  assert.equal(beaconInfo.isBeacon, true);
  assert.equal(beaconInfo.title, 'Landing Pad');
  assert.equal(beaconInfo.landingPad?.powerSupplyMw, 40);
  assert.ok((beaconInfo.landingPad?.storedTotal ?? 0) >= 100);

  // 6. Verify getUiSnapshot() exposes both inspectedTile and hoveredTileInfo cleanly
  engine.hoveredGx = 0;
  engine.hoveredGz = 0;
  const snap = engine.getUiSnapshot();
  assert.equal(snap.hoveredTileInfo.machine?.beltItemCount, 5);
  assert.equal(snap.inspectedTile?.primaryKind, 'tree');

  engine.clearInspection();
  assert.equal(engine.getUiSnapshot().inspectedTile, null);
});

test('Capytorio Cut/Copy/Paste: Box & Freeform Lasso selection, 90-deg rotation, recipe copy, relocation, and Undo Cut', () => {
  const engine = new CapytorioFactoryEngine();
  // Grant extra starter buildings directly into unified pocketItems for copy-pasting
  engine.addPocketItem('transport_belt', 4);
  engine.addPocketItem('inserter', 4);
  engine.addPocketItem('assembling_machine_1', 4);

  // Build an L-shaped cluster at (0,0)-(2,1) plus an outside furnace at (6, 6)
  assert.equal(engine.placeMachine('transport_belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', 1, 1, 2).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 2, 1, 0).ok, true);
  assert.equal(engine.setAssemblerRecipeAt(2, 1, 'iron_gear_wheel'), true);
  assert.equal(engine.placeMachine('electric_furnace', 6, 6, 3).ok, true);

  // 1. Square Box Selection captures only the 4 buildings in (0,0)-(2,1)
  const boxMachines = engine.selectMachinesInBox(2, 1, 0, 0);
  assert.equal(boxMachines.length, 4, 'Box selection captures all 4 buildings regardless of drag direction');
  assert.equal(
    boxMachines.some((m) => m.gx === 6 && m.gz === 6),
    false,
    'Outside furnace excluded from box'
  );

  // 2. Freeform Lasso (Polygon) Selection: concave L-shape around (0,0), (1,0), (1,1) excluding (2,1) and (6,6)
  const lassoPolygon = [
    { gx: -0.6, gz: -0.6 },
    { gx: 1.45, gz: -0.6 },
    { gx: 1.45, gz: 1.45 },
    { gx: 0.55, gz: 1.45 },
    { gx: 0.55, gz: 0.45 },
    { gx: -0.6, gz: 0.45 },
  ];
  const lassoMachines = engine.selectMachinesInPolygon(lassoPolygon);
  const lassoKeys = lassoMachines.map((m) => tileKey(m.gx, m.gz));
  assert.equal(lassoMachines.length, 3, 'Freeform concave lasso selects exact 3 enclosed buildings');
  assert.equal(lassoKeys.includes(tileKey(0, 0)), true);
  assert.equal(lassoKeys.includes(tileKey(1, 0)), true);
  assert.equal(lassoKeys.includes(tileKey(1, 1)), true);
  assert.equal(lassoKeys.includes(tileKey(2, 1)), false, 'Assembler outside concave notch excluded');

  // Freeform brush stroke (open polyline touching tiles directly)
  const brushedMachines = engine.selectMachinesInPolygon([
    { gx: 0, gz: 0 },
    { gx: 1, gz: 0 },
  ]);
  assert.equal(brushedMachines.length, 2, 'Freeform line brush selects buildings along stroke');

  // 3. Copy + Rotate 90° CW + Paste at (0, 8) preserves relative geometry, rotated dirs, and Assembler recipe
  const copyRes = engine.captureBlueprint(boxMachines, 'copy');
  assert.equal(copyRes.count, 4);
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.getUiSnapshot().clipboard.count, 4);

  // Rotate 90° CW: (dx, dz) -> (-dz, dx), dir -> (dir + 1) & 3
  engine.rotateBlueprint90();
  const evalChecks = engine.evaluateBlueprintPlacementAt(0, 8);
  assert.equal(evalChecks.length, 4);
  assert.equal(evalChecks.every((c) => c.valid), true, 'All 4 rotated paste slots valid on clear meadow');

  const pasteRes = engine.pasteBlueprintAt(0, 8);
  assert.equal(pasteRes.placedCount, 4);
  assert.equal(pasteRes.skippedCount, 0);
  // Copy mode stays active for multi-stamping
  assert.equal(engine.clipboardToolState, 'paste');

  // Verify rotated Assembler arrived with dir=1 (rotated from 0) and recipe 'iron_gear_wheel'
  const pastedAssemblers = Array.from(engine.machines.values()).filter(
    (m) => m.type === 'assembler' && m.gz >= 6
  );
  assert.equal(pastedAssemblers.length, 1);
  assert.equal(pastedAssemblers[0].dir, 1, 'Assembler direction rotated 90° CW (0 -> 1)');
  assert.equal(pastedAssemblers[0].recipeId, 'iron_gear_wheel', 'Assembler recipe preserved across copy/paste');

  // 4. Cut refunds 100% into pocket & enables Undo Cut
  const beltsBeforeCut = engine.getPocketItemCount('transport_belt');
  const insertersBeforeCut = engine.getPocketItemCount('inserter');
  const assemblersBeforeCut = engine.getPocketItemCount('assembling_machine_1');
  const cutRes = engine.captureBlueprint(boxMachines, 'cut');
  assert.equal(cutRes.count, 4);
  assert.equal(engine.machines.has(tileKey(0, 0)), false, 'Original cut tiles removed');
  assert.equal(engine.machines.has(tileKey(2, 1)), false);
  assert.equal(engine.getPocketItemCount('transport_belt'), beltsBeforeCut + 2, 'Cut refunded 2 belts');
  assert.equal(engine.getPocketItemCount('inserter'), insertersBeforeCut + 1, 'Cut refunded 1 inserter');
  assert.equal(engine.getPocketItemCount('assembling_machine_1'), assemblersBeforeCut + 1, 'Cut refunded 1 assembler');
  assert.equal(engine.getUiSnapshot().clipboard.canUndoCut, true);

  // Undo Cut restores all 4 buildings back to exact original positions & recipes!
  const undoRes = engine.undoCut();
  assert.equal(undoRes.restoredCount, 4);
  assert.equal(engine.machines.has(tileKey(0, 0)), true);
  assert.equal(engine.machines.get(tileKey(2, 1))?.recipeId, 'iron_gear_wheel');
  assert.equal(engine.getUiSnapshot().clipboard.canUndoCut, false);

  // 5. Cut again and Paste to new location (-6, 8) -> clears clipboard after 1 move
  const boxMachinesAgain = engine.selectMachinesInBox(0, 0, 2, 1);
  engine.captureBlueprint(boxMachinesAgain, 'cut');
  const moveRes = engine.pasteBlueprintAt(-6, 8);
  assert.equal(moveRes.placedCount, 4);
  assert.equal(engine.clipboardToolState, 'off', 'Cut clears clipboard after relocating buildings');
  assert.equal(engine.getUiSnapshot().clipboard.canUndoCut, false);
});

test('Blueprint Library remembers last 100 Cut/Copy selections, persists across save/load, and supports Rotate CCW + Flip H/V', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // Build an asymmetric L-shaped layout (starter kit has 24 belts, 8 inserters, 4 electric furnaces):
  // (0,0) belt dir=1 (East) -> (1,0) belt dir=2 (South) -> (1,1) inserter dir=2 (South) -> (2,1) 3x3 electric furnace dir=3 (West)
  assert.equal(engine.placeMachine('transport_belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 1, 0, 2).ok, true);
  assert.equal(engine.placeMachine('inserter', 1, 1, 2).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 2, 1, 3).ok, true);

  // 1. Copy saves to library and remains remembered even after clearClipboard (Esc)
  // Electric furnace at (2,1) is 3x3 (x: 2..4, z: 1..3), so bounding box is width=5, height=4
  const all = engine.selectMachinesInBox(0, 0, 4, 3);
  assert.equal(all.length, 4);
  engine.captureBlueprint(all, 'copy');
  assert.equal(engine.blueprintLibrary.length, 1);
  const firstBpId = engine.blueprintLibrary[0].id;
  assert.equal(engine.blueprintLibrary[0].sourceMode, 'copy');
  assert.equal(engine.blueprintLibrary[0].width, 5);
  assert.equal(engine.blueprintLibrary[0].height, 4);

  engine.clearClipboard();
  assert.equal(engine.clipboardToolState, 'off');
  assert.equal(engine.getUiSnapshot().clipboard.hasRememberedSelection, true);
  assert.equal(engine.getUiSnapshot().clipboard.libraryCount, 1);

  // Ctrl+V / activateLastBlueprint immediately recalls the remembered selection
  assert.equal(engine.activateLastBlueprint(), true);
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.clipboard?.entries.length, 4);

  // 2. Flip Horizontal: center-preserving multi-tile mirror (dx -> -dx - (w-1)), dir 1 <-> 3, dir 0/2 unchanged
  const beforeFlipH = engine.clipboard!.entries.map((e) => ({
    dx: e.dx,
    dz: e.dz,
    dir: e.dir,
    w: getCapytorioFootprint(e.baseType, e.toolId, e.dir).width,
  }));
  assert.equal(engine.flipBlueprintHorizontal(), true);
  const afterFlipH = engine.clipboard!.entries;
  for (let i = 0; i < beforeFlipH.length; i++) {
    const a = beforeFlipH[i];
    const entry = afterFlipH[i];
    assert.equal(entry.dx, -a.dx - (a.w - 1), 'Flip H mirrors multi-tile center cleanly');
    assert.equal(entry.dz, a.dz, 'Flip H preserves dz');
    const expectedDir = a.dir === 1 ? 3 : a.dir === 3 ? 1 : a.dir;
    assert.equal(entry.dir, expectedDir, 'Flip H mirrors East <-> West');
  }

  // Flip Vertical: center-preserving multi-tile mirror (dz -> -dz - (h-1)), dir 0 <-> 2, dir 1/3 unchanged
  const beforeFlipV = engine.clipboard!.entries.map((e) => ({
    dx: e.dx,
    dz: e.dz,
    dir: e.dir,
    h: getCapytorioFootprint(e.baseType, e.toolId, e.dir).height,
  }));
  assert.equal(engine.flipBlueprintVertical(), true);
  const afterFlipV = engine.clipboard!.entries;
  for (let i = 0; i < beforeFlipV.length; i++) {
    const a = beforeFlipV[i];
    const entry = afterFlipV[i];
    assert.equal(entry.dx, a.dx, 'Flip V preserves dx');
    assert.equal(entry.dz, -a.dz - (a.h - 1), 'Flip V mirrors multi-tile center cleanly');
    const expectedDir = a.dir === 0 ? 2 : a.dir === 2 ? 0 : a.dir;
    assert.equal(entry.dir, expectedDir, 'Flip V mirrors North <-> South');
  }

  // Rotate 90° CW then 90° CCW returns to exact original coordinates & directions
  const beforeRot = engine.clipboard!.entries.map((e) => ({ dx: e.dx, dz: e.dz, dir: e.dir }));
  engine.rotateBlueprint90(false);
  engine.rotateBlueprint90(true);
  for (let i = 0; i < beforeRot.length; i++) {
    assert.equal(engine.clipboard!.entries[i].dx, beforeRot[i].dx);
    assert.equal(engine.clipboard!.entries[i].dz, beforeRot[i].dz);
    assert.equal(engine.clipboard!.entries[i].dir, beforeRot[i].dir);
  }

  // 3. Cut also saves to library and stays recallable after relocating buildings
  const singleFurnace = [engine.machines.get(tileKey(2, 1))!];
  engine.captureBlueprint(singleFurnace, 'cut');
  assert.equal(engine.blueprintLibrary.length, 2);
  assert.equal(engine.blueprintLibrary[0].sourceMode, 'cut');
  const cutMoved = engine.pasteBlueprintAt(6, 6);
  assert.equal(cutMoved.placedCount, 1);
  assert.equal(engine.clipboardToolState, 'off');
  assert.equal(engine.getUiSnapshot().clipboard.hasRememberedSelection, true);
  assert.equal(engine.activateLastBlueprint(), true);
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.clipboard?.entries[0].baseType, 'furnace');

  // 4. Cap at MAX_CAPYTORIO_BLUEPRINT_LIBRARY (100), newest first
  const beltMachine = engine.machines.get(tileKey(0, 0))!;
  for (let i = 0; i < MAX_CAPYTORIO_BLUEPRINT_LIBRARY + 8; i++) {
    engine.captureBlueprint([beltMachine], 'copy');
  }
  assert.equal(
    engine.blueprintLibrary.length,
    MAX_CAPYTORIO_BLUEPRINT_LIBRARY,
    'Library retains strictly the last 100 copied/cut blueprints'
  );
  assert.equal(
    engine.blueprintLibrary.some((bp) => bp.id === firstBpId),
    false,
    'Oldest entries beyond 100 are evicted'
  );

  // 5. Persistence via serialize() -> hydrate() + select/delete/clear
  const serialized = engine.serialize();
  assert.equal(serialized.player.blueprintLibrary?.length, MAX_CAPYTORIO_BLUEPRINT_LIBRARY);

  const restored = new CapytorioFactoryEngine();
  restored.hydrate(serialized);
  assert.equal(restored.blueprintLibrary.length, MAX_CAPYTORIO_BLUEPRINT_LIBRARY);
  const newestId = restored.blueprintLibrary[0].id;
  const picked = restored.selectBlueprintFromLibrary(newestId);
  assert.ok(picked);
  assert.equal(restored.clipboardToolState, 'paste');
  assert.equal(restored.deleteBlueprintFromLibrary(newestId), true);
  assert.equal(restored.blueprintLibrary.length, MAX_CAPYTORIO_BLUEPRINT_LIBRARY - 1);
  restored.clearBlueprintLibrary();
  assert.equal(restored.blueprintLibrary.length, 0);
});

test('Capytorio3DRenderer renders transparent 3D ghost models (and hides arrows) during blueprint paste', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 0, 2).ok, true);
  assert.equal(engine.placeMachine('inserter', 1, 1, 2).ok, true);
  assert.equal(engine.placeMachine('furnace', 2, 1, 0).ok, true);

  const selection = engine.selectMachinesInBox(0, 0, 2, 1);
  engine.captureBlueprint(selection, 'copy');
  engine.hoveredGx = 6;
  engine.hoveredGz = 6;

  const renderer = new Capytorio3DRenderer();
  renderer.sync(
    engine,
    capytorioGridToWorldX(6),
    capytorioGridToWorldZ(6),
    0.016,
    1.0,
    true,
    28
  );

  const ghostRoot = renderer.root.getObjectByName('CapytorioBlueprintGhostRoot');
  assert.ok(ghostRoot, 'Blueprint ghost root group exists in 3D scene');
  const visibleGhostGroups = ghostRoot.children.filter((c) => c.visible);
  assert.equal(visibleGhostGroups.length, 4, 'All 4 blueprint entries render as visible 3D ghost models');

  // Verify every visible ghost mesh uses transparent, depthWrite=false ghost materials
  let transparentMeshCount = 0;
  for (const group of visibleGhostGroups) {
    group.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh && mesh.visible && !mesh.userData.isGhostHiddenHeld) {
        const mat = mesh.material as THREE.Material;
        assert.equal(mat.transparent, true, 'Ghost mesh material must be transparent');
        assert.equal(mat.depthWrite, false, 'Ghost mesh material must disable depthWrite');
        transparentMeshCount++;
      }
    });
  }
  assert.ok(transparentMeshCount >= 10, 'Ghost models contain composite 3D geometry parts');

  // Verify dead arrow-only paste instanced mesh has been removed in favor of 3D ghosts
  const arrowInstanced = (renderer as unknown as { blueprintArrowInstanced?: THREE.InstancedMesh })
    .blueprintArrowInstanced;
  assert.equal(arrowInstanced, undefined, 'Dead arrow-only paste mesh is removed in favor of 3D ghosts');

  // Exiting paste mode hides all pooled 3D ghosts cleanly
  engine.clearClipboard();
  renderer.sync(
    engine,
    capytorioGridToWorldX(6),
    capytorioGridToWorldZ(6),
    0.016,
    1.1,
    true,
    28
  );
  assert.equal(
    ghostRoot.children.filter((c) => c.visible).length,
    0,
    'Pooled 3D ghosts hide cleanly when leaving paste mode'
  );
  renderer.dispose();
});

test('Capytorio Undo/Redo covers place, rotate, recipe, demolish, cut, and atomic blueprint paste, and Place uses locked pasteAnchor', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  assert.equal(engine.getUiSnapshot().history.canUndo, false);
  assert.equal(engine.getUiSnapshot().history.canRedo, false);

  // 1. Place assembler -> Undo removes & refunds -> Redo restores
  const asmBefore = engine.getPocketItemCount('assembling_machine_1');
  assert.equal(engine.placeMachine('assembling_machine_1', 0, 0, 1).ok, true);
  assert.equal(engine.getPocketItemCount('assembling_machine_1'), asmBefore - 1);
  assert.equal(engine.getUiSnapshot().history.canUndo, true);

  const undoPlace = engine.undoLastAction();
  assert.equal(undoPlace.ok, true);
  assert.equal(engine.machines.has(tileKey(0, 0)), false, 'Undo removed placed assembler');
  assert.equal(engine.getPocketItemCount('assembling_machine_1'), asmBefore, 'Undo refunded assembler to pocket');
  assert.equal(engine.getUiSnapshot().history.canRedo, true);

  const redoPlace = engine.redoLastAction();
  assert.equal(redoPlace.ok, true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.dir, 1, 'Redo restored assembler with direction');
  assert.equal(engine.getPocketItemCount('assembling_machine_1'), asmBefore - 1);

  // 2. Rotate & Set Recipe -> Undo reverts recipe then direction -> Redo reapplies both
  assert.equal(engine.rotateMachineAt(0, 0), 2);
  assert.equal(engine.setAssemblerRecipeAt(0, 0, 'copper_cable'), true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.recipeId, 'copper_cable');

  assert.equal(engine.undoLastAction().ok, true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.recipeId, 'iron_gear_wheel', 'Undo reverted assembler recipe');

  assert.equal(engine.undoLastAction().ok, true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.dir, 1, 'Undo reverted machine rotation');

  assert.equal(engine.redoLastAction().ok, true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.dir, 2);
  assert.equal(engine.redoLastAction().ok, true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.recipeId, 'copper_cable');

  // 3. Demolish -> Undo restores building with exact recipe & direction
  assert.equal(engine.demolishAt(0, 0), 'assembler');
  assert.equal(engine.machines.has(tileKey(0, 0)), false);
  assert.equal(engine.undoLastAction().ok, true);
  assert.equal(engine.machines.get(tileKey(0, 0))?.dir, 2);
  assert.equal(engine.machines.get(tileKey(0, 0))?.recipeId, 'copper_cable');

  // 4. Build 3-building cluster (3x3 Assembler at 0,0 + Belt at 3,0 + Inserter at 3,1), Copy,
  //    position ghost anchor at (8, 8), move hover away to (-9, -9),
  //    then place via pasteBlueprintAtAnchor() -> stamps at locked (8, 8), NOT (-9, -9)!
  assert.equal(engine.placeMachine('transport_belt', 3, 0, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', 3, 1, 2).ok, true);
  const cluster = engine.selectMachinesInBox(0, 0, 3, 2);
  assert.equal(cluster.length, 3);
  engine.captureBlueprint(cluster, 'copy');

  // Position and lock ghost at (8, 8)
  engine.setBlueprintAnchor(8, 8);
  assert.deepEqual(engine.getUiSnapshot().clipboard.pasteAnchor, { gx: 8, gz: 8 });

  // Simulate moving pointer down toward the HUD Place button (changes hoveredGx/hoveredGz)
  engine.hoveredGx = -9;
  engine.hoveredGz = -9;

  const beltsBeforePaste = engine.getPocketItemCount('transport_belt');
  const insBeforePaste = engine.getPocketItemCount('inserter');
  const asmBeforePaste = engine.getPocketItemCount('assembling_machine_1');

  const anchorPaste = engine.pasteBlueprintAtAnchor();
  assert.equal(anchorPaste.placedCount, 3, 'All 3 blueprint buildings placed via Place button');
  assert.equal(anchorPaste.anchorGx, 8);
  assert.equal(anchorPaste.anchorGz, 8);
  assert.equal(engine.machines.has(tileKey(-9, -9)), false, 'Did NOT stamp at drifted hover coords');

  const pastedNearAnchor = Array.from(engine.machines.values()).filter((m) => m.gx >= 5 && m.gz >= 5);
  assert.equal(pastedNearAnchor.length, 3, 'All 3 buildings stamped around locked anchor (8, 8)');
  const pastedAsm = pastedNearAnchor.find((m) => m.type === 'assembler');
  assert.equal(pastedAsm?.recipeId, 'copper_cable', 'Pasted assembler preserved recipe');

  // 5. Single Undo removes ALL 3 misplaced blueprint buildings atomically & refunds pocket stock!
  const undoBlueprint = engine.undoLastAction();
  assert.equal(undoBlueprint.ok, true);
  assert.equal(undoBlueprint.changedCount, 3, 'Atomic undo reverted all 3 pasted buildings in one step');
  assert.equal(
    Array.from(engine.machines.values()).filter((m) => m.gx >= 5 && m.gz >= 5).length,
    0,
    'All misplaced blueprint buildings removed'
  );
  assert.equal(engine.getPocketItemCount('transport_belt'), beltsBeforePaste);
  assert.equal(engine.getPocketItemCount('inserter'), insBeforePaste);
  assert.equal(engine.getPocketItemCount('assembling_machine_1'), asmBeforePaste);

  // Single Redo puts all 3 blueprint buildings right back with recipe intact
  const redoBlueprint = engine.redoLastAction();
  assert.equal(redoBlueprint.ok, true);
  assert.equal(redoBlueprint.changedCount, 3);
  assert.equal(
    Array.from(engine.machines.values()).filter((m) => m.gx >= 5 && m.gz >= 5).length,
    3,
    'Atomic redo restored all 3 blueprint buildings'
  );

  // 6. New building edit after Undo clears Redo stack
  assert.equal(engine.undoLastAction().ok, true);
  assert.equal(engine.getUiSnapshot().history.canRedo, true);
  assert.equal(engine.placeMachine('electric_furnace', -4, 4, 0).ok, true);
  assert.equal(engine.getUiSnapshot().history.canRedo, false, 'New action clears Redo stack');
});

test('Partial cut-paste keeps unplaced blueprint entries & Undo Cut intact until all cut buildings are placed or restored', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // Place 4 belts in a horizontal line (0,0)..(3,0) then cut all 4
  for (let x = 0; x < 4; x++) {
    assert.equal(engine.placeMachine('belt', x, 0, 1).ok, true);
  }
  const cutList = engine.selectMachinesInBox(0, 0, 3, 0);
  assert.equal(cutList.length, 4);
  engine.captureBlueprint(cutList, 'cut');
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.clipboard?.entries.length, 4);

  // Occupy 3 of the 4 destination tiles around (0, 6) with 1x1 chests so only 1 slot fits cleanly
  engine.takeLandingPadItemsToPocket('iron_plate');
  assert.equal(engine.placeMachine('chest', -2, 6, 0).ok, true);
  assert.equal(engine.placeMachine('chest', -1, 6, 0).ok, true);
  assert.equal(engine.placeMachine('chest', 0, 6, 0).ok, true);
  // Tile (1, 6) is open -> 1 belt places, 3 are skipped!
  const partialRes = engine.pasteBlueprintAt(0, 6);
  assert.equal(partialRes.placedCount, 1);
  assert.equal(partialRes.skippedCount, 3);

  // Clipboard & Undo Cut MUST remain active with the 3 remaining unplaced belts
  assert.equal(engine.clipboardToolState, 'paste', 'Partial cut-paste keeps paste mode active');
  assert.equal(engine.clipboard?.entries.length, 3, '3 skipped cut entries remain in clipboard');
  assert.equal(engine.getUiSnapshot().clipboard.canUndoCut, true, 'Undo Cut stays available for remaining cut buildings');

  // Calling undoCut restores the 3 unplaced belts back to their original tiles (without disturbing the 1 moved belt)
  const restored = engine.undoCut();
  assert.equal(restored.restoredCount, 3, 'All 3 remaining cut belts restored cleanly to original tiles');
  assert.equal(engine.machines.has(tileKey(1, 6)), true, 'The 1 successfully moved belt stays at destination');
  assert.equal(engine.clipboardToolState, 'off');

  // Also test finishing a partial cut-paste cleanly on clear ground clears clipboard when skippedCount reaches 0
  engine.resetToBlankStarterField();
  for (let x = 0; x < 3; x++) {
    assert.equal(engine.placeMachine('belt', x, 0, 1).ok, true);
  }
  engine.captureBlueprint(engine.selectMachinesInBox(0, 0, 2, 0), 'cut');
  assert.equal(engine.placeMachine('chest', -1, 5, 0).ok, true);
  assert.equal(engine.placeMachine('chest', 0, 5, 0).ok, true);

  const partial2 = engine.pasteBlueprintAt(0, 5);
  assert.equal(partial2.placedCount, 1);
  assert.equal(partial2.skippedCount, 2);
  assert.equal(engine.clipboard?.entries.length, 2);

  // Move to clear meadow (0, 10) and paste the remaining 2 entries -> now clipboard clears!
  const finishRes = engine.pasteBlueprintAt(0, 10);
  assert.equal(finishRes.placedCount, 2);
  assert.equal(finishRes.skippedCount, 0);
  assert.equal(engine.clipboardToolState, 'off', 'Clipboard clears only once all cut buildings are placed');
  assert.equal(engine.getUiSnapshot().clipboard.canUndoCut, false);
});

test('pickupItemsAtTile scoops items from belts, splitters, tunnels, and floor while refreshing inspection', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('splitter', 1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('tunnel', 2, 0, 1).ok, true);

  const belt = engine.machines.get(tileKey(0, 0))!;
  belt.beltItems.push(
    { item: 'iron_ore', lane: 0, progress: 0.25 },
    { item: 'copper_plate', lane: 1, progress: 0.55 },
    { item: 'iron_ore', lane: 1, progress: 0.85 }
  );

  // Pin inspection on belt tile before pickup
  const beforeInspect = engine.inspectTileAt(0, 0);
  assert.equal(beforeInspect.machine?.beltItemCount, 3);

  const oreBefore = engine.getPocketItemCount('iron_ore');
  const cuBefore = engine.getPocketItemCount('copper_plate');
  const pickupBelt = engine.pickupItemsAtTile(0, 0);

  assert.equal(pickupBelt.source, 'belt');
  assert.equal(pickupBelt.total, 3);
  assert.equal(belt.beltItems.length, 0, 'All items picked up off belt');
  assert.equal(engine.getPocketItemCount('iron_ore'), oreBefore + 2);
  assert.equal(engine.getPocketItemCount('copper_plate'), cuBefore + 1);
  assert.equal(engine.inspectTileSnapshot(0, 0).machine?.beltItemCount, 0);

  // Splitter and underground belt item pickup
  const splitter = engine.machines.get(tileKey(1, 0))!;
  splitter.beltItems.push({ item: 'iron_gear_wheel', lane: 0, progress: 0.4 });
  const pickupSplitter = engine.pickupItemsAtTile(1, 0);
  assert.equal(pickupSplitter.source, 'belt');
  assert.equal(pickupSplitter.total, 1);
  assert.equal(splitter.beltItems.length, 0);

  const tunnel = engine.machines.get(tileKey(2, 0))!;
  tunnel.beltItems.push({ item: 'coal', lane: 1, progress: 0.3 });
  const pickupTunnel = engine.pickupItemsAtTile(2, 0);
  assert.equal(pickupTunnel.source, 'belt');
  assert.equal(pickupTunnel.total, 1);
  assert.equal(tunnel.beltItems.length, 0);

  // Spilled floor item pickup at empty tile (4, 4)
  const makeSpilled = (uid: number, item: string, lx: number, lz: number) => ({
    uid,
    item,
    lx,
    y: 0,
    lz,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vrz: 0,
    squish: 0,
    settled: true,
    ageSec: 0,
  });
  engine.spilledItems.push(
    makeSpilled(901, 'electronic_circuit', 4 * CAPYTORIO_TILE_SIZE, 4 * CAPYTORIO_TILE_SIZE),
    makeSpilled(
      902,
      'electronic_circuit',
      4 * CAPYTORIO_TILE_SIZE + 0.2,
      4 * CAPYTORIO_TILE_SIZE - 0.1
    )
  );
  const floorRes = engine.pickupItemsAtTile(4, 4);
  assert.equal(floorRes.source, 'floor');
  assert.equal(floorRes.total, 2);
  assert.equal(engine.spilledItems.length, 0);
  assert.equal(engine.getPocketItemCount('electronic_circuit'), 2);
});

test('CapytorioPedia resolves machines, variants, ores, trees, beacon, terrain, recipes, and tech links', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  const catalog = buildCapytorioPediaCatalog();
  assert.ok(catalog.length >= 60, `expected rich Capytoriopedia catalog, got ${catalog.length}`);

  // Machine & upgraded variant resolve to canonical item IDs
  assert.equal(engine.placeMachine('transport_belt', 0, 0, 1).ok, true);
  const beltInspect = engine.inspectTileSnapshot(0, 0);
  assert.equal(resolvePediaIdFromTileInspection(beltInspect), 'transport_belt');

  // Ore seam (locate real factorio-mapgen starter iron_ore tile)
  let ironX = 0;
  let ironZ = 0;
  let foundIronPedia = false;
  for (let x = -48; x <= 48 && !foundIronPedia; x++) {
    for (let z = -48; z <= 48 && !foundIronPedia; z++) {
      if (sampleCapytorioBaseResource(x, z)?.resource === 'iron_ore') {
        ironX = x;
        ironZ = z;
        foundIronPedia = true;
      }
    }
  }
  assert.equal(foundIronPedia, true, 'Found Capys World iron_ore seam for CapytorioPedia');
  const ironOreInspect = engine.inspectTileSnapshot(ironX, ironZ);
  assert.equal(ironOreInspect.resource?.id, 'iron_ore');
  assert.equal(resolvePediaIdFromTileInspection(ironOreInspect), 'iron_ore');

  // Spilled item on empty tile
  engine.spilledItems.push({
    uid: 903,
    item: 'iron_plate',
    lx: 2 * CAPYTORIO_TILE_SIZE,
    y: 0,
    lz: 2 * CAPYTORIO_TILE_SIZE,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vrz: 0,
    squish: 0,
    settled: true,
    ageSec: 0,
  });
  const spilledInspect = engine.inspectTileSnapshot(2, 2);
  assert.equal(resolvePediaIdFromTileInspection(spilledInspect), 'iron_plate');

  // Landing Pad at (0, 0)
  const cleanPadEngine = new CapytorioFactoryEngine();
  const beaconInspect = cleanPadEngine.inspectTileSnapshot(0, 0);
  assert.equal(resolvePediaIdFromTileInspection(beaconInspect), 'world:beacon');

  // Clean terrain at (3, 3) (ensure no tree or ore there)
  let cleanGx = 3;
  let cleanGz = 3;
  while (sampleCapytorioBaseResource(cleanGx, cleanGz) || sampleCapytorioTreeAt(cleanGx, cleanGz)) {
    cleanGx++;
  }
  const terrainInspect = engine.inspectTileSnapshot(cleanGx, cleanGz);
  assert.equal(resolvePediaIdFromTileInspection(terrainInspect), 'world:terrain');

  // Find a starter Wild Tree
  let treeGx: number | null = null;
  let treeGz: number | null = null;
  for (let x = -80; x <= 80 && treeGx === null; x++) {
    for (let z = -80; z <= 80; z++) {
      if (sampleCapytorioTreeAt(x, z) && !sampleCapytorioBaseResource(x, z)) {
        treeGx = x;
        treeGz = z;
        break;
      }
    }
  }
  assert.ok(treeGx !== null && treeGz !== null, 'Found a procedural Wild Tree');
  const treeInspect = engine.inspectTileSnapshot(treeGx!, treeGz!);
  assert.equal(resolvePediaIdFromTileInspection(treeInspect), 'world:tree');

  // Check recipe & tech cross-links on entries
  const ironPlateEntry = getCapytorioPediaEntry('iron_plate', catalog);
  assert.ok(ironPlateEntry);
  assert.ok(ironPlateEntry.producedByRecipes.length >= 1, 'Iron plate has smelting recipe');
  assert.ok(ironPlateEntry.usedInRecipes.length >= 3, 'Iron plate used in multiple downstream recipes');

  // Archetype alias 'drill' gracefully resolves to canonical 'electric_mining_drill'
  const drillEntry = getCapytorioPediaEntry('drill', catalog);
  assert.ok(drillEntry && drillEntry.id === 'electric_mining_drill');
  assert.ok(drillEntry.buildCost.length >= 2);

  const techEntry = getCapytorioPediaEntry('tech:automation', catalog);
  assert.ok(techEntry && techEntry.kind === 'tech');
  assert.ok(techEntry.unlockedRecipesForTech.length >= 1, 'Tech entry lists unlocked recipes');

  // Guide entries (About at index 0, Tutorials at index 1) and non-mutating fallback
  assert.equal(catalog[0]?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(catalog[0]?.category, 'guide');
  assert.equal(catalog[1]?.id, CAPYPEDIA_TUTORIALS_ENTRY_ID);
  assert.equal(catalog[1]?.category, 'guide');
  assert.ok(
    catalog[0]?.relatedEntryIds?.some((r) => r.id === CAPYPEDIA_TUTORIALS_ENTRY_ID),
    'About entry links to Tutorials'
  );

  const unknownTestId = 'nonexistent_capypedia_probe_xyz_999';
  const prototypeProbes = ['toString', 'constructor', '__proto__', 'hasOwnProperty'] as const;
  const catalogKeysBefore = Object.keys(CAPYTORIO_ITEM_CATALOG).length;
  assert.equal(getCapytorioPediaEntry('', catalog)?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(getCapytorioPediaEntry(null, catalog)?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(getCapytorioPediaEntry(unknownTestId, catalog)?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  for (const probe of prototypeProbes) {
    assert.equal(
      getCapytorioPediaEntry(probe, catalog)?.id,
      CAPYPEDIA_ABOUT_ENTRY_ID,
      `getCapytorioPediaEntry('${probe}') must safely fall back to About without prototype lookup`
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, probe),
      false,
      `getCapytorioPediaEntry must never mutate CAPYTORIO_ITEM_CATALOG for prototype key '${probe}'`
    );
  }
  assert.equal(
    Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, unknownTestId),
    false,
    'getCapytorioPediaEntry must never synthesize or mutate CAPYTORIO_ITEM_CATALOG for unknown IDs'
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, ''),
    false,
    'getCapytorioPediaEntry must never mutate CAPYTORIO_ITEM_CATALOG for empty IDs'
  );
  assert.equal(
    Object.keys(CAPYTORIO_ITEM_CATALOG).length,
    catalogKeysBefore,
    'CAPYTORIO_ITEM_CATALOG key count must remain unchanged after unknown Capypedia lookups'
  );
});

test('Classic multi-tile footprints (3x3, 2x2, 2x1/1x2): O(1) occupancy lookup, collision guard, splitter rotation, and 3-inserter perimeter loading', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // 1. Place 3x3 Assembling machine 1 at (0,0) -> covers x:0..2, z:0..2
  assert.equal(engine.placeMachine('assembling_machine_1', 0, 0, 0, 'electronic_circuit').ok, true);
  const asm = engine.machines.get(tileKey(0, 0))!;
  const asmFp = engine.getMachineFootprint(asm);
  assert.equal(asmFp.width, 3);
  assert.equal(asmFp.height, 3);

  // Every sub-tile resolves to the same assembler instance via getMachineAt()
  for (let dx = 0; dx < 3; dx++) {
    for (let dz = 0; dz < 3; dz++) {
      assert.equal(engine.getMachineAt(dx, dz), asm, `Sub-tile (${dx},${dz}) resolves to 3x3 assembler`);
    }
  }
  // Collision rejection on any overlapping sub-tile
  assert.equal(engine.placeMachine('transport_belt', 2, 2, 1).ok, false, 'Cannot place belt inside 3x3 sub-tile');
  assert.equal(engine.placeMachine('electric_furnace', 1, 2, 0).ok, false, 'Cannot place 3x3 electric furnace overlapping 3x3 corner');
  assert.deepEqual(getCapytorioFootprint('furnace', 'electric_furnace', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('furnace', 'stone_furnace', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('furnace', 'steel_furnace', 0), { width: 2, height: 2 });

  // 2. Perimeter loading: 3 inserters along the West edge (-1,0), (-1,1), (-1,2) all feed into the single 3x3 Assembler!
  engine.takeLandingPadItemsToPocket('iron_plate');
  assert.equal(engine.placeMachine('chest', -2, 0, 1).ok, true);
  assert.equal(engine.placeMachine('chest', -2, 1, 1).ok, true);
  assert.equal(engine.placeMachine('chest', -2, 2, 1).ok, true);
  engine.machines.get(tileKey(-2, 0))!.outputBuffer.iron_plate = 4;
  engine.machines.get(tileKey(-2, 1))!.outputBuffer.copper_cable = 6;
  engine.machines.get(tileKey(-2, 2))!.outputBuffer.copper_cable = 6;

  assert.equal(engine.placeMachine('inserter', -1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', -1, 1, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', -1, 2, 1).ok, true);
  // Power generator nearby
  assert.equal(engine.placeMachine('generator', 6, 0, 0).ok, true);
  engine.machines.get(tileKey(6, 0))!.inputBuffer.coal = 4;

  for (let i = 0; i < 160; i++) engine.step(0.05);
  assert.ok(
    (asm.outputBuffer.electronic_circuit ?? 0) >= 1,
    'Multiple side-by-side inserters along 3x3 perimeter feed ingredients into the same assembler'
  );

  // 3. 2x1 Splitter rotates to 1x2 when facing East, and rejects rotation when blocked
  assert.equal(engine.placeMachine('splitter', 0, 6, 0).ok, true); // North -> 2x1: (0,6) & (1,6)
  const sp = engine.machines.get(tileKey(0, 6))!;
  assert.equal(engine.getMachineFootprint(sp).width, 2);
  assert.equal(engine.getMachineFootprint(sp).height, 1);
  assert.equal(engine.getMachineAt(1, 6), sp);
  assert.equal(engine.getMachineAt(0, 7), undefined);

  // Rotate to East (dir=1) -> 1x2: (0,6) & (0,7)
  assert.equal(engine.rotateMachineAt(0, 6), 1);
  assert.equal(engine.getMachineFootprint(sp).width, 1);
  assert.equal(engine.getMachineFootprint(sp).height, 2);
  assert.equal(engine.getMachineAt(0, 7), sp);
  assert.equal(engine.getMachineAt(1, 6), undefined);

  // Block (1,6) with a chest -> rotating back to South (2x1) is rejected cleanly!
  assert.equal(engine.placeMachine('chest', 1, 6, 0).ok, true);
  assert.equal(engine.rotateMachineAt(0, 6), null, '2x1 splitter refuses rotation into occupied tile');
  assert.equal(sp.dir, 1);
});

test('2x1 Splitter Output Filter, Output Priority, and Input Priority route items deterministically', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // Place East-facing 1x2 Splitter at (2, 0) -> covers (2,0) [Left] & (2,1) [Right]
  // Inputs: belts at (1,0) & (1,1). Outputs: chests at (3,0) [Left] & (3,1) [Right]
  assert.equal(engine.placeMachine('belt', 1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 1, 1).ok, true);
  assert.equal(engine.placeMachine('splitter', 2, 0, 1).ok, true);
  assert.equal(engine.placeMachine('chest', 3, 0, 1).ok, true);
  assert.equal(engine.placeMachine('chest', 3, 1, 1).ok, true);

  // 1. Output Filter: filter iron_ore to Left output (3,0); all other items strictly go Right (3,1)
  assert.equal(
    engine.setSplitterConfigAt(2, 0, { outputPriority: 'left', filterItem: 'iron_ore' }),
    true
  );

  for (let i = 0; i < 4; i++) {
    engine.machines.get(tileKey(1, 0))!.beltItems.push({ item: 'iron_ore', lane: 0, progress: 0.99 });
    engine.machines.get(tileKey(1, 1))!.beltItems.push({ item: 'copper_ore', lane: 1, progress: 0.99 });
    for (let s = 0; s < 35; s++) engine.step(0.05);
  }

  const leftChest = engine.machines.get(tileKey(3, 0))!;
  const rightChest = engine.machines.get(tileKey(3, 1))!;
  assert.equal(leftChest.outputBuffer.iron_ore ?? 0, 4, 'Filtered iron_ore strictly exits Left');
  assert.equal(leftChest.outputBuffer.copper_ore ?? 0, 0, 'Non-matching copper_ore never enters filtered Left lane');
  assert.equal(rightChest.outputBuffer.copper_ore ?? 0, 4, 'Non-matching copper_ore strictly exits Right');
  assert.equal(rightChest.outputBuffer.iron_ore ?? 0, 0, 'Filtered iron_ore never spills to Right while Left is open');

  // 2. Output Priority (no filter): priority='right' routes everything to Right until full
  leftChest.outputBuffer = {};
  rightChest.outputBuffer = {};
  assert.equal(
    engine.setSplitterConfigAt(2, 0, { outputPriority: 'right', filterItem: null }),
    true
  );
  for (let i = 0; i < 4; i++) {
    engine.machines.get(tileKey(1, 0))!.beltItems.push({ item: 'coal', lane: 0, progress: 0.99 });
    for (let s = 0; s < 35; s++) engine.step(0.05);
  }
  assert.equal(rightChest.outputBuffer.coal ?? 0, 4, 'Output priority Right receives all items when clear');
  assert.equal(leftChest.outputBuffer.coal ?? 0, 0);
});

test('Inserter Whitelist/Blacklist Filters, Stack Size Limit, Long-Handed 2-Tile Reach, and Chest Red-Bar Slot Cap', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  assert.equal(engine.placeMachine('generator', 10, 10, 0).ok, true);
  engine.machines.get(tileKey(10, 10))!.inputBuffer.coal = 10;

  // 1. Whitelist Filter + Stack Size Limit
  assert.equal(engine.placeMachine('chest', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', 1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('chest', 2, 0, 1).ok, true);
  const srcChest = engine.machines.get(tileKey(0, 0))!;
  const dstChest = engine.machines.get(tileKey(2, 0))!;
  srcChest.outputBuffer.iron_ore = 10;
  srcChest.outputBuffer.copper_ore = 10;

  assert.equal(
    engine.setInserterConfigAt(1, 0, { filterMode: 'whitelist', filters: ['copper_ore'], stackLimit: 1 }),
    true
  );
  for (let s = 0; s < 120; s++) engine.step(0.05);
  assert.ok((dstChest.outputBuffer.copper_ore ?? 0) >= 2, 'Whitelisted copper_ore transferred');
  assert.equal(dstChest.outputBuffer.iron_ore ?? 0, 0, 'Non-whitelisted iron_ore ignored');

  // Switch to Blacklist copper_ore -> now moves iron_ore only
  dstChest.outputBuffer = {};
  const filterIns = engine.machines.get(tileKey(1, 0))!;
  filterIns.holdingItem = null;
  filterIns.inserterPhase = 'idle_pickup';
  assert.equal(
    engine.setInserterConfigAt(1, 0, { filterMode: 'blacklist', filters: ['copper_ore'] }),
    true
  );
  for (let s = 0; s < 120; s++) engine.step(0.05);
  assert.ok((dstChest.outputBuffer.iron_ore ?? 0) >= 2, 'Non-blacklisted iron_ore transferred');
  assert.equal(dstChest.outputBuffer.copper_ore ?? 0, 0, 'Blacklisted copper_ore blocked');

  // 2. Long-Handed Inserter true 2-tile reach (skips intermediate belt tiles at x=1 and x=3!)
  engine.takeLandingPadItemsToPocket('iron_plate');
  engine.addPocketItem('long_handed_inserter', 2);
  assert.equal(engine.placeMachine('chest', 0, 4, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 4, 0).ok, true);
  assert.equal(engine.placeMachine('long_handed_inserter', 2, 4, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 3, 4, 0).ok, true);
  assert.equal(engine.placeMachine('chest', 4, 4, 1).ok, true);

  engine.machines.get(tileKey(0, 4))!.outputBuffer.iron_plate = 6;
  const farDst = engine.machines.get(tileKey(4, 4))!;
  for (let s = 0; s < 120; s++) engine.step(0.05);
  assert.ok(
    (farDst.outputBuffer.iron_plate ?? 0) >= 2,
    'Long-handed inserter reaches 2 tiles behind (0,4) and drops 2 tiles ahead (4,4) over intermediate belts'
  );

  // 3. Chest Red-Bar Slot Limit: 1 slot = 1 authentic Factorio stack (50 stone)
  assert.equal(engine.placeMachine('chest', 0, 7, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', 1, 7, 1).ok, true);
  assert.equal(engine.placeMachine('chest', 2, 7, 1).ok, true);
  engine.machines.get(tileKey(0, 7))!.outputBuffer.stone = 25;
  assert.equal(engine.setChestSlotLimitAt(2, 7, 1), true); // 1 slot = 50 stone
  const cappedChest = engine.machines.get(tileKey(2, 7))!;
  cappedChest.outputBuffer.stone = 45;

  for (let s = 0; s < 300; s++) engine.step(0.05);
  assert.equal(
    cappedChest.outputBuffer.stone ?? 0,
    50,
    'Red-bar 1-slot limit caps chest strictly at 1 authentic stack (50 stone)'
  );
});

test('Entity Settings Copy & Paste (Shift+RClick / Shift+LClick) works for assemblers, splitters, inserters, and chests with Undo/Redo', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // Assembler recipe copy/paste
  assert.equal(engine.placeMachine('assembling_machine_1', 0, 0, 0, 'copper_cable').ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 4, 0, 0, 'iron_gear_wheel').ok, true);
  const copyAsm = engine.copyEntitySettingsAt(1, 1); // Sub-tile copy
  assert.equal(copyAsm.ok, true);
  const pasteAsm = engine.pasteEntitySettingsAt(5, 1); // Sub-tile paste
  assert.equal(pasteAsm.ok, true);
  assert.equal(engine.machines.get(tileKey(4, 0))?.recipeId, 'copper_cable');

  // Undo reverts pasted settings cleanly
  assert.equal(engine.undoLastAction().ok, true);
  assert.equal(engine.machines.get(tileKey(4, 0))?.recipeId, 'iron_gear_wheel');
  assert.equal(engine.redoLastAction().ok, true);
  assert.equal(engine.machines.get(tileKey(4, 0))?.recipeId, 'copper_cable');

  // Splitter filter & priority copy/paste
  assert.equal(engine.placeMachine('splitter', 0, 5, 0).ok, true);
  assert.equal(engine.placeMachine('splitter', 4, 5, 0).ok, true);
  engine.setSplitterConfigAt(0, 5, {
    inputPriority: 'left',
    outputPriority: 'right',
    filterItem: 'iron_plate',
  });
  assert.equal(engine.copyEntitySettingsAt(0, 5).ok, true);
  assert.equal(engine.pasteEntitySettingsAt(4, 5).ok, true);
  const sp2 = engine.machines.get(tileKey(4, 5))!;
  assert.equal(sp2.splitterInputPriority, 'left');
  assert.equal(sp2.splitterOutputPriority, 'right');
  assert.equal(sp2.splitterFilterItem, 'iron_plate');

  // Chest red-bar slot limit copy/paste
  assert.equal(engine.placeMachine('iron_chest', 0, 8, 0).ok, true);
  assert.equal(engine.placeMachine('iron_chest', 2, 8, 0).ok, true);
  engine.setChestSlotLimitAt(0, 8, 3);
  assert.equal(engine.copyEntitySettingsAt(0, 8).ok, true);
  assert.equal(engine.pasteEntitySettingsAt(2, 8).ok, true);
  assert.equal(engine.machines.get(tileKey(2, 8))?.chestSlotLimit, 3);
});

test('Real-time recursive hand-crafting queue auto-queues intermediates, completes on step(), preserves surplus, and refunds 100% on cancel', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // Isolate pocket inventory via public hydrate() so automation_science_pack MUST recursively craft iron_gear_wheel
  const baseState = engine.serialize();
  baseState.player.pocketItems = { iron_plate: 20, copper_plate: 10 };
  engine.hydrate(baseState);

  const ironInit = engine.getPocketItemCount('iron_plate');
  const copperInit = engine.getPocketItemCount('copper_plate');
  assert.equal(ironInit, 20);
  assert.equal(copperInit, 10);

  // 1. Queue 1x Automation science pack (needs 1 copper_plate + 1 iron_gear_wheel; iron_gear_wheel needs 2 iron_plate -> yields 1)
  const qSci = engine.enqueuePocketCraft('automation_science_pack', 1);
  assert.equal(qSci.ok, true, 'Recursive craft succeeds using raw iron plates for intermediate iron_gear_wheel');
  assert.equal(engine.craftingQueue.length, 2, 'Intermediate iron_gear_wheel queued before automation_science_pack');
  assert.equal(engine.craftingQueue[0].resultId, 'iron_gear_wheel');
  assert.equal(engine.craftingQueue[1].resultId, 'automation_science_pack');
  assert.equal(engine.getPocketItemCount('iron_plate'), ironInit - 2, '2 iron plates reserved upfront');
  assert.equal(engine.getPocketItemCount('copper_plate'), copperInit - 1, '1 copper plate reserved upfront');

  for (let i = 0; i < 200; i++) engine.step(0.05);
  assert.equal(engine.craftingQueue.length, 0);
  assert.equal(engine.getPocketItemCount('automation_science_pack'), 1, 'Completed science pack added to pocket');
  assert.equal(engine.getPocketItemCount('iron_gear_wheel'), 0, 'Exact 1:1 iron_gear_wheel consumed by automation_science_pack');

  // 2. Multi-output surplus test: 1x Electronic circuit needs 1 iron_plate + 3 copper_cable
  //    (copper_cable yields 2 per 1 copper_plate -> 2 batches = 4 cables -> 1 surplus copper_cable!)
  const ironBeforeCirc = engine.getPocketItemCount('iron_plate');
  const copperBeforeCirc = engine.getPocketItemCount('copper_plate');
  const qRes = engine.enqueuePocketCraft('electronic_circuit', 1);
  assert.equal(qRes.ok, true);
  assert.equal(engine.craftingQueue.length, 2, 'Intermediate copper_cable queued before electronic_circuit');
  assert.equal(engine.craftingQueue[0].resultId, 'copper_cable');
  assert.equal(engine.craftingQueue[1].resultId, 'electronic_circuit');
  assert.equal(engine.getPocketItemCount('iron_plate'), ironBeforeCirc - 1);
  assert.equal(engine.getPocketItemCount('copper_plate'), copperBeforeCirc - 2);

  for (let i = 0; i < 200; i++) engine.step(0.05);
  assert.equal(engine.craftingQueue.length, 0);
  assert.equal(engine.getPocketItemCount('electronic_circuit'), 1, 'Completed electronic_circuit added to pocket');
  assert.equal(
    engine.getPocketItemCount('copper_cable'),
    1,
    'Surplus copper_cable (4 yielded - 3 consumed) delivered to pocket with zero loss'
  );

  // Queue 2 independent electronic_circuit orders:
  // order #1 reuses 1 surplus copper_cable + crafts 1 batch (2 cables) = 2 queue items [cable(1), circuit],
  // order #2 crafts 2 batches (4 cables) = 2 queue items [cable(2), circuit] -> 4 total!
  const ironBefore = engine.getPocketItemCount('iron_plate');
  const copperBefore = engine.getPocketItemCount('copper_plate');
  const q2 = engine.enqueuePocketCraft('electronic_circuit', 2);
  assert.equal(q2.ok, true);
  assert.equal(engine.craftingQueue.length, 4);
  assert.equal(engine.getPocketItemCount('copper_cable'), 0, 'Surplus copper_cable reserved by order #1');
  assert.equal(engine.getPocketItemCount('iron_plate'), ironBefore - 2);
  assert.equal(engine.getPocketItemCount('copper_plate'), copperBefore - 3);

  // Cancel first order (cable#1 + circuit#1) -> refunds 1 surplus copper_cable + 1 copper_plate + 1 iron_plate
  const cancel1 = engine.cancelCraftQueueItem(engine.craftingQueue[0].uid);
  assert.equal(cancel1.ok, true);
  assert.equal(cancel1.cancelledCount, 2);
  assert.equal(engine.craftingQueue.length, 2);
  assert.equal(engine.getPocketItemCount('copper_cable'), 1, 'Order #1 surplus copper_cable refunded');
  assert.equal(engine.getPocketItemCount('copper_plate'), copperBefore - 2);

  // Cancel second order (cable#2 + circuit#2) -> queue drains & 100% of raw ingredients are refunded!
  const cancel2 = engine.cancelCraftQueueItem(engine.craftingQueue[0].uid);
  assert.equal(cancel2.ok, true);
  assert.equal(cancel2.cancelledCount, 2);
  assert.equal(engine.craftingQueue.length, 0);
  assert.equal(engine.getPocketItemCount('iron_plate'), ironBefore, '100% iron plates refunded on cancel');
  assert.equal(engine.getPocketItemCount('copper_plate'), copperBefore, '100% copper plates refunded on cancel');
  assert.equal(engine.getPocketItemCount('copper_cable'), 1, 'Original surplus copper_cable preserved');
});

test('Capytorio3DRenderer centers multi-tile models cleanly and syncs Alt-Mode overlay sprites without leaks', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  assert.equal(engine.placeMachine('assembling_machine_1', 0, 0, 0, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 4, 0, 0).ok, true);
  assert.equal(engine.placeMachine('splitter', 0, 4, 0).ok, true);
  engine.setSplitterConfigAt(0, 4, { outputPriority: 'left', filterItem: 'iron_ore' });

  const renderer = new Capytorio3DRenderer();
  try {
    // Alt-Mode defaults to ON
    assert.equal(engine.altModeEnabled, true);
    renderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.0, true, 28);

    const altRoot = renderer.root.getObjectByName('CapytorioAltModeRoot');
    assert.ok(altRoot, 'Alt-Mode sprite root exists in 3D scene');
    assert.equal(altRoot.visible, true);
    assert.equal(renderer.hasVisibleAltOverlay(), true, 'Reports visible crisp Alt-Mode overlay');
    assert.ok(altRoot.children.length > 0, 'Alt-Mode sprites pooled');
    const firstSprite = altRoot.children[0] as THREE.Sprite;
    assert.equal(firstSprite.layers.mask, 1 << 2, 'Alt-Mode sprite isolated on Layer 2 (post-PP crisp overlay)');
    assert.equal(firstSprite.material.toneMapped, false, 'Alt-Mode sprite bypasses tone mapping');
    assert.equal(firstSprite.material.fog, false, 'Alt-Mode sprite bypasses atmospheric fog');

    // Toggle Alt-Mode OFF -> hides overlay cleanly
    assert.equal(engine.toggleAltMode(), false);
    renderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.1, true, 28);
    assert.equal(altRoot.visible, false, 'Alt-Mode overlay hides when toggled OFF');
    assert.equal(renderer.hasVisibleAltOverlay(), false, 'Reports hidden Alt-Mode overlay when toggled OFF');

    // Toggle back ON
    assert.equal(engine.toggleAltMode(), true);
    renderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.2, true, 28);
    assert.equal(altRoot.visible, true);
    assert.equal(renderer.hasVisibleAltOverlay(), true);
  } finally {
    renderer.dispose();
  }
});

test('Capytorio procedural audio helpers classify placement profiles and scale ambient mix safely', () => {
  assert.equal(selectCapytorioPlacementProfile('belt'), 'belt');
  assert.equal(selectCapytorioPlacementProfile('tunnel'), 'belt');
  assert.equal(selectCapytorioPlacementProfile('splitter'), 'belt');
  assert.equal(selectCapytorioPlacementProfile('inserter'), 'servo');
  assert.equal(selectCapytorioPlacementProfile('chest'), 'crate');
  assert.equal(selectCapytorioPlacementProfile('assembler'), 'heavy');
  assert.equal(selectCapytorioPlacementProfile('furnace'), 'heavy');
  assert.equal(selectCapytorioPlacementProfile('drill'), 'heavy');
  assert.equal(selectCapytorioPlacementProfile('generator'), 'heavy');
  assert.equal(selectCapytorioPlacementProfile('lab'), 'heavy');

  // Ambient mix silences outside Capytorio, when muted, or with zero active machines
  assert.equal(computeCapytorioAmbientMix(12, 1.0, false, false).targetGain, 0);
  assert.equal(computeCapytorioAmbientMix(12, 1.0, true, true).targetGain, 0);
  assert.equal(computeCapytorioAmbientMix(0, 1.0, true, false).targetGain, 0);

  // Active machines smoothly ramp gain & frequency while capping cleanly for large factories
  const small = computeCapytorioAmbientMix(2, 1.0, true, false);
  const large = computeCapytorioAmbientMix(40, 1.0, true, false);
  const brownout = computeCapytorioAmbientMix(10, 0.2, true, false);
  assert.ok(small.targetGain > 0 && small.targetGain < large.targetGain, 'Larger factory produces richer hum');
  assert.ok(large.targetGain <= 0.04, 'Ambient gain stays subtle and non-fatiguing');
  assert.ok(brownout.humHz < large.humHz, 'Low power efficiency drops turbine hum pitch');
  assert.ok(brownout.filterHz < large.filterHz, 'Low power efficiency softens filter cutoff');
});

test('Capytorio3DRenderer builds all 9 upgraded composite archetypes with live mechanical animations', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // Ensure every archetype starter building has pocket stock available for placement
  const archetypes: CapytorioMachineType[] = [
    'drill',
    'furnace',
    'assembler',
    'generator',
    'lab',
    'splitter',
    'tunnel',
    'chest',
    'inserter',
  ];
  for (const mType of archetypes) {
    engine.addPocketItem(CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[mType], 5);
  }

  // Place all remaining 8 composite machine types on non-overlapping guaranteed dry starter clearing coordinates
  const placements: Array<[string, number, number]> = [
    ['electric_furnace', 1, -2],
    ['assembling_machine_1', 5, -2],
    ['steam_engine', -4, -2],
    ['lab', -8, -2],
    ['splitter', 0, 3],
    ['underground_belt', 3, 3],
    ['iron_chest', 5, 3],
    ['inserter', 7, 3],
  ];
  for (const [toolId, gx, gz] of placements) {
    assert.equal(engine.placeMachine(toolId, gx, gz, 0).ok, true, `Placed ${toolId}`);
  }

  // Locate a nearby ore tile that does not overlap the 8 placed buildings
  let oreGx = 0;
  let oreGz = 0;
  let foundOre = false;
  for (let r = 0; r <= 32 && !foundOre; r++) {
    for (let dx = -r; dx <= r && !foundOre; dx++) {
      for (let dz = -r; dz <= r && !foundOre; dz++) {
        if (
          engine.findFirstOreInFootprint(dx, dz, 3, 3) &&
          engine.placeMachine('electric_mining_drill', dx, dz, 0).ok
        ) {
          oreGx = dx;
          oreGz = dz;
          foundOre = true;
        }
      }
    }
  }
  assert.equal(foundOre, true, `Found ore patch for drill placement at (${oreGx},${oreGz})`);

  // Activate generator, assembler, lab, and inserter hold state so all sub-parts animate
  const gen = engine.machines.get(tileKey(-4, -2))!;
  gen.fuelTimer = 25;
  const asm = engine.machines.get(tileKey(5, -2))!;
  asm.recipeId = 'iron_gear_wheel';
  asm.craftProgress = 0.45;
  const lab = engine.machines.get(tileKey(-8, -2))!;
  lab.craftProgress = 0.5;
  const ins = engine.machines.get(tileKey(7, 3))!;
  ins.holdingItem = 'iron_plate';

  const renderer = new Capytorio3DRenderer();
  try {
    const cx = capytorioGridToWorldX(0);
    const cz = capytorioGridToWorldZ(0);
    renderer.sync(engine, cx, cz, 0.016, 1.0, true, 32);

    const activeGroups = (renderer as unknown as { activeMachineGroups: Map<string, THREE.Group> }).activeMachineGroups;
    const asmGroup = activeGroups.get(tileKey(5, -2))!;
    const labGroup = activeGroups.get(tileKey(-8, -2))!;
    const insGroup = activeGroups.get(tileKey(7, 3))!;
    const genGroup = activeGroups.get(tileKey(-4, -2))!;
    assert.ok(asmGroup.userData.gearA && asmGroup.userData.gearB && asmGroup.userData.pressHead, 'Assembler has meshing gears and stamping press');
    assert.ok(labGroup.userData.labRingA && labGroup.userData.labRingB, 'Lab has dual orbital gyro rings');
    assert.ok(insGroup.userData.jawL && insGroup.userData.jawR, 'Inserter has articulated pneumatic jaws');
    assert.ok(genGroup.userData.flywheel, 'Generator has spoked brass flywheel');

    const gearA0 = (asmGroup.userData.gearA as THREE.Object3D).rotation.y;
    const ringA0 = (labGroup.userData.labRingA as THREE.Object3D).rotation.x;
    const fw0 = (genGroup.userData.flywheel as THREE.Object3D).rotation.x;
    const jawClampedX = (insGroup.userData.jawL as THREE.Object3D).position.x;

    // Release inserter item and advance time -> animations update cleanly
    ins.holdingItem = null;
    renderer.sync(engine, cx, cz, 0.016, 2.25, true, 32);

    assert.notEqual((asmGroup.userData.gearA as THREE.Object3D).rotation.y, gearA0, 'Assembler toothed gear rotates');
    assert.notEqual((labGroup.userData.labRingA as THREE.Object3D).rotation.x, ringA0, 'Lab gyro ring rotates');
    assert.notEqual((genGroup.userData.flywheel as THREE.Object3D).rotation.x, fw0, 'Generator spoked flywheel spins');
    assert.ok(
      Math.abs((insGroup.userData.jawL as THREE.Object3D).position.x) > Math.abs(jawClampedX),
      'Inserter pincer jaws open wider when empty vs clamped on held item'
    );
  } finally {
    renderer.dispose();
  }
});

test('Capytorio terrain generator creates lakes, rivers, and oceans while keeping starter plain dry and guarding water placement', () => {
  // 1. Starter plain (r <= 12.6) is strictly dry buildable land
  for (let gx = -12; gx <= 12; gx++) {
    for (let gz = -12; gz <= 12; gz++) {
      if (Math.hypot(gx, gz) <= 12.6) {
        const detail = sampleCapytorioTerrainDetail(gx, gz);
        assert.equal(detail.isWater, false, `Starter tile (${gx},${gz}) must stay dry`);
      }
    }
  }

  // 2. Scan surrounding Capys World region (-140..140) and verify authentic Factorio water & biome tiles exist
  const counts: Record<string, number> = {
    lush_grass: 0,
    grass: 0,
    dirt: 0,
    sand: 0,
    red_desert: 0,
    lake: 0,
    ocean: 0,
  };
  let sampleLakeTile: [number, number] | null = null;
  let sampleOceanTile: [number, number] | null = null;
  let sampleSandTile: [number, number] | null = null;

  for (let gx = -140; gx <= 140; gx += 2) {
    for (let gz = -140; gz <= 140; gz += 2) {
      const d = sampleCapytorioTerrainDetail(gx, gz);
      counts[d.type] = (counts[d.type] ?? 0) + 1;
      if (d.isWater) {
        assert.ok(d.elevationY <= -0.2, `Water tile (${gx},${gz}) must recess below water plane`);
        assert.ok(d.waterDepth > 0, `Water tile (${gx},${gz}) must have positive depth`);
        // Zero ores or trees spawn underwater
        assert.equal(sampleCapytorioBaseResource(gx, gz), null, `No ore should spawn underwater at (${gx},${gz})`);
        assert.equal(sampleCapytorioTreeAt(gx, gz), false, `No tree should spawn underwater at (${gx},${gz})`);
      } else if (d.type === 'sand') {
        if (!sampleSandTile) sampleSandTile = [gx, gz];
      }
      if (d.type === 'lake' && !sampleLakeTile) sampleLakeTile = [gx, gz];
      if (d.type === 'ocean' && !sampleOceanTile) sampleOceanTile = [gx, gz];
    }
  }

  assert.ok(counts.grass + counts.lush_grass > 100, 'Expected abundant temperate & lush grass');
  assert.ok(counts.dirt > 100, 'Expected Capys World dirt tiles');
  assert.ok(counts.sand > 10, 'Expected sandy desert/beach tiles');
  assert.ok(counts.lake > 10, 'Expected inland freshwater water tiles');
  assert.ok(counts.ocean > 50, 'Expected deep water ocean basins');
  assert.ok(sampleLakeTile && sampleOceanTile && sampleSandTile);

  // 3. Water blocks land machines while permitting offshore_pump
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('offshore_pump', 2);
  const [lakeX, lakeZ] = sampleLakeTile!;
  const [oceanX, oceanZ] = sampleOceanTile!;
  const [sandX, sandZ] = sampleSandTile!;

  const blockedBelt = engine.placeMachine('belt', lakeX, lakeZ, 0);
  assert.equal(blockedBelt.ok, false, 'Belt cannot be placed on lake water');
  assert.match(blockedBelt.reason ?? '', /water/i);

  const blockedAsm = engine.placeMachine('assembler', oceanX, oceanZ, 0);
  assert.equal(blockedAsm.ok, false, 'Assembler cannot be placed on ocean water');

  // Authentic Factorio shoreline rule: Offshore pump places on a dry shoreline tile adjacent to water
  let shoreTile: [number, number] | null = null;
  for (let gx = -120; gx <= 120 && !shoreTile; gx++) {
    for (let gz = -120; gz <= 120 && !shoreTile; gz++) {
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) continue;
      if (
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz - 1)) ||
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + 1, gz)) ||
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz + 1)) ||
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx - 1, gz))
      ) {
        shoreTile = [gx, gz];
      }
    }
  }
  assert.ok(shoreTile, 'Found shoreline tile adjacent to water');
  const okPump = engine.placeMachine('offshore_pump', shoreTile![0], shoreTile![1], 0);
  assert.equal(okPump.ok, true, 'Offshore pump can be placed on shoreline adjacent to water');

  // 4. Tile inspection reports accurate hydrology labels
  const lakeInspect = engine.inspectTileSnapshot(lakeX, lakeZ);
  assert.equal(lakeInspect.terrainName, 'Freshwater Lake');
  const oceanInspect = engine.inspectTileSnapshot(oceanX, oceanZ);
  assert.equal(oceanInspect.terrainName, 'Deep Ocean');
  const sandInspect = engine.inspectTileSnapshot(sandX, sandZ);
  assert.equal(sandInspect.terrainName, 'Golden Sand');

  // 5. Capytorio3DRenderer syncs terrain & water decks cleanly across close, strategic, and high-altitude zooms
  const renderer = new Capytorio3DRenderer();
  try {
    const cx = capytorioGridToWorldX(0);
    const cz = capytorioGridToWorldZ(0);
    renderer.sync(engine, cx, cz, 0.016, 1.0, true, 32);
    renderer.sync(engine, cx, cz, 0.016, 2.0, true, 180);
    renderer.sync(engine, cx, cz, 0.016, 3.0, true, 520);
  } finally {
    renderer.dispose();
  }
});

test('Factorio blueprint codec round-trips single 0e... blueprints, settings, multi-tile footprints, and 1.1/2.0 directions', async () => {
  const entries = [
    {
      dx: 0,
      dz: 0,
      baseType: 'assembler' as const,
      toolId: 'assembling_machine_2',
      dir: 1 as const,
      recipeId: 'iron_gear_wheel' as const,
    },
    {
      dx: 3,
      dz: 1,
      baseType: 'inserter' as const,
      toolId: 'fast_inserter',
      dir: 2 as const,
      inserterFilterMode: 'blacklist' as const,
      inserterFilters: ['iron_plate' as const, 'electronic_circuit' as const],
      inserterStackLimit: 3,
    },
    {
      dx: 4,
      dz: 0,
      baseType: 'splitter' as const,
      toolId: 'splitter',
      dir: 0 as const,
      splitterInputPriority: 'left' as const,
      splitterOutputPriority: 'right' as const,
      splitterFilterItem: 'copper_plate' as const,
    },
    {
      dx: 4,
      dz: 2,
      baseType: 'chest' as const,
      toolId: 'iron_chest',
      dir: 0 as const,
      chestSlotLimit: 4,
    },
    {
      dx: 6,
      dz: 0,
      baseType: 'drill' as const,
      toolId: 'electric_mining_drill',
      dir: 3 as const,
    },
  ];

  const encoded = await encodeFactorioBlueprintString({
    label: 'Gear Test Module',
    entries,
  });
  assert.ok(encoded.startsWith('0e'), `Expected Factorio 0e... prefix, got ${encoded.slice(0, 6)}`);

  const decoded = await decodeFactorioBlueprintString(encoded);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.kind, 'blueprint');
  assert.equal(decoded.blueprints.length, 1);
  assert.equal(decoded.skippedTotalCount, 0);

  const bp = decoded.blueprints[0];
  assert.equal(bp.label, 'Gear Test Module');
  assert.equal(bp.entries.length, entries.length);

  const asm = bp.entries.find((e) => e.toolId === 'assembling_machine_2');
  assert.ok(asm);
  assert.equal(asm.dx, 0);
  assert.equal(asm.dz, 0);
  assert.equal(asm.dir, 1);
  assert.equal(asm.recipeId, 'iron_gear_wheel');

  const ins = bp.entries.find((e) => e.toolId === 'fast_inserter');
  assert.ok(ins);
  assert.equal(ins.dx, 3);
  assert.equal(ins.dz, 1);
  assert.equal(ins.dir, 2);
  assert.equal(ins.inserterFilterMode, 'blacklist');
  assert.deepEqual(ins.inserterFilters, ['iron_plate', 'electronic_circuit']);
  assert.equal(ins.inserterStackLimit, 3);

  const spl = bp.entries.find((e) => e.toolId === 'splitter');
  assert.ok(spl);
  assert.equal(spl.splitterInputPriority, 'left');
  assert.equal(spl.splitterOutputPriority, 'right');
  assert.equal(spl.splitterFilterItem, 'copper_plate');

  const chest = bp.entries.find((e) => e.toolId === 'iron_chest');
  assert.ok(chest);
  assert.equal(chest.chestSlotLimit, 4);

  const drill = bp.entries.find((e) => e.toolId === 'electric_mining_drill');
  assert.ok(drill);
  assert.equal(drill.dx, 6);
  assert.equal(drill.dz, 0);
  assert.equal(drill.dir, 3);

  // Factorio 2.0 raw JSON with 16-way directions (0/4/8/12) and object filters
  const factorio20Json = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Factorio 2.0 Belt Line',
      version: 562949958139904,
      entities: [
        { entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 }, direction: 4 },
        { entity_number: 2, name: 'transport-belt', position: { x: 1.5, y: 0.5 }, direction: 8 },
        {
          entity_number: 3,
          name: 'fast-inserter',
          position: { x: 2.5, y: 0.5 },
          direction: 12,
          filters: [{ index: 1, name: 'iron-gear-wheel' }],
        },
      ],
    },
  });
  const dec20 = await decodeFactorioBlueprintString(factorio20Json);
  assert.equal(dec20.ok, true);
  assert.equal(dec20.blueprints[0].entries[0].dir, 1);
  assert.equal(dec20.blueprints[0].entries[1].dir, 2);
  assert.equal(dec20.blueprints[0].entries[2].dir, 3);
  assert.deepEqual(dec20.blueprints[0].entries[2].inserterFilters, ['iron_gear_wheel']);
});

test('Factorio blueprint import uses exact matches only, warns on skipped entities, and rejects empty/corrupt strings', async () => {
  const mixedPayload = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Mixed Vanilla + Modded',
      version: 281479278886912,
      entities: [
        { entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 }, direction: 2 },
        { entity_number: 2, name: 'se-space-elevator', position: { x: 4, y: 4 } },
        { entity_number: 3, name: 'bob-beacon-3', position: { x: 6, y: 6 } },
        { entity_number: 4, name: 'bob-beacon-3', position: { x: 8, y: 6 } },
        { entity_number: 5, name: 'kr-crusher', position: { x: 10, y: 6 } },
        {
          entity_number: 6,
          name: 'assembling-machine-1',
          position: { x: 2.5, y: 1.5 },
          recipe: 'electronic-circuit',
        },
      ],
    },
  });

  const engine = new CapytorioFactoryEngine();
  const res = await engine.importFactorioBlueprintString(mixedPayload);
  assert.equal(res.ok, true);
  assert.equal(res.importedEntityCount, 2);
  assert.equal(res.skippedTotalCount, 4);
  assert.equal(res.addedIds.length, 1);
  assert.equal(engine.blueprintLibrary.length, 1);
  assert.equal(engine.blueprintLibrary[0].sourceMode, 'import');
  assert.equal(engine.clipboardToolState, 'paste');

  const skipMap = new Map(res.skippedEntities.map((s) => [s.name, s.count]));
  assert.equal(skipMap.get('bob-beacon-3'), 2);
  assert.equal(skipMap.get('se-space-elevator'), 1);
  assert.equal(skipMap.get('kr-crusher'), 1);

  // 100% unsupported entities returns ok: false with skipped report
  const unsupportedOnly = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Modded Only',
      entities: [
        { entity_number: 1, name: 'kr-crusher', position: { x: 0, y: 0 } },
        { entity_number: 2, name: 'se-space-elevator', position: { x: 2, y: 0 } },
      ],
    },
  });
  const failRes = await engine.importFactorioBlueprintString(unsupportedOnly);
  assert.equal(failRes.ok, false);
  assert.equal(failRes.skippedTotalCount, 2);
  assert.match(failRes.error ?? '', /No supported/i);

  // Malformed string returns ok: false
  const badRes = await engine.importFactorioBlueprintString('0eNOT_VALID_BASE64!!!');
  assert.equal(badRes.ok, false);
  assert.ok((badRes.error ?? '').length > 0);
});

test('Factorio Blueprint Book (including nested books) imports every blueprint and exports cleanly', async () => {
  const nestedBookPayload = JSON.stringify({
    blueprint_book: {
      item: 'blueprint-book',
      label: 'Capytorio Master Book',
      active_index: 0,
      version: 281479278886912,
      blueprints: [
        {
          index: 0,
          blueprint: {
            item: 'blueprint',
            label: 'Smelter Pair',
            entities: [
              { entity_number: 1, name: 'stone-furnace', position: { x: 1, y: 1 }, direction: 4 },
              { entity_number: 2, name: 'transport-belt', position: { x: 1.5, y: 2.5 }, direction: 2 },
            ],
          },
        },
        {
          index: 1,
          blueprint_book: {
            item: 'blueprint-book',
            label: 'Nested Logistics',
            blueprints: [
              {
                index: 0,
                blueprint: {
                  item: 'blueprint',
                  label: 'Belt Bus',
                  entities: [
                    { entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 }, direction: 2 },
                    { entity_number: 2, name: 'splitter', position: { x: 1.5, y: 1 }, direction: 2 },
                    { entity_number: 3, name: 'kr-crusher', position: { x: 5, y: 5 } },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  });

  const engine = new CapytorioFactoryEngine();
  const imported = await engine.importFactorioBlueprintString(nestedBookPayload);
  assert.equal(imported.ok, true);
  assert.equal(imported.kind, 'blueprint_book');
  assert.equal(imported.bookLabel, 'Capytorio Master Book');
  assert.equal(imported.blueprints.length, 2);
  assert.equal(imported.importedEntityCount, 4);
  assert.equal(imported.skippedTotalCount, 1);
  assert.equal(engine.blueprintLibrary.length, 2);
  assert.equal(engine.blueprintLibrary[0].label, 'Smelter Pair');
  assert.equal(engine.blueprintLibrary[1].label, 'Nested Logistics / Belt Bus');

  // Round-trip export of the Blueprint Library as a 0e... Factorio blueprint_book
  const exportedBook = await engine.exportBlueprintLibraryAsFactorioBookString('Exported Capy Book');
  assert.equal(exportedBook.ok, true);
  assert.ok(exportedBook.encoded.startsWith('0e'));
  assert.equal(exportedBook.blueprintCount, 2);
  assert.equal(exportedBook.entityCount, 4);

  const redecoded = await decodeFactorioBlueprintString(exportedBook.encoded);
  assert.equal(redecoded.ok, true);
  assert.equal(redecoded.kind, 'blueprint_book');
  assert.equal(redecoded.bookLabel, 'Exported Capy Book');
  assert.equal(redecoded.blueprints.length, 2);
  assert.equal(redecoded.importedEntityCount, 4);

  // Also test standalone encodeFactorioBlueprintBookString directly
  const preset = createSampleStarterMallBlueprint();
  const directBook = await encodeFactorioBlueprintBookString([preset], 'Preset Book');
  assert.ok(directBook.startsWith('0e'));
  const directDec = await decodeFactorioBlueprintString(directBook);
  assert.equal(directDec.ok, true);
  assert.equal(directDec.kind, 'blueprint_book');
  assert.equal(directDec.blueprints.length, 1);
});

test('Starter Mall sample factory builds cleanly on demand, produces Belts, Inserters & Circuits, exports to 0e..., and rolls back via Undo', async () => {
  const engine = new CapytorioFactoryEngine();
  assert.equal(engine.machines.size, 0, 'Fresh starter world stays blank until user builds sample mall');
  assert.equal(engine.presetBlueprints.length, 1);
  assert.equal(engine.presetBlueprints[0].id, 'preset_starter_mall');

  const expectedCount = getSampleStarterMallAbsoluteEntries().length;
  const built = engine.buildSampleStarterMall();
  assert.equal(built.ok, true);
  assert.equal(built.placedCount, expectedCount, `All ${expectedCount} Starter Mall buildings must place cleanly`);
  assert.equal(engine.machines.size, expectedCount);
  assert.ok(
    engine.powerEfficiency >= 1.0,
    `Starter Mall coal power plant must supply >= 100% power (got ${engine.powerEfficiency})`
  );
  assert.ok(
    engine.powerSupplyMw > 40.0,
    `Starter Mall wired Steam Engines must contribute > 40 MW total grid capacity (got ${engine.powerSupplyMw})`
  );

  // Step factory simulation forward 240 seconds (2400 × 0.1s) at authentic 1.0x Factorio power satisfaction
  for (let i = 0; i < 2400; i++) {
    engine.step(0.1);
  }

  const beltChest = engine.getMachineAt(-4, 6);
  const inserterChest = engine.getMachineAt(7, 9);
  const circuitChest = engine.getMachineAt(11, 7);
  assert.ok(beltChest && beltChest.type === 'chest', 'Transport Belt output chest exists');
  assert.ok(inserterChest && inserterChest.type === 'chest', 'Inserter output chest exists');
  assert.ok(circuitChest && circuitChest.type === 'chest', 'Electronic Circuit output chest exists');

  const beltsMade = beltChest.outputBuffer.transport_belt ?? 0;
  const insertersMade = inserterChest.outputBuffer.inserter ?? 0;
  const circuitsMade = circuitChest.outputBuffer.electronic_circuit ?? 0;

  assert.ok(beltsMade > 0, `Expected automated transport_belt production, got ${beltsMade}`);
  assert.ok(insertersMade > 0, `Expected automated inserter production, got ${insertersMade}`);
  assert.ok(circuitsMade > 0, `Expected automated electronic_circuit production, got ${circuitsMade}`);

  // Export live Starter Mall factory to Factorio 0e... string and verify round-trip
  const factoryExport = await engine.exportFactoryToFactorioString('Live Starter Mall');
  assert.equal(factoryExport.ok, true);
  assert.ok(factoryExport.encoded.startsWith('0e'));
  assert.equal(factoryExport.entityCount, expectedCount);

  const redecoded = await decodeFactorioBlueprintString(factoryExport.encoded);
  assert.equal(redecoded.ok, true);
  assert.equal(redecoded.importedEntityCount, expectedCount);
  assert.equal(redecoded.skippedTotalCount, 0);

  // Single atomic Undo cleanly reverts the entire Starter Mall
  const undoRes = engine.undoLastAction();
  assert.equal(undoRes.ok, true);
  assert.equal(engine.machines.size, 0, 'Atomic Undo reverts every Starter Mall building cleanly');
});

test('Factorio blueprint decoder enforces 4 MB decompressed byte cap and rejects corrupt deflate streams without unhandled rejections', async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => {
    unhandled.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    // 1. Craft a tiny compressed zlib payload that inflates to ~4.5 MB (exceeds 4 MB cap)
    const bigPayload = new Uint8Array(4_500_000);
    bigPayload.fill(0x20); // highly compressible ASCII spaces
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    const writeDone = writer.write(bigPayload).then(() => writer.close());
    const reader = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    await writeDone;
    const compressed = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      compressed.set(c, offset);
      offset += c.byteLength;
    }
    const bombString = '0' + Buffer.from(compressed).toString('base64');

    const bombRes = await decodeFactorioBlueprintString(bombString);
    assert.equal(bombRes.ok, false, 'Oversized compressed payload must be rejected');
    assert.match(bombRes.error ?? '', /4 MB|exceeds maximum/i);

    // 2. Corrupt zlib header/body (valid base64, invalid deflate stream) must reject cleanly with zero unhandled rejections
    const corruptBytes = new Uint8Array([0x78, 0x9c, 0xff, 0xff, 0xde, 0xad, 0xbe, 0xef, 0x00, 0x01]);
    const corruptString = '0' + Buffer.from(corruptBytes).toString('base64');
    const corruptRes = await decodeFactorioBlueprintString(corruptString);
    assert.equal(corruptRes.ok, false, 'Corrupt deflate stream must fail cleanly');
    assert.ok((corruptRes.error ?? '').length > 0);

    // Flush microtask/macrotask turn to ensure no stray unhandled rejection fires
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(unhandled.length, 0, `Expected zero unhandled rejections, got ${unhandled.length}`);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('Capytorio3DRenderer maintains 128x128 tile-exact terrain deck resolution while preserving 320 m world width', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const groundDeckGeo = (renderer as unknown as { groundDeckGeo: THREE.PlaneGeometry }).groundDeckGeo;
    assert.ok(groundDeckGeo, 'groundDeckGeo exists');
    assert.equal(groundDeckGeo.parameters.widthSegments, 128);
    assert.equal(groundDeckGeo.parameters.heightSegments, 128);
    assert.equal(groundDeckGeo.parameters.width, 320);
    assert.equal(groundDeckGeo.parameters.height, 320);
    assert.equal(groundDeckGeo.attributes.position.count, 129 * 129);
  } finally {
    renderer.dispose();
  }
});

test('100% of CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE entries (including steam_turbine and 10 new infrastructure buildings) have craftable recipes', () => {
  const recipeResults = new Set(CAPYTORIO_RECIPES.map((r) => r.result));
  const missing: string[] = [];
  for (const itemId of Object.keys(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE)) {
    if (itemId === 'space_platform_hub') continue; // Deployed via space_platform_starter_pack
    if (!recipeResults.has(itemId)) {
      missing.push(itemId);
    }
  }
  assert.deepEqual(
    missing,
    [],
    `Expected all placeable buildings to have recipes, missing: ${missing.join(', ')}`
  );
  const turbineRec = RECIPE_BY_ID.get('steam_turbine');
  assert.ok(turbineRec, 'steam_turbine recipe is loaded from recipe.lua');
  assert.equal(
    turbineRec.requiredTechId,
    'nuclear_power',
    'nuclear_power unlocks steam_turbine'
  );
});

test('All 10 new infrastructure buildings place with exact footprints, round-trip through Factorio 0e blueprints, and refund 100% on demolish', async () => {
  const engine = new CapytorioFactoryEngine();
  const newBuildings: Array<{
    id: string;
    expectedW: number;
    expectedH: number;
    factorioName: string;
  }> = [
    { id: 'pipe', expectedW: 1, expectedH: 1, factorioName: 'pipe' },
    { id: 'pipe_to_ground', expectedW: 1, expectedH: 1, factorioName: 'pipe-to-ground' },
    { id: 'pump', expectedW: 1, expectedH: 2, factorioName: 'pump' },
    { id: 'oil_refinery', expectedW: 5, expectedH: 5, factorioName: 'oil-refinery' },
    { id: 'chemical_plant', expectedW: 3, expectedH: 3, factorioName: 'chemical-plant' },
    { id: 'rail', expectedW: 2, expectedH: 2, factorioName: 'straight-rail' },
    { id: 'train_stop', expectedW: 2, expectedH: 2, factorioName: 'train-stop' },
    { id: 'locomotive', expectedW: 2, expectedH: 6, factorioName: 'locomotive' },
    { id: 'cargo_wagon', expectedW: 2, expectedH: 6, factorioName: 'cargo-wagon' },
    { id: 'beeport', expectedW: 4, expectedH: 4, factorioName: 'beeport' },
  ];

  const placedCoords: Array<{ id: string; gx: number; gz: number }> = [];
  let cursorGx = 14;
  for (const spec of newBuildings) {
    engine.addPocketItem(spec.id, 3);
    const fpN = getCapytorioFootprint(
      CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[spec.id].baseType,
      spec.id,
      0
    );
    assert.equal(fpN.width, spec.expectedW, `${spec.id} North width`);
    assert.equal(fpN.height, spec.expectedH, `${spec.id} North height`);

    if (spec.expectedW !== spec.expectedH) {
      const fpE = getCapytorioFootprint(
        CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[spec.id].baseType,
        spec.id,
        1
      );
      assert.equal(fpE.width, spec.expectedH, `${spec.id} East width`);
      assert.equal(fpE.height, spec.expectedW, `${spec.id} East height`);
    }

    let placed = false;
    for (let gz = -12; gz <= 28 && !placed; gz += 4) {
      if (engine.canFootprintFit(cursorGx, gz, fpN.width, fpN.height)) {
        const res = engine.placeMachine(spec.id, cursorGx, gz, 0);
        assert.equal(res.ok, true, `Should place ${spec.id} at (${cursorGx}, ${gz})`);
        placedCoords.push({ id: spec.id, gx: cursorGx, gz });
        placed = true;
      }
    }
    assert.equal(placed, true, `Found clear spot for ${spec.id}`);
    cursorGx += Math.max(5, fpN.width + 2);
  }

  // Blueprint round-trip of all 10 new buildings
  const rawBlueprint = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'All 10 Infrastructure Buildings',
      entities: newBuildings.map((b, idx) => ({
        entity_number: idx + 1,
        name: b.factorioName,
        position: { x: idx * 5 + 0.5, y: 0.5 },
        direction: 0,
      })),
    },
  });
  const decoded = await decodeFactorioBlueprintString(rawBlueprint);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.importedEntityCount, 10);
  assert.equal(decoded.skippedTotalCount, 0);
  const reencoded = await encodeFactorioBlueprintString(decoded.blueprints[0]);
  assert.ok(reencoded.startsWith('0e'));
  const roundTripped = await decodeFactorioBlueprintString(reencoded);
  assert.equal(roundTripped.ok, true);
  assert.equal(roundTripped.importedEntityCount, 10);
  assert.deepEqual(
    roundTripped.blueprints[0].entries.map((e) => e.toolId).sort(),
    newBuildings.map((b) => b.id).sort()
  );

  // Demolish all 10 and confirm 100% pocket refund
  for (const p of placedCoords) {
    const before = engine.getPocketItemCount(p.id);
    const demolished = engine.demolishAt(p.gx, p.gz);
    assert.ok(demolished !== null, `Demolish ${p.id}`);
    assert.equal(engine.getPocketItemCount(p.id), before + 1, `100% refund for ${p.id}`);
  }
});

test('Modules socket into machines & beacons with real speed/efficiency/productivity effects, and repair_pack restores integrity + overclock', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('assembling_machine_2', 1);
  engine.addPocketItem('beacon', 1);
  engine.addPocketItem('speed_module', 2);
  engine.addPocketItem('efficiency_module', 1);
  engine.addPocketItem('productivity_module', 1);
  engine.addPocketItem('repair_pack', 2);

  let asmGx = 16;
  let asmGz = 0;
  for (let gx = 12; gx <= 40; gx += 4) {
    if (engine.canFootprintFit(gx, 0, 3, 3) && engine.canFootprintFit(gx + 4, 0, 3, 3)) {
      asmGx = gx;
      asmGz = 0;
      break;
    }
  }
  assert.equal(engine.placeMachine('assembling_machine_2', asmGx, asmGz, 0).ok, true);
  const asm = engine.getMachineAt(asmGx, asmGz)!;
  assert.ok(asm, 'Assembler placed');

  const baseMods = engine.computeMachineModuleModifiers(asm);
  assert.equal(baseMods.speedMult, 1);
  assert.equal(baseMods.powerMult, 1);
  assert.equal(baseMods.prodBonus, 0);

  // Socket 1 speed_module + 1 productivity_module
  assert.equal(engine.installModuleOnMachine(asmGx, asmGz, 'speed_module').ok, true);
  assert.equal(engine.installModuleOnMachine(asmGx, asmGz, 'productivity_module').ok, true);
  assert.equal(engine.getPocketItemCount('speed_module'), 1);
  assert.equal(engine.getPocketItemCount('productivity_module'), 0);
  const modDirect = engine.computeMachineModuleModifiers(asm);
  assert.ok(
    modDirect.speedMult > 1.05,
    `Speed boosted by speed_module (+0.20 - 0.10 = 1.10), got ${modDirect.speedMult}`
  );
  assert.ok(
    modDirect.prodBonus >= 0.04,
    `Productivity boosted by productivity_module (+4% Factorio 2.1.26), got ${modDirect.prodBonus}`
  );

  // Place nearby Beacon within 6 tiles and socket speed_module -> aura adds half-strength speed
  assert.equal(engine.placeMachine('beacon', asmGx + 4, asmGz, 0).ok, true);
  assert.equal(engine.installModuleOnMachine(asmGx + 4, asmGz, 'speed_module').ok, true);
  const modWithBeacon = engine.computeMachineModuleModifiers(asm);
  assert.ok(
    modWithBeacon.speedMult > modDirect.speedMult + 0.05,
    `Nearby beacon broadcasts speed aura (${modDirect.speedMult} -> ${modWithBeacon.speedMult})`
  );

  // Repair pack restores damaged integrity to 100 and grants 30s +20% tune-up overclock
  assert.equal(engine.damageMachineAt(asmGx, asmGz, 45), 55);
  assert.equal(asm.integrity, 55);
  const repairRes = engine.useRepairPackAt(asmGx, asmGz);
  assert.equal(repairRes.ok, true);
  assert.equal(repairRes.restored, 45);
  assert.equal(asm.integrity, 100);
  assert.ok((asm.overclockTimer ?? 0) >= 29.5);
  assert.equal(engine.getPocketItemCount('repair_pack'), 1);
  const modRepaired = engine.computeMachineModuleModifiers(asm);
  assert.ok(
    modRepaired.speedMult > modWithBeacon.speedMult + 0.15,
    'Repair overclock boosts speed by +20%'
  );

  // Demolishing machine refunds socketed modules too
  const speedBefore = engine.getPocketItemCount('speed_module');
  const prodBefore = engine.getPocketItemCount('productivity_module');
  assert.ok(engine.demolishAt(asmGx, asmGz) !== null);
  assert.equal(engine.getPocketItemCount('speed_module'), speedBefore + 1);
  assert.equal(engine.getPocketItemCount('productivity_module'), prodBefore + 1);
});

test('Capytorio3DRenderer constructs distinct procedural 3D meshes & ghosts for all 29 dedicated variants and calibrates all 16 item shapes at Y = 0', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const engine = new CapytorioFactoryEngine();
    const internal = renderer as unknown as {
      createCompositeMachineMesh: (type: string, variantItemId?: string) => THREE.Group;
      createGhostMachineGroup: (type: string, variantItemId?: string) => THREE.Group;
      itemGeosByShape: Record<string, THREE.BufferGeometry>;
    };

    // 1. All 64 dedicated building variants produce distinct meshKey groups & transparent ghosts
    assert.equal(DEDICATED_CAPYTORIO_VARIANT_MODELS.size, 64);
    const seenGeoSignatures = new Set<string>();
    for (const variantId of DEDICATED_CAPYTORIO_VARIANT_MODELS) {
      const mapping = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[variantId];
      assert.ok(mapping, `Variant ${variantId} exists in CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE`);
      const grp = internal.createCompositeMachineMesh(mapping.baseType, variantId);
      assert.equal(grp.userData.meshKey, variantId);
      if (variantId === 'burner_mining_drill') {
        assert.ok(grp.userData.asymmetricChute, 'burner_mining_drill must expose asymmetricChute for left/right flipping');
        assert.ok(grp.userData.asymmetricMirrorPart, 'burner_mining_drill must expose opposing firebox/smokestack mirror part');
        assert.ok(grp.userData.hearthMesh, 'burner_mining_drill must expose firebox hearthMesh');
      }
      if (variantId === 'gate') {
        assert.ok(grp.userData.gateLeaf, 'gate must expose gateLeaf for automated open/close animation');
      }
      let meshCount = 0;
      const geoUuids: string[] = [];
      grp.traverse((n) => {
        if (n instanceof THREE.Mesh) {
          meshCount++;
          geoUuids.push(n.geometry.uuid);
        }
      });
      assert.ok(
        meshCount >= 2,
        `Variant ${variantId} should compose multiple sub-meshes (got ${meshCount})`
      );
      seenGeoSignatures.add(geoUuids.sort().join(','));

      const ghost = internal.createGhostMachineGroup(mapping.baseType, variantId);
      assert.equal(ghost.userData.meshKey, variantId);
      assert.ok(
        ((ghost.userData.ghostPrimaryMeshes as THREE.Mesh[])?.length ?? 0) +
          ((ghost.userData.ghostAccentMeshes as THREE.Mesh[])?.length ?? 0) >=
          2,
        `Variant ${variantId} ghost converts sub-meshes cleanly`
      );
    }
    assert.equal(
      seenGeoSignatures.size,
      DEDICATED_CAPYTORIO_VARIANT_MODELS.size,
      'Every one of the 29 dedicated variants has a unique procedural geometry signature'
    );

    // 2. Verify live sync() animates beeport hovering drones, radar dish, sentry turret, and steam turbine
    engine.addPocketItem('beeport', 1);
    engine.addPocketItem('forager_bee', 4);
    engine.addPocketItem('radar', 1);
    engine.addPocketItem('laser_turret', 1);
    engine.addPocketItem('steam_turbine', 1);
    const spots: Array<{ id: string; gx: number; gz: number }> = [];
    let sx = 12;
    for (const vid of ['beeport', 'radar', 'laser_turret', 'steam_turbine']) {
      const fp = getCapytorioFootprint(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[vid].baseType, vid, 0);
      for (let gz = -4; gz <= 20; gz += 4) {
        if (engine.canFootprintFit(sx, gz, fp.width, fp.height)) {
          if (engine.placeMachine(vid, sx, gz, 0).ok) {
            spots.push({ id: vid, gx: sx, gz });
            break;
          }
        }
      }
      sx += 5;
    }
    assert.equal(spots.length, 4);
    renderer.sync(
      engine,
      capytorioGridToWorldX(18),
      capytorioGridToWorldZ(0),
      1 / 60,
      2.5,
      true,
      40
    );
    const activeMap = (renderer as unknown as { activeMachineGroups: Map<string, THREE.Group> })
      .activeMachineGroups;
    const roboSpot = spots.find((s) => s.id === 'beeport')!;
    const roboGroup = activeMap.get(tileKey(roboSpot.gx, roboSpot.gz));
    assert.ok(roboGroup, 'Beeport synced to activeMachineGroups');
    const drones = roboGroup.userData.roboDrones as THREE.Object3D[];
    assert.equal(drones.length, 6);
    assert.equal(drones.filter((d) => d.visible).length, 4, '4 beeport drones visible with 4 pocket bots');
    // Also verify adding 2 more bots activates all 6 pooled drones
    engine.addPocketItem('worker_bee', 2);
    renderer.sync(
      engine,
      capytorioGridToWorldX(18),
      capytorioGridToWorldZ(0),
      1 / 60,
      2.6,
      true,
      40
    );
    assert.equal(drones.filter((d) => d.visible).length, 6, 'All 6 beeport drones visible with 6 bots');

    // 3. Verify all 65 CAPYTORIO_ITEM_SHAPES geometries exist, are grounded at Y = 0, and fit belt slot pitch
    assert.equal(CAPYTORIO_ITEM_SHAPES.length, 65);
    for (const shape of CAPYTORIO_ITEM_SHAPES) {
      const geo = internal.itemGeosByShape[shape];
      assert.ok(geo instanceof THREE.BufferGeometry, `Geometry exists for item shape ${shape}`);
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      assert.ok(Math.abs(bb.min.y) < 0.01, `Shape ${shape} grounded at Y = 0 (min.y=${bb.min.y})`);
      const sizeX = bb.max.x - bb.min.x;
      const sizeZ = bb.max.z - bb.min.z;
      assert.ok(sizeX <= 0.78, `Shape ${shape} width fits belt lane (sizeX=${sizeX.toFixed(3)})`);
      assert.ok(
        sizeZ >= 0.45 && sizeZ <= 0.72,
        `Shape ${shape} Z pitch calibrated for belt lanes (sizeZ=${sizeZ.toFixed(3)})`
      );
    }

    // 4. Verify zero catalog items fall back to 'crate' (every item & building has a dedicated sculpted 3D silhouette)
    const crateFallbacks: string[] = [];
    for (const meta of Object.values(CAPYTORIO_ITEM_CATALOG)) {
      if (meta.shape === 'crate') {
        crateFallbacks.push(meta.id);
      }
    }
    assert.deepEqual(
      crateFallbacks,
      [],
      `Catalog items should not fall back to 'crate': ${crateFallbacks.join(', ')}`
    );
  } finally {
    renderer.dispose();
  }
});

test('Curved left and right transport belt decks, chassis, and rails have outward/upward CCW triangle winding', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const internal = renderer as unknown as {
      curvedDeckLeftGeo: THREE.BufferGeometry;
      curvedDeckRightGeo: THREE.BufferGeometry;
      curvedChassisLeftGeo: THREE.BufferGeometry;
      curvedChassisRightGeo: THREE.BufferGeometry;
      curvedRailLeftGeo: THREE.BufferGeometry;
      curvedRailRightGeo: THREE.BufferGeometry;
    };

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const faceNormal = new THREE.Vector3();
    const storedNormal = new THREE.Vector3();

    // 1. Both left and right curved decks must have EVERY triangle wound CCW upward (+Y)
    for (const [label, geo] of [
      ['curvedDeckLeftGeo', internal.curvedDeckLeftGeo],
      ['curvedDeckRightGeo', internal.curvedDeckRightGeo],
    ] as const) {
      const pos = geo.getAttribute('position');
      const idx = geo.getIndex()!;
      assert.ok(idx.count >= 28 * 3, `${label} has expected curved deck triangles`);
      for (let i = 0; i < idx.count; i += 3) {
        vA.fromBufferAttribute(pos, idx.getX(i));
        vB.fromBufferAttribute(pos, idx.getX(i + 1));
        vC.fromBufferAttribute(pos, idx.getX(i + 2));
        ab.subVectors(vB, vA);
        ac.subVectors(vC, vA);
        faceNormal.crossVectors(ab, ac);
        assert.ok(
          faceNormal.y > 0,
          `${label} triangle ${i / 3} must face +Y upward (got normal.y=${faceNormal.y})`
        );
      }
    }

    // 2. Curved chassis & rail bands must match their outward vertex normals on every triangle
    for (const [label, geo] of [
      ['curvedChassisLeftGeo', internal.curvedChassisLeftGeo],
      ['curvedChassisRightGeo', internal.curvedChassisRightGeo],
      ['curvedRailLeftGeo', internal.curvedRailLeftGeo],
      ['curvedRailRightGeo', internal.curvedRailRightGeo],
    ] as const) {
      const pos = geo.getAttribute('position');
      const nrm = geo.getAttribute('normal');
      const idx = geo.getIndex()!;
      let signedVolume6 = 0;
      for (let i = 0; i < idx.count; i += 3) {
        const i0 = idx.getX(i);
        const i1 = idx.getX(i + 1);
        const i2 = idx.getX(i + 2);
        vA.fromBufferAttribute(pos, i0);
        vB.fromBufferAttribute(pos, i1);
        vC.fromBufferAttribute(pos, i2);
        ab.subVectors(vB, vA);
        ac.subVectors(vC, vA);
        faceNormal.crossVectors(ab, ac);
        assert.ok(faceNormal.lengthSq() > 1e-10, `${label} triangle ${i / 3} is non-degenerate`);
        faceNormal.normalize();
        storedNormal.fromBufferAttribute(nrm, i0);
        assert.ok(
          faceNormal.dot(storedNormal) > 0.5,
          `${label} triangle ${i / 3} geometric normal must align with outward vertex normal (dot=${faceNormal.dot(storedNormal).toFixed(3)})`
        );
        signedVolume6 += vA.dot(ab.copy(vB).cross(vC));
      }
      assert.ok(
        signedVolume6 > 0,
        `${label} must have strictly positive signed volume (got ${(signedVolume6 / 6).toFixed(4)})`
      );
    }
  } finally {
    renderer.dispose();
  }
});

test('Phase 2: Hand-crafting queue conserves items exactly on surplus, nested intermediate cancel, and mid-batch cancel', () => {
  const engine = new CapytorioFactoryEngine();
  // Drain existing pocket items cleanly using hydrate to an exact controlled state
  const baseCraft = engine.serialize();
  engine.hydrate({
    ...baseCraft,
    player: { ...baseCraft.player, pocketItems: { iron_plate: 10, copper_plate: 10 } },
    surfaces: {
      ...baseCraft.surfaces,
      capys_world: { ...baseCraft.surfaces.capys_world, machines: [] },
    },
  });

  // 1. Electronic circuit needs 1 iron_plate + 3 copper_cable (copper_cable yields 2 per 1 copper_plate -> 2 batches = 4 cables -> 1 surplus copper_cable).
  const qRes = engine.enqueuePocketCraft('electronic_circuit', 1);
  assert.equal(qRes.ok, true);
  assert.equal(engine.getPocketItemCount('iron_plate'), 9, '1 iron_plate reserved for electronic_circuit');
  assert.equal(engine.getPocketItemCount('copper_plate'), 8, '2 copper_plate reserved for 2 copper_cable batches');

  // Complete all queued crafts
  for (let i = 0; i < 120; i++) engine.step(0.1);
  assert.equal(engine.getUiSnapshot().craftingQueue.length, 0);
  assert.equal(engine.getPocketItemCount('electronic_circuit'), 1, '1 electronic_circuit crafted');
  assert.equal(engine.getPocketItemCount('copper_cable'), 1, '1 surplus copper_cable delivered to pocket');
  assert.equal(engine.getPocketItemCount('iron_plate'), 9);
  assert.equal(engine.getPocketItemCount('copper_plate'), 8);

  // 2. Queue 1 Lab (Factorio 2.1.26: 10 electronic_circuit + 10 iron_gear_wheel + 4 transport_belt = 40 iron_plate + 15 copper_plate),
  // complete 1 of 15 copper_cable batches, then cancel the root -> exact item mass conservation!
  const baseLab = engine.serialize();
  engine.hydrate({
    ...baseLab,
    player: { ...baseLab.player, pocketItems: { iron_plate: 50, copper_plate: 20 } },
    surfaces: {
      ...baseLab.surfaces,
      capys_world: { ...baseLab.surfaces.capys_world, machines: [] },
    },
  });
  assert.equal(engine.enqueuePocketCraft('lab', 1).ok, true);
  // Step 4 x 0.1s = 0.4s to finish 1 copper_cable batch (0.5s * 0.5 pocket speed = 0.25s..0.35s)
  for (let i = 0; i < 4; i++) engine.step(0.1);
  const rootItem = engine.getUiSnapshot().craftingQueue.find((q) => !q.isIntermediate);
  assert.ok(rootItem, 'Root lab still queued');
  const cancelRes = engine.cancelCraftQueueItem(rootItem!.uid);
  assert.equal(cancelRes.ok, true);
  assert.equal(engine.getUiSnapshot().craftingQueue.length, 0);
  // All iron plates must be 100% refunded; copper must be strictly conserved (20 plates = 40 cable-equivalents)
  assert.equal(engine.getPocketItemCount('iron_plate'), 50, 'Iron plates 100% refunded');
  assert.equal(
    engine.getPocketItemCount('copper_plate') * 2 + engine.getPocketItemCount('copper_cable'),
    40,
    'Copper mass strictly conserved (20 plates = 40 cable-equivalents)'
  );
  assert.ok(engine.getPocketItemCount('copper_cable') >= 2, 'Completed intermediate batch refunded as cables');
  assert.equal(engine.getPocketItemCount('lab'), 0, 'No lab created on cancel');
});

test('Phase 2: feedPocketScienceToLabs completes technology immediately and fires onTechCompleted callback', () => {
  const engine = new CapytorioFactoryEngine();
  engine.selectActiveTech('automation');
  const tech = TECH_BY_ID.get('automation')!;
  const autoCost = tech.cost.automation_science_pack ?? 10;
  engine.addPocketItem('automation_science_pack', autoCost);
  // Place a functional lab on a dry tile
  const labState = engine.serialize();
  engine.hydrate({
    ...labState,
    player: { ...labState.player, pocketItems: { ...labState.player.pocketItems, lab: 2 } },
  });
  let placed = false;
  for (let gx = 4; gx <= 20 && !placed; gx++) {
    for (let gz = -6; gz <= 10 && !placed; gz++) {
      if (engine.canFootprintFit(gx, gz, 3, 3)) {
        placed = engine.placeMachine('lab', gx, gz, 0).ok;
      }
    }
  }
  assert.equal(placed, true);

  const completed: string[] = [];
  const fed = engine.feedPocketScienceToLabs({
    onTechCompleted: (techId) => completed.push(techId),
  });
  assert.equal(fed, autoCost);
  assert.ok(
    engine.serialize().player.unlockedTechs.includes('automation'),
    'Tech completed immediately without extra step()'
  );
  assert.deepEqual(completed, ['automation']);
});

test('Phase 2: Passive variant capabilities reject mismatched operations and report accurate power/status', () => {
  const engine = new CapytorioFactoryEngine();
  const findSpot = (w: number, h: number): [number, number] => {
    for (let gx = 6; gx <= 28; gx++) {
      for (let gz = -12; gz <= 16; gz++) {
        if (engine.canFootprintFit(gx, gz, w, h)) return [gx, gz];
      }
    }
    throw new Error('No dry spot found');
  };

  engine.addPocketItem('stone_wall', 2);
  engine.addPocketItem('gun_turret', 2);
  engine.addPocketItem('solar_panel', 2);
  engine.addPocketItem('beacon', 2);
  engine.addPocketItem('coal', 10);

  const [wx, wz] = findSpot(1, 1);
  assert.equal(engine.placeMachine('stone_wall', wx, wz, 0).ok, true);
  assert.equal(engine.setChestSlotLimitAt(wx, wz, 2), false, 'Stone wall rejects chest slot limit');
  assert.equal(engine.copyEntitySettingsAt(wx, wz).ok, false, 'Stone wall rejects copy settings');
  const wallInfo = engine.inspectTileSnapshot(wx, wz);
  assert.equal(wallInfo.machine?.isStorageChest, false);

  const [tx, tz] = findSpot(1, 1);
  assert.equal(engine.placeMachine('gun_turret', tx, tz, 0).ok, true);
  assert.equal(engine.setInserterConfigAt(tx, tz, { stackLimit: 2 }), false, 'Turret rejects inserter config');
  const turretInfo = engine.inspectTileSnapshot(tx, tz);
  assert.equal(turretInfo.machine?.isFunctionalInserter, false);

  const [sx, sz] = findSpot(3, 3);
  assert.equal(engine.placeMachine('solar_panel', sx, sz, 0).ok, true);
  assert.equal(engine.insertPocketFuelToGenerator(sx, sz), 0, 'Solar panel rejects fuel insertion');
  const solarInfo = engine.inspectTileSnapshot(sx, sz);
  assert.equal(solarInfo.machine?.isFuelGenerator, false);
  assert.equal(solarInfo.machine?.status, 'Working');
  assert.ok((solarInfo.machine?.powerSupplyMw ?? 0) > 0);

  const [bx, bz] = findSpot(3, 3);
  assert.equal(engine.placeMachine('beacon', bx, bz, 0).ok, true);
  const beaconInfo = engine.inspectTileSnapshot(bx, bz);
  assert.equal(beaconInfo.machine?.isResearchLab, false);
  assert.ok((beaconInfo.machine?.powerDemandMw ?? 0) > 0);
});

test('Phase 2: Underground belt preserves lane and does not spill from hood when paired exit is full; opposing belts reject head-on merge', () => {
  const engine = new CapytorioFactoryEngine();
  const beltState = engine.serialize();
  engine.hydrate({
    ...beltState,
    player: {
      ...beltState.player,
      pocketItems: { ...beltState.player.pocketItems, underground_belt: 4, transport_belt: 4 },
    },
  });
  let rowGx = 8;
  let rowGz = 0;
  outer: for (let gz = -10; gz <= 10; gz++) {
    for (let gx = 4; gx <= 20; gx++) {
      if (
        engine.canFootprintFit(gx, gz, 1, 1) &&
        engine.canFootprintFit(gx + 1, gz, 1, 1) &&
        engine.canFootprintFit(gx + 2, gz, 1, 1) &&
        engine.canFootprintFit(gx + 3, gz, 1, 1)
      ) {
        rowGx = gx;
        rowGz = gz;
        break outer;
      }
    }
  }

  // Place East-facing (dir=1) entrance underground belt at (rowGx, rowGz), exit at (rowGx + 2, rowGz),
  // and receiving output belt at (rowGx + 3, rowGz) + a middle belt at (rowGx + 1, rowGz) to prove no front-hood spill
  assert.equal(engine.placeMachine('underground_belt', rowGx, rowGz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', rowGx + 1, rowGz, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', rowGx + 2, rowGz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', rowGx + 3, rowGz, 1).ok, true);
  const entry = engine.getMachineAt(rowGx, rowGz)!;
  const middleBelt = engine.getMachineAt(rowGx + 1, rowGz)!;
  const exit = engine.getMachineAt(rowGx + 2, rowGz)!;
  const afterExitBelt = engine.getMachineAt(rowGx + 3, rowGz)!;
  // Place a single item on right lane (lane = 1) near bottom of entrance ramp
  entry.beltItems.push({ item: 'iron_ore', progress: 0.96, lane: 1 });
  engine.step(0.15);
  assert.equal(exit.beltItems.length, 1, 'Item visibly emerges inside exit underground belt ramp');
  assert.equal(exit.beltItems[0].lane, 1, 'Right lane preserved inside exit underground belt');
  assert.equal(middleBelt.beltItems.length, 0, 'Middle belt untouched during underground transit');
  for (let s = 0; s < 16; s++) {
    engine.step(0.05);
  }
  assert.equal(afterExitBelt.beltItems.length, 1, 'Item emerged from exit underground belt onto belt after exit');
  assert.equal(afterExitBelt.beltItems[0].lane, 1, 'Right lane preserved across underground belt');
  assert.equal(middleBelt.beltItems.length, 0, 'Middle belt untouched during underground transit');

  // Fill afterExitBelt and exit completely on lane 1 so warp is blocked; item must wait instead of ejecting onto middleBelt!
  for (let i = 0; i < 4; i++) {
    afterExitBelt.beltItems.push({ item: 'copper_ore', progress: 0.08 + i * 0.25, lane: 1 });
    exit.beltItems.push({ item: 'copper_ore', progress: 0.08 + i * 0.25, lane: 1 });
  }
  entry.beltItems.push({ item: 'iron_plate', progress: 0.98, lane: 1 });
  engine.step(0.2);
  assert.equal(
    middleBelt.beltItems.length,
    0,
    'Paired entrance underground belt does not spill onto middle tile when exit target is full'
  );
  assert.equal(entry.beltItems.length, 1, 'Blocked item waits safely in entrance underground belt');

  // Opposing head-on belts reject transfer
  const bGx = rowGx;
  const bGz = rowGz + 2;
  if (engine.canFootprintFit(bGx, bGz, 1, 1) && engine.canFootprintFit(bGx + 1, bGz, 1, 1)) {
    assert.equal(engine.placeMachine('transport_belt', bGx, bGz, 1).ok, true); // East
    assert.equal(engine.placeMachine('transport_belt', bGx + 1, bGz, 3).ok, true); // West (head-on)
    const eastBelt = engine.getMachineAt(bGx, bGz)!;
    const westBelt = engine.getMachineAt(bGx + 1, bGz)!;
    eastBelt.beltItems.push({ item: 'coal', progress: 0.99, lane: 0 });
    engine.step(0.2);
    assert.equal(westBelt.beltItems.length, 0, 'Head-on opposing belt rejects incoming item');
  }
});

test('Phase 2: Drag placement allows offshore_pump on water, getUiSnapshot is read-only, and undo preserves modules & checks footprint', () => {
  const engine = new CapytorioFactoryEngine();

  // 1. Offshore pump drag placement on shoreline tile adjacent to water
  let shoreSpot: [number, number] | null = null;
  for (let gx = -120; gx <= 120 && !shoreSpot; gx++) {
    for (let gz = -120; gz <= 120 && !shoreSpot; gz++) {
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz)) || engine.getMachineAt(gx, gz)) {
        continue;
      }
      if (
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz - 1)) ||
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + 1, gz)) ||
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz + 1)) ||
        isCapytorioWaterTerrain(sampleCapytorioTerrain(gx - 1, gz))
      ) {
        shoreSpot = [gx, gz];
      }
    }
  }
  assert.ok(shoreSpot, 'Found a shoreline tile on the Capytorio meadow');
  engine.addPocketItem('offshore_pump', 2);
  const dragRes = engine.placeMachineDuringDrag('offshore_pump', shoreSpot![0], shoreSpot![1], null, null);
  assert.equal(dragRes.ok, true, 'placeMachineDuringDrag succeeds for offshore_pump on shoreline');

  // 2. getUiSnapshot is strictly read-only on milestones and score
  const beforeSer = engine.serialize();
  const scoreBefore = beforeSer.player.score ?? 0;
  const completedBefore = beforeSer.player.completedMilestones?.length ?? 0;
  // Give enough iron_plate to trigger an uncompleted milestone if getUiSnapshot were mutating
  engine.addPocketItem('iron_plate', 500);
  engine.getUiSnapshot();
  const afterSer = engine.serialize();
  assert.equal(afterSer.player.score ?? 0, scoreBefore, 'getUiSnapshot does not mutate score');
  assert.equal(
    afterSer.player.completedMilestones?.length ?? 0,
    completedBefore,
    'getUiSnapshot does not mutate completedMilestones'
  );

  // 3. Undo/redo preserves socketed modules and machine integrity
  let spot: [number, number] | null = null;
  for (let gx = 6; gx <= 24 && !spot; gx++) {
    for (let gz = -10; gz <= 10 && !spot; gz++) {
      if (engine.canFootprintFit(gx, gz, 3, 3)) spot = [gx, gz];
    }
  }
  assert.ok(spot);
  const asmState = engine.serialize();
  engine.hydrate({
    ...asmState,
    player: {
      ...asmState.player,
      pocketItems: { ...asmState.player.pocketItems, assembling_machine_2: 2 },
    },
  });
  engine.addPocketItem('speed_module', 2);
  assert.equal(engine.placeMachine('assembling_machine_2', spot![0], spot![1], 0).ok, true);
  assert.equal(engine.installModuleOnMachine(spot![0], spot![1], 'speed_module').ok, true);
  const asm = engine.getMachineAt(spot![0], spot![1])!;
  assert.equal(engine.getMachineModuleSlotLimit(asm), 2, 'Assembling machine 2 has 2 module slots');
  assert.equal(
    engine.getMachineModuleSlotLimit({ ...asm, variantItemId: 'assembling_machine_1' }),
    0,
    'Assembling machine 1 has 0 module slots in Factorio 2.1'
  );
  assert.equal(
    engine.getMachineModuleSlotLimit({ ...asm, type: 'lab', variantItemId: 'beacon' }),
    2,
    'Beacon has 2 module slots in Factorio 2.1'
  );
  asm.integrity = 0.72;
  assert.equal(engine.demolishAt(spot![0], spot![1]), 'assembler');
  assert.equal(engine.undoLastAction().ok, true);
  const restored = engine.getMachineAt(spot![0], spot![1])!;
  assert.deepEqual(restored.modules, ['speed_module'], 'Undo restores socketed modules');
  assert.ok(Math.abs((restored.integrity ?? 1) - 0.72) < 1e-6, 'Undo restores machine integrity');
});

test('Phase 2: Save hydration sanitizes corrupted data, Factorio codec pairs tunnels, Lua parser handles concat/index/not, and Pedia matches CapytorioData', async () => {
  // 1. Save hydration sanitization (Envelope v1)
  const engine = new CapytorioFactoryEngine();
  const sanitized = sanitizeCapytorioState({
    format: 'capytorio-save-envelope',
    schemaVersion: 1,
    universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
    player: {
      pocketItems: {},
      unlockedTechs: [],
      score: Number.NaN,
      techDelivered: -99,
      activeTechId: 'nonexistent_tech',
      rocketLaunches: 0,
      totalProduced: 0,
    },
    surfaces: {
      capys_world: {
        surfaceId: 'capys_world',
        mapGen: engine.getMapGenConfig(),
        machines: [
          {
            id: 1,
            type: 'chest',
            variantItemId: 'solar_panel', // mismatched baseType ('generator' != 'chest')
            gx: 10,
            gz: 0,
            dir: 0,
            tierMult: -5,
            modules: ['speed_module', 'invalid_mod', 'speed_module', 'speed_module', 'speed_module'],
            beltItems: [{ item: 'iron_ore', progress: 99, lane: 0 }],
            inputBuffer: { iron_ore: -10, copper_ore: 3 },
            outputBuffer: { iron_plate: Number.NaN, copper_plate: 2 },
          },
          {
            id: 2,
            type: 'belt',
            gx: 10,
            gz: 0, // overlapping footprint with machine 1!
            dir: 1,
          },
        ],
      },
    },
  });
  assert.ok(sanitized);
  engine.hydrate(sanitized!);
  assert.equal(
    engine.serialize().player.techDelivered.automation_science_pack ?? 0,
    0,
    'Negative techDelivered sanitized'
  );
  assert.equal(engine.machines.size, 1, 'Overlapping duplicate machine skipped during hydration');
  const hydrated = engine.getMachineAt(10, 0)!;
  assert.equal(hydrated.variantItemId, 'iron_chest', 'Mismatched variantItemId normalized to canonical starter iron_chest');
  assert.equal(hydrated.tierMult, 1.5, 'Invalid negative tierMult clamped to iron_chest default');
  assert.equal(hydrated.modules?.length ?? 0, 0, 'Chest has 0 module slots so invalid modules stripped');
  assert.equal(hydrated.beltItems[0].progress, 1, 'Belt progress clamped to [0, 1]');
  assert.equal(hydrated.inputBuffer.iron_ore, undefined, 'Negative inputBuffer entry dropped');
  assert.equal(hydrated.inputBuffer.copper_ore, 3);
  assert.equal(hydrated.outputBuffer.copper_plate, 2);

  // 2. Factorio Blueprint Codec tunnel input/output pairing
  const encoded = await encodeFactorioBlueprintString({
    label: 'Tunnel Pair Test',
    entries: [
      { toolId: 'tunnel', baseType: 'tunnel', dx: 0, dz: 0, dir: 1 },
      { toolId: 'tunnel', baseType: 'tunnel', dx: 3, dz: 0, dir: 1 },
    ],
  });
  const decoded = await decodeFactorioBlueprintString(encoded);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.blueprints[0].entries.length, 2);

  // 3. Lua parser: concatenation, bracket indexing, unary not, and 1..2 tokenization
  const parsed = parseCapytorioLuaCatalog(
    `
    data:extend({
      {
        type = "recipe",
        name = "test-" .. "widget-" .. 1..2,
        energy_required = 1.5,
        enabled = not false,
        ingredients = { { type = "item", name = "iron-plate", amount = 2 } },
        results = { { type = "item", name = "test-" .. "widget-" .. 1..2, amount = 1 } }
      }
    })
    `,
    `data:extend({})`
  );
  const widgetRecipe = parsed.recipes.find((r) => r.id === 'test_widget_12');
  assert.ok(widgetRecipe, 'Parsed recipe name with .. string concat and 1..2 numeric concat');
  assert.equal(widgetRecipe!.unlockedByDefault, true, 'enabled = not false keeps recipe unlocked');

  // 4. CapytorioPedia derives module, beacon, and fuel text from CapytorioData constants
  const speedEntry = getCapytorioPediaEntry('speed_module');
  assert.ok(speedEntry);
  assert.ok(
    speedEntry.description.includes(`+${Math.round(CAPYTORIO_MODULE_EFFECTS.speed_module.speedDelta * 100)}%`),
    'Pedia speed_module description matches CAPYTORIO_MODULE_EFFECTS'
  );
  const beaconEntry = getCapytorioPediaEntry('beacon');
  assert.ok(beaconEntry);
  assert.ok(
    beaconEntry.description.includes(
      `${CAPYTORIO_BEACON_SPEC.supplyAreaTiles}×${CAPYTORIO_BEACON_SPEC.supplyAreaTiles}`
    ),
    'Pedia beacon description matches CAPYTORIO_BEACON_SPEC 9x9 supply area'
  );
  const coalEntry = getCapytorioPediaEntry('coal');
  assert.ok(coalEntry);
  const coalFuelStat = coalEntry.stats.find((s) => s.label === 'Fuel');
  const expectedBoilerCoalSec = getCapytorioBurnerFuelDurationSec('coal', {
    type: 'boiler',
    variantItemId: 'boiler',
  });
  assert.ok(
    coalFuelStat?.value.includes(`${expectedBoilerCoalSec.toFixed(1)}s in Boiler`),
    `Pedia coal Fuel stat matches authentic Boiler burn duration (${expectedBoilerCoalSec.toFixed(1)}s), got ${coalFuelStat?.value}`
  );
});

test('Capytorio3DRenderer.dispose() disposes every InstancedMesh GPU buffer and HUD integrity uses 0..100 scale', () => {
  const renderer = new Capytorio3DRenderer();
  const instancedMeshes: THREE.InstancedMesh[] = [];
  renderer.root.traverse((obj) => {
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      instancedMeshes.push(obj as THREE.InstancedMesh);
    }
  });
  assert.ok(instancedMeshes.length >= 20, `Expected >=20 InstancedMesh objects, found ${instancedMeshes.length}`);

  let disposedCount = 0;
  for (const inst of instancedMeshes) {
    const origDispose = inst.dispose.bind(inst);
    inst.dispose = () => {
      disposedCount += 1;
      return origDispose();
    };
  }

  renderer.dispose();
  assert.equal(
    disposedCount,
    instancedMeshes.length,
    'Every InstancedMesh under Capytorio3DRenderer.root must have .dispose() called'
  );
  assert.equal(renderer.root.children.length, 0, 'Capytorio3DRenderer.root cleared after dispose');

  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  assert.ok(
    hudSrc.includes('{Math.round(inspectedTile.machine.integrity ?? 100)}%'),
    'CapytorioHud renders machine.integrity directly on 0..100 scale'
  );
  assert.ok(
    !hudSrc.includes('(inspectedTile.machine.integrity ?? 1) * 100'),
    'CapytorioHud must not multiply 0..100 integrity by 100'
  );
  assert.ok(
    hudSrc.includes('30s +20% speed overclock'),
    'Repair button tooltip matches 30s overclock duration in useRepairPackAt()'
  );
});

test('Capytorio Copy/Cut/Paste movement: pointer routing, blueprint footprint hit-testing, and ghost tracking while moving', () => {
  // 1. Pure pointer gesture router allows moving without cancelling copy/cut/paste
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: false,
    }),
    'paste_tap_or_move',
    'Dragging outside the blueprint ghost in Paste mode allows moving while quick tap snaps ghost'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: true,
      pointerType: 'mouse',
      hasLockedPasteAnchor: true,
    }),
    'stamp_blueprint',
    'Desktop mouse left-click/drag in Paste mode immediately builds & smart-tiles blueprints'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: true,
      pointerType: 'mouse',
      hasLockedPasteAnchor: false,
    }),
    'stamp_blueprint',
    'Desktop mouse press with an unlocked hover-following ghost immediately stamps & smart-tiles'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: true,
      pointerType: 'touch',
      hasLockedPasteAnchor: false,
    }),
    'position_blueprint',
    'Touch drag directly on a blueprint ghost still slides/positions the ghost before tapping Place'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: true,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: true,
    }),
    'clipboard_move',
    'Explicit Move toggle always routes pointer drags to movement even over the ghost'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'select_copy',
      selectionShape: 'box',
      button: 0,
      clipboardMoveMode: true,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: false,
    }),
    'clipboard_move',
    'Move toggle also lets players walk before box-selecting in Copy mode'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'paste',
      selectionShape: 'box',
      button: 2,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: true,
    }),
    'clipboard_move',
    'Right-click drag moves during Paste mode'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'select_cut',
      selectionShape: 'lasso',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: true,
      hitInsideBlueprintGhost: false,
    }),
    'clipboard_move',
    'Space + Left-drag moves during Cut lasso mode'
  );
  assert.equal(
    resolveCapytorioClipboardPointerAction({
      clipState: 'select_copy',
      selectionShape: 'lasso',
      button: 0,
      clipboardMoveMode: false,
      isSpaceHeld: false,
      hitInsideBlueprintGhost: false,
    }),
    'select_lasso',
    'Normal drag in Copy lasso mode still performs lasso selection'
  );

  // 2. Blueprint footprint hit-test & ghost tracking during hero movement
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 0, 1).ok, true);
  const copied = engine.selectMachinesInBox(0, 0, 1, 0);
  engine.captureBlueprint(copied, 'copy');
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.pasteAnchor, null);

  // Position ghost at (2, 2)
  engine.setBlueprintAnchor(2, 2);
  assert.equal(engine.isTileInsideActiveBlueprint(2, 2, 0), true, 'Origin tile hits ghost footprint');
  assert.equal(engine.isTileInsideActiveBlueprint(10, 10, 0), false, 'Distant ground is outside ghost footprint');
  assert.equal(engine.isTileInsideActiveBlueprint(2, 3, 1), true, 'Padding=1 expands touch hit region by 1 tile');

  // Stepping slightly aside (< 10 tiles) keeps locked pasteAnchor intact
  engine.syncPasteGhostForHeroMovement(5, 5, 5, 5, 10);
  assert.deepEqual(engine.pasteAnchor, { gx: 2, gz: 2 }, 'Short step preserves locked anchor');

  // Walking far across the factory (> 10 tiles) auto-unlocks stale pasteAnchor & brings ghost along
  const moved = engine.syncPasteGhostForHeroMovement(20, 18, 22, 19, 10);
  assert.equal(moved, true);
  assert.equal(engine.pasteAnchor, null, 'Walking far unlocks stale pasteAnchor');
  assert.equal(engine.hoveredGx, 22, 'Ghost tracks re-projected pointer tile as player moves');
  assert.equal(engine.hoveredGz, 19);

  // When no mouse pointer is hovering (touch/keyboard-only), ghost follows hero tile
  engine.syncPasteGhostForHeroMovement(26, 24, null, null, 10);
  assert.equal(engine.hoveredGx, 26);
  assert.equal(engine.hoveredGz, 24);
});

test('Capytorio satin metal PBR calibration and icon-only Alt-Mode badge resolution', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const pbr = renderer.getPbrCalibrationSummary();
    assert.ok(pbr.steelDarkRoughness >= 0.65, 'Dark steel uses satin-matte industrial roughness');
    assert.ok(pbr.steelLightRoughness >= 0.5, 'Light steel avoids mirror-like sky glare');
    assert.ok(pbr.steelLightEnvMapIntensity <= 0.55, 'Light steel clamps sky IBL reflections');
    assert.ok(pbr.brassRoughness >= 0.44, 'Brass gears use brushed satin roughness');
    assert.ok(pbr.copperRoughness >= 0.44, 'Copper coils use brushed satin roughness');
  } finally {
    renderer.dispose();
  }

  // Verify icon renderer never draws canvas text labels in Alt-Mode badges
  const iconRendererSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/render/CapytorioAltIconRenderer.ts'),
    'utf8'
  );
  assert.equal(iconRendererSrc.includes('fillText('), false, 'Alt-Mode badge renderer draws zero fillText');
  assert.equal(iconRendererSrc.includes('strokeText('), false, 'Alt-Mode badge renderer draws zero strokeText');

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  // Power the grid so operational machines display crafting/item icons instead of no-power warning
  assert.equal(engine.placeMachine('generator', -6, -6, 0).ok, true);
  const gen = engine.getMachineAt(-6, -6);
  assert.ok(gen);
  gen.fuelTimer = 60;
  engine.step(0.1);

  assert.equal(engine.placeMachine('assembling_machine_1', 0, 0, 0, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 4, 0, 0, 'transport_belt').ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 8, 0, 0).ok, true);
  const furn = engine.getMachineAt(8, 0);
  assert.ok(furn);
  furn.outputBuffer.copper_plate = 2;

  assert.equal(engine.placeMachine('inserter', 0, 4, 0).ok, true);
  engine.setInserterConfigAt(0, 4, { filters: ['iron_plate'], filterMode: 'blacklist' });

  const spec: CapytorioAltBadgeSpec = {
    key: '',
    iconKind: 'item',
    itemShape: 'ore',
    machineType: '',
    variantItemId: '',
    accentCss: '#ffffff',
    warn: false,
    blacklist: false,
  };

  // Assembler crafting intermediate item -> item shape icon ('gear')
  const asmGear = engine.getMachineAt(0, 0)!;
  assert.equal(populateCapytorioAltBadgeSpec(engine, asmGear, spec), true);
  assert.equal(spec.iconKind, 'item');
  assert.equal(spec.itemShape, 'gear');
  assert.equal(spec.warn, false);

  // Assembler crafting placeable building -> machine icon ('belt')
  const asmBelt = engine.getMachineAt(4, 0)!;
  assert.equal(populateCapytorioAltBadgeSpec(engine, asmBelt, spec), true);
  assert.equal(spec.iconKind, 'machine');
  assert.equal(spec.machineType, 'belt');
  assert.equal(spec.variantItemId, 'transport_belt');

  // Furnace smelting copper plates -> item shape icon ('plate')
  assert.equal(populateCapytorioAltBadgeSpec(engine, furn, spec), true);
  assert.equal(spec.iconKind, 'item');
  assert.equal(spec.itemShape, 'plate');

  // Blacklisted filter inserter -> item icon + blacklist flag
  const ins = engine.getMachineAt(0, 4)!;
  assert.equal(populateCapytorioAltBadgeSpec(engine, ins, spec), true);
  assert.equal(spec.iconKind, 'item');
  assert.equal(spec.itemShape, 'plate');
  assert.equal(spec.blacklist, true);

  // Unpowered assembler -> warn_power alert icon
  engine.powerEfficiency = 0;
  assert.equal(populateCapytorioAltBadgeSpec(engine, asmGear, spec), true);
  assert.equal(spec.iconKind, 'warn_power');
  assert.equal(spec.warn, true);
});

test('Landing Pad at (0,0) replaces Surveyor Beacon with 40 MW starter power, starter supply chest, inserter logistics, and save round-trip', () => {
  const engine = new CapytorioFactoryEngine();

  // 1. Located at (0,0), not (0,-3), and supplies 40 MW initial power with zero generators built
  assert.equal(engine.isLandingPadTile(0, 0), true);
  assert.equal(engine.isBeaconTile(0, 0), true);
  assert.equal(engine.isBeaconTile(0, -3), false);
  assert.equal(engine.powerSupplyMw, 40);
  assert.ok(engine.powerEfficiency >= 1.0, 'Starter factory must run at full power immediately');

  // 2. Starter supplies live inside the Landing Pad storage chest (not empty, and inspectable)
  const initialStored = engine.getLandingPadStoredCount();
  assert.ok(initialStored >= 100, `Expected starter supplies in Landing Pad chest, got ${initialStored}`);
  assert.ok(engine.getLandingPadItemCount('iron_plate') >= 40);
  assert.ok(engine.getLandingPadItemCount('electronic_circuit') >= 12);
  const padInfo = engine.inspectTileSnapshot(0, 0);
  assert.equal(padInfo.title, 'Landing Pad');
  assert.equal(padInfo.landingPad?.powerSupplyMw, 40);
  assert.equal(padInfo.landingPad?.storedTotal, initialStored);

  // 3. Electric machines run at full efficiency right away without building steam engines
  assert.equal(engine.placeMachine('electric_furnace', 4, 0, 1).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 8, 0, 1, 'iron_gear_wheel').ok, true);
  assert.ok(engine.powerSupplyMw === 40 && engine.powerDemandMw < 40);
  assert.ok(engine.powerEfficiency >= 1.0, 'Starter electric machines must be fully powered by Landing Pad');

  // 4. Inserter can pull starter items out of Landing Pad (0,0) onto an adjacent belt
  assert.equal(engine.placeMachine('inserter', 1, 0, 1).ok, true); // East: picks from (0,0), drops at (2,0)
  assert.equal(engine.placeMachine('transport_belt', 2, 0, 1).ok, true);
  for (let i = 0; i < 40; i++) engine.step(0.05);
  const outBelt = engine.getMachineAt(2, 0)!;
  assert.ok(outBelt.beltItems.length >= 1, 'Inserter should extract starter items from Landing Pad onto belt');
  assert.ok(engine.getLandingPadStoredCount() < initialStored);

  // 5. Inserter can deposit items from a belt back into Landing Pad (0,0)
  assert.equal(engine.placeMachine('transport_belt', -2, 0, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', -1, 0, 1).ok, true); // East: picks from (-2,0), drops into (0,0)
  engine.getMachineAt(-2, 0)!.beltItems.push({ uid: 99991, item: 'rocket_fuel', progress: 0.5, lane: 0 });
  for (let i = 0; i < 40; i++) engine.step(0.05);
  assert.equal(engine.getLandingPadItemCount('rocket_fuel'), 1, 'Inserter should deposit items into Landing Pad chest');

  // 6. Player take/deposit helpers & save serialization preserve Landing Pad storage cleanly
  const takenIron = engine.takeLandingPadItemsToPocket('iron_plate');
  assert.ok(takenIron > 0);
  assert.equal(engine.getPocketItemCount('iron_plate'), takenIron);
  assert.equal(engine.getLandingPadItemCount('iron_plate'), 0);

  const depositedIron = engine.depositPocketItemsToLandingPad('iron_plate');
  assert.equal(depositedIron, takenIron);
  assert.equal(engine.getLandingPadItemCount('iron_plate'), takenIron);

  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(restored.getLandingPadItemCount('iron_plate'), takenIron);
  assert.equal(restored.getLandingPadItemCount('rocket_fuel'), 1);
  assert.equal(restored.powerSupplyMw, 40);
});

test('Smart belt drag places gap-free oriented lines/corners and reverses existing belt lines from either end', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  assert.ok(engine.getPocketItemCount('transport_belt') >= 12, 'Starter field provides belts for drag test');
  engine.selectedTool = 'transport_belt';
  engine.selectedDir = 0; // Deliberately perpendicular to drag direction

  // 1. Fast single-sweep L-drag from (-2, 2) -> (2, 2) -> (2, 4) fills every tile & turns corner cleanly
  engine.beginHistoryBatch('Smart belt line');
  const buildSession = engine.createSmartBeltDragSession('transport_belt', -2, 2, true);
  const sweep1 = engine.stepSmartBeltDrag(buildSession, 2, 2);
  assert.equal(sweep1.changed, true);
  assert.equal(sweep1.placedDelta, 5, 'Fast sweep interpolates all 5 East belts without gaps');
  const sweep2 = engine.stepSmartBeltDrag(buildSession, 2, 4);
  assert.equal(sweep2.changed, true);
  assert.equal(sweep2.placedDelta, 2, 'Turn leg places 2 South belts');
  engine.commitHistoryBatch('Place 7 belts');

  assert.equal(engine.getMachineAt(-2, 2)?.dir, 1);
  assert.equal(engine.getMachineAt(-1, 2)?.dir, 1);
  assert.equal(engine.getMachineAt(0, 2)?.dir, 1);
  assert.equal(engine.getMachineAt(1, 2)?.dir, 1);
  assert.equal(engine.getMachineAt(2, 2)?.dir, 2, 'Corner belt automatically pivots South');
  assert.equal(engine.getMachineAt(2, 3)?.dir, 2);
  assert.equal(engine.getMachineAt(2, 4)?.dir, 2);

  // Place an item on belt (0, 2) to verify 180-degree reversal preserves world position
  const midBelt = engine.getMachineAt(0, 2)!;
  midBelt.beltItems.push({ uid: 777, item: 'iron_ore', lane: 0, progress: 0.25 });

  // 2. Rotate HEAD end belt (2, 4) from South (2) -> West (3) -> North (0), then drag back along line
  const beltsBeforeReverse = engine.getPocketItemCount('transport_belt');
  assert.equal(engine.rotateMachineAt(2, 4), 3);
  assert.equal(engine.rotateMachineAt(2, 4), 0);
  assert.equal(engine.canStartBeltReorientDragAt(2, 4, true), true, 'Just-rotated end belt is eligible for touch reorient drag');

  engine.beginHistoryBatch('Reverse belts');
  const headRevSession = engine.createSmartBeltDragSession('transport_belt', 2, 4, false);
  const revLeg1 = engine.stepSmartBeltDrag(headRevSession, 2, 2);
  const revLeg2 = engine.stepSmartBeltDrag(headRevSession, -2, 2);
  // Overshoot onto empty (-3, 2) and (-3, 3) in reorient-only mode must NOT place belts or pivot (-2, 2)
  engine.stepSmartBeltDrag(headRevSession, -3, 2);
  engine.stepSmartBeltDrag(headRevSession, -3, 3);
  engine.commitHistoryBatch('Reverse belt line');

  assert.equal(revLeg1.changed, true);
  assert.equal(revLeg2.changed, true);
  assert.equal(engine.getPocketItemCount('transport_belt'), beltsBeforeReverse, 'Reversing existing belts consumes zero pocket belts');
  assert.equal(engine.getMachineAt(-3, 2), undefined, 'Reorient-only drag does not place belts on empty tiles');
  assert.equal(engine.getMachineAt(2, 4)?.dir, 0);
  assert.equal(engine.getMachineAt(2, 3)?.dir, 0);
  assert.equal(engine.getMachineAt(2, 2)?.dir, 3, 'Corner belt reverses to West cleanly');
  assert.equal(engine.getMachineAt(1, 2)?.dir, 3);
  assert.equal(engine.getMachineAt(0, 2)?.dir, 3);
  assert.equal(engine.getMachineAt(-1, 2)?.dir, 3);
  assert.equal(engine.getMachineAt(-2, 2)?.dir, 3, 'Overshoot into empty tile keeps end belt facing West');
  assert.equal(midBelt.beltItems.length, 1);
  assert.equal(midBelt.beltItems[0].lane, 1, '180-degree reversal flips item lane to preserve world position');
  assert.equal(midBelt.beltItems[0].progress, 0.75, '180-degree reversal flips item progress (1 - 0.25)');

  // 3. Rotate TAIL end belt (2, 4) from North (0) -> East (1) -> South (2), then drag along the line
  //    (reverse_pull mode: dragging North along (2,4)->(2,2)->(-2,2) pulls South/East flow through entire L-line!)
  assert.equal(engine.rotateMachineAt(2, 4), 1);
  assert.equal(engine.rotateMachineAt(2, 4), 2);
  engine.beginHistoryBatch('Reverse pull belts');
  const tailPullSession = engine.createSmartBeltDragSession('transport_belt', 2, 4, true);
  engine.stepSmartBeltDrag(tailPullSession, 2, 2);
  engine.stepSmartBeltDrag(tailPullSession, -2, 2);
  engine.commitHistoryBatch('Reverse pull belt line');

  assert.equal(engine.getMachineAt(2, 4)?.dir, 2);
  assert.equal(engine.getMachineAt(2, 3)?.dir, 2);
  assert.equal(engine.getMachineAt(2, 2)?.dir, 2);
  assert.equal(engine.getMachineAt(1, 2)?.dir, 1);
  assert.equal(engine.getMachineAt(0, 2)?.dir, 1);
  assert.equal(engine.getMachineAt(-1, 2)?.dir, 1);
  assert.equal(engine.getMachineAt(-2, 2)?.dir, 1);
  assert.equal(engine.getPocketItemCount('transport_belt'), beltsBeforeReverse, 'Tail reverse-pull consumes zero pocket belts');

  // 4. Atomic Undo reverts the entire reverse-pull stroke in a single step and reveals Redo
  assert.equal(engine.getUiSnapshot().history.canRedo, false);
  const undoRev = engine.undoLastAction();
  assert.equal(undoRev.ok, true);
  assert.equal(engine.getUiSnapshot().history.canRedo, true);
  assert.equal(engine.getMachineAt(-2, 2)?.dir, 3);
  assert.equal(engine.getMachineAt(2, 2)?.dir, 3);
  assert.equal(engine.getMachineAt(2, 3)?.dir, 0);

  // 5. CapytorioHud hides Redo button until canRedo is true
  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  assert.ok(
    hudSrc.includes('{snap.history.canRedo && (') &&
      hudSrc.includes('data-testid="capytorio-redo-btn"'),
    'CapytorioHud must conditionally render capytorio-redo-btn only when snap.history.canRedo is true'
  );
});

test('Capytorio splitter placement fast-replaces existing belts with full refund and atomic Undo/Redo', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('splitter', 4);
  engine.addPocketItem('iron_chest', 4);

  // 1. Place two parallel East-facing belts at (4, 0) and (4, 1) and load an item onto one
  assert.equal(engine.placeMachine('transport_belt', 4, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 4, 1, 1).ok, true);
  const b0 = engine.getMachineAt(4, 0)!;
  b0.beltItems.push({ uid: 5501, item: 'iron_ore', progress: 0.4, lane: 0 });
  const beltsBefore = engine.getPocketItemCount('transport_belt');
  const splittersBefore = engine.getPocketItemCount('splitter');
  const ironBefore = engine.getPocketItemCount('iron_ore');

  // Footprint check allows replacing belts for splitters, but blocks non-splitter placement
  assert.equal(engine.canFootprintFit(4, 0, 1, 2, undefined, false, false), false);
  assert.equal(engine.canFootprintFit(4, 0, 1, 2, undefined, false, true), true);

  // Place East-facing 1x2 splitter directly onto (4, 0) + (4, 1) without demolishing belts first
  const placedDual = engine.placeMachine('splitter', 4, 0, 1);
  assert.equal(placedDual.ok, true, `Splitter should replace 2 belts cleanly: ${placedDual.reason ?? ''}`);
  assert.equal(engine.getMachineAt(4, 0)?.type, 'splitter');
  assert.equal(engine.getMachineAt(4, 1)?.id, placedDual.machine!.id);
  assert.equal(engine.getPocketItemCount('transport_belt'), beltsBefore + 2, 'Both replaced belts refunded to pocket');
  assert.equal(engine.getPocketItemCount('splitter'), splittersBefore - 1, '1 splitter consumed');
  assert.equal(engine.getPocketItemCount('iron_ore'), ironBefore + 1, 'Belt item safely refunded to pocket');

  // Atomic Undo restores BOTH original belts and refunds the splitter
  const undoDual = engine.undoLastAction();
  assert.equal(undoDual.ok, true);
  assert.equal(engine.getMachineAt(4, 0)?.type, 'belt');
  assert.equal(engine.getMachineAt(4, 1)?.type, 'belt');
  assert.equal(engine.getPocketItemCount('splitter'), splittersBefore);

  // Atomic Redo re-replaces BOTH belts with the splitter cleanly
  const redoDual = engine.redoLastAction();
  assert.equal(redoDual.ok, true);
  assert.equal(engine.getMachineAt(4, 0)?.type, 'splitter');
  assert.equal(engine.getMachineAt(4, 1)?.type, 'splitter');
  assert.equal(engine.getMachineAt(4, 0)?.id, engine.getMachineAt(4, 1)?.id);

  // 2. Replace a single belt sitting on the non-anchor second tile of a splitter footprint
  assert.equal(engine.placeMachine('transport_belt', 7, 1, 1).ok, true);
  const beltsBeforeSingle = engine.getPocketItemCount('transport_belt');
  const placedSingle = engine.placeMachine('splitter', 7, 0, 1);
  assert.equal(placedSingle.ok, true, 'Splitter should replace single belt on non-anchor tile');
  assert.equal(engine.getMachineAt(7, 0)?.type, 'splitter');
  assert.equal(engine.getMachineAt(7, 1)?.type, 'splitter');
  assert.equal(engine.getPocketItemCount('transport_belt'), beltsBeforeSingle + 1);

  assert.equal(engine.undoLastAction().ok, true);
  assert.equal(engine.getMachineAt(7, 0), undefined, 'Empty anchor tile returns empty on Undo');
  assert.equal(engine.getMachineAt(7, 1)?.type, 'belt', 'Non-anchor belt returns on Undo');
  assert.equal(engine.redoLastAction().ok, true);
  assert.equal(engine.getMachineAt(7, 0)?.type, 'splitter');
  assert.equal(engine.getMachineAt(7, 1)?.type, 'splitter');

  // 3. Rejecting a splitter overlapping a belt + solid building preserves the belt intact
  assert.equal(engine.placeMachine('transport_belt', 10, 0, 1).ok, true);
  assert.equal(engine.placeMachine('iron_chest', 10, 1, 1).ok, true);
  const blockedRes = engine.placeMachine('splitter', 10, 0, 1);
  assert.equal(blockedRes.ok, false, 'Splitter cannot overwrite a solid chest');
  assert.equal(engine.getMachineAt(10, 0)?.type, 'belt', 'Existing belt must not be destroyed on failed placement');
  assert.equal(engine.getMachineAt(10, 1)?.type, 'chest');

  // 4. Failing due to zero splitter stock/materials must NOT demolish existing belts
  const emptyEngine = new CapytorioFactoryEngine();
  // Spend all starter splitters elsewhere so pocket has 0 splitters and 0 raw materials
  let spendX = -10;
  while (emptyEngine.getPocketItemCount('splitter') > 0) {
    assert.equal(emptyEngine.placeMachine('splitter', spendX, 0, 1).ok, true);
    spendX -= 2;
  }
  assert.equal(emptyEngine.placeMachine('transport_belt', 4, 0, 1).ok, true);
  const noStockRes = emptyEngine.placeMachine('splitter', 4, 0, 1);
  assert.equal(noStockRes.ok, false);
  assert.equal(emptyEngine.getMachineAt(4, 0)?.type, 'belt', 'Belt stays intact when player lacks splitter stock');
});

test('Capytorio hero riding a belt is sucked through splitters and dispatched across Left/Right lanes like an item', () => {
  const engine = new CapytorioFactoryEngine();

  // Build East-facing conveyor feeding a 1x2 splitter at (1, 0)/(1, 1) with BOTH exit belts (2, 0) & (2, 1)
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  const spRes = engine.placeMachine('splitter', 1, 0, 1);
  assert.equal(spRes.ok, true);
  assert.equal(engine.placeMachine('belt', 2, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 2, 1, 1).ok, true);

  const vel: [number, number] = [0, 0];
  const simulateRide = (startX: number, startZ: number): { x: number; z: number; gx: number; gz: number } => {
    let hx = startX;
    let hz = startZ;
    const dt = 0.025;
    for (let step = 0; step < 80; step++) {
      const pushed = engine.getBeltMomentumAtLocalPos(hx, hz, vel);
      assert.equal(pushed, true, `Hero must stay propelled while riding at (${hx.toFixed(2)}, ${hz.toFixed(2)})`);
      hx += vel[0] * dt;
      hz += vel[1] * dt;
      if (Math.round(hx / CAPYTORIO_TILE_SIZE) >= 2 && hx >= 2 * CAPYTORIO_TILE_SIZE) {
        break;
      }
    }
    return {
      x: hx,
      z: hz,
      gx: Math.round(hx / CAPYTORIO_TILE_SIZE),
      gz: Math.round(hz / CAPYTORIO_TILE_SIZE),
    };
  };

  // Approach belt feeding into splitter applies intake suction and lateral centering
  const approachOk = engine.getBeltMomentumAtLocalPos(0, 0.4, vel);
  assert.equal(approachOk, true);
  assert.ok(vel[0] > 0, 'Approach belt pulls East into splitter');
  assert.ok(vel[1] < 0, 'Approach belt gently centers hero toward lane centerline');

  // Pass 1 (balanced 50/50 split): exits onto Left exit belt (2, 0)
  const pass1 = simulateRide(0, 0);
  assert.equal(pass1.gx, 2, 'Pass 1 must ride completely through splitter onto outgoing belt column');
  assert.equal(pass1.gz, 0, 'Pass 1 exits via Left output belt (2, 0)');

  // Pass 2 (balanced 50/50 split): toggles and exits onto Right exit belt (2, 1)
  const pass2 = simulateRide(0, 0);
  assert.equal(pass2.gx, 2, 'Pass 2 must ride completely through splitter onto outgoing belt column');
  assert.equal(pass2.gz, 1, 'Pass 2 alternates to Right output belt (2, 1)');

  // Even if live item traffic / backed-up belt pins m.splitterToggle to 0 between rides,
  // hero transit must still strictly alternate Left -> Right -> Left -> Right!
  const spMachine = engine.getMachineAt(1, 0)!;
  spMachine.splitterToggle = 0;
  const pass3 = simulateRide(0, 0);
  assert.equal(pass3.gz, 0, 'Pass 3 alternates back to Left output belt (2, 0) despite item toggle reset');
  spMachine.splitterToggle = 0;
  const pass4 = simulateRide(0, 0);
  assert.equal(pass4.gz, 1, 'Pass 4 alternates to Right output belt (2, 1) despite item toggle reset');

  // Output Priority = Right routes hero strictly to Right exit (2, 1)
  engine.setSplitterConfigAt(1, 0, { outputPriority: 'right' });
  const passPrioRight = simulateRide(0, 0);
  assert.equal(passPrioRight.gz, 1, 'Right output priority dispatches hero to Right exit belt (2, 1)');

  // Filter on Right output (iron_ore) treats capybara as non-matching item and routes to Left exit (2, 0)
  engine.setSplitterConfigAt(1, 0, { outputPriority: 'right', filterItem: 'iron_ore' });
  const passFiltered = simulateRide(0, 0);
  assert.equal(
    passFiltered.gz,
    0,
    'Filtered splitter treats capybara as non-matching item and dispatches to non-filtered Left exit'
  );

  // When only one exit belt is connected (Right only) with no priority/filter, hero rides onto that connected exit
  engine.setSplitterConfigAt(1, 0, { outputPriority: 'none', filterItem: null });
  engine.demolishAt(2, 0);
  const passSingleExit = simulateRide(0, 0);
  assert.equal(passSingleExit.gx, 2);
  assert.equal(passSingleExit.gz, 1, 'Single connected outgoing belt receives hero seamlessly');
});

test('Capytorio hero can walk freely through splitters from any direction without pushback or lateral suction', () => {
  const engine = new CapytorioFactoryEngine();
  // East-facing 1x2 splitter at (1, 0)/(1, 1) with approach belt at (0, 0)
  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('splitter', 1, 0, 1).ok, true);

  const vel: [number, number] = [0, 0];
  const splitterX = 1 * CAPYTORIO_TILE_SIZE;
  const splitterZ = 0;

  // Walking West (against East-facing splitter): zero opposing pushback
  assert.equal(engine.getBeltMomentumAtLocalPos(splitterX, splitterZ, vel, -8, 0), false);
  assert.deepEqual(vel, [0, 0]);

  // Walking South (sideways across East-facing splitter): zero lateral yank or pushback
  assert.equal(engine.getBeltMomentumAtLocalPos(splitterX, splitterZ, vel, 0, 8), false);
  assert.deepEqual(vel, [0, 0]);

  // Walking North (sideways opposite): zero lateral yank or pushback
  assert.equal(engine.getBeltMomentumAtLocalPos(splitterX, splitterZ, vel, 0, -8), false);
  assert.deepEqual(vel, [0, 0]);

  // Walking diagonally across splitter (NE): zero lateral deflection
  assert.equal(engine.getBeltMomentumAtLocalPos(splitterX, splitterZ, vel, 6, -6), false);
  assert.deepEqual(vel, [0, 0]);

  // Walking East (aligned with East-facing splitter): gentle forward assist with zero lateral yank
  assert.equal(engine.getBeltMomentumAtLocalPos(splitterX, splitterZ, vel, 8, 0), true);
  assert.ok(vel[0] > 0, 'Walking with splitter gets gentle forward assist');
  assert.equal(vel[1], 0, 'Walking with splitter has zero lateral port yank');

  // Actively walking sideways across approach belt (0, 0) does NOT laterally suck into splitter
  assert.equal(engine.getBeltMomentumAtLocalPos(0, 0.4, vel, 0, 8), true);
  assert.equal(vel[1], 0, 'Actively walking across approach belt skips lateral splitter suction');
});

test('Assembling Machine stops crafting and freezes 3D working animation when output buffer is full (blocked belt)', () => {
  const engine = new CapytorioFactoryEngine();
  const baseAsm = engine.serialize();
  engine.hydrate({
    ...baseAsm,
    player: {
      ...baseAsm.player,
      pocketItems: {
        ...baseAsm.player.pocketItems,
        assembling_machine_1: 4,
        inserter: 4,
        transport_belt: 4,
        electric_furnace: 4,
      },
    },
  });

  // Place Assembling machine 1 (3x3 footprint: gx=10..12, gz=10..12), output Inserter at (13, 11) facing East,
  // and a single dead-end output belt at (14, 11) facing East that is completely full, powered via poles from UFO hub.
  // Use copper_cable (1 copper_plate [stack 100] -> 2 copper_cable [stack 200]) to verify multi-output x2 non-overfill & stack capacities.
  assert.equal(engine.placeMachine('small_electric_pole', 9, 10, 0).ok, true);
  assert.equal(engine.placeMachine('small_electric_pole', 13, 10, 0).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 10, 10, 1, 'copper_cable').ok, true);
  assert.equal(engine.placeMachine('inserter', 13, 11, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 14, 11, 1).ok, true);

  const asm = engine.machines.get(tileKey(10, 10))!;
  const belt = engine.machines.get(tileKey(14, 11))!;
  for (let lane = 0; lane < 2; lane++) {
    for (let slot = 0; slot < 4; slot++) {
      belt.beltItems.push({ item: 'copper_cable', progress: 0.12 + slot * 0.24, lane: lane as 0 | 1 });
    }
  }
  asm.inputBuffer.copper_plate = 16;
  // Multi-output copper_cable yields 2 per craft: starting at 199/200 must NOT overfill to 201/200
  asm.outputBuffer.copper_cable = 199;
  for (let i = 0; i < 30; i++) {
    engine.step(0.1);
  }
  assert.equal(
    asm.outputBuffer.copper_cable,
    199,
    'Assembler yielding x2 per craft must not overfill 199/200 to 201/200'
  );
  assert.equal(asm.craftProgress, 0, 'craftProgress stays 0 when next batch would exceed output stack cap');
  assert.equal(engine.inspectTileSnapshot(10, 10).machine?.status, 'Full');

  // Drop to 198/200 with pending productivity bonus -> fills cleanly to exact 200/200 (never 202/200)
  asm.outputBuffer.copper_cable = 198;
  asm.productivityProgress = 0.99;
  for (let i = 0; i < 40; i++) {
    engine.step(0.1);
  }
  const outputAfterFull = asm.outputBuffer.copper_cable ?? 0;
  assert.equal(outputAfterFull, 200, `Assembler output buffer stops at exact stack cap 200 (got ${outputAfterFull})`);
  assert.equal(asm.craftProgress, 0, 'craftProgress must reset to 0 immediately when output buffer hits full');
  const platesAfterFull = asm.inputBuffer.copper_plate ?? 0;
  const producedAfterFull = engine.serialize().player.totalProduced;
  const detailFull = engine.inspectTileSnapshot(10, 10);
  assert.equal(detailFull.machine?.status, 'Full', 'Inspected assembler must report Full status');
  assert.equal(detailFull.machine?.craftProgress, 0, 'Inspected assembler must report 0 craftProgress when Full');
  assert.equal(detailFull.machine?.inputCapacity, 100, '1-ingredient copper_cable assembler reports inputCapacity 100 (1 stack of copper_plate)');
  assert.equal(detailFull.machine?.outputCapacity, 200, 'copper_cable assembler reports outputCapacity 200 (1 stack of copper_cable)');
  engine.inspectTileAt(10, 10);
  const uiSnap = engine.getUiSnapshot();
  assert.equal(uiSnap.inspectedMachine?.inputCapacity, 100, 'UI snapshot reports inputCapacity 100');
  assert.equal(uiSnap.inspectedMachine?.outputCapacity, 200, 'UI snapshot reports outputCapacity 200');

  // Switching to 2-ingredient electronic_circuit (iron_plate 100 + copper_cable 200) scales inputCapacity to 300
  assert.equal(engine.placeMachine('assembling_machine_1', 10, 15, 1, 'electronic_circuit').ok, true);
  assert.equal(
    engine.inspectTileSnapshot(10, 15).machine?.inputCapacity,
    300,
    '2-ingredient electronic_circuit assembler reports inputCapacity 300 (100 iron_plate + 200 copper_cable)'
  );

  // Step 100 more ticks while belt stays blocked: zero further crafting or ingredient drain
  for (let i = 0; i < 100; i++) {
    engine.step(0.1);
  }
  assert.equal(asm.outputBuffer.copper_cable, outputAfterFull, 'Output buffer stays frozen while belt is full');
  assert.equal(asm.inputBuffer.copper_plate, platesAfterFull, 'Input ingredients must not drain while output is full');
  assert.equal(engine.serialize().player.totalProduced, producedAfterFull, 'totalProduced must not advance while output is full');
  assert.equal(asm.craftProgress, 0, 'craftProgress remains strictly 0 while output is full');

  // Verify 3D Capytorio3DRenderer stops spinning gears, parks press head, and dims status lamp when Full
  const renderer3d = new Capytorio3DRenderer();
  try {
    const camX = CAPYTORIO_WORLD_ORIGIN_X + 11 * CAPYTORIO_TILE_SIZE;
    const camZ = CAPYTORIO_WORLD_ORIGIN_Z + 11 * CAPYTORIO_TILE_SIZE;
    renderer3d.sync(engine, camX, camZ, 0.05, 1.0, true, 26);
    const activeGroups = (renderer3d as unknown as { activeMachineGroups: Map<string, THREE.Group> }).activeMachineGroups;
    const asmGroup = activeGroups.get(tileKey(10, 10));
    assert.ok(asmGroup, 'Assembler 3D group should be active');
    const gearA = asmGroup.userData.gearA as THREE.Object3D;
    const pressHead = asmGroup.userData.pressHead as THREE.Object3D;
    const statusLamp = asmGroup.userData.statusLamp as THREE.Mesh;
    const matIdle = (renderer3d as unknown as { matStatusLampIdle: THREE.Material }).matStatusLampIdle;
    const matOn = (renderer3d as unknown as { matStatusLampOn: THREE.Material }).matStatusLampOn;
    const rotBefore = gearA.rotation.y;

    renderer3d.sync(engine, camX, camZ, 0.05, 2.5, true, 26);
    assert.equal(gearA.rotation.y, rotBefore, 'Assembler gears must stop spinning completely when output is full');
    assert.equal(pressHead.position.y, 1.66, 'Assembler press head must park at rest when output is full');
    assert.equal(statusLamp.material, matIdle, 'Assembler status lamp must switch to idle when output is full');

    // Clear space in output buffer -> assembler immediately resumes crafting and animating
    asm.outputBuffer.copper_cable = 198;
    engine.step(0.1);
    assert.ok(asm.craftProgress > 0.01, 'Assembler resumes crafting once output buffer drops below stack cap');
    assert.equal(engine.inspectTileSnapshot(10, 10).machine?.status, 'Working');

    renderer3d.sync(engine, camX, camZ, 0.05, 2.6, true, 26);
    assert.notEqual(gearA.rotation.y, rotBefore, 'Assembler gears resume spinning once crafting resumes');
    assert.equal(statusLamp.material, matOn, 'Assembler status lamp lights up once crafting resumes');
  } finally {
    renderer3d.dispose();
  }

  // Verify walk-by auto-pickup does NOT vacuum outputs out of Assembling Machines or Furnaces
  const asmCountBeforeWalk = asm.outputBuffer.copper_cable ?? 0;
  const asmLocalX = (10 + 1.5) * CAPYTORIO_TILE_SIZE;
  const asmLocalZ = (10 + 1.5) * CAPYTORIO_TILE_SIZE;
  const walkedNearAsm = engine.collectFromNearbyChestsAndOutputs(asmLocalX, asmLocalZ, 3.8);
  assert.equal(walkedNearAsm, 0, 'Walking near an Assembling Machine must not auto-vacuum its outputBuffer');
  assert.equal(asm.outputBuffer.copper_cable, asmCountBeforeWalk, 'Assembler outputBuffer stays untouched while player stands next to it');

  // Verify 3x3 Electric furnace also resets craftProgress cleanly when output buffer hits full stack (100 plates) and is not auto-vacuumed
  assert.equal(engine.placeMachine('small_electric_pole', 17, 10, 0).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 18, 10, 1).ok, true);
  const furnace = engine.machines.get(tileKey(18, 10))!;
  furnace.inputBuffer.iron_ore = 10;
  furnace.outputBuffer.iron_plate = 99;
  for (let i = 0; i < 40; i++) {
    engine.step(0.1);
  }
  assert.equal(furnace.outputBuffer.iron_plate, 100, 'Furnace stops at full stack output cap 100');
  assert.equal(furnace.craftProgress, 0, 'Furnace craftProgress resets to 0 when output is full');
  assert.equal(engine.inspectTileSnapshot(18, 10).machine?.status, 'Full');
  assert.equal(
    engine.collectFromNearbyChestsAndOutputs((18 + 1) * CAPYTORIO_TILE_SIZE, (10 + 1) * CAPYTORIO_TILE_SIZE, 3.8),
    0,
    'Walking near a Furnace must not auto-vacuum its outputBuffer'
  );
  assert.equal(furnace.outputBuffer.iron_plate, 100);

  // Verify perpendicular belt far-lane backpressure with iron_gear_wheel (2 iron_plate -> 1 iron_gear_wheel [stack 100]):
  // belt running South (dir=2, right=West) with East-facing inserter dropping onto far/East lane (lane 0, 4/4 full)
  assert.equal(engine.placeMachine('small_electric_pole', 23, 10, 0).ok, true);
  assert.equal(engine.placeMachine('small_electric_pole', 27, 10, 0).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 24, 10, 1, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('inserter', 27, 11, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 28, 11, 2).ok, true); // perpendicular South-bound belt
  const asmPerp = engine.machines.get(tileKey(24, 10))!;
  const insPerp = engine.machines.get(tileKey(27, 11))!;
  const beltPerp = engine.machines.get(tileKey(28, 11))!;
  // Fill only far lane (lane 0) to 4/4; leave near lane (lane 1) completely empty (beltItems.length === 4 < 8)
  for (let slot = 0; slot < 4; slot++) {
    beltPerp.beltItems.push({ item: 'iron_gear_wheel', progress: 0.12 + slot * 0.24, lane: 0 });
  }
  asmPerp.outputBuffer.iron_gear_wheel = 95;
  asmPerp.inputBuffer.iron_plate = 20;
  for (let i = 0; i < 160; i++) {
    engine.step(0.1);
  }
  assert.equal(insPerp.holdingItem, null, 'Inserter must not grab extra item when perpendicular belt far lane is full');
  assert.equal(asmPerp.outputBuffer.iron_gear_wheel, 100, 'Assembler fills output buffer to full 100-stack behind full far belt lane');
  assert.equal(asmPerp.craftProgress, 0, 'Assembler stops crafting once output buffer fills behind full far belt lane');
});

test('Factorio 2.1.26 Catalog Integrity: zero banned legacy names, zero duplicates, no rocket_control_unit, exact footprints, v2 rejection, categories parser, UFO furnaces & wood fuel', () => {
  // 1. Zero banned legacy strings across item, machine, recipe, tech, tutorial, and Capypedia catalogs
  const bannedLegacyPatterns: Array<{ label: string; regex: RegExp }> = [
    { label: 'Smart Inserter', regex: /Smart Inserter/i },
    { label: 'Electric Foundry', regex: /Electric Foundry/i },
    { label: 'Coal Steam Generator', regex: /Coal Steam Generator/i },
    { label: 'Science Lab', regex: /Science Lab/i },
    { label: 'Belt Splitter', regex: /Belt Splitter/i },
    { label: 'Underground Tunnel', regex: /Underground Tunnel/i },
    { label: 'Supply Chest', regex: /Supply Chest/i },
    { label: 'standalone Mining Drill', regex: /(?<!Electric |Burner |Big )Mining Drill/i },
    { label: 'Starter Building', regex: /Starter (?:Quickbar )?Building/i },
    { label: 'Base Machine', regex: /\bBase Machine\b/i },
  ];
  const pediaCatalog = buildCapytorioPediaCatalog();
  const textsToCheck: Array<{ source: string; text: string }> = [
    ...Object.entries(CAPYTORIO_ITEM_CATALOG).map(([id, meta]) => ({
      source: `item:${id}`,
      text: `${meta.name} | ${meta.shortName}`,
    })),
    ...Object.entries(CAPYTORIO_MACHINE_SPECS).map(([id, spec]) => ({
      source: `machineSpec:${id}`,
      text: `${spec.name} | ${spec.shortName} | ${spec.description}`,
    })),
    ...CAPYTORIO_RECIPES.map((r) => ({ source: `recipe:${r.id}`, text: r.name })),
    ...CAPYTORIO_TECHS.map((t) => ({
      source: `tech:${t.id}`,
      text: `${t.name} | ${t.subtitle} | ${t.effectSummary}`,
    })),
    ...CAPYGAME_TUTORIALS.map((tut) => ({
      source: `tutorial:${tut.id}`,
      text: `${tut.title} | ${tut.summary} | ${tut.steps.map((s) => `${s.title} ${s.instruction} ${s.controlHint}`).join(' ')}`,
    })),
    ...pediaCatalog.map((e) => ({
      source: `pedia:${e.id}`,
      text: `${e.title} | ${e.subtitle} | ${e.description} | ${e.sourceSummary ?? ''} | ${e.stats.map((s) => `${s.label} ${s.value}`).join(' ')} | ${e.tips.join(' ')}`,
    })),
  ];
  for (const { source, text } of textsToCheck) {
    for (const { label, regex } of bannedLegacyPatterns) {
      assert.equal(
        regex.test(text),
        false,
        `Found banned legacy string "${label}" in ${source}: ${text}`
      );
    }
  }

  // 2. Zero duplicate IDs in buildUnifiedInventory (showAllItems: true) and filterCraftCatalog across all tabs
  const freshEngine = new CapytorioFactoryEngine();
  const invAll = buildUnifiedInventory(freshEngine.getUiSnapshot(), {
    searchQuery: '',
    showAllItems: true,
  });
  const invIds = invAll.entries.map((e) => e.id);
  assert.equal(new Set(invIds).size, invIds.length, 'buildUnifiedInventory must have zero duplicate IDs');

  const craftTabs = ['logistics', 'production', 'intermediate', 'combat', 'science', 'lua'] as const;
  const seenRecipeIdsAcrossTabs = new Set<string>();
  const pocketRecipes = CAPYTORIO_RECIPES.filter((r) => r.pocketCraftable);
  for (const tab of craftTabs) {
    const filtered = filterCraftCatalog(freshEngine.getUiSnapshot().pocketItems, pocketRecipes, {
      craftGroup: tab,
      searchQuery: '',
      showOnlyCraftable: false,
    });
    const tabIds = filtered.recipes.map((r) => r.id);
    assert.equal(new Set(tabIds).size, tabIds.length, `filterCraftCatalog(${tab}) must have zero duplicate IDs`);
    for (const rid of tabIds) {
      assert.equal(
        seenRecipeIdsAcrossTabs.has(rid),
        false,
        `Recipe ${rid} appeared in multiple crafting tabs (duplicate in ${tab})`
      );
      seenRecipeIdsAcrossTabs.add(rid);
    }
  }

  // 3. Zero rocket_control_unit / rocket-control-unit entries anywhere + exact Factorio 2.1.26 rocket_part recipe
  assert.equal(Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, 'rocket_control_unit'), false);
  assert.equal(RECIPE_BY_ID.has('rocket_control_unit'), false);
  assert.equal(
    CAPYTORIO_RECIPES.some(
      (r) =>
        r.result === 'rocket_control_unit' ||
        r.ingredients.some((ing) => ing.item === 'rocket_control_unit')
    ),
    false
  );
  for (const packFile of CAPYTORIO_LUA_PACK_FILES) {
    const rawPack = fs.readFileSync(path.resolve(process.cwd(), 'public/data/capytorio', packFile), 'utf8');
    assert.equal(
      /rocket[_-]control[_-]unit/i.test(rawPack),
      false,
      `${packFile} must not contain rocket-control-unit`
    );
  }
  const rocketPart = RECIPE_BY_ID.get('rocket_part');
  assert.ok(rocketPart, 'rocket_part recipe must exist');
  assert.deepEqual(rocketPart.ingredients, [
    { item: 'processing_unit', count: 10 },
    { item: 'low_density_structure', count: 10 },
    { item: 'rocket_fuel', count: 10 },
  ]);

  // 4. Exact footprints for Stage 1 aligned entities
  assert.deepEqual(getCapytorioFootprint('furnace', 'electric_furnace', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('furnace', 'stone_furnace', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('furnace', 'steel_furnace', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('drill', 'electric_mining_drill', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('assembler', 'assembling_machine_1', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('lab', 'lab', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('splitter', 'splitter', 0), { width: 2, height: 1 });
  assert.deepEqual(getCapytorioFootprint('splitter', 'splitter', 1), { width: 1, height: 2 });
  assert.deepEqual(getCapytorioFootprint('chest', 'small_electric_pole', 0), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioFootprint('chest', 'medium_electric_pole', 0), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioFootprint('chest', 'big_electric_pole', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('chest', 'substation', 0), { width: 2, height: 2 });

  // 5. Clean rejection of legacy version: 2..7 saves by BOTH shallow & full sanitizers + Envelope v1 acceptance
  const validEnv = freshEngine.serialize();
  assert.equal(validEnv.format, 'capytorio-save-envelope');
  assert.equal(validEnv.schemaVersion, 1);
  assert.equal(
    sanitizeCapytorioStateShallow(validEnv),
    validEnv,
    'Shallow guard accepts Envelope v1 zero-clone (returns same reference)'
  );
  assert.ok(sanitizeCapytorioState(validEnv), 'Full sanitizer accepts Envelope v1');
  const legacyV7 = {
    version: 7,
    mapGen: validEnv.surfaces.capys_world.mapGen,
    machines: [],
    pocketItems: {},
    unlockedTechs: [],
  };
  assert.equal(sanitizeCapytorioStateShallow(legacyV7), undefined, 'Shallow guard rejects legacy version 7');
  assert.equal(sanitizeCapytorioState(legacyV7), undefined, 'Full sanitizer rejects legacy version 7');
  const legacyV6 = { ...legacyV7, version: 6 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV6), undefined, 'Shallow guard rejects legacy version 6');
  assert.equal(sanitizeCapytorioState(legacyV6), undefined, 'Full sanitizer rejects legacy version 6');
  const legacyV5 = { ...legacyV7, version: 5 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV5), undefined, 'Shallow guard rejects legacy version 5');
  assert.equal(sanitizeCapytorioState(legacyV5), undefined, 'Full sanitizer rejects legacy version 5');
  const legacyV4 = { ...legacyV7, version: 4 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV4), undefined, 'Shallow guard rejects legacy version 4');
  assert.equal(sanitizeCapytorioState(legacyV4), undefined, 'Full sanitizer rejects legacy version 4');
  const legacyV3 = { ...legacyV7, version: 3 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV3), undefined, 'Shallow guard rejects legacy version 3');
  assert.equal(sanitizeCapytorioState(legacyV3), undefined, 'Full sanitizer rejects legacy version 3');
  const legacyV2 = { ...legacyV7, version: 2 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV2), undefined, 'Shallow guard rejects legacy version 2');
  assert.equal(sanitizeCapytorioState(legacyV2), undefined, 'Full sanitizer rejects legacy version 2');

  // 5B. Protected recovery items land on dry ground, resist spill eviction, and round-trip in v7 saves
  const recEngine = new CapytorioFactoryEngine();
  recEngine.resetToBlankStarterField();
  recEngine.beltEndSpillEnabled = true;
  assert.equal(recEngine.spawnProtectedRecoveryItem('processing_unit', 0, 0), true);
  assert.equal(recEngine.spilledItems.length, 1);
  assert.equal(recEngine.spilledItems[0].isProtectedRecovery, true);
  const landedGx = Math.round(recEngine.spilledItems[0].lx / CAPYTORIO_TILE_SIZE);
  const landedGz = Math.round(recEngine.spilledItems[0].lz / CAPYTORIO_TILE_SIZE);
  assert.equal(recEngine.isTileWater(landedGx, landedGz), false, 'Protected recovery item must land on dry ground');

  // Saturate spilledItems with settled unprotected items and verify belt spill eviction never drops protected item
  for (let i = 0; i < MAX_CAPYTORIO_SPILLED_ITEMS + 5; i++) {
    recEngine.spilledItems.push({
      uid: 10000 + i,
      item: 'iron_ore',
      lx: 5,
      y: 0,
      lz: 5,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vrz: 0,
      squish: 0,
      settled: true,
      ageSec: 5,
    });
  }
  recEngine.addPocketItem('transport_belt', 1);
  const spillBelt = recEngine.placeMachine('transport_belt', 6, 0, 1).machine!;
  spillBelt.beltItems.push({ item: 'copper_ore', progress: 0.99, lane: 0, edgeProgress: 0.99 });
  for (let i = 0; i < 15; i++) recEngine.step(0.05);
  assert.ok(
    recEngine.spilledItems.some((s) => s.item === 'processing_unit' && s.isProtectedRecovery === true),
    'Protected recovery item must survive MAX_CAPYTORIO_SPILLED_ITEMS belt spill eviction'
  );
  const v7RoundTrip = new CapytorioFactoryEngine(recEngine.serialize());
  assert.ok(
    v7RoundTrip.spilledItems.some((s) => s.item === 'processing_unit' && s.isProtectedRecovery === true),
    'Protected recovery flag must persist across v7 serialize/hydrate'
  );

  // 5C. Shoreline-edge protected recovery items never bounce or separate onto adjacent water tiles
  const shoreEngine = new CapytorioFactoryEngine();
  let shoreGx = 0;
  let shoreGz = 0;
  let foundShore = false;
  for (let r = 1; r <= 120 && !foundShore; r++) {
    for (let dz = -r; dz <= r && !foundShore; dz++) {
      for (let dx = -r; dx <= r && !foundShore; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        if (!shoreEngine.isTileWater(dx, dz) && shoreEngine.isTileWater(dx + 1, dz)) {
          shoreGx = dx;
          shoreGz = dz;
          foundShore = true;
        }
      }
    }
  }
  assert.equal(foundShore, true, 'Found dry shoreline tile adjacent to water');
  const edgeLx = shoreGx * CAPYTORIO_TILE_SIZE + CAPYTORIO_TILE_SIZE * 0.49;
  const edgeLz = shoreGz * CAPYTORIO_TILE_SIZE;
  for (let i = 0; i < 30; i++) {
    assert.equal(shoreEngine.spawnProtectedRecoveryItem('iron_plate', edgeLx, edgeLz), true);
  }
  for (let step = 0; step < 240; step++) {
    shoreEngine.step(1 / 30);
  }
  const settledOnWater = shoreEngine.spilledItems.filter((sp) =>
    shoreEngine.isTileWater(
      Math.round(sp.lx / CAPYTORIO_TILE_SIZE),
      Math.round(sp.lz / CAPYTORIO_TILE_SIZE)
    )
  ).length;
  assert.equal(
    settledOnWater,
    0,
    `Expected 0 protected recovery items settled on water after shoreline edge pop, got ${settledOnWater}`
  );

  // 6. parseCapytorioLuaCatalog handles Factorio 2.1 categories = {"smelting"} / {"rocket-building"} & 0.5s default energy_required
  const f21Lua = `
    data:extend({
      {
        type = "recipe",
        name = "test-smelt-bar",
        categories = { "smelting" },
        ingredients = { { type = "item", name = "iron-ore", amount = 1 } },
        results = { { type = "item", name = "iron-plate", amount = 1 } }
      },
      {
        type = "recipe",
        name = "test-rocket-stage",
        categories = { "rocket-building" },
        ingredients = { { type = "item", name = "iron-plate", amount = 2 } },
        results = { { type = "item", name = "rocket-part", amount = 1 } }
      }
    })
  `;
  const parsedF21 = parseCapytorioLuaCatalog(f21Lua, 'data:extend({})');
  assert.equal(parsedF21.recipes.length, 2);
  assert.equal(parsedF21.recipes[0].station, 'furnace');
  assert.equal(parsedF21.recipes[0].pocketCraftable, false);
  assert.equal(parsedF21.recipes[0].craftTimeSec, 0.5);
  assert.equal(parsedF21.recipes[1].pocketCraftable, false);
  assert.equal(parsedF21.recipes[1].craftTimeSec, 0.5);

  // 7. UFO Landing Pad electric_furnace stock (16 + 4 starter = 20), tech lock, & wood tree harvest/fuel
  assert.equal(CAPYTORIO_LANDING_PAD_STARTER_ITEMS.electric_furnace, 16);
  assert.equal(CAPYTORIO_STARTER_POCKET_BUILDINGS.electric_furnace, 4);
  assert.equal(
    freshEngine.getLandingPadItemCount('electric_furnace') + freshEngine.getPocketItemCount('electric_furnace'),
    20
  );
  const efRecipe = RECIPE_BY_ID.get('electric_furnace');
  assert.ok(efRecipe);
  assert.equal(efRecipe.unlockedByDefault, false);
  assert.equal(efRecipe.requiredTechId, 'advanced_material_processing_2');
  assert.equal(freshEngine.isRecipeUnlocked('electric_furnace'), false);
  assert.equal(getCapytorioLegacyGeneratorFuelDurationSec('wood'), 5.0);

  let sampleTree: [number, number] | null = null;
  for (let gx = -80; gx <= 80 && !sampleTree; gx++) {
    for (let gz = -80; gz <= 80 && !sampleTree; gz++) {
      if (freshEngine.hasTreeAt(gx, gz)) sampleTree = [gx, gz];
    }
  }
  assert.ok(sampleTree, 'Found tree for wood harvest & steam engine burn verification');
  assert.equal(freshEngine.handMineAt(sampleTree![0], sampleTree![1], 2), 'wood');
  assert.equal(freshEngine.getPocketItemCount('wood'), 3);
  assert.equal(freshEngine.fallenTrees.length, 1);
  assert.ok(freshEngine.getFallenOrangeCount() >= 1);
  assert.equal(freshEngine.placeMachine('steam_engine', 4, 0, 1).ok, true);
  assert.equal(freshEngine.insertPocketFuelToGenerator(4, 0, 3), 3);
  assert.equal(freshEngine.getPocketItemCount('wood'), 0);
  const gen = freshEngine.getMachineAt(4, 0)!;
  assert.ok(gen.fuelTimer > 0 && gen.fuelTimer <= getCapytorioLegacyGeneratorFuelDurationSec('wood') + 0.01);
});

test('Factorio 2.1.26 Furnace Smelting Tech Lock: steel_plate requires steel_processing across pocket load, belt/inserter delivery, and step()', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  assert.equal(engine.isRecipeUnlocked('steel_plate'), false, 'steel_plate starts locked');

  // Power the test area with a fueled Steam engine
  engine.addPocketItem('steam_engine', 1);
  engine.addPocketItem('coal', 10);
  assert.equal(engine.placeMachine('steam_engine', 0, 10, 0).ok, true);
  assert.equal(engine.insertPocketFuelToGenerator(0, 10, 5), 5);

  // Furnace #1 (pocket insertion test): 3x3 electric_furnace at (4, 0)
  engine.addPocketItem('electric_furnace', 2);
  assert.equal(engine.placeMachine('electric_furnace', 4, 0, 0).ok, true);
  engine.addPocketItem('iron_plate', 20);

  // Locked: preferred-item pocket insertion and auto-scan must both reject iron_plate
  assert.equal(
    engine.insertPocketInputsForMachine(4, 0, 1, 'iron_plate'),
    0,
    'insertPocketInputsForMachine(preferred=iron_plate) must reject locked steel_plate smelting'
  );
  assert.equal(
    engine.insertPocketInputsForMachine(4, 0, 1),
    0,
    'insertPocketInputsForMachine(auto-scan) must reject locked steel_plate smelting'
  );
  assert.equal(engine.getMachineAt(4, 0)?.inputBuffer.iron_plate ?? 0, 0);

  // Locked: belt -> inserter -> furnace delivery must also reject iron_plate
  // Furnace #2 at (12, 0) (covers x=12..14, z=0..2), inserter at (11, 1) facing East (dir=1), belt at (10, 1)
  assert.equal(engine.placeMachine('small_electric_pole', 11, 0, 0).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 12, 0, 0).ok, true);
  engine.addPocketItem('transport_belt', 1);
  engine.addPocketItem('inserter', 1);
  assert.equal(engine.placeMachine('transport_belt', 10, 1, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', 11, 1, 1).ok, true);

  const belt = engine.getMachineAt(10, 1)!;
  const ef2 = engine.getMachineAt(12, 0)!;
  belt.beltItems.push({ item: 'iron_plate', progress: 0.5, lane: 0 });
  belt.beltItems.push({ item: 'iron_plate', progress: 0.7, lane: 1 });

  for (let i = 0; i < 100; i++) engine.step(0.1);
  assert.equal(
    ef2.inputBuffer.iron_plate ?? 0,
    0,
    'Inserter must not load iron_plate into electric_furnace while steel_processing is locked'
  );
  assert.equal(
    ef2.outputBuffer.steel_plate ?? 0,
    0,
    'Furnace #2 must not smelt steel_plate while steel_processing is locked'
  );
  assert.equal(belt.beltItems.length, 2, 'Rejected iron_plate items remain safely on the belt');

  // Defense-in-depth: even if iron_plate is already present in inputBuffer, step() must not smelt while locked
  const ef1 = engine.getMachineAt(4, 0)!;
  ef1.inputBuffer.iron_plate = 5;
  for (let i = 0; i < 120; i++) engine.step(0.1);
  assert.equal(
    ef1.outputBuffer.steel_plate ?? 0,
    0,
    'step() furnace smelting loop must not produce steel_plate while steel_processing is locked'
  );
  assert.equal(ef1.inputBuffer.iron_plate, 5, 'Locked furnace must not consume buffered iron_plate');
  delete ef1.inputBuffer.iron_plate;

  // Unlock steel_processing via real lab research
  engine.addPocketItem('lab', 1);
  assert.equal(engine.placeMachine('lab', 0, 0, 0).ok, true);
  assert.equal(engine.selectActiveTech('steel_processing'), true);
  const steelTech = TECH_BY_ID.get('steel_processing')!;
  const sciCost = steelTech.cost.automation_science_pack ?? 5;
  engine.addPocketItem('automation_science_pack', sciCost);
  assert.equal(engine.feedPocketScienceToLabs(), sciCost);
  assert.equal(engine.isRecipeUnlocked('steel_plate'), true, 'steel_plate unlocked after steel_processing');

  // Unlocked: pocket insertion succeeds and smelts steel_plate: 1
  assert.equal(
    engine.insertPocketInputsForMachine(4, 0, 1, 'iron_plate'),
    5,
    'Pocket insertion loads 5 iron_plate once steel_processing is unlocked'
  );

  // Unlocked: belt -> inserter delivery loads 5 iron_plate into furnace #2 and smelts steel_plate: 1
  for (let i = 0; i < 3; i++) {
    belt.beltItems.push({ item: 'iron_plate', progress: 0.2 + i * 0.2, lane: (i % 2) as 0 | 1 });
  }
  for (let i = 0; i < 200; i++) engine.step(0.1);

  assert.equal(
    ef1.outputBuffer.steel_plate ?? 0,
    1,
    'Furnace #1 smelts steel_plate: 1 via pocket insertion after steel_processing unlock'
  );
  assert.equal(
    ef2.outputBuffer.steel_plate ?? 0,
    1,
    'Furnace #2 smelts steel_plate: 1 via belt/inserter delivery after steel_processing unlock'
  );
});

test('Underground belts intelligently fast-replace regular belts and smart-drag across straight belt sections', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('transport_belt', 30);
  engine.addPocketItem('underground_belt', 12);

  // Lay a straight line of East-facing (dir=1) regular belts at gz=6, gx=4..10
  for (let gx = 4; gx <= 10; gx++) {
    assert.equal(engine.placeMachine('transport_belt', gx, 6, 1).ok, true);
  }
  const beltsAfterLay = engine.getPocketItemCount('transport_belt');

  // 1. Single-click fast-replace over existing regular belt auto-inherits dir=1 and refunds belt
  const entryClick = engine.placeMachine('underground_belt', 5, 6, 0);
  assert.equal(entryClick.ok, true, 'Underground belt must fast-replace existing regular belt');
  assert.equal(entryClick.machine?.type, 'tunnel');
  assert.equal(entryClick.machine?.dir, 1, 'Must auto-inherit replaced belt direction (East)');
  assert.equal(
    engine.getPocketItemCount('transport_belt'),
    beltsAfterLay + 1,
    'Must refund replaced regular belt to pocket'
  );

  // 2. Place perpendicular crossing North-facing belt at (7, 6) — must NOT be erased when completing pair!
  assert.equal(engine.demolishAt(7, 6), 'belt');
  assert.equal(engine.placeMachine('transport_belt', 7, 6, 0).ok, true);

  // Complete the pair by clicking on regular belt at (9, 6): clears & refunds straight East belts at (6,6) & (8,6) + (9,6),
  // while leaving perpendicular crossing belt at (7, 6) completely intact!
  const beltsBeforeExit = engine.getPocketItemCount('transport_belt');
  const exitClick = engine.placeMachine('underground_belt', 9, 6, 2);
  assert.equal(exitClick.ok, true);
  assert.equal(exitClick.machine?.dir, 1, 'Exit hood must inherit East direction');
  assert.equal(engine.getMachineAt(6, 6), undefined, 'Intermediate straight East belt at (6,6) must be cleared');
  assert.equal(engine.getMachineAt(8, 6), undefined, 'Intermediate straight East belt at (8,6) must be cleared');
  assert.equal(
    engine.getMachineAt(7, 6)?.type,
    'belt',
    'Perpendicular crossing belt at (7,6) must be preserved untouched'
  );
  assert.equal(engine.getMachineAt(7, 6)?.dir, 0);
  assert.equal(
    engine.getPocketItemCount('transport_belt'),
    beltsBeforeExit + 3,
    'All 3 replaced/cleared East belts ((6,6), (8,6), (9,6)) must be refunded'
  );

  // 3. Smart-dragging an Underground belt along a straight section of regular belts (gz=10, gx=4..10)
  for (let gx = 4; gx <= 10; gx++) {
    assert.equal(engine.placeMachine('transport_belt', gx, 10, 1).ok, true);
  }
  const beltsBeforeDrag = engine.getPocketItemCount('transport_belt');
  const ugBeforeDrag = engine.getPocketItemCount('underground_belt');

  engine.beginHistoryBatch('Smart underground belt');
  const session = engine.createSmartUndergroundBeltDragSession('underground_belt', 4, 10, false);
  assert.ok(session, 'Must create SmartUndergroundBeltDragSession');
  assert.equal(session.entryPlaced, false, 'Must defer entry placement until first drag step');

  // Drag smoothly East to (9, 10) (span 5 = within Yellow maxSpan+1 = 6)
  for (let gx = 5; gx <= 9; gx++) {
    const stepRes = engine.stepSmartUndergroundBeltDrag(session, gx, 10);
    assert.equal(stepRes.changed, true);
  }
  assert.equal(engine.getMachineAt(4, 10)?.type, 'tunnel', 'Entry hood at (4,10)');
  assert.equal(engine.getMachineAt(4, 10)?.dir, 1);
  assert.equal(engine.getMachineAt(9, 10)?.type, 'tunnel', 'Exit hood at (9,10)');
  assert.equal(engine.getMachineAt(9, 10)?.dir, 1);
  for (let gx = 5; gx <= 8; gx++) {
    assert.equal(engine.getMachineAt(gx, 10), undefined, `Intermediate regular belt at (${gx},10) must be cleared`);
  }
  assert.equal(engine.getMachineAt(10, 10)?.type, 'belt', 'Regular belt past exit at (10,10) stays intact');
  assert.equal(
    engine.getPocketItemCount('transport_belt'),
    beltsBeforeDrag + 6,
    'All 6 replaced regular belts (4..9) must be refunded cleanly'
  );
  assert.equal(
    engine.getPocketItemCount('underground_belt'),
    ugBeforeDrag - 2,
    'Only 2 underground belts consumed for the sliding pair'
  );

  // Pull back shorter to (7, 10) before releasing -> belts at (8,10) & (9,10) restore automatically!
  const pullBack = engine.stepSmartUndergroundBeltDrag(session, 7, 10);
  assert.equal(pullBack.changed, true);
  assert.equal(engine.getMachineAt(7, 10)?.type, 'tunnel', 'Exit hood slid back to (7,10)');
  assert.equal(engine.getMachineAt(8, 10)?.type, 'belt', 'Pulled-back belt at (8,10) restored');
  assert.equal(engine.getMachineAt(9, 10)?.type, 'belt', 'Pulled-back belt at (9,10) restored');
  assert.equal(engine.getMachineAt(5, 10), undefined);
  assert.equal(engine.getMachineAt(6, 10), undefined);
  engine.commitHistoryBatch();

  // Single Undo reverts the entire smart underground belt drag and restores all regular belts!
  assert.equal(engine.undoLastAction().ok, true);
  for (let gx = 4; gx <= 10; gx++) {
    assert.equal(engine.getMachineAt(gx, 10)?.type, 'belt', `Undo must restore regular belt at (${gx},10)`);
    assert.equal(engine.getMachineAt(gx, 10)?.dir, 1);
  }

  // 4. Dragging backwards (East -> West) along East-facing belts preserves East flow direction!
  const revSession = engine.createSmartUndergroundBeltDragSession('underground_belt', 9, 10, false)!;
  const revRes = engine.stepSmartUndergroundBeltDrag(revSession, 5, 10);
  assert.equal(revRes.changed, true);
  assert.equal(engine.getMachineAt(9, 10)?.type, 'tunnel');
  assert.equal(engine.getMachineAt(9, 10)?.dir, 1, 'Backward drag along East belt preserves East flow');
  assert.equal(engine.getMachineAt(5, 10)?.type, 'tunnel');
  assert.equal(engine.getMachineAt(5, 10)?.dir, 1, 'Exit/entry pair preserves East flow');
  for (let gx = 6; gx <= 8; gx++) {
    assert.equal(engine.getMachineAt(gx, 10), undefined, `Cleared intermediate belt at (${gx},10)`);
  }
});

test('Playful idle inserter hero pickup: detects idle powered inserters, picks empty opposite or flank tile, and respects busy/blocked/excluded guards', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('burner_inserter', 10);
  engine.addPocketItem('inserter', 10);
  engine.addPocketItem('wooden_chest', 10);
  engine.addPocketItem('stone_furnace', 10);

  // Pick a guaranteed dry clear 5x5 patch away from the Landing Pad and trees
  let cx = 20;
  let cz = 20;
  outer: for (let gx = 10; gx <= 35; gx++) {
    for (let gz = 10; gz <= 35; gz++) {
      let clear = true;
      for (let dx = -2; dx <= 2 && clear; dx++) {
        for (let dz = -2; dz <= 2 && clear; dz++) {
          if (!engine.isTileEmptyWalkableSpace(gx + dx, gz + dz)) clear = false;
        }
      }
      if (clear) {
        cx = gx;
        cz = gz;
        break outer;
      }
    }
  }

  // Place East-facing Burner inserter at (cx, cz): pickup=(cx-1, cz), drop=(cx+1, cz)
  assert.equal(engine.placeMachine('burner_inserter', cx, cz, 1).ok, true);
  const ins = engine.getMachineAt(cx, cz)!;

  const target = {
    inserterId: -1,
    inserterGx: 0,
    inserterGz: 0,
    inserterDir: 0 as 0 | 1 | 2 | 3,
    reachTiles: 1 as 1 | 2,
    tierMult: 1,
    inserterOriginX: 0,
    inserterOriginZ: 0,
    pickupWorldX: 0,
    pickupWorldZ: 0,
    dropGx: 0,
    dropGz: 0,
    dropWorldX: 0,
    dropWorldZ: 0,
  };

  // 1. Standing on pickup side -> picks opposite empty drop tile (cx+1, cz)
  const foundPickup = engine.findIdleInserterForHero(
    (cx - 1) * CAPYTORIO_TILE_SIZE,
    cz * CAPYTORIO_TILE_SIZE,
    -1,
    target
  );
  assert.equal(foundPickup, true, 'Must detect idle burner inserter from pickup tile');
  assert.equal(target.inserterId, ins.id);
  assert.equal(target.dropGx, cx + 1);
  assert.equal(target.dropGz, cz);

  // 2. Excluded inserter ID (just dropped hero) is skipped to prevent AFK ping-pong
  assert.equal(
    engine.findIdleInserterForHero(
      (cx + 1) * CAPYTORIO_TILE_SIZE,
      cz * CAPYTORIO_TILE_SIZE,
      ins.id,
      target
    ),
    false,
    'Excluded inserter ID must not immediately grab the hero back'
  );

  // 3. Standing on drop side (without exclusion) also works and drops on empty pickup side
  assert.equal(
    engine.findIdleInserterForHero(
      (cx + 1) * CAPYTORIO_TILE_SIZE,
      cz * CAPYTORIO_TILE_SIZE,
      -1,
      target
    ),
    true
  );
  assert.equal(target.dropGx, cx - 1);
  assert.equal(target.dropGz, cz);

  // 4. Opposite drop tile occupied by chest -> falls back to empty side tile next to inserter
  assert.equal(engine.placeMachine('wooden_chest', cx + 1, cz, 0).ok, true);
  assert.equal(
    engine.findIdleInserterForHero(
      (cx - 1) * CAPYTORIO_TILE_SIZE,
      cz * CAPYTORIO_TILE_SIZE,
      -1,
      target
    ),
    true
  );
  assert.equal(target.dropGx, cx, 'Must fall back to empty flank tile when opposite tile is occupied');
  assert.ok(target.dropGz === cz - 1 || target.dropGz === cz + 1);

  // 5. All other reachable tiles occupied -> no empty space, must NOT pick up Capybara
  assert.equal(engine.placeMachine('wooden_chest', cx, cz - 1, 0).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', cx, cz + 1, 0).ok, true);
  assert.equal(
    engine.findIdleInserterForHero(
      (cx - 1) * CAPYTORIO_TILE_SIZE,
      cz * CAPYTORIO_TILE_SIZE,
      -1,
      target
    ),
    false,
    'Must NOT pick up Capybara when no empty adjacent tile is available'
  );

  // Clear one flank and verify busy inserter is skipped
  engine.demolishAt(cx, cz - 1);
  ins.holdingItem = 'iron_plate';
  assert.equal(
    engine.findIdleInserterForHero(
      (cx - 1) * CAPYTORIO_TILE_SIZE,
      cz * CAPYTORIO_TILE_SIZE,
      -1,
      target
    ),
    false,
    'Busy inserter holding an item must not pick up Capybara'
  );
  assert.equal(
    engine.isInserterValidForHeroPickup(ins.id, cx, cz, 1),
    false,
    'Inserter holding an item is not valid for hero pickup'
  );
  ins.holdingItem = null;
  assert.equal(engine.isInserterValidForHeroPickup(ins.id, cx, cz, 1), true);

  // 6. Unpowered electric inserter far from power grid must NOT trigger
  engine.demolishAt(cx, cz);
  assert.equal(engine.placeMachine('inserter', cx, cz, 1).ok, true);
  engine.step(0.05);
  assert.equal(
    engine.findIdleInserterForHero(
      (cx - 1) * CAPYTORIO_TILE_SIZE,
      cz * CAPYTORIO_TILE_SIZE,
      -1,
      target
    ),
    false,
    'Unpowered electric inserter must not trigger playful hero pickup'
  );
});

test('Factorio 2.1.26 fuel buffer limits: manual pocket loading fills 1 stack (50 coal / 1 nuclear fuel) while inserters stop at 5 items', () => {
  const engine = new CapytorioFactoryEngine();
  // Find open 7x5 patch near origin
  let originX = 12;
  let originZ = 0;
  let found = false;
  for (let gx = 8; gx <= 40 && !found; gx++) {
    for (let gz = -16; gz <= 16 && !found; gz++) {
      if (engine.canFootprintFit(gx, gz, 7, 5)) {
        originX = gx;
        originZ = gz;
        found = true;
      }
    }
  }
  assert.equal(found, true, 'Found open area for boiler + inserter fuel limit test');

  engine.addPocketItem('boiler', 2);
  engine.addPocketItem('iron_chest', 2);
  engine.addPocketItem('burner_inserter', 2);
  engine.addPocketItem('coal', 120);
  engine.addPocketItem('nuclear_fuel', 5);

  // Place Boiler (3x2) and test shared 1-slot fuel inventory: nuclear_fuel (stack 1) occupies slot 1 completely,
  // blocking coal from overflowing the same 1-slot boiler.
  assert.equal(engine.placeMachine('boiler', originX + 2, originZ + 1, 0).ok, true);
  const boiler = engine.getMachineAt(originX + 2, originZ + 1)!;
  assert.equal(engine.getMachineInputCapacity(boiler), 50, 'Empty 1-slot Boiler reports inputCapacity 50');
  // Pre-ignite so manual loading measures exact buffer cap without consuming 1 item on ignition
  boiler.fuelTimer = 10;
  const loadedNuclear = engine.insertPocketFuelToGenerator(originX + 2, originZ + 1, 100);
  assert.equal(boiler.inputBuffer.nuclear_fuel, 1, 'Boiler manual nuclear_fuel buffer caps at 1 stack (1 item)');
  assert.equal(boiler.inputBuffer.coal ?? 0, 0, '1-slot Boiler must not load coal while nuclear_fuel occupies its single slot');
  assert.equal(loadedNuclear, 1);
  assert.equal(engine.getMachineInputCapacity(boiler), 1, 'Boiler holding 1 nuclear_fuel reports inputCapacity 1');

  // Inserter must refuse to insert coal into 1-slot Boiler already occupied by 1 nuclear_fuel
  assert.equal(engine.placeMachine('iron_chest', originX, originZ + 1, 0).ok, true);
  assert.equal(engine.placeMachine('burner_inserter', originX + 1, originZ + 1, 1).ok, true);
  const chest = engine.getMachineAt(originX, originZ + 1)!;
  const ins = engine.getMachineAt(originX + 1, originZ + 1)!;
  chest.outputBuffer.coal = 30;
  ins.fuelTimer = 60;
  boiler.fuelTimer = 60;
  for (let i = 0; i < 60; i++) {
    engine.step(0.1);
  }
  assert.equal(boiler.inputBuffer.coal ?? 0, 0, 'Inserter must not overflow occupied 1-slot Boiler with coal');

  // Clearing nuclear_fuel allows coal to fill up to 50 manually (when nuclear_fuel not in pocket) and 5 via inserter
  delete boiler.inputBuffer.nuclear_fuel;
  for (let i = 0; i < 400; i++) {
    engine.step(0.1);
  }
  assert.equal(
    boiler.inputBuffer.coal ?? 0,
    5,
    'Inserter must stop auto-fueling boiler at Factorio 5-item cap'
  );

  // Clear nuclear_fuel from pocket -> manual coal load fills 1 full stack (50) in 1-slot Boiler
  const pocketMap = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
  delete pocketMap.nuclear_fuel;
  delete boiler.inputBuffer.coal;
  assert.equal(engine.insertPocketFuelToGenerator(originX + 2, originZ + 1, 100), 50);
  assert.equal(boiler.inputBuffer.coal, 50);

  // 2-slot Heating tower fits 1 nuclear_fuel (slot 1) + 50 coal (slot 2) = 51 total, or 100 coal across 2 slots
  engine.addPocketItem('heating_tower', 1);
  engine.addPocketItem('nuclear_fuel', 1);
  engine.addPocketItem('coal', 120);
  assert.equal(engine.placeMachine('heating_tower', originX + 2, originZ + 4, 0).ok, true);
  const tower = engine.getMachineAt(originX + 2, originZ + 4)!;
  assert.equal(engine.getMachineInputCapacity(tower), 100, 'Empty 2-slot Heating tower reports inputCapacity 100');
  tower.fuelTimer = 60;
  const loadedTowerMixed = engine.insertPocketFuelToGenerator(originX + 2, originZ + 4, 200);
  assert.equal(loadedTowerMixed, 51, '2-slot Heating tower fits 1 nuclear_fuel + 50 coal');
  assert.equal(tower.inputBuffer.nuclear_fuel, 1);
  assert.equal(tower.inputBuffer.coal, 50);
  assert.equal(engine.getMachineInputCapacity(tower), 51, 'Heating tower holding 1 nuclear_fuel + 50 coal reports inputCapacity 51');

  // Burner mining drill, Burner inserter, Stone furnace (ore + fuel), and Heat exchanger (no fuel) HUD capacities
  engine.addPocketItem('burner_mining_drill', 1);
  engine.addPocketItem('stone_furnace', 1);
  engine.addPocketItem('heat_exchanger', 1);
  engine.addPocketItem('iron_ore', 50);
  assert.equal(engine.placeMachine('burner_mining_drill', originX + 6, originZ + 1, 0).ok, true);
  const bDrill = engine.getMachineAt(originX + 6, originZ + 1)!;
  assert.equal(engine.getMachineInputCapacity(bDrill), 50, 'Burner mining drill reports fuel inputCapacity 50');
  assert.equal(engine.getMachineInputCapacity(ins), 50, 'Burner inserter reports fuel inputCapacity 50');

  assert.equal(engine.placeMachine('stone_furnace', originX + 6, originZ + 4, 0).ok, true);
  const sFurnace = engine.getMachineAt(originX + 6, originZ + 4)!;
  assert.equal(engine.getMachineInputCapacity(sFurnace), 100, 'Stone furnace reports ore(50) + fuel(50) = 100 inputCapacity');
  sFurnace.inputBuffer.iron_ore = 50;
  sFurnace.fuelTimer = 10;
  assert.equal(
    engine.insertPocketFuelToGenerator(originX + 6, originZ + 4, 100),
    50,
    'Smeltable ore in Stone furnace must not block its 1-slot coal fuel inventory'
  );
  assert.equal(sFurnace.inputBuffer.coal, 50);

  assert.equal(engine.placeMachine('heat_exchanger', originX + 9, originZ + 1, 0).ok, true);
  const hx = engine.getMachineAt(originX + 9, originZ + 1)!;
  assert.equal(engine.getMachineInputCapacity(hx), undefined, 'Heat exchanger has no fuel inputCapacity');
  assert.equal(engine.insertPocketFuelToGenerator(originX + 9, originZ + 1, 10), 0, 'Heat exchanger rejects manual fuel');
});

test('moveMachineAt turns single & multi-tile buildings into a Cut-to-Paste ghost, preserves recipes/modules/configs on rotate+paste, and restores cleanly via undoCut & undoLastAction', () => {
  const engine = new CapytorioFactoryEngine();

  // Locate a generous open 16x10 buildable region near origin
  let ox = 12;
  let oz = 0;
  let found = false;
  for (let gx = 8; gx <= 48 && !found; gx++) {
    for (let gz = -24; gz <= 24 && !found; gz++) {
      if (engine.canFootprintFit(gx, gz, 16, 10)) {
        ox = gx;
        oz = gz;
        found = true;
      }
    }
  }
  assert.equal(found, true, 'Found open 16x10 buildable region for Move tests');

  // 1. Non-movable tiles return ok:false without mutating clipboard or machines
  assert.equal(engine.moveMachineAt(0, 0).ok, false, 'Landing Pad beacon must not be movable');
  assert.equal(engine.moveMachineAt(ox, oz).ok, false, 'Empty grass tile must not be movable');
  assert.equal(engine.clipboardToolState, 'off');
  assert.equal(engine.clipboard, null);

  // Locate an ore seam and a tree to confirm neither is movable
  let oreCoord: { gx: number; gz: number } | null = null;
  let treeCoord: { gx: number; gz: number } | null = null;
  for (let gx = -40; gx <= 40 && (!oreCoord || !treeCoord); gx++) {
    for (let gz = -40; gz <= 40 && (!oreCoord || !treeCoord); gz++) {
      if (!oreCoord && sampleCapytorioBaseResource(gx, gz) && !engine.getMachineAt(gx, gz)) {
        oreCoord = { gx, gz };
      }
      if (!treeCoord && sampleCapytorioTreeAt(gx, gz) && !engine.getMachineAt(gx, gz)) {
        treeCoord = { gx, gz };
      }
    }
  }
  if (oreCoord) {
    assert.equal(engine.moveMachineAt(oreCoord.gx, oreCoord.gz).ok, false, 'Ore tile must not be movable');
  }
  if (treeCoord) {
    assert.equal(engine.moveMachineAt(treeCoord.gx, treeCoord.gz).ok, false, 'Tree tile must not be movable');
  }

  // 2. Single-tile Chest with slotLimit, manualDepositHold, and stored items
  engine.addPocketItem('iron_chest', 1);
  assert.equal(engine.placeMachine('iron_chest', ox + 1, oz + 1, 0).ok, true);
  const chest = engine.getMachineAt(ox + 1, oz + 1)!;
  chest.chestSlotLimit = 4;
  chest.manualDepositHold = true;
  chest.outputBuffer.iron_plate = 15;
  engine.inspectTileAt(ox + 1, oz + 1);
  assert.ok(engine.inspectedTile !== null);

  const platesBeforeMove = engine.getPocketItemCount('iron_plate');
  const chestsBeforeMove = engine.getPocketItemCount('iron_chest');
  const moveChestRes = engine.moveMachineAt(ox + 1, oz + 1);
  assert.equal(moveChestRes.ok, true);
  assert.equal(moveChestRes.anchorGx, ox + 1);
  assert.equal(moveChestRes.anchorGz, oz + 1);
  assert.equal(engine.clipboardToolState, 'paste');
  assert.equal(engine.getUiSnapshot().clipboard.mode, 'cut');
  assert.deepEqual(engine.pasteAnchor, { gx: ox + 1, gz: oz + 1 });
  assert.equal(engine.inspectedTile, null, 'moveMachineAt clears pinned inspection');
  assert.equal(engine.getMachineAt(ox + 1, oz + 1), undefined, 'Original chest tile cleared');
  assert.equal(engine.getPocketItemCount('iron_chest'), chestsBeforeMove + 1, 'Chest refunded to pocket');
  assert.equal(engine.getPocketItemCount('iron_plate'), platesBeforeMove + 15, 'Chest contents refunded to pocket');

  // Paste chest at new tile -> net chest stock delta = 0, config preserved
  const pasteChestRes = engine.pasteBlueprintAt(ox + 3, oz + 1);
  assert.equal(pasteChestRes.placedCount, 1);
  assert.equal(pasteChestRes.skippedCount, 0);
  assert.equal(engine.clipboardToolState, 'off', 'Cut paste clears clipboard on completion');
  assert.equal(engine.clipboard, null);
  assert.equal(engine.getPocketItemCount('iron_chest'), chestsBeforeMove, 'Zero net chest duplication/loss');
  const movedChest = engine.getMachineAt(ox + 3, oz + 1);
  assert.ok(movedChest);
  assert.equal(movedChest.chestSlotLimit, 4);
  assert.equal(movedChest.manualDepositHold, true);

  // 3. Multi-tile Assembling Machine 2 (3x3) with recipe, recipeQuality, and modules -> rotate 90 deg + paste
  engine.addPocketItem('assembling_machine_2', 1);
  engine.addPocketItem('speed_module', 1);
  engine.addPocketItem('efficiency_module', 1);
  assert.equal(engine.placeMachine('assembling_machine_2', ox + 1, oz + 4, 0, 'iron_gear_wheel').ok, true);
  const asm = engine.getMachineAt(ox + 1, oz + 4)!;
  asm.recipeQuality = 'rare';
  assert.equal(engine.installModuleOnMachine(ox + 1, oz + 4, 'speed_module').ok, true);
  assert.equal(engine.installModuleOnMachine(ox + 1, oz + 4, 'efficiency_module').ok, true);
  const speedBefore = engine.getPocketItemCount('speed_module');
  const effBefore = engine.getPocketItemCount('efficiency_module');
  const asmBefore = engine.getPocketItemCount('assembling_machine_2');

  const moveAsmRes = engine.moveMachineAt(ox + 2, oz + 5); // click interior tile of 3x3 machine
  assert.equal(moveAsmRes.ok, true);
  assert.equal(moveAsmRes.anchorGx, ox + 2, '3x3 anchor centered on middle X');
  assert.equal(moveAsmRes.anchorGz, oz + 5, '3x3 anchor centered on middle Z');
  assert.equal(engine.getMachineAt(ox + 1, oz + 4), undefined);
  assert.equal(engine.getPocketItemCount('speed_module'), speedBefore + 1);
  assert.equal(engine.getPocketItemCount('efficiency_module'), effBefore + 1);

  assert.equal(engine.rotateBlueprint90(false), true);
  const pasteAsmRes = engine.pasteBlueprintAt(ox + 7, oz + 5);
  assert.equal(pasteAsmRes.placedCount, 1);
  assert.equal(engine.clipboardToolState, 'off');
  const movedAsm = engine.getMachineAt(ox + 7, oz + 5);
  assert.ok(movedAsm);
  assert.equal(movedAsm.dir, 1, 'Rotated 90 deg CW preserved');
  assert.equal(movedAsm.recipeId, 'iron_gear_wheel');
  assert.equal(movedAsm.recipeQuality, 'rare');
  assert.deepEqual(movedAsm.modules, ['speed_module', 'efficiency_module']);
  assert.equal(engine.getPocketItemCount('assembling_machine_2'), asmBefore);
  assert.equal(engine.getPocketItemCount('speed_module'), speedBefore);
  assert.equal(engine.getPocketItemCount('efficiency_module'), effBefore);

  // 4. Splitter (2x1), Inserter (filters + stackLimit), and Constant Combinator config preservation
  engine.addPocketItem('splitter', 1);
  engine.addPocketItem('fast_inserter', 1);
  engine.addPocketItem('constant_combinator', 1);
  assert.equal(engine.placeMachine('splitter', ox + 10, oz + 1, 0).ok, true);
  const splitter = engine.getMachineAt(ox + 10, oz + 1)!;
  splitter.splitterInputPriority = 'left';
  splitter.splitterOutputPriority = 'right';
  splitter.splitterFilterItem = 'copper_plate';
  assert.equal(engine.moveMachineAt(ox + 10, oz + 1).ok, true);
  assert.equal(engine.pasteBlueprintAt(ox + 10, oz + 3).placedCount, 1);
  const movedSplitter = engine.getMachineAt(ox + 10, oz + 3);
  assert.ok(movedSplitter);
  assert.equal(movedSplitter.splitterInputPriority, 'left');
  assert.equal(movedSplitter.splitterOutputPriority, 'right');
  assert.equal(movedSplitter.splitterFilterItem, 'copper_plate');

  assert.equal(engine.placeMachine('fast_inserter', ox + 13, oz + 1, 1).ok, true);
  const ins = engine.getMachineAt(ox + 13, oz + 1)!;
  ins.inserterFilterMode = 'blacklist';
  ins.inserterFilters = ['coal', 'stone'];
  ins.inserterStackLimit = 2;
  assert.equal(engine.moveMachineAt(ox + 13, oz + 1).ok, true);
  assert.equal(engine.pasteBlueprintAt(ox + 13, oz + 3).placedCount, 1);
  const movedIns = engine.getMachineAt(ox + 13, oz + 3);
  assert.ok(movedIns);
  assert.equal(movedIns.inserterFilterMode, 'blacklist');
  assert.deepEqual(movedIns.inserterFilters, ['coal', 'stone']);
  assert.equal(movedIns.inserterStackLimit, 2);

  assert.equal(engine.placeMachine('constant_combinator', ox + 14, oz + 1, 0).ok, true);
  const comb = engine.getMachineAt(ox + 14, oz + 1)!;
  comb.constantConfig = { enabled: true, signals: [{ signal: 'iron_plate', count: 42 }] };
  assert.equal(engine.moveMachineAt(ox + 14, oz + 1).ok, true);
  assert.equal(engine.pasteBlueprintAt(ox + 14, oz + 3).placedCount, 1);
  const movedComb = engine.getMachineAt(ox + 14, oz + 3);
  assert.ok(movedComb);
  assert.deepEqual(movedComb.constantConfig, {
    enabled: true,
    signals: [{ signal: 'iron_plate', count: 42 }],
  });

  // 5. Restore via undoCut() returns building + modules + config with zero item loss/duplication
  assert.equal(engine.moveMachineAt(ox + 7, oz + 5).ok, true);
  assert.equal(engine.clipboardToolState, 'paste');
  const undoCutRes = engine.undoCut();
  assert.equal(undoCutRes.restoredCount, 1);
  assert.equal(engine.clipboardToolState, 'off');
  const restoredAsm = engine.getMachineAt(ox + 7, oz + 5);
  assert.ok(restoredAsm);
  assert.equal(restoredAsm.recipeId, 'iron_gear_wheel');
  assert.equal(restoredAsm.recipeQuality, 'rare');
  assert.deepEqual(restoredAsm.modules, ['speed_module', 'efficiency_module']);
  assert.equal(engine.getPocketItemCount('assembling_machine_2'), asmBefore);
  assert.equal(engine.getPocketItemCount('speed_module'), speedBefore);
  assert.equal(engine.getPocketItemCount('efficiency_module'), effBefore);

  // 6. Restore via undoLastAction() (Ctrl+Z) also exits paste mode and restores combinator config
  const combStockBeforeUndo = engine.getPocketItemCount('constant_combinator');
  assert.equal(engine.moveMachineAt(ox + 14, oz + 3).ok, true);
  assert.equal(engine.clipboardToolState, 'paste');
  const undoActionRes = engine.undoLastAction();
  assert.equal(undoActionRes.ok, true);
  assert.ok(undoActionRes.label.startsWith('Cut '));
  assert.equal(engine.clipboardToolState, 'off', 'Ctrl+Z undo of Move exits paste mode cleanly');
  const restoredComb = engine.getMachineAt(ox + 14, oz + 3);
  assert.ok(restoredComb);
  assert.deepEqual(restoredComb.constantConfig, {
    enabled: true,
    signals: [{ signal: 'iron_plate', count: 42 }],
  });
  assert.equal(engine.getPocketItemCount('constant_combinator'), combStockBeforeUndo);

  // 7. Moving an assembler onto another assembler (different recipe) rejects cleanly without mutating target or dropping Restore
  engine.addPocketItem('assembling_machine_2', 2);
  assert.equal(engine.placeMachine('assembling_machine_2', ox + 1, oz + 7, 0, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('assembling_machine_2', ox + 5, oz + 7, 0, 'copper_cable').ok, true);

  const moveA = engine.moveMachineAt(ox + 2, oz + 8);
  assert.equal(moveA.ok, true);
  assert.equal(engine.clipboardToolState, 'paste');

  // Preview evaluation must report occupied (valid: false), NOT recipe-overlay valid
  const evalOnOther = engine.evaluateBlueprintPlacementAt(ox + 6, oz + 8);
  assert.equal(evalOnOther.length, 1);
  assert.equal(evalOnOther[0].valid, false, 'Cut/Move onto existing assembler must evaluate as invalid');
  assert.equal(evalOnOther[0].reason, 'occupied');

  // Pasting moved assembler onto existing assembler B must skip cleanly and preserve B's recipe + clipboard + undoCut
  const pasteOnOther = engine.pasteBlueprintAt(ox + 6, oz + 8);
  assert.equal(pasteOnOther.placedCount, 0);
  assert.equal(pasteOnOther.skippedCount, 1);
  assert.equal(pasteOnOther.updatedRecipesCount, 0);
  assert.equal(
    engine.getMachineAt(ox + 5, oz + 7)?.recipeId,
    'copper_cable',
    'Neighbor assembler recipe must remain untouched when Move paste is rejected'
  );
  assert.equal(engine.clipboardToolState, 'paste', 'Move paste mode must stay active after occupied rejection');
  assert.equal(engine.getUiSnapshot().clipboard.mode, 'cut');
  assert.equal(engine.getUiSnapshot().clipboard.count, 1);

  const restoreAfterReject = engine.undoCut();
  assert.equal(restoreAfterReject.restoredCount, 1, 'undoCut must still restore moved assembler cleanly');
  assert.equal(engine.getMachineAt(ox + 1, oz + 7)?.recipeId, 'iron_gear_wheel');
  assert.equal(engine.getMachineAt(ox + 5, oz + 7)?.recipeId, 'copper_cable');

  // 8. 3D ghost validity parity: Move steel_chest -> wooden_chest fast-replace tints green, while Move assembler -> assembler tints red
  const renderer = new Capytorio3DRenderer();
  try {
    // Move assembler A onto assembler B -> ghostValid must be false (red)
    assert.equal(engine.moveMachineAt(ox + 2, oz + 8).ok, true);
    engine.setBlueprintAnchor(ox + 6, oz + 8);
    renderer.sync(
      engine,
      capytorioGridToWorldX(ox + 6),
      capytorioGridToWorldZ(oz + 8),
      0.016,
      1.0,
      true,
      28
    );
    const ghostRoot = renderer.root.getObjectByName('CapytorioBlueprintGhostRoot');
    assert.ok(ghostRoot, 'Blueprint ghost root group exists');
    const asmVisibleGhosts = ghostRoot.children.filter((c) => c.visible);
    assert.equal(asmVisibleGhosts.length, 1);
    assert.equal(
      asmVisibleGhosts[0].userData.ghostValid,
      false,
      'Move assembler onto existing assembler must tint 3D ghost red'
    );
    assert.equal(engine.undoCut().restoredCount, 1);

    // Move steel_chest onto wooden_chest -> both evaluateBlueprintPlacementAt and 3D ghostValid must be true (green)
    engine.addPocketItem('steel_chest', 1);
    engine.addPocketItem('wooden_chest', 1);
    assert.equal(engine.placeMachine('steel_chest', ox + 9, oz + 7, 0).ok, true);
    assert.equal(engine.placeMachine('wooden_chest', ox + 11, oz + 7, 0).ok, true);
    assert.equal(engine.moveMachineAt(ox + 9, oz + 7).ok, true);

    const evalChestReplace = engine.evaluateBlueprintPlacementAt(ox + 11, oz + 7);
    assert.equal(evalChestReplace.length, 1);
    assert.equal(
      evalChestReplace[0].valid,
      true,
      'Move steel_chest onto wooden_chest must evaluate valid for fast-replace'
    );

    engine.setBlueprintAnchor(ox + 11, oz + 7);
    renderer.sync(
      engine,
      capytorioGridToWorldX(ox + 11),
      capytorioGridToWorldZ(oz + 7),
      0.016,
      1.1,
      true,
      28
    );
    const chestVisibleGhosts = ghostRoot.children.filter((c) => c.visible);
    assert.equal(chestVisibleGhosts.length, 1);
    assert.equal(
      chestVisibleGhosts[0].userData.ghostValid,
      true,
      'Move steel_chest onto wooden_chest must tint 3D ghost green matching evaluateBlueprintPlacementAt'
    );
    assert.equal(engine.undoCut().restoredCount, 1);
  } finally {
    renderer.dispose();
  }
});

test('Factorio 2.1.26 machine input/output buffer parity: manual full-stack, inserter 2x/1s auto-cap, high-ingredient & multi-output recipes', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.addPocketItem('assembling_machine_1', 3);
  engine.addPocketItem('assembling_machine_3', 2);
  engine.addPocketItem('electric_furnace', 1);
  engine.addPocketItem('stone_furnace', 1);
  engine.addPocketItem('centrifuge', 1);
  engine.addPocketItem('lab', 1);
  engine.addPocketItem('iron_chest', 4);
  engine.addPocketItem('fast_inserter', 4);
  engine.addPocketItem('small_electric_pole', 6);
  engine.addPocketItem('speed_module_3', 4);

  // 1. Manual loading via insertPocketInputsForMachine loads up to full stack (50 ore, 100 plate, 200 science)
  assert.equal(engine.placeMachine('electric_furnace', 10, 0, 0).ok, true);
  engine.addPocketItem('iron_ore', 80);
  assert.equal(engine.insertPocketInputsForMachine(10, 0, 100, 'iron_ore'), 50, 'Furnace manual load caps at 1 stack (50 iron_ore)');
  assert.equal(engine.getMachineAt(10, 0)!.inputBuffer.iron_ore, 50);

  assert.equal(engine.placeMachine('assembling_machine_1', 14, 0, 0, 'iron_gear_wheel').ok, true);
  engine.addPocketItem('iron_plate', 150);
  assert.equal(engine.insertPocketInputsForMachine(14, 0, 100), 100, 'Assembler manual load caps at 1 stack (100 iron_plate)');
  assert.equal(engine.getMachineAt(14, 0)!.inputBuffer.iron_plate, 100);

  assert.equal(engine.placeMachine('lab', 18, 0, 0).ok, true);
  engine.selectActiveTech('automation');
  engine.addPocketItem('automation_science_pack', 250);
  assert.equal(engine.insertPocketInputsForMachine(18, 0, 250), 200, 'Lab manual load caps at 1 stack (200 science packs)');
  assert.equal(engine.getMachineAt(18, 0)!.inputBuffer.automation_science_pack, 200);

  // 2. Inserter auto-loading stops at Factorio 2x / 1s craft buffer (and scales up with speed modules)
  assert.equal(engine.placeMachine('small_electric_pole', 11, 7, 0).ok, true);
  assert.equal(engine.placeMachine('small_electric_pole', 15, 7, 0).ok, true);
  assert.equal(engine.placeMachine('iron_chest', 10, 8, 0).ok, true);
  assert.equal(engine.placeMachine('fast_inserter', 11, 8, 1).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 12, 7, 0, 'iron_gear_wheel').ok, true);
  const gearAsm = engine.getMachineAt(12, 7)!;
  const gearChest = engine.getMachineAt(10, 8)!;
  // Block crafting by filling output so inserter only tests input auto-load cap
  gearAsm.outputBuffer.iron_gear_wheel = 100;
  gearChest.outputBuffer.iron_plate = 60;
  for (let i = 0; i < 120; i++) engine.step(0.1);
  assert.equal(gearAsm.inputBuffer.iron_plate, 4, 'ASM1 iron_gear_wheel auto-insert stops at 2x recipe (4 iron_plate)');

  // Speed-moduled ASM3 increases crafts/sec -> higher 1s auto-insert cap
  assert.equal(engine.placeMachine('assembling_machine_3', 18, 7, 0, 'iron_gear_wheel').ok, true);
  const fastAsm = engine.getMachineAt(18, 7)!;
  const baseAutoCap = engine.getMachineAutoInsertInputCap(fastAsm, 'iron_plate');
  assert.equal(engine.installModuleOnMachine(18, 7, 'speed_module_3').ok, true);
  assert.equal(engine.installModuleOnMachine(18, 7, 'speed_module_3').ok, true);
  assert.equal(engine.installModuleOnMachine(18, 7, 'speed_module_3').ok, true);
  assert.equal(engine.installModuleOnMachine(18, 7, 'speed_module_3').ok, true);
  const boostedAutoCap = engine.getMachineAutoInsertInputCap(fastAsm, 'iron_plate');
  assert.ok(boostedAutoCap > baseAutoCap, `Speed-moduled ASM3 auto-insert cap (${boostedAutoCap}) must exceed base (${baseAutoCap})`);

  // 3. High-ingredient & multi-output recipes work end-to-end:
  //    cascade_enrichment_process (40 U-235 + 5 U-238 -> 41 U-235 + 2 U-238)
  assert.equal(engine.placeMachine('small_electric_pole', 21, 7, 0).ok, true);
  assert.equal(engine.placeMachine('small_electric_pole', 24, 7, 0).ok, true);
  assert.equal(engine.placeMachine('centrifuge', 25, 7, 0, 'cascade_enrichment_process').ok, true);
  const cent = engine.getMachineAt(25, 7)!;
  assert.ok(engine.getMachineAutoInsertInputCap(cent, 'uranium_235') >= 80, 'Cascade auto-insert accepts >= 80 U-235');
  cent.inputBuffer.uranium_235 = 40;
  cent.inputBuffer.uranium_238 = 5;
  for (let i = 0; i < 700; i++) {
    engine.step(0.1);
    if ((cent.outputBuffer.uranium_235 ?? 0) >= 41) break;
  }
  assert.equal(cent.outputBuffer.uranium_235, 41, 'Cascade enrichment completes and emits 41 U-235');
  assert.equal(cent.outputBuffer.uranium_238, 2, 'Cascade enrichment completes and emits 2 U-238');

  //    fission_reactor_equipment requires 200 processing_unit (> stack size 100)
  assert.equal(engine.placeMachine('assembling_machine_3', 29, 7, 0, 'fission_reactor_equipment').ok, true);
  const reactorAsm = engine.getMachineAt(29, 7)!;
  assert.equal(
    engine.getMachineManualInputSlotCap(reactorAsm, 'processing_unit'),
    200,
    'Manual cap accommodates recipes whose single ingredient exceeds stack_size (200 > 100)'
  );
  assert.equal(
    engine.getMachineAutoInsertInputCap(reactorAsm, 'processing_unit'),
    200,
    'Auto-insert cap accommodates fission_reactor_equipment 200 processing_unit requirement'
  );
  engine.addPocketItem('processing_unit', 250);
  engine.addPocketItem('low_density_structure', 100);
  engine.addPocketItem('uranium_fuel_cell', 10);
  engine.insertPocketInputsForMachine(29, 7, 1);
  assert.equal(reactorAsm.inputBuffer.processing_unit, 200, 'Manual load delivers all 200 processing_unit');
});

test('Factorio 2.1.26 Beacon 9x9 square supply area: covers 12-beacon diagonal corners and symmetric 5x5 footprints, excludes 3-tile gaps', () => {
  // Direct pure helper checks: 3x3 Beacon at (0, 0) covers [-3..5] x [-3..5]
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, 5, 0, 3, 3), true, '2-tile gap East (x=5..7) overlaps x=5');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, 6, 0, 3, 3), false, '3-tile gap East (x=6..8) is outside 9x9');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, -5, 0, 3, 3), true, '2-tile gap West (x=-5..-3) overlaps x=-3');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, -6, 0, 3, 3), false, '3-tile gap West (x=-6..-4) is outside 9x9');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, 5, 5, 3, 3), true, 'Diagonal corner (5,5) overlaps (5,5) for 12-beacon layout');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, -5, -5, 3, 3), true, 'NW diagonal corner (-5,-5) overlaps (-3,-3)');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, 6, 5, 3, 3), false, 'Just outside diagonal corner (6,5) is excluded');
  // 5x5 Oil refinery symmetric West (-7,0 -> [-7..-3]) and East (5,0 -> [5..9])
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, -7, 0, 5, 5), true, '5x5 Refinery 2 tiles West overlaps x=-3');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, 5, 0, 5, 5), true, '5x5 Refinery 2 tiles East overlaps x=5');
  assert.equal(doesBeaconCoverMachine(0, 0, 3, 3, -8, 0, 5, 5), false, '5x5 Refinery 3 tiles West is outside 9x9');

  // Engine integration test
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  // Place Beacon at (20, 20) -> 3x3 [20..22, 20..22], supply area [17..25, 17..25]
  assert.equal(engine.placeMachine('beacon', 20, 20, 0).ok, true);
  assert.equal(engine.installModuleOnMachine(20, 20, 'speed_module_2').ok, true);

  // Diagonal corner 3x3 Assembler at (25, 25) -> overlaps tile (25, 25) -> MUST receive boost
  assert.equal(engine.placeMachine('assembling_machine_2', 25, 25, 0).ok, true);
  const cornerMods = engine.computeMachineModuleModifiers(engine.getMachineAt(25, 25)!);
  assert.ok(cornerMods.speedMult > 1.0, `Diagonal corner Assembler at (25,25) must be covered by 9x9 Beacon (speedMult=${cornerMods.speedMult})`);

  // 3-tile gap East 3x3 Assembler at (26, 20) -> occupies [26..28] -> MUST NOT receive boost (was falsely covered by r=6 circle!)
  assert.equal(engine.placeMachine('assembling_machine_2', 26, 20, 0).ok, true);
  const outsideMods = engine.computeMachineModuleModifiers(engine.getMachineAt(26, 20)!);
  assert.equal(outsideMods.speedMult, 1.0, '3-tile gap Assembler at (26,20) must NOT be covered by 9x9 Beacon');

  // 5x5 Oil Refinery at West (13, 20) -> occupies [13..17] -> overlaps x=17 -> MUST receive boost
  assert.equal(engine.placeMachine('oil_refinery', 13, 20, 0).ok, true);
  const westRefMods = engine.computeMachineModuleModifiers(engine.getMachineAt(13, 20)!);
  assert.ok(westRefMods.speedMult > 1.0, `5x5 West Oil Refinery at (13,20) must be covered by 9x9 Beacon (speedMult=${westRefMods.speedMult})`);
});

test('Recycler fluid guard rejects both plain and quality-tagged fluids across inserter pickup, direct insertion, and manual loading', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  assert.equal(engine.placeMachine('recycler', 10, 10, 0).ok, true);
  const recycler = engine.getMachineAt(10, 10)!;

  type InternalAcceptApi = {
    wouldMachineAccept: (
      target: typeof recycler,
      item: string,
      fromGx: number,
      fromGz: number,
      allowInsertIntoChest?: boolean
    ) => boolean;
    tryAcceptItemIntoTarget: (
      target: typeof recycler,
      item: string,
      fromGx: number,
      fromGz: number
    ) => boolean;
  };
  const internal = engine as unknown as InternalAcceptApi;

  // 1. Direct acceptance oracle & insertion must reject plain and quality-tagged fluids
  assert.equal(internal.wouldMachineAccept(recycler, 'water', 9, 10, true), false, 'Recycler wouldMachineAccept must reject water');
  assert.equal(internal.wouldMachineAccept(recycler, 'water@rare', 9, 10, true), false, 'Recycler wouldMachineAccept must reject water@rare');
  assert.equal(internal.tryAcceptItemIntoTarget(recycler, 'water', 9, 10), false, 'Recycler tryAcceptItemIntoTarget must reject water');
  assert.equal(internal.tryAcceptItemIntoTarget(recycler, 'water@rare', 9, 10), false, 'Recycler tryAcceptItemIntoTarget must reject water@rare');
  assert.equal(recycler.inputBuffer.water ?? 0, 0);
  assert.equal(recycler.inputBuffer['water@rare'] ?? 0, 0);

  // 2. Manual pocket loading must also reject quality-tagged fluids
  const pocketMap = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
  pocketMap['water@rare'] = 5;
  assert.equal(engine.insertPocketInputsForMachine(10, 10, 5, 'water@rare'), 0, 'Recycler manual load must reject water@rare');
  assert.equal(recycler.inputBuffer['water@rare'] ?? 0, 0);

  // 3. Live powered inserter from chest must refuse water & water@rare while still delivering solid quality items (iron_plate@rare)
  assert.equal(engine.placeMachine('small_electric_pole', 9, 9, 0).ok, true);
  assert.equal(engine.placeMachine('iron_chest', 8, 10, 0).ok, true);
  assert.equal(engine.placeMachine('fast_inserter', 9, 10, 1).ok, true);
  const chest = engine.getMachineAt(8, 10)!;
  chest.outputBuffer.water = 5;
  chest.outputBuffer['water@rare'] = 5;
  for (let i = 0; i < 40; i++) engine.step(0.1);
  assert.equal(recycler.inputBuffer.water ?? 0, 0, 'Inserter must never load water into recycler');
  assert.equal(recycler.inputBuffer['water@rare'] ?? 0, 0, 'Inserter must never load water@rare into recycler');
  assert.equal(chest.outputBuffer['water@rare'], 5, 'water@rare must remain untouched in source chest');

  // Sanity: solid quality item is still accepted normally
  assert.equal(internal.wouldMachineAccept(recycler, 'iron_plate@rare', 9, 10, true), true, 'Recycler still accepts solid quality items');
  assert.equal(internal.tryAcceptItemIntoTarget(recycler, 'iron_plate@rare', 9, 10), true, 'Recycler direct insertion accepts solid quality items');
  assert.equal(recycler.inputBuffer['iron_plate@rare'], 1);
});

test('Assembling machines never output directly to storage or belts — outputBuffer must be extracted by inserters into provider/storage chests', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // Pick a clear dry spot near the UFO Landing Pad (powered within 18x18 hub supply)
  let ox = 4;
  let oz = -5;
  outer: for (let gz = -7; gz <= 4; gz++) {
    for (let gx = 3; gx <= 7; gx++) {
      if (engine.canFootprintFit(gx, gz, 6, 4, undefined, false, false)) {
        ox = gx;
        oz = gz;
        break outer;
      }
    }
  }

  // 1. Place Assembling machine facing East directly touching a Passive provider chest at its front tile (no inserter)
  assert.equal(engine.placeMachine('assembling_machine_2', ox, oz, 1, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('passive_provider_chest', ox + 3, oz + 1, 1).ok, true);
  const asm = engine.getMachineAt(ox, oz)!;
  const flushProvider = engine.getMachineAt(ox + 3, oz + 1)!;
  asm.inputBuffer.iron_plate = 12;

  for (let i = 0; i < 60; i++) engine.step(0.1);

  assert.ok(
    (asm.outputBuffer.iron_gear_wheel ?? 0) >= 4,
    `Assembler should retain crafted gears inside outputBuffer (got ${asm.outputBuffer.iron_gear_wheel ?? 0})`
  );
  assert.equal(
    flushProvider.outputBuffer.iron_gear_wheel ?? 0,
    0,
    'Assembling machine must NOT eject directly into an adjacent Passive provider chest without an inserter'
  );

  // Also verify flush adjacent transport belt receives zero items directly from the assembling machine
  assert.ok(engine.demolishAt(ox + 3, oz + 1));
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz + 1, 1).ok, true);
  const flushBelt = engine.getMachineAt(ox + 3, oz + 1)!;
  for (let i = 0; i < 30; i++) engine.step(0.1);
  assert.equal(
    flushBelt.beltItems.length,
    0,
    'Assembling machine must NOT eject directly onto an adjacent Transport belt without an inserter'
  );

  // 2. Replace flush belt with an Inserter -> Passive provider chest and verify extraction works cleanly
  assert.ok(engine.demolishAt(ox + 3, oz + 1));
  assert.equal(engine.placeMachine('inserter', ox + 3, oz + 1, 1).ok, true);
  assert.equal(engine.placeMachine('passive_provider_chest', ox + 4, oz + 1, 1).ok, true);
  const providerChest = engine.getMachineAt(ox + 4, oz + 1)!;

  for (let i = 0; i < 80; i++) engine.step(0.1);

  assert.ok(
    (providerChest.outputBuffer.iron_gear_wheel ?? 0) >= 4,
    `Inserter must extract assembler outputBuffer into Passive provider chest (got ${providerChest.outputBuffer.iron_gear_wheel ?? 0})`
  );
});


test('Capytorio UI snapshot reuses blueprint library clones until the library changes', () => {
  const engine = new CapytorioFactoryEngine();
  const bpA = {
    id: 'bp-a',
    label: 'A',
    sourceMode: 'copy' as const,
    createdAt: 1,
    width: 1,
    height: 1,
    entries: [{ dx: 0, dz: 0, toolId: 'belt', baseType: 'belt' as const, dir: 0 as const }],
  };
  engine.blueprintLibrary = [bpA];
  const s1 = engine.getUiSnapshot();
  const s2 = engine.getUiSnapshot();
  assert.equal(s1.blueprintLibrary, s2.blueprintLibrary, 'stable library reference while unchanged');
  assert.equal(s1.presetBlueprints, s2.presetBlueprints, 'stable preset reference');
  assert.notEqual(s1.blueprintLibrary[0], bpA, 'snapshot exposes a clone, not the live blueprint');
  assert.equal(s1.blueprintLibrary[0].entries.length, 1);
  assert.equal(s1.blueprintLibrary[0].entries[0].baseType, 'belt');

  const bpB = { ...bpA, id: 'bp-b', label: 'B', entries: [] };
  engine.blueprintLibrary.unshift(bpB);
  const s3 = engine.getUiSnapshot();
  assert.notEqual(s3.blueprintLibrary, s1.blueprintLibrary, 'new reference after library change');
  assert.equal(s3.blueprintLibrary.length, 2);
  assert.equal(s3.blueprintLibrary[0].id, 'bp-b');
  assert.equal(s3.blueprintLibrary[1], s1.blueprintLibrary[0], 'unchanged blueprints reuse cached clones');

  engine.clearBlueprintLibrary();
  assert.equal(engine.getUiSnapshot().blueprintLibrary.length, 0);
});

test('Capytorio world-step tile memo never serves stale occupancy after placement or removal', () => {
  const engine = new CapytorioFactoryEngine();
  const internals = engine as unknown as { tileMemoActive: boolean };
  internals.tileMemoActive = true;
  try {
    assert.equal(engine.getMachineAt(3, 3), undefined);
    engine.occupancyGrid.set('3,3', { id: 1 } as never);
    // Direct Map writes bypass invalidation, but register/unregister/clear always bump the memo stamp.
    (engine as unknown as { invalidateTileMemo(): void }).invalidateTileMemo();
    assert.equal(engine.getMachineAt(3, 3)?.id, 1);
    engine.occupancyGrid.delete('3,3');
    (engine as unknown as { invalidateTileMemo(): void }).invalidateTileMemo();
    assert.equal(engine.getMachineAt(3, 3), undefined);
  } finally {
    internals.tileMemoActive = false;
  }
  assert.equal(engine.getMachineAt(3, 3), undefined);
});

test('Capytorio machine-loop topology caches invalidate cleanly on belt edits, drill depletion, and tree harvest', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // 1) Belt curve & frontTarget cache invalidates when a neighbor belt is placed or demolished
  assert.equal(engine.placeMachine('transport_belt', 12, 12, 1).ok, true); // East
  const b1 = engine.getMachineAt(12, 12)!;
  b1.beltItems.push({ item: 'iron_plate', progress: 0.9, lane: 0 });
  engine.step(0.05);
  assert.equal(b1._cachedBeltCurve, 'straight');
  assert.equal(b1._cachedFrontTarget, null);

  // Place a downstream belt to the East and verify transfer happens immediately (cache invalidated)
  assert.equal(engine.placeMachine('transport_belt', 13, 12, 1).ok, true);
  const b2 = engine.getMachineAt(13, 12)!;
  for (let i = 0; i < 6; i++) engine.step(0.05);
  assert.equal(b1._cachedFrontTarget, b2);
  assert.equal(b2.beltItems.length, 1, 'Item must transfer onto newly placed downstream belt');

  // Place a belt feeding from the North into b2 -> b2 curve updates cleanly on topologyRevision bump
  assert.equal(engine.placeMachine('transport_belt', 13, 11, 2).ok, true); // South into (13, 12)
  assert.equal(engine.demolishAt(12, 12), 'belt');
  engine.step(0.05);
  assert.equal(b2._cachedBeltCurve, 'curve_from_left');

  // 2) Standing-tree tileMemo invalidates immediately when harvestTreeAt() chops a tree
  let treeGx: number | null = null;
  let treeGz: number | null = null;
  outer: for (let gx = -40; gx <= 40; gx++) {
    for (let gz = -40; gz <= 40; gz++) {
      if (engine.hasTreeAt(gx, gz)) {
        treeGx = gx;
        treeGz = gz;
        break outer;
      }
    }
  }
  assert.ok(treeGx !== null && treeGz !== null, 'Expected at least one standing tree in starter region');
  const internals = engine as unknown as { tileMemoActive: boolean };
  const pushOut = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
  internals.tileMemoActive = true;
  try {
    // Prime tileMemo on the standing tree tile
    engine.resolveStandingTreePush(treeGx! * 2.5, treeGz! * 2.5, 2.0, pushOut);
    assert.equal(pushOut.hit, true, 'Standing tree should push circle before harvest');
    // Harvest tree while memo is active -> must invalidate standing tree cache immediately
    assert.equal(engine.harvestTreeAt(treeGx!, treeGz!), true);
    engine.resolveStandingTreePush(treeGx! * 2.5, treeGz! * 2.5, 0.25, pushOut);
    assert.equal(engine.hasTreeAt(treeGx!, treeGz!), false);
  } finally {
    internals.tileMemoActive = false;
  }
});

test('Capytorio desktop mouse-only controls: floating joystick movement, right-drag empty ground, middle-drag anywhere, 3D chase split, and keyboardless HUD parity', () => {
  const baseInput = {
    pointerType: 'mouse' as const,
    button: 0,
    cameraMode: 'oblique' as const,
    selectedTool: 'mine',
    isSmartDragTool: false,
    canStartBeltReorient: false,
    hasActiveRailPreview: false,
    hasDemolishableAtCursor: false,
    isUfoAirFlightActive: false,
    isDrivingVehicleOrTrain: false,
    mouselookEnabled: true,
  };

  // 1. Oblique desktop left-drag in Hand/Inspect or regular placeable tools walks via floating joystick (matching mobile touch)
  assert.equal(
    resolveCapytorioCanvasPointerMode(baseInput),
    'joystick_move',
    'Desktop mouse left-drag in Hand/Inspect must walk via floating joystick'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, selectedTool: 'stone_furnace' }),
    'joystick_move',
    'Desktop mouse left-drag with regular non-smart building walks like mobile touch (click places 1, drag moves)'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
    }),
    'smart_belt',
    'Smart-drag linear tools (belts/pipes/poles/rails) still smart-drag on left-drag'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, canStartBeltReorient: true }),
    'reorient_belt',
    'Dragging from an inspected/rotated belt in Hand/Inspect still reorients belts'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, selectedTool: 'demolish' }),
    'demolish',
    'Demolish tool still drag-demolishes on left-drag'
  );

  // 2. Right-drag demolishes on buildings / cancels rail preview, and walks on empty ground even while holding a belt tool
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 2,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      hasDemolishableAtCursor: false,
    }),
    'joystick_move',
    'Right-drag on empty ground moves freely without unequipping active belt/build tool'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 2,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      hasDemolishableAtCursor: true,
    }),
    'demolish',
    'Right-click/drag over an existing structure still demolishes'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 2,
      hasActiveRailPreview: true,
      hasDemolishableAtCursor: true,
    }),
    'cancel_rail_preview',
    'Right-click cancels active rail planner preview first'
  );

  // 3. Middle-drag ALWAYS moves regardless of tool, building under cursor, or camera mode
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 1,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      hasDemolishableAtCursor: true,
    }),
    'joystick_move',
    'Middle-drag always moves in Oblique mode with any tool'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 1,
      cameraMode: 'chase',
    }),
    'joystick_move',
    'Middle-drag always moves in 3D Chase mode'
  );

  // 4. Driving vehicles/trains & flying UFO route left-drag to joystick movement even if a belt tool was selected
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      isDrivingVehicleOrTrain: true,
    }),
    'joystick_move',
    'Left-drag while embarked in a vehicle or train always drives/throttles'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      isUfoAirFlightActive: true,
    }),
    'joystick_move',
    'Left-drag while flying UFO in Capytorio always steers flight smoothly'
  );

  // 5. 3D Chase camera splits left-drag = walk and right-drag = orbit so zero keyboard is needed in 3D Chase too
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, cameraMode: 'chase', button: 0 }),
    'joystick_move',
    '3D Chase left-drag walks like mobile touch'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, cameraMode: 'chase', button: 2 }),
    'mouselook_orbit',
    '3D Chase right-drag orbits the 3D camera'
  );

  // 6. shouldUseCanvasMouseDragMouselook keeps Forest/Universe unchanged while enabling joystick in Capytorio
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 0,
      mouselookEnabled: true,
      isCapytorioPlaying: false,
      capytorioCameraMode: 'oblique',
    }),
    true,
    'Outside Capytorio (Forest Games / Infinite Zoom), mouse-drag mouselook remains enabled'
  );
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 0,
      mouselookEnabled: true,
      isCapytorioPlaying: true,
      capytorioCameraMode: 'oblique',
    }),
    false,
    'Inside Capytorio Oblique, mouse-drag never routes to no-op mouselook'
  );
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 1,
      mouselookEnabled: true,
      isCapytorioPlaying: true,
      capytorioCameraMode: 'chase',
    }),
    false,
    'Inside Capytorio 3D Chase, middle-drag moves instead of orbiting'
  );
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 2,
      mouselookEnabled: true,
      isCapytorioPlaying: true,
      capytorioCameraMode: 'chase',
    }),
    true,
    'Inside Capytorio 3D Chase, right-drag orbits the camera'
  );

  // 7. Engine read-only hasDemolishableAt tracks structures accurately
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  assert.equal(engine.hasDemolishableAt(6, 6), false, 'Empty ground tile is not demolishable');
  assert.equal(engine.placeMachine('transport_belt', 6, 6, 1).ok, true);
  assert.equal(engine.hasDemolishableAt(6, 6), true, 'Placed belt tile is demolishable');
  assert.equal(engine.demolishAt(6, 6), 'belt');
  assert.equal(engine.hasDemolishableAt(6, 6), false, 'Demolished tile is no longer demolishable');

  // 8. Verify CapyGameView, Quickbar, VehicleHudBar, and TelemetryReadout keyboardless mouse wiring
  const viewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /resolveCapytorioCanvasPointerMode\(/);
  assert.match(viewSrc, /shouldUseCanvasMouseDragMouselook\(/);
  assert.match(viewSrc, /onMouseDown=\{\(e\) => \{\s*if \(e\.button === 1\)/);
  assert.match(viewSrc, /onUfoBoostChange=\{\(held\) =>/);

  const quickbarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioQuickbar.tsx'),
    'utf8'
  );
  assert.match(quickbarSrc, /onSelectTool\(selected \? 'mine' : toolId, false\)/);
  assert.match(quickbarSrc, /onRotateDir\(true\)/);

  const vehicleBarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioVehicleHudBar.tsx'),
    'utf8'
  );
  assert.match(vehicleBarSrc, /startVehicleFireHold/);

  const telemetrySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );
  assert.match(telemetrySrc, /data-testid="ufo-boost-btn"/);
});

test('Underground belt independent lanes: blocking one lane never stalls the opposite lane across entrance and exit', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('transport_belt', 12);
  engine.addPocketItem('underground_belt', 6);
  engine.addPocketItem('iron_chest', 4);

  // Build East-facing conveyor: feeder(2,0) -> entry(3,0) ... exit(6,0) -> afterExit(7,0)
  assert.equal(engine.placeMachine('transport_belt', 2, 0, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 3, 0, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 6, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 7, 0, 1).ok, true);

  const feeder = engine.getMachineAt(2, 0)!;
  const entry = engine.getMachineAt(3, 0)!;
  const exit = engine.getMachineAt(6, 0)!;
  const afterExit = engine.getMachineAt(7, 0)!;

  assert.equal(engine.getTunnelRole(entry), 'input', 'Upstream underground belt resolves as entrance');
  assert.equal(engine.getTunnelRole(exit), 'output', 'Downstream underground belt resolves as exit');

  // Completely saturate lane 0 on afterExit, exit, AND entry so lane 0 is 100% blocked
  for (let i = 0; i < CAPYTORIO_BELT_ITEMS_PER_LANE; i++) {
    const p = 0.12 + i * 0.25;
    afterExit.beltItems.push({ item: 'coal', progress: p, lane: 0 });
    exit.beltItems.push({ item: 'coal', progress: p, lane: 0 });
    entry.beltItems.push({ item: 'coal', progress: p, lane: 0 });
  }

  // Feed 3 iron plates on lane 1 while lane 0 is completely jammed
  for (let n = 0; n < 3; n++) {
    feeder.beltItems.push({ item: 'iron_plate', progress: 0.9, lane: 1 });
    for (let s = 0; s < 14; s++) {
      engine.step(0.05);
    }
  }
  for (let s = 0; s < 40; s++) {
    engine.step(0.05);
  }

  const lane1Delivered = afterExit.beltItems.filter((b) => b.lane === 1 && b.item === 'iron_plate').length;
  assert.equal(
    lane1Delivered,
    3,
    'All 3 lane-1 items must pass freely through the underground belt even while lane 0 is completely blocked'
  );
  const lane0CountAfter = afterExit.beltItems.filter((b) => (b.lane ?? 0) === 0).length;
  assert.equal(lane0CountAfter, CAPYTORIO_BELT_ITEMS_PER_LANE, 'Blocked lane 0 stays intact');

  // Reverse test: saturate lane 1 completely and verify lane 0 passes freely
  afterExit.beltItems.length = 0;
  exit.beltItems.length = 0;
  entry.beltItems.length = 0;
  feeder.beltItems.length = 0;
  for (let i = 0; i < CAPYTORIO_BELT_ITEMS_PER_LANE; i++) {
    const p = 0.12 + i * 0.25;
    afterExit.beltItems.push({ item: 'stone', progress: p, lane: 1 });
    exit.beltItems.push({ item: 'stone', progress: p, lane: 1 });
    entry.beltItems.push({ item: 'stone', progress: p, lane: 1 });
  }
  for (let n = 0; n < 3; n++) {
    feeder.beltItems.push({ item: 'copper_plate', progress: 0.9, lane: 0 });
    for (let s = 0; s < 14; s++) {
      engine.step(0.05);
    }
  }
  for (let s = 0; s < 40; s++) {
    engine.step(0.05);
  }
  const lane0Delivered = afterExit.beltItems.filter((b) => (b.lane ?? 0) === 0 && b.item === 'copper_plate').length;
  assert.equal(
    lane0Delivered,
    3,
    'All 3 lane-0 items must pass freely through the underground belt even while lane 1 is completely blocked'
  );
});

test('Underground belt chain parity, open-half side-loading, ramp descent/ascent poses, and Factorio 3D hood/pit structure', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('transport_belt', 12);
  engine.addPocketItem('underground_belt', 8);

  // Chained pairs along row z=2: entry1(2,2) -> exit1(4,2), entry2(6,2) -> exit2(8,2)
  assert.equal(engine.placeMachine('underground_belt', 2, 2, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 4, 2, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 6, 2, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 8, 2, 1).ok, true);
  const e1 = engine.getMachineAt(2, 2)!;
  const x1 = engine.getMachineAt(4, 2)!;
  const e2 = engine.getMachineAt(6, 2)!;
  const x2 = engine.getMachineAt(8, 2)!;
  assert.equal(engine.getTunnelRole(e1), 'input');
  assert.equal(engine.getTunnelRole(x1), 'output');
  assert.equal(engine.getTunnelRole(e2), 'input');
  assert.equal(engine.getTunnelRole(x2), 'output');
  assert.equal(engine.getTunnelPartner(e1)?.id, x1.id);
  assert.equal(engine.getTunnelPartner(x1)?.id, e1.id);
  assert.equal(engine.getTunnelPartner(e2)?.id, x2.id);

  // Side-loading into entrance (south belt at (2,3) facing North=0 feeds right lane=1 of East-facing entry1)
  // and into exit (south belt at (4,3) facing North=0 feeds right lane=1 of East-facing exit1 -> belt(5,2))
  assert.equal(engine.placeMachine('transport_belt', 2, 3, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 5, 2, 1).ok, true);
  const sideFeed = engine.getMachineAt(2, 3)!;
  const betweenBelt = engine.getMachineAt(5, 2)!;
  sideFeed.beltItems.push({ item: 'iron_gear_wheel', progress: 0.86, lane: 0 });
  for (let s = 0; s < 2; s++) engine.step(0.05);
  assert.equal(e1.beltItems.length, 1, 'Perpendicular belt side-loads onto open half of entrance underground belt');
  assert.equal(e1.beltItems[0].lane, 1, 'South side-load maps to right lane of East-facing entrance');
  assert.ok(e1.beltItems[0].progress < 0.5, 'Side-loaded entrance item lands on the open rear belt half');

  for (let s = 0; s < 24; s++) engine.step(0.05);
  assert.equal(
    betweenBelt.beltItems.length,
    1,
    'Side-loaded item descends entrance, emerges from exit, and glides onto outgoing surface belt'
  );
  for (let s = 0; s < 35; s++) engine.step(0.05);
  assert.equal(
    x2.beltItems.length,
    1,
    'Item continues through the second chained underground belt pair to exit2'
  );

  // Verify ramp pose math: entrance tilts nose-down below ground, exit climbs nose-up out of ground
  const pose: [number, number] = [0, 0];
  evalUndergroundBeltItemRampPose('input', 0.1, pose);
  assert.equal(pose[0], 0, 'Entrance open belt half stays flush at surface height');
  assert.equal(pose[1], 0, 'Entrance open belt half stays level');
  evalUndergroundBeltItemRampPose('input', 0.65, pose);
  assert.ok(pose[0] < -0.3, 'Entrance descending ramp drops items visibly below ground');
  assert.ok(pose[1] < -0.2, 'Entrance descending ramp pitches items nose-down');

  evalUndergroundBeltItemRampPose('output', 0.35, pose);
  assert.ok(pose[0] < -0.3, 'Exit ascending ramp starts visibly below ground');
  assert.ok(pose[1] > 0.2, 'Exit ascending ramp pitches items nose-up');
  evalUndergroundBeltItemRampPose('output', 0.85, pose);
  assert.equal(pose[0], 0, 'Exit open belt half levels flush at surface height');
  assert.equal(pose[1], 0, 'Exit open belt half stays level');

  // Verify 3D renderer builds distinct entrance/exit hoods, depth-punched recessed pit, and splitter decks
  const renderer = new Capytorio3DRenderer();
  try {
    engine.addPocketItem('splitter', 1);
    assert.equal(engine.placeMachine('splitter', 10, 2, 1).ok, true);
    const sp = engine.getMachineAt(10, 2)!;
    renderer.sync(
      engine,
      capytorioGridToWorldX(6),
      capytorioGridToWorldZ(2),
      0.016,
      1.0,
      true,
      32
    );
    const activeGroups = (renderer as unknown as { activeMachineGroups: Map<string, THREE.Group> })
      .activeMachineGroups;
    const entryGroup = activeGroups.get(tileKey(e1.gx, e1.gz));
    const exitGroup = activeGroups.get(tileKey(x1.gx, x1.gz));
    const splitterGroup = activeGroups.get(tileKey(sp.gx, sp.gz));
    assert.ok(entryGroup && exitGroup && splitterGroup, '3D renderer built groups for tunnels and splitter');
    assert.equal((entryGroup.userData.tunnelInputRoot as THREE.Object3D).visible, true);
    assert.equal((entryGroup.userData.tunnelOutputRoot as THREE.Object3D).visible, false);
    assert.equal((exitGroup.userData.tunnelInputRoot as THREE.Object3D).visible, false);
    assert.equal((exitGroup.userData.tunnelOutputRoot as THREE.Object3D).visible, true);

    let hasDepthPunch = false;
    let hasRecessedPit = false;
    entryGroup.traverse((n) => {
      if ((n as THREE.Mesh).isMesh) {
        if (n.renderOrder === -4) hasDepthPunch = true;
        if (n.renderOrder === -3) hasRecessedPit = true;
      }
    });
    assert.equal(hasDepthPunch, true, 'Underground belt includes renderOrder=-4 depth-punch portal quad');
    assert.equal(hasRecessedPit, true, 'Underground belt includes renderOrder=-3 recessed pit and ramp meshes');
    assert.ok(
      Array.isArray(splitterGroup.userData.beltDeckMeshes) &&
        (splitterGroup.userData.beltDeckMeshes as THREE.Mesh[]).length > 0,
      'Splitter includes animated conveyor belt decks running smoothly into its entrance/exit mouths'
    );
  } finally {
    renderer.dispose();
  }
});

test('Splitter smooth entrance/exit transit: items glide into splitter entrance without vanishing and reroute cleanly when one output blocks', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('transport_belt', 12);
  engine.addPocketItem('splitter', 2);

  // North-facing (dir=0) 2x1 splitter at (4,4) & (5,4):
  // Left input belt (4,5) -> Left output belt (4,3), Right output belt (5,3)
  assert.equal(engine.placeMachine('transport_belt', 4, 5, 0).ok, true);
  assert.equal(engine.placeMachine('splitter', 4, 4, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 4, 3, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 5, 3, 0).ok, true);

  const feeder = engine.getMachineAt(4, 5)!;
  const splitter = engine.getMachineAt(4, 4)!;
  const leftOut = engine.getMachineAt(4, 3)!;
  const rightOut = engine.getMachineAt(5, 3)!;

  // Place item at progress=0.84 on feeder; verify it does NOT vanish early at 0.875 — it crosses seamlessly at 1.0
  feeder.beltItems.push({ item: 'iron_ore', progress: 0.84, lane: 1 });
  engine.step(0.05); // +0.0825 -> ~0.9225 (still on feeder, past old 0.875 cutoff!)
  assert.equal(feeder.beltItems.length, 1, 'Item glides smoothly past 0.875 up to the splitter entrance seam');
  assert.ok(feeder.beltItems[0].progress > 0.9, 'Feeder item advances continuously beyond 0.90 into splitter seam');

  // Next step crosses seam (1.0) into splitter entrance at low progress (< 0.25) on left input side (side=0), preserving lane=1
  engine.step(0.05);
  assert.equal(feeder.beltItems.length, 0, 'Item crossed cleanly into splitter entrance');
  assert.equal(splitter.beltItems.length, 1, 'Item is now visibly riding inside the splitter entrance');
  assert.equal(splitter.beltItems[0].splitterSide, 0, 'Item entered on left input belt (side=0)');
  assert.equal(splitter.beltItems[0].lane, 1, 'Sub-lane preserved when entering splitter');
  assert.equal(splitter.beltItems[0].splitterRouted, false, 'Item has not yet reached midpoint sorting hood');
  assert.ok(
    splitter.beltItems[0].progress < 0.25,
    `Item enters right at splitter entrance edge (progress=${splitter.beltItems[0].progress})`
  );

  // Verify serialize/hydrate preserves splitterSide and splitterRouted mid-transit
  const saved = engine.serialize();
  const rehydrated = new CapytorioFactoryEngine();
  rehydrated.hydrate(saved);
  const reSplitter = rehydrated.getMachineAt(4, 4)!;
  assert.equal(reSplitter.beltItems.length, 1);
  assert.equal(reSplitter.beltItems[0].splitterSide, 0);

  // Step through midpoint sorting hood and verify item emerges smoothly onto outgoing belt
  for (let s = 0; s < 16; s++) engine.step(0.05);
  assert.equal(splitter.beltItems.length, 0, 'Item exited splitter cleanly');
  assert.equal(
    leftOut.beltItems.length + rightOut.beltItems.length,
    1,
    'Item emerged cleanly onto one of the output belts'
  );

  // Regression guard: completely fill leftOut (lane 1) so left output backs up, then feed 3 more items into left input
  // -> items entering on left input must STILL reach midpoint and reroute cleanly to the open right output!
  leftOut.beltItems.length = 0;
  rightOut.beltItems.length = 0;
  for (let i = 0; i < CAPYTORIO_BELT_ITEMS_PER_LANE; i++) {
    leftOut.beltItems.push({ item: 'coal', progress: 0.12 + i * 0.25, lane: 1 });
  }
  for (let n = 0; n < 3; n++) {
    feeder.beltItems.push({ item: 'copper_ore', progress: 0.92, lane: 1 });
    for (let s = 0; s < 10; s++) engine.step(0.05);
  }
  for (let s = 0; s < 35; s++) engine.step(0.05);
  const routedRight = rightOut.beltItems.filter((b) => b.item === 'copper_ore').length;
  assert.ok(
    routedRight >= 2,
    `Backed-up same-side output must not block midpoint rerouting to open opposite output (got ${routedRight})`
  );
});

test('Task 1: handMineAt blocks fluids, uranium_ore & tungsten_ore, enforces pipette & finite Swamp World foraging', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;
  const demoMap = (
    engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }
  ).demoOreOverrides;
  demoMap.set('20,20', { resource: 'crude_oil', initialAmount: 5000 });
  demoMap.set('22,20', { resource: 'sulfuric_acid', initialAmount: 5000 });
  demoMap.set('24,20', { resource: 'lithium_brine', initialAmount: 5000 });
  demoMap.set('26,20', { resource: 'fluorine', initialAmount: 5000 });
  demoMap.set('28,20', { resource: 'uranium_ore', initialAmount: 1500 });
  demoMap.set('30,20', { resource: 'tungsten_ore', initialAmount: 1500 });

  const blockedSpots: Array<[number, number, string, string]> = [
    [20, 20, 'crude_oil', 'pumpjack'],
    [22, 20, 'sulfuric_acid', 'pumpjack'],
    [24, 20, 'lithium_brine', 'pumpjack'],
    [26, 20, 'fluorine', 'pumpjack'],
    [28, 20, 'uranium_ore', 'electric_mining_drill'],
    [30, 20, 'tungsten_ore', 'big_mining_drill'],
  ];

  for (const [gx, gz, resId, expectedPipette] of blockedSpots) {
    const beforeRichness = engine.getResourceAt(gx, gz)?.richness;
    assert.equal(engine.handMineAt(gx, gz), null, `handMineAt must reject ${resId}`);
    assert.equal(engine.getPocketItemCount(resId), 0, `pocketItems must not receive ${resId}`);
    assert.equal(engine.getResourceAt(gx, gz)?.richness, beforeRichness, `${resId} must not deplete on blocked handMineAt`);
    assert.ok(engine.getHandMineBlockReasonAt(gx, gz), `${resId} must report a block reason`);

    const insp = engine.inspectTileSnapshot(gx, gz);
    assert.equal(insp.resource?.handMinable, false, `${resId} tile inspection must mark handMinable=false`);
    assert.ok(insp.resource?.blockReason, `${resId} tile inspection must expose blockReason`);

    const pip = engine.pipetteAt(gx, gz);
    assert.equal(pip.picked, true, `pipetteAt must pick extractor over ${resId}`);
    assert.equal(pip.tool, expectedPipette, `pipetteAt over ${resId} must pick ${expectedPipette}`);
  }

  // Uranium inspection hint must mention Electric/Big mining drill + Sulfuric acid (no Mine [E])
  const uInsp = engine.inspectTileSnapshot(28, 20);
  assert.ok(uInsp.actionHint.includes('Sulfuric acid'), `uranium hint must mention Sulfuric acid, got: ${uInsp.actionHint}`);
  assert.equal(uInsp.actionHint.includes('Mine [E]'), false, 'uranium hint must not suggest Mine [E]');

  // Finite Swamp World wild foraging + save/load persistence
  const swampEngine = new CapytorioFactoryEngine();
  swampEngine.surfaceId = 'swamp_world';
  swampEngine.freeBuildMode = false;
  assert.equal(swampEngine.hasSwampForageSpotAt(12, 12), true, 'Starter spot (12,12) must be forageable once');
  assert.equal(swampEngine.handMineAt(12, 12), 'swamp_pup');
  assert.equal(swampEngine.hasSwampForageSpotAt(12, 12), false, 'Foraged spot (12,12) must not be forageable again');
  assert.equal(swampEngine.handMineAt(12, 12), null, 'Second handMineAt on cleared Swamp World tile must yield null');

  const savedSwamp = swampEngine.serialize();
  const restoredSwamp = new CapytorioFactoryEngine(savedSwamp);
  restoredSwamp.surfaceId = 'swamp_world';
  assert.equal(restoredSwamp.handMineAt(12, 12), null, 'Cleared Swamp World forage spot must persist across save/load');
});

test('Task 2: Live fill/empty crude_oil_barrel pipeline in AM2, AM1 & pocket rejection, backpressure hold, cryo temp & inventory visibility', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.unlockedTechs.add('fluid_handling');

  // AM1 rejects crafting-with-fluid barrel recipes; pocket crafting blocks them even in Free Build
  assert.equal(canMachineCraftRecipe('assembling_machine_1', RECIPE_BY_ID.get('fill_crude_oil_barrel')!), false);
  assert.equal(canMachineCraftRecipe('assembling_machine_1', RECIPE_BY_ID.get('empty_crude_oil_barrel')!), false);
  assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('fill_crude_oil_barrel')!), true);
  assert.equal(canMachineCraftRecipe('assembling_machine_2', RECIPE_BY_ID.get('empty_crude_oil_barrel')!), true);
  assert.equal(engine.enqueuePocketCraft('fill_crude_oil_barrel', 1).ok, false, 'Must block pocket-crafting fill barrel');
  assert.equal(engine.enqueuePocketCraft('empty_crude_oil_barrel', 1).ok, false, 'Must block pocket-crafting empty barrel');

  // Live barrels appear in Inventory "All" even when unowned
  const invAll = buildUnifiedInventory({ pocketItems: {} }, { searchQuery: 'crude oil barrel', showAllItems: true });
  assert.ok(
    invAll.entries.some((e) => e.id === 'crude_oil_barrel'),
    'crude_oil_barrel must appear in Inventory All / filter picker'
  );

  // Place AM2 filler at (0, 0) dir=0 (input port at North center (1, 0) outDir=0 -> connects to (1, -1))
  // and feed crude_oil via a storage_tank/pipe at (1, -1)
  const filler = engine.placeMachine('assembling_machine_2', 0, 0, 0, 'fill_crude_oil_barrel').machine!;
  const inPipe = engine.placeMachine('pipe', 1, -1, 0).machine!;
  filler.inputBuffer.barrel = 2;

  // Productivity modules must be rejected on fill_crude_oil_barrel
  assert.equal(
    engine.installModuleOnMachine(0, 0, 'productivity_module').ok,
    false,
    'Productivity module must be rejected on fill_crude_oil_barrel'
  );

  // Fill input pipe with 100 crude_oil, step filler -> produces crude_oil_barrel!
  engine.step(0.05);
  const inSeg = engine.fluidNetwork.getMachineBoxSegment(inPipe.id, 0)!;
  assert.ok(inSeg, 'Input pipe must belong to a fluid segment');
  engine.fluidNetwork.pushFluidToSegment(inSeg.segmentId, 'crude_oil', 100, 25);
  for (let i = 0; i < 20; i++) engine.step(0.05);
  assert.ok(
    (filler.outputBuffer.crude_oil_barrel ?? 0) >= 1,
    `AM2 filler must produce crude_oil_barrel (got ${filler.outputBuffer.crude_oil_barrel ?? 0})`
  );

  // Belt + inserter transfers filled barrel to AM2 emptier at (6, 0) dir=0 (output port at South center (7, 2) outDir=2 -> connects to (7, 3))
  const insOut = engine.placeMachine('fast_inserter', 3, 1, 1).machine!;
  const belt = engine.placeMachine('transport_belt', 4, 1, 1).machine!;
  const insIn = engine.placeMachine('fast_inserter', 5, 1, 1).machine!;
  const emptier = engine.placeMachine('assembling_machine_2', 6, 0, 0, 'empty_crude_oil_barrel').machine!;
  const outPipe = engine.placeMachine('pipe', 7, 3, 0).machine!;
  assert.ok(insOut && belt && insIn && emptier && outPipe);

  // Productivity modules must also be rejected on empty_crude_oil_barrel
  assert.equal(
    engine.installModuleOnMachine(6, 0, 'productivity_module').ok,
    false,
    'Productivity module must be rejected on empty_crude_oil_barrel'
  );

  for (let i = 0; i < 60; i++) engine.step(0.05);
  const outSeg = engine.fluidNetwork.getMachineBoxSegment(outPipe.id, 0);
  assert.ok(outSeg && outSeg.fluidId === 'crude_oil', 'Output pipe segment must hold crude_oil');
  assert.ok(outSeg.amount >= 49, `Emptier must output >= 50 crude_oil into connected fluid segment (got ${outSeg.amount})`);
  const outSnap = engine.fluidNetwork.getMachineFluidSnapshots(outPipe.id);
  assert.ok(outSnap.some((b) => b.fluidId === 'crude_oil' && b.amount > 0), 'Pipe snapshot must show crude_oil');
  assert.ok((emptier.outputBuffer.barrel ?? 0) >= 1, 'Emptier must return empty barrel');

  // Backpressure safety: fill output segment to near-capacity (< 50 free), supply 1 barrel -> holds at 100% without consuming barrel or voiding fluid
  engine.placeMachine('substation', 12, -4, 0);
  engine.placeMachine('substation', 22, -4, 0);
  const bpEmptier = engine.placeMachine('assembling_machine_2', 14, 0, 0, 'empty_crude_oil_barrel').machine!;
  const bpPipe = engine.placeMachine('pipe', 15, 3, 0).machine!;
  engine.step(0.05);
  const bpSeg = engine.fluidNetwork.getMachineBoxSegment(bpPipe.id, 0)!;
  assert.ok(bpSeg, 'Backpressure pipe must belong to a fluid segment');
  // Fill segment leaving only 20 free (< 50 required by empty_crude_oil_barrel)
  engine.fluidNetwork.pushFluidToSegment(bpSeg.segmentId, 'crude_oil', Math.max(0, bpSeg.capacity - 20), 25);
  bpEmptier.inputBuffer.crude_oil_barrel = 1;
  for (let i = 0; i < 15; i++) engine.step(0.05);
  assert.equal(bpEmptier.inputBuffer.crude_oil_barrel, 1, 'Full output pipe must NOT consume crude_oil_barrel');
  assert.equal(bpEmptier.outputBuffer.barrel ?? 0, 0, 'Full output pipe must NOT emit/drop barrel');
  assert.equal(bpEmptier.craftProgress, 1.0, 'Full output pipe must hold assembler craftProgress at 1.0 (Output full)');
  assert.equal(engine.inspectTileSnapshot(14, 0).machine?.status, 'Full');

  // Cryogenic temperature preservation (-150°C for fluoroketone_cold_barrel)
  const cryoEmptier = engine.placeMachine('assembling_machine_2', 22, 0, 0, 'empty_fluoroketone_cold_barrel').machine!;
  const cryoPipe = engine.placeMachine('pipe', 23, 3, 0).machine!;
  cryoEmptier.inputBuffer.fluoroketone_cold_barrel = 1;
  for (let i = 0; i < 15; i++) engine.step(0.05);
  const cryoSnap = engine.fluidNetwork.getMachineFluidSnapshots(cryoPipe.id);
  const cryoBox = cryoSnap.find((b) => b.fluidId === 'fluoroketone_cold' && b.amount > 0);
  assert.ok(cryoBox, 'Fluoroketone cold must flow into connected pipe');
  assert.equal(cryoBox!.temperature, -150, 'Fluoroketone cold must preserve -150°C temperature');
});

test('Task 3: FFF-442 Quality ban on asteroid reprocessing, Recycler/intermediate productivity rules, and Legendary module round-trip', () => {
  // Space platform Crusher FFF-442 ban + hub ejection
  const spaceEngine = new CapytorioFactoryEngine();
  spaceEngine.surfaceId = 'space_platform_1';
  spaceEngine.freeBuildMode = true;
  spaceEngine.unlockedTechs.add('asteroid_reprocessing');
  spaceEngine.unlockedTechs.add('space_platform');

  // Place a Space Platform Hub + Crusher
  const hub = spaceEngine.placeMachine('space_platform_hub', 0, 0, 0).machine!;
  const crusher = spaceEngine.placeMachine('crusher', 10, 0, 0, 'metallic_asteroid_crushing').machine!;
  assert.ok(hub && crusher);

  // Install Legendary Quality Module 3 on crushing recipe (allowed)
  const installOk = spaceEngine.installModuleOnMachine(10, 0, 'quality_module_3', 'legendary');
  assert.equal(installOk.ok, true, 'Legendary quality_module_3 should install on metallic_asteroid_crushing');
  assert.deepEqual(crusher.modules, ['quality_module_3@legendary']);

  // Verify Legendary module uses its OWN quality tier (2.5x normal quality bonus, not machine normal quality)
  const modsNormalMachine = spaceEngine.computeMachineModuleModifiers(crusher);
  assert.ok(
    modsNormalMachine.qualityBonus > 0.05,
    `Legendary quality_module_3 must scale by its own Legendary quality (got ${modsNormalMachine.qualityBonus})`
  );

  // Switch Crusher to metallic_asteroid_reprocessing -> must eject Legendary Quality Module 3 to Space Platform Hub!
  assert.equal(spaceEngine.setAssemblerRecipeAt(10, 0, 'metallic_asteroid_reprocessing'), true);
  assert.equal(crusher.modules?.length ?? 0, 0, 'Quality module must be ejected when switching to asteroid reprocessing');
  assert.equal(
    hub.outputBuffer['quality_module_3@legendary'],
    1,
    'Ejected Legendary quality module must land in Space Platform Hub preserving exact quality'
  );
  assert.ok(spaceEngine.consumeLastModuleEjectionNotice()?.includes('Space platform hub'));

  // Direct install of quality_module on asteroid reprocessing must be rejected
  const blockedQual = spaceEngine.installModuleOnMachine(10, 0, 'quality_module_3', 'legendary');
  assert.equal(blockedQual.ok, false, 'Quality modules must be rejected on metallic_asteroid_reprocessing');

  // Planetary productivity rules + Recycler ban + Save/Load + Refund round-trip
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;
  engine.addPocketItem('assembling_machine_2', 1);
  engine.addPocketItem('recycler', 1);
  engine.addPocketItem('productivity_module_3@legendary', 2);
  engine.addPocketItem('speed_module_3@rare', 1);

  const asm = engine.placeMachine('assembling_machine_2', 4, 4, 0, 'iron_gear_wheel').machine!;
  const rec = engine.placeMachine('recycler', 10, 4, 0).machine!;
  assert.ok(asm && rec);

  // Recycler rejects productivity module
  assert.equal(engine.installModuleOnMachine(10, 4, 'productivity_module_3@legendary').ok, false);

  // Intermediate recipe iron_gear_wheel accepts Legendary productivity_module_3
  assert.equal(engine.installModuleOnMachine(4, 4, 'productivity_module_3@legendary').ok, true);
  assert.equal(engine.installModuleOnMachine(4, 4, 'speed_module_3', 'rare').ok, true);
  assert.deepEqual(asm.modules, ['productivity_module_3@legendary', 'speed_module_3@rare']);

  // Save/load preserves exact socketed module quality tiers
  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  const restoredAsm = restored.getMachineAt(4, 4)!;
  assert.deepEqual(restoredAsm.modules, ['productivity_module_3@legendary', 'speed_module_3@rare']);

  // Switching to finished-entity recipe ejects productivity_module_3@legendary back to pocket, keeping speed_module_3@rare
  assert.equal(restored.setAssemblerRecipeAt(4, 4, 'transport_belt'), true);
  assert.deepEqual(restoredAsm.modules, ['speed_module_3@rare']);
  assert.equal(
    restored.getPocketItemCount('productivity_module_3@legendary'),
    2,
    'Ejected Legendary productivity module must refund exact @legendary key to pocket'
  );

  // Removing speed_module_3@rare refunds exact @rare key to pocket
  assert.equal(restored.removeModuleFromMachine(4, 4, 0), 'speed_module_3@rare');
  assert.equal(restored.getPocketItemCount('speed_module_3@rare'), 1);
});

test('PR 2 (FFF-442): Inserter flipped drop-lane targeting (no opposite-lane fallback) and 100% splitter input-half routing', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('substation', 0, -4, 0);
  engine.placeMachine('substation', 12, -4, 0);
  engine.placeMachine('solar_panel', 4, -4, 0);

  // 1. Perpendicular belt (East-going at gz=2) fed by South-facing inserters at gz=1
  const srcA = engine.placeMachine('wooden_chest', 0, 0, 0).machine!;
  const insDefault = engine.placeMachine('fast_inserter', 0, 1, 2).machine!;
  const beltA = engine.placeMachine('transport_belt', 0, 2, 1).machine!;
  srcA.outputBuffer.iron_plate = 10;

  const srcB = engine.placeMachine('wooden_chest', 4, 0, 0).machine!;
  const insFlipped = engine.placeMachine('fast_inserter', 4, 1, 2).machine!;
  const beltB = engine.placeMachine('transport_belt', 4, 2, 1).machine!;
  // Flip horizontally perpendicular to South facing -> toggles flipped = true (near lane)
  assert.equal(engine.flipMachineAt(4, 1, 'horizontal'), true);
  assert.equal(insFlipped.dir, 2);
  assert.equal(insFlipped.flipped, true);
  srcB.outputBuffer.copper_plate = 10;

  // Back up the target lane (lane 1 on beltA) by pre-filling 4 items in lane 1 -> inserter must WAIT, never spill to lane 0!
  const srcFull = engine.placeMachine('wooden_chest', 8, 0, 0).machine!;
  const insWait = engine.placeMachine('fast_inserter', 8, 1, 2).machine!;
  const beltFull = engine.placeMachine('transport_belt', 8, 2, 1).machine!;
  srcFull.outputBuffer.coal = 5;
  beltFull.beltItems.push(
    { item: 'stone', progress: 0.1, lane: 1 },
    { item: 'stone', progress: 0.35, lane: 1 },
    { item: 'stone', progress: 0.6, lane: 1 },
    { item: 'stone', progress: 0.85, lane: 1 }
  );

  // 2. Parallel belt (East-going at gx=14, gz=0) fed by East-facing inserter at (13, 0)
  const srcParA = engine.placeMachine('wooden_chest', 12, 0, 0).machine!;
  const insParDef = engine.placeMachine('fast_inserter', 13, 0, 1).machine!;
  const beltParA = engine.placeMachine('transport_belt', 14, 0, 1).machine!;
  srcParA.outputBuffer.iron_plate = 4;

  const srcParB = engine.placeMachine('wooden_chest', 12, 4, 0).machine!;
  const insParFlip = engine.placeMachine('fast_inserter', 13, 4, 1).machine!;
  const beltParB = engine.placeMachine('transport_belt', 14, 4, 1).machine!;
  // Facing East -> vertical flip toggles flipped = true (left-hand lane 0)
  assert.equal(engine.flipMachineAt(13, 4, 'vertical'), true);
  assert.equal(insParFlip.dir, 1);
  assert.equal(insParFlip.flipped, true);
  srcParB.outputBuffer.copper_plate = 4;

  for (let i = 0; i < 40; i++) engine.step(0.05);

  assert.ok(beltA.beltItems.length > 0 && beltA.beltItems.every((it) => it.lane === 1), 'Unflipped S->E inserter must drop strictly on far lane (1)');
  assert.ok(beltB.beltItems.length > 0 && beltB.beltItems.every((it) => it.lane === 0), 'Flipped S->E inserter must drop strictly on near lane (0)');
  assert.equal(
    beltFull.beltItems.filter((it) => it.lane === 0).length,
    0,
    'Inserter must WAIT when its targeted lane is full and never spill onto the opposite lane'
  );
  assert.ok(insDefault.id > 0 && insWait.id > 0 && insParDef.id > 0);
  assert.ok(beltParA.beltItems.length > 0 && beltParA.beltItems.every((it) => it.lane === 1), 'Unflipped parallel E->E inserter must drop strictly on right lane (1)');
  assert.ok(beltParB.beltItems.length > 0 && beltParB.beltItems.every((it) => it.lane === 0), 'Flipped parallel E->E inserter must drop strictly on left lane (0)');

  // 3. FFF-442 Splitter input-half rule: inserters dropping onto either tile of a 2x1 splitter ALWAYS enter pre-midpoint
  //    and obey splitter filter / output-priority routing!
  const spEngine = new CapytorioFactoryEngine();
  spEngine.freeBuildMode = true;
  spEngine.placeMachine('substation', 0, -4, 0);
  spEngine.placeMachine('solar_panel', 4, -4, 0);
  // Splitter facing North (dir=0) at (2, 2) occupies (2, 2) [left/side 0] and (3, 2) [right/side 1]
  // Output belts North at (2, 1) [left] and (3, 1) [right]
  const splitter = spEngine.placeMachine('splitter', 2, 2, 0).machine!;
  const outLeft = spEngine.placeMachine('transport_belt', 2, 1, 0).machine!;
  const outRight = spEngine.placeMachine('transport_belt', 3, 1, 0).machine!;
  // Filter: copper_plate goes strictly to RIGHT output (side 1)
  spEngine.setSplitterConfigAt(2, 2, { outputPriority: 'right', filterItem: 'copper_plate' });

  // Place inserter feeding from the WEST side directly into splitter's LEFT tile (2, 2) with copper_plate!
  const spChest = spEngine.placeMachine('wooden_chest', 0, 2, 0).machine!;
  const spIns = spEngine.placeMachine('fast_inserter', 1, 2, 1).machine!;
  spChest.outputBuffer.copper_plate = 6;
  assert.ok(splitter && outLeft && outRight && spIns);

  // Step until first item enters splitter -> verify pre-midpoint input-half entry (splitterRouted=false, progress<0.5)
  let sawPreMidpoint = false;
  for (let i = 0; i < 60; i++) {
    spEngine.step(0.05);
    for (const bi of splitter.beltItems) {
      if (bi.item === 'copper_plate' && bi.splitterRouted === false && bi.progress < 0.5) {
        sawPreMidpoint = true;
      }
    }
  }
  assert.equal(sawPreMidpoint, true, 'Inserter drop onto splitter must enter pre-midpoint (input half, splitterRouted=false)');
  assert.equal(outLeft.beltItems.length, 0, 'Filtered copper_plate dropped on splitter left tile must NOT bypass filter onto left output');
  assert.ok(outRight.beltItems.length > 0, 'Filtered copper_plate dropped on splitter left tile must route cleanly to right filtered output');
});

test('PR 2 (FFF-442): Inserter spoilage priority (spoiled_first vs freshest_first), 8-way diagonal Flamethrower Turret & H/V flip rules', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  engine.placeMachine('substation', 0, -4, 0);
  engine.placeMachine('solar_panel', 4, -4, 0);

  // 1. Inserter spoilage priority on a belt carrying two yuzu_melon items with different spoilage01
  const beltSpoil = engine.placeMachine('transport_belt', 0, 0, 1).machine!;
  beltSpoil.beltItems.push(
    { item: 'yuzu_melon', progress: 0.4, lane: 0, spoilage01: 0.9 },
    { item: 'yuzu_melon', progress: 0.6, lane: 1, spoilage01: 0.15 }
  );
  const insSpoiled = engine.placeMachine('fast_inserter', 0, 1, 2).machine!;
  const dstSpoiled = engine.placeMachine('wooden_chest', 0, 2, 0).machine!;
  assert.equal(engine.setInserterConfigAt(0, 1, { spoilPriority: 'spoiled_first', stackLimit: 1 }), true);
  assert.equal(insSpoiled.inserterSpoilPriority, 'spoiled_first');

  // Mirror setup for freshest_first
  const beltFresh = engine.placeMachine('transport_belt', 4, 0, 1).machine!;
  beltFresh.beltItems.push(
    { item: 'yuzu_melon', progress: 0.4, lane: 0, spoilage01: 0.15 },
    { item: 'yuzu_melon', progress: 0.6, lane: 1, spoilage01: 0.9 }
  );
  const insFresh = engine.placeMachine('fast_inserter', 4, 1, 2).machine!;
  const dstFresh = engine.placeMachine('wooden_chest', 4, 2, 0).machine!;
  assert.equal(engine.setInserterConfigAt(4, 1, { spoilPriority: 'freshest_first', stackLimit: 1 }), true);

  let pickedSpoiledVal: number | undefined;
  let pickedFreshVal: number | undefined;
  for (let i = 0; i < 20; i++) {
    engine.step(0.05);
    if (pickedSpoiledVal === undefined && insSpoiled.holdingItem === 'yuzu_melon') {
      pickedSpoiledVal = insSpoiled.holdingSpoilage01;
    }
    if (pickedFreshVal === undefined && insFresh.holdingItem === 'yuzu_melon') {
      pickedFreshVal = insFresh.holdingSpoilage01;
    }
  }
  assert.ok(dstSpoiled && dstFresh);
  assert.ok(
    pickedSpoiledVal !== undefined && Math.abs(pickedSpoiledVal - 0.15) < 0.005,
    `spoiled_first inserter must pick lowest freshness (~0.15) first and preserve holdingSpoilage01 (got ${pickedSpoiledVal})`
  );
  assert.ok(
    pickedFreshVal !== undefined && Math.abs(pickedFreshVal - 0.9) < 0.005,
    `freshest_first inserter must pick highest freshness (~0.9) first and preserve holdingSpoilage01 (got ${pickedFreshVal})`
  );

  // 2. 8-way diagonal Flamethrower Turret rotation, footprint switching (2x3 <-> 3x3), firing cone & save/load
  const ft = engine.placeMachine('flamethrower_turret', 10, 10, 0).machine!;
  assert.equal(ft.turretDir8, 0);
  assert.deepEqual(engine.getMachineFootprint(ft), { width: 2, height: 3 });
  assert.notEqual(engine.rotateMachineAt(10, 10, false), null);
  assert.equal(ft.turretDir8, 1, 'Single CW rotate must advance flamethrower_turret from N(0) to NE(1)');
  assert.deepEqual(engine.getMachineFootprint(ft), { width: 3, height: 3 }, 'Diagonal flamethrower_turret uses 3x3 footprint');
  // Rotate through all 8 orientations back to 0
  for (let step = 2; step <= 8; step++) {
    assert.notEqual(engine.rotateMachineAt(10, 10, false), null);
    assert.equal(ft.turretDir8, step & 7);
  }
  // Leave at SE (3) and verify save/load persistence for both turretDir8 and inserterSpoilPriority
  engine.rotateMachineAt(10, 10, false); // 1
  engine.rotateMachineAt(10, 10, false); // 2
  engine.rotateMachineAt(10, 10, false); // 3 (SE)
  assert.equal(ft.turretDir8, 3);

  // 3. H/V flip rules on non-flippable train_stop/rail_signal vs fluid-active assembling_machine_2
  const stop = engine.placeMachine('train_stop', 18, 2, 0).machine!;
  const sig = engine.placeMachine('rail_signal', 18, 6, 0).machine!;
  const am2Dry = engine.placeMachine('assembling_machine_2', 18, 10, 0, 'iron_gear_wheel').machine!;
  const am2Fluid = engine.placeMachine('assembling_machine_2', 18, 14, 0, 'electric_engine_unit').machine!;
  assert.ok(stop && sig && am2Dry && am2Fluid);
  assert.equal(engine.flipMachineAt(18, 2, 'horizontal'), null, 'train_stop must remain non-flippable');
  assert.equal(engine.flipMachineAt(18, 6, 'vertical'), null, 'rail_signal must remain non-flippable');
  assert.equal(engine.flipMachineAt(18, 10, 'vertical'), null, 'assembling_machine_2 without fluid recipe is non-flippable');
  assert.equal(engine.flipMachineAt(18, 14, 'horizontal'), null, 'North-facing assembling_machine_2 does not flip perpendicular to its fluid axis');
  assert.equal(engine.flipMachineAt(18, 14, 'vertical'), false, 'North-facing assembling_machine_2 with fluid recipe flips vertically (dir 0 -> 2, flipped=false)');
  assert.equal(am2Fluid.dir, 2);

  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(restored.getMachineAt(0, 1)?.inserterSpoilPriority, 'spoiled_first');
  assert.equal(restored.getMachineAt(4, 1)?.inserterSpoilPriority, 'freshest_first');
  assert.equal(restored.getMachineAt(10, 10)?.turretDir8, 3);
  assert.deepEqual(restored.getMachineFootprint(restored.getMachineAt(10, 10)!), { width: 3, height: 3 });
});

test('Belt side-loading places items at exact physical incoming lane progress without backward teleport or sideways jump, and tunnels lane-filter by hood half', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // East-going junction belt at (5, 0) with backed-up belt ahead at (6, 0)
  assert.equal(engine.placeMachine('transport_belt', 5, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 6, 0, 1).ok, true);
  // Top feeder (North -> South, dir=2) into Left side (lane 0) of (5, 0)
  assert.equal(engine.placeMachine('transport_belt', 5, -1, 2).ok, true);
  // Bottom feeder (South -> North, dir=0) into Right side (lane 1) of (5, 0)
  assert.equal(engine.placeMachine('transport_belt', 5, 1, 0).ok, true);

  const junction = engine.getMachineAt(5, 0)!;
  const topFeeder = engine.getMachineAt(5, -1)!;
  const bottomFeeder = engine.getMachineAt(5, 1)!;

  // 1. Downstream-only lane on bottom feeder (lane 1 = East/downstream half -> ~0.696):
  //    must enter near ~0.696, NOT jump sideways to 0.45 or backwards to 0.125!
  bottomFeeder.beltItems.push({ item: 'iron_gear_wheel', lane: 1, progress: 0.875 });
  engine.step(0.02);
  const enteredGear = junction.beltItems.find((b) => b.item === 'iron_gear_wheel');
  assert.ok(enteredGear, 'Downstream-lane gear must side-load onto junction belt');
  assert.equal(enteredGear.lane, 1, 'South side-feeder must feed right lane (1)');
  assert.ok(
    enteredGear.progress >= 0.65 && enteredGear.progress <= 0.78,
    `Downstream-lane side-load must align near 0.696, got ${enteredGear.progress}`
  );

  // 2. Upstream-only lane on top feeder (lane 1 = West/upstream half -> ~0.304):
  //    must enter near ~0.304, NOT jump forwards to 0.45!
  topFeeder.beltItems.push({ item: 'copper_plate', lane: 1, progress: 0.875 });
  engine.step(0.02);
  const enteredCopper = junction.beltItems.find((b) => b.item === 'copper_plate');
  assert.ok(enteredCopper, 'Upstream-lane copper plate must side-load onto junction belt');
  assert.equal(enteredCopper.lane, 0, 'North side-feeder must feed left lane (0)');
  assert.ok(
    enteredCopper.progress >= 0.28 && enteredCopper.progress <= 0.36,
    `Upstream-lane side-load must align near 0.304, got ${enteredCopper.progress}`
  );

  // 3. Backed-up junction belt: downstream-only feeder must NEVER teleport gears behind 0.54,
  //    and both-lane copper feeder must NEVER teleport plates backwards to 0.125!
  const aheadBelt = engine.getMachineAt(6, 0)!;
  aheadBelt.beltItems.push(
    { item: 'copper_plate', lane: 0, progress: 0.875 },
    { item: 'copper_plate', lane: 0, progress: 0.625 },
    { item: 'copper_plate', lane: 0, progress: 0.375 },
    { item: 'copper_plate', lane: 0, progress: 0.125 },
    { item: 'iron_gear_wheel', lane: 1, progress: 0.875 },
    { item: 'iron_gear_wheel', lane: 1, progress: 0.625 },
    { item: 'iron_gear_wheel', lane: 1, progress: 0.375 },
    { item: 'iron_gear_wheel', lane: 1, progress: 0.125 }
  );
  for (let tick = 0; tick < 30; tick++) {
    if (bottomFeeder.beltItems.filter((b) => b.lane === 1).length < 2) {
      bottomFeeder.beltItems.push({ item: 'iron_gear_wheel', lane: 1, progress: 0.875 });
    }
    if (topFeeder.beltItems.filter((b) => b.lane === 0).length < 2) {
      topFeeder.beltItems.push({ item: 'copper_plate', lane: 0, progress: 0.875 });
    }
    if (topFeeder.beltItems.filter((b) => b.lane === 1).length < 2) {
      topFeeder.beltItems.push({ item: 'copper_plate', lane: 1, progress: 0.875 });
    }
    engine.step(0.05);
  }
  const lane1MinProg = Math.min(...junction.beltItems.filter((b) => b.lane === 1).map((b) => b.progress));
  const lane0MinProg = Math.min(...junction.beltItems.filter((b) => b.lane === 0).map((b) => b.progress));
  assert.ok(
    lane1MinProg >= 0.54,
    `Downstream-only gear side-load must stay on downstream half (>= 0.54), got min progress ${lane1MinProg}`
  );
  assert.ok(
    lane0MinProg >= 0.22,
    `Both-lane copper side-load must never teleport behind upstream lane to 0.125 (>= 0.22), got min progress ${lane0MinProg}`
  );

  // 4. Side-loading onto underground belts places items cleanly on the exposed open belt half:
  //    Entrance lands on rear open half (~0.304 < 0.5); Exit lands on front open half (~0.696 > 0.5).
  assert.equal(engine.placeMachine('underground_belt', 12, 0, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 15, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 12, 1, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 15, 1, 0).ok, true);
  const tunIn = engine.getMachineAt(12, 0)!;
  const tunOut = engine.getMachineAt(15, 0)!;
  const inFeeder = engine.getMachineAt(12, 1)!;
  const outFeeder = engine.getMachineAt(15, 1)!;
  inFeeder.beltItems.push({ item: 'iron_ore', lane: 0, progress: 0.875 });
  outFeeder.beltItems.push({ item: 'copper_ore', lane: 1, progress: 0.875 });
  engine.step(0.02);
  assert.ok(
    tunIn.beltItems.some((b) => b.item === 'iron_ore' && b.progress >= 0.22 && b.progress < 0.5),
    'Entrance underground open half accepts side-load onto rear open belt half (~0.304)'
  );
  assert.ok(
    tunOut.beltItems.some((b) => b.item === 'copper_ore' && b.progress > 0.54 && b.progress <= 0.875),
    'Exit underground open half accepts side-load onto front open belt half (~0.696)'
  );
});

test('Smart belt/underground/splitter placement previews, backtrack-safe drag, exact maxSpan pairing, and 3D ghost/rotate arrows', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // 1. Smart belt auto-direction continues inline from existing belt even when selectedDir is perpendicular
  assert.equal(engine.placeMachine('transport_belt', 4, 4, 1).ok, true);
  engine.selectedDir = 0;
  const beltPreview = engine.resolveSmartPlacementPreview('transport_belt', 5, 4);
  assert.equal(beltPreview.dir, 1, 'Belt preview directly ahead of East belt auto-aligns East');

  // 2. Smart belt drag resists 1-tile accidental backtrack jitter without flipping freshly laid belts backwards
  const dragSession = engine.createSmartBeltDragSession('transport_belt', 4, 8, true);
  engine.stepSmartBeltDrag(dragSession, 8, 8);
  assert.equal(engine.getMachineAt(7, 8)?.dir, 1);
  assert.equal(engine.getMachineAt(8, 8)?.dir, 1);
  // Accidental 1-tile backtrack onto (7, 8) during same forward drag must NOT reverse (7, 8) or (8, 8) to West!
  engine.stepSmartBeltDrag(dragSession, 7, 8);
  assert.equal(engine.getMachineAt(7, 8)?.dir, 1, '1-tile backtrack must not reverse freshly placed belt');
  assert.equal(engine.getMachineAt(8, 8)?.dir, 1, '1-tile backtrack must not reverse tip belt');

  // 3. Smart underground belt drag strictly respects maxSpan=5 so dragged & chained hoods ALWAYS pair!
  const ugSess = engine.createSmartUndergroundBeltDragSession('underground_belt', 4, 12, false)!;
  engine.stepSmartUndergroundBeltDrag(ugSess, 9, 12); // dist=5 (maxSpan)
  const ugEntry = engine.getMachineAt(4, 12)!;
  const ugExit = engine.getMachineAt(9, 12)!;
  assert.equal(ugEntry?.type, 'tunnel');
  assert.equal(ugExit?.type, 'tunnel');
  assert.equal(engine.getTunnelRole(ugEntry), 'input');
  assert.equal(engine.getTunnelRole(ugExit), 'output');
  assert.equal(engine.getTunnelPartner(ugEntry)?.id, ugExit.id, 'Dragged max-span underground pair must connect cleanly');

  // Dragging to dist=6 chains cleanly to a second pair starting at (10, 12) instead of creating an unpaired dist=6 gap!
  engine.stepSmartUndergroundBeltDrag(ugSess, 12, 12);
  assert.equal(engine.getTunnelPartner(ugEntry)?.id, ugExit.id, 'First pair remains connected after chaining');
  assert.equal(engine.getMachineAt(10, 12)?.type, 'tunnel', 'Chained second entry starts at exit+1');
  assert.equal(engine.getMachineAt(12, 12)?.type, 'tunnel', 'Chained second exit lands at cursor');
  assert.equal(
    engine.getTunnelPartner(engine.getMachineAt(10, 12)!)?.id,
    engine.getMachineAt(12, 12)!.id,
    'Chained second pair connects cleanly'
  );

  // 4. Underground belt preview auto-detects unpaired upstream entrance within maxSpan and previews as 'output' with partner
  assert.equal(engine.placeMachine('underground_belt', 4, 16, 1).ok, true);
  engine.selectedDir = 0; // Perpendicular cursor
  const ugAutoExit = engine.resolveSmartPlacementPreview('underground_belt', 8, 16);
  assert.equal(ugAutoExit.dir, 1, 'Underground preview aligns East to pair with unpaired upstream entrance');
  assert.equal(ugAutoExit.tunnelRole, 'output', 'Underground preview switches to output hood role');
  assert.equal(ugAutoExit.tunnelPartner?.gx, 4, 'Underground preview reports paired partner for link bar');

  // 5. Intelligent splitter placement: straddles 2 parallel belts from bottom belt AND shifts around solid obstacle
  assert.equal(engine.placeMachine('transport_belt', 4, 20, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 4, 21, 1).ok, true);
  engine.selectedDir = 0;
  const spDual = engine.resolveSmartPlacementPreview('splitter', 4, 21);
  assert.equal(spDual.dir, 1, 'Splitter auto-aligns East over parallel East belts');
  assert.equal(spDual.anchorGx, 4);
  assert.equal(spDual.anchorGz, 20, 'Hovering bottom belt shifts anchor up to straddle BOTH belts');

  assert.equal(engine.placeMachine('transport_belt', 10, 20, 1).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', 10, 21, 0).ok, true);
  const spShift = engine.resolveSmartPlacementPreview('splitter', 10, 20);
  assert.equal(spShift.dir, 1);
  assert.equal(spShift.anchorGz, 19, 'Splitter auto-shifts North around adjacent chest obstacle');

  // 6. 3D renderer displays transparent hover ghost, twin splitter arrows, tunnel link bar, and active rotation arrows
  const renderer = new Capytorio3DRenderer();
  try {
    // Splitter hover shows twin high-contrast arrows
    engine.selectedTool = 'splitter';
    engine.hoveredGx = 4;
    engine.hoveredGz = 21;
    renderer.sync(engine, capytorioGridToWorldX(4), capytorioGridToWorldZ(21), 0.016, 1.0, true, 22);
    const rAny = renderer as unknown as {
      ghostArrowMesh: THREE.Group;
      ghostArrowSecondary: THREE.Group;
      inspectArrowGroup: THREE.Group;
      tunnelLinkBarMesh: THREE.Mesh;
      ghostPoolByType: Map<string, THREE.Group[]>;
    };
    assert.equal(rAny.ghostArrowMesh.visible, true, 'Splitter ghost shows primary arrow');
    assert.equal(rAny.ghostArrowSecondary.visible, true, 'Splitter ghost shows secondary lane arrow');
    assert.ok(
      Array.from(rAny.ghostPoolByType.values()).some((pool) => pool.some((g) => g.visible)),
      'Single-item hover must render transparent 3D ghost model'
    );

    // Underground hover paired with upstream entrance shows tunnel link bar
    engine.selectedTool = 'underground_belt';
    engine.hoveredGx = 8;
    engine.hoveredGz = 16;
    renderer.sync(engine, capytorioGridToWorldX(8), capytorioGridToWorldZ(16), 0.016, 1.1, true, 22);
    assert.equal(rAny.tunnelLinkBarMesh.visible, true, 'Paired underground ghost displays tunnel link bar');

    // Multi-tile 3x3 assembling_machine_1 hover ghost applies resolveMachineVisualScale (not miniature 1x1x1)
    engine.selectedTool = 'assembling_machine_1';
    engine.selectedFlipped = false;
    engine.hoveredGx = 14;
    engine.hoveredGz = 14;
    renderer.sync(engine, capytorioGridToWorldX(14), capytorioGridToWorldZ(14), 0.016, 1.15, true, 22);
    const visibleAssemblerGhost = Array.from(rAny.ghostPoolByType.values())
      .flat()
      .find((g) => g.visible);
    assert.ok(visibleAssemblerGhost, 'Multi-tile hover must show 3D ghost');
    assert.ok(
      visibleAssemblerGhost.scale.x > 1.5 && visibleAssemblerGhost.scale.z > 1.5,
      `3x3 assembling_machine_1 hover ghost must use visual scale > 1.5 (got ${visibleAssemblerGhost.scale.x}, ${visibleAssemblerGhost.scale.z})`
    );

    // Flipped burner_mining_drill hover ghost uses syncAsymmetricBuildingFlip without double-inverting scale.x
    engine.selectedTool = 'burner_mining_drill';
    engine.selectedFlipped = true;
    engine.hoveredGx = 14;
    engine.hoveredGz = 10;
    renderer.sync(engine, capytorioGridToWorldX(14), capytorioGridToWorldZ(10), 0.016, 1.16, true, 22);
    const visibleDrillGhost = Array.from(rAny.ghostPoolByType.values())
      .flat()
      .find((g) => g.visible);
    assert.ok(visibleDrillGhost && visibleDrillGhost.scale.x > 0, 'Flipped burner_mining_drill hover ghost must not double-invert scale.x');
    engine.selectedFlipped = false;

    // Regular pipe hover ghost stays world-aligned (rotation.y=0) and enables neighbor pipeGhostArms
    assert.equal(engine.placeMachine('pipe', 14, 6, 0).ok, true);
    engine.selectedTool = 'pipe';
    engine.selectedDir = 1;
    engine.hoveredGx = 15;
    engine.hoveredGz = 6;
    renderer.sync(engine, capytorioGridToWorldX(15), capytorioGridToWorldZ(6), 0.016, 1.17, true, 22);
    const visiblePipeGhost = Array.from(rAny.ghostPoolByType.values())
      .flat()
      .find((g) => g.visible);
    assert.ok(visiblePipeGhost, 'Pipe hover must render 3D ghost');
    assert.equal(visiblePipeGhost.rotation.y, 0, 'Pipe hover ghost must keep world-cardinal rotation.y = 0');
    const pipeArms = visiblePipeGhost.userData.pipeGhostArms as THREE.Mesh[] | undefined;
    assert.ok(pipeArms && pipeArms[3].visible === true, 'Pipe hover ghost must enable West arm connecting to pipe at (14, 6)');

    // Rotating an existing belt activates high-contrast rotation arrow overlay immediately
    engine.selectedTool = 'mine';
    engine.hoveredGx = 0;
    engine.hoveredGz = 0;
    assert.notEqual(engine.rotateMachineAt(4, 4), null);
    renderer.sync(engine, capytorioGridToWorldX(4), capytorioGridToWorldZ(4), 0.016, 1.2, true, 22);
    assert.equal(rAny.inspectArrowGroup.visible, true, 'Rotating existing belt highlights high-contrast orientation arrow');
  } finally {
    renderer.dispose();
  }
});

test('Side-loading items glide smoothly and continuously across belt/tunnel seams with exact feeder spacing and smooth splitter cross-over', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Helper to evaluate rendered world-space (x, z, yaw) of a belt item using the exact renderer math
  const evalWorldPose = (
    m: NonNullable<ReturnType<CapytorioFactoryEngine['getMachineAt']>>,
    bItem: NonNullable<ReturnType<CapytorioFactoryEngine['getMachineAt']>>['beltItems'][number]
  ): { x: number; z: number; yaw: number } => {
    const pose: [number, number, number] = [0, 0, 0];
    const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
    const curve = m.type === 'belt' ? getBeltCurveShape(engine.occupancyGrid, m) : 'straight';
    evalBeltItemLocalPose(curve, lane, bItem.progress, pose);
    applyBeltItemSideGlideToPose(bItem, pose);
    const fwdDx = DIR_DX[m.dir];
    const fwdDz = DIR_DZ[m.dir];
    const rightDx = -fwdDz;
    const rightDz = fwdDx;
    const wx = capytorioGridToWorldX(m.gx);
    const wz = capytorioGridToWorldZ(m.gz);
    return {
      x: wx + rightDx * pose[0] - fwdDx * pose[1],
      z: wz + rightDz * pose[0] - fwdDz * pose[1],
      yaw: -m.dir * (Math.PI * 0.5) + pose[2],
    };
  };

  // 1. East-going main belt (4,0)->(5,0)->(6,0) with left-side feeder (5,-1, dir=2) & right-side feeder (5,1, dir=0)
  assert.equal(engine.placeMachine('transport_belt', 4, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 5, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 6, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 5, -1, 2).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 5, 1, 0).ok, true);

  const junction = engine.getMachineAt(5, 0)!;
  const downstream = engine.getMachineAt(6, 0)!;
  const topFeeder = engine.getMachineAt(5, -1)!;
  const bottomFeeder = engine.getMachineAt(5, 1)!;

  // Place a gear on bottomFeeder downstream lane (1) and a copper plate on topFeeder upstream lane (1)
  bottomFeeder.beltItems.push({ item: 'iron_gear_wheel', lane: 1, progress: 0.72 });
  topFeeder.beltItems.push({ item: 'copper_plate', lane: 1, progress: 0.72 });

  const findItem = (id: 'iron_gear_wheel' | 'copper_plate') => {
    for (const tile of [topFeeder, bottomFeeder, junction, downstream]) {
      const bi = tile.beltItems.find((b) => b.item === id);
      if (bi) return { tile, bi };
    }
    return null;
  };

  let prevGear = evalWorldPose(bottomFeeder, bottomFeeder.beltItems[0]);
  let prevCopper = evalWorldPose(topFeeder, topFeeder.beltItems[0]);
  let maxGearStepM = 0;
  let maxCopperStepM = 0;
  let maxGearYawStep = 0;
  let sawGearGliding = false;
  let sawCopperGliding = false;
  let gearMergedOnJunction = false;
  let copperMergedOnJunction = false;

  const dt = 0.02;
  for (let tick = 0; tick < 80; tick++) {
    engine.step(dt);
    const gNow = findItem('iron_gear_wheel');
    const cNow = findItem('copper_plate');
    assert.ok(gNow && cNow, `Items must never disappear during glide (tick ${tick})`);

    const gPose = evalWorldPose(gNow.tile, gNow.bi);
    const cPose = evalWorldPose(cNow.tile, cNow.bi);
    const gDist = Math.hypot(gPose.x - prevGear.x, gPose.z - prevGear.z);
    const cDist = Math.hypot(cPose.x - prevCopper.x, cPose.z - prevCopper.z);
    if (gDist > maxGearStepM) maxGearStepM = gDist;
    if (cDist > maxCopperStepM) maxCopperStepM = cDist;

    let yawDelta = Math.abs(gPose.yaw - prevGear.yaw);
    if (yawDelta > Math.PI) yawDelta = Math.abs(yawDelta - Math.PI * 2);
    if (yawDelta > maxGearYawStep) maxGearYawStep = yawDelta;

    if (gNow.tile === junction && gNow.bi.sideGlideX !== undefined) {
      sawGearGliding = true;
      assert.ok(gNow.bi.sideGlideX > 0, 'Right-side feeder glide must approach from +X local');
    } else if (
      (gNow.tile === junction || gNow.tile === downstream) &&
      gNow.bi.sideGlideX === undefined &&
      sawGearGliding
    ) {
      gearMergedOnJunction = true;
    }

    if (cNow.tile === junction && cNow.bi.sideGlideX !== undefined) {
      sawCopperGliding = true;
      assert.ok(cNow.bi.sideGlideX < 0, 'Left-side feeder glide must approach from -X local');
    } else if (
      (cNow.tile === junction || cNow.tile === downstream) &&
      cNow.bi.sideGlideX === undefined &&
      sawCopperGliding
    ) {
      copperMergedOnJunction = true;
    }

    prevGear = gPose;
    prevCopper = cPose;
  }

  assert.equal(sawGearGliding, true, 'Right-side item must actively glide across the seam');
  assert.equal(sawCopperGliding, true, 'Left-side item must actively glide across the seam');
  assert.equal(gearMergedOnJunction, true, 'Right-side item must complete smooth merge onto main belt');
  assert.equal(copperMergedOnJunction, true, 'Left-side item must complete smooth merge onto main belt');
  assert.ok(
    maxGearStepM <= 0.18,
    `Right-side item must never teleport across seam (max step ${maxGearStepM.toFixed(4)}m <= 0.18m)`
  );
  assert.ok(
    maxCopperStepM <= 0.18,
    `Left-side item must never teleport across seam (max step ${maxCopperStepM.toFixed(4)}m <= 0.18m)`
  );
  assert.ok(
    maxGearYawStep < 0.35,
    `Item orientation must rotate smoothly across merge without a 90° snap (max yaw step ${maxGearYawStep.toFixed(3)} rad)`
  );

  // 2. Bumper-to-bumper train on side feeder: trailing item stays >= 0.60m behind lead gliding item
  junction.beltItems.length = 0;
  downstream.beltItems.length = 0;
  topFeeder.beltItems.length = 0;
  bottomFeeder.beltItems.length = 0;
  bottomFeeder.beltItems.push(
    { item: 'iron_plate', lane: 1, progress: 0.875 },
    { item: 'steel_plate', lane: 1, progress: 0.625 }
  );
  let minPairDistM = Infinity;
  let sawLeadOnJunctionTrailOnFeeder = false;
  for (let tick = 0; tick < 45; tick++) {
    engine.step(0.02);
    let leadPose: { x: number; z: number } | null = null;
    let trailPose: { x: number; z: number } | null = null;
    let leadOnJunc = false;
    let trailOnFeed = false;
    for (const tile of [bottomFeeder, junction, downstream]) {
      for (const bi of tile.beltItems) {
        if (bi.item === 'iron_plate') {
          leadPose = evalWorldPose(tile, bi);
          leadOnJunc = tile === junction;
        } else if (bi.item === 'steel_plate') {
          trailPose = evalWorldPose(tile, bi);
          trailOnFeed = tile === bottomFeeder;
        }
      }
    }
    assert.ok(leadPose && trailPose, `Both train items must remain present (tick ${tick})`);
    if (leadOnJunc && trailOnFeed) sawLeadOnJunctionTrailOnFeeder = true;
    const dist = Math.hypot(leadPose.x - trailPose.x, leadPose.z - trailPose.z);
    if (dist < minPairDistM) minPairDistM = dist;
  }
  assert.equal(sawLeadOnJunctionTrailOnFeeder, true, 'Lead item transfers onto junction while trailing item follows on feeder');
  assert.ok(
    minPairDistM >= CAPYTORIO_BELT_ITEM_SPACING_M - 0.03,
    `Trailing feeder item must maintain bumper-to-bumper spacing without overlapping gliding lead (min dist ${minPairDistM.toFixed(3)}m)`
  );

  // 3. Backed-up main belt flush-pack: sideGlideZ prevents any longitudinal snap on transfer
  junction.beltItems.length = 0;
  downstream.beltItems.length = 0;
  bottomFeeder.beltItems.length = 0;
  downstream.beltItems.push(
    { item: 'coal', lane: 1, progress: 0.875 },
    { item: 'coal', lane: 1, progress: 0.625 },
    { item: 'coal', lane: 1, progress: 0.375 },
    { item: 'coal', lane: 1, progress: 0.125 }
  );
  junction.beltItems.push({ item: 'coal', lane: 1, progress: 0.875 });
  bottomFeeder.beltItems.push({ item: 'stone', lane: 1, progress: 0.875 });
  const beforeFlushPose = evalWorldPose(bottomFeeder, bottomFeeder.beltItems[0]);
  engine.step(0.02);
  const flushedStone = junction.beltItems.find((b) => b.item === 'stone');
  assert.ok(flushedStone, 'Backed-up junction must accept flush-packed side-load item');
  assert.ok(
    flushedStone.sideGlideX !== undefined && flushedStone.sideGlideZ !== undefined,
    'Flush-packed side-load must record both sideGlideX and sideGlideZ for zero-snap entry'
  );
  const afterFlushPose = evalWorldPose(junction, flushedStone);
  const flushStepM = Math.hypot(afterFlushPose.x - beforeFlushPose.x, afterFlushPose.z - beforeFlushPose.z);
  assert.ok(
    flushStepM <= 0.16,
    `Backed-up flush-pack side-load must stay position-continuous on transfer (got ${flushStepM.toFixed(4)}m)`
  );

  // Transient glide fields must not leak into serialized saves
  const serialized = engine.serialize();
  const serializedJson = JSON.stringify(serialized);
  assert.equal(serializedJson.includes('sideGlideX'), false, 'Transient sideGlideX must not be serialized');
  assert.equal(serializedJson.includes('sideGlideZ'), false, 'Transient sideGlideZ must not be serialized');
  const restored = new CapytorioFactoryEngine(serialized);
  const restoredStone = restored.getMachineAt(5, 0)?.beltItems.find((bi) => bi.item === 'stone');
  assert.ok(restoredStone, 'Flushed stone must survive serialize/hydrate round-trip');
  assert.equal(restoredStone.sideGlideX, undefined, 'Restored item must not carry stale sideGlideX');

  // Step until backed-up stone finishes gliding cleanly into its flush-packed slot
  for (let tick = 0; tick < 40; tick++) {
    engine.step(0.02);
  }
  assert.equal(flushedStone.sideGlideX, undefined, 'Backed-up stone must complete lateral glide');
  assert.equal(flushedStone.sideGlideZ, undefined, 'Backed-up stone must complete longitudinal settle');

  // 4. Underground tunnel side-loading glides smoothly into open mouth
  assert.equal(engine.placeMachine('underground_belt', 12, 0, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 15, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 12, 1, 0).ok, true);
  const tunIn = engine.getMachineAt(12, 0)!;
  const tunFeeder = engine.getMachineAt(12, 1)!;
  tunFeeder.beltItems.push({ item: 'iron_ore', lane: 0, progress: 0.875 });
  const preTunPose = evalWorldPose(tunFeeder, tunFeeder.beltItems[0]);
  engine.step(0.02);
  const tunOre = tunIn.beltItems.find((b) => b.item === 'iron_ore');
  assert.ok(tunOre && tunOre.sideGlideX !== undefined && tunOre.sideGlideX > 0, 'Tunnel side-load must initialize smooth sideGlideX');
  const postTunPose = evalWorldPose(tunIn, tunOre);
  const tunStepM = Math.hypot(postTunPose.x - preTunPose.x, postTunPose.z - preTunPose.z);
  assert.ok(tunStepM <= 0.16, `Tunnel side-load transfer must stay position-continuous (got ${tunStepM.toFixed(4)}m)`);

  // 5. Splitter internal cross-over sets transient splitterPrevSide for smooth lateral glide inside sorting hood
  assert.equal(engine.placeMachine('splitter', 18, 0, 0).ok, true); // North-facing splitter: left=(18,0), right=(19,0)
  assert.equal(engine.placeMachine('transport_belt', 18, -1, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 19, -1, 0).ok, true);
  const splitter = engine.getMachineAt(18, 0)!;
  splitter.splitterToggle = 1; // Force first routed item to right side (1)
  splitter.beltItems.push({
    item: 'copper_ore',
    lane: 0,
    progress: 0.48,
    splitterSide: 0,
    splitterRouted: false,
  });
  engine.step(0.02);
  const crossedOre = splitter.beltItems.find((b) => b.item === 'copper_ore');
  assert.ok(crossedOre, 'Item must remain inside splitter right after midpoint routing');
  assert.equal(crossedOre.splitterSide, 1, 'Splitter routes item to right output half');
  assert.equal(crossedOre.splitterPrevSide, 0, 'Cross-over must record transient splitterPrevSide=0 for smooth lateral interpolation');
  for (let tick = 0; tick < 15; tick++) {
    engine.step(0.02);
  }
  assert.equal(crossedOre.splitterPrevSide, undefined, 'splitterPrevSide must clear once item clears sorting hood (>= 0.64)');

  // 6. Sustained single-lane side-load throughput parity vs straight 1-lane baseline
  //    (downstream-only, upstream-only, and both-lanes 2-to-1 merge must all match full belt speed)
  const measureSteadyThroughput = (mode: 'straight' | 'side_down' | 'side_up' | 'side_both'): number => {
    const e = new CapytorioFactoryEngine();
    e.resetToBlankStarterField();
    e.freeBuildMode = true;
    // Main East belt (4,0)->(5,0)->(6,0)->(7,0)
    assert.equal(e.placeMachine('transport_belt', 4, 0, 1).ok, true);
    assert.equal(e.placeMachine('transport_belt', 5, 0, 1).ok, true);
    assert.equal(e.placeMachine('transport_belt', 6, 0, 1).ok, true);
    assert.equal(e.placeMachine('transport_belt', 7, 0, 1).ok, true);
    const mainFeed = e.getMachineAt(4, 0)!;
    const drainTile = e.getMachineAt(7, 0)!;
    let sideFeed: NonNullable<ReturnType<CapytorioFactoryEngine['getMachineAt']>> | null = null;
    if (mode !== 'straight') {
      assert.equal(e.placeMachine('transport_belt', 5, 1, 0).ok, true);
      assert.equal(e.placeMachine('transport_belt', 5, 2, 0).ok, true);
      sideFeed = e.getMachineAt(5, 2)!;
    }

    const tryFeedLane = (
      belt: NonNullable<ReturnType<CapytorioFactoryEngine['getMachineAt']>>,
      lane: 0 | 1
    ) => {
      let minP = Infinity;
      let count = 0;
      for (const bi of belt.beltItems) {
        if ((bi.lane ?? 0) === lane) {
          count++;
          if (bi.progress < minP) minP = bi.progress;
        }
      }
      if (count < 4 && minP >= 0.25) {
        belt.beltItems.push({ item: 'iron_plate', lane, progress: 0.02 });
      }
    };

    let counted = 0;
    const dtStep = 0.02;
    const warmupTicks = 100; // 2.0s
    const measureTicks = 300; // 6.0s
    for (let tick = 0; tick < warmupTicks + measureTicks; tick++) {
      if (mode === 'straight') {
        tryFeedLane(mainFeed, 1);
      } else if (mode === 'side_down') {
        tryFeedLane(sideFeed!, 1);
      } else if (mode === 'side_up') {
        tryFeedLane(sideFeed!, 0);
      } else {
        tryFeedLane(sideFeed!, 0);
        tryFeedLane(sideFeed!, 1);
      }
      e.step(dtStep);
      // Drain items reaching end of (7,0)
      for (let i = drainTile.beltItems.length - 1; i >= 0; i--) {
        if (drainTile.beltItems[i].progress >= 0.85) {
          drainTile.beltItems.splice(i, 1);
          if (tick >= warmupTicks) counted++;
        }
      }
    }
    return counted / (measureTicks * dtStep);
  };

  const straightRate = measureSteadyThroughput('straight');
  const sideDownRate = measureSteadyThroughput('side_down');
  const sideUpRate = measureSteadyThroughput('side_up');
  const sideBothRate = measureSteadyThroughput('side_both');
  assert.ok(
    sideDownRate >= straightRate * 0.94,
    `Downstream side-load throughput (${sideDownRate.toFixed(2)}/s) must match straight 1-lane (${straightRate.toFixed(2)}/s)`
  );
  assert.ok(
    sideUpRate >= straightRate * 0.94,
    `Upstream side-load throughput (${sideUpRate.toFixed(2)}/s) must match straight 1-lane (${straightRate.toFixed(2)}/s)`
  );
  assert.ok(
    sideBothRate >= straightRate * 0.94,
    `2-to-1 side-merge throughput (${sideBothRate.toFixed(2)}/s) must saturate 1 full lane (${straightRate.toFixed(2)}/s)`
  );

  // 7. Rotating ([R]) or flipping ([H]/[V]) a belt mid-glide clears stale transient glide fields,
  //    and Undo never restores stale sideGlideX / sideGlideTick
  assert.equal(engine.placeMachine('transport_belt', 21, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 22, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 22, 1, 0).ok, true);
  const rotJunc = engine.getMachineAt(22, 0)!;
  const rotFeeder = engine.getMachineAt(22, 1)!;
  rotFeeder.beltItems.push({ item: 'iron_gear_wheel', lane: 1, progress: 0.875 });
  engine.step(0.02);
  const midGlideGear = rotJunc.beltItems.find((b) => b.item === 'iron_gear_wheel');
  assert.ok(midGlideGear && midGlideGear.sideGlideX !== undefined, 'Gear must enter mid-glide');
  assert.notEqual(engine.rotateMachineAt(22, 0), null, 'Rotating junction belt mid-glide must succeed');
  assert.equal(midGlideGear.sideGlideX, undefined, 'rotateMachineAt must clear stale sideGlideX');
  assert.equal(midGlideGear.sideGlideFromLane, undefined, 'rotateMachineAt must clear stale sideGlideFromLane');
  assert.equal(engine.undoLastAction().ok, true, 'Undoing rotation must succeed');
  const undoneJunction = engine.getMachineAt(22, 0)!;
  const undoneGear = undoneJunction.beltItems.find((b) => b.item === 'iron_gear_wheel');
  assert.ok(undoneGear, 'Undone junction preserves item');
  assert.equal(undoneGear.sideGlideX, undefined, 'Undo snapshot must never restore stale sideGlideX');
  assert.equal(undoneGear.sideGlideTick, undefined, 'Undo snapshot must never restore stale sideGlideTick');
});





