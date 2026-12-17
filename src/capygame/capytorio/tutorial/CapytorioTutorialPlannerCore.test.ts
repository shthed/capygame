import test from 'node:test';
import assert from 'node:assert/strict';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { createCapytorioMapPreset } from '../core/CapytorioMapExchangeCodec';
import {
  canPlaceDryRect,
  collectProtectedShorelineWaterTiles,
  computeAllowedOreExitTiles,
  computeMachineSizeForDir,
  createHubSymmetry,
  dirBetweenAdjacentTiles,
  isRectAvailable,
  isSolidOreTile,
  isTileAvailable,
  isWaterTile,
  reserveRect,
  tileKey,
  transformFrameSubRect,
  transformFrameTile,
  transformHubDir,
  transformHubMachine,
  transformHubPoint,
} from './CapytorioTutorialSpatialCore';
import {
  compactStraightPipeRunWithUndergrounds,
  findCoveringPoleTile,
  findExistingWaterPipeTaps,
  isHeroWalkTileSolid,
  reserveBeltTunnelSpans,
  routeBeltWithTunnels,
  routeHeatPipePath,
  routePipeWithUndergrounds,
  routeWalkableHeroPath,
} from './CapytorioTutorialRouters';
import {
  createPlannedPowerNode,
  isPoleFootprintPlaceable,
  planMultiTierPoleBridge,
} from './CapytorioTutorialPowerRouter';
import {
  evaluateStampPlacement,
  instantiateTutorialStamp,
  reserveInstantiatedStamp,
  searchBestStampPlacements,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  DEFAULT_MODULE_CLEARANCE_TILES,
  computeMinZoneClearance,
  computeRectGap,
  detectLiveFactoryZones,
  detectRawOrePatchZones,
  isCapytorioPlanetaryFluidVent,
  rectsOverlap,
  registerCustomZone,
  searchSpacedStampPlacements,
} from './CapytorioTutorialZonePlanner';
import { isRectClearOfOrePatches } from './CapytorioTutorialSpinePlanner';
import {
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../mapgen/CapytorioTerrainGen';
import {
  TutorialBeltOrangeCleaner,
  TutorialUndoJournal,
  clearFallenOrangesOnBeltsInReach,
  executePlannedTilePave,
  findNearestBeltWithFallenOrange,
  syncTutorialAutopilotEngineState,
} from './CapytorioTutorialRunnerCore';
import {
  auditFactoryBottlenecks,
  solveProductionDag,
} from './CapytorioRecipeDagSolver';
import {
  GREEN_SCIENCE_WING_STAMP,
  MILITARY_STEEL_AMMO_STAMP,
  RED_SCIENCE_WING_STAMP,
  SCIENCE_LAB_ARRAY_STAMP,
  SCIENCE_LOGISTICS_FEEDER_STAMP,
  SPINE_MILITARY_STEEL_AMMO_STAMP,
} from './CapytorioTutorialSciencePlanner';
import { SPINE_BLUE_ENGINE_UNIT_STAMP } from './CapytorioTutorialScienceStage3Planner';
import {
  configureHeadlessNonBioTestEngine,
  primeConnectedSupplyBeltsForTest,
  setupIsolatedStampModuleForTest,
  simulateEngineUntil,
} from './CapytorioTutorialTestHelpers';
import { inferStaticBeltItemTopology } from './CapytorioTutorialSpatialCore';
import { planStarterFactoryForEngine } from './CapytorioStarterTutorialPlanner';
import { planCoalPowerTutorialForEngine } from './CapytorioCoalPowerTutorialPlanner';
import { findNearestCapytorioResourceTiles } from '../mapgen/CapytorioTerrainGen';
import { CAPYTORIO_TILE_SIZE } from '../core/CapytorioData';

function createTestEngine(seed: number = 424242): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine();
  engine.applyMapGenConfig(createCapytorioMapPreset('default', seed), true);
  engine.freeBuildMode = true;
  return engine;
}

test('CapytorioTutorialSpatialCore: 8 planar symmetries preserve footprints, ports, and frame transforms', () => {
  const sym = createHubSymmetry(10, 20, 6, 4, 1, false);
  assert.equal(sym.boxW, 4);
  assert.equal(sym.boxH, 6);

  // Corner (0,0) rotated 90 deg CW inside 6x4 box -> (3, 0) in 4x6 box => world (13, 20)
  const p = transformHubPoint(sym, 0, 0);
  assert.deepEqual(p, { gx: 13, gz: 20 });
  assert.equal(transformHubDir(0, 1, false), 1);
  assert.equal(transformHubDir(1, 0, true), 3);

  const built = transformHubMachine(
    sym,
    'splitter',
    1,
    1,
    0,
    'Test splitter',
    undefined,
    undefined,
    'Symmetry note'
  );
  assert.equal(built.dir, 1);
  assert.equal(built.thought, 'Symmetry note');

  // Tool-aware multi-tile footprint sizing
  assert.deepEqual(computeMachineSizeForDir('boiler', 0, 'boiler'), { w: 3, h: 2 });
  assert.deepEqual(computeMachineSizeForDir('boiler', 1, 'boiler'), { w: 2, h: 3 });
  assert.deepEqual(computeMachineSizeForDir('generator', 0, 'nuclear_reactor'), { w: 5, h: 5 });

  // Adjacent direction helper
  assert.equal(dirBetweenAdjacentTiles({ gx: 5, gz: 5 }, { gx: 5, gz: 4 }), 0);
  assert.equal(dirBetweenAdjacentTiles({ gx: 5, gz: 5 }, { gx: 6, gz: 5 }), 1);
  assert.equal(dirBetweenAdjacentTiles({ gx: 5, gz: 5 }, { gx: 5, gz: 6 }), 2);
  assert.equal(dirBetweenAdjacentTiles({ gx: 5, gz: 5 }, { gx: 4, gz: 5 }), 3);
  assert.equal(dirBetweenAdjacentTiles({ gx: 5, gz: 5 }, { gx: 7, gz: 5 }), null);

  // Generalized frame transform matches 6x15 Coal Power convention (including expansion columns lx < 0)
  const rect = transformFrameSubRect(6, 15, 100, 200, 0, -3, 0, 3, 2, 0);
  assert.deepEqual(rect, { gx: 97, gz: 200, dir: 0, width: 3, height: 2 });
  const tile = transformFrameTile(6, 15, 100, 200, 1, 0, 0);
  assert.deepEqual(tile, { gx: 114, gz: 200 });
});

test('CapytorioTutorialRouters: belt, fluid pipe, heat pipe, hero walk, and pole coverage routers succeed cleanly', () => {
  const engine = createTestEngine(1337);
  const blocked = new Set<string>();

  // Pick a dry open corridor east of the landing pad
  let baseGx = 12;
  let baseGz = 12;
  for (let gz = 8; gz <= 40; gz += 2) {
    if (engine.canFootprintFit(12, gz, 12, 5, undefined, false, false)) {
      baseGx = 12;
      baseGz = gz;
      break;
    }
  }

  // Place a perpendicular obstacle wall in the middle of the corridor to verify underground jumping
  const midGx = baseGx + 5;
  for (let dz = 0; dz < 5; dz++) {
    blocked.add(tileKey(midGx, baseGz + dz));
  }

  // 1. Belt router jumps over the blocked column with an underground belt
  const beltRoute = routeBeltWithTunnels(
    engine,
    { gx: baseGx, gz: baseGz + 2 },
    { gx: baseGx + 10, gz: baseGz + 2 },
    blocked,
    true
  );
  assert.ok(beltRoute, 'Belt router should find a valid path');
  assert.ok(beltRoute.path.length >= 2);
  assert.deepEqual(beltRoute.path[0], { gx: baseGx, gz: baseGz + 2 });
  assert.deepEqual(beltRoute.path[beltRoute.path.length - 1], { gx: baseGx + 10, gz: baseGz + 2 });

  // 2. Pipe router jumps over the blocked column with a pipe_to_ground pair
  const pipeRoute = routePipeWithUndergrounds(
    engine,
    { gx: baseGx, gz: baseGz + 2 },
    { gx: baseGx + 10, gz: baseGz + 2 },
    blocked
  );
  assert.ok(pipeRoute, 'Pipe router should find a valid path');
  assert.deepEqual(pipeRoute.path[0], { gx: baseGx, gz: baseGz + 2 });
  assert.deepEqual(pipeRoute.path[pipeRoute.path.length - 1], { gx: baseGx + 10, gz: baseGz + 2 });

  // 3. Heat pipe router routes cleanly around a single blocked tile (cannot jump underground)
  const heatBlocked = new Set<string>([tileKey(midGx, baseGz + 2)]);
  const heatRoute = routeHeatPipePath(
    engine,
    { gx: baseGx, gz: baseGz + 2 },
    { gx: baseGx + 10, gz: baseGz + 2 },
    heatBlocked
  );
  assert.ok(heatRoute, 'Heat pipe router should route around obstacle');
  assert.equal(
    heatRoute.path.some((p) => p.gx === midGx && p.gz === baseGz + 2),
    false,
    'Heat pipe path must not pass through blocked tile'
  );
  // Every consecutive step in a heat pipe path must be orthogonal Manhattan distance 1
  for (let i = 1; i < heatRoute.path.length; i++) {
    const stepDist: number =
      Math.abs(heatRoute.path[i].gx - heatRoute.path[i - 1].gx) +
      Math.abs(heatRoute.path[i].gz - heatRoute.path[i - 1].gz);
    assert.equal(stepDist, 1, 'Heat pipe steps must be strictly orthogonal');
  }

  // 4. Hero walkable path & pole coverage helper
  const heroPath = routeWalkableHeroPath(
    engine,
    { gx: baseGx, gz: baseGz + 2 },
    { gx: baseGx + 8, gz: baseGz + 2 },
    1
  );
  assert.ok(heroPath.length >= 1, 'Hero walk router should return at least one waypoint');

  const poleTile = findCoveringPoleTile(engine, baseGx + 2, baseGz + 1, 3, 3, new Set());
  assert.ok(poleTile, 'findCoveringPoleTile should find a valid covering pole tile');
});

