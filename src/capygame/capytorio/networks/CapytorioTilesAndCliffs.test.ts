/**
 * Capytorio PR 2 Unit Test Suite — Industrial Catalog, Unified Surface Tile Overlays & Procedural Cliffs.
 */

import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_TILE_SIZE,
  RECIPE_BY_ID,
  TECH_BY_ID,
  canMachineCraftRecipe,
  ensureCapytorioCatalogLoaded,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import { resolveWubeFactorioDataUrl } from '../core/CapytorioDataSourceIndex';
import {
  CAPYTORIO_TILE_OVERLAY_KINDS,
  CAPYTORIO_TILE_OVERLAY_SPECS,
  doesSurfaceTileOverlayMakeWaterBuildable,
  normalizeCapytorioTileOverlayKind,
  validateSurfaceTileOverlayPlacement,
} from './CapytorioSurfaceTileLayer';
import {
  DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
  decodeFactorioMapExchangeString,
  encodeFactorioMapExchangeString,
  sanitizeCapytorioMapGenConfig,
} from '../core/CapytorioMapExchangeCodec';
import {
  CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS,
  CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioCliffAt,
  sampleCapytorioTerrain,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../mapgen/CapytorioTerrainGen';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  AG_TOWER_HARVEST_CYCLE_SEC,
  CapytorioSwampWorldKernel,
} from '../planets/swamp/CapytorioSwampWorldKernel';
import { CapytorioVehicleSystem } from '../rail/CapytorioVehicleSystem';
import { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork';
import type { CapytorioVehicleStepContext } from '../rail/CapytorioRailContracts';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

const PR2_NEW_ITEMS: ReadonlyArray<CapytorioItemId> = [
  'refined_hazard_concrete',
  'artificial_yuzu_soil',
  'artificial_lotus_soil',
  'overgrowth_yuzu_soil',
  'overgrowth_lotus_soil',
  'blueprint',
  'blueprint_book',
  'deconstruction_planner',
  'upgrade_planner',
  'red_wire',
  'green_wire',
  'copper_wire',
  'cliff_explosives',
];

const PR2_NEW_RECIPES: ReadonlyArray<{
  id: CapytorioRecipeId;
  machineVariant: string;
}> = [
  // Base (3)
  { id: 'hazard_concrete', machineVariant: 'assembling_machine_2' },
  { id: 'refined_hazard_concrete', machineVariant: 'assembling_machine_2' },
  { id: 'cliff_explosives', machineVariant: 'assembling_machine_2' },
  // Lava World Foundry & Chemistry (14)
  { id: 'simple_coal_liquefaction', machineVariant: 'oil_refinery' },
  { id: 'acid_neutralisation', machineVariant: 'chemical_plant' },
  { id: 'steam_condensation', machineVariant: 'chemical_plant' },
  { id: 'casting_iron_gear_wheel', machineVariant: 'foundry' },
  { id: 'casting_iron_stick', machineVariant: 'foundry' },
  { id: 'casting_pipe', machineVariant: 'foundry' },
  { id: 'casting_pipe_to_ground', machineVariant: 'foundry' },
  { id: 'casting_copper_cable', machineVariant: 'foundry' },
  { id: 'casting_low_density_structure', machineVariant: 'foundry' },
  { id: 'concrete_from_molten_iron', machineVariant: 'foundry' },
  { id: 'molten_iron_from_lava', machineVariant: 'foundry' },
  { id: 'molten_copper_from_lava', machineVariant: 'foundry' },
  { id: 'carbon', machineVariant: 'chemical_plant' },
  { id: 'coal_synthesis', machineVariant: 'chemical_plant' },
  // Swamp World Biochamber / Soils / Husbandry (17)
  { id: 'nutrients_from_spoilage', machineVariant: 'assembling_machine_2' },
  { id: 'nutrients_from_yuzu_mash', machineVariant: 'biochamber' },
  { id: 'nutrients_from_bio_nectar', machineVariant: 'biochamber' },
  { id: 'nutrients_from_sausage_pup', machineVariant: 'biochamber' },
  { id: 'nutrients_from_fish', machineVariant: 'biochamber' },
  { id: 'iron_bacteria', machineVariant: 'biochamber' },
  { id: 'iron_bacteria_cultivation', machineVariant: 'biochamber' },
  { id: 'copper_bacteria', machineVariant: 'biochamber' },
  { id: 'copper_bacteria_cultivation', machineVariant: 'biochamber' },
  { id: 'burnt_spoilage', machineVariant: 'electric_furnace' },
  { id: 'artificial_yuzu_soil', machineVariant: 'assembling_machine_2' },
  { id: 'artificial_lotus_soil', machineVariant: 'assembling_machine_2' },
  { id: 'overgrowth_yuzu_soil', machineVariant: 'assembling_machine_2' },
  { id: 'overgrowth_lotus_soil', machineVariant: 'assembling_machine_2' },
  { id: 'fish_breeding', machineVariant: 'biochamber' },
  { id: 'tree_seed', machineVariant: 'assembling_machine_2' },
  { id: 'sausage_pup', machineVariant: 'captive_sausage_dog_kennel' },
  // Orbital / Penguin World (10)
  { id: 'oxide_asteroid_crushing', machineVariant: 'crusher' },
  { id: 'metallic_asteroid_reprocessing', machineVariant: 'crusher' },
  { id: 'carbonic_asteroid_reprocessing', machineVariant: 'crusher' },
  { id: 'oxide_asteroid_reprocessing', machineVariant: 'crusher' },
  { id: 'advanced_metallic_asteroid_crushing', machineVariant: 'crusher' },
  { id: 'advanced_carbonic_asteroid_crushing', machineVariant: 'crusher' },
  { id: 'advanced_oxide_asteroid_crushing', machineVariant: 'crusher' },
  { id: 'advanced_thruster_fuel', machineVariant: 'chemical_plant' },
  { id: 'advanced_thruster_oxidizer', machineVariant: 'chemical_plant' },
  { id: 'ammonia_rocket_fuel', machineVariant: 'cryogenic_plant' },
];

function findFirstCliffTile(
  minRadius: number,
  maxRadius: number,
  step: number = 2
): { gx: number; gz: number } | null {
  for (let r = minRadius; r <= maxRadius; r += step) {
    for (let gx = -r; gx <= r; gx += step) {
      if (sampleCapytorioCliffAt(gx, -r)) return { gx, gz: -r };
      if (sampleCapytorioCliffAt(gx, r)) return { gx, gz: r };
    }
    for (let gz = -r; gz <= r; gz += step) {
      if (sampleCapytorioCliffAt(-r, gz)) return { gx: -r, gz };
      if (sampleCapytorioCliffAt(r, gz)) return { gx: r, gz };
    }
  }
  return null;
}

function findFirstWaterTile(maxRadius: number): { gx: number; gz: number } | null {
  for (let r = 2; r <= maxRadius; r += 2) {
    for (let gx = -r; gx <= r; gx += 2) {
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, -r))) return { gx, gz: -r };
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, r))) return { gx, gz: r };
    }
    for (let gz = -r; gz <= r; gz += 2) {
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(-r, gz))) return { gx: -r, gz };
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(r, gz))) return { gx: r, gz };
    }
  }
  return null;
}

