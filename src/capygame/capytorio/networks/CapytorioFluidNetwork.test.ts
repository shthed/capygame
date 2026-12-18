import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CAPYTORIO_FLUID_IDS,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  RECIPE_BY_ID,
  TECH_BY_ID,
  applyCapytorioLuaPackBundle,
  getCapytorioBaseFootprint,
  isCapytorioCatalogHydrated,
  isCapytorioFluidId,
  readAllCanonicalLuaPacksFromNodeDisk,
  type CapytorioDirection,
} from '../core/CapytorioData.ts';
import {
  CapytorioFactoryEngine,
  DIR_DX,
  DIR_DZ,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../sim/CapytorioFactoryEngine.ts';
import { Capytorio3DRenderer } from '../render/CapytorioMeshBuilder.ts';
import {
  CapytorioFluidNetwork,
  getMachineFluidBoxTemplates,
  isValidOffshorePumpShoreline,
  oppositeFluidDir,
  portEdgeKey,
  resolveFluidHighlightColorHex,
  resolveOffshorePumpAutoDir,
  type FluidMachineRef,
} from './CapytorioFluidNetwork.ts';
import { buildDedicatedVariantModel } from '../render/CapytorioVariantModels.ts';
import { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork.ts';
import { sanitizeCapytorioStateShallow } from '../CapytorioStateGuard.ts';
import {
  SMART_DRAG_FOLLOW_DEADZONE_M,
  computeSmartDragHeroFollowStep,
  createSmartDragHeroFollowScratch,
} from '../../engine/SurfaceCollisionMath.ts';

// Load full Factorio 2.1.26 10-pack Lua catalog once if not already hydrated in this worker
if (!isCapytorioCatalogHydrated()) {
  const canonicalPacks = readAllCanonicalLuaPacksFromNodeDisk();
  if (canonicalPacks) {
    applyCapytorioLuaPackBundle(canonicalPacks, 'bundled');
  } else if (typeof process !== 'undefined' && Boolean(process.versions?.node)) {
    assert.ok(canonicalPacks, 'Canonical 10 .lua packs must exist on disk');
  }
}

function givePocketItems(engine: CapytorioFactoryEngine, items: Record<string, number>): void {
  const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
  for (const [k, v] of Object.entries(items)) {
    pocket[k] = (pocket[k] ?? 0) + v;
  }
}

function unlockAllTechs(engine: CapytorioFactoryEngine): void {
  const unlocked = (engine as unknown as { unlockedTechs: Set<string> }).unlockedTechs;
  for (const tid of TECH_BY_ID.keys()) {
    unlocked.add(tid);
  }
}

function findShorelineTile(engine: CapytorioFactoryEngine): { gx: number; gz: number } | null {
  for (let r = 4; r <= 120; r += 1) {
    for (let dx = -r; dx <= r; dx++) {
      for (const dz of [-r, r]) {
        if (
          !engine.isTileWater(dx, dz) &&
          resolveOffshorePumpAutoDir(dx, dz, 0, (tx, tz) => engine.isTileWater(tx, tz)) !== null
        ) {
          return { gx: dx, gz: dz };
        }
      }
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      for (const dx of [-r, r]) {
        if (
          !engine.isTileWater(dx, dz) &&
          resolveOffshorePumpAutoDir(dx, dz, 0, (tx, tz) => engine.isTileWater(tx, tz)) !== null
        ) {
          return { gx: dx, gz: dz };
        }
      }
    }
  }
  return null;
}

test('Factorio 2.1.26 fluid catalog, authentic building footprints, 11 fluid techs, and 11 converted fluid recipes', () => {
  assert.equal(CAPYTORIO_FLUID_IDS.length, 22);
  for (const fid of [
    'water',
    'steam',
    'crude_oil',
    'heavy_oil',
    'light_oil',
    'petroleum_gas',
    'lubricant',
    'sulfuric_acid',
  ] as const) {
    assert.equal(isCapytorioFluidId(fid), true);
    assert.ok(CAPYTORIO_FLUID_SPECS[fid].name.length > 0);
  }
  assert.ok(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE.storage_tank, 'storage_tank must be placeable');

  // Authentic Stage 2B footprints
  assert.deepEqual(getCapytorioBaseFootprint('boiler', 'boiler'), { width: 3, height: 2 });
  assert.deepEqual(getCapytorioBaseFootprint('generator', 'steam_engine'), { width: 3, height: 5 });
  assert.deepEqual(getCapytorioBaseFootprint('generator', 'steam_turbine'), { width: 3, height: 5 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'storage_tank'), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioBaseFootprint('assembler', 'oil_refinery'), { width: 5, height: 5 });
  assert.deepEqual(getCapytorioBaseFootprint('assembler', 'chemical_plant'), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioBaseFootprint('chest', 'pump'), { width: 1, height: 2 });
  assert.deepEqual(getCapytorioBaseFootprint('drill', 'pumpjack'), { width: 3, height: 3 });

  // Underground span limits
  assert.equal(CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN, 10);
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.underground_belt, 5);
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.fast_underground_belt, 7);
  assert.equal(CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.express_underground_belt, 9);

  // All 11 fluid technologies registered
  for (const tid of [
    'fluid_handling',
    'oil_processing',
    'plastics',
    'sulfur_processing',
    'flammables',
    'explosives',
    'concrete',
    'advanced_oil_processing',
    'lubricant',
    'processing_unit',
    'rocket_fuel',
  ]) {
    assert.ok(TECH_BY_ID.has(tid), `Missing fluid technology: ${tid}`);
  }

  // All 11 converted Stage 1 placeholder recipes now require real fluids and disallow pocket crafting
  const convertedFluidRecipes = [
    'plastic_bar',
    'sulfur',
    'battery',
    'explosives',
    'concrete',
    'processing_unit',
    'electric_engine_unit',
    'rocket_fuel',
    'express_transport_belt',
    'express_underground_belt',
    'express_splitter',
  ];
  for (const rid of convertedFluidRecipes) {
    const rec = RECIPE_BY_ID.get(rid);
    assert.ok(rec, `Missing converted recipe: ${rid}`);
    assert.equal(rec.pocketCraftable, false, `${rid} must not be pocket craftable`);
    assert.ok(
      rec.fluidIngredients && rec.fluidIngredients.length > 0,
      `${rid} must declare fluidIngredients`
    );
  }

  // Multi-fluid output recipes
  const advOil = RECIPE_BY_ID.get('advanced_oil_processing');
  assert.ok(advOil, 'advanced_oil_processing must exist');
  assert.equal(advOil.fluidResults?.length, 3, 'Advanced oil processing produces 3 fluid outputs');
  assert.equal(RECIPE_BY_ID.get('solid_fuel_from_coal'), undefined, 'Placeholder solid_fuel_from_coal removed');
});

test('Segment equalization across pipes, 10-tile underground pipes, storage tanks, and 4-way pipe neighbor bitmask', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, { pipe: 20, pipe_to_ground: 6, storage_tank: 2 });

  // Place a T-junction of pipes at (10,10), (11,10), (10,11)
  const pCenter = engine.placeMachine('pipe', 10, 10, 0);
  const pEast = engine.placeMachine('pipe', 11, 10, 0);
  const pSouth = engine.placeMachine('pipe', 10, 11, 0);
  assert.equal(pCenter.ok, true);
  assert.equal(pEast.ok, true);
  assert.equal(pSouth.ok, true);

  // Underground pipe pair spanning 10 tiles East from (12,10) to (22,10):
  // Entry at (12,10) dir=1 (E) has surface port West (11,10) and tunnels East to (22,10) dir=3 (W)
  const ugA = engine.placeMachine('pipe_to_ground', 12, 10, 1);
  const ugB = engine.placeMachine('pipe_to_ground', 22, 10, 3);
  const pExit = engine.placeMachine('pipe', 23, 10, 0);
  assert.equal(ugA.ok, true);
  assert.equal(ugB.ok, true);
  assert.equal(pExit.ok, true);

  engine.ensureFluidNetworkSynced();
  // Verify neighbor bitmask on pCenter: East (bit 1 = 2) | South (bit 2 = 4) => 6
  assert.equal(engine.fluidNetwork.getPipeNeighborMask(pCenter.machine!.id), (1 << 1) | (1 << 2));
  assert.equal(engine.fluidNetwork.undergroundLinks.length, 1);

  // All pipes & underground pair must share the exact same unified fluid segment!
  const segA = engine.fluidNetwork.getPrimarySegmentIdForMachine(pCenter.machine!.id);
  const segExit = engine.fluidNetwork.getPrimarySegmentIdForMachine(pExit.machine!.id);
  assert.ok(segA > 0);
  assert.equal(segA, segExit, '10-tile underground pipe must link into the same segment');

  // Inject water into the unified segment and verify instant O(1) segment equalization
  engine.fluidNetwork.pushFluidToSegment(segA, 'water', 300, 15);
  const snapExit = engine.fluidNetwork.getMachineFluidSnapshots(pExit.machine!.id);
  assert.equal(snapExit.length, 1);
  assert.equal(snapExit[0].fluidId, 'water');
  assert.ok(snapExit[0].amount > 0, 'Exit pipe immediately equalizes with segment');
});

test('Directional Pump transfers 1200/s when powered, halts when unpowered, and separates segments', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    pipe: 10,
    storage_tank: 2,
    pump: 2,
    small_electric_pole: 6,
  });

  // Upstream pipe at (4, 6), Pump (1x2) at (4, 4) facing North (dir=0: input South (4,5)->(4,6), output North (4,4)->(4,3))
  // All within UFO Landing Pad 18x18 supply zone (-8..+8) -> 100% electric power!
  const upPipe = engine.placeMachine('pipe', 4, 6, 0);
  const pumpRes = engine.placeMachine('pump', 4, 4, 0);
  const downPipe = engine.placeMachine('pipe', 4, 3, 0);
  assert.equal(upPipe.ok, true);
  assert.equal(pumpRes.ok, true);
  assert.equal(downPipe.ok, true);

  engine.ensureFluidNetworkSynced();
  const upSegId = engine.fluidNetwork.getPrimarySegmentIdForMachine(upPipe.machine!.id);
  const downSegId = engine.fluidNetwork.getPrimarySegmentIdForMachine(downPipe.machine!.id);
  assert.notEqual(upSegId, downSegId, 'Pump must split upstream and downstream segments');

  engine.fluidNetwork.pushFluidToSegment(upSegId, 'water', 100, 15);
  for (let i = 0; i < 10; i++) {
    engine.step(0.05);
  }
  const downSeg = engine.fluidNetwork.getSegmentById(downSegId);
  assert.ok(downSeg && downSeg.fluidId === 'water' && downSeg.amount > 50, 'Powered pump moves water downstream');

  // Now place an unpowered pump far away at (40, 40) (no electric poles!)
  const farUp = engine.placeMachine('pipe', 40, 42, 0);
  const farPump = engine.placeMachine('pump', 40, 40, 0);
  const farDown = engine.placeMachine('pipe', 40, 39, 0);
  assert.equal(farUp.ok, true);
  assert.equal(farPump.ok, true);
  assert.equal(farDown.ok, true);

  engine.ensureFluidNetworkSynced();
  const farUpSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(farUp.machine!.id);
  const farDownSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(farDown.machine!.id);
  engine.fluidNetwork.pushFluidToSegment(farUpSeg, 'crude_oil', 100, 25);
  for (let i = 0; i < 10; i++) {
    engine.step(0.05);
  }
  const farDownAfter = engine.fluidNetwork.getSegmentById(farDownSeg);
  assert.equal(farDownAfter?.amount ?? 0, 0, 'Unpowered pump must not transfer fluid');
});

test('Fluid mixing prevention blocks connecting Water & Crude oil pipes, and Flush Fluid unblocks', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, { pipe: 10 });

  const pWater = engine.placeMachine('pipe', 12, 12, 0);
  const pOil = engine.placeMachine('pipe', 14, 12, 0);
  assert.equal(pWater.ok, true);
  assert.equal(pOil.ok, true);

  engine.ensureFluidNetworkSynced();
  engine.fluidNetwork.pushFluidToSegment(
    engine.fluidNetwork.getPrimarySegmentIdForMachine(pWater.machine!.id),
    'water',
    50,
    15
  );
  engine.fluidNetwork.pushFluidToSegment(
    engine.fluidNetwork.getPrimarySegmentIdForMachine(pOil.machine!.id),
    'crude_oil',
    50,
    25
  );

  // Attempting to place bridging pipe at (13, 12) must fail with mixing error
  const mixAttempt = engine.placeMachine('pipe', 13, 12, 0);
  assert.equal(mixAttempt.ok, false, 'Bridging Water and Crude oil segments must be rejected');
  assert.match(mixAttempt.reason ?? '', /Cannot mix/i);

  // Flush the Crude oil segment -> bridging pipe now succeeds cleanly!
  const flushed = engine.flushFluidAt(14, 12);
  assert.equal(flushed, true);
  const retry = engine.placeMachine('pipe', 13, 12, 0);
  assert.equal(retry.ok, true, 'After flushing segment, pipes connect cleanly');
});

test('Offshore pump shoreline validation & auto-orientation + end-to-end Boiler -> 165 C Steam -> Steam engine -> Electric Network', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    offshore_pump: 4,
    boiler: 2,
    steam_engine: 2,
    pipe: 20,
    small_electric_pole: 10,
    electric_furnace: 2,
    coal: 40,
    iron_ore: 20,
  });

  // Synthetic shoreline validator unit check
  const mockWater = (x: number, z: number) => z < 0;
  assert.equal(isValidOffshorePumpShoreline(0, 0, 2, mockWater), true, 'South-facing pump on z=0 draws water from z=-1');
  assert.equal(isValidOffshorePumpShoreline(0, 0, 0, mockWater), false, 'North-facing pump on z=0 has dry intake at z=+1');
  assert.equal(resolveOffshorePumpAutoDir(0, 0, 0, mockWater), 2, 'Auto-orients away from North water to face South');

  // Dry inland tile near origin rejects Offshore pump
  const inlandRes = engine.placeMachine('offshore_pump', 5, 5, 0);
  assert.equal(inlandRes.ok, false);
  assert.match(inlandRes.reason ?? '', /shoreline/i);

  // Find a real shoreline tile on the Capys World map and verify placement succeeds & pumps water
  const shore = findShorelineTile(engine);
  if (shore) {
    const shoreRes = engine.placeMachine('offshore_pump', shore.gx, shore.gz, 0);
    assert.equal(shoreRes.ok, true, 'Offshore pump places cleanly on real Capys World shoreline');
    engine.step(0.1);
    const snap = engine.fluidNetwork.getMachineFluidSnapshots(shoreRes.machine!.id);
    assert.equal(snap[0]?.fluidId, 'water');
    assert.ok((snap[0]?.amount ?? 0) > 0, 'Shoreline offshore pump produces water');
  }

  // Build isolated remote Steam Power Plant at (45, 45) far from UFO Landing Pad:
  // Water Pipe at (44, 46) -> Boiler (3x2) at (45, 45) dir=0 -> Steam out North at (46, 44)
  // -> Steam engine (3x5) at (45, 40) dir=0 (steam ports at (46,44) South & (46,40) North!)
  const wPipe = engine.placeMachine('pipe', 44, 46, 0);
  const boilerRes = engine.placeMachine('boiler', 45, 45, 0);
  const steamEngRes = engine.placeMachine('steam_engine', 45, 40, 0);
  const poleRes = engine.placeMachine('small_electric_pole', 48, 42, 0);
  const furnaceRes = engine.placeMachine('electric_furnace', 49, 41, 0);
  assert.equal(wPipe.ok, true);
  assert.equal(boilerRes.ok, true);
  assert.equal(steamEngRes.ok, true);
  assert.equal(poleRes.ok, true);
  assert.equal(furnaceRes.ok, true);

  // Feed coal into boiler, iron_ore into electric furnace, and supply water to boiler water pipe
  boilerRes.machine!.inputBuffer.coal = 10;
  furnaceRes.machine!.inputBuffer.iron_ore = 10;
  engine.ensureFluidNetworkSynced();
  assert.equal(steamEngRes.machine!.hasSteamConnection, true, 'Steam engine detects connected Boiler');

  const waterSegId = engine.fluidNetwork.getPrimarySegmentIdForMachine(wPipe.machine!.id);
  for (let i = 0; i < 40; i++) {
    engine.fluidNetwork.pushFluidToSegment(waterSegId, 'water', 20, 15);
    engine.step(0.1);
  }

  // Verify Boiler heated 165 C Steam, Steam engine generated 900 kW into the isolated electric network,
  // and the distant Electric furnace smelted Iron plates!
  const boilerSnaps = engine.fluidNetwork.getMachineFluidSnapshots(boilerRes.machine!.id);
  const steamSnap = boilerSnaps.find((b) => b.boxIndex === 1);
  assert.ok(steamSnap && steamSnap.fluidId === 'steam', 'Boiler outputs Steam');
  assert.equal(steamSnap.temperature, 165, 'Boiler Steam temperature is 165 C');

  assert.ok((steamEngRes.machine!.steamSupplyMw ?? 0) > 0.5, 'Steam engine supplies up to 0.9 MW from steam');
  assert.ok((furnaceRes.machine!.powerSatisfaction01 ?? 0) > 0.9, 'Electric furnace runs at 100% power from Steam engine');
  assert.ok((furnaceRes.machine!.outputBuffer.iron_plate ?? 0) >= 1, 'Electric furnace smelted Iron plates via steam power');
});