test('CapytorioTutorialStampEngine: instantiates, rotates, scores, and places a parametric factory stamp', () => {
  const engine = createTestEngine(777);

  const miniSmelterStamp: TutorialStampSpec = {
    id: 'test_mini_smelter_cell',
    name: 'Mini Electric Smelter Cell',
    width: 5,
    height: 5,
    allowMirror: true,
    entries: [
      {
        machineType: 'furnace',
        toolId: 'electric_furnace',
        lx: 1,
        lz: 1,
        dir: 0,
        label: 'Place Electric furnace',
      },
      {
        machineType: 'inserter',
        toolId: 'inserter',
        lx: 0,
        lz: 2,
        dir: 1,
        label: 'Place Input inserter',
      },
      {
        machineType: 'inserter',
        toolId: 'inserter',
        lx: 4,
        lz: 2,
        dir: 1,
        label: 'Place Output inserter',
      },
    ],
    ports: [
      { id: 'ore_in', kind: 'belt', flow: 'input', lx: 0, lz: 2, dir: 1, resourceTag: 'iron_ore' },
      { id: 'plate_out', kind: 'belt', flow: 'output', lx: 4, lz: 2, dir: 1, resourceTag: 'iron_plate' },
    ],
    expansionRunway: {
      lx: 0,
      lz: 5,
      width: 5,
      height: 6,
      required: false,
    },
  };

  // Verify pure instantiation & port rotation
  const instRot1 = instantiateTutorialStamp(miniSmelterStamp, 20, 20, 1, false);
  assert.equal(instRot1.machines.length, 3);
  assert.equal(instRot1.ports.length, 2);
  assert.equal(instRot1.ports[0].dir, 2); // dir 1 rotated +90 deg CW -> 2 (South)
  assert.ok(instRot1.runwayBounds, 'Expansion runway bounds should be computed');

  // Verify live search finds valid dry placements and can actually place every machine cleanly
  const reserved = new Set<string>();
  const candidates = searchBestStampPlacements(
    engine,
    miniSmelterStamp,
    { gx: 16, gz: 16 },
    24,
    reserved,
    {
      stride: 2,
      anchors: [{ portId: 'ore_in', target: { gx: 12, gz: 12 }, weight: 1.5 }],
      maxResults: 4,
    }
  );
  assert.ok(candidates.length >= 1, 'Stamp search should find valid dry placements');

  const best = candidates[0];
  reserveInstantiatedStamp(reserved, best.instance, true);
  assert.ok(reserved.size >= 25, 'Reserving stamp should mark all footprint tiles');

  // Verify re-evaluating the exact same spot now fails because it is reserved
  const blockedAgain = evaluateStampPlacement(
    engine,
    miniSmelterStamp,
    best.instance.bounds.gx,
    best.instance.bounds.gz,
    best.instance.transform.rot,
    best.instance.transform.mirrorX,
    reserved
  );
  assert.equal(blockedAgain, null, 'Reserved stamp site must reject overlapping placement');

  // Actually place every planned machine into the live engine
  for (const m of best.instance.machines) {
    const placed = engine.placeMachine(
      m.toolId ?? m.machineType,
      m.gx,
      m.gz,
      m.dir,
      m.recipeId,
      m.flipped
    );
    assert.equal(placed.ok, true, `Failed to place ${m.label}: ${placed.reason}`);
  }
});

test('CapytorioRecipeDagSolver: solves exact ratios for multi-stage production chains with productivity & fluids', () => {
  // 1. Red Science (automation_science_pack @ 1.0/s) in Assembling machine 2 (speed 0.75) + Electric furnace (speed 2.0)
  // Recipe: 1 copper_plate + 1 iron_gear_wheel -> 1 automation_science_pack (5s)
  // At 1/s:
  //   - automation_science_pack: 1.0 * 5 / 0.75 = 6.6667 -> 7 assemblers
  //   - iron_gear_wheel (2 iron_plate -> 1 gear, 0.5s): 1.0 * 0.5 / 0.75 = 0.6667 -> 1 assembler
  //   - iron_plate (1 iron_ore -> 1 plate, 3.2s): 2.0 * 3.2 / 2.0 = 3.2 -> 4 electric furnaces
  //   - copper_plate (1 copper_ore -> 1 plate, 3.2s): 1.0 * 3.2 / 2.0 = 1.6 -> 2 electric furnaces
  const plan = solveProductionDag(
    [{ itemId: 'automation_science_pack', ratePerSec: 1.0 }],
    {
      assemblerVariant: 'assembling_machine_2',
      furnaceVariant: 'electric_furnace',
      beltTier: 'transport_belt',
    }
  );

  assert.equal(plan.unresolvedItems.length, 0);
  const byRecipe = new Map(plan.nodes.map((n) => [n.recipeId, n]));

  const redSci = byRecipe.get('automation_science_pack');
  const gears = byRecipe.get('iron_gear_wheel');
  const ironPlate = byRecipe.get('iron_plate');
  const copperPlate = byRecipe.get('copper_plate');

  assert.ok(redSci && gears && ironPlate && copperPlate);
  assert.equal(redSci.machineCount, 7);
  assert.equal(gears.machineCount, 1);
  assert.equal(ironPlate.machineCount, 4);
  assert.equal(copperPlate.machineCount, 2);

  // Topological order: smelters (depth 0) must come before automation_science_pack (final target)
  const ironIdx = plan.nodes.findIndex((n) => n.recipeId === 'iron_plate');
  const sciIdx = plan.nodes.findIndex((n) => n.recipeId === 'automation_science_pack');
  assert.ok(ironIdx < sciIdx, 'Upstream iron_plate must precede downstream automation_science_pack');

  // Raw resources: 2.0/s iron_ore (4 electric drills @ 0.5/s), 1.0/s copper_ore (2 drills)
  const rawById = new Map(plan.rawResources.map((r) => [r.itemId, r]));
  assert.ok(Math.abs((rawById.get('iron_ore')?.ratePerSec ?? 0) - 2.0) < 1e-6);
  assert.equal(rawById.get('iron_ore')?.extractorCount, 4);
  assert.ok(Math.abs((rawById.get('copper_ore')?.ratePerSec ?? 0) - 1.0) < 1e-6);
  assert.equal(rawById.get('copper_ore')?.extractorCount, 2);

  // 2. Productivity bonus reduces upstream raw ore demand cleanly
  const prodPlan = solveProductionDag(
    [{ itemId: 'automation_science_pack', ratePerSec: 1.0 }],
    {
      assemblerVariant: 'assembling_machine_2',
      furnaceVariant: 'electric_furnace',
      productivityBonus: 0.2,
    }
  );
  const prodIronOre = prodPlan.rawResources.find((r) => r.itemId === 'iron_ore')?.ratePerSec ?? 99;
  assert.ok(
    prodIronOre < 1.5,
    `Expected +20% compounding productivity to cut iron_ore demand below 1.5/s, got ${prodIronOre}`
  );

  // 3. Fluid-bearing chemical chain (sulfuric_acid) selects chemical_plant and water/petroleum/iron inputs
  const acidPlan = solveProductionDag([{ itemId: 'sulfuric_acid', ratePerSec: 50 }], {
    includeUpcomingRecipes: true,
  });
  const acidNode = acidPlan.nodes.find((n) => n.recipeId === 'sulfuric_acid');
  assert.ok(acidNode, 'Should resolve sulfuric_acid recipe');
  assert.equal(acidNode.machineVariant, 'chemical_plant');
  assert.equal(acidNode.beltLanes, 0, 'Fluid outputs should require 0 solid belt lanes');
});

test('CapytorioRecipeDagSolver: auditFactoryBottlenecks detects missing producers, unpowered machines, and under-provisioned stages', () => {
  const engine = createTestEngine(9001);

  // Empty factory audited for 1.0/s automation_science_pack -> reports missing producers
  const emptyAudit = auditFactoryBottlenecks(engine, [
    { itemId: 'automation_science_pack', ratePerSec: 1.0 },
  ]);
  assert.ok(
    emptyAudit.findings.some((f) => f.kind === 'missing_producer' && f.recipeId === 'automation_science_pack'),
    'Should flag missing automation_science_pack producer'
  );

  // Place 1 unpowered assembler far from the UFO landing pad set to automation_science_pack
  let farGx = 40;
  let farGz = 40;
  for (let gx = 32; gx <= 64; gx += 2) {
    if (engine.canFootprintFit(gx, 40, 3, 3, undefined, false, false)) {
      farGx = gx;
      farGz = 40;
      break;
    }
  }
  const placed = engine.placeMachine(
    'assembling_machine_2',
    farGx,
    farGz,
    0,
    'automation_science_pack'
  );
  assert.equal(placed.ok, true);
  engine.step(0.1);

  const partialAudit = auditFactoryBottlenecks(engine, [
    { itemId: 'automation_science_pack', ratePerSec: 1.0 },
  ]);
  assert.ok(partialAudit.unpoweredMachineCount >= 1, 'Should detect unpowered far assembler');
  assert.ok(
    partialAudit.findings.some((f) => f.kind === 'unpowered_machines'),
    'Should emit critical unpowered_machines finding'
  );
  assert.ok(
    partialAudit.findings.some(
      (f) =>
        f.kind === 'under_provisioned_stage' &&
        f.recipeId === 'automation_science_pack' &&
        f.actualCount === 1 &&
        f.requiredCount === 7
    ),
    'Should emit under_provisioned_stage finding (1/7 assemblers)'
  );
});

