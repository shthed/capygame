/**
 * Unit test suite for 3D ground height & depth, higher sculpted cliffs, ore mounds lowering
 * proportionally into excavated quarry dips, extended `+` mining-drill areas (including under
 * adjacent buildings), and sloped uphill belt slowdown + conveyor bucket ramp growth.
 */

import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ensureCapytorioCatalogLoaded,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../core/CapytorioData';
import {
  BELT_SLOPE_MIN_SPEED_MULT,
  CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES,
  CLIFF_TERRACE_SUPPORT_FULL_RADIUS_TILES,
  computeBeltBucketGrowth01,
  computeBeltSlopeGrade,
  computeBeltSlopeSpeedMultiplier,
  computeCapytorioBaseGroundReliefY,
  computeCapytorioOreHeightDeltaY,
  computeCapytorioTerraceElevationY,
  computeCliffTerraceSupportWeight,
  computeCliffTerrainElevationBoostY,
  evaluateBeltSlopeInfo,
  getCapytorioMiningAreaBounds,
  getCapytorioMiningDrillAreaPadding,
  getFactorioCliffOutwardNormal,
} from './CapytorioTerrainRelief';
import {
  bakeCapytorioClipmapChunkForWorker,
  bakeCapytorioGameplayChunkForWorker,
  linearToSrgbByte,
  sampleCapytorioChunkBaseHeightAt,
  getCapytorioChunkCliffTileIndices,
  getOrBakeCapytorioClipmapChunkRGBA,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioCliffAt,
  sampleCapytorioCliffTerraceAt,
  sampleCapytorioCliffTerraceWeightAt,
  sampleCapytorioFastUniformTerraceAt,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from './CapytorioTerrainGen';
import { DEFAULT_CAPYTORIO_MAP_GEN_CONFIG } from '../core/CapytorioMapExchangeCodec';
import { CAPYTORIO_CLIPMAP_RINGS } from './CapytorioOrbitalLodMath';
import {
  CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES,
  CAPYTORIO_MAX_VIEW_RADIUS_TILES,
  computeCapytorioCliffFrustumBounds,
  type CapytorioTileWindowBounds,
} from '../render/CapytorioAdaptiveLod';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { Capytorio3DRenderer } from '../render/CapytorioMeshBuilder';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

test('CapytorioTerrainRelief pure math: cliff uplift, proportional ore lump-to-dip, extended + areas & bucket ramp curve', () => {
  // 1. Cliff elevation boost: cliff ridges & interior mesas rise well above surrounding terrain
  const flatBoost = computeCliffTerrainElevationBoostY(false, 0, 0, 10, 10);
  const apronBoost = computeCliffTerrainElevationBoostY(false, 2, 1, 10, 10);
  const edgeCliffBoost = computeCliffTerrainElevationBoostY(true, 1, 0, 10, 10);
  const mesaCliffBoost = computeCliffTerrainElevationBoostY(true, 4, 4, 10, 10);
  assert.equal(flatBoost, 0);
  assert.ok(apronBoost > 0.1 && apronBoost < 0.5, `Expected gentle talus apron, got ${apronBoost}`);
  assert.ok(edgeCliffBoost > 1.8, `Expected cliff edge >= 1.8m high, got ${edgeCliffBoost}`);
  assert.ok(
    mesaCliffBoost > edgeCliffBoost + 0.7,
    `Expected interior cliff mesa (${mesaCliffBoost}) higher than cliff edge (${edgeCliffBoost})`
  );

  // 2. Ore mound -> proportional lowering -> mined-out dip
  const yFull = computeCapytorioOreHeightDeltaY(2000, 2000, false);
  const y75 = computeCapytorioOreHeightDeltaY(2000, 1500, false);
  const y50 = computeCapytorioOreHeightDeltaY(2000, 1000, false);
  const y25 = computeCapytorioOreHeightDeltaY(2000, 500, false);
  const yEmpty = computeCapytorioOreHeightDeltaY(2000, 0, false);
  const yEmptyDrillCore = computeCapytorioOreHeightDeltaY(2000, 0, true);
  assert.ok(yFull > 0.25, `Untouched ore should form a small lump > 0.25m, got ${yFull}`);
  assert.ok(yFull > y75 && y75 > y50 && y50 > y25 && y25 > yEmpty, 'Ground must lower monotonically with remaining ore');
  assert.ok(yEmpty < -0.8, `Depleted ore should form a quarry dip < -0.8m, got ${yEmpty}`);
  assert.ok(
    yEmptyDrillCore < yEmpty - 0.2,
    `Drill bore center (${yEmptyDrillCore}) should dig slightly deeper than outer dip (${yEmpty})`
  );
  // Check linearity / proportionality: equal 25% steps lower by identical height deltas
  const step1 = yFull - y75;
  const step2 = y75 - y50;
  const step3 = y50 - y25;
  const step4 = y25 - yEmpty;
  assert.ok(Math.abs(step1 - step2) < 1e-6 && Math.abs(step2 - step3) < 1e-6 && Math.abs(step3 - step4) < 1e-6);

  // 3. Extended + mining area padding
  assert.equal(getCapytorioMiningDrillAreaPadding('burner_mining_drill'), 0);
  assert.equal(getCapytorioMiningDrillAreaPadding('electric_mining_drill'), 1);
  assert.equal(getCapytorioMiningDrillAreaPadding('big_mining_drill'), 4);
  const elecBounds = getCapytorioMiningAreaBounds(10, 20, 3, 3, 'electric_mining_drill');
  assert.deepEqual(elecBounds, { minGx: 9, maxGx: 13, minGz: 19, maxGz: 23, padding: 1 });
  const bigBounds = getCapytorioMiningAreaBounds(10, 20, 5, 5, 'big_mining_drill');
  assert.deepEqual(bigBounds, { minGx: 6, maxGx: 18, minGz: 16, maxGz: 28, padding: 4 });

  // 4. Belt slope slowdown & bucket ramp growth
  assert.equal(computeBeltSlopeSpeedMultiplier(0), 1.0);
  assert.equal(computeBeltSlopeSpeedMultiplier(-0.2), 1.0);
  assert.equal(computeBeltBucketGrowth01(0), 0);
  assert.equal(computeBeltBucketGrowth01(-0.25), 0);
  const gentleGrade = computeBeltSlopeGrade(-0.25, 0, CAPYTORIO_TILE_SIZE); // 0.10
  const steepGrade = computeBeltSlopeGrade(-0.75, 0, CAPYTORIO_TILE_SIZE);  // 0.30
  assert.ok(
    computeBeltSlopeSpeedMultiplier(gentleGrade) < 1.0 &&
      computeBeltSlopeSpeedMultiplier(steepGrade) < computeBeltSlopeSpeedMultiplier(gentleGrade) &&
      computeBeltSlopeSpeedMultiplier(2.0) >= BELT_SLOPE_MIN_SPEED_MULT
  );
  const gentleBucket = computeBeltBucketGrowth01(gentleGrade);
  const steepBucket = computeBeltBucketGrowth01(steepGrade);
  assert.ok(gentleBucket > 0.1 && gentleBucket < 0.4, `Gentle ramp buckets should start small, got ${gentleBucket}`);
  assert.ok(steepBucket > 0.95, `Steep ramp buckets should reach full size, got ${steepBucket}`);

  const info = evaluateBeltSlopeInfo(-0.6, 0.0, CAPYTORIO_TILE_SIZE);
  assert.ok(info.pitchRad > 0.2 && info.lenScale > 1.02 && info.speedMult < 0.8 && info.bucketGrowth01 > 0.7);

  // 5. Rolling natural ground relief varies across dry land without extreme slopes on open plains
  let minR = Infinity;
  let maxR = -Infinity;
  for (let gx = -40; gx <= 40; gx += 4) {
    for (let gz = -40; gz <= 40; gz += 4) {
      const y = computeCapytorioBaseGroundReliefY(gx, gz, 1337, 'capys_world');
      if (y < minR) minR = y;
      if (y > maxR) maxR = y;
    }
  }
  assert.ok(maxR - minR > 0.35, `Expected noticeable 3D ground relief variation, got range ${maxR - minR}`);
  // 6. Factorio cliff terrace elevations & 20-orientation outward normals
  assert.equal(computeCapytorioTerraceElevationY(0), 0);
  assert.ok(computeCapytorioTerraceElevationY(1) >= 2.5);
  assert.ok(computeCapytorioTerraceElevationY(2) > computeCapytorioTerraceElevationY(1) + 1.5);
  assert.deepEqual(getFactorioCliffOutwardNormal(1), [0, 1]); // west_to_east -> South (+Z)
  assert.deepEqual(getFactorioCliffOutwardNormal(2), [-1, 0]); // north_to_south -> West (-X)
  assert.deepEqual(getFactorioCliffOutwardNormal(3), [0, -1]); // east_to_west -> North (-Z)
  assert.deepEqual(getFactorioCliffOutwardNormal(4), [1, 0]); // south_to_north -> East (+X)
});

test('CapytorioFactoryEngine: cliffs follow Factorio one-sided contour terraces and blasting opens a sloped ramp', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 12345,
      cliffFrequency: 1,
      cliffRichness: 1,
    });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();

    // Find a procedural cliff tile outside Factorio's Capys World starting area
    let cliffCoord: { gx: number; gz: number } | null = null;
    for (let r = 180; r <= 420 && !cliffCoord; r += 2) {
      for (let gx = -r; gx <= r; gx += 2) {
        if (sampleCapytorioCliffAt(gx, r) > 0) {
          cliffCoord = { gx, gz: r };
          break;
        }
        if (sampleCapytorioCliffAt(gx, -r) > 0) {
          cliffCoord = { gx, gz: -r };
          break;
        }
      }
      if (cliffCoord) break;
      for (let gz = -r; gz <= r; gz += 2) {
        if (sampleCapytorioCliffAt(r, gz) > 0) {
          cliffCoord = { gx: r, gz };
          break;
        }
        if (sampleCapytorioCliffAt(-r, gz) > 0) {
          cliffCoord = { gx: -r, gz };
          break;
        }
      }
    }
    assert.ok(cliffCoord, 'Expected to locate a procedural cliff tile outside sanctuary');
    const cliffCode = engine.getCliffCodeAt(cliffCoord.gx, cliffCoord.gz);
    assert.ok(cliffCode >= 1 && cliffCode <= 20, `Expected valid Factorio cliff orientation code 1..20, got ${cliffCode}`);
    const [nx, nz] = getFactorioCliffOutwardNormal(cliffCode);
    const sx = Math.round(nx);
    const sz = Math.round(nz);

    const hBefore = engine.getTileGroundHeightAt(cliffCoord.gx, cliffCoord.gz);
    assert.ok(hBefore > 2.2, `Cliff rim must stand elevated in 3D (> 2.2m), got ${hBefore}`);

    // Verify true Factorio one-sided terrace step: plateau behind cliff is significantly higher than valley ahead
    const valleyY = engine.getTileGroundHeightAt(cliffCoord.gx + sx * 3, cliffCoord.gz + sz * 3);
    const plateauY = engine.getTileGroundHeightAt(cliffCoord.gx - sx * 3, cliffCoord.gz - sz * 3);
    assert.ok(
      plateauY > valleyY + 1.8,
      `High Factorio plateau (${plateauY.toFixed(2)}m) must stand above lower valley (${valleyY.toFixed(2)}m)`
    );

    const revBefore = engine.groundHeightRevision;
    const blast = engine.throwCliffExplosivesAt(cliffCoord.gx, cliffCoord.gz, 2.5, { freeBuild: true });
    assert.equal(blast.ok, true);
    assert.ok(engine.groundHeightRevision !== revBefore, 'Clearing cliffs must advance groundHeightRevision');

    const hAfter = engine.getTileGroundHeightAt(cliffCoord.gx, cliffCoord.gz);
    assert.ok(
      hAfter < hBefore - 0.8 && hAfter > valleyY + 0.15,
      `Blasted cliff tile should relax into a sloped ramp connecting valley (${valleyY.toFixed(2)}m) and plateau (${plateauY.toFixed(2)}m) (before=${hBefore.toFixed(2)}, after=${hAfter.toFixed(2)})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioFactoryEngine: electric miner gathers + tiles even under adjacent buildings, lowers ground proportionally, and digs its own hole', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    engine.freeBuildMode = true;

    // Pick a dry clear patch near the sanctuary and seed a synthetic ore pocket ONLY under the
    // drill's outer +1 tile (under an adjacent chest!) plus one tile under the drill footprint.
    const demoOres = (engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }).demoOreOverrides;

    // Clear area around (10..18, 10..18)
    const drillGx = 12;
    const drillGz = 12;
    // Place ore strictly in the outer +1 border tile at (11, 13) — OUTSIDE the 3x3 [12..14, 12..14] footprint!
    demoOres.set('11,13', { resource: 'iron_ore', initialAmount: 6 });

    // Place an adjacent Iron chest directly ON TOP of that +1 ore tile (11, 13)!
    const chestRes = engine.placeMachine('iron_chest', 11, 13, 0);
    assert.equal(chestRes.ok, true, `Should place adjacent chest on (11,13): ${chestRes.reason}`);

    // Confirm untouched ore forms a small lump compared to bare neighboring ground
    const bareHeightBefore = engine.getTileGroundHeightAt(11, 12);
    const oreLumpHeight = engine.getTileGroundHeightAt(11, 13);
    assert.ok(
      oreLumpHeight > bareHeightBefore + 0.18,
      `Untouched ore tile (${oreLumpHeight}) must form a raised lump above bare neighbor (${bareHeightBefore})`
    );

    // Place 3x3 Electric mining drill at (12, 12): NO ore directly under 3x3 footprint, ONLY in +1 tile under the adjacent chest!
    const drillRes = engine.placeMachine('electric_mining_drill', drillGx, drillGz, 1);
    assert.equal(
      drillRes.ok,
      true,
      `Electric mining drill must be placeable when ore is in its +1 extended mining area: ${drillRes.reason}`
    );

    // Power it with a substation / solar panel right next to it
    engine.placeMachine('substation', 16, 12, 0);
    engine.placeMachine('solar_panel', 16, 15, 0);
    engine.placeMachine('solar_panel', 19, 15, 0);
    // Catch output in a chest right at front eject tile (15, 13)
    const outChest = engine.placeMachine('iron_chest', 15, 13, 0);
    assert.equal(outChest.ok, true);

    // Step simulation until the drill mines ALL 6 units of ore from under the adjacent chest!
    let prevY = oreLumpHeight;
    let loweredCount = 0;
    for (let i = 0; i < 600; i++) {
      engine.step(0.1);
      const curY = engine.getTileGroundHeightAt(11, 13);
      if (curY < prevY - 0.05) {
        loweredCount++;
        prevY = curY;
      }
      if (!engine.getResourceAt(11, 13)) break;
    }

    assert.equal(
      engine.getResourceAt(11, 13),
      null,
      'Electric mining drill must completely mine all ore from its +1 tile even underneath an adjacent Iron chest'
    );
    assert.ok(loweredCount >= 3, `Ground must lower progressively as ore is mined (observed ${loweredCount} drops)`);

    const depletedDipHeight = engine.getTileGroundHeightAt(11, 13);
    assert.ok(
      depletedDipHeight < bareHeightBefore - 0.55,
      `Fully mined ore tile (${depletedDipHeight}) must settle into a sunken dip below bare ground (${bareHeightBefore})`
    );
    const produced =
      (outChest.machine?.inputBuffer.iron_ore ?? 0) +
      (outChest.machine?.outputBuffer.iron_ore ?? 0) +
      (drillRes.machine?.outputBuffer.iron_ore ?? 0);
    assert.ok(produced >= 6, `Expected >= 6 iron_ore mined from +1 tile under chest, got ${produced}`);

    // Now test miner digging its own hole directly beneath its 3x3 footprint!
    const drill2Gx = 22;
    const drill2Gz = 12;
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        demoOres.set(`${drill2Gx + dx},${drill2Gz + dz}`, { resource: 'copper_ore', initialAmount: 4 });
      }
    }
    const drill2Res = engine.placeMachine('electric_mining_drill', drill2Gx, drill2Gz, 1);
    assert.equal(drill2Res.ok, true);
    engine.placeMachine('iron_chest', drill2Gx + 3, drill2Gz + 1, 0);
    engine.placeMachine('substation', drill2Gx + 4, drill2Gz + 1, 0);
    engine.placeMachine('solar_panel', drill2Gx + 4, drill2Gz + 4, 0);
    engine.placeMachine('solar_panel', drill2Gx + 7, drill2Gz + 4, 0);

    const drill2StartY = engine.getMachineGroundHeight(drill2Res.machine!);
    for (let i = 0; i < 1200; i++) {
      engine.step(0.1);
      if (drill2Res.machine!.depleted) break;
    }
    const drill2EndY = engine.getMachineGroundHeight(drill2Res.machine!);
    assert.ok(
      drill2EndY < drill2StartY - 1.0,
      `Miner must dig its own hole and sink substantially (startY=${drill2StartY.toFixed(2)}, endY=${drill2EndY.toFixed(2)})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioFactoryEngine: uphill belt climbing out of a dug miner pit slows down and grows buckets', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    engine.freeBuildMode = true;

    const demoOres = (engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }).demoOreOverrides;
    const oreOverrides = (engine as unknown as {
      oreRemainingOverrides: Map<string, number>;
    }).oreRemainingOverrides;

    // Create a deep excavated quarry pit on gx=28..30, gz=20..22 and place a belt climbing East out of the pit at (31, 21)
    for (let gx = 28; gx <= 30; gx++) {
      for (let gz = 20; gz <= 22; gz++) {
        demoOres.set(`${gx},${gz}`, { resource: 'iron_ore', initialAmount: 5000 });
        oreOverrides.set(`${gx},${gz}`, 0); // Fully mined pit!
      }
    }
    // Force height cache invalidation by bumping oreDepletionRevision via clear/place
    const rampBeltRes = engine.placeMachine('transport_belt', 30, 21, 1); // East (+X) from pit interior (29.5) to rim (30.5)
    const rimBeltRes = engine.placeMachine('transport_belt', 31, 21, 1); // Next belt across pit rim seam
    const flatBeltRes = engine.placeMachine('transport_belt', 36, 21, 1); // Flat open meadow far from pit
    assert.equal(rampBeltRes.ok, true);
    assert.equal(rimBeltRes.ok, true);
    assert.equal(flatBeltRes.ok, true);

    const rampSlope = { ...engine.getBeltTileSlopeInfo(rampBeltRes.machine!) };
    const rimSlope = { ...engine.getBeltTileSlopeInfo(rimBeltRes.machine!) };
    const flatSlope = { ...engine.getBeltTileSlopeInfo(flatBeltRes.machine!) };

    assert.equal(
      rampSlope.exitY,
      rimSlope.entryY,
      'Consecutive sloped belts across a quarry pit rim must share bit-identical seam elevation'
    );

    assert.ok(rampSlope.grade > 0.15, `Expected steep uphill grade leaving mined pit, got ${rampSlope.grade}`);
    assert.ok(rampSlope.speedMult < 0.85, `Expected uphill belt slowdown (< 0.85), got ${rampSlope.speedMult}`);
    assert.ok(
      rampSlope.bucketGrowth01 > 0.4,
      `Expected conveyor buckets to grow on uphill miner-pit ramp, got ${rampSlope.bucketGrowth01}`
    );
    assert.equal(flatSlope.speedMult, 1.0, 'Flat meadow belt must keep 100% nominal speed');
    assert.equal(flatSlope.bucketGrowth01, 0, 'Flat meadow belt must have zero buckets');

    // Verify inspector reports Bucket Ramp on the steep uphill belt
    const inspect = engine.inspectTileSnapshot(30, 21);
    assert.ok(
      inspect.subtitle.includes('Bucket Ramp'),
      `Expected inspector subtitle to describe Bucket Ramp, got "${inspect.subtitle}"`
    );

    // Compare actual simulated item advance on the steep ramp belt vs the flat belt over identical dt
    rampBeltRes.machine!.beltItems.push({ item: 'iron_ore', progress: 0.05, lane: 0 });
    flatBeltRes.machine!.beltItems.push({ item: 'iron_ore', progress: 0.05, lane: 0 });
    engine.step(0.15);
    const rampProg = rampBeltRes.machine!.beltItems[0]?.progress ?? 0;
    const flatProg = flatBeltRes.machine!.beltItems[0]?.progress ?? 0;
    assert.ok(
      rampProg > 0.05 && rampProg < flatProg - 0.02,
      `Uphill ramp item progress (${rampProg.toFixed(4)}) must move slower than flat belt (${flatProg.toFixed(4)})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CAPYTORIO_CLIPMAP_RINGS sit strictly below deepest 3D terrain valleys, ocean basins & mined quarry pits', () => {
  const deepestOrePit = computeCapytorioOreHeightDeltaY(1_000_000, 0, true);
  const deepestValley = -0.08;
  const deepestTerrainY = Math.min(-1.0, deepestValley + deepestOrePit);

  for (let i = 0; i < CAPYTORIO_CLIPMAP_RINGS.length; i++) {
    const ring = CAPYTORIO_CLIPMAP_RINGS[i];
    assert.ok(
      ring.yOffset < deepestTerrainY - 0.25,
      `Clipmap ring ${ring.index} (yOffset=${ring.yOffset}) must sit cleanly below deepest mined pit (${deepestTerrainY.toFixed(2)})`
    );
    if (i > 0) {
      assert.ok(
        ring.yOffset < CAPYTORIO_CLIPMAP_RINGS[i - 1].yOffset,
        `Outer clipmap ring ${ring.index} must layer strictly below inner ring ${i - 1}`
      );
    }
  }
});

test('CapytorioFactoryEngine: uneven or center-first ore depletion never buries mining drill plinth or front hazard chute', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    engine.freeBuildMode = true;

    const demoOres = (engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }).demoOreOverrides;
    const oreOverrides = (engine as unknown as {
      oreRemainingOverrides: Map<string, number>;
    }).oreRemainingOverrides;

    // Seed a rich 3x3 iron patch at (40..42, 20..22) plus an untouched iron tile on the East belt at (43, 21)
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        demoOres.set(`${40 + dx},${20 + dz}`, { resource: 'iron_ore', initialAmount: 6000 });
      }
    }
    demoOres.set('43,21', { resource: 'iron_ore', initialAmount: 6000 });

    const drillRes = engine.placeMachine('electric_mining_drill', 40, 20, 1); // Facing East
    const beltRes = engine.placeMachine('transport_belt', 43, 21, 0);
    assert.equal(drillRes.ok, true);
    assert.equal(beltRes.ok, true);
    const drill = drillRes.machine!;

    // Simulate pre-PR-#151 center-first mining: center tile (41,21) mined to 0 while outer 8 tiles remain untouched mounds
    oreOverrides.set('41,21', 0);
    (engine as unknown as { oreDepletionRevision: number }).oreDepletionRevision++;

    const drillY = engine.getMachineGroundHeight(drill);
    let maxFootprintY = -Infinity;
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        const y = engine.getTileGroundHeightAt(40 + dx, 20 + dz);
        if (y > maxFootprintY) maxFootprintY = y;
      }
    }
    const frontTileY = engine.getTileGroundHeightAt(42, 21);
    const beltTileY = engine.getTileGroundHeightAt(43, 21);
    const seamY = 0.5 * (frontTileY + beltTileY);

    // Electric mining drill scaled heights: plinth top = +0.421m, chute = +0.378m .. +0.998m
    assert.ok(
      drillY + 0.421 >= maxFootprintY + 0.20,
      `Plinth top (${(drillY + 0.421).toFixed(2)}m) must clear highest unmined footprint tile (${maxFootprintY.toFixed(2)}m)`
    );
    assert.ok(
      drillY + 0.378 >= frontTileY + 0.20,
      `Front hazard chute bottom (${(drillY + 0.378).toFixed(2)}m) must sit above front footprint tile (${frontTileY.toFixed(2)}m)`
    );
    assert.ok(
      drillY + 0.998 >= seamY + 0.40,
      `Front hazard chute top (${(drillY + 0.998).toFixed(2)}m) must clear eject seam (${seamY.toFixed(2)}m)`
    );

    // Now deplete all 9 footprint tiles to 0 while the East belt tile remains an untouched ore mound
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        oreOverrides.set(`${40 + dx},${20 + dz}`, 0);
      }
    }
    (engine as unknown as { oreDepletionRevision: number }).oreDepletionRevision++;

    const fullPitDrillY = engine.getMachineGroundHeight(drill);
    const fullPitFrontY = engine.getTileGroundHeightAt(42, 21);
    const fullPitSeamY = 0.5 * (fullPitFrontY + beltTileY);
    assert.ok(
      fullPitDrillY < drillY - 0.8,
      `Evenly depleted drill should still sink deeply into its quarry pit (uneven=${drillY.toFixed(2)}, fullPit=${fullPitDrillY.toFixed(2)})`
    );
    assert.ok(
      fullPitDrillY + 0.998 >= fullPitSeamY + 0.40,
      `Chute top (${(fullPitDrillY + 0.998).toFixed(2)}m) must stay above terrain seam (${fullPitSeamY.toFixed(2)}m) even beside an untouched ore rim`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioFactoryEngine: inspecting a mining drill tile exposes full under-drill ore summary, tapped sub-tile, and 5x5 grid', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    engine.freeBuildMode = true;

    const demoOres = (engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }).demoOreOverrides;
    const oreOverrides = (engine as unknown as {
      oreRemainingOverrides: Map<string, number>;
    }).oreRemainingOverrides;

    // Seed mixed ore under a 3x3 electric drill at (50..52, 20..22) and its +1 extended ring (49..53, 19..23)
    demoOres.set('51,21', { resource: 'iron_ore', initialAmount: 1000 }); // center: will be depleted
    demoOres.set('50,20', { resource: 'iron_ore', initialAmount: 1500 }); // anchor corner
    demoOres.set('52,21', { resource: 'iron_ore', initialAmount: 1200 }); // front tile
    demoOres.set('53,21', { resource: 'copper_ore', initialAmount: 800 }); // +1 outer ring tile
    oreOverrides.set('51,21', 0);

    const drillRes = engine.placeMachine('electric_mining_drill', 50, 20, 1);
    assert.equal(drillRes.ok, true, `Drill placement should succeed: ${drillRes.reason}`);

    // 1. Inspect the depleted center sub-tile (51, 21)
    const centerInsp = engine.inspectTileAt(51, 21);
    assert.ok(centerInsp.drillResources, 'Inspecting a mining drill must include drillResources');
    const dr = centerInsp.drillResources!;
    assert.equal(dr.areaWidth, 5);
    assert.equal(dr.areaHeight, 5);
    assert.equal(dr.footprintWidth, 3);
    assert.equal(dr.footprintHeight, 3);
    assert.equal(dr.gridWidth, 5);
    assert.equal(dr.gridHeight, 5);
    assert.equal(dr.tiles.length, 25);
    assert.equal(dr.totalRemaining, 3500);
    assert.equal(dr.totalInitial, 4500);
    assert.equal(dr.activeTileCount, 3);
    assert.equal(dr.totalOreTileCount, 4);
    assert.equal(dr.expectedResources.length, 2);
    assert.equal(dr.expectedResources[0].id, 'iron_ore');
    assert.equal(dr.expectedResources[0].remaining, 2700);
    assert.equal(dr.expectedResources[0].tileCount, 2);
    assert.equal(dr.expectedResources[1].id, 'copper_ore');
    assert.equal(dr.expectedResources[1].remaining, 800);
    assert.equal(dr.expectedResources[1].tileCount, 1);
    assert.equal(dr.inspectedTile.gx, 51);
    assert.equal(dr.inspectedTile.gz, 21);
    assert.equal(dr.inspectedTile.resourceId, 'iron_ore');
    assert.equal(dr.inspectedTile.depleted, true);
    assert.equal(dr.inspectedTile.remaining, 0);
    assert.equal(dr.tiles.filter((t) => t.isInspectedTile).length, 1);

    // 2. Verify live UI snapshot preserves the tapped sub-tile (52, 21)
    engine.inspectTileAt(52, 21);
    const uiSnap = engine.getUiSnapshot();
    assert.equal(uiSnap.inspectedTile?.drillResources?.inspectedTile.gx, 52);
    assert.equal(uiSnap.inspectedTile?.drillResources?.inspectedTile.gz, 21);
    assert.equal(uiSnap.inspectedTile?.drillResources?.inspectedTile.remaining, 1200);
    assert.equal(uiSnap.inspectedTile?.drillResources?.inspectedTile.depleted, false);

    // 3. Verify inspecting a bare-ground sub-tile inside the drill still shows full underlying area ore
    const bareInsp = engine.inspectTileAt(50, 22);
    assert.equal(bareInsp.drillResources?.inspectedTile.resourceId, null);
    assert.equal(bareInsp.drillResources?.totalRemaining, 3500);

    // 4. Verify demolishing an inspected drill clears stale inspectedRawTile so getUiSnapshot uses inspectedTile
    engine.inspectTileAt(52, 21);
    assert.equal(engine.getUiSnapshot().inspectedTile?.drillResources?.inspectedTile.gx, 52);
    engine.demolishAt(50, 20);
    const afterDemolish = engine.getUiSnapshot().inspectedTile;
    assert.ok(afterDemolish, 'Inspected anchor tile should remain inspectable after demolish');
    assert.equal(afterDemolish!.gx, 50, 'Post-demolish snapshot must resolve anchor tile (50,20), not stale raw sub-tile (52,21)');
    assert.equal(afterDemolish!.gz, 20);
    assert.equal(afterDemolish!.machine, null);
    assert.equal(afterDemolish!.drillResources, null);

    // 5. Verify 5x5 Big Mining Drill aggregates full 13x13 ore totals while keeping mini-map compact at 5x5
    demoOres.set('74,24', { resource: 'iron_ore', initialAmount: 2000 }); // inside 5x5 footprint (70..74, 20..24)
    demoOres.set('66,22', { resource: 'copper_ore', initialAmount: 900 }); // outer +4 ring (minGx = 66)
    const bigRes = engine.placeMachine('big_mining_drill', 70, 20, 1);
    assert.equal(bigRes.ok, true, `Big mining drill placement should succeed: ${bigRes.reason}`);
    const bigInsp = engine.inspectTileAt(72, 22);
    assert.ok(bigInsp.drillResources);
    assert.equal(bigInsp.drillResources!.areaWidth, 13);
    assert.equal(bigInsp.drillResources!.areaHeight, 13);
    assert.equal(bigInsp.drillResources!.gridWidth, 5);
    assert.equal(bigInsp.drillResources!.gridHeight, 5);
    assert.equal(bigInsp.drillResources!.tiles.length, 25);
    assert.equal(bigInsp.drillResources!.totalRemaining, 2900);
    assert.equal(bigInsp.drillResources!.expectedResources.length, 2);

    // 6. Verify 3x3 Pumpjack reports underlying fluid patch in drillResources
    demoOres.set('81,21', { resource: 'crude_oil', initialAmount: 5000 });
    const pjRes = engine.placeMachine('pumpjack', 80, 20, 0);
    assert.equal(pjRes.ok, true, `Pumpjack placement should succeed: ${pjRes.reason}`);
    const pjInsp = engine.inspectTileAt(81, 21);
    assert.ok(pjInsp.drillResources);
    assert.equal(pjInsp.drillResources!.areaWidth, 3);
    assert.equal(pjInsp.drillResources!.totalRemaining, 5000);
    assert.equal(pjInsp.drillResources!.expectedResources[0]?.id, 'crude_oil');
    assert.equal(pjInsp.drillResources!.expectedResources[0]?.isFluid, true);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioFactoryEngine: 2x2 burner mining drill clamps against exact asymmetric/flipped chute seam across all 4 directions', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    engine.freeBuildMode = true;

    const demoOres = (engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
    }).demoOreOverrides;
    const oreOverrides = (engine as unknown as {
      oreRemainingOverrides: Map<string, number>;
    }).oreRemainingOverrides;

    // Expected chute edge & eject tiles for a 2x2 burner drill anchored at (gx, gz)
    const cases: Array<{
      dir: 0 | 1 | 2 | 3;
      flipped: boolean;
      gx: number;
      gz: number;
      edgeDx: number;
      edgeDz: number;
      ejectDx: number;
      ejectDz: number;
    }> = [
      { dir: 0, flipped: false, gx: 40, gz: 40, edgeDx: 0, edgeDz: 0, ejectDx: 0, ejectDz: -1 },
      { dir: 0, flipped: true, gx: 48, gz: 40, edgeDx: 1, edgeDz: 0, ejectDx: 1, ejectDz: -1 },
      { dir: 1, flipped: false, gx: 56, gz: 40, edgeDx: 1, edgeDz: 0, ejectDx: 2, ejectDz: 0 },
      { dir: 1, flipped: true, gx: 64, gz: 40, edgeDx: 1, edgeDz: 1, ejectDx: 2, ejectDz: 1 },
      { dir: 2, flipped: false, gx: 72, gz: 40, edgeDx: 1, edgeDz: 1, ejectDx: 1, ejectDz: 2 },
      { dir: 2, flipped: true, gx: 80, gz: 40, edgeDx: 0, edgeDz: 1, ejectDx: 0, ejectDz: 2 },
      { dir: 3, flipped: false, gx: 88, gz: 40, edgeDx: 0, edgeDz: 1, ejectDx: -1, ejectDz: 1 },
      { dir: 3, flipped: true, gx: 96, gz: 40, edgeDx: 0, edgeDz: 0, ejectDx: -1, ejectDz: 0 },
    ];

    for (const c of cases) {
      // Deplete all 4 footprint tiles to 0 while placing a tall untouched ore mound ONLY at the exact chute eject tile!
      for (let dx = 0; dx < 2; dx++) {
        for (let dz = 0; dz < 2; dz++) {
          demoOres.set(`${c.gx + dx},${c.gz + dz}`, { resource: 'coal', initialAmount: 6000 });
        }
      }
      demoOres.set(`${c.gx + c.ejectDx},${c.gz + c.ejectDz}`, { resource: 'coal', initialAmount: 8000 });
      const res = engine.placeMachine('burner_mining_drill', c.gx, c.gz, c.dir);
      assert.equal(res.ok, true, `Burner drill dir=${c.dir} placement failed: ${res.reason}`);
      const m = res.machine!;
      m.flipped = c.flipped;
      for (let dx = 0; dx < 2; dx++) {
        for (let dz = 0; dz < 2; dz++) {
          oreOverrides.set(`${c.gx + dx},${c.gz + dz}`, 0);
        }
      }
      (engine as unknown as { oreDepletionRevision: number }).oreDepletionRevision++;

      const drillY = engine.getMachineGroundHeight(m);
      const frontY = engine.getTileGroundHeightAt(c.gx + c.edgeDx, c.gz + c.edgeDz);
      const ejectY = engine.getTileGroundHeightAt(c.gx + c.ejectDx, c.gz + c.ejectDz);
      const seamY = 0.5 * (frontY + ejectY);
      // Burner drill chute sits at y = 0.62m above machineGroundY; clamping against seamH - 0.52 keeps it above seamY + 0.10m
      assert.ok(
        drillY >= seamY - 0.521,
        `Burner drill dir=${c.dir} flipped=${c.flipped} drillY (${drillY.toFixed(3)}) must clamp against exact chute seam (${seamY.toFixed(3)})`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('computeCapytorioCliffFrustumBounds covers wide viewport corners beyond tree view radius without heap allocations', () => {
  const bounds: CapytorioTileWindowBounds = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 };
  const centerGx = 232;
  const centerGz = -209;
  const ret = computeCapytorioCliffFrustumBounds(
    centerGx * CAPYTORIO_TILE_SIZE,
    centerGz * CAPYTORIO_TILE_SIZE,
    0,
    0,
    CAPYTORIO_TILE_SIZE,
    26 * 15.29,
    58,
    16 / 9,
    undefined,
    bounds
  );
  assert.equal(ret, bounds, 'Must mutate and return caller-provided bounds struct in place');
  const halfSpanX = Math.max(centerGx - bounds.minGx, bounds.maxGx - centerGx);
  assert.ok(
    halfSpanX > CAPYTORIO_MAX_VIEW_RADIUS_TILES,
    `Horizontal cliff frustum half-span (${halfSpanX}) at 15.29x zoom must exceed tree cap (${CAPYTORIO_MAX_VIEW_RADIUS_TILES})`
  );

  // Ultrawide 21:9 must cover even further horizontally
  const wideBounds: CapytorioTileWindowBounds = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 };
  computeCapytorioCliffFrustumBounds(
    centerGx * CAPYTORIO_TILE_SIZE,
    centerGz * CAPYTORIO_TILE_SIZE,
    0,
    0,
    CAPYTORIO_TILE_SIZE,
    26 * 15.29,
    58,
    21 / 9,
    undefined,
    wideBounds
  );
  assert.ok(
    wideBounds.maxGx - wideBounds.minGx > bounds.maxGx - bounds.minGx,
    'Wider 21:9 aspect ratio must expand horizontal cliff frustum window cleanly'
  );

  // Shallow grazing pitch / orbital altitude stays cleanly bounded
  computeCapytorioCliffFrustumBounds(
    0,
    0,
    0,
    0,
    CAPYTORIO_TILE_SIZE,
    1800,
    72,
    2.4,
    { x: -0.25, y: 0, z: 0, w: Math.sqrt(1 - 0.25 * 0.25) },
    bounds
  );
  assert.ok(bounds.minGx >= -CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES);
  assert.ok(bounds.maxGx <= CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES);
  assert.ok(bounds.minGz >= -CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES);
  assert.ok(bounds.maxGz <= CAPYTORIO_MAX_CLIFF_HALF_EXTENT_TILES);

  // Portrait mobile (aspect ~0.48) + explicit live UFO camera eye must extend north/south well past center
  const portraitBounds: CapytorioTileWindowBounds = { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 };
  computeCapytorioCliffFrustumBounds(
    0,
    0,
    0,
    0,
    CAPYTORIO_TILE_SIZE,
    600,
    58,
    0.48,
    undefined,
    portraitBounds,
    { x: 0, y: 556, z: 225 }
  );
  assert.ok(
    portraitBounds.minGz <= -160 && portraitBounds.maxGz >= 120,
    `Portrait UFO frustum must cover tall north/south span (got minGz=${portraitBounds.minGz}, maxGz=${portraitBounds.maxGz})`
  );
});

test('getCapytorioChunkCliffTileIndices exactly matches full per-tile cliff scan and returns empty on Penguin World', () => {
  try {
    setActiveCapytorioMapGen({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 1337,
      cliffFrequency: 1.5,
      cliffRichness: 1.2,
    });
    setActiveCapytorioPlanet('capys_world');
    let checkedCliffTiles = 0;
    for (let cz = -9; cz <= -5; cz++) {
      for (let cx = 5; cx <= 9; cx++) {
        const indices = getCapytorioChunkCliffTileIndices(cx, cz);
        const set = new Set<number>(indices);
        assert.equal(set.size, indices.length, 'Chunk cliff indices must be unique');
        const x0 = cx * 32;
        const z0 = cz * 32;
        for (let ly = 0; ly < 32; ly++) {
          for (let lx = 0; lx < 32; lx++) {
            const localIdx = ly * 32 + lx;
            const code = sampleCapytorioCliffAt(x0 + lx, z0 + ly);
            if (code > 0) {
              checkedCliffTiles++;
              assert.ok(set.has(localIdx), `Missing cliff tile (${x0 + lx}, ${z0 + ly}) in chunk index`);
            } else {
              assert.ok(!set.has(localIdx), `Unexpected non-cliff tile (${x0 + lx}, ${z0 + ly}) in chunk index`);
            }
          }
        }
      }
    }
    assert.ok(checkedCliffTiles > 20, `Expected sample chunks to contain cliff tiles, saw ${checkedCliffTiles}`);

    setActiveCapytorioPlanet('penguin_world');
    assert.equal(getCapytorioChunkCliffTileIndices(7, -7).length, 0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioFactoryEngine: 1-unit ore depletion preserves baseTerrainHeightCache, quantizes groundHeightRevision, and ignores fluid oil depletion', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    engine.freeBuildMode = true;

    const priv = engine as unknown as {
      demoOreOverrides: Map<string, { resource: string; initialAmount: number }>;
      baseTerrainHeightCache: Map<number, number>;
      depleteOreAt: (gx: number, gz: number, amount: number) => void;
    };

    // Seed a rich solid iron patch and a fluid crude oil patch
    priv.demoOreOverrides.set('20,20', { resource: 'iron_ore', initialAmount: 6000 });
    priv.demoOreOverrides.set('24,20', { resource: 'crude_oil', initialAmount: 6000 });

    // Warm baseTerrainHeightCache across a small neighborhood
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        engine.getTileGroundHeightAt(20 + dx, 20 + dz);
      }
    }
    const baseCacheSizeBefore = priv.baseTerrainHeightCache.size;
    assert.ok(baseCacheSizeBefore >= 25, 'baseTerrainHeightCache should hold sampled neighborhood tiles');

    const oreRevBefore = engine.oreDepletionRev;
    const groundRevBefore = engine.groundHeightRevision;
    const heightBefore = engine.getTileGroundHeightAt(20, 20);

    // A single 1-unit mining tick on a 6000-ore tile changes visual pit height by < 1mm:
    // oreDepletionRev must increment, the tile's exact height cache entry must refresh,
    // baseTerrainHeightCache must NOT be cleared, and groundHeightRevision must NOT bump yet.
    priv.depleteOreAt(20, 20, 1);
    assert.equal(engine.oreDepletionRev, oreRevBefore + 1, '1-unit ore tick must increment oreDepletionRev');
    assert.equal(
      engine.groundHeightRevision,
      groundRevBefore,
      'Sub-4cm 1-unit ore tick must NOT bump quantized groundHeightRevision'
    );
    assert.equal(
      priv.baseTerrainHeightCache.size,
      baseCacheSizeBefore,
      'Ore depletion must NOT wipe baseTerrainHeightCache'
    );
    const heightAfterOne = engine.getTileGroundHeightAt(20, 20);
    assert.ok(heightAfterOne <= heightBefore, 'Tile height must refresh monotonically after depletion');

    // A large ore depletion crossing >= 4cm visual pit depth must bump groundHeightRevision
    priv.depleteOreAt(20, 20, 1500);
    assert.ok(
      engine.groundHeightRevision > groundRevBefore,
      'Crossing a 4cm pit-depth quantization step must bump groundHeightRevision'
    );
    assert.equal(
      priv.baseTerrainHeightCache.size,
      baseCacheSizeBefore,
      'Large solid ore depletion must still preserve baseTerrainHeightCache'
    );
    assert.ok(
      engine.getTileGroundHeightAt(20, 20) < heightBefore - 0.1,
      'Large solid ore depletion must visibly lower tile ground height'
    );

    // Fluid oil depletion must bump oreDepletionRev without bumping groundHeightRevision
    const groundRevBeforeOil = engine.groundHeightRevision;
    const oreRevBeforeOil = engine.oreDepletionRev;
    priv.depleteOreAt(24, 20, 500);
    assert.equal(engine.oreDepletionRev, oreRevBeforeOil + 1, 'Oil depletion must increment oreDepletionRev');
    assert.equal(
      engine.groundHeightRevision,
      groundRevBeforeOil,
      'Fluid oil depletion must NOT bump groundHeightRevision'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Capytorio3DRenderer: view-frustum culling skips off-screen belt items & machines and freezes static child matrices', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    engine.freeBuildMode = true;

    // On-screen cluster near (0, 0)
    const nearBeltRes = engine.placeMachine('transport_belt', 0, 0, 1);
    const nearFurnaceRes = engine.placeMachine('stone_furnace', 2, 0, 0);
    assert.equal(nearBeltRes.ok, true);
    assert.equal(nearFurnaceRes.ok, true);
    nearBeltRes.machine!.beltItems.push(
      { item: 'iron_ore', lane: 0, progress: 0.25 },
      { item: 'copper_ore', lane: 1, progress: 0.75 }
    );

    // Far behind the camera (still inside 70m radial distance so frustum culling is what excludes it)
    const farBeltRes = engine.placeMachine('transport_belt', 0, -24, 1);
    const farFurnaceRes = engine.placeMachine('stone_furnace', 2, -24, 0);
    assert.equal(farBeltRes.ok, true);
    assert.equal(farFurnaceRes.ok, true);
    farBeltRes.machine!.beltItems.push(
      { item: 'coal', lane: 0, progress: 0.3 },
      { item: 'stone', lane: 1, progress: 0.7 }
    );

    assert.equal(engine.placeMachine('lab', -3, 0, 0).ok, true);
    assert.equal(engine.placeMachine('lab', -3, -24, 0).ok, true);

    // Place camera near factory world origin looking toward +Z:
    // near (0, 0) is right in front of the camera, far (0, -24) is behind the camera frustum.
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 400);
    camera.position.set(CAPYTORIO_WORLD_ORIGIN_X, 22, CAPYTORIO_WORLD_ORIGIN_Z - 22);
    camera.lookAt(CAPYTORIO_WORLD_ORIGIN_X, 0, CAPYTORIO_WORLD_ORIGIN_Z + 4);
    camera.updateMatrixWorld();

    renderer.sync(
      engine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      1 / 60,
      1.0,
      true,
      30,
      camera.quaternion,
      50,
      600,
      16 / 9,
      camera
    );

    const rPriv = renderer as unknown as {
      activeMachineGroups: Map<string, THREE.Group>;
      itemInstancedByShape: Record<string, THREE.InstancedMesh>;
    };

    // Count total drawn belt items across all instanced item shapes
    let drawnItemsWithFrustum = 0;
    for (const mesh of Object.values(rPriv.itemInstancedByShape)) {
      drawnItemsWithFrustum += mesh.count;
    }
    assert.equal(
      drawnItemsWithFrustum,
      2,
      `Frustum culling should draw only the 2 on-screen belt items (got ${drawnItemsWithFrustum})`
    );

    assert.equal(
      renderer.instancedMachineBatcher.hasMachine('2,0'),
      true,
      'On-screen instanced furnace must be rendered'
    );
    assert.equal(
      renderer.instancedMachineBatcher.hasMachine('2,-24'),
      false,
      'Far behind-camera instanced furnace must be frustum-culled'
    );

    const nearLabGroup = rPriv.activeMachineGroups.get('-3,0');
    const farLabGroup = rPriv.activeMachineGroups.get('-3,-24');
    assert.ok(nearLabGroup && nearLabGroup.visible, 'On-screen lab group must be visible');
    assert.ok(
      !farLabGroup || !farLabGroup.visible,
      'Far behind-camera lab group must be frustum-culled'
    );

    // Verify static child meshes inside the composite machine group have frozen matrices
    const animParts = new Set<unknown>([
      nearLabGroup!.userData.spinPart,
      nearLabGroup!.userData.labRingA,
      nearLabGroup!.userData.labRingB,
    ]);
    let checkedStaticChild = false;
    nearLabGroup!.traverse((child) => {
      if (child !== nearLabGroup && !child.userData?.animRole && !animParts.has(child)) {
        assert.equal(
          child.matrixAutoUpdate,
          false,
          `Static machine child '${child.name || child.type}' must have matrixAutoUpdate=false`
        );
        checkedStaticChild = true;
      }
    });
    assert.ok(checkedStaticChild, 'On-screen machine group must contain frozen static children');

    // Without camera (headless compatibility mode), all 4 belt items draw without frustum culling
    renderer.sync(
      engine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      1 / 60,
      1.02,
      true,
      30,
      undefined,
      50,
      600,
      16 / 9
    );
    let drawnItemsNoCamera = 0;
    for (const mesh of Object.values(rPriv.itemInstancedByShape)) {
      drawnItemsNoCamera += mesh.count;
    }
    assert.equal(
      drawnItemsNoCamera,
      4,
      `Headless sync without camera must keep drawing all 4 belt items (got ${drawnItemsNoCamera})`
    );
  } finally {
    renderer.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('sampleCapytorioFastUniformTerraceAt matches full 7x7 terrace scan on uniform dry cliff-free chunks', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({ ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 });
    let fastHits = 0;
    for (let gz = -64; gz <= 64; gz += 3) {
      for (let gx = -64; gx <= 64; gx += 3) {
        const fastT = sampleCapytorioFastUniformTerraceAt(gx, gz);
        if (fastT >= 0) {
          fastHits++;
          for (let dz = -3; dz <= 3; dz++) {
            for (let dx = -3; dx <= 3; dx++) {
              assert.equal(
                sampleCapytorioCliffTerraceAt(gx + dx, gz + dz),
                fastT,
                `Fast uniform terrace at (${gx},${gz}) must match 7x7 neighbor (${gx + dx},${gz + dz})`
              );
              assert.equal(
                sampleCapytorioCliffAt(gx + dx, gz + dz),
                0,
                `Fast uniform terrace at (${gx},${gz}) must guarantee zero cliffs in 7x7 window`
              );
            }
          }
        }
      }
    }
    assert.ok(fastHits > 10, `Expected uniform-terrace fast-path hits on Capys World, got ${fastHits}`);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('bakeCapytorioClipmapChunkForWorker produces bit-identical transferable RGBA for fine Ring 0/1 scales', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    const cfg = { ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 1337 };
    setActiveCapytorioMapGen(cfg);

    for (const scale of [1, 2]) {
      const mainRgba = getOrBakeCapytorioClipmapChunkRGBA(scale, 0, 0);
      const workerRgba = bakeCapytorioClipmapChunkForWorker('capys_world', cfg, scale, 0, 0);
      assert.equal(workerRgba.length, 32 * 32 * 4, `scale=${scale} must produce 32x32 RGBA`);
      assert.notEqual(
        workerRgba.buffer,
        mainRgba.buffer,
        `scale=${scale} worker chunk must own a distinct ArrayBuffer safe for postMessage transfer`
      );
      assert.deepEqual(
        workerRgba,
        mainRgba,
        `scale=${scale} worker clipmap chunk must match main-thread RGBA byte-for-byte`
      );
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('computeCliffTerraceSupportWeight eases smoothly from 1.0 inside cliff radius to 0.0 on cliff-free plains', () => {
  assert.equal(computeCliffTerraceSupportWeight(0), 1);
  assert.equal(computeCliffTerraceSupportWeight(CLIFF_TERRACE_SUPPORT_FULL_RADIUS_TILES), 1);
  const midDist =
    (CLIFF_TERRACE_SUPPORT_FULL_RADIUS_TILES + CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES) * 0.5;
  assert.ok(
    Math.abs(computeCliffTerraceSupportWeight(midDist) - 0.5) < 1e-6,
    'Midpoint of cubic Hermite cliff fade must be 0.5'
  );
  assert.ok(
    computeCliffTerraceSupportWeight(CLIFF_TERRACE_SUPPORT_FULL_RADIUS_TILES + 4) >
      computeCliffTerraceSupportWeight(midDist) &&
      computeCliffTerraceSupportWeight(midDist) >
        computeCliffTerraceSupportWeight(CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES - 4),
    'Cliff support weight must decay monotonically across the fade band'
  );
  assert.equal(computeCliffTerraceSupportWeight(CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES), 0);
  assert.equal(computeCliffTerraceSupportWeight(CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES + 20), 0);
  assert.equal(computeCliffTerraceSupportWeight(Number.POSITIVE_INFINITY), 0);
  assert.equal(computeCliffTerraceSupportWeight(Number.NaN), 0);
});

test('CapytorioFactoryEngine: cliff-free starting plains suppress phantom +2.8m terraces and belt slowdowns (seed 3087734513)', () => {
  try {
    const cfg = { ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 3087734513 };
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen(cfg);

    // Repro region where raw cliff_elevation crosses cliff_elevation_0 = 10 despite zero cliffs within 160+ tiles
    for (let gz = -44; gz <= -26; gz += 2) {
      for (let gx = -26; gx <= -12; gx += 2) {
        assert.equal(
          sampleCapytorioCliffTerraceWeightAt(gx, gz),
          0,
          `Cliff-free starting meadow (${gx},${gz}) must have 0 terrace support weight`
        );
        assert.equal(
          sampleCapytorioCliffTerraceAt(gx, gz),
          0,
          `Cliff-free starting meadow (${gx},${gz}) must skip phantom cliff terraces`
        );
        const h = engine.getTileGroundHeightAt(gx, gz);
        const relief = computeCapytorioBaseGroundReliefY(gx, gz, cfg.seed, 'capys_world');
        assert.ok(
          Math.abs(h - relief) < 0.02,
          `Expected gentle base relief only at (${gx},${gz}): got ${h.toFixed(3)}m vs relief ${relief.toFixed(3)}m`
        );
      }
    }

    // Horizontal conveyor belt row across z = -35 must run at full 1.0x speed with zero uphill bucket paddles
    for (let gx = -24; gx <= -16; gx++) {
      const entryY = engine.sampleGroundHeightContinuous(gx, -34.5);
      const exitY = engine.sampleGroundHeightContinuous(gx + 1, -34.5);
      const slope = evaluateBeltSlopeInfo(entryY, exitY);
      assert.equal(
        slope.speedMult,
        1.0,
        `Belt at (${gx},-35) on cliff-free meadow must keep 1.0x speed (grade=${slope.grade.toFixed(3)})`
      );
      assert.equal(
        slope.bucketGrowth01,
        0,
        `Belt at (${gx},-35) on cliff-free meadow must not sprout uphill scoop buckets`
      );
    }

    // Chunk-boundary continuity across the outer cliff-region fade zone (chunks cx=-9 and cx=-8)
    for (let gz = -320; gz <= 320; gz += 4) {
      const wLeft = sampleCapytorioCliffTerraceWeightAt(-257, gz);
      const wRight = sampleCapytorioCliffTerraceWeightAt(-256, gz);
      assert.ok(
        Math.abs(wRight - wLeft) <= 0.06,
        `Chunk boundary at x=-257/-256, z=${gz} must stay continuous (delta=${Math.abs(wRight - wLeft).toFixed(4)})`
      );
    }

    // Worker gameplay chunk bake must match main-thread cliffTerrace & cliffTerraceWeight byte-for-byte
    const workerChunk = bakeCapytorioGameplayChunkForWorker('capys_world', cfg, -9, -8);
    assert.ok(workerChunk.cliffTerraceWeight && workerChunk.cliffTerraceWeight.length === 32 * 32);
    for (let ly = 0; ly < 32; ly += 4) {
      for (let lx = 0; lx < 32; lx += 4) {
        const idx = ly * 32 + lx;
        const gx = -9 * 32 + lx;
        const gz = -8 * 32 + ly;
        assert.equal(workerChunk.cliffTerrace?.[idx], sampleCapytorioCliffTerraceAt(gx, gz));
        const expectedW8 = Math.round(sampleCapytorioCliffTerraceWeightAt(gx, gz) * 255);
        assert.equal(workerChunk.cliffTerraceWeight[idx], expectedW8);
      }
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTerrainGen: cliffRichness=0 disables cliff terraces globally even far from spawn', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 12345,
      cliffFrequency: 1,
      cliffRichness: 0,
    });
    for (let gz = -320; gz <= 320; gz += 32) {
      for (let gx = -320; gx <= 320; gx += 32) {
        assert.equal(sampleCapytorioCliffTerraceAt(gx, gz), 0);
        assert.equal(sampleCapytorioCliffTerraceWeightAt(gx, gz), 0);
        assert.equal(sampleCapytorioCliffAt(gx, gz), 0);
      }
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTerrainGen: linearToSrgbByte 4096-entry LUT stays within <=1 LSB across [0, 1] and clamps boundaries', () => {
  assert.equal(linearToSrgbByte(-0.5), 0);
  assert.equal(linearToSrgbByte(0), 0);
  assert.equal(linearToSrgbByte(1), 255);
  assert.equal(linearToSrgbByte(1.8), 255);

  let maxErr = 0;
  for (let i = 0; i <= 10000; i++) {
    const v = i / 10000;
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    const exact = Math.max(0, Math.min(255, Math.round(s * 255)));
    const lut = linearToSrgbByte(v);
    const err = Math.abs(lut - exact);
    if (err > maxErr) maxErr = err;
  }
  assert.ok(maxErr <= 1, `4096-entry sRGB LUT max error must be <=1 byte (got ${maxErr})`);
});

test('CapytorioTerrainGen: chunk-batched sampleCapytorioChunkBaseHeightAt matches computeCapytorioBaseGroundReliefY on uniform dry chunks', () => {
  try {
    setActiveCapytorioPlanet('capys_world');
    const cfg = { ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 3087734513 };
    setActiveCapytorioMapGen(cfg);
    let hits = 0;
    for (let gz = -44; gz <= -26; gz += 2) {
      for (let gx = -26; gx <= -12; gx += 2) {
        const cached = sampleCapytorioChunkBaseHeightAt(gx, gz, 'capys_world');
        if (!Number.isNaN(cached)) {
          hits++;
          const expected = computeCapytorioBaseGroundReliefY(gx, gz, cfg.seed, 'capys_world');
          assert.ok(
            Math.abs(cached - expected) < 1e-5,
            `Chunk base height mismatch at (${gx},${gz}): ${cached} vs ${expected}`
          );
        }
      }
    }
    assert.ok(hits > 0, 'Expected uniform dry interior tiles to hit chunk-batched Float32Array height cache');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});