test('Oil Refinery multi-fluid outputs, Chemical Plant fluid recipes, and Assembling machine 2 fluid input', () => {
  const engine = new CapytorioFactoryEngine();
  unlockAllTechs(engine);
  givePocketItems(engine, {
    oil_refinery: 2,
    chemical_plant: 4,
    assembling_machine_2: 2,
    storage_tank: 6,
    pipe: 24,
    coal: 20,
    electronic_circuit: 40,
    advanced_circuit: 10,
  });

  // Place Oil refinery (5x5) inside UFO Landing Pad supply zone at (1, 2) dir=0:
  // Inputs on South edge (z=6): (2,6) water, (4,6) crude_oil
  // Outputs on North edge (z=2): (1,2) heavy_oil, (3,2) light_oil, (5,2) petroleum_gas
  const refRes = engine.placeMachine('oil_refinery', 1, 2, 0);
  assert.equal(refRes.ok, true);
  const setAdv = engine.setAssemblerRecipeAt(1, 2, 'advanced_oil_processing');
  assert.equal(setAdv, true);

  // Connect input pipes on South (z=7) and output pipes on North (z=1)
  const inWater = engine.placeMachine('pipe', 2, 7, 0);
  const inOil = engine.placeMachine('pipe', 4, 7, 0);
  const outHeavy = engine.placeMachine('pipe', 1, 1, 0);
  const outLight = engine.placeMachine('pipe', 3, 1, 0);
  const outPetro = engine.placeMachine('pipe', 5, 1, 0);
  assert.equal(inWater.ok, true);
  assert.equal(inOil.ok, true);
  assert.equal(outHeavy.ok, true);
  assert.equal(outLight.ok, true);
  assert.equal(outPetro.ok, true);

  engine.ensureFluidNetworkSynced();
  const wSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(inWater.machine!.id);
  const oSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(inOil.machine!.id);
  for (let i = 0; i < 65; i++) {
    engine.fluidNetwork.pushFluidToSegment(wSeg, 'water', 20, 15);
    engine.fluidNetwork.pushFluidToSegment(oSeg, 'crude_oil', 40, 25);
    engine.step(0.1);
  }

  assert.equal(engine.fluidNetwork.getPrimaryFluidIdForMachine(outHeavy.machine!.id), 'heavy_oil');
  assert.equal(engine.fluidNetwork.getPrimaryFluidIdForMachine(outLight.machine!.id), 'light_oil');
  assert.equal(engine.fluidNetwork.getPrimaryFluidIdForMachine(outPetro.machine!.id), 'petroleum_gas');

  // Chemical plant (3x3) at (-6, 2) dir=0 crafting Plastic bar (coal + petroleum_gas)
  const chemRes = engine.placeMachine('chemical_plant', -6, 2, 0);
  assert.equal(chemRes.ok, true);
  assert.equal(engine.setAssemblerRecipeAt(-6, 2, 'plastic_bar'), true);
  // Chem plant input ports at (-6, 4) and (-4, 4) facing South -> pipe at (-6, 5)
  const chemInPipe = engine.placeMachine('pipe', -6, 5, 0);
  assert.equal(chemInPipe.ok, true);
  chemRes.machine!.inputBuffer.coal = 10;
  engine.ensureFluidNetworkSynced();
  engine.fluidNetwork.pushFluidToSegment(
    engine.fluidNetwork.getPrimarySegmentIdForMachine(chemInPipe.machine!.id),
    'petroleum_gas',
    100,
    25
  );
  for (let i = 0; i < 20; i++) {
    engine.step(0.1);
  }
  assert.ok((chemRes.machine!.outputBuffer.plastic_bar ?? 0) >= 2, 'Chemical plant crafted Plastic bars from Coal + Petroleum gas');

  // Assembling machine 2 (3x3) at (-6, -6) dir=0 crafting Processing unit (circuits + sulfuric_acid)
  const asm2Res = engine.placeMachine('assembling_machine_2', -6, -6, 0);
  assert.equal(asm2Res.ok, true);
  assert.equal(engine.setAssemblerRecipeAt(-6, -6, 'processing_unit'), true);
  // Assembling machine 2 fluid input port is center North (-5, -6) -> pipe at (-5, -7)
  const acidPipe = engine.placeMachine('pipe', -5, -7, 0);
  assert.equal(acidPipe.ok, true);
  asm2Res.machine!.inputBuffer.electronic_circuit = 40;
  asm2Res.machine!.inputBuffer.advanced_circuit = 4;
  engine.ensureFluidNetworkSynced();
  engine.fluidNetwork.pushFluidToSegment(
    engine.fluidNetwork.getPrimarySegmentIdForMachine(acidPipe.machine!.id),
    'sulfuric_acid',
    50,
    25
  );
  for (let i = 0; i < 150; i++) {
    engine.step(0.1);
  }
  assert.ok(
    (asm2Res.machine!.outputBuffer.processing_unit ?? 0) >= 1,
    'Assembling machine 2 crafted Processing unit using Sulfuric acid fluid input'
  );
});

test('Unified Smart Pipe Drag & Smart Belt Drag automatically jump obstacles with underground variants', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, {
    pipe: 30,
    pipe_to_ground: 6,
    transport_belt: 30,
    underground_belt: 6,
    stone_furnace: 4,
  });

  // 1. Place a 2x2 Stone furnace obstacle at (12, 10)
  assert.equal(engine.placeMachine('stone_furnace', 12, 10, 0).ok, true);

  // Drag Pipe East from (10, 10) straight through the obstacle to (16, 10)
  const pipeSession = engine.createSmartPipeDragSession('pipe', 10, 10);
  assert.ok(pipeSession);
  engine.stepSmartPipeDrag(pipeSession!, 16, 10);

  const entryUgPipe = engine.getMachineAt(11, 10);
  const exitUgPipe = engine.getMachineAt(14, 10);
  const tailPipe = engine.getMachineAt(15, 10);
  assert.equal(entryUgPipe?.variantItemId, 'pipe_to_ground', 'Smart Pipe Drag placed entry Pipe to ground before obstacle');
  assert.equal(entryUgPipe?.dir, 1, 'Entry Pipe to ground tunnels East');
  assert.equal(exitUgPipe?.variantItemId, 'pipe_to_ground', 'Smart Pipe Drag placed exit Pipe to ground after obstacle');
  assert.equal(exitUgPipe?.dir, 3, 'Exit Pipe to ground tunnels back West to pair');
  assert.equal(tailPipe?.variantItemId, 'pipe', 'Smart Pipe Drag resumed straight pipes after obstacle');

  engine.ensureFluidNetworkSynced();
  const segStart = engine.fluidNetwork.getPrimarySegmentIdForMachine(engine.getMachineAt(10, 10)!.id);
  const segEnd = engine.fluidNetwork.getPrimarySegmentIdForMachine(tailPipe!.id);
  assert.equal(segStart, segEnd, 'Smart-dragged pipe line is a single continuous segment across obstacle');

  // 2. Place a 2x2 Stone furnace obstacle at (12, 16) and drag Transport belt East from (10, 16) to (16, 16)
  assert.equal(engine.placeMachine('stone_furnace', 12, 16, 0).ok, true);
  const beltSession = engine.createSmartBeltDragSession('transport_belt', 10, 16, true);
  engine.stepSmartBeltDrag(beltSession, 16, 16);

  const entryUgBelt = engine.getMachineAt(11, 16);
  const exitUgBelt = engine.getMachineAt(14, 16);
  const tailBelt = engine.getMachineAt(15, 16);
  assert.equal(entryUgBelt?.type, 'tunnel', 'Smart Belt Drag placed entry Underground belt before obstacle');
  assert.equal(entryUgBelt?.dir, 1);
  assert.equal(exitUgBelt?.type, 'tunnel', 'Smart Belt Drag placed exit Underground belt after obstacle');
  assert.equal(exitUgBelt?.dir, 1);
  assert.equal(tailBelt?.type, 'belt', 'Smart Belt Drag resumed straight belt after obstacle');
});

test('Clean v6 save schema persists fluid levels/temperatures and cleanly discards legacy v4/v5 saves', () => {
  const engine = new CapytorioFactoryEngine();
  givePocketItems(engine, { storage_tank: 2, pipe: 4 });

  const tankRes = engine.placeMachine('storage_tank', 8, 8, 0);
  assert.equal(tankRes.ok, true);
  engine.ensureFluidNetworkSynced();
  const segId = engine.fluidNetwork.getPrimarySegmentIdForMachine(tankRes.machine!.id);
  engine.fluidNetwork.pushFluidToSegment(segId, 'steam', 12500, 165);

  const saved = engine.serialize();
  assert.equal(saved.format, 'capytorio-save-envelope', 'Serialized save must use Envelope v1 format');
  assert.equal(saved.schemaVersion, 2, 'Serialized save schemaVersion must be 2');

  const restored = new CapytorioFactoryEngine();
  restored.hydrate(saved);
  restored.ensureFluidNetworkSynced();
  const restoredTank = restored.getMachineAt(8, 8);
  assert.ok(restoredTank, 'Storage tank restored from Envelope v1 save');
  const snaps = restored.fluidNetwork.getMachineFluidSnapshots(restoredTank.id);
  assert.equal(snaps[0]?.fluidId, 'steam');
  assert.ok(Math.abs((snaps[0]?.amount ?? 0) - 12500) < 1, 'Steam volume round-trips cleanly');
  assert.equal(snaps[0]?.temperature, 165, 'Steam temperature round-trips cleanly');

  // Legacy v4/v5/v6/v7 saves are cleanly discarded by sanitizeCapytorioStateShallow
  const legacyV7 = { version: 7, machines: saved.surfaces.capys_world.machines, pocketItems: {}, unlockedTechs: [] };
  assert.equal(sanitizeCapytorioStateShallow(legacyV7), undefined, 'Legacy v7 save must be discarded');
  const legacyV6 = { ...legacyV7, version: 6 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV6), undefined, 'Legacy v6 save must be discarded');
  const legacyV5 = { ...legacyV7, version: 5 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV5), undefined, 'Legacy v5 save must be discarded');
  const legacyV4 = { ...legacyV7, version: 4 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV4), undefined, 'Legacy v4 save must be discarded');
  assert.ok(sanitizeCapytorioStateShallow(saved), 'Valid Envelope v1 save passes state guard');

  // Flamethrower turret (2x3) accepts crude/heavy/light oil on its rear lateral passthrough ports and rejects water
  const oilEngine = new CapytorioFactoryEngine();
  oilEngine.resetToBlankStarterField();
  oilEngine.addPocketItem('flamethrower_turret', 1);
  oilEngine.addPocketItem('pipe', 2);
  const pipeRes = oilEngine.placeMachine('pipe', 12, 12, 0);
  assert.equal(pipeRes.ok, true);
  oilEngine.ensureFluidNetworkSynced();
  const oilPipeSeg = oilEngine.fluidNetwork.getPrimarySegmentIdForMachine(pipeRes.machine!.id);
  oilEngine.fluidNetwork.pushFluidToSegment(oilPipeSeg, 'light_oil', 50, 25);
  const turretRes = oilEngine.placeMachine('flamethrower_turret', 13, 10, 0); // rear-left port at (13, 12) faces West -> connects to pipe at (12, 12)
  assert.equal(turretRes.ok, true, 'Flamethrower turret connects cleanly to light_oil pipe');
  oilEngine.ensureFluidNetworkSynced();
  assert.equal(
    oilEngine.fluidNetwork.getPrimaryFluidIdForMachine(turretRes.machine!.id),
    'light_oil',
    'Flamethrower turret receives light_oil from connected pipe segment'
  );
  // Water pipe must fail fluid-mixing check for flamethrower_turret
  const waterPipeRes = oilEngine.placeMachine('pipe', 18, 12, 0);
  assert.equal(waterPipeRes.ok, true);
  oilEngine.ensureFluidNetworkSynced();
  const waterSeg = oilEngine.fluidNetwork.getPrimarySegmentIdForMachine(waterPipeRes.machine!.id);
  oilEngine.fluidNetwork.pushFluidToSegment(waterSeg, 'water', 50, 15);
  const waterMixCheck = oilEngine.fluidNetwork.checkFluidMixingForPlacement(
    'chest',
    'flamethrower_turret',
    19,
    10,
    0
  );
  assert.equal(waterMixCheck.ok, false, 'Flamethrower turret must reject non-oil fluids like water');
});

test('Flamethrower turret allowedFluidIds enforced in reverse placement, bridge pipes, empty-pipe chains, underground bridges, and saved-fluid restore', () => {
  // Scenario A: Empty flamethrower_turret placed first, then offshore_pump (water) or boiler (water port) adjacent
  {
    const net = new CapytorioFluidNetwork();
    const turret: FluidMachineRef = {
      id: 1,
      type: 'chest',
      variantItemId: 'flamethrower_turret',
      gx: 10,
      gz: 10,
      dir: 0, // rear-left West port at (10,12) outDir=3, rear-right East port at (11,12) outDir=1
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: null, amount: 0, temperature: 15 }],
    };
    net.rebuild([turret]);
    // offshore_pump at (9,12) facing East (dir=1) outputs East into turret West port (10,12)
    const pumpCheck = net.checkFluidMixingForPlacement('chest', 'offshore_pump', 9, 12, 1);
    assert.equal(
      pumpCheck.ok,
      false,
      'offshore_pump (water) placed adjacent to empty flamethrower_turret must be rejected'
    );
    // boiler (3x2) at (7,11) dir=0 has water passthrough port on East edge (9,12) outDir=1 -> faces turret West port (10,12)
    const boilerCheck = net.checkFluidMixingForPlacement('generator', 'boiler', 7, 11, 0);
    assert.equal(
      boilerCheck.ok,
      false,
      'boiler water port placed adjacent to empty flamethrower_turret must be rejected'
    );
    // Defense-in-depth: pushFluidToSegment rejects water on oil-only turret segment
    const turretSegId = net.getPrimarySegmentIdForMachine(1);
    assert.equal(net.pushFluidToSegment(turretSegId, 'water', 50, 15), 0);
    assert.equal(net.getPrimaryFluidIdForMachine(1), null);
    assert.ok(net.pushFluidToSegment(turretSegId, 'crude_oil', 50, 25) > 0);
  }

  // Scenario B: Empty flamethrower_turret + water-filled pipe, then bridging pipe placed between them (both sides!)
  {
    const net = new CapytorioFluidNetwork();
    const turret: FluidMachineRef = {
      id: 1,
      type: 'chest',
      variantItemId: 'flamethrower_turret',
      gx: 10,
      gz: 10,
      dir: 0,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: null, amount: 0, temperature: 15 }],
    };
    const waterPipeWest: FluidMachineRef = {
      id: 2,
      type: 'chest',
      variantItemId: 'pipe',
      gx: 8,
      gz: 12,
      dir: 0,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: 'water', amount: 80, temperature: 15 }],
    };
    const waterPipeEast: FluidMachineRef = {
      id: 3,
      type: 'chest',
      variantItemId: 'pipe',
      gx: 13,
      gz: 12,
      dir: 0,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: 'water', amount: 80, temperature: 15 }],
    };
    net.rebuild([turret, waterPipeWest, waterPipeEast]);

    // Bridging on West side (port East scans turret before port West scans waterPipeWest)
    const bridgeWest = net.checkFluidMixingForPlacement('chest', 'pipe', 9, 12, 0);
    assert.equal(
      bridgeWest.ok,
      false,
      'Bridging pipe between water pipe (West) and empty flamethrower_turret (East) must be rejected'
    );
    // Bridging on East side (port West scans turret AFTER port East scans waterPipeEast)
    const bridgeEast = net.checkFluidMixingForPlacement('chest', 'pipe', 12, 12, 0);
    assert.equal(
      bridgeEast.ok,
      false,
      'Bridging pipe between empty flamethrower_turret (West) and water pipe (East) must be rejected'
    );
  }

  // Scenario C: Empty flamethrower_turret + empty pipe, then offshore_pump (water) at far end of empty pipe
  // Also verifies underground pipe_to_ground bridging an empty turret segment to a water pipe is rejected
  {
    const net = new CapytorioFluidNetwork();
    const turret: FluidMachineRef = {
      id: 1,
      type: 'chest',
      variantItemId: 'flamethrower_turret',
      gx: 10,
      gz: 10,
      dir: 0,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: null, amount: 0, temperature: 15 }],
    };
    const emptyPipe: FluidMachineRef = {
      id: 2,
      type: 'chest',
      variantItemId: 'pipe',
      gx: 9,
      gz: 12,
      dir: 0,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: null, amount: 0, temperature: 15 }],
    };
    const ugAtTurret: FluidMachineRef = {
      id: 3,
      type: 'chest',
      variantItemId: 'pipe_to_ground',
      gx: 12,
      gz: 12,
      dir: 1, // surface West connects to turret East port (11,12), tunnel East
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: null, amount: 0, temperature: 15 }],
    };
    const farWaterPipe: FluidMachineRef = {
      id: 4,
      type: 'chest',
      variantItemId: 'pipe',
      gx: 17,
      gz: 12,
      dir: 0,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: 'water', amount: 80, temperature: 15 }],
    };
    net.rebuild([turret, emptyPipe, ugAtTurret, farWaterPipe]);

    const pumpFarCheck = net.checkFluidMixingForPlacement('chest', 'offshore_pump', 8, 12, 1);
    assert.equal(
      pumpFarCheck.ok,
      false,
      'offshore_pump (water) at far end of empty pipe attached to flamethrower_turret must be rejected'
    );

    // Underground exit pipe_to_ground at (16,12) dir=3 connects surface East to water pipe (17,12) & tunnel West to ugAtTurret (12,12)
    const ugBridgeCheck = net.checkFluidMixingForPlacement('chest', 'pipe_to_ground', 16, 12, 3);
    assert.equal(
      ugBridgeCheck.ok,
      false,
      'pipe_to_ground bridging water pipe to empty flamethrower_turret segment must be rejected'
    );

    // Even if rebuild() + step() is forced with an offshore_pump attached, turret must NEVER receive water
    const forcedPump: FluidMachineRef = {
      id: 5,
      type: 'chest',
      variantItemId: 'offshore_pump',
      gx: 8,
      gz: 12,
      dir: 1,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: 'water', amount: 0, temperature: 15 }],
    };
    net.rebuild([turret, emptyPipe, forcedPump]);
    net.step(0.5, [turret, emptyPipe, forcedPump]);
    net.syncFluidBoxesToMachines();
    assert.notEqual(
      net.getMachineBoxSegment(1, 0)?.fluidId,
      'water',
      'Forced rebuild/step with water pump must never contaminate flamethrower_turret segment'
    );
    assert.notEqual(
      turret.fluidBoxes?.[0]?.fluidId,
      'water',
      'Forced rebuild/step must never write water into flamethrower_turret fluidBoxes'
    );
  }

  // Scenario D: Hydrating a flamethrower_turret with bogus 'water' in fluidBoxes[0] ignores 'water' on rebuild()
  {
    const net = new CapytorioFluidNetwork();
    const bogusTurret: FluidMachineRef = {
      id: 1,
      type: 'chest',
      variantItemId: 'flamethrower_turret',
      gx: 10,
      gz: 10,
      dir: 0,
      fuelTimer: 0,
      fluidBoxes: [{ fluidId: 'water', amount: 75, temperature: 15 }],
    };
    net.rebuild([bogusTurret]);
    const seg = net.getMachineBoxSegment(1, 0);
    assert.ok(seg);
    assert.equal(seg!.fluidId, null, 'Bogus saved water must not be restored into flamethrower_turret segment');
    assert.equal(seg!.amount, 0, 'Bogus saved water amount must be discarded on rebuild');
    net.syncFluidBoxesToMachines();
    assert.equal(bogusTurret.fluidBoxes?.[0]?.fluidId, null);
    assert.equal(bogusTurret.fluidBoxes?.[0]?.amount, 0);
  }
});