test('CapytorioTutorialZonePlanner: detects live zones & runways, enforces >= 12-tile default clearance, and steps down gracefully on cramped sites', () => {
  assert.equal(computeRectGap({ gx: 0, gz: 0, width: 4, height: 4 }, { gx: 2, gz: 2, width: 4, height: 4 }), -1);
  assert.equal(computeRectGap({ gx: 0, gz: 0, width: 4, height: 4 }, { gx: 4, gz: 0, width: 4, height: 4 }), 0);
  assert.equal(computeRectGap({ gx: 0, gz: 0, width: 4, height: 4 }, { gx: 16, gz: 0, width: 4, height: 4 }), 12);
  assert.equal(rectsOverlap({ gx: 0, gz: 0, width: 4, height: 4 }, { gx: 3, gz: 3, width: 2, height: 2 }), true);
  assert.equal(rectsOverlap({ gx: 0, gz: 0, width: 4, height: 4 }, { gx: 4, gz: 0, width: 2, height: 2 }), false);

  const engine = createTestEngine(424242);
  // Place a 4-Lab stamp rotated 90 deg CW and verify detectLiveFactoryZones finds its zone + runway
  const labSearch0 = searchBestStampPlacements(
    engine,
    SCIENCE_LAB_ARRAY_STAMP,
    { gx: 24, gz: 24 },
    32,
    new Set(),
    { stride: 2, maxResults: 4 }
  );
  assert.ok(labSearch0.length >= 1);
  const labInst = labSearch0[0].instance;
  for (const m of labInst.machines) {
    engine.placeMachine(m.toolId ?? m.machineType, m.gx, m.gz, m.dir, m.recipeId, m.flipped);
  }

  const zoneMap = detectLiveFactoryZones(engine);
  const labZone = zoneMap.zones.find((z) => z.kind === 'science_labs');
  assert.ok(labZone, 'detectLiveFactoryZones must detect live Science Lab arrays');
  assert.ok(labZone.expansionRunway, 'Science Lab zone must reserve an expansion runway');
  assert.ok(zoneMap.hardReservedRunways.size > 0, 'Lab expansion runway must populate hardReservedRunways');

  // Search for a second stamp using searchSpacedStampPlacements: should achieve >= 12-tile clearance
  const miniStamp: TutorialStampSpec = {
    id: 'test_spaced_module',
    name: 'Spaced Test Module',
    width: 6,
    height: 6,
    allowMirror: true,
    entries: [
      { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 1, lz: 1, dir: 0, label: 'Test Asm' },
    ],
    ports: [{ id: 'out', kind: 'belt', flow: 'output', lx: 5, lz: 2, dir: 1 }],
  };
  const spaced = searchSpacedStampPlacements(
    engine,
    miniStamp,
    { gx: labZone.bounds.gx, gz: labZone.bounds.gz },
    48,
    new Set(zoneMap.hardReservedRunways),
    zoneMap,
    { stride: 2, maxResults: 6, preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES }
  );
  assert.ok(spaced.candidates.length >= 1, 'Spaced placement search must find candidates');
  assert.equal(
    spaced.achievedClearance,
    DEFAULT_MODULE_CLEARANCE_TILES,
    'Open map should satisfy full 12-tile default inter-module clearance'
  );
  const chosenBounds = spaced.candidates[0].instance.bounds;
  assert.ok(
    computeMinZoneClearance(chosenBounds, zoneMap.zones) >= DEFAULT_MODULE_CLEARANCE_TILES,
    'Chosen module must be >= 12 tiles clear of all existing zones'
  );
  assert.equal(
    rectsOverlap(chosenBounds, labZone.expansionRunway),
    false,
    'Chosen module must never overlap foreign expansion runway'
  );

  // Cramped fallback test: ring a small 14x14 pocket with reserved tiles so only clearance < 12 fits
  const crampedZones = detectLiveFactoryZones(engine);
  const anchor = { gx: chosenBounds.gx, gz: chosenBounds.gz };
  const crampedReserved = new Set<string>(crampedZones.hardReservedRunways);
  // Wall off outside a 10x10 pocket around anchor, and register a nearby custom zone only 4 tiles away
  for (let gx = anchor.gx - 30; gx <= anchor.gx + 30; gx++) {
    for (let gz = anchor.gz - 30; gz <= anchor.gz + 30; gz++) {
      if (gx < anchor.gx || gx >= anchor.gx + 6 || gz < anchor.gz || gz >= anchor.gz + 6) {
        crampedReserved.add(tileKey(gx, gz));
      }
    }
  }
  registerCustomZone(crampedZones, {
    id: 'cramped_neighbor',
    kind: 'player_cluster',
    bounds: { gx: anchor.gx + 10, gz: anchor.gz, width: 4, height: 6 },
    expansionRunway: null,
    preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
  });
  const cramped = searchSpacedStampPlacements(
    engine,
    miniStamp,
    anchor,
    12,
    crampedReserved,
    crampedZones,
    {
      stride: 1,
      maxResults: 4,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      radiusSteps: [12],
      clearanceFallbacks: [8, 4, 2, 0],
    }
  );
  assert.ok(cramped.candidates.length >= 1, 'Cramped fallback must still find a valid placement');
  assert.equal(cramped.achievedClearance, 4, 'Cramped fallback should step down cleanly to 4-tile clearance');
});

test('CapytorioTutorialRouters: reserveBeltTunnelSpans forbids collinear same-direction tunnel interleaving while allowing perpendicular crossings', () => {
  const engine = createTestEngine(1337);
  let baseGx = 20;
  let baseGz = 20;
  for (let gz = 10; gz <= 45; gz += 2) {
    if (engine.canFootprintFit(20, gz, 12, 12, undefined, false, false)) {
      baseGx = 20;
      baseGz = gz;
      break;
    }
  }

  // Reserve a northbound (dir=0) tunnel along column baseGx+4 from baseGz+7 -> baseGz+2
  const reserved = new Set<string>();
  const firstTunnel = {
    entry: { gx: baseGx + 4, gz: baseGz + 7 },
    exit: { gx: baseGx + 4, gz: baseGz + 2 },
    dir: 0 as const,
  };
  reserved.add(tileKey(firstTunnel.entry.gx, firstTunnel.entry.gz));
  reserved.add(tileKey(firstTunnel.exit.gx, firstTunnel.exit.gz));
  reserveBeltTunnelSpans(reserved, [firstTunnel]);

  // Block a horizontal wall at baseGz+6 across baseGx+3..baseGx+5 so northbound Belt 2 needs a tunnel
  for (let dx = 2; dx <= 6; dx++) {
    reserved.add(tileKey(baseGx + dx, baseGz + 6));
  }

  // Belt 2 routing North from (baseGx+4, baseGz+9) -> (baseGx+4, baseGz) must NOT interleave a dir=0 tunnel on gx=baseGx+4
  const belt2 = routeBeltWithTunnels(
    engine,
    { gx: baseGx + 4, gz: baseGz + 9 },
    { gx: baseGx + 4, gz: baseGz },
    reserved,
    true
  );
  assert.ok(belt2, 'Belt 2 should find a non-interleaving route');
  for (const t of belt2.tunnels) {
    const overlapsFirst =
      t.dir === 0 &&
      t.entry.gx === firstTunnel.entry.gx &&
      Math.max(t.exit.gz, firstTunnel.exit.gz) <= Math.min(t.entry.gz, firstTunnel.entry.gz);
    assert.equal(
      overlapsFirst,
      false,
      `Belt 2 must never interleave a collinear dir=0 tunnel with Belt 1: ${JSON.stringify(t)}`
    );
  }

  // A perpendicular eastbound belt crossing baseGx+4 at baseGz+4 (middle of Tunnel 1's span) is still allowed
  const crossBelt = routeBeltWithTunnels(
    engine,
    { gx: baseGx + 1, gz: baseGz + 4 },
    { gx: baseGx + 7, gz: baseGz + 4 },
    reserved,
    true
  );
  assert.ok(crossBelt, 'Perpendicular surface belt crossing over a tunnel span must remain valid');
  assert.equal(
    crossBelt.path.some((p) => p.gx === baseGx + 4 && p.gz === baseGz + 4),
    true,
    'Perpendicular belt should cross directly over the reserved northbound tunnel span'
  );
});

test('CapytorioTutorialSpatialCore/Routers/PowerRouter: cliff-safety parity beyond r >= 42 rejects cliff tiles consistently', () => {
  const engine = createTestEngine(424242);
  // Find any procedural cliff tile on a cliff-enabled map (or verify engine.hasCliffAt parity)
  const cliffCfg = createCapytorioMapPreset('default', 424242);
  cliffCfg.startingArea = 0.2;
  cliffCfg.cliffFrequency = 4;
  cliffCfg.cliffRichness = 4;
  engine.applyMapGenConfig(cliffCfg, true);
  engine.freeBuildMode = true;

  let cliffTile: { gx: number; gz: number } | null = null;
  outer: for (let r = 44; r <= 340; r += 3) {
    for (let dx = -r; dx <= r; dx += 3) {
      for (const dz of [-r, r]) {
        if (engine.hasCliffAt(dx, dz)) {
          cliffTile = { gx: dx, gz: dz };
          break outer;
        }
      }
    }
  }
  assert.ok(cliffTile, 'Cliff-enabled preset should produce at least one procedural cliff tile outside starting area');
  const emptyRes = new Set<string>();
  assert.equal(isTileAvailable(engine, emptyRes, cliffTile.gx, cliffTile.gz), false);
  assert.equal(isRectAvailable(engine, emptyRes, cliffTile.gx, cliffTile.gz, 2, 2), false);
  assert.equal(canPlaceDryRect(engine, cliffTile.gx, cliffTile.gz, 2, 2, emptyRes), false);
  assert.equal(isHeroWalkTileSolid(engine, cliffTile.gx, cliffTile.gz), true);
  assert.equal(
    isPoleFootprintPlaceable(engine, emptyRes, cliffTile.gx, cliffTile.gz, 'small_electric_pole'),
    false
  );
});

