import test from 'node:test';
import assert from 'node:assert/strict';
import { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
import { createCapytorioMapPreset } from './FactorioMapExchangeCodec';
import {
  computeMachineSizeForDir,
  createHubSymmetry,
  dirBetweenAdjacentTiles,
  tileKey,
  transformFrameSubRect,
  transformFrameTile,
  transformHubDir,
  transformHubMachine,
  transformHubPoint,
} from './CapytorioTutorialSpatialCore';
import {
  findCoveringPoleTile,
  routeBeltWithTunnels,
  routeHeatPipePath,
  routePipeWithUndergrounds,
  routeWalkableHeroPath,
} from './CapytorioTutorialRouters';
import {
  evaluateStampPlacement,
  instantiateTutorialStamp,
  reserveInstantiatedStamp,
  searchBestStampPlacements,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  auditFactoryBottlenecks,
  solveProductionDag,
} from './CapytorioRecipeDagSolver';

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