test('Smart drag hero follow preserves starting relative offset for straight-line drags and auto-paths around obstacles', () => {
  const scratch = createSmartDragHeroFollowScratch();

  // 1. Inside deadzone -> stays stationary (no jitter on short local drags)
  computeSmartDragHeroFollowStep(
    0,
    0,
    SMART_DRAG_FOLLOW_DEADZONE_M - 0.5,
    0,
    0.2,
    0,
    14,
    0.05,
    scratch
  );
  assert.equal(scratch.shouldWalk, false);
  assert.equal(scratch.moveDx, 0);
  assert.equal(scratch.moveDz, 0);

  // 2. Starting 7.5m South of the drag line (relativeOffsetZ = +7.5): dragging East (+X)
  // keeps Capybara moving STRICTLY East with ZERO lateral pull toward the placed line!
  computeSmartDragHeroFollowStep(0, 7.5, 12, 0, 0.3, 0, 14, 0.05, scratch, 0, 7.5);
  assert.equal(scratch.shouldWalk, true);
  assert.ok(scratch.moveDx > 0, 'Advances East along drag direction');
  assert.ok(Math.abs(scratch.moveDz) < 1e-6, 'Zero perpendicular drift — never pulls closer to placed items');
  const centerStep = scratch.moveDx;

  // Viewport edge NDC smoothly boosts parallel follow speed
  computeSmartDragHeroFollowStep(0, 7.5, 12, 0, 0.9, 0, 14, 0.05, scratch, 0, 7.5);
  assert.equal(scratch.shouldWalk, true);
  assert.ok(scratch.moveDx > centerStep * 1.2, 'Viewport edge NDC boosts follow speed');

  // 3. Solid building directly ahead at (2, 7.5) -> smoothly steers around obstacle without stalling
  const blockAhead = (lx: number, lz: number) => lx > 0.8 && lx < 3.5 && Math.abs(lz - 7.5) < 1.3;
  computeSmartDragHeroFollowStep(0, 7.5, 12, 0, 0.6, 0, 14, 0.05, scratch, 0, 7.5, blockAhead);
  assert.equal(scratch.shouldWalk, true, 'Auto-paths around obstacle instead of stalling');
  assert.equal(scratch.detouring, true, 'Flags detouring while skirting obstacle');
  assert.ok(Math.abs(scratch.moveDz) > 0.1, 'Steers laterally around solid obstacle');
});

test('Smart dragging auto-crafts pipes, underground pipes, belts, and electric poles from pocket materials without bypassing fluid recipes', () => {
  const engine = new CapytorioFactoryEngine();
  unlockAllTechs(engine);

  // Clear pocket so exact ingredient conservation is verified
  const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
  for (const k of Object.keys(pocket)) delete pocket[k];

  // 1. Pipe drag with 0 pipes in stock and 25 iron_plate + Stone furnace obstacle at (12, 10)
  // Expects: 1 pipe at (10,10), 1 pipe at (11,10) -> demolished & replaced with 2 pipe_to_ground (10 pipe + 5 iron = 15 iron total, minus 1 refunded pipe = 14 iron)
  // plus 2 straight pipes at (15,10) & (16,10) -> total iron spent = 1 + 1 + 14 + 2 = 18 iron (7 iron remaining)
  pocket.stone_furnace = 1;
  pocket.iron_plate = 25;
  assert.equal(engine.placeMachine('stone_furnace', 12, 10, 0).ok, true);

  const pipeSession = engine.createSmartPipeDragSession('pipe', 10, 10);
  assert.ok(pipeSession);
  assert.equal(engine.getMachineAt(10, 10)?.variantItemId, 'pipe', 'Auto-crafted starting pipe from iron_plate');
  engine.stepSmartPipeDrag(pipeSession!, 16, 10);

  assert.equal(engine.getMachineAt(11, 10)?.variantItemId, 'pipe_to_ground', 'Auto-crafted entry pipe_to_ground to jump obstacle');
  assert.equal(engine.getMachineAt(14, 10)?.variantItemId, 'pipe_to_ground', 'Auto-crafted exit pipe_to_ground to jump obstacle');
  assert.equal(engine.getMachineAt(15, 10)?.variantItemId, 'pipe', 'Auto-crafted continuing straight pipe');
  assert.equal(engine.getMachineAt(16, 10)?.variantItemId, 'pipe', 'Auto-crafted final straight pipe');
  assert.equal(engine.getPocketItemCount('iron_plate'), 7, 'Exact iron_plate conservation across recursive pipe + pipe_to_ground auto-craft');

  // 2. Transport belt drag with 0 belts and 9 iron_plate (each batch: 3 iron_plate -> 2 transport_belt => 6 belts total)
  for (const k of Object.keys(pocket)) delete pocket[k];
  pocket.iron_plate = 9;
  const beltSession = engine.createSmartBeltDragSession('transport_belt', 10, 16, true);
  engine.stepSmartBeltDrag(beltSession, 17, 16); // asks for 8 tiles, can afford 6 belts (tiles 10..15)
  assert.equal(beltSession.placedCount, 6, 'Auto-crafted exactly 6 transport belts from 9 iron_plate (3 batches x 2)');
  assert.equal(engine.getMachineAt(15, 16)?.type, 'belt');
  assert.equal(engine.getMachineAt(16, 16), undefined, 'Stops cleanly once pocket iron_plate runs out');
  assert.equal(engine.getPocketItemCount('iron_plate'), 0);

  // 3. Express transport belt requires piped Lubricant (pocketCraftable=false) -> must NOT auto-craft in pocket
  pocket.iron_plate = 100;
  pocket.fast_transport_belt = 10;
  pocket.iron_gear_wheel = 50;
  const expSession = engine.createSmartBeltDragSession('express_transport_belt', 10, 20, true);
  engine.stepSmartBeltDrag(expSession, 14, 20);
  assert.equal(expSession.placedCount, 0, 'Must never pocket auto-craft fluid-only Express transport belt');

  // 4. Small electric pole drag with 0 poles, 2 wood & 2 copper_plate -> recursively crafts Copper cable + 2 Small electric poles
  for (const k of Object.keys(pocket)) delete pocket[k];
  pocket.wood = 2;
  pocket.copper_plate = 2;
  const poleSession = engine.createSmartPoleDragSession('small_electric_pole', 20, 20);
  assert.ok(poleSession);
  assert.equal(poleSession!.placedCount, 1, 'Auto-crafted initial Small electric pole from wood + copper_plate');
  engine.stepSmartPoleDrag(poleSession!, 28, 20);
  assert.equal(poleSession!.placedCount, 2, 'Placed second pole from batch yield');
  assert.equal(engine.getPocketItemCount('wood'), 1, 'Consumed 1 wood for 1 batch (2 poles)');
  assert.equal(engine.getPocketItemCount('copper_plate'), 1, 'Consumed 1 copper_plate -> 2 copper_cable for 1 batch (2 poles)');
});

test('Underground belt hero transit spits player immediately out of connected exit tunnel, and smart pole drag Undo removes only the last pole placed', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('underground_belt', 4);
  engine.addPocketItem('small_electric_pole', 10);

  // 1. Place East-facing underground belt pair (entry at 10,10 -> exit at 14,10)
  assert.equal(engine.placeMachine('underground_belt', 10, 10, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 14, 10, 1).ok, true);

  const vel: [number, number] = [0, 0];
  const entryLocalX = 10 * 2.5;
  const entryLocalZ = 10 * 2.5;
  assert.equal(
    engine.getBeltMomentumAtLocalPos(entryLocalX, entryLocalZ, vel),
    true,
    'Standing on underground belt entry applies forward belt momentum'
  );
  assert.ok(vel[0] > 0 && vel[1] === 0, 'East-facing underground belt pushes +X');

  const exitOut = { x: 0, z: 0, dir: 0 as 0 | 1 | 2 | 3, exitId: -1 };
  assert.equal(
    engine.findUndergroundBeltHeroExit(entryLocalX, entryLocalZ, exitOut),
    true,
    'Entry tunnel resolves connected downstream exit tunnel'
  );
  assert.equal(exitOut.dir, 1);
  assert.ok(exitOut.x > 14 * 2.5, 'Pop-out position clears just past exit tunnel hood (+X)');
  assert.equal(exitOut.z, 10 * 2.5);

  // Standing on the exit tunnel itself (with no further downstream tunnel) does NOT warp again
  assert.equal(
    engine.findUndergroundBeltHeroExit(14 * 2.5, 10 * 2.5, exitOut),
    false,
    'Exit tunnel with no further downstream partner does not re-warp'
  );

  // 2. Smart pole drag (unbatched per pole): placing 3 poles along a line, Undo removes ONLY the last pole!
  const poleSess = engine.createSmartPoleDragSession('small_electric_pole', 10, 16);
  assert.ok(poleSess);
  engine.stepSmartPoleDrag(poleSess!, 18, 16);
  engine.stepSmartPoleDrag(poleSess!, 26, 16);
  assert.equal(poleSess!.placedCount, 3, 'Smart pole drag placed 3 poles along the line');
  const lastPoleGx = Math.round(poleSess!.anchorCx);
  const lastPoleGz = Math.round(poleSess!.anchorCz);

  assert.equal(engine.undoLastAction().ok, true, 'Undo removes the most recent pole');
  assert.equal(engine.getMachineAt(lastPoleGx, lastPoleGz), undefined, 'Last pole was removed by Undo');
  assert.equal(engine.getMachineAt(10, 16)?.variantItemId, 'small_electric_pole', 'Earlier poles remain intact');
  assert.ok(
    engine.getMachineAt(17, 16)?.variantItemId === 'small_electric_pole' ||
      engine.getMachineAt(18, 16)?.variantItemId === 'small_electric_pole',
    'Middle pole remains intact'
  );
});

test('Chests use Factorio stack sizes (100 iron plates, 50 coal) while player pocket remains unlimited, and includeChests=false enables manual Factorio chest removal', () => {
  const engine = new CapytorioFactoryEngine();
  engine.addPocketItem('iron_chest', 2);
  // Player pocket stays unlimited (accepts 5000+ plates freely)
  engine.addPocketItem('iron_plate', 5000);
  assert.ok(engine.getPocketItemCount('iron_plate') >= 5000, 'Player pocket inventory remains unlimited');

  assert.equal(engine.placeMachine('iron_chest', 10, 12, 0).ok, true);
  const chest = engine.getMachineAt(10, 12)!;
  chest.chestSlotLimit = 1; // 1 active slot: holds 100 iron plates (not 10!)
  chest.outputBuffer.iron_plate = 63;
  assert.equal(engine.getEffectiveChestCapacity(chest), 100, '1-slot Iron plate chest capacity is 100');

  // With includeChests=false (Factorio manual chest mode), walking next to chest leaves items untouched
  const manualCollected = engine.collectFromNearbyChestsAndOutputs(10 * 2.5, 12 * 2.5, 4.0, false);
  assert.equal(manualCollected, 0, 'Manual mode does not auto-collect from nearby storage chests');
  assert.equal(chest.outputBuffer.iron_plate, 63, 'Chest items stay intact until manually removed');

  // With includeChests=true (default), walking next to chest collects all 63 plates
  const autoCollected = engine.collectFromNearbyChestsAndOutputs(10 * 2.5, 12 * 2.5, 4.0, true);
  assert.equal(autoCollected, 63, 'Default auto-collect picks up items from nearby chest');
  assert.equal(chest.outputBuffer.iron_plate ?? 0, 0);
});

test('pipe_to_ground 3D elbow aligns with surfaceDir = oppositeFluidDir(dir) and reaches flush across 1.25m boundary in all 4 directions (placed & ghost)', () => {
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5; // 1.25 m
  const pipeCenterY = 0.54;
  const pipeRadius = 0.32;

  const dummyMat = new THREE.MeshStandardMaterial();
  const geoCache = new Map<string, THREE.BufferGeometry>();
  const mats: Record<string, THREE.Material> = {};
  for (const k of [
    'steelDark',
    'steelMid',
    'steelLight',
    'brass',
    'copper',
    'hazardYellow',
    'cyanGlow',
    'emeraldGlow',
    'rubyGlow',
    'ceramicWhite',
    'concrete',
    'rubberDark',
    'furnaceHearthIdle',
    'generatorFireboxIdle',
    'labCoreIdle',
    'statusLampIdle',
  ]) {
    mats[k] = dummyMat;
  }
  const ctx = {
    chamferedBox: (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d),
    getCachedGeo: (key: string, factory: () => THREE.BufferGeometry) => {
      let geo = geoCache.get(key);
      if (!geo) {
        geo = factory();
        geoCache.set(key, geo);
      }
      return geo;
    },
    mergeGeos: (geos: THREE.BufferGeometry[]) =>
      mergeGeometries(
        geos.map((g) => (g.index ? g.toNonIndexed() : g)),
        false
      )!,
    mats: mats as unknown as Parameters<typeof buildDedicatedVariantModel>[2]['mats'],
    accentMat: dummyMat,
    accentMeshes: [] as THREE.Mesh[],
  };

  const renderer = new Capytorio3DRenderer();
  try {
    const internal = renderer as unknown as {
      createCompositeMachineMesh: (type: string, variantItemId?: string) => THREE.Group;
      createGhostMachineGroup: (type: string, variantItemId?: string) => THREE.Group;
    };

    const directGroup = new THREE.Group();
    assert.equal(buildDedicatedVariantModel('pipe_to_ground', directGroup, ctx), true);
    const placedGroup = internal.createCompositeMachineMesh('chest', 'pipe_to_ground');
    const ghostGroup = internal.createGhostMachineGroup('chest', 'pipe_to_ground');

    const modelsToVerify: Array<{ label: string; group: THREE.Group }> = [
      { label: 'buildDedicatedVariantModel', group: directGroup },
      { label: 'createCompositeMachineMesh', group: placedGroup },
      { label: 'createGhostMachineGroup', group: ghostGroup },
    ];

    const v = new THREE.Vector3();
    const box = new THREE.Box3();
    const center = new THREE.Vector3();

    for (const dir of [0, 1, 2, 3] as CapytorioDirection[]) {
      const surfaceDir = oppositeFluidDir(dir);
      const tpls = getMachineFluidBoxTemplates('chest', 'pipe_to_ground', 10, 10, dir);
      assert.equal(tpls.length, 1);
      assert.equal(tpls[0].ports.length, 1);
      assert.equal(
        tpls[0].ports[0].outDir,
        surfaceDir,
        `Fluid port outDir for pipe_to_ground dir=${dir} must be oppositeFluidDir(dir)=${surfaceDir}`
      );

      const sDx = DIR_DX[surfaceDir];
      const sDz = DIR_DZ[surfaceDir];
      const uDx = DIR_DX[dir];
      const uDz = DIR_DZ[dir];
      const rotY = -dir * (Math.PI * 0.5); // exact dirToRotY(dir)

      for (const { label, group } of modelsToVerify) {
        group.position.set(0, 0, 0);
        group.rotation.set(0, rotY, 0);
        group.scale.set(1, 1, 1);
        group.updateMatrixWorld(true);

        const meshes: THREE.Mesh[] = [];
        group.traverse((n) => {
          if (n instanceof THREE.Mesh) meshes.push(n);
        });
        assert.equal(meshes.length, 3, `${label} pipe_to_ground must have collar, elbow, hazardRing`);
        const [collarMesh, elbowMesh] = meshes;

        // 1. Inspect world-space vertices of the elbow + endFlange
        const posAttr = elbowMesh.geometry.getAttribute('position');
        assert.ok(posAttr && posAttr.count > 0);
        let maxAlongSurface = Number.NEGATIVE_INFINITY;
        let minAlongSurface = Number.POSITIVE_INFINITY;
        for (let i = 0; i < posAttr.count; i++) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(elbowMesh.matrixWorld);
          const proj = v.x * sDx + v.z * sDz;
          if (proj > maxAlongSurface) maxAlongSurface = proj;
          if (proj < minAlongSurface) minAlongSurface = proj;
        }
        assert.ok(
          Math.abs(maxAlongSurface - 1.27) <= 0.01 && maxAlongSurface >= halfTile,
          `${label} dir=${dir}: elbow tip along surfaceDir=${surfaceDir} expected ~1.27m (>= ${halfTile}m), got ${maxAlongSurface.toFixed(4)}m`
        );

        // Verify the tip ring is level at y = 0.54 (radius 0.32 -> y in [0.22, 0.86]) and centered laterally
        let tipCount = 0;
        let tipYMin = Number.POSITIVE_INFINITY;
        let tipYMax = Number.NEGATIVE_INFINITY;
        let tipLatMin = Number.POSITIVE_INFINITY;
        let tipLatMax = Number.NEGATIVE_INFINITY;
        const perpX = -sDz;
        const perpZ = sDx;
        for (let i = 0; i < posAttr.count; i++) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(elbowMesh.matrixWorld);
          const proj = v.x * sDx + v.z * sDz;
          if (proj >= maxAlongSurface - 0.01) {
            tipCount++;
            if (v.y < tipYMin) tipYMin = v.y;
            if (v.y > tipYMax) tipYMax = v.y;
            const lat = v.x * perpX + v.z * perpZ;
            if (lat < tipLatMin) tipLatMin = lat;
            if (lat > tipLatMax) tipLatMax = lat;
          }
        }
        assert.ok(tipCount >= 8, `${label} dir=${dir}: tip ring should have >= 8 vertices`);
        const tipCenterY = 0.5 * (tipYMin + tipYMax);
        const tipCenterLat = 0.5 * (tipLatMin + tipLatMax);
        assert.ok(
          Math.abs(tipCenterY - pipeCenterY) <= 0.02,
          `${label} dir=${dir}: elbow tip centerline y expected ${pipeCenterY}m, got ${tipCenterY.toFixed(4)}m`
        );
        assert.ok(
          Math.abs(tipYMax - (pipeCenterY + pipeRadius)) <= 0.02 &&
            Math.abs(tipYMin - (pipeCenterY - pipeRadius)) <= 0.02,
          `${label} dir=${dir}: elbow tip y span expected [${(pipeCenterY - pipeRadius).toFixed(2)}, ${(pipeCenterY + pipeRadius).toFixed(2)}], got [${tipYMin.toFixed(3)}, ${tipYMax.toFixed(3)}]`
        );
        assert.ok(
          Math.abs(tipCenterLat) <= 0.01 &&
            Math.abs(tipLatMax - pipeRadius) <= 0.02 &&
            Math.abs(tipLatMin + pipeRadius) <= 0.02,
          `${label} dir=${dir}: elbow tip lateral span expected [-${pipeRadius}, +${pipeRadius}], got [${tipLatMin.toFixed(3)}, ${tipLatMax.toFixed(3)}]`
        );

        // 2. Verify end flange front face sits flush at exact +1.25m tile boundary (flange crown y = 0.54 + 0.45 = 0.99 > tube top 0.86)
        let maxFlangeAlongSurface = Number.NEGATIVE_INFINITY;
        let minFlangeAlongSurface = Number.POSITIVE_INFINITY;
        for (let i = 0; i < posAttr.count; i++) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(elbowMesh.matrixWorld);
          if (v.y > pipeCenterY + 0.40) {
            const proj = v.x * sDx + v.z * sDz;
            if (proj > maxFlangeAlongSurface) maxFlangeAlongSurface = proj;
            if (proj < minFlangeAlongSurface) minFlangeAlongSurface = proj;
          }
        }
        assert.ok(
          Math.abs(maxFlangeAlongSurface - halfTile) <= 0.01 &&
            Math.abs(minFlangeAlongSurface - 1.11) <= 0.01,
          `${label} dir=${dir}: endFlange expected [1.11, 1.25]m along surfaceDir, got [${minFlangeAlongSurface.toFixed(3)}, ${maxFlangeAlongSurface.toFixed(3)}]m`
        );

        // 3. Verify underground collar sits on the opposite (DIR[dir]) side at +0.24m
        box.setFromObject(collarMesh);
        box.getCenter(center);
        const collarAlongUnderground = center.x * uDx + center.z * uDz;
        assert.ok(
          Math.abs(collarAlongUnderground - 0.24) <= 0.02,
          `${label} dir=${dir}: collar center along underground dir=${dir} expected +0.24m, got ${collarAlongUnderground.toFixed(4)}m`
        );
      }
    }
  } finally {
    renderer.dispose();
    dummyMat.dispose();
    for (const geo of geoCache.values()) {
      geo.dispose();
    }
  }
});