test('CapytorioTutorialRunnerCore: syncTutorialAutopilotEngineState, TutorialUndoJournal, and TutorialBeltOrangeCleaner work cleanly', () => {
  const engine = createTestEngine(777);
  // 1. Syncs tutorialSausageDogPause cleanly even without sausageDogSystem attached
  syncTutorialAutopilotEngineState(engine, true);
  assert.equal(engine.tutorialSausageDogPause, true);
  syncTutorialAutopilotEngineState(engine, false);
  assert.equal(engine.tutorialSausageDogPause, false);

  // 2. TutorialUndoJournal rolls back both partial in-progress batches and committed steps
  let baseGx = 14;
  let baseGz = 14;
  for (let gz = 10; gz <= 40; gz += 2) {
    if (engine.canFootprintFit(14, gz, 6, 4, undefined, false, false)) {
      baseGx = 14;
      baseGz = gz;
      break;
    }
  }
  const journal = new TutorialUndoJournal(engine);
  journal.beginActionBatch();
  engine.placeMachine('transport_belt', baseGx, baseGz, 1);
  journal.commitCompletedStep(0, 0, 'Step 1 Belt');
  journal.beginActionBatch();
  engine.placeMachine('transport_belt', baseGx + 1, baseGz, 1);
  assert.equal(journal.canUndoStep(), true);
  const partialUndo = journal.undoLastStep(0, 1, 'In-progress Belt');
  assert.equal(partialUndo.ok, true);
  assert.equal(engine.getMachineAt(baseGx + 1, baseGz), undefined);
  assert.ok(engine.getMachineAt(baseGx, baseGz), 'Committed Step 1 belt must remain after partial rollback');
  const fullUndo = journal.undoLastStep(0, 1);
  assert.equal(fullUndo.ok, true);
  assert.equal(fullUndo.restoreActionIndex, 0);
  assert.equal(engine.getMachineAt(baseGx, baseGz), undefined);

  // 3. TutorialBeltOrangeCleaner scoops stray fallen oranges off belts into pocket & detours to distant belt jams
  const b0 = engine.placeMachine('transport_belt', baseGx, baseGz, 1).machine!;
  const b1 = engine.placeMachine('transport_belt', baseGx + 1, baseGz, 1).machine!;
  assert.ok(b0 && b1);
  // Spawn a real fallen orange onto b0 and step so it lands onto the belt
  engine.spawnFallenOrange(
    baseGx * CAPYTORIO_TILE_SIZE,
    0.8,
    baseGz * CAPYTORIO_TILE_SIZE + 0.2,
    0,
    -0.5,
    0,
    0.5
  );
  for (let i = 0; i < 40; i++) engine.step(0.05);
  assert.ok(
    findNearestBeltWithFallenOrange(engine, baseGx, baseGz, 20) !== null,
    'Fallen orange should be detected on the belt'
  );

  // Distant hero: cleaner should detour toward the jammed belt and then clear it into pocket upon arrival
  const cleaner = new TutorialBeltOrangeCleaner(engine);
  let heroGx = baseGx + 25;
  let heroGz = baseGz;
  const orangesBefore = engine.getPocketItemCount('orange');
  let sawDetour = false;
  for (let tick = 0; tick < 30; tick++) {
    const busy = cleaner.step(heroGx, heroGz, 4.0, 0.25, true, {
      ensureHeroNear(gx, gz, reachTiles) {
        const d = Math.hypot(heroGx - gx, heroGz - gz);
        if (d <= reachTiles) return true;
        heroGx += ((gx - heroGx) / d) * Math.min(d, 5);
        heroGz += ((gz - heroGz) / d) * Math.min(d, 5);
        return false;
      },
    });
    if (busy) sawDetour = true;
    if (!busy && findNearestBeltWithFallenOrange(engine, baseGx, baseGz, 20) === null) break;
  }
  assert.equal(sawDetour, true, 'Cleaner should detour toward distant jammed belt');
  assert.equal(
    findNearestBeltWithFallenOrange(engine, baseGx, baseGz, 20),
    null,
    'All fallen oranges must be cleared off the belt'
  );
  assert.ok(
    engine.getPocketItemCount('orange') > orangesBefore,
    'Cleared belt oranges should be scooped into player pocket'
  );
  // Direct reach helper returns 0 when already clean
  assert.equal(clearFallenOrangesOnBeltsInReach(engine, baseGx, baseGz, 5), 0);

  // Moving orange beyond default 36-tile mid-build detour range must NOT trigger cross-map ping-pong,
  // while a moving orange within range is smoothly tracked across belt tiles and scooped into pocket.
  const b2 = engine.placeMachine('transport_belt', baseGx + 2, baseGz, 1).machine!;
  assert.ok(b2);
  b0.beltItems = [{ item: 'orange', lane: 0, progress: 0.5 }];
  const scopedCleaner = new TutorialBeltOrangeCleaner(engine);
  const farBusy = scopedCleaner.step(baseGx + 80, baseGz, 4.0, 1.0, true, {
    ensureHeroNear: () => false,
  });
  assert.equal(farBusy, false, 'Mid-build cleaner must ignore oranges beyond local 36-tile detour range');

  // Within range: when the orange rides from b0 -> b1 mid-detour, cleaner keeps tracking and scoops it into pocket
  let trackGx = baseGx + 20;
  let trackGz = baseGz;
  const pocketBeforeTrack = engine.getPocketItemCount('orange');
  const walkTowardTarget = {
    ensureHeroNear(gx: number, gz: number, reachTiles: number) {
      const d = Math.hypot(trackGx - gx, trackGz - gz);
      if (d <= reachTiles) return true;
      trackGx += ((gx - trackGx) / d) * Math.min(d, 4);
      trackGz += ((gz - trackGz) / d) * Math.min(d, 4);
      return false;
    },
  };
  const trackBusy1 = scopedCleaner.step(trackGx, trackGz, 4.0, 1.0, true, walkTowardTarget);
  assert.equal(trackBusy1, true, 'Cleaner should engage detour for orange within 36-tile range');
  // Simulate belt carrying orange onto b1 while hero is walking
  b0.beltItems = [];
  b1.beltItems = [{ item: 'orange', lane: 0, progress: 0.5 }];
  const trackBusy2 = scopedCleaner.step(trackGx, trackGz, 4.0, 0.25, true, walkTowardTarget);
  assert.equal(trackBusy2, true, 'Cleaner must keep tracking a moving orange onto adjacent belt tiles without aborting');
  assert.equal(scopedCleaner.isDetourActive(), true);
  // Continue walking until within reach of b1 and verify the tracked orange is actually scooped into pocket
  for (let tick = 0; tick < 15 && scopedCleaner.isDetourActive(); tick++) {
    scopedCleaner.step(trackGx, trackGz, 4.0, 0.25, true, walkTowardTarget);
  }
  assert.equal(scopedCleaner.isDetourActive(), false, 'Cleaner must finish detour after scooping tracked orange');
  assert.equal(b1.beltItems.length, 0, 'Tracked orange must be cleared off b1 upon arrival');
  assert.equal(
    engine.getPocketItemCount('orange'),
    pocketBeforeTrack + 1,
    'Tracked orange must be scooped into player pocket'
  );

  // Reserve rect helper sanity check
  const rSet = new Set<string>();
  reserveRect(rSet, 0, 0, 2, 2);
  assert.equal(rSet.size, 4);
});

test('routeBeltWithTunnels: avoids dead-end foreign belt ejectors to prevent side-loading contamination', () => {
  const engine = createTestEngine(424242);
  // Find a clear dry 12x7 patch
  let baseGx = 20;
  let baseGz = 20;
  for (let gz = 14; gz <= 60; gz += 2) {
    if (engine.canFootprintFit(20, gz, 12, 7, undefined, false, false)) {
      baseGx = 20;
      baseGz = gz;
      break;
    }
  }
  // Place a foreign dead-end belt pointing East (dir=1) at (baseGx + 4, baseGz + 3)
  // whose open front tile (baseGx + 5, baseGz + 3) sits directly on the straight North->South path.
  const foreign = engine.placeMachine('transport_belt', baseGx + 4, baseGz + 3, 1);
  assert.equal(foreign.ok, true);

  const start = { gx: baseGx + 5, gz: baseGz };
  const goal = { gx: baseGx + 5, gz: baseGz + 6 };
  const route = routeBeltWithTunnels(engine, start, goal, new Set<string>(), true, 4000);
  assert.ok(route, 'Belt router should find a detour or tunnel past the foreign ejector tile');

  const hitHazard = route.path.some(
    (p) => p.gx === baseGx + 5 && p.gz === baseGz + 3
  );
  assert.equal(
    hitHazard,
    false,
    'Routed belt must never step onto the open discharge tile of an existing foreign dead-end belt'
  );
});

test('Fluid routing & Uranium-only drill fluidbox: non-Uranium drills allow adjacent Water pipes, expectedFluidId avoids incompatible ports, and water taps only use true ports', () => {
  const engine = createTestEngine(2);
  // 1. Place an electric_mining_drill on a real Coal patch (seed 2) and verify Water pipe places beside it
  const coalTiles = findNearestCapytorioResourceTiles('coal', 0, 0, 140, 24);
  let drillGx = 0;
  let drillGz = 0;
  let foundCoalSpot = false;
  for (let i = 0; i < coalTiles.length; i++) {
    const gx = coalTiles[i].gx - 1;
    const gz = coalTiles[i].gz - 1;
    if (
      engine.canFootprintFit(gx, gz - 1, 3, 4, undefined, false, false) &&
      !engine.doesMiningDrillRequireFluid(gx, gz, 'electric_mining_drill')
    ) {
      drillGx = gx;
      drillGz = gz;
      foundCoalSpot = true;
      break;
    }
  }
  assert.equal(foundCoalSpot, true, 'Should find a clear Coal tile for electric_mining_drill');
  const drillRes = engine.placeMachine('electric_mining_drill', drillGx, drillGz, 3);
  assert.equal(drillRes.ok, true, `Coal drill should place cleanly: ${drillRes.reason}`);
  assert.equal(
    engine.doesMiningDrillRequireFluid(drillGx, drillGz, 'electric_mining_drill'),
    false,
    'Non-Uranium electric_mining_drill must not require sulfuric_acid'
  );

  const pipeEast = engine.placeMachine('pipe', drillGx + 2, drillGz - 1, 0);
  assert.equal(pipeEast.ok, true);
  engine.ensureFluidNetworkSynced();
  const segEast = engine.fluidNetwork.getMachineBoxSegment(pipeEast.machine!.id, 0);
  assert.ok(segEast);
  segEast.fluidId = 'water';
  segEast.amount = 100;

  // Placing a Water pipe directly north of the non-Uranium drill's middle column must succeed!
  const pipeNorth = engine.placeMachine('pipe', drillGx + 1, drillGz - 1, 0);
  assert.equal(
    pipeNorth.ok,
    true,
    `Water pipe beside non-Uranium drill should succeed, got: ${pipeNorth.reason}`
  );

  // 2. expectedFluidId in routePipeWithUndergrounds avoids an empty oil_refinery's crude_oil port when routing water
  let refGx = drillGx + 10;
  let refGz = drillGz;
  for (let gx = drillGx + 10; gx <= drillGx + 70; gx += 3) {
    if (engine.canFootprintFit(gx, drillGz - 3, 11, 11, undefined, false, false)) {
      refGx = gx + 3;
      refGz = drillGz;
      break;
    }
  }
  const refRes = engine.placeMachine('oil_refinery', refGx, refGz, 2, 'basic_oil_processing');
  assert.equal(refRes.ok, true);
  engine.ensureFluidNetworkSynced();
  // Oil refinery dir=2 has a crude_oil input port on its North edge (refGx + 1, refGz - 1).
  // Routing a 'water' pipe across z = refGz - 1 must avoid touching (refGx + 1, refGz - 1) on the surface!
  const waterRoute = routePipeWithUndergrounds(
    engine,
    { gx: refGx - 1, gz: refGz - 1 },
    { gx: refGx + 5, gz: refGz - 1 },
    new Set<string>(),
    8000,
    10,
    undefined,
    14,
    false,
    'water'
  );
  assert.ok(waterRoute, 'Water pipe router should route around or under an empty crude_oil port');
  const touchedCrudePort = waterRoute.path.some(
    (p) => p.gx === refGx + 1 && p.gz === refGz - 1
  );
  assert.equal(
    touchedCrudePort,
    false,
    'Water pipe with expectedFluidId="water" must not place a surface pipe touching a crude_oil port'
  );

  // 3. findExistingWaterPipeTaps never returns non-port side tiles of a pipe_to_ground
  const engine2 = createTestEngine(424242);
  let shoreSite: { gx: number; gz: number; dir: 0 | 1 | 2 | 3 } | null = null;
  outer: for (let r = 6; r <= 120; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const [gx, gz] of [
        [dx, -r],
        [dx, r],
      ]) {
        const res = engine2.placeMachine('offshore_pump', gx, gz, 0);
        if (res.ok && res.machine) {
          shoreSite = { gx, gz, dir: res.machine.dir };
          break outer;
        }
      }
    }
  }
  assert.ok(shoreSite, 'Should place a test offshore_pump on shoreline');
  const ddx = [0, 1, 0, -1][shoreSite.dir];
  const ddz = [-1, 0, 1, 0][shoreSite.dir];
  const p0x = shoreSite.gx + ddx;
  const p0z = shoreSite.gz + ddz;
  // Place a pipe_to_ground at (p0x, p0z) facing shoreSite.dir (so its ONLY surface port faces back into offshore_pump!)
  const ptd = engine2.placeMachine('pipe_to_ground', p0x, p0z, shoreSite.dir);
  assert.equal(ptd.ok, true);
  const taps = findExistingWaterPipeTaps(engine2, { gx: p0x, gz: p0z }, new Set<string>(), 12);
  // Neither side perpendicular to offshore_pump or pipe_to_ground should appear as a tap tile
  const perpX = p0x + ddz;
  const perpZ = p0z - ddx;
  const badTap = taps.some(
    (t) =>
      (t.gx === perpX && t.gz === perpZ) ||
      (t.gx === shoreSite!.gx + ddz && t.gz === shoreSite!.gz - ddx)
  );
  assert.equal(
    badTap,
    false,
    'findExistingWaterPipeTaps must never return non-port side tiles of offshore_pump or pipe_to_ground'
  );
});

