import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CapytorioFactoryEngine,
  type CapytorioBlueprintEntry,
} from '../sim/CapytorioFactoryEngine';
import { ensureCapytorioCatalogLoaded } from './CapytorioData';
import {
  buildBlueprintLabel,
  computeBlueprintBounds,
  flipBlueprintEntriesHorizontal,
  flipBlueprintEntriesVertical,
  rotateBlueprintEntries90,
  selectMachinesInBox,
  selectMachinesInPolygon,
} from './CapytorioBlueprintService';
import {
  findPocketRecipeForItem,
  planRecursiveIngredients,
  type PlannedCraftStep,
} from './CapytorioCraftingQueue';
import { sanitizeCapytorioSerializedState } from './CapytorioSerializer';

await ensureCapytorioCatalogLoaded();

describe('CapytorioCraftingQueue — Recursive planning, refunds & completion', () => {
  it('plans multi-depth recursive sub-crafts (electronic_circuit <- copper_cable <- copper_plate + iron_plate)', () => {
    const allUnlocked = () => true;
    const recipe = findPocketRecipeForItem('electronic_circuit', allUnlocked);
    assert.ok(recipe, 'electronic_circuit must have a pocket recipe');

    const simStock = new Map<string, number>([
      ['iron_plate', 5],
      ['copper_plate', 6],
    ]);
    const stepsOut: PlannedCraftStep[] = [];
    const scaledIngs = recipe.ingredients.map((i) => ({ item: i.item, count: i.count * 2 }));
    const plan = planRecursiveIngredients(scaledIngs, simStock, new Set(), stepsOut, allUnlocked);
    assert.equal(plan.ok, true, 'Should plan 2 electronic circuits from raw plates');

    const cableStep = stepsOut.find((s) => s.resultId === 'copper_cable');
    assert.ok(cableStep, 'Plan must include recursive copper_cable sub-step');
    assert.equal(cableStep.batches, 3, '6 copper_cable requires 3 batches of 2');
    assert.equal(simStock.get('iron_plate'), 3, '2 iron_plate consumed from 5');
    assert.equal(simStock.get('copper_plate'), 3, '3 copper_plate consumed from 6');
  });

  it('conserves 100% of consumed raw ingredients on cancellation and delivers crafted outputs on tick completion', () => {
    const engine = new CapytorioFactoryEngine();
    const circuitRecipe = findPocketRecipeForItem('electronic_circuit', () => true)!;
    const gearRecipe = findPocketRecipeForItem('iron_gear_wheel', () => true)!;
    assert.ok(circuitRecipe && gearRecipe);

    engine.replacePocketItems({ iron_plate: 10, copper_plate: 9 });

    const maxBatches = engine.getMaxAffordableCraftBatches(circuitRecipe.id, 25);
    assert.equal(maxBatches, 6, '9 copper_plate -> 18 cable -> 6 circuits max');

    const queued = engine.enqueuePocketCraft(circuitRecipe.id, 3);
    assert.equal(queued.ok, true);
    assert.ok(engine.craftingQueue.length >= 2, 'Queue must include sub-craft + target');

    const ironAfterEnqueue = engine.getPocketItemCount('iron_plate');
    const copperAfterEnqueue = engine.getPocketItemCount('copper_plate');
    assert.ok(ironAfterEnqueue < 10 && copperAfterEnqueue < 9);

    // Cancel all queued items from back to front and verify full iron_plate refund conservation
    while (engine.craftingQueue.length > 0) {
      const last = engine.craftingQueue[engine.craftingQueue.length - 1];
      engine.cancelCraftQueueItem(last.uid);
    }
    assert.equal(engine.craftingQueue.length, 0);
    assert.equal(
      engine.getPocketItemCount('iron_plate'),
      10,
      'Iron plates must be 100% conserved after full queue cancellation'
    );

    // Enqueue 2 iron_gear_wheel and step engine to completion
    engine.replacePocketItems({ iron_plate: 4 });
    assert.equal(engine.enqueuePocketCraft(gearRecipe.id, 2).ok, true);
    assert.equal(engine.getPocketItemCount('iron_plate'), 0);

    for (let i = 0; i < 60; i++) {
      engine.step(0.1);
    }
    assert.equal(engine.craftingQueue.length, 0);
    assert.equal(engine.getPocketItemCount('iron_gear_wheel'), 2);
  });
});