test('pipe_to_ground connects strictly on surfaceDir in all 4 directions for placed pipes, computePipePreviewNeighborMask, and blueprint ghost pipes', () => {
  // 1. All 4 directions: placed pipe_to_ground surrounded by 4 regular pipes + isolated preview mask + ghost-only extraPorts mask
  for (const dir of [0, 1, 2, 3] as CapytorioDirection[]) {
    const surfaceDir = oppositeFluidDir(dir);

    // 1a. Isolated placed pipe_to_ground -> verify computePipePreviewNeighborMask at all 4 cardinal neighbors
    const previewEng = new CapytorioFactoryEngine();
    givePocketItems(previewEng, { pipe_to_ground: 2, pipe: 10 });
    const gx = 16;
    const gz = 16;
    const ugRes = previewEng.placeMachine('pipe_to_ground', gx, gz, dir);
    assert.equal(ugRes.ok, true, `Failed to place pipe_to_ground dir=${dir}`);
    previewEng.ensureFluidNetworkSynced();

    for (const side of [0, 1, 2, 3] as CapytorioDirection[]) {
      const nx = gx + DIR_DX[side];
      const nz = gz + DIR_DZ[side];
      const expectedMask = side === surfaceDir ? 1 << dir : 0;
      assert.equal(
        previewEng.fluidNetwork.computePipePreviewNeighborMask(nx, nz),
        expectedMask,
        `Placed pipe_to_ground dir=${dir}: preview mask at side=${side} expected ${expectedMask}`
      );
    }

    // 1b. Now place 4 regular pipes around pipe_to_ground and verify ONLY surfaceDir pipe connects & shares segment
    const neighborPipeIds = new Map<CapytorioDirection, number>();
    for (const side of [0, 1, 2, 3] as CapytorioDirection[]) {
      const nx = gx + DIR_DX[side];
      const nz = gz + DIR_DZ[side];
      const pRes = previewEng.placeMachine('pipe', nx, nz, 0);
      assert.equal(pRes.ok, true, `Failed to place adjacent pipe side=${side} for dir=${dir}`);
      neighborPipeIds.set(side, pRes.machine!.id);
    }
    previewEng.ensureFluidNetworkSynced();

    const ugSeg = previewEng.fluidNetwork.getPrimarySegmentIdForMachine(ugRes.machine!.id);
    assert.ok(ugSeg > 0);
    assert.equal(
      previewEng.fluidNetwork.getPipeNeighborMask(ugRes.machine!.id),
      1 << surfaceDir,
      `pipe_to_ground dir=${dir} should report surface-only neighbor bit ${1 << surfaceDir}`
    );

    for (const side of [0, 1, 2, 3] as CapytorioDirection[]) {
      const pid = neighborPipeIds.get(side)!;
      const mask = previewEng.fluidNetwork.getPipeNeighborMask(pid);
      const towardUgBit = 1 << oppositeFluidDir(side);
      const pSeg = previewEng.fluidNetwork.getPrimarySegmentIdForMachine(pid);
      if (side === surfaceDir) {
        assert.equal(
          (mask & towardUgBit) !== 0,
          true,
          `dir=${dir}: surface-side pipe (side=${side}) must set bit toward pipe_to_ground`
        );
        assert.equal(
          pSeg,
          ugSeg,
          `dir=${dir}: surface-side pipe must share fluid segment with pipe_to_ground`
        );
      } else {
        assert.equal(
          mask & towardUgBit,
          0,
          `dir=${dir}: non-surface pipe (side=${side}) must NOT connect to pipe_to_ground`
        );
        assert.notEqual(
          pSeg,
          ugSeg,
          `dir=${dir}: non-surface pipe (side=${side}) must be in a distinct fluid segment`
        );
      }
    }

    // 1c. Blueprint-only pipe_to_ground (nothing placed in world) -> computePipePreviewNeighborMask via extraPorts
    const emptyEng = new CapytorioFactoryEngine();
    emptyEng.ensureFluidNetworkSynced();
    const extraPorts = new Set<string>();
    const ugTpls = getMachineFluidBoxTemplates('chest', 'pipe_to_ground', gx, gz, dir);
    for (const tpl of ugTpls) {
      for (const p of tpl.ports) {
        extraPorts.add(portEdgeKey(p.gx, p.gz, p.outDir));
      }
    }
    for (const side of [0, 1, 2, 3] as CapytorioDirection[]) {
      const nx = gx + DIR_DX[side];
      const nz = gz + DIR_DZ[side];
      const expectedMask = side === surfaceDir ? 1 << dir : 0;
      assert.equal(
        emptyEng.fluidNetwork.computePipePreviewNeighborMask(nx, nz, extraPorts),
        expectedMask,
        `Ghost-only pipe_to_ground dir=${dir}: preview mask at side=${side} expected ${expectedMask}`
      );
    }
  }

  // 2. Live Capytorio3DRenderer paste-mode 4-arm ghost pipe parity & blueprint rotation invariance
  const renderer = new Capytorio3DRenderer();
  try {
    const engine = new CapytorioFactoryEngine();
    givePocketItems(engine, { pipe: 20, pipe_to_ground: 6 });

    // Place pipe_to_ground at (16, 16) dir=1 (East tunnel, West surface opening dir=3)
    assert.equal(engine.placeMachine('pipe_to_ground', 16, 16, 1).ok, true);
    engine.ensureFluidNetworkSynced();

    // Case A: Paste two rotated pipe ghosts (entry.dir=2) on West (surface) and East (underground) sides
    engine.clipboardToolState = 'paste';
    engine.pasteAnchor = { gx: 15, gz: 16 };
    engine.clipboard = {
      mode: 'copy',
      canUndoCut: false,
      entries: [
        { dx: 0, dz: 0, toolId: 'pipe', baseType: 'chest', dir: 2 }, // (15,16): West surface side -> East arm (1) only
        { dx: 2, dz: 0, toolId: 'pipe', baseType: 'chest', dir: 3 }, // (17,16): East underground side -> 0 arms
      ],
    };

    const camX = capytorioGridToWorldX(16);
    const camZ = capytorioGridToWorldZ(16);
    renderer.sync(engine, camX, camZ, 0.016, 1.0, true, 26);

    const ghostPoolByType = (
      renderer as unknown as { ghostPoolByType: Map<string, THREE.Group[]> }
    ).ghostPoolByType;
    const pipeGhosts = ghostPoolByType.get('pipe');
    assert.ok(pipeGhosts && pipeGhosts.length >= 2, 'Two regular pipe ghosts should be pooled');

    const surfaceGhost = pipeGhosts[0];
    const undergroundGhost = pipeGhosts[1];
    assert.equal(surfaceGhost.visible, true);
    assert.equal(surfaceGhost.rotation.y, 0, 'Pipe ghost stays world-aligned regardless of blueprint entry.dir');
    const surfaceArms = surfaceGhost.userData.pipeGhostArms as THREE.Mesh[];
    assert.equal(surfaceArms.length, 4);
    assert.deepEqual(
      surfaceArms.map((a) => a.visible),
      [false, true, false, false],
      'Ghost pipe on West surface side of dir=1 pipe_to_ground must show ONLY East arm (index 1)'
    );

    assert.equal(undergroundGhost.visible, true);
    assert.equal(undergroundGhost.rotation.y, 0);
    const ugArms = undergroundGhost.userData.pipeGhostArms as THREE.Mesh[];
    assert.deepEqual(
      ugArms.map((a) => a.visible),
      [false, false, false, false],
      'Ghost pipe on East underground side of dir=1 pipe_to_ground must show ZERO arms'
    );

    // Case B: Blueprint-to-blueprint ghost pipe_to_ground (dir=0, surface South) + ghost pipes on South & North
    engine.pasteAnchor = { gx: 24, gz: 24 };
    engine.clipboard = {
      mode: 'copy',
      canUndoCut: false,
      entries: [
        { dx: 0, dz: 0, toolId: 'pipe_to_ground', baseType: 'chest', dir: 0 }, // surface port South (2)
        { dx: 0, dz: 1, toolId: 'pipe', baseType: 'chest', dir: 1 }, // South side -> North arm (0) only
        { dx: 0, dz: -1, toolId: 'pipe', baseType: 'chest', dir: 1 }, // North underground side -> 0 arms
      ],
    };
    renderer.sync(engine, capytorioGridToWorldX(24), capytorioGridToWorldZ(24), 0.016, 2.0, true, 26);

    const bpSurfaceArms = pipeGhosts[0].userData.pipeGhostArms as THREE.Mesh[];
    const bpUgArms = pipeGhosts[1].userData.pipeGhostArms as THREE.Mesh[];
    assert.deepEqual(
      bpSurfaceArms.map((a) => a.visible),
      [true, false, false, false],
      'Blueprint ghost pipe on South surface side of ghost pipe_to_ground dir=0 must show ONLY North arm (index 0)'
    );
    assert.deepEqual(
      bpUgArms.map((a) => a.visible),
      [false, false, false, false],
      'Blueprint ghost pipe on North underground side of ghost pipe_to_ground dir=0 must show ZERO arms'
    );
  } finally {
    renderer.dispose();
  }
});

test('Fluid buildings with pass-throughs/inputs (Steam turbines, Boilers, Heat exchangers) auto-connect logically and visually with flanged pipe bridges', async () => {
  const { CapytorioFluidPipeRenderer } = await import('../render/CapytorioFluidPipeRenderer.ts');

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  unlockAllTechs(engine);
  givePocketItems(engine, {
    steam_turbine: 4,
    heat_exchanger: 2,
    boiler: 2,
    steam_engine: 2,
    pipe: 4,
    storage_tank: 2,
    pump: 2,
  });

  // 1. Two horizontal 5x3 Steam turbines placed end-to-end (dir=1, 0-tile gap) + a vertical feed pipe on the West
  const pipeRes = engine.placeMachine('pipe', 9, 11, 0);
  const turb1 = engine.placeMachine('steam_turbine', 10, 10, 1);
  const turb2 = engine.placeMachine('steam_turbine', 15, 10, 1);
  assert.equal(pipeRes.ok, true);
  assert.equal(turb1.ok, true);
  assert.equal(turb2.ok, true);

  // 2. Two Boilers placed side-by-side (dir=0, 3x2) sharing water pass-through + a Steam engine directly on North steam port
  const boil1 = engine.placeMachine('boiler', 10, 20, 0);
  const boil2 = engine.placeMachine('boiler', 13, 20, 0);
  const se1 = engine.placeMachine('steam_engine', 10, 15, 0);
  assert.equal(boil1.ok, true);
  assert.equal(boil2.ok, true);
  assert.equal(se1.ok, true);

  engine.ensureFluidNetworkSynced();

  // Verify logical segment merging across pass-throughs
  const segPipe = engine.fluidNetwork.getPrimarySegmentIdForMachine(pipeRes.machine!.id);
  const segT1 = engine.fluidNetwork.getPrimarySegmentIdForMachine(turb1.machine!.id);
  const segT2 = engine.fluidNetwork.getPrimarySegmentIdForMachine(turb2.machine!.id);
  assert.ok(segT1 > 0);
  assert.equal(segT1, segPipe, 'Pipe must merge into first Steam turbine segment');
  assert.equal(segT2, segT1, 'Adjacent Steam turbines must auto-connect end-to-end into the same steam segment');

  // Verify steam fed into the pipe supplies BOTH chained Steam turbines
  engine.fluidNetwork.pushFluidToSegment(segPipe, 'steam', 600, 500);
  engine.fluidNetwork.step(0.1, Array.from(engine.machines.values()));
  assert.ok((turb1.machine!.steamSupplyMw ?? 0) > 5.0, 'First Steam turbine must receive 500 C steam');
  assert.ok((turb2.machine!.steamSupplyMw ?? 0) > 5.0, 'Second chained Steam turbine must receive pass-through 500 C steam');

  // Verify Boiler <-> Boiler water pass-through and Boiler -> Steam engine direct steam link
  const boil1WaterSeg = engine.fluidNetwork.getMachineBoxSegment(boil1.machine!.id, 0);
  const boil2WaterSeg = engine.fluidNetwork.getMachineBoxSegment(boil2.machine!.id, 0);
  assert.ok(boil1WaterSeg && boil2WaterSeg);
  assert.equal(boil1WaterSeg.segmentId, boil2WaterSeg.segmentId, 'Side-by-side Boilers must auto-connect water pass-throughs');
  const boil1SteamSeg = engine.fluidNetwork.getMachineBoxSegment(boil1.machine!.id, 1);
  const se1SteamSeg = engine.fluidNetwork.getMachineBoxSegment(se1.machine!.id, 0);
  assert.ok(boil1SteamSeg && se1SteamSeg);
  assert.equal(boil1SteamSeg.segmentId, se1SteamSeg.segmentId, 'Boiler North steam output must auto-connect directly into adjacent Steam engine');

  // Verify connectedBuildingSeams records both building-to-building and pipe-to-building seams
  const seams = engine.fluidNetwork.getConnectedBuildingSeams();
  const turbineToTurbineSeam = seams.find(
    (s) => !s.isPipeA && !s.isPipeB && ((s.ax === 14 && s.bx === 15) || (s.ax === 15 && s.bx === 14))
  );
  assert.ok(turbineToTurbineSeam, 'Adjacent Steam turbines must emit a direct building-to-building connector seam');
  assert.equal(engine.fluidNetwork.isPortConnected(14, 11, 1), true);
  assert.equal(engine.fluidNetwork.isPortConnected(15, 11, 3), true);

  // Verify CapytorioFluidPipeRenderer renders physical pipe connector arms + central coupler hub/sight-glass across the seam
  const pipeRenderer = new CapytorioFluidPipeRenderer();
  try {
    pipeRenderer.sync(engine, capytorioGridToWorldX(13), capytorioGridToWorldZ(14), 200);
    const priv = pipeRenderer as unknown as {
      hubMesh: THREE.InstancedMesh;
      armMesh: THREE.InstancedMesh;
      portSocketMesh: THREE.InstancedMesh;
      windowMesh: THREE.InstancedMesh;
      arrowMesh: THREE.InstancedMesh;
    };
    // 1 real pipe hub + >= 3 building-to-building central coupler hubs (turb1<->turb2, boil1<->boil2, boil1<->se1)
    assert.ok(priv.hubMesh.count >= 4, `Expected >= 4 pipe/coupler hubs, got ${priv.hubMesh.count}`);
    // Standardized physical port sockets cover every active building port (boilers, steam engine, turbines) + pipe arm
    assert.ok(
      priv.portSocketMesh.count >= 10,
      `Expected >= 10 standardized fluid port sockets across boilers/engine/turbines, got ${priv.portSocketMesh.count}`
    );
    assert.ok(
      priv.armMesh.count + priv.portSocketMesh.count >= 11,
      `Expected >= 11 total pipe arms + building port sockets, got ${priv.armMesh.count + priv.portSocketMesh.count}`
    );
    // Connected ports must NOT spawn colliding arrows (only open ports remain)
    assert.ok(priv.arrowMesh.count <= 6, `Connected seams should suppress redundant port arrows, got ${priv.arrowMesh.count}`);

    // Verify Classic <-> Bio theme swap updates portSocketMesh geometry/material cleanly
    const classicSocketGeo = priv.portSocketMesh.geometry;
    const classicSocketMat = priv.portSocketMesh.material;
    pipeRenderer.setVisualTheme('bio');
    assert.notEqual(priv.portSocketMesh.geometry, classicSocketGeo, 'Bio theme must swap portSocketMesh to vine socket geometry');
    assert.notEqual(priv.portSocketMesh.material, classicSocketMat, 'Bio theme must swap portSocketMesh to vine socket material');
    pipeRenderer.setVisualTheme('classic');
    assert.equal(priv.portSocketMesh.geometry, classicSocketGeo, 'Classic theme must restore classic portSocketMesh geometry');
    assert.equal(priv.portSocketMesh.material, classicSocketMat, 'Classic theme must restore classic portSocketMesh material');
  } finally {
    pipeRenderer.dispose();
  }
});