function findFirstResourceTileOnActivePlanet(
  targetResource: string,
  maxRadius: number = 220,
  step: number = 2
): { gx: number; gz: number } | null {
  for (let r = 0; r <= maxRadius; r += step) {
    for (let dx = -r; dx <= r; dx += step) {
      const candidates: Array<[number, number]> =
        r === 0
          ? [[0, 0]]
          : [
              [dx, -r],
              [dx, r],
              [-r, dx],
              [r, dx],
            ];
      for (const [gx, gz] of candidates) {
        const sample = sampleCapytorioBaseResource(gx, gz);
        if (sample && sample.resource === targetResource) {
          return { gx, gz };
        }
      }
    }
  }
  return null;
}

function extractOreResourceFromZoneId(zoneId: string): string {
  return zoneId.replace(/^ore_patch_/, '').replace(/_\d+$/, '');
}

test('F4-T1-01 & F4-T2-01: same-seed planet switch invalidates detectRawOrePatchZones cache and back-and-forth toggling stays accurate', () => {
  try {
    setActiveCapytorioMapGen(createCapytorioMapPreset('default', 424242), 'capys_world');
    const capys1 = detectRawOrePatchZones(0, 0, 112);
    assert.ok(capys1.length > 0, 'capys_world should detect solid ore patches');
    assert.ok(
      capys1.some((z) => {
        const res = extractOreResourceFromZoneId(z.id);
        return res === 'iron_ore' || res === 'copper_ore';
      }),
      'capys_world ore zones must include iron_ore or copper_ore'
    );

    setActiveCapytorioPlanet('lava_world');
    const lava1 = detectRawOrePatchZones(0, 0, 112);
    assert.ok(lava1.length > 0, 'lava_world should detect volcanic solid ore patches');
    assert.equal(
      lava1.some((z) => {
        const res = extractOreResourceFromZoneId(z.id);
        return res === 'iron_ore' || res === 'copper_ore';
      }),
      false,
      'lava_world must NEVER return stale capys_world iron_ore or copper_ore zones'
    );
    assert.ok(
      lava1.some((z) => {
        const res = extractOreResourceFromZoneId(z.id);
        return res === 'coal' || res === 'calcite' || res === 'tungsten_ore';
      }),
      'lava_world ore zones must reflect volcanic solid ores (coal/calcite/tungsten_ore)'
    );

    setActiveCapytorioPlanet('capys_world');
    const capys2 = detectRawOrePatchZones(0, 0, 112);
    assert.deepEqual(capys2, capys1, 'Toggling back to capys_world must match original capys_world ore zones');
    assert.notDeepEqual(lava1, capys1, 'lava_world and capys_world ore zones must differ');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F4-T1-02 & F4-T2-05: all 5 planets yield planet-accurate solid ore zones and penguin_world / zero-radius return empty cleanly', () => {
  try {
    const allowedByPlanet: Record<string, ReadonlySet<string>> = {
      capys_world: new Set(['iron_ore', 'copper_ore', 'coal', 'stone', 'uranium_ore']),
      lava_world: new Set(['coal', 'calcite', 'tungsten_ore']),
      zappy_world: new Set(['scrap']),
      swamp_world: new Set(['stone']),
      penguin_world: new Set([]),
    };
    setActiveCapytorioMapGen(createCapytorioMapPreset('default', 424242), 'capys_world');
    for (const planetId of ['capys_world', 'lava_world', 'zappy_world', 'swamp_world', 'penguin_world'] as const) {
      setActiveCapytorioPlanet(planetId);
      const zones = detectRawOrePatchZones(0, 0, 112);
      const allowed = allowedByPlanet[planetId];
      for (const z of zones) {
        const resName = extractOreResourceFromZoneId(z.id);
        assert.ok(
          allowed.has(resName),
          `${planetId} returned unexpected solid ore zone ${z.id}`
        );
        assert.ok(
          Number.isFinite(z.bounds.gx) &&
            Number.isFinite(z.bounds.gz) &&
            Number.isFinite(z.bounds.width) &&
            Number.isFinite(z.bounds.height) &&
            z.bounds.width > 0 &&
            z.bounds.height > 0,
          `${planetId} zone bounds must be finite and positive`
        );
      }
      if (planetId === 'zappy_world') {
        assert.ok(
          zones.some((z) => extractOreResourceFromZoneId(z.id) === 'scrap'),
          'zappy_world must detect scrap solid ore patches'
        );
      }
      if (planetId === 'penguin_world') {
        assert.equal(zones.length, 0, 'penguin_world has zero solid ores and must return []');
        assert.deepEqual(detectRawOrePatchZones(0, 0, 64), []);
        assert.deepEqual(detectRawOrePatchZones(0, 0, 0), []);
      }
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F4-T1-03, F4-T1-04 & F4-T2-04: all planetary fluid vents are excluded from ore zones and isRectClearOfOrePatches while solid ores remain blocked', () => {
  try {
    assert.equal(isCapytorioPlanetaryFluidVent('crude_oil'), true);
    assert.equal(isCapytorioPlanetaryFluidVent('sulfuric_acid'), true);
    assert.equal(isCapytorioPlanetaryFluidVent('lithium_brine'), true);
    assert.equal(isCapytorioPlanetaryFluidVent('fluorine'), true);
    assert.equal(isCapytorioPlanetaryFluidVent('iron_ore'), false);
    assert.equal(isCapytorioPlanetaryFluidVent('calcite'), false);
    assert.equal(isCapytorioPlanetaryFluidVent('scrap'), false);

    setActiveCapytorioMapGen(createCapytorioMapPreset('default', 424242), 'capys_world');
    for (const planetId of ['capys_world', 'lava_world', 'penguin_world'] as const) {
      setActiveCapytorioPlanet(planetId);
      const zones = detectRawOrePatchZones(0, 0, 160);
      for (const z of zones) {
        const resName = extractOreResourceFromZoneId(z.id);
        assert.equal(
          isCapytorioPlanetaryFluidVent(resName),
          false,
          `${planetId} must never include planetary fluid vent ${resName} in solid ore zones`
        );
      }
    }

    // Verify sulfuric_acid vent vs calcite/coal solid ore on lava_world
    setActiveCapytorioPlanet('lava_world');
    const acidTile = findFirstResourceTileOnActivePlanet('sulfuric_acid', 220, 2);
    assert.ok(acidTile, 'Should find a sulfuric_acid vent tile on lava_world');
    assert.equal(
      isRectClearOfOrePatches({ gx: acidTile.gx, gz: acidTile.gz, width: 1, height: 1 }, [], 0),
      true,
      'isRectClearOfOrePatches must exempt sulfuric_acid fluid vents'
    );
    const solidLavaTile =
      findFirstResourceTileOnActivePlanet('calcite', 180, 2) ??
      findFirstResourceTileOnActivePlanet('coal', 180, 2);
    assert.ok(solidLavaTile, 'Should find a solid calcite/coal tile on lava_world');
    assert.equal(
      isRectClearOfOrePatches({ gx: solidLavaTile.gx, gz: solidLavaTile.gz, width: 1, height: 1 }, [], 0),
      false,
      'isRectClearOfOrePatches tile-level fallback must still reject solid lava_world ores when oreZones is empty'
    );

    // Verify lithium_brine & fluorine vents on penguin_world
    setActiveCapytorioPlanet('penguin_world');
    const brineTile = findFirstResourceTileOnActivePlanet('lithium_brine', 220, 2);
    const fluorineTile = findFirstResourceTileOnActivePlanet('fluorine', 220, 2);
    assert.ok(brineTile, 'Should find a lithium_brine vent tile on penguin_world');
    assert.ok(fluorineTile, 'Should find a fluorine vent tile on penguin_world');
    assert.equal(
      isRectClearOfOrePatches({ gx: brineTile.gx, gz: brineTile.gz, width: 1, height: 1 }, [], 0),
      true,
      'isRectClearOfOrePatches must exempt lithium_brine fluid vents'
    );
    assert.equal(
      isRectClearOfOrePatches({ gx: fluorineTile.gx, gz: fluorineTile.gz, width: 1, height: 1 }, [], 0),
      true,
      'isRectClearOfOrePatches must exempt fluorine fluid vents'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F4-T1-05, F4-T2-02 & F4-T2-03: ore zone memoization returns defensive copies and invalidates on seed and search-window changes', () => {
  try {
    // F4-T1-05: defensive copy integrity on lava_world
    setActiveCapytorioMapGen(createCapytorioMapPreset('default', 424242), 'lava_world');
    const z1 = detectRawOrePatchZones(0, 0, 112);
    assert.ok(z1.length > 0, 'lava_world should have at least one ore zone');
    const origGx = z1[0].bounds.gx;
    z1[0].bounds.gx = -99999;
    const z2 = detectRawOrePatchZones(0, 0, 112);
    assert.equal(z2[0].bounds.gx, origGx, 'Cached ore zone bounds must be defensively copied');

    // F4-T2-02: same planet, different seed invalidates cache
    setActiveCapytorioMapGen(createCapytorioMapPreset('default', 101), 'lava_world');
    const seed101 = detectRawOrePatchZones(0, 0, 112);
    setActiveCapytorioMapGen(createCapytorioMapPreset('default', 202), 'lava_world');
    const seed202 = detectRawOrePatchZones(0, 0, 112);
    assert.notDeepEqual(seed202, seed101, 'Changing seed on lava_world must recompute ore zones');

    // F4-T2-03: distinct windows invalidate cache and stay within their window
    setActiveCapytorioMapGen(createCapytorioMapPreset('default', 424242), 'capys_world');
    const small = detectRawOrePatchZones(0, 0, 32);
    const large = detectRawOrePatchZones(0, 0, 112);
    const shifted = detectRawOrePatchZones(64, 64, 64);
    assert.ok(large.length >= small.length, 'Larger window should find at least as many patches as smaller window');
    for (const z of small) {
      assert.ok(
        z.bounds.gx >= -32 && z.bounds.gx + z.bounds.width <= 36,
        'Small window bounds must stay within radius 32'
      );
      assert.ok(
        z.bounds.gz >= -32 && z.bounds.gz + z.bounds.height <= 36,
        'Small window bounds must stay within radius 32'
      );
    }
    for (const z of shifted) {
      assert.ok(
        z.bounds.gx >= 0 && z.bounds.gx + z.bounds.width <= 132,
        'Shifted window bounds must stay within [0..132]'
      );
      assert.ok(
        z.bounds.gz >= 0 && z.bounds.gz + z.bounds.height <= 132,
        'Shifted window bounds must stay within [0..132]'
      );
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioStarterTutorialRunner: even-sized 2x2 footprint arrival matches findSafeTutorialStandTile floating center without oscillating', async () => {
  const { findSafeTutorialStandTile } = await import('./CapytorioTutorialRouters');
  const { CapytorioStarterTutorialRunner } = await import('./CapytorioStarterTutorialRunner');
  const { CAPYTORIO_TILE_SIZE } = await import('../core/CapytorioData');
  const engine = new CapytorioFactoryEngine();
  const fpGx = 10;
  const fpGz = 10;
  const fpW = 2;
  const fpH = 2;
  const arriveRadius = 15.0;
  const reachTiles = arriveRadius / CAPYTORIO_TILE_SIZE;
  // Position hero on the +X/+Z side so findSafeTutorialStandTile chooses a tile whose distance to
  // the floating center (10.5, 10.5) is <= reachTiles - 0.4, while its distance to floored (10, 10)
  // exceeds arriveRadius (15.207m > 15.0m).
  const stand = findSafeTutorialStandTile(
    engine,
    fpGx,
    fpGz,
    fpW,
    fpH,
    fpGx + 6,
    fpGz + 1,
    reachTiles,
    undefined,
    false
  );
  assert.ok(stand, 'Expected a safe stand tile on open ground');
  const hero = {
    x: stand.gx * CAPYTORIO_TILE_SIZE,
    z: stand.gz * CAPYTORIO_TILE_SIZE,
  };
  const runner = new CapytorioStarterTutorialRunner(engine, {
    getHeroLocalPos(out) {
      out.x = hero.x;
      out.z = hero.z;
    },
  });
  const runnerAny = runner as unknown as {
    heroPosScratch: { x: number; z: number };
    setWalkGoalToGrid: (
      gx: number,
      gz: number,
      arriveRadius: number,
      beaconKind: string,
      skipSettleBeat: boolean,
      buildFootprint: { gx: number; gz: number; w: number; h: number; isSolid: boolean }
    ) => boolean;
  };
  runnerAny.heroPosScratch.x = hero.x;
  runnerAny.heroPosScratch.z = hero.z;
  const arrived = runnerAny.setWalkGoalToGrid(
    fpGx + Math.floor((fpW - 1) * 0.5),
    fpGz + Math.floor((fpH - 1) * 0.5),
    arriveRadius,
    'build',
    false,
    { gx: fpGx, gz: fpGz, w: fpW, h: fpH, isSolid: false }
  );
  assert.equal(
    arrived,
    true,
    'Hero already standing on a findSafeTutorialStandTile perimeter tile for a 2x2 footprint must arrive immediately'
  );
});

test('PR1 Zero-Ore Routing: routeBeltWithTunnels & routePipeWithUndergrounds forbid surface AND underground spans over solid ore, while computeAllowedOreExitTiles lets miners exit cleanly', () => {
  try {
    const engine = createTestEngine(190201735);
    const oreZones = detectRawOrePatchZones(0, 0, 120);
    const ironZone = oreZones.find((z) => z.id.includes('iron_ore'));
    assert.ok(ironZone, 'Expected an iron_ore patch on seed 190201735');

    // Find a dry non-ore tile West of the patch and East of the patch on the same row
    const midZ = Math.floor(ironZone.bounds.gz + ironZone.bounds.height / 2);
    let westPt: { gx: number; gz: number } | null = null;
    let eastPt: { gx: number; gz: number } | null = null;
    for (let dx = 2; dx <= 24; dx++) {
      const gx = ironZone.bounds.gx - dx;
      if (!isSolidOreTile(gx, midZ) && engine.canFootprintFit(gx, midZ, 1, 1, undefined, false, false)) {
        westPt = { gx, gz: midZ };
        break;
      }
    }
    for (let dx = 2; dx <= 24; dx++) {
      const gx = ironZone.bounds.gx + ironZone.bounds.width + dx;
      if (!isSolidOreTile(gx, midZ) && engine.canFootprintFit(gx, midZ, 1, 1, undefined, false, false)) {
        eastPt = { gx, gz: midZ };
        break;
      }
    }
    assert.ok(westPt && eastPt, 'Expected dry non-ore start/goal flanking iron ore patch');

    const beltRoute = routeBeltWithTunnels(engine, westPt, eastPt, new Set<string>(), true, 80000, 4);
    assert.ok(beltRoute, 'Belt router must cleanly detour around the iron ore patch');
    for (const pt of beltRoute.path) {
      assert.equal(
        isSolidOreTile(pt.gx, pt.gz),
        false,
        `Belt surface tile (${pt.gx},${pt.gz}) must never sit on solid ore`
      );
    }
    for (const t of beltRoute.tunnels) {
      const dx = Math.sign(t.exit.gx - t.entry.gx);
      const dz = Math.sign(t.exit.gz - t.entry.gz);
      const span = Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
      for (let s = 0; s <= span; s++) {
        assert.equal(
          isSolidOreTile(t.entry.gx + dx * s, t.entry.gz + dz * s),
          false,
          `Underground belt span tile (${t.entry.gx + dx * s},${t.entry.gz + dz * s}) must never cross solid ore`
        );
      }
    }

    const pipeRoute = routePipeWithUndergrounds(engine, westPt, eastPt, new Set<string>(), 80000, 10);
    assert.ok(pipeRoute, 'Pipe router must cleanly detour around the iron ore patch');
    for (const pt of pipeRoute.path) {
      assert.equal(
        isSolidOreTile(pt.gx, pt.gz),
        false,
        `Pipe surface tile (${pt.gx},${pt.gz}) must never sit on solid ore`
      );
    }
    for (const t of pipeRoute.tunnels) {
      const dx = Math.sign(t.exit.gx - t.entry.gx);
      const dz = Math.sign(t.exit.gz - t.entry.gz);
      const span = Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
      for (let s = 0; s <= span; s++) {
        assert.equal(
          isSolidOreTile(t.entry.gx + dx * s, t.entry.gz + dz * s),
          false,
          `Underground pipe span tile (${t.entry.gx + dx * s},${t.entry.gz + dz * s}) must never cross solid ore`
        );
      }
    }

    // Mining exit exemption: start INSIDE the iron ore patch and exit onto eastPt
    let oreStart: { gx: number; gz: number } | null = null;
    for (let gx = ironZone.bounds.gx; gx < ironZone.bounds.gx + ironZone.bounds.width && !oreStart; gx++) {
      for (let gz = ironZone.bounds.gz; gz < ironZone.bounds.gz + ironZone.bounds.height && !oreStart; gz++) {
        if (isSolidOreTile(gx, gz) && engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
          oreStart = { gx, gz };
        }
      }
    }
    assert.ok(oreStart, 'Expected interior solid ore tile for mining exit check');
    const allowedExit = computeAllowedOreExitTiles(oreStart, 1, 24, engine);
    assert.ok(allowedExit.size >= 1, 'computeAllowedOreExitTiles must whitelist origin ore exit strip');
    const mineExit = routeBeltWithTunnels(
      engine,
      oreStart,
      eastPt,
      new Set<string>(),
      true,
      60000,
      4,
      undefined,
      14,
      allowedExit
    );
    assert.ok(mineExit, 'Mining belt with computeAllowedOreExitTiles must exit cleanly off its own ore patch');
    for (const pt of mineExit.path) {
      if (isSolidOreTile(pt.gx, pt.gz)) {
        assert.equal(
          allowedExit.has(tileKey(pt.gx, pt.gz)),
          true,
          `Ore tile (${pt.gx},${pt.gz}) used by mining exit belt must be strictly within allowedExit`
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('PR1 Underground Pipe Compaction: straight pipelines of lengths 12, 35, 70, and 120 pack into back-to-back pipe_to_ground pairs with zero multi-tile surface gaps', () => {
  try {
    const engine = createTestEngine(424242);
    // Find a clean open horizontal strip of 125 dry non-ore tiles
    let stripGx = 0;
    let stripGz = 0;
    let foundStrip = false;
    for (let gz = -180; gz <= 180 && !foundStrip; gz += 4) {
      for (let gx = -180; gx <= 50 && !foundStrip; gx += 10) {
        let clear = true;
        for (let dx = 0; dx <= 124; dx++) {
          if (
            isSolidOreTile(gx + dx, gz) ||
            !engine.canFootprintFit(gx + dx, gz, 1, 1, undefined, false, false) ||
            Math.abs(gx + dx) <= 3 && Math.abs(gz) <= 3
          ) {
            clear = false;
            break;
          }
        }
        if (clear) {
          stripGx = gx;
          stripGz = gz;
          foundStrip = true;
        }
      }
    }
    assert.equal(foundStrip, true, 'Expected a 125-tile dry non-ore horizontal strip on seed 424242');

    for (const len of [12, 35, 70, 120]) {
      const res = routePipeWithUndergrounds(
        engine,
        { gx: stripGx, gz: stripGz },
        { gx: stripGx + len, gz: stripGz },
        new Set<string>(),
        40000,
        10
      );
      assert.ok(res, `Expected straight pipeline of length ${len} to succeed`);
      const minPairs = Math.max(1, Math.floor((len - 2) / 11));
      assert.ok(
        res.tunnels.length >= minPairs,
        `Straight pipeline of length ${len} should chain >= ${minPairs} pipe_to_ground pairs, got ${res.tunnels.length}`
      );
      const tunnelSet = new Set<string>();
      for (const t of res.tunnels) {
        tunnelSet.add(tileKey(t.entry.gx, t.entry.gz));
        tunnelSet.add(tileKey(t.exit.gx, t.exit.gz));
      }
      // Verify zero consecutive interior surface pipes exist between chained underground pairs
      let consecutiveInteriorSurface = 0;
      for (let i = 1; i < res.path.length - 1; i++) {
        const k = tileKey(res.path[i].gx, res.path[i].gz);
        if (!tunnelSet.has(k)) {
          consecutiveInteriorSurface++;
          assert.ok(
            consecutiveInteriorSurface < 2,
            `Straight pipeline of length ${len} must not leave >= 2 consecutive interior surface pipes (found at index ${i})`
          );
        } else {
          consecutiveInteriorSurface = 0;
        }
      }
    }

    // Direct compaction test on a synthetic 15-tile straight run (even-split into 2 pairs = 0 leftover interior surface pipes)
    const syntheticPath = Array.from({ length: 16 }, (_, i) => ({ gx: stripGx + i, gz: stripGz }));
    const compacted = compactStraightPipeRunWithUndergrounds(
      engine,
      { path: syntheticPath, tunnels: [] },
      new Set<string>(),
      10
    );
    assert.equal(compacted.tunnels.length, 2, '14 interior straight tiles should evenly split into 2 back-to-back underground pairs');
    assert.equal(compacted.path.length, 6, 'Expected start + 2 underground pairs (4 endpoints) + goal = 6 placed tiles');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('PR1 Power Router & Conditional Landfill: relay poles never sit on solid ore, and conditional landfill bridges water while protecting offshore pump aprons', () => {
  try {
    const engine = createTestEngine(424242);
    const oreZones = detectRawOrePatchZones(0, 0, 120);
    const patch = oreZones.find((z) => z.bounds.width >= 6 && z.bounds.height >= 6);
    assert.ok(patch, 'Expected a solid ore patch for power bridge test');

    const midZ = Math.floor(patch.bounds.gz + patch.bounds.height / 2);
    const startX = patch.bounds.gx - 8;
    const endX = patch.bounds.gx + patch.bounds.width + 8;
    const reserved = new Set<string>();
    const existingNodes = [createPlannedPowerNode(startX, midZ, 'medium_electric_pole')];
    const bridge = planMultiTierPoleBridge(
      engine,
      existingNodes,
      endX,
      midZ,
      9,
      reserved,
      {
        small_electric_pole: 0,
        medium_electric_pole: 16,
        big_electric_pole: 8,
        substation: 0,
      }
    );
    assert.ok(bridge, 'Expected pole bridge across ore patch to route cleanly around ore');
    for (const pole of bridge) {
      assert.equal(
        isSolidOreTile(pole.gx, pole.gz),
        false,
        `Relay pole ${pole.toolId} at (${pole.gx},${pole.gz}) must never sit on solid ore`
      );
    }

    // Place an offshore_pump and verify collectProtectedShorelineWaterTiles shields its 3-tile water apron
    let pumpPos: { gx: number; gz: number } | null = null;
    outer: for (let r = 6; r <= 120; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (const [gx, gz] of [
          [dx, -r],
          [dx, r],
        ]) {
          const res = engine.placeMachine('offshore_pump', gx, gz, 0);
          if (res.ok) {
            pumpPos = { gx, gz };
            break outer;
          }
        }
      }
    }
    assert.ok(pumpPos, 'Expected a shoreline offshore_pump placement');
    const protectedWater = collectProtectedShorelineWaterTiles(engine, 3);
    assert.ok(protectedWater.size >= 1, 'collectProtectedShorelineWaterTiles must protect water adjacent to offshore_pump');
    for (const wk of protectedWater) {
      const [wx, wz] = wk.split(',').map(Number);
      assert.equal(isWaterTile(wx, wz), true, `Protected key ${wk} must be a water tile`);
      assert.ok(
        Math.abs(wx - pumpPos.gx) <= 3 && Math.abs(wz - pumpPos.gz) <= 3,
        `Protected water tile ${wk} must lie within apron radius 3 of offshore_pump`
      );
    }

    // Verify executePlannedTilePave lays landfill cleanly on a non-protected water tile
    let openWater: { gx: number; gz: number } | null = null;
    for (let dx = -25; dx <= 25 && !openWater; dx++) {
      for (let dz = -25; dz <= 25 && !openWater; dz++) {
        const gx = pumpPos.gx + dx;
        const gz = pumpPos.gz + dz;
        if (isWaterTile(gx, gz) && !protectedWater.has(tileKey(gx, gz))) {
          openWater = { gx, gz };
        }
      }
    }
    assert.ok(openWater, 'Expected a non-protected water tile near shoreline');
    const paveRes = executePlannedTilePave(engine, {
      kind: 'pave_tiles',
      tileId: 'landfill',
      tiles: [openWater],
      label: 'Test Landfill Bridge',
    });
    assert.equal(paveRes.ok, true, 'executePlannedTilePave must succeed');
    assert.equal(paveRes.pavedCount, 1, 'executePlannedTilePave must lay 1 landfill tile');
    assert.equal(engine.getTileOverlayAt(openWater.gx, openWater.gz), 'landfill');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Isolated factory module stamps produce expected outputs when input ports are prefilled (< 1s)', () => {
  try {
    const cases: Array<{
      name: string;
      spec: TutorialStampSpec;
      expectedOutputs: Array<{ portId: string; itemId: Parameters<typeof setupIsolatedStampModuleForTest>[1]['ports'][number]['resourceTag'] & string }>;
      extraStock?: Array<{ portId: string; itemId: Parameters<typeof setupIsolatedStampModuleForTest>[1]['ports'][number]['resourceTag'] & string; count: number }>;
      maxSimSec: number;
    }> = [
      {
        name: 'SPINE_MILITARY_STEEL_AMMO_STAMP',
        spec: SPINE_MILITARY_STEEL_AMMO_STAMP,
        expectedOutputs: [
          { portId: 'steel_out', itemId: 'steel_plate' },
          { portId: 'piercing_out', itemId: 'piercing_rounds_magazine' },
        ],
        maxSimSec: 60,
      },
      {
        name: 'MILITARY_STEEL_AMMO_STAMP',
        spec: MILITARY_STEEL_AMMO_STAMP,
        expectedOutputs: [{ portId: 'piercing_out', itemId: 'piercing_rounds_magazine' }],
        maxSimSec: 60,
      },
      {
        name: 'SPINE_BLUE_ENGINE_UNIT_STAMP',
        spec: SPINE_BLUE_ENGINE_UNIT_STAMP,
        expectedOutputs: [{ portId: 'engine_out', itemId: 'engine_unit' }],
        maxSimSec: 50,
      },
      {
        name: 'SCIENCE_LOGISTICS_FEEDER_STAMP',
        spec: SCIENCE_LOGISTICS_FEEDER_STAMP,
        expectedOutputs: [
          { portId: 'belt_out', itemId: 'transport_belt' },
          { portId: 'inserter_out', itemId: 'inserter' },
        ],
        maxSimSec: 30,
      },
      {
        name: 'RED_SCIENCE_WING_STAMP',
        spec: RED_SCIENCE_WING_STAMP,
        expectedOutputs: [{ portId: 'red_out', itemId: 'automation_science_pack' }],
        maxSimSec: 30,
      },
      {
        name: 'GREEN_SCIENCE_WING_STAMP',
        spec: GREEN_SCIENCE_WING_STAMP,
        expectedOutputs: [{ portId: 'green_out', itemId: 'logistic_science_pack' }],
        maxSimSec: 30,
      },
    ];

    for (const tc of cases) {
      const engine = new CapytorioFactoryEngine();
      engine.resetToBlankStarterField();
      const rig = setupIsolatedStampModuleForTest(engine, tc.spec, { originGx: 10, originGz: 10 });
      if (tc.extraStock) {
        for (const extra of tc.extraStock) {
          const chestLoc = rig.inputChests.get(extra.portId);
          assert.ok(chestLoc, `${tc.name}: missing input chest for ${extra.portId}`);
          const chest = engine.getMachineAt(chestLoc.gx, chestLoc.gz);
          assert.ok(chest, `${tc.name}: chest entity missing at (${chestLoc.gx},${chestLoc.gz})`);
          chest.outputBuffer[extra.itemId] = extra.count;
        }
      }
      const sim = simulateEngineUntil(
        engine,
        () => tc.expectedOutputs.every((o) => rig.countProducedOutput(o.portId, o.itemId) > 0),
        tc.maxSimSec,
        0.1
      );
      assert.equal(
        sim.matched,
        true,
        `${tc.name} must produce all expected outputs within ${tc.maxSimSec}s: ${JSON.stringify(
          tc.expectedOutputs.map((o) => ({
            portId: o.portId,
            itemId: o.itemId,
            count: rig.countProducedOutput(o.portId, o.itemId),
          }))
        )}`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Even 50/50 splitters inside Military & Engine stamps prevent serial starvation under trickle Iron flow', () => {
  try {
    // 1) SPINE_MILITARY_STEEL_AMMO_STAMP: 1 Iron Plate every 2s feeds Main Bus Steel, Piercing Steel, AND Firearm Magazine
    {
      const engine = new CapytorioFactoryEngine();
      engine.resetToBlankStarterField();
      const rig = setupIsolatedStampModuleForTest(engine, SPINE_MILITARY_STEEL_AMMO_STAMP, {
        originGx: 10,
        originGz: 10,
        stockByPortId: { iron_in: 0 },
      });
      const ironChestLoc = rig.inputChests.get('iron_in')!;
      const ironChest = engine.getMachineAt(ironChestLoc.gx, ironChestLoc.gz)!;
      // Inject 1 Iron Plate every 2s for 90s (45 plates total — far below a single furnace's 100-plate stack)
      for (let sec = 0; sec < 90; sec++) {
        if (sec % 2 === 0) {
          ironChest.outputBuffer.iron_plate = (ironChest.outputBuffer.iron_plate ?? 0) + 1;
        }
        for (let sub = 0; sub < 10; sub++) engine.step(0.1);
      }
      const furnaces = Array.from(engine.machines.values()).filter((m) => m.type === 'furnace');
      const firearmAsm = Array.from(engine.machines.values()).find(
        (m) => m.type === 'assembler' && m.recipeId === 'firearm_magazine'
      )!;
      const piercingAsm = Array.from(engine.machines.values()).find(
        (m) => m.type === 'assembler' && m.recipeId === 'piercing_rounds_magazine'
      )!;
      const steelOnBus = rig.countProducedOutput('steel_out', 'steel_plate');
      const firearmProduced =
        (firearmAsm.outputBuffer.firearm_magazine ?? 0) +
        (piercingAsm.inputBuffer.firearm_magazine ?? 0) +
        rig.countProducedOutput('piercing_out', 'piercing_rounds_magazine');
      const directSteelProduced =
        (furnaces[1]?.outputBuffer.steel_plate ?? 0) +
        (piercingAsm.inputBuffer.steel_plate ?? 0) +
        rig.countProducedOutput('piercing_out', 'piercing_rounds_magazine');
      assert.ok(steelOnBus > 0, `Main Bus Steel furnace must produce steel under trickle Iron (got ${steelOnBus})`);
      assert.ok(directSteelProduced > 0, `Direct Steel furnace must produce steel under trickle Iron (got ${directSteelProduced})`);
      assert.ok(firearmProduced > 0, `Firearm Magazine assembler must receive Iron & craft under trickle Iron (got ${firearmProduced})`);
    }

    // 2) SPINE_BLUE_ENGINE_UNIT_STAMP: 1 Iron Plate every 2s feeds BOTH Pipe AND Gear assemblers simultaneously
    {
      const engine = new CapytorioFactoryEngine();
      engine.resetToBlankStarterField();
      const rig = setupIsolatedStampModuleForTest(engine, SPINE_BLUE_ENGINE_UNIT_STAMP, {
        originGx: 10,
        originGz: 10,
        stockByPortId: { iron_in: 0 },
      });
      const ironChestLoc = rig.inputChests.get('iron_in')!;
      const ironChest = engine.getMachineAt(ironChestLoc.gx, ironChestLoc.gz)!;
      for (let sec = 0; sec < 40; sec++) {
        if (sec % 2 === 0) {
          ironChest.outputBuffer.iron_plate = (ironChest.outputBuffer.iron_plate ?? 0) + 1;
        }
        for (let sub = 0; sub < 10; sub++) engine.step(0.1);
      }
      const engineAsm = Array.from(engine.machines.values()).find(
        (m) => m.type === 'assembler' && m.recipeId === 'engine_unit'
      )!;
      const enginesOut = rig.countProducedOutput('engine_out', 'engine_unit');
      const pipesFed = (engineAsm.inputBuffer.pipe ?? 0) + enginesOut * 2;
      const gearsFed = (engineAsm.inputBuffer.iron_gear_wheel ?? 0) + enginesOut;
      assert.ok(pipesFed > 0 && gearsFed > 0, `Even splitter must feed BOTH Pipe (${pipesFed}) and Gear (${gearsFed}) under trickle Iron`);
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('inferStaticBeltItemTopology and primeConnectedSupplyBeltsForTest resolve t=0 chains without jumping gaps', () => {
  try {
    const engine = new CapytorioFactoryEngine();
    engine.applyMapGenConfig(createCapytorioMapPreset('default', 424242), true);
    configureHeadlessNonBioTestEngine(engine);
    engine.freeBuildMode = true;

    // Build an empty t=0 chain:
    // Ore Chest (10,20) -> Inserter (11,20) -> Furnace (12,20 2x2) -> Inserter (14,20) -> Buffer Chest (15,20)
    // -> Inserter (16,20) -> Belt (17,20) -> Input Tunnel (18,20) ... Output Tunnel (21,20) -> Belt (22,20)
    // -> Belt-to-Belt Inserter (23,20) -> Belt (24,20)   [GAP at (25,20)]   Disconnected Belt (26,20)
    engine.placeMachine('steel_chest', 10, 20, 0);
    engine.getMachineAt(10, 20)!.outputBuffer.iron_ore = 50;
    engine.placeMachine('inserter', 11, 20, 1);
    engine.placeMachine('stone_furnace', 12, 20, 0);
    engine.getMachineAt(12, 20)!.inputBuffer.iron_ore = 1;
    engine.placeMachine('inserter', 14, 20, 1);
    engine.placeMachine('steel_chest', 15, 20, 0);
    engine.placeMachine('inserter', 16, 20, 1);
    engine.placeMachine('transport_belt', 17, 20, 1);
    engine.placeMachine('underground_belt', 18, 20, 1);
    engine.placeMachine('underground_belt', 21, 20, 1);
    engine.placeMachine('transport_belt', 22, 20, 1);
    engine.placeMachine('inserter', 23, 20, 1);
    engine.placeMachine('transport_belt', 24, 20, 1);
    // Deliberate 1-tile gap at (25,20) before disconnected belt at (26,20)
    engine.placeMachine('transport_belt', 26, 20, 1);

    const topo = inferStaticBeltItemTopology(engine);
    assert.equal(topo.beltItemsByTile.get(tileKey(17, 20))?.has('iron_plate'), true, 'Buffer chest -> belt must infer iron_plate at t=0');
    assert.equal(topo.beltItemsByTile.get(tileKey(22, 20))?.has('iron_plate'), true, 'Paired tunnel -> belt must infer iron_plate at t=0');
    assert.equal(topo.beltItemsByTile.get(tileKey(24, 20))?.has('iron_plate'), true, 'Belt -> inserter -> belt must infer iron_plate at t=0');
    assert.equal(topo.beltItemsByTile.get(tileKey(26, 20)), undefined, 'Disconnected belt across gap must NOT infer any item');

    const primed = primeConnectedSupplyBeltsForTest(engine);
    assert.ok(primed.primedTiles >= 3, `Expected >= 3 connected belts primed, got ${primed.primedTiles}`);
    assert.ok(engine.getMachineAt(24, 20)!.beltItems.length > 0, 'Connected downstream belt must be primed');
    assert.equal(engine.getMachineAt(26, 20)!.beltItems.length, 0, 'Disconnected belt across gap must remain empty after priming');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('configureHeadlessNonBioTestEngine keeps logistics tests free of dogs, pollution, fallen trees, and oranges', () => {
  try {
    const engine = new CapytorioFactoryEngine();
    engine.applyMapGenConfig(createCapytorioMapPreset('default', 424242), true);
    configureHeadlessNonBioTestEngine(engine);
    engine.freeBuildMode = true;

    // Place a coal-burning furnace and harvest/clear a forest area
    engine.placeMachine('stone_furnace', 10, 10, 0);
    const f = engine.getMachineAt(10, 10)!;
    f.inputBuffer.coal = 10;
    f.inputBuffer.iron_ore = 10;
    for (let i = 0; i < 60; i++) engine.step(0.1);

    assert.equal(engine.headlessLogisticsTestMode, true);
    assert.equal(engine.sausageDogsEnabled, false);
    assert.equal(engine.fallenTrees.length, 0, 'headlessLogisticsTestMode must suppress rolling felled trees');
    assert.equal(engine.spilledItems.length, 0, 'headlessLogisticsTestMode must suppress spilled oranges/items');
    assert.equal(engine.beltOrangeCount, 0, 'headlessLogisticsTestMode must keep beltOrangeCount at 0');
    assert.equal(engine.pollutionUnits, 0, 'headlessLogisticsTestMode must disable pollution accumulation/diffusion');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('routeBeltWithTunnels avoids unnecessary empty-grass tunnels across Fluid Chase and supports direct goalTunnelExitDir entry', () => {
  try {
    const engine = new CapytorioFactoryEngine();
    engine.applyMapGenConfig(createCapytorioMapPreset('default', 424242), true);
    configureHeadlessNonBioTestEngine(engine);
    engine.freeBuildMode = true;

    // 1) Perpendicular crossing across empty softAvoidRunways band (x=22..25) with longitudinalAvoidDir=2 (South)
    //    must stay on the surface (0 tunnels!) rather than jumping over empty grass.
    const softAvoid = new Set<string>();
    for (let gx = 22; gx <= 25; gx++) {
      for (let gz = 10; gz <= 30; gz++) {
        softAvoid.add(tileKey(gx, gz));
      }
    }
    const cross = routeBeltWithTunnels(
      engine,
      { gx: 20, gz: 20 },
      { gx: 27, gz: 20 },
      new Set<string>(),
      true,
      12000,
      4,
      softAvoid,
      2.5,
      undefined,
      undefined,
      1,
      2
    );
    assert.ok(cross, 'Perpendicular crossing across empty Fluid Chase must succeed');
    assert.equal(cross.tunnels.length, 0, `Perpendicular crossing over empty grass must use 0 tunnels, got ${cross.tunnels.length}`);

    // 2) Direct goal tunnel entry when immediate surface neighbors around goal are blocked (`goalHasEntry` regression)
    const blocked = new Set<string>([
      tileKey(33, 20),
      tileKey(34, 19),
      tileKey(34, 21),
      tileKey(35, 20),
    ]);
    const tunneledGoal = routeBeltWithTunnels(
      engine,
      { gx: 30, gz: 20 },
      { gx: 34, gz: 20 },
      blocked,
      true,
      12000,
      4,
      undefined,
      2.5,
      undefined,
      undefined,
      1
    );
    assert.ok(tunneledGoal, 'routeBeltWithTunnels must reach goal directly via underground tunnel when goalTunnelExitDir is clear');
    assert.ok(tunneledGoal.tunnels.length >= 1, 'Expected at least 1 underground tunnel hopping the wall into goal');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Starter and Coal Power tutorial plans use plain human-readable copy with zero internal coordinate jargon', () => {
  try {
    const engine = new CapytorioFactoryEngine();
    engine.applyMapGenConfig(createCapytorioMapPreset('default', 424242), true);
    configureHeadlessNonBioTestEngine(engine);

    const starter = planStarterFactoryForEngine(engine);
    assert.equal(starter.ok, true, `Starter plan failed: ${starter.ok ? '' : starter.reason}`);
    const coal = planCoalPowerTutorialForEngine(engine);
    assert.equal(coal.ok, true, `Coal plan failed: ${coal.ok ? '' : coal.reason}`);

    const bannedJargonRe = /\bt\s*=\s*\d|\b(?:16|30)-tile\b|\bLane\s+[01]\b|\bHalf-Belt\b|\bFluid Chase\b|\bUmbilical\b|\bspace_platform_\d+\b/i;
    const allPhases = [...(starter.ok ? (starter.plan?.phases ?? []) : []), ...(coal.ok ? coal.plan.phases : [])];
    assert.ok(allPhases.length >= 6, `Expected >= 6 Starter + Coal phases to audit, got ${allPhases.length}`);
    for (const ph of allPhases) {
      assert.equal(bannedJargonRe.test(ph.title), false, `Phase title leaked jargon: "${ph.title}"`);
      assert.equal(bannedJargonRe.test(ph.summary), false, `Phase summary leaked jargon: "${ph.summary}"`);
      for (const act of ph.actions) {
        if ('label' in act && typeof act.label === 'string') {
          assert.equal(bannedJargonRe.test(act.label), false, `Action label leaked jargon: "${act.label}"`);
        }
        if ('thought' in act && typeof act.thought === 'string') {
          assert.equal(bannedJargonRe.test(act.thought), false, `Action thought leaked jargon: "${act.thought}"`);
        }
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});