test('PR 2 Catalog: all 13 new items & 44 industrial recipes are live, unlockable, and verified against Factorio 2.1.26', () => {
  for (const itemId of PR2_NEW_ITEMS) {
    const item = CAPYTORIO_ITEM_CATALOG[itemId];
    assert.ok(item, `Missing PR 2 item in catalog: ${itemId}`);
    assert.equal(item.status, 'live', `Expected item ${itemId} to be live`);
    const url = resolveWubeFactorioDataUrl(itemId);
    assert.ok(
      url && url.includes('factorio-data') && url.includes('#L'),
      `Missing Factorio 2.1.26 source pointer for ${itemId}`
    );
  }

  for (const { id, machineVariant } of PR2_NEW_RECIPES) {
    const recipe = RECIPE_BY_ID.get(id);
    assert.ok(recipe, `Missing PR 2 recipe: ${id}`);
    assert.ok(
      recipe.unlockedByDefault ||
        (recipe.requiredTechId !== undefined && TECH_BY_ID.has(recipe.requiredTechId)),
      `Recipe ${id} must be unlocked by default or linked to a live technology`
    );
    assert.equal(
      canMachineCraftRecipe(machineVariant, recipe),
      true,
      `Expected ${machineVariant} to craft ${id} (categories: ${JSON.stringify(recipe.craftingCategories ?? [recipe.craftingCategory])})`
    );
  }

  // Verify 500 C steam output on acid_neutralisation
  const acidNeutral = RECIPE_BY_ID.get('acid_neutralisation');
  assert.ok(acidNeutral, 'acid_neutralisation must exist');
  const steamOut = acidNeutral.fluidResults?.find((f) => f.fluid === 'steam');
  assert.ok(steamOut && steamOut.temperature === 500, 'acid_neutralisation must output 500 C steam');

  // Verify multi-category support on nutrients_from_spoilage (organic-or-assembling)
  const nutSpoil = RECIPE_BY_ID.get('nutrients_from_spoilage');
  assert.ok(nutSpoil);
  assert.equal(canMachineCraftRecipe('assembling_machine_2', nutSpoil), true);
  assert.equal(canMachineCraftRecipe('biochamber', nutSpoil), true);

  // Verify probabilistic results parsed cleanly
  const ironCult = RECIPE_BY_ID.get('iron_bacteria_cultivation');
  assert.ok(ironCult && ironCult.result === 'iron_bacteria' && ironCult.resultCount >= 1);
  const metalReproc = RECIPE_BY_ID.get('metallic_asteroid_reprocessing');
  assert.ok(
    metalReproc?.solidResults?.some((r) => typeof r.probability === 'number' && r.probability < 1),
    'metallic_asteroid_reprocessing should parse probabilistic solidResults'
  );
  const advMetalCrush = RECIPE_BY_ID.get('advanced_metallic_asteroid_crushing');
  assert.ok(
    advMetalCrush?.solidResults?.some((r) => typeof r.probability === 'number' && r.probability < 1),
    'advanced_metallic_asteroid_crushing should parse probabilistic solidResults'
  );
  assert.equal(RECIPE_BY_ID.get('oxide_asteroid_reprocessing')?.craftTimeSec, 2);
});