test('Alt-mode renders spaced fluid content indicators on pipe networks, underground pipes, storage tanks, pumps, and steam turbines', async () => {
  const { populateCapytorioAltBadgeSpec } = await import('../render/CapytorioMeshBuilder.ts');
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  unlockAllTechs(engine);
  givePocketItems(engine, {
    pipe: 12,
    pipe_to_ground: 2,
    storage_tank: 1,
    pump: 1,
    steam_turbine: 1,
  });

  // Build a 10-tile horizontal pipe line + underground pipe + storage tank + pump + steam turbine
  const pipes = [];
  for (let i = 0; i < 10; i++) {
    const res = engine.placeMachine('pipe', 10 + i, 10, 0);
    assert.equal(res.ok, true);
    pipes.push(res.machine!);
  }
  const ugA = engine.placeMachine('pipe_to_ground', 20, 10, 1).machine!; // surface port West -> links to pipe at (19,10)
  const tank = engine.placeMachine('storage_tank', 10, 14, 0).machine!;
  const pump = engine.placeMachine('pump', 16, 14, 0).machine!;
  const turbine = engine.placeMachine('steam_turbine', 24, 10, 1).machine!;
  const turbFeedPipe = engine.placeMachine('pipe', 23, 11, 0).machine!;

  engine.ensureFluidNetworkSynced();

  const scratch = {
    key: '',
    iconKind: 'item' as const,
    itemShape: 'ore' as const,
    machineType: '' as const,
    variantItemId: '',
    accentCss: '#38bdf8',
    warn: false,
    blacklist: false,
  };

  // 1. Empty pipe network shows NO fluid badge (immediately distinguishes dry vs filled pipes)
  for (const p of pipes) {
    assert.equal(populateCapytorioAltBadgeSpec(engine, p, scratch), false);
  }
  assert.equal(populateCapytorioAltBadgeSpec(engine, ugA, scratch), false);
  assert.equal(populateCapytorioAltBadgeSpec(engine, tank, scratch), false);

  // Connected dry Steam turbine shows warn_steam (not coal warn_fuel)
  assert.equal(populateCapytorioAltBadgeSpec(engine, turbine, scratch), true);
  assert.equal(scratch.iconKind, 'warn_steam');

  // 2. Fill pipe network with Crude oil -> spaced anchor pipes & underground pipe emit crisp 'fluid' crude_oil badges
  const pipeSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(pipes[0].id);
  engine.fluidNetwork.pushFluidToSegment(pipeSeg, 'crude_oil', 500, 25);

  const anchoredPipes = pipes.filter((p) => populateCapytorioAltBadgeSpec(engine, p, scratch));
  assert.ok(
    anchoredPipes.length >= 2 && anchoredPipes.length <= 4,
    `10-tile pipe run should show 2-4 spaced Alt fluid badges without spam, got ${anchoredPipes.length}`
  );
  // Check minimum 4-tile Manhattan spacing between anchors
  for (let i = 0; i < anchoredPipes.length; i++) {
    for (let j = i + 1; j < anchoredPipes.length; j++) {
      const dist = Math.abs(anchoredPipes[i].gx - anchoredPipes[j].gx) + Math.abs(anchoredPipes[i].gz - anchoredPipes[j].gz);
      assert.ok(dist >= 4, `Pipe Alt anchors must stay >= 4 tiles apart, got ${dist}`);
    }
  }
  assert.equal(populateCapytorioAltBadgeSpec(engine, anchoredPipes[0], scratch), true);
  assert.equal(scratch.iconKind, 'fluid');
  assert.equal(scratch.variantItemId, 'crude_oil');
  assert.equal(scratch.accentCss, CAPYTORIO_FLUID_SPECS.crude_oil.cssColor);

  // Underground pipe shows crude_oil badge too
  assert.equal(populateCapytorioAltBadgeSpec(engine, ugA, scratch), true);
  assert.equal(scratch.iconKind, 'fluid');
  assert.equal(scratch.variantItemId, 'crude_oil');

  // 3. Storage tank with Sulfuric acid shows sulfuric_acid fluid badge
  const tankSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(tank.id);
  engine.fluidNetwork.pushFluidToSegment(tankSeg, 'sulfuric_acid', 1000, 25);
  assert.equal(populateCapytorioAltBadgeSpec(engine, tank, scratch), true);
  assert.equal(scratch.iconKind, 'fluid');
  assert.equal(scratch.variantItemId, 'sulfuric_acid');
  assert.equal(scratch.accentCss, CAPYTORIO_FLUID_SPECS.sulfuric_acid.cssColor);

  // 4. Pump with Petroleum gas in output box shows petroleum_gas fluid badge
  const pumpOutSeg = engine.fluidNetwork.getMachineBoxSegment(pump.id, 1)!;
  engine.fluidNetwork.pushFluidToSegment(pumpOutSeg.segmentId, 'petroleum_gas', 100, 25);
  assert.equal(populateCapytorioAltBadgeSpec(engine, pump, scratch), true);
  assert.equal(scratch.iconKind, 'fluid');
  assert.equal(scratch.variantItemId, 'petroleum_gas');

  // 5. Single-tile pipe feeding Steam turbine with Steam always gets an anchor badge AND turbine switches to steam fluid icon
  const turbSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(turbFeedPipe.id);
  engine.fluidNetwork.pushFluidToSegment(turbSeg, 'steam', 250, 500);
  engine.fluidNetwork.step(0.1, Array.from(engine.machines.values()));
  assert.equal(populateCapytorioAltBadgeSpec(engine, turbFeedPipe, scratch), true);
  assert.equal(scratch.iconKind, 'fluid');
  assert.equal(scratch.variantItemId, 'steam');
  assert.equal(populateCapytorioAltBadgeSpec(engine, turbine, scratch), true);
  assert.equal(scratch.iconKind, 'fluid');
  assert.equal(scratch.variantItemId, 'steam');
});

test('Factorio 2.1.26 1:10 water-to-steam ratio: Boiler consumes 6/s Water -> 60/s Steam and Heat Exchanger consumes 10.3/s Water -> 103/s Steam', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // 1. Boiler (3x2, dir=0) at (10,10): water West port at (10,11), steam North port at (11,10).
  //    Storage tank (3x3, dir=0) has SE flange at (gx+2, gz+2) facing East & South:
  //    Water tank at (7,9) -> SE port (9,11) faces East into Boiler (10,11).
  //    Steam tank at (9,6) -> SE port (11,8) faces South into pipe (11,9) -> Boiler (11,10).
  assert.equal(engine.placeMachine('boiler', 10, 10, 0).ok, true);
  assert.equal(engine.placeMachine('storage_tank', 7, 9, 0).ok, true); // West water tank
  assert.equal(engine.placeMachine('pipe', 11, 9, 0).ok, true);
  assert.equal(engine.placeMachine('storage_tank', 9, 6, 0).ok, true); // North steam tank
  const boiler = engine.getMachineAt(10, 10)!;
  const waterTank = engine.getMachineAt(7, 9)!;
  const steamTank = engine.getMachineAt(9, 6)!;
  boiler.fuelTimer = 20;

  engine.ensureFluidNetworkSynced();
  const wSegId = engine.fluidNetwork.getPrimarySegmentIdForMachine(waterTank.id);
  const sSegId = engine.fluidNetwork.getPrimarySegmentIdForMachine(steamTank.id);
  assert.ok(wSegId > 0 && sSegId > 0 && wSegId !== sSegId, 'Water and steam segments are distinct');

  const initialWater = 100;
  engine.fluidNetwork.pushFluidToSegment(wSegId, 'water', initialWater, 15);
  for (let i = 0; i < 10; i++) {
    engine.step(0.1); // 1.0 second
  }
  const waterAfter1s = engine.fluidNetwork.getMachineBoxSegment(waterTank.id, 0)?.amount ?? 0;
  const steamSeg1s = engine.fluidNetwork.getMachineBoxSegment(steamTank.id, 0);
  const waterConsumed = initialWater - waterAfter1s;
  const steamProduced = steamSeg1s?.amount ?? 0;
  assert.ok(
    Math.abs(waterConsumed - 6.0) < 0.05,
    `Boiler must consume 6.0/s Water at full load, consumed ${waterConsumed.toFixed(3)}`
  );
  assert.ok(
    Math.abs(steamProduced - 60.0) < 0.1,
    `Boiler must produce 60.0/s 165 C Steam at full load, produced ${steamProduced.toFixed(3)}`
  );
  assert.equal(steamSeg1s?.temperature, 165);

  // Water-limited 1:10 check: exactly 1.0 Water produces exactly 10.0 Steam
  engine.fluidNetwork.flushSegment(wSegId);
  engine.fluidNetwork.flushSegment(sSegId);
  engine.fluidNetwork.pushFluidToSegment(wSegId, 'water', 1.0, 15);
  for (let i = 0; i < 5; i++) engine.step(0.1);
  const limitedSteam = engine.fluidNetwork.getMachineBoxSegment(steamTank.id, 0)?.amount ?? 0;
  assert.ok(
    Math.abs(limitedSteam - 10.0) < 0.05,
    `1.0 Water must yield 10.0 Steam (1:10 ratio), got ${limitedSteam.toFixed(3)}`
  );

  // 2. Heat Exchanger (3x2, dir=0) powered by hot Nuclear Reactor + Heat Pipe: 10.3/s Water -> 103/s 500 C Steam
  assert.equal(engine.placeMachine('heat_exchanger', 24, 10, 0).ok, true);
  assert.equal(engine.placeMachine('storage_tank', 21, 9, 0).ok, true); // West water tank -> SE port (23,11)
  assert.equal(engine.placeMachine('pipe', 25, 9, 0).ok, true);
  assert.equal(engine.placeMachine('storage_tank', 23, 6, 0).ok, true); // North steam tank -> SE port (25,8)
  assert.equal(engine.placeMachine('heat_pipe', 25, 12, 0).ok, true);
  assert.equal(engine.placeMachine('nuclear_reactor', 23, 13, 0).ok, true); // 5x5 [23..27, 13..17], North center port at (25,13)
  const hx = engine.getMachineAt(24, 10)!;
  const hxWaterTank = engine.getMachineAt(21, 9)!;
  const hxSteamTank = engine.getMachineAt(23, 6)!;
  const reactor = engine.getMachineAt(23, 13)!;
  reactor.inputBuffer.uranium_fuel_cell = 2;
  // Pre-heat reactor, pipe, and heat exchanger to 900 C so full 10 MW heat is immediately available
  engine.ensureHeatNetworkSynced();
  engine.ensureFluidNetworkSynced();
  reactor.temperatureC = 900;
  hx.temperatureC = 900;
  engine.heatNetwork.markDirty();
  engine.ensureHeatNetworkSynced();
  for (let i = 0; i < 200; i++) {
    engine.step(0.1);
    if ((hx.temperatureC ?? 15) >= 650) break;
  }
  assert.ok((hx.temperatureC ?? 15) >= 550, `Heat exchanger warmed above 550 C (got ${hx.temperatureC})`);

  const hxWSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(hxWaterTank.id);
  const hxSSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(hxSteamTank.id);
  engine.fluidNetwork.flushSegment(hxWSeg);
  engine.fluidNetwork.flushSegment(hxSSeg);
  engine.fluidNetwork.pushFluidToSegment(hxWSeg, 'water', 200, 15);

  for (let i = 0; i < 10; i++) {
    engine.step(0.1); // 1.0 second
  }
  const hxWaterConsumed = 200 - (engine.fluidNetwork.getMachineBoxSegment(hxWaterTank.id, 0)?.amount ?? 0);
  const hxSteamSeg = engine.fluidNetwork.getMachineBoxSegment(hxSteamTank.id, 0);
  const hxSteamProduced = hxSteamSeg?.amount ?? 0;
  assert.ok(
    Math.abs(hxWaterConsumed - 10.3) < 0.2,
    `Heat exchanger must consume ~10.3/s Water at full load, consumed ${hxWaterConsumed.toFixed(3)}`
  );
  assert.ok(
    Math.abs(hxSteamProduced - 103.0) < 1.0,
    `Heat exchanger must produce ~103/s 500 C Steam at full load, produced ${hxSteamProduced.toFixed(3)}`
  );
  assert.ok(
    Math.abs(hxSteamProduced / Math.max(1e-6, hxWaterConsumed) - 10.0) < 0.05,
    `Heat exchanger Steam:Water ratio must be exactly 10:1`
  );
  assert.ok(
    Math.abs((hxSteamSeg?.temperature ?? 0) - 500) < 0.01,
    `Heat exchanger steam temperature must be 500 C, got ${hxSteamSeg?.temperature}`
  );
});