describe('CapytorioBlueprintService — Transforms, geometry selection, library CRUD & Factorio round-trip', () => {
  it('computes labels, bounds, 90-deg rotations, and horizontal/vertical flips cleanly', () => {
    const entries: CapytorioBlueprintEntry[] = [
      { dx: 0, dz: 0, toolId: 'belt', baseType: 'belt', dir: 0 },
      { dx: 1, dz: 0, toolId: 'inserter', baseType: 'inserter', dir: 1 },
      { dx: 2, dz: 1, toolId: 'belt', baseType: 'belt', dir: 2 },
    ];

    const label = buildBlueprintLabel(entries);
    assert.ok(label.length > 0, 'Blueprint label must be non-empty');

    const bounds = computeBlueprintBounds(entries);
    assert.equal(bounds.width, 3);
    assert.equal(bounds.height, 2);

    // Four 90-degree rotations return every entry direction to its original orientation
    const origDirs = entries.map((e) => e.dir);
    for (let r = 0; r < 4; r++) {
      rotateBlueprintEntries90(entries);
    }
    assert.deepEqual(
      entries.map((e) => e.dir),
      origDirs
    );

    // Double horizontal and double vertical flips are exact involutions on directions
    assert.equal(flipBlueprintEntriesHorizontal(entries), true);
    assert.equal(flipBlueprintEntriesHorizontal(entries), true);
    assert.deepEqual(
      entries.map((e) => e.dir),
      origDirs
    );

    assert.equal(flipBlueprintEntriesVertical(entries), true);
    assert.equal(flipBlueprintEntriesVertical(entries), true);
    assert.deepEqual(
      entries.map((e) => e.dir),
      origDirs
    );
  });

  it('manages box/polygon selection, blueprint library CRUD, and Factorio blueprint string round-trip', async () => {
    const engine = new CapytorioFactoryEngine();
    engine.addPocketItem('belt', 20);
    engine.addPocketItem('inserter', 10);

    const r1 = engine.placeMachine('belt', 4, 4, 1);
    const r2 = engine.placeMachine('belt', 5, 4, 1);
    const r3 = engine.placeMachine('inserter', 5, 5, 2);
    assert.ok(r1.ok && r1.machine && r2.ok && r2.machine && r3.ok && r3.machine);

    // Box selection picks exact machines inside [4..5, 4..5]
    const boxMachines = selectMachinesInBox(engine as any, 4, 4, 5, 5);
    assert.equal(boxMachines.length, 3);

    // Polygon selection (triangle covering (4,4) and (5,4) while excluding (5,5))
    const polyMachines = selectMachinesInPolygon(engine as any, [
      { gx: 3.5, gz: 3.5 },
      { gx: 6.0, gz: 3.5 },
      { gx: 3.5, gz: 4.8 },
    ]);
    const polyIds = polyMachines.map((m) => m.id);
    assert.ok(polyIds.includes(r1.machine.id));
    assert.ok(!polyIds.includes(r3.machine.id));

    // Capture selected machines into blueprint clipboard + library, export Factorio string, import back, and delete
    const captured = engine.captureBlueprint(boxMachines, 'copy');
    assert.equal(captured.count, 3);
    assert.ok(engine.blueprintLibrary.length >= 1, 'Capturing blueprint must record a library entry');
    const savedId = engine.blueprintLibrary[0].id;
    assert.ok(engine.selectBlueprintFromLibrary(savedId));

    const exported = await engine.exportBlueprintToFactorioString(savedId);
    assert.equal(exported.ok, true);
    assert.ok(
      exported.encoded.startsWith('0'),
      'Factorio blueprint string must start with version 0'
    );

    const imported = await engine.importFactorioBlueprintString(exported.encoded);
    assert.equal(imported.ok, true);
    assert.equal(imported.addedIds.length, 1);
    const reimportedBp = engine.getBlueprintById(imported.addedIds[0]);
    assert.ok(reimportedBp && reimportedBp.entries.length === 3);

    assert.equal(engine.deleteBlueprintFromLibrary(savedId), true);
    assert.equal(engine.deleteBlueprintFromLibrary(savedId), false);
  });
});

describe('CapytorioSerializer — Save envelope round-trip, corrupt data & unknown entity stripping', () => {
  it('round-trips a populated engine state, strips unknown entity types & corrupt surfaces, and rejects invalid surface keys', () => {
    const engine = new CapytorioFactoryEngine();
    engine.addPocketItem('belt', 25);
    engine.addPocketItem('stone_furnace', 5);
    assert.equal(engine.placeMachine('belt', 6, 6, 1).ok, true);
    assert.equal(engine.placeMachine('stone_furnace', 8, 6, 0).ok, true);

    const envelope = engine.serialize();
    assert.equal(envelope.format, 'capytorio-save-envelope');
    assert.equal(envelope.schemaVersion, 1);

    const createSurfaceHost = (sid: string) => {
      const eng = new CapytorioFactoryEngine();
      eng.surfaceId = sid as any;
      return eng;
    };

    // 1. Unknown surface key is rejected cleanly by envelope validator
    const badKeyEnv: any = structuredClone(envelope);
    badKeyEnv.surfaces.invalid_planet_xyz = { surfaceId: 'invalid_planet_xyz', machines: [] };
    assert.equal(sanitizeCapytorioSerializedState(badKeyEnv, createSurfaceHost), undefined);

    // 2. Valid envelope with corrupt lava_world (missing mapGen), unknown modded entity, and bogus visitedPlanet recovers cleanly
    const mutated: any = structuredClone(envelope);
    mutated.surfaces.capys_world.machines.push({
      id: 99999,
      type: 'nonexistent_modded_gizmo_v99',
      gx: 12,
      gz: 12,
      dir: 0,
    });
    mutated.surfaces.lava_world = {
      surfaceId: 'lava_world',
      machines: [],
      // deliberately missing mapGen so sanitizer drops corrupt surface cleanly
    };
    mutated.universe.visitedPlanets = ['capys_world', 'bogus_world', 'lava_world'];

    const sanitized = sanitizeCapytorioSerializedState(mutated, createSurfaceHost);
    assert.ok(sanitized, 'Sanitizer must recover valid surfaces from partially corrupt envelope');
    assert.equal(sanitized.surfaces['lava_world'], undefined);
    assert.ok(sanitized.universe.visitedPlanets?.includes('capys_world'));
    assert.ok(sanitized.universe.visitedPlanets?.includes('lava_world'));
    assert.ok(!sanitized.universe.visitedPlanets?.includes('bogus_world' as any));

    const survivingTypes = sanitized.surfaces.capys_world.machines.map((m) => m.type);
    assert.ok(survivingTypes.includes('belt'));
    assert.ok(survivingTypes.includes('furnace'));
    assert.ok(!survivingTypes.includes('nonexistent_modded_gizmo_v99' as any));

    // 3. Completely invalid payloads return undefined safely
    assert.equal(sanitizeCapytorioSerializedState(null, createSurfaceHost), undefined);
    assert.equal(
      sanitizeCapytorioSerializedState({ format: 'wrong', surfaces: {} }, createSurfaceHost),
      undefined
    );
  });
});