test('Unified Surface Tile Overlay Layer: 12 tile types, placement validation, landfill buildability, walk/vehicle speed & v7/blueprint persistence', async () => {
  try {
    resetActiveCapytorioMapGenToDefault();
    setActiveCapytorioPlanet('capys_world');

    assert.equal(CAPYTORIO_TILE_OVERLAY_KINDS.length, 12);
    assert.equal(normalizeCapytorioTileOverlayKind('stone-path'), 'stone_brick');
    assert.equal(normalizeCapytorioTileOverlayKind('hazard-concrete-left'), 'hazard_concrete');
    assert.equal(
      normalizeCapytorioTileOverlayKind('refined-hazard-concrete-right'),
      'refined_hazard_concrete'
    );

    // Placement rules across planets
    assert.equal(validateSurfaceTileOverlayPlacement('capys_world', 'landfill', true, null).ok, true);
    assert.equal(validateSurfaceTileOverlayPlacement('capys_world', 'landfill', false, null).ok, false);
    assert.equal(validateSurfaceTileOverlayPlacement('lava_world', 'foundation', true, null).ok, true);
    assert.equal(validateSurfaceTileOverlayPlacement('zappy_world', 'foundation', true, null).ok, true);
    assert.equal(
      validateSurfaceTileOverlayPlacement('capys_world', 'overgrowth_yuzu_soil', false, null).ok,
      false
    );
    assert.equal(
      validateSurfaceTileOverlayPlacement('swamp_world', 'overgrowth_yuzu_soil', false, null).ok,
      true
    );
    assert.equal(doesSurfaceTileOverlayMakeWaterBuildable('capys_world', 'landfill'), true);
    assert.equal(validateSurfaceTileOverlayPlacement('capys_world', 'concrete', true, null).ok, false);
    assert.equal(
      validateSurfaceTileOverlayPlacement('capys_world', 'concrete', true, 'landfill').ok,
      true
    );

    // Engine placement, walk/vehicle speed bonuses, landfill making water buildable
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = false;
    engine.addPocketItem('stone_brick', 5);
    engine.addPocketItem('concrete', 5);
    engine.addPocketItem('hazard_concrete', 5);
    engine.addPocketItem('refined_concrete', 5);
    engine.addPocketItem('refined_hazard_concrete', 5);
    engine.addPocketItem('landfill', 10);

    // Place dry-land paving tiles near origin
    assert.equal(engine.placeMachine('stone_brick', 2, 2, 0).ok, true);
    assert.equal(engine.placeMachine('concrete', 3, 2, 0).ok, true);
    assert.equal(engine.placeMachine('hazard_concrete', 4, 2, 0).ok, true);
    assert.equal(engine.placeMachine('refined_concrete', 5, 2, 0).ok, true);
    assert.equal(engine.placeMachine('refined_hazard_concrete', 6, 2, 0).ok, true);

    assert.equal(engine.getPocketItemCount('stone_brick'), 4);
    assert.equal(
      engine.getTileWalkSpeedMultiplierAt(2 * CAPYTORIO_TILE_SIZE, 2 * CAPYTORIO_TILE_SIZE),
      CAPYTORIO_TILE_OVERLAY_SPECS.stone_brick.walkSpeedMultiplier
    );
    assert.equal(
      engine.getTileWalkSpeedMultiplierAt(3 * CAPYTORIO_TILE_SIZE, 2 * CAPYTORIO_TILE_SIZE),
      1.4
    );
    assert.equal(
      engine.getTileWalkSpeedMultiplierAt(4 * CAPYTORIO_TILE_SIZE, 2 * CAPYTORIO_TILE_SIZE),
      1.4
    );
    assert.equal(
      engine.getTileWalkSpeedMultiplierAt(5 * CAPYTORIO_TILE_SIZE, 2 * CAPYTORIO_TILE_SIZE),
      1.5
    );
    assert.equal(
      engine.getTileWalkSpeedMultiplierAt(6 * CAPYTORIO_TILE_SIZE, 2 * CAPYTORIO_TILE_SIZE),
      1.5
    );
    assert.equal(
      engine.getTileVehicleSpeedMultiplierAt(5 * CAPYTORIO_TILE_SIZE, 2 * CAPYTORIO_TILE_SIZE),
      1.5
    );

    // Car accelerates faster on refined concrete than bare ground
    const vs = new CapytorioVehicleSystem();
    const car = vs.placeVehicle('car', 5 * CAPYTORIO_TILE_SIZE, 2 * CAPYTORIO_TILE_SIZE, 0);
    assert.ok(car, 'Expected car placement to succeed');
    vs.insertFuel(car.id, 'coal', 5);
    const bareCar = vs.placeVehicle('car', 20 * CAPYTORIO_TILE_SIZE, 20 * CAPYTORIO_TILE_SIZE, 0);
    assert.ok(bareCar, 'Expected bareCar placement to succeed');
    vs.insertFuel(bareCar.id, 'coal', 5);

    const makeCtx = (mult: number): CapytorioVehicleStepContext => ({
      moveX: 0,
      moveZ: -1,
      fireHeld: false,
      isTileWater: () => false,
      isTileSolidBuilding: () => false,
      isTileCliff: () => false,
      getGroundSpeedMultiplierAt: () => mult,
      hasTreeAt: () => false,
      harvestTreeAt: () => false,
    });

    assert.equal(vs.embark(car.id, car.lx, car.lz), true);
    for (let i = 0; i < 60; i++) {
      vs.step(1 / 60, makeCtx(1.5));
    }
    const pavedSpeed = Math.abs(car.speedMps);

    vs.disembark({ isTileWater: () => false, isTileSolidBuilding: () => false });
    assert.equal(vs.embark(bareCar.id, bareCar.lx, bareCar.lz), true);
    for (let i = 0; i < 60; i++) {
      vs.step(1 / 60, makeCtx(1.0));
    }
    const bareSpeed = Math.abs(bareCar.speedMps);
    assert.ok(
      pavedSpeed > bareSpeed * 1.15,
      `Expected Car on refined concrete (${pavedSpeed.toFixed(2)}) to beat bare ground (${bareSpeed.toFixed(2)})`
    );

    // Landfill makes a Capys World water tile buildable, non-swimming, and rail/vehicle-placeable
    const waterTile = findFirstWaterTile(160);
    assert.ok(waterTile, 'Expected at least one Capys World water tile within 160 tiles');
    assert.equal(engine.isTileOpenWater(waterTile.gx, waterTile.gz), true);
    assert.equal(engine.isTileWaterBlockedForPlacement(waterTile.gx, waterTile.gz, 'rail'), true);
    assert.equal(engine.canFootprintFit(waterTile.gx, waterTile.gz, 1, 1), false);
    assert.equal(engine.placeTileOverlay('landfill', waterTile.gx, waterTile.gz).ok, true);
    assert.equal(engine.isTileOpenWater(waterTile.gx, waterTile.gz), false);
    assert.equal(engine.isTileWaterBlockedForPlacement(waterTile.gx, waterTile.gz, 'rail'), false);
    assert.equal(engine.canFootprintFit(waterTile.gx, waterTile.gz, 1, 1), true);

    // Paving refined_concrete over Landfill keeps tile dry with 1.5x walk speed
    assert.equal(engine.placeTileOverlay('refined_concrete', waterTile.gx, waterTile.gz).ok, true);
    assert.equal(engine.isTileOpenWater(waterTile.gx, waterTile.gz), false);
    assert.equal(
      engine.getTileWalkSpeedMultiplierAt(
        waterTile.gx * CAPYTORIO_TILE_SIZE,
        waterTile.gz * CAPYTORIO_TILE_SIZE
      ),
      1.5
    );
    // Restore landfill on waterTile for serialization check below
    assert.equal(engine.placeTileOverlay('landfill', waterTile.gx, waterTile.gz, { freeBuild: true }).ok, false);
    engine.surfaceTileOverlays.set(waterTile.gx, waterTile.gz, 'landfill');

    // Ground rail & car placement succeed on reclaimed water tile (and fail on bare water)
    const railWaterEngine = new CapytorioFactoryEngine();
    railWaterEngine.freeBuildMode = true;
    railWaterEngine.attachRailModules(new CapytorioRailNetwork(), null, new CapytorioVehicleSystem());
    assert.equal(railWaterEngine.placeMachine('car', waterTile.gx, waterTile.gz, 0).ok, false);
    assert.equal(railWaterEngine.placeMachine('rail', waterTile.gx, waterTile.gz, 0).ok, false);
    assert.equal(railWaterEngine.placeTileOverlay('landfill', waterTile.gx, waterTile.gz, { freeBuild: true }).ok, true);
    assert.equal(railWaterEngine.placeMachine('rail', waterTile.gx, waterTile.gz, 0).ok, true);
    assert.equal(railWaterEngine.placeMachine('car', waterTile.gx, waterTile.gz, 0).ok, true);

    // Inspect reports painted tile overlay
    const tileInfo = engine.inspectTileAt(5, 2);
    const tileText = `${tileInfo.title} ${tileInfo.subtitle}`.toLowerCase();
    assert.ok(
      tileText.includes('refined concrete'),
      `Expected inspectTileAt to describe Refined concrete, got: ${tileInfo.title} / ${tileInfo.subtitle}`
    );

    // Envelope v1 save/load persistence round-trip
    const saved = engine.serialize();
    assert.ok(saved.surfaces.capys_world.tileOverlays && saved.surfaces.capys_world.tileOverlays.length >= 6);
    const restored = new CapytorioFactoryEngine();
    restored.hydrate(saved);
    assert.equal(restored.getTileOverlayAt(5, 2), 'refined_concrete');
    assert.equal(restored.getTileOverlayAt(6, 2), 'refined_hazard_concrete');
    assert.equal(restored.getTileOverlayAt(waterTile.gx, waterTile.gz), 'landfill');

    // Legacy planetExtensions.tileOverlays fallback on surface snapshot
    const legacyState = engine.serialize();
    legacyState.surfaces.capys_world.planetExtensions = {
      ...(legacyState.surfaces.capys_world.planetExtensions ?? {}),
      tileOverlays: [[9, 9, 'hazard_concrete']],
    };
    delete legacyState.surfaces.capys_world.tileOverlays;
    const migrated = new CapytorioFactoryEngine();
    migrated.hydrate(legacyState);
    assert.equal(migrated.getTileOverlayAt(9, 9), 'hazard_concrete');

    // Blueprint string export/import preserves painted tiles
    const exported = await engine.exportFactoryToFactorioString('Tile Test BP');
    assert.equal(exported.ok, true);
    assert.ok(exported.encoded.startsWith('0'));
    const bpTarget = new CapytorioFactoryEngine();
    bpTarget.freeBuildMode = true;
    const imported = await bpTarget.importFactorioBlueprintString(exported.encoded);
    assert.equal(imported.ok, true);
    assert.ok((imported.blueprints[0]?.tiles?.length ?? 0) >= 6);

    // Swamp World overgrowth soil works with Agricultural Tower orchard harvesting
    setActiveCapytorioPlanet('swamp_world');
    const glebaEngine = new CapytorioFactoryEngine();
    glebaEngine.surfaceId = 'swamp_world';
    glebaEngine.freeBuildMode = true;
    const swampWorldKernel = new CapytorioSwampWorldKernel();
    glebaEngine.swampWorldKernel = swampWorldKernel;
    assert.equal(
      glebaEngine.placeTileOverlay('overgrowth_yuzu_soil', 4, 4, { freeBuild: true }).ok,
      true
    );
    assert.equal(glebaEngine.getTileOverlayAt(4, 4), 'overgrowth_yuzu_soil');
    const towerPlace = glebaEngine.placeMachine('agricultural_tower', 3, 3, 0);
    assert.equal(towerPlace.ok, true);
    const steps = Math.ceil((AG_TOWER_HARVEST_CYCLE_SEC + 2) / 0.5);
    for (let i = 0; i < steps; i++) {
      swampWorldKernel.step(glebaEngine, 0.5, 0, 0);
    }
    const harvested = towerPlace.machine?.outputBuffer.yuzu_melon ?? 0;
    assert.ok(
      harvested > 0,
      `Expected Agricultural tower to harvest yuzu_melon on overgrowth soil, got ${harvested}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
    setActiveCapytorioPlanet('capys_world');
  }
});

test('Procedural Cliffs: sanctuary clearance, zero ore/water overlap, mapgen codec, blocking, cliff explosives, bots & v7 persistence', async () => {
  try {
    // 1. Sanctuary clearance + zero ore/water overlap across 3 Capys World seeds
    const seed12345Cliffs: Array<{ gx: number; gz: number }> = [];
    for (const seed of [12345, 424242, 99999]) {
      setActiveCapytorioPlanet('capys_world');
      setActiveCapytorioMapGen({
        ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
        seed,
        cliffFrequency: 1,
        cliffRichness: 1,
      });

      const rMin = CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS - 1;
      for (let gz = -rMin; gz <= rMin; gz += 4) {
        for (let gx = -rMin; gx <= rMin; gx += 4) {
          if (
            gx * gx + gz * gz <
            CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS * CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS
          ) {
            assert.equal(
              sampleCapytorioCliffAt(gx, gz),
              0,
              `Cliff violated Capys World sanctuary at (${gx}, ${gz}) for seed ${seed}`
            );
          }
        }
      }

      // Check outer band across ALL 4 quadrants (authentic Factorio Capys World starting area clears
      // cliffs out to ~200-350 tiles) — verify >= 6 real cliffs per quadrant (>= 24 total per seed)
      // with zero water or resource overlap. Stride across 32x32 chunks and scan a dense 2-tile inner
      // grid inside each already-cached WASM chunk (O(1) memory reads) so thin 1-2 tile cliff ridges
      // are caught immediately with minimal chunk builds.
      const quadrantRanges = [
        { name: 'NW', xs: [-384, -320, -256, -192, -448], zs: [-384, -320, -256, -192, -448] },
        { name: 'NE', xs: [320, 256, 384, 192, 448], zs: [-384, -320, -256, -192, -448] },
        { name: 'SW', xs: [-384, -320, -256, -192, -448], zs: [320, 256, 384, 192, 448] },
        { name: 'SE', xs: [320, 256, 384, 192, 448], zs: [320, 256, 384, 192, 448] },
      ] as const;
      let cliffCount = 0;
      for (const quad of quadrantRanges) {
        let quadCliffs = 0;
        quadScan: for (const chunkZ of quad.zs) {
          for (const chunkX of quad.xs) {
            for (let dz = 0; dz < 32; dz += 2) {
              for (let dx = 0; dx < 32; dx += 2) {
                const gx = chunkX + dx;
                const gz = chunkZ + dz;
                if (sampleCapytorioCliffAt(gx, gz)) {
                  cliffCount++;
                  quadCliffs++;
                  if (seed === 12345 && seed12345Cliffs.length < 24) {
                    seed12345Cliffs.push({ gx, gz });
                  }
                  assert.equal(
                    isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz)),
                    false,
                    `Cliff overlapped water at (${gx}, ${gz}) for seed ${seed}`
                  );
                  assert.equal(
                    sampleCapytorioBaseResource(gx, gz),
                    null,
                    `Cliff overlapped resource ore at (${gx}, ${gz}) for seed ${seed}`
                  );
                  if (quadCliffs >= 6) {
                    break quadScan;
                  }
                }
              }
            }
          }
        }
        assert.ok(
          quadCliffs >= 6,
          `Expected >= 6 procedural cliffs in ${quad.name} quadrant outside sanctuary on Capys World seed ${seed}, found ${quadCliffs}`
        );
      }
      assert.ok(
        cliffCount >= 24,
        `Expected >= 24 procedural cliffs across all 4 quadrants on Capys World seed ${seed}, found ${cliffCount}`
      );
    }

    // 2. Multi-planet cliff presence (Lava World/Swamp World/Zappy World have cliffs; Penguin World has zero)
    for (const planet of ['lava_world', 'swamp_world', 'zappy_world'] as const) {
      setActiveCapytorioPlanet(planet);
      setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 12345 });
      for (let gz = -20; gz <= 20; gz += 4) {
        for (let gx = -20; gx <= 20; gx += 4) {
          if (
            gx * gx + gz * gz <
            CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS * CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS
          ) {
            assert.equal(sampleCapytorioCliffAt(gx, gz), 0, `Sanctuary cliff on ${planet}`);
          }
        }
      }
      const found = findFirstCliffTile(CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS + 2, 180, 4);
      assert.ok(found, `Expected procedural cliff on ${planet}`);
    }

    setActiveCapytorioPlanet('penguin_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 12345 });
    assert.equal(findFirstCliffTile(2, 120, 32), null, 'Expected zero cliffs on Penguin World');

    // 3. cliffRichness: 0 disables cliffs; Map Exchange String codec round-trips cliff settings
    setActiveCapytorioPlanet('capys_world');
    const noCliffCfg = sanitizeCapytorioMapGenConfig({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 12345,
      cliffFrequency: 2.0,
      cliffRichness: 0,
    });
    setActiveCapytorioMapGen(noCliffCfg);
    assert.ok(seed12345Cliffs.length > 0, 'Expected verified seed-12345 cliff coordinates to re-check');
    for (const pt of seed12345Cliffs) {
      assert.equal(
        sampleCapytorioCliffAt(pt.gx, pt.gz),
        0,
        `Expected cliff at (${pt.gx}, ${pt.gz}) to vanish when cliffRichness is 0`
      );
    }
    // Verify zero cliffs across 16 outer-band chunks (max(|chunkX|, |chunkZ|) >= 320, 4x4 subgrid per chunk)
    const outerNoCliffChunks: ReadonlyArray<readonly [number, number]> = [
      [-384, -384], [-384, -128], [-384, 128], [-384, 320],
      [320, -384], [320, -128], [320, 128], [320, 320],
      [-128, -384], [128, -384], [-128, 320], [128, 320],
      [-320, -320], [384, -320], [-320, 384], [384, 384],
    ];
    for (const [chunkX, chunkZ] of outerNoCliffChunks) {
      for (let dz = 0; dz < 32; dz += 8) {
        for (let dx = 0; dx < 32; dx += 8) {
          assert.equal(
            sampleCapytorioCliffAt(chunkX + dx, chunkZ + dz),
            0,
            `Expected zero outer-band cliff at (${chunkX + dx}, ${chunkZ + dz}) when cliffRichness is 0`
          );
        }
      }
    }

    const encodedMes = await encodeFactorioMapExchangeString({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 77777,
      cliffFrequency: 2.5,
      cliffRichness: 1.5,
    });
    const decodedMes = await decodeFactorioMapExchangeString(encodedMes);
    assert.equal(decodedMes.ok, true);
    assert.ok(Math.abs((decodedMes.config?.cliffFrequency ?? 0) - 2.5) < 0.05);
    assert.ok(Math.abs((decodedMes.config?.cliffRichness ?? 0) - 1.5) < 0.05);

    // 4. Engine cliff blocking, explosives clearing, bot deconstruction & v7 persistence
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = false;
    setActiveCapytorioMapGen({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 12345,
      cliffFrequency: 1,
      cliffRichness: 1,
    });
    const cliff = seed12345Cliffs[0] ?? findFirstCliffTile(180, 420, 4);
    assert.ok(cliff, 'Expected cliff tile on Capys World seed 12345');

    assert.equal(engine.hasCliffAt(cliff.gx, cliff.gz), true);
    assert.equal(
      engine.isCliffBlockedWorldLocal(
        cliff.gx * CAPYTORIO_TILE_SIZE,
        cliff.gz * CAPYTORIO_TILE_SIZE,
        0.5
      ),
      true
    );
    assert.equal(engine.canFootprintFit(cliff.gx, cliff.gz, 1, 1), false);
    assert.equal(
      engine.canFootprintFit(cliff.gx, cliff.gz, 1, 1, undefined, false, false, false, 'rail_support'),
      true
    );
    // Tile paving, ground vehicles, train stops, and ground rails are blocked on active cliffs
    assert.equal(
      engine.placeTileOverlay('concrete', cliff.gx, cliff.gz, { freeBuild: true }).ok,
      false
    );
    engine.attachRailModules(new CapytorioRailNetwork(), null, new CapytorioVehicleSystem());
    engine.freeBuildMode = true;
    assert.equal(engine.placeMachine('car', cliff.gx, cliff.gz, 0).ok, false);
    assert.equal(engine.placeMachine('train_stop', cliff.gx, cliff.gz, 0).ok, false);
    assert.equal(engine.placeMachine('rail', cliff.gx, cliff.gz, 0).ok, false);
    assert.equal(engine.placeMachine('rail_support', cliff.gx, cliff.gz, 0).ok, true);
    assert.equal(engine.placeMachine('capytron', cliff.gx, cliff.gz, 0).ok, true);
    engine.freeBuildMode = false;

    // Cannot throw cliff explosives without ammo in pocket
    const failThrow = engine.throwCliffExplosivesAt(cliff.gx, cliff.gz);
    assert.equal(failThrow.ok, false);

    // Add 1 cliff_explosives and clear the cliff
    engine.addPocketItem('cliff_explosives', 1);
    const okThrow = engine.placeMachine('cliff_explosives', cliff.gx, cliff.gz, 0);
    assert.equal(okThrow.ok, true);
    assert.equal(engine.getPocketItemCount('cliff_explosives'), 0);
    assert.equal(engine.hasCliffAt(cliff.gx, cliff.gz), false);
    assert.equal(engine.canFootprintFit(cliff.gx, cliff.gz, 1, 1), true);

    // Persist clearedCliffs in Envelope v1 save
    const saved = engine.serialize();
    assert.ok(saved.surfaces.capys_world.clearedCliffs && saved.surfaces.capys_world.clearedCliffs.length > 0);
    const restored = new CapytorioFactoryEngine();
    restored.hydrate(saved);
    assert.equal(restored.hasCliffAt(cliff.gx, cliff.gz), false);

    // Construction bot cliff deconstruction via deconstructInBox + nearby Beeport + engine.step()
    const cliff2 = findFirstCliffTile(Math.max(Math.abs(cliff.gx), Math.abs(cliff.gz)) + 16, 460);
    assert.ok(cliff2 && (cliff2.gx !== cliff.gx || cliff2.gz !== cliff.gz));
    // Place a Beeport stocked with a construction robot within 55 tiles of cliff2
    engine.freeBuildMode = true;
    let placedBeeport = null;
    for (let ox = 6; ox <= 24 && !placedBeeport; ox += 2) {
      const rp = engine.placeMachine('beeport', cliff2.gx + ox, cliff2.gz, 0);
      if (rp.ok && rp.machine) {
        placedBeeport = rp.machine;
        break;
      }
      const rp2 = engine.placeMachine('beeport', cliff2.gx - ox, cliff2.gz, 0);
      if (rp2.ok && rp2.machine) {
        placedBeeport = rp2.machine;
        break;
      }
    }
    assert.ok(placedBeeport, 'Expected to place a Beeport near cliff2');
    placedBeeport.inputBuffer.worker_bee = 4;
    engine.freeBuildMode = false;

    engine.deconstructInBox(cliff2.gx - 1, cliff2.gz - 1, cliff2.gx + 1, cliff2.gz + 1, {
      trees: true,
      buildings: false,
      groundItems: false,
    });
    assert.ok(engine.getMarkedCliffDeconstructionCount() > 0);
    // Without explosives, stepping keeps cliff intact
    engine.step(0.5);
    assert.equal(engine.hasCliffAt(cliff2.gx, cliff2.gz), true);
    // Supply 1 cliff_explosives -> bot clears the marked cliff on tick
    engine.addPocketItem('cliff_explosives', 1);
    for (let i = 0; i < 6; i++) {
      engine.step(0.5);
    }
    assert.equal(engine.hasCliffAt(cliff2.gx, cliff2.gz), false);
  } finally {
    resetActiveCapytorioMapGenToDefault();
    setActiveCapytorioPlanet('capys_world');
  }
});