test('Selecting an underground pipe highlights its fluid network segment and shows its connected partner pipe', () => {
  // 1. Highlight color helper lifts empty networks to cyan and dark crude oil to luminous violet
  assert.equal(resolveFluidHighlightColorHex(null), 0x38bdf8);
  assert.equal(resolveFluidHighlightColorHex('crude_oil'), 0xa855f7);
  assert.equal(resolveFluidHighlightColorHex('water'), CAPYTORIO_FLUID_SPECS.water.colorHex);

  const engine = new CapytorioFactoryEngine();
  unlockAllTechs(engine);
  givePocketItems(engine, {
    pipe: 30,
    pipe_to_ground: 12,
    storage_tank: 2,
  });

  // Build Network A (6 entities):
  // pipe(10,10) -> ugA1(11,10, dir=1 East) === ugA2(15,10, dir=3 West) -> pipe(16,10)
  //             -> ugA3(17,10, dir=1 East) === ugA4(20,10, dir=3 West)
  assert.equal(engine.placeMachine('pipe', 10, 10, 0).ok, true);
  assert.equal(engine.placeMachine('pipe_to_ground', 11, 10, 1).ok, true);
  assert.equal(engine.placeMachine('pipe_to_ground', 15, 10, 3).ok, true);
  assert.equal(engine.placeMachine('pipe', 16, 10, 0).ok, true);
  assert.equal(engine.placeMachine('pipe_to_ground', 17, 10, 1).ok, true);
  assert.equal(engine.placeMachine('pipe_to_ground', 20, 10, 3).ok, true);

  // Build disconnected Network B (2 entities) nearby so we confirm highlight isolation:
  assert.equal(engine.placeMachine('pipe', 10, 14, 0).ok, true);
  assert.equal(engine.placeMachine('pipe_to_ground', 11, 14, 1).ok, true); // unpaired!

  engine.ensureFluidNetworkSynced();
  const ugA1 = engine.getMachineAt(11, 10);
  const ugA2 = engine.getMachineAt(15, 10);
  const ugUnpaired = engine.getMachineAt(11, 14);
  assert.ok(ugA1 && ugA2 && ugUnpaired);

  const segA = engine.fluidNetwork.getPrimarySegmentIdForMachine(ugA1.id);
  const segB = engine.fluidNetwork.getPrimarySegmentIdForMachine(ugUnpaired.id);
  assert.ok(segA > 0 && segB > 0 && segA !== segB);
  assert.equal(engine.fluidNetwork.getSegmentBoxes(segA).length, 6);
  assert.equal(engine.fluidNetwork.getSegmentBoxes(segB).length, 2);

  // Inject water into Network A so highlight uses water fluid metadata
  engine.fluidNetwork.pushFluidToSegment(segA, 'water', 250, 15);

  // Verify symmetric partner lookup
  const partnerOfA1 = engine.fluidNetwork.getUndergroundPipePartner(ugA1.id);
  assert.ok(partnerOfA1);
  assert.equal(partnerOfA1.partnerMachineId, ugA2.id);
  assert.equal(partnerOfA1.partnerGx, 15);
  assert.equal(partnerOfA1.partnerGz, 10);
  assert.equal(partnerOfA1.spanTiles, 4);
  assert.equal(partnerOfA1.dir, 1);

  const partnerOfA2 = engine.fluidNetwork.getUndergroundPipePartner(ugA2.id);
  assert.ok(partnerOfA2);
  assert.equal(partnerOfA2.partnerMachineId, ugA1.id);
  assert.equal(partnerOfA2.partnerGx, 11);
  assert.equal(partnerOfA2.partnerGz, 10);
  assert.equal(partnerOfA2.spanTiles, 4);
  assert.equal(partnerOfA2.dir, 3);

  assert.equal(engine.fluidNetwork.getUndergroundPipePartner(ugUnpaired.id), null);

  // Verify inspectTileSnapshot carries undergroundPipePartner for paired & unpaired pipes
  const snapA1 = engine.inspectTileSnapshot(11, 10);
  assert.deepEqual(snapA1.machine?.undergroundPipePartner, {
    gx: 15,
    gz: 10,
    spanTiles: 4,
    dir: 1,
  });
  const snapUnpaired = engine.inspectTileSnapshot(11, 14);
  assert.equal(snapUnpaired.machine?.undergroundPipePartner, null);

  // Verify 3D FluidPipeRenderer highlights ONLY Network A + shows partner ring at (15, 10) even with Alt-mode OFF
  const renderer = new Capytorio3DRenderer();
  try {
    engine.altModeEnabled = false;
    engine.selectedTool = 'mine';
    engine.inspectTileAt(11, 10);
    // Move cursor far away to ensure inspected underground pipe stays pinned
    engine.hoveredGx = 2;
    engine.hoveredGz = 2;

    const camX = capytorioGridToWorldX(15);
    const camZ = capytorioGridToWorldZ(10);
    renderer.sync(engine, camX, camZ, 0.016, 1.25, true, 26);

    const fpr = renderer.fluidPipeRenderer;
    assert.equal(fpr.activeFocus.active, true);
    assert.equal(fpr.activeFocus.mode, 'selected');
    assert.equal(fpr.activeFocus.segmentId, segA);
    assert.equal(fpr.activeFocus.fluidId, 'water');
    assert.equal(fpr.activeFocus.hasPartner, true);
    assert.equal(fpr.activeFocus.partnerGx, 15);
    assert.equal(fpr.activeFocus.partnerGz, 10);
    assert.equal(
      fpr.highlightedTileCount,
      6,
      'Only the 6 entities in Network A must be highlighted (Network B excluded)'
    );
    assert.ok(fpr.highlightedConduitCount >= 6, 'Pipe & underground pipe conduit spines must glow');
    assert.equal(
      fpr.highlightedTunnelDashCount,
      4 * 2 + 3 * 2,
      'Both underground spans in Network A (4-tile active pair + 3-tile secondary pair) must show 3D dashes'
    );
    assert.equal(fpr.partnerHighlightVisible, true);

    const partnerRing = (fpr as unknown as { partnerRingMesh: THREE.Mesh }).partnerRingMesh;
    assert.equal(partnerRing.visible, true);
    assert.ok(Math.abs(partnerRing.position.x - capytorioGridToWorldX(15)) < 1e-4);
    assert.ok(Math.abs(partnerRing.position.z - capytorioGridToWorldZ(10)) < 1e-4);

    // Selecting the unpaired underground pipe highlights Network B (2 tiles) with NO partner beacon
    engine.inspectTileAt(11, 14);
    renderer.sync(engine, camX, camZ, 0.016, 1.5, true, 26);
    assert.equal(fpr.activeFocus.active, true);
    assert.equal(fpr.activeFocus.mode, 'selected');
    assert.equal(fpr.activeFocus.segmentId, segB);
    assert.equal(fpr.activeFocus.hasPartner, false);
    assert.equal(fpr.highlightedTileCount, 2);
    assert.equal(fpr.partnerHighlightVisible, false);

    // Placement preview: holding `pipe_to_ground` aligned with unpaired (11,14, dir=1 East) from (16,14, dir=3 West)
    // highlights Network B and shows the existing partner at (11,14)
    engine.clearInspection();
    engine.selectedTool = 'pipe_to_ground';
    engine.selectedDir = 3; // West toward (11, 14)
    engine.hoveredGx = 16;
    engine.hoveredGz = 14;
    renderer.sync(engine, camX, camZ, 0.016, 2.0, true, 26);
    assert.equal(fpr.activeFocus.active, true);
    assert.equal(fpr.activeFocus.mode, 'placement_preview');
    assert.equal(fpr.activeFocus.segmentId, segB);
    assert.equal(fpr.activeFocus.hasPartner, true);
    assert.equal(fpr.activeFocus.partnerGx, 11);
    assert.equal(fpr.activeFocus.partnerGz, 14);
    assert.equal(fpr.highlightedTileCount, 2);
    assert.equal(fpr.partnerHighlightVisible, true);
    assert.ok(Math.abs(partnerRing.position.x - capytorioGridToWorldX(11)) < 1e-4);
    assert.ok(Math.abs(partnerRing.position.z - capytorioGridToWorldZ(14)) < 1e-4);

    // Interrupting same-direction pipe blocks partner preview
    assert.equal(engine.placeMachine('pipe_to_ground', 14, 14, 3).ok, true);
    engine.ensureFluidNetworkSynced();
    assert.equal(
      engine.fluidNetwork.findUndergroundPipePartnerPreview(16, 14, 3),
      null,
      'Same-direction interrupting underground pipe at (14,14) must block preview from (16,14) to (11,14)'
    );

    // Clearing selection & switching off fluid tool clears all highlights cleanly
    engine.clearInspection();
    engine.selectedTool = 'mine';
    engine.hoveredGx = 2;
    engine.hoveredGz = 2;
    renderer.sync(engine, camX, camZ, 0.016, 2.5, true, 26);
    assert.equal(fpr.activeFocus.active, false);
    assert.equal(fpr.highlightedTileCount, 0);
    assert.equal(fpr.highlightedConduitCount, 0);
    assert.equal(fpr.highlightedTunnelDashCount, 0);
    assert.equal(fpr.partnerHighlightVisible, false);
  } finally {
    renderer.dispose();
  }

  // Verify HUD & Entity Info Panel render connected partner readouts
  const infoPanelSrc =
    readFileSync(
      resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
      'utf8'
    ) +
    '\n' +
    readFileSync(
      resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioEntityInfoFluidChestSection.tsx'),
      'utf8'
    );
  const hudSrc =
    readFileSync(
      resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
      'utf8'
    ) +
    '\n' +
    readFileSync(
      resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );
  assert.ok(
    infoPanelSrc.includes('data-testid="capytorio-info-ug-pipe-partner"'),
    'CapytorioEntityInfoPanel must render linked underground pipe readout'
  );
  assert.ok(
    hudSrc.includes('data-testid="capytorio-modal-ug-pipe-partner"'),
    'CapytorioHud full inspector modal must render linked underground pipe readout'
  );
});

test('Smart-dragging Pipe to ground places paired entry/exit with automatic exit rotation, pipe fast-replace, pull-back restore, chaining, and hover auto-orient', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  unlockAllTechs(engine);
  givePocketItems(engine, {
    pipe: 40,
    pipe_to_ground: 20,
  });

  // 1. Smart drag across empty tiles in all 4 cardinal directions auto-rotates exit to opposite(travelDir)
  const dirCases: Array<{
    name: string;
    sx: number;
    sz: number;
    ex: number;
    ez: number;
    expectedEntryDir: CapytorioDirection;
    expectedExitDir: CapytorioDirection;
  }> = [
    { name: 'East', sx: -12, sz: -12, ex: -7, ez: -12, expectedEntryDir: 1, expectedExitDir: 3 },
    { name: 'West', sx: -7, sz: -10, ex: -12, ez: -10, expectedEntryDir: 3, expectedExitDir: 1 },
    { name: 'South', sx: -16, sz: -14, ex: -16, ez: -9, expectedEntryDir: 2, expectedExitDir: 0 },
    { name: 'North', sx: -18, sz: -9, ex: -18, ez: -14, expectedEntryDir: 0, expectedExitDir: 2 },
  ];

  for (const tc of dirCases) {
    const ugBefore = engine.getPocketItemCount('pipe_to_ground');
    const sess = engine.createSmartUndergroundPipeDragSession('pipe_to_ground', tc.sx, tc.sz, false);
    assert.ok(sess, `${tc.name}: must create SmartUndergroundPipeDragSession`);
    assert.equal(sess.entryPlaced, false, `${tc.name}: defers entry placement until first drag step`);

    const step1 = engine.stepSmartUndergroundPipeDrag(sess, tc.ex, tc.ez);
    assert.equal(step1.changed, true, `${tc.name}: drag step must place entry + exit`);
    assert.equal(step1.appliedDir, tc.expectedExitDir, `${tc.name}: appliedDir must match exitDir`);

    const entryM = engine.getMachineAt(tc.sx, tc.sz);
    const exitM = engine.getMachineAt(tc.ex, tc.ez);
    assert.ok(entryM && exitM, `${tc.name}: entry and exit must exist`);
    assert.equal(entryM.variantItemId, 'pipe_to_ground');
    assert.equal(exitM.variantItemId, 'pipe_to_ground');
    assert.equal(entryM.dir, tc.expectedEntryDir, `${tc.name}: entry must face travelDir`);
    assert.equal(exitM.dir, tc.expectedExitDir, `${tc.name}: exit must auto-rotate to opposite(travelDir)`);

    engine.ensureFluidNetworkSynced();
    const partner = engine.fluidNetwork.getUndergroundPipePartner(entryM.id);
    assert.ok(partner, `${tc.name}: entry and exit must immediately pair in fluidNetwork`);
    assert.equal(partner.partnerMachineId, exitM.id);
    assert.equal(
      engine.getPocketItemCount('pipe_to_ground'),
      ugBefore - 2,
      `${tc.name}: must consume exactly 2 pipe_to_ground`
    );
  }

  // 2. Smart drag along a straight line of regular pipes (gx=4..10, gz=10) + perpendicular branch at (7,11)
  for (let gx = 4; gx <= 10; gx++) {
    assert.equal(engine.placeMachine('pipe', gx, 10, 0).ok, true);
  }
  // Add a T-branch South off (7,10) so we verify straight-only cleanup preserves branches
  assert.equal(engine.placeMachine('pipe', 7, 11, 0).ok, true);

  const pipesBefore = engine.getPocketItemCount('pipe');
  const ugBeforePipeDrag = engine.getPocketItemCount('pipe_to_ground');

  engine.beginHistoryBatch('Smart underground pipe');
  const pipeSess = engine.createSmartUndergroundPipeDragSession('pipe_to_ground', 4, 10, false)!;
  for (let gx = 5; gx <= 9; gx++) {
    const r = engine.stepSmartUndergroundPipeDrag(pipeSess, gx, 10);
    assert.equal(r.changed, true);
  }
  assert.equal(engine.getMachineAt(4, 10)?.variantItemId, 'pipe_to_ground');
  assert.equal(engine.getMachineAt(4, 10)?.dir, 1, 'Entry faces East');
  assert.equal(engine.getMachineAt(9, 10)?.variantItemId, 'pipe_to_ground');
  assert.equal(engine.getMachineAt(9, 10)?.dir, 3, 'Exit auto-rotated West');
  assert.equal(engine.getMachineAt(5, 10), undefined, 'Straight intermediate pipe (5,10) cleared');
  assert.equal(engine.getMachineAt(6, 10), undefined, 'Straight intermediate pipe (6,10) cleared');
  assert.equal(engine.getMachineAt(7, 10)?.variantItemId, 'pipe', 'Perpendicular T-branch junction at (7,10) preserved');
  assert.equal(engine.getMachineAt(8, 10), undefined, 'Straight intermediate pipe (8,10) cleared');
  assert.equal(engine.getMachineAt(10, 10)?.variantItemId, 'pipe', 'Pipe past exit stays intact');
  assert.equal(
    engine.getPocketItemCount('pipe_to_ground'),
    ugBeforePipeDrag - 2,
    'Sliding exit consumes only 2 pipe_to_ground total'
  );
  assert.equal(
    engine.getPocketItemCount('pipe'),
    pipesBefore + 5,
    'All 5 replaced/cleared straight pipes (4,5,6,8,9) refunded cleanly'
  );

  // Pull back shorter to (6,10) before releasing -> pipes at (8,10) & (9,10) restore cleanly!
  const pullBack = engine.stepSmartUndergroundPipeDrag(pipeSess, 6, 10);
  assert.equal(pullBack.changed, true);
  assert.equal(engine.getMachineAt(6, 10)?.variantItemId, 'pipe_to_ground');
  assert.equal(engine.getMachineAt(6, 10)?.dir, 3);
  assert.equal(engine.getMachineAt(8, 10)?.variantItemId, 'pipe', 'Pulled-back pipe (8,10) restored');
  assert.equal(engine.getMachineAt(9, 10)?.variantItemId, 'pipe', 'Pulled-back pipe (9,10) restored');
  assert.equal(engine.getMachineAt(5, 10), undefined);
  engine.commitHistoryBatch();

  // Single Undo reverts the entire smart underground pipe drag and restores every regular pipe!
  assert.equal(engine.undoLastAction().ok, true);
  for (let gx = 4; gx <= 10; gx++) {
    assert.equal(engine.getMachineAt(gx, 10)?.variantItemId, 'pipe', `Undo restores regular pipe at (${gx},10)`);
  }

  // 3. Dragging directly OUT from an already-placed pipe_to_ground entry places only the opposite-facing exit!
  assert.equal(engine.placeMachine('pipe', 4, 15, 0).ok, true);
  assert.equal(engine.placeMachine('pipe_to_ground', 5, 15, 1).ok, true); // surface West connects to (4,15), tunnel East
  const ugBeforeExisting = engine.getPocketItemCount('pipe_to_ground');
  const fromExistingSess = engine.createSmartUndergroundPipeDragSession('pipe_to_ground', 5, 15, false)!;
  assert.equal(fromExistingSess.anchoredOnExistingEntry, true);
  assert.equal(fromExistingSess.existingEntryLocked, true);

  // Dragging backward (West) off a surface-connected entry does nothing (preserves connection)
  const backRes = engine.stepSmartUndergroundPipeDrag(fromExistingSess, 3, 15);
  assert.equal(backRes.changed, false);
  assert.equal(engine.getMachineAt(5, 15)?.dir, 1);

  // Dragging forward (East) to (11,15) places ONLY the exit rotated West (dir=3) and pairs them!
  const fwdRes = engine.stepSmartUndergroundPipeDrag(fromExistingSess, 11, 15);
  assert.equal(fwdRes.changed, true);
  const existEntry = engine.getMachineAt(5, 15)!;
  const existExit = engine.getMachineAt(11, 15)!;
  assert.equal(existExit.variantItemId, 'pipe_to_ground');
  assert.equal(existExit.dir, 3, 'Exit dragged out of existing East entry auto-rotates to West');
  assert.equal(engine.getPocketItemCount('pipe_to_ground'), ugBeforeExisting - 1);
  engine.ensureFluidNetworkSynced();
  assert.equal(engine.fluidNetwork.getUndergroundPipePartner(existEntry.id)?.partnerMachineId, existExit.id);

  // 4. Dragging straight past 10-tile maxSpan chains cleanly into a second flush-connected pair!
  const chainSess = engine.createSmartUndergroundPipeDragSession('pipe_to_ground', 2, 20, false)!;
  // Drag first to maxSpan=10 at (12,20), then continue past to (16,20)
  assert.equal(engine.stepSmartUndergroundPipeDrag(chainSess, 12, 20).changed, true);
  assert.equal(engine.stepSmartUndergroundPipeDrag(chainSess, 16, 20).changed, true);
  const c1 = engine.getMachineAt(2, 20)!;
  const c2 = engine.getMachineAt(12, 20)!;
  const c3 = engine.getMachineAt(13, 20)!;
  const c4 = engine.getMachineAt(16, 20)!;
  assert.equal(c1.dir, 1);
  assert.equal(c2.dir, 3);
  assert.equal(c3.dir, 1);
  assert.equal(c4.dir, 3);
  engine.ensureFluidNetworkSynced();
  const seg1 = engine.fluidNetwork.getPrimarySegmentIdForMachine(c1.id);
  assert.equal(engine.fluidNetwork.getPrimarySegmentIdForMachine(c2.id), seg1);
  assert.equal(engine.fluidNetwork.getPrimarySegmentIdForMachine(c3.id), seg1);
  assert.equal(engine.fluidNetwork.getPrimarySegmentIdForMachine(c4.id), seg1);

  // 5. Hover auto-orientation snaps selectedDir toward nearest unpaired underground pipe
  assert.equal(engine.placeMachine('pipe_to_ground', 20, 4, 2).ok, true); // facing South
  engine.selectedTool = 'pipe_to_ground';
  engine.selectedDir = 1; // currently facing wrong way (East)
  assert.equal(engine.autoOrientUndergroundPipeForTile(20, 9), true);
  assert.equal(engine.selectedDir, 0, 'Hovering South of a South-facing unpaired entry snaps selectedDir North');

  // 6. Verify wiring contracts across CapyGameView, PlayStyleManager, and CapytorioPlayController
  const viewSrc = readFileSync(resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'), 'utf8');
  const psmSrc = readFileSync(resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'), 'utf8');
  const ctrlSrc = readFileSync(
    resolve(process.cwd(), 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
    'utf8'
  );
  assert.ok(viewSrc.includes('isCapytorioUndergroundPipeToolSelected()'));
  assert.ok(psmSrc.includes('activeSmartUndergroundPipeDragSession'));
  assert.ok(ctrlSrc.includes('autoOrientUndergroundPipeForTile'));
  assert.ok(ctrlSrc.includes('stepSmartUndergroundPipeDrag'));
});

test('Pump docking with Fluid Wagon never voids disallowed water into an empty oil-only Flamethrower turret segment', () => {
  const railNetwork = new CapytorioRailNetwork();
  const engine = new CapytorioFactoryEngine(null, { railNetwork });
  engine.freeBuildMode = true;

  // Lay East-West ground track at gz=10 and park a Fluid Wagon at (10, 10) loaded with 1000 water
  for (let gx = 4; gx <= 18; gx += 2) {
    assert.ok(railNetwork.placeRail(gx, 10, 4, false));
  }
  const train = railNetwork.placeRollingStock('fluid_wagon', 10, 10, false);
  assert.ok(train);
  const wagon = train!.cars[0];
  railNetwork.transferFluidWithWagon(train!.id, wagon.id, 'load', 'water', 1000, 15);
  assert.equal(wagon.fluidId, 'water');
  assert.equal(wagon.fluidAmount, 1000);

  // Place powered 1x2 Pump at (10, 12..13) facing South (dir=2) so behindGx/Gz = (10, 11) docks the wagon
  // and output connects South via pipe at (10, 14) -> Flamethrower turret at (11, 12..14) rear West oil port at (11, 14)
  assert.equal(engine.placeMachine('substation', 6, 14, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 3, 14, 0).ok, true);
  assert.equal(engine.placeMachine('pump', 10, 12, 2).ok, true);
  assert.equal(engine.placeMachine('pipe', 10, 14, 0).ok, true);
  const ftRes = engine.placeMachine('flamethrower_turret', 11, 12, 0);
  assert.equal(ftRes.ok, true, 'Flamethrower turret places cleanly with West rear port at (11, 14) facing pipe (10, 14)');
  engine.ensureFluidNetworkSynced();

  const ftSeg = engine.fluidNetwork.getMachineBoxSegment(ftRes.machine!.id, 0);
  assert.ok(ftSeg);
  assert.ok(ftSeg!.allowedFluidIds?.includes('light_oil'));
  assert.equal(ftSeg!.allowedFluidIds?.includes('water'), false);

  for (let i = 0; i < 10; i++) {
    engine.step(0.1);
  }
  assert.equal(
    wagon.fluidAmount,
    1000,
    'Disallowed water must NOT be deducted or voided from Fluid Wagon when unloading into an oil-only Flamethrower segment'
  );
  assert.equal(wagon.fluidId, 'water');
  assert.equal(ftSeg!.fluidId, null, 'Empty oil-only Flamethrower segment must reject water');
  assert.equal(ftSeg!.amount, 0);

  // Replace wagon contents with allowed light_oil -> pump transfers cleanly with exact fluid conservation
  railNetwork.transferFluidWithWagon(train!.id, wagon.id, 'unload', 'water', 1000);
  railNetwork.transferFluidWithWagon(train!.id, wagon.id, 'load', 'light_oil', 1000, 25);
  for (let i = 0; i < 5; i++) {
    engine.step(0.1);
  }
  assert.equal(ftSeg!.fluidId, 'light_oil', 'Flamethrower segment must accept allowed light_oil from Fluid Wagon');
  assert.ok(ftSeg!.amount > 0, 'Pump must transfer allowed light_oil into Flamethrower segment');
  assert.ok(
    Math.abs((wagon.fluidAmount ?? 0) + ftSeg!.amount - 1000) < 1e-3,
    'Total fluid across wagon and segment must be strictly conserved'
  );
});

test('PR 2 (FFF-442): Pumpjack & asymmetric fluid port mirroring, diagonal flamethrower L-ports, and single-buffer boiler passthrough filter', () => {
  // 1. Pumpjack corner nozzle mirrors across 3x3 centerline: (2,0) <-> (0,0)
  const pjDefault = getMachineFluidBoxTemplates('drill', 'pumpjack', 10, 10, 0, undefined, 'capys_world', true, false);
  const pjFlipped = getMachineFluidBoxTemplates('drill', 'pumpjack', 10, 10, 0, undefined, 'capys_world', true, true);
  assert.equal(pjDefault[0].ports[0].gx, 12, 'Default North pumpjack corner nozzle at x+2');
  assert.equal(pjDefault[0].ports[0].gz, 10);
  assert.equal(pjFlipped[0].ports[0].gx, 10, 'Flipped North pumpjack corner nozzle mirrored to x+0');
  assert.equal(pjFlipped[0].ports[0].gz, 10);

  // 2. Oil refinery (5x5) Advanced Oil Processing: Water (x=1) & Crude (x=3) inputs and Heavy/Light/Petgas outputs mirror cleanly
  const refDef = getMachineFluidBoxTemplates('assembler', 'oil_refinery', 0, 0, 0, 'advanced_oil_processing', 'capys_world', true, false);
  const refFlip = getMachineFluidBoxTemplates('assembler', 'oil_refinery', 0, 0, 0, 'advanced_oil_processing', 'capys_world', true, true);
  assert.equal(refDef.find((b) => b.filterFluidId === 'water')!.ports[0].gx, 1);
  assert.equal(refDef.find((b) => b.filterFluidId === 'crude_oil')!.ports[0].gx, 3);
  assert.equal(refFlip.find((b) => b.filterFluidId === 'water')!.ports[0].gx, 3);
  assert.equal(refFlip.find((b) => b.filterFluidId === 'crude_oil')!.ports[0].gx, 1);
  assert.equal(refDef.find((b) => b.filterFluidId === 'heavy_oil')!.ports[0].gx, 0);
  assert.equal(refDef.find((b) => b.filterFluidId === 'petroleum_gas')!.ports[0].gx, 4);
  assert.equal(refFlip.find((b) => b.filterFluidId === 'heavy_oil')!.ports[0].gx, 4);
  assert.equal(refFlip.find((b) => b.filterFluidId === 'petroleum_gas')!.ports[0].gx, 0);

  // 3. Chemical plant (3x3) mirrors its 2 input and 2 output ports left <-> right
  const chemDef = getMachineFluidBoxTemplates('assembler', 'chemical_plant', 0, 0, 0, 'heavy_oil_cracking', 'capys_world', true, false);
  const chemFlip = getMachineFluidBoxTemplates('assembler', 'chemical_plant', 0, 0, 0, 'heavy_oil_cracking', 'capys_world', true, true);
  assert.equal(chemDef[0].ports[0].gx, 0);
  assert.equal(chemDef[1].ports[0].gx, 2);
  assert.equal(chemFlip[0].ports[0].gx, 2);
  assert.equal(chemFlip[1].ports[0].gx, 0);

  // 4. Diagonal Flamethrower Turret (NE = 1) rear-corner L-junction passthrough ports at (0, 2) facing West & South
  const ftNE = getMachineFluidBoxTemplates('chest', 'flamethrower_turret', 10, 10, 0, undefined, 'capys_world', true, false, 1);
  assert.equal(ftNE.length, 1);
  assert.equal(ftNE[0].role, 'passthrough');
  assert.deepEqual(
    ftNE[0].ports.map((p) => [p.gx, p.gz, p.outDir]),
    [
      [10, 12, 3],
      [10, 12, 2],
    ]
  );

  // 5. Single-buffer boiler water passthrough blocks lubricant & crude_oil (zero hidden double-buffer)
  const net = new CapytorioFluidNetwork();
  const pipeL: FluidMachineRef = { id: 1, type: 'chest', variantItemId: 'pipe', gx: 9, gz: 11, dir: 0, fuelTimer: 0 };
  const boiler: FluidMachineRef = { id: 2, type: 'boiler', variantItemId: 'boiler', gx: 10, gz: 10, dir: 0, fuelTimer: 10 };
  const pipeR: FluidMachineRef = { id: 3, type: 'chest', variantItemId: 'pipe', gx: 13, gz: 11, dir: 0, fuelTimer: 0 };
  pipeL.fluidBoxes = [{ fluidId: 'lubricant', amount: 80, temperature: 25 }];
  net.rebuild([pipeL, boiler, pipeR]);
  net.step(0.5, [pipeL, boiler, pipeR]);
  const segL = net.getMachineBoxSegment(1, 0)!;
  const segBoilerW = net.getMachineBoxSegment(2, 0)!;
  const segR = net.getMachineBoxSegment(3, 0)!;
  assert.notEqual(segL.segmentId, segBoilerW.segmentId, 'Lubricant pipe must NEVER merge into boiler water passthrough');
  assert.equal(segBoilerW.fluidId, null, 'Boiler water passthrough must remain free of lubricant');
  assert.equal(segR.fluidId, null, 'Lubricant must never sneak through boiler water passthrough to opposite pipe');
  assert.equal(segL.hasMixingWarning, true, 'Conflicting lubricant seam against boiler water passthrough must flag hasMixingWarning');
});

test('PR 2 (FFF-442): Bidirectional mixing lock + auto-merge after flush, unidirectional smoothie pipes, pump filter/check-valve, >12,000/s Legendary Foundry & direct pipe circuits', () => {
  // 1. Bidirectional non-merging mixing lock on indirect flip + immediate auto-merge on flushSegment
  const mixNet = new CapytorioFluidNetwork();
  const ref: FluidMachineRef = {
    id: 10,
    type: 'assembler',
    variantItemId: 'oil_refinery',
    gx: 10,
    gz: 10,
    dir: 0,
    recipeId: 'advanced_oil_processing',
    fuelTimer: 0,
    flipped: false,
  };
  // Inputs at North facing: default water at (11, 14) South -> pipe at (11, 15); crude_oil at (13, 14) South -> pipe at (13, 15)
  const pipeWater: FluidMachineRef = {
    id: 11,
    type: 'chest',
    variantItemId: 'pipe',
    gx: 11,
    gz: 15,
    dir: 0,
    fuelTimer: 0,
    fluidBoxes: [{ fluidId: 'water', amount: 90, temperature: 15 }],
  };
  const pipeCrude: FluidMachineRef = {
    id: 12,
    type: 'chest',
    variantItemId: 'pipe',
    gx: 13,
    gz: 15,
    dir: 0,
    fuelTimer: 0,
    fluidBoxes: [{ fluidId: 'crude_oil', amount: 90, temperature: 25 }],
  };
  mixNet.rebuild([ref, pipeWater, pipeCrude]);
  assert.equal(mixNet.hasMixingWarningForMachine(10), false);
  assert.equal(mixNet.getMachineBoxSegment(11, 0)!.segmentId, mixNet.getMachineBoxSegment(10, 0)!.segmentId);

  // Flip refinery in-place -> now crude_oil input faces water pipe (11) & water input faces crude_oil pipe (12)!
  ref.flipped = true;
  mixNet.rebuild([ref, pipeWater, pipeCrude]);
  assert.equal(mixNet.hasMixingWarningForMachine(11), true, 'Water pipe must flag hasMixingWarning when flipped refinery crude port meets it');
  assert.equal(mixNet.hasMixingWarningForMachine(12), true, 'Crude pipe must flag hasMixingWarning when flipped refinery water port meets it');
  assert.notEqual(
    mixNet.getMachineBoxSegment(11, 0)!.segmentId,
    mixNet.getMachineBoxSegment(10, 1)!.segmentId,
    'Conflicting bidirectional seam must stay unmerged'
  );
  const snapBeforeFlush = mixNet.getMachineFluidSnapshots(11)[0];
  assert.equal(snapBeforeFlush.hasMixingWarning, true);
  assert.equal(snapBeforeFlush.mixingConflictFluidId, 'crude_oil');

  // Flush the conflicting water pipe -> immediately auto-merges with refinery's crude_oil input port (box 1)!
  assert.equal(mixNet.flushSegment(mixNet.getMachineBoxSegment(11, 0)!.segmentId), true);
  assert.equal(mixNet.hasMixingWarningForMachine(11), false, 'Flushing conflicting pipe must clear warning and auto-merge');
  assert.equal(
    mixNet.getMachineBoxSegment(11, 0)!.segmentId,
    mixNet.getMachineBoxSegment(10, 1)!.segmentId,
    'Cleared pipe must auto-merge into refinery crude_oil input segment immediately after flush'
  );

  // Clicking "Flush Conflicting Fluid" directly on the flipped Oil refinery's water input box (box 0)
  // must clear the conflicting crude_oil pipe (12) across blockedMixingSeams and immediately auto-merge!
  assert.equal(mixNet.hasMixingWarningForMachine(12), true);
  assert.equal(mixNet.flushMachineFluid(10, 0), true);
  assert.equal(mixNet.hasMixingWarningForMachine(10), false, 'Flushing from flipped refinery box must clear refinery mixing warning');
  assert.equal(mixNet.hasMixingWarningForMachine(12), false, 'Flushing from flipped refinery box must clear conflicting pipe warning');
  assert.equal(
    mixNet.getMachineBoxSegment(12, 0)!.segmentId,
    mixNet.getMachineBoxSegment(10, 0)!.segmentId,
    'Conflicting pipe must auto-merge into refinery water input segment when flushed from the refinery'
  );

  // 2. Unidirectional smoothie pipe legality + pump filter & circuit-disabled check valve
  const smNet = new CapytorioFluidNetwork();
  const srcWater: FluidMachineRef = {
    id: 20,
    type: 'chest',
    variantItemId: 'storage_tank',
    gx: 0,
    gz: 0,
    dir: 0,
    fuelTimer: 0,
    fluidBoxes: [{ fluidId: 'water', amount: 1000, temperature: 15 }],
  };
  // Pump A at (3, 2) dir=1 (2x1 East) input at (3,2) West -> srcWater East flange (2,2), output at (4,2) East -> shared pipe (5,2)
  const pumpA: FluidMachineRef = {
    id: 21,
    type: 'chest',
    variantItemId: 'pump',
    gx: 3,
    gz: 2,
    dir: 1,
    fuelTimer: 0,
    powerSatisfaction01: 1.0,
    pumpFilterFluidId: 'water',
    circuitEnabled: true,
  };
  const sharedPipe: FluidMachineRef = {
    id: 22,
    type: 'chest',
    variantItemId: 'pipe',
    gx: 5,
    gz: 2,
    dir: 0,
    fuelTimer: 0,
  };
  const srcOil: FluidMachineRef = {
    id: 23,
    type: 'chest',
    variantItemId: 'storage_tank',
    gx: 8,
    gz: 2,
    dir: 0,
    fuelTimer: 0,
    fluidBoxes: [{ fluidId: 'crude_oil', amount: 1000, temperature: 25 }],
  };
  // Pump B at (6, 2) dir=3 (West): input at (7,2) East -> oil tank West flange (8,2), output at (6,2) West -> shared pipe (5,2)
  const pumpB: FluidMachineRef = {
    id: 24,
    type: 'chest',
    variantItemId: 'pump',
    gx: 6,
    gz: 2,
    dir: 3,
    fuelTimer: 0,
    powerSatisfaction01: 1.0,
    pumpFilterFluidId: 'crude_oil',
    circuitEnabled: false,
  };
  smNet.rebuild([srcWater, pumpA, sharedPipe, srcOil, pumpB]);
  // Check placement of a pump pushing crude_oil into an empty/unfiltered shared pipe is legal (smoothie pipe)
  assert.equal(smNet.hasMixingWarningForMachine(22), false, 'Unidirectional pump smoothie pipe must NOT trigger mixing lock');

  // Step with pumpA enabled & pumpB circuit-disabled -> water flows in, zero oil leaks from pumpB
  smNet.step(0.5, [srcWater, pumpA, sharedPipe, srcOil, pumpB]);
  const sharedSeg = smNet.getMachineBoxSegment(22, 0)!;
  assert.equal(sharedSeg.fluidId, 'water');
  assert.ok(sharedSeg.amount > 0, 'Enabled water-filtered pump must pump water into shared smoothie pipe');
  assert.equal(smNet.getMachineBoxSegment(23, 0)!.amount, 1000, 'Circuit-disabled pump must act as 100% leak-free check valve');

  // Switch pumpA off + drain/flush shared pipe + enable pumpB -> crude_oil flows cleanly into the exact same pipe!
  pumpA.circuitEnabled = false;
  smNet.flushSegment(sharedSeg.segmentId);
  pumpB.circuitEnabled = true;
  smNet.step(0.5, [srcWater, pumpA, sharedPipe, srcOil, pumpB]);
  assert.equal(sharedSeg.fluidId, 'crude_oil', 'After draining, second pump must sequentially pump crude_oil through same smoothie pipe');
  assert.ok(sharedSeg.amount > 0);

  // Unpowered pump must also act as a 100% leak-free check valve
  const beforeUnpowered = sharedSeg.amount;
  pumpB.powerSatisfaction01 = 0;
  smNet.step(0.5, [srcWater, pumpA, sharedPipe, srcOil, pumpB]);
  assert.equal(sharedSeg.amount, beforeUnpowered, 'Unpowered pump must transfer zero fluid');

  // 3. Buffer-volume-derived max flow & machine output scaling: Legendary beaconed Foundry > 12,000/s molten_iron!
  const fEngine = new CapytorioFactoryEngine();
  fEngine.freeBuildMode = true;
  unlockAllTechs(fEngine);
  fEngine.placeMachine('substation', -8, -8, 0);
  fEngine.placeMachine('substation', 0, 10, 0);
  fEngine.placeMachine('substation', 10, 6, 0);
  // High-capacity Legendary steam turbines (standalone fuel fallback) for 100% power satisfaction
  let turbinesPlaced = 0;
  for (let gx = -12; gx <= 12 && turbinesPlaced < 10; gx += 4) {
    const res = fEngine.placeMachine('steam_turbine', gx, 13, 0);
    if (res.ok && res.machine) {
      res.machine.quality = 'legendary';
      res.machine.fuelTimer = 1000;
      turbinesPlaced++;
    }
  }
  assert.ok(turbinesPlaced >= 6, `Expected >= 6 steam turbines placed (got ${turbinesPlaced})`);
  const foundry = fEngine.placeMachine('foundry', 0, 0, 0, 'iron_ore_melting').machine!;
  assert.ok(foundry, 'Foundry must place cleanly');
  foundry.quality = 'legendary';
  foundry.modules = [
    'productivity_module_3@legendary',
    'productivity_module_3@legendary',
    'productivity_module_3@legendary',
    'productivity_module_3@legendary',
  ];
  // Surround West, East, and South sides with 8 strictly non-overlapping Legendary speed beacons
  const beaconCoords: Array<[number, number]> = [
    [-3, -5],
    [-3, -2],
    [-3, 1],
    [-3, 4],
    [0, 5],
    [3, 5],
    [5, 2],
    [6, 5],
  ];
  for (const [bx, bz] of beaconCoords) {
    const b = fEngine.placeMachine('beacon', bx, bz, 0).machine!;
    assert.ok(b, `beacon at (${bx}, ${bz}) must place cleanly`);
    b.quality = 'legendary';
    b.modules = ['speed_module_3@legendary', 'speed_module_3@legendary'];
  }
  // Connect Foundry molten_iron output port (North-facing 5x5 -> out0 at (1, 0) North -> pipes (1..4, -1) -> storage_tank West flange at (5, -1))
  assert.equal(fEngine.placeMachine('pipe', 1, -1, 0).ok, true);
  assert.equal(fEngine.placeMachine('pipe', 2, -1, 0).ok, true);
  assert.equal(fEngine.placeMachine('pipe', 3, -1, 0).ok, true);
  assert.equal(fEngine.placeMachine('pipe', 4, -1, 0).ok, true);
  const tank = fEngine.placeMachine('storage_tank', 5, -1, 0).machine!;
  const tank2 = fEngine.placeMachine('storage_tank', 8, 1, 0).machine!;
  assert.ok(tank && tank2, 'Storage tanks must place cleanly');
  // Foundry molten_iron needs iron_ore + calcite; apply Space Age productivity research (+150% -> +300% cap)
  fEngine.techModifiers.recipeProductivityBonus.set('iron_ore_melting', 1.5);
  foundry.inputBuffer.iron_ore = 100000;
  foundry.inputBuffer.calcite = 10000;
  fEngine.ensureFluidNetworkSynced();
  // Step exactly 1.0 second (20 ticks x 0.05s)
  for (let t = 0; t < 20; t++) {
    fEngine.step(0.05);
  }
  const tankSeg = fEngine.fluidNetwork.getMachineBoxSegment(tank.id, 0)!;
  assert.ok(tankSeg, 'Downstream storage tanks must form a fluid segment');
  assert.equal(tankSeg.fluidId, 'molten_iron');
  assert.ok(
    tankSeg.amount > 12000,
    `Legendary beaconed Foundry must exceed 12,000/s molten_iron throughput without 6,000/s bottleneck (got ${tankSeg.amount.toFixed(1)}/s)`
  );

  // 4. Direct Red & Green circuit wire connections on pipe & pipe_to_ground broadcast live segment fluid total!
  const cEngine = new CapytorioFactoryEngine();
  cEngine.freeBuildMode = true;
  cEngine.placeMachine('substation', 0, -4, 0);
  cEngine.placeMachine('solar_panel', 4, -4, 0);
  const cPipe = cEngine.placeMachine('pipe', 2, 2, 0).machine!;
  const cUgA = cEngine.placeMachine('pipe_to_ground', 3, 2, 1).machine!;
  const cLamp = cEngine.placeMachine('small_lamp', 2, 3, 0).machine!;
  const cLamp2 = cEngine.placeMachine('small_lamp', 3, 3, 0).machine!;
  cEngine.ensureFluidNetworkSynced();
  const cSeg = cEngine.fluidNetwork.getMachineBoxSegment(cPipe.id, 0)!;
  cEngine.fluidNetwork.pushFluidToSegment(cSeg.segmentId, 'water', 142, 15);
  assert.equal(cEngine.connectCircuitWireAt(2, 2, 2, 3, 'red'), true, 'Red wire must connect directly to pipe');
  assert.equal(cEngine.connectCircuitWireAt(3, 2, 3, 3, 'green'), true, 'Green wire must connect directly to pipe_to_ground');
  cEngine.step(0.05);
  assert.equal(
    cEngine.circuitNetwork.getSignalValueForMachine(cLamp.id, 'water'),
    142,
    'Pipe red circuit wire must broadcast live segment fluid total (142 water)'
  );
  assert.equal(
    cEngine.circuitNetwork.getSignalValueForMachine(cLamp2.id, 'water'),
    142,
    'Pipe-to-ground green circuit wire must broadcast live segment fluid total (142 water)'
  );
  // Save/load preserves direct pipe circuit wires
  const cSaved = cEngine.serialize();
  const cRestored = new CapytorioFactoryEngine(cSaved);
  cRestored.step(0.05);
  assert.equal(cRestored.circuitNetwork.getSignalValueForMachine(cRestored.getMachineAt(2, 3)!.id, 'water'), 142);
  assert.equal(cRestored.circuitNetwork.getSignalValueForMachine(cRestored.getMachineAt(3, 3)!.id, 'water'), 142);
});

test('Factorio parity wave 2: heat_capacity thermodynamics, 15C steam zero-output, quality generators, recipe temperature bounds & v7 fluid temp range', () => {
  // 1. Canonical fluids.lua heat_capacity parsing
  assert.ok(Math.abs((CAPYTORIO_FLUID_SPECS.water.heatCapacityKj ?? 0) - 2.0) < 1e-6, 'water heat_capacity must be 2.0 kJ');
  assert.ok(Math.abs((CAPYTORIO_FLUID_SPECS.steam.heatCapacityKj ?? 0) - 0.2) < 1e-6, 'steam heat_capacity must be 0.2 kJ');
  assert.ok(Math.abs((CAPYTORIO_FLUID_SPECS.fusion_plasma.heatCapacityKj ?? 0) - 0.025) < 1e-6, 'fusion_plasma heat_capacity must be 0.025 kJ (25 J)');

  // 2. 15C steam produces exactly 0 MW and consumes 0 steam (no 0.05 floor)
  const coldEngine = new CapytorioFactoryEngine();
  coldEngine.freeBuildMode = true;
  coldEngine.placeMachine('substation', 0, -4, 0);
  const loadAsm = coldEngine.placeMachine('assembling_machine_1', 0, -1, 0).machine!;
  loadAsm.recipeId = 'iron_gear_wheel';
  loadAsm.inputBuffer.iron_plate = 100;
  const se = coldEngine.placeMachine('steam_engine', 4, 0, 0).machine!;
  // Steam engine (3x5, dir=0) has steam port on North (5, -1)
  coldEngine.placeMachine('pipe', 5, -1, 0);
  coldEngine.ensureFluidNetworkSynced();
  const seSeg = coldEngine.fluidNetwork.getMachineBoxSegment(se.id, 0)!;
  coldEngine.fluidNetwork.pushFluidToSegment(seSeg.segmentId, 'steam', 200, 15);
  const beforeSteam = seSeg.amount;
  coldEngine.step(0.5);
  assert.equal(se.steamSupplyMw, 0, '15C steam must produce exactly 0 MW');
  assert.equal(seSeg.amount, beforeSteam, '15C steam must not be wasted by an idle 0 MW Steam engine');

  // 3. Quality scaling on Solar Panel (Legendary 2.5x -> 150 kW) and Steam Turbine (Legendary 2.5x -> 14.55 MW)
  const qEngine = new CapytorioFactoryEngine();
  qEngine.freeBuildMode = true;
  qEngine.placeMachine('substation', 0, 0, 0);
  const legSolar = qEngine.placeMachine('solar_panel', 4, 0, 0).machine!;
  legSolar.quality = 'legendary';
  const legTurbine = qEngine.placeMachine('steam_turbine', -5, 0, 0).machine!;
  legTurbine.quality = 'legendary';
  // Connect pipe to steam_turbine North port (-4, -1) so hasExternalConnection is true
  qEngine.placeMachine('pipe', -4, -1, 0);
  // High load so turbine runs at full rated capacity
  for (let i = 0; i < 12; i++) {
    const r = qEngine.placeMachine('radar', -8 + i * 3, 6, 0).machine;
    if (r) r.quality = 'legendary';
  }
  qEngine.ensureFluidNetworkSynced();
  const turbSeg = qEngine.fluidNetwork.getMachineBoxSegment(legTurbine.id, 0)!;
  qEngine.fluidNetwork.pushFluidToSegment(turbSeg.segmentId, 'steam', 200, 500);
  qEngine.step(0.05);
  const netInfo = qEngine.getElectricNetworkSnapshot();
  const solarRow = netInfo?.producers.find((p) => p.variantId === 'solar_panel');
  assert.ok(solarRow, 'Electric network info must include solar_panel producer row');
  assert.ok(
    Math.abs(solarRow.maxMw - 0.15) < 0.002,
    `Legendary solar panel maxMw must be 0.15 MW (150 kW), got ${solarRow.maxMw}`
  );
  assert.ok(
    Math.abs((legTurbine.steamSupplyMw ?? 0) - 14.55) < 0.15,
    `Legendary steam turbine at 500C under full load must output ~14.55 MW (2.5x 5.82 MW), got ${(legTurbine.steamSupplyMw ?? 0).toFixed(3)}`
  );

  // 4. Boiler enthalpy respects incoming water temperature (90C water -> double steam output vs 15C water) and quality (2.5x)
  const bEngine = new CapytorioFactoryEngine();
  bEngine.freeBuildMode = true;
  const boilerCold = bEngine.placeMachine('boiler', 0, 0, 0).machine!;
  boilerCold.inputBuffer.coal = 50;
  const pipeCold = bEngine.placeMachine('pipe', 1, -1, 0).machine!;
  const boilerHot = bEngine.placeMachine('boiler', 10, 0, 0).machine!;
  boilerHot.inputBuffer.coal = 50;
  const pipeHot = bEngine.placeMachine('pipe', 11, -1, 0).machine!;
  const boilerLeg = bEngine.placeMachine('boiler', 20, 0, 0).machine!;
  boilerLeg.quality = 'legendary';
  boilerLeg.inputBuffer.coal = 50;
  const pipeLeg = bEngine.placeMachine('pipe', 21, -1, 0).machine!;
  bEngine.ensureFluidNetworkSynced();
  const coldWaterSeg = bEngine.fluidNetwork.getMachineBoxSegment(boilerCold.id, 0)!;
  const hotWaterSeg = bEngine.fluidNetwork.getMachineBoxSegment(boilerHot.id, 0)!;
  const legWaterSeg = bEngine.fluidNetwork.getMachineBoxSegment(boilerLeg.id, 0)!;
  bEngine.fluidNetwork.pushFluidToSegment(coldWaterSeg.segmentId, 'water', 200, 15);
  bEngine.fluidNetwork.pushFluidToSegment(hotWaterSeg.segmentId, 'water', 200, 90);
  bEngine.fluidNetwork.pushFluidToSegment(legWaterSeg.segmentId, 'water', 200, 15);
  bEngine.step(0.5);
  const coldSteamAmt = bEngine.fluidNetwork.getMachineBoxSegment(pipeCold.id, 0)!.amount;
  const hotSteamAmt = bEngine.fluidNetwork.getMachineBoxSegment(pipeHot.id, 0)!.amount;
  const legSteamAmt = bEngine.fluidNetwork.getMachineBoxSegment(pipeLeg.id, 0)!.amount;
  assert.ok(
    hotSteamAmt > coldSteamAmt * 1.9 && hotSteamAmt < coldSteamAmt * 2.1,
    `90C water requires half the deltaT (75C vs 150C) so boiler must produce ~2x steam (cold=${coldSteamAmt.toFixed(2)}, hot=${hotSteamAmt.toFixed(2)})`
  );
  assert.ok(
    legSteamAmt > coldSteamAmt * 2.4 && legSteamAmt < coldSteamAmt * 2.6,
    `Legendary boiler (2.5x -> 4.5 MW) must produce 2.5x steam (cold=${coldSteamAmt.toFixed(2)}, leg=${legSteamAmt.toFixed(2)})`
  );
  // Strict energy conservation: Legendary boiler must consume fuel 2.5x faster (no free energy)
  const normalCoalUsed = 50 - (boilerCold.inputBuffer.coal ?? 0) - boilerCold.fuelTimer / (4 / 1.8);
  const legCoalUsed = 50 - (boilerLeg.inputBuffer.coal ?? 0) - boilerLeg.fuelTimer / (4 / 4.5);
  assert.ok(
    legCoalUsed > normalCoalUsed * 2.4 && legCoalUsed < normalCoalUsed * 2.6,
    `Legendary boiler must burn 2.5x coal energy for 2.5x steam (normal=${normalCoalUsed.toFixed(4)}, leg=${legCoalUsed.toFixed(4)})`
  );

  // 5. Recipe fluid ingredient minimumTemperature / maximumTemperature enforcement
  const tEngine = new CapytorioFactoryEngine();
  tEngine.freeBuildMode = true;
  const ref = tEngine.placeMachine('oil_refinery', 0, 0, 0).machine!;
  tEngine.setAssemblerRecipeAt(0, 0, 'coal_liquefaction');
  tEngine.ensureFluidNetworkSynced();
  const steamBoxIdx = tEngine.fluidNetwork.getMachineBoxSegment(ref.id, 1)?.filterFluidId === 'steam' ? 1 : 0;
  const refSteamSeg = tEngine.fluidNetwork.getMachineBoxSegment(ref.id, steamBoxIdx)!;
  tEngine.fluidNetwork.pushFluidToSegment(refSteamSeg.segmentId, 'steam', 100, 165);
  assert.equal(
    tEngine.fluidNetwork.hasMachineFluidIngredients(ref.id, [{ fluid: 'steam', amount: 50, minimumTemperature: 200 }]),
    false,
    '165C steam must fail minimumTemperature=200 check'
  );
  assert.equal(
    tEngine.fluidNetwork.hasMachineFluidIngredients(ref.id, [{ fluid: 'steam', amount: 50, maximumTemperature: 150 }]),
    false,
    '165C steam must fail maximumTemperature=150 check'
  );
  assert.equal(
    tEngine.fluidNetwork.hasMachineFluidIngredients(ref.id, [{ fluid: 'steam', amount: 50, minimumTemperature: 165, maximumTemperature: 500 }]),
    true,
    '165C steam must pass [165, 500] temperature bounds'
  );

  // 6. v7 save/load preserves cryogenic (-150C) and fusion plasma (2,500,000C) fluid temperatures
  const sEngine = new CapytorioFactoryEngine();
  sEngine.freeBuildMode = true;
  const coldPipe = sEngine.placeMachine('pipe', 0, 0, 0).machine!;
  const plasmaPipe = sEngine.placeMachine('pipe', 4, 0, 0).machine!;
  sEngine.ensureFluidNetworkSynced();
  sEngine.fluidNetwork.pushFluidToSegment(sEngine.fluidNetwork.getMachineBoxSegment(coldPipe.id, 0)!.segmentId, 'fluoroketone_cold', 50, -150);
  sEngine.fluidNetwork.pushFluidToSegment(sEngine.fluidNetwork.getMachineBoxSegment(plasmaPipe.id, 0)!.segmentId, 'fusion_plasma', 25, 2_500_000);
  sEngine.step(0.05);
  const saved = sEngine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  restored.ensureFluidNetworkSynced();
  const restoredCold = restored.fluidNetwork.getMachineBoxSegment(restored.getMachineAt(0, 0)!.id, 0)!;
  const restoredPlasma = restored.fluidNetwork.getMachineBoxSegment(restored.getMachineAt(4, 0)!.id, 0)!;
  assert.ok(Math.abs(restoredCold.temperature - -150) < 0.5, `Cryogenic -150C must survive v7 save/load (got ${restoredCold.temperature})`);
  assert.ok(Math.abs(restoredPlasma.temperature - 2_500_000) < 100, `Fusion plasma 2.5M C must survive v7 save/load (got ${restoredPlasma.temperature})`);
});

test('PR 1.3: Fluid mixing lock and restore share CAPYTORIO_FLUID_TRACE_EPSILON so trace fluid never wipes a merged segment (L-9)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  const p1 = engine.placeMachine('pipe', 4, 0, 0).machine!;
  const p2 = engine.placeMachine('pipe', 6, 0, 0).machine!;
  engine.ensureFluidNetworkSynced();

  // Push a sub-epsilon trace (5e-5 < 1e-4) of crude_oil into p1 and 50 water into p2
  const initSeg1 = engine.fluidNetwork.getMachineBoxSegment(p1.id, 0)!;
  const initSeg2 = engine.fluidNetwork.getMachineBoxSegment(p2.id, 0)!;
  engine.fluidNetwork.pushFluidToSegment(initSeg1.segmentId, 'crude_oil', 5e-5, 25);
  engine.fluidNetwork.pushFluidToSegment(initSeg2.segmentId, 'water', 50, 15);

  // Bridge p1 and p2 with a connecting pipe at (5, 0):
  // Mixing lock treats p1 (<= 1e-4) as empty so both merge into one segment; restore must
  // also ignore <= 1e-4 trace instead of restoring crude_oil first and wiping all 50 water!
  assert.equal(engine.placeMachine('pipe', 5, 0, 0).ok, true);
  engine.ensureFluidNetworkSynced();

  const seg1 = engine.fluidNetwork.getMachineBoxSegment(p1.id, 0)!;
  const seg2 = engine.fluidNetwork.getMachineBoxSegment(p2.id, 0)!;
  assert.equal(seg1.segmentId, seg2.segmentId, 'Trace-only pipe merges with adjacent water pipe');
  assert.equal(seg1.fluidId, 'water', 'Sub-epsilon trace crude_oil must NOT overwrite water on restore');
  assert.ok(Math.abs(seg1.amount - 50) < 1e-3, `All 50 units of water must be preserved (got ${seg1.amount})`);
});






